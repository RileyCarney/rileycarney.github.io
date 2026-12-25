/* Shared calendar data layer. Providers read each app's own saved data (same-origin localStorage). */
(function (root) {
  'use strict';
  var EVENTS_KEY = 'rc_calendar_events_v1';
  var providers = [];

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) { return y + '-' + p2(m) + '-' + p2(d); }
  function fmtMin(min) {
    var h = Math.floor(min / 60), mm = min % 60, ap = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + p2(mm) + ' ' + ap;
  }
  function fmt24(min) {
    var clamped = Math.max(0, Math.min(1439, Math.round(min)));
    return p2(Math.floor(clamped / 60)) + ':' + p2(clamped % 60);
  }
  function parse24(str) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(str || '');
    if (!m) return null;
    var h = +m[1], mm = +m[2];
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
    return h * 60 + mm;
  }
  function eachDate(start, end, fn) {
    var s = start.split('-').map(Number), e = end.split('-').map(Number);
    var cur = new Date(s[0], s[1] - 1, s[2]), last = new Date(e[0], e[1] - 1, e[2]);
    var guard = 0;
    while (cur <= last && guard++ < 400) {
      fn(ymd(cur.getFullYear(), cur.getMonth() + 1, cur.getDate()));
      cur.setDate(cur.getDate() + 1);
    }
  }
  function safeJSON(key) {
    try { var r = localStorage.getItem(key); return r ? JSON.parse(r) : null; } catch (_e) { return null; }
  }
  function loadEvents() {
    var list = safeJSON(EVENTS_KEY);
    return Array.isArray(list) ? list : [];
  }
  function saveEvents(list) {
    try { localStorage.setItem(EVENTS_KEY, JSON.stringify(list)); return true; } catch (_e) { return false; }
  }
  function makeId() {
    return 'ev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
  function clampMin(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1439, n)) : fallback;
  }
  function addEvent(ev) {
    var list = loadEvents();
    var item = {
      id: makeId(),
      date: ev.date,
      allDay: !!ev.allDay,
      startMin: ev.allDay ? 0 : clampMin(ev.startMin, 0),
      endMin: ev.allDay ? 1439 : clampMin(ev.endMin, 60),
      title: String(ev.title || '').trim(),
      location: String(ev.location || '').trim(),
      detail: String(ev.detail || '').trim()
    };
    list.push(item);
    var saved = saveEvents(list);
    if (saved) {
      try {
        if (window.parent && window.parent !== window) {
          var targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
          window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'calendar', event: 'event-created' }, targetOrigin);
        }
      } catch (_err) { /* ignore */ }
    }
    return saved ? item : null;
  }
  function updateEvent(id, patch) {
    var list = loadEvents();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        var cur = list[i];
        var allDay = patch.allDay !== undefined ? !!patch.allDay : !!cur.allDay;
        list[i] = {
          id: cur.id,
          date: patch.date !== undefined ? patch.date : cur.date,
          allDay: allDay,
          startMin: allDay ? 0 : (patch.startMin !== undefined ? clampMin(patch.startMin, cur.startMin) : cur.startMin),
          endMin: allDay ? 1439 : (patch.endMin !== undefined ? clampMin(patch.endMin, cur.endMin) : cur.endMin),
          title: patch.title !== undefined ? String(patch.title).trim() : cur.title,
          location: patch.location !== undefined ? String(patch.location).trim() : cur.location,
          detail: patch.detail !== undefined ? String(patch.detail).trim() : cur.detail
        };
        return saveEvents(list) ? list[i] : null;
      }
    }
    return null;
  }
  function deleteEvent(id) {
    var list = loadEvents();
    var next = list.filter(function (x) { return x.id !== id; });
    if (next.length === list.length) return false;
    return saveEvents(next);
  }

  /* Provider: Calendar app user events */
  providers.push({
    id: 'calendar',
    name: 'Calendar',
    url: 'index.html',
    load: function () {
      return loadEvents().filter(function (ev) { return ev && ev.date && ev.title; }).map(function (ev) {
        var start = typeof ev.startMin === 'number' ? ev.startMin : 0;
        var end = typeof ev.endMin === 'number' ? ev.endMin : Math.min(start + 30, 1439);
        return {
          id: ev.id,
          date: ev.date,
          source: 'Calendar',
          kind: 'event',
          editable: true,
          allDay: !!ev.allDay,
          startMin: ev.allDay ? null : start,
          endMin: ev.allDay ? null : end,
          sort: ev.allDay ? -2 : start,
          title: ev.title,
          time: ev.allDay ? 'All day' : fmt24(start) + '\u2013' + fmt24(end),
          location: ev.location || '',
          detail: [ev.location || '', ev.detail || ''].filter(Boolean).join(' \u00B7 '),
          rawDetail: ev.detail || ''
        };
      });
    }
  });

  /* Provider: Travel Planner (apps/rc-travel) */
  providers.push({
    id: 'travel',
    name: 'Travel Planner',
    url: '../rc-travel/index.html',
    load: function () {
      var out = [], s = safeJSON('rc_travel_v1');
      if (!s || !Array.isArray(s.trips)) return out;
      s.trips.forEach(function (t) {
        if (!t || t.status === 'template' || !t.start || !t.end) return;
        var n = 0, total = 0;
        eachDate(t.start, t.end, function () { total++; });
        eachDate(t.start, t.end, function (d) {
          n++;
          var day = (t.days || []).filter(function (x) { return x.date === d; })[0] || {};
          out.push({
            date: d, source: 'Travel Planner', kind: 'trip', sort: -1,
            allDay: true, startMin: null, endMin: null,
            title: t.name || 'Trip', time: 'All day',
            detail: 'Day ' + n + ' of ' + total + (day.lodging ? ' · Lodging: ' + day.lodging : '')
          });
          (day.stops || []).forEach(function (st) {
            if (!st || !st.name) return;
            var has = typeof st.startMin === 'number';
            out.push({
              date: d, source: 'Travel Planner', kind: 'stop', sort: has ? st.startMin : 9999,
              allDay: false, startMin: has ? st.startMin : null,
              endMin: has ? Math.min(st.startMin + (st.minutes || 30), 1439) : null,
              title: st.name, time: has ? fmtMin(st.startMin) : 'Unscheduled',
              detail: [t.name, st.minutes ? st.minutes + ' min' : '', st.address || st.addr || ''].filter(Boolean).join(' · ')
            });
          });
        });
      });
      return out;
    }
  });

  function all() {
    var list = [];
    providers.forEach(function (p) {
      try { p.load().forEach(function (e) { e.url = p.url; list.push(e); }); } catch (_e) { /* ignore provider errors */ }
    });
    list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.sort - b.sort; });
    return list;
  }

  root.CarnsiCalendar = {
    providers: providers,
    register: function (p) { providers.push(p); },
    all: all,
    byDate: function () {
      var map = Object.create(null);
      all().forEach(function (e) { (map[e.date] = map[e.date] || []).push(e); });
      return map;
    },
    loadEvents: loadEvents,
    saveEvents: saveEvents,
    addEvent: addEvent,
    updateEvent: updateEvent,
    deleteEvent: deleteEvent,
    ymd: ymd, p2: p2, fmt24: fmt24, parse24: parse24
  };
})(window);