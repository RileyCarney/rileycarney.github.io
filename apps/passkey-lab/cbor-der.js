/* ============================================================
   cbor-der.js — Bounds-checked CBOR decoder/encoder & ASN.1 DER helper
   UMD: window.CborDer / module.exports
   Strictly rejects duplicate CBOR map keys, excessive nesting,
   oversized inputs, non-canonical DER lengths, and invalid ECDSA ints.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./base64-util.js'));
  } else {
    root.CborDer = factory(root.Base64Util);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Base64Util) {
  'use strict';

  var DEFAULT_MAX_DEPTH = 16;
  var DEFAULT_MAX_BYTES = 1048576; // 1 MB
  var DEFAULT_MAX_ITEMS = 4096;

  var BREAK_SENTINEL = Object.freeze({ __cborBreak: true });

  var OID_NAMES = {
    '1.2.840.113549.1.1.1': 'rsaEncryption',
    '1.2.840.113549.1.1.5': 'sha1WithRSAEncryption',
    '1.2.840.113549.1.1.10': 'RSASSA-PSS',
    '1.2.840.113549.1.1.11': 'sha256WithRSAEncryption',
    '1.2.840.113549.1.1.12': 'sha384WithRSAEncryption',
    '1.2.840.113549.1.1.13': 'sha512WithRSAEncryption',
    '1.2.840.10045.2.1': 'id-ecPublicKey',
    '1.2.840.10045.3.1.7': 'prime256v1 (P-256)',
    '1.3.132.0.34': 'secp384r1 (P-384)',
    '1.3.132.0.35': 'secp521r1 (P-521)',
    '1.2.840.10045.4.1': 'ecdsa-with-SHA1',
    '1.2.840.10045.4.3.2': 'ecdsa-with-SHA256',
    '1.2.840.10045.4.3.3': 'ecdsa-with-SHA384',
    '1.2.840.10045.4.3.4': 'ecdsa-with-SHA512',
    '1.3.101.110': 'X25519',
    '1.3.101.112': 'Ed25519',
    '2.5.4.3': 'CN',
    '2.5.4.6': 'C',
    '2.5.4.7': 'L',
    '2.5.4.8': 'ST',
    '2.5.4.10': 'O',
    '2.5.4.11': 'OU'
  };

  function cborError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  function decodeFloat16(half) {
    var exp = (half & 0x7c00) >> 10;
    var mant = half & 0x03ff;
    var val;
    if (exp === 0) val = mant * Math.pow(2, -24);
    else if (exp !== 31) val = (mant + 1024) * Math.pow(2, exp - 25);
    else val = mant === 0 ? Infinity : NaN;
    return (half & 0x8000) ? -val : val;
  }

  function keySignature(key) {
    if (key === null) return 'null';
    if (key === undefined) return 'undef';
    var t = typeof key;
    if (t === 'number') {
      if (Object.is(key, -0)) return 'num:0';
      return 'num:' + String(key);
    }
    if (t === 'bigint') return 'num:' + key.toString(10);
    if (t === 'string') return 'str:' + key;
    if (t === 'boolean') return 'bool:' + (key ? '1' : '0');
    if (key instanceof Uint8Array) return 'bytes:' + Base64Util.bytesToHex(key);
    if (Array.isArray(key)) {
      return 'arr:[' + key.map(keySignature).join(',') + ']';
    }
    if (key instanceof Map) {
      var pairs = [];
      key.forEach(function (v, k) {
        pairs.push(keySignature(k) + '=>' + keySignature(v));
      });
      return 'map:{' + pairs.sort().join(',') + '}';
    }
    if (t === 'object' && key.__cborTag !== undefined) {
      return 'tag:' + key.__cborTag + '(' + keySignature(key.value) + ')';
    }
    return 'obj:' + String(key);
  }

  function decodeCbor(input, options) {
    var bytes = Base64Util.toUint8Array(input);
    var opts = options || {};
    var maxDepth = typeof opts.maxDepth === 'number' ? opts.maxDepth : DEFAULT_MAX_DEPTH;
    var maxBytes = typeof opts.maxBytes === 'number' ? opts.maxBytes : DEFAULT_MAX_BYTES;
    var maxItems = typeof opts.maxItems === 'number' ? opts.maxItems : DEFAULT_MAX_ITEMS;
    var mapMode = opts.mapMode || 'map';
    var allowTrailing = Boolean(opts.allowTrailing);
    var startOffset = typeof opts.offset === 'number' ? opts.offset : 0;

    if (bytes.length > maxBytes) {
      throw cborError('CBOR_SIZE_LIMIT', 'CBOR input exceeds maximum size (' + maxBytes + ' bytes).');
    }
    if (startOffset < 0 || startOffset >= bytes.length) {
      throw cborError('CBOR_TRUNCATED', 'CBOR input is empty or offset is out of range.');
    }

    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var pos = startOffset;
    var itemCount = 0;

    function ensureAvailable(n) {
      if (n < 0 || pos + n > bytes.length) {
        throw cborError('CBOR_TRUNCATED', 'Unexpected end of CBOR data at offset ' + pos + '.');
      }
    }

    function readArgument(ai) {
      if (ai < 24) return ai;
      if (ai === 24) {
        ensureAvailable(1);
        return bytes[pos++];
      }
      if (ai === 25) {
        ensureAvailable(2);
        var u16 = view.getUint16(pos, false);
        pos += 2;
        return u16;
      }
      if (ai === 26) {
        ensureAvailable(4);
        var u32 = view.getUint32(pos, false);
        pos += 4;
        return u32;
      }
      if (ai === 27) {
        ensureAvailable(8);
        var hi = view.getUint32(pos, false);
        var lo = view.getUint32(pos + 4, false);
        pos += 8;
        var val = hi * 0x100000000 + lo;
        if (val <= Number.MAX_SAFE_INTEGER) return val;
        if (typeof BigInt !== 'undefined') {
          return (BigInt(hi) << BigInt(32)) | BigInt(lo);
        }
        return val;
      }
      throw cborError('CBOR_INVALID_AI', 'Invalid CBOR additional info: ' + ai + ' at offset ' + (pos - 1) + '.');
    }

    function countItem() {
      itemCount++;
      if (itemCount > maxItems) {
        throw cborError('CBOR_ITEM_LIMIT', 'CBOR item count exceeds maximum (' + maxItems + ').');
      }
    }

    function readItem(depth) {
      if (depth > maxDepth) {
        throw cborError('CBOR_DEPTH_LIMIT', 'CBOR nesting depth exceeds maximum (' + maxDepth + ').');
      }
      ensureAvailable(1);
      var initial = bytes[pos++];
      var major = initial >> 5;
      var ai = initial & 0x1f;

      if (major === 7) {
        if (ai === 31) return BREAK_SENTINEL;
        if (ai === 20) { countItem(); return false; }
        if (ai === 21) { countItem(); return true; }
        if (ai === 22) { countItem(); return null; }
        if (ai === 23) { countItem(); return undefined; }
        if (ai < 20) { countItem(); return { __cborSimple: ai }; }
        if (ai === 24) {
          ensureAvailable(1);
          var sv = bytes[pos++];
          if (sv < 32) {
            throw cborError('CBOR_INVALID_SIMPLE', 'Non-canonical CBOR simple value ' + sv + '.');
          }
          countItem();
          return { __cborSimple: sv };
        }
        if (ai === 25) {
          ensureAvailable(2);
          var f16 = view.getUint16(pos, false);
          pos += 2;
          countItem();
          return decodeFloat16(f16);
        }
        if (ai === 26) {
          ensureAvailable(4);
          var f32 = view.getFloat32(pos, false);
          pos += 4;
          countItem();
          return f32;
        }
        if (ai === 27) {
          ensureAvailable(8);
          var f64 = view.getFloat64(pos, false);
          pos += 8;
          countItem();
          return f64;
        }
        throw cborError('CBOR_INVALID_AI', 'Reserved CBOR additional info ' + ai + '.');
      }

      if (major === 0) {
        if (ai === 31) throw cborError('CBOR_INVALID_INDEF', 'Indefinite length not allowed for unsigned int.');
        countItem();
        return readArgument(ai);
      }

      if (major === 1) {
        if (ai === 31) throw cborError('CBOR_INVALID_INDEF', 'Indefinite length not allowed for negative int.');
        countItem();
        var n = readArgument(ai);
        if (typeof n === 'bigint') {
          return -BigInt(1) - n;
        }
        return -1 - n;
      }

      if (major === 2) {
        countItem();
        if (ai === 31) {
          var chunks = [];
          while (true) {
            ensureAvailable(1);
            var next = bytes[pos];
            if (next === 0xff) { pos++; break; }
            if ((next >> 5) !== 2 || (next & 0x1f) === 31) {
              throw cborError('CBOR_INVALID_CHUNK', 'Invalid chunk inside indefinite-length byte string.');
            }
            var chunk = readItem(depth + 1);
            chunks.push(chunk);
          }
          var totalLen = 0;
          for (var ci = 0; ci < chunks.length; ci++) totalLen += chunks[ci].length;
          var joined = new Uint8Array(totalLen);
          var off = 0;
          for (var cj = 0; cj < chunks.length; cj++) {
            joined.set(chunks[cj], off);
            off += chunks[cj].length;
          }
          return joined;
        }
        var blen = readArgument(ai);
        if (typeof blen === 'bigint') throw cborError('CBOR_SIZE_LIMIT', 'Byte string length exceeds safe limit.');
        ensureAvailable(blen);
        var slice = bytes.slice(pos, pos + blen);
        pos += blen;
        return slice;
      }

      if (major === 3) {
        countItem();
        if (ai === 31) {
          var strParts = [];
          while (true) {
            ensureAvailable(1);
            var nextT = bytes[pos];
            if (nextT === 0xff) { pos++; break; }
            if ((nextT >> 5) !== 3 || (nextT & 0x1f) === 31) {
              throw cborError('CBOR_INVALID_CHUNK', 'Invalid chunk inside indefinite-length text string.');
            }
            strParts.push(readItem(depth + 1));
          }
          return strParts.join('');
        }
        var tlen = readArgument(ai);
        if (typeof tlen === 'bigint') throw cborError('CBOR_SIZE_LIMIT', 'Text string length exceeds safe limit.');
        ensureAvailable(tlen);
        var tslice = bytes.subarray(pos, pos + tlen);
        pos += tlen;
        try {
          return Base64Util.bytesToUtf8(tslice, { fatal: true });
        } catch (_e) {
          throw cborError('CBOR_INVALID_UTF8', 'Invalid UTF-8 in CBOR text string at offset ' + (pos - tlen) + '.');
        }
      }

      if (major === 4) {
        countItem();
        var arr = [];
        if (ai === 31) {
          while (true) {
            var el = readItem(depth + 1);
            if (el === BREAK_SENTINEL) break;
            arr.push(el);
            if (arr.length > maxItems) throw cborError('CBOR_ITEM_LIMIT', 'CBOR array exceeds item limit.');
          }
          return arr;
        }
        var alen = readArgument(ai);
        if (typeof alen === 'bigint' || alen > maxItems) {
          throw cborError('CBOR_ITEM_LIMIT', 'CBOR array length exceeds maximum (' + maxItems + ').');
        }
        for (var k = 0; k < alen; k++) {
          var item = readItem(depth + 1);
          if (item === BREAK_SENTINEL) throw cborError('CBOR_UNEXPECTED_BREAK', 'Unexpected CBOR break inside definite array.');
          arr.push(item);
        }
        return arr;
      }

      if (major === 5) {
        countItem();
        var seen = new Set();
        var mapOut = mapMode === 'object' ? Object.create(null) : new Map();

        function insertPair(mk, mv) {
          var sig = keySignature(mk);
          if (seen.has(sig)) {
            throw cborError('CBOR_DUPLICATE_KEY', 'Duplicate CBOR map key detected: ' + sig);
          }
          seen.add(sig);
          if (mapMode === 'object') {
            var sk = typeof mk === 'string' ? mk : String(mk);
            if (sk === '__proto__' || sk === 'constructor' || sk === 'prototype') {
              throw cborError('CBOR_FORBIDDEN_KEY', 'Forbidden object key in CBOR map: ' + sk);
            }
            mapOut[sk] = mv;
          } else {
            mapOut.set(mk, mv);
          }
        }

        if (ai === 31) {
          while (true) {
            var mkIndef = readItem(depth + 1);
            if (mkIndef === BREAK_SENTINEL) break;
            var mvIndef = readItem(depth + 1);
            if (mvIndef === BREAK_SENTINEL) {
              throw cborError('CBOR_TRUNCATED_MAP', 'Odd number of items in indefinite CBOR map.');
            }
            insertPair(mkIndef, mvIndef);
          }
          return mapOut;
        }

        var mlen = readArgument(ai);
        if (typeof mlen === 'bigint' || mlen > maxItems) {
          throw cborError('CBOR_ITEM_LIMIT', 'CBOR map length exceeds maximum (' + maxItems + ').');
        }
        for (var m = 0; m < mlen; m++) {
          var mkDef = readItem(depth + 1);
          if (mkDef === BREAK_SENTINEL) throw cborError('CBOR_UNEXPECTED_BREAK', 'Unexpected CBOR break inside map key.');
          var mvDef = readItem(depth + 1);
          if (mvDef === BREAK_SENTINEL) throw cborError('CBOR_UNEXPECTED_BREAK', 'Unexpected CBOR break inside map value.');
          insertPair(mkDef, mvDef);
        }
        return mapOut;
      }

      if (major === 6) {
        if (ai === 31) throw cborError('CBOR_INVALID_INDEF', 'Indefinite length not allowed for CBOR tag.');
        countItem();
        var tagNum = readArgument(ai);
        var taggedVal = readItem(depth + 1);
        if (taggedVal === BREAK_SENTINEL) {
          throw cborError('CBOR_UNEXPECTED_BREAK', 'Unexpected CBOR break inside tagged value.');
        }
        return { __cborTag: tagNum, value: taggedVal };
      }

      throw cborError('CBOR_INVALID_MAJOR', 'Invalid CBOR major type: ' + major);
    }

    var value = readItem(0);
    if (value === BREAK_SENTINEL) {
      throw cborError('CBOR_UNEXPECTED_BREAK', 'Unexpected top-level CBOR break.');
    }
    var bytesRead = pos - startOffset;
    var remaining = bytes.length - pos;
    if (!allowTrailing && remaining > 0) {
      throw cborError('CBOR_TRAILING_BYTES', 'Unexpected ' + remaining + ' trailing byte(s) after CBOR item.');
    }
    return {
      value: value,
      bytesRead: bytesRead,
      endOffset: pos,
      remaining: remaining
    };
  }

  /* ---- Minimal CBOR Encoder (for round-trip tests & fixtures) ---- */
  function encodeHeader(major, value) {
    var m = major << 5;
    if (typeof value === 'bigint') {
      if (value < 0) throw new Error('encodeHeader requires non-negative bigint.');
      if (value <= BigInt(23)) return new Uint8Array([m | Number(value)]);
      if (value <= BigInt(0xff)) return new Uint8Array([m | 24, Number(value)]);
      if (value <= BigInt(0xffff)) return new Uint8Array([m | 25, Number(value >> BigInt(8)), Number(value & BigInt(0xff))]);
      if (value <= BigInt(0xffffffff)) {
        var b4 = new Uint8Array(5);
        b4[0] = m | 26;
        new DataView(b4.buffer).setUint32(1, Number(value), false);
        return b4;
      }
      var b8 = new Uint8Array(9);
      b8[0] = m | 27;
      var dv8 = new DataView(b8.buffer);
      dv8.setUint32(1, Number(value >> BigInt(32)), false);
      dv8.setUint32(5, Number(value & BigInt(0xffffffff)), false);
      return b8;
    }

    if (value < 24) return new Uint8Array([m | value]);
    if (value <= 0xff) return new Uint8Array([m | 24, value]);
    if (value <= 0xffff) return new Uint8Array([m | 25, (value >> 8) & 0xff, value & 0xff]);
    if (value <= 0xffffffff) {
      var buf4 = new Uint8Array(5);
      buf4[0] = m | 26;
      new DataView(buf4.buffer).setUint32(1, value, false);
      return buf4;
    }
    var buf8 = new Uint8Array(9);
    buf8[0] = m | 27;
    var hi = Math.floor(value / 0x100000000);
    var lo = value >>> 0;
    var dv = new DataView(buf8.buffer);
    dv.setUint32(1, hi, false);
    dv.setUint32(5, lo, false);
    return buf8;
  }

  function encodeCbor(value) {
    if (value === null) return new Uint8Array([0xf6]);
    if (value === undefined) return new Uint8Array([0xf7]);
    if (value === false) return new Uint8Array([0xf4]);
    if (value === true) return new Uint8Array([0xf5]);

    if (typeof value === 'bigint') {
      if (value >= BigInt(0)) return encodeHeader(0, value);
      return encodeHeader(1, -BigInt(1) - value);
    }

    if (typeof value === 'number') {
      if (Number.isInteger(value) && Number.isSafeInteger(value)) {
        if (value >= 0) return encodeHeader(0, value);
        return encodeHeader(1, -1 - value);
      }
      var fbuf = new Uint8Array(9);
      fbuf[0] = 0xfb;
      new DataView(fbuf.buffer).setFloat64(1, value, false);
      return fbuf;
    }

    if (typeof value === 'string') {
      var utf8 = Base64Util.utf8ToBytes(value);
      return Base64Util.concatBytes(encodeHeader(3, utf8.length), utf8);
    }

    if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
      var bytes = Base64Util.toUint8Array(value);
      return Base64Util.concatBytes(encodeHeader(2, bytes.length), bytes);
    }

    if (Array.isArray(value)) {
      var arrChunks = [encodeHeader(4, value.length)];
      for (var i = 0; i < value.length; i++) {
        arrChunks.push(encodeCbor(value[i]));
      }
      return Base64Util.concatBytes.apply(null, arrChunks);
    }

    if (value instanceof Map) {
      var mapChunks = [encodeHeader(5, value.size)];
      value.forEach(function (v, k) {
        mapChunks.push(encodeCbor(k));
        mapChunks.push(encodeCbor(v));
      });
      return Base64Util.concatBytes.apply(null, mapChunks);
    }

    if (typeof value === 'object') {
      if (value.__cborTag !== undefined) {
        return Base64Util.concatBytes(encodeHeader(6, value.__cborTag), encodeCbor(value.value));
      }
      var keys = Object.keys(value);
      var objChunks = [encodeHeader(5, keys.length)];
      for (var j = 0; j < keys.length; j++) {
        objChunks.push(encodeCbor(keys[j]));
        objChunks.push(encodeCbor(value[keys[j]]));
      }
      return Base64Util.concatBytes.apply(null, objChunks);
    }

    throw new TypeError('Unsupported type for CBOR encoding: ' + typeof value);
  }

  /* ---- ASN.1 DER Parser ---- */
  function derError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  function parseDerNode(bytes, offset, end, depth, maxDepth) {
    if (depth > maxDepth) {
      throw derError('DER_DEPTH_LIMIT', 'ASN.1 DER nesting depth exceeds maximum (' + maxDepth + ').');
    }
    if (offset + 2 > end) {
      throw derError('DER_TRUNCATED', 'Truncated ASN.1 DER header at offset ' + offset + '.');
    }
    var tag = bytes[offset];
    var tagClass = (tag >> 6) & 0x03;
    var constructed = (tag & 0x20) !== 0;
    var lenByte = bytes[offset + 1];
    var pos = offset + 2;
    var length = 0;

    if (lenByte === 0x80) {
      throw derError('DER_INDEFINITE', 'Indefinite-length ASN.1 encoding is forbidden in DER.');
    }
    if ((lenByte & 0x80) === 0) {
      length = lenByte;
    } else {
      var numLenBytes = lenByte & 0x7f;
      if (numLenBytes === 0 || numLenBytes > 4) {
        throw derError('DER_INVALID_LENGTH', 'Invalid DER length field size: ' + numLenBytes);
      }
      if (pos + numLenBytes > end) {
        throw derError('DER_TRUNCATED', 'Truncated DER long-form length at offset ' + pos + '.');
      }
      if (bytes[pos] === 0x00) {
        throw derError('DER_NON_CANONICAL', 'Non-canonical DER length (leading zero byte).');
      }
      for (var i = 0; i < numLenBytes; i++) {
        length = length * 256 + bytes[pos++];
      }
      if (length < 128) {
        throw derError('DER_NON_CANONICAL', 'Non-canonical DER length (long form used for length < 128).');
      }
    }

    if (pos + length > end) {
      throw derError('DER_TRUNCATED', 'DER element overflows container at offset ' + offset + '.');
    }

    var node = {
      tag: tag,
      tagClass: tagClass,
      constructed: constructed,
      offset: offset,
      headerLength: pos - offset,
      length: length,
      contentOffset: pos,
      endOffset: pos + length,
      valueBytes: bytes.slice(pos, pos + length)
    };

    if (constructed) {
      var children = [];
      var cp = pos;
      var cend = pos + length;
      while (cp < cend) {
        var child = parseDerNode(bytes, cp, cend, depth + 1, maxDepth);
        children.push(child);
        cp = child.endOffset;
      }
      node.children = children;
    }

    return node;
  }

  function parseDer(input, options) {
    var bytes = Base64Util.toUint8Array(input);
    var opts = options || {};
    var maxDepth = typeof opts.maxDepth === 'number' ? opts.maxDepth : DEFAULT_MAX_DEPTH;
    var node = parseDerNode(bytes, 0, bytes.length, 0, maxDepth);
    if (!opts.allowTrailing && node.endOffset !== bytes.length) {
      throw derError('DER_TRAILING_BYTES', 'Unexpected ' + (bytes.length - node.endOffset) + ' trailing byte(s) after DER structure.');
    }
    return node;
  }

  function validateDerIntegerBytes(valBytes, label) {
    if (valBytes.length === 0) {
      throw derError('DER_INVALID_INT', 'DER INTEGER ' + label + ' is empty.');
    }
    if ((valBytes[0] & 0x80) !== 0) {
      throw derError('DER_NEGATIVE_INT', 'DER INTEGER ' + label + ' is negative.');
    }
    if (valBytes.length > 1 && valBytes[0] === 0x00 && (valBytes[1] & 0x80) === 0) {
      throw derError('DER_NON_CANONICAL_INT', 'DER INTEGER ' + label + ' has unnecessary leading zero byte.');
    }
    var trimmed = valBytes[0] === 0x00 ? valBytes.slice(1) : valBytes;
    var allZero = true;
    for (var i = 0; i < trimmed.length; i++) {
      if (trimmed[i] !== 0) { allZero = false; break; }
    }
    if (allZero) {
      throw derError('DER_ZERO_INT', 'ECDSA signature component ' + label + ' cannot be zero.');
    }
    return trimmed;
  }

  function derToP1363(derSigInput, componentSize) {
    var size = componentSize || 32;
    var root = parseDer(derSigInput, { allowTrailing: false });
    if (root.tag !== 0x30 || !root.children || root.children.length !== 2) {
      throw derError('DER_INVALID_SIG', 'ECDSA DER signature must be a SEQUENCE of exactly 2 INTEGERs.');
    }
    var rNode = root.children[0];
    var sNode = root.children[1];
    if (rNode.tag !== 0x02 || sNode.tag !== 0x02) {
      throw derError('DER_INVALID_SIG', 'ECDSA DER signature elements must have INTEGER tag (0x02).');
    }

    var r = validateDerIntegerBytes(rNode.valueBytes, 'r');
    var s = validateDerIntegerBytes(sNode.valueBytes, 's');

    if (r.length > size || s.length > size) {
      throw derError('DER_INT_OVERFLOW', 'ECDSA signature component exceeds expected size (' + size + ' bytes).');
    }

    var out = new Uint8Array(size * 2);
    out.set(r, size - r.length);
    out.set(s, size * 2 - s.length);
    return out;
  }

  function encodeDerLength(len) {
    if (len < 128) return new Uint8Array([len]);
    var bytes = [];
    var n = len;
    while (n > 0) {
      bytes.unshift(n & 0xff);
      n = Math.floor(n / 256);
    }
    return new Uint8Array([0x80 | bytes.length].concat(bytes));
  }

  function encodeDerInteger(raw) {
    var start = 0;
    while (start < raw.length - 1 && raw[start] === 0) start++;
    var body = raw.slice(start);
    if ((body[0] & 0x80) !== 0) {
      body = Base64Util.concatBytes(new Uint8Array([0x00]), body);
    }
    return Base64Util.concatBytes(new Uint8Array([0x02]), encodeDerLength(body.length), body);
  }

  function p1363ToDer(rawSigInput, componentSize) {
    var raw = Base64Util.toUint8Array(rawSigInput);
    var size = componentSize || (raw.length / 2);
    if (raw.length !== size * 2) {
      throw derError('P1363_INVALID_LEN', 'Expected raw ECDSA signature of length ' + (size * 2) + ', got ' + raw.length + '.');
    }
    var r = raw.subarray(0, size);
    var s = raw.subarray(size, size * 2);
    var rEnc = encodeDerInteger(r);
    var sEnc = encodeDerInteger(s);
    var body = Base64Util.concatBytes(rEnc, sEnc);
    return Base64Util.concatBytes(new Uint8Array([0x30]), encodeDerLength(body.length), body);
  }

  function decodeOid(bytes) {
    if (!bytes || bytes.length === 0) return '';
    var parts = [Math.floor(bytes[0] / 40), bytes[0] % 40];
    if (parts[0] > 2) {
      parts[1] += (parts[0] - 2) * 40;
      parts[0] = 2;
    }
    var val = 0;
    for (var i = 1; i < bytes.length; i++) {
      var b = bytes[i];
      val = val * 128 + (b & 0x7f);
      if ((b & 0x80) === 0) {
        parts.push(val);
        val = 0;
      }
    }
    return parts.join('.');
  }

  function oidLabel(oid) {
    return OID_NAMES[oid] ? OID_NAMES[oid] + ' (' + oid + ')' : oid;
  }

  function decodeAsn1Time(node) {
    if (!node) return null;
    var s = Base64Util.bytesToUtf8(node.valueBytes);
    if (node.tag === 0x17) {
      // UTCTime: YYMMDDHHMMSSZ
      var m1 = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s);
      if (!m1) return s;
      var yy = parseInt(m1[1], 10);
      var year = yy >= 50 ? 1900 + yy : 2000 + yy;
      return year + '-' + m1[2] + '-' + m1[3] + 'T' + m1[4] + ':' + m1[5] + ':' + m1[6] + 'Z';
    }
    if (node.tag === 0x18) {
      // GeneralizedTime: YYYYMMDDHHMMSSZ
      var m2 = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(s);
      if (!m2) return s;
      return m2[1] + '-' + m2[2] + '-' + m2[3] + 'T' + m2[4] + ':' + m2[5] + ':' + m2[6] + 'Z';
    }
    return s;
  }

  function decodeAsn1String(node) {
    if (!node) return '';
    return Base64Util.bytesToUtf8(node.valueBytes);
  }

  function decodeRdName(nameNode) {
    if (!nameNode || !nameNode.children) return '';
    var parts = [];
    for (var i = 0; i < nameNode.children.length; i++) {
      var rdn = nameNode.children[i];
      if (!rdn.children) continue;
      for (var j = 0; j < rdn.children.length; j++) {
        var atv = rdn.children[j];
        if (atv.children && atv.children.length >= 2) {
          var oid = decodeOid(atv.children[0].valueBytes);
          var key = OID_NAMES[oid] || oid;
          var val = decodeAsn1String(atv.children[1]);
          parts.push(key + '=' + val);
        }
      }
    }
    return parts.join(', ');
  }

  function parseSpkiInfo(derInput) {
    var root = derInput && derInput.children ? derInput : parseDer(derInput);
    if (root.tag !== 0x30 || !root.children || root.children.length < 2) {
      throw derError('DER_INVALID_SPKI', 'Invalid SubjectPublicKeyInfo structure.');
    }
    var algSeq = root.children[0];
    var spkBitStr = root.children[1];
    if (!algSeq.children || algSeq.children.length < 1 || algSeq.children[0].tag !== 0x06) {
      throw derError('DER_INVALID_SPKI', 'Missing algorithm OID in SPKI.');
    }
    var algOid = decodeOid(algSeq.children[0].valueBytes);
    var paramOid = null;
    if (algSeq.children.length >= 2 && algSeq.children[1].tag === 0x06) {
      paramOid = decodeOid(algSeq.children[1].valueBytes);
    }
    var keyBytes = spkBitStr.valueBytes.length > 0 ? spkBitStr.valueBytes.slice(1) : new Uint8Array(0);
    var info = {
      algorithmOid: algOid,
      algorithm: OID_NAMES[algOid] || algOid,
      curveOid: paramOid,
      curve: paramOid ? (OID_NAMES[paramOid] || paramOid) : null,
      keyByteLength: keyBytes.length
    };
    if (algOid === '1.2.840.113549.1.1.1') {
      try {
        var rsaSeq = parseDer(keyBytes);
        if (rsaSeq.children && rsaSeq.children.length >= 2) {
          var mod = rsaSeq.children[0].valueBytes;
          if (mod[0] === 0x00) mod = mod.slice(1);
          info.modulusBits = mod.length * 8;
        }
      } catch (_e) {
        // Leave modulusBits unset
      }
    }
    return info;
  }

  function parseX509BasicInfo(derInput) {
    var root = parseDer(derInput);
    if (root.tag !== 0x30 || !root.children || root.children.length < 3) {
      throw derError('DER_INVALID_X509', 'Invalid X.509 certificate structure.');
    }
    var tbs = root.children[0];
    var sigAlgNode = root.children[1];
    if (tbs.tag !== 0x30 || !tbs.children) {
      throw derError('DER_INVALID_X509', 'Missing TBSCertificate SEQUENCE.');
    }

    var idx = 0;
    var version = 1;
    if (tbs.children[0] && tbs.children[0].tag === 0xa0) {
      var vNode = tbs.children[0].children && tbs.children[0].children[0];
      if (vNode && vNode.valueBytes.length > 0) version = vNode.valueBytes[0] + 1;
      idx = 1;
    }

    var serialNode = tbs.children[idx++];
    var tbsSigAlg = tbs.children[idx++];
    var issuerNode = tbs.children[idx++];
    var validityNode = tbs.children[idx++];
    var subjectNode = tbs.children[idx++];
    var spkiNode = tbs.children[idx++];

    var sigOid = '';
    if (sigAlgNode.children && sigAlgNode.children[0]) {
      sigOid = decodeOid(sigAlgNode.children[0].valueBytes);
    } else if (tbsSigAlg && tbsSigAlg.children && tbsSigAlg.children[0]) {
      sigOid = decodeOid(tbsSigAlg.children[0].valueBytes);
    }

    var notBefore = null;
    var notAfter = null;
    if (validityNode && validityNode.children && validityNode.children.length >= 2) {
      notBefore = decodeAsn1Time(validityNode.children[0]);
      notAfter = decodeAsn1Time(validityNode.children[1]);
    }

    var publicKey = null;
    if (spkiNode) {
      try {
        publicKey = parseSpkiInfo(spkiNode);
      } catch (_e) {
        publicKey = null;
      }
    }

    var now = Date.now();
    var expired = false;
    var notYetValid = false;
    if (notAfter) {
      var afterMs = Date.parse(notAfter);
      if (!isNaN(afterMs) && afterMs < now) expired = true;
    }
    if (notBefore) {
      var beforeMs = Date.parse(notBefore);
      if (!isNaN(beforeMs) && beforeMs > now) notYetValid = true;
    }

    return {
      version: version,
      serialHex: serialNode ? Base64Util.bytesToHex(serialNode.valueBytes, ':') : '',
      signatureAlgorithmOid: sigOid,
      signatureAlgorithm: OID_NAMES[sigOid] || sigOid,
      isSha1: sigOid === '1.2.840.113549.1.1.5' || sigOid === '1.2.840.10045.4.1',
      issuer: decodeRdName(issuerNode),
      subject: decodeRdName(subjectNode),
      notBefore: notBefore,
      notAfter: notAfter,
      expired: expired,
      notYetValid: notYetValid,
      publicKey: publicKey,
      verificationNote: 'Read-only certificate metadata only; full chain and revocation checks are not performed.'
    };
  }

  function pemToDer(pemString) {
    if (typeof pemString !== 'string') {
      throw new TypeError('PEM input must be a string.');
    }
    var match = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/.exec(pemString.trim());
    if (!match) {
      throw new Error('Invalid PEM format (expected -----BEGIN ...----- / -----END ...----- block).');
    }
    var label = match[1].trim();
    var body = match[2].replace(/[\r\n\t ]+/g, '');
    return {
      label: label,
      bytes: Base64Util.base64ToBytes(body, { allowWhitespace: false })
    };
  }

  function toJsonSafe(value) {
    if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
      return value;
    }
    if (typeof value === 'bigint') return value.toString(10) + 'n';
    if (value instanceof Uint8Array) {
      return {
        _type: 'bytes',
        length: value.length,
        base64url: Base64Util.bytesToBase64Url(value),
        hex: Base64Util.bytesToHex(value.subarray(0, 64)) + (value.length > 64 ? '…' : '')
      };
    }
    if (Array.isArray(value)) {
      return value.map(toJsonSafe);
    }
    if (value instanceof Map) {
      var entries = [];
      value.forEach(function (v, k) {
        entries.push({ key: toJsonSafe(k), value: toJsonSafe(v) });
      });
      return entries;
    }
    if (typeof value === 'object') {
      if (value.__cborTag !== undefined) {
        return { _tag: value.__cborTag, value: toJsonSafe(value.value) };
      }
      var out = {};
      Object.keys(value).forEach(function (k) {
        out[k] = toJsonSafe(value[k]);
      });
      return out;
    }
    return String(value);
  }

  return {
    DEFAULT_MAX_DEPTH: DEFAULT_MAX_DEPTH,
    DEFAULT_MAX_BYTES: DEFAULT_MAX_BYTES,
    DEFAULT_MAX_ITEMS: DEFAULT_MAX_ITEMS,
    decodeCbor: decodeCbor,
    encodeCbor: encodeCbor,
    parseDer: parseDer,
    derToP1363: derToP1363,
    p1363ToDer: p1363ToDer,
    decodeOid: decodeOid,
    oidLabel: oidLabel,
    parseSpkiInfo: parseSpkiInfo,
    parseX509BasicInfo: parseX509BasicInfo,
    pemToDer: pemToDer,
    toJsonSafe: toJsonSafe
  };
}));
