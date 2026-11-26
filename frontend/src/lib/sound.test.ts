import { describe, expect, it } from 'vitest';
import { parseSettings } from './settings.ts';
import { soundForSan } from './sound.ts';

describe('soundForSan', () => {
  it('picks a sound per move type, check first', () => {
    expect(soundForSan('e4')).toBe('move');
    expect(soundForSan('Nxe5')).toBe('capture');
    expect(soundForSan('Qxf7#')).toBe('check');
    expect(soundForSan('O-O-O')).toBe('castle');
    expect(soundForSan('O-O+')).toBe('check');
  });
});

describe('parseSettings', () => {
  it('defaults to sound off and tolerates junk', () => {
    expect(parseSettings(null)).toEqual({ sound: false, engine: false });
    expect(parseSettings('{"sound":true}')).toEqual({ sound: true, engine: false });
    expect(parseSettings('{"engine":true}')).toEqual({ sound: false, engine: true });
    expect(parseSettings('not json')).toEqual({ sound: false, engine: false });
    expect(parseSettings('null')).toEqual({ sound: false, engine: false });
  });
});
