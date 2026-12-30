const test = require('node:test');
const assert = require('node:assert/strict');
const switcher = require('../system/mobile/switcher.js');

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map();

  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      tasks.set(id, { id, fn, runAt: now + Math.max(0, Number(ms) || 0) });
      return id;
    },
    clearTimeout(id) {
      tasks.delete(id);
    },
    advanceBy(ms) {
      const target = now + ms;
      while (true) {
        let earliest = null;
        for (const task of tasks.values()) {
          if (task.runAt <= target && (!earliest || task.runAt < earliest.runAt)) {
            earliest = task;
          }
        }
        if (!earliest) break;
        tasks.delete(earliest.id);
        now = earliest.runAt;
        earliest.fn();
      }
      now = target;
    },
    pendingCount() {
      return tasks.size;
    }
  };
}

function createFakeElement(tag) {
  const listeners = new Map();
  const attrs = new Map();
  const classSet = new Set();
  const children = [];

  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    parentNode: null,
    children,
    hidden: false,
    disabled: false,
    textContent: '',
    value: '',
    src: '',
    alt: '',
    title: '',
    type: '',
    draggable: false,
    scrollLeft: 0,
    clientHeight: 640,
    clientWidth: 360,
    style: {},
    classList: {
      add(...names) { names.forEach((n) => n && classSet.add(n)); },
      remove(...names) { names.forEach((n) => classSet.delete(n)); },
      contains(name) { return classSet.has(name); },
      toggle(name, force) {
        if (force === undefined) {
          if (classSet.has(name)) { classSet.delete(name); return false; }
          classSet.add(name); return true;
        }
        if (force) classSet.add(name);
        else classSet.delete(name);
        return Boolean(force);
      }
    },
    get className() {
      return Array.from(classSet).join(' ');
    },
    set className(val) {
      classSet.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach((n) => classSet.add(n));
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = el;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    contains(target) {
      if (target === el) return true;
      for (const c of children) {
        if (c && typeof c.contains === 'function' && c.contains(target)) return true;
      }
      return false;
    },
    closest() { return null; },
    getBoundingClientRect() {
      return { top: 0, left: 0, width: el.clientWidth, height: el.clientHeight };
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const event = evt || {};
      if (!event.target) event.target = el;
      if (!event.preventDefault) event.preventDefault = () => {};
      if (!event.stopPropagation) event.stopPropagation = () => {};
      const list = (listeners.get(event.type) || []).slice();
      for (const fn of list) fn(event);
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children || []) {
          let match = false;
          if (selector.startsWith('.')) {
            match = child.classList && child.classList.contains(selector.slice(1));
          } else {
            match = child.tagName === selector.toUpperCase();
          }
          if (match) out.push(child);
          walk(child);
        }
      };
      walk(el);
      return out;
    }
  };

  // Clear children when textContent is reset to ''
  let textVal = '';
  Object.defineProperty(el, 'textContent', {
    get() { return textVal; },
    set(v) {
      textVal = String(v == null ? '' : v);
      if (textVal === '') {
        while (children.length) {
          const c = children.pop();
          c.parentNode = null;
        }
      }
    }
  });

  return el;
}

function setupFakeDom() {
  const prevDoc = globalThis.document;
  const fakeDoc = {
    documentElement: createFakeElement('html'),
    createElement(tag) { return createFakeElement(tag); },
    addEventListener() {},
    removeEventListener() {}
  };
  globalThis.document = fakeDoc;
  return () => {
    globalThis.document = prevDoc;
  };
}

test('shouldTriggerSwipeUp validates distance, direction, and origin zone', () => {
  // Bottom edge swipe up inside an app triggers switcher
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 180,
    startY: 620,
    endX: 185,
    endY: 540,
    containerHeight: 640,
    fromHandle: false,
    isHomeScreen: false
  }), true);

  // Anywhere swipe up on home screen triggers switcher
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 180,
    startY: 260,
    endX: 182,
    endY: 180,
    containerHeight: 640,
    fromHandle: false,
    isHomeScreen: true
  }), true);

  // Handle swipe up triggers switcher even inside an app
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 180,
    startY: 500,
    endX: 180,
    endY: 420,
    containerHeight: 640,
    fromHandle: true,
    isHomeScreen: false
  }), true);

  // Mid-screen swipe up inside an active app should NOT trigger switcher
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 180,
    startY: 320,
    endX: 180,
    endY: 220,
    containerHeight: 640,
    fromHandle: false,
    isHomeScreen: false
  }), false);

  // Short jitter or downward swipe should NOT trigger
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 180,
    startY: 620,
    endX: 180,
    endY: 590,
    containerHeight: 640,
    fromHandle: true,
    isHomeScreen: true
  }), false);

  // Mostly horizontal swipe should NOT trigger
  assert.equal(switcher.shouldTriggerSwipeUp({
    startX: 80,
    startY: 400,
    endX: 260,
    endY: 330,
    containerHeight: 640,
    fromHandle: false,
    isHomeScreen: true
  }), false);
});

test('background apps stay alive for <5s and auto-close at 5s while preserving screenshots', () => {
  const restore = setupFakeDom();
  try {
    const timers = createFakeTimers();
    const screenEl = createFakeElement('section');
    const mounted = [];
    const destroyed = [];

    const ctrl = switcher.create({
      screenEl,
      autoCloseMs: 5000,
      setTimeoutFn: timers.setTimeout,
      clearTimeoutFn: timers.clearTimeout
    });

    const appA = {
      slug: 'app-a',
      title: 'App A',
      mount() {
        mounted.push('app-a');
        return { destroy: () => destroyed.push('app-a') };
      }
    };
    const appB = {
      slug: 'app-b',
      title: 'App B',
      mount() {
        mounted.push('app-b');
        return { destroy: () => destroyed.push('app-b') };
      }
    };

    ctrl.openApp(appA);
    assert.deepEqual(ctrl.getState().activeSlugs, ['app-a']);
    assert.equal(ctrl.getState().currentSlug, 'app-a');

    // Switching to App B backgrounds App A and starts its 5s auto-close timer
    ctrl.openApp(appB);
    assert.equal(ctrl.getState().currentSlug, 'app-b');
    assert.deepEqual(ctrl.getState().activeSlugs, ['app-a', 'app-b']);
    assert.deepEqual(destroyed, []);

    // Still alive at 4999ms
    timers.advanceBy(4999);
    assert.deepEqual(ctrl.getState().activeSlugs, ['app-a', 'app-b']);
    assert.deepEqual(destroyed, []);

    // Auto-closed at 5000ms, screenshot preserved in recents
    timers.advanceBy(1);
    assert.deepEqual(ctrl.getState().activeSlugs, ['app-b']);
    assert.deepEqual(destroyed, ['app-a']);

    const recents = ctrl.getState().recents;
    assert.equal(recents.length, 2);
    assert.equal(recents[0].slug, 'app-b');
    assert.equal(recents[0].isRunning, true);
    assert.equal(recents[1].slug, 'app-a');
    assert.equal(recents[1].isRunning, false);
    assert.ok(recents[1].screenshot && recents[1].screenshot.startsWith('data:image/'));

    // Reopening App A from switcher remounts it cleanly
    ctrl.openSwitcher();
    const cards = screenEl.querySelectorAll('.mobile-switcher-card');
    assert.equal(cards.length, 2);
    cards[1].dispatchEvent({ type: 'click' });
    assert.equal(ctrl.getState().currentSlug, 'app-a');
    assert.equal(ctrl.getState().switcherOpen, false);
    assert.deepEqual(mounted, ['app-a', 'app-b', 'app-a']);

    ctrl.destroy();
  } finally {
    restore();
  }
});

test('reopening a background app before 5s cancels auto-close and reuses live slot', () => {
  const restore = setupFakeDom();
  try {
    const timers = createFakeTimers();
    const screenEl = createFakeElement('section');
    let mountCount = 0;
    let destroyCount = 0;

    const ctrl = switcher.create({
      screenEl,
      autoCloseMs: 5000,
      setTimeoutFn: timers.setTimeout,
      clearTimeoutFn: timers.clearTimeout
    });

    const appA = {
      slug: 'app-a',
      title: 'App A',
      mount() {
        mountCount++;
        return { destroy: () => { destroyCount++; } };
      }
    };

    ctrl.openApp(appA);
    ctrl.goHome();
    timers.advanceBy(3000);
    assert.equal(destroyCount, 0);

    // Reopen before 5s elapses
    ctrl.openApp(appA);
    timers.advanceBy(10000);
    assert.equal(mountCount, 1);
    assert.equal(destroyCount, 0);
    assert.equal(ctrl.getState().currentSlug, 'app-a');

    ctrl.destroy();
  } finally {
    restore();
  }
});

test('openSwitcher captures foreground screenshot, supports dismiss and closeAll', () => {
  const restore = setupFakeDom();
  try {
    const timers = createFakeTimers();
    const screenEl = createFakeElement('section');
    const destroyed = [];

    const ctrl = switcher.create({
      screenEl,
      autoCloseMs: 5000,
      setTimeoutFn: timers.setTimeout,
      clearTimeoutFn: timers.clearTimeout
    });

    ctrl.openApp({
      slug: 'calc',
      title: 'Calculator',
      mount: () => ({ destroy: () => destroyed.push('calc') })
    });
    ctrl.openApp({
      slug: 'notes',
      title: 'Notes',
      mount: () => ({ destroy: () => destroyed.push('notes') })
    });

    ctrl.openSwitcher();
    assert.equal(ctrl.getState().switcherOpen, true);
    assert.equal(ctrl.getState().currentSlug, null);

    // Both apps are now unviewed and should auto-close after 5s if left in switcher
    const stateBefore = ctrl.getState();
    assert.deepEqual(stateBefore.recents.map((r) => r.slug), ['notes', 'calc']);
    assert.ok(stateBefore.recents[0].screenshot.startsWith('data:image/'));

    // Dismiss Notes individually
    ctrl.dismissRecent('notes');
    assert.deepEqual(ctrl.getState().recents.map((r) => r.slug), ['calc']);
    assert.ok(destroyed.includes('notes'));

    // closeAll with clearScreenshots empties everything
    ctrl.closeAll({ clearScreenshots: true });
    assert.deepEqual(ctrl.getState().recents, []);
    assert.deepEqual(ctrl.getState().activeSlugs, []);
    assert.ok(destroyed.includes('calc'));

    ctrl.destroy();
  } finally {
    restore();
  }
});
