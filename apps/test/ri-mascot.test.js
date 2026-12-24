'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RiSprites = require('../system/mascot/sprites.js');
const RiClimb = require('../system/mascot/ri-climb.js');
const RiBridge = require('../system/mascot/ri-bridge.js');
const RiHelper = require('../system/mascot/ri-helper.js');
const RiNuggets = require('../system/mascot/ri-nuggets.js');

test('Ri sprites: every frame is 24x32 and uses only palette keys', () => {
  const names = Object.keys(RiSprites.ANIMATIONS);
  assert.ok(names.length >= 16);
  for (const name of names) {
    const frames = RiSprites.ANIMATIONS[name];
    assert.ok(Array.isArray(frames) && frames.length >= 1, `${name} must have at least one frame`);
    frames.forEach((frame, fIdx) => {
      assert.equal(frame.length, RiSprites.HEIGHT, `${name}[${fIdx}] height`);
      frame.forEach((row, rIdx) => {
        assert.equal(row.length, RiSprites.WIDTH, `${name}[${fIdx}] row ${rIdx} width (got ${row.length}: "${row}")`);
        for (const ch of row) {
          assert.ok(Object.prototype.hasOwnProperty.call(RiSprites.PALETTE, ch), `${name}[${fIdx}] row ${rIdx} unknown key "${ch}"`);
        }
      });
    });
  }
});

test('Ri climb route generator creates varied bouldering holds inside viewport bounds', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const seenTypes = new Set();
  const seenColors = new Set();

  for (const [vw, vh] of [[320, 480], [800, 600], [1920, 1080]]) {
    for (let i = 0; i < 10; i++) {
      const route = RiClimb.generateRoute({ viewportWidth: vw, viewportHeight: vh, spriteWidth: 72, spriteHeight: 96, rng });
      assert.ok(route.holds.length >= 8 && route.holds.length <= 14);
      for (const h of route.holds) {
        assert.ok(h.x >= 0 && h.x <= vw, `x=${h.x} out of [0,${vw}]`);
        assert.ok(h.y >= 0 && h.y <= vh, `y=${h.y} out of [0,${vh}]`);
        assert.ok(RiClimb.HOLD_TYPES.includes(h.type), `unexpected hold type ${h.type}`);
        assert.ok(h.colorIdx >= 0 && h.colorIdx < RiClimb.HOLD_COLORS.length);
        seenTypes.add(h.type);
        seenColors.add(h.colorIdx);
      }
    }
  }
  assert.ok(seenTypes.size >= 4, 'expected varied bouldering hold types');
  assert.ok(seenColors.size >= 4, 'expected varied bouldering hold colours');
});

test('Ri scheduler: runs for guests/profiles, respects off mode, cooldown, and watchdog', () => {
  let nowMs = 0;
  let nextId = 1;
  const timers = new Map();
  let starts = 0;
  let watchdogs = 0;
  let allowed = true;

  const sched = RiClimb.createScheduler({
    mode: 'occasional',
    now: () => nowMs,
    rng: () => 0.5,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, at: nowMs + ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    canStart: () => allowed,
    onStart: () => { starts++; },
    onWatchdog: () => { watchdogs++; }
  });

  function advanceToNext() {
    let bestId = null;
    let best = null;
    for (const [id, entry] of timers.entries()) {
      if (!best || entry.at < best.at) {
        best = entry;
        bestId = id;
      }
    }
    if (!best) return false;
    timers.delete(bestId);
    nowMs = best.at;
    best.fn();
    return true;
  }

  sched.start();
  assert.equal(timers.size, 1);
  const firstDelay = [...timers.values()][0].at;
  assert.ok(firstDelay >= RiClimb.MIN_DELAY_MS && firstDelay <= RiClimb.MAX_DELAY_MS);

  allowed = false;
  advanceToNext();
  assert.equal(starts, 0);

  allowed = true;
  advanceToNext();
  assert.equal(starts, 1);
  assert.equal(sched.isClimbing(), true);
  advanceToNext(); // watchdog
  assert.equal(watchdogs, 1);
  assert.equal(sched.isClimbing(), false);

  sched.setMode('off');
  assert.equal(timers.size, 0);
});

test('Ri bridge is frozen and validates app slugs', () => {
  assert.equal(Object.isFrozen(RiBridge), true);
  assert.throws(() => RiBridge.openApp('nonexistent-app'));
});

test('Ri helper exposes dropdown controls without chatbox', () => {
  assert.equal(typeof RiHelper.open, 'function');
  assert.equal(typeof RiHelper.close, 'function');
  assert.equal(typeof RiHelper.toggle, 'function');
  assert.equal(typeof RiHelper.runCommand, 'undefined');
});

test('Ri nuggets: valid unique entries and write-once seen tracking never repeats', () => {
  const ids = new Set();
  for (const n of RiNuggets.NUGGETS) {
    assert.ok(n.id && !ids.has(n.id), `duplicate or empty nugget id: ${n.id}`);
    ids.add(n.id);
    assert.ok(n.title && n.summary && n.detail && n.category);
  }
  assert.ok(RiNuggets.NUGGETS.length >= 10);

  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); }
  };

  let clock = 1000;
  const store = RiNuggets.createStore({
    storage: fakeStorage,
    now: () => clock
  });

  const shownIds = [];
  for (let i = 0; i < RiNuggets.NUGGETS.length; i++) {
    const next = store.pickNextUnseen(() => 0.37);
    assert.ok(next, `expected unseen nugget at step ${i}`);
    assert.equal(store.isSeen(next.id), false);
    clock += 5000;
    assert.equal(store.markSeen(next.id), true);
    assert.equal(store.isSeen(next.id), true);
    const firstTs = store.getSeenAt(next.id);
    assert.equal(firstTs, clock);
    // Marking the same nugget again does nothing and preserves original timestamp
    clock += 9999;
    assert.equal(store.markSeen(next.id), false);
    assert.equal(store.getSeenAt(next.id), firstTs);
    shownIds.push(next.id);
  }

  assert.equal(new Set(shownIds).size, RiNuggets.NUGGETS.length);
  assert.equal(store.pickNextUnseen(), null);
  assert.deepEqual(store.getStats(), {
    total: RiNuggets.NUGGETS.length,
    seen: RiNuggets.NUGGETS.length,
    remaining: 0
  });
});

test('Ri nugget scheduler: respects off mode, canShow, and stops when exhausted', () => {
  let nextId = 1;
  const timers = new Map();
  let remaining = 2;
  let allowed = false;
  let shown = 0;

  const sched = RiNuggets.createNuggetScheduler({
    mode: 'occasional',
    rng: () => 0.5,
    minFirstDelayMs: 1000,
    maxFirstDelayMs: 1000,
    minIntervalMs: 5000,
    maxIntervalMs: 5000,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    canShow: () => allowed,
    hasMore: () => remaining > 0,
    onShow: () => {
      shown++;
      remaining--;
    }
  });

  function fireOne() {
    const entry = timers.entries().next().value;
    if (!entry) return false;
    timers.delete(entry[0]);
    entry[1].fn();
    return true;
  }

  sched.start();
  assert.equal(sched.isScheduled(), true);

  fireOne(); // blocked by canShow=false, retries
  assert.equal(shown, 0);
  assert.equal(sched.isScheduled(), true);

  allowed = true;
  fireOne();
  assert.equal(shown, 1);
  assert.equal(sched.isScheduled(), true);

  fireOne();
  assert.equal(shown, 2);
  assert.equal(sched.isScheduled(), false); // stopped once remaining === 0

  sched.setMode('off');
  assert.equal(sched.isScheduled(), false);
});
