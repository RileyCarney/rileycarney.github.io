/* ==========================================================================
   apps/local-media-studio/opfs-scratch.js
   Ephemeral OPFS scratch writer/reader with automatic bounded in-memory
   fallback and purge-on-unload / purge-on-reset / stale-boot cleanup.
   Zero external dependencies. Zero persistent browser storage.
   UMD: window.MediaOpfsScratch / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaOpfsScratch = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCRATCH_DIR_NAME = 'local-media-studio-scratch';
  const DEFAULT_MAX_MEMORY_BYTES = 128 * 1024 * 1024; // 128 MB fallback cap

  function getStorageRoot(customStorage) {
    if (customStorage) return customStorage;
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
      return navigator.storage;
    }
    return null;
  }

  async function purgeStaleScratch(options) {
    const opts = options || {};
    const storage = getStorageRoot(opts.storage);
    if (!storage) return { purged: false, reason: 'opfs-unavailable' };
    try {
      const root = await storage.getDirectory();
      if (typeof root.removeEntry === 'function') {
        await root.removeEntry(SCRATCH_DIR_NAME, { recursive: true });
      }
      return { purged: true, reason: 'removed' };
    } catch (err) {
      // NotFoundError is expected when already clean
      if (err && (err.name === 'NotFoundError' || /not found/i.test(err.message || ''))) {
        return { purged: true, reason: 'already-clean' };
      }
      return { purged: false, reason: (err && err.message) || 'purge-failed' };
    }
  }

  function getActiveCryptoHandle() {
    try {
      const sess = typeof globalThis !== 'undefined' ? globalThis.RCSession : null;
      if (sess && typeof sess.isAuthenticated === 'function' && sess.isAuthenticated() && typeof sess.getCryptoHandle === 'function') {
        return sess.getCryptoHandle();
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function createScratchSession(options) {
    const opts = options || {};
    const maxMemoryBytes = Math.max(1024, Number(opts.maxMemoryBytes) || DEFAULT_MAX_MEMORY_BYTES);
    const sessionId = (opts.sessionId || ('exp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8))) + '.bin';
    const storage = getStorageRoot(opts.storage);

    let mode = 'memory';
    let dirHandle = null;
    let fileHandle = null;
    let writable = null;
    let memoryChunks = [];
    let bytesWritten = 0;
    let truncated = false;
    let disposed = false;

    async function init() {
      if (storage && !opts.forceMemory) {
        try {
          const root = await storage.getDirectory();
          dirHandle = await root.getDirectoryHandle(SCRATCH_DIR_NAME, { create: true });
          fileHandle = await dirHandle.getFileHandle(sessionId, { create: true });
          if (typeof fileHandle.createWritable === 'function') {
            writable = await fileHandle.createWritable();
            mode = 'opfs';
            return { mode, fileName: sessionId, maxBytes: Infinity };
          }
        } catch (_) {
          // Fall back cleanly to bounded memory buffer
          dirHandle = null;
          fileHandle = null;
          writable = null;
        }
      }
      mode = 'memory';
      memoryChunks = [];
      bytesWritten = 0;
      truncated = false;
      return { mode, fileName: sessionId, maxBytes: maxMemoryBytes };
    }

    async function writeChunk(chunk) {
      if (disposed) throw new Error('Scratch session already purged');
      const data = chunk instanceof Uint8Array
        ? chunk
        : new Uint8Array(chunk instanceof ArrayBuffer ? chunk : chunk.buffer);

      if (mode === 'opfs' && writable) {
        await writable.write(data);
        bytesWritten += data.length;
        return { bytesWritten, mode, truncated: false };
      }

      if (bytesWritten + data.length > maxMemoryBytes) {
        truncated = true;
        throw new RangeError('In-memory export buffer exceeded ' + Math.round(maxMemoryBytes / (1024 * 1024)) + ' MB limit');
      }
      memoryChunks.push(data.slice());
      bytesWritten += data.length;
      return { bytesWritten, mode, truncated };
    }

    async function finalize(mimeType) {
      if (disposed) throw new Error('Scratch session already purged');
      if (mode === 'opfs' && writable && fileHandle) {
        await writable.close();
        writable = null;
        const file = await fileHandle.getFile();
        const rawText = await file.text();
        let buf;
        const handle = getActiveCryptoHandle();
        if (handle && rawText && rawText.startsWith('{')) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && parsed.__rc_opfs_enc && parsed.env) {
              buf = handle.decryptChunked('opfs:media', sessionId, parsed.env);
            }
          } catch (_e) { /* fall through to raw bytes */ }
        }
        if (!buf) {
          buf = new Uint8Array(await file.arrayBuffer());
        }
        await purge();
        return { bytes: buf, mimeType: mimeType || 'application/octet-stream', totalBytes: buf.length, mode: 'opfs', truncated: false };
      }

      const out = new Uint8Array(bytesWritten);
      let off = 0;
      for (let i = 0; i < memoryChunks.length; i++) {
        out.set(memoryChunks[i], off);
        off += memoryChunks[i].length;
        memoryChunks[i].fill(0);
      }
      await purge();
      return { bytes: out, mimeType: mimeType || 'application/octet-stream', totalBytes: out.length, mode: 'memory', truncated };
    }

    async function purge() {
      disposed = true;
      memoryChunks = [];
      bytesWritten = 0;

      if (writable) {
        try {
          if (typeof writable.abort === 'function') await writable.abort();
          else if (typeof writable.close === 'function') await writable.close();
        } catch (_) {
          // ignore cleanup errors
        }
        writable = null;
      }

      if (dirHandle && typeof dirHandle.removeEntry === 'function') {
        try {
          await dirHandle.removeEntry(sessionId);
        } catch (_) {
          // ignore if already removed
        }
      }
      fileHandle = null;
      dirHandle = null;
    }

    return {
      init,
      writeChunk,
      finalize,
      purge,
      abort: purge,
      get mode() { return mode; },
      get bytesWritten() { return bytesWritten; },
      get fileName() { return sessionId; }
    };
  }

  return {
    SCRATCH_DIR_NAME,
    DEFAULT_MAX_MEMORY_BYTES,
    purgeStaleScratch,
    createScratchSession
  };
});
