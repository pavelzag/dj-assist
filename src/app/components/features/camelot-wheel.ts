// Camelot wheel key picker shown as a popover next to the key filter.
// Clicking a key filters the library to keys that mix from it.

import { keyCompatibility, toCamelot } from '@/lib/camelot';
import { esc } from './html';

const MUSICAL: Record<string, string> = {
  '1A': 'G♯m', '2A': 'D♯m', '3A': 'B♭m', '4A': 'Fm', '5A': 'Cm', '6A': 'Gm',
  '7A': 'Dm', '8A': 'Am', '9A': 'Em', '10A': 'Bm', '11A': 'F♯m', '12A': 'C♯m',
  '1B': 'B', '2B': 'F♯', '3B': 'D♭', '4B': 'A♭', '5B': 'E♭', '6B': 'B♭',
  '7B': 'F', '8B': 'C', '9B': 'G', '10B': 'D', '11B': 'A', '12B': 'E',
};

function point(radius: number, angle: number) {
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
}

function arc(inner: number, outer: number, start: number, end: number) {
  return `M${point(outer, start)}A${outer} ${outer} 0 0 1 ${point(outer, end)}L${point(inner, end)}A${inner} ${inner} 0 0 0 ${point(inner, start)}Z`;
}

export function camelotWheelSvg(selected: string | null, counts: Map<string, number>): string {
  const parts: string[] = [];
  const outer = 140;
  const middle = 98;
  const inner = 58;
  for (let num = 1; num <= 12; num += 1) {
    const start = ((num - 1.5) / 12) * Math.PI * 2;
    const end = ((num - 0.5) / 12) * Math.PI * 2;
    const mid = ((num - 1) / 12) * Math.PI * 2;
    for (const [mode, r0, r1] of [['B', middle, outer], ['A', inner, middle]] as const) {
      const key = `${num}${mode}`;
      const compat = selected ? keyCompatibility(selected, key) : null;
      const state = key === selected ? 'selected' : compat === 2 ? 'smooth' : compat === 1 ? 'workable' : 'other';
      const radius = (r0 + r1) / 2;
      const count = counts.get(key) ?? 0;
      parts.push(`<path d="${arc(r0, r1, start, end)}" class="wheel-seg ${state}" data-key="${key}" tabindex="0" role="button" aria-label="${key} (${MUSICAL[key]}), ${count} tracks"><title>${key} · ${MUSICAL[key]} · ${count} tracks</title></path>`);
      parts.push(`<text x="${(radius * Math.sin(mid)).toFixed(1)}" y="${(-radius * Math.cos(mid) + 1).toFixed(1)}" class="wheel-key ${state}">${key}</text>`);
      parts.push(`<text x="${(radius * Math.sin(mid)).toFixed(1)}" y="${(-radius * Math.cos(mid) + 13).toFixed(1)}" class="wheel-note ${state}">${MUSICAL[key]}</text>`);
    }
  }
  parts.push(`<circle r="${inner - 4}" class="wheel-hub"/>`);
  parts.push(`<text y="-2" class="wheel-hub-key">${esc(selected ?? 'Any')}</text>`);
  parts.push(`<text y="16" class="wheel-hub-note">${selected ? 'mixes shown' : 'pick a key'}</text>`);
  return `<svg viewBox="-150 -150 300 300" class="camelot-wheel" role="group" aria-label="Camelot wheel">${parts.join('')}</svg>`;
}

type WheelOptions = {
  anchor: HTMLElement;
  selected: string | null;
  tracks: Record<string, unknown>[];
  onPick: (key: string) => void;
  onClear: () => void;
};

let openPopover: HTMLElement | null = null;
let closeListeners: (() => void) | null = null;

export function closeCamelotWheel() {
  openPopover?.remove();
  openPopover = null;
  closeListeners?.();
  closeListeners = null;
}

export function isCamelotWheelOpen() {
  return Boolean(openPopover);
}

export function openCamelotWheel(options: WheelOptions) {
  closeCamelotWheel();
  const counts = new Map<string, number>();
  for (const track of options.tracks) {
    const key = toCamelot(track.effective_key ?? track.key);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let selected = options.selected ? toCamelot(options.selected) : null;
  const popover = document.createElement('div');
  popover.className = 'camelot-popover';
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', 'Pick a key');
  const render = () => {
    popover.innerHTML = `
      ${camelotWheelSvg(selected, counts)}
      <div class="camelot-popover-legend">
        <span><i class="smooth"></i>Smooth mix</span><span><i class="workable"></i>Workable</span>
      </div>
      <div class="camelot-popover-actions">
        <button type="button" class="btn secondary" data-wheel-clear>Any key</button>
        <button type="button" class="btn" data-wheel-close>Done</button>
      </div>`;
  };
  render();
  document.body.appendChild(popover);
  const rect = options.anchor.getBoundingClientRect();
  const width = popover.offsetWidth;
  popover.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, rect.left))}px`;
  popover.style.top = `${rect.bottom + 6}px`;
  openPopover = popover;

  const pick = (key: string) => {
    selected = key;
    options.onPick(key);
    render();
    popover.querySelector<SVGPathElement>(`[data-key="${key}"]`)?.focus();
  };
  popover.addEventListener('click', (event) => {
    const target = event.target as Element;
    const seg = target.closest<SVGPathElement>('[data-key]');
    if (seg) {
      pick(seg.dataset.key ?? '');
      return;
    }
    if (target.closest('[data-wheel-clear]')) {
      selected = null;
      options.onClear();
      render();
      return;
    }
    if (target.closest('[data-wheel-close]')) closeCamelotWheel();
  });
  popover.addEventListener('keydown', (event) => {
    const seg = (event.target as Element).closest<SVGPathElement>('[data-key]');
    if (seg && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      pick(seg.dataset.key ?? '');
    }
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeCamelotWheel();
      options.anchor.focus();
    }
  });
  const onDocumentDown = (event: MouseEvent) => {
    if (!popover.contains(event.target as Node) && event.target !== options.anchor) closeCamelotWheel();
  };
  setTimeout(() => document.addEventListener('mousedown', onDocumentDown), 0);
  closeListeners = () => document.removeEventListener('mousedown', onDocumentDown);
  (popover.querySelector<SVGPathElement>(`[data-key="${selected ?? '8A'}"]`))?.focus();
}
