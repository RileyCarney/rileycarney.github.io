(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OpfsScratchStore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const SCRATCH_DIR_NAME = 'rc-sql-bench-scratch';
  const SNAPSHOT_FILE = 'workspace.json';

  function getActiveCryptoHandle() {
    try {
      const sess = typeof globalThis !== 'undefined' ? globalThis.RCSession : null;
      if (sess && typeof sess.isAuthenticated === 'function' && sess.isAuthenticated() && typeof sess.getCryptoHandle === 'function') {
        return sess.getCryptoHandle();
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  class OpfsScratchStore {
    constructor(options) {
      const opts = options || {};
      this.dirName = opts.dirName || SCRATCH_DIR_NAME;
      this.mode = 'memory';
      this.memoryFiles = new Map();
      this.reason = null;
      this.quota = null;
      this._dirHandle = null;
    }

    async probe() {
      this.quota = null;
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (!nav || !nav.storage) {
        this.mode = 'memory';
        this.reason = 'Storage API unavailable; running in memory.';
        return { mode: this.mode, available: false, reason: this.reason, quota: null };
      }

      if (typeof nav.storage.estimate === 'function') {
        try {
          const est = await nav.storage.estimate();
          this.quota = {
            usage: est.usage || 0,
            quota: est.quota || 0
          };
        } catch (_e) {
          this.quota = null;
        }
      }

      if (typeof nav.storage.getDirectory !== 'function') {
        this.mode = 'memory';
        this.reason = 'OPFS unavailable in this browser; using in-memory storage.';
        return { mode: this.mode, available: false, reason: this.reason, quota: this.quota };
      }

      try {
        const rootDir = await nav.storage.getDirectory();
        this._dirHandle = await rootDir.getDirectoryHandle(this.dirName, { create: true });
        this.mode = 'opfs';
        this.reason = null;
        return { mode: this.mode, available: true, reason: null, quota: this.quota };
      } catch (err) {
        this.mode = 'memory';
        this._dirHandle = null;
        this.reason = err && err.name === 'SecurityError'
          ? 'OPFS blocked by iframe sandbox or private mode; using in-memory storage.'
          : 'OPFS unavailable (' + (err && err.message ? err.message : 'unknown error') + '); using in-memory storage.';
        return { mode: this.mode, available: false, reason: this.reason, quota: this.quota };
      }
    }

    async _ensureDir() {
      if (this.mode !== 'opfs') return null;
      if (this._dirHandle) return this._dirHandle;
      const res = await this.probe();
      return res.available ? this._dirHandle : null;
    }

    async writeSnapshot(name, data) {
      const fileName = name || SNAPSHOT_FILE;
      const text = typeof data === 'string' ? data : JSON.stringify(data);
      const handle = getActiveCryptoHandle();
      const dir = await this._ensureDir();
      if (!dir) {
        this.memoryFiles.set(fileName, text);
        return { mode: 'memory', bytes: text.length };
      }
      if (!handle) {
        // Keep unauthenticated scratch data strictly in memory instead of writing plaintext to OPFS.
        this.memoryFiles.set(fileName, text);
        return { mode: 'memory', bytes: text.length };
      }
      const payload = JSON.stringify({
        __rc_opfs_enc: true,
        env: handle.encrypt('opfs:sql-bench', fileName, text)
      });
      try {
        const fh = await dir.getFileHandle(fileName, { create: true });
        if (typeof fh.createWritable === 'function') {
          const writable = await fh.createWritable();
          await writable.write(payload);
          await writable.close();
          return { mode: 'opfs', bytes: payload.length, encrypted: true };
        }
        // Fallback if createWritable is unavailable on main thread
        this.memoryFiles.set(fileName, text);
        return { mode: 'memory', bytes: text.length };
      } catch (err) {
        if (err && (err.name === 'QuotaExceededError' || err.name === 'SecurityError')) {
          this.mode = 'memory';
          this.reason = 'OPFS write failed (' + err.name + '); falling back to memory.';
        }
        this.memoryFiles.set(fileName, text);
        return { mode: 'memory', bytes: text.length, fallback: true };
      }
    }

    async readSnapshot(name) {
      const fileName = name || SNAPSHOT_FILE;
      const dir = await this._ensureDir();
      if (dir) {
        try {
          const fh = await dir.getFileHandle(fileName, { create: false });
          const file = await fh.getFile();
          const text = await file.text();
          if (text) {
            const parsed = JSON.parse(text);
            if (parsed && parsed.__rc_opfs_enc && parsed.env) {
              const handle = getActiveCryptoHandle();
              if (!handle) return null;
              const dec = handle.decrypt('opfs:sql-bench', fileName, parsed.env);
              return JSON.parse(dec);
            }
            return parsed;
          }
          return null;
        } catch (_e) {
          // Fall through to memoryFiles
        }
      }
      if (this.memoryFiles.has(fileName)) {
        const raw = this.memoryFiles.get(fileName);
        return typeof raw === 'string' ? JSON.parse(raw) : raw;
      }
      return null;
    }

    async removeSnapshot(name) {
      const fileName = name || SNAPSHOT_FILE;
      this.memoryFiles.delete(fileName);
      const dir = await this._ensureDir();
      if (dir) {
        try {
          await dir.removeEntry(fileName);
        } catch (_e) { /* ignore if missing */ }
      }
    }

    async listSnapshots() {
      const names = new Set(this.memoryFiles.keys());
      const dir = await this._ensureDir();
      if (dir && typeof dir.keys === 'function') {
        try {
          for await (const key of dir.keys()) {
            names.add(key);
          }
        } catch (_e) { /* ignore */ }
      }
      return Array.from(names);
    }

    async wipeAll() {
      this.memoryFiles.clear();
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (nav && nav.storage && typeof nav.storage.getDirectory === 'function') {
        try {
          const rootDir = await nav.storage.getDirectory();
          await rootDir.removeEntry(this.dirName, { recursive: true });
          this._dirHandle = null;
          return { wiped: true, mode: 'opfs' };
        } catch (_e) {
          this._dirHandle = null;
        }
      }
      return { wiped: true, mode: 'memory' };
    }
  }

  function registerLogoutCleanup(win, onWipe) {
    if (!win || typeof win.addEventListener !== 'function') return function () {};
    const handler = function (ev) {
      const detail = ev && ev.detail;
      if (detail && detail.authenticated === false && typeof onWipe === 'function') {
        try { onWipe(detail.reason || 'logout'); } catch (_e) { /* ignore */ }
      }
    };
    const explicitHandler = function () {
      if (typeof onWipe === 'function') {
        try { onWipe('explicit'); } catch (_e) { /* ignore */ }
      }
    };
    win.addEventListener('carnsi:auth-changed', handler);
    win.addEventListener('rc-sql-bench:wipe', explicitHandler);
    let parentBound = false;
    try {
      if (win.parent && win.parent !== win && typeof win.parent.addEventListener === 'function') {
        win.parent.addEventListener('carnsi:auth-changed', handler);
        parentBound = true;
      }
    } catch (_e) { /* cross-origin iframe */ }

    return function unregister() {
      win.removeEventListener('carnsi:auth-changed', handler);
      win.removeEventListener('rc-sql-bench:wipe', explicitHandler);
      if (parentBound) {
        try { win.parent.removeEventListener('carnsi:auth-changed', handler); } catch (_e) { /* ignore */ }
      }
    };
  }

  return {
    SCRATCH_DIR_NAME,
    SNAPSHOT_FILE,
    OpfsScratchStore,
    registerLogoutCleanup
  };
});
