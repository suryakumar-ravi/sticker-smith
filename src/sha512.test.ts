import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { random } from '../test/images.js';
import { STICKER_ID, stickerId } from './id.js';
import { sha512 } from './sha512.js';

const node = (b: Uint8Array) => new Uint8Array(createHash('sha512').update(b).digest());

describe('sha512', () => {
  it('hashes nothing, and lengths on both sides of a block, as Node does', () => {
    const next = random(7);
    for (const n of [0, 1, 3, 55, 111, 112, 113, 127, 128, 129, 239, 240, 255, 256, 1000, 96_000]) {
      const bytes = Uint8Array.from({ length: n }, () => next() * 256);
      expect(sha512(bytes)).toEqual(node(bytes));
    }
  });

  it('reads a view into a larger buffer', () => {
    const all = Uint8Array.from({ length: 400 }, (_, i) => i);
    expect(sha512(all.subarray(3, 303))).toEqual(node(all.slice(3, 303)));
  });
});

describe('a sticker’s id', () => {
  const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => i * 17 + seed);

  it('is the start of its bytes’ hash, in hex', () => {
    const id = stickerId(bytes(100, 3));
    expect(id).toBe(createHash('sha512').update(bytes(100, 3)).digest('hex').slice(0, 32));
    expect(id).toMatch(STICKER_ID);
    expect(stickerId(bytes(100, 4))).not.toBe(id);
  });
});
