(function () {
  'use strict';
  var CC = window.CarnsiCalendar;

  function parseValidDate(raw) {
    var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || ''));
    if (!dm) return null;
    var y = +dm[1], mo = +dm[2], d = +dm[3];
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function safeKind(k) {
    return (k === 'trip' || k === 'stop' || k === 'event') ? k : 'event';
  }

  var q = new URLSearchParams(location.search).get('date') || '';
  var cur = parseValidDate(q) || new Date();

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
      row.className = 'cal-item cal-' + safeKind(e.kind) + (e.editable ? ' is-editable' : '');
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
    var jumpEl = document.getElementById('day-jump');
    if (jumpEl && jumpEl.value !== todayKey) jumpEl.value = todayKey;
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
          card.className = 'cal-slot-ev cal-' + safeKind(e.kind) + (e.editable ? ' is-editable' : '');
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
  var dayTodayBtn = document.getElementById('day-today');
  if (dayTodayBtn) {
    dayTodayBtn.addEventListener('click', function () { cur = new Date(); cur.setHours(0, 0, 0, 0); render(); });
  }
  var dayJumpInput = document.getElementById('day-jump');
  if (dayJumpInput) {
    dayJumpInput.addEventListener('change', function () {
      var parsed = parseValidDate(dayJumpInput.value);
      if (parsed) { cur = parsed; render(); }
    });
  }
  var dayNewBtn = document.getElementById('day-new');
  if (dayNewBtn) {
    dayNewBtn.addEventListener('click', function () {
      openModal({ date: key(cur), startMin: 540, endMin: 600 });
    });
  }
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    if (window.location.protocol !== 'file:' && window.location.origin && window.location.origin !== 'null' && ev.origin !== window.location.origin) return;
    if (!ev.data || ev.data.type !== 'carnsi:calendar-set-date') return;
    var nextDt = parseValidDate(ev.data.date);
    if (!nextDt) return;
    cur = nextDt;
    if (!modal.hidden) closeModal();
    render();
  });
  render();

  /* Register Tier 1 Calendar capabilities with Ri */
  if (window.RiApp && typeof window.RiApp.register === 'function') {
    function listEventsForDate(dateStr) {
      var target = parseValidDate(dateStr) || cur;
      var k = key(target);
      return (CC && typeof CC.byDate === 'function') ? (CC.byDate()[k] || []) : [];
    }

    window.RiApp.register({
      'calendar.goto': {
        description: 'Jump Calendar to a specific date',
        handler: function (args) {
          var dt = parseValidDate(args && args.date);
          if (!dt) throw new Error('Invalid date');
          cur = dt;
          if (!modal.hidden) closeModal();
          render();
          return { date: key(cur) };
        }
      },
      'calendar.today': {
        description: 'Jump Calendar to today',
        handler: function () {
          cur = new Date();
          if (!modal.hidden) closeModal();
          render();
          return { date: key(cur) };
        }
      },
      'calendar.listEvents': {
        description: 'List events for a date',
        handler: function (args) {
          var dateStr = (args && args.date) || key(cur);
          var events = listEventsForDate(dateStr);
          return { date: dateStr, events: events };
        }
      },
      'calendar.nextEvent': {
        description: 'Find the next upcoming event',
        handler: function () {
          var now = new Date();
          var todayKey = key(now);
          var nowMin = now.getHours() * 60 + now.getMinutes();
          var all = (CC && typeof CC.loadEvents === 'function') ? CC.loadEvents() : [];
          var upcoming = all
            .filter(function (ev) {
              if (!ev || !ev.date || ev.date < todayKey) return false;
              if (ev.date > todayKey || ev.allDay) return true;
              var endM = typeof ev.endMin === 'number' ? ev.endMin : (ev.startMin || 0);
              return endM >= nowMin;
            })
            .sort(function (a, b) {
              if (a.date !== b.date) return a.date < b.date ? -1 : 1;
              return (a.startMin || 0) - (b.startMin || 0);
            });
          if (!upcoming.length) return { event: null };
          var ev = upcoming[0];
          return {
            event: {
              id: ev.id,
              date: ev.date,
              title: ev.title,
              time: ev.allDay ? 'All day' : CC.fmt24(ev.startMin || 0) + '\u2013' + CC.fmt24(ev.endMin || 30)
            }
          };
        }
      },
      'calendar.addEvent': {
        write: true,
        description: 'Add a new calendar event',
        handler: function (args) {
          var evTitle = String((args && args.title) || '').trim();
          var evDate = String((args && args.date) || '');
          if (!evTitle || !parseValidDate(evDate)) throw new Error('Title and valid date required');
          var allDay = Boolean(args.allDay);
          var sMin = allDay ? 0 : Math.max(0, Math.min(1439, Number(args.startMin) || 0));
          var hasEnd = args.endMin !== undefined && args.endMin !== null && Number.isFinite(Number(args.endMin));
          var eMin = allDay ? 1439 : Math.max(sMin, Math.min(1439, hasEnd ? Number(args.endMin) : Math.min(1439, sMin + 60)));
          var saved = CC.addEvent({
            title: evTitle,
            date: evDate,
            allDay: allDay,
            startMin: sMin,
            endMin: eMin,
            location: String(args.location || ''),
            detail: String(args.detail || '')
          });
          if (!saved) throw new Error('Could not save event');
          cur = parseValidDate(evDate);
          render();
          return { event: saved };
        }
      },
      'calendar.editEvent': {
        write: true,
        description: 'Edit an existing calendar event',
        handler: function (args) {
          var id = String((args && args.id) || '');
          if (!id) throw new Error('Event id required');
          var patch = Object.assign({}, args || {});
          if (patch.date !== undefined) {
            var evDate = String(patch.date || '');
            if (!parseValidDate(evDate)) throw new Error('Valid date required');
            patch.date = evDate;
          }
          if (patch.title !== undefined) {
            var evTitle = String(patch.title || '').trim();
            if (!evTitle) throw new Error('Title cannot be empty');
            patch.title = evTitle;
          }
          if (patch.startMin !== undefined || patch.endMin !== undefined) {
            var existing = typeof CC.getEventById === 'function' ? CC.getEventById(id) : null;
            var sMin = patch.startMin !== undefined
              ? Math.max(0, Math.min(1439, Number(patch.startMin) || 0))
              : (existing ? Number(existing.startMin) || 0 : 0);
            var eMin = patch.endMin !== undefined
              ? Math.max(0, Math.min(1439, Number(patch.endMin) || 0))
              : (existing ? Number(existing.endMin) || sMin : sMin);
            if (patch.startMin !== undefined) patch.startMin = sMin;
            patch.endMin = Math.max(sMin, eMin);
          }
          var updated = CC.updateEvent(id, patch);
          if (!updated) throw new Error('Event not found');
          render();
          return { event: updated };
        }
      },
      'calendar.deleteEvent': {
        write: true,
        description: 'Delete a calendar event',
        handler: function (args) {
          var id = String((args && args.id) || '');
          if (!id) throw new Error('Event id required');
          if (!CC.deleteEvent(id)) throw new Error('Event not found');
          render();
          return { deleted: id };
        }
      }
    });
  }

  window.addEventListener('carnsi:auth-changed', function () {
    render();
  });
})();