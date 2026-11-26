import { create } from 'zustand';

/** Viewer preferences kept in localStorage (theme lives separately, see theme.ts). */
export const SETTINGS_STORAGE_KEY = 'settings';

export interface Settings {
  /** Move sounds; off by default (D-19). */
  sound: boolean;
  /** Stockfish eval bar; off by default, the engine downloads only when turned on. */
  engine: boolean;
}

const DEFAULTS: Settings = { sound: false, engine: false };

export function parseSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Settings> | null;
    return { sound: v?.sound === true, engine: v?.engine === true };
  } catch {
    return DEFAULTS;
  }
}

function read(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return DEFAULTS; // storage blocked (private mode, sandboxed iframe)
  }
}

interface SettingsStore extends Settings {
  toggle: (key: keyof Settings) => void;
}

export const useSettings = create<SettingsStore>()((set, get) => ({
  ...read(),
  toggle: (key) => {
    const { sound, engine } = get();
    const next: Settings = { sound, engine, [key]: !get()[key] };
    set(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not persisted; still works for this visit.
    }
  },
}));
