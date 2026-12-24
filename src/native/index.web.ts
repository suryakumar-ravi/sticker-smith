import type { StickerEngine } from '../engine.js';
import { browserEngine } from './browser.js';

export type { CaptureArgs, Cut, CutHandle, FinishOptions, MadeSticker, ModelState, StickerEngine, StickerErrorCode } from '../engine.js';
export { errorCode, StickerError } from '../engine.js';

let urlOf: (source: number) => string | null = () => null;

/** The engine of the platform the app runs on. */
export const stickerEngine: StickerEngine = browserEngine((source) => urlOf(source));

/**
 * How to find the URL of a picture the app bundles with `require`, which is
 * only a number to a browser: `resolveArtWith((n) => Asset.fromModule(n).uri)`
 * with expo-asset, say. Pictures given as `{ uri }` need nothing.
 */
export function resolveArtWith(resolve: (source: number) => string | null): void {
  urlOf = resolve;
}
