/*!
 * exif-xmp.js — Lightweight read-only EXIF / GPS / XMP / IPTC DigitalSourceType
 * extractor for JPEG, PNG, WebP, and ISOBMFF (UMD).
 * Zero external dependencies. Strict bounds checks.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.C2PA_META = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const MAX_IFD_ENTRIES = 512;
  const ADOBE_XMP_UUID = 'be7acfcb97a942e89c71999491e3afac';
  const C2PA_UUID = 'd8fec3d61b0e483c92975828877ec481';

  const EXIF_TAG_NAMES = {
    0x010e: 'ImageDescription',
    0x010f: 'Make',
    0x0110: 'Model',
    0x0112: 'Orientation',
    0x0131: 'Software',
    0x0132: 'DateTime',
    0x013b: 'Artist',
    0x8298: 'Copyright',
    0x8769: 'ExifIFDPointer',
    0x8825: 'GPSIFDPointer',
    0x9003: 'DateTimeOriginal',
    0x9004: 'DateTimeDigitized',
    0xa430: 'CameraOwnerName',
    0xa431: 'BodySerialNumber',
    0xa434: 'LensModel',
  };

  const KNOWN_DIGITAL_SOURCE_TYPES = [
    'trainedAlgorithmicMedia',
    'compositeWithTrainedAlgorithmicMedia',
    'algorithmicMedia',
    'algorithmicallyEnhanced',
    'compositeSynthetic',
    'compositeCapture',
    'digitalCapture',
    'digitalArt',
    'dataDrivenMedia',
    'humanEdits',
    'negativeFilm',
    'positiveFilm',
    'print',
    'virtualRecording',
    'minorHumanEdits',
  ];

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    return new Uint8Array(0);
  }

  function readU16(buf, off, le) {
    return le ? (buf[off] | (buf[off + 1] << 8)) : ((buf[off] << 8) | buf[off + 1]);
  }

  function readU32(buf, off, le) {
    if (le) {
      return (buf[off] + (buf[off + 1] << 8) + (buf[off + 2] << 16) + ((buf[off + 3] << 24) >>> 0)) >>> 0;
    }
    return (((buf[off] << 24) >>> 0) + (buf[off + 1] << 16) + (buf[off + 2] << 8) + buf[off + 3]) >>> 0;
  }

  function readAscii(buf, off, len) {
    let s = '';
    const end = Math.min(buf.length, off + len);
    for (let i = off; i < end; i++) s += String.fromCharCode(buf[i]);
    return s;
  }

  function decodeUtf8(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (_) {
      return readAscii(bytes, 0, bytes.length);
    }
  }

  function bytesToHex(buf, off, len) {
    let h = '';
    const end = Math.min(buf.length, off + len);
    for (let i = off; i < end; i++) h += buf[i].toString(16).padStart(2, '0');
    return h;
  }

  function detectFormat(buf) {
    if (buf.length < 4) return 'unknown';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    if (buf.length >= 12 && readAscii(buf, 0, 4) === 'RIFF' && readAscii(buf, 8, 4) === 'WEBP') return 'webp';
    if (buf.length >= 12 && readAscii(buf, 4, 4) === 'ftyp') return 'isobmff';
    return 'unknown';
  }

  function readIfdEntries(buf, ifdOffset, le) {
    if (ifdOffset + 2 > buf.length) return { entries: [], nextIfd: 0 };
    const count = Math.min(readU16(buf, ifdOffset, le), MAX_IFD_ENTRIES);
    const entries = [];
    let pos = ifdOffset + 2;

    for (let i = 0; i < count; i++) {
      if (pos + 12 > buf.length) break;
      const tag = readU16(buf, pos, le);
      const type = readU16(buf, pos + 2, le);
      const num = readU32(buf, pos + 4, le);
      const valFieldOffset = pos + 8;
      pos += 12;

      const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
      const unitSize = typeSizes[type] || 1;
      const byteLen = num * unitSize;
      if (byteLen > 65536) continue; // cap per-tag read

      let dataOff = valFieldOffset;
      if (byteLen > 4) {
        dataOff = readU32(buf, valFieldOffset, le);
        if (dataOff + byteLen > buf.length) continue;
      }

      let value = null;
      if (type === 2) {
        // ASCII string
        let str = readAscii(buf, dataOff, byteLen);
        const nul = str.indexOf('\0');
        if (nul !== -1) str = str.slice(0, nul);
        value = str.trim();
      } else if (type === 3 && num === 1) {
        value = readU16(buf, dataOff, le);
      } else if (type === 4 && num === 1) {
        value = readU32(buf, dataOff, le);
      } else if (type === 5 && num >= 1) {
        const rationals = [];
        for (let r = 0; r < num; r++) {
          const n = readU32(buf, dataOff + r * 8, le);
          const d = readU32(buf, dataOff + r * 8 + 4, le);
          rationals.push(d !== 0 ? n / d : 0);
        }
        value = num === 1 ? rationals[0] : rationals;
      }

      entries.push({ tag, type, count: num, value });
    }

    const nextIfd = (pos + 4 <= buf.length) ? readU32(buf, pos, le) : 0;
    return { entries, nextIfd };
  }

  function dmsToDecimal(dms, ref) {
    if (!Array.isArray(dms) || dms.length < 3) return null;
    let dec = dms[0] + dms[1] / 60 + dms[2] / 3600;
    if (ref === 'S' || ref === 'W') dec = -dec;
    return Math.round(dec * 1e6) / 1e6;
  }

  function parseTiffExif(input) {
    const tiff = toUint8Array(input);
    if (tiff.length < 8) return { ok: false, exif: {}, gps: null, hasThumbnail: false };
    const endian = readAscii(tiff, 0, 2);
    if (endian !== 'II' && endian !== 'MM') return { ok: false, exif: {}, gps: null, hasThumbnail: false };
    const le = endian === 'II';
    const magic = readU16(tiff, 2, le);
    if (magic !== 42) return { ok: false, exif: {}, gps: null, hasThumbnail: false };

    const ifd0Off = readU32(tiff, 4, le);
    if (ifd0Off >= tiff.length) return { ok: false, exif: {}, gps: null, hasThumbnail: false };

    const exif = {};
    let gps = null;
    let exifPtr = 0;
    let gpsPtr = 0;

    const ifd0 = readIfdEntries(tiff, ifd0Off, le);
    for (let i = 0; i < ifd0.entries.length; i++) {
      const e = ifd0.entries[i];
      if (e.tag === 0x8769 && typeof e.value === 'number') exifPtr = e.value;
      else if (e.tag === 0x8825 && typeof e.value === 'number') gpsPtr = e.value;
      else if (EXIF_TAG_NAMES[e.tag] && e.value !== null && e.value !== '') {
        exif[EXIF_TAG_NAMES[e.tag]] = e.value;
      }
    }

    // Check IFD1 for embedded EXIF thumbnail
    let hasThumbnail = false;
    if (ifd0.nextIfd > 0 && ifd0.nextIfd < tiff.length) {
      const ifd1 = readIfdEntries(tiff, ifd0.nextIfd, le);
      if (ifd1.entries.length > 0) hasThumbnail = true;
    }

    if (exifPtr > 0 && exifPtr < tiff.length) {
      const sub = readIfdEntries(tiff, exifPtr, le);
      for (let i = 0; i < sub.entries.length; i++) {
        const e = sub.entries[i];
        if (EXIF_TAG_NAMES[e.tag] && e.value !== null && e.value !== '') {
          exif[EXIF_TAG_NAMES[e.tag]] = e.value;
        }
      }
    }

    if (gpsPtr > 0 && gpsPtr < tiff.length) {
      const gpsIfd = readIfdEntries(tiff, gpsPtr, le);
      const rawGps = {};
      for (let i = 0; i < gpsIfd.entries.length; i++) {
        const e = gpsIfd.entries[i];
        rawGps[e.tag] = e.value;
      }
      const lat = dmsToDecimal(rawGps[2], rawGps[1]);
      const lon = dmsToDecimal(rawGps[4], rawGps[3]);
      if (lat !== null || lon !== null || rawGps[6] !== undefined) {
        gps = {
          latitude: lat,
          longitude: lon,
          altitude: typeof rawGps[6] === 'number' ? Math.round(rawGps[6] * 100) / 100 : null,
          latRef: rawGps[1] || null,
          lonRef: rawGps[3] || null,
        };
      }
    }

    return { ok: true, exif, gps, hasThumbnail };
  }

  function parseDigitalSourceType(text) {
    if (!text) return [];
    const found = new Set();
    const uriRe = /digitalsourcetype\/([a-zA-Z0-9_-]+)/gi;
    let m;
    while ((m = uriRe.exec(text)) !== null) {
      found.add(m[1]);
    }
    for (let i = 0; i < KNOWN_DIGITAL_SOURCE_TYPES.length; i++) {
      const tok = KNOWN_DIGITAL_SOURCE_TYPES[i];
      if (text.indexOf(tok) !== -1) found.add(tok);
    }
    return Array.from(found);
  }

  function parseXmpText(xmpText) {
    const fields = {};
    const extractAttrOrTag = function (names) {
      for (let i = 0; i < names.length; i++) {
        const name = names[i].replace(/:/g, '\\:');
        const attrRe = new RegExp(name + '\\s*=\\s*"([^"]{1,300})"', 'i');
        const am = attrRe.exec(xmpText);
        if (am) return am[1].trim();
        const tagRe = new RegExp('<' + name + '[^>]*>\\s*([^<]{1,300})\\s*</' + name + '>', 'i');
        const tm = tagRe.exec(xmpText);
        if (tm) return tm[1].trim();
      }
      return null;
    };

    const creatorTool = extractAttrOrTag(['xmp:CreatorTool', 'tiff:Software']);
    if (creatorTool) fields.CreatorTool = creatorTool;
    const createDate = extractAttrOrTag(['xmp:CreateDate', 'exif:DateTimeOriginal']);
    if (createDate) fields.CreateDate = createDate;
    const creator = extractAttrOrTag(['dc:creator', 'tiff:Artist']);
    if (creator) fields.Creator = creator;
    const credit = extractAttrOrTag(['photoshop:Credit']);
    if (credit) fields.Credit = credit;
    const dst = parseDigitalSourceType(xmpText);
    if (dst.length > 0) fields.DigitalSourceType = dst;

    return {
      fields,
      digitalSourceTypes: dst,
      length: xmpText.length,
      preview: xmpText.slice(0, 1200),
    };
  }

  function extractMetadata(input, formatHint) {
    const buf = toUint8Array(input);
    const format = formatHint || detectFormat(buf);
    const result = {
      ok: true,
      format,
      hasExif: false,
      hasGps: false,
      hasThumbnail: false,
      hasXmp: false,
      hasIptc: false,
      hasC2pa: false,
      hasComments: false,
      exif: {},
      gps: null,
      xmp: null,
      comments: [],
      digitalSourceTypes: [],
      rawSegments: [],
      warnings: [],
    };

    if (format === 'jpeg') {
      let pos = 2;
      while (pos < buf.length - 1) {
        if (buf[pos] !== 0xff) break;
        while (pos < buf.length && buf[pos] === 0xff) pos++;
        if (pos >= buf.length) break;
        const marker = buf[pos];
        const mStart = pos - 1;
        pos++;
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (pos + 2 > buf.length) break;
        const segLen = readU16(buf, pos, false);
        if (segLen < 2 || pos + segLen > buf.length) break;
        const dStart = pos + 2;
        const dEnd = pos + segLen;
        const payload = buf.subarray(dStart, dEnd);

        if (marker === 0xe1) {
          // APP1: EXIF or XMP
          if (payload.length >= 6 && readAscii(payload, 0, 6) === 'Exif\0\0') {
            result.hasExif = true;
            result.rawSegments.push({ kind: 'exif', label: 'APP1 EXIF', offset: mStart, length: segLen + 2 });
            const parsed = parseTiffExif(payload.subarray(6));
            if (parsed.ok) {
              Object.assign(result.exif, parsed.exif);
              if (parsed.gps) { result.hasGps = true; result.gps = parsed.gps; }
              if (parsed.hasThumbnail) result.hasThumbnail = true;
            }
          } else if (payload.length >= 29 && readAscii(payload, 0, 29) === 'http://ns.adobe.com/xap/1.0/\0') {
            result.hasXmp = true;
            result.rawSegments.push({ kind: 'xmp', label: 'APP1 XMP', offset: mStart, length: segLen + 2 });
            const xmpStr = decodeUtf8(payload.subarray(29));
            result.xmp = parseXmpText(xmpStr);
            for (let i = 0; i < result.xmp.digitalSourceTypes.length; i++) {
              if (result.digitalSourceTypes.indexOf(result.xmp.digitalSourceTypes[i]) === -1) {
                result.digitalSourceTypes.push(result.xmp.digitalSourceTypes[i]);
              }
            }
          }
        } else if (marker === 0xeb) {
          if (payload.length >= 2 && readAscii(payload, 0, 2) === 'JP') {
            result.hasC2pa = true;
            result.rawSegments.push({ kind: 'c2pa', label: 'APP11 C2PA', offset: mStart, length: segLen + 2 });
          }
        } else if (marker === 0xed) {
          result.hasIptc = true;
          result.rawSegments.push({ kind: 'iptc', label: 'APP13 IPTC/Photoshop', offset: mStart, length: segLen + 2 });
          const dst = parseDigitalSourceType(decodeUtf8(payload));
          for (let i = 0; i < dst.length; i++) {
            if (result.digitalSourceTypes.indexOf(dst[i]) === -1) result.digitalSourceTypes.push(dst[i]);
          }
        } else if (marker === 0xfe) {
          result.hasComments = true;
          const comment = decodeUtf8(payload);
          result.comments.push(comment.slice(0, 500));
          result.rawSegments.push({ kind: 'comment', label: 'COM Comment', offset: mStart, length: segLen + 2 });
        }

        pos = dEnd;
      }
    } else if (format === 'png') {
      let pos = 8;
      while (pos + 12 <= buf.length) {
        const len = readU32(buf, pos, false);
        const type = readAscii(buf, pos + 4, 4);
        if (len > 0x7fffffff || pos + 12 + len > buf.length) break;
        const payload = buf.subarray(pos + 8, pos + 8 + len);

        if (type === 'eXIf') {
          result.hasExif = true;
          result.rawSegments.push({ kind: 'exif', label: 'PNG eXIf', offset: pos, length: 12 + len });
          const parsed = parseTiffExif(payload);
          if (parsed.ok) {
            Object.assign(result.exif, parsed.exif);
            if (parsed.gps) { result.hasGps = true; result.gps = parsed.gps; }
            if (parsed.hasThumbnail) result.hasThumbnail = true;
          }
        } else if (type === 'iTXt') {
          const text = decodeUtf8(payload);
          if (text.indexOf('XML:com.adobe.xmp') === 0) {
            result.hasXmp = true;
            result.rawSegments.push({ kind: 'xmp', label: 'PNG iTXt XMP', offset: pos, length: 12 + len });
            const xmpStart = text.indexOf('<');
            result.xmp = parseXmpText(xmpStart !== -1 ? text.slice(xmpStart) : text);
            result.digitalSourceTypes = result.digitalSourceTypes.concat(result.xmp.digitalSourceTypes);
          } else {
            result.hasComments = true;
            result.comments.push(text.replace(/\0+/g, ': ').slice(0, 500));
            result.rawSegments.push({ kind: 'comment', label: 'PNG iTXt', offset: pos, length: 12 + len });
          }
        } else if (type === 'tEXt' || type === 'zTXt') {
          result.hasComments = true;
          if (type === 'tEXt') {
            const text = decodeUtf8(payload).replace(/\0/, ': ');
            result.comments.push(text.slice(0, 500));
            const dst = parseDigitalSourceType(text);
            for (let i = 0; i < dst.length; i++) {
              if (result.digitalSourceTypes.indexOf(dst[i]) === -1) result.digitalSourceTypes.push(dst[i]);
            }
          }
          result.rawSegments.push({ kind: 'comment', label: 'PNG ' + type, offset: pos, length: 12 + len });
        } else if (type === 'caBX') {
          result.hasC2pa = true;
          result.rawSegments.push({ kind: 'c2pa', label: 'PNG caBX C2PA', offset: pos, length: 12 + len });
        }

        pos += 12 + len;
        if (type === 'IEND') break;
      }
    } else if (format === 'webp') {
      let pos = 12;
      while (pos + 8 <= buf.length) {
        const fourcc = readAscii(buf, pos, 4);
        const size = readU32(buf, pos + 4, true);
        const padded = size + (size & 1);
        if (pos + 8 + size > buf.length) break;
        const payload = buf.subarray(pos + 8, pos + 8 + size);

        if (fourcc === 'EXIF') {
          result.hasExif = true;
          result.rawSegments.push({ kind: 'exif', label: 'WebP EXIF', offset: pos, length: 8 + padded });
          const tiffSlice = (payload.length >= 6 && readAscii(payload, 0, 6) === 'Exif\0\0') ? payload.subarray(6) : payload;
          const parsed = parseTiffExif(tiffSlice);
          if (parsed.ok) {
            Object.assign(result.exif, parsed.exif);
            if (parsed.gps) { result.hasGps = true; result.gps = parsed.gps; }
            if (parsed.hasThumbnail) result.hasThumbnail = true;
          }
        } else if (fourcc === 'XMP ') {
          result.hasXmp = true;
          result.rawSegments.push({ kind: 'xmp', label: 'WebP XMP', offset: pos, length: 8 + padded });
          result.xmp = parseXmpText(decodeUtf8(payload));
          result.digitalSourceTypes = result.digitalSourceTypes.concat(result.xmp.digitalSourceTypes);
        } else if (fourcc === 'C2PA' || fourcc === 'JUMB') {
          result.hasC2pa = true;
          result.rawSegments.push({ kind: 'c2pa', label: 'WebP ' + fourcc, offset: pos, length: 8 + padded });
        }

        pos += 8 + padded;
      }
    } else if (format === 'isobmff') {
      let pos = 0;
      while (pos + 8 <= buf.length) {
        const sz32 = readU32(buf, pos, false);
        const type = readAscii(buf, pos + 4, 4);
        let hdr = 8;
        let sz = sz32;
        if (sz32 === 1 && pos + 16 <= buf.length) {
          const hi = readU32(buf, pos + 8, false);
          const lo = readU32(buf, pos + 12, false);
          if (hi > 0x001fffff) break;
          hdr = 16;
          sz = hi * 0x100000000 + lo;
        } else if (sz32 === 0) {
          sz = buf.length - pos;
        } else if (sz32 < 8) {
          break;
        }
        if (pos + sz > buf.length) break;

        if (type === 'uuid' && sz >= hdr + 16) {
          const uuidHex = bytesToHex(buf, pos + hdr, 16);
          if (uuidHex === C2PA_UUID) {
            result.hasC2pa = true;
            result.rawSegments.push({ kind: 'c2pa', label: 'ISOBMFF C2PA uuid', offset: pos, length: sz });
          } else if (uuidHex === ADOBE_XMP_UUID) {
            result.hasXmp = true;
            result.rawSegments.push({ kind: 'xmp', label: 'ISOBMFF XMP uuid', offset: pos, length: sz });
            const xmpStr = decodeUtf8(buf.subarray(pos + hdr + 16, pos + sz));
            result.xmp = parseXmpText(xmpStr);
            result.digitalSourceTypes = result.digitalSourceTypes.concat(result.xmp.digitalSourceTypes);
          }
        } else if (type === 'udta') {
          result.hasComments = true;
          result.rawSegments.push({ kind: 'comment', label: 'ISOBMFF udta', offset: pos, length: sz });
        }

        pos += sz;
      }
    }

    // Deduplicate digitalSourceTypes
    result.digitalSourceTypes = Array.from(new Set(result.digitalSourceTypes));
    return result;
  }

  return {
    ADOBE_XMP_UUID,
    KNOWN_DIGITAL_SOURCE_TYPES,
    parseTiffExif,
    parseXmpText,
    parseDigitalSourceType,
    extractMetadata,
  };
});
