/* Shared calendar data layer. Providers read each app's own saved data (same-origin localStorage). */
(function (root) {
  'use strict';
  var providers = [];

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(y, m, d) { return y + '-' + p2(m) + '-' + p2(d); }
  function fmtMin(min) {
    var h = Math.floor(min / 60), mm = min % 60, ap = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + p2(mm) + ' ' + ap;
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
            title: t.name || 'Trip', time: 'All day',
            detail: 'Day ' + n + ' of ' + total + (day.lodging ? ' · Lodging: ' + day.lodging : '')
          });
          (day.stops || []).forEach(function (st) {
            var has = typeof st.startMin === 'number';
            out.push({
              date: d, source: 'Travel Planner', kind: 'stop', sort: has ? st.startMin : 9999,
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
      var map = {};
      all().forEach(function (e) { (map[e.date] = map[e.date] || []).push(e); });
      return map;
    },
    ymd: ymd, p2: p2
  };
})(window);