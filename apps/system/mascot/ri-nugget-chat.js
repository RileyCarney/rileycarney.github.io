/* ==========================================================================
   apps/system/mascot/ri-nugget-chat.js
   Speech bubble that pops up near "Ri" with a nugget's short chat text and
   a "Read more" button to expand the full nugget details. Never shows the
   same nugget twice.
   ========================================================================== */
(function (root) {
  'use strict';

  var AUTO_DISMISS_MS = 14000;
  var bubble = null;
  var currentNugget = null;
  var expanded = false;
  var dismissTimer = null;
  var followRaf = 0;

  function clearDismissTimer() {
    if (dismissTimer) {
      root.clearTimeout(dismissTimer);
      dismissTimer = null;
    }
  }

  function scheduleDismiss() {
    clearDismissTimer();
    if (expanded || !bubble || bubble.hidden) return;
    dismissTimer = root.setTimeout(function () {
      if (!expanded) hide();
    }, AUTO_DISMISS_MS);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function positionNearRi() {
    if (!bubble || bubble.hidden) return;
    var anchor = document.getElementById('ri-hitbox');
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var bw = bubble.offsetWidth || 280;
    var bh = bubble.offsetHeight || 110;

    if (!anchor || anchor.hidden) {
      bubble.style.left = Math.round(Math.max(8, vw - bw - 18)) + 'px';
      bubble.style.top = Math.round(Math.max(8, vh - bh - 56)) + 'px';
      return;
    }

    var r = anchor.getBoundingClientRect();
    var left = r.left + r.width / 2 - bw / 2;
    var top = r.top - bh - 12;
    if (top < 8) {
      top = r.bottom + 12;
    }
    left = clamp(left, 8, Math.max(8, vw - bw - 8));
    top = clamp(top, 8, Math.max(8, vh - bh - 40));

    bubble.style.left = Math.round(left) + 'px';
    bubble.style.top = Math.round(top) + 'px';
  }

  function openNuggetApp(nuggetId) {
    var bridge = root.RCRiBridge;
    if (!bridge) return;
    try {
      bridge.openApp('nugget');
      if (nuggetId && typeof bridge.waitForCapability === 'function') {
        bridge.waitForCapability('nugget', 'focusNugget', 3500).then(function (ready) {
          if (ready && typeof bridge.sendToApp === 'function') {
            bridge.sendToApp('nugget', 'focusNugget', { id: nuggetId });
          }
        });
      }
    } catch (_e) { /* ignore if app registry not ready */ }
  }

  function ensureBubble() {
    if (bubble) return bubble;
    bubble = document.createElement('aside');
    bubble.id = 'ri-nugget-bubble';
    bubble.className = 'ri-nugget-bubble';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');
    bubble.setAttribute('aria-label', 'Ri nugget');
    bubble.hidden = true;

    bubble.addEventListener('pointerenter', clearDismissTimer);
    bubble.addEventListener('pointerleave', scheduleDismiss);
    bubble.addEventListener('focusin', clearDismissTimer);
    bubble.addEventListener('focusout', scheduleDismiss);
    bubble.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        hide();
      }
    });

    document.body.appendChild(bubble);
    root.addEventListener('resize', positionNearRi);
    return bubble;
  }

  var CATEGORY_ICON_PATHS = {
    'Computer History': 'M2 3h12v8H2V3zm1 1v6h10V4H3zm3 8h4v1h2v1H4v-1h2v-1z',
    'Mathematics': 'M3 2h10v2H6l4 4-4 4h7v2H3v-1.5L7.5 8 3 3.5V2z',
    'Puzzles': 'M6 2a2 2 0 0 1 4 0h3v3a2 2 0 0 0 0 4v4H9a2 2 0 0 1-4 0H2V9a2 2 0 0 0 0-4V2h4z',
    'Algorithms': 'M2 3h4v4H2V3zm8 0h4v4h-4V3zM6 5h4v1H6V5zM7.5 7h1v3h-1V7zM5 10h6v4H5v-4z'
  };

  function createCategoryIcon(category) {
    var pathData = CATEGORY_ICON_PATHS[category];
    if (!pathData) return null;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', category);
    svg.style.display = 'inline-block';
    svg.style.verticalAlign = '-2px';
    var title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = category;
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(title);
    svg.appendChild(path);
    return svg;
  }

  function render() {
    if (!bubble || !currentNugget) return;
    bubble.textContent = '';
    bubble.classList.toggle('is-expanded', expanded);

    var head = document.createElement('div');
    head.className = 'ri-nugget-head';

    var label = document.createElement('span');
    label.className = 'ri-nugget-label';
    if (expanded) {
      label.textContent = 'Ri · ';
      label.title = currentNugget.category;
      var catIcon = createCategoryIcon(currentNugget.category);
      if (catIcon) {
        label.appendChild(catIcon);
      } else {
        label.textContent = 'Ri · ' + currentNugget.category;
      }
    } else {
      label.textContent = 'Ri · Nugget';
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ri-nugget-close';
    closeBtn.setAttribute('aria-label', 'Dismiss nugget');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', hide);

    head.appendChild(label);
    head.appendChild(closeBtn);
    bubble.appendChild(head);

    if (expanded) {
      var title = document.createElement('h3');
      title.className = 'ri-nugget-title';
      title.textContent = currentNugget.title;
      bubble.appendChild(title);
    }

    var text = document.createElement('p');
    text.className = 'ri-nugget-text';
    text.textContent = expanded ? currentNugget.detail : currentNugget.summary;
    bubble.appendChild(text);

    var actions = document.createElement('div');
    actions.className = 'ri-nugget-actions';

    var expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'ri-nugget-btn ri-nugget-btn-primary';
    expandBtn.textContent = expanded ? 'Show less' : 'Read more';
    expandBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    expandBtn.addEventListener('click', function () {
      expanded = !expanded;
      render();
      positionNearRi();
      if (expanded) {
        clearDismissTimer();
      } else {
        scheduleDismiss();
      }
    });
    actions.appendChild(expandBtn);

    if (expanded) {
      var openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'ri-nugget-btn';
      openBtn.textContent = 'All nuggets';
      openBtn.addEventListener('click', function () {
        var id = currentNugget ? currentNugget.id : null;
        hide();
        openNuggetApp(id);
      });
      actions.appendChild(openBtn);
    }

    bubble.appendChild(actions);
    positionNearRi();
  }

  function startFollow() {
    stopFollow();
    function tick() {
      if (!bubble || bubble.hidden) {
        followRaf = 0;
        return;
      }
      positionNearRi();
      followRaf = root.requestAnimationFrame(tick);
    }
    if (typeof root.requestAnimationFrame === 'function') {
      followRaf = root.requestAnimationFrame(tick);
    }
  }

  function stopFollow() {
    if (followRaf && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(followRaf);
    }
    followRaf = 0;
  }

  function hasOpenAppWindow() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return false;
    var wins = document.querySelectorAll('.retro-win-frame:not(.is-closed):not(.is-minimized), .app-win-frame:not(.is-closed):not(.is-minimized)');
    for (var i = 0; i < wins.length; i++) {
      var w = wins[i];
      if (w.hidden || (w.classList && (w.classList.contains('is-closed') || w.classList.contains('is-minimized') || w.classList.contains('is-restoring-hidden')))) {
        continue;
      }
      var cs = (root && typeof root.getComputedStyle === 'function') ? root.getComputedStyle(w) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
      var wr = typeof w.getBoundingClientRect === 'function' ? w.getBoundingClientRect() : null;
      if (wr && wr.width <= 0 && wr.height <= 0) continue;
      return true;
    }
    return false;
  }

  function showNugget(nugget, opts) {
    if (!nugget || !nugget.id) return false;
    if (hasOpenAppWindow()) return false;
    var o = opts || {};
    var nuggets = root.RCRiNuggets;
    // Never show the same nugget more than once
    if (nuggets && typeof nuggets.isSeen === 'function' && nuggets.isSeen(nugget.id)) {
      return false;
    }
    if (nuggets && typeof nuggets.markSeen === 'function') {
      nuggets.markSeen(nugget.id, o.timestamp);
    }

    currentNugget = nugget;
    expanded = Boolean(o.expanded);
    var el = ensureBubble();
    el.hidden = false;
    render();
    startFollow();
    if (!expanded) scheduleDismiss();
    else clearDismissTimer();
    return true;
  }

  function showNextUnseen(opts) {
    var nuggets = root.RCRiNuggets;
    if (!nuggets || typeof nuggets.pickNextUnseen !== 'function') return null;
    var next = nuggets.pickNextUnseen();
    if (!next) return null;
    var shown = showNugget(next, opts);
    return shown ? next : null;
  }

  function hide() {
    clearDismissTimer();
    stopFollow();
    if (bubble) bubble.hidden = true;
    currentNugget = null;
    expanded = false;
  }

  function isOpen() {
    return Boolean(bubble && !bubble.hidden);
  }

  var RiNuggetChat = Object.freeze({
    showNugget: showNugget,
    showNextUnseen: showNextUnseen,
    hide: hide,
    isOpen: isOpen,
    openNuggetApp: openNuggetApp
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiNuggetChat;
  }
  if (root) {
    root.RCRiNuggetChat = RiNuggetChat;
  }
})(typeof window !== 'undefined' ? window : globalThis);
