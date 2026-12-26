/*!
 * cbor-cose.js — Pure-JS RFC 8949 CBOR codec, RFC 9052 COSE_Sign1 parser,
 * and minimal X.509 ASN.1 DER reader (UMD).
 * Zero external dependencies. Strict nesting depth and size caps.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.C2PA_CBOR = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const MAX_CBOR_DEPTH = 24;
  const MAX_COLLECTION_LEN = 100000;
  const MAX_BYTE_STRING_LEN = 64 * 1024 * 1024;
  const MAX_ASN1_DEPTH = 24;

  const COSE_ALG_NAMES = {
    '-7': 'ES256',
    '-8': 'EdDSA',
    '-35': 'ES384',
    '-36': 'ES512',
    '-37': 'PS256',
    '-38': 'PS384',
    '-39': 'PS512',
    '-257': 'RS256',
    '-258': 'RS384',
    '-259': 'RS512',
  };

  // Common X.509 OIDs
  const OIDS = {
    '2.5.4.3': 'CN',
    '2.5.4.6': 'C',
    '2.5.4.7': 'L',
    '2.5.4.8': 'ST',
    '2.5.4.10': 'O',
    '2.5.4.11': 'OU',
    '1.2.840.113549.1.1.1': 'rsaEncryption',
    '1.2.840.113549.1.1.10': 'RSASSA-PSS',
    '1.2.840.113549.1.1.11': 'sha256WithRSAEncryption',
    '1.2.840.113549.1.1.12': 'sha384WithRSAEncryption',
    '1.2.840.113549.1.1.13': 'sha512WithRSAEncryption',
    '1.2.840.10045.2.1': 'ecPublicKey',
    '1.2.840.10045.3.1.7': 'P-256',
    '1.3.132.0.34': 'P-384',
    '1.3.132.0.35': 'P-521',
    '1.2.840.10045.4.3.2': 'ecdsa-with-SHA256',
    '1.2.840.10045.4.3.3': 'ecdsa-with-SHA384',
    '1.2.840.10045.4.3.4': 'ecdsa-with-SHA512',
    '1.3.101.112': 'Ed25519',
    '1.3.101.113': 'Ed448',
    '2.16.840.1.101.3.4.2.1': 'SHA-256',
    '2.16.840.1.101.3.4.2.2': 'SHA-384',
    '2.16.840.1.101.3.4.2.3': 'SHA-512',
    '2.5.29.14': 'subjectKeyIdentifier',
    '2.5.29.15': 'keyUsage',
    '2.5.29.19': 'basicConstraints',
    '2.5.29.35': 'authorityKeyIdentifier',
    '2.5.29.37': 'extKeyUsage',
    '1.3.6.1.5.5.7.3.1': 'serverAuth',
    '1.3.6.1.5.5.7.3.2': 'clientAuth',
    '1.3.6.1.5.5.7.3.3': 'codeSigning',
    '1.3.6.1.5.5.7.3.4': 'emailProtection',
    '1.3.6.1.5.5.7.3.8': 'timeStamping',
    '1.3.6.1.5.5.7.3.36': 'documentSigning',
  };

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }

  function bytesToHex(buf, off, len) {
    const s = off || 0;
    const end = len !== undefined ? Math.min(buf.length, s + len) : buf.length;
    let hex = '';
    for (let i = s; i < end; i++) hex += buf[i].toString(16).padStart(2, '0');
    return hex;
  }

  function decodeUtf8(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (_) {
      let s = '';
      for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return s;
    }
  }

  function encodeUtf8(str) {
    try {
      return new TextEncoder().encode(str);
    } catch (_) {
      const out = [];
      for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
      return new Uint8Array(out);
    }
  }

  function CborTag(tag, value) {
    this._cborTag = tag;
    this.value = value;
  }

  function mapGet(obj, key) {
    if (!obj) return undefined;
    if (obj instanceof Map) return obj.get(key);
    if (Object.prototype.hasOwnProperty.call(obj, key)) return obj[key];
    return undefined;
  }

  function decodeHalfFloat(bits) {
    const exp = (bits & 0x7c00) >> 10;
    const mant = bits & 0x03ff;
    const sign = (bits & 0x8000) ? -1 : 1;
    if (exp === 0) return sign * Math.pow(2, -14) * (mant / 1024);
    if (exp === 31) return mant ? NaN : sign * Infinity;
    return sign * Math.pow(2, exp - 15) * (1 + mant / 1024);
  }

  /**
   * Decode a single CBOR item from bytes.
   * Returns { ok, value, bytesRead, error? }.
   */
  function decode(input, opts) {
    const buf = toUint8Array(input);
    const options = opts || {};
    const maxDepth = typeof options.maxDepth === 'number' ? Math.min(options.maxDepth, MAX_CBOR_DEPTH) : MAX_CBOR_DEPTH;
    const maxCollection = typeof options.maxCollection === 'number' ? options.maxCollection : MAX_COLLECTION_LEN;
    const offset = options.offset || 0;
    const useMap = options.useMap !== undefined ? options.useMap : true;

    let pos = offset;

    function readLen(ai) {
      if (ai < 24) return ai;
      if (ai === 24) {
        if (pos + 1 > buf.length) throw new Error('Truncated CBOR 1-byte argument');
        return buf[pos++];
      }
      if (ai === 25) {
        if (pos + 2 > buf.length) throw new Error('Truncated CBOR 2-byte argument');
        const v = (buf[pos] << 8) | buf[pos + 1];
        pos += 2;
        return v;
      }
      if (ai === 26) {
        if (pos + 4 > buf.length) throw new Error('Truncated CBOR 4-byte argument');
        const v = (((buf[pos] << 24) >>> 0) + (buf[pos + 1] << 16) + (buf[pos + 2] << 8) + buf[pos + 3]) >>> 0;
        pos += 4;
        return v;
      }
      if (ai === 27) {
        if (pos + 8 > buf.length) throw new Error('Truncated CBOR 8-byte argument');
        const hi = (((buf[pos] << 24) >>> 0) + (buf[pos + 1] << 16) + (buf[pos + 2] << 8) + buf[pos + 3]) >>> 0;
        const lo = (((buf[pos + 4] << 24) >>> 0) + (buf[pos + 5] << 16) + (buf[pos + 6] << 8) + buf[pos + 7]) >>> 0;
        pos += 8;
        if (hi > 0x001fffff) {
          return (BigInt(hi) << 32n) | BigInt(lo);
        }
        return hi * 0x100000000 + lo;
      }
      if (ai === 31) return null; // indefinite length
      throw new Error('Invalid CBOR additional info: ' + ai);
    }

    function readItem(depth) {
      if (depth > maxDepth) {
        throw new Error('Exceeded maximum CBOR nesting depth (' + maxDepth + ')');
      }
      if (pos >= buf.length) {
        throw new Error('Unexpected end of CBOR input at offset ' + pos);
      }

      const initial = buf[pos++];
      const major = initial >> 5;
      const ai = initial & 0x1f;

      if (major === 0) {
        const v = readLen(ai);
        if (v === null) throw new Error('Invalid indefinite unsigned integer');
        return v;
      }

      if (major === 1) {
        const v = readLen(ai);
        if (v === null) throw new Error('Invalid indefinite negative integer');
        if (typeof v === 'bigint') return -1n - v;
        return -1 - v;
      }

      if (major === 2) {
        const len = readLen(ai);
        if (len === null) {
          const chunks = [];
          let total = 0;
          while (true) {
            if (pos >= buf.length) throw new Error('Unterminated indefinite byte string');
            if (buf[pos] === 0xff) { pos++; break; }
            const sub = readItem(depth + 1);
            if (!(sub instanceof Uint8Array)) throw new Error('Invalid chunk in indefinite byte string');
            total += sub.length;
            if (total > MAX_BYTE_STRING_LEN) throw new Error('CBOR byte string exceeds limit');
            chunks.push(sub);
          }
          const out = new Uint8Array(total);
          let p = 0;
          for (let i = 0; i < chunks.length; i++) { out.set(chunks[i], p); p += chunks[i].length; }
          return out;
        }
        if (typeof len === 'bigint' || len > MAX_BYTE_STRING_LEN || len > buf.length - pos) {
          throw new Error('CBOR byte string length exceeds remaining bytes');
        }
        const slice = buf.slice(pos, pos + len);
        pos += len;
        return slice;
      }

      if (major === 3) {
        const len = readLen(ai);
        if (len === null) {
          let out = '';
          while (true) {
            if (pos >= buf.length) throw new Error('Unterminated indefinite text string');
            if (buf[pos] === 0xff) { pos++; break; }
            const sub = readItem(depth + 1);
            if (typeof sub !== 'string') throw new Error('Invalid chunk in indefinite text string');
            out += sub;
            if (out.length > MAX_BYTE_STRING_LEN) throw new Error('CBOR text string exceeds limit');
          }
          return out;
        }
        if (typeof len === 'bigint' || len > MAX_BYTE_STRING_LEN || len > buf.length - pos) {
          throw new Error('CBOR text string length exceeds remaining bytes');
        }
        const str = decodeUtf8(buf.subarray(pos, pos + len));
        pos += len;
        return str;
      }

      if (major === 4) {
        const len = readLen(ai);
        const arr = [];
        if (len === null) {
          while (true) {
            if (pos >= buf.length) throw new Error('Unterminated indefinite array');
            if (buf[pos] === 0xff) { pos++; break; }
            if (arr.length >= maxCollection) throw new Error('CBOR array exceeds limit');
            arr.push(readItem(depth + 1));
          }
          return arr;
        }
        if (typeof len === 'bigint' || len > maxCollection || len > buf.length - pos) {
          throw new Error('CBOR array length (' + len + ') invalid or exceeds remaining bytes');
        }
        for (let i = 0; i < len; i++) {
          arr.push(readItem(depth + 1));
        }
        return arr;
      }

      if (major === 5) {
        const len = readLen(ai);
        const out = useMap ? new Map() : Object.create(null);
        const setEntry = function (k, v) {
          if (useMap) {
            out.set(k, v);
          } else {
            const sk = String(k);
            if (sk === '__proto__' || sk === 'constructor' || sk === 'prototype') return;
            out[sk] = v;
          }
        };
        if (len === null) {
          let count = 0;
          while (true) {
            if (pos >= buf.length) throw new Error('Unterminated indefinite map');
            if (buf[pos] === 0xff) { pos++; break; }
            if (count >= maxCollection) throw new Error('CBOR map exceeds limit');
            const k = readItem(depth + 1);
            const v = readItem(depth + 1);
            setEntry(k, v);
            count++;
          }
          return out;
        }
        if (typeof len === 'bigint' || len > maxCollection || len * 2 > buf.length - pos) {
          throw new Error('CBOR map length (' + len + ') invalid or exceeds remaining bytes');
        }
        for (let i = 0; i < len; i++) {
          const k = readItem(depth + 1);
          const v = readItem(depth + 1);
          setEntry(k, v);
        }
        return out;
      }

      if (major === 6) {
        const tag = readLen(ai);
        if (tag === null) throw new Error('Invalid indefinite CBOR tag');
        const val = readItem(depth + 1);
        return new CborTag(tag, val);
      }

      // major === 7 (simple values and floats)
      if (ai < 20) return ai;
      if (ai === 20) return false;
      if (ai === 21) return true;
      if (ai === 22) return null;
      if (ai === 23) return undefined;
      if (ai === 24) {
        if (pos + 1 > buf.length) throw new Error('Truncated CBOR simple value');
        return buf[pos++];
      }
      if (ai === 25) {
        if (pos + 2 > buf.length) throw new Error('Truncated CBOR float16');
        const bits = (buf[pos] << 8) | buf[pos + 1];
        pos += 2;
        return decodeHalfFloat(bits);
      }
      if (ai === 26) {
        if (pos + 4 > buf.length) throw new Error('Truncated CBOR float32');
        const dv = new DataView(buf.buffer, buf.byteOffset + pos, 4);
        pos += 4;
        return dv.getFloat32(0, false);
      }
      if (ai === 27) {
        if (pos + 8 > buf.length) throw new Error('Truncated CBOR float64');
        const dv = new DataView(buf.buffer, buf.byteOffset + pos, 8);
        pos += 8;
        return dv.getFloat64(0, false);
      }
      throw new Error('Unexpected CBOR break/reserved byte: ' + ai);
    }

    try {
      const value = readItem(0);
      return { ok: true, value, bytesRead: pos - offset };
    } catch (err) {
      return { ok: false, value: null, bytesRead: pos - offset, error: err && err.message ? err.message : String(err) };
    }
  }

  /**
   * Minimal RFC 8949 CBOR encoder (sufficient for Sig_structure and fixtures).
   */
  function encode(value) {
    const out = [];

    function writeHead(major, n) {
      const mt = major << 5;
      if (typeof n === 'bigint') {
        if (n < 24n) { out.push(mt | Number(n)); return; }
        if (n <= 0xffn) { out.push(mt | 24, Number(n)); return; }
        if (n <= 0xffffn) {
          out.push(mt | 25, Number((n >> 8n) & 0xffn), Number(n & 0xffn));
          return;
        }
        if (n <= 0xffffffffn) {
          out.push(
            mt | 26,
            Number((n >> 24n) & 0xffn),
            Number((n >> 16n) & 0xffn),
            Number((n >> 8n) & 0xffn),
            Number(n & 0xffn)
          );
          return;
        }
        out.push(mt | 27);
        for (let shift = 56n; shift >= 0n; shift -= 8n) {
          out.push(Number((n >> shift) & 0xffn));
        }
        return;
      }
      if (n < 24) { out.push(mt | n); return; }
      if (n <= 0xff) { out.push(mt | 24, n); return; }
      if (n <= 0xffff) { out.push(mt | 25, (n >> 8) & 0xff, n & 0xff); return; }
      if (n <= 0xffffffff) {
        out.push(mt | 26, (n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
        return;
      }
      const hi = Math.floor(n / 0x100000000);
      const lo = n >>> 0;
      out.push(
        mt | 27,
        (hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff,
        (lo >>> 24) & 0xff, (lo >>> 16) & 0xff, (lo >>> 8) & 0xff, lo & 0xff
      );
    }

    function writeItem(v) {
      if (v === null) { out.push(0xf6); return; }
      if (v === undefined) { out.push(0xf7); return; }
      if (v === false) { out.push(0xf4); return; }
      if (v === true) { out.push(0xf5); return; }

      if (typeof v === 'bigint') {
        if (v >= 0n) writeHead(0, v);
        else writeHead(1, -1n - v);
        return;
      }
      if (typeof v === 'number') {
        if (Number.isInteger(v) && Number.isSafeInteger(v)) {
          if (v >= 0) writeHead(0, v);
          else writeHead(1, -1 - v);
          return;
        }
        out.push(0xfb);
        const ab = new ArrayBuffer(8);
        new DataView(ab).setFloat64(0, v, false);
        const b = new Uint8Array(ab);
        for (let i = 0; i < 8; i++) out.push(b[i]);
        return;
      }
      if (typeof v === 'string') {
        const b = encodeUtf8(v);
        writeHead(3, b.length);
        for (let i = 0; i < b.length; i++) out.push(b[i]);
        return;
      }
      if (v instanceof Uint8Array || ArrayBuffer.isView(v)) {
        const b = toUint8Array(v);
        writeHead(2, b.length);
        for (let i = 0; i < b.length; i++) out.push(b[i]);
        return;
      }
      if (v instanceof CborTag || (typeof v === 'object' && typeof v._cborTag === 'number' && 'value' in v)) {
        writeHead(6, v._cborTag);
        writeItem(v.value);
        return;
      }
      if (Array.isArray(v)) {
        writeHead(4, v.length);
        for (let i = 0; i < v.length; i++) writeItem(v[i]);
        return;
      }
      if (v instanceof Map) {
        writeHead(5, v.size);
        v.forEach(function (val, key) {
          writeItem(key);
          writeItem(val);
        });
        return;
      }
      if (typeof v === 'object') {
        const keys = Object.keys(v);
        writeHead(5, keys.length);
        for (let i = 0; i < keys.length; i++) {
          writeItem(keys[i]);
          writeItem(v[keys[i]]);
        }
        return;
      }
      throw new Error('Unsupported type for CBOR encode: ' + typeof v);
    }

    writeItem(value);
    return new Uint8Array(out);
  }

  /**
   * Convert CBOR Map (or nested structure) into a JSON-safe plain object
   * with Uint8Arrays summarized as hex/length descriptors (no raw image bytes).
   */
  function toSafeJsonValue(v, depth) {
    const d = depth || 0;
    if (d > MAX_CBOR_DEPTH) return '[max-depth]';
    if (v === null || v === undefined) return v;
    if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return v;
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof Uint8Array) {
      if (v.length <= 64) return { _bytes: bytesToHex(v), length: v.length };
      return { _bytesPreview: bytesToHex(v, 0, 32) + '...', length: v.length };
    }
    if (v instanceof CborTag) {
      return { _cborTag: v._cborTag, value: toSafeJsonValue(v.value, d + 1) };
    }
    if (Array.isArray(v)) {
      return v.map(function (item) { return toSafeJsonValue(item, d + 1); });
    }
    if (v instanceof Map) {
      const o = {};
      v.forEach(function (val, key) {
        const sk = String(key);
        if (sk === '__proto__' || sk === 'constructor' || sk === 'prototype') return;
        o[sk] = toSafeJsonValue(val, d + 1);
      });
      return o;
    }
    if (typeof v === 'object') {
      const o = {};
      const keys = Object.keys(v);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        o[k] = toSafeJsonValue(v[k], d + 1);
      }
      return o;
    }
    return String(v);
  }

  /**
   * Parse an RFC 9052 COSE_Sign1 structure (tagged 18 or untagged 4-array).
   */
  function parseCoseSign1(input) {
    const buf = toUint8Array(input);
    const decoded = decode(buf, { useMap: true });
    if (!decoded.ok) {
      return { ok: false, error: 'CBOR decode failed: ' + decoded.error };
    }

    let item = decoded.value;
    let tagged = false;
    if (item instanceof CborTag) {
      if (item._cborTag !== 18) {
        return { ok: false, error: 'Expected COSE_Sign1 tag 18, got tag ' + item._cborTag };
      }
      tagged = true;
      item = item.value;
    }

    if (!Array.isArray(item) || item.length !== 4) {
      return { ok: false, error: 'COSE_Sign1 must be a 4-element array' };
    }

    const protectedHeaderBytes = item[0];
    const unprotectedHeaders = item[1];
    const payload = item[2];
    const signature = item[3];

    if (!(protectedHeaderBytes instanceof Uint8Array)) {
      return { ok: false, error: 'COSE_Sign1 protected headers must be bstr' };
    }
    if (!(unprotectedHeaders instanceof Map)) {
      return { ok: false, error: 'COSE_Sign1 unprotected headers must be map' };
    }
    if (payload !== null && !(payload instanceof Uint8Array)) {
      return { ok: false, error: 'COSE_Sign1 payload must be bstr or null' };
    }
    if (!(signature instanceof Uint8Array)) {
      return { ok: false, error: 'COSE_Sign1 signature must be bstr' };
    }

    let protectedHeaders = new Map();
    if (protectedHeaderBytes.length > 0) {
      const phDec = decode(protectedHeaderBytes, { useMap: true });
      if (!phDec.ok || !(phDec.value instanceof Map)) {
        return { ok: false, error: 'Invalid COSE protected header map: ' + (phDec.error || 'not a map') };
      }
      protectedHeaders = phDec.value;
    }

    const alg = protectedHeaders.has(1) ? protectedHeaders.get(1) : unprotectedHeaders.get(1);
    const algName = (typeof alg === 'number' && COSE_ALG_NAMES[String(alg)]) ? COSE_ALG_NAMES[String(alg)] : null;
    const kid = protectedHeaders.has(4) ? protectedHeaders.get(4) : unprotectedHeaders.get(4);

    // Label 33 = x5chain (either single bstr or array of bstr)
    let x5chainRaw = protectedHeaders.has(33) ? protectedHeaders.get(33) : unprotectedHeaders.get(33);
    const x5chain = [];
    if (x5chainRaw instanceof Uint8Array) {
      x5chain.push(x5chainRaw);
    } else if (Array.isArray(x5chainRaw)) {
      for (let i = 0; i < x5chainRaw.length; i++) {
        if (x5chainRaw[i] instanceof Uint8Array) x5chain.push(x5chainRaw[i]);
      }
    }

    // Label 34 = x5bag (rare, fallback check)
    return {
      ok: true,
      tagged,
      protectedHeaderBytes,
      protectedHeaders,
      unprotectedHeaders,
      payload,
      signature,
      alg: typeof alg === 'number' ? alg : null,
      algName,
      kid: kid instanceof Uint8Array ? kid : null,
      x5chain,
    };
  }

  /**
   * Build RFC 9052 Sig_structure for COSE_Sign1:
   * ["Signature1", body_protected, external_aad, payload]
   */
  function buildSigStructure(protectedHeaderBytes, payload, externalAad) {
    return encode([
      'Signature1',
      toUint8Array(protectedHeaderBytes),
      externalAad ? toUint8Array(externalAad) : new Uint8Array(0),
      payload ? toUint8Array(payload) : new Uint8Array(0),
    ]);
  }

  /**
   * Convert ASN.1 DER ECDSA signature (SEQUENCE { r INTEGER, s INTEGER }) to
   * IEEE P1363 raw format (r || s) of length 2 * coordLen.
   * If already raw length, returns copy as-is.
   */
  function derToRawEcdsaSig(sigBytes, coordLen) {
    const sig = toUint8Array(sigBytes);
    if (sig.length === coordLen * 2) return sig;
    if (sig.length < 8 || sig[0] !== 0x30) return sig;

    try {
      const seq = readAsn1Node(sig, 0, sig.length, 0);
      if (seq.tag !== 0x30) return sig;
      const rNode = readAsn1Node(sig, seq.contentStart, seq.end, 1);
      const sNode = readAsn1Node(sig, rNode.end, seq.end, 1);
      if (rNode.tag !== 0x02 || sNode.tag !== 0x02) return sig;

      const r = sig.subarray(rNode.contentStart, rNode.end);
      const s = sig.subarray(sNode.contentStart, sNode.end);

      const out = new Uint8Array(coordLen * 2);
      const rTrim = (r.length > coordLen && r[0] === 0) ? r.subarray(r.length - coordLen) : r;
      const sTrim = (s.length > coordLen && s[0] === 0) ? s.subarray(s.length - coordLen) : s;
      if (rTrim.length > coordLen || sTrim.length > coordLen) return sig;

      out.set(rTrim, coordLen - rTrim.length);
      out.set(sTrim, coordLen * 2 - sTrim.length);
      return out;
    } catch (_) {
      return sig;
    }
  }

  /* ---------------------------------------------------------
   * Minimal ASN.1 DER / X.509 certificate parser
   * --------------------------------------------------------- */
  function readAsn1Node(buf, offset, limit, depth) {
    if (depth > MAX_ASN1_DEPTH) throw new Error('ASN.1 nesting depth exceeded');
    if (offset + 2 > limit) throw new Error('Truncated ASN.1 TLV at offset ' + offset);

    const tag = buf[offset];
    let pos = offset + 1;
    const lenByte = buf[pos++];
    let len = 0;

    if ((lenByte & 0x80) === 0) {
      len = lenByte;
    } else {
      const count = lenByte & 0x7f;
      if (count === 0 || count > 4) throw new Error('Unsupported ASN.1 length encoding at offset ' + offset);
      if (pos + count > limit) throw new Error('Truncated ASN.1 length bytes at offset ' + offset);
      for (let i = 0; i < count; i++) {
        len = (len * 256) + buf[pos++];
      }
    }

    if (len < 0 || pos + len > limit) {
      throw new Error('ASN.1 element length (' + len + ') exceeds bounds at offset ' + offset);
    }

    return {
      tag,
      constructed: (tag & 0x20) !== 0,
      start: offset,
      contentStart: pos,
      length: len,
      end: pos + len,
    };
  }

  function readAsn1Children(buf, parent, depth) {
    const out = [];
    let pos = parent.contentStart;
    while (pos < parent.end) {
      const node = readAsn1Node(buf, pos, parent.end, depth + 1);
      out.push(node);
      pos = node.end;
    }
    return out;
  }

  function decodeOid(bytes) {
    if (bytes.length === 0) return '';
    const first = bytes[0];
    const parts = [Math.floor(first / 40), first % 40];
    let val = 0;
    for (let i = 1; i < bytes.length; i++) {
      val = (val * 128) + (bytes[i] & 0x7f);
      if ((bytes[i] & 0x80) === 0) {
        parts.push(val);
        val = 0;
      }
    }
    return parts.join('.');
  }

  function decodeAsn1Time(node, buf) {
    const str = decodeUtf8(buf.subarray(node.contentStart, node.end));
    let m;
    if (node.tag === 0x17) {
      // UTCTime: YYMMDDHHMMSSZ
      m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(str);
      if (!m) return null;
      const yy = parseInt(m[1], 10);
      const year = yy >= 50 ? 1900 + yy : 2000 + yy;
      return new Date(Date.UTC(year, parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)));
    }
    if (node.tag === 0x18) {
      // GeneralizedTime: YYYYMMDDHHMMSSZ
      m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(str);
      if (!m) return null;
      return new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)));
    }
    return null;
  }

  function parseAsn1Name(buf, nameNode, depth) {
    const attrs = {};
    const rdns = readAsn1Children(buf, nameNode, depth);
    for (let i = 0; i < rdns.length; i++) {
      const rdn = rdns[i];
      if (rdn.tag !== 0x31) continue;
      const seqs = readAsn1Children(buf, rdn, depth + 1);
      for (let j = 0; j < seqs.length; j++) {
        const s = seqs[j];
        if (s.tag !== 0x30) continue;
        const pair = readAsn1Children(buf, s, depth + 2);
        if (pair.length < 2 || pair[0].tag !== 0x06) continue;
        const oid = decodeOid(buf.subarray(pair[0].contentStart, pair[0].end));
        const key = OIDS[oid] || oid;
        const val = decodeUtf8(buf.subarray(pair[1].contentStart, pair[1].end));
        attrs[key] = val;
      }
    }
    return attrs;
  }

  function formatName(attrs) {
    const order = ['CN', 'O', 'OU', 'L', 'ST', 'C'];
    const parts = [];
    for (let i = 0; i < order.length; i++) {
      if (attrs[order[i]]) parts.push(order[i] + '=' + attrs[order[i]]);
    }
    return parts.join(', ');
  }

  function parseAlgId(buf, node, depth) {
    const ch = readAsn1Children(buf, node, depth);
    const oid = ch.length > 0 && ch[0].tag === 0x06
      ? decodeOid(buf.subarray(ch[0].contentStart, ch[0].end))
      : '';
    let paramOid = null;
    if (ch.length > 1 && ch[1].tag === 0x06) {
      paramOid = decodeOid(buf.subarray(ch[1].contentStart, ch[1].end));
    }
    return {
      oid,
      name: OIDS[oid] || oid,
      paramOid,
      paramName: paramOid ? (OIDS[paramOid] || paramOid) : null,
    };
  }

  /**
   * Parse an X.509 certificate in DER format.
   */
  function parseX509(input) {
    const buf = toUint8Array(input);
    try {
      const root = readAsn1Node(buf, 0, buf.length, 0);
      if (root.tag !== 0x30) {
        return { ok: false, error: 'X.509 certificate must start with SEQUENCE (0x30)' };
      }
      const top = readAsn1Children(buf, root, 0);
      if (top.length < 3) {
        return { ok: false, error: 'X.509 certificate missing required fields' };
      }

      const tbsNode = top[0];
      const sigAlgNode = top[1];
      const sigValNode = top[2];

      if (tbsNode.tag !== 0x30) return { ok: false, error: 'Invalid tbsCertificate' };
      const tbsChildren = readAsn1Children(buf, tbsNode, 1);

      let idx = 0;
      let version = 1;
      if (tbsChildren[idx] && tbsChildren[idx].tag === 0xa0) {
        const vCh = readAsn1Children(buf, tbsChildren[idx], 2);
        if (vCh.length > 0 && vCh[0].tag === 0x02) {
          version = buf[vCh[0].contentStart] + 1;
        }
        idx++;
      }

      const serialNode = tbsChildren[idx++];
      const tbsSigAlgNode = tbsChildren[idx++];
      const issuerNode = tbsChildren[idx++];
      const validityNode = tbsChildren[idx++];
      const subjectNode = tbsChildren[idx++];
      const spkiNode = tbsChildren[idx++];

      if (!serialNode || !issuerNode || !validityNode || !subjectNode || !spkiNode) {
        return { ok: false, error: 'Incomplete X.509 tbsCertificate' };
      }

      const serialHex = bytesToHex(buf, serialNode.contentStart, serialNode.length);
      const signatureAlgorithm = parseAlgId(buf, sigAlgNode, 1);
      const tbsSignatureAlgorithm = tbsSigAlgNode ? parseAlgId(buf, tbsSigAlgNode, 1) : signatureAlgorithm;
      const issuer = parseAsn1Name(buf, issuerNode, 2);
      const subject = parseAsn1Name(buf, subjectNode, 2);

      const valCh = readAsn1Children(buf, validityNode, 2);
      const notBefore = valCh[0] ? decodeAsn1Time(valCh[0], buf) : null;
      const notAfter = valCh[1] ? decodeAsn1Time(valCh[1], buf) : null;

      const spkiBytes = buf.slice(spkiNode.start, spkiNode.end);
      const spkiCh = readAsn1Children(buf, spkiNode, 2);
      const pubKeyAlg = spkiCh[0] ? parseAlgId(buf, spkiCh[0], 3) : { oid: '', name: 'unknown', paramName: null };
      let rawPublicKey = new Uint8Array(0);
      if (spkiCh[1] && spkiCh[1].tag === 0x03 && spkiCh[1].length >= 1) {
        // Skip unused-bits byte
        rawPublicKey = buf.slice(spkiCh[1].contentStart + 1, spkiCh[1].end);
      }

      // Raw signature BIT STRING (skip unused-bits byte)
      let signatureBytes = new Uint8Array(0);
      if (sigValNode.tag === 0x03 && sigValNode.length >= 1) {
        signatureBytes = buf.slice(sigValNode.contentStart + 1, sigValNode.end);
      }

      // Extensions ([3] EXPLICIT)
      let basicConstraints = null;
      let keyUsage = null;
      let extKeyUsage = [];
      let skiHex = null;
      let akiHex = null;

      for (let i = idx; i < tbsChildren.length; i++) {
        if (tbsChildren[i].tag === 0xa3) {
          const extSeqs = readAsn1Children(buf, tbsChildren[i], 2);
          if (extSeqs.length > 0 && extSeqs[0].tag === 0x30) {
            const extList = readAsn1Children(buf, extSeqs[0], 3);
            for (let e = 0; e < extList.length; e++) {
              const eCh = readAsn1Children(buf, extList[e], 4);
              if (eCh.length < 2 || eCh[0].tag !== 0x06) continue;
              const oid = decodeOid(buf.subarray(eCh[0].contentStart, eCh[0].end));
              const valNode = eCh[eCh.length - 1];
              if (valNode.tag !== 0x04) continue;
              if (oid === '2.5.29.19') {
                // basicConstraints
                try {
                  const bc = readAsn1Node(buf, valNode.contentStart, valNode.end, 5);
                  const bcCh = readAsn1Children(buf, bc, 5);
                  const isCa = bcCh.length > 0 && bcCh[0].tag === 0x01 && buf[bcCh[0].contentStart] !== 0;
                  basicConstraints = { isCA: isCa };
                } catch (_) { /* ignore malformed extension */ }
              } else if (oid === '2.5.29.37') {
                // extKeyUsage
                try {
                  const ekuSeq = readAsn1Node(buf, valNode.contentStart, valNode.end, 5);
                  const ekuItems = readAsn1Children(buf, ekuSeq, 5);
                  for (let k = 0; k < ekuItems.length; k++) {
                    if (ekuItems[k].tag === 0x06) {
                      const eo = decodeOid(buf.subarray(ekuItems[k].contentStart, ekuItems[k].end));
                      extKeyUsage.push(OIDS[eo] || eo);
                    }
                  }
                } catch (_) { /* ignore */ }
              } else if (oid === '2.5.29.14') {
                try {
                  const ski = readAsn1Node(buf, valNode.contentStart, valNode.end, 5);
                  if (ski.tag === 0x04) skiHex = bytesToHex(buf, ski.contentStart, ski.length);
                } catch (_) { /* ignore */ }
              } else if (oid === '2.5.29.35') {
                try {
                  const aki = readAsn1Node(buf, valNode.contentStart, valNode.end, 5);
                  const akiCh = readAsn1Children(buf, aki, 5);
                  for (let k = 0; k < akiCh.length; k++) {
                    if (akiCh[k].tag === 0x80) akiHex = bytesToHex(buf, akiCh[k].contentStart, akiCh[k].length);
                  }
                } catch (_) { /* ignore */ }
              } else if (oid === '2.5.29.15') {
                try {
                  const ku = readAsn1Node(buf, valNode.contentStart, valNode.end, 5);
                  if (ku.tag === 0x03 && ku.length >= 2) {
                    const bits = buf[ku.contentStart + 1];
                    const flags = [];
                    if (bits & 0x80) flags.push('digitalSignature');
                    if (bits & 0x40) flags.push('nonRepudiation');
                    if (bits & 0x20) flags.push('keyEncipherment');
                    if (bits & 0x04) flags.push('keyCertSign');
                    if (bits & 0x02) flags.push('cRLSign');
                    keyUsage = flags;
                  }
                } catch (_) { /* ignore */ }
              }
            }
          }
        }
      }

      const issuerStr = formatName(issuer);
      const subjectStr = formatName(subject);
      const isSelfSigned = (
        issuerStr !== '' &&
        issuerStr === subjectStr &&
        (!akiHex || !skiHex || akiHex === skiHex)
      );

      return {
        ok: true,
        version,
        serialHex,
        signatureAlgorithm: signatureAlgorithm.oid,
        signatureAlgName: signatureAlgorithm.name,
        tbsSignatureAlgName: tbsSignatureAlgorithm.name,
        issuer,
        issuerString: issuerStr,
        issuerCN: issuer.CN || issuer.O || 'Unknown Issuer',
        issuerO: issuer.O || '',
        subject,
        subjectString: subjectStr,
        subjectCN: subject.CN || subject.O || 'Unknown Subject',
        subjectO: subject.O || '',
        notBefore,
        notAfter,
        spkiBytes,
        rawPublicKey,
        publicKeyAlgorithm: pubKeyAlg,
        rawTbsBytes: buf.slice(tbsNode.start, tbsNode.end),
        signatureBytes,
        derBytes: buf.slice(root.start, root.end),
        basicConstraints,
        keyUsage,
        extKeyUsage,
        skiHex,
        akiHex,
        isSelfSigned,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  function parseX509Chain(certBytesList) {
    if (!Array.isArray(certBytesList)) return [];
    const out = [];
    for (let i = 0; i < certBytesList.length; i++) {
      out.push(parseX509(certBytesList[i]));
    }
    return out;
  }

  return {
    MAX_CBOR_DEPTH,
    MAX_COLLECTION_LEN,
    COSE_ALG_NAMES,
    OIDS,
    CborTag,
    mapGet,
    decode,
    encode,
    toSafeJsonValue,
    parseCoseSign1,
    buildSigStructure,
    derToRawEcdsaSig,
    parseX509,
    parseX509Chain,
    bytesToHex,
  };
});
