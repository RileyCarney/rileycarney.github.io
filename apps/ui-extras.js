/* Logout animation + taskbar drag reorder (external file: CSP forbids inline scripts/styles) */
(function () {
  'use strict';
  /* Back-to-hub links inside an embedded app window: close the window instead of nesting the hub */
  if (window !== window.top) {
    document.documentElement.style.display = 'none';
    try { window.parent.postMessage({ type: 'carnsi:close-embedded-app' }, '*'); } catch (_e) { /* ignore */ }
    return;
  }
  window.addEventListener('message', function (e) {
    if (!e.data || e.data.type !== 'carnsi:close-embedded-app') return;
    var runner = document.getElementById('app-viewport');
    if (runner && runner.contentWindow === e.source) {
      var un = document.getElementById('runner-close');
      if (un) un.click();
      return;
    }
    var frames = document.querySelectorAll('iframe.app-win-iframe');
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow !== e.source) continue;
      var node = frames[i].parentNode, btn = null;
      while (node && !btn) {
        btn = node.querySelector && node.querySelector('button.win-ctrl-btn[title="Close window"]');
        node = node.parentNode;
      }
      if (btn) btn.click();
      return;
    }
  });
  var ov = document.createElement('div');
  ov.id = 'logout-overlay';
  ov.setAttribute('role', 'status');
  ov.setAttribute('aria-live', 'polite');
  ov.className = 'logout-overlay';
  var wrap = document.createElement('div');
  wrap.className = 'logout-wrap';
  var log = document.createElement('div');
  wrap.appendChild(log);
  ov.appendChild(wrap);
  document.body.appendChild(ov);

  var lines = [
    'UNMOUNT /apps/   : to-do-list [OK]',
    'UNMOUNT /apps/   : rc-typing [OK]',
    'UNMOUNT /apps/   : rc-travel [OK]',
    'UNMOUNT /apps/   : har-analyzer [OK]',
    'UNMOUNT /apps/   : website-design [OK]',
    'UNMOUNT /apps/   : general-design [OK]',
    'UNMOUNT /apps/   : dashboard-design [OK]',
    'MEM RELEASE      : 0K [OK]',
    'SESSION          : Closed [OK]'
  ];
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.menu-action');
    if (!a || a.textContent.trim() !== 'Logout') return;
    e.preventDefault();
    ov.classList.add('is-on');
    log.textContent = '';
    lines.forEach(function (t, i) {
      setTimeout(function () {
        var d = document.createElement('div');
        d.textContent = t;
        log.appendChild(d);
      }, i * 90);
    });
    setTimeout(function () { window.location.href = a.href; }, lines.length * 90 + 400);
  }, true);

  (function () {
      var bar = document.getElementById('taskbar-windows');
      if (!bar) return;
      var drag = null, suppress = false;
      bar.addEventListener('pointerdown', function (e) {
        var b = e.target.closest('.taskbar-win-btn');
        if (!b || e.button !== 0) return;
        drag = { b: b, x: e.clientX, on: false, id: e.pointerId };
      });
      document.addEventListener('pointermove', function (e) {
        if (!drag) return;
        if (!drag.on) {
          if (Math.abs(e.clientX - drag.x) < 6) return;
          drag.on = true;
          drag.b.style.opacity = '0.7';
          drag.b.style.cursor = 'grabbing';
          try { drag.b.setPointerCapture(drag.id); } catch (_) {}
        }
        var sibs = Array.prototype.filter.call(bar.querySelectorAll('.taskbar-win-btn'), function (s) { return s !== drag.b && !s.hidden; });
        for (var i = 0; i < sibs.length; i++) {
          var r = sibs[i].getBoundingClientRect();
          if (e.clientX >= r.left && e.clientX <= r.right) {
            var mid = r.left + r.width / 2;
            var before = drag.b.compareDocumentPosition(sibs[i]) & Node.DOCUMENT_POSITION_FOLLOWING;
            if (before && e.clientX > mid) bar.insertBefore(drag.b, sibs[i].nextSibling);
            else if (!before && e.clientX < mid) bar.insertBefore(drag.b, sibs[i]);
            break;
          }
        }
      });
      function end() {
        if (!drag) return;
        if (drag.on) {
          drag.b.style.opacity = '';
          drag.b.style.cursor = '';
          suppress = true;
          setTimeout(function () { suppress = false; }, 0);
        }
        drag = null;
      }
      document.addEventListener('pointerup', end);
      document.addEventListener('pointercancel', end);
      bar.addEventListener('click', function (e) {
        if (suppress) { e.stopPropagation(); e.preventDefault(); }
      }, true);
    })();

  /* ---- Taskbar clock -> calendar popup (month grid + day list); day click opens side events popup ---- */
  (function () {
    var CC = window.CarnsiCalendar, clock = document.getElementById('taskbar-clock');
    if (!CC || !clock) return;
    clock.setAttribute('role', 'button');
    clock.setAttribute('tabindex', '0');
    clock.setAttribute('aria-haspopup', 'dialog');
    clock.title = 'Open calendar';

    var pop = document.createElement('div');
    pop.className = 'cal-popup';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Calendar');
    document.body.appendChild(pop);

    var dayPop = document.createElement('div');
    dayPop.className = 'cal-day-popup';
    dayPop.setAttribute('role', 'dialog');
    dayPop.setAttribute('aria-label', 'Day events');
    document.body.appendChild(dayPop);

    var now = new Date(), view = new Date(now.getFullYear(), now.getMonth(), 1);
    var selectedKey = null;
    var DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    var DOWL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function parseKey(key) {
      var p = key.split('-').map(Number);
      return new Date(p[0], p[1] - 1, p[2]);
    }
    function shiftKey(key, delta) {
      var d = parseKey(key);
      d.setDate(d.getDate() + delta);
      return CC.ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
    function renderDayPopup(key) {
      dayPop.textContent = '';
      var d = parseKey(key);
      var events = CC.byDate()[key] || [];
      var label = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

      var head = el('div', 'cal-pop-head');
      var nav = el('div', 'cal-day-pop-nav');
      var prev = el('button', '', '\u25C0');
      var next = el('button', '', '\u25B6');
      var close = el('button', '', '\u00D7');
      prev.type = next.type = close.type = 'button';
      prev.setAttribute('aria-label', 'Previous day');
      next.setAttribute('aria-label', 'Next day');
      close.setAttribute('aria-label', 'Close day events');
      prev.addEventListener('click', function (e) { e.stopPropagation(); showDay(shiftKey(key, -1)); });
      next.addEventListener('click', function (e) { e.stopPropagation(); showDay(shiftKey(key, 1)); });
      close.addEventListener('click', function (e) { e.stopPropagation(); hideDay(); });
      nav.appendChild(prev);
      nav.appendChild(next);
      head.appendChild(nav);
      head.appendChild(el('span', 'cal-day-pop-title', label));
      head.appendChild(close);
      dayPop.appendChild(head);

      var list = el('div', 'cal-day-pop-list');
      if (!events.length) {
        list.appendChild(el('div', 'cal-day-pop-empty', 'No events scheduled for this day.'));
      } else {
        events.forEach(function (ev) {
          var row = el('div', 'cal-day-pop-ev cal-' + (ev.kind || 'event'));
          row.appendChild(el('span', 'cal-day-pop-time', ev.time || 'All day'));
          var body = el('div', 'cal-day-pop-body');
          body.appendChild(el('div', 'cal-day-pop-ev-title', ev.title));
          if (ev.detail) body.appendChild(el('div', 'cal-day-pop-detail', ev.detail));
          row.appendChild(body);
          list.appendChild(row);
        });
      }
      dayPop.appendChild(list);

      var foot = el('div', 'cal-day-pop-foot');
      foot.appendChild(el('span', 'cal-day-pop-count', events.length + (events.length === 1 ? ' item' : ' items')));
      var openBtn = el('button', 'cal-day-pop-open', 'Open Calendar');
      openBtn.type = 'button';
      openBtn.addEventListener('click', function (e) { e.stopPropagation(); openDay(key); });
      foot.appendChild(openBtn);
      dayPop.appendChild(foot);
    }
    function showDay(key) {
      selectedKey = key;
      var d = parseKey(key);
      if (d.getFullYear() !== view.getFullYear() || d.getMonth() !== view.getMonth()) {
        view = new Date(d.getFullYear(), d.getMonth(), 1);
      }
      render();
      renderDayPopup(key);
      dayPop.classList.add('is-open');
    }
    function hideDay() {
      selectedKey = null;
      dayPop.classList.remove('is-open');
      render();
    }
    function render() {
      pop.textContent = '';
      var y = view.getFullYear(), m = view.getMonth(), events = CC.byDate();
      var today = CC.ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());

      var head = el('div', 'cal-pop-head');
      var prev = el('button', '', '\u25C0'), next = el('button', '', '\u25B6');
      prev.type = next.type = 'button';
      prev.setAttribute('aria-label', 'Previous month');
      next.setAttribute('aria-label', 'Next month');
      prev.addEventListener('click', function (e) { e.stopPropagation(); view = new Date(y, m - 1, 1); render(); });
      next.addEventListener('click', function (e) { e.stopPropagation(); view = new Date(y, m + 1, 1); render(); });
      head.appendChild(prev);
      head.appendChild(el('span', '', view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })));
      head.appendChild(next);
      pop.appendChild(head);

      var grid = el('div', 'cal-grid');
      DOW.forEach(function (d) { grid.appendChild(el('div', 'cal-dow', d)); });
      var first = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate();
      for (var i = 0; i < first; i++) grid.appendChild(el('div', ''));
      for (var d = 1; d <= dim; d++) {
        var key = CC.ymd(y, m + 1, d), evs = events[key] || [];
        var cls = 'cal-cell' + (key === today ? ' is-today' : '') + (key === selectedKey ? ' is-selected' : '') + (evs.length ? ' has-ev' : '');
        var b = el('button', cls, String(d));
        b.type = 'button';
        b.title = evs.length ? evs.length + ' item(s)' : 'No items';
        (function (k) { b.addEventListener('click', function (e) { e.stopPropagation(); showDay(k); }); })(key);
        grid.appendChild(b);
      }
      pop.appendChild(grid);

      var list = el('div', 'cal-daylist');
      for (var n = 1; n <= dim; n++) {
        var k2 = CC.ymd(y, m + 1, n), ev2 = events[k2] || [];
        var titles = ev2.filter(function (e) { return e.kind !== 'trip'; }).map(function (e) { return e.title; });
        if (!titles.length) titles = ev2.map(function (e) { return e.title; });
        var summary = ev2.length ? ev2.length + ' \u00B7 ' + Array.from(new Set(titles)).join(', ') : '\u2014';
        var rowCls = 'cal-row' + (k2 === today ? ' is-today' : '') + (k2 === selectedKey ? ' is-selected' : '');
        var row = el('button', rowCls);
        row.type = 'button';
        row.appendChild(el('span', 'cal-row-d', DOWL[new Date(y, m, n).getDay()] + ' ' + n));
        row.appendChild(el('span', 'cal-row-t', summary));
        (function (k) { row.addEventListener('click', function (e) { e.stopPropagation(); showDay(k); }); })(k2);
        list.appendChild(row);
      }
      pop.appendChild(list);
    }

    function setOpen(on) {
      if (on) { now = new Date(); view = new Date(now.getFullYear(), now.getMonth(), 1); render(); }
      else { selectedKey = null; dayPop.classList.remove('is-open'); }
      pop.classList.toggle('is-open', on);
      clock.setAttribute('aria-expanded', String(on));
    }
    clock.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!pop.classList.contains('is-open')); });
    clock.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!pop.classList.contains('is-open')); }
    });
    document.addEventListener('click', function (e) {
      if (pop.classList.contains('is-open') && !pop.contains(e.target) && !dayPop.contains(e.target) && e.target !== clock) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (dayPop.classList.contains('is-open')) hideDay();
      else if (pop.classList.contains('is-open')) setOpen(false);
    });

    /* Separate Calendar application window for a single day */
    var win = null, winFrame = null, winTitle = null, themeObserver = null;
    var THEME_VARS = [
      '--d-bg', '--d-surface', '--d-surface2', '--d-text', '--d-muted',
      '--d-accent', '--d-accent2', '--d-border',
      '--d-font-head', '--d-font-body', '--d-font-mono',
      '--d-radius', '--d-shadow', '--d-border-w'
    ];
    function syncWinTheme() {
      if (!winFrame) return;
      var doc;
      try { doc = winFrame.contentDocument; } catch (_e) { return; }
      if (!doc || !doc.documentElement) return;
      var src = document.documentElement;
      var dst = doc.documentElement;
      var cs = window.getComputedStyle(src);
      THEME_VARS.forEach(function (name) {
        var val = cs.getPropertyValue(name).trim();
        if (val) dst.style.setProperty(name, val);
        else dst.style.removeProperty(name);
      });
      var appStyle = src.getAttribute('data-app-style');
      if (appStyle) dst.setAttribute('data-app-style', appStyle);
      else dst.removeAttribute('data-app-style');
      var appFx = src.getAttribute('data-app-fx');
      if (appFx) dst.setAttribute('data-app-fx', appFx);
      else dst.removeAttribute('data-app-fx');
    }
    function openDay(key) {
      var src = 'calendar/index.html?date=' + encodeURIComponent(key);
      var label = parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      if (!win) {
        win = el('div', 'cal-win');
        win.setAttribute('role', 'dialog');
        win.setAttribute('aria-label', 'Calendar');
        var bar = el('div', 'cal-win-bar');
        winTitle = el('span', '');
        var close = el('button', '', 'X');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close calendar');
        close.addEventListener('click', function () { win.style.display = 'none'; winFrame.src = 'about:blank'; });
        bar.appendChild(winTitle);
        bar.appendChild(close);
        winFrame = el('iframe', '');
        winFrame.title = 'Calendar day breakdown';
        winFrame.addEventListener('load', syncWinTheme);
        win.appendChild(bar);
        win.appendChild(winFrame);
        document.body.appendChild(win);
        if (window.MutationObserver && !themeObserver) {
          themeObserver = new window.MutationObserver(syncWinTheme);
          themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-app-style', 'data-app-fx'] });
        }
        var drag = null;
        bar.addEventListener('pointerdown', function (e) {
          if (e.target === close) return;
          var r = win.getBoundingClientRect();
          drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
          bar.setPointerCapture(e.pointerId);
          winFrame.style.pointerEvents = 'none';
        });
        bar.addEventListener('pointermove', function (e) {
          if (!drag) return;
          win.style.left = Math.max(0, Math.min(window.innerWidth - 120, e.clientX - drag.dx)) + 'px';
          win.style.top = Math.max(0, Math.min(window.innerHeight - 60, e.clientY - drag.dy)) + 'px';
        });
        function endDrag() { drag = null; winFrame.style.pointerEvents = ''; }
        bar.addEventListener('pointerup', endDrag);
        bar.addEventListener('pointercancel', endDrag);
        win.style.left = Math.max(8, (window.innerWidth - 460) / 2) + 'px';
        win.style.top = Math.max(8, (window.innerHeight - 440) / 2 - 20) + 'px';
      }
      winTitle.textContent = 'Calendar \u2014 ' + label;
      win.style.display = 'flex';
      winFrame.src = src;
      syncWinTheme();
      setOpen(false);
    }
  })();
})();