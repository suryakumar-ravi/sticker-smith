// SHA-512 (FIPS 180-4). JavaScript's numbers don't hold 64 bits, so each word
// is two 32-bit halves.

/** The first 64 bits after the point of a prime's square or cube root, as the standard makes its constants. */
function fraction(prime: number, root: 2 | 3): [number, number] {
  // The root of prime * 2^(64 * root), found a bit at a time, less its whole part.
  const target = BigInt(prime) << BigInt(64 * root);
  let v = 0n;
  for (let bit = 70n; bit >= 0n; bit--) {
    const next = v | (1n << bit);
    if ((root === 3 ? next * next * next : next * next) <= target) v = next;
  }
  return [Number((v >> 32n) & 0xffffffffn) | 0, Number(v & 0xffffffffn) | 0];
}

let made: { k: Int32Array; start: Int32Array } | null = null;
/** The standard's constants: the cube roots of the first 80 primes, and the square roots of the first 8. */
function constants(): { k: Int32Array; start: Int32Array } {
  if (made) return made;
  const primes: number[] = [];
  for (let n = 2; primes.length < 80; n++) if (primes.every((p) => n % p !== 0)) primes.push(n);
  made = {
    k: Int32Array.from(primes.flatMap((p) => fraction(p, 3))),
    start: Int32Array.from(primes.slice(0, 8).flatMap((p) => fraction(p, 2))),
  };
  return made;
}

/** The SHA-512 of some bytes: 64 bytes. */
export function sha512(bytes: Uint8Array): Uint8Array {
  const { k, start } = constants();
  const state = start.slice();
  const size = Math.ceil((bytes.length + 17) / 128) * 128;
  // Only the end needs padding, so the bytes themselves aren't copied.
  const tailAt = Math.floor(bytes.length / 128) * 128;
  const tail = new Uint8Array(size - tailAt);
  tail.set(bytes.subarray(tailAt));
  tail[bytes.length - tailAt] = 0x80;
  const view = new DataView(tail.buffer);
  view.setUint32(tail.length - 8, Math.floor(bytes.length / 0x20000000));
  view.setUint32(tail.length - 4, (bytes.length << 3) >>> 0);
  const w = new Int32Array(160);
  for (let at = 0; at < tailAt; at += 128) block(state, w, k, bytes, at);
  for (let at = 0; at < tail.length; at += 128) block(state, w, k, tail, at);
  const out = new Uint8Array(64);
  const words = new DataView(out.buffer);
  state.forEach((v, i) => words.setInt32(i * 4, v));
  return out;
}

function block(state: Int32Array, w: Int32Array, k: Int32Array, b: Uint8Array, at: number): void {
  for (let i = 0; i < 32; i++, at += 4) w[i] = (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3];
  for (let i = 32; i < 160; i += 2) {
    const ah = w[i - 30];
    const al = w[i - 29];
    const bh = w[i - 4];
    const bl = w[i - 3];
    // s0 of the word 15 back, and s1 of the word 2 back.
    const s0h = ((ah >>> 1) | (al << 31)) ^ ((ah >>> 8) | (al << 24)) ^ (ah >>> 7);
    const s0l = ((al >>> 1) | (ah << 31)) ^ ((al >>> 8) | (ah << 24)) ^ ((al >>> 7) | (ah << 25));
    const s1h = ((bh >>> 19) | (bl << 13)) ^ ((bl >>> 29) | (bh << 3)) ^ (bh >>> 6);
    const s1l = ((bl >>> 19) | (bh << 13)) ^ ((bh >>> 29) | (bl << 3)) ^ ((bl >>> 6) | (bh << 26));
    const lo = (w[i - 31] >>> 0) + (s0l >>> 0) + (w[i - 13] >>> 0) + (s1l >>> 0);
    w[i + 1] = lo;
    w[i] = w[i - 32] + s0h + w[i - 14] + s1h + Math.floor(lo / 0x100000000);
  }
  let [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl] = state;
  for (let i = 0; i < 160; i += 2) {
    const e1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
    const e1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
    const lo1 = (hl >>> 0) + (e1l >>> 0) + (((el & fl) ^ (~el & gl)) >>> 0) + (k[i + 1] >>> 0) + (w[i + 1] >>> 0);
    const hi1 = (hh + e1h + ((eh & fh) ^ (~eh & gh)) + k[i] + w[i] + Math.floor(lo1 / 0x100000000)) | 0;
    const a0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
    const a0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
    const lo2 = (a0l >>> 0) + (((al & bl) ^ (al & cl) ^ (bl & cl)) >>> 0);
    const hi2 = a0h + ((ah & bh) ^ (ah & ch) ^ (bh & ch)) + Math.floor(lo2 / 0x100000000);
    hh = gh;
    hl = gl;
    gh = fh;
    gl = fl;
    fh = eh;
    fl = el;
    const e = (dl >>> 0) + (lo1 >>> 0);
    el = e | 0;
    eh = (dh + hi1 + Math.floor(e / 0x100000000)) | 0;
    dh = ch;
    dl = cl;
    ch = bh;
    cl = bl;
    bh = ah;
    bl = al;
    const a = (lo1 >>> 0) + (lo2 >>> 0);
    al = a | 0;
    ah = (hi1 + hi2 + Math.floor(a / 0x100000000)) | 0;
  }
  const next = [ah, al, bh, bl, ch, cl, dh, dl, eh, el, fh, fl, gh, gl, hh, hl];
  for (let i = 0; i < 16; i += 2) {
    const lo = (state[i + 1] >>> 0) + (next[i + 1] >>> 0);
    state[i + 1] = lo;
    state[i] = state[i] + next[i] + Math.floor(lo / 0x100000000);
  }
}
