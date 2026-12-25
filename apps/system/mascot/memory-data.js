/* ==========================================================================
   apps/system/mascot/memory-data.js
   Read-only data adapters for the "Memory" NPC.
   Reads all registered user data across the app suite through RCSecureStore
   (or injected deps for tests) plus optional in-memory snapshots from open
   apps via RCRiBridge.sendToApp(slug, 'memory.snapshot') — including vault
   data ONLY when the user has already unlocked the vault inside that app.

   Privacy guarantees:
     - Read-only: never calls setItem/removeItem or write actions.
     - Never touches raw u:<id>: ciphertext keys or vault passphrases.
     - Snapshots live only in memory with a short TTL (60s) and are wiped
       on clearCache() (logout, lock, idle, pagehide).
     - Catch-all adapter covers every remaining key in RCProtectedApps so
       no stored data is invisible to Memory.
   ========================================================================== */
(function (root) {
  'use strict';

  var CACHE_TTL_MS = 60 * 1000;
  var ADAPTER_TIMEOUT_MS = 4000;
  var PREFS_KEY = 'rc_memory_prefs_v1';
  var MET_KEY = 'rc_memory_met';

  var VAULT_IDS = Object.freeze(['todo-vault', 'typing-vault']);

  var _cache = Object.create(null); // id -> { ts, result }

  function safeParse(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    if (typeof raw !== 'string') return null;
    try { return JSON.parse(raw); } catch (_e) { return null; }
  }

  function withTimeout(promise, ms, label) {
    var timer = null;
    var timeout = new Promise(function (resolve) {
      timer = setTimeout(function () {
        resolve({ ok: false, error: 'Timed out reading ' + (label || 'source') });
      }, ms || ADAPTER_TIMEOUT_MS);
    });
    return Promise.race([
      Promise.resolve(promise).then(function (v) {
        if (timer) clearTimeout(timer);
        return v;
      }, function (err) {
        if (timer) clearTimeout(timer);
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }),
      timeout
    ]);
  }

  function getLs(deps, key) {
    var store = deps && deps.storage;
    if (!store || typeof store.getItem !== 'function') return null;
    try { return store.getItem(key); } catch (_e) { return null; }
  }

  function readIdbCounts(deps, dbName, storeNames) {
    var idb = deps && deps.idb;
    if (!idb || typeof idb.open !== 'function') {
      return Promise.resolve({ ok: false, unavailable: true, stores: {} });
    }
    return new Promise(function (resolve) {
      var req;
      try {
        req = idb.open(dbName);
      } catch (err) {
        resolve({ ok: false, error: err && err.message ? err.message : String(err), stores: {} });
        return;
      }
      req.onupgradeneeded = function () {
        try { req.transaction.abort(); } catch (_e) {}
      };
      req.onerror = function () {
        if (req.error && req.error.name === 'AbortError') {
          resolve({ ok: true, stores: {} });
          return;
        }
        resolve({ ok: false, error: 'Could not open ' + dbName, stores: {} });
      };
      req.onsuccess = function () {
        var db = req.result;
        if (!db || !db.objectStoreNames) {
          resolve({ ok: false, error: 'Invalid database handle', stores: {} });
          return;
        }
        var names = Array.isArray(storeNames) && storeNames.length
          ? storeNames.filter(function (n) { return db.objectStoreNames.contains(n); })
          : Array.from(db.objectStoreNames);
        if (!names.length) {
          try { db.close(); } catch (_e) {}
          resolve({ ok: true, stores: {} });
          return;
        }
        var result = {};
        var tx;
        try {
          tx = db.transaction(names, 'readonly');
        } catch (err) {
          try { db.close(); } catch (_e) {}
          resolve({ ok: false, error: err && err.message ? err.message : String(err), stores: {} });
          return;
        }
        names.forEach(function (name) {
          try {
            var st = tx.objectStore(name);
            var cReq = st.count();
            cReq.onsuccess = function () { result[name] = cReq.result || 0; };
          } catch (_e) {
            result[name] = 0;
          }
        });
        tx.oncomplete = function () {
          try { db.close(); } catch (_e) {}
          resolve({ ok: true, stores: result });
        };
        tx.onerror = function () {
          try { db.close(); } catch (_e) {}
          resolve({ ok: false, error: 'IDB read failed for ' + dbName, stores: result });
        };
      };
    });
  }

  function readIdbRecords(deps, dbName, storeName, limit) {
    var idb = deps && deps.idb;
    if (!idb || typeof idb.open !== 'function') {
      return Promise.resolve({ ok: false, items: [] });
    }
    return new Promise(function (resolve) {
      var req;
      try { req = idb.open(dbName); } catch (err) {
        resolve({ ok: false, error: err && err.message ? err.message : String(err), items: [] });
        return;
      }
      req.onupgradeneeded = function () {
        try { req.transaction.abort(); } catch (_e) {}
      };
      req.onerror = function () {
        if (req.error && req.error.name === 'AbortError') {
          resolve({ ok: true, items: [] });
          return;
        }
        resolve({ ok: false, error: 'Could not open ' + dbName, items: [] });
      };
      req.onsuccess = function () {
        var db = req.result;
        if (!db || !db.objectStoreNames || !db.objectStoreNames.contains(storeName)) {
          try { if (db) db.close(); } catch (_e) {}
          resolve({ ok: true, items: [] });
          return;
        }
        try {
          var tx = db.transaction(storeName, 'readonly');
          var st = tx.objectStore(storeName);
          var gReq = st.getAll(null, limit || 500);
          gReq.onsuccess = function () {
            try { db.close(); } catch (_e) {}
            resolve({ ok: true, items: Array.isArray(gReq.result) ? gReq.result : [] });
          };
          gReq.onerror = function () {
            try { db.close(); } catch (_e) {}
            resolve({ ok: false, error: 'IDB getAll failed', items: [] });
          };
        } catch (err) {
          try { db.close(); } catch (_e) {}
          resolve({ ok: false, error: err && err.message ? err.message : String(err), items: [] });
        }
      };
    });
  }

  function readAppSnapshot(deps, slug) {
    var bridge = deps && deps.bridge;
    if (!bridge || typeof bridge.sendToApp !== 'function') {
      return Promise.resolve({ ok: false, locked: true, error: slug + ' is not open.' });
    }
    if (typeof bridge.hasCapability === 'function' && !bridge.hasCapability(slug, 'memory.snapshot')) {
      return Promise.resolve({ ok: false, locked: true, error: slug + ' is not open or does not expose memory.snapshot.' });
    }
    return withTimeout(bridge.sendToApp(slug, 'memory.snapshot', {}), ADAPTER_TIMEOUT_MS, slug);
  }

  /* ---- Individual Source Adapters ---- */

  var COVERED_LS_KEYS = Object.freeze([
    'rc_calendar_events_v1',
    'rctodo_v1_data', 'rctodo_v1_settings', 'rctodo_v1_vault',
    'rctyping_v1_data', 'rctyping_v1_settings', 'rctyping_v1_certificates',
    'rctyping_v1_registry_log', 'rctyping_v1_data_vault', 'rctyping_v1_keys',
    'rc_travel_v1',
    'carnsi_apps_stats_v1', 'carnsi_apps_activity_v1',
    PREFS_KEY, MET_KEY
  ]);

  var COVERED_IDB_NAMES = Object.freeze([
    'rc_travel_locations_v1',
    'amazon-returns',
    'carnsi_apps_usage_db',
    'rc-paint-autosave'
  ]);

  var SOURCES = Object.freeze([
    {
      id: 'calendar',
      label: 'Calendar',
      protected: true,
      vault: false,
      appSlug: 'calendar',
      adapter: async function (deps) {
        var raw = getLs(deps, 'rc_calendar_events_v1');
        var list = safeParse(raw);
        if (raw !== null && !Array.isArray(list)) {
          return { ok: false, error: 'Malformed calendar data.' };
        }
        var events = (Array.isArray(list) ? list : []).filter(function (ev) {
          return ev && typeof ev === 'object' && ev.date;
        }).map(function (ev) {
          return {
            id: ev.id || '',
            date: String(ev.date),
            title: String(ev.title || ''),
            location: String(ev.location || ''),
            allDay: Boolean(ev.allDay),
            startMin: typeof ev.startMin === 'number' ? ev.startMin : 0,
            endMin: typeof ev.endMin === 'number' ? ev.endMin : 0
          };
        });
        return { ok: true, data: { events: events } };
      }
    },
    {
      id: 'todo',
      label: 'To-Do',
      protected: true,
      vault: false,
      appSlug: 'to-do-list',
      adapter: async function (deps) {
        var raw = getLs(deps, 'rctodo_v1_data');
        var parsed = safeParse(raw);
        if (raw !== null && parsed === null) {
          return { ok: false, error: 'Malformed To-Do data.' };
        }
        var hasVault = Boolean(getLs(deps, 'rctodo_v1_vault'));
        var tasks = [];
        var folders = [];
        if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.tasks)) tasks = parsed.tasks;
          else if (Array.isArray(parsed.items)) tasks = parsed.items;
          if (Array.isArray(parsed.folders)) folders = parsed.folders;
        }
        return {
          ok: true,
          data: {
            tasks: tasks.map(function (t) {
              return {
                id: t && t.id ? String(t.id) : '',
                title: t && (t.title || t.text) ? String(t.title || t.text) : '',
                done: Boolean(t && (t.done || t.completed)),
                createdAt: t && t.createdAt ? t.createdAt : null,
                updatedAt: t && t.updatedAt ? t.updatedAt : null,
                completedAt: t && t.completedAt ? t.completedAt : null
              };
            }),
            folderCount: folders.length,
            hasVault: hasVault,
            vaultLocked: hasVault
          }
        };
      }
    },
    {
      id: 'todo-vault',
      label: 'To-Do Vault (unlocked app only)',
      protected: true,
      vault: true,
      appSlug: 'to-do-list',
      adapter: async function (deps) {
        // NEVER read rctodo_v1_vault ciphertext directly — only ask an unlocked open app.
        var res = await readAppSnapshot(deps, 'to-do-list');
        if (!res || !res.ok) {
          return {
            ok: false,
            locked: true,
            error: (res && res.error) || 'Your To-Do vault is locked. Unlock it in To-Do and ask me again.'
          };
        }
        var snap = res.data || {};
        if (snap.locked) {
          return { ok: false, locked: true, error: 'Your To-Do vault is locked. Unlock it in To-Do and ask me again.' };
        }
        return { ok: true, data: { tasks: Array.isArray(snap.tasks) ? snap.tasks : [], fromVault: true } };
      }
    },
    {
      id: 'typing',
      label: 'Typist',
      protected: true,
      vault: false,
      appSlug: 'rc-typing',
      adapter: async function (deps) {
        var raw = getLs(deps, 'rctyping_v1_data');
        var parsed = safeParse(raw);
        if (raw !== null && parsed === null) {
          return { ok: false, error: 'Malformed Typist data.' };
        }
        var certs = safeParse(getLs(deps, 'rctyping_v1_certificates'));
        var log = safeParse(getLs(deps, 'rctyping_v1_registry_log'));
        var hasVault = Boolean(getLs(deps, 'rctyping_v1_data_vault'));
        var sessions = [];
        if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.sessions)) sessions = parsed.sessions;
          else if (Array.isArray(parsed.history)) sessions = parsed.history;
          else if (Array.isArray(parsed.results)) sessions = parsed.results;
        }
        return {
          ok: true,
          data: {
            sessions: sessions.map(function (s) {
              return {
                wpm: Number(s && s.wpm) || 0,
                accuracy: Number(s && (s.accuracy != null ? s.accuracy : s.acc)) || 0,
                ts: s && (s.ts || s.timestamp || s.date || s.createdAt) || null
              };
            }),
            certificateCount: Array.isArray(certs) ? certs.length : (certs && typeof certs === 'object' ? Object.keys(certs).length : 0),
            logCount: Array.isArray(log) ? log.length : 0,
            hasVault: hasVault,
            vaultLocked: hasVault
          }
        };
      }
    },
    {
      id: 'typing-vault',
      label: 'Typist Vault (unlocked app only)',
      protected: true,
      vault: true,
      appSlug: 'rc-typing',
      adapter: async function (deps) {
        // NEVER read rctyping_v1_data_vault ciphertext directly — only ask an unlocked open app.
        var res = await readAppSnapshot(deps, 'rc-typing');
        if (!res || !res.ok) {
          return {
            ok: false,
            locked: true,
            error: (res && res.error) || 'Your Typist vault is locked. Unlock it in Typist and ask me again.'
          };
        }
        var snap = res.data || {};
        if (snap.locked) {
          return { ok: false, locked: true, error: 'Your Typist vault is locked. Unlock it in Typist and ask me again.' };
        }
        return { ok: true, data: { sessions: Array.isArray(snap.sessions) ? snap.sessions : [], fromVault: true } };
      }
    },
    {
      id: 'travel',
      label: 'Travel',
      protected: true,
      vault: false,
      appSlug: 'rc-travel',
      adapter: async function (deps) {
        var raw = getLs(deps, 'rc_travel_v1');
        var parsed = safeParse(raw);
        if (raw !== null && parsed === null) {
          return { ok: false, error: 'Malformed Travel data.' };
        }
        var trips = (parsed && Array.isArray(parsed.trips)) ? parsed.trips : [];
        var locRes = await readIdbCounts(deps, 'rc_travel_locations_v1', ['locations']);
        return {
          ok: true,
          data: {
            trips: trips.map(function (t) {
              return {
                id: t && t.id ? String(t.id) : '',
                name: t && t.name ? String(t.name) : '',
                status: t && t.status ? String(t.status) : 'planned',
                start: t && t.start ? String(t.start) : '',
                end: t && t.end ? String(t.end) : '',
                stops: t && Array.isArray(t.stops) ? t.stops.length : 0
              };
            }),
            locationCount: locRes.stores && locRes.stores.locations || 0
          }
        };
      }
    },
    {
      id: 'returns',
      label: 'Amazon Returns',
      protected: true,
      vault: false,
      appSlug: 'amazon-returns',
      adapter: async function (deps) {
        // Never reads QR codes or image blobs — only item metadata.
        var rec = await readIdbRecords(deps, 'amazon-returns', 'items', 500);
        if (!rec.ok && rec.error) {
          return { ok: false, error: rec.error };
        }
        var items = rec.items.map(function (it) {
          return {
            id: it && it.id != null ? it.id : '',
            orderId: it && it.orderId ? String(it.orderId) : '',
            status: it && it.status ? String(it.status) : 'pending',
            returnType: it && it.returnType ? String(it.returnType) : '',
            createdAt: it && (it.createdAt || it.addedAt || it.date) || null
          };
        });
        return { ok: true, data: { items: items } };
      }
    },
    {
      id: 'usage',
      label: 'Desktop Usage',
      protected: true,
      vault: false,
      appSlug: null,
      adapter: async function (deps) {
        var statsRaw = getLs(deps, 'carnsi_apps_stats_v1');
        var stats = safeParse(statsRaw) || {};
        var actRaw = getLs(deps, 'carnsi_apps_activity_v1');
        var activity = safeParse(actRaw);
        var dbCounts = await readIdbCounts(deps, 'carnsi_apps_usage_db');
        return {
          ok: true,
          data: {
            stats: stats && typeof stats === 'object' ? stats : {},
            activityCount: Array.isArray(activity) ? activity.length : 0,
            usageStores: dbCounts.stores || {}
          }
        };
      }
    },
    {
      id: 'nuggets',
      label: 'Nuggets',
      protected: false,
      vault: false,
      appSlug: 'nugget',
      adapter: async function (deps) {
        var mod = (deps && deps.nuggets) || root.RCRiNuggets;
        if (!mod || typeof mod.getAllWithStatus !== 'function') {
          return { ok: false, error: 'Nuggets module unavailable.' };
        }
        var items = mod.getAllWithStatus();
        var seen = 0;
        var byCat = Object.create(null);
        items.forEach(function (it) {
          var cat = it.category || 'General';
          if (!byCat[cat]) byCat[cat] = { seen: 0, unseen: 0 };
          if (it.seen) {
            seen++;
            byCat[cat].seen++;
          } else {
            byCat[cat].unseen++;
          }
        });
        return { ok: true, data: { total: items.length, seen: seen, unseen: items.length - seen, byCategory: byCat } };
      }
    },
    {
      id: 'paint',
      label: 'Paint (metadata only)',
      protected: true,
      vault: false,
      appSlug: 'paint',
      adapter: async function (deps) {
        var counts = await readIdbCounts(deps, 'rc-paint-autosave');
        var total = 0;
        Object.keys(counts.stores || {}).forEach(function (k) { total += counts.stores[k] || 0; });
        return { ok: true, data: { hasAutosave: total > 0, entryCount: total } };
      }
    },
    {
      id: 'other',
      label: 'Everything Else (registry catch-all)',
      protected: true,
      vault: false,
      appSlug: null,
      adapter: async function (deps) {
        var reg = (deps && deps.protectedApps) || root.RCProtectedApps;
        var lsKeys = (reg && Array.isArray(reg.PROTECTED_LOCALSTORAGE_KEYS)) ? reg.PROTECTED_LOCALSTORAGE_KEYS : [];
        var dbNames = (reg && Array.isArray(reg.PROTECTED_IDB_NAMES)) ? reg.PROTECTED_IDB_NAMES : [];
        var coveredLs = new Set(COVERED_LS_KEYS);
        var coveredDb = new Set(COVERED_IDB_NAMES);

        var extraLs = [];
        lsKeys.forEach(function (k) {
          if (coveredLs.has(k)) return;
          var val = getLs(deps, k);
          extraLs.push({ key: k, present: val != null, bytes: val != null ? String(val).length : 0 });
        });

        var extraDb = [];
        for (var i = 0; i < dbNames.length; i++) {
          var name = dbNames[i];
          if (coveredDb.has(name)) continue;
          var c = await readIdbCounts(deps, name);
          var count = 0;
          Object.keys(c.stores || {}).forEach(function (s) { count += c.stores[s] || 0; });
          extraDb.push({ name: name, ok: c.ok, entries: count });
        }

        return { ok: true, data: { localStorageKeys: extraLs, idbDatabases: extraDb } };
      }
    }
  ]);

  function getSource(id) {
    for (var i = 0; i < SOURCES.length; i++) {
      if (SOURCES[i].id === id) return SOURCES[i];
    }
    return null;
  }

  function defaultPrefs() {
    var enabled = {};
    SOURCES.forEach(function (s) { enabled[s.id] = true; });
    return { enabled: enabled };
  }

  function loadPrefs(storage) {
    var store = storage || (root.RCSecureStore && root.RCSecureStore.localStorage) || null;
    if (!store || typeof store.getItem !== 'function') return defaultPrefs();
    var parsed = safeParse(store.getItem(PREFS_KEY));
    var out = defaultPrefs();
    if (parsed && parsed.enabled && typeof parsed.enabled === 'object') {
      SOURCES.forEach(function (s) {
        out.enabled[s.id] = Boolean(parsed.enabled[s.id]);
      });
    }
    return out;
  }

  function savePrefs(prefs, storage) {
    var store = storage || (root.RCSecureStore && root.RCSecureStore.localStorage) || null;
    if (!store || typeof store.setItem !== 'function') return false;
    try {
      store.setItem(PREFS_KEY, JSON.stringify({ enabled: (prefs && prefs.enabled) || {} }));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function getEnabled(prefs) {
    var map = (prefs && prefs.enabled) || {};
    return SOURCES.filter(function (s) { return Boolean(map[s.id]); }).map(function (s) { return s.id; });
  }

  function clearCache() {
    _cache = Object.create(null);
  }

  async function collect(ids, deps) {
    var d = deps || {};
    var now = typeof d.now === 'number' ? d.now : Date.now();
    var defaultDeps = {
      storage: d.storage || (root.RCSecureStore && root.RCSecureStore.localStorage) || null,
      idb: d.idb || (root.RCSecureStore && root.RCSecureStore.idb) || null,
      bridge: d.bridge || root.RCRiBridge || null,
      nuggets: d.nuggets || root.RCRiNuggets || null,
      protectedApps: d.protectedApps || root.RCProtectedApps || null,
      now: now
    };
    var useCache = !d.noCache && !d.storage;
    var results = {};
    var list = Array.isArray(ids) ? ids : [];

    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      var src = getSource(id);
      if (!src) {
        results[id] = { ok: false, error: 'Unknown source: ' + id };
        continue;
      }
      var cached = useCache ? _cache[id] : null;
      if (cached && (now - cached.ts) < CACHE_TTL_MS) {
        results[id] = cached.result;
        continue;
      }
      var res = await withTimeout(src.adapter(defaultDeps), ADAPTER_TIMEOUT_MS, src.label);
      if (useCache && res && res.ok) {
        _cache[id] = { ts: now, result: res };
      }
      results[id] = res;
    }
    return results;
  }

  var MemoryData = Object.freeze({
    PREFS_KEY: PREFS_KEY,
    MET_KEY: MET_KEY,
    CACHE_TTL_MS: CACHE_TTL_MS,
    VAULT_IDS: VAULT_IDS,
    COVERED_LS_KEYS: COVERED_LS_KEYS,
    COVERED_IDB_NAMES: COVERED_IDB_NAMES,
    SOURCES: SOURCES,
    getSource: getSource,
    defaultPrefs: defaultPrefs,
    loadPrefs: loadPrefs,
    savePrefs: savePrefs,
    getEnabled: getEnabled,
    collect: collect,
    clearCache: clearCache
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MemoryData;
  }
  if (root) {
    root.RCMemoryData = MemoryData;
  }
})(typeof window !== 'undefined' ? window : globalThis);
