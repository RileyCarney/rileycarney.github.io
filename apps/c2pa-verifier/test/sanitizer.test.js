'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const JUMBF = require('../jumbf-parse.js');
const META = require('../exif-xmp.js');
const SAN = require('../sanitizer.js');
const FX = require('./fixtures/build-fixtures.js');

test('JPEG sanitizer strips C2PA, EXIF, GPS, embedded thumbnail, XMP, and COM while keeping valid SOI/EOI', () => {
  const base = FX.makeMinimalJpegBase();
  const exifSeg = FX.makeJpegApp1('Exif\0\0', FX.makeExifWithGpsAndThumb());
  const xmpStr = '<x:xmpmeta><rdf:Description Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/></x:xmpmeta>';
  const xmpSeg = FX.makeJpegApp1('http://ns.adobe.com/xap/1.0/\0', new TextEncoder().encode(xmpStr));
  const jumbf = FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'));
  const app11 = FX.makeApp11Packets(jumbf, 60000)[0];
  const comBytes = new TextEncoder().encode('secret comment');
  const comSeg = new Uint8Array([0xff, 0xfe, 0x00, comBytes.length + 2, ...comBytes]);
  const jpeg = JUMBF.concatBytes([base.subarray(0, 2), exifSeg, xmpSeg, app11, comSeg, base.subarray(2)]);

  const beforeMeta = META.extractMetadata(jpeg, 'jpeg');
  assert.equal(beforeMeta.hasExif, true);
  assert.equal(beforeMeta.hasGps, true);
  assert.equal(beforeMeta.hasThumbnail, true);
  assert.equal(beforeMeta.hasXmp, true);
  assert.equal(beforeMeta.hasC2pa, true);
  assert.equal(beforeMeta.hasComments, true);
  assert.deepEqual(beforeMeta.digitalSourceTypes, ['trainedAlgorithmicMedia']);

  const res = SAN.sanitizeBuffer(jpeg);
  assert.equal(res.ok, true);
  assert.equal(res.containerValid, true);
  assert.ok(res.bytesRemoved > 0);
  assert.equal(res.remainingMetadata.hasExif, false);
  assert.equal(res.remainingMetadata.hasGps, false);
  assert.equal(res.remainingMetadata.hasThumbnail, false);
  assert.equal(res.remainingMetadata.hasXmp, false);
  assert.equal(res.remainingMetadata.hasC2pa, false);
  assert.equal(res.remainingMetadata.hasComments, false);
  assert.equal(res.cleanBytes[0], 0xff);
  assert.equal(res.cleanBytes[1], 0xd8);
  assert.equal(res.cleanBytes[res.cleanBytes.length - 2], 0xff);
  assert.equal(res.cleanBytes[res.cleanBytes.length - 1], 0xd9);
});

test('PNG sanitizer strips caBX, eXIf, iTXt XMP, and tEXt while preserving IHDR/IDAT/IEND', () => {
  const base = FX.makeMinimalPngBase();
  const ihdrEnd = 8 + 25;
  const cabx = FX.makePngChunk('caBX', FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa')));
  const exif = FX.makePngChunk('eXIf', FX.makeExifWithGpsAndThumb());
  const xmp = FX.makePngChunk('iTXt', new TextEncoder().encode('XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta/>'));
  const txt = FX.makePngChunk('tEXt', new TextEncoder().encode('Author\0Alice'));
  const png = JUMBF.concatBytes([base.subarray(0, ihdrEnd), cabx, exif, xmp, txt, base.subarray(ihdrEnd)]);

  const res = SAN.sanitizeBuffer(png);
  assert.equal(res.ok, true);
  assert.equal(res.containerValid, true);
  assert.equal(res.remainingMetadata.hasC2pa, false);
  assert.equal(res.remainingMetadata.hasExif, false);
  assert.equal(res.remainingMetadata.hasXmp, false);
  assert.equal(res.remainingMetadata.hasComments, false);
  assert.equal(res.sanitizedSize, base.length);
});

test('WebP sanitizer strips C2PA/EXIF/XMP, clears VP8X flags, and updates RIFF size', () => {
  const vp8xData = new Uint8Array(10);
  vp8xData[0] = 0x0c; // EXIF (0x08) | XMP (0x04)
  const webp = FX.makeWebpFile([
    FX.makeWebpChunk('VP8X', vp8xData),
    FX.makeWebpChunk('VP8 ', new Uint8Array([1, 2, 3, 4])),
    FX.makeWebpChunk('EXIF', FX.makeExifWithGpsAndThumb()),
    FX.makeWebpChunk('XMP ', new TextEncoder().encode('<x:xmpmeta/>')),
    FX.makeWebpChunk('C2PA', FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'))),
  ]);
  const res = SAN.sanitizeBuffer(webp);
  assert.equal(res.ok, true);
  assert.equal(res.containerValid, true);
  assert.equal(res.remainingMetadata.hasC2pa, false);
  assert.equal(res.remainingMetadata.hasExif, false);
  assert.equal(res.remainingMetadata.hasXmp, false);
  // Check RIFF size matches actual length - 8
  const riffSize = new DataView(res.cleanBytes.buffer, res.cleanBytes.byteOffset).getUint32(4, true);
  assert.equal(riffSize, res.cleanBytes.length - 8);
  // Check VP8X EXIF/XMP bits cleared
  assert.equal(res.cleanBytes[20] & 0x0c, 0);
});

test('ISOBMFF sanitizer zeroes pre-mdat C2PA box into free box to keep offsets intact', () => {
  const ftyp = FX.makeBox('ftyp', new TextEncoder().encode('isom\0\0\x02\0isom'));
  const uuid = FX.makeBox('uuid', JUMBF.concatBytes([JUMBF.C2PA_UUID, FX.makeBox('jumb', FX.makeJumd('6332706100110010800000aa00389b71', 'c2pa'))]));
  const mdat = FX.makeBox('mdat', new Uint8Array(32).fill(9));
  const mp4 = JUMBF.concatBytes([ftyp, uuid, mdat]);

  const res = SAN.sanitizeBuffer(mp4);
  assert.equal(res.ok, true);
  assert.equal(res.containerValid, true);
  assert.equal(res.remainingMetadata.hasC2pa, false);
  assert.equal(res.cleanBytes.length, mp4.length); // preserved mdat offset!
  assert.equal(new TextDecoder().decode(res.cleanBytes.subarray(ftyp.length + 4, ftyp.length + 8)), 'free');
});
