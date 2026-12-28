/* ==========================================================================
   apps/system/auth/secure-storage.js
   Encrypted localStorage & IndexedDB layer using per-user namespaces
   (u:<userId>:) and hybrid ML-KEM-512 + AES-256-GCM with AAD binding.
   - In guest mode: managed keys live strictly in memory (zero plaintext writes).
   - In authenticated mode: synchronous reads from decrypted cache; write-through
     encryption to raw localStorage; transparent IDB record encryption with
     chunked encryption for large binary blobs (>256 KB).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const rcc = (root && root.RCCrypto) || (typeof require === 'function' ? require('../crypto/rccrypto.js') : null);
  const pa = (root && root.RCProtectedApps) || (typeof require === 'function' ? require('./protected-apps.js') : null);
  if (!rcc || !pa) {
    throw new Error('RCCrypto and RCProtectedApps must load before secure-storage.js');
  }
  const api = factory(rcc, pa, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSecureStore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCCrypto, RCProtectedApps, root) {
  'use strict';

  const CHUNK_THRESHOLD_BYTES = 256 * 1024; // 256 KB
  const CHUNK_SIZE = 1024 * 1024; // 1 MiB
  const TODO_VAULT_KEYS = new Set(['rctodo_v1_vault', 'rctodo_v1_data', 'rctodo_v1_settings']);

  // Capture native browser storage APIs before any shimming occurs.
  const nativeStorageProto = (typeof Storage !== 'undefined' && Storage.prototype) ? Storage.prototype : null;
  const nativeGetItem = nativeStorageProto ? nativeStorageProto.getItem : null;
  const nativeSetItem = nativeStorageProto ? nativeStorageProto.setItem : null;
  const nativeRemoveItem = nativeStorageProto ? nativeStorageProto.removeItem : null;
  const nativeClear = nativeStorageProto ? nativeStorageProto.clear : null;
  const nativeKey = nativeStorageProto ? nativeStorageProto.key : null;
  const nativeLengthDesc = nativeStorageProto ? Object.getOwnPropertyDescriptor(nativeStorageProto, 'length') : null;

  const nativeIdb = (root && root.indexedDB) ? root.indexedDB : null;
  const nativeIdbOpen = (nativeIdb && typeof nativeIdb.open === 'function') ? nativeIdb.open.bind(nativeIdb) : null;
  const nativeIdbDelete = (nativeIdb && typeof nativeIdb.deleteDatabase === 'function') ? nativeIdb.deleteDatabase.bind(nativeIdb) : null;
  const nativeIdbDatabases = (nativeIdb && typeof nativeIdb.databases === 'function') ? nativeIdb.databases.bind(nativeIdb) : null;

  function createDefaultRawStorage() {
    if (root && root.localStorage && nativeGetItem && nativeSetItem && nativeRemoveItem) {
      const ls = root.localStorage;
      return {
        getItem: function (k) { return nativeGetItem.call(ls, String(k)); },
        setItem: function (k, v) { return nativeSetItem.call(ls, String(k), String(v)); },
        removeItem: function (k) { return nativeRemoveItem.call(ls, String(k)); },
        key: function (i) { return nativeKey ? nativeKey.call(ls, i) : null; },
        get length() {
          return nativeLengthDesc && nativeLengthDesc.get ? nativeLengthDesc.get.call(ls) : 0;
        },
        keys: function () {
          const out = [];
          const len = this.length;
          for (let i = 0; i < len; i++) {
            const k = this.key(i);
            if (k != null) out.push(k);
          }
          return out;
        }
      };
    }
    const mem = new Map();
    return {
      getItem: function (k) { return mem.has(String(k)) ? mem.get(String(k)) : null; },
      setItem: function (k, v) { mem.set(String(k), String(v)); },
      removeItem: function (k) { mem.delete(String(k)); },
      key: function (i) { return Array.from(mem.keys())[i] || null; },
      get length() { return mem.size; },
      keys: function () { return Array.from(mem.keys()); }
    };
  }

  let _rawStorage = createDefaultRawStorage();
  let _crypto = null; // closure handle from RCSession
  let _userId = null;
  let _cache = new Map(); // lazily decrypted localStorage values for active apps/reads
  let _guestMem = new Map(); // in-memory managed keys when logged out
  let _activeApps = new Map(); // slug -> active window refCount
  let _shimmed = false;
  let _inShim = false;

  function lsPrefix(userId) {
    return 'u:' + userId + ':ls:';
  }

  function namespacedLsKey(userId, key) {
    return lsPrefix(userId) + key;
  }

  function namespacedDbName(userId, dbName) {
    return 'u:' + userId + ':' + dbName;
  }

  function isUnlocked() {
    return Boolean(_crypto && _userId);
  }

  function setRawLocalStorage(raw) {
    _rawStorage = raw;
  }

  function getRawLocalStorage() {
    return _rawStorage;
  }

  function getRawIdb() {
    return {
      open: nativeIdbOpen,
      deleteDatabase: nativeIdbDelete,
      databases: nativeIdbDatabases
    };
  }

  function listRawKeys() {
    if (typeof _rawStorage.keys === 'function') return _rawStorage.keys();
    const out = [];
    const len = Number(_rawStorage.length) || 0;
    for (let i = 0; i < len; i++) {
      const k = _rawStorage.key(i);
      if (k != null) out.push(k);
    }
    return out;
  }

  // --- Value Serialization (supports binary blobs via chunked PQ encryption) ---

  function isPlainObject(v) {
    if (!v || typeof v !== 'object') return false;
    const proto = Object.getPrototypeOf(v);
    // Walk up one level so plain objects from child-app iframes (cross-realm) are recognized.
    return proto === null || Object.getPrototypeOf(proto) === null;
  }

  function encodeValueForEncryption(val, cryptoHandle, storeName, recordKey) {
    if (val instanceof Uint8Array) {
      if (val.byteLength >= CHUNK_THRESHOLD_BYTES) {
        return {
          __rc_t: 'u8_chunked',
          env: cryptoHandle.encryptChunked(storeName, recordKey, val, CHUNK_SIZE)
        };
      }
      return {
        __rc_t: 'u8',
        b: RCCrypto.b64urlEncode(val)
      };
    }
    if (val instanceof ArrayBuffer) {
      const view = new Uint8Array(val);
      if (view.byteLength >= CHUNK_THRESHOLD_BYTES) {
        return {
          __rc_t: 'ab_chunked',
          env: cryptoHandle.encryptChunked(storeName, recordKey, view, CHUNK_SIZE)
        };
      }
      return {
        __rc_t: 'ab',
        b: RCCrypto.b64urlEncode(view)
      };
    }
    if (Array.isArray(val)) {
      return val.map(function (item, idx) {
        return encodeValueForEncryption(item, cryptoHandle, storeName, recordKey + '[' + idx + ']');
      });
    }
    if (isPlainObject(val)) {
      const out = {};
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        out[k] = encodeValueForEncryption(val[k], cryptoHandle, storeName, recordKey + '.' + k);
      }
      return out;
    }
    return val;
  }

  function decodeValueAfterDecryption(val, cryptoHandle, storeName, recordKey) {
    if (Array.isArray(val)) {
      return val.map(function (item, idx) {
        return decodeValueAfterDecryption(item, cryptoHandle, storeName, recordKey + '[' + idx + ']');
      });
    }
    if (isPlainObject(val)) {
      if (val.__rc_t === 'u8' && typeof val.b === 'string') {
        return RCCrypto.b64urlDecode(val.b);
      }
      if (val.__rc_t === 'ab' && typeof val.b === 'string') {
        const u8 = RCCrypto.b64urlDecode(val.b);
        return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      }
      if (val.__rc_t === 'u8_chunked' && val.env) {
        return cryptoHandle.decryptChunked(storeName, recordKey, val.env);
      }
      if (val.__rc_t === 'ab_chunked' && val.env) {
        const u8 = cryptoHandle.decryptChunked(storeName, recordKey, val.env);
        return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      }
      const out = {};
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = decodeValueAfterDecryption(val[k], cryptoHandle, storeName, recordKey + '.' + k);
      }
      return out;
    }
    return val;
  }

  function extractKeyPaths(objectStore) {
    const paths = new Set();
    function addKp(kp) {
      if (!kp) return;
      if (typeof kp === 'string') paths.add(kp);
      else if (Array.isArray(kp)) kp.forEach(function (p) { if (typeof p === 'string') paths.add(p); });
    }
    addKp(objectStore.keyPath);
    if (objectStore.indexNames) {
      for (let i = 0; i < objectStore.indexNames.length; i++) {
        try {
          const idx = objectStore.index(objectStore.indexNames[i]);
          addKp(idx.keyPath);
        } catch (_e) { /* ignore */ }
      }
    }
    return paths;
  }

  function getDotPath(obj, dotPath) {
    const parts = dotPath.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
      if (cur == null || typeof cur !== 'object') return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  function setDotPath(obj, dotPath, value) {
    const parts = dotPath.split('.');
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '__proto__' || parts[i] === 'constructor' || parts[i] === 'prototype') return;
    }
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  function computeRecordKeyId(value, key, keyPaths) {
    if (key !== undefined && key !== null) {
      return Array.isArray(key) ? key.join('/') : String(key);
    }
    const parts = [];
    keyPaths.forEach(function (kp) {
      const v = getDotPath(value, kp);
      if (v !== undefined) parts.push(String(v));
    });
    return parts.join('/') || 'anon';
  }

  function encryptIdbRecord(storeName, value, key, keyPaths, cryptoHandle) {
    if (!cryptoHandle) throw new Error('Secure storage is locked.');
    if (value && typeof value === 'object' && value.__rc_enc) return value;

    const recordKey = computeRecordKeyId(value, key, keyPaths);
    const out = {};

    // Preserve keyPath and index fields so IndexedDB lookups work.
    if (isPlainObject(value)) {
      keyPaths.forEach(function (kp) {
        const v = getDotPath(value, kp);
        if (v !== undefined) setDotPath(out, kp, v);
      });
    }

    const encoded = encodeValueForEncryption(value, cryptoHandle, 'idb:' + storeName, recordKey);
    out.__rc_enc = cryptoHandle.encrypt('idb:' + storeName, recordKey, JSON.stringify(encoded));
    out.__rc_rk = recordKey;
    return out;
  }

  function decryptIdbRecord(storeName, stored, cryptoHandle) {
    if (stored === undefined || stored === null) return stored;
    if (typeof stored !== 'object' || !stored.__rc_enc) {
      const err = new Error('Tampered or unencrypted IndexedDB record in store "' + storeName + '".');
      err.name = 'SecurityError';
      throw err;
    }
    if (!cryptoHandle) throw new Error('Secure storage is locked.');
    const recordKey = stored.__rc_rk || 'anon';
    const json = cryptoHandle.decrypt('idb:' + storeName, recordKey, stored.__rc_enc);
    const parsed = JSON.parse(json);
    return decodeValueAfterDecryption(parsed, cryptoHandle, 'idb:' + storeName, recordKey);
  }

  // --- Synchronous localStorage API (backed by lazy per-key decryption when unlocked) ---

  function decryptKeyOnDemand(logicalKey) {
    if (!isUnlocked()) return null;
    if (_cache.has(logicalKey)) return _cache.get(logicalKey);
    const nsKey = namespacedLsKey(_userId, logicalKey);
    const rawVal = _rawStorage.getItem(nsKey);
    if (rawVal == null) return null;
    try {
      const parsed = JSON.parse(rawVal);
      if (parsed && parsed.__rc_passthrough && TODO_VAULT_KEYS.has(logicalKey) && typeof parsed.raw === 'string') {
        _cache.set(logicalKey, parsed.raw);
        return parsed.raw;
      }
      if (parsed && parsed.encrypted) {
        const dec = _crypto.decrypt('ls', logicalKey, parsed);
        _cache.set(logicalKey, dec);
        return dec;
      }
    } catch (_e) {
      // Leave unreadable/corrupted entry out of cache without crashing caller
    }
    return null;
  }

  function lsGetItem(key) {
    const k = String(key);
    if (!RCProtectedApps.isManagedStorageKey(k)) {
      return _rawStorage.getItem(k);
    }
    if (!isUnlocked()) {
      return _guestMem.has(k) ? _guestMem.get(k) : null;
    }
    return decryptKeyOnDemand(k);
  }

  function lsSetItem(key, value) {
    const k = String(key);
    const v = String(value);
    if (!RCProtectedApps.isManagedStorageKey(k)) {
      _rawStorage.setItem(k, v);
      return;
    }
    if (!isUnlocked()) {
      _guestMem.set(k, v);
      return;
    }
    _cache.set(k, v);
    const nsKey = namespacedLsKey(_userId, k);
    // Keep To-Do's existing vault records without double-encrypting once To-Do vault is enabled.
    const shouldSkipDoubleEncrypt =
      TODO_VAULT_KEYS.has(k) &&
      (k === 'rctodo_v1_vault' || _cache.has('rctodo_v1_vault') || _rawStorage.getItem(namespacedLsKey(_userId, 'rctodo_v1_vault')) != null);
    if (shouldSkipDoubleEncrypt) {
      _rawStorage.setItem(nsKey, JSON.stringify({ __rc_passthrough: true, raw: v }));
      return;
    }
    const env = _crypto.encrypt('ls', k, v);
    _rawStorage.setItem(nsKey, JSON.stringify(env));
  }

  function lsRemoveItem(key) {
    const k = String(key);
    if (!RCProtectedApps.isManagedStorageKey(k)) {
      _rawStorage.removeItem(k);
      return;
    }
    if (!isUnlocked()) {
      _guestMem.delete(k);
      return;
    }
    _cache.delete(k);
    _rawStorage.removeItem(namespacedLsKey(_userId, k));
  }

  function lsClear() {
    if (!isUnlocked()) {
      _guestMem.clear();
      return;
    }
    const cachedKeys = Array.from(_cache.keys());
    for (let i = 0; i < cachedKeys.length; i++) {
      lsRemoveItem(cachedKeys[i]);
    }
    const prefix = lsPrefix(_userId);
    const rawKeys = listRawKeys();
    for (let i = 0; i < rawKeys.length; i++) {
      if (rawKeys[i].startsWith(prefix)) {
        _rawStorage.removeItem(rawKeys[i]);
      }
    }
  }

  function listVisibleLogicalKeys() {
    const out = [];
    const seen = new Set();
    const rawKeys = listRawKeys();
    for (let i = 0; i < rawKeys.length; i++) {
      const k = rawKeys[i];
      if (!k || k.startsWith('u:')) continue;
      if (RCProtectedApps.isManagedStorageKey(k)) continue;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
    const managedMap = isUnlocked() ? _cache : _guestMem;
    managedMap.forEach(function (_v, k) {
      if (!seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    });
    if (isUnlocked()) {
      const prefix = lsPrefix(_userId);
      for (let i = 0; i < rawKeys.length; i++) {
        const rk = rawKeys[i];
        if (!rk || !rk.startsWith(prefix)) continue;
        const logicalKey = rk.slice(prefix.length);
        if (logicalKey && !seen.has(logicalKey)) {
          seen.add(logicalKey);
          out.push(logicalKey);
        }
      }
    }
    return out;
  }

  function lsKey(index) {
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0) return null;
    const keys = listVisibleLogicalKeys();
    return i < keys.length ? keys[i] : null;
  }

  function lsLength() {
    return listVisibleLogicalKeys().length;
  }

  // --- Per-App Scope Lifecycle (lazy decrypt on active use, wipe plaintext on close) ---

  function openAppScope(slug) {
    if (!slug || typeof slug !== 'string') return;
    const clean = slug.trim().toLowerCase();
    if (!clean) return;
    const next = (_activeApps.get(clean) || 0) + 1;
    _activeApps.set(clean, next);
  }

  function evictAppKeysFromMemory(slug) {
    if (!slug || typeof slug !== 'string') return 0;
    const clean = slug.trim().toLowerCase();
    let evicted = 0;
    const getSlug = RCProtectedApps.getAppSlugForStorageKey;
    const appMap = RCProtectedApps.APP_STORAGE_MAP || {};
    const entry = appMap[clean];

    if (entry && Array.isArray(entry.lsKeys)) {
      for (let i = 0; i < entry.lsKeys.length; i++) {
        if (_cache.delete(entry.lsKeys[i])) evicted++;
      }
    }
    if (typeof getSlug === 'function') {
      const cachedKeys = Array.from(_cache.keys());
      for (let i = 0; i < cachedKeys.length; i++) {
        if (getSlug(cachedKeys[i]) === clean) {
          if (_cache.delete(cachedKeys[i])) evicted++;
        }
      }
    }
    return evicted;
  }

  function closeAppScope(slug) {
    if (!slug || typeof slug !== 'string') return 0;
    const clean = slug.trim().toLowerCase();
    if (!clean) return 0;
    const cur = _activeApps.get(clean) || 0;
    if (cur <= 1) {
      _activeApps.delete(clean);
      return evictAppKeysFromMemory(clean);
    }
    _activeApps.set(clean, cur - 1);
    return 0;
  }

  function getActiveAppScopes() {
    return Array.from(_activeApps.keys());
  }

  function isKeyDecryptedInMemory(key) {
    return _cache.has(String(key));
  }

  // --- Streaming Binary Encryption / Decryption (chunked on-demand) ---

  async function encryptBlobStream(storeName, key, readableOrBytes) {
    if (!isUnlocked()) throw new Error('Secure storage is locked.');
    const cryptoHandle = _crypto;
    let bytes;
    if (readableOrBytes instanceof Uint8Array) {
      bytes = readableOrBytes;
    } else if (readableOrBytes instanceof ArrayBuffer) {
      bytes = new Uint8Array(readableOrBytes);
    } else if (readableOrBytes && typeof readableOrBytes.getReader === 'function') {
      const reader = readableOrBytes.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        const c = res.value instanceof Uint8Array ? res.value : new Uint8Array(res.value);
        chunks.push(c);
        total += c.byteLength;
      }
      bytes = new Uint8Array(total);
      let off = 0;
      for (let i = 0; i < chunks.length; i++) {
        bytes.set(chunks[i], off);
        off += chunks[i].byteLength;
        chunks[i].fill(0);
      }
    } else {
      throw new Error('Expected Uint8Array, ArrayBuffer, or ReadableStream.');
    }
    return cryptoHandle.encryptChunked(String(storeName || 'stream'), String(key || 'blob'), bytes, CHUNK_SIZE);
  }

  function decryptBlobStream(storeName, key, envelope) {
    if (!isUnlocked()) throw new Error('Secure storage is locked.');
    const cryptoHandle = _crypto;
    const sName = String(storeName || 'stream');
    const rKey = String(key || 'blob');
    const plain = cryptoHandle.decryptChunked(sName, rKey, envelope);
    let offset = 0;
    const step = 64 * 1024;
    if (typeof ReadableStream === 'function') {
      return new ReadableStream({
        pull: function (controller) {
          if (offset >= plain.byteLength) {
            plain.fill(0);
            controller.close();
            return;
          }
          const end = Math.min(plain.byteLength, offset + step);
          const slice = plain.slice(offset, end);
          plain.fill(0, offset, end);
          offset = end;
          controller.enqueue(slice);
        },
        cancel: function () {
          plain.fill(0);
        }
      });
    }
    return {
      async next() {
        if (offset >= plain.byteLength) {
          plain.fill(0);
          return { done: true, value: undefined };
        }
        const end = Math.min(plain.byteLength, offset + step);
        const slice = plain.slice(offset, end);
        plain.fill(0, offset, end);
        offset = end;
        return { done: false, value: slice };
      }
    };
  }

  // --- Unlock / Lock ---

  function unlock(cryptoHandle, userId) {
    _crypto = cryptoHandle;
    _userId = userId;
    _cache = new Map();
    const prefix = lsPrefix(userId);
    const keys = listRawKeys();
    let encryptedKeys = 0;
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].startsWith(prefix)) encryptedKeys++;
    }
    installShims();
    return { loadedKeys: 0, encryptedKeys: encryptedKeys };
  }

  function lock() {
    _crypto = null;
    _userId = null;
    _cache.clear();
    _guestMem.clear();
    _activeApps.clear();
    // Keep shims active in guest mode so no plaintext writes leak!
  }

  // --- Shimming native Storage.prototype and indexedDB.open ---

  function wrapIdbRequest(req, transform) {
    let userOnSuccess = null;
    const desc = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result');
    let cachedResult;
    let hasCached = false;

    function getTransformed() {
      if (hasCached) return cachedResult;
      const raw = desc ? desc.get.call(req) : req.result;
      cachedResult = transform(raw);
      hasCached = true;
      return cachedResult;
    }

    try {
      Object.defineProperty(req, 'result', {
        configurable: true,
        get: getTransformed
      });
    } catch (_e) { /* ignore */ }

    try {
      const origAdd = req.addEventListener.bind(req);
      req.addEventListener = function (type, listener, options) {
        if (type === 'success' && typeof listener === 'function') {
          return origAdd(type, function (ev) {
            hasCached = false;
            return listener.call(this, ev);
          }, options);
        }
        return origAdd(type, listener, options);
      };
      let onsuccessHooked = false;
      Object.defineProperty(req, 'onsuccess', {
        configurable: true,
        get: function () { return userOnSuccess; },
        set: function (fn) {
          userOnSuccess = fn;
          if (!onsuccessHooked) {
            onsuccessHooked = true;
            origAdd('success', function (ev) {
              hasCached = false;
              if (typeof userOnSuccess === 'function') {
                return userOnSuccess.call(req, ev);
              }
            });
          }
        }
      });
    } catch (_e) { /* ignore */ }
    return req;
  }

  function wrapObjectStore(store, storeName, cryptoHandle) {
    if (!store || store.__rcWrapped) return store;
    const keyPaths = extractKeyPaths(store);
    const origPut = store.put.bind(store);
    const origAdd = store.add.bind(store);
    const origGet = store.get.bind(store);
    const origGetAll = typeof store.getAll === 'function' ? store.getAll.bind(store) : null;
    const origOpenCursor = typeof store.openCursor === 'function' ? store.openCursor.bind(store) : null;

    store.put = function (value, key) {
      const enc = encryptIdbRecord(storeName, value, key, keyPaths, cryptoHandle);
      return key !== undefined ? origPut(enc, key) : origPut(enc);
    };
    store.add = function (value, key) {
      const enc = encryptIdbRecord(storeName, value, key, keyPaths, cryptoHandle);
      return key !== undefined ? origAdd(enc, key) : origAdd(enc);
    };
    store.get = function (query) {
      const req = origGet(query);
      return wrapIdbRequest(req, function (res) {
        return res !== undefined ? decryptIdbRecord(storeName, res, cryptoHandle) : res;
      });
    };
    if (origGetAll) {
      store.getAll = function (query, count) {
        const req = count !== undefined ? origGetAll(query, count) : (query !== undefined ? origGetAll(query) : origGetAll());
        return wrapIdbRequest(req, function (arr) {
          return Array.isArray(arr) ? arr.map(function (r) { return decryptIdbRecord(storeName, r, cryptoHandle); }) : arr;
        });
      };
    }
    function wrapCursor(cursor) {
      if (!cursor) return cursor;
      try {
        const valDesc = Object.getOwnPropertyDescriptor(IDBCursorWithValue.prototype, 'value');
        if (valDesc && valDesc.get) {
          Object.defineProperty(cursor, 'value', {
            configurable: true,
            get: function () {
              return decryptIdbRecord(storeName, valDesc.get.call(cursor), cryptoHandle);
            }
          });
        }
      } catch (_e) { /* ignore */ }
      try {
        const protoUpdate = (typeof IDBCursor !== 'undefined' && IDBCursor.prototype && typeof IDBCursor.prototype.update === 'function')
          ? IDBCursor.prototype.update
          : cursor.update;
        if (typeof protoUpdate === 'function') {
          const hasKeyPath = store.keyPath !== null && store.keyPath !== undefined;
          Object.defineProperty(cursor, 'update', {
            configurable: true,
            value: function (value) {
              const enc = encryptIdbRecord(storeName, value, hasKeyPath ? undefined : cursor.primaryKey, keyPaths, cryptoHandle);
              return protoUpdate.call(cursor, enc);
            }
          });
        }
      } catch (_e) { /* ignore */ }
      return cursor;
    }
    if (origOpenCursor) {
      store.openCursor = function (query, direction) {
        const req = direction !== undefined ? origOpenCursor(query, direction) : (query !== undefined ? origOpenCursor(query) : origOpenCursor());
        return wrapIdbRequest(req, wrapCursor);
      };
    }
    if (typeof store.index === 'function') {
      const origIndex = store.index.bind(store);
      store.index = function (name) {
        const idx = origIndex(name);
        if (!idx || idx.__rcWrapped) return idx;
        const idxGet = idx.get.bind(idx);
        const idxGetAll = typeof idx.getAll === 'function' ? idx.getAll.bind(idx) : null;
        const idxOpenCursor = typeof idx.openCursor === 'function' ? idx.openCursor.bind(idx) : null;
        idx.get = function (query) {
          const req = idxGet(query);
          return wrapIdbRequest(req, function (res) {
            return res !== undefined ? decryptIdbRecord(storeName, res, cryptoHandle) : res;
          });
        };
        if (idxGetAll) {
          idx.getAll = function (query, count) {
            const req = count !== undefined ? idxGetAll(query, count) : (query !== undefined ? idxGetAll(query) : idxGetAll());
            return wrapIdbRequest(req, function (arr) {
              return Array.isArray(arr) ? arr.map(function (r) { return decryptIdbRecord(storeName, r, cryptoHandle); }) : arr;
            });
          };
        }
        if (idxOpenCursor) {
          idx.openCursor = function (query, direction) {
            const req = direction !== undefined ? idxOpenCursor(query, direction) : (query !== undefined ? idxOpenCursor(query) : idxOpenCursor());
            return wrapIdbRequest(req, wrapCursor);
          };
        }
        try {
          Object.defineProperty(idx, '__rcWrapped', { value: true, enumerable: false });
        } catch (_e) { /* ignore */ }
        return idx;
      };
    }
    try {
      Object.defineProperty(store, '__rcWrapped', { value: true, enumerable: false });
    } catch (_e) { /* ignore */ }
    return store;
  }

  function wrapIdbTransaction(tx, cryptoHandle) {
    if (!tx || tx.__rcWrapped) return tx;
    const origOs = tx.objectStore.bind(tx);
    tx.objectStore = function (name) {
      return wrapObjectStore(origOs(name), name, cryptoHandle);
    };
    try {
      Object.defineProperty(tx, '__rcWrapped', { value: true, enumerable: false });
    } catch (_e) { /* ignore */ }
    return tx;
  }

  function wrapIdbDatabase(db, cryptoHandle) {
    if (!db || db.__rcWrapped) return db;
    const origTx = db.transaction.bind(db);
    db.transaction = function (storeNames, mode, options) {
      const tx = options !== undefined ? origTx(storeNames, mode, options) : (mode !== undefined ? origTx(storeNames, mode) : origTx(storeNames));
      return wrapIdbTransaction(tx, cryptoHandle);
    };
    try {
      Object.defineProperty(db, '__rcWrapped', { value: true, enumerable: false });
    } catch (_e) { /* ignore */ }
    return db;
  }

  function makeLockedIdbError(message) {
    const err = new Error(message || 'Sign in required to access encrypted database.');
    err.name = 'SecurityError';
    return err;
  }

  function openManagedIdb(name, version) {
    if (!nativeIdbOpen) throw new Error('IndexedDB is unavailable.');
    if (!RCProtectedApps.isManagedDbName(name)) {
      return version !== undefined ? nativeIdbOpen(name, version) : nativeIdbOpen(name);
    }
    if (!isUnlocked()) {
      throw makeLockedIdbError('Sign in required to open database "' + name + '".');
    }
    const cryptoHandle = _crypto;
    const nsName = namespacedDbName(_userId, name);
    const req = version !== undefined ? nativeIdbOpen(nsName, version) : nativeIdbOpen(nsName);
    wrapIdbRequest(req, function (db) {
      return db ? wrapIdbDatabase(db, cryptoHandle) : db;
    });
    return req;
  }

  function deleteManagedIdb(name) {
    if (!nativeIdbDelete) throw new Error('IndexedDB is unavailable.');
    if (!RCProtectedApps.isManagedDbName(name)) {
      return nativeIdbDelete(name);
    }
    if (!isUnlocked()) {
      throw makeLockedIdbError('Sign in required to delete database "' + name + '".');
    }
    return nativeIdbDelete(namespacedDbName(_userId, name));
  }

  function installShims() {
    if (_shimmed || !root) return;
    _shimmed = true;

    if (nativeStorageProto && nativeGetItem && nativeSetItem && nativeRemoveItem) {
      Storage.prototype.getItem = function (key) {
        if (_inShim || this !== root.localStorage) return nativeGetItem.call(this, key);
        _inShim = true;
        try { return lsGetItem(key); } finally { _inShim = false; }
      };
      Storage.prototype.setItem = function (key, value) {
        if (_inShim || this !== root.localStorage) return nativeSetItem.call(this, key, value);
        _inShim = true;
        try { return lsSetItem(key, value); } finally { _inShim = false; }
      };
      Storage.prototype.removeItem = function (key) {
        if (_inShim || this !== root.localStorage) return nativeRemoveItem.call(this, key);
        _inShim = true;
        try { return lsRemoveItem(key); } finally { _inShim = false; }
      };
      if (nativeClear) {
        Storage.prototype.clear = function () {
          if (_inShim || this !== root.localStorage) return nativeClear.call(this);
          _inShim = true;
          try { return lsClear(); } finally { _inShim = false; }
        };
      }
      if (nativeKey) {
        Storage.prototype.key = function (index) {
          if (_inShim || this !== root.localStorage) return nativeKey.call(this, index);
          _inShim = true;
          try { return lsKey(index); } finally { _inShim = false; }
        };
      }
      if (nativeLengthDesc && nativeLengthDesc.configurable && typeof nativeLengthDesc.get === 'function') {
        try {
          Object.defineProperty(Storage.prototype, 'length', {
            configurable: true,
            enumerable: nativeLengthDesc.enumerable,
            get: function () {
              if (_inShim || this !== root.localStorage) return nativeLengthDesc.get.call(this);
              _inShim = true;
              try { return lsLength(); } finally { _inShim = false; }
            }
          });
        } catch (_e) { /* read-only in some environments */ }
      }
    }

    if (nativeIdb && nativeIdbOpen) {
      try {
        nativeIdb.open = openManagedIdb;
        if (nativeIdbDelete) nativeIdb.deleteDatabase = deleteManagedIdb;
      } catch (_e) { /* read-only in some environments */ }
    }
  }

  // --- Legacy Plaintext Detection & One-Time Migration ---

  async function detectLegacyPlaintext() {
    const keys = [];
    for (let i = 0; i < RCProtectedApps.PROTECTED_LOCALSTORAGE_KEYS.length; i++) {
      const k = RCProtectedApps.PROTECTED_LOCALSTORAGE_KEYS[i];
      if (_rawStorage.getItem(k) != null) keys.push(k);
    }
    const dbs = [];
    if (nativeIdbDatabases) {
      try {
        const list = await nativeIdbDatabases();
        for (let i = 0; i < list.length; i++) {
          const n = list[i] && list[i].name;
          if (n && RCProtectedApps.isManagedDbName(n)) dbs.push(n);
        }
      } catch (_e) { /* databases() unsupported in Firefox/older browsers */ }
    }
    return {
      keys: keys,
      dbs: dbs,
      hasLegacy: keys.length > 0 || dbs.length > 0
    };
  }

  function yieldToUi() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  async function copyRawIdbToEncrypted(srcName, userId, cryptoHandle, onProgress) {
    if (!nativeIdbOpen) return { copied: 0 };
    const srcDb = await new Promise(function (resolve, reject) {
      const req = nativeIdbOpen(srcName);
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Failed to open legacy DB')); };
      req.onblocked = function () { reject(new Error('Legacy DB "' + srcName + '" is blocked by another connection.')); };
    });
    const storeNames = Array.from(srcDb.objectStoreNames || []);
    if (storeNames.length === 0) {
      srcDb.close();
      return { copied: 0 };
    }
    // Dump schema + records from legacy DB
    const snapshot = [];
    for (const sn of storeNames) {
      const tx = srcDb.transaction(sn, 'readonly');
      const os = tx.objectStore(sn);
      const schema = {
        name: sn,
        keyPath: os.keyPath,
        autoIncrement: os.autoIncrement,
        indexes: Array.from(os.indexNames || []).map(function (inName) {
          const idx = os.index(inName);
          return { name: inName, keyPath: idx.keyPath, unique: idx.unique, multiEntry: idx.multiEntry };
        })
      };
      const records = await new Promise(function (resolve, reject) {
        const out = [];
        const cr = os.openCursor();
        cr.onsuccess = function () {
          const cur = cr.result;
          if (!cur) { resolve(out); return; }
          out.push({ key: os.keyPath ? undefined : cur.key, value: cur.value });
          cur.continue();
        };
        cr.onerror = function () { reject(cr.error); };
      });
      snapshot.push({ schema: schema, records: records, keyPaths: extractKeyPaths(os) });
    }
    const version = srcDb.version;
    srcDb.close();

    // Encrypt records outside the IDB write transaction, yielding so the UI never freezes.
    const encryptedSnapshot = [];
    let lastYield = Date.now();
    for (const s of snapshot) {
      const encRecords = [];
      for (let ri = 0; ri < s.records.length; ri++) {
        const rec = s.records[ri];
        encRecords.push({
          key: rec.key,
          value: encryptIdbRecord(s.schema.name, rec.value, rec.key, s.keyPaths, cryptoHandle)
        });
        if (Date.now() - lastYield >= 16) {
          if (onProgress) {
            onProgress('Encrypting ' + srcName + ' (' + (ri + 1) + '/' + s.records.length + ' in ' + s.schema.name + ')...');
          }
          await yieldToUi();
          lastYield = Date.now();
        }
      }
      encryptedSnapshot.push({ schema: s.schema, records: encRecords });
    }

    // Write encrypted records to namespaced DB
    const dstName = namespacedDbName(userId, srcName);
    const dstDb = await new Promise(function (resolve, reject) {
      const req = nativeIdbOpen(dstName, version);
      req.onupgradeneeded = function () {
        const db = req.result;
        for (const s of encryptedSnapshot) {
          if (!db.objectStoreNames.contains(s.schema.name)) {
            const os = db.createObjectStore(s.schema.name, {
              keyPath: s.schema.keyPath || undefined,
              autoIncrement: Boolean(s.schema.autoIncrement)
            });
            for (const ix of s.schema.indexes) {
              os.createIndex(ix.name, ix.keyPath, { unique: ix.unique, multiEntry: ix.multiEntry });
            }
          }
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('Destination DB "' + dstName + '" is blocked by another connection.')); };
    });

    let copied = 0;
    try {
      for (const s of encryptedSnapshot) {
        await new Promise(function (resolve, reject) {
          const tx = dstDb.transaction(s.schema.name, 'readwrite');
          const os = tx.objectStore(s.schema.name);
          for (const rec of s.records) {
            if (rec.key !== undefined) os.put(rec.value, rec.key);
            else os.put(rec.value);
            copied++;
          }
          tx.oncomplete = resolve;
          tx.onerror = function () { reject(tx.error); };
          tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted.')); };
        });
      }
    } finally {
      dstDb.close();
    }
    return { copied: copied };
  }

  async function migrateLegacyData(cryptoHandle, userId, onProgress) {
    const legacy = await detectLegacyPlaintext();
    const hasTodoVault = _rawStorage.getItem('rctodo_v1_vault') != null;
    let migratedKeys = 0;
    let migratedDbs = 0;
    let lastYield = Date.now();

    for (let i = 0; i < legacy.keys.length; i++) {
      const k = legacy.keys[i];
      const rawVal = _rawStorage.getItem(k);
      if (rawVal == null) continue;
      const nsKey = namespacedLsKey(userId, k);
      const origHash = RCCrypto.sha256Hex(rawVal);

      if (hasTodoVault && TODO_VAULT_KEYS.has(k)) {
        // Do not double-encrypt To-Do vault protected by its own passphrase.
        _rawStorage.setItem(nsKey, JSON.stringify({ __rc_passthrough: true, raw: rawVal }));
        const verify = JSON.parse(_rawStorage.getItem(nsKey));
        if (verify && verify.__rc_passthrough && RCCrypto.sha256Hex(verify.raw) === origHash) {
          _rawStorage.removeItem(k);
          migratedKeys++;
        }
      } else {
        const env = cryptoHandle.encrypt('ls', k, rawVal);
        _rawStorage.setItem(nsKey, JSON.stringify(env));
        const verifyEnv = JSON.parse(_rawStorage.getItem(nsKey));
        const dec = cryptoHandle.decrypt('ls', k, verifyEnv);
        if (RCCrypto.sha256Hex(dec) === origHash) {
          _rawStorage.removeItem(k);
          migratedKeys++;
        }
      }
      if (Date.now() - lastYield >= 16) {
        if (onProgress) onProgress('Encrypting localStorage (' + (i + 1) + '/' + legacy.keys.length + ')...');
        await yieldToUi();
        lastYield = Date.now();
      }
    }

    for (let i = 0; i < legacy.dbs.length; i++) {
      const dbName = legacy.dbs[i];
      if (onProgress) onProgress('Encrypting database ' + (i + 1) + '/' + legacy.dbs.length + ' (' + dbName + ')...');
      await yieldToUi();
      try {
        await copyRawIdbToEncrypted(dbName, userId, cryptoHandle, onProgress);
        if (nativeIdbDelete) {
          await new Promise(function (resolve) {
            const req = nativeIdbDelete(dbName);
            req.onsuccess = resolve;
            req.onerror = resolve;
            req.onblocked = resolve;
          });
        }
        migratedDbs++;
      } catch (_e) {
        // Leave original DB intact if migration failed
      }
    }

    // Refresh cache after migration if this user is currently unlocked
    if (_userId === userId && _crypto) {
      unlock(_crypto, _userId);
    }

    return { migratedKeys: migratedKeys, migratedDbs: migratedDbs };
  }

  // --- Export / Import / Wipe raw encrypted user data (never decrypted) ---

  async function collectEncryptedUserData(userId) {
    const prefix = lsPrefix(userId);
    const localStorageOut = {};
    const keys = listRawKeys();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!k.startsWith(prefix)) continue;
      localStorageOut[k.slice(prefix.length)] = _rawStorage.getItem(k);
    }

    const indexedDBOut = {};
    if (nativeIdbOpen) {
      const dbPrefix = 'u:' + userId + ':';
      let dbNames = [];
      if (nativeIdbDatabases) {
        try {
          const list = await nativeIdbDatabases();
          for (const info of list) {
            if (info && info.name && info.name.startsWith(dbPrefix)) {
              dbNames.push(info.name);
            }
          }
        } catch (_e) { dbNames = []; }
      }
      if (dbNames.length === 0 && RCProtectedApps.PROTECTED_IDB_NAMES) {
        dbNames = RCProtectedApps.PROTECTED_IDB_NAMES.map(function (n) { return dbPrefix + n; });
      }
      for (const fullName of dbNames) {
        const logicalDb = fullName.slice(dbPrefix.length);
        try {
          const db = await new Promise(function (resolve, reject) {
            const req = nativeIdbOpen(fullName);
            req.onsuccess = function () { resolve(req.result); };
            req.onerror = function () { reject(req.error); };
          });
          const stores = [];
          for (const sn of Array.from(db.objectStoreNames || [])) {
            const tx = db.transaction(sn, 'readonly');
            const os = tx.objectStore(sn);
            const schema = {
              name: sn,
              keyPath: os.keyPath,
              autoIncrement: os.autoIncrement,
              indexes: Array.from(os.indexNames || []).map(function (ixn) {
                const ix = os.index(ixn);
                return { name: ixn, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry };
              })
            };
            const records = await new Promise(function (resolve, reject) {
              const out = [];
              const cr = os.openCursor();
              cr.onsuccess = function () {
                const cur = cr.result;
                if (!cur) { resolve(out); return; }
                out.push({ key: os.keyPath ? undefined : cur.key, value: cur.value });
                cur.continue();
              };
              cr.onerror = function () { reject(cr.error); };
            });
            stores.push({ schema: schema, records: records });
          }
          indexedDBOut[logicalDb] = { version: db.version, stores: stores };
          db.close();
        } catch (_e) { /* skip unreadable DB */ }
      }
    }

    return { localStorage: localStorageOut, indexedDB: indexedDBOut };
  }

  async function writeEncryptedUserData(userId, data) {
    const lsData = (data && data.localStorage && typeof data.localStorage === 'object') ? data.localStorage : {};
    const idbData = (data && data.indexedDB && typeof data.indexedDB === 'object') ? data.indexedDB : {};
    let importedKeys = 0;
    let importedDbs = 0;

    for (const logicalKey of Object.keys(lsData)) {
      if (!RCProtectedApps.isManagedStorageKey(logicalKey)) continue;
      const val = lsData[logicalKey];
      if (typeof val !== 'string') continue;
      try {
        const parsed = JSON.parse(val);
        if (parsed && parsed.__rc_passthrough && !TODO_VAULT_KEYS.has(logicalKey)) {
          throw new Error('Rejected unauthenticated passthrough record for key: ' + logicalKey);
        }
      } catch (err) {
        if (err && typeof err.message === 'string' && err.message.startsWith('Rejected unauthenticated passthrough')) {
          throw err;
        }
      }
      _rawStorage.setItem(namespacedLsKey(userId, logicalKey), val);
      importedKeys++;
    }

    if (nativeIdbOpen) {
      for (const logicalDb of Object.keys(idbData)) {
        if (!RCProtectedApps.isManagedDbName(logicalDb)) continue;
        const dump = idbData[logicalDb];
        if (!dump || !Array.isArray(dump.stores)) continue;
        const dbVersion = (Number.isInteger(dump.version) && dump.version >= 1) ? dump.version : 1;
        const nsDb = namespacedDbName(userId, logicalDb);
        if (nativeIdbDelete) {
          await new Promise(function (resolve) {
            const dr = nativeIdbDelete(nsDb);
            dr.onsuccess = resolve; dr.onerror = resolve; dr.onblocked = resolve;
          });
        }
        const db = await new Promise(function (resolve, reject) {
          const req = nativeIdbOpen(nsDb, dbVersion);
          req.onupgradeneeded = function () {
            const d = req.result;
            for (const s of dump.stores) {
              if (!s || !s.schema || typeof s.schema.name !== 'string' || !s.schema.name) continue;
              if (!d.objectStoreNames.contains(s.schema.name)) {
                const os = d.createObjectStore(s.schema.name, {
                  keyPath: s.schema.keyPath || undefined,
                  autoIncrement: Boolean(s.schema.autoIncrement)
                });
                for (const ix of (s.schema.indexes || [])) {
                  if (!ix || typeof ix.name !== 'string' || !ix.name) continue;
                  os.createIndex(ix.name, ix.keyPath, { unique: ix.unique, multiEntry: ix.multiEntry });
                }
              }
            }
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { reject(req.error); };
        });
        try {
          for (const s of dump.stores) {
            if (!s || !s.schema || typeof s.schema.name !== 'string' || !s.schema.name) continue;
            await new Promise(function (resolve, reject) {
              const tx = db.transaction(s.schema.name, 'readwrite');
              const os = tx.objectStore(s.schema.name);
              for (const rec of (s.records || [])) {
                if (rec.key !== undefined) os.put(rec.value, rec.key);
                else os.put(rec.value);
              }
              tx.oncomplete = resolve;
              tx.onerror = function () { reject(tx.error); };
            });
          }
          importedDbs++;
        } finally {
          db.close();
        }
      }
    }

    if (_userId === userId && _crypto) unlock(_crypto, _userId);
    return { importedKeys: importedKeys, importedDbs: importedDbs };
  }

  async function wipeUserData(userId) {
    const prefix = lsPrefix(userId);
    const keys = listRawKeys();
    let deletedKeys = 0;
    for (let i = 0; i < keys.length; i++) {
      if (keys[i].startsWith(prefix)) {
        _rawStorage.removeItem(keys[i]);
        deletedKeys++;
      }
    }
    let deletedDbs = 0;
    if (nativeIdbDelete) {
      const dbPrefix = 'u:' + userId + ':';
      let dbNames = [];
      if (nativeIdbDatabases) {
        try {
          const list = await nativeIdbDatabases();
          for (const info of list) {
            if (info && info.name && info.name.startsWith(dbPrefix)) {
              dbNames.push(info.name);
            }
          }
        } catch (_e) { dbNames = []; }
      }
      if (dbNames.length === 0 && RCProtectedApps.PROTECTED_IDB_NAMES) {
        dbNames = RCProtectedApps.PROTECTED_IDB_NAMES.map(function (n) { return dbPrefix + n; });
      }
      for (const fullName of dbNames) {
        try {
          await new Promise(function (resolve) {
            const req = nativeIdbDelete(fullName);
            req.onsuccess = resolve; req.onerror = resolve; req.onblocked = resolve;
          });
          deletedDbs++;
        } catch (_e) { /* ignore */ }
      }
    }
    if (_userId === userId) {
      _cache.clear();
    }
    return { deletedKeys: deletedKeys, deletedDbs: deletedDbs };
  }

  async function reencryptUserIdbDatabases(oldHandle, newHandle, userId) {
    if (!nativeIdbOpen) return;
    const dbPrefix = 'u:' + userId + ':';
    let dbNames = [];
    if (nativeIdbDatabases) {
      try {
        const list = await nativeIdbDatabases();
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].name && list[i].name.startsWith(dbPrefix)) {
            dbNames.push(list[i].name);
          }
        }
      } catch (_e) {
        dbNames = [];
      }
    }
    if (dbNames.length === 0 && RCProtectedApps.PROTECTED_IDB_NAMES) {
      dbNames = RCProtectedApps.PROTECTED_IDB_NAMES.map(function (n) { return dbPrefix + n; });
    }
    const committedStores = [];
    try {
      for (let d = 0; d < dbNames.length; d++) {
        const nsDb = dbNames[d];
        const db = await new Promise(function (resolve, reject) {
          let req;
          try {
            req = nativeIdbOpen(nsDb);
          } catch (err) {
            reject(err);
            return;
          }
          req.onupgradeneeded = function () {
            try { req.transaction.abort(); } catch (_e) { /* ignore */ }
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () {
            if (req.error && req.error.name === 'AbortError') resolve(null);
            else reject(req.error);
          };
        });
        if (!db) continue;
        try {
          const storeNames = Array.from(db.objectStoreNames || []);
          for (let s = 0; s < storeNames.length; s++) {
            const storeName = storeNames[s];
            const updates = await new Promise(function (resolve, reject) {
              const tx = db.transaction(storeName, 'readonly');
              const os = tx.objectStore(storeName);
              const keyPaths = extractKeyPaths(os);
              const hasKeyPath = os.keyPath !== null && os.keyPath !== undefined;
              const out = [];
              const cr = os.openCursor();
              cr.onsuccess = function () {
                const cur = cr.result;
                if (!cur) { resolve(out); return; }
                const val = cur.value;
                if (val && typeof val === 'object' && val.__rc_enc) {
                  try {
                    const pt = decryptIdbRecord(storeName, val, oldHandle);
                    const reenc = encryptIdbRecord(storeName, pt, hasKeyPath ? undefined : cur.key, keyPaths, newHandle);
                    out.push({ key: hasKeyPath ? undefined : cur.key, prevValue: val, value: reenc });
                  } catch (err) {
                    reject(err);
                    return;
                  }
                }
                cur.continue();
              };
              cr.onerror = function () { reject(cr.error); };
            });
            if (updates.length > 0) {
              await new Promise(function (resolve, reject) {
                const tx = db.transaction(storeName, 'readwrite');
                const os = tx.objectStore(storeName);
                for (let u = 0; u < updates.length; u++) {
                  if (updates[u].key !== undefined) os.put(updates[u].value, updates[u].key);
                  else os.put(updates[u].value);
                }
                tx.oncomplete = resolve;
                tx.onerror = function () { reject(tx.error); };
                tx.onabort = function () { reject(tx.error || new Error('IndexedDB re-encryption aborted')); };
              });
              committedStores.push({ dbName: nsDb, storeName: storeName, prevRecords: updates });
            }
          }
        } finally {
          try { db.close(); } catch (_e) { /* ignore */ }
        }
      }
    } catch (err) {
      // Best-effort rollback of previously committed IndexedDB stores
      for (let c = committedStores.length - 1; c >= 0; c--) {
        const entry = committedStores[c];
        try {
          const db = await new Promise(function (resolve) {
            try {
              const req = nativeIdbOpen(entry.dbName);
              req.onsuccess = function () { resolve(req.result); };
              req.onerror = function () { resolve(null); };
            } catch (_e) {
              resolve(null);
            }
          });
          if (!db) continue;
          try {
            await new Promise(function (resolve) {
              try {
                const tx = db.transaction(entry.storeName, 'readwrite');
                const os = tx.objectStore(entry.storeName);
                for (let u = 0; u < entry.prevRecords.length; u++) {
                  const rec = entry.prevRecords[u];
                  if (rec.key !== undefined) os.put(rec.prevValue, rec.key);
                  else os.put(rec.prevValue);
                }
                tx.oncomplete = resolve;
                tx.onerror = resolve;
                tx.onabort = resolve;
              } catch (_e) {
                resolve();
              }
            });
          } finally {
            try { db.close(); } catch (_e) { /* ignore */ }
          }
        } catch (_r) { /* ignore */ }
      }
      throw err;
    }
  }

  async function reencryptAndUnlock(oldHandle, newHandle, userId) {
    // Re-encrypt user's localStorage namespace (including Vault v4 records on password change).
    const prefix = lsPrefix(userId);
    const keys = listRawKeys();
    const staged = [];
    for (let i = 0; i < keys.length; i++) {
      const fullKey = keys[i];
      if (!fullKey.startsWith(prefix)) continue;
      const logicalKey = fullKey.slice(prefix.length);
      const raw = _rawStorage.getItem(fullKey);
      if (raw == null) continue;
      let parsed = null;
      try { parsed = JSON.parse(raw); } catch (_e) { continue; }
      if (!parsed || !parsed.encrypted) continue;
      const pt = oldHandle.decrypt('ls', logicalKey, parsed);
      const reenc = newHandle.encrypt('ls', logicalKey, pt);
      staged.push({ fullKey: fullKey, prevRaw: raw, nextRaw: JSON.stringify(reenc) });
    }
    const swapped = [];
    try {
      for (let i = 0; i < staged.length; i++) {
        _rawStorage.setItem(staged[i].fullKey, staged[i].nextRaw);
        swapped.push(staged[i]);
      }
      await reencryptUserIdbDatabases(oldHandle, newHandle, userId);
    } catch (err) {
      // Roll back localStorage writes on failure so old data stays readable.
      for (let i = swapped.length - 1; i >= 0; i--) {
        try { _rawStorage.setItem(swapped[i].fullKey, swapped[i].prevRaw); } catch (_r) { /* ignore */ }
      }
      throw err;
    }
    return unlock(newHandle, userId);
  }

  return {
    localStorage: {
      getItem: lsGetItem,
      setItem: lsSetItem,
      removeItem: lsRemoveItem,
      clear: lsClear,
      key: lsKey,
      getLength: lsLength
    },
    idb: {
      open: openManagedIdb,
      deleteDatabase: deleteManagedIdb
    },
    isUnlocked,
    setRawLocalStorage,
    getRawLocalStorage,
    getRawIdb,
    unlock,
    reencryptAndUnlock,
    lock,
    openAppScope,
    closeAppScope,
    getActiveAppScopes,
    isKeyDecryptedInMemory,
    encryptBlobStream,
    decryptBlobStream,
    installShims,
    detectLegacyPlaintext,
    migrateLegacyData,
    collectEncryptedUserData,
    writeEncryptedUserData,
    wipeUserData
  };
});
