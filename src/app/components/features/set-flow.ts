// Playlist "set flow": a BPM line across the set with a coloured marker on
// every transition, plus the transition badges shown between playlist rows.

import { scoreTransition, toCamelot, type TransitionScore } from '@/lib/camelot';
import { trackGenreInfo } from './genre-ui';
import { esc } from './html';

export type FlowTrack = Record<string, unknown>;

export function flowBpm(track: FlowTrack): number | null {
  const value = Number(track.effective_bpm ?? track.bpm_override ?? track.bpm ?? track.spotify_tempo ?? 0);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function flowKey(track: FlowTrack): string | null {
  return toCamelot(track.effective_key ?? track.key ?? track.spotify_key ?? track.key_numeric);
}

export function transitionBetween(from: FlowTrack, to: FlowTrack): TransitionScore {
  return scoreTransition({ bpm: flowBpm(from), key: flowKey(from) }, { bpm: flowBpm(to), key: flowKey(to) });
}

const SCORE_CLASS: Record<string, string> = { '2': 'good', '1': 'ok', '0': 'bad', null: 'unknown' };

export function scoreClass(score: TransitionScore['score']): string {
  return SCORE_CLASS[String(score)] ?? 'unknown';
}

/** Badge rendered between playlist rows `index` and `index + 1`. */
export function transitionBadgeMarkup(from: FlowTrack, to: FlowTrack, index: number, setId: number): string {
  const result = transitionBetween(from, to);
  const cls = scoreClass(result.score);
  const bridge = result.score === 0
    ? `<button type="button" class="set-bridge-btn" data-set-id="${setId}" data-bridge-index="${index}" title="Find a library track that mixes from the track above into the track below">Suggest bridge</button>`
    : '';
  return `<div class="set-transition" data-score="${cls}">
    <span class="set-transition-badge ${cls}" title="${esc(result.reason)}">${esc(result.label)}</span>${bridge}
  </div>`;
}

export type FlowSummary = { clashes: number; workable: number; unknown: number };

export function summarizeFlow(tracks: FlowTrack[]): FlowSummary {
  const summary: FlowSummary = { clashes: 0, workable: 0, unknown: 0 };
  for (let index = 0; index < tracks.length - 1; index += 1) {
    const { score } = transitionBetween(tracks[index], tracks[index + 1]);
    if (score === 0) summary.clashes += 1;
    else if (score === 1) summary.workable += 1;
    else if (score == null) summary.unknown += 1;
  }
  return summary;
}

/**
 * Pick the best library track to put between `from` and `to`: it must not
 * clash with either neighbour. Ties prefer the closer BPM midpoint.
 */
export function pickBridgeTrack(
  from: FlowTrack,
  to: FlowTrack,
  library: FlowTrack[],
  excludeIds: Set<number>,
): FlowTrack | null {
  const fromBpm = flowBpm(from);
  const toBpm = flowBpm(to);
  const midpoint = fromBpm && toBpm ? (fromBpm + toBpm) / 2 : fromBpm ?? toBpm;
  let best: { track: FlowTrack; score: number; distance: number } | null = null;
  for (const candidate of library) {
    const id = Number(candidate.id);
    if (!Number.isFinite(id) || excludeIds.has(id)) continue;
    if (candidate.ignored) continue;
    if (!flowKey(candidate) || !flowBpm(candidate)) continue;
    const into = transitionBetween(from, candidate);
    const out = transitionBetween(candidate, to);
    if (into.score == null || out.score == null || into.score === 0 || out.score === 0) continue;
    const score = into.score + out.score;
    const distance = midpoint ? Math.abs((flowBpm(candidate) ?? midpoint) - midpoint) : 0;
    if (!best || score > best.score || (score === best.score && distance < best.distance)) {
      best = { track: candidate, score, distance };
    }
  }
  return best?.track ?? null;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function drawFlow(svg: SVGSVGElement, tracks: FlowTrack[]) {
  const width = Math.max(240, svg.clientWidth || 320);
  const height = 132;
  const padLeft = 34;
  const padRight = 10;
  const padTop = 18;
  const padBottom = 26;
  const count = tracks.length;
  const bpms = tracks.map(flowBpm);
  const known = bpms.filter((value): value is number => value != null);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('height', String(height));
  if (!count) {
    svg.innerHTML = '';
    return;
  }
  const low = known.length ? Math.min(...known) - 2 : 100;
  const high = known.length ? Math.max(...known) + 2 : 140;
  const column = (width - padLeft - padRight) / count;
  const x = (index: number) => padLeft + column * (index + 0.5);
  const y = (bpm: number) => padTop + (height - padTop - padBottom) * (1 - (bpm - low) / Math.max(1, high - low));
  const base = height - padBottom;
  const parts: string[] = [];
  parts.push(`<line x1="${padLeft}" x2="${width - padRight}" y1="${base}" y2="${base}" class="flow-axis"/>`);
  if (known.length) {
    parts.push(`<text x="2" y="${y(high - 2) + 4}" class="flow-label">${Math.round(high - 2)}</text>`);
    if (Math.round(low + 2) !== Math.round(high - 2)) {
      parts.push(`<text x="2" y="${y(low + 2) + 4}" class="flow-label">${Math.round(low + 2)}</text>`);
    }
  }
  // Genre colour band along the bottom so genre shifts across the set show.
  tracks.forEach((track, index) => {
    const info = trackGenreInfo(track);
    if (!info) return;
    parts.push(`<rect x="${padLeft + column * index + 1}" y="${base + 3}" width="${Math.max(1, column - 2)}" height="4" rx="2" fill="${esc(info.color)}"><title>${esc(info.genre)}</title></rect>`);
  });
  // BPM line, broken where a BPM is unknown.
  let segment: string[] = [];
  const flush = () => {
    if (segment.length > 1) parts.push(`<polyline class="flow-line" points="${segment.join(' ')}"/>`);
    segment = [];
  };
  bpms.forEach((bpm, index) => {
    if (bpm == null) {
      flush();
      return;
    }
    segment.push(`${x(index).toFixed(1)},${y(bpm).toFixed(1)}`);
  });
  flush();
  const showValues = column >= 26;
  tracks.forEach((track, index) => {
    const bpm = bpms[index];
    const title = `${index + 1}. ${String(track.artist ?? 'Unknown')} – ${String(track.title ?? 'Untitled')}${bpm ? ` · ${Math.round(bpm * 10) / 10} BPM` : ''}${flowKey(track) ? ` · ${flowKey(track)}` : ''}`;
    if (bpm != null) {
      parts.push(`<circle cx="${x(index)}" cy="${y(bpm)}" r="3.5" class="flow-dot"><title>${esc(title)}</title></circle>`);
      if (showValues) parts.push(`<text x="${x(index)}" y="${y(bpm) - 7}" text-anchor="middle" class="flow-value">${Math.round(bpm)}</text>`);
    }
    if (showValues) parts.push(`<text x="${x(index)}" y="${height - 4}" text-anchor="middle" class="flow-label">${esc(flowKey(track) ?? '–')}</text>`);
  });
  for (let index = 0; index < count - 1; index += 1) {
    const result = transitionBetween(tracks[index], tracks[index + 1]);
    const cls = scoreClass(result.score);
    const cx = (x(index) + x(index + 1)) / 2;
    parts.push(`<circle cx="${cx}" cy="${base - 7}" r="${result.score === 0 ? 5.5 : 4}" class="flow-transition ${cls}"><title>${esc(`${index + 1} → ${index + 2}: ${result.label} (${result.reason})`)}</title></circle>`);
  }
  svg.innerHTML = parts.join('');
}

const observers = new WeakMap<SVGSVGElement, ResizeObserver>();

/** Render (or re-render) the flow chart into `container`. */
export function mountSetFlowChart(container: HTMLElement, tracks: FlowTrack[]): void {
  let svg = container.querySelector<SVGSVGElement>('svg.set-flow-chart');
  if (!svg) {
    svg = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
    svg.classList.add('set-flow-chart');
    svg.setAttribute('role', 'img');
    container.appendChild(svg);
  }
  const summary = summarizeFlow(tracks);
  svg.setAttribute('aria-label', `Set flow: BPM across ${tracks.length} tracks, ${summary.clashes} clashing transitions`);
  const target = svg;
  drawFlow(target, tracks);
  observers.get(target)?.disconnect();
  const flowResizeObserver = new ResizeObserver(() => drawFlow(target, tracks));
  flowResizeObserver.observe(target);
  observers.set(target, flowResizeObserver);
}
