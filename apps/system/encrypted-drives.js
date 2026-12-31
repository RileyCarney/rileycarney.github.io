/* ==========================================================================
   apps/system/encrypted-drives.js
   User-created encrypted virtual drives stored in IndexedDB (carnsi_encrypted_drives_v1).
   - Uses RCVaultCore Vault v4 (ML-KEM-768 + Argon2id + HKDF-SHA256 + AES-256-GCM).
   - Keys stay strictly in memory while a drive is unlocked and are zeroed on
     lock, pagehide, or auth sign-out.
   - Zero external dependencies. UMD: window.RCEncryptedDrives / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const vc = (root && root.RCVaultCore) || (typeof require === 'function' ? require('./crypto/vault-core.js') : null);
  const rc = (root && root.RCCrypto) || (typeof require === 'function' ? require('./crypto/rccrypto.js') : null);
  const mlkemMod = (root && root.MLKEM) || (typeof require === 'function' ? (() => {
    try { return require('./crypto/mlkem.js'); } catch (_e) { return null; }
  })() : null);
  const kem = (mlkemMod && mlkemMod.MLKEM768) || (root && root.MLKEM768) || null;
  if (!vc || !rc || !kem) {
    throw new Error('RCVaultCore, RCCrypto, and MLKEM768 must load before encrypted-drives.js');
  }
  const api = factory(vc, rc, kem, root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCEncryptedDrives = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RCVaultCore, RCCrypto, MLKEM768, root) {
  'use strict';

  const DB_NAME = 'carnsi_encrypted_drives_v1';
  const DB_VERSION = 1;
  const DRIVES_STORE = 'drives';
  const FILES_STORE = 'files';
  const SENTINEL_PREFIX = 'carnsi-encrypted-drive-v1:';
  const MAX_DRIVE_NAME_LEN = 64;
  const MIN_PASSPHRASE_LEN = 6;
  const TEXT_EXT_RE = /\.(txt|md|markdown|json|js|mjs|cjs|ts|tsx|jsx|css|html|htm|xml|svg|csv|tsv|yml|yaml|toml|ini|conf|sh|bat|ps1|py|rs|go|c|h|cpp|java|sql|log)$/i;

  const _unlocked = new Map(); // driveId -> { ek, dk, pwBind, v4Context }
  let _storageOverride = null;
  let _sessionOverride = null;
  let _dbPromise = null;
  let _lifecycleBound = false;

  function makeErr(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function configure(deps) {
    _storageOverride = (deps && deps.storage) || null;
    _sessionOverride = (deps && deps.session !== undefined) ? deps.session : null;
  }

  function resetConfig() {
    lockAll();
    _storageOverride = null;
    _sessionOverride = null;
    resetDbConnection();
  }

  function getActiveUser() {
    const session = _sessionOverride !== null ? _sessionOverride : (root && root.RCSession) || null;
    if (!session || typeof session.getCurrentUser !== 'function') return null;
    try {
      const user = session.getCurrentUser();
      if (user && typeof user.username === 'string' && user.username.trim()) {
        return user;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function requireSignedIn() {
    const user = getActiveUser();
    if (!user) {
      throw makeErr(
        'AUTH_REQUIRED',
        'Sign in to access encrypted drives. Guests cannot create, unlock, or modify encrypted drives.'
      );
    }
    return user;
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

  function bindLifecycle() {
    if (_lifecycleBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    _lifecycleBound = true;
    window.addEventListener('pagehide', function () {
      lockAll();
    });
    window.addEventListener('carnsi:auth-changed', function () {
      lockAll();
      resetDbConnection();
    });
  }

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB request failed')); };
    });
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('IndexedDB transaction failed')); };
      tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')); };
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
        if (!db.objectStoreNames.contains(DRIVES_STORE)) {
          db.createObjectStore(DRIVES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(FILES_STORE)) {
          const store = db.createObjectStore(FILES_STORE, { keyPath: 'id' });
          store.createIndex('by_drive', 'driveId', { unique: false });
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
        reject(req.error || makeErr('INTERNAL_ERROR', 'Could not open encrypted drives database.'));
      };
    });
    return _dbPromise;
  }

  function getStore() {
    if (_storageOverride) return _storageOverride;
    return {
      async getDrive(id) {
        const db = await openDb();
        const tx = db.transaction(DRIVES_STORE, 'readonly');
        const res = await reqToPromise(tx.objectStore(DRIVES_STORE).get(id));
        await txDone(tx);
        return res || null;
      },
      async getAllDrives() {
        const db = await openDb();
        const tx = db.transaction(DRIVES_STORE, 'readonly');
        const res = await reqToPromise(tx.objectStore(DRIVES_STORE).getAll());
        await txDone(tx);
        return Array.isArray(res) ? res : [];
      },
      async putDrive(record) {
        const db = await openDb();
        const tx = db.transaction(DRIVES_STORE, 'readwrite');
        tx.objectStore(DRIVES_STORE).put(record);
        await txDone(tx);
      },
      async deleteDrive(id) {
        const db = await openDb();
        const tx = db.transaction([DRIVES_STORE, FILES_STORE], 'readwrite');
        tx.objectStore(DRIVES_STORE).delete(id);
        const filesStore = tx.objectStore(FILES_STORE);
        const idx = filesStore.index('by_drive');
        const keys = await reqToPromise(idx.getAllKeys(id));
        (keys || []).forEach(function (k) { filesStore.delete(k); });
        await txDone(tx);
      },
      async getFile(id) {
        const db = await openDb();
        const tx = db.transaction(FILES_STORE, 'readonly');
        const res = await reqToPromise(tx.objectStore(FILES_STORE).get(id));
        await txDone(tx);
        return res || null;
      },
      async listFilesByDrive(driveId) {
        const db = await openDb();
        const tx = db.transaction(FILES_STORE, 'readonly');
        const idx = tx.objectStore(FILES_STORE).index('by_drive');
        const res = await reqToPromise(idx.getAll(driveId));
        await txDone(tx);
        return Array.isArray(res) ? res : [];
      },
      async putFile(record) {
        const db = await openDb();
        const tx = db.transaction(FILES_STORE, 'readwrite');
        tx.objectStore(FILES_STORE).put(record);
        await txDone(tx);
      },
      async deleteFile(id) {
        const db = await openDb();
        const tx = db.transaction(FILES_STORE, 'readwrite');
        tx.objectStore(FILES_STORE).delete(id);
        await txDone(tx);
      }
    };
  }

  function sanitizeDrive(rec) {
    return {
      id: rec.id,
      name: rec.name,
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      folders: Array.isArray(rec.folders) ? rec.folders.slice().sort() : [],
      unlocked: _unlocked.has(rec.id)
    };
  }

  function normalizePath(rawPath) {
    const cleaned = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
    if (!cleaned) throw makeErr('INVALID_PARAMS', 'Path cannot be empty.');
    const parts = cleaned.split('/');
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i].trim();
      if (!seg || seg === '.' || seg === '..') {
        throw makeErr('INVALID_PARAMS', 'Invalid path segment: "' + parts[i] + '".');
      }
      parts[i] = seg;
    }
    return parts.join('/');
  }

  function dirnameOf(normPath) {
    const idx = normPath.lastIndexOf('/');
    return idx === -1 ? '' : normPath.slice(0, idx);
  }

  function basenameOf(normPath) {
    const idx = normPath.lastIndexOf('/');
    return idx === -1 ? normPath : normPath.slice(idx + 1);
  }

  function requireUnlocked(driveId) {
    const session = _unlocked.get(driveId);
    if (!session) {
      throw makeErr('VAULT_LOCKED', 'Drive is locked. Enter its passphrase to unlock.');
    }
    return session;
  }

  function zeroSession(session) {
    if (!session) return;
    try { if (session.ek && session.ek.fill) session.ek.fill(0); } catch (_e) { /* ignore */ }
    try { if (session.dk && session.dk.fill) session.dk.fill(0); } catch (_e) { /* ignore */ }
    try { if (session.pwBind && session.pwBind.fill) session.pwBind.fill(0); } catch (_e) { /* ignore */ }
  }

  function lockDrive(driveId) {
    const id = String(driveId || '');
    const session = _unlocked.get(id);
    if (session) {
      zeroSession(session);
      _unlocked.delete(id);
    }
  }

  function lockAll() {
    _unlocked.forEach(function (session) {
      zeroSession(session);
    });
    _unlocked.clear();
  }

  function isUnlocked(driveId) {
    return _unlocked.has(String(driveId || ''));
  }

  function isTextMimeOrName(mimeType, filePath) {
    const mt = String(mimeType || '').toLowerCase();
    if (mt.startsWith('text/') || mt === 'application/json' || mt === 'application/xml' || mt === 'image/svg+xml') {
      return true;
    }
    return TEXT_EXT_RE.test(filePath || '');
  }

  function fileRecordId(driveId, normPath) {
    return driveId + ':' + normPath;
  }

  function toUint8Array(content) {
    if (content instanceof Uint8Array) return content;
    if (content instanceof ArrayBuffer) return new Uint8Array(content);
    if (ArrayBuffer.isView(content)) {
      return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
    }
    return RCCrypto.utf8Encode(String(content == null ? '' : content));
  }

  async function createDrive(opts) {
    bindLifecycle();
    requireSignedIn();
    const options = opts && typeof opts === 'object' ? opts : {};
    const name = String(options.name || '').trim();
    const passphrase = String(options.passphrase || '');
    if (!name) throw makeErr('INVALID_PARAMS', 'Drive name is required.');
    if (name.length > MAX_DRIVE_NAME_LEN) {
      throw makeErr('INVALID_PARAMS', 'Drive name must be ' + MAX_DRIVE_NAME_LEN + ' characters or fewer.');
    }
    if (passphrase.length < MIN_PASSPHRASE_LEN) {
      throw makeErr('INVALID_PARAMS', 'Passphrase must be at least ' + MIN_PASSPHRASE_LEN + ' characters.');
    }

    const id = 'drv_' + RCCrypto.bytesToHex(RCCrypto.randomBytes(8));
    const { ek, dk } = MLKEM768.keyGen();
    const vaultParams = {
      password: passphrase,
      ek: ek,
      dk: dk,
      sentinel: SENTINEL_PREFIX + id,
      returnPwBind: true,
      version: 4,
      kdfOptions: { workerUrl: 'system/crypto/kdf-worker.js' }
    };
    if (options.argon2) {
      vaultParams.argon2 = options.argon2;
    }
    const created = await RCVaultCore.createVaultRecordAsync(vaultParams);
    const now = new Date().toISOString();
    const record = {
      id: id,
      name: name,
      createdAt: now,
      updatedAt: now,
      folders: [],
      vault: created.vault
    };

    await getStore().putDrive(record);
    const v = created.vault;
    _unlocked.set(id, {
      ek: ek,
      dk: dk,
      pwBind: created.pwBind,
      v4Context: {
        scheme: v.scheme,
        argon2: { m: v.argon2.m, t: v.argon2.t, p: v.argon2.p, v: v.argon2.v },
        saltB64: v.salt,
        saltLen: v.salt_len
      }
    });
    return sanitizeDrive(record);
  }

  async function listDrives() {
    bindLifecycle();
    if (!getActiveUser()) return [];
    const all = await getStore().getAllDrives();
    all.sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' });
    });
    return all.map(sanitizeDrive);
  }

  async function unlockDrive(driveId, passphrase) {
    bindLifecycle();
    requireSignedIn();
    const id = String(driveId || '');
    const pw = String(passphrase || '');
    if (!id) throw makeErr('INVALID_PARAMS', 'Drive ID is required.');
    const record = await getStore().getDrive(id);
    if (!record) throw makeErr('NOT_FOUND', 'Encrypted drive not found.');

    const unwrapped = await RCVaultCore.verifyAndUnwrapVaultAsync({
      vault: record.vault,
      password: pw,
      sentinel: SENTINEL_PREFIX + id,
      kdfOptions: { workerUrl: 'system/crypto/kdf-worker.js' }
    });

    lockDrive(id);
    _unlocked.set(id, {
      ek: unwrapped.ek,
      dk: unwrapped.dk,
      pwBind: unwrapped.pwBind || null,
      v4Context: unwrapped.v4Context || null
    });
    return sanitizeDrive(record);
  }

  async function deleteDrive(driveId) {
    requireSignedIn();
    const id = String(driveId || '');
    lockDrive(id);
    await getStore().deleteDrive(id);
    return { deleted: true, id: id };
  }

  async function createFolder(driveId, folderPath) {
    requireSignedIn();
    const id = String(driveId || '');
    requireUnlocked(id);
    const norm = normalizePath(folderPath);
    const store = getStore();
    const record = await store.getDrive(id);
    if (!record) throw makeErr('NOT_FOUND', 'Encrypted drive not found.');

    const set = new Set(Array.isArray(record.folders) ? record.folders : []);
    const parts = norm.split('/');
    let cur = '';
    for (let i = 0; i < parts.length; i++) {
      cur = cur ? cur + '/' + parts[i] : parts[i];
      set.add(cur);
    }
    record.folders = Array.from(set).sort();
    record.updatedAt = new Date().toISOString();
    await store.putDrive(record);
    return { driveId: id, path: norm, folders: record.folders.slice() };
  }

  async function putFile(driveId, filePath, content, mimeType) {
    requireSignedIn();
    const id = String(driveId || '');
    const session = requireUnlocked(id);
    const norm = normalizePath(filePath);
    const bytes = toUint8Array(content);
    const mt = String(mimeType || (isTextMimeOrName('', norm) ? 'text/plain' : 'application/octet-stream'));
    const store = getStore();
    const drive = await store.getDrive(id);
    if (!drive) throw makeErr('NOT_FOUND', 'Encrypted drive not found.');

    const parentDir = dirnameOf(norm);
    if (parentDir) {
      await createFolder(id, parentDir);
    }

    const aad = 'drive:' + id + ':' + norm;
    const envelope = RCVaultCore.encryptChunkedBytes(session, bytes, aad);
    const now = new Date().toISOString();
    const fileRec = {
      id: fileRecordId(id, norm),
      driveId: id,
      path: norm,
      size: bytes.byteLength,
      mimeType: mt,
      updatedAt: now,
      envelope: envelope
    };
    await store.putFile(fileRec);
    return {
      path: norm,
      name: basenameOf(norm),
      dir: parentDir,
      size: bytes.byteLength,
      mimeType: mt,
      updatedAt: now
    };
  }

  async function listFiles(driveId) {
    requireSignedIn();
    const id = String(driveId || '');
    requireUnlocked(id);
    const raw = await getStore().listFilesByDrive(id);
    return raw.map(function (f) {
      return {
        path: f.path,
        name: basenameOf(f.path),
        dir: dirnameOf(f.path),
        size: f.size,
        mimeType: f.mimeType || 'application/octet-stream',
        updatedAt: f.updatedAt || null
      };
    }).sort(function (a, b) {
      return a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });
    });
  }

  async function readFile(driveId, filePath) {
    requireSignedIn();
    const id = String(driveId || '');
    const session = requireUnlocked(id);
    const norm = normalizePath(filePath);
    const rec = await getStore().getFile(fileRecordId(id, norm));
    if (!rec) throw makeErr('NOT_FOUND', 'File not found: ' + norm);
    const aad = 'drive:' + id + ':' + norm;
    const bytes = RCVaultCore.decryptChunkedBytes(session, rec.envelope, aad);
    const isText = isTextMimeOrName(rec.mimeType, norm);
    return {
      path: rec.path,
      name: basenameOf(rec.path),
      size: bytes.byteLength,
      mimeType: rec.mimeType || 'application/octet-stream',
      updatedAt: rec.updatedAt || null,
      bytes: bytes,
      text: isText ? RCCrypto.utf8Decode(bytes) : null
    };
  }

  async function deleteFile(driveId, filePath) {
    requireSignedIn();
    const id = String(driveId || '');
    requireUnlocked(id);
    const norm = normalizePath(filePath);
    await getStore().deleteFile(fileRecordId(id, norm));
    return { deleted: true, path: norm };
  }

  return Object.freeze({
    DB_NAME,
    configure,
    resetConfig,
    normalizePath,
    createDrive,
    listDrives,
    unlockDrive,
    lockDrive,
    lockAll,
    isUnlocked,
    deleteDrive,
    createFolder,
    putFile,
    listFiles,
    readFile,
    deleteFile
  });
});
