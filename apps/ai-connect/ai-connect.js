/* ==========================================================================
   apps/ai-connect/ai-connect.js
   Browser-only chat UI for third-party agent connectors:
   - Antigravity (Gemini API key)
   - Claude Code (Anthropic API key)
   - Codex (OpenAI API key)
   Renders all model/tool output strictly via textContent (never raw innerHTML).
   Registers WebMCP tools: carnsi_ai_connect_send_message,
   carnsi_ai_connect_list_providers.
   ========================================================================== */
(function () {
  'use strict';

  const registry = window.CarnSiAiConnectorRegistry;
  const policy = window.CarnSiAiPolicy;
  const keyVault = window.CarnSiAiKeyVault;
  const chatSession = window.CarnSiAiChatSession;
  const toolHost = window.CarnSiAiToolHost;
  const openRouter = window.CarnSiAiProviderOpenRouter;
  const copilot = window.CarnSiAiProviderGitHubCopilot;

  const dom = {
    policyBadge: document.getElementById('aic-policy-badge'),
    providerSelect: document.getElementById('aic-provider-select'),
    modelSelect: document.getElementById('aic-model-select'),
    refreshModelsBtn: document.getElementById('aic-refresh-models-btn'),
    keysBtn: document.getElementById('aic-keys-btn'),
    orSettingsBtn: document.getElementById('aic-or-settings-btn'),
    ghSettingsBtn: document.getElementById('aic-gh-settings-btn'),
    prefsBtn: document.getElementById('aic-prefs-btn'),
    killBtn: document.getElementById('aic-kill-btn'),
    newConvBtn: document.getElementById('aic-new-conv-btn'),
    exportConvBtn: document.getElementById('aic-export-conv-btn'),
    deleteAllBtn: document.getElementById('aic-delete-all-btn'),
    convList: document.getElementById('aic-conv-list'),
    messages: document.getElementById('aic-messages'),
    statusText: document.getElementById('aic-status-text'),
    usageText: document.getElementById('aic-usage-text'),
    composer: document.getElementById('aic-composer'),
    input: document.getElementById('aic-input'),
    sendBtn: document.getElementById('aic-send-btn'),
    stopBtn: document.getElementById('aic-stop-btn'),
    retryBtn: document.getElementById('aic-retry-btn'),
    keysModal: document.getElementById('aic-keys-modal'),
    keysClose: document.getElementById('aic-keys-close'),
    keysList: document.getElementById('aic-keys-list'),
    keyProvider: document.getElementById('aic-key-provider'),
    keyInput: document.getElementById('aic-key-input'),
    keySaveBtn: document.getElementById('aic-key-save-btn'),
    keyTestBtn: document.getElementById('aic-key-test-btn'),
    keyDeleteBtn: document.getElementById('aic-key-delete-btn'),
    keysStatus: document.getElementById('aic-keys-status'),
    orModal: document.getElementById('aic-or-modal'),
    orClose: document.getElementById('aic-or-close'),
    orSiteUrl: document.getElementById('aic-or-site-url'),
    orAppTitle: document.getElementById('aic-or-app-title'),
    orSort: document.getElementById('aic-or-sort'),
    orDataCollection: document.getElementById('aic-or-data-collection'),
    orZdr: document.getElementById('aic-or-zdr'),
    orAllowFallbacks: document.getElementById('aic-or-allow-fallbacks'),
    orProviderOrder: document.getElementById('aic-or-provider-order'),
    orOnlyProviders: document.getElementById('aic-or-only-providers'),
    orIgnoreProviders: document.getElementById('aic-or-ignore-providers'),
    orFallbackModels: document.getElementById('aic-or-fallback-models'),
    orSaveBtn: document.getElementById('aic-or-save-btn'),
    orResetBtn: document.getElementById('aic-or-reset-btn'),
    orStatus: document.getElementById('aic-or-status'),
    ghModal: document.getElementById('aic-gh-modal'),
    ghClose: document.getElementById('aic-gh-close'),
    ghMode: document.getElementById('aic-gh-mode'),
    ghCustomUrl: document.getElementById('aic-gh-custom-url'),
    ghOrg: document.getElementById('aic-gh-org'),
    ghApiVersion: document.getElementById('aic-gh-api-version'),
    ghSaveBtn: document.getElementById('aic-gh-save-btn'),
    ghResetBtn: document.getElementById('aic-gh-reset-btn'),
    ghStatus: document.getElementById('aic-gh-status'),
    prefsModal: document.getElementById('aic-prefs-modal'),
    prefsClose: document.getElementById('aic-prefs-close'),
    prefApproval: document.getElementById('aic-pref-approval'),
    prefProviders: document.getElementById('aic-pref-providers'),
    prefTools: document.getElementById('aic-pref-tools'),
    prefsSaveBtn: document.getElementById('aic-prefs-save-btn'),
    prefsResetBtn: document.getElementById('aic-prefs-reset-btn'),
    approvalModal: document.getElementById('aic-approval-modal'),
    approvalSummary: document.getElementById('aic-approval-summary'),
    approvalArgs: document.getElementById('aic-approval-args'),
    approveOnceBtn: document.getElementById('aic-approve-once-btn'),
    approveSessionBtn: document.getElementById('aic-approve-session-btn'),
    approveDenyBtn: document.getElementById('aic-approve-deny-btn')
  };

  let activeConvId = null;
  let lastUserPrompt = '';
  let streaming = false;
  let pendingApprovalResolve = null;

  function setStatus(text) {
    if (dom.statusText) dom.statusText.textContent = String(text || '');
  }

  function updateUsage(usage) {
    if (!dom.usageText) return;
    const u = usage || { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
    dom.usageText.textContent = 'Tokens: ' + (u.inputTokens || 0) + ' in / ' + (u.outputTokens || 0) + ' out (' + (u.totalTokens || 0) + ' total)';
  }

  function clearEl(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function appendMessageBubble(role, text, extraClass) {
    const wrap = document.createElement('div');
    wrap.className = 'aic-msg aic-msg-' + role + (extraClass ? ' ' + extraClass : '');
    const roleEl = document.createElement('div');
    roleEl.className = 'aic-msg-role';
    roleEl.textContent = role;
    const bodyEl = document.createElement('div');
    bodyEl.textContent = String(text || '');
    wrap.appendChild(roleEl);
    wrap.appendChild(bodyEl);
    dom.messages.appendChild(wrap);
    dom.messages.scrollTop = dom.messages.scrollHeight;
    return bodyEl;
  }

  function renderPolicyAndProviders() {
    const eff = policy ? policy.getEffectivePolicy() : { allowed: false, reason: 'Policy unavailable', policy: { allowedProviders: [] } };
    if (dom.policyBadge) {
      if (!eff.allowed) {
        dom.policyBadge.textContent = 'Denied: ' + (eff.reason || 'locked');
      } else {
        dom.policyBadge.textContent = 'Allowed (' + eff.policy.allowedProviders.length + ' providers, approval: ' + eff.policy.requireApproval + ')';
      }
    }

    const adapters = registry ? registry.list() : [];
    const allowedSet = new Set(eff.allowed ? eff.policy.allowedProviders : []);

    const prevProv = dom.providerSelect.value;
    clearEl(dom.providerSelect);
    clearEl(dom.keyProvider);

    adapters.forEach(function (a) {
      if (allowedSet.has(a.id)) {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.label || a.id;
        dom.providerSelect.appendChild(opt);
      }
      const kopt = document.createElement('option');
      kopt.value = a.id;
      kopt.textContent = a.label || a.id;
      kopt.disabled = !allowedSet.has(a.id);
      dom.keyProvider.appendChild(kopt);
    });

    if (prevProv && allowedSet.has(prevProv)) {
      dom.providerSelect.value = prevProv;
    }
    dom.sendBtn.disabled = !eff.allowed || allowedSet.size === 0;
  }

  function renderConversations() {
    clearEl(dom.convList);
    if (!chatSession) return;
    const convs = chatSession.listConversations();
    convs.forEach(function (c) {
      const li = document.createElement('li');
      li.className = 'aic-conv-item' + (c.id === activeConvId ? ' is-active' : '');
      const title = document.createElement('span');
      title.className = 'aic-conv-title';
      title.textContent = c.title || c.id;
      title.addEventListener('click', function () {
        activeConvId = c.id;
        renderConversations();
        renderActiveConversation();
      });
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'x';
      del.title = 'Delete conversation';
      del.setAttribute('aria-label', 'Delete ' + (c.title || c.id));
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        chatSession.deleteConversation(c.id).then(function () {
          if (activeConvId === c.id) activeConvId = null;
          renderConversations();
          renderActiveConversation();
          setStatus('Conversation deleted from profile (central audit log retained).');
        }).catch(function (err) {
          setStatus('Delete failed: ' + err.message);
        });
      });
      li.appendChild(title);
      li.appendChild(del);
      dom.convList.appendChild(li);
    });
  }

  function renderActiveConversation() {
    clearEl(dom.messages);
    if (!activeConvId || !chatSession) {
      updateUsage(null);
      return;
    }
    const conv = chatSession.getConversation(activeConvId);
    if (!conv) {
      updateUsage(null);
      return;
    }
    updateUsage(conv.usage);
    if (conv.provider) dom.providerSelect.value = conv.provider;
    (conv.messages || []).forEach(function (m) {
      if (m.role === 'tool') {
        appendMessageBubble('tool', m.content || '');
      } else {
        appendMessageBubble(m.role || 'assistant', m.content || '');
      }
    });
  }

  async function refreshModels() {
    const providerId = dom.providerSelect.value;
    if (!providerId || !registry || !keyVault) return;
    const adapter = registry.get(providerId);
    if (!adapter) return;
    let key;
    try {
      key = keyVault.getKey(providerId);
    } catch (err) {
      setStatus(err.message);
      return;
    }
    if (!key) {
      setStatus('Add an API key for ' + providerId + ' first.');
      return;
    }
    setStatus('Fetching models from ' + providerId + '...');
    try {
      const models = await adapter.listModels(key);
      clearEl(dom.modelSelect);
      models.forEach(function (m) {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label || m.id;
        dom.modelSelect.appendChild(opt);
      });
      setStatus('Loaded ' + models.length + ' model(s).');
    } catch (err) {
      setStatus('Failed to load models: ' + err.message);
    }
  }

  function requestToolApproval(req) {
    return new Promise(function (resolve) {
      pendingApprovalResolve = resolve;
      dom.approvalSummary.textContent = 'Allow tool "' + req.toolId + '"' + (req.isWrite ? ' (WRITE)' : '') + '? ' + (req.description || '');
      dom.approvalArgs.textContent = JSON.stringify(req.args || {}, null, 2);
      dom.approvalModal.hidden = false;
    });
  }

  function resolveApproval(decision) {
    dom.approvalModal.hidden = true;
    const r = pendingApprovalResolve;
    pendingApprovalResolve = null;
    if (r) r({ decision: decision });
  }

  function setStreamingUi(isStreaming) {
    streaming = isStreaming;
    dom.sendBtn.disabled = isStreaming;
    dom.stopBtn.hidden = !isStreaming;
  }

  async function sendPrompt(text) {
    if (!text || !chatSession) return;
    const providerId = dom.providerSelect.value;
    const model = dom.modelSelect.value;
    if (!providerId) {
      setStatus('No enabled AI provider available.');
      return;
    }
    if (!activeConvId) {
      const c = chatSession.createConversation({ provider: providerId, model: model, title: text.slice(0, 48) });
      activeConvId = c.id;
      renderConversations();
    }
    lastUserPrompt = text;
    dom.retryBtn.hidden = true;
    appendMessageBubble('user', text);
    let assistantBody = null;
    setStreamingUi(true);
    setStatus('Streaming from ' + providerId + '...');

    try {
      const result = await chatSession.sendMessage(activeConvId, text, {
        provider: providerId,
        model: model,
        requestApproval: requestToolApproval,
        onEvent: function (ev) {
          if (ev.type === 'text') {
            if (!assistantBody) assistantBody = appendMessageBubble('assistant', '');
            assistantBody.textContent += ev.text;
            dom.messages.scrollTop = dom.messages.scrollHeight;
          } else if (ev.type === 'tool_call') {
            appendMessageBubble('tool', 'Calling ' + ev.name + ' ' + JSON.stringify(ev.arguments || {}));
            assistantBody = null;
          } else if (ev.type === 'tool_result') {
            appendMessageBubble('tool', ev.result.ok ? ev.result.output : ('Error: ' + JSON.stringify(ev.result.error)));
          } else if (ev.type === 'error') {
            appendMessageBubble('error', ev.message || ev.code);
          }
        }
      });
      updateUsage(result.usage);
      renderConversations();
      if (result.error) {
        setStatus('Error: ' + result.error.message);
        dom.retryBtn.hidden = false;
      } else {
        setStatus('Ready.');
      }
    } catch (err) {
      appendMessageBubble('error', err && err.message ? err.message : String(err));
      setStatus('Failed: ' + (err && err.message ? err.message : String(err)));
      dom.retryBtn.hidden = false;
    } finally {
      setStreamingUi(false);
    }
  }

  function renderKeysList() {
    clearEl(dom.keysList);
    if (!keyVault) return;
    const configured = keyVault.listConfiguredProviders();
    if (configured.length === 0) {
      const p = document.createElement('p');
      p.className = 'aic-hint';
      p.textContent = 'No provider keys saved yet.';
      dom.keysList.appendChild(p);
      return;
    }
    configured.forEach(function (item) {
      const row = document.createElement('div');
      row.textContent = item.providerId + ': ' + item.masked + ' (updated ' + (item.updatedAt || '-') + ')';
      dom.keysList.appendChild(row);
    });
  }

  function openPrefsModal() {
    if (!policy) return;
    const eff = policy.getEffectivePolicy();
    const cur = policy.getUserNarrowing();
    dom.prefApproval.value = cur.requireApproval || '';
    clearEl(dom.prefProviders);
    (eff.policy.allowedProviders || []).forEach(function (pid) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = pid;
      cb.checked = !Array.isArray(cur.allowedProviders) || cur.allowedProviders.indexOf(pid) !== -1;
      label.appendChild(cb);
      label.appendChild(document.createTextNode(pid));
      dom.prefProviders.appendChild(label);
    });
    clearEl(dom.prefTools);
    (toolHost ? toolHost.listToolDefinitions(eff) : []).forEach(function (t) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = t.id;
      cb.checked = !Array.isArray(cur.allowedTools) || cur.allowedTools.indexOf(t.id) !== -1;
      label.appendChild(cb);
      label.appendChild(document.createTextNode(t.id));
      dom.prefTools.appendChild(label);
    });
    dom.prefsModal.hidden = false;
  }

  function registerWebMcp() {
    if (typeof navigator === 'undefined' || !navigator.modelContext || typeof navigator.modelContext.registerTool !== 'function') {
      return;
    }
    try {
      navigator.modelContext.registerTool({
        name: 'carnsi_ai_connect_list_providers',
        description: 'List third-party AI connector providers allowed for the current user.',
        inputSchema: { type: 'object', properties: {} },
        execute: async function () {
          const eff = policy ? policy.getEffectivePolicy() : { allowed: false, policy: { allowedProviders: [] } };
          return { allowed: eff.allowed, providers: eff.policy.allowedProviders };
        }
      });
      navigator.modelContext.registerTool({
        name: 'carnsi_ai_connect_send_message',
        description: 'Send a prompt through an allowed third-party AI connector.',
        inputSchema: {
          type: 'object',
          required: ['message'],
          properties: {
            provider: { type: 'string' },
            model: { type: 'string' },
            message: { type: 'string' }
          }
        },
        execute: async function (args) {
          const res = await chatSession.sendMessage(activeConvId, String(args.message || ''), {
            provider: args.provider || dom.providerSelect.value,
            model: args.model || dom.modelSelect.value,
            requestApproval: requestToolApproval
          });
          return { text: res.text, usage: res.usage, error: res.error };
        }
      });
    } catch (_e) { /* ignore WebMCP registration errors */ }
  }

  // Event bindings
  dom.composer.addEventListener('submit', function (ev) {
    ev.preventDefault();
    const text = dom.input.value.trim();
    if (!text) return;
    dom.input.value = '';
    sendPrompt(text);
  });

  dom.stopBtn.addEventListener('click', function () {
    if (activeConvId && chatSession) chatSession.abort(activeConvId);
    setStatus('Stopped.');
  });

  dom.retryBtn.addEventListener('click', function () {
    if (lastUserPrompt) sendPrompt(lastUserPrompt);
  });

  dom.killBtn.addEventListener('click', function () {
    if (chatSession) chatSession.abortAll();
    if (toolHost) toolHost.abortAll('Kill switch pressed');
    setStatus('Kill switch activated: all requests and tools aborted.');
  });

  dom.refreshModelsBtn.addEventListener('click', refreshModels);

  dom.newConvBtn.addEventListener('click', function () {
    if (!chatSession) return;
    try {
      const c = chatSession.createConversation({ provider: dom.providerSelect.value, model: dom.modelSelect.value });
      activeConvId = c.id;
      renderConversations();
      renderActiveConversation();
    } catch (err) {
      setStatus(err.message);
    }
  });

  dom.exportConvBtn.addEventListener('click', function () {
    if (!activeConvId || !chatSession) return;
    const exp = chatSession.exportConversation(activeConvId);
    if (!exp) return;
    const blob = new Blob([exp.content], { type: exp.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exp.filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  dom.deleteAllBtn.addEventListener('click', function () {
    if (!chatSession) return;
    chatSession.deleteAllConversations().then(function (res) {
      activeConvId = null;
      renderConversations();
      renderActiveConversation();
      setStatus('Deleted ' + res.deletedCount + ' profile conversation(s). Central audit logs remain intact.');
    }).catch(function (err) {
      setStatus(err.message);
    });
  });

  dom.keysBtn.addEventListener('click', function () {
    renderKeysList();
    dom.keysStatus.textContent = '';
    dom.keysModal.hidden = false;
  });
  dom.keysClose.addEventListener('click', function () { dom.keysModal.hidden = true; });
  dom.keySaveBtn.addEventListener('click', function () {
    try {
      const res = keyVault.setKey(dom.keyProvider.value, dom.keyInput.value);
      dom.keyInput.value = '';
      dom.keysStatus.textContent = 'Saved key for ' + res.providerId + ' (' + res.masked + ').';
      renderKeysList();
    } catch (err) {
      dom.keysStatus.textContent = 'Error: ' + err.message;
    }
  });
  dom.keyTestBtn.addEventListener('click', async function () {
    dom.keysStatus.textContent = 'Testing key...';
    try {
      const res = await keyVault.testKey(dom.keyProvider.value, { key: dom.keyInput.value || undefined });
      dom.keysStatus.textContent = res.ok ? 'Key is valid!' : ('Validation failed: ' + (res.error || res.status));
    } catch (err) {
      dom.keysStatus.textContent = 'Error: ' + err.message;
    }
  });
  dom.keyDeleteBtn.addEventListener('click', function () {
    try {
      keyVault.deleteKey(dom.keyProvider.value);
      dom.keysStatus.textContent = 'Deleted key for ' + dom.keyProvider.value + '.';
      renderKeysList();
    } catch (err) {
      dom.keysStatus.textContent = 'Error: ' + err.message;
    }
  });

  function populateOpenRouterModal(s) {
    const cfg = s || (openRouter && openRouter.getSettings ? openRouter.getSettings() : {});
    if (dom.orSiteUrl) dom.orSiteUrl.value = cfg.siteUrl || '';
    if (dom.orAppTitle) dom.orAppTitle.value = cfg.appTitle || '';
    if (dom.orSort) dom.orSort.value = cfg.sort || '';
    if (dom.orDataCollection) dom.orDataCollection.value = cfg.dataCollection || 'deny';
    if (dom.orZdr) dom.orZdr.checked = Boolean(cfg.zdr);
    if (dom.orAllowFallbacks) dom.orAllowFallbacks.checked = cfg.allowFallbacks !== false;
    if (dom.orProviderOrder) dom.orProviderOrder.value = (cfg.providerOrder || []).join(', ');
    if (dom.orOnlyProviders) dom.orOnlyProviders.value = (cfg.onlyProviders || []).join(', ');
    if (dom.orIgnoreProviders) dom.orIgnoreProviders.value = (cfg.ignoreProviders || []).join(', ');
    if (dom.orFallbackModels) dom.orFallbackModels.value = (cfg.fallbackModels || []).join(', ');
  }

  if (dom.orSettingsBtn) {
    dom.orSettingsBtn.addEventListener('click', function () {
      populateOpenRouterModal();
      if (dom.orStatus) dom.orStatus.textContent = '';
      if (dom.orModal) dom.orModal.hidden = false;
    });
  }
  if (dom.orClose) {
    dom.orClose.addEventListener('click', function () {
      if (dom.orModal) dom.orModal.hidden = true;
    });
  }
  if (dom.orSaveBtn) {
    dom.orSaveBtn.addEventListener('click', function () {
      if (!openRouter || typeof openRouter.setSettings !== 'function') return;
      try {
        const saved = openRouter.setSettings({
          siteUrl: dom.orSiteUrl.value,
          appTitle: dom.orAppTitle.value,
          sort: dom.orSort.value,
          dataCollection: dom.orDataCollection.value,
          zdr: dom.orZdr.checked,
          allowFallbacks: dom.orAllowFallbacks.checked,
          providerOrder: dom.orProviderOrder.value,
          onlyProviders: dom.orOnlyProviders.value,
          ignoreProviders: dom.orIgnoreProviders.value,
          fallbackModels: dom.orFallbackModels.value
        });
        populateOpenRouterModal(saved);
        if (dom.orStatus) dom.orStatus.textContent = 'OpenRouter settings saved.';
      } catch (err) {
        if (dom.orStatus) dom.orStatus.textContent = 'Error: ' + err.message;
      }
    });
  }
  if (dom.orResetBtn) {
    dom.orResetBtn.addEventListener('click', function () {
      if (!openRouter || typeof openRouter.resetSettings !== 'function') return;
      const def = openRouter.resetSettings();
      populateOpenRouterModal(def);
      if (dom.orStatus) dom.orStatus.textContent = 'OpenRouter settings reset to defaults.';
    });
  }

  function populateCopilotModal(s) {
    const cfg = s || (copilot && copilot.getSettings ? copilot.getSettings() : {});
    if (dom.ghMode) dom.ghMode.value = cfg.endpointMode || 'github-models';
    if (dom.ghCustomUrl) dom.ghCustomUrl.value = cfg.customBaseUrl || '';
    if (dom.ghOrg) dom.ghOrg.value = cfg.organization || '';
    if (dom.ghApiVersion) dom.ghApiVersion.value = cfg.apiVersion || '2022-11-28';
  }

  if (dom.ghSettingsBtn) {
    dom.ghSettingsBtn.addEventListener('click', function () {
      populateCopilotModal();
      if (dom.ghStatus) dom.ghStatus.textContent = '';
      if (dom.ghModal) dom.ghModal.hidden = false;
    });
  }
  if (dom.ghClose) {
    dom.ghClose.addEventListener('click', function () {
      if (dom.ghModal) dom.ghModal.hidden = true;
    });
  }
  if (dom.ghSaveBtn) {
    dom.ghSaveBtn.addEventListener('click', function () {
      if (!copilot || typeof copilot.setSettings !== 'function') return;
      try {
        const saved = copilot.setSettings({
          endpointMode: dom.ghMode.value,
          customBaseUrl: dom.ghCustomUrl.value,
          organization: dom.ghOrg.value,
          apiVersion: dom.ghApiVersion.value
        });
        populateCopilotModal(saved);
        if (dom.ghStatus) dom.ghStatus.textContent = 'GitHub Copilot settings saved.';
      } catch (err) {
        if (dom.ghStatus) dom.ghStatus.textContent = 'Error: ' + err.message;
      }
    });
  }
  if (dom.ghResetBtn) {
    dom.ghResetBtn.addEventListener('click', function () {
      if (!copilot || typeof copilot.resetSettings !== 'function') return;
      const def = copilot.resetSettings();
      populateCopilotModal(def);
      if (dom.ghStatus) dom.ghStatus.textContent = 'GitHub Copilot settings reset to defaults.';
    });
  }

  dom.prefsBtn.addEventListener('click', openPrefsModal);
  dom.prefsClose.addEventListener('click', function () { dom.prefsModal.hidden = true; });
  dom.prefsSaveBtn.addEventListener('click', function () {
    try {
      const provs = Array.from(dom.prefProviders.querySelectorAll('input:checked')).map(function (c) { return c.value; });
      const tools = Array.from(dom.prefTools.querySelectorAll('input:checked')).map(function (c) { return c.value; });
      policy.setUserNarrowing({
        requireApproval: dom.prefApproval.value || null,
        allowedProviders: provs,
        allowedTools: tools
      });
      dom.prefsModal.hidden = true;
      renderPolicyAndProviders();
      setStatus('User narrowing preferences saved.');
    } catch (err) {
      setStatus(err.message);
    }
  });
  dom.prefsResetBtn.addEventListener('click', function () {
    try {
      policy.setUserNarrowing({ requireApproval: null, allowedProviders: null, allowedTools: null });
      dom.prefsModal.hidden = true;
      renderPolicyAndProviders();
      setStatus('User narrowing preferences cleared.');
    } catch (err) {
      setStatus(err.message);
    }
  });

  dom.approveOnceBtn.addEventListener('click', function () { resolveApproval('allow_once'); });
  dom.approveSessionBtn.addEventListener('click', function () { resolveApproval('allow_session'); });
  dom.approveDenyBtn.addEventListener('click', function () { resolveApproval('deny'); });

  if (policy && typeof policy.onPolicyChange === 'function') {
    policy.onPolicyChange(function () {
      renderPolicyAndProviders();
      setStatus('AI policy changed; active requests aborted.');
    });
  }

  renderPolicyAndProviders();
  renderConversations();
  registerWebMcp();
})();
