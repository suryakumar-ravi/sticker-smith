import { fromBase64 } from '../base64.js';
import { StickerError, type Cut, type StickerEngine } from '../engine.js';
import type { NativeCut, NativeModule } from './module.js';

/** The phone's engine, over the native module; `tagOf` finds a view's native tag. */
export function phoneEngine(native: NativeModule | null, tagOf: (view: unknown) => number | null): StickerEngine {
  const module = (): NativeModule => {
    if (!native) throw new StickerError('unavailable', 'This build has no sticker engine');
    return native;
  };
  const cutOf = ({ session: _, ...cut }: NativeCut): Cut => cut;
  return {
    available: () => native !== null,
    prepare: async () => (native ? native.prepare().catch(() => 'unavailable' as const) : 'unavailable'),
    open: async (uri, maxSide) => {
      const m = module();
      const opened = await m.open(uri, maxSide);
      const { session } = opened;
      const step = async (run: Promise<NativeCut | null>) => {
        const next = await run;
        return next && cutOf(next);
      };
      return {
        first: cutOf(opened),
        apply: (op) => step(m.apply(session, op)),
        undo: () => step(m.undo(session)),
        redo: () => step(m.redo(session)),
        close: () => m.close(session),
      };
    },
    capture: async ({ view }) => {
      const m = module();
      const tag = tagOf(view);
      if (tag === null) throw new StickerError('failed', 'The sticker isn’t on the screen');
      return m.capture(tag);
    },
    finish: async (capture, { side, pad, outline, maxBytes }) => {
      const { data, w, h } = await module().finish(capture, side, pad, outline, maxBytes);
      return { bytes: fromBase64(data), data, w, h };
    },
  };
}
