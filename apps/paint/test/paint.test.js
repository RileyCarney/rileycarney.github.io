'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Engine = require('../canvas-engine.js');
const History = require('../history.js');
const Tools = require('../tools.js');
const FileIO = require('../file-io.js');

/* --------------------------------------------------------------------------
   PaintEngine — Dimensions, 4K cap, layer cap, color & coordinate helpers
   -------------------------------------------------------------------------- */

test('validateDimensions allows 4K landscape and portrait, rejects over area cap', () => {
  assert.equal(Engine.validateDimensions(3840, 2160).ok, true);
  assert.equal(Engine.validateDimensions(2160, 3840).ok, true);
  assert.equal(Engine.validateDimensions(2880, 2880).ok, true); // exact 8,294,400 px
  assert.equal(Engine.validateDimensions(3841, 2160).ok, false);
  assert.equal(Engine.validateDimensions(5000, 5000).ok, false);
  assert.equal(Engine.validateDimensions(8193, 10).ok, false);
  assert.equal(Engine.validateDimensions(0, 100).ok, false);
  assert.equal(Engine.validateDimensions(100.5, 100).ok, false);
  assert.equal(Engine.validateDimensions(NaN, 100).ok, false);
});

test('fitDimensionsTo4K preserves aspect ratio and guarantees pixel area <= 4K', () => {
  const unchanged = Engine.fitDimensionsTo4K(1920, 1080);
  assert.deepEqual(unchanged, { width: 1920, height: 1080, scaled: false });

  const wide = Engine.fitDimensionsTo4K(7680, 4320);
  assert.equal(wide.scaled, true);
  assert.ok(wide.width * wide.height <= Engine.MAX_PIXEL_AREA);
  assert.equal(wide.width, 3840);
  assert.equal(wide.height, 2160);

  const tall = Engine.fitDimensionsTo4K(4000, 8000);
  assert.equal(tall.scaled, true);
  assert.ok(tall.width * tall.height <= Engine.MAX_PIXEL_AREA);
  assert.ok(Math.abs(tall.width / tall.height - 0.5) < 0.01);

  const extreme = Engine.fitDimensionsTo4K(12000, 200);
  assert.equal(extreme.scaled, true);
  assert.ok(extreme.width <= Engine.MAX_DIMENSION);
  assert.ok(extreme.width * extreme.height <= Engine.MAX_PIXEL_AREA);
});

test('getMaxLayers adapts to deviceMemory', () => {
  assert.equal(Engine.getMaxLayers(undefined), 16);
  assert.equal(Engine.getMaxLayers(8), 16);
  assert.equal(Engine.getMaxLayers(4), 8);
  assert.equal(Engine.getMaxLayers(2), 4);
  assert.equal(Engine.getMaxLayers(1), 4);
});

test('color conversions round-trip accurately', () => {
  assert.deepEqual(Engine.hexToRgba('#c4a7e7'), { r: 196, g: 167, b: 231, a: 255 });
  assert.deepEqual(Engine.hexToRgba('#fff', 0.5), { r: 255, g: 255, b: 255, a: 128 });
  assert.equal(Engine.rgbaToHex(196, 167, 231), '#c4a7e7');
  assert.equal(Engine.rgbaToCss(255, 0, 128, 255), 'rgba(255, 0, 128, 1)');
  assert.equal(Engine.colorDistance(0, 0, 0, 255, 3, 4, 0, 255), 5);
});

test('coordinate transform and zoom helpers', () => {
  assert.equal(Engine.clampZoom(0.01), Engine.MIN_ZOOM);
  assert.equal(Engine.clampZoom(100), Engine.MAX_ZOOM);
  const pt = Engine.screenToCanvas(250, 150, { left: 50, top: 50, width: 400, height: 200 }, 800, 400);
  assert.deepEqual(pt, { x: 400, y: 200 });
  const fit = Engine.computeFitZoom(1920, 1080, 960, 600, 0);
  assert.equal(fit, 0.5);
});

/* --------------------------------------------------------------------------
   PaintFileIO — Magic bytes & .paint.json validation
   -------------------------------------------------------------------------- */

test('detectImageFormat identifies all supported formats and rejects junk', () => {
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpeg');
  assert.equal(FileIO.detectImageFormat(Buffer.from('GIF89a......')), 'gif');
  assert.equal(FileIO.detectImageFormat(Buffer.from('GIF87a......')), 'gif');
  assert.equal(FileIO.detectImageFormat(Buffer.from('RIFF\x00\x00\x00\x00WEBP')), 'webp');
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0x42, 0x4d, 0x36, 0x00])), 'bmp');
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x01, 0x00])), 'ico');
  assert.equal(FileIO.detectImageFormat(Buffer.from('\x00\x00\x00\x1cftypavif\x00\x00\x00\x00')), 'avif');
  assert.equal(FileIO.detectImageFormat(Buffer.from('  <svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'svg');
  assert.equal(FileIO.detectImageFormat(Buffer.from('<?xml version="1.0"?><svg></svg>')), 'svg');

  // Corrupt or renamed non-image files
  assert.equal(FileIO.detectImageFormat(Buffer.from('hello world, not an image')), null);
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0x25, 0x50, 0x44, 0x46])), null); // PDF
  assert.equal(FileIO.detectImageFormat(new Uint8Array([0x50, 0x4b, 0x03, 0x04])), null); // ZIP
  assert.equal(FileIO.detectImageFormat(new Uint8Array([])), null);
});

test('validateProjectJson accepts valid v1 project and rejects invalid ones', () => {
  const validPngDataUrl =
    'data:image/png;base64,' +
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');

  const good = {
    version: 1,
    width: 1280,
    height: 720,
    activeLayerId: 'l1',
    layers: [
      { id: 'l1', name: 'Background', visible: true, opacity: 1, blendMode: 'source-over', locked: false, data: validPngDataUrl },
      { id: 'l2', name: 'Ink', visible: false, opacity: 0.75, blendMode: 'multiply', locked: true, data: validPngDataUrl }
    ]
  };
  assert.equal(FileIO.validateProjectJson(good, 16).ok, true);

  // Unknown version
  assert.equal(FileIO.validateProjectJson(Object.assign({}, good, { version: 2 }), 16).ok, false);

  // Over 4K cap
  assert.equal(FileIO.validateProjectJson(Object.assign({}, good, { width: 4000, height: 3000 }), 16).ok, false);

  // Exceeds layer cap
  assert.equal(FileIO.validateProjectJson(good, 1).ok, false);

  // Invalid blendMode
  const badBlend = JSON.parse(JSON.stringify(good));
  badBlend.layers[0].blendMode = 'bogus-mode';
  assert.equal(FileIO.validateProjectJson(badBlend, 16).ok, false);

  // Fake PNG bytes inside data:image/png;base64,
  const badPng = JSON.parse(JSON.stringify(good));
  badPng.layers[0].data = 'data:image/png;base64,' + Buffer.from('NOTAPNG!').toString('base64');
  assert.equal(FileIO.validateProjectJson(badPng, 16).ok, false);

  // Missing activeLayerId
  assert.equal(FileIO.validateProjectJson(Object.assign({}, good, { activeLayerId: 'missing' }), 16).ok, false);

  // Duplicate layer IDs
  const dupId = JSON.parse(JSON.stringify(good));
  dupId.layers[1].id = 'l1';
  assert.equal(FileIO.validateProjectJson(dupId, 16).ok, false);
});

/* --------------------------------------------------------------------------
   PaintTools — Iterative flood fill, interpolation & shape constraints
   -------------------------------------------------------------------------- */

function makeGrid(w, h, rgba) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return data;
}

function getPx(data, w, x, y) {
  const i = (y * w + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

function setPx(data, w, x, y, rgba) {
  const i = (y * w + x) * 4;
  data[i] = rgba[0];
  data[i + 1] = rgba[1];
  data[i + 2] = rgba[2];
  data[i + 3] = rgba[3];
}

test('floodFillImageData fills bounded interior and respects walls and dirtyRect', () => {
  const w = 8;
  const h = 8;
  const data = makeGrid(w, h, [255, 255, 255, 255]);
  // Draw a closed black border around (2..5, 2..5)
  for (let x = 2; x <= 5; x++) {
    setPx(data, w, x, 2, [0, 0, 0, 255]);
    setPx(data, w, x, 5, [0, 0, 0, 255]);
  }
  for (let y = 2; y <= 5; y++) {
    setPx(data, w, 2, y, [0, 0, 0, 255]);
    setPx(data, w, 5, y, [0, 0, 0, 255]);
  }

  const res = Tools.floodFillImageData(data, w, h, 3, 3, { r: 200, g: 50, b: 100, a: 255 }, 0);
  assert.equal(res.changed, true);
  assert.deepEqual(res.dirtyRect, { x: 3, y: 3, w: 2, h: 2 });
  assert.deepEqual(getPx(data, w, 3, 3), [200, 50, 100, 255]);
  assert.deepEqual(getPx(data, w, 4, 4), [200, 50, 100, 255]);
  assert.deepEqual(getPx(data, w, 2, 2), [0, 0, 0, 255]);
  assert.deepEqual(getPx(data, w, 0, 0), [255, 255, 255, 255]);
});

test('floodFillImageData handles tolerance and same-color no-op', () => {
  const data = makeGrid(4, 1, [100, 100, 100, 255]);
  setPx(data, 4, 1, 0, [110, 100, 100, 255]);
  setPx(data, 4, 2, 0, [150, 100, 100, 255]);

  const noOp = Tools.floodFillImageData(data, 4, 1, 0, 0, { r: 100, g: 100, b: 100, a: 255 }, 0);
  assert.equal(noOp.changed, false);

  const tol = Tools.floodFillImageData(data, 4, 1, 0, 0, { r: 10, g: 20, b: 30, a: 255 }, 15);
  assert.equal(tol.changed, true);
  assert.deepEqual(tol.dirtyRect, { x: 0, y: 0, w: 2, h: 1 });
  assert.deepEqual(getPx(data, 4, 0, 0), [10, 20, 30, 255]);
  assert.deepEqual(getPx(data, 4, 1, 0), [10, 20, 30, 255]);
  assert.deepEqual(getPx(data, 4, 2, 0), [150, 100, 100, 255]);
});

test('interpolatePoints, constrainLine, and constrainRect behave correctly', () => {
  const pts = Tools.interpolatePoints({ x: 0, y: 0, pressure: 0.2 }, { x: 10, y: 0, pressure: 1.0 }, 2);
  assert.equal(pts.length, 5);
  assert.equal(pts[4].x, 10);
  assert.equal(pts[4].pressure, 1.0);

  const line = Tools.constrainLine(0, 0, 100, 10);
  assert.ok(Math.abs(line.y) < 0.001);

  const sq = Tools.constrainRect(10, 10, 50, 20);
  assert.deepEqual(sq, { x: 50, y: 50 });

  const sqNeg = Tools.constrainRect(50, 50, 10, 40);
  assert.deepEqual(sqNeg, { x: 10, y: 10 });
});

/* --------------------------------------------------------------------------
   PaintHistory — Undo/redo and memory-budget eviction
   -------------------------------------------------------------------------- */

test('PaintHistory undo/redo replays pixel & structural commands', () => {
  let state = 'initial';
  const applied = [];
  const hist = new History.PaintHistory(1000, {
    applyPixel: function (layerId, rect, data) {
      applied.push({ layerId, rect, data });
    }
  });

  hist.push({ type: 'pixel', label: 'stroke', layerId: 'l1', rect: { x: 0, y: 0, w: 2, h: 2 }, before: 'B', after: 'A', bytes: 32 });
  hist.push({
    type: 'structural',
    label: 'rename',
    undo: function () { state = 'initial'; },
    redo: function () { state = 'renamed'; },
    bytes: 0
  });
  state = 'renamed';

  assert.equal(hist.canUndo(), true);
  hist.undo();
  assert.equal(state, 'initial');
  hist.undo();
  assert.deepEqual(applied[0], { layerId: 'l1', rect: { x: 0, y: 0, w: 2, h: 2 }, data: 'B' });

  hist.redo();
  assert.deepEqual(applied[1], { layerId: 'l1', rect: { x: 0, y: 0, w: 2, h: 2 }, data: 'A' });
  hist.redo();
  assert.equal(state, 'renamed');
  assert.equal(hist.canRedo(), false);
});

test('PaintHistory evicts oldest entries when total memory exceeds budget', () => {
  const hist = new History.PaintHistory(100);
  hist.setLayerMemoryBytes(20);
  hist.push({ type: 'structural', label: 'e1', undo() {}, redo() {}, bytes: 30 });
  hist.push({ type: 'structural', label: 'e2', undo() {}, redo() {}, bytes: 30 });
  hist.push({ type: 'structural', label: 'e3', undo() {}, redo() {}, bytes: 30 });
  // Total = 20 + 90 = 110 > 100 -> oldest (e1) evicted
  const stats = hist.getStats();
  assert.equal(stats.undoCount, 2);
  assert.equal(stats.stackBytes, 60);
  assert.equal(stats.totalBytes, 80);
  assert.equal(hist.undoStack[0].label, 'e2');
});

test('floodFillImageData blends semi-transparent fills over opaque pixels instead of reducing alpha', () => {
  const data = new Uint8ClampedArray(2 * 2 * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  const res = Tools.floodFillImageData(data, 2, 2, 0, 0, { r: 0, g: 0, b: 255, a: 128 }, 0);
  assert.equal(res.changed, true);
  assert.equal(data[3], 255); // remains fully opaque
  assert.ok(data[0] > 100 && data[0] < 160); // blended white + blue
  assert.equal(data[2], 255);
});
