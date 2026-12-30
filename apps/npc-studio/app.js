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

    if (!hasVisual) {
      var msg = el('div', 'ns-rule-card', 'This NPC uses custom raw JavaScript (detached from visual Rules). Switch to the Code tab to edit it.');
      var reattachBtn = el('button', 'ns-btn ns-btn-sm', 'Replace with Blank Rules Graph');
      reattachBtn.type = 'button';
      reattachBtn.addEventListener('click', function () {
        script.visual = Engine.normalizeVisualGraph({ rules: [] });
        recompileFromVisual();
        renderBehaviourPanel();
        commitChange();
      });
      msg.appendChild(reattachBtn);
      dom.rulesList.appendChild(msg);
      renderPermSummary();
      return;
    }

    var rules = script.visual.rules;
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
          recompileFromVisual();
          commitChange();
        });
        head.appendChild(trigSel);

        var trigInput = el('input', 'ns-input');
        trigInput.type = 'text';
        trigInput.placeholder = 'Filter (slug, slug:event, topic)';
        trigInput.value = rule.triggerParam || '';
        trigInput.addEventListener('input', function () {
          rule.triggerParam = trigInput.value;
          recompileFromVisual();
          commitChange();
        });
        head.appendChild(trigInput);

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
          cpKey.type = 'text';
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
            recompileFromVisual();
            renderBehaviourPanel();
            commitChange();
          });
          actRow.appendChild(actSel);

          if (!act.params) act.params = {};
          if (act.type === 'say' || act.type === 'play_anim' || act.type === 'face' || act.type === 'app_open' || act.type === 'app_focus') {
            var inp = el('input', 'ns-input');
            inp.type = 'text';
            var keyMap = { say: 'text', play_anim: 'name', face: 'target', app_open: 'slug', app_focus: 'slug' };
            var pk = keyMap[act.type];
            inp.placeholder = pk;
            inp.value = act.params[pk] || '';
            inp.addEventListener('input', function () {
              act.params[pk] = inp.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(inp);
          } else if (act.type === 'move_to' || act.type === 'set_scale' || act.type === 'wait_timer') {
            var nInp = el('input', 'ns-input ns-input-num');
            nInp.type = 'number';
            var nk = act.type === 'move_to' ? 'x' : (act.type === 'set_scale' ? 'scale' : 'ms');
            nInp.value = String(act.params[nk] !== undefined ? act.params[nk] : (act.type === 'set_scale' ? 1 : (act.type === 'wait_timer' ? 1000 : 200)));
            nInp.addEventListener('input', function () {
              act.params[nk] = Number(nInp.value);
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(nInp);
          } else if (act.type === 'npc_send' || act.type === 'app_call' || act.type === 'set_var' || act.type === 'npc_broadcast') {
            var k1 = el('input', 'ns-input');
            k1.type = 'text';
            var field1 = act.type === 'npc_send' ? 'toId' : (act.type === 'app_call' ? 'slug' : (act.type === 'set_var' ? 'key' : 'topic'));
            k1.placeholder = field1;
            k1.value = act.params[field1] || '';
            k1.addEventListener('input', function () {
              act.params[field1] = k1.value;
              recompileFromVisual();
              commitChange();
            });
            var k2 = el('input', 'ns-input');
            k2.type = 'text';
            var field2 = act.type === 'npc_send' ? 'topic' : (act.type === 'app_call' ? 'action' : (act.type === 'set_var' ? 'value' : 'text'));
            k2.placeholder = field2;
            k2.value = act.params[field2] || '';
            k2.addEventListener('input', function () {
              act.params[field2] = k2.value;
              recompileFromVisual();
              commitChange();
            });
            actRow.appendChild(k1);
            actRow.appendChild(k2);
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
        var flow = (rule.actions || []).map(function (a) { return a.type; }).join(' → ') || '(no actions)';
        node.appendChild(el('div', 'mono', '  ↳ ' + flow));
        var btns = el('div', 'ns-rule-row');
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
    if (state.testHost) state.testHost.dispose();
    state.testLogs = [];
    state.testErrors = [];
    dom.testLog.textContent = '';
    dom.testErrors.textContent = '';

    state.testRuntime = CustomNpcs.createRuntimeState();
    var mockBridge = makeMockBridge();
    var testDef = JSON.parse(JSON.stringify(state.current));
    testDef.enabled = true;
    if (testDef.script) testDef.script.enabled = true;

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

    var buddy = Engine.createDefaultNpcTemplate('Buddy', 'buddy');
    buddy.script = null;
    state.testHost.syncDefs([testDef, buddy]);
    appendTestLog('Loaded "' + testDef.name + '" in test sandbox.');

    if (state.testRaf) cancelAnimationFrame(state.testRaf);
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
        state.tool = this.getAttribute('data-tool');
        syncToolButtons();
      });
    }

    dom.pixelCanvas.addEventListener('pointerdown', function (ev) {
      var pt = getCanvasCell(ev);
      state.drawing = true;
      state.dragStart = pt;
      state.dragBaseFrame = getActiveFrame().slice();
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

    dom.animSelect.addEventListener('change', function () {
      state.selectedAnim = dom.animSelect.value;
      state.selectedFrame = 0;
      renderAnimationsPanel();
      renderPixelCanvas();
    });
    dom.addAnimBtn.addEventListener('click', function () {
      try {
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
      commitChange();
    });
    dom.animLoop.addEventListener('change', function () {
      state.current = Engine.setAnimationMeta(state.current, state.selectedAnim, { loop: dom.animLoop.checked });
      commitChange();
    });
    dom.onionSkin.addEventListener('change', function () { state.onionSkin = dom.onionSkin.checked; renderPixelCanvas(); });
    dom.animPlayBtn.addEventListener('click', function () {
      state.playingAnim = !state.playingAnim;
      dom.animPlayBtn.textContent = state.playingAnim ? 'Pause' : 'Play';
      if (state.playTimer) { window.clearInterval(state.playTimer); state.playTimer = null; }
      if (state.playingAnim) {
        var meta = (state.current.sprite.animationMeta && state.current.sprite.animationMeta[state.selectedAnim]) || { fps: 3 };
        var stepIdx = 0;
        state.playTimer = window.setInterval(function () {
          var frs = state.current.sprite.animations[state.selectedAnim] || [];
          if (!frs.length) return;
          stepIdx = (stepIdx + 1) % frs.length;
          renderFrameToCanvas(dom.animPreview, frs[stepIdx], state.current.sprite.palette, state.current.sprite.width, state.current.sprite.height);
        }, Math.max(40, Math.round(1000 / (meta.fps || 3))));
      }
    });
    dom.frameDx.addEventListener('change', function () {
      state.current = Engine.setFrameOffset(state.current, state.selectedAnim, state.selectedFrame, dom.frameDx.value, dom.frameDy.value);
      commitChange();
    });
    dom.frameDy.addEventListener('change', function () {
      state.current = Engine.setFrameOffset(state.current, state.selectedAnim, state.selectedFrame, dom.frameDx.value, dom.frameDy.value);
      commitChange();
    });
    dom.addFrameBtn.addEventListener('click', function () {
      var frs = state.current.sprite.animations[state.selectedAnim];
      if (frs.length >= 12) return;
      frs.push(Engine.createEmptyFrame(state.current.sprite.width, state.current.sprite.height));
      state.selectedFrame = frs.length - 1;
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
      var frs = state.current.sprite.animations[state.selectedAnim];
      if (frs.length <= 1) return;
      frs.splice(state.selectedFrame, 1);
      state.selectedFrame = Math.max(0, state.selectedFrame - 1);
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
    dom.testClickBtn.addEventListener('click', function () { if (state.testHost) state.testHost.dispatchEvent('click', [100, 120], state.current.id); });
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
    dom.testNpcMsgBtn.addEventListener('click', function () {
      if (state.testHost) state.testHost.dispatchEvent('npc:message', ['buddy', 'hello', { text: 'Hey!' }], state.current.id);
    });
    dom.testTimeBtn.addEventListener('click', function () {
      state.testHour = (state.testHour + 1) % 24;
      appendTestLog('[clock] ' + state.testHour + ':00');
      if (state.testHost) state.testHost.dispatchEvent('time', [state.testHour, 0]);
    });

    // Inspector bindings
    dom.propName.addEventListener('input', function () { state.current.name = dom.propName.value; scheduleDraftSave(); });
    dom.propId.addEventListener('input', function () { state.current.id = dom.propId.value; scheduleDraftSave(); });
    dom.propRole.addEventListener('input', function () { state.current.role = dom.propRole.value; scheduleDraftSave(); });
    dom.propDesc.addEventListener('input', function () { state.current.description = dom.propDesc.value; scheduleDraftSave(); });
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
        notifyParentNpcChange();
        renderNpcList();
        setStatus('Saved "' + saved.name + '" (' + saved.id + ').');
      } catch (e) { setStatus(e.message, true); }
    });
    dom.deleteNpcBtn.addEventListener('click', function () {
      if (!state.current) return;
      state.npcs = CustomNpcs.removeCustomNpc(state.current.id);
      notifyParentNpcChange();
      loadNpcIntoEditor(state.npcs[0] || Engine.createDefaultNpcTemplate('New Buddy'));
      setStatus('Deleted NPC.');
    });
    dom.previewDesktopBtn.addEventListener('click', function () {
      try {
        var valid = CustomNpcs.validateNpcDefinition(state.current);
        postParent({ type: 'carnsi:npc-studio-preview', detail: { def: valid } });
        setStatus('Sent draft preview to desktop.');
      } catch (e) { setStatus(e.message, true); }
    });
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
      colorPicker: 'ns-color-picker', addColorBtn: 'ns-add-color-btn', mirrorX: 'ns-mirror-x',
      flipHBtn: 'ns-flip-h-btn', flipVBtn: 'ns-flip-v-btn',
      shiftLBtn: 'ns-shift-l-btn', shiftRBtn: 'ns-shift-r-btn', shiftUBtn: 'ns-shift-u-btn', shiftDBtn: 'ns-shift-d-btn',
      animSelect: 'ns-anim-select', newAnimName: 'ns-new-anim-name', addAnimBtn: 'ns-add-anim-btn', delAnimBtn: 'ns-del-anim-btn',
      animFps: 'ns-anim-fps', animFpsVal: 'ns-anim-fps-val', animLoop: 'ns-anim-loop', onionSkin: 'ns-onion-skin',
      animPlayBtn: 'ns-anim-play-btn', animPreview: 'ns-anim-preview', frameDx: 'ns-frame-dx', frameDy: 'ns-frame-dy',
      addFrameBtn: 'ns-add-frame-btn', dupFrameBtn: 'ns-dup-frame-btn', delFrameBtn: 'ns-del-frame-btn',
      moveFrameLBtn: 'ns-move-frame-l-btn', moveFrameRBtn: 'ns-move-frame-r-btn', frameStrip: 'ns-frame-strip',
      viewRulesBtn: 'ns-view-rules-btn', viewBlocksBtn: 'ns-view-blocks-btn', addRuleBtn: 'ns-add-rule-btn',
      rulesList: 'ns-rules-list', blocksView: 'ns-blocks-view', derivedPerms: 'ns-derived-perms',
      scriptEnabledToggle: 'ns-script-enabled-toggle',
      testRunBtn: 'ns-test-run-btn', testClickBtn: 'ns-test-click-btn', testOpenCalBtn: 'ns-test-open-cal-btn',
      testCloseCalBtn: 'ns-test-close-cal-btn', testCalEventBtn: 'ns-test-cal-event-btn',
      testNpcMsgBtn: 'ns-test-npc-msg-btn', testTimeBtn: 'ns-test-time-btn',
      testStage: 'ns-test-stage', testLog: 'ns-test-log', testErrors: 'ns-test-errors', testBudget: 'ns-test-budget',
      codeModeBadge: 'ns-code-mode-badge', detachCodeBtn: 'ns-detach-code-btn', snippetSelect: 'ns-snippet-select',
      runCodeTestBtn: 'ns-run-code-test-btn', codeEditor: 'ns-code-editor', codeLint: 'ns-code-lint', permWriteInput: 'ns-perm-write-input',
      propName: 'ns-prop-name', propId: 'ns-prop-id', propRole: 'ns-prop-role', propDesc: 'ns-prop-desc',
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
