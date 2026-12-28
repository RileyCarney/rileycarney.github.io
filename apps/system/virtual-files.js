/* ==========================================================================
   apps/system/virtual-files.js
   Shared virtual /files/ filesystem backed by IndexedDB (carnsi_virtual_files_v1).
   - Shared across guest and signed-in users on the device so org-admin locks
     apply consistently to all users in the organization.
   - Default system entries (/files, /files/music, /files/music-player.app,
     /files/README.txt) are always-locked and cannot be deleted, overwritten,
     moved, or unlocked by anyone.
   - Org administrators (members of an org with manageOrg permission) can
     lock/unlock user-created files and folders.
   - Zero external dependencies. UMD: window.RCVirtualFiles / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCVirtualFiles = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DB_NAME = 'carnsi_virtual_files_v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'entries';
  const CHANNEL_NAME = 'carnsi_virtual_files_v1';
  const EVENT_NAME = 'carnsi:virtual-files-changed';
  const FILES_ROOT = '/files';
  const MUSIC_ROOT = '/files/music';

  const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;
  const TEXT_EXT_RE = /\.(txt|md|markdown|json|js|mjs|cjs|ts|tsx|jsx|css|html|htm|xml|svg|csv|tsv|yml|yaml|toml|ini|conf|sh|bat|ps1|py|rs|go|c|h|cpp|java|sql|log|app)$/i;

  const DEFAULT_APP_JSON = JSON.stringify({
    slug: 'music-player',
    title: 'Music Player',
    type: 'app',
    entry: '/apps/music-player/index.html',
    libraryPath: '/files/music'
  }, null, 2) + '\n';

  const DEFAULT_README = [
    'carn.si Virtual /files/ Directory',
    '=================================',
    '',
    'This folder is shared across users on this browser/device and stores',
    'user-imported files (such as audio tracks for Music Player) and folders.',
    '',
    'Lock Rules:',
    '- Default system items (marked Always Locked) can never be deleted,',
    '  overwritten, moved, or unlocked by anyone, including org admins.',
    '- Organization administrators can lock user-created files and folders.',
    '  Locked items cannot be deleted or overwritten until an administrator',
    '  from the same organization unlocks them.',
    '- Unlocked items can be created, uploaded, moved, and deleted freely.',
    ''
  ].join('\n');

  const MIME_BY_EXT = {
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
    '.opus': 'audio/opus',
    '.webm': 'audio/webm',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.app': 'application/x-carnsi-app+json',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp'
  };

  let _overrides = null;
  let _dbPromise = null;
  let _channel = null;
  const _subscribers = new Set();
  let _channelListenerBound = false;

  function makeErr(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : null;
  }

  function resetConfig() {
    _overrides = null;
    resetDbConnection();
  }

  function resetDbConnection() {
    const pending = _dbPromise;
    _dbPromise = null;
    if (pending && typeof pending.then === 'function') {
      pending.then(function (db) {
        try { if (db && typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
      }).catch(function () { /* ignore */ });
    }
  }

  function getBroadcastChannel() {
    if (_channel) return _channel;
    if (typeof BroadcastChannel === 'undefined') return null;
    try {
      _channel = new BroadcastChannel(CHANNEL_NAME);
      if (!_channelListenerBound) {
        _channelListenerBound = true;
        _channel.addEventListener('message', function (ev) {
          const detail = (ev && ev.data) || { path: FILES_ROOT, action: 'sync' };
          notifyLocalSubscribers(detail);
        });
      }
      return _channel;
    } catch (_e) {
      return null;
    }
  }

  function notifyLocalSubscribers(detail) {
    _subscribers.forEach(function (fn) {
      try { fn(detail); } catch (_e) { /* ignore subscriber error */ }
    });
  }

  function emitChange(path, action) {
    const detail = { path: path || FILES_ROOT, action: action || 'update', ts: Date.now() };
    notifyLocalSubscribers(detail);
    try {
      if (root && typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        root.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: detail }));
      }
    } catch (_e) { /* ignore */ }
    try {
      const ch = getBroadcastChannel();
      if (ch) ch.postMessage(detail);
    } catch (_e) { /* ignore */ }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    _subscribers.add(fn);
    getBroadcastChannel();
    return function unsubscribe() {
      _subscribers.delete(fn);
    };
  }

  function utf8Encode(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(str, 'utf8'));
    }
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      out[i] = str.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('utf8');
    }
    let s = '';
    for (let i = 0; i < bytes.length; i++) {
      s += String.fromCharCode(bytes[i]);
    }
    return s;
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data.slice();
    if (data instanceof ArrayBuffer) return new Uint8Array(data).slice();
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
    }
    if (typeof data === 'string') return utf8Encode(data);
    throw makeErr('INVALID_PARAMS', 'File data must be a string, ArrayBuffer, or Uint8Array.');
  }

  function baseNameOf(absPath) {
    if (!absPath || absPath === '/') return '';
    const idx = absPath.lastIndexOf('/');
    return absPath.slice(idx + 1);
  }

  function parentOf(absPath) {
    if (!absPath || absPath === FILES_ROOT) return '/';
    const idx = absPath.lastIndexOf('/');
    if (idx <= 0) return '/';
    return absPath.slice(0, idx);
  }

  function guessMimeType(name, provided) {
    if (provided && typeof provided === 'string' && provided.trim()) {
      return provided.trim();
    }
    const dot = String(name || '').lastIndexOf('.');
    if (dot >= 0) {
      const ext = String(name).slice(dot).toLowerCase();
      if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
    }
    return 'application/octet-stream';
  }

  function isTextLike(name, mimeType) {
    const m = String(mimeType || '').toLowerCase();
    if (m.startsWith('text/') || m === 'application/json' || m.endsWith('+json') || m === 'application/xml' || m.endsWith('+xml')) {
      return true;
    }
    return TEXT_EXT_RE.test(String(name || ''));
  }

  function isAudioFile(name, mimeType) {
    const m = String(mimeType || '').toLowerCase();
    if (m.startsWith('audio/')) return true;
    return AUDIO_EXT_RE.test(String(name || ''));
  }

  function normalizePath(raw) {
    if (typeof raw !== 'string') {
      throw makeErr('INVALID_PARAMS', 'Path must be a string.');
    }
    if (raw.indexOf('\0') !== -1) {
      throw makeErr('INVALID_PARAMS', 'Path must not contain null bytes.');
    }
    if (raw.indexOf('\\') !== -1) {
      throw makeErr('INVALID_PARAMS', 'Path must not contain backslashes.');
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      throw makeErr('INVALID_PARAMS', 'Path cannot be empty.');
    }
    if (/^[a-zA-Z]:/.test(trimmed)) {
      throw makeErr('INVALID_PARAMS', 'Drive letter paths are not allowed.');
    }

    let rel;
    if (trimmed.startsWith('/')) {
      const cleanAbs = trimmed.replace(/\/+$/, '') || '/';
      if (cleanAbs === FILES_ROOT) return FILES_ROOT;
      if (!cleanAbs.startsWith(FILES_ROOT + '/')) {
        throw makeErr('INVALID_PARAMS', 'Path must reside under /files/.');
      }
      rel = cleanAbs.slice(FILES_ROOT.length + 1);
    } else {
      rel = trimmed.replace(/\/+$/, '');
      if (rel === 'files') return FILES_ROOT;
      if (rel.startsWith('files/')) rel = rel.slice('files/'.length);
    }

    if (!rel) return FILES_ROOT;
    const segments = rel.split('/');
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg === '.' || seg === '..') {
        throw makeErr('INVALID_PARAMS', 'Invalid path segment "' + seg + '".');
      }
    }
    return FILES_ROOT + '/' + segments.join('/');
  }

  function cloneAdminLock(lock) {
    if (!lock || typeof lock !== 'object') return null;
    return {
      orgId: String(lock.orgId || ''),
      orgName: String(lock.orgName || ''),
      lockedBy: String(lock.lockedBy || ''),
      lockedAt: Number(lock.lockedAt || 0)
    };
  }

  function cloneMeta(entry) {
    if (!entry) return null;
    return {
      path: entry.path,
      parent: entry.parent,
      name: entry.name,
      type: entry.type,
      mimeType: entry.mimeType || (entry.type === 'dir' ? 'inode/directory' : 'application/octet-stream'),
      size: typeof entry.size === 'number' ? entry.size : 0,
      defaultLocked: Boolean(entry.defaultLocked),
      adminLock: cloneAdminLock(entry.adminLock),
      createdAt: entry.createdAt || 0,
      updatedAt: entry.updatedAt || 0,
      createdBy: entry.createdBy || null
    };
  }

  /* --------------------------------------------------------------------------
     IAM / Session Resolution
     -------------------------------------------------------------------------- */

  function findGlobalProp(propName, opts) {
    if (opts && opts[propName] !== undefined) return opts[propName];
    if (_overrides && _overrides[propName] !== undefined) return _overrides[propName];
    const key = propName === 'session' ? 'RCSession' : 'RCIAM';
    if (root && root[key]) return root[key];
    try {
      if (root && root.parent && root.parent !== root && root.parent[key]) {
        return root.parent[key];
      }
    } catch (_e) { /* cross-origin */ }
    return null;
  }

  function getActorContext(opts) {
    const session = findGlobalProp('session', opts);
    const iam = findGlobalProp('iam', opts);
    let user = null;
    if (session && typeof session.getCurrentUser === 'function') {
      try { user = session.getCurrentUser(); } catch (_e) { user = null; }
    }
    const username = user && user.username ? String(user.username) : null;
    let ctx = null;
    if (username && iam && typeof iam.getEffectiveContext === 'function') {
      try { ctx = iam.getEffectiveContext(username); } catch (_e) { ctx = null; }
    }
    // IMPORTANT: RCIAM.getEffectiveContext returns allTruePerms() when ctx.org is null.
    // Only treat a user as an org admin when they belong to an actual org with manageOrg.
    const isOrgAdmin = Boolean(
      username &&
      ctx &&
      ctx.org &&
      ctx.org.id &&
      ctx.permissions &&
      ctx.permissions.manageOrg
    );
    return {
      username: username,
      orgId: ctx && ctx.org ? String(ctx.org.id || '') : null,
      orgName: ctx && ctx.org ? String(ctx.org.name || '') : null,
      isOrgAdmin: isOrgAdmin
    };
  }

  function getAdminStatus(opts) {
    return getActorContext(opts);
  }

  /* --------------------------------------------------------------------------
     IndexedDB Persistence + Injectable Test Storage
     -------------------------------------------------------------------------- */

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB request failed')); };
    });
  }

  function openDb() {
    if (_dbPromise) return _dbPromise;
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      return Promise.reject(makeErr('INTERNAL_ERROR', 'IndexedDB is unavailable.'));
    }
    _dbPromise = new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'path' });
          store.createIndex('by_parent', 'parent', { unique: false });
        }
      };
      req.onsuccess = function () {
        const db = req.result;
        db.onversionchange = function () {
          try { db.close(); } catch (_e) { /* ignore */ }
          _dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = function () {
        _dbPromise = null;
        reject(req.error || new Error('Failed to open virtual files database'));
      };
    });
    return _dbPromise;
  }

  function getStorage() {
    if (_overrides && _overrides.storage) return _overrides.storage;
    return {
      async get(path) {
        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const res = await reqToPromise(tx.objectStore(STORE_NAME).get(path));
        return res || null;
      },
      async getAll() {
        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readonly');
        const res = await reqToPromise(tx.objectStore(STORE_NAME).getAll());
        return Array.isArray(res) ? res : [];
      },
      async put(record) {
        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        await reqToPromise(tx.objectStore(STORE_NAME).put(record));
      },
      async delete(path) {
        const db = await openDb();
        const tx = db.transaction(STORE_NAME, 'readwrite');
        await reqToPromise(tx.objectStore(STORE_NAME).delete(path));
      }
    };
  }

  function buildDefaultEntries() {
    const now = Date.now();
    const appBytes = utf8Encode(DEFAULT_APP_JSON);
    const readmeBytes = utf8Encode(DEFAULT_README);
    return [
      {
        path: FILES_ROOT,
        parent: '/',
        name: 'files',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      },
      {
        path: MUSIC_ROOT,
        parent: FILES_ROOT,
        name: 'music',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      },
      {
        path: FILES_ROOT + '/music-player.app',
        parent: FILES_ROOT,
        name: 'music-player.app',
        type: 'file',
        mimeType: 'application/x-carnsi-app+json',
        size: appBytes.byteLength,
        bytes: appBytes,
        text: DEFAULT_APP_JSON,
        defaultLocked: true,
        adminLock: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      },
      {
        path: FILES_ROOT + '/README.txt',
        parent: FILES_ROOT,
        name: 'README.txt',
        type: 'file',
        mimeType: 'text/plain; charset=utf-8',
        size: readmeBytes.byteLength,
        bytes: readmeBytes,
        text: DEFAULT_README,
        defaultLocked: true,
        adminLock: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      }
    ];
  }

  async function ensureDefaults() {
    const storage = getStorage();
    const defaults = buildDefaultEntries();
    for (let i = 0; i < defaults.length; i++) {
      const def = defaults[i];
      const existing = await storage.get(def.path);
      if (!existing || !existing.defaultLocked) {
        await storage.put(def);
      }
    }
  }

  async function ensureAncestorDirs(absPath, storage, createdBy) {
    const parts = absPath.split('/').filter(Boolean);
    // parts[0] is 'files'
    let cur = FILES_ROOT;
    for (let i = 1; i < parts.length - 1; i++) {
      cur = cur + '/' + parts[i];
      const existing = await storage.get(cur);
      if (!existing) {
        const now = Date.now();
        await storage.put({
          path: cur,
          parent: parentOf(cur),
          name: parts[i],
          type: 'dir',
          mimeType: 'inode/directory',
          size: 0,
          bytes: null,
          text: null,
          defaultLocked: false,
          adminLock: null,
          createdAt: now,
          updatedAt: now,
          createdBy: createdBy || null
        });
      } else if (existing.type !== 'dir') {
        throw makeErr('INVALID_PARAMS', 'Parent path "' + cur + '" is a file, not a folder.');
      }
    }
  }

  /* --------------------------------------------------------------------------
     Public Read API
     -------------------------------------------------------------------------- */

  async function listAll() {
    await ensureDefaults();
    const storage = getStorage();
    const all = await storage.getAll();
    return all
      .filter(function (e) { return e && typeof e.path === 'string' && (e.path === FILES_ROOT || e.path.startsWith(FILES_ROOT + '/')); })
      .map(cloneMeta)
      .sort(function (a, b) {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });
      });
  }

  async function listDirectory(dirPath) {
    await ensureDefaults();
    const norm = normalizePath(dirPath || FILES_ROOT);
    const all = await getStorage().getAll();
    return all
      .filter(function (e) { return e && e.parent === norm; })
      .map(cloneMeta)
      .sort(function (a, b) {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
  }

  async function getEntry(path) {
    await ensureDefaults();
    const norm = normalizePath(path);
    const rec = await getStorage().get(norm);
    return rec ? cloneMeta(rec) : null;
  }

  async function readFile(path) {
    await ensureDefaults();
    const norm = normalizePath(path);
    const rec = await getStorage().get(norm);
    if (!rec) throw makeErr('NOT_FOUND', 'File not found: ' + norm);
    if (rec.type !== 'file') throw makeErr('INVALID_PARAMS', 'Path is a folder, not a file: ' + norm);
    let bytes;
    if (rec.bytes instanceof Uint8Array) {
      bytes = rec.bytes.slice();
    } else if (rec.bytes instanceof ArrayBuffer) {
      bytes = new Uint8Array(rec.bytes).slice();
    } else if (ArrayBuffer.isView(rec.bytes)) {
      bytes = new Uint8Array(rec.bytes.buffer, rec.bytes.byteOffset, rec.bytes.byteLength).slice();
    } else if (typeof rec.text === 'string') {
      bytes = utf8Encode(rec.text);
    } else {
      bytes = new Uint8Array(0);
    }
    const text = typeof rec.text === 'string'
      ? rec.text
      : (isTextLike(rec.name, rec.mimeType) ? utf8Decode(bytes) : null);
    return {
      path: rec.path,
      parent: rec.parent,
      name: rec.name,
      mimeType: rec.mimeType || guessMimeType(rec.name),
      size: typeof rec.size === 'number' ? rec.size : bytes.byteLength,
      bytes: bytes,
      text: text,
      defaultLocked: Boolean(rec.defaultLocked),
      adminLock: cloneAdminLock(rec.adminLock),
      createdAt: rec.createdAt || 0,
      updatedAt: rec.updatedAt || 0,
      createdBy: rec.createdBy || null
    };
  }

  async function listAudioFiles(rootPath) {
    await ensureDefaults();
    const norm = normalizePath(rootPath || FILES_ROOT);
    const prefix = norm === FILES_ROOT ? FILES_ROOT + '/' : norm + '/';
    const all = await getStorage().getAll();
    return all
      .filter(function (e) {
        if (!e || e.type !== 'file') return false;
        if (!e.path.startsWith(prefix)) return false;
        return isAudioFile(e.name, e.mimeType);
      })
      .map(cloneMeta)
      .sort(function (a, b) {
        return a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });
      });
  }

  /* --------------------------------------------------------------------------
     Public Write & Locking API
     -------------------------------------------------------------------------- */

  function assertNotLockedForWrite(existing, verb) {
    if (!existing) return;
    if (existing.defaultLocked) {
      throw makeErr('DEFAULT_LOCKED', '"' + existing.path + '" is a default always-locked item and cannot be ' + verb + '.');
    }
    if (existing.adminLock) {
      const by = existing.adminLock.lockedBy || 'an administrator';
      const org = existing.adminLock.orgName ? ' (' + existing.adminLock.orgName + ')' : '';
      throw makeErr('LOCKED_BY_ADMIN', '"' + existing.path + '" is locked by ' + by + org + ' and cannot be ' + verb + '.');
    }
  }

  async function createFolder(folderPath, opts) {
    await ensureDefaults();
    const norm = normalizePath(folderPath);
    const storage = getStorage();
    const existing = await storage.get(norm);
    if (existing) {
      if (existing.type === 'dir') return cloneMeta(existing);
      throw makeErr('INVALID_PARAMS', 'A file already exists at "' + norm + '".');
    }
    const actor = getActorContext(opts);
    await ensureAncestorDirs(norm, storage, actor.username);
    const now = Date.now();
    const record = {
      path: norm,
      parent: parentOf(norm),
      name: baseNameOf(norm),
      type: 'dir',
      mimeType: 'inode/directory',
      size: 0,
      bytes: null,
      text: null,
      defaultLocked: false,
      adminLock: null,
      createdAt: now,
      updatedAt: now,
      createdBy: actor.username
    };
    await storage.put(record);
    emitChange(norm, 'mkdir');
    return cloneMeta(record);
  }

  async function putFile(filePath, data, mimeType, opts) {
    await ensureDefaults();
    const norm = normalizePath(filePath);
    if (norm === FILES_ROOT) {
      throw makeErr('DEFAULT_LOCKED', 'Cannot overwrite /files.');
    }
    const storage = getStorage();
    const existing = await storage.get(norm);
    if (existing) {
      if (existing.type === 'dir') {
        throw makeErr('INVALID_PARAMS', 'A folder already exists at "' + norm + '".');
      }
      assertNotLockedForWrite(existing, 'overwritten');
    }
    const actor = getActorContext(opts);
    await ensureAncestorDirs(norm, storage, actor.username);

    const name = baseNameOf(norm);
    const resolvedMime = guessMimeType(name, mimeType);
    const bytes = toUint8Array(data);
    const textVal = (typeof data === 'string')
      ? data
      : (isTextLike(name, resolvedMime) && bytes.byteLength <= 1024 * 1024 ? utf8Decode(bytes) : null);
    const now = Date.now();
    const record = {
      path: norm,
      parent: parentOf(norm),
      name: name,
      type: 'file',
      mimeType: resolvedMime,
      size: bytes.byteLength,
      bytes: bytes,
      text: textVal,
      defaultLocked: false,
      adminLock: null,
      createdAt: existing ? (existing.createdAt || now) : now,
      updatedAt: now,
      createdBy: actor.username
    };
    await storage.put(record);
    emitChange(norm, 'put');
    return cloneMeta(record);
  }

  async function deleteEntry(targetPath, opts) {
    await ensureDefaults();
    const norm = normalizePath(targetPath);
    const storage = getStorage();
    const existing = await storage.get(norm);
    if (!existing) {
      throw makeErr('NOT_FOUND', 'Entry not found: ' + norm);
    }
    assertNotLockedForWrite(existing, 'deleted');

    const toDelete = [existing.path];
    if (existing.type === 'dir') {
      const prefix = norm + '/';
      const all = await storage.getAll();
      for (let i = 0; i < all.length; i++) {
        const child = all[i];
        if (!child || !child.path || !child.path.startsWith(prefix)) continue;
        assertNotLockedForWrite(child, 'deleted (folder contains locked item)');
        toDelete.push(child.path);
      }
    }

    for (let i = 0; i < toDelete.length; i++) {
      await storage.delete(toDelete[i]);
    }
    emitChange(norm, 'delete');
    return { deleted: toDelete.length, paths: toDelete };
  }

  async function moveEntry(fromPath, toPath, opts) {
    await ensureDefaults();
    const src = normalizePath(fromPath);
    const dst = normalizePath(toPath);
    if (src === dst) return getEntry(src);
    if (dst.startsWith(src + '/')) {
      throw makeErr('INVALID_PARAMS', 'Cannot move a folder into itself.');
    }

    const storage = getStorage();
    const srcRec = await storage.get(src);
    if (!srcRec) throw makeErr('NOT_FOUND', 'Source not found: ' + src);
    assertNotLockedForWrite(srcRec, 'moved');

    const dstRec = await storage.get(dst);
    if (dstRec) {
      if (dstRec.type === 'dir' && srcRec.type === 'dir') {
        throw makeErr('INVALID_PARAMS', 'Destination folder already exists: ' + dst);
      }
      if (dstRec.type === 'dir' || srcRec.type === 'dir') {
        throw makeErr('INVALID_PARAMS', 'Destination already exists: ' + dst);
      }
      assertNotLockedForWrite(dstRec, 'overwritten');
    }

    const actor = getActorContext(opts);
    await ensureAncestorDirs(dst, storage, actor.username);

    const now = Date.now();
    if (srcRec.type === 'file') {
      const moved = Object.assign({}, srcRec, {
        path: dst,
        parent: parentOf(dst),
        name: baseNameOf(dst),
        updatedAt: now
      });
      await storage.put(moved);
      await storage.delete(src);
      emitChange(dst, 'move');
      return cloneMeta(moved);
    }

    // Folder move: verify no locked descendants
    const prefix = src + '/';
    const all = await storage.getAll();
    const children = [];
    for (let i = 0; i < all.length; i++) {
      const child = all[i];
      if (!child || !child.path || !child.path.startsWith(prefix)) continue;
      assertNotLockedForWrite(child, 'moved (folder contains locked item)');
      children.push(child);
    }

    const movedDir = Object.assign({}, srcRec, {
      path: dst,
      parent: parentOf(dst),
      name: baseNameOf(dst),
      updatedAt: now
    });
    await storage.put(movedDir);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const newChildPath = dst + child.path.slice(src.length);
      const movedChild = Object.assign({}, child, {
        path: newChildPath,
        parent: parentOf(newChildPath),
        name: baseNameOf(newChildPath),
        updatedAt: now
      });
      await storage.put(movedChild);
      await storage.delete(child.path);
    }
    await storage.delete(src);
    emitChange(dst, 'move');
    return cloneMeta(movedDir);
  }

  async function setAdminLock(targetPath, locked, opts) {
    await ensureDefaults();
    const norm = normalizePath(targetPath);
    const storage = getStorage();
    const rec = await storage.get(norm);
    if (!rec) {
      throw makeErr('NOT_FOUND', 'Entry not found: ' + norm);
    }
    if (rec.defaultLocked) {
      throw makeErr('DEFAULT_LOCKED', '"' + norm + '" is a default always-locked item and cannot be modified.');
    }

    const actor = getActorContext(opts);
    if (!actor.isOrgAdmin) {
      throw makeErr('ADMIN_REQUIRED', 'Only organization administrators can lock or unlock files.');
    }

    const wantLock = Boolean(locked);
    if (rec.adminLock && rec.adminLock.orgId && rec.adminLock.orgId !== actor.orgId) {
      throw makeErr(
        'LOCKED_BY_ADMIN',
        '"' + norm + '" is locked by an administrator of "' + (rec.adminLock.orgName || rec.adminLock.orgId) + '".'
      );
    }

    const updated = Object.assign({}, rec, {
      adminLock: wantLock ? {
        orgId: actor.orgId,
        orgName: actor.orgName || actor.orgId,
        lockedBy: actor.username,
        lockedAt: Date.now()
      } : null,
      updatedAt: Date.now()
    });
    await storage.put(updated);
    emitChange(norm, wantLock ? 'lock' : 'unlock');
    return cloneMeta(updated);
  }

  return {
    DB_NAME: DB_NAME,
    FILES_ROOT: FILES_ROOT,
    MUSIC_ROOT: MUSIC_ROOT,
    AUDIO_EXT_RE: AUDIO_EXT_RE,
    configure: configure,
    resetConfig: resetConfig,
    normalizePath: normalizePath,
    isAudioFile: isAudioFile,
    isTextLike: isTextLike,
    guessMimeType: guessMimeType,
    ensureDefaults: ensureDefaults,
    getAdminStatus: getAdminStatus,
    listAll: listAll,
    listDirectory: listDirectory,
    getEntry: getEntry,
    readFile: readFile,
    listAudioFiles: listAudioFiles,
    createFolder: createFolder,
    putFile: putFile,
    deleteEntry: deleteEntry,
    moveEntry: moveEntry,
    setAdminLock: setAdminLock,
    subscribe: subscribe
  };
});
