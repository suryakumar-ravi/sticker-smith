// The cut-out's pixel work, as plain functions on arrays. The web engine runs
// it as it is, and the Android engine (android/…/Pixels.kt) is the same steps
// in Kotlin: change one, change the other. test/reference holds both to the
// same results.
//
// An image is RGBA, 4 bytes a pixel, row by row. A mask is one byte a pixel:
// 0 is cut away, 255 is kept, anything between is a soft edge.

/** An image's bytes: RGBA, row by row. */
export type Rgba = Uint8Array | Uint8ClampedArray;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Shape = 'circle' | 'square' | 'heart' | 'star';
export const SHAPES: readonly Shape[] = ['circle', 'square', 'heart', 'star'];

/** How far apart two colours are, 0 to about 441. */
function colourDistance(rgba: Rgba, i: number, r: number, g: number, b: number): number {
  const dr = rgba[i] - r;
  const dg = rgba[i + 1] - g;
  const db = rgba[i + 2] - b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Spreads from the `tail` pixels already in `queue` to the ones beside them,
 * left, right, up and down, while `join` takes them. Returns how many are in
 * the queue at the end.
 */
function flood(queue: Int32Array, tail: number, w: number, h: number, join: (q: number, p: number) => boolean): number {
  const last = w * (h - 1);
  for (let head = 0; head < tail; head++) {
    const p = queue[head];
    const x = p % w;
    if (x > 0 && join(p - 1, p)) queue[tail++] = p - 1;
    if (x < w - 1 && join(p + 1, p)) queue[tail++] = p + 1;
    if (p >= w && join(p - w, p)) queue[tail++] = p - w;
    if (p < last && join(p + w, p)) queue[tail++] = p + w;
  }
  return tail;
}

/** A colour cut-out joins background pixels this close to the edge's colours… */
const CUT_GLOBAL = 52;
/** …and this close to the pixel next to them, so it follows a soft gradient but stops at an edge. */
const CUT_LOCAL = 20;
/** An edge colour counts as background when it covers this much of the edge. */
const EDGE_SHARE = 0.06;
/** A pixel this clear is cut away already. */
const CLEAR = 8;
/** Islands smaller than this share of the biggest piece are dropped. */
const ISLAND = 0.08;

/**
 * Cuts away the background touching the photo's edges, when the cut-out
 * model can't: the edge's main colours are taken as the background, and
 * grown inwards while the colour stays close. Pixels that are clear already
 * are background whatever colour they hide. Gives the whole photo back when
 * that finds almost nothing, or almost everything.
 */
export function colourCut(rgba: Rgba, w: number, h: number): Uint8Array {
  const n = w * h;
  const clear = (p: number) => rgba[p * 4 + 3] < CLEAR;
  // The edge's colours, in buckets of 16 a channel.
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  let edge = 0;
  let clearEdge = false;
  const note = (p: number) => {
    if (clear(p)) {
      clearEdge = true;
      return;
    }
    const i = p * 4;
    const key = ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);
    const c = counts.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++;
    c.r += rgba[i];
    c.g += rgba[i + 1];
    c.b += rgba[i + 2];
    counts.set(key, c);
    edge++;
  };
  for (let x = 0; x < w; x++) {
    note(x);
    if (h > 1) note((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    note(y * w);
    if (w > 1) note(y * w + w - 1);
  }
  const palette = [...counts.values()]
    .filter((c) => c.n >= edge * EDGE_SHARE)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)
    .map((c) => [c.r / c.n, c.g / c.n, c.b / c.n]);
  const full = new Uint8Array(n).fill(255);
  if (!palette.length && !clearEdge) return full;
  const nearPalette = (p: number) => palette.some(([r, g, b]) => colourDistance(rgba, p * 4, r, g, b) <= CUT_GLOBAL);

  // Grow the background from every edge pixel that looks like it.
  const bg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let tail = 0;
  const seed = (p: number) => {
    if (!bg[p] && (clear(p) || nearPalette(p))) {
      bg[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  flood(queue, tail, w, h, (q, p) => {
    if (bg[q]) return false;
    if (!clear(q)) {
      const i = p * 4;
      // A clear pixel's colour says nothing about the one beside it.
      if (clear(p) || colourDistance(rgba, q * 4, rgba[i], rgba[i + 1], rgba[i + 2]) > CUT_LOCAL || !nearPalette(q)) return false;
    }
    bg[q] = 1;
    return true;
  });

  const mask = new Uint8Array(n);
  for (let p = 0; p < n; p++) mask[p] = bg[p] ? 0 : 255;
  keepBigPieces(mask, w, h);
  let kept = 0;
  for (let p = 0; p < n; p++) if (mask[p]) kept++;
  if (kept < n * 0.02 || kept > n * 0.98) return full;
  return soften(mask, w, h);
}

/** A joined-up piece of a mask: its box, how many pixels it has, and which. */
export interface Piece {
  box: Box;
  area: number;
  pixels: Int32Array;
}

/**
 * The kept pieces of a mask, biggest first: each piece's pixels, and its box.
 * Diagonal neighbours join a piece too.
 */
export function pieces(mask: Uint8Array, w: number, h: number, min = 1): Piece[] {
  const n = w * h;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  const out: Piece[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || mask[start] < 128) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (seen[q] || mask[q] < 128) continue;
          seen[q] = 1;
          queue[tail++] = q;
        }
      }
    }
    if (tail >= min) out.push({ box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, area: tail, pixels: queue.slice(0, tail) });
  }
  return out.sort((a, b) => b.area - a.area);
}

/** Drops the specks: pieces much smaller than the biggest. */
function keepBigPieces(mask: Uint8Array, w: number, h: number): void {
  const all = pieces(mask, w, h);
  if (!all.length) return;
  const min = all[0].area * ISLAND;
  for (const piece of all) {
    if (piece.area >= min) continue;
    for (const p of piece.pixels) mask[p] = 0;
  }
}

/** A one-pixel soft edge: each pixel becomes the average of the 3 × 3 around it. */
export function soften(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          sum += mask[yy * w + xx];
          count++;
        }
      }
      out[y * w + x] = Math.round(sum / count);
    }
  }
  return out;
}

/** The pixel at (x, y), the nearest whole one, or -1 off the image. */
export function pixelAt(x: number, y: number, w: number, h: number): number {
  if (!(x >= -0.5 && y >= -0.5 && x < w && y < h)) return -1;
  return Math.min(h - 1, Math.round(y)) * w + Math.min(w - 1, Math.round(x));
}

/** The magic wand's reach: how close a colour has to be to the one tapped. */
export const WAND_TOLERANCE = 42;

/**
 * The magic wand: cuts away the kept pixels joined to (x, y) whose colour is
 * close to the one there. Returns how many it took, so a tap on nothing is
 * no step to undo.
 */
export function wand(
  rgba: Rgba,
  mask: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  tolerance = WAND_TOLERANCE,
): number {
  const start = pixelAt(x, y, w, h);
  if (start < 0 || mask[start] === 0) return 0;
  const i0 = start * 4;
  const r = rgba[i0];
  const g = rgba[i0 + 1];
  const b = rgba[i0 + 2];
  const n = w * h;
  const hit = new Uint8Array(n);
  const queue = new Int32Array(n);
  hit[start] = 1;
  queue[0] = start;
  const tail = flood(queue, 1, w, h, (q) => {
    if (hit[q] || mask[q] === 0 || colourDistance(rgba, q * 4, r, g, b) > tolerance) return false;
    hit[q] = 1;
    return true;
  });
  for (let k = 0; k < tail; k++) mask[queue[k]] = 0;
  // Pixels at the cut's edge that are nearly that colour go half-way, so it isn't jagged.
  flood(queue, tail, w, h, (q) => {
    if (hit[q] || mask[q] === 0) return false;
    const d = colourDistance(rgba, q * 4, r, g, b);
    if (d <= tolerance * 1.6) mask[q] = Math.min(mask[q], Math.round(255 * ((d - tolerance) / (tolerance * 0.6))));
    return false;
  });
  return tail;
}

/**
 * A brush stroke on the mask: `pts` is x, y pairs in pixels, joined by
 * round-ended lines `radius` wide each side. Erase takes the pixels away,
 * restore keeps them; its edge is a pixel soft. Returns whether it touched any.
 */
export function brush(mask: Uint8Array, w: number, h: number, pts: readonly number[], radius: number, restore: boolean): boolean {
  if (pts.length < 2 || radius <= 0) return false;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let k = 0; k + 1 < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]);
    x1 = Math.max(x1, pts[k]);
    y0 = Math.min(y0, pts[k + 1]);
    y1 = Math.max(y1, pts[k + 1]);
  }
  const bx0 = Math.max(0, Math.floor(x0 - radius - 1));
  const by0 = Math.max(0, Math.floor(y0 - radius - 1));
  const bx1 = Math.min(w - 1, Math.ceil(x1 + radius + 1));
  const by1 = Math.min(h - 1, Math.ceil(y1 + radius + 1));
  if (bx0 > bx1 || by0 > by1) return false;
  // How much of each pixel in the stroke's box the brush covers, at most.
  const bw = bx1 - bx0 + 1;
  const cover = new Float32Array(bw * (by1 - by0 + 1));
  const segment = (ax: number, ay: number, cx: number, cy: number) => {
    const sx0 = Math.max(bx0, Math.floor(Math.min(ax, cx) - radius - 1));
    const sy0 = Math.max(by0, Math.floor(Math.min(ay, cy) - radius - 1));
    const sx1 = Math.min(bx1, Math.ceil(Math.max(ax, cx) + radius + 1));
    const sy1 = Math.min(by1, Math.ceil(Math.max(ay, cy) + radius + 1));
    const dx = cx - ax;
    const dy = cy - ay;
    const len2 = dx * dx + dy * dy;
    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const px = x + 0.5 - ax;
        const py = y + 0.5 - ay;
        const t = len2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
        const ex = px - t * dx;
        const ey = py - t * dy;
        const c = Math.max(0, Math.min(1, radius + 0.5 - Math.sqrt(ex * ex + ey * ey)));
        const k = (y - by0) * bw + (x - bx0);
        if (c > cover[k]) cover[k] = c;
      }
    }
  };
  if (pts.length < 4) segment(pts[0], pts[1], pts[0], pts[1]);
  for (let k = 0; k + 3 < pts.length; k += 2) segment(pts[k], pts[k + 1], pts[k + 2], pts[k + 3]);
  return paint(mask, w, { x: bx0, y: by0, w: bw, h: by1 - by0 + 1 }, cover, restore ? 'restore' : 'erase');
}

/** What a stroke or a lasso does with what it covers: cut it away, bring it back, or keep it and nothing else. */
export type Paint = 'erase' | 'restore' | 'keep';

/** Puts `cover`, 0 to 1 for each pixel of `box`, on the mask. Returns whether it changed any. */
function paint(mask: Uint8Array, w: number, box: Box, cover: Float32Array, how: 'erase' | 'restore'): boolean {
  let touched = false;
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const c = cover[y * box.w + x];
      if (c <= 0) continue;
      const p = (box.y + y) * w + box.x + x;
      const old = mask[p];
      const next = how === 'erase' ? Math.round(old * (1 - c)) : Math.round(old + (255 - old) * c);
      if (next !== old) {
        mask[p] = next;
        touched = true;
      }
    }
  }
  return touched;
}

/**
 * A lasso: `pts` is the loop's x, y pairs in pixels, closed by itself. What
 * it holds is cut away, brought back, or kept with everything else cut away.
 * Each pixel is sampled four times, for a smooth edge. Where the loop
 * crosses itself, a part gone round twice is outside. Returns whether it
 * changed any pixel; a loop that holds nothing changes none.
 */
export function lasso(mask: Uint8Array, w: number, h: number, pts: readonly number[], how: Paint): boolean {
  const n = pts.length >> 1;
  if (n < 3 || !pts.every(Number.isFinite)) return false;
  const cover = new Float32Array(w * h);
  let held = false;
  const cross: number[] = [];
  for (let row = 0; row < h * 2; row++) {
    const y = row / 2 + 0.25;
    cross.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const yi = pts[i * 2 + 1];
      const yj = pts[j * 2 + 1];
      if (yi > y !== yj > y) cross.push(((pts[j * 2] - pts[i * 2]) * (y - yi)) / (yj - yi) + pts[i * 2]);
    }
    cross.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cross.length; k += 2) {
      // Samples are at a quarter and three quarters of each pixel.
      const from = Math.max(0, Math.ceil((cross[k] - 0.25) * 2));
      const to = Math.min(w * 2, Math.ceil((cross[k + 1] - 0.25) * 2));
      for (let col = from; col < to; col++) {
        cover[(row >> 1) * w + (col >> 1)] += 0.25;
        held = true;
      }
    }
  }
  if (!held) return false;
  if (how !== 'keep') return paint(mask, w, { x: 0, y: 0, w, h }, cover, how);
  let touched = false;
  for (let p = 0; p < cover.length; p++) {
    const next = Math.round(cover[p] * 255);
    if (next === mask[p]) continue;
    mask[p] = next;
    touched = true;
  }
  return touched;
}

/** Whether (u, v), each -1 to 1 across the shape's square with v going down, is inside it. */
function insideShape(shape: Shape, u: number, v: number): boolean {
  if (shape === 'circle') return u * u + v * v <= 1;
  if (shape === 'square') {
    // A square with round corners, as an app icon is.
    const r = 0.36;
    const qx = Math.abs(u) - (1 - r);
    const qy = Math.abs(v) - (1 - r);
    const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    return out <= 0;
  }
  if (shape === 'heart') {
    const x = u * 1.2;
    const y = 0.1 - v * 1.15;
    const a = x * x + y * y - 1;
    return a * a * a - x * x * y * y * y <= 0;
  }
  // A five-pointed star, point up, chubby enough to hold a face.
  return insidePolygon(STAR, u, v);
}

const STAR: number[] = (() => {
  const out: number[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? 1 : 0.5;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    // Lowered a little, so the star sits in the middle of its square.
    out.push(r * Math.cos(a), r * Math.sin(a) + 0.1);
  }
  return out;
})();

function insidePolygon(poly: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * A mask that keeps the photo inside `shape`, a square `side` pixels wide
 * centred on (cx, cy). Each pixel is sampled four times, for a smooth edge.
 */
export function shapeMask(w: number, h: number, shape: Shape, cx: number, cy: number, side: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const half = side / 2;
  const x0 = Math.max(0, Math.floor(cx - half));
  const x1 = Math.min(w - 1, Math.ceil(cx + half));
  const y0 = Math.max(0, Math.floor(cy - half));
  const y1 = Math.min(h - 1, Math.ceil(cy + half));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hits = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          if (insideShape(shape, (x + ox - cx) / half, (y + oy - cy) / half)) hits++;
        }
      }
      mask[y * w + x] = Math.round((hits * 255) / 4);
    }
  }
  return mask;
}

/**
 * Where a shape goes on a photo: on what's kept if anything is (a face,
 * a pet), a little bigger than it, and inside the photo.
 */
export function shapePlace(w: number, h: number, kept: Box | null): { cx: number; cy: number; side: number } {
  const most = Math.min(w, h);
  if (!kept) return { cx: w / 2, cy: h / 2, side: most };
  const side = Math.min(most, Math.max(most * 0.5, Math.max(kept.w, kept.h) * 1.08));
  const half = side / 2;
  const cx = Math.min(w - half, Math.max(half, kept.x + kept.w / 2));
  const cy = Math.min(h - half, Math.max(half, kept.y + kept.h / 2));
  return { cx, cy, side };
}

/** The box around every `step`th value from `from` that's over `threshold`, or null when none is. */
function boxOver(v: Rgba, step: number, from: number, w: number, h: number, threshold: number): Box | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0, i = from; y < h; y++) {
    for (let x = 0; x < w; x++, i += step) {
      if (v[i] <= threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** The box around what a mask keeps (anything over `threshold`), or null when it keeps nothing. */
export const maskBox = (mask: Uint8Array, w: number, h: number, threshold = 8): Box | null => boxOver(mask, 1, 0, w, h, threshold);

/** The box around an image's pixels that show (alpha over `threshold`), or null when it's empty. */
export const alphaBox = (rgba: Rgba, w: number, h: number, threshold = 8): Box | null => boxOver(rgba, 4, 3, w, h, threshold);

/** The photo with the mask as its alpha: the cut-out. */
export function applyMask(rgba: Rgba, mask: Uint8Array, out: Rgba): void {
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    out[i] = rgba[i];
    out[i + 1] = rgba[i + 1];
    out[i + 2] = rgba[i + 2];
    out[i + 3] = Math.round((rgba[i + 3] * mask[p]) / 255);
  }
}

const FAR = 1e20;

/** The squared distance along one line, by the lower envelope of a parabola at each point: `f` in, `d` out. */
function distance1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** How far each pixel is from the nearest one that shows (alpha at least half), in pixels. */
export function distanceField(rgba: Rgba, w: number, h: number): Float64Array {
  const grid = new Float64Array(w * h);
  for (let p = 0; p < w * h; p++) grid[p] = rgba[p * 4 + 3] >= 128 ? 0 : FAR;
  const most = Math.max(w, h);
  const f = new Float64Array(most);
  const d = new Float64Array(most);
  const v = new Int32Array(most);
  const z = new Float64Array(most + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    distance1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    distance1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = Math.sqrt(d[x]);
  }
  return grid;
}

/**
 * The die-cut outline, in place: a band `radius` pixels wide in `colour`
 * all round what shows, under it, with a smooth edge. No radius, no band.
 */
export function outline(rgba: Rgba, w: number, h: number, radius: number, colour: readonly [number, number, number]): void {
  if (!(radius > 0)) return;
  const dist = distanceField(rgba, w, h);
  const [or, og, ob] = colour;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const band = Math.max(0, Math.min(1, radius + 0.5 - dist[p]));
    if (band <= 0) continue;
    const a = rgba[i + 3] / 255;
    // The sticker over the band.
    const outA = a + band * (1 - a);
    if (outA <= 0) continue;
    rgba[i] = Math.round((rgba[i] * a + or * band * (1 - a)) / outA);
    rgba[i + 1] = Math.round((rgba[i + 1] * a + og * band * (1 - a)) / outA);
    rgba[i + 2] = Math.round((rgba[i + 2] * a + ob * band * (1 - a)) / outA);
    rgba[i + 3] = Math.round(outA * 255);
  }
}

/**
 * Where a trimmed sticker goes on its square: the box scaled to fit inside
 * the square less `pad` each side, centred.
 */
export function fitBox(box: Box, side: number, pad: number): Box {
  const room = side - pad * 2;
  const scale = Math.min(room / box.w, room / box.h);
  const w = Math.max(1, Math.round(box.w * scale));
  const h = Math.max(1, Math.round(box.h * scale));
  return { x: Math.round((side - w) / 2), y: Math.round((side - h) / 2), w, h };
}
