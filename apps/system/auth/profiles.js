/* ==========================================================================
   apps/system/auth/profiles.js
   Per-user profile registry (usernames, salts, verifiers, ML-KEM-768 ek,
   Argon2id + HKDF-SHA256 wrapped dk; legacy v2/v3 read/upgrade), exponential
   backoff, password change, deletion, and encrypted .profile export/import.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const rcc = (root && root.RCCrypto) || (typeof require === 'function' ? require('../crypto/rccrypto.js') : null);
  const mlkemMod = (root && root.MLKEM) || (typeof require === 'function' ? (() => {
    try { return require('../crypto/mlkem.js'); } catch (_e) { return null; }
  })() : null);
  const kem512 = (mlkemMod && mlkemMod.MLKEM512) || (root && root.MLKEM512) || (typeof require === 'function' ? (() => {
    try { return require('../crypto/mlkem512.js'); } catch (_e) { return null; }
  })() : null);
  const kem768 = (mlkemMod && mlkemMod.MLKEM768) || (root && root.MLKEM768) || null;
  const vc = (root && root.RCVaultCore) || (typeof require === 'function' ? require('../crypto/vault-core.js') : null);
  const pa = (root && root.RCProtectedApps) || (typeof require === 'function' ? require('./protected-apps.js') : null);
  if (!rcc || !kem768 || !vc || !pa) {
    throw new Error('RCCrypto, MLKEM768, RCVaultCore, and RCProtectedApps must load before profiles.js');
  }
  const api = factory(rcc, kem768, kem512, vc, pa);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCProfiles = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCCrypto, MLKEM768, MLKEM512, RCVaultCore, RCProtectedApps) {
  'use strict';

  const REGISTRY_KEY = RCProtectedApps.PROFILE_REGISTRY_KEY; // 'carnsi_profiles_v1'
  const REGISTRY_VERSION = 1;
  const PROFILE_SENTINEL = 'carnsi-profile-vault-v2';
  const BUNDLE_FORMAT = 'carnsi-rcprofile-v1';
  const BUNDLE_VERSION = 1;
  const MAX_BUNDLE_BYTES = 50 * 1024 * 1024; // 50 MiB
  const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;
  const MIN_PASSWORD_LEN = 8;
  const MAX_BACKOFF_MS = 60 * 1000;
  const WORKER_URL = 'system/crypto/kdf-worker.js';

  function getRawStorage(override) {
    if (override) return override;
    if (typeof window !== 'undefined' && window.RCSecureStore && typeof window.RCSecureStore.getRawLocalStorage === 'function') {
      return window.RCSecureStore.getRawLocalStorage();
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
    throw new Error('localStorage is unavailable.');
  }

  function defaultRegistry() {
    return { version: REGISTRY_VERSION, profiles: {} };
  }

  function readRegistry(rawStorage) {
    const store = getRawStorage(rawStorage);
    try {
      const text = store.getItem(REGISTRY_KEY);
      if (!text) return defaultRegistry();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || RCCrypto.hasUnsafeKeys(parsed)) {
        return defaultRegistry();
      }
      if (!parsed.profiles || typeof parsed.profiles !== 'object') {
        return defaultRegistry();
      }
      return {
        version: REGISTRY_VERSION,
        profiles: Object.assign(Object.create(null), parsed.profiles)
      };
    } catch (_e) {
      return defaultRegistry();
    }
  }

  function writeRegistry(reg, rawStorage) {
    const store = getRawStorage(rawStorage);
    const plain = {
      version: REGISTRY_VERSION,
      profiles: Object.assign({}, reg.profiles)
    };
    store.setItem(REGISTRY_KEY, JSON.stringify(plain));
  }

  function normalizeUsername(name) {
    return String(name || '').trim().toLowerCase();
  }

  function validateUsername(name) {
    const trimmed = String(name || '').trim();
    if (!USERNAME_RE.test(trimmed)) {
      return {
        ok: false,
        error: 'Username must be 3-32 characters using letters, numbers, dot, underscore, or hyphen.'
      };
    }
    return { ok: true, username: trimmed, username_lc: trimmed.toLowerCase() };
  }

  function validatePassword(pw) {
    if (typeof pw !== 'string' || pw.length < MIN_PASSWORD_LEN) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    return { ok: true };
  }

  function passwordStrength(pw) {
    const s = String(pw || '');
    let score = 0;
    if (s.length >= 8) score++;
    if (s.length >= 12) score++;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s)) score++;
    if (/\d/.test(s)) score++;
    if (/[^A-Za-z0-9]/.test(s)) score++;
    if (score <= 1) return { score: 1, label: 'Weak' };
    if (score <= 2) return { score: 2, label: 'Fair' };
    if (score <= 3) return { score: 3, label: 'Good' };
    return { score: 4, label: 'Strong' };
  }

  function computeUserId(username_lc) {
    return RCCrypto.sha256Hex('carnsi-user:' + String(username_lc || '').toLowerCase()).slice(0, 16);
  }

  function sanitizeProfileSummary(rec) {
    if (!rec) return null;
    const vault = rec.vault || {};
    const kdf = vault.kdf || RCVaultCore.KDF_ARGON2ID;
    const version = vault.version || 4;
    const argon2 = (vault.argon2 && typeof vault.argon2 === 'object')
      ? { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v }
      : null;
    const saltLen = Number.isInteger(vault.salt_len)
      ? vault.salt_len
      : (version >= 4 ? RCVaultCore.DEFAULT_SALT_LEN : RCVaultCore.LEGACY_SALT_LEN);
    return {
      userId: rec.userId,
      username: rec.username,
      username_lc: rec.username_lc,
      createdAt: rec.createdAt || null,
      lastExportAt: rec.lastExportAt || null,
      migrated_v1: Boolean(rec.migrated_v1),
      version: version,
      kem: vault.kem || (version >= 4 ? RCVaultCore.KEM_768 : RCVaultCore.KEM_512),
      kdf: kdf,
      argon2: argon2,
      salt_len: saltLen,
      kdf_labels: vault.kdf_labels || null,
      hkdf_hash: vault.hkdf_hash || null,
      iterations: kdf === RCVaultCore.KDF_PBKDF2 ? (vault.iterations || RCVaultCore.DEFAULT_PROFILE_ITERATIONS) : null,
      scheme: vault.scheme || RCVaultCore.VAULT_SCHEME_V4
    };
  }

  function listProfiles(opts) {
    const reg = readRegistry(opts && opts.rawStorage);
    return Object.keys(reg.profiles)
      .sort()
      .map(function (k) { return sanitizeProfileSummary(reg.profiles[k]); })
      .filter(Boolean);
  }

  function getProfile(username, opts) {
    const reg = readRegistry(opts && opts.rawStorage);
    const key = normalizeUsername(username);
    return reg.profiles[key] ? sanitizeProfileSummary(reg.profiles[key]) : null;
  }

  function getBackoffStatus(username, opts) {
    const reg = readRegistry(opts && opts.rawStorage);
    const rec = reg.profiles[normalizeUsername(username)];
    if (!rec || !rec.backoff) return { fails: 0, remainingMs: 0, unlockAt: 0 };
    const now = (opts && typeof opts.now === 'number') ? opts.now : Date.now();
    const unlockAt = Number(rec.backoff.unlockAt) || 0;
    return {
      fails: Number(rec.backoff.fails) || 0,
      unlockAt: unlockAt,
      remainingMs: Math.max(0, unlockAt - now)
    };
  }

  function recordFailedAttempt(reg, username_lc, now, rawStorage) {
    const rec = reg.profiles[username_lc];
    if (!rec) return 0;
    const prevFails = (rec.backoff && Number(rec.backoff.fails)) || 0;
    const fails = prevFails + 1;
    const delayMs = Math.min(MAX_BACKOFF_MS, Math.pow(2, fails - 1) * 1000);
    rec.backoff = { fails: fails, unlockAt: now + delayMs };
    reg.profiles[username_lc] = rec;
    writeRegistry(reg, rawStorage);
    return delayMs;
  }

  function clearBackoff(reg, username_lc, rawStorage) {
    const rec = reg.profiles[username_lc];
    if (!rec) return;
    if (rec.backoff && (rec.backoff.fails || rec.backoff.unlockAt)) {
      rec.backoff = { fails: 0, unlockAt: 0 };
      reg.profiles[username_lc] = rec;
      writeRegistry(reg, rawStorage);
    }
  }

  function makeProfileRecord(username, username_lc, vault, extra) {
    const ex = extra || {};
    return {
      userId: ex.userId || computeUserId(username_lc),
      username: username,
      username_lc: username_lc,
      createdAt: ex.createdAt || new Date().toISOString(),
      lastExportAt: ex.lastExportAt || null,
      migrated_v1: Boolean(ex.migrated_v1),
      vault: vault,
      backoff: { fails: 0, unlockAt: 0 }
    };
  }

  function kdfOpts(opts) {
    return Object.assign({ workerUrl: WORKER_URL }, (opts && opts.kdfOptions) || {});
  }

  async function createProfile(username, password, opts) {
    const u = validateUsername(username);
    if (!u.ok) throw new Error(u.error);
    const p = validatePassword(password);
    if (!p.ok) throw new Error(p.error);

    const options = opts || {};
    const reg = readRegistry(options.rawStorage);
    if (reg.profiles[u.username_lc]) {
      throw new Error('A profile with that username already exists.');
    }
    const kdf = options.kdf || RCVaultCore.KDF_ARGON2ID;
    const isV4 = kdf === RCVaultCore.KDF_ARGON2ID && options.version !== 3;
    const kemGen = isV4 ? MLKEM768 : (MLKEM512 || MLKEM768);
    const { ek, dk } = kemGen.keyGen();
    try {
      const created = await RCVaultCore.createVaultRecordAsync({
        password: password,
        ek: ek,
        dk: dk,
        sentinel: PROFILE_SENTINEL,
        version: isV4 ? 4 : options.version,
        kdf: kdf,
        argon2: options.argon2 || RCVaultCore.DEFAULT_ARGON2_PARAMS,
        iterations: kdf === RCVaultCore.KDF_PBKDF2
          ? (options.iterations != null ? options.iterations : RCVaultCore.DEFAULT_PROFILE_ITERATIONS)
          : undefined,
        returnPwBind: isV4,
        kdfOptions: kdfOpts(options)
      });
      const vault = isV4 ? created.vault : created;
      const rec = makeProfileRecord(u.username, u.username_lc, vault);
      reg.profiles[u.username_lc] = rec;
      writeRegistry(reg, options.rawStorage);
      const out = { profile: sanitizeProfileSummary(rec), ek: ek, dk: dk };
      if (isV4) {
        out.pwBind = created.pwBind;
        out.v4Context = {
          scheme: vault.scheme,
          argon2: { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v },
          saltB64: vault.salt,
          saltLen: vault.salt_len
        };
      }
      return out;
    } catch (err) {
      ek.fill(0);
      dk.fill(0);
      throw err;
    }
  }

  function createProfileSync(username, password, opts) {
    const u = validateUsername(username);
    if (!u.ok) throw new Error(u.error);
    const p = validatePassword(password);
    if (!p.ok) throw new Error(p.error);
    const options = opts || {};
    const reg = readRegistry(options.rawStorage);
    if (reg.profiles[u.username_lc]) {
      throw new Error('A profile with that username already exists.');
    }
    const kdf = options.kdf || RCVaultCore.KDF_ARGON2ID;
    const isV4 = kdf === RCVaultCore.KDF_ARGON2ID && options.version !== 3;
    const kemGen = isV4 ? MLKEM768 : (MLKEM512 || MLKEM768);
    const { ek, dk } = kemGen.keyGen();
    try {
      const created = RCVaultCore.createVaultRecord({
        password: password,
        ek: ek,
        dk: dk,
        sentinel: PROFILE_SENTINEL,
        version: isV4 ? 4 : options.version,
        kdf: kdf,
        argon2: options.argon2 || RCVaultCore.DEFAULT_ARGON2_PARAMS,
        iterations: kdf === RCVaultCore.KDF_PBKDF2
          ? (options.iterations != null ? options.iterations : RCVaultCore.DEFAULT_PROFILE_ITERATIONS)
          : undefined,
        returnPwBind: isV4,
        kdfOptions: options.kdfOptions
      });
      const vault = isV4 ? created.vault : created;
      const rec = makeProfileRecord(u.username, u.username_lc, vault);
      reg.profiles[u.username_lc] = rec;
      writeRegistry(reg, options.rawStorage);
      const out = { profile: sanitizeProfileSummary(rec), ek: ek, dk: dk };
      if (isV4) {
        out.pwBind = created.pwBind;
        out.v4Context = {
          scheme: vault.scheme,
          argon2: { m: vault.argon2.m, t: vault.argon2.t, p: vault.argon2.p, v: vault.argon2.v },
          saltB64: vault.salt,
          saltLen: vault.salt_len
        };
      }
      return out;
    } catch (err) {
      ek.fill(0);
      dk.fill(0);
      throw err;
    }
  }

  async function authenticateProfile(username, password, opts) {
    const options = opts || {};
    const now = typeof options.now === 'number' ? options.now : Date.now();
    const reg = readRegistry(options.rawStorage);
    const username_lc = normalizeUsername(username);
    const rec = reg.profiles[username_lc];

    if (!rec) {
      throw new Error('Invalid username or password.');
    }
    if (rec.backoff && Number(rec.backoff.unlockAt) > now) {
      const waitSec = Math.ceil((rec.backoff.unlockAt - now) / 1000);
      const err = new Error('Too many failed attempts. Try again in ' + waitSec + 's.');
      err.code = 'BACKOFF';
      err.retryAfterMs = rec.backoff.unlockAt - now;
      throw err;
    }
    let keys;
    try {
      keys = await RCVaultCore.verifyAndUnwrapVaultAsync({
        password: password,
        vault: rec.vault,
        sentinel: PROFILE_SENTINEL,
        kdfOptions: kdfOpts(options)
      });
    } catch (_e) {
      const delayMs = recordFailedAttempt(reg, username_lc, now, options.rawStorage);
      const err = new Error('Invalid username or password.');
      err.code = 'INVALID_CREDENTIALS';
      err.retryAfterMs = delayMs;
      throw err;
    }

    clearBackoff(reg, username_lc, options.rawStorage);

    // Transparently upgrade legacy v2/v3 or weaker Argon2id records to Vault v4 on login.
    let legacyKeys = null;
    let commitUpgrade = null;
    if (options.autoUpgradeKdf !== false && rec.vault && RCVaultCore.needsKdfUpgrade(rec.vault)) {
      try {
        const wasLegacyKem = rec.vault.version < 4 || rec.vault.kem !== RCVaultCore.KEM_768;
        const newPair = wasLegacyKem ? MLKEM768.keyGen() : { ek: keys.ek, dk: keys.dk };
        const created = await RCVaultCore.rewrapVaultKeyAsync({
          newPassword: password,
          ek: newPair.ek,
          dk: newPair.dk,
          sentinel: PROFILE_SENTINEL,
          version: 4,
          kdf: RCVaultCore.KDF_ARGON2ID,
          argon2: RCVaultCore.DEFAULT_ARGON2_PARAMS,
          returnPwBind: true,
          kdfOptions: kdfOpts(options)
        });
        legacyKeys = { ek: keys.ek, dk: keys.dk, pwBind: keys.pwBind || null, v4Context: keys.v4Context || null };
        const nextVault = created.vault;
        if (options.deferUpgradeCommit === true) {
          rec.vault = nextVault;
          commitUpgrade = function () {
            const latest = readRegistry(options.rawStorage);
            if (latest.profiles[username_lc]) {
              latest.profiles[username_lc].vault = nextVault;
              writeRegistry(latest, options.rawStorage);
            }
          };
        } else {
          rec.vault = nextVault;
          reg.profiles[username_lc] = rec;
          writeRegistry(reg, options.rawStorage);
        }
        keys = {
          ek: newPair.ek,
          dk: newPair.dk,
          pwBind: created.pwBind,
          v4Context: {
            scheme: created.vault.scheme,
            argon2: { m: created.vault.argon2.m, t: created.vault.argon2.t, p: created.vault.argon2.p, v: created.vault.argon2.v },
            saltB64: created.vault.salt,
            saltLen: created.vault.salt_len
          }
        };
      } catch (_e) {
        // Non-fatal; user still signed in with existing vault
      }
    }

    const out = { profile: sanitizeProfileSummary(rec), ek: keys.ek, dk: keys.dk };
    if (keys.pwBind) {
      out.pwBind = keys.pwBind;
      out.v4Context = keys.v4Context;
    }
    if (legacyKeys) {
      out.legacyKeys = legacyKeys;
    }
    if (commitUpgrade) {
      out.commitUpgrade = commitUpgrade;
    }
    return out;
  }

  function authenticateProfileSync(username, password, opts) {
    const options = opts || {};
    const now = typeof options.now === 'number' ? options.now : Date.now();
    const reg = readRegistry(options.rawStorage);
    const username_lc = normalizeUsername(username);
    const rec = reg.profiles[username_lc];

    if (!rec) throw new Error('Invalid username or password.');
    if (rec.backoff && Number(rec.backoff.unlockAt) > now) {
      const waitSec = Math.ceil((rec.backoff.unlockAt - now) / 1000);
      const err = new Error('Too many failed attempts. Try again in ' + waitSec + 's.');
      err.code = 'BACKOFF';
      err.retryAfterMs = rec.backoff.unlockAt - now;
      throw err;
    }
    let keys;
    try {
      keys = RCVaultCore.verifyAndUnwrapVault({
        password: password,
        vault: rec.vault,
        sentinel: PROFILE_SENTINEL
      });
    } catch (_e) {
      const delayMs = recordFailedAttempt(reg, username_lc, now, options.rawStorage);
      const err = new Error('Invalid username or password.');
      err.code = 'INVALID_CREDENTIALS';
      err.retryAfterMs = delayMs;
      throw err;
    }
    clearBackoff(reg, username_lc, options.rawStorage);
    const out = { profile: sanitizeProfileSummary(rec), ek: keys.ek, dk: keys.dk };
    if (keys.pwBind) {
      out.pwBind = keys.pwBind;
      out.v4Context = keys.v4Context;
    }
    return out;
  }

  function markMigrated(username, opts) {
    const reg = readRegistry(opts && opts.rawStorage);
    const key = normalizeUsername(username);
    if (!reg.profiles[key]) return;
    reg.profiles[key].migrated_v1 = true;
    writeRegistry(reg, opts && opts.rawStorage);
  }

  function updateLastExportAt(username, iso, opts) {
    const reg = readRegistry(opts && opts.rawStorage);
    const key = normalizeUsername(username);
    if (!reg.profiles[key]) return;
    reg.profiles[key].lastExportAt = iso || new Date().toISOString();
    writeRegistry(reg, opts && opts.rawStorage);
  }

  async function changePassword(username, currentPassword, newPassword, opts) {
    const p = validatePassword(newPassword);
    if (!p.ok) throw new Error(p.error);
    const options = opts || {};
    const auth = await authenticateProfile(username, currentPassword, Object.assign({}, options, { autoUpgradeKdf: false }));
    const wasLegacyKem = auth.profile.version < 4 || auth.profile.kem !== RCVaultCore.KEM_768;
    const nextPair = wasLegacyKem ? MLKEM768.keyGen() : { ek: auth.ek, dk: auth.dk };
    let newPwBind = null;
    let keepNewKeys = false;
    try {
      const rewrapped = await RCVaultCore.rewrapVaultKeyAsync({
        newPassword: newPassword,
        ek: nextPair.ek,
        dk: nextPair.dk,
        sentinel: PROFILE_SENTINEL,
        version: 4,
        kdf: RCVaultCore.KDF_ARGON2ID,
        argon2: options.argon2 || RCVaultCore.DEFAULT_ARGON2_PARAMS,
        returnPwBind: true,
        kdfOptions: kdfOpts(options)
      });
      newPwBind = rewrapped.pwBind;
      const newVault = rewrapped.vault;
      const newV4Context = {
        scheme: newVault.scheme,
        argon2: { m: newVault.argon2.m, t: newVault.argon2.t, p: newVault.argon2.p, v: newVault.argon2.v },
        saltB64: newVault.salt,
        saltLen: newVault.salt_len
      };
      if (typeof options.reencryptFn === 'function') {
        await options.reencryptFn(
          { ek: auth.ek, dk: auth.dk, pwBind: auth.pwBind || null, v4Context: auth.v4Context || null },
          { ek: nextPair.ek, dk: nextPair.dk, pwBind: newPwBind, v4Context: newV4Context }
        );
      }
      const reg = readRegistry(options.rawStorage);
      const key = normalizeUsername(username);
      if (!reg.profiles[key]) {
        throw new Error('Profile no longer exists.');
      }
      reg.profiles[key].vault = newVault;
      reg.profiles[key].backoff = { fails: 0, unlockAt: 0 };
      writeRegistry(reg, options.rawStorage);
      const profile = sanitizeProfileSummary(reg.profiles[key]);
      if (options.returnKeys === true) {
        keepNewKeys = true;
        return {
          profile: profile,
          ek: nextPair.ek,
          dk: nextPair.dk,
          pwBind: newPwBind,
          v4Context: newV4Context
        };
      }
      return profile;
    } finally {
      if (!keepNewKeys || wasLegacyKem) {
        auth.ek.fill(0);
        auth.dk.fill(0);
      }
      if (auth.pwBind) auth.pwBind.fill(0);
      if (!keepNewKeys) {
        if (wasLegacyKem) {
          nextPair.ek.fill(0);
          nextPair.dk.fill(0);
        }
        if (newPwBind) newPwBind.fill(0);
      }
    }
  }

  async function deleteProfile(username, password, storageCleanupFn, opts) {
    const options = opts || {};
    const auth = await authenticateProfile(username, password, Object.assign({}, options, { autoUpgradeKdf: false }));
    try {
      const userId = auth.profile.userId;
      if (typeof storageCleanupFn === 'function') {
        await storageCleanupFn(userId);
      }
      const reg = readRegistry(options.rawStorage);
      delete reg.profiles[normalizeUsername(username)];
      writeRegistry(reg, options.rawStorage);
      return { deleted: true, userId: userId };
    } finally {
      if (auth.ek) auth.ek.fill(0);
      if (auth.dk) auth.dk.fill(0);
      if (auth.pwBind) auth.pwBind.fill(0);
    }
  }

  async function removeProfile(username, storageCleanupFn, opts) {
    const options = opts || {};
    const reg = readRegistry(options.rawStorage);
    const key = normalizeUsername(username);
    const rec = reg.profiles[key];
    if (!rec) {
      throw new Error('Profile not found.');
    }
    const userId = rec.userId;
    if (typeof storageCleanupFn === 'function') {
      await storageCleanupFn(userId);
    }
    const latestReg = readRegistry(options.rawStorage);
    delete latestReg.profiles[key];
    writeRegistry(latestReg, options.rawStorage);
    return { deleted: true, userId: userId };
  }

  // Export encrypted profile bundle (.profile) — zero plaintext leaves the browser.
  async function exportProfileBundle(params) {
    const p = params || {};
    const options = p.opts || {};
    const auth = await authenticateProfile(p.username, p.password, Object.assign({}, options, { autoUpgradeKdf: false }));
    try {
      const reg = readRegistry(options.rawStorage);
      const rec = reg.profiles[normalizeUsername(p.username)];
      if (!rec) throw new Error('Profile not found.');

      const collected = (typeof p.collectUserDataFn === 'function')
        ? await p.collectUserDataFn(rec.userId)
        : { localStorage: {}, indexedDB: {} };

      const exportedAt = new Date().toISOString();
      const payload = {
        format: BUNDLE_FORMAT,
        version: BUNDLE_VERSION,
        exportedAt: exportedAt,
        profile: {
          userId: rec.userId,
          username: rec.username,
          username_lc: rec.username_lc,
          createdAt: rec.createdAt,
          migrated_v1: Boolean(rec.migrated_v1),
          vault: rec.vault
        },
        data: {
          localStorage: collected.localStorage || {},
          indexedDB: collected.indexedDB || {}
        }
      };
      const integrity = RCCrypto.canonicalJsonHash(payload);
      const bundle = {
        format: BUNDLE_FORMAT,
        version: BUNDLE_VERSION,
        integrity: integrity,
        payload: payload
      };
      const text = JSON.stringify(bundle);
      updateLastExportAt(rec.username, exportedAt, options);
      const dateStamp = exportedAt.slice(0, 10);
      return {
        filename: rec.username_lc + '-profile-' + dateStamp + '.profile',
        text: text,
        bundle: bundle,
        exportedAt: exportedAt,
        keyCount: Object.keys(payload.data.localStorage).length,
        dbCount: Object.keys(payload.data.indexedDB).length
      };
    } finally {
      if (auth.ek) auth.ek.fill(0);
      if (auth.dk) auth.dk.fill(0);
      if (auth.pwBind) auth.pwBind.fill(0);
    }
  }

  // Validate and import encrypted .profile bundle.
  // Verifies structure, integrity hash, and password BEFORE writing anything.
  async function importProfileBundle(params) {
    const p = params || {};
    const options = p.opts || {};
    const rawText = String(p.bundleText || '');
    if (!rawText) throw new Error('Profile file is empty.');
    if (rawText.length > MAX_BUNDLE_BYTES) {
      throw new Error('Profile file exceeds the 50 MB limit.');
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_e) {
      throw new Error('Profile file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || RCCrypto.hasUnsafeKeys(parsed)) {
      throw new Error('Profile file contains unsafe or malformed structure.');
    }
    if (parsed.format !== BUNDLE_FORMAT || parsed.version !== BUNDLE_VERSION) {
      throw new Error('Unsupported profile file format or version.');
    }
    if (!parsed.payload || typeof parsed.payload !== 'object' || typeof parsed.integrity !== 'string') {
      throw new Error('Profile file is missing required payload or integrity hash.');
    }

    const expectedHash = RCCrypto.canonicalJsonHash(parsed.payload);
    if (!RCCrypto.constantTimeEqual(RCCrypto.utf8Encode(expectedHash), RCCrypto.utf8Encode(parsed.integrity))) {
      throw new Error('Profile file integrity check failed (file may be tampered or corrupted).');
    }

    const srcProfile = parsed.payload.profile;
    if (!srcProfile || !srcProfile.vault || typeof srcProfile.username !== 'string') {
      throw new Error('Profile record inside file is malformed.');
    }
    RCVaultCore.validateVaultKdf(srcProfile.vault);

    // Verify password unlocks the bundle BEFORE writing anything
    const keys = await RCVaultCore.verifyAndUnwrapVaultAsync({
      password: p.password,
      vault: srcProfile.vault,
      sentinel: PROFILE_SENTINEL,
      kdfOptions: kdfOpts(options)
    });
    try {
      const reg = readRegistry(options.rawStorage);
      let targetUsername = p.targetUsernameOverride ? String(p.targetUsernameOverride).trim() : srcProfile.username;
      const validTarget = validateUsername(targetUsername);
      if (!validTarget.ok) throw new Error(validTarget.error);

      const existing = reg.profiles[validTarget.username_lc];
      const mode = p.mode || 'create';
      if (existing && mode === 'cancel') {
        throw new Error('Import cancelled.');
      }
      if (existing && mode === 'create') {
        const err = new Error('A profile named "' + validTarget.username + '" already exists.');
        err.code = 'CONFLICT';
        throw err;
      }

      // Preserve original userId so AAD bindings (userId|store|key) stay valid.
      // Validate format strictly to prevent namespace delimiter injection (e.g. colons).
      const rawUserId = srcProfile.userId;
      if (rawUserId != null && (typeof rawUserId !== 'string' || !/^[0-9a-f]{16}$/i.test(rawUserId))) {
        throw new Error('Profile file contains an invalid userId format.');
      }
      const targetUserId = rawUserId ? rawUserId.toLowerCase() : computeUserId(srcProfile.username_lc);
      for (const k of Object.keys(reg.profiles)) {
        if (mode === 'replace' && k === validTarget.username_lc) continue;
        if (reg.profiles[k].userId === targetUserId) {
          throw new Error('Cannot import under a new name while another profile with the same key ID exists. Choose Replace on that profile instead.');
        }
      }

      // Optional backup of existing profile on replace
      if (existing && mode === 'replace' && typeof p.backupExistingFn === 'function') {
        await p.backupExistingFn(existing);
      }

      const srcData = parsed.payload.data || { localStorage: {}, indexedDB: {} };
      const lsData = (srcData.localStorage && typeof srcData.localStorage === 'object') ? srcData.localStorage : {};
      const idbData = (srcData.indexedDB && typeof srcData.indexedDB === 'object') ? srcData.indexedDB : {};

      // Stage/write data; if write fails, do NOT update registry
      let writeStats = { importedKeys: 0, importedDbs: 0 };
      if (typeof p.writeUserDataFn === 'function') {
        writeStats = await p.writeUserDataFn(targetUserId, { localStorage: lsData, indexedDB: idbData }) || writeStats;
      }

      const newRec = makeProfileRecord(validTarget.username, validTarget.username_lc, srcProfile.vault, {
        userId: targetUserId,
        createdAt: srcProfile.createdAt,
        lastExportAt: parsed.payload.exportedAt || null,
        migrated_v1: Boolean(srcProfile.migrated_v1)
      });
      reg.profiles[validTarget.username_lc] = newRec;
      writeRegistry(reg, options.rawStorage);

      return {
        profile: sanitizeProfileSummary(newRec),
        importedKeys: writeStats.importedKeys != null ? writeStats.importedKeys : Object.keys(lsData).length,
        importedDbs: writeStats.importedDbs != null ? writeStats.importedDbs : Object.keys(idbData).length
      };
    } finally {
      if (keys.ek) keys.ek.fill(0);
      if (keys.dk) keys.dk.fill(0);
      if (keys.pwBind) keys.pwBind.fill(0);
    }
  }

  return {
    REGISTRY_KEY,
    PROFILE_SENTINEL,
    BUNDLE_FORMAT,
    BUNDLE_VERSION,
    MAX_BUNDLE_BYTES,
    MIN_PASSWORD_LEN,
    validateUsername,
    validatePassword,
    passwordStrength,
    computeUserId,
    listProfiles,
    getProfile,
    getBackoffStatus,
    createProfile,
    createProfileSync,
    authenticateProfile,
    authenticateProfileSync,
    markMigrated,
    updateLastExportAt,
    changePassword,
    deleteProfile,
    removeProfile,
    exportProfileBundle,
    importProfileBundle
  };
});
