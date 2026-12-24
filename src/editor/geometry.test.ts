import { describe, expect, it } from 'vitest';

import { fitted, onPhoto, sliderAt, snapped, twoFingers, withPair } from './geometry.js';

describe('a photo on the canvas', () => {
  it('is fitted whole, in the middle', () => {
    expect(fitted(200, 100, 100)).toEqual({ left: 0, top: 25, width: 100, height: 50, scale: 0.5 });
  });

  it('finds a touch in its own pixels, and off its edges', () => {
    expect(onPhoto(0, 25, 200, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(onPhoto(50, 50, 200, 100, 100)).toEqual({ x: 100, y: 50 });
    expect(onPhoto(50, 0, 200, 100, 100).y).toBeLessThan(0);
  });
});

describe('touches', () => {
  it('make a line of points far enough apart', () => {
    const line = withPair([], 1, 1, 2);
    expect(withPair(line, 2, 1, 2)).toBe(line);
    expect(withPair(line, 4, 1, 2)).toEqual([1, 1, 4, 1]);
  });

  it('pinch and twist with two fingers', () => {
    expect(twoFingers([{ pageX: 0, pageY: 0 }])).toBeNull();
    expect(twoFingers([{ pageX: 0, pageY: 0 }, { pageX: 0, pageY: 5 }])).toEqual({ d: 5, a: 90 });
  });
});

describe('a slider', () => {
  it('goes from end to end of its track, on its steps', () => {
    expect(sliderAt(-5, 100, 20, 0.5, 2.5, 0.01)).toBe(0.5);
    expect(sliderAt(50, 100, 20, 0.5, 2.5, 0.01)).toBe(1.5);
    expect(sliderAt(500, 100, 20, 0.5, 2.5, 0.01)).toBe(2.5);
    expect(sliderAt(0, 0, 20, 0, 1, 0.1)).toBe(0);
  });

  it('leaves no long fractions, and steps from its least', () => {
    expect(snapped(1.01 + 0.01, 0.5, 2.5, 0.01)).toBe(1.02);
    expect(snapped(3.2, 1, 10, 4)).toBe(5);
  });
});
