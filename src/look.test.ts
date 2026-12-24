import { describe, expect, it } from 'vitest';

import { makeKit } from './kit.js';
import { artBox, artPlace, badgeOf, badgeSize, captionSize, cleanLook, cornersOf, cornersPath, edgeOf, fitKept, inkOf, LOOK_SHAPES, needsPath, outlineOf, outlineWidth, withBadge } from './look.js';

/** A warm palette, where the edges and badges fall close to the middle of light and dark. */
const KIT = makeKit({
  dark: '#2A2118',
  light: '#FFF8EC',
  inks: ['#2A2118', '#FFFFFF', '#FFC53D', '#E2558E', '#5A44C2', '#D0402F'],
  badges: ['#FFC53D', '#FFB6D0', '#C9B8FF', '#A6E5C8', '#FFB27A', '#FFFFFF', '#2A2118'],
});

describe('a recipe from outside', () => {
  it('needs art or words', () => {
    expect(cleanLook({})).toBeNull();
    expect(cleanLook({ cap: '   ' })).toBeNull();
    expect(cleanLook({ cap: 'hi' })).toEqual({ cap: 'hi' });
    expect(cleanLook({ art: 'cup' })).toEqual({ art: 'cup' });
  });

  it('turns away what it can\'t draw', () => {
    expect(cleanLook({ art: 'cup!' })).toBeNull();
    expect(cleanLook({ cap: 'hi', cc: 'red' })).toBeNull();
    expect(cleanLook({ cap: 'hi', sh: 'star' })).toBeNull();
    expect(cleanLook({ cap: 'hi', ol: 3 })).toBeNull();
    expect(cleanLook({ cap: 'hi', r: 400 })).toBeNull();
    expect(cleanLook({ art: 'cup', z: 0 })).toBeNull();
    expect(cleanLook({ cap: 'x'.repeat(49) })).toBeNull();
    expect(cleanLook('hi')).toBeNull();
    expect(cleanLook([])).toBeNull();
  });

  it('keeps only what it knows, with colours in capitals', () => {
    expect(cleanLook({ cap: 'hi', bg: '#ffc53d', extra: 1 })).toEqual({ cap: 'hi', bg: '#FFC53D' });
  });
});

describe('drawing one', () => {
  it('makes room for a caption under the art, or over it', () => {
    expect(artBox({ art: 'cup' }, 160)).toEqual({ left: 8, top: 8, side: 144 });
    const below = artBox({ art: 'cup', cap: 'hi' }, 160);
    expect(below.side).toBeCloseTo(124.8);
    expect(below.top).toBeCloseTo(4.8);
    expect(artBox({ art: 'cup', cap: 'hi', cp: 'top' }, 160).top).toBeCloseTo(160 - 124.8 - 4.8);
  });

  it('zooms the art about its middle and moves it in percent', () => {
    expect(artPlace({})).toEqual({ left: 0, top: 0, side: 1 });
    const p = artPlace({ z: 2, x: 10, y: -20 });
    expect(p.left).toBeCloseTo(-0.4);
    expect(p.top).toBeCloseTo(-0.7);
    expect(p.side).toBe(2);
  });

  it('writes shorter words bigger', () => {
    expect(captionSize('cup??', 160)).toBe(27);
    expect(captionSize('sweet of you', 160)).toBe(21);
    expect(captionSize('full meal deal', 160)).toBe(17);
    expect(badgeSize('gm', 160)).toBe(46);
    expect(badgeSize('what is that?', 80)).toBe(11.5);
  });

  it('edges light words in the dark colour, and dark words in white', () => {
    expect(edgeOf('#FFC53D', KIT)).toBe(KIT.dark);
    expect(edgeOf('#ffffff', KIT)).toBe(KIT.dark);
    expect(edgeOf('#E2558E', KIT)).toBe('#FFFFFF');
  });

  it('pairs a badge with words that show on it', () => {
    expect(withBadge({ cap: 'gn' }, '#2A2118', KIT)).toMatchObject({ bg: '#2A2118', cc: '#FFF8EC' });
    expect(withBadge({ cap: 'gn', cc: '#FFFFFF' }, '#FFB6D0', KIT)).toMatchObject({ cc: KIT.dark });
    expect(withBadge({ cap: 'gn', cc: '#FFC53D' }, '#FFB6D0', KIT)).toMatchObject({ cc: '#FFC53D' });
    expect(withBadge({ cap: 'gn', cc: '#E2558E' }, '#2A2118', KIT)).toMatchObject({ cc: '#E2558E' });
  });

  it("draws a blob with its uneven corners, which meet along every side", () => {
    const d = cornersPath(100, 50, cornersOf('blob', 100, 50, 160, true));
    expect(d.startsWith('M58 0 L58 0 A42 29 0 0 1 100 29')).toBe(true);
    expect(needsPath('blob', 100, 100)).toBe(true);
    expect(needsPath('soft', 100, 100)).toBe(false);
    expect(needsPath('soft', 100, 50)).toBe(true);
  });

  it('shrinks corners that would overlap, as CSS does', () => {
    const d = cornersPath(100, 40, [{ rx: 80, ry: 30 }, { rx: 80, ry: 30 }, { rx: 80, ry: 30 }, { rx: 80, ry: 30 }]);
    // 100 / 160 = 0.625, 40 / 60 ≈ 0.667: the smaller wins.
    expect(d.startsWith('M50 0 L50 0 A50 18.75')).toBe(true);
  });

  it('chooses the same edges and words for every ink on every badge', () => {
    expect([...KIT.inks, '#FFF8EC'].filter((ink) => edgeOf(ink, KIT) === KIT.dark)).toEqual(['#FFFFFF', '#FFC53D', '#FFF8EC']);
    for (const bg of KIT.badges) {
      const dark = bg === '#2A2118';
      for (const ink of [...KIT.inks, '#FFF8EC']) {
        const white = ink === '#FFFFFF' || ink === '#FFF8EC';
        expect(withBadge({ cap: 'x', cc: ink }, bg, KIT).cc).toBe(dark ? (ink === '#2A2118' ? '#FFF8EC' : ink) : white ? '#2A2118' : ink);
      }
    }
  });

  it('falls back to the kit for what a recipe leaves out', () => {
    expect([inkOf({}, KIT), badgeOf({}, KIT), outlineOf({})]).toEqual(['#2A2118', '#FFC53D', 2]);
    expect(outlineWidth({ ol: 1 }, 320)).toBe(5);
    expect(outlineWidth({ ol: 0 }, 320)).toBe(0);
  });

  it('fits a photo by what is kept of it', () => {
    expect(fitKept({ w: 200, h: 100, box: { x: 50, y: 0, w: 100, h: 100 } }, 50)).toEqual({ left: -25, top: 0, width: 100, height: 50 });
    expect(fitKept({ w: 200, h: 100, box: null }, 50)).toEqual({ left: 0, top: 12.5, width: 50, height: 25 });
  });

  it('gives every shape corners that fit its box', () => {
    for (const sh of LOOK_SHAPES) expect(cornersPath(80, 40, cornersOf(sh, 80, 40, 160, true))).toMatch(/^M[\d.]+ 0 L.* Z$/);
  });
});

describe('art ids', () => {
  it('can be held to an app’s own', () => {
    expect(cleanLook({ art: 'pack:7' })).toEqual({ art: 'pack:7' });
    expect(cleanLook({ art: 'pack:7' }, { art: /^[a-z]+$/ })).toBeNull();
    expect(cleanLook({ art: '../x' })).toBeNull();
  });
});
