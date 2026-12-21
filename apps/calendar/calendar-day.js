(function () {
  'use strict';
  var CC = window.CarnsiCalendar;
  var q = new URLSearchParams(location.search).get('date') || '';
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q);
  var cur = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  var title = document.getElementById('day-title');
  var sub = document.getElementById('day-sub');
  var list = document.getElementById('day-list');

  function key(d) { return CC.ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  function render() {
    title.textContent = cur.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    var events = CC.byDate()[key(cur)] || [];
    sub.textContent = events.length ? events.length + ' item' + (events.length === 1 ? '' : 's') : 'Nothing scheduled';
    list.textContent = '';
    if (!events.length) {
      var empty = document.createElement('p');
      empty.className = 'cal-empty';
      empty.textContent = 'No events from any connected application on this day.';
      list.appendChild(empty);
      return;
    }
    var groups = {};
    events.forEach(function (e) { (groups[e.source] = groups[e.source] || []).push(e); });
    Object.keys(groups).forEach(function (src) {
      var h = document.createElement('h2');
      h.textContent = src;
      list.appendChild(h);
      groups[src].forEach(function (e) {
        var row = document.createElement('div');
        row.className = 'cal-item cal-' + e.kind;
        var t = document.createElement('span'); t.className = 'cal-time'; t.textContent = e.time;
        var b = document.createElement('div'); b.className = 'cal-item-body';
        var n = document.createElement('strong'); n.textContent = e.title;
        b.appendChild(n);
        if (e.detail) { var d = document.createElement('div'); d.className = 'cal-detail'; d.textContent = e.detail; b.appendChild(d); }
        row.appendChild(t); row.appendChild(b);
        list.appendChild(row);
      });
    });
  }
  document.getElementById('day-prev').addEventListener('click', function () { cur.setDate(cur.getDate() - 1); render(); });
  document.getElementById('day-next').addEventListener('click', function () { cur.setDate(cur.getDate() + 1); render(); });
  render();
})();