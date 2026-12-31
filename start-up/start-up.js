/* Pre-paint BIOS POST bootup sequence (/ -> /start-up/ -> /apps/) */
(function () {
  'use strict';

  var BOOT_KEY = 'carnsi_bios_boot';
  var NAME_PREFIX = BOOT_KEY + ':';
  var RI_INTRO_KEY = 'carnsi_ri_intro_pending';
  var RI_INTRO_SEEN_KEY = 'carnsi_ri_intro_seen_v1';
  var MAX_AGE_MS = 10000;
  var appsUrl = window.location.protocol === 'file:' ? '../apps/index.html' : '../apps/';
  var bootTs = 0;

  function markRiIntroPending() {
    var seen = false;
    try {
      seen = localStorage.getItem(RI_INTRO_SEEN_KEY) === '1';
    } catch (_errSeen) {
      // Ignore localStorage restrictions
    }
    if (seen) return;
    var ts = String(Date.now());
    try {
      sessionStorage.setItem(RI_INTRO_KEY, ts);
    } catch (_errStorage) {
      // Ignore sessionStorage restrictions
    }
    try {
      window.name = RI_INTRO_KEY + ':' + ts;
    } catch (_errName) {
      // Ignore window.name restrictions
    }
  }

  try {
    var winName = window.name || '';
    if (winName.indexOf(NAME_PREFIX) === 0) {
      bootTs = Number(winName.slice(NAME_PREFIX.length));
      window.name = '';
    }
  } catch (_errName) {
    // Ignore window.name restrictions
  }

  try {
    var stored = sessionStorage.getItem(BOOT_KEY);
    if (stored) {
      sessionStorage.removeItem(BOOT_KEY);
      var parsed = Number(stored);
      if (parsed && (!bootTs || parsed > bootTs)) {
        bootTs = parsed;
      }
    }
  } catch (_errStorage) {
    // Ignore sessionStorage restrictions
  }

  var reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  if (reducedMotion || !bootTs || Date.now() - bootTs > MAX_AGE_MS || Date.now() - bootTs < -5000) {
    window.location.replace(appsUrl);
    return;
  }

  var root = document.documentElement;
  root.classList.add('is-bios-booting');

  function startSequence() {
    var screen = document.getElementById('bios-boot-screen');
    var logEl = document.getElementById('bios-log');
    var statusEl = document.getElementById('bios-status');
    if (!screen || !logEl) {
      window.location.replace(appsUrl);
      return;
    }

    screen.setAttribute('aria-hidden', 'false');

    var timers = [];
    var finished = false;

    function addTimer(fn, delay) {
      var id = window.setTimeout(fn, delay);
      timers.push(id);
      return id;
    }

    function clearAllTimers() {
      for (var i = 0; i < timers.length; i++) {
        clearTimeout(timers[i]);
      }
      timers.length = 0;
    }

    function appendLine(label, value, tag, tagKind) {
      var line = document.createElement('div');
      line.className = 'bios-line';

      if (label) {
        var lblSpan = document.createElement('span');
        lblSpan.className = 'bios-label';
        lblSpan.textContent = label;
        line.appendChild(lblSpan);
      }

      if (value) {
        var valSpan = document.createElement('span');
        valSpan.className = 'bios-val';
        valSpan.textContent = value;
        line.appendChild(valSpan);
      }

      if (tag) {
        var tagSpan = document.createElement('span');
        tagSpan.className = tagKind === 'warn' ? 'bios-warn' : 'bios-ok';
        tagSpan.textContent = ' ' + tag;
        line.appendChild(tagSpan);
      }

      logEl.appendChild(line);
      logEl.scrollTop = logEl.scrollHeight;
      return line;
    }

    function finishBoot() {
      if (finished) return;
      finished = true;
      clearAllTimers();
      document.removeEventListener('keydown', onSkipKey);
      screen.removeEventListener('mousedown', onSkipMouseDown);

      if (statusEl) {
        statusEl.textContent = 'DESKTOP READY';
      }

      root.classList.add('is-bios-fading');
      window.setTimeout(function () {
        screen.removeEventListener('contextmenu', onSkipContextMenu);
        markRiIntroPending();
        window.location.replace(appsUrl);
      }, 280);
    }

    function onSkipKey(e) {
      if (e.key === 'Shift' || e.key === 'CapsLock' || /^F\d+$/.test(e.key)) return;
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        finishBoot();
      }
    }

    function onSkipMouseDown(e) {
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        e.preventDefault();
        finishBoot();
      }
    }

    function onSkipContextMenu(e) {
      e.preventDefault();
      if (!finished) {
        finishBoot();
      }
    }

    document.addEventListener('keydown', onSkipKey);
    screen.addEventListener('mousedown', onSkipMouseDown);
    screen.addEventListener('contextmenu', onSkipContextMenu);

    var proto = (window.location && window.location.protocol) || 'https:';
    var platform = (navigator && navigator.platform) || 'Web';
    var ua = (navigator && navigator.userAgent) || '';
    var osName = /Windows/i.test(ua) ? 'Windows' : /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Mac/i.test(ua) ? 'macOS' : /Linux|X11/i.test(ua) ? 'Linux' : platform;
    var okEnv = window.innerWidth > 0 && window.innerHeight > 0;
    var viewport = window.innerWidth + 'x' + window.innerHeight;

    var introSteps = [
      { delay: 40, label: 'HOST           : ', value: 'CARN.SI', tag: '' },
      { delay: 95, label: 'ARCHITECTURE   : ', value: 'HTML5, CSS3, Vanilla JS', tag: '' },
      { delay: 205, label: 'AUTHOR         : ', value: 'm_Riley', tag: '' },
      { delay: 265, label: 'SECURITY       : ', value: 'CSP Enforced, Primarily Client-Side', tag: '' },
      { delay: 325, label: 'DISCOVERY      : ', value: '/portfolio/, /apps/', tag: '' },
      { delay: 445, type: 'mem' }
    ];

    introSteps.forEach(function (step) {
      addTimer(function () {
        if (finished) return;

        if (step.type === 'mem') {
          var memLine = appendLine('MEM TEST       : ', '0K', '');
          var valNode = memLine.querySelector('.bios-val');
          var counts = [8192, 16384, 32768, 49152, 65536];
          counts.forEach(function (kb, ci) {
            addTimer(function () {
              if (finished || !valNode) return;
              valNode.textContent = kb + 'K';
              if (ci === counts.length - 1) {
                var okSpan = document.createElement('span');
                okSpan.className = 'bios-ok';
                okSpan.textContent = ' [OK]';
                memLine.appendChild(okSpan);
              }
            }, (ci + 1) * 55);
          });
          return;
        }

        appendLine(step.label, step.value, step.tag, step.tagKind);
      }, step.delay);
    });

    addTimer(function () {
      if (finished) return;
      appendLine('CLIENT ENV     : ', osName + ', ' + viewport + ', ' + proto.replace(':', ''), okEnv ? '[OK]' : '[FAIL]', okEnv ? '' : 'warn');
    }, 780);

    addTimer(function () {
      if (finished) return;
      appendLine('APPS.EXE       : ', 'Initializing desktop environment...', '[READY]');
      if (statusEl) {
        var cursor = statusEl.querySelector('.bios-cursor');
        statusEl.textContent = 'READY. PRESS ANY KEY OR CLICK TO CONTINUE';
        if (cursor) statusEl.appendChild(cursor);
      }
    }, 860);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSequence, { once: true });
  } else {
    startSequence();
  }
})();
