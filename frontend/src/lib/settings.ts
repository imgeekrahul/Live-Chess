import { create } from 'zustand';

/** Viewer preferences kept in localStorage (theme lives separately, see theme.ts). */
export const SETTINGS_STORAGE_KEY = 'settings';

interface Settings {
  /** Move sounds; off by default (D-19). */
  sound: boolean;
}

const DEFAULTS: Settings = { sound: false };

export function parseSettings(raw: string | null): Settings {
  try {
    const v = JSON.parse(raw ?? '{}') as Partial<Settings> | null;
    return { sound: v?.sound === true };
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
  toggleSound: () => void;
}

export const useSettings = create<SettingsStore>()((set, get) => ({
  ...read(),
  toggleSound: () => {
    const next = { sound: !get().sound };
    set(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Not persisted; still works for this visit.
    }
  },
}));
