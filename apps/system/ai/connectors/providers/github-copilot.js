/* ==========================================================================
   apps/system/ai/connectors/providers/github-copilot.js
   GitHub Copilot connector. Default models.github.ai and api.githubcopilot.com
   endpoints have been removed; only user-supplied custom HTTPS endpoints are
   allowed. Official GitHub Copilot REST API reference (management endpoints on
   api.github.com): https://docs.github.com/en/rest/copilot?apiVersion=2026-03-10
   Settings are stored encrypted via RCSecureStore.
   Zero external dependencies. UMD: window.CarnSiAiProviderGitHubCopilot / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const base = (root && root.CarnSiAiProviderBase) || (typeof require === 'function' ? require('../provider-base.js') : null);
  if (!base) {
    throw new Error('provider-base.js must load before providers/github-copilot.js');
  }
  const api = factory(base, root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiProviderGitHubCopilot = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base, root) {
  'use strict';

  const ORIGIN = 'https://api.github.com';
  const DOCS_URL = 'https://docs.github.com/en/rest/copilot?apiVersion=2026-03-10';
  const SETTINGS_KEY = 'carnsi_ai_copilot_settings_v1';
  const VALID_MODES = new Set(['custom']);
  const BLOCKED_HOSTS = new Set(['models.github.ai', 'api.githubcopilot.com']);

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
      endpointMode: 'custom',
      customBaseUrl: '',
      organization: '',
      apiVersion: '2026-03-10',
      editorVersion: 'carn.si-ai-connect/1.0'
    };
  }

  function validateCustomBaseUrl(rawUrl) {
    const u = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (!u) return '';
    if (!(/^https:\/\//i.test(u) || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(u))) {
      throw new Error('Custom base URL must start with https:// (or http://localhost / http://127.0.0.1).');
    }
    try {
      const host = new URL(u).hostname.toLowerCase();
      if (BLOCKED_HOSTS.has(host)) {
        throw new Error('Host "' + host + '" is blocked. See ' + DOCS_URL + ' for official GitHub Copilot REST API documentation.');
      }
    } catch (err) {
      if (err && /is blocked/.test(err.message)) throw err;
      throw new Error('Invalid custom base URL.');
    }
    return u;
  }

  function sanitizeSettings(raw) {
    const def = defaultSettings();
    if (!raw || typeof raw !== 'object') return def;
    const modeRaw = raw.endpointMode !== undefined ? String(raw.endpointMode || '').trim().toLowerCase() : def.endpointMode;
    const endpointMode = VALID_MODES.has(modeRaw) ? modeRaw : def.endpointMode;
    const customBaseUrl = raw.customBaseUrl !== undefined ? validateCustomBaseUrl(raw.customBaseUrl) : def.customBaseUrl;
    const organization = raw.organization !== undefined ? String(raw.organization || '').trim().slice(0, 100) : def.organization;
    const apiVersion = raw.apiVersion !== undefined ? (String(raw.apiVersion || '').trim().slice(0, 32) || def.apiVersion) : def.apiVersion;
    const editorVersion = raw.editorVersion !== undefined ? (String(raw.editorVersion || '').trim().slice(0, 64) || def.editorVersion) : def.editorVersion;
    return {
      endpointMode: endpointMode,
      customBaseUrl: customBaseUrl,
      organization: organization,
      apiVersion: apiVersion,
      editorVersion: editorVersion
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

  function resolveEndpoints(settings) {
    const s = sanitizeSettings(settings || getSettings());
    const base = validateCustomBaseUrl(s.customBaseUrl);
    if (!base) {
      throw new Error(
        'Default GitHub Copilot inference endpoints have been removed. Configure a custom HTTPS base URL in settings. ' +
        'For GitHub Copilot REST API documentation (management endpoints on api.github.com), see ' + DOCS_URL
      );
    }
    return {
      modelsUrl: base + '/models',
      chatUrl: base + '/chat/completions',
      settings: s
    };
  }

  function cleanKey(key) {
    const k = String(key || '').trim();
    if (!k) throw new Error('GitHub token / Copilot key is required.');
    return k;
  }

  function makeHeaders(key, hasBody, settings) {
    const s = sanitizeSettings(settings || getSettings());
    const h = {
      'Authorization': 'Bearer ' + cleanKey(key),
      'Accept': 'application/json',
      'X-GitHub-Api-Version': s.apiVersion,
      'Editor-Version': s.editorVersion
    };
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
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
                id: String(tc.id || ('gh_tc_' + j)),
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
      const ep = resolveEndpoints(o.copilotSettings);
      const res = await Base.fetchWithBackoff(
        fetchFn,
        ep.modelsUrl,
        { method: 'GET', headers: makeHeaders(key, false, ep.settings), signal: o.signal },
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
    const ep = resolveEndpoints(o.copilotSettings);
    const res = await Base.fetchWithBackoff(
      fetchFn,
      ep.modelsUrl,
      { method: 'GET', headers: makeHeaders(key, false, ep.settings), signal: o.signal },
      { maxRetries: o.maxRetries, baseDelayMs: o.baseDelayMs }
    );
    if (!res.ok) {
      throw new Error('GitHub Copilot listModels failed (' + res.status + '): ' + await Base.readErrorBody(res));
    }
    const data = await res.json();
    const list = Array.isArray(data) ? data : (Array.isArray(data && data.data) ? data.data : []);
    return list
      .filter(function (m) { return m && typeof (m.id || m.name) === 'string'; })
      .map(function (m) {
        const id = String(m.id || m.name);
        return {
          id: id,
          label: String(m.name || m.displayName || id),
          description: String(m.summary || m.description || '')
        };
      })
      .sort(function (a, b) { return a.id.localeCompare(b.id); });
  }

  async function* chatStream(params) {
    const p = params && typeof params === 'object' ? params : {};
    const fetchFn = Base.resolveFetch(p.fetchFn);
    const model = String(p.model || '').trim();
    if (!model) {
      yield Base.errorEvent('invalid_model', 'Model name is required.');
      return;
    }

    let ep;
    try {
      ep = resolveEndpoints(p.copilotSettings);
    } catch (err) {
      yield Base.errorEvent('invalid_endpoint', err && err.message ? err.message : 'Invalid endpoint configuration.');
      return;
    }

    const body = {
      model: model,
      messages: toChatMessages(p.messages),
      stream: true,
      stream_options: { include_usage: true }
    };
    const tools = toChatTools(p.tools);
    if (tools) body.tools = tools;

    let res;
    try {
      res = await Base.fetchWithBackoff(
        fetchFn,
        ep.chatUrl,
        {
          method: 'POST',
          headers: makeHeaders(p.key, true, ep.settings),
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

    const pendingCalls = new Map();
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
          yield Base.errorEvent(e.code || 'stream_error', Base.redactSecrets(e.message || 'GitHub Copilot stream error'), e.code);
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
                entry = { id: tc.id || ('gh_tc_' + idx), name: '', argsBuf: '' };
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
    id: 'github-copilot',
    label: 'GitHub Copilot',
    origin: ORIGIN,
    docsUrl: DOCS_URL,
    SETTINGS_KEY,
    capabilities: Object.freeze({ streaming: true, tools: true }),
    configure,
    resetConfig,
    defaultSettings,
    sanitizeSettings,
    validateCustomBaseUrl,
    resolveEndpoints,
    getSettings,
    setSettings,
    resetSettings,
    validateKey,
    listModels,
    chatStream
  };
});
