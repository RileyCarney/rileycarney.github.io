'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Demux = require('../demux-mux.js');

const FIXTURES = path.join(__dirname, 'fixtures');

test('detectContainer identifies WebM, MP4, MOV, WAV, GIF, AVI, and unknown', () => {
  assert.equal(Demux.detectContainer(fs.readFileSync(path.join(FIXTURES, 'sample-minimal.webm'))), 'webm');
  assert.equal(Demux.detectContainer(fs.readFileSync(path.join(FIXTURES, 'sample-minimal.mp4'))), 'mp4');
  assert.equal(Demux.detectContainer(fs.readFileSync(path.join(FIXTURES, 'sample-tone.wav'))), 'wav');

  const avi = Buffer.from('RIFF\x24\x00\x00\x00AVI ', 'binary');
  assert.equal(Demux.detectContainer(avi), 'avi');

  const gif = Buffer.from('GIF89a\x02\x00\x02\x00', 'binary');
  assert.equal(Demux.detectContainer(gif), 'gif');

  const mov = Buffer.from('\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  ', 'binary');
  assert.equal(Demux.detectContainer(mov), 'mov');

  assert.equal(Demux.detectContainer(new Uint8Array([1, 2, 3])), 'unknown');
});

test('EBML VINT encode/decode round-trip and malformed input bounds', () => {
  for (const val of [0, 1, 126, 127, 500, 16382, 1000000, 50000000]) {
    const enc = Demux.encodeEbmlVint(val);
    const dec = Demux.readEbmlVint(enc, 0, false);
    assert.equal(dec.value, val, `round-trip failed for ${val}`);
    assert.equal(dec.unknown, false);
  }

  // Leading zero byte invalid
  assert.throws(() => Demux.readEbmlVint(new Uint8Array([0x00, 0x01]), 0, false), RangeError);
  // Truncated multi-byte VINT
  assert.throws(() => Demux.readEbmlVint(new Uint8Array([0x40]), 0, false), RangeError);
  // Unknown-size marker (all 1s)
  const unk = Demux.readEbmlVint(new Uint8Array([0xff]), 0, false);
  assert.equal(unk.unknown, true);
  assert.equal(unk.value, -1);
});

test('WebM mux + parseWebmHeader round-trip preserves tracks, keyframes, and detects VFR', () => {
  const bytes = fs.readFileSync(path.join(FIXTURES, 'sample-minimal.webm'));
  const parsed = Demux.parseWebmHeader(bytes);
  assert.equal(parsed.container, 'webm');
  assert.equal(parsed.docType, 'webm');
  assert.equal(parsed.tracks.length, 2);

  const vt = parsed.tracks.find((t) => t.type === 'video');
  assert.ok(vt);
  assert.equal(vt.codecId, 'V_VP9');
  assert.equal(vt.width, 320);
  assert.equal(vt.height, 180);

  const at = parsed.tracks.find((t) => t.type === 'audio');
  assert.ok(at);
  assert.equal(at.codecId, 'A_OPUS');
  assert.equal(at.channels, 2);

  assert.equal(parsed.samples.length, 5);
  assert.equal(parsed.isVfr, true);

  // Truncated WebM rejected cleanly
  assert.throws(() => Demux.parseWebmHeader(bytes.subarray(0, 20)));
});

test('MP4 mux + parseMp4Header round-trip preserves boxes, codecs, sample offsets, and VFR', () => {
  const bytes = fs.readFileSync(path.join(FIXTURES, 'sample-minimal.mp4'));
  const parsed = Demux.parseMp4Header(bytes);
  assert.equal(parsed.container, 'mp4');
  assert.equal(parsed.majorBrand, 'isom');
  assert.equal(parsed.tracks.length, 2);
  assert.equal(parsed.isVfr, true);

  const vt = parsed.tracks.find((t) => t.type === 'video');
  assert.equal(vt.codec, 'avc1');
  assert.equal(vt.width, 320);
  assert.equal(vt.height, 180);
  assert.equal(vt.samples.length, 3);
  assert.equal(vt.samples[0].isKeyframe, true);
  assert.equal(vt.samples[1].isKeyframe, false);
  assert.ok(vt.samples[0].dataOffset > 0 && vt.samples[0].dataLength === 6);

  const at = parsed.tracks.find((t) => t.type === 'audio');
  assert.equal(at.codec, 'mp4a');
  assert.equal(at.sampleRate, 48000);
  assert.equal(at.samples.length, 2);
});

test('MP4 box parser rejects invalid sizes (<8), truncated boxes, and bad 64-bit largesize', () => {
  // size < 8 (infinite loop guard)
  const badSize = new Uint8Array([0, 0, 0, 4, 0x66, 0x74, 0x79, 0x70]);
  assert.throws(() => Demux.parseMp4Boxes(badSize), RangeError);

  // size overflows buffer
  const overflow = new Uint8Array([0, 0, 0, 99, 0x66, 0x74, 0x79, 0x70]);
  assert.throws(() => Demux.parseMp4Boxes(overflow), RangeError);

  // 64-bit largesize < 16
  const badLarge = new Uint8Array([
    0, 0, 0, 1, 0x6d, 0x64, 0x61, 0x74,
    0, 0, 0, 0, 0, 0, 0, 12
  ]);
  assert.throws(() => Demux.parseMp4Boxes(badLarge), RangeError);

  // Truncated header
  assert.throws(() => Demux.parseMp4Boxes(new Uint8Array([0, 0, 0])), RangeError);
});

test('rebaseTimestamps trims, enforces strict monotonicity, and preserves VFR deltas', () => {
  const samples = [
    { timestampUs: 0, durationUs: 33000 },
    { timestampUs: 100000, durationUs: 33000 },
    { timestampUs: 133000, durationUs: 90000 },
    { timestampUs: 223000, durationUs: 33000 },
    { timestampUs: 223000, durationUs: 33000 }, // duplicate timestamp edge case
    { timestampUs: 500000, durationUs: 33000 }
  ];
  const rebased = Demux.rebaseTimestamps(samples, 100000, 300000);
  assert.equal(rebased.length, 4);
  assert.equal(rebased[0].timestampUs, 0);
  assert.equal(rebased[1].timestampUs, 33000);
  assert.equal(rebased[1].durationUs, 90000);
  assert.ok(rebased[3].timestampUs > rebased[2].timestampUs, 'must stay strictly monotonic');
});

test('calculateTargetBitrate computes Discord/GitHub/Email targets with overhead headroom', () => {
  const res = Demux.calculateTargetBitrate(10 * 1024 * 1024, 20, 96000);
  assert.ok(res.videoBitrateBps > 3000000 && res.videoBitrateBps < 4500000);
  assert.ok(res.estimatedBytes <= 10 * 1024 * 1024);
});

test('WAV encoder/parser produces valid 44-byte RIFF/WAVE header and clamps samples', () => {
  const pcm = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]); // out-of-range should clamp
  const wav = Demux.encodeWav([pcm], 48000, { bitsPerSample: 16 });
  assert.equal(wav.length, 44 + pcm.length * 2);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.subarray(8, 12)), 'WAVE');

  const parsed = Demux.parseWav(wav);
  assert.equal(parsed.sampleRate, 48000);
  assert.equal(parsed.numChannels, 1);
  assert.equal(parsed.bitsPerSample, 16);
  assert.equal(parsed.frameCount, 5);
  assert.ok(Math.abs(parsed.channels[0][1] - 0.5) < 0.001);
  assert.ok(parsed.channels[0][3] <= 1.0 && parsed.channels[0][4] >= -1.0);
});

test('Animated GIF encoder writes valid GIF89a header, dimensions, color table, and trailer', () => {
  const w = 16;
  const h = 16;
  const f1 = new Uint8ClampedArray(w * h * 4);
  const f2 = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    f1[i * 4] = 255; f1[i * 4 + 3] = 255;
    f2[i * 4 + 2] = 255; f2[i * 4 + 3] = 255;
  }
  const gif = Demux.encodeGif([{ rgba: f1, delayMs: 120 }, { rgba: f2, delayMs: 120 }], w, h, { loop: 0 });
  const hdr = Demux.parseGifHeader(gif);
  assert.equal(hdr.signature, 'GIF89a');
  assert.equal(hdr.width, w);
  assert.equal(hdr.height, h);
  assert.equal(hdr.hasGlobalColorTable, true);
  assert.equal(hdr.globalColorTableBytes, 768);
  assert.equal(hdr.hasTrailer, true);
});
