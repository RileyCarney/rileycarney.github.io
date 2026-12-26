/* Pre-paint BIOS POST bootup sequence (/ -> /start-up/ -> /apps/) */
(function () {
  'use strict';

  var BOOT_KEY = 'carnsi_bios_boot';
  var NAME_PREFIX = BOOT_KEY + ':';
  var MAX_AGE_MS = 10000;
  var HIDDEN_APPS_KEY = 'carnsi_hidden_apps_v1';
  var TREE_CACHE_KEY = 'carnsi_apps_hub_tree_v2';
  var INSTALLED_DB_NAME = 'rc-installed-apps';
  var INSTALLED_STORE = 'apps';
  var DEFAULT_UNHIDDEN_SLUGS = { calendar: true };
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
      logEl.scrollTop = logEl.scrollHeight;
      return line;
    }

    function readHiddenApps() {
      try {
        var raw = localStorage.getItem(HIDDEN_APPS_KEY);
        if (!raw) return { hasSaved: false, set: Object.create(null) };
        var parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { hasSaved: false, set: Object.create(null) };
        var set = Object.create(null);
        for (var i = 0; i < parsed.length; i++) {
          if (typeof parsed[i] === 'string' && parsed[i].trim()) {
            set[parsed[i].trim().toLowerCase()] = true;
          }
        }
        return { hasSaved: true, set: set };
      } catch (_err) {
        return { hasSaved: false, set: Object.create(null) };
      }
    }

    function extractQuotedMap(src, constName) {
      var map = Object.create(null);
      var re = new RegExp('const\\s+' + constName + '\\s*=\\s*\\{([\\s\\S]*?)\\};');
      var m = src.match(re);
      if (!m) return map;
      var pairRe = /['"]([^'"]+)['"]\s*:\s*['"]((?:\\.|[^'"])*)['"]/g;
      var pm;
      while ((pm = pairRe.exec(m[1])) !== null) {
        map[pm[1].toLowerCase()] = pm[2].replace(/\\'/g, "'").replace(/\\"/g, '"');
      }
      return map;
    }

    function extractFallbackSlugs(src) {
      var slugs = [];
      var m = src.match(/const\s+OFFLINE_FALLBACK_APPS\s*=\s*\[([\s\S]*?)\];/);
      if (!m) return slugs;
      var slugRe = /slug\s*:\s*['"]([^'"]+)['"]/g;
      var sm;
      while ((sm = slugRe.exec(m[1])) !== null) {
        slugs.push(sm[1]);
      }
      return slugs;
    }

    function extractDefaultUnhidden(src) {
      var set = Object.create(null);
      var m = src.match(/const\s+DEFAULT_UNHIDDEN_APP_SLUGS\s*=\s*new\s+Set\(\[([\s\S]*?)\]\);/);
      if (!m) return null;
      var itemRe = /['"]([^'"]+)['"]/g;
      var im;
      while ((im = itemRe.exec(m[1])) !== null) {
        set[im[1].trim().toLowerCase()] = true;
      }
      return set;
    }

    function readCachedTreeSlugs() {
      var slugs = [];
      try {
        var raw = sessionStorage.getItem(TREE_CACHE_KEY);
        if (!raw) return slugs;
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.apps)) {
          for (var i = 0; i < parsed.apps.length; i++) {
            var item = parsed.apps[i];
            if (item && typeof item.slug === 'string' && item.slug.trim()) {
              slugs.push(item.slug.trim());
            }
          }
        }
      } catch (_err) {
        // Ignore storage errors
      }
      return slugs;
    }

    function readInstalledFromDb() {
      return new Promise(function (resolve) {
        if (!window.indexedDB || typeof window.indexedDB.open !== 'function') {
          resolve([]);
          return;
        }
        var settled = false;
        function done(rows) {
          if (settled) return;
          settled = true;
          resolve(rows);
        }
        var timer = window.setTimeout(function () { done([]); }, 400);
        try {
          var req = window.indexedDB.open(INSTALLED_DB_NAME, 1);
          req.onupgradeneeded = function (e) {
            if (e.oldVersion === 0 && e.target && e.target.transaction) {
              try { e.target.transaction.abort(); } catch (_abortErr) {}
            }
          };
          req.onerror = function () {
            clearTimeout(timer);
            done([]);
          };
          req.onsuccess = function () {
            var db = req.result;
            try {
              if (!db.objectStoreNames || !db.objectStoreNames.contains(INSTALLED_STORE)) {
                db.close();
                clearTimeout(timer);
                done([]);
                return;
              }
              var tx = db.transaction([INSTALLED_STORE], 'readonly');
              var getAll = tx.objectStore(INSTALLED_STORE).getAll();
              getAll.onsuccess = function () {
                db.close();
                clearTimeout(timer);
                done(Array.isArray(getAll.result) ? getAll.result : []);
              };
              getAll.onerror = function () {
                db.close();
                clearTimeout(timer);
                done([]);
              };
            } catch (_txErr) {
              try { db.close(); } catch (_closeErr) {}
              clearTimeout(timer);
              done([]);
            }
          };
        } catch (_openErr) {
          clearTimeout(timer);
          done([]);
        }
      });
    }

    function fetchAppsCatalog() {
      var fallback = { slugs: readCachedTreeSlugs(), titles: Object.create(null), descs: Object.create(null), defaultUnhidden: null };
      if (window.location.protocol === 'file:' || typeof window.fetch !== 'function') {
        return Promise.resolve(fallback);
      }
      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      var timeoutId = ctrl ? window.setTimeout(function () { ctrl.abort(); }, 700) : 0;
      return window.fetch('../apps/apps.js', { cache: 'default', signal: ctrl ? ctrl.signal : undefined })
        .then(function (resp) {
          if (timeoutId) clearTimeout(timeoutId);
          return resp.ok ? resp.text() : '';
        })
        .then(function (src) {
          if (!src) return fallback;
          var slugs = extractFallbackSlugs(src);
          var cached = readCachedTreeSlugs();
          var seen = Object.create(null);
          var merged = [];
          slugs.concat(cached).forEach(function (s) {
            var key = s.toLowerCase();
            if (!seen[key]) {
              seen[key] = true;
              merged.push(s);
            }
          });
          return {
            slugs: merged,
            titles: extractQuotedMap(src, 'APP_TITLES'),
            descs: extractQuotedMap(src, 'APP_DESCRIPTIONS'),
            defaultUnhidden: extractDefaultUnhidden(src)
          };
        })
        .catch(function () {
          if (timeoutId) clearTimeout(timeoutId);
          return fallback;
        });
    }

    function shortenText(text, maxLen) {
      var clean = String(text || '').replace(/\s+/g, ' ').trim();
      if (clean.length <= maxLen) return clean;
      return clean.slice(0, maxLen - 3).trimEnd() + '...';
    }

    function discoverInstalledApps() {
      var hidden = readHiddenApps();
      return Promise.all([fetchAppsCatalog(), readInstalledFromDb()]).then(function (results) {
        var catalog = results[0];
        var dbApps = results[1];
        var defaultUnhidden = catalog.defaultUnhidden || DEFAULT_UNHIDDEN_SLUGS;
        var bySlug = Object.create(null);
        var entries = [];

        catalog.slugs.forEach(function (slug) {
          var key = slug.toLowerCase();
          if (bySlug[key]) return;
          var isHidden = hidden.hasSaved ? Boolean(hidden.set[key]) : !defaultUnhidden[key];
          if (isHidden) return;
          bySlug[key] = true;
          var label = catalog.descs[key] || catalog.titles[key] || 'Installed Application';
          entries.push({ slug: slug, label: shortenText(label, 48) });
        });

        dbApps.forEach(function (rec) {
          if (!rec || typeof rec.slug !== 'string' || !rec.slug.trim()) return;
          var slug = rec.slug.trim();
          var key = slug.toLowerCase();
          if (hidden.hasSaved && hidden.set[key]) return;
          if (bySlug[key]) return;
          bySlug[key] = true;
          var label = rec.description || rec.name || 'User-Installed Application';
          entries.push({ slug: slug, label: shortenText(label, 48) });
        });

        entries.sort(function (a, b) {
          return a.slug.toLowerCase().localeCompare(b.slug.toLowerCase());
        });

        if (entries.length === 0) {
          entries.push({ slug: 'calendar', label: 'Daily schedule and event breakdown calendar' });
        }

        return entries;
      });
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

    var appsPromise = discoverInstalledApps();

    var introSteps = [
      { delay: 40, label: 'HOST           : ', value: 'CARN.SI', tag: '' },
      { delay: 95, label: 'ARCHITECTURE   : ', value: 'HTML5, CSS3, Vanilla JS', tag: '' },
      { delay: 205, label: 'AUTHOR         : ', value: 'Riley Carney', tag: '' },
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
      appsPromise.then(function (installedApps) {
        if (finished) return;

        var perAppDelay = Math.max(20, Math.min(55, Math.floor(850 / Math.max(1, installedApps.length))));
        var t = 0;

        installedApps.forEach(function (app) {
          addTimer(function () {
            if (finished) return;
            appendLine('MOUNT /apps/   : ', app.slug + ' | ' + app.label, '[OK]');
          }, t);
          t += perAppDelay;
        });

        addTimer(function () {
          if (finished) return;
          appendLine('CLIENT ENV     : ', osName + ', ' + viewport + ', ' + proto.replace(':', ''), okEnv ? '[OK]' : '[FAIL]', okEnv ? '' : 'warn');
        }, t + 35);

        addTimer(function () {
          if (finished) return;
          appendLine('APPS.EXE       : ', 'Initializing desktop environment...', '[READY]');
          addTimer(function () {
            if (finished) return;
            if (statusEl) {
              var cursor = statusEl.querySelector('.bios-cursor');
              statusEl.textContent = 'PRESS ANY KEY TO CONTINUE';
              if (cursor) statusEl.appendChild(cursor);
            }
          }, 180);
        }, t + 115);
      });
    }, 780);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSequence, { once: true });
  } else {
    startSequence();
  }
})();
