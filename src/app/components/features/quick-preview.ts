// Quick preview: play 15 seconds of a track from its drop without touching
// the main player. Uses its own <audio> element; the main player is ducked
// while the preview runs and restored afterwards.

const PREVIEW_SECONDS = 15;
const FADE_SECONDS = 0.6;
const DUCK_LEVEL = 0.15;

type Peaks = Array<{ min: number; max: number }>;

/**
 * Find the drop: the point (between 15% and 80% of the track) where loudness
 * rises the most compared with the stretch just before it.
 */
export function findDropFraction(peaks: Peaks): number {
  const count = peaks.length;
  if (count < 40) return 0.4;
  const energy = peaks.map((peak) => Math.abs(Number(peak.max) - Number(peak.min)));
  const window = Math.max(4, Math.round(count * 0.03));
  const prefix = [0];
  for (const value of energy) prefix.push(prefix[prefix.length - 1] + value);
  const mean = (start: number, end: number) => (prefix[end] - prefix[start]) / Math.max(1, end - start);
  const overall = mean(0, count) || 1;
  let best = { index: Math.round(count * 0.4), score: -Infinity };
  const from = Math.max(window, Math.round(count * 0.15));
  const to = Math.min(count - window, Math.round(count * 0.8));
  for (let index = from; index < to; index += 1) {
    const before = mean(index - window, index);
    const after = mean(index, index + window);
    // Reward a loud section that follows a quieter one.
    const score = (after - before) + 0.25 * (after - overall);
    if (score > best.score) best = { index, score };
  }
  return best.index / count;
}

type PreviewState = {
  trackId: number;
  audio: HTMLAudioElement;
  timer: number;
  fadeTimer: number;
  ducked: { element: HTMLAudioElement; volume: number } | null;
};

let state: PreviewState | null = null;
const listeners = new Set<(trackId: number | null) => void>();

export function onPreviewChange(listener: (trackId: number | null) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(trackId: number | null) {
  for (const listener of listeners) listener(trackId);
}

export function currentPreviewTrackId(): number | null {
  return state?.trackId ?? null;
}

export function stopPreview() {
  if (!state) return;
  const { audio, timer, fadeTimer, ducked } = state;
  window.clearTimeout(timer);
  window.clearInterval(fadeTimer);
  try { audio.pause(); } catch { /* ignore */ }
  audio.removeAttribute('src');
  audio.load();
  if (ducked) ducked.element.volume = ducked.volume;
  state = null;
  emit(null);
}

async function dropFraction(trackId: number, signal: AbortSignal): Promise<number> {
  try {
    const response = await fetch(`/api/tracks/${trackId}/waveform?width=400`, { signal });
    if (!response.ok) return 0.4;
    const payload = await response.json() as { peaks?: Peaks };
    return Array.isArray(payload.peaks) ? findDropFraction(payload.peaks) : 0.4;
  } catch {
    return 0.4;
  }
}

/** Start (or toggle off) a preview. Returns false when nothing could play. */
export async function togglePreview(options: {
  trackId: number;
  url: string;
  duration: number | null;
  mainAudio: HTMLAudioElement | null;
}): Promise<boolean> {
  if (state?.trackId === options.trackId) {
    stopPreview();
    return true;
  }
  stopPreview();
  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = 0;
  const controller = new AbortController();
  // Waveforms can take a moment for files that were never drawn; don't wait long.
  const timeout = window.setTimeout(() => controller.abort(), 2500);
  const fraction = await dropFraction(options.trackId, controller.signal);
  window.clearTimeout(timeout);
  audio.src = options.url;
  const ducked = options.mainAudio && !options.mainAudio.paused
    ? { element: options.mainAudio, volume: options.mainAudio.volume }
    : null;
  state = { trackId: options.trackId, audio, timer: 0, fadeTimer: 0, ducked };
  emit(options.trackId);
  try {
    await new Promise<void>((resolve, reject) => {
      audio.addEventListener('loadedmetadata', () => resolve(), { once: true });
      audio.addEventListener('error', () => reject(new Error('preview load failed')), { once: true });
    });
    if (state?.audio !== audio) return true; // replaced meanwhile
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(options.duration ?? 0);
    const start = Math.max(0, Math.min(duration - PREVIEW_SECONDS, duration * fraction - 1));
    audio.currentTime = Number.isFinite(start) ? start : 0;
    if (ducked) ducked.element.volume = ducked.volume * DUCK_LEVEL;
    await audio.play();
  } catch {
    if (state?.audio === audio) stopPreview();
    return false;
  }
  const current = state;
  if (!current || current.audio !== audio) return true;
  // Fade in, then fade out near the end.
  const startedAt = performance.now();
  current.fadeTimer = window.setInterval(() => {
    const elapsed = (performance.now() - startedAt) / 1000;
    const fadeIn = Math.min(1, elapsed / FADE_SECONDS);
    const fadeOut = Math.min(1, Math.max(0, (PREVIEW_SECONDS - elapsed) / FADE_SECONDS));
    audio.volume = Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
  }, 50);
  current.timer = window.setTimeout(() => {
    if (state?.audio === audio) stopPreview();
  }, PREVIEW_SECONDS * 1000);
  return true;
}
