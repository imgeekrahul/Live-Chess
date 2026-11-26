import { describe, expect, it } from 'vitest';
import { keyToAction, parsePlyParam, plyParamFor } from './navigation.ts';

const key = (k: string, extra: Partial<Parameters<typeof keyToAction>[0]> = {}) =>
  keyToAction({ key: k, altKey: false, ctrlKey: false, metaKey: false, target: null, ...extra });

describe('keyToAction', () => {
  it('maps the navigation keys', () => {
    expect(key('ArrowLeft')).toBe('prev');
    expect(key('ArrowRight')).toBe('next');
    expect(key('Home')).toBe('first');
    expect(key('End')).toBe('last');
    expect(key('f')).toBe('flip');
    expect(key('x')).toBeUndefined();
  });

  it('ignores browser shortcuts and typing in fields', () => {
    expect(key('ArrowLeft', { metaKey: true })).toBeUndefined();
    expect(key('f', { ctrlKey: true })).toBeUndefined();
    expect(key('f', { target: { tagName: 'INPUT' } as unknown as EventTarget })).toBeUndefined();
  });
});

describe('ply param', () => {
  it('parses non-negative integers only', () => {
    expect(parsePlyParam('34')).toBe(34);
    expect(parsePlyParam('0')).toBe(0);
    for (const bad of [null, '', '-1', '3.5', 'abc', '99999']) {
      expect(parsePlyParam(bad)).toBeUndefined();
    }
  });

  it('is absent while following live', () => {
    expect(plyParamFor(40, 40)).toBeNull();
    expect(plyParamFor(12, 40)).toBe('12');
  });
});
