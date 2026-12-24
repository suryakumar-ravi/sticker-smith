import { gzipSync } from 'node:zlib';

// Sticker files for tests: the start of each moving format, enough for
// formats.ts to know it and read its size.

export const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0));
export const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 0xff);
export const be32 = (n: number) => [3, 2, 1, 0].map((i) => Math.floor(n / 256 ** i) & 0xff);

/** An animated WebP's header: VP8X with the animation flag, and its canvas. */
export const animWebp = (w: number, h: number) =>
  new Uint8Array([...ascii('RIFF'), ...le(22, 4), ...ascii('WEBPVP8X'), ...le(10, 4), 0x12, 0, 0, 0, ...le(w - 1, 3), ...le(h - 1, 3)]);

/** A GIF with `frames` frames and no loop extension: a 2-colour table, each frame a 1x1 image. */
export const gifOf = (frames: number) =>
  new Uint8Array([
    ...ascii('GIF89a'), ...le(240, 2), ...le(200, 2), 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    ...Array.from({ length: frames }, () => [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0]).flat(),
    0x3b,
  ]);

/** A Lottie animation's JSON, as .tgs files hold. */
export const lottie = (w = 512, h = 512) => ({ tgs: 1, v: '5.5.2', fr: 60, ip: 0, op: 180, w, h, nm: 'Wave', ddd: 0, assets: [], layers: [{ ty: 4 }] });
export const tgsOf = (json: unknown) => new Uint8Array(gzipSync(JSON.stringify(json)));

/** An EBML element: its id, its size (one or two bytes) and its body. */
const el = (id: number[], body: number[]) => [...id, ...(body.length < 127 ? [0x80 | body.length] : [0x40 | (body.length >> 8), body.length & 0xff]), ...body];
/** A WebM's start: its header, then a segment of unknown size with a video track `w` by `h`. */
export const webmOf = (w: number, h: number, doc = 'webm') =>
  new Uint8Array([
    ...el([0x1a, 0x45, 0xdf, 0xa3], [...el([0x42, 0x86], [1]), ...el([0x42, 0x82], ascii(doc))]),
    0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    ...el([0x15, 0x49, 0xa9, 0x66], [...el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])]),
    ...el([0x16, 0x54, 0xae, 0x6b], [
      ...el([0xae], [...el([0xd7], [1]), ...el([0x83], [2])]),
      ...el([0xae], [...el([0xd7], [2]), ...el([0x83], [1]), ...el([0xe0], [...el([0xb0], [w >> 8, w & 0xff]), ...el([0xba], [h >> 8, h & 0xff]), ...el([0x53, 0xc0], [1])])]),
    ]),
    ...el([0x1f, 0x43, 0xb6, 0x75], [0, 1, 2, 3]),
  ]);

export const box = (type: string, body: number[]) => [...be32(8 + body.length), ...ascii(type), ...body];
/** A track header, version 0: its width and height last, 16.16 fixed point. */
export const tkhd = (w: number, h: number) => box('tkhd', [...new Array<number>(76).fill(0), ...be32(w * 65536), ...be32(h * 65536)]);
/** An MP4: its ftyp, then a moov with a sound track and a video track `w` by `h`. */
export const mp4Of = (w: number, h: number, brand = 'isom') =>
  new Uint8Array([...box('ftyp', [...ascii(brand), 0, 0, 2, 0, ...ascii('isommp41')]), ...box('moov', [...box('trak', tkhd(0, 0)), ...box('trak', tkhd(w, h))]), ...box('mdat', [1, 2, 3])]);
