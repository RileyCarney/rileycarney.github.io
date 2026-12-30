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
    exportModal: document.getElementById('aic-export-modal'),
    exportClose: document.getElementById('aic-export-close'),
    exportActiveLabel: document.getElementById('aic-export-active-label'),
    exportActiveBtn: document.getElementById('aic-export-active-btn'),
    exportSearch: document.getElementById('aic-export-search'),
    exportSelectAllBtn: document.getElementById('aic-export-select-all-btn'),
    exportClearBtn: document.getElementById('aic-export-clear-btn'),
    exportList: document.getElementById('aic-export-list'),
    exportStatus: document.getElementById('aic-export-status'),
    exportSelectedBtn: document.getElementById('aic-export-selected-btn'),
    deleteAllBtn: document.getElementById('aic-delete-all-btn'),
    convList: document.getElementById('aic-conv-list'),
    messages: document.getElementById('aic-messages'),
    statusText: document.getElementById('aic-status-text'),
    usageBtn: document.getElementById('aic-usage-btn'),
    usageModal: document.getElementById('aic-usage-modal'),
    usageClose: document.getElementById('aic-usage-close'),
    usageTableWrap: document.getElementById('aic-usage-table-wrap'),
    usageSummary: document.getElementById('aic-usage-summary'),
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
    ghRepo: document.getElementById('aic-gh-repo'),
    ghCustomAgent: document.getElementById('aic-gh-custom-agent'),
    ghBaseRef: document.getElementById('aic-gh-base-ref'),
    ghCreatePr: document.getElementById('aic-gh-create-pr'),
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
  let lastUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0, byModel: {} };
  const liveModelPricing = new Map();

  // USD per 1M tokens (most-specific prefixes first)
  const MODEL_PRICING_RULES = [
    // Gemini
    { prefix: 'gemini-2.5-pro', inputPerMillion: 1.25, outputPerMillion: 10.00 },
    { prefix: 'gemini-2.5-flash-lite', inputPerMillion: 0.10, outputPerMillion: 0.40 },
    { prefix: 'gemini-2.5-flash', inputPerMillion: 0.30, outputPerMillion: 2.50 },
    { prefix: 'gemini-2.0-flash-lite', inputPerMillion: 0.075, outputPerMillion: 0.30 },
    { prefix: 'gemini-2.0-flash', inputPerMillion: 0.10, outputPerMillion: 0.40 },
    { prefix: 'gemini-1.5-pro', inputPerMillion: 1.25, outputPerMillion: 5.00 },
    { prefix: 'gemini-1.5-flash-8b', inputPerMillion: 0.0375, outputPerMillion: 0.15 },
    { prefix: 'gemini-1.5-flash', inputPerMillion: 0.075, outputPerMillion: 0.30 },
    // Anthropic
    { prefix: 'claude-opus-4-6', inputPerMillion: 5.00, outputPerMillion: 25.00 },
    { prefix: 'claude-opus-4-5', inputPerMillion: 5.00, outputPerMillion: 25.00 },
    { prefix: 'claude-opus-4', inputPerMillion: 15.00, outputPerMillion: 75.00 },
    { prefix: 'claude-sonnet-4', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-haiku-4', inputPerMillion: 1.00, outputPerMillion: 5.00 },
    { prefix: 'claude-3-7-sonnet', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-3.7-sonnet', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-3-5-sonnet', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-3.5-sonnet', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-3-5-haiku', inputPerMillion: 0.80, outputPerMillion: 4.00 },
    { prefix: 'claude-3.5-haiku', inputPerMillion: 0.80, outputPerMillion: 4.00 },
    { prefix: 'claude-3-opus', inputPerMillion: 15.00, outputPerMillion: 75.00 },
    { prefix: 'claude-3-sonnet', inputPerMillion: 3.00, outputPerMillion: 15.00 },
    { prefix: 'claude-3-haiku', inputPerMillion: 0.25, outputPerMillion: 1.25 },
    // OpenAI
    { prefix: 'gpt-5-nano', inputPerMillion: 0.05, outputPerMillion: 0.40 },
    { prefix: 'gpt-5-mini', inputPerMillion: 0.25, outputPerMillion: 2.00 },
    { prefix: 'gpt-5', inputPerMillion: 1.25, outputPerMillion: 10.00 },
    { prefix: 'gpt-4.1-nano', inputPerMillion: 0.10, outputPerMillion: 0.40 },
    { prefix: 'gpt-4.1-mini', inputPerMillion: 0.40, outputPerMillion: 1.60 },
    { prefix: 'gpt-4.1', inputPerMillion: 2.00, outputPerMillion: 8.00 },
    { prefix: 'gpt-4o-mini', inputPerMillion: 0.15, outputPerMillion: 0.60 },
    { prefix: 'gpt-4o', inputPerMillion: 2.50, outputPerMillion: 10.00 },
    { prefix: 'o4-mini', inputPerMillion: 1.10, outputPerMillion: 4.40 },
    { prefix: 'o3-mini', inputPerMillion: 1.10, outputPerMillion: 4.40 },
    { prefix: 'o1-mini', inputPerMillion: 1.10, outputPerMillion: 4.40 },
    { prefix: 'o3', inputPerMillion: 2.00, outputPerMillion: 8.00 },
    { prefix: 'o1', inputPerMillion: 15.00, outputPerMillion: 60.00 },
    { prefix: 'gpt-4-turbo', inputPerMillion: 10.00, outputPerMillion: 30.00 },
    { prefix: 'gpt-3.5-turbo', inputPerMillion: 0.50, outputPerMillion: 1.50 }
  ];

  function lookupModelPricing(providerId, modelId) {
    const prov = String(providerId || '').toLowerCase();
    const rawModel = String(modelId || '').trim();
    if (!rawModel) return null;
    const live = liveModelPricing.get(prov + '::' + rawModel);
    if (live) return live;
    const lower = rawModel.toLowerCase();
    if (/:free$/.test(lower)) {
      return { inputPerMillion: 0, outputPerMillion: 0 };
    }
    const normalized = lower.replace(/^models\//, '').replace(/^[^/]+\//, '');
    for (let i = 0; i < MODEL_PRICING_RULES.length; i++) {
      const rule = MODEL_PRICING_RULES[i];
      if (normalized.startsWith(rule.prefix)) {
        return {
          inputPerMillion: rule.inputPerMillion,
          outputPerMillion: rule.outputPerMillion
        };
      }
    }
    return null;
  }

  function estimateCostUsd(entry) {
    if (!entry) return null;
    const rate = lookupModelPricing(entry.provider, entry.model);
    if (!rate) return null;
    const inTok = Number(entry.inputTokens) || 0;
    const outTok = Number(entry.outputTokens) || 0;
    return ((inTok * rate.inputPerMillion) + (outTok * rate.outputPerMillion)) / 1e6;
  }

  function formatUsd(val) {
    if (val === null || val === undefined || !isFinite(val)) return '—';
    if (val === 0) return '$0.00';
    if (val < 0.0001) return '$' + val.toFixed(6);
    if (val < 1) return '$' + val.toFixed(4);
    return '$' + val.toFixed(2);
  }

  function getProviderLabel(providerId) {
    const pid = String(providerId || '');
    const adapter = registry && pid ? registry.get(pid) : null;
    return (adapter && adapter.label) || pid || 'Unknown';
  }

  function setStatus(text) {
    if (dom.statusText) dom.statusText.textContent = String(text || '');
  }

  function updateUsage(usage) {
    lastUsage = usage || { inputTokens: 0, outputTokens: 0, totalTokens: 0, byModel: {} };
    if (dom.usageBtn) {
      const inTok = Number(lastUsage.inputTokens) || 0;
      const outTok = Number(lastUsage.outputTokens) || 0;
      const totTok = Number(lastUsage.totalTokens) || (inTok + outTok);
      dom.usageBtn.title = 'Token Usage: ' + inTok + ' in / ' + outTok + ' out (' + totTok + ' total) — Click for details';
    }
    if (dom.usageModal && !dom.usageModal.hidden) {
      renderUsageModal();
    }
  }

  function renderUsageModal() {
    if (!dom.usageTableWrap || !dom.usageSummary) return;
    clearEl(dom.usageTableWrap);
    clearEl(dom.usageSummary);

    const conv = activeConvId && chatSession ? chatSession.getConversation(activeConvId) : null;
    const usage = (conv && conv.usage) || lastUsage || { inputTokens: 0, outputTokens: 0, totalTokens: 0, byModel: {} };
    const byModel = usage && usage.byModel && typeof usage.byModel === 'object' ? usage.byModel : {};
    const rows = Object.keys(byModel).map(function (k) { return byModel[k]; }).filter(Boolean);

    if (rows.length === 0) {
      const inFallback = Number(usage.inputTokens) || 0;
      const outFallback = Number(usage.outputTokens) || 0;
      const totFallback = Number(usage.totalTokens) || (inFallback + outFallback);
      if (inFallback > 0 || outFallback > 0 || totFallback > 0) {
        rows.push({
          provider: (conv && conv.provider) || dom.providerSelect.value || 'unknown',
          model: (conv && conv.model) || dom.modelSelect.value || 'unknown',
          inputTokens: inFallback,
          outputTokens: outFallback,
          totalTokens: totFallback
        });
      }
    }

    let inTokens = 0;
    let outTokens = 0;
    let totalTokens = 0;
    let totalCost = 0;
    let pricedCount = 0;
    let unpricedCount = 0;

    if (rows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'aic-hint';
      empty.textContent = 'No token usage recorded for the current chat yet.';
      dom.usageTableWrap.appendChild(empty);
    } else {
      const table = document.createElement('table');
      table.className = 'aic-usage-table';

      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      [
        { label: 'Model', num: false },
        { label: 'Provider', num: false },
        { label: 'In', num: true },
        { label: 'Out', num: true },
        { label: 'Total', num: true },
        { label: 'Est. Cost', num: true }
      ].forEach(function (col) {
        const th = document.createElement('th');
        th.textContent = col.label;
        if (col.num) th.className = 'aic-num';
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      rows.forEach(function (row) {
        const rIn = Number(row.inputTokens) || 0;
        const rOut = Number(row.outputTokens) || 0;
        const rTot = Number(row.totalTokens) || (rIn + rOut);
        const cost = estimateCostUsd({
          provider: row.provider,
          model: row.model,
          inputTokens: rIn,
          outputTokens: rOut
        });

        inTokens += rIn;
        outTokens += rOut;
        totalTokens += rTot;
        if (cost !== null) {
          totalCost += cost;
          pricedCount++;
        } else {
          unpricedCount++;
        }

        const tr = document.createElement('tr');
        const tdModel = document.createElement('td');
        tdModel.textContent = row.model || 'unknown';
        const tdProv = document.createElement('td');
        tdProv.textContent = getProviderLabel(row.provider);
        const tdIn = document.createElement('td');
        tdIn.className = 'aic-num';
        tdIn.textContent = rIn.toLocaleString();
        const tdOut = document.createElement('td');
        tdOut.className = 'aic-num';
        tdOut.textContent = rOut.toLocaleString();
        const tdTot = document.createElement('td');
        tdTot.className = 'aic-num';
        tdTot.textContent = rTot.toLocaleString();
        const tdCost = document.createElement('td');
        tdCost.className = 'aic-num';
        tdCost.textContent = cost !== null ? formatUsd(cost) : '—';

        tr.appendChild(tdModel);
        tr.appendChild(tdProv);
        tr.appendChild(tdIn);
        tr.appendChild(tdOut);
        tr.appendChild(tdTot);
        tr.appendChild(tdCost);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      dom.usageTableWrap.appendChild(table);
    }

    const tokRow = document.createElement('div');
    tokRow.className = 'aic-usage-total-tokens';
    const tokLabel = document.createElement('span');
    tokLabel.textContent = 'Total Tokens';
    const tokVal = document.createElement('span');
    tokVal.textContent = totalTokens.toLocaleString() + ' (' + inTokens.toLocaleString() + ' in / ' + outTokens.toLocaleString() + ' out)';
    tokRow.appendChild(tokLabel);
    tokRow.appendChild(tokVal);

    const costRow = document.createElement('div');
    costRow.className = 'aic-usage-total-cost';
    const costLabel = document.createElement('span');
    costLabel.textContent = 'Estimated Chat Cost';
    const costVal = document.createElement('span');
    if (rows.length === 0) {
      costVal.textContent = '$0.00';
    } else if (pricedCount === 0) {
      costVal.textContent = 'Unavailable (unpriced model)';
    } else if (unpricedCount > 0) {
      costVal.textContent = formatUsd(totalCost) + ' (partial — ' + unpricedCount + ' unpriced)';
    } else {
      costVal.textContent = formatUsd(totalCost);
    }
    costRow.appendChild(costLabel);
    costRow.appendChild(costVal);

    dom.usageSummary.appendChild(tokRow);
    dom.usageSummary.appendChild(costRow);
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
        if (m && m.pricing && typeof m.pricing === 'object') {
          const pIn = Number(m.pricing.inputPerMillion);
          const pOut = Number(m.pricing.outputPerMillion);
          if (isFinite(pIn) && isFinite(pOut) && pIn >= 0 && pOut >= 0) {
            const rate = { inputPerMillion: pIn, outputPerMillion: pOut };
            liveModelPricing.set(providerId + '::' + m.id, rate);
            liveModelPricing.set(m.id, rate);
          }
        }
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

  const exportSelectedIds = new Set();

  function triggerJsonDownload(filename, mimeType, content) {
    const blob = new Blob([content], { type: mimeType || 'application/json; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function updateExportStatus() {
    const count = exportSelectedIds.size;
    if (dom.exportStatus) {
      dom.exportStatus.textContent = count + ' selected';
    }
    if (dom.exportSelectedBtn) {
      dom.exportSelectedBtn.disabled = count === 0;
    }
  }

  function getFilteredExportConversations() {
    if (!chatSession) return [];
    const q = dom.exportSearch ? dom.exportSearch.value.trim().toLowerCase() : '';
    const convs = chatSession.listConversations();
    if (!q) return convs;
    return convs.filter(function (c) {
      const hay = [
        c.title || '',
        c.id || '',
        c.provider || '',
        c.model || ''
      ].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function renderExportList() {
    if (!dom.exportList) return;
    clearEl(dom.exportList);
    const convs = getFilteredExportConversations();
    if (convs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'aic-hint';
      empty.style.padding = '6px';
      empty.textContent = chatSession && chatSession.listConversations().length > 0
        ? 'No conversations match your search.'
        : 'No conversations available to export.';
      dom.exportList.appendChild(empty);
      updateExportStatus();
      return;
    }
    convs.forEach(function (c) {
      const label = document.createElement('label');
      label.className = 'aic-export-item';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = c.id;
      cb.checked = exportSelectedIds.has(c.id);
      cb.addEventListener('change', function () {
        if (cb.checked) exportSelectedIds.add(c.id);
        else exportSelectedIds.delete(c.id);
        updateExportStatus();
      });

      const title = document.createElement('span');
      title.className = 'aic-export-item-title';
      title.textContent = c.title || c.id;

      const meta = document.createElement('span');
      meta.className = 'aic-export-item-meta';
      const msgCount = Array.isArray(c.messages) ? c.messages.length : 0;
      const metaParts = [];
      if (c.provider) metaParts.push(c.provider);
      metaParts.push(msgCount + ' msg' + (msgCount === 1 ? '' : 's'));
      meta.textContent = metaParts.join(' · ');

      label.appendChild(cb);
      label.appendChild(title);
      label.appendChild(meta);
      dom.exportList.appendChild(label);
    });
    updateExportStatus();
  }

  function openExportModal() {
    if (!dom.exportModal) return;
    exportSelectedIds.clear();
    if (dom.exportSearch) dom.exportSearch.value = '';
    const activeConv = activeConvId && chatSession ? chatSession.getConversation(activeConvId) : null;
    if (dom.exportActiveBtn) dom.exportActiveBtn.disabled = !activeConv;
    if (dom.exportActiveLabel) {
      dom.exportActiveLabel.textContent = activeConv
        ? ('Active: ' + (activeConv.title || activeConv.id))
        : 'No active conversation selected.';
    }
    renderExportList();
    dom.exportModal.hidden = false;
  }

  function closeExportModal() {
    if (dom.exportModal) dom.exportModal.hidden = true;
  }

  dom.exportConvBtn.addEventListener('click', openExportModal);
  if (dom.exportClose) dom.exportClose.addEventListener('click', closeExportModal);
  if (dom.exportModal) {
    dom.exportModal.addEventListener('click', function (ev) {
      if (ev.target === dom.exportModal) closeExportModal();
    });
  }
  if (dom.exportSearch) {
    dom.exportSearch.addEventListener('input', renderExportList);
  }
  if (dom.exportSelectAllBtn) {
    dom.exportSelectAllBtn.addEventListener('click', function () {
      getFilteredExportConversations().forEach(function (c) {
        exportSelectedIds.add(c.id);
      });
      renderExportList();
    });
  }
  if (dom.exportClearBtn) {
    dom.exportClearBtn.addEventListener('click', function () {
      exportSelectedIds.clear();
      renderExportList();
    });
  }
  if (dom.exportActiveBtn) {
    dom.exportActiveBtn.addEventListener('click', function () {
      if (!activeConvId || !chatSession) return;
      const exp = chatSession.exportConversation(activeConvId);
      if (!exp) return;
      triggerJsonDownload(exp.filename, exp.mimeType, exp.content);
      closeExportModal();
      setStatus('Exported active conversation.');
    });
  }
  if (dom.exportSelectedBtn) {
    dom.exportSelectedBtn.addEventListener('click', function () {
      if (!chatSession || exportSelectedIds.size === 0) return;
      const ids = Array.from(exportSelectedIds);
      if (ids.length === 1) {
        const exp = chatSession.exportConversation(ids[0]);
        if (!exp) return;
        triggerJsonDownload(exp.filename, exp.mimeType, exp.content);
      } else {
        const convs = ids
          .map(function (id) { return chatSession.getConversation(id); })
          .filter(Boolean);
        if (convs.length === 0) return;
        const dateStamp = new Date().toISOString().slice(0, 10);
        const payload = {
          exportedAt: new Date().toISOString(),
          count: convs.length,
          conversations: convs
        };
        triggerJsonDownload(
          'ai-conversations-export-' + dateStamp + '.json',
          'application/json; charset=utf-8',
          JSON.stringify(payload, null, 2) + '\n'
        );
      }
      closeExportModal();
      setStatus('Exported ' + ids.length + ' conversation' + (ids.length === 1 ? '' : 's') + '.');
    });
  }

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
    if (dom.ghMode) dom.ghMode.value = cfg.endpointMode || 'agent-tasks';
    if (dom.ghRepo) dom.ghRepo.value = cfg.repository || '';
    if (dom.ghCustomAgent) dom.ghCustomAgent.value = cfg.customAgent || '';
    if (dom.ghBaseRef) dom.ghBaseRef.value = cfg.baseRef || '';
    if (dom.ghCreatePr) dom.ghCreatePr.checked = !!cfg.createPullRequest;
    if (dom.ghCustomUrl) dom.ghCustomUrl.value = cfg.customBaseUrl || '';
    if (dom.ghOrg) dom.ghOrg.value = cfg.organization || '';
    if (dom.ghApiVersion) dom.ghApiVersion.value = cfg.apiVersion || '2026-03-10';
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
          repository: dom.ghRepo ? dom.ghRepo.value : '',
          customAgent: dom.ghCustomAgent ? dom.ghCustomAgent.value : '',
          baseRef: dom.ghBaseRef ? dom.ghBaseRef.value : '',
          createPullRequest: dom.ghCreatePr ? !!dom.ghCreatePr.checked : false,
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

  if (dom.usageBtn) {
    dom.usageBtn.addEventListener('click', function () {
      renderUsageModal();
      if (dom.usageModal) dom.usageModal.hidden = false;
    });
  }
  if (dom.usageClose) {
    dom.usageClose.addEventListener('click', function () {
      if (dom.usageModal) dom.usageModal.hidden = true;
    });
  }
  if (dom.usageModal) {
    dom.usageModal.addEventListener('click', function (ev) {
      if (ev.target === dom.usageModal) dom.usageModal.hidden = true;
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (dom.usageModal && !dom.usageModal.hidden) dom.usageModal.hidden = true;
      if (dom.exportModal && !dom.exportModal.hidden) closeExportModal();
    }
  });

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
