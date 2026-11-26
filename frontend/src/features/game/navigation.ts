/** Pure helpers for keyboard navigation and `?ply=` links (KB 09 "Move list"). */

export type NavAction = 'first' | 'prev' | 'next' | 'last' | 'flip';

const KEYS: Record<string, NavAction> = {
  ArrowLeft: 'prev',
  ArrowRight: 'next',
  Home: 'first',
  End: 'last',
  f: 'flip',
  F: 'flip',
};

/**
 * The action for a keydown, or undefined. Ignores modified keys (browser shortcuts) and
 * typing in form fields.
 */
export function keyToAction(e: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: EventTarget | null;
}): NavAction | undefined {
  if (e.altKey || e.ctrlKey || e.metaKey) return undefined;
  const el = e.target as HTMLElement | null;
  if (el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? '')) {
    return undefined;
  }
  return KEYS[e.key];
}

/** `?ply=34` → 34; anything that isn't a non-negative integer → undefined. */
export function parsePlyParam(raw: string | null): number | undefined {
  if (raw === null || !/^\d{1,4}$/.test(raw)) return undefined;
  return Number(raw);
}

/** The `ply` param to show: none while on the latest ply (following live). */
export function plyParamFor(viewPly: number, ply: number): string | null {
  return viewPly >= ply ? null : String(viewPly);
}
