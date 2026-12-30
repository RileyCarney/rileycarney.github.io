/* ==========================================================================
   apps/system/auth/storage-bridge.js
   Same-origin shim loaded FIRST inside protected child apps.
   - When running inside the APPS.EXE desktop hub iframe or a popped-out tab
     with window.opener, delegates managed localStorage and indexedDB calls to
     parent/opener RCSecureStore and exposes RCSession synchronously.
   - When opened standalone (noopener / new tab / reload), probes BroadcastChannel
     and the encrypted IndexedDB session cache; if an active session exists,
     loads the auth runtime and restores it transparently.
   ========================================================================== */
(function () {
  'use strict';

  const SESSION_CHANNEL_NAME = 'carnsi_auth_session_v1';
  const SESSION_CACHE_DB = 'carnsi_session_cache_v1';
  const SESSION_CACHE_STORE = 'session';

  let parentStore = null;
  let parentSession = null;
  try {
    if (window.parent && window.parent !== window && window.parent.RCSecureStore) {
      parentStore = window.parent.RCSecureStore;
      parentSession = window.parent.RCSession || null;
    } else if (window.opener && window.opener !== window && window.opener.RCSecureStore) {
      parentStore = window.opener.RCSecureStore;
      parentSession = window.opener.RCSession || null;
    }
  } catch (_e) {
    // Cross-origin parent or sandboxed iframe — safe no-op.
    return;
  }

  if (parentStore) {
    try { window.RCSecureStore = parentStore; } catch (_e) { /* ignore */ }
    if (parentSession) {
      try { window.RCSession = parentSession; } catch (_e) { /* ignore */ }
    }

    try {
      if (typeof Storage !== 'undefined' && Storage.prototype && parentStore.localStorage) {
        const nativeGet = Storage.prototype.getItem;
        const nativeSet = Storage.prototype.setItem;
        const nativeRemove = Storage.prototype.removeItem;
        const nativeClear = Storage.prototype.clear;
        const nativeKey = Storage.prototype.key;
        const nativeLengthDesc = Object.getOwnPropertyDescriptor(Storage.prototype, 'length');
        let busy = false;

        Storage.prototype.getItem = function (key) {
          if (busy || this !== window.localStorage) return nativeGet.call(this, key);
          busy = true;
          try { return parentStore.localStorage.getItem(key); } finally { busy = false; }
        };
        Storage.prototype.setItem = function (key, value) {
          if (busy || this !== window.localStorage) return nativeSet.call(this, key, value);
          busy = true;
          try { return parentStore.localStorage.setItem(key, value); } finally { busy = false; }
        };
        Storage.prototype.removeItem = function (key) {
          if (busy || this !== window.localStorage) return nativeRemove.call(this, key);
          busy = true;
          try { return parentStore.localStorage.removeItem(key); } finally { busy = false; }
        };
        if (nativeClear && typeof parentStore.localStorage.clear === 'function') {
          Storage.prototype.clear = function () {
            if (busy || this !== window.localStorage) return nativeClear.call(this);
            busy = true;
            try { return parentStore.localStorage.clear(); } finally { busy = false; }
          };
        }
        if (nativeKey && typeof parentStore.localStorage.key === 'function') {
          Storage.prototype.key = function (index) {
            if (busy || this !== window.localStorage) return nativeKey.call(this, index);
            busy = true;
            try { return parentStore.localStorage.key(index); } finally { busy = false; }
          };
        }
        if (
          nativeLengthDesc &&
          nativeLengthDesc.configurable &&
          typeof nativeLengthDesc.get === 'function' &&
          typeof parentStore.localStorage.getLength === 'function'
        ) {
          try {
            Object.defineProperty(Storage.prototype, 'length', {
              configurable: true,
              enumerable: nativeLengthDesc.enumerable,
              get: function () {
                if (busy || this !== window.localStorage) return nativeLengthDesc.get.call(this);
                busy = true;
                try { return parentStore.localStorage.getLength(); } finally { busy = false; }
              }
            });
          } catch (_e) { /* ignore */ }
        }
      }
    } catch (_e) { /* ignore */ }

    try {
      if (window.indexedDB && parentStore.idb) {
        window.indexedDB.open = function (name, version) {
          return parentStore.idb.open(name, version);
        };
        window.indexedDB.deleteDatabase = function (name) {
          return parentStore.idb.deleteDatabase(name);
        };
      }
    } catch (_e) { /* ignore */ }

    let unsubSession = null;
    if (parentSession && typeof parentSession.subscribe === 'function') {
      try {
        unsubSession = parentSession.subscribe(function (detail) {
          if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            try {
              window.dispatchEvent(new CustomEvent('carnsi:auth-changed', { detail: detail }));
            } catch (_e) { /* ignore */ }
          }
        });
      } catch (_e) { /* ignore */ }
      if (typeof unsubSession === 'function' && typeof window.addEventListener === 'function') {
        window.addEventListener('pagehide', function () {
          try { unsubSession(); } catch (_e) { /* ignore */ }
        });
      }
    } else {
      try {
        if (typeof BroadcastChannel === 'function') {
          const ch = new BroadcastChannel(SESSION_CHANNEL_NAME);
          const onLock = function (ev) {
            const msg = ev && ev.data;
            if (!msg || msg.type !== 'session-lock') return;
            if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
              try {
                window.dispatchEvent(new CustomEvent('carnsi:auth-changed', {
                  detail: { authenticated: false, user: null, reason: msg.reason || 'lock' }
                }));
              } catch (_e) { /* ignore */ }
            }
          };
          if (typeof ch.addEventListener === 'function') ch.addEventListener('message', onLock);
          else ch.onmessage = onLock;
          if (typeof window.addEventListener === 'function') {
            window.addEventListener('pagehide', function () {
              try { ch.close(); } catch (_e) { /* ignore */ }
            });
          }
        }
      } catch (_e) { /* ignore */ }
    }
    try { window.RCSessionReady = Promise.resolve(Boolean(parentSession && parentSession.isAuthenticated && parentSession.isAuthenticated())); } catch (_e) { /* ignore */ }
    return;
  }

  // Standalone / noopener / refreshed tab fallback: probe for an active cached or peer session.
  try {
    if (window !== window.top) return;
    if (typeof document === 'undefined' || !document.currentScript || !document.currentScript.src) return;
    const scriptSrc = document.currentScript.src;
    if (!scriptSrc || (typeof BroadcastChannel !== 'function' && typeof indexedDB === 'undefined')) return;

    const authBaseUrl = new URL('./', scriptSrc).href;
    const cryptoBaseUrl = new URL('../crypto/', authBaseUrl).href;

    function probePeerSession() {
      return new Promise(function (resolve) {
        if (typeof BroadcastChannel !== 'function') { resolve(false); return; }
        let ch = null;
        let settled = false;
        function done(val) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (ch) { try { ch.close(); } catch (_e) { /* ignore */ } }
          resolve(val);
        }
        const timer = setTimeout(function () { done(false); }, 250);
        try {
          ch = new BroadcastChannel(SESSION_CHANNEL_NAME);
          const reqId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
            ? crypto.randomUUID()
            : (String(Date.now()) + '-' + String(Math.random()).slice(2));
          const onMsg = function (ev) {
            const msg = ev && ev.data;
            if (msg && msg.type === 'session-grant' && msg.reqId === reqId) done(true);
          };
          if (typeof ch.addEventListener === 'function') ch.addEventListener('message', onMsg);
          else ch.onmessage = onMsg;
          ch.postMessage({ type: 'session-request', reqId: reqId });
        } catch (_e) {
          done(false);
        }
      });
    }

    function probeCacheSession() {
      return new Promise(function (resolve) {
        if (typeof indexedDB === 'undefined' || !indexedDB || typeof indexedDB.open !== 'function') {
          resolve(false);
          return;
        }
        try {
          const req = indexedDB.open(SESSION_CACHE_DB, 1);
          req.onupgradeneeded = function () {
            try {
              const db = req.result;
              if (!db.objectStoreNames.contains(SESSION_CACHE_STORE)) {
                db.createObjectStore(SESSION_CACHE_STORE, { keyPath: 'id' });
              }
            } catch (_e) { /* ignore */ }
          };
          req.onsuccess = function () {
            const db = req.result;
            try {
              const tx = db.transaction(SESSION_CACHE_STORE, 'readonly');
              const getReq = tx.objectStore(SESSION_CACHE_STORE).get('active');
              getReq.onsuccess = function () {
                const act = getReq.result;
                try { db.close(); } catch (_e) { /* ignore */ }
                resolve(Boolean(act && act.expiresAt && Date.now() < act.expiresAt));
              };
              getReq.onerror = function () {
                try { db.close(); } catch (_e) { /* ignore */ }
                resolve(false);
              };
            } catch (_e) {
              try { db.close(); } catch (_e2) { /* ignore */ }
              resolve(false);
            }
          };
          req.onerror = function () { resolve(false); };
        } catch (_e) {
          resolve(false);
        }
      });
    }

    function loadScriptOnce(url, globalName) {
      if (globalName && window[globalName]) return Promise.resolve();
      return new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = url;
        s.async = false;
        s.onload = function () { resolve(); };
        s.onerror = function () { reject(new Error('Failed to load ' + url)); };
        (document.head || document.documentElement).appendChild(s);
      });
    }

    window.RCSessionReady = Promise.resolve().then(async function () {
      const hasPeer = await probePeerSession();
      const hasCache = hasPeer ? true : await probeCacheSession();
      if (!hasPeer && !hasCache) return false;

      const deps = [
        [cryptoBaseUrl + 'rccrypto.js', 'RCCrypto'],
        [cryptoBaseUrl + 'mlkem.js', 'MLKEM'],
        [cryptoBaseUrl + 'mlkem512.js', 'MLKEM512'],
        [cryptoBaseUrl + 'argon2id-wasm.js', 'Argon2idWasm'],
        [cryptoBaseUrl + 'argon2id.js', 'Argon2id'],
        [cryptoBaseUrl + 'vault-core.js', 'RCVaultCore'],
        [authBaseUrl + 'protected-apps.js', 'RCProtectedApps'],
        [authBaseUrl + 'profiles.js', 'RCProfiles'],
        [authBaseUrl + 'secure-storage.js', 'RCSecureStore'],
        [authBaseUrl + 'session.js', 'RCSession']
      ];
      for (let i = 0; i < deps.length; i++) {
        await loadScriptOnce(deps[i][0], deps[i][1]);
      }
      if (window.RCSecureStore && typeof window.RCSecureStore.installShims === 'function') {
        window.RCSecureStore.installShims();
      }
      if (window.RCSession && typeof window.RCSession.restore === 'function') {
        return Boolean(await window.RCSession.restore());
      }
      return false;
    }).catch(function () { return false; });
  } catch (_e) { /* safe no-op */ }
})();
