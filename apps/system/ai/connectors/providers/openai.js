/* ==========================================================================
   apps/system/ai/connectors/providers/openai.js
   Codex connector backed by the OpenAI Responses API (REST + SSE).
   Endpoint: https://api.openai.com/v1/responses
   Zero external dependencies. UMD: window.CarnSiAiProviderOpenAI / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const base = (root && root.CarnSiAiProviderBase) || (typeof require === 'function' ? require('../provider-base.js') : null);
  if (!base) {
    throw new Error('provider-base.js must load before providers/openai.js');
  }
  const api = factory(base);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiProviderOpenAI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base) {
  'use strict';

  const ORIGIN = 'https://api.openai.com';
  const BASE_URL = ORIGIN + '/v1';

  function cleanKey(key) {
    const k = String(key || '').trim();
    if (!k) throw new Error('OpenAI API key is required.');
    return k;
  }

  function makeHeaders(key, hasBody) {
    const h = { 'Authorization': 'Bearer ' + cleanKey(key) };
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  function toOpenAIInput(messages) {
    const instructions = [];
    const input = [];
    const list = Array.isArray(messages) ? messages : [];

    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || typeof m !== 'object') continue;
      if (m.role === 'system') {
        if (m.content) instructions.push(String(m.content));
        continue;
      }
      if (m.role === 'user') {
        input.push({ role: 'user', content: String(m.content || '') });
        continue;
      }
      if (m.role === 'assistant') {
        if (m.content) {
          input.push({ role: 'assistant', content: String(m.content) });
        }
        if (Array.isArray(m.toolCalls)) {
          for (let j = 0; j < m.toolCalls.length; j++) {
            const tc = m.toolCalls[j];
            if (!tc || !tc.name) continue;
            input.push({
              type: 'function_call',
              call_id: String(tc.id || ('oai_tc_' + j)),
              name: tc.name,
              arguments: JSON.stringify((tc.arguments && typeof tc.arguments === 'object') ? tc.arguments : {})
            });
          }
        }
        continue;
      }
      if (m.role === 'tool') {
        input.push({
          type: 'function_call_output',
          call_id: String(m.toolCallId || m.id || 'tool_0'),
          output: typeof m.content === 'string' ? m.content : JSON.stringify(m.content == null ? '' : m.content)
        });
      }
    }

    return {
      instructions: instructions.length > 0 ? instructions.join('\n\n') : undefined,
      input: input
    };
  }

  function toOpenAITools(tools) {
    if (!Array.isArray(tools) || tools.length === 0) return undefined;
    return tools.map(function (t) {
      return {
        type: 'function',
        name: String(t.name || t.id || '').replace(/\./g, '_'),
        description: String(t.description || ''),
        parameters: t.parameters || t.inputSchema || { type: 'object', properties: {} }
      };
    });
  }

  async function validateKey(key, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const fetchFn = Base.resolveFetch(o.fetchFn);
    try {
      const res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/models',
        { method: 'GET', headers: makeHeaders(key, false), signal: o.signal },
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
      { method: 'GET', headers: makeHeaders(key, false), signal: o.signal },
      { maxRetries: o.maxRetries, baseDelayMs: o.baseDelayMs }
    );
    if (!res.ok) {
      throw new Error('OpenAI listModels failed (' + res.status + '): ' + await Base.readErrorBody(res));
    }
    const data = await res.json();
    const list = Array.isArray(data && data.data) ? data.data : [];
    return list
      .filter(function (m) { return m && typeof m.id === 'string'; })
      .sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); })
      .map(function (m) {
        return {
          id: m.id,
          label: m.id,
          description: ''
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

    const mapped = toOpenAIInput(p.messages);
    const body = {
      model: model,
      stream: true,
      input: mapped.input
    };
    if (mapped.instructions) body.instructions = mapped.instructions;
    const tools = toOpenAITools(p.tools);
    if (tools) body.tools = tools;

    let res;
    try {
      res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/responses',
        {
          method: 'POST',
          headers: makeHeaders(p.key, true),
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

    const pendingCalls = new Map(); // item_id -> { id, name, argsBuf }
    const emittedIds = new Set();
    let finishReason = 'stop';

    try {
      for await (const frame of Base.parseSseStream(res.body, p.signal)) {
        let payload;
        try {
          payload = JSON.parse(frame.data);
        } catch (_e) {
          continue;
        }
        const evType = payload.type || frame.event;
        if (evType === 'error' || evType === 'response.failed') {
          const e = payload.error || (payload.response && payload.response.error) || payload;
          yield Base.errorEvent(e.code || 'stream_error', Base.redactSecrets(e.message || 'OpenAI stream error'));
          return;
        }
        if (evType === 'response.output_text.delta' && typeof payload.delta === 'string') {
          yield Base.textEvent(payload.delta);
        } else if (evType === 'response.output_item.added' && payload.item && payload.item.type === 'function_call') {
          const item = payload.item;
          const key = item.id || item.call_id || ('oai_tc_' + pendingCalls.size);
          pendingCalls.set(key, {
            id: item.call_id || item.id || key,
            name: item.name || '',
            argsBuf: typeof item.arguments === 'string' ? item.arguments : ''
          });
        } else if (evType === 'response.function_call_arguments.delta') {
          const key = payload.item_id || payload.call_id;
          let entry = pendingCalls.get(key);
          if (!entry) {
            entry = { id: key || ('oai_tc_' + pendingCalls.size), name: payload.name || '', argsBuf: '' };
            pendingCalls.set(key, entry);
          }
          if (typeof payload.delta === 'string') entry.argsBuf += payload.delta;
        } else if (evType === 'response.function_call_arguments.done') {
          const key = payload.item_id || payload.call_id;
          const entry = pendingCalls.get(key);
          const id = (entry && entry.id) || payload.call_id || key;
          const name = (entry && entry.name) || payload.name || '';
          const args = payload.arguments !== undefined ? payload.arguments : (entry ? entry.argsBuf : '{}');
          if (entry) pendingCalls.delete(key);
          if (name && !emittedIds.has(id)) {
            emittedIds.add(id);
            yield Base.toolCallEvent({ id: id, name: name, arguments: args });
          }
        } else if (evType === 'response.output_item.done' && payload.item && payload.item.type === 'function_call') {
          const item = payload.item;
          const id = item.call_id || item.id;
          if (item.name && !emittedIds.has(id)) {
            emittedIds.add(id);
            pendingCalls.delete(item.id);
            yield Base.toolCallEvent({
              id: id,
              name: item.name,
              arguments: item.arguments || '{}'
            });
          }
        } else if (evType === 'response.completed') {
          const resp = payload.response || {};
          if (resp.usage) {
            yield Base.usageEvent({
              inputTokens: resp.usage.input_tokens || 0,
              outputTokens: resp.usage.output_tokens || 0,
              totalTokens: resp.usage.total_tokens
            });
          }
          if (resp.status) finishReason = String(resp.status);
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
      if (entry.name && !emittedIds.has(entry.id)) {
        emittedIds.add(entry.id);
        yield Base.toolCallEvent({
          id: entry.id,
          name: entry.name,
          arguments: entry.argsBuf || '{}'
        });
      }
    }
    yield Base.doneEvent(finishReason);
  }

  return {
    id: 'openai',
    label: 'Codex (OpenAI)',
    origin: ORIGIN,
    capabilities: Object.freeze({ streaming: true, tools: true }),
    validateKey,
    listModels,
    chatStream
  };
});
