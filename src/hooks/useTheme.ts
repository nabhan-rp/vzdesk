import { useEffect, useState } from 'react';
import type { ThemeMode } from '../types/desk';
import { addMediaQueryListener, safeStorageGet, safeStorageSet } from '../utils/browserCompat';

const STORAGE_KEY = 'vz_theme';

export function useTheme() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = safeStorageGet(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    const hasMatchMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
    const apply = (mode: ThemeMode) => {
      const prefersDark = hasMatchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
        : false;
      const shouldDark = mode === 'dark' || (mode === 'system' && prefersDark);
      root.classList.toggle('dark', shouldDark);
    };

    apply(theme);
    safeStorageSet(STORAGE_KEY, theme);

    if (theme === 'system' && hasMatchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      return addMediaQueryListener(mq, () => apply('system'));
    }
  }, [theme]);

  return { theme, setTheme };
}
