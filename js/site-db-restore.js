/* ==========================================================================
   js/site-db-restore.js
   Zero-dependency ZIP builder (STORE + CRC-32) and browser database
   snapshot / auto-restore helper for carn.si "Export Site" downloads.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSiteDbTransfer = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var RESTORED_MARKER_KEY = 'carnsi_site_db_restored_id';
  var EXCLUDED_IDB_NAMES = {
    'carnsi-site-cache': true
  };
  var FORBIDDEN_KEYS = {
    '__proto__': true,
    'constructor': true,
    'prototype': true
  };

  var TYPED_ARRAY_CTORS = {
    Int8Array: typeof Int8Array !== 'undefined' ? Int8Array : null,
    Uint8ClampedArray: typeof Uint8ClampedArray !== 'undefined' ? Uint8ClampedArray : null,
    Int16Array: typeof Int16Array !== 'undefined' ? Int16Array : null,
    Uint16Array: typeof Uint16Array !== 'undefined' ? Uint16Array : null,
    Int32Array: typeof Int32Array !== 'undefined' ? Int32Array : null,
    Uint32Array: typeof Uint32Array !== 'undefined' ? Uint32Array : null,
    Float32Array: typeof Float32Array !== 'undefined' ? Float32Array : null,
    Float64Array: typeof Float64Array !== 'undefined' ? Float64Array : null,
    BigInt64Array: typeof BigInt64Array !== 'undefined' ? BigInt64Array : null,
    BigUint64Array: typeof BigUint64Array !== 'undefined' ? BigUint64Array : null
  };

  /* ------------------------------- CRC-32 -------------------------------- */

  var crcTable = null;

  function getCrcTable() {
    if (crcTable) return crcTable;
    crcTable = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[i] = c >>> 0;
    }
    return crcTable;
  }

  function crc32(bytes) {
    var view = toUint8Array(bytes);
    var table = getCrcTable();
    var c = 0xffffffff;
    for (var i = 0; i < view.length; i++) {
      c = table[(c ^ view[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof data === 'string') {
      return encodeUtf8(data);
    }
    return new Uint8Array(0);
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str));
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(String(str), 'utf8'));
    }
    var s = unescape(encodeURIComponent(String(str)));
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /* ----------------------------- ZIP Builder ----------------------------- */

  function getDosDateTime(date) {
    var d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    var year = Math.max(1980, Math.min(2107, d.getFullYear()));
    var dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >>> 1);
    return { dosDate: dosDate & 0xffff, dosTime: dosTime & 0xffff };
  }

  function sanitizeZipPath(rawPath) {
    return String(rawPath || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
  }

  function buildZipParts(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var parts = [];
    var centralParts = [];
    var offset = 0;
    var centralSize = 0;
    var now = getDosDateTime(new Date());
    var count = 0;

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry || !entry.path) continue;
      var cleanPath = sanitizeZipPath(entry.path);
      if (!cleanPath || cleanPath.endsWith('/')) continue;

      var nameBytes = encodeUtf8(cleanPath);
      var dataBytes = toUint8Array(entry.data);
      var crc = crc32(dataBytes);
      var size = dataBytes.byteLength;
      var dt = entry.date ? getDosDateTime(entry.date) : now;

      // Local file header (30 bytes + name)
      var lh = new Uint8Array(30 + nameBytes.length);
      var ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true); // Local file header signature
      ldv.setUint16(4, 20, true);         // Version needed to extract (2.0)
      ldv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      ldv.setUint16(8, 0, true);          // Compression method: STORE (0)
      ldv.setUint16(10, dt.dosTime, true);
      ldv.setUint16(12, dt.dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, size, true);      // Compressed size
      ldv.setUint32(22, size, true);      // Uncompressed size
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);         // Extra field length
      lh.set(nameBytes, 30);

      parts.push(lh);
      if (size > 0) parts.push(dataBytes);

      // Central directory header (46 bytes + name)
      var cd = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true); // Central directory signature
      cdv.setUint16(4, 20, true);         // Version made by
      cdv.setUint16(6, 20, true);         // Version needed
      cdv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
      cdv.setUint16(10, 0, true);         // Compression method: STORE
      cdv.setUint16(12, dt.dosTime, true);
      cdv.setUint16(14, dt.dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, size, true);
      cdv.setUint32(24, size, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);         // Extra field length
      cdv.setUint16(32, 0, true);         // File comment length
      cdv.setUint16(34, 0, true);         // Disk number start
      cdv.setUint16(36, 0, true);         // Internal file attributes
      cdv.setUint32(38, 0, true);         // External file attributes
      cdv.setUint32(42, offset, true);    // Relative offset of local header
      cd.set(nameBytes, 46);

      centralParts.push(cd);
      offset += lh.length + size;
      centralSize += cd.length;
      count++;
    }

    for (var j = 0; j < centralParts.length; j++) {
      parts.push(centralParts[j]);
    }

    // End of central directory record (22 bytes)
    var eocd = new Uint8Array(22);
    var edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);            // Disk number
    edv.setUint16(6, 0, true);            // Disk with central dir
    edv.setUint16(8, count, true);        // Entries on this disk
    edv.setUint16(10, count, true);       // Total entries
    edv.setUint32(12, centralSize, true); // Size of central dir
    edv.setUint32(16, offset, true);      // Offset of central dir
    edv.setUint16(20, 0, true);           // Comment length
    parts.push(eocd);

    return parts;
  }

  function buildZip(entries) {
    var parts = buildZipParts(entries);
    var total = 0;
    for (var i = 0; i < parts.length; i++) total += parts[i].byteLength;
    var out = new Uint8Array(total);
    var pos = 0;
    for (var j = 0; j < parts.length; j++) {
      out.set(parts[j], pos);
      pos += parts[j].byteLength;
    }
    return out;
  }

  /* ----------------------- Base64 & Serialization ------------------------ */

  function bytesToBase64(bytes) {
    var view = toUint8Array(bytes);
    if (view.length === 0) return '';
    if (typeof Buffer !== 'undefined' && typeof btoa !== 'function') {
      return Buffer.from(view).toString('base64');
    }
    var chunkSize = 0x8000;
    var binary = '';
    for (var i = 0; i < view.length; i += chunkSize) {
      var slice = view.subarray(i, Math.min(i + chunkSize, view.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    if (typeof btoa === 'function') {
      return btoa(binary);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(view).toString('base64');
    }
    throw new Error('Base64 encoding is not available');
  }

  function base64ToBytes(b64) {
    if (!b64 || typeof b64 !== 'string') return new Uint8Array(0);
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
      var buf = Buffer.from(b64, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
    }
    if (typeof atob === 'function') {
      var binary = atob(b64);
      var out = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      var buf2 = Buffer.from(b64, 'base64');
      return new Uint8Array(buf2.buffer, buf2.byteOffset, buf2.byteLength).slice();
    }
    throw new Error('Base64 decoding is not available');
  }

  function isPlainObject(v) {
    if (!v || typeof v !== 'object') return false;
    var proto = Object.getPrototypeOf(v);
    return proto === null || proto === Object.prototype || Object.getPrototypeOf(proto) === null;
  }

  function serializeValue(val) {
    if (val === null || val === undefined) return Promise.resolve(val);
    var t = typeof val;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      return Promise.resolve(val);
    }
    if (val instanceof Date) {
      return Promise.resolve({ __rc_ser: 'date', v: val.getTime() });
    }
    if (val instanceof Uint8Array) {
      return Promise.resolve({ __rc_ser: 'u8', b: bytesToBase64(val) });
    }
    if (val instanceof ArrayBuffer) {
      return Promise.resolve({ __rc_ser: 'ab', b: bytesToBase64(new Uint8Array(val)) });
    }
    if (ArrayBuffer.isView(val)) {
      var ctorName = val.constructor && val.constructor.name ? val.constructor.name : 'Uint8Array';
      var u8 = new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
      if (ctorName === 'Uint8Array') {
        return Promise.resolve({ __rc_ser: 'u8', b: bytesToBase64(u8) });
      }
      return Promise.resolve({ __rc_ser: 'ta', ctor: ctorName, b: bytesToBase64(u8) });
    }
    if (typeof File !== 'undefined' && val instanceof File) {
      return val.arrayBuffer().then(function (ab) {
        return {
          __rc_ser: 'file',
          name: val.name,
          type: val.type || '',
          lastModified: val.lastModified || 0,
          b: bytesToBase64(new Uint8Array(ab))
        };
      });
    }
    if (typeof Blob !== 'undefined' && val instanceof Blob) {
      return val.arrayBuffer().then(function (ab) {
        return {
          __rc_ser: 'blob',
          type: val.type || '',
          b: bytesToBase64(new Uint8Array(ab))
        };
      });
    }
    if (val instanceof Map) {
      var mapEntries = [];
      var mapChain = Promise.resolve();
      val.forEach(function (v, k) {
        mapChain = mapChain.then(function () {
          return Promise.all([serializeValue(k), serializeValue(v)]).then(function (pair) {
            mapEntries.push(pair);
          });
        });
      });
      return mapChain.then(function () {
        return { __rc_ser: 'map', entries: mapEntries };
      });
    }
    if (val instanceof Set) {
      var setItems = [];
      var setChain = Promise.resolve();
      val.forEach(function (v) {
        setChain = setChain.then(function () {
          return serializeValue(v).then(function (sv) {
            setItems.push(sv);
          });
        });
      });
      return setChain.then(function () {
        return { __rc_ser: 'set', values: setItems };
      });
    }
    if (Array.isArray(val)) {
      return Promise.all(val.map(serializeValue));
    }
    if (isPlainObject(val)) {
      var keys = Object.keys(val);
      var out = {};
      return Promise.all(
        keys.map(function (k) {
          if (FORBIDDEN_KEYS[k]) return null;
          return serializeValue(val[k]).then(function (sv) {
            out[k] = sv;
          });
        })
      ).then(function () {
        return out;
      });
    }
    return Promise.resolve(val);
  }

  function deserializeValue(val) {
    if (val === null || val === undefined) return val;
    if (typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      return val.map(deserializeValue);
    }
    if (!isPlainObject(val)) return val;

    var tag = val.__rc_ser;
    if (tag === 'date') {
      return new Date(val.v);
    }
    if (tag === 'u8') {
      return base64ToBytes(val.b);
    }
    if (tag === 'ab') {
      var abBytes = base64ToBytes(val.b);
      return abBytes.buffer.slice(abBytes.byteOffset, abBytes.byteOffset + abBytes.byteLength);
    }
    if (tag === 'ta') {
      var taBytes = base64ToBytes(val.b);
      var Ctor = TYPED_ARRAY_CTORS[val.ctor];
      if (!Ctor) return taBytes;
      var aligned = taBytes.buffer.slice(taBytes.byteOffset, taBytes.byteOffset + taBytes.byteLength);
      return new Ctor(aligned);
    }
    if (tag === 'blob') {
      var blobBytes = base64ToBytes(val.b);
      if (typeof Blob !== 'undefined') {
        return new Blob([blobBytes], { type: val.type || '' });
      }
      return blobBytes;
    }
    if (tag === 'file') {
      var fileBytes = base64ToBytes(val.b);
      if (typeof File !== 'undefined') {
        return new File([fileBytes], val.name || 'file', {
          type: val.type || '',
          lastModified: val.lastModified || 0
        });
      }
      if (typeof Blob !== 'undefined') {
        return new Blob([fileBytes], { type: val.type || '' });
      }
      return fileBytes;
    }
    if (tag === 'map') {
      var m = new Map();
      var entries = Array.isArray(val.entries) ? val.entries : [];
      for (var i = 0; i < entries.length; i++) {
        var pair = entries[i];
        if (Array.isArray(pair) && pair.length >= 2) {
          m.set(deserializeValue(pair[0]), deserializeValue(pair[1]));
        }
      }
      return m;
    }
    if (tag === 'set') {
      var s = new Set();
      var vals = Array.isArray(val.values) ? val.values : [];
      for (var j = 0; j < vals.length; j++) {
        s.add(deserializeValue(vals[j]));
      }
      return s;
    }

    var out = {};
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (FORBIDDEN_KEYS[key]) continue;
      out[key] = deserializeValue(val[key]);
    }
    return out;
  }

  /* ----------------------- Raw Storage Resolution ------------------------ */

  function resolveRawStorage(options) {
    if (options && options.rawStorage) return options.rawStorage;
    if (root && root.RCSecureStore && typeof root.RCSecureStore.getRawLocalStorage === 'function') {
      try {
        var raw = root.RCSecureStore.getRawLocalStorage();
        if (raw) return raw;
      } catch (_e) { /* fall back */ }
    }
    if (root && root.localStorage) return root.localStorage;
    return null;
  }

  function listRawStorageKeys(rawStorage) {
    if (!rawStorage) return [];
    if (typeof rawStorage.keys === 'function') {
      try { return rawStorage.keys(); } catch (_e) { return []; }
    }
    var keys = [];
    try {
      var len = Number(rawStorage.length) || 0;
      for (var i = 0; i < len; i++) {
        var k = rawStorage.key(i);
        if (k != null) keys.push(k);
      }
    } catch (_e) { /* ignore */ }
    return keys;
  }

  function resolveRawIdb(options) {
    if (options && options.rawIdb) return options.rawIdb;
    if (root && root.RCSecureStore && typeof root.RCSecureStore.getRawIdb === 'function') {
      try {
        var raw = root.RCSecureStore.getRawIdb();
        if (raw && typeof raw.open === 'function') return raw;
      } catch (_e) { /* fall back */ }
    }
    if (root && root.indexedDB && typeof root.indexedDB.open === 'function') {
      return {
        open: root.indexedDB.open.bind(root.indexedDB),
        deleteDatabase: typeof root.indexedDB.deleteDatabase === 'function'
          ? root.indexedDB.deleteDatabase.bind(root.indexedDB)
          : null,
        databases: typeof root.indexedDB.databases === 'function'
          ? root.indexedDB.databases.bind(root.indexedDB)
          : null
      };
    }
    return null;
  }

  function getFallbackDbNames(rawStorage) {
    var names = {};
    var known = [];
    if (root && root.RCProtectedApps && Array.isArray(root.RCProtectedApps.PROTECTED_IDB_NAMES)) {
      known = known.concat(root.RCProtectedApps.PROTECTED_IDB_NAMES);
    }
    if (known.indexOf('carnsi_virtual_files_v1') === -1) {
      known.push('carnsi_virtual_files_v1');
    }
    for (var i = 0; i < known.length; i++) {
      names[known[i]] = true;
    }

    // Add per-user namespaced DBs from carnsi_profiles_v1 when available
    if (rawStorage) {
      try {
        var profileKey = (root && root.RCProtectedApps && root.RCProtectedApps.PROFILE_REGISTRY_KEY) || 'carnsi_profiles_v1';
        var rawProfiles = rawStorage.getItem(profileKey);
        if (rawProfiles) {
          var parsed = JSON.parse(rawProfiles);
          var profiles = Array.isArray(parsed)
            ? parsed
            : (parsed && Array.isArray(parsed.profiles) ? parsed.profiles : []);
          for (var p = 0; p < profiles.length; p++) {
            var uid = profiles[p] && (profiles[p].userId || profiles[p].id);
            if (!uid || typeof uid !== 'string') continue;
            for (var j = 0; j < known.length; j++) {
              names['u:' + uid + ':' + known[j]] = true;
            }
          }
        }
      } catch (_e) { /* ignore malformed profile registry */ }
    }

    return Object.keys(names);
  }

  function listIdbNames(rawIdb, rawStorage) {
    if (!rawIdb) return Promise.resolve([]);
    if (typeof rawIdb.databases === 'function') {
      return Promise.resolve()
        .then(function () { return rawIdb.databases(); })
        .then(function (list) {
          if (!Array.isArray(list) || list.length === 0) {
            return getFallbackDbNames(rawStorage);
          }
          var out = [];
          for (var i = 0; i < list.length; i++) {
            var name = list[i] && list[i].name;
            if (name && typeof name === 'string') out.push(name);
          }
          return out;
        })
        .catch(function () {
          return getFallbackDbNames(rawStorage);
        });
    }
    return Promise.resolve(getFallbackDbNames(rawStorage));
  }

  function readSingleIdbDatabase(rawIdb, name) {
    return new Promise(function (resolve) {
      var req;
      try {
        req = rawIdb.open(name);
      } catch (_e) {
        resolve(null);
        return;
      }
      req.onerror = function () { resolve(null); };
      req.onsuccess = function () {
        var db = req.result;
        if (!db || !db.objectStoreNames || db.objectStoreNames.length === 0) {
          try { if (db) db.close(); } catch (_e) { /* ignore */ }
          resolve(null);
          return;
        }
        var version = Math.max(1, Number(db.version) || 1);
        var storeNames = Array.from(db.objectStoreNames);
        var rawStores = [];
        var idx = 0;

        function nextStore() {
          if (idx >= storeNames.length) {
            try { db.close(); } catch (_e) { /* ignore */ }
            // Serialize asynchronously AFTER all IDB transactions have finished
            Promise.all(
              rawStores.map(function (st) {
                return Promise.all(
                  st.rawRecords.map(function (rec) {
                    return serializeValue(rec.value).then(function (sv) {
                      if (rec.key === undefined) return { value: sv };
                      return { key: rec.key, value: sv };
                    });
                  })
                ).then(function (records) {
                  return { schema: st.schema, records: records };
                });
              })
            )
              .then(function (stores) {
                resolve({ version: version, stores: stores });
              })
              .catch(function () {
                resolve(null);
              });
            return;
          }

          var sn = storeNames[idx++];
          try {
            var tx = db.transaction(sn, 'readonly');
            var os = tx.objectStore(sn);
            var hasInlineKey = os.keyPath !== null && os.keyPath !== undefined;
            var indexes = [];
            if (os.indexNames) {
              var ixNames = Array.from(os.indexNames);
              for (var j = 0; j < ixNames.length; j++) {
                try {
                  var ix = os.index(ixNames[j]);
                  indexes.push({
                    name: ixNames[j],
                    keyPath: ix.keyPath,
                    unique: Boolean(ix.unique),
                    multiEntry: Boolean(ix.multiEntry)
                  });
                } catch (_e) { /* skip unreadable index */ }
              }
            }
            var schema = {
              name: sn,
              keyPath: hasInlineKey ? os.keyPath : null,
              autoIncrement: Boolean(os.autoIncrement),
              indexes: indexes
            };
            var rawRecords = [];
            var cr = os.openCursor();
            cr.onsuccess = function () {
              var cur = cr.result;
              if (!cur) {
                return;
              }
              rawRecords.push({
                key: hasInlineKey ? undefined : cur.key,
                value: cur.value
              });
              cur.continue();
            };
            cr.onerror = function () { /* tx.oncomplete or onerror will advance */ };
            tx.oncomplete = function () {
              rawStores.push({ schema: schema, rawRecords: rawRecords });
              nextStore();
            };
            tx.onerror = function () { nextStore(); };
            tx.onabort = function () { nextStore(); };
          } catch (_e) {
            nextStore();
          }
        }

        nextStore();
      };
    });
  }

  function generateSnapshotId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'snap-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  /* -------------------------- Capture & Restore -------------------------- */

  function captureBrowserDatabases(options) {
    var opts = options || {};
    var rawStorage = resolveRawStorage(opts);
    var rawIdb = resolveRawIdb(opts);
    var lsOut = {};

    var lsKeys = listRawStorageKeys(rawStorage);
    for (var i = 0; i < lsKeys.length; i++) {
      var k = lsKeys[i];
      if (k === RESTORED_MARKER_KEY) continue;
      try {
        var val = rawStorage.getItem(k);
        if (val !== null && val !== undefined) {
          lsOut[k] = String(val);
        }
      } catch (_e) { /* ignore unreadable key */ }
    }

    var idbOut = {};
    return listIdbNames(rawIdb, rawStorage)
      .then(function (dbNames) {
        var chain = Promise.resolve();
        dbNames.forEach(function (name) {
          if (!name || EXCLUDED_IDB_NAMES[name]) return;
          chain = chain.then(function () {
            return readSingleIdbDatabase(rawIdb, name).then(function (dump) {
              if (dump) {
                idbOut[name] = dump;
              }
            });
          });
        });
        return chain;
      })
      .then(function () {
        var sourceOrigin = (root && root.location && root.location.origin) ? root.location.origin : '';
        return {
          format: 'carnsi-site-db-snapshot',
          schemaVersion: 1,
          snapshotId: opts.snapshotId || generateSnapshotId(),
          exportedAt: new Date().toISOString(),
          sourceOrigin: sourceOrigin,
          localStorage: lsOut,
          indexedDB: idbOut
        };
      });
  }

  function restoreSingleIdbDatabase(rawIdb, name, dump) {
    if (!rawIdb || !dump || !Array.isArray(dump.stores)) {
      return Promise.resolve();
    }
    var dbVersion = Math.max(1, Number(dump.version) || 1);

    var deletePromise = (typeof rawIdb.deleteDatabase === 'function')
      ? new Promise(function (resolve) {
          try {
            var dr = rawIdb.deleteDatabase(name);
            dr.onsuccess = function () { resolve(); };
            dr.onerror = function () { resolve(); };
            dr.onblocked = function () { resolve(); };
          } catch (_e) {
            resolve();
          }
        })
      : Promise.resolve();

    return deletePromise.then(function () {
      return new Promise(function (resolve, reject) {
        var req;
        try {
          req = rawIdb.open(name, dbVersion);
        } catch (err) {
          reject(err);
          return;
        }
        req.onupgradeneeded = function () {
          var db = req.result;
          for (var i = 0; i < dump.stores.length; i++) {
            var st = dump.stores[i];
            if (!st || !st.schema || typeof st.schema.name !== 'string' || !st.schema.name) continue;
            if (!db.objectStoreNames.contains(st.schema.name)) {
              var createOpts = { autoIncrement: Boolean(st.schema.autoIncrement) };
              if (st.schema.keyPath !== null && st.schema.keyPath !== undefined) {
                createOpts.keyPath = st.schema.keyPath;
              }
              var os = db.createObjectStore(st.schema.name, createOpts);
              var indexes = Array.isArray(st.schema.indexes) ? st.schema.indexes : [];
              for (var j = 0; j < indexes.length; j++) {
                var ix = indexes[j];
                if (!ix || typeof ix.name !== 'string' || !ix.name) continue;
                try {
                  os.createIndex(ix.name, ix.keyPath, {
                    unique: Boolean(ix.unique),
                    multiEntry: Boolean(ix.multiEntry)
                  });
                } catch (_e) { /* skip invalid index */ }
              }
            }
          }
        };
        req.onerror = function () {
          reject(req.error || new Error('Failed to restore IndexedDB: ' + name));
        };
        req.onsuccess = function () {
          var db = req.result;
          var idx = 0;

          function finish() {
            try { db.close(); } catch (_e) { /* ignore */ }
            resolve();
          }

          function nextStore() {
            if (idx >= dump.stores.length) {
              finish();
              return;
            }
            var st = dump.stores[idx++];
            if (!st || !st.schema || !st.schema.name || !db.objectStoreNames.contains(st.schema.name)) {
              nextStore();
              return;
            }
            var records = Array.isArray(st.records) ? st.records : [];
            if (records.length === 0) {
              nextStore();
              return;
            }
            try {
              var tx = db.transaction(st.schema.name, 'readwrite');
              var os = tx.objectStore(st.schema.name);
              var hasInlineKey = st.schema.keyPath !== null && st.schema.keyPath !== undefined;
              for (var r = 0; r < records.length; r++) {
                var rec = records[r];
                var decoded = deserializeValue(rec.value);
                if (hasInlineKey) {
                  os.put(decoded);
                } else {
                  os.put(decoded, rec.key);
                }
              }
              tx.oncomplete = function () { nextStore(); };
              tx.onerror = function () { nextStore(); };
              tx.onabort = function () { nextStore(); };
            } catch (_e) {
              nextStore();
            }
          }

          nextStore();
        };
      });
    });
  }

  function restoreBrowserDatabases(snapshot, options) {
    if (!snapshot || typeof snapshot !== 'object' || snapshot.format !== 'carnsi-site-db-snapshot') {
      return { skipped: true, promise: Promise.resolve({ skipped: true }) };
    }
    var opts = options || {};
    var rawStorage = resolveRawStorage(opts);
    var rawIdb = resolveRawIdb(opts);
    var snapshotId = snapshot.snapshotId || '';

    if (rawStorage && snapshotId) {
      try {
        if (rawStorage.getItem(RESTORED_MARKER_KEY) === snapshotId) {
          return { skipped: true, promise: Promise.resolve({ skipped: true }) };
        }
      } catch (_e) { /* continue */ }
    }

    // Write localStorage synchronously so scripts reading it on load see restored values immediately.
    var lsData = (snapshot.localStorage && typeof snapshot.localStorage === 'object')
      ? snapshot.localStorage
      : {};
    var lsKeys = Object.keys(lsData);
    if (rawStorage) {
      for (var i = 0; i < lsKeys.length; i++) {
        var key = lsKeys[i];
        if (key === RESTORED_MARKER_KEY || FORBIDDEN_KEYS[key]) continue;
        try {
          rawStorage.setItem(key, String(lsData[key]));
        } catch (_e) { /* ignore quota errors */ }
      }
    }

    var idbData = (snapshot.indexedDB && typeof snapshot.indexedDB === 'object')
      ? snapshot.indexedDB
      : {};
    var dbNames = Object.keys(idbData).filter(function (n) {
      return n && !EXCLUDED_IDB_NAMES[n];
    });

    var restoredDbs = 0;
    var promise = Promise.resolve();
    if (rawIdb && dbNames.length > 0) {
      dbNames.forEach(function (name) {
        promise = promise.then(function () {
          return restoreSingleIdbDatabase(rawIdb, name, idbData[name])
            .then(function () { restoredDbs++; })
            .catch(function () { /* continue restoring other DBs */ });
        });
      });
    }

    promise = promise.then(function () {
      if (rawStorage && snapshotId) {
        try { rawStorage.setItem(RESTORED_MARKER_KEY, snapshotId); } catch (_e) { /* ignore */ }
      }
      return {
        skipped: false,
        restoredLocalStorageKeys: lsKeys.length,
        restoredIndexedDbs: restoredDbs
      };
    });

    return { skipped: false, promise: promise };
  }

  /* --------------------- Snapshot Script & HTML Hook --------------------- */

  function buildSnapshotScript(snapshot) {
    var json = JSON.stringify(snapshot || {})
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return 'window.__CARNSI_SITE_DB_SNAPSHOT__ = ' + json + ';\n';
  }

  function injectDbRestoreIntoHtml(html, relativePrefix) {
    if (typeof html !== 'string' || !html) return html;
    var prefix = relativePrefix || '';
    var snapshotTag = '<script src="' + prefix + 'site-db-snapshot.js" defer></script>';
    var restoreTag = '<script src="' + prefix + 'js/site-db-restore.js" defer></script>';

    var tags = [];
    if (!/site-db-snapshot\.js/i.test(html)) {
      tags.push(snapshotTag);
    }
    if (!/site-db-restore\.js/i.test(html)) {
      tags.push(restoreTag);
    }
    if (tags.length === 0) return html;

    var block = tags.join('\n  ') + '\n  ';
    if (/<script\b/i.test(html)) {
      return html.replace(/<script\b/i, block + '<script');
    }
    if (/<\/body\s*>/i.test(html)) {
      return html.replace(/<\/body\s*>/i, '  ' + tags.join('\n  ') + '\n</body>');
    }
    return html + '\n' + tags.join('\n') + '\n';
  }

  /* ---------------------------- Auto-Restore ----------------------------- */

  if (
    typeof window !== 'undefined' &&
    window.self === window.top &&
    window.__CARNSI_SITE_DB_SNAPSHOT__
  ) {
    var res = restoreBrowserDatabases(window.__CARNSI_SITE_DB_SNAPSHOT__);
    window.__CARNSI_DB_RESTORE_PROMISE__ = res.promise;
  }

  return {
    RESTORED_MARKER_KEY: RESTORED_MARKER_KEY,
    EXCLUDED_IDB_NAMES: EXCLUDED_IDB_NAMES,
    crc32: crc32,
    buildZipParts: buildZipParts,
    buildZip: buildZip,
    bytesToBase64: bytesToBase64,
    base64ToBytes: base64ToBytes,
    serializeValue: serializeValue,
    deserializeValue: deserializeValue,
    captureBrowserDatabases: captureBrowserDatabases,
    restoreBrowserDatabases: restoreBrowserDatabases,
    buildSnapshotScript: buildSnapshotScript,
    injectDbRestoreIntoHtml: injectDbRestoreIntoHtml
  };
});
