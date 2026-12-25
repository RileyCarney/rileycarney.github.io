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
  const cr = (root && root.RCCrypto) || (typeof require === 'function' ? require('../crypto/rccrypto.js') : null);
  if (!vc || !pr) {
    throw new Error('RCVaultCore and RCProfiles must load before session.js');
  }
  const api = factory(vc, pr, cr, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSession = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCVaultCore, RCProfiles, RCCrypto, root) {
  'use strict';

  const DEFAULT_IDLE_MINUTES = 15;
  const SESSION_STORAGE_KEY = 'carnsi_session_v1';
  let _ek = null;
  let _dk = null;
  let _pwBind = null;
  let _v4Context = null;
  let _profile = null;
  let _idleMinutes = DEFAULT_IDLE_MINUTES;
  let _lastActivityAt = 0;
  let _idleTimer = null;
  let _activityBound = false;
  let _activeSessionStorage = null;
  const _listeners = new Set();

  function getSessionStorage(override) {
    if (override) return override;
    if (_activeSessionStorage) return _activeSessionStorage;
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

  function persistSession(override) {
    if (!RCCrypto || !isAuthenticated()) return;
    const ss = getSessionStorage(override);
    if (!ss) return;
    try {
      const payload = {
        profile: _profile,
        ek: RCCrypto.b64urlEncode(_ek),
        dk: RCCrypto.b64urlEncode(_dk),
        pwBind: _pwBind ? RCCrypto.b64urlEncode(_pwBind) : null,
        v4Context: _v4Context || null,
        idleMinutes: _idleMinutes,
        lastActivityAt: _lastActivityAt || Date.now()
      };
      ss.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch (_e) { /* ignore storage quota/restrictions */ }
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
    const prev = _lastActivityAt;
    resetIdleTimer();
    if (_lastActivityAt - prev >= 10000) persistSession();
  }

  function bindLifecycleListeners() {
    if (_activityBound || typeof window === 'undefined') return;
    _activityBound = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
      window.addEventListener(evt, onUserActivity, { passive: true });
    });
    window.addEventListener('pagehide', function (ev) {
      // Keep keys intact when cached in bfcache so browser Back doesn't lock the session.
      if (ev && ev.persisted) {
        clearIdleTimer();
        persistSession();
        return;
      }
      persistSession();
      zeroKeys();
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
    persistSession();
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
    zeroKeys();
    _profile = Object.assign({}, authResult.profile);
    _ek = authResult.ek;
    _dk = authResult.dk;
    _pwBind = authResult.pwBind || null;
    _v4Context = authResult.v4Context || null;
    bindLifecycleListeners();
    resetIdleTimer();

    const store = (opts && opts.secureStore) || (root && root.RCSecureStore);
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
    emit(reason || 'login');
    _activeSessionStorage = (opts && opts.sessionStorage) || null;
    persistSession(_activeSessionStorage);
    return cloneProfile();
  }

  async function restore(opts) {
    const options = opts || {};
    const ss = getSessionStorage(options.sessionStorage);
    if (!ss || !RCCrypto) return false;
    let raw = null;
    try { raw = ss.getItem(SESSION_STORAGE_KEY); } catch (_e) { return false; }
    if (!raw) return false;
    let data = null;
    try { data = JSON.parse(raw); } catch (_e) {
      clearPersistedSession(ss);
      return false;
    }
    if (!data || !data.profile || !data.profile.username || !data.profile.userId || !data.ek || !data.dk) {
      clearPersistedSession(ss);
      return false;
    }
    const idleMinutes = Number.isFinite(Number(data.idleMinutes)) && Number(data.idleMinutes) >= 0
      ? Number(data.idleMinutes)
      : DEFAULT_IDLE_MINUTES;
    const lastActivityAt = Number(data.lastActivityAt) || 0;
    if (idleMinutes > 0 && lastActivityAt > 0 && (Date.now() - lastActivityAt) >= idleMinutes * 60 * 1000) {
      clearPersistedSession(ss);
      return false;
    }
    const existing = RCProfiles.getProfile(data.profile.username, { rawStorage: options.rawStorage });
    if (!existing || existing.userId !== data.profile.userId) {
      clearPersistedSession(ss);
      return false;
    }
    let ek = null;
    let dk = null;
    let pwBind = null;
    try {
      ek = RCCrypto.b64urlDecode(data.ek);
      dk = RCCrypto.b64urlDecode(data.dk);
      pwBind = data.pwBind ? RCCrypto.b64urlDecode(data.pwBind) : null;
    } catch (_e) {
      clearPersistedSession(ss);
      return false;
    }
    zeroKeys();
    _profile = Object.assign({}, existing);
    _ek = ek;
    _dk = dk;
    _pwBind = pwBind;
    _v4Context = data.v4Context || null;
    _idleMinutes = idleMinutes;
    _lastActivityAt = lastActivityAt || Date.now();
    _activeSessionStorage = options.sessionStorage || null;
    bindLifecycleListeners();
    resetIdleTimer({ preserveTimestamp: true });

    const store = options.secureStore || (root && root.RCSecureStore);
    if (store && typeof store.unlock === 'function') {
      try {
        await store.unlock(makeCryptoHandle(_profile.userId), _profile.userId);
      } catch (_e) {
        lock('restore-failed');
        return false;
      }
    }
    emit('restore');
    return true;
  }

  async function login(username, password, opts) {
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
    emit('profile-updated');
    persistSession(options.sessionStorage);
    return cloneProfile();
  }

  async function createAndLogin(username, password, opts) {
    const auth = await RCProfiles.createProfile(username, password, opts);
    return activateSession(auth, 'create', opts);
  }

  function lock(reason) {
    clearIdleTimer();
    const hadSession = isAuthenticated();
    zeroKeys();
    _profile = null;
    _lastActivityAt = 0;
    clearPersistedSession();
    _activeSessionStorage = null;
    const store = root && root.RCSecureStore;
    if (store && typeof store.lock === 'function') {
      store.lock();
    }
    if (hadSession) emit(reason || 'lock');
  }

  function logout() {
    lock('logout');
  }

  function refreshProfileMetadata() {
    if (!isAuthenticated()) return null;
    const fresh = RCProfiles.getProfile(_profile.username);
    if (fresh) _profile = Object.assign({}, fresh);
    persistSession();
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
