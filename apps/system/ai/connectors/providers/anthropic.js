/* ==========================================================================
   apps/system/ai/connectors/providers/anthropic.js
   Claude Code connector backed by the Anthropic Messages API (REST + SSE).
   Endpoint: https://api.anthropic.com/v1/messages
   Zero external dependencies. UMD: window.CarnSiAiProviderAnthropic / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const base = (root && root.CarnSiAiProviderBase) || (typeof require === 'function' ? require('../provider-base.js') : null);
  if (!base) {
    throw new Error('provider-base.js must load before providers/anthropic.js');
  }
  const api = factory(base);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiProviderAnthropic = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base) {
  'use strict';

  const ORIGIN = 'https://api.anthropic.com';
  const BASE_URL = ORIGIN + '/v1';
  const ANTHROPIC_VERSION = '2023-06-01';

  function cleanKey(key) {
    const k = String(key || '').trim();
    if (!k) throw new Error('Anthropic API key is required.');
    return k;
  }

  function makeHeaders(key, hasBody) {
    const h = {
      'x-api-key': cleanKey(key),
      'anthropic-version': ANTHROPIC_VERSION,
      'anthropic-dangerous-direct-browser-access': 'true'
    };
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  function toAnthropicMessages(messages) {
    const systemTexts = [];
    const out = [];
    const list = Array.isArray(messages) ? messages : [];

    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || typeof m !== 'object') continue;
      if (m.role === 'system') {
        if (m.content) systemTexts.push(String(m.content));
        continue;
      }
      if (m.role === 'user') {
        out.push({ role: 'user', content: String(m.content || '') });
        continue;
      }
      if (m.role === 'assistant') {
        const blocks = [];
        if (m.content) blocks.push({ type: 'text', text: String(m.content) });
        if (Array.isArray(m.toolCalls)) {
          for (let j = 0; j < m.toolCalls.length; j++) {
            const tc = m.toolCalls[j];
            if (!tc || !tc.name) continue;
            blocks.push({
              type: 'tool_use',
              id: String(tc.id || ('anth_tc_' + j)),
              name: tc.name,
              input: (tc.arguments && typeof tc.arguments === 'object') ? tc.arguments : {}
            });
          }
        }
        if (blocks.length > 0) out.push({ role: 'assistant', content: blocks });
        continue;
      }
      if (m.role === 'tool') {
        const textContent = typeof m.content === 'string' ? m.content : JSON.stringify(m.content == null ? '' : m.content);
        const toolResultBlock = {
          type: 'tool_result',
          tool_use_id: String(m.toolCallId || m.id || 'tool_0'),
          content: textContent
        };
        if (m.isError) toolResultBlock.is_error = true;
        out.push({ role: 'user', content: [toolResultBlock] });
      }
    }

    return {
      system: systemTexts.length > 0 ? systemTexts.join('\n\n') : undefined,
      messages: out
    };
  }

  function toAnthropicTools(tools) {
    if (!Array.isArray(tools) || tools.length === 0) return undefined;
    return tools.map(function (t) {
      return {
        name: String(t.name || t.id || '').replace(/\./g, '_'),
        description: String(t.description || ''),
        input_schema: t.parameters || t.inputSchema || { type: 'object', properties: {} }
      };
    });
  }

  async function validateKey(key, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const fetchFn = Base.resolveFetch(o.fetchFn);
    try {
      const res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/models?limit=1',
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
      throw new Error('Anthropic listModels failed (' + res.status + '): ' + await Base.readErrorBody(res));
    }
    const data = await res.json();
    const list = Array.isArray(data && data.data) ? data.data : [];
    return list
      .filter(function (m) { return m && typeof m.id === 'string'; })
      .map(function (m) {
        return {
          id: m.id,
          label: String(m.display_name || m.id),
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

    const mapped = toAnthropicMessages(p.messages);
    const body = {
      model: model,
      max_tokens: Number(p.maxTokens) || 4096,
      stream: true,
      messages: mapped.messages
    };
    if (mapped.system) body.system = mapped.system;
    const tools = toAnthropicTools(p.tools);
    if (tools) body.tools = tools;

    let res;
    try {
      res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/messages',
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

    const activeTools = new Map(); // blockIndex -> { id, name, jsonBuf }
    let inputTokens = 0;
    let outputTokens = 0;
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
        if (evType === 'error' || payload.error) {
          const e = payload.error || payload;
          yield Base.errorEvent(e.type || 'stream_error', Base.redactSecrets(e.message || 'Anthropic stream error'));
          return;
        }
        if (evType === 'message_start' && payload.message && payload.message.usage) {
          inputTokens = Number(payload.message.usage.input_tokens) || inputTokens;
          outputTokens = Number(payload.message.usage.output_tokens) || outputTokens;
          yield Base.usageEvent({ inputTokens: inputTokens, outputTokens: outputTokens });
        } else if (evType === 'content_block_start') {
          const cb = payload.content_block;
          if (cb && cb.type === 'tool_use') {
            activeTools.set(payload.index, {
              id: cb.id || ('anth_tc_' + payload.index),
              name: cb.name || '',
              jsonBuf: ''
            });
          } else if (cb && cb.type === 'text' && cb.text) {
            yield Base.textEvent(cb.text);
          }
        } else if (evType === 'content_block_delta' && payload.delta) {
          if (payload.delta.type === 'text_delta' && typeof payload.delta.text === 'string') {
            yield Base.textEvent(payload.delta.text);
          } else if (payload.delta.type === 'input_json_delta' && typeof payload.delta.partial_json === 'string') {
            const entry = activeTools.get(payload.index);
            if (entry) entry.jsonBuf += payload.delta.partial_json;
          }
        } else if (evType === 'content_block_stop') {
          const entry = activeTools.get(payload.index);
          if (entry) {
            activeTools.delete(payload.index);
            yield Base.toolCallEvent({
              id: entry.id,
              name: entry.name,
              arguments: entry.jsonBuf || '{}'
            });
          }
        } else if (evType === 'message_delta') {
          if (payload.delta && payload.delta.stop_reason) {
            finishReason = String(payload.delta.stop_reason);
          }
          if (payload.usage) {
            if (payload.usage.output_tokens !== undefined) {
              outputTokens = Number(payload.usage.output_tokens) || outputTokens;
            }
            yield Base.usageEvent({ inputTokens: inputTokens, outputTokens: outputTokens });
          }
        } else if (evType === 'message_stop') {
          break;
        }
      }
      if (p.signal && p.signal.aborted) {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      // Emit any unclosed tool call buffers gracefully
      activeTools.forEach(function (entry) {
        // handled below
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      yield Base.errorEvent('stream_error', Base.redactSecrets(err && err.message ? err.message : 'Stream interrupted.'));
      return;
    }

    for (const entry of activeTools.values()) {
      yield Base.toolCallEvent({
        id: entry.id,
        name: entry.name,
        arguments: entry.jsonBuf || '{}'
      });
    }
    yield Base.doneEvent(finishReason);
  }

  return {
    id: 'anthropic',
    label: 'Claude Code (Anthropic)',
    origin: ORIGIN,
    capabilities: Object.freeze({ streaming: true, tools: true }),
    validateKey,
    listModels,
    chatStream
  };
});
