/**
 * rc-todo Client-Side Application Engine
 * 100% local, zero-server browser engine with hierarchical folder organization,
 * Markdown ZIP export, and optional post-quantum ML-KEM-768 + Argon2id
 * (128 MiB, t=3, p=1, 32-byte salt) + HKDF-SHA256 + AES-256-GCM encryption
 * (with automatic Vault v1/v2/v3 -> v4 migration on unlock).
 */
(function (root) {
  'use strict';

  const RCCrypto = root.RCCrypto || (typeof require === 'function' ? require('../../system/crypto/rccrypto.js') : null);
  if (!RCCrypto) throw new Error('RCCrypto must be loaded before engine.js');
  const MLKEM = root.MLKEM || (typeof require === 'function' ? (() => {
    try { return require('../../system/crypto/mlkem.js'); } catch (_e) { return null; }
  })() : null);
  const MLKEM768 = (MLKEM && MLKEM.MLKEM768) || root.MLKEM768 || null;
  if (!MLKEM768) throw new Error('MLKEM768 (mlkem.js) must be loaded before engine.js');
  const RCVaultCore = root.RCVaultCore || (typeof require === 'function' ? require('../../system/crypto/vault-core.js') : null);
  if (!RCVaultCore) throw new Error('RCVaultCore must be loaded before engine.js');

  const STORAGE_KEYS = {
    SETTINGS: 'rctodo_v1_settings',
    DATA: 'rctodo_v1_data',
    VAULT: 'rctodo_v1_vault'
  };

  const DATA_VAULT_SENTINEL = 'rctodo-data-vault-v1';
  const DATA_VAULT_SENTINEL_V2 = 'rctodo-data-vault-v2';
  const VAULT_SCHEME_V4 = RCVaultCore.VAULT_SCHEME_V4;
  const VAULT_SCHEME_V3 = RCVaultCore.VAULT_SCHEME_V3;
  const VAULT_SCHEME_V2 = RCVaultCore.VAULT_SCHEME_V2;
  const VAULT_ALG_V2 = RCVaultCore.VAULT_ALG_V2;
  const KDF_ITERATIONS = RCVaultCore.DEFAULT_TODO_ITERATIONS;
  const KDF_WORKER_URL = '../system/crypto/kdf-worker.js';

  // --- Safe Storage Adapter (localStorage with in-memory fallback) ---

  class StorageAdapter {
    constructor(backend = null) {
      this._mem = new Map();
      this._backend = backend;
      if (!this._backend) {
        try {
          if (typeof globalThis.localStorage !== 'undefined') {
            const probe = '__rctodo_probe__';
            globalThis.localStorage.setItem(probe, '1');
            globalThis.localStorage.removeItem(probe);
            this._backend = globalThis.localStorage;
          }
        } catch {
          this._backend = null;
        }
      }
    }

    isPersistent() {
      return Boolean(this._backend);
    }

    getJson(key, fallback) {
      try {
        const raw = this._backend ? this._backend.getItem(key) : this._mem.get(key);
        if (raw == null) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    }

    setJson(key, value) {
      const raw = JSON.stringify(value);
      if (this._backend) {
        this._backend.setItem(key, raw);
      } else {
        this._mem.set(key, raw);
      }
    }

    remove(key) {
      if (this._backend) {
        this._backend.removeItem(key);
      } else {
        this._mem.delete(key);
      }
    }
  }

  // --- Helpers ---

  function sanitizeFolderName(name) {
    let cleaned = String(name || '').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '-');
    cleaned = cleaned.replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
    if (!cleaned || cleaned === '.' || cleaned === '..') {
      throw new Error('Folder name must be a valid non-empty name.');
    }
    return cleaned.slice(0, 128);
  }

  function resolveFolderPath(folderId, foldersById) {
    if (!folderId) return '';
    const parts = [];
    const seen = new Set();
    let currId = folderId;
    while (currId && foldersById.has(currId) && !seen.has(currId)) {
      seen.add(currId);
      const folder = foldersById.get(currId);
      parts.push(folder.name);
      currId = folder.parent_id;
    }
    parts.reverse();
    return parts.join('/');
  }

  function escapeYamlDoubleQuoted(str) {
    return String(str ?? '')
      .replace(/[\r\n\x00-\x1f]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
  }

  function buildFolderMarkdown({ folder_path, todos, exported_at }) {
    const folderDisplay = folder_path || '/';
    const completedCount = todos.filter(t => t.completed).length;
    const lines = todos.map(t => `- [${t.completed ? 'x' : ' '}] ${String(t.text || '').replace(/\r?\n/g, ' ')}`);
    return (
      '---\n' +
      `folder: "${escapeYamlDoubleQuoted(folderDisplay)}"\n` +
      `total: ${todos.length}\n` +
      `completed: ${completedCount}\n` +
      `exported_at: ${escapeYamlDoubleQuoted(exported_at)}\n` +
      '---\n\n' +
      (lines.length > 0 ? lines.join('\n') + '\n' : '_No items_\n')
    );
  }

  function normalizePayload(raw) {
    const folders = Array.isArray(raw?.folders) ? raw.folders : [];
    const todos = Array.isArray(raw?.todos) ? raw.todos : [];
    return { folders, todos };
  }

  // --- Main Application Engine ---

  class RCTodoEngine {
    constructor({ storage = null } = {}) {
      this.storage = new StorageAdapter(storage);
      this._dataKey = null;
      this._vaultKeys = null;
      this._ensureDefaults();
    }

    _clearKeys() {
      if (this._dataKey) {
        this._dataKey.fill(0);
        this._dataKey = null;
      }
      if (this._vaultKeys) {
        if (this._vaultKeys.dk) this._vaultKeys.dk.fill(0);
        if (this._vaultKeys.ek) this._vaultKeys.ek.fill(0);
        if (this._vaultKeys.pwBind) this._vaultKeys.pwBind.fill(0);
        this._vaultKeys = null;
      }
    }

    _ensureDefaults() {
      const settings = this.storage.getJson(STORAGE_KEYS.SETTINGS, null);
      if (!settings || typeof settings !== 'object') {
        this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
      }
      const data = this.storage.getJson(STORAGE_KEYS.DATA, null);
      if (!data || typeof data !== 'object') {
        this.storage.setJson(STORAGE_KEYS.DATA, {
          encrypted: false,
          folders: [],
          todos: []
        });
      }
    }

    getStatus() {
      const settings = this.storage.getJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      const configured = Boolean(vault && vault.salt && vault.verifier && (vault.argon2 || vault.iterations));
      const encryptionEnabled = Boolean(settings && settings.encryption_enabled) || configured;
      const version = vault?.version || null;
      const kdf = vault?.kdf || (vault ? RCVaultCore.KDF_PBKDF2 : RCVaultCore.KDF_ARGON2ID);
      const argon2 = (vault && vault.argon2 && typeof vault.argon2 === 'object')
        ? { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v }
        : null;
      return {
        encryption_enabled: encryptionEnabled,
        configured,
        unlocked: encryptionEnabled ? Boolean(this._vaultKeys || this._dataKey) : true,
        kdf,
        argon2,
        salt_len: Number.isInteger(vault?.salt_len)
          ? vault.salt_len
          : (version >= 4 ? RCVaultCore.DEFAULT_SALT_LEN : RCVaultCore.LEGACY_SALT_LEN),
        iterations: kdf === RCVaultCore.KDF_PBKDF2 ? (vault?.iterations || KDF_ITERATIONS) : null,
        version,
        scheme: vault?.scheme || (vault ? 'PBKDF2-HMAC-SHA256+AES-256-GCM' : VAULT_SCHEME_V4),
        kem: vault?.kem || (version >= 4 ? 'ML-KEM-768' : ((version === 2 || version === 3) ? 'ML-KEM-512' : null))
      };
    }

    _requireUnlocked() {
      const status = this.getStatus();
      if (status.encryption_enabled && !this._vaultKeys && !this._dataKey) {
        throw new Error('To-do list is locked. Enter your password to decrypt.');
      }
      return status;
    }

    _deriveKek(passphrase, vault) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Please enter your password.');
      }
      if (!vault || !vault.salt || !vault.verifier || !vault.iterations) {
        throw new Error('Encrypted vault is not configured.');
      }
      if (!Number.isInteger(vault.iterations) || vault.iterations < 100000 || vault.iterations > 5000000) {
        throw new Error('Vault iteration count is out of bounds.');
      }
      const salt = RCCrypto.b64urlDecode(vault.salt);
      if (!(salt instanceof Uint8Array) || salt.length !== 16) {
        throw new Error('Vault salt is invalid.');
      }
      return RCCrypto.pbkdf2Sha256(passphrase, salt, vault.iterations, 32);
    }

    _verifyVaultPassword(passphrase) {
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      const key = this._deriveKek(passphrase, vault);
      let decryptedSentinel;
      try {
        decryptedSentinel = RCCrypto.decryptText(key, vault.verifier);
      } catch {
        key.fill(0);
        throw new Error('Incorrect password.');
      }
      if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
        key.fill(0);
        throw new Error('Incorrect password.');
      }
      return key;
    }

    _verifyAndUnwrapV2(passphrase, vault) {
      return RCVaultCore.verifyAndUnwrapVault({
        password: passphrase,
        vault,
        sentinel: DATA_VAULT_SENTINEL_V2
      });
    }

    _verifyAndUnwrapV2Async(passphrase, vault, kdfOptions) {
      return RCVaultCore.verifyAndUnwrapVaultAsync({
        password: passphrase,
        vault,
        sentinel: DATA_VAULT_SENTINEL_V2,
        kdfOptions: kdfOptions || { workerUrl: KDF_WORKER_URL }
      });
    }

    _createVaultV4Record(passphrase, ek, dk) {
      const res = RCVaultCore.createVaultRecord({
        password: passphrase,
        ek,
        dk,
        sentinel: DATA_VAULT_SENTINEL_V2,
        version: 4,
        kdf: RCVaultCore.KDF_ARGON2ID,
        argon2: RCVaultCore.DEFAULT_ARGON2_PARAMS,
        returnPwBind: true
      });
      return {
        vaultRecord: res.vault,
        vaultKeys: {
          ek,
          dk,
          pwBind: res.pwBind,
          v4Context: {
            scheme: res.vault.scheme,
            argon2: { m: res.vault.argon2.m, t: res.vault.argon2.t, p: res.vault.argon2.p, v: res.vault.argon2.v },
            saltB64: res.vault.salt,
            saltLen: res.vault.salt_len
          }
        }
      };
    }

    async _createVaultV4RecordAsync(passphrase, ek, dk, kdfOptions) {
      const res = await RCVaultCore.createVaultRecordAsync({
        password: passphrase,
        ek,
        dk,
        sentinel: DATA_VAULT_SENTINEL_V2,
        version: 4,
        kdf: RCVaultCore.KDF_ARGON2ID,
        argon2: RCVaultCore.DEFAULT_ARGON2_PARAMS,
        returnPwBind: true,
        kdfOptions: kdfOptions || { workerUrl: KDF_WORKER_URL }
      });
      return {
        vaultRecord: res.vault,
        vaultKeys: {
          ek,
          dk,
          pwBind: res.pwBind,
          v4Context: {
            scheme: res.vault.scheme,
            argon2: { m: res.vault.argon2.m, t: res.vault.argon2.t, p: res.vault.argon2.p, v: res.vault.argon2.v },
            saltB64: res.vault.salt,
            saltLen: res.vault.salt_len
          }
        }
      };
    }

    _createVaultV3Record(passphrase, ek, dk) {
      return this._createVaultV4Record(passphrase, ek, dk);
    }

    _createVaultV3RecordAsync(passphrase, ek, dk, kdfOptions) {
      return this._createVaultV4RecordAsync(passphrase, ek, dk, kdfOptions);
    }

    _commitVaultState(vaultRecord, dataRecord) {
      const prevVault = this.storage.getJson(STORAGE_KEYS.VAULT, undefined);
      const prevData = this.storage.getJson(STORAGE_KEYS.DATA, undefined);
      const prevSettings = this.storage.getJson(STORAGE_KEYS.SETTINGS, undefined);
      try {
        if (dataRecord !== undefined) this.storage.setJson(STORAGE_KEYS.DATA, dataRecord);
        this.storage.setJson(STORAGE_KEYS.VAULT, vaultRecord);
        this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: true });
      } catch (writeErr) {
        if (prevData === undefined) this.storage.remove(STORAGE_KEYS.DATA);
        else this.storage.setJson(STORAGE_KEYS.DATA, prevData);
        if (prevVault === undefined) this.storage.remove(STORAGE_KEYS.VAULT);
        else this.storage.setJson(STORAGE_KEYS.VAULT, prevVault);
        if (prevSettings === undefined) this.storage.remove(STORAGE_KEYS.SETTINGS);
        else this.storage.setJson(STORAGE_KEYS.SETTINGS, prevSettings);
        throw writeErr;
      }
    }

    _encryptPayloadV2(ekOrKeys, payload) {
      return RCVaultCore.encryptRecord(ekOrKeys, JSON.stringify(payload));
    }

    _decryptPayloadV2(dkOrKeys, stored) {
      const plaintext = RCVaultCore.decryptRecord(dkOrKeys, stored);
      return normalizePayload(JSON.parse(plaintext));
    }

    _loadPayload() {
      const status = this._requireUnlocked();
      const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
      if (!stored) return { folders: [], todos: [] };

      if (stored.encrypted) {
        if (stored.version === 4 || stored.version === 2) {
          if (!this._vaultKeys || !this._vaultKeys.dk) {
            throw new Error('To-do list is locked. Enter your password to decrypt.');
          }
          const decCtx = (stored.version === 4) ? this._vaultKeys : this._vaultKeys.dk;
          return this._decryptPayloadV2(decCtx, stored);
        }
        if (!this._dataKey) {
          throw new Error('To-do list is locked. Enter your password to decrypt.');
        }
        const plaintext = RCCrypto.decryptText(this._dataKey, stored.ciphertext);
        return normalizePayload(JSON.parse(plaintext));
      }

      if (status.encryption_enabled && !stored.encrypted) {
        // Handle edge case where vault is unlocked and unencrypted data was present
        return normalizePayload(stored);
      }
      return normalizePayload(stored);
    }

    _savePayload(payload) {
      const normalized = normalizePayload(payload);
      const status = this.getStatus();
      if (status.encryption_enabled) {
        if (this._vaultKeys && this._vaultKeys.ek) {
          const encCtx = this._vaultKeys.pwBind ? this._vaultKeys : this._vaultKeys.ek;
          const dataEnc = this._encryptPayloadV2(encCtx, normalized);
          this.storage.setJson(STORAGE_KEYS.DATA, dataEnc);
          return;
        }
        if (!this._dataKey) {
          throw new Error('To-do list is locked. Enter your password to decrypt.');
        }
        const ciphertext = RCCrypto.encryptText(this._dataKey, JSON.stringify(normalized));
        this.storage.setJson(STORAGE_KEYS.DATA, {
          encrypted: true,
          ciphertext
        });
      } else {
        this.storage.setJson(STORAGE_KEYS.DATA, {
          encrypted: false,
          folders: normalized.folders,
          todos: normalized.todos
        });
      }
    }

    // --- Encryption & Vault Lifecycle ---

    enableEncryption(passphrase) {
      if (typeof passphrase !== 'string' || passphrase.length < 8) {
        throw new Error('Password must be at least 8 characters long.');
      }
      const status = this.getStatus();
      if (status.encryption_enabled || status.configured) {
        throw new Error('Encryption is already enabled.');
      }

      const raw = this.storage.getJson(STORAGE_KEYS.DATA, { folders: [], todos: [] });
      if (raw && raw.encrypted) {
        throw new Error('Stored data is already encrypted.');
      }
      const payload = normalizePayload(raw);

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = this._createVaultV4Record(passphrase, ek, dk);
        const dataRecord = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, dataRecord);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    async enableEncryptionAsync(passphrase, kdfOptions) {
      if (typeof passphrase !== 'string' || passphrase.length < 8) {
        throw new Error('Password must be at least 8 characters long.');
      }
      const status = this.getStatus();
      if (status.encryption_enabled || status.configured) {
        throw new Error('Encryption is already enabled.');
      }
      const raw = this.storage.getJson(STORAGE_KEYS.DATA, { folders: [], todos: [] });
      if (raw && raw.encrypted) {
        throw new Error('Stored data is already encrypted.');
      }
      const payload = normalizePayload(raw);

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = await this._createVaultV4RecordAsync(passphrase, ek, dk, kdfOptions);
        const dataRecord = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, dataRecord);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    unlock(passphrase) {
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      if (!vault || !vault.salt || !vault.verifier || (!vault.argon2 && !vault.iterations)) {
        throw new Error('Encrypted vault is not configured.');
      }

      if (vault.version === 4) {
        const keys = this._verifyAndUnwrapV2(passphrase, vault);
        this._clearKeys();
        this._vaultKeys = keys;
        try {
          this._loadPayload();
        } catch (err) {
          this._clearKeys();
          throw err;
        }
        return this.getStatus();
      }

      if (vault.version === 2 || vault.version === 3) {
        const keys = this._verifyAndUnwrapV2(passphrase, vault);
        this._clearKeys();
        this._vaultKeys = keys;
        let payload;
        try {
          payload = this._loadPayload();
        } catch (err) {
          this._clearKeys();
          throw err;
        }
        // Transparently upgrade legacy Vault v2/v3 -> Vault v4 (ML-KEM-768 + HKDF-SHA256 + 32B salt)
        if (RCVaultCore.needsKdfUpgrade(vault)) {
          try {
            const { ek, dk } = MLKEM768.keyGen();
            try {
              const created = this._createVaultV4Record(passphrase, ek, dk);
              const dataV4 = this._encryptPayloadV2(created.vaultKeys, payload);
              this._commitVaultState(created.vaultRecord, dataV4);
              this._clearKeys();
              this._vaultKeys = created.vaultKeys;
            } catch (err) {
              ek.fill(0);
              dk.fill(0);
              throw err;
            }
          } catch (_e) {
            // Non-fatal; user remains unlocked on existing v2/v3 vault
          }
        }
        return this.getStatus();
      }

      // Legacy Vault v1: verify password, decrypt in memory, and migrate transparently to Vault v4
      const legacyKey = this._verifyVaultPassword(passphrase);
      let payload;
      try {
        const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
        if (stored && stored.encrypted && stored.ciphertext) {
          const plaintext = RCCrypto.decryptText(legacyKey, stored.ciphertext);
          payload = normalizePayload(JSON.parse(plaintext));
        } else {
          payload = normalizePayload(stored);
        }
      } finally {
        legacyKey.fill(0);
      }

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = this._createVaultV4Record(passphrase, ek, dk);
        const dataV4 = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, dataV4);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    async unlockAsync(passphrase, kdfOptions) {
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      if (!vault || !vault.salt || !vault.verifier || (!vault.argon2 && !vault.iterations)) {
        throw new Error('Encrypted vault is not configured.');
      }

      if (vault.version === 4) {
        const keys = await this._verifyAndUnwrapV2Async(passphrase, vault, kdfOptions);
        this._clearKeys();
        this._vaultKeys = keys;
        try {
          this._loadPayload();
        } catch (err) {
          this._clearKeys();
          throw err;
        }
        return this.getStatus();
      }

      if (vault.version === 2 || vault.version === 3) {
        const keys = await this._verifyAndUnwrapV2Async(passphrase, vault, kdfOptions);
        this._clearKeys();
        this._vaultKeys = keys;
        let payload;
        try {
          payload = this._loadPayload();
        } catch (err) {
          this._clearKeys();
          throw err;
        }
        if (RCVaultCore.needsKdfUpgrade(vault)) {
          try {
            const { ek, dk } = MLKEM768.keyGen();
            try {
              const created = await this._createVaultV4RecordAsync(passphrase, ek, dk, kdfOptions);
              const dataV4 = this._encryptPayloadV2(created.vaultKeys, payload);
              this._commitVaultState(created.vaultRecord, dataV4);
              this._clearKeys();
              this._vaultKeys = created.vaultKeys;
            } catch (err) {
              ek.fill(0);
              dk.fill(0);
              throw err;
            }
          } catch (_e) {
            // Non-fatal
          }
        }
        return this.getStatus();
      }

      // Legacy Vault v1
      const salt = RCCrypto.b64urlDecode(vault.salt);
      const legacyKey = await RCVaultCore.deriveKekAsync(
        passphrase,
        salt,
        vault.iterations,
        kdfOptions || { workerUrl: KDF_WORKER_URL }
      );
      let payload;
      try {
        let decryptedSentinel;
        try {
          decryptedSentinel = RCCrypto.decryptText(legacyKey, vault.verifier);
        } catch {
          throw new Error('Incorrect password.');
        }
        if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
          throw new Error('Incorrect password.');
        }
        const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
        if (stored && stored.encrypted && stored.ciphertext) {
          const plaintext = RCCrypto.decryptText(legacyKey, stored.ciphertext);
          payload = normalizePayload(JSON.parse(plaintext));
        } else {
          payload = normalizePayload(stored);
        }
      } finally {
        legacyKey.fill(0);
      }

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = await this._createVaultV4RecordAsync(passphrase, ek, dk, kdfOptions);
        const dataV4 = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, dataV4);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    lock() {
      this._clearKeys();
      return this.getStatus();
    }

    disableEncryption(passphrase) {
      const status = this.getStatus();
      if (!status.encryption_enabled && !status.configured) {
        throw new Error('Encryption is not currently enabled.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      let payload;

      if (vault && (vault.version === 2 || vault.version === 3 || vault.version === 4)) {
        const keys = this._verifyAndUnwrapV2(passphrase, vault);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && (stored.version === 2 || stored.version === 4)) {
            payload = this._decryptPayloadV2(stored.version === 4 ? keys : keys.dk, stored);
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          keys.ek.fill(0);
          keys.dk.fill(0);
          if (keys.pwBind) keys.pwBind.fill(0);
        }
      } else {
        const key = this._verifyVaultPassword(passphrase);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && stored.ciphertext) {
            const plaintext = RCCrypto.decryptText(key, stored.ciphertext);
            payload = normalizePayload(JSON.parse(plaintext));
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          key.fill(0);
        }
      }

      const prevData = this.storage.getJson(STORAGE_KEYS.DATA, null);
      const prevVault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      const prevSettings = this.storage.getJson(STORAGE_KEYS.SETTINGS, null);
      try {
        this.storage.setJson(STORAGE_KEYS.DATA, {
          encrypted: false,
          folders: payload.folders,
          todos: payload.todos
        });
        this.storage.remove(STORAGE_KEYS.VAULT);
        this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
      } catch (err) {
        try {
          if (prevData !== null) this.storage.setJson(STORAGE_KEYS.DATA, prevData);
          else this.storage.remove(STORAGE_KEYS.DATA);
          if (prevVault !== null) this.storage.setJson(STORAGE_KEYS.VAULT, prevVault);
          else this.storage.remove(STORAGE_KEYS.VAULT);
          if (prevSettings !== null) this.storage.setJson(STORAGE_KEYS.SETTINGS, prevSettings);
          else this.storage.remove(STORAGE_KEYS.SETTINGS);
        } catch (_restoreErr) { /* best effort rollback */ }
        throw err;
      }
      this._clearKeys();
      return this.getStatus();
    }

    async disableEncryptionAsync(passphrase, kdfOptions) {
      const status = this.getStatus();
      if (!status.encryption_enabled && !status.configured) {
        throw new Error('Encryption is not currently enabled.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      let payload;

      if (vault && (vault.version === 2 || vault.version === 3 || vault.version === 4)) {
        const keys = await this._verifyAndUnwrapV2Async(passphrase, vault, kdfOptions);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && (stored.version === 2 || stored.version === 4)) {
            payload = this._decryptPayloadV2(stored.version === 4 ? keys : keys.dk, stored);
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          keys.ek.fill(0);
          keys.dk.fill(0);
          if (keys.pwBind) keys.pwBind.fill(0);
        }
      } else {
        const salt = RCCrypto.b64urlDecode(vault.salt);
        const key = await RCVaultCore.deriveKekAsync(
          passphrase,
          salt,
          vault.iterations,
          kdfOptions || { workerUrl: KDF_WORKER_URL }
        );
        try {
          let decryptedSentinel;
          try {
            decryptedSentinel = RCCrypto.decryptText(key, vault.verifier);
          } catch (_e) {
            throw new Error('Incorrect password.');
          }
          if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
            throw new Error('Incorrect password.');
          }
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && stored.ciphertext) {
            const plaintext = RCCrypto.decryptText(key, stored.ciphertext);
            payload = normalizePayload(JSON.parse(plaintext));
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          key.fill(0);
        }
      }

      const prevData = this.storage.getJson(STORAGE_KEYS.DATA, null);
      const prevVault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      const prevSettings = this.storage.getJson(STORAGE_KEYS.SETTINGS, null);
      try {
        this.storage.setJson(STORAGE_KEYS.DATA, {
          encrypted: false,
          folders: payload.folders,
          todos: payload.todos
        });
        this.storage.remove(STORAGE_KEYS.VAULT);
        this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
      } catch (err) {
        try {
          if (prevData !== null) this.storage.setJson(STORAGE_KEYS.DATA, prevData);
          else this.storage.remove(STORAGE_KEYS.DATA);
          if (prevVault !== null) this.storage.setJson(STORAGE_KEYS.VAULT, prevVault);
          else this.storage.remove(STORAGE_KEYS.VAULT);
          if (prevSettings !== null) this.storage.setJson(STORAGE_KEYS.SETTINGS, prevSettings);
          else this.storage.remove(STORAGE_KEYS.SETTINGS);
        } catch (_restoreErr) { /* best effort rollback */ }
        throw err;
      }
      this._clearKeys();
      return this.getStatus();
    }

    changePassword(currentPassphrase, newPassphrase) {
      if (typeof newPassphrase !== 'string' || newPassphrase.length < 8) {
        throw new Error('New password must be at least 8 characters long.');
      }
      const status = this.getStatus();
      if (!status.encryption_enabled || !status.configured) {
        throw new Error('Encryption is not enabled.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      let payload;

      if (vault && (vault.version === 2 || vault.version === 3 || vault.version === 4)) {
        const currentKeys = this._verifyAndUnwrapV2(currentPassphrase, vault);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && (stored.version === 2 || stored.version === 4)) {
            payload = this._decryptPayloadV2(stored.version === 4 ? currentKeys : currentKeys.dk, stored);
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          currentKeys.ek.fill(0);
          currentKeys.dk.fill(0);
          if (currentKeys.pwBind) currentKeys.pwBind.fill(0);
        }
      } else {
        const currentKey = this._verifyVaultPassword(currentPassphrase);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && stored.ciphertext) {
            const plaintext = RCCrypto.decryptText(currentKey, stored.ciphertext);
            payload = normalizePayload(JSON.parse(plaintext));
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          currentKey.fill(0);
        }
      }

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = this._createVaultV4Record(newPassphrase, ek, dk);
        const newData = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, newData);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    async changePasswordAsync(currentPassphrase, newPassphrase, kdfOptions) {
      if (typeof newPassphrase !== 'string' || newPassphrase.length < 8) {
        throw new Error('New password must be at least 8 characters long.');
      }
      const status = this.getStatus();
      if (!status.encryption_enabled || !status.configured) {
        throw new Error('Encryption is not enabled.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
      let payload;

      if (vault && (vault.version === 2 || vault.version === 3 || vault.version === 4)) {
        const currentKeys = await this._verifyAndUnwrapV2Async(currentPassphrase, vault, kdfOptions);
        try {
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && (stored.version === 2 || stored.version === 4)) {
            payload = this._decryptPayloadV2(stored.version === 4 ? currentKeys : currentKeys.dk, stored);
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          currentKeys.ek.fill(0);
          currentKeys.dk.fill(0);
          if (currentKeys.pwBind) currentKeys.pwBind.fill(0);
        }
      } else {
        const salt = RCCrypto.b64urlDecode(vault.salt);
        const currentKey = await RCVaultCore.deriveKekAsync(
          currentPassphrase,
          salt,
          vault.iterations,
          kdfOptions || { workerUrl: KDF_WORKER_URL }
        );
        try {
          let decryptedSentinel;
          try {
            decryptedSentinel = RCCrypto.decryptText(currentKey, vault.verifier);
          } catch (_e) {
            throw new Error('Incorrect password.');
          }
          if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
            throw new Error('Incorrect password.');
          }
          const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
          if (stored && stored.encrypted && stored.ciphertext) {
            const plaintext = RCCrypto.decryptText(currentKey, stored.ciphertext);
            payload = normalizePayload(JSON.parse(plaintext));
          } else {
            payload = normalizePayload(stored);
          }
        } finally {
          currentKey.fill(0);
        }
      }

      const { ek, dk } = MLKEM768.keyGen();
      try {
        const created = await this._createVaultV4RecordAsync(newPassphrase, ek, dk, kdfOptions);
        const newData = this._encryptPayloadV2(created.vaultKeys, payload);
        this._commitVaultState(created.vaultRecord, newData);
        this._clearKeys();
        this._vaultKeys = created.vaultKeys;
      } catch (err) {
        ek.fill(0);
        dk.fill(0);
        throw err;
      }
      return this.getStatus();
    }

    resetEncryptedVault() {
      this._clearKeys();
      this.storage.remove(STORAGE_KEYS.VAULT);
      this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
      this.storage.setJson(STORAGE_KEYS.DATA, {
        encrypted: false,
        folders: [],
        todos: []
      });
      return this.getStatus();
    }

    // --- Folders & To-Do Items ---

    getState() {
      const status = this.getStatus();
      const payload = this._loadPayload();
      const sortedFolders = [...payload.folders].sort((a, b) => a.name.localeCompare(b.name));
      const foldersById = new Map(sortedFolders.map(f => [f.id, f]));
      const sortedTodos = [...payload.todos].sort((a, b) => {
        if (Boolean(a.completed) !== Boolean(b.completed)) {
          return a.completed ? 1 : -1;
        }
        return String(b.created_at || '').localeCompare(String(a.created_at || ''));
      });

      return {
        status,
        folders: sortedFolders.map(f => ({
          id: f.id,
          name: f.name,
          parent_id: f.parent_id || null,
          path: resolveFolderPath(f.id, foldersById),
          created_at: f.created_at
        })),
        todos: sortedTodos.map(t => ({
          id: t.id,
          text: t.text,
          completed: Boolean(t.completed),
          folder_id: t.folder_id || null,
          folder_path: resolveFolderPath(t.folder_id, foldersById),
          created_at: t.created_at,
          updated_at: t.updated_at || t.created_at
        }))
      };
    }

    createFolder({ name, parent_id = null } = {}) {
      const payload = this._loadPayload();
      const cleanName = sanitizeFolderName(name);
      const parentId = parent_id && parent_id !== 'root' ? parent_id : null;
      if (parentId && !payload.folders.some(f => f.id === parentId)) {
        throw new Error('Parent folder not found.');
      }
      const folder = {
        id: RCCrypto.randomUUID(),
        name: cleanName,
        parent_id: parentId,
        created_at: new Date().toISOString()
      };
      payload.folders.push(folder);
      this._savePayload(payload);

      const foldersById = new Map(payload.folders.map(f => [f.id, f]));
      return {
        ...folder,
        path: resolveFolderPath(folder.id, foldersById)
      };
    }

    deleteFolder(folderId) {
      const payload = this._loadPayload();
      const folder = payload.folders.find(f => f.id === folderId);
      if (!folder) throw new Error('Folder not found.');

      const fallbackParent = folder.parent_id || null;
      for (const t of payload.todos) {
        if (t.folder_id === folder.id) t.folder_id = fallbackParent;
      }
      for (const f of payload.folders) {
        if (f.parent_id === folder.id) f.parent_id = fallbackParent;
      }
      payload.folders = payload.folders.filter(f => f.id !== folder.id);
      this._savePayload(payload);
      return { deleted: folderId };
    }

    addTodo({ text, folder_id = null } = {}) {
      const payload = this._loadPayload();
      const trimmed = String(text || '').trim();
      if (!trimmed) {
        throw new Error('To-do text cannot be empty.');
      }
      const targetFolderId = folder_id && folder_id !== 'root' ? folder_id : null;
      if (targetFolderId && !payload.folders.some(f => f.id === targetFolderId)) {
        throw new Error('Target folder not found.');
      }

      const now = new Date().toISOString();
      const todo = {
        id: RCCrypto.randomUUID(),
        text: trimmed.slice(0, 1000),
        completed: false,
        folder_id: targetFolderId,
        created_at: now,
        updated_at: now
      };
      payload.todos.push(todo);
      this._savePayload(payload);

      const foldersById = new Map(payload.folders.map(f => [f.id, f]));
      return {
        ...todo,
        folder_path: resolveFolderPath(todo.folder_id, foldersById)
      };
    }

    toggleTodo(todoId) {
      const payload = this._loadPayload();
      const todo = payload.todos.find(t => t.id === todoId);
      if (!todo) throw new Error('To-do item not found.');

      todo.completed = !Boolean(todo.completed);
      todo.updated_at = new Date().toISOString();
      this._savePayload(payload);
      if (todo.completed) {
        try {
          if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
            const targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
            window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'to-do-list', event: 'todo-completed', value: 1 }, targetOrigin);
          }
        } catch (_err) { /* ignore */ }
      }

      const foldersById = new Map(payload.folders.map(f => [f.id, f]));
      return {
        ...todo,
        folder_path: resolveFolderPath(todo.folder_id, foldersById)
      };
    }

    updateTodo(todoId, { text = undefined, folder_id = undefined, move_to_root = false, completed = undefined } = {}) {
      const payload = this._loadPayload();
      const todo = payload.todos.find(t => t.id === todoId);
      if (!todo) throw new Error('To-do item not found.');

      if (text !== undefined) {
        const trimmed = String(text || '').trim();
        if (!trimmed) throw new Error('To-do text cannot be empty.');
        todo.text = trimmed.slice(0, 1000);
      }

      if (move_to_root || folder_id === 'root') {
        todo.folder_id = null;
      } else if (folder_id !== undefined) {
        if (folder_id === null) {
          todo.folder_id = null;
        } else {
          if (!payload.folders.some(f => f.id === folder_id)) {
            throw new Error('Target folder not found.');
          }
          todo.folder_id = folder_id;
        }
      }

      if (completed !== undefined) {
        todo.completed = Boolean(completed);
      }

      todo.updated_at = new Date().toISOString();
      this._savePayload(payload);

      const foldersById = new Map(payload.folders.map(f => [f.id, f]));
      return {
        ...todo,
        folder_path: resolveFolderPath(todo.folder_id, foldersById)
      };
    }

    deleteTodo(todoId) {
      const payload = this._loadPayload();
      const exists = payload.todos.some(t => t.id === todoId);
      if (!exists) throw new Error('To-do item not found.');
      payload.todos = payload.todos.filter(t => t.id !== todoId);
      this._savePayload(payload);
      return { deleted: todoId };
    }

    deleteCompleted({ folder_id = undefined } = {}) {
      const payload = this._loadPayload();
      const before = payload.todos.length;
      if (folder_id === undefined) {
        payload.todos = payload.todos.filter(t => !t.completed);
      } else {
        const targetId = folder_id === 'root' ? null : folder_id;
        payload.todos = payload.todos.filter(t => {
          const itemFolder = t.folder_id || null;
          if (itemFolder !== targetId) return true;
          return !t.completed;
        });
      }
      const deletedCount = before - payload.todos.length;
      if (deletedCount > 0) {
        this._savePayload(payload);
      }
      return { deleted_count: deletedCount };
    }

    setAllCompleted({ folder_id = null, completed = true } = {}) {
      const payload = this._loadPayload();
      const targetId = folder_id && folder_id !== 'root' ? folder_id : null;
      const nextCompleted = Boolean(completed);
      const now = new Date().toISOString();
      let updatedCount = 0;
      for (const t of payload.todos) {
        const itemFolder = t.folder_id || null;
        if (itemFolder === targetId && Boolean(t.completed) !== nextCompleted) {
          t.completed = nextCompleted;
          t.updated_at = now;
          updatedCount += 1;
        }
      }
      if (updatedCount > 0) {
        this._savePayload(payload);
      }
      return { updated_count: updatedCount };
    }

    exportFilesZip() {
      const payload = this._loadPayload();
      const safeFolders = payload.folders.map(f => {
        let safeName = 'folder';
        try {
          safeName = sanitizeFolderName(f.name);
        } catch {
          safeName = `folder-${String(f.id || '').slice(0, 6) || 'x'}`;
        }
        return { ...f, name: safeName };
      });
      const foldersById = new Map(safeFolders.map(f => [f.id, f]));
      const exportedAt = new Date().toISOString();

      const entries = [];
      const seenDirs = new Set();

      for (const f of safeFolders) {
        const fpath = resolveFolderPath(f.id, foldersById);
        if (fpath && !seenDirs.has(fpath)) {
          seenDirs.add(fpath);
          entries.push({ path: `${fpath}/`, isDir: true, mtime: new Date(f.created_at || exportedAt) });
        }
      }

      const rootTodos = payload.todos.filter(t => !t.folder_id || !foldersById.has(t.folder_id));
      const usedPaths = new Set();
      if (rootTodos.length > 0 || safeFolders.length === 0) {
        usedPaths.add('todos.md');
        entries.push({
          path: 'todos.md',
          content: buildFolderMarkdown({ folder_path: '/', todos: rootTodos, exported_at: exportedAt }),
          isDir: false,
          mtime: new Date(exportedAt)
        });
      }

      for (const f of safeFolders) {
        const fpath = resolveFolderPath(f.id, foldersById);
        if (!fpath) continue;
        const folderTodos = payload.todos.filter(t => t.folder_id === f.id);
        let zipPath = `${fpath}/todos.md`;
        let suffix = 2;
        while (usedPaths.has(zipPath)) {
          zipPath = `${fpath}/todos-${suffix}.md`;
          suffix += 1;
        }
        usedPaths.add(zipPath);
        entries.push({
          path: zipPath,
          content: buildFolderMarkdown({ folder_path: fpath, todos: folderTodos, exported_at: exportedAt }),
          isDir: false,
          mtime: new Date(f.created_at || exportedAt)
        });
      }

      return RCCrypto.buildZipArchive(entries);
    }
  }

  const RCTodoEngineModule = {
    RCTodoEngine,
    STORAGE_KEYS,
    sanitizeFolderName,
    resolveFolderPath,
    buildFolderMarkdown
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RCTodoEngineModule;
  }
  root.RCTodoEngine = RCTodoEngineModule;
})(typeof window !== 'undefined' ? window : globalThis);
