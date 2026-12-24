import { sha512 } from './sha512.js';

/** What a sticker's id looks like. */
export const STICKER_ID = /^[0-9a-f]{32}$/;

/** A sticker's id: the first 16 bytes of the SHA-512 of its bytes, in hex. The same picture has the same id everywhere. */
export function stickerId(bytes: Uint8Array): string {
  let hex = '';
  for (const b of sha512(bytes).subarray(0, 16)) hex += b.toString(16).padStart(2, '0');
  return hex;
}
