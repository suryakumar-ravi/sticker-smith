import type { Cut } from './engine.js';
import { clipText, DEFAULT_KIT, type Kit } from './kit.js';
import { isLinked, isText, layerId, place, toFront, withPoint, type Layer, type NewLayer, type Stroke } from './layers.js';
import { captionOf, SHIFT_MAX, TILT_MAX, withBadge, ZOOM_MAX, ZOOM_MIN, type LookFont, type Photo, type StickerLook } from './look.js';
import type { StickerTop } from './tops.js';

// Everything an editor knows about the sticker being made, and every change
// to it, as one pure function. The maker (maker.ts) adds the slow parts: the
// engine and saving.

/** The sticker itself. */
export interface StickerDoc {
  look: StickerLook;
  photo: Photo | null;
  /** Bottom first. */
  layers: readonly Layer[];
  /** The pen's lines, over the layers. */
  strokes: readonly Stroke[];
}

/** The editor's panels. */
export type Tab = 'start' | 'cut' | 'shape' | 'text' | 'layers' | 'draw' | 'outline';
export const TABS: readonly Tab[] = ['start', 'cut', 'shape', 'text', 'layers', 'draw', 'outline'];

/** What a finger does on the photo while it's cut: tap a subject, tap a colour away, lasso, or brush. */
export type CutTool = 'subject' | 'wand' | 'lasso' | 'erase' | 'restore';
export const CUT_TOOLS: readonly CutTool[] = ['subject', 'lasso', 'erase', 'restore', 'wand'];

export type Pen = Pick<Stroke, 'c' | 'w'>;

export interface MakerState extends StickerDoc {
  /** The photo's cut, while it can still be changed; null for art, words, and a picture that came cut out. */
  cut: Cut | null;
  /** What the photo shows, in a few words. */
  labels: readonly string[];
  /** Lines to go back to, and to go on to again. */
  past: readonly (readonly Stroke[])[];
  future: readonly (readonly Stroke[])[];
  /** The line being drawn. */
  line: Stroke | null;
  pen: Pen;
  /** The layer picked, by id. */
  picked: string | null;
  tab: Tab;
  tool: CutTool;
  /** The brush's width each side, as a share of the photo's longest side. */
  brush: number;
  /** What's being waited for: a photo opening, a step of its cut, or the sticker being made. */
  busy: 'opening' | 'cutting' | 'saving' | null;
  /** The photo being opened. */
  opening: string | null;
  /** While it's drawn for the engine, the sticker shows with no outline, shadow or handles. */
  bare: boolean;
  /** The pins' colour, meanwhile, when links go on top. */
  pins: string | null;
}

export type MakerAction =
  /** Part of the recipe. Numbers are kept in range and the caption within its length. */
  | { type: 'look'; set: Partial<StickerLook> }
  | { type: 'badge'; bg: string }
  /** The art or the photo moved by shares of the canvas, or zoomed by a factor. */
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'zoom'; by: number }
  | { type: 'opening'; uri: string }
  | { type: 'opened'; cut: Cut }
  | { type: 'cutting' }
  /** The cut after a step; null when the step changed nothing. */
  | { type: 'cut'; cut: Cut | null }
  /** A picture that's cut out already, such as a sticker to make another from. */
  | { type: 'picture'; photo: Photo; labels?: readonly string[]; layers?: readonly Layer[] }
  | { type: 'art'; id: string }
  | { type: 'words'; text: string }
  | { type: 'add'; layer: NewLayer }
  | { type: 'layer'; id: string; change: (l: Layer) => Layer }
  | { type: 'layerText'; set: Partial<{ text: string; cc: string; f: LookFont }> }
  | { type: 'pick'; id: string | null }
  | { type: 'front'; id: string }
  | { type: 'remove'; id: string }
  | { type: 'penDown'; x: number; y: number }
  | { type: 'penMove'; x: number; y: number }
  | { type: 'penUp' }
  | { type: 'pen'; pen: Pen }
  | { type: 'undoStroke' }
  | { type: 'redoStroke' }
  | { type: 'clearStrokes' }
  | { type: 'tab'; tab: Tab }
  | { type: 'tool'; tool: CutTool }
  | { type: 'brush'; brush: number }
  | { type: 'saving'; pins: string | null }
  /** Whatever was being waited for is over, or failed. */
  | { type: 'idle' };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const BRUSH_MIN = 0.01;
export const BRUSH_MAX = 0.12;

/** A new sticker's recipe. */
export const newLook = (kit: Kit = DEFAULT_KIT): StickerLook => ({ cap: '', cc: kit.dark, cp: 'bottom', f: 'bold', sh: 'circle', ol: 2, r: 0, z: 1, x: 0, y: 0, bg: kit.badges[0] });

/** An editor's state at the start: a new sticker, or one from a recipe. With no shape, a recipe is free, as it's drawn. */
export function startState(kit: Kit = DEFAULT_KIT, look?: StickerLook): MakerState {
  return {
    look: look ? { ...newLook(kit), sh: 'free', ...look } : newLook(kit),
    photo: null,
    layers: [],
    strokes: [],
    cut: null,
    labels: [],
    past: [],
    future: [],
    line: null,
    pen: { c: kit.pens[0] ?? kit.dark, w: kit.penWidths[1] ?? kit.penWidths[0] ?? 0.026 },
    picked: null,
    tab: 'start',
    tool: 'subject',
    brush: 0.035,
    busy: null,
    opening: null,
    bare: false,
    pins: null,
  };
}

const CENTRED = { z: 1, x: 0, y: 0 };
const photoOf = (cut: Cut): Photo => ({ cut: cut.cut, photo: cut.photo, w: cut.w, h: cut.h, box: cut.box });

function checkLook(look: StickerLook, kit: Kit): StickerLook {
  const out = { ...look };
  if (out.cap !== undefined) out.cap = clipText(out.cap, kit.captionMax);
  if (out.r !== undefined) out.r = clamp(out.r, -TILT_MAX, TILT_MAX);
  if (out.z !== undefined) out.z = clamp(out.z, ZOOM_MIN, ZOOM_MAX);
  if (out.x !== undefined) out.x = clamp(out.x, -SHIFT_MAX, SHIFT_MAX);
  if (out.y !== undefined) out.y = clamp(out.y, -SHIFT_MAX, SHIFT_MAX);
  return out;
}

/** Canvas shares to percent of the art's box, near enough for a finger. */
const PAN = 120;

const withStrokes = (s: MakerState, strokes: readonly Stroke[]): MakerState => ({ ...s, line: null, strokes, past: [...s.past, s.strokes], future: [] });

/** The state after a change. One that changes nothing gives the same state back. */
export function reduce(s: MakerState, a: MakerAction, kit: Kit = DEFAULT_KIT): MakerState {
  switch (a.type) {
    case 'look':
      return { ...s, look: checkLook({ ...s.look, ...a.set }, kit) };
    case 'badge':
      return { ...s, look: withBadge(s.look, a.bg, kit) };
    case 'pan':
      if (!hasArt(s)) return s;
      return { ...s, look: checkLook({ ...s.look, x: (s.look.x ?? 0) + a.dx * PAN, y: (s.look.y ?? 0) + a.dy * PAN }, kit) };
    case 'zoom':
      if (!hasArt(s) || !(a.by > 0) || !Number.isFinite(a.by)) return s;
      return { ...s, look: checkLook({ ...s.look, z: (s.look.z ?? 1) * a.by }, kit) };
    case 'opening':
      return { ...s, busy: 'opening', opening: a.uri };
    case 'opened': {
      // Someone or something found: free cuts it out. Otherwise a circle frames the photo.
      const sh = a.cut.box && a.cut.how === 'model' ? 'free' : 'circle';
      return { ...s, busy: null, opening: null, cut: a.cut, photo: photoOf(a.cut), labels: a.cut.labels, look: { ...s.look, ...CENTRED, art: undefined, sh } };
    }
    case 'cutting':
      return { ...s, busy: 'cutting' };
    case 'cut':
      if (!a.cut) return { ...s, busy: null };
      // Only free shows the cut.
      return { ...s, busy: null, cut: a.cut, photo: photoOf(a.cut), look: s.look.sh === 'free' ? s.look : { ...s.look, sh: 'free' } };
    case 'picture':
      // No outline: a sticker mostly has its own already, and a second would only fatten it.
      return {
        ...s, busy: null, opening: null, cut: null, photo: a.photo, labels: a.labels ?? [], layers: a.layers ?? s.layers,
        look: { ...s.look, ...CENTRED, art: undefined, sh: 'free', ol: 0 },
      };
    case 'art':
      return { ...s, cut: null, photo: null, labels: [], tab: leaveCut(s.tab), look: { ...s.look, ...CENTRED, art: a.id, sh: 'free' } };
    case 'words':
      return { ...s, cut: null, photo: null, labels: [], tab: 'text', picked: null, look: checkLook({ ...s.look, art: undefined, sh: 'free', cap: captionOf(s.look) || a.text }, kit) };
    case 'add': {
      const made = place(s.layers, a.layer, kit);
      return made.length ? { ...s, layers: [...s.layers, ...made], picked: made[0].id } : s;
    }
    case 'layer':
      return { ...s, layers: s.layers.map((l) => (l.id === a.id ? a.change(l) : l)) };
    case 'layerText': {
      const set = a.set.text === undefined ? a.set : { ...a.set, text: clipText(a.set.text, kit.textMax) };
      return { ...s, layers: s.layers.map((l) => (l.id === s.picked && isText(l) ? { ...l, ...set } : l)) };
    }
    case 'pick':
      return s.picked === a.id ? s : { ...s, picked: a.id };
    case 'front':
      return !s.layers.length || s.layers[s.layers.length - 1].id === a.id ? s : { ...s, layers: toFront(s.layers, a.id) };
    case 'remove':
      return { ...s, layers: s.layers.filter((l) => l.id !== a.id), picked: s.picked === a.id ? null : s.picked };
    case 'penDown':
      return s.strokes.length >= kit.strokesMax ? s : { ...s, picked: null, line: withPoint({ ...s.pen, pts: [] }, a.x, a.y) };
    case 'penMove': {
      const line = s.line && withPoint(s.line, a.x, a.y);
      return line === s.line ? s : { ...s, line };
    }
    case 'penUp':
      return s.line ? withStrokes(s, [...s.strokes, s.line]) : s;
    case 'pen':
      return { ...s, pen: a.pen };
    case 'undoStroke':
      return s.past.length ? { ...s, line: null, strokes: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.strokes, ...s.future] } : s;
    case 'redoStroke':
      return s.future.length ? { ...s, line: null, strokes: s.future[0], past: [...s.past, s.strokes], future: s.future.slice(1) } : s;
    case 'clearStrokes':
      return s.strokes.length ? withStrokes(s, []) : s;
    case 'tab':
      return { ...s, tab: a.tab === 'cut' && !s.cut ? 'start' : a.tab, picked: a.tab === 'cut' || a.tab === 'draw' ? null : s.picked };
    case 'tool':
      return { ...s, tool: a.tool };
    case 'brush':
      return { ...s, brush: clamp(a.brush, BRUSH_MIN, BRUSH_MAX) };
    case 'saving':
      return { ...s, busy: 'saving', picked: null, line: null, bare: true, pins: a.pins };
    case 'idle':
      return { ...s, busy: null, opening: null, bare: false, pins: null };
  }
}

const leaveCut = (tab: Tab): Tab => (tab === 'cut' ? 'start' : tab);
const hasArt = (s: StickerDoc): boolean => !!s.look.art || !!s.photo;

/** What a line under the canvas says to do. */
export type Hint = 'opening' | 'cut' | 'draw' | 'layer' | 'empty' | 'layers' | 'words' | 'art';

/** What an editor shows, worked out from its state. */
export interface MakerView {
  /** Words alone, on a badge: no art and no photo. */
  words: boolean;
  /** Whether the sticker itself shows under its layers. */
  base: boolean;
  /** Whether there's anything on the canvas. */
  any: boolean;
  /** Whether it can be finished now: there's something on it, and nothing's being waited for. */
  canSave: boolean;
  /** The layer picked, and the same one when it's words. */
  layer: Layer | null;
  text: Extract<Layer, { kind: 'text' }> | null;
  hint: Hint;
}

export function viewOf(s: MakerState): MakerView {
  const words = !hasArt(s);
  const base = !words || !!captionOf(s.look);
  const any = base || s.layers.length > 0 || s.strokes.length > 0;
  const layer = s.layers.find((l) => l.id === s.picked) ?? null;
  const hint: Hint =
    s.busy === 'opening' ? 'opening'
    : s.tab === 'cut' && s.cut ? 'cut'
    : s.tab === 'draw' ? 'draw'
    : layer ? 'layer'
    : !any ? 'empty'
    : !base ? 'layers'
    : words ? 'words'
    : 'art';
  return { words, base, any, canSave: any && !s.busy, layer, text: layer && isText(layer) ? layer : null, hint };
}

/** Layers to put a sticker's links back where they were, over its picture `box` of the canvas wide. */
export const layersOf = (tops: readonly StickerTop[], onCanvas: (t: StickerTop) => StickerTop): Layer[] =>
  tops.map((t) => ({ id: layerId(), kind: 'link', ...onCanvas(t) }));

/** The words on a sticker, to find it by: its caption, its art's name, and its layers' words and emoji. */
export function wordsOn(doc: StickerDoc, artName: (id: string) => string | undefined): string[] {
  return [
    captionOf(doc.look),
    doc.look.art ? artName(doc.look.art) : '',
    ...doc.layers.map((l) => (l.kind === 'text' ? l.text.trim() : l.kind === 'emoji' ? l.e : l.kind === 'art' ? artName(l.art) : '')),
  ].filter((w): w is string => !!w);
}

/** The layers that are baked in, and those that stay links. */
export const bakedLayers = (layers: readonly Layer[]): Layer[] => layers.filter((l) => !isLinked(l));

