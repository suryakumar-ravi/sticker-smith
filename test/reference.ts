import { cutScene, fingerprint, random, scene } from './images.js';

/* What the reference runs need from the engine: the same functions whichever version is being measured. */
export interface Measured {
  pixels: Pick<
    typeof import('../src/pixels.js'),
    'alphaBox' | 'brush' | 'colourCut' | 'distanceField' | 'fitBox' | 'maskBox' | 'outline' | 'pieces' | 'shapeMask' | 'shapePlace' | 'soften' | 'wand'
  >;
  session: Pick<typeof import('../src/session.js'), 'CutSession' | 'subjectsFromMask'>;
}

const SIZES = [
  [48, 48],
  [97, 61],
  [40, 120],
  [200, 150],
] as const;

/** Every pixel step on made-up photos, each result as a fingerprint: `name` to value. */
export function measure({ pixels: p, session: s }: Measured): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let seed = 1; seed <= 8; seed++) {
    const [w, h] = SIZES[seed % SIZES.length];
    const rgba = scene(seed, w, h);
    const next = random(seed + 100);
    const at = (name: string, v: unknown) => (out[`${seed}.${name}`] = v);

    const cut = p.colourCut(rgba, w, h);
    at('colourCut', fingerprint(cut));
    at('box', p.maskBox(cut, w, h));
    at('pieces', p.pieces(cut, w, h).map((it) => [it.area, it.box]));
    at('soften', fingerprint(p.soften(cut, w, h)));

    const wanded = new Uint8Array(w * h).fill(255);
    at('wand.took', p.wand(rgba, wanded, w, h, Math.floor(next() * w), Math.floor(next() * h)));
    at('wand', fingerprint(wanded));

    const brushed = cut.slice();
    const pts = Array.from({ length: 12 }, (_, i) => Math.round(next() * (i % 2 ? h : w) * 10) / 10);
    p.brush(brushed, w, h, pts, 3.5, false);
    p.brush(brushed, w, h, pts.slice(0, 2), 9, true);
    at('brush', fingerprint(brushed));

    for (const shape of ['circle', 'square', 'heart', 'star'] as const) {
      const { cx, cy, side } = p.shapePlace(w, h, p.maskBox(cut, w, h));
      at(shape, fingerprint(p.shapeMask(w, h, shape, cx, cy, side)));
    }

    const sticker = cutScene(seed, w, h);
    at('alphaBox', p.alphaBox(sticker, w, h));
    at('fitBox', p.fitBox(p.alphaBox(sticker, w, h)!, 512, 22));
    at('distance', fingerprint(new Uint8Array(new Float32Array(p.distanceField(sticker, w, h)).buffer)));
    p.outline(sticker, w, h, 4, [255, 255, 255]);
    at('outline', fingerprint(sticker));

    const session = new s.CutSession(rgba, w, h, s.subjectsFromMask(cut, w, h), 'colour', ['thing']);
    const show = (name: string) => {
      const pic = new Uint8Array(w * h * 4);
      session.cutout(pic);
      at(`session.${name}`, [fingerprint(pic), session.state()]);
    };
    show('start');
    const box = session.state().subjects[0];
    if (box) session.apply({ k: 'subject', x: box.x + (box.w >> 1), y: box.y + (box.h >> 1) });
    show('subject');
    session.apply({ k: 'mode', mode: 'heart' });
    session.apply({ k: 'brush', pts, r: 4, restore: false });
    show('heart');
    session.apply({ k: 'wand', x: w >> 1, y: h >> 1 });
    session.undo();
    session.undo();
    session.redo();
    show('redo');
  }
  return out;
}
