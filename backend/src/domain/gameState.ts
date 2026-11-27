import { isDeepStrictEqual } from 'node:util';
import type {
  Clocks,
  Color,
  GameEndEvent,
  GameMetaEvent,
  GameMoveEvent,
  GameResetEvent,
  GameSource,
  GameState,
  GameStatus,
  GameSummary,
  MoveRecord,
  PlayerRef,
  Result,
} from '@chess/shared';
import { diffMoves, type MoveDiff } from './diff.ts';

/** What a source adapter reports about one game, in full, every time (KB 03 adapter contract). */
export interface GameSnapshot {
  id: string;
  source: GameSource;
  sourceId: string;
  eventId?: string;
  roundId?: string;
  white: PlayerRef;
  black: PlayerRef;
  initialFen: string;
  moves: MoveRecord[];
  result: Result;
  termination?: string;
  /** Defaults to 'live' while result is '*', else 'finished'. */
  status?: GameStatus;
  /** Explicit current clocks (e.g. Lichess TV `wc`/`bc`); otherwise derived from move clocks. */
  clocks?: { whiteMs?: number; blackMs?: number };
  /**
   * When the clock values were true, if earlier than "now" (e.g. a broadcast game joined
   * while a player has been thinking for minutes). Only used when the clocks change.
   */
  clocksAt?: string;
}

/** Messages published on `live:game:{id}`; `event` is the Socket.IO event name. */
export type GameLiveEvent =
  | { event: 'game:move'; payload: GameMoveEvent }
  | { event: 'game:reset'; payload: GameResetEvent }
  | { event: 'game:end'; payload: GameEndEvent }
  | { event: 'game:meta'; payload: GameMetaEvent };

export function sideToMove(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'black' : 'white';
}

/** The side that played `move` (opposite of the side to move afterwards). */
export function moverOf(move: MoveRecord): Color {
  return sideToMove(move.fen) === 'white' ? 'black' : 'white';
}

/** Latest known clock per side among the first `uptoPly` moves. */
export function clocksFromMoves(
  moves: readonly MoveRecord[],
  uptoPly = moves.length,
): { whiteMs?: number; blackMs?: number } {
  let whiteMs: number | undefined;
  let blackMs: number | undefined;
  for (let i = Math.min(uptoPly, moves.length) - 1; i >= 0; i--) {
    const m = moves[i]!;
    if (m.clockMs === undefined) continue;
    if (moverOf(m) === 'white') whiteMs ??= m.clockMs;
    else blackMs ??= m.clockMs;
    if (whiteMs !== undefined && blackMs !== undefined) break;
  }
  return {
    ...(whiteMs !== undefined && { whiteMs }),
    ...(blackMs !== undefined && { blackMs }),
  };
}

function withoutUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Pure reducer: previous state + fresh snapshot → next state + the live events to publish.
 * `now` is an ISO timestamp (injected for testability).
 */
export function reduceGame(
  prev: GameState | null,
  snap: GameSnapshot,
  now: string,
): { state: GameState; events: GameLiveEvent[]; diff: MoveDiff } {
  const prevMoves = prev?.moves ?? [];
  const diff = diffMoves(prevMoves, snap.moves);

  // Keep the original receive time of moves we already had.
  const common = diff.kind === 'reset' ? diff.firstChangedPly - 1 : prevMoves.length;
  const moves: MoveRecord[] = snap.moves.map((m, i) =>
    withoutUndefined({ ...m, at: (i < common ? prevMoves[i]?.at : undefined) ?? m.at ?? now }),
  );

  const values = withoutUndefined({ ...clocksFromMoves(moves), ...snap.clocks });
  const clocksChanged =
    !prev ||
    diff.kind !== 'none' ||
    prev.clocks.whiteMs !== values.whiteMs ||
    prev.clocks.blackMs !== values.blackMs;
  const clocks: Clocks = {
    ...values,
    updatedAt: clocksChanged ? (snap.clocksAt ?? now) : prev.clocks.updatedAt,
  };

  const fen = moves.at(-1)?.fen ?? snap.initialFen;
  const status: GameStatus = snap.status ?? (snap.result === '*' ? 'live' : 'finished');

  const state: GameState = withoutUndefined({
    id: snap.id,
    source: snap.source,
    sourceId: snap.sourceId,
    eventId: snap.eventId,
    roundId: snap.roundId,
    white: snap.white,
    black: snap.black,
    initialFen: snap.initialFen,
    moves,
    fen,
    turn: sideToMove(fen),
    clocks,
    status,
    result: snap.result,
    termination: snap.termination,
    ply: moves.length,
    updatedAt: prev && isSameGame(prev, { moves, clocks, status, snap }) ? prev.updatedAt : now,
  });

  const events: GameLiveEvent[] = [];
  if (!prev) return { state, events, diff }; // nobody can be subscribed to a game we never had

  if (diff.kind === 'append') {
    for (const m of moves.slice(prevMoves.length)) {
      const isLast = m.ply === moves.length;
      events.push({
        event: 'game:move',
        payload: {
          gameId: state.id,
          ply: m.ply,
          san: m.san,
          uci: m.uci,
          fen: m.fen,
          clocks: isLast ? clocks : { ...clocksFromMoves(moves, m.ply), updatedAt: m.at ?? now },
          at: m.at ?? now,
        },
      });
    }
  } else if (diff.kind === 'reset') {
    events.push({ event: 'game:reset', payload: { gameId: state.id, state } });
  }

  const finishing = prev.result === '*' && state.result !== '*';
  const playersChanged =
    !isDeepStrictEqual(prev.white, state.white) || !isDeepStrictEqual(prev.black, state.black);
  if (playersChanged || (prev.status !== state.status && !finishing && diff.kind !== 'reset')) {
    events.push({
      event: 'game:meta',
      payload: { gameId: state.id, white: state.white, black: state.black, status: state.status },
    });
  }
  if (finishing) {
    events.push({
      event: 'game:end',
      payload: withoutUndefined({
        gameId: state.id,
        result: state.result,
        termination: state.termination,
      }),
    });
  }

  return { state, events, diff };
}

function isSameGame(
  prev: GameState,
  next: { moves: MoveRecord[]; clocks: Clocks; status: GameStatus; snap: GameSnapshot },
): boolean {
  return (
    prev.status === next.status &&
    prev.result === next.snap.result &&
    prev.termination === next.snap.termination &&
    isDeepStrictEqual(prev.white, next.snap.white) &&
    isDeepStrictEqual(prev.black, next.snap.black) &&
    isDeepStrictEqual(prev.clocks, next.clocks) &&
    isDeepStrictEqual(prev.moves, next.moves)
  );
}

/** Compact form for mini boards (home grid). */
export function toSummary(state: GameState, label?: string, board?: number): GameSummary {
  const lastMove = state.moves.at(-1)?.uci;
  return withoutUndefined({
    gameId: state.id,
    white: state.white,
    black: state.black,
    fen: state.fen,
    lastMove,
    clocks: state.clocks,
    status: state.status,
    result: state.result,
    ply: state.ply,
    label,
    roundId: state.roundId,
    board,
  });
}
