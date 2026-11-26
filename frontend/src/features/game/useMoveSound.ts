import { useEffect, useRef } from 'react';
import { useSettings } from '../../lib/settings.ts';
import { playMoveSound, soundForSan } from '../../lib/sound.ts';
import { useGameStore } from './gameStore.ts';

/** Plays a sound when the board steps forward by one ply (a live move or "next"). */
export function useMoveSound() {
  const enabled = useSettings((s) => s.sound);
  const viewPly = useGameStore((s) => s.viewPly);
  const gameId = useGameStore((s) => s.game?.id);
  const san = useGameStore((s) => (s.viewPly > 0 ? s.game?.moves[s.viewPly - 1]?.san : undefined));
  const prev = useRef<{ gameId?: string; viewPly: number }>({ gameId, viewPly });

  useEffect(() => {
    const before = prev.current;
    prev.current = { gameId, viewPly };
    if (!enabled || !san || before.gameId !== gameId || viewPly !== before.viewPly + 1) return;
    playMoveSound(soundForSan(san));
  }, [enabled, gameId, viewPly, san]);
}
