import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { useGameStore } from './gameStore.ts';
import { parsePlyParam, plyParamFor } from './navigation.ts';

/**
 * Two-way sync between `?ply=` and the viewed ply. On first load of a game the param wins;
 * after that the URL follows the board, replacing history instead of pushing every step.
 */
export function usePlyParam(gameId: string) {
  const [params, setParams] = useSearchParams();
  const loaded = useGameStore((s) => s.game?.id === gameId);
  const viewPly = useGameStore((s) => s.viewPly);
  const ply = useGameStore((s) => s.game?.ply ?? 0);
  const appliedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!loaded) return;
    if (appliedFor.current !== gameId) {
      appliedFor.current = gameId;
      const fromUrl = parsePlyParam(params.get('ply'));
      // Compare the clamped value: `?ply=999` on a 40-ply game means "latest".
      if (fromUrl !== undefined && Math.min(fromUrl, ply) !== viewPly) {
        useGameStore.getState().setViewPly(fromUrl);
        return; // runs again with the new viewPly
      }
    }
    const want = plyParamFor(viewPly, ply);
    if (params.get('ply') === want) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (want === null) next.delete('ply');
        else next.set('ply', want);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [loaded, gameId, viewPly, ply, params, setParams]);
}
