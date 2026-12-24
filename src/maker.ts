import { errorCode, pinTint, type Art, type CutHandle, type StickerEngine, type StickerErrorCode } from './engine.js';
import { stickerId } from './id.js';
import { DEFAULT_KIT, padFor, type Kit } from './kit.js';
import { canvasTops, roomFor, type NewLayer } from './layers.js';
import { outlineOf, type StickerLook } from './look.js';
import type { CutOp } from './session.js';
import { bakedLayers, layersOf, reduce, startState, viewOf, wordsOn, type MakerAction, type MakerState } from './state.js';
import { topOnCanvas, topOnSticker, type StickerTop } from './tops.js';

// A sticker being made, with no UI: the editor's state, and the slow parts
// that change it (opening a photo, cutting it, finishing the sticker). The
// React editor draws one of these; another UI can too.

/** The canvas's side in px, and the sticker's within it. */
export interface Stage {
  side: number;
  size: number;
}
export const DEFAULT_STAGE: Stage = { side: 268, size: 232 };

/** A finished sticker, and what's known about it. */
export interface FinishedSticker {
  /** From its bytes: see `stickerId`. */
  id: string;
  /** The WebP, as bytes and as base64. */
  bytes: Uint8Array;
  data: string;
  /** Its bytes' length. */
  size: number;
  w: number;
  h: number;
  /** Linked pictures that go on top wherever it's drawn. */
  tops: StickerTop[];
  /** The recipe under its layers. A photo isn't in it. */
  look: StickerLook;
  /** What the photo shows, and the words, emoji and art on the sticker: to find it by. */
  labels: string[];
  words: string[];
}

/** Something to tell the person: a photo or a sticker that couldn't be made, or no more room. */
export type Notice = { what: 'open' | 'cut' | 'save'; code: StickerErrorCode } | { what: 'full'; kind: 'layer' | 'link' | 'stroke' };

/** A picture that's cut out already, to start from: a sticker made before, say. */
export interface Picture {
  uri: string;
  w: number;
  h: number;
  labels?: readonly string[];
  tops?: readonly StickerTop[];
}

export interface MakerOptions {
  engine: StickerEngine;
  kit?: Kit;
  stage?: Stage;
  art?: readonly Art[];
  /** The recipe or the picture to start from. */
  look?: StickerLook;
  picture?: Picture;
  onNotice?: (notice: Notice) => void;
  /** Waits until what the state says is on the screen, before it's captured. Two frames when it isn't given. */
  settle?: () => Promise<void>;
}

const frame = () => new Promise<void>((done) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => done()) : setTimeout(done, 16)));
const twoFrames = async () => {
  await frame();
  await frame();
};

/** The share of a sticker that free art fills: see `artBox`. */
const FREE = 0.9;

export class StickerMaker {
  readonly kit: Kit;
  readonly stage: Stage;
  readonly art: readonly Art[];
  private readonly engine: StickerEngine;
  private readonly notice: (notice: Notice) => void;
  private readonly settle: () => Promise<void>;
  private now: MakerState;
  /** The sticker as it started, to know whether anything would be lost. */
  private readonly start: MakerState;
  private handle: CutHandle | null = null;
  private closed = false;
  private readonly listeners = new Set<() => void>();

  constructor({ engine, kit = DEFAULT_KIT, stage = DEFAULT_STAGE, art = [], look, picture, onNotice = () => {}, settle = twoFrames }: MakerOptions) {
    this.engine = engine;
    this.kit = kit;
    this.stage = stage;
    this.art = art;
    this.notice = onNotice;
    this.settle = settle;
    this.now = startState(kit, look);
    if (picture) {
      const { uri, w, h, labels, tops = [] } = picture;
      const box = (FREE * stage.size) / stage.side;
      this.now = reduce(this.now, { type: 'picture', photo: { cut: uri, photo: uri, w, h, box: null }, labels, layers: layersOf(tops, (t) => topOnCanvas(t, box)) }, kit);
    }
    this.start = this.now;
  }

  // Arrow functions, so a UI can pass them round as they are.

  readonly getState = (): MakerState => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly dispatch = (action: MakerAction): void => {
    const before = this.now;
    if (action.type === 'penDown' && before.strokes.length >= this.kit.strokesMax) this.notice({ what: 'full', kind: 'stroke' });
    this.now = reduce(before, action, this.kit);
    // Art or words in the photo's place: its steps aren't needed any more.
    if (before.cut && !this.now.cut) this.letGo();
    if (this.now !== before) this.listeners.forEach((l) => l());
  };

  readonly artOf = (id: string): Art | undefined => this.art.find((a) => a.id === id);

  /** Whether the sticker has changed since it started, so that leaving would lose something. */
  isDirty(): boolean {
    const { start, now } = this;
    return viewOf(now).any && (now.look !== start.look || now.photo !== start.photo || now.layers !== start.layers || now.strokes !== start.strokes);
  }

  /** Opens a photo and cuts it out. Whether it did. */
  async openPhoto(uri: string): Promise<boolean> {
    if (this.now.busy || this.closed) return false;
    if (!this.engine.available()) {
      this.notice({ what: 'open', code: 'unavailable' });
      return false;
    }
    this.dispatch({ type: 'opening', uri });
    try {
      const opened = await this.engine.open(uri, this.kit.workingSide);
      if (this.closed) {
        opened.close();
        return false;
      }
      this.letGo();
      this.handle = opened;
      this.dispatch({ type: 'opened', cut: opened.first });
      return true;
    } catch (err) {
      this.fail('open', err);
      return false;
    }
  }

  /** A step of the photo's cut, its undo or its redo. Whether it changed anything. */
  async cut(op: CutOp | 'undo' | 'redo'): Promise<boolean> {
    const { handle } = this;
    if (!handle || this.now.busy) return false;
    this.dispatch({ type: 'cutting' });
    try {
      const cut = await (op === 'undo' ? handle.undo() : op === 'redo' ? handle.redo() : handle.apply(op));
      if (this.closed || handle !== this.handle) return false;
      this.dispatch({ type: 'cut', cut });
      return cut !== null;
    } catch (err) {
      this.fail('cut', err);
      return false;
    }
  }

  /** Puts a layer on top, when there's room for one. */
  add(layer: NewLayer): boolean {
    if (!roomFor(this.now.layers, layer.kind, this.kit)) {
      this.notice({ what: 'full', kind: layer.kind === 'link' ? 'link' : 'layer' });
      return false;
    }
    this.dispatch({ type: 'add', layer });
    return true;
  }

  /** The finished sticker, or null when there's nothing to finish or it failed. `view` is the canvas's, on a phone, or a function that gives it. */
  async finish(view?: unknown): Promise<FinishedSticker | null> {
    const { kit, stage, artOf } = this;
    const doc = this.now;
    const { canSave, base } = viewOf(doc);
    if (!canSave || this.closed) return null;
    const { look, photo, layers, strokes } = doc;
    const linked = canvasTops(layers);
    const pins = linked.length ? pinTint() : null;
    this.dispatch({ type: 'saving', pins });
    try {
      await this.settle();
      const shot = await this.engine.capture({ view: typeof view === 'function' ? view() : view, ...stage, look, photo, base, layers: bakedLayers(layers), strokes, pins, kit, artOf });
      const radius = kit.outlineRadii[outlineOf(look)];
      const pad = padFor(radius, kit);
      const made = await this.engine.finish(shot, { side: kit.side, pad, outline: radius ? { colour: kit.outline, radius } : null, maxBytes: kit.maxBytes });
      return {
        ...made,
        id: stickerId(made.bytes),
        size: made.bytes.length,
        tops: linked.map((t) => topOnSticker(t, kit.side, pad)),
        look,
        labels: [...doc.labels],
        words: wordsOn(doc, (id) => artOf(id)?.label),
      };
    } catch (err) {
      this.fail('save', err);
      return null;
    } finally {
      this.dispatch({ type: 'idle' });
    }
  }

  /** Starts it, or starts it again after a `close`. A new one is started already. */
  open(): void {
    this.closed = false;
  }

  /** Lets go of the photo and its steps. Whatever was still running is dropped. */
  close(): void {
    this.closed = true;
    this.letGo();
  }

  private letGo(): void {
    this.handle?.close();
    this.handle = null;
  }

  private fail(what: 'open' | 'cut' | 'save', err: unknown): void {
    if (this.closed) return;
    this.dispatch({ type: 'idle' });
    this.notice({ what, code: errorCode(err) });
  }
}
