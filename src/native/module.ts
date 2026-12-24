import { requireOptionalNativeModule } from 'expo';

import type { ModelState } from '../engine.js';
import type { CutOp, CutState } from '../session.js';

// The Android module (android/…/StickerSmithModule.kt): the cut-out model and
// the image labels of Google Play services, src/pixels.ts and src/session.ts
// in Kotlin on whole photos, and the drawing and finishing of a sticker.
// Null on iOS, in Expo Go, and in a build from before the package was added.

/** A cut being made: what CutSession.state() says, and files to show. */
export interface NativeCut extends CutState {
  session: string;
  /** The photo as it's being cut, at its working size: file://. */
  photo: string;
  /** The cut-out, a PNG with transparency: file://, a new name each step so images don't show an old one. */
  cut: string;
}

export interface NativeModule {
  /** Asks Google Play services for the models, if they aren't on the phone yet. */
  prepare(): Promise<ModelState>;
  /** Opens a photo (file:// or content://), made at most `maxSide` px and turned upright, and finds its subjects. */
  open(uri: string, maxSide: number): Promise<NativeCut>;
  /** A step: null when it changed nothing. */
  apply(session: string, op: CutOp): Promise<NativeCut | null>;
  undo(session: string): Promise<NativeCut | null>;
  redo(session: string): Promise<NativeCut | null>;
  close(session: string): void;
  /** A view, by its tag, as a transparent PNG at the screen's own pixels: file://. `finish` deletes it. */
  capture(tag: number): Promise<string>;
  /**
   * The sticker from a capture: trimmed to what shows, fitted to a `side`
   * square less `pad` each side, outlined, and made WebP at most `maxBytes`,
   * as base64. Rejects with `empty` when nothing shows, and `too-big` when it
   * can't be made small enough.
   */
  finish(uri: string, side: number, pad: number, outline: { colour: string; radius: number } | null, maxBytes: number): Promise<{ data: string; w: number; h: number }>;
}

export const stickerSmith = requireOptionalNativeModule<NativeModule>('StickerSmith');
