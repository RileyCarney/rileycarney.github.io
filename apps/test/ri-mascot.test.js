'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RiSprites = require('../system/mascot/sprites.js');
const RiClimb = require('../system/mascot/ri-climb.js');
const RiBridge = require('../system/mascot/ri-bridge.js');
const RiHelper = require('../system/mascot/ri-helper.js');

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
