(function () {
  'use strict';
  var CC = window.CarnsiCalendar;
  var THEME_VARS = [
    '--d-bg', '--d-surface', '--d-surface2', '--d-text', '--d-muted',
    '--d-accent', '--d-accent2', '--d-border',
    '--d-font-head', '--d-font-body', '--d-font-mono',
    '--d-radius', '--d-shadow', '--d-border-w'
  ];
  var PALETTE_STORAGE_KEY = 'carnsi_apps_custom_palette_v1';
  var DEFAULT_PALETTE = {
    '--d-bg': '#ffffff',
    '--d-surface': '#ffffff',
    '--d-surface2': '#f0f0f0',
    '--d-text': '#000000',
    '--d-muted': '#555555',
    '--d-accent': '#0000ee',
    '--d-accent2': '#800080',
    '--d-border': '#808080'
  };

  function initThemeSync() {
    var dst = document.documentElement;
    if (!dst) return;

    function applyFromStorage() {
      var parsed = null;
      try {
        var raw = window.localStorage.getItem(PALETTE_STORAGE_KEY);
        if (raw) {
          var obj = JSON.parse(raw);
          if (obj && typeof obj === 'object') parsed = obj;
        }
      } catch (_e) { /* ignore storage errors */ }

      THEME_VARS.forEach(function (name) {
        var val = '';
        if (parsed && typeof parsed[name] === 'string' && parsed[name].trim()) {
          val = parsed[name].trim();
        } else if (Object.prototype.hasOwnProperty.call(DEFAULT_PALETTE, name)) {
          val = DEFAULT_PALETTE[name];
        }
        if (val) dst.style.setProperty(name, val);
        else dst.style.removeProperty(name);
      });

      var styleName = (parsed && typeof parsed.style === 'string' && parsed.style.trim())
        ? parsed.style.trim()
        : 'classic';
      dst.setAttribute('data-app-style', styleName);
      dst.removeAttribute('data-app-fx');
    }

    if (window.parent && window.parent !== window) {
      try {
        var pDoc = window.parent.document;
        var fe = window.frameElement;
        var mobileContainer = (fe && typeof fe.closest === 'function')
          ? fe.closest('#mobile-app-screen, .phone-sim-screen')
          : null;
        var isMobile = !!mobileContainer;
        var src = isMobile ? mobileContainer : (pDoc && pDoc.documentElement);
        if (src) {
          var styleAttr = isMobile ? 'data-mobile-style' : 'data-app-style';
          var fxAttr = isMobile ? 'data-mobile-fx' : 'data-app-fx';
          var initialCs = window.parent.getComputedStyle(src);
          if (initialCs && initialCs.getPropertyValue('--d-surface').trim()) {
            var syncFromParent = function () {
              try {
                var cs = window.parent.getComputedStyle(src);
                THEME_VARS.forEach(function (name) {
                  var val = cs.getPropertyValue(name).trim();
                  if (val) dst.style.setProperty(name, val);
                  else dst.style.removeProperty(name);
                });
                var appStyle = src.getAttribute(styleAttr);
                if (appStyle) dst.setAttribute('data-app-style', appStyle);
                else dst.removeAttribute('data-app-style');
                var appFx = src.getAttribute(fxAttr);
                if (appFx) dst.setAttribute('data-app-fx', appFx);
                else dst.removeAttribute('data-app-fx');
              } catch (_err) { /* ignore detached/cross-origin errors */ }
            };
            syncFromParent();
            if (window.MutationObserver) {
              var parentObserver = new window.MutationObserver(syncFromParent);
              parentObserver.observe(src, {
                attributes: true,
                attributeFilter: ['style', styleAttr, fxAttr]
              });
              var disconnectObserver = function () {
                parentObserver.disconnect();
              };
              window.addEventListener('pagehide', disconnectObserver);
              window.addEventListener('unload', disconnectObserver);
            }
            return;
          }
        }
      } catch (_e) { /* cross-origin or inaccessible parent; fall back to storage */ }
    }

    applyFromStorage();
    window.addEventListener('storage', function (ev) {
      if (ev.key === PALETTE_STORAGE_KEY || ev.key === null) {
        applyFromStorage();
      }
    });
  }

  var q = new URLSearchParams(location.search).get('date') || '';
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q);
  var cur = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();

  var title = document.getElementById('day-title');
  var sub = document.getElementById('day-sub');
  var alldayBox = document.getElementById('day-allday');
  var list = document.getElementById('day-list');
  var minimap = document.getElementById('day-minimap');
  var mmCtx = minimap && minimap.getContext ? minimap.getContext('2d') : null;
  var mmRaf = 0;
  var mmDragging = false;
  var mmDragOffsetY = 0;

  var modal = document.getElementById('ev-modal');
  var modalTitle = document.getElementById('ev-modal-title');
  var form = document.getElementById('ev-form');
  var fTitle = document.getElementById('ev-title');
  var fDate = document.getElementById('ev-date');
  var fAllDay = document.getElementById('ev-allday');
  var fStart = document.getElementById('ev-start');
  var fEnd = document.getElementById('ev-end');
  var fLocation = document.getElementById('ev-location');
  var fDetail = document.getElementById('ev-detail');
  var fError = document.getElementById('ev-error');
  var btnDelete = document.getElementById('ev-delete');

  var editingId = null;
  var lastFocus = null;

  function key(d) { return CC.ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }

  function showError(msg) {
    if (!msg) {
      fError.hidden = true;
      fError.textContent = '';
    } else {
      fError.textContent = msg;
      fError.hidden = false;
    }
  }

  function syncAllDay() {
    var off = !!fAllDay.checked;
    fStart.disabled = off;
    fEnd.disabled = off;
  }

  function openModal(opts) {
    lastFocus = document.activeElement;
    editingId = opts.id || null;
    modalTitle.textContent = editingId ? 'Edit Event' : 'New Event';
    fTitle.value = opts.title || '';
    fDate.value = opts.date || key(cur);
    fAllDay.checked = !!opts.allDay;
    var s = typeof opts.startMin === 'number' ? opts.startMin : 0;
    var e = typeof opts.endMin === 'number' ? opts.endMin : Math.min(s + 30, 1439);
    fStart.value = CC.fmt24(s);
    fEnd.value = CC.fmt24(e);
    fLocation.value = opts.location || '';
    fDetail.value = opts.detail || '';
    btnDelete.hidden = !editingId;
    syncAllDay();
    showError('');
    modal.hidden = false;
    setTimeout(function () { fTitle.focus(); }, 0);
  }

  function closeModal() {
    modal.hidden = true;
    editingId = null;
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  function renderAllDay(items) {
    alldayBox.textContent = '';
    if (!items.length) return;
    var h = document.createElement('h2');
    h.textContent = 'All-day / Unscheduled';
    alldayBox.appendChild(h);
    items.forEach(function (e) {
      var row = document.createElement('div');
      row.className = 'cal-item cal-' + e.kind + (e.editable ? ' is-editable' : '');
      if (e.editable) {
        row.setAttribute('role', 'button');
        row.setAttribute('tabindex', '0');
        var openEdit = function () {
          openModal({
            id: e.id, date: e.date, allDay: true,
            title: e.title, location: e.location, detail: e.rawDetail
          });
        };
        row.addEventListener('click', openEdit);
        row.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openEdit(); }
        });
      }
      var t = document.createElement('span');
      t.className = 'cal-time';
      t.textContent = e.time;
      var b = document.createElement('div');
      b.className = 'cal-item-body';
      var n = document.createElement('strong');
      n.textContent = e.title;
      b.appendChild(n);
      if (e.detail) {
        var d = document.createElement('div');
        d.className = 'cal-detail';
        d.textContent = e.detail;
        b.appendChild(d);
      }
      row.appendChild(t);
      row.appendChild(b);
      alldayBox.appendChild(row);
    });
  }

  function render() {
    var todayKey = key(cur);
    title.textContent = cur.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    var events = CC.byDate()[todayKey] || [];
    sub.textContent = (events.length ? events.length + ' item' + (events.length === 1 ? '' : 's') + ' · ' : '') + '00:00–23:59 (click any 30-min slot to add an event)';

    var allDayItems = [];
    var timedItems = [];
    events.forEach(function (e) {
      if (e.allDay || typeof e.startMin !== 'number') allDayItems.push(e);
      else timedItems.push(e);
    });
    renderAllDay(allDayItems);

    list.textContent = '';
    for (var startMin = 0; startMin < 1440; startMin += 30) {
      var slotEnd = Math.min(startMin + 30, 1439);
      var slotLabel = CC.fmt24(startMin);
      var rangeLabel = slotLabel + '\u2013' + CC.fmt24(slotEnd);

      var row = document.createElement('div');
      row.className = 'cal-slot' + (startMin % 60 === 0 ? ' is-hour' : '');
      row.dataset.startMin = String(startMin);

      var lbl = document.createElement('div');
      lbl.className = 'cal-slot-label';
      lbl.textContent = slotLabel;
      row.appendChild(lbl);

      var body = document.createElement('div');
      body.className = 'cal-slot-body';
      body.setAttribute('role', 'button');
      body.setAttribute('tabindex', '0');
      body.setAttribute('aria-label', 'Add event from ' + rangeLabel);
      (function (sMin, eMin) {
        body.addEventListener('click', function () {
          openModal({ date: todayKey, startMin: sMin, endMin: eMin });
        });
        body.addEventListener('keydown', function (ev) {
          if (ev.target !== body) return;
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            openModal({ date: todayKey, startMin: sMin, endMin: eMin });
          }
        });
      })(startMin, slotEnd);

      var slotEvents = timedItems.filter(function (e) {
        return e.startMin >= startMin && e.startMin < startMin + 30;
      });
      if (slotEvents.length) {
        slotEvents.forEach(function (e) {
          var card = document.createElement('div');
          card.className = 'cal-slot-ev cal-' + e.kind + (e.editable ? ' is-editable' : '');
          var top = document.createElement('div');
          top.className = 'cal-slot-ev-top';
          var strong = document.createElement('strong');
          strong.textContent = e.title;
          var time = document.createElement('span');
          time.className = 'cal-slot-ev-time';
          time.textContent = e.time;
          top.appendChild(strong);
          top.appendChild(time);
          card.appendChild(top);
          if (e.detail) {
            var det = document.createElement('div');
            det.className = 'cal-detail';
            det.textContent = e.detail;
            card.appendChild(det);
          }
          if (!e.editable && e.source) {
            var src = document.createElement('div');
            src.className = 'cal-slot-ev-src';
            src.textContent = e.source;
            card.appendChild(src);
          }
          if (e.editable) {
            card.setAttribute('role', 'button');
            card.setAttribute('tabindex', '0');
            var openEdit = function (ev) {
              ev.stopPropagation();
              openModal({
                id: e.id, date: e.date, allDay: false,
                startMin: e.startMin, endMin: e.endMin,
                title: e.title, location: e.location, detail: e.rawDetail
              });
            };
            card.addEventListener('click', openEdit);
            card.addEventListener('keydown', function (ev) {
              if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openEdit(ev); }
            });
          }
          body.appendChild(card);
        });
      } else {
        var hint = document.createElement('span');
        hint.className = 'cal-slot-hint';
        hint.textContent = '+ Add event (' + rangeLabel + ')';
        body.appendChild(hint);
      }

      row.appendChild(body);
      list.appendChild(row);
    }

    var endCap = document.createElement('div');
    endCap.className = 'cal-slot-end';
    endCap.textContent = '23:59';
    list.appendChild(endCap);

    scheduleMinimap();
  }

  function getMinimapViewport(cssH) {
    var totalH = Math.max(1, list.scrollHeight);
    var viewH = Math.max(0, list.clientHeight);
    var rawH = (viewH / totalH) * cssH;
    var boxH = totalH <= viewH ? cssH : Math.max(12, Math.min(cssH, rawH));
    var maxScroll = Math.max(0, totalH - viewH);
    var top = maxScroll > 0 ? (list.scrollTop / maxScroll) * (cssH - boxH) : 0;
    return { top: top, height: boxH, totalH: totalH, viewH: viewH, maxScroll: maxScroll };
  }

  function cssVar(name, fallback) {
    var val = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  }

  function drawMinimap() {
    mmRaf = 0;
    if (!minimap || !mmCtx) return;
    var rect = minimap.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = window.devicePixelRatio || 1;
    if (minimap.width !== Math.round(w * dpr) || minimap.height !== Math.round(h * dpr)) {
      minimap.width = Math.round(w * dpr);
      minimap.height = Math.round(h * dpr);
    }

    var cSurface = cssVar('--d-surface', '#1c1c1c');
    var cSurface2 = cssVar('--d-surface2', '#262626');
    var cBorder = cssVar('--d-border', '#555555');
    var cMuted = cssVar('--d-muted', '#8a8a8a');
    var cAccent = cssVar('--d-accent', '#4aa3ff');
    var cAccent2 = cssVar('--d-accent2', '#f0c040');
    var cEvent = '#4cd97b';

    mmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mmCtx.clearRect(0, 0, w, h);

    // Base background
    mmCtx.fillStyle = cSurface;
    mmCtx.fillRect(0, 0, w, h);

    var gutterW = w >= 68 ? 19 : 14;
    mmCtx.fillStyle = cSurface2;
    mmCtx.fillRect(0, 0, gutterW, h);
    mmCtx.fillStyle = cBorder;
    mmCtx.fillRect(gutterW, 0, 1, h);

    var totalH = Math.max(1, list.scrollHeight);
    var listRect = list.getBoundingClientRect();
    var scrollTop = list.scrollTop;
    var slots = list.querySelectorAll('.cal-slot');
    var labelFont = w >= 68 ? '8px ui-monospace, Consolas, monospace' : '7px ui-monospace, Consolas, monospace';
    mmCtx.font = labelFont;
    mmCtx.textBaseline = 'top';
    mmCtx.textAlign = 'right';

    var lastLabelY = -99;
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var sRect = slot.getBoundingClientRect();
      var slotTopPx = sRect.top - listRect.top + scrollTop;
      var slotH = sRect.height;
      var y = (slotTopPx / totalH) * h;
      var rh = Math.max(1, (slotH / totalH) * h);
      var startMin = Number(slot.dataset.startMin || 0);
      var isHour = startMin % 60 === 0;

      // Grid line
      mmCtx.save();
      mmCtx.globalAlpha = isHour ? 0.65 : 0.25;
      mmCtx.fillStyle = cBorder;
      mmCtx.fillRect(0, Math.round(y), w, 1);
      mmCtx.restore();

      // Subtle hour label in gutter
      if (isHour && (startMin % 180 === 0) && y - lastLabelY >= 11 && y + 8 < h) {
        mmCtx.fillStyle = cMuted;
        mmCtx.fillText(CC.p2(Math.floor(startMin / 60)), gutterW - 2, Math.max(1, y + 1));
        lastLabelY = y;
      }

      // Draw filled events inside this slot
      var cards = slot.querySelectorAll('.cal-slot-ev');
      if (cards.length) {
        var contentX = gutterW + 3;
        var contentW = Math.max(4, w - contentX - 3);
        var cardGap = cards.length > 1 ? 0.5 : 0;
        var innerY = y + 1;
        var innerH = Math.max(1.5, rh - 1.5);
        for (var c = 0; c < cards.length; c++) {
          var card = cards[c];
          var cRect = card.getBoundingClientRect();
          var cTopPx = cRect.top - listRect.top + scrollTop;
          var cy = (cTopPx / totalH) * h;
          var ch = Math.max(2, (cRect.height / totalH) * h - cardGap);
          if (cards.length === 1 && ch < innerH) {
            cy = innerY;
            ch = Math.max(2, innerH);
          }
          var isStop = card.classList.contains('cal-stop');
          var isTrip = card.classList.contains('cal-trip');
          var evColor = isStop ? cAccent : (isTrip ? cAccent2 : cEvent);
          mmCtx.save();
          mmCtx.globalAlpha = 0.28;
          mmCtx.fillStyle = evColor;
          mmCtx.fillRect(contentX, cy, contentW, ch);
          mmCtx.restore();
          mmCtx.fillStyle = evColor;
          mmCtx.fillRect(contentX, cy, 2, ch);

          // Tiny miniature text bars to suggest filled content
          if (ch >= 4 && contentW > 8) {
            mmCtx.save();
            mmCtx.globalAlpha = 0.65;
            mmCtx.fillStyle = evColor;
            mmCtx.fillRect(contentX + 4, cy + 1.5, Math.min(contentW - 6, Math.max(6, contentW * 0.72)), 1);
            if (ch >= 7) {
              mmCtx.globalAlpha = 0.4;
              mmCtx.fillRect(contentX + 4, cy + 3.5, Math.min(contentW - 6, Math.max(4, contentW * 0.48)), 1);
            }
            mmCtx.restore();
          }
        }
      }
    }

    // Bottom edge cap for 23:59
    mmCtx.fillStyle = cBorder;
    mmCtx.fillRect(0, h - 1, w, 1);

    // Viewport lens highlight
    var vp = getMinimapViewport(h);
    mmCtx.save();
    mmCtx.globalAlpha = 0.16;
    mmCtx.fillStyle = cAccent;
    mmCtx.fillRect(0, vp.top, w, vp.height);
    mmCtx.restore();
    mmCtx.strokeStyle = cAccent;
    mmCtx.lineWidth = 1.5;
    mmCtx.strokeRect(0.75, vp.top + 0.75, Math.max(1, w - 1.5), Math.max(1, vp.height - 1.5));

    // Sync ARIA value with approximate top minute of day
    var approxMin = vp.totalH > 0 ? Math.round((list.scrollTop / vp.totalH) * 1440) : 0;
    minimap.setAttribute('aria-valuenow', String(Math.max(0, Math.min(1440, approxMin))));
  }

  function scheduleMinimap() {
    if (!mmRaf) mmRaf = window.requestAnimationFrame(drawMinimap);
  }

  function scrollFromMinimapY(clientY, useOffset) {
    if (!minimap) return;
    var rect = minimap.getBoundingClientRect();
    if (rect.height <= 0) return;
    var vp = getMinimapViewport(rect.height);
    if (vp.maxScroll <= 0) return;
    var localY = clientY - rect.top;
    var targetTop = useOffset ? (localY - mmDragOffsetY) : (localY - vp.height / 2);
    var trackH = Math.max(1, rect.height - vp.height);
    var frac = Math.max(0, Math.min(1, targetTop / trackH));
    list.scrollTop = frac * vp.maxScroll;
    scheduleMinimap();
  }

  if (minimap) {
    minimap.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      var rect = minimap.getBoundingClientRect();
      var localY = ev.clientY - rect.top;
      var vp = getMinimapViewport(rect.height);
      mmDragging = true;
      if (localY >= vp.top && localY <= vp.top + vp.height) {
        mmDragOffsetY = localY - vp.top;
      } else {
        mmDragOffsetY = vp.height / 2;
        scrollFromMinimapY(ev.clientY, false);
      }
      if (minimap.setPointerCapture) minimap.setPointerCapture(ev.pointerId);
    });
    minimap.addEventListener('pointermove', function (ev) {
      if (!mmDragging) return;
      scrollFromMinimapY(ev.clientY, true);
    });
    function stopDrag(ev) {
      if (!mmDragging) return;
      mmDragging = false;
      if (minimap.releasePointerCapture && ev && ev.pointerId !== undefined) {
        try { minimap.releasePointerCapture(ev.pointerId); } catch (_e) { /* ignore */ }
      }
    }
    minimap.addEventListener('pointerup', stopDrag);
    minimap.addEventListener('pointercancel', stopDrag);
    minimap.addEventListener('keydown', function (ev) {
      var step = Math.max(60, Math.round(list.clientHeight * 0.2));
      if (ev.key === 'ArrowDown') { ev.preventDefault(); list.scrollTop += step; }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); list.scrollTop -= step; }
      else if (ev.key === 'PageDown') { ev.preventDefault(); list.scrollTop += list.clientHeight; }
      else if (ev.key === 'PageUp') { ev.preventDefault(); list.scrollTop -= list.clientHeight; }
      else if (ev.key === 'Home') { ev.preventDefault(); list.scrollTop = 0; }
      else if (ev.key === 'End') { ev.preventDefault(); list.scrollTop = list.scrollHeight; }
    });
    list.addEventListener('scroll', scheduleMinimap, { passive: true });
    window.addEventListener('resize', scheduleMinimap);
    if (window.ResizeObserver) {
      var ro = new window.ResizeObserver(scheduleMinimap);
      ro.observe(list);
      ro.observe(minimap);
    }
    if (window.MutationObserver) {
      var mo = new window.MutationObserver(scheduleMinimap);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-app-style', 'data-app-fx'] });
    }
  }

  fAllDay.addEventListener('change', syncAllDay);
  document.getElementById('ev-close').addEventListener('click', closeModal);
  document.getElementById('ev-cancel').addEventListener('click', closeModal);
  modal.addEventListener('click', function (ev) { if (ev.target === modal) closeModal(); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !modal.hidden) { ev.stopPropagation(); closeModal(); }
  });

  btnDelete.addEventListener('click', function () {
    if (!editingId) return;
    if (!CC.deleteEvent(editingId)) {
      showError('Could not delete event (storage full or blocked).');
      return;
    }
    closeModal();
    render();
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var evTitle = fTitle.value.trim();
    var evDate = fDate.value;
    if (!evTitle) { showError('Please enter an event title.'); fTitle.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(evDate)) { showError('Please choose a valid date.'); fDate.focus(); return; }
    var parts = evDate.split('-').map(Number);
    var parsedDate = new Date(parts[0], parts[1] - 1, parts[2]);
    if (parsedDate.getFullYear() !== parts[0] || parsedDate.getMonth() !== parts[1] - 1 || parsedDate.getDate() !== parts[2]) {
      showError('Please choose a valid calendar date.');
      fDate.focus();
      return;
    }

    var allDay = !!fAllDay.checked;
    var sMin = 0, eMin = 1439;
    if (!allDay) {
      sMin = CC.parse24(fStart.value);
      eMin = CC.parse24(fEnd.value);
      if (sMin === null || eMin === null) { showError('Please enter valid start and end times.'); return; }
      if (eMin < sMin) { showError('End time must be after start time.'); fEnd.focus(); return; }
    }

    var payload = {
      date: evDate,
      allDay: allDay,
      startMin: sMin,
      endMin: eMin,
      title: evTitle,
      location: fLocation.value.trim(),
      detail: fDetail.value.trim()
    };
    var saved = editingId ? CC.updateEvent(editingId, payload) : CC.addEvent(payload);
    if (!saved) {
      showError('Could not save event (storage full or blocked).');
      return;
    }

    cur = parsedDate;
    closeModal();
    render();
  });

  document.getElementById('day-prev').addEventListener('click', function () { cur.setDate(cur.getDate() - 1); render(); });
  document.getElementById('day-next').addEventListener('click', function () { cur.setDate(cur.getDate() + 1); render(); });
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    if (window.location.protocol !== 'file:' && window.location.origin && window.location.origin !== 'null' && ev.origin !== window.location.origin) return;
    if (!ev.data || ev.data.type !== 'carnsi:calendar-set-date') return;
    var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ev.data.date || ''));
    if (!dm) return;
    cur = new Date(+dm[1], +dm[2] - 1, +dm[3]);
    if (!modal.hidden) closeModal();
    render();
  });
  initThemeSync();
  render();
})();