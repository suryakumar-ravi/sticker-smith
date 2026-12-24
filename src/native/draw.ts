import { fade } from '../colour.js';
import type { ArtSource, CaptureArgs } from '../engine.js';
import type { Kit } from '../kit.js';
import { strokePath, type Layer } from '../layers.js';
import {
  artBox, artPlace, BADGE_MAX, badgeOf, badgeSize, captionEdge, captionOf, captionSize, cornersOf, cornersPath, edgeOf, EMOJI_FILL, fitKept, inkOf,
  lineHeightOf, shapeOf, TEXT_EDGE, unit, type LookFont, type Photo, type StickerLook,
} from '../look.js';

// The browser can't photograph a view, so a sticker is drawn again from its
// recipe, as LookSticker lays it out, with no outline or shadow: the art
// (free, or framed in its shape), then the caption with its edge, or the
// words on their badge, tilted; then its layers, the pen's lines, and the
// pins when links go on top.

type Ctx = CanvasRenderingContext2D;
type Load = (source: ArtSource) => Promise<HTMLImageElement>;
type Around = Pick<CaptureArgs, 'kit' | 'artOf'>;

/** What a browser writes React Native's text in when no family is said. */
const SYSTEM = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** The font for the canvas, `fs` px, with `tracking` px between words' characters. */
function setFont(ctx: Ctx, f: LookFont | undefined, fs: number, tracking: number, kit: Kit): void {
  const hand = f === 'hand';
  const { family, weight = '400', italic } = kit.fonts[hand ? 'hand' : 'bold'];
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${fs}px ${family ? `"${family}"` : SYSTEM}`;
  ctx.letterSpacing = `${hand ? 0 : tracking * fs}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

/** Words wrapped to `width`, as lines break between words. */
export function wrap(measure: (text: string) => number, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Words with an edge round them, `w` px wide, and a soft shadow, their middle at (x, y). */
function edged(ctx: Ctx, text: string, x: number, y: number, w: number, ink: string, kit: Kit): void {
  ctx.lineJoin = 'round';
  ctx.fillStyle = fade(kit.dark, 0.3);
  ctx.fillText(text, x + w * 1.3, y + w * 1.1);
  ctx.lineWidth = w * 2;
  ctx.strokeStyle = edgeOf(ink, kit);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = ink;
  ctx.fillText(text, x, y);
}

/** Draws an image to fill (`cover`) or fit in a rect, in its middle. */
function drawFitted(ctx: Ctx, img: HTMLImageElement, rect: { x: number; y: number; w: number; h: number }, cover: boolean): void {
  const f = (cover ? Math.max : Math.min)(rect.w / img.naturalWidth, rect.h / img.naturalHeight);
  const w = img.naturalWidth * f;
  const h = img.naturalHeight * f;
  ctx.drawImage(img, rect.x + (rect.w - w) / 2, rect.y + (rect.h - h) / 2, w, h);
}

/** The whole sticker on a canvas `px` pixels across. */
export async function drawSticker(ctx: Ctx, px: number, args: CaptureArgs, load: Load): Promise<void> {
  const { side, size, look, photo, base, layers, strokes, pins } = args;
  ctx.save();
  ctx.scale(px / side, px / side);
  if (base) {
    ctx.save();
    ctx.translate(side / 2, side / 2);
    await drawLook(ctx, size, look, photo, args, load);
    ctx.restore();
  }
  for (const l of layers) await drawLayer(ctx, l, side, args, load);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    ctx.strokeStyle = s.c;
    ctx.lineWidth = s.w * side;
    ctx.stroke(new Path2D(strokePath(s.pts, side)));
  }
  ctx.restore();
  if (pins) {
    // A speck in the middle of each edge, so the trim keeps the whole canvas.
    ctx.fillStyle = pins;
    for (const [x, y] of [[px / 2, 0], [px / 2, px - 1], [0, px / 2], [px - 1, px / 2]]) ctx.fillRect(x, y, 1, 1);
  }
}

/** A recipe, `S` px across, its middle where the canvas's origin is. */
async function drawLook(ctx: Ctx, S: number, look: StickerLook, photo: Photo | null, around: Around, load: Load): Promise<void> {
  const { kit, artOf } = around;
  const k = unit(S);
  ctx.rotate(((look.r ?? 0) * Math.PI) / 180);
  ctx.translate(-S / 2, -S / 2);
  const art = photo || !look.art ? undefined : artOf(look.art);
  const sh = shapeOf(look);
  const cap = captionOf(look);
  if (!photo && !art) return drawBadge(ctx, S, look, cap || 'Aa', kit);

  const box = artBox(look, S);
  const p = artPlace(look);
  const rect = { x: box.left + p.left * box.side, y: box.top + p.top * box.side, w: p.side * box.side, h: p.side * box.side };
  if (sh === 'free') {
    if (photo) {
      const img = await load({ uri: photo.cut });
      const f = fitKept(photo, rect.w);
      ctx.drawImage(img, rect.x + f.left, rect.y + f.top, f.width, f.height);
    } else if (art) drawFitted(ctx, await load(art.source), rect, false);
  } else {
    const img = await load(photo ? { uri: photo.photo } : art!.source);
    ctx.save();
    ctx.translate(box.left, box.top);
    const frame = new Path2D(cornersPath(box.side, box.side, cornersOf(sh, box.side, box.side, S, false)));
    ctx.clip(frame);
    ctx.fillStyle = kit.paper;
    ctx.fill(frame);
    ctx.translate(-box.left, -box.top);
    drawFitted(ctx, img, rect, true);
    ctx.restore();
  }
  if (!cap) return;
  const fs = captionSize(cap, S);
  setFont(ctx, look.f, fs, -0.01, kit);
  const lh = fs * lineHeightOf(look.f);
  const lines = wrap((t) => ctx.measureText(t).width, cap, S - 12 * k);
  const top = look.cp === 'top' ? S * 0.03 : S - S * 0.03 - lines.length * lh;
  lines.forEach((line, i) => edged(ctx, line, S / 2, top + lh * (i + 0.5), captionEdge(S), inkOf(look, kit), kit));
}

/** Words alone, on their badge. */
function drawBadge(ctx: Ctx, S: number, look: StickerLook, text: string, kit: Kit): void {
  const k = unit(S);
  const sh = shapeOf(look);
  const fs = badgeSize(text, S);
  setFont(ctx, look.f, fs, -0.015, kit);
  const lh = fs * lineHeightOf(look.f);
  const circle = sh === 'circle';
  const lines = wrap((t) => ctx.measureText(t).width, text, circle ? 104 * k : (BADGE_MAX - 36) * k);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const w = circle ? 128 * k : Math.min(BADGE_MAX * k, Math.max(64 * k, textW + 36 * k));
  const h = circle ? 128 * k : lines.length * lh + 26 * k;
  const x = (S - w) / 2;
  const y = (S - h) / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = badgeOf(look, kit);
  ctx.fill(new Path2D(cornersPath(w, h, cornersOf(sh, w, h, S, true))));
  ctx.restore();
  ctx.fillStyle = inkOf(look, kit);
  const top = circle ? S / 2 - (lines.length * lh) / 2 : y + 12 * k;
  lines.forEach((line, i) => ctx.fillText(line, S / 2, top + lh * (i + 0.5)));
}

/** One layer, where it is on a canvas `side` px across, turned. */
export async function drawLayer(ctx: Ctx, l: Layer, side: number, around: Around, load: Load): Promise<void> {
  const box = l.s * side;
  const square = { x: -box / 2, y: -box / 2, w: box, h: box };
  ctx.save();
  ctx.translate(l.x * side, l.y * side);
  ctx.rotate((l.r * Math.PI) / 180);
  if (l.kind === 'pic') drawFitted(ctx, await load({ uri: l.uri }), square, false);
  else if (l.kind === 'art') {
    const art = around.artOf(l.art);
    if (art) drawFitted(ctx, await load(art.source), square, false);
  } else if (l.kind === 'look') await drawLook(ctx, box, l.look, null, around, load);
  else if (l.kind === 'emoji') {
    ctx.font = `${box * EMOJI_FILL}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.e, 0, 0);
  } else if (l.kind === 'text') {
    setFont(ctx, l.f, box, -0.01, around.kit);
    edged(ctx, l.text, 0, 0, box * TEXT_EDGE, l.cc, around.kit);
  }
  ctx.restore();
}
