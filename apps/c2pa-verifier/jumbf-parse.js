/*!
 * jumbf-parse.js — Pure-JS C2PA container & JUMBF tree parser (UMD)
 * Supports JPEG (multi-segment APP11), PNG (caBX), WebP (C2PA/JUMB),
 * and ISOBMFF / MP4 / MOV (uuid C2PA boxes, including Blob.slice() streaming).
 * Zero external dependencies. Strict bounds, depth, and box-count caps.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.C2PA_JUMBF = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const MAX_DEPTH = 16;
  const MAX_BOXES = 10000;
  const DEFAULT_STREAM_THRESHOLD = 256 * 1024 * 1024; // 256 MB

  // C2PA Manifest Store JUMBF UUID: d8fec3d6-1b0e-483c-9297-5828877ec481
  const C2PA_UUID_HEX = 'd8fec3d61b0e483c92975828877ec481';
  const C2PA_UUID = new Uint8Array([
    0xd8, 0xfe, 0xc3, 0xd6, 0x1b, 0x0e, 0x48, 0x3c,
    0x92, 0x97, 0x58, 0x28, 0x87, 0x7e, 0xc4, 0x81,
  ]);

  // C2PA JUMBF content-type UUIDs (4-char prefix in hex for readable labels)
  const JUMBF_TYPE_UUIDS = {
    '6332706100110010800000aa00389b71': 'c2pa',
    '63326d6100110010800000aa00389b71': 'c2pa.manifest',
    '6332617300110010800000aa00389b71': 'c2pa.assertions',
    '6332636c00110010800000aa00389b71': 'c2pa.claim',
    '6332637300110010800000aa00389b71': 'c2pa.signature',
    '63626f7200110010800000aa00389b71': 'cbor',
    '6a736f6e00110010800000aa00389b71': 'json',
    '6269646200110010800000aa00389b71': 'embedded',
    '6332736800110010800000aa00389b71': 'c2pa.soft-binding',
  };

  const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes, start, length) {
    const s = start || 0;
    const end = length !== undefined ? s + length : bytes.length;
    let c = 0xffffffff;
    for (let i = s; i < end; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }

  function readU16BE(buf, off) {
    return ((buf[off] << 8) | buf[off + 1]) >>> 0;
  }

  function readU32BE(buf, off) {
    return (
      ((buf[off] << 24) >>> 0) +
      (buf[off + 1] << 16) +
      (buf[off + 2] << 8) +
      buf[off + 3]
    ) >>> 0;
  }

  function readU32LE(buf, off) {
    return (
      buf[off] +
      (buf[off + 1] << 8) +
      (buf[off + 2] << 16) +
      ((buf[off + 3] << 24) >>> 0)
    ) >>> 0;
  }

  function readU64BE(buf, off) {
    const hi = readU32BE(buf, off);
    const lo = readU32BE(buf, off + 4);
    // Reject sizes exceeding MAX_SAFE_INTEGER to avoid precision loss
    if (hi > 0x001fffff) return null;
    return hi * 0x100000000 + lo;
  }

  function readAscii(buf, off, len) {
    let out = '';
    const end = Math.min(buf.length, off + len);
    for (let i = off; i < end; i++) {
      out += String.fromCharCode(buf[i]);
    }
    return out;
  }

  function bytesToHex(buf, off, len) {
    const s = off || 0;
    const end = len !== undefined ? Math.min(buf.length, s + len) : buf.length;
    let hex = '';
    for (let i = s; i < end; i++) {
      hex += buf[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function concatBytes(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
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

  function detectFormat(input) {
    const buf = toUint8Array(input);
    if (buf.length < 4) return 'unknown';
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buf.length >= 8) {
      let isPng = true;
      for (let i = 0; i < 8; i++) {
        if (buf[i] !== PNG_SIG[i]) { isPng = false; break; }
      }
      if (isPng) return 'png';
    }
    // WebP: RIFF....WEBP
    if (buf.length >= 12 &&
        readAscii(buf, 0, 4) === 'RIFF' &&
        readAscii(buf, 8, 4) === 'WEBP') {
      return 'webp';
    }
    // ISOBMFF (MP4, MOV, HEIF, AVIF, etc.): size + 'ftyp'
    if (buf.length >= 12 && readAscii(buf, 4, 4) === 'ftyp') {
      return 'isobmff';
    }
    return 'unknown';
  }

  /**
   * Parse an ISO/IEC 19566-5 JUMBF Description Box ('jumd') payload.
   */
  function parseJumdPayload(payload) {
    if (payload.length < 17) {
      return { ok: false, error: 'jumd box payload too short' };
    }
    const typeUuidHex = bytesToHex(payload, 0, 16);
    const toggles = payload[16];
    let pos = 17;
    const result = {
      ok: true,
      typeUuid: typeUuidHex,
      typeName: JUMBF_TYPE_UUIDS[typeUuidHex] || 'unknown',
      toggles,
      requestable: !!(toggles & 0x01),
      label: null,
      id: null,
      hash: null,
    };

    // Bit 1 (0x02): label present (null-terminated UTF-8 string)
    if (toggles & 0x02) {
      let nul = -1;
      for (let i = pos; i < payload.length; i++) {
        if (payload[i] === 0) { nul = i; break; }
      }
      if (nul === -1) {
        return { ok: false, error: 'unterminated jumd label' };
      }
      result.label = decodeUtf8(payload.subarray(pos, nul));
      pos = nul + 1;
    }

    // Bit 2 (0x04): ID present (4-byte unsigned int)
    if (toggles & 0x04) {
      if (pos + 4 > payload.length) {
        return { ok: false, error: 'truncated jumd id' };
      }
      result.id = readU32BE(payload, pos);
      pos += 4;
    }

    // Bit 3 (0x08): SHA-256 hash present (32 bytes)
    if (toggles & 0x08) {
      if (pos + 32 > payload.length) {
        return { ok: false, error: 'truncated jumd hash' };
      }
      result.hash = bytesToHex(payload, pos, 32);
      pos += 32;
    }

    return result;
  }

  /**
   * Parse JUMBF boxes within [offset, offset + length) of buf.
   * Enforces strict bounds, MAX_DEPTH, and MAX_BOXES.
   */
  function parseJumbfBox(input, offset, length, opts) {
    const buf = toUint8Array(input);
    const options = opts || {};
    const maxDepth = typeof options.maxDepth === 'number' ? Math.min(options.maxDepth, MAX_DEPTH) : MAX_DEPTH;
    const maxBoxes = typeof options.maxBoxes === 'number' ? Math.min(options.maxBoxes, MAX_BOXES) : MAX_BOXES;

    const start = offset !== undefined ? offset : 0;
    const len = length !== undefined ? length : (buf.length - start);
    if (!Number.isFinite(start) || !Number.isFinite(len) || start < 0 || len < 0 || start + len > buf.length) {
      return { ok: false, boxes: [], boxCount: 0, error: 'Invalid JUMBF slice bounds' };
    }

    const state = { boxCount: 0, truncated: false, warnings: [] };

    function parseRange(rangeStart, rangeEnd, depth) {
      if (depth > maxDepth) {
        state.truncated = true;
        state.warnings.push('Exceeded maximum JUMBF nesting depth (' + maxDepth + ')');
        return { ok: false, boxes: [], error: 'Exceeded maximum JUMBF nesting depth' };
      }
      const boxes = [];
      let pos = rangeStart;

      while (pos < rangeEnd) {
        if (state.boxCount >= maxBoxes) {
          state.truncated = true;
          state.warnings.push('Exceeded maximum JUMBF box count (' + maxBoxes + ')');
          return { ok: false, boxes, error: 'Exceeded maximum JUMBF box count' };
        }
        const remaining = rangeEnd - pos;
        if (remaining < 8) {
          return { ok: false, boxes, error: 'Truncated box header at offset ' + pos };
        }

        const lbox = readU32BE(buf, pos);
        const type = readAscii(buf, pos + 4, 4);
        let headerSize = 8;
        let boxSize = lbox;

        if (lbox === 1) {
          if (remaining < 16) {
            return { ok: false, boxes, error: 'Truncated extended XLBox header at offset ' + pos };
          }
          const xl = readU64BE(buf, pos + 8);
          if (xl === null || xl < 16) {
            return { ok: false, boxes, error: 'Invalid XLBox size at offset ' + pos };
          }
          headerSize = 16;
          boxSize = xl;
        } else if (lbox === 0) {
          boxSize = remaining;
        } else if (lbox < 8) {
          return { ok: false, boxes, error: 'Invalid box size (' + lbox + ') at offset ' + pos };
        }

        if (boxSize > remaining || boxSize < headerSize) {
          return {
            ok: false,
            boxes,
            error: 'Box "' + type + '" size (' + boxSize + ') exceeds remaining bytes (' + remaining + ') at offset ' + pos,
          };
        }

        state.boxCount++;
        const payloadStart = pos + headerSize;
        const payloadEnd = pos + boxSize;
        const payload = buf.subarray(payloadStart, payloadEnd);

        const box = {
          type,
          offset: pos,
          size: boxSize,
          headerSize,
          payloadOffset: payloadStart,
          payloadLength: payload.length,
          payload,
          description: null,
          children: null,
        };

        if (type === 'jumd') {
          const desc = parseJumdPayload(payload);
          if (!desc.ok) {
            state.warnings.push('Invalid jumd at offset ' + pos + ': ' + desc.error);
          } else {
            box.description = desc;
          }
        } else if (type === 'jumb') {
          const childRes = parseRange(payloadStart, payloadEnd, depth + 1);
          if (!childRes.ok) {
            state.warnings.push(childRes.error);
            if (depth >= maxDepth) {
              return { ok: false, boxes, error: childRes.error };
            }
          }
          box.children = childRes.boxes;
          if (box.children.length > 0 && box.children[0].type === 'jumd' && box.children[0].description) {
            box.description = box.children[0].description;
          }
        }

        boxes.push(box);
        pos = payloadEnd;
      }

      return { ok: true, boxes };
    }

    const res = parseRange(start, start + len, 0);
    return {
      ok: res.ok && !state.truncated,
      boxes: res.boxes,
      root: res.boxes[0] || null,
      boxCount: state.boxCount,
      truncated: state.truncated,
      warnings: state.warnings,
      error: res.ok ? (state.truncated ? state.warnings[0] : null) : res.error,
    };
  }

  /**
   * Extract JPEG APP11 (0xFFEB) JUMBF segments and reassemble them by (CI, En, Z).
   */
  function extractJpegJumbf(buf) {
    const warnings = [];
    const c2paRanges = [];
    const groups = new Map(); // key: `${ci}:${en}` -> { ci, en, packets: [] }

    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
      return { ok: false, format: 'jpeg', jumbfSegments: [], jumbfBytes: null, c2paRanges, warnings, error: 'Invalid JPEG header' };
    }

    let pos = 2;
    let foundSos = false;
    while (pos < buf.length - 1) {
      if (buf[pos] !== 0xff) {
        warnings.push('Unexpected non-marker byte in JPEG stream at offset ' + pos);
        break;
      }
      // Skip fill 0xFF bytes
      while (pos < buf.length && buf[pos] === 0xff) pos++;
      if (pos >= buf.length) break;

      const marker = buf[pos];
      const markerStart = pos - 1;
      pos++;

      // Standalone markers without length field
      if (marker === 0xd9) break; // EOI
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (marker === 0xda) { // SOS — image scan data follows
        foundSos = true;
        break;
      }

      if (pos + 2 > buf.length) {
        warnings.push('Truncated JPEG marker length at offset ' + markerStart);
        break;
      }
      const segLen = readU16BE(buf, pos);
      if (segLen < 2 || pos + segLen > buf.length) {
        return {
          ok: false,
          format: 'jpeg',
          jumbfSegments: [],
          jumbfBytes: null,
          c2paRanges,
          warnings,
          error: 'Corrupt JPEG segment length (' + segLen + ') at offset ' + markerStart,
        };
      }

      const dataStart = pos + 2;
      const dataEnd = pos + segLen;
      const totalSegEnd = dataEnd;

      // APP11 (0xEB)
      if (marker === 0xeb) {
        if (segLen >= 2 + 8) {
          const ci = readAscii(buf, dataStart, 2);
          if (ci === 'JP') {
            const en = readU16BE(buf, dataStart + 2);
            const z = readU32BE(buf, dataStart + 4);
            const payload = buf.subarray(dataStart + 8, dataEnd);
            c2paRanges.push({
              start: markerStart,
              length: totalSegEnd - markerStart,
              label: 'JPEG APP11 (En=' + en + ', Z=' + z + ')',
            });
            const key = ci + ':' + en;
            if (!groups.has(key)) groups.set(key, { ci, en, packets: [] });
            groups.get(key).packets.push({ z, payload, start: markerStart, length: totalSegEnd - markerStart });
          } else {
            warnings.push('Ignoring APP11 marker with unknown CI "' + ci + '" at offset ' + markerStart);
          }
        } else {
          warnings.push('Ignoring truncated APP11 marker at offset ' + markerStart);
        }
      }

      pos = dataEnd;
    }

    if (!foundSos && warnings.length === 0 && buf.length > 4) {
      // Allow minimal fixture containers without SOS only if valid EOI exists
    }

    // Reassemble sorted by (CI, En, Z)
    const sortedKeys = Array.from(groups.keys()).sort();
    const jumbfSegments = [];
    for (let k = 0; k < sortedKeys.length; k++) {
      const grp = groups.get(sortedKeys[k]);
      grp.packets.sort(function (a, b) { return a.z - b.z; });

      // Validate Z sequence: strictly contiguous starting at 1 (or 0 if single-packet uses 0)
      const seenZ = new Set();
      let seqError = null;
      const startZ = grp.packets.length > 0 ? grp.packets[0].z : 1;
      if (startZ !== 1 && startZ !== 0) {
        seqError = 'APP11 group ' + sortedKeys[k] + ' missing initial packet (starts at Z=' + startZ + ')';
      }
      for (let i = 0; i < grp.packets.length; i++) {
        const pkt = grp.packets[i];
        if (seenZ.has(pkt.z)) {
          seqError = 'Duplicate APP11 packet sequence Z=' + pkt.z + ' in group ' + sortedKeys[k];
          break;
        }
        seenZ.add(pkt.z);
        if (i > 0 && pkt.z !== grp.packets[i - 1].z + 1) {
          seqError = 'Missing APP11 packet sequence between Z=' + grp.packets[i - 1].z + ' and Z=' + pkt.z;
          break;
        }
      }

      if (seqError) {
        warnings.push(seqError);
        return {
          ok: false,
          format: 'jpeg',
          jumbfSegments,
          jumbfBytes: null,
          c2paRanges,
          warnings,
          error: seqError,
        };
      }

      const chunks = grp.packets.map(function (p) { return p.payload; });
      const combined = concatBytes(chunks);
      jumbfSegments.push({
        ci: grp.ci,
        en: grp.en,
        packetCount: grp.packets.length,
        bytes: combined,
      });
    }

    const jumbfBytes = jumbfSegments.length > 0 ? jumbfSegments[0].bytes : null;
    if (jumbfSegments.length > 1) {
      warnings.push('Multiple APP11 JUMBF instances found (' + jumbfSegments.length + '); inspecting first instance');
    }
    return { ok: true, format: 'jpeg', jumbfSegments, jumbfBytes, c2paRanges, warnings, error: null };
  }

  /**
   * Extract PNG 'caBX' chunks (C2PA JUMBF container).
   */
  function extractPngJumbf(buf) {
    const warnings = [];
    const c2paRanges = [];
    const jumbfSegments = [];

    if (buf.length < 8) {
      return { ok: false, format: 'png', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated PNG signature' };
    }

    let pos = 8;
    let sawIend = false;
    while (pos < buf.length) {
      if (pos + 12 > buf.length) {
        return { ok: false, format: 'png', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated PNG chunk at offset ' + pos };
      }
      const chunkLen = readU32BE(buf, pos);
      const chunkType = readAscii(buf, pos + 4, 4);
      const totalChunkLen = 12 + chunkLen;
      if (chunkLen > 0x7fffffff || pos + totalChunkLen > buf.length) {
        return {
          ok: false,
          format: 'png',
          jumbfSegments,
          jumbfBytes: null,
          c2paRanges,
          warnings,
          error: 'PNG chunk "' + chunkType + '" exceeds file bounds at offset ' + pos,
        };
      }
      if (chunkType === 'caBX') {
        const expectedCrc = readU32BE(buf, pos + 8 + chunkLen);
        const actualCrc = crc32(buf, pos + 4, 4 + chunkLen);
        if (expectedCrc !== actualCrc) {
          warnings.push('PNG caBX chunk CRC-32 mismatch at offset ' + pos + ' (expected ' + expectedCrc.toString(16) + ', got ' + actualCrc.toString(16) + ')');
        }
        const payload = buf.subarray(pos + 8, pos + 8 + chunkLen);
        c2paRanges.push({ start: pos, length: totalChunkLen, label: 'PNG caBX chunk' });
        jumbfSegments.push({ type: 'caBX', offset: pos, bytes: payload, crcValid: expectedCrc === actualCrc });
      }
      pos += totalChunkLen;
      if (chunkType === 'IEND') {
        sawIend = true;
        break;
      }
    }

    if (!sawIend) {
      warnings.push('PNG stream ended without IEND chunk');
    }

    const jumbfBytes = jumbfSegments.length > 0 ? jumbfSegments[0].bytes : null;
    return { ok: true, format: 'png', jumbfSegments, jumbfBytes, c2paRanges, warnings, error: null };
  }

  /**
   * Extract WebP 'C2PA' (or 'JUMB') RIFF chunks.
   */
  function extractWebpJumbf(buf) {
    const warnings = [];
    const c2paRanges = [];
    const jumbfSegments = [];

    if (buf.length < 12 || readAscii(buf, 0, 4) !== 'RIFF' || readAscii(buf, 8, 4) !== 'WEBP') {
      return { ok: false, format: 'webp', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Invalid WebP header' };
    }

    const riffSize = readU32LE(buf, 4);
    const maxEnd = Math.min(buf.length, 8 + riffSize);
    if (8 + riffSize > buf.length) {
      warnings.push('WebP RIFF size (' + riffSize + ') exceeds actual file length (' + buf.length + ')');
    }

    let pos = 12;
    while (pos < maxEnd) {
      if (pos + 8 > maxEnd) {
        warnings.push('Truncated WebP chunk header at offset ' + pos);
        break;
      }
      const fourcc = readAscii(buf, pos, 4);
      const chunkSize = readU32LE(buf, pos + 4);
      const paddedSize = chunkSize + (chunkSize & 1);
      const chunkEnd = pos + 8 + paddedSize;
      if (pos + 8 + chunkSize > buf.length) {
        return {
          ok: false,
          format: 'webp',
          jumbfSegments,
          jumbfBytes: null,
          c2paRanges,
          warnings,
          error: 'WebP chunk "' + fourcc + '" exceeds file bounds at offset ' + pos,
        };
      }
      if (fourcc === 'C2PA' || fourcc === 'JUMB') {
        const payload = buf.subarray(pos + 8, pos + 8 + chunkSize);
        c2paRanges.push({
          start: pos,
          length: Math.min(buf.length - pos, 8 + paddedSize),
          label: 'WebP ' + fourcc + ' chunk',
        });
        jumbfSegments.push({ type: fourcc, offset: pos, bytes: payload });
      }
      pos = chunkEnd;
    }

    const jumbfBytes = jumbfSegments.length > 0 ? jumbfSegments[0].bytes : null;
    return { ok: true, format: 'webp', jumbfSegments, jumbfBytes, c2paRanges, warnings, error: null };
  }

  /**
   * Extract ISOBMFF (MP4/MOV/HEIF/AVIF) C2PA uuid box.
   */
  function extractIsobmffJumbf(buf) {
    const warnings = [];
    const c2paRanges = [];
    const jumbfSegments = [];

    if (buf.length < 12) {
      return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated ISOBMFF file' };
    }

    let pos = 0;
    let boxCount = 0;
    while (pos < buf.length) {
      if (boxCount >= MAX_BOXES) {
        warnings.push('Exceeded maximum top-level ISOBMFF box count (' + MAX_BOXES + ')');
        break;
      }
      const remaining = buf.length - pos;
      if (remaining < 8) {
        warnings.push('Truncated ISOBMFF box header at offset ' + pos);
        break;
      }
      const size32 = readU32BE(buf, pos);
      const type = readAscii(buf, pos + 4, 4);
      let headerSize = 8;
      let boxSize = size32;

      if (size32 === 1) {
        if (remaining < 16) {
          return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated 64-bit ISOBMFF box header at offset ' + pos };
        }
        const sz64 = readU64BE(buf, pos + 8);
        if (sz64 === null || sz64 < 16) {
          return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Invalid 64-bit ISOBMFF box size at offset ' + pos };
        }
        headerSize = 16;
        boxSize = sz64;
      } else if (size32 === 0) {
        boxSize = remaining;
      } else if (size32 < 8) {
        return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Invalid ISOBMFF box size (' + size32 + ') at offset ' + pos };
      }

      if (boxSize > remaining) {
        return {
          ok: false,
          format: 'isobmff',
          jumbfSegments,
          jumbfBytes: null,
          c2paRanges,
          warnings,
          error: 'ISOBMFF box "' + type + '" size (' + boxSize + ') exceeds remaining bytes (' + remaining + ') at offset ' + pos,
        };
      }

      boxCount++;
      if (type === 'uuid' && boxSize >= headerSize + 16) {
        const uuidHex = bytesToHex(buf, pos + headerSize, 16);
        if (uuidHex === C2PA_UUID_HEX) {
          // C2PA in ISOBMFF uses uuid box with 16-byte usertype, then optional 4-byte version/flags or raw JUMBF.
          // Per C2PA spec 2.x, uuid payload starts with 16-byte UUID, followed by 4-byte version(0)+flags(0)
          // only in certain fullbox encodings, or directly a 'jumb' box. Support both cleanly.
          const afterUuid = pos + headerSize + 16;
          const payloadEnd = pos + boxSize;
          let jumbfStart = afterUuid;
          if (payloadEnd - afterUuid >= 12) {
            const maybeType = readAscii(buf, afterUuid + 4, 4);
            if (maybeType !== 'jumb' && payloadEnd - afterUuid >= 16) {
              const afterFullBox = readAscii(buf, afterUuid + 8, 4);
              if (afterFullBox === 'jumb') jumbfStart = afterUuid + 4;
            }
          }
          const payload = buf.subarray(jumbfStart, payloadEnd);
          c2paRanges.push({ start: pos, length: boxSize, label: 'ISOBMFF C2PA uuid box' });
          jumbfSegments.push({ type: 'uuid', uuid: uuidHex, offset: pos, size: boxSize, bytes: payload });
        }
      } else if (type === 'jumb') {
        const payload = buf.subarray(pos, pos + boxSize);
        c2paRanges.push({ start: pos, length: boxSize, label: 'ISOBMFF jumb box' });
        jumbfSegments.push({ type: 'jumb', offset: pos, size: boxSize, bytes: payload });
      }

      pos += boxSize;
    }

    const jumbfBytes = jumbfSegments.length > 0 ? jumbfSegments[0].bytes : null;
    return { ok: true, format: 'isobmff', jumbfSegments, jumbfBytes, c2paRanges, warnings, error: null };
  }

  /**
   * Async offset-scanning mode for large ISOBMFF/MP4/MOV files using Blob.slice().
   * Never reads the entire video file into memory.
   */
  async function scanIsobmffFromBlob(blob, opts) {
    const warnings = [];
    const c2paRanges = [];
    const jumbfSegments = [];
    const totalSize = blob.size;
    const onProgress = opts && typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const maxJumbfBytes = (opts && opts.maxJumbfBytes) || (64 * 1024 * 1024);

    if (totalSize < 12) {
      return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated ISOBMFF file' };
    }

    let pos = 0;
    let boxCount = 0;
    while (pos < totalSize) {
      if (boxCount >= MAX_BOXES) {
        warnings.push('Exceeded maximum top-level ISOBMFF box count (' + MAX_BOXES + ')');
        break;
      }
      const remaining = totalSize - pos;
      if (remaining < 8) {
        warnings.push('Truncated ISOBMFF box header at offset ' + pos);
        break;
      }

      const headBuf = new Uint8Array(await blob.slice(pos, Math.min(totalSize, pos + 32)).arrayBuffer());
      const size32 = readU32BE(headBuf, 0);
      const type = readAscii(headBuf, 4, 4);
      let headerSize = 8;
      let boxSize = size32;

      if (size32 === 1) {
        if (headBuf.length < 16) {
          return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Truncated 64-bit box header at offset ' + pos };
        }
        const sz64 = readU64BE(headBuf, 8);
        if (sz64 === null || sz64 < 16) {
          return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Invalid 64-bit box size at offset ' + pos };
        }
        headerSize = 16;
        boxSize = sz64;
      } else if (size32 === 0) {
        boxSize = remaining;
      } else if (size32 < 8) {
        return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'Invalid ISOBMFF box size at offset ' + pos };
      }

      if (boxSize > remaining) {
        return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'ISOBMFF box "' + type + '" exceeds file size' };
      }

      boxCount++;
      if (type === 'uuid' && boxSize >= headerSize + 16 && headBuf.length >= headerSize + 16) {
        const uuidHex = bytesToHex(headBuf, headerSize, 16);
        if (uuidHex === C2PA_UUID_HEX) {
          const innerSize = boxSize - headerSize - 16;
          if (innerSize > maxJumbfBytes) {
            return { ok: false, format: 'isobmff', jumbfSegments, jumbfBytes: null, c2paRanges, warnings, error: 'C2PA uuid box exceeds memory limit (' + innerSize + ' bytes)' };
          }
          const innerBuf = new Uint8Array(await blob.slice(pos + headerSize + 16, pos + boxSize).arrayBuffer());
          let jumbfSlice = innerBuf;
          if (innerBuf.length >= 16 && readAscii(innerBuf, 4, 4) !== 'jumb' && readAscii(innerBuf, 8, 4) === 'jumb') {
            jumbfSlice = innerBuf.subarray(4);
          }
          c2paRanges.push({ start: pos, length: boxSize, label: 'ISOBMFF C2PA uuid box' });
          jumbfSegments.push({ type: 'uuid', uuid: uuidHex, offset: pos, size: boxSize, bytes: jumbfSlice });
        }
      }

      pos += boxSize;
      if (onProgress) onProgress(Math.min(1, pos / totalSize));
    }

    const jumbfBytes = jumbfSegments.length > 0 ? jumbfSegments[0].bytes : null;
    const parseRes = jumbfBytes ? parseJumbfBox(jumbfBytes, 0, jumbfBytes.length, opts) : null;
    const manifestStore = parseRes && parseRes.boxes ? extractManifestStoreInfo(parseRes.boxes) : null;

    return {
      ok: parseRes ? parseRes.ok : true,
      format: 'isobmff',
      jumbfSegments,
      jumbfBytes,
      boxes: parseRes ? parseRes.boxes : [],
      manifestStore,
      c2paRanges,
      warnings: warnings.concat(parseRes ? parseRes.warnings : []),
      error: parseRes ? parseRes.error : null,
      streamed: true,
    };
  }

  /**
   * Extract normalized manifest/assertion/claim/signature boxes from parsed JUMBF tree.
   */
  function extractManifestStoreInfo(boxes) {
    const manifests = [];
    if (!Array.isArray(boxes) || boxes.length === 0) {
      return { manifests: [], activeManifest: null };
    }

    // Collect candidate manifest superboxes (either direct children of top 'c2pa' store, or top-level themselves)
    const candidateManifests = [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b || b.type !== 'jumb') continue;
      const tName = b.description ? b.description.typeName : '';
      if (tName === 'c2pa' || (b.description && b.description.label === 'c2pa')) {
        const ch = b.children || [];
        for (let j = 0; j < ch.length; j++) {
          if (ch[j].type === 'jumb') candidateManifests.push(ch[j]);
        }
      } else {
        candidateManifests.push(b);
      }
    }

    for (let m = 0; m < candidateManifests.length; m++) {
      const mBox = candidateManifests[m];
      const mLabel = (mBox.description && mBox.description.label) || ('manifest-' + m);
      const manifest = {
        label: mLabel,
        typeUuid: mBox.description ? mBox.description.typeUuid : null,
        assertions: [],
        claimBytes: null,
        claimLabel: null,
        signatureBytes: null,
        signatureLabel: null,
        otherBoxes: [],
      };

      const children = mBox.children || [];
      for (let c = 0; c < children.length; c++) {
        const child = children[c];
        if (child.type !== 'jumb') continue;
        const cLabel = (child.description && child.description.label) || '';
        const cType = (child.description && child.description.typeName) || '';

        if (cType === 'c2pa.assertions' || cLabel === 'c2pa.assertions') {
          const aBoxes = child.children || [];
          for (let a = 0; a < aBoxes.length; a++) {
            const ab = aBoxes[a];
            if (ab.type !== 'jumb') continue;
            const aLabel = (ab.description && ab.description.label) || '';
            const aType = (ab.description && ab.description.typeName) || '';
            let contentBox = null;
            const ach = ab.children || [];
            for (let k = 0; k < ach.length; k++) {
              if (ach[k].type === 'cbor' || ach[k].type === 'json' || ach[k].type === 'bfdb' || ach[k].type === 'bidb') {
                contentBox = ach[k];
                break;
              }
            }
            manifest.assertions.push({
              label: aLabel,
              typeName: aType,
              contentType: contentBox ? contentBox.type : null,
              bytes: contentBox ? contentBox.payload : null,
            });
          }
        } else if (cType === 'c2pa.claim' || cLabel === 'c2pa.claim') {
          manifest.claimLabel = cLabel || 'c2pa.claim';
          const cch = child.children || [];
          for (let k = 0; k < cch.length; k++) {
            if (cch[k].type === 'cbor' || cch[k].type === 'json') {
              manifest.claimBytes = cch[k].payload;
              break;
            }
          }
        } else if (cType === 'c2pa.signature' || cLabel === 'c2pa.signature') {
          manifest.signatureLabel = cLabel || 'c2pa.signature';
          const sch = child.children || [];
          for (let k = 0; k < sch.length; k++) {
            if (sch[k].type === 'cbor' || sch[k].type === 'bfdb') {
              manifest.signatureBytes = sch[k].payload;
              break;
            }
          }
        } else {
          manifest.otherBoxes.push({ label: cLabel, typeName: cType });
        }
      }

      manifests.push(manifest);
    }

    // Active manifest is the last manifest in the C2PA store per spec
    const activeManifest = manifests.length > 0 ? manifests[manifests.length - 1] : null;
    return { manifests, activeManifest };
  }

  /**
   * High-level entry: detect format, extract C2PA JUMBF bytes, parse JUMBF tree,
   * and return manifest store structure.
   */
  function extractC2paFromBuffer(input, opts) {
    const buf = toUint8Array(input);
    const format = detectFormat(buf);

    let containerRes;
    if (format === 'jpeg') containerRes = extractJpegJumbf(buf);
    else if (format === 'png') containerRes = extractPngJumbf(buf);
    else if (format === 'webp') containerRes = extractWebpJumbf(buf);
    else if (format === 'isobmff') containerRes = extractIsobmffJumbf(buf);
    else {
      return {
        ok: true,
        format: 'unknown',
        jumbfSegments: [],
        jumbfBytes: null,
        boxes: [],
        manifestStore: { manifests: [], activeManifest: null },
        c2paRanges: [],
        warnings: ['Unrecognized or unsupported container format'],
        error: null,
      };
    }

    if (!containerRes.ok) {
      return {
        ok: false,
        format: containerRes.format,
        jumbfSegments: containerRes.jumbfSegments,
        jumbfBytes: null,
        boxes: [],
        manifestStore: { manifests: [], activeManifest: null },
        c2paRanges: containerRes.c2paRanges,
        warnings: containerRes.warnings,
        error: containerRes.error,
      };
    }

    if (!containerRes.jumbfBytes) {
      return {
        ok: true,
        format: containerRes.format,
        jumbfSegments: [],
        jumbfBytes: null,
        boxes: [],
        manifestStore: { manifests: [], activeManifest: null },
        c2paRanges: [],
        warnings: containerRes.warnings,
        error: null,
      };
    }

    const parseRes = parseJumbfBox(containerRes.jumbfBytes, 0, containerRes.jumbfBytes.length, opts);
    const manifestStore = extractManifestStoreInfo(parseRes.boxes);

    return {
      ok: parseRes.ok,
      format: containerRes.format,
      jumbfSegments: containerRes.jumbfSegments,
      jumbfBytes: containerRes.jumbfBytes,
      boxes: parseRes.boxes,
      boxCount: parseRes.boxCount,
      truncated: parseRes.truncated,
      manifestStore,
      c2paRanges: containerRes.c2paRanges,
      warnings: containerRes.warnings.concat(parseRes.warnings),
      error: parseRes.error,
    };
  }

  return {
    MAX_DEPTH,
    MAX_BOXES,
    DEFAULT_STREAM_THRESHOLD,
    C2PA_UUID,
    C2PA_UUID_HEX,
    JUMBF_TYPE_UUIDS,
    crc32,
    detectFormat,
    parseJumdPayload,
    parseJumbfBox,
    extractJpegJumbf,
    extractPngJumbf,
    extractWebpJumbf,
    extractIsobmffJumbf,
    scanIsobmffFromBlob,
    extractManifestStoreInfo,
    extractC2paFromBuffer,
    bytesToHex,
    concatBytes,
    readU16BE,
    readU32BE,
    readU32LE,
    readAscii,
  };
});
