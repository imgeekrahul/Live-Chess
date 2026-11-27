import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  DOCS,
  MatchSettingsPatchSchema,
  SETTINGS_CHANNEL,
  defaultCategory,
  isVisible,
  type AdminMatchesResponse,
  type ApiError,
  type MatchSettings,
  type WorkerStatus,
} from '@chess/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { PubSub, Store } from '../../store/index.ts';
import { loadMatchData, sortMatches, type SettingsMap } from './matchView.ts';
import { GameIdSchema, roundResponse } from './routes.ts';

/**
 * Admin area API (KB 16 A1/A2, D-86/D-87): one shared password → signed session cookie.
 * Disabled (503) unless ADMIN_PASSWORD and ADMIN_SESSION_SECRET are set.
 */

export const ADMIN_COOKIE = 'lb_admin';
const SESSION_MS = 12 * 60 * 60 * 1000;
const error = (code: string, message: string): ApiError => ({ error: { code, message } });

export interface AdminDeps {
  store: Store;
  pubsub?: PubSub;
  password?: string | undefined;
  secret?: string | undefined;
  minTier: number;
  secureCookie: boolean;
  now?: () => number;
}

const sign = (payload: string, secret: string) =>
  createHmac('sha256', secret).update(payload).digest('base64url');

/** `<expiresAtMs>.<hmac>`; no user data, so nothing to leak or forge without the secret. */
export function createSessionToken(secret: string, now: number): string {
  const exp = String(now + SESSION_MS);
  return `${exp}.${sign(exp, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now: number,
): boolean {
  const [exp, mac] = token?.split('.') ?? [];
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) <= now) return false;
  const expected = Buffer.from(sign(exp, secret));
  const given = Buffer.from(mac);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

function safeEqual(a: string, b: string): boolean {
  // Compare fixed-length digests so the password's length doesn't leak through timing.
  const ha = createHmac('sha256', 'pw').update(a).digest();
  const hb = createHmac('sha256', 'pw').update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

/** 5 failed logins per IP per 15 minutes. */
class LoginLimiter {
  readonly #hits = new Map<string, { n: number; resetAt: number }>();
  blocked(ip: string, now: number): boolean {
    const h = this.#hits.get(ip);
    return !!h && h.resetAt > now && h.n >= 5;
  }
  fail(ip: string, now: number): void {
    const h = this.#hits.get(ip);
    if (!h || h.resetAt <= now) this.#hits.set(ip, { n: 1, resetAt: now + 15 * 60_000 });
    else h.n++;
  }
  clear(ip: string): void {
    this.#hits.delete(ip);
  }
}

const LoginSchema = z.object({ password: z.string().min(1).max(200) });

/** Apply a validated patch: `null` clears a field; featuring one match un-features the rest. */
export function applyPatch(
  all: SettingsMap,
  id: string,
  patch: z.infer<typeof MatchSettingsPatchSchema>,
): SettingsMap {
  const next: SettingsMap = { ...all };
  const current: MatchSettings = { ...(next[id] ?? {}) };
  for (const [k, v] of Object.entries(patch) as [keyof MatchSettings, unknown][]) {
    if (v === null || (k === 'displayName' && v === '')) delete current[k];
    else (current as Record<string, unknown>)[k] = v;
  }
  if (patch.featured === true) {
    current.visible = true; // featuring a hidden match would show nothing
    for (const other of Object.keys(next)) {
      if (other !== id && next[other]?.featured) next[other] = { ...next[other], featured: false };
    }
  }
  next[id] = current;
  return next;
}

export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps): void {
  const now = deps.now ?? Date.now;
  const limiter = new LoginLimiter();
  const enabled = !!(deps.password && deps.secret);

  const cookie = (value: string, maxAgeS: number) =>
    `${ADMIN_COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAgeS}${deps.secureCookie ? '; Secure' : ''}`;

  const requireAdmin = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!enabled) return reply.status(503).send(error('ADMIN_DISABLED', 'Admin is not configured'));
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    if (!verifySessionToken(token, deps.secret!, now())) {
      return reply.status(401).send(error('UNAUTHORIZED', 'Sign in as admin'));
    }
  };

  app.post('/api/admin/login', async (req, reply) => {
    if (!enabled) return reply.status(503).send(error('ADMIN_DISABLED', 'Admin is not configured'));
    const ip = req.ip;
    if (limiter.blocked(ip, now())) {
      return reply
        .status(429)
        .send(error('TOO_MANY_ATTEMPTS', 'Too many attempts; try again later'));
    }
    const body = LoginSchema.safeParse(req.body);
    if (!body.success || !safeEqual(body.data.password, deps.password!)) {
      limiter.fail(ip, now());
      return reply.status(401).send(error('BAD_PASSWORD', 'Wrong password'));
    }
    limiter.clear(ip);
    reply.header('set-cookie', cookie(createSessionToken(deps.secret!, now()), SESSION_MS / 1000));
    return { ok: true };
  });

  app.post('/api/admin/logout', async (_req, reply) => {
    reply.header('set-cookie', cookie('', 0));
    return { ok: true };
  });

  app.get('/api/admin/session', { preHandler: requireAdmin }, async () => ({ ok: true }));

  app.get('/api/admin/matches', { preHandler: requireAdmin }, async (_req, reply) => {
    const data = await loadMatchData(deps.store);
    const worker = await deps.store.getDoc<WorkerStatus>(DOCS.workerStatus);
    const followed = new Set(worker?.followedRounds ?? []);
    const rows = sortMatches(
      data.entries.map((entry) => ({ entry, settings: data.settings[entry.id] })),
    );
    const rounds = await Promise.all(rows.map((r) => deps.store.getRound(r.entry.round.id)));
    const body: AdminMatchesResponse = {
      matches: rows.map((r, i) => ({
        entry: r.entry,
        settings: r.settings ?? {},
        visible: isVisible(r.entry, r.settings, deps.minTier),
        category: r.settings?.category ?? defaultCategory(r.entry),
        streaming:
          r.entry.source === 'lichess-tv' ||
          followed.has(r.entry.round.id.replace(/^bcast-r-/, '')),
        boards: rounds[i]?.boards.length ?? null,
      })),
      worker: worker
        ? { openStreams: worker.openStreams, maxStreams: worker.maxStreams, at: worker.at }
        : null,
    };
    reply.header('cache-control', 'no-store');
    return body;
  });

  // Every board of a round, including ones the admin hid (A2 needs their players).
  app.get<{ Params: { roundId: string } }>(
    '/api/admin/rounds/:roundId',
    { preHandler: requireAdmin },
    async (req, reply) => {
      const id = GameIdSchema.safeParse(req.params.roundId);
      if (!id.success) return reply.status(400).send(error('BAD_ROUND_ID', 'Invalid round id'));
      const round = await deps.store.getRound(id.data);
      if (!round)
        return reply.status(404).send(error('ROUND_NOT_FOUND', `Round ${id.data} does not exist`));
      reply.header('cache-control', 'no-store');
      return roundResponse(deps.store, round, round.boards);
    },
  );

  app.patch<{ Params: { matchId: string } }>(
    '/api/admin/matches/:matchId',
    { preHandler: requireAdmin },
    async (req, reply) => {
      const id = GameIdSchema.safeParse(req.params.matchId);
      if (!id.success) return reply.status(400).send(error('BAD_MATCH_ID', 'Invalid match id'));
      const patch = MatchSettingsPatchSchema.safeParse(req.body);
      if (!patch.success)
        return reply
          .status(400)
          .send(error('BAD_SETTINGS', patch.error.issues[0]?.message ?? 'Invalid settings'));
      const data = await loadMatchData(deps.store);
      if (!data.entries.some((e) => e.id === id.data)) {
        return reply.status(404).send(error('MATCH_NOT_FOUND', `Match ${id.data} is not known`));
      }
      const next = applyPatch(data.settings, id.data, patch.data);
      await deps.store.setDoc(DOCS.settings, next);
      await deps.pubsub?.publish(SETTINGS_CHANNEL, { matchId: id.data });
      req.log.info({ matchId: id.data, patch: patch.data }, 'admin changed match settings');
      return { settings: next[id.data] };
    },
  );
}
