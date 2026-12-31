'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  installTooltips,
  computeTooltipPosition,
  TOOLTIP_CSS
} = require('../system/tooltips.js');

const REPO_ROOT = path.resolve(__dirname, '../..');
const TOOLTIPS_JS = path.join(REPO_ROOT, 'apps', 'system', 'tooltips.js');
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.Archive']);

function collectHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      collectHtmlFiles(path.join(dir, entry.name), out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function createMockClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(name) { set.add(name); },
    remove(name) { set.delete(name); },
    contains(name) { return set.has(name); }
  };
}

function createMockElement(tagName, attrs = {}, parentElement = null) {
  const attrMap = new Map(Object.entries(attrs));
  const children = [];
  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    parentElement,
    isConnected: true,
    hidden: false,
    textContent: '',
    offsetWidth: 120,
    offsetHeight: 28,
    style: {},
    className: '',
    classList: createMockClassList(),
    _rect: { left: 100, top: 100, right: 140, bottom: 130, width: 40, height: 30 },
    getAttribute(name) { return attrMap.has(name) ? attrMap.get(name) : null; },
    setAttribute(name, val) {
      attrMap.set(name, String(val));
      if (name === 'hidden') this.hidden = true;
    },
    removeAttribute(name) {
      attrMap.delete(name);
      if (name === 'hidden') this.hidden = false;
    },
    hasAttribute(name) { return attrMap.has(name); },
    getBoundingClientRect() { return this._rect; },
    appendChild(child) {
      child.parentElement = this;
      children.push(child);
      return child;
    },
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    _children: children
  };
  if (parentElement) parentElement._children.push(el);
  return el;
}

function createMockEnv({ supportsAdoptedStyleSheets = true } = {}) {
  const listeners = { win: new Map(), doc: new Map() };
  const timers = [];
  let nextTimerId = 1;
  let now = 1000;

  function addListener(bucket, type, fn, capture) {
    if (!bucket.has(type)) bucket.set(type, []);
    bucket.get(type).push({ fn, capture: !!capture });
  }

  function dispatch(bucket, type, event = {}) {
    const list = bucket.get(type) || [];
    for (const entry of list) entry.fn(event);
  }

  const head = createMockElement('head');
  const body = createMockElement('body');
  const htmlEl = createMockElement('html');
  const createdById = new Map();

  class MockCSSStyleSheet {
    constructor() { this.cssText = ''; }
    replaceSync(text) { this.cssText = String(text); }
  }

  const doc = {
    head,
    body,
    documentElement: htmlEl,
    createElement(tag) {
      const el = createMockElement(tag);
      Object.defineProperty(el, 'id', {
        get() { return el.getAttribute('id') || ''; },
        set(v) {
          el.setAttribute('id', v);
          createdById.set(v, el);
        }
      });
      return el;
    },
    getElementById(id) { return createdById.get(id) || null; },
    addEventListener(type, fn, capture) { addListener(listeners.doc, type, fn, capture); },
    dispatch(type, event) { dispatch(listeners.doc, type, event); }
  };

  if (supportsAdoptedStyleSheets) {
    doc.adoptedStyleSheets = [];
  }

  const win = {
    innerWidth: 1024,
    innerHeight: 768,
    CSSStyleSheet: supportsAdoptedStyleSheets ? MockCSSStyleSheet : undefined,
    Date: { now: () => now },
    setTimeout(fn, ms) {
      const id = nextTimerId++;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    addEventListener(type, fn, capture) { addListener(listeners.win, type, fn, capture); },
    dispatch(type, event) { dispatch(listeners.win, type, event); }
  };

  function flushTimers() {
    while (timers.length) {
      const t = timers.shift();
      if (!t.cleared) t.fn();
    }
  }

  function advanceTime(ms) {
    now += ms;
  }

  return { win, doc, head, body, timers, flushTimers, advanceTime };
}

test('every non-archived .html file in repo loads apps/system/tooltips.js', () => {
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  assert.ok(htmlFiles.length >= 30, `expected at least 30 html files, got ${htmlFiles.length}`);

  const scriptRe = /<script\b[^>]*src\s*=\s*["']([^"']*tooltips\.js[^"']*)["'][^>]*><\/script>/i;
  const failures = [];

  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    const match = scriptRe.exec(html);
    if (!match) {
      failures.push(`${rel}: missing tooltips.js script tag`);
      continue;
    }
    const rawSrc = match[1].split(/[?#]/)[0];
    const resolved = path.resolve(path.dirname(filePath), rawSrc);
    if (resolved !== TOOLTIPS_JS) {
      failures.push(`${rel}: tooltips.js resolved to ${resolved}, expected ${TOOLTIPS_JS}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('computeTooltipPosition positions below, flips above, clamps edges, and follows pointer on large elements', () => {
  // Default below anchor, centered
  const below = computeTooltipPosition({
    anchorRect: { left: 100, top: 100, right: 140, bottom: 130, width: 40, height: 30 },
    tipWidth: 100,
    tipHeight: 24,
    viewportWidth: 800,
    viewportHeight: 600
  });
  assert.deepEqual(below, { left: 70, top: 138 });

  // Flip above when near bottom
  const above = computeTooltipPosition({
    anchorRect: { left: 100, top: 560, right: 140, bottom: 590, width: 40, height: 30 },
    tipWidth: 100,
    tipHeight: 24,
    viewportWidth: 800,
    viewportHeight: 600
  });
  assert.deepEqual(above, { left: 70, top: 528 });

  // Clamp left edge
  const clampLeft = computeTooltipPosition({
    anchorRect: { left: 2, top: 50, right: 22, bottom: 70, width: 20, height: 20 },
    tipWidth: 160,
    tipHeight: 24,
    viewportWidth: 800,
    viewportHeight: 600
  });
  assert.equal(clampLeft.left, 8);

  // Clamp right edge
  const clampRight = computeTooltipPosition({
    anchorRect: { left: 770, top: 50, right: 795, bottom: 70, width: 25, height: 20 },
    tipWidth: 160,
    tipHeight: 24,
    viewportWidth: 800,
    viewportHeight: 600
  });
  assert.equal(clampRight.left, 632);

  // Large element follows pointer when preferPointer is true
  const ptr = computeTooltipPosition({
    anchorRect: { left: 20, top: 20, right: 420, bottom: 320, width: 400, height: 300 },
    tipWidth: 120,
    tipHeight: 24,
    viewportWidth: 800,
    viewportHeight: 600,
    pointerX: 200,
    pointerY: 150,
    preferPointer: true
  });
  assert.deepEqual(ptr, { left: 212, top: 168 });
});

test('installTooltips is idempotent and uses adoptedStyleSheets without inline <style>', () => {
  const { win, doc, head } = createMockEnv({ supportsAdoptedStyleSheets: true });
  assert.equal(installTooltips(win, doc), true);
  assert.equal(installTooltips(win, doc), false);
  assert.equal(doc.adoptedStyleSheets.length, 1);
  assert.equal(doc.adoptedStyleSheets[0].cssText, TOOLTIP_CSS);
  assert.equal(head._children.length, 0);
});

test('pointerover stashes title & ancestor titles, shows tooltip after delay, and restores on pointerout', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const parent = createMockElement('div', { title: 'Parent hint' }, body);
  const btn = createMockElement('button', { title: 'Default role for new accounts/joins' }, parent);

  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  // Stashed immediately to suppress native tooltip
  assert.equal(btn.getAttribute('title'), null);
  assert.equal(parent.getAttribute('title'), null);

  flushTimers();
  const tip = doc.getElementById('rc-tooltip');
  assert.ok(tip);
  assert.equal(tip.hidden, false);
  assert.equal(tip.textContent, 'Default role for new accounts/joins');
  assert.equal(tip.classList.contains('is-visible'), true);
  assert.equal(btn.getAttribute('aria-describedby'), 'rc-tooltip');

  doc.dispatch('pointerout', { target: btn, relatedTarget: null });
  assert.equal(tip.hidden, true);
  assert.equal(tip.classList.contains('is-visible'), false);
  assert.equal(btn.getAttribute('title'), 'Default role for new accounts/joins');
  assert.equal(parent.getAttribute('title'), 'Parent hint');
  assert.equal(btn.getAttribute('aria-describedby'), null);
});

test('pointerout does not overwrite a dynamically updated title attribute', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const btn = createMockElement('button', { title: 'Old label' }, body);
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  flushTimers();
  btn.setAttribute('title', 'New dynamic label');

  doc.dispatch('pointerout', { target: btn, relatedTarget: null });
  assert.equal(btn.getAttribute('title'), 'New dynamic label');
});

test('touch pointerover is ignored', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const btn = createMockElement('button', { title: 'Members & Permissions' }, body);
  doc.dispatch('pointerover', { target: btn, pointerType: 'touch', clientX: 110, clientY: 110 });
  flushTimers();
  assert.equal(btn.getAttribute('title'), 'Members & Permissions');
  assert.equal(doc.getElementById('rc-tooltip'), null);
});

test('Escape, pointerdown, and scroll hide tooltip and restore title', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const btn = createMockElement('button', { title: 'Members & Permissions' }, body);
  const tip = () => doc.getElementById('rc-tooltip');

  // Escape
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  flushTimers();
  assert.equal(tip().hidden, false);
  doc.dispatch('keydown', { key: 'Escape' });
  assert.equal(tip().hidden, true);
  assert.equal(btn.getAttribute('title'), 'Members & Permissions');

  // pointerdown
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  flushTimers();
  assert.equal(tip().hidden, false);
  doc.dispatch('pointerdown', {});
  assert.equal(tip().hidden, true);
  assert.equal(btn.getAttribute('title'), 'Members & Permissions');

  // scroll
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  flushTimers();
  assert.equal(tip().hidden, false);
  doc.dispatch('scroll', {});
  assert.equal(tip().hidden, true);
  assert.equal(btn.getAttribute('title'), 'Members & Permissions');
});

test('clicking a hovered button does not re-open tooltip via focusin, while keyboard focus still shows it', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const btn = createMockElement('button', { title: 'Next part' }, body);
  const tip = () => doc.getElementById('rc-tooltip');

  // Hover -> click (pointerdown followed by browser focusin)
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  flushTimers();
  assert.equal(tip().hidden, false);

  doc.dispatch('pointerdown', { target: btn });
  assert.equal(tip().hidden, true);
  doc.dispatch('focusin', { target: btn });
  flushTimers();
  assert.equal(tip().hidden, true);
  assert.equal(btn.getAttribute('title'), 'Next part');

  // Subsequent keyboard navigation (keydown -> focusin) still shows tooltip
  doc.dispatch('keydown', { key: 'Tab' });
  doc.dispatch('focusin', { target: btn });
  flushTimers();
  assert.equal(tip().hidden, false);
  assert.equal(tip().textContent, 'Next part');

  // Focusout hides it
  doc.dispatch('focusout', { target: btn });
  assert.equal(tip().hidden, true);
});

test('tooltip does not show if target becomes disabled or inside a hidden ancestor before delay completes', () => {
  const { win, doc, body, flushTimers } = createMockEnv();
  installTooltips(win, doc);

  const container = createMockElement('div', {}, body);
  const btn = createMockElement('button', { title: 'Next part' }, container);

  // Disabled before timer fires
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  btn.disabled = true;
  flushTimers();
  assert.equal(doc.getElementById('rc-tooltip'), null);
  assert.equal(btn.getAttribute('title'), 'Next part');

  // Hidden ancestor before timer fires
  btn.disabled = false;
  doc.dispatch('pointerover', { target: btn, pointerType: 'mouse', clientX: 110, clientY: 110 });
  container.hidden = true;
  flushTimers();
  assert.equal(doc.getElementById('rc-tooltip'), null);
  assert.equal(btn.getAttribute('title'), 'Next part');
});
