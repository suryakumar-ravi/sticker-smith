import { describe, expect, it } from 'vitest';

import { cleanTops, isHttps, topOnCanvas, topOnSticker, type StickerTop } from './tops.js';

const HAT = 'https://pictures.example/hat.gif';
const TOP: StickerTop = { u: HAT, x: 0.7, y: 0.25, s: 0.4, r: -12 };
const clean = (v: unknown) => cleanTops(v, { isLink: (u) => u.startsWith('https://pictures.example/') });

describe('a sticker’s tops', () => {
  it('are links an app will draw only, a few of them, placed on or near the sticker', () => {
    expect(clean([TOP])).toEqual([TOP]);
    expect(clean([{ ...TOP, u: 'https://elsewhere.example/a.gif' }])).toEqual([]);
    expect(clean([{ ...TOP, x: 3 }])).toEqual([]);
    expect(clean([{ ...TOP, s: 0 }])).toEqual([]);
    expect(clean([{ ...TOP, r: Number.NaN }])).toEqual([]);
    expect(clean(Array.from({ length: 7 }, () => TOP))).toEqual([]);
    expect(clean('nope')).toEqual([]);
    // One bad top spoils them all.
    expect(clean([TOP, { ...TOP, u: 'javascript:alert(1)' }])).toEqual([]);
  });

  it('keep only what they say, rounded', () => {
    expect(clean([{ ...TOP, x: 0.123456, r: 10.6, extra: 'x' }])).toEqual([{ ...TOP, x: 0.123, r: 11 }]);
  });

  it('move from the editor’s canvas onto the sticker, the canvas fitted inside its padding', () => {
    // 512 px with 22 px each side: the canvas is 468 px across, from 22.
    const on = topOnSticker({ u: HAT, x: 0, y: 1, s: 0.5, r: 30 }, 512, 22);
    expect(on.x).toBeCloseTo(22 / 512, 3);
    expect(on.y).toBeCloseTo(490 / 512, 3);
    expect(on.s).toBeCloseTo((0.5 * 468) / 512, 3);
    expect(on.r).toBe(30);
  });

  it('go back onto a canvas whose middle the sticker is drawn in', () => {
    const back = topOnCanvas({ u: HAT, x: 0.5, y: 0, s: 1, r: 0 }, 0.8);
    expect(back).toEqual({ u: HAT, x: 0.5, y: 0.1, s: 0.8, r: 0 });
  });

  it('can be any https link when an app doesn’t say', () => {
    expect(cleanTops([{ ...TOP, u: 'https://elsewhere.example/a.gif' }])).toHaveLength(1);
    expect(cleanTops([TOP, TOP], { max: 1 })).toEqual([]);
    expect(['http://a.example/x', 'https://a.example', 'https://a.example/x y', 'file:///x'].some(isHttps)).toBe(false);
  });
});
