'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const Studio = require(path.join(REPO_ROOT, 'apps/npc-studio/studio-engine.js'));
const CustomNpcs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-custom-npcs.js'));
const Interpreter = require(path.join(REPO_ROOT, 'apps/system/mascot/npc-script/interpreter.js'));
const WorkerMod = require(path.join(REPO_ROOT, 'apps/system/mascot/npc-script/npc-script-worker.js'));
const Runtime = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-npc-runtime.js'));

test('pixel tools: setPixel, mirror, fill, line, rect, flip, shift, resize', () => {
  let f = Studio.createEmptyFrame(8, 8, '.');
  f = Studio.setPixel(f, 0, 0, 'o', true);
  assert.equal(Studio.getPixel(f, 0, 0), 'o');
  assert.equal(Studio.getPixel(f, 7, 0), 'o');

  f = Studio.drawRect(f, 1, 1, 6, 6, 'b', false, false);
  f = Studio.floodFill(f, 3, 3, 'g', false);
  assert.equal(Studio.getPixel(f, 3, 3), 'g');
  assert.equal(Studio.getPixel(f, 0, 7), '.');

  const lined = Studio.drawLine(Studio.createEmptyFrame(8, 8, '.'), 0, 0, 7, 7, 'r', false);
  assert.equal(Studio.getPixel(lined, 4, 4), 'r');

  const flipped = Studio.flipVertical(f);
  assert.equal(flipped[7], f[0]);

  const shifted = Studio.shiftFrame(Studio.setPixel(Studio.createEmptyFrame(8, 8, '.'), 1, 1, 'x', false), 2, 1);
  assert.equal(Studio.getPixel(shifted, 3, 2), 'x');

  const resized = Studio.resizeFrame(f, 12, 10);
  assert.equal(resized.length, 10);
  assert.equal(resized[0].length, 12);
});

test('palette, animations, and undo/redo history work cleanly', () => {
  const tpl = Studio.createDefaultNpcTemplate('Sparky');
  assert.equal(tpl.schema, 'carnsi-npc-v2');
  assert.doesNotThrow(() => CustomNpcs.validateNpcDefinition(tpl));

  const palRes = Studio.addPaletteColor(tpl.sprite.palette, '#ff5500');
  assert.equal(palRes.palette[palRes.key], '#ff5500');

  let updated = Studio.addAnimation(tpl, 'wave');
  updated = Studio.duplicateFrame(updated, 'wave', 0);
  assert.equal(updated.sprite.animations.wave.length, 2);
  updated = Studio.setFrameOffset(updated, 'wave', 1, 2, -3);
  assert.deepEqual(updated.sprite.animationMeta.wave.offsets[1], { dx: 2, dy: -3 });
  updated = Studio.setAnimationMeta(updated, 'wave', { fps: 8, loop: false });
  assert.equal(updated.sprite.animationMeta.wave.fps, 8);
  assert.equal(updated.sprite.animationMeta.wave.loop, false);

  const hist = Studio.createHistory(10);
  hist.reset({ v: 1 });
  hist.push({ v: 2 });
  hist.push({ v: 3 });
  assert.equal(hist.canUndo(), true);
  assert.deepEqual(hist.undo(), { v: 2 });
  assert.deepEqual(hist.redo(), { v: 3 });
});

test('compileGraph is deterministic, derives minimal permissions, lints clean, and runs in runtime', () => {
  const visual = {
    graphVersion: 1,
    mode: 'rules',
    rules: [
      {
        id: 'cal_open',
        enabled: true,
        trigger: 'app:opened',
        triggerParam: 'calendar',
        condition: { type: 'none', params: {} },
        actions: [
          { type: 'say', params: { text: 'Calendar ready!', ms: 2000 } },
          { type: 'npc_send', params: { toId: 'buddy', topic: 'hi', text: 'yo' } }
        ]
      }
    ]
  };
  const c1 = Studio.compileGraph(visual);
  const c2 = Studio.compileGraph(visual);
  assert.equal(c1.source, c2.source);
  assert.deepEqual(c1.permissions, ['apps:read', 'npcs:message']);
  assert.equal(Interpreter.lint(c1.source).ok, true);

  const def = Studio.createDefaultNpcTemplate('CompilerBot', 'compiler-bot');
  def.script = { language: 'js-es5', source: c1.source, permissions: c1.permissions, enabled: true, visual };
  const rtState = CustomNpcs.createRuntimeState();
  const host = Runtime.createNpcScriptHost({
    bridge: { listApps: () => [], listOpenApps: () => [], getCapabilities: () => [] },
    customNpcsMod: CustomNpcs,
    interpreter: Interpreter,
    workerMod: WorkerMod,
    runtimeState: rtState,
    useInlineWorker: true
  });
  host.syncDefs([def]);
  host.dispatchEvent('app:opened', ['calendar']);
  assert.equal(rtState.actors['compiler-bot'].bubbleText, 'Calendar ready!');
  host.dispose();
});

test('static security scan: zero innerHTML, eval, or new Function in npc-studio & npc-script', () => {
  const files = [
    'apps/npc-studio/studio-engine.js',
    'apps/npc-studio/app.js',
    'apps/system/mascot/npc-script/interpreter.js',
    'apps/system/mascot/npc-script/npc-script-worker.js',
    'apps/system/mascot/ri-npc-runtime.js'
  ];
  for (const rel of files) {
    const raw = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    const content = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.equal(/\.innerHTML\b/.test(content), false, `Found innerHTML in ${rel}`);
    assert.equal(/\beval\s*\(/.test(content), false, `Found eval() in ${rel}`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `Found new Function in ${rel}`);
  }
});
