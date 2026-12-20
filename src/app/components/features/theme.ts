// Light/dark theme. The preference is 'system' (default), 'dark' or 'light';
// the resolved theme is written to <html data-theme>, which globals.css uses.

export type ThemePreference = 'system' | 'dark' | 'light';

export function parseThemePreference(value: unknown): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

let mediaQuery: MediaQueryList | null = null;
let mediaListener: (() => void) | null = null;

function resolve(preference: ThemePreference): 'dark' | 'light' {
  if (preference !== 'system') return preference;
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(preference: ThemePreference): 'dark' | 'light' {
  const root = document.documentElement;
  const resolved = resolve(preference);
  root.dataset.theme = resolved;
  root.dataset.themePreference = preference;
  if (mediaQuery && mediaListener) mediaQuery.removeEventListener('change', mediaListener);
  mediaQuery = null;
  mediaListener = null;
  if (preference === 'system') {
    try {
      mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
      mediaListener = () => { root.dataset.theme = resolve('system'); };
      mediaQuery.addEventListener('change', mediaListener);
    } catch {
      /* matchMedia unavailable */
    }
  }
  return resolved;
}

export function currentResolvedTheme(): 'dark' | 'light' {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}
