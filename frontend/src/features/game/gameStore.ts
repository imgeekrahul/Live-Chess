import type { Color, GameEndEvent, GameMetaEvent, GameMoveEvent, GameState } from '@chess/shared';
import { create } from 'zustand';
import {
  applyEnd,
  applyMeta,
  applyMove,
  nextViewPly,
  shouldLoad,
  type MoveOutcome,
} from './liveGame.ts';

interface GameStore {
  game: GameState | null;
  /** The ply on the board; equals game.ply while following live. */
  viewPly: number;
  orientation: Color;

  /** Load a REST snapshot (ignored if older than what we hold). */
  load: (game: GameState) => void;
  /** Source rewrote history (`game:reset`): always replace. */
  reset: (game: GameState) => void;
  applyMove: (e: GameMoveEvent) => MoveOutcome;
  end: (e: GameEndEvent) => void;
  meta: (e: GameMetaEvent) => void;
  setViewPly: (ply: number) => void;
  flip: () => void;
  clear: () => void;
}

/** One game page at a time, so one store (KB 09). */
export const useGameStore = create<GameStore>()((set, get) => {
  const replace = (game: GameState) =>
    set((s) => {
      const sameGame = s.game?.id === game.id;
      return {
        game,
        viewPly: sameGame ? nextViewPly(s.viewPly, s.game!.ply, game.ply) : game.ply,
      };
    });

  return {
    game: null,
    viewPly: 0,
    orientation: 'white',

    load: (game) => {
      if (shouldLoad(get().game, game)) replace(game);
    },
    reset: replace,
    applyMove: (e) => {
      const { game, viewPly } = get();
      if (!game || game.id !== e.gameId) return 'duplicate';
      const r = applyMove(game, e);
      if (r.outcome === 'applied') {
        set({ game: r.game, viewPly: nextViewPly(viewPly, game.ply, r.game.ply) });
      }
      return r.outcome;
    },
    end: (e) => {
      const { game } = get();
      if (game?.id === e.gameId) set({ game: applyEnd(game, e) });
    },
    meta: (e) => {
      const { game } = get();
      if (game?.id === e.gameId) set({ game: applyMeta(game, e) });
    },
    setViewPly: (ply) => {
      const max = get().game?.ply ?? 0;
      set({ viewPly: Math.max(0, Math.min(max, ply)) });
    },
    flip: () => set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' })),
    clear: () => set({ game: null, viewPly: 0 }),
  };
});
