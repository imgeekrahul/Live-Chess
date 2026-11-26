import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { MoveRecord, PlayerRef } from '@chess/shared';
import type { Logger } from '../config/logger.ts';
import type { GameSnapshot } from '../domain/gameState.ts';
import { moverOf } from '../domain/gameState.ts';
import { parsePgn, type ParsedPgn } from '../domain/pgn.ts';
import type { Source, SourceSink } from './types.ts';

/**
 * "Fake live" source (KB 11): plays PGN fixtures one move at a time through the real
 * pipeline, then starts the game again under a new id. For dev, demos and tests.
 */

export interface ReplayOptions {
  files: string[];
  intervalMs: number;
  /** Pause on the final position before restarting. */
  restartDelayMs?: number;
  /** Simulated clock when the PGN has no [%clk] (base + increment, per side). */
  baseMs?: number;
  incrementMs?: number;
  logger: Logger;
}

export const DEFAULT_FIXTURES = ['opera-game.pgn', 'immortal-game.pgn'].map(
  (f) => new URL(`../../fixtures/${f}`, import.meta.url).pathname,
);

/** Fill in clocks as if each move took exactly `thinkMs` (keeps real [%clk] values). */
export function simulateClocks(
  moves: readonly MoveRecord[],
  { baseMs, incrementMs, thinkMs }: { baseMs: number; incrementMs: number; thinkMs: number },
): MoveRecord[] {
  const left = { white: baseMs, black: baseMs };
  return moves.map((m) => {
    if (m.clockMs !== undefined) return m;
    const side = moverOf(m);
    left[side] = Math.max(0, left[side] - thinkMs) + incrementMs;
    return { ...m, clockMs: left[side] };
  });
}

const slug = (file: string) => basename(file).replace(/\.pgn$/i, '');

function player(game: ParsedPgn, color: 'White' | 'Black', gameSlug: string): PlayerRef {
  const h = game.headers;
  const rating = Number(h[`${color}Elo`]);
  return {
    id: `replay-${gameSlug}-${color.toLowerCase()}`,
    name: h[color] || color,
    ...(h[`${color}Title`] && { title: h[`${color}Title`] }),
    ...(Number.isInteger(rating) && rating > 0 && { rating }),
  };
}

/** Snapshot of the replayed game after `k` plies. */
export function replaySnapshot(
  game: ParsedPgn,
  moves: readonly MoveRecord[],
  gameSlug: string,
  cycle: number,
  k: number,
): GameSnapshot {
  const done = k >= moves.length;
  const id = `replay-${gameSlug}-${cycle}`;
  return {
    id,
    source: 'replay',
    sourceId: id,
    white: player(game, 'White', gameSlug),
    black: player(game, 'Black', gameSlug),
    initialFen: game.initialFen,
    moves: moves.slice(0, k),
    result: done ? game.result : '*',
    ...(done && game.termination !== undefined && { termination: game.termination }),
  };
}

export class ReplaySource implements Source {
  readonly name = 'replay';
  readonly #o: Required<ReplayOptions>;
  readonly #timers = new Set<NodeJS.Timeout>();
  #stopped = false;

  constructor(options: ReplayOptions) {
    this.#o = { restartDelayMs: 15_000, baseMs: 10 * 60_000, incrementMs: 5_000, ...options };
  }

  async start(sink: SourceSink): Promise<void> {
    for (const file of this.#o.files) {
      const game = parsePgn(await readFile(file, 'utf8'));
      if (game.error) {
        this.#o.logger.warn({ file, error: game.error }, 'replay fixture has an illegal move');
      }
      if (game.moves.length === 0) continue;
      this.#play(sink, game, slug(file), 1);
    }
    this.#o.logger.info({ games: this.#o.files.length }, 'replay source started');
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    for (const t of this.#timers) clearTimeout(t);
    this.#timers.clear();
  }

  #play(sink: SourceSink, game: ParsedPgn, gameSlug: string, cycle: number): void {
    const { intervalMs, baseMs, incrementMs, restartDelayMs } = this.#o;
    const moves = simulateClocks(game.moves, { baseMs, incrementMs, thinkMs: intervalMs });
    const label = `Replay · ${game.headers.Event ?? gameSlug}`;
    const snap = (k: number) => replaySnapshot(game, moves, gameSlug, cycle, k);

    void sink.ingest(snap(0));
    sink.setFeatured(`replay:${gameSlug}`, { gameId: snap(0).id, label });

    let k = 0;
    const tick = () => {
      if (this.#stopped) return;
      k++;
      void sink.ingest(snap(k));
      if (k < moves.length) this.#after(intervalMs, tick);
      else this.#after(restartDelayMs, () => this.#play(sink, game, gameSlug, cycle + 1));
    };
    this.#after(intervalMs, tick);
  }

  #after(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.#timers.delete(t);
      fn();
    }, ms);
    this.#timers.add(t);
  }
}
