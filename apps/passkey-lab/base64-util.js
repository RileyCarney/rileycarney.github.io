/* ============================================================
   base64-util.js — Strict Base64, Base64URL, UTF-8 & hex utilities
   UMD: window.Base64Util / module.exports
   Strictly ephemeral: zero persistent storage, zero network calls.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Base64Util = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var BASE64URL_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
  var BASE64URL_STRICT_RE = /^[A-Za-z0-9\-_]*$/;
  var HEX_RE = /^[0-9a-fA-F]*$/;

  function toUint8Array(input) {
    if (input instanceof Uint8Array) {
      return input;
    }
    if (input instanceof ArrayBuffer) {
      return new Uint8Array(input);
    }
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new TypeError('Expected Uint8Array, ArrayBuffer, or typed array view.');
  }

  function bytesToBase64(input) {
    var bytes = toUint8Array(input);
    var out = '';
    var i;
    for (i = 0; i < bytes.length; i += 3) {
      var b0 = bytes[i];
      var hasB1 = i + 1 < bytes.length;
      var hasB2 = i + 2 < bytes.length;
      var b1 = hasB1 ? bytes[i + 1] : 0;
      var b2 = hasB2 ? bytes[i + 2] : 0;
      var triplet = (b0 << 16) | (b1 << 8) | b2;
      out += BASE64_CHARS.charAt((triplet >> 18) & 0x3f);
      out += BASE64_CHARS.charAt((triplet >> 12) & 0x3f);
      out += hasB1 ? BASE64_CHARS.charAt((triplet >> 6) & 0x3f) : '=';
      out += hasB2 ? BASE64_CHARS.charAt(triplet & 0x3f) : '=';
    }
    return out;
  }

  function bytesToBase64Url(input) {
    return bytesToBase64(input)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  function decodeBase64Core(str, alphabet) {
    var len = str.length;
    if (len === 0) return new Uint8Array(0);
    var map = new Int16Array(128);
    map.fill(-1);
    for (var k = 0; k < 64; k++) {
      map[alphabet.charCodeAt(k)] = k;
    }

    var padCount = 0;
    if (str.charCodeAt(len - 1) === 61) padCount++;
    if (len >= 2 && str.charCodeAt(len - 2) === 61) padCount++;

    var outLen = (len / 4) * 3 - padCount;
    var out = new Uint8Array(outLen);
    var oi = 0;

    for (var i = 0; i < len; i += 4) {
      var c0 = str.charCodeAt(i);
      var c1 = str.charCodeAt(i + 1);
      var c2 = str.charCodeAt(i + 2);
      var c3 = str.charCodeAt(i + 3);

      var v0 = c0 < 128 ? map[c0] : -1;
      var v1 = c1 < 128 ? map[c1] : -1;
      var v2 = c2 === 61 ? 0 : (c2 < 128 ? map[c2] : -1);
      var v3 = c3 === 61 ? 0 : (c3 < 128 ? map[c3] : -1);

      if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
        throw new Error('Invalid Base64 character encountered.');
      }

      // Enforce zero non-canonical trailing padding bits
      if (c2 === 61 && (v1 & 0x0f) !== 0) {
        throw new Error('Invalid Base64 padding bits (non-zero trailing bits).');
      }
      if (c3 === 61 && c2 !== 61 && (v2 & 0x03) !== 0) {
        throw new Error('Invalid Base64 padding bits (non-zero trailing bits).');
      }

      var triplet = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
      if (oi < outLen) out[oi++] = (triplet >> 16) & 0xff;
      if (oi < outLen) out[oi++] = (triplet >> 8) & 0xff;
      if (oi < outLen) out[oi++] = triplet & 0xff;
    }

    return out;
  }

  function base64ToBytes(str, options) {
    if (typeof str !== 'string') {
      throw new TypeError('Base64 input must be a string.');
    }
    var opts = options || {};
    var cleaned = opts.allowWhitespace !== false ? str.replace(/[\r\n\t ]+/g, '') : str;
    if (cleaned.length === 0) return new Uint8Array(0);
    if (cleaned.length % 4 !== 0) {
      throw new Error('Invalid Base64 length: must be a multiple of 4.');
    }
    if (!BASE64_RE.test(cleaned)) {
      throw new Error('Invalid Base64 format.');
    }
    return decodeBase64Core(cleaned, BASE64_CHARS);
  }

  function base64UrlToBytes(str, options) {
    if (typeof str !== 'string') {
      throw new TypeError('Base64URL input must be a string.');
    }
    var opts = options || {};
    var cleaned = opts.allowWhitespace ? str.replace(/[\r\n\t ]+/g, '') : str.trim();
    if (cleaned.length === 0) return new Uint8Array(0);

    var allowPadding = Boolean(opts.allowPadding);
    var re = allowPadding ? /^[A-Za-z0-9\-_]*={0,2}$/ : BASE64URL_STRICT_RE;
    if (!re.test(cleaned)) {
      throw new Error('Invalid Base64URL characters (expected A-Z, a-z, 0-9, -, _).');
    }

    var unpadded = cleaned.replace(/=+$/, '');
    if (allowPadding && cleaned.length !== unpadded.length && cleaned.length % 4 !== 0) {
      throw new Error('Invalid Base64URL padding length.');
    }
    var rem = unpadded.length % 4;
    if (rem === 1) {
      throw new Error('Invalid Base64URL length (mod 4 cannot equal 1).');
    }

    var padded = unpadded;
    if (rem === 2) padded += '==';
    else if (rem === 3) padded += '=';

    return decodeBase64Core(padded, BASE64URL_CHARS);
  }

  function bytesToUtf8(input, options) {
    var bytes = toUint8Array(input);
    var fatal = Boolean(options && options.fatal);
    if (typeof TextDecoder !== 'undefined') {
      var decoder = new TextDecoder('utf-8', { fatal: fatal });
      return decoder.decode(bytes);
    }
    // Minimal UTF-8 fallback
    var out = '';
    var i = 0;
    while (i < bytes.length) {
      var b0 = bytes[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
        var b1 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
      } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
        var c1 = bytes[i++];
        var c2 = bytes[i++];
        out += String.fromCharCode(((b0 & 0x0f) << 12) | ((c1 & 0x3f) << 6) | (c2 & 0x3f));
      } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
        var d1 = bytes[i++];
        var d2 = bytes[i++];
        var d3 = bytes[i++];
        var cp = ((b0 & 0x07) << 18) | ((d1 & 0x3f) << 12) | ((d2 & 0x3f) << 6) | (d3 & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else if (fatal) {
        throw new Error('Invalid UTF-8 byte sequence.');
      } else {
        out += '\ufffd';
      }
    }
    return out;
  }

  function utf8ToBytes(str) {
    if (typeof str !== 'string') {
      throw new TypeError('UTF-8 input must be a string.');
    }
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var cp = str.charCodeAt(i);
      if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
        var low = str.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
          i++;
        }
      }
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
    return new Uint8Array(out);
  }

  function bytesToHex(input, separator) {
    var bytes = toUint8Array(input);
    var sep = typeof separator === 'string' ? separator : '';
    var parts = new Array(bytes.length);
    for (var i = 0; i < bytes.length; i++) {
      parts[i] = bytes[i].toString(16).padStart(2, '0');
    }
    return parts.join(sep);
  }

  function hexToBytes(hex) {
    if (typeof hex !== 'string') {
      throw new TypeError('Hex input must be a string.');
    }
    var cleaned = hex.replace(/[\s:_-]+/g, '');
    if (cleaned.length % 2 !== 0) {
      throw new Error('Hex string must have an even number of characters.');
    }
    if (!HEX_RE.test(cleaned)) {
      throw new Error('Invalid hex characters.');
    }
    var out = new Uint8Array(cleaned.length / 2);
    for (var i = 0; i < out.length; i++) {
      out[i] = parseInt(cleaned.substr(i * 2, 2), 16);
    }
    return out;
  }

  function formatHexDump(input, options) {
    var bytes = toUint8Array(input);
    var opts = options || {};
    var width = opts.bytesPerLine || 16;
    var baseOffset = opts.baseOffset || 0;
    var maxBytes = typeof opts.maxBytes === 'number' ? opts.maxBytes : 4096;
    var truncated = bytes.length > maxBytes;
    var len = truncated ? maxBytes : bytes.length;
    var lines = [];

    for (var i = 0; i < len; i += width) {
      var addr = (baseOffset + i).toString(16).padStart(4, '0');
      var hexCols = [];
      var ascii = '';
      for (var j = 0; j < width; j++) {
        if (i + j < len) {
          var b = bytes[i + j];
          hexCols.push(b.toString(16).padStart(2, '0'));
          ascii += (b >= 0x20 && b <= 0x7e) ? String.fromCharCode(b) : '.';
        } else {
          hexCols.push('  ');
          ascii += ' ';
        }
      }
      var left = hexCols.slice(0, Math.min(8, width)).join(' ');
      var right = width > 8 ? '  ' + hexCols.slice(8).join(' ') : '';
      lines.push(addr + '  ' + left + right + '  |' + ascii + '|');
    }
    if (truncated) {
      lines.push('... (' + (bytes.length - maxBytes) + ' more bytes truncated)');
    }
    return lines.join('\n');
  }

  function bytesEqual(a, b) {
    var ba = toUint8Array(a);
    var bb = toUint8Array(b);
    if (ba.length !== bb.length) return false;
    var diff = 0;
    for (var i = 0; i < ba.length; i++) {
      diff |= ba[i] ^ bb[i];
    }
    return diff === 0;
  }

  function concatBytes() {
    var total = 0;
    var arrays = new Array(arguments.length);
    for (var i = 0; i < arguments.length; i++) {
      arrays[i] = toUint8Array(arguments[i]);
      total += arrays[i].length;
    }
    var out = new Uint8Array(total);
    var offset = 0;
    for (var j = 0; j < arrays.length; j++) {
      out.set(arrays[j], offset);
      offset += arrays[j].length;
    }
    return out;
  }

  function readUint16BE(bytes, offset) {
    if (offset + 2 > bytes.length) throw new Error('Buffer underflow reading uint16.');
    return (bytes[offset] << 8) | bytes[offset + 1];
  }

  function readUint32BE(bytes, offset) {
    if (offset + 4 > bytes.length) throw new Error('Buffer underflow reading uint32.');
    return ((bytes[offset] * 0x1000000) + ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])) >>> 0;
  }

  function formatUuid(bytes16) {
    var b = toUint8Array(bytes16);
    if (b.length !== 16) {
      throw new Error('UUID requires exactly 16 bytes.');
    }
    var h = bytesToHex(b);
    return (
      h.slice(0, 8) + '-' +
      h.slice(8, 12) + '-' +
      h.slice(12, 16) + '-' +
      h.slice(16, 20) + '-' +
      h.slice(20, 32)
    );
  }

  function getSubtleCrypto() {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
      return globalThis.crypto.subtle;
    }
    return null;
  }

  function randomBytes(length) {
    var out = new Uint8Array(length);
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(out);
      return out;
    }
    throw new Error('Cryptographically secure random source unavailable.');
  }

  function sha256(input) {
    var subtle = getSubtleCrypto();
    if (!subtle) {
      return Promise.reject(new Error('Web Crypto API (crypto.subtle) is unavailable in this context.'));
    }
    return subtle.digest('SHA-256', toUint8Array(input)).then(function (buf) {
      return new Uint8Array(buf);
    });
  }

  return {
    toUint8Array: toUint8Array,
    bytesToBase64: bytesToBase64,
    bytesToBase64Url: bytesToBase64Url,
    base64ToBytes: base64ToBytes,
    base64UrlToBytes: base64UrlToBytes,
    bytesToUtf8: bytesToUtf8,
    utf8ToBytes: utf8ToBytes,
    bytesToHex: bytesToHex,
    hexToBytes: hexToBytes,
    formatHexDump: formatHexDump,
    bytesEqual: bytesEqual,
    concatBytes: concatBytes,
    readUint16BE: readUint16BE,
    readUint32BE: readUint32BE,
    formatUuid: formatUuid,
    getSubtleCrypto: getSubtleCrypto,
    randomBytes: randomBytes,
    sha256: sha256
  };
}));
