import { useEffect, useState } from 'react';

const STORAGE_KEY_THEME = 'aqualab_theme_v1';

export function useTheme(): {
  isDark: boolean;
  toggleTheme: () => void;
} {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  return {
    isDark,
    toggleTheme: () => setIsDark((d) => !d),
  };
}
