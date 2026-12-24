import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { CaptureArgs } from '../engine.js';
import { DEFAULT_KIT } from '../kit.js';
import { drawSticker, wrap } from './draw.js';

const wide = (t: string) => t.length * 10;

/** A canvas that writes down what's drawn on it. */
function recorder() {
  const calls: unknown[][] = [];
  const own: Record<string, unknown> = { measureText: (t: string) => ({ width: wide(t) }) };
  const ctx = new Proxy(own, {
    get: (o, key: string) => o[key] ?? ((...args: unknown[]) => void calls.push([key, ...args])),
    set: (o, key: string, v) => ((o[key] = v), true),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, of: (name: string) => calls.filter(([n]) => n === name) };
}

const picture = { naturalWidth: 200, naturalHeight: 100 } as HTMLImageElement;
const args = (changes: Partial<CaptureArgs>): CaptureArgs => ({
  view: null, side: 268, size: 232, look: {}, photo: null, base: true, layers: [], strokes: [], pins: null, kit: DEFAULT_KIT, artOf: () => undefined, ...changes,
});

beforeAll(() => {
  vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('words on a canvas', () => {
  it('wrap between words, and keep a long word whole', () => {
    expect(wrap(wide, 'one two three', 80)).toEqual(['one two', 'three']);
    expect(wrap(wide, 'extraordinary day', 50)).toEqual(['extraordinary', 'day']);
    expect(wrap(wide, '   ', 50)).toEqual([]);
  });
});

describe('a sticker drawn again', () => {
  it('draws words on their badge', async () => {
    const { ctx, of } = recorder();
    await drawSticker(ctx, 1024, args({ look: { cap: 'hello' } }), async () => picture);
    expect(of('fill')).toHaveLength(1);
    expect(of('fillText').map((c) => c[1])).toEqual(['hello']);
  });

  it('draws a free photo by its cut-out, and a framed one whole', async () => {
    const photo = { cut: 'cut', photo: 'whole', w: 200, h: 100, box: null };
    for (const [sh, uri, clips] of [['free', 'cut', 0], ['circle', 'whole', 1]] as const) {
      const { ctx, of } = recorder();
      const load = vi.fn(async () => picture);
      await drawSticker(ctx, 1024, args({ photo, look: { sh } }), load);
      expect(load).toHaveBeenCalledWith({ uri });
      expect(of('clip')).toHaveLength(clips);
      expect(of('drawImage')).toHaveLength(1);
    }
  });

  it('puts layers over it, then the pen’s lines, and pins last', async () => {
    const { ctx, calls, of } = recorder();
    const at = { x: 0.5, y: 0.25, s: 0.4, r: 90 };
    await drawSticker(ctx, 1024, args({
      base: false,
      layers: [{ id: 'a', kind: 'emoji', e: 'E', ...at }, { id: 'b', kind: 'pic', uri: 'p', ...at }, { id: 'c', kind: 'art', art: 'gone', ...at }],
      strokes: [{ c: '#000000', w: 0.02, pts: [0.1, 0.1, 0.2, 0.2] }],
      pins: 'rgba(1,2,3,0.07)',
    }), async () => picture);
    const order = calls.map(([n]) => n).filter((n) => ['fillText', 'drawImage', 'stroke', 'fillRect'].includes(n as string));
    expect(order).toEqual(['fillText', 'drawImage', 'stroke', 'fillRect', 'fillRect', 'fillRect', 'fillRect']);
    expect(of('translate')[0]).toEqual(['translate', 134, 67]);
    expect(of('rotate')[0][1]).toBeCloseTo(Math.PI / 2);
    // A picture keeps its proportions in its square.
    const [, , , , w, h] = of('drawImage')[0] as number[];
    expect(w / h).toBeCloseTo(2);
  });
});
