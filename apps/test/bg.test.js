'use strict';

const assert = require('assert');
const Bg = require('../bg.js');

// 1. isChristmasDate: true on Dec 25 across times and years
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 11, 25, 0, 0, 0)), true, 'Dec 25 00:00:00 should be true');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 11, 25, 12, 30, 0)), true, 'Dec 25 midday should be true');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 11, 25, 23, 59, 59)), true, 'Dec 25 23:59:59 should be true');
assert.strictEqual(Bg.isChristmasDate(new Date(2025, 11, 25, 8, 0, 0)), true, 'Dec 25 2025 should be true');
assert.strictEqual(Bg.isChristmasDate(new Date(2030, 11, 25, 19, 45, 0)), true, 'Dec 25 2030 should be true');

// 2. isChristmasDate: false for other dates and invalid inputs
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 11, 24, 23, 59, 59)), false, 'Dec 24 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 11, 26, 0, 0, 0)), false, 'Dec 26 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 10, 25, 12, 0, 0)), false, 'Nov 25 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 0, 25, 12, 0, 0)), false, 'Jan 25 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(2026, 6, 4, 12, 0, 0)), false, 'Jul 4 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(2028, 1, 29, 12, 0, 0)), false, 'Feb 29 should be false');
assert.strictEqual(Bg.isChristmasDate(new Date(NaN)), false, 'Invalid Date should be false');
assert.strictEqual(Bg.isChristmasDate(null), false, 'null should be false');
assert.strictEqual(Bg.isChristmasDate('2026-12-25'), false, 'string should be false');

// 3. msUntilNextMidnight returns positive ms until next local 00:00:00.500
const lateNight = new Date(2026, 11, 25, 23, 59, 0, 0);
const msToMid = Bg.msUntilNextMidnight(lateNight);
assert.strictEqual(msToMid, 60 * 1000 + 500, 'Expected 60.5s until next midnight');
assert.ok(Bg.msUntilNextMidnight(new Date(2026, 11, 25, 0, 0, 0, 0)) > 23 * 3600 * 1000);

// 4. createFlake & stepFlakes advance downward and wrap around viewport bottom
const fixedRng = () => 0.5;
const flake = Bg.createFlake(1000, 800, true, fixedRng);
assert.strictEqual(flake.x, 500);
assert.strictEqual(flake.y, 400);
assert.ok(flake.r > 0);
assert.ok(flake.speedY > 0);
assert.ok(flake.opacity > 0 && flake.opacity <= 1);

const startY = flake.y;
Bg.stepFlakes([flake], 1000, 800, 0.05, 1.0, fixedRng);
assert.ok(flake.y > startY, 'Flake should move downward');

flake.y = 805;
Bg.stepFlakes([flake], 1000, 800, 0.05, 1.0, fixedRng);
assert.ok(flake.y < 0, 'Flake past bottom should wrap back above top');

// Helpers for mock DOM/storage environment
function makeMockClassList() {
  const set = new Set();
  return {
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); }
  };
}

function makeMockStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeMockElement(tag, ns) {
  const el = {
    tagName: tag,
    namespaceURI: ns || null,
    id: '',
    className: '',
    src: '',
    value: '',
    textContent: '',
    disabled: false,
    hidden: false,
    attrs: Object.create(null),
    style: {},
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
  const storage = makeMockStorage();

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
    localStorage: storage,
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

  return { win, doc, body, listeners, rafs, storage };
}

// 5. createController auto-mounts Christmas on 12/25 and unmounts on 12/26 when no preference saved
const env = makeMockEnv();
const ctrl = Bg.createController({ window: env.win, document: env.doc, storage: env.storage });

assert.strictEqual(ctrl.sync(new Date(2026, 11, 24, 23, 0, 0)), false);
assert.strictEqual(ctrl.isMounted(), false);
assert.strictEqual(ctrl.getActiveId(new Date(2026, 11, 24, 23, 0, 0)), 'default');
assert.strictEqual(env.doc.getElementById(Bg.BG_ID), null);
assert.strictEqual(env.body.classList.contains(Bg.BODY_CLASS), false);
assert.strictEqual(env.rafs.size, 0, 'No rAF should run on Dec 24');

assert.strictEqual(ctrl.sync(new Date(2026, 11, 25, 0, 0, 1)), true);
assert.strictEqual(ctrl.isMounted(), true);
assert.strictEqual(ctrl.getMountedMode(), 'christmas');
assert.strictEqual(ctrl.getActiveId(new Date(2026, 11, 25, 0, 0, 1)), 'christmas');
const bgEl = env.doc.getElementById(Bg.BG_ID);
assert.ok(bgEl, 'Background container must be mounted on Dec 25');
assert.strictEqual(bgEl.getAttribute('aria-hidden'), 'true');
assert.strictEqual(bgEl.className, 'rc-bg is-christmas-bg');
assert.strictEqual(env.body.firstChild, bgEl, 'Background should be prepended to body');
assert.strictEqual(env.body.classList.contains(Bg.BODY_CLASS), true);
const sceneCanvas = bgEl.children.find((c) => c.tagName === 'canvas' && c.className === 'rc-bg-scene');
const snowCanvas = bgEl.children.find((c) => c.tagName === 'canvas' && c.className === 'rc-bg-snow');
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
Bg.renderPixelScene(sceneMockCtx, 256, 144);
assert.strictEqual(sceneMockCtx.imageSmoothingEnabled, false, 'renderPixelScene should disable image smoothing');
assert.ok(rectCount > 500, 'renderPixelScene should draw sky, moon, hills, pines, and snowman pixels');

// Idempotent re-sync on Dec 25
assert.strictEqual(ctrl.sync(new Date(2026, 11, 25, 18, 0, 0)), true);
assert.strictEqual(env.body.children.filter((c) => c.id === Bg.BG_ID).length, 1);

// Dec 26 -> SHOULD cleanly unmount and remove listeners / rAF
assert.strictEqual(ctrl.sync(new Date(2026, 11, 26, 0, 0, 1)), false);
assert.strictEqual(ctrl.isMounted(), false);
assert.strictEqual(ctrl.getMountedMode(), 'none');
assert.strictEqual(env.doc.getElementById(Bg.BG_ID), null);
assert.strictEqual(env.body.classList.contains(Bg.BODY_CLASS), false);
assert.strictEqual(env.rafs.size, 0, 'rAF should be cancelled on Dec 26');
assert.strictEqual((env.listeners.win.resize || []).length, 0, 'resize listener should be removed');
assert.strictEqual((env.listeners.doc.visibilitychange || []).length, 0, 'visibilitychange listener should be removed');

// 6. Distant Santa, sleigh & reindeer arching flight helpers
assert.ok(Bg.nextSantaDelay(() => 0, true) >= 4 && Bg.nextSantaDelay(() => 1, true) <= 12);
assert.ok(Bg.nextSantaDelay(() => 0, false) >= 14 && Bg.nextSantaDelay(() => 1, false) <= 38);

for (const dirRng of [0.1, 0.9]) {
  const flight = Bg.createSantaFlight(256, 144, () => dirRng);
  const expectedDir = dirRng < 0.5 ? 1 : -1;
  assert.strictEqual(flight.dir, expectedDir);
  if (expectedDir > 0) {
    assert.ok(flight.startX < 0 && flight.endX > 256, 'Left-to-right should start left and end right');
  } else {
    assert.ok(flight.startX > 256 && flight.endX < 0, 'Right-to-left should start right and end left');
  }
  const baseY = flight.baseY;
  assert.strictEqual(Bg.stepSantaFlight(flight, flight.duration * 0.5), true);
  assert.ok(Math.abs(flight.y - (baseY - flight.archHeight)) < 0.01, 'Flight should arch upward to peak at midpoint');
  let santaRects = 0;
  const santaCtx = {
    globalAlpha: 1,
    fillStyle: '',
    fillRect() { santaRects++; }
  };
  Bg.drawPixelSanta(santaCtx, flight, 0.5);
  assert.ok(santaRects > 20, 'drawPixelSanta should render sleigh, Santa, reindeer, and stardust');
  assert.strictEqual(Bg.stepSantaFlight(flight, flight.duration * 0.49), true);
  assert.ok(flight.y > baseY - flight.archHeight * 0.2, 'Flight should descend back toward baseY');
  assert.strictEqual(Bg.stepSantaFlight(flight, flight.duration * 0.05), false);
}

// 7. Explicit selection overrides auto-date behavior & persists to storage
const env2 = makeMockEnv();
const ctrl2 = Bg.createController({
  window: env2.win,
  document: env2.doc,
  storage: env2.storage,
  now: () => new Date(2026, 6, 4, 12, 0, 0) // Jul 4
});
assert.strictEqual(ctrl2.getActiveId(), 'default');
assert.strictEqual(ctrl2.setBackground('unknown-id'), false, 'Unknown background ID should be rejected');
assert.strictEqual(ctrl2.setBackground('christmas'), true, 'Explicit christmas should work on Jul 4');
assert.strictEqual(ctrl2.getMountedMode(), 'christmas');
assert.strictEqual(env2.storage.getItem(Bg.SELECTED_STORAGE_KEY), 'christmas');
assert.strictEqual(ctrl2.getActiveId(new Date(2026, 6, 4)), 'christmas');

// Reloading controller honors persisted selection
const ctrl2Reload = Bg.createController({
  window: env2.win,
  document: env2.doc,
  storage: env2.storage,
  now: () => new Date(2026, 6, 4, 12, 0, 0)
});
assert.strictEqual(ctrl2Reload.getActiveId(), 'christmas');

// Explicit default overrides Dec 25 auto Christmas
assert.strictEqual(ctrl2.setBackground('default'), true);
assert.strictEqual(ctrl2.isMounted(), false);
assert.strictEqual(ctrl2.getActiveId(new Date(2026, 11, 25, 12, 0, 0)), 'default');

// 8. Custom image backgrounds: add, validate, mount, persist, remove, and protect built-ins
const sampleImgUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
assert.strictEqual(ctrl2.addCustomBackground({ name: 'Bad', dataUrl: 'https://example.com/x.png' }), null, 'Non-data URL must be rejected');
assert.strictEqual(ctrl2.addCustomBackground({ name: 'Bad2', dataUrl: 'data:text/html,<script>' }), null, 'Non-image data URL must be rejected');
assert.strictEqual(ctrl2.addCustomBackground(null), null);

const added = ctrl2.addCustomBackground({ name: 'My Wallpaper', dataUrl: sampleImgUrl });
assert.ok(added && added.id.startsWith('custom-'));
assert.strictEqual(added.name, 'My Wallpaper');
assert.strictEqual(added.type, 'image');
assert.strictEqual(added.removable, true);
assert.strictEqual(ctrl2.getBackgrounds().length, 3);

// Switch from christmas -> image -> default cleanly
assert.strictEqual(ctrl2.setBackground('christmas'), true);
assert.strictEqual(ctrl2.getMountedMode(), 'christmas');
assert.strictEqual(ctrl2.setBackground(added.id), true);
assert.strictEqual(ctrl2.getMountedMode(), 'image');
assert.strictEqual(env2.rafs.size, 0, 'Christmas rAF must stop when switching to image background');
assert.strictEqual((env2.listeners.win.resize || []).length, 0, 'resize listener must be removed when switching to image');
const imgContainer = env2.doc.getElementById(Bg.BG_ID);
assert.ok(imgContainer);
assert.strictEqual(imgContainer.className, 'rc-bg is-image-bg');
const bgImgEl = imgContainer.children.find((c) => c.tagName === 'img' && c.className === 'rc-bg-image');
assert.ok(bgImgEl, 'Expected .rc-bg-image element');
assert.strictEqual(bgImgEl.src, sampleImgUrl);

// Cannot remove built-in backgrounds
assert.strictEqual(ctrl2.removeCustomBackground('default'), false);
assert.strictEqual(ctrl2.removeCustomBackground('christmas'), false);
assert.strictEqual(ctrl2.getBackgrounds().length, 3);

// Removing active custom background falls back to default and unmounts
assert.strictEqual(ctrl2.removeCustomBackground(added.id), true);
assert.strictEqual(ctrl2.getBackgrounds().length, 2);
assert.strictEqual(ctrl2.getActiveId(), 'default');
assert.strictEqual(ctrl2.isMounted(), false);
assert.strictEqual(env2.doc.getElementById(Bg.BG_ID), null);

// 9. renderPreview produces expected element for default, christmas, and custom image
const previewEl = env2.doc.createElement('div');
assert.strictEqual(ctrl2.renderPreview(previewEl, 'default'), true);
assert.strictEqual(previewEl.children.length, 1);
assert.strictEqual(previewEl.children[0].className, 'bg-preview-default');

assert.strictEqual(ctrl2.renderPreview(previewEl, 'christmas'), true);
assert.strictEqual(previewEl.children.length, 1);
assert.strictEqual(previewEl.children[0].tagName, 'canvas');
assert.strictEqual(previewEl.children[0].className, 'bg-preview-canvas');

const added2 = ctrl2.addCustomBackground({ name: 'Preview Test', dataUrl: sampleImgUrl });
assert.strictEqual(ctrl2.renderPreview(previewEl, added2.id), true);
assert.strictEqual(previewEl.children.length, 1);
assert.strictEqual(previewEl.children[0].tagName, 'img');
assert.strictEqual(previewEl.children[0].className, 'bg-preview-img');
assert.strictEqual(previewEl.children[0].src, sampleImgUrl);

// 10. Modal dropdown width dynamically adjusts to the selected background's text
const modalEnv = makeMockEnv();
const modalListeners = {};
function makeEventElement(tag, id) {
  const el = makeMockElement(tag);
  el.id = id;
  el.addEventListener = (ev, fn) => {
    modalListeners[id] = modalListeners[id] || {};
    modalListeners[id][ev] = (modalListeners[id][ev] || []).concat(fn);
  };
  el.focus = () => {};
  return el;
}
const modalEls = {
  'bg-panel': makeEventElement('div', 'bg-panel'),
  'close-bg-btn': makeEventElement('button', 'close-bg-btn'),
  'bg-select': makeEventElement('select', 'bg-select'),
  'bg-add-btn': makeEventElement('button', 'bg-add-btn'),
  'bg-file-input': makeEventElement('input', 'bg-file-input'),
  'bg-remove-btn': makeEventElement('button', 'bg-remove-btn'),
  'bg-apply-btn': makeEventElement('button', 'bg-apply-btn'),
  'bg-preview': makeEventElement('div', 'bg-preview'),
  'bg-status': makeEventElement('p', 'bg-status')
};
modalEnv.doc.getElementById = (id) => modalEls[id] || modalEnv.body.children.find((c) => c.id === id) || null;
const modalCtrl = Bg.createController({
  window: modalEnv.win,
  document: modalEnv.doc,
  storage: modalEnv.storage,
  now: () => new Date(2026, 6, 4, 12, 0, 0)
});
assert.strictEqual(modalCtrl.bindModal(), true);
assert.strictEqual(modalCtrl.openModal(), true);
const defaultWidth = modalEls['bg-select'].style.width;
const defaultCh = parseInt(defaultWidth.match(/calc\((\d+)ch/)[1], 10);
assert.strictEqual(defaultWidth, 'calc(7ch + 40px)');

modalEls['bg-select'].value = 'christmas';
modalListeners['bg-select'].change.forEach((fn) => fn());
const xmasWidth = modalEls['bg-select'].style.width;
const xmasCh = parseInt(xmasWidth.match(/calc\((\d+)ch/)[1], 10);
assert.strictEqual(xmasWidth, 'calc(14ch + 40px)');
assert.ok(xmasCh > defaultCh, 'Dropdown width should grow for "Christmas Snow" vs "Default"');

console.log('bg.test.js: all assertions passed');
