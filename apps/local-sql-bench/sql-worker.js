/* Dedicated Web Worker hosting Pure-JS SQL Engine + OPFS Scratch VFS */
'use strict';

importScripts('sql-engine.js');

const SCRATCH_DIR_NAME = 'rc-sql-bench-scratch';
const SNAPSHOT_FILE = 'workspace.json';

const engine = new self.LocalSqlEngine.LocalSqlEngine();
let storageMode = 'memory';
let opfsWarning = null;
let scratchDirHandle = null;

async function probeOpfs() {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      storageMode = 'memory';
      opfsWarning = 'OPFS unavailable in this browser; using in-memory workspace.';
      return false;
    }
    const rootDir = await navigator.storage.getDirectory();
    scratchDirHandle = await rootDir.getDirectoryHandle(SCRATCH_DIR_NAME, { create: true });
    storageMode = 'opfs';
    opfsWarning = null;
    return true;
  } catch (err) {
    storageMode = 'memory';
    scratchDirHandle = null;
    opfsWarning = err && err.name === 'SecurityError'
      ? 'OPFS blocked by iframe sandbox or private browsing; running in memory.'
      : 'OPFS unavailable; running in memory.';
    return false;
  }
}

async function writeOpfsSnapshot(stateObj) {
  if (storageMode !== 'opfs' || !scratchDirHandle) {
    return { persisted: false, storageMode: 'memory' };
  }
  const encoded = new TextEncoder().encode(JSON.stringify(stateObj));
  let handle = null;
  try {
    const fh = await scratchDirHandle.getFileHandle(SNAPSHOT_FILE, { create: true });
    if (typeof fh.createSyncAccessHandle === 'function') {
      handle = await fh.createSyncAccessHandle();
      handle.truncate(0);
      handle.write(encoded, { at: 0 });
      handle.flush();
      return { persisted: true, storageMode: 'opfs', bytes: encoded.byteLength };
    }
    if (typeof fh.createWritable === 'function') {
      const writable = await fh.createWritable();
      await writable.write(encoded);
      await writable.close();
      return { persisted: true, storageMode: 'opfs', bytes: encoded.byteLength };
    }
    return { persisted: false, storageMode: 'memory' };
  } catch (err) {
    if (err && (err.name === 'QuotaExceededError' || err.name === 'SecurityError')) {
      storageMode = 'memory';
      opfsWarning = 'OPFS write failed (' + err.name + '); falling back to memory.';
    }
    return { persisted: false, storageMode: 'memory', error: err && err.message };
  } finally {
    if (handle) {
      try { handle.close(); } catch (_e) { /* ignore */ }
    }
  }
}

async function readOpfsSnapshot() {
  if (storageMode !== 'opfs' || !scratchDirHandle) {
    return { restored: false, storageMode: 'memory' };
  }
  let handle = null;
  try {
    const fh = await scratchDirHandle.getFileHandle(SNAPSHOT_FILE, { create: false });
    let text = '';
    if (typeof fh.createSyncAccessHandle === 'function') {
      handle = await fh.createSyncAccessHandle();
      const size = handle.getSize();
      if (size === 0) return { restored: false, storageMode: 'opfs' };
      const buf = new Uint8Array(size);
      handle.read(buf, { at: 0 });
      text = new TextDecoder().decode(buf);
    } else {
      const file = await fh.getFile();
      text = await file.text();
    }
    if (!text) return { restored: false, storageMode: 'opfs' };
    const parsed = JSON.parse(text);
    engine.importState(parsed);
    return { restored: true, storageMode: 'opfs', schema: engine.getSchema() };
  } catch (_e) {
    return { restored: false, storageMode };
  } finally {
    if (handle) {
      try { handle.close(); } catch (_e) { /* ignore */ }
    }
  }
}

async function wipeOpfsScratch() {
  engine.clear();
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.getDirectory === 'function') {
      const rootDir = await navigator.storage.getDirectory();
      await rootDir.removeEntry(SCRATCH_DIR_NAME, { recursive: true });
      scratchDirHandle = null;
      if (storageMode === 'opfs') {
        scratchDirHandle = await rootDir.getDirectoryHandle(SCRATCH_DIR_NAME, { create: true });
      }
    }
  } catch (_e) { /* ignore */ }
  return { cleared: true, storageMode };
}

self.onmessage = async function (ev) {
  const msg = ev.data || {};
  const id = msg.id;
  const type = msg.type;
  const payload = msg.payload || {};

  try {
    let result = null;
    switch (type) {
      case 'init':
        await probeOpfs();
        result = { backend: 'pure-js-worker', storageMode, warning: opfsWarning };
        break;
      case 'createTable':
        result = engine.createTable(payload.name, payload.columns, payload.options);
        break;
      case 'insertBatch':
        result = { inserted: engine.insertRows(payload.tableName, payload.columns, payload.rows || []) };
        break;
      case 'dropTable':
        result = { dropped: engine.dropTable(payload.name, payload.ifExists) };
        break;
      case 'exec':
        result = engine.exec(payload.sql, payload.params);
        break;
      case 'execPaged':
        result = engine.execPaged(payload.sql, payload.options);
        break;
      case 'schema':
        result = engine.getSchema();
        break;
      case 'exportSnapshot':
        result = engine.exportState();
        break;
      case 'importSnapshot':
        engine.importState(payload.state);
        result = engine.getSchema();
        break;
      case 'persistOpfs':
        result = await writeOpfsSnapshot(engine.exportState());
        break;
      case 'restoreOpfs':
        result = await readOpfsSnapshot();
        break;
      case 'wipeOpfs':
        result = await wipeOpfsScratch();
        break;
      default:
        throw new Error('Unknown worker message type: ' + type);
    }
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err && err.message ? err.message : String(err),
      line: err && err.line != null ? err.line : null,
      column: err && err.column != null ? err.column : null
    });
  }
};
