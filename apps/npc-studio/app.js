/* ==========================================================================
   apps/npc-studio/app.js
   NPC Studio UI Controller — zero innerHTML, zero eval, strict CSP safe.
   Connects pixel editor, animation timeline, Rules/Blocks no-code builder,
   sandboxed Test Console (RCRiNpcRuntime), raw ES5 Code tab, and RiApp.
   ========================================================================== */
(function () {
  'use strict';

  var Engine = window.RCNpcStudioEngine;
  var CustomNpcs = window.RCRiCustomNpcs;
  var Interpreter = window.RCNpcScriptInterpreter;
  var WorkerMod = window.RCNpcScriptWorker;
  var NpcRuntime = window.RCRiNpcRuntime;

  var dom = {};
  var state = {
    npcs: [],
    current: null,
    selectedAnim: 'idle',
    selectedFrame: 0,
    selectedColorKey: 'b',
    tool: 'pencil',
    mirrorX: false,
    onionSkin: false,
    drawing: false,
    dragStart: null,
    dragBaseFrame: null,
    playingAnim: false,
    playTimer: null,
    behaviourMode: 'rules',
    activeTab: 'sprite',
    testHost: null,
    testRuntime: null,
    testOpenApps: ['calendar'],
    testLogs: [],
    testErrors: [],
    testRaf: null,
    testLastTs: 0,
    testHour: 9,
    testBuddyId: 'buddy',
    testDef: null,
    desktopPreviewActive: false,
    draftTimer: null
  };

  var history = Engine.createHistory(100);

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setStatus(msg, isError) {
    if (!dom.status) return;
    if (!msg) {
      dom.status.hidden = true;
      dom.status.textContent = '';
      dom.status.classList.remove('is-error');
      return;
    }
    dom.status.hidden = false;
    dom.status.textContent = String(msg);
    dom.status.classList.toggle('is-error', Boolean(isError));
  }

  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function postParent(msg) {
    if (!window.parent || window.parent === window) return;
    var origin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null')
      ? '*'
      : window.location.origin;
    try { window.parent.postMessage(msg, origin); } catch (_e) { /* ignore */ }
  }

  function notifyParentNpcChange() {
    try {
      if (window.parent && window.parent !== window && typeof window.parent.dispatchEvent === 'function') {
        window.parent.dispatchEvent(new window.parent.CustomEvent('carnsi:custom-npcs-changed'));
      }
    } catch (_e) { /* ignore */ }
  }

  function clearDesktopPreview() {
    if (!state.desktopPreviewActive) return;
    postParent({ type: 'carnsi:npc-studio-preview', detail: { clear: true } });
    state.desktopPreviewActive = false;
    if (dom.previewDesktopBtn) dom.previewDesktopBtn.textContent = 'Preview on Desktop';
  }

  function firstOpaquePaletteKey() {
    var pal = (state.current && state.current.sprite && state.current.sprite.palette) || {};
    var keys = Object.keys(pal);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] !== '.' && pal[keys[i]]) return keys[i];
    }
    return '.';
  }

  function normalizeColorInputValue(hex) {
    var s = String(hex || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return '#' + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
    }
    if (/^#[0-9a-f]{8}$/i.test(s)) return s.slice(0, 7);
    if (/^#[0-9a-f]{4}$/i.test(s)) {
      return '#' + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
    }
    return '#f5c542';
  }

  function stopAnimPlayback() {
    state.playingAnim = false;
    if (state.playTimer) {
      window.clearInterval(state.playTimer);
      state.playTimer = null;
    }
    if (dom.animPlayBtn) dom.animPlayBtn.textContent = 'Play';
  }

  function startAnimPlayback() {
    stopAnimPlayback();
    var anims = state.current && state.current.sprite && state.current.sprite.animations;
    if (!anims) return;
    var frs = anims[state.selectedAnim] || [];
    if (!frs.length) return;
    var meta = (state.current.sprite.animationMeta && state.current.sprite.animationMeta[state.selectedAnim]) || { fps: 3, loop: true, offsets: [] };
    var loop = meta.loop !== false;
    var stepIdx = Math.max(0, Math.min(frs.length - 1, state.selectedFrame));
    state.playingAnim = true;
    if (dom.animPlayBtn) dom.animPlayBtn.textContent = 'Pause';
    renderFrameToCanvas(dom.animPreview, frs[stepIdx], state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height, meta.offsets && meta.offsets[stepIdx]);
    if (frs.length === 1) {
      if (!loop) stopAnimPlayback();
      return;
    }
    state.playTimer = window.setInterval(function () {
      var curAnims = state.current && state.current.sprite && state.current.sprite.animations;
      var curFrs = (curAnims && curAnims[state.selectedAnim]) || [];
      if (!curFrs.length) { stopAnimPlayback(); return; }
      var curMeta = (state.current.sprite.animationMeta && state.current.sprite.animationMeta[state.selectedAnim]) || { fps: 3, loop: true, offsets: [] };
      var nextIdx = stepIdx + 1;
      if (nextIdx >= curFrs.length) {
        if (curMeta.loop === false) {
          stopAnimPlayback();
          return;
        }
        nextIdx = 0;
      }
      stepIdx = nextIdx;
      var off = (curMeta.offsets && curMeta.offsets[stepIdx]) || { dx: 0, dy: 0 };
      renderFrameToCanvas(dom.animPreview, curFrs[stepIdx], state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height, off);
    }, Math.max(40, Math.round(1000 / (meta.fps || 3))));
  }

  function stopTestRuntime() {
    if (state.testRaf) {
      cancelAnimationFrame(state.testRaf);
      state.testRaf = null;
    }
    if (state.testHost) {
      state.testHost.dispose();
      state.testHost = null;
    }
  }

  function scheduleDraftSave() {
    if (state.draftTimer) window.clearTimeout(state.draftTimer);
    state.draftTimer = window.setTimeout(function () {
      if (state.current) Engine.saveDraft(state.current);
    }, 800);
  }

  function commitChange(skipHistory) {
    if (!skipHistory && state.current) history.push(state.current);
    syncUndoButtons();
    scheduleDraftSave();
  }

  function syncUndoButtons() {
    if (dom.undoBtn) dom.undoBtn.disabled = !history.canUndo();
    if (dom.redoBtn) dom.redoBtn.disabled = !history.canRedo();
  }

  function ensureCurrentScript() {
    if (!state.current.script) {
      state.current.script = { language: 'js-es5', source: '', permissions: [], enabled: true, visual: null };
    }
    return state.current.script;
  }

  function getActiveFrame() {
    if (!state.current || !state.current.sprite) return null;
    var frames = state.current.sprite.animations[state.selectedAnim] || state.current.sprite.animations.idle;
    if (!Array.isArray(frames) || !frames.length) return null;
    if (state.selectedFrame >= frames.length) state.selectedFrame = frames.length - 1;
    if (state.selectedFrame < 0) state.selectedFrame = 0;
    return frames[state.selectedFrame];
  }

  function setActiveFrame(nextFrame) {
    var frames = state.current.sprite.animations[state.selectedAnim];
    if (!Array.isArray(frames)) return;
    frames[state.selectedFrame] = nextFrame;
  }

  function recompileFromVisual() {
    var script = ensureCurrentScript();
    if (!script.visual) return;
    var compiled = Engine.compileGraph(script.visual);
    script.source = compiled.source;
    script.permissions = compiled.permissions;
    state.current.schema = 'carnsi-npc-v2';
    renderCodePanel();
    renderPermSummary();
  }

  /* --------------------------- Rendering --------------------------------- */

  function renderNpcList() {
    dom.npcList.textContent = '';
    if (!state.npcs.length) {
      dom.npcList.appendChild(el('div', 'mono', 'No saved NPCs yet. Click New or Save.'));
      return;
    }
    state.npcs.forEach(function (npc) {
      var btn = el('button', 'ns-npc-item' + (state.current && state.current.id === npc.id ? ' is-selected' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', state.current && state.current.id === npc.id ? 'true' : 'false');
      var cv = document.createElement('canvas');
      cv.width = 28;
      cv.height = 28;
      CustomNpcs.renderPreviewCanvas(cv, npc);
      var meta = el('div');
      meta.appendChild(el('div', '', npc.name));
      var sub = npc.enabled ? 'on' : 'off';
      if (CustomNpcs.hasScript(npc)) sub += ' · js';
      meta.appendChild(el('div', 'mono', sub));
      btn.appendChild(cv);
      btn.appendChild(meta);
      btn.addEventListener('click', function () {
        loadNpcIntoEditor(npc);
      });
      dom.npcList.appendChild(btn);
    });
  }

  function renderInspector() {
    var npc = state.current;
    if (!npc) return;
    dom.propName.value = npc.name || '';
    dom.propId.value = npc.id || '';
    dom.propRole.value = npc.role || 'companion';
    dom.propDesc.value = npc.description || '';
    dom.propWidth.value = String(npc.sprite.width);
    dom.propHeight.value = String(npc.sprite.height);
    dom.propScale.value = String(npc.sprite.scale || 1);
    dom.propEnabled.checked = Boolean(npc.enabled);
    if (dom.propDialog) {
      dom.propDialog.value = Array.isArray(npc.dialog) ? npc.dialog.join('\n') : '';
    }

    dom.featuresList.textContent = '';
    CustomNpcs.FEATURE_KEYS.forEach(function (fk) {
      var label = el('label', 'ns-check');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(npc.features && npc.features[fk]);
      cb.addEventListener('change', function () {
        npc.features[fk] = cb.checked;
        commitChange();
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(CustomNpcs.FEATURE_LABELS[fk] || fk));
      dom.featuresList.appendChild(label);
    });
  }

  function renderPalette() {
    dom.paletteSwatches.textContent = '';
    var pal = state.current.sprite.palette;
    Object.keys(pal).forEach(function (key) {
      var color = pal[key];
      var btn = el('button', 'ns-swatch' + (state.selectedColorKey === key ? ' is-active' : ''));
      btn.type = 'button';
      btn.title = key === '.' ? 'Transparent (.)' : (key + ': ' + color);
      btn.setAttribute('aria-label', btn.title);
      if (color) {
        btn.style.background = color;
      } else {
        btn.textContent = '×';
        btn.style.background = '#2d333b';
        btn.style.color = '#8b949e';
      }
      btn.addEventListener('click', function () {
        state.selectedColorKey = key;
        if (key === '.') {
          state.tool = 'eraser';
        } else {
          if (state.tool === 'eraser') state.tool = 'pencil';
          if (dom.colorPicker) dom.colorPicker.value = normalizeColorInputValue(color);
        }
        syncToolButtons();
        renderPalette();
      });
      dom.paletteSwatches.appendChild(btn);
    });
  }

  function syncToolButtons() {
    var btns = document.querySelectorAll('[data-tool]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('is-active', btns[i].getAttribute('data-tool') === state.tool);
    }
  }

  function renderPixelCanvas(overrideFrame) {
    var cv = dom.pixelCanvas;
    if (!cv || !state.current) return;
    var ctx = cv.getContext('2d');
    var w = state.current.sprite.width;
    var h = state.current.sprite.height;
    var frame = overrideFrame || getActiveFrame();
    if (!frame) return;
    var pal = state.current.sprite.palette;
    var cellSize = Math.max(6, Math.floor(384 / Math.max(w, h)));
    cv.width = w * cellSize;
    cv.height = h * cellSize;

    // Checkerboard background
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        ctx.fillStyle = ((x + y) % 2 === 0) ? '#1c2128' : '#252b34';
        ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
      }
    }

    // Onion skin of previous frame
    if (state.onionSkin && state.selectedFrame > 0) {
      var prev = state.current.sprite.animations[state.selectedAnim][state.selectedFrame - 1];
      if (prev) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        for (var py = 0; py < h; py++) {
          for (var px = 0; px < w; px++) {
            var pCh = prev[py] && prev[py].charAt(px);
            if (pCh && pCh !== '.' && pal[pCh]) {
              ctx.fillStyle = pal[pCh];
              ctx.fillRect(px * cellSize, py * cellSize, cellSize, cellSize);
            }
          }
        }
        ctx.restore();
      }
    }

    // Current frame
    for (var fy = 0; fy < h; fy++) {
      var row = frame[fy] || '';
      for (var fx = 0; fx < w; fx++) {
        var ch = row.charAt(fx);
        if (ch !== '.' && pal[ch]) {
          ctx.fillStyle = pal[ch];
          ctx.fillRect(fx * cellSize, fy * cellSize, cellSize, cellSize);
        }
      }
    }

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (var gx = 0; gx <= w; gx++) {
      ctx.beginPath();
      ctx.moveTo(gx * cellSize + 0.5, 0);
      ctx.lineTo(gx * cellSize + 0.5, h * cellSize);
      ctx.stroke();
    }
    for (var gy = 0; gy <= h; gy++) {
      ctx.beginPath();
      ctx.moveTo(0, gy * cellSize + 0.5);
      ctx.lineTo(w * cellSize, gy * cellSize + 0.5);
      ctx.stroke();
    }
  }

  function renderFrameToCanvas(cv, frame, pal, w, h, offset) {
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    var s = Math.max(1, Math.floor(Math.min(cv.width / w, cv.height / h)));
    var offX = Math.round((offset && offset.dx ? Number(offset.dx) : 0) * s);
    var offY = Math.round((offset && offset.dy ? Number(offset.dy) : 0) * s);
    var ox = Math.floor((cv.width - w * s) / 2) + offX;
    var oy = Math.floor((cv.height - h * s) / 2) + offY;
    for (var y = 0; y < frame.length; y++) {
      var row = frame[y];
      for (var x = 0; x < row.length; x++) {
        var ch = row.charAt(x);
        if (ch === '.' || !pal[ch]) continue;
        ctx.fillStyle = pal[ch];
        ctx.fillRect(ox + x * s, oy + y * s, s, s);
      }
    }
  }

  function renderSpriteContextBar() {
    if (!state.current || !state.current.sprite) return;
    var anims = state.current.sprite.animations;
    var animNames = Object.keys(anims);
    if (animNames.indexOf(state.selectedAnim) === -1) state.selectedAnim = 'idle';
    if (dom.spriteAnimSelect) {
      dom.spriteAnimSelect.textContent = '';
      animNames.forEach(function (nm) {
        var opt = document.createElement('option');
        opt.value = nm;
        opt.textContent = nm + ' (' + anims[nm].length + ')';
        if (nm === state.selectedAnim) opt.selected = true;
        dom.spriteAnimSelect.appendChild(opt);
      });
    }
    var frames = anims[state.selectedAnim] || [];
    if (state.selectedFrame >= frames.length) state.selectedFrame = Math.max(0, frames.length - 1);
    if (dom.spriteFrameSelect) {
      dom.spriteFrameSelect.textContent = '';
      frames.forEach(function (_fr, idx) {
        var opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = 'Frame ' + (idx + 1) + ' / ' + frames.length;
        if (idx === state.selectedFrame) opt.selected = true;
        dom.spriteFrameSelect.appendChild(opt);
      });
    }
    if (dom.spriteOnionSkin) dom.spriteOnionSkin.checked = Boolean(state.onionSkin);
    if (dom.onionSkin) dom.onionSkin.checked = Boolean(state.onionSkin);
  }

  function renderAnimationsPanel() {
    var anims = state.current.sprite.animations;
    var animNames = Object.keys(anims);
    if (animNames.indexOf(state.selectedAnim) === -1) state.selectedAnim = 'idle';

    dom.animSelect.textContent = '';
    animNames.forEach(function (nm) {
      var opt = document.createElement('option');
      opt.value = nm;
      opt.textContent = nm + ' (' + anims[nm].length + ')';
      if (nm === state.selectedAnim) opt.selected = true;
      dom.animSelect.appendChild(opt);
    });

    var meta = (state.current.sprite.animationMeta && state.current.sprite.animationMeta[state.selectedAnim]) || { fps: 3, loop: true, offsets: [] };
    dom.animFps.value = String(meta.fps || 3);
    dom.animFpsVal.textContent = String(meta.fps || 3);
    dom.animLoop.checked = meta.loop !== false;

    var frames = anims[state.selectedAnim] || [];
    if (state.selectedFrame >= frames.length) state.selectedFrame = Math.max(0, frames.length - 1);
    var off = (meta.offsets && meta.offsets[state.selectedFrame]) || { dx: 0, dy: 0 };
    dom.frameDx.value = String(off.dx || 0);
    dom.frameDy.value = String(off.dy || 0);

    dom.frameStrip.textContent = '';
    frames.forEach(function (fr, idx) {
      var btn = el('button', 'ns-frame-thumb' + (idx === state.selectedFrame ? ' is-active' : ''));
      btn.type = 'button';
      var cv = document.createElement('canvas');
      cv.width = 48;
      cv.height = 48;
      renderFrameToCanvas(cv, fr, state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height);
      btn.appendChild(cv);
      btn.appendChild(el('span', 'mono', 'F' + (idx + 1)));
      btn.addEventListener('click', function () {
        state.selectedFrame = idx;
        renderAnimationsPanel();
        renderPixelCanvas();
      });
      dom.frameStrip.appendChild(btn);
    });

    if (frames[state.selectedFrame]) {
      renderFrameToCanvas(dom.animPreview, frames[state.selectedFrame], state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height, off);
    }
    renderSpriteContextBar();
  }

  function renderPermSummary() {
    var script = state.current.script;
    var perms = (script && Array.isArray(script.permissions) && script.permissions.length)
      ? script.permissions.join(', ')
      : 'none';
    dom.derivedPerms.textContent = perms;
    dom.scriptEnabledToggle.checked = Boolean(script && script.enabled);
  }

  var FILTERABLE_TRIGGERS = {
    'app:opened': { placeholder: 'app slug (e.g. calendar)', useAppsList: true },
    'app:closed': { placeholder: 'app slug (e.g. calendar)', useAppsList: true },
    'app:focused': { placeholder: 'app slug (e.g. calendar)', useAppsList: true },
    'app:event': { placeholder: 'slug or slug:event', useAppsList: false },
    'timer': { placeholder: 'timer name', useAppsList: false },
    'npc:message': { placeholder: 'topic (e.g. hello)', useAppsList: false },
    'npc:near': { placeholder: 'npc id (optional)', useAppsList: false }
  };

  function makeAnimSelect(selected, includeNone) {
    var sel = document.createElement('select');
    sel.className = 'ns-select';
    if (includeNone) {
      var noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = '(stay)';
      if (!selected) noneOpt.selected = true;
      sel.appendChild(noneOpt);
    }
    var animNames = Object.keys((state.current && state.current.sprite && state.current.sprite.animations) || { idle: [] });
    if (selected && animNames.indexOf(selected) === -1) animNames.push(selected);
    animNames.forEach(function (nm) {
      var opt = document.createElement('option');
      opt.value = nm;
      opt.textContent = nm;
      if (nm === selected) opt.selected = true;
      sel.appendChild(opt);
    });
    return sel;
  }

  function renderBehaviourPanel() {
    var script = ensureCurrentScript();
    var hasVisual = Boolean(script.visual);
    dom.viewRulesBtn.classList.toggle('is-active', state.behaviourMode === 'rules');
    dom.viewBlocksBtn.classList.toggle('is-active', state.behaviourMode === 'blocks');
    dom.rulesList.hidden = state.behaviourMode !== 'rules';
    dom.blocksView.hidden = state.behaviourMode !== 'blocks';
    dom.addRuleBtn.disabled = !hasVisual;

    dom.rulesList.textContent = '';
    dom.blocksView.textContent = '';

    var visibleContainer = state.behaviourMode === 'blocks' ? dom.blocksView : dom.rulesList;

    if (!hasVisual) {
      var msg = el('div', 'ns-rule-card', 'This NPC uses custom raw JavaScript (detached from visual Rules). Pick a Preset above, switch to the Code tab to edit it, or replace it with visual rules.');
      var reattachBtn = el('button', 'ns-btn ns-btn-sm', 'Replace with Blank Rules Graph');
      reattachBtn.type = 'button';
      reattachBtn.addEventListener('click', function () {
        script.visual = Engine.normalizeVisualGraph({ rules: [] });
        recompileFromVisual();
        renderBehaviourPanel();
        commitChange();
      });
      msg.appendChild(reattachBtn);
      visibleContainer.appendChild(msg);
      renderPermSummary();
      return;
    }

    var rules = script.visual.rules;
    if (rules.length === 0) {
      visibleContainer.appendChild(el('div', 'ns-empty-hint', 'No rules yet. Click "+ Add Rule" or pick a preset from "+ Add Preset…" to give your NPC interactive behaviour with zero code.'));
      renderPermSummary();
      return;
    }

    rules.forEach(function (rule, rIdx) {
      if (state.behaviourMode === 'rules') {
        var card = el('div', 'ns-rule-card');
        var head = el('div', 'ns-rule-row');
        head.appendChild(el('strong', '', 'WHEN'));

        var trigSel = el('select', 'ns-select');
        Engine.TRIGGERS.forEach(function (t) {
          var o = document.createElement('option');
          o.value = t.id;
          o.textContent = t.label;
          if (t.id === rule.trigger) o.selected = true;
          trigSel.appendChild(o);
        });
        trigSel.addEventListener('change', function () {
          rule.trigger = trigSel.value;
          if (!FILTERABLE_TRIGGERS[rule.trigger]) rule.triggerParam = '';
          recompileFromVisual();
          renderBehaviourPanel();
          commitChange();
        });
        head.appendChild(trigSel);

        var filterMeta = FILTERABLE_TRIGGERS[rule.trigger];
        if (filterMeta) {
          var trigInput = el('input', 'ns-input');
          trigInput.type = 'text';
          trigInput.placeholder = filterMeta.placeholder;
          if (filterMeta.useAppsList) trigInput.setAttribute('list', 'ns-app-slugs-list');
          trigInput.value = rule.triggerParam || '';
          trigInput.addEventListener('input', function () {
            rule.triggerParam = trigInput.value;
            recompileFromVisual();
            commitChange();
          });
          head.appendChild(trigInput);
        }

        var delBtn = el('button', 'ns-btn ns-btn-sm ns-btn-danger', 'Remove Rule');
        delBtn.type = 'button';
        delBtn.addEventListener('click', function () {
          rules.splice(rIdx, 1);
          recompileFromVisual();
          renderBehaviourPanel();
          commitChange();
        });
        head.appendChild(delBtn);
        card.appendChild(head);

        // IF row
        if (!rule.condition) rule.condition = { type: 'none', params: {} };
        var condRow = el('div', 'ns-rule-row');
        condRow.appendChild(el('strong', '', 'IF'));
        var condSel = el('select', 'ns-select');
        Engine.CONDITIONS.forEach(function (c) {
          var o = document.createElement('option');
          o.value = c.id;
          o.textContent = c.label;
          if (c.id === rule.condition.type) o.selected = true;
          condSel.appendChild(o);
        });
        condSel.addEventListener('change', function () {
          rule.condition = { type: condSel.value, params: {} };
          recompileFromVisual();
          renderBehaviourPanel();
          commitChange();
        });
        condRow.appendChild(condSel);

        if (rule.condition.type !== 'none') {
          var cpKey = el('input', 'ns-input');
          cpKey.type = (rule.condition.type === 'chance' || rule.condition.type === 'npc_near') ? 'number' : 'text';
          if (rule.condition.type === 'app_is_open') cpKey.setAttribute('list', 'ns-app-slugs-list');
          cpKey.placeholder = rule.condition.type === 'app_is_open' ? 'app slug' : (rule.condition.type === 'chance' ? 'percent' : (rule.condition.type === 'npc_near' ? 'dist px' : 'var key'));
          cpKey.value = rule.condition.params.slug || rule.condition.params.key || (rule.condition.params.percent !== undefined ? String(rule.condition.params.percent) : (rule.condition.params.dist !== undefined ? String(rule.condition.params.dist) : ''));
          cpKey.addEventListener('input', function () {
            if (rule.condition.type === 'app_is_open') rule.condition.params.slug = cpKey.value;
            else if (rule.condition.type === 'chance') rule.condition.params.percent = Number(cpKey.value) || 50;
            else if (rule.condition.type === 'npc_near') rule.condition.params.dist = Number(cpKey.value) || 110;
            else rule.condition.params.key = cpKey.value;
            recompileFromVisual();
            commitChange();
          });
          condRow.appendChild(cpKey);
          if (rule.condition.type.indexOf('var_') === 0) {
            var cpVal = el('input', 'ns-input');
            cpVal.type = 'text';
            cpVal.placeholder = 'value';
            cpVal.value = rule.condition.params.value !== undefined ? String(rule.condition.params.value) : '';
            cpVal.addEventListener('input', function () {
              rule.condition.params.value = cpVal.value;
              recompileFromVisual();
              commitChange();
            });
            condRow.appendChild(cpVal);
          }
        }
        card.appendChild(condRow);

        // THEN actions
        if (!Array.isArray(rule.actions)) rule.actions = [];
        rule.actions.forEach(function (act, aIdx) {
          var actRow = el('div', 'ns-rule-row');
          actRow.appendChild(el('strong', '', aIdx === 0 ? 'THEN' : 'AND'));
          var actSel = el('select', 'ns-select');
          Engine.ACTIONS.forEach(function (a) {
            var o = document.createElement('option');
            o.value = a.id;
            o.textContent = a.label;
            if (a.id === act.type) o.selected = true;
            actSel.appendChild(o);
          });
          actSel.addEventListener('change', function () {
            act.type = actSel.value;
            act.params = {};
            if (act.type === 'play_anim') act.params = { name: 'idle', loop: true, then: '' };
            else if (act.type === 'face') act.params = { target: 'right' };
            else if (act.type === 'set_feature') act.params = { key: 'roam', value: true };
            else if (act.type === 'set_scale') act.params = { scale: 1 };
            else if (act.type === 'wait_timer') act.params = { ms: 1000, name: 'next' };
            else if (act.type === 'say') act.params = { text: 'Hi!', ms: 3000 };
            recompileFromVisual();
            renderBehaviourPanel();
            commitChange();
          });
          actRow.appendChild(actSel);

          if (!act.params) act.params = {};
          if (act.type === 'play_anim') {
            var animPick = makeAnimSelect(act.params.name || 'idle', false);
            animPick.addEventListener('change', function () {
              act.params.name = animPick.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(animPick);

            var loopLbl = el('label', 'ns-check');
            var loopCb = document.createElement('input');
            loopCb.type = 'checkbox';
            loopCb.checked = act.params.loop !== false;
            loopCb.addEventListener('change', function () {
              act.params.loop = loopCb.checked;
              recompileFromVisual();
              commitChange();
            });
            loopLbl.appendChild(loopCb);
            loopLbl.appendChild(document.createTextNode('Loop'));
            actRow.appendChild(loopLbl);

            actRow.appendChild(el('span', 'mono', 'then'));
            var thenPick = makeAnimSelect(act.params.then || '', true);
            thenPick.addEventListener('change', function () {
              act.params.then = thenPick.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(thenPick);
          } else if (act.type === 'face') {
            var faceSel = document.createElement('select');
            faceSel.className = 'ns-select';
            ['right', 'left', 'ri'].forEach(function (dir) {
              var opt = document.createElement('option');
              opt.value = dir;
              opt.textContent = dir;
              if ((act.params.target || 'right') === dir) opt.selected = true;
              faceSel.appendChild(opt);
            });
            faceSel.addEventListener('change', function () {
              act.params.target = faceSel.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(faceSel);
          } else if (act.type === 'say') {
            var sayText = el('input', 'ns-input');
            sayText.type = 'text';
            sayText.placeholder = 'Message text';
            sayText.value = act.params.text || '';
            sayText.addEventListener('input', function () {
              act.params.text = sayText.value;
              recompileFromVisual();
              commitChange();
            });
            var sayMs = el('input', 'ns-input ns-input-num');
            sayMs.type = 'number';
            sayMs.min = '500';
            sayMs.max = '15000';
            sayMs.step = '100';
            sayMs.title = 'Duration in ms';
            sayMs.placeholder = 'ms';
            sayMs.value = String(act.params.ms !== undefined ? act.params.ms : 3000);
            sayMs.addEventListener('input', function () {
              act.params.ms = Number(sayMs.value) || 3000;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(sayText);
            actRow.appendChild(sayMs);
            actRow.appendChild(el('span', 'mono', 'ms'));
          } else if (act.type === 'app_open' || act.type === 'app_focus') {
            var slugInp = el('input', 'ns-input');
            slugInp.type = 'text';
            slugInp.setAttribute('list', 'ns-app-slugs-list');
            slugInp.placeholder = 'app slug';
            slugInp.value = act.params.slug || '';
            slugInp.addEventListener('input', function () {
              act.params.slug = slugInp.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(slugInp);
          } else if (act.type === 'move_to') {
            var xInp = el('input', 'ns-input ns-input-num');
            xInp.type = 'number';
            xInp.placeholder = 'x';
            xInp.value = String(act.params.x !== undefined ? act.params.x : 200);
            xInp.addEventListener('input', function () {
              act.params.x = Number(xInp.value);
              recompileFromVisual();
              commitChange();
            });
            var spdInp = el('input', 'ns-input ns-input-num');
            spdInp.type = 'number';
            spdInp.min = '10';
            spdInp.max = '300';
            spdInp.placeholder = 'speed';
            spdInp.title = 'Optional speed (px/s)';
            spdInp.value = act.params.speed ? String(act.params.speed) : '';
            spdInp.addEventListener('input', function () {
              act.params.speed = spdInp.value ? Number(spdInp.value) : undefined;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(xInp);
            actRow.appendChild(spdInp);
          } else if (act.type === 'set_scale') {
            var scInp = el('input', 'ns-input ns-input-num');
            scInp.type = 'number';
            scInp.min = '0.5';
            scInp.max = '2';
            scInp.step = '0.1';
            scInp.value = String(act.params.scale !== undefined ? act.params.scale : 1);
            scInp.addEventListener('input', function () {
              act.params.scale = Number(scInp.value);
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(scInp);
          } else if (act.type === 'set_feature') {
            var featSel = document.createElement('select');
            featSel.className = 'ns-select';
            CustomNpcs.FEATURE_KEYS.forEach(function (fk) {
              var opt = document.createElement('option');
              opt.value = fk;
              opt.textContent = CustomNpcs.FEATURE_LABELS[fk] || fk;
              if ((act.params.key || 'roam') === fk) opt.selected = true;
              featSel.appendChild(opt);
            });
            featSel.addEventListener('change', function () {
              act.params.key = featSel.value;
              recompileFromVisual();
              commitChange();
            });
            var valSel = document.createElement('select');
            valSel.className = 'ns-select';
            [['true', 'On'], ['false', 'Off']].forEach(function (pair) {
              var opt = document.createElement('option');
              opt.value = pair[0];
              opt.textContent = pair[1];
              if (Boolean(act.params.value) === (pair[0] === 'true')) opt.selected = true;
              valSel.appendChild(opt);
            });
            valSel.addEventListener('change', function () {
              act.params.value = valSel.value === 'true';
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(featSel);
            actRow.appendChild(valSel);
          } else if (act.type === 'wait_timer') {
            var msInp = el('input', 'ns-input ns-input-num');
            msInp.type = 'number';
            msInp.min = '100';
            msInp.step = '100';
            msInp.placeholder = 'ms';
            msInp.value = String(act.params.ms !== undefined ? act.params.ms : 1000);
            msInp.addEventListener('input', function () {
              act.params.ms = Number(msInp.value) || 1000;
              recompileFromVisual();
              commitChange();
            });
            var tmName = el('input', 'ns-input');
            tmName.type = 'text';
            tmName.placeholder = 'timer name';
            tmName.value = act.params.name || '';
            tmName.addEventListener('input', function () {
              act.params.name = tmName.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(msInp);
            actRow.appendChild(el('span', 'mono', 'ms'));
            actRow.appendChild(tmName);
          } else if (act.type === 'npc_send') {
            var toInp = el('input', 'ns-input');
            toInp.type = 'text';
            toInp.placeholder = 'to NPC id';
            toInp.value = act.params.toId || '';
            toInp.addEventListener('input', function () {
              act.params.toId = toInp.value;
              recompileFromVisual();
              commitChange();
            });
            var topInp = el('input', 'ns-input');
            topInp.type = 'text';
            topInp.placeholder = 'topic';
            topInp.value = act.params.topic || '';
            topInp.addEventListener('input', function () {
              act.params.topic = topInp.value;
              recompileFromVisual();
              commitChange();
            });
            var msgInp = el('input', 'ns-input');
            msgInp.type = 'text';
            msgInp.placeholder = 'message text';
            msgInp.value = act.params.text || '';
            msgInp.addEventListener('input', function () {
              act.params.text = msgInp.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(toInp);
            actRow.appendChild(topInp);
            actRow.appendChild(msgInp);
          } else if (act.type === 'npc_broadcast' || act.type === 'set_var') {
            var k1 = el('input', 'ns-input');
            k1.type = 'text';
            var field1 = act.type === 'set_var' ? 'key' : 'topic';
            k1.placeholder = field1;
            k1.value = act.params[field1] || '';
            k1.addEventListener('input', function () {
              act.params[field1] = k1.value;
              recompileFromVisual();
              commitChange();
            });
            var k2 = el('input', 'ns-input');
            k2.type = 'text';
            var field2 = act.type === 'set_var' ? 'value' : 'text';
            k2.placeholder = field2;
            k2.value = act.params[field2] !== undefined ? String(act.params[field2]) : '';
            k2.addEventListener('input', function () {
              act.params[field2] = k2.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(k1);
            actRow.appendChild(k2);
          } else if (act.type === 'app_call') {
            var acSlug = el('input', 'ns-input');
            acSlug.type = 'text';
            acSlug.setAttribute('list', 'ns-app-slugs-list');
            acSlug.placeholder = 'app slug';
            acSlug.value = act.params.slug || '';
            acSlug.addEventListener('input', function () {
              act.params.slug = acSlug.value;
              recompileFromVisual();
              commitChange();
            });
            var acAct = el('input', 'ns-input');
            acAct.type = 'text';
            acAct.placeholder = 'action';
            acAct.value = act.params.action || '';
            acAct.addEventListener('input', function () {
              act.params.action = acAct.value;
              recompileFromVisual();
              commitChange();
            });
            var wrLbl = el('label', 'ns-check');
            var wrCb = document.createElement('input');
            wrCb.type = 'checkbox';
            wrCb.checked = Boolean(act.params.write);
            wrCb.addEventListener('change', function () {
              act.params.write = wrCb.checked;
              recompileFromVisual();
              commitChange();
            });
            wrLbl.appendChild(wrCb);
            wrLbl.appendChild(document.createTextNode('Write'));
            var acArgs = el('input', 'ns-input mono');
            acArgs.type = 'text';
            acArgs.placeholder = '{"key":"val"}';
            acArgs.value = act.params.argsJson || '';
            acArgs.addEventListener('input', function () {
              act.params.argsJson = acArgs.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(acSlug);
            actRow.appendChild(acAct);
            actRow.appendChild(wrLbl);
            actRow.appendChild(acArgs);
          }

          var rmAct = el('button', 'ns-btn ns-btn-sm', '×');
          rmAct.type = 'button';
          rmAct.addEventListener('click', function () {
            rule.actions.splice(aIdx, 1);
            recompileFromVisual();
            renderBehaviourPanel();
            commitChange();
          });
          actRow.appendChild(rmAct);
          card.appendChild(actRow);
        });

        var addActBtn = el('button', 'ns-btn ns-btn-sm', '+ Add Action');
        addActBtn.type = 'button';
        addActBtn.addEventListener('click', function () {
          rule.actions.push({ type: 'hop', params: {} });
          recompileFromVisual();
          renderBehaviourPanel();
          commitChange();
        });
        card.appendChild(addActBtn);
        dom.rulesList.appendChild(card);
      } else {
        // Blocks view node card
        var node = el('div', 'ns-block-node');
        var title = 'WHEN ' + rule.trigger + (rule.triggerParam ? (' [' + rule.triggerParam + ']') : '');
        node.appendChild(el('strong', 'mono', title));
        if (rule.condition && rule.condition.type && rule.condition.type !== 'none') {
          node.appendChild(el('div', 'mono', '  IF ' + rule.condition.type));
        }
        var flow = (rule.actions || []).map(function (a) { return a.type; }).join(' → ') || '(no actions)';
        node.appendChild(el('div', 'mono', '  ↳ ' + flow));
        var btns = el('div', 'ns-rule-row');
        var editBtn = el('button', 'ns-btn ns-btn-sm', 'Edit');
        editBtn.type = 'button';
        editBtn.addEventListener('click', function () {
          state.behaviourMode = 'rules';
          renderBehaviourPanel();
        });
        btns.appendChild(editBtn);
        if (rIdx > 0) {
          var upBtn = el('button', 'ns-btn ns-btn-sm', '↑ Move Up');
          upBtn.type = 'button';
          upBtn.addEventListener('click', function () {
            var tmp = rules[rIdx - 1];
            rules[rIdx - 1] = rules[rIdx];
            rules[rIdx] = tmp;
            recompileFromVisual();
            renderBehaviourPanel();
            commitChange();
          });
          btns.appendChild(upBtn);
        }
        if (rIdx < rules.length - 1) {
          var dnBtn = el('button', 'ns-btn ns-btn-sm', '↓ Move Down');
          dnBtn.type = 'button';
          dnBtn.addEventListener('click', function () {
            var tmp = rules[rIdx + 1];
            rules[rIdx + 1] = rules[rIdx];
            rules[rIdx] = tmp;
            recompileFromVisual();
            renderBehaviourPanel();
            commitChange();
          });
          btns.appendChild(dnBtn);
        }
        var blkDelBtn = el('button', 'ns-btn ns-btn-sm ns-btn-danger', 'Delete');
        blkDelBtn.type = 'button';
        blkDelBtn.addEventListener('click', function () {
          rules.splice(rIdx, 1);
          recompileFromVisual();
          renderBehaviourPanel();
          commitChange();
        });
        btns.appendChild(blkDelBtn);
        node.appendChild(btns);
        dom.blocksView.appendChild(node);
      }
    });

    renderPermSummary();
  }

  function renderCodePanel() {
    var script = ensureCurrentScript();
    var synced = Boolean(script.visual);
    dom.codeModeBadge.textContent = synced ? 'Synced with Rules' : 'Raw JS (Custom)';
    dom.codeEditor.readOnly = synced;
    dom.detachCodeBtn.hidden = !synced;
    dom.codeEditor.value = script.source || '';

    var lintRes = Interpreter.lint(script.source || '');
    dom.codeLint.textContent = lintRes.ok
      ? 'Syntax OK (ES5 sandbox)'
      : ('Line ' + lintRes.line + ', Col ' + lintRes.col + ': ' + lintRes.error);
    dom.codeLint.classList.toggle('is-error', !lintRes.ok);

    var perms = Array.isArray(script.permissions) ? script.permissions : [];
    var cbs = document.querySelectorAll('[data-perm]');
    for (var i = 0; i < cbs.length; i++) {
      cbs[i].checked = perms.indexOf(cbs[i].getAttribute('data-perm')) !== -1;
      cbs[i].disabled = synced;
    }
    var writes = perms.filter(function (p) { return p.indexOf('apps:write:') === 0; });
    dom.permWriteInput.value = writes.join(', ');
    dom.permWriteInput.disabled = synced;
  }

  /* --------------------------- Test Console ------------------------------ */

  function appendTestLog(msg) {
    state.testLogs.push(msg);
    if (state.testLogs.length > 50) state.testLogs.shift();
    if (dom.testLog) dom.testLog.textContent = state.testLogs.join('\n');
  }

  function appendTestError(msg) {
    state.testErrors.push(msg);
    if (state.testErrors.length > 30) state.testErrors.shift();
    if (dom.testErrors) dom.testErrors.textContent = state.testErrors.join('\n');
  }

  function makeMockBridge() {
    return {
      listApps: function () { return [{ slug: 'calendar', title: 'Calendar' }, { slug: 'to-do-list', title: 'To do' }]; },
      listOpenApps: function () { return state.testOpenApps.slice(); },
      getCapabilities: function (slug) {
        if (slug === 'calendar') return [{ action: 'listEvents', write: false, description: 'Read calendar events' }];
        return [];
      },
      openApp: function (slug) {
        if (state.testOpenApps.indexOf(slug) === -1) state.testOpenApps.push(slug);
        appendTestLog('[bridge] openApp("' + slug + '")');
      },
      focusApp: function (slug) {
        appendTestLog('[bridge] focusApp("' + slug + '")');
      },
      sendToApp: function (slug, action, args) {
        appendTestLog('[bridge] sendToApp("' + slug + '", "' + action + '", ' + JSON.stringify(args || {}) + ')');
        return Promise.resolve({ ok: true, data: { events: ['Demo meeting'] } });
      }
    };
  }

  function startTestRuntime() {
    stopTestRuntime();
    state.testLogs = [];
    state.testErrors = [];
    dom.testLog.textContent = '';
    dom.testErrors.textContent = '';

    state.testRuntime = CustomNpcs.createRuntimeState();
    var mockBridge = makeMockBridge();
    var testDef = JSON.parse(JSON.stringify(state.current));
    testDef.enabled = true;
    if (testDef.script) testDef.script.enabled = true;
    state.testDef = testDef;
    var buddyId = testDef.id === 'buddy' ? 'buddy-helper' : 'buddy';
    state.testBuddyId = buddyId;

    state.testHost = NpcRuntime.createNpcScriptHost({
      bridge: mockBridge,
      customNpcsMod: CustomNpcs,
      interpreter: Interpreter,
      workerMod: WorkerMod,
      runtimeState: state.testRuntime,
      useInlineWorker: true,
      getEnv: function () { return { scale: 3, vw: 600, vh: 180, floorY: 162, riX: 80, riWidth: 48 }; },
      onCommandApplied: function (npcId, item) {
        appendTestLog('[cmd] ' + item.cmd + ' ' + JSON.stringify(item.args || {}));
      },
      onActivity: function (entry) {
        appendTestLog('[act] ' + entry.kind + (entry.target ? (' → ' + entry.target) : '') + (entry.detail ? (' (' + entry.detail + ')') : ''));
      },
      onError: function (err) {
        appendTestError('[' + err.code + '] ' + (err.line ? ('L' + err.line + ': ') : '') + err.message);
      }
    });

    var buddy = Engine.createDefaultNpcTemplate('Buddy', buddyId);
    buddy.script = null;
    state.testHost.syncDefs([testDef, buddy]);
    appendTestLog('Loaded "' + testDef.name + '" in test sandbox (buddy: ' + buddyId + ').');

    state.testLastTs = performance.now();
    function tick(ts) {
      if (state.activeTab !== 'test') { state.testRaf = null; return; }
      var dt = Math.min(0.05, Math.max(0.001, (ts - state.testLastTs) / 1000));
      state.testLastTs = ts;
      var ctx = dom.testStage.getContext('2d');
      ctx.clearRect(0, 0, 600, 180);
      ctx.fillStyle = '#161b22';
      ctx.fillRect(0, 162, 600, 18);
      CustomNpcs.stepAndDrawAll(ctx, state.testRuntime, [testDef, buddy], {
        scale: 3, vw: 600, vh: 180, floorY: 162, riX: 80, riWidth: 48
      }, dt);
      state.testHost.dispatchEvent('tick', [dt]);
      var stats = state.testHost.getStats(testDef.id);
      dom.testBudget.textContent = 'Steps: ' + (stats ? stats.steps : 0) + ' / ' + Interpreter.DEFAULT_BUDGET.maxSteps;
      state.testRaf = requestAnimationFrame(tick);
    }
    state.testRaf = requestAnimationFrame(tick);
  }

  /* --------------------------- Actions ----------------------------------- */

  function loadNpcIntoEditor(npc) {
    stopAnimPlayback();
    state.current = JSON.parse(JSON.stringify(npc));
    if (!state.current.sprite.animationMeta) state.current.sprite.animationMeta = {};
    ensureCurrentScript();
    state.selectedAnim = 'idle';
    state.selectedFrame = 0;
    state.selectedColorKey = Object.keys(state.current.sprite.palette).find(function (k) { return k !== '.'; }) || '.';
    history.reset(state.current);
    syncUndoButtons();
    renderAll();
  }

  function renderAll() {
    renderNpcList();
    renderInspector();
    renderPalette();
    renderPixelCanvas();
    renderAnimationsPanel();
    renderBehaviourPanel();
    renderCodePanel();
  }

  function switchTab(tabId) {
    if (state.activeTab === 'test' && tabId !== 'test') {
      stopTestRuntime();
    }
    if (tabId !== 'animations') {
      stopAnimPlayback();
    }
    state.activeTab = tabId;
    var tabs = document.querySelectorAll('.ns-tab');
    for (var i = 0; i < tabs.length; i++) {
      var active = tabs[i].getAttribute('data-tab') === tabId;
      tabs[i].classList.toggle('is-active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    var panels = ['sprite', 'animations', 'behaviour', 'test', 'code'];
    panels.forEach(function (p) {
      document.getElementById('ns-panel-' + p).hidden = p !== tabId;
    });
    if (tabId === 'test') startTestRuntime();
    if (tabId === 'sprite') { renderSpriteContextBar(); renderPixelCanvas(); }
    if (tabId === 'animations') renderAnimationsPanel();
    if (tabId === 'behaviour') renderBehaviourPanel();
    if (tabId === 'code') renderCodePanel();
  }

  function getCanvasCell(ev) {
    var rect = dom.pixelCanvas.getBoundingClientRect();
    var scaleX = dom.pixelCanvas.width / rect.width;
    var scaleY = dom.pixelCanvas.height / rect.height;
    var x = (ev.clientX - rect.left) * scaleX;
    var y = (ev.clientY - rect.top) * scaleY;
    var w = state.current.sprite.width;
    var h = state.current.sprite.height;
    var cellSize = Math.max(6, Math.floor(384 / Math.max(w, h)));
    return { x: Math.floor(x / cellSize), y: Math.floor(y / cellSize) };
  }

  function applyDrawPoint(pt) {
    var frame = getActiveFrame();
    if (!frame) return;
    var key = state.tool === 'eraser' ? '.' : state.selectedColorKey;
    if (state.tool === 'eyedropper') {
      var picked = Engine.getPixel(frame, pt.x, pt.y);
      state.selectedColorKey = picked;
      state.tool = picked === '.' ? 'eraser' : 'pencil';
      syncToolButtons();
      renderPalette();
      return;
    }
    if (state.tool === 'fill') {
      setActiveFrame(Engine.floodFill(frame, pt.x, pt.y, key, state.mirrorX));
      renderPixelCanvas();
      commitChange();
      return;
    }
    if (state.tool === 'pencil' || state.tool === 'eraser') {
      setActiveFrame(Engine.setPixel(frame, pt.x, pt.y, key, state.mirrorX));
      renderPixelCanvas();
    }
  }

  function syncCodePermissionsFromUi() {
    var script = ensureCurrentScript();
    if (script.visual) return;
    var perms = [];
    var cbs = document.querySelectorAll('[data-perm]');
    for (var i = 0; i < cbs.length; i++) {
      if (cbs[i].checked) perms.push(cbs[i].getAttribute('data-perm'));
    }
    var extras = dom.permWriteInput.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    extras.forEach(function (p) { if (perms.indexOf(p) === -1) perms.push(p); });
    try {
      script.permissions = CustomNpcs.validatePermissions(perms);
      renderPermSummary();
      setStatus('');
      commitChange();
    } catch (e) {
      setStatus(e.message, true);
    }
  }

  function wireEvents() {
    var tabBtns = document.querySelectorAll('.ns-tab');
    for (var ti = 0; ti < tabBtns.length; ti++) {
      tabBtns[ti].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }

    var toolBtns = document.querySelectorAll('[data-tool]');
    for (var bi = 0; bi < toolBtns.length; bi++) {
      toolBtns[bi].addEventListener('click', function () {
        var nextTool = this.getAttribute('data-tool');
        state.tool = nextTool;
        if ((nextTool === 'pencil' || nextTool === 'fill' || nextTool === 'line' || nextTool === 'rect') && state.selectedColorKey === '.') {
          var firstColor = firstOpaquePaletteKey();
          if (firstColor !== '.') {
            state.selectedColorKey = firstColor;
            renderPalette();
          }
        }
        syncToolButtons();
      });
    }

    if (dom.spriteAnimSelect) {
      dom.spriteAnimSelect.addEventListener('change', function () {
        stopAnimPlayback();
        state.selectedAnim = dom.spriteAnimSelect.value;
        state.selectedFrame = 0;
        renderAnimationsPanel();
        renderPixelCanvas();
      });
    }
    if (dom.spriteFrameSelect) {
      dom.spriteFrameSelect.addEventListener('change', function () {
        state.selectedFrame = Math.max(0, Number(dom.spriteFrameSelect.value) || 0);
        renderAnimationsPanel();
        renderPixelCanvas();
      });
    }
    if (dom.spriteAddFrameBtn) {
      dom.spriteAddFrameBtn.addEventListener('click', function () {
        var beforeLen = state.current.sprite.animations[state.selectedAnim].length;
        state.current = Engine.addFrame(state.current, state.selectedAnim);
        var afterLen = state.current.sprite.animations[state.selectedAnim].length;
        if (afterLen > beforeLen) {
          state.selectedFrame = afterLen - 1;
          renderAnimationsPanel();
          renderPixelCanvas();
          commitChange();
        } else {
          setStatus('Maximum of 12 frames per animation reached.', true);
        }
      });
    }
    if (dom.spriteOnionSkin) {
      dom.spriteOnionSkin.addEventListener('change', function () {
        state.onionSkin = dom.spriteOnionSkin.checked;
        if (dom.onionSkin) dom.onionSkin.checked = state.onionSkin;
        renderPixelCanvas();
      });
    }

    dom.pixelCanvas.addEventListener('pointerdown', function (ev) {
      var activeFr = getActiveFrame();
      if (!activeFr) return;
      var pt = getCanvasCell(ev);
      state.drawing = true;
      state.dragStart = pt;
      state.dragBaseFrame = activeFr.slice();
      applyDrawPoint(pt);
    });
    dom.pixelCanvas.addEventListener('pointermove', function (ev) {
      if (!state.drawing) return;
      var pt = getCanvasCell(ev);
      if (state.tool === 'pencil' || state.tool === 'eraser') {
        applyDrawPoint(pt);
      } else if (state.tool === 'line' && state.dragBaseFrame) {
        renderPixelCanvas(Engine.drawLine(state.dragBaseFrame, state.dragStart.x, state.dragStart.y, pt.x, pt.y, state.selectedColorKey, state.mirrorX));
      } else if (state.tool === 'rect' && state.dragBaseFrame) {
        renderPixelCanvas(Engine.drawRect(state.dragBaseFrame, state.dragStart.x, state.dragStart.y, pt.x, pt.y, state.selectedColorKey, false, state.mirrorX));
      }
    });
    window.addEventListener('pointerup', function (ev) {
      if (!state.drawing) return;
      state.drawing = false;
      if ((state.tool === 'line' || state.tool === 'rect') && state.dragBaseFrame && state.dragStart) {
        var pt = getCanvasCell(ev);
        var next = state.tool === 'line'
          ? Engine.drawLine(state.dragBaseFrame, state.dragStart.x, state.dragStart.y, pt.x, pt.y, state.selectedColorKey, state.mirrorX)
          : Engine.drawRect(state.dragBaseFrame, state.dragStart.x, state.dragStart.y, pt.x, pt.y, state.selectedColorKey, false, state.mirrorX);
        setActiveFrame(next);
        renderPixelCanvas();
        commitChange();
      } else if (state.tool === 'pencil' || state.tool === 'eraser') {
        commitChange();
      }
      state.dragBaseFrame = null;
      state.dragStart = null;
    });

    dom.mirrorX.addEventListener('change', function () { state.mirrorX = dom.mirrorX.checked; });
    dom.flipHBtn.addEventListener('click', function () { setActiveFrame(Engine.mirrorHorizontal(getActiveFrame())); renderPixelCanvas(); commitChange(); });
    dom.flipVBtn.addEventListener('click', function () { setActiveFrame(Engine.flipVertical(getActiveFrame())); renderPixelCanvas(); commitChange(); });
    dom.shiftLBtn.addEventListener('click', function () { setActiveFrame(Engine.shiftFrame(getActiveFrame(), -1, 0)); renderPixelCanvas(); commitChange(); });
    dom.shiftRBtn.addEventListener('click', function () { setActiveFrame(Engine.shiftFrame(getActiveFrame(), 1, 0)); renderPixelCanvas(); commitChange(); });
    dom.shiftUBtn.addEventListener('click', function () { setActiveFrame(Engine.shiftFrame(getActiveFrame(), 0, -1)); renderPixelCanvas(); commitChange(); });
    dom.shiftDBtn.addEventListener('click', function () { setActiveFrame(Engine.shiftFrame(getActiveFrame(), 0, 1)); renderPixelCanvas(); commitChange(); });

    dom.addColorBtn.addEventListener('click', function () {
      try {
        var res = Engine.addPaletteColor(state.current.sprite.palette, dom.colorPicker.value);
        state.current.sprite.palette = res.palette;
        state.selectedColorKey = res.key;
        renderPalette();
        commitChange();
      } catch (e) { setStatus(e.message, true); }
    });
    if (dom.updateColorBtn) {
      dom.updateColorBtn.addEventListener('click', function () {
        try {
          state.current.sprite.palette = Engine.updatePaletteColor(state.current.sprite.palette, state.selectedColorKey, dom.colorPicker.value);
          renderPalette();
          renderPixelCanvas();
          renderAnimationsPanel();
          commitChange();
        } catch (e) { setStatus(e.message, true); }
      });
    }
    if (dom.removeColorBtn) {
      dom.removeColorBtn.addEventListener('click', function () {
        if (state.selectedColorKey === '.') {
          setStatus('Cannot remove the transparent pixel key.', true);
          return;
        }
        state.current = Engine.removePaletteColorFromNpc(state.current, state.selectedColorKey);
        state.selectedColorKey = firstOpaquePaletteKey();
        renderPalette();
        renderPixelCanvas();
        renderAnimationsPanel();
        commitChange();
        setStatus('Removed palette color and cleared matching pixels.');
      });
    }

    dom.animSelect.addEventListener('change', function () {
      stopAnimPlayback();
      state.selectedAnim = dom.animSelect.value;
      state.selectedFrame = 0;
      renderAnimationsPanel();
      renderPixelCanvas();
    });
    dom.addAnimBtn.addEventListener('click', function () {
      try {
        stopAnimPlayback();
        state.current = Engine.addAnimation(state.current, dom.newAnimName.value);
        state.selectedAnim = dom.newAnimName.value.trim().toLowerCase();
        state.selectedFrame = 0;
        dom.newAnimName.value = '';
        renderAnimationsPanel();
        commitChange();
      } catch (e) { setStatus(e.message, true); }
    });
    dom.delAnimBtn.addEventListener('click', function () {
      try {
        stopAnimPlayback();
        state.current = Engine.deleteAnimation(state.current, state.selectedAnim);
        state.selectedAnim = 'idle';
        state.selectedFrame = 0;
        renderAnimationsPanel();
        commitChange();
      } catch (e) { setStatus(e.message, true); }
    });
    dom.animFps.addEventListener('input', function () {
      dom.animFpsVal.textContent = dom.animFps.value;
      state.current = Engine.setAnimationMeta(state.current, state.selectedAnim, { fps: Number(dom.animFps.value) });
      if (state.playingAnim) startAnimPlayback();
      commitChange();
    });
    dom.animLoop.addEventListener('change', function () {
      state.current = Engine.setAnimationMeta(state.current, state.selectedAnim, { loop: dom.animLoop.checked });
      commitChange();
    });
    dom.onionSkin.addEventListener('change', function () {
      state.onionSkin = dom.onionSkin.checked;
      if (dom.spriteOnionSkin) dom.spriteOnionSkin.checked = state.onionSkin;
      renderPixelCanvas();
    });
    dom.animPlayBtn.addEventListener('click', function () {
      if (state.playingAnim) stopAnimPlayback();
      else startAnimPlayback();
    });
    function applyFrameOffsetFromInputs(commit) {
      state.current = Engine.setFrameOffset(state.current, state.selectedAnim, state.selectedFrame, dom.frameDx.value, dom.frameDy.value);
      var meta = (state.current.sprite.animationMeta && state.current.sprite.animationMeta[state.selectedAnim]) || { offsets: [] };
      var off = (meta.offsets && meta.offsets[state.selectedFrame]) || { dx: 0, dy: 0 };
      var fr = getActiveFrame();
      if (fr && dom.animPreview) {
        renderFrameToCanvas(dom.animPreview, fr, state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height, off);
      }
      if (commit) commitChange();
    }
    dom.frameDx.addEventListener('input', function () { applyFrameOffsetFromInputs(false); });
    dom.frameDy.addEventListener('input', function () { applyFrameOffsetFromInputs(false); });
    dom.frameDx.addEventListener('change', function () { applyFrameOffsetFromInputs(true); });
    dom.frameDy.addEventListener('change', function () { applyFrameOffsetFromInputs(true); });
    dom.addFrameBtn.addEventListener('click', function () {
      var beforeLen = state.current.sprite.animations[state.selectedAnim].length;
      state.current = Engine.addFrame(state.current, state.selectedAnim);
      var afterLen = state.current.sprite.animations[state.selectedAnim].length;
      if (afterLen === beforeLen) return;
      state.selectedFrame = afterLen - 1;
      renderAnimationsPanel();
      renderPixelCanvas();
      commitChange();
    });
    dom.dupFrameBtn.addEventListener('click', function () {
      state.current = Engine.duplicateFrame(state.current, state.selectedAnim, state.selectedFrame);
      state.selectedFrame = Math.min(state.current.sprite.animations[state.selectedAnim].length - 1, state.selectedFrame + 1);
      renderAnimationsPanel();
      renderPixelCanvas();
      commitChange();
    });
    dom.delFrameBtn.addEventListener('click', function () {
      var beforeLen = state.current.sprite.animations[state.selectedAnim].length;
      if (beforeLen <= 1) return;
      state.current = Engine.deleteFrame(state.current, state.selectedAnim, state.selectedFrame);
      state.selectedFrame = Math.max(0, Math.min(state.selectedFrame - 1, state.current.sprite.animations[state.selectedAnim].length - 1));
      renderAnimationsPanel();
      renderPixelCanvas();
      commitChange();
    });
    dom.moveFrameLBtn.addEventListener('click', function () {
      if (state.selectedFrame <= 0) return;
      state.current = Engine.reorderFrame(state.current, state.selectedAnim, state.selectedFrame, state.selectedFrame - 1);
      state.selectedFrame -= 1;
      renderAnimationsPanel();
      commitChange();
    });
    dom.moveFrameRBtn.addEventListener('click', function () {
      var len = state.current.sprite.animations[state.selectedAnim].length;
      if (state.selectedFrame >= len - 1) return;
      state.current = Engine.reorderFrame(state.current, state.selectedAnim, state.selectedFrame, state.selectedFrame + 1);
      state.selectedFrame += 1;
      renderAnimationsPanel();
      commitChange();
    });

    dom.viewRulesBtn.addEventListener('click', function () { state.behaviourMode = 'rules'; renderBehaviourPanel(); });
    dom.viewBlocksBtn.addEventListener('click', function () { state.behaviourMode = 'blocks'; renderBehaviourPanel(); });
    if (dom.rulePresetSelect) {
      dom.rulePresetSelect.addEventListener('change', function () {
        var presetId = dom.rulePresetSelect.value;
        dom.rulePresetSelect.value = '';
        if (!presetId) return;
        var preset = Engine.RULE_PRESETS.find(function (p) { return p.id === presetId; });
        if (!preset) return;
        var script = ensureCurrentScript();
        if (!script.visual) {
          script.visual = Engine.normalizeVisualGraph({ rules: [] });
        }
        var baseIdx = script.visual.rules.length;
        preset.rules.forEach(function (r, idx) {
          var cloned = JSON.parse(JSON.stringify(r));
          cloned.id = preset.id.replace(/[^a-z0-9_]/gi, '_') + '_' + (baseIdx + idx + 1);
          cloned.enabled = true;
          script.visual.rules.push(cloned);
        });
        recompileFromVisual();
        renderBehaviourPanel();
        commitChange();
        setStatus('Added preset rules: ' + preset.title);
      });
    }
    dom.addRuleBtn.addEventListener('click', function () {
      var script = ensureCurrentScript();
      if (!script.visual) return;
      script.visual.rules.push({
        id: 'rule_' + (script.visual.rules.length + 1),
        enabled: true,
        trigger: 'click',
        triggerParam: '',
        condition: { type: 'none', params: {} },
        actions: [{ type: 'hop', params: {} }]
      });
      recompileFromVisual();
      renderBehaviourPanel();
      commitChange();
    });
    dom.scriptEnabledToggle.addEventListener('change', function () {
      ensureCurrentScript().enabled = dom.scriptEnabledToggle.checked;
      commitChange();
    });

    dom.detachCodeBtn.addEventListener('click', function () {
      var script = ensureCurrentScript();
      script.visual = null;
      renderBehaviourPanel();
      renderCodePanel();
      setStatus('Detached from visual rules. Editing raw ES5 JS.');
      commitChange();
    });
    dom.codeEditor.addEventListener('input', function () {
      var script = ensureCurrentScript();
      if (script.visual) return;
      script.source = dom.codeEditor.value;
      var lintRes = Interpreter.lint(script.source);
      dom.codeLint.textContent = lintRes.ok
        ? 'Syntax OK (ES5 sandbox)'
        : ('Line ' + lintRes.line + ', Col ' + lintRes.col + ': ' + lintRes.error);
      dom.codeLint.classList.toggle('is-error', !lintRes.ok);
      scheduleDraftSave();
    });
    dom.snippetSelect.addEventListener('change', function () {
      var id = dom.snippetSelect.value;
      if (!id) return;
      var snip = Engine.SNIPPETS.find(function (s) { return s.id === id; });
      dom.snippetSelect.value = '';
      if (!snip) return;
      var script = ensureCurrentScript();
      script.visual = null;
      script.source = snip.source;
      script.permissions = snip.permissions.slice();
      renderBehaviourPanel();
      renderCodePanel();
      renderPermSummary();
      setStatus('Inserted snippet: ' + snip.title);
      commitChange();
    });
    dom.runCodeTestBtn.addEventListener('click', function () { switchTab('test'); });

    var permCbs = document.querySelectorAll('[data-perm]');
    for (var pi = 0; pi < permCbs.length; pi++) {
      permCbs[pi].addEventListener('change', syncCodePermissionsFromUi);
    }
    dom.permWriteInput.addEventListener('change', syncCodePermissionsFromUi);

    dom.testRunBtn.addEventListener('click', startTestRuntime);
    dom.testClickBtn.addEventListener('click', function () {
      if (!state.testHost || !state.testDef || !state.testRuntime) return;
      var def = state.testDef;
      var actor = state.testRuntime.actors && state.testRuntime.actors[def.id];
      var s = Math.max(1, Math.round(3 * (def.sprite.scale || 1)));
      var cx = actor ? Math.round(actor.x + (def.sprite.width * s) / 2) : 100;
      var cy = actor ? Math.round(actor.y + (def.sprite.height * s) / 2) : 120;
      CustomNpcs.handleClick(state.testRuntime, [def], cx, cy, { scale: 3 });
      state.testHost.dispatchEvent('click', [cx, cy], def.id);
    });
    if (dom.testStage) {
      dom.testStage.addEventListener('click', function (ev) {
        if (!state.testHost || !state.testDef || !state.testRuntime) return;
        var rect = dom.testStage.getBoundingClientRect();
        var x = (ev.clientX - rect.left) * (dom.testStage.width / rect.width);
        var y = (ev.clientY - rect.top) * (dom.testStage.height / rect.height);
        var clickedId = CustomNpcs.handleClick(state.testRuntime, [state.testDef], x, y, { scale: 3 });
        if (clickedId) {
          state.testHost.dispatchEvent('click', [Math.round(x), Math.round(y)], clickedId);
        }
      });
    }
    dom.testOpenCalBtn.addEventListener('click', function () {
      if (state.testOpenApps.indexOf('calendar') === -1) state.testOpenApps.push('calendar');
      if (state.testHost) state.testHost.dispatchEvent('app:opened', ['calendar']);
    });
    dom.testCloseCalBtn.addEventListener('click', function () {
      state.testOpenApps = state.testOpenApps.filter(function (s) { return s !== 'calendar'; });
      if (state.testHost) state.testHost.dispatchEvent('app:closed', ['calendar']);
    });
    dom.testCalEventBtn.addEventListener('click', function () {
      if (state.testHost) state.testHost.dispatchEvent('app:event', ['calendar', 'reminder', { title: 'Standup in 5m' }]);
    });
    if (dom.testNpcNearBtn) {
      dom.testNpcNearBtn.addEventListener('click', function () {
        if (state.testHost && state.testDef) {
          state.testHost.dispatchEvent('npc:near', [state.testBuddyId, 60], state.testDef.id);
        }
      });
    }
    dom.testNpcMsgBtn.addEventListener('click', function () {
      if (state.testHost && state.testDef) {
        state.testHost.dispatchEvent('npc:message', [state.testBuddyId, 'hello', { text: 'Hey!' }], state.testDef.id);
      }
    });
    dom.testTimeBtn.addEventListener('click', function () {
      state.testHour = (state.testHour + 1) % 24;
      appendTestLog('[clock] ' + state.testHour + ':00');
      if (state.testHost) state.testHost.dispatchEvent('time', [state.testHour, 0]);
    });

    // Inspector bindings
    dom.propName.addEventListener('input', function () { state.current.name = dom.propName.value; scheduleDraftSave(); });
    dom.propName.addEventListener('change', function () { commitChange(); });
    dom.propId.addEventListener('input', function () { state.current.id = dom.propId.value; scheduleDraftSave(); });
    dom.propId.addEventListener('change', function () { commitChange(); });
    dom.propRole.addEventListener('input', function () { state.current.role = dom.propRole.value; scheduleDraftSave(); });
    dom.propRole.addEventListener('change', function () { commitChange(); });
    dom.propDesc.addEventListener('input', function () { state.current.description = dom.propDesc.value; scheduleDraftSave(); });
    dom.propDesc.addEventListener('change', function () { commitChange(); });
    if (dom.propDialog) {
      var syncDialogFromUi = function () {
        state.current.dialog = dom.propDialog.value
          .split(/\r?\n/)
          .map(function (line) { return line.trim(); })
          .filter(Boolean);
      };
      dom.propDialog.addEventListener('input', function () { syncDialogFromUi(); scheduleDraftSave(); });
      dom.propDialog.addEventListener('change', function () { syncDialogFromUi(); commitChange(); });
    }
    dom.propScale.addEventListener('change', function () { state.current.sprite.scale = Math.max(0.5, Math.min(2, Number(dom.propScale.value) || 1)); commitChange(); });
    dom.propEnabled.addEventListener('change', function () { state.current.enabled = dom.propEnabled.checked; commitChange(); });
    dom.resizeBtn.addEventListener('click', function () {
      var nw = Math.max(8, Math.min(48, Math.round(Number(dom.propWidth.value) || 16)));
      var nh = Math.max(8, Math.min(48, Math.round(Number(dom.propHeight.value) || 16)));
      state.current.sprite.width = nw;
      state.current.sprite.height = nh;
      Object.keys(state.current.sprite.animations).forEach(function (k) {
        state.current.sprite.animations[k] = state.current.sprite.animations[k].map(function (fr) {
          return Engine.resizeFrame(fr, nw, nh);
        });
      });
      renderPixelCanvas();
      renderAnimationsPanel();
      commitChange();
    });

    // Toolbar
    dom.newBtn.addEventListener('click', function () {
      loadNpcIntoEditor(Engine.createDefaultNpcTemplate('New Buddy ' + (state.npcs.length + 1)));
      setStatus('Created new NPC template.');
    });
    dom.undoBtn.addEventListener('click', function () {
      var prev = history.undo();
      if (prev) { state.current = prev; renderAll(); syncUndoButtons(); }
    });
    dom.redoBtn.addEventListener('click', function () {
      var next = history.redo();
      if (next) { state.current = next; renderAll(); syncUndoButtons(); }
    });
    dom.saveBtn.addEventListener('click', function () {
      try {
        var saved = CustomNpcs.upsertCustomNpc(state.current);
        state.npcs = CustomNpcs.loadCustomNpcs();
        state.current = JSON.parse(JSON.stringify(saved));
        Engine.clearDraft();
        clearDesktopPreview();
        notifyParentNpcChange();
        renderNpcList();
        setStatus('Saved "' + saved.name + '" (' + saved.id + ').');
      } catch (e) { setStatus(e.message, true); }
    });
    dom.deleteNpcBtn.addEventListener('click', function () {
      if (!state.current) return;
      clearDesktopPreview();
      state.npcs = CustomNpcs.removeCustomNpc(state.current.id);
      notifyParentNpcChange();
      loadNpcIntoEditor(state.npcs[0] || Engine.createDefaultNpcTemplate('New Buddy'));
      setStatus('Deleted NPC.');
    });
    dom.previewDesktopBtn.addEventListener('click', function () {
      if (state.desktopPreviewActive) {
        clearDesktopPreview();
        setStatus('Cleared draft preview from desktop.');
        return;
      }
      try {
        var valid = CustomNpcs.validateNpcDefinition(state.current);
        postParent({ type: 'carnsi:npc-studio-preview', detail: { def: valid } });
        state.desktopPreviewActive = true;
        dom.previewDesktopBtn.textContent = 'Stop Desktop Preview';
        setStatus('Sent draft preview to desktop.');
      } catch (e) { setStatus(e.message, true); }
    });
    var handleUnloadCleanup = function () {
      stopAnimPlayback();
      stopTestRuntime();
      clearDesktopPreview();
    };
    window.addEventListener('pagehide', handleUnloadCleanup);
    window.addEventListener('beforeunload', handleUnloadCleanup);
    dom.exportJsonBtn.addEventListener('click', function () {
      try {
        downloadFile(state.current.id + '.npc.json', CustomNpcs.serializeNpcJson(state.current), 'application/json');
        setStatus('Exported ' + state.current.id + '.npc.json');
      } catch (e) { setStatus(e.message, true); }
    });
    dom.exportJsBtn.addEventListener('click', function () {
      var src = (state.current.script && state.current.script.source) || '';
      downloadFile(state.current.id + '.npcscript.js', src, 'text/javascript');
      setStatus('Exported ' + state.current.id + '.npcscript.js');
    });
    dom.importJsonBtn.addEventListener('click', function () { dom.importJsonInput.click(); });
    dom.importJsonInput.addEventListener('change', function () {
      var file = dom.importJsonInput.files && dom.importJsonInput.files[0];
      if (!file) return;
      file.text().then(function (txt) {
        var defs = CustomNpcs.parseNpcImportJson(txt);
        var res = CustomNpcs.importCustomNpcsBatch(defs, 1);
        state.npcs = CustomNpcs.loadCustomNpcs();
        loadNpcIntoEditor(res.imported[0]);
        notifyParentNpcChange();
        var note = 'Imported ' + res.imported.length + ' NPC(s).';
        if (res.scriptsDisabledCount > 0) note += ' Scripts imported disabled for safety.';
        setStatus(note);
      }).catch(function (e) {
        setStatus(e.message || 'Import failed.', true);
      }).finally(function () {
        dom.importJsonInput.value = '';
      });
    });

    window.addEventListener('message', function (ev) {
      if (ev.source !== window.parent) return;
      var isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
      if (!isOpaque && ev.origin !== window.location.origin) return;
      if (ev && ev.data && ev.data.type === 'carnsi:npc-studio-open' && ev.data.npcId) {
        var found = state.npcs.find(function (n) { return n.id === ev.data.npcId; });
        if (found) loadNpcIntoEditor(found);
      }
    });
  }

  function registerRiApp() {
    if (!window.RiApp || typeof window.RiApp.register !== 'function') return;
    window.RiApp.register({
      list_npcs: {
        write: false,
        description: 'List all saved custom NPCs.',
        handler: function () {
          return CustomNpcs.loadCustomNpcs().map(function (n) {
            return { id: n.id, name: n.name, enabled: n.enabled, hasScript: CustomNpcs.hasScript(n) };
          });
        }
      },
      get_npc: {
        write: false,
        description: 'Get a custom NPC definition by id.',
        handler: function (args) {
          var id = String((args && args.id) || '');
          return CustomNpcs.loadCustomNpcs().find(function (n) { return n.id === id; }) || null;
        }
      },
      create_npc: {
        write: true,
        description: 'Create a new custom NPC from template.',
        handler: function (args) {
          var tpl = Engine.createDefaultNpcTemplate((args && args.name) || 'AI Buddy', args && args.id);
          var saved = CustomNpcs.upsertCustomNpc(tpl);
          state.npcs = CustomNpcs.loadCustomNpcs();
          loadNpcIntoEditor(saved);
          notifyParentNpcChange();
          return { id: saved.id, name: saved.name };
        }
      },
      set_animation: {
        write: true,
        description: 'Add or replace an animation frame set on an NPC.',
        handler: function (args) {
          var id = String((args && args.id) || (state.current && state.current.id) || '');
          var animName = String((args && args.name) || 'wave');
          var target = CustomNpcs.loadCustomNpcs().find(function (n) { return n.id === id; });
          if (!target) throw new Error('NPC not found: ' + id);
          if (!Array.isArray(args.frames) || !args.frames.length) throw new Error('frames array required');
          target.schema = 'carnsi-npc-v2';
          target.sprite.animations[animName] = args.frames;
          var saved = CustomNpcs.upsertCustomNpc(target);
          state.npcs = CustomNpcs.loadCustomNpcs();
          if (state.current && state.current.id === saved.id) loadNpcIntoEditor(saved);
          notifyParentNpcChange();
          return { id: saved.id, animation: animName };
        }
      },
      set_script: {
        write: true,
        description: 'Set ES5 script source and permissions on an NPC.',
        handler: function (args) {
          var id = String((args && args.id) || (state.current && state.current.id) || '');
          var target = CustomNpcs.loadCustomNpcs().find(function (n) { return n.id === id; });
          if (!target) throw new Error('NPC not found: ' + id);
          var source = String((args && args.source) || '');
          var lintRes = Interpreter.lint(source);
          if (!lintRes.ok) throw new Error('Script syntax error: ' + lintRes.error);
          target.schema = 'carnsi-npc-v2';
          target.script = {
            language: 'js-es5',
            source: source,
            permissions: CustomNpcs.validatePermissions(args.permissions || []),
            enabled: Boolean(args.enabled),
            visual: null
          };
          var saved = CustomNpcs.upsertCustomNpc(target);
          state.npcs = CustomNpcs.loadCustomNpcs();
          if (state.current && state.current.id === saved.id) loadNpcIntoEditor(saved);
          notifyParentNpcChange();
          return { id: saved.id, enabled: saved.script.enabled };
        }
      },
      run_test: {
        write: false,
        description: 'Lint and validate an NPC script without saving.',
        handler: function (args) {
          var source = (args && typeof args.source === 'string')
            ? args.source
            : ((state.current && state.current.script && state.current.script.source) || '');
          return Interpreter.lint(source);
        }
      }
    });
  }

  function cacheDom() {
    var ids = {
      status: 'ns-status', npcList: 'ns-npc-list', deleteNpcBtn: 'ns-delete-npc-btn',
      newBtn: 'ns-new-btn', importJsonBtn: 'ns-import-json-btn', importJsonInput: 'ns-import-json-input',
      undoBtn: 'ns-undo-btn', redoBtn: 'ns-redo-btn', previewDesktopBtn: 'ns-preview-desktop-btn',
      exportJsonBtn: 'ns-export-json-btn', exportJsBtn: 'ns-export-js-btn', saveBtn: 'ns-save-btn',
      pixelCanvas: 'ns-pixel-canvas', paletteSwatches: 'ns-palette-swatches',
      spriteAnimSelect: 'ns-sprite-anim-select', spriteFrameSelect: 'ns-sprite-frame-select',
      spriteAddFrameBtn: 'ns-sprite-add-frame-btn', spriteOnionSkin: 'ns-sprite-onion-skin',
      colorPicker: 'ns-color-picker', addColorBtn: 'ns-add-color-btn', updateColorBtn: 'ns-update-color-btn', removeColorBtn: 'ns-remove-color-btn', mirrorX: 'ns-mirror-x',
      flipHBtn: 'ns-flip-h-btn', flipVBtn: 'ns-flip-v-btn',
      shiftLBtn: 'ns-shift-l-btn', shiftRBtn: 'ns-shift-r-btn', shiftUBtn: 'ns-shift-u-btn', shiftDBtn: 'ns-shift-d-btn',
      animSelect: 'ns-anim-select', newAnimName: 'ns-new-anim-name', addAnimBtn: 'ns-add-anim-btn', delAnimBtn: 'ns-del-anim-btn',
      animFps: 'ns-anim-fps', animFpsVal: 'ns-anim-fps-val', animLoop: 'ns-anim-loop', onionSkin: 'ns-onion-skin',
      animPlayBtn: 'ns-anim-play-btn', animPreview: 'ns-anim-preview', frameDx: 'ns-frame-dx', frameDy: 'ns-frame-dy',
      addFrameBtn: 'ns-add-frame-btn', dupFrameBtn: 'ns-dup-frame-btn', delFrameBtn: 'ns-del-frame-btn',
      moveFrameLBtn: 'ns-move-frame-l-btn', moveFrameRBtn: 'ns-move-frame-r-btn', frameStrip: 'ns-frame-strip',
      viewRulesBtn: 'ns-view-rules-btn', viewBlocksBtn: 'ns-view-blocks-btn', rulePresetSelect: 'ns-rule-preset-select', appSlugsList: 'ns-app-slugs-list', addRuleBtn: 'ns-add-rule-btn',
      rulesList: 'ns-rules-list', blocksView: 'ns-blocks-view', derivedPerms: 'ns-derived-perms',
      scriptEnabledToggle: 'ns-script-enabled-toggle',
      testRunBtn: 'ns-test-run-btn', testClickBtn: 'ns-test-click-btn', testOpenCalBtn: 'ns-test-open-cal-btn',
      testCloseCalBtn: 'ns-test-close-cal-btn', testCalEventBtn: 'ns-test-cal-event-btn',
      testNpcNearBtn: 'ns-test-npc-near-btn', testNpcMsgBtn: 'ns-test-npc-msg-btn', testTimeBtn: 'ns-test-time-btn',
      testStage: 'ns-test-stage', testLog: 'ns-test-log', testErrors: 'ns-test-errors', testBudget: 'ns-test-budget',
      codeModeBadge: 'ns-code-mode-badge', detachCodeBtn: 'ns-detach-code-btn', snippetSelect: 'ns-snippet-select',
      runCodeTestBtn: 'ns-run-code-test-btn', codeEditor: 'ns-code-editor', codeLint: 'ns-code-lint', permWriteInput: 'ns-perm-write-input',
      propName: 'ns-prop-name', propId: 'ns-prop-id', propRole: 'ns-prop-role', propDesc: 'ns-prop-desc', propDialog: 'ns-prop-dialog',
      propWidth: 'ns-prop-width', propHeight: 'ns-prop-height', resizeBtn: 'ns-resize-btn',
      propScale: 'ns-prop-scale', propEnabled: 'ns-prop-enabled', featuresList: 'ns-features-list'
    };
    Object.keys(ids).forEach(function (k) { dom[k] = document.getElementById(ids[k]); });
  }

  function init() {
    cacheDom();
    Engine.SNIPPETS.forEach(function (s) {
      var o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.title + ' — ' + s.description;
      dom.snippetSelect.appendChild(o);
    });
    if (dom.rulePresetSelect) {
      Engine.RULE_PRESETS.forEach(function (p) {
        var po = document.createElement('option');
        po.value = p.id;
        po.textContent = p.title + ' — ' + p.description;
        dom.rulePresetSelect.appendChild(po);
      });
    }
    if (dom.appSlugsList) {
      Engine.KNOWN_APPS.forEach(function (slug) {
        var ao = document.createElement('option');
        ao.value = slug;
        dom.appSlugsList.appendChild(ao);
      });
    }

    state.npcs = CustomNpcs.loadCustomNpcs();
    var targetId = '';
    try {
      targetId = new URLSearchParams(window.location.search || '').get('npc') || '';
    } catch (_e) { targetId = ''; }

    var initial = targetId ? state.npcs.find(function (n) { return n.id === targetId; }) : null;
    if (!initial) {
      var draft = Engine.loadDraft();
      initial = (draft && draft.def) ? draft.def : (state.npcs[0] || Engine.createDefaultNpcTemplate('New Buddy'));
    }

    wireEvents();
    loadNpcIntoEditor(initial);
    registerRiApp();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
