import { describe, expect, it } from 'vitest';

import { DEFAULT_KIT, makeKit } from './kit.js';
import { canvasTops, handled, layerId, moved, newPlace, place, roomFor, scaled, strokePath, toFront, withPoint, type Layer } from './layers.js';

const HAT = 'https://pictures.example/hat.gif';
const emoji = (id: string): Layer => ({ id, kind: 'emoji', e: '🔥', x: 0.5, y: 0.5, s: 0.4, r: 0 });
const link = (id: string): Layer => ({ id, kind: 'link', u: HAT, x: 0.2, y: 0.3, s: 0.5, r: 15 });

describe('layers', () => {
  it('start near the middle, each a little further along', () => {
    expect(newPlace('emoji', 0)).toEqual({ x: 0.38, y: 0.38, s: 0.4, r: 0 });
    expect(newPlace('text', 1).s).toBeLessThan(0.2);
    expect(newPlace('pic', 1).x).toBeCloseTo(0.44);
  });

  it('take links up to the tops a sticker carries, and the rest up to their own most', () => {
    const many = Array.from({ length: DEFAULT_KIT.layersMax }, (_, i) => emoji(`e${i}`));
    expect(roomFor(many, 'emoji')).toBe(false);
    expect(roomFor(many, 'link')).toBe(true);
    const tops = Array.from({ length: DEFAULT_KIT.topsMax }, (_, i) => link(`k${i}`));
    expect(roomFor(tops, 'link')).toBe(false);
    expect(roomFor(tops, 'emoji')).toBe(true);
  });

  it('move with their middle kept on the canvas', () => {
    expect(moved(emoji('a'), 0.1, -0.2)).toMatchObject({ x: 0.6, y: 0.3 });
    expect(moved(emoji('a'), 2, -2)).toMatchObject({ x: 1, y: 0 });
  });

  it('grow and turn within their sizes, the turn kept in a half turn either way', () => {
    expect(scaled(emoji('a'), 2).s).toBeCloseTo(0.8);
    expect(scaled(emoji('a'), 100).s).toBe(1.6);
    expect(scaled(emoji('a'), 0.001).s).toBe(0.08);
    expect(scaled(emoji('a'), Number.NaN).s).toBe(0.4);
    expect(scaled({ ...emoji('a'), r: 170 }, 1, 20).r).toBe(-170);
    const words: Layer = { id: 't', kind: 'text', text: 'hi', cc: '#1C1C1E', f: 'bold', x: 0.5, y: 0.5, s: 0.11, r: 0 };
    expect(scaled(words, 100).s).toBe(0.4);
  });

  it('grow and turn by their corner handle, staying where they are', () => {
    const l = emoji('a');
    const half = { w: 50, h: 50 };
    // Dragged straight out from the middle, twice as far: twice as big, not turned.
    expect(handled(l, l, half, 50, 50)).toMatchObject({ x: 0.5, y: 0.5, s: 0.8, r: 0 });
    // Taken a quarter turn round, the same distance out.
    const turned = handled(l, l, half, -100, 0);
    expect(turned.s).toBeCloseTo(0.4);
    expect(turned.r).toBeCloseTo(90);
  });

  it('come to the front when touched', () => {
    const [a, b, k] = [emoji('a'), emoji('b'), link('k')];
    expect(toFront([a, b, k], 'a').map((l) => l.id)).toEqual(['b', 'k', 'a']);
    expect(toFront([a, b], 'b').map((l) => l.id)).toEqual(['a', 'b']);
    expect(toFront([a, b], 'zz').map((l) => l.id)).toEqual(['a', 'b']);
  });

  it('give up links as tops, the rest staying in the picture', () => {
    expect(canvasTops([emoji('a'), link('k')])).toEqual([{ u: HAT, x: 0.2, y: 0.3, s: 0.5, r: 15 }]);
  });
});

describe('the pen', () => {
  it('draws a line smoothed through its points’ midpoints', () => {
    expect(strokePath([], 100)).toBe('');
    expect(strokePath([0.1, 0.2], 100)).toBe('M10 20L10 20');
    expect(strokePath([0, 0, 0.5, 0.5, 1, 0], 100)).toBe('M0 0Q50 50 75 25L100 0');
  });

  it('takes points far enough apart, on the canvas', () => {
    const s = { c: '#000000', w: 0.02, pts: [0.5, 0.5] };
    expect(withPoint(s, 0.501, 0.5)).toBe(s);
    expect(withPoint(s, 0.6, 1.2).pts).toEqual([0.5, 0.5, 0.6, 1]);
  });
});

describe('a layer put on', () => {
  it('gets a place and an id of its own', () => {
    const [a] = place([], { kind: 'emoji', e: '🔥' });
    expect(a).toMatchObject({ kind: 'emoji', e: '🔥', x: 0.38, y: 0.38, s: 0.4, r: 0 });
    expect(layerId()).not.toBe(layerId());
  });

  it('brings the links on top of it, where they were, while there is room', () => {
    const top = { u: HAT, x: 0.75, y: 0.5, s: 0.5, r: 10 };
    const [pic, on] = place([], { kind: 'pic', uri: 'a.webp', tops: [top] });
    expect(pic).not.toHaveProperty('tops');
    expect(on).toMatchObject({ kind: 'link', u: HAT, r: 10 });
    expect([on.x, on.y, on.s]).toEqual([expect.closeTo(0.48), expect.closeTo(0.38), expect.closeTo(0.2)]);
    const kit = makeKit({ topsMax: 1 });
    expect(place([link('k')], { kind: 'pic', uri: 'a.webp', tops: [top] }, kit)).toHaveLength(1);
    expect(place([], { kind: 'pic', uri: 'a.webp', tops: [top, top] }, kit)).toHaveLength(2);
  });

  it('is turned away when there is no room, and its words are clipped', () => {
    expect(place([emoji('a')], { kind: 'emoji', e: '🔥' }, makeKit({ layersMax: 1 }))).toEqual([]);
    expect(place([], { kind: 'text', text: 'abcdef', cc: '#000000', f: 'bold' }, makeKit({ textMax: 4 }))[0]).toMatchObject({ text: 'abcd' });
  });

  it('turns by any amount without spinning for ever', () => {
    expect(scaled(emoji('a'), 1, Number.POSITIVE_INFINITY).r).toBe(0);
    expect(scaled(emoji('a'), 1, 1e9).r).toBeGreaterThanOrEqual(-180);
    expect(scaled(emoji('a'), 1, 540).r).toBe(180);
    expect(scaled(emoji('a'), 1, -190).r).toBe(170);
  });
});
