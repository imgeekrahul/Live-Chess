import type {
  Clocks,
  GameEndEvent,
  GameMetaEvent,
  GameMoveEvent,
  GameState,
  MoveRecord,
} from '@chess/shared';
import { turnFromFen } from '../../lib/chess.ts';

/**
 * Pure live-game logic for the game page (KB 09 "Live game state"). The Zustand store in
 * gameStore.ts is a thin wrapper around these functions, so they are unit-tested directly.
 */

export type MoveOutcome =
  /** Appended: the event was the next ply. */
  | 'applied'
  /** Already have this ply (e.g. it arrived in the REST snapshot too). Ignored. */
  | 'duplicate'
  /** A ply is missing; the caller must refetch the full state. */
  | 'gap';

export function applyMove(
  game: GameState,
  e: GameMoveEvent,
): { game: GameState; outcome: MoveOutcome } {
  if (e.ply <= game.ply) return { game, outcome: 'duplicate' };
  if (e.ply !== game.ply + 1) return { game, outcome: 'gap' };
  const mover = turnFromFen(e.fen) === 'white' ? 'black' : 'white';
  const move: MoveRecord = {
    ply: e.ply,
    san: e.san,
    uci: e.uci,
    fen: e.fen,
    at: e.at,
    ...((mover === 'white' ? e.clocks.whiteMs : e.clocks.blackMs) !== undefined && {
      clockMs: mover === 'white' ? e.clocks.whiteMs : e.clocks.blackMs,
    }),
  };
  return {
    outcome: 'applied',
    game: {
      ...game,
      moves: [...game.moves, move],
      ply: e.ply,
      fen: e.fen,
      turn: turnFromFen(e.fen),
      clocks: e.clocks,
      updatedAt: e.at,
    },
  };
}

export function applyEnd(game: GameState, e: GameEndEvent): GameState {
  return {
    ...game,
    status: 'finished',
    result: e.result,
    ...(e.termination !== undefined && { termination: e.termination }),
  };
}

export function applyMeta(game: GameState, e: GameMetaEvent): GameState {
  return {
    ...game,
    ...(e.white && { white: e.white }),
    ...(e.black && { black: e.black }),
    ...(e.status && { status: e.status }),
  };
}

/**
 * Should a fetched snapshot replace what we hold? Yes for another game or anything at least
 * as recent; no for an older (e.g. HTTP-cached) copy, which would roll back live moves.
 */
export function shouldLoad(current: GameState | null, next: GameState): boolean {
  if (!current || current.id !== next.id) return true;
  return Date.parse(next.updatedAt) >= Date.parse(current.updatedAt);
}

/** Follow-live rule: if the viewer was on the latest ply, move with the game; else stay. */
export function nextViewPly(viewPly: number, prevPly: number, newPly: number): number {
  return viewPly >= prevPly ? newPly : Math.min(viewPly, newPly);
}

export function fenAt(game: GameState, ply: number): string {
  return ply <= 0 ? game.initialFen : (game.moves[ply - 1]?.fen ?? game.fen);
}

/**
 * Clocks to show at `ply`. At the live ply: the live clocks (the side to move counts down).
 * When browsing history: each side's remaining time after its last move up to `ply`, frozen.
 */
export function clocksAt(game: GameState, ply: number): { clocks: Clocks; frozen: boolean } {
  if (ply >= game.ply) return { clocks: game.clocks, frozen: false };
  const clocks: Clocks = { updatedAt: game.clocks.updatedAt };
  for (let i = ply - 1; i >= 0; i--) {
    const m = game.moves[i]!;
    if (m.clockMs === undefined) continue;
    const mover = turnFromFen(m.fen) === 'white' ? 'black' : 'white';
    if (mover === 'white') clocks.whiteMs ??= m.clockMs;
    else clocks.blackMs ??= m.clockMs;
  }
  // Before a side's first move, it still has its starting time; use the earliest value we know.
  const first = (side: 'white' | 'black') =>
    game.moves.find((m) => (turnFromFen(m.fen) === 'white' ? 'black' : 'white') === side)?.clockMs;
  clocks.whiteMs ??= first('white');
  clocks.blackMs ??= first('black');
  return { clocks, frozen: true };
}

const TERMINATIONS: Record<string, string> = {
  mate: 'checkmate',
  checkmate: 'checkmate',
  resign: 'resignation',
  resignation: 'resignation',
  outoftime: 'time',
  timeout: 'time',
  time: 'time',
  'time forfeit': 'time',
  abandoned: 'abandonment',
  forfeit: 'forfeit',
  stalemate: 'stalemate',
  draw: 'agreement',
  agreement: 'agreement',
};

/** "White wins by resignation", "Draw by stalemate", "Game aborted". */
export function describeResult(game: GameState): string | undefined {
  if (game.status !== 'finished') return undefined;
  const how = game.termination ? TERMINATIONS[game.termination.toLowerCase()] : undefined;
  const by = how ? ` by ${how}` : '';
  if (game.result === '1-0') return `White wins${by}`;
  if (game.result === '0-1') return `Black wins${by}`;
  if (game.result === '1/2-1/2') return `Draw${by}`;
  return game.termination === 'aborted' ? 'Game aborted' : 'Game over';
}

export interface MoveRow {
  number: number;
  white?: MoveRecord;
  black?: MoveRecord;
}

/** Pairs for the move list (`12. Nf3 Nc6`), honouring a non-standard start (black to move). */
export function moveRows(game: Pick<GameState, 'initialFen' | 'moves'>): MoveRow[] {
  const parts = game.initialFen.split(' ');
  let number = Number(parts[5]) || 1;
  let side = parts[1] === 'b' ? 'black' : 'white';
  const rows: MoveRow[] = [];
  let row: MoveRow | undefined;
  for (const m of game.moves) {
    if (side === 'white') {
      row = { number, white: m };
      rows.push(row);
      side = 'black';
    } else {
      if (!row) rows.push((row = { number }));
      row.black = m;
      row = undefined;
      number++;
      side = 'white';
    }
  }
  return rows;
}
