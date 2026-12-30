/* ==========================================================================
   apps/npc-studio/studio-engine.js
   Pure zero-dependency UMD engine for NPC Studio:
   - Pixel-grid drawing tools (pencil, eraser, fill, line, rect, mirror, flip, shift)
   - Palette & animation timeline helpers
   - No-code visual behaviour graph (Rules + Blocks) -> deterministic ES5 compiler
   - Automatic minimal permission derivation
   - Undo/Redo history stack, snippet gallery & draft persistence
   UMD: window.RCNpcStudioEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCNpcStudioEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var DRAFT_STORAGE_KEY = 'carnsi_npc_studio_drafts_v1';
  var HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  var PALETTE_CANDIDATES = 'obegwrycpmkdfhlnsutvxzaOBEGWRYCPMKDFHLNSUTVXZA0123456789';

  var TRIGGERS = Object.freeze([
    { id: 'spawn', label: 'NPC spawns' },
    { id: 'click', label: 'NPC is clicked' },
    { id: 'app:opened', label: 'App is opened' },
    { id: 'app:closed', label: 'App is closed' },
    { id: 'app:focused', label: 'App is focused' },
    { id: 'app:event', label: 'App emits event' },
    { id: 'ri:state', label: 'Ri moves or speaks' },
    { id: 'npc:near', label: 'Another NPC is near' },
    { id: 'npc:message', label: 'NPC message received' },
    { id: 'timer', label: 'Timer fires' },
    { id: 'time', label: 'Clock minute ticks' },
    { id: 'tick', label: 'Every script tick' }
  ]);

  var CONDITIONS = Object.freeze([
    { id: 'none', label: 'Always' },
    { id: 'var_eq', label: 'Variable equals' },
    { id: 'var_neq', label: 'Variable does not equal' },
    { id: 'var_gt', label: 'Variable greater than' },
    { id: 'var_lt', label: 'Variable less than' },
    { id: 'chance', label: 'Random chance %' },
    { id: 'app_is_open', label: 'App is open' },
    { id: 'npc_near', label: 'Distance under px' }
  ]);

  var ACTIONS = Object.freeze([
    { id: 'play_anim', label: 'Play animation' },
    { id: 'stop_anim', label: 'Stop animation' },
    { id: 'move_to', label: 'Move to X position' },
    { id: 'face', label: 'Face direction/target' },
    { id: 'hop', label: 'Hop' },
    { id: 'sleep', label: 'Go to sleep' },
    { id: 'wake', label: 'Wake up' },
    { id: 'say', label: 'Say dialog bubble' },
    { id: 'set_scale', label: 'Set scale' },
    { id: 'set_feature', label: 'Toggle feature flag' },
    { id: 'set_var', label: 'Set variable' },
    { id: 'wait_timer', label: 'Start timer (ms)' },
    { id: 'npc_send', label: 'Send message to NPC' },
    { id: 'npc_broadcast', label: 'Broadcast to all NPCs' },
    { id: 'app_open', label: 'Open app' },
    { id: 'app_focus', label: 'Focus app' },
    { id: 'app_call', label: 'Call app action' }
  ]);

  var KNOWN_APPS = Object.freeze([
    'calendar',
    'to-do-list',
    'paint',
    'music-player',
    'nugget',
    'pinball',
    'solitaire',
    'rc-travel',
    'rc-typing',
    'education',
    'site-exporter',
    'npc-studio'
  ]);

  var RULE_PRESETS = Object.freeze([
    {
      id: 'friendly-greeter',
      title: 'Friendly Greeter',
      description: 'Hops, plays idle, and says hi when clicked.',
      rules: [
        {
          trigger: 'click',
          triggerParam: '',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'hop', params: {} },
            { type: 'play_anim', params: { name: 'idle', loop: true } },
            { type: 'say', params: { text: 'Hi there!', ms: 2600 } }
          ]
        }
      ]
    },
    {
      id: 'app-reactor',
      title: 'App Reactor',
      description: 'Reacts with a hop and message when Calendar opens.',
      rules: [
        {
          trigger: 'app:opened',
          triggerParam: 'calendar',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'hop', params: {} },
            { type: 'say', params: { text: 'Checking the schedule!', ms: 3200 } }
          ]
        }
      ]
    },
    {
      id: 'buddy-chat',
      title: 'Buddy Chat',
      description: 'Greets nearby NPCs and replies to hello messages.',
      rules: [
        {
          trigger: 'npc:near',
          triggerParam: '',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'face', params: { target: 'right' } },
            { type: 'hop', params: {} },
            { type: 'npc_send', params: { toId: 'buddy', topic: 'hello', text: 'Hey!' } }
          ]
        },
        {
          trigger: 'npc:message',
          triggerParam: 'hello',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'say', params: { text: 'Hi back!', ms: 2600 } }
          ]
        }
      ]
    },
    {
      id: 'timer-wave',
      title: 'Timer Check-in',
      description: 'Periodically hops and says hello using a timer.',
      rules: [
        {
          trigger: 'spawn',
          triggerParam: '',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'wait_timer', params: { ms: 3000, name: 'wave_loop' } }
          ]
        },
        {
          trigger: 'timer',
          triggerParam: 'wave_loop',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'hop', params: {} },
            { type: 'say', params: { text: 'Still here!', ms: 2500 } },
            { type: 'wait_timer', params: { ms: 6000, name: 'wave_loop' } }
          ]
        }
      ]
    }
  ]);

  var SNIPPETS = Object.freeze([
    {
      id: 'greeter',
      title: 'Friendly Greeter',
      description: 'Hops and waves when clicked or spawned.',
      permissions: [],
      source: [
        'on("spawn", function () {',
        '  npc.say("Hi! Click me!");',
        '});',
        '',
        'on("click", function () {',
        '  var count = npc.vars.get("clicks") || 0;',
        '  count = count + 1;',
        '  npc.vars.set("clicks", count);',
        '  npc.hop();',
        '  npc.play("happy", { loop: false, then: "idle" });',
        '  npc.say("Hello #" + count + "!", 2800);',
        '});'
      ].join('\n')
    },
    {
      id: 'app-reactor',
      title: 'App Reactor',
      description: 'Celebrates when Calendar opens and logs app events.',
      permissions: ['apps:read'],
      source: [
        'on("app:opened", function (slug) {',
        '  if (slug === "calendar") {',
        '    npc.hop();',
        '    npc.say("Checking the schedule!", 3200);',
        '  }',
        '});',
        '',
        'on("app:event", function (slug, name, data) {',
        '  if (slug === "calendar" && name === "reminder") {',
        '    npc.hop();',
        '    npc.say("Reminder: " + (data && data.title ? data.title : "now!"), 4000);',
        '  }',
        '});'
      ].join('\n')
    },
    {
      id: 'buddy-chat',
      title: 'NPC Buddy Chat',
      description: 'Waves and sends a greeting when another NPC walks nearby.',
      permissions: ['npcs:read', 'npcs:message'],
      source: [
        'on("npc:near", function (otherId, dist) {',
        '  npc.face("right");',
        '  npc.hop();',
        '  npcs.send(otherId, "hello", { from: "buddy" });',
        '  npc.say("Hey " + otherId + "!", 2600);',
        '});',
        '',
        'on("npc:message", function (fromId, topic, data) {',
        '  if (topic === "hello") {',
        '    npc.say("Hi back, " + fromId + "!", 2600);',
        '    npc.play("happy", { loop: false, then: "idle" });',
        '  }',
        '});'
      ].join('\n')
    },
    {
      id: 'day-night',
      title: 'Day / Night Routine',
      description: 'Sleeps late at night and wakes up in the morning.',
      permissions: [],
      source: [
        'on("time", function (hh, mm) {',
        '  if (hh >= 22 || hh < 7) {',
        '    npc.sleep();',
        '  } else {',
        '    npc.wake();',
        '    if (mm === 0) {',
        '      npc.say("Top of the hour!", 2500);',
        '      npc.hop();',
        '    }',
        '  }',
        '});'
      ].join('\n')
    }
  ]);

  /* ---------------------------- Pixel Tools ------------------------------ */

  function cloneFrame(frame) {
    return Array.isArray(frame) ? frame.slice() : [];
  }

  function createEmptyFrame(width, height, fillKey) {
    var w = Math.max(8, Math.min(48, Math.round(Number(width) || 16)));
    var h = Math.max(8, Math.min(48, Math.round(Number(height) || 16)));
    var ch = (typeof fillKey === 'string' && fillKey.length === 1) ? fillKey : '.';
    var row = '';
    for (var c = 0; c < w; c++) row += ch;
    var out = [];
    for (var r = 0; r < h; r++) out.push(row);
    return out;
  }

  function getPixel(frame, x, y) {
    if (!Array.isArray(frame) || y < 0 || y >= frame.length) return '.';
    var row = frame[y];
    if (typeof row !== 'string' || x < 0 || x >= row.length) return '.';
    return row.charAt(x);
  }

  function setPixel(frame, x, y, key, mirrorX) {
    var next = cloneFrame(frame);
    var h = next.length;
    if (h === 0) return next;
    var w = next[0].length;
    var px = Math.round(x);
    var py = Math.round(y);
    if (px < 0 || px >= w || py < 0 || py >= h) return next;
    var ch = (typeof key === 'string' && key.length === 1) ? key : '.';
    var row = next[py];
    row = row.slice(0, px) + ch + row.slice(px + 1);
    if (mirrorX) {
      var mx = w - 1 - px;
      if (mx >= 0 && mx < w) {
        row = row.slice(0, mx) + ch + row.slice(mx + 1);
      }
    }
    next[py] = row;
    return next;
  }

  function floodFill(frame, startX, startY, key, mirrorX) {
    var next = cloneFrame(frame);
    var h = next.length;
    if (h === 0) return next;
    var w = next[0].length;
    var sx = Math.round(startX);
    var sy = Math.round(startY);
    if (sx < 0 || sx >= w || sy < 0 || sy >= h) return next;
    var replacement = (typeof key === 'string' && key.length === 1) ? key : '.';
    var target = getPixel(next, sx, sy);
    if (target === replacement) return next;

    var grid = next.map(function (r) { return r.split(''); });
    var stack = [[sx, sy]];
    var guard = w * h * 4;
    while (stack.length > 0 && guard-- > 0) {
      var pt = stack.pop();
      var x = pt[0];
      var y = pt[1];
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      if (grid[y][x] !== target) continue;
      grid[y][x] = replacement;
      if (mirrorX) {
        var mx = w - 1 - x;
        if (grid[y][mx] === target) grid[y][mx] = replacement;
      }
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return grid.map(function (r) { return r.join(''); });
  }

  function drawLine(frame, x0, y0, x1, y1, key, mirrorX) {
    var next = cloneFrame(frame);
    var ix0 = Math.round(x0);
    var iy0 = Math.round(y0);
    var ix1 = Math.round(x1);
    var iy1 = Math.round(y1);
    var dx = Math.abs(ix1 - ix0);
    var dy = Math.abs(iy1 - iy0);
    var sx = ix0 < ix1 ? 1 : -1;
    var sy = iy0 < iy1 ? 1 : -1;
    var err = dx - dy;
    var guard = 200;
    while (guard-- > 0) {
      next = setPixel(next, ix0, iy0, key, mirrorX);
      if (ix0 === ix1 && iy0 === iy1) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; ix0 += sx; }
      if (e2 < dx) { err += dx; iy0 += sy; }
    }
    return next;
  }

  function drawRect(frame, x0, y0, x1, y1, key, filled, mirrorX) {
    var next = cloneFrame(frame);
    var minX = Math.round(Math.min(x0, x1));
    var maxX = Math.round(Math.max(x0, x1));
    var minY = Math.round(Math.min(y0, y1));
    var maxY = Math.round(Math.max(y0, y1));
    for (var y = minY; y <= maxY; y++) {
      for (var x = minX; x <= maxX; x++) {
        if (filled || x === minX || x === maxX || y === minY || y === maxY) {
          next = setPixel(next, x, y, key, mirrorX);
        }
      }
    }
    return next;
  }

  function mirrorHorizontal(frame) {
    return cloneFrame(frame).map(function (row) {
      return row.split('').reverse().join('');
    });
  }

  function flipVertical(frame) {
    return cloneFrame(frame).reverse();
  }

  function shiftFrame(frame, dx, dy) {
    var next = cloneFrame(frame);
    var h = next.length;
    if (h === 0) return next;
    var w = next[0].length;
    var out = createEmptyFrame(w, h, '.');
    var grid = out.map(function (r) { return r.split(''); });
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var nx = x + Math.round(dx || 0);
        var ny = y + Math.round(dy || 0);
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
          grid[ny][nx] = next[y].charAt(x);
        }
      }
    }
    return grid.map(function (r) { return r.join(''); });
  }

  function resizeFrame(frame, newWidth, newHeight) {
    var w = Math.max(8, Math.min(48, Math.round(Number(newWidth) || 16)));
    var h = Math.max(8, Math.min(48, Math.round(Number(newHeight) || 16)));
    var out = [];
    for (var y = 0; y < h; y++) {
      var row = '';
      var srcRow = (Array.isArray(frame) && y < frame.length) ? frame[y] : '';
      for (var x = 0; x < w; x++) {
        row += x < srcRow.length ? srcRow.charAt(x) : '.';
      }
      out.push(row);
    }
    return out;
  }

  /* --------------------------- Palette Helpers --------------------------- */

  function validateHexColor(hex) {
    var s = String(hex || '').trim();
    return HEX_COLOR_RE.test(s) ? s : null;
  }

  function findNextPaletteKey(palette) {
    var p = palette && typeof palette === 'object' ? palette : {};
    for (var i = 0; i < PALETTE_CANDIDATES.length; i++) {
      var ch = PALETTE_CANDIDATES.charAt(i);
      if (!Object.prototype.hasOwnProperty.call(p, ch)) return ch;
    }
    return null;
  }

  function addPaletteColor(palette, hex) {
    var valid = validateHexColor(hex);
    if (!valid) throw new Error('Invalid hex color: ' + String(hex));
    var next = Object.assign({}, palette);
    if (Object.keys(next).length >= 64) throw new Error('Palette limit of 64 colors reached.');
    var key = findNextPaletteKey(next);
    if (!key) throw new Error('No free palette key available.');
    next[key] = valid;
    return { palette: next, key: key };
  }

  function updatePaletteColor(palette, key, hex) {
    if (key === '.') throw new Error('Cannot recolor the transparent pixel key.');
    var valid = validateHexColor(hex);
    if (!valid) throw new Error('Invalid hex color: ' + String(hex));
    var next = Object.assign({}, palette);
    if (!Object.prototype.hasOwnProperty.call(next, key)) {
      throw new Error('Palette key not found: ' + String(key));
    }
    next[key] = valid;
    return next;
  }

  function removePaletteColor(palette, key) {
    if (key === '.') return Object.assign({}, palette);
    var next = Object.assign({}, palette);
    delete next[key];
    return next;
  }

  function removePaletteColorFromNpc(def, key) {
    if (!def || key === '.') return def ? JSON.parse(JSON.stringify(def)) : def;
    var next = JSON.parse(JSON.stringify(def));
    next.sprite.palette = removePaletteColor(next.sprite.palette, key);
    var anims = next.sprite.animations || {};
    var animNames = Object.keys(anims);
    for (var i = 0; i < animNames.length; i++) {
      var frames = anims[animNames[i]];
      if (!Array.isArray(frames)) continue;
      for (var f = 0; f < frames.length; f++) {
        var fr = frames[f];
        if (!Array.isArray(fr)) continue;
        frames[f] = fr.map(function (row) {
          return String(row).split(key).join('.');
        });
      }
    }
    return next;
  }

  /* ------------------------- Animation Helpers --------------------------- */

  function ensureMeta(def, animName) {
    if (!def.sprite.animationMeta) def.sprite.animationMeta = {};
    var frames = def.sprite.animations[animName] || [];
    var existing = def.sprite.animationMeta[animName];
    if (!existing) {
      var offsets = frames.map(function () { return { dx: 0, dy: 0 }; });
      existing = { fps: animName === 'walk' ? 6 : 3, loop: true, offsets: offsets };
      def.sprite.animationMeta[animName] = existing;
    }
    while (existing.offsets.length < frames.length) existing.offsets.push({ dx: 0, dy: 0 });
    if (existing.offsets.length > frames.length) existing.offsets = existing.offsets.slice(0, frames.length);
    return existing;
  }

  function addAnimation(def, animName) {
    var name = String(animName || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_-]{0,23}$/.test(name)) {
      throw new Error('Animation name must start with a-z and contain only a-z, 0-9, "-", "_".');
    }
    var next = JSON.parse(JSON.stringify(def));
    if (next.sprite.animations[name]) return next;
    if (Object.keys(next.sprite.animations).length >= 31) {
      throw new Error('Maximum animation count reached.');
    }
    next.schema = 'carnsi-npc-v2';
    next.sprite.animations[name] = [cloneFrame(next.sprite.animations.idle[0])];
    ensureMeta(next, name);
    return next;
  }

  function deleteAnimation(def, animName) {
    if (animName === 'idle') throw new Error('Cannot delete the required "idle" animation.');
    var next = JSON.parse(JSON.stringify(def));
    delete next.sprite.animations[animName];
    if (next.sprite.animationMeta) delete next.sprite.animationMeta[animName];
    return next;
  }

  function addFrame(def, animName) {
    var next = JSON.parse(JSON.stringify(def));
    var frames = next.sprite.animations[animName];
    if (!Array.isArray(frames) || frames.length >= 12) return next;
    frames.push(createEmptyFrame(next.sprite.width, next.sprite.height));
    var meta = ensureMeta(next, animName);
    meta.offsets = meta.offsets.slice(0, frames.length);
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  function deleteFrame(def, animName, frameIdx) {
    var next = JSON.parse(JSON.stringify(def));
    var frames = next.sprite.animations[animName];
    if (!Array.isArray(frames) || frames.length <= 1) return next;
    var idx = Math.max(0, Math.min(frames.length - 1, frameIdx));
    frames.splice(idx, 1);
    var meta = ensureMeta(next, animName);
    if (idx < meta.offsets.length) meta.offsets.splice(idx, 1);
    while (meta.offsets.length < frames.length) meta.offsets.push({ dx: 0, dy: 0 });
    if (meta.offsets.length > frames.length) meta.offsets = meta.offsets.slice(0, frames.length);
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  function duplicateFrame(def, animName, frameIdx) {
    var next = JSON.parse(JSON.stringify(def));
    var frames = next.sprite.animations[animName];
    if (!Array.isArray(frames) || frames.length >= 12) return next;
    var idx = Math.max(0, Math.min(frames.length - 1, frameIdx));
    frames.splice(idx + 1, 0, cloneFrame(frames[idx]));
    var meta = ensureMeta(next, animName);
    var origOff = meta.offsets[idx] || { dx: 0, dy: 0 };
    meta.offsets.splice(idx + 1, 0, { dx: origOff.dx, dy: origOff.dy });
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  function reorderFrame(def, animName, fromIdx, toIdx) {
    var next = JSON.parse(JSON.stringify(def));
    var frames = next.sprite.animations[animName];
    if (!Array.isArray(frames) || fromIdx === toIdx) return next;
    if (fromIdx < 0 || fromIdx >= frames.length || toIdx < 0 || toIdx >= frames.length) return next;
    var moved = frames.splice(fromIdx, 1)[0];
    frames.splice(toIdx, 0, moved);
    var meta = ensureMeta(next, animName);
    var movedOff = meta.offsets.splice(fromIdx, 1)[0];
    meta.offsets.splice(toIdx, 0, movedOff || { dx: 0, dy: 0 });
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  function setFrameOffset(def, animName, frameIdx, dx, dy) {
    var next = JSON.parse(JSON.stringify(def));
    var meta = ensureMeta(next, animName);
    if (frameIdx >= 0 && frameIdx < meta.offsets.length) {
      meta.offsets[frameIdx] = {
        dx: Math.max(-24, Math.min(24, Math.round(Number(dx) || 0))),
        dy: Math.max(-24, Math.min(24, Math.round(Number(dy) || 0)))
      };
    }
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  function setAnimationMeta(def, animName, patch) {
    var next = JSON.parse(JSON.stringify(def));
    var meta = ensureMeta(next, animName);
    if (patch && patch.fps !== undefined) {
      meta.fps = Math.max(1, Math.min(24, Math.round(Number(patch.fps) || 3)));
    }
    if (patch && patch.loop !== undefined) {
      meta.loop = Boolean(patch.loop);
    }
    next.schema = 'carnsi-npc-v2';
    return next;
  }

  /* --------------------- Visual Graph & ES5 Compiler --------------------- */

  function es5String(str) {
    return JSON.stringify(String(str === undefined || str === null ? '' : str));
  }

  function sanitizeIdent(raw, fallback) {
    var s = String(raw || '').replace(/[^a-zA-Z0-9_]/g, '');
    return s || (fallback || 'val');
  }

  function normalizeVisualGraph(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    return {
      graphVersion: 1,
      mode: src.mode === 'blocks' ? 'blocks' : 'rules',
      rules: Array.isArray(src.rules) ? src.rules.slice() : [],
      blocks: (src.blocks && typeof src.blocks === 'object')
        ? {
          nodes: Array.isArray(src.blocks.nodes) ? src.blocks.nodes.slice() : [],
          edges: Array.isArray(src.blocks.edges) ? src.blocks.edges.slice() : []
        }
        : { nodes: [], edges: [] }
    };
  }

  function compileActionLine(action, perms) {
    if (!action || typeof action !== 'object') return null;
    var t = action.type;
    var p = action.params && typeof action.params === 'object' ? action.params : {};
    switch (t) {
      case 'play_anim':
        return 'npc.play(' + es5String(p.name || 'idle') + ', { loop: ' + (p.loop === false ? 'false' : 'true') + (p.then ? (', then: ' + es5String(p.then)) : '') + ' });';
      case 'stop_anim':
        return 'npc.stop();';
      case 'move_to':
        return 'npc.moveTo(' + (Number(p.x) || 0) + (p.speed ? (', { speed: ' + (Number(p.speed) || 42) + ' }') : '') + ');';
      case 'face':
        return 'npc.face(' + es5String(p.target || 'right') + ');';
      case 'hop':
        return 'npc.hop();';
      case 'sleep':
        return 'npc.sleep();';
      case 'wake':
        return 'npc.wake();';
      case 'say':
        return 'npc.say(' + es5String(p.text || 'Hi!') + ', ' + (Number(p.ms) || 3000) + ');';
      case 'set_scale':
        return 'npc.setScale(' + Math.max(0.5, Math.min(2.0, Number(p.scale) || 1)) + ');';
      case 'set_feature':
        return 'npc.setFeature(' + es5String(p.key || 'roam') + ', ' + (p.value ? 'true' : 'false') + ');';
      case 'set_var':
        return 'npc.vars.set(' + es5String(p.key || 'state') + ', ' + JSON.stringify(p.value !== undefined ? p.value : '') + ');';
      case 'wait_timer':
        return 'timer.after(' + Math.max(100, Number(p.ms) || 1000) + ', ' + es5String(p.name || 'next') + ');';
      case 'npc_send':
        perms['npcs:message'] = true;
        return 'npcs.send(' + es5String(p.toId || '') + ', ' + es5String(p.topic || 'hello') + ', { text: ' + es5String(p.text || '') + ' });';
      case 'npc_broadcast':
        perms['npcs:message'] = true;
        return 'npcs.broadcast(' + es5String(p.topic || 'hello') + ', { text: ' + es5String(p.text || '') + ' });';
      case 'app_open':
        perms['apps:control'] = true;
        return 'apps.open(' + es5String(p.slug || 'calendar') + ');';
      case 'app_focus':
        perms['apps:control'] = true;
        return 'apps.focus(' + es5String(p.slug || 'calendar') + ');';
      case 'app_call': {
        var slug = String(p.slug || 'calendar').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
        if (p.write) perms['apps:write:' + slug] = true;
        else perms['apps:read'] = true;
        var argsObj = {};
        if (p.argsJson && typeof p.argsJson === 'string') {
          try { argsObj = JSON.parse(p.argsJson); } catch (_e) { argsObj = {}; }
        } else if (p.args && typeof p.args === 'object') {
          argsObj = p.args;
        }
        return 'apps.call(' + es5String(slug) + ', ' + es5String(p.action || 'ping') + ', ' + JSON.stringify(argsObj) + ');';
      }
      default:
        return null;
    }
  }

  function compileConditionExpr(cond, perms) {
    if (!cond || !cond.type || cond.type === 'none') return null;
    var p = cond.params && typeof cond.params === 'object' ? cond.params : {};
    switch (cond.type) {
      case 'var_eq':
        return 'npc.vars.get(' + es5String(p.key || 'mood') + ') === ' + JSON.stringify(p.value !== undefined ? p.value : '');
      case 'var_neq':
        return 'npc.vars.get(' + es5String(p.key || 'mood') + ') !== ' + JSON.stringify(p.value !== undefined ? p.value : '');
      case 'var_gt':
        return '(Number(npc.vars.get(' + es5String(p.key || 'count') + ')) || 0) > ' + (Number(p.value) || 0);
      case 'var_lt':
        return '(Number(npc.vars.get(' + es5String(p.key || 'count') + ')) || 0) < ' + (Number(p.value) || 0);
      case 'chance': {
        var pct = Math.max(0, Math.min(100, Number(p.percent) || 50));
        return '(random.next() * 100) < ' + pct;
      }
      case 'app_is_open':
        perms['apps:read'] = true;
        return 'apps.isOpen(' + es5String(p.slug || 'calendar') + ')';
      case 'npc_near':
        perms['npcs:read'] = true;
        return '(typeof arg1 === "number" && arg1 <= ' + (Number(p.dist) || 110) + ')';
      default:
        return null;
    }
  }

  function compileGraph(visual) {
    var graph = normalizeVisualGraph(visual);
    var perms = Object.create(null);
    var lines = ['/* Generated by NPC Studio (ES5 sandbox) */'];
    var blockMap = {};

    var rules = graph.rules;
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (!rule || rule.enabled === false) continue;
      var ruleId = sanitizeIdent(rule.id || ('rule_' + (i + 1)), 'rule_' + (i + 1));
      var trig = String(rule.trigger || 'click');
      var trigFilter = rule.triggerParam ? String(rule.triggerParam) : '';
      var sigParams = 'arg0, arg1, arg2';
      if (trig === 'app:opened' || trig === 'app:closed' || trig === 'app:focused' || trig === 'app:event') {
        perms['apps:read'] = true;
      } else if (trig === 'npc:near') {
        perms['npcs:read'] = true;
      }

      blockMap[ruleId] = lines.length + 1;
      lines.push('/* @block:' + ruleId + ' */');
      lines.push('on(' + es5String(trig) + ', function (' + sigParams + ') {');

      var checks = [];
      if (trigFilter && (trig === 'app:opened' || trig === 'app:closed' || trig === 'app:focused' || trig === 'timer')) {
        checks.push('arg0 === ' + es5String(trigFilter));
      } else if (trigFilter && trig === 'app:event') {
        var parts = trigFilter.split(':');
        if (parts[0]) checks.push('arg0 === ' + es5String(parts[0]));
        if (parts[1]) checks.push('arg1 === ' + es5String(parts[1]));
      } else if (trigFilter && trig === 'npc:message') {
        checks.push('arg1 === ' + es5String(trigFilter));
      } else if (trigFilter && trig === 'npc:near') {
        checks.push('arg0 === ' + es5String(trigFilter));
      }

      var condExpr = compileConditionExpr(rule.condition, perms);
      if (condExpr) checks.push(condExpr);

      var actions = Array.isArray(rule.actions) ? rule.actions : [];
      var indent = checks.length > 0 ? '    ' : '  ';
      if (checks.length > 0) {
        lines.push('  if (' + checks.join(' && ') + ') {');
      }
      for (var a = 0; a < actions.length; a++) {
        var aLine = compileActionLine(actions[a], perms);
        if (aLine) lines.push(indent + aLine);
      }
      if (checks.length > 0) {
        lines.push('  }');
      }
      lines.push('});');
      lines.push('');
    }

    if (rules.length === 0) {
      lines.push('/* Add a rule in the Behaviour tab to generate NPC actions. */');
    }

    var permList = Object.keys(perms).sort();
    return {
      source: lines.join('\n').trim() + '\n',
      permissions: permList,
      blockMap: blockMap
    };
  }

  /* ----------------------- Undo / Redo & Templates ----------------------- */

  function createHistory(maxDepth) {
    var limit = Math.max(5, Math.min(200, Number(maxDepth) || 100));
    var past = [];
    var future = [];
    var current = null;

    function clone(val) {
      return JSON.parse(JSON.stringify(val));
    }

    return {
      reset: function (initial) {
        past = [];
        future = [];
        current = clone(initial);
      },
      push: function (state) {
        if (current !== null) {
          past.push(clone(current));
          if (past.length > limit) past.shift();
        }
        current = clone(state);
        future = [];
      },
      undo: function () {
        if (!past.length) return current ? clone(current) : null;
        future.push(clone(current));
        current = past.pop();
        return clone(current);
      },
      redo: function () {
        if (!future.length) return current ? clone(current) : null;
        past.push(clone(current));
        current = future.pop();
        return clone(current);
      },
      canUndo: function () { return past.length > 0; },
      canRedo: function () { return future.length > 0; }
    };
  }

  function createDefaultNpcTemplate(name, idOverride) {
    var cleanName = String(name || 'New Buddy').trim().slice(0, 48) || 'New Buddy';
    var cleanId = (idOverride || cleanName).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 48) || 'new-buddy';
    var idle0 = [
      '....oooooooo....',
      '...obbbbbbbbo...',
      '..obbbbbbbbbbo..',
      '..obbeebbbeebo..',
      '..obbbbbbbbbbo..',
      '..obbbooobbbbo..',
      '...obbbbbbbbo...',
      '....oooooooo....',
      '.....obbbbo.....',
      '....obbbbbbo....',
      '....obbbbbbo....',
      '.....obbbbo.....',
      '.....oo..oo.....',
      '.....oo..oo.....',
      '................',
      '................'
    ];
    var idle1 = idle0.slice();
    idle1[14] = '................';
    idle1[8] = '....o.obbo.o....';
    var visual = {
      graphVersion: 1,
      mode: 'rules',
      rules: [
        {
          id: 'rule_1',
          enabled: true,
          trigger: 'click',
          triggerParam: '',
          condition: { type: 'none', params: {} },
          actions: [
            { type: 'hop', params: {} },
            { type: 'say', params: { text: 'Hello from NPC Studio!', ms: 2600 } }
          ]
        }
      ],
      blocks: { nodes: [], edges: [] }
    };
    var compiled = compileGraph(visual);
    return {
      schema: 'carnsi-npc-v2',
      id: cleanId,
      name: cleanName,
      role: 'companion',
      description: 'Created in NPC Studio.',
      enabled: true,
      sprite: {
        width: 16,
        height: 16,
        scale: 1,
        palette: {
          '.': null,
          'o': '#111827',
          'b': '#4f86f7',
          'e': '#ffffff'
        },
        animations: {
          idle: [idle0, idle1]
        },
        animationMeta: {
          idle: { fps: 2, loop: true, offsets: [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }] }
        }
      },
      features: {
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
      },
      dialog: ['Hello!', 'Nice desktop!'],
      script: {
        language: 'js-es5',
        source: compiled.source,
        permissions: compiled.permissions,
        enabled: true,
        visual: visual
      },
      variables: {}
    };
  }

  /* --------------------------- Draft Storage ----------------------------- */

  function getStorage(storageOverride) {
    if (storageOverride) return storageOverride;
    try { return root && root.localStorage ? root.localStorage : null; } catch (_e) { return null; }
  }

  function loadDraft(storageOverride) {
    var st = getStorage(storageOverride);
    if (!st) return null;
    try {
      var raw = st.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_e) {
      return null;
    }
  }

  function saveDraft(def, storageOverride) {
    var st = getStorage(storageOverride);
    if (!st) return false;
    try {
      st.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), def: def }));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function clearDraft(storageOverride) {
    var st = getStorage(storageOverride);
    if (!st) return;
    try { st.removeItem(DRAFT_STORAGE_KEY); } catch (_e) { /* ignore */ }
  }

  return {
    DRAFT_STORAGE_KEY: DRAFT_STORAGE_KEY,
    TRIGGERS: TRIGGERS,
    CONDITIONS: CONDITIONS,
    ACTIONS: ACTIONS,
    KNOWN_APPS: KNOWN_APPS,
    RULE_PRESETS: RULE_PRESETS,
    SNIPPETS: SNIPPETS,
    createEmptyFrame: createEmptyFrame,
    getPixel: getPixel,
    setPixel: setPixel,
    floodFill: floodFill,
    drawLine: drawLine,
    drawRect: drawRect,
    mirrorHorizontal: mirrorHorizontal,
    flipVertical: flipVertical,
    shiftFrame: shiftFrame,
    resizeFrame: resizeFrame,
    validateHexColor: validateHexColor,
    findNextPaletteKey: findNextPaletteKey,
    addPaletteColor: addPaletteColor,
    updatePaletteColor: updatePaletteColor,
    removePaletteColor: removePaletteColor,
    removePaletteColorFromNpc: removePaletteColorFromNpc,
    addAnimation: addAnimation,
    deleteAnimation: deleteAnimation,
    addFrame: addFrame,
    deleteFrame: deleteFrame,
    duplicateFrame: duplicateFrame,
    reorderFrame: reorderFrame,
    setFrameOffset: setFrameOffset,
    setAnimationMeta: setAnimationMeta,
    normalizeVisualGraph: normalizeVisualGraph,
    compileGraph: compileGraph,
    createHistory: createHistory,
    createDefaultNpcTemplate: createDefaultNpcTemplate,
    loadDraft: loadDraft,
    saveDraft: saveDraft,
    clearDraft: clearDraft
  };
});
