'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const CustomNpcs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-custom-npcs.js'));
const RiSprites = require(path.join(REPO_ROOT, 'apps/system/mascot/sprites.js'));
const RiDogs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-dogs.js'));
const RiMemory = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-memory.js'));

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makeSampleNpc(overrides = {}) {
  return {
    schema: 'carnsi-npc-v1',
    id: 'pixel-bot',
    name: 'Pixel Bot',
    role: 'companion',
    description: 'Tiny friendly test bot.',
    enabled: true,
    sprite: {
      width: 8,
      height: 8,
      scale: 1,
      palette: {
        '.': null,
        'o': '#111111',
        'b': '#4f86f7',
        'e': '#ffffff'
      },
      animations: {
        idle: [
          [
            '..oooo..',
            '.obbbbo.',
            '.obeebe.',
            '.obbbbo.',
            '..oooo..',
            '..obbo..',
            '..o..o..',
            '........'
          ]
        ]
      }
    },
    features: {
      roam: true,
      float: false,
      hop: true,
      followRi: false,
      followCursor: false,
      reactToClicks: true,
      chatBubbles: true,
      sleepWhenIdle: true,
      mirrorOnTurn: true,
      showShadow: true,
      stayBehindWindows: true
    },
    dialog: ['Beep boop!', 'Hi!'],
    ...overrides
  };
}

test('validateNpcDefinition validates schema, coerces booleans, and rejects bad definitions', () => {
  const valid = CustomNpcs.validateNpcDefinition(makeSampleNpc({
    features: { roam: 1, float: 0, chatBubbles: true, showShadow: false }
  }));
  assert.equal(valid.schema, 'carnsi-npc-v1');
  assert.equal(valid.id, 'pixel-bot');
  assert.equal(valid.features.roam, true);
  assert.equal(valid.features.float, false);
  assert.equal(valid.features.chatBubbles, true);
  assert.equal(valid.features.showShadow, false);
  assert.equal(valid.features.hop, CustomNpcs.DEFAULT_FEATURES.hop);

  // Bad hex color
  assert.throws(() => CustomNpcs.validateNpcDefinition(makeSampleNpc({
    sprite: { ...makeSampleNpc().sprite, palette: { '.': null, 'o': 'red' } }
  })), /hex color/i);

  // Forbidden palette key
  const badPalette = JSON.parse('{"__proto__":"#111111",".":null}');
  assert.throws(() => CustomNpcs.validateNpcDefinition(makeSampleNpc({
    sprite: { ...makeSampleNpc().sprite, palette: badPalette }
  })), /Forbidden palette key/i);

  // Missing idle animation
  assert.throws(() => CustomNpcs.validateNpcDefinition(makeSampleNpc({
    sprite: { ...makeSampleNpc().sprite, animations: {} }
  })), /idle/i);

  // Wrong row length
  assert.throws(() => CustomNpcs.validateNpcDefinition(makeSampleNpc({
    sprite: { ...makeSampleNpc().sprite, animations: { idle: [['..', '..', '..', '..', '..', '..', '..', '..']] } }
  })), /length/i);
});

test('parseNpcImportJson supports both single NPC and bundle JSON payloads', () => {
  const one = makeSampleNpc();
  const parsedOne = CustomNpcs.parseNpcImportJson(CustomNpcs.serializeNpcJson(one));
  assert.equal(parsedOne.length, 1);
  assert.equal(parsedOne[0].id, 'pixel-bot');

  const two = makeSampleNpc({ id: 'cloud-buddy', name: 'Cloud Buddy' });
  const bundleText = CustomNpcs.serializeNpcBundleJson([one, two]);
  const parsedBundle = CustomNpcs.parseNpcImportJson(bundleText);
  assert.equal(parsedBundle.length, 2);
  assert.deepEqual(parsedBundle.map((n) => n.id), ['pixel-bot', 'cloud-buddy']);
});

test('exportBuiltinNpc produces valid re-importable JSON for Ri, both dogs, and Memory', () => {
  const mods = { sprites: RiSprites, dogs: RiDogs, memory: RiMemory };
  for (const kind of ['ri', 'dog-black', 'dog-golden', 'memory']) {
    const def = CustomNpcs.exportBuiltinNpc(kind, mods);
    const json = CustomNpcs.serializeNpcJson(def);
    const reimported = CustomNpcs.parseNpcImportJson(json);
    assert.equal(reimported.length, 1);
    assert.equal(reimported[0].schema, 'carnsi-npc-v1');
    assert.ok(reimported[0].sprite.animations.idle.length >= 1, `${kind} must export idle frames`);
    for (const key of CustomNpcs.FEATURE_KEYS) {
      assert.equal(typeof reimported[0].features[key], 'boolean', `${kind} feature ${key} must be boolean`);
    }
  }
});

test('custom NPC storage CRUD persists enable flags and true/false feature toggles', () => {
  const storage = makeMemoryStorage();
  CustomNpcs.upsertCustomNpc(makeSampleNpc(), storage);
  assert.equal(CustomNpcs.loadCustomNpcs(storage).length, 1);

  CustomNpcs.setCustomNpcEnabled('pixel-bot', false, storage);
  assert.equal(CustomNpcs.loadCustomNpcs(storage)[0].enabled, false);

  CustomNpcs.setCustomNpcFeature('pixel-bot', 'float', true, storage);
  CustomNpcs.setCustomNpcFeature('pixel-bot', 'showShadow', false, storage);
  const reloaded = CustomNpcs.loadCustomNpcs(storage)[0];
  assert.equal(reloaded.features.float, true);
  assert.equal(reloaded.features.showShadow, false);

  assert.throws(() => CustomNpcs.setCustomNpcFeature('pixel-bot', 'nonexistent', true, storage));

  CustomNpcs.removeCustomNpc('pixel-bot', storage);
  assert.equal(CustomNpcs.loadCustomNpcs(storage).length, 0);
});

test('stepCustomNpc, handleClick, and drawCustomNpc honor boolean feature flags', () => {
  const def = CustomNpcs.validateNpcDefinition(makeSampleNpc({
    features: {
      roam: false,
      float: true,
      hop: false,
      followRi: false,
      followCursor: false,
      reactToClicks: true,
      chatBubbles: true,
      sleepWhenIdle: true,
      mirrorOnTurn: true,
      showShadow: false,
      stayBehindWindows: true
    }
  }));
  const rt = CustomNpcs.createRuntimeState();
  const env = { scale: 2, vw: 800, vh: 600, floorY: 550 };
  CustomNpcs.stepAndDrawAll(makeMockCtx(), rt, [def], env, 0.016);
  const actor = rt.actors[def.id];
  const startX = actor.x;

  // roam: false -> X does not move; sleepWhenIdle: true -> sleeps after >= 6s
  for (let i = 0; i < 200; i++) {
    CustomNpcs.stepCustomNpc(actor, def, env, 0.04);
  }
  assert.equal(actor.x, startX);
  assert.equal(actor.sleeping, true);

  // reactToClicks: true + chatBubbles: true -> wakes up and opens dialog
  const clicked = CustomNpcs.handleClick(rt, [def], actor.x + 2, actor.y + 2, env);
  assert.equal(clicked, def.id);
  assert.equal(actor.sleeping, false);
  assert.equal(actor.bubbleText, 'Beep boop!');

  // showShadow: false -> no ellipse shadow call
  const ctx = makeMockCtx();
  CustomNpcs.drawCustomNpc(ctx, actor, def, env);
  assert.equal(ctx.ellipses, 0, 'showShadow=false must skip ground shadow');
  assert.ok(ctx.texts.includes('Beep boop!'), 'chatBubbles=true must draw dialog bubble');
});

function makeMockCtx() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    ellipses: 0,
    texts: [],
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    ellipse() { this.ellipses += 1; },
    fill() {},
    fillRect() {},
    strokeRect() {},
    measureText(s) { return { width: String(s).length * 7 }; },
    fillText(s) { this.texts.push(String(s)); }
  };
}

test('ri-custom-npcs.js avoids innerHTML and inline style HTML attributes', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'apps/system/mascot/ri-custom-npcs.js'), 'utf8');
  assert.equal(/\.innerHTML\s*=/.test(src), false);
  assert.equal(/\bstyle\s*=\s*["']/.test(src), false);
});

test('importCustomNpc allows duplicate NPC files and auto-increments names and ids', () => {
  const storage = makeMemoryStorage();
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });

  const first = CustomNpcs.importCustomNpc(baseDog, storage);
  const second = CustomNpcs.importCustomNpc(baseDog, storage);
  const third = CustomNpcs.importCustomNpc(baseDog, storage);
  const fourth = CustomNpcs.importCustomNpc(second, storage);

  assert.equal(first.name, 'Black Labradoodle');
  assert.equal(first.id, 'black-labradoodle');
  assert.equal(second.name, 'Black Labradoodle (1)');
  assert.equal(second.id, 'black-labradoodle-1');
  assert.equal(third.name, 'Black Labradoodle (2)');
  assert.equal(third.id, 'black-labradoodle-2');
  assert.equal(fourth.name, 'Black Labradoodle (3)');
  assert.equal(fourth.id, 'black-labradoodle-3');

  const stored = CustomNpcs.loadCustomNpcs(storage);
  assert.equal(stored.length, 4);
  assert.deepEqual(
    stored.map((n) => n.name),
    ['Black Labradoodle', 'Black Labradoodle (1)', 'Black Labradoodle (2)', 'Black Labradoodle (3)']
  );
});

test('importCustomNpcsBatch supports up to 100 NPCs and clamps import quantity', () => {
  assert.equal(CustomNpcs.MAX_NPCS, 100);
  assert.equal(CustomNpcs.clampImportQuantity(0), 1);
  assert.equal(CustomNpcs.clampImportQuantity(-5), 1);
  assert.equal(CustomNpcs.clampImportQuantity('abc'), 1);
  assert.equal(CustomNpcs.clampImportQuantity(5.9), 5);
  assert.equal(CustomNpcs.clampImportQuantity(250), 100);

  const storage = makeMemoryStorage();
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });

  const batch = CustomNpcs.importCustomNpcsBatch([baseDog], 100, storage);
  assert.equal(batch.imported.length, 100);
  assert.equal(batch.skipped, 0);
  assert.equal(batch.total, 100);
  assert.equal(batch.imported[0].name, 'Black Labradoodle');
  assert.equal(batch.imported[1].name, 'Black Labradoodle (1)');
  assert.equal(batch.imported[99].name, 'Black Labradoodle (99)');

  // Further imports fail cleanly once cap of 100 is reached
  assert.throws(() => CustomNpcs.importCustomNpcsBatch([baseDog], 1, storage), /100/);

  // Quantity input sits directly to the left of the Import NPC button in apps/index.html
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  const qtyIdx = html.indexOf('id="settings-npc-import-qty"');
  const btnIdx = html.indexOf('id="settings-npc-import-btn"');
  assert.ok(qtyIdx > 0 && btnIdx > qtyIdx, 'quantity input must appear before Import NPC button');
});

test('buildExportableNpcItems and filterExportableNpcItems support dynamic Export NPC search', () => {
  const customBot = CustomNpcs.validateNpcDefinition(makeSampleNpc({ id: 'space-bot', name: 'Space Bot' }));
  const items = CustomNpcs.buildExportableNpcItems([customBot]);
  assert.ok(items.some((i) => i.value === 'ri'));
  assert.ok(items.some((i) => i.value === 'dog-black'));
  assert.ok(items.some((i) => i.value === 'dog-golden'));
  assert.ok(items.some((i) => i.value === 'memory'));
  assert.ok(items.some((i) => i.value === 'all-custom'));
  assert.ok(items.some((i) => i.value === 'custom:space-bot' && i.label === 'Space Bot'));

  assert.deepEqual(
    CustomNpcs.filterExportableNpcItems(items, 'dog').map((i) => i.value),
    ['dog-black', 'dog-golden']
  );
  assert.deepEqual(
    CustomNpcs.filterExportableNpcItems(items, 'lab').map((i) => i.value),
    ['dog-black']
  );
  assert.deepEqual(
    CustomNpcs.filterExportableNpcItems(items, 'space bot').map((i) => i.value),
    ['custom:space-bot']
  );
  assert.deepEqual(CustomNpcs.filterExportableNpcItems(items, 'zzz'), []);
  assert.equal(CustomNpcs.filterExportableNpcItems(items, '').length, items.length);

  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  assert.ok(html.includes('id="settings-npc-export-search"'), 'must render searchable Export NPC input');
  assert.ok(html.includes('id="settings-npc-export-menu"'), 'must render dynamic Export NPC listbox menu');
  assert.ok(html.includes('role="combobox"'), 'export search input must expose combobox role');
  assert.ok(html.includes('role="listbox"'), 'export menu must expose listbox role');
});

test('v2 schema supports custom animations, animationMeta offsets, script, variables, and import disables scripts', () => {
  const base = makeSampleNpc();
  const v2 = CustomNpcs.validateNpcDefinition({
    ...base,
    schema: 'carnsi-npc-v2',
    sprite: {
      ...base.sprite,
      animations: {
        ...base.sprite.animations,
        wave: [base.sprite.animations.idle[0], base.sprite.animations.idle[0]]
      },
      animationMeta: {
        wave: { fps: 8, loop: false, offsets: [{ dx: 1, dy: -2 }, { dx: 0, dy: 0 }] }
      }
    },
    script: {
      language: 'js-es5',
      source: 'on("click", function () { npc.play("wave"); });',
      permissions: ['apps:read', 'npcs:message', 'apps:write:calendar'],
      enabled: true,
      visual: { graphVersion: 1, mode: 'rules', rules: [] }
    },
    variables: { mood: 'cheerful', count: 3 }
  });

  assert.equal(v2.schema, 'carnsi-npc-v2');
  assert.equal(v2.sprite.animations.wave.length, 2);
  assert.equal(v2.sprite.animationMeta.wave.fps, 8);
  assert.equal(v2.sprite.animationMeta.wave.loop, false);
  assert.deepEqual(v2.sprite.animationMeta.wave.offsets[0], { dx: 1, dy: -2 });
  assert.deepEqual(v2.variables, { mood: 'cheerful', count: 3 });

  // Forbidden keys and bad permissions rejected
  assert.throws(() => CustomNpcs.validateNpcDefinition({ ...base, script: { source: '', permissions: ['root:all'] } }));
  assert.throws(() => CustomNpcs.validateNpcDefinition({ ...base, variables: JSON.parse('{"__proto__":{"polluted":true}}') }));

  // Oversized script rejected
  assert.throws(() => CustomNpcs.validateNpcDefinition({
    ...base,
    script: { source: 'x'.repeat(CustomNpcs.MAX_SCRIPT_BYTES + 10), permissions: [], enabled: false }
  }));

  // Import safety: scripts MUST be disabled on import
  const storage = makeMemoryStorage();
  const imported = CustomNpcs.importCustomNpc(v2, storage);
  assert.equal(imported.script.enabled, false);
  const batch = CustomNpcs.importCustomNpcsBatch([v2], 2, storage);
  assert.equal(batch.scriptsDisabledCount, 2);
  assert.equal(batch.imported[0].script.enabled, false);

  // Override layer moves actor and advances non-looping custom animation
  const rt = CustomNpcs.createRuntimeState();
  const actor = CustomNpcs.ensureActor(rt, v2, { scale: 3, vw: 800, vh: 600, floorY: 550 });
  CustomNpcs.applyScriptCommand(actor, v2, { cmd: 'play', args: { name: 'wave', loop: false, then: 'idle' } }, { scale: 3, vw: 800 });
  assert.equal(actor.scriptOverride.anim, 'wave');
  CustomNpcs.stepCustomNpc(actor, v2, { scale: 3, vw: 800, vh: 600, floorY: 550 }, 0.05);
  assert.equal(actor.scriptOverride.anim, 'wave');
  // Advance past duration (2 frames / 8 fps = 0.25s)
  for (let i = 0; i < 6; i++) {
    CustomNpcs.stepCustomNpc(actor, v2, { scale: 3, vw: 800, vh: 600, floorY: 550 }, 0.05);
  }
  assert.equal(actor.scriptOverride.anim, null);
});

test('custom NPCs align on same floor baseline and always draw behind main NPCs', () => {
  const directorSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/system/mascot/ri-director.js'), 'utf8');

  // floorY passed to custom NPCs must be the bottom baseline (getFloorY() + sh), matching Ri/dogs/Memory
  assert.match(
    directorSrc,
    /function stepAndDrawCustomNpcs[\s\S]*?floorY:\s*getFloorY\(\)\s*\+\s*sh/,
    'custom NPCs must use getFloorY() + sh as their ground baseline'
  );

  // In drawDogs, custom NPCs must draw BEFORE dogsMod.draw and stepAndDrawMemory
  const drawDogsStart = directorSrc.indexOf('function drawDogs(');
  const drawDogsEnd = directorSrc.indexOf('function drawPixelHeart(', drawDogsStart);
  assert.ok(drawDogsStart > 0 && drawDogsEnd > drawDogsStart);
  const drawDogsBody = directorSrc.slice(drawDogsStart, drawDogsEnd);
  const customIdx = drawDogsBody.indexOf('stepAndDrawCustomNpcs(');
  const dogsDrawIdx = drawDogsBody.indexOf('dogsMod.draw(');
  const memDrawIdx = drawDogsBody.indexOf('stepAndDrawMemory(');
  assert.ok(customIdx > 0 && customIdx < dogsDrawIdx, 'custom NPCs must draw before dogs');
  assert.ok(dogsDrawIdx < memDrawIdx, 'dogs must draw before Memory');

  // In stepAndDrawMemory, custom NPCs must NOT draw after memoryMod.draw
  const memStart = directorSrc.indexOf('function stepAndDrawMemory(');
  assert.ok(memStart > 0);
  const memBody = directorSrc.slice(memStart, drawDogsStart);
  assert.equal(memBody.includes('stepAndDrawCustomNpcs('), false, 'custom NPCs must not draw after Memory');
});
