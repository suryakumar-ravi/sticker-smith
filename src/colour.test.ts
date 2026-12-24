import { describe, expect, it } from 'vitest';

import { fade, hexColour, lightness } from './colour.js';

describe('colours', () => {
  it('are read from hex, and nothing else', () => {
    expect(hexColour('#FFC53D')).toEqual([255, 197, 61]);
    expect(hexColour('white')).toBeNull();
    expect(hexColour('#fff')).toBeNull();
  });

  it('fade, when they are hex', () => {
    expect(fade('#2A2118', 0.3)).toBe('rgba(42,33,24,0.3)');
    expect(fade('tomato', 0.3)).toBe('tomato');
  });

  it('are as light as they look', () => {
    expect(lightness('#FFFFFF')).toBeCloseTo(1);
    expect(lightness('#000000')).toBe(0);
    expect(lightness('#00FF00')).toBeGreaterThan(lightness('#0000FF'));
  });
});
