/* ==========================================================================
   apps/system/mascot/ri-helper.js
   Compact dropdown menu for "Ri" (no chatbox, no Calendar bias):
     - Triggered by clicking the floating draggable "Ri" button, clicking
       the Ri pixel figure, or pressing Alt+H.
     - Lets the user open apps, trigger a climb, tidy/close windows, open
       Manager, and set Show Ri mode (Off / Occasional / Often).
   ========================================================================== */
(function (root) {
  'use strict';

  var panel = null;

  function clampPanelPosition(el, left, top) {
    var rect = el.getBoundingClientRect();
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var w = rect.width || 220;
    var h = rect.height || 180;
    return {
      left: Math.max(4, Math.min(vw - w - 4, left)),
      top: Math.max(4, Math.min(vh - h - 4, top))
    };
  }

  function makeDraggable(el, handle) {
    var drag = null;

    handle.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (ev.target && ev.target.closest && ev.target.closest('button, input, select, textarea, a')) return;
      var rect = el.getBoundingClientRect();
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      drag = {
        id: ev.pointerId,
        offsetX: ev.clientX - rect.left,
        offsetY: ev.clientY - rect.top
      };
      el.classList.add('is-dragging');
      ev.preventDefault();
    });

    root.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var pos = clampPanelPosition(el, ev.clientX - drag.offsetX, ev.clientY - drag.offsetY);
      el.style.left = Math.round(pos.left) + 'px';
      el.style.top = Math.round(pos.top) + 'px';
    });

    function endDrag(ev) {
      if (!drag || (ev && ev.pointerId !== drag.id)) return;
      drag = null;
      el.classList.remove('is-dragging');
    }

    root.addEventListener('pointerup', endDrag);
    root.addEventListener('pointercancel', endDrag);

    root.addEventListener('resize', function () {
      if (!el.style.left || !el.style.top || el.hidden) return;
      var rect = el.getBoundingClientRect();
      var pos = clampPanelPosition(el, rect.left, rect.top);
      el.style.left = Math.round(pos.left) + 'px';
      el.style.top = Math.round(pos.top) + 'px';
    });
  }

  function makeMenuBtn(label, onClick, extraClass) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ri-menu-item' + (extraClass ? ' ' + extraClass : '');
    btn.setAttribute('role', 'menuitem');
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function ensureUI() {
    if (panel) return;
    panel = document.createElement('div');
    panel.id = 'ri-helper';
    panel.className = 'ri-helper ri-dropdown';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Ri menu');
    panel.hidden = true;

    var list = document.createElement('div');
    list.className = 'ri-menu-list';

    var topRow = document.createElement('div');
    topRow.className = 'ri-menu-top-row';
    var climbBtn = makeMenuBtn('Climb now', function () {
      close();
      if (root.RCRiDirector) root.RCRiDirector.triggerClimbNow();
    }, 'ri-menu-climb');
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ri-helper-close';
    closeBtn.setAttribute('aria-label', 'Close Ri menu');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', close);
    topRow.appendChild(climbBtn);
    topRow.appendChild(closeBtn);
    list.appendChild(topRow);

    list.appendChild(makeMenuBtn('Sing karaoke', function () {
      close();
      if (root.RCRiDirector && typeof root.RCRiDirector.startKaraoke === 'function') {
        root.RCRiDirector.startKaraoke();
      }
    }));

    list.appendChild(makeMenuBtn('Share a nugget', function () {
      close();
      if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.showNextUnseen === 'function') {
        var shown = root.RCRiNuggetChat.showNextUnseen();
        if (!shown && typeof root.RCRiNuggetChat.openNuggetApp === 'function') {
          root.RCRiNuggetChat.openNuggetApp();
        }
      }
    }));

    list.appendChild(makeMenuBtn('Open Nugget', function () {
      close();
      if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.openNuggetApp === 'function') {
        root.RCRiNuggetChat.openNuggetApp();
      } else if (root.RCRiBridge) {
        root.RCRiBridge.openApp('nugget');
      }
    }));

    list.appendChild(makeMenuBtn('Tidy windows', function () {
      if (root.RCRiBridge) root.RCRiBridge.tileWindows();
      close();
    }));

    panel.appendChild(list);
    document.body.appendChild(panel);

    makeDraggable(panel, panel);

    panel.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      }
    });
  }

  function positionNearTrigger(anchorEl) {
    if (!panel || !anchorEl) return;
    var r = anchorEl.getBoundingClientRect();
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    var pw = panel.offsetWidth || 220;
    var ph = panel.offsetHeight || 220;
    var left = r.left + r.width / 2 - pw / 2;
    var top = (r.top > ph + 12) ? (r.top - ph - 8) : (r.bottom + 8);
    var pos = clampPanelPosition(panel, left, top);
    panel.style.left = Math.round(pos.left) + 'px';
    panel.style.top = Math.round(pos.top) + 'px';
  }

  function open(anchorEl) {
    if (typeof document !== 'undefined' && document.body && document.body.classList.contains('rc-auth-screen-open')) {
      return;
    }
    ensureUI();
    panel.hidden = false;
    if (anchorEl) {
      positionNearTrigger(anchorEl);
    }
  }

  function close() {
    if (panel) panel.hidden = true;
  }

  function toggle(anchorEl) {
    if (panel && !panel.hidden) close();
    else open(anchorEl);
  }

  function initDesktopBindings() {
    if (typeof document === 'undefined') return;
    if (!root.__riKeyBound) {
      root.__riKeyBound = true;
      root.addEventListener('keydown', function (ev) {
        if (ev.altKey && !ev.ctrlKey && !ev.metaKey && String(ev.key).toLowerCase() === 'h') {
          ev.preventDefault();
          toggle(document.getElementById('ri-hitbox'));
        }
      });
    }
  }

  var RiHelper = Object.freeze({
    open: open,
    close: close,
    toggle: toggle,
    initDesktopBindings: initDesktopBindings
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiHelper;
  }
  if (root) {
    root.RCRiHelper = RiHelper;
  }
})(typeof window !== 'undefined' ? window : globalThis);
