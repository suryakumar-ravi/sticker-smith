import type { Layer, Stroke } from './layers.js';
import type { Kit } from './kit.js';
import type { Photo, StickerLook } from './look.js';
import type { CutOp, CutState } from './session.js';

// What a sticker maker asks of its engine: `sticker-smith/native` has one for
// phones and one for browsers, and an app or a test can bring its own.

/** A cut as an editor shows it: its state, and images to show. */
export interface Cut extends CutState {
  /** The photo's URI, at its working size. */
  photo: string;
  /** The cut-out's URI, transparent where it's cut away. A new one each step. */
  cut: string;
}

/** A photo being cut out. Steps that change nothing give null. */
export interface CutHandle {
  readonly first: Cut;
  apply(op: CutOp): Promise<Cut | null>;
  undo(): Promise<Cut | null>;
  redo(): Promise<Cut | null>;
  /** Lets go of the photo, its steps and its files. */
  close(): void;
}

/** Whether the cut-out model is there. `downloading`: it's being fetched, and photos are cut by colour until then. */
export type ModelState = 'ready' | 'downloading' | 'unavailable';

/** How a drawn sticker is finished. */
export interface FinishOptions {
  /** The finished square's side, in pixels. */
  side: number;
  /** The room left each side, in pixels, outline and all. */
  pad: number;
  outline: { colour: string; radius: number } | null;
  /** WebP quality steps down until the file is this small. */
  maxBytes: number;
}

/** A finished sticker: a WebP's bytes, also as base64. */
export interface MadeSticker {
  bytes: Uint8Array;
  data: string;
  w: number;
  h: number;
}

/** Where a bundled picture is: what `require` gives, or a URI. */
export type ArtSource = number | { uri: string };

/** Art an app brings, to start from or to put on top. */
export interface Art {
  /** Kept in recipes, so it never changes. */
  id: string;
  /** What it's called, for screen readers and for finding the sticker by. */
  label: string;
  source: ArtSource;
}

/** The sticker to draw as one picture, with no outline or shadow. */
export interface CaptureArgs {
  /** On a phone, the view that holds the sticker and nothing round it. A browser draws it again from the rest. */
  view: unknown;
  /** The canvas's side, in px, and the sticker's within it. */
  side: number;
  size: number;
  look: StickerLook;
  photo: Photo | null;
  /** Whether the sticker itself shows under its layers: art, a photo or words. */
  base: boolean;
  /** Layers baked in, bottom first: never links. */
  layers: readonly Layer[];
  strokes: readonly Stroke[];
  /** The pins' colour, when links go on top: see `pinTint`. */
  pins: string | null;
  kit: Kit;
  artOf: (id: string) => Art | undefined;
}

export interface StickerEngine {
  /** Whether stickers can be made here: false on a build without the native module. */
  available(): boolean;
  /** Asks for the cut-out model early, so it's there by the time a photo is picked. */
  prepare(): Promise<ModelState>;
  /** Opens a photo at most `maxSide` pixels on its longest side, and finds its subjects. */
  open(uri: string, maxSide: number): Promise<CutHandle>;
  /** The sticker as a transparent PNG's URI. */
  capture(args: CaptureArgs): Promise<string>;
  /** That picture trimmed to what shows, fitted to its square, outlined, and made WebP. */
  finish(capture: string, options: FinishOptions): Promise<MadeSticker>;
}

/** Why an engine couldn't do something. */
export type StickerErrorCode =
  /** Nothing shows on the sticker. */
  | 'empty'
  /** It can't be made small enough. */
  | 'too-big'
  /** The photo can't be found, or isn't one. */
  | 'no-file'
  | 'bad-image'
  /** The photo is too big for this phone's memory. */
  | 'memory'
  /** There's no engine here. */
  | 'unavailable'
  | 'failed';

const CODES: readonly string[] = ['empty', 'too-big', 'no-file', 'bad-image', 'memory', 'unavailable'];

export class StickerError extends Error {
  readonly code: StickerErrorCode;
  constructor(code: StickerErrorCode, message: string = code) {
    super(message);
    this.name = 'StickerError';
    this.code = code;
  }
}

/** An error's code, whichever engine it came from; `failed` for any other. */
export function errorCode(err: unknown): StickerErrorCode {
  const code = typeof err === 'object' && err !== null && 'code' in err ? err.code : null;
  return typeof code === 'string' && CODES.includes(code) ? (code as StickerErrorCode) : 'failed';
}

/**
 * The colour of the four specks that pin a sticker's edges while it's drawn,
 * when links go on top: the trim then finds the whole canvas, so the links
 * keep their places. Nearly clear, and its shade is random, so two stickers
 * with the same picture and other links get ids of their own.
 */
export const pinTint = (): string => `rgba(${shade()},${shade()},${shade()},0.07)`;
const shade = () => Math.floor(Math.random() * 256);
