/* ==========================================================================
   apps/system/ai/connectors/key-vault.js
   Encrypted per-provider API key storage backed by RCSecureStore.
   - Keys are stored strictly in the signed-in user's encrypted namespace.
   - Refuses all operations when locked/guest or when policy forbids provider.
   - Never logs keys and never writes plaintext keys to raw storage.
   Zero external dependencies. UMD: window.CarnSiAiKeyVault / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiKeyVault = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const STORAGE_KEY = 'carnsi_ai_connector_keys_v1';
  let _overrides = {};

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function resetConfig() {
    _overrides = {};
  }

  function getMod(key, globalName) {
    if (_overrides[key] !== undefined) return _overrides[key];
    if (root && root[globalName]) return root[globalName];
    try {
      if (root && root.parent && root.parent !== root && root.parent[globalName]) {
        return root.parent[globalName];
      }
    } catch (_e) { /* cross-origin */ }
    return null;
  }

  function getSecureStore() { return getMod('secureStore', 'RCSecureStore'); }
  function getPolicy() { return getMod('policy', 'CarnSiAiPolicy'); }
  function getRegistry() { return getMod('registry', 'CarnSiAiConnectorRegistry'); }

  function normProvider(id) {
    return String(id || '').trim().toLowerCase();
  }

  function requireUnlockedStore() {
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) {
      const err = new Error('Session is locked. Unlock your account to access provider API keys.');
      err.code = 'session_locked';
      throw err;
    }
    return store;
  }

  function requirePolicyAllowed(action, providerId) {
    const policy = getPolicy();
    if (!policy || typeof policy.can !== 'function') {
      const err = new Error('AI policy engine is unavailable.');
      err.code = 'policy_unavailable';
      throw err;
    }
    const check = policy.can(action, { providerId: providerId });
    if (!check || !check.allowed) {
      const err = new Error((check && check.reason) || 'Action denied by AI policy.');
      err.code = 'policy_denied';
      throw err;
    }
  }

  function getStoreLs(store) {
    if (store && store.localStorage && typeof store.localStorage.getItem === 'function') {
      return store.localStorage;
    }
    return store;
  }

  function readKeyMap(store) {
    const ls = getStoreLs(store);
    const raw = ls.getItem(STORAGE_KEY);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeKeyMap(store, map) {
    const ls = getStoreLs(store);
    ls.setItem(STORAGE_KEY, JSON.stringify(map));
  }

  function maskKey(key) {
    const s = String(key || '');
    if (s.length <= 8) return '****';
    return s.slice(0, 4) + '...' + s.slice(-4);
  }

  function setKey(providerId, apiKey) {
    const prov = normProvider(providerId);
    if (!prov) throw new Error('Provider ID is required.');
    const key = String(apiKey || '').trim();
    if (!key) throw new Error('API key cannot be empty.');

    const store = requireUnlockedStore();
    requirePolicyAllowed('manage_keys', prov);

    const map = readKeyMap(store);
    const now = new Date().toISOString();
    map[prov] = {
      key: key,
      masked: maskKey(key),
      updatedAt: now,
      createdAt: (map[prov] && map[prov].createdAt) || now
    };
    writeKeyMap(store, map);
    return { providerId: prov, masked: map[prov].masked, updatedAt: now };
  }

  function rotateKey(providerId, newApiKey) {
    return setKey(providerId, newApiKey);
  }

  function getKey(providerId) {
    const prov = normProvider(providerId);
    if (!prov) throw new Error('Provider ID is required.');
    const store = requireUnlockedStore();
    requirePolicyAllowed('use_provider', prov);

    const map = readKeyMap(store);
    const entry = map[prov];
    if (!entry || typeof entry.key !== 'string' || !entry.key) return null;
    return entry.key;
  }

  function hasKey(providerId) {
    const prov = normProvider(providerId);
    if (!prov) return false;
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) return false;
    const map = readKeyMap(store);
    return Boolean(map[prov] && typeof map[prov].key === 'string' && map[prov].key);
  }

  function deleteKey(providerId) {
    const prov = normProvider(providerId);
    if (!prov) throw new Error('Provider ID is required.');
    const store = requireUnlockedStore();
    const map = readKeyMap(store);
    const existed = Boolean(map[prov]);
    delete map[prov];
    writeKeyMap(store, map);
    return { deleted: existed, providerId: prov };
  }

  function listConfiguredProviders() {
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) return [];
    const map = readKeyMap(store);
    return Object.keys(map)
      .filter(function (k) { return map[k] && typeof map[k].key === 'string' && map[k].key; })
      .sort()
      .map(function (k) {
        return {
          providerId: k,
          masked: map[k].masked || maskKey(map[k].key),
          createdAt: map[k].createdAt || null,
          updatedAt: map[k].updatedAt || null
        };
      });
  }

  async function testKey(providerId, opts) {
    const prov = normProvider(providerId);
    const o = opts && typeof opts === 'object' ? opts : {};
    const store = requireUnlockedStore();
    requirePolicyAllowed('use_provider', prov);

    const key = o.key ? String(o.key).trim() : (readKeyMap(store)[prov] && readKeyMap(store)[prov].key);
    if (!key) {
      return { ok: false, error: 'No API key configured for provider "' + prov + '".' };
    }
    const registry = getRegistry();
    const adapter = registry && typeof registry.get === 'function' ? registry.get(prov) : null;
    if (!adapter || typeof adapter.validateKey !== 'function') {
      return { ok: false, error: 'Provider adapter "' + prov + '" does not support key validation.' };
    }
    return adapter.validateKey(key, { fetchFn: o.fetchFn, signal: o.signal, maxRetries: o.maxRetries, baseDelayMs: o.baseDelayMs });
  }

  return {
    STORAGE_KEY,
    configure,
    resetConfig,
    setKey,
    rotateKey,
    getKey,
    hasKey,
    deleteKey,
    listConfiguredProviders,
    testKey
  };
});
