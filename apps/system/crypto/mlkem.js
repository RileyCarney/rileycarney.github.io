/**
 * Pure-JS NIST FIPS 202 (Keccak-f[1600], SHA3-256/512, SHAKE128/256, HMAC-SHA3-256)
 * and NIST FIPS 203 ML-KEM-512 (Category 1) / ML-KEM-768 (Category 3) + hybrid DEM.
 *
 * Parameterized single source of truth for FIPS 203.
 * Zero external dependencies. Works identically on file://, http(s)://, and Node.js.
 */
(function (root) {
  'use strict';

  // --- Byte & Encoding Helpers ---

  const textEncoder = new TextEncoder();

  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (typeof input === 'string') return textEncoder.encode(input);
    return new Uint8Array(input);
  }

  function concatBytes(...arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], offset);
      offset += arrays[i].length;
    }
    return out;
  }

  function bytesToHex(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function constantTimeEqual(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }

  function randomBytes(length) {
    const out = new Uint8Array(length);
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(out);
      return out;
    }
    if (typeof require === 'function') {
      const nodeCrypto = require('crypto');
      const buf = nodeCrypto.randomBytes(length);
      out.set(buf);
      return out;
    }
    throw new Error('No cryptographically secure random source available');
  }

  // =========================================================================
  // FIPS 202: Keccak-f[1600] (32-bit split lanes), SHA-3, SHAKE, HMAC-SHA3
  // =========================================================================

  const RC_LO = new Uint32Array([
    0x00000001, 0x00008082, 0x0000808a, 0x80008000,
    0x0000808b, 0x80000001, 0x80008081, 0x00008009,
    0x0000008a, 0x00000088, 0x80008009, 0x8000000a,
    0x8000808b, 0x0000008b, 0x00008089, 0x00008003,
    0x00008002, 0x00000080, 0x0000800a, 0x8000000a,
    0x80008081, 0x00008080, 0x80000001, 0x80008008
  ]);

  const RC_HI = new Uint32Array([
    0x00000000, 0x00000000, 0x80000000, 0x80000000,
    0x00000000, 0x00000000, 0x80000000, 0x80000000,
    0x00000000, 0x00000000, 0x00000000, 0x00000000,
    0x00000000, 0x80000000, 0x80000000, 0x80000000,
    0x80000000, 0x80000000, 0x00000000, 0x80000000,
    0x80000000, 0x80000000, 0x00000000, 0x80000000
  ]);

  const PI_LANE = new Int32Array([
    10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4,
    15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1
  ]);

  const ROTC = new Int32Array([
    1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14,
    27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44
  ]);

  // Scratch buffers for Keccak-f[1600] (avoids per-call heap allocations)
  const _bcLo = new Uint32Array(5);
  const _bcHi = new Uint32Array(5);

  function keccakF1600(s) {
    // s is Uint32Array(50): lane i has lo = s[2*i], hi = s[2*i + 1]
    for (let round = 0; round < 24; round++) {
      // Theta
      for (let i = 0; i < 5; i++) {
        const i2 = i * 2;
        _bcLo[i] = s[i2] ^ s[i2 + 10] ^ s[i2 + 20] ^ s[i2 + 30] ^ s[i2 + 40];
        _bcHi[i] = s[i2 + 1] ^ s[i2 + 11] ^ s[i2 + 21] ^ s[i2 + 31] ^ s[i2 + 41];
      }
      for (let i = 0; i < 5; i++) {
        const prev = (i + 4) % 5;
        const next = (i + 1) % 5;
        const nLo = _bcLo[next];
        const nHi = _bcHi[next];
        const tLo = _bcLo[prev] ^ ((nLo << 1) | (nHi >>> 31));
        const tHi = _bcHi[prev] ^ ((nHi << 1) | (nLo >>> 31));
        for (let j = 0; j < 50; j += 10) {
          const idx = j + i * 2;
          s[idx] ^= tLo;
          s[idx + 1] ^= tHi;
        }
      }

      // Rho and Pi
      let tLo = s[2];
      let tHi = s[3];
      for (let i = 0; i < 24; i++) {
        const j = PI_LANE[i] * 2;
        const r = ROTC[i];
        const tmpLo = s[j];
        const tmpHi = s[j + 1];
        if (r < 32) {
          s[j] = (tLo << r) | (tHi >>> (32 - r));
          s[j + 1] = (tHi << r) | (tLo >>> (32 - r));
        } else if (r === 32) {
          s[j] = tHi;
          s[j + 1] = tLo;
        } else {
          const sh = r - 32;
          s[j] = (tHi << sh) | (tLo >>> (32 - sh));
          s[j + 1] = (tLo << sh) | (tHi >>> (32 - sh));
        }
        tLo = tmpLo;
        tHi = tmpHi;
      }

      // Chi
      for (let j = 0; j < 50; j += 10) {
        for (let i = 0; i < 5; i++) {
          _bcLo[i] = s[j + i * 2];
          _bcHi[i] = s[j + i * 2 + 1];
        }
        for (let i = 0; i < 5; i++) {
          const n1 = (i + 1) % 5;
          const n2 = (i + 2) % 5;
          s[j + i * 2] = _bcLo[i] ^ ((~_bcLo[n1]) & _bcLo[n2]);
          s[j + i * 2 + 1] = _bcHi[i] ^ ((~_bcHi[n1]) & _bcHi[n2]);
        }
      }

      // Iota
      s[0] ^= RC_LO[round];
      s[1] ^= RC_HI[round];
    }
  }

  class KeccakSponge {
    constructor(rate, domainByte) {
      this.rate = rate;
      this.domainByte = domainByte;
      this.state = new Uint32Array(50);
      this.pos = 0;
      this.finalized = false;
    }

    _xorByte(idx, val) {
      // Little-endian lane layout matches Uint8Array view directly on LE platforms;
      // use explicit word arithmetic so behavior is endian-independent.
      const wordIdx = idx >>> 2;
      const shift = (idx & 3) << 3;
      this.state[wordIdx] ^= (val & 0xff) << shift;
    }

    _getByte(idx) {
      const wordIdx = idx >>> 2;
      const shift = (idx & 3) << 3;
      return (this.state[wordIdx] >>> shift) & 0xff;
    }

    absorb(data) {
      if (this.finalized) {
        throw new Error('Cannot absorb into a finalized KeccakSponge');
      }
      const bytes = toBytes(data);
      const rate = this.rate;
      let offset = 0;
      while (offset < bytes.length) {
        const take = Math.min(rate - this.pos, bytes.length - offset);
        for (let i = 0; i < take; i++) {
          this._xorByte(this.pos + i, bytes[offset + i]);
        }
        this.pos += take;
        offset += take;
        if (this.pos === rate) {
          keccakF1600(this.state);
          this.pos = 0;
        }
      }
      return this;
    }

    finalize() {
      if (this.finalized) return this;
      this._xorByte(this.pos, this.domainByte);
      this._xorByte(this.rate - 1, 0x80);
      keccakF1600(this.state);
      this.pos = 0;
      this.finalized = true;
      return this;
    }

    squeeze(outLen) {
      if (!this.finalized) this.finalize();
      const out = new Uint8Array(outLen);
      const rate = this.rate;
      let offset = 0;
      while (offset < outLen) {
        if (this.pos === rate) {
          keccakF1600(this.state);
          this.pos = 0;
        }
        const take = Math.min(rate - this.pos, outLen - offset);
        for (let i = 0; i < take; i++) {
          out[offset + i] = this._getByte(this.pos + i);
        }
        this.pos += take;
        offset += take;
      }
      return out;
    }
  }

  function sha3_256(data) {
    return new KeccakSponge(136, 0x06).absorb(data).squeeze(32);
  }

  function sha3_512(data) {
    return new KeccakSponge(72, 0x06).absorb(data).squeeze(64);
  }

  function shake128(data, outLen) {
    return new KeccakSponge(168, 0x1f).absorb(data).squeeze(outLen);
  }

  function shake256(data, outLen) {
    return new KeccakSponge(136, 0x1f).absorb(data).squeeze(outLen);
  }

  // RFC 2104 HMAC-SHA3-256 (block size = 136 bytes, the SHA3-256 sponge rate)
  function hmacSha3_256(key, data) {
    const keyBytes = toBytes(key);
    const msgBytes = toBytes(data);
    const blockSize = 136;
    const k = new Uint8Array(blockSize);
    if (keyBytes.length > blockSize) {
      k.set(sha3_256(keyBytes));
    } else {
      k.set(keyBytes);
    }
    const iKeyPad = new Uint8Array(blockSize);
    const oKeyPad = new Uint8Array(blockSize);
    try {
      for (let i = 0; i < blockSize; i++) {
        iKeyPad[i] = k[i] ^ 0x36;
        oKeyPad[i] = k[i] ^ 0x5c;
      }
      const inner = new KeccakSponge(136, 0x06).absorb(iKeyPad).absorb(msgBytes).squeeze(32);
      try {
        return new KeccakSponge(136, 0x06).absorb(oKeyPad).absorb(inner).squeeze(32);
      } finally {
        inner.fill(0);
      }
    } finally {
      k.fill(0);
      iKeyPad.fill(0);
      oKeyPad.fill(0);
    }
  }


  // =========================================================================
  // FIPS 203 Shared Parameters & Precomputed Twiddle Tables
  // =========================================================================

  const N = 256;
  const Q = 3329;
  const ZETA = 17;
  const INV128 = 3303; // 128 * 3303 === 1 (mod 3329)
  const SS_SIZE = 32;
  const NONCE_SIZE = 16;
  const TAG_SIZE = 32;

  const ZETA_BIT_REV7 = new Int32Array([
    1, 1729, 2580, 3289, 2642, 630, 1897, 848,
    1062, 1919, 193, 797, 2786, 3260, 569, 1746,
    296, 2447, 1339, 1476, 3046, 56, 2240, 1333,
    1426, 2094, 535, 2882, 2393, 2879, 1974, 821,
    289, 331, 3253, 1756, 1197, 2304, 2277, 2055,
    650, 1977, 2513, 632, 2865, 33, 1320, 1915,
    2319, 1435, 807, 452, 1438, 2868, 1534, 2402,
    2647, 2617, 1481, 648, 2474, 3110, 1227, 910,
    17, 2761, 583, 2649, 1637, 723, 2288, 1100,
    1409, 2662, 3281, 233, 756, 2156, 3015, 3050,
    1703, 1651, 2789, 1789, 1847, 952, 1461, 2687,
    939, 2308, 2437, 2388, 733, 2337, 268, 641,
    1584, 2298, 2037, 3220, 375, 2549, 2090, 1645,
    1063, 319, 2773, 757, 2099, 561, 2466, 2594,
    2804, 1092, 403, 1026, 1143, 2150, 2775, 886,
    1722, 1212, 1874, 1029, 2110, 2935, 885, 2154
  ]);

  const ZETA_2_BIT_REV7_PLUS1 = new Int32Array([
    17, 3312, 2761, 568, 583, 2746, 2649, 680,
    1637, 1692, 723, 2606, 2288, 1041, 1100, 2229,
    1409, 1920, 2662, 667, 3281, 48, 233, 3096,
    756, 2573, 2156, 1173, 3015, 314, 3050, 279,
    1703, 1626, 1651, 1678, 2789, 540, 1789, 1540,
    1847, 1482, 952, 2377, 1461, 1868, 2687, 642,
    939, 2390, 2308, 1021, 2437, 892, 2388, 941,
    733, 2596, 2337, 992, 268, 3061, 641, 2688,
    1584, 1745, 2298, 1031, 2037, 1292, 3220, 109,
    375, 2954, 2549, 780, 2090, 1239, 1645, 1684,
    1063, 2266, 319, 3010, 2773, 556, 757, 2572,
    2099, 1230, 561, 2768, 2466, 863, 2594, 735,
    2804, 525, 1092, 2237, 403, 2926, 1026, 2303,
    1143, 2186, 2150, 1179, 2775, 554, 886, 2443,
    1722, 1607, 1212, 2117, 1874, 1455, 1029, 2300,
    2110, 1219, 2935, 394, 885, 2444, 2154, 1175
  ]);

  // --- Modular & Hash Primitives ---

  function modQ(x) {
    const r = x % Q;
    return r < 0 ? r + Q : r;
  }

  function modDist(x, y) {
    const a = modQ(x - y);
    const b = modQ(y - x);
    return a < b ? a : b;
  }

  function H(s) {
    return sha3_256(s);
  }

  function J(s) {
    return shake256(s, 32);
  }

  function G(c) {
    const digest = sha3_512(c);
    return [digest.slice(0, 32), digest.slice(32, 64)];
  }

  function prf(eta, s, b) {
    const input = new Uint8Array(s.length + 1);
    input.set(s, 0);
    input[s.length] = b & 0xff;
    return shake256(input, 64 * eta);
  }

  // --- Bit / Byte Codecs & Compression ---

  function bitsToBytes(bits) {
    const outLen = bits.length >>> 3;
    const out = new Uint8Array(outLen);
    for (let i = 0; i < outLen; i++) {
      let val = 0;
      const base = i << 3;
      for (let j = 0; j < 8; j++) {
        if (bits[base + j]) val |= 1 << j;
      }
      out[i] = val;
    }
    return out;
  }

  function bytesToBits(data) {
    const bits = new Uint8Array(data.length << 3);
    for (let i = 0; i < data.length; i++) {
      const byteVal = data[i];
      const base = i << 3;
      for (let j = 0; j < 8; j++) {
        bits[base + j] = (byteVal >>> j) & 1;
      }
    }
    return bits;
  }

  function compress(d, x) {
    const xm = modQ(x);
    return Math.floor(((1 << d) * xm + 1664) / Q) & ((1 << d) - 1);
  }

  function decompress(d, y) {
    if (d === 0) return 0;
    return modQ((Q * y + (1 << (d - 1))) >>> d);
  }

  function compressPoly(d, f) {
    const out = new Int32Array(N);
    for (let i = 0; i < N; i++) out[i] = compress(d, f[i]);
    return out;
  }

  function decompressPoly(d, f) {
    const out = new Int32Array(N);
    for (let i = 0; i < N; i++) out[i] = decompress(d, f[i]);
    return out;
  }

  function compressVec(d, v) {
    return v.map(p => compressPoly(d, p));
  }

  function decompressVec(d, v) {
    return v.map(p => decompressPoly(d, p));
  }

  function byteEncode(d, f) {
    const bits = new Uint8Array(N * d);
    for (let i = 0; i < N; i++) {
      const a = f[i];
      const base = i * d;
      for (let j = 0; j < d; j++) {
        bits[base + j] = (a >>> j) & 1;
      }
    }
    return bitsToBytes(bits);
  }

  function byteDecode(d, data) {
    const bits = bytesToBits(data);
    const m = d < 12 ? (1 << d) : Q;
    const poly = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      let raw = 0;
      const base = i * d;
      for (let j = 0; j < d; j++) {
        if (bits[base + j]) raw |= 1 << j;
      }
      poly[i] = raw % m;
    }
    return poly;
  }

  function byteEncodeVec(d, v) {
    const stride = 32 * d;
    const out = new Uint8Array(v.length * stride);
    for (let i = 0; i < v.length; i++) {
      out.set(byteEncode(d, v[i]), i * stride);
    }
    return out;
  }

  function byteDecodeVec(k, d, data) {
    const stride = 32 * d;
    const vec = new Array(k);
    for (let i = 0; i < k; i++) {
      vec[i] = byteDecode(d, data.subarray(stride * i, stride * (i + 1)));
    }
    return vec;
  }

  // --- Sampling ---

  function sampleNTT(seed34) {
    const xof = new KeccakSponge(168, 0x1f).absorb(seed34).finalize();
    const out = new Int32Array(N);
    let count = 0;
    while (count < N) {
      const buf = xof.squeeze(168);
      for (let pos = 0; pos + 3 <= buf.length && count < N; pos += 3) {
        const c0 = buf[pos];
        const c1 = buf[pos + 1];
        const c2 = buf[pos + 2];
        const d1 = c0 + 256 * (c1 & 0x0f);
        const d2 = (c1 >>> 4) + 16 * c2;
        if (d1 < Q) {
          out[count++] = d1;
        }
        if (d2 < Q && count < N) {
          out[count++] = d2;
        }
      }
    }
    return out;
  }

  function samplePolyCBD(eta, data) {
    const bits = bytesToBits(data);
    const poly = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const base = 2 * i * eta;
      let x = 0;
      let y = 0;
      for (let j = 0; j < eta; j++) {
        x += bits[base + j];
        y += bits[base + eta + j];
      }
      poly[i] = modQ(x - y);
    }
    return poly;
  }

  // --- Polynomial & NTT Algebra ---

  function polyAdd(a, b) {
    const out = new Int32Array(N);
    for (let i = 0; i < N; i++) out[i] = (a[i] + b[i]) % Q;
    return out;
  }

  function polySub(a, b) {
    const out = new Int32Array(N);
    for (let i = 0; i < N; i++) out[i] = modQ(a[i] - b[i]);
    return out;
  }

  function polyVecAdd(u, v) {
    const out = new Array(u.length);
    for (let i = 0; i < u.length; i++) out[i] = polyAdd(u[i], v[i]);
    return out;
  }

  function polyMulRq(a, b) {
    const res = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const ai = a[i];
      for (let j = 0; j < N; j++) {
        const idx = i + j;
        if (idx < N) {
          res[idx] = modQ(res[idx] + ai * b[j]);
        } else {
          res[idx - N] = modQ(res[idx - N] - ai * b[j]);
        }
      }
    }
    return res;
  }

  function ntt(f) {
    const a = new Int32Array(f);
    for (let layer = 0; layer < 7; layer++) {
      const length = 1 << (7 - layer);
      const step = length << 1;
      const numBlocks = 1 << layer;
      for (let block = 0; block < numBlocks; block++) {
        const tw = ZETA_BIT_REV7[numBlocks + block];
        const start = block * step;
        for (let pos = 0; pos < length; pos++) {
          const i0 = start + pos;
          const i1 = i0 + length;
          const t = (tw * a[i1]) % Q;
          const u = a[i0];
          a[i0] = modQ(u + t);
          a[i1] = modQ(u - t);
        }
      }
    }
    return a;
  }

  function nttInv(fHat) {
    const a = new Int32Array(fHat);
    for (let layer = 6; layer >= 0; layer--) {
      const length = 1 << (7 - layer);
      const step = length << 1;
      const numBlocks = 1 << layer;
      const twBase = (1 << (layer + 1)) - 1;
      for (let block = 0; block < numBlocks; block++) {
        const tw = ZETA_BIT_REV7[twBase - block];
        const start = block * step;
        for (let pos = 0; pos < length; pos++) {
          const i0 = start + pos;
          const i1 = i0 + length;
          const u = a[i0];
          const v = a[i1];
          a[i0] = modQ(u + v);
          a[i1] = modQ(tw * (v - u));
        }
      }
    }
    for (let i = 0; i < N; i++) {
      a[i] = modQ(a[i] * INV128);
    }
    return a;
  }

  function baseCaseMultiply(a0, a1, b0, b1, gamma) {
    // Reduce intermediate product (a1 * b1) % Q before multiplying by gamma
    const a1b1 = (a1 * b1) % Q;
    const c0 = (a0 * b0 + a1b1 * gamma) % Q;
    const c1 = (a0 * b1 + a1 * b0) % Q;
    return [c0, c1];
  }

  function multiplyNTTs(fHat, gHat) {
    const out = new Int32Array(N);
    for (let i = 0; i < 128; i++) {
      const i2 = i << 1;
      const [c0, c1] = baseCaseMultiply(
        fHat[i2],
        fHat[i2 + 1],
        gHat[i2],
        gHat[i2 + 1],
        ZETA_2_BIT_REV7_PLUS1[i]
      );
      out[i2] = c0;
      out[i2 + 1] = c1;
    }
    return out;
  }

  function nttVec(v) {
    return v.map(p => ntt(p));
  }

  function nttInvVec(vHat) {
    return vHat.map(p => nttInv(p));
  }

  function dotNTT(u, v) {
    let acc = new Int32Array(N);
    for (let i = 0; i < u.length; i++) {
      acc = polyAdd(acc, multiplyNTTs(u[i], v[i]));
    }
    return acc;
  }

  function matVecMulNTT(aHat, v) {
    const out = new Array(aHat.length);
    for (let i = 0; i < aHat.length; i++) out[i] = dotNTT(aHat[i], v);
    return out;
  }

  function createMLKEM(params) {
    const NAME = params.name;
    const SECURITY_CATEGORY = params.securityCategory;
    const REQUIRED_RBG_STRENGTH = params.requiredRbgStrength;
    const K = params.k;
    const ETA1 = params.eta1;
    const ETA2 = params.eta2;
    const DU = params.du;
    const DV = params.dv;

    const EK_PKE_SIZE = 384 * K + 32;
    const DK_PKE_SIZE = 384 * K;
    const EK_SIZE = EK_PKE_SIZE;
    const DK_SIZE = 768 * K + 96;
    const C1_SIZE = 32 * DU * K;
    const C2_SIZE = 32 * DV;
    const CT_SIZE = C1_SIZE + C2_SIZE;

    const BUNDLE_MAGIC = params.bundleMagic;
    const DEM_ENC_LABEL = textEncoder.encode(NAME + '-DEM-ENC-v1');
    const DEM_MAC_LABEL = textEncoder.encode(NAME + '-DEM-MAC-v1');

  function matTransposeVecMulNTT(aHat, v) {
    const out = new Array(K);
    for (let col = 0; col < K; col++) {
      const colVec = new Array(K);
      for (let row = 0; row < K; row++) colVec[row] = aHat[row][col];
      out[col] = dotNTT(colVec, v);
    }
    return out;
  }

  // --- K-PKE ---

  function kpkeGenMatrix(rho) {
    const mat = new Array(K);
    const seed = new Uint8Array(34);
    seed.set(rho, 0);
    for (let i = 0; i < K; i++) {
      const row = new Array(K);
      for (let j = 0; j < K; j++) {
        seed[32] = j;
        seed[33] = i;
        row[j] = sampleNTT(seed);
      }
      mat[i] = row;
    }
    return mat;
  }

  function kpkeKeyGen(d) {
    const digest = new KeccakSponge(72, 0x06).absorb(d).absorb(new Uint8Array([K])).squeeze(64);
    const rho = digest.slice(0, 32);
    const sigma = digest.slice(32, 64);
    digest.fill(0);
    try {
      const aHat = kpkeGenMatrix(rho);

      const s = new Array(K);
      const e = new Array(K);
      for (let i = 0; i < K; i++) {
        s[i] = samplePolyCBD(ETA1, prf(ETA1, sigma, i));
        e[i] = samplePolyCBD(ETA1, prf(ETA1, sigma, K + i));
      }
      const sHat = nttVec(s);
      const eHat = nttVec(e);
      const tHat = polyVecAdd(matVecMulNTT(aHat, sHat), eHat);

      const ekPke = concatBytes(byteEncodeVec(12, tHat), rho);
      const dkPke = byteEncodeVec(12, sHat);
      return [ekPke, dkPke];
    } finally {
      sigma.fill(0);
    }
  }

  function kpkeEncrypt(ekPke, m, r) {
    const tHat = byteDecodeVec(K, 12, ekPke.subarray(0, 384 * K));
    const rho = ekPke.subarray(384 * K, 384 * K + 32);
    const aHat = kpkeGenMatrix(rho);

    const y = new Array(K);
    const e1 = new Array(K);
    for (let i = 0; i < K; i++) {
      y[i] = samplePolyCBD(ETA1, prf(ETA1, r, i));
      e1[i] = samplePolyCBD(ETA2, prf(ETA2, r, K + i));
    }
    const e2 = samplePolyCBD(ETA2, prf(ETA2, r, 2 * K));
    const yHat = nttVec(y);

    const u = polyVecAdd(nttInvVec(matTransposeVecMulNTT(aHat, yHat)), e1);
    const mu = decompressPoly(1, byteDecode(1, m));
    const v = polyAdd(polyAdd(nttInv(dotNTT(tHat, yHat)), e2), mu);

    const c1 = byteEncodeVec(DU, compressVec(DU, u));
    const c2 = byteEncode(DV, compressPoly(DV, v));
    return concatBytes(c1, c2);
  }

  function kpkeDecrypt(dkPke, c) {
    const c1 = c.subarray(0, C1_SIZE);
    const c2 = c.subarray(C1_SIZE, CT_SIZE);
    const uPrime = decompressVec(DU, byteDecodeVec(K, DU, c1));
    const vPrime = decompressPoly(DV, byteDecode(DV, c2));
    const sHat = byteDecodeVec(K, 12, dkPke);
    const w = polySub(vPrime, nttInv(dotNTT(sHat, nttVec(uPrime))));
    return byteEncode(1, compressPoly(1, w));
  }

  // --- ML-KEM-512 Internal API ---

  function keyGenInternal(d, z) {
    if (!(d instanceof Uint8Array) || d.length !== 32 || !(z instanceof Uint8Array) || z.length !== 32) {
      throw new Error('Seeds d and z must each be exactly 32 bytes');
    }
    const [ekPke, dkPke] = kpkeKeyGen(d);
    const ek = ekPke;
    const dk = concatBytes(dkPke, ek, H(ek), z);
    return { ek, dk };
  }

  function encapsInternal(ek, m) {
    if (!(m instanceof Uint8Array) || m.length !== 32) {
      throw new Error('Randomness m must be exactly 32 bytes');
    }
    const digest = new KeccakSponge(72, 0x06).absorb(m).absorb(H(ek)).squeeze(64);
    const kShared = digest.slice(0, 32);
    const r = digest.slice(32, 64);
    digest.fill(0);
    try {
      const ct = kpkeEncrypt(ek, m, r);
      return { ss: kShared, ct };
    } finally {
      r.fill(0);
    }
  }

  function decapsInternal(dk, c) {
    const dkPke = dk.subarray(0, 384 * K);
    const ekPke = dk.subarray(384 * K, 768 * K + 32);
    const h = dk.subarray(768 * K + 32, 768 * K + 64);
    const z = dk.subarray(768 * K + 64, 768 * K + 96);

    const mPrime = kpkeDecrypt(dkPke, c);
    const digest = new KeccakSponge(72, 0x06).absorb(mPrime).absorb(h).squeeze(64);
    const kPrime = digest.slice(0, 32);
    const rPrime = digest.slice(32, 64);
    digest.fill(0);
    const kBar = new KeccakSponge(136, 0x1f).absorb(z).absorb(c).squeeze(32);

    try {
      const cPrime = kpkeEncrypt(ekPke, mPrime, rPrime);
      const mask = (-Number(constantTimeEqual(c, cPrime))) & 0xff;
      const out = new Uint8Array(SS_SIZE);
      const invMask = (~mask) & 0xff;
      for (let i = 0; i < SS_SIZE; i++) {
        out[i] = (kPrime[i] & mask) | (kBar[i] & invMask);
      }
      return out;
    } finally {
      mPrime.fill(0);
      rPrime.fill(0);
      kPrime.fill(0);
      kBar.fill(0);
    }
  }

  // --- FIPS 203 Section 7 Input Validation ---

  function checkEncapsKey(ek) {
    if (!(ek instanceof Uint8Array) || ek.length !== EK_SIZE) return false;
    const ekPrefix = ek.subarray(0, 384 * K);
    const decoded = byteDecodeVec(K, 12, ekPrefix);
    const reencoded = byteEncodeVec(12, decoded);
    return constantTimeEqual(reencoded, ekPrefix);
  }

  function checkCiphertext(c) {
    return c instanceof Uint8Array && c.length === CT_SIZE;
  }

  function checkDecapsKey(dk) {
    if (!(dk instanceof Uint8Array) || dk.length !== DK_SIZE) return false;
    const ekPart = dk.subarray(384 * K, 768 * K + 32);
    const hStored = dk.subarray(768 * K + 32, 768 * K + 64);
    return constantTimeEqual(H(ekPart), hStored);
  }

  function checkDecapsInput(dk, c) {
    return checkCiphertext(c) && checkDecapsKey(dk);
  }

  function checkKeyPair(ek, dk, m, seed = null) {
    if (seed !== null) {
      const [d, z] = seed;
      const derived = keyGenInternal(d, z);
      if (!constantTimeEqual(derived.ek, ek) || !constantTimeEqual(derived.dk, dk)) {
        return false;
      }
    }
    if (!checkEncapsKey(ek) || !checkDecapsKey(dk)) return false;
    const { ss: kEnc, ct } = encapsInternal(ek, m);
    const kDec = decapsInternal(dk, ct);
    return constantTimeEqual(kEnc, kDec);
  }

  // --- Public ML-KEM-512 API ---

  function keyGen() {
    const d = randomBytes(32);
    const z = randomBytes(32);
    try {
      return keyGenInternal(d, z);
    } finally {
      d.fill(0);
      z.fill(0);
    }
  }

  function encaps(ek) {
    if (!checkEncapsKey(ek)) {
      throw new Error(`Invalid ${NAME} encapsulation key`);
    }
    const m = randomBytes(32);
    try {
      return encapsInternal(ek, m);
    } finally {
      m.fill(0);
    }
  }

  function decaps(dk, c) {
    if (!checkDecapsInput(dk, c)) {
      throw new Error(`Invalid ${NAME} decapsulation key or ciphertext`);
    }
    return decapsInternal(dk, c);
  }

  // --- Wire-Compatible Hybrid Authenticated Encryption (MLKEM512\x01) ---

  function _xorBytes(a, b) {
    const out = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
    return out;
  }

  function _deriveMacKey(sharedSecret, nonce) {
    return new KeccakSponge(136, 0x1f).absorb(DEM_MAC_LABEL).absorb(sharedSecret).absorb(nonce).squeeze(32);
  }

  function _deriveKeystream(sharedSecret, nonce, ptLen) {
    return new KeccakSponge(136, 0x1f).absorb(DEM_ENC_LABEL).absorb(sharedSecret).absorb(nonce).squeeze(ptLen);
  }

  function encryptBytes(ek, plaintext) {
    const pt = toBytes(plaintext);
    const { ss, ct: kemCt } = encaps(ek);
    try {
      const nonce = randomBytes(NONCE_SIZE);
      const keystream = _deriveKeystream(ss, nonce, pt.length);
      const macKey = _deriveMacKey(ss, nonce);
      try {
        const ciphertext = _xorBytes(pt, keystream);
        const tag = hmacSha3_256(macKey, concatBytes(BUNDLE_MAGIC, kemCt, nonce, ciphertext));
        return concatBytes(BUNDLE_MAGIC, kemCt, nonce, tag, ciphertext);
      } finally {
        keystream.fill(0);
        macKey.fill(0);
      }
    } finally {
      ss.fill(0);
    }
  }

  function decryptBytes(dk, bundle) {
    const data = toBytes(bundle);
    const headerLen = BUNDLE_MAGIC.length + CT_SIZE + NONCE_SIZE + TAG_SIZE;
    if (data.length < headerLen) {
      throw new Error('Encrypted bundle is truncated or invalid');
    }
    if (!constantTimeEqual(data.subarray(0, BUNDLE_MAGIC.length), BUNDLE_MAGIC)) {
      throw new Error(`Bundle header mismatch (expected ${NAME} v1 bundle)`);
    }

    let off = BUNDLE_MAGIC.length;
    const kemCt = data.subarray(off, off + CT_SIZE);
    off += CT_SIZE;
    const nonce = data.subarray(off, off + NONCE_SIZE);
    off += NONCE_SIZE;
    const tag = data.subarray(off, off + TAG_SIZE);
    off += TAG_SIZE;
    const ciphertext = data.subarray(off);

    const ss = decaps(dk, kemCt);
    try {
      // Verify authentication tag BEFORE allocating/generating keystream.
      const macKey = _deriveMacKey(ss, nonce);
      let expectedTag;
      try {
        expectedTag = hmacSha3_256(macKey, concatBytes(BUNDLE_MAGIC, kemCt, nonce, ciphertext));
      } finally {
        macKey.fill(0);
      }
      if (!constantTimeEqual(tag, expectedTag)) {
        throw new Error('Authentication failed: ciphertext or key is invalid');
      }
      const keystream = _deriveKeystream(ss, nonce, ciphertext.length);
      try {
        return _xorBytes(ciphertext, keystream);
      } finally {
        keystream.fill(0);
      }
    } finally {
      ss.fill(0);
    }
  }

  // --- Deterministic Helpers & Self-Test ---

  function deterministicSeed(tag, length = 32) {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      out[i] = (tag * 37 + i * 13 + 7) & 0xff;
    }
    return out;
  }

  function hexPrefix(data, length = 16) {
    const n = Math.min(length, data.length);
    const h = bytesToHex(data.subarray(0, n));
    return data.length > n ? `${h}...` : h;
  }

  function _arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  function runSelfTests() {
    const results = [];
    let allOk = true;
    const check = (label, cond) => {
      results.push({ label, pass: Boolean(cond) });
      if (!cond) allOk = false;
    };

    const empty = new Uint8Array(0);
    check('SHA3-256("")', bytesToHex(sha3_256(empty)) === 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a');
    check('SHA3-512("")', bytesToHex(sha3_512(empty)) === 'a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26');
    check('SHAKE128("", 32)', bytesToHex(shake128(empty, 32)) === '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26');
    check('SHAKE256("", 32)', bytesToHex(shake256(empty, 32)) === '46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762f');

    const f = new Int32Array(N);
    const g = new Int32Array(N);
    const f97 = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      f[i] = (i * 23 + 17) % Q;
      g[i] = (i * 41 + 17) % Q;
      f97[i] = (i * 97 + 17) % Q;
    }
    check('NTT^-1(NTT(f)) == f', _arraysEqual(nttInv(ntt(f)), f));
    check('NTT(NTT^-1(f)) == f', _arraysEqual(ntt(nttInv(f)), f));
    check('NTT^-1(MultiplyNTTs(NTT(f), NTT(g))) == mulRq(f, g)', _arraysEqual(nttInv(multiplyNTTs(ntt(f), ntt(g))), polyMulRq(f, g)));
    check('ByteDecode_12(ByteEncode_12(f)) == f', _arraysEqual(byteDecode(12, byteEncode(12, f97)), f97));

    const d = deterministicSeed(1, 32);
    const z = deterministicSeed(2, 32);
    const m = deterministicSeed(3, 32);
    const { ek, dk } = keyGenInternal(d, z);
    const { ss: ss1, ct } = encapsInternal(ek, m);
    const ss2 = decaps(dk, ct);
    check('sizes', ek.length === EK_SIZE && dk.length === DK_SIZE && ct.length === CT_SIZE);
    check('checkKeyPair', checkKeyPair(ek, dk, m, [d, z]));
    check('decaps == encaps', constantTimeEqual(ss1, ss2));
    const ctBad = new Uint8Array(ct);
    ctBad[0] ^= 0x01;
    const ssRej = decaps(dk, ctBad);
    check('implicit rejection == J(z || c\')', constantTimeEqual(ssRej, J(concatBytes(z, ctBad))) && !constantTimeEqual(ssRej, ss1));

    if (NAME === 'ML-KEM-512') {
      check('ACVP ss prefix', hexPrefix(ss1, 8) === '098396238802c4ab...');
      const demo = keyGenInternal(deterministicSeed(42, 32), deterministicSeed(43, 32));
      const demoEnc = encapsInternal(demo.ek, deterministicSeed(44, 32));
      check('demo K', bytesToHex(demoEnc.ss) === '655d4396807f12879ae6a1e167ea1252bdea60d30e4ca6b5f00c0b05fa7cceb1');
      check('demo ek prefix', hexPrefix(demo.ek, 16) === 'c40c4c11559cf2ccb1d38cbb6e7a17dd...');
      check('demo dk prefix', hexPrefix(demo.dk, 16) === 'a29970641c966800cf49c0360c6b6af5...');
      check('demo ct prefix', hexPrefix(demoEnc.ct, 16) === '7689bc3cf84c0a41794bdea0859bfbe2...');
    }

    const pair = keyGen();
    const msg = textEncoder.encode(`Post-quantum ${NAME} authenticated encryption test payload!`);
    const bundle = encryptBytes(pair.ek, msg);
    const recovered = decryptBytes(pair.dk, bundle);
    check('hybrid round-trip', constantTimeEqual(recovered, msg));

    const tampered = new Uint8Array(bundle);
    tampered[tampered.length - 1] ^= 0xff;
    let tamperRejected = false;
    try {
      decryptBytes(pair.dk, tampered);
    } catch {
      tamperRejected = true;
    }
    check('hybrid tamper rejection', tamperRejected);

    return { ok: allOk, results };
  }


    return {
    // Metadata & Constants
    NAME,
    SECURITY_CATEGORY,
    REQUIRED_RBG_STRENGTH,
    N,
    Q,
    ZETA,
    INV128,
    K,
    ETA1,
    ETA2,
    DU,
    DV,
    EK_PKE_SIZE,
    DK_PKE_SIZE,
    EK_SIZE,
    DK_SIZE,
    C1_SIZE,
    C2_SIZE,
    CT_SIZE,
    SS_SIZE,
    BUNDLE_MAGIC,
    NONCE_SIZE,
    TAG_SIZE,
    ZETA_BIT_REV7,
    ZETA_2_BIT_REV7_PLUS1,

    // FIPS 202
    KeccakSponge,
    keccakF1600,
    sha3_256,
    sha3_512,
    shake128,
    shake256,
    hmacSha3_256,

    // Primitives & Algebra
    modQ,
    modDist,
    H,
    J,
    G,
    prf,
    bitsToBytes,
    bytesToBits,
    compress,
    decompress,
    compressPoly,
    decompressPoly,
    compressVec,
    decompressVec,
    byteEncode,
    byteDecode,
    byteEncodeVec,
    byteDecodeVec,
    sampleNTT,
    samplePolyCBD,
    polyAdd,
    polySub,
    polyVecAdd,
    polyMulRq,
    ntt,
    nttInv,
    baseCaseMultiply,
    multiplyNTTs,
    nttVec,
    nttInvVec,
    dotNTT,
    matVecMulNTT,
    matTransposeVecMulNTT,

    // K-PKE & ML-KEM-512
    kpkeGenMatrix,
    kpkeKeyGen,
    kpkeEncrypt,
    kpkeDecrypt,
    keyGenInternal,
    encapsInternal,
    decapsInternal,
    checkEncapsKey,
    checkCiphertext,
    checkDecapsKey,
    checkDecapsInput,
    checkKeyPair,
    keyGen,
    encaps,
    decaps,

    // Hybrid DEM
    encryptBytes,
    decryptBytes,

    // Helpers
    bytesToHex,
    constantTimeEqual,
    deterministicSeed,
    hexPrefix,
    runSelfTests
    };
  }

  const PARAMS_512 = Object.freeze({
    name: 'ML-KEM-512',
    securityCategory: 1,
    requiredRbgStrength: 128,
    k: 2,
    eta1: 3,
    eta2: 2,
    du: 10,
    dv: 4,
    bundleMagic: new Uint8Array([0x4d, 0x4c, 0x4b, 0x45, 0x4d, 0x35, 0x31, 0x32, 0x01]) // "MLKEM512\x01"
  });

  const PARAMS_768 = Object.freeze({
    name: 'ML-KEM-768',
    securityCategory: 3,
    requiredRbgStrength: 192,
    k: 3,
    eta1: 2,
    eta2: 2,
    du: 10,
    dv: 4,
    bundleMagic: new Uint8Array([0x4d, 0x4c, 0x4b, 0x45, 0x4d, 0x37, 0x36, 0x38, 0x01]) // "MLKEM768\x01"
  });

  const MLKEM512 = createMLKEM(PARAMS_512);
  const MLKEM768 = createMLKEM(PARAMS_768);

  const api = {
    createMLKEM,
    MLKEM512,
    MLKEM768,
    PARAMS_512,
    PARAMS_768
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MLKEM = api;
    root.MLKEM512 = MLKEM512;
    root.MLKEM768 = MLKEM768;
  }
})(typeof window !== 'undefined' ? window : globalThis);
