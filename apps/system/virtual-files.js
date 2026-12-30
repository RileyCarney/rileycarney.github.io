/* ==========================================================================
   apps/system/virtual-files.js
   Shared virtual /data/ filesystem backed by IndexedDB (carnsi_virtual_files_v1).
   - Default system entries (/data, /data/music-player.app, /data/README.txt)
     are always-locked and cannot be deleted, overwritten, moved, or unlocked.
   - Signed-in users get an isolated profile folder (/data/<username>/) where
     files are encrypted at rest with their Vault v4 session crypto handle
     (ML-KEM-768 + AES-256-GCM chunked encryption). Plaintext never hits storage.
   - Users can only read/modify their own profile folder. Clicking or accessing
     another user's folder is denied unless the actor is an org administrator
     for that user's organization (admins can browse/lock member folders, while
     zero-knowledge encryption still prevents decrypting another user's files).
   - Guest users use /data/music/ (unencrypted, cannot access profile folders).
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
  const CRYPTO_STORE_LABEL = 'virtual_files';
  const CHANNEL_NAME = 'carnsi_virtual_files_v1';
  const EVENT_NAME = 'carnsi:virtual-files-changed';
  const DATA_ROOT = '/data';
  const FILES_ROOT = DATA_ROOT;
  const MUSIC_ROOT = '/data/music';
  const LOGS_ROOT = '/data/logs';
  const SYSTEM_SHARED_PATHS = new Set([
    DATA_ROOT,
    DATA_ROOT + '/music-player.app',
    DATA_ROOT + '/README.txt'
  ]);

  const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i;
  const TEXT_EXT_RE = /\.(txt|md|markdown|json|js|mjs|cjs|ts|tsx|jsx|css|html|htm|xml|svg|csv|tsv|yml|yaml|toml|ini|conf|sh|bat|ps1|py|rs|go|c|h|cpp|java|sql|log|app)$/i;

  const DEFAULT_APP_JSON = JSON.stringify({
    slug: 'music-player',
    title: 'Music Player',
    type: 'app',
    entry: '/apps/music-player/index.html',
    libraryPath: '/data/music'
  }, null, 2) + '\n';

  const DEFAULT_README = [
    'carn.si Virtual /data/ Directory',
    '================================',
    '',
    'This folder is shared across users on this browser/device and stores',
    'user-imported files (such as audio tracks for Music Player) and folders.',
    '',
    'Encryption & Isolation Rules:',
    '- When signed in, your files live inside /data/<username>/ and are',
    '  encrypted at rest using your Vault v4 account key.',
    '- Users can only read and modify their own profile folder.',
    '- Organization administrators can browse and lock/unlock member folders',
    '  within their organization, but cannot decrypt another user\'s files.',
    '',
    'Lock Rules:',
    '- Default system items (marked Always Locked) and all carn.si GitHub',
    '  repository files can never be deleted, overwritten, moved, or unlocked',
    '  by anyone, including org admins.',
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
    '.log': 'text/plain; charset=utf-8',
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
  const _profileOwnersCache = new Map(); // username_lc -> { ownerUsername, orgId }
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
    _profileOwnersCache.clear();
    resetDbConnection();
    if (_channel) {
      try { _channel.close(); } catch (_e) { /* ignore */ }
      _channel = null;
      _channelListenerBound = false;
    }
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
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
    try {
      _channel = new BroadcastChannel(CHANNEL_NAME);
      if (_channel && typeof _channel.unref === 'function') {
        _channel.unref();
      }
      if (!_channelListenerBound) {
        _channelListenerBound = true;
        _channel.addEventListener('message', function (ev) {
          const detail = (ev && ev.data) || { path: DATA_ROOT, action: 'sync' };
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
    const detail = { path: path || DATA_ROOT, action: action || 'update', ts: Date.now() };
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

  function normUser(u) {
    return String(u || '').trim().toLowerCase();
  }

  function baseNameOf(absPath) {
    if (!absPath || absPath === '/') return '';
    const idx = absPath.lastIndexOf('/');
    return absPath.slice(idx + 1);
  }

  function parentOf(absPath) {
    if (!absPath || absPath === DATA_ROOT) return '/';
    const idx = absPath.lastIndexOf('/');
    if (idx <= 0) return '/';
    return absPath.slice(0, idx);
  }

  function firstDataSegment(absPath) {
    if (!absPath || absPath === DATA_ROOT) return '';
    if (!absPath.startsWith(DATA_ROOT + '/')) return '';
    const rest = absPath.slice(DATA_ROOT.length + 1);
    const slash = rest.indexOf('/');
    return slash >= 0 ? rest.slice(0, slash) : rest;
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
      if (cleanAbs === DATA_ROOT) return DATA_ROOT;
      if (!cleanAbs.startsWith(DATA_ROOT + '/')) {
        throw makeErr('INVALID_PARAMS', 'Path must reside under /data/.');
      }
      rel = cleanAbs.slice(DATA_ROOT.length + 1);
    } else {
      rel = trimmed.replace(/\/+$/, '');
      if (rel === 'data') return DATA_ROOT;
      if (rel.startsWith('data/')) rel = rel.slice('data/'.length);
    }

    if (!rel) return DATA_ROOT;
    const segments = rel.split('/');
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg === '.' || seg === '..') {
        throw makeErr('INVALID_PARAMS', 'Invalid path segment "' + seg + '".');
      }
    }
    return DATA_ROOT + '/' + segments.join('/');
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
      encrypted: Boolean(entry.encrypted),
      isProfileRoot: Boolean(entry.isProfileRoot),
      ownerUsername: entry.ownerUsername || null,
      ownerUserId: entry.ownerUserId || null,
      orgId: entry.orgId || null,
      createdAt: entry.createdAt || 0,
      updatedAt: entry.updatedAt || 0,
      createdBy: entry.createdBy || null
    };
  }

  /* --------------------------------------------------------------------------
     IAM / Session / Crypto Handle Resolution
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
    const username_lc = username ? normUser(username) : null;
    const userId = user && user.userId ? String(user.userId) : null;
    let ctx = null;
    if (username && iam && typeof iam.getEffectiveContext === 'function') {
      try { ctx = iam.getEffectiveContext(username); } catch (_e) { ctx = null; }
    }
    // IMPORTANT: RCIAM.getEffectiveContext returns allTruePerms() when ctx.org is null.
    // Only treat a user as an org admin when they belong to an actual org with manageOrg.
    const orgId = ctx && ctx.org && ctx.org.id ? String(ctx.org.id) : null;
    const orgName = ctx && ctx.org && ctx.org.name ? String(ctx.org.name) : null;
    const orgMembers = (ctx && ctx.org && ctx.org.members && typeof ctx.org.members === 'object')
      ? Object.keys(ctx.org.members).map(normUser).filter(Boolean)
      : [];
    const isOrgAdmin = Boolean(
      username &&
      orgId &&
      ctx &&
      ctx.permissions &&
      ctx.permissions.manageOrg
    );
    return {
      username: username,
      username_lc: username_lc,
      userId: userId,
      orgId: orgId,
      orgName: orgName,
      orgMembers: orgMembers,
      isOrgAdmin: isOrgAdmin
    };
  }

  function getCryptoHandle(opts) {
    if (opts && opts.cryptoHandle) return opts.cryptoHandle;
    if (_overrides && _overrides.cryptoHandle) return _overrides.cryptoHandle;
    const session = findGlobalProp('session', opts);
    if (session && typeof session.getCryptoHandle === 'function') {
      try { return session.getCryptoHandle(); } catch (_e) { return null; }
    }
    return null;
  }

  function getAdminStatus(opts) {
    return getActorContext(opts);
  }

  function getUserDataRoot(opts) {
    const actor = getActorContext(opts);
    return actor.username_lc ? (DATA_ROOT + '/' + actor.username_lc) : DATA_ROOT;
  }

  function getUserMusicRoot(opts) {
    const actor = getActorContext(opts);
    return actor.username_lc ? (DATA_ROOT + '/' + actor.username_lc + '/music') : MUSIC_ROOT;
  }

  function getUserLogsRoot(opts) {
    const actor = getActorContext(opts);
    return actor.username_lc ? (DATA_ROOT + '/' + actor.username_lc + '/logs') : LOGS_ROOT;
  }

  /* --------------------------------------------------------------------------
     Profile Ownership & Access Control
     -------------------------------------------------------------------------- */

  function refreshProfileOwnersCache(records) {
    if (!Array.isArray(records)) return;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      if (!r || !r.path) continue;
      if (r.parent === DATA_ROOT && r.type === 'dir' && (r.isProfileRoot || r.ownerUsername)) {
        const owner = normUser(r.ownerUsername || r.name);
        if (owner) {
          _profileOwnersCache.set(owner, { ownerUsername: owner, orgId: r.orgId || null });
        }
      }
    }
  }

  function getProfileOwnerInfo(normPath, records, actor) {
    if (SYSTEM_SHARED_PATHS.has(normPath)) return null;
    const seg = firstDataSegment(normPath);
    if (!seg) return null;
    const segLc = normUser(seg);
    const rootPath = DATA_ROOT + '/' + seg;

    if (Array.isArray(records)) {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (r && r.path === rootPath && r.type === 'dir' && (r.isProfileRoot || r.ownerUsername)) {
          return { ownerUsername: normUser(r.ownerUsername || r.name), orgId: r.orgId || null };
        }
      }
    }
    if (_profileOwnersCache.has(segLc)) {
      return _profileOwnersCache.get(segLc);
    }
    if (actor && actor.username_lc && segLc === actor.username_lc) {
      return { ownerUsername: actor.username_lc, orgId: actor.orgId || null };
    }
    if (actor && actor.orgId && actor.orgMembers && actor.orgMembers.indexOf(segLc) !== -1) {
      return { ownerUsername: segLc, orgId: actor.orgId };
    }
    return null;
  }

  const AI_AUDIT_ROOT = '/data/system/ai-audit';
  const SYSTEM_DIR_ROOT = '/data/system';

  function parseAiAuditPath(normPath) {
    if (normPath === AI_AUDIT_ROOT) return { isAudit: true, orgId: null };
    if (normPath.startsWith(AI_AUDIT_ROOT + '/')) {
      const rest = normPath.slice(AI_AUDIT_ROOT.length + 1);
      const orgId = rest.split('/')[0] || null;
      return { isAudit: true, orgId: orgId };
    }
    return { isAudit: false, orgId: null };
  }

  function isAuditAdminForOrg(actor, orgId) {
    if (!actor || !actor.isOrgAdmin || !actor.orgId) return false;
    if (!orgId) return true;
    return actor.orgId === orgId;
  }

  function evaluateAccess(normPath, actor, records, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const auditInfo = parseAiAuditPath(normPath);
    if (auditInfo.isAudit) {
      if (o.internalAuditSystem === true || o.internalAuditAppend === true) {
        return { allowed: true, reason: '', ownerUsername: null, isOrgAdmin: Boolean(actor && actor.isOrgAdmin), isAudit: true, orgId: auditInfo.orgId };
      }
      if (isAuditAdminForOrg(actor, auditInfo.orgId)) {
        return { allowed: true, reason: '', ownerUsername: null, isOrgAdmin: true, isAudit: true, orgId: auditInfo.orgId };
      }
      return {
        allowed: false,
        reason: 'Access denied: central AI audit logs are restricted to organization administrators.',
        ownerUsername: null,
        isOrgAdmin: Boolean(actor && actor.isOrgAdmin),
        isAudit: true,
        orgId: auditInfo.orgId
      };
    }
    if (SYSTEM_SHARED_PATHS.has(normPath)) {
      return { allowed: true, reason: '', ownerUsername: null, isOrgAdmin: actor.isOrgAdmin };
    }
    const ownerInfo = getProfileOwnerInfo(normPath, records, actor);
    if (!ownerInfo) {
      return { allowed: true, reason: '', ownerUsername: null, isOrgAdmin: actor.isOrgAdmin };
    }
    if (actor.username_lc && actor.username_lc === ownerInfo.ownerUsername) {
      return { allowed: true, reason: '', ownerUsername: ownerInfo.ownerUsername, isOrgAdmin: actor.isOrgAdmin };
    }
    const inSameOrg = Boolean(
      actor.orgId &&
      (
        (ownerInfo.orgId && ownerInfo.orgId === actor.orgId) ||
        (actor.orgMembers && actor.orgMembers.indexOf(ownerInfo.ownerUsername) !== -1)
      )
    );
    if (actor.isOrgAdmin && inSameOrg) {
      return { allowed: true, reason: '', ownerUsername: ownerInfo.ownerUsername, isOrgAdmin: true };
    }
    return {
      allowed: false,
      reason: 'Access denied: you do not have permission to access "' + ownerInfo.ownerUsername + '"\'s folder.',
      ownerUsername: ownerInfo.ownerUsername,
      isOrgAdmin: actor.isOrgAdmin
    };
  }

  function canAccessPath(targetPath, opts) {
    let norm;
    try {
      norm = normalizePath(targetPath);
    } catch (err) {
      return { allowed: false, reason: err && err.message ? err.message : 'Invalid path.', ownerUsername: null, isOrgAdmin: false };
    }
    const actor = getActorContext(opts);
    return evaluateAccess(norm, actor, null);
  }

  function assertCanReadPath(normPath, actor, records, opts) {
    const res = evaluateAccess(normPath, actor, records, opts);
    if (!res.allowed) {
      throw makeErr('ACCESS_DENIED', res.reason);
    }
  }

  function assertCanWritePath(normPath, actor, records, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const auditInfo = parseAiAuditPath(normPath);
    if (auditInfo.isAudit) {
      if (o.internalAuditSystem === true || o.internalAuditAppend === true) {
        return;
      }
      if (o.internalAuditAdminClear === true && isAuditAdminForOrg(actor, auditInfo.orgId)) {
        return;
      }
      throw makeErr('ACCESS_DENIED', 'Central AI audit logs cannot be modified directly.');
    }
    if (SYSTEM_SHARED_PATHS.has(normPath)) {
      throw makeErr('DEFAULT_LOCKED', '"' + normPath + '" is a default always-locked item and cannot be modified.');
    }
    const ownerInfo = getProfileOwnerInfo(normPath, records, actor);
    if (actor.username_lc) {
      const ownRoot = DATA_ROOT + '/' + actor.username_lc;
      if (normPath !== ownRoot && !normPath.startsWith(ownRoot + '/')) {
        if (ownerInfo && ownerInfo.ownerUsername !== actor.username_lc) {
          throw makeErr(
            'ACCESS_DENIED',
            'Access denied: you can only modify files inside your own folder (' + ownRoot + '/).'
          );
        }
        throw makeErr(
          'ACCESS_DENIED',
          'Access denied: signed-in users can only create or modify files inside their own folder (' + ownRoot + '/).'
        );
      }
      return;
    }
    // Guest user cannot modify any signed-in user's profile folder
    if (ownerInfo) {
      throw makeErr(
        'ACCESS_DENIED',
        'Access denied: sign in as "' + ownerInfo.ownerUsername + '" to modify this folder.'
      );
    }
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

  function buildBaseDefaultEntries() {
    const now = Date.now();
    const appBytes = utf8Encode(DEFAULT_APP_JSON);
    const readmeBytes = utf8Encode(DEFAULT_README);
    return [
      {
        path: DATA_ROOT,
        parent: '/',
        name: 'data',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      },
      {
        path: DATA_ROOT + '/music-player.app',
        parent: DATA_ROOT,
        name: 'music-player.app',
        type: 'file',
        mimeType: 'application/x-carnsi-app+json',
        size: appBytes.byteLength,
        bytes: appBytes,
        text: DEFAULT_APP_JSON,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      },
      {
        path: DATA_ROOT + '/README.txt',
        parent: DATA_ROOT,
        name: 'README.txt',
        type: 'file',
        mimeType: 'text/plain; charset=utf-8',
        size: readmeBytes.byteLength,
        bytes: readmeBytes,
        text: DEFAULT_README,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      }
    ];
  }

  function makeProfileDirEntry(usernameLc, orgId, ownerUserId, now) {
    return {
      path: DATA_ROOT + '/' + usernameLc,
      parent: DATA_ROOT,
      name: usernameLc,
      type: 'dir',
      mimeType: 'inode/directory',
      size: 0,
      bytes: null,
      text: null,
      defaultLocked: true,
      adminLock: null,
      encrypted: false,
      isProfileRoot: true,
      ownerUsername: usernameLc,
      ownerUserId: ownerUserId || null,
      orgId: orgId || null,
      createdAt: now,
      updatedAt: now,
      createdBy: 'system'
    };
  }

  async function ensureDefaults(opts) {
    const storage = getStorage();
    const actor = getActorContext(opts);
    const now = Date.now();
    const defaults = buildBaseDefaultEntries();

    // Guest default /data/music and /data/logs
    if (!actor.username_lc) {
      defaults.push({
        path: MUSIC_ROOT,
        parent: DATA_ROOT,
        name: 'music',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      });
      defaults.push({
        path: LOGS_ROOT,
        parent: DATA_ROOT,
        name: 'logs',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      });
    } else {
      // Signed-in user's profile root, music folder, and logs folder
      defaults.push(makeProfileDirEntry(actor.username_lc, actor.orgId, actor.userId, now));
      defaults.push({
        path: DATA_ROOT + '/' + actor.username_lc + '/music',
        parent: DATA_ROOT + '/' + actor.username_lc,
        name: 'music',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: actor.username_lc,
        ownerUserId: actor.userId,
        orgId: actor.orgId,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      });
      defaults.push({
        path: DATA_ROOT + '/' + actor.username_lc + '/logs',
        parent: DATA_ROOT + '/' + actor.username_lc,
        name: 'logs',
        type: 'dir',
        mimeType: 'inode/directory',
        size: 0,
        bytes: null,
        text: null,
        defaultLocked: true,
        adminLock: null,
        encrypted: false,
        isProfileRoot: false,
        ownerUsername: actor.username_lc,
        ownerUserId: actor.userId,
        orgId: actor.orgId,
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      });

      // Seed sibling org member profile roots so org accounts appear under /data/
      if (actor.orgId && Array.isArray(actor.orgMembers)) {
        for (let i = 0; i < actor.orgMembers.length; i++) {
          const memberLc = actor.orgMembers[i];
          if (!memberLc || memberLc === actor.username_lc) continue;
          defaults.push(makeProfileDirEntry(memberLc, actor.orgId, null, now));
        }
      }
    }

    for (let i = 0; i < defaults.length; i++) {
      const def = defaults[i];
      const existing = await storage.get(def.path);
      if (!existing || !existing.defaultLocked) {
        await storage.put(def);
      } else if (def.isProfileRoot && (!existing.isProfileRoot || (!existing.orgId && def.orgId) || (!existing.ownerUserId && def.ownerUserId))) {
        await storage.put(Object.assign({}, existing, {
          isProfileRoot: true,
          ownerUsername: existing.ownerUsername || def.ownerUsername,
          ownerUserId: existing.ownerUserId || def.ownerUserId,
          orgId: existing.orgId || def.orgId
        }));
      }
    }

    const all = await storage.getAll();
    refreshProfileOwnersCache(all);
    return { storage: storage, actor: actor, all: all };
  }

  async function ensureAncestorDirs(absPath, storage, actor) {
    const parts = absPath.split('/').filter(Boolean);
    let cur = DATA_ROOT;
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
          encrypted: false,
          isProfileRoot: false,
          ownerUsername: actor.username_lc || null,
          ownerUserId: actor.userId || null,
          orgId: actor.orgId || null,
          createdAt: now,
          updatedAt: now,
          createdBy: actor.username
        });
      } else if (existing.type !== 'dir') {
        throw makeErr('INVALID_PARAMS', 'Parent path "' + cur + '" is a file, not a folder.');
      }
    }
  }

  /* --------------------------------------------------------------------------
     Public Read API
     -------------------------------------------------------------------------- */

  async function listAll(opts) {
    const ctx = await ensureDefaults(opts);
    return ctx.all
      .filter(function (e) {
        if (!e || typeof e.path !== 'string') return false;
        if (e.path !== DATA_ROOT && !e.path.startsWith(DATA_ROOT + '/')) return false;
        // Always show direct children of /data (including profile folders) so users can see them.
        // Hide contents of other users' profile folders unless allowed.
        if (e.path === DATA_ROOT || e.parent === DATA_ROOT) return true;
        return evaluateAccess(e.path, ctx.actor, ctx.all).allowed;
      })
      .map(cloneMeta)
      .sort(function (a, b) {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });
      });
  }

  async function listDirectory(dirPath, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(dirPath || DATA_ROOT);
    assertCanReadPath(norm, ctx.actor, ctx.all, opts);
    const isInternal = Boolean(opts && (opts.internalAuditSystem === true || opts.internalAuditAppend === true));
    return ctx.all
      .filter(function (e) {
        if (!e || e.parent !== norm) return false;
        if (!isInternal) {
          if (e.path === SYSTEM_DIR_ROOT && !ctx.actor.isOrgAdmin) return false;
          const ai = parseAiAuditPath(e.path);
          if (ai.isAudit && !isAuditAdminForOrg(ctx.actor, ai.orgId)) return false;
        }
        return true;
      })
      .map(cloneMeta)
      .sort(function (a, b) {
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
  }

  async function getEntry(path, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(path);
    if (norm !== DATA_ROOT && parentOf(norm) !== DATA_ROOT) {
      assertCanReadPath(norm, ctx.actor, ctx.all);
    }
    const rec = await ctx.storage.get(norm);
    return rec ? cloneMeta(rec) : null;
  }

  async function readFile(path, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(path);
    assertCanReadPath(norm, ctx.actor, ctx.all, opts);
    const rec = await ctx.storage.get(norm);
    if (!rec) throw makeErr('NOT_FOUND', 'File not found: ' + norm);
    if (rec.type !== 'file') throw makeErr('INVALID_PARAMS', 'Path is a folder, not a file: ' + norm);

    let bytes;
    if (rec.encrypted && rec.envelope) {
      if (!ctx.actor.username_lc || ctx.actor.username_lc !== normUser(rec.ownerUsername)) {
        throw makeErr(
          'ENCRYPTED_FOR_OTHER_USER',
          'File "' + norm + '" is encrypted for "' + rec.ownerUsername + '" and can only be decrypted by that account.'
        );
      }
      const cryptoHandle = getCryptoHandle(opts);
      if (!cryptoHandle || typeof cryptoHandle.decryptChunked !== 'function') {
        throw makeErr('CRYPTO_UNAVAILABLE', 'Session encryption key is unavailable. Please sign in again.');
      }
      bytes = await cryptoHandle.decryptChunked(CRYPTO_STORE_LABEL, norm, rec.envelope);
    } else if (rec.bytes instanceof Uint8Array) {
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

    const text = (!rec.encrypted && typeof rec.text === 'string')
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
      encrypted: Boolean(rec.encrypted),
      ownerUsername: rec.ownerUsername || null,
      orgId: rec.orgId || null,
      createdAt: rec.createdAt || 0,
      updatedAt: rec.updatedAt || 0,
      createdBy: rec.createdBy || null
    };
  }

  async function listAudioFiles(rootPath, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(rootPath || DATA_ROOT);
    const prefix = norm === DATA_ROOT ? DATA_ROOT + '/' : norm + '/';
    return ctx.all
      .filter(function (e) {
        if (!e || e.type !== 'file') return false;
        if (!e.path.startsWith(prefix)) return false;
        if (!evaluateAccess(e.path, ctx.actor, ctx.all).allowed) return false;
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
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(folderPath);
    assertCanWritePath(norm, ctx.actor, ctx.all);
    const existing = await ctx.storage.get(norm);
    if (existing) {
      if (existing.type === 'dir') return cloneMeta(existing);
      throw makeErr('INVALID_PARAMS', 'A file already exists at "' + norm + '".');
    }
    await ensureAncestorDirs(norm, ctx.storage, ctx.actor);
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
      encrypted: false,
      isProfileRoot: false,
      ownerUsername: ctx.actor.username_lc || null,
      ownerUserId: ctx.actor.userId || null,
      orgId: ctx.actor.orgId || null,
      createdAt: now,
      updatedAt: now,
      createdBy: ctx.actor.username
    };
    await ctx.storage.put(record);
    emitChange(norm, 'mkdir');
    return cloneMeta(record);
  }

  async function putFile(filePath, data, mimeType, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(filePath);
    if (norm === DATA_ROOT) {
      throw makeErr('DEFAULT_LOCKED', 'Cannot overwrite /data.');
    }
    const existing = await ctx.storage.get(norm);
    if (existing) {
      if (existing.type === 'dir') {
        throw makeErr('INVALID_PARAMS', 'A folder already exists at "' + norm + '".');
      }
      assertNotLockedForWrite(existing, 'overwritten');
    }
    assertCanWritePath(norm, ctx.actor, ctx.all, opts);
    await ensureAncestorDirs(norm, ctx.storage, ctx.actor);

    const name = baseNameOf(norm);
    const resolvedMime = guessMimeType(name, mimeType);
    const bytes = toUint8Array(data);
    const now = Date.now();
    const isAuditSystem = Boolean(parseAiAuditPath(norm).isAudit && opts && (opts.internalAuditSystem === true || opts.internalAuditAppend === true));

    let record;
    if (isAuditSystem) {
      const textVal = (typeof data === 'string') ? data : (isTextLike(name, resolvedMime) && bytes.byteLength <= 4 * 1024 * 1024 ? utf8Decode(bytes) : null);
      record = {
        path: norm,
        parent: parentOf(norm),
        name: name,
        type: 'file',
        mimeType: resolvedMime,
        size: bytes.byteLength,
        bytes: bytes,
        text: textVal,
        encrypted: false,
        defaultLocked: false,
        adminLock: null,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: parseAiAuditPath(norm).orgId,
        createdAt: existing ? (existing.createdAt || now) : now,
        updatedAt: now,
        createdBy: ctx.actor.username || 'system'
      };
    } else if (ctx.actor.username_lc) {
      const cryptoHandle = getCryptoHandle(opts);
      if (!cryptoHandle || typeof cryptoHandle.encryptChunked !== 'function') {
        throw makeErr('CRYPTO_UNAVAILABLE', 'Session encryption key is unavailable. Please sign in to save encrypted files.');
      }
      const envelope = await cryptoHandle.encryptChunked(CRYPTO_STORE_LABEL, norm, bytes);
      record = {
        path: norm,
        parent: parentOf(norm),
        name: name,
        type: 'file',
        mimeType: resolvedMime,
        size: bytes.byteLength,
        bytes: null,
        text: null,
        encrypted: true,
        envelope: envelope,
        defaultLocked: false,
        adminLock: null,
        isProfileRoot: false,
        ownerUsername: ctx.actor.username_lc,
        ownerUserId: ctx.actor.userId || null,
        orgId: ctx.actor.orgId || null,
        createdAt: existing ? (existing.createdAt || now) : now,
        updatedAt: now,
        createdBy: ctx.actor.username
      };
    } else {
      const textVal = (typeof data === 'string')
        ? data
        : (isTextLike(name, resolvedMime) && bytes.byteLength <= 1024 * 1024 ? utf8Decode(bytes) : null);
      record = {
        path: norm,
        parent: parentOf(norm),
        name: name,
        type: 'file',
        mimeType: resolvedMime,
        size: bytes.byteLength,
        bytes: bytes,
        text: textVal,
        encrypted: false,
        defaultLocked: false,
        adminLock: null,
        isProfileRoot: false,
        ownerUsername: null,
        ownerUserId: null,
        orgId: null,
        createdAt: existing ? (existing.createdAt || now) : now,
        updatedAt: now,
        createdBy: null
      };
    }

    await ctx.storage.put(record);
    emitChange(norm, 'put');
    return cloneMeta(record);
  }

  async function deleteEntry(targetPath, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(targetPath);
    const existing = await ctx.storage.get(norm);
    if (!existing) {
      throw makeErr('NOT_FOUND', 'Entry not found: ' + norm);
    }
    assertNotLockedForWrite(existing, 'deleted');
    assertCanWritePath(norm, ctx.actor, ctx.all, opts);

    const toDelete = [existing.path];
    if (existing.type === 'dir') {
      const prefix = norm + '/';
      for (let i = 0; i < ctx.all.length; i++) {
        const child = ctx.all[i];
        if (!child || !child.path || !child.path.startsWith(prefix)) continue;
        assertNotLockedForWrite(child, 'deleted (folder contains locked item)');
        toDelete.push(child.path);
      }
    }

    for (let i = 0; i < toDelete.length; i++) {
      await ctx.storage.delete(toDelete[i]);
    }
    emitChange(norm, 'delete');
    return { deleted: toDelete.length, paths: toDelete };
  }

  async function reencryptIfNeeded(record, oldPath, newPath, cryptoHandle) {
    if (!record.encrypted || !record.envelope) {
      return Object.assign({}, record, {
        path: newPath,
        parent: parentOf(newPath),
        name: baseNameOf(newPath)
      });
    }
    if (!cryptoHandle || typeof cryptoHandle.decryptChunked !== 'function' || typeof cryptoHandle.encryptChunked !== 'function') {
      throw makeErr('CRYPTO_UNAVAILABLE', 'Session encryption key is unavailable to re-encrypt moved file.');
    }
    const plain = await cryptoHandle.decryptChunked(CRYPTO_STORE_LABEL, oldPath, record.envelope);
    const nextEnv = await cryptoHandle.encryptChunked(CRYPTO_STORE_LABEL, newPath, plain);
    return Object.assign({}, record, {
      path: newPath,
      parent: parentOf(newPath),
      name: baseNameOf(newPath),
      bytes: null,
      text: null,
      envelope: nextEnv
    });
  }

  async function moveEntry(fromPath, toPath, opts) {
    const ctx = await ensureDefaults(opts);
    const src = normalizePath(fromPath);
    const dst = normalizePath(toPath);
    if (src === dst) return getEntry(src, opts);
    if (dst.startsWith(src + '/')) {
      throw makeErr('INVALID_PARAMS', 'Cannot move a folder into itself.');
    }

    const srcRec = await ctx.storage.get(src);
    if (!srcRec) throw makeErr('NOT_FOUND', 'Source not found: ' + src);
    assertNotLockedForWrite(srcRec, 'moved');
    assertCanWritePath(src, ctx.actor, ctx.all);
    assertCanWritePath(dst, ctx.actor, ctx.all);

    const dstRec = await ctx.storage.get(dst);
    if (dstRec) {
      if (dstRec.type === 'dir' || srcRec.type === 'dir') {
        throw makeErr('INVALID_PARAMS', 'Destination already exists: ' + dst);
      }
      assertNotLockedForWrite(dstRec, 'overwritten');
    }

    const cryptoHandle = getCryptoHandle(opts);
    await ensureAncestorDirs(dst, ctx.storage, ctx.actor);

    const now = Date.now();
    if (srcRec.type === 'file') {
      const moved = await reencryptIfNeeded(srcRec, src, dst, cryptoHandle);
      moved.updatedAt = now;
      await ctx.storage.put(moved);
      await ctx.storage.delete(src);
      emitChange(dst, 'move');
      return cloneMeta(moved);
    }

    const prefix = src + '/';
    const children = [];
    for (let i = 0; i < ctx.all.length; i++) {
      const child = ctx.all[i];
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
    await ctx.storage.put(movedDir);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      const newChildPath = dst + child.path.slice(src.length);
      const movedChild = await reencryptIfNeeded(child, child.path, newChildPath, cryptoHandle);
      movedChild.updatedAt = now;
      await ctx.storage.put(movedChild);
      await ctx.storage.delete(child.path);
    }
    await ctx.storage.delete(src);
    emitChange(dst, 'move');
    return cloneMeta(movedDir);
  }

  async function setAdminLock(targetPath, locked, opts) {
    const ctx = await ensureDefaults(opts);
    const norm = normalizePath(targetPath);
    const rec = await ctx.storage.get(norm);
    if (!rec) {
      throw makeErr('NOT_FOUND', 'Entry not found: ' + norm);
    }
    if (rec.defaultLocked) {
      throw makeErr('DEFAULT_LOCKED', '"' + norm + '" is a default always-locked item and cannot be modified.');
    }

    if (!ctx.actor.isOrgAdmin) {
      throw makeErr('ADMIN_REQUIRED', 'Only organization administrators can lock or unlock files.');
    }

    // Ensure admin can only lock/unlock entries inside their own org
    const access = evaluateAccess(norm, ctx.actor, ctx.all);
    if (!access.allowed) {
      throw makeErr('ACCESS_DENIED', access.reason);
    }

    const wantLock = Boolean(locked);
    if (rec.adminLock && rec.adminLock.orgId && rec.adminLock.orgId !== ctx.actor.orgId) {
      throw makeErr(
        'LOCKED_BY_ADMIN',
        '"' + norm + '" is locked by an administrator of "' + (rec.adminLock.orgName || rec.adminLock.orgId) + '".'
      );
    }

    const updated = Object.assign({}, rec, {
      adminLock: wantLock ? {
        orgId: ctx.actor.orgId,
        orgName: ctx.actor.orgName || ctx.actor.orgId,
        lockedBy: ctx.actor.username,
        lockedAt: Date.now()
      } : null,
      updatedAt: Date.now()
    });
    await ctx.storage.put(updated);
    emitChange(norm, wantLock ? 'lock' : 'unlock');
    return cloneMeta(updated);
  }

  return {
    DB_NAME: DB_NAME,
    DATA_ROOT: DATA_ROOT,
    FILES_ROOT: FILES_ROOT,
    MUSIC_ROOT: MUSIC_ROOT,
    LOGS_ROOT: LOGS_ROOT,
    AUDIO_EXT_RE: AUDIO_EXT_RE,
    configure: configure,
    resetConfig: resetConfig,
    normalizePath: normalizePath,
    isAudioFile: isAudioFile,
    isTextLike: isTextLike,
    guessMimeType: guessMimeType,
    ensureDefaults: ensureDefaults,
    getAdminStatus: getAdminStatus,
    getUserDataRoot: getUserDataRoot,
    getUserMusicRoot: getUserMusicRoot,
    getUserLogsRoot: getUserLogsRoot,
    canAccessPath: canAccessPath,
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
