'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RiSprites = require('../system/mascot/sprites.js');
const RiClimb = require('../system/mascot/ri-climb.js');
const RiBridge = require('../system/mascot/ri-bridge.js');
const RiHelper = require('../system/mascot/ri-helper.js');
const RiNuggets = require('../system/mascot/ri-nuggets.js');
const RiDogs = require('../system/mascot/ri-dogs.js');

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

test('Ri dogs: sprites match dimensions/palette, follow Ri, interact, and bark while climbing', () => {
  for (const dogId of ['black', 'golden']) {
    const pal = RiDogs.PALETTES[dogId];
    const anims = RiDogs.SPRITES[dogId];
    assert.ok(pal && anims, `missing dog ${dogId}`);
    for (const [name, frames] of Object.entries(anims)) {
      assert.ok(frames.length >= 1, `${dogId}.${name} must have frames`);
      frames.forEach((frame, fIdx) => {
        assert.equal(frame.length, RiDogs.HEIGHT, `${dogId}.${name}[${fIdx}] height`);
        frame.forEach((row, rIdx) => {
          assert.equal(row.length, RiDogs.WIDTH, `${dogId}.${name}[${fIdx}] row ${rIdx} width`);
          for (const ch of row) {
            assert.ok(Object.prototype.hasOwnProperty.call(pal, ch), `${dogId}.${name}[${fIdx}] row ${rIdx} unknown key "${ch}"`);
          }
        });
      });
    }
  }

  const state = RiDogs.createState();
  assert.equal(state.dogs.length, 2);
  assert.deepEqual(state.dogs.map((d) => d.id), ['black', 'golden']);

  // Initialize and follow Ri across the floor (rng=0.8 selects visiting Ri)
  RiDogs.step(state, { x: 200, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: false }, 0.05, { rng: () => 0.8 });
  const startXs = state.dogs.map((d) => d.x);
  for (let i = 0; i < 60; i++) {
    RiDogs.step(state, { x: 650, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: false }, 0.1, { rng: () => 0.8 });
  }
  state.dogs.forEach((d, idx) => {
    assert.ok(d.x > startXs[idx], `${d.id} should follow Ri to the right`);
  });

  // Trigger a random interaction once resting near Ri
  const seenActions = new Set();
  for (let i = 0; i < 120; i++) {
    RiDogs.step(state, { x: 650, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false }, 0.1, { rng: () => 0.45 });
    state.dogs.forEach((d) => seenActions.add(d.action));
  }
  assert.ok(seenActions.size >= 2, `expected random interaction alongside follow, got ${[...seenActions].join(',')}`);

  // Golden doodle is slightly larger; black labradoodle has grey specks and no blue collar
  assert.ok(RiDogs.SIZE_MULT.golden > RiDogs.SIZE_MULT.black);
  assert.equal(RiDogs.PALETTES.black.c, undefined);
  assert.ok(RiDogs.PALETTES.black.s);

  // When Ri is climbing, both dogs move beneath him and emit bark sound-line timers
  for (let i = 0; i < 50; i++) {
    RiDogs.step(state, { x: 400, y: 120, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: true }, 0.1);
  }
  const riCenter = 400 + 36;
  for (const d of state.dogs) {
    const dogW = RiDogs.WIDTH * 3 * RiDogs.SIZE_MULT[d.id];
    assert.equal(d.action, 'bark', `${d.id} should bark while Ri climbs`);
    assert.ok(d.barkTimer > 0 || d.barkCooldown > 0, `${d.id} should cycle bark sound lines`);
    assert.ok(Math.abs((d.x + dogW / 2) - riCenter) < 90, `${d.id} should gather beneath Ri while climbing`);
  }

  // Login screen mini dogs run back and forth within bounds
  const loginState = RiDogs.createLoginState();
  RiDogs.stepLogin(loginState, 220, 1, 0.05);
  const dirs = new Set();
  for (let i = 0; i < 120; i++) {
    RiDogs.stepLogin(loginState, 220, 1, 0.05);
    for (const d of loginState.dogs) {
      assert.ok(d.x >= 0 && d.x <= 220, `login ${d.id} x out of bounds: ${d.x}`);
      dirs.add(d.dir);
    }
  }
  assert.ok(dirs.has(1) && dirs.has(-1), 'login dogs should reverse direction across the strip');

  // Entry drop from login window starts mini and grows smoothly to full size on landing
  const dropState = RiDogs.createState();
  RiDogs.startEntryDrop(dropState, [
    { id: 'black', x: 300, y: 180, facingLeft: false },
    { id: 'golden', x: 360, y: 180, facingLeft: true }
  ], 3);
  assert.ok(dropState.dogs[0].scaleFrac < 0.5 && dropState.dogs[1].scaleFrac < 0.5);
  for (let i = 0; i < 40; i++) {
    RiDogs.step(dropState, { x: 400, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false }, 0.05);
  }
  for (const d of dropState.dogs) {
    assert.equal(d.drop, null, `${d.id} should finish entry drop`);
    assert.equal(d.scaleFrac, 1, `${d.id} should reach full size`);
  }

  // Fetch animation: Ri throws toy multiple times in random directions, dogs chase and return it
  const fetchState = RiDogs.createState();
  const riInfo = { x: 480, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: true };
  RiDogs.step(fetchState, riInfo, 0.05);
  let seed = 7;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0xffffffff; };
  assert.equal(RiDogs.startFetchSession(fetchState, riInfo, rng), true);
  assert.ok(fetchState.fetch.throwsLeft >= 2);
  const seenPhases = new Set();
  for (let i = 0; i < 400 && fetchState.fetch; i++) {
    seenPhases.add(fetchState.fetch.phase);
    RiDogs.step(fetchState, riInfo, 0.05, { rng });
  }
  assert.ok(seenPhases.has('windup') && seenPhases.has('thrown') && seenPhases.has('returning') && seenPhases.has('celebrate'),
    `expected full fetch cycle, saw ${[...seenPhases].join(',')}`);
  assert.equal(fetchState.fetch, null, 'fetch session should finish after multiple throws');

  // Dog-to-dog roughhouse and play-chase sessions run and finish cleanly
  for (const rVal of [0.1, 0.9]) {
    const playState = RiDogs.createState();
    RiDogs.step(playState, { x: 400, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: false }, 0.05);
    assert.equal(RiDogs.startPlaySession(playState, { x: 400, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3 }, () => rVal), true);
    for (let i = 0; i < 200 && playState.play; i++) {
      RiDogs.step(playState, { x: 400, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: false }, 0.05);
    }
    assert.equal(playState.play, null, `play session (r=${rVal}) should finish cleanly`);
  }
});

test('Ri present-giving cooldown is much shorter on 12/25 than other dates', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.ok(dir && typeof dir.getPresentCooldown === 'function', 'getPresentCooldown should be exported');

  const xmas = new Date(2026, 11, 25, 10, 0, 0);
  const nonXmasDates = [
    new Date(2026, 11, 24, 23, 59, 0),
    new Date(2026, 11, 26, 0, 0, 1),
    new Date(2026, 6, 4, 12, 0, 0)
  ];

  for (const r of [0, 0.5, 0.999]) {
    const rng = () => r;
    assert.ok(dir.getPresentCooldown(xmas, rng, true) <= 60, 'initial 12/25 cooldown should be <= 60s');
    assert.ok(dir.getPresentCooldown(xmas, rng, false) <= 60, 'repeat 12/25 cooldown should be <= 60s');
    for (const d of nonXmasDates) {
      assert.ok(dir.getPresentCooldown(d, rng, true) >= 180, 'initial non-12/25 cooldown should be >= 180s');
      assert.ok(dir.getPresentCooldown(d, rng, false) >= 180, 'repeat non-12/25 cooldown should be >= 180s');
    }
  }
});

test('Ri mid-toss ragdoll pickup grabs from exact animation position without snapping to old spot', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.ok(dir && typeof dir.resolveRagdollPickup === 'function', 'resolveRagdollPickup should be exported');

  const size = { sw: 72, sh: 96 };
  const baseLimbs = [
    { a: -1.4, v: 2.1, bias: -1.1 },
    { a: 1.2, v: -1.8, bias: 1.1 },
    { a: -0.5, v: 0.7, bias: -0.4 },
    { a: 0.6, v: -0.9, bias: 0.4 }
  ];

  // Mid-toss pickup during 'fall' enters 'drag' immediately at (prev.x, prev.y)
  const fallPrev = { mode: 'fall', x: 520, y: 180, bodyA: 0.45, bodyV: -1.2, limbs: baseLimbs };
  const pickedFall = dir.resolveRagdollPickup(
    fallPrev,
    { isClimbing: false, riX: 0, riY: 0, karaoke: null, point: null, roamX: 80, roamY: 600 },
    { pointerId: 3, clientX: 550, clientY: 220 },
    size
  );
  assert.equal(pickedFall.mode, 'drag');
  assert.equal(pickedFall.x, 520);
  assert.equal(pickedFall.y, 180);
  assert.equal(pickedFall.grabOffX, 30);
  assert.equal(pickedFall.grabOffY, 40);
  assert.equal(pickedFall.bodyA, 0.45);
  assert.equal(pickedFall.bodyV, -1.2);
  assert.deepEqual(pickedFall.limbs, baseLimbs);
  assert.notEqual(pickedFall.limbs, baseLimbs, 'limbs should be cloned');

  // Mid-toss pickup during 'recover' also enters 'drag' immediately at (prev.x, prev.y)
  const recPrev = { mode: 'recover', x: 640, y: 600, bodyA: -0.2, bodyV: 0.5, limbs: baseLimbs };
  const pickedRec = dir.resolveRagdollPickup(
    recPrev,
    { isClimbing: false, riX: 0, riY: 0, karaoke: null, point: null, roamX: 80, roamY: 600 },
    { pointerId: 4, clientX: 660, clientY: 620 },
    size
  );
  assert.equal(pickedRec.mode, 'drag');
  assert.equal(pickedRec.x, 640);
  assert.equal(pickedRec.y, 600);
  assert.equal(pickedRec.grabOffX, 20);
  assert.equal(pickedRec.grabOffY, 20);

  // Normal roaming pickup starts in 'pending' at (roamX, roamY)
  const pickedRoam = dir.resolveRagdollPickup(
    null,
    { isClimbing: false, riX: 0, riY: 0, karaoke: null, point: null, roamX: 140, roamY: 600 },
    { pointerId: 5, clientX: 160, clientY: 630 },
    size
  );
  assert.equal(pickedRoam.mode, 'pending');
  assert.equal(pickedRoam.x, 140);
  assert.equal(pickedRoam.y, 600);

  // Karaoke & climb pickups use active animation coordinates and clamp grab offset
  const pickedKaraoke = dir.resolveRagdollPickup(
    null,
    { isClimbing: false, riX: 0, riY: 0, karaoke: { x: 400, y: 510 }, point: null, roamX: 140, roamY: 600 },
    { pointerId: 6, clientX: 390, clientY: 700 },
    size
  );
  assert.equal(pickedKaraoke.mode, 'pending');
  assert.equal(pickedKaraoke.x, 400);
  assert.equal(pickedKaraoke.y, 510);
  assert.equal(pickedKaraoke.grabOffX, 0);
  assert.equal(pickedKaraoke.grabOffY, 96);

  const pickedClimb = dir.resolveRagdollPickup(
    null,
    { isClimbing: true, riX: 250, riY: 220, karaoke: { x: 400, y: 510 }, point: null, roamX: 140, roamY: 600 },
    { pointerId: 7, clientX: 280, clientY: 260 },
    size
  );
  assert.equal(pickedClimb.mode, 'pending');
  assert.equal(pickedClimb.x, 250);
  assert.equal(pickedClimb.y, 220);
  assert.equal(pickedClimb.grabOffX, 30);
  assert.equal(pickedClimb.grabOffY, 40);
});

test('Ri bridge ignores spoofed results from a different app slug', async () => {
  let sentMsg = null;
  RiBridge.registerShell({
    listApps: () => [{ slug: 'calendar' }, { slug: 'evil-app' }],
    sendToApp: (slug, msg) => {
      if (slug === 'calendar') {
        sentMsg = msg;
        return true;
      }
      return false;
    }
  });
  RiBridge.registerCapabilities('calendar', [{ action: 'calendar.today', write: false, description: 'Jump to today' }]);

  try {
    const pending = RiBridge.sendToApp('calendar', 'calendar.today', {});
    assert.ok(sentMsg && sentMsg.id);

    // Spoofed reply from another app must be ignored
    RiBridge.handleAppResult({ id: sentMsg.id, ok: true, data: { spoofed: true } }, 'evil-app');
    // Genuine reply from calendar resolves the pending request
    RiBridge.handleAppResult({ id: sentMsg.id, ok: true, data: { date: '2026-12-25' } }, 'calendar');

    const res = await pending;
    assert.equal(res.ok, true);
    assert.deepEqual(res.data, { date: '2026-12-25' });
  } finally {
    RiBridge.unregisterCapabilities('calendar');
  }
});

test('Ri throw tracker tracks absolute X distance, wall bounces, and record status', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.equal(typeof dir.createThrowTracker, 'function');
  assert.equal(typeof dir.updateThrowTracker, 'function');
  assert.equal(typeof dir.recordThrowWallHit, 'function');
  assert.equal(typeof dir.finalizeThrowTracker, 'function');

  // Rightward throw that does not beat an existing 500px record
  const shortRight = dir.createThrowTracker(200, 300, 500);
  dir.updateThrowTracker(shortRight, 450, 320);
  assert.equal(shortRight.currentSegmentDistance, 250);
  assert.equal(shortRight.totalDistance, 250);
  assert.equal(shortRight.isBeatingRecord, false);
  assert.equal(dir.finalizeThrowTracker(shortRight), 500);

  // Leftward throw uses absolute X distance
  const leftThrow = dir.createThrowTracker(600, 250, 200);
  dir.updateThrowTracker(leftThrow, 450, 270);
  assert.equal(leftThrow.currentSegmentDistance, 150);
  assert.equal(leftThrow.isBeatingRecord, false);
  dir.updateThrowTracker(leftThrow, 350, 290);
  assert.equal(leftThrow.currentSegmentDistance, 250);
  assert.equal(leftThrow.totalDistance, 250);
  assert.equal(leftThrow.isBeatingRecord, true);
  assert.equal(dir.finalizeThrowTracker(leftThrow), 250);

  // Multi-wall bounce: adds |wallX - segmentStartX|, resets segment to 0, counts reverse travel positively
  const bounce = dir.createThrowTracker(400, 200, 700);
  dir.updateThrowTracker(bounce, 700, 230);
  assert.equal(bounce.currentSegmentDistance, 300);
  assert.equal(bounce.isBeatingRecord, false);

  // Hit right wall at x=956 (segment 1 = |956 - 400| = 556)
  dir.recordThrowWallHit(bounce, 956, 260, 'right');
  assert.equal(bounce.accumulatedDistance, 556);
  assert.equal(bounce.currentSegmentDistance, 0);
  assert.equal(bounce.totalDistance, 556);
  assert.equal(bounce.segments.length, 1);
  assert.equal(bounce.segments[0].distance, 556);
  assert.equal(bounce.segments[0].wall, 'right');
  assert.equal(bounce.isBeatingRecord, false);

  // Rebound left to x=656 (segment 2 = 300, total = 856 > 700)
  dir.updateThrowTracker(bounce, 656, 310);
  assert.equal(bounce.currentSegmentDistance, 300);
  assert.equal(bounce.totalDistance, 856);
  assert.equal(bounce.isBeatingRecord, true);

  // Hit left wall at x=44 (segment 2 = |44 - 956| = 912, total = 1468)
  dir.recordThrowWallHit(bounce, 44, 380, 'left');
  assert.equal(bounce.accumulatedDistance, 1468);
  assert.equal(bounce.currentSegmentDistance, 0);
  assert.equal(bounce.segments.length, 2);
  assert.equal(bounce.segments[1].distance, 912);
  assert.equal(bounce.segments[1].wall, 'left');

  // Rebound right to x=244 (segment 3 = 200, total = 1668)
  dir.updateThrowTracker(bounce, 244, 420);
  assert.equal(bounce.currentSegmentDistance, 200);
  assert.equal(bounce.totalDistance, 1668);
  assert.equal(bounce.isBeatingRecord, true);
  assert.equal(dir.finalizeThrowTracker(bounce), 1668);
  assert.equal(bounce.active, false);
});

test('Ri throw physics keeps desktop unchanged while letting mobile reach 2,000 px', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.equal(typeof dir.getThrowPhysics, 'function');

  assert.deepEqual(dir.getThrowPhysics(false), {
    maxVx: 900,
    maxVy: 600,
    vxGain: 0.7,
    vyGain: 0.5,
    wallBounce: 0.6
  });
  const mob = dir.getThrowPhysics(true);
  assert.deepEqual(mob, {
    maxVx: 1200,
    maxVy: 600,
    vxGain: 0.9,
    vyGain: 0.5,
    wallBounce: 0.9
  });

  // Simulate a max throw on a small 375x667 mobile viewport with an 88px dock
  const vw = 375;
  const vh = 667;
  const sw = 72;
  const sh = 96;
  const floorY = vh - sh - 88;
  let x = 8;
  let y = 8;
  let vx = mob.maxVx;
  let vy = -mob.maxVy;
  let bounces = 0;
  const dt = 1 / 60;
  const tracker = dir.createThrowTracker(x + sw / 2, y + sh / 2, 0);

  for (let frame = 0; frame < 6000; frame++) {
    const rdt = bounces > 0 ? dt * 1.4 : dt;
    vy += 1500 * rdt;
    x += vx * rdt;
    y += vy * rdt;
    if (x < 8) {
      x = 8;
      vx = Math.abs(vx) * mob.wallBounce;
      dir.recordThrowWallHit(tracker, 8 + sw / 2, y + sh / 2, 'left');
    }
    if (x > vw - sw - 8) {
      x = vw - sw - 8;
      vx = -Math.abs(vx) * mob.wallBounce;
      dir.recordThrowWallHit(tracker, vw - sw - 8 + sw / 2, y + sh / 2, 'right');
    }
    if (y >= floorY) {
      y = floorY;
      const impactVy = Math.abs(vy);
      if (bounces < 4 && impactVy > 95) {
        bounces += 1;
        vy = -impactVy * 0.54;
        vx *= 0.8;
      } else {
        dir.updateThrowTracker(tracker, x + sw / 2, y + sh / 2);
        dir.finalizeThrowTracker(tracker);
        break;
      }
    }
    dir.updateThrowTracker(tracker, x + sw / 2, y + sh / 2);
  }

  assert.ok(tracker.totalDistance >= 2000, `Expected mobile max throw >= 2000 px, got ${Math.round(tracker.totalDistance)} px`);
});

test('Ri karaoke screen, stand, and spotlight stay above the mobile dock/settings bar', () => {
  const RiKaraoke = require('../system/mascot/ri-karaoke.js');
  const vw = 390;
  const vh = 844;
  const sw = 48;
  const sh = 64;
  const dockTop = 756; // 88px mobile dock with Settings button
  const riY = dockTop - sh;

  const session = RiKaraoke.createSession({
    viewportWidth: vw,
    viewportHeight: vh,
    spriteWidth: sw,
    spriteHeight: sh,
    floorBottom: dockTop,
    x: 200,
    y: riY
  });

  // Check tilted screen bottom corner and stand base stay above dockTop
  const skew = 14;
  const standHeight = 28;
  const botNear = session.screenY + session.screenH;
  const botFar = session.screenY + skew + session.screenH;
  const standBase = (botNear + botFar) / 2 + standHeight;
  assert.ok(botNear <= dockTop, `Expected screen near bottom (${botNear}) <= dockTop (${dockTop})`);
  assert.ok(botFar <= dockTop, `Expected screen far bottom (${botFar}) <= dockTop (${dockTop})`);
  assert.ok(standBase <= dockTop, `Expected stand base (${standBase}) <= dockTop (${dockTop})`);

  // Capture spotlight pool ellipse drawn during render
  const ellipses = [];
  const noop = () => {};
  const ctx = {
    save: noop, restore: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, arc: noop, fill: noop, stroke: noop, fillRect: noop, fillText: noop,
    clip: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    ellipse: (cx, cy, rx, ry) => ellipses.push({ cx, cy, rx, ry })
  };
  session.elapsed = 1.5;
  RiKaraoke.renderBackdrop(ctx, session, { viewportWidth: vw, viewportHeight: vh, spriteWidth: sw, spriteHeight: sh }, 1);
  assert.equal(ellipses.length, 1);
  assert.ok(
    ellipses[0].cy + ellipses[0].ry <= dockTop,
    `Expected spotlight pool bottom (${ellipses[0].cy + ellipses[0].ry}) <= dockTop (${dockTop})`
  );
});

test('Ri predictThrowDistance matches step simulation for desktop and mobile wall-bounce throws', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.equal(typeof dir.predictThrowDistance, 'function');

  // Desktop rightward throw without wall bounce
  const desk = dir.getThrowPhysics(false);
  const deskOpts = {
    x: 120,
    y: 200,
    vx: 650,
    vy: -400,
    sw: 72,
    vw: 1920,
    floorY: 650,
    wallBounce: desk.wallBounce,
    dt: 1 / 60
  };
  const deskPred = dir.predictThrowDistance(deskOpts);
  assert.ok(deskPred > 0, `Expected positive predicted distance, got ${deskPred}`);

  // Mobile max throw with multiple wall bounces must match the simulated tracker distance exactly
  const mob = dir.getThrowPhysics(true);
  const vw = 375;
  const vh = 667;
  const sw = 72;
  const sh = 96;
  const floorY = vh - sh - 88;
  const mobPred = dir.predictThrowDistance({
    x: 8,
    y: 8,
    vx: mob.maxVx,
    vy: -mob.maxVy,
    sw: sw,
    vw: vw,
    floorY: floorY,
    wallBounce: mob.wallBounce,
    dt: 1 / 60
  });

  let x = 8;
  let y = 8;
  let vx = mob.maxVx;
  let vy = -mob.maxVy;
  let bounces = 0;
  const dt = 1 / 60;
  const tracker = dir.createThrowTracker(x + sw / 2, y + sh / 2, 0);
  for (let frame = 0; frame < 6000; frame++) {
    const rdt = bounces > 0 ? dt * 1.4 : dt;
    vy += 1500 * rdt;
    x += vx * rdt;
    y += vy * rdt;
    if (x < 8) {
      x = 8;
      vx = Math.abs(vx) * mob.wallBounce;
      dir.recordThrowWallHit(tracker, 8 + sw / 2, y + sh / 2, 'left');
    }
    if (x > vw - sw - 8) {
      x = vw - sw - 8;
      vx = -Math.abs(vx) * mob.wallBounce;
      dir.recordThrowWallHit(tracker, vw - sw - 8 + sw / 2, y + sh / 2, 'right');
    }
    if (y >= floorY) {
      y = floorY;
      const impactVy = Math.abs(vy);
      if (bounces < 4 && impactVy > 95) {
        bounces += 1;
        vy = -impactVy * 0.54;
        vx *= 0.8;
      } else {
        dir.updateThrowTracker(tracker, x + sw / 2, y + sh / 2);
        dir.finalizeThrowTracker(tracker);
        break;
      }
    }
    dir.updateThrowTracker(tracker, x + sw / 2, y + sh / 2);
  }

  assert.equal(mobPred, tracker.totalDistance);

  // Tracker starts with predictedRecord false by default
  const fresh = dir.createThrowTracker(120, 200, 500);
  assert.equal(fresh.predictedRecord, false);
  assert.equal(fresh.predictedDistance, 0);
  assert.equal(fresh.isBeatingRecord, false);
});

test('Ri dogs: golden doodle jump-catches the ball mid-air 25% of the time and returns it to Ri', () => {
  assert.equal(RiDogs.GOLDEN_JUMP_CATCH_CHANCE, 0.25);

  const riInfo = { x: 480, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: true };

  // When rng < 0.25, golden jumps near the arc, catches mid-air, lands, and returns the ball
  const catchState = RiDogs.createState();
  RiDogs.step(catchState, riInfo, 0.05, { rng: () => 0.1 });
  assert.equal(RiDogs.startFetchSession(catchState, riInfo, () => 0.1), true);
  catchState.fetch.throwsLeft = 1;

  let sawJumping = false;
  let sawMidAirCatch = false;
  let sawReturning = false;
  let sawLanded = false;
  let sawCelebrate = false;
  let maxJumpLift = 0;

  for (let i = 0; i < 400 && catchState.fetch; i++) {
    RiDogs.step(catchState, riInfo, 0.016, { rng: () => 0.1 });
    const f = catchState.fetch;
    if (!f) break;
    const golden = catchState.dogs.find((d) => d.id === 'golden');
    if (f.goldenJumpState === 'jumping') sawJumping = true;
    if (f.goldenMidAirCaught && f.catcherId === 'golden') sawMidAirCatch = true;
    if (f.phase === 'returning' && f.catcherId === 'golden') sawReturning = true;
    if (f.goldenJumpState === 'landed') sawLanded = true;
    if (f.phase === 'celebrate') sawCelebrate = true;
    if (golden && golden.hopY < maxJumpLift) maxJumpLift = golden.hopY;
  }

  assert.equal(sawJumping, true, 'golden should jump during airborne arc');
  assert.ok(maxJumpLift < -15, `expected golden to jump visibly high, got hopY=${maxJumpLift}`);
  assert.equal(sawMidAirCatch, true, 'golden should catch the ball in mid-air');
  assert.equal(sawReturning, true, 'golden should return the caught ball to Ri');
  assert.equal(sawLanded, true, 'golden should land smoothly while returning');
  assert.equal(sawCelebrate, true, 'fetch should celebrate after golden returns the ball');
  assert.equal(catchState.fetch, null, 'fetch session should complete cleanly');

  // When rng >= 0.25, golden does not trigger a jump catch
  const noCatchState = RiDogs.createState();
  RiDogs.step(noCatchState, riInfo, 0.05, { rng: () => 0.5 });
  assert.equal(RiDogs.startFetchSession(noCatchState, riInfo, () => 0.5), true);
  noCatchState.fetch.throwsLeft = 1;

  for (let i = 0; i < 500 && noCatchState.fetch; i++) {
    RiDogs.step(noCatchState, riInfo, 0.016, { rng: () => 0.5 });
    const f = noCatchState.fetch;
    if (!f) break;
    assert.equal(f.goldenJumpCatch, false, 'goldenJumpCatch should stay false when rng >= 0.25');
    assert.equal(f.goldenMidAirCaught, false, 'golden should not mid-air catch when rng >= 0.25');
  }
  assert.equal(noCatchState.fetch, null, 'normal fetch session should also finish cleanly');
});

test('Ri dogs: dogs run to landed treats before sniffing and skip fetch/play while treats are active', () => {
  const state = RiDogs.createState();
  const riInfo = { x: 100, y: 600, floorY: 600, sw: 72, vw: 1000, scale: 3, isClimbing: false, canFetch: true };
  RiDogs.step(state, riInfo, 0.05, { rng: () => 0.5 });

  const blackDog = state.dogs.find((d) => d.id === 'black');
  assert.ok(blackDog);
  blackDog.x = 120;
  state.fetchCooldown = 0;
  state.playCooldown = 0;

  const treats = [
    { dogId: 'black', x: 520, y: 687, landed: true, done: false }
  ];
  const treatRi = Object.assign({}, riInfo, { treats });

  // First few steps (accounting for 2-frame turn debounce): should run right, NOT sniff yet, and NOT start fetch/play
  RiDogs.step(state, treatRi, 0.05, { rng: () => 0.5 });
  assert.equal(state.fetch, null, 'fetch must not start while a treat is active');
  assert.equal(state.play, null, 'play must not start while a treat is active');
  assert.ok(blackDog.x > 120, 'dog should run toward treat.x');
  assert.equal(blackDog.action, 'follow', 'dog should run instead of sniffing before arriving');
  RiDogs.step(state, treatRi, 0.05, { rng: () => 0.5 });
  RiDogs.step(state, treatRi, 0.05, { rng: () => 0.5 });
  assert.equal(blackDog.facingLeft, false, 'dog should face right toward the treat');

  // Step until dog reaches the treat
  for (let i = 0; i < 400; i++) {
    RiDogs.step(state, treatRi, 0.016, { rng: () => 0.5 });
  }
  const dScale = RiDogs.getDogScale(blackDog, 3);
  const dW = RiDogs.WIDTH * dScale;
  const snoutX = blackDog.facingLeft ? (blackDog.x + 2 * dScale) : (blackDog.x + dW - 2 * dScale);
  assert.ok(Math.abs(snoutX - treats[0].x) <= 4, `snout should reach treat (snout=${snoutX}, treat=${treats[0].x})`);
  assert.equal(blackDog.action, 'sniff', 'dog should switch to sniff/eat once at the treat');
  assert.equal(blackDog.facingLeft, false, 'dog should stay facing the treat');
});

test('Ri nuggets do not open while an app window is open and stay beneath app windows', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const riCss = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri.css'), 'utf8');
  const zMatch = riCss.match(/\.ri-nugget-bubble\s*\{[^}]*z-index\s*:\s*(\d+)/);
  assert.ok(zMatch, '.ri-nugget-bubble must define a numeric z-index');
  const nuggetZ = Number(zMatch[1]);
  assert.ok(nuggetZ < 10, `expected .ri-nugget-bubble z-index (${nuggetZ}) < 10 so it stays behind #retro-win-frame and .app-win-frame`);

  require('../system/mascot/ri-director.js');
  const RiNuggetChat = require('../system/mascot/ri-nugget-chat.js');
  const dir = globalThis.RCRiDirector;

  const prevDoc = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const prevNuggets = globalThis.RCRiNuggets;

  function makeWin(opts) {
    const classes = new Set(opts.classes || []);
    return {
      hidden: Boolean(opts.hidden),
      classList: { contains: (c) => classes.has(c) },
      getBoundingClientRect: () => ({
        width: opts.width !== undefined ? opts.width : 600,
        height: opts.height !== undefined ? opts.height : 400
      })
    };
  }

  let windows = [];
  let markSeenCalls = 0;
  globalThis.document = {
    querySelectorAll: () => windows
  };
  globalThis.getComputedStyle = () => ({ display: 'flex', visibility: 'visible' });
  globalThis.RCRiNuggets = {
    isSeen: () => false,
    markSeen: () => { markSeenCalls++; }
  };

  try {
    // No windows open
    windows = [];
    assert.equal(dir.hasOpenAppWindow(), false);

    // Closed, minimized, hidden, or zero-size windows do not count as open
    windows = [
      makeWin({ classes: ['retro-win-frame', 'is-closed'] }),
      makeWin({ classes: ['app-win-frame', 'is-minimized'] }),
      makeWin({ classes: ['app-win-frame'], hidden: true }),
      makeWin({ classes: ['app-win-frame'], width: 0, height: 0 })
    ];
    assert.equal(dir.hasOpenAppWindow(), false);

    // Visible open app window blocks nugget display without marking seen
    windows = [makeWin({ classes: ['retro-win-frame', 'app-win-frame'] })];
    assert.equal(dir.hasOpenAppWindow(), true);
    assert.equal(RiNuggetChat.showNugget({ id: 'first-computer-bug', title: 'Test', summary: 'Sum', detail: 'Det' }), false);
    assert.equal(markSeenCalls, 0, 'blocked nugget must not be marked as seen');
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
    globalThis.RCRiNuggets = prevNuggets;
  }
});

test('NPCs stay behind desktop and mobile app windows unless Ri is interacting with an app', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const riCss = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri.css'), 'utf8');
  const appsCss = fs.readFileSync(path.join(__dirname, '..', 'apps.css'), 'utf8');
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');

  function getZ(css, selectorRegex, label) {
    const m = css.match(selectorRegex);
    assert.ok(m, `Expected numeric z-index for ${label}`);
    return Number(m[1]);
  }

  const riLayerZ = getZ(riCss, /\.ri-layer\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-layer');
  const riHitboxZ = getZ(riCss, /\.ri-hitbox\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-hitbox');
  const memHitboxZ = getZ(riCss, /\.ri-memory-hitbox\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-memory-hitbox');
  const nuggetZ = getZ(riCss, /\.ri-nugget-bubble\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-nugget-bubble');
  const memBubbleZ = getZ(riCss, /\.ri-memory-bubble\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-memory-bubble');
  const memConsentZ = getZ(riCss, /\.ri-memory-bubble\.is-consent\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-memory-bubble.is-consent');
  const riInteractLayerZ = getZ(riCss, /\.ri-layer\.is-app-interacting\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-layer.is-app-interacting');
  const riInteractHitboxZ = getZ(riCss, /\.ri-hitbox\.is-app-interacting\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-hitbox.is-app-interacting');

  const retroWinZ = getZ(appsCss, /#retro-win-frame\s*\{[^}]*z-index\s*:\s*(\d+)/, '#retro-win-frame');
  const appWinZ = getZ(appsCss, /\.app-win-frame\s*\{[^}]*z-index\s*:\s*(\d+)/, '.app-win-frame');
  const mobileOverlayZ = getZ(appsCss, /\.mobile-stats-overlay\s*\{[^}]*z-index\s*:\s*(\d+)/, '.mobile-stats-overlay');

  assert.ok(appWinZ >= 60, `expected .app-win-frame z-index (${appWinZ}) >= 60`);
  for (const [name, z] of [
    ['.ri-layer', riLayerZ],
    ['.ri-hitbox', riHitboxZ],
    ['.ri-memory-hitbox', memHitboxZ],
    ['.ri-nugget-bubble', nuggetZ],
    ['.ri-memory-bubble', memBubbleZ]
  ]) {
    assert.ok(z < retroWinZ, `expected ${name} (${z}) < #retro-win-frame (${retroWinZ})`);
    assert.ok(z < appWinZ, `expected ${name} (${z}) < .app-win-frame (${appWinZ})`);
    assert.ok(z < mobileOverlayZ, `expected ${name} (${z}) < .mobile-stats-overlay (${mobileOverlayZ})`);
  }
  assert.ok(memConsentZ > mobileOverlayZ, 'consent modal should stay readable above overlays');
  assert.ok(riInteractLayerZ > mobileOverlayZ, 'Ri layer must elevate above mobile overlays during app interaction');
  assert.ok(riInteractHitboxZ > riInteractLayerZ, 'Ri hitbox must stay above Ri layer during app interaction');

  // Verify pointState branch does not draw Dogs/Memory onto the elevated canvas
  const pointBranchMatch = directorJs.match(/if\s*\(pointState\)\s*\{([\s\S]*?)return;\s*\}/);
  assert.ok(pointBranchMatch, 'Expected if (pointState) branch in ri-director.js');
  assert.doesNotMatch(pointBranchMatch[1], /drawDogs\s*\(/, 'Dogs and Memory must not be drawn on elevated app-interaction canvas');
  assert.match(pointBranchMatch[1], /syncMemoryHitbox\s*\(\s*scale\s*,\s*false\s*\)/, 'Memory hitbox must be hidden during app interaction');

  // Verify Memory capture-phase pointerdown blocks .app-win-frame and .mobile-stats-overlay
  assert.match(
    directorJs,
    /beginMemoryDrag[\s\S]*?\.app-win-frame[\s\S]*?\.mobile-stats-overlay/,
    'Memory pointerdown capture handler must block clicks over .app-win-frame and .mobile-stats-overlay'
  );

  // Verify hasOpenAppWindow detects visible .mobile-stats-overlay and ignores hidden ones
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  const prevDoc = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  let lastSelector = '';
  let mockWins = [];
  globalThis.document = {
    querySelectorAll: (sel) => {
      lastSelector = sel;
      return mockWins;
    }
  };
  globalThis.getComputedStyle = () => ({ display: 'flex', visibility: 'visible' });
  try {
    mockWins = [{
      hidden: true,
      classList: { contains: () => false },
      getBoundingClientRect: () => ({ width: 390, height: 844 })
    }];
    assert.equal(dir.hasOpenAppWindow(), false);
    assert.match(lastSelector, /\.mobile-stats-overlay:not\(\[hidden\]\)/);

    mockWins = [{
      hidden: false,
      classList: { contains: () => false },
      getBoundingClientRect: () => ({ width: 390, height: 844 })
    }];
    assert.equal(dir.hasOpenAppWindow(), true);
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test('Ri sprites include windowPerch (arms draped over pane) and windowJump animations', () => {
  assert.ok(Array.isArray(RiSprites.ANIMATIONS.windowPerch), 'windowPerch animation missing');
  assert.ok(RiSprites.ANIMATIONS.windowPerch.length >= 2, 'windowPerch should include neutral and blink frames');
  assert.ok(Array.isArray(RiSprites.ANIMATIONS.windowJump), 'windowJump animation missing');
  assert.ok(RiSprites.ANIMATIONS.windowJump.length >= 1, 'windowJump should have at least one frame');

  // Verify both gloved arms appear around the top windowpane edge (rows 20..22) and lower rows stay clear
  const perch = RiSprites.ANIMATIONS.windowPerch[0];
  assert.match(perch[20], /www.*www/, 'expected both gloved hands over the windowpane on row 20');
  assert.match(perch[21], /www.*www/, 'expected both gloved hands over the windowpane on row 21');
  for (let r = 23; r < RiSprites.HEIGHT; r++) {
    assert.equal(perch[r], '.'.repeat(RiSprites.WIDTH), `expected row ${r} below windowpane edge to be transparent`);
  }
});

test('Ri director exposes focused-window detection and perch target positioning', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.equal(typeof dir.getFocusedAppWindow, 'function');
  assert.equal(typeof dir.computeWindowPerchTarget, 'function');

  const prevDoc = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const winLow = {
    hidden: false,
    style: { zIndex: '65' },
    classList: { contains: () => false },
    getBoundingClientRect: () => ({ left: 40, top: 80, right: 540, width: 500, height: 350 }),
    getAttribute: (k) => (k === 'data-app-slug' ? 'calendar' : ''),
    querySelector: () => ({ textContent: 'Calendar' })
  };
  const winHigh = {
    hidden: false,
    style: { zIndex: '72' },
    classList: { contains: () => false },
    getBoundingClientRect: () => ({ left: 100, top: 90, right: 700, width: 600, height: 420 }),
    getAttribute: (k) => (k === 'data-app-slug' ? 'paint' : ''),
    querySelector: () => ({ textContent: 'Paint' })
  };
  globalThis.document = {
    querySelectorAll: () => [winLow, winHigh]
  };
  globalThis.getComputedStyle = (el) => ({ display: 'flex', visibility: 'visible', zIndex: el.style.zIndex });

  try {
    const focused = dir.getFocusedAppWindow();
    assert.ok(focused);
    assert.equal(focused.slug, 'paint');
    assert.equal(focused.title, 'Paint');
    assert.equal(focused.frame, winHigh);

    const pos = dir.computeWindowPerchTarget(focused.rect, 72, 96, 3);
    assert.ok(pos.x >= 100 && pos.x <= 700 - 72 - 120, `perch x=${pos.x} should sit clear of window controls`);
    assert.equal(pos.y, 90 - 19 * 3, 'perch y should align draped gloves over the top windowpane edge');
  } finally {
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGetComputedStyle;
  }
});

test('RCRiTutorial.parseTutorialJson normalizes object and JSON string inputs', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const sample = {
    appSummary: 'A local client-side tool for testing.',
    pieces: [
      {
        name: 'Core Engine',
        summary: 'Processes inputs deterministically.',
        blackboardText: 'Professor Ri explains the pipeline.',
        blackboardDiagram: '[Input] -> [Engine] -> [Output]',
        architectureDiagram: {
          nodes: [
            { icon: 'file', label: 'Input', sub: 'raw text' },
            { icon: 'cpu', label: 'Engine', sub: 'validate' },
            { icon: 'export', label: 'Output', sub: 'clean JSON' }
          ]
        },
        codeExample: {
          file: 'apps/example/engine.js',
          code: 'const out = processInput(raw);\nreturn out;'
        },
        companyExamples: [
          { company: 'Stripe', app: 'Stripe Workbench', detail: 'Uses deterministic validation layers.', url: 'https://dashboard.stripe.com' },
          { company: 'Cloudflare', app: 'Cloudflare Workers', detail: 'Isolates edge transforms cleanly.', url: 'javascript:alert(1)' }
        ],
        selector: '#source-editor, #panel-editor',
        anchor: { x: 120, y: -10 },
        tourSpot: 'Split-Pane Editor'
      }
    ]
  };

  const parsed = RiTutorial.parseTutorialJson(sample);
  assert.match(parsed.appSummary, /local client-side tool/);
  assert.equal(parsed.pieces.length, 1);
  assert.equal(parsed.pieces[0].index, 1);
  assert.equal(parsed.pieces[0].name, 'Core Engine');
  assert.match(parsed.pieces[0].summary, /deterministically/);
  assert.match(parsed.pieces[0].blackboardText, /pipeline/);
  assert.equal(parsed.pieces[0].blackboardDiagram, '[Input] -> [Engine] -> [Output]');
  assert.equal(parsed.pieces[0].architectureDiagram.nodes.length, 3);
  assert.equal(parsed.pieces[0].architectureDiagram.nodes[0].icon, 'file');
  assert.equal(parsed.pieces[0].architectureDiagram.nodes[1].sub, 'validate');
  assert.equal(parsed.pieces[0].codeExample.file, 'apps/example/engine.js');
  assert.match(parsed.pieces[0].codeExample.code, /processInput/);
  assert.equal(parsed.pieces[0].companyExamples.length, 2);
  assert.equal(parsed.pieces[0].companyExamples[0].company, 'Stripe');
  assert.equal(parsed.pieces[0].companyExamples[0].app, 'Stripe Workbench');
  assert.equal(parsed.pieces[0].companyExamples[0].url, 'https://dashboard.stripe.com');
  assert.equal(parsed.pieces[0].companyExamples[1].company, 'Cloudflare');
  assert.equal(parsed.pieces[0].companyExamples[1].app, 'Cloudflare Workers');
  assert.equal(parsed.pieces[0].companyExamples[1].url, '');
  assert.equal(parsed.pieces[0].selector, '#source-editor, #panel-editor');
  assert.deepEqual(parsed.pieces[0].anchor, { x: 100, y: 0 });
  assert.equal(parsed.pieces[0].tourSpot, 'Split-Pane Editor');

  const fromString = RiTutorial.parseTutorialJson('\uFEFF' + JSON.stringify(sample));
  assert.deepEqual(fromString, parsed);
});

test('RCRiTutorial.buildDiagramNodesFromAscii infers icon nodes from legacy diagrams', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.ok(Array.isArray(RiTutorial.ARCH_ICON_KEYS) && RiTutorial.ARCH_ICON_KEYS.length >= 20);
  const nodes = RiTutorial.buildDiagramNodesFromAscii('[Web Worker] -> [Web Crypto] -> [IndexedDB] -> [ZIP Export]');
  assert.equal(nodes.length, 4);
  assert.equal(nodes[0].icon, 'worker');
  assert.equal(nodes[1].icon, 'lock');
  assert.equal(nodes[2].icon, 'database');
  assert.equal(nodes[3].icon, 'zip');
});

test('all 28 apps have a valid tutorial.json for Professor Ri and no legacy markdown plan', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);

  const appsIndex = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps-index.json'), 'utf8'));
  const apps = appsIndex.apps.map((a) => a.slug);
  assert.ok(apps.includes('npc-studio'), 'expected npc-studio in apps-index.json');
  assert.ok(apps.includes('programming'), 'expected programming in apps-index.json');
  assert.equal(apps.length, 28, `expected 28 apps in apps-index.json, got ${apps.length}`);

  const appsDir = path.join(__dirname, '..');
  for (const slug of apps) {
    const legacyPath = path.join(appsDir, slug, 'tutorialimplementationplan.md');
    assert.equal(fs.existsSync(legacyPath), false, `unexpected legacy ${slug}/tutorialimplementationplan.md`);
    const filePath = path.join(appsDir, slug, 'tutorial.json');
    assert.ok(fs.existsSync(filePath), `missing ${slug}/tutorial.json`);
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = RiTutorial.parseTutorialJson(raw);
    assert.ok(parsed.appSummary.length >= 20, `${slug}: missing appSummary`);
    assert.ok(parsed.pieces.length >= 4, `${slug}: expected >= 4 pieces, got ${parsed.pieces.length}`);
    for (const p of parsed.pieces) {
      assert.ok(p.summary.length >= 15, `${slug} piece ${p.index}: missing summary`);
      assert.ok(p.blackboardText.length >= 15, `${slug} piece ${p.index}: missing blackboard lesson`);
      assert.ok(p.blackboardDiagram.length >= 5, `${slug} piece ${p.index}: missing blackboard diagram`);
      assert.ok(p.architectureDiagram.nodes.length >= 2, `${slug} piece ${p.index}: expected >= 2 architectureDiagram nodes`);
      for (const node of p.architectureDiagram.nodes) {
        assert.ok(validIcons.has(node.icon), `${slug} piece ${p.index}: invalid arch icon "${node.icon}"`);
        assert.ok(node.label.length > 0, `${slug} piece ${p.index}: empty arch node label`);
      }
      assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `${slug} piece ${p.index}: codeExample.file must end with .js`);
      assert.ok(p.codeExample.code.length >= 15, `${slug} piece ${p.index}: codeExample.code missing or too short`);
      assert.ok(p.companyExamples.length >= 2, `${slug} piece ${p.index}: expected >= 2 company examples`);
      for (const ex of p.companyExamples) {
        assert.ok(ex.company.length > 0, `${slug} piece ${p.index}: companyExample missing company`);
        assert.ok(ex.app.length > 0, `${slug} piece ${p.index}: companyExample missing app`);
        assert.ok(ex.detail.length > 0, `${slug} piece ${p.index}: companyExample missing detail`);
        assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `${slug} piece ${p.index}: companyExample missing valid https:// url for ${ex.company}`);
      }
    }
  }
});

test('Ri window perch physics dead-hang sways opposite to window drag and damps back to rest', () => {
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;
  assert.equal(typeof dir.stepWindowPerchPhysics, 'function');

  const st = {
    winVx: 0,
    winVy: 0,
    dragging: false,
    bodyTilt: 0,
    bodyV: 0,
    lArmA: 0,
    lArmV: 0,
    rArmA: 0,
    rArmV: 0
  };

  // Drag window quickly to the right -> hanging hands lag left (negative angle)
  for (let i = 0; i < 10; i++) {
    dir.stepWindowPerchPhysics(st, 16, 0, 1 / 60, true);
  }
  assert.equal(st.dragging, true);
  assert.ok(st.lArmA < -0.05, `expected left hand to trail left (< -0.05), got ${st.lArmA}`);
  assert.ok(st.rArmA < -0.05, `expected right hand to trail left (< -0.05), got ${st.rArmA}`);
  assert.ok(st.bodyTilt < 0, `expected subtle body tilt trailing drag, got ${st.bodyTilt}`);

  // Drag window quickly to the left -> hanging hands lag right (positive angle)
  for (let i = 0; i < 30; i++) {
    dir.stepWindowPerchPhysics(st, -18, 0, 1 / 60, true);
  }
  assert.ok(st.lArmA > 0.05, `expected left hand to trail right (> 0.05), got ${st.lArmA}`);
  assert.ok(st.rArmA > 0.05, `expected right hand to trail right (> 0.05), got ${st.rArmA}`);

  // Release window drag -> sway damps smoothly toward 0
  for (let i = 0; i < 240; i++) {
    dir.stepWindowPerchPhysics(st, 0, 0, 1 / 60, false);
  }
  assert.equal(st.dragging, false);
  assert.ok(Math.abs(st.lArmA) < 0.05, `expected left hand to damp near 0, got ${st.lArmA}`);
  assert.ok(Math.abs(st.rArmA) < 0.05, `expected right hand to damp near 0, got ${st.rArmA}`);
});

test('RCRiRender.drawWindowPerchMascot draws Ri above titlebar and both gloved hands below it', () => {
  require('../system/mascot/ri-render.js');
  const RiRender = globalThis.RCRiRender;
  assert.equal(typeof RiRender.drawWindowPerchMascot, 'function');

  const rects = [];
  let rotations = 0;
  let tx = 0;
  let ty = 0;
  const stack = [];
  const ctx = {
    fillStyle: '',
    save() { stack.push({ tx, ty }); },
    restore() {
      const s = stack.pop();
      if (s) { tx = s.tx; ty = s.ty; }
    },
    translate(dx, dy) { tx += dx; ty += dy; },
    rotate(a) { if (Math.abs(a) > 0.001) rotations += 1; },
    fillRect(x, y, w, h) {
      rects.push({ x: tx + x, y: ty + y, w, h, fill: this.fillStyle });
    }
  };

  const x = 200;
  const titlebarTop = 120;
  const titlebarBottom = 152;
  const scale = 3;
  const y = titlebarTop - 19 * scale;

  RiRender.drawWindowPerchMascot(ctx, RiSprites.ANIMATIONS.windowPerch[0], x, y, scale, {
    titlebarTop,
    titlebarBottom,
    bodyTilt: -0.1,
    lArmAngle: -0.45,
    rArmAngle: -0.42,
    dragging: true
  });

  const aboveHead = rects.some((r) => r.y < titlebarTop && r.fill === '#6b3fa0');
  const glovesOverBar = rects.filter((r) => r.y > titlebarTop && r.fill === '#f4f4f8');
  assert.ok(aboveHead, 'expected Ri hexagon head pixels above the window bar');
  assert.ok(glovesOverBar.length >= 2, `expected both white-gloved hands draped over the top of the window bar (${titlebarTop})`);
  for (const g of glovesOverBar) {
    assert.ok(
      g.y + g.h <= titlebarTop + 8 * scale,
      `expected proportional short arms over the top of the bar (got bottom=${g.y + g.h}, max=${titlebarTop + 8 * scale})`
    );
  }
  const gloveXs = glovesOverBar.map((r) => r.x);
  assert.ok(
    Math.max(...gloveXs) - Math.min(...gloveXs) >= 12 * scale,
    `expected left and right hanging gloves wide apart outside torso (spread=${Math.max(...gloveXs) - Math.min(...gloveXs)})`
  );
  assert.ok(rotations >= 3, 'expected body tilt and both hanging hands to rotate during sway');
});

test('Dogs and Memory stay visible on background layer while Ri perches on dedicated foreground layer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const riCss = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri.css'), 'utf8');
  const appsCss = fs.readFileSync(path.join(__dirname, '..', 'apps.css'), 'utf8');
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');

  function getZ(css, selectorRegex, label) {
    const m = css.match(selectorRegex);
    assert.ok(m, `Expected numeric z-index for ${label}`);
    return Number(m[1]);
  }

  const riLayerZ = getZ(riCss, /\.ri-layer\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-layer');
  const riPerchLayerZ = getZ(riCss, /\.ri-perch-layer\s*\{[^}]*z-index\s*:\s*(\d+)/, '.ri-perch-layer');
  const appWinZ = getZ(appsCss, /\.app-win-frame\s*\{[^}]*z-index\s*:\s*(\d+)/, '.app-win-frame');
  const mobileOverlayZ = getZ(appsCss, /\.mobile-stats-overlay\s*\{[^}]*z-index\s*:\s*(\d+)/, '.mobile-stats-overlay');

  assert.ok(riLayerZ < appWinZ, 'background #ri-layer must remain behind app windows');
  assert.ok(riPerchLayerZ > mobileOverlayZ, 'foreground #ri-perch-layer must render above app windows');

  assert.match(
    directorJs,
    /desktopCanvas\.classList\.toggle\(\s*'is-app-interacting'\s*,\s*Boolean\(pointState\)\s*\)/,
    'desktopCanvas must only elevate during pointState so dogs & Memory stay behind windows while Ri perches'
  );
  assert.match(
    directorJs,
    /drawWindowPerchMascot\(\s*pCtx\s*,/,
    'perched Ri must render onto the dedicated foreground perchCtx'
  );
  assert.match(
    directorJs,
    /perchCanvas\.id\s*=\s*'ri-perch-layer'/,
    'ri-director.js must create #ri-perch-layer'
  );
  assert.match(
    directorJs,
    /var pCtx = perchCtx \|\| desktopCtx;[\s\S]*?drawDogs\([\s\S]*?stepAndDrawMemory\(/,
    'window perch branch must keep stepping and drawing dogs and Memory on background layer'
  );
});

test('main Ri mascot stays hidden whenever Professor Ri teaching mode is open', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');

  assert.match(
    directorJs,
    /function isTutorialOpen\(\)[\s\S]*?RCRiTutorial\.isOpen\(\)/,
    'ri-director.js must define isTutorialOpen() backed by RCRiTutorial.isOpen()'
  );
  assert.match(
    directorJs,
    /function canStartClimb\(\)[\s\S]*?if \(isTutorialOpen\(\)\) return false;/,
    'canStartClimb() must block climbs while teaching mode is active'
  );
  const stepIdx = directorJs.indexOf('function stepDesktop(dt)');
  const guardIdx = directorJs.indexOf('if (isTutorialOpen()) {', stepIdx);
  const ragdollIdx = directorJs.indexOf('if (ragdollState &&', stepIdx);
  const perchIdx = directorJs.indexOf('if (!windowPerchState || windowPerchState.frame !== focusedWin.frame)', stepIdx);
  assert.ok(stepIdx >= 0 && guardIdx > stepIdx, 'stepDesktop must guard on isTutorialOpen()');
  assert.ok(guardIdx < ragdollIdx && guardIdx < perchIdx, 'isTutorialOpen() guard must run before ragdoll, karaoke, point, perch, and roam branches');
  assert.doesNotMatch(
    directorJs,
    /activeTourSlug\s*===\s*focusedWin\.slug/,
    'ri-director.js must not restrict tutorial hiding only to the same focused window slug'
  );

  // Confirm finishClose() marks activeState.open = false before restoring the window perch.
  const finishCloseIdx = tutorialJs.indexOf('function finishClose()');
  const openFalseIdx = tutorialJs.indexOf('activeState.open = false;', finishCloseIdx);
  const restoreIdx = tutorialJs.indexOf('restoreWindowPerch(', finishCloseIdx);
  assert.ok(finishCloseIdx >= 0 && openFalseIdx > finishCloseIdx && restoreIdx > openFalseIdx);
});

test('Ri stays off a dismissed window until it is moved or another window is focused', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  require('../system/mascot/ri-director.js');
  const dir = globalThis.RCRiDirector;

  assert.equal(typeof dir.createDismissedWindowPerch, 'function');
  assert.equal(typeof dir.shouldBlockWindowPerch, 'function');
  assert.equal(typeof dir.shouldClearDismissedWindowOnFocus, 'function');

  // Captures { frame, left, top } from getBoundingClientRect()
  const frameA = {
    getBoundingClientRect: () => ({ left: 120, top: 80 })
  };
  const frameB = {
    getBoundingClientRect: () => ({ left: 300, top: 140 })
  };
  const dismissed = dir.createDismissedWindowPerch({
    frame: frameA,
    prevRectLeft: 50,
    prevRectTop: 40
  });
  assert.deepEqual(dismissed, { frame: frameA, left: 120, top: 80 });

  // Falls back to prevRectLeft/prevRectTop when getBoundingClientRect is unavailable
  const frameNoRect = {};
  assert.deepEqual(
    dir.createDismissedWindowPerch({ frame: frameNoRect, prevRectLeft: 42, prevRectTop: 64 }),
    { frame: frameNoRect, left: 42, top: 64 }
  );
  assert.equal(dir.createDismissedWindowPerch(null), null);

  // Blocks the same window at the same position (or within <= 1px jitter)
  assert.equal(dir.shouldBlockWindowPerch(dismissed, { frame: frameA, rect: { left: 120, top: 80 } }), true);
  assert.equal(dir.shouldBlockWindowPerch(dismissed, { frame: frameA, rect: { left: 121, top: 79 } }), true);

  // Unblocks when the window is moved (> 1px horizontally or vertically)
  assert.equal(dir.shouldBlockWindowPerch(dismissed, { frame: frameA, rect: { left: 122, top: 80 } }), false);
  assert.equal(dir.shouldBlockWindowPerch(dismissed, { frame: frameA, rect: { left: 120, top: 82 } }), false);

  // Unblocks when a different window is focused
  assert.equal(dir.shouldBlockWindowPerch(dismissed, { frame: frameB, rect: { left: 300, top: 140 } }), false);
  assert.equal(dir.shouldBlockWindowPerch(null, { frame: frameA, rect: { left: 120, top: 80 } }), false);

  // Does not clear on desktop background click or re-focusing the same window
  assert.equal(dir.shouldClearDismissedWindowOnFocus(dismissed, { key: null, slug: null, frame: null }), false);
  assert.equal(dir.shouldClearDismissedWindowOnFocus(dismissed, { key: 'paint', slug: 'paint', frame: frameA }), false);

  // Clears when focusing another app window or the main 'apps' window
  assert.equal(dir.shouldClearDismissedWindowOnFocus(dismissed, { key: 'calendar', slug: 'calendar', frame: frameB }), true);
  assert.equal(dir.shouldClearDismissedWindowOnFocus(dismissed, { key: 'apps', slug: null, frame: null }), true);

  // Static check: ri-director.js records, enforces, and clears dismissedWindowPerch
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');
  assert.match(
    directorJs,
    /dismissedWindowPerch\s*=\s*createDismissedWindowPerch\(windowPerchState\)/,
    'dragging Ri off a perched window must record dismissedWindowPerch'
  );
  assert.match(
    directorJs,
    /if\s*\(shouldBlockWindowPerch\(dismissedWindowPerch,\s*focusedWin\)\)/,
    'stepDesktop must check shouldBlockWindowPerch before re-perching'
  );
  assert.match(
    directorJs,
    /if\s*\(shouldClearDismissedWindowOnFocus\(dismissedWindowPerch,\s*detail\)\)/,
    'carnsi:window-focus-changed must clear dismissal only when another window is focused'
  );
});

test('RCRiTutorial.parseTutorialJson handles selector, anchor, fallback anchor, and tourSpot', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const sample = {
    appSummary: 'Sample client-side app for target parsing.',
    pieces: [
      {
        name: 'Editor Pane',
        summary: 'Edits structured text locally.',
        blackboardText: 'Explains the edit loop.',
        blackboardDiagram: '[Input] -> [Preview]',
        companyExamples: [
          { company: 'GitHub', detail: 'Parses markdown safely.' },
          { company: 'Stripe', detail: 'Renders docs deterministically.' }
        ],
        selector: '#source-editor, #panel-editor',
        anchor: { x: 25, y: 52 },
        tourSpot: 'Split-Pane Editor'
      },
      {
        name: 'Fallback Anchor Pane',
        summary: 'Uses default anchor coordinates when omitted.',
        blackboardText: 'Verifies fallback anchor behavior.',
        selector: '#fallback',
        tourSpot: 'Fallback'
      }
    ]
  };

  const parsed = RiTutorial.parseTutorialJson(sample);
  assert.equal(parsed.pieces.length, 2);
  assert.equal(parsed.pieces[0].selector, '#source-editor, #panel-editor');
  assert.deepEqual(parsed.pieces[0].anchor, { x: 25, y: 52 });
  assert.equal(parsed.pieces[0].tourSpot, 'Split-Pane Editor');
  assert.equal(parsed.pieces[1].index, 2);
  assert.ok(parsed.pieces[1].anchor.x >= 0 && parsed.pieces[1].anchor.x <= 100);
  assert.ok(parsed.pieces[1].anchor.y >= 0 && parsed.pieces[1].anchor.y <= 100);
});

test('all 28 tutorial.json files have valid targets and real DOM selectors', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  const appsIndex = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps-index.json'), 'utf8'));
  const apps = appsIndex.apps.map((a) => a.slug);
  assert.equal(apps.length, 28, `expected 28 apps in apps-index.json, got ${apps.length}`);

  const appsDir = path.join(__dirname, '..');
  for (const slug of apps) {
    const planPath = path.join(appsDir, slug, 'tutorial.json');
    const htmlPath = path.join(appsDir, slug, 'index.html');
    const raw = fs.readFileSync(planPath, 'utf8');
    const html = fs.readFileSync(htmlPath, 'utf8');

    const parsed = RiTutorial.parseTutorialJson(raw);
    assert.ok(parsed.pieces.length >= 4, `${slug}: expected >= 4 pieces`);
    for (const p of parsed.pieces) {
      assert.ok(p.selector && p.selector.length > 0, `${slug} piece ${p.index}: missing selector`);
      assert.ok(p.tourSpot && p.tourSpot.length > 0, `${slug} piece ${p.index}: missing tourSpot`);
      assert.ok(
        p.anchor && p.anchor.x >= 0 && p.anchor.x <= 100 && p.anchor.y >= 0 && p.anchor.y <= 100,
        `${slug} piece ${p.index}: invalid anchor`
      );
      const ids = [...p.selector.matchAll(/#([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
      assert.ok(ids.length >= 1, `${slug} piece ${p.index}: selector should include at least one #id`);
      const anyExists = ids.some((id) => html.includes(`id="${id}"`));
      assert.ok(anyExists, `${slug} piece ${p.index}: none of [${ids.join(', ')}] found in index.html`);
    }
  }
});

test('RCRiTutorial.computeMascotSpot keeps Ri inside window bounds and avoids overlapping target', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const ow = 800;
  const oh = 500;
  const mw = 72;
  const mh = 96;

  // Center target -> Ri stands adjacent without overlapping
  const target = { x: 260, y: 180, w: 180, h: 100 };
  const spot = RiTutorial.computeMascotSpot(ow, oh, target, mw, mh);
  assert.ok(spot.x >= 8 && spot.x <= ow - mw - 8, `x=${spot.x} out of bounds`);
  assert.ok(spot.y >= 18 && spot.y <= oh - mh - 40, `y=${spot.y} out of bounds`);
  const overlapsX = spot.x < target.x + target.w && spot.x + mw > target.x;
  const overlapsY = spot.y < target.y + target.h && spot.y + mh > target.y;
  assert.equal(overlapsX && overlapsY, false, 'expected mascot spot not to overlap center target');
  assert.equal(spot.facingLeft, true, 'standing to the right of target should face left toward target');

  // Target against right edge -> Ri moves to the left side facing right
  const rightTarget = { x: 640, y: 200, w: 140, h: 90 };
  const leftSpot = RiTutorial.computeMascotSpot(ow, oh, rightTarget, mw, mh);
  assert.ok(leftSpot.x + mw <= rightTarget.x, 'expected Ri to stand left of right-edge target');
  assert.equal(leftSpot.facingLeft, false, 'standing to the left should face right toward target');
});

test('RCRiTutorial.drawWalkingProfessorRi renders glasses, mortarboard teacher cap, and chalk pointer', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const fills = new Set();
  const strokes = new Set();
  let lines = 0;

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() { lines += 1; },
    arc() {},
    ellipse() {},
    setLineDash() {},
    fill() { fills.add(String(this.fillStyle)); },
    stroke() { strokes.add(String(this.strokeStyle)); },
    fillRect() { fills.add(String(this.fillStyle)); }
  };

  RiTutorial.drawWalkingProfessorRi(ctx, {
    x: 120,
    y: 140,
    scale: 3,
    mode: 'point',
    flipX: false,
    phase: 0.4,
    pointerTarget: { x: 320, y: 180 }
  });

  assert.ok(fills.has('#a6e3ff'), 'expected teacher glasses lens fill (#a6e3ff)');
  assert.ok(fills.has('#0e0e15'), 'expected mortarboard teacher cap fill (#0e0e15)');
  assert.ok(fills.has('#f1c40f'), 'expected gold tassel/button fill (#f1c40f)');
  assert.ok(strokes.has('#d4a373'), 'expected wooden chalk pointer stroke (#d4a373)');
  assert.ok(lines >= 2, 'expected chalk pointer lines when pointing at a target');
});

test('ri-tutorial.js provides <, list (numbered breakdown), and > icon buttons with zero innerHTML', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must never use innerHTML');
  assert.match(tutorialJs, /ri-tour-prev/, 'must render previous (<) icon button');
  assert.match(tutorialJs, /ri-tour-list-btn/, 'must render list icon button');
  assert.match(tutorialJs, /ri-tour-next/, 'must render next (>) icon button');
  assert.match(tutorialJs, /ri-tour-num-badge/, 'list breakdown must display numbered badges');
  assert.match(tutorialJs, /ri-tour-breakdown/, 'list popover must contain numbered breakdown list');
  assert.match(directorJs, /isTutorialOpen\(\)/, 'ri-director.js must hide main Ri while in-window tutorial is active');
});

test('RCRiTutorial.computePointerTarget aims at the facing edge/interior of targetRect', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.computePointerTarget, 'function');

  const wideTarget = { x: 200, y: 120, w: 300, h: 120 };
  // Hand to the left of target -> aims at left edge inset (+8), not dead center (350)
  const fromLeft = RiTutorial.computePointerTarget(140, 180, wideTarget);
  assert.equal(fromLeft.x, 208);
  assert.equal(fromLeft.y, 180);

  // Hand to the right of target -> aims at right edge inset (-8)
  const fromRight = RiTutorial.computePointerTarget(560, 175, wideTarget);
  assert.equal(fromRight.x, 492);
  assert.equal(fromRight.y, 175);

  // Hand above target -> aims at top edge inset (+8)
  const fromAbove = RiTutorial.computePointerTarget(300, 50, wideTarget);
  assert.equal(fromAbove.x, 300);
  assert.equal(fromAbove.y, 128);

  // Small target -> stays strictly inside targetRect
  const tiny = { x: 100, y: 100, w: 16, h: 16 };
  const fromLeftTiny = RiTutorial.computePointerTarget(40, 108, tiny);
  assert.ok(fromLeftTiny.x >= tiny.x && fromLeftTiny.x <= tiny.x + tiny.w);
  assert.ok(fromLeftTiny.y >= tiny.y && fromLeftTiny.y <= tiny.y + tiny.h);
});

test('RCRiTutorial.computeMascotSpot reserves horizontal margin for the 124px control bar', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const ow = 600;
  const oh = 420;
  const mw = 48; // scale 2
  const mh = 64;
  // Required half-overflow beyond mascot width so the 124px toolbar never clips: ceil((124-48)/2)+6 = 44
  const expectedPad = 44;

  const farLeftTarget = { x: 8, y: 180, w: 50, h: 40 };
  const spotRight = RiTutorial.computeMascotSpot(ow, oh, farLeftTarget, mw, mh);
  assert.ok(spotRight.x >= expectedPad, `x=${spotRight.x} should be >= ${expectedPad} so toolbar doesn't clip left`);

  const farRightTarget = { x: ow - 58, y: 180, w: 50, h: 40 };
  const spotLeft = RiTutorial.computeMascotSpot(ow, oh, farRightTarget, mw, mh);
  assert.ok(spotLeft.x + mw <= ow - expectedPad, `right=${spotLeft.x + mw} should be <= ${ow - expectedPad} so toolbar doesn't clip right`);

  const edgeTarget = { x: 20, y: 20, w: ow - 40, h: 40 };
  const spotEdge = RiTutorial.computeMascotSpot(ow, oh, edgeTarget, mw, mh);
  assert.ok(spotEdge.x >= expectedPad && spotEdge.x + mw <= ow - expectedPad);
});

test('all 24 tutorial plans have at least one non-hidden selector element per piece', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  const apps = [
    'agent-context-studio', 'amazon-returns', 'c2pa-verifier', 'calendar',
    'dashboard-design', 'education', 'general-design', 'har-analyzer',
    'icon-design', 'local-media-studio', 'local-sql-bench', 'music-player',
    'npc-studio', 'nugget', 'paint', 'passkey-lab', 'password-manager', 'pinball',
    'rc-travel', 'rc-typing', 'solitaire', 'testing', 'to-do-list',
    'website-design'
  ];

  const appsDir = path.join(__dirname, '..');
  for (const slug of apps) {
    const raw = fs.readFileSync(path.join(appsDir, slug, 'tutorial.json'), 'utf8');
    const html = fs.readFileSync(path.join(appsDir, slug, 'index.html'), 'utf8');
    const parsed = RiTutorial.parseTutorialJson(raw);
    for (const p of parsed.pieces) {
      const tokens = p.selector.split(',').map((t) => t.trim()).filter(Boolean);
      let hasVisible = false;
      for (const tok of tokens) {
        let re = null;
        if (/^#([a-zA-Z0-9_-]+)$/.test(tok)) {
          const id = tok.slice(1);
          re = new RegExp(`<[^>]*\\bid="${id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}"[^>]*>`, 'i');
        } else if (/^([a-z0-9]+)\.([a-zA-Z0-9_-]+)$/.test(tok)) {
          const [tag, cls] = tok.split('.');
          re = new RegExp(`<${tag}[^>]*\\bclass="[^"]*\\b${cls}\\b[^"]*"[^>]*>`, 'i');
        }
        assert.ok(re, `${slug} piece ${p.index}: unsupported selector token "${tok}"`);
        const match = html.match(re);
        assert.ok(match, `${slug} piece ${p.index}: token "${tok}" not found in index.html`);
        if (!/\bhidden\b/i.test(match[0])) {
          hasVisible = true;
        }
      }
      assert.ok(hasVisible, `${slug} piece ${p.index}: no non-hidden element in "${p.selector}"`);
    }
  }
});

test('RCRiTutorial.computeSomersaultPose vaults upward with >= 2 full flips to the window edge', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.computeSomersaultPose, 'function');

  const start = RiTutorial.computeSomersaultPose(120, 260, 480, -36, 0, 2);
  assert.equal(start.x, 120);
  assert.equal(start.y, 260);
  assert.equal(start.spinAngle, 0);
  assert.equal(start.facingLeft, false);

  const midFlip = RiTutorial.computeSomersaultPose(120, 260, 480, -36, 0.25, 2);
  const linearY = 260 + (-36 - 260) * 0.25;
  assert.ok(midFlip.y < linearY - 20, `expected upward somersault hop (y=${midFlip.y}, linear=${linearY})`);
  assert.ok(Math.abs(midFlip.spinAngle) > Math.PI * 0.9);

  const end = RiTutorial.computeSomersaultPose(120, 260, 480, -36, 1, 2);
  assert.equal(end.x, 480);
  assert.equal(end.y, -36);
  assert.ok(Math.abs(end.spinAngle) >= Math.PI * 4 - 0.001, `expected >= 2 full 360° flips, got ${end.spinAngle}`);

  // Moving left spins counter-clockwise with facingLeft=true
  const endLeft = RiTutorial.computeSomersaultPose(480, 260, 80, -36, 1, 3);
  assert.equal(endLeft.facingLeft, true);
  assert.ok(endLeft.spinAngle <= -Math.PI * 6 + 0.001, `expected negative 3-flip spinAngle, got ${endLeft.spinAngle}`);

  // Single slower 360° flip
  const singleMid = RiTutorial.computeSomersaultPose(100, 260, 420, -36, 0.5, 1);
  const singleLinearY = 260 + (-36 - 260) * 0.5;
  assert.ok(singleMid.y < singleLinearY - 20, `expected upward hop at p=0.5 (y=${singleMid.y}, linear=${singleLinearY})`);
  assert.ok(Math.abs(Math.abs(singleMid.spinAngle) - Math.PI) < 0.001, `expected PI rotation at p=0.5, got ${singleMid.spinAngle}`);
  const singleEnd = RiTutorial.computeSomersaultPose(100, 260, 420, -36, 1, 1);
  assert.ok(Math.abs(Math.abs(singleEnd.spinAngle) - Math.PI * 2) < 0.001, `expected 2*PI rotation at p=1, got ${singleEnd.spinAngle}`);
});

test('RCRiTutorial.drawWalkingProfessorRi rotates canvas and keeps glasses + mortarboard during somersault', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const fills = new Set();
  const rotations = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate(a) { rotations.push(a); },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() { fills.add(String(this.fillStyle)); },
    stroke() {},
    fillRect() { fills.add(String(this.fillStyle)); }
  };

  RiTutorial.drawWalkingProfessorRi(ctx, {
    x: 220,
    y: 160,
    scale: 3,
    mode: 'somersault',
    flipX: false,
    phase: 0.5,
    spinAngle: Math.PI * 1.5
  });

  assert.ok(rotations.some((a) => Math.abs(a - Math.PI * 1.5) < 0.001), 'expected ctx.rotate to apply spinAngle during somersault');
  assert.ok(fills.has('#a6e3ff'), 'expected teacher glasses (#a6e3ff) during somersault');
  assert.ok(fills.has('#0e0e15'), 'expected mortarboard cap (#0e0e15) during somersault');
  assert.ok(fills.has('#f1c40f'), 'expected gold tassel (#f1c40f) during somersault');
});

test('RCRiTutorial.computeEntryJumpPose leaps off title bar, arcs down, cushions, and lands cleanly', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.computeEntryJumpPose, 'function');

  const start = RiTutorial.computeEntryJumpPose(420, -36, 180, 200, 0);
  assert.equal(start.x, 420);
  assert.equal(start.y, -36);
  assert.equal(start.squash, 0);
  assert.equal(start.landed, false);
  assert.equal(start.facingLeft, true);

  const earlyArc = RiTutorial.computeEntryJumpPose(420, -36, 180, 200, 0.2);
  assert.ok(earlyArc.y < -36, `expected Ri to rise slightly off title bar at p=0.2, got y=${earlyArc.y}`);
  assert.ok(earlyArc.shadowScale > 0.25 && earlyArc.shadowScale < 1);
  assert.equal(earlyArc.squash, 0);

  const cushion = RiTutorial.computeEntryJumpPose(420, -36, 180, 200, 0.92);
  assert.equal(cushion.x, 180);
  assert.equal(cushion.y, 200);
  assert.equal(cushion.landed, true);
  assert.ok(cushion.squash > 0.5, `expected touchdown squash > 0.5, got ${cushion.squash}`);

  const end = RiTutorial.computeEntryJumpPose(420, -36, 180, 200, 1);
  assert.equal(end.x, 180);
  assert.equal(end.y, 200);
  assert.equal(end.squash, 0);
  assert.equal(end.shadowScale, 1);
  assert.equal(end.landed, true);
});

test('RCRiTutorial.drawWalkingProfessorRi renders enterJump with glasses, cap, and squash scale', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const fills = new Set();
  const scales = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save() {},
    restore() {},
    translate() {},
    scale(sx, sy) { scales.push([sx, sy]); },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() { fills.add(String(this.fillStyle)); },
    stroke() {},
    fillRect() { fills.add(String(this.fillStyle)); }
  };

  RiTutorial.drawWalkingProfessorRi(ctx, {
    x: 180,
    y: 200,
    scale: 3,
    mode: 'enterJump',
    flipX: false,
    phase: 0.2,
    squash: 0.8,
    shadowScale: 1,
    landY: 200
  });

  assert.ok(scales.some(([sx, sy]) => sx > 1.05 && sy < 0.95), 'expected squash-and-stretch scale on touchdown');
  assert.ok(fills.has('#a6e3ff'), 'expected teacher glasses (#a6e3ff) during enterJump');
  assert.ok(fills.has('#0e0e15'), 'expected mortarboard cap (#0e0e15) during enterJump');
  assert.ok(fills.has('#f1c40f'), 'expected gold tassel (#f1c40f) during enterJump');
});

test('RCRiTutorial.computeCursorPose eases smoothly with subtle arc and clamps progress', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.computeCursorPose, 'function');

  const start = RiTutorial.computeCursorPose(100, 200, 400, 120, 0);
  assert.equal(start.x, 100);
  assert.equal(start.y, 200);

  const mid = RiTutorial.computeCursorPose(100, 200, 400, 120, 0.5);
  assert.equal(mid.x, 250);
  assert.ok(mid.y < 160, `expected slight upward arc at midpoint, got y=${mid.y}`);

  const end = RiTutorial.computeCursorPose(100, 200, 400, 120, 1);
  assert.equal(end.x, 400);
  assert.equal(end.y, 120);

  const clampedHigh = RiTutorial.computeCursorPose(0, 0, 50, 50, 2);
  assert.equal(clampedHigh.x, 50);
  assert.equal(clampedHigh.y, 50);
});

test('RCRiTutorial.isSafeAutoClickElement allows tabs/openers and blocks destructive/file/input triggers', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.isSafeAutoClickElement, 'function');

  // Safe tabs & subtabs
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', role: 'tab', id: 'tab-profiler' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'subtab-lint' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'edu-mode-split' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'tab-webmcp' }), true);

  // Safe sub-window / modal / drawer openers
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-settings' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-gallery' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-export-open' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'custom-drawer', hasPopup: true }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'day-new' }), true);

  // Unsafe / destructive / disabled / non-opener elements
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-delete-all' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-remove-mode' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-reset-session' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-wipe-session' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-browse-file' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'INPUT', type: 'file', id: 'file-in' }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'tab-charts', disabled: true }), false);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'DIV', id: 'panel-grid' }), false);
});

test('RCRiTutorial.ensureAppWindowOpen opens/focuses closed app window via RCRiBridge', () => {
  const prevBridge = globalThis.RCRiBridge;
  const prevDoc = globalThis.document;
  const calls = [];
  let frameOpen = false;
  const fakeFrame = {
    nodeType: 1,
    isConnected: true,
    classList: { contains: () => false }
  };

  globalThis.RCRiBridge = {
    focusApp(slug) {
      calls.push(['focusApp', slug]);
      frameOpen = true;
    },
    openApp(slug) {
      calls.push(['openApp', slug]);
      frameOpen = true;
    }
  };
  globalThis.document = {
    querySelector(sel) {
      if (frameOpen && sel.includes('data-app-slug="local-sql-bench"')) {
        return fakeFrame;
      }
      return null;
    }
  };

  try {
    // Re-load module fresh so root captures globalThis
    const modPath = require.resolve('../system/mascot/ri-tutorial.js');
    delete require.cache[modPath];
    const RiTutorial = require(modPath);

    const opened = RiTutorial.ensureAppWindowOpen('local-sql-bench');
    assert.equal(opened, fakeFrame);
    assert.deepEqual(calls, [['focusApp', 'local-sql-bench']]);

    // Calling again when window is already open should NOT call focusApp/openApp again
    const already = RiTutorial.ensureAppWindowOpen('local-sql-bench');
    assert.equal(already, fakeFrame);
    assert.equal(calls.length, 1);
  } finally {
    globalThis.RCRiBridge = prevBridge;
    globalThis.document = prevDoc;
    delete require.cache[require.resolve('../system/mascot/ri-tutorial.js')];
  }
});

test('ri-tutorial.js includes emulated cursor and ripple elements with zero innerHTML', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  const riCss = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri.css'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must never use innerHTML');
  assert.match(tutorialJs, /ri-tour-cursor/);
  assert.match(tutorialJs, /ri-tour-cursor-ripple/);
  assert.match(riCss, /\.ri-tour-cursor\b/);
  assert.match(riCss, /\.ri-tour-cursor-ripple\b/);
});

test('title-bar hop and somersault use unclipped viewport air canvas above perch layer', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');
  const riCss = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri.css'), 'utf8');

  assert.match(directorJs, /perchX:\s*windowPerchState\.x/, 'ri-director.js must pass exact perchX to RCRiTutorial.open');
  assert.match(directorJs, /perchY:\s*windowPerchState\.y/, 'ri-director.js must pass exact perchY to RCRiTutorial.open');
  assert.match(tutorialJs, /ri-tour-air-canvas/, 'ri-tutorial.js must create unclipped .ri-tour-air-canvas');
  assert.match(tutorialJs, /computeTitleBarPerchOrigin/, 'ri-tutorial.js must compute exact title-bar perch origin');

  const perchZ = Number((riCss.match(/\.ri-perch-layer\s*\{[^}]*z-index\s*:\s*(\d+)/) || [])[1]);
  const airZ = Number((riCss.match(/\.ri-tour-air-canvas\s*\{[^}]*z-index\s*:\s*(\d+)/) || [])[1]);
  assert.ok(airZ > perchZ, `expected .ri-tour-air-canvas z-index (${airZ}) > .ri-perch-layer z-index (${perchZ})`);
});

test('RCRiTutorial.findCloseButtonInDoc prefers newly opened close button over cancel and falls back to toggle opener', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.findCloseButtonInDoc, 'function');

  function makeBtn(id, ariaLabel, className, attrs = {}) {
    return {
      id,
      className,
      offsetParent: {},
      getBoundingClientRect: () => ({ left: 10, top: 10, width: 24, height: 24 }),
      getAttribute: (k) => (k === 'aria-label' ? ariaLabel : (attrs[k] || null))
    };
  }

  const preexistingClose = makeBtn('old-close', 'Close old', 'close-btn');
  const cancelBtn = makeBtn('btn-cancel', 'Cancel', 'cancel-btn');
  const modalCloseBtn = makeBtn('btn-modal-close', 'Close modal', 'modal-close');
  const docWithModal = {
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' }) },
    querySelectorAll: () => [preexistingClose, cancelBtn, modalCloseBtn]
  };

  const before = new Set([preexistingClose]);
  const found = RiTutorial.findCloseButtonInDoc(docWithModal, before, null);
  assert.ok(found, 'expected newly visible close button to be found');
  assert.equal(found.closeEl, modalCloseBtn, 'must prefer close button over cancel and ignore preexisting buttons');
  assert.equal(found.isToggle, false);

  const toggleOpener = makeBtn('btn-toggle-inspector', 'Toggle inspector', 'toolbar-btn', { 'aria-expanded': 'true' });
  const docNoClose = {
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' }) },
    querySelectorAll: () => [preexistingClose]
  };
  const foundToggle = RiTutorial.findCloseButtonInDoc(docNoClose, before, toggleOpener);
  assert.ok(foundToggle, 'expected toggle opener fallback');
  assert.equal(foundToggle.closeEl, toggleOpener);
  assert.equal(foundToggle.isToggle, true);
});

test('ri-tutorial.js animates mouse closing opened sub-windows before advancing steps and on close', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must never use innerHTML');
  assert.match(tutorialJs, /isCloseAction:\s*true/, 'goToPiece must run animated cursor close before advancing');
  assert.match(tutorialJs, /activeState\.pendingStep/, 'goToPiece must queue next step until close click completes');
  assert.match(tutorialJs, /closeOpenedSubWindowNow\(\)/, 'must close opened sub-window on close click and tutorial exit');
});

test('ri-tutorial.js runs mouse cursor actions before every Ri mascot animation', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  assert.equal(typeof RiTutorial.shouldDeferMascotAnim, 'function');
  assert.equal(RiTutorial.shouldDeferMascotAnim({ cursorAnim: { phase: 'move' } }), true);
  assert.equal(RiTutorial.shouldDeferMascotAnim({ cursorAnim: null }), false);
  assert.equal(RiTutorial.shouldDeferMascotAnim(null), false);

  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must never use innerHTML');
  assert.match(tutorialJs, /activeState\.mode = 'preEnter'/, 'open() must hold Ri on title bar until Piece 1 cursor action finishes');
  assert.match(tutorialJs, /pendingMascotAnim = \{ type: 'enterJump'/, 'open() must defer enterJump until cursor completes');
  assert.match(tutorialJs, /pendingMascotAnim = \{ type: 'walk'/, 'goToPiece() must defer walk until cursor completes');
  assert.match(tutorialJs, /activeState\.pendingClose = true/, 'close() must close opened sub-window with cursor before somersault');
  assert.match(tutorialJs, /Cursor-first gate: never advance Ri mascot animations/, 'stepAnimation must gate all mascot animations behind cursorAnim');
});

test('window-perched arms pivot from shoulders and can swing 30 degrees above horizontal', () => {
  require('../system/mascot/ri-director.js');
  require('../system/mascot/ri-render.js');
  const dir = globalThis.RCRiDirector;
  const RiRender = globalThis.RCRiRender;

  const MAX_ANGLE = (120 * Math.PI) / 180; // 90 deg horizontal + 30 deg upward
  const st = {
    winVx: 0,
    winVy: 0,
    dragging: false,
    bodyTilt: 0,
    bodyV: 0,
    lArmA: 0,
    lArmV: 0,
    rArmA: 0,
    rArmV: 0
  };

  // Brisk drag to the right -> arms swing past horizontal (> 90°) up toward 30° above horizontal (<= 120°)
  let peakLeft = 0;
  let peakRight = 0;
  for (let i = 0; i < 45; i++) {
    dir.stepWindowPerchPhysics(st, 28, 0, 1 / 60, true);
    peakLeft = Math.max(peakLeft, Math.abs(st.lArmA));
    peakRight = Math.max(peakRight, Math.abs(st.rArmA));
  }
  assert.ok(peakLeft > Math.PI / 2, `expected left arm to swing past horizontal (> ${Math.PI / 2}), got ${peakLeft}`);
  assert.ok(peakRight > Math.PI / 2, `expected right arm to swing past horizontal (> ${Math.PI / 2}), got ${peakRight}`);
  assert.ok(peakLeft <= MAX_ANGLE + 0.001, `expected left arm capped at 120° (${MAX_ANGLE}), got ${peakLeft}`);
  assert.ok(peakRight <= MAX_ANGLE + 0.001, `expected right arm capped at 120° (${MAX_ANGLE}), got ${peakRight}`);

  // Verify drawWindowPerchMascot rotates each arm around the shoulder pivot (< titlebarTop)
  const armPivotsY = [];
  let tx = 0;
  let ty = 0;
  const stack = [];
  const ctx = {
    fillStyle: '',
    save() { stack.push({ tx, ty }); },
    restore() {
      const s = stack.pop();
      if (s) { tx = s.tx; ty = s.ty; }
    },
    translate(dx, dy) { tx += dx; ty += dy; },
    rotate(a) {
      if (Math.abs(a) > 0.2) armPivotsY.push(ty);
    },
    fillRect() {}
  };

  const titlebarTop = 120;
  const scale = 3;
  RiRender.drawWindowPerchMascot(ctx, RiSprites.ANIMATIONS.windowPerch[0], 200, titlebarTop - 19 * scale, scale, {
    titlebarTop,
    titlebarBottom: 152,
    bodyTilt: 0,
    lArmAngle: -1.8,
    rArmAngle: -1.8,
    dragging: true
  });

  assert.equal(armPivotsY.length, 2, 'expected both arms to rotate');
  for (const py of armPivotsY) {
    assert.ok(py < titlebarTop, `expected arm pivot at shoulder (< ${titlebarTop}), got ${py}`);
  }
});

test('RCRiTutorial rejects download openers, classifies pure tabs vs dialog/toggle buttons, and detects data-close-modal', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  // btn-export-skill triggers a file download and must NOT be auto-clicked
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-export-skill' }), false);

  // Toggle buttons (btn-data, data-tab="thoughts") are allowed auto-click
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', id: 'btn-data', ariaPressed: 'false' }), true);
  assert.equal(RiTutorial.isSafeAutoClickElement({ tagName: 'BUTTON', dataTab: 'thoughts', ariaPressed: 'false' }), true);

  // isPureTabElement: dialog openers and toggle buttons MUST NOT be treated as pure tabs
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'tab-editor', ariaHasPopup: 'dialog', hasPopup: true }), false);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'subtab-lint', ariaHasPopup: 'dialog', hasPopup: true }), false);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'tab-webmcp', ariaHasPopup: 'dialog', hasPopup: true }), false);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'tab-repo', ariaHasPopup: 'dialog', hasPopup: true }), false);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'btn-data', ariaPressed: 'false' }), false);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', dataTab: 'thoughts', ariaPressed: 'false' }), false);

  // Standard role=tab / aria-selected / edu-mode-* / non-toggle data-tab ARE pure tabs
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'tab-profiler', role: 'tab', ariaSelected: 'false' }), true);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'edu-mode-split', role: 'tab', ariaSelected: 'true' }), true);
  assert.equal(RiTutorial.isPureTabElement({ tagName: 'BUTTON', id: 'nav-custom', dataTab: 'overview', ariaPressed: null }), true);

  // findCloseButtonInDoc prefers [data-close-modal] and falls back to aria-pressed="true" toggle opener
  const dataCloseBtn = {
    id: '',
    className: 'modal-btn',
    offsetParent: {},
    getBoundingClientRect: () => ({ left: 20, top: 20, width: 24, height: 24 }),
    getAttribute: (k) => (k === 'data-close-modal' ? '' : null)
  };
  const cancelBtn = {
    id: 'btn-cancel',
    className: 'cancel',
    offsetParent: {},
    getBoundingClientRect: () => ({ left: 40, top: 20, width: 48, height: 24 }),
    getAttribute: () => null
  };
  const docWithDataClose = {
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' }) },
    querySelectorAll: () => [cancelBtn, dataCloseBtn]
  };
  const foundDataClose = RiTutorial.findCloseButtonInDoc(docWithDataClose, new Set(), null);
  assert.ok(foundDataClose);
  assert.equal(foundDataClose.closeEl, dataCloseBtn);
  assert.equal(foundDataClose.isToggle, false);

  const pressedToggle = {
    id: 'custom-view-toggle',
    className: 'toolbar-icon-btn',
    offsetParent: {},
    getBoundingClientRect: () => ({ left: 60, top: 10, width: 32, height: 32 }),
    getAttribute: (k) => (k === 'aria-pressed' ? 'true' : null)
  };
  const docNoClose = {
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' }) },
    querySelectorAll: () => []
  };
  const foundPressed = RiTutorial.findCloseButtonInDoc(docNoClose, new Set(), pressedToggle);
  assert.ok(foundPressed);
  assert.equal(foundPressed.closeEl, pressedToggle);
  assert.equal(foundPressed.isToggle, true);
});

test('RCRiTutorial.findNeededTabAction detects inactive tabs and hidden controlled panels', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const styleOk = () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' });
  const hiddenPanel = { offsetParent: null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
  const visiblePanel = { offsetParent: {}, getBoundingClientRect: () => ({ left: 10, top: 50, width: 400, height: 300 }) };

  const makeTab = ({ ariaSelected = null, ariaPressed = null, active = false, ariaControls = null }) => ({
    offsetParent: {},
    classList: { contains: (c) => active && c === 'active' },
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 80, height: 28 }),
    getAttribute: (k) => {
      if (k === 'aria-selected') return ariaSelected;
      if (k === 'aria-pressed') return ariaPressed;
      if (k === 'aria-controls') return ariaControls;
      return null;
    }
  });

  const makeDoc = (tabEl, panelEl) => ({
    defaultView: { getComputedStyle: styleOk },
    querySelector: (sel) => (sel === '#tab-target' ? tabEl : null),
    getElementById: (id) => (id === 'panel-target' ? panelEl : null)
  });

  // aria-selected=false needs click; aria-selected=true does not
  assert.ok(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ ariaSelected: 'false' }), null)));
  assert.equal(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ ariaSelected: 'true' }), null)), null);

  // aria-pressed=false needs click; aria-pressed=true does not
  assert.ok(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ ariaPressed: 'false' }), null)));
  assert.equal(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ ariaPressed: 'true' }), null)), null);

  // class active + visible controlled panel -> no click; hidden controlled panel -> needs click
  assert.equal(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ active: true, ariaControls: 'panel-target' }), visiblePanel)), null);
  assert.ok(RiTutorial.findNeededTabAction({ tabSelector: '#tab-target' }, makeDoc(makeTab({ active: true, ariaControls: 'panel-target' }), hiddenPanel)));
});

test('all 26 tutorial.json files with tabSelector point to real elements in index.html', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  const appsDir = path.join(__dirname, '..');
  const slugs = fs.readdirSync(appsDir).filter((d) => fs.existsSync(path.join(appsDir, d, 'tutorial.json')));
  let checkedTabSelectors = 0;

  for (const slug of slugs) {
    const raw = fs.readFileSync(path.join(appsDir, slug, 'tutorial.json'), 'utf8');
    const html = fs.readFileSync(path.join(appsDir, slug, 'index.html'), 'utf8');
    const parsed = RiTutorial.parseTutorialJson(raw);
    for (const p of parsed.pieces) {
      if (!p.tabSelector) continue;
      checkedTabSelectors += 1;
      const tokens = p.tabSelector.split(',').map((t) => t.trim()).filter(Boolean);
      const anyFound = tokens.some((tok) => {
        if (/^#([a-zA-Z0-9_-]+)$/.test(tok)) {
          return html.includes(`id="${tok.slice(1)}"`);
        }
        const attrMatch = tok.match(/^([a-z0-9]+)\[([a-z-]+)="([^"]+)"\]$/i);
        if (attrMatch) {
          const [, tag, attr, val] = attrMatch;
          const re = new RegExp(`<${tag}[^>]*\\b${attr}="${val.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}"[^>]*>`, 'i');
          return re.test(html);
        }
        return false;
      });
      assert.ok(anyFound, `${slug} piece ${p.index}: tabSelector "${p.tabSelector}" not found in index.html`);
    }
  }
  assert.ok(checkedTabSelectors >= 4, `expected at least 4 tabSelector entries across apps, got ${checkedTabSelectors}`);
});

test('RCRiTutorial state machine closes stacked modals, toggles views, restores tabs, and handles rapid Next/Previous clicks', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevRAF = globalThis.requestAnimationFrame;
  const prevCAF = globalThis.cancelAnimationFrame;
  const prevFetch = globalThis.fetch;
  const prevMatchMedia = globalThis.matchMedia;
  const prevSetTimeout = globalThis.setTimeout;
  const prevClearTimeout = globalThis.clearTimeout;
  const prevInnerW = globalThis.innerWidth;
  const prevInnerH = globalThis.innerHeight;
  const prevKeyboardEvent = globalThis.KeyboardEvent;

  function createFakeEl(tagName, attrs = {}) {
    const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    const listeners = new Map();
    const children = [];
    const el = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      id: attrs.id || '',
      textContent: attrs.textContent || '',
      hidden: Boolean(attrs.hidden),
      disabled: Boolean(attrs.disabled),
      style: {},
      children,
      parentNode: null,
      offsetWidth: 100,
      offsetHeight: 80,
      isConnected: true,
      _attrs: { ...attrs },
      _rect: attrs._rect || { left: 10, top: 10, width: 100, height: 40 },
      _listeners: listeners,
      classList: {
        add(...cs) { cs.forEach((c) => c && classes.add(c)); el._attrs.class = [...classes].join(' '); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); el._attrs.class = [...classes].join(' '); },
        toggle(c, force) {
          const add = force === undefined ? !classes.has(c) : Boolean(force);
          if (add) classes.add(c); else classes.delete(c);
          el._attrs.class = [...classes].join(' ');
          return add;
        },
        contains(c) { return classes.has(c); }
      },
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      },
      get firstChild() { return children[0] || null; },
      appendChild(child) {
        if (child.parentNode && typeof child.parentNode.removeChild === 'function') {
          child.parentNode.removeChild(child);
        }
        child.parentNode = el;
        children.push(child);
        return child;
      },
      removeChild(child) {
        const i = children.indexOf(child);
        if (i >= 0) children.splice(i, 1);
        child.parentNode = null;
        return child;
      },
      setAttribute(k, v) {
        const val = String(v);
        el._attrs[k] = val;
        if (k === 'id') el.id = val;
        if (k === 'class') el.className = val;
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(el._attrs, k) ? el._attrs[k] : null;
      },
      removeAttribute(k) {
        delete el._attrs[k];
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatchEvent(ev) {
        const arr = (listeners.get(ev.type) || []).slice();
        arr.forEach((fn) => fn(ev));
        return true;
      },
      click() {
        el.dispatchEvent({ type: 'click', stopPropagation() {}, preventDefault() {} });
      },
      getBoundingClientRect() {
        if (el.hidden || el.classList.contains('hidden')) {
          return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        }
        const r = el._rect;
        return { left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height, width: r.width, height: r.height };
      },
      get offsetParent() {
        let cur = el;
        while (cur) {
          if (cur.hidden || cur.classList.contains('hidden')) return null;
          cur = cur.parentNode;
        }
        return {};
      },
      getContext() {
        const noop = () => {};
        return {
          save: noop, restore: noop, translate: noop, scale: noop, rotate: noop,
          setTransform: noop,
          beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop,
          ellipse: noop, fill: noop, stroke: noop, fillRect: noop, clearRect: noop,
          setLineDash: noop, clip: noop, rect: noop, fillText: noop,
          measureText: (t) => ({ width: String(t).length * 6 })
        };
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
        function matchesSimple(node, p) {
          if (p.startsWith('#')) return node.id === p.slice(1);
          if (p.startsWith('.')) return node.classList.contains(p.slice(1));
          const mAttr = p.match(/^([a-z0-9]*)(\[[^\]]+\])+$/i);
          if (mAttr) {
            if (mAttr[1] && node.tagName.toLowerCase() !== mAttr[1].toLowerCase()) return false;
            const attrRe = /\[([a-z-]+)(?:([*^]?=)"([^"]*)")?(?:\s+i)?\]/gi;
            let am;
            while ((am = attrRe.exec(p)) !== null) {
              const [, name, op, val] = am;
              const got = name === 'id' ? node.id : (name === 'class' ? node.className : node.getAttribute(name));
              if (!op) {
                if (got === null || got === undefined) return false;
              } else if (op === '=') {
                if (String(got || '').toLowerCase() !== val.toLowerCase()) return false;
              } else if (op === '*=') {
                if (!String(got || '').toLowerCase().includes(val.toLowerCase())) return false;
              }
            }
            return true;
          }
          const mTagCls = p.match(/^([a-z0-9]+)\.([a-zA-Z0-9_-]+)$/i);
          if (mTagCls) return node.tagName.toLowerCase() === mTagCls[1].toLowerCase() && node.classList.contains(mTagCls[2]);
          if (/^[a-z0-9]+$/i.test(p)) return node.tagName.toLowerCase() === p.toLowerCase();
          return false;
        }
        function matches(node, selector) {
          const tokens = selector.match(/(?:[^\s[]+|\[[^\]]*\])+/g) || [];
          if (tokens.length === 1) return matchesSimple(node, tokens[0]);
          if (!matchesSimple(node, tokens[tokens.length - 1])) return false;
          let anc = node.parentNode;
          for (let ti = tokens.length - 2; ti >= 0; ti--) {
            let found = false;
            while (anc) {
              if (matchesSimple(anc, tokens[ti])) { found = true; anc = anc.parentNode; break; }
              anc = anc.parentNode;
            }
            if (!found) return false;
          }
          return true;
        }
        function walk(node) {
          for (const ch of node.children) {
            if (parts.some((p) => matches(ch, p))) out.push(ch);
            walk(ch);
          }
        }
        walk(el);
        return out;
      }
    };
    return el;
  }

  function makeHarness(tutorialPlan, buildIframeDoc) {
    let now = 0;
    let nextRafId = 1;
    const rafQueue = new Map();
    const timeouts = [];
    const rootListeners = new Map();

    const body = createFakeEl('body', { _rect: { left: 0, top: 0, width: 1000, height: 700 } });
    const frame = createFakeEl('div', {
      class: 'app-win-frame',
      'data-app-slug': 'test-app',
      _rect: { left: 40, top: 40, width: 800, height: 560 }
    });
    const well = createFakeEl('div', {
      class: 'app-win-frame-well',
      _rect: { left: 40, top: 68, width: 800, height: 532 }
    });
    const iframeDoc = buildIframeDoc(createFakeEl);
    const iframeWin = {
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'relative' }),
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
      KeyboardEvent: function (type, init) { return { type, ...init }; }
    };
    iframeDoc.defaultView = iframeWin;
    iframeDoc.readyState = 'complete';
    iframeDoc.location = { href: 'http://localhost/apps/test-app/index.html' };

    const iframe = createFakeEl('iframe', {
      class: 'app-win-iframe',
      _rect: { left: 40, top: 68, width: 800, height: 532 }
    });
    iframe.contentDocument = iframeDoc;
    iframe.contentWindow = iframeWin;

    well.appendChild(iframe);
    frame.appendChild(well);
    body.appendChild(frame);

    const fakeDoc = {
      body,
      createElement: (tag) => createFakeEl(tag),
      createElementNS: (_ns, tag) => createFakeEl(tag),
      querySelector: (sel) => {
        if (sel.includes('.app-win-frame')) return frame;
        return body.querySelector(sel);
      },
      querySelectorAll: (sel) => body.querySelectorAll(sel)
    };

    globalThis.innerWidth = 1000;
    globalThis.innerHeight = 700;
    globalThis.document = fakeDoc;
    globalThis.matchMedia = () => ({ matches: false });
    globalThis.KeyboardEvent = function (type, init) { return { type, ...init }; };
    globalThis.requestAnimationFrame = (fn) => {
      const id = nextRafId++;
      rafQueue.set(id, fn);
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
    globalThis.setTimeout = (fn) => { timeouts.push(fn); return timeouts.length; };
    globalThis.clearTimeout = () => {};
    globalThis.fetch = async () => ({ ok: true, json: async () => tutorialPlan });
    globalThis.addEventListener = (type, fn) => {
      if (!rootListeners.has(type)) rootListeners.set(type, []);
      rootListeners.get(type).push(fn);
    };
    globalThis.removeEventListener = () => {};
    delete globalThis.window;

    const modPath = require.resolve('../system/mascot/ri-tutorial.js');
    delete require.cache[modPath];
    const RiTutorial = require(modPath);

    function flushTimeouts() {
      while (timeouts.length) {
        const fn = timeouts.shift();
        fn();
      }
    }
    function stepFrames(count, dtMs = 40) {
      for (let i = 0; i < count; i++) {
        flushTimeouts();
        if (rafQueue.size === 0) break;
        now += dtMs;
        const batch = [...rafQueue.entries()];
        rafQueue.clear();
        for (const [, fn] of batch) fn(now);
      }
      flushTimeouts();
    }
    function getBtn(cls) {
      return body.querySelector('.' + cls);
    }
    function getActiveBadge() {
      const b = body.querySelector('.ri-tour-step-badge');
      return b ? b.textContent : '';
    }

    return { RiTutorial, iframeDoc, stepFrames, getBtn, getActiveBadge, body };
  }

  try {
    // --- Scenario A: agent-context-studio stacked modals (forward, backward, rapid clicks, close) ---
    const acsPlan = {
      appSummary: 'ACS test plan',
      pieces: [
        { name: 'Editor', summary: 's1', selector: '#source-editor, #tab-editor', tourSpot: 'Editor' },
        { name: 'Lint', summary: 's2', selector: '#subtab-lint, #budget-progressbar', tabSelector: '#tab-editor', tourSpot: 'Lint' },
        { name: 'AutoFix', summary: 's3', selector: '#btn-autofix, #source-editor', tabSelector: '#tab-editor', tourSpot: 'AutoFix' },
        { name: 'WebMCP', summary: 's4', selector: '#tab-webmcp', tourSpot: 'WebMCP' },
        { name: 'Repo', summary: 's5', selector: '#tab-repo, #btn-export-zip', tourSpot: 'Repo' }
      ]
    };

    const acs = makeHarness(acsPlan, (mk) => {
      const doc = mk('div', { _rect: { left: 0, top: 0, width: 800, height: 532 } });
      const byId = new Map();
      const reg = (el) => { if (el.id) byId.set(el.id, el); return el; };
      doc.getElementById = (id) => byId.get(id) || null;

      let activeMode = null;
      let activeInspector = null;

      const tabEditor = reg(mk('button', { id: 'tab-editor', class: 'tab-btn', 'aria-haspopup': 'dialog', 'aria-controls': 'panel-editor', _rect: { left: 10, top: 10, width: 70, height: 28 } }));
      const tabWebmcp = reg(mk('button', { id: 'tab-webmcp', class: 'tab-btn', 'aria-haspopup': 'dialog', 'aria-controls': 'panel-webmcp', _rect: { left: 90, top: 10, width: 70, height: 28 } }));
      const tabRepo = reg(mk('button', { id: 'tab-repo', class: 'tab-btn', 'aria-haspopup': 'dialog', 'aria-controls': 'panel-repo', _rect: { left: 170, top: 10, width: 70, height: 28 } }));

      const studioBackdrop = reg(mk('div', { id: 'studio-modal-backdrop', class: 'modal-backdrop hidden', hidden: true, _rect: { left: 20, top: 50, width: 760, height: 460 } }));
      const studioWin = reg(mk('div', { id: 'studio-modal-window', class: 'modal-window', role: 'dialog', _rect: { left: 20, top: 50, width: 760, height: 460 } }));
      const btnModalClose = reg(mk('button', { id: 'btn-modal-close', class: 'icon-btn', 'aria-label': 'Close window', _rect: { left: 740, top: 56, width: 28, height: 28 } }));
      const panelEditor = reg(mk('section', { id: 'panel-editor', class: 'tab-panel hidden', hidden: true, _rect: { left: 30, top: 90, width: 740, height: 400 } }));
      const sourceEditor = reg(mk('textarea', { id: 'source-editor', _rect: { left: 40, top: 140, width: 400, height: 260 } }));
      const btnAutofix = reg(mk('button', { id: 'btn-autofix', _rect: { left: 220, top: 100, width: 40, height: 28 } }));
      const subtabLint = reg(mk('button', { id: 'subtab-lint', class: 'subtab-btn', 'aria-haspopup': 'dialog', 'aria-controls': 'lint-modal-window', _rect: { left: 500, top: 100, width: 60, height: 28 } }));
      const budgetBar = reg(mk('div', { id: 'budget-progressbar', _rect: { left: 500, top: 150, width: 200, height: 18 } }));
      const btnExportZip = reg(mk('button', { id: 'btn-export-zip', _rect: { left: 300, top: 100, width: 60, height: 28 } }));
      const panelWebmcp = reg(mk('section', { id: 'panel-webmcp', class: 'tab-panel hidden', hidden: true, _rect: { left: 30, top: 90, width: 740, height: 400 } }));
      const panelRepo = reg(mk('section', { id: 'panel-repo', class: 'tab-panel hidden', hidden: true, _rect: { left: 30, top: 90, width: 740, height: 400 } }));

      const lintBackdrop = reg(mk('div', { id: 'lint-modal-backdrop', class: 'repo-modal-backdrop hidden', hidden: true, _rect: { left: 80, top: 80, width: 620, height: 380 } }));
      const lintWin = reg(mk('div', { id: 'lint-modal-window', class: 'repo-modal-window', role: 'dialog', _rect: { left: 80, top: 80, width: 620, height: 380 } }));
      const btnLintClose = reg(mk('button', { id: 'btn-lint-modal-close', class: 'icon-btn', 'aria-label': 'Close lint menu', _rect: { left: 660, top: 86, width: 28, height: 28 } }));

      function closeInspector() {
        activeInspector = null;
        lintBackdrop.hidden = true;
        lintBackdrop.classList.add('hidden');
      }
      function openMode(mode) {
        activeMode = mode;
        for (const [m, t, p] of [['editor', tabEditor, panelEditor], ['webmcp', tabWebmcp, panelWebmcp], ['repo', tabRepo, panelRepo]]) {
          const on = m === mode;
          t.classList.toggle('active', on);
          p.hidden = !on;
          p.classList.toggle('hidden', !on);
        }
        if (mode !== 'editor') closeInspector();
        studioBackdrop.hidden = false;
        studioBackdrop.classList.remove('hidden');
      }
      function closeStudio() {
        if (activeInspector) closeInspector();
        activeMode = null;
        for (const [t, p] of [[tabEditor, panelEditor], [tabWebmcp, panelWebmcp], [tabRepo, panelRepo]]) {
          t.classList.remove('active');
          p.hidden = true;
          p.classList.add('hidden');
        }
        studioBackdrop.hidden = true;
        studioBackdrop.classList.add('hidden');
      }

      tabEditor.addEventListener('click', () => openMode('editor'));
      tabWebmcp.addEventListener('click', () => openMode('webmcp'));
      tabRepo.addEventListener('click', () => openMode('repo'));
      btnModalClose.addEventListener('click', closeStudio);
      subtabLint.addEventListener('click', () => {
        activeInspector = 'lint';
        lintBackdrop.hidden = false;
        lintBackdrop.classList.remove('hidden');
      });
      btnLintClose.addEventListener('click', closeInspector);

      doc.state = () => ({ activeMode, activeInspector });

      panelEditor.appendChild(sourceEditor);
      panelEditor.appendChild(btnAutofix);
      panelEditor.appendChild(subtabLint);
      panelEditor.appendChild(budgetBar);
      panelEditor.appendChild(btnExportZip);
      studioWin.appendChild(btnModalClose);
      studioWin.appendChild(panelEditor);
      studioWin.appendChild(panelWebmcp);
      studioWin.appendChild(panelRepo);
      studioBackdrop.appendChild(studioWin);
      lintWin.appendChild(btnLintClose);
      lintBackdrop.appendChild(lintWin);
      doc.appendChild(tabEditor);
      doc.appendChild(tabWebmcp);
      doc.appendChild(tabRepo);
      doc.appendChild(studioBackdrop);
      doc.appendChild(lintBackdrop);
      return doc;
    });

    acs.RiTutorial.open('agent-context-studio', 'Agent Context Studio');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    acs.stepFrames(80);
    assert.equal(acs.getActiveBadge(), '1 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'editor', activeInspector: null });

    // Next -> Piece 2: closes Step 1 modal, opens editor tab, opens lint modal
    acs.getBtn('ri-tour-next').click();
    acs.stepFrames(140);
    assert.equal(acs.getActiveBadge(), '2 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'editor', activeInspector: 'lint' });

    // Next -> Piece 3: closes BOTH lint modal AND outer studio modal, re-opens editor tab, does NOT leave lint open
    acs.getBtn('ri-tour-next').click();
    acs.stepFrames(160);
    assert.equal(acs.getActiveBadge(), '3 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'editor', activeInspector: null });

    // Next -> Piece 4: closes editor modal, opens WebMCP modal
    acs.getBtn('ri-tour-next').click();
    acs.stepFrames(140);
    assert.equal(acs.getActiveBadge(), '4 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'webmcp', activeInspector: null });

    // Next -> Piece 5: closes WebMCP modal, opens Repo modal
    acs.getBtn('ri-tour-next').click();
    acs.stepFrames(140);
    assert.equal(acs.getActiveBadge(), '5 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'repo', activeInspector: null });

    // Previous rapidly 3 times (5 -> 4 -> 3 -> 2) while close animation is in flight
    acs.getBtn('ri-tour-prev').click();
    acs.stepFrames(3);
    acs.getBtn('ri-tour-prev').click();
    acs.getBtn('ri-tour-prev').click();
    acs.stepFrames(180);
    assert.equal(acs.getActiveBadge(), '2 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'editor', activeInspector: 'lint' });

    // Previous -> Piece 1: closes both lint & editor modals, opens editor cleanly
    acs.getBtn('ri-tour-prev').click();
    acs.stepFrames(160);
    assert.equal(acs.getActiveBadge(), '1 / 5');
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: 'editor', activeInspector: null });

    // Close tutorial -> must close all remaining modals cleanly
    acs.RiTutorial.close();
    acs.stepFrames(120);
    assert.equal(acs.RiTutorial.isOpen(), false);
    assert.deepEqual(acs.iframeDoc.state(), { activeMode: null, activeInspector: null });

    // --- Scenario B: toggle views (rc-typing thoughts tab & rc-travel #btn-data) ---
    const togglePlan = {
      appSummary: 'Toggle test plan',
      pieces: [
        { name: 'Typing', summary: 's1', selector: '#typing-viewport', tourSpot: 'Typing' },
        { name: 'Vault', summary: 's2', selector: '#file-vault-panel', tabSelector: 'button[data-tab="thoughts"]', tourSpot: 'Vault' },
        { name: 'Settings', summary: 's3', selector: '#btn-data', tourSpot: 'Settings' }
      ]
    };

    const tog = makeHarness(togglePlan, (mk) => {
      const doc = mk('div', { _rect: { left: 0, top: 0, width: 800, height: 532 } });
      let tab = 'test';
      let dataOpen = false;
      const viewport = mk('div', { id: 'typing-viewport', _rect: { left: 30, top: 100, width: 400, height: 200 } });
      const vaultPanel = mk('div', { id: 'file-vault-panel', hidden: true, _rect: { left: 30, top: 100, width: 400, height: 200 } });
      const btnThoughts = mk('button', { id: 'thoughts-btn', 'data-tab': 'thoughts', 'aria-pressed': 'false', _rect: { left: 200, top: 12, width: 40, height: 28 } });
      const btnData = mk('button', { id: 'btn-data', 'aria-pressed': 'false', _rect: { left: 300, top: 12, width: 60, height: 28 } });

      btnThoughts.addEventListener('click', () => {
        tab = tab === 'thoughts' ? 'test' : 'thoughts';
        btnThoughts.setAttribute('aria-pressed', String(tab === 'thoughts'));
        vaultPanel.hidden = tab !== 'thoughts';
        viewport.hidden = tab === 'thoughts';
      });
      btnData.addEventListener('click', () => {
        dataOpen = !dataOpen;
        btnData.setAttribute('aria-pressed', String(dataOpen));
      });
      doc.state = () => ({ tab, dataOpen });
      doc.appendChild(btnThoughts);
      doc.appendChild(btnData);
      doc.appendChild(viewport);
      doc.appendChild(vaultPanel);
      return doc;
    });

    tog.RiTutorial.open('rc-typing', 'Typist');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    tog.stepFrames(80);
    assert.equal(tog.getActiveBadge(), '1 / 3');
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'test', dataOpen: false });

    // Next -> Piece 2 opens thoughts tab
    tog.getBtn('ri-tour-next').click();
    tog.stepFrames(120);
    assert.equal(tog.getActiveBadge(), '2 / 3');
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'thoughts', dataOpen: false });

    // Next -> Piece 3 toggles thoughts off AND toggles #btn-data on
    tog.getBtn('ri-tour-next').click();
    tog.stepFrames(140);
    assert.equal(tog.getActiveBadge(), '3 / 3');
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'test', dataOpen: true });

    // Prev -> Piece 2 toggles #btn-data off AND re-opens thoughts tab
    tog.getBtn('ri-tour-prev').click();
    tog.stepFrames(140);
    assert.equal(tog.getActiveBadge(), '2 / 3');
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'thoughts', dataOpen: false });

    // Prev -> Piece 1 toggles thoughts off back to test tab
    tog.getBtn('ri-tour-prev').click();
    tog.stepFrames(120);
    assert.equal(tog.getActiveBadge(), '1 / 3');
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'test', dataOpen: false });

    tog.RiTutorial.close({ immediate: true });
    assert.deepEqual(tog.iframeDoc.state(), { tab: 'test', dataOpen: false });
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.requestAnimationFrame = prevRAF;
    globalThis.cancelAnimationFrame = prevCAF;
    globalThis.fetch = prevFetch;
    globalThis.matchMedia = prevMatchMedia;
    globalThis.setTimeout = prevSetTimeout;
    globalThis.clearTimeout = prevClearTimeout;
    globalThis.innerWidth = prevInnerW;
    globalThis.innerHeight = prevInnerH;
    globalThis.KeyboardEvent = prevKeyboardEvent;
    delete require.cache[require.resolve('../system/mascot/ri-tutorial.js')];
  }
});

test('RCRiTutorial.computeHoldSwingPose oscillates body and lagging left leg', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const p0 = RiTutorial.computeHoldSwingPose(0);
  const p1 = RiTutorial.computeHoldSwingPose(0.25);
  const p2 = RiTutorial.computeHoldSwingPose(0.7);
  const p3 = RiTutorial.computeHoldSwingPose(1.0);

  assert.equal(typeof p0.bodyAngle, 'number');
  assert.equal(typeof p0.leftLegAngle, 'number');
  assert.ok(p1.bodyAngle > 0.1, `expected positive body swing at phase 0.25, got ${p1.bodyAngle}`);
  assert.ok(p2.bodyAngle < -0.01, `expected negative body swing at phase 0.7, got ${p2.bodyAngle}`);
  assert.ok(p3.leftLegAngle !== p3.bodyAngle, 'expected left leg to swing independently with phase lag');
  assert.ok(Math.abs(p0.leftLegAngle) > 0.1, 'expected non-zero left leg lag at phase 0');
});

test('RCRiTutorial.computeLaunchDuration is faster than walking and computeLaunchBouncePose arcs and bounces', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const dist = 360;
  const walkDur = dist / 260;
  const launchDur = RiTutorial.computeLaunchDuration(dist);
  assert.ok(launchDur < walkDur, `expected launch (${launchDur}s) to be faster than walk (${walkDur}s)`);
  assert.ok(RiTutorial.computeLaunchDuration(1200) <= 0.86, 'expected launch duration upper clamp');
  assert.ok(RiTutorial.computeLaunchDuration(10) >= 0.42, 'expected launch duration lower clamp');

  const start = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 0);
  const midLaunch = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 0.32);
  const impact = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 0.68);
  const hop = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 0.80);
  const settle = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 0.95);
  const end = RiTutorial.computeLaunchBouncePose(40, 200, 400, 200, 1);

  assert.equal(start.x, 40);
  assert.equal(midLaunch.airborne, true);
  assert.equal(midLaunch.bouncePhase, 'launch');
  assert.ok(midLaunch.y < 160, `expected upward launch arc (<160), got ${midLaunch.y}`);
  assert.equal(impact.bouncePhase, 'impact');
  assert.equal(impact.airborne, false);
  assert.ok(impact.squash > 0.7, `expected impact squash, got ${impact.squash}`);
  assert.equal(hop.bouncePhase, 'hop');
  assert.equal(hop.airborne, true);
  assert.ok(hop.y < 200, `expected secondary bounce hop above groundY=200, got ${hop.y}`);
  assert.equal(settle.bouncePhase, 'settle');
  assert.ok(settle.squash > 0.4, `expected landing settle squash, got ${settle.squash}`);
  assert.equal(end.x, 400);
  assert.equal(end.y, 200);
  assert.equal(end.squash, 0);
  assert.equal(end.airborne, false);
});

test('RCRiTutorial.drawWalkingProfessorRi renders holdSwing with climbing hold, swinging left leg, and accessories', () => {
  require('../system/mascot/sprites.js');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const fills = new Set();
  const rotations = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    save() {},
    restore() {},
    translate() {},
    rotate(a) { rotations.push(a); },
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() { fills.add(this.fillStyle); },
    stroke() {},
    setLineDash() {},
    fillRect() { fills.add(this.fillStyle); }
  };

  RiTutorial.drawWalkingProfessorRi(ctx, {
    x: 100,
    y: 120,
    scale: 2,
    mode: 'holdSwing',
    phase: 0.25,
    hold: { x: 107, y: 147, type: 'jug', colorIdx: 0, alpha: 1 }
  });

  assert.ok(rotations.length >= 2, `expected body and left-leg rotations, got ${rotations.length}`);
  assert.ok(fills.has('#e04f5f'), 'expected rock climbing hold color (#e04f5f)');
  assert.ok(fills.has('#a6e3ff'), 'expected teacher glasses (#a6e3ff) during holdSwing');
  assert.ok(fills.has('#0e0e15'), 'expected mortarboard cap (#0e0e15) during holdSwing');
  assert.ok(fills.has('#f1c40f'), 'expected gold tassel (#f1c40f) during holdSwing');
});

test('RCRiTutorial.drawWalkingProfessorRi renders launchBounce airborne tilt, bounce squash, and accessories', () => {
  require('../system/mascot/sprites.js');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  function makeMockCtx() {
    const fills = new Set();
    const rotations = [];
    const scales = [];
    return {
      fills,
      rotations,
      scales,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      lineCap: 'butt',
      save() {},
      restore() {},
      translate() {},
      rotate(a) { rotations.push(a); },
      scale(x, y) { scales.push([x, y]); },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      ellipse() {},
      fill() { fills.add(this.fillStyle); },
      stroke() {},
      setLineDash() {},
      fillRect() { fills.add(this.fillStyle); }
    };
  }

  const airCtx = makeMockCtx();
  RiTutorial.drawWalkingProfessorRi(airCtx, {
    x: 150,
    y: 90,
    scale: 2,
    mode: 'launchBounce',
    airborne: true,
    tiltAngle: 0.22,
    groundY: 160,
    shadowScale: 0.5,
    phase: 0.4
  });
  assert.ok(airCtx.rotations.some((a) => Math.abs(a - 0.22) < 0.001), 'expected tiltAngle rotation during launch');
  assert.ok(airCtx.rotations.length >= 3, `expected body tilt + 2 flailing arm rotations, got ${airCtx.rotations.length}`);
  assert.ok(airCtx.fills.has('#f4f4f8'), 'expected white gloved hands during flailing launch');
  assert.ok(airCtx.fills.has('#a6e3ff'), 'expected teacher glasses during airborne launch');
  assert.ok(airCtx.fills.has('#0e0e15'), 'expected mortarboard cap during airborne launch');

  const a0 = RiTutorial.computeFlailingArmsAngles(0);
  const a1 = RiTutorial.computeFlailingArmsAngles(0.08);
  assert.notEqual(a0.leftArmAngle, a1.leftArmAngle, 'expected left arm angle to oscillate rapidly');
  assert.notEqual(a0.rightArmAngle, a1.rightArmAngle, 'expected right arm angle to oscillate rapidly');
  assert.notEqual(Math.abs(a0.leftArmAngle), Math.abs(a0.rightArmAngle), 'expected arms to flail out of phase');

  const sqCtx = makeMockCtx();
  RiTutorial.drawWalkingProfessorRi(sqCtx, {
    x: 300,
    y: 160,
    scale: 2,
    mode: 'launchBounce',
    airborne: false,
    squash: 0.85,
    groundY: 160,
    phase: 0.7
  });
  assert.ok(sqCtx.scales.some(([sx, sy]) => sx > 1.05 && sy < 0.95), 'expected bounce squash scale');
  assert.ok(sqCtx.fills.has('#f1c40f'), 'expected gold tassel during bounce squash');
});

test('RCRiTutorial.shouldUseBoulderLaunch walks for short distances and launches for long distances', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(RiTutorial.BOULDER_LAUNCH_MIN_DIST_PX, 160);
  assert.equal(RiTutorial.shouldUseBoulderLaunch(0), false);
  assert.equal(RiTutorial.shouldUseBoulderLaunch(50), false);
  assert.equal(RiTutorial.shouldUseBoulderLaunch(159), false);
  assert.equal(RiTutorial.shouldUseBoulderLaunch(160), true);
  assert.equal(RiTutorial.shouldUseBoulderLaunch(360), true);
});

test('RCRiTutorial supports Statistics inline system window tutorial and resolves system tutorial URL', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');

  assert.equal(typeof RiTutorial.resolveTutorialUrl, 'function');
  assert.equal(RiTutorial.resolveTutorialUrl('statistics'), './system/statistics/tutorial.json');
  assert.equal(RiTutorial.resolveTutorialUrl('site-exporter'), './site-exporter/tutorial.json');

  const planPath = path.join(__dirname, '..', 'system', 'statistics', 'tutorial.json');
  assert.ok(fs.existsSync(planPath), 'missing apps/system/statistics/tutorial.json');
  const parsed = RiTutorial.parseTutorialJson(fs.readFileSync(planPath, 'utf8'));
  assert.ok(parsed.appSummary.length >= 20, 'statistics: missing appSummary');
  assert.ok(parsed.pieces.length >= 4, `statistics: expected >= 4 pieces, got ${parsed.pieces.length}`);

  const appsJs = fs.readFileSync(path.join(__dirname, '..', 'apps.js'), 'utf8');
  for (const key of ['usage', 'activity', 'achievements', 'application']) {
    assert.ok(appsJs.includes(`'data-stats-tab', '${key}'`), `apps.js missing data-stats-tab="${key}"`);
    assert.ok(appsJs.includes(`'data-stats-panel', '${key}'`), `apps.js missing data-stats-panel="${key}"`);
  }

  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);
  for (const p of parsed.pieces) {
    assert.ok(p.summary.length >= 15, `statistics piece ${p.index}: missing summary`);
    assert.ok(p.blackboardText.length >= 15, `statistics piece ${p.index}: missing blackboard lesson`);
    assert.ok(p.blackboardDiagram.length >= 5, `statistics piece ${p.index}: missing blackboard diagram`);
    assert.ok(p.architectureDiagram.nodes.length >= 2, `statistics piece ${p.index}: expected >= 2 architectureDiagram nodes`);
    for (const node of p.architectureDiagram.nodes) {
      assert.ok(validIcons.has(node.icon), `statistics piece ${p.index}: invalid arch icon "${node.icon}"`);
      assert.ok(node.label.length > 0, `statistics piece ${p.index}: empty arch node label`);
    }
    assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `statistics piece ${p.index}: codeExample.file must end with .js`);
    assert.ok(p.codeExample.code.length >= 15, `statistics piece ${p.index}: codeExample.code missing or too short`);
    assert.ok(p.companyExamples.length >= 2, `statistics piece ${p.index}: expected >= 2 company examples`);
    for (const ex of p.companyExamples) {
      assert.ok(ex.company.length > 0, `statistics piece ${p.index}: companyExample missing company`);
      assert.ok(ex.app.length > 0, `statistics piece ${p.index}: companyExample missing app`);
      assert.ok(ex.detail.length > 0, `statistics piece ${p.index}: companyExample missing detail`);
      assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `statistics piece ${p.index}: companyExample missing valid https:// url for ${ex.company}`);
    }
    assert.ok(p.selector.length > 0, `statistics piece ${p.index}: missing selector`);
    assert.ok(p.tabSelector.length > 0, `statistics piece ${p.index}: missing tabSelector`);
    assert.ok(p.tourSpot.length > 0, `statistics piece ${p.index}: missing tourSpot`);
    assert.ok(p.anchor && p.anchor.x >= 0 && p.anchor.x <= 100 && p.anchor.y >= 0 && p.anchor.y <= 100);
  }

  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.match(tutorialJs, /function getTargetQueryContext\(/, 'ri-tutorial.js must define getTargetQueryContext for inline windows');
  assert.match(tutorialJs, /querySelector\('\.retro-body'\)/, 'attachToHostFrame must fall back to .retro-body for inline system windows');
});

test('ri-tutorial.js resets scrollTop when rendering a new bubble card or list popover', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.match(
    tutorialJs,
    /function renderBubbleContent\(\)\s*\{[\s\S]*?clearEl\(bubbleEl\);\s*bubbleEl\.scrollTop = 0;/,
    'renderBubbleContent must reset bubbleEl.scrollTop to 0 when entering a new step'
  );
  assert.match(
    tutorialJs,
    /function renderListPopover\(\)\s*\{[\s\S]*?clearEl\(listPopoverEl\);\s*listPopoverEl\.scrollTop = 0;/,
    'renderListPopover must reset listPopoverEl.scrollTop to 0 when rendering the breakdown list'
  );
});

test('ri-tutorial.js renders separate Architecture and Company Examples sections with zero innerHTML', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must not use innerHTML');
  assert.match(tutorialJs, /ri-tour-arch-section/, 'missing separate Architecture section class');
  assert.match(tutorialJs, /ri-tour-company-section/, 'missing separate Company Examples section class');
  assert.match(tutorialJs, /ri-tour-arch-diagram/, 'missing icon-designed architecture diagram container');
  assert.match(tutorialJs, /ri-tour-arch-node/, 'missing architecture diagram node class');
  assert.match(tutorialJs, /ri-tour-code-block/, 'missing JS code example block class');
  assert.doesNotMatch(tutorialJs, /ri-tour-company-app/, 'company examples should not render separate app badge labels');
  assert.match(tutorialJs, /ri-tour-company-link/, 'missing external link icon anchor class');
  assert.match(tutorialJs, /'external-link'/, 'missing external-link icon key');
  assert.match(tutorialJs, /openExternalUrlConfirmModal/, 'missing external URL confirmation modal helper');
  assert.match(tutorialJs, /ri-tour-url-modal/, 'missing external URL confirmation modal class');
  assert.match(tutorialJs, /retro-win-frame rc-dialog-frame ri-tour-url-modal/, 'modal must use native retro-win-frame chrome');
  assert.match(tutorialJs, /retro-titlebar ri-tour-url-modal-head/, 'modal must use native retro-titlebar');
  assert.match(tutorialJs, /retro-body rc-dialog-body ri-tour-url-modal-body/, 'modal must use native retro-body');
  assert.match(tutorialJs, /retro-input rc-dialog-input ri-tour-url-input/, 'modal input must use native retro-input');
  assert.match(tutorialJs, /retro-btn ri-tour-url-cancel/, 'modal cancel button must use native retro-btn');
  assert.match(tutorialJs, /retro-btn retro-btn-primary ri-tour-url-continue/, 'modal continue button must use native retro-btn-primary');
  assert.match(tutorialJs, /ri-tour-url-warning/, 'missing external URL warning banner class');
  assert.match(tutorialJs, /ri-tour-url-input/, 'missing typed URL confirmation input class');
  assert.match(tutorialJs, /may be dangerous/i, 'missing warning text stating external sites may be dangerous');
  assert.match(tutorialJs, /archSumLabel\.textContent = 'Architecture'/, 'Architecture summary label missing');
  assert.match(tutorialJs, /compSumLabel\.textContent = 'Company Examples'/, 'Company Examples summary label missing');
});

test('RCRiTutorial validates external URLs and requires typed root domain confirmation', () => {
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(RiTutorial.isSafeExternalUrl('https://example.com'), true);
  assert.equal(RiTutorial.isSafeExternalUrl('http://example.com/docs'), true);
  assert.equal(RiTutorial.isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(RiTutorial.isSafeExternalUrl('data:text/html,hi'), false);
  assert.equal(RiTutorial.isSafeExternalUrl('/relative/path'), false);
  assert.equal(RiTutorial.isSafeExternalUrl(''), false);

  assert.equal(RiTutorial.extractRootDomain('https://docs.anthropic.com/en/docs/claude-code'), 'anthropic.com');
  assert.equal(RiTutorial.extractRootDomain('https://www.microsoft.com/en-us/microsoft-365/excel'), 'microsoft.com');
  assert.equal(RiTutorial.extractRootDomain('https://bbc.co.uk/news'), 'bbc.co.uk');
  assert.equal(RiTutorial.extractRootDomain('javascript:alert(1)'), '');

  assert.equal(RiTutorial.doesTypedUrlMatch('anthropic.com', 'https://docs.anthropic.com/en/docs/claude-code'), true);
  assert.equal(RiTutorial.doesTypedUrlMatch('  ANTHROPIC.COM  ', 'https://docs.anthropic.com/en/docs/claude-code'), true);
  assert.equal(RiTutorial.doesTypedUrlMatch('docs.anthropic.com', 'https://docs.anthropic.com/en/docs/claude-code'), false);
  assert.equal(RiTutorial.doesTypedUrlMatch('https://docs.anthropic.com/en/docs/claude-code', 'https://docs.anthropic.com/en/docs/claude-code'), false);
  assert.equal(RiTutorial.doesTypedUrlMatch('evil.com', 'https://docs.anthropic.com/en/docs/claude-code'), false);
  assert.equal(RiTutorial.doesTypedUrlMatch('', 'https://docs.anthropic.com/en/docs/claude-code'), false);
  assert.equal(RiTutorial.doesTypedUrlMatch('javascript:alert(1)', 'javascript:alert(1)'), false);
});

test('organization-settings has a valid Professor Ri tutorial.json and modal wiring', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);

  const planPath = path.join(__dirname, '..', 'system', 'auth', 'tutorial.json');
  assert.ok(fs.existsSync(planPath), 'missing apps/system/auth/tutorial.json');
  const parsed = RiTutorial.parseTutorialJson(fs.readFileSync(planPath, 'utf8'));
  assert.ok(parsed.appSummary.length >= 20, 'organization-settings: missing appSummary');
  assert.ok(parsed.pieces.length >= 10, `organization-settings: expected >= 10 pieces, got ${parsed.pieces.length}`);

  for (const p of parsed.pieces) {
    assert.ok(p.name.length > 0, `piece ${p.index}: missing name`);
    assert.ok(p.summary.length >= 25, `piece ${p.index}: summary too short`);
    assert.ok(p.blackboardText.length >= 25, `piece ${p.index}: blackboardText too short`);
    assert.ok(p.blackboardDiagram.length >= 5, `piece ${p.index}: blackboardDiagram missing`);
    assert.ok(p.architectureDiagram.nodes.length >= 2, `piece ${p.index}: expected >= 2 architectureDiagram nodes`);
    for (const node of p.architectureDiagram.nodes) {
      assert.ok(validIcons.has(node.icon), `piece ${p.index}: invalid arch icon "${node.icon}"`);
      assert.ok(node.label.length > 0, `piece ${p.index}: empty arch node label`);
    }
    assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `piece ${p.index}: codeExample.file must end with .js`);
    assert.ok(p.codeExample.code.length >= 20, `piece ${p.index}: codeExample.code too short`);
    assert.ok(p.companyExamples.length >= 2, `piece ${p.index}: expected >= 2 company examples`);
    for (const ex of p.companyExamples) {
      assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `piece ${p.index}: invalid https:// url for ${ex.company}`);
    }
    assert.equal(p.clickSelector, '', `piece ${p.index}: must not define clickSelector on Organization Settings controls`);
  }

  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must not use innerHTML');
  assert.match(tutorialJs, /'organization-settings':\s*'\.\/system\/auth\/tutorial\.json'/, 'ri-tutorial.js must register organization-settings path');
  assert.match(tutorialJs, /\.settings-modal-frame\[data-app-slug="/, 'findHostFrame must support .settings-modal-frame');
  assert.match(tutorialJs, /has-ri-tutorial/, 'ri-tutorial.js must toggle has-ri-tutorial class');

  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');
  assert.match(directorJs, /\.settings-modal-frame\[data-app-slug\]/, 'ri-director.js must detect .settings-modal-frame[data-app-slug]');

  const appsJs = fs.readFileSync(path.join(__dirname, '..', 'apps.js'), 'utf8');
  assert.match(appsJs, /setAttribute\('data-app-slug',\s*'organization-settings'\)/, 'apps.js must tag Organization Settings frame');
  assert.match(appsJs, /removeAttribute\('data-app-slug'\)/, 'apps.js must clear data-app-slug on close/switch');
});

test('log has a valid Professor Ri tutorial.json and matching data-log-tour attributes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);

  const planPath = path.join(__dirname, '..', 'system', 'log', 'tutorial.json');
  assert.ok(fs.existsSync(planPath), 'missing apps/system/log/tutorial.json');
  const parsed = RiTutorial.parseTutorialJson(fs.readFileSync(planPath, 'utf8'));
  assert.ok(parsed.appSummary.length >= 20, 'log: missing appSummary');
  assert.ok(parsed.pieces.length >= 6, `log: expected >= 6 pieces, got ${parsed.pieces.length}`);

  const appsJs = fs.readFileSync(path.join(__dirname, '..', 'apps.js'), 'utf8');

  for (const p of parsed.pieces) {
    assert.ok(p.name.length > 0, `piece ${p.index}: missing name`);
    assert.ok(p.summary.length >= 25, `piece ${p.index}: summary too short`);
    assert.ok(p.blackboardText.length >= 25, `piece ${p.index}: blackboardText too short`);
    assert.ok(p.blackboardDiagram.length >= 5, `piece ${p.index}: blackboardDiagram missing`);
    assert.ok(p.architectureDiagram.nodes.length >= 2, `piece ${p.index}: expected >= 2 architectureDiagram nodes`);
    for (const node of p.architectureDiagram.nodes) {
      assert.ok(validIcons.has(node.icon), `piece ${p.index}: invalid arch icon "${node.icon}"`);
      assert.ok(node.label.length > 0, `piece ${p.index}: empty arch node label`);
    }
    assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `piece ${p.index}: codeExample.file must end with .js`);
    assert.ok(p.codeExample.code.length >= 20, `piece ${p.index}: codeExample.code too short`);
    assert.ok(p.companyExamples.length >= 2, `piece ${p.index}: expected >= 2 company examples`);
    for (const ex of p.companyExamples) {
      assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `piece ${p.index}: invalid https:// url for ${ex.company}`);
    }
    assert.equal(p.clickSelector, '', `piece ${p.index}: must not define clickSelector on Log controls`);

    const tourMatches = p.selector.matchAll(/data-log-tour="([^"]+)"/g);
    let foundAny = false;
    for (const m of tourMatches) {
      foundAny = true;
      assert.ok(
        appsJs.includes(`setAttribute('data-log-tour', '${m[1]}')`),
        `apps.js must set data-log-tour="${m[1]}" for piece ${p.index}`
      );
    }
    assert.ok(foundAny, `piece ${p.index}: selector must reference at least one data-log-tour attribute`);
  }

  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must not use innerHTML');
  assert.match(tutorialJs, /log:\s*'\.\/system\/log\/tutorial\.json'/, 'ri-tutorial.js must register log tutorial path');
  assert.equal(RiTutorial.resolveTutorialUrl('log'), './system/log/tutorial.json');
});

test('marketplace has a valid Professor Ri tutorial.json and matching data-mp-tour attributes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);

  const planPath = path.join(__dirname, '..', 'system', 'marketplace', 'tutorial.json');
  assert.ok(fs.existsSync(planPath), 'missing apps/system/marketplace/tutorial.json');
  const parsed = RiTutorial.parseTutorialJson(fs.readFileSync(planPath, 'utf8'));
  assert.ok(parsed.appSummary.length >= 20, 'marketplace: missing appSummary');
  assert.ok(parsed.pieces.length >= 8, `marketplace: expected >= 8 pieces, got ${parsed.pieces.length}`);

  const marketplaceJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'marketplace', 'marketplace.js'), 'utf8');

  for (const p of parsed.pieces) {
    assert.ok(p.name.length > 0, `piece ${p.index}: missing name`);
    assert.ok(p.summary.length >= 25, `piece ${p.index}: summary too short`);
    assert.ok(p.blackboardText.length >= 25, `piece ${p.index}: blackboardText too short`);
    assert.ok(p.blackboardDiagram.length >= 5, `piece ${p.index}: blackboardDiagram missing`);
    assert.ok(p.architectureDiagram.nodes.length >= 2, `piece ${p.index}: expected >= 2 architectureDiagram nodes`);
    for (const node of p.architectureDiagram.nodes) {
      assert.ok(validIcons.has(node.icon), `piece ${p.index}: invalid arch icon "${node.icon}"`);
      assert.ok(node.label.length > 0, `piece ${p.index}: empty arch node label`);
    }
    assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `piece ${p.index}: codeExample.file must end with .js`);
    assert.ok(p.codeExample.code.length >= 20, `piece ${p.index}: codeExample.code too short`);
    assert.ok(p.companyExamples.length >= 2, `piece ${p.index}: expected >= 2 company examples`);
    for (const ex of p.companyExamples) {
      assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `piece ${p.index}: invalid https:// url for ${ex.company}`);
    }
    assert.equal(p.clickSelector, '', `piece ${p.index}: must not define clickSelector on Marketplace controls`);

    const tourMatches = p.selector.matchAll(/data-mp-tour="([^"]+)"/g);
    let foundAny = false;
    for (const m of tourMatches) {
      foundAny = true;
      assert.ok(
        marketplaceJs.includes(`setAttribute('data-mp-tour', '${m[1]}')`),
        `marketplace.js must set data-mp-tour="${m[1]}" for piece ${p.index}`
      );
    }
    assert.ok(foundAny, `piece ${p.index}: selector must reference at least one data-mp-tour attribute`);
  }

  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must not use innerHTML');
  assert.match(tutorialJs, /marketplace:\s*'\.\/system\/marketplace\/tutorial\.json'/, 'ri-tutorial.js must register marketplace tutorial path');
  assert.equal(RiTutorial.resolveTutorialUrl('marketplace'), './system/marketplace/tutorial.json');
});

test('all built-in system windows resolve to valid Professor Ri tutorial.json files with real selectors', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  const validIcons = new Set(RiTutorial.ARCH_ICON_KEYS);
  const appsDir = path.join(__dirname, '..');

  const appsJs = fs.readFileSync(path.join(appsDir, 'apps.js'), 'utf8');
  const appManagerJs = fs.readFileSync(path.join(appsDir, 'system', 'app-manager', 'app-manager.js'), 'utf8');
  const shellHtml = fs.readFileSync(path.join(appsDir, 'system', 'shell', 'index.html'), 'utf8');

  const systemSpecs = [
    { slug: 'files', expectedUrl: './system/files/tutorial.json', source: appsJs, mode: 'js-class' },
    { slug: 'manager', expectedUrl: './system/app-manager/tutorial.json', source: appManagerJs, mode: 'manager' },
    { slug: 'mobile', expectedUrl: './system/mobile/tutorial.json', source: appsJs, mode: 'js-class' },
    { slug: 'shell', expectedUrl: './system/shell/tutorial.json', source: shellHtml, mode: 'html-id' },
    { slug: 'linux-shell', expectedUrl: './system/shell/tutorial.json', source: shellHtml, mode: 'html-id' },
    { slug: 'activity-monitor', expectedUrl: './system/statistics/tutorial.json', source: appsJs, mode: 'stats' },
    { slug: 'code', expectedUrl: './system/code/tutorial.json', source: appsJs, mode: 'js-class' },
    { slug: 'preview', expectedUrl: './system/preview/tutorial.json', source: appsJs, mode: 'js-class' }
  ];

  for (const spec of systemSpecs) {
    assert.equal(RiTutorial.resolveTutorialUrl(spec.slug), spec.expectedUrl, `wrong URL for ${spec.slug}`);
    const planPath = path.join(appsDir, spec.expectedUrl.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(planPath), `missing ${planPath}`);
    const parsed = RiTutorial.parseTutorialJson(fs.readFileSync(planPath, 'utf8'));
    assert.ok(parsed.appSummary.length >= 40, `${spec.slug}: appSummary too short`);
    assert.ok(parsed.pieces.length >= 4, `${spec.slug}: expected >= 4 pieces, got ${parsed.pieces.length}`);

    for (const p of parsed.pieces) {
      assert.ok(p.name.length > 0, `${spec.slug} piece ${p.index}: missing name`);
      assert.ok(p.summary.length >= 25, `${spec.slug} piece ${p.index}: summary too short`);
      assert.ok(p.blackboardText.length >= 25, `${spec.slug} piece ${p.index}: blackboardText too short`);
      assert.ok(p.blackboardDiagram.length >= 5, `${spec.slug} piece ${p.index}: blackboardDiagram missing`);
      assert.ok(p.architectureDiagram.nodes.length >= 2, `${spec.slug} piece ${p.index}: < 2 architectureDiagram nodes`);
      for (const node of p.architectureDiagram.nodes) {
        assert.ok(validIcons.has(node.icon), `${spec.slug} piece ${p.index}: invalid arch icon "${node.icon}"`);
        assert.ok(node.label.length > 0, `${spec.slug} piece ${p.index}: empty arch node label`);
      }
      assert.ok(p.codeExample && p.codeExample.file.endsWith('.js'), `${spec.slug} piece ${p.index}: codeExample.file must end with .js`);
      assert.ok(p.codeExample.code.length >= 20, `${spec.slug} piece ${p.index}: codeExample.code too short`);
      assert.ok(p.companyExamples.length >= 2, `${spec.slug} piece ${p.index}: < 2 companyExamples`);
      for (const ex of p.companyExamples) {
        assert.ok(ex.company.length > 0, `${spec.slug} piece ${p.index}: missing company`);
        assert.ok(ex.app.length > 0, `${spec.slug} piece ${p.index}: missing app`);
        assert.ok(ex.detail.length > 0, `${spec.slug} piece ${p.index}: missing detail`);
        assert.ok(ex.url && ex.url.startsWith('https://') && RiTutorial.isSafeExternalUrl(ex.url), `${spec.slug} piece ${p.index}: invalid url for ${ex.company}`);
      }
      assert.equal(p.clickSelector, '', `${spec.slug} piece ${p.index}: must not set clickSelector on system window controls`);
      assert.ok(p.selector.length > 0, `${spec.slug} piece ${p.index}: missing selector`);
      assert.ok(p.tourSpot.length > 0, `${spec.slug} piece ${p.index}: missing tourSpot`);
      assert.ok(p.anchor && p.anchor.x >= 0 && p.anchor.x <= 100 && p.anchor.y >= 0 && p.anchor.y <= 100);

      if (spec.mode === 'js-class') {
        const classes = [...p.selector.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
        assert.ok(classes.length >= 1, `${spec.slug} piece ${p.index}: expected at least one class selector`);
        assert.ok(classes.some((cls) => spec.source.includes(cls)), `${spec.slug} piece ${p.index}: none of [${classes.join(', ')}] found in apps.js`);
      } else if (spec.mode === 'html-id') {
        const ids = [...p.selector.matchAll(/#([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
        assert.ok(ids.length >= 1, `${spec.slug} piece ${p.index}: expected at least one #id selector`);
        assert.ok(ids.some((id) => spec.source.includes(`id="${id}"`)), `${spec.slug} piece ${p.index}: none of [${ids.join(', ')}] found in shell/index.html`);
      } else if (spec.mode === 'manager') {
        const panelMatch = p.selector.match(/data-am-panel="([^"]+)"/);
        if (panelMatch) {
          const panelKey = panelMatch[1];
          assert.ok(spec.source.includes(`id: '${panelKey}'`), `manager piece ${p.index}: tab id '${panelKey}' not found in app-manager.js`);
        } else {
          const clsMatch = p.selector.match(/\.([a-zA-Z0-9_-]+)/);
          assert.ok(clsMatch && spec.source.includes(clsMatch[1]), `manager piece ${p.index}: selector "${p.selector}" not found in app-manager.js`);
        }
      } else if (spec.mode === 'stats') {
        const tabMatch = p.tabSelector.match(/data-stats-tab="([^"]+)"/);
        assert.ok(tabMatch && spec.source.includes(`'data-stats-tab', '${tabMatch[1]}'`), `activity-monitor piece ${p.index}: tab missing in apps.js`);
      }
    }
  }
});

test('tutorial exit restores window perch cleanly and prevents background blur deactivation', () => {
  const fs = require('node:fs');
  const path = require('node:path');

  // 1. apps.js isDesktopBackgroundTarget excludes tutorial UI overlays/controls
  const appsJs = fs.readFileSync(path.join(__dirname, '..', 'apps.js'), 'utf8');
  const bgTargetMatch = appsJs.match(/function isDesktopBackgroundTarget\([\s\S]*?\n  \}/);
  assert.ok(bgTargetMatch, 'apps.js must define isDesktopBackgroundTarget');
  for (const sel of ['.ri-tour-overlay', '.ri-tour-bubble', '.ri-tour-controls', '.ri-tour-list-popover', '.ri-tour-ext-backdrop']) {
    assert.ok(bgTargetMatch[0].includes(sel), `isDesktopBackgroundTarget must exclude ${sel}`);
  }

  // 2. RCRiDirector.restoreWindowPerch handles visible vs closed/hidden frames and clears dismissed/suppressed state
  const directorPath = require.resolve('../system/mascot/ri-director.js');
  delete require.cache[directorPath];

  const prevDoc = globalThis.document;
  const prevWin = globalThis.innerWidth;
  const prevHei = globalThis.innerHeight;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  const makeMockEl = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    return {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      type: '',
      hidden: false,
      style: {},
      width: 0,
      height: 0,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => {
          const on = force === undefined ? !classes.has(c) : Boolean(force);
          if (on) classes.add(c); else classes.delete(c);
          return on;
        },
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) || '',
      removeAttribute: (k) => attrs.delete(k),
      addEventListener: () => {},
      getContext: () => ({ setTransform: () => {}, clearRect: () => {}, fillRect: () => {} })
    };
  };
  const appended = [];
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 800;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = {
    body: {
      appendChild: (el) => { appended.push(el); return el; },
      classList: { contains: () => false, add: () => {}, remove: () => {} }
    },
    createElement: (tag) => makeMockEl(tag),
    querySelectorAll: () => [],
    addEventListener: () => {}
  };

  try {
    require(directorPath);
    const dir = globalThis.RCRiDirector;
    assert.equal(typeof dir.restoreWindowPerch, 'function', 'RCRiDirector must export restoreWindowPerch');

    assert.equal(dir.restoreWindowPerch(null, 'paint', 'Paint'), false);

    const hiddenFrame = {
      hidden: true,
      classList: { contains: () => false },
      getBoundingClientRect: () => ({ left: 100, top: 80, right: 700, width: 600, height: 400 }),
      getAttribute: () => 'paint'
    };
    assert.equal(dir.restoreWindowPerch(hiddenFrame, 'paint', 'Paint'), false);

    const closedFrame = {
      hidden: false,
      classList: { contains: (c) => c === 'is-closed' },
      getBoundingClientRect: () => ({ left: 100, top: 80, right: 700, width: 600, height: 400 }),
      getAttribute: () => 'paint'
    };
    assert.equal(dir.restoreWindowPerch(closedFrame, 'paint', 'Paint'), false);

    const zeroFrame = {
      hidden: false,
      classList: { contains: () => false },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, width: 0, height: 0 }),
      getAttribute: () => 'paint'
    };
    assert.equal(dir.restoreWindowPerch(zeroFrame, 'paint', 'Paint'), false);

    const visibleFrame = {
      hidden: false,
      classList: { contains: () => false },
      getBoundingClientRect: () => ({ left: 120, top: 90, right: 760, width: 640, height: 420 }),
      getAttribute: (k) => (k === 'data-app-slug' ? 'paint' : '')
    };
    assert.equal(dir.restoreWindowPerch(visibleFrame, 'paint', 'Paint'), true);
  } finally {
    globalThis.document = prevDoc;
    globalThis.innerWidth = prevWin;
    globalThis.innerHeight = prevHei;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancelRaf;
  }

  // 3. Static checks for ri-director.js restoreWindowPerch clearing dismissed/suppressed state
  const directorJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-director.js'), 'utf8');
  const restoreFnMatch = directorJs.match(/function restoreWindowPerch\([\s\S]*?\n  \}/);
  assert.ok(restoreFnMatch, 'ri-director.js must define restoreWindowPerch');
  assert.match(restoreFnMatch[0], /dismissedWindowPerch\s*=\s*null/, 'restoreWindowPerch must clear dismissedWindowPerch');
  assert.match(restoreFnMatch[0], /windowPerchSuppressUntil\s*=\s*0/, 'restoreWindowPerch must clear windowPerchSuppressUntil');
  assert.match(restoreFnMatch[0], /phase:\s*'perch'/, 'restoreWindowPerch must place Ri directly into perch phase');

  // 4. Static checks for ri-tutorial.js perch scale sync, somersault clamp, and close handoff
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  const originFnMatch = tutorialJs.match(/function computeTitleBarPerchOrigin\([\s\S]*?\n  \}/);
  assert.ok(originFnMatch, 'ri-tutorial.js must define computeTitleBarPerchOrigin');
  assert.match(originFnMatch[0], /RCRiRender\.getScale\(\)/, 'computeTitleBarPerchOrigin must use RCRiRender.getScale()');

  const finishCloseMatch = tutorialJs.match(/function finishClose\([\s\S]*?\n  \}/);
  assert.ok(finishCloseMatch, 'ri-tutorial.js must define finishClose');
  assert.match(finishCloseMatch[0], /RCRiBridge\.focusApp\(closingSlug\)/, 'finishClose must re-focus an inactive host window via RCRiBridge.focusApp');
  assert.match(finishCloseMatch[0], /RCRiDirector\.restoreWindowPerch\(closingFrame,\s*closingSlug,\s*closingTitle\)/, 'finishClose must hand off to RCRiDirector.restoreWindowPerch');
});

test('RCRiTutorial.computeTrainingWindowPosition places window left or right of Ri without blocking target or Ri', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const RiTutorial = require('../system/mascot/ri-tutorial.js');
  assert.equal(typeof RiTutorial.computeTrainingWindowPosition, 'function');

  // 1. Target on left + Ri on right -> window appears to the right of Ri
  const rightPos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 1280,
    viewportH: 800,
    popW: 320,
    popH: 220,
    mascotRect: { x: 420, y: 260, w: 72, h: 96 },
    targetRect: { x: 120, y: 220, w: 260, h: 160 }
  });
  assert.equal(rightPos.side, 'right');
  assert.ok(rightPos.x >= 420 + 72, `expected window right of Ri, got x=${rightPos.x}`);
  assert.equal(rightPos.targetOverlap, 0);
  assert.equal(rightPos.mascotOverlap, 0);

  // 2. Target on right + Ri on left -> window appears to the left of Ri
  const leftPos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 1280,
    viewportH: 800,
    popW: 320,
    popH: 220,
    mascotRect: { x: 620, y: 260, w: 72, h: 96 },
    targetRect: { x: 740, y: 220, w: 300, h: 160 }
  });
  assert.equal(leftPos.side, 'left');
  assert.ok(leftPos.x + leftPos.w <= 620, `expected window left of Ri, got x=${leftPos.x}, w=${leftPos.w}`);
  assert.equal(leftPos.targetOverlap, 0);
  assert.equal(leftPos.mascotOverlap, 0);

  // 3. Tight right clearance (220 <= avail < 320) -> shrinks width to fit cleanly beside Ri
  const shrinkPos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 800,
    viewportH: 600,
    popW: 320,
    minPopW: 220,
    popH: 200,
    mascotRect: { x: 440, y: 200, w: 72, h: 96 },
    targetRect: { x: 120, y: 160, w: 290, h: 180 },
    gap: 12,
    pad: 8
  });
  assert.equal(shrinkPos.side, 'right');
  assert.ok(shrinkPos.w >= 220 && shrinkPos.w < 320, `expected shrunk width in [220, 320), got ${shrinkPos.w}`);
  assert.ok(shrinkPos.x >= 440 + 72);
  assert.ok(shrinkPos.x + shrinkPos.w <= 800 - 8);
  assert.equal(shrinkPos.targetOverlap, 0);
  assert.equal(shrinkPos.mascotOverlap, 0);

  // 4. Ri standing above or below a wide target -> places window left or right of Ri with zero overlap
  const wideAbovePos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 1280,
    viewportH: 800,
    popW: 320,
    popH: 200,
    mascotRect: { x: 600, y: 120, w: 72, h: 96 },
    targetRect: { x: 300, y: 280, w: 680, h: 140 }
  });
  assert.ok(wideAbovePos.side === 'left' || wideAbovePos.side === 'right');
  assert.equal(wideAbovePos.targetOverlap, 0);
  assert.equal(wideAbovePos.mascotOverlap, 0);
  if (wideAbovePos.side === 'right') {
    assert.ok(wideAbovePos.x >= 600 + 72);
  } else {
    assert.ok(wideAbovePos.x + wideAbovePos.w <= 600);
  }

  // 5. Controls bar reserve keeps bottom of popover + navReserve inside viewport
  const bottomPos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 1280,
    viewportH: 480,
    popW: 320,
    popH: 240,
    navReserve: 38,
    mascotRect: { x: 500, y: 340, w: 72, h: 96 },
    targetRect: { x: 100, y: 280, w: 320, h: 160 },
    pad: 8
  });
  assert.ok(bottomPos.y + 240 + 38 <= 480 - 8, `expected navReserve to stay in viewport, got y=${bottomPos.y}`);
  assert.equal(bottomPos.targetOverlap, 0);
  assert.equal(bottomPos.mascotOverlap, 0);

  // 6. Narrow viewport fallback still picks left or right minimizing target overlap
  const narrowPos = RiTutorial.computeTrainingWindowPosition({
    viewportW: 380,
    viewportH: 600,
    popW: 320,
    minPopW: 220,
    popH: 180,
    mascotRect: { x: 260, y: 220, w: 48, h: 64 },
    targetRect: { x: 10, y: 200, w: 230, h: 140 }
  });
  assert.ok(narrowPos.side === 'left' || narrowPos.side === 'right');
  assert.ok(narrowPos.x >= 8 && narrowPos.x + narrowPos.w <= 380 - 8);

  // 7. Static wiring checks: zero innerHTML, toggle listeners reposition bubble, and data-side attribute set
  const tutorialJs = fs.readFileSync(path.join(__dirname, '..', 'system', 'mascot', 'ri-tutorial.js'), 'utf8');
  assert.equal(/\.innerHTML\b/.test(tutorialJs), false, 'ri-tutorial.js must not use innerHTML');
  assert.match(tutorialJs, /archDetails\.addEventListener\('toggle'[\s\S]*?positionHighlightAndBubble\(\)/);
  assert.match(tutorialJs, /compDetails\.addEventListener\('toggle'[\s\S]*?positionHighlightAndBubble\(\)/);
  assert.match(tutorialJs, /setAttribute\('data-side',\s*pos\.side\)/);
});
