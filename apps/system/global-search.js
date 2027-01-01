/* ==========================================================================
   apps/system/global-search.js
   Global Search / Spotlight overlay (Alt+S / Cmd+S) for carn.si/apps/.
   Indexes apps, site/repo files, virtual /data/ files, encrypted drives,
   and saved site data (localStorage & IndexedDB).
   Zero external dependencies. CSP-safe. UMD: window.RCGlobalSearch / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCGlobalSearch = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const CATEGORIES = Object.freeze([
    { id: 'all', label: 'All' },
    { id: 'app', label: 'Apps' },
    { id: 'site-file', label: 'Site Files' },
    { id: 'virtual-file', label: 'Virtual /data' },
    { id: 'saved-data', label: 'Saved Data' },
    { id: 'drive', label: 'Drives' }
  ]);

  const CATEGORY_LABELS = Object.freeze({
    'app': 'App',
    'site-file': 'Site File',
    'virtual-file': 'Virtual',
    'saved-data': 'Saved Data',
    'drive': 'Drive'
  });

  const SENSITIVE_KEYS = new Set([
    'rcpw_v1_vault',
    'carnsi_ai_api_keys_v1',
    'rctodo_v1_vault',
    'rctyping_v1_data_vault',
    'rctyping_v1_keys'
  ]);

  const SKIP_IDB_NAMES = new Set([
    'carnsi_virtual_files_v1',
    'carnsi_encrypted_drives_v1'
  ]);

  const STRUCTURED_PREVIEW_DBS = new Set([
    'amazon-returns',
    'rc_travel_locations_v1',
    'rc-installed-apps',
    'carnsi_apps_usage_db'
  ]);

  const MAX_RENDERED_ITEMS = 160;
  const MAX_RECENT_ITEMS = 12;
  const RECENT_STORAGE_KEY = 'rc_global_search_recent_v1';
  const APP_STATS_STORAGE_KEY = 'carnsi_apps_stats_v1';
  const MAX_SNIPPET_CHARS = 4096;
  const MAX_STORE_SAMPLE_RECORDS = 50;
  const MAX_FILE_READ_BYTES = 1024 * 1024; // 1 MB cap per file for full-text search
  const MAX_CONTENT_CHARS = 128 * 1024; // 128K chars stored per file
  const CONTENT_FETCH_CONCURRENCY = 6;
  const TEXT_EXT_RE = /\.(md|markdown|txt|json|jsonl|js|mjs|cjs|css|html|htm|xml|svg|csv|tsv|yml|yaml|sql|py|sh|bash|bat|cmd|ps1|log|ini|cfg|conf|ts|tsx|jsx|toml|env|gitignore)$/i;
  const MINIFIED_EXT_RE = /\.min\.(js|css)$/i;

  let _shell = null;
  let _indexItems = [];
  let _indexMeta = {
    builtAt: 0,
    sources: [],
    warnings: [],
    virtualFolderCount: 0,
    driveCount: 0
  };
  let _indexDirty = true;
  let _indexPromise = null;
  let _siteContentCache = new Map();
  let _contentIndexState = { running: false, indexed: 0, total: 0, done: false };
  let _contentIndexRunId = 0;
  let _ui = null;
  let _isOpen = false;
  let _activeCategory = 'all';
  let _selectedIdx = 0;
  let _lastMatches = [];
  let _viewerOpen = false;
  let _listenersBound = false;

  /* ------------------------------------------------------------------
     Shortcut detection & helpers
     ------------------------------------------------------------------ */

  function isSearchShortcut(e) {
    if (!e) return false;
    if (e.ctrlKey || e.shiftKey) return false;
    const isAltOnly = Boolean(e.altKey && !e.metaKey);
    const isMetaOnly = Boolean(e.metaKey && !e.altKey);
    if (!isAltOnly && !isMetaOnly) return false;
    const code = typeof e.code === 'string' ? e.code : '';
    const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
    if (isAltOnly) {
      // macOS Option+S emits 'ß' while e.code remains 'KeyS'.
      return code === 'KeyS' || key === 's' || key === 'ß';
    }
    return code === 'KeyS' || key === 's';
  }

  function isFileProtocol(loc) {
    const l = loc || (typeof window !== 'undefined' && window.location) || null;
    if (!l) return true;
    return l.protocol === 'file:' || !l.origin || l.origin === 'null';
  }

  function byteLengthOf(str) {
    const s = String(str == null ? '' : str);
    try {
      if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(s).length;
      }
    } catch (_e) { /* fallback */ }
    return s.length;
  }

  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) return '';
    if (n === 0) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function normalizeRelPath(raw) {
    let p = String(raw || '').trim().replace(/\\/g, '/');
    while (p.startsWith('./')) p = p.slice(2);
    while (p.startsWith('/')) p = p.slice(1);
    return p;
  }

  function parentDirOf(absOrRelPath, isAbs) {
    const clean = String(absOrRelPath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const idx = clean.lastIndexOf('/');
    if (idx <= 0) return isAbs ? '/' : '/';
    const parent = clean.slice(0, idx);
    return isAbs ? (parent.startsWith('/') ? parent : '/' + parent) : (parent.startsWith('/') ? parent : '/' + parent);
  }

  function baseNameOf(p) {
    const clean = String(p || '').replace(/\\/g, '/').replace(/\/+$/, '');
    const idx = clean.lastIndexOf('/');
    return idx === -1 ? clean : clean.slice(idx + 1);
  }

  function folderBucketOf(item) {
    if (!item) return '(other)';
    if (item.category === 'app') return 'apps';
    if (item.category === 'virtual-file') return '/data';
    if (item.category === 'drive') return 'drives';
    if (item.category === 'saved-data') return item.storageType === 'indexeddb' ? 'IndexedDB' : 'localStorage';
    if (item.category === 'site-file') {
      const rel = normalizeRelPath(item.relPath || item.path);
      const parts = rel.split('/');
      if (parts.length <= 1) return '(root)';
      if (parts[0] === 'apps' && parts.length >= 3) return 'apps/' + parts[1];
      return parts[0];
    }
    return '(other)';
  }

  function inferAppSlugForKey(key, protectedApps) {
    const k = String(key || '');
    if (protectedApps && typeof protectedApps.getAppSlugForStorageKey === 'function') {
      try {
        const mapped = protectedApps.getAppSlugForStorageKey(k);
        if (mapped) return mapped;
      } catch (_e) { /* ignore */ }
    }
    if (k.startsWith('rctodo_')) return 'to-do-list';
    if (k.startsWith('rctyping_')) return 'rc-typing';
    if (k.startsWith('rcpw_')) return 'password-manager';
    if (k.startsWith('rc_calendar_')) return 'calendar';
    if (k.startsWith('rc_travel_')) return 'rc-travel';
    if (k.startsWith('rc_agent_studio_')) return 'agent-context-studio';
    if (k.startsWith('rc_sql_bench_')) return 'local-sql-bench';
    if (k.startsWith('rc_testing_')) return 'testing';
    if (k.startsWith('rc_education_')) return 'education';
    if (k.startsWith('solitaire:')) return 'solitaire';
    if (k.startsWith('pinball.')) return 'pinball';
    if (k.startsWith('carnsi_apps_') || k.startsWith('carnsi_hidden_') || k.startsWith('carnsi_desktop_') || k.startsWith('carnsi_app_')) return 'apps';
    if (k.startsWith('carnsi_ai_')) return 'ai';
    if (k.startsWith('rc_ri_') || k.startsWith('rc_memory_')) return 'mascot';
    return null;
  }

  function inferAppSlugForDb(dbName) {
    const name = String(dbName || '');
    if (name === 'rc_travel_locations_v1') return 'rc-travel';
    if (name === 'amazon-returns') return 'amazon-returns';
    if (name === 'rc-paint-autosave') return 'paint';
    if (name === 'rc-installed-apps' || name === 'carnsi_apps_usage_db' || name === 'carnsi_site_db') return 'apps';
    if (name.startsWith('carnsi_vm_')) return 'browser';
    return null;
  }

  function isSensitiveKey(key) {
    return SENSITIVE_KEYS.has(String(key || ''));
  }

  function isInternalRawKey(key) {
    const k = String(key || '');
    return k.startsWith('u:') || k === 'carnsi_profiles_v1' || k === 'carnsi_iam_v1';
  }

  function isTextSearchableFile(name, mimeType) {
    const m = String(mimeType || '').toLowerCase();
    if (m) {
      if (m.startsWith('text/')) return true;
      if (m === 'application/json' || m === 'application/javascript' || m === 'application/x-javascript' || m === 'application/xml' || m === 'application/sql' || m === 'application/x-sh' || m === 'image/svg+xml') {
        return true;
      }
      if (m.startsWith('audio/') || m.startsWith('video/') || m.startsWith('image/') || m.startsWith('font/') || m === 'application/wasm' || m === 'application/pdf' || m === 'application/zip') {
        return false;
      }
    }
    const n = String(name || '');
    if (!n || n.toLowerCase().endsWith('.app')) return false;
    return TEXT_EXT_RE.test(n);
  }

  function isIndexableSiteFile(item) {
    if (!item || item.category !== 'site-file') return false;
    const name = item.name || baseNameOf(item.relPath || item.path);
    if (MINIFIED_EXT_RE.test(name)) return false;
    if (typeof item.size === 'number' && item.size > MAX_FILE_READ_BYTES) return false;
    return isTextSearchableFile(name, '');
  }

  function buildMatchSnippet(item, tokens, maxLen) {
    const limit = typeof maxLen === 'number' && maxLen > 0 ? maxLen : 200;
    const body = item && typeof item.content === 'string' ? item.content : '';
    const fallback = String((item && (item.description || item.snippet)) || '');
    const tokList = Array.isArray(tokens) ? tokens.filter(Boolean) : [];

    function excerptAround(source, matchIdx, matchLen, includeLineNo) {
      const half = Math.max(20, Math.floor((limit - matchLen) / 2));
      let start = Math.max(0, matchIdx - half);
      let end = Math.min(source.length, matchIdx + matchLen + half);
      if (start > 0) {
        const ws = source.indexOf(' ', start);
        if (ws !== -1 && ws < matchIdx - 8 && ws - start < 24) start = ws + 1;
      }
      if (end < source.length) {
        const ws = source.lastIndexOf(' ', end);
        if (ws !== -1 && ws > matchIdx + matchLen + 8 && end - ws < 24) end = ws;
      }
      let prefix = '';
      if (includeLineNo) {
        let line = 1;
        for (let i = 0; i < matchIdx; i++) {
          if (source.charCodeAt(i) === 10) line += 1;
        }
        prefix = 'L' + line + ': ';
      }
      const rawSlice = source.slice(start, end).replace(/\s+/g, ' ').trim();
      return prefix + (start > 0 ? '…' : '') + rawSlice + (end < source.length ? '…' : '');
    }

    if (tokList.length > 0) {
      if (body) {
        const bodyLower = body.toLowerCase();
        let bestIdx = -1;
        let bestLen = 0;
        for (let i = 0; i < tokList.length; i++) {
          const idx = bodyLower.indexOf(tokList[i]);
          if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
            bestIdx = idx;
            bestLen = tokList[i].length;
          }
        }
        if (bestIdx !== -1) {
          return excerptAround(body, bestIdx, bestLen, true);
        }
      }
      if (fallback) {
        const fbLower = fallback.toLowerCase();
        let bestIdx = -1;
        let bestLen = 0;
        for (let i = 0; i < tokList.length; i++) {
          const idx = fbLower.indexOf(tokList[i]);
          if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
            bestIdx = idx;
            bestLen = tokList[i].length;
          }
        }
        if (bestIdx !== -1 && bestIdx + bestLen > limit - 20) {
          return excerptAround(fallback, bestIdx, bestLen, false);
        }
      }
    }

    return fallback.slice(0, limit);
  }

  function extractSearchableStrings(value, limit) {
    const maxLen = limit || MAX_SNIPPET_CHARS;
    const chunks = [];
    let total = 0;
    let seen = 0;
    const maxNodes = 400;

    function walk(v) {
      if (total >= maxLen || seen >= maxNodes || v === null || v === undefined) return;
      seen += 1;
      const t = typeof v;
      if (t === 'string') {
        const trimmed = v.trim();
        if (!trimmed) return;
        const remaining = maxLen - total;
        const piece = trimmed.length > remaining ? trimmed.slice(0, remaining) : trimmed;
        chunks.push(piece);
        total += piece.length + 1;
        return;
      }
      if (t === 'number' || t === 'boolean') {
        return;
      }
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length && total < maxLen && seen < maxNodes; i++) {
          walk(v[i]);
        }
        return;
      }
      if (t === 'object') {
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length && total < maxLen && seen < maxNodes; i++) {
          const k = keys[i];
          if (k === 'ciphertext' || k === 'iv' || k === 'salt' || k === 'wrappedKey' || k === 'envelope' || k === 'dataUrl') {
            continue;
          }
          walk(v[k]);
        }
      }
    }

    walk(value);
    return chunks.join(' ');
  }

  function countJsonItems(parsed) {
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed && typeof parsed === 'object') return Object.keys(parsed).length;
    return null;
  }

  function safePrettyJson(raw) {
    if (typeof raw === 'string') {
      try {
        return JSON.stringify(JSON.parse(raw), null, 2);
      } catch (_e) {
        return raw;
      }
    }
    try {
      return JSON.stringify(raw, null, 2);
    } catch (_e) {
      return String(raw);
    }
  }

  /* ------------------------------------------------------------------
     IndexedDB read-only inspection (never creates empty databases)
     ------------------------------------------------------------------ */

  function inspectExistingIdb(idbFactory, dbName) {
    return new Promise(function (resolve) {
      if (!idbFactory || typeof idbFactory.open !== 'function' || !dbName) {
        resolve(null);
        return;
      }
      let abortedEmpty = false;
      let settled = false;
      const done = function (val) {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      let req;
      try {
        req = idbFactory.open(dbName);
      } catch (_e) {
        done(null);
        return;
      }

      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db || !db.objectStoreNames || db.objectStoreNames.length === 0) {
          abortedEmpty = true;
          try {
            if (req.transaction && typeof req.transaction.abort === 'function') {
              req.transaction.abort();
            }
          } catch (_e) { /* ignore */ }
        }
      };

      req.onerror = function () {
        done(null);
      };

      req.onblocked = function () {
        done(null);
      };

      req.onsuccess = function () {
        const db = req.result;
        if (abortedEmpty || !db || !db.objectStoreNames || db.objectStoreNames.length === 0) {
          try { if (db && typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
          done(null);
          return;
        }

        const storeNames = Array.from(db.objectStoreNames);
        const includeSamples = STRUCTURED_PREVIEW_DBS.has(dbName);
        const stores = [];
        let pending = storeNames.length;

        const finishStore = function () {
          pending -= 1;
          if (pending <= 0) {
            try { db.close(); } catch (_e) { /* ignore */ }
            done({ dbName: dbName, stores: stores });
          }
        };

        let tx;
        try {
          tx = db.transaction(storeNames, 'readonly');
        } catch (_e) {
          try { db.close(); } catch (_e2) { /* ignore */ }
          done({ dbName: dbName, stores: [] });
          return;
        }

        tx.onerror = function () {
          try { db.close(); } catch (_e) { /* ignore */ }
          done({ dbName: dbName, stores: stores });
        };

        storeNames.forEach(function (storeName) {
          const info = { storeName: storeName, count: 0, samples: [] };
          stores.push(info);
          try {
            const store = tx.objectStore(storeName);
            const countReq = store.count();
            countReq.onsuccess = function () {
              info.count = typeof countReq.result === 'number' ? countReq.result : 0;
              if (!includeSamples || info.count === 0 || typeof store.getAll !== 'function') {
                finishStore();
                return;
              }
              try {
                const sampleReq = store.getAll(null, MAX_STORE_SAMPLE_RECORDS);
                sampleReq.onsuccess = function () {
                  const rows = Array.isArray(sampleReq.result) ? sampleReq.result : [];
                  info.samples = rows;
                  finishStore();
                };
                sampleReq.onerror = function () { finishStore(); };
              } catch (_e) {
                finishStore();
              }
            };
            countReq.onerror = function () { finishStore(); };
          } catch (_e) {
            finishStore();
          }
        });
      };
    });
  }

  function readIdbStoreRecords(idbFactory, dbName, storeName, limit) {
    return new Promise(function (resolve, reject) {
      if (!idbFactory || typeof idbFactory.open !== 'function') {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      let abortedEmpty = false;
      let req;
      try {
        req = idbFactory.open(dbName);
      } catch (err) {
        reject(err);
        return;
      }
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db || !db.objectStoreNames || db.objectStoreNames.length === 0) {
          abortedEmpty = true;
          try {
            if (req.transaction && typeof req.transaction.abort === 'function') {
              req.transaction.abort();
            }
          } catch (_e) { /* ignore */ }
        }
      };
      req.onerror = function () { reject(req.error || new Error('Failed to open database ' + dbName)); };
      req.onsuccess = function () {
        const db = req.result;
        if (abortedEmpty || !db || !db.objectStoreNames.contains(storeName)) {
          try { if (db && typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
          resolve([]);
          return;
        }
        try {
          const tx = db.transaction([storeName], 'readonly');
          const store = tx.objectStore(storeName);
          const getAllReq = store.getAll(null, limit || 200);
          getAllReq.onsuccess = function () {
            const rows = Array.isArray(getAllReq.result) ? getAllReq.result : [];
            try { db.close(); } catch (_e) { /* ignore */ }
            resolve(rows);
          };
          getAllReq.onerror = function () {
            try { db.close(); } catch (_e) { /* ignore */ }
            reject(getAllReq.error || new Error('Failed reading store ' + storeName));
          };
        } catch (err) {
          try { db.close(); } catch (_e) { /* ignore */ }
          reject(err);
        }
      };
    });
  }

  /* ------------------------------------------------------------------
     Unified Indexer
     ------------------------------------------------------------------ */

  async function buildIndex(deps) {
    const d = deps || {};
    const shell = d.shell !== undefined ? d.shell : _shell;
    const fetchFn = d.fetch !== undefined ? d.fetch : (typeof fetch === 'function' ? fetch : null);
    const loc = d.location !== undefined ? d.location : (typeof window !== 'undefined' ? window.location : null);
    const vf = d.virtualFiles !== undefined ? d.virtualFiles : (root && root.RCVirtualFiles);
    const drivesApi = d.encryptedDrives !== undefined ? d.encryptedDrives : (root && root.RCEncryptedDrives);
    const protectedApps = d.protectedApps !== undefined ? d.protectedApps : (root && root.RCProtectedApps);
    const ls = d.localStorage !== undefined ? d.localStorage : (typeof localStorage !== 'undefined' ? localStorage : null);
    const idbFactory = d.indexedDB !== undefined ? d.indexedDB : (typeof indexedDB !== 'undefined' ? indexedDB : null);

    const items = [];
    const sources = [];
    const warnings = [];
    const fileProtocol = isFileProtocol(loc);

    // 1. Apps
    const appMap = new Map();
    if (shell && typeof shell.listApps === 'function') {
      try {
        const list = shell.listApps() || [];
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          if (!a || !a.slug) continue;
          appMap.set(a.slug, {
            id: 'app:' + a.slug,
            category: 'app',
            slug: a.slug,
            title: a.title || a.name || a.slug,
            name: a.slug,
            path: '/apps/' + a.slug + '/',
            description: a.description || '',
            tags: Array.isArray(a.tags) ? a.tags.slice() : [],
            fileCount: typeof a.fileCount === 'number' ? a.fileCount : null,
            entry: a.entry || 'index.html',
            isOpen: Boolean(a.isOpen),
            installed: a.installed !== false,
            snippet: a.description || (Array.isArray(a.tags) ? a.tags.join(', ') : '')
          });
        }
        if (appMap.size > 0) sources.push('apps (' + appMap.size + ')');
      } catch (err) {
        warnings.push('apps: ' + (err && err.message ? err.message : String(err)));
      }
    }

    if (appMap.size === 0 && !fileProtocol && fetchFn) {
      try {
        const resp = await fetchFn('./apps-index.json', { cache: 'default' });
        if (resp && resp.ok) {
          const json = await resp.json();
          const list = (json && Array.isArray(json.apps)) ? json.apps : [];
          for (let i = 0; i < list.length; i++) {
            const a = list[i];
            if (!a || !a.slug) continue;
            appMap.set(a.slug, {
              id: 'app:' + a.slug,
              category: 'app',
              slug: a.slug,
              title: a.title || a.slug,
              name: a.slug,
              path: '/apps/' + a.slug + '/',
              description: a.description || '',
              tags: Array.isArray(a.tags) ? a.tags.slice() : [],
              fileCount: typeof a.fileCount === 'number' ? a.fileCount : null,
              entry: a.entry || 'index.html',
              isOpen: false,
              installed: true,
              snippet: a.description || ''
            });
          }
          if (appMap.size > 0) sources.push('apps-index.json (' + appMap.size + ')');
        }
      } catch (_e) {
        // Offline / file:// fallback silently ignored
      }
    }

    appMap.forEach(function (val) { items.push(val); });

    // 2. Site / Repo files
    const siteFileMap = new Map();
    let repoBranch = 'main';
    let repoSource = '';

    const upsertSiteFile = function (rawPath, size, branch) {
      const rel = normalizeRelPath(rawPath);
      if (!rel) return;
      const existing = siteFileMap.get(rel);
      const nextSize = typeof size === 'number' && Number.isFinite(size) ? size : (existing ? existing.size : null);
      siteFileMap.set(rel, {
        id: 'site-file:' + rel,
        category: 'site-file',
        relPath: rel,
        path: '/' + rel,
        name: baseNameOf(rel),
        title: baseNameOf(rel),
        size: nextSize,
        branch: branch || (existing ? existing.branch : 'main'),
        parentDir: parentDirOf(rel, true),
        snippet: ''
      });
    };

    if (shell && typeof shell.getRepoFiles === 'function') {
      try {
        const res = await shell.getRepoFiles();
        if (res && Array.isArray(res.items)) {
          repoBranch = res.branch || repoBranch;
          repoSource = res.source || 'repo';
          for (let i = 0; i < res.items.length; i++) {
            const entry = res.items[i];
            if (typeof entry === 'string') {
              upsertSiteFile(entry, null, repoBranch);
            } else if (entry && typeof entry.path === 'string') {
              if (entry.type && entry.type !== 'blob') continue;
              upsertSiteFile(entry.path, entry.size, repoBranch);
            }
          }
        }
      } catch (err) {
        warnings.push('repo: ' + (err && err.message ? err.message : String(err)));
      }
    }

    if (!fileProtocol && fetchFn) {
      try {
        const resp = await fetchFn('../site-manifest.json', { cache: 'default' });
        if (resp && resp.ok) {
          const manifest = await resp.json();
          const mFiles = (manifest && Array.isArray(manifest.files)) ? manifest.files : [];
          if (mFiles.length > siteFileMap.size) {
            repoSource = repoSource ? repoSource + '+manifest' : 'site-manifest.json';
          }
          for (let i = 0; i < mFiles.length; i++) {
            const mf = mFiles[i];
            if (mf && typeof mf.path === 'string') {
              upsertSiteFile(mf.path, mf.size, manifest.branch || repoBranch);
            }
          }
        }
      } catch (_e) {
        // Offline / file:// fallback silently ignored
      }
    }

    if (siteFileMap.size > 0) {
      sources.push((repoSource || 'site-files') + ' (' + siteFileMap.size + ')');
      siteFileMap.forEach(function (val) { items.push(val); });
    }

    // 3. Virtual /data/ files
    let virtualFolderCount = 0;
    if (vf && typeof vf.listAll === 'function') {
      try {
        const vList = await vf.listAll();
        let vfCount = 0;
        if (Array.isArray(vList)) {
          for (let i = 0; i < vList.length; i++) {
            const entry = vList[i];
            if (!entry || !entry.path) continue;
            if (entry.type === 'dir') {
              virtualFolderCount += 1;
              continue;
            }
            vfCount += 1;
            const name = entry.name || baseNameOf(entry.path);
            const vSize = typeof entry.size === 'number' ? entry.size : 0;
            const vMime = entry.mimeType || 'application/octet-stream';
            let vContent = '';
            if (typeof vf.readFile === 'function' && vSize <= MAX_FILE_READ_BYTES && isTextSearchableFile(name, vMime)) {
              try {
                const vRead = await vf.readFile(entry.path);
                if (vRead && typeof vRead.text === 'string') {
                  vContent = vRead.text.slice(0, MAX_CONTENT_CHARS);
                }
              } catch (_e) {
                // Skip locked or unreadable files gracefully
              }
            }
            items.push({
              id: 'virtual-file:' + entry.path,
              category: 'virtual-file',
              path: entry.path,
              name: name,
              title: name,
              parentDir: entry.parent || parentDirOf(entry.path, true),
              size: vSize,
              mimeType: vMime,
              updatedAt: entry.updatedAt || null,
              defaultLocked: Boolean(entry.defaultLocked),
              adminLock: entry.adminLock || null,
              snippet: vMime,
              content: vContent
            });
          }
        }
        sources.push('/data (' + vfCount + ')');
      } catch (err) {
        warnings.push('/data: ' + (err && err.message ? err.message : String(err)));
      }
    }

    // 4. Encrypted drives & unlocked drive files
    let driveCount = 0;
    if (drivesApi && typeof drivesApi.listDrives === 'function') {
      try {
        const drives = await drivesApi.listDrives();
        let driveFileCount = 0;
        if (Array.isArray(drives)) {
          driveCount = drives.length;
          for (let i = 0; i < drives.length; i++) {
            const drv = drives[i];
            if (!drv || !drv.id) continue;
            const unlocked = typeof drivesApi.isUnlocked === 'function' ? Boolean(drivesApi.isUnlocked(drv.id)) : false;
            items.push({
              id: 'drive:' + drv.id,
              category: 'drive',
              kind: 'drive-root',
              driveId: drv.id,
              driveName: drv.name || drv.id,
              unlocked: unlocked,
              name: drv.name || drv.id,
              title: (drv.name || drv.id) + (unlocked ? ' (Unlocked Drive)' : ' (Locked Drive)'),
              path: (drv.name || drv.id) + ':/',
              size: null,
              snippet: unlocked ? 'Encrypted drive unlocked — browse files' : 'Encrypted drive locked — open Files to unlock'
            });
            if (unlocked && typeof drivesApi.listFiles === 'function') {
              try {
                const files = await drivesApi.listFiles(drv.id);
                if (Array.isArray(files)) {
                  for (let j = 0; j < files.length; j++) {
                    const f = files[j];
                    if (!f || !f.path || f.type === 'dir') continue;
                    driveFileCount += 1;
                    const fname = f.name || baseNameOf(f.path);
                    const fSize = typeof f.size === 'number' ? f.size : 0;
                    const fMime = f.mimeType || 'application/octet-stream';
                    let fContent = '';
                    if (typeof drivesApi.readFile === 'function' && fSize <= MAX_FILE_READ_BYTES && isTextSearchableFile(fname, fMime)) {
                      try {
                        const dRead = await drivesApi.readFile(drv.id, f.path);
                        if (dRead && typeof dRead.text === 'string') {
                          fContent = dRead.text.slice(0, MAX_CONTENT_CHARS);
                        }
                      } catch (_e) {
                        // Skip unreadable drive files gracefully
                      }
                    }
                    items.push({
                      id: 'drive-file:' + drv.id + ':' + f.path,
                      category: 'drive',
                      kind: 'drive-file',
                      driveId: drv.id,
                      driveName: drv.name || drv.id,
                      drivePath: f.path,
                      unlocked: true,
                      name: fname,
                      title: fname,
                      path: (drv.name || drv.id) + ':/' + String(f.path).replace(/^\/+/, ''),
                      size: fSize,
                      mimeType: fMime,
                      snippet: fMime || 'Encrypted drive file',
                      content: fContent
                    });
                  }
                }
              } catch (err) {
                warnings.push('drive:' + (drv.name || drv.id) + ': ' + (err && err.message ? err.message : String(err)));
              }
            }
          }
        }
        if (driveCount > 0) {
          sources.push('drives (' + driveCount + ', ' + driveFileCount + ' files)');
        }
      } catch (err) {
        warnings.push('drives: ' + (err && err.message ? err.message : String(err)));
      }
    }

    // 5. Saved Site Data — localStorage
    let lsCount = 0;
    if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') {
      try {
        const len = ls.length;
        for (let i = 0; i < len; i++) {
          const key = ls.key(i);
          if (!key || isInternalRawKey(key)) continue;
          let rawVal = null;
          try {
            rawVal = ls.getItem(key);
          } catch (_e) {
            continue;
          }
          if (rawVal === null || rawVal === undefined) continue;
          lsCount += 1;
          const sensitive = isSensitiveKey(key);
          const ownerSlug = inferAppSlugForKey(key, protectedApps);
          const sizeBytes = byteLengthOf(rawVal);
          let itemCount = null;
          let snippet = '';
          if (sensitive) {
            snippet = 'Encrypted/sensitive vault key (content redacted)';
          } else {
            try {
              const parsed = JSON.parse(rawVal);
              itemCount = countJsonItems(parsed);
              snippet = extractSearchableStrings(parsed, MAX_SNIPPET_CHARS);
            } catch (_e) {
              snippet = String(rawVal).slice(0, MAX_SNIPPET_CHARS);
            }
          }
          items.push({
            id: 'ls:' + key,
            category: 'saved-data',
            storageType: 'localstorage',
            key: key,
            name: key,
            title: key,
            path: 'localStorage://' + key,
            ownerSlug: ownerSlug,
            size: sizeBytes,
            recordCount: itemCount,
            sensitive: sensitive,
            snippet: snippet
          });
        }
        if (lsCount > 0) sources.push('localStorage (' + lsCount + ')');
      } catch (err) {
        warnings.push('localStorage: ' + (err && err.message ? err.message : String(err)));
      }
    }

    // 6. Saved Site Data — IndexedDB
    if (idbFactory) {
      const candidateDbs = new Set();
      if (protectedApps && Array.isArray(protectedApps.PROTECTED_IDB_NAMES)) {
        protectedApps.PROTECTED_IDB_NAMES.forEach(function (name) {
          if (name && !SKIP_IDB_NAMES.has(name) && !name.startsWith('u:')) {
            candidateDbs.add(name);
          }
        });
      }
      if (typeof idbFactory.databases === 'function') {
        try {
          const listed = await idbFactory.databases();
          if (Array.isArray(listed)) {
            listed.forEach(function (dbInfo) {
              const name = dbInfo && dbInfo.name;
              if (name && !SKIP_IDB_NAMES.has(name) && !name.startsWith('u:')) {
                candidateDbs.add(name);
              }
            });
          }
        } catch (_e) {
          // Some browsers (or file://) reject indexedDB.databases()
        }
      }

      let idbStoreItems = 0;
      const dbNames = Array.from(candidateDbs);
      for (let i = 0; i < dbNames.length; i++) {
        const dbName = dbNames[i];
        const inspected = await inspectExistingIdb(idbFactory, dbName);
        if (!inspected || !Array.isArray(inspected.stores)) continue;
        const ownerSlug = inferAppSlugForDb(dbName);
        for (let j = 0; j < inspected.stores.length; j++) {
          const st = inspected.stores[j];
          idbStoreItems += 1;
          let snippet = '';
          if (Array.isArray(st.samples) && st.samples.length > 0) {
            snippet = extractSearchableStrings(st.samples, MAX_SNIPPET_CHARS);
          }
          items.push({
            id: 'idb:' + dbName + '/' + st.storeName,
            category: 'saved-data',
            storageType: 'indexeddb',
            dbName: dbName,
            storeName: st.storeName,
            name: dbName + ' / ' + st.storeName,
            title: dbName + ' / ' + st.storeName,
            path: 'indexedDB://' + dbName + '/' + st.storeName,
            ownerSlug: ownerSlug,
            size: null,
            recordCount: st.count,
            sensitive: false,
            snippet: snippet || (st.count + ' record' + (st.count === 1 ? '' : 's'))
          });

          // Index lightweight summaries for structured stores so individual saved items are searchable
          if (Array.isArray(st.samples) && st.samples.length > 0) {
            for (let k = 0; k < st.samples.length; k++) {
              const row = st.samples[k];
              if (!row || typeof row !== 'object') continue;
              const label = row.title || row.name || row.label || row.itemName || row.slug || row.city || row.id || ('Record #' + (k + 1));
              const rowText = extractSearchableStrings(row, 600);
              items.push({
                id: 'idb-row:' + dbName + '/' + st.storeName + ':' + k,
                category: 'saved-data',
                storageType: 'indexeddb-record',
                dbName: dbName,
                storeName: st.storeName,
                recordData: row,
                name: String(label),
                title: String(label),
                path: 'indexedDB://' + dbName + '/' + st.storeName + ' #' + (k + 1),
                ownerSlug: ownerSlug,
                size: byteLengthOf(safePrettyJson(row)),
                recordCount: null,
                sensitive: false,
                snippet: rowText
              });
            }
          }
        }
      }
      if (idbStoreItems > 0) sources.push('IndexedDB (' + idbStoreItems + ' stores)');
    }

    // Restore any already-cached site-file content into the fresh index
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it && it.category === 'site-file' && it.relPath && _siteContentCache.has(it.relPath)) {
        const cached = _siteContentCache.get(it.relPath);
        if (cached && (it.size == null || cached.size === it.size)) {
          it.content = cached.content;
        }
      }
    }

    if (d.includeSiteContent && !fileProtocol && fetchFn) {
      await indexSiteFileContents(items, { fetch: fetchFn, location: loc, cache: d.cache });
    }

    const meta = {
      builtAt: Date.now(),
      sources: sources,
      warnings: warnings,
      virtualFolderCount: virtualFolderCount,
      driveCount: driveCount
    };

    if (!deps) {
      _indexItems = items;
      _indexMeta = meta;
      _indexDirty = false;
    }
    return { items: items, meta: meta };
  }

  async function indexSiteFileContents(items, deps) {
    const d = deps || {};
    const list = Array.isArray(items) ? items : _indexItems;
    const fetchFn = d.fetch !== undefined ? d.fetch : (typeof fetch === 'function' ? fetch : null);
    const loc = d.location !== undefined ? d.location : (typeof window !== 'undefined' ? window.location : null);
    const cache = d.cache || _siteContentCache;
    const isGlobalRun = !deps;

    if (!fetchFn || isFileProtocol(loc)) {
      if (isGlobalRun) _contentIndexState = { running: false, indexed: 0, total: 0, done: false };
      return { indexed: 0, total: 0 };
    }

    const targets = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!isIndexableSiteFile(it)) continue;
      if (typeof it.content === 'string' && it.content.length > 0) continue;
      const cached = cache.get(it.relPath);
      if (cached && (it.size == null || cached.size === it.size)) {
        it.content = cached.content;
        continue;
      }
      targets.push(it);
    }

    const total = targets.length;
    if (total === 0) {
      if (isGlobalRun) _contentIndexState = { running: false, indexed: 0, total: 0, done: true };
      return { indexed: 0, total: 0 };
    }

    const runId = isGlobalRun ? (++_contentIndexRunId) : 0;
    let indexed = 0;
    let nextIdx = 0;
    let lastRenderAt = 0;

    if (isGlobalRun) {
      _contentIndexState = { running: true, indexed: 0, total: total, done: false };
      if (_isOpen && _ui) updateStatusBar();
    }

    function maybeRenderProgress(force) {
      if (!isGlobalRun || runId !== _contentIndexRunId) return;
      _contentIndexState.indexed = indexed;
      if (!_isOpen || !_ui) return;
      const now = Date.now();
      if (!force && now - lastRenderAt < 250) return;
      lastRenderAt = now;
      if (_ui.input && _ui.input.value.trim().length > 0 && !_viewerOpen) {
        render();
      } else {
        updateStatusBar();
      }
    }

    async function worker() {
      while (nextIdx < total) {
        if (isGlobalRun && runId !== _contentIndexRunId) return;
        const item = targets[nextIdx++];
        try {
          const resp = await fetchFn('../' + item.relPath, { cache: 'default' });
          if (resp && resp.ok && typeof resp.text === 'function') {
            const txt = await resp.text();
            const clipped = String(txt || '').slice(0, MAX_CONTENT_CHARS);
            item.content = clipped;
            cache.set(item.relPath, { size: item.size, content: clipped });
          }
        } catch (_e) {
          // Ignore individual fetch errors (offline/CORS/404)
        }
        indexed += 1;
        maybeRenderProgress(false);
      }
    }

    const workerCount = Math.min(CONTENT_FETCH_CONCURRENCY, total);
    const workers = [];
    for (let i = 0; i < workerCount; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    if (isGlobalRun && runId === _contentIndexRunId) {
      _contentIndexState = { running: false, indexed: indexed, total: total, done: true };
      maybeRenderProgress(true);
    }
    return { indexed: indexed, total: total };
  }

  /* ------------------------------------------------------------------
     Counts & Search Ranking
     ------------------------------------------------------------------ */

  function computeCounts(items) {
    const list = Array.isArray(items) ? items : [];
    const byCategory = {
      'app': 0,
      'site-file': 0,
      'virtual-file': 0,
      'drive': 0,
      'saved-data': 0
    };
    const folderMap = new Map();
    let filesTotal = 0;

    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.category) continue;
      if (byCategory[it.category] !== undefined) {
        byCategory[it.category] += 1;
      }
      if (it.category === 'site-file' || it.category === 'virtual-file' || (it.category === 'drive' && it.kind === 'drive-file')) {
        filesTotal += 1;
      }
      const bucket = folderBucketOf(it);
      folderMap.set(bucket, (folderMap.get(bucket) || 0) + 1);
    }

    const byFolder = Array.from(folderMap.entries())
      .map(function (entry) { return { name: entry[0], count: entry[1] }; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });

    return {
      total: list.length,
      filesTotal: filesTotal,
      byCategory: byCategory,
      byFolder: byFolder
    };
  }

  function scoreItem(item, tokens, fullQuery) {
    const title = String(item.title || item.name || '').toLowerCase();
    const name = String(item.name || '').toLowerCase();
    const pathStr = String(item.path || item.relPath || '').toLowerCase();
    const slug = String(item.slug || item.ownerSlug || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
    const desc = String(item.description || '').toLowerCase();
    const snippet = String(item.snippet || '').toLowerCase();
    const content = String(item.content || '').toLowerCase();
    const combined = title + '\n' + name + '\n' + pathStr + '\n' + slug + '\n' + tags + '\n' + desc + '\n' + snippet + '\n' + content;

    let score = 0;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!combined.includes(tok)) return -1;
      if (title === tok || name === tok) score += 100;
      else if (title.startsWith(tok) || name.startsWith(tok)) score += 60;
      else if (title.includes(tok) || name.includes(tok)) score += 35;

      if (pathStr.includes(tok)) score += 25;
      if (slug && slug === tok) score += 45;
      else if (slug && slug.includes(tok)) score += 20;
      if (tags && tags.includes(tok)) score += 18;
      if (desc && desc.includes(tok)) score += 12;
      if (snippet && snippet.includes(tok)) score += 8;
      if (content && content.includes(tok)) score += 6;
    }

    if (fullQuery && tokens.length > 1 && content && content.includes(fullQuery)) {
      score += 18;
    }

    if (fullQuery && (title === fullQuery || name === fullQuery || slug === fullQuery)) {
      score += 120;
    } else if (fullQuery && pathStr.endsWith('/' + fullQuery)) {
      score += 80;
    }

    // Light category priority on ties
    if (item.category === 'app') score += 5;
    else if (item.category === 'virtual-file') score += 3;
    else if (item.category === 'saved-data') score += 2;
    else if (item.category === 'site-file') score += 1;

    return score;
  }

  function filterAndRank(items, query, category) {
    const list = Array.isArray(items) ? items : [];
    const cat = category && category !== 'all' ? category : 'all';
    const q = String(query || '').trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

    const filtered = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;
      if (cat !== 'all' && item.category !== cat) continue;
      if (tokens.length === 0) {
        filtered.push({ item: item, score: 0 });
      } else {
        const s = scoreItem(item, tokens, q);
        if (s >= 0) filtered.push({ item: item, score: s });
      }
    }

    if (tokens.length > 0) {
      filtered.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return String(a.item.title || a.item.name || '').localeCompare(String(b.item.title || b.item.name || ''));
      });
    } else {
      const order = { 'app': 0, 'virtual-file': 1, 'drive': 2, 'saved-data': 3, 'site-file': 4 };
      filtered.sort(function (a, b) {
        const oa = order[a.item.category] !== undefined ? order[a.item.category] : 9;
        const ob = order[b.item.category] !== undefined ? order[b.item.category] : 9;
        if (oa !== ob) return oa - ob;
        return String(a.item.title || a.item.name || '').localeCompare(String(b.item.title || b.item.name || ''));
      });
    }

    return filtered.map(function (entry) { return entry.item; });
  }

  /* ------------------------------------------------------------------
     Open / Pull-Up Dispatch
     ------------------------------------------------------------------ */

  function downloadText(filename, text, mimeType) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([text], { type: mimeType || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  function downloadBytes(bytes, filename, mimeType) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download.bin';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  function recentKeyForItem(item) {
    if (!item || !item.category) return '';
    if (item.category === 'app' && item.slug) return 'app:' + item.slug;
    if (item.category === 'site-file') return 'site-file:' + (item.relPath || normalizeRelPath(item.path));
    if (item.category === 'virtual-file' && item.path) return 'virtual-file:' + item.path;
    if (item.category === 'drive' && item.driveId) return 'drive:' + item.driveId + ':' + (item.drivePath || '');
    return '';
  }

  function recordRecentItem(item, lsOverride) {
    const key = recentKeyForItem(item);
    if (!key) return;
    const ls = lsOverride !== undefined ? lsOverride : (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!ls || typeof ls.getItem !== 'function' || typeof ls.setItem !== 'function') return;
    const entry = {
      key: key,
      category: item.category,
      slug: item.slug || undefined,
      relPath: item.relPath || (item.category === 'site-file' ? normalizeRelPath(item.path) : undefined),
      path: item.path || undefined,
      parentDir: item.parentDir || undefined,
      name: item.name || undefined,
      title: item.title || item.name || item.slug || item.path || '',
      mimeType: item.mimeType || undefined,
      branch: item.branch || undefined,
      ownerSlug: item.ownerSlug || undefined,
      driveId: item.driveId || undefined,
      driveName: item.driveName || undefined,
      drivePath: item.drivePath || undefined,
      kind: item.kind || undefined,
      unlocked: item.unlocked !== undefined ? Boolean(item.unlocked) : undefined,
      openedAt: Date.now()
    };
    let list = [];
    try {
      const raw = ls.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      }
    } catch (_err) {
      list = [];
    }
    const next = [entry].concat(list.filter(function (row) { return row && row.key !== key; })).slice(0, MAX_RECENT_ITEMS);
    try {
      ls.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch (_err) {
      // Ignore quota/storage errors
    }
  }

  function getRecentItems(indexItems, lsOverride, maxItems) {
    const limit = typeof maxItems === 'number' && maxItems > 0 ? maxItems : MAX_RECENT_ITEMS;
    const ls = lsOverride !== undefined ? lsOverride : (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!ls || typeof ls.getItem !== 'function') return [];

    const byKey = new Map();
    const indexByKey = new Map();
    const indexedApps = new Set();
    let hasIndexedApps = false;
    if (Array.isArray(indexItems)) {
      for (let i = 0; i < indexItems.length; i++) {
        const it = indexItems[i];
        const k = recentKeyForItem(it);
        if (k) indexByKey.set(k, it);
        if (it && it.category === 'app' && it.slug) {
          hasIndexedApps = true;
          indexedApps.add(it.slug);
        }
      }
    }

    function addEntry(raw, ts) {
      const key = recentKeyForItem(raw);
      if (!key) return;
      const openedAt = Math.max(0, Number(ts) || 0);
      if (!openedAt) return;
      const prev = byKey.get(key);
      if (prev && prev.openedAt >= openedAt) return;
      const indexed = indexByKey.get(key);
      const merged = indexed ? Object.assign({}, indexed, { openedAt: openedAt }) : Object.assign({}, raw, { openedAt: openedAt });
      byKey.set(key, merged);
    }

    try {
      const rawRecent = ls.getItem(RECENT_STORAGE_KEY);
      if (rawRecent) {
        const parsed = JSON.parse(rawRecent);
        if (Array.isArray(parsed)) {
          parsed.forEach(function (row) {
            if (row && typeof row === 'object') addEntry(row, row.openedAt);
          });
        }
      }
    } catch (_err) { /* ignore */ }

    const builtinNonApps = new Set(['apps', 'mobile', 'manager', 'files', 'statistics', 'settings', 'themes']);
    try {
      const rawStats = ls.getItem(APP_STATS_STORAGE_KEY);
      if (rawStats) {
        const parsed = JSON.parse(rawStats);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.keys(parsed).forEach(function (slug) {
            const row = parsed[slug];
            if (!row || typeof row !== 'object') return;
            const ts = Number(row.lastOpened) || 0;
            if (ts <= 0) return;
            if (hasIndexedApps ? !indexedApps.has(slug) : builtinNonApps.has(slug)) return;
            addEntry({
              category: 'app',
              slug: slug,
              title: row.title || slug,
              name: slug,
              path: 'apps/' + slug + '/'
            }, ts);
          });
        }
      }
    } catch (_err) { /* ignore */ }

    return Array.from(byKey.values())
      .sort(function (a, b) { return b.openedAt - a.openedAt; })
      .slice(0, limit);
  }

  async function openItem(item, mode, deps) {
    if (!item) return { ok: false, action: 'none' };
    const d = deps || {};
    const shell = d.shell !== undefined ? d.shell : _shell;
    const vf = d.virtualFiles !== undefined ? d.virtualFiles : (root && root.RCVirtualFiles);
    const drivesApi = d.encryptedDrives !== undefined ? d.encryptedDrives : (root && root.RCEncryptedDrives);
    const onViewData = d.onViewData || showViewer;
    const onClose = d.onClose || close;
    const ls = d.localStorage;

    if (mode !== 'files' && (item.category === 'app' || item.category === 'site-file' || item.category === 'virtual-file' || item.category === 'drive')) {
      recordRecentItem(item, ls);
    }

    if (item.category === 'app') {
      if (shell && typeof shell.focusApp === 'function') {
        shell.focusApp(item.slug);
      } else if (shell && typeof shell.openApp === 'function') {
        shell.openApp(item.slug);
      }
      if (typeof onClose === 'function') onClose();
      return { ok: true, action: 'app', slug: item.slug };
    }

    if (item.category === 'site-file') {
      const relPath = item.relPath || normalizeRelPath(item.path);
      if (mode === 'files') {
        if (shell && typeof shell.openFilesWindow === 'function') {
          shell.openFilesWindow(null, item.parentDir || parentDirOf(relPath, true));
        }
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'files', path: item.parentDir || parentDirOf(relPath, true) };
      }

      const isBin = Boolean(shell && typeof shell.isBinaryPath === 'function' && shell.isBinaryPath(item.name));
      if (mode === 'preview' || isBin) {
        if (shell && typeof shell.openPreviewWindow === 'function') {
          shell.openPreviewWindow(relPath);
        }
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'preview', path: relPath };
      }

      if (shell && typeof shell.readRepoFile === 'function' && typeof shell.openCodeWindow === 'function') {
        try {
          const text = await shell.readRepoFile(relPath, item.branch || 'main');
          shell.openCodeWindow(relPath, text);
          if (typeof onClose === 'function') onClose();
          return { ok: true, action: 'code', path: relPath };
        } catch (_err) {
          // Under file:// or offline, fall back to preview window
          if (typeof shell.openPreviewWindow === 'function') {
            shell.openPreviewWindow(relPath);
            if (typeof onClose === 'function') onClose();
            return { ok: true, action: 'preview-fallback', path: relPath };
          }
          return { ok: false, action: 'error', path: relPath };
        }
      }

      if (shell && typeof shell.openPreviewWindow === 'function') {
        shell.openPreviewWindow(relPath);
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'preview', path: relPath };
      }
      return { ok: false, action: 'no-shell' };
    }

    if (item.category === 'virtual-file') {
      if (mode === 'files') {
        if (shell && typeof shell.openFilesWindow === 'function') {
          shell.openFilesWindow(null, item.parentDir || parentDirOf(item.path, true));
        }
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'files', path: item.parentDir || parentDirOf(item.path, true) };
      }
      if (item.path === '/data/music-player.app') {
        if (shell && typeof shell.openApp === 'function') shell.openApp('music-player');
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'music-player', path: item.path };
      }
      if (vf && typeof vf.isAudioFile === 'function' && vf.isAudioFile(item.name, item.mimeType)) {
        try {
          if (root) root.__rcMusicPlayerPendingTrack = item.path;
          if (typeof BroadcastChannel !== 'undefined') {
            const ch = new BroadcastChannel('carnsi_music_player_v1');
            ch.postMessage({ type: 'play-track', path: item.path });
            ch.close();
          }
        } catch (_e) { /* ignore */ }
        if (shell && typeof shell.openApp === 'function') shell.openApp('music-player');
        if (typeof onClose === 'function') onClose();
        return { ok: true, action: 'music-track', path: item.path };
      }
      if (vf && typeof vf.readFile === 'function') {
        try {
          const vRes = await vf.readFile(item.path);
          if (typeof vRes.text === 'string' && shell && typeof shell.openCodeWindow === 'function') {
            shell.openCodeWindow(vRes.path, vRes.text);
            if (typeof onClose === 'function') onClose();
            return { ok: true, action: 'code', path: vRes.path };
          }
          if (typeof onViewData === 'function') {
            onViewData(item, {
              title: vRes.path,
              meta: 'Virtual binary file • ' + (vRes.mimeType || item.mimeType) + ' • ' + formatBytes(vRes.bytes ? vRes.bytes.byteLength : item.size),
              content: 'Binary file (' + (vRes.mimeType || item.mimeType) + '). Use Download to save a local copy.',
              bytes: vRes.bytes || null,
              downloadName: vRes.name || item.name,
              mimeType: vRes.mimeType || item.mimeType,
              ownerSlug: 'files'
            });
          }
          return { ok: true, action: 'viewer-binary', path: vRes.path };
        } catch (err) {
          if (typeof onViewData === 'function') {
            onViewData(item, {
              title: item.path,
              meta: 'Virtual file • Error reading file',
              content: 'Unable to read ' + item.path + ': ' + (err && err.message ? err.message : String(err)),
              ownerSlug: 'files'
            });
          }
          return { ok: false, action: 'error', path: item.path };
        }
      }
      return { ok: false, action: 'no-vf' };
    }

    if (item.category === 'drive') {
      if (item.kind === 'drive-file' && item.unlocked && drivesApi && typeof drivesApi.readFile === 'function') {
        try {
          const res = await drivesApi.readFile(item.driveId, item.drivePath);
          if (typeof res.text === 'string' && shell && typeof shell.openCodeWindow === 'function') {
            shell.openCodeWindow(item.driveName + ':/' + res.path, res.text);
            if (typeof onClose === 'function') onClose();
            return { ok: true, action: 'code', path: item.path };
          }
          downloadBytes(res.bytes, res.name, res.mimeType);
          return { ok: true, action: 'download', path: item.path };
        } catch (_err) {
          if (shell && typeof shell.openFilesWindow === 'function') {
            shell.openFilesWindow();
            if (typeof onClose === 'function') onClose();
          }
          return { ok: false, action: 'drive-error', path: item.path };
        }
      }
      if (shell && typeof shell.openFilesWindow === 'function') {
        shell.openFilesWindow();
      }
      if (typeof onClose === 'function') onClose();
      return { ok: true, action: 'files-drive', driveId: item.driveId };
    }

    if (item.category === 'saved-data') {
      if (typeof onViewData === 'function') {
        await openSavedDataInViewer(item, onViewData, d);
      }
      return { ok: true, action: 'viewer', key: item.key || item.path };
    }

    return { ok: false, action: 'unknown' };
  }

  async function openSavedDataInViewer(item, onViewData, deps) {
    const d = deps || {};
    const ls = d.localStorage !== undefined ? d.localStorage : (typeof localStorage !== 'undefined' ? localStorage : null);
    const idbFactory = d.indexedDB !== undefined ? d.indexedDB : (typeof indexedDB !== 'undefined' ? indexedDB : null);

    if (item.storageType === 'localstorage') {
      if (item.sensitive) {
        onViewData(item, {
          title: 'localStorage://' + item.key,
          meta: 'Sensitive vault key • ' + formatBytes(item.size) + (item.ownerSlug ? ' • App: ' + item.ownerSlug : ''),
          redacted: true,
          content: 'Contents of "' + item.key + '" are redacted for security. Open the owning app to unlock or inspect this vault safely.',
          ownerSlug: item.ownerSlug || 'manager'
        });
        return;
      }
      let raw = '';
      try {
        raw = ls ? (ls.getItem(item.key) || '') : '';
      } catch (err) {
        raw = 'Error reading localStorage key: ' + (err && err.message ? err.message : String(err));
      }
      const pretty = safePrettyJson(raw);
      const countLabel = typeof item.recordCount === 'number' ? ' • ' + item.recordCount + ' entries' : '';
      onViewData(item, {
        title: 'localStorage://' + item.key,
        meta: 'localStorage • ' + formatBytes(item.size) + countLabel + (item.ownerSlug ? ' • App: ' + item.ownerSlug : ''),
        content: pretty,
        downloadName: item.key.replace(/[^a-zA-Z0-9._-]+/g, '_') + '.json',
        mimeType: 'application/json;charset=utf-8',
        ownerSlug: item.ownerSlug
      });
      return;
    }

    if (item.storageType === 'indexeddb-record') {
      const pretty = safePrettyJson(item.recordData);
      onViewData(item, {
        title: item.path,
        meta: 'IndexedDB record • ' + formatBytes(item.size) + (item.ownerSlug ? ' • App: ' + item.ownerSlug : ''),
        content: pretty,
        downloadName: (item.dbName + '_' + item.storeName + '_record').replace(/[^a-zA-Z0-9._-]+/g, '_') + '.json',
        mimeType: 'application/json;charset=utf-8',
        ownerSlug: item.ownerSlug
      });
      return;
    }

    if (item.storageType === 'indexeddb') {
      try {
        const rows = await readIdbStoreRecords(idbFactory, item.dbName, item.storeName, 200);
        const pretty = safePrettyJson(rows);
        onViewData(item, {
          title: 'indexedDB://' + item.dbName + '/' + item.storeName,
          meta: 'IndexedDB store • ' + item.recordCount + ' total record(s) (showing ' + rows.length + ')' + (item.ownerSlug ? ' • App: ' + item.ownerSlug : ''),
          content: pretty,
          downloadName: (item.dbName + '_' + item.storeName).replace(/[^a-zA-Z0-9._-]+/g, '_') + '.json',
          mimeType: 'application/json;charset=utf-8',
          ownerSlug: item.ownerSlug
        });
      } catch (err) {
        onViewData(item, {
          title: 'indexedDB://' + item.dbName + '/' + item.storeName,
          meta: 'IndexedDB store • Error',
          content: 'Unable to read IndexedDB store: ' + (err && err.message ? err.message : String(err)),
          ownerSlug: item.ownerSlug
        });
      }
    }
  }

  /* ------------------------------------------------------------------
     DOM Highlighting & UI Construction (zero innerHTML with data)
     ------------------------------------------------------------------ */

  function appendHighlightedText(parent, text, tokens) {
    const str = String(text == null ? '' : text);
    if (!tokens || tokens.length === 0) {
      parent.textContent = str;
      return;
    }
    const lower = str.toLowerCase();
    const ranges = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      let start = 0;
      while (start < lower.length) {
        const idx = lower.indexOf(tok, start);
        if (idx === -1) break;
        ranges.push([idx, idx + tok.length]);
        start = idx + tok.length;
        if (ranges.length > 24) break;
      }
    }
    if (ranges.length === 0) {
      parent.textContent = str;
      return;
    }
    ranges.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
      const prev = merged[merged.length - 1];
      const cur = ranges[i];
      if (cur[0] <= prev[1]) {
        if (cur[1] > prev[1]) prev[1] = cur[1];
      } else {
        merged.push(cur);
      }
    }
    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      const r = merged[i];
      if (r[0] > cursor) {
        parent.appendChild(document.createTextNode(str.slice(cursor, r[0])));
      }
      const mark = document.createElement('mark');
      mark.textContent = str.slice(r[0], r[1]);
      parent.appendChild(mark);
      cursor = r[1];
    }
    if (cursor < str.length) {
      parent.appendChild(document.createTextNode(str.slice(cursor)));
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function ensureUI() {
    if (_ui || typeof document === 'undefined' || !document.body) return _ui;

    const overlay = el('div', 'rc-gsearch-overlay');
    overlay.id = 'rc-global-search-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Global Search');
    overlay.hidden = true;

    const dialog = el('div', 'rc-gsearch-dialog');

    // Titlebar
    const titlebar = el('div', 'rc-gsearch-titlebar');
    const tbLeft = el('div', 'rc-gsearch-titlebar-left');
    tbLeft.appendChild(el('span', 'rc-gsearch-titlebar-title', 'GLOBAL SEARCH — /apps'));
    tbLeft.appendChild(el('span', 'rc-gsearch-kbd-badge', 'Alt+S / ⌘S'));
    const tbActions = el('div', 'rc-gsearch-titlebar-actions');
    const refreshBtn = el('button', 'rc-gsearch-win-btn', '↻');
    refreshBtn.type = 'button';
    refreshBtn.title = 'Refresh index';
    refreshBtn.setAttribute('aria-label', 'Refresh search index');
    const closeBtn = el('button', 'rc-gsearch-win-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Close (Esc)';
    closeBtn.setAttribute('aria-label', 'Close global search');
    tbActions.appendChild(refreshBtn);
    tbActions.appendChild(closeBtn);
    titlebar.appendChild(tbLeft);
    titlebar.appendChild(tbActions);

    // Search input bar
    const inputBar = el('div', 'rc-gsearch-input-bar');
    inputBar.appendChild(el('span', 'rc-gsearch-prompt', 'FIND>'));
    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'rc-global-search-input';
    input.className = 'rc-gsearch-input';
    input.placeholder = 'Search apps, filenames, words inside files, /data, drives, and saved data...';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-label', 'Search all apps, files, and saved data');
    const clearBtn = el('button', 'rc-gsearch-clear-btn');
    clearBtn.type = 'button';
    clearBtn.title = 'Clear search';
    clearBtn.setAttribute('aria-label', 'Clear search');
    clearBtn.appendChild(el('span', 'rc-gsearch-clear-label', 'Clear'));
    const clearIcon = el('span', 'rc-gsearch-clear-icon', '×');
    clearIcon.setAttribute('aria-hidden', 'true');
    clearBtn.appendChild(clearIcon);
    clearBtn.hidden = true;
    const counter = el('span', 'rc-gsearch-counter', '0 items');
    inputBar.appendChild(input);
    inputBar.appendChild(clearBtn);
    inputBar.appendChild(counter);

    // Category tabs
    const tabsBar = el('div', 'rc-gsearch-tabs');
    tabsBar.setAttribute('role', 'tablist');
    const tabBtns = new Map();
    CATEGORIES.forEach(function (cat) {
      const btn = el('button', 'rc-gsearch-tab');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.dataset.cat = cat.id;
      const lbl = el('span', '', cat.label);
      const cnt = el('span', 'rc-gsearch-tab-count', '0');
      btn.appendChild(lbl);
      btn.appendChild(cnt);
      btn.addEventListener('click', function () {
        _activeCategory = cat.id;
        _selectedIdx = 0;
        hideViewer();
        render();
        input.focus();
      });
      tabsBar.appendChild(btn);
      tabBtns.set(cat.id, { btn: btn, cnt: cnt });
    });

    // Status line
    const statusBar = el('div', 'rc-gsearch-status');
    const statusText = el('span', '', 'Indexing...');
    const statusRight = el('span', '', '');
    statusBar.appendChild(statusText);
    statusBar.appendChild(statusRight);

    // Body
    const body = el('div', 'rc-gsearch-body');
    const resultsWrap = el('div', 'rc-gsearch-results-wrap');
    const overview = el('div', 'rc-gsearch-overview');
    const resultsList = el('ul', 'rc-gsearch-results');
    resultsList.setAttribute('role', 'listbox');
    const truncatedNote = el('div', 'rc-gsearch-truncated-note');
    truncatedNote.hidden = true;
    resultsWrap.appendChild(overview);
    resultsWrap.appendChild(resultsList);
    resultsWrap.appendChild(truncatedNote);

    // Inline Viewer
    const viewer = el('div', 'rc-gsearch-viewer');
    viewer.hidden = true;
    const viewerHead = el('div', 'rc-gsearch-viewer-head');
    const viewerInfo = el('div', 'rc-gsearch-viewer-info');
    const viewerTitle = el('div', 'rc-gsearch-viewer-title', '');
    const viewerMeta = el('div', 'rc-gsearch-viewer-meta', '');
    viewerInfo.appendChild(viewerTitle);
    viewerInfo.appendChild(viewerMeta);
    const viewerActions = el('div', 'rc-gsearch-viewer-actions');
    const viewerBackBtn = el('button', 'rc-gsearch-mini-btn', '← Back');
    viewerBackBtn.type = 'button';
    const viewerCopyBtn = el('button', 'rc-gsearch-mini-btn', 'Copy');
    viewerCopyBtn.type = 'button';
    const viewerDlBtn = el('button', 'rc-gsearch-mini-btn', 'Download');
    viewerDlBtn.type = 'button';
    const viewerOpenAppBtn = el('button', 'rc-gsearch-mini-btn', 'Open App');
    viewerOpenAppBtn.type = 'button';
    viewerActions.appendChild(viewerBackBtn);
    viewerActions.appendChild(viewerCopyBtn);
    viewerActions.appendChild(viewerDlBtn);
    viewerActions.appendChild(viewerOpenAppBtn);
    viewerHead.appendChild(viewerInfo);
    viewerHead.appendChild(viewerActions);
    const viewerBody = el('pre', 'rc-gsearch-viewer-content', '');
    viewer.appendChild(viewerHead);
    viewer.appendChild(viewerBody);

    body.appendChild(resultsWrap);
    body.appendChild(viewer);

    // Mobile Recent panel (shown when search input is empty on mobile)
    const recentPanel = el('div', 'rc-gsearch-recent');
    const recentTitle = el('div', 'rc-gsearch-recent-title', 'Recent');
    const recentList = el('ul', 'rc-gsearch-recent-list');
    recentList.setAttribute('role', 'list');
    recentPanel.appendChild(recentTitle);
    recentPanel.appendChild(recentList);

    // Footer
    const footer = el('div', 'rc-gsearch-footer');
    const hints = el('div', 'rc-gsearch-hints');
    const addHint = function (k, label) {
      const span = el('span', 'rc-gsearch-hint');
      span.appendChild(el('kbd', '', k));
      span.appendChild(document.createTextNode(label));
      hints.appendChild(span);
    };
    addHint('↑↓', 'Navigate');
    addHint('Enter', 'Open');
    addHint('Tab', 'Filter');
    addHint('Esc', 'Close');
    footer.appendChild(hints);
    footer.appendChild(el('span', '', isFileProtocol() ? 'Local file:// mode' : 'Site hub mode'));

    dialog.appendChild(titlebar);
    dialog.appendChild(inputBar);
    dialog.appendChild(tabsBar);
    dialog.appendChild(statusBar);
    dialog.appendChild(recentPanel);
    dialog.appendChild(body);
    dialog.appendChild(footer);
    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    // Event bindings
    overlay.addEventListener('mousedown', function (e) {
      if (e.target === overlay) close();
    });
    closeBtn.addEventListener('click', close);
    refreshBtn.addEventListener('click', function () {
      _indexDirty = true;
      refreshIndex(true);
    });
    clearBtn.addEventListener('click', function () {
      input.value = '';
      clearBtn.hidden = true;
      _selectedIdx = 0;
      hideViewer();
      render();
      input.focus();
    });
    input.addEventListener('input', function () {
      clearBtn.hidden = input.value.length === 0;
      _selectedIdx = 0;
      if (_viewerOpen) hideViewer();
      render();
    });
    input.addEventListener('keydown', onInputKeyDown);
    viewerBackBtn.addEventListener('click', function () {
      hideViewer();
      input.focus();
    });

    _ui = {
      overlay,
      dialog,
      input,
      clearBtn,
      counter,
      tabBtns,
      statusText,
      statusRight,
      resultsWrap,
      overview,
      resultsList,
      truncatedNote,
      viewer,
      viewerTitle,
      viewerMeta,
      viewerCopyBtn,
      viewerDlBtn,
      viewerOpenAppBtn,
      viewerBody,
      recentPanel,
      recentTitle,
      recentList
    };
    return _ui;
  }

  function injectTaskbarButton() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('taskbar-global-search-btn')) return;
    const taskbar = document.getElementById('retro-taskbar');
    if (!taskbar) return;
    const startWrap = taskbar.querySelector('.taskbar-start-wrap');
    const tray = taskbar.querySelector('.taskbar-tray');
    const btn = el('button', 'taskbar-search-btn');
    btn.id = 'taskbar-global-search-btn';
    btn.type = 'button';
    btn.title = 'Global Search (Alt+S / Cmd+S)';
    btn.setAttribute('aria-label', 'Open Global Search');
    btn.appendChild(el('span', '', 'Search'));
    btn.appendChild(el('span', 'taskbar-search-btn-kbd', '⌘S'));
    btn.addEventListener('click', function () { toggle(); });
    if (startWrap && startWrap.parentNode === taskbar) {
      taskbar.insertBefore(btn, startWrap.nextSibling);
    } else if (tray && tray.parentNode === taskbar) {
      taskbar.insertBefore(btn, tray);
    } else {
      taskbar.appendChild(btn);
    }
  }

  function showViewer(_item, payload) {
    const ui = ensureUI();
    if (!ui || !payload) return;
    _viewerOpen = true;
    ui.resultsWrap.hidden = true;
    ui.viewer.hidden = false;
    ui.viewerTitle.textContent = payload.title || '';
    ui.viewerMeta.textContent = payload.meta || '';
    ui.viewerBody.className = payload.redacted ? 'rc-gsearch-viewer-redacted' : 'rc-gsearch-viewer-content';
    ui.viewerBody.textContent = payload.content || '';

    ui.viewerCopyBtn.hidden = Boolean(payload.redacted || !payload.content);
    ui.viewerCopyBtn.textContent = 'Copy';
    ui.viewerCopyBtn.onclick = function () {
      const txt = payload.content || '';
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(txt).then(function () {
          ui.viewerCopyBtn.textContent = 'Copied!';
          setTimeout(function () { ui.viewerCopyBtn.textContent = 'Copy'; }, 1200);
        }).catch(function () { /* ignore */ });
      }
    };

    const hasDownload = Boolean(!payload.redacted && (payload.bytes || payload.downloadName));
    ui.viewerDlBtn.hidden = !hasDownload;
    ui.viewerDlBtn.onclick = function () {
      if (payload.bytes) {
        downloadBytes(payload.bytes, payload.downloadName || 'file.bin', payload.mimeType);
      } else {
        downloadText(payload.downloadName || 'data.json', payload.content || '', payload.mimeType);
      }
    };

    const ownerSlug = payload.ownerSlug;
    ui.viewerOpenAppBtn.hidden = !ownerSlug || !_shell;
    if (ownerSlug) {
      ui.viewerOpenAppBtn.textContent = ownerSlug === 'files' ? 'Open Files' : (ownerSlug === 'manager' ? 'Open Manager' : 'Open ' + ownerSlug);
      ui.viewerOpenAppBtn.onclick = function () {
        if (!_shell) return;
        if (ownerSlug === 'files' && typeof _shell.openFilesWindow === 'function') {
          _shell.openFilesWindow();
        } else if (ownerSlug === 'manager' && typeof _shell.openAppManagerWindow === 'function') {
          _shell.openAppManagerWindow();
        } else if (typeof _shell.focusApp === 'function') {
          _shell.focusApp(ownerSlug);
        } else if (typeof _shell.openApp === 'function') {
          _shell.openApp(ownerSlug);
        }
        close();
      };
    }
  }

  function hideViewer() {
    if (!_ui) return;
    _viewerOpen = false;
    _ui.viewer.hidden = true;
    _ui.resultsWrap.hidden = false;
  }

  function render() {
    const ui = ensureUI();
    if (!ui) return;
    const query = ui.input.value || '';
    const isSearching = query.trim().length > 0;
    ui.overlay.classList.toggle('is-searching', isSearching);
    ui.dialog.classList.toggle('is-searching', isSearching);

    if (ui.recentPanel && ui.recentList) {
      const recents = getRecentItems(_indexItems);
      ui.recentList.textContent = '';
      if (recents.length === 0) {
        ui.recentTitle.hidden = true;
        ui.recentList.hidden = true;
      } else {
        ui.recentTitle.hidden = false;
        ui.recentList.hidden = false;
        recents.forEach(function (item) {
          const li = el('li', 'rc-gsearch-item rc-gsearch-recent-item');
          const main = el('div', 'rc-gsearch-item-main');
          const head = el('div', 'rc-gsearch-item-head');
          const badge = el('span', 'rc-gsearch-badge', CATEGORY_LABELS[item.category] || item.category);
          badge.dataset.cat = item.category;
          head.appendChild(badge);
          head.appendChild(el('span', 'rc-gsearch-item-title', item.title || item.name || item.slug || item.path));
          main.appendChild(head);
          if (item.path) {
            main.appendChild(el('div', 'rc-gsearch-item-meta', item.path));
          }
          li.appendChild(main);
          li.addEventListener('click', function () {
            openItem(item, 'open');
          });
          ui.recentList.appendChild(li);
        });
      }
    }

    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const counts = computeCounts(_indexItems);

    // Update category tabs
    ui.tabBtns.forEach(function (entry, catId) {
      const isActive = _activeCategory === catId;
      entry.btn.classList.toggle('is-active', isActive);
      entry.btn.setAttribute('aria-selected', String(isActive));
      const c = catId === 'all' ? counts.total : (counts.byCategory[catId] || 0);
      entry.cnt.textContent = String(c);
    });

    // Matches
    const matches = filterAndRank(_indexItems, query, _activeCategory);
    _lastMatches = matches;
    if (_selectedIdx >= matches.length) _selectedIdx = Math.max(0, matches.length - 1);

    ui.counter.textContent = query.trim()
      ? (matches.length + ' of ' + counts.total + ' items (' + counts.filesTotal + ' files)')
      : (counts.filesTotal + ' files • ' + counts.total + ' total items');

    // Status line
    updateStatusBar();

    // Overview panel (only on empty query & All tab)
    ui.overview.textContent = '';
    if (!query.trim() && _activeCategory === 'all') {
      ui.overview.hidden = false;
      ui.overview.appendChild(el('div', 'rc-gsearch-overview-title', 'Indexed Files & Saved Data Breakdown'));
      const grid = el('div', 'rc-gsearch-summary-grid');
      const cards = [
        { label: 'Total Files', num: counts.filesTotal, cat: 'site-file' },
        { label: 'Apps', num: counts.byCategory['app'], cat: 'app' },
        { label: 'Site Files', num: counts.byCategory['site-file'], cat: 'site-file' },
        { label: 'Virtual /data', num: counts.byCategory['virtual-file'], cat: 'virtual-file' },
        { label: 'Saved Data', num: counts.byCategory['saved-data'], cat: 'saved-data' },
        { label: 'Drives', num: counts.byCategory['drive'], cat: 'drive' }
      ];
      cards.forEach(function (card) {
        const b = el('button', 'rc-gsearch-stat-card');
        b.type = 'button';
        b.appendChild(el('span', 'rc-gsearch-stat-num', String(card.num)));
        b.appendChild(el('span', 'rc-gsearch-stat-label', card.label));
        b.addEventListener('click', function () {
          _activeCategory = card.cat;
          _selectedIdx = 0;
          render();
          ui.input.focus();
        });
        grid.appendChild(b);
      });
      ui.overview.appendChild(grid);

      if (counts.byFolder.length > 0) {
        const folderRow = el('div', 'rc-gsearch-folder-list');
        counts.byFolder.slice(0, 14).forEach(function (f) {
          const chip = el('button', 'rc-gsearch-folder-chip');
          chip.type = 'button';
          chip.appendChild(el('span', '', f.name));
          chip.appendChild(el('span', 'rc-gsearch-folder-chip-count', '(' + f.count + ')'));
          chip.addEventListener('click', function () {
            if (f.name === '/data') {
              _activeCategory = 'virtual-file';
            } else if (f.name === 'localStorage' || f.name === 'IndexedDB') {
              _activeCategory = 'saved-data';
            } else if (f.name === 'apps') {
              _activeCategory = 'app';
            } else if (f.name === 'drives') {
              _activeCategory = 'drive';
            } else {
              _activeCategory = 'site-file';
              ui.input.value = f.name === '(root)' ? '' : f.name + '/';
              ui.clearBtn.hidden = ui.input.value.length === 0;
            }
            _selectedIdx = 0;
            render();
            ui.input.focus();
          });
          folderRow.appendChild(chip);
        });
        ui.overview.appendChild(folderRow);
      }
    } else {
      ui.overview.hidden = true;
    }

    // Results list
    ui.resultsList.textContent = '';
    if (matches.length === 0) {
      ui.truncatedNote.hidden = true;
      const emptyMsg = query.trim()
        ? ('No matches for "' + query.trim() + '"' + (_activeCategory !== 'all' ? ' in ' + _activeCategory : '') + '.')
        : 'No items available in this category.';
      ui.resultsList.appendChild(el('li', 'rc-gsearch-empty', emptyMsg));
      return;
    }

    const renderCount = Math.min(matches.length, MAX_RENDERED_ITEMS);
    for (let i = 0; i < renderCount; i++) {
      const item = matches[i];
      const li = el('li', 'rc-gsearch-item' + (i === _selectedIdx ? ' is-selected' : ''));
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === _selectedIdx));
      li.dataset.index = String(i);

      const main = el('div', 'rc-gsearch-item-main');
      const head = el('div', 'rc-gsearch-item-head');
      const badge = el('span', 'rc-gsearch-badge', CATEGORY_LABELS[item.category] || item.category);
      badge.dataset.cat = item.category;
      head.appendChild(badge);
      if (item.sensitive) {
        const lockBadge = el('span', 'rc-gsearch-badge', 'Redacted');
        lockBadge.dataset.cat = 'saved-data';
        head.appendChild(lockBadge);
      }
      const titleEl = el('span', 'rc-gsearch-item-title');
      appendHighlightedText(titleEl, item.title || item.name, tokens);
      head.appendChild(titleEl);
      main.appendChild(head);

      const metaEl = el('div', 'rc-gsearch-item-meta');
      const metaLine = item.path + (item.ownerSlug ? ' • ' + item.ownerSlug : '');
      appendHighlightedText(metaEl, metaLine, tokens);
      main.appendChild(metaEl);

      if (item.snippet || item.description || item.content) {
        const snipText = buildMatchSnippet(item, tokens, 200);
        if (snipText) {
          const snipEl = el('div', 'rc-gsearch-item-snippet');
          appendHighlightedText(snipEl, snipText, tokens);
          main.appendChild(snipEl);
        }
      }

      const side = el('div', 'rc-gsearch-item-side');
      const sizeParts = [];
      if (typeof item.fileCount === 'number') sizeParts.push(item.fileCount + ' files');
      if (typeof item.recordCount === 'number') sizeParts.push(item.recordCount + ' rec');
      if (typeof item.size === 'number') sizeParts.push(formatBytes(item.size));
      if (sizeParts.length > 0) {
        side.appendChild(el('span', 'rc-gsearch-item-size', sizeParts.join(' • ')));
      }

      const actions = el('div', 'rc-gsearch-item-actions');
      if (item.category === 'site-file') {
        const prevBtn = el('button', 'rc-gsearch-mini-btn', 'Preview');
        prevBtn.type = 'button';
        prevBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openItem(item, 'preview');
        });
        const filesBtn = el('button', 'rc-gsearch-mini-btn', 'Files');
        filesBtn.type = 'button';
        filesBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openItem(item, 'files');
        });
        actions.appendChild(prevBtn);
        actions.appendChild(filesBtn);
      } else if (item.category === 'virtual-file') {
        const filesBtn = el('button', 'rc-gsearch-mini-btn', 'Files');
        filesBtn.type = 'button';
        filesBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openItem(item, 'files');
        });
        actions.appendChild(filesBtn);
      } else if (item.category === 'app') {
        const openBtn = el('button', 'rc-gsearch-mini-btn', item.isOpen ? 'Focus' : 'Open');
        openBtn.type = 'button';
        openBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openItem(item, 'open');
        });
        actions.appendChild(openBtn);
      } else if (item.category === 'saved-data') {
        const viewBtn = el('button', 'rc-gsearch-mini-btn', 'Inspect');
        viewBtn.type = 'button';
        viewBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          openItem(item, 'inspect');
        });
        actions.appendChild(viewBtn);
      }
      side.appendChild(actions);

      li.appendChild(main);
      li.appendChild(side);

      (function (idx, targetItem) {
        li.addEventListener('mousemove', function () {
          if (_selectedIdx !== idx) {
            _selectedIdx = idx;
            updateSelectedHighlight();
          }
        });
        li.addEventListener('click', function () {
          openItem(targetItem, 'open');
        });
      })(i, item);

      ui.resultsList.appendChild(li);
    }

    if (matches.length > MAX_RENDERED_ITEMS) {
      ui.truncatedNote.hidden = false;
      ui.truncatedNote.textContent = 'Showing first ' + MAX_RENDERED_ITEMS + ' of ' + matches.length + ' matches. Type more to narrow results.';
    } else {
      ui.truncatedNote.hidden = true;
    }
  }

  function updateSelectedHighlight() {
    if (!_ui) return;
    const rows = _ui.resultsList.querySelectorAll('.rc-gsearch-item');
    for (let i = 0; i < rows.length; i++) {
      const active = i === _selectedIdx;
      rows[i].classList.toggle('is-selected', active);
      rows[i].setAttribute('aria-selected', String(active));
      if (active && typeof rows[i].scrollIntoView === 'function') {
        rows[i].scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function onInputKeyDown(e) {
    if (!e) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (_viewerOpen) {
        hideViewer();
      } else {
        close();
      }
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const idx = CATEGORIES.findIndex(function (c) { return c.id === _activeCategory; });
      const next = (idx + (e.shiftKey ? -1 : 1) + CATEGORIES.length) % CATEGORIES.length;
      _activeCategory = CATEGORIES[next].id;
      _selectedIdx = 0;
      hideViewer();
      render();
      return;
    }
    const maxVisible = Math.min(_lastMatches.length, MAX_RENDERED_ITEMS);
    if (e.key === 'ArrowDown') {
      if (maxVisible === 0) return;
      e.preventDefault();
      _selectedIdx = (_selectedIdx + 1) % maxVisible;
      updateSelectedHighlight();
      return;
    }
    if (e.key === 'ArrowUp') {
      if (maxVisible === 0) return;
      e.preventDefault();
      _selectedIdx = (_selectedIdx - 1 + maxVisible) % maxVisible;
      updateSelectedHighlight();
      return;
    }
    if (e.key === 'Enter') {
      if (_lastMatches[_selectedIdx]) {
        e.preventDefault();
        openItem(_lastMatches[_selectedIdx], 'open');
      }
    }
  }

  /* ------------------------------------------------------------------
     Public Lifecycle
     ------------------------------------------------------------------ */

  function updateStatusBar() {
    if (!_ui) return;
    const srcText = _indexMeta.sources.length ? ('Sources: ' + _indexMeta.sources.join(', ')) : 'No items indexed yet';
    if (_contentIndexState.running && _contentIndexState.total > 0) {
      _ui.statusText.textContent = srcText + ' • Reading file contents (' + _contentIndexState.indexed + '/' + _contentIndexState.total + ')...';
    } else if (_contentIndexState.done && _siteContentCache.size > 0) {
      _ui.statusText.textContent = srcText + ' • Full-text indexed (' + _siteContentCache.size + ' site files)';
    } else {
      _ui.statusText.textContent = srcText;
    }
    _ui.statusRight.textContent = _indexMeta.warnings.length ? ('Warnings: ' + _indexMeta.warnings.length) : '';
    _ui.statusRight.className = _indexMeta.warnings.length ? 'rc-gsearch-status-warn' : '';
  }

  async function refreshIndex(force) {
    if (!force && !_indexDirty && _indexItems.length > 0) {
      if (!_contentIndexState.running && !_contentIndexState.done) {
        indexSiteFileContents(_indexItems);
      }
      return;
    }
    if (_indexPromise) return _indexPromise;
    if (force) {
      _siteContentCache.clear();
      _contentIndexState = { running: false, indexed: 0, total: 0, done: false };
    }
    if (_ui) _ui.statusText.textContent = 'Indexing apps, files, and saved data...';
    _indexPromise = buildIndex().then(function () {
      _indexPromise = null;
      if (_isOpen) render();
      indexSiteFileContents(_indexItems);
    }).catch(function () {
      _indexPromise = null;
      if (_isOpen) render();
    });
    return _indexPromise;
  }

  function open() {
    const ui = ensureUI();
    if (!ui) return;
    if (_shell && typeof _shell.closeMenus === 'function') {
      _shell.closeMenus();
    }
    _isOpen = true;
    hideViewer();
    ui.overlay.hidden = false;
    render();
    setTimeout(function () {
      if (_isOpen && ui.input) {
        ui.input.focus();
        ui.input.select();
      }
    }, 0);
    refreshIndex(_indexDirty);
  }

  function close() {
    if (!_ui) return;
    _isOpen = false;
    _viewerOpen = false;
    _ui.viewer.hidden = true;
    _ui.resultsWrap.hidden = false;
    _ui.overlay.hidden = true;
  }

  function toggle() {
    if (_isOpen) close();
    else open();
  }

  function registerShell(shellApi) {
    _shell = shellApi || null;
    _indexDirty = true;
    injectTaskbarButton();
    if (_isOpen) refreshIndex(true);
  }

  const SWIPE_DOWN_MIN_DISTANCE = 48;
  const SWIPE_DOWN_EDGE_ZONE_PX = 88;

  function shouldTriggerSwipeDown(input) {
    if (!input) return false;
    const startY = Number(input.startY);
    const endY = Number(input.endY);
    const startX = Number(input.startX || 0);
    const endX = Number(input.endX || 0);
    if (!Number.isFinite(startY) || !Number.isFinite(endY)) return false;

    const dy = endY - startY;
    const dx = endX - startX;
    if (dy < SWIPE_DOWN_MIN_DISTANCE) return false;
    if (Math.abs(dy) <= Math.abs(dx) * 1.2) return false;

    if (input.isHomeScreen) return true;
    const topOffset = Number(input.topOffset || 0);
    if (Number.isFinite(topOffset) && startY <= topOffset + SWIPE_DOWN_EDGE_ZONE_PX) return true;
    return false;
  }

  function isElementScrolledDown(startTarget, boundaryEl) {
    let node = startTarget;
    while (node && node !== boundaryEl && node !== document.body) {
      if (typeof node.scrollTop === 'number' && node.scrollTop > 0) {
        return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  function bindMobileSwipeDown() {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    let swipeState = null;
    let suppressClickUntil = 0;

    function getPoint(e, isEnd) {
      if (!e) return null;
      if (isEnd && e.changedTouches && e.changedTouches[0]) {
        return { x: e.changedTouches[0].clientX || 0, y: e.changedTouches[0].clientY || 0, source: 'touch', pointerId: null };
      }
      if (!isEnd && e.touches && e.touches.length === 1) {
        return { x: e.touches[0].clientX || 0, y: e.touches[0].clientY || 0, source: 'touch', pointerId: null };
      }
      if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
        if (!isEnd && e.pointerType === 'mouse' && e.button !== 0) return null;
        return { x: e.clientX, y: e.clientY, source: 'pointer', pointerId: e.pointerId != null ? e.pointerId : null };
      }
      return null;
    }

    function onSwipeStart(e) {
      if (_isOpen) {
        swipeState = null;
        return;
      }
      const pt = getPoint(e, false);
      if (!pt) return;
      if (swipeState && swipeState.source === 'touch' && pt.source === 'pointer') return;
      const target = e.target;
      if (!target || !target.closest) return;
      const screen = target.closest('#mobile-app-screen');
      if (!screen) return;
      const rect = screen.getBoundingClientRect ? screen.getBoundingClientRect() : null;
      if (!rect || rect.height <= 0 || rect.width <= 0) return;
      if (screen.classList && screen.classList.contains('is-switcher-open')) return;
      if (target.closest('.rc-gsearch-overlay, .menu-dropdown, .mobile-app-switcher, input, textarea, select')) return;
      if (isElementScrolledDown(target, screen)) return;

      const inAppSlot = Boolean(target.closest('.mobile-app-slot'));
      swipeState = {
        startX: pt.x,
        startY: pt.y,
        topOffset: rect.top || 0,
        isHomeScreen: !inAppSlot,
        source: pt.source,
        pointerId: pt.pointerId
      };
    }

    function onSwipeCancel(e) {
      if (!swipeState) return;
      if (swipeState.source === 'pointer' && e && e.pointerId != null && swipeState.pointerId != null && e.pointerId !== swipeState.pointerId) {
        return;
      }
      swipeState = null;
    }

    function onSwipeEnd(e) {
      if (!swipeState || _isOpen) {
        swipeState = null;
        return;
      }
      const pt = getPoint(e, true);
      if (!pt) {
        swipeState = null;
        return;
      }
      if (swipeState.source === 'touch' && pt.source === 'pointer') return;
      if (swipeState.source === 'pointer' && pt.source === 'touch') return;
      if (swipeState.source === 'pointer' && pt.pointerId != null && swipeState.pointerId != null && pt.pointerId !== swipeState.pointerId) {
        return;
      }
      const snap = swipeState;
      swipeState = null;
      const trigger = shouldTriggerSwipeDown({
        startX: snap.startX,
        startY: snap.startY,
        endX: pt.x,
        endY: pt.y,
        topOffset: snap.topOffset,
        isHomeScreen: snap.isHomeScreen
      });
      if (trigger) {
        suppressClickUntil = Date.now() + 350;
        open();
      }
    }

    document.addEventListener('pointerdown', onSwipeStart, { capture: true, passive: true });
    document.addEventListener('pointerup', onSwipeEnd, { capture: true, passive: true });
    document.addEventListener('pointercancel', onSwipeCancel, { capture: true, passive: true });
    document.addEventListener('touchstart', onSwipeStart, { capture: true, passive: true });
    document.addEventListener('touchend', onSwipeEnd, { capture: true, passive: true });
    document.addEventListener('touchcancel', onSwipeCancel, { capture: true, passive: true });
    document.addEventListener('click', function (e) {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  function bindGlobalListeners() {
    if (_listenersBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    _listenersBound = true;

    window.addEventListener('keydown', function (e) {
      if (isSearchShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        if (_shell && typeof _shell.closeMenus === 'function') {
          _shell.closeMenus();
        }
        toggle();
        return;
      }
      if (_isOpen && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (_viewerOpen) hideViewer();
        else close();
      }
    }, true);

    window.addEventListener('message', function (e) {
      const data = e && e.data;
      if (!data || data.type !== 'carnsi:toggle-global-search') return;
      const opaque = isFileProtocol();
      if (!opaque && e.origin !== window.location.origin) return;
      toggle();
    });

    window.addEventListener('carnsi:virtual-files-changed', function () {
      _indexDirty = true;
      if (_isOpen) refreshIndex(true);
    });

    window.addEventListener('carnsi:auth-changed', function () {
      _indexDirty = true;
      _indexItems = [];
      if (_isOpen) refreshIndex(true);
    });

    bindMobileSwipeDown();

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectTaskbarButton);
      } else {
        injectTaskbarButton();
      }
    }
  }

  bindGlobalListeners();

  return {
    CATEGORIES,
    isSearchShortcut,
    shouldTriggerSwipeDown,
    registerShell,
    buildIndex,
    indexSiteFileContents,
    buildMatchSnippet,
    isTextSearchableFile,
    computeCounts,
    filterAndRank,
    recordRecentItem,
    getRecentItems,
    openItem,
    open,
    close,
    toggle,
    isOpen: function () { return _isOpen; },
    invalidateIndex: function () { _indexDirty = true; },
    getCounts: function () { return computeCounts(_indexItems); }
  };
});
