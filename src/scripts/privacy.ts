import { applyThemePreference, readThemePreference } from '../lib/theme';

const toggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement | null;

applyThemePreference(readThemePreference(), toggleBtn ?? undefined);

if (toggleBtn) {
  toggleBtn.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    applyThemePreference(current === 'dark' ? 'light' : 'dark', toggleBtn);
  });
}
