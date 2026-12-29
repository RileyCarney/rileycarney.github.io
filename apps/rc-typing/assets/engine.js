/**
 * rc-typing Client-Side Application Engine
 * Replaces the FastAPI backend, SQLite database, Ed25519/AES-256-GCM KeyStore,
 * and RFC 6962 Transparency Log with a 100% local, zero-server browser engine.
 */
(function (root) {
  'use strict';

  const RCCrypto = root.RCCrypto || (typeof require === 'function' ? require('./crypto.js') : null);
  if (!RCCrypto) throw new Error('RCCrypto must be loaded before engine.js');
  const Argon2id = root.Argon2id || (typeof require === 'function' ? require('../../system/crypto/argon2id.js') : null);
  if (!Argon2id) throw new Error('Argon2id must be loaded before engine.js');

  const STORAGE_KEYS = {
    KEYS: 'rctyping_v1_keys',
    SETTINGS: 'rctyping_v1_settings',
    CERTIFICATES: 'rctyping_v1_certificates',
    REGISTRY_LOG: 'rctyping_v1_registry_log',
    DATA: 'rctyping_v1_data',
    DATA_VAULT: 'rctyping_v1_data_vault'
  };

  const DATA_VAULT_SENTINEL = 'rctyping-data-vault-v1';
  const DATA_VAULT_SENTINEL_V2 = 'rctyping-data-vault-v2';
  const DATA_VAULT_KDF_ITERATIONS = 100000;
  const DATA_VAULT_ARGON2_PARAMS = Object.freeze({ m: 65536, t: 3, p: 1, v: 19 });
  const KDF_WORKER_URL = '../system/crypto/kdf-worker.js';

  // --- Safe Storage Adapter (localStorage with in-memory fallback) ---

  class StorageAdapter {
    constructor(backend = null) {
      this._mem = new Map();
      this._backend = backend;
      if (!this._backend) {
        try {
          if (typeof globalThis.localStorage !== 'undefined') {
            const probe = '__rctyping_probe__';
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
  }

  // --- Helpers matching Python models.py & routes.py ---

  function sanitizeDisplayName(name) {
    if (!name) return 'Anonymous';
    const normalized = String(name).normalize('NFC');
    let cleaned = '';
    for (const ch of normalized) {
      const cp = ch.codePointAt(0);
      // Strip ASCII/Unicode control chars (C0, DEL, C1)
      if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) continue;
      // Strip bidi overrides & zero-width format characters
      if ((cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069)) continue;
      if (cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0xfeff) continue;
      // Strip Unicode Cc, Cf, Cs, Co, Cn categories via property escapes when supported
      try {
        if (/^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]$/u.test(ch)) continue;
      } catch {
        // Fallback already handled above
      }
      cleaned += ch;
    }
    const collapsed = cleaned.trim().replace(/\s+/g, ' ');
    if (!collapsed) return 'Anonymous';
    return collapsed.slice(0, 64);
  }

  function sanitizeFolderName(name) {
    let cleaned = String(name || '').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '-');
    cleaned = cleaned.replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
    if (!cleaned || cleaned === '.' || cleaned === '..') {
      throw new Error('Folder name must be a valid non-empty name');
    }
    return cleaned.slice(0, 128);
  }

  function slugifyFilename(text, customName = null) {
    const raw = (customName || '').trim();
    let slug = '';
    if (raw) {
      const base = raw.replace(/\.md$/i, '');
      slug = base.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[-._]+|[-._]+$/g, '');
    } else {
      const words = (String(text || '').toLowerCase().match(/[a-z0-9]+/g) || []).slice(0, 6);
      slug = words.join('-');
    }
    if (!slug || slug === '.' || slug === '..') {
      slug = `thought-${RCCrypto.bytesToHex(RCCrypto.randomBytes(4))}`;
    }
    return `${slug.slice(0, 120)}.md`;
  }

  function formatDurationHuman(durationMs) {
    const seconds = Math.max(0, durationMs / 1000);
    if (seconds < 60) return `${seconds.toFixed(1)}s`;
    const mins = Math.floor(seconds / 60);
    const rem = seconds % 60;
    return `${mins}m ${rem.toFixed(1)}s`;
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

  function buildThoughtMarkdown({ filename, content, wpm, duration_ms, folder_path, created_at }) {
    const title = filename.endsWith('.md') ? filename.slice(0, -3) : filename;
    const totalTime = formatDurationHuman(duration_ms);
    const folderDisplay = folder_path || '/';
    return (
      '---\n' +
      `title: "${escapeYamlDoubleQuoted(title)}"\n` +
      `created_at: ${escapeYamlDoubleQuoted(created_at)}\n` +
      `wpm: ${Number(wpm) || 0}\n` +
      `duration_ms: ${Number(duration_ms) || 0}\n` +
      `total_time: ${escapeYamlDoubleQuoted(totalTime)}\n` +
      `folder: "${escapeYamlDoubleQuoted(folderDisplay)}"\n` +
      '---\n\n' +
      `${content}\n`
    );
  }

  function roundTo(val, decimals) {
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
  }

  // --- Keystroke Replay & Scoring (exact port of scoring.py) ---

  function replayKeystrokes(events, maxLen = Infinity) {
    const buffer = [];
    for (const ev of events) {
      if (ev.type !== 'keydown') continue;
      const key = ev.key;
      if (key === 'Backspace') {
        if (buffer.length > 0) buffer.pop();
      } else if (key === 'Enter') {
        if (buffer.length < maxLen) buffer.push('\n');
      } else if (key === 'Tab') {
        for (let i = 0; i < 4 && buffer.length < maxLen; i++) {
          buffer.push(' ');
        }
      } else if (typeof key === 'string' && key.length === 1) {
        if (buffer.length < maxLen) buffer.push(key);
      }
    }
    return buffer.join('');
  }

  function computeMetrics(targetText, events, serverDurationMs, maxClockSkewMs = 4000) {
    const keydownEvents = events.filter(e => e.type === 'keydown');
    if (keydownEvents.length === 0) {
      return {
        metrics: {
          net_wpm: 0.0,
          raw_wpm: 0.0,
          accuracy: 0.0,
          consistency: 0.0,
          duration_ms: serverDurationMs,
          chars_total: 0,
          chars_correct: 0,
          chars_incorrect: 0
        },
        reconstructed: ''
      };
    }

    let firstT = Infinity;
    let lastT = -Infinity;
    for (const e of keydownEvents) {
      if (e.t_ms < firstT) firstT = e.t_ms;
      if (e.t_ms > lastT) lastT = e.t_ms;
    }
    const clientDuration = Math.max(1, lastT - firstT);
    const durationMs = Math.abs(clientDuration - serverDurationMs) > maxClockSkewMs
      ? Math.max(clientDuration, serverDurationMs)
      : clientDuration;
    const durationMinutes = Math.max(1, durationMs) / 60000.0;

    const reconstructed = replayKeystrokes(keydownEvents, targetText.length);
    const minLen = Math.min(reconstructed.length, targetText.length);
    let charsCorrect = 0;
    for (let i = 0; i < minLen; i++) {
      if (reconstructed[i] === targetText[i]) charsCorrect++;
    }
    const charsIncorrect = reconstructed.length - charsCorrect;

    let charsTotal = 0;
    for (const e of keydownEvents) {
      if (e.key === 'Tab') charsTotal += 4;
      else if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace') charsTotal += 1;
    }
    charsTotal = Math.max(charsTotal, charsCorrect);

    const netWpm = roundTo((charsCorrect / 5.0) / durationMinutes, 1);
    const rawWpm = roundTo((charsTotal / 5.0) / durationMinutes, 1);
    const rawAccuracy = charsCorrect / Math.max(1, reconstructed.length);
    const accuracy = roundTo(Math.max(0.0, Math.min(1.0, rawAccuracy)), 3);

    const ikis = [];
    for (let i = 1; i < keydownEvents.length; i++) {
      const delta = keydownEvents[i].t_ms - keydownEvents[i - 1].t_ms;
      if (delta >= 0) ikis.push(delta);
    }

    let consistency = 0.0;
    if (ikis.length > 0) {
      const meanIki = ikis.reduce((a, b) => a + b, 0) / ikis.length;
      const variance = ikis.reduce((acc, x) => acc + Math.pow(x - meanIki, 2), 0) / ikis.length;
      const stddev = Math.sqrt(variance);
      const cv = stddev / Math.max(1.0, meanIki);
      consistency = roundTo(Math.max(0.0, Math.min(1.0, 1.0 - cv * 0.5)), 2);
    }

    return {
      metrics: {
        net_wpm: netWpm,
        raw_wpm: rawWpm,
        accuracy,
        consistency,
        duration_ms: durationMs,
        chars_total: charsTotal,
        chars_correct: charsCorrect,
        chars_incorrect: charsIncorrect
      },
      reconstructed
    };
  }

  // --- Anti-Cheat Heuristics (exact port of anticheat.py) ---

  function bisectLeft(arr, target, lo = 0) {
    let low = lo;
    let high = arr.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (arr[mid] < target) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  function evaluateKeystrokeIntegrity(
    events,
    serverDurationMs,
    {
      minHumanIkiMs = 0.0,
      minIkiStddevMs = 4.0,
      maxClockSkewMs = 4000,
      targetLength = 0,
      reconstructedLength = 0
    } = {}
  ) {
    const flags = [];
    const keydownEvents = events.filter(e => e.type === 'keydown');
    if (keydownEvents.length === 0) {
      return { integrity: 'flagged', flags: ['no_events'] };
    }
    if (keydownEvents.length < 10) {
      flags.push('insufficient_events');
    }
    if (targetLength > 0 && reconstructedLength < Math.floor(targetLength * 0.8)) {
      flags.push('incomplete_passage');
    }
    if (events.some(e => e.is_trusted === false)) {
      flags.push('untrusted_browser_event');
    }

    let firstT = Infinity;
    let lastT = -Infinity;
    for (const e of keydownEvents) {
      if (e.t_ms < firstT) firstT = e.t_ms;
      if (e.t_ms > lastT) lastT = e.t_ms;
    }
    const clientDuration = lastT - firstT;
    const skew = Math.abs(clientDuration - serverDurationMs);
    if (skew > maxClockSkewMs) {
      flags.push(`clock_skew_excessive_${skew}ms`);
    }

    const ikis = [];
    let nonMonotonic = false;
    for (let i = 1; i < keydownEvents.length; i++) {
      const delta = keydownEvents[i].t_ms - keydownEvents[i - 1].t_ms;
      if (delta < 0) nonMonotonic = true;
      else ikis.push(delta);
    }
    if (nonMonotonic) {
      flags.push('non_monotonic_timestamps');
    }

    if (ikis.length > 0) {
      const meanIki = ikis.reduce((a, b) => a + b, 0) / ikis.length;
      const variance = ikis.reduce((acc, x) => acc + Math.pow(x - meanIki, 2), 0) / ikis.length;
      const stddevIki = Math.sqrt(variance);

      if (minHumanIkiMs > 0 && meanIki < minHumanIkiMs) {
        flags.push(`inhuman_speed_iki_${meanIki.toFixed(1)}ms`);
      }

      const effectiveMinStddev = Math.min(minIkiStddevMs, meanIki * 0.08);
      if (ikis.length >= 20 && effectiveMinStddev > 0 && stddevIki < effectiveMinStddev) {
        flags.push(`uniform_timing_loop_stddev_${stddevIki.toFixed(2)}ms`);
      }
    }

    // Key Dwell Times
    const keyupDict = new Map();
    for (const e of events) {
      if (e.type === 'keyup') {
        if (!keyupDict.has(e.key)) keyupDict.set(e.key, []);
        keyupDict.get(e.key).push(e.t_ms);
      }
    }
    for (const list of keyupDict.values()) {
      list.sort((a, b) => a - b);
    }

    const dwells = [];
    const cursors = new Map();
    for (const kd of keydownEvents) {
      const kuList = keyupDict.get(kd.key);
      if (kuList) {
        const start = cursors.get(kd.key) || 0;
        const idx = bisectLeft(kuList, kd.t_ms, start);
        if (idx < kuList.length) {
          dwells.push(kuList[idx] - kd.t_ms);
          cursors.set(kd.key, idx + 1);
        }
      }
    }

    if (dwells.length >= 20) {
      const uniqueDwells = new Set(dwells.map(d => roundTo(d, 1)));
      if (uniqueDwells.size === 1) {
        const onlyVal = uniqueDwells.values().next().value;
        if (onlyVal > 0) flags.push('uniform_dwell_fixed_macro');
      }
    }

    return {
      integrity: flags.length === 0 ? 'clean' : 'flagged',
      flags
    };
  }

  // --- Main Application Engine ---

  class RCTypingEngine {
    constructor({ passages = [], storage = null } = {}) {
      this.storage = new StorageAdapter(storage);
      this._passages = passages;
      this._byId = new Map();
      this._byCatLang = new Map();
      this._lastPassageByKey = new Map();
      for (const p of passages) {
        this._byId.set(p.id, p);
        const key = `${p.category}::${p.language || ''}`;
        if (!this._byCatLang.has(key)) this._byCatLang.set(key, []);
        this._byCatLang.get(key).push(p);
      }

      this._sessions = new Map();
      this._dataKey = null;
      this._legacyDataKey = null;
      this._keys = this._loadOrCreateKeys();
      this._ensureDefaults();
    }

    _loadOrCreateKeys() {
      let stored = this.storage.getJson(STORAGE_KEYS.KEYS, null);
      if (!stored || !stored.issuer_sk || !stored.registry_sk) {
        const issuer = RCCrypto.ed25519GenerateKeypair();
        const registry = RCCrypto.ed25519GenerateKeypair();
        stored = {
          issuer_sk: RCCrypto.b64urlEncode(issuer.privateKey),
          registry_sk: RCCrypto.b64urlEncode(registry.privateKey)
        };
        this.storage.setJson(STORAGE_KEYS.KEYS, stored);
      }
      const issuerSk = RCCrypto.b64urlDecode(stored.issuer_sk);
      const issuerPk = RCCrypto.ed25519GetPublicKey(issuerSk);
      const registrySk = RCCrypto.b64urlDecode(stored.registry_sk);
      const registryPk = RCCrypto.ed25519GetPublicKey(registrySk);

      // Retain legacy data_key only in memory for one-time migration to passphrase vault.
      // If there are no legacy thoughts, purge data_key from localStorage immediately.
      if (stored.data_key) {
        const rawData = this.storage.getJson(STORAGE_KEYS.DATA, { folders: [], thoughts: [] });
        if (Array.isArray(rawData.thoughts) && rawData.thoughts.length > 0) {
          this._legacyDataKey = RCCrypto.b64urlDecode(stored.data_key);
        } else {
          delete stored.data_key;
          this.storage.setJson(STORAGE_KEYS.KEYS, stored);
        }
      }

      return {
        issuerSk,
        issuerPk,
        issuerKeyId: RCCrypto.calculateKeyId(issuerPk),
        issuerPkB64: RCCrypto.b64urlEncode(issuerPk),
        issuerPkPem: RCCrypto.ed25519PublicKeyToPem(issuerPk),
        registrySk,
        registryPk,
        registryKeyId: RCCrypto.calculateKeyId(registryPk),
        registryPkB64: RCCrypto.b64urlEncode(registryPk)
      };
    }

    // --- Passphrase-Derived File Vault (Argon2id + AES-256-GCM; legacy PBKDF2 upgrade) ---

    _makeDataVaultV2Aad(argon2, saltB64) {
      return RCCrypto.utf8Encode(
        'rctyping-vault-v2|Argon2id|' + argon2.m + '|' + argon2.t + '|' + argon2.p + '|' + argon2.v + '|' + saltB64
      );
    }

    _validateArgon2Params(params) {
      if (!params || typeof params !== 'object') {
        throw new Error('File vault Argon2id parameters are missing.');
      }
      if (!Number.isInteger(params.m) || params.m < 19456 || params.m > 262144) {
        throw new Error('File vault Argon2id memory parameter is out of bounds.');
      }
      if (!Number.isInteger(params.t) || params.t < 1 || params.t > 10) {
        throw new Error('File vault Argon2id time parameter is out of bounds.');
      }
      if (!Number.isInteger(params.p) || params.p < 1 || params.p > 4) {
        throw new Error('File vault Argon2id parallelism parameter is out of bounds.');
      }
      if (params.v !== 19) {
        throw new Error('File vault Argon2id version is unsupported.');
      }
      return { m: params.m, t: params.t, p: params.p, v: 19 };
    }

    _deriveArgon2Sync(passphrase, salt, params) {
      if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof require === 'function') {
        try {
          const nc = require('node:crypto');
          if (typeof nc.argon2Sync === 'function') {
            const buf = nc.argon2Sync('argon2id', {
              message: passphrase,
              nonce: salt,
              memory: params.m,
              passes: params.t,
              parallelism: params.p,
              tagLength: 32
            });
            return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).slice();
          }
        } catch (_e) { /* fall through */ }
      }
      return Argon2id.hash({
        password: passphrase,
        salt: salt,
        m: params.m,
        t: params.t,
        p: params.p,
        tagLength: 32
      });
    }

    _deriveKeyViaWorker(payload) {
      return new Promise((resolve, reject) => {
        let worker;
        try {
          worker = new Worker(KDF_WORKER_URL);
        } catch (err) {
          reject(err);
          return;
        }
        worker.onmessage = (ev) => {
          worker.terminate();
          const d = ev && ev.data;
          if (d && d.ok && d.key) resolve(new Uint8Array(d.key));
          else reject(new Error((d && d.error) || 'KDF worker failed.'));
        };
        worker.onerror = (err) => {
          worker.terminate();
          reject(err && err.message ? new Error(err.message) : new Error('KDF worker error.'));
        };
        worker.postMessage(payload);
      });
    }

    async _deriveArgon2Async(passphrase, salt, params) {
      if (typeof Worker !== 'undefined') {
        try {
          return await this._deriveKeyViaWorker({
            kdf: 'Argon2id',
            password: passphrase,
            salt: salt.slice().buffer,
            argon2: params,
            keyLen: 32
          });
        } catch (_e) { /* fall through */ }
      }
      return this._deriveArgon2Sync(passphrase, salt, params);
    }

    async _derivePbkdf2Async(passphrase, salt, iterations) {
      if (typeof Worker !== 'undefined') {
        try {
          return await this._deriveKeyViaWorker({
            kdf: 'PBKDF2-HMAC-SHA256',
            password: passphrase,
            salt: salt.slice().buffer,
            iterations: iterations,
            keyLen: 32
          });
        } catch (_e) { /* fall through */ }
      }
      return RCCrypto.pbkdf2Sha256(passphrase, salt, iterations, 32);
    }

    _buildDataVaultV2Record(key, salt, params) {
      const saltB64 = RCCrypto.b64urlEncode(salt);
      const vEnc = RCCrypto.aes256GcmEncrypt(
        key,
        RCCrypto.utf8Encode(DATA_VAULT_SENTINEL_V2),
        null,
        this._makeDataVaultV2Aad(params, saltB64)
      );
      return {
        version: 2,
        kdf: 'Argon2id',
        argon2: { m: params.m, t: params.t, p: params.p, v: 19 },
        salt: saltB64,
        verifier: {
          iv: RCCrypto.b64urlEncode(vEnc.iv),
          tag: RCCrypto.b64urlEncode(vEnc.tag),
          ciphertext: RCCrypto.b64urlEncode(vEnc.ciphertext)
        }
      };
    }

    _finalizeSetupDataVault(key, salt, params) {
      // Migrate any legacy thoughts encrypted under an old localStorage data_key
      if (this._legacyDataKey) {
        const raw = this._loadDataRaw();
        if (Array.isArray(raw.thoughts) && raw.thoughts.length > 0) {
          for (const t of raw.thoughts) {
            const plaintext = RCCrypto.decryptText(this._legacyDataKey, t.encrypted_content);
            t.encrypted_content = RCCrypto.encryptText(key, plaintext);
          }
          this._saveDataRaw(raw);
        }
        this._legacyDataKey.fill(0);
        this._legacyDataKey = null;
        const storedKeys = this.storage.getJson(STORAGE_KEYS.KEYS, null);
        if (storedKeys && storedKeys.data_key) {
          delete storedKeys.data_key;
          this.storage.setJson(STORAGE_KEYS.KEYS, storedKeys);
        }
      }
      this.storage.setJson(STORAGE_KEYS.DATA_VAULT, this._buildDataVaultV2Record(key, salt, params));
      this._dataKey = key;
      return this.getDataVaultStatus();
    }

    _reencryptThoughtsAndUpgrade(oldKey, newKey, newSalt, params) {
      const raw = this._loadDataRaw();
      const prevData = JSON.parse(JSON.stringify(raw));
      try {
        if (Array.isArray(raw.thoughts) && raw.thoughts.length > 0) {
          for (const t of raw.thoughts) {
            const plaintext = RCCrypto.decryptText(oldKey, t.encrypted_content);
            t.encrypted_content = RCCrypto.encryptText(newKey, plaintext);
          }
          this._saveDataRaw(raw);
        }
        this.storage.setJson(STORAGE_KEYS.DATA_VAULT, this._buildDataVaultV2Record(newKey, newSalt, params));
      } catch (err) {
        this._saveDataRaw(prevData);
        throw err;
      }
    }

    getDataVaultStatus() {
      const vault = this.storage.getJson(STORAGE_KEYS.DATA_VAULT, null);
      const configured = Boolean(vault && vault.salt && vault.verifier && (vault.argon2 || vault.iterations));
      const rawData = this._loadDataRaw();
      const hasLegacyData = !configured && Boolean(this._legacyDataKey) && Array.isArray(rawData.thoughts) && rawData.thoughts.length > 0;
      const kdf = vault?.kdf || (vault ? 'PBKDF2-HMAC-SHA256' : 'Argon2id');
      return {
        configured,
        unlocked: Boolean(this._dataKey),
        has_legacy_data: hasLegacyData,
        version: vault?.version || null,
        kdf,
        argon2: vault?.argon2 ? { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v } : null,
        iterations: kdf === 'PBKDF2-HMAC-SHA256' ? (vault?.iterations || DATA_VAULT_KDF_ITERATIONS) : null
      };
    }

    setupDataVault(passphrase) {
      if (typeof passphrase !== 'string' || passphrase.length < 8) {
        throw new Error('Passphrase must be at least 8 characters long.');
      }
      const existingVault = this.storage.getJson(STORAGE_KEYS.DATA_VAULT, null);
      if (existingVault && existingVault.verifier) {
        throw new Error('File vault is already configured. Unlock it with your existing passphrase.');
      }
      const salt = RCCrypto.randomBytes(16);
      const params = { m: DATA_VAULT_ARGON2_PARAMS.m, t: DATA_VAULT_ARGON2_PARAMS.t, p: DATA_VAULT_ARGON2_PARAMS.p, v: 19 };
      const key = this._deriveArgon2Sync(passphrase, salt, params);
      return this._finalizeSetupDataVault(key, salt, params);
    }

    async setupDataVaultAsync(passphrase) {
      if (typeof passphrase !== 'string' || passphrase.length < 8) {
        throw new Error('Passphrase must be at least 8 characters long.');
      }
      const existingVault = this.storage.getJson(STORAGE_KEYS.DATA_VAULT, null);
      if (existingVault && existingVault.verifier) {
        throw new Error('File vault is already configured. Unlock it with your existing passphrase.');
      }
      const salt = RCCrypto.randomBytes(16);
      const params = { m: DATA_VAULT_ARGON2_PARAMS.m, t: DATA_VAULT_ARGON2_PARAMS.t, p: DATA_VAULT_ARGON2_PARAMS.p, v: 19 };
      const key = await this._deriveArgon2Async(passphrase, salt, params);
      return this._finalizeSetupDataVault(key, salt, params);
    }

    _verifyV2Verifier(key, vault) {
      const params = this._validateArgon2Params(vault.argon2);
      const v = vault.verifier;
      if (!v || typeof v !== 'object' || typeof v.iv !== 'string' || typeof v.tag !== 'string' || typeof v.ciphertext !== 'string') {
        throw new Error('File vault verifier is malformed.');
      }
      let decryptedSentinel;
      try {
        const pt = RCCrypto.aes256GcmDecrypt(
          key,
          RCCrypto.b64urlDecode(v.iv),
          RCCrypto.b64urlDecode(v.ciphertext),
          RCCrypto.b64urlDecode(v.tag),
          this._makeDataVaultV2Aad(params, vault.salt)
        );
        decryptedSentinel = RCCrypto.utf8Decode(pt);
      } catch {
        throw new Error('Incorrect vault passphrase.');
      }
      if (decryptedSentinel !== DATA_VAULT_SENTINEL_V2) {
        throw new Error('Incorrect vault passphrase.');
      }
    }

    unlockDataVault(passphrase) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Please enter your vault passphrase.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.DATA_VAULT, null);
      if (!vault || !vault.salt || !vault.verifier || (!vault.argon2 && !vault.iterations)) {
        throw new Error('File vault is not configured yet.');
      }
      const salt = RCCrypto.b64urlDecode(vault.salt);
      if (!(salt instanceof Uint8Array) || salt.length !== 16) {
        throw new Error('File vault salt is invalid.');
      }
      if (vault.version === 2 || vault.kdf === 'Argon2id') {
        const params = this._validateArgon2Params(vault.argon2);
        const key = this._deriveArgon2Sync(passphrase, salt, params);
        try {
          this._verifyV2Verifier(key, vault);
        } catch (err) {
          key.fill(0);
          throw err;
        }
        this._dataKey = key;
        return this.getDataVaultStatus();
      }
      // Legacy PBKDF2 v1: verify and upgrade transparently to Argon2id v2
      if (!Number.isInteger(vault.iterations) || vault.iterations < 100000 || vault.iterations > 5000000) {
        throw new Error('File vault iteration count is out of bounds.');
      }
      const legacyKey = RCCrypto.pbkdf2Sha256(passphrase, salt, vault.iterations, 32);
      try {
        let decryptedSentinel;
        try {
          decryptedSentinel = RCCrypto.decryptText(legacyKey, vault.verifier);
        } catch {
          throw new Error('Incorrect vault passphrase.');
        }
        if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
          throw new Error('Incorrect vault passphrase.');
        }
        try {
          const newSalt = RCCrypto.randomBytes(16);
          const params = { m: DATA_VAULT_ARGON2_PARAMS.m, t: DATA_VAULT_ARGON2_PARAMS.t, p: DATA_VAULT_ARGON2_PARAMS.p, v: 19 };
          const newKey = this._deriveArgon2Sync(passphrase, newSalt, params);
          this._reencryptThoughtsAndUpgrade(legacyKey, newKey, newSalt, params);
          legacyKey.fill(0);
          this._dataKey = newKey;
        } catch (_e) {
          this._dataKey = legacyKey;
        }
        return this.getDataVaultStatus();
      } catch (err) {
        legacyKey.fill(0);
        throw err;
      }
    }

    async unlockDataVaultAsync(passphrase) {
      if (typeof passphrase !== 'string' || !passphrase) {
        throw new Error('Please enter your vault passphrase.');
      }
      const vault = this.storage.getJson(STORAGE_KEYS.DATA_VAULT, null);
      if (!vault || !vault.salt || !vault.verifier || (!vault.argon2 && !vault.iterations)) {
        throw new Error('File vault is not configured yet.');
      }
      const salt = RCCrypto.b64urlDecode(vault.salt);
      if (!(salt instanceof Uint8Array) || salt.length !== 16) {
        throw new Error('File vault salt is invalid.');
      }
      if (vault.version === 2 || vault.kdf === 'Argon2id') {
        const params = this._validateArgon2Params(vault.argon2);
        const key = await this._deriveArgon2Async(passphrase, salt, params);
        try {
          this._verifyV2Verifier(key, vault);
        } catch (err) {
          key.fill(0);
          throw err;
        }
        this._dataKey = key;
        return this.getDataVaultStatus();
      }
      if (!Number.isInteger(vault.iterations) || vault.iterations < 100000 || vault.iterations > 5000000) {
        throw new Error('File vault iteration count is out of bounds.');
      }
      const legacyKey = await this._derivePbkdf2Async(passphrase, salt, vault.iterations);
      try {
        let decryptedSentinel;
        try {
          decryptedSentinel = RCCrypto.decryptText(legacyKey, vault.verifier);
        } catch {
          throw new Error('Incorrect vault passphrase.');
        }
        if (decryptedSentinel !== DATA_VAULT_SENTINEL) {
          throw new Error('Incorrect vault passphrase.');
        }
        let newKey = null;
        try {
          const newSalt = RCCrypto.randomBytes(16);
          const params = { m: DATA_VAULT_ARGON2_PARAMS.m, t: DATA_VAULT_ARGON2_PARAMS.t, p: DATA_VAULT_ARGON2_PARAMS.p, v: 19 };
          newKey = await this._deriveArgon2Async(passphrase, newSalt, params);
          this._reencryptThoughtsAndUpgrade(legacyKey, newKey, newSalt, params);
          legacyKey.fill(0);
          this._dataKey = newKey;
          newKey = null;
        } catch (_e) {
          if (newKey) newKey.fill(0);
          this._dataKey = legacyKey;
        }
        return this.getDataVaultStatus();
      } catch (err) {
        legacyKey.fill(0);
        throw err;
      }
    }

    lockDataVault() {
      if (this._dataKey) {
        this._dataKey.fill(0);
        this._dataKey = null;
      }
      return this.getDataVaultStatus();
    }

    _requireDataKey() {
      if (!this._dataKey) {
        throw new Error('File vault is locked. Unlock it with your passphrase first.');
      }
      return this._dataKey;
    }

    _ensureDefaults() {
      const settings = this.storage.getJson(STORAGE_KEYS.SETTINGS, null);
      if (!settings) {
        this.storage.setJson(STORAGE_KEYS.SETTINGS, {
          publish_to_registry: true,
          default_cert_name: 'Anonymous',
          registry_url: ''
        });
      } else if (settings.default_cert_name === 'Anonymous Typist') {
        settings.default_cert_name = 'Anonymous';
        this.storage.setJson(STORAGE_KEYS.SETTINGS, settings);
      }
      const data = this.storage.getJson(STORAGE_KEYS.DATA, null);
      if (!data) {
        this.storage.setJson(STORAGE_KEYS.DATA, { folders: [], thoughts: [] });
      }
    }

    getPublicKeyInfo() {
      return {
        key_id: this._keys.issuerKeyId,
        public_key_b64: this._keys.issuerPkB64,
        public_key_pem: this._keys.issuerPkPem,
        registry_public_key_b64: this._keys.registryPkB64
      };
    }

    // --- Corpus & Sessions ---

    addPassages(passages) {
      if (!Array.isArray(passages)) return;
      for (const p of passages) {
        if (!p || !p.id || this._byId.has(p.id)) continue;
        this._passages.push(p);
        this._byId.set(p.id, p);
        const key = `${p.category}::${p.language || ''}`;
        if (!this._byCatLang.has(key)) this._byCatLang.set(key, []);
        this._byCatLang.get(key).push(p);
      }
    }

    listCategories() {
      const result = {};
      for (const p of this._passages) {
        if (!result[p.category]) result[p.category] = [];
        if (p.language && !result[p.category].includes(p.language)) {
          result[p.category].push(p.language);
        }
      }
      return result;
    }

    getRandomPassage(category, language = null) {
      const key = `${category}::${language || ''}`;
      let candidates = this._byCatLang.get(key);
      if (!candidates || candidates.length === 0) {
        candidates = this._passages.filter(p => p.category === category);
      }
      if (!candidates || candidates.length === 0) return null;

      let chosen = candidates[Math.floor(Math.random() * candidates.length)];
      if (candidates.length > 1 && this._lastPassageByKey.get(key) === chosen.id) {
        const alt = candidates.filter(p => p.id !== chosen.id);
        chosen = alt[Math.floor(Math.random() * alt.length)];
      }
      this._lastPassageByKey.set(key, chosen.id);
      return chosen;
    }

    startSession(category, language = null) {
      const passage = this.getRandomPassage(category, language);
      if (!passage) {
        throw new Error(`No passage found for category '${category}', language '${language}'`);
      }
      const sessionId = RCCrypto.randomUUID();
      const nonce = RCCrypto.bytesToHex(RCCrypto.randomBytes(16));
      const session = {
        id: sessionId,
        category,
        language: passage.language || null,
        passage_id: passage.id,
        nonce,
        started_at_ms: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
        typing_started: false,
        status: 'in_progress'
      };
      this._sessions.set(sessionId, session);
      return {
        session_id: session.id,
        category: session.category,
        language: session.language,
        nonce: session.nonce,
        passage: {
          id: passage.id,
          title: passage.title,
          text: passage.text,
          difficulty: passage.difficulty,
          license: passage.license,
          author: passage.author,
          source: passage.source
        }
      };
    }

    markSessionStarted(sessionId) {
      const session = this._sessions.get(sessionId);
      if (!session || session.status !== 'in_progress') return null;
      if (!session.typing_started) {
        session.started_at_ms = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        session.typing_started = true;
      }
      return { status: 'started' };
    }

    finishSession(sessionId, { events = [], subject_name = null } = {}) {
      const session = this._sessions.get(sessionId);
      if (!session) throw new Error('Session not found');
      if (session.status !== 'in_progress') {
        throw new Error(`Session is already in status '${session.status}'`);
      }
      session.status = 'completing';

      const finishedAt = new Date();
      const nowMono = (typeof performance !== 'undefined' && performance.now) ? performance.now() : finishedAt.getTime();
      const serverDurationMs = Math.max(0, Math.round(nowMono - session.started_at_ms));
      const passage = this._byId.get(session.passage_id);
      if (!passage) throw new Error(`Passage '${session.passage_id}' missing from corpus`);

      const normalizedEvents = events.map(e => ({
        is_trusted: e.is_trusted !== undefined ? Boolean(e.is_trusted) : true,
        key: String(e.key ?? '').slice(0, 32),
        t_ms: Math.max(0, Math.round(Number(e.t_ms) || 0)),
        type: String(e.type ?? '').slice(0, 16)
      }));

      const { metrics, reconstructed } = computeMetrics(passage.text, normalizedEvents, serverDurationMs, 4000);
      const { integrity } = evaluateKeystrokeIntegrity(normalizedEvents, serverDurationMs, {
        minHumanIkiMs: 15.0,
        minIkiStddevMs: 4.0,
        maxClockSkewMs: 4000,
        targetLength: passage.text.length,
        reconstructedLength: reconstructed.length
      });

      const keystrokeLogSha256 = RCCrypto.canonicalJsonHash(normalizedEvents);
      const settings = this.getSettings();
      const chosenName = subject_name || settings.default_cert_name || 'Anonymous';
      const sanitizedName = sanitizeDisplayName(chosenName);

      const certId = RCCrypto.randomUUID();
      const payload = {
        version: 1,
        cert_id: certId,
        issued_at: finishedAt.toISOString(),
        subject: sanitizedName,
        category: session.category,
        language: session.language,
        passage_id: passage.id,
        passage_sha256: passage.sha256,
        metrics,
        keystroke_log_sha256: keystrokeLogSha256,
        integrity,
        assurance: 'heuristic-checked',
        nonce: session.nonce,
        issuer_id: this._keys.issuerKeyId,
        alg: 'Ed25519'
      };

      const canonicalBytes = RCCrypto.canonicalJsonBytes(payload);
      const sigBytes = RCCrypto.ed25519Sign(canonicalBytes, this._keys.issuerSk);
      const envelope = {
        payload,
        signature: RCCrypto.b64urlEncode(sigBytes),
        issuer_public_key: this._keys.issuerPkB64
      };

      const certSha256 = RCCrypto.canonicalJsonHash(envelope);
      let registryStatus = 'local_only';
      let receipt = null;

      if (settings.publish_to_registry) {
        receipt = this._appendToLocalRegistry(envelope, certSha256);
        registryStatus = 'published';
      }

      const certs = this.storage.getJson(STORAGE_KEYS.CERTIFICATES, []);
      certs.push({
        id: certId,
        session_id: session.id,
        envelope,
        sha256: certSha256,
        category: session.category,
        language: session.language,
        net_wpm: metrics.net_wpm,
        accuracy: metrics.accuracy,
        integrity,
        assurance: 'heuristic-checked',
        registry_status: registryStatus,
        receipt,
        created_at: finishedAt.toISOString()
      });
      this.storage.setJson(STORAGE_KEYS.CERTIFICATES, certs);
      session.status = 'completed';

      return {
        certificate: envelope,
        metrics,
        registry_status: registryStatus,
        receipt
      };
    }

    // --- Local RFC 6962 Transparency Log ---

    _appendToLocalRegistry(envelope, certSha256) {
      const log = this.storage.getJson(STORAGE_KEYS.REGISTRY_LOG, { entries: [] });
      const leafBytesList = log.entries.map(e => RCCrypto.canonicalJsonBytes(e.envelope));
      const newLeafBytes = RCCrypto.canonicalJsonBytes(envelope);
      leafBytesList.push(newLeafBytes);

      const tree = new RCCrypto.MerkleTree(leafBytesList);
      const leafIndex = leafBytesList.length - 1;
      const treeSize = tree.size;
      const rootHash = tree.rootHex();
      const timestamp = new Date().toISOString();
      const headCanonical = RCCrypto.utf8Encode(`${treeSize}:${rootHash}:${timestamp}`);
      const headSig = RCCrypto.b64urlEncode(RCCrypto.ed25519Sign(headCanonical, this._keys.registrySk));

      const signedTreeHead = {
        tree_size: treeSize,
        root_hash: rootHash,
        timestamp,
        signature: headSig
      };

      const inclusionProof = {
        leaf_index: leafIndex,
        tree_size: treeSize,
        audit_path: tree.getInclusionProof(leafIndex)
      };

      const receipt = {
        cert_id: envelope.payload.cert_id,
        cert_sha256: certSha256,
        leaf_index: leafIndex,
        tree_size: treeSize,
        inclusion_proof: inclusionProof,
        signed_tree_head: signedTreeHead,
        registered_at: timestamp
      };

      log.entries.push({
        cert_id: envelope.payload.cert_id,
        leaf_index: leafIndex,
        envelope,
        registered_at: timestamp
      });
      log.latest_sth = signedTreeHead;
      this.storage.setJson(STORAGE_KEYS.REGISTRY_LOG, log);
      return receipt;
    }

    getLocalRegistryStatus() {
      const log = this.storage.getJson(STORAGE_KEYS.REGISTRY_LOG, { entries: [], latest_sth: null });
      return {
        tree_size: log.entries.length,
        latest_sth: log.latest_sth || null,
        registry_public_key_b64: this._keys.registryPkB64
      };
    }

    // --- Certificate Verification ---

    verifyCertificate(envelope, { trustedPublicKeys = [] } = {}) {
      if (!envelope || typeof envelope !== 'object' || !envelope.payload || !envelope.signature || !envelope.issuer_public_key) {
        return {
          valid: false,
          status: 'INVALID_SIGNATURE',
          trust_tier: 'unverified',
          details: 'Certificate JSON is missing required fields (payload, signature, issuer_public_key).',
          payload: envelope ? envelope.payload || null : null,
          receipt: null,
          disclaimer: 'The subject display name is self-asserted and unverified.'
        };
      }

      try {
        if (RCCrypto.hasUnsafeKeys(envelope)) {
          return {
            valid: false,
            status: 'INVALID_SIGNATURE',
            trust_tier: 'unverified',
            details: 'Certificate JSON contains forbidden object keys (__proto__, constructor, or prototype).',
            payload: null,
            receipt: null,
            disclaimer: 'The subject display name is self-asserted and unverified.'
          };
        }

        const pub = RCCrypto.ed25519ParsePublicKey(envelope.issuer_public_key);
        const actualKeyId = RCCrypto.calculateKeyId(pub);
        if (envelope.payload.issuer_id !== actualKeyId) {
          return {
            valid: false,
            status: 'INVALID_SIGNATURE',
            trust_tier: 'unverified',
            details: 'Payload issuer_id does not match the SHA-256 fingerprint of issuer_public_key.',
            payload: envelope.payload,
            receipt: null,
            disclaimer: 'The subject display name is self-asserted and unverified.'
          };
        }

        const canonicalBytes = RCCrypto.canonicalJsonBytes(envelope.payload);
        const sigBytes = RCCrypto.b64urlDecode(envelope.signature);
        const sigValid = RCCrypto.ed25519Verify(sigBytes, canonicalBytes, pub);
        if (!sigValid) {
          return {
            valid: false,
            status: 'INVALID_SIGNATURE',
            trust_tier: 'unverified',
            details: 'Cryptographic signature verification failed or payload has been tampered with.',
            payload: envelope.payload,
            receipt: null,
            disclaimer: 'The subject display name is self-asserted and unverified.'
          };
        }

        // Check against any caller-supplied pinned trusted issuer public keys
        const trustedList = Array.isArray(trustedPublicKeys)
          ? trustedPublicKeys
          : (trustedPublicKeys ? [trustedPublicKeys] : []);
        const normalizedTrusted = trustedList.map(k => String(k || '').trim()).filter(Boolean);
        let matchedTrustedKey = false;
        if (normalizedTrusted.length > 0) {
          for (const tk of normalizedTrusted) {
            const parsedTrusted = RCCrypto.ed25519ParsePublicKey(tk);
            if (RCCrypto.calculateKeyId(parsedTrusted) === actualKeyId) {
              matchedTrustedKey = true;
              break;
            }
          }
          if (!matchedTrustedKey) {
            return {
              valid: false,
              status: 'UNTRUSTED_ISSUER',
              trust_tier: 'unverified',
              details: 'Signature is mathematically valid, but issuer_public_key does not match the pinned trusted issuer key.',
              payload: envelope.payload,
              receipt: null,
              disclaimer: 'Certificate issuer did not match the expected trusted public key.'
            };
          }
        }

        // Check local RFC 6962 Transparency Log for Merkle inclusion proof
        const log = this.storage.getJson(STORAGE_KEYS.REGISTRY_LOG, { entries: [], latest_sth: null });
        const matchIdx = log.entries.findIndex(e => e.cert_id === envelope.payload.cert_id);
        if (matchIdx !== -1 && log.latest_sth) {
          const leafBytesList = log.entries.map(e => RCCrypto.canonicalJsonBytes(e.envelope));
          const tree = new RCCrypto.MerkleTree(leafBytesList);
          const sth = log.latest_sth;
          const sizeMatches = Number.isInteger(sth.tree_size) && sth.tree_size === tree.size;
          const auditPath = tree.getInclusionProof(matchIdx);
          const localEnvBytes = RCCrypto.canonicalJsonBytes(envelope);
          const headCanonical = RCCrypto.utf8Encode(`${sth.tree_size}:${sth.root_hash}:${sth.timestamp}`);
          const sthOk = sizeMatches && RCCrypto.ed25519Verify(RCCrypto.b64urlDecode(sth.signature), headCanonical, this._keys.registryPk);
          const merkleOk = sthOk && RCCrypto.verifyInclusionProof(localEnvBytes, matchIdx, tree.size, auditPath, sth.root_hash);

          if (merkleOk) {
            const isLocalIssuer = envelope.payload.issuer_id === this._keys.issuerKeyId;
            const trustTier = matchedTrustedKey ? 'trusted' : (isLocalIssuer ? 'local_self_signed' : 'unverified');
            return {
              valid: true,
              status: matchedTrustedKey ? 'VALID_TRUSTED' : (isLocalIssuer ? 'VALID_LOCAL' : 'VALID_UNTRUSTED'),
              trust_tier: trustTier,
              details: `Ed25519 signature & local RFC 6962 Merkle inclusion proof verified (leaf #${matchIdx}, tree size ${tree.size}).`,
              payload: envelope.payload,
              receipt: {
                cert_id: envelope.payload.cert_id,
                leaf_index: matchIdx,
                tree_size: tree.size,
                inclusion_proof: { leaf_index: matchIdx, tree_size: tree.size, audit_path: auditPath },
                signed_tree_head: sth
              },
              disclaimer: matchedTrustedKey
                ? 'Issuer key matched your pinned trusted public key. The subject display name is self-asserted.'
                : 'Signed by this browser\'s local key (self-signed) and logged locally. Third parties cannot trust a browser-generated key without pinning it.'
            };
          }
        }

        if (matchedTrustedKey) {
          return {
            valid: true,
            status: 'VALID_TRUSTED',
            trust_tier: 'trusted',
            details: 'Ed25519 signature verified against your pinned trusted issuer public key.',
            payload: envelope.payload,
            receipt: null,
            disclaimer: 'Issuer key matched your pinned trusted public key. The subject display name is self-asserted.'
          };
        }

        return {
          valid: true,
          status: 'VALID_UNTRUSTED',
          trust_tier: 'unverified',
          details: 'Ed25519 signature is mathematically valid for the embedded public key, but the issuer is not pinned or locally recognized.',
          payload: envelope.payload,
          receipt: null,
          disclaimer: 'WARNING: Self-signed or unknown issuer key. Anyone can generate a keypair and sign arbitrary metrics. Pin a trusted issuer public key to verify authenticity.'
        };
      } catch (err) {
        return {
          valid: false,
          status: 'INVALID_SIGNATURE',
          trust_tier: 'unverified',
          details: `Cryptographic verification error: ${err.message}`,
          payload: envelope.payload || null,
          receipt: null,
          disclaimer: 'The subject display name is self-asserted and unverified.'
        };
      }
    }

    // --- Stats & Settings ---

    getStats() {
      const certs = this.storage.getJson(STORAGE_KEYS.CERTIFICATES, []);
      const cleanCerts = certs.filter(c => c.integrity === 'clean');
      const grouped = new Map();

      for (const c of cleanCerts) {
        const key = c.language ? `${c.category}_${c.language}` : c.category;
        if (!grouped.has(key)) {
          grouped.set(key, {
            category: c.category,
            language: c.language || null,
            tests_completed: 0,
            best_net_wpm: 0,
            sum_wpm: 0,
            sum_acc: 0
          });
        }
        const g = grouped.get(key);
        g.tests_completed += 1;
        g.best_net_wpm = Math.max(g.best_net_wpm, Number(c.net_wpm) || 0);
        g.sum_wpm += Number(c.net_wpm) || 0;
        g.sum_acc += Number(c.accuracy) || 0;
      }

      const byCategory = {};
      for (const [key, g] of grouped.entries()) {
        byCategory[key] = {
          category: g.category,
          language: g.language,
          tests_completed: g.tests_completed,
          best_net_wpm: g.best_net_wpm,
          avg_net_wpm: roundTo(g.sum_wpm / g.tests_completed, 1),
          avg_accuracy: roundTo(g.sum_acc / g.tests_completed, 3)
        };
      }

      return {
        total_certificates: cleanCerts.length,
        by_category: byCategory
      };
    }

    getSettings() {
      const settings = this.storage.getJson(STORAGE_KEYS.SETTINGS, {
        publish_to_registry: true,
        default_cert_name: 'Anonymous',
        registry_url: ''
      });
      if (settings && settings.default_cert_name === 'Anonymous Typist') {
        settings.default_cert_name = 'Anonymous';
      }
      return settings;
    }

    updateSettings({ publish_to_registry, default_cert_name, registry_url } = {}) {
      const current = this.getSettings();
      if (publish_to_registry !== undefined) current.publish_to_registry = Boolean(publish_to_registry);
      if (default_cert_name !== undefined) current.default_cert_name = sanitizeDisplayName(default_cert_name);
      if (registry_url !== undefined) {
        const trimmed = String(registry_url || '').trim();
        if (trimmed && !/^https?:\/\/.+/i.test(trimmed)) {
          throw new Error('Registry URL must use http:// or https://');
        }
        current.registry_url = trimmed;
      }
      this.storage.setJson(STORAGE_KEYS.SETTINGS, current);
      return current;
    }

    // --- Typing Thoughts & AES-256-GCM Encrypted File Storage ---

    _loadDataRaw() {
      return this.storage.getJson(STORAGE_KEYS.DATA, { folders: [], thoughts: [] });
    }

    _saveDataRaw(data) {
      this.storage.setJson(STORAGE_KEYS.DATA, data);
    }

    _serializeThought(thought, foldersById) {
      const dataKey = this._requireDataKey();
      const content = RCCrypto.decryptText(dataKey, thought.encrypted_content);
      const folderPath = resolveFolderPath(thought.folder_id, foldersById);
      const markdown = buildThoughtMarkdown({
        filename: thought.filename,
        content,
        wpm: thought.wpm,
        duration_ms: thought.duration_ms,
        folder_path: folderPath,
        created_at: thought.created_at
      });
      return {
        id: thought.id,
        filename: thought.filename,
        folder_id: thought.folder_id || null,
        folder_path: folderPath,
        content,
        markdown,
        wpm: thought.wpm,
        duration_ms: thought.duration_ms,
        total_time: formatDurationHuman(thought.duration_ms),
        chars_typed: thought.chars_typed,
        encryption_alg: thought.encryption_alg || 'AES-256-GCM',
        created_at: thought.created_at
      };
    }

    getFiles() {
      this._requireDataKey();
      const raw = this._loadDataRaw();
      const sortedFolders = [...raw.folders].sort((a, b) => a.name.localeCompare(b.name));
      const foldersById = new Map(sortedFolders.map(f => [f.id, f]));
      const sortedThoughts = [...raw.thoughts].sort((a, b) => b.created_at.localeCompare(a.created_at));

      return {
        encryption: {
          enabled: true,
          algorithm: 'AES-256-GCM (' + (this.getDataVaultStatus().kdf || 'Argon2id') + ')',
          key_id: this._keys.issuerKeyId
        },
        folders: sortedFolders.map(f => ({
          id: f.id,
          name: f.name,
          parent_id: f.parent_id || null,
          path: resolveFolderPath(f.id, foldersById),
          created_at: f.created_at
        })),
        thoughts: sortedThoughts.map(t => this._serializeThought(t, foldersById))
      };
    }

    createFolder({ name, parent_id = null } = {}) {
      this._requireDataKey();
      const cleanName = sanitizeFolderName(name);
      const raw = this._loadDataRaw();
      const parentId = parent_id && parent_id !== 'root' ? parent_id : null;
      if (parentId && !raw.folders.some(f => f.id === parentId)) {
        throw new Error('Parent folder not found');
      }
      const folder = {
        id: RCCrypto.randomUUID(),
        name: cleanName,
        parent_id: parentId,
        created_at: new Date().toISOString()
      };
      raw.folders.push(folder);
      this._saveDataRaw(raw);

      const foldersById = new Map(raw.folders.map(f => [f.id, f]));
      return {
        ...folder,
        path: resolveFolderPath(folder.id, foldersById)
      };
    }

    deleteFolder(folderId) {
      this._requireDataKey();
      const raw = this._loadDataRaw();
      const folder = raw.folders.find(f => f.id === folderId);
      if (!folder) throw new Error('Folder not found');

      for (const t of raw.thoughts) {
        if (t.folder_id === folder.id) t.folder_id = folder.parent_id || null;
      }
      for (const f of raw.folders) {
        if (f.parent_id === folder.id) f.parent_id = folder.parent_id || null;
      }
      raw.folders = raw.folders.filter(f => f.id !== folder.id);
      this._saveDataRaw(raw);
      return { deleted: folderId };
    }

    pushThought({ content, duration_ms, wpm = null, folder_id = null, filename = null } = {}) {
      const dataKey = this._requireDataKey();
      const trimmed = String(content || '').trim();
      if (!trimmed) throw new Error('Thought content cannot be empty');

      const raw = this._loadDataRaw();
      const foldersById = new Map(raw.folders.map(f => [f.id, f]));
      const targetFolderId = folder_id && folder_id !== 'root' ? folder_id : null;
      if (targetFolderId && !foldersById.has(targetFolderId)) {
        throw new Error('Target folder not found');
      }

      const durMs = Math.max(1, Math.round(Number(duration_ms) || 500));
      const charsTyped = trimmed.length;
      const computedWpm = wpm != null
        ? roundTo(Number(wpm), 1)
        : roundTo((charsTyped / 5.0) / (durMs / 60000.0), 1);

      const thought = {
        id: RCCrypto.randomUUID(),
        folder_id: targetFolderId,
        filename: slugifyFilename(trimmed, filename),
        wpm: computedWpm,
        duration_ms: durMs,
        chars_typed: charsTyped,
        encrypted_content: RCCrypto.encryptText(dataKey, trimmed),
        encryption_alg: 'AES-256-GCM',
        created_at: new Date().toISOString()
      };
      raw.thoughts.push(thought);
      this._saveDataRaw(raw);
      return this._serializeThought(thought, foldersById);
    }

    updateThought(thoughtId, { folder_id = undefined, move_to_root = false, filename = undefined } = {}) {
      const dataKey = this._requireDataKey();
      const raw = this._loadDataRaw();
      const thought = raw.thoughts.find(t => t.id === thoughtId);
      if (!thought) throw new Error('Thought not found');

      const foldersById = new Map(raw.folders.map(f => [f.id, f]));
      if (move_to_root || folder_id === 'root') {
        thought.folder_id = null;
      } else if (folder_id !== undefined && folder_id !== null) {
        if (!foldersById.has(folder_id)) throw new Error('Target folder not found');
        thought.folder_id = folder_id;
      }

      if (filename !== undefined && filename !== null) {
        const decrypted = RCCrypto.decryptText(dataKey, thought.encrypted_content);
        thought.filename = slugifyFilename(decrypted, filename);
      }

      this._saveDataRaw(raw);
      return this._serializeThought(thought, foldersById);
    }

    deleteThought(thoughtId) {
      this._requireDataKey();
      const raw = this._loadDataRaw();
      const exists = raw.thoughts.some(t => t.id === thoughtId);
      if (!exists) throw new Error('Thought not found');
      raw.thoughts = raw.thoughts.filter(t => t.id !== thoughtId);
      this._saveDataRaw(raw);
      return { deleted: thoughtId };
    }

    exportFilesZip() {
      const dataKey = this._requireDataKey();
      const raw = this._loadDataRaw();
      // Re-sanitize folder names defensively against tampered localStorage
      const safeFolders = raw.folders.map(f => {
        let safeName = 'folder';
        try {
          safeName = sanitizeFolderName(f.name);
        } catch {
          safeName = `folder-${String(f.id || '').slice(0, 6) || 'x'}`;
        }
        return { ...f, name: safeName };
      });
      const foldersById = new Map(safeFolders.map(f => [f.id, f]));
      const sortedThoughts = [...raw.thoughts].sort((a, b) => a.created_at.localeCompare(b.created_at));

      const entries = [];
      const seenDirs = new Set();
      const usedPaths = new Set();

      for (const f of safeFolders) {
        const fpath = resolveFolderPath(f.id, foldersById);
        if (fpath && !seenDirs.has(fpath)) {
          seenDirs.add(fpath);
          entries.push({ path: `${fpath}/`, isDir: true, mtime: new Date(f.created_at) });
        }
      }

      for (const t of sortedThoughts) {
        const folderPath = resolveFolderPath(t.folder_id, foldersById);
        const safeFilename = slugifyFilename('', t.filename);
        let relPath = folderPath ? `${folderPath}/${safeFilename}` : safeFilename;
        if (usedPaths.has(relPath)) {
          const stem = safeFilename.endsWith('.md') ? safeFilename.slice(0, -3) : safeFilename;
          relPath = folderPath
            ? `${folderPath}/${stem}-${t.id.slice(0, 6)}.md`
            : `${stem}-${t.id.slice(0, 6)}.md`;
        }
        usedPaths.add(relPath);
        const content = RCCrypto.decryptText(dataKey, t.encrypted_content);
        const markdown = buildThoughtMarkdown({
          filename: safeFilename,
          content,
          wpm: t.wpm,
          duration_ms: t.duration_ms,
          folder_path: folderPath,
          created_at: t.created_at
        });
        entries.push({ path: relPath, content: markdown, isDir: false, mtime: new Date(t.created_at) });
      }

      return RCCrypto.buildZipArchive(entries);
    }
  }

  const RCEngine = {
    RCTypingEngine,
    sanitizeDisplayName,
    sanitizeFolderName,
    slugifyFilename,
    formatDurationHuman,
    replayKeystrokes,
    computeMetrics,
    evaluateKeystrokeIntegrity,
    buildThoughtMarkdown
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RCEngine;
  }
  root.RCEngine = RCEngine;
})(typeof window !== 'undefined' ? window : globalThis);
