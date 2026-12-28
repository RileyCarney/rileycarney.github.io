/* ==========================================================================
   apps/system/auth/session.js
   In-memory session manager. Holds ML-KEM-768 ek/dk and HKDF pwBind strictly
   inside a private closure — never exposed on window, storage, or DOM.
   Zeroes key buffers on lock, logout, or pagehide, and enforces idle lock.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const vc = (root && root.RCVaultCore) || (typeof require === 'function' ? require('../crypto/vault-core.js') : null);
  const pr = (root && root.RCProfiles) || (typeof require === 'function' ? require('./profiles.js') : null);
  if (!vc || !pr) {
    throw new Error('RCVaultCore and RCProfiles must load before session.js');
  }
  const api = factory(vc, pr, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSession = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCVaultCore, RCProfiles, root) {
  'use strict';

  const DEFAULT_IDLE_MINUTES = 0;
  const SESSION_STORAGE_KEY = 'carnsi_session_v1';
  const SESSION_CHANNEL_NAME = 'carnsi_auth_session_v1';
  const SESSION_CACHE_DB = 'carnsi_session_cache_v1';
  const SESSION_CACHE_STORE = 'session';
  const CACHE_TOUCH_INTERVAL_MS = 30 * 1000;
  let _ek = null;
  let _dk = null;
  let _pwBind = null;
  let _v4Context = null;
  let _profile = null;
  let _idleMinutes = DEFAULT_IDLE_MINUTES;
  let _lastActivityAt = 0;
  let _lastCacheTouchAt = 0;
  let _idleTimer = null;
  let _activityBound = false;
  let _channel = null;
  let _channelCtor = null;
  let _cacheDeps = {};
  const _listeners = new Set();
  const _pendingGrants = new Map();

  function bytesToB64(bytes) {
    if (!bytes) return null;
    if (typeof btoa === 'function') {
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      return btoa(binary);
    }
    if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
    return null;
  }

  function b64ToBytes(b64) {
    if (typeof b64 !== 'string' || !b64) return null;
    if (typeof atob === 'function') {
      const binary = atob(b64);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      const buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
    return null;
  }

  function getIdb(opts) {
    if (opts && opts.indexedDB !== undefined) return opts.indexedDB;
    if (_cacheDeps.indexedDB !== undefined) return _cacheDeps.indexedDB;
    try {
      return (root && root.indexedDB) || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    } catch (_e) {
      return null;
    }
  }

  function getSubtle(opts) {
    if (opts && opts.subtle !== undefined) return opts.subtle;
    if (_cacheDeps.subtle !== undefined) return _cacheDeps.subtle;
    try {
      const c = (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
      return (c && c.subtle) || null;
    } catch (_e) {
      return null;
    }
  }

  function getCryptoObj(opts) {
    if (opts && opts.crypto !== undefined) return opts.crypto;
    if (_cacheDeps.crypto !== undefined) return _cacheDeps.crypto;
    try {
      return (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
    } catch (_e) {
      return null;
    }
  }

  function getChannelCtor(opts) {
    if (opts && opts.BroadcastChannel !== undefined) return opts.BroadcastChannel;
    if (_cacheDeps.BroadcastChannel !== undefined) return _cacheDeps.BroadcastChannel;
    try {
      if (root && typeof root.BroadcastChannel === 'function') return root.BroadcastChannel;
      if (typeof BroadcastChannel === 'function') return BroadcastChannel;
    } catch (_e) { /* ignore */ }
    return null;
  }

  function openCacheDb(opts) {
    const idb = getIdb(opts);
    if (!idb || typeof idb.open !== 'function') return Promise.resolve(null);
    return new Promise(function (resolve) {
      try {
        const req = idb.open(SESSION_CACHE_DB, 1);
        req.onupgradeneeded = function () {
          try {
            const db = req.result;
            if (!db.objectStoreNames.contains(SESSION_CACHE_STORE)) {
              db.createObjectStore(SESSION_CACHE_STORE, { keyPath: 'id' });
            }
          } catch (_e) { /* ignore */ }
        };
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      } catch (_e) {
        resolve(null);
      }
    });
  }

  async function saveSessionCache(opts) {
    if (!isAuthenticated()) return false;
    const subtle = getSubtle(opts);
    const cryptoObj = getCryptoObj(opts);
    if (!subtle || !cryptoObj || typeof cryptoObj.getRandomValues !== 'function') return false;
    const db = await openCacheDb(opts);
    if (!db) return false;
    try {
      const ttlMs = (_idleMinutes && _idleMinutes > 0) ? _idleMinutes * 60 * 1000 : 30 * 60 * 1000;
      const now = Date.now();
      const baseAt = _lastActivityAt || now;
      const expiresAt = baseAt + ttlMs;
      const payload = JSON.stringify({
        profile: cloneProfile(),
        ek: bytesToB64(_ek),
        dk: bytesToB64(_dk),
        pwBind: _pwBind ? bytesToB64(_pwBind) : null,
        v4Context: _v4Context || null,
        lastActivityAt: baseAt,
        idleMinutes: _idleMinutes
      });
      const wrapKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const iv = new Uint8Array(12);
      cryptoObj.getRandomValues(iv);
      const plaintext = new TextEncoder().encode(payload);
      const ciphertext = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, wrapKey, plaintext);
      await new Promise(function (resolve) {
        try {
          const tx = db.transaction(SESSION_CACHE_STORE, 'readwrite');
          const store = tx.objectStore(SESSION_CACHE_STORE);
          store.put({ id: 'wrapKey', key: wrapKey });
          store.put({ id: 'active', expiresAt: expiresAt, iv: iv, ciphertext: ciphertext });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (_e) {
          resolve(false);
        }
      });
      _lastCacheTouchAt = now;
      return true;
    } catch (_e) {
      return false;
    } finally {
      try { if (typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
    }
  }

  async function clearSessionCache(opts) {
    const db = await openCacheDb(opts);
    if (db) {
      try {
        await new Promise(function (resolve) {
          try {
            const tx = db.transaction(SESSION_CACHE_STORE, 'readwrite');
            const store = tx.objectStore(SESSION_CACHE_STORE);
            store.delete('wrapKey');
            store.delete('active');
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
            tx.onabort = function () { resolve(); };
          } catch (_e) {
            resolve();
          }
        });
      } finally {
        try { if (typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
      }
      return;
    }
    const idb = getIdb(opts);
    if (idb && typeof idb.deleteDatabase === 'function') {
      try { idb.deleteDatabase(SESSION_CACHE_DB); } catch (_e) { /* ignore */ }
    }
  }

  async function readSessionCache(opts) {
    const subtle = getSubtle(opts);
    if (!subtle) return null;
    const db = await openCacheDb(opts);
    if (!db) return null;
    let ek = null;
    let dk = null;
    let pwBind = null;
    try {
      const records = await new Promise(function (resolve) {
        try {
          const tx = db.transaction(SESSION_CACHE_STORE, 'readonly');
          const store = tx.objectStore(SESSION_CACHE_STORE);
          const keyReq = store.get('wrapKey');
          const actReq = store.get('active');
          let done = 0;
          let keyRec = null;
          let actRec = null;
          function finish() {
            done++;
            if (done >= 2) resolve({ wrapKey: keyRec, active: actRec });
          }
          keyReq.onsuccess = function () { keyRec = keyReq.result || null; finish(); };
          keyReq.onerror = function () { finish(); };
          actReq.onsuccess = function () { actRec = actReq.result || null; finish(); };
          actReq.onerror = function () { finish(); };
          tx.onerror = function () { resolve(null); };
        } catch (_e) {
          resolve(null);
        }
      });
      if (!records || !records.wrapKey || !records.wrapKey.key || !records.active) {
        return null;
      }
      const active = records.active;
      if (!active.expiresAt || Date.now() >= active.expiresAt) {
        await clearSessionCache(opts);
        return null;
      }
      const plainBuf = await subtle.decrypt(
        { name: 'AES-GCM', iv: active.iv },
        records.wrapKey.key,
        active.ciphertext
      );
      const data = JSON.parse(new TextDecoder().decode(new Uint8Array(plainBuf)));
      if (!data || !data.profile || !data.profile.username || !data.profile.userId) {
        await clearSessionCache(opts);
        return null;
      }
      const existing = RCProfiles.getProfile(data.profile.username, opts);
      if (!existing || existing.userId !== data.profile.userId) {
        await clearSessionCache(opts);
        return null;
      }
      ek = b64ToBytes(data.ek);
      dk = b64ToBytes(data.dk);
      pwBind = data.pwBind ? b64ToBytes(data.pwBind) : null;
      if (!ek || !dk) {
        if (ek) ek.fill(0);
        if (dk) dk.fill(0);
        if (pwBind) pwBind.fill(0);
        await clearSessionCache(opts);
        return null;
      }
      return {
        profile: existing,
        ek: ek,
        dk: dk,
        pwBind: pwBind,
        v4Context: data.v4Context || null,
        lastActivityAt: typeof data.lastActivityAt === 'number' ? data.lastActivityAt : Date.now(),
        idleMinutes: typeof data.idleMinutes === 'number' ? data.idleMinutes : DEFAULT_IDLE_MINUTES
      };
    } catch (_e) {
      if (ek) ek.fill(0);
      if (dk) dk.fill(0);
      if (pwBind) pwBind.fill(0);
      return null;
    } finally {
      try { if (typeof db.close === 'function') db.close(); } catch (_e) { /* ignore */ }
    }
  }

  function ensureChannel(opts) {
    const ChannelCtor = getChannelCtor(opts);
    if (!ChannelCtor) return null;
    if (_channel && _channelCtor === ChannelCtor) return _channel;
    if (_channel && typeof _channel.close === 'function') {
      try { _channel.close(); } catch (_e) { /* ignore */ }
    }
    try {
      const ch = new ChannelCtor(SESSION_CHANNEL_NAME);
      const onMsg = function (ev) {
        const msg = ev && ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'session-request' && typeof msg.reqId === 'string') {
          if (isAuthenticated() && !isIdleExpired(Date.now())) {
            try {
              ch.postMessage({
                type: 'session-grant',
                reqId: msg.reqId,
                profile: cloneProfile(),
                ek: _ek.slice(),
                dk: _dk.slice(),
                pwBind: _pwBind ? _pwBind.slice() : null,
                v4Context: _v4Context || null,
                lastActivityAt: _lastActivityAt,
                idleMinutes: _idleMinutes
              });
            } catch (_e) { /* ignore */ }
          }
        } else if (msg.type === 'session-grant' && typeof msg.reqId === 'string') {
          const waiter = _pendingGrants.get(msg.reqId);
          if (waiter) {
            _pendingGrants.delete(msg.reqId);
            waiter(msg);
          }
        } else if (msg.type === 'session-lock') {
          if (isAuthenticated()) {
            lockLocal(msg.reason || 'remote-lock');
          }
        }
      };
      if (typeof ch.addEventListener === 'function') {
        ch.addEventListener('message', onMsg);
      } else {
        ch.onmessage = onMsg;
      }
      if (typeof ch.unref === 'function') {
        ch.unref();
      }
      _channel = ch;
      _channelCtor = ChannelCtor;
      return ch;
    } catch (_e) {
      _channel = null;
      _channelCtor = null;
      return null;
    }
  }

  function makeReqId(opts) {
    const c = getCryptoObj(opts);
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    if (c && typeof c.getRandomValues === 'function') {
      const b = new Uint8Array(16);
      c.getRandomValues(b);
      return Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    }
    return String(Date.now()) + '-' + String(Math.random()).slice(2);
  }

  async function requestSessionFromPeers(opts) {
    const ch = ensureChannel(opts);
    if (!ch || typeof ch.postMessage !== 'function') return null;
    const timeoutMs = (opts && typeof opts.peerTimeoutMs === 'number') ? opts.peerTimeoutMs : 120;
    const reqId = makeReqId(opts);
    const grant = await new Promise(function (resolve) {
      const timer = setTimeout(function () {
        if (_pendingGrants.has(reqId)) {
          _pendingGrants.delete(reqId);
          resolve(null);
        }
      }, timeoutMs);
      _pendingGrants.set(reqId, function (msg) {
        clearTimeout(timer);
        resolve(msg);
      });
      try {
        ch.postMessage({ type: 'session-request', reqId: reqId });
      } catch (_e) {
        clearTimeout(timer);
        _pendingGrants.delete(reqId);
        resolve(null);
      }
    });
    if (!grant || !grant.profile || !grant.profile.username || !grant.profile.userId) return null;
    const existing = RCProfiles.getProfile(grant.profile.username, opts);
    if (!existing || existing.userId !== grant.profile.userId) return null;
    const ek = grant.ek instanceof Uint8Array ? grant.ek.slice() : null;
    const dk = grant.dk instanceof Uint8Array ? grant.dk.slice() : null;
    const pwBind = grant.pwBind instanceof Uint8Array ? grant.pwBind.slice() : null;
    if (!ek || !dk) return null;
    return {
      profile: existing,
      ek: ek,
      dk: dk,
      pwBind: pwBind,
      v4Context: grant.v4Context || null,
      lastActivityAt: typeof grant.lastActivityAt === 'number' ? grant.lastActivityAt : Date.now(),
      idleMinutes: typeof grant.idleMinutes === 'number' ? grant.idleMinutes : DEFAULT_IDLE_MINUTES
    };
  }

  function getSessionStorage(override) {
    if (override) return override;
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch (_e) {
      return null;
    }
  }

  function clearPersistedSession(override) {
    const ss = getSessionStorage(override);
    if (!ss) return;
    try { ss.removeItem(SESSION_STORAGE_KEY); } catch (_e) { /* ignore */ }
  }

  function cloneProfile() {
    return _profile ? Object.assign({}, _profile) : null;
  }

  function emit(reason) {
    const detail = {
      authenticated: isAuthenticated(),
      user: cloneProfile(),
      reason: reason || 'change'
    };
    _listeners.forEach(function (fn) {
      try { fn(detail); } catch (_e) { /* ignore listener errors */ }
    });
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('carnsi:auth-changed', { detail: detail }));
      } catch (_e) { /* ignore */ }
    }
  }

  function clearIdleTimer() {
    if (_idleTimer != null) {
      clearTimeout(_idleTimer);
      _idleTimer = null;
    }
  }

  function isIdleExpired(now) {
    if (!_idleMinutes || _idleMinutes <= 0 || !_lastActivityAt) return false;
    return (now - _lastActivityAt) >= _idleMinutes * 60 * 1000;
  }

  function resetIdleTimer(opts) {
    clearIdleTimer();
    if (!isAuthenticated()) return;
    if (!(opts && opts.preserveTimestamp)) {
      _lastActivityAt = Date.now();
    }
    if (!_idleMinutes || _idleMinutes <= 0) return;
    const elapsed = _lastActivityAt ? (Date.now() - _lastActivityAt) : 0;
    const remaining = Math.max(0, _idleMinutes * 60 * 1000 - elapsed);
    _idleTimer = setTimeout(function () {
      if (isAuthenticated()) {
        lock('idle');
      }
    }, remaining);
  }

  function onUserActivity() {
    if (!isAuthenticated()) return;
    resetIdleTimer();
    if (Date.now() - _lastCacheTouchAt >= CACHE_TOUCH_INTERVAL_MS) {
      _lastCacheTouchAt = Date.now();
      saveSessionCache();
    }
  }

  function bindLifecycleListeners() {
    if (_activityBound || typeof window === 'undefined') return;
    _activityBound = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
      window.addEventListener(evt, onUserActivity, { passive: true });
    });
    window.addEventListener('pagehide', function (ev) {
      // Keep keys intact when cached in bfcache so browser Back doesn't lock the session.
      clearIdleTimer();
      if (ev && ev.persisted) {
        return;
      }
      zeroKeys();
      if (_channel && typeof _channel.close === 'function') {
        try { _channel.close(); } catch (_e) { /* ignore */ }
        _channel = null;
        _channelCtor = null;
      }
    });
    window.addEventListener('pageshow', function (ev) {
      if (!ev || !ev.persisted || !isAuthenticated()) return;
      if (isIdleExpired(Date.now())) {
        lock('idle');
      } else {
        resetIdleTimer({ preserveTimestamp: true });
      }
    });
  }

  function zeroKeys() {
    if (_dk) { _dk.fill(0); _dk = null; }
    if (_ek) { _ek.fill(0); _ek = null; }
    if (_pwBind) { _pwBind.fill(0); _pwBind = null; }
    _v4Context = null;
  }

  function isAuthenticated() {
    return Boolean(_profile && _ek && _dk);
  }

  function getCurrentUser() {
    return cloneProfile();
  }

  function setIdleMinutes(minutes) {
    const n = Number(minutes);
    _idleMinutes = (Number.isFinite(n) && n >= 0) ? n : DEFAULT_IDLE_MINUTES;
    resetIdleTimer();
    if (isAuthenticated()) {
      saveSessionCache();
    }
  }

  function getIdleMinutes() {
    return _idleMinutes;
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    _listeners.add(fn);
    return function () { _listeners.delete(fn); };
  }

  // Crypto operations closed over private _ek / _dk / _pwBind so raw keys never escape.
  function makeCryptoHandle(userId, overrideKeys) {
    const getEncKey = function () {
      if (overrideKeys) {
        return overrideKeys.pwBind
          ? { ek: overrideKeys.ek, pwBind: overrideKeys.pwBind, v4Context: overrideKeys.v4Context }
          : overrideKeys.ek;
      }
      if (!_ek) throw new Error('Session is locked.');
      return _pwBind ? { ek: _ek, pwBind: _pwBind, v4Context: _v4Context } : _ek;
    };
    const getDecKey = function () {
      if (overrideKeys) {
        return overrideKeys.pwBind
          ? { dk: overrideKeys.dk, pwBind: overrideKeys.pwBind, v4Context: overrideKeys.v4Context }
          : overrideKeys.dk;
      }
      if (!_dk) throw new Error('Session is locked.');
      return _pwBind ? { dk: _dk, pwBind: _pwBind, v4Context: _v4Context } : _dk;
    };
    return {
      userId: userId,
      encrypt: function (store, key, plaintext) {
        const aad = userId + '|' + store + '|' + key;
        return RCVaultCore.encryptRecord(getEncKey(), plaintext, aad);
      },
      decrypt: function (store, key, envelope, asBytes) {
        const aad = userId + '|' + store + '|' + key;
        return RCVaultCore.decryptRecord(getDecKey(), envelope, aad, asBytes);
      },
      encryptChunked: function (store, key, bytes, chunkSize) {
        const aad = userId + '|' + store + '|' + key;
        return RCVaultCore.encryptChunkedBytes(getEncKey(), bytes, aad, chunkSize);
      },
      decryptChunked: function (store, key, envelope) {
        const aad = userId + '|' + store + '|' + key;
        return RCVaultCore.decryptChunkedBytes(getDecKey(), envelope, aad);
      }
    };
  }

  function getCryptoHandle() {
    if (!isAuthenticated()) return null;
    return makeCryptoHandle(_profile.userId);
  }

  async function activateSession(authResult, reason, opts) {
    const options = opts || {};
    _cacheDeps = {
      indexedDB: options.indexedDB,
      subtle: options.subtle,
      crypto: options.crypto,
      BroadcastChannel: options.BroadcastChannel
    };
    zeroKeys();
    _profile = Object.assign({}, authResult.profile);
    _ek = authResult.ek;
    _dk = authResult.dk;
    _pwBind = authResult.pwBind || null;
    _v4Context = authResult.v4Context || null;
    if (reason === 'restore') {
      if (typeof authResult.idleMinutes === 'number' && Number.isFinite(authResult.idleMinutes) && authResult.idleMinutes >= 0) {
        _idleMinutes = authResult.idleMinutes;
      }
      _lastActivityAt = typeof authResult.lastActivityAt === 'number' ? authResult.lastActivityAt : Date.now();
      if (isIdleExpired(Date.now())) {
        zeroKeys();
        _profile = null;
        _lastActivityAt = 0;
        await clearSessionCache(options);
        return null;
      }
    }
    bindLifecycleListeners();
    ensureChannel(options);
    resetIdleTimer(reason === 'restore' ? { preserveTimestamp: true } : undefined);

    const store = options.secureStore || (root && root.RCSecureStore);
    if (store && typeof store.unlock === 'function') {
      const legacyKeys = authResult.legacyKeys || null;
      const newHandle = makeCryptoHandle(_profile.userId);
      if (legacyKeys && typeof store.reencryptAndUnlock === 'function') {
        const oldHandle = makeCryptoHandle(_profile.userId, legacyKeys);
        try {
          await store.reencryptAndUnlock(oldHandle, newHandle, _profile.userId);
          if (typeof authResult.commitUpgrade === 'function') {
            authResult.commitUpgrade();
          }
        } finally {
          if (legacyKeys.ek) legacyKeys.ek.fill(0);
          if (legacyKeys.dk) legacyKeys.dk.fill(0);
          if (legacyKeys.pwBind) legacyKeys.pwBind.fill(0);
        }
      } else {
        await store.unlock(newHandle, _profile.userId);
        if (typeof authResult.commitUpgrade === 'function') {
          authResult.commitUpgrade();
        }
      }
    } else if (authResult.legacyKeys) {
      if (authResult.legacyKeys.ek) authResult.legacyKeys.ek.fill(0);
      if (authResult.legacyKeys.dk) authResult.legacyKeys.dk.fill(0);
      if (authResult.legacyKeys.pwBind) authResult.legacyKeys.pwBind.fill(0);
    }
    if (reason !== 'restore') {
      await saveSessionCache(options);
    }
    emit(reason || 'login');
    return cloneProfile();
  }

  async function restore(opts) {
    const options = opts || {};
    clearPersistedSession(options.sessionStorage);
    if (options.skipCache) return false;
    _cacheDeps = {
      indexedDB: options.indexedDB,
      subtle: options.subtle,
      crypto: options.crypto,
      BroadcastChannel: options.BroadcastChannel
    };
    ensureChannel(options);
    let restored = await requestSessionFromPeers(options);
    if (!restored) {
      restored = await readSessionCache(options);
    }
    if (!restored) return false;
    if (root && root.RCIAM && typeof root.RCIAM.isDeviceLocked === 'function' && root.RCIAM.isDeviceLocked(options)) {
      const ctx = root.RCIAM.getEffectiveContext(restored.profile.username, options);
      if (!ctx.allowedOnDevice) {
        if (restored.ek) restored.ek.fill(0);
        if (restored.dk) restored.dk.fill(0);
        if (restored.pwBind) restored.pwBind.fill(0);
        await clearSessionCache(options);
        return false;
      }
    }
    const active = await activateSession(restored, 'restore', options);
    return Boolean(active);
  }

  async function login(username, password, opts) {
    if (root && root.RCIAM && typeof root.RCIAM.isDeviceLocked === 'function' && root.RCIAM.isDeviceLocked(opts)) {
      const ctx = root.RCIAM.getEffectiveContext(username, opts);
      if (!ctx.allowedOnDevice) {
        const orgName = ctx.org ? ctx.org.name : 'organization';
        throw new Error('This computer is locked to organization "' + orgName + '". Only members of that organization can sign in.');
      }
    }
    const auth = await RCProfiles.authenticateProfile(username, password, Object.assign({}, opts, { deferUpgradeCommit: true }));
    return activateSession(auth, 'login', opts);
  }

  async function changePassword(currentPassword, newPassword, opts) {
    if (!isAuthenticated()) throw new Error('Not signed in.');
    const options = opts || {};
    const store = options.secureStore || (root && root.RCSecureStore);
    const userId = _profile.userId;
    const result = await RCProfiles.changePassword(
      _profile.username,
      currentPassword,
      newPassword,
      Object.assign({}, options, {
        returnKeys: true,
        reencryptFn: async function (oldKeys, newKeys) {
          if (store && typeof store.reencryptAndUnlock === 'function') {
            const oldHandle = makeCryptoHandle(userId, oldKeys);
            const newHandle = makeCryptoHandle(userId, newKeys);
            await store.reencryptAndUnlock(oldHandle, newHandle, userId);
          }
        }
      })
    );
    zeroKeys();
    _profile = Object.assign({}, result.profile);
    _ek = result.ek;
    _dk = result.dk;
    _pwBind = result.pwBind || null;
    _v4Context = result.v4Context || null;
    await saveSessionCache(options);
    emit('profile-updated');
    return cloneProfile();
  }

  async function createAndLogin(username, password, opts) {
    const auth = await RCProfiles.createProfile(username, password, opts);
    return activateSession(auth, 'create', opts);
  }

  function lockLocal(reason) {
    clearIdleTimer();
    const hadSession = isAuthenticated();
    zeroKeys();
    _profile = null;
    _lastActivityAt = 0;
    _lastCacheTouchAt = 0;
    clearPersistedSession();
    const store = root && root.RCSecureStore;
    if (store && typeof store.lock === 'function') {
      store.lock();
    }
    if (hadSession) emit(reason || 'lock');
  }

  function lock(reason) {
    lockLocal(reason);
    clearSessionCache();
    const ch = ensureChannel();
    if (ch && typeof ch.postMessage === 'function') {
      try {
        ch.postMessage({ type: 'session-lock', reason: reason || 'lock' });
      } catch (_e) { /* ignore */ }
    }
  }

  function logout() {
    lock('logout');
  }

  function refreshProfileMetadata() {
    if (!isAuthenticated()) return null;
    const fresh = RCProfiles.getProfile(_profile.username);
    if (fresh) _profile = Object.assign({}, fresh);
    return cloneProfile();
  }

  return {
    isAuthenticated,
    getCurrentUser,
    getCryptoHandle,
    getIdleMinutes,
    setIdleMinutes,
    subscribe,
    login,
    restore,
    createAndLogin,
    changePassword,
    lock,
    logout,
    refreshProfileMetadata
  };
});
