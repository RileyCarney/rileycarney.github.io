/* ==========================================================================
   apps/system/mascot/ri-memory-chat.js
   Accessible dialogue, consent checklist, and rule-based analysis bubble
   for the "Memory" NPC. All data-derived text uses textContent (no innerHTML).
   Exports window.RCRiMemoryChat.
   ========================================================================== */
(function (root) {
  'use strict';

  var bubble = null;
  var anchorEl = null;
  var followRaf = 0;
  var view = 'menu'; // 'menu' | 'consent' | 'result' | 'loading'
  var lastResult = null;
  var onStateChange = null;
  var reqSeq = 0;

  var ENCOUNTER_LINES = Object.freeze([
    { ri: 'Beep boop. Any new data?', memory: 'Always! Come check the chart.' },
    { ri: 'Nice floating look!', memory: 'Thanks, Ri! Ready for a climb?' },
    { ri: 'What are we tracking?', memory: 'Little things. Want a quick recap?' }
  ]);

  var LINES = Object.freeze({
    idle: [
      'Ready to check in on your data?'
    ],
    bye: 'See you soon!'
  });

  var QUICK_BUTTONS = Object.freeze([
    { intent: 'overview', label: 'Daily briefing', sources: null },
    { intent: 'agenda', label: 'My calendar', sources: ['calendar'] },
    { intent: 'tasks', label: 'My tasks', sources: ['todo', 'todo-vault'] },
    { intent: 'travel', label: 'Travel', sources: ['travel'] },
    { intent: 'usage', label: 'App usage', sources: ['usage'] },
    { intent: 'nuggets', label: 'Nuggets', sources: ['nuggets'] }
  ]);

  function notify(state) {
    if (typeof onStateChange === 'function') {
      try { onStateChange(state); } catch (_e) {}
    }
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function positionNearAnchor() {
    if (!bubble || bubble.hidden) return;
    if (view === 'consent') {
      bubble.style.left = '';
      bubble.style.top = '';
      return;
    }
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var bw = bubble.offsetWidth || 300;
    var bh = bubble.offsetHeight || 220;

    if (!anchorEl || anchorEl.hidden) {
      bubble.style.left = Math.round(Math.max(8, vw - bw - 18)) + 'px';
      bubble.style.top = Math.round(Math.max(8, vh - bh - 56)) + 'px';
      return;
    }

    var r = anchorEl.getBoundingClientRect();
    var left = r.left + r.width / 2 - bw / 2;
    var top = r.top - bh - 12;
    if (top < 8) top = r.bottom + 12;
    left = clamp(left, 8, Math.max(8, vw - bw - 8));
    top = clamp(top, 8, Math.max(8, vh - bh - 44));

    bubble.style.left = Math.round(left) + 'px';
    bubble.style.top = Math.round(top) + 'px';
  }

  function startFollow() {
    if (followRaf) return;
    var tick = function () {
      if (!bubble || bubble.hidden) {
        followRaf = 0;
        return;
      }
      positionNearAnchor();
      followRaf = root.requestAnimationFrame(tick);
    };
    followRaf = root.requestAnimationFrame(tick);
  }

  function stopFollow() {
    if (followRaf) {
      root.cancelAnimationFrame(followRaf);
      followRaf = 0;
    }
  }

  function ensureBubble() {
    if (bubble) return bubble;
    bubble = document.createElement('div');
    bubble.id = 'ri-memory-bubble';
    bubble.className = 'ri-memory-bubble';
    bubble.setAttribute('role', 'dialog');
    bubble.setAttribute('aria-label', 'Memory');
    bubble.hidden = true;
    document.body.appendChild(bubble);

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && bubble && !bubble.hidden) {
        ev.preventDefault();
        hide();
      }
    });

    document.addEventListener('pointerdown', function (ev) {
      if (!bubble || bubble.hidden) return;
      var t = ev.target;
      if (t && bubble.contains(t)) return;
      if (t && t.closest && t.closest('#ri-memory-hitbox, .retro-win, .retro-win-frame, .retro-taskbar, .ri-helper, .menu-dropdown')) return;
      hide();
    }, true);
    return bubble;
  }

  function makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  }

  function makeBtn(label, className, onClick) {
    var btn = makeEl('button', className, label);
    btn.type = 'button';
    btn.addEventListener('click', onClick);
    return btn;
  }

  function openApp(slug) {
    if (!slug || !root.RCRiBridge || typeof root.RCRiBridge.openApp !== 'function') return;
    try { root.RCRiBridge.openApp(slug); } catch (_e) {}
  }

  async function runIntent(intent, explicitSources) {
    var dataMod = root.RCMemoryData;
    var insMod = root.RCMemoryInsights;
    if (!dataMod || !insMod) {
      lastResult = { headline: 'Memory modules are still loading.', facts: [], suggestion: null };
      view = 'result';
      render();
      return;
    }

    var prefs = dataMod.loadPrefs();
    var enabled = dataMod.getEnabled(prefs);
    var toRead = explicitSources
      ? explicitSources.filter(function (id) { return Boolean(prefs.enabled[id]); })
      : enabled;

    if (!toRead.length) {
      lastResult = {
        headline: 'That source is turned off.',
        facts: ['Enable it in "Choose what Memory can see" so I can read it.'],
        suggestion: null,
        offerConsent: true
      };
      view = 'result';
      render();
      return;
    }

    var seq = ++reqSeq;
    view = 'loading';
    render();
    notify({ talking: true, thinking: true });

    try {
      var snap = await dataMod.collect(toRead);
      if (seq !== reqSeq || !isOpen()) return;
      lastResult = insMod.answer(intent, snap, Date.now());
      view = 'result';
      notify({ talking: true, thinking: false, presenting: true });
      render();
    } catch (err) {
      if (seq !== reqSeq || !isOpen()) return;
      lastResult = {
        headline: 'Could not read that source right now.',
        facts: [err && err.message ? err.message : String(err)],
        suggestion: null
      };
      view = 'result';
      notify({ talking: false, thinking: false });
      render();
    }
  }

  function makeSettingsIcon() {
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '3');
    var path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z');
    svg.appendChild(circle);
    svg.appendChild(path);
    return svg;
  }

  function renderHeader() {
    var head = makeEl('div', 'ri-memory-head');
    head.appendChild(makeEl('span', 'ri-memory-name', 'Memory'));
    var headActions = makeEl('div', 'ri-memory-head-actions');
    var settingsBtn = makeBtn('', 'ri-memory-close ri-memory-settings', function () {
      view = 'consent';
      render();
    });
    settingsBtn.setAttribute('aria-label', 'Choose what Memory can see');
    settingsBtn.title = 'Choose what Memory can see';
    settingsBtn.appendChild(makeSettingsIcon());
    var closeBtn = makeBtn('×', 'ri-memory-close', hide);
    closeBtn.setAttribute('aria-label', 'Close Memory');
    headActions.appendChild(settingsBtn);
    headActions.appendChild(closeBtn);
    head.appendChild(headActions);
    return head;
  }

  function renderMenu(rootEl) {
    var grid = makeEl('div', 'ri-memory-grid');
    QUICK_BUTTONS.forEach(function (b) {
      grid.appendChild(makeBtn(b.label, 'ri-memory-btn', function () {
        runIntent(b.intent, b.sources);
      }));
    });
    rootEl.appendChild(grid);
  }

  function renderConsent(rootEl) {
    var dataMod = root.RCMemoryData;
    var prefs = dataMod ? dataMod.loadPrefs() : { enabled: {} };

    rootEl.appendChild(makeEl('p', 'ri-memory-text', 'Choose which local sources Memory may read (read-only, never leaves this device):'));

    var list = makeEl('div', 'ri-memory-consent-list');
    var sources = dataMod ? dataMod.SOURCES : [];
    sources.forEach(function (src) {
      var label = document.createElement('label');
      label.className = 'ri-memory-check' + (src.vault ? ' is-vault' : '');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(prefs.enabled[src.id]);
      cb.addEventListener('change', function () {
        prefs.enabled[src.id] = cb.checked;
        if (dataMod) {
          dataMod.savePrefs(prefs);
          dataMod.clearCache();
        }
      });
      label.appendChild(cb);
      label.appendChild(makeEl('span', '', src.label));
      list.appendChild(label);
    });
    rootEl.appendChild(list);

    rootEl.appendChild(makeEl(
      'p',
      'ri-memory-note',
      'Vault items are only read while unlocked inside their app. Memory never sees your passphrase.'
    ));

    var foot = makeEl('div', 'ri-memory-foot');
    foot.appendChild(makeBtn('Done', 'ri-memory-btn is-primary', function () {
      view = 'menu';
      render();
    }));
    rootEl.appendChild(foot);
  }

  function renderResult(rootEl) {
    var r = lastResult || { headline: 'All done.', facts: [] };
    var card = makeEl('div', 'ri-memory-card');
    card.appendChild(makeEl('h3', 'ri-memory-headline', r.headline));
    if (Array.isArray(r.facts) && r.facts.length) {
      var ul = makeEl('ul', 'ri-memory-facts');
      r.facts.forEach(function (f) {
        ul.appendChild(makeEl('li', '', f));
      });
      card.appendChild(ul);
    }
    rootEl.appendChild(card);

    var actions = makeEl('div', 'ri-memory-foot');
    if (r.suggestion && r.suggestion.app) {
      actions.appendChild(makeBtn(r.suggestion.label, 'ri-memory-btn is-primary', function () {
        openApp(r.suggestion.app);
      }));
    }
    if (r.offerConsent) {
      actions.appendChild(makeBtn('Permissions', 'ri-memory-btn is-primary', function () {
        view = 'consent';
        render();
      }));
    }
    actions.appendChild(makeBtn('Back', 'ri-memory-btn', function () {
      view = 'menu';
      render();
    }));
    rootEl.appendChild(actions);
  }

  function render() {
    var el = ensureBubble();
    el.classList.toggle('is-consent', view === 'consent');
    el.textContent = '';
    el.appendChild(renderHeader());
    if (view === 'consent') renderConsent(el);
    else if (view === 'loading') el.appendChild(makeEl('p', 'ri-memory-text', 'Looking through your data…'));
    else if (view === 'result') renderResult(el);
    else renderMenu(el);
    positionNearAnchor();
  }

  function open(anchor) {
    reqSeq += 1;
    anchorEl = anchor || document.getElementById('ri-memory-hitbox');
    var el = ensureBubble();
    el.hidden = false;
    view = 'menu';
    render();
    startFollow();
    notify({ talking: true, thinking: false });
  }

  function hide() {
    reqSeq += 1;
    if (bubble) bubble.hidden = true;
    stopFollow();
    notify({ talking: false, thinking: false });
  }

  function isOpen() {
    return Boolean(bubble && !bubble.hidden);
  }

  function clearSession() {
    reqSeq += 1;
    hide();
    lastResult = null;
    if (root.RCMemoryData && typeof root.RCMemoryData.clearCache === 'function') {
      root.RCMemoryData.clearCache();
    }
  }

  function setStateListener(fn) {
    onStateChange = typeof fn === 'function' ? fn : null;
  }

  var RiMemoryChat = Object.freeze({
    open: open,
    hide: hide,
    isOpen: isOpen,
    clearSession: clearSession,
    setStateListener: setStateListener,
    LINES: LINES,
    ENCOUNTER_LINES: ENCOUNTER_LINES
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiMemoryChat;
  }
  if (root) {
    root.RCRiMemoryChat = RiMemoryChat;
  }
})(typeof window !== 'undefined' ? window : globalThis);
