import { applyMask, brush, lasso, maskBox, pieces, pixelAt, shapeMask, shapePlace, soften, wand, type Box, type Paint, type Rgba, type Shape } from './pixels.js';

// One photo being cut out: the photo, what's kept of it, and every step, to
// undo and redo. The web engine runs this as it is; the Android engine
// (android/…/CutSession.kt) is the same steps in Kotlin. Change one, change
// the other.

/**
 * How the photo is cut: its subjects (the cut-out the model found, or the
 * colour cut-out), the whole photo, or a shape.
 */
export type CutMode = 'auto' | 'whole' | Shape;
export const CUT_MODES: readonly CutMode[] = ['auto', 'whole', 'circle', 'square', 'heart', 'star'];
export const isCutMode = (v: unknown): v is CutMode => CUT_MODES.some((m) => m === v);

/** One step. Points and sizes are in the photo's pixels. */
export type CutOp =
  /** Keep or drop the subject at (x, y). */
  | { k: 'subject'; x: number; y: number }
  | { k: 'mode'; mode: CutMode }
  /** An erase or restore stroke: x, y pairs, `r` pixels each side. */
  | { k: 'brush'; pts: number[]; r: number; restore: boolean }
  /** A lasso round the x, y pairs: what it holds is kept alone, cut away or brought back. */
  | { k: 'lasso'; pts: number[]; how: Paint }
  /** The magic wand, tapped at (x, y). */
  | { k: 'wand'; x: number; y: number };

/** How the subjects were found: by the cut-out model, by colour, or not at all. */
export type CutHow = 'model' | 'colour' | 'none';

export interface Subject {
  box: Box;
  /** The whole photo's size, kept where the subject is. */
  mask: Uint8Array;
}

/** What an editor shows about the cut. */
export interface CutState {
  w: number;
  h: number;
  subjects: Box[];
  keep: boolean[];
  mode: CutMode;
  /** The box around what's kept, or null when nothing is. */
  box: Box | null;
  canUndo: boolean;
  canRedo: boolean;
  how: CutHow;
  /** What the photo shows, in a few words, when the engine can tell: to find the sticker by later. */
  labels: string[];
}

/** Steps kept to undo. Each holds a mask, a byte a pixel: 1 MB for a 1024 px photo. */
export const HISTORY = 24;
/** A subject smaller than this share of the photo is a speck, not a subject. */
export const SUBJECT_MIN = 0.015;
/** At most this many subjects can be tapped. */
export const SUBJECTS_MAX = 6;

interface Step {
  mask: Uint8Array;
  keep: boolean[];
  mode: CutMode;
}

/** The colour cut-out's pieces, as subjects: each big one on its own, with a soft edge. */
export function subjectsFromMask(mask: Uint8Array, w: number, h: number): Subject[] {
  return pieces(mask, w, h, Math.ceil(w * h * SUBJECT_MIN))
    .slice(0, SUBJECTS_MAX)
    .map((piece) => {
      const own = new Uint8Array(w * h);
      for (const p of piece.pixels) own[p] = 255;
      return { box: piece.box, mask: soften(own, w, h) };
    });
}

export class CutSession {
  readonly w: number;
  readonly h: number;
  private readonly rgba: Rgba;
  private readonly subjects: Subject[];
  private readonly how: CutHow;
  private readonly labels: string[];
  private steps: Step[];
  private at = 0;

  constructor(rgba: Rgba, w: number, h: number, subjects: Subject[], how: CutHow, labels: string[] = []) {
    this.rgba = rgba;
    this.w = w;
    this.h = h;
    this.subjects = subjects;
    this.how = subjects.length ? how : 'none';
    this.labels = labels;
    const keep = subjects.map(() => true);
    const mode: CutMode = subjects.length ? 'auto' : 'whole';
    this.steps = [{ mask: this.base(mode, keep), keep, mode }];
  }

  private get step(): Step {
    return this.steps[this.at];
  }

  /** What's kept now: a byte a pixel. */
  get mask(): Uint8Array {
    return this.step.mask;
  }

  /** The mask a mode starts from, before any brush or wand. */
  private base(mode: CutMode, keep: boolean[]): Uint8Array {
    const { w, h } = this;
    if (mode === 'whole' || (mode === 'auto' && !this.subjects.length)) return new Uint8Array(w * h).fill(255);
    if (mode === 'auto') {
      const out = new Uint8Array(w * h);
      this.subjects.forEach((s, i) => {
        if (!keep[i]) return;
        for (let p = 0; p < out.length; p++) if (s.mask[p] > out[p]) out[p] = s.mask[p];
      });
      return out;
    }
    // A shape goes round the subjects that are kept, or the middle of the photo.
    const kept = this.subjects.length ? maskBox(this.base('auto', keep), w, h) : null;
    const { cx, cy, side } = shapePlace(w, h, kept);
    return shapeMask(w, h, mode, cx, cy, side);
  }

  private push(step: Step): void {
    this.steps = this.steps.slice(0, this.at + 1);
    this.steps.push(step);
    if (this.steps.length > HISTORY) this.steps.shift();
    this.at = this.steps.length - 1;
  }

  /** Takes a step. False when it changed nothing, so there's nothing to undo. */
  apply(op: CutOp): boolean {
    const { w, h } = this;
    const now = this.step;
    if (op.k === 'subject') {
      const at = this.subjectAt(op.x, op.y);
      if (at < 0) return false;
      // Tapping a subject in another mode goes back to the subjects, with that one kept.
      const keep = now.mode === 'auto' ? now.keep.map((k, i) => (i === at ? !k : k)) : now.keep.map((k, i) => (i === at ? true : k));
      this.push({ mask: this.base('auto', keep), keep, mode: 'auto' });
      return true;
    }
    if (op.k === 'mode') {
      // With no subjects, auto is the whole photo.
      const mode = op.mode === 'auto' && !this.subjects.length ? 'whole' : op.mode;
      // Auto again brings every subject back, and any mode again clears the brush, the lasso and the wand.
      const keep = mode === 'auto' ? this.subjects.map(() => true) : now.keep;
      const mask = this.base(mode, keep);
      if (mode === now.mode && same(keep, now.keep) && same(mask, now.mask)) return false;
      this.push({ mask, keep, mode });
      return true;
    }
    const mask = now.mask.slice();
    if (!this.paint(mask, op)) return false;
    this.push({ mask, keep: now.keep, mode: now.mode });
    return true;
  }

  /** A step on the mask's own pixels. Whether it changed any. */
  private paint(mask: Uint8Array, op: Extract<CutOp, { k: 'brush' | 'lasso' | 'wand' }>): boolean {
    const { w, h } = this;
    if (op.k === 'brush') return brush(mask, w, h, op.pts, op.r, op.restore);
    if (op.k === 'lasso') return lasso(mask, w, h, op.pts, op.how);
    return wand(this.rgba, mask, w, h, op.x, op.y) > 0;
  }

  undo(): boolean {
    if (this.at === 0) return false;
    this.at--;
    return true;
  }

  redo(): boolean {
    if (this.at >= this.steps.length - 1) return false;
    this.at++;
    return true;
  }

  state(): CutState {
    const { w, h } = this;
    const now = this.step;
    return {
      w,
      h,
      subjects: this.subjects.map((s) => s.box),
      keep: now.keep,
      mode: now.mode,
      box: maskBox(now.mask, w, h),
      canUndo: this.at > 0,
      canRedo: this.at < this.steps.length - 1,
      how: this.how,
      labels: this.labels,
    };
  }

  /** The cut-out as RGBA, into `out`. */
  cutout(out: Rgba): void {
    applyMask(this.rgba, this.step.mask, out);
  }

  /** Which subject is at (x, y): the smallest whose mask keeps that pixel, or whose box holds it. */
  subjectAt(x: number, y: number): number {
    const p = pixelAt(x, y, this.w, this.h);
    if (p < 0) return -1;
    const px = p % this.w;
    const py = (p - px) / this.w;
    const smallest = (at: (s: Subject) => boolean): number => {
      let best = -1;
      let least = Infinity;
      this.subjects.forEach((s, i) => {
        const area = s.box.w * s.box.h;
        if (area >= least || !at(s)) return;
        best = i;
        least = area;
      });
      return best;
    };
    const on = smallest((s) => s.mask[p] >= 128);
    return on >= 0 ? on : smallest(({ box: b }) => px >= b.x && py >= b.y && px < b.x + b.w && py < b.y + b.h);
  }
}

/** Whether two lists hold the same values. */
function same<T>(a: ArrayLike<T>, b: ArrayLike<T>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
