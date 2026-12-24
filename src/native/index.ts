import { findNodeHandle } from 'react-native';

import type { StickerEngine } from '../engine.js';
import { stickerSmith } from './module.js';
import { phoneEngine } from './phone.js';

export type { CaptureArgs, Cut, CutHandle, FinishOptions, MadeSticker, ModelState, StickerEngine, StickerErrorCode } from '../engine.js';
export { errorCode, StickerError } from '../engine.js';

/** The engine of the platform the app runs on. */
export const stickerEngine: StickerEngine = phoneEngine(stickerSmith, (view) => findNodeHandle(view as Parameters<typeof findNodeHandle>[0]));

/** Does nothing on a phone, whose bundled pictures are drawn by their views. */
export function resolveArtWith(_: (source: number) => string | null): void {}
