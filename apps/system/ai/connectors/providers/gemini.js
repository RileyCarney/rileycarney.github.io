/* ==========================================================================
   apps/system/ai/connectors/providers/gemini.js
   Antigravity connector backed by the Gemini API (REST + SSE, key auth).
   Endpoint: https://generativelanguage.googleapis.com/v1beta
   Zero external dependencies. UMD: window.CarnSiAiProviderGemini / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const base = (root && root.CarnSiAiProviderBase) || (typeof require === 'function' ? require('../provider-base.js') : null);
  if (!base) {
    throw new Error('provider-base.js must load before providers/gemini.js');
  }
  const api = factory(base);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiProviderGemini = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base) {
  'use strict';

  const ORIGIN = 'https://generativelanguage.googleapis.com';
  const BASE_URL = ORIGIN + '/v1beta';

  function cleanKey(key) {
    const k = String(key || '').trim();
    if (!k) throw new Error('Gemini API key is required.');
    return k;
  }

  function makeHeaders(key, hasBody) {
    const h = { 'x-goog-api-key': cleanKey(key) };
    if (hasBody) h['Content-Type'] = 'application/json';
    return h;
  }

  function toGeminiContents(messages) {
    const contents = [];
    const systemParts = [];
    const list = Array.isArray(messages) ? messages : [];

    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || typeof m !== 'object') continue;
      if (m.role === 'system') {
        if (m.content) systemParts.push({ text: String(m.content) });
        continue;
      }
      if (m.role === 'user') {
        contents.push({
          role: 'user',
          parts: [{ text: String(m.content || '') }]
        });
        continue;
      }
      if (m.role === 'assistant') {
        const parts = [];
        if (m.content) parts.push({ text: String(m.content) });
        if (Array.isArray(m.toolCalls)) {
          for (let j = 0; j < m.toolCalls.length; j++) {
            const tc = m.toolCalls[j];
            if (!tc || !tc.name) continue;
            parts.push({
              functionCall: {
                name: tc.name,
                args: (tc.arguments && typeof tc.arguments === 'object') ? tc.arguments : {}
              }
            });
          }
        }
        if (parts.length > 0) contents.push({ role: 'model', parts: parts });
        continue;
      }
      if (m.role === 'tool') {
        const resultObj = typeof m.content === 'string'
          ? { output: m.content }
          : (m.content && typeof m.content === 'object' ? m.content : { output: String(m.content == null ? '' : m.content) });
        contents.push({
          role: 'user',
          parts: [{
            functionResponse: {
              name: String(m.toolName || m.name || 'tool'),
              response: resultObj
            }
          }]
        });
      }
    }

    return {
      contents: contents,
      systemInstruction: systemParts.length > 0 ? { parts: systemParts } : undefined
    };
  }

  function toGeminiTools(tools) {
    if (!Array.isArray(tools) || tools.length === 0) return undefined;
    const decls = tools.map(function (t) {
      return {
        name: String(t.name || t.id || '').replace(/\./g, '_'),
        description: String(t.description || ''),
        parameters: t.parameters || t.inputSchema || { type: 'object', properties: {} }
      };
    });
    return [{ functionDeclarations: decls }];
  }

  async function validateKey(key, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const fetchFn = Base.resolveFetch(o.fetchFn);
    try {
      const res = await Base.fetchWithBackoff(
        fetchFn,
        BASE_URL + '/models?pageSize=1',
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
      throw new Error('Gemini listModels failed (' + res.status + '): ' + await Base.readErrorBody(res));
    }
    const data = await res.json();
    const models = Array.isArray(data && data.models) ? data.models : [];
    const out = [];
    for (let i = 0; i < models.length; i++) {
      const m = models[i];
      if (!m || typeof m.name !== 'string') continue;
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (methods.length > 0 && methods.indexOf('generateContent') === -1) continue;
      const id = m.name.replace(/^models\//, '');
      out.push({
        id: id,
        label: String(m.displayName || id),
        description: String(m.description || '')
      });
    }
    return out;
  }

  async function* chatStream(params) {
    const p = params && typeof params === 'object' ? params : {};
    const fetchFn = Base.resolveFetch(p.fetchFn);
    const model = String(p.model || '').replace(/^models\//, '').trim();
    if (!model) {
      yield Base.errorEvent('invalid_model', 'Model name is required.');
      return;
    }

    const mapped = toGeminiContents(p.messages);
    const body = { contents: mapped.contents };
    if (mapped.systemInstruction) body.systemInstruction = mapped.systemInstruction;
    const tools = toGeminiTools(p.tools);
    if (tools) body.tools = tools;
    if (p.generationConfig && typeof p.generationConfig === 'object') {
      body.generationConfig = p.generationConfig;
    }

    const url = BASE_URL + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
    let res;
    try {
      res = await Base.fetchWithBackoff(
        fetchFn,
        url,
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

    let toolSeq = 0;
    let finishReason = 'stop';
    let sawDone = false;

    try {
      for await (const frame of Base.parseSseStream(res.body, p.signal)) {
        let payload;
        try {
          payload = JSON.parse(frame.data);
        } catch (_e) {
          continue;
        }
        if (payload.error) {
          yield Base.errorEvent(payload.error.code || 'stream_error', Base.redactSecrets(payload.error.message || 'Stream error'), payload.error.code);
          return;
        }
        const candidates = Array.isArray(payload.candidates) ? payload.candidates : [];
        if (candidates.length > 0) {
          const cand = candidates[0];
          const parts = (cand && cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
          for (let i = 0; i < parts.length; i++) {
            const part = parts[i];
            if (!part) continue;
            if (typeof part.text === 'string' && part.text.length > 0) {
              yield Base.textEvent(part.text);
            }
            if (part.functionCall && part.functionCall.name) {
              toolSeq++;
              yield Base.toolCallEvent({
                id: part.functionCall.id || ('gemini_tc_' + toolSeq),
                name: part.functionCall.name,
                arguments: part.functionCall.args || {}
              });
            }
          }
          if (cand && cand.finishReason) {
            finishReason = String(cand.finishReason).toLowerCase();
          }
        }
        if (payload.usageMetadata) {
          const um = payload.usageMetadata;
          yield Base.usageEvent({
            inputTokens: um.promptTokenCount || 0,
            outputTokens: um.candidatesTokenCount || 0,
            totalTokens: um.totalTokenCount
          });
        }
      }
      if (p.signal && p.signal.aborted) {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      sawDone = true;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        yield Base.errorEvent('aborted', 'Request aborted.');
        return;
      }
      yield Base.errorEvent('stream_error', Base.redactSecrets(err && err.message ? err.message : 'Stream interrupted.'));
      return;
    }

    if (sawDone) yield Base.doneEvent(finishReason);
  }

  return {
    id: 'gemini',
    label: 'Antigravity (Gemini)',
    origin: ORIGIN,
    capabilities: Object.freeze({ streaming: true, tools: true }),
    validateKey,
    listModels,
    chatStream
  };
});
