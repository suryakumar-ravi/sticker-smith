import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { animWebp, ascii, be32, box, gifOf, le, lottie, mp4Of, tgsOf, tkhd, webmOf } from '../test/files.js';
import { formatExt, formatMime, gifFrames, imageSize, imageType, isAnimated, isStickerFormat, LOTTIE_MAX, lottieOf, motionOf, motionProblem, mp4Size, webmSize, type Gunzip } from './formats.js';

const text = (s: string) => new TextEncoder().encode(s);
const gzip = (b: Uint8Array) => new Uint8Array(gzipSync(b));
/** Throws past `max`, as an app's own might. */
const gunzip: Gunzip = (b, max) => gunzipSync(b, { maxOutputLength: max }).toString('utf8');
const motion = (b: Uint8Array) => motionOf(b, gunzip);

describe('formats', () => {
  it('knows each moving format, with its size', () => {
    expect(motion(animWebp(512, 512))).toEqual({ fmt: 'webp', w: 512, h: 512 });
    expect(motion(gifOf(3))).toEqual({ fmt: 'gif', w: 240, h: 200 });
    expect(motion(tgsOf(lottie(512, 400)))).toEqual({ fmt: 'tgs', w: 512, h: 400 });
    expect(motion(webmOf(512, 480))).toEqual({ fmt: 'webm', w: 512, h: 480 });
    expect(motion(mp4Of(512, 288))).toEqual({ fmt: 'mp4', w: 512, h: 288 });
  });

  it('leaves still pictures and anything else alone', () => {
    const stillWebp = new Uint8Array([...ascii('RIFF'), ...le(22, 4), ...ascii('WEBPVP8X'), ...le(10, 4), 0x10, 0, 0, 0, ...le(511, 3), ...le(511, 3)]);
    expect(motion(stillWebp)).toBeNull();
    expect(motion(gifOf(1))).toBeNull();
    expect(motion(text('hello'))).toBeNull();
    // Gzipped, but not an animation; a Matroska that isn't a WebM; a HEIC photo's ftyp.
    expect(motion(gzip(text('{"name":"x"}')))).toBeNull();
    expect(motion(webmOf(512, 512, 'matroska'))).toBeNull();
    expect(motion(mp4Of(512, 512, 'heic'))).toBeNull();
    // A zip isn't a sticker by itself.
    expect(motion(new Uint8Array([0x50, 0x4b, 3, 4, 20, 0]))).toBeNull();
  });

  it('counts a GIF’s frames, and one that loops or has two moves', () => {
    expect(gifFrames(gifOf(1))).toBe(1);
    expect(gifFrames(gifOf(5), 10)).toBe(5);
    expect(isAnimated(gifOf(2), 'gif')).toBe(true);
    expect(isAnimated(gifOf(1), 'gif')).toBe(false);
  });

  it('reads sizes from a WebM’s tracks and an MP4’s video track', () => {
    expect(webmSize(webmOf(1000, 2))).toEqual({ w: 1000, h: 2 });
    expect(webmSize(webmOf(512, 512).subarray(0, 40))).toBeNull();
    expect(mp4Size(mp4Of(720, 1280))).toEqual({ w: 720, h: 1280 });
    expect(mp4Size(new Uint8Array([...box('ftyp', ascii('isom')), ...box('moov', [...box('trak', tkhd(0, 0))])]))).toBeNull();
  });

  it('inflates a .tgs no further than it should', () => {
    expect(lottieOf(tgsOf(lottie()), gunzip)).toMatchObject({ w: 512, h: 512, fr: 60 });
    expect(lottieOf(tgsOf({ ...lottie(), layers: 'x' }), gunzip)).toBeNull();
    expect(lottieOf(tgsOf({ ...lottie(), op: 0 }), gunzip)).toBeNull();
    // One that inflates too big, or is broken, is no animation.
    expect(lottieOf(tgsOf({ ...lottie(), nm: 'x'.repeat(LOTTIE_MAX) }), gunzip)).toBeNull();
    expect(lottieOf(tgsOf(lottie()).subarray(0, 40), gunzip)).toBeNull();
  });

  it('knows no .tgs without a way to inflate one', () => {
    expect(motionOf(tgsOf(lottie()))).toBeNull();
    expect(motionOf(gifOf(3))?.fmt).toBe('gif');
  });

  it('says why a moving sticker is too much', () => {
    const m = { fmt: 'webp' as const, w: 512, h: 512 };
    const most = { bytes: 768_000, side: 1024 };
    expect(motionProblem(m, 768_000, most)).toBeNull();
    expect(motionProblem(m, 768_001, most)).toBe('bytes');
    expect(motionProblem({ ...m, w: 1025 }, 1000, most)).toBe('side');
    expect(motionProblem({ ...m, h: 0 }, 1000, most)).toBe('side');
  });

  it('names files and types by format', () => {
    expect(formatExt(null)).toBe('webp');
    expect(formatExt('tgs')).toBe('tgs');
    expect(formatMime('webm')).toBe('video/webm');
    expect(formatMime('gif')).toBe('image/gif');
    expect(formatMime(undefined)).toBe('image/webp');
    expect(isStickerFormat('mp4')).toBe(true);
    expect(isStickerFormat('png')).toBe(false);
  });

  it('reads a still picture’s kind and size', () => {
    const png = new Uint8Array([0x89, ...ascii('PNG'), 13, 10, 26, 10, ...be32(13), ...ascii('IHDR'), ...be32(300), ...be32(200)]);
    expect(imageType(png)).toBe('png');
    expect(imageSize(png, 'png')).toEqual({ w: 300, h: 200 });
    expect(imageSize(png.subarray(0, 10), 'png')).toBeNull();
    expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    const lossless = new Uint8Array([...ascii('RIFF'), ...le(0, 4), ...ascii('WEBPVP8L'), ...le(5, 4), 0x2f, 0xff, 0xc1, 0x7f, 0]);
    expect(imageSize(lossless, 'webp')).toEqual({ w: 512, h: 512 });
    expect(imageType(new Uint8Array())).toBeNull();
  });
});
