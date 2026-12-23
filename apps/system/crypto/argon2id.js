/* ==========================================================================
   apps/system/crypto/argon2id.js
   Pure-JS RFC 9106 Argon2id (v19 / 0x13) + BLAKE2b implementation.
   Zero external dependencies. Works on file://, http(s)://, Web Workers,
   and Node.js. Uses 32-bit unsigned (lo, hi) pairs (no BigInt in hot loops).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const wasm = (root && root.Argon2idWasm) || (typeof require === 'function' ? (() => { try { return require('./argon2id-wasm.js'); } catch (_e) { return null; } })() : null);
  const api = factory(wasm);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Argon2id = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Argon2idWasm) {
  'use strict';

  const VERSION = 19; // 0x13
  const TYPE_ID = 2;  // Argon2id
  const BLOCK_WORDS = 256; // 1024 bytes = 128 uint64 = 256 uint32
  const SYNC_POINTS = 4;
  const ADDRESSES_IN_BLOCK = 128;

  const textEncoder = new TextEncoder();

  // BLAKE2b IV as [lo, hi] uint32 pairs
  const BLAKE2B_IV = new Uint32Array([
    0xf3bcc908, 0x6a09e667,
    0x84caa73b, 0xbb67ae85,
    0xfe94f82b, 0x3c6ef372,
    0x5f1d36f1, 0xa54ff53a,
    0xade682d1, 0x510e527f,
    0x2b3e6c1f, 0x9b05688c,
    0xfb41bd6b, 0x1f83d9ab,
    0x137e2179, 0x5be0cd19
  ]);

  // BLAKE2b message schedule (12 rounds x 16 entries, pre-multiplied by 2 for Uint32 indexing)
  const SIGMA = new Uint8Array([
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3,
    11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4,
    7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8,
    9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13,
    2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9,
    12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11,
    13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10,
    6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5,
    10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0,
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
    14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3
  ]);

  // Scratch arrays for BLAKE2b (safe because JS execution is single-threaded per worker/realm)
  const b2v = new Uint32Array(32);
  const b2m = new Uint32Array(32);
  const b2h = new Uint32Array(16);
  const b2buf = new Uint8Array(128);

  function toBytes(input, label) {
    if (input == null) return new Uint8Array(0);
    if (input instanceof Uint8Array) return input;
    if (typeof input === 'string') return textEncoder.encode(input);
    throw new Error('Argon2id: ' + label + ' must be a string or Uint8Array.');
  }

  function writeU32LE(dst, offset, val) {
    dst[offset] = val & 0xff;
    dst[offset + 1] = (val >>> 8) & 0xff;
    dst[offset + 2] = (val >>> 16) & 0xff;
    dst[offset + 3] = (val >>> 24) & 0xff;
  }

  // --- BLAKE2b (RFC 7693, unkeyed, 1..64 byte digest) ---

  function blake2bG(a, b, c, d, xIdx, yIdx) {
    let al = b2v[a], ah = b2v[a + 1];
    let bl = b2v[b], bh = b2v[b + 1];
    let cl = b2v[c], ch = b2v[c + 1];
    let dl = b2v[d], dh = b2v[d + 1];

    // a = a + b + x
    let lo = (al + bl + b2m[xIdx]);
    let carry = (lo / 0x100000000) | 0;
    al = lo >>> 0;
    ah = (ah + bh + b2m[xIdx + 1] + carry) >>> 0;

    // d = rotr(d ^ a, 32)
    let xl = (dl ^ al) >>> 0;
    let xh = (dh ^ ah) >>> 0;
    dl = xh;
    dh = xl;

    // c = c + d
    lo = cl + dl;
    carry = lo >= 0x100000000 ? 1 : 0;
    cl = lo >>> 0;
    ch = (ch + dh + carry) >>> 0;

    // b = rotr(b ^ c, 24)
    xl = (bl ^ cl) >>> 0;
    xh = (bh ^ ch) >>> 0;
    bl = ((xl >>> 24) | (xh << 8)) >>> 0;
    bh = ((xh >>> 24) | (xl << 8)) >>> 0;

    // a = a + b + y
    lo = al + bl + b2m[yIdx];
    carry = (lo / 0x100000000) | 0;
    al = lo >>> 0;
    ah = (ah + bh + b2m[yIdx + 1] + carry) >>> 0;

    // d = rotr(d ^ a, 16)
    xl = (dl ^ al) >>> 0;
    xh = (dh ^ ah) >>> 0;
    dl = ((xl >>> 16) | (xh << 16)) >>> 0;
    dh = ((xh >>> 16) | (xl << 16)) >>> 0;

    // c = c + d
    lo = cl + dl;
    carry = lo >= 0x100000000 ? 1 : 0;
    cl = lo >>> 0;
    ch = (ch + dh + carry) >>> 0;

    // b = rotr(b ^ c, 63) == rotl(b ^ c, 1)
    xl = (bl ^ cl) >>> 0;
    xh = (bh ^ ch) >>> 0;
    bl = ((xl << 1) | (xh >>> 31)) >>> 0;
    bh = ((xh << 1) | (xl >>> 31)) >>> 0;

    b2v[a] = al; b2v[a + 1] = ah;
    b2v[b] = bl; b2v[b + 1] = bh;
    b2v[c] = cl; b2v[c + 1] = ch;
    b2v[d] = dl; b2v[d + 1] = dh;
  }

  function blake2bCompress(blockBytes, offset, tLo, tHi, last) {
    // Decode 32 sequential little-endian uint32 words (16 uint64 words)
    for (let i = 0; i < 32; i++) {
      const p = offset + (i << 2);
      b2m[i] = (blockBytes[p] |
        (blockBytes[p + 1] << 8) |
        (blockBytes[p + 2] << 16) |
        (blockBytes[p + 3] << 24)) >>> 0;
    }

    for (let i = 0; i < 16; i++) {
      b2v[i] = b2h[i];
      b2v[i + 16] = BLAKE2B_IV[i];
    }
    b2v[24] = (b2v[24] ^ tLo) >>> 0;
    b2v[25] = (b2v[25] ^ tHi) >>> 0;
    if (last) {
      b2v[28] = (b2v[28] ^ 0xffffffff) >>> 0;
      b2v[29] = (b2v[29] ^ 0xffffffff) >>> 0;
    }

    for (let r = 0; r < 12; r++) {
      const s = r << 4;
      blake2bG(0, 8,  16, 24, SIGMA[s + 0] << 1,  SIGMA[s + 1] << 1);
      blake2bG(2, 10, 18, 26, SIGMA[s + 2] << 1,  SIGMA[s + 3] << 1);
      blake2bG(4, 12, 20, 28, SIGMA[s + 4] << 1,  SIGMA[s + 5] << 1);
      blake2bG(6, 14, 22, 30, SIGMA[s + 6] << 1,  SIGMA[s + 7] << 1);
      blake2bG(0, 10, 20, 30, SIGMA[s + 8] << 1,  SIGMA[s + 9] << 1);
      blake2bG(2, 12, 22, 24, SIGMA[s + 10] << 1, SIGMA[s + 11] << 1);
      blake2bG(4, 14, 16, 26, SIGMA[s + 12] << 1, SIGMA[s + 13] << 1);
      blake2bG(6, 8,  18, 28, SIGMA[s + 14] << 1, SIGMA[s + 15] << 1);
    }

    for (let i = 0; i < 16; i++) {
      b2h[i] = (b2h[i] ^ b2v[i] ^ b2v[i + 16]) >>> 0;
    }
  }

  function blake2b(data, outLen) {
    if (!Number.isInteger(outLen) || outLen < 1 || outLen > 64) {
      throw new Error('BLAKE2b outLen must be 1..64.');
    }
    const input = data instanceof Uint8Array ? data : toBytes(data, 'blake2b input');
    for (let i = 0; i < 16; i++) b2h[i] = BLAKE2B_IV[i];
    b2h[0] = (b2h[0] ^ 0x01010000 ^ outLen) >>> 0;

    const len = input.length;
    let pos = 0;
    let tLo = 0;
    let tHi = 0;

    while (len - pos > 128) {
      tLo = (tLo + 128) >>> 0;
      if (tLo < 128) tHi = (tHi + 1) >>> 0;
      blake2bCompress(input, pos, tLo, tHi, false);
      pos += 128;
    }

    const rem = len - pos;
    b2buf.fill(0);
    if (rem > 0) b2buf.set(input.subarray(pos, len), 0);
    tLo = (tLo + rem) >>> 0;
    if (tLo < rem) tHi = (tHi + 1) >>> 0;
    blake2bCompress(b2buf, 0, tLo, tHi, true);

    const out = new Uint8Array(outLen);
    for (let i = 0; i < outLen; i++) {
      out[i] = (b2h[i >>> 2] >>> ((i & 3) << 3)) & 0xff;
    }
    b2v.fill(0);
    b2m.fill(0);
    b2h.fill(0);
    b2buf.fill(0);
    return out;
  }

  // --- Variable-length hash H'(X, tau) (RFC 9106 §3.3) ---

  function hashPrime(input, tau) {
    const buf = new Uint8Array(4 + input.length);
    writeU32LE(buf, 0, tau);
    buf.set(input, 4);

    if (tau <= 64) {
      return blake2b(buf, tau);
    }

    const out = new Uint8Array(tau);
    let v = blake2b(buf, 64);
    out.set(v.subarray(0, 32), 0);
    const r = Math.ceil(tau / 32) - 2;
    let offset = 32;
    for (let i = 2; i <= r; i++) {
      v = blake2b(v, 64);
      out.set(v.subarray(0, 32), offset);
      offset += 32;
    }
    const last = blake2b(v, tau - offset);
    out.set(last, offset);
    v.fill(0);
    last.fill(0);
    buf.fill(0);
    return out;
  }

  // --- Argon2id Compression Function G(X, Y) & BlaMka (RFC 9106 §3.5-3.6) ---
  // Operating directly on a Uint32Array(256) workspace R.

  function gB(w, a, b, c, d) {
    let al = w[a], ah = w[a + 1];
    let bl = w[b], bh = w[b + 1];
    let cl = w[c], ch = w[c + 1];
    let dl = w[d], dh = w[d + 1];

    // Step 1: a = a + b + 2 * trunc32(a) * trunc32(b)
    let a0 = al & 0xffff, a1 = al >>> 16;
    let b0 = bl & 0xffff, b1 = bl >>> 16;
    let p0 = a0 * b0;
    let p1 = a0 * b1 + (p0 >>> 16);
    let p2 = a1 * b0 + (p1 & 0xffff);
    let mLo = ((p2 << 16) | (p0 & 0xffff)) >>> 0;
    let mHi = (a1 * b1 + (p1 >>> 16) + (p2 >>> 16)) >>> 0;
    let tLo = (mLo << 1) >>> 0;
    let tHi = ((mHi << 1) | (mLo >>> 31)) >>> 0;
    let lo = al + bl + tLo;
    let carry = (lo / 0x100000000) | 0;
    al = lo >>> 0;
    ah = (ah + bh + tHi + carry) >>> 0;

    // d = rotr(d ^ a, 32)
    let xl = (dl ^ al) >>> 0;
    let xh = (dh ^ ah) >>> 0;
    dl = xh;
    dh = xl;

    // Step 2: c = c + d + 2 * trunc32(c) * trunc32(d)
    a0 = cl & 0xffff; a1 = cl >>> 16;
    b0 = dl & 0xffff; b1 = dl >>> 16;
    p0 = a0 * b0;
    p1 = a0 * b1 + (p0 >>> 16);
    p2 = a1 * b0 + (p1 & 0xffff);
    mLo = ((p2 << 16) | (p0 & 0xffff)) >>> 0;
    mHi = (a1 * b1 + (p1 >>> 16) + (p2 >>> 16)) >>> 0;
    tLo = (mLo << 1) >>> 0;
    tHi = ((mHi << 1) | (mLo >>> 31)) >>> 0;
    lo = cl + dl + tLo;
    carry = (lo / 0x100000000) | 0;
    cl = lo >>> 0;
    ch = (ch + dh + tHi + carry) >>> 0;

    // b = rotr(b ^ c, 24)
    xl = (bl ^ cl) >>> 0;
    xh = (bh ^ ch) >>> 0;
    bl = ((xl >>> 24) | (xh << 8)) >>> 0;
    bh = ((xh >>> 24) | (xl << 8)) >>> 0;

    // Step 3: a = a + b + 2 * trunc32(a) * trunc32(b)
    a0 = al & 0xffff; a1 = al >>> 16;
    b0 = bl & 0xffff; b1 = bl >>> 16;
    p0 = a0 * b0;
    p1 = a0 * b1 + (p0 >>> 16);
    p2 = a1 * b0 + (p1 & 0xffff);
    mLo = ((p2 << 16) | (p0 & 0xffff)) >>> 0;
    mHi = (a1 * b1 + (p1 >>> 16) + (p2 >>> 16)) >>> 0;
    tLo = (mLo << 1) >>> 0;
    tHi = ((mHi << 1) | (mLo >>> 31)) >>> 0;
    lo = al + bl + tLo;
    carry = (lo / 0x100000000) | 0;
    al = lo >>> 0;
    ah = (ah + bh + tHi + carry) >>> 0;

    // d = rotr(d ^ a, 16)
    xl = (dl ^ al) >>> 0;
    xh = (dh ^ ah) >>> 0;
    dl = ((xl >>> 16) | (xh << 16)) >>> 0;
    dh = ((xh >>> 16) | (xl << 16)) >>> 0;

    // Step 4: c = c + d + 2 * trunc32(c) * trunc32(d)
    a0 = cl & 0xffff; a1 = cl >>> 16;
    b0 = dl & 0xffff; b1 = dl >>> 16;
    p0 = a0 * b0;
    p1 = a0 * b1 + (p0 >>> 16);
    p2 = a1 * b0 + (p1 & 0xffff);
    mLo = ((p2 << 16) | (p0 & 0xffff)) >>> 0;
    mHi = (a1 * b1 + (p1 >>> 16) + (p2 >>> 16)) >>> 0;
    tLo = (mLo << 1) >>> 0;
    tHi = ((mHi << 1) | (mLo >>> 31)) >>> 0;
    lo = cl + dl + tLo;
    carry = (lo / 0x100000000) | 0;
    cl = lo >>> 0;
    ch = (ch + dh + tHi + carry) >>> 0;

    // b = rotr(b ^ c, 63) == rotl(b ^ c, 1)
    xl = (bl ^ cl) >>> 0;
    xh = (bh ^ ch) >>> 0;
    bl = ((xl << 1) | (xh >>> 31)) >>> 0;
    bh = ((xh << 1) | (xl >>> 31)) >>> 0;

    w[a] = al; w[a + 1] = ah;
    w[b] = bl; w[b + 1] = bh;
    w[c] = cl; w[c + 1] = ch;
    w[d] = dl; w[d + 1] = dh;
  }

  function permute16(w, i0, i1, i2, i3, i4, i5, i6, i7, i8, i9, i10, i11, i12, i13, i14, i15) {
    gB(w, i0, i4, i8,  i12);
    gB(w, i1, i5, i9,  i13);
    gB(w, i2, i6, i10, i14);
    gB(w, i3, i7, i11, i15);
    gB(w, i0, i5, i10, i15);
    gB(w, i1, i6, i11, i12);
    gB(w, i2, i7, i8,  i13);
    gB(w, i3, i4, i9,  i14);
  }

  // Exact upper 32 bits of unsigned 32x32 -> 64 product
  function mulHiU32(a, b) {
    const a0 = a & 0xffff, a1 = a >>> 16;
    const b0 = b & 0xffff, b1 = b >>> 16;
    const p0 = a0 * b0;
    const p1 = a0 * b1 + (p0 >>> 16);
    const p2 = a1 * b0 + (p1 & 0xffff);
    return (a1 * b1 + (p1 >>> 16) + (p2 >>> 16)) >>> 0;
  }

  // Compute G(srcA[offA..], srcB[offB..]) into dst[offD..], using scratchR and scratchZ.
  // If xorInto is true, dst[offD + i] ^= scratchZ[i] ^ scratchR[i].
  function compressBlock(dst, offD, srcA, offA, srcB, offB, xorInto, scratchR, scratchZ) {
    for (let i = 0; i < 256; i++) {
      const r = (srcA[offA + i] ^ srcB[offB + i]) >>> 0;
      scratchR[i] = r;
      scratchZ[i] = r;
    }

    // Apply P to 8 rows (each row = 16 uint64 = 32 uint32)
    for (let row = 0; row < 256; row += 32) {
      permute16(
        scratchZ,
        row + 0,  row + 2,  row + 4,  row + 6,
        row + 8,  row + 10, row + 12, row + 14,
        row + 16, row + 18, row + 20, row + 22,
        row + 24, row + 26, row + 28, row + 30
      );
    }

    // Apply P to 8 columns (each col = 2 uint64 per row x 8 rows = 16 uint64)
    for (let col = 0; col < 32; col += 4) {
      permute16(
        scratchZ,
        col + 0,   col + 2,
        col + 32,  col + 34,
        col + 64,  col + 66,
        col + 96,  col + 98,
        col + 128, col + 130,
        col + 160, col + 162,
        col + 192, col + 194,
        col + 224, col + 226
      );
    }

    if (xorInto) {
      for (let i = 0; i < 256; i++) {
        dst[offD + i] = (dst[offD + i] ^ scratchZ[i] ^ scratchR[i]) >>> 0;
      }
    } else {
      for (let i = 0; i < 256; i++) {
        dst[offD + i] = (scratchZ[i] ^ scratchR[i]) >>> 0;
      }
    }
  }

  function nextAddresses(addrBlock, inputBlock, zeroBlock, scratchR, scratchZ, tmpBlock) {
    // inputBlock[12] is low 32 bits of counter (64-bit word 6)
    inputBlock[12] = (inputBlock[12] + 1) >>> 0;
    if (inputBlock[12] === 0) inputBlock[13] = (inputBlock[13] + 1) >>> 0;
    compressBlock(tmpBlock, 0, zeroBlock, 0, inputBlock, 0, false, scratchR, scratchZ);
    compressBlock(addrBlock, 0, zeroBlock, 0, tmpBlock, 0, false, scratchR, scratchZ);
  }

  function readBlockFromBytes(dst, dstOff, bytes) {
    for (let i = 0; i < 256; i++) {
      const p = i << 2;
      dst[dstOff + i] = (bytes[p] | (bytes[p + 1] << 8) | (bytes[p + 2] << 16) | (bytes[p + 3] << 24)) >>> 0;
    }
  }

  function writeBlockToBytes(src, srcOff, outBytes) {
    for (let i = 0; i < 256; i++) {
      const v = src[srcOff + i];
      const p = i << 2;
      outBytes[p] = v & 0xff;
      outBytes[p + 1] = (v >>> 8) & 0xff;
      outBytes[p + 2] = (v >>> 16) & 0xff;
      outBytes[p + 3] = (v >>> 24) & 0xff;
    }
  }

  function indexAlpha(pass, slice, index, pseudoRandLo, sameLane, laneLength, segmentLength) {
    let refAreaSize;
    if (pass === 0) {
      if (slice === 0) {
        refAreaSize = index - 1;
      } else if (sameLane) {
        refAreaSize = slice * segmentLength + index - 1;
      } else {
        refAreaSize = slice * segmentLength + (index === 0 ? -1 : 0);
      }
    } else {
      if (sameLane) {
        refAreaSize = laneLength - segmentLength + index - 1;
      } else {
        refAreaSize = laneLength - segmentLength + (index === 0 ? -1 : 0);
      }
    }

    const x = mulHiU32(pseudoRandLo, pseudoRandLo);
    const y = mulHiU32(refAreaSize >>> 0, x);
    const relPos = refAreaSize - 1 - y;

    let startPos = 0;
    if (pass !== 0) {
      startPos = (slice === SYNC_POINTS - 1) ? 0 : (slice + 1) * segmentLength;
    }
    return (startPos + relPos) % laneLength;
  }

  function getWasm() {
    if (Argon2idWasm) return Argon2idWasm;
    if (typeof globalThis !== 'undefined' && globalThis.Argon2idWasm) return globalThis.Argon2idWasm;
    return null;
  }

  function hashPureJS(options) {
    const opts = options || {};
    const P = toBytes(opts.password, 'password');
    const S = toBytes(opts.salt, 'salt');
    const K = toBytes(opts.secret, 'secret');
    const X = toBytes(opts.associatedData, 'associatedData');

    const p = opts.p != null ? Number(opts.p) : 1;
    const t = opts.t != null ? Number(opts.t) : 3;
    const m = opts.m != null ? Number(opts.m) : 65536;
    const tagLength = opts.tagLength != null ? Number(opts.tagLength) : 32;

    if (!Number.isInteger(p) || p < 1 || p > 0x00ffffff) {
      throw new Error('Argon2id: parallelism p is out of bounds.');
    }
    if (!Number.isInteger(t) || t < 1 || t > 0xffffffff) {
      throw new Error('Argon2id: time cost t is out of bounds.');
    }
    if (!Number.isInteger(m) || m < 8 * p || m > 0xffffffff) {
      throw new Error('Argon2id: memory cost m must be at least 8 * p KiB.');
    }
    if (!Number.isInteger(tagLength) || tagLength < 4 || tagLength > 0xffffffff) {
      throw new Error('Argon2id: tagLength must be at least 4 bytes.');
    }
    if (S.length < 8) {
      throw new Error('Argon2id: salt must be at least 8 bytes.');
    }

    // Align memory blocks to 4 * p
    const segmentLength = Math.floor(m / (p * SYNC_POINTS));
    const laneLength = segmentLength * SYNC_POINTS;
    const mPrime = laneLength * p;

    // 1. Compute H0 (64 bytes)
    const h0InputLen = 40 + P.length + S.length + K.length + X.length;
    const h0Input = new Uint8Array(h0InputLen);
    let pos = 0;
    writeU32LE(h0Input, pos, p); pos += 4;
    writeU32LE(h0Input, pos, tagLength); pos += 4;
    writeU32LE(h0Input, pos, m); pos += 4;
    writeU32LE(h0Input, pos, t); pos += 4;
    writeU32LE(h0Input, pos, VERSION); pos += 4;
    writeU32LE(h0Input, pos, TYPE_ID); pos += 4;
    writeU32LE(h0Input, pos, P.length); pos += 4;
    h0Input.set(P, pos); pos += P.length;
    writeU32LE(h0Input, pos, S.length); pos += 4;
    h0Input.set(S, pos); pos += S.length;
    writeU32LE(h0Input, pos, K.length); pos += 4;
    h0Input.set(K, pos); pos += K.length;
    writeU32LE(h0Input, pos, X.length); pos += 4;
    h0Input.set(X, pos); pos += X.length;

    const h0 = blake2b(h0Input, 64);
    const seedBuf = new Uint8Array(72);
    seedBuf.set(h0, 0);

    // 2. Allocate flat memory matrix & scratch buffers
    const blocks = new Uint32Array(mPrime * BLOCK_WORDS);
    const scratchR = new Uint32Array(BLOCK_WORDS);
    const scratchZ = new Uint32Array(BLOCK_WORDS);
    const zeroBlock = new Uint32Array(BLOCK_WORDS);
    const inputBlock = new Uint32Array(BLOCK_WORDS);
    const addrBlock = new Uint32Array(BLOCK_WORDS);
    const tmpBlock = new Uint32Array(BLOCK_WORDS);
    const outBlock = new Uint8Array(1024);

    try {
      // Initialize first two blocks in each lane
      for (let lane = 0; lane < p; lane++) {
        const laneBase = lane * laneLength * BLOCK_WORDS;
        writeU32LE(seedBuf, 64, 0);
        writeU32LE(seedBuf, 68, lane);
        const b0 = hashPrime(seedBuf, 1024);
        readBlockFromBytes(blocks, laneBase, b0);
        b0.fill(0);

        writeU32LE(seedBuf, 64, 1);
        const b1 = hashPrime(seedBuf, 1024);
        readBlockFromBytes(blocks, laneBase + BLOCK_WORDS, b1);
        b1.fill(0);
      }

      // 3. Fill memory matrix across t passes, 4 slices, p lanes
      for (let pass = 0; pass < t; pass++) {
        const xorInto = pass !== 0;
        for (let slice = 0; slice < SYNC_POINTS; slice++) {
          const dataIndependent = (pass === 0 && slice < 2);
          for (let lane = 0; lane < p; lane++) {
            const laneBase = lane * laneLength;
            let startIdx = 0;
            if (pass === 0 && slice === 0) startIdx = 2;

            if (dataIndependent) {
              inputBlock.fill(0);
              inputBlock[0] = pass >>> 0;
              inputBlock[2] = lane >>> 0;
              inputBlock[4] = slice >>> 0;
              inputBlock[6] = mPrime >>> 0;
              inputBlock[8] = t >>> 0;
              inputBlock[10] = TYPE_ID >>> 0;
              if (startIdx > 0) {
                nextAddresses(addrBlock, inputBlock, zeroBlock, scratchR, scratchZ, tmpBlock);
              }
            }

            let currOffset = slice * segmentLength + startIdx;
            let prevOffset = (currOffset === 0) ? (laneLength - 1) : (currOffset - 1);

            for (let idx = startIdx; idx < segmentLength; idx++, currOffset++, prevOffset++) {
              if (currOffset % laneLength === 1) {
                prevOffset = currOffset - 1;
              }
              if (prevOffset >= laneLength) {
                prevOffset = 0;
              }

              let j1, j2;
              if (dataIndependent) {
                const aIdx = idx & 127;
                if (aIdx === 0) {
                  nextAddresses(addrBlock, inputBlock, zeroBlock, scratchR, scratchZ, tmpBlock);
                }
                j1 = addrBlock[aIdx << 1];
                j2 = addrBlock[(aIdx << 1) + 1];
              } else {
                const pOff = (laneBase + prevOffset) * BLOCK_WORDS;
                j1 = blocks[pOff];
                j2 = blocks[pOff + 1];
              }

              let refLane = (pass === 0 && slice === 0) ? lane : (j2 % p);
              const refCol = indexAlpha(pass, slice, idx, j1, refLane === lane, laneLength, segmentLength);
              const refOff = (refLane * laneLength + refCol) * BLOCK_WORDS;
              const prevOff = (laneBase + prevOffset) * BLOCK_WORDS;
              const currOff = (laneBase + currOffset) * BLOCK_WORDS;

              compressBlock(blocks, currOff, blocks, prevOff, blocks, refOff, xorInto, scratchR, scratchZ);
            }
          }
        }
      }

      // 4. Finalization: XOR last block of each lane, then H'(C, tagLength)
      scratchR.fill(0);
      for (let lane = 0; lane < p; lane++) {
        const lastOff = (lane * laneLength + laneLength - 1) * BLOCK_WORDS;
        for (let i = 0; i < BLOCK_WORDS; i++) {
          scratchR[i] = (scratchR[i] ^ blocks[lastOff + i]) >>> 0;
        }
      }
      writeBlockToBytes(scratchR, 0, outBlock);
      return hashPrime(outBlock, tagLength);
    } finally {
      h0Input.fill(0);
      h0.fill(0);
      seedBuf.fill(0);
      blocks.fill(0);
      scratchR.fill(0);
      scratchZ.fill(0);
      zeroBlock.fill(0);
      inputBlock.fill(0);
      addrBlock.fill(0);
      tmpBlock.fill(0);
      outBlock.fill(0);
    }
  }

  function bytesToHex(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) {
      s += bytes[i].toString(16).padStart(2, '0');
    }
    return s;
  }

  // RFC 9106 §5.3 official Argon2id test vector
  function runSelfTest() {
    const password = new Uint8Array(32).fill(0x01);
    const salt = new Uint8Array(16).fill(0x02);
    const secret = new Uint8Array(8).fill(0x03);
    const associatedData = new Uint8Array(12).fill(0x04);
    const tag = hash({
      password: password,
      salt: salt,
      secret: secret,
      associatedData: associatedData,
      p: 4,
      t: 3,
      m: 32,
      tagLength: 32
    });
    const expected = '0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659';
    const got = bytesToHex(tag);
    tag.fill(0);
    if (got !== expected) {
      throw new Error('Argon2id RFC 9106 self-test failed: expected ' + expected + ', got ' + got);
    }
    return { ok: true, vector: 'RFC9106-5.3' };
  }

  function hash(options) {
    const opts = options || {};
    const requested = opts.backend || 'auto';
    const wasmMod = getWasm();
    if (requested !== 'js' && wasmMod && typeof WebAssembly !== 'undefined') {
      try {
        return wasmMod.hash(opts);
      } catch (err) {
        if (requested === 'wasm-simd' || requested === 'wasm-scalar') {
          throw err;
        }
        // Automatic fallback to pure JS if WASM is blocked by CSP or runtime limits.
      }
    }
    return hashPureJS(opts);
  }

  function getBackend(preferBackend) {
    const req = preferBackend || 'auto';
    if (req === 'js') return 'js';
    const wasmMod = getWasm();
    if (wasmMod && typeof WebAssembly !== 'undefined') {
      if (req === 'wasm-scalar') return 'wasm-scalar';
      if (req === 'wasm-simd') return wasmMod.isSimdSupported() ? 'wasm-simd' : 'js';
      return wasmMod.isSimdSupported() ? 'wasm-simd' : 'wasm-scalar';
    }
    return 'js';
  }

  return {
    VERSION: VERSION,
    TYPE_ID: TYPE_ID,
    blake2b: blake2b,
    hash: hash,
    hashPureJS: hashPureJS,
    getBackend: getBackend,
    runSelfTest: runSelfTest
  };
});
