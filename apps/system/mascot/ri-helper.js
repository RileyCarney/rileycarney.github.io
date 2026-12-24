/* ==========================================================================
   apps/system/mascot/ri-helper.js
   Offline, deterministic helper UI for "Ri":
     - Accessible speech bubble, suggestion chips, confirm chips, command box.
     - Natural-date parser (unit-tested in Node).
     - Intent matcher operating the allowlisted RCRiBridge & Calendar first.
   Never uses innerHTML, never logs/persists user prompts.
   ========================================================================== */
(function (root) {
  'use strict';

  var WEEKDAYS = {
    sun: 0, sunday: 0,
    mon: 1, monday: 1,
    tue: 2, tues: 2, tuesday: 2,
    wed: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5,
    sat: 6, saturday: 6
  };

  var MONTHS = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toYmd(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatReadableDate(ymd) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) return String(ymd || '');
    var dt = new Date(+m[1], +m[2] - 1, +m[3]);
    try {
      return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    } catch (_e) {
      return ymd;
    }
  }

  function parseTimeFromText(text) {
    var m = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
    if (m) {
      var h = parseInt(m[1], 10);
      var mm = m[2] ? parseInt(m[2], 10) : 0;
      var ap = m[3].toLowerCase();
      if (h < 1 || h > 12 || mm < 0 || mm > 59) return null;
      if (ap === 'pm' && h !== 12) h += 12;
      if (ap === 'am' && h === 12) h = 0;
      return h * 60 + mm;
    }
    var m24 = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text);
    if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
    return null;
  }

  /**
   * Parse common natural date phrases relative to refDate.
   * Returns { date: 'YYYY-MM-DD', label: string } or { ambiguous: true } or null.
   */
  function parseNaturalDate(raw, refDate) {
    var text = String(raw || '').toLowerCase();
    var base = refDate instanceof Date ? new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()) : new Date();
    base.setHours(0, 0, 0, 0);

    var iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
    if (iso) {
      var idt = new Date(+iso[1], +iso[2] - 1, +iso[3]);
      if (idt.getFullYear() === +iso[1] && idt.getMonth() === +iso[2] - 1 && idt.getDate() === +iso[3]) {
        return { date: toYmd(idt), label: iso[0] };
      }
      return { ambiguous: true };
    }

    if (/\btoday\b/.test(text)) return { date: toYmd(base), label: 'today' };
    if (/\btomorrow\b/.test(text)) {
      var tm = new Date(base); tm.setDate(tm.getDate() + 1);
      return { date: toYmd(tm), label: 'tomorrow' };
    }
    if (/\byesterday\b/.test(text)) {
      var yd = new Date(base); yd.setDate(yd.getDate() - 1);
      return { date: toYmd(yd), label: 'yesterday' };
    }

    var monthRe = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?\b/;
    var mm = monthRe.exec(text);
    if (mm) {
      var mo = MONTHS[mm[1]];
      var day = parseInt(mm[2], 10);
      var yr = mm[3] ? parseInt(mm[3], 10) : base.getFullYear();
      var mdt = new Date(yr, mo, day);
      if (mdt.getMonth() !== mo || mdt.getDate() !== day) return { ambiguous: true };
      if (!mm[3] && mdt < base) mdt.setFullYear(yr + 1);
      return { date: toYmd(mdt), label: mm[0] };
    }

    var wdRe = /\b(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\b/;
    var wm = wdRe.exec(text);
    if (wm) {
      var target = WEEKDAYS[wm[2]];
      var diff = (target - base.getDay() + 7) % 7;
      if (diff === 0 && wm[1]) diff = 7;
      else if (wm[1]) diff += (diff < 7 ? 0 : 0); // next <weekday> moves to upcoming occurrence
      if (wm[1] && diff === 0) diff = 7;
      var wdt = new Date(base);
      wdt.setDate(wdt.getDate() + diff);
      return { date: toYmd(wdt), label: wm[0].trim() };
    }

    if (/\bnext week\b/.test(text)) {
      var nw = new Date(base);
      nw.setDate(nw.getDate() + 7);
      return { date: toYmd(nw), label: 'next week' };
    }

    var bareDay = /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(text);
    if (bareDay) {
      return { ambiguous: true };
    }

    return null;
  }

  function matchApp(query, apps) {
    var q = String(query || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim();
    if (!q || !Array.isArray(apps)) return null;
    var best = null;
    var bestScore = 0;
    apps.forEach(function (app) {
      var slug = String(app.slug || '').toLowerCase();
      var title = String(app.title || app.name || slug).toLowerCase();
      var tags = Array.isArray(app.tags) ? app.tags.join(' ').toLowerCase() : '';
      var hay = slug + ' ' + title + ' ' + tags;
      var score = 0;
      if (q === slug || q === title) score = 100;
      else if (slug && q.indexOf(slug) !== -1) score = 80;
      else if (title && q.indexOf(title) !== -1) score = 75;
      else if (slug && slug.indexOf(q) !== -1) score = 60;
      else if (title && title.indexOf(q) !== -1) score = 55;
      else {
        var words = q.split(/\s+/).filter(function (w) { return w.length >= 3; });
        words.forEach(function (w) {
          if (hay.indexOf(w) !== -1) score += 20;
        });
      }
      if (score > bestScore) {
        bestScore = score;
        best = app;
      }
    });
    return bestScore >= 20 ? best : null;
  }

  /**
   * Deterministic offline intent matcher.
   */
  function matchIntent(raw, apps, refDate) {
    var text = String(raw || '').trim();
    var lower = text.toLowerCase();
    if (!lower) return { type: 'help' };

    if (/^(help|what can you do|\?)/.test(lower)) return { type: 'help' };
    if (/\b(hide yourself|hide ri|go away|turn off ri)\b/.test(lower)) return { type: 'hide' };
    if (/\b(climb|rock climb|do a flip|show off)\b/.test(lower)) return { type: 'climb' };
    if (/\b(close all|close everything)\b/.test(lower)) return { type: 'closeAll', confirm: true };
    if (/\b(tidy|tile windows|arrange windows|clean up)\b/.test(lower)) return { type: 'tileWindows' };
    if (/\b(what apps|list apps|show apps|all apps)\b/.test(lower)) return { type: 'listApps' };
    if (/\b(open|show|launch)\s+(the\s+)?(app\s+)?manager\b|\bsettings\b/.test(lower)) return { type: 'openManager' };

    // Calendar intents (Tier 1 priority)
    if (/\bnext event\b|\bupcoming\b/.test(lower)) return { type: 'calendar.nextEvent' };
    if (/\b(add|schedule|create|book)\b/.test(lower) && (/\bcalendar\b|\bevent\b/.test(lower) || parseNaturalDate(lower, refDate))) {
      var addDate = parseNaturalDate(lower, refDate);
      var addTime = parseTimeFromText(lower);
      if (addDate && addDate.ambiguous) return { type: 'calendar.ambiguousDate' };
      var cleaned = text
        .replace(/\b(add|schedule|create|book)\b/ig, '')
        .replace(/\b(to|on|at|my|the|calendar|event|for)\b/ig, ' ')
        .replace(/\b(today|tomorrow|yesterday|next week)\b/ig, '')
        .replace(/\b(next\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)\b/ig, '')
        .replace(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{4})?\b/ig, '')
        .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '')
        .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/ig, '')
        .replace(/\b([01]?\d|2[0-3]):[0-5]\d\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (addDate && cleaned) {
        return {
          type: 'calendar.addEvent',
          title: cleaned,
          date: addDate.date,
          startMin: addTime,
          allDay: addTime === null,
          confirm: true
        };
      }
      if (/\bcalendar\b/.test(lower)) return { type: 'calendar.open' };
    }
    if (/\b(what'?s on|events?|agenda|schedule)\b/.test(lower)) {
      var listDate = parseNaturalDate(lower, refDate);
      if (listDate && listDate.ambiguous) return { type: 'calendar.ambiguousDate' };
      if (listDate) return { type: 'calendar.listEvents', date: listDate.date };
      return { type: 'calendar.listEvents', date: toYmd(refDate instanceof Date ? refDate : new Date()) };
    }
    if (/\b(calendar|go to|back to today)\b/.test(lower)) {
      if (/\bback to today\b|\btoday\b/.test(lower) && /\bcalendar|today\b/.test(lower)) {
        return { type: 'calendar.today' };
      }
      var goDate = parseNaturalDate(lower, refDate);
      if (goDate && goDate.ambiguous) return { type: 'calendar.ambiguousDate' };
      if (goDate) return { type: 'calendar.goto', date: goDate.date };
      if (/\bcalendar\b/.test(lower)) return { type: 'calendar.open' };
    }

    // Window operations on named apps
    var winMatch = /\b(close|focus|minimi[sz]e|maximi[sz]e)\s+(.+)/.exec(lower);
    if (winMatch) {
      var op = winMatch[1].replace('minamise', 'minimize').replace('minimise', 'minimize').replace('maximise', 'maximize');
      var targetApp = matchApp(winMatch[2], apps);
      if (targetApp) return { type: 'windowOp', op: op, slug: targetApp.slug, title: targetApp.title || targetApp.slug };
    }

    // Open / launch app
    var openMatch = /\b(open|launch|start|run)\s+(.+)/.exec(lower);
    if (openMatch) {
      var app = matchApp(openMatch[2], apps);
      if (app) return { type: 'openApp', slug: app.slug, title: app.title || app.slug };
    }

    // Bare app name fallback
    var bareApp = matchApp(lower, apps);
    if (bareApp) return { type: 'openApp', slug: bareApp.slug, title: bareApp.title || bareApp.slug };

    return { type: 'fallback' };
  }

  /* ---- UI (browser only) ---- */
  var panel = null;
  var logEl = null;
  var chipsEl = null;
  var inputEl = null;
  var modeSelect = null;
  var riCanvas = null;
  var riCtx = null;

  function say(text, chips) {
    if (!logEl) return;
    logEl.textContent = String(text || '');
    if (!chipsEl) return;
    chipsEl.textContent = '';
    (chips || []).forEach(function (c) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ri-chip' + (c.confirm ? ' is-confirm' : '');
      btn.textContent = c.label;
      btn.addEventListener('click', function () { c.onClick(); });
      chipsEl.appendChild(btn);
    });
  }

  function defaultChips() {
    return [
      { label: "What's on today?", onClick: function () { runCommand("what's on today"); } },
      { label: 'Open app…', onClick: function () { runCommand('list apps'); } },
      { label: 'Tidy windows', onClick: function () { runCommand('tidy windows'); } },
      { label: 'Climb now', onClick: function () { runCommand('climb'); } },
      { label: 'Hide Ri', onClick: function () { runCommand('hide ri'); } }
    ];
  }

  var portraitTimer = 0;
  var portraitIdx = 0;

  function drawHelperPortrait() {
    if (!riCtx || !root.RCRiSprites || !root.RCRiRender) return;
    riCtx.clearRect(0, 0, riCanvas.width, riCanvas.height);
    var seq = root.RCRiSprites.ANIMATIONS.wave;
    var idleSeq = root.RCRiSprites.ANIMATIONS.idle;
    var frame = (portraitIdx < 6) ? seq[portraitIdx % seq.length] : ((portraitIdx % 20 === 0) ? idleSeq[1] : idleSeq[0]);
    root.RCRiRender.drawFrame(riCtx, frame, 0, 0, 2, false, 1);
  }

  function stepHelperPortrait(dt) {
    if (!panel || panel.hidden) {
      if (root.RCRiRender) root.RCRiRender.stopLoop(stepHelperPortrait);
      return;
    }
    portraitTimer += dt;
    if (portraitTimer >= 0.18) {
      portraitTimer = 0;
      portraitIdx = (portraitIdx + 1) % 40;
      drawHelperPortrait();
    }
  }

  function formatMin(min) {
    var h = Math.floor(min / 60);
    var m = min % 60;
    var ap = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + pad2(m) + ' ' + ap;
  }

  async function ensureCalendarAndSend(date, action, args) {
    var bridge = root.RCRiBridge;
    if (!bridge) return { ok: false, error: 'Bridge unavailable.' };
    bridge.openCalendar(date);
    if (!action) return { ok: true };
    var ready = await bridge.waitForCapability('calendar', action, 3500);
    if (!ready) return { ok: false, error: 'Calendar is still loading. Try again in a moment.' };
    return bridge.sendToApp('calendar', action, args);
  }

  async function runCommand(text) {
    var bridge = root.RCRiBridge;
    var director = root.RCRiDirector;
    var apps = bridge ? bridge.listApps() : [];
    var intent = matchIntent(text, apps, new Date());

    switch (intent.type) {
      case 'help':
        say('I can open and arrange apps, climb the wall, and manage your Calendar. Try:', defaultChips());
        break;

      case 'hide':
        if (director) director.setShowMode('off');
        if (modeSelect) modeSelect.value = 'off';
        say('Okay, I will stay hidden. Summon me anytime with Alt+H or the Ri button.', [
          { label: 'Show occasionally', onClick: function () {
            if (director) director.setShowMode('occasional');
            if (modeSelect) modeSelect.value = 'occasional';
            say("I'm back on occasional climbs!", defaultChips());
          } }
        ]);
        break;

      case 'climb':
        if (director && director.triggerClimbNow()) {
          close();
        } else {
          say("I can't climb right now (check Show Ri mode or reduced motion).", defaultChips());
        }
        break;

      case 'listApps':
        if (!apps.length) {
          say('No apps discovered yet.', defaultChips());
        } else {
          say('Click an app to open it:', apps.slice(0, 12).map(function (a) {
            return {
              label: a.title || a.slug,
              onClick: function () { openWithChoreography(a.slug, a.title || a.slug); }
            };
          }));
        }
        break;

      case 'openManager':
        if (bridge) bridge.openManager();
        say('Opened Manager.', defaultChips());
        break;

      case 'tileWindows':
        if (bridge) bridge.tileWindows();
        say('Tidied up open windows.', defaultChips());
        break;

      case 'closeAll':
        say('Close all open windows?', [
          { label: 'Confirm close all', confirm: true, onClick: function () {
            if (bridge) bridge.closeAllApps();
            say('Closed all windows.', defaultChips());
          } },
          { label: 'Cancel', onClick: function () { say('Cancelled.', defaultChips()); } }
        ]);
        break;

      case 'windowOp':
        if (!bridge) break;
        if (intent.op === 'close') bridge.closeApp(intent.slug);
        else if (intent.op === 'focus') bridge.focusApp(intent.slug);
        else if (intent.op === 'minimize') bridge.minimizeApp(intent.slug);
        else if (intent.op === 'maximize') bridge.maximizeApp(intent.slug);
        say('Done: ' + intent.op + ' ' + intent.title + '.', defaultChips());
        break;

      case 'openApp':
        openWithChoreography(intent.slug, intent.title);
        break;

      case 'calendar.open':
        if (bridge) bridge.openCalendar();
        say('Opened Calendar.', defaultChips());
        break;

      case 'calendar.today': {
        var today = toYmd(new Date());
        var resT = await ensureCalendarAndSend(today, 'calendar.goto', { date: today });
        say(resT.ok ? 'Jumped Calendar to today.' : (resT.error || 'Opened Calendar.'), defaultChips());
        break;
      }

      case 'calendar.goto': {
        var resG = await ensureCalendarAndSend(intent.date, 'calendar.goto', { date: intent.date });
        say(resG.ok ? ('Showing Calendar for ' + formatReadableDate(intent.date) + '.') : (resG.error || 'Opened Calendar.'), defaultChips());
        break;
      }

      case 'calendar.listEvents': {
        var resL = await ensureCalendarAndSend(intent.date, 'calendar.listEvents', { date: intent.date });
        if (!resL.ok) {
          say(resL.error || 'Could not read Calendar events.', defaultChips());
        } else {
          var items = (resL.data && resL.data.events) || [];
          if (!items.length) {
            say('Nothing scheduled on ' + formatReadableDate(intent.date) + '.', defaultChips());
          } else {
            var lines = items.map(function (ev) { return '• ' + (ev.time || 'All day') + ' — ' + ev.title; });
            say(formatReadableDate(intent.date) + ':\n' + lines.join('\n'), defaultChips());
          }
        }
        break;
      }

      case 'calendar.nextEvent': {
        var resN = await ensureCalendarAndSend(toYmd(new Date()), 'calendar.nextEvent', {});
        if (!resN.ok) {
          say(resN.error || 'Could not check your next event.', defaultChips());
        } else if (!resN.data || !resN.data.event) {
          say('No upcoming events found.', defaultChips());
        } else {
          var ne = resN.data.event;
          say('Next up: ' + ne.title + ' on ' + formatReadableDate(ne.date) + ' (' + (ne.time || 'All day') + ').', defaultChips());
        }
        break;
      }

      case 'calendar.ambiguousDate':
        say('Which month/day did you mean? Try e.g. "Jan 5" or "Friday".', defaultChips());
        break;

      case 'calendar.addEvent': {
        var when = formatReadableDate(intent.date) + (intent.allDay ? ' (all day)' : ' at ' + formatMin(intent.startMin));
        say('Add "' + intent.title + '" on ' + when + '?', [
          { label: 'Confirm add', confirm: true, onClick: async function () {
            var payload = {
              title: intent.title,
              date: intent.date,
              allDay: intent.allDay,
              startMin: intent.allDay ? 0 : intent.startMin,
              endMin: intent.allDay ? 1439 : Math.min(1439, intent.startMin + 60)
            };
            var resA = await ensureCalendarAndSend(intent.date, 'calendar.addEvent', payload);
            say(resA.ok ? ('Added "' + intent.title + '" to ' + when + '.') : (resA.error || 'Could not add event.'), defaultChips());
          } },
          { label: 'Cancel', onClick: function () { say('Cancelled.', defaultChips()); } }
        ]);
        break;
      }

      default:
        say("I can't do that yet. Try opening an app or asking about your Calendar.", defaultChips());
        break;
    }
  }

  function openWithChoreography(slug, title) {
    var bridge = root.RCRiBridge;
    var director = root.RCRiDirector;
    var icon = document.querySelector('[data-app-slug="' + slug + '"], #desktop-icon-' + slug);
    say('Opening ' + title + '…', defaultChips());
    if (director && icon) {
      director.pointAtElement(icon, 550, function () {
        if (bridge) bridge.openApp(slug);
      });
    } else if (bridge) {
      bridge.openApp(slug);
    }
  }

  function ensureUI() {
    if (panel) return;
    panel = document.createElement('section');
    panel.id = 'ri-helper';
    panel.className = 'ri-helper';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Ri helper');
    panel.hidden = true;

    var header = document.createElement('div');
    header.className = 'ri-helper-header';
    var title = document.createElement('span');
    title.className = 'ri-helper-title';
    var hex = document.createElement('span');
    hex.className = 'ri-taskbar-hex';
    hex.setAttribute('aria-hidden', 'true');
    title.appendChild(hex);
    title.appendChild(document.createTextNode('Ri'));

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ri-helper-close';
    closeBtn.setAttribute('aria-label', 'Close Ri');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', close);
    header.appendChild(title);
    header.appendChild(closeBtn);

    var stage = document.createElement('div');
    stage.className = 'ri-helper-stage';
    riCanvas = document.createElement('canvas');
    riCanvas.className = 'ri-helper-canvas';
    riCanvas.width = 48;
    riCanvas.height = 64;
    riCanvas.setAttribute('aria-hidden', 'true');

    logEl = document.createElement('div');
    logEl.className = 'ri-helper-log';
    logEl.setAttribute('aria-live', 'polite');
    stage.appendChild(riCanvas);
    stage.appendChild(logEl);

    chipsEl = document.createElement('div');
    chipsEl.className = 'ri-helper-chips';

    var form = document.createElement('form');
    form.className = 'ri-helper-form';
    inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.className = 'ri-helper-input';
    inputEl.placeholder = 'Ask Ri (e.g. "what\'s on Friday?")';
    inputEl.setAttribute('aria-label', 'Ask Ri');
    var sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'ri-helper-send';
    sendBtn.textContent = 'Ask';
    form.appendChild(inputEl);
    form.appendChild(sendBtn);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var val = inputEl.value.trim();
      inputEl.value = '';
      if (val) runCommand(val);
    });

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
    panel.appendChild(stage);
    panel.appendChild(chipsEl);
    panel.appendChild(form);
    panel.appendChild(settings);
    document.body.appendChild(panel);

    makeDraggable(panel, panel);

    panel.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      }
    });

    drawHelperPortrait();
    say('Hi! I am Ri. Ask me about your Calendar or any app.', defaultChips());
  }

  function clampPanelPosition(el, left, top) {
    var rect = el.getBoundingClientRect();
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var w = rect.width || 320;
    var h = rect.height || 200;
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

  function open() {
    ensureUI();
    if (modeSelect && root.RCRiDirector) {
      modeSelect.value = root.RCRiDirector.getShowMode();
    }
    panel.hidden = false;
    portraitIdx = 0;
    portraitTimer = 0;
    drawHelperPortrait();
    if (root.RCRiRender && !root.RCRiRender.prefersReducedMotion()) {
      root.RCRiRender.startLoop(stepHelperPortrait);
    }
    if (inputEl) inputEl.focus();
  }

  function close() {
    if (panel) panel.hidden = true;
    if (root.RCRiRender) root.RCRiRender.stopLoop(stepHelperPortrait);
  }

  function toggle() {
    if (panel && !panel.hidden) close();
    else open();
  }

  function makeFloatingButton(btn) {
    if (!btn || btn.__riFloating) return;
    btn.__riFloating = true;
    // Reparent to body so it floats freely over the entire viewport as an overlay.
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
      toggle();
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
          toggle();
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
    parseNaturalDate: parseNaturalDate,
    parseTimeFromText: parseTimeFromText,
    matchIntent: matchIntent,
    open: open,
    close: close,
    toggle: toggle,
    runCommand: runCommand,
    initDesktopBindings: initDesktopBindings
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiHelper;
  }
  if (root) {
    root.RCRiHelper = RiHelper;
  }
})(typeof window !== 'undefined' ? window : globalThis);
