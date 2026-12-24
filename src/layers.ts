import { clipText, DEFAULT_KIT, type Kit } from './kit.js';
import type { LookFont, StickerLook } from './look.js';
import type { StickerTop } from './tops.js';

// Layers on top of a sticker: pictures, art, other stickers' recipes, emoji
// and words, each moved, pinched and turned on its own, with the pen's lines
// over them all. A layer's place is in fractions of the canvas: its middle at
// x, y, turned r degrees. s is a picture's side, or the height of words.
// Everything but linked pictures is baked into the finished sticker; those
// stay links on top (tops.ts), so they're drawn over the rest.

interface Place {
  /** Its own, to pick it by. */
  id: string;
  x: number;
  y: number;
  s: number;
  r: number;
}

export type Layer = Place &
  (
    | { kind: 'pic'; uri: string }
    | { kind: 'art'; art: string }
    | { kind: 'look'; look: StickerLook }
    | { kind: 'emoji'; e: string }
    | { kind: 'text'; text: string; cc: string; f: LookFont }
    | { kind: 'link'; u: string }
  );

export type LayerKind = Layer['kind'];

/** A line drawn with the pen: its colour, its width and its points, in canvas fractions, x then y. */
export interface Stroke {
  c: string;
  w: number;
  pts: number[];
}

/** A picture's side, and words' height, at their smallest and biggest. */
const SIDE = { min: 0.08, max: 1.6, start: 0.4 };
const WORDS = { min: 0.04, max: 0.4, start: 0.11 };
/** A layer's middle stays on the canvas. */
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const isText = (l: Layer): l is Extract<Layer, { kind: 'text' }> => l.kind === 'text';
export const isLinked = (l: Layer): l is Extract<Layer, { kind: 'link' }> => l.kind === 'link';

/** How big a layer of this kind can be. */
const range = (l: Pick<Layer, 'kind'>) => (l.kind === 'text' ? WORDS : SIDE);

/** A layer to add, before it has a place. A picture of a sticker can bring the links on top of it. */
export type NewLayer =
  | { kind: 'pic'; uri: string; tops?: readonly StickerTop[] }
  | { kind: 'art'; art: string }
  | { kind: 'look'; look: StickerLook }
  | { kind: 'emoji'; e: string }
  | { kind: 'text'; text: string; cc: string; f: LookFont }
  | { kind: 'link'; u: string };

/**
 * The layers a new one makes, placed: itself, then any links it brings,
 * where they were on it, as many as there's room for. None when it doesn't
 * fit itself.
 */
export function place(layers: readonly Layer[], l: NewLayer, kit: Kit = DEFAULT_KIT): Layer[] {
  if (!roomFor(layers, l.kind, kit)) return [];
  const at = newPlace(l.kind, layers.length);
  if (l.kind === 'text') return [{ id: layerId(), ...at, ...l, text: clipText(l.text, kit.textMax) }];
  if (l.kind !== 'pic') return [{ id: layerId(), ...at, ...l }];
  const room = kit.topsMax - layers.filter(isLinked).length;
  const tops = (l.tops ?? []).slice(0, Math.max(0, room));
  return [
    { id: layerId(), ...at, kind: 'pic', uri: l.uri },
    ...tops.map((t): Layer => ({ id: layerId(), kind: 'link', u: t.u, x: at.x + (t.x - 0.5) * at.s, y: at.y + (t.y - 0.5) * at.s, s: t.s * at.s, r: t.r })),
  ];
}

/** A new layer's size. */
export const startSize = (kind: LayerKind): number => (kind === 'text' ? WORDS.start : SIDE.start);

let made = 0;
/** A new layer's id. */
export const layerId = (): string => `l${Date.now().toString(36)}${(made++).toString(36)}`;

/**
 * Where a new layer goes: the middle, a little further down and across for
 * each one already there, so they don't sit on each other.
 */
export function newPlace(kind: LayerKind, count: number): Omit<Place, 'id'> {
  const step = (count % 5) * 0.06;
  return { x: 0.5 + step - 0.12, y: 0.5 + step - 0.12, s: startSize(kind), r: 0 };
}

/** Whether another layer of this kind fits: links up to the kit's `topsMax`, the rest up to its `layersMax`. */
export function roomFor(layers: readonly Layer[], kind: LayerKind, kit: Kit = DEFAULT_KIT): boolean {
  const links = layers.filter(isLinked).length;
  return kind === 'link' ? links < kit.topsMax : layers.length - links < kit.layersMax;
}

/** Moved by a fraction of the canvas, its middle kept on it. */
export const moved = <L extends Layer>(l: L, dx: number, dy: number): L => ({ ...l, x: clamp01(l.x + dx), y: clamp01(l.y + dy) });

/** Grown by `f` and turned by `dr` degrees, within its kind's sizes, its turn kept in -180…180. */
export function scaled<L extends Layer>(l: L, f: number, dr = 0): L {
  const { min, max } = range(l);
  let r = l.r + (Number.isFinite(dr) ? dr : 0);
  if (r > 180) r -= 360 * Math.ceil((r - 180) / 360);
  if (r < -180) r += 360 * Math.ceil((-180 - r) / 360);
  return { ...l, s: Math.max(min, Math.min(max, l.s * (Number.isFinite(f) && f > 0 ? f : 1))), r };
}

/**
 * The corner handle (bottom right) dragged by dx, dy px: the layer grows by
 * how much further the handle is from its middle, and turns by how far it
 * went round. `half` is the box's half width and height in px.
 */
export function handled<L extends Layer>(l: L, start: L, half: { w: number; h: number }, dx: number, dy: number): L {
  const a = (start.r * Math.PI) / 180;
  const v0x = half.w * Math.cos(a) - half.h * Math.sin(a);
  const v0y = half.w * Math.sin(a) + half.h * Math.cos(a);
  const vx = v0x + dx;
  const vy = v0y + dy;
  const d0 = Math.hypot(v0x, v0y);
  if (!d0 || !Math.hypot(vx, vy)) return l;
  const turn = ((Math.atan2(vy, vx) - Math.atan2(v0y, v0x)) * 180) / Math.PI;
  return { ...scaled({ ...start, x: l.x, y: l.y }, Math.hypot(vx, vy) / d0, turn), x: l.x, y: l.y };
}

/** Taken to the top, as a touched layer is. */
export function toFront(layers: readonly Layer[], id: string): Layer[] {
  const l = layers.find((it) => it.id === id);
  return l && layers[layers.length - 1] !== l ? [...layers.filter((it) => it !== l), l] : [...layers];
}

/** The linked layers as the tops they'll be, still on the canvas. */
export const canvasTops = (layers: readonly Layer[]): StickerTop[] =>
  layers.filter(isLinked).map((l) => ({ u: l.u, x: l.x, y: l.y, s: l.s, r: l.r }));

/** A line through these points, smoothed through their midpoints, `side` px across: SVG's path and the canvas's Path2D both read it. */
export function strokePath(pts: readonly number[], side: number): string {
  const n = Math.floor(pts.length / 2);
  if (!n) return '';
  const p = (i: number) => `${round(pts[i * 2] * side)} ${round(pts[i * 2 + 1] * side)}`;
  // A dot: a line to itself, which a round cap draws as a dot.
  if (n === 1) return `M${p(0)}L${p(0)}`;
  let d = `M${p(0)}`;
  for (let i = 1; i < n - 1; i++) {
    const mx = ((pts[i * 2] + pts[i * 2 + 2]) / 2) * side;
    const my = ((pts[i * 2 + 1] + pts[i * 2 + 3]) / 2) * side;
    d += `Q${p(i)} ${round(mx)} ${round(my)}`;
  }
  return `${d}L${p(n - 1)}`;
}
const round = (v: number) => Math.round(v * 10) / 10;

/** A point added to a line, unless it's less than `gap` (a fraction of the canvas) from the last. */
export function withPoint(s: Stroke, x: number, y: number, gap = 0.006): Stroke {
  const n = s.pts.length;
  if (n >= 2 && Math.hypot(s.pts[n - 2] - x, s.pts[n - 1] - y) < gap) return s;
  return { ...s, pts: [...s.pts, round3(clamp01(x)), round3(clamp01(y))] };
}
const round3 = (v: number) => Math.round(v * 1000) / 1000;
