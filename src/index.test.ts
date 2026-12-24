import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import * as smith from './index.js';

it('brings nothing from outside into the engine', () => {
  const here = new URL('.', import.meta.url);
  const files = readdirSync(here).filter((f) => /^[\w-]+\.ts$/.test(f) && !f.endsWith('.test.ts'));
  expect(files.length).toBeGreaterThan(10);
  for (const f of files) {
    for (const [, from] of readFileSync(new URL(f, here), 'utf8').matchAll(/from '([^']+)'/g)) expect([f, from]).toEqual([f, expect.stringMatching(/^\.\/[\w-]+\.js$/)]);
  }
});

it('takes a photo all the way through', () => {
  const rgba = new Uint8Array(40 * 40 * 4).fill(255);
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) rgba.set([200, 0, 0, 255], (y * 40 + x) * 4);
  const session = new smith.CutSession(rgba, 40, 40, smith.subjectsFromMask(smith.colourCut(rgba, 40, 40), 40, 40), 'colour');
  const cut = new Uint8Array(rgba.length);
  session.cutout(cut);
  const radius = smith.DEFAULT_KIT.outlineRadii[1];
  expect(smith.fitBox(smith.alphaBox(cut, 40, 40)!, 512, smith.padFor(radius))).toEqual({ x: 16, y: 16, w: 480, h: 480 });
});
