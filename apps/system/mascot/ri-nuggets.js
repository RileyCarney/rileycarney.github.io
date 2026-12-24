/* ==========================================================================
   apps/system/mascot/ri-nuggets.js
   Curated "nuggets" that Ri sometimes chats out on the desktop, plus a
   write-once persistence store tracking WHEN each nugget was shown so the
   same nugget is never shown more than once.
   ========================================================================== */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'rc_ri_nuggets_seen_v1';
  var DEFAULT_MIN_DELAY_MS = 18 * 1000;
  var DEFAULT_MAX_DELAY_MS = 35 * 1000;
  var DEFAULT_MIN_INTERVAL_MS = 2 * 60 * 1000;
  var DEFAULT_MAX_INTERVAL_MS = 4 * 60 * 1000;

  var RAW_NUGGETS = [
    {
      id: 'first-computer-bug',
      title: 'The First Computer "Bug"',
      category: 'Computing',
      summary: 'A literal moth got trapped in the Harvard Mark II relay in 1947—engineers taped it into the logbook.',
      detail: 'Grace Hopper’s team found a moth stuck between relay contacts inside the Harvard Mark II computer on September 9, 1947. They taped it into the logbook with the note "First actual case of bug being found." The word "bug" already existed in engineering slang, but the moth made the metaphor unforgettable.'
    },
    {
      id: 'honey-never-spoils',
      title: 'Honey That Lasts Millennia',
      category: 'Nature',
      summary: 'Properly sealed honey has practically no expiration date—archaeologists have found edible jars thousands of years old.',
      detail: 'Honey has very low moisture, a naturally acidic pH, and trace amounts of hydrogen peroxide produced by bee enzymes. Together, those make it hostile to bacteria and fungi. As long as moisture stays out, honey can crystallize over time (easily reversed with gentle warmth) without actually spoiling.'
    },
    {
      id: 'qwerty-layout-myth',
      title: 'Why QWERTY Exists',
      category: 'Design',
      summary: 'QWERTY wasn’t just designed to slow people down—it was arranged to keep common typewriter hammers from jamming.',
      detail: 'Early mechanical typewriters had metal typebars that could collide when neighboring letters were struck rapidly. By separating frequent letter pairs and placing common keys for alternating hands, Christopher Latham Sholes helped typists work smoothly without constant mechanical jams.'
    },
    {
      id: 'octopuses-three-hearts',
      title: 'Three Hearts and Blue Blood',
      category: 'Nature',
      summary: 'Octopuses pump copper-based blue blood with three hearts—two for the gills and one for the rest of the body.',
      detail: 'The systemic heart actually pauses briefly whenever an octopus swims, which is why they prefer crawling across the seafloor to conserve energy. Their blood uses hemocyanin (copper) instead of hemoglobin (iron), making it far more efficient at carrying oxygen in cold, low-oxygen ocean water.'
    },
    {
      id: 'utf8-design',
      title: 'UTF-8 Was Designed on a Diner Placemat',
      category: 'Computing',
      summary: 'Ken Thompson and Rob Pike sketched the self-synchronizing encoding behind modern UTF-8 in a New Jersey diner in 1992.',
      detail: 'UTF-8 keeps plain ASCII completely unchanged while allowing multi-byte sequences for every character in Unicode. Its leading-bit pattern lets software jump to any byte and immediately tell where a character begins—a design so clean that it now powers virtually the entire web.'
    },
    {
      id: 'rubber-duck-debugging',
      title: 'Rubber Duck Debugging',
      category: 'Craft',
      summary: 'Explaining broken code out loud to a silent rubber duck often reveals the bug before you finish the sentence.',
      detail: 'The technique was popularized by the 1999 book The Pragmatic Programmer. Teaching a problem step by step forces you to slow down and compare what you assume the code does against what each line actually does—closing the gap where most bugs hide.'
    },
    {
      id: 'space-silence',
      title: 'Why You Can’t Hear Explosions in Space',
      category: 'Science',
      summary: 'Sound needs a medium like air or water to travel, so deep space is eerily silent to human ears.',
      detail: 'Sound waves are chains of pressure vibrations bouncing from molecule to molecule. In the near-vacuum of space, molecules are far too sparse to carry those waves to your eardrum. Astronauts rely on radio waves inside their helmets, and microphones on spacecraft pick up vibrations transmitted through solid hulls.'
    },
    {
      id: 'pixel-art-limits',
      title: 'Why Pixel Art Stays Crisp',
      category: 'Design',
      summary: 'Early hardware forced artists to make every single pixel count—turning tight color limits into an unmistakable style.',
      detail: 'On classic consoles and home computers, memory constraints meant sprites might be 16×16 pixels with only three or four colors. Artists used clever silhouettes, dithering, and high-contrast outlines so characters stayed readable at a glance—principles that still guide Ri’s 24×32 pixel frames.'
    },
    {
      id: 'venus-day-longer-year',
      title: 'A Day Longer Than a Year',
      category: 'Science',
      summary: 'On Venus, one full spin on its axis takes longer than one entire orbit around the Sun.',
      detail: 'Venus rotates backward (retrograde) so slowly that a sidereal day takes about 243 Earth days, while its year around the Sun lasts only about 225 Earth days. Even stranger, if you could stand beneath its thick clouds, the Sun would rise in the west and set in the east.'
    },
    {
      id: 'http-418-teapot',
      title: 'HTTP 418: I’m a Teapot',
      category: 'Computing',
      summary: 'There is an official April Fools’ HTTP status code from 1998 for servers that refuse to brew coffee in a teapot.',
      detail: 'RFC 2324 defined the Hyper Text Coffee Pot Control Protocol (HTCPCP) as a playful nod to the growing web. Status 418 ("I’m a teapot") became so beloved by developers that many APIs, test suites, and websites still return it as an Easter egg decades later.'
    },
    {
      id: 'bouldering-grades',
      title: 'The V-Scale for Bouldering',
      category: 'Trivia',
      summary: 'Bouldering routes use the V-scale (V0, V1, V2…), named after climber John "Vermin" Sherman in the late 1980s.',
      detail: 'Before the V-scale, climbers struggled to compare short, intense boulder problems across different regions. Sherman introduced a simple open-ended number system at Hueco Tanks, Texas, giving climbers a shared vocabulary for everything from beginner jugs to world-class crimps and dynos.'
    },
    {
      id: 'git-content-addressable',
      title: 'How Git Never Forgets a Byte',
      category: 'Computing',
      summary: 'At its core, Git is a simple key-value store that hashes every snapshot’s contents so nothing gets silently corrupted.',
      detail: 'Rather than storing fragile chains of line diffs forever, Git saves compressed snapshots ("blobs" and "trees") indexed by a cryptographic hash of their contents. If even a single bit changes, its hash changes completely—making branching, merging, and history verification remarkably fast and reliable.'
    }
  ];

  var NUGGETS = Object.freeze(RAW_NUGGETS.map(function (n) {
    return Object.freeze({
      id: n.id,
      title: n.title,
      category: n.category,
      summary: n.summary,
      detail: n.detail
    });
  }));

  function getDefaultStorage() {
    try {
      if (root && root.RCSecureStore && root.RCSecureStore.localStorage) {
        return root.RCSecureStore.localStorage;
      }
      if (root && root.localStorage) {
        return root.localStorage;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function normalizeSeenMap(raw) {
    var out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (id) {
      var val = Number(raw[id]);
      if (id && isFinite(val) && val > 0) {
        out[id] = Math.floor(val);
      }
    });
    return out;
  }

  function createStore(opts) {
    var o = opts || {};
    var nuggets = Array.isArray(o.nuggets) ? o.nuggets : NUGGETS;
    var key = o.storageKey || STORAGE_KEY;
    var nowFn = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    var getStorage = typeof o.getStorage === 'function'
      ? o.getStorage
      : (o.storage ? function () { return o.storage; } : getDefaultStorage);
    var memoryFallback = Object.create(null);
    var knownIds = Object.create(null);
    nuggets.forEach(function (n) { knownIds[n.id] = true; });

    function readRaw() {
      var store = getStorage();
      if (!store) return normalizeSeenMap(memoryFallback);
      try {
        var text = store.getItem(key);
        if (!text) return normalizeSeenMap(memoryFallback);
        var parsed = JSON.parse(text);
        var map = normalizeSeenMap(parsed);
        // Merge in any in-memory entries not yet persisted
        Object.keys(memoryFallback).forEach(function (id) {
          if (!map[id]) map[id] = memoryFallback[id];
        });
        return map;
      } catch (_e) {
        return normalizeSeenMap(memoryFallback);
      }
    }

    function writeRaw(map) {
      memoryFallback = normalizeSeenMap(map);
      var store = getStorage();
      if (!store) return;
      try {
        store.setItem(key, JSON.stringify(memoryFallback));
      } catch (_e) { /* keep memory copy */ }
    }

    function getSeenMap() {
      return readRaw();
    }

    function isSeen(id) {
      var map = readRaw();
      return Boolean(id && map[id]);
    }

    function getSeenAt(id) {
      var map = readRaw();
      return (id && map[id]) ? map[id] : null;
    }

    function markSeen(id, timestamp) {
      if (!id || !knownIds[id]) return false;
      var map = readRaw();
      // Never overwrite the original shown timestamp
      if (map[id]) return false;
      var ts = Number(timestamp);
      var shownAt = (isFinite(ts) && ts > 0) ? Math.floor(ts) : nowFn();
      map[id] = shownAt;
      writeRaw(map);

      if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        try {
          root.dispatchEvent(new CustomEvent('carnsi:nugget-seen', {
            detail: { id: id, seenAt: shownAt }
          }));
        } catch (_e) { /* ignore */ }
      }
      return true;
    }

    function getUnseen() {
      var map = readRaw();
      return nuggets.filter(function (n) { return !map[n.id]; });
    }

    function pickNextUnseen(rng) {
      var unseen = getUnseen();
      if (unseen.length === 0) return null;
      var r = typeof rng === 'function' ? rng() : Math.random();
      var idx = Math.floor(Math.max(0, Math.min(0.999999, r)) * unseen.length);
      return unseen[idx];
    }

    function getAllWithStatus() {
      var map = readRaw();
      return nuggets.map(function (n) {
        var seenAt = map[n.id] || null;
        return {
          id: n.id,
          title: n.title,
          category: n.category,
          summary: n.summary,
          detail: n.detail,
          seen: Boolean(seenAt),
          seenAt: seenAt
        };
      });
    }

    function getById(id) {
      for (var i = 0; i < nuggets.length; i++) {
        if (nuggets[i].id === id) return nuggets[i];
      }
      return null;
    }

    function getStats() {
      var map = readRaw();
      var seen = 0;
      for (var i = 0; i < nuggets.length; i++) {
        if (map[nuggets[i].id]) seen++;
      }
      return {
        total: nuggets.length,
        seen: seen,
        remaining: nuggets.length - seen
      };
    }

    return Object.freeze({
      STORAGE_KEY: key,
      NUGGETS: nuggets,
      getSeenMap: getSeenMap,
      isSeen: isSeen,
      getSeenAt: getSeenAt,
      markSeen: markSeen,
      getUnseen: getUnseen,
      pickNextUnseen: pickNextUnseen,
      getAllWithStatus: getAllWithStatus,
      getById: getById,
      getStats: getStats
    });
  }

  function createNuggetScheduler(opts) {
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var setTimer = typeof o.setTimeout === 'function' ? o.setTimeout : function (fn, ms) { return root.setTimeout(fn, ms); };
    var clearTimer = typeof o.clearTimeout === 'function' ? o.clearTimeout : function (id) { root.clearTimeout(id); };
    var canShow = typeof o.canShow === 'function' ? o.canShow : function () { return true; };
    var hasMore = typeof o.hasMore === 'function' ? o.hasMore : function () { return true; };
    var onShow = typeof o.onShow === 'function' ? o.onShow : function () {};

    var minFirst = Number.isFinite(o.minFirstDelayMs) ? o.minFirstDelayMs : DEFAULT_MIN_DELAY_MS;
    var maxFirst = Number.isFinite(o.maxFirstDelayMs) ? o.maxFirstDelayMs : DEFAULT_MAX_DELAY_MS;
    var minInterval = Number.isFinite(o.minIntervalMs) ? o.minIntervalMs : DEFAULT_MIN_INTERVAL_MS;
    var maxInterval = Number.isFinite(o.maxIntervalMs) ? o.maxIntervalMs : DEFAULT_MAX_INTERVAL_MS;

    var mode = o.mode || 'occasional';
    var timerId = null;
    var running = false;
    var hasShownOnce = false;

    function randomBetween(min, max) {
      var r = Math.max(0, Math.min(1, rng()));
      return Math.round(min + r * Math.max(0, max - min));
    }

    function clearPending() {
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
    }

    function scheduleNext(customDelayMs) {
      clearPending();
      if (!running || mode === 'off' || !hasMore()) return;
      var delay = Number.isFinite(customDelayMs)
        ? customDelayMs
        : (hasShownOnce ? randomBetween(minInterval, maxInterval) : randomBetween(minFirst, maxFirst));
      timerId = setTimer(function () {
        timerId = null;
        if (!running || mode === 'off' || !hasMore()) return;
        if (!canShow()) {
          // Retry shortly when user is busy or an overlay is open
          scheduleNext(Math.min(20000, Math.max(2000, Math.round(minFirst * 0.5))));
          return;
        }
        hasShownOnce = true;
        onShow();
        if (hasMore()) {
          scheduleNext();
        }
      }, delay);
    }

    function start() {
      running = true;
      scheduleNext();
    }

    function stop() {
      running = false;
      clearPending();
    }

    function setMode(nextMode) {
      mode = nextMode || 'occasional';
      if (mode === 'off') {
        clearPending();
      } else if (running && timerId === null && hasMore()) {
        scheduleNext();
      }
    }

    return Object.freeze({
      start: start,
      stop: stop,
      setMode: setMode,
      isScheduled: function () { return timerId !== null; }
    });
  }

  var defaultStore = createStore();

  var RiNuggets = Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    NUGGETS: NUGGETS,
    getSeenMap: defaultStore.getSeenMap,
    isSeen: defaultStore.isSeen,
    getSeenAt: defaultStore.getSeenAt,
    markSeen: defaultStore.markSeen,
    getUnseen: defaultStore.getUnseen,
    pickNextUnseen: defaultStore.pickNextUnseen,
    getAllWithStatus: defaultStore.getAllWithStatus,
    getById: defaultStore.getById,
    getStats: defaultStore.getStats,
    createStore: createStore,
    createNuggetScheduler: createNuggetScheduler
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiNuggets;
  }
  if (root) {
    root.RCRiNuggets = RiNuggets;
  }
})(typeof window !== 'undefined' ? window : globalThis);
