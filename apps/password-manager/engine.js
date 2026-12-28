/* ==========================================================================
   apps/password-manager/engine.js
   Client-side encrypted password manager engine backed by RCVaultCore v4:
     ML-KEM-768 + Argon2id (128 MiB, t=3, p=1, 32-byte salt)
     + HKDF-SHA256 + AES-256-GCM.
   UMD: window.RCPasswordEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCPasswordEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  const RCCrypto = (root && root.RCCrypto) || (typeof require === 'function' ? require('../system/crypto/rccrypto.js') : null);
  const MLKEM = (root && root.MLKEM) || (typeof require === 'function' ? require('../system/crypto/mlkem.js') : null);
  const MLKEM768 = (MLKEM && MLKEM.MLKEM768) || (root && root.MLKEM768) || null;
  const RCVaultCore = (root && root.RCVaultCore) || (typeof require === 'function' ? require('../system/crypto/vault-core.js') : null);

  if (!RCCrypto) throw new Error('RCCrypto must be loaded before engine.js');
  if (!MLKEM768) throw new Error('MLKEM768 (mlkem.js) must be loaded before engine.js');
  if (!RCVaultCore) throw new Error('RCVaultCore must be loaded before engine.js');

  const STORAGE_KEYS = Object.freeze({
    VAULT: 'rcpw_v1_vault',
    DATA: 'rcpw_v1_data'
  });
  const SENTINEL = 'RCPW_VAULT_V1_OK';
  const DEFAULT_WORKER_URL = '../system/crypto/kdf-worker.js';
  const MIN_PASSPHRASE_LEN = 8;
  const MAX_GROUP_NAME_LEN = 60;

  const CHAR_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const CHAR_LOWER = 'abcdefghijkmnopqrstuvwxyz';
  const CHAR_DIGIT = '23456789';
  const CHAR_SYMBOL = '!@#$%^&*-_=+?.';
  const CHAR_ALL = CHAR_UPPER + CHAR_LOWER + CHAR_DIGIT + CHAR_SYMBOL;

  function randomBytes(len) {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const out = new Uint8Array(len);
      globalThis.crypto.getRandomValues(out);
      return out;
    }
    if (typeof require === 'function') {
      const nodeCrypto = require('node:crypto');
      return new Uint8Array(nodeCrypto.randomBytes(len));
    }
    throw new Error('No cryptographically secure random generator available.');
  }

  function randomInt(max) {
    if (!Number.isInteger(max) || max <= 0 || max > 256) {
      throw new Error('randomInt bound must be between 1 and 256.');
    }
    const limit = Math.floor(256 / max) * max;
    while (true) {
      const b = randomBytes(1)[0];
      if (b < limit) return b % max;
    }
  }

  function generatePassword(length) {
    const rawLen = Number(length);
    const len = Number.isFinite(rawLen) ? Math.max(8, Math.min(128, Math.floor(rawLen))) : 20;
    const chars = [
      CHAR_UPPER[randomInt(CHAR_UPPER.length)],
      CHAR_LOWER[randomInt(CHAR_LOWER.length)],
      CHAR_DIGIT[randomInt(CHAR_DIGIT.length)],
      CHAR_SYMBOL[randomInt(CHAR_SYMBOL.length)]
    ];
    while (chars.length < len) {
      chars.push(CHAR_ALL[randomInt(CHAR_ALL.length)]);
    }
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    return chars.join('');
  }

  function makeId(prefix) {
    return prefix + '_' + RCCrypto.bytesToHex(randomBytes(8));
  }

  function cloneGroup(g) {
    return {
      id: g.id,
      name: g.name,
      createdAt: g.createdAt
    };
  }

  function cloneEntry(e) {
    return {
      id: e.id,
      title: e.title,
      username: e.username,
      password: e.password,
      url: e.url,
      notes: e.notes,
      groupId: e.groupId,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt
    };
  }

  function normalizePayload(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const groups = Array.isArray(obj.groups)
      ? obj.groups
          .filter(function (g) { return g && typeof g.id === 'string' && typeof g.name === 'string'; })
          .map(function (g) {
            return {
              id: g.id,
              name: g.name.trim(),
              createdAt: typeof g.createdAt === 'string' ? g.createdAt : new Date(0).toISOString()
            };
          })
          .filter(function (g) { return g.name.length > 0; })
      : [];
    const groupIds = new Set(groups.map(function (g) { return g.id; }));
    const entries = Array.isArray(obj.entries)
      ? obj.entries
          .filter(function (e) { return e && typeof e.id === 'string' && typeof e.title === 'string' && typeof e.password === 'string'; })
          .map(function (e) {
            const gid = typeof e.groupId === 'string' && groupIds.has(e.groupId) ? e.groupId : null;
            const created = typeof e.createdAt === 'string' ? e.createdAt : new Date(0).toISOString();
            return {
              id: e.id,
              title: e.title,
              username: typeof e.username === 'string' ? e.username : '',
              password: e.password,
              url: typeof e.url === 'string' ? e.url : '',
              notes: typeof e.notes === 'string' ? e.notes : '',
              groupId: gid,
              createdAt: created,
              updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : created
            };
          })
      : [];
    return { groups: groups, entries: entries };
  }

  function buildVaultKeys(res, ek, dk) {
    return {
      ek: ek,
      dk: dk,
      pwBind: res.pwBind,
      v4Context: {
        scheme: res.vault.scheme,
        argon2: {
          m: res.vault.argon2.m,
          t: res.vault.argon2.t,
          p: res.vault.argon2.p,
          v: res.vault.argon2.v
        },
        saltB64: res.vault.salt,
        saltLen: res.vault.salt_len
      }
    };
  }

  function zeroKeys(keys) {
    if (!keys) return;
    if (keys.ek && typeof keys.ek.fill === 'function') keys.ek.fill(0);
    if (keys.dk && typeof keys.dk.fill === 'function') keys.dk.fill(0);
    if (keys.pwBind && typeof keys.pwBind.fill === 'function') keys.pwBind.fill(0);
  }

  function validatePassphrase(passphrase) {
    if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LEN) {
      throw new Error('Master passphrase must be at least ' + MIN_PASSPHRASE_LEN + ' characters.');
    }
  }

  function defaultStorage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (_e) { /* ignore */ }
    throw new Error('Storage backend is required.');
  }

  class RCPasswordEngine {
    constructor(options) {
      const opts = options && typeof options === 'object' ? options : {};
      this._storage = opts.storage || defaultStorage();
      this._argon2Params = opts.argon2Params || RCVaultCore.DEFAULT_ARGON2_PARAMS;
      this._workerUrl = opts.workerUrl !== undefined ? opts.workerUrl : DEFAULT_WORKER_URL;
      this._kdfOptions = this._workerUrl ? { workerUrl: this._workerUrl } : {};
      this._vaultKeys = null;
      this._payload = null;
    }

    _readJson(key) {
      const raw = this._storage.getItem(key);
      if (raw == null || raw === '') return null;
      return JSON.parse(raw);
    }

    _writeJson(key, value) {
      this._storage.setItem(key, JSON.stringify(value));
    }

    _commitState(vaultRecord, dataEnvelope) {
      const prevVault = this._storage.getItem(STORAGE_KEYS.VAULT);
      const prevData = this._storage.getItem(STORAGE_KEYS.DATA);
      try {
        this._writeJson(STORAGE_KEYS.DATA, dataEnvelope);
        this._writeJson(STORAGE_KEYS.VAULT, vaultRecord);
      } catch (err) {
        if (prevData == null) this._storage.removeItem(STORAGE_KEYS.DATA);
        else this._storage.setItem(STORAGE_KEYS.DATA, prevData);
        if (prevVault == null) this._storage.removeItem(STORAGE_KEYS.VAULT);
        else this._storage.setItem(STORAGE_KEYS.VAULT, prevVault);
        throw err;
      }
    }

    _requireUnlocked() {
      if (!this.isUnlocked()) {
        const err = new Error('Password vault is locked. Enter your master passphrase to unlock.');
        err.code = 'VAULT_LOCKED';
        throw err;
      }
    }

    _persistPayload() {
      this._requireUnlocked();
      const envelope = RCVaultCore.encryptRecord(this._vaultKeys, JSON.stringify(this._payload));
      this._writeJson(STORAGE_KEYS.DATA, envelope);
    }

    hasVault() {
      return Boolean(this._storage.getItem(STORAGE_KEYS.VAULT));
    }

    isUnlocked() {
      return Boolean(this._vaultKeys && this._vaultKeys.ek && this._vaultKeys.dk && this._payload);
    }

    getStatus() {
      const hasVault = this.hasVault();
      const unlocked = this.isUnlocked();
      let scheme = null;
      if (hasVault) {
        try {
          const v = this._readJson(STORAGE_KEYS.VAULT);
          scheme = v && typeof v.scheme === 'string' ? v.scheme : null;
        } catch (_e) {
          scheme = null;
        }
      }
      return {
        hasVault: hasVault,
        unlocked: unlocked,
        scheme: scheme,
        groupCount: unlocked ? this._payload.groups.length : 0,
        entryCount: unlocked ? this._payload.entries.length : 0
      };
    }

    createVault(passphrase) {
      validatePassphrase(passphrase);
      if (this.hasVault()) {
        throw new Error('A vault already exists. Unlock it or reset it first.');
      }
      const pair = MLKEM768.keyGen();
      let res = null;
      let keys = null;
      try {
        res = RCVaultCore.createVaultRecord({
          password: passphrase,
          ek: pair.ek,
          dk: pair.dk,
          sentinel: SENTINEL,
          version: 4,
          kdf: RCVaultCore.KDF_ARGON2ID,
          argon2: this._argon2Params,
          returnPwBind: true,
          kdfOptions: this._kdfOptions
        });
        keys = buildVaultKeys(res, pair.ek, pair.dk);
        const initial = { groups: [], entries: [] };
        const envelope = RCVaultCore.encryptRecord(keys, JSON.stringify(initial));
        this._commitState(res.vault, envelope);
        this.lock();
        this._vaultKeys = keys;
        this._payload = initial;
        keys = null;
        return this.getStatus();
      } catch (err) {
        if (keys) zeroKeys(keys);
        else {
          pair.ek.fill(0);
          pair.dk.fill(0);
          if (res && res.pwBind) res.pwBind.fill(0);
        }
        throw err;
      }
    }

    async createVaultAsync(passphrase) {
      validatePassphrase(passphrase);
      if (this.hasVault()) {
        throw new Error('A vault already exists. Unlock it or reset it first.');
      }
      const pair = MLKEM768.keyGen();
      let res = null;
      let keys = null;
      try {
        res = await RCVaultCore.createVaultRecordAsync({
          password: passphrase,
          ek: pair.ek,
          dk: pair.dk,
          sentinel: SENTINEL,
          version: 4,
          kdf: RCVaultCore.KDF_ARGON2ID,
          argon2: this._argon2Params,
          returnPwBind: true,
          kdfOptions: this._kdfOptions
        });
        keys = buildVaultKeys(res, pair.ek, pair.dk);
        const initial = { groups: [], entries: [] };
        const envelope = RCVaultCore.encryptRecord(keys, JSON.stringify(initial));
        this._commitState(res.vault, envelope);
        this.lock();
        this._vaultKeys = keys;
        this._payload = initial;
        keys = null;
        return this.getStatus();
      } catch (err) {
        if (keys) zeroKeys(keys);
        else {
          pair.ek.fill(0);
          pair.dk.fill(0);
          if (res && res.pwBind) res.pwBind.fill(0);
        }
        throw err;
      }
    }

    unlock(passphrase) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Enter your master passphrase.');
      }
      const vault = this._readJson(STORAGE_KEYS.VAULT);
      const envelope = this._readJson(STORAGE_KEYS.DATA);
      if (!vault || !envelope) {
        throw new Error('No encrypted vault found.');
      }
      let keys = null;
      try {
        keys = RCVaultCore.verifyAndUnwrapVault({
          password: passphrase,
          vault: vault,
          sentinel: SENTINEL,
          kdfOptions: this._kdfOptions
        });
        const plaintext = RCVaultCore.decryptRecord(keys, envelope);
        const payload = normalizePayload(JSON.parse(plaintext));
        this.lock();
        this._vaultKeys = keys;
        this._payload = payload;
        keys = null;
        return this.getStatus();
      } catch (err) {
        zeroKeys(keys);
        throw err;
      }
    }

    async unlockAsync(passphrase) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Enter your master passphrase.');
      }
      const vault = this._readJson(STORAGE_KEYS.VAULT);
      const envelope = this._readJson(STORAGE_KEYS.DATA);
      if (!vault || !envelope) {
        throw new Error('No encrypted vault found.');
      }
      let keys = null;
      try {
        keys = await RCVaultCore.verifyAndUnwrapVaultAsync({
          password: passphrase,
          vault: vault,
          sentinel: SENTINEL,
          kdfOptions: this._kdfOptions
        });
        const plaintext = RCVaultCore.decryptRecord(keys, envelope);
        const payload = normalizePayload(JSON.parse(plaintext));
        this.lock();
        this._vaultKeys = keys;
        this._payload = payload;
        keys = null;
        return this.getStatus();
      } catch (err) {
        zeroKeys(keys);
        throw err;
      }
    }

    lock() {
      zeroKeys(this._vaultKeys);
      this._vaultKeys = null;
      this._payload = null;
    }

    resetVault() {
      this.lock();
      this._storage.removeItem(STORAGE_KEYS.VAULT);
      this._storage.removeItem(STORAGE_KEYS.DATA);
    }

    listGroups() {
      this._requireUnlocked();
      return this._payload.groups
        .slice()
        .sort(function (a, b) { return a.name.localeCompare(b.name); })
        .map(cloneGroup);
    }

    createGroup(name) {
      this._requireUnlocked();
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (!trimmed) throw new Error('Group name is required.');
      if (trimmed.length > MAX_GROUP_NAME_LEN) {
        throw new Error('Group name must be ' + MAX_GROUP_NAME_LEN + ' characters or fewer.');
      }
      const lower = trimmed.toLowerCase();
      if (this._payload.groups.some(function (g) { return g.name.toLowerCase() === lower; })) {
        throw new Error('A group with that name already exists.');
      }
      const group = {
        id: makeId('grp'),
        name: trimmed,
        createdAt: new Date().toISOString()
      };
      this._payload.groups.push(group);
      try {
        this._persistPayload();
      } catch (err) {
        this._payload.groups.pop();
        throw err;
      }
      return cloneGroup(group);
    }

    renameGroup(id, newName) {
      this._requireUnlocked();
      const group = this._payload.groups.find(function (g) { return g.id === id; });
      if (!group) throw new Error('Group not found.');
      const trimmed = typeof newName === 'string' ? newName.trim() : '';
      if (!trimmed) throw new Error('Group name is required.');
      if (trimmed.length > MAX_GROUP_NAME_LEN) {
        throw new Error('Group name must be ' + MAX_GROUP_NAME_LEN + ' characters or fewer.');
      }
      const lower = trimmed.toLowerCase();
      if (this._payload.groups.some(function (g) { return g.id !== id && g.name.toLowerCase() === lower; })) {
        throw new Error('A group with that name already exists.');
      }
      const prevName = group.name;
      group.name = trimmed;
      try {
        this._persistPayload();
      } catch (err) {
        group.name = prevName;
        throw err;
      }
      return cloneGroup(group);
    }

    deleteGroup(id) {
      this._requireUnlocked();
      const idx = this._payload.groups.findIndex(function (g) { return g.id === id; });
      if (idx === -1) throw new Error('Group not found.');
      const removed = this._payload.groups.splice(idx, 1)[0];
      const affected = [];
      for (let i = 0; i < this._payload.entries.length; i++) {
        if (this._payload.entries[i].groupId === id) {
          affected.push(this._payload.entries[i]);
          this._payload.entries[i].groupId = null;
        }
      }
      try {
        this._persistPayload();
      } catch (err) {
        this._payload.groups.splice(idx, 0, removed);
        for (let i = 0; i < affected.length; i++) affected[i].groupId = id;
        throw err;
      }
      return { deleted: true, id: id, ungroupedCount: affected.length };
    }

    _resolveGroupId(groupId) {
      if (typeof groupId !== 'string' || !groupId || groupId === 'ungrouped') return null;
      return this._payload.groups.some(function (g) { return g.id === groupId; }) ? groupId : null;
    }

    listEntries(filter) {
      this._requireUnlocked();
      const opts = filter && typeof filter === 'object' ? filter : {};
      const groupId = typeof opts.groupId === 'string' && opts.groupId ? opts.groupId : 'all';
      const query = typeof opts.query === 'string' ? opts.query.trim().toLowerCase() : '';
      return this._payload.entries
        .filter(function (e) {
          if (groupId === 'ungrouped') {
            if (e.groupId !== null) return false;
          } else if (groupId !== 'all') {
            if (e.groupId !== groupId) return false;
          }
          if (query) {
            const hay = [e.title, e.username, e.url, e.notes].join('\n').toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        })
        .map(cloneEntry);
    }

    getEntry(id) {
      this._requireUnlocked();
      const entry = this._payload.entries.find(function (e) { return e.id === id; });
      return entry ? cloneEntry(entry) : null;
    }

    createEntry(input) {
      this._requireUnlocked();
      const data = input && typeof input === 'object' ? input : {};
      const title = typeof data.title === 'string' ? data.title.trim() : '';
      const password = typeof data.password === 'string' ? data.password : '';
      if (!title) throw new Error('Title is required.');
      if (!password) throw new Error('Password is required.');
      const now = new Date().toISOString();
      const entry = {
        id: makeId('pw'),
        title: title,
        username: typeof data.username === 'string' ? data.username.trim() : '',
        password: password,
        url: typeof data.url === 'string' ? data.url.trim() : '',
        notes: typeof data.notes === 'string' ? data.notes : '',
        groupId: this._resolveGroupId(data.groupId),
        createdAt: now,
        updatedAt: now
      };
      this._payload.entries.push(entry);
      try {
        this._persistPayload();
      } catch (err) {
        this._payload.entries.pop();
        throw err;
      }
      return cloneEntry(entry);
    }

    updateEntry(id, patch) {
      this._requireUnlocked();
      const entry = this._payload.entries.find(function (e) { return e.id === id; });
      if (!entry) throw new Error('Password entry not found.');
      const data = patch && typeof patch === 'object' ? patch : {};
      const next = cloneEntry(entry);
      if (Object.prototype.hasOwnProperty.call(data, 'title')) {
        const title = typeof data.title === 'string' ? data.title.trim() : '';
        if (!title) throw new Error('Title is required.');
        next.title = title;
      }
      if (Object.prototype.hasOwnProperty.call(data, 'password')) {
        const password = typeof data.password === 'string' ? data.password : '';
        if (!password) throw new Error('Password is required.');
        next.password = password;
      }
      if (Object.prototype.hasOwnProperty.call(data, 'username')) {
        next.username = typeof data.username === 'string' ? data.username.trim() : '';
      }
      if (Object.prototype.hasOwnProperty.call(data, 'url')) {
        next.url = typeof data.url === 'string' ? data.url.trim() : '';
      }
      if (Object.prototype.hasOwnProperty.call(data, 'notes')) {
        next.notes = typeof data.notes === 'string' ? data.notes : '';
      }
      if (Object.prototype.hasOwnProperty.call(data, 'groupId')) {
        next.groupId = this._resolveGroupId(data.groupId);
      }
      next.updatedAt = new Date().toISOString();
      const prev = cloneEntry(entry);
      Object.assign(entry, next);
      try {
        this._persistPayload();
      } catch (err) {
        Object.assign(entry, prev);
        throw err;
      }
      return cloneEntry(entry);
    }

    deleteEntry(id) {
      this._requireUnlocked();
      const idx = this._payload.entries.findIndex(function (e) { return e.id === id; });
      if (idx === -1) throw new Error('Password entry not found.');
      const removed = this._payload.entries.splice(idx, 1)[0];
      try {
        this._persistPayload();
      } catch (err) {
        this._payload.entries.splice(idx, 0, removed);
        throw err;
      }
      return { deleted: true, id: id };
    }

    exportEncryptedVaultJson() {
      if (!this.hasVault()) {
        throw new Error('No vault exists to export.');
      }
      const vaultRaw = this._storage.getItem(STORAGE_KEYS.VAULT);
      const dataRaw = this._storage.getItem(STORAGE_KEYS.DATA);
      const vault = JSON.parse(vaultRaw);
      const data = dataRaw ? JSON.parse(dataRaw) : null;
      return JSON.stringify({
        app: 'password-manager',
        version: 1,
        exportedAt: new Date().toISOString(),
        vault: vault,
        data: data
      }, null, 2);
    }

    importEncryptedVaultJson(rawJson) {
      let parsed;
      try {
        parsed = JSON.parse(String(rawJson || ''));
      } catch (_e) {
        throw new Error('Backup file is not valid JSON.');
      }
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.app !== 'password-manager' ||
        parsed.version !== 1 ||
        !parsed.vault ||
        typeof parsed.vault !== 'object'
      ) {
        throw new Error('Invalid Password Manager backup format.');
      }
      if (parsed.data !== null && parsed.data !== undefined && typeof parsed.data !== 'object') {
        throw new Error('Invalid encrypted vault payload in backup.');
      }
      this.lock();
      this._commitState(parsed.vault, parsed.data || null);
      return this.getStatus();
    }
  }

  RCPasswordEngine.STORAGE_KEYS = STORAGE_KEYS;
  RCPasswordEngine.SENTINEL = SENTINEL;
  RCPasswordEngine.MIN_PASSPHRASE_LEN = MIN_PASSPHRASE_LEN;
  RCPasswordEngine.generatePassword = generatePassword;

  return RCPasswordEngine;
});
