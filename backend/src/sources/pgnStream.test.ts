import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PgnGameSplitter } from './pgnStream.ts';

const stream = readFileSync(
  new URL('../../fixtures/lichess/broadcast-round-stream.pgn', import.meta.url),
  'utf8',
);

describe('PgnGameSplitter', () => {
  it('splits the recorded broadcast stream into 7 complete games, whatever the chunking', () => {
    for (const size of [1, 7, 100, 4096, stream.length]) {
      const s = new PgnGameSplitter();
      const games: string[] = [];
      for (let i = 0; i < stream.length; i += size)
        games.push(...s.push(stream.slice(i, i + size)));
      games.push(...s.flush());
      expect(games).toHaveLength(7);
      expect(games.every((g) => g.startsWith('[Event ') && /\*$/.test(g))).toBe(true);
    }
  });

  it('holds an unterminated game until its end arrives, and handles CRLF', () => {
    const s = new PgnGameSplitter();
    expect(s.push('[Event "a"]\r\n\r\n1. e4 *')).toEqual([]);
    expect(s.push('\r\n\r\n\r\n[Event "b"]')).toEqual(['[Event "a"]\n\n1. e4 *']);
    expect(s.flush()).toEqual(['[Event "b"]']);
  });

  it('refuses to buffer without bound', () => {
    const s = new PgnGameSplitter(10);
    expect(() => s.push('[Event "very long game without end"]')).toThrow(/exceeded/);
  });
});
