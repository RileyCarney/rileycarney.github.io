'use strict';

const assert = require('assert');
const Ach = require('../system/achievements/achievements.js');

function makeMemStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

// 1. Metadata & <= 30 min thresholds
assert.strictEqual(Ach.GROUP, 'Achievements', 'Group must be Achievements');
assert.deepStrictEqual(Ach.TIERS, ['beginner', 'intermediate', 'advanced']);
const maxTime = Math.max(...Ach.THRESHOLDS.timeMs.map(t => t.value));
assert.ok(maxTime <= 30 * 60 * 1000, 'Max time threshold must be <= 30 minutes');
assert.ok(Ach.CATALOG.every(c => c.group === 'Achievements'), 'All catalog items must belong to Achievements');
assert.ok(Ach.CATALOG.some(c => c.app === 'shell'), 'Shell achievements must be in catalog');
assert.ok(Ach.CATALOG.some(c => c.app === 'marketplace'), 'Marketplace achievements must be in catalog');
assert.strictEqual(Ach.APP_TITLES['rc-travel'], 'Travel', 'rc-travel title must be Travel');
assert.strictEqual(Ach.getById('tier:har-analyzer:timeMs:beginner').name, 'Har Analyzer: Settled In', 'har-analyzer settled in title format');

// 2. Tier unlock & no double unlock
const stats = { calendar: { opens: 6, timeMs: 30 * 60 * 1000, clicks: 30 } };
const first = Ach.evaluate(stats, Ach.emptyState(), { now: 1700000000000, profileId: 'p1' });
assert.ok(first.newlyUnlocked.includes('tier:calendar:opens:beginner'));
assert.ok(first.newlyUnlocked.includes('tier:calendar:opens:intermediate'));
assert.ok(!first.newlyUnlocked.includes('tier:calendar:opens:advanced'));
assert.ok(first.newlyUnlocked.includes('tier:calendar:timeMs:advanced'));
assert.ok(first.newlyUnlocked.includes('tier:calendar:clicks:beginner'));

const second = Ach.evaluate(stats, first.nextState, { now: 1700000005000, profileId: 'p1' });
assert.strictEqual(second.newlyUnlocked.length, 0, 'Must not double-unlock already unlocked achievements');

// 3. Clearing stats does not remove unlocked achievements
const afterClear = Ach.evaluate({}, first.nextState, { now: 1700000010000, profileId: 'p1' });
assert.strictEqual(afterClear.newlyUnlocked.length, 0);
assert.ok(afterClear.nextState.unlocked['tier:calendar:timeMs:advanced'], 'Unlocked achievements survive cleared stats');
const prog = Ach.getProgress(Ach.getById('tier:calendar:clicks:intermediate'), {}, first.nextState);
assert.strictEqual(prog.unlocked, false);
assert.strictEqual(prog.current, 0);

// 4. Profile isolation
const store = makeMemStorage();
Ach.saveState('alice', first.nextState, store);
assert.ok(Ach.loadState('alice', store).unlocked['tier:calendar:opens:beginner']);
assert.strictEqual(Object.keys(Ach.loadState('bob', store).unlocked).length, 0);
assert.strictEqual(Object.keys(Ach.loadState('guest', store).unlocked).length, 0);

// 5. Event validation, count mode, and max mode
const bad = Ach.applyEvent(Ach.emptyState(), 'calendar', 'fake-event', 1, { now: 1000 });
assert.strictEqual(bad.accepted, false);
const badApp = Ach.applyEvent(Ach.emptyState(), 'unknown-app', 'export', 1, { now: 1000 });
assert.strictEqual(badApp.accepted, false);

const calEv = Ach.applyEvent(Ach.emptyState(), 'calendar', 'event-created', 1, { now: 1000 });
assert.strictEqual(calEv.accepted, true);
assert.ok(calEv.newlyUnlocked.includes('action:calendar:event-created'));

let todoState = Ach.emptyState();
for (let i = 0; i < 9; i++) {
  todoState = Ach.applyEvent(todoState, 'to-do-list', 'todo-completed', 1, { now: 2000 + i }).nextState;
}
assert.ok(!todoState.unlocked['action:to-do-list:todo-completed']);
const todoDone = Ach.applyEvent(todoState, 'to-do-list', 'todo-completed', 1, { now: 3000 });
assert.ok(todoDone.newlyUnlocked.includes('action:to-do-list:todo-completed'));

const lowWpm = Ach.applyEvent(Ach.emptyState(), 'rc-typing', 'wpm', 25, { now: 4000 });
assert.ok(!lowWpm.newlyUnlocked.includes('action:rc-typing:wpm'));
const highWpm = Ach.applyEvent(lowWpm.nextState, 'rc-typing', 'wpm', 45, { now: 5000 });
assert.ok(highWpm.newlyUnlocked.includes('action:rc-typing:wpm'));

// 6. Hidden achievements
const nightTime = new Date(2026, 11, 24, 2, 15, 0).getTime();
const nightRes = Ach.evaluate({}, Ach.emptyState(), { now: nightTime, appUsedNow: true, openWindowCount: 4, clickStorm: true, konami: true, introInteracted: true });
assert.ok(nightRes.newlyUnlocked.includes('hidden:night-owl'));
assert.ok(nightRes.newlyUnlocked.includes('hidden:multitasker'));
assert.ok(nightRes.newlyUnlocked.includes('hidden:click-storm'));
assert.ok(nightRes.newlyUnlocked.includes('hidden:konami'));
assert.ok(nightRes.newlyUnlocked.includes('hidden:impatient'));
assert.ok(!nightRes.newlyUnlocked.includes('hidden:merry-clickmas'));

const impatientDef = Ach.getById('hidden:impatient');
assert.ok(impatientDef && impatientDef.hidden === true, 'hidden:impatient must be a hidden achievement');
const noIntroRes = Ach.evaluate({}, Ach.emptyState(), { now: nightTime });
assert.ok(!noIntroRes.newlyUnlocked.includes('hidden:impatient'), 'hidden:impatient must not unlock without introInteracted');

// Guest unlock and carry-over preserves timestamp on signed-in profile
const guestTs = 1700000099000;
const guestRes = Ach.evaluate({}, Ach.emptyState(), { now: guestTs, profileId: 'guest', introInteracted: true });
assert.ok(guestRes.newlyUnlocked.includes('hidden:impatient'), 'guest must be able to unlock hidden:impatient');
const carryNext = Ach.normalizeState(Ach.emptyState());
carryNext.unlocked['hidden:impatient'] = guestRes.nextState.unlocked['hidden:impatient'];
Ach.saveState('alice', carryNext, store);
assert.strictEqual(Ach.loadState('alice', store).unlocked['hidden:impatient'], guestTs, 'carried-over timestamp must persist on signed-in profile');

const xmasTime = new Date(2026, 11, 25, 12, 0, 0).getTime();
const xmasRes = Ach.evaluate({}, Ach.emptyState(), { now: xmasTime });
assert.ok(xmasRes.newlyUnlocked.includes('hidden:merry-clickmas'));

// 7. Seeded daily mystery roll is deterministic
const s1 = Ach.getDailySecret('2026-12-24', 'alice');
const s2 = Ach.getDailySecret('2026-12-24', 'alice');
assert.deepStrictEqual(s1, s2);
const secretCtx = {
  now: new Date(2026, 11, 24, 14, 0, 0).getTime(),
  profileId: 'alice',
  dailySecret: { key: 'secret:open-3-apps', label: 'Open 3 different apps today' },
  openedToday: ['calendar', 'paint', 'solitaire']
};
const secretRes = Ach.evaluate({}, Ach.emptyState(), secretCtx);
assert.ok(secretRes.newlyUnlocked.includes('hidden:daily-secret'));

// 8. Ri longest-throw tiered achievements (max mode, px unit)
const throwBeginner = Ach.getById('action:ri:longest-throw:beginner');
const throwInter = Ach.getById('action:ri:longest-throw:intermediate');
const throwAdv = Ach.getById('action:ri:longest-throw:advanced');
assert.ok(throwBeginner && throwInter && throwAdv, 'All 3 Ri longest-throw achievements must exist in catalog');
assert.strictEqual(throwBeginner.app, 'ri');
assert.strictEqual(throwBeginner.unit, 'px');
assert.strictEqual(throwBeginner.target, 500);
assert.strictEqual(throwInter.app, 'ri');
assert.strictEqual(throwInter.unit, 'px');
assert.strictEqual(throwInter.target, 1200);
assert.strictEqual(throwAdv.app, 'ri');
assert.strictEqual(throwAdv.unit, 'px');
assert.strictEqual(throwAdv.target, 2000);

const throwShort = Ach.applyEvent(Ach.emptyState(), 'ri', 'longest-throw', 499, { now: 6000 });
assert.strictEqual(throwShort.accepted, true);
assert.strictEqual(throwShort.newlyUnlocked.length, 0);
assert.strictEqual(Ach.getProgress(throwBeginner, {}, throwShort.nextState).current, 499);

const throw500 = Ach.applyEvent(throwShort.nextState, 'ri', 'longest-throw', 500, { now: 7000 });
assert.deepStrictEqual(throw500.newlyUnlocked, ['action:ri:longest-throw:beginner']);

const throw2000 = Ach.applyEvent(throw500.nextState, 'ri', 'longest-throw', 2000, { now: 8000 });
assert.deepStrictEqual(
  throw2000.newlyUnlocked.sort(),
  ['action:ri:longest-throw:advanced', 'action:ri:longest-throw:intermediate']
);

const throwSmaller = Ach.applyEvent(throw2000.nextState, 'ri', 'longest-throw', 300, { now: 9000 });
assert.strictEqual(throwSmaller.newlyUnlocked.length, 0);
assert.strictEqual(throwSmaller.nextState.eventCounts['ri:longest-throw'], 2000);

console.log('achievements.test.js: all assertions passed (' + Ach.CATALOG.length + ' catalog items)');
