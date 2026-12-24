import { describe, expect, it } from 'vitest';

import { clipText, DEFAULT_KIT, makeKit, padFor } from './kit.js';

describe('a kit', () => {
  it('is the default one with some of it changed, and stays as it was made', () => {
    const kit = makeKit({ dark: '#123456', air: 2 });
    expect(kit).toMatchObject({ dark: '#123456', side: 512, outlineRadii: [0, 8, 14] });
    expect(padFor(14, kit)).toBe(16);
    expect(padFor(14)).toBe(22);
    expect(Object.isFrozen(kit) && Object.isFrozen(DEFAULT_KIT)).toBe(true);
  });
});

describe('clipText', () => {
  it('keeps words within a length, and never half an emoji', () => {
    expect(clipText('hello', 5)).toBe('hello');
    expect(clipText('hello!', 5)).toBe('hello');
    expect(clipText('abc😂', 4)).toBe('abc');
    expect(clipText('abc😂d', 5)).toBe('abc😂');
  });
});
