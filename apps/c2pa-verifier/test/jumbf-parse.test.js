'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JUMBF = require('../jumbf-parse.js');
const FX = require('./fixtures/build-fixtures.js');

test('detectFormat recognizes JPEG, PNG, WebP, ISOBMFF, and unknown', () => {
  assert.equal(JUMBF.detectFormat(FX.makeMinimalJpegBase()), 'jpeg');
  assert.equal(JUMBF.detectFormat(FX.makeMinimalPngBase()), 'png');
  assert.equal(JUMBF.detectFormat(FX.makeWebpFile([FX.makeWebpChunk('VP8 ', new Uint8Array([1, 2, 3, 4]))])), 'webp');
  const ftyp = FX.makeBox('ftyp', new TextEncoder().encode('isom\0\0\x02\0isom'));
  assert.equal(JUMBF.detectFormat(ftyp), 'isobmff');
  assert.equal(JUMBF.detectFormat(new Uint8Array([1, 2, 3, 4])), 'unknown');
});

test('JPEG multi-segment APP11 reassembles out-of-order packets by (CI, En, Z)', () => {
  const payload = FX.makeBox('jumb', JUMBF.concatBytes([
    FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'),
    FX.makeBox('cbor', new Uint8Array(60).fill(0x42)),
  ]));
  // Split into 3 packets and insert out of order: [2, 0, 1]
  const pkts = FX.makeApp11Packets(payload, Math.ceil(payload.length / 3), 1, [2, 0, 1]);
  const base = FX.makeMinimalJpegBase();
  const jpeg = JUMBF.concatBytes([base.subarray(0, 2), ...pkts, base.subarray(2)]);

  const res = JUMBF.extractC2paFromBuffer(jpeg);
  assert.equal(res.ok, true);
  assert.equal(res.format, 'jpeg');
  assert.equal(res.jumbfSegments[0].packetCount, 3);
  assert.deepEqual(res.jumbfBytes, payload);
});

test('JPEG APP11 detects missing packet sequence and duplicate Z cleanly', () => {
  const payload = new Uint8Array(90).fill(0x11);
  const pkts = FX.makeApp11Packets(payload, 30, 1);
  const base = FX.makeMinimalJpegBase();

  // Missing packet #2
  const missing = JUMBF.concatBytes([base.subarray(0, 2), pkts[0], pkts[2], base.subarray(2)]);
  const r1 = JUMBF.extractC2paFromBuffer(missing);
  assert.equal(r1.ok, false);
  assert.match(r1.error, /Missing APP11/i);

  // Duplicate packet #1
  const dup = JUMBF.concatBytes([base.subarray(0, 2), pkts[0], pkts[0], base.subarray(2)]);
  const r2 = JUMBF.extractC2paFromBuffer(dup);
  assert.equal(r2.ok, false);
  assert.match(r2.error, /Duplicate APP11/i);
});

test('PNG caBX extracts JUMBF and detects bad CRC-32', () => {
  const jumbf = FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'));
  const cabx = FX.makePngChunk('caBX', jumbf);
  const base = FX.makeMinimalPngBase();
  const ihdrEnd = 8 + 25;
  const png = JUMBF.concatBytes([base.subarray(0, ihdrEnd), cabx, base.subarray(ihdrEnd)]);

  const okRes = JUMBF.extractC2paFromBuffer(png);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.jumbfSegments[0].crcValid, true);
  assert.deepEqual(okRes.jumbfBytes, jumbf);

  // Flip CRC byte
  png[ihdrEnd + cabx.length - 1] ^= 0xff;
  const badRes = JUMBF.extractC2paFromBuffer(png);
  assert.equal(badRes.jumbfSegments[0].crcValid, false);
  assert.ok(badRes.warnings.some((w) => /CRC-32 mismatch/i.test(w)));
});

test('WebP C2PA RIFF chunk extraction handles odd-length chunks', () => {
  const jumbf = FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'));
  const oddData = new Uint8Array([1, 2, 3]);
  const webp = FX.makeWebpFile([
    FX.makeWebpChunk('VP8 ', oddData),
    FX.makeWebpChunk('C2PA', jumbf),
  ]);
  const res = JUMBF.extractC2paFromBuffer(webp);
  assert.equal(res.ok, true);
  assert.equal(res.format, 'webp');
  assert.deepEqual(res.jumbfBytes, jumbf);
});

test('ISOBMFF uuid C2PA box extraction works for buffer and Blob.slice() scan', async () => {
  const jumbf = FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'));
  const ftyp = FX.makeBox('ftyp', new TextEncoder().encode('isom\0\0\x02\0isom'));
  const uuidBox = FX.makeBox('uuid', JUMBF.concatBytes([JUMBF.C2PA_UUID, jumbf]));
  const mdat = FX.makeBox('mdat', new Uint8Array(64).fill(7));
  const mp4 = JUMBF.concatBytes([ftyp, uuidBox, mdat]);

  const res1 = JUMBF.extractC2paFromBuffer(mp4);
  assert.equal(res1.ok, true);
  assert.equal(res1.format, 'isobmff');
  assert.deepEqual(res1.jumbfBytes, jumbf);

  const res2 = await JUMBF.scanIsobmffFromBlob(new Blob([mp4]));
  assert.equal(res2.ok, true);
  assert.equal(res2.streamed, true);
  assert.deepEqual(res2.jumbfBytes, jumbf);
});

test('parseJumbfBox rejects size=0xFFFFFFFF and excessive nesting depth', () => {
  // Crafted 0xFFFFFFFF box
  const huge = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0x6a, 0x75, 0x6d, 0x62, 0x00, 0x00]);
  const r1 = JUMBF.parseJumbfBox(huge);
  assert.equal(r1.ok, false);
  assert.match(r1.error, /exceeds remaining/i);

  // Nested jumb depth 20 > MAX_DEPTH (16)
  let nested = FX.makeBox('cbor', new Uint8Array([0xf6]));
  for (let i = 0; i < 20; i++) nested = FX.makeBox('jumb', nested);
  const r2 = JUMBF.parseJumbfBox(nested);
  assert.equal(r2.ok, false);
  assert.equal(r2.truncated, true);
});
