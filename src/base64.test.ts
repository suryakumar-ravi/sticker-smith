import { describe, expect, it } from 'vitest';

import { random } from '../test/images.js';
import { fromBase64, toBase64 } from './base64.js';

describe('base64', () => {
  it('writes what Node writes, and reads it back, at every length', () => {
    const next = random(3);
    for (const n of [0, 1, 2, 3, 4, 5, 100, 6143, 6144, 6145, 20_000]) {
      const bytes = Uint8Array.from({ length: n }, () => next() * 256);
      const text = Buffer.from(bytes).toString('base64');
      expect(toBase64(bytes)).toBe(text);
      expect(fromBase64(text)).toEqual(bytes);
    }
  });

  it('turns away what is not base64', () => {
    for (const bad of ['abc', 'ab*d', 'ab\u00e9d', '=abc']) expect(() => fromBase64(bad)).toThrow(RangeError);
  });
});
