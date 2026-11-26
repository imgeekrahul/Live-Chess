import { useCallback, useEffect, useState } from 'react';
import {
  nextPreference,
  readPreference,
  resolveTheme,
  writePreference,
  type ThemePreference,
} from '../lib/theme.ts';

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);

  useEffect(() => {
    const mq = media();
    const apply = () => {
      document.documentElement.dataset.theme = resolveTheme(preference, mq.matches);
    };
    apply();
    if (preference !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [preference]);

  const cycle = useCallback(() => {
    setPreference((p) => {
      const next = nextPreference(p);
      writePreference(next);
      return next;
    });
  }, []);

  return { preference, cycle };
}
