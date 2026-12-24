// Linked pictures on top of a sticker: ones that may not be copied, or that
// move, so they can't be baked into the finished picture. Each stays a link,
// drawn over the sticker wherever the sticker is drawn. A top's place is in
// fractions of the sticker's square: its middle at x, y, s its side, r its
// turn in degrees.

export interface StickerTop {
  /** The picture's link. */
  u: string;
  x: number;
  y: number;
  s: number;
  r: number;
}

/** Whether a link is one an app will draw. */
export type IsLink = (url: string) => boolean;
/** Any https link. */
export const isHttps: IsLink = (url) => /^https:\/\/[^\s/]+\/\S*$/.test(url) && url.length <= 2048;

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** A top whose middle is on the sticker or near it, no bigger than twice it. */
export function isStickerTop(v: unknown, isLink: IsLink = isHttps): v is StickerTop {
  if (typeof v !== 'object' || v === null) return false;
  const t = v as Record<string, unknown>;
  return typeof t.u === 'string' && isLink(t.u) && within(t.x, -0.5, 1.5) && within(t.y, -0.5, 1.5) && within(t.s, 0.02, 2) && within(t.r, -180, 180);
}

const round = (v: number): number => Math.round(v * 1000) / 1000;
const cleanTop = (t: StickerTop): StickerTop => ({ u: t.u, x: round(t.x), y: round(t.y), s: round(t.s), r: Math.round(t.r) });

/** Tops from outside, checked: none for anything that isn't a list of at most `max` of them. */
export function cleanTops(v: unknown, { max = 6, isLink = isHttps }: { max?: number; isLink?: IsLink } = {}): StickerTop[] {
  if (!Array.isArray(v) || v.length > max) return [];
  return v.every((t) => isStickerTop(t, isLink)) ? v.map(cleanTop) : [];
}

/**
 * From the editor's canvas to the finished sticker. A sticker with tops is
 * kept whole, not trimmed (the editor pins its edges), so the canvas is
 * fitted into the sticker's square less `pad` each side, and a top keeps
 * its place on it.
 */
export function topOnSticker(t: StickerTop, side: number, pad: number): StickerTop {
  const k = (side - pad * 2) / side;
  const at = (v: number) => pad / side + v * k;
  return cleanTop({ u: t.u, x: at(t.x), y: at(t.y), s: t.s * k, r: t.r });
}

/**
 * Back from a sticker to a canvas it's drawn on, its square `box` of the
 * canvas's side wide, in the middle: to edit a sticker again, whose picture
 * is the sticker without its tops.
 */
export function topOnCanvas(t: StickerTop, box: number): StickerTop {
  const at = (v: number) => (1 - box) / 2 + v * box;
  return cleanTop({ u: t.u, x: at(t.x), y: at(t.y), s: t.s * box, r: t.r });
}
