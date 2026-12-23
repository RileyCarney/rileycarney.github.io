/**
 * rc-typing Pure-JS Cryptography, Canonical JSON, Merkle Tree, AES-256-GCM, and ZIP Builder.
 * Zero external dependencies. Works identically on file://, http(s)://, and Node.js.
 */
(function (root) {
  'use strict';

  // --- Byte & Encoding Helpers ---

  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8');

  function utf8Encode(str) {
    return textEncoder.encode(String(str));
  }

  function utf8Decode(bytes) {
    return textDecoder.decode(bytes);
  }

  function concatBytes(...arrays) {
    let total = 0;
    for (const a of arrays) total += a.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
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

  function hexToBytes(hex) {
    if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
      throw new Error('Invalid hex string');
    }
    const out = new Uint8Array(hex.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function b64Encode(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    if (typeof btoa === 'function') {
      return btoa(binary);
    }
    return Buffer.from(bytes).toString('base64');
  }

  function b64Decode(str) {
    const cleaned = String(str).replace(/\s+/g, '');
    if (typeof atob === 'function') {
      const binary = atob(cleaned);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }

  function b64urlEncode(bytes) {
    return b64Encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlDecode(str) {
    let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const pad = s.length % 4;
    if (pad === 2) s += '==';
    else if (pad === 3) s += '=';
    else if (pad === 1) throw new Error('Invalid base64url string');
    return b64Decode(s);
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

  function randomUUID() {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    const b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = bytesToHex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // --- SHA-256 (FIPS 180-4) ---

  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function sha256(input) {
    const data = input instanceof Uint8Array ? input : utf8Encode(input);
    const bitLen = data.length * 8;
    const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLen);
    padded.set(data);
    padded[data.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < paddedLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    outView.setUint32(0, h0, false); outView.setUint32(4, h1, false);
    outView.setUint32(8, h2, false); outView.setUint32(12, h3, false);
    outView.setUint32(16, h4, false); outView.setUint32(20, h5, false);
    outView.setUint32(24, h6, false); outView.setUint32(28, h7, false);
    return out;
  }

  function sha256Hex(input) {
    return bytesToHex(sha256(input));
  }

  // --- HMAC-SHA256 & PBKDF2-HMAC-SHA256 (RFC 2104 / RFC 8018) ---

  function hmacSha256(key, data) {
    const keyBytes = key instanceof Uint8Array ? key : utf8Encode(key);
    const msgBytes = data instanceof Uint8Array ? data : utf8Encode(data);
    const blockSize = 64;
    const k = new Uint8Array(blockSize);
    if (keyBytes.length > blockSize) {
      k.set(sha256(keyBytes));
    } else {
      k.set(keyBytes);
    }
    const oKeyPad = new Uint8Array(blockSize);
    const iKeyPad = new Uint8Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
      oKeyPad[i] = k[i] ^ 0x5c;
      iKeyPad[i] = k[i] ^ 0x36;
    }
    const inner = sha256(concatBytes(iKeyPad, msgBytes));
    return sha256(concatBytes(oKeyPad, inner));
  }

  // --- HKDF-SHA256 (RFC 5869) ---

  function hkdfExtractSha256(salt, ikm) {
    const ikmBytes = ikm instanceof Uint8Array ? ikm : utf8Encode(ikm);
    const saltBytes = (salt == null || salt.length === 0)
      ? new Uint8Array(32)
      : (salt instanceof Uint8Array ? salt : utf8Encode(salt));
    return hmacSha256(saltBytes, ikmBytes);
  }

  function hkdfExpandSha256(prk, info, length = 32) {
    const hashLen = 32;
    if (!Number.isInteger(length) || length < 1 || length > 255 * hashLen) {
      throw new Error('HKDF-SHA256 output length must be between 1 and ' + (255 * hashLen));
    }
    const prkBytes = prk instanceof Uint8Array ? prk : utf8Encode(prk);
    const infoBytes = (info == null)
      ? new Uint8Array(0)
      : (info instanceof Uint8Array ? info : utf8Encode(info));
    const n = Math.ceil(length / hashLen);
    const okm = new Uint8Array(n * hashLen);
    let prev = new Uint8Array(0);
    for (let i = 1; i <= n; i++) {
      const input = new Uint8Array(prev.length + infoBytes.length + 1);
      input.set(prev, 0);
      input.set(infoBytes, prev.length);
      input[prev.length + infoBytes.length] = i;
      prev = hmacSha256(prkBytes, input);
      okm.set(prev, (i - 1) * hashLen);
    }
    prev.fill(0);
    return okm.slice(0, length);
  }

  function hkdfSha256(ikm, salt, info, length = 32) {
    const prk = hkdfExtractSha256(salt, ikm);
    try {
      return hkdfExpandSha256(prk, info, length);
    } finally {
      prk.fill(0);
    }
  }

  function pbkdf2Sha256(password, salt, iterations = 100000, keyLen = 32) {
    if (!Number.isInteger(iterations) || iterations < 1) {
      throw new Error('PBKDF2 iterations must be a positive integer');
    }
    if (!Number.isInteger(keyLen) || keyLen < 1) {
      throw new Error('PBKDF2 keyLen must be a positive integer');
    }
    const passBytes = password instanceof Uint8Array ? password : utf8Encode(password);
    const saltBytes = salt instanceof Uint8Array ? salt : utf8Encode(salt);
    const hLen = 32;
    const blocks = Math.ceil(keyLen / hLen);
    const dk = new Uint8Array(blocks * hLen);

    // Precompute HMAC inner/outer key pads once for speed
    const blockSize = 64;
    const k = new Uint8Array(blockSize);
    if (passBytes.length > blockSize) {
      k.set(sha256(passBytes));
    } else {
      k.set(passBytes);
    }
    const oKeyPad = new Uint8Array(blockSize);
    const iKeyPad = new Uint8Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
      oKeyPad[i] = k[i] ^ 0x5c;
      iKeyPad[i] = k[i] ^ 0x36;
    }

    const innerBuf = new Uint8Array(blockSize + hLen);
    innerBuf.set(iKeyPad, 0);
    const outerBuf = new Uint8Array(blockSize + hLen);
    outerBuf.set(oKeyPad, 0);

    for (let b = 1; b <= blocks; b++) {
      const saltBlock = new Uint8Array(saltBytes.length + 4);
      saltBlock.set(saltBytes, 0);
      saltBlock[saltBytes.length] = (b >>> 24) & 0xff;
      saltBlock[saltBytes.length + 1] = (b >>> 16) & 0xff;
      saltBlock[saltBytes.length + 2] = (b >>> 8) & 0xff;
      saltBlock[saltBytes.length + 3] = b & 0xff;

      let u = hmacSha256(passBytes, saltBlock);
      const t = new Uint8Array(u);
      for (let i = 1; i < iterations; i++) {
        innerBuf.set(u, blockSize);
        const innerHash = sha256(innerBuf);
        outerBuf.set(innerHash, blockSize);
        u = sha256(outerBuf);
        for (let j = 0; j < hLen; j++) {
          t[j] ^= u[j];
        }
      }
      dk.set(t, (b - 1) * hLen);
    }
    return dk.slice(0, keyLen);
  }

  // --- SHA-512 (FIPS 180-4, BigInt) ---

  const MASK64 = 0xffffffffffffffffn;
  const SHA512_K = [
    0x428a2f98d728ae22n, 0x7137449123ef65cdn, 0xb5c0fbcfec4d3b2fn, 0xe9b5dba58189dbbcn,
    0x3956c25bf348b538n, 0x59f111f1b605d019n, 0x923f82a4af194f9bn, 0xab1c5ed5da6d8118n,
    0xd807aa98a3030242n, 0x12835b0145706fben, 0x243185be4ee4b28cn, 0x550c7dc3d5ffb4e2n,
    0x72be5d74f27b896fn, 0x80deb1fe3b1696b1n, 0x9bdc06a725c71235n, 0xc19bf174cf692694n,
    0xe49b69c19ef14ad2n, 0xefbe4786384f25e3n, 0x0fc19dc68b8cd5b5n, 0x240ca1cc77ac9c65n,
    0x2de92c6f592b0275n, 0x4a7484aa6ea6e483n, 0x5cb0a9dcbd41fbd4n, 0x76f988da831153b5n,
    0x983e5152ee66dfabn, 0xa831c66d2db43210n, 0xb00327c898fb213fn, 0xbf597fc7beef0ee4n,
    0xc6e00bf33da88fc2n, 0xd5a79147930aa725n, 0x06ca6351e003826fn, 0x142929670a0e6e70n,
    0x27b70a8546d22ffcn, 0x2e1b21385c26c926n, 0x4d2c6dfc5ac42aedn, 0x53380d139d95b3dfn,
    0x650a73548baf63den, 0x766a0abb3c77b2a8n, 0x81c2c92e47edaee6n, 0x92722c851482353bn,
    0xa2bfe8a14cf10364n, 0xa81a664bbc423001n, 0xc24b8b70d0f89791n, 0xc76c51a30654be30n,
    0xd192e819d6ef5218n, 0xd69906245565a910n, 0xf40e35855771202an, 0x106aa07032bbd1b8n,
    0x19a4c116b8d2d0c8n, 0x1e376c085141ab53n, 0x2748774cdf8eeb99n, 0x34b0bcb5e19b48a8n,
    0x391c0cb3c5c95a63n, 0x4ed8aa4ae3418acbn, 0x5b9cca4f7763e373n, 0x682e6ff3d6b2b8a3n,
    0x748f82ee5defb2fcn, 0x78a5636f43172f60n, 0x84c87814a1f0ab72n, 0x8cc702081a6439ecn,
    0x90befffa23631e28n, 0xa4506cebde82bde9n, 0xbef9a3f7b2c67915n, 0xc67178f2e372532bn,
    0xca273eceea26619cn, 0xd186b8c721c0c207n, 0xeada7dd6cde0eb1en, 0xf57d4f7fee6ed178n,
    0x06f067aa72176fban, 0x0a637dc5a2c898a6n, 0x113f9804bef90daen, 0x1b710b35131c471bn,
    0x28db77f523047d84n, 0x32caab7b40c72493n, 0x3c9ebe0a15c9bebcn, 0x431d67c49c100d4cn,
    0x4cc5d4becb3e42b6n, 0x597f299cfc657e2an, 0x5fcb6fab3ad6faecn, 0x6c44198c4a475817n
  ];

  function rotr64(x, n) {
    return ((x >> BigInt(n)) | (x << BigInt(64 - n))) & MASK64;
  }

  function sha512(input) {
    const data = input instanceof Uint8Array ? input : utf8Encode(input);
    const bitLen = BigInt(data.length) * 8n;
    const paddedLen = Math.ceil((data.length + 17) / 128) * 128;
    const padded = new Uint8Array(paddedLen);
    padded.set(data);
    padded[data.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setBigUint64(paddedLen - 16, bitLen >> 64n, false);
    view.setBigUint64(paddedLen - 8, bitLen & MASK64, false);

    let h0 = 0x6a09e667f3bcc908n;
    let h1 = 0xbb67ae8584caa73bn;
    let h2 = 0x3c6ef372fe94f82bn;
    let h3 = 0xa54ff53a5f1d36f1n;
    let h4 = 0x510e527fade682d1n;
    let h5 = 0x9b05688c2b3e6c1fn;
    let h6 = 0x1f83d9abfb41bd6bn;
    let h7 = 0x5be0cd19137e2179n;

    const w = new Array(80);
    for (let offset = 0; offset < paddedLen; offset += 128) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getBigUint64(offset + i * 8, false);
      }
      for (let i = 16; i < 80; i++) {
        const s0 = rotr64(w[i - 15], 1) ^ rotr64(w[i - 15], 8) ^ (w[i - 15] >> 7n);
        const s1 = rotr64(w[i - 2], 19) ^ rotr64(w[i - 2], 61) ^ (w[i - 2] >> 6n);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & MASK64;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 80; i++) {
        const S1 = rotr64(e, 14) ^ rotr64(e, 18) ^ rotr64(e, 41);
        const ch = (e & f) ^ ((~e & MASK64) & g);
        const temp1 = (h + S1 + ch + SHA512_K[i] + w[i]) & MASK64;
        const S0 = rotr64(a, 28) ^ rotr64(a, 34) ^ rotr64(a, 39);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) & MASK64;

        h = g; g = f; f = e; e = (d + temp1) & MASK64;
        d = c; c = b; b = a; a = (temp1 + temp2) & MASK64;
      }

      h0 = (h0 + a) & MASK64; h1 = (h1 + b) & MASK64; h2 = (h2 + c) & MASK64; h3 = (h3 + d) & MASK64;
      h4 = (h4 + e) & MASK64; h5 = (h5 + f) & MASK64; h6 = (h6 + g) & MASK64; h7 = (h7 + h) & MASK64;
    }

    const out = new Uint8Array(64);
    const outView = new DataView(out.buffer);
    outView.setBigUint64(0, h0, false); outView.setBigUint64(8, h1, false);
    outView.setBigUint64(16, h2, false); outView.setBigUint64(24, h3, false);
    outView.setBigUint64(32, h4, false); outView.setBigUint64(40, h5, false);
    outView.setBigUint64(48, h6, false); outView.setBigUint64(56, h7, false);
    return out;
  }

  // --- RFC 8785 Canonical JSON (matches rctyping_common/canonical.py) ---

  const MAX_CANONICAL_DEPTH = 64;
  const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function hasUnsafeKeys(item, depth = 0) {
    if (depth > MAX_CANONICAL_DEPTH) {
      throw new Error('Maximum JSON nesting depth exceeded');
    }
    if (item === null || typeof item !== 'object') return false;
    if (Array.isArray(item)) {
      for (let i = 0; i < item.length; i++) {
        if (hasUnsafeKeys(item[i], depth + 1)) return true;
      }
      return false;
    }
    const keys = Object.keys(item);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (UNSAFE_OBJECT_KEYS.has(k)) return true;
      if (hasUnsafeKeys(item[k], depth + 1)) return true;
    }
    return false;
  }

  function _normalizeCanonical(item, depth = 0) {
    if (depth > MAX_CANONICAL_DEPTH) {
      throw new Error('Maximum canonical JSON nesting depth exceeded');
    }
    if (item === null || item === undefined) return null;
    if (typeof item === 'boolean' || typeof item === 'string') return item;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) {
        throw new Error(`Non-finite number not permitted in canonical JSON: ${item}`);
      }
      if (Object.is(item, -0)) return 0;
      if (Number.isInteger(item)) return item;
      return Number(item.toFixed(10));
    }
    if (Array.isArray(item)) {
      return item.map(el => _normalizeCanonical(el, depth + 1));
    }
    if (typeof item === 'object') {
      const keys = Object.keys(item).sort();
      const sorted = Object.create(null);
      for (const k of keys) {
        if (item[k] !== undefined) {
          sorted[k] = _normalizeCanonical(item[k], depth + 1);
        }
      }
      return sorted;
    }
    throw new Error(`Unsupported type for canonical JSON: ${typeof item}`);
  }

  function canonicalJsonString(data) {
    return JSON.stringify(_normalizeCanonical(data));
  }

  function canonicalJsonBytes(data) {
    return utf8Encode(canonicalJsonString(data));
  }

  function canonicalJsonHash(data) {
    return sha256Hex(canonicalJsonBytes(data));
  }

  // --- RFC 8032 Ed25519 (Pure JS BigInt) ---

  const ED_P = (1n << 255n) - 19n;
  const ED_L = (1n << 252n) + 27742317777372353535851937790883648493n;

  function edMod(a, m = ED_P) {
    const r = a % m;
    return r >= 0n ? r : r + m;
  }

  function edPowMod(base, exp, m = ED_P) {
    let result = 1n;
    let b = edMod(base, m);
    let e = exp;
    while (e > 0n) {
      if (e & 1n) result = (result * b) % m;
      e >>= 1n;
      b = (b * b) % m;
    }
    return result;
  }

  function edInv(a) {
    return edPowMod(a, ED_P - 2n, ED_P);
  }

  const ED_D = edMod(-121665n * edInv(121666n));
  const ED_I = edPowMod(2n, (ED_P - 1n) / 4n);
  const ED_BY = edMod(4n * edInv(5n));
  const ED_BX = 15112221349535400772501151409588531511454012693041857206046113283949847762202n;
  const ED_B = [ED_BX, ED_BY, 1n, edMod(ED_BX * ED_BY)];
  const ED_ZERO = [0n, 1n, 1n, 0n];

  function edPointAdd(P, Q) {
    const [X1, Y1, Z1, T1] = P;
    const [X2, Y2, Z2, T2] = Q;
    const A = edMod((Y1 - X1) * (Y2 - X2));
    const B = edMod((Y1 + X1) * (Y2 + X2));
    const C = edMod(2n * T1 * T2 * ED_D);
    const D = edMod(2n * Z1 * Z2);
    const E = edMod(B - A);
    const F = edMod(D - C);
    const G = edMod(D + C);
    const H = edMod(B + A);
    return [edMod(E * F), edMod(G * H), edMod(F * G), edMod(E * H)];
  }

  function edPointMul(P, s) {
    let Q = ED_ZERO;
    let R = P;
    let k = s;
    while (k > 0n) {
      if (k & 1n) Q = edPointAdd(Q, R);
      R = edPointAdd(R, R);
      k >>= 1n;
    }
    return Q;
  }

  function edPointEqual(P, Q) {
    if (edMod(P[0] * Q[2] - Q[0] * P[2]) !== 0n) return false;
    if (edMod(P[1] * Q[2] - Q[1] * P[2]) !== 0n) return false;
    return true;
  }

  function bytesToLEBigInt(bytes) {
    let val = 0n;
    for (let i = bytes.length - 1; i >= 0; i--) {
      val = (val << 8n) | BigInt(bytes[i]);
    }
    return val;
  }

  function bigIntToLEBytes(val, len = 32) {
    const out = new Uint8Array(len);
    let v = val;
    for (let i = 0; i < len; i++) {
      out[i] = Number(v & 0xffn);
      v >>= 8n;
    }
    return out;
  }

  function edEncodePoint(P) {
    const zinv = edInv(P[2]);
    const x = edMod(P[0] * zinv);
    const y = edMod(P[1] * zinv);
    const out = bigIntToLEBytes(y, 32);
    if (x & 1n) out[31] |= 0x80;
    return out;
  }

  function edDecodePoint(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
      throw new Error('Invalid Ed25519 point length');
    }
    const sign = (bytes[31] & 0x80) !== 0;
    const copy = new Uint8Array(bytes);
    copy[31] &= 0x7f;
    const y = bytesToLEBigInt(copy);
    if (y >= ED_P) throw new Error('Invalid Ed25519 y coordinate');

    const y2 = edMod(y * y);
    const u = edMod(y2 - 1n);
    const v = edMod(ED_D * y2 + 1n);
    const x2 = edMod(u * edInv(v));
    let x = edPowMod(x2, (ED_P + 3n) / 8n);
    if (edMod(x * x - x2) !== 0n) {
      x = edMod(x * ED_I);
    }
    if (edMod(x * x - x2) !== 0n) {
      throw new Error('Point is not on Ed25519 curve');
    }
    if (x === 0n && sign) {
      throw new Error('Invalid Ed25519 point encoding (x=0, sign=1)');
    }
    if ((x & 1n) !== (sign ? 1n : 0n)) {
      x = ED_P - x;
    }
    return [x, y, 1n, edMod(x * y)];
  }

  function _edExpandSeed(privateKey32) {
    if (!(privateKey32 instanceof Uint8Array) || privateKey32.length !== 32) {
      throw new Error('Ed25519 private key must be 32 bytes');
    }
    const h = sha512(privateKey32);
    const clamped = h.slice(0, 32);
    clamped[0] &= 248;
    clamped[31] &= 127;
    clamped[31] |= 64;
    const a = bytesToLEBigInt(clamped);
    const prefix = h.slice(32, 64);
    return { a, prefix };
  }

  function ed25519GetPublicKey(privateKey32) {
    const { a } = _edExpandSeed(privateKey32);
    return edEncodePoint(edPointMul(ED_B, a));
  }

  function ed25519GenerateKeypair() {
    const privateKey = randomBytes(32);
    const publicKey = ed25519GetPublicKey(privateKey);
    return { privateKey, publicKey };
  }

  function ed25519Sign(message, privateKey32) {
    const msg = message instanceof Uint8Array ? message : utf8Encode(message);
    const { a, prefix } = _edExpandSeed(privateKey32);
    const A = edEncodePoint(edPointMul(ED_B, a));
    const r = edMod(bytesToLEBigInt(sha512(concatBytes(prefix, msg))), ED_L);
    const R = edEncodePoint(edPointMul(ED_B, r));
    const k = edMod(bytesToLEBigInt(sha512(concatBytes(R, A, msg))), ED_L);
    const S = edMod(r + k * a, ED_L);
    return concatBytes(R, bigIntToLEBytes(S, 32));
  }

  function edIsSmallOrder(P) {
    return edPointEqual(edPointMul(P, 8n), ED_ZERO);
  }

  function ed25519Verify(signature64, message, publicKey32) {
    try {
      if (!(signature64 instanceof Uint8Array) || signature64.length !== 64) return false;
      if (!(publicKey32 instanceof Uint8Array) || publicKey32.length !== 32) return false;
      const msg = message instanceof Uint8Array ? message : utf8Encode(message);
      const RBytes = signature64.slice(0, 32);
      const SBytes = signature64.slice(32, 64);
      const S = bytesToLEBigInt(SBytes);
      if (S >= ED_L) return false;

      const A = edDecodePoint(publicKey32);
      if (edIsSmallOrder(A)) return false;
      const R = edDecodePoint(RBytes);
      if (edIsSmallOrder(R)) return false;
      const k = edMod(bytesToLEBigInt(sha512(concatBytes(RBytes, publicKey32, msg))), ED_L);

      const lhs = edPointMul(ED_B, S);
      const rhs = edPointAdd(R, edPointMul(A, k));
      return edPointEqual(lhs, rhs);
    } catch {
      return false;
    }
  }

  const ED25519_SPKI_PREFIX = new Uint8Array([
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00
  ]);

  function ed25519PublicKeyToPem(publicKey32) {
    const der = concatBytes(ED25519_SPKI_PREFIX, publicKey32);
    const b64 = b64Encode(der);
    const lines = b64.match(/.{1,64}/g) || [];
    return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----\n`;
  }

  function ed25519PublicKeyFromPem(pemStr) {
    const cleaned = String(pemStr)
      .replace(/-----BEGIN PUBLIC KEY-----/g, '')
      .replace(/-----END PUBLIC KEY-----/g, '')
      .replace(/\s+/g, '');
    const der = b64Decode(cleaned);
    if (der.length !== 44) {
      throw new Error('Provided PEM is not an Ed25519 public key');
    }
    for (let i = 0; i < ED25519_SPKI_PREFIX.length; i++) {
      if (der[i] !== ED25519_SPKI_PREFIX[i]) {
        throw new Error('Provided PEM is not an Ed25519 public key');
      }
    }
    return der.slice(12);
  }

  function ed25519ParsePublicKey(keyStr) {
    const trimmed = String(keyStr || '').trim();
    if (trimmed.startsWith('-----BEGIN')) {
      return ed25519PublicKeyFromPem(trimmed);
    }
    const raw = b64urlDecode(trimmed);
    if (raw.length !== 32) {
      throw new Error('Ed25519 raw public key must be 32 bytes');
    }
    return raw;
  }

  function calculateKeyId(publicKey32) {
    return sha256Hex(publicKey32);
  }

  // --- RFC 6962 Merkle Tree ---

  function _largestPow2LessThan(n) {
    if (n < 2) return 0;
    let k = 1;
    while ((k << 1) < n) k <<= 1;
    return k;
  }

  function merkleLeafHash(data) {
    const bytes = data instanceof Uint8Array ? data : utf8Encode(data);
    return sha256(concatBytes(new Uint8Array([0x00]), bytes));
  }

  function merkleNodeHash(left, right) {
    return sha256(concatBytes(new Uint8Array([0x01]), left, right));
  }

  class MerkleTree {
    constructor(leaves = [], leafHashes = null) {
      if (leafHashes) {
        this.leafHashes = leafHashes.map(h => (typeof h === 'string' ? hexToBytes(h) : h));
      } else {
        this.leafHashes = leaves.map(l => merkleLeafHash(l));
      }
      this._cache = new Map();
    }

    get size() {
      return this.leafHashes.length;
    }

    append(data) {
      const idx = this.leafHashes.length;
      this.leafHashes.push(merkleLeafHash(data));
      return idx;
    }

    rootHash() {
      if (this.leafHashes.length === 0) return sha256(new Uint8Array(0));
      return this._subRoot(0, this.leafHashes.length);
    }

    rootHex() {
      return bytesToHex(this.rootHash());
    }

    _subRoot(start, end) {
      const n = end - start;
      if (n === 0) return sha256(new Uint8Array(0));
      if (n === 1) return this.leafHashes[start];
      const key = `${start}:${end}`;
      if (this._cache.has(key)) return this._cache.get(key);
      const k = _largestPow2LessThan(n);
      const left = this._subRoot(start, start + k);
      const right = this._subRoot(start + k, end);
      const res = merkleNodeHash(left, right);
      this._cache.set(key, res);
      return res;
    }

    getInclusionProof(m) {
      const n = this.leafHashes.length;
      if (m < 0 || m >= n) throw new Error(`Leaf index ${m} out of bounds for tree size ${n}`);
      return this._subPath(m, 0, n).map(bytesToHex);
    }

    _subPath(m, start, end) {
      const n = end - start;
      if (n <= 1) return [];
      const k = _largestPow2LessThan(n);
      const split = start + k;
      if (m < split) {
        return [...this._subPath(m, start, split), this._subRoot(split, end)];
      }
      return [...this._subPath(m, split, end), this._subRoot(start, split)];
    }

    getConsistencyProof(m) {
      const n = this.leafHashes.length;
      if (m < 0 || m > n) throw new Error(`Prior tree size ${m} out of bounds for current size ${n}`);
      if (m === 0 || m === n) return [];
      return this._subConsistency(m, 0, n, true).map(bytesToHex);
    }

    _subConsistency(m, start, end, isRoot) {
      const n = end - start;
      if (m === n) return isRoot ? [] : [this._subRoot(start, end)];
      const k = _largestPow2LessThan(n);
      const split = start + k;
      if (m <= k) {
        return [...this._subConsistency(m, start, split, isRoot), this._subRoot(split, end)];
      }
      return [...this._subConsistency(m - k, split, end, false), this._subRoot(start, split)];
    }
  }

  function verifyInclusionProof(leafData, leafIndex, treeSize, auditPath, expectedRootHex) {
    if (typeof expectedRootHex !== 'string' || !Array.isArray(auditPath)) return false;
    if (!Number.isInteger(leafIndex) || !Number.isInteger(treeSize)) return false;
    if (leafIndex < 0 || leafIndex >= treeSize) return false;
    try {
      if (hexToBytes(expectedRootHex).length !== 32) return false;
    } catch {
      return false;
    }
    if (treeSize === 1) {
      return auditPath.length === 0 && bytesToHex(merkleLeafHash(leafData)).toLowerCase() === expectedRootHex.toLowerCase();
    }
    let fn = leafIndex;
    let sn = treeSize - 1;
    let r0 = merkleLeafHash(leafData);

    for (const p of auditPath) {
      let sibling;
      try {
        sibling = typeof p === 'string' ? hexToBytes(p) : p;
      } catch {
        return false;
      }
      if (!(sibling instanceof Uint8Array) || sibling.length !== 32) return false;
      if (sn === 0) return false;
      if ((fn & 1) || (fn === sn)) {
        r0 = merkleNodeHash(sibling, r0);
        while (!(fn & 1) && fn !== 0) {
          fn >>= 1;
          sn >>= 1;
        }
      } else {
        r0 = merkleNodeHash(r0, sibling);
      }
      fn >>= 1;
      sn >>= 1;
    }
    return sn === 0 && bytesToHex(r0).toLowerCase() === expectedRootHex.toLowerCase();
  }

  function verifyConsistencyProof(priorSize, currentSize, priorRootHex, currentRootHex, consistencyPath) {
    if (typeof priorRootHex !== 'string' || typeof currentRootHex !== 'string' || !Array.isArray(consistencyPath)) return false;
    if (!Number.isInteger(priorSize) || !Number.isInteger(currentSize)) return false;
    if (priorSize < 0 || currentSize < 0) return false;
    if (priorSize === 0) return consistencyPath.length === 0;
    try {
      if (hexToBytes(priorRootHex).length !== 32 || hexToBytes(currentRootHex).length !== 32) return false;
    } catch {
      return false;
    }
    if (priorSize === currentSize) {
      return priorRootHex.toLowerCase() === currentRootHex.toLowerCase() && consistencyPath.length === 0;
    }
    if (priorSize > currentSize) return false;

    let path;
    try {
      path = consistencyPath.map(p => (typeof p === 'string' ? hexToBytes(p) : p));
    } catch {
      return false;
    }
    if (path.length === 0) return false;
    if (path.some(node => !(node instanceof Uint8Array) || node.length !== 32)) return false;

    let fn = priorSize - 1;
    let sn = currentSize - 1;
    while ((fn & 1) !== 0) {
      fn >>= 1;
      sn >>= 1;
    }

    let pathIdx = 0;
    let fr, sr;
    if (fn === 0) {
      try {
        fr = hexToBytes(priorRootHex);
        sr = hexToBytes(priorRootHex);
      } catch {
        return false;
      }
    } else {
      fr = path[pathIdx];
      sr = path[pathIdx];
      pathIdx += 1;
    }

    for (let i = pathIdx; i < path.length; i++) {
      const c = path[i];
      if (sn === 0) return false;
      if ((fn & 1) || (fn === sn)) {
        fr = merkleNodeHash(c, fr);
        sr = merkleNodeHash(c, sr);
        while (!(fn & 1) && fn !== 0) {
          fn >>= 1;
          sn >>= 1;
        }
      } else {
        sr = merkleNodeHash(sr, c);
      }
      fn >>= 1;
      sn >>= 1;
    }
    return sn === 0
      && bytesToHex(fr).toLowerCase() === priorRootHex.toLowerCase()
      && bytesToHex(sr).toLowerCase() === currentRootHex.toLowerCase();
  }

  // --- Pure-JS AES-256-GCM (NIST SP 800-38D) ---

  const AES_SBOX = new Uint8Array([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
  ]);

  const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80];

  function xtime(a) {
    return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
  }

  function aes256ExpandKey(key32) {
    if (!(key32 instanceof Uint8Array) || key32.length !== 32) {
      throw new Error('AES-256 key must be 32 bytes');
    }
    const w = new Uint8Array(240); // 15 round keys * 16 bytes
    w.set(key32);
    let rconIdx = 0;
    for (let i = 32; i < 240; i += 4) {
      let t0 = w[i - 4], t1 = w[i - 3], t2 = w[i - 2], t3 = w[i - 1];
      if (i % 32 === 0) {
        const tmp = t0;
        t0 = AES_SBOX[t1] ^ AES_RCON[rconIdx++];
        t1 = AES_SBOX[t2];
        t2 = AES_SBOX[t3];
        t3 = AES_SBOX[tmp];
      } else if (i % 32 === 16) {
        t0 = AES_SBOX[t0]; t1 = AES_SBOX[t1]; t2 = AES_SBOX[t2]; t3 = AES_SBOX[t3];
      }
      w[i] = w[i - 32] ^ t0;
      w[i + 1] = w[i - 31] ^ t1;
      w[i + 2] = w[i - 30] ^ t2;
      w[i + 3] = w[i - 29] ^ t3;
    }
    return w;
  }

  function aes256EncryptBlock(roundKeys, block16) {
    const s = new Uint8Array(16);
    for (let i = 0; i < 16; i++) s[i] = block16[i] ^ roundKeys[i];

    for (let round = 1; round <= 14; round++) {
      // SubBytes
      for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];
      // ShiftRows
      let t;
      t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
      t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
      t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;

      // MixColumns (skip on final round)
      if (round < 14) {
        for (let c = 0; c < 4; c++) {
          const i = c * 4;
          const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
          const xor = a0 ^ a1 ^ a2 ^ a3;
          s[i] ^= xor ^ xtime(a0 ^ a1);
          s[i + 1] ^= xor ^ xtime(a1 ^ a2);
          s[i + 2] ^= xor ^ xtime(a2 ^ a3);
          s[i + 3] ^= xor ^ xtime(a3 ^ a0);
        }
      }

      // AddRoundKey
      const rkOff = round * 16;
      for (let i = 0; i < 16; i++) s[i] ^= roundKeys[rkOff + i];
    }
    return s;
  }

  function gf128Mul(X, Y) {
    const Z = new Uint8Array(16);
    const V = new Uint8Array(Y);
    for (let i = 0; i < 16; i++) {
      for (let bit = 7; bit >= 0; bit--) {
        if ((X[i] >> bit) & 1) {
          for (let j = 0; j < 16; j++) Z[j] ^= V[j];
        }
        const lsb = V[15] & 1;
        for (let j = 15; j > 0; j--) {
          V[j] = (V[j] >>> 1) | ((V[j - 1] & 1) << 7);
        }
        V[0] >>>= 1;
        if (lsb) V[0] ^= 0xe1;
      }
    }
    return Z;
  }

  function ghash(H, aad, ciphertext) {
    let Y = new Uint8Array(16);
    const processBlocks = (data) => {
      for (let off = 0; off < data.length; off += 16) {
        for (let i = 0; i < 16; i++) {
          Y[i] ^= (off + i < data.length) ? data[off + i] : 0;
        }
        Y = gf128Mul(Y, H);
      }
    };
    processBlocks(aad);
    processBlocks(ciphertext);

    const lenBlock = new Uint8Array(16);
    const view = new DataView(lenBlock.buffer);
    const aadBits = BigInt(aad.length) * 8n;
    const ctBits = BigInt(ciphertext.length) * 8n;
    view.setBigUint64(0, aadBits, false);
    view.setBigUint64(8, ctBits, false);
    for (let i = 0; i < 16; i++) Y[i] ^= lenBlock[i];
    return gf128Mul(Y, H);
  }

  function inc32(counter) {
    const out = new Uint8Array(counter);
    for (let i = 15; i >= 12; i--) {
      out[i] = (out[i] + 1) & 0xff;
      if (out[i] !== 0) break;
    }
    return out;
  }

  function aes256GcmEncrypt(key32, plaintext, iv12 = null, aad = new Uint8Array(0)) {
    const pt = plaintext instanceof Uint8Array ? plaintext : utf8Encode(plaintext);
    const iv = iv12 || randomBytes(12);
    if (iv.length !== 12) throw new Error('AES-256-GCM IV must be 12 bytes');

    const rk = aes256ExpandKey(key32);
    const H = aes256EncryptBlock(rk, new Uint8Array(16));
    const J0 = new Uint8Array(16);
    J0.set(iv, 0);
    J0[15] = 1;

    const ct = new Uint8Array(pt.length);
    let ctr = J0;
    for (let off = 0; off < pt.length; off += 16) {
      ctr = inc32(ctr);
      const ks = aes256EncryptBlock(rk, ctr);
      const end = Math.min(16, pt.length - off);
      for (let i = 0; i < end; i++) ct[off + i] = pt[off + i] ^ ks[i];
    }

    const S = ghash(H, aad, ct);
    const E0 = aes256EncryptBlock(rk, J0);
    const tag = new Uint8Array(16);
    for (let i = 0; i < 16; i++) tag[i] = S[i] ^ E0[i];

    return { iv, ciphertext: ct, tag };
  }

  function aes256GcmDecrypt(key32, iv12, ciphertext, tag16, aad = new Uint8Array(0)) {
    if (iv12.length !== 12) throw new Error('AES-256-GCM IV must be 12 bytes');
    if (tag16.length !== 16) throw new Error('AES-256-GCM tag must be 16 bytes');

    const rk = aes256ExpandKey(key32);
    const H = aes256EncryptBlock(rk, new Uint8Array(16));
    const J0 = new Uint8Array(16);
    J0.set(iv12, 0);
    J0[15] = 1;

    const S = ghash(H, aad, ciphertext);
    const E0 = aes256EncryptBlock(rk, J0);
    const expectedTag = new Uint8Array(16);
    for (let i = 0; i < 16; i++) expectedTag[i] = S[i] ^ E0[i];

    if (!constantTimeEqual(expectedTag, tag16)) {
      throw new Error('AES-256-GCM authentication tag mismatch');
    }

    const pt = new Uint8Array(ciphertext.length);
    let ctr = J0;
    for (let off = 0; off < ciphertext.length; off += 16) {
      ctr = inc32(ctr);
      const ks = aes256EncryptBlock(rk, ctr);
      const end = Math.min(16, ciphertext.length - off);
      for (let i = 0; i < end; i++) pt[off + i] = ciphertext[off + i] ^ ks[i];
    }
    return pt;
  }

  function encryptText(key32, plaintext) {
    const { iv, ciphertext, tag } = aes256GcmEncrypt(key32, utf8Encode(plaintext));
    return b64urlEncode(concatBytes(iv, ciphertext, tag));
  }

  function decryptText(key32, token) {
    const raw = b64urlDecode(token);
    if (raw.length < 28) throw new Error('Encrypted payload too short');
    const iv = raw.slice(0, 12);
    const tag = raw.slice(raw.length - 16);
    const ct = raw.slice(12, raw.length - 16);
    return utf8Decode(aes256GcmDecrypt(key32, iv, ct, tag));
  }

  // --- Pure-JS ZIP Archive Builder (Standard PKZIP, STORE method, UTF-8) ---

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getUTCFullYear());
    const dosTime = ((date.getUTCHours() & 0x1f) << 11)
      | ((date.getUTCMinutes() & 0x3f) << 5)
      | ((date.getUTCSeconds() >> 1) & 0x1f);
    const dosDate = (((year - 1980) & 0x7f) << 9)
      | (((date.getUTCMonth() + 1) & 0x0f) << 5)
      | (date.getUTCDate() & 0x1f);
    return { dosTime, dosDate };
  }

  function _assertSafeZipPath(pathStr) {
    if (typeof pathStr !== 'string' || !pathStr) {
      throw new Error('ZIP entry path must be a non-empty string');
    }
    if (pathStr.includes('\0') || pathStr.includes('\\') || pathStr.startsWith('/')) {
      throw new Error(`Unsafe ZIP entry path: ${pathStr}`);
    }
    const segments = pathStr.split('/').filter(Boolean);
    if (segments.some(seg => seg === '.' || seg === '..')) {
      throw new Error(`Path traversal not permitted in ZIP entry: ${pathStr}`);
    }
  }

  function buildZipArchive(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      _assertSafeZipPath(entry.path);
      const nameStr = entry.isDir && !entry.path.endsWith('/') ? `${entry.path}/` : entry.path;
      const nameBytes = utf8Encode(nameStr);
      const dataBytes = entry.isDir
        ? new Uint8Array(0)
        : (entry.content instanceof Uint8Array ? entry.content : utf8Encode(entry.content || ''));
      const crc = crc32(dataBytes);
      const { dosTime, dosDate } = dosDateTime(entry.mtime || new Date());

      // Local File Header (30 bytes + filename)
      const lfh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true); // signature
      lv.setUint16(4, 20, true);         // version needed (2.0)
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // method: STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lfh.set(nameBytes, 30);

      localParts.push(lfh, dataBytes);

      // Central Directory Header (46 bytes + filename)
      const cdh = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true); // signature
      cv.setUint16(4, 20, true);         // version made by
      cv.setUint16(6, 20, true);         // version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // method: STORE
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, entry.isDir ? 0x10 : 0, true);
      cv.setUint32(42, offset, true);
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + dataBytes.length;
    }

    const cdSize = centralParts.reduce((acc, p) => acc + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return concatBytes(...localParts, ...centralParts, eocd);
  }

  const RCCrypto = {
    utf8Encode,
    utf8Decode,
    concatBytes,
    bytesToHex,
    hexToBytes,
    b64Encode,
    b64Decode,
    b64urlEncode,
    b64urlDecode,
    constantTimeEqual,
    randomBytes,
    randomUUID,
    sha256,
    sha256Hex,
    hmacSha256,
    hkdfExtractSha256,
    hkdfExpandSha256,
    hkdfSha256,
    pbkdf2Sha256,
    sha512,
    hasUnsafeKeys,
    canonicalJsonString,
    canonicalJsonBytes,
    canonicalJsonHash,
    ed25519GenerateKeypair,
    ed25519GetPublicKey,
    ed25519Sign,
    ed25519Verify,
    ed25519PublicKeyToPem,
    ed25519PublicKeyFromPem,
    ed25519ParsePublicKey,
    calculateKeyId,
    merkleLeafHash,
    merkleNodeHash,
    MerkleTree,
    verifyInclusionProof,
    verifyConsistencyProof,
    aes256GcmEncrypt,
    aes256GcmDecrypt,
    encryptText,
    decryptText,
    crc32,
    buildZipArchive
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RCCrypto;
  }
  root.RCCrypto = RCCrypto;
})(typeof window !== 'undefined' ? window : globalThis);
