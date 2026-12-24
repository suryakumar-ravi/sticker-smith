// The editor's sums, away from the views that need them.

/** A photo fitted in the middle of a `side` px square, whole. */
export function fitted(w: number, h: number, side: number): { left: number; top: number; width: number; height: number; scale: number } {
  const scale = side / Math.max(w, h, 1);
  return { left: (side - w * scale) / 2, top: (side - h * scale) / 2, width: w * scale, height: h * scale, scale };
}

/** Where a touch on that square is on the photo, in its pixels: off its edges when the touch is. */
export function onPhoto(x: number, y: number, w: number, h: number, side: number): { x: number; y: number } {
  const f = fitted(w, h, side);
  return { x: (x - f.left) / f.scale, y: (y - f.top) / f.scale };
}

/** A line's x, y pairs with one more, unless it's less than `gap` from the last. */
export function withPair(pts: readonly number[], x: number, y: number, gap: number): readonly number[] {
  const n = pts.length;
  return n >= 2 && Math.hypot(pts[n - 2] - x, pts[n - 1] - y) < gap ? pts : [...pts, x, y];
}

interface Touch {
  pageX: number;
  pageY: number;
}

/** How far apart the first two fingers are, and the angle between them in degrees; null with fewer. */
export function twoFingers(t: readonly Touch[]): { d: number; a: number } | null {
  if (t.length < 2) return null;
  const dx = t[1].pageX - t[0].pageX;
  const dy = t[1].pageY - t[0].pageY;
  return { d: Math.hypot(dx, dy), a: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** A slider's value within its range, on its steps from the least. */
export function snapped(v: number, min: number, max: number, step: number): number {
  const on = min + Math.round((v - min) / step) * step;
  return Math.max(min, Math.min(max, Number(on.toFixed(4))));
}

/** The value where a finger is along a track `width` px across, with a thumb `thumb` px wide. */
export function sliderAt(x: number, width: number, thumb: number, min: number, max: number, step: number): number {
  const t = Math.max(0, Math.min(1, (x - thumb / 2) / Math.max(1, width - thumb)));
  return snapped(min + t * (max - min), min, max, step);
}
