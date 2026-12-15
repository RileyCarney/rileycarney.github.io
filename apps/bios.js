/* Pre-paint BIOS POST bootup sequence for /apps/ */
(function () {
  'use strict';

  var BOOT_KEY = 'carnsi_bios_boot';
  var NAME_PREFIX = BOOT_KEY + ':';
  var MAX_AGE_MS = 10000;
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
    return;
  }

  var root = document.documentElement;
  root.classList.add('is-bios-booting');

  var pageLoaded = document.readyState === 'complete';
  window.addEventListener(
    'load',
    function () {
      pageLoaded = true;
    },
    { once: true }
  );

  function startSequence() {
    var screen = document.getElementById('bios-boot-screen');
    var logEl = document.getElementById('bios-log');
    var statusEl = document.getElementById('bios-status');
    if (!screen || !logEl) {
      root.classList.remove('is-bios-booting');
      window.dispatchEvent(new CustomEvent('carnsi:bios-done'));
      return;
    }

    screen.setAttribute('aria-hidden', 'false');

    var timers = [];
    var finished = false;
    var sequenceDone = false;
    var waitStart = 0;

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
        root.classList.remove('is-bios-booting');
        root.classList.remove('is-bios-fading');
        screen.setAttribute('aria-hidden', 'true');
        window.dispatchEvent(new CustomEvent('carnsi:bios-done'));
      }, 280);
    }

    function tryFinishAfterSequence() {
      if (finished || !sequenceDone) return;
      if (pageLoaded || Date.now() - waitStart >= 1200) {
        finishBoot();
        return;
      }
      if (statusEl) {
        statusEl.textContent = 'AWAITING PAGE ASSETS...';
      }
      addTimer(tryFinishAfterSequence, 50);
    }

    function onSkipKey(e) {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finishBoot();
      }
    }

    function onSkipClick() {
      finishBoot();
    }

    document.addEventListener('keydown', onSkipKey);
    screen.addEventListener('click', onSkipClick);

    // Overall safety cap so the screen never stalls
    addTimer(finishBoot, 5000);

    var proto = (window.location && window.location.protocol) || 'https:';
    var platform = (navigator && navigator.platform) || 'Web';
    var viewport = window.innerWidth + 'x' + window.innerHeight;

    var steps = [
      { delay: 40, label: 'CARN.SI BIOS v2.6 ', value: '— Riley Carney (Seattle, WA)', tag: '[POST]' },
      { delay: 95, label: 'ARCHITECTURE   : ', value: 'Zero-Framework Static HTML5 / CSS3 / Vanilla JS', tag: '[OK]' },
      { delay: 150, label: 'HOST           : ', value: 'carn.si  (rileycarney.github.io)', tag: '' },
      { delay: 205, label: 'AUTHOR         : ', value: 'Riley Carney — AI Engineer & Principal Support Engineer', tag: '' },
      { delay: 265, label: 'SECURITY       : ', value: 'CSP Enforced | Referrer: no-referrer | 100% Client-Side', tag: '[OK]' },
      { delay: 325, label: 'DISCOVERY      : ', value: 'llms.txt Agent Manifests (/ , /portfolio/ , /apps/)', tag: '[OK]' },
      { delay: 385, label: 'SITE ROUTES    : ', value: '/ Hilbert Stage | /portfolio/ ArXiv CV | /apps/ Hub', tag: '' },
      { delay: 445, type: 'mem' },
      { delay: 780, label: 'MOUNT /apps/   : ', value: 'dashboard-design — 100 Dashboard Philosophies', tag: '[OK]' },
      { delay: 840, label: 'MOUNT /apps/   : ', value: 'general-design — Multi-Discipline Design Specs', tag: '[OK]' },
      { delay: 900, label: 'MOUNT /apps/   : ', value: 'website-design — 100 Website Design Archetypes', tag: '[OK]' },
      { delay: 960, label: 'MOUNT /apps/   : ', value: 'har-analyzer — HTTP Archive Inspector & Sanitizer', tag: '[OK]' },
      { delay: 1020, label: 'MOUNT /apps/   : ', value: 'rc-travel — Offline North America Trip Planner', tag: '[OK]' },
      { delay: 1080, label: 'MOUNT /apps/   : ', value: 'rc-typing — WPM Benchmark & Signed Certificates', tag: '[OK]' },
      { delay: 1140, label: 'MOUNT /apps/   : ', value: 'to-do-list — Encrypted Folder Task Organizer', tag: '[OK]' },
      { delay: 1210, label: 'CLIENT ENV     : ', value: platform + ' | ' + viewport + ' | ' + proto.replace(':', ''), tag: '[OK]' },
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
          sequenceDone = true;
          waitStart = Date.now();
          addTimer(tryFinishAfterSequence, 180);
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
