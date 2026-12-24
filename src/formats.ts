// What a sticker file is, known by its first bytes rather than its name: a
// picture (WebP, PNG, JPEG, GIF), and whether it moves. A moving sticker is
// an animated WebP, a looping GIF, a Lottie animation gzipped (.tgs) or a
// video (WebM, MP4). Each one's size is read from its header.

export type ImageType = 'webp' | 'png' | 'jpeg' | 'gif';

/** A moving sticker's format. A still sticker is a WebP made here and has none. */
export type StickerFormat = 'webp' | 'gif' | 'tgs' | 'webm' | 'mp4';
export const STICKER_FORMATS: readonly StickerFormat[] = ['webp', 'gif', 'tgs', 'webm', 'mp4'];
export const isStickerFormat = (v: unknown): v is StickerFormat => STICKER_FORMATS.some((f) => f === v);

/** A file's ending, for a moving sticker by its format and a still one (no format) as WebP. */
export const formatExt = (fmt: StickerFormat | null | undefined): string => fmt ?? 'webp';
/** What a browser is told a sticker's bytes are. */
export function formatMime(fmt: StickerFormat | null | undefined): string {
  if (fmt === 'tgs') return 'application/x-tgsticker';
  if (fmt === 'webm' || fmt === 'mp4') return `video/${fmt}`;
  return `image/${fmt ?? 'webp'}`;
}
/** A format a picture can't draw: Lottie and video, played by players of their own. */
export const isPlayed = (fmt: StickerFormat | null | undefined): fmt is 'tgs' | 'webm' | 'mp4' => fmt === 'tgs' || fmt === 'webm' || fmt === 'mp4';

/** How a sticker moves: its format and its size, from its header. */
export interface Motion {
  fmt: StickerFormat;
  w: number;
  h: number;
}

/** A .tgs's Lottie JSON, at most, once inflated. */
export const LOTTIE_MAX = 3_000_000;
/**
 * Inflates gzipped bytes to text (UTF-8), stopping at `max` bytes, so a small
 * file can't inflate to fill the memory. Null when it's broken or too big.
 * Pass one to read .tgs files; without it they're not known.
 */
export type Gunzip = (bytes: Uint8Array, max: number) => string | null;

const at = (b: Uint8Array, i: number, s: string): boolean => b.length >= i + s.length && [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
const ascii = (b: Uint8Array, from: number, to: number): string => String.fromCharCode(...b.subarray(from, Math.min(to, from + 64)));
const be32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const le24 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

export function imageType(b: Uint8Array): ImageType | null {
  if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) return 'webp';
  if (b[0] === 0x89 && at(b, 1, 'PNG')) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (at(b, 0, 'GIF8')) return 'gif';
  return null;
}

/** A picture's size from its header; null for a JPEG, or one too short to say. */
export function imageSize(b: Uint8Array, type: ImageType): { w: number; h: number } | null {
  if (type === 'png') return b.length >= 24 ? { w: be32(b, 16), h: be32(b, 20) } : null;
  if (type === 'gif') return b.length >= 10 ? { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) } : null;
  if (type !== 'webp') return null;
  if (at(b, 12, 'VP8X') && b.length >= 30) return { w: 1 + le24(b, 24), h: 1 + le24(b, 27) };
  if (at(b, 12, 'VP8 ') && b.length >= 30) return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff };
  if (at(b, 12, 'VP8L') && b.length >= 25 && b[20] === 0x2f) {
    return { w: 1 + (((b[22] & 0x3f) << 8) | b[21]), h: 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)) };
  }
  return null;
}

/** Skips a GIF's sub-blocks from `i`, to just past their zero-length end. */
function skipBlocks(b: Uint8Array, i: number): number {
  while (i < b.length) {
    const n = b[i++];
    if (n === 0) break;
    i += n;
  }
  return i;
}

/** How many frames a GIF has, counting no further than `upTo`. */
export function gifFrames(b: Uint8Array, upTo = 2): number {
  if (b.length < 13) return 0;
  let i = 13;
  if (b[10] & 0x80) i += 3 << ((b[10] & 7) + 1);
  let frames = 0;
  while (i < b.length && frames < upTo) {
    const block = b[i];
    if (block === 0x21) {
      i = skipBlocks(b, i + 2);
    } else if (block === 0x2c) {
      frames++;
      if (i + 10 > b.length) break;
      const local = b[i + 9];
      i += 10;
      if (local & 0x80) i += 3 << ((local & 7) + 1);
      i = skipBlocks(b, i + 1);
    } else {
      break;
    }
  }
  return frames;
}

/** Whether a picture moves: an animated WebP, or a GIF that loops or has more than one frame. */
export function isAnimated(b: Uint8Array, type: ImageType): boolean {
  if (type === 'webp') return at(b, 12, 'VP8X') && (b[20] & 0x02) !== 0;
  if (type !== 'gif') return false;
  const end = Math.min(b.length, 4096);
  for (let i = 0; i < end; i++) if (b[i] === 0x4e && at(b, i, 'NETSCAPE2.0')) return true;
  return gifFrames(b) > 1;
}

// ── Lottie (.tgs) ─────────────────────────────────────────────────────────

/** Gzip's first bytes, with deflate. */
const isGzip = (b: Uint8Array): boolean => b[0] === 0x1f && b[1] === 0x8b && b[2] === 0x08;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A Lottie animation's JSON, as players take it, checked for what every one has. */
export type LottieJson = Record<string, unknown> & { w: number; h: number; fr: number; ip: number; op: number; layers: unknown[] };

export function isLottie(v: unknown): v is LottieJson {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return isNum(o.w) && isNum(o.h) && o.w > 0 && o.h > 0 && isNum(o.fr) && o.fr > 0 && isNum(o.ip) && isNum(o.op) && o.op > o.ip && Array.isArray(o.layers);
}

/** A .tgs's animation: inflated, parsed and checked. Null when it isn't one. */
export function lottieOf(b: Uint8Array, gunzip: Gunzip): LottieJson | null {
  if (!isGzip(b)) return null;
  try {
    const json = gunzip(b, LOTTIE_MAX);
    if (!json) return null;
    const v: unknown = JSON.parse(json);
    return isLottie(v) ? v : null;
  } catch {
    return null;
  }
}

// ── video (WebM, MP4) ─────────────────────────────────────────────────────

interface Element {
  id: number;
  start: number;
  end: number;
}

/** An EBML variable-length number at `i`: its value (the marker kept for an id), its length, and whether it's "unknown". */
function vint(b: Uint8Array, i: number, keepMarker: boolean): { v: number; n: number; unknown: boolean } | null {
  const first = b[i];
  if (first === undefined || first === 0) return null;
  let n = 1;
  while (n <= 8 && !(first & (0x80 >> (n - 1)))) n++;
  if (n > 8 || i + n > b.length) return null;
  let v = keepMarker ? first : first & (0xff >> n);
  let ones = v === 0xff >> n;
  for (let k = 1; k < n; k++) {
    v = v * 256 + b[i + k];
    ones = ones && b[i + k] === 0xff;
  }
  return { v, n, unknown: !keepMarker && ones };
}

/** The EBML elements from `start` to `end`, one level deep. An element of unknown size runs to `end`. */
function children(b: Uint8Array, start: number, end: number): Element[] {
  const out: Element[] = [];
  let i = start;
  while (i < end && out.length < 512) {
    const id = vint(b, i, true);
    if (!id || id.n > 4) break;
    const size = vint(b, i + id.n, false);
    if (!size) break;
    const s = i + id.n + size.n;
    const e = size.unknown ? end : Math.min(end, s + size.v);
    out.push({ id: id.v, start: s, end: e });
    i = e;
  }
  return out;
}

const uint = (b: Uint8Array, el: Element): number => {
  let v = 0;
  for (let i = el.start; i < el.end && i < el.start + 6; i++) v = v * 256 + b[i];
  return v;
};
const child = (b: Uint8Array, el: Element, id: number) => children(b, el.start, el.end).find((c) => c.id === id);

/** A WebM's picture size, from its first video track; null when it isn't a WebM. */
export function webmSize(b: Uint8Array): { w: number; h: number } | null {
  const top = children(b, 0, b.length);
  const head = top[0]?.id === 0x1a45dfa3 ? top[0] : undefined;
  const doc = head && child(b, head, 0x4282);
  if (!doc || ascii(b, doc.start, doc.end).replace(/\0+$/, '') !== 'webm') return null;
  const segment = top.find((e) => e.id === 0x18538067);
  const tracks = segment && child(b, segment, 0x1654ae6b);
  if (!tracks) return null;
  for (const entry of children(b, tracks.start, tracks.end)) {
    if (entry.id !== 0xae) continue;
    const video = child(b, entry, 0xe0);
    const w = video && child(b, video, 0xb0);
    const h = video && child(b, video, 0xba);
    if (w && h) return { w: uint(b, w), h: uint(b, h) };
  }
  return null;
}

/** MP4 boxes from `start` to `end`, one level deep. */
function boxes(b: Uint8Array, start: number, end: number): { type: string; start: number; end: number }[] {
  const out: { type: string; start: number; end: number }[] = [];
  let i = start;
  while (i + 8 <= end && out.length < 512) {
    let size = be32(b, i);
    let head = 8;
    if (size === 1) {
      if (i + 16 > end) break;
      size = be32(b, i + 8) * 2 ** 32 + be32(b, i + 12);
      head = 16;
    } else if (size === 0) {
      size = end - i;
    }
    if (size < head) break;
    out.push({ type: ascii(b, i + 4, i + 8), start: i + head, end: Math.min(end, i + size) });
    i += size;
  }
  return out;
}

/** HEIF and AVIF pictures are boxes in an ftyp too. They're pictures, not video. */
const PICTURE_BRANDS = new Set(['avif', 'avis', 'heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);

/** An MP4's picture size, from its first track that has one; null when it isn't an MP4 with video. */
export function mp4Size(b: Uint8Array): { w: number; h: number } | null {
  if (!at(b, 4, 'ftyp') || PICTURE_BRANDS.has(ascii(b, 8, 12))) return null;
  const moov = boxes(b, 0, b.length).find((x) => x.type === 'moov');
  if (!moov) return null;
  for (const trak of boxes(b, moov.start, moov.end)) {
    if (trak.type !== 'trak') continue;
    const tkhd = boxes(b, trak.start, trak.end).find((x) => x.type === 'tkhd');
    // A track's width and height end its header, each 16.16 fixed point.
    if (!tkhd || tkhd.end - tkhd.start < 84) continue;
    const w = be32(b, tkhd.end - 8) >>> 16;
    const h = be32(b, tkhd.end - 4) >>> 16;
    if (w && h) return { w, h };
  }
  return null;
}

/**
 * How a sticker file moves, from its bytes: an animated WebP or GIF, a
 * .tgs (given a `gunzip`), a WebM or an MP4, with its size. Null for a still
 * picture, or anything else.
 */
export function motionOf(b: Uint8Array, gunzip?: Gunzip): Motion | null {
  const type = imageType(b);
  if (type === 'webp' || type === 'gif') {
    const size = isAnimated(b, type) ? imageSize(b, type) : null;
    return size ? { fmt: type, ...size } : null;
  }
  if (type) return null;
  if (isGzip(b)) {
    const lottie = gunzip ? lottieOf(b, gunzip) : null;
    return lottie ? { fmt: 'tgs', w: Math.round(lottie.w), h: Math.round(lottie.h) } : null;
  }
  const webm = b[0] === 0x1a && b[1] === 0x45 ? webmSize(b) : null;
  if (webm) return { fmt: 'webm', ...webm };
  const mp4 = mp4Size(b);
  return mp4 ? { fmt: 'mp4', ...mp4 } : null;
}

/** Why a moving sticker of `size` bytes can't be kept as it is: too many bytes, or a side too big. Null when it can. */
export function motionProblem(m: Motion, size: number, most: { bytes: number; side: number }): 'bytes' | 'side' | null {
  if (size > most.bytes) return 'bytes';
  return m.w > most.side || m.h > most.side || m.w < 1 || m.h < 1 ? 'side' : null;
}
