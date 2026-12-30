/* ==========================================================================
   apps/system/ai/connectors/providers/openrouter.js
   OpenRouter connector backed by OpenRouter's OpenAI-compatible Chat Completions
   REST + SSE API, including attribution headers and provider routing settings.
   Docs: https://openrouter.ai/docs/quickstart
   Endpoint: https://openrouter.ai/api/v1
   Zero external dependencies. UMD: window.CarnSiAiProviderOpenRouter / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const base = (root && root.CarnSiAiProviderBase) || (typeof require === 'function' ? require('../provider-base.js') : null);
  if (!base) {
    throw new Error('provider-base.js must load before providers/openrouter.js');
  }
  const api = factory(base, root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiProviderOpenRouter = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base, root) {
  'use strict';

  const ORIGIN = 'https://openrouter.ai';
  const BASE_URL = ORIGIN + '/api/v1';
  const SETTINGS_KEY = 'carnsi_ai_openrouter_settings_v1';
  const VALID_SORTS = new Set(['', 'price', 'throughput', 'latency']);
  const VALID_DATA_COLLECTION = new Set(['deny', 'allow']);

  let _overrides = {};

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function resetConfig() {
    _overrides = {};
  }

  function getSecureStore() {
    if (_overrides.secureStore !== undefined) return _overrides.secureStore;
    if (root && root.RCSecureStore) return root.RCSecureStore;
    try {
      if (root && root.parent && root.parent !== root && root.parent.RCSecureStore) {
        return root.parent.RCSecureStore;
      }
    } catch (_e) { /* cross-origin */ }
    return null;
  }

  function getStoreLs(store) {
    if (store && store.localStorage && typeof store.localStorage.getItem === 'function') {
      return store.localStorage;
    }
    return store;
  }

  function defaultSettings() {
    return {
      siteUrl: 'https://carn.si',
      appTitle: 'carn.si Connect.AI',
      sort: '',
      dataCollection: 'deny',
      zdr: false,
      allowFallbacks: true,
      providerOrder: [],
      onlyProviders: [],
      ignoreProviders: [],
      fallbackModels: []
    };
  }

  function normalizeStringList(val) {
    const arr = Array.isArray(val)
      ? val
      : (typeof val === 'string' ? val.split(',') : []);
    const seen = new Set();
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const s = String(arr[i] || '').trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  }

  function sanitizeSettings(raw) {
    const def = defaultSettings();
    if (!raw || typeof raw !== 'object') return def;
    const siteUrl = raw.siteUrl !== undefined ? String(raw.siteUrl || '').trim().slice(0, 200) : def.siteUrl;
    const appTitle = raw.appTitle !== undefined ? String(raw.appTitle || '').trim().slice(0, 120) : def.appTitle;
    const sortRaw = raw.sort !== undefined ? String(raw.sort || '').trim().toLowerCase() : def.sort;
    const sort = VALID_SORTS.has(sortRaw) ? sortRaw : def.sort;
    const dcRaw = raw.dataCollection !== undefined ? String(raw.dataCollection || '').trim().toLowerCase() : def.dataCollection;
    const dataCollection = VALID_DATA_COLLECTION.has(dcRaw) ? dcRaw : def.dataCollection;
    return {
      siteUrl: siteUrl,
      appTitle: appTitle,
      sort: sort,
      dataCollection: dataCollection,
      zdr: raw.zdr !== undefined ? Boolean(raw.zdr) : def.zdr,
      allowFallbacks: raw.allowFallbacks !== undefined ? Boolean(raw.allowFallbacks) : def.allowFallbacks,
      providerOrder: raw.providerOrder !== undefined ? normalizeStringList(raw.providerOrder) : def.providerOrder,
      onlyProviders: raw.onlyProviders !== undefined ? normalizeStringList(raw.onlyProviders) : def.onlyProviders,
      ignoreProviders: raw.ignoreProviders !== undefined ? normalizeStringList(raw.ignoreProviders) : def.ignoreProviders,
      fallbackModels: raw.fallbackModels !== undefined ? normalizeStringList(raw.fallbackModels) : def.fallbackModels
    };
  }

  function getSettings() {
    const store = getSecureStore();
    const ls = getStoreLs(store);
    try {
      let raw = null;
      if (ls && typeof ls.getItem === 'function') {
        raw = ls.getItem(SETTINGS_KEY);
      } else if (root && root.localStorage && typeof root.localStorage.getItem === 'function') {
        raw = root.localStorage.getItem(SETTINGS_KEY);
      }
      if (!raw) return defaultSettings();
      return sanitizeSettings(JSON.parse(raw));
    } catch (_e) {
      return defaultSettings();
    }
  }

  function setSettings(patch) {
    const current = getSettings();
    const merged = sanitizeSettings(Object.assign({}, current, (patch && typeof patch === 'object') ? patch : {}));
    const store = getSecureStore();
    const ls = getStoreLs(store);
    if (ls && typeof ls.setItem === 'function') {
      ls.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } else if (root && root.localStorage && typeof root.localStorage.setItem === 'function') {
      root.localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    }
    return merged;
  }

  function resetSettings() {
    const def = defaultSettings();
    const store = getSecureStore();
    const ls = getStoreLs(store);
    if (ls && typeof ls.setItem === 'function') {
      ls.setItem(SETTINGS_KEY, JSON.stringify(def));
    } else if (root && root.localStorage && typeof root.localStorage.setItem === 'function') {
      root.localStorage.setItem(SETTINGS_KEY, JSON.stringify(def));
    }
    return def;
  }

  function cleanKey(key) {
    const k = String(key || '').trim();
    if (!k) throw new Error('OpenRouter API key is required.');
    return k;
  }

  function makeHeaders(key, hasBody, settings) {
    const s = sanitizeSettings(settings || getSettings());
    const h = { 'Authorization': 'Bearer ' + cleanKey(key) };
    if (hasBody) h['Content-Type'] = 'application/json';
    if (s.siteUrl) h['HTTP-Referer'] = s.siteUrl;
    if (s.appTitle) h['X-Title'] = s.appTitle;
    return h;
  }

  function buildProviderRouting(settings) {
    const s = sanitizeSettings(settings);
    const routing = {};
    if (s.providerOrder.length > 0) routing.order = s.providerOrder.slice();
    if (s.onlyProviders.length > 0) routing.only = s.onlyProviders.slice();
    if (s.ignoreProviders.length > 0) routing.ignore = s.ignoreProviders.slice();
    if (s.sort) routing.sort = s.sort;
    if (s.dataCollection) routing.data_collection = s.dataCollection;
    if (s.zdr) routing.zdr = true;
    routing.allow_fallbacks = Boolean(s.allowFallbacks);
    return routing;
  }

  function toChatMessages(messages) {
    const out = [];
    const list = Array.isArray(messages) ? messages : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || typeof m !== 'object') continue;
      if (m.role === 'system' || m.role === 'user') {
        out.push({ role: m.role, content: String(m.content || '') });
        continue;
      }
      if (m.role === 'assistant') {
        const msg = { role: 'assistant', content: m.content ? String(m.content) : null };
        if (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
          msg.tool_calls = m.toolCalls
            .filter(function (tc) { return tc && tc.name; })
            .map(function (tc, j) {
              return {
                id: String(tc.id || ('or_tc_' + j)),
                type: 'function',
                function: {
                  name: tc.name,
                  arguments: JSON.stringify((tc.arguments && typeof tc.arguments === 'object') ? tc.arguments : {})
                }
              };
            });
        }
        out.push(msg);
        continue;
      }
      if (m.role === 'tool') {
        out.push({
          role: 'tool',
          tool_call_id: String(m.toolCallId || m.id || 'tool_0'),
          content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content == null ? '' : m.content)
        });
      }
    }
    return out;
  }

  function toChatTools(tools) {
    if (!Array.isArray(tools) || tools.length === 0) return undefined;
    return tools.map(function (t) {
      return {
        type: 'function',
        function: {
          name: String(t.name || t.id || '').replace(/\./g, '_'),
          description: String(t.description || ''),
          parameters: t.parameters || t.inputSchema || { type: 'object', properties: {} }
        }
      };
    });
  }

  async function validateKey(key, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const fetchFn = Base.resolveFetch(o.fetchFn);
    try {
      const res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/auth/key',
        { method: 'GET', headers: makeHeaders(key, false, o.openRouterSettings), signal: o.signal },
        { maxRetries: o.maxRetries !== undefined ? o.maxRetries : 1, baseDelayMs: o.baseDelayMs }
      );
      if (!res.ok) {
        return { ok: false, status: res.status, error: await Base.readErrorBody(res) };
      }
      return { ok: true, status: res.status };
    } catch (err) {
      return { ok: false, status: 0, error: Base.redactSecrets(err && err.message ? err.message : 'Network error') };
    }
  }

  async function listModels(key, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const fetchFn = Base.resolveFetch(o.fetchFn);
    const res = await Base.fetchWithBackoff(
      fetchFn,
      BASE_URL + '/models',
      { method: 'GET', headers: makeHeaders(key, false, o.openRouterSettings), signal: o.signal },
      { maxRetries: o.maxRetries, baseDelayMs: o.baseDelayMs }
    );
    if (!res.ok) {
      throw new Error('OpenRouter listModels failed (' + res.status + '): ' + await Base.readErrorBody(res));
    }
    const data = await res.json();
    const list = Array.isArray(data && data.data) ? data.data : [];
    return list
      .filter(function (m) { return m && typeof m.id === 'string'; })
      .sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); })
      .map(function (m) {
        let pricing = null;
        if (m.pricing && typeof m.pricing === 'object') {
          const inPerTok = Number(m.pricing.prompt);
          const outPerTok = Number(m.pricing.completion);
          if (isFinite(inPerTok) && isFinite(outPerTok) && inPerTok >= 0 && outPerTok >= 0) {
            pricing = {
              inputPerMillion: inPerTok * 1e6,
              outputPerMillion: outPerTok * 1e6
            };
          }
        }
        return {
          id: m.id,
          label: String(m.name || m.id),
          description: String(m.description || ''),
          pricing: pricing
        };
      });
  }

  async function* chatStream(params) {
    const p = params && typeof params === 'object' ? params : {};
    const fetchFn = Base.resolveFetch(p.fetchFn);
    const model = String(p.model || '').trim();
    if (!model) {
      yield Base.errorEvent('invalid_model', 'Model name is required.');
      return;
    }

    const settings = sanitizeSettings(p.openRouterSettings || getSettings());
    const body = {
      model: model,
      messages: toChatMessages(p.messages),
      stream: true,
      stream_options: { include_usage: true }
    };
    const tools = toChatTools(p.tools);
    if (tools) body.tools = tools;
    if (settings.fallbackModels.length > 0) {
      const chain = [model];
      for (let i = 0; i < settings.fallbackModels.length; i++) {
        if (chain.indexOf(settings.fallbackModels[i]) === -1) chain.push(settings.fallbackModels[i]);
      }
      body.models = chain;
    }
    const providerRouting = buildProviderRouting(settings);
    if (Object.keys(providerRouting).length > 0) {
      body.provider = providerRouting;
    }

    let res;
    try {
      res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/chat/completions',
        {
          method: 'POST',
          headers: makeHeaders(p.key, true, settings),
          body: JSON.stringify(body),
          signal: p.signal
        },
        { maxRetries: p.maxRetries, baseDelayMs: p.baseDelayMs }
      );
    } catch (err) {
      if (err && err.name === 'AbortError') {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      yield Base.errorEvent('network_error', Base.redactSecrets(err && err.message ? err.message : 'Network error.'));
      return;
    }

    if (!res.ok) {
      yield Base.errorEvent('http_error', await Base.readErrorBody(res), res.status);
      return;
    }

    const pendingCalls = new Map(); // index -> { id, name, argsBuf }
    let finishReason = 'stop';

    try {
      for await (const frame of Base.parseSseStream(res.body, p.signal)) {
        let payload;
        try {
          payload = JSON.parse(frame.data);
        } catch (_e) {
          continue;
        }
        if (payload.error) {
          const e = payload.error;
          yield Base.errorEvent(e.code || 'stream_error', Base.redactSecrets(e.message || 'OpenRouter stream error'), e.code);
          return;
        }
        const choices = Array.isArray(payload.choices) ? payload.choices : [];
        if (choices.length > 0) {
          const ch = choices[0];
          const delta = ch && ch.delta;
          if (delta && typeof delta.content === 'string' && delta.content.length > 0) {
            yield Base.textEvent(delta.content);
          }
          if (delta && Array.isArray(delta.tool_calls)) {
            for (let i = 0; i < delta.tool_calls.length; i++) {
              const tc = delta.tool_calls[i];
              const idx = tc.index !== undefined ? tc.index : i;
              let entry = pendingCalls.get(idx);
              if (!entry) {
                entry = { id: tc.id || ('or_tc_' + idx), name: '', argsBuf: '' };
                pendingCalls.set(idx, entry);
              }
              if (tc.id) entry.id = tc.id;
              if (tc.function) {
                if (tc.function.name) entry.name += tc.function.name;
                if (typeof tc.function.arguments === 'string') entry.argsBuf += tc.function.arguments;
              }
            }
          }
          if (ch && ch.finish_reason) {
            finishReason = String(ch.finish_reason);
            if (finishReason === 'tool_calls') {
              for (const entry of pendingCalls.values()) {
                if (entry.name) {
                  yield Base.toolCallEvent({ id: entry.id, name: entry.name, arguments: entry.argsBuf || '{}' });
                }
              }
              pendingCalls.clear();
            }
          }
        }
        if (payload.usage) {
          yield Base.usageEvent({
            inputTokens: payload.usage.prompt_tokens || 0,
            outputTokens: payload.usage.completion_tokens || 0,
            totalTokens: payload.usage.total_tokens
          });
        }
      }
      if (p.signal && p.signal.aborted) {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      yield Base.errorEvent('stream_error', Base.redactSecrets(err && err.message ? err.message : 'Stream interrupted.'));
      return;
    }

    for (const entry of pendingCalls.values()) {
      if (entry.name) {
        yield Base.toolCallEvent({ id: entry.id, name: entry.name, arguments: entry.argsBuf || '{}' });
      }
    }
    yield Base.doneEvent(finishReason);
  }

  return {
    id: 'openrouter',
    label: 'OpenRouter',
    origin: ORIGIN,
    SETTINGS_KEY,
    capabilities: Object.freeze({ streaming: true, tools: true }),
    configure,
    resetConfig,
    defaultSettings,
    sanitizeSettings,
    getSettings,
    setSettings,
    resetSettings,
    validateKey,
    listModels,
    chatStream
  };
});
