/**
 * rc-todo Client-Side Application Engine
 * 100% local, zero-server browser engine with hierarchical folder organization,
 * Markdown ZIP export, and optional PBKDF2-HMAC-SHA256 + AES-256-GCM encryption.
 */
(function (root) {
  'use strict';

  const RCCrypto = root.RCCrypto || (typeof require === 'function' ? require('./crypto.js') : null);
  if (!RCCrypto) throw new Error('RCCrypto must be loaded before engine.js');

  const STORAGE_KEYS = {
    SETTINGS: 'rctodo_v1_settings',
    DATA: 'rctodo_v1_data',
    VAULT: 'rctodo_v1_vault'
  };

  const DATA_VAULT_SENTINEL = 'rctodo-data-vault-v1';
  const KDF_ITERATIONS = 100000;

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
      this._ensureDefaults();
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
      const configured = Boolean(vault && vault.salt && vault.verifier && vault.iterations);
      const encryptionEnabled = Boolean(settings && settings.encryption_enabled) || configured;
      return {
        encryption_enabled: encryptionEnabled,
        configured,
        unlocked: encryptionEnabled ? Boolean(this._dataKey) : true,
        kdf: vault?.kdf || 'PBKDF2-HMAC-SHA256',
        iterations: vault?.iterations || KDF_ITERATIONS
      };
    }

    _requireUnlocked() {
      const status = this.getStatus();
      if (status.encryption_enabled && !this._dataKey) {
        throw new Error('To-do list is locked. Enter your password to decrypt.');
      }
      return status;
    }

    _verifyVaultPassword(passphrase) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Please enter your password.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.VAULT, null);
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
      const key = RCCrypto.pbkdf2Sha256(passphrase, salt, vault.iterations, 32);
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

    _loadPayload() {
      const status = this._requireUnlocked();
      const stored = this.storage.getJson(STORAGE_KEYS.DATA, null);
      if (!stored) return { folders: [], todos: [] };

      if (stored.encrypted) {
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

      const salt = RCCrypto.randomBytes(16);
      const key = RCCrypto.pbkdf2Sha256(passphrase, salt, KDF_ITERATIONS, 32);
      const verifier = RCCrypto.encryptText(key, DATA_VAULT_SENTINEL);
      const ciphertext = RCCrypto.encryptText(key, JSON.stringify(payload));

      this.storage.setJson(STORAGE_KEYS.VAULT, {
        version: 1,
        kdf: 'PBKDF2-HMAC-SHA256',
        iterations: KDF_ITERATIONS,
        salt: RCCrypto.b64urlEncode(salt),
        verifier
      });
      this.storage.setJson(STORAGE_KEYS.DATA, {
        encrypted: true,
        ciphertext
      });
      this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: true });

      if (this._dataKey) this._dataKey.fill(0);
      this._dataKey = key;
      return this.getStatus();
    }

    unlock(passphrase) {
      const key = this._verifyVaultPassword(passphrase);
      if (this._dataKey) this._dataKey.fill(0);
      this._dataKey = key;
      // Ensure stored data can actually be decrypted if present
      try {
        this._loadPayload();
      } catch (err) {
        this._dataKey.fill(0);
        this._dataKey = null;
        throw err;
      }
      return this.getStatus();
    }

    lock() {
      if (this._dataKey) {
        this._dataKey.fill(0);
        this._dataKey = null;
      }
      return this.getStatus();
    }

    disableEncryption(passphrase) {
      const status = this.getStatus();
      if (!status.encryption_enabled && !status.configured) {
        throw new Error('Encryption is not currently enabled.');
      }
      const key = this._verifyVaultPassword(passphrase);
      let payload;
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

      if (this._dataKey) {
        this._dataKey.fill(0);
        this._dataKey = null;
      }

      this.storage.setJson(STORAGE_KEYS.DATA, {
        encrypted: false,
        folders: payload.folders,
        todos: payload.todos
      });
      this.storage.remove(STORAGE_KEYS.VAULT);
      this.storage.setJson(STORAGE_KEYS.SETTINGS, { encryption_enabled: false });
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
      const currentKey = this._verifyVaultPassword(currentPassphrase);
      let payload;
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

      const newSalt = RCCrypto.randomBytes(16);
      const newKey = RCCrypto.pbkdf2Sha256(newPassphrase, newSalt, KDF_ITERATIONS, 32);
      const newVerifier = RCCrypto.encryptText(newKey, DATA_VAULT_SENTINEL);
      const newCiphertext = RCCrypto.encryptText(newKey, JSON.stringify(payload));

      this.storage.setJson(STORAGE_KEYS.VAULT, {
        version: 1,
        kdf: 'PBKDF2-HMAC-SHA256',
        iterations: KDF_ITERATIONS,
        salt: RCCrypto.b64urlEncode(newSalt),
        verifier: newVerifier
      });
      this.storage.setJson(STORAGE_KEYS.DATA, {
        encrypted: true,
        ciphertext: newCiphertext
      });

      if (this._dataKey) this._dataKey.fill(0);
      this._dataKey = newKey;
      return this.getStatus();
    }

    resetEncryptedVault() {
      if (this._dataKey) {
        this._dataKey.fill(0);
        this._dataKey = null;
      }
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
      if (rootTodos.length > 0 || safeFolders.length === 0) {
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
        entries.push({
          path: `${fpath}/todos.md`,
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
