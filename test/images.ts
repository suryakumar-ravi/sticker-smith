import { createHash } from 'node:crypto';

/** A small seeded random source, so every run paints the same pictures. */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A `w` by `h` RGBA picture of one colour, with rectangles of others painted on. */
export function photo(
  w: number,
  h: number,
  bg: readonly [number, number, number],
  rects: readonly { x: number; y: number; w: number; h: number; c: readonly [number, number, number] }[] = [],
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let p = 0; p < w * h; p++) out.set([...bg, 255], p * 4);
  for (const r of rects) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.set([...r.c, 255], (y * w + x) * 4);
  }
  return out;
}

/** A made-up photo: a noisy gradient with a few round things on it. */
export function scene(seed: number, w: number, h: number): Uint8Array {
  const next = random(seed);
  const base = [next() * 200, next() * 200, next() * 200];
  const slope = [next() * 40, next() * 40, next() * 40];
  const noise = next() * 14;
  const discs = Array.from({ length: 2 + Math.floor(next() * 3) }, () => ({
    x: (0.2 + next() * 0.6) * w,
    y: (0.2 + next() * 0.6) * h,
    r: (0.06 + next() * 0.2) * Math.min(w, h),
    c: [next() * 255, next() * 255, next() * 255],
  }));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const disc = discs.find((d) => (x - d.x) ** 2 + (y - d.y) ** 2 <= d.r * d.r);
      for (let c = 0; c < 3; c++) {
        const v = disc ? disc.c[c] : base[c] + (slope[c] * (x + y)) / (w + h);
        out[(y * w + x) * 4 + c] = Math.max(0, Math.min(255, Math.floor(v + (next() - 0.5) * noise)));
      }
      out[(y * w + x) * 4 + 3] = 255;
    }
  }
  return out;
}

/** A sticker as drawn: the scene's middle, with its alpha falling off at the edge. */
export function cutScene(seed: number, w: number, h: number): Uint8Array {
  const out = scene(seed, w, h);
  const r = Math.min(w, h) * 0.3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.sqrt((x - w / 2) ** 2 + (y - h / 2) ** 2);
      out[(y * w + x) * 4 + 3] = Math.max(0, Math.min(255, Math.floor((r - d) * 64)));
    }
  }
  return out;
}

/** The first 16 hex digits of the bytes' SHA-256. */
export const fingerprint = (bytes: Uint8Array | Uint8ClampedArray): string => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
