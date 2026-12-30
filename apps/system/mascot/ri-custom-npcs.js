/* ==========================================================================
   apps/system/mascot/ri-custom-npcs.js
   Zero-dependency JSON-defined custom NPC engine & built-in NPC exporter
   for carn.si NPC Settings.
   - Schema: carnsi-npc-v1 (single NPC) / carnsi-npc-bundle-v1 (bundle)
   - Pure pixel-art string grids (CSP-safe, zero innerHTML, zero images)
   - Explicit true/false feature flags controlling live behavior
   UMD: window.RCRiCustomNpcs / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCRiCustomNpcs = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var SCHEMA_SINGLE = 'carnsi-npc-v1';
  var SCHEMA_SINGLE_V2 = 'carnsi-npc-v2';
  var SCHEMA_BUNDLE = 'carnsi-npc-bundle-v1';
  var STORAGE_KEY = 'carnsi_custom_npcs_v1';
  var MAX_NPCS = 100;
  var MAX_FRAMES_PER_ANIM = 12;
  var MAX_CUSTOM_ANIMS = 24;
  var MAX_DIALOG_LINES = 24;
  var MAX_DIALOG_LEN = 140;
  var MAX_SCRIPT_BYTES = 32768;
  var MAX_VARS_BYTES = 4096;

  var FORBIDDEN_KEYS_MAP = Object.create(null);
  ['__proto__', 'constructor', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'].forEach(function (k) {
    FORBIDDEN_KEYS_MAP[k] = true;
  });
  var FORBIDDEN_KEYS = Object.freeze(FORBIDDEN_KEYS_MAP);

  var HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  var NPC_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
  var CUSTOM_ANIM_NAME_RE = /^[a-z][a-z0-9_-]{0,23}$/;
  var BUILTIN_ANIM_NAMES = Object.freeze(['idle', 'walk', 'hop', 'sleep', 'happy', 'float', 'bark']);
  var STATIC_PERMISSIONS = Object.freeze(['apps:read', 'apps:control', 'npcs:read', 'npcs:message']);
  var APPS_WRITE_PERM_RE = /^apps:write:[a-z0-9][a-z0-9_-]{0,47}$/;

  var DEFAULT_FEATURES = Object.freeze({
    roam: true,
    float: false,
    hop: true,
    followRi: true,
    followCursor: false,
    reactToClicks: true,
    chatBubbles: true,
    sleepWhenIdle: false,
    mirrorOnTurn: true,
    showShadow: true,
    stayBehindWindows: true
  });

  var FEATURE_KEYS = Object.freeze(Object.keys(DEFAULT_FEATURES));

  var FEATURE_LABELS = Object.freeze({
    roam: 'Roam desktop',
    float: 'Float / hover in air',
    hop: 'Occasional hops',
    followRi: 'Follow Ri',
    followCursor: 'Follow mouse cursor',
    reactToClicks: 'React when clicked',
    chatBubbles: 'Show dialog bubbles',
    sleepWhenIdle: 'Sleep when idle',
    mirrorOnTurn: 'Flip sprite on turn',
    showShadow: 'Draw ground shadow',
    stayBehindWindows: 'Stay behind app windows'
  });

  function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function sanitizeId(raw) {
    var cleaned = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^[^a-z0-9]+/, '')
      .slice(0, 48);
    if (!NPC_ID_RE.test(cleaned)) {
      throw new Error('NPC id must start with a letter/number and contain only a-z, 0-9, "-", or "_" (max 48 chars).');
    }
    return cleaned;
  }

  function normalizeFrame(frame, width, height, palette, animName, frameIdx) {
    if (!Array.isArray(frame) || frame.length === 0) {
      throw new Error('Animation "' + animName + '" frame ' + frameIdx + ' must be a non-empty array of strings.');
    }
    if (frame.length !== height) {
      throw new Error('Animation "' + animName + '" frame ' + frameIdx + ' has ' + frame.length + ' rows, expected ' + height + '.');
    }
    var rows = [];
    for (var r = 0; r < height; r++) {
      var row = frame[r];
      if (typeof row !== 'string') {
        throw new Error('Animation "' + animName + '" frame ' + frameIdx + ' row ' + r + ' must be a string.');
      }
      if (row.length !== width) {
        throw new Error('Animation "' + animName + '" frame ' + frameIdx + ' row ' + r + ' has length ' + row.length + ', expected ' + width + '.');
      }
      for (var c = 0; c < width; c++) {
        var ch = row.charAt(c);
        if (ch !== '.' && !Object.prototype.hasOwnProperty.call(palette, ch)) {
          throw new Error('Animation "' + animName + '" frame ' + frameIdx + ' uses undefined palette key "' + ch + '".');
        }
      }
      rows.push(row);
    }
    return rows;
  }

  function normalizePalette(rawPalette) {
    if (!isPlainObject(rawPalette)) {
      throw new Error('NPC sprite.palette must be an object.');
    }
    var out = { '.': null };
    var keys = Object.keys(rawPalette);
    if (keys.length === 0 || keys.length > 64) {
      throw new Error('NPC sprite.palette must contain between 1 and 64 entries.');
    }
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (FORBIDDEN_KEYS[key]) {
        throw new Error('Forbidden palette key: ' + key);
      }
      if (key.length !== 1) {
        throw new Error('Palette keys must be single characters (got "' + key + '").');
      }
      var val = rawPalette[key];
      if (val === null || val === undefined || val === '') {
        out[key] = null;
      } else if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
        out[key] = val.trim();
      } else {
        throw new Error('Invalid hex color for palette key "' + key + '": ' + String(val));
      }
    }
    return out;
  }

  function normalizeFeatures(rawFeatures) {
    var src = isPlainObject(rawFeatures) ? rawFeatures : {};
    var out = {};
    for (var i = 0; i < FEATURE_KEYS.length; i++) {
      var k = FEATURE_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(src, k)) {
        out[k] = Boolean(src[k]);
      } else {
        out[k] = DEFAULT_FEATURES[k];
      }
    }
    return out;
  }

  function normalizeDialog(rawDialog) {
    if (!Array.isArray(rawDialog)) return [];
    var out = [];
    for (var i = 0; i < rawDialog.length && out.length < MAX_DIALOG_LINES; i++) {
      var line = String(rawDialog[i] || '').replace(/\s+/g, ' ').trim();
      if (!line) continue;
      out.push(line.slice(0, MAX_DIALOG_LEN));
    }
    return out;
  }

  function assertNoForbiddenKeys(val, pathLabel, depth) {
    if ((depth || 0) > 12) {
      throw new Error('Value nested too deeply at ' + pathLabel + '.');
    }
    if (!val || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) {
        assertNoForbiddenKeys(val[i], pathLabel + '[' + i + ']', (depth || 0) + 1);
      }
      return;
    }
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, key)) {
        throw new Error('Forbidden key "' + key + '" in ' + pathLabel + '.');
      }
      assertNoForbiddenKeys(val[key], pathLabel + '.' + key, (depth || 0) + 1);
    }
  }

  function utf8ByteLength(str) {
    var s = String(str || '');
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(s).length;
    }
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xD800 && code <= 0xDBFF) { bytes += 4; i += 1; }
      else bytes += 3;
    }
    return bytes;
  }

  function validatePermissions(rawPerms) {
    if (rawPerms === undefined || rawPerms === null) return [];
    if (!Array.isArray(rawPerms)) {
      throw new Error('NPC script.permissions must be an array of strings.');
    }
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < rawPerms.length; i++) {
      var perm = String(rawPerms[i] || '').trim();
      if (!perm) continue;
      if (STATIC_PERMISSIONS.indexOf(perm) === -1 && !APPS_WRITE_PERM_RE.test(perm)) {
        throw new Error('Invalid NPC script permission: "' + perm + '".');
      }
      if (!seen[perm]) {
        seen[perm] = true;
        out.push(perm);
      }
    }
    return out;
  }

  function normalizeScript(rawScript) {
    if (rawScript === undefined || rawScript === null) return null;
    if (!isPlainObject(rawScript)) {
      throw new Error('NPC script must be an object.');
    }
    assertNoForbiddenKeys(rawScript, 'script', 0);
    var source = typeof rawScript.source === 'string' ? rawScript.source : '';
    if (utf8ByteLength(source) > MAX_SCRIPT_BYTES) {
      throw new Error('NPC script.source exceeds maximum size of ' + MAX_SCRIPT_BYTES + ' bytes.');
    }
    var lang = String(rawScript.language || 'js-es5').trim();
    if (lang !== 'js-es5') {
      throw new Error('Unsupported NPC script language: "' + lang + '" (expected "js-es5").');
    }
    var permissions = validatePermissions(rawScript.permissions);
    var enabled = Boolean(rawScript.enabled) && Boolean(source.trim());
    var visual = null;
    if (rawScript.visual !== undefined && rawScript.visual !== null) {
      if (!isPlainObject(rawScript.visual)) {
        throw new Error('NPC script.visual must be an object.');
      }
      visual = JSON.parse(JSON.stringify(rawScript.visual));
      assertNoForbiddenKeys(visual, 'script.visual', 0);
    }
    return {
      language: 'js-es5',
      source: source,
      permissions: permissions,
      enabled: enabled,
      visual: visual
    };
  }

  function normalizeVariables(rawVars) {
    if (rawVars === undefined || rawVars === null) return null;
    if (!isPlainObject(rawVars)) {
      throw new Error('NPC variables must be a plain object.');
    }
    assertNoForbiddenKeys(rawVars, 'variables', 0);
    var serialized;
    try {
      serialized = JSON.stringify(rawVars);
    } catch (_e) {
      throw new Error('NPC variables must be JSON-serializable.');
    }
    if (utf8ByteLength(serialized) > MAX_VARS_BYTES) {
      throw new Error('NPC variables exceed maximum size of ' + MAX_VARS_BYTES + ' bytes.');
    }
    return JSON.parse(serialized);
  }

  function hasScript(def) {
    return Boolean(def && def.script && typeof def.script.source === 'string' && def.script.source.trim().length > 0);
  }

  function normalizeAnimOffsets(rawOffsets, frameCount) {
    var out = [];
    for (var i = 0; i < frameCount; i++) {
      var item = Array.isArray(rawOffsets) && isPlainObject(rawOffsets[i]) ? rawOffsets[i] : null;
      var dx = item && isFinite(Number(item.dx)) ? Math.max(-24, Math.min(24, Math.round(Number(item.dx)))) : 0;
      var dy = item && isFinite(Number(item.dy)) ? Math.max(-24, Math.min(24, Math.round(Number(item.dy)))) : 0;
      out.push({ dx: dx, dy: dy });
    }
    return out;
  }

  function normalizeAnimMetaEntry(rawMeta, frameCount, animName) {
    var src = isPlainObject(rawMeta) ? rawMeta : {};
    var defaultFps = animName === 'walk' ? 6 : 3;
    var fps = isFinite(Number(src.fps)) ? Math.max(1, Math.min(24, Math.round(Number(src.fps)))) : defaultFps;
    var loop = src.loop !== undefined ? Boolean(src.loop) : true;
    var offsets = normalizeAnimOffsets(src.offsets, frameCount);
    return { fps: fps, loop: loop, offsets: offsets };
  }

  function validateNpcDefinition(input) {
    if (!isPlainObject(input)) {
      throw new Error('NPC definition must be a JSON object.');
    }
    if (input.schema && input.schema !== SCHEMA_SINGLE && input.schema !== SCHEMA_SINGLE_V2) {
      throw new Error('Unsupported NPC schema: ' + String(input.schema) + ' (expected ' + SCHEMA_SINGLE + ' or ' + SCHEMA_SINGLE_V2 + ').');
    }

    var id = sanitizeId(input.id || input.name);
    var name = String(input.name || id).trim().slice(0, 48);
    if (!name) {
      throw new Error('NPC name is required.');
    }
    var role = String(input.role || 'companion').trim().toLowerCase().slice(0, 32) || 'companion';
    var description = String(input.description || '').trim().slice(0, 240);
    var enabled = input.enabled !== undefined ? Boolean(input.enabled) : true;

    if (!isPlainObject(input.sprite)) {
      throw new Error('NPC sprite object is required.');
    }
    var width = Math.round(Number(input.sprite.width));
    var height = Math.round(Number(input.sprite.height));
    if (!isFinite(width) || width < 8 || width > 48) {
      throw new Error('NPC sprite.width must be an integer between 8 and 48.');
    }
    if (!isFinite(height) || height < 8 || height > 48) {
      throw new Error('NPC sprite.height must be an integer between 8 and 48.');
    }
    var rawScale = input.sprite.scale !== undefined ? Number(input.sprite.scale) : 1;
    var scale = (isFinite(rawScale) && rawScale >= 0.5 && rawScale <= 2.0) ? Math.round(rawScale * 100) / 100 : 1;

    var palette = normalizePalette(input.sprite.palette);
    var rawAnims = isPlainObject(input.sprite.animations) ? input.sprite.animations : null;
    if (!rawAnims && !isPlainObject(input.animations)) {
      throw new Error('NPC sprite.animations must be an object.');
    }
    if (!rawAnims) rawAnims = {};
    var rawTopAnims = isPlainObject(input.animations) ? input.animations : {};
    var rawMetaMap = isPlainObject(input.sprite.animationMeta) ? input.sprite.animationMeta : {};

    var mergedKeys = [];
    var seenAnim = Object.create(null);
    var srcKeyLists = [Object.keys(rawAnims), Object.keys(rawTopAnims)];
    for (var sl = 0; sl < srcKeyLists.length; sl++) {
      for (var sk = 0; sk < srcKeyLists[sl].length; sk++) {
        var kName = srcKeyLists[sl][sk];
        if (FORBIDDEN_KEYS[kName]) {
          throw new Error('Forbidden animation name: "' + kName + '".');
        }
        if (!seenAnim[kName]) {
          seenAnim[kName] = true;
          mergedKeys.push(kName);
        }
      }
    }

    var animations = {};
    var animationMeta = {};
    var hasCustomAnim = false;
    var hasMeta = isPlainObject(input.sprite.animationMeta) && Object.keys(input.sprite.animationMeta).length > 0;
    var totalCustomAnims = 0;

    for (var a = 0; a < mergedKeys.length; a++) {
      var animName = mergedKeys[a];
      var isBuiltin = BUILTIN_ANIM_NAMES.indexOf(animName) !== -1;
      if (!isBuiltin) {
        if (!CUSTOM_ANIM_NAME_RE.test(animName)) {
          throw new Error('Invalid custom animation name: "' + animName + '".');
        }
        totalCustomAnims += 1;
        if (totalCustomAnims > MAX_CUSTOM_ANIMS) {
          throw new Error('Maximum of ' + MAX_CUSTOM_ANIMS + ' custom animations exceeded.');
        }
        hasCustomAnim = true;
      }

      var rawEntry = Object.prototype.hasOwnProperty.call(rawTopAnims, animName)
        ? rawTopAnims[animName]
        : rawAnims[animName];
      var rawFrames = null;
      var entryMeta = rawMetaMap[animName] || null;
      if (Array.isArray(rawEntry)) {
        rawFrames = rawEntry;
      } else if (isPlainObject(rawEntry) && Array.isArray(rawEntry.frames)) {
        rawFrames = rawEntry.frames;
        entryMeta = rawEntry;
        hasMeta = true;
      }
      if (!rawFrames || rawFrames.length === 0) continue;
      var capped = rawFrames.slice(0, MAX_FRAMES_PER_ANIM);
      var frames = [];
      for (var fi = 0; fi < capped.length; fi++) {
        frames.push(normalizeFrame(capped[fi], width, height, palette, animName, fi));
      }
      animations[animName] = frames;
      if (entryMeta) {
        animationMeta[animName] = normalizeAnimMetaEntry(entryMeta, frames.length, animName);
        hasMeta = true;
      }
    }

    if (!Array.isArray(animations.idle) || animations.idle.length === 0) {
      throw new Error('NPC sprite.animations.idle must contain at least 1 frame.');
    }

    var script = normalizeScript(input.script);
    var variables = normalizeVariables(input.variables);
    var isV2 = input.schema === SCHEMA_SINGLE_V2 || hasCustomAnim || hasMeta || script !== null || variables !== null;

    var out = {
      schema: isV2 ? SCHEMA_SINGLE_V2 : SCHEMA_SINGLE,
      id: id,
      name: name,
      role: role,
      description: description,
      enabled: enabled,
      sprite: {
        width: width,
        height: height,
        scale: scale,
        palette: palette,
        animations: animations
      },
      features: normalizeFeatures(input.features),
      dialog: normalizeDialog(input.dialog)
    };
    if (isV2 && Object.keys(animationMeta).length > 0) {
      out.sprite.animationMeta = animationMeta;
    }
    if (script !== null) {
      out.script = script;
    }
    if (variables !== null) {
      out.variables = variables;
    }
    return out;
  }

  function parseNpcImportJson(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      throw new Error('NPC JSON file is empty.');
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonText.replace(/^\uFEFF/, ''));
    } catch (_err) {
      throw new Error('Invalid JSON syntax in NPC file.');
    }
    if (!isPlainObject(parsed)) {
      throw new Error('NPC JSON root must be an object.');
    }
    if (parsed.schema === SCHEMA_BUNDLE || Array.isArray(parsed.npcs)) {
      if (!Array.isArray(parsed.npcs) || parsed.npcs.length === 0) {
        throw new Error('NPC bundle must include a non-empty "npcs" array.');
      }
      var list = [];
      for (var i = 0; i < parsed.npcs.length && list.length < MAX_NPCS; i++) {
        list.push(validateNpcDefinition(parsed.npcs[i]));
      }
      return list;
    }
    return [validateNpcDefinition(parsed)];
  }

  function serializeNpcJson(def) {
    return JSON.stringify(validateNpcDefinition(def), null, 2);
  }

  function serializeNpcBundleJson(defs) {
    var list = Array.isArray(defs) ? defs : [];
    var validated = list.slice(0, MAX_NPCS).map(validateNpcDefinition);
    return JSON.stringify({
      schema: SCHEMA_BUNDLE,
      exportedAt: new Date().toISOString(),
      count: validated.length,
      npcs: validated
    }, null, 2);
  }

  /* ----------------------- Built-in NPC Exporters ------------------------ */

  function cloneAnimFrames(frames, maxFrames) {
    if (!Array.isArray(frames) || frames.length === 0) return null;
    var limit = Math.min(frames.length, maxFrames || MAX_FRAMES_PER_ANIM);
    var out = [];
    for (var i = 0; i < limit; i++) {
      if (Array.isArray(frames[i])) out.push(frames[i].slice());
    }
    return out.length ? out : null;
  }

  function buildExportableNpcItems(customNpcs) {
    var items = [
      { value: 'ri', label: 'Ri (Mascot)', keywords: 'ri mascot hexagon tuxedo builtin' },
      { value: 'dog-black', label: 'Black Labradoodle', keywords: 'dog black labradoodle pet builtin' },
      { value: 'dog-golden', label: 'Golden Doodle', keywords: 'dog golden doodle pet builtin' },
      { value: 'memory', label: 'Memory', keywords: 'memory companion float builtin' },
      { value: 'all-custom', label: 'All Custom NPCs', keywords: 'all custom bundle export' }
    ];
    var list = Array.isArray(customNpcs) ? customNpcs : [];
    for (var i = 0; i < list.length; i++) {
      var npc = list[i];
      if (!npc || !npc.id) continue;
      items.push({
        value: 'custom:' + npc.id,
        label: npc.name || npc.id,
        keywords: [npc.id, npc.role || '', 'custom', npc.description || ''].join(' ').toLowerCase()
      });
    }
    return items;
  }

  function filterExportableNpcItems(items, query) {
    var list = Array.isArray(items) ? items : [];
    var tokens = String(query || '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return list.slice();
    return list.filter(function (item) {
      if (!item) return false;
      var hay = (
        String(item.label || '') + ' ' +
        String(item.value || '') + ' ' +
        String(item.keywords || '')
      ).toLowerCase();
      for (var i = 0; i < tokens.length; i++) {
        if (hay.indexOf(tokens[i]) === -1) return false;
      }
      return true;
    });
  }

  function exportBuiltinNpc(kind, mods) {
    var m = mods || {};
    var spritesMod = m.sprites || (root && root.RCRiSprites);
    var dogsMod = m.dogs || (root && root.RCRiDogs);
    var memoryMod = m.memory || (root && root.RCRiMemory);
    var k = String(kind || '').trim().toLowerCase();

    if (k === 'ri') {
      if (!spritesMod || !spritesMod.PALETTE || !spritesMod.ANIMATIONS) {
        throw new Error('Ri mascot sprites module is not loaded.');
      }
      var riAnims = {};
      var riIdle = cloneAnimFrames(spritesMod.ANIMATIONS.idle, 2);
      var riWalk = cloneAnimFrames(spritesMod.ANIMATIONS.walk, 2);
      var riHappy = cloneAnimFrames(spritesMod.ANIMATIONS.wave || spritesMod.ANIMATIONS.victory, 3);
      var riHop = cloneAnimFrames(spritesMod.ANIMATIONS.windowJump, 1);
      if (riIdle) riAnims.idle = riIdle;
      if (riWalk) riAnims.walk = riWalk;
      if (riHappy) riAnims.happy = riHappy;
      if (riHop) riAnims.hop = riHop;
      return validateNpcDefinition({
        schema: SCHEMA_SINGLE,
        id: 'ri-mascot',
        name: 'Ri',
        role: 'mascot',
        description: 'Purple hexagon mascot in a tuxedo with a red bowtie.',
        enabled: true,
        sprite: {
          width: spritesMod.WIDTH || 24,
          height: spritesMod.HEIGHT || 32,
          scale: 1,
          palette: Object.assign({}, spritesMod.PALETTE),
          animations: riAnims
        },
        features: {
          roam: true,
          float: false,
          hop: true,
          followRi: false,
          followCursor: false,
          reactToClicks: true,
          chatBubbles: true,
          sleepWhenIdle: false,
          mirrorOnTurn: true,
          showShadow: true,
          stayBehindWindows: true
        },
        dialog: [
          'Hello from carn.si!',
          'Try customizing my features in NPC Settings.',
          'Nice day for a quick climb.'
        ]
      });
    }

    if (k === 'dog-black' || k === 'dog-golden') {
      if (!dogsMod || !dogsMod.PALETTES || !dogsMod.SPRITES) {
        throw new Error('Dogs sprite module is not loaded.');
      }
      var dogKey = k === 'dog-golden' ? 'golden' : 'black';
      var dogFrames = dogsMod.SPRITES[dogKey];
      var dogPal = dogsMod.PALETTES[dogKey];
      if (!dogFrames || !dogPal) {
        throw new Error('Dog sprite data unavailable for: ' + dogKey);
      }
      var dAnims = {};
      var dIdle = cloneAnimFrames(dogFrames.idle, 2);
      var dWalk = cloneAnimFrames(dogFrames.walk, 2);
      var dHop = cloneAnimFrames(dogFrames.hop, 2);
      var dBark = cloneAnimFrames(dogFrames.bark, 2);
      if (dIdle) dAnims.idle = dIdle;
      if (dWalk) dAnims.walk = dWalk;
      if (dHop) dAnims.hop = dHop;
      if (dBark) dAnims.bark = dBark;
      return validateNpcDefinition({
        schema: SCHEMA_SINGLE,
        id: dogKey === 'golden' ? 'golden-doodle' : 'black-labradoodle',
        name: dogKey === 'golden' ? 'Golden Doodle' : 'Black Labradoodle',
        role: 'pet',
        description: dogKey === 'golden'
          ? 'Chunky mini golden doodle companion.'
          : 'Sleek mini black labradoodle companion.',
        enabled: true,
        sprite: {
          width: dogsMod.WIDTH || 18,
          height: dogsMod.HEIGHT || 14,
          scale: dogsMod.SIZE_MULT || 1,
          palette: Object.assign({}, dogPal),
          animations: dAnims
        },
        features: {
          roam: true,
          float: false,
          hop: true,
          followRi: true,
          followCursor: false,
          reactToClicks: false,
          chatBubbles: false,
          sleepWhenIdle: false,
          mirrorOnTurn: true,
          showShadow: true,
          stayBehindWindows: true
        },
        dialog: ['Woof!', '*wag wag*']
      });
    }

    if (k === 'memory') {
      if (!memoryMod || !memoryMod.PALETTE || !memoryMod.ANIMATIONS) {
        throw new Error('Memory NPC module is not loaded.');
      }
      var mAnims = {};
      var mIdle = cloneAnimFrames(memoryMod.ANIMATIONS.idle, 2);
      var mFloat = cloneAnimFrames(memoryMod.ANIMATIONS.idle || memoryMod.ANIMATIONS.float, 2);
      var mHappy = cloneAnimFrames(memoryMod.ANIMATIONS.happy || memoryMod.ANIMATIONS.wave || memoryMod.ANIMATIONS.idle, 2);
      if (mIdle) mAnims.idle = mIdle;
      if (mFloat) mAnims.float = mFloat;
      if (mHappy) mAnims.happy = mHappy;
      return validateNpcDefinition({
        schema: SCHEMA_SINGLE,
        id: 'memory-npc',
        name: 'Memory',
        role: 'companion',
        description: 'Hovering crimson & gold companion NPC.',
        enabled: true,
        sprite: {
          width: memoryMod.WIDTH || 24,
          height: memoryMod.HEIGHT || 32,
          scale: 1,
          palette: Object.assign({}, memoryMod.PALETTE),
          animations: mAnims
        },
        features: {
          roam: true,
          float: true,
          hop: false,
          followRi: true,
          followCursor: false,
          reactToClicks: true,
          chatBubbles: true,
          sleepWhenIdle: false,
          mirrorOnTurn: true,
          showShadow: false,
          stayBehindWindows: true
        },
        dialog: [
          'Watching over your desktop.',
          'Everything looks calm and organized.'
        ]
      });
    }

    throw new Error('Unknown built-in NPC kind: ' + kind);
  }

  /* ---------------------------- Persistence ----------------------------- */

  function getStorage(storageOverride) {
    if (storageOverride) return storageOverride;
    try {
      return (root && root.localStorage) || null;
    } catch (_err) {
      return null;
    }
  }

  function emitChanged() {
    try {
      if (root && typeof root.dispatchEvent === 'function' && typeof root.CustomEvent === 'function') {
        root.dispatchEvent(new root.CustomEvent('carnsi:custom-npcs-changed'));
      }
    } catch (_err) {
      // ignore in headless tests
    }
  }

  function loadCustomNpcs(storageOverride) {
    var st = getStorage(storageOverride);
    if (!st) return [];
    try {
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var out = [];
      for (var i = 0; i < parsed.length && out.length < MAX_NPCS; i++) {
        try {
          out.push(validateNpcDefinition(parsed[i]));
        } catch (_err) {
          // Skip corrupted entry
        }
      }
      return out;
    } catch (_err) {
      return [];
    }
  }

  function saveCustomNpcs(list, storageOverride) {
    var st = getStorage(storageOverride);
    var safeList = (Array.isArray(list) ? list : []).slice(0, MAX_NPCS).map(validateNpcDefinition);
    if (st) {
      st.setItem(STORAGE_KEY, JSON.stringify(safeList));
    }
    emitChanged();
    return safeList;
  }

  function resolveUniqueNpcIdentity(def, existingList) {
    var validated = validateNpcDefinition(def);
    var list = Array.isArray(existingList) ? existingList : [];
    var usedIds = Object.create(null);
    var usedNames = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      if (item.id) usedIds[String(item.id).toLowerCase()] = true;
      if (item.name) usedNames[String(item.name).trim().toLowerCase()] = true;
    }

    if (!usedIds[validated.id.toLowerCase()] && !usedNames[validated.name.trim().toLowerCase()]) {
      return validated;
    }

    var baseName = validated.name.replace(/\s+\(\d+\)$/, '').trim() || validated.id;
    var baseId = validated.id.replace(/-\d+$/, '') || 'npc';

    for (var n = 1; n < 10000; n++) {
      var nameSuffix = ' (' + n + ')';
      var idSuffix = '-' + n;
      var candName = baseName.slice(0, Math.max(1, 48 - nameSuffix.length)).trim() + nameSuffix;
      var candId = baseId.slice(0, Math.max(1, 48 - idSuffix.length)).replace(/-+$/, '') + idSuffix;
      if (!usedIds[candId.toLowerCase()] && !usedNames[candName.toLowerCase()]) {
        return validateNpcDefinition(Object.assign({}, validated, {
          id: candId,
          name: candName
        }));
      }
    }
    throw new Error('Could not generate a unique name for NPC: ' + validated.name);
  }

  function clampImportQuantity(raw) {
    var n = Math.floor(Number(raw));
    if (!isFinite(n) || n < 1) return 1;
    if (n > MAX_NPCS) return MAX_NPCS;
    return n;
  }

  function importCustomNpcsBatch(defs, quantity, storageOverride) {
    var sourceList = Array.isArray(defs) ? defs : [defs];
    var qty = clampImportQuantity(quantity);
    var list = loadCustomNpcs(storageOverride);
    var imported = [];
    var skipped = 0;
    var scriptsDisabledCount = 0;

    for (var q = 0; q < qty; q++) {
      for (var i = 0; i < sourceList.length; i++) {
        var def = sourceList[i];
        if (!def) continue;
        if (list.length >= MAX_NPCS) {
          skipped += 1;
          continue;
        }
        var uniqueDef = resolveUniqueNpcIdentity(def, list);
        if (hasScript(uniqueDef)) {
          uniqueDef.script.enabled = false;
          scriptsDisabledCount += 1;
        }
        list.push(uniqueDef);
        imported.push(uniqueDef);
      }
    }

    if (imported.length === 0) {
      throw new Error('Maximum of ' + MAX_NPCS + ' custom NPCs reached.');
    }
    saveCustomNpcs(list, storageOverride);
    return {
      imported: imported,
      skipped: skipped,
      scriptsDisabledCount: scriptsDisabledCount,
      total: list.length
    };
  }

  function importCustomNpc(def, storageOverride) {
    var list = loadCustomNpcs(storageOverride);
    if (list.length >= MAX_NPCS) {
      throw new Error('Maximum of ' + MAX_NPCS + ' custom NPCs reached.');
    }
    var uniqueDef = resolveUniqueNpcIdentity(def, list);
    if (hasScript(uniqueDef)) {
      uniqueDef.script.enabled = false;
    }
    list.push(uniqueDef);
    saveCustomNpcs(list, storageOverride);
    return uniqueDef;
  }

  function upsertCustomNpc(def, storageOverride) {
    var validated = validateNpcDefinition(def);
    var list = loadCustomNpcs(storageOverride);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === validated.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      list[idx] = validated;
    } else if (list.length < MAX_NPCS) {
      list.push(validated);
    } else {
      throw new Error('Maximum of ' + MAX_NPCS + ' custom NPCs reached.');
    }
    saveCustomNpcs(list, storageOverride);
    return validated;
  }

  function removeCustomNpc(id, storageOverride) {
    var target = String(id || '').trim().toLowerCase();
    var list = loadCustomNpcs(storageOverride).filter(function (n) { return n.id !== target; });
    saveCustomNpcs(list, storageOverride);
    return list;
  }

  function setCustomNpcEnabled(id, enabled, storageOverride) {
    var target = String(id || '').trim().toLowerCase();
    var list = loadCustomNpcs(storageOverride);
    var updated = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === target) {
        list[i].enabled = Boolean(enabled);
        updated = list[i];
        break;
      }
    }
    if (updated) saveCustomNpcs(list, storageOverride);
    return updated;
  }

  function setCustomNpcFeature(id, featureKey, value, storageOverride) {
    if (FEATURE_KEYS.indexOf(featureKey) === -1) {
      throw new Error('Unknown NPC feature flag: ' + String(featureKey));
    }
    var target = String(id || '').trim().toLowerCase();
    var list = loadCustomNpcs(storageOverride);
    var updated = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === target) {
        list[i].features[featureKey] = Boolean(value);
        updated = list[i];
        break;
      }
    }
    if (updated) saveCustomNpcs(list, storageOverride);
    return updated;
  }

  function setCustomNpcScriptEnabled(id, enabled, storageOverride) {
    var target = String(id || '').trim().toLowerCase();
    var list = loadCustomNpcs(storageOverride);
    var updated = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === target) {
        if (!hasScript(list[i])) return list[i];
        list[i].script.enabled = Boolean(enabled);
        updated = list[i];
        break;
      }
    }
    if (updated) saveCustomNpcs(list, storageOverride);
    return updated;
  }

  function updateCustomNpcVariables(id, vars, storageOverride) {
    var normalized = normalizeVariables(vars);
    var target = String(id || '').trim().toLowerCase();
    var list = loadCustomNpcs(storageOverride);
    var updated = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === target) {
        list[i].variables = normalized || {};
        list[i].schema = SCHEMA_SINGLE_V2;
        updated = list[i];
        break;
      }
    }
    if (updated) saveCustomNpcs(list, storageOverride);
    return updated;
  }

  /* ----------------------- Runtime & Rendering -------------------------- */

  function createRuntimeState() {
    return {
      actors: Object.create(null)
    };
  }

  function ensureActor(runtimeState, def, env) {
    var actors = runtimeState.actors;
    var existing = actors[def.id];
    var scale = Math.max(1, (env.scale || 3) * (def.sprite.scale || 1));
    var w = def.sprite.width * scale;
    var h = def.sprite.height * scale;
    var floorY = typeof env.floorY === 'number' ? env.floorY : (env.vh || 600) - 48;
    var vw = env.vw || 1024;
    if (!existing) {
      var hash = 0;
      for (var i = 0; i < def.id.length; i++) hash = (hash * 31 + def.id.charCodeAt(i)) | 0;
      var frac = 0.2 + (Math.abs(hash) % 60) / 100;
      existing = {
        id: def.id,
        x: Math.max(8, Math.min(vw - w - 8, Math.round(vw * frac))),
        y: floorY - h + (def.features.float ? -24 : 0),
        vx: 0,
        dir: (hash % 2 === 0) ? 1 : -1,
        facingLeft: (hash % 2 !== 0),
        phase: Math.abs(hash) % 10,
        idleTimer: 0,
        decisionTimer: 1.5,
        moving: false,
        hopTimer: 0,
        hopOffset: 0,
        happyTimer: 0,
        sleeping: false,
        bubbleText: '',
        bubbleTimer: 0,
        dialogIdx: 0,
        scriptOverride: null,
        lastCustomAnim: null,
        featureOverrides: null
      };
      actors[def.id] = existing;
    }
    return existing;
  }

  function getEffectiveFeatures(actor, def) {
    var base = def.features || DEFAULT_FEATURES;
    if (!actor || !actor.featureOverrides) return base;
    return Object.assign({}, base, actor.featureOverrides);
  }

  function applyScriptCommand(actor, def, cmd, env) {
    if (!actor || !def || !cmd || typeof cmd !== 'object') return false;
    var action = cmd.cmd;
    var args = cmd.args && typeof cmd.args === 'object' ? cmd.args : {};
    if (!actor.scriptOverride) {
      actor.scriptOverride = {
        anim: null,
        loop: true,
        thenAnim: null,
        animTime: 0,
        moveTargetX: null,
        moveSpeed: null,
        scaleOverride: null,
        faceDir: null
      };
    }
    var ov = actor.scriptOverride;
    var anims = (def.sprite && def.sprite.animations) || {};
    var metaMap = (def.sprite && def.sprite.animationMeta) || {};
    var s = Math.max(1, (env && env.scale ? env.scale : 3) * (ov.scaleOverride || def.sprite.scale || 1));
    var w = def.sprite.width * s;
    var vw = Math.max(w + 16, (env && env.vw) || 1024);

    if (action === 'play') {
      var aName = String(args.name || '').trim();
      if (!aName || !Array.isArray(anims[aName]) || anims[aName].length === 0) return false;
      var aMeta = metaMap[aName];
      ov.anim = aName;
      ov.animTime = 0;
      ov.loop = args.loop !== undefined ? Boolean(args.loop) : (aMeta ? Boolean(aMeta.loop) : true);
      ov.thenAnim = (typeof args.then === 'string' && args.then.trim()) ? args.then.trim() : null;
      actor.lastCustomAnim = aName;
      return true;
    }
    if (action === 'stop') {
      ov.anim = null;
      ov.thenAnim = null;
      ov.moveTargetX = null;
      ov.animTime = 0;
      return true;
    }
    if (action === 'moveTo') {
      var rawX = Number(args.x);
      if (!isFinite(rawX)) return false;
      ov.moveTargetX = Math.max(8, Math.min(vw - w - 8, rawX));
      var spd = Number(args.speed);
      ov.moveSpeed = (isFinite(spd) && spd > 0) ? Math.min(300, spd) : null;
      actor.sleeping = false;
      if (env && env.reduced) {
        actor.dir = ov.moveTargetX >= actor.x ? 1 : -1;
        actor.x = ov.moveTargetX;
        ov.moveTargetX = null;
        actor.moving = false;
      }
      return true;
    }
    if (action === 'face') {
      var target = String(args.target || '').trim().toLowerCase();
      if (target === 'left') { ov.faceDir = -1; actor.dir = -1; actor.facingLeft = true; }
      else if (target === 'right') { ov.faceDir = 1; actor.dir = 1; actor.facingLeft = false; }
      else if (target === 'ri' && env && typeof env.riX === 'number') {
        var d = (env.riX + (env.riWidth || 72) / 2) >= (actor.x + w / 2) ? 1 : -1;
        ov.faceDir = d; actor.dir = d; actor.facingLeft = d < 0;
      } else if (typeof args.x === 'number' && isFinite(args.x)) {
        var dx = args.x >= (actor.x + w / 2) ? 1 : -1;
        ov.faceDir = dx; actor.dir = dx; actor.facingLeft = dx < 0;
      } else {
        ov.faceDir = null;
      }
      return true;
    }
    if (action === 'hop') {
      actor.sleeping = false;
      actor.hopTimer = 0.42;
      return true;
    }
    if (action === 'sleep') {
      actor.sleeping = true;
      actor.moving = false;
      ov.moveTargetX = null;
      return true;
    }
    if (action === 'wake') {
      actor.sleeping = false;
      actor.idleTimer = 0;
      return true;
    }
    if (action === 'setScale') {
      var sc = Number(args.scale);
      if (!isFinite(sc)) return false;
      ov.scaleOverride = Math.max(0.5, Math.min(2.0, Math.round(sc * 100) / 100));
      return true;
    }
    if (action === 'say') {
      var text = String(args.text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_DIALOG_LEN);
      if (!text) return false;
      var ms = Number(args.ms);
      var dur = isFinite(ms) ? Math.max(500, Math.min(15000, ms)) / 1000 : 3.2;
      actor.bubbleText = text;
      actor.bubbleTimer = dur;
      return true;
    }
    if (action === 'setFeature') {
      var fk = String(args.key || '');
      if (FEATURE_KEYS.indexOf(fk) === -1) return false;
      if (!actor.featureOverrides) actor.featureOverrides = {};
      actor.featureOverrides[fk] = Boolean(args.value);
      return true;
    }
    return false;
  }

  function stepCustomNpc(actor, def, env, dt) {
    if (!actor || !def) return;
    var stepDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
    var feats = getEffectiveFeatures(actor, def);
    var ov = actor.scriptOverride;
    var scale = Math.max(1, (env.scale || 3) * ((ov && ov.scaleOverride) || def.sprite.scale || 1));
    var w = def.sprite.width * scale;
    var h = def.sprite.height * scale;
    var vw = Math.max(w + 16, env.vw || 1024);
    var floorY = typeof env.floorY === 'number' ? env.floorY : (env.vh || 600) - 48;
    var baseY = floorY - h;

    actor.phase += stepDt;
    if (actor.happyTimer > 0) actor.happyTimer = Math.max(0, actor.happyTimer - stepDt);
    if (actor.bubbleTimer > 0) {
      actor.bubbleTimer = Math.max(0, actor.bubbleTimer - stepDt);
      if (actor.bubbleTimer <= 0) actor.bubbleText = '';
    }

    if (ov && ov.anim) {
      var anims = (def.sprite && def.sprite.animations) || {};
      var seq = anims[ov.anim];
      if (!Array.isArray(seq) || seq.length === 0) {
        ov.anim = null;
      } else {
        ov.animTime += stepDt;
        var aMeta = def.sprite.animationMeta && def.sprite.animationMeta[ov.anim];
        var fps = (aMeta && aMeta.fps) ? aMeta.fps : (ov.anim === 'walk' ? 6 : 3);
        var duration = seq.length / fps;
        if (!ov.loop && ov.animTime >= duration) {
          var next = ov.thenAnim;
          ov.animTime = 0;
          ov.thenAnim = null;
          if (next && next !== 'idle' && Array.isArray(anims[next]) && anims[next].length > 0) {
            var nextMeta = def.sprite.animationMeta && def.sprite.animationMeta[next];
            ov.anim = next;
            ov.loop = nextMeta ? Boolean(nextMeta.loop) : true;
          } else {
            ov.anim = null;
          }
        }
      }
    }

    var speed = 42 * (scale / 3);
    if (ov && typeof ov.moveTargetX === 'number' && isFinite(ov.moveTargetX)) {
      var targetClamped = Math.max(8, Math.min(vw - w - 8, ov.moveTargetX));
      var mdx = targetClamped - actor.x;
      var moveSpd = (typeof ov.moveSpeed === 'number' && ov.moveSpeed > 0) ? ov.moveSpeed : speed;
      if (Math.abs(mdx) > 3) {
        actor.dir = mdx >= 0 ? 1 : -1;
        actor.x += Math.sign(mdx) * Math.min(Math.abs(mdx), moveSpd * stepDt);
        actor.moving = true;
        actor.idleTimer = 0;
        actor.sleeping = false;
      } else {
        actor.x = targetClamped;
        ov.moveTargetX = null;
        actor.moving = false;
      }
    } else {
      var targetX = null;
      if (feats.followCursor && typeof env.cursorX === 'number' && isFinite(env.cursorX)) {
        targetX = env.cursorX - w / 2;
      } else if (feats.followRi && typeof env.riX === 'number' && isFinite(env.riX)) {
        var riCenter = env.riX + ((env.riWidth || 72) / 2);
        if (Math.abs((actor.x + w / 2) - riCenter) > Math.max(96, w * 2.2)) {
          targetX = riCenter - w / 2;
        }
      }

      if (feats.roam) {
        if (targetX !== null) {
          var dx = targetX - actor.x;
          if (Math.abs(dx) > 10) {
            actor.dir = dx >= 0 ? 1 : -1;
            actor.x += Math.sign(dx) * Math.min(Math.abs(dx), speed * stepDt);
            actor.moving = true;
            actor.idleTimer = 0;
            actor.sleeping = false;
          } else {
            actor.moving = false;
            actor.idleTimer += stepDt;
          }
        } else {
          actor.decisionTimer -= stepDt;
          if (actor.decisionTimer <= 0) {
            actor.decisionTimer = 2.0 + Math.random() * 2.5;
            var r = Math.random();
            if (r < 0.35) {
              actor.moving = false;
            } else {
              actor.moving = true;
              actor.dir = r < 0.68 ? 1 : -1;
              actor.sleeping = false;
            }
          }
          if (actor.moving) {
            actor.x += actor.dir * speed * stepDt;
            actor.idleTimer = 0;
            if (actor.x <= 8) {
              actor.x = 8;
              actor.dir = 1;
            } else if (actor.x >= vw - w - 8) {
              actor.x = vw - w - 8;
              actor.dir = -1;
            }
          } else {
            actor.idleTimer += stepDt;
          }
        }
      } else {
        actor.moving = false;
        actor.idleTimer += stepDt;
      }
    }

    actor.x = Math.max(8, Math.min(vw - w - 8, actor.x));
    if (ov && (ov.faceDir === 1 || ov.faceDir === -1) && !actor.moving) {
      actor.dir = ov.faceDir;
    }
    actor.facingLeft = feats.mirrorOnTurn ? (actor.dir < 0) : false;

    if (feats.sleepWhenIdle && !actor.moving && actor.idleTimer >= 6 && actor.happyTimer <= 0 && !(ov && ov.anim)) {
      actor.sleeping = true;
    } else if (actor.moving || !feats.sleepWhenIdle) {
      actor.sleeping = false;
    }

    if (feats.hop && !actor.sleeping) {
      if (actor.hopTimer > 0) {
        actor.hopTimer = Math.max(0, actor.hopTimer - stepDt);
        var hp = 1 - (actor.hopTimer / 0.42);
        actor.hopOffset = -Math.sin(hp * Math.PI) * 14 * (scale / 3);
      } else if (Math.random() < stepDt * 0.14) {
        actor.hopTimer = 0.42;
      } else {
        actor.hopOffset = 0;
      }
    } else if (actor.hopTimer > 0) {
      actor.hopTimer = Math.max(0, actor.hopTimer - stepDt);
      var hp2 = 1 - (actor.hopTimer / 0.42);
      actor.hopOffset = -Math.sin(hp2 * Math.PI) * 14 * (scale / 3);
    } else {
      actor.hopTimer = 0;
      actor.hopOffset = 0;
    }

    if (feats.float) {
      var hoverWave = Math.sin(actor.phase * 2.8) * 6 * (scale / 3);
      actor.y = baseY - 22 * (scale / 3) + hoverWave + actor.hopOffset;
    } else {
      actor.y = baseY + actor.hopOffset;
    }
  }

  function pickFrameWithOffset(actor, def) {
    var anims = def.sprite.animations;
    var metaMap = def.sprite.animationMeta || {};
    var ov = actor.scriptOverride;
    var animName = 'idle';
    var seq = anims.idle;
    var t = actor.phase;

    if (ov && ov.anim && Array.isArray(anims[ov.anim]) && anims[ov.anim].length) {
      animName = ov.anim;
      seq = anims[ov.anim];
      t = ov.animTime || 0;
    } else if (actor.happyTimer > 0 && anims.happy && anims.happy.length) {
      animName = 'happy';
      seq = anims.happy;
    } else if (actor.sleeping && anims.sleep && anims.sleep.length) {
      animName = 'sleep';
      seq = anims.sleep;
    } else if (actor.hopTimer > 0 && anims.hop && anims.hop.length) {
      animName = 'hop';
      seq = anims.hop;
    } else if (getEffectiveFeatures(actor, def).float && anims.float && anims.float.length) {
      animName = 'float';
      seq = anims.float;
    } else if (actor.moving && anims.walk && anims.walk.length) {
      animName = 'walk';
      seq = anims.walk;
    }

    var meta = metaMap[animName];
    var fps = (meta && meta.fps) ? meta.fps : (animName === 'walk' || actor.moving ? 6 : 2.2);
    var idx = Math.floor(t * fps) % seq.length;
    var offset = (meta && Array.isArray(meta.offsets) && meta.offsets[idx]) ? meta.offsets[idx] : { dx: 0, dy: 0 };
    return { animName: animName, frame: seq[idx], index: idx, offset: offset };
  }

  function pickFrame(actor, def) {
    return pickFrameWithOffset(actor, def).frame;
  }

  function drawCustomNpc(ctx, actor, def, env) {
    if (!ctx || !actor || !def) return;
    var feats = getEffectiveFeatures(actor, def);
    var ov = actor.scriptOverride;
    var s = Math.max(1, Math.round((env.scale || 3) * ((ov && ov.scaleOverride) || def.sprite.scale || 1)));
    var w = def.sprite.width * s;
    var h = def.sprite.height * s;
    var floorY = typeof env.floorY === 'number' ? env.floorY : (actor.y + h);
    var picked = pickFrameWithOffset(actor, def);
    var frame = picked.frame;
    var offX = (picked.offset && picked.offset.dx ? picked.offset.dx : 0) * s;
    var offY = (picked.offset && picked.offset.dy ? picked.offset.dy : 0) * s;
    var pal = def.sprite.palette;

    if (feats.showShadow) {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(actor.x + w / 2, floorY - 1, w * 0.36, Math.max(2, s * 1.1), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (actor.facingLeft && feats.mirrorOnTurn) {
      ctx.translate(Math.round(actor.x + w - offX), Math.round(actor.y + offY));
      ctx.scale(-1, 1);
    } else {
      ctx.translate(Math.round(actor.x + offX), Math.round(actor.y + offY));
    }
    for (var row = 0; row < frame.length; row++) {
      var line = frame[row];
      for (var col = 0; col < line.length; col++) {
        var ch = line.charAt(col);
        if (ch === '.') continue;
        var color = pal[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(col * s, row * s, s, s);
      }
    }
    ctx.restore();

    if (actor.sleeping) {
      ctx.save();
      ctx.fillStyle = '#d0d7de';
      ctx.font = 'bold ' + Math.max(10, Math.round(s * 3.8)) + 'px monospace';
      var zOff = Math.sin(actor.phase * 2) * 3;
      ctx.fillText('zZ', Math.round(actor.x + w * 0.72), Math.round(actor.y - 4 + zOff));
      ctx.restore();
    }

    if (feats.chatBubbles && actor.bubbleText) {
      ctx.save();
      ctx.font = 'bold 11px monospace';
      var text = actor.bubbleText;
      var tw = Math.min(200, Math.max(40, ctx.measureText(text).width + 14));
      var bh = 22;
      var bx = Math.round(actor.x + w / 2 - tw / 2);
      var by = Math.round(actor.y - bh - 6);
      if (bx < 4) bx = 4;
      if (by < 4) by = 4;
      ctx.fillStyle = '#161b22';
      ctx.fillRect(bx, by, tw, bh);
      ctx.strokeStyle = '#8b949e';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, bh - 1);
      ctx.fillStyle = '#f0f6fc';
      ctx.fillText(text, bx + 7, by + 14, tw - 14);
      ctx.restore();
    }
  }

  function handleClick(runtimeState, defs, clickX, clickY, env) {
    if (!runtimeState || !Array.isArray(defs)) return null;
    for (var i = defs.length - 1; i >= 0; i--) {
      var def = defs[i];
      if (!def || !def.enabled || !def.features.reactToClicks) continue;
      var actor = runtimeState.actors[def.id];
      if (!actor) continue;
      var s = Math.max(1, Math.round((env.scale || 3) * (def.sprite.scale || 1)));
      var w = def.sprite.width * s;
      var h = def.sprite.height * s;
      if (clickX >= actor.x && clickX <= actor.x + w && clickY >= actor.y && clickY <= actor.y + h) {
        actor.happyTimer = 1.6;
        actor.hopTimer = def.features.hop ? 0.42 : 0;
        actor.sleeping = false;
        if (def.features.chatBubbles && def.dialog && def.dialog.length > 0) {
          actor.bubbleText = def.dialog[actor.dialogIdx % def.dialog.length];
          actor.dialogIdx += 1;
          actor.bubbleTimer = 3.2;
        }
        return def.id;
      }
    }
    return null;
  }

  function stepAndDrawAll(ctx, runtimeState, defs, env, dt) {
    if (!ctx || !runtimeState || !Array.isArray(defs)) return 0;
    var drawn = 0;
    var activeIds = Object.create(null);
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      if (!def || !def.enabled) continue;
      activeIds[def.id] = true;
      var actor = ensureActor(runtimeState, def, env);
      if (!env.reduced) {
        stepCustomNpc(actor, def, env, dt);
      }
      drawCustomNpc(ctx, actor, def, env);
      drawn += 1;
    }
    var keys = Object.keys(runtimeState.actors);
    for (var k = 0; k < keys.length; k++) {
      if (!activeIds[keys[k]]) delete runtimeState.actors[keys[k]];
    }
    return drawn;
  }

  function renderPreviewCanvas(canvas, def) {
    if (!canvas || !def || !def.sprite) return;
    var ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return;
    var cw = canvas.width || 36;
    var ch = canvas.height || 36;
    ctx.clearRect(0, 0, cw, ch);
    var s = Math.max(1, Math.floor(Math.min(cw / def.sprite.width, ch / def.sprite.height)));
    var ox = Math.floor((cw - def.sprite.width * s) / 2);
    var oy = Math.floor((ch - def.sprite.height * s) / 2);
    var frame = def.sprite.animations.idle[0];
    var pal = def.sprite.palette;
    for (var row = 0; row < frame.length; row++) {
      var line = frame[row];
      for (var col = 0; col < line.length; col++) {
        var chKey = line.charAt(col);
        if (chKey === '.') continue;
        var color = pal[chKey];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(ox + col * s, oy + row * s, s, s);
      }
    }
  }

  return {
    SCHEMA_SINGLE: SCHEMA_SINGLE,
    SCHEMA_SINGLE_V2: SCHEMA_SINGLE_V2,
    SCHEMA_BUNDLE: SCHEMA_BUNDLE,
    STORAGE_KEY: STORAGE_KEY,
    MAX_NPCS: MAX_NPCS,
    MAX_FRAMES_PER_ANIM: MAX_FRAMES_PER_ANIM,
    MAX_CUSTOM_ANIMS: MAX_CUSTOM_ANIMS,
    MAX_SCRIPT_BYTES: MAX_SCRIPT_BYTES,
    MAX_VARS_BYTES: MAX_VARS_BYTES,
    BUILTIN_ANIM_NAMES: BUILTIN_ANIM_NAMES,
    DEFAULT_FEATURES: DEFAULT_FEATURES,
    FEATURE_KEYS: FEATURE_KEYS,
    FEATURE_LABELS: FEATURE_LABELS,
    HEX_COLOR_RE: HEX_COLOR_RE,
    CUSTOM_ANIM_NAME_RE: CUSTOM_ANIM_NAME_RE,
    validatePermissions: validatePermissions,
    normalizeScript: normalizeScript,
    normalizeVariables: normalizeVariables,
    hasScript: hasScript,
    validateNpcDefinition: validateNpcDefinition,
    parseNpcImportJson: parseNpcImportJson,
    serializeNpcJson: serializeNpcJson,
    serializeNpcBundleJson: serializeNpcBundleJson,
    buildExportableNpcItems: buildExportableNpcItems,
    filterExportableNpcItems: filterExportableNpcItems,
    exportBuiltinNpc: exportBuiltinNpc,
    loadCustomNpcs: loadCustomNpcs,
    saveCustomNpcs: saveCustomNpcs,
    resolveUniqueNpcIdentity: resolveUniqueNpcIdentity,
    clampImportQuantity: clampImportQuantity,
    importCustomNpcsBatch: importCustomNpcsBatch,
    importCustomNpc: importCustomNpc,
    upsertCustomNpc: upsertCustomNpc,
    removeCustomNpc: removeCustomNpc,
    setCustomNpcEnabled: setCustomNpcEnabled,
    setCustomNpcFeature: setCustomNpcFeature,
    setCustomNpcScriptEnabled: setCustomNpcScriptEnabled,
    updateCustomNpcVariables: updateCustomNpcVariables,
    createRuntimeState: createRuntimeState,
    ensureActor: ensureActor,
    applyScriptCommand: applyScriptCommand,
    pickFrame: pickFrame,
    pickFrameWithOffset: pickFrameWithOffset,
    stepCustomNpc: stepCustomNpc,
    drawCustomNpc: drawCustomNpc,
    handleClick: handleClick,
    stepAndDrawAll: stepAndDrawAll,
    renderPreviewCanvas: renderPreviewCanvas
  };
});
