/* ==========================================================================
   apps/local-media-studio/demux-mux.js
   Lightweight pure-JS WebM (EBML/Matroska) & MP4 (ISOBMFF) demuxer/muxer,
   plus WAV PCM and Animated GIF89a encoders & timestamp/bitrate helpers.
   Zero external dependencies. UMD: window.MediaDemuxMux / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaDemuxMux = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_EBML_DEPTH = 12;
  const MAX_BOX_DEPTH = 16;
  const MAX_PARSE_ELEMENTS = 250000;
  const MAX_GIF_FRAMES = 450; // 15s @ 30fps cap

  // ---- Byte / Text Utilities ----
  const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

  function toUint8(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new TypeError('Expected Uint8Array, ArrayBuffer, or TypedArray view');
  }

  function asciiToBytes(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0x7f;
    return out;
  }

  function utf8ToBytes(str) {
    if (textEncoder) return textEncoder.encode(str);
    return asciiToBytes(str);
  }

  function readAscii(bytes, offset, length) {
    if (offset < 0 || length < 0 || offset + length > bytes.length) {
      throw new RangeError('ASCII read out of bounds');
    }
    let out = '';
    for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[offset + i]);
    return out;
  }

  function readUtf8(bytes, offset, length) {
    if (offset < 0 || length < 0 || offset + length > bytes.length) {
      throw new RangeError('UTF-8 read out of bounds');
    }
    const slice = bytes.subarray(offset, offset + length);
    if (textDecoder) return textDecoder.decode(slice);
    return readAscii(bytes, offset, length);
  }

  function readUint16BE(bytes, off) {
    if (off < 0 || off + 2 > bytes.length) throw new RangeError('u16 BE out of bounds');
    return (bytes[off] << 8) | bytes[off + 1];
  }

  function readInt16BE(bytes, off) {
    const u = readUint16BE(bytes, off);
    return u >= 0x8000 ? u - 0x10000 : u;
  }

  function readUint32BE(bytes, off) {
    if (off < 0 || off + 4 > bytes.length) throw new RangeError('u32 BE out of bounds');
    return ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
  }

  function readUint64BE(bytes, off) {
    if (off < 0 || off + 8 > bytes.length) throw new RangeError('u64 BE out of bounds');
    const hi = readUint32BE(bytes, off);
    const lo = readUint32BE(bytes, off + 4);
    const val = hi * 4294967296 + lo;
    if (!Number.isSafeInteger(val)) {
      throw new RangeError('64-bit integer exceeds JS safe integer range');
    }
    return val;
  }

  function readUintBE(bytes, off, len) {
    if (len === 0) return 0;
    if (len < 0 || len > 8 || off < 0 || off + len > bytes.length) {
      throw new RangeError('uint BE read out of bounds');
    }
    let val = 0;
    for (let i = 0; i < len; i++) {
      val = val * 256 + bytes[off + i];
    }
    if (!Number.isSafeInteger(val)) {
      throw new RangeError('Integer overflow reading EBML uint');
    }
    return val;
  }

  function readFloatBE(bytes, off, len) {
    if (off < 0 || off + len > bytes.length) throw new RangeError('float BE out of bounds');
    const view = new DataView(bytes.buffer, bytes.byteOffset + off, len);
    if (len === 4) return view.getFloat32(0, false);
    if (len === 8) return view.getFloat64(0, false);
    throw new RangeError('Unsupported EBML float length: ' + len);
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

  function u16BE(v) {
    return new Uint8Array([(v >>> 8) & 0xff, v & 0xff]);
  }

  function u32BE(v) {
    return new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
  }

  function u64BE(v) {
    const hi = Math.floor(v / 4294967296);
    const lo = v >>> 0;
    return concatBytes([u32BE(hi), u32BE(lo)]);
  }

  function i16BE(v) {
    const u = v < 0 ? 0x10000 + v : v;
    return u16BE(u);
  }

  function u16LE(v) {
    return new Uint8Array([v & 0xff, (v >>> 8) & 0xff]);
  }

  function u32LE(v) {
    return new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
  }

  function f64BE(v) {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setFloat64(0, v, false);
    return new Uint8Array(buf);
  }

  // ---- Container Detection ----
  function detectContainer(input) {
    const bytes = toUint8(input);
    if (bytes.length < 4) return 'unknown';
    // WebM / Matroska EBML magic: 1A 45 DF A3
    if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      return 'webm';
    }
    // MP4 / MOV / ISOBMFF: ftyp at offset 4
    if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
      const brand = readAscii(bytes, 8, 4).toLowerCase();
      if (brand === 'qt  ') return 'mov';
      return 'mp4';
    }
    // RIFF WAVE / AVI
    if (bytes.length >= 12 && readAscii(bytes, 0, 4) === 'RIFF') {
      const form = readAscii(bytes, 8, 4);
      if (form === 'WAVE') return 'wav';
      if (form === 'AVI ') return 'avi';
    }
    // OGG
    if (readAscii(bytes, 0, 4) === 'OggS') return 'ogg';
    // GIF
    if (bytes.length >= 6) {
      const sig = readAscii(bytes, 0, 6);
      if (sig === 'GIF87a' || sig === 'GIF89a') return 'gif';
    }
    return 'unknown';
  }

  // ---- EBML / WebM ----
  const EBML_IDS = {
    EBML: 0x1a45dfa3,
    EBMLVersion: 0x4286,
    EBMLReadVersion: 0x42f7,
    EBMLMaxIDLength: 0x42f2,
    EBMLMaxSizeLength: 0x42f3,
    DocType: 0x4282,
    DocTypeVersion: 0x4287,
    DocTypeReadVersion: 0x4285,
    Segment: 0x18538067,
    Info: 0x1549a966,
    TimecodeScale: 0x2ad7b1,
    Duration: 0x4489,
    MuxingApp: 0x4d80,
    WritingApp: 0x5741,
    Tracks: 0x1654ae6b,
    TrackEntry: 0xae,
    TrackNumber: 0xd7,
    TrackUID: 0x73c5,
    TrackType: 0x83,
    FlagLacing: 0x9c,
    CodecID: 0x86,
    CodecPrivate: 0x63a2,
    Video: 0xe0,
    PixelWidth: 0xb0,
    PixelHeight: 0xba,
    Audio: 0xe1,
    SamplingFrequency: 0xb5,
    Channels: 0x9f,
    BitDepth: 0x6264,
    Cluster: 0x1f43b675,
    Timecode: 0xe7,
    SimpleBlock: 0xa3,
    BlockGroup: 0xa0,
    Block: 0xa1
  };

  const EBML_CONTAINER_IDS = new Set([
    EBML_IDS.EBML,
    EBML_IDS.Segment,
    EBML_IDS.Info,
    EBML_IDS.Tracks,
    EBML_IDS.TrackEntry,
    EBML_IDS.Video,
    EBML_IDS.Audio,
    EBML_IDS.Cluster,
    EBML_IDS.BlockGroup
  ]);

  function readEbmlVint(bytes, offset, isId) {
    if (offset < 0 || offset >= bytes.length) {
      throw new RangeError('EBML VINT offset out of bounds');
    }
    const first = bytes[offset];
    if (first === 0) {
      throw new RangeError('Invalid EBML VINT leading zero byte at offset ' + offset);
    }
    const maxLen = isId ? 4 : 8;
    let mask = 0x80;
    let length = 1;
    while (length <= maxLen && (first & mask) === 0) {
      mask >>= 1;
      length++;
    }
    if (length > maxLen) {
      throw new RangeError('EBML VINT exceeds maximum length (' + maxLen + ') at offset ' + offset);
    }
    if (offset + length > bytes.length) {
      throw new RangeError('Truncated EBML VINT at offset ' + offset);
    }

    let raw = first;
    let value = isId ? first : (first & (mask - 1));
    let allOnes = !isId && ((first & (mask - 1)) === (mask - 1));

    for (let i = 1; i < length; i++) {
      const b = bytes[offset + i];
      raw = raw * 256 + b;
      value = value * 256 + b;
      if (b !== 0xff) allOnes = false;
    }

    if (!Number.isSafeInteger(value)) {
      if (allOnes) {
        return { value: -1, length, unknown: true, raw };
      }
      throw new RangeError('EBML VINT overflows safe integer range');
    }
    return { value: allOnes ? -1 : value, length, unknown: allOnes, raw };
  }

  function encodeEbmlId(id) {
    if (id <= 0xff) return new Uint8Array([id]);
    if (id <= 0xffff) return u16BE(id);
    if (id <= 0xffffff) return new Uint8Array([(id >>> 16) & 0xff, (id >>> 8) & 0xff, id & 0xff]);
    return u32BE(id);
  }

  function encodeEbmlVint(value, fixedLength) {
    if (value < 0 || !Number.isSafeInteger(value)) {
      throw new RangeError('EBML VINT value must be a non-negative safe integer');
    }
    let len = fixedLength || 1;
    if (!fixedLength) {
      while (len < 8) {
        const maxVal = Math.pow(2, 7 * len) - 2; // reserve all-ones for unknown
        if (value <= maxVal) break;
        len++;
      }
    }
    const out = new Uint8Array(len);
    let tmp = value;
    for (let i = len - 1; i >= 0; i--) {
      out[i] = tmp & 0xff;
      tmp = Math.floor(tmp / 256);
    }
    out[0] |= 1 << (8 - len);
    return out;
  }

  function ebmlEl(id, payload) {
    const idBytes = encodeEbmlId(id);
    const data = payload instanceof Uint8Array ? payload : concatBytes(payload);
    const sizeBytes = encodeEbmlVint(data.length);
    return concatBytes([idBytes, sizeBytes, data]);
  }

  function ebmlUint(id, value) {
    if (value === 0) return ebmlEl(id, new Uint8Array([0]));
    const tmp = [];
    let v = value;
    while (v > 0) {
      tmp.unshift(v & 0xff);
      v = Math.floor(v / 256);
    }
    return ebmlEl(id, new Uint8Array(tmp));
  }

  function ebmlFloat64(id, value) {
    return ebmlEl(id, f64BE(value));
  }

  function ebmlStr(id, str) {
    return ebmlEl(id, utf8ToBytes(str));
  }

  function isVfr(deltasUs) {
    if (!deltasUs || deltasUs.length < 3) return false;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < deltasUs.length; i++) {
      const d = deltasUs[i];
      if (d <= 0) continue;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    if (!Number.isFinite(min) || min <= 0) return false;
    // Consider VFR if max delta deviates >25% from min delta
    return max / min > 1.25;
  }

  function parseWebmHeader(input, options) {
    const bytes = toUint8(input);
    const maxDepth = (options && options.maxDepth) || MAX_EBML_DEPTH;
    const maxElements = (options && options.maxElements) || MAX_PARSE_ELEMENTS;
    if (bytes.length < 4) {
      throw new RangeError('WebM/EBML input too short');
    }
    if (detectContainer(bytes) !== 'webm') {
      throw new Error('Not a valid WebM/EBML file (missing 0x1A45DFA3 signature)');
    }

    const result = {
      container: 'webm',
      docType: '',
      timecodeScaleNs: 1000000,
      durationMs: 0,
      tracks: [],
      samples: [],
      isVfr: false,
      warnings: []
    };

    let elementCount = 0;
    let currentTrack = null;
    let currentClusterTimecode = 0;

    function walk(start, end, depth, parentId) {
      if (depth > maxDepth) {
        throw new RangeError('EBML nesting depth exceeds limit (' + maxDepth + ')');
      }
      let off = start;
      while (off < end) {
        if (++elementCount > maxElements) {
          throw new RangeError('EBML element count exceeds limit (' + maxElements + ')');
        }
        const idToken = readEbmlVint(bytes, off, true);
        off += idToken.length;
        if (off >= end) {
          throw new RangeError('Truncated EBML element size after ID at offset ' + (off - idToken.length));
        }
        const sizeToken = readEbmlVint(bytes, off, false);
        off += sizeToken.length;

        const dataStart = off;
        let dataEnd;
        if (sizeToken.unknown) {
          if (idToken.raw !== EBML_IDS.Segment && idToken.raw !== EBML_IDS.Cluster) {
            throw new RangeError('Unknown-length EBML element not permitted for ID 0x' + idToken.raw.toString(16));
          }
          dataEnd = end;
        } else {
          dataEnd = dataStart + sizeToken.value;
          if (dataEnd > end || dataEnd < dataStart) {
            throw new RangeError('EBML element overflows parent bounds at offset ' + dataStart);
          }
        }

        const id = idToken.raw;
        const len = dataEnd - dataStart;

        if (EBML_CONTAINER_IDS.has(id)) {
          if (id === EBML_IDS.TrackEntry) {
            currentTrack = {
              number: 0,
              type: 'unknown',
              codecId: '',
              codecPrivate: null,
              width: 0,
              height: 0,
              sampleRate: 0,
              channels: 0
            };
          } else if (id === EBML_IDS.Cluster) {
            currentClusterTimecode = 0;
          }
          walk(dataStart, dataEnd, depth + 1, id);
          if (id === EBML_IDS.TrackEntry && currentTrack) {
            result.tracks.push(currentTrack);
            currentTrack = null;
          }
        } else if (parentId === EBML_IDS.EBML && id === EBML_IDS.DocType) {
          result.docType = readAscii(bytes, dataStart, len).replace(/\0+$/, '');
        } else if (parentId === EBML_IDS.Info && id === EBML_IDS.TimecodeScale) {
          const ts = readUintBE(bytes, dataStart, len);
          if (ts > 0) result.timecodeScaleNs = ts;
        } else if (parentId === EBML_IDS.Info && id === EBML_IDS.Duration) {
          const rawDur = readFloatBE(bytes, dataStart, len);
          result.durationMs = (rawDur * result.timecodeScaleNs) / 1e6;
        } else if (parentId === EBML_IDS.TrackEntry && currentTrack) {
          if (id === EBML_IDS.TrackNumber) currentTrack.number = readUintBE(bytes, dataStart, len);
          else if (id === EBML_IDS.TrackType) {
            const tt = readUintBE(bytes, dataStart, len);
            currentTrack.type = tt === 1 ? 'video' : tt === 2 ? 'audio' : 'other';
          } else if (id === EBML_IDS.CodecID) {
            currentTrack.codecId = readAscii(bytes, dataStart, len).replace(/\0+$/, '');
          } else if (id === EBML_IDS.CodecPrivate) {
            currentTrack.codecPrivate = bytes.slice(dataStart, dataEnd);
          }
        } else if (parentId === EBML_IDS.Video && currentTrack) {
          if (id === EBML_IDS.PixelWidth) currentTrack.width = readUintBE(bytes, dataStart, len);
          else if (id === EBML_IDS.PixelHeight) currentTrack.height = readUintBE(bytes, dataStart, len);
        } else if (parentId === EBML_IDS.Audio && currentTrack) {
          if (id === EBML_IDS.SamplingFrequency) currentTrack.sampleRate = readFloatBE(bytes, dataStart, len);
          else if (id === EBML_IDS.Channels) currentTrack.channels = readUintBE(bytes, dataStart, len);
        } else if (parentId === EBML_IDS.Cluster && id === EBML_IDS.Timecode) {
          currentClusterTimecode = readUintBE(bytes, dataStart, len);
        } else if ((parentId === EBML_IDS.Cluster && id === EBML_IDS.SimpleBlock) ||
                   (parentId === EBML_IDS.BlockGroup && id === EBML_IDS.Block)) {
          if (len >= 4) {
            const trk = readEbmlVint(bytes, dataStart, false);
            const relOff = dataStart + trk.length;
            if (relOff + 3 <= dataEnd) {
              const relTimecode = readInt16BE(bytes, relOff);
              const flags = bytes[relOff + 2];
              const isSimple = id === EBML_IDS.SimpleBlock;
              const isKeyframe = isSimple ? (flags & 0x80) !== 0 : true;
              const payloadOff = relOff + 3;
              const payloadLen = dataEnd - payloadOff;
              const timestampUs = Math.round(((currentClusterTimecode + relTimecode) * result.timecodeScaleNs) / 1000);
              result.samples.push({
                trackNumber: trk.value,
                timestampUs,
                isKeyframe,
                dataOffset: payloadOff,
                dataLength: payloadLen
              });
            }
          }
        }

        off = dataEnd;
      }
    }

    walk(0, bytes.length, 0, 0);

    // Derive duration & VFR from samples if Info.Duration absent
    const videoTrack = result.tracks.find((t) => t.type === 'video');
    if (videoTrack) {
      const vTimes = result.samples
        .filter((s) => s.trackNumber === videoTrack.number)
        .map((s) => s.timestampUs)
        .sort((a, b) => a - b);
      const deltas = [];
      for (let i = 1; i < vTimes.length; i++) deltas.push(vTimes[i] - vTimes[i - 1]);
      result.isVfr = isVfr(deltas);
      if (result.durationMs <= 0 && vTimes.length > 0) {
        const avgDelta = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 33333;
        result.durationMs = (vTimes[vTimes.length - 1] + avgDelta) / 1000;
      }
    } else if (result.durationMs <= 0 && result.samples.length > 0) {
      const maxTs = Math.max.apply(null, result.samples.map((s) => s.timestampUs));
      result.durationMs = maxTs / 1000;
    }

    return result;
  }

  function muxWebm(config) {
    const cfg = config || {};
    const timecodeScaleNs = 1000000; // 1 ms
    const video = cfg.video || null;
    const audio = cfg.audio || null;
    const chunks = Array.isArray(cfg.chunks) ? cfg.chunks.slice() : [];

    chunks.sort((a, b) => (a.timestampUs || 0) - (b.timestampUs || 0));

    let maxTsMs = 0;
    for (let i = 0; i < chunks.length; i++) {
      const endMs = ((chunks[i].timestampUs || 0) + (chunks[i].durationUs || 0)) / 1000;
      if (endMs > maxTsMs) maxTsMs = endMs;
    }
    const durationMs = cfg.durationMs != null ? cfg.durationMs : maxTsMs;

    const ebmlHeader = ebmlEl(EBML_IDS.EBML, [
      ebmlUint(EBML_IDS.EBMLVersion, 1),
      ebmlUint(EBML_IDS.EBMLReadVersion, 1),
      ebmlUint(EBML_IDS.EBMLMaxIDLength, 4),
      ebmlUint(EBML_IDS.EBMLMaxSizeLength, 8),
      ebmlStr(EBML_IDS.DocType, 'webm'),
      ebmlUint(EBML_IDS.DocTypeVersion, 4),
      ebmlUint(EBML_IDS.DocTypeReadVersion, 2)
    ]);

    const info = ebmlEl(EBML_IDS.Info, [
      ebmlUint(EBML_IDS.TimecodeScale, timecodeScaleNs),
      ebmlStr(EBML_IDS.MuxingApp, 'carn.si local-media-studio'),
      ebmlStr(EBML_IDS.WritingApp, 'carn.si local-media-studio'),
      ebmlFloat64(EBML_IDS.Duration, Math.max(0, durationMs))
    ]);

    const trackEntries = [];
    if (video) {
      const vChildren = [
        ebmlUint(EBML_IDS.TrackNumber, 1),
        ebmlUint(EBML_IDS.TrackUID, 1),
        ebmlUint(EBML_IDS.TrackType, 1),
        ebmlUint(EBML_IDS.FlagLacing, 0),
        ebmlStr(EBML_IDS.CodecID, video.codecId || 'V_VP9')
      ];
      if (video.codecPrivate) {
        vChildren.push(ebmlEl(EBML_IDS.CodecPrivate, toUint8(video.codecPrivate)));
      }
      vChildren.push(ebmlEl(EBML_IDS.Video, [
        ebmlUint(EBML_IDS.PixelWidth, video.width || 1280),
        ebmlUint(EBML_IDS.PixelHeight, video.height || 720)
      ]));
      trackEntries.push(ebmlEl(EBML_IDS.TrackEntry, vChildren));
    }

    if (audio) {
      const aChildren = [
        ebmlUint(EBML_IDS.TrackNumber, 2),
        ebmlUint(EBML_IDS.TrackUID, 2),
        ebmlUint(EBML_IDS.TrackType, 2),
        ebmlUint(EBML_IDS.FlagLacing, 0),
        ebmlStr(EBML_IDS.CodecID, audio.codecId || 'A_OPUS')
      ];
      if (audio.codecPrivate) {
        aChildren.push(ebmlEl(EBML_IDS.CodecPrivate, toUint8(audio.codecPrivate)));
      }
      aChildren.push(ebmlEl(EBML_IDS.Audio, [
        ebmlFloat64(EBML_IDS.SamplingFrequency, audio.sampleRate || 48000),
        ebmlUint(EBML_IDS.Channels, audio.channels || 2)
      ]));
      trackEntries.push(ebmlEl(EBML_IDS.TrackEntry, aChildren));
    }

    const tracks = ebmlEl(EBML_IDS.Tracks, trackEntries);

    const clusters = [];
    let clusterTimeMs = null;
    let clusterChildren = [];

    function flushCluster() {
      if (clusterChildren.length > 0) {
        clusters.push(ebmlEl(EBML_IDS.Cluster, clusterChildren));
        clusterChildren = [];
      }
    }

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const tsMs = Math.max(0, Math.round((ch.timestampUs || 0) / 1000));
      const trackNum = ch.track === 'audio' ? 2 : (ch.trackNumber || 1);
      const isKey = !!ch.isKeyframe;
      const shouldSplit =
        clusterTimeMs === null ||
        tsMs - clusterTimeMs > 30000 ||
        tsMs - clusterTimeMs < -30000 ||
        (isKey && trackNum === 1 && tsMs > clusterTimeMs);

      if (shouldSplit) {
        flushCluster();
        clusterTimeMs = tsMs;
        clusterChildren.push(ebmlUint(EBML_IDS.Timecode, clusterTimeMs));
      }

      const relMs = Math.max(-32768, Math.min(32767, tsMs - clusterTimeMs));
      const payload = toUint8(ch.data);
      const header = concatBytes([
        encodeEbmlVint(trackNum, 1),
        i16BE(relMs),
        new Uint8Array([isKey ? 0x80 : 0x00])
      ]);
      clusterChildren.push(ebmlEl(EBML_IDS.SimpleBlock, concatBytes([header, payload])));
    }
    flushCluster();

    const segment = ebmlEl(EBML_IDS.Segment, concatBytes([info, tracks].concat(clusters)));
    return concatBytes([ebmlHeader, segment]);
  }

  // ---- MP4 / ISOBMFF ----
  const MP4_CONTAINER_BOXES = new Set([
    'moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf', 'udta', 'mvex', 'moof', 'traf'
  ]);

  function parseMp4Boxes(input, start, end, depth, state) {
    const bytes = toUint8(input);
    const s = start || 0;
    const e = end == null ? bytes.length : end;
    const d = depth || 0;
    const st = state || { count: 0 };

    if (d > MAX_BOX_DEPTH) {
      throw new RangeError('MP4 box nesting depth exceeds limit (' + MAX_BOX_DEPTH + ')');
    }
    if (s < 0 || e > bytes.length || s > e) {
      throw new RangeError('MP4 box range out of bounds');
    }

    const boxes = [];
    let off = s;
    while (off < e) {
      if (++st.count > MAX_PARSE_ELEMENTS) {
        throw new RangeError('MP4 box count exceeds limit (' + MAX_PARSE_ELEMENTS + ')');
      }
      if (off + 8 > e) {
        throw new RangeError('Truncated MP4 box header at offset ' + off);
      }
      const size32 = readUint32BE(bytes, off);
      const type = readAscii(bytes, off + 4, 4);
      let headerSize = 8;
      let boxSize = size32;

      if (size32 === 1) {
        if (off + 16 > e) {
          throw new RangeError('Truncated MP4 64-bit largesize header for box "' + type + '" at offset ' + off);
        }
        boxSize = readUint64BE(bytes, off + 8);
        headerSize = 16;
        if (boxSize < 16) {
          throw new RangeError('Invalid MP4 64-bit largesize (' + boxSize + ') for box "' + type + '"');
        }
      } else if (size32 === 0) {
        boxSize = e - off;
      } else if (size32 < 8) {
        throw new RangeError('Invalid MP4 box size (' + size32 + ') for box "' + type + '" at offset ' + off);
      }

      const boxEnd = off + boxSize;
      if (boxEnd > e || boxEnd <= off) {
        throw new RangeError('MP4 box "' + type + '" overflows parent bounds at offset ' + off);
      }

      const box = {
        type,
        offset: off,
        headerSize,
        dataOffset: off + headerSize,
        size: boxSize,
        end: boxEnd,
        children: null
      };

      if (MP4_CONTAINER_BOXES.has(type)) {
        box.children = parseMp4Boxes(bytes, box.dataOffset, box.end, d + 1, st);
      }
      boxes.push(box);
      off = boxEnd;
    }
    return boxes;
  }

  function findBox(boxes, type) {
    if (!boxes) return null;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].type === type) return boxes[i];
    }
    return null;
  }

  function findBoxes(boxes, type) {
    const out = [];
    if (!boxes) return out;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].type === type) out.push(boxes[i]);
    }
    return out;
  }

  function parseMp4Header(input) {
    const bytes = toUint8(input);
    const topBoxes = parseMp4Boxes(bytes, 0, bytes.length, 0);
    const ftyp = findBox(topBoxes, 'ftyp');
    if (!ftyp) {
      throw new Error('Not a valid MP4/ISOBMFF file (missing ftyp box)');
    }

    const majorBrand = ftyp.size - ftyp.headerSize >= 4 ? readAscii(bytes, ftyp.dataOffset, 4) : '';
    const result = {
      container: majorBrand.toLowerCase() === 'qt  ' ? 'mov' : 'mp4',
      majorBrand,
      timescale: 1000,
      durationMs: 0,
      tracks: [],
      isVfr: false,
      boxes: topBoxes.map((b) => ({ type: b.type, offset: b.offset, size: b.size }))
    };

    const moov = findBox(topBoxes, 'moov');
    if (!moov) return result;

    const mvhd = findBox(moov.children, 'mvhd');
    if (mvhd && mvhd.end - mvhd.dataOffset >= 20) {
      const ver = bytes[mvhd.dataOffset];
      if (ver === 1 && mvhd.end - mvhd.dataOffset >= 32) {
        result.timescale = readUint32BE(bytes, mvhd.dataOffset + 20) || 1000;
        const dur = readUint64BE(bytes, mvhd.dataOffset + 24);
        result.durationMs = (dur / result.timescale) * 1000;
      } else {
        result.timescale = readUint32BE(bytes, mvhd.dataOffset + 12) || 1000;
        const dur = readUint32BE(bytes, mvhd.dataOffset + 16);
        result.durationMs = (dur / result.timescale) * 1000;
      }
    }

    const traks = findBoxes(moov.children, 'trak');
    for (let t = 0; t < traks.length; t++) {
      const trak = traks[t];
      const track = {
        id: t + 1,
        type: 'unknown',
        codec: '',
        timescale: 1000,
        durationMs: 0,
        width: 0,
        height: 0,
        sampleRate: 0,
        channels: 0,
        sampleCount: 0,
        isVfr: false,
        samples: []
      };

      const tkhd = findBox(trak.children, 'tkhd');
      if (tkhd && tkhd.end - tkhd.dataOffset >= 84) {
        const ver = bytes[tkhd.dataOffset];
        const off = tkhd.dataOffset + (ver === 1 ? 88 : 76);
        if (off + 8 <= tkhd.end) {
          track.width = Math.round(readUint32BE(bytes, off) / 65536);
          track.height = Math.round(readUint32BE(bytes, off + 4) / 65536);
        }
        const idOff = tkhd.dataOffset + (ver === 1 ? 20 : 12);
        if (idOff + 4 <= tkhd.end) track.id = readUint32BE(bytes, idOff);
      }

      const mdia = findBox(trak.children, 'mdia');
      if (!mdia) {
        result.tracks.push(track);
        continue;
      }

      const mdhd = findBox(mdia.children, 'mdhd');
      if (mdhd && mdhd.end - mdhd.dataOffset >= 20) {
        const ver = bytes[mdhd.dataOffset];
        if (ver === 1 && mdhd.end - mdhd.dataOffset >= 32) {
          track.timescale = readUint32BE(bytes, mdhd.dataOffset + 20) || 1000;
          const dur = readUint64BE(bytes, mdhd.dataOffset + 24);
          track.durationMs = (dur / track.timescale) * 1000;
        } else {
          track.timescale = readUint32BE(bytes, mdhd.dataOffset + 12) || 1000;
          const dur = readUint32BE(bytes, mdhd.dataOffset + 16);
          track.durationMs = (dur / track.timescale) * 1000;
        }
      }

      const hdlr = findBox(mdia.children, 'hdlr');
      if (hdlr && hdlr.end - hdlr.dataOffset >= 12) {
        const handlerType = readAscii(bytes, hdlr.dataOffset + 8, 4);
        if (handlerType === 'vide') track.type = 'video';
        else if (handlerType === 'soun') track.type = 'audio';
        else track.type = handlerType;
      }

      const minf = findBox(mdia.children, 'minf');
      const stbl = minf ? findBox(minf.children, 'stbl') : null;
      if (stbl) {
        const stsd = findBox(stbl.children, 'stsd');
        if (stsd && stsd.end - stsd.dataOffset >= 16) {
          const entryCount = readUint32BE(bytes, stsd.dataOffset + 4);
          if (entryCount > 0 && stsd.dataOffset + 16 <= stsd.end) {
            const entrySize = readUint32BE(bytes, stsd.dataOffset + 8);
            track.codec = readAscii(bytes, stsd.dataOffset + 12, 4);
            const entryStart = stsd.dataOffset + 16;
            const entryEnd = Math.min(stsd.end, stsd.dataOffset + 8 + entrySize);
            if (track.type === 'video' && entryStart + 28 <= entryEnd) {
              const w = readUint16BE(bytes, entryStart + 24);
              const h = readUint16BE(bytes, entryStart + 26);
              if (w > 0 && h > 0) {
                track.width = w;
                track.height = h;
              }
            } else if (track.type === 'audio' && entryStart + 28 <= entryEnd) {
              track.channels = readUint16BE(bytes, entryStart + 16);
              track.sampleRate = readUint32BE(bytes, entryStart + 24) / 65536;
            }
          }
        }

        // stts (decoding time-to-sample)
        const deltasTicks = [];
        const stts = findBox(stbl.children, 'stts');
        if (stts && stts.end - stts.dataOffset >= 8) {
          const count = readUint32BE(bytes, stts.dataOffset + 4);
          let pos = stts.dataOffset + 8;
          for (let i = 0; i < count && pos + 8 <= stts.end; i++) {
            const sc = readUint32BE(bytes, pos);
            const sd = readUint32BE(bytes, pos + 4);
            if (deltasTicks.length + sc > MAX_PARSE_ELEMENTS) break;
            for (let k = 0; k < sc; k++) deltasTicks.push(sd);
            pos += 8;
          }
        }

        // stsz (sample sizes)
        const sizes = [];
        const stsz = findBox(stbl.children, 'stsz');
        if (stsz && stsz.end - stsz.dataOffset >= 12) {
          const uniformSize = readUint32BE(bytes, stsz.dataOffset + 4);
          const count = readUint32BE(bytes, stsz.dataOffset + 8);
          track.sampleCount = count;
          const capped = Math.min(count, MAX_PARSE_ELEMENTS);
          if (uniformSize > 0) {
            for (let i = 0; i < capped; i++) sizes.push(uniformSize);
          } else {
            let pos = stsz.dataOffset + 12;
            for (let i = 0; i < capped && pos + 4 <= stsz.end; i++) {
              sizes.push(readUint32BE(bytes, pos));
              pos += 4;
            }
          }
        }

        // stss (sync samples / keyframes, 1-indexed)
        const keyframes = new Set();
        const stss = findBox(stbl.children, 'stss');
        if (stss && stss.end - stss.dataOffset >= 8) {
          const count = readUint32BE(bytes, stss.dataOffset + 4);
          let pos = stss.dataOffset + 8;
          for (let i = 0; i < count && pos + 4 <= stss.end; i++) {
            keyframes.add(readUint32BE(bytes, pos));
            pos += 4;
          }
        }

        // stco / co64 (chunk offsets)
        const chunkOffsets = [];
        const stco = findBox(stbl.children, 'stco');
        const co64 = findBox(stbl.children, 'co64');
        if (stco && stco.end - stco.dataOffset >= 8) {
          const count = readUint32BE(bytes, stco.dataOffset + 4);
          let pos = stco.dataOffset + 8;
          for (let i = 0; i < count && pos + 4 <= stco.end; i++) {
            chunkOffsets.push(readUint32BE(bytes, pos));
            pos += 4;
          }
        } else if (co64 && co64.end - co64.dataOffset >= 8) {
          const count = readUint32BE(bytes, co64.dataOffset + 4);
          let pos = co64.dataOffset + 8;
          for (let i = 0; i < count && pos + 8 <= co64.end; i++) {
            chunkOffsets.push(readUint64BE(bytes, pos));
            pos += 8;
          }
        }

        // stsc (sample-to-chunk)
        const stscEntries = [];
        const stsc = findBox(stbl.children, 'stsc');
        if (stsc && stsc.end - stsc.dataOffset >= 8) {
          const count = readUint32BE(bytes, stsc.dataOffset + 4);
          let pos = stsc.dataOffset + 8;
          for (let i = 0; i < count && pos + 12 <= stsc.end; i++) {
            stscEntries.push({
              firstChunk: readUint32BE(bytes, pos),
              samplesPerChunk: readUint32BE(bytes, pos + 4),
              descIdx: readUint32BE(bytes, pos + 8)
            });
            pos += 12;
          }
        }

        // Map sample offsets
        const sampleOffsets = [];
        if (chunkOffsets.length > 0 && stscEntries.length > 0 && sizes.length > 0) {
          let sampleIdx = 0;
          for (let ci = 0; ci < chunkOffsets.length && sampleIdx < sizes.length; ci++) {
            const chunkNum = ci + 1;
            let spc = 1;
            for (let si = 0; si < stscEntries.length; si++) {
              if (stscEntries[si].firstChunk <= chunkNum) spc = stscEntries[si].samplesPerChunk;
              else break;
            }
            let curOff = chunkOffsets[ci];
            for (let k = 0; k < spc && sampleIdx < sizes.length; k++) {
              sampleOffsets.push(curOff);
              curOff += sizes[sampleIdx];
              sampleIdx++;
            }
          }
        }

        const total = Math.max(sizes.length, deltasTicks.length);
        let tickAcc = 0;
        const deltasUs = [];
        for (let i = 0; i < total && i < MAX_PARSE_ELEMENTS; i++) {
          const dt = i < deltasTicks.length ? deltasTicks[i] : (deltasTicks[deltasTicks.length - 1] || 0);
          const timestampUs = Math.round((tickAcc / track.timescale) * 1e6);
          const durationUs = Math.round((dt / track.timescale) * 1e6);
          deltasUs.push(durationUs);
          track.samples.push({
            index: i,
            timestampUs,
            durationUs,
            dataOffset: i < sampleOffsets.length ? sampleOffsets[i] : 0,
            dataLength: i < sizes.length ? sizes[i] : 0,
            isKeyframe: keyframes.size === 0 ? true : keyframes.has(i + 1)
          });
          tickAcc += dt;
        }
        if (track.type === 'video') {
          track.isVfr = isVfr(deltasUs);
          if (track.isVfr) result.isVfr = true;
        }
      }

      result.tracks.push(track);
    }

    return result;
  }

  function mp4Box(type, payloads) {
    const body = payloads instanceof Uint8Array ? payloads : concatBytes(payloads);
    const total = 8 + body.length;
    return concatBytes([u32BE(total), asciiToBytes(type), body]);
  }

  function mp4FullBox(type, version, flags, payloads) {
    const vf = new Uint8Array([
      version & 0xff,
      (flags >>> 16) & 0xff,
      (flags >>> 8) & 0xff,
      flags & 0xff
    ]);
    const body = payloads instanceof Uint8Array ? payloads : concatBytes(payloads);
    return mp4Box(type, concatBytes([vf, body]));
  }

  function buildSttsEntries(samples, timescale) {
    const runs = [];
    for (let i = 0; i < samples.length; i++) {
      const durTicks = Math.max(1, Math.round(((samples[i].durationUs || 33333) / 1e6) * timescale));
      if (runs.length > 0 && runs[runs.length - 1].delta === durTicks) {
        runs[runs.length - 1].count++;
      } else {
        runs.push({ count: 1, delta: durTicks });
      }
    }
    return runs;
  }

  function buildMp4Track(cfg, trackId, samples, chunkOffsetBase) {
    const isVideo = cfg.type === 'video';
    const timescale = isVideo ? 90000 : (cfg.sampleRate || 48000);
    const sttsRuns = buildSttsEntries(samples, timescale);
    let totalTicks = 0;
    for (let i = 0; i < sttsRuns.length; i++) totalTicks += sttsRuns[i].count * sttsRuns[i].delta;

    const width = cfg.width || 0;
    const height = cfg.height || 0;
    const matrix = concatBytes([
      u32BE(0x00010000), u32BE(0), u32BE(0),
      u32BE(0), u32BE(0x00010000), u32BE(0),
      u32BE(0), u32BE(0), u32BE(0x40000000)
    ]);

    const tkhd = mp4FullBox('tkhd', 0, 0x000003, [
      u32BE(0), u32BE(0), u32BE(trackId), u32BE(0), u32BE(totalTicks),
      u32BE(0), u32BE(0), u16BE(0), u16BE(0), u16BE(isVideo ? 0 : 0x0100), u16BE(0),
      matrix, u32BE(width << 16), u32BE(height << 16)
    ]);

    const mdhd = mp4FullBox('mdhd', 0, 0, [
      u32BE(0), u32BE(0), u32BE(timescale), u32BE(totalTicks), u16BE(0x55c4), u16BE(0)
    ]);

    const hdlr = mp4FullBox('hdlr', 0, 0, [
      u32BE(0),
      asciiToBytes(isVideo ? 'vide' : 'soun'),
      u32BE(0), u32BE(0), u32BE(0),
      utf8ToBytes((isVideo ? 'VideoHandler' : 'SoundHandler') + '\0')
    ]);

    const mediaHeader = isVideo
      ? mp4FullBox('vmhd', 0, 1, [u16BE(0), u16BE(0), u16BE(0), u16BE(0)])
      : mp4FullBox('smhd', 0, 0, [u16BE(0), u16BE(0)]);

    const dref = mp4FullBox('dref', 0, 0, [u32BE(1), mp4FullBox('url ', 0, 1, new Uint8Array(0))]);
    const dinf = mp4Box('dinf', dref);

    let sampleEntry;
    if (isVideo) {
      const avcc = cfg.description ? mp4Box('avcC', toUint8(cfg.description)) : new Uint8Array(0);
      sampleEntry = mp4Box(cfg.codec || 'avc1', concatBytes([
        new Uint8Array(6), u16BE(1),
        new Uint8Array(16),
        u16BE(width), u16BE(height),
        u32BE(0x00480000), u32BE(0x00480000), u32BE(0), u16BE(1),
        new Uint8Array(32), u16BE(0x0018), i16BE(-1),
        avcc
      ]));
    } else {
      sampleEntry = mp4Box(cfg.codec || 'mp4a', concatBytes([
        new Uint8Array(6), u16BE(1),
        new Uint8Array(8),
        u16BE(cfg.channels || 2), u16BE(16), u16BE(0), u16BE(0),
        u32BE((cfg.sampleRate || 48000) << 16)
      ]));
    }
    const stsd = mp4FullBox('stsd', 0, 0, [u32BE(1), sampleEntry]);

    const sttsParts = [u32BE(sttsRuns.length)];
    for (let i = 0; i < sttsRuns.length; i++) {
      sttsParts.push(u32BE(sttsRuns[i].count), u32BE(sttsRuns[i].delta));
    }
    const stts = mp4FullBox('stts', 0, 0, sttsParts);

    const stsc = mp4FullBox('stsc', 0, 0, [
      u32BE(1), u32BE(1), u32BE(samples.length), u32BE(1)
    ]);

    const stszParts = [u32BE(0), u32BE(samples.length)];
    for (let i = 0; i < samples.length; i++) stszParts.push(u32BE(samples[i].data.length));
    const stsz = mp4FullBox('stsz', 0, 0, stszParts);

    const stco = mp4FullBox('stco', 0, 0, [u32BE(1), u32BE(chunkOffsetBase)]);

    const stblChildren = [stsd, stts, stsc, stsz, stco];
    if (isVideo) {
      const keys = [];
      for (let i = 0; i < samples.length; i++) {
        if (samples[i].isKeyframe) keys.push(i + 1);
      }
      if (keys.length > 0 && keys.length < samples.length) {
        const stssParts = [u32BE(keys.length)];
        for (let i = 0; i < keys.length; i++) stssParts.push(u32BE(keys[i]));
        stblChildren.push(mp4FullBox('stss', 0, 0, stssParts));
      }
    }

    const stbl = mp4Box('stbl', stblChildren);
    const minf = mp4Box('minf', [mediaHeader, dinf, stbl]);
    const mdia = mp4Box('mdia', [mdhd, hdlr, minf]);
    return {
      trak: mp4Box('trak', [tkhd, mdia]),
      durationMs: (totalTicks / timescale) * 1000
    };
  }

  function muxMp4(config) {
    const cfg = config || {};
    const ftyp = mp4Box('ftyp', [
      asciiToBytes('isom'),
      u32BE(512),
      asciiToBytes('isom'),
      asciiToBytes('iso2'),
      asciiToBytes('avc1'),
      asciiToBytes('mp41')
    ]);

    const videoSamples = [];
    const audioSamples = [];
    const chunks = Array.isArray(cfg.chunks) ? cfg.chunks : [];
    for (let i = 0; i < chunks.length; i++) {
      const item = {
        data: toUint8(chunks[i].data),
        timestampUs: chunks[i].timestampUs || 0,
        durationUs: chunks[i].durationUs || (chunks[i].track === 'audio' ? 21333 : 33333),
        isKeyframe: !!chunks[i].isKeyframe
      };
      if (chunks[i].track === 'audio') audioSamples.push(item);
      else videoSamples.push(item);
    }

    const videoData = concatBytes(videoSamples.map((s) => s.data));
    const audioData = concatBytes(audioSamples.map((s) => s.data));
    const mdatBody = concatBytes([videoData, audioData]);
    const mdat = mp4Box('mdat', mdatBody);

    // Two-pass to compute exact moov size for stco offsets when moov precedes mdat
    function buildMoov(vOffset, aOffset) {
      const traks = [];
      let maxDurMs = 0;
      if (cfg.video && videoSamples.length > 0) {
        const built = buildMp4Track(
          { type: 'video', codec: cfg.video.codec || 'avc1', width: cfg.video.width, height: cfg.video.height, description: cfg.video.description },
          1,
          videoSamples,
          vOffset
        );
        traks.push(built.trak);
        if (built.durationMs > maxDurMs) maxDurMs = built.durationMs;
      }
      if (cfg.audio && audioSamples.length > 0) {
        const built = buildMp4Track(
          { type: 'audio', codec: cfg.audio.codec || 'mp4a', sampleRate: cfg.audio.sampleRate, channels: cfg.audio.channels },
          2,
          audioSamples,
          aOffset
        );
        traks.push(built.trak);
        if (built.durationMs > maxDurMs) maxDurMs = built.durationMs;
      }

      const matrix = concatBytes([
        u32BE(0x00010000), u32BE(0), u32BE(0),
        u32BE(0), u32BE(0x00010000), u32BE(0),
        u32BE(0), u32BE(0), u32BE(0x40000000)
      ]);
      const mvhd = mp4FullBox('mvhd', 0, 0, [
        u32BE(0), u32BE(0), u32BE(1000), u32BE(Math.round(maxDurMs)),
        u32BE(0x00010000), u16BE(0x0100), new Uint8Array(10),
        matrix, new Uint8Array(24), u32BE(3)
      ]);
      return mp4Box('moov', [mvhd].concat(traks));
    }

    const dummyMoov = buildMoov(0, 0);
    const mdatDataStart = ftyp.length + dummyMoov.length + 8;
    const finalMoov = buildMoov(mdatDataStart, mdatDataStart + videoData.length);
    return concatBytes([ftyp, finalMoov, mdat]);
  }

  // ---- WAV PCM ----
  function encodeWav(channelsInput, sampleRate, options) {
    const opts = options || {};
    const bitsPerSample = opts.bitsPerSample === 32 ? 32 : 16;
    const audioFormat = bitsPerSample === 32 ? 3 : 1; // 3 = IEEE float, 1 = PCM
    const channels = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    if (channels.length === 0) throw new RangeError('At least one audio channel is required');
    const numChannels = channels.length;
    const numFrames = channels[0].length;
    const sr = Math.max(1, Math.round(sampleRate || 48000));
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sr * blockAlign;
    const dataLength = numFrames * blockAlign;

    const buffer = new ArrayBuffer(44 + dataLength);
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    bytes.set(asciiToBytes('RIFF'), 0);
    view.setUint32(4, 36 + dataLength, true);
    bytes.set(asciiToBytes('WAVE'), 8);
    bytes.set(asciiToBytes('fmt '), 12);
    view.setUint32(16, 16, true);
    view.setUint16(20, audioFormat, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    bytes.set(asciiToBytes('data'), 36);
    view.setUint32(40, dataLength, true);

    let off = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        let s = channels[c][i] || 0;
        if (!Number.isFinite(s)) s = 0;
        if (s > 1) s = 1;
        else if (s < -1) s = -1;
        if (bitsPerSample === 32) {
          view.setFloat32(off, s, true);
          off += 4;
        } else {
          const v = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
          view.setInt16(off, v, true);
          off += 2;
        }
      }
    }
    return bytes;
  }

  function parseWav(input) {
    const bytes = toUint8(input);
    if (bytes.length < 44) throw new RangeError('WAV file too short');
    if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WAVE') {
      throw new Error('Not a valid RIFF/WAVE file');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let off = 12;
    let fmt = null;
    let dataOffset = 0;
    let dataLength = 0;

    while (off + 8 <= bytes.length) {
      const id = readAscii(bytes, off, 4);
      const size = view.getUint32(off + 4, true);
      const bodyStart = off + 8;
      if (bodyStart + size > bytes.length) {
        throw new RangeError('Truncated WAV chunk "' + id + '"');
      }
      if (id === 'fmt ' && size >= 16) {
        fmt = {
          audioFormat: view.getUint16(bodyStart, true),
          numChannels: view.getUint16(bodyStart + 2, true),
          sampleRate: view.getUint32(bodyStart + 4, true),
          byteRate: view.getUint32(bodyStart + 8, true),
          blockAlign: view.getUint16(bodyStart + 12, true),
          bitsPerSample: view.getUint16(bodyStart + 14, true)
        };
      } else if (id === 'data') {
        dataOffset = bodyStart;
        dataLength = size;
      }
      off = bodyStart + size + (size & 1);
    }

    if (!fmt) throw new Error('WAV missing fmt chunk');
    const bytesPerSample = fmt.bitsPerSample / 8;
    const frameCount = fmt.blockAlign > 0 ? Math.floor(dataLength / fmt.blockAlign) : 0;
    const channels = [];
    for (let c = 0; c < fmt.numChannels; c++) channels.push(new Float32Array(frameCount));

    let p = dataOffset;
    for (let i = 0; i < frameCount; i++) {
      for (let c = 0; c < fmt.numChannels; c++) {
        if (fmt.audioFormat === 3 && fmt.bitsPerSample === 32) {
          channels[c][i] = view.getFloat32(p, true);
        } else if (fmt.audioFormat === 1 && fmt.bitsPerSample === 16) {
          channels[c][i] = view.getInt16(p, true) / 32768;
        } else if (fmt.audioFormat === 1 && fmt.bitsPerSample === 8) {
          channels[c][i] = (bytes[p] - 128) / 128;
        }
        p += bytesPerSample;
      }
    }

    return Object.assign({}, fmt, {
      dataOffset,
      dataLength,
      frameCount,
      durationSec: fmt.sampleRate > 0 ? frameCount / fmt.sampleRate : 0,
      channels
    });
  }

  // ---- Animated GIF89a Encoder (RGB332 Palette + LZW) ----
  function buildRgb332Palette() {
    const pal = new Uint8Array(256 * 3);
    for (let i = 0; i < 256; i++) {
      const r3 = (i >>> 5) & 0x07;
      const g3 = (i >>> 2) & 0x07;
      const b2 = i & 0x03;
      pal[i * 3] = Math.round((r3 * 255) / 7);
      pal[i * 3 + 1] = Math.round((g3 * 255) / 7);
      pal[i * 3 + 2] = Math.round((b2 * 255) / 3);
    }
    return pal;
  }

  function quantizeRgbaToRgb332(rgba, pixelCount) {
    const out = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      const off = i * 4;
      const r = rgba[off] >>> 5;     // 0..7
      const g = rgba[off + 1] >>> 5; // 0..7
      const b = rgba[off + 2] >>> 6; // 0..3
      out[i] = (r << 5) | (g << 2) | b;
    }
    return out;
  }

  function lzwEncodeGif(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;

    const bytes = [];
    let bitBuf = 0;
    let bitCount = 0;

    function writeBits(code, size) {
      bitBuf |= code << bitCount;
      bitCount += size;
      while (bitCount >= 8) {
        bytes.push(bitBuf & 0xff);
        bitBuf >>>= 8;
        bitCount -= 8;
      }
    }

    let dict = new Map();
    function resetDict() {
      dict = new Map();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    writeBits(clearCode, codeSize);
    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        if (dict.has(key)) {
          prefix = dict.get(key);
        } else {
          writeBits(prefix, codeSize);
          if (nextCode < 4096) {
            dict.set(key, nextCode++);
            if (nextCode > (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
          } else {
            writeBits(clearCode, codeSize);
            resetDict();
          }
          prefix = k;
        }
      }
      writeBits(prefix, codeSize);
    }
    writeBits(eoiCode, codeSize);
    if (bitCount > 0) bytes.push(bitBuf & 0xff);

    // Pack into GIF sub-blocks (max 255 bytes per block)
    const subBlocks = [new Uint8Array([minCodeSize])];
    for (let pos = 0; pos < bytes.length; pos += 255) {
      const len = Math.min(255, bytes.length - pos);
      const block = new Uint8Array(len + 1);
      block[0] = len;
      for (let j = 0; j < len; j++) block[j + 1] = bytes[pos + j];
      subBlocks.push(block);
    }
    subBlocks.push(new Uint8Array([0x00])); // block terminator
    return concatBytes(subBlocks);
  }

  function encodeGif(frames, width, height, options) {
    const opts = options || {};
    const w = Math.max(1, Math.min(4096, Math.round(width)));
    const h = Math.max(1, Math.min(4096, Math.round(height)));
    if (!Array.isArray(frames) || frames.length === 0) {
      throw new RangeError('encodeGif requires at least one frame');
    }
    if (frames.length > MAX_GIF_FRAMES) {
      throw new RangeError('GIF frame count exceeds cap (' + MAX_GIF_FRAMES + ')');
    }

    const palette = buildRgb332Palette();
    const loopCount = opts.loop === undefined ? 0 : opts.loop;
    const chunks = [];

    // Header
    chunks.push(asciiToBytes('GIF89a'));
    // Logical Screen Descriptor (Global Color Table = 1, color res = 7, size = 7 => 256 colors)
    chunks.push(u16LE(w), u16LE(h), new Uint8Array([0xf7, 0x00, 0x00]));
    // Global Color Table
    chunks.push(palette);
    // Netscape 2.0 Application Extension (looping)
    chunks.push(new Uint8Array([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01
    ]), u16LE(loopCount), new Uint8Array([0x00]));

    const expectedLen = w * h * 4;
    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      if (!fr || !fr.rgba || fr.rgba.length < expectedLen) {
        throw new RangeError('GIF frame ' + i + ' RGBA buffer too small');
      }
      const delayCs = fr.delayCs != null
        ? Math.max(1, Math.min(65535, Math.round(fr.delayCs)))
        : Math.max(1, Math.min(65535, Math.round((fr.delayMs || 100) / 10)));

      // Graphic Control Extension
      chunks.push(new Uint8Array([0x21, 0xf9, 0x04, 0x04]), u16LE(delayCs), new Uint8Array([0x00, 0x00]));
      // Image Descriptor
      chunks.push(new Uint8Array([0x2c]), u16LE(0), u16LE(0), u16LE(w), u16LE(h), new Uint8Array([0x00]));
      // LZW-encoded indices
      const indices = quantizeRgbaToRgb332(fr.rgba, w * h);
      chunks.push(lzwEncodeGif(indices, 8));
    }

    // Trailer
    chunks.push(new Uint8Array([0x3b]));
    return concatBytes(chunks);
  }

  function parseGifHeader(input) {
    const bytes = toUint8(input);
    if (bytes.length < 14) throw new RangeError('GIF too short');
    const signature = readAscii(bytes, 0, 6);
    if (signature !== 'GIF87a' && signature !== 'GIF89a') {
      throw new Error('Invalid GIF signature: ' + signature);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint16(6, true);
    const height = view.getUint16(8, true);
    const packed = bytes[10];
    const hasGct = (packed & 0x80) !== 0;
    const gctSize = hasGct ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
    return {
      signature,
      width,
      height,
      hasGlobalColorTable: hasGct,
      globalColorTableBytes: gctSize,
      hasTrailer: bytes[bytes.length - 1] === 0x3b
    };
  }

  // ---- Timestamp Rebasing & Bitrate Calculation ----
  function rebaseTimestamps(samples, trimStartUs, trimEndUs) {
    const start = Math.max(0, trimStartUs || 0);
    const end = trimEndUs != null && trimEndUs > start ? trimEndUs : Infinity;
    const out = [];
    let lastTs = -1;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const ts = s.timestampUs || 0;
      if (ts < start || ts >= end) continue;
      let rebased = ts - start;
      if (rebased <= lastTs) rebased = lastTs + 1;
      lastTs = rebased;
      let dur = Math.max(1, s.durationUs || 33333);
      if (Number.isFinite(end) && ts + dur > end) {
        dur = Math.max(1, Math.round(end - ts));
      }
      out.push(Object.assign({}, s, { timestampUs: rebased, durationUs: dur }));
    }
    return out;
  }

  function calculateTargetBitrate(targetBytes, durationSec, audioBitrateBps) {
    const bytes = Math.max(100 * 1024, Number(targetBytes) || 10 * 1024 * 1024);
    const dur = Math.max(0.5, Number(durationSec) || 10);
    const aBps = Math.max(0, Number(audioBitrateBps) || 0);
    // Reserve 10% headroom for container overhead & rate-control spikes
    const totalBps = (bytes * 8 * 0.9) / dur;
    const videoBps = Math.round(totalBps - aBps);
    const clamped = Math.max(150000, Math.min(25000000, videoBps));
    return {
      videoBitrateBps: clamped,
      audioBitrateBps: aBps,
      totalBitrateBps: clamped + aBps,
      estimatedBytes: Math.round(((clamped + aBps) * dur) / 8)
    };
  }

  function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatTimecode(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    const whole = Math.floor(rem);
    const tenths = Math.floor((rem - whole) * 10);
    return String(mins).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + tenths;
  }

  return {
    MAX_EBML_DEPTH,
    MAX_BOX_DEPTH,
    MAX_GIF_FRAMES,
    EBML_IDS,
    detectContainer,
    readEbmlVint,
    encodeEbmlVint,
    encodeEbmlId,
    parseWebmHeader,
    muxWebm,
    parseMp4Boxes,
    parseMp4Header,
    muxMp4,
    encodeWav,
    parseWav,
    encodeGif,
    parseGifHeader,
    rebaseTimestamps,
    calculateTargetBitrate,
    formatBytes,
    formatTimecode,
    concatBytes
  };
});
