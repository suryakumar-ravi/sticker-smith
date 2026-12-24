import { describe, expect, it } from 'vitest';

import { photo } from '../test/images.js';
import { alphaBox, brush, colourCut, distanceField, fitBox, lasso, maskBox, outline, pieces, pixelAt, shapeMask, shapePlace, wand } from './pixels.js';

const kept = (mask: Uint8Array) => mask.reduce((n, v) => n + (v >= 128 ? 1 : 0), 0);

describe('colourCut', () => {
  it('cuts away a plain background and keeps what stands on it', () => {
    const img = photo(60, 60, [240, 240, 240], [{ x: 20, y: 15, w: 20, h: 30, c: [200, 40, 40] }]);
    const mask = colourCut(img, 60, 60);
    expect(mask[0]).toBe(0);
    expect(mask[30 * 60 + 30]).toBe(255);
    // The subject's 600 pixels, give or take its soft edge.
    expect(Math.abs(kept(mask) - 600)).toBeLessThan(80);
    expect(maskBox(mask, 60, 60)).toEqual({ x: 19, y: 14, w: 22, h: 32 });
  });

  it('follows a gentle gradient in the background', () => {
    const w = 80;
    const h = 40;
    const img = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.set([150 + x, 150 + x, 200, 255], (y * w + x) * 4);
    for (let y = 10; y < 30; y++) for (let x = 30; x < 50; x++) img.set([20, 20, 20, 255], (y * w + x) * 4);
    const mask = colourCut(img, w, h);
    expect(mask[20 * w + 75]).toBe(0);
    expect(mask[20 * w + 40]).toBe(255);
  });

  it('gives the whole photo back when it can find no background', () => {
    const img = photo(30, 30, [10, 200, 10]);
    expect(kept(colourCut(img, 30, 30))).toBe(900);
  });

  it('drops specks much smaller than the subject', () => {
    const img = photo(80, 80, [250, 250, 250], [
      { x: 20, y: 20, w: 30, h: 30, c: [0, 0, 200] },
      { x: 70, y: 5, w: 2, h: 2, c: [0, 0, 0] },
    ]);
    const mask = colourCut(img, 80, 80);
    expect(mask[6 * 80 + 70]).toBeLessThan(128);
    expect(pieces(mask, 80, 80, 1)).toHaveLength(1);
  });
});

describe('wand', () => {
  it('takes away the touching pixels of the colour tapped, and nothing else', () => {
    const img = photo(40, 20, [255, 255, 255], [{ x: 0, y: 0, w: 20, h: 20, c: [0, 128, 0] }]);
    const mask = new Uint8Array(800).fill(255);
    const took = wand(img, mask, 40, 20, 5, 5);
    expect(took).toBe(400);
    expect(mask[5 * 40 + 5]).toBe(0);
    expect(mask[5 * 40 + 30]).toBe(255);
  });

  it('does nothing on a pixel already cut away', () => {
    const img = photo(10, 10, [255, 255, 255]);
    const mask = new Uint8Array(100);
    expect(wand(img, mask, 10, 10, 5, 5)).toBe(0);
    expect(wand(img, mask, 10, 10, -1, 5)).toBe(0);
  });
});

describe('brush', () => {
  it('erases a round-ended line, and restore brings it back', () => {
    const mask = new Uint8Array(50 * 50).fill(255);
    expect(brush(mask, 50, 50, [10, 25, 40, 25], 4, false)).toBe(true);
    expect(mask[25 * 50 + 25]).toBe(0);
    expect(mask[25 * 50 + 7]).toBe(0);
    expect(mask[10 * 50 + 25]).toBe(255);
    expect(brush(mask, 50, 50, [10, 25, 40, 25], 4, true)).toBe(true);
    expect(mask[25 * 50 + 25]).toBe(255);
  });

  it('dabs a single point', () => {
    const mask = new Uint8Array(20 * 20).fill(255);
    brush(mask, 20, 20, [10, 10], 3, false);
    expect(mask[10 * 20 + 10]).toBe(0);
    expect(mask[10 * 20 + 15]).toBe(255);
  });

  it('says when it changed nothing', () => {
    const mask = new Uint8Array(20 * 20);
    expect(brush(mask, 20, 20, [10, 10, 12, 12], 3, false)).toBe(false);
    expect(brush(mask, 20, 20, [], 3, false)).toBe(false);
  });
});

describe('shapes', () => {
  it('draws each shape inside its square, with its middle kept', () => {
    for (const shape of ['circle', 'square', 'heart', 'star'] as const) {
      const mask = shapeMask(100, 100, shape, 50, 50, 80);
      expect(mask[50 * 100 + 50]).toBe(255);
      expect(mask[0]).toBe(0);
      const box = maskBox(mask, 100, 100)!;
      expect(box.x).toBeGreaterThanOrEqual(9);
      expect(box.x + box.w).toBeLessThanOrEqual(91);
    }
    // A circle's corners are cut; a rounded square keeps more of them than a circle does.
    const circle = shapeMask(100, 100, 'circle', 50, 50, 80);
    const square = shapeMask(100, 100, 'square', 50, 50, 80);
    expect(circle[12 * 100 + 12]).toBe(0);
    expect(kept(square)).toBeGreaterThan(kept(circle));
  });

  it('puts a shape round what is kept, inside the photo', () => {
    expect(shapePlace(200, 100, null)).toEqual({ cx: 100, cy: 50, side: 100 });
    const placed = shapePlace(200, 100, { x: 150, y: 10, w: 40, h: 40 });
    expect(placed.side).toBeCloseTo(50);
    expect(placed.cx).toBeLessThanOrEqual(175);
    expect(placed.cy).toBe(30);
  });
});

describe('outline', () => {
  it('measures the distance to the nearest pixel that shows', () => {
    const img = new Uint8Array(9 * 9 * 4);
    img[(4 * 9 + 4) * 4 + 3] = 255;
    const d = distanceField(img, 9, 9);
    expect(d[4 * 9 + 4]).toBe(0);
    expect(d[4 * 9 + 7]).toBe(3);
    expect(d[0]).toBeCloseTo(Math.hypot(4, 4));
  });

  it('puts a band of colour round what shows, under it', () => {
    const w = 30;
    const img = new Uint8Array(w * w * 4);
    for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) img.set([200, 0, 0, 255], (y * w + x) * 4);
    outline(img, w, w, 3, [255, 255, 255]);
    const at = (x: number, y: number) => [...img.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
    expect(at(15, 15)).toEqual([200, 0, 0, 255]);
    expect(at(8, 15)).toEqual([255, 255, 255, 255]);
    expect(at(2, 15)[3]).toBe(0);
    expect(alphaBox(img, w, w)).toEqual({ x: 7, y: 7, w: 16, h: 16 });
  });

  it('fits a trimmed box in the middle of the square', () => {
    expect(fitBox({ x: 0, y: 0, w: 100, h: 50 }, 512, 16)).toEqual({ x: 16, y: 136, w: 480, h: 240 });
  });
});

describe('colourCut on a picture that is part clear already', () => {
  /** A black square on nothing: clear pixels are often stored as black too. */
  const cutOut = (w: number) => {
    const img = new Uint8Array(w * w * 4);
    for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) img[(y * w + x) * 4 + 3] = 255;
    return img;
  };

  it('keeps what shows, though the clear pixels round it hide the same colour', () => {
    const mask = colourCut(cutOut(40), 40, 40);
    expect(mask[0]).toBe(0);
    expect(mask[20 * 40 + 20]).toBe(255);
    expect(maskBox(mask, 40, 40)).toEqual({ x: 9, y: 9, w: 22, h: 22 });
  });

  it('still cuts a background that reaches the edge beside it', () => {
    const img = photo(40, 40, [240, 240, 240], [{ x: 12, y: 12, w: 16, h: 16, c: [200, 0, 0] }]);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 4; x++) img[(y * 40 + x) * 4 + 3] = 0;
    const mask = colourCut(img, 40, 40);
    expect([mask[20 * 40 + 1], mask[20 * 40 + 36], mask[20 * 40 + 20]]).toEqual([0, 0, 255]);
  });
});

describe('lasso', () => {
  const square = [10, 10, 30, 10, 30, 30, 10, 30];

  it('keeps what it holds, and nothing else', () => {
    const mask = new Uint8Array(40 * 40).fill(255);
    mask[20 * 40 + 20] = 0;
    expect(lasso(mask, 40, 40, square, 'keep')).toBe(true);
    expect(maskBox(mask, 40, 40)).toEqual({ x: 10, y: 10, w: 20, h: 20 });
    // What was cut away inside it comes back.
    expect(mask[20 * 40 + 20]).toBe(255);
    expect(lasso(mask, 40, 40, square, 'keep')).toBe(false);
  });

  it('cuts away or brings back what it holds, leaving the rest', () => {
    const mask = new Uint8Array(40 * 40).fill(255);
    expect(lasso(mask, 40, 40, square, 'erase')).toBe(true);
    expect([mask[20 * 40 + 20], mask[5 * 40 + 5]]).toEqual([0, 255]);
    expect(lasso(mask, 40, 40, square, 'restore')).toBe(true);
    expect(kept(mask)).toBe(1600);
  });

  it('has a smooth edge on a slant', () => {
    const mask = new Uint8Array(40 * 40);
    lasso(mask, 40, 40, [5, 5, 35, 12, 5, 33], 'keep');
    expect(new Set(mask).size).toBeGreaterThan(3);
  });

  it('takes a loop that runs off the photo, and leaves out a part gone round twice', () => {
    const mask = new Uint8Array(20 * 20);
    lasso(mask, 20, 20, [-50, -50, 70, -50, 70, 70, -50, 70], 'keep');
    expect(kept(mask)).toBe(400);
    lasso(mask, 20, 20, [2, 2, 18, 2, 18, 18, 2, 18, 2, 2, 6, 6, 14, 6, 14, 14, 6, 14, 6, 6], 'keep');
    expect([mask[4 * 20 + 4], mask[10 * 20 + 10]]).toEqual([255, 0]);
  });

  it('changes nothing for a loop that holds nothing', () => {
    const mask = new Uint8Array(100).fill(255);
    expect(lasso(mask, 10, 10, [1, 1, 5, 5], 'keep')).toBe(false);
    expect(lasso(mask, 10, 10, [1, 1, 1, 1, 1, 1], 'keep')).toBe(false);
    expect(lasso(mask, 10, 10, [50, 50, 60, 50, 60, 60], 'erase')).toBe(false);
    expect(lasso(mask, 10, 10, [1, 1, Number.NaN, 5, 8, 8], 'erase')).toBe(false);
    expect(kept(mask)).toBe(100);
  });
});

describe('edges and odd numbers', () => {
  it('finds the pixel under a touch right up to the last edge', () => {
    expect(pixelAt(9.8, 9.8, 10, 10)).toBe(99);
    expect(pixelAt(0, 0, 10, 10)).toBe(0);
    expect(pixelAt(10, 3, 10, 10)).toBe(-1);
    expect(pixelAt(Number.NaN, 3, 10, 10)).toBe(-1);
    expect(wand(photo(10, 10, [9, 9, 9]), new Uint8Array(100).fill(255), 10, 10, 9.8, 2)).toBe(100);
  });

  it('draws no band for no radius', () => {
    const img = photo(4, 4, [1, 2, 3]);
    img[3] = 130;
    const before = img.slice();
    outline(img, 4, 4, 0, [255, 255, 255]);
    expect(img).toEqual(before);
  });

  it('finds nothing in an empty picture', () => {
    expect(alphaBox(new Uint8Array(64), 4, 4)).toBeNull();
    expect(maskBox(new Uint8Array(16), 4, 4)).toBeNull();
    expect(pieces(new Uint8Array(16), 4, 4)).toEqual([]);
  });
});
