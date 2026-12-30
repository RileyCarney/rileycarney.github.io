'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const CustomNpcs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-custom-npcs.js'));
const Interpreter = require(path.join(REPO_ROOT, 'apps/system/mascot/npc-script/interpreter.js'));
const WorkerMod = require(path.join(REPO_ROOT, 'apps/system/mascot/npc-script/npc-script-worker.js'));
const Runtime = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-npc-runtime.js'));

function makeNpc(id, scriptSource, permissions = [], overrides = {}) {
  const grid = Array.from({ length: 8 }, () => '..oooo..');
  return CustomNpcs.validateNpcDefinition({
    schema: 'carnsi-npc-v2',
    id,
    name: id,
    enabled: true,
    sprite: {
      width: 8,
      height: 8,
      scale: 1,
      palette: { '.': null, o: '#111111' },
      animations: { idle: [grid], wave: [grid, grid] }
    },
    features: { roam: false, hop: false },
    script: {
      language: 'js-es5',
      source: scriptSource,
      permissions,
      enabled: true
    },
    ...overrides
  });
}

function makeMockBridge() {
  const listeners = new Set();
  const calls = [];
  return {
    calls,
    listApps: () => [{ slug: 'calendar', title: 'Calendar' }],
    listOpenApps: () => ['calendar'],
    getCapabilities: (slug) => slug === 'calendar'
      ? [
        { action: 'listEvents', write: false, description: 'Read' },
        { action: 'addEvent', write: true, description: 'Write' }
      ]
      : [],
    openApp: (slug) => calls.push({ op: 'openApp', slug }),
    focusApp: (slug) => calls.push({ op: 'focusApp', slug }),
    sendToApp: (slug, action, args) => {
      calls.push({ op: 'sendToApp', slug, action, args });
      return Promise.resolve({ ok: true, data: { count: 2 } });
    },
    onShellEvent: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    emitShellEvent: (name, payload) => { listeners.forEach((fn) => fn(name, payload)); }
  };
}

test('runtime dispatches spawn, click, app events, and applies actor commands', () => {
  const rtState = CustomNpcs.createRuntimeState();
  const bridge = makeMockBridge();
  const commands = [];
  const host = Runtime.createNpcScriptHost({
    bridge,
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true,
    onCommandApplied: (npcId, item) => commands.push({ npcId, cmd: item.cmd, args: item.args })
  });

  const npc = makeNpc('bot-a', `
    on('spawn', function () { npc.say('Spawned!'); });
    on('click', function () { npc.play('wave', { loop: false, then: 'idle' }); npc.hop(); });
    on('app:opened', function (slug) { if (slug === 'calendar') npc.say('Cal open!'); });
  `);

  host.syncDefs([npc]);
  assert.equal(rtState.actors['bot-a'].bubbleText, 'Spawned!');

  host.dispatchEvent('click', [10, 10], 'bot-a');
  assert.equal(rtState.actors['bot-a'].scriptOverride.anim, 'wave');
  assert.ok(rtState.actors['bot-a'].hopTimer > 0);

  bridge.emitShellEvent('app:opened', { slug: 'calendar' });
  assert.equal(rtState.actors['bot-a'].bubbleText, 'Cal open!');
  assert.ok(commands.length >= 3);
  host.dispose();
});

test('runtime enforces permission gate for apps:control, apps:read, apps:write:<slug>, and npcs:message', async () => {
  const rtState = CustomNpcs.createRuntimeState();
  const bridge = makeMockBridge();
  const errors = [];
  const host = Runtime.createNpcScriptHost({
    bridge,
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true,
    onError: (err) => errors.push(err)
  });

  const unprivileged = makeNpc('limited', `
    on('spawn', function () {
      apps.open('calendar');
      apps.call('calendar', 'addEvent', { title: 'x' });
      npcs.send('other', 'hi', {});
    });
  `, []);
  host.syncDefs([unprivileged]);
  assert.equal(bridge.calls.length, 0);
  assert.ok(errors.some((e) => e.message.includes('apps:control')));
  assert.ok(errors.some((e) => e.message.includes('apps:write:calendar')));
  assert.ok(errors.some((e) => e.message.includes('npcs:message')));

  let callResult = null;
  const privileged = makeNpc('helper', `
    on('spawn', function () {
      apps.open('calendar');
      apps.call('calendar', 'addEvent', { title: 'ok' }).then(function (res) {
        npc.say('done:' + (res && res.data ? res.data.count : 0));
      });
    });
  `, ['apps:control', 'apps:write:calendar']);
  host.syncDefs([privileged]);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(bridge.calls.some((c) => c.op === 'openApp' && c.slug === 'calendar'));
  assert.ok(bridge.calls.some((c) => c.op === 'sendToApp' && c.action === 'addEvent'));
  callResult = rtState.actors.helper.bubbleText;
  assert.equal(callResult, 'done:2');
  host.dispose();
});

test('runtime relays cross-NPC messages and enforces hop limit', () => {
  const rtState = CustomNpcs.createRuntimeState();
  const bridge = makeMockBridge();
  const errors = [];
  const host = Runtime.createNpcScriptHost({
    bridge,
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true,
    onError: (err) => errors.push(err)
  });

  const a = makeNpc('npc-a', `
    on('click', function () { npcs.send('npc-b', 'ping', { n: 1 }); });
    on('npc:message', function (from, topic) {
      if (topic === 'ping') npcs.send(from, 'ping', { n: 2 });
    });
  `, ['npcs:message']);
  const b = makeNpc('npc-b', `
    on('npc:message', function (from, topic) {
      npc.say(from + ':' + topic);
      if (topic === 'ping') npcs.send(from, 'ping', { n: 3 });
    });
  `, ['npcs:message']);

  host.syncDefs([a, b]);
  host.dispatchEvent('click', [0, 0], 'npc-a');
  assert.equal(rtState.actors['npc-b'].bubbleText, 'npc-a:ping');
  assert.ok(errors.some((e) => e.code === 'HOP_LIMIT'));
  host.dispose();
});

test('runtime auto-disables script after 3 strikes and pauses when locked', () => {
  const rtState = CustomNpcs.createRuntimeState();
  const bridge = makeMockBridge();
  const host = Runtime.createNpcScriptHost({
    bridge,
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true
  });

  const bad = makeNpc('bad-bot', `
    on('click', function () { while (true) {} });
  `);
  host.syncDefs([bad]);
  host.dispatchEvent('click', [0, 0], 'bad-bot');
  host.dispatchEvent('click', [0, 0], 'bad-bot');
  assert.equal(host.isSessionDisabled('bad-bot'), false);
  host.dispatchEvent('click', [0, 0], 'bad-bot');
  assert.equal(host.isSessionDisabled('bad-bot'), true);

  // Lock pauses dispatch
  const good = makeNpc('good-bot', `on('click', function () { npc.say('ok'); });`);
  host.syncDefs([good]);
  host.setLocked(true);
  host.dispatchEvent('click', [0, 0], 'good-bot');
  assert.equal(rtState.actors['good-bot']?.bubbleText || '', '');
  host.setLocked(false);
  host.dispatchEvent('click', [0, 0], 'good-bot');
  assert.equal(rtState.actors['good-bot'].bubbleText, 'ok');
  host.dispose();
});

test('runtime tick advances timers by actual elapsed wall time when throttled', () => {
  let fakeNow = 1000;
  const rtState = CustomNpcs.createRuntimeState();
  const bridge = makeMockBridge();
  const host = Runtime.createNpcScriptHost({
    bridge,
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true,
    now: () => fakeNow
  });

  const timerBot = makeNpc('timer-bot', `
    on('spawn', function () { timer.after(500, 'ding'); });
    on('timer', function (name) { if (name === 'ding') npc.say('Ding!'); });
  `);

  host.syncDefs([timerBot]);
  // First tick at t=1000ms establishes baseline (uses initial minGapMs=100ms)
  host.dispatchEvent('tick', [0.016]);
  assert.equal(rtState.actors['timer-bot']?.bubbleText || '', '');

  // Second tick 450ms later advances remaining from 484ms to 34ms (not yet fired)
  fakeNow = 1450;
  host.dispatchEvent('tick', [0.016]);
  assert.equal(rtState.actors['timer-bot']?.bubbleText || '', '');

  // Third tick 100ms later (total 566ms > 500ms) fires the timer despite small rAF dt=0.016s
  fakeNow = 1550;
  host.dispatchEvent('tick', [0.016]);
  assert.equal(rtState.actors['timer-bot'].bubbleText, 'Ding!');
  host.dispose();
});
