'use strict';

const assert = require('assert');
const XmasBg = require('../christmas-bg.js');

// 1. isChristmasDate: true on Dec 25 across times and years
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 11, 25, 0, 0, 0)), true, 'Dec 25 00:00:00 should be true');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 11, 25, 12, 30, 0)), true, 'Dec 25 midday should be true');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 11, 25, 23, 59, 59)), true, 'Dec 25 23:59:59 should be true');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2025, 11, 25, 8, 0, 0)), true, 'Dec 25 2025 should be true');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2030, 11, 25, 19, 45, 0)), true, 'Dec 25 2030 should be true');

// 2. isChristmasDate: false for other dates and invalid inputs
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 11, 24, 23, 59, 59)), false, 'Dec 24 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 11, 26, 0, 0, 0)), false, 'Dec 26 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 10, 25, 12, 0, 0)), false, 'Nov 25 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 0, 25, 12, 0, 0)), false, 'Jan 25 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2026, 6, 4, 12, 0, 0)), false, 'Jul 4 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(2028, 1, 29, 12, 0, 0)), false, 'Feb 29 should be false');
assert.strictEqual(XmasBg.isChristmasDate(new Date(NaN)), false, 'Invalid Date should be false');
assert.strictEqual(XmasBg.isChristmasDate(null), false, 'null should be false');
assert.strictEqual(XmasBg.isChristmasDate('2026-12-25'), false, 'string should be false');

// 3. msUntilNextMidnight returns positive ms until next local 00:00:00.500
const lateNight = new Date(2026, 11, 25, 23, 59, 0, 0);
const msToMid = XmasBg.msUntilNextMidnight(lateNight);
assert.strictEqual(msToMid, 60 * 1000 + 500, 'Expected 60.5s until next midnight');
assert.ok(XmasBg.msUntilNextMidnight(new Date(2026, 11, 25, 0, 0, 0, 0)) > 23 * 3600 * 1000);

// 4. createFlake & stepFlakes advance downward and wrap around viewport bottom
const fixedRng = () => 0.5;
const flake = XmasBg.createFlake(1000, 800, true, fixedRng);
assert.strictEqual(flake.x, 500);
assert.strictEqual(flake.y, 400);
assert.ok(flake.r > 0);
assert.ok(flake.speedY > 0);
assert.ok(flake.opacity > 0 && flake.opacity <= 1);

const startY = flake.y;
XmasBg.stepFlakes([flake], 1000, 800, 0.05, 1.0, fixedRng);
assert.ok(flake.y > startY, 'Flake should move downward');

flake.y = 805;
XmasBg.stepFlakes([flake], 1000, 800, 0.05, 1.0, fixedRng);
assert.ok(flake.y < 0, 'Flake past bottom should wrap back above top');

// 5. createController mounts only on 12/25 and cleanly unmounts on 12/26
function makeMockClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); }
  };
}

function makeMockElement(tag, ns) {
  const el = {
    tagName: tag,
    namespaceURI: ns || null,
    id: '',
    className: '',
    attrs: Object.create(null),
    children: [],
    parentNode: null,
    classList: makeMockClassList(),
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      child.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx === -1) this.children.push(child);
      else this.children.splice(idx, 0, child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    get firstChild() { return this.children[0] || null; },
    getContext() {
      return {
        imageSmoothingEnabled: true,
        fillStyle: '#fff',
        globalAlpha: 1,
        clearRect() {},
        fillRect() {}
      };
    }
  };
  return el;
}

function makeMockEnv() {
  const listeners = { win: {}, doc: {} };
  const rafs = new Map();
  let nextRaf = 1;
  const body = makeMockElement('body');
  const existing = makeMockElement('main');
  body.appendChild(existing);

  const doc = {
    body: body,
    hidden: false,
    createElement: (tag) => makeMockElement(tag, null),
    createElementNS: (ns, tag) => makeMockElement(tag, ns),
    getElementById: (id) => body.children.find((c) => c.id === id) || null,
    addEventListener: (ev, fn) => { listeners.doc[ev] = (listeners.doc[ev] || []).concat(fn); },
    removeEventListener: (ev, fn) => {
      listeners.doc[ev] = (listeners.doc[ev] || []).filter((f) => f !== fn);
    }
  };

  const win = {
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => {
      const id = nextRaf++;
      rafs.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => { rafs.delete(id); },
    addEventListener: (ev, fn) => { listeners.win[ev] = (listeners.win[ev] || []).concat(fn); },
    removeEventListener: (ev, fn) => {
      listeners.win[ev] = (listeners.win[ev] || []).filter((f) => f !== fn);
    }
  };

  return { win, doc, body, listeners, rafs };
}

const env = makeMockEnv();
const ctrl = XmasBg.createController({ window: env.win, document: env.doc });

// Dec 24 -> should NOT mount or start RAF
assert.strictEqual(ctrl.sync(new Date(2026, 11, 24, 23, 0, 0)), false);
assert.strictEqual(ctrl.isMounted(), false);
assert.strictEqual(env.doc.getElementById(XmasBg.BG_ID), null);
assert.strictEqual(env.body.classList.contains(XmasBg.BODY_CLASS), false);
assert.strictEqual(env.rafs.size, 0, 'No rAF should run on Dec 24');

// Dec 25 -> SHOULD mount pixel scene canvas (with snowman) + pixel snow canvas and start RAF
assert.strictEqual(ctrl.sync(new Date(2026, 11, 25, 0, 0, 1)), true);
assert.strictEqual(ctrl.isMounted(), true);
const bgEl = env.doc.getElementById(XmasBg.BG_ID);
assert.ok(bgEl, 'Background container must be mounted on Dec 25');
assert.strictEqual(bgEl.getAttribute('aria-hidden'), 'true');
assert.strictEqual(env.body.firstChild, bgEl, 'Background should be prepended to body');
assert.strictEqual(env.body.classList.contains(XmasBg.BODY_CLASS), true);
const sceneCanvas = bgEl.children.find((c) => c.tagName === 'canvas' && c.className === 'rc-christmas-scene');
const snowCanvas = bgEl.children.find((c) => c.tagName === 'canvas' && c.className === 'rc-christmas-snow');
assert.ok(sceneCanvas, 'Expected pixel scene canvas');
assert.ok(snowCanvas, 'Expected pixel snow canvas');
assert.ok(sceneCanvas.width >= 160 && sceneCanvas.width < env.win.innerWidth, 'Scene canvas should be low-res pixelated');
assert.strictEqual(sceneCanvas.width, snowCanvas.width, 'Scene and snow pixel grids should match');
assert.strictEqual(sceneCanvas.height, snowCanvas.height, 'Scene and snow pixel grids should match');
assert.strictEqual(env.rafs.size, 1, 'rAF loop should be scheduled on Dec 25');

// Verify renderPixelScene draws pixel rects and disables smoothing
let rectCount = 0;
const sceneMockCtx = {
  imageSmoothingEnabled: true,
  fillStyle: '',
  fillRect() { rectCount++; }
};
XmasBg.renderPixelScene(sceneMockCtx, 256, 144);
assert.strictEqual(sceneMockCtx.imageSmoothingEnabled, false, 'renderPixelScene should disable image smoothing');
assert.ok(rectCount > 500, 'renderPixelScene should draw sky, moon, hills, pines, and snowman pixels');

// Idempotent re-sync on Dec 25
assert.strictEqual(ctrl.sync(new Date(2026, 11, 25, 18, 0, 0)), true);
assert.strictEqual(env.body.children.filter((c) => c.id === XmasBg.BG_ID).length, 1);

// Dec 26 -> SHOULD cleanly unmount and remove listeners / rAF
assert.strictEqual(ctrl.sync(new Date(2026, 11, 26, 0, 0, 1)), false);
assert.strictEqual(ctrl.isMounted(), false);
assert.strictEqual(env.doc.getElementById(XmasBg.BG_ID), null);
assert.strictEqual(env.body.classList.contains(XmasBg.BODY_CLASS), false);
assert.strictEqual(env.rafs.size, 0, 'rAF should be cancelled on Dec 26');
assert.strictEqual((env.listeners.win.resize || []).length, 0, 'resize listener should be removed');
assert.strictEqual((env.listeners.doc.visibilitychange || []).length, 0, 'visibilitychange listener should be removed');

// 6. Distant Santa, sleigh & reindeer arching flight helpers
assert.ok(XmasBg.nextSantaDelay(() => 0, true) >= 4 && XmasBg.nextSantaDelay(() => 1, true) <= 12);
assert.ok(XmasBg.nextSantaDelay(() => 0, false) >= 14 && XmasBg.nextSantaDelay(() => 1, false) <= 38);

for (const dirRng of [0.1, 0.9]) {
  const flight = XmasBg.createSantaFlight(256, 144, () => dirRng);
  const expectedDir = dirRng < 0.5 ? 1 : -1;
  assert.strictEqual(flight.dir, expectedDir);
  if (expectedDir > 0) {
    assert.ok(flight.startX < 0 && flight.endX > 256, 'Left-to-right should start left and end right');
  } else {
    assert.ok(flight.startX > 256 && flight.endX < 0, 'Right-to-left should start right and end left');
  }
  const baseY = flight.baseY;
  // Advance to midpoint (p = 0.5)
  assert.strictEqual(XmasBg.stepSantaFlight(flight, flight.duration * 0.5), true);
  assert.ok(Math.abs(flight.y - (baseY - flight.archHeight)) < 0.01, 'Flight should arch upward to peak at midpoint');
  // Draw Santa in both directions
  let santaRects = 0;
  const santaCtx = {
    globalAlpha: 1,
    fillStyle: '',
    fillRect() { santaRects++; }
  };
  XmasBg.drawPixelSanta(santaCtx, flight, 0.5);
  assert.ok(santaRects > 20, 'drawPixelSanta should render sleigh, Santa, reindeer, and stardust');
  // Near end returns toward baseY
  assert.strictEqual(XmasBg.stepSantaFlight(flight, flight.duration * 0.49), true);
  assert.ok(flight.y > baseY - flight.archHeight * 0.2, 'Flight should descend back toward baseY');
  // Past duration completes flight
  assert.strictEqual(XmasBg.stepSantaFlight(flight, flight.duration * 0.05), false);
}

console.log('christmas-bg.test.js: all assertions passed');
