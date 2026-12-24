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
  var appsSubmenu = null;
  var confirmCloseRow = null;
  var modeSelect = null;
  var riCanvas = null;
  var riCtx = null;
  var portraitTimer = 0;
  var portraitIdx = 0;
  var portraitPhase = 0;

  function drawHelperPortrait() {
    if (!riCtx || !root.RCRiSprites || !root.RCRiRender) return;
    riCtx.clearRect(0, 0, riCanvas.width, riCanvas.height);
    var seq = root.RCRiSprites.ANIMATIONS.wave;
    var idleSeq = root.RCRiSprites.ANIMATIONS.idle;
    var frame = (portraitIdx < 6) ? seq[portraitIdx % seq.length] : ((portraitIdx % 20 === 0) ? idleSeq[1] : idleSeq[0]);
    if (root.RCRiRender.drawHexAura) {
      root.RCRiRender.drawHexAura(riCtx, 0, 0, 2, portraitPhase);
    }
    root.RCRiRender.drawFrame(riCtx, frame, 0, 0, 2, false, 1);
  }

  function stepHelperPortrait(dt) {
    if (!panel || panel.hidden) {
      if (root.RCRiRender) root.RCRiRender.stopLoop(stepHelperPortrait);
      return;
    }
    portraitPhase += dt;
    portraitTimer += dt;
    if (portraitTimer >= 0.14) {
      portraitTimer = 0;
      portraitIdx = (portraitIdx + 1) % 40;
      drawHelperPortrait();
    }
  }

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

  function openWithChoreography(slug) {
    var bridge = root.RCRiBridge;
    var director = root.RCRiDirector;
    var icon = document.querySelector('[data-app-slug="' + slug + '"], #desktop-icon-' + slug);
    close();
    if (director && icon) {
      director.pointAtElement(icon, 500, function () {
        if (bridge) bridge.openApp(slug);
      });
    } else if (bridge) {
      bridge.openApp(slug);
    }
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

  function rebuildAppsSubmenu() {
    if (!appsSubmenu) return;
    appsSubmenu.textContent = '';
    var bridge = root.RCRiBridge;
    var apps = bridge ? bridge.listApps() : [];
    if (!apps.length) {
      var empty = document.createElement('div');
      empty.className = 'ri-menu-empty';
      empty.textContent = 'No apps discovered yet.';
      appsSubmenu.appendChild(empty);
      return;
    }
    apps.forEach(function (a) {
      appsSubmenu.appendChild(makeMenuBtn(a.title || a.slug, function () {
        openWithChoreography(a.slug);
      }, 'ri-menu-subitem'));
    });
  }

  function ensureUI() {
    if (panel) return;
    panel = document.createElement('div');
    panel.id = 'ri-helper';
    panel.className = 'ri-helper ri-dropdown';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'Ri menu');
    panel.hidden = true;

    var header = document.createElement('div');
    header.className = 'ri-helper-header';
    var titleWrap = document.createElement('span');
    titleWrap.className = 'ri-helper-title';
    riCanvas = document.createElement('canvas');
    riCanvas.className = 'ri-helper-canvas';
    riCanvas.width = 48;
    riCanvas.height = 64;
    riCanvas.setAttribute('aria-hidden', 'true');
    var nameSpan = document.createElement('span');
    nameSpan.textContent = 'Ri';
    titleWrap.appendChild(riCanvas);
    titleWrap.appendChild(nameSpan);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ri-helper-close';
    closeBtn.setAttribute('aria-label', 'Close Ri menu');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', close);
    header.appendChild(titleWrap);
    header.appendChild(closeBtn);

    var list = document.createElement('div');
    list.className = 'ri-menu-list';

    var appsToggle = makeMenuBtn('Open App ▸', function () {
      var willShow = appsSubmenu.hidden;
      if (willShow) rebuildAppsSubmenu();
      appsSubmenu.hidden = !willShow;
      appsToggle.textContent = willShow ? 'Open App ▾' : 'Open App ▸';
    });

    appsSubmenu = document.createElement('div');
    appsSubmenu.className = 'ri-menu-submenu';
    appsSubmenu.hidden = true;

    list.appendChild(appsToggle);
    list.appendChild(appsSubmenu);

    list.appendChild(makeMenuBtn('Climb now', function () {
      if (root.RCRiDirector) root.RCRiDirector.triggerClimbNow();
      close();
    }));

    list.appendChild(makeMenuBtn('Tidy windows', function () {
      if (root.RCRiBridge) root.RCRiBridge.tileWindows();
      close();
    }));

    list.appendChild(makeMenuBtn('Manager', function () {
      if (root.RCRiBridge) root.RCRiBridge.openManager();
      close();
    }));

    var closeAllBtn = makeMenuBtn('Close all windows', function () {
      confirmCloseRow.hidden = !confirmCloseRow.hidden;
    });
    confirmCloseRow = document.createElement('div');
    confirmCloseRow.className = 'ri-menu-confirm';
    confirmCloseRow.hidden = true;
    confirmCloseRow.appendChild(makeMenuBtn('Confirm close all', function () {
      if (root.RCRiBridge) root.RCRiBridge.closeAllApps();
      confirmCloseRow.hidden = true;
      close();
    }, 'is-danger'));
    confirmCloseRow.appendChild(makeMenuBtn('Cancel', function () {
      confirmCloseRow.hidden = true;
    }));
    list.appendChild(closeAllBtn);
    list.appendChild(confirmCloseRow);

    var settings = document.createElement('div');
    settings.className = 'ri-helper-settings';
    var lbl = document.createElement('label');
    lbl.textContent = 'Show Ri: ';
    lbl.htmlFor = 'ri-show-mode-select';
    modeSelect = document.createElement('select');
    modeSelect.id = 'ri-show-mode-select';
    modeSelect.className = 'ri-helper-select';
    [['off', 'Off'], ['occasional', 'Occasional'], ['often', 'Often']].forEach(function (pair) {
      var opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      modeSelect.appendChild(opt);
    });
    modeSelect.addEventListener('change', function () {
      if (root.RCRiDirector) root.RCRiDirector.setShowMode(modeSelect.value);
    });
    settings.appendChild(lbl);
    settings.appendChild(modeSelect);

    panel.appendChild(header);
    panel.appendChild(list);
    panel.appendChild(settings);
    document.body.appendChild(panel);

    makeDraggable(panel, panel);

    panel.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      }
    });

    riCtx = riCanvas.getContext('2d');
    drawHelperPortrait();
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
    ensureUI();
    if (modeSelect && root.RCRiDirector) {
      modeSelect.value = root.RCRiDirector.getShowMode();
    }
    confirmCloseRow.hidden = true;
    panel.hidden = false;
    if (anchorEl) {
      positionNearTrigger(anchorEl);
    }
    portraitIdx = 0;
    portraitTimer = 0;
    drawHelperPortrait();
    if (root.RCRiRender && !root.RCRiRender.prefersReducedMotion()) {
      root.RCRiRender.startLoop(stepHelperPortrait);
    }
  }

  function close() {
    if (panel) panel.hidden = true;
    if (root.RCRiRender) root.RCRiRender.stopLoop(stepHelperPortrait);
  }

  function toggle(anchorEl) {
    if (panel && !panel.hidden) close();
    else open(anchorEl);
  }

  function makeFloatingButton(btn) {
    if (!btn || btn.__riFloating) return;
    btn.__riFloating = true;
    if (btn.parentNode !== document.body) {
      document.body.appendChild(btn);
    }
    var drag = null;
    var suppressClick = false;

    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      var rect = btn.getBoundingClientRect();
      btn.style.left = rect.left + 'px';
      btn.style.top = rect.top + 'px';
      btn.style.right = 'auto';
      btn.style.bottom = 'auto';
      drag = {
        id: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        offsetX: ev.clientX - rect.left,
        offsetY: ev.clientY - rect.top,
        moved: false
      };
      btn.classList.add('is-dragging');
      ev.preventDefault();
    });

    root.addEventListener('pointermove', function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) >= 5) {
        drag.moved = true;
      }
      var pos = clampPanelPosition(btn, ev.clientX - drag.offsetX, ev.clientY - drag.offsetY);
      btn.style.left = Math.round(pos.left) + 'px';
      btn.style.top = Math.round(pos.top) + 'px';
    });

    function endDrag(ev) {
      if (!drag || (ev && ev.pointerId !== drag.id)) return;
      suppressClick = drag.moved;
      drag = null;
      btn.classList.remove('is-dragging');
    }

    root.addEventListener('pointerup', endDrag);
    root.addEventListener('pointercancel', endDrag);

    btn.addEventListener('click', function (ev) {
      if (suppressClick) {
        suppressClick = false;
        ev.preventDefault();
        return;
      }
      toggle(btn);
    });

    root.addEventListener('resize', function () {
      if (!btn.style.left || !btn.style.top) return;
      var rect = btn.getBoundingClientRect();
      var pos = clampPanelPosition(btn, rect.left, rect.top);
      btn.style.left = Math.round(pos.left) + 'px';
      btn.style.top = Math.round(pos.top) + 'px';
    });
  }

  function initDesktopBindings() {
    if (typeof document === 'undefined') return;
    var tbBtn = document.getElementById('ri-taskbar-btn');
    if (tbBtn && !tbBtn.__riBound) {
      tbBtn.__riBound = true;
      makeFloatingButton(tbBtn);
    }
    if (!root.__riKeyBound) {
      root.__riKeyBound = true;
      root.addEventListener('keydown', function (ev) {
        if (ev.altKey && !ev.ctrlKey && !ev.metaKey && String(ev.key).toLowerCase() === 'h') {
          ev.preventDefault();
          toggle(document.getElementById('ri-taskbar-btn'));
        }
      });
    }
    root.addEventListener('carnsi:ri-mode-changed', function (ev) {
      if (modeSelect && ev && ev.detail && ev.detail.mode) {
        modeSelect.value = ev.detail.mode;
      }
    });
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
