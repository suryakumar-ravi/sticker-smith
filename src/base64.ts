const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64, padded. */
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const left = bytes.length - i;
    const v = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ABC[v >> 18] + ABC[(v >> 12) & 63] + (left > 1 ? ABC[(v >> 6) & 63] : '=') + (left > 2 ? ABC[v & 63] : '=');
    if (out.length > 8192) {
      parts.push(out);
      out = '';
    }
  }
  return parts.join('') + out;
}

const VALUES = new Int8Array(128).fill(-1);
for (let i = 0; i < 64; i++) VALUES[ABC.charCodeAt(i)] = i;

/** The bytes base64 text holds. Throws a RangeError when it isn't base64. */
export function fromBase64(text: string): Uint8Array {
  const n = text.endsWith('==') ? text.length - 2 : text.endsWith('=') ? text.length - 1 : text.length;
  if (text.length % 4 !== 0) throw new RangeError('Not base64');
  const out = new Uint8Array(Math.floor((n * 3) / 4));
  let bits = 0;
  let held = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const v = VALUES[text.charCodeAt(i)] ?? -1;
    if (v < 0) throw new RangeError('Not base64');
    held = ((held << 6) | v) & 0xffff;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    out[k++] = (held >> bits) & 255;
  }
  return out;
}
