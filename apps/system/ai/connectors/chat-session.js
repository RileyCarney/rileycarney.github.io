/* ==========================================================================
   apps/system/ai/connectors/chat-session.js
   Conversation store & agentic streaming chat loop for third-party AI connectors.
   - Encrypted conversation history via RCSecureStore (no auto-retention).
   - Multi-turn streaming with tool-call execution, maxToolDepth, token tracking,
     abort/kill switch, and live IAM policy revocation handling.
   - Dual-logs every turn to conversation-log.js (profile + central + hub events).
   Zero external dependencies. UMD: window.CarnSiAiChatSession / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiChatSession = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const CONVERSATIONS_KEY = 'carnsi_ai_conversations_v1';
  const DEFAULT_MAX_TOOL_DEPTH = 8;

  let _overrides = {};
  const _activeRuns = new Map(); // conversationId -> AbortController
  let _policyUnsub = null;

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
    bindPolicyRevocation();
  }

  function resetConfig() {
    abortAll();
    _overrides = {};
    if (_policyUnsub) {
      try { _policyUnsub(); } catch (_e) { /* ignore */ }
      _policyUnsub = null;
    }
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
  function getRegistry() { return getMod('registry', 'CarnSiAiConnectorRegistry'); }
  function getKeyVault() { return getMod('keyVault', 'CarnSiAiKeyVault'); }
  function getPolicy() { return getMod('policy', 'CarnSiAiPolicy'); }
  function getToolHost() { return getMod('toolHost', 'CarnSiAiToolHost'); }
  function getConvLog() { return getMod('conversationLog', 'CarnSiAiConversationLog'); }

  function bindPolicyRevocation() {
    const policy = getPolicy();
    if (_policyUnsub) {
      try { _policyUnsub(); } catch (_e) { /* ignore */ }
      _policyUnsub = null;
    }
    if (policy && typeof policy.onPolicyChange === 'function') {
      _policyUnsub = policy.onPolicyChange(function () {
        abortAll();
      });
    }
  }

  function abort(conversationId) {
    const ctrl = _activeRuns.get(String(conversationId || ''));
    if (ctrl) {
      try { ctrl.abort(); } catch (_e) { /* ignore */ }
      _activeRuns.delete(String(conversationId || ''));
      return true;
    }
    return false;
  }

  function abortAll() {
    _activeRuns.forEach(function (ctrl) {
      try { ctrl.abort(); } catch (_e) { /* ignore */ }
    });
    _activeRuns.clear();
    const th = getToolHost();
    if (th && typeof th.abortAll === 'function') {
      th.abortAll('chat session aborted');
    }
  }

  function getStoreLs(store) {
    if (store && store.localStorage && typeof store.localStorage.getItem === 'function') {
      return store.localStorage;
    }
    return store;
  }

  function readAll() {
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) return {};
    try {
      const ls = getStoreLs(store);
      const raw = ls.getItem(CONVERSATIONS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function writeAll(map) {
    const store = getSecureStore();
    if (!store || typeof store.isUnlocked !== 'function' || !store.isUnlocked()) {
      throw new Error('Session is locked. Cannot save conversations.');
    }
    const ls = getStoreLs(store);
    ls.setItem(CONVERSATIONS_KEY, JSON.stringify(map));
  }

  function makeId() {
    return 'conv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
  }

  function createConversation(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const now = new Date().toISOString();
    const conv = {
      id: o.id || makeId(),
      title: String(o.title || 'New Conversation').slice(0, 120),
      provider: String(o.provider || 'gemini').toLowerCase(),
      model: String(o.model || ''),
      systemPrompt: String(o.systemPrompt || ''),
      createdAt: now,
      updatedAt: now,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, byModel: {} },
      messages: []
    };
    const all = readAll();
    all[conv.id] = conv;
    writeAll(all);
    return conv;
  }

  function listConversations() {
    const all = readAll();
    return Object.keys(all)
      .map(function (id) { return all[id]; })
      .filter(Boolean)
      .sort(function (a, b) {
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
  }

  function getConversation(id) {
    const all = readAll();
    return all[id] || null;
  }

  function exportConversation(id) {
    const conv = getConversation(id);
    if (!conv) return null;
    return {
      filename: conv.id + '.json',
      mimeType: 'application/json; charset=utf-8',
      content: JSON.stringify(conv, null, 2) + '\n'
    };
  }

  async function deleteConversation(id, ctx) {
    abort(id);
    const all = readAll();
    const existing = all[id];
    if (existing) {
      delete all[id];
      writeAll(all);
    }
    const log = getConvLog();
    const policy = getPolicy();
    const st = policy && typeof policy.getSessionState === 'function' ? policy.getSessionState() : {};
    if (log && typeof log.deleteProfileTranscript === 'function') {
      await log.deleteProfileTranscript(id, {
        orgId: (ctx && ctx.orgId) || st.orgId,
        user: (ctx && ctx.user) || st.username || 'unknown',
        provider: existing && existing.provider
      });
    }
    return { deleted: Boolean(existing), id: id };
  }

  async function deleteAllConversations(ctx) {
    abortAll();
    const all = readAll();
    const ids = Object.keys(all);
    writeAll({});
    const log = getConvLog();
    const policy = getPolicy();
    const st = policy && typeof policy.getSessionState === 'function' ? policy.getSessionState() : {};
    if (log && typeof log.deleteAllProfileTranscripts === 'function') {
      await log.deleteAllProfileTranscripts({
        orgId: (ctx && ctx.orgId) || st.orgId,
        user: (ctx && ctx.user) || st.username || 'unknown'
      });
    }
    return { deletedCount: ids.length, ids: ids };
  }

  function saveConversation(conv) {
    conv.updatedAt = new Date().toISOString();
    const all = readAll();
    all[conv.id] = conv;
    writeAll(all);
  }

  async function sendMessage(conversationId, userText, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const text = String(userText || '').trim();
    if (!text) throw new Error('Message text is required.');

    let conv = getConversation(conversationId);
    if (!conv) {
      conv = createConversation({
        id: conversationId,
        provider: o.provider,
        model: o.model,
        title: text.slice(0, 48)
      });
    }
    const providerId = String(o.provider || conv.provider || 'gemini').toLowerCase();
    const model = String(o.model || conv.model || '').trim();
    conv.provider = providerId;
    if (model) conv.model = model;
    if (conv.messages.length === 0 && conv.title === 'New Conversation') {
      conv.title = text.slice(0, 48);
    }

    const policy = getPolicy();
    if (!policy || typeof policy.canUseProvider !== 'function') {
      throw new Error('AI policy engine is unavailable.');
    }
    const provCheck = policy.canUseProvider(providerId);
    if (!provCheck || !provCheck.allowed) {
      throw new Error((provCheck && provCheck.reason) || 'Provider denied by AI policy.');
    }
    const effPolicy = provCheck.effective || (policy.getEffectivePolicy && policy.getEffectivePolicy());

    const kv = getKeyVault();
    const key = o.key || (kv && kv.getKey(providerId));
    if (!key) {
      throw new Error('No API key configured for provider "' + providerId + '".');
    }

    const registry = getRegistry();
    const adapter = registry && registry.get(providerId);
    if (!adapter) {
      throw new Error('Provider adapter "' + providerId + '" is not registered.');
    }

    const ctrl = new AbortController();
    _activeRuns.set(conv.id, ctrl);
    if (o.signal) {
      if (o.signal.aborted) ctrl.abort();
      else if (typeof o.signal.addEventListener === 'function') {
        o.signal.addEventListener('abort', function () { ctrl.abort(); }, { once: true });
      }
    }

    const st = policy.getSessionState ? policy.getSessionState() : {};
    const convLog = getConvLog();
    const toolHost = getToolHost();
    const maxToolDepth = Number(o.maxToolDepth) > 0 ? Number(o.maxToolDepth) : DEFAULT_MAX_TOOL_DEPTH;
    const onEvent = typeof o.onEvent === 'function' ? o.onEvent : function () {};

    const userMsg = { role: 'user', content: text, ts: new Date().toISOString() };
    conv.messages.push(userMsg);
    saveConversation(conv);

    if (convLog && typeof convLog.recordTurn === 'function') {
      await convLog.recordTurn({
        conversation: conv,
        orgId: st.orgId,
        user: st.username,
        groups: effPolicy && effPolicy.groups ? effPolicy.groups.map(function (g) { return g.id; }) : [],
        provider: providerId,
        model: conv.model,
        eventType: 'message',
        role: 'user',
        content: text,
        policySource: effPolicy && effPolicy.source
      });
    }

    let finalText = '';
    let lastError = null;
    let depth = 0;

    try {
      while (depth < maxToolDepth) {
        if (ctrl.signal.aborted) {
          lastError = { code: 'aborted', message: 'Aborted.' };
          onEvent({ type: 'error', code: 'aborted', message: 'Aborted.' });
          break;
        }

        const tools = (o.enableTools !== false && toolHost && typeof toolHost.listToolDefinitions === 'function')
          ? toolHost.listToolDefinitions(effPolicy)
          : [];

        const reqMessages = [];
        if (conv.systemPrompt) reqMessages.push({ role: 'system', content: conv.systemPrompt });
        for (let i = 0; i < conv.messages.length; i++) reqMessages.push(conv.messages[i]);

        let turnText = '';
        const turnToolCalls = [];
        let turnError = null;
        let turnUsage = null;

        for await (const ev of adapter.chatStream({
          key: key,
          model: conv.model,
          messages: reqMessages,
          tools: tools,
          signal: ctrl.signal,
          fetchFn: o.fetchFn,
          openRouterSettings: o.openRouterSettings || (providerId === 'openrouter' && typeof adapter.getSettings === 'function' ? adapter.getSettings() : undefined),
          copilotSettings: o.copilotSettings || (providerId === 'github-copilot' && typeof adapter.getSettings === 'function' ? adapter.getSettings() : undefined),
          maxRetries: o.maxRetries,
          baseDelayMs: o.baseDelayMs
        })) {
          if (ev.type === 'text') {
            turnText += ev.text;
            finalText += ev.text;
            onEvent(ev);
          } else if (ev.type === 'tool_call') {
            turnToolCalls.push(ev);
            onEvent(ev);
          } else if (ev.type === 'usage') {
            turnUsage = ev;
            onEvent(ev);
          } else if (ev.type === 'error') {
            turnError = ev;
            lastError = ev;
            onEvent(ev);
          } else if (ev.type === 'done') {
            onEvent(ev);
          }
        }

        if (turnUsage) {
          if (!conv.usage || typeof conv.usage !== 'object') {
            conv.usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, byModel: {} };
          }
          if (!conv.usage.byModel || typeof conv.usage.byModel !== 'object') {
            conv.usage.byModel = {};
          }
          const inTok = Number(turnUsage.inputTokens) || 0;
          const outTok = Number(turnUsage.outputTokens) || 0;
          conv.usage.inputTokens = (Number(conv.usage.inputTokens) || 0) + inTok;
          conv.usage.outputTokens = (Number(conv.usage.outputTokens) || 0) + outTok;
          conv.usage.totalTokens = conv.usage.inputTokens + conv.usage.outputTokens;
          const modelId = conv.model || 'unknown';
          const usageKey = providerId + '::' + modelId;
          if (!conv.usage.byModel[usageKey]) {
            conv.usage.byModel[usageKey] = {
              provider: providerId,
              model: modelId,
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0
            };
          }
          conv.usage.byModel[usageKey].inputTokens += inTok;
          conv.usage.byModel[usageKey].outputTokens += outTok;
          conv.usage.byModel[usageKey].totalTokens =
            conv.usage.byModel[usageKey].inputTokens + conv.usage.byModel[usageKey].outputTokens;
          saveConversation(conv);
        }

        if (turnText || turnToolCalls.length > 0) {
          const assistantMsg = {
            role: 'assistant',
            content: turnText,
            ts: new Date().toISOString()
          };
          if (turnToolCalls.length > 0) {
            assistantMsg.toolCalls = turnToolCalls.map(function (tc) {
              return { id: tc.id, name: tc.name, arguments: tc.arguments };
            });
          }
          conv.messages.push(assistantMsg);
          saveConversation(conv);

          if (convLog && typeof convLog.recordTurn === 'function') {
            await convLog.recordTurn({
              conversation: conv,
              orgId: st.orgId,
              user: st.username,
              groups: effPolicy && effPolicy.groups ? effPolicy.groups.map(function (g) { return g.id; }) : [],
              provider: providerId,
              model: conv.model,
              eventType: 'message',
              role: 'assistant',
              content: turnText,
              toolCall: assistantMsg.toolCalls || null,
              policySource: effPolicy && effPolicy.source
            });
          }
        }

        if (turnError || turnToolCalls.length === 0 || !toolHost) {
          break;
        }

        depth++;
        for (let i = 0; i < turnToolCalls.length; i++) {
          if (ctrl.signal.aborted) break;
          const tc = turnToolCalls[i];
          const res = await toolHost.executeToolCall({
            toolId: tc.name,
            name: tc.name,
            args: tc.arguments,
            sessionId: conv.id,
            conversationId: conv.id,
            provider: providerId,
            model: conv.model,
            signal: ctrl.signal,
            requestApproval: o.requestApproval,
            redactFn: o.redactFn,
            orgId: st.orgId
          });
          onEvent({ type: 'tool_result', toolCallId: tc.id, name: tc.name, result: res });

          const toolContent = res.ok ? res.output : JSON.stringify({ error: res.error });
          const toolMsg = {
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: toolContent,
            isError: !res.ok,
            ts: new Date().toISOString()
          };
          conv.messages.push(toolMsg);
          saveConversation(conv);

          if (convLog && typeof convLog.recordTurn === 'function') {
            await convLog.recordTurn({
              conversation: conv,
              orgId: st.orgId,
              user: st.username,
              groups: effPolicy && effPolicy.groups ? effPolicy.groups.map(function (g) { return g.id; }) : [],
              provider: providerId,
              model: conv.model,
              eventType: 'tool_result',
              role: 'tool',
              content: toolContent,
              toolCall: { id: tc.id, name: tc.name },
              decision: res.ok ? 'allowed' : (res.error && res.error.code),
              policySource: effPolicy && effPolicy.source
            });
          }
        }
      }

      if (depth >= maxToolDepth) {
        const depthErr = { code: 'max_tool_depth', message: 'Reached maximum tool-call depth (' + maxToolDepth + ').' };
        lastError = depthErr;
        onEvent(Object.assign({ type: 'error' }, depthErr));
      }
    } finally {
      _activeRuns.delete(conv.id);
    }

    return {
      conversation: conv,
      text: finalText,
      usage: Object.assign({}, conv.usage, {
        byModel: conv.usage.byModel ? JSON.parse(JSON.stringify(conv.usage.byModel)) : {}
      }),
      error: lastError,
      toolDepth: depth
    };
  }

  bindPolicyRevocation();

  return {
    CONVERSATIONS_KEY,
    DEFAULT_MAX_TOOL_DEPTH,
    configure,
    resetConfig,
    createConversation,
    listConversations,
    getConversation,
    exportConversation,
    deleteConversation,
    deleteAllConversations,
    sendMessage,
    abort,
    abortAll
  };
});
