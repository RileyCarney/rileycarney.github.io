/* ==========================================================================
   apps/system/auth/storage-bridge.js
   Tiny same-origin shim loaded FIRST inside protected child apps.
   When running inside the APPS.EXE desktop hub iframe, delegates managed
   localStorage and indexedDB calls to window.parent.RCSecureStore so all
   child-app reads/writes are encrypted per-user without modifying each app.
   Standalone direct loads are a safe no-op.
   ========================================================================== */
(function () {
  'use strict';
  let parentStore = null;
  try {
    if (window.parent && window.parent !== window && window.parent.RCSecureStore) {
      parentStore = window.parent.RCSecureStore;
    } else if (window.opener && window.opener !== window && window.opener.RCSecureStore) {
      parentStore = window.opener.RCSecureStore;
    }
  } catch (_e) {
    // Cross-origin parent or sandboxed iframe — safe no-op.
    return;
  }
  if (!parentStore) return;

  try {
    if (typeof Storage !== 'undefined' && Storage.prototype && parentStore.localStorage) {
      const nativeGet = Storage.prototype.getItem;
      const nativeSet = Storage.prototype.setItem;
      const nativeRemove = Storage.prototype.removeItem;
      const nativeClear = Storage.prototype.clear;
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
})();
