import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { measure } from '../test/reference.js';
import * as pixels from './pixels.js';
import * as session from './session.js';

// What the first version of the engine made of the same pictures. If one of
// these changes, stickers change: make sure that's meant, and change the
// Kotlin too.
const REFERENCE = JSON.parse(readFileSync(new URL('../test/reference/pixels.json', import.meta.url), 'utf8')) as Record<string, unknown>;

it('cuts, brushes, shapes and outlines pictures exactly as it always has', () => {
  const now = JSON.parse(JSON.stringify(measure({ pixels, session }))) as Record<string, unknown>;
  expect(Object.keys(now).length).toBeGreaterThan(100);
  expect(now).toEqual(REFERENCE);
});
