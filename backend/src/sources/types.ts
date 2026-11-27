import type { RoundInfo } from '@chess/shared';
import type { GameSnapshot } from '../domain/gameState.ts';

export interface FeaturedEntry {
  gameId: string;
  /** Shown on the home card, e.g. "Lichess TV · Blitz". */
  label: string;
}

/** What a source adapter talks to (implemented by the Ingestor). */
export interface SourceSink {
  ingest(snapshot: GameSnapshot): Promise<void>;
  /** Put a game in a named home-page slot (e.g. one per TV channel); null clears the slot. */
  setFeatured(slot: string, entry: FeaturedEntry | null): void;
  /** Create/replace a tournament round's info and board list (round page, KB 07). */
  setRound(round: RoundInfo): Promise<void>;
}

/** One adapter per provider (KB 03 "The source adapter contract"). */
export interface Source {
  readonly name: string;
  start(sink: SourceSink): Promise<void>;
  stop(): Promise<void>;
}
