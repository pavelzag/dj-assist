// Generic context menu with one level of submenus and keyboard navigation.

import { esc } from './html';

export type MenuItem =
  | { kind?: 'item'; label: string; shortcut?: string; danger?: boolean; disabled?: boolean; run?: () => void; submenu?: MenuItem[] }
  | { kind: 'separator' }
  | { kind: 'heading'; label: string };

let activeMenu: HTMLElement | null = null;
let activeSubmenu: HTMLElement | null = null;
let teardown: (() => void) | null = null;
let restoreFocus: HTMLElement | null = null;
let subCloseTimer: ReturnType<typeof setTimeout> | null = null;

function cancelSubClose() {
  if (subCloseTimer) clearTimeout(subCloseTimer);
  subCloseTimer = null;
}

/** Close the submenu after a short grace period so the pointer can travel to it diagonally. */
function scheduleSubClose() {
  cancelSubClose();
  subCloseTimer = setTimeout(() => {
    subCloseTimer = null;
    activeSubmenu?.remove();
    activeSubmenu = null;
  }, 350);
}

export function closeContextMenu(options: { restoreFocus?: boolean } = {}) {
  cancelSubClose();
  activeSubmenu?.remove();
  activeSubmenu = null;
  activeMenu?.remove();
  activeMenu = null;
  teardown?.();
  teardown = null;
  if (options.restoreFocus && restoreFocus?.isConnected) restoreFocus.focus();
  restoreFocus = null;
}

export function isContextMenuOpen() {
  return Boolean(activeMenu);
}

function buildMenu(items: MenuItem[]): HTMLElement {
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = items.map((item, index) => {
    if (item.kind === 'separator') return '<div class="context-menu-sep" role="separator"></div>';
    if (item.kind === 'heading') return `<div class="context-menu-heading">${esc(item.label)}</div>`;
    const hasSub = Boolean(item.submenu?.length);
    return `<button type="button" role="menuitem" class="context-menu-item${item.danger ? ' danger' : ''}" data-index="${index}" ${item.disabled ? 'disabled' : ''} ${hasSub ? 'aria-haspopup="menu"' : ''}>
      <span>${esc(item.label)}</span>${hasSub ? '<span class="context-menu-shortcut">▸</span>' : item.shortcut ? `<kbd class="context-menu-shortcut">${esc(item.shortcut)}</kbd>` : ''}
    </button>`;
  }).join('');
  return menu;
}

function place(menu: HTMLElement, x: number, y: number) {
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - width - 6))}px`;
  menu.style.top = `${Math.max(6, Math.min(y, window.innerHeight - height - 6))}px`;
}

function focusables(menu: HTMLElement) {
  return [...menu.querySelectorAll<HTMLButtonElement>('.context-menu-item:not([disabled])')];
}

function bindMenu(menu: HTMLElement, items: MenuItem[], parentButton: HTMLButtonElement | null) {
  const isSub = Boolean(parentButton);
  const openSub = (button: HTMLButtonElement, focusFirst: boolean) => {
    const item = items[Number(button.dataset.index)];
    if (!item || item.kind === 'separator' || item.kind === 'heading' || !item.submenu?.length) return;
    cancelSubClose();
    activeSubmenu?.remove();
    const sub = buildMenu(item.submenu);
    sub.classList.add('submenu');
    document.body.appendChild(sub);
    const rect = button.getBoundingClientRect();
    const fitsRight = rect.right + sub.offsetWidth + 6 < window.innerWidth;
    place(sub, fitsRight ? rect.right + 2 : rect.left - sub.offsetWidth - 2, rect.top - 4);
    bindMenu(sub, item.submenu, button);
    activeSubmenu = sub;
    sub.addEventListener('mouseenter', cancelSubClose);
    if (focusFirst) focusables(sub)[0]?.focus();
  };
  menu.addEventListener('contextmenu', (event) => event.preventDefault());
  menu.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('.context-menu-item');
    if (!button || button.disabled) return;
    const item = items[Number(button.dataset.index)];
    if (!item || item.kind === 'separator' || item.kind === 'heading') return;
    if (item.submenu?.length) {
      openSub(button, false);
      return;
    }
    closeContextMenu({ restoreFocus: true });
    item.run?.();
  });
  if (!isSub) {
    menu.addEventListener('mouseover', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('.context-menu-item');
      if (!button) return;
      const item = items[Number(button.dataset.index)];
      if (item && item.kind !== 'separator' && item.kind !== 'heading' && item.submenu?.length) openSub(button, false);
      else scheduleSubClose();
    });
    menu.addEventListener('mouseleave', () => {
      if (activeSubmenu) scheduleSubClose();
    });
  }
  menu.addEventListener('keydown', (event) => {
    const buttons = focusables(menu);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(index + 1) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(index - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'ArrowRight' && !isSub && index >= 0) {
      event.preventDefault();
      openSub(buttons[index], true);
    } else if (event.key === 'ArrowLeft' && isSub) {
      event.preventDefault();
      activeSubmenu?.remove();
      activeSubmenu = null;
      parentButton?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeContextMenu({ restoreFocus: true });
    } else if (event.key === 'Tab') {
      event.preventDefault();
    }
  });
}

export function openContextMenu(options: { x: number; y: number; items: MenuItem[]; returnFocusTo?: HTMLElement | null }) {
  closeContextMenu();
  restoreFocus = options.returnFocusTo ?? (document.activeElement as HTMLElement | null);
  const menu = buildMenu(options.items);
  document.body.appendChild(menu);
  place(menu, options.x, options.y);
  bindMenu(menu, options.items, null);
  activeMenu = menu;
  // The menu stays until the user picks an item, presses Escape, or presses the
  // mouse outside it (e.g. on another song). Scrolling, background list
  // refreshes and window blur must not dismiss it.
  const openedAt = performance.now();
  const onDown = (event: MouseEvent) => {
    // Ignore the very mousedown that spawned the menu (right button / ctrl-click).
    if (event.timeStamp <= openedAt) return;
    const target = event.target as Node;
    if (activeMenu?.contains(target) || activeSubmenu?.contains(target)) return;
    closeContextMenu();
  };
  document.addEventListener('mousedown', onDown, true);
  teardown = () => {
    document.removeEventListener('mousedown', onDown, true);
  };
  focusables(menu)[0]?.focus();
}
