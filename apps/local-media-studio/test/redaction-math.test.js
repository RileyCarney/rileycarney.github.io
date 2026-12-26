'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CanvasFB = require('../canvas-fallback.js');
const WebGpu = require('../webgpu-filters.js');
const Opfs = require('../opfs-scratch.js');

const APP_DIR = path.resolve(__dirname, '..');

test('normalizeBox defaults to solid black and clamps out-of-bounds coordinates', () => {
  assert.equal(CanvasFB.DEFAULT_REDACTION_MODE, 'solid');
  const box = CanvasFB.normalizeBox({ x: 0.7, y: -0.2, w: 0.6, h: 1.5, startSec: 3, endSec: 1 });
  assert.equal(box.x, 0.7);
  assert.equal(box.y, 0);
  assert.ok(Math.abs(box.w - 0.3) < 1e-6);
  assert.equal(box.h, 1);
  assert.equal(box.mode, 'solid');
  assert.equal(box.startSec, 3);
  assert.equal(box.endSec, 3);
});

test('isBoxActiveAt enforces strict half-open [startSec, endSec) interval', () => {
  const box = CanvasFB.normalizeBox({ x: 0.1, y: 0.1, w: 0.2, h: 0.2, startSec: 1.5, endSec: 4.0 });
  assert.equal(CanvasFB.isBoxActiveAt(box, 1.499), false);
  assert.equal(CanvasFB.isBoxActiveAt(box, 1.5), true);
  assert.equal(CanvasFB.isBoxActiveAt(box, 3.999), true);
  assert.equal(CanvasFB.isBoxActiveAt(box, 4.0), false);
});

test('boxToPixelRect maps normalized boxes accurately across crop & resize and excludes off-crop boxes', () => {
  const srcW = 1920;
  const srcH = 1080;
  const cropRect = CanvasFB.computeCropRect(srcW, srcH, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  assert.deepEqual(cropRect, { x: 480, y: 270, w: 960, h: 540 });

  // Inside crop
  const inside = CanvasFB.boxToPixelRect({ x: 0.5, y: 0.5, w: 0.25, h: 0.25, mode: 'solid' }, cropRect, 640, 360, srcW, srcH);
  assert.ok(inside);
  assert.equal(inside.x, 320);
  assert.equal(inside.y, 180);
  assert.equal(inside.w, 320);
  assert.equal(inside.h, 180);

  // Completely outside crop
  const outside = CanvasFB.boxToPixelRect({ x: 0.0, y: 0.0, w: 0.1, h: 0.1 }, cropRect, 640, 360, srcW, srcH);
  assert.equal(outside, null);
});

test('computeOutputDimensions always returns even dimensions for YUV420 encoders', () => {
  const out = CanvasFB.computeOutputDimensions(1281, 721, { maxWidth: 641, maxHeight: 361 });
  assert.equal(out.width % 2, 0);
  assert.equal(out.height % 2, 0);
  assert.ok(out.width <= 641 && out.height <= 361);
});

test('createFrameTracker catches unclosed mock VideoFrame objects', () => {
  const tracker = CanvasFB.createFrameTracker();
  const makeMock = () => {
    let closed = false;
    return {
      get closed() { return closed; },
      close() { closed = true; }
    };
  };

  const f1 = tracker.track(makeMock());
  const f2 = tracker.track(makeMock());
  assert.equal(tracker.openCount, 2);
  tracker.close(f1);
  assert.equal(f1.closed, true);
  assert.equal(tracker.openCount, 1);
  assert.throws(() => tracker.assertClean(), /Frame leak detected/);

  tracker.close(f2);
  assert.equal(f2.closed, true);
  assert.equal(tracker.assertClean(), true);
});

test('WebGPU uniform packer encodes active boxes & device.lost notifies recovery callback', () => {
  // Confirm WGSL struct Params header has 4 vec4f fields (64 bytes / 16 floats) before boxes
  const paramsMatch = WebGpu.REDACTION_WGSL.match(/struct\s+Params\s*\{([\s\S]*?)\};/);
  assert.ok(paramsMatch, 'expected struct Params in REDACTION_WGSL');
  const beforeBoxes = paramsMatch[1].split('boxes')[0];
  const vec4Count = (beforeBoxes.match(/:\s*vec4f\b/g) || []).length;
  assert.equal(vec4Count, 4, 'struct Params must align boxes[] to float 16 (byte 64) with 4 vec4f header fields');

  const packed = WebGpu.buildUniformData(1280, 720, 640, 360, {
    timeSec: 2.0,
    brightness: 1.1,
    contrast: 0.9,
    redactions: [
      { x: 0.1, y: 0.2, w: 0.3, h: 0.4, startSec: 1, endSec: 3, mode: 'pixelate', strength: 22 },
      { x: 0.5, y: 0.5, w: 0.1, h: 0.1, startSec: 5, endSec: 6, mode: 'blur' }
    ]
  });
  assert.equal(packed.activeCount, 1);
  assert.equal(packed.data[10], 1); // adjust.z = boxCount
  // Box 0 rect at floats 16..19
  assert.ok(Math.abs(packed.data[16] - 0.1) < 1e-6);
  assert.ok(Math.abs(packed.data[17] - 0.2) < 1e-6);
  assert.ok(Math.abs(packed.data[18] - 0.3) < 1e-6);
  assert.ok(Math.abs(packed.data[19] - 0.4) < 1e-6);
  // Box 0 meta at floats 20..23
  assert.equal(packed.data[20], 1); // mode 1 = pixelate (non-zero catches alignment shifts)
  assert.equal(packed.data[21], 22); // strength
  assert.equal(packed.data[22], 1); // active flag

  const backend = WebGpu.createWebGpuFilterBackend({});
  let lostEvent = null;
  backend.onDeviceLost((info) => { lostEvent = info; });
  backend._simulateDeviceLost({ reason: 'driver-reset' });
  assert.equal(backend.isLost(), true);
  assert.deepEqual(lostEvent, { reason: 'driver-reset' });
});

test('OPFS scratch falls back to bounded memory and purges cleanly', async () => {
  const session = Opfs.createScratchSession({ maxMemoryBytes: 1024, forceMemory: true });
  const initInfo = await session.init();
  assert.equal(initInfo.mode, 'memory');
  await session.writeChunk(new Uint8Array(600));
  await assert.rejects(() => session.writeChunk(new Uint8Array(600)), RangeError);
  const res = await session.finalize('video/webm');
  assert.equal(res.totalBytes, 600);
  assert.equal(session.bytesWritten, 0);
});

test('static audit: export-worker enforces try/finally .close() and zero persistent storage calls across app', () => {
  const workerSrc = fs.readFileSync(path.join(APP_DIR, 'export-worker.js'), 'utf8');
  assert.match(workerSrc, /finally\s*\{[\s\S]*tracker\.close\(/, 'export-worker must close frames in finally blocks');
  assert.match(workerSrc, /encodeQueueSize\s*>\s*MAX_ENCODE_QUEUE/, 'export-worker must enforce backpressure');
  assert.match(workerSrc, /assertClean\(\)/, 'export-worker must verify zero leaked frames');

  const jsFiles = fs.readdirSync(APP_DIR).filter((f) => f.endsWith('.js'));
  for (const file of jsFiles) {
    const src = fs.readFileSync(path.join(APP_DIR, file), 'utf8');
    // Strip JS comments to inspect executable code accurately
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.equal(/\blocalStorage\b/.test(code), false, `${file} must not reference localStorage`);
    assert.equal(/\bsessionStorage\b/.test(code), false, `${file} must not reference sessionStorage`);
    assert.equal(/\bindexedDB\b/.test(code), false, `${file} must not reference indexedDB`);
    assert.equal(/\binnerHTML\b/.test(code), false, `${file} must not use innerHTML`);
    assert.equal(/\bouterHTML\b/.test(code), false, `${file} must not use outerHTML`);
    assert.equal(/\bdocument\.write\b/.test(code), false, `${file} must not use document.write`);
  }
});
