import { lightness } from './colour.js';
import { DEFAULT_KIT, type Kit } from './kit.js';
import type { Box } from './pixels.js';

// A sticker's recipe: a picture (a photo, or art the app brings), a caption,
// a badge behind words alone, a shape, an outline and a tilt. It's a few
// dozen bytes, and draws the same at any size. Sizes here are for a sticker
// 160 px square; `unit` scales them to any other.

export type LookShape = 'free' | 'circle' | 'soft' | 'blob' | 'square';
export type LookFont = 'bold' | 'hand';
/** The outline: none, thin or thick. */
export type LookOutline = 0 | 1 | 2;

export interface StickerLook {
  /** Art's id, as the app knows it. None for words on a badge. */
  art?: string;
  /** The caption under (or over) the art, or the words on the badge. */
  cap?: string;
  /** The words' colour. */
  cc?: string;
  /** The badge behind words alone. */
  bg?: string;
  f?: LookFont;
  sh?: LookShape;
  /** Thick when it isn't said. */
  ol?: LookOutline;
  /** The tilt, in degrees. */
  r?: number;
  /** Where the caption goes over art: below it unless it's 'top'. */
  cp?: 'top' | 'bottom';
  /** The art's zoom, and how far it's moved, in percent of its box. */
  z?: number;
  x?: number;
  y?: number;
}

/** The shapes, in the order an editor offers them. */
export const LOOK_SHAPES: readonly LookShape[] = ['free', 'circle', 'soft', 'blob', 'square'];
/** The outline's width, by `ol`, for a 160 px sticker. */
const OUTLINE_WIDTH = [0, 2.5, 4.5] as const;
/** A tilt goes no further than this either way. */
export const TILT_MAX = 15;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2.5;
/** How far the art can be dragged from the middle, in percent of its box. */
export const SHIFT_MAX = 70;

/** A badge's widest, at 160 px. */
export const BADGE_MAX = 150;

/** One unit of a 160 px sticker, at this size. */
export const unit = (size: number): number => size / 160;
export const outlineOf = (look: StickerLook): LookOutline => look.ol ?? 2;
export const outlineWidth = (look: StickerLook, size: number): number => OUTLINE_WIDTH[outlineOf(look)] * unit(size);
export const shapeOf = (look: StickerLook): LookShape => look.sh ?? 'free';
export const inkOf = (look: StickerLook, kit: Kit = DEFAULT_KIT): string => look.cc ?? kit.dark;
export const badgeOf = (look: StickerLook, kit: Kit = DEFAULT_KIT): string => look.bg ?? kit.badges[0] ?? kit.light;
export const captionOf = (look: StickerLook): string => (look.cap ?? '').trim();
/** A colour lighter than this is a light one. */
const LIGHT = 0.5;
/** Light words take a dark edge, and dark ones the outline's. */
export const edgeOf = (ink: string, kit: Kit = DEFAULT_KIT): string => (lightness(ink) > LIGHT ? kit.dark : kit.outline);

/**
 * A new badge colour, and the words' colour to go with it: near-white words
 * turn dark on a light badge, near-black ones light on a dark badge, and any
 * other colour is kept.
 */
export function withBadge(look: StickerLook, bg: string, kit: Kit = DEFAULT_KIT): StickerLook {
  const ink = inkOf(look, kit);
  const light = lightness(ink);
  const cc = lightness(bg) > LIGHT ? (light > 0.85 ? kit.dark : ink) : light < 0.05 ? kit.light : ink;
  return { ...look, bg, cc };
}

/** Where the art sits in a sticker `size` px square: a square box, smaller when there's a caption. */
export function artBox(look: StickerLook, size: number): { left: number; top: number; side: number } {
  const cap = !!captionOf(look);
  const side = cap ? size * 0.78 : size * 0.9;
  const top = cap ? (look.cp === 'top' ? size - side - size * 0.03 : size * 0.03) : (size - side) / 2;
  return { left: (size - side) / 2, top, side };
}

/** The art within its box, as fractions of the box: its zoom and how far it's moved. */
export function artPlace(look: StickerLook): { left: number; top: number; side: number } {
  const z = look.z ?? 1;
  return { left: (50 - z * 50 + (look.x ?? 0)) / 100, top: (50 - z * 50 + (look.y ?? 0)) / 100, side: z };
}

/** A caption's size over art: shorter is bigger. */
export const captionSize = (text: string, size: number): number => (text.length <= 8 ? 27 : text.length <= 13 ? 21 : 17) * unit(size);
/** Words alone on a badge: shorter is bigger still. */
export function badgeSize(text: string, size: number): number {
  const n = text.length;
  return (n <= 3 ? 46 : n <= 6 ? 36 : n <= 10 ? 28 : n <= 15 ? 23 : 19) * unit(size);
}
/** Lines' height, as a share of the font size. */
export const lineHeightOf = (f: LookFont | undefined): number => (f === 'hand' ? 1.12 : 1.02);
/** The edge round a caption's words, and the soft shadow under it. */
export const captionEdge = (size: number): number => 3.2 * unit(size);

/** A photo to put on a sticker, in place of art. */
export interface Photo {
  /** The cut-out's URI, transparent where it's cut away: drawn when the shape is free. */
  cut: string;
  /** The whole photo's URI, framed by the other shapes. */
  photo: string;
  w: number;
  h: number;
  /** What's kept of the cut-out, in the photo's pixels; null when nothing is. */
  box: Box | null;
}

/** Where the whole of a photo goes, in px, so that its kept box fits a square `side` px across. */
export function fitKept(p: Pick<Photo, 'w' | 'h' | 'box'>, side: number): { left: number; top: number; width: number; height: number } {
  const b = p.box ?? { x: 0, y: 0, w: p.w, h: p.h };
  const k = side / Math.max(b.w, b.h, 1);
  return { left: (side - b.w * k) / 2 - b.x * k, top: (side - b.h * k) / 2 - b.y * k, width: p.w * k, height: p.h * k };
}

/** On top: an emoji's share of its box, and the edge round words and the room round them, as shares of their size. */
export const EMOJI_FILL = 0.74;
export const TEXT_EDGE = 0.09;
export const TEXT_PAD = 0.22;

/** One corner's radii, x and y, in px. */
export type Corner = { rx: number; ry: number };

/**
 * A shape's corners in a `w` by `h` box, as CSS gives them: a blob is four
 * uneven elliptical corners; soft is 30% of each side; a circle half of
 * each; a square's are 14 px over art and 12 px on a badge, at 160 px. Free
 * words sit on a pill.
 */
export function cornersOf(sh: LookShape, w: number, h: number, size: number, badge: boolean): [Corner, Corner, Corner, Corner] {
  const all = (rx: number, ry: number): [Corner, Corner, Corner, Corner] => [{ rx, ry }, { rx, ry }, { rx, ry }, { rx, ry }];
  if (sh === 'blob') {
    return [
      { rx: 0.58 * w, ry: 0.48 * h },
      { rx: 0.42 * w, ry: 0.58 * h },
      { rx: 0.55 * w, ry: 0.42 * h },
      { rx: 0.45 * w, ry: 0.52 * h },
    ];
  }
  if (sh === 'circle') return all(w / 2, h / 2);
  if (sh === 'soft') return all(0.3 * w, 0.3 * h);
  if (sh === 'square') {
    const r = (badge ? 12 : 14) * unit(size);
    return all(r, r);
  }
  const r = Math.min(w, h) / 2;
  return all(r, r);
}

/** An SVG path round the corners: top-left, top-right, bottom-right, bottom-left. */
export function cornersPath(w: number, h: number, [tl, tr, br, bl]: readonly Corner[]): string {
  // CSS shrinks every corner alike when two on a side would overlap.
  const f = Math.min(1, w / (tl.rx + tr.rx), w / (bl.rx + br.rx), h / (tl.ry + bl.ry), h / (tr.ry + br.ry));
  const [a, b, c, d] = [tl, tr, br, bl].map((k) => ({ rx: k.rx * f, ry: k.ry * f }));
  const n = (v: number) => Math.round(v * 100) / 100;
  return [
    `M${n(a.rx)} 0`,
    `L${n(w - b.rx)} 0`,
    `A${n(b.rx)} ${n(b.ry)} 0 0 1 ${n(w)} ${n(b.ry)}`,
    `L${n(w)} ${n(h - c.ry)}`,
    `A${n(c.rx)} ${n(c.ry)} 0 0 1 ${n(w - c.rx)} ${n(h)}`,
    `L${n(d.rx)} ${n(h)}`,
    `A${n(d.rx)} ${n(d.ry)} 0 0 1 0 ${n(h - d.ry)}`,
    `L0 ${n(a.ry)}`,
    `A${n(a.rx)} ${n(a.ry)} 0 0 1 ${n(a.rx)} 0`,
    'Z',
  ].join(' ');
}

/** Whether a shape needs a path to draw: corners that aren't circles. */
export const needsPath = (sh: LookShape, w: number, h: number): boolean => sh === 'blob' || (sh === 'soft' && Math.abs(w - h) > 0.5);

// ── from outside ──────────────────────────────────────────────────────────

const HEX = /^#[0-9A-Fa-f]{6}$/;
const ART = /^[\w.:-]{1,64}$/;
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/**
 * A recipe from outside (a message, a file, a link), checked and with
 * anything else dropped; null when it isn't one. It needs art or words.
 * Numbers are allowed a little past what an editor sets, for a newer
 * version's. `art` says what an art id looks like.
 */
export function cleanLook(v: unknown, { art = ART, kit = DEFAULT_KIT }: { art?: RegExp; kit?: Kit } = {}): StickerLook | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const out: StickerLook = {};
  if (o.art !== undefined) {
    if (typeof o.art !== 'string' || !art.test(o.art)) return null;
    out.art = o.art;
  }
  if (o.cap !== undefined) {
    if (typeof o.cap !== 'string' || [...o.cap].length > kit.captionMax * 2) return null;
    out.cap = o.cap;
  }
  if (!out.art && !(out.cap ?? '').trim()) return null;
  for (const k of ['cc', 'bg'] as const) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== 'string' || !HEX.test(o[k] as string)) return null;
    out[k] = (o[k] as string).toUpperCase();
  }
  if (o.f !== undefined) {
    if (o.f !== 'bold' && o.f !== 'hand') return null;
    out.f = o.f;
  }
  if (o.sh !== undefined) {
    if (!LOOK_SHAPES.some((s) => s === o.sh)) return null;
    out.sh = o.sh as LookShape;
  }
  if (o.ol !== undefined) {
    if (o.ol !== 0 && o.ol !== 1 && o.ol !== 2) return null;
    out.ol = o.ol;
  }
  if (o.cp !== undefined) {
    if (o.cp !== 'top' && o.cp !== 'bottom') return null;
    out.cp = o.cp;
  }
  if (o.r !== undefined) {
    if (!inRange(o.r, -45, 45)) return null;
    out.r = o.r;
  }
  if (o.z !== undefined) {
    if (!inRange(o.z, 0.25, 4)) return null;
    out.z = o.z;
  }
  for (const k of ['x', 'y'] as const) {
    if (o[k] === undefined) continue;
    if (!inRange(o[k], -100, 100)) return null;
    out[k] = o[k] as number;
  }
  return out;
}
