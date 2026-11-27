import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../app/useTheme.ts';

const LABELS = { system: 'System theme', light: 'Light theme', dark: 'Dark theme' } as const;
const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

export function ThemeToggle() {
  const { preference, cycle } = useTheme();
  const Icon = ICONS[preference];
  return (
    <button
      type="button"
      onClick={cycle}
      className="flex size-11 items-center justify-center rounded-[10px] border border-border bg-surface text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
      aria-label={`${LABELS[preference]} (click to change)`}
      title={LABELS[preference]}
    >
      <Icon size={18} aria-hidden />
    </button>
  );
}
