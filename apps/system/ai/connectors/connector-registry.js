/* ==========================================================================
   apps/system/ai/connectors/connector-registry.js
   Registry for third-party agent connector adapters.
   Zero external dependencies. UMD: window.CarnSiAiConnectorRegistry / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiConnectorRegistry = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const _adapters = new Map();

  function normalizeId(id) {
    return String(id || '').trim().toLowerCase();
  }

  function register(adapter) {
    if (!adapter || typeof adapter !== 'object') {
      throw new Error('Adapter must be an object.');
    }
    const id = normalizeId(adapter.id);
    if (!id) throw new Error('Adapter id is required.');
    if (typeof adapter.chatStream !== 'function') {
      throw new Error('Adapter "' + id + '" must implement chatStream().');
    }
    _adapters.set(id, adapter);
    return adapter;
  }

  function unregister(id) {
    return _adapters.delete(normalizeId(id));
  }

  function get(id) {
    return _adapters.get(normalizeId(id)) || null;
  }

  function has(id) {
    return _adapters.has(normalizeId(id));
  }

  function list() {
    return Array.from(_adapters.values());
  }

  function reset() {
    _adapters.clear();
  }

  function registerDefaults() {
    const candidates = [
      (root && root.CarnSiAiProviderGemini) || (typeof require === 'function' ? safeReq('./providers/gemini.js') : null),
      (root && root.CarnSiAiProviderAnthropic) || (typeof require === 'function' ? safeReq('./providers/anthropic.js') : null),
      (root && root.CarnSiAiProviderOpenAI) || (typeof require === 'function' ? safeReq('./providers/openai.js') : null),
      (root && root.CarnSiAiProviderOpenRouter) || (typeof require === 'function' ? safeReq('./providers/openrouter.js') : null),
      (root && root.CarnSiAiProviderGitHubCopilot) || (typeof require === 'function' ? safeReq('./providers/github-copilot.js') : null)
    ];
    for (let i = 0; i < candidates.length; i++) {
      if (candidates[i] && candidates[i].id) {
        register(candidates[i]);
      }
    }
  }

  function safeReq(modPath) {
    try {
      return require(modPath);
    } catch (_e) {
      return null;
    }
  }

  registerDefaults();

  return {
    register,
    unregister,
    get,
    has,
    list,
    reset,
    registerDefaults
  };
});
