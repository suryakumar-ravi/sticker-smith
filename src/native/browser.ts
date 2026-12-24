import { toBase64 } from '../base64.js';
import { hexColour } from '../colour.js';
import { StickerError, type Cut, type StickerEngine } from '../engine.js';
import { alphaBox, colourCut, fitBox, outline as drawOutline } from '../pixels.js';
import { CutSession, subjectsFromMask } from '../session.js';
import { drawSticker } from './draw.js';

// The browser's engine: the pixel work on a canvas. There's no cut-out model
// here, so subjects are found by colour, and there are no labels.

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new StickerError('bad-image', 'Couldn’t read the image'));
    img.src = src;
  });
}

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new StickerError('unavailable', 'No canvas');
  return { canvas, ctx };
}

const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new StickerError('failed', 'Couldn’t encode'))), type, quality));

/** WebP qualities to try, best first, until it's small enough. */
const QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
/** An old cut-out's URL stays this long, so it doesn't flash before the next one shows. */
const LINGER_MS = 2000;
/** Stickers are drawn this many pixels across before they're finished. */
const DRAWN = 1024;

/** The browser's engine; `urlOf` gives a bundled picture's URL. */
export function browserEngine(urlOf: (source: number) => string | null): StickerEngine {
  return {
    available: () => typeof document !== 'undefined',
    prepare: async () => 'ready',

    open: async (uri, maxSide) => {
      const img = await loadImage(uri);
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const { canvas, ctx } = canvasOf(w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const session = new CutSession(rgba, w, h, subjectsFromMask(colourCut(rgba, w, h), w, h), 'colour');
      const photo = URL.createObjectURL(await blobOf(canvas, 'image/png'));
      const out = ctx.createImageData(w, h);
      let shown: string | null = null;
      let closed = false;
      const render = async (): Promise<Cut> => {
        session.cutout(out.data);
        ctx.putImageData(out, 0, 0);
        // The state goes with the picture taken here, whatever steps come while it's encoded.
        const state = session.state();
        const next = URL.createObjectURL(await blobOf(canvas, 'image/png'));
        if (closed) {
          URL.revokeObjectURL(next);
          return { ...state, photo, cut: next };
        }
        const old = shown;
        shown = next;
        if (old) setTimeout(() => URL.revokeObjectURL(old), LINGER_MS);
        return { ...state, photo, cut: next };
      };
      const first = await render();
      // One step at a time, in the order asked.
      let last: Promise<unknown> = Promise.resolve();
      const step = (run: () => boolean): Promise<Cut | null> => {
        const next = last.then(() => (!closed && run() ? render() : null));
        last = next.catch(() => {});
        return next;
      };
      return {
        first,
        apply: (op) => step(() => session.apply(op)),
        undo: () => step(() => session.undo()),
        redo: () => step(() => session.redo()),
        close: () => {
          closed = true;
          URL.revokeObjectURL(photo);
          if (shown) URL.revokeObjectURL(shown);
        },
      };
    },

    capture: async (args) => {
      const { canvas, ctx } = canvasOf(DRAWN, DRAWN);
      await document.fonts?.ready;
      await drawSticker(ctx, DRAWN, args, (source) => {
        const url = typeof source === 'number' ? urlOf(source) : source.uri;
        if (!url) throw new StickerError('no-file', 'No URL for that picture: see resolveArtWith');
        return loadImage(url);
      });
      return canvas.toDataURL('image/png');
    },

    finish: async (capture, { side, pad, outline, maxBytes }) => {
      const img = await loadImage(capture);
      const src = canvasOf(img.naturalWidth, img.naturalHeight);
      src.ctx.drawImage(img, 0, 0);
      const box = alphaBox(src.ctx.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data, img.naturalWidth, img.naturalHeight);
      if (!box) throw new StickerError('empty', 'Nothing shows on the sticker');
      const to = fitBox(box, side, pad);
      const { canvas, ctx } = canvasOf(side, side);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src.canvas, box.x, box.y, box.w, box.h, to.x, to.y, to.w, to.h);
      if (outline) {
        const pixels = ctx.getImageData(0, 0, side, side);
        drawOutline(pixels.data, side, side, outline.radius, hexColour(outline.colour) ?? [255, 255, 255]);
        ctx.putImageData(pixels, 0, 0);
      }
      for (const q of QUALITIES) {
        const blob = await blobOf(canvas, 'image/webp', q);
        if (blob.type !== 'image/webp') throw new StickerError('unavailable', 'This browser can’t make WebP');
        if (blob.size > maxBytes) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return { bytes, data: toBase64(bytes), w: side, h: side };
      }
      throw new StickerError('too-big', 'The sticker can’t be made small enough');
    },
  };
}
