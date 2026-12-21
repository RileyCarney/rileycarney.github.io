(function () {
  'use strict';
  var CC = window.CarnsiCalendar;
  var q = new URLSearchParams(location.search).get('date') || '';
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q);
  var cur = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();

  var title = document.getElementById('day-title');
  var sub = document.getElementById('day-sub');
  var alldayBox = document.getElementById('day-allday');
  var list = document.getElementById('day-list');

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
    CC.deleteEvent(editingId);
    closeModal();
    render();
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var evTitle = fTitle.value.trim();
    var evDate = fDate.value;
    if (!evTitle) { showError('Please enter an event title.'); fTitle.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(evDate)) { showError('Please choose a valid date.'); fDate.focus(); return; }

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
    if (editingId) CC.updateEvent(editingId, payload);
    else CC.addEvent(payload);

    var parts = evDate.split('-').map(Number);
    cur = new Date(parts[0], parts[1] - 1, parts[2]);
    closeModal();
    render();
  });

  document.getElementById('day-prev').addEventListener('click', function () { cur.setDate(cur.getDate() - 1); render(); });
  document.getElementById('day-next').addEventListener('click', function () { cur.setDate(cur.getDate() + 1); render(); });
  render();
})();