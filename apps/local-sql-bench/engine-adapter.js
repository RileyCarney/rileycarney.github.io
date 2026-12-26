(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sql-engine.js'));
  } else {
    root.SqlEngineAdapter = factory(root.LocalSqlEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (LocalSqlEngine) {
  'use strict';

  const registeredFactories = new Map();

  function registerEngineFactory(name, factory) {
    registeredFactories.set(String(name), factory);
  }

  // Default pure-JS engine adapter (zero-dependency, offline-first).
  // Swap in a future 'sqlite-wasm' or 'duckdb-wasm' build via registerEngineFactory().
  function createInMemoryAdapter(options) {
    const opts = options || {};
    const engine = opts.engine || new LocalSqlEngine.LocalSqlEngine();
    return {
      backend: 'pure-js-inline',
      storageMode: 'memory',
      warning: opts.warning || null,

      async init() {
        return { backend: this.backend, storageMode: this.storageMode, warning: this.warning };
      },
      async createTable(name, columns, tableOpts) {
        return engine.createTable(name, columns, tableOpts);
      },
      async insertRows(tableName, columns, rows) {
        return engine.insertRows(tableName, columns, rows);
      },
      async dropTable(name, ifExists) {
        return engine.dropTable(name, ifExists);
      },
      async exec(sql, params) {
        return engine.exec(sql, params);
      },
      async execPaged(sql, pageOpts) {
        return engine.execPaged(sql, pageOpts);
      },
      async getSchema() {
        return engine.getSchema();
      },
      async exportSnapshot() {
        return engine.exportState();
      },
      async importSnapshot(state) {
        engine.importState(state);
        return engine.getSchema();
      },
      async clearAll() {
        engine.clear();
        return { cleared: true };
      },
      async cancel() {
        return { cancelled: false, reason: 'Inline engine runs synchronously.' };
      },
      dispose() {
        engine.clear();
      }
    };
  }

  function createWorkerAdapter(options) {
    const opts = options || {};
    const workerUrl = opts.workerUrl || 'sql-worker.js';
    let worker = null;
    let nextReqId = 1;
    let pending = new Map();
    let backend = 'pure-js-worker';
    let storageMode = 'memory';
    let warning = null;
    let lastSnapshot = null;

    function spawn() {
      worker = new Worker(workerUrl);
      worker.onmessage = function (ev) {
        const msg = ev.data || {};
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (msg.ok) {
          entry.resolve(msg.result);
        } else {
          const err = new Error(msg.error || 'Worker query failed');
          if (msg.line != null) err.line = msg.line;
          if (msg.column != null) err.column = msg.column;
          entry.reject(err);
        }
      };
      worker.onerror = function (err) {
        const message = (err && err.message) || 'SQL worker crashed';
        for (const entry of pending.values()) {
          entry.reject(new Error(message));
        }
        pending.clear();
      };
    }

    function send(type, payload) {
      return new Promise(function (resolve, reject) {
        if (!worker) {
          reject(new Error('SQL worker is not initialized'));
          return;
        }
        const id = nextReqId++;
        pending.set(id, { resolve, reject });
        try {
          worker.postMessage({ id, type, payload });
        } catch (err) {
          pending.delete(id);
          reject(err);
        }
      });
    }

    return {
      get backend() { return backend; },
      get storageMode() { return storageMode; },
      get warning() { return warning; },

      async init() {
        spawn();
        const res = await send('init', {});
        backend = res.backend || 'pure-js-worker';
        storageMode = res.storageMode || 'memory';
        warning = res.warning || null;
        return { backend, storageMode, warning };
      },

      async createTable(name, columns, tableOpts) {
        const schema = await send('createTable', { name, columns, options: tableOpts });
        return schema;
      },

      async insertRows(tableName, columns, rows) {
        const res = await send('insertBatch', { tableName, columns, rows });
        return res.inserted;
      },

      async dropTable(name, ifExists) {
        return send('dropTable', { name, ifExists });
      },

      async exec(sql, params) {
        return send('exec', { sql, params });
      },

      async execPaged(sql, pageOpts) {
        return send('execPaged', { sql, options: pageOpts });
      },

      async getSchema() {
        return send('schema', {});
      },

      async exportSnapshot() {
        const snap = await send('exportSnapshot', {});
        lastSnapshot = snap;
        return snap;
      },

      async importSnapshot(state) {
        lastSnapshot = state;
        return send('importSnapshot', { state });
      },

      async persistScratch() {
        const res = await send('persistOpfs', {});
        if (res && res.storageMode) storageMode = res.storageMode;
        return res;
      },

      async restoreScratch() {
        return send('restoreOpfs', {});
      },

      async clearAll() {
        lastSnapshot = null;
        return send('wipeOpfs', {});
      },

      async cancel() {
        if (!worker) return { cancelled: false };
        // Reject in-flight requests cleanly
        for (const entry of pending.values()) {
          entry.reject(new Error('Query cancelled by user.'));
        }
        pending.clear();
        try { worker.terminate(); } catch (_e) { /* ignore */ }
        spawn();
        const res = await send('init', {});
        storageMode = res.storageMode || storageMode;
        // Restore from OPFS scratch or cached snapshot
        const restored = await send('restoreOpfs', {});
        if ((!restored || !restored.restored) && lastSnapshot) {
          await send('importSnapshot', { state: lastSnapshot });
        }
        return { cancelled: true, restored: Boolean(restored && restored.restored) || Boolean(lastSnapshot) };
      },

      dispose() {
        for (const entry of pending.values()) {
          entry.reject(new Error('Adapter disposed.'));
        }
        pending.clear();
        if (worker) {
          try { worker.terminate(); } catch (_e) { /* ignore */ }
          worker = null;
        }
      }
    };
  }

  async function createAdapter(options) {
    const opts = options || {};
    if (opts.engineName && registeredFactories.has(opts.engineName)) {
      return registeredFactories.get(opts.engineName)(opts);
    }

    const canUseWorker = opts.preferWorker !== false && typeof Worker === 'function';
    if (canUseWorker) {
      const workerAdapter = createWorkerAdapter(opts);
      try {
        await workerAdapter.init();
        return workerAdapter;
      } catch (err) {
        workerAdapter.dispose();
        const inline = createInMemoryAdapter({
          warning: 'Dedicated Worker blocked or unavailable; running inline in memory.'
        });
        await inline.init();
        return inline;
      }
    }

    const inline = createInMemoryAdapter({ warning: opts.warning || null });
    await inline.init();
    return inline;
  }

  return {
    createAdapter,
    createInMemoryAdapter,
    createWorkerAdapter,
    registerEngineFactory
  };
});
