import { z } from 'zod';

/** Matches (KB 16, D-84..D-90): the list the viewer starts from and the admin controls. */

const Id = z.string().min(1).max(64);

export const MatchCategorySchema = z.enum(['elite', 'open', 'team', 'youth', 'online']);
export type MatchCategory = z.infer<typeof MatchCategorySchema>;

/**
 * Something the worker found upstream: one Lichess broadcast tournament (with its current
 * round) or Lichess TV. Written by the worker to the store doc `catalog`.
 */
export const CatalogEntrySchema = z.object({
  /** Our event id (`bcast-t-…` or `lichess-tv`); also the match id in URLs. */
  id: Id,
  source: z.enum(['lichess-broadcast', 'lichess-tv']),
  name: z.string().min(1).max(200),
  /** Lichess tier 3–5; undefined for TV. */
  tier: z.number().int().optional(),
  sourceUrl: z.url().optional(),
  info: z
    .object({
      format: z.string().max(200).optional(),
      location: z.string().max(200).optional(),
      timeControl: z.string().max(300).optional(),
    })
    .default({}),
  /** The round being played now (or next). */
  round: z.object({
    id: Id,
    name: z.string().min(1).max(200),
    ongoing: z.boolean(),
    startsAt: z.number().optional(),
  }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type CatalogEntry = z.infer<typeof CatalogEntrySchema>;

/** Admin choices for one match (store doc `match-settings`, keyed by match id). */
export const MatchSettingsSchema = z.object({
  visible: z.boolean().optional(),
  featured: z.boolean().optional(),
  displayName: z.string().trim().max(200).optional(),
  category: MatchCategorySchema.optional(),
  order: z.number().int().min(1).max(999).optional(),
  hiddenBoards: z.array(z.number().int().positive()).max(500).optional(),
  featuredBoard: z.number().int().positive().optional(),
});
export type MatchSettings = z.infer<typeof MatchSettingsSchema>;

/** `PATCH /api/admin/matches/:id` body: any subset; `null` clears a field. */
export const MatchSettingsPatchSchema = z
  .object({
    /** `null` = back to the default rule (D-88). */
    visible: z.boolean().nullable(),
    featured: z.boolean(),
    displayName: z.string().trim().max(200).nullable(),
    category: MatchCategorySchema.nullable(),
    order: z.number().int().min(1).max(999).nullable(),
    hiddenBoards: z.array(z.number().int().positive()).max(500),
    featuredBoard: z.number().int().positive().nullable(),
  })
  .partial()
  .strict();
export type MatchSettingsPatch = z.infer<typeof MatchSettingsPatchSchema>;

/** One row of the viewer's match list (screen 1). */
export const MatchSummarySchema = z.object({
  id: Id,
  name: z.string(),
  category: MatchCategorySchema,
  featured: z.boolean(),
  status: z.enum(['live', 'upcoming']),
  round: z.object({
    id: Id,
    name: z.string(),
    /** e.g. 2 and 9 for "Round 2 of 9", when known. */
    number: z.number().int().positive().optional(),
    total: z.number().int().positive().optional(),
    startsAt: z.number().optional(),
  }),
  /** "10-player round robin · London · 90 min + 30 s". */
  meta: z.string(),
  /** Up to 3 "Svane 2622" strings, strongest first. */
  topPlayers: z.array(z.string()),
  /** Null when the match is visible but not streamed yet. */
  boards: z.number().int().nonnegative().nullable(),
  liveBoards: z.number().int().nonnegative().nullable(),
  sourceUrl: z.url().optional(),
});
export type MatchSummary = z.infer<typeof MatchSummarySchema>;

export const MatchesResponseSchema = z.object({ matches: z.array(MatchSummarySchema) });
export type MatchesResponse = z.infer<typeof MatchesResponseSchema>;

/** Rounds of a tournament (store doc `event:<id>`, refreshed by the worker). */
export const EventRoundSchema = z.object({
  id: Id,
  name: z.string(),
  status: z.enum(['live', 'finished', 'upcoming']),
  startsAt: z.number().optional(),
});
export type EventRound = z.infer<typeof EventRoundSchema>;

/** `GET /api/matches/:id`. */
export const MatchDetailResponseSchema = z.object({
  match: MatchSummarySchema,
  rounds: z.array(EventRoundSchema),
  currentRoundId: Id,
});
export type MatchDetailResponse = z.infer<typeof MatchDetailResponseSchema>;

export const StandingSchema = z.object({
  rank: z.number().int().positive(),
  name: z.string(),
  title: z.string().optional(),
  rating: z.number().int().optional(),
  fideId: z.number().int().optional(),
  fed: z.string().optional(),
  played: z.number().int().nonnegative(),
  score: z.number(),
  performance: z.number().int().optional(),
});
export type Standing = z.infer<typeof StandingSchema>;

/** `GET /api/matches/:id/standings` (store doc `standings:<id>`). */
export const StandingsResponseSchema = z.object({
  players: z.array(StandingSchema),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type StandingsResponse = z.infer<typeof StandingsResponseSchema>;

/** One row of the admin table (A1). */
export const AdminMatchSchema = z.object({
  entry: CatalogEntrySchema,
  settings: MatchSettingsSchema,
  /** After defaults (D-88). */
  visible: z.boolean(),
  category: MatchCategorySchema,
  /** The worker is streaming its current round. */
  streaming: z.boolean(),
  boards: z.number().int().nonnegative().nullable(),
});
export type AdminMatch = z.infer<typeof AdminMatchSchema>;

export const AdminMatchesResponseSchema = z.object({
  matches: z.array(AdminMatchSchema),
  worker: z
    .object({ openStreams: z.number().int(), maxStreams: z.number().int(), at: z.string() })
    .nullable(),
});
export type AdminMatchesResponse = z.infer<typeof AdminMatchesResponseSchema>;

/** Worker heartbeat (store doc `worker-status`). */
export interface WorkerStatus {
  openStreams: number;
  maxStreams: number;
  followedRounds: string[];
  at: string;
}

/** Store doc names (one JSON value each). */
export const DOCS = {
  catalog: (source: 'lichess-broadcast' | 'lichess-tv') => `catalog:${source}`,
  settings: 'match-settings',
  workerStatus: 'worker-status',
  event: (matchId: string) => `event:${matchId}`,
  standings: (matchId: string) => `standings:${matchId}`,
} as const;

/** Pub/sub channel the API uses to wake the worker after an admin change. */
export const SETTINGS_CHANNEL = 'ctl:settings';

/** Effective visibility (D-88): admin choice, else TV on, else tier ≥ minTier. */
export function isVisible(
  entry: CatalogEntry,
  settings: MatchSettings | undefined,
  minTier: number,
): boolean {
  if (settings?.visible !== undefined) return settings.visible;
  if (entry.source === 'lichess-tv') return true;
  return (entry.tier ?? 0) >= minTier;
}

/** Category default when the admin hasn't set one. */
export function defaultCategory(entry: CatalogEntry): MatchCategory {
  if (entry.source === 'lichess-tv') return 'online';
  const n = entry.name.toLowerCase();
  if (/junior|youth|cadet|u\d{2}|girls|boys|school/.test(n)) return 'youth';
  if (/team|equipos|league|liga|bundesliga|olympiad|club/.test(n)) return 'team';
  if ((entry.tier ?? 0) >= 5) return 'elite';
  return 'open';
}
