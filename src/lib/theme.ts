export const THEME_STORAGE_KEY = 'frameflow.theme.v1';

export type ThemeMode = 'light' | 'dark';

/** Reads saved light/dark preference or falls back to OS media query cleanly. */
export function readThemePreference(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
  } catch {
    // Storage blocked: fall back to system preference.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Applies the theme attribute, updates toggle UI state, and persists when storage allows. */
export function applyThemePreference(theme: ThemeMode, toggleBtn?: HTMLButtonElement): void {
  document.documentElement.dataset.theme = theme;
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(theme === 'dark'));
    toggleBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore when browser storage is blocked.
  }
}
