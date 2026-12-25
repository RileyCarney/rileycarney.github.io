/* Pre-paint BIOS POST bootup sequence (/ -> /start-up/ -> /apps/) */
(function () {
  'use strict';

  var BOOT_KEY = 'carnsi_bios_boot';
  var NAME_PREFIX = BOOT_KEY + ':';
  var MAX_AGE_MS = 10000;
  var appsUrl = window.location.protocol === 'file:' ? '../apps/index.html' : '../apps/';
  var bootTs = 0;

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
      return line;
    }

    function finishBoot() {
      if (finished) return;
      finished = true;
      clearAllTimers();
      document.removeEventListener('keydown', onSkipKey);
      screen.removeEventListener('click', onSkipClick);

      if (statusEl) {
        statusEl.textContent = 'DESKTOP READY';
      }

      root.classList.add('is-bios-fading');
      window.setTimeout(function () {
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

    function onSkipClick() {
      finishBoot();
    }

    document.addEventListener('keydown', onSkipKey);
    screen.addEventListener('click', onSkipClick);

    var proto = (window.location && window.location.protocol) || 'https:';
    var platform = (navigator && navigator.platform) || 'Web';
    var ua = (navigator && navigator.userAgent) || '';
    var osName = /Windows/i.test(ua) ? 'Windows' : /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Mac/i.test(ua) ? 'macOS' : /Linux|X11/i.test(ua) ? 'Linux' : platform;
    var okEnv = window.innerWidth > 0 && window.innerHeight > 0;
    var viewport = window.innerWidth + 'x' + window.innerHeight;

    var steps = [
      { delay: 40, label: 'HOST           : ', value: 'CARN.SI', tag: '' },
      { delay: 95, label: 'ARCHITECTURE   : ', value: 'HTML5, CSS3, Vanilla JS', tag: '' },
      { delay: 205, label: 'AUTHOR         : ', value: 'Riley Carney', tag: '' },
      { delay: 265, label: 'SECURITY       : ', value: 'CSP Enforced, Primarily Client-Side', tag: '' },
      { delay: 325, label: 'DISCOVERY      : ', value: '/portfolio/, /apps/', tag: '' },
      { delay: 445, type: 'mem' },
      { delay: 780, label: 'MOUNT /apps/   : ', value: 'dashboard-design | 100 Dashboard Philosophies', tag: '[OK]' },
      { delay: 840, label: 'MOUNT /apps/   : ', value: 'general-design | Multi-Discipline Design Specs', tag: '[OK]' },
      { delay: 870, label: 'MOUNT /apps/   : ', value: 'icon-design | 100 Icon Design Styles & Subjects', tag: '[OK]' },
      { delay: 900, label: 'MOUNT /apps/   : ', value: 'website-design | 100 Website Design Archetypes', tag: '[OK]' },
      { delay: 960, label: 'MOUNT /apps/   : ', value: 'har-analyzer | HTTP Archive Inspector & Sanitizer', tag: '[OK]' },
      { delay: 1020, label: 'MOUNT /apps/   : ', value: 'rc-travel | Offline North America Trip Planner', tag: '[OK]' },
      { delay: 1080, label: 'MOUNT /apps/   : ', value: 'rc-typing | WPM Benchmark & Signed Certificates', tag: '[OK]' },
      { delay: 1140, label: 'MOUNT /apps/   : ', value: 'to-do-list | Encrypted Folder Task Organizer', tag: '[OK]' },
      { delay: 1175, label: 'MOUNT /apps/   : ', value: 'amazon-returns | QR Return & Order Tracker', tag: '[OK]' },
      { delay: 1210, label: 'CLIENT ENV     : ', value: osName + ', ' + viewport + ', ' + proto.replace(':', ''), tag: okEnv ? '[OK]' : '[FAIL]', tagKind: okEnv ? '' : 'warn' },
      { delay: 1290, label: 'APPS.EXE       : ', value: 'Initializing desktop environment...', tag: '[READY]' }
    ];

    steps.forEach(function (step, idx) {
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

        if (idx === steps.length - 1) {
          addTimer(function () {
            if (finished) return;
            if (statusEl) {
              const cursor = statusEl.querySelector('.bios-cursor');
              statusEl.textContent = 'PRESS ANY KEY TO CONTINUE';
              if (cursor) statusEl.appendChild(cursor);
            }
          }, 180);
        }
      }, step.delay);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSequence, { once: true });
  } else {
    startSequence();
  }
})();
