'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const AppLoader = require('../app-loader.js');
const { installNoZoom } = require('../system/no-zoom.js');

const REPO_ROOT = path.resolve(__dirname, '../..');
const APPS_DIR = path.join(REPO_ROOT, 'apps');
const NO_ZOOM_JS = path.join(APPS_DIR, 'system', 'no-zoom.js');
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

function createMockTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn, opts) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ fn, opts });
    },
    dispatch(type, event) {
      const list = listeners.get(type) || [];
      for (const entry of list) {
        entry.fn(event);
      }
      return event;
    }
  };
}

function createEvent(props = {}) {
  const ev = Object.assign({
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    }
  }, props);
  return ev;
}

test('every non-archived .html file under apps/ disables viewport zoom', () => {
  const htmlFiles = collectHtmlFiles(APPS_DIR);
  assert.ok(htmlFiles.length >= 28, `expected at least 28 html files, got ${htmlFiles.length}`);

  const vpRe = /<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*content\s*=\s*["']([^"']*)["'][^>]*>/i;
  const failures = [];
  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    const match = vpRe.exec(html);
    if (!match) {
      failures.push(`${rel}: missing viewport meta tag`);
      continue;
    }
    const content = match[1];
    if (!/\bmaximum-scale\s*=\s*1(?:\.0+)?\b/i.test(content)) {
      failures.push(`${rel}: viewport missing maximum-scale=1.0 (${content})`);
    }
    if (!/\buser-scalable\s*=\s*no\b/i.test(content)) {
      failures.push(`${rel}: viewport missing user-scalable=no (${content})`);
    }
  }
  assert.deepEqual(failures, []);
});

test('every non-archived .html file under apps/ loads apps/system/no-zoom.js', () => {
  const htmlFiles = collectHtmlFiles(APPS_DIR);
  const scriptRe = /<script\b[^>]*src\s*=\s*["']([^"']*no-zoom\.js[^"']*)["'][^>]*><\/script>/i;
  const failures = [];

  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(REPO_ROOT, filePath);
    const match = scriptRe.exec(html);
    if (!match) {
      failures.push(`${rel}: missing no-zoom.js script tag`);
      continue;
    }
    const rawSrc = match[1].split(/[?#]/)[0];
    const resolved = path.resolve(path.dirname(filePath), rawSrc);
    if (resolved !== NO_ZOOM_JS) {
      failures.push(`${rel}: no-zoom.js resolved to ${resolved}, expected ${NO_ZOOM_JS}`);
    }
  }
  assert.deepEqual(failures, []);
});

test('installNoZoom sets touchAction without overriding none and handles zoom events', () => {
  const htmlEl = { style: { touchAction: '' } };
  const bodyEl = { style: { touchAction: 'none' } };
  const metaAttrs = { content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' };
  const metaEl = {
    getAttribute(name) { return name === 'content' ? metaAttrs.content : null; },
    setAttribute(name, val) { if (name === 'content') metaAttrs.content = val; }
  };

  const win = createMockTarget();
  const doc = createMockTarget();
  doc.documentElement = htmlEl;
  doc.body = bodyEl;
  doc.querySelector = (sel) => (sel === 'meta[name="viewport"]' ? metaEl : null);

  assert.equal(installNoZoom(win, doc), true);
  // Idempotent on second call
  assert.equal(installNoZoom(win, doc), false);

  // Preserves viewport-fit=cover while adding zoom lock
  assert.match(metaAttrs.content, /viewport-fit=cover/);
  assert.match(metaAttrs.content, /maximum-scale=1\.0/);
  assert.match(metaAttrs.content, /user-scalable=no/);

  // CSSOM touch-action
  assert.equal(htmlEl.style.touchAction, 'pan-x pan-y');
  assert.equal(bodyEl.style.touchAction, 'none');

  // Blocked desktop wheel events
  assert.equal(win.dispatch('wheel', createEvent({ ctrlKey: true })).defaultPrevented, true);
  assert.equal(win.dispatch('wheel', createEvent({ metaKey: true })).defaultPrevented, true);
  // Allowed desktop wheel event
  assert.equal(win.dispatch('wheel', createEvent({ ctrlKey: false, metaKey: false })).defaultPrevented, false);

  // Blocked desktop keyboard zoom shortcuts
  for (const evProps of [
    { ctrlKey: true, key: '+' },
    { ctrlKey: true, key: '=' },
    { ctrlKey: true, key: '-' },
    { ctrlKey: true, key: '0' },
    { metaKey: true, key: '=' },
    { ctrlKey: true, code: 'NumpadAdd' },
    { metaKey: true, code: 'NumpadSubtract' },
    { ctrlKey: true, code: 'Digit0' }
  ]) {
    const ev = win.dispatch('keydown', createEvent(evProps));
    assert.equal(ev.defaultPrevented, true, `expected preventDefault for ${JSON.stringify(evProps)}`);
  }

  // Allowed keyboard events
  for (const evProps of [
    { key: '+' },
    { key: '0' },
    { key: 'a' },
    { ctrlKey: true, key: 'c' },
    { ctrlKey: true, key: 'z' },
    { ctrlKey: true, altKey: true, key: '+' }
  ]) {
    const ev = win.dispatch('keydown', createEvent(evProps));
    assert.equal(ev.defaultPrevented, false, `did not expect preventDefault for ${JSON.stringify(evProps)}`);
  }

  // Blocked mobile gestures
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    assert.equal(doc.dispatch(type, createEvent()).defaultPrevented, true, `expected preventDefault for ${type}`);
  }

  // Blocked multi-touch / scaled touchmove
  assert.equal(doc.dispatch('touchmove', createEvent({ touches: [{}, {}] })).defaultPrevented, true);
  assert.equal(doc.dispatch('touchmove', createEvent({ touches: [{}], scale: 1.5 })).defaultPrevented, true);
  // Allowed single-finger touchmove with scale === 1
  assert.equal(doc.dispatch('touchmove', createEvent({ touches: [{}], scale: 1 })).defaultPrevented, false);
});

test('installNoZoom applies touchAction to body on DOMContentLoaded when body is initially null', () => {
  const htmlEl = { style: { touchAction: '' } };
  const bodyEl = { style: { touchAction: '' } };
  const win = createMockTarget();
  const doc = createMockTarget();
  doc.documentElement = htmlEl;
  doc.body = null;
  doc.querySelector = () => null;

  installNoZoom(win, doc);
  assert.equal(htmlEl.style.touchAction, 'pan-x pan-y');

  doc.body = bodyEl;
  doc.dispatch('DOMContentLoaded', createEvent());
  assert.equal(bodyEl.style.touchAction, 'pan-x pan-y');
});

test('AppLoader.buildRuntimeShim includes zoom prevention', () => {
  const shim = AppLoader.buildRuntimeShim({}, 'tok-123');
  assert.match(shim, /touchAction/);
  assert.match(shim, /gesturestart/);
  assert.match(shim, /wheel/);
  assert.match(shim, /keydown/);
  assert.match(shim, /user-scalable=no/);
  assert.match(shim, /maximum-scale=1\.0/);
});
