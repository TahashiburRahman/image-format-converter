import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
const key = 'localconvert-theme-v1';
const scheme = '(prefers-color-scheme: dark)';

export function readTheme(): ThemePreference {
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* Storage may be restricted for local HTML. */ }
  return 'system';
}

export function applyTheme(theme: ThemePreference) {
  document.documentElement.dataset.theme =
    theme === 'system' ? (window.matchMedia(scheme).matches ? 'dark' : 'light') : theme;
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemePreference>(readTheme);
  useEffect(() => {
    try { window.localStorage.setItem(key, theme); } catch { /* Keep the active choice for this visit. */ }
    const system = window.matchMedia(scheme);
    const update = () => applyTheme(theme);
    update();
    if (theme !== 'system') return;
    if (system.addEventListener) {
      system.addEventListener('change', update);
      return () => system.removeEventListener('change', update);
    }
    system.addListener(update);
    return () => system.removeListener(update);
  }, [theme]);
  return { theme, setTheme };
}
