'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RiMemory = require('../system/mascot/ri-memory.js');
const MemoryData = require('../system/mascot/memory-data.js');
const MemoryInsights = require('../system/mascot/memory-insights.js');
const RiDogs = require('../system/mascot/ri-dogs.js');
const ProtectedApps = require('../system/auth/protected-apps.js');

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeFakeStorage(map) {
  const reads = [];
  const writes = [];
  return {
    reads,
    writes,
    getItem(k) { reads.push(k); return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem(k, v) { writes.push([k, v]); map[k] = String(v); },
    removeItem(k) { writes.push(['remove', k]); delete map[k]; }
  };
}

test('Memory sprites: every frame is 24x32 and workstation is 16x16 with valid palette keys', () => {
  const names = Object.keys(RiMemory.ANIMATIONS);
  assert.ok(names.length >= 12);
  for (const name of names) {
    const frames = RiMemory.ANIMATIONS[name];
    assert.ok(Array.isArray(frames) && frames.length >= 1, `${name} must have >=1 frame`);
    frames.forEach((frame, fIdx) => {
      assert.equal(frame.length, RiMemory.HEIGHT, `${name}[${fIdx}] height`);
      frame.forEach((row, rIdx) => {
        assert.equal(row.length, RiMemory.WIDTH, `${name}[${fIdx}] row ${rIdx} width`);
        for (const ch of row) {
          assert.ok(Object.prototype.hasOwnProperty.call(RiMemory.PALETTE, ch), `${name}[${fIdx}] unknown key "${ch}"`);
        }
      });
    });
  }

  assert.ok(RiMemory.COMPUTER_FRAMES.length >= 3);
  RiMemory.COMPUTER_FRAMES.forEach((frame, fIdx) => {
    assert.equal(frame.length, RiMemory.COMP_HEIGHT);
    frame.forEach((row) => {
      assert.equal(row.length, RiMemory.COMP_WIDTH);
      for (const ch of row) {
        assert.ok(Object.prototype.hasOwnProperty.call(RiMemory.COMPUTER_PALETTE, ch));
      }
    });
  });

  // Colour guard: red dress ('r'), black hair ('k'), gold ('y'), robot LED ('b'), metal ('m')
  assert.ok(RiMemory.PALETTE.r && RiMemory.PALETTE.k && RiMemory.PALETTE.m);
  const idleFlat = RiMemory.ANIMATIONS.idle[0].join('');
  assert.ok(idleFlat.includes('r'), 'idle[0] must include red dress');
  assert.ok(idleFlat.includes('k'), 'idle[0] must include black hair');
  assert.ok(idleFlat.includes('y'), 'idle[0] must include gold accents');
  assert.ok(idleFlat.includes('m'), 'idle[0] must include robotic metallic joints');
  // No side ears on forehead/eye rows
  assert.equal(RiMemory.ANIMATIONS.idle[0][6][3], '.', 'no ear on left side');
  assert.equal(RiMemory.ANIMATIONS.idle[0][6][20], '.', 'no ear on right side');
});

test('Memory roam state machine: bounds, desk work cycle, talk interrupt, reduced motion', () => {
  const rng = seededRng(42);
  const st = RiMemory.createState(rng);
  st.deskCooldown = 0; // force workstation trip soon
  st.modeTimer = 0;
  const ctx = { floorY: 500, vw: 1024, scale: 3, ri: { x: 200, w: 72, active: true, climbing: false }, dogs: [] };

  let sawWork = false;
  let sawWalk = false;
  for (let i = 0; i < 400; i++) {
    RiMemory.step(st, ctx, 0.1, { rng });
    const b = RiMemory.getBounds(st, 3);
    assert.ok(b.width > 0 && b.height > 0);
    assert.ok(b.left >= 0 && b.left <= ctx.vw, `out of bounds x=${b.left}`);
    if (st.mode === 'toDesk' || st.mode === 'walk') sawWalk = true;
    if (st.mode === 'work') sawWork = true;
  }
  assert.ok(sawWalk, 'Memory should walk/roam');
  assert.ok(sawWork, 'Memory should reach workstation and do data work');

  // Clicking while talking stops her
  RiMemory.setTalking(st, true);
  RiMemory.step(st, ctx, 0.1, { rng });
  assert.equal(st.mode, 'talk');

  // Reduced motion freezes on idle[0]
  const rm = RiMemory.createState(rng);
  RiMemory.step(rm, { floorY: 500, vw: 1024, scale: 3, reducedMotion: true }, 0.5, { rng });
  assert.equal(rm.anim, 'idle');
  assert.equal(rm.frame, 0);
  assert.equal(rm.mode, 'idle');

  // Login variant differs in palette and supports stepLogin + ragdoll hair strands
  assert.notEqual(RiMemory.LOGIN_PALETTE.r, RiMemory.PALETTE.r);
  const lm = RiMemory.createState(rng, { variant: 'login' });
  assert.equal(lm.variant, 'login');
  assert.equal(lm.hair.left.length, 4);
  assert.equal(lm.hair.right.length, 4);
  RiMemory.stepLogin(lm, 320, 1, 0.05);
  assert.ok(lm.x >= 8);
});

test('Memory adapters: read-only, malformed JSON safe, vault never reads ciphertext directly', async () => {
  const store = makeFakeStorage({
    rc_calendar_events_v1: JSON.stringify([{ id: '1', date: '2026-12-24', title: 'Chai with Ri', startMin: 600, endMin: 630 }]),
    rctodo_v1_data: '{bad-json',
    rctodo_v1_vault: 'SECRET_CIPHERTEXT_BLOB',
    rctyping_v1_data_vault: 'TYPING_CIPHERTEXT_BLOB'
  });

  // 1) Locked vault: never returns ciphertext, reports locked
  const lockedRes = await MemoryData.collect(['calendar', 'todo', 'todo-vault', 'typing-vault'], {
    storage: store,
    bridge: { hasCapability: () => false, sendToApp: async () => ({ ok: false }) },
    now: Date.parse('2026-12-24T12:00:00Z')
  });
  assert.equal(lockedRes.calendar.ok, true);
  assert.equal(lockedRes.calendar.data.events.length, 1);
  assert.equal(lockedRes.todo.ok, false);
  assert.equal(lockedRes['todo-vault'].ok, false);
  assert.equal(lockedRes['todo-vault'].locked, true);
  assert.equal(lockedRes['typing-vault'].ok, false);
  assert.equal(lockedRes['typing-vault'].locked, true);
  assert.equal(store.writes.length, 0, 'adapters must be strictly read-only');
  assert.ok(!store.reads.includes('rctyping_v1_data_vault'), 'typing-vault adapter must not read vault ciphertext');

  // 2) Unlocked app hands over vault data in-memory
  const unlockedRes = await MemoryData.collect(['todo-vault'], {
    storage: store,
    bridge: {
      hasCapability: (slug, action) => slug === 'to-do-list' && action === 'memory.snapshot',
      sendToApp: async () => ({ ok: true, data: { locked: false, tasks: [{ id: 'v1', title: 'Secret task', done: false }] } })
    }
  });
  assert.equal(unlockedRes['todo-vault'].ok, true);
  assert.equal(unlockedRes['todo-vault'].data.tasks.length, 1);
});

test('Memory catch-all adapter covers every key in RCProtectedApps', async () => {
  const store = makeFakeStorage({ carnsi_app_titles_v1: '{"a":"b"}' });
  const res = await MemoryData.collect(['other'], {
    storage: store,
    protectedApps: ProtectedApps
  });
  assert.equal(res.other.ok, true);
  const reported = new Set(res.other.data.localStorageKeys.map((k) => k.key));
  const covered = new Set(MemoryData.COVERED_LS_KEYS);
  for (const key of ProtectedApps.PROTECTED_LOCALSTORAGE_KEYS) {
    assert.ok(covered.has(key) || reported.has(key), `Key "${key}" must be covered by an adapter or catch-all`);
  }
});

test('Memory insights & router produce deterministic rule-based outputs', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const snap = {
    calendar: { ok: true, data: { events: [{ date: '2026-12-24', title: 'Demo', startMin: 540, endMin: 600, allDay: false }] } },
    typing: { ok: true, data: { sessions: [{ wpm: 60, accuracy: 95 }, { wpm: 65, accuracy: 96 }], certificateCount: 1 } }
  };
  const cal = MemoryInsights.agenda(snap, now);
  assert.ok(cal.headline.includes('1 event today'));

  // Fewer than MIN_TYPING_SESSIONS -> honest "not enough data"
  const typ = MemoryInsights.typing(snap, now);
  assert.equal(typ.headline, 'Not enough typing data yet.');

  assert.equal(MemoryInsights.routeQuestion('what is on my calendar?'), 'agenda');
  assert.equal(MemoryInsights.routeQuestion('give me a daily briefing'), 'overview');
  assert.equal(MemoryInsights.routeQuestion('show my amazon returns'), 'returns');
  assert.equal(MemoryInsights.routeQuestion('blah blah xyz'), 'unknown');
});

test('Memory daily briefing hides empty sections, nuggets, missing paint autosave, and registry check', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const emptySnap = {
    calendar: { ok: true, data: { events: [] } },
    todo: { ok: true, data: { tasks: [] } },
    returns: { ok: true, data: { items: [] } },
    typing: { ok: true, data: { sessions: [{ wpm: 60, accuracy: 95 }] } },
    travel: { ok: true, data: { trips: [], locationCount: 0 } },
    usage: { ok: true, data: { stats: {} } },
    nuggets: { ok: true, data: { seen: 20, total: 20, unseen: 0, byCategory: {} } },
    paint: { ok: true, data: { hasAutosave: false } },
    other: { ok: true, data: { localStorageKeys: [{ key: 'a', present: true }], idbDatabases: [{ entries: 1 }] } }
  };

  assert.deepEqual(MemoryInsights.overview(emptySnap, now), {
    headline: 'Your calendar is wide open.',
    facts: [],
    suggestion: null
  });

  const withData = Object.assign({}, emptySnap, {
    todo: { ok: true, data: { tasks: [{ id: '1', done: false }] } },
    usage: { ok: true, data: { stats: { 'app-manager': { opens: 4, timeMs: 300000 } } } },
    paint: { ok: true, data: { hasAutosave: true } }
  });
  const briefing = MemoryInsights.overview(withData, now);
  assert.equal(briefing.headline, 'Here is your daily briefing.');
  assert.deepEqual(briefing.facts, [
    'Your calendar is wide open.',
    '1 open task, 0 done.',
    'Most used: App Manager (5 minutes spent).',
    'Paint has an autosaved canvas.'
  ]);

  const titledUsage = MemoryInsights.usage({
    usage: { ok: true, data: { stats: { 'rc-typing': { title: 'Typist', opens: 3, timeMs: 60000 } } } }
  });
  assert.equal(titledUsage.headline, 'Most used: Typist (1 minute spent).');
  assert.deepEqual(titledUsage.facts, ['Top apps: Typist (3).']);
});

test('Dogs interact with Memory when active, and ignore when inactive or Ri climbs', () => {
  const rng = seededRng(7);
  const state = RiDogs.createState();
  state.fetchCooldown = 999;
  state.playCooldown = 999;
  state.dogs[0].npcCooldown = 0;

  const npc = { active: true, x: 750, floorY: 500, w: 72, h: 96, mode: 'idle', talking: true, thinking: false, atDesk: false };
  let visited = false;
  for (let i = 0; i < 200; i++) {
    RiDogs.step(state, { x: 100, y: 500, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: false, canFetch: false, npc }, 0.1, { rng });
    if (RiDogs.getNpcVisit(state).active) visited = true;
  }
  assert.ok(visited, 'dog should approach, sniff, and sit near Memory');

  // Climbing overrides NPC interaction
  RiDogs.step(state, { x: 100, y: 200, floorY: 500, sw: 72, vw: 1024, scale: 3, isClimbing: true, canFetch: false, npc }, 0.1, { rng });
  assert.equal(RiDogs.getNpcVisit(state).active, false);
});
