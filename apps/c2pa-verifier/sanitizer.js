/*!
 * sanitizer.js — Lossless container-level metadata & provenance stripper (UMD)
 * Strips C2PA/JUMBF, EXIF (including GPS & embedded thumbnail), XMP, IPTC, and
 * comment segments from JPEG, PNG, WebP, and ISOBMFF without re-encoding pixels.
 * Re-validates the sanitized buffer to confirm metadata removal & integrity.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./jumbf-parse.js'), require('./exif-xmp.js'));
  } else {
    root.C2PA_SANITIZER = factory(root.C2PA_JUMBF, root.C2PA_META);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (JUMBF, META) {
  'use strict';

  const C2PA_UUID = 'd8fec3d61b0e483c92975828877ec481';
  const ADOBE_XMP_UUID = 'be7acfcb97a942e89c71999491e3afac';

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }

  function readU16BE(b, o) { return ((b[o] << 8) | b[o + 1]) >>> 0; }
  function readU32BE(b, o) { return (((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0; }
  function readU32LE(b, o) { return (b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + ((b[o + 3] << 24) >>> 0)) >>> 0; }
  function writeU32LE(b, o, v) {
    b[o] = v & 0xff;
    b[o + 1] = (v >>> 8) & 0xff;
    b[o + 2] = (v >>> 16) & 0xff;
    b[o + 3] = (v >>> 24) & 0xff;
  }
  function writeU32BE(b, o, v) {
    b[o] = (v >>> 24) & 0xff;
    b[o + 1] = (v >>> 16) & 0xff;
    b[o + 2] = (v >>> 8) & 0xff;
    b[o + 3] = v & 0xff;
  }
  function readAscii(b, o, n) {
    let s = '';
    const end = Math.min(b.length, o + n);
    for (let i = o; i < end; i++) s += String.fromCharCode(b[i]);
    return s;
  }
  function bytesToHex(b, o, n) {
    let h = '';
    const end = Math.min(b.length, o + n);
    for (let i = o; i < end; i++) h += b[i].toString(16).padStart(2, '0');
    return h;
  }
  function concatBytes(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let p = 0;
    for (let i = 0; i < chunks.length; i++) { out.set(chunks[i], p); p += chunks[i].length; }
    return out;
  }

  function sanitizeJpeg(buf, opts, removedItems, warnings) {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
      return { ok: false, error: 'Invalid JPEG header' };
    }
    const parts = [buf.subarray(0, 2)]; // SOI
    let pos = 2;
    let sawSos = false;

    while (pos < buf.length) {
      if (buf[pos] !== 0xff) {
        parts.push(buf.subarray(pos));
        break;
      }
      const ffStart = pos;
      while (pos < buf.length && buf[pos] === 0xff) pos++;
      if (pos >= buf.length) {
        parts.push(buf.subarray(ffStart));
        break;
      }
      const marker = buf[pos];
      pos++;

      // SOS: copy remaining entropy-coded scan data untouched
      if (marker === 0xda) {
        sawSos = true;
        parts.push(buf.subarray(ffStart));
        break;
      }
      // EOI
      if (marker === 0xd9) {
        parts.push(buf.subarray(ffStart, pos));
        break;
      }
      // Standalone markers
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        parts.push(buf.subarray(ffStart, pos));
        continue;
      }
      if (pos + 2 > buf.length) {
        return { ok: false, error: 'Truncated JPEG segment length at offset ' + ffStart };
      }
      const segLen = readU16BE(buf, pos);
      const segEnd = pos + segLen;
      if (segLen < 2 || segEnd > buf.length) {
        return { ok: false, error: 'Invalid JPEG segment length at offset ' + ffStart };
      }

      const payload = buf.subarray(pos + 2, segEnd);
      const totalLen = segEnd - ffStart;
      let dropReason = null;

      if (marker === 0xe1) {
        // APP1: EXIF (contains GPS + embedded thumbnail) or XMP
        if (payload.length >= 6 && readAscii(payload, 0, 6) === 'Exif\0\0') {
          if (opts.stripExif) dropReason = 'JPEG APP1 EXIF/GPS/Thumbnail';
        } else if (payload.length >= 29 && readAscii(payload, 0, 29) === 'http://ns.adobe.com/xap/1.0/\0') {
          if (opts.stripXmp) dropReason = 'JPEG APP1 XMP';
        } else if (opts.stripXmp && readAscii(payload, 0, Math.min(34, payload.length)).indexOf('http://ns.adobe.com/xmp/extension/') === 0) {
          dropReason = 'JPEG APP1 Extended XMP';
        }
      } else if (marker === 0xeb && opts.stripC2pa) {
        if (payload.length >= 2 && readAscii(payload, 0, 2) === 'JP') {
          dropReason = 'JPEG APP11 C2PA/JUMBF';
        }
      } else if (marker === 0xed && opts.stripIptc) {
        dropReason = 'JPEG APP13 IPTC/Photoshop';
      } else if (marker === 0xfe && opts.stripComments) {
        dropReason = 'JPEG COM Comment';
      }

      if (dropReason) {
        removedItems.push({ label: dropReason, offset: ffStart, bytes: totalLen });
      } else {
        parts.push(buf.subarray(ffStart, segEnd));
      }
      pos = segEnd;
    }

    const cleanBytes = concatBytes(parts);
    if (!sawSos) {
      warnings.push('JPEG contained no SOS scan data (metadata-only or minimal fixture)');
    }
    const validMarkers = cleanBytes.length >= 4 && cleanBytes[0] === 0xff && cleanBytes[1] === 0xd8 &&
      cleanBytes[cleanBytes.length - 2] === 0xff && cleanBytes[cleanBytes.length - 1] === 0xd9;
    return { ok: true, cleanBytes, containerValid: validMarkers };
  }

  function sanitizePng(buf, opts, removedItems, warnings) {
    if (buf.length < 8) return { ok: false, error: 'Invalid PNG header' };
    const parts = [buf.subarray(0, 8)];
    let pos = 8;
    let sawIend = false;

    while (pos < buf.length) {
      if (pos + 12 > buf.length) return { ok: false, error: 'Truncated PNG chunk at offset ' + pos };
      const chunkLen = readU32BE(buf, pos);
      const chunkType = readAscii(buf, pos + 4, 4);
      const totalLen = 12 + chunkLen;
      if (chunkLen > 0x7fffffff || pos + totalLen > buf.length) {
        return { ok: false, error: 'PNG chunk "' + chunkType + '" exceeds bounds' };
      }
      const payload = buf.subarray(pos + 8, pos + 8 + chunkLen);
      let dropReason = null;

      if (chunkType === 'caBX' && opts.stripC2pa) dropReason = 'PNG caBX C2PA/JUMBF';
      else if (chunkType === 'eXIf' && opts.stripExif) dropReason = 'PNG eXIf';
      else if (chunkType === 'iTXt') {
        const prefix = readAscii(payload, 0, Math.min(20, payload.length));
        if (prefix.indexOf('XML:com.adobe.xmp') === 0 && opts.stripXmp) dropReason = 'PNG iTXt XMP';
        else if (opts.stripComments) dropReason = 'PNG iTXt text';
      } else if ((chunkType === 'tEXt' || chunkType === 'zTXt') && opts.stripComments) {
        dropReason = 'PNG ' + chunkType + ' metadata';
      }

      if (dropReason) {
        removedItems.push({ label: dropReason, offset: pos, bytes: totalLen });
      } else {
        parts.push(buf.subarray(pos, pos + totalLen));
      }

      pos += totalLen;
      if (chunkType === 'IEND') {
        sawIend = true;
        break;
      }
    }

    if (!sawIend) warnings.push('PNG ended without IEND chunk');
    return { ok: true, cleanBytes: concatBytes(parts), containerValid: sawIend };
  }

  function sanitizeWebp(buf, opts, removedItems) {
    if (buf.length < 12 || readAscii(buf, 0, 4) !== 'RIFF' || readAscii(buf, 8, 4) !== 'WEBP') {
      return { ok: false, error: 'Invalid WebP header' };
    }
    const header = new Uint8Array(12);
    header.set(buf.subarray(0, 12));
    const parts = [header];
    let pos = 12;
    let vp8xChunk = null;

    while (pos + 8 <= buf.length) {
      const fourcc = readAscii(buf, pos, 4);
      const size = readU32LE(buf, pos + 4);
      const padded = size + (size & 1);
      if (pos + 8 + size > buf.length) {
        return { ok: false, error: 'WebP chunk "' + fourcc + '" exceeds bounds' };
      }
      const totalLen = Math.min(buf.length - pos, 8 + padded);
      let dropReason = null;

      if ((fourcc === 'C2PA' || fourcc === 'JUMB') && opts.stripC2pa) dropReason = 'WebP ' + fourcc + ' C2PA';
      else if (fourcc === 'EXIF' && opts.stripExif) dropReason = 'WebP EXIF';
      else if (fourcc === 'XMP ' && opts.stripXmp) dropReason = 'WebP XMP';

      if (dropReason) {
        removedItems.push({ label: dropReason, offset: pos, bytes: totalLen });
      } else {
        const copy = buf.slice(pos, pos + totalLen);
        if (fourcc === 'VP8X' && copy.length >= 12) {
          vp8xChunk = copy;
        }
        parts.push(copy);
      }
      pos += 8 + padded;
    }

    // Clear VP8X feature flags for stripped chunks
    if (vp8xChunk) {
      if (opts.stripExif) vp8xChunk[8] &= ~0x08;
      if (opts.stripXmp) vp8xChunk[8] &= ~0x04;
    }

    const out = concatBytes(parts);
    writeU32LE(out, 4, out.length - 8);
    const valid = out.length >= 12 && readAscii(out, 0, 4) === 'RIFF' && readAscii(out, 8, 4) === 'WEBP';
    return { ok: true, cleanBytes: out, containerValid: valid };
  }

  function sanitizeIsobmff(buf, opts, removedItems, warnings) {
    if (buf.length < 12) return { ok: false, error: 'Invalid ISOBMFF file' };
    const boxes = [];
    let pos = 0;
    let mdatOffset = -1;

    while (pos < buf.length) {
      const remaining = buf.length - pos;
      if (remaining < 8) return { ok: false, error: 'Truncated ISOBMFF box header at offset ' + pos };
      const sz32 = readU32BE(buf, pos);
      const type = readAscii(buf, pos + 4, 4);
      let hdr = 8;
      let sz = sz32;
      if (sz32 === 1) {
        if (remaining < 16) return { ok: false, error: 'Truncated 64-bit box header at offset ' + pos };
        const hi = readU32BE(buf, pos + 8);
        const lo = readU32BE(buf, pos + 12);
        if (hi > 0x001fffff) return { ok: false, error: 'Invalid 64-bit box size' };
        hdr = 16;
        sz = hi * 0x100000000 + lo;
      } else if (sz32 === 0) {
        sz = remaining;
      } else if (sz32 < 8) {
        return { ok: false, error: 'Invalid ISOBMFF box size at offset ' + pos };
      }
      if (sz > remaining) return { ok: false, error: 'ISOBMFF box exceeds bounds' };
      if (type === 'mdat' && mdatOffset === -1) mdatOffset = pos;
      boxes.push({ pos, hdr, sz, type });
      pos += sz;
    }

    const parts = [];
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      let dropReason = null;

      if (b.type === 'uuid' && b.sz >= b.hdr + 16) {
        const uuidHex = bytesToHex(buf, b.pos + b.hdr, 16);
        if (uuidHex === C2PA_UUID && opts.stripC2pa) dropReason = 'ISOBMFF C2PA uuid box';
        else if (uuidHex === ADOBE_XMP_UUID && opts.stripXmp) dropReason = 'ISOBMFF Adobe XMP uuid box';
      } else if (b.type === 'udta' && (opts.stripExif || opts.stripXmp || opts.stripComments)) {
        dropReason = 'ISOBMFF udta metadata box';
      }

      if (dropReason) {
        // If box is BEFORE mdat, replacing with a same-size 'free' box keeps stco/co64 offsets intact!
        if (mdatOffset !== -1 && b.pos < mdatOffset) {
          const freeBox = new Uint8Array(b.sz);
          writeU32BE(freeBox, 0, b.sz);
          freeBox[4] = 0x66; freeBox[5] = 0x72; freeBox[6] = 0x65; freeBox[7] = 0x65; // 'free'
          parts.push(freeBox);
          removedItems.push({ label: dropReason + ' (zeroed to free box for offset safety)', offset: b.pos, bytes: b.sz });
          warnings.push('Zeroed pre-mdat ' + b.type + ' box into a same-size "free" box to preserve MP4 chunk offsets');
        } else {
          removedItems.push({ label: dropReason, offset: b.pos, bytes: b.sz });
        }
      } else {
        parts.push(buf.subarray(b.pos, b.pos + b.sz));
      }
    }

    const cleanBytes = concatBytes(parts);
    const valid = cleanBytes.length >= 12 && readAscii(cleanBytes, 4, 4) === 'ftyp';
    return { ok: true, cleanBytes, containerValid: valid };
  }

  /**
   * Losslessly strip selected metadata from JPEG, PNG, WebP, or ISOBMFF buffer.
   */
  function sanitizeBuffer(input, options) {
    const buf = toUint8Array(input);
    const opts = Object.assign({
      stripC2pa: true,
      stripExif: true,
      stripXmp: true,
      stripIptc: true,
      stripComments: true,
    }, options || {});

    const format = JUMBF ? JUMBF.detectFormat(buf) : 'unknown';
    const removedItems = [];
    const warnings = [];
    let res;

    if (format === 'jpeg') res = sanitizeJpeg(buf, opts, removedItems, warnings);
    else if (format === 'png') res = sanitizePng(buf, opts, removedItems, warnings);
    else if (format === 'webp') res = sanitizeWebp(buf, opts, removedItems);
    else if (format === 'isobmff') res = sanitizeIsobmff(buf, opts, removedItems, warnings);
    else {
      return {
        ok: false,
        format,
        error: 'Unsupported container format for lossless sanitization',
        cleanBytes: null,
        originalSize: buf.length,
        sanitizedSize: buf.length,
        bytesRemoved: 0,
        removedItems: [],
        remainingMetadata: null,
        containerValid: false,
        validationErrors: ['Unsupported container format'],
        warnings,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        format,
        error: res.error,
        cleanBytes: null,
        originalSize: buf.length,
        sanitizedSize: buf.length,
        bytesRemoved: 0,
        removedItems: [],
        remainingMetadata: null,
        containerValid: false,
        validationErrors: [res.error],
        warnings,
      };
    }

    // Post-strip re-validation
    const validationErrors = [];
    let remainingMetadata = null;
    if (JUMBF) {
      const checkJumbf = JUMBF.extractC2paFromBuffer(res.cleanBytes);
      if (opts.stripC2pa && checkJumbf.jumbfBytes) {
        validationErrors.push('C2PA/JUMBF data unexpectedly remained after sanitization');
      }
    }
    if (META) {
      remainingMetadata = META.extractMetadata(res.cleanBytes, format);
      if (opts.stripExif && remainingMetadata.hasExif) validationErrors.push('EXIF data remained after sanitization');
      if (opts.stripXmp && remainingMetadata.hasXmp) validationErrors.push('XMP data remained after sanitization');
      if (opts.stripC2pa && remainingMetadata.hasC2pa) validationErrors.push('C2PA markers remained after sanitization');
      if (opts.stripIptc && remainingMetadata.hasIptc) validationErrors.push('IPTC data remained after sanitization');
    }

    return {
      ok: validationErrors.length === 0,
      format,
      cleanBytes: res.cleanBytes,
      originalSize: buf.length,
      sanitizedSize: res.cleanBytes.length,
      bytesRemoved: buf.length - res.cleanBytes.length,
      removedItems,
      remainingMetadata,
      containerValid: res.containerValid && validationErrors.length === 0,
      validationErrors,
      warnings,
    };
  }

  return {
    sanitizeBuffer,
  };
});
