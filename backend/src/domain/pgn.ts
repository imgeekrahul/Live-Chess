import { Chess } from 'chess.js';
import { START_FEN, type MoveRecord, type Result } from '@chess/shared';

/** Reject absurd inputs before parsing (KB 12: limit PGN size per game). */
export const MAX_PGN_LENGTH = 1_000_000;

export interface ParsedPgn {
  headers: Record<string, string>;
  initialFen: string;
  /** Legal prefix of the game's moves, replayed with chess.js. `at` is not set here. */
  moves: MoveRecord[];
  result: Result;
  termination?: string;
  /** Present when movetext had an illegal/unparseable move; `moves` holds everything before it. */
  error?: { ply: number; san: string; message: string };
}

const HEADER_RE = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/;
const CLOCK_RE = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/;
const RESULTS = new Set<string>(['1-0', '0-1', '1/2-1/2', '*']);
const isResult = (s: string | undefined): s is Result => s !== undefined && RESULTS.has(s);

/** Split a multi-game PGN (broadcast rounds) into one string per game. */
export function splitPgn(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n(?=\s*\[)/)
    .map((g) => g.trim())
    .filter(Boolean);
}

/** `[%clk 1:59:58]` → 7_198_000 ms. */
export function parseClock(comment: string): number | undefined {
  const m = CLOCK_RE.exec(comment);
  if (!m) return undefined;
  const [, h, min, s] = m;
  return Math.round(((Number(h) * 60 + Number(min)) * 60 + Number(s)) * 1000);
}

interface SanToken {
  san: string;
  comment: string;
}

/** Tokenise movetext: main-line SAN moves with their trailing comments; skips variations and NAGs. */
export function parseMovetext(text: string): { tokens: SanToken[]; result?: Result } {
  const tokens: SanToken[] = [];
  let result: Result | undefined;
  let i = 0;
  const n = text.length;
  const stop = (ch: string) => /\s/.test(ch) || '{}();'.includes(ch);

  while (i < n) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === '{') {
      const end = text.indexOf('}', i + 1);
      const comment = text.slice(i + 1, end < 0 ? n : end);
      const last = tokens.at(-1);
      if (last) last.comment += comment;
      i = end < 0 ? n : end + 1;
    } else if (ch === ';') {
      const end = text.indexOf('\n', i);
      i = end < 0 ? n : end + 1;
    } else if (ch === '(') {
      let depth = 0;
      while (i < n) {
        const c = text[i]!;
        if (c === '{') {
          const end = text.indexOf('}', i + 1);
          i = end < 0 ? n : end + 1;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')' && --depth === 0) {
          i++;
          break;
        }
        i++;
      }
    } else if (ch === ')' || ch === '}') {
      i++; // stray closer
    } else {
      let j = i;
      while (j < n && !stop(text[j]!)) j++;
      const raw = text.slice(i, j);
      i = j;
      if (raw.startsWith('$')) continue; // NAG
      if (isResult(raw)) {
        result = raw;
        continue;
      }
      const san = raw.replace(/^\d+\.+/, '').replace(/[!?]+$/, '');
      if (!san || /^\d+\.*$/.test(san)) continue;
      tokens.push({ san, comment: '' });
    }
  }
  return result === undefined ? { tokens } : { tokens, result };
}

/** Parse one game's PGN and replay it with chess.js. Never throws on bad data. */
export function parsePgn(pgn: string): ParsedPgn {
  const headers: Record<string, string> = {};
  const movetextLines: string[] = [];
  const text = pgn.length > MAX_PGN_LENGTH ? '' : pgn.replace(/\r\n?/g, '\n');

  let inHeaders = true;
  for (const line of text.split('\n')) {
    const m = inHeaders ? HEADER_RE.exec(line) : null;
    if (m) {
      headers[m[1]!] = m[2]!.replace(/\\(["\\])/g, '$1');
    } else if (line.trim() !== '' || !inHeaders) {
      inHeaders = false;
      movetextLines.push(line);
    }
  }

  const { tokens, result: movetextResult } = parseMovetext(movetextLines.join('\n'));
  const initialFen = headers.FEN?.trim() || START_FEN;
  const result: Result = isResult(headers.Result) ? headers.Result : (movetextResult ?? '*');

  const base = { headers, initialFen, result };
  const fail = (moves: MoveRecord[], ply: number, san: string, message: string): ParsedPgn => ({
    ...base,
    moves,
    error: { ply, san, message },
  });

  if (pgn.length > MAX_PGN_LENGTH) return fail([], 0, '', 'PGN too large');

  let chess: Chess;
  try {
    chess = new Chess(initialFen);
  } catch (e) {
    return fail([], 0, '', `invalid initial FEN: ${(e as Error).message}`);
  }

  const moves: MoveRecord[] = [];
  for (const [index, token] of tokens.entries()) {
    try {
      const mv = chess.move(token.san);
      const clockMs = parseClock(token.comment);
      moves.push({
        ply: index + 1,
        san: mv.san,
        uci: mv.lan,
        fen: chess.fen(),
        ...(clockMs !== undefined && { clockMs }),
      });
    } catch (e) {
      return fail(moves, index + 1, token.san, (e as Error).message);
    }
  }

  const termination =
    headers.Termination ??
    (moves.at(-1)?.san.endsWith('#') ? 'checkmate' : undefined) ??
    (result !== '*' && chess.isStalemate() ? 'stalemate' : undefined);

  return { ...base, moves, ...(termination !== undefined && { termination }) };
}
