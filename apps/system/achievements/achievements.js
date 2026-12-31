/* ==========================================================================
   apps/system/achievements/achievements.js
   Tiered, action, and random/hidden achievements for carn.si/apps.
   Grouped under "Achievements". All thresholds are tuned to be earnable in <= 30 min.
   Persisted per profile via localStorage (shimmed by RCSecureStore when signed in),
   with explicit profile-id keying so Clear Statistics never touches achievements.
   Zero external dependencies. CSP-safe. Works in browser and Node tests.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnsiAchievements = api;
  }
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const GROUP = 'Achievements';
  const STORAGE_PREFIX = 'carnsi_achievements_v1';

  const TIERS = ['beginner', 'intermediate', 'advanced'];
  const TIER_LABELS = {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced'
  };

  // Tuned so even Advanced is achievable within ~30 minutes.
  const THRESHOLDS = {
    opens: [
      { tier: 'beginner', value: 1 },
      { tier: 'intermediate', value: 5 },
      { tier: 'advanced', value: 15 }
    ],
    timeMs: [
      { tier: 'beginner', value: 2 * 60 * 1000 },
      { tier: 'intermediate', value: 10 * 60 * 1000 },
      { tier: 'advanced', value: 30 * 60 * 1000 }
    ],
    clicks: [
      { tier: 'beginner', value: 25 },
      { tier: 'intermediate', value: 150 },
      { tier: 'advanced', value: 500 }
    ]
  };

  const TRACK_META = {
    opens: { label: 'Regular', unit: 'opens', descFn: function (v) { return 'Open ' + v + (v === 1 ? ' time' : ' times'); } },
    timeMs: { label: 'Settled In', unit: 'min', descFn: function (v) { return 'Spend ' + Math.round(v / 60000) + ' min'; } },
    clicks: { label: 'Clicker', unit: 'clicks', descFn: function (v) { return 'Make ' + v + ' clicks'; } }
  };

  const APP_TITLES = {
    'agent-context-studio': 'Agent Context Studio',
    'c2pa-verifier': 'C2PA Verifier',
    calendar: 'Calendar',
    education: 'Education',
    'local-media-studio': 'Media Studio',
    'local-sql-bench': 'Local SQL Bench',
    'music-player': 'Music Player',
    nugget: 'Nugget',
    'passkey-lab': 'Passkey Lab',
    'password-manager': 'Password Manager',
    testing: 'Testing',
    'to-do-list': 'To-Do List',
    solitaire: 'Solitaire',
    paint: 'Paint',
    pinball: 'Pinball',
    'rc-typing': 'RC Typing',
    'icon-design': 'Icon Design',
    'dashboard-design': 'Dashboard Design',
    'website-design': 'Website Design',
    'general-design': 'General Design',
    'har-analyzer': 'Har Analyzer',
    'amazon-returns': 'Amazon Returns',
    'rc-travel': 'Travel',
    shell: 'Shell',
    marketplace: 'Marketplace'
  };

  const APP_SLUGS = Object.keys(APP_TITLES);

  const ACTION_DEFS = [
    { app: 'calendar', event: 'event-created', name: 'Penciled In', desc: 'Add your first event', target: 1, mode: 'count' },
    { app: 'to-do-list', event: 'todo-completed', name: 'Checked Off', desc: 'Finish 10 tasks', target: 10, mode: 'count' },
    { app: 'solitaire', event: 'game-won', name: 'Ace of Spades', desc: 'Win a game of Solitaire', target: 1, mode: 'count' },
    { app: 'paint', event: 'paint-saved', name: 'Picasso-ish', desc: 'Save or export a drawing', target: 1, mode: 'count' },
    { app: 'pinball', event: 'score', name: 'Tilt!', desc: 'Reach a score of 1,000', target: 1000, mode: 'max' },
    { app: 'rc-typing', event: 'wpm', name: 'Fast Fingers', desc: 'Reach 40 WPM', target: 40, mode: 'max' },
    { app: 'icon-design', event: 'export', name: 'Ship It', desc: 'Export a design', target: 1, mode: 'count' },
    { app: 'dashboard-design', event: 'export', name: 'Ship It', desc: 'Export a design', target: 1, mode: 'count' },
    { app: 'website-design', event: 'export', name: 'Ship It', desc: 'Export a design', target: 1, mode: 'count' },
    { app: 'general-design', event: 'export', name: 'Ship It', desc: 'Export a design', target: 1, mode: 'count' },
    { app: 'har-analyzer', event: 'har-loaded', name: 'Packet Sniffer', desc: 'Load a HAR file', target: 1, mode: 'count' },
    { app: 'amazon-returns', event: 'return-logged', name: 'Return Customer', desc: 'Log a return', target: 1, mode: 'count' },
    { app: 'rc-travel', event: 'place-saved', name: 'Wanderer', desc: 'Save a place', target: 1, mode: 'count' },
    { id: 'action:ri:longest-throw:beginner', app: 'ri', event: 'longest-throw', tier: 'beginner', name: 'Light Toss', desc: 'Throw Ri 500 px in a single toss', target: 500, mode: 'max', unit: 'px' },
    { id: 'action:ri:longest-throw:intermediate', app: 'ri', event: 'longest-throw', tier: 'intermediate', name: 'Across the Room', desc: 'Throw Ri 1,200 px in a single toss', target: 1200, mode: 'max', unit: 'px' },
    { id: 'action:ri:longest-throw:advanced', app: 'ri', event: 'longest-throw', tier: 'advanced', name: 'Into Orbit', desc: 'Throw Ri 2,000 px in a single toss', target: 2000, mode: 'max', unit: 'px' }
  ];

  // Pool of simple triggers used for the seeded daily mystery achievement.
  const SECRET_POOL = [
    { key: 'secret:open-3-apps', label: 'Open 3 different apps today' },
    { key: 'secret:click-50', label: 'Make 50 clicks in one session' },
    { key: 'secret:open-calendar', label: 'Check the Calendar today' },
    { key: 'secret:open-solitaire', label: 'Launch Solitaire today' },
    { key: 'secret:open-paint', label: 'Launch Paint today' },
    { key: 'secret:open-typing', label: 'Launch RC Typing today' }
  ];

  const HIDDEN_DEFS = [
    { id: 'hidden:night-owl', name: 'Night Owl', desc: 'Use any app between 00:00 and 04:00' },
    { id: 'hidden:multitasker', name: 'Multitasker', desc: 'Have 4 or more app windows open at once' },
    { id: 'hidden:click-storm', name: 'Click Storm', desc: 'Make 20 clicks in 5 seconds' },
    { id: 'hidden:merry-clickmas', name: 'Merry Click-mas', desc: 'Open the desktop on December 25' },
    { id: 'hidden:konami', name: 'Konami', desc: 'Enter the Konami code on the desktop' },
    { id: 'hidden:impatient', name: 'Impatient', desc: 'Interact with the apps site before the intro animation finishes' },
    { id: 'hidden:daily-secret', name: "Today's Secret", desc: 'Complete the daily mystery action' }
  ];

  function buildCatalog() {
    const list = [];
    // Tiered tracks per app
    APP_SLUGS.forEach(function (slug) {
      ['opens', 'timeMs', 'clicks'].forEach(function (statKey) {
        const meta = TRACK_META[statKey];
        THRESHOLDS[statKey].forEach(function (t) {
          list.push({
            id: 'tier:' + slug + ':' + statKey + ':' + t.tier,
            group: GROUP,
            app: slug,
            kind: 'tier',
            track: statKey,
            trackLabel: meta.label,
            tier: t.tier,
            tierLabel: TIER_LABELS[t.tier],
            name: APP_TITLES[slug] + ': ' + meta.label,
            desc: meta.descFn(t.value),
            threshold: t.value,
            hidden: false
          });
        });
      });
    });

    // Action achievements per app
    ACTION_DEFS.forEach(function (a) {
      const entry = {
        id: a.id || ('action:' + a.app + ':' + a.event),
        group: GROUP,
        app: a.app,
        kind: 'action',
        event: a.event,
        mode: a.mode,
        target: a.target,
        name: a.name,
        desc: a.desc,
        hidden: false
      };
      if (a.tier) {
        entry.tier = a.tier;
        entry.tierLabel = TIER_LABELS[a.tier];
      }
      if (a.unit) {
        entry.unit = a.unit;
      }
      list.push(entry);
    });

    // Hidden / random achievements
    HIDDEN_DEFS.forEach(function (h) {
      list.push({
        id: h.id,
        group: GROUP,
        app: 'general',
        kind: 'hidden',
        name: h.name,
        desc: h.desc,
        hidden: true
      });
    });

    return list;
  }

  const CATALOG = buildCatalog();

  const ALLOWED_EVENTS = Object.create(null);
  ACTION_DEFS.forEach(function (a) {
    if (!ALLOWED_EVENTS[a.app]) ALLOWED_EVENTS[a.app] = new Set();
    ALLOWED_EVENTS[a.app].add(a.event);
  });

  function isAllowedEvent(app, event) {
    if (typeof app !== 'string' || typeof event !== 'string') return false;
    return Boolean(ALLOWED_EVENTS[app] && ALLOWED_EVENTS[app].has(event));
  }

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function getDateKey(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    return (
      d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function getDailySecret(dateStr, profileId) {
    const seed = String(dateStr || getDateKey()) + ':' + String(profileId || 'guest');
    const idx = hashString(seed) % SECRET_POOL.length;
    return SECRET_POOL[idx];
  }

  function emptyState() {
    return {
      version: 1,
      group: GROUP,
      unlocked: {},
      eventCounts: {}
    };
  }

  function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.unlocked && typeof raw.unlocked === 'object') {
      Object.keys(raw.unlocked).forEach(function (id) {
        const ts = Number(raw.unlocked[id]);
        if (Number.isFinite(ts) && ts > 0) {
          base.unlocked[id] = ts;
        }
      });
    }
    if (raw.eventCounts && typeof raw.eventCounts === 'object') {
      Object.keys(raw.eventCounts).forEach(function (k) {
        const v = Number(raw.eventCounts[k]);
        if (Number.isFinite(v) && v >= 0) {
          base.eventCounts[k] = v;
        }
      });
    }
    return base;
  }

  function storageKey(profileId) {
    return STORAGE_PREFIX + ':' + (profileId ? String(profileId) : 'guest');
  }

  function loadState(profileId, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return emptyState();
    try {
      const raw = store.getItem(storageKey(profileId));
      if (!raw) return emptyState();
      return normalizeState(JSON.parse(raw));
    } catch (_err) {
      return emptyState();
    }
  }

  function saveState(profileId, state, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return false;
    try {
      store.setItem(storageKey(profileId), JSON.stringify(normalizeState(state)));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function eventKey(app, event) {
    return app + ':' + event;
  }

  function checkDailySecret(secretKey, stats, context) {
    const ctx = context || {};
    const openedToday = Array.isArray(ctx.openedToday) ? ctx.openedToday : [];
    switch (secretKey) {
      case 'secret:open-3-apps':
        return openedToday.length >= 3;
      case 'secret:click-50':
        return Number(ctx.sessionClicks || 0) >= 50;
      case 'secret:open-calendar':
        return openedToday.indexOf('calendar') !== -1;
      case 'secret:open-solitaire':
        return openedToday.indexOf('solitaire') !== -1;
      case 'secret:open-paint':
        return openedToday.indexOf('paint') !== -1;
      case 'secret:open-typing':
        return openedToday.indexOf('rc-typing') !== -1;
      default:
        return false;
    }
  }

  /**
   * Pure evaluator. Does not mutate `stats` or `state`.
   * Returns { newlyUnlocked: string[], nextState: object }.
   */
  function evaluate(stats, state, context) {
    const ctx = context || {};
    const nowMs = Number.isFinite(ctx.now) ? ctx.now : Date.now();
    const nowDate = new Date(nowMs);
    const safeStats = stats && typeof stats === 'object' ? stats : {};
    const prev = normalizeState(state);
    const next = {
      version: 1,
      group: GROUP,
      unlocked: Object.assign({}, prev.unlocked),
      eventCounts: Object.assign({}, prev.eventCounts)
    };
    const newlyUnlocked = [];

    function unlock(id) {
      if (next.unlocked[id]) return;
      next.unlocked[id] = nowMs;
      newlyUnlocked.push(id);
    }

    // 1. Tiered tracks
    CATALOG.forEach(function (item) {
      if (item.kind !== 'tier' || next.unlocked[item.id]) return;
      const appRow = safeStats[item.app];
      if (!appRow || typeof appRow !== 'object') return;
      const val = Number(appRow[item.track] || 0);
      if (val >= item.threshold) {
        unlock(item.id);
      }
    });

    // 2. Action achievements
    CATALOG.forEach(function (item) {
      if (item.kind !== 'action' || next.unlocked[item.id]) return;
      const cur = Number(next.eventCounts[eventKey(item.app, item.event)] || 0);
      if (cur >= item.target) {
        unlock(item.id);
      }
    });

    // 3. Hidden / random achievements
    if (!next.unlocked['hidden:night-owl']) {
      const hr = nowDate.getHours();
      if (hr >= 0 && hr < 4 && ctx.appUsedNow) {
        unlock('hidden:night-owl');
      }
    }
    if (!next.unlocked['hidden:multitasker'] && Number(ctx.openWindowCount || 0) >= 4) {
      unlock('hidden:multitasker');
    }
    if (!next.unlocked['hidden:click-storm'] && Boolean(ctx.clickStorm)) {
      unlock('hidden:click-storm');
    }
    if (!next.unlocked['hidden:merry-clickmas'] && nowDate.getMonth() === 11 && nowDate.getDate() === 25) {
      unlock('hidden:merry-clickmas');
    }
    if (!next.unlocked['hidden:konami'] && Boolean(ctx.konami)) {
      unlock('hidden:konami');
    }
    if (!next.unlocked['hidden:impatient'] && Boolean(ctx.introInteracted)) {
      unlock('hidden:impatient');
    }
    if (!next.unlocked['hidden:daily-secret']) {
      const secret = ctx.dailySecret || getDailySecret(getDateKey(nowDate), ctx.profileId || 'guest');
      if (secret && checkDailySecret(secret.key, safeStats, ctx)) {
        unlock('hidden:daily-secret');
      }
    }

    return { newlyUnlocked: newlyUnlocked, nextState: next };
  }

  /**
   * Apply a single validated app event and return { accepted, newlyUnlocked, nextState }.
   */
  function applyEvent(state, app, event, value, context) {
    if (!isAllowedEvent(app, event)) {
      return { accepted: false, newlyUnlocked: [], nextState: normalizeState(state) };
    }
    const def = ACTION_DEFS.find(function (a) { return a.app === app && a.event === event; });
    const next = normalizeState(state);
    const k = eventKey(app, event);
    const prevVal = Number(next.eventCounts[k] || 0);
    if (def && def.mode === 'max') {
      const num = Number(value);
      if (Number.isFinite(num) && num > prevVal) {
        next.eventCounts[k] = num;
      }
    } else {
      const inc = Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : 1;
      next.eventCounts[k] = prevVal + inc;
    }
    const res = evaluate({}, next, context);
    return { accepted: true, newlyUnlocked: res.newlyUnlocked, nextState: res.nextState };
  }

  function getProgress(item, stats, state) {
    const safeState = normalizeState(state);
    const safeStats = stats && typeof stats === 'object' ? stats : {};
    const unlockedAt = safeState.unlocked[item.id] || null;
    if (unlockedAt) {
      const target = item.threshold || item.target || 1;
      return { current: target, target: target, pct: 100, unlocked: true, unlockedAt: unlockedAt };
    }
    if (item.kind === 'tier') {
      const row = safeStats[item.app] || {};
      const cur = Math.max(0, Number(row[item.track] || 0));
      const target = item.threshold;
      return {
        current: cur,
        target: target,
        pct: Math.min(100, Math.round((cur / target) * 100)),
        unlocked: false,
        unlockedAt: null
      };
    }
    if (item.kind === 'action') {
      const cur = Math.max(0, Number(safeState.eventCounts[eventKey(item.app, item.event)] || 0));
      const target = item.target;
      return {
        current: cur,
        target: target,
        pct: Math.min(100, Math.round((cur / target) * 100)),
        unlocked: false,
        unlockedAt: null
      };
    }
    return { current: 0, target: 1, pct: 0, unlocked: false, unlockedAt: null };
  }

  function getById(id) {
    return CATALOG.find(function (c) { return c.id === id; }) || null;
  }

  return {
    GROUP: GROUP,
    STORAGE_PREFIX: STORAGE_PREFIX,
    TIERS: TIERS,
    TIER_LABELS: TIER_LABELS,
    THRESHOLDS: THRESHOLDS,
    APP_TITLES: APP_TITLES,
    APP_SLUGS: APP_SLUGS,
    CATALOG: CATALOG,
    SECRET_POOL: SECRET_POOL,
    ALLOWED_EVENTS: ALLOWED_EVENTS,
    isAllowedEvent: isAllowedEvent,
    getDailySecret: getDailySecret,
    getDateKey: getDateKey,
    emptyState: emptyState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    evaluate: evaluate,
    applyEvent: applyEvent,
    getProgress: getProgress,
    getById: getById
  };
}));
