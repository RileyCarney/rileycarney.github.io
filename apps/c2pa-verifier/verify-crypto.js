/*!
 * verify-crypto.js — C2PA cryptographic verifier, hard-binding hash engine
 * with exclusion merging & streaming Blob.slice() support, cert chain trust
 * separation, and provenance timeline extraction (UMD).
 * Zero external dependencies. Uses Web Crypto API (crypto.subtle).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./cbor-cose.js'));
  } else {
    root.C2PA_VERIFY = factory(root.C2PA_CBOR);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (CBOR) {
  'use strict';

  const VERDICT = {
    VERIFIED_TRUSTED: 'VERIFIED_TRUSTED',
    CRYPTO_VALID_UNTRUSTED: 'CRYPTO_VALID_UNTRUSTED',
    INVALID_TAMPERED: 'INVALID_TAMPERED',
    NO_MANIFEST: 'NO_MANIFEST',
    UNSUPPORTED_ALG: 'UNSUPPORTED_ALG',
  };

  const AI_SOURCE_TYPES = new Set([
    'trainedAlgorithmicMedia',
    'compositeWithTrainedAlgorithmicMedia',
    'algorithmicMedia',
    'compositeSynthetic',
  ]);

  function getSubtle() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
      return globalThis.crypto.subtle;
    }
    return null;
  }

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }

  function bytesToHex(bytes) {
    const b = toUint8Array(bytes);
    let h = '';
    for (let i = 0; i < b.length; i++) h += b[i].toString(16).padStart(2, '0');
    return h;
  }

  function hexToBytes(hex) {
    const clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    const out = new Uint8Array(Math.floor(clean.length / 2));
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function constantTimeEqualHex(a, b) {
    const s1 = String(a || '').toLowerCase();
    const s2 = String(b || '').toLowerCase();
    if (s1.length !== s2.length) return false;
    let diff = 0;
    for (let i = 0; i < s1.length; i++) diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
    return diff === 0;
  }

  /**
   * Compact pure-JS incremental SHA-256 for bounded-memory Blob.slice() streaming.
   * For normal in-memory buffers we prefer hardware-accelerated crypto.subtle.digest.
   */
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function Sha256Incremental() {
    this.h = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    this.buf = new Uint8Array(64);
    this.bufLen = 0;
    this.totalBytes = 0;
    this.w = new Uint32Array(64);
  }

  Sha256Incremental.prototype._compress = function (block) {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      w[i] = ((block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3)) >>> 0;
      const s1 = (((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = this.h[0], b = this.h[1], c = this.h[2], d = this.h[3];
    let e = this.h[4], f = this.h[5], g = this.h[6], h = this.h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    this.h[0] = (this.h[0] + a) >>> 0;
    this.h[1] = (this.h[1] + b) >>> 0;
    this.h[2] = (this.h[2] + c) >>> 0;
    this.h[3] = (this.h[3] + d) >>> 0;
    this.h[4] = (this.h[4] + e) >>> 0;
    this.h[5] = (this.h[5] + f) >>> 0;
    this.h[6] = (this.h[6] + g) >>> 0;
    this.h[7] = (this.h[7] + h) >>> 0;
  };

  Sha256Incremental.prototype.update = function (chunk) {
    const data = toUint8Array(chunk);
    let off = 0;
    this.totalBytes += data.length;
    if (this.bufLen > 0) {
      const take = Math.min(64 - this.bufLen, data.length);
      this.buf.set(data.subarray(0, take), this.bufLen);
      this.bufLen += take;
      off += take;
      if (this.bufLen === 64) {
        this._compress(this.buf);
        this.bufLen = 0;
      }
    }
    while (off + 64 <= data.length) {
      this._compress(data.subarray(off, off + 64));
      off += 64;
    }
    if (off < data.length) {
      this.buf.set(data.subarray(off), 0);
      this.bufLen = data.length - off;
    }
  };

  Sha256Incremental.prototype.digest = function () {
    const bitLen = this.totalBytes * 8;
    this.buf[this.bufLen++] = 0x80;
    if (this.bufLen > 56) {
      while (this.bufLen < 64) this.buf[this.bufLen++] = 0;
      this._compress(this.buf);
      this.bufLen = 0;
    }
    while (this.bufLen < 56) this.buf[this.bufLen++] = 0;
    const hi = Math.floor(bitLen / 0x100000000);
    const lo = bitLen >>> 0;
    this.buf[56] = (hi >>> 24) & 0xff; this.buf[57] = (hi >>> 16) & 0xff;
    this.buf[58] = (hi >>> 8) & 0xff; this.buf[59] = hi & 0xff;
    this.buf[60] = (lo >>> 24) & 0xff; this.buf[61] = (lo >>> 16) & 0xff;
    this.buf[62] = (lo >>> 8) & 0xff; this.buf[63] = lo & 0xff;
    this._compress(this.buf);

    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
      out[i * 4] = (this.h[i] >>> 24) & 0xff;
      out[i * 4 + 1] = (this.h[i] >>> 16) & 0xff;
      out[i * 4 + 2] = (this.h[i] >>> 8) & 0xff;
      out[i * 4 + 3] = this.h[i] & 0xff;
    }
    return out;
  };

  function normalizeHashAlg(alg) {
    const s = String(alg || 'sha256').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'sha256' || s === 'sha2256') return 'SHA-256';
    if (s === 'sha384' || s === 'sha2384') return 'SHA-384';
    if (s === 'sha512' || s === 'sha2512') return 'SHA-512';
    return 'SHA-256';
  }

  async function digestBytes(bytes, algName) {
    const alg = normalizeHashAlg(algName);
    const subtle = getSubtle();
    const b = toUint8Array(bytes);
    if (subtle) {
      const hash = await subtle.digest(alg, b);
      return new Uint8Array(hash);
    }
    if (alg === 'SHA-256') {
      const h = new Sha256Incremental();
      h.update(b);
      return h.digest();
    }
    throw new Error('Web Crypto subtle API is unavailable for ' + alg);
  }

  async function sha256Hex(bytes) {
    return bytesToHex(await digestBytes(bytes, 'SHA-256'));
  }

  /**
   * Probe whether the current runtime supports Ed25519 in Web Crypto API.
   */
  async function probeEd25519Support() {
    const subtle = getSubtle();
    if (!subtle) return false;
    try {
      // Dummy 32-byte Ed25519 raw key (RFC 8032 test vector 1 public key)
      const pubKey = hexToBytes('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');
      await subtle.importKey('raw', pubKey, { name: 'Ed25519' }, false, ['verify']);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Validate, clamp, sort, and merge overlapping/adjacent exclusion byte ranges.
   * Accepts [{ start, length }] and returns sorted disjoint [{ start, end, length }].
   */
  function mergeExclusions(exclusions, totalLength) {
    if (!Array.isArray(exclusions) || exclusions.length === 0) return [];
    const intervals = [];
    for (let i = 0; i < exclusions.length; i++) {
      const ex = exclusions[i];
      if (!ex) continue;
      const start = Math.max(0, Math.floor(Number(ex.start)));
      const length = Math.floor(Number(ex.length));
      if (!Number.isFinite(start) || !Number.isFinite(length) || length <= 0) continue;
      const clampedStart = Math.min(totalLength, start);
      const clampedEnd = Math.min(totalLength, start + length);
      if (clampedEnd > clampedStart) {
        intervals.push({ start: clampedStart, end: clampedEnd });
      }
    }
    if (intervals.length === 0) return [];
    intervals.sort(function (a, b) {
      return a.start !== b.start ? a.start - b.start : a.end - b.end;
    });

    const merged = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const prev = merged[merged.length - 1];
      const cur = intervals[i];
      if (cur.start <= prev.end) {
        if (cur.end > prev.end) prev.end = cur.end;
      } else {
        merged.push({ start: cur.start, end: cur.end });
      }
    }
    return merged.map(function (iv) {
      return { start: iv.start, end: iv.end, length: iv.end - iv.start };
    });
  }

  /**
   * Compute digest of file bytes or Blob excluding specified byte ranges.
   * Uses chunked incremental SHA-256 for Blob streaming to bound memory.
   */
  async function computeExcludedDigest(fileBytesOrBlob, exclusions, algName, opts) {
    const alg = normalizeHashAlg(algName);
    const isBlob = typeof Blob !== 'undefined' && fileBytesOrBlob instanceof Blob;
    const totalLength = isBlob ? fileBytesOrBlob.size : toUint8Array(fileBytesOrBlob).length;
    const merged = mergeExclusions(exclusions, totalLength);
    const onProgress = opts && typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const chunkSize = (opts && opts.chunkSize) || (2 * 1024 * 1024); // 2 MB

    // Build included intervals
    const included = [];
    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      if (merged[i].start > cursor) {
        included.push({ start: cursor, end: merged[i].start });
      }
      cursor = merged[i].end;
    }
    if (cursor < totalLength) {
      included.push({ start: cursor, end: totalLength });
    }

    if (isBlob && alg === 'SHA-256') {
      const hasher = new Sha256Incremental();
      let done = 0;
      for (let i = 0; i < included.length; i++) {
        let p = included[i].start;
        const end = included[i].end;
        while (p < end) {
          const sliceEnd = Math.min(end, p + chunkSize);
          const buf = new Uint8Array(await fileBytesOrBlob.slice(p, sliceEnd).arrayBuffer());
          hasher.update(buf);
          done += buf.length;
          p = sliceEnd;
          if (onProgress) onProgress(Math.min(1, done / Math.max(1, totalLength)));
        }
      }
      const d = hasher.digest();
      return {
        alg,
        digestBytes: d,
        digestHex: bytesToHex(d),
        mergedExclusions: merged,
        includedRanges: included,
      };
    }

    const src = isBlob ? new Uint8Array(await fileBytesOrBlob.arrayBuffer()) : toUint8Array(fileBytesOrBlob);
    let outLen = 0;
    for (let i = 0; i < included.length; i++) outLen += (included[i].end - included[i].start);

    // For SHA-256, incremental hashing avoids allocating a second full copy
    if (alg === 'SHA-256') {
      const hasher = new Sha256Incremental();
      for (let i = 0; i < included.length; i++) {
        hasher.update(src.subarray(included[i].start, included[i].end));
      }
      const d = hasher.digest();
      return {
        alg,
        digestBytes: d,
        digestHex: bytesToHex(d),
        mergedExclusions: merged,
        includedRanges: included,
      };
    }

    // For SHA-384/512, concatenate included slices and use Web Crypto digest
    const joined = new Uint8Array(outLen);
    let pos = 0;
    for (let i = 0; i < included.length; i++) {
      const sl = src.subarray(included[i].start, included[i].end);
      joined.set(sl, pos);
      pos += sl.length;
    }
    const d = await digestBytes(joined, alg);
    return {
      alg,
      digestBytes: d,
      digestHex: bytesToHex(d),
      mergedExclusions: merged,
      includedRanges: included,
    };
  }

  /**
   * Verify COSE_Sign1 signature against parsed X.509 certificate SPKI.
   */
  async function verifyCoseSignature(cose, certInfo, opts) {
    const subtle = getSubtle();
    if (!subtle) {
      return { ok: false, valid: false, algorithm: cose ? cose.algName : null, reason: 'Web Crypto API unavailable (requires HTTPS or localhost)' };
    }
    if (!cose || !cose.ok) {
      return { ok: false, valid: false, algorithm: null, reason: 'Invalid COSE_Sign1 structure' };
    }
    if (!certInfo || !certInfo.ok || !certInfo.spkiBytes || certInfo.spkiBytes.length === 0) {
      return { ok: false, valid: false, algorithm: cose.algName, reason: 'Missing or invalid signing certificate SPKI' };
    }

    const payload = (opts && opts.detachedPayload !== undefined) ? opts.detachedPayload : cose.payload;
    if (!payload) {
      return { ok: false, valid: false, algorithm: cose.algName, reason: 'Missing COSE payload (claim bytes)' };
    }

    const sigInput = CBOR.buildSigStructure(cose.protectedHeaderBytes, payload, opts && opts.externalAad);
    const alg = cose.alg;

    try {
      // EdDSA / Ed25519 (COSE alg -8)
      if (alg === -8) {
        const supported = await probeEd25519Support();
        if (!supported) {
          return {
            ok: true,
            valid: null,
            unsupportedAlg: true,
            algorithm: 'Ed25519 (EdDSA)',
            reason: 'Signature parsed — Ed25519 not supported in this browser',
          };
        }
        const key = await subtle.importKey('spki', certInfo.spkiBytes, { name: 'Ed25519' }, false, ['verify']);
        const valid = await subtle.verify({ name: 'Ed25519' }, key, cose.signature, sigInput);
        return { ok: true, valid, algorithm: 'Ed25519 (EdDSA)', reason: valid ? 'Valid Ed25519 signature' : 'Ed25519 signature verification failed' };
      }

      // ECDSA (ES256=-7, ES384=-35, ES512=-36)
      if (alg === -7 || alg === -35 || alg === -36) {
        const curveMap = { '-7': { namedCurve: 'P-256', hash: 'SHA-256', coord: 32, name: 'ES256' }, '-35': { namedCurve: 'P-384', hash: 'SHA-384', coord: 48, name: 'ES384' }, '-36': { namedCurve: 'P-521', hash: 'SHA-512', coord: 66, name: 'ES512' } };
        const spec = curveMap[String(alg)];
        const key = await subtle.importKey('spki', certInfo.spkiBytes, { name: 'ECDSA', namedCurve: spec.namedCurve }, false, ['verify']);
        const rawSig = CBOR.derToRawEcdsaSig(cose.signature, spec.coord);
        const valid = await subtle.verify({ name: 'ECDSA', hash: { name: spec.hash } }, key, rawSig, sigInput);
        return { ok: true, valid, algorithm: spec.name + ' (ECDSA ' + spec.namedCurve + ')', reason: valid ? 'Valid ' + spec.name + ' signature' : spec.name + ' signature verification failed' };
      }

      // RSA-PSS (PS256=-37, PS384=-38, PS512=-39)
      if (alg === -37 || alg === -38 || alg === -39) {
        const pssMap = { '-37': { hash: 'SHA-256', saltLength: 32, name: 'PS256' }, '-38': { hash: 'SHA-384', saltLength: 48, name: 'PS384' }, '-39': { hash: 'SHA-512', saltLength: 64, name: 'PS512' } };
        const spec = pssMap[String(alg)];
        const key = await subtle.importKey('spki', certInfo.spkiBytes, { name: 'RSA-PSS', hash: { name: spec.hash } }, false, ['verify']);
        const valid = await subtle.verify({ name: 'RSA-PSS', saltLength: spec.saltLength }, key, cose.signature, sigInput);
        return { ok: true, valid, algorithm: spec.name + ' (RSA-PSS)', reason: valid ? 'Valid ' + spec.name + ' signature' : spec.name + ' signature verification failed' };
      }

      // RSASSA-PKCS1-v1_5 (RS256=-257, RS384=-258, RS512=-259)
      if (alg === -257 || alg === -258 || alg === -259) {
        const rsMap = { '-257': { hash: 'SHA-256', name: 'RS256' }, '-258': { hash: 'SHA-384', name: 'RS384' }, '-259': { hash: 'SHA-512', name: 'RS512' } };
        const spec = rsMap[String(alg)];
        const key = await subtle.importKey('spki', certInfo.spkiBytes, { name: 'RSASSA-PKCS1-v1_5', hash: { name: spec.hash } }, false, ['verify']);
        const valid = await subtle.verify('RSASSA-PKCS1-v1_5', key, cose.signature, sigInput);
        return { ok: true, valid, algorithm: spec.name + ' (RSASSA-PKCS1-v1_5)', reason: valid ? 'Valid ' + spec.name + ' signature' : spec.name + ' signature verification failed' };
      }

      return {
        ok: true,
        valid: null,
        unsupportedAlg: true,
        algorithm: 'COSE alg ' + String(alg),
        reason: 'Unsupported COSE signature algorithm (' + String(alg) + ')',
      };
    } catch (err) {
      return {
        ok: false,
        valid: false,
        algorithm: cose.algName || ('COSE alg ' + String(alg)),
        reason: 'Signature verification error: ' + (err && err.message ? err.message : String(err)),
      };
    }
  }

  /**
   * Verify childCert's X.509 signature using issuerCert's SPKI.
   */
  async function verifyCertSignedBy(childCert, issuerCert) {
    const subtle = getSubtle();
    if (!subtle || !childCert || !issuerCert || !childCert.rawTbsBytes || !issuerCert.spkiBytes) return false;
    const sigAlg = String(childCert.signatureAlgName || '').toLowerCase();
    try {
      if (sigAlg === 'ecdsa-with-sha256' || sigAlg === 'ecdsa-with-sha384' || sigAlg === 'ecdsa-with-sha512') {
        const hash = sigAlg.includes('384') ? 'SHA-384' : (sigAlg.includes('512') ? 'SHA-512' : 'SHA-256');
        const curve = issuerCert.publicKeyAlgorithm.paramName || 'P-256';
        const coord = curve === 'P-384' ? 48 : (curve === 'P-521' ? 66 : 32);
        const key = await subtle.importKey('spki', issuerCert.spkiBytes, { name: 'ECDSA', namedCurve: curve }, false, ['verify']);
        const rawSig = CBOR.derToRawEcdsaSig(childCert.signatureBytes, coord);
        return await subtle.verify({ name: 'ECDSA', hash: { name: hash } }, key, rawSig, childCert.rawTbsBytes);
      }
      if (sigAlg === 'sha256withrsaencryption' || sigAlg === 'sha384withrsaencryption' || sigAlg === 'sha512withrsaencryption') {
        const hash = sigAlg.includes('384') ? 'SHA-384' : (sigAlg.includes('512') ? 'SHA-512' : 'SHA-256');
        const key = await subtle.importKey('spki', issuerCert.spkiBytes, { name: 'RSASSA-PKCS1-v1_5', hash: { name: hash } }, false, ['verify']);
        return await subtle.verify('RSASSA-PKCS1-v1_5', key, childCert.signatureBytes, childCert.rawTbsBytes);
      }
      if (sigAlg === 'ed25519') {
        if (!(await probeEd25519Support())) return false;
        const key = await subtle.importKey('spki', issuerCert.spkiBytes, { name: 'Ed25519' }, false, ['verify']);
        return await subtle.verify({ name: 'Ed25519' }, key, childCert.signatureBytes, childCert.rawTbsBytes);
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  /**
   * Check certificate validity dates, self-signed state, chain links, and
   * pin matching against trust-roots.json snapshot.
   */
  async function checkCertChainTrust(parsedCerts, trustRoots, nowDate) {
    const now = nowDate instanceof Date ? nowDate : new Date();
    const roots = (trustRoots && Array.isArray(trustRoots.roots)) ? trustRoots.roots : [];
    const snapshotDate = (trustRoots && trustRoots.snapshotDate) || 'unknown';
    const offlineNote = (trustRoots && trustRoots.offlineNotice) || 'Offline snapshot — no live OCSP/CRL revocation checks performed.';
    const issues = [];
    const enrichedCerts = [];

    for (let i = 0; i < parsedCerts.length; i++) {
      const c = parsedCerts[i];
      if (!c || !c.ok) {
        issues.push('Certificate #' + i + ' failed to parse');
        continue;
      }
      const fpHex = c.derBytes ? await sha256Hex(c.derBytes) : '';
      const spkiFpHex = c.spkiBytes ? await sha256Hex(c.spkiBytes) : '';
      const expired = c.notAfter ? now > c.notAfter : false;
      const notYetValid = c.notBefore ? now < c.notBefore : false;
      if (expired) issues.push('Certificate "' + c.subjectCN + '" expired on ' + c.notAfter.toISOString().slice(0, 10));
      if (notYetValid) issues.push('Certificate "' + c.subjectCN + '" is not valid until ' + c.notBefore.toISOString().slice(0, 10));
      enrichedCerts.push({
        index: i,
        subjectCN: c.subjectCN,
        subjectO: c.subjectO,
        subjectString: c.subjectString,
        issuerCN: c.issuerCN,
        issuerO: c.issuerO,
        issuerString: c.issuerString,
        serialHex: c.serialHex,
        version: c.version,
        signatureAlgName: c.signatureAlgName,
        publicKeyAlg: c.publicKeyAlgorithm ? (c.publicKeyAlgorithm.name + (c.publicKeyAlgorithm.paramName ? ' ' + c.publicKeyAlgorithm.paramName : '')) : 'unknown',
        notBefore: c.notBefore ? c.notBefore.toISOString() : null,
        notAfter: c.notAfter ? c.notAfter.toISOString() : null,
        expired,
        notYetValid,
        isSelfSigned: c.isSelfSigned,
        isCA: c.basicConstraints ? c.basicConstraints.isCA : false,
        keyUsage: c.keyUsage || [],
        extKeyUsage: c.extKeyUsage || [],
        fingerprintSha256: fpHex,
        spkiSha256: spkiFpHex,
      });
    }

    // Verify chain links if multiple certs present
    let chainVerified = parsedCerts.length === 1;
    if (parsedCerts.length > 1) {
      let allLinksOk = true;
      for (let i = 0; i < parsedCerts.length - 1; i++) {
        const ok = await verifyCertSignedBy(parsedCerts[i], parsedCerts[i + 1]);
        if (!ok) {
          allLinksOk = false;
          issues.push('Chain link #' + i + ' -> #' + (i + 1) + ' signature check failed');
        }
      }
      chainVerified = allLinksOk;
    }

    // Match against pinned trust roots (leaf only if explicitly pinned, or top issuer if chain verified)
    let matchedRoot = null;
    for (let i = enrichedCerts.length - 1; i >= 0; i--) {
      const ec = enrichedCerts[i];
      for (let r = 0; r < roots.length; r++) {
        const root = roots[r];
        const certMatch = root.sha256 && constantTimeEqualHex(ec.fingerprintSha256, root.sha256);
        const spkiMatch = root.spkiSha256 && constantTimeEqualHex(ec.spkiSha256, root.spkiSha256);
        if (certMatch || spkiMatch) {
          // Only trust a higher-level root match if the chain down to leaf actually verified
          if (i === 0 || chainVerified) {
            matchedRoot = {
              id: root.id || root.name || 'pinned-root',
              name: root.name || 'Pinned Trust Root',
              organization: root.organization || '',
              trustCategory: root.trustCategory || 'pinned',
              matchedFingerprint: ec.fingerprintSha256,
              matchedCertIndex: i,
            };
            break;
          }
        }
      }
      if (matchedRoot) break;
    }

    const leaf = enrichedCerts[0] || null;
    const selfSigned = leaf ? leaf.isSelfSigned : false;
    const expired = enrichedCerts.some(function (c) { return c.expired; });
    const notYetValid = enrichedCerts.some(function (c) { return c.notYetValid; });

    if (selfSigned && !matchedRoot) {
      issues.push('Signing certificate is self-signed and not in the local trust snapshot');
    } else if (!matchedRoot) {
      issues.push('Issuer is not present in the bundled local trust snapshot (' + snapshotDate + ')');
    }

    return {
      trusted: !!matchedRoot && chainVerified && !expired && !notYetValid,
      matchedRoot,
      selfSigned,
      expired,
      notYetValid,
      chainVerified,
      snapshotDate,
      offlineNote,
      issues,
      certs: enrichedCerts,
    };
  }

  /**
   * Extract normalized provenance assertions & timeline graph from decoded manifests.
   */
  function extractProvenanceInfo(decodedManifest) {
    const ingredients = [];
    const actions = [];
    const aiDisclosures = [];
    let hashAssertion = null;
    let claimGenerator = null;

    if (decodedManifest && decodedManifest.claim) {
      const c = decodedManifest.claim;
      claimGenerator = c.claim_generator || (Array.isArray(c.claim_generator_info) && c.claim_generator_info[0] && c.claim_generator_info[0].name) || null;
    }

    const assertions = (decodedManifest && decodedManifest.assertions) || [];
    for (let i = 0; i < assertions.length; i++) {
      const a = assertions[i];
      const lbl = String(a.label || '');
      const data = a.data;

      if (lbl === 'c2pa.hash.data' || lbl.indexOf('c2pa.hash.data') === 0) {
        if (data && typeof data === 'object') {
          const excl = Array.isArray(data.exclusions) ? data.exclusions.map(function (e) {
            return {
              start: Number(e.start || 0),
              length: Number(e.length || 0),
            };
          }) : [];
          hashAssertion = {
            alg: data.alg || 'sha256',
            hashBytes: data.hashBytes || null,
            hashHex: data.hashHex || '',
            exclusions: excl,
            name: data.name || '',
          };
        }
      } else if (lbl === 'c2pa.actions' || lbl === 'c2pa.actions.v2' || lbl.indexOf('c2pa.actions') === 0) {
        const list = data && Array.isArray(data.actions) ? data.actions : [];
        for (let j = 0; j < list.length; j++) {
          const act = list[j] || {};
          const dstRaw = act.digitalSourceType || '';
          const dstToken = dstRaw.split('/').pop() || '';
          const isAi = AI_SOURCE_TYPES.has(dstToken) || dstRaw.toLowerCase().indexOf('trainedalgorithmic') !== -1;
          const entry = {
            action: act.action || 'c2pa.unknown',
            softwareAgent: act.softwareAgent || null,
            when: act.when || null,
            description: act.description || null,
            digitalSourceType: dstToken || dstRaw || null,
            isAiGenerated: isAi,
          };
          actions.push(entry);
          if (isAi) {
            aiDisclosures.push({
              sourceType: dstToken || dstRaw,
              action: entry.action,
              agent: entry.softwareAgent,
            });
          }
        }
      } else if (lbl.indexOf('c2pa.ingredient') === 0) {
        if (data && typeof data === 'object') {
          ingredients.push({
            title: data.title || lbl,
            format: data.format || null,
            relationship: data.relationship || 'parentOf',
            instanceID: data.instanceID || null,
          });
        }
      }
    }

    return { ingredients, actions, aiDisclosures, hashAssertion, claimGenerator };
  }

  function decodeAssertionData(assertion) {
    if (!assertion || !assertion.bytes) return { raw: null, safeJson: null };
    if (assertion.contentType === 'json') {
      try {
        const txt = new TextDecoder('utf-8', { fatal: false }).decode(assertion.bytes);
        const parsed = JSON.parse(txt);
        return { raw: parsed, safeJson: parsed };
      } catch (_) {
        return { raw: null, safeJson: { _error: 'Invalid JSON assertion' } };
      }
    }
    const dec = CBOR.decode(assertion.bytes, { useMap: true });
    if (!dec.ok) {
      return { raw: null, safeJson: { _error: 'CBOR decode failed: ' + dec.error } };
    }
    const safe = CBOR.toSafeJsonValue(dec.value);
    // Preserve binary hash field for c2pa.hash.data
    if (safe && typeof safe === 'object' && dec.value instanceof Map) {
      const hashVal = dec.value.get('hash');
      if (hashVal instanceof Uint8Array) {
        safe.hashHex = bytesToHex(hashVal);
      }
    }
    return { raw: dec.value, safeJson: safe };
  }

  /**
   * Full end-to-end verification producing the normalized ManifestReport.
   */
  async function verifyAsset(fileBytesOrBlob, parseResult, trustRoots, opts) {
    const options = opts || {};
    const isBlob = typeof Blob !== 'undefined' && fileBytesOrBlob instanceof Blob;
    const fileSize = isBlob ? fileBytesOrBlob.size : toUint8Array(fileBytesOrBlob).length;
    const now = options.now instanceof Date ? options.now : new Date();
    const warnings = (parseResult && Array.isArray(parseResult.warnings)) ? parseResult.warnings.slice() : [];
    const errors = [];

    const snapshotDate = (trustRoots && trustRoots.snapshotDate) || '2026-12-25';
    const offlineNote = (trustRoots && trustRoots.offlineNotice) || 'Offline snapshot — no live OCSP/CRL revocation checks performed.';

    if (!parseResult || !parseResult.ok) {
      errors.push((parseResult && parseResult.error) || 'Container parse failed');
      return {
        ok: false,
        verdict: VERDICT.INVALID_TAMPERED,
        verdictLabel: 'INVALID / CORRUPT C2PA CONTAINER',
        verdictSummary: errors[0],
        format: (parseResult && parseResult.format) || 'unknown',
        fileSize,
        c2paPresent: true,
        signatureValid: false,
        hashValid: false,
        algSupported: true,
        algorithm: null,
        trust: { trusted: false, matchedRoot: null, selfSigned: false, expired: false, notYetValid: false, snapshotDate, offlineNote, issues: errors },
        hashCheck: null,
        manifests: [],
        activeManifest: null,
        certificates: [],
        timeline: { ingredients: [], actions: [], aiDisclosures: [], claimGenerator: null, signer: null },
        warnings,
        errors,
        verifiedAt: now.toISOString(),
      };
    }

    const store = parseResult.manifestStore || { manifests: [], activeManifest: null };
    if (!parseResult.jumbfBytes || !store.activeManifest) {
      return {
        ok: true,
        verdict: VERDICT.NO_MANIFEST,
        verdictLabel: 'NO C2PA MANIFEST',
        verdictSummary: 'No embedded C2PA Content Credentials were found. Absence of a manifest does not prove authenticity or rule out AI editing — many social platforms strip provenance metadata on upload.',
        format: parseResult.format,
        fileSize,
        c2paPresent: false,
        signatureValid: null,
        hashValid: null,
        algSupported: true,
        algorithm: null,
        trust: { trusted: false, matchedRoot: null, selfSigned: false, expired: false, notYetValid: false, snapshotDate, offlineNote, issues: [] },
        hashCheck: null,
        manifests: [],
        activeManifest: null,
        certificates: [],
        timeline: { ingredients: [], actions: [], aiDisclosures: [], claimGenerator: null, signer: null },
        warnings,
        errors: [],
        verifiedAt: now.toISOString(),
      };
    }

    // Decode all manifests
    const decodedManifests = [];
    for (let i = 0; i < store.manifests.length; i++) {
      const rawM = store.manifests[i];
      let claim = null;
      if (rawM.claimBytes) {
        const cDec = CBOR.decode(rawM.claimBytes, { useMap: true });
        claim = cDec.ok ? CBOR.toSafeJsonValue(cDec.value) : { _error: cDec.error };
      }
      const assertions = rawM.assertions.map(function (a) {
        const dec = decodeAssertionData(a);
        return {
          label: a.label,
          typeName: a.typeName,
          contentType: a.contentType,
          data: dec.safeJson,
        };
      });
      decodedManifests.push({
        label: rawM.label,
        claim,
        assertions,
        hasSignature: !!rawM.signatureBytes,
        _raw: rawM,
      });
    }

    const active = decodedManifests[decodedManifests.length - 1];
    const prov = extractProvenanceInfo(active);

    // 1. Verify hard-binding hash (c2pa.hash.data)
    let hashCheck = null;
    let hashValid = null;
    if (prov.hashAssertion && prov.hashAssertion.hashHex) {
      let exclusions = prov.hashAssertion.exclusions;
      // Fallback: if exclusions empty, exclude parsed C2PA container ranges
      if (exclusions.length === 0 && Array.isArray(parseResult.c2paRanges) && parseResult.c2paRanges.length > 0) {
        warnings.push('c2pa.hash.data had no explicit exclusions; applied detected container C2PA ranges');
        exclusions = parseResult.c2paRanges;
      }
      const digestRes = await computeExcludedDigest(fileBytesOrBlob, exclusions, prov.hashAssertion.alg, {
        onProgress: options.onProgress,
      });
      hashValid = constantTimeEqualHex(digestRes.digestHex, prov.hashAssertion.hashHex);
      hashCheck = {
        alg: digestRes.alg,
        expectedHex: prov.hashAssertion.hashHex.toLowerCase(),
        actualHex: digestRes.digestHex.toLowerCase(),
        exclusions: prov.hashAssertion.exclusions,
        mergedExclusions: digestRes.mergedExclusions,
        includedRanges: digestRes.includedRanges,
        match: hashValid,
      };
      if (!hashValid) {
        errors.push('Asset hard-binding hash mismatch — file bytes appear modified after signing.');
      }
    } else {
      warnings.push('Active manifest is missing a c2pa.hash.data hard-binding assertion');
      hashValid = false;
    }

    // 2. Parse COSE_Sign1 & X.509 certificate chain
    let sigValid = false;
    let algSupported = true;
    let algorithm = null;
    let parsedCerts = [];
    let trust = {
      trusted: false,
      matchedRoot: null,
      selfSigned: false,
      expired: false,
      notYetValid: false,
      chainVerified: false,
      snapshotDate,
      offlineNote,
      issues: [],
      certs: [],
    };

    if (!active._raw.signatureBytes) {
      errors.push('Active manifest is missing c2pa.signature COSE_Sign1 box');
    } else {
      const cose = CBOR.parseCoseSign1(active._raw.signatureBytes);
      if (!cose.ok) {
        errors.push('COSE_Sign1 parse error: ' + cose.error);
      } else {
        algorithm = cose.algName || ('COSE alg ' + String(cose.alg));
        parsedCerts = CBOR.parseX509Chain(cose.x5chain);
        const leafCert = parsedCerts[0] || null;
        if (!leafCert || !leafCert.ok) {
          errors.push('Missing or unparseable X.509 signing certificate in x5chain');
        } else {
          const detachedPayload = active._raw.claimBytes || cose.payload;
          const sigRes = await verifyCoseSignature(cose, leafCert, { detachedPayload });
          algorithm = sigRes.algorithm || algorithm;
          if (sigRes.unsupportedAlg) {
            algSupported = false;
            sigValid = null;
            warnings.push(sigRes.reason);
          } else {
            sigValid = !!sigRes.valid;
            if (!sigValid) {
              errors.push(sigRes.reason || 'COSE signature verification failed');
            }
          }
          trust = await checkCertChainTrust(parsedCerts, trustRoots, now);
        }
      }
    }

    // 3. Determine clear 4-state verdict (+ explicit UNSUPPORTED_ALG state)
    let verdict;
    let verdictLabel;
    let verdictSummary;

    if (hashValid === false) {
      verdict = VERDICT.INVALID_TAMPERED;
      verdictLabel = 'INVALID / TAMPERED';
      verdictSummary = 'The asset hard-binding hash does not match the signed manifest. This file has likely been altered, re-saved, or corrupted after signing.';
    } else if (!algSupported) {
      verdict = VERDICT.UNSUPPORTED_ALG;
      verdictLabel = 'SIGNATURE PARSED — ALGORITHM UNSUPPORTED';
      verdictSummary = 'The asset hash matches, but "' + (algorithm || 'this algorithm') + '" cannot be verified in this browser runtime. Do not treat as verified or invalid.';
    } else if (sigValid !== true) {
      verdict = VERDICT.INVALID_TAMPERED;
      verdictLabel = 'INVALID / TAMPERED';
      verdictSummary = 'Cryptographic signature verification failed. The manifest signature is invalid or the claim was modified.';
    } else if (trust.trusted) {
      verdict = VERDICT.VERIFIED_TRUSTED;
      verdictLabel = 'VERIFIED (Trusted Root)';
      verdictSummary = 'Valid COSE signature and matching asset hash. Signing certificate chains to pinned trust root "' + trust.matchedRoot.name + '" (snapshot ' + trust.snapshotDate + ').';
    } else {
      verdict = VERDICT.CRYPTO_VALID_UNTRUSTED;
      verdictLabel = 'CRYPTO VALID — UNTRUSTED ROOT';
      if (trust.expired) {
        verdictSummary = 'Signature and asset hash are mathematically valid, but the signing certificate has expired and is not trusted in the local snapshot.';
      } else if (trust.selfSigned) {
        verdictSummary = 'Signature and asset hash are mathematically valid, but the certificate is self-signed and absent from the local trust snapshot. Anyone can mint a self-signed certificate.';
      } else {
        verdictSummary = 'Signature and asset hash are mathematically valid, but the signing root is not in the bundled offline trust snapshot (' + trust.snapshotDate + ').';
      }
    }

    // Strip internal _raw references before returning serializable report
    const cleanManifests = decodedManifests.map(function (m) {
      return {
        label: m.label,
        claim: m.claim,
        assertions: m.assertions,
        hasSignature: m.hasSignature,
      };
    });

    const signerInfo = trust.certs && trust.certs[0] ? {
      subjectCN: trust.certs[0].subjectCN,
      organization: trust.certs[0].subjectO,
      issuerCN: trust.certs[0].issuerCN,
      selfSigned: trust.certs[0].isSelfSigned,
      trusted: trust.trusted,
    } : null;

    return {
      ok: true,
      verdict,
      verdictLabel,
      verdictSummary,
      format: parseResult.format,
      fileSize,
      c2paPresent: true,
      signatureValid: sigValid,
      hashValid,
      algSupported,
      algorithm,
      trust,
      hashCheck,
      manifests: cleanManifests,
      activeManifest: cleanManifests[cleanManifests.length - 1],
      certificates: trust.certs || [],
      timeline: {
        ingredients: prov.ingredients,
        actions: prov.actions,
        aiDisclosures: prov.aiDisclosures,
        claimGenerator: prov.claimGenerator,
        signer: signerInfo,
      },
      warnings,
      errors,
      verifiedAt: now.toISOString(),
    };
  }

  return {
    VERDICT,
    Sha256Incremental,
    probeEd25519Support,
    mergeExclusions,
    computeExcludedDigest,
    verifyCoseSignature,
    checkCertChainTrust,
    extractProvenanceInfo,
    verifyAsset,
    sha256Hex,
    bytesToHex,
    hexToBytes,
  };
});
