/* ==========================================================================
   apps/system/ai/api-keys-ui.js
   CSP-safe API key management panel & in-app "AI / API" drawer.
   Uses ONLY document.createElement + textContent (zero innerHTML).
   UMD: window.CarnSiApiKeysUI / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiApiKeysUI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const FLOATING_TRIGGER_PREF_KEY = 'carnsi_apps_ai_api_btn_v1';
  const FLOATING_TRIGGER_EVENT = 'carnsi:app-ai-api-visibility-changed';

  let _drawerOpen = false;
  let _drawerEl = null;
  let _triggerEl = null;
  let _panelCleanup = null;
  let _triggerListenersBound = false;
  let _panelInstanceCounter = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function formatDate(iso) {
    if (!iso) return 'Never';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    } catch (_e) {
      return String(iso);
    }
  }

  function copyText(text, statusNode, okMsg) {
    if (root && root.navigator && root.navigator.clipboard &&
        typeof root.navigator.clipboard.writeText === 'function') {
      root.navigator.clipboard.writeText(text).then(function () {
        if (statusNode) {
          statusNode.textContent = okMsg || 'Copied to clipboard.';
          statusNode.className = 'csai-status csai-status-ok';
        }
      }).catch(function () {
        fallbackCopy(text, statusNode, okMsg);
      });
      return;
    }
    fallbackCopy(text, statusNode, okMsg);
  }

  function fallbackCopy(text, statusNode, okMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'csai-sr-copy';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (statusNode) {
        statusNode.textContent = okMsg || 'Copied to clipboard.';
        statusNode.className = 'csai-status csai-status-ok';
      }
    } catch (_e) {
      if (statusNode) {
        statusNode.textContent = 'Copy manually from the box above.';
        statusNode.className = 'csai-status csai-status-warn';
      }
    }
  }

  function getApiKeysMod() {
    if (root && root.CarnSiApiKeys) return root.CarnSiApiKeys;
    try {
      if (root && root.parent && root.parent !== root && root.parent.CarnSiApiKeys) {
        return root.parent.CarnSiApiKeys;
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function getLoginUi() {
    try {
      return (root && root.RCLoginUI) ||
        (root && root.parent && root.parent !== root && root.parent.RCLoginUI) ||
        null;
    } catch (_e) {
      return null;
    }
  }

  function triggerLoginPrompt(opts) {
    if (opts && typeof opts.onOpenLogin === 'function') {
      opts.onOpenLogin();
      return;
    }
    try {
      const loginUi = getLoginUi();
      if (loginUi && typeof loginUi.requireAuthModal === 'function') {
        loginUi.requireAuthModal({ appTitle: 'API Keys' });
        return;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (root && root.dispatchEvent && typeof CustomEvent === 'function') {
        root.dispatchEvent(new CustomEvent('carnsi:request-login'));
      }
    } catch (_e) { /* ignore */ }
  }

  function renderPanel(container, opts) {
    if (!container) return { refresh: function () {}, destroy: function () {} };
    const options = opts && typeof opts === 'object' ? opts : {};
    const keysApi = options.api || getApiKeysMod();
    const defaultScope = String(options.defaultScope || '*').trim().toLowerCase() || '*';
    const appSlugs = Array.isArray(options.appSlugs) && options.appSlugs.length > 0
      ? options.appSlugs
      : (keysApi && Array.isArray(keysApi.DEFAULT_APP_SLUGS) ? keysApi.DEFAULT_APP_SLUGS : []);

    const scopeOptions = [{ value: '*', label: 'All apps (*)' }].concat(
      appSlugs.map(function (slug) {
        return { value: slug, label: slug };
      })
    );
    let selectedScope = defaultScope === '*' || appSlugs.includes(defaultScope) ? defaultScope : '*';
    let scopeQuery = '';
    const scopeSearchId = 'csai-scope-search-' + (++_panelInstanceCounter);

    let revealedKey = '';
    let revealedSlug = selectedScope;
    let statusMsg = '';
    let statusKind = 'info';
    let destroyed = false;

    function setStatus(msg, kind) {
      statusMsg = msg || '';
      statusKind = kind || 'info';
    }

    function render() {
      if (destroyed) return;
      clearNode(container);

      const wrap = el('div', 'csai-panel');

      if (!keysApi) {
        wrap.appendChild(el('p', 'csai-note', 'API key runtime is not loaded in this context.'));
        container.appendChild(wrap);
        return;
      }

      const loggedIn = keysApi.isLoggedIn();
      const user = loggedIn ? keysApi.getCurrentUser() : null;

      const header = el('div', 'csai-panel-header');
      header.appendChild(el('h3', 'csai-panel-title', 'Personal API Keys'));
      const badge = el(
        'span',
        loggedIn ? 'csai-badge csai-badge-ok' : 'csai-badge csai-badge-muted',
        loggedIn ? ('Signed in' + (user && user.username ? ': ' + user.username : '')) : 'Signed out'
      );
      header.appendChild(badge);
      wrap.appendChild(header);

      if (!loggedIn) {
        const lockedCard = el('div', 'csai-card csai-locked-card');
        lockedCard.appendChild(
          el('p', 'csai-note', 'Sign in to generate and manage personal API keys for AI agents.')
        );
        lockedCard.appendChild(
          el('p', 'csai-subnote', 'Keys are stored solely as SHA-256 hashes inside your encrypted user profile and never leave your browser. Keys apply optional caller-supplied scopes for AI/WebMCP requests (not a browser sandbox when omitted).')
        );
        if (options.onOpenLogin || getLoginUi()) {
          const signInBtn = el('button', 'csai-btn csai-btn-primary', 'Sign In');
          signInBtn.type = 'button';
          signInBtn.addEventListener('click', function () {
            triggerLoginPrompt(options);
          });
          lockedCard.appendChild(signInBtn);
        }
        wrap.appendChild(lockedCard);
        container.appendChild(wrap);
        return;
      }

      const statusEl = el('div', 'csai-status' + (statusMsg ? ' csai-status-' + statusKind : ''), statusMsg);
      statusEl.setAttribute('role', 'status');
      statusEl.setAttribute('aria-live', 'polite');
      statusEl.hidden = !statusMsg;
      wrap.appendChild(statusEl);

      // Key generation form
      const formCard = el('form', 'csai-card csai-form');
      formCard.noValidate = true;

      const formTitle = el('div', 'csai-section-label', 'Generate New API Key');
      formCard.appendChild(formTitle);

      const grid = el('div', 'csai-form-grid');

      const labelField = el('label', 'csai-field');
      labelField.appendChild(el('span', 'csai-field-label', 'Label'));
      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'csai-input';
      labelInput.placeholder = 'e.g. Local AI Agent';
      labelInput.maxLength = 80;
      labelInput.required = true;
      labelField.appendChild(labelInput);

      const scopeField = el('div', 'csai-field');
      const scopeLabel = el('label', 'csai-field-label', 'Scope');
      scopeLabel.htmlFor = scopeSearchId;
      scopeField.appendChild(scopeLabel);

      const scopePicker = el('div', 'csai-scope-picker');
      const scopeSearch = document.createElement('input');
      scopeSearch.type = 'search';
      scopeSearch.id = scopeSearchId;
      scopeSearch.className = 'csai-input csai-scope-search';
      scopeSearch.placeholder = 'Search scopes...';
      scopeSearch.setAttribute('aria-label', 'Search scopes');
      scopeSearch.setAttribute('autocomplete', 'off');
      scopeSearch.value = scopeQuery;
      scopePicker.appendChild(scopeSearch);

      const scopeList = el('div', 'csai-scope-list');
      scopeList.setAttribute('role', 'listbox');
      scopeList.setAttribute('aria-label', 'Scope');
      scopePicker.appendChild(scopeList);

      function renderScopeOptions() {
        clearNode(scopeList);
        const q = String(scopeQuery || '').trim().toLowerCase();
        const filtered = q
          ? scopeOptions.filter(function (opt) {
              return opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q);
            })
          : scopeOptions;
        if (!filtered.length) {
          scopeList.appendChild(el('div', 'csai-scope-empty', 'No matching scopes'));
          return;
        }
        filtered.forEach(function (opt) {
          const isSelected = opt.value === selectedScope;
          const item = el(
            'button',
            'csai-scope-option' + (isSelected ? ' is-selected' : ''),
            opt.label
          );
          item.type = 'button';
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', isSelected ? 'true' : 'false');
          item.setAttribute('data-scope-value', opt.value);
          item.addEventListener('click', function () {
            selectedScope = opt.value;
            const allItems = scopeList.querySelectorAll('.csai-scope-option');
            for (let i = 0; i < allItems.length; i += 1) {
              const btn = allItems[i];
              const active = btn.getAttribute('data-scope-value') === selectedScope;
              btn.classList.toggle('is-selected', active);
              btn.setAttribute('aria-selected', active ? 'true' : 'false');
            }
          });
          item.addEventListener('keydown', function (ev) {
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
              const buttons = scopeList.querySelectorAll('.csai-scope-option');
              const list = [];
              for (let i = 0; i < buttons.length; i += 1) list.push(buttons[i]);
              const idx = list.indexOf(item);
              if (idx === -1) return;
              ev.preventDefault();
              const nextIdx = ev.key === 'ArrowDown'
                ? Math.min(list.length - 1, idx + 1)
                : Math.max(0, idx - 1);
              if (list[nextIdx] && typeof list[nextIdx].focus === 'function') {
                list[nextIdx].focus();
              }
            }
          });
          scopeList.appendChild(item);
        });
      }

      scopeSearch.addEventListener('input', function () {
        scopeQuery = scopeSearch.value;
        renderScopeOptions();
      });
      scopeSearch.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown') {
          const first = scopeList.querySelector('.csai-scope-option');
          if (first && typeof first.focus === 'function') {
            ev.preventDefault();
            first.focus();
          }
        }
      });

      renderScopeOptions();
      scopeField.appendChild(scopePicker);

      const permField = el('label', 'csai-field');
      permField.appendChild(el('span', 'csai-field-label', 'Permissions'));
      const permSelect = document.createElement('select');
      permSelect.className = 'csai-select';
      const readOpt = document.createElement('option');
      readOpt.value = 'read';
      readOpt.textContent = 'Read-only (recommended)';
      const rwOpt = document.createElement('option');
      rwOpt.value = 'read,write';
      rwOpt.textContent = 'Read & Write';
      permSelect.appendChild(readOpt);
      permSelect.appendChild(rwOpt);
      permField.appendChild(permSelect);

      grid.appendChild(labelField);
      grid.appendChild(scopeField);
      grid.appendChild(permField);
      formCard.appendChild(grid);

      const submitBtn = el('button', 'csai-btn csai-btn-primary', 'Generate API Key');
      submitBtn.type = 'submit';
      formCard.appendChild(submitBtn);

      formCard.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const label = labelInput.value.trim();
        if (!label) {
          setStatus('Enter a label for the API key.', 'warn');
          render();
          return;
        }
        const chosenScope = selectedScope || '*';
        const perms = permSelect.value === 'read,write' ? ['read', 'write'] : ['read'];
        submitBtn.disabled = true;
        try {
          const created = await keysApi.createKey({
            label: label,
            scopes: [chosenScope],
            permissions: perms
          });
          revealedKey = created.rawKey;
          revealedSlug = chosenScope;
          setStatus('API key generated. Copy it now — it will not be shown again.', 'ok');
          render();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), 'error');
          render();
        }
      });

      wrap.appendChild(formCard);

      // One-time reveal box
      if (revealedKey) {
        const revealCard = el('div', 'csai-card csai-reveal-card');
        revealCard.appendChild(el('div', 'csai-section-label', 'New API Key (Shown Once)'));
        const codeBox = el('code', 'csai-key-value', revealedKey);
        revealCard.appendChild(codeBox);
        revealCard.appendChild(
          el('p', 'csai-subnote', 'Store this secret safely. Only its SHA-256 hash is saved in your encrypted profile.')
        );
        const btnRow = el('div', 'csai-btn-row');
        const copyKeyBtn = el('button', 'csai-btn csai-btn-primary', 'Copy Key');
        copyKeyBtn.type = 'button';
        copyKeyBtn.addEventListener('click', function () {
          copyText(revealedKey, statusEl, 'API key copied to clipboard.');
          statusEl.hidden = false;
        });
        const copySnippetBtn = el('button', 'csai-btn', 'Copy AI Snippet');
        copySnippetBtn.type = 'button';
        copySnippetBtn.addEventListener('click', function () {
          const origin = (root && root.location && root.location.origin && root.location.origin !== 'null')
            ? root.location.origin
            : 'https://carn.si';
          const snippet = keysApi.buildUsageSnippet({
            rawKey: revealedKey,
            slug: revealedSlug,
            origin: origin
          });
          copyText(snippet, statusEl, 'Usage snippet copied to clipboard.');
          statusEl.hidden = false;
        });
        const dismissBtn = el('button', 'csai-btn', 'Hide Key');
        dismissBtn.type = 'button';
        dismissBtn.addEventListener('click', function () {
          revealedKey = '';
          render();
        });
        btnRow.appendChild(copyKeyBtn);
        btnRow.appendChild(copySnippetBtn);
        btnRow.appendChild(dismissBtn);
        revealCard.appendChild(btnRow);
        wrap.appendChild(revealCard);
      }

      // Existing keys table
      const listCard = el('div', 'csai-card');
      listCard.appendChild(el('div', 'csai-section-label', 'Existing Keys'));
      const keys = keysApi.listKeys();
      if (!keys.length) {
        listCard.appendChild(el('p', 'csai-subnote', 'No API keys created yet.'));
      } else {
        const tableWrap = el('div', 'csai-table-wrap');
        const table = el('table', 'csai-table');
        const thead = document.createElement('thead');
        const hrow = document.createElement('tr');
        ['Label', 'Prefix', 'Scopes', 'Permissions', 'Last Used', 'Status', 'Actions'].forEach(function (h) {
          hrow.appendChild(el('th', '', h));
        });
        thead.appendChild(hrow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        keys.forEach(function (rec) {
          const tr = document.createElement('tr');
          tr.appendChild(el('td', '', rec.label));
          tr.appendChild(el('td', 'csai-mono', rec.prefix + '…'));
          tr.appendChild(el('td', 'csai-mono', (rec.scopes || ['*']).join(', ')));
          tr.appendChild(el('td', '', (rec.permissions || ['read']).join(', ')));
          tr.appendChild(el('td', 'csai-muted', formatDate(rec.lastUsedAt)));

          const statusTd = document.createElement('td');
          const stBadge = el(
            'span',
            rec.revokedAt ? 'csai-badge csai-badge-danger' : 'csai-badge csai-badge-ok',
            rec.revokedAt ? 'Revoked' : 'Active'
          );
          statusTd.appendChild(stBadge);
          tr.appendChild(statusTd);

          const actionsTd = el('td', 'csai-actions-cell');
          if (!rec.revokedAt) {
            const revokeBtn = el('button', 'csai-btn csai-btn-sm', 'Revoke');
            revokeBtn.type = 'button';
            revokeBtn.addEventListener('click', function () {
              try {
                keysApi.revokeKey(rec.id);
                setStatus('Revoked key "' + rec.label + '".', 'info');
                render();
              } catch (err) {
                setStatus(err && err.message ? err.message : String(err), 'error');
                render();
              }
            });
            actionsTd.appendChild(revokeBtn);
          }
          const delBtn = el('button', 'csai-btn csai-btn-sm csai-btn-danger', 'Delete');
          delBtn.type = 'button';
          delBtn.addEventListener('click', function () {
            try {
              keysApi.deleteKey(rec.id);
              setStatus('Deleted key "' + rec.label + '".', 'info');
              render();
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), 'error');
              render();
            }
          });
          actionsTd.appendChild(delBtn);
          tr.appendChild(actionsTd);
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        listCard.appendChild(tableWrap);
      }
      wrap.appendChild(listCard);
      container.appendChild(wrap);
    }

    function onAuthChanged() {
      revealedKey = '';
      render();
    }

    const listenTargets = [];
    if (root && typeof root.addEventListener === 'function') {
      root.addEventListener('carnsi:auth-changed', onAuthChanged);
      listenTargets.push(root);
    }
    try {
      if (root && root.parent && root.parent !== root && typeof root.parent.addEventListener === 'function') {
        root.parent.addEventListener('carnsi:auth-changed', onAuthChanged);
        listenTargets.push(root.parent);
      }
    } catch (_e) { /* ignore cross-origin */ }

    render();

    return {
      refresh: render,
      destroy: function () {
        destroyed = true;
        listenTargets.forEach(function (t) {
          try { t.removeEventListener('carnsi:auth-changed', onAuthChanged); } catch (_e) { /* ignore */ }
        });
      }
    };
  }

  function closeDrawer() {
    _drawerOpen = false;
    if (_panelCleanup) {
      _panelCleanup.destroy();
      _panelCleanup = null;
    }
    if (_drawerEl && _drawerEl.parentNode) {
      _drawerEl.parentNode.removeChild(_drawerEl);
    }
    _drawerEl = null;
  }

  function openDrawer(opts) {
    if (typeof document === 'undefined' || !document.body) return;
    closeDrawer();
    _drawerOpen = true;

    const options = opts && typeof opts === 'object' ? opts : {};
    const slug = String(options.slug || 'app');
    const title = String(options.title || slug);
    const actions = Array.isArray(options.actions) ? options.actions : [];

    const backdrop = el('div', 'csai-drawer-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', title + ' AI & API Interface');

    const drawer = el('div', 'csai-drawer');

    const head = el('div', 'csai-drawer-head');
    head.appendChild(el('h2', 'csai-drawer-title', title + ' — AI & API'));
    const closeBtn = el('button', 'csai-btn csai-btn-sm', 'Close');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeDrawer);
    head.appendChild(closeBtn);
    drawer.appendChild(head);

    // Registered actions summary
    const actCard = el('div', 'csai-card');
    actCard.appendChild(el('div', 'csai-section-label', 'Registered Actions (' + actions.length + ')'));
    if (!actions.length) {
      actCard.appendChild(el('p', 'csai-subnote', 'No actions registered on this app yet.'));
    } else {
      const list = el('ul', 'csai-action-list');
      actions.forEach(function (a) {
        const li = el('li', 'csai-action-item');
        const row = el('div', 'csai-action-row');
        row.appendChild(el('code', 'csai-mono', a.name));
        row.appendChild(el('span', a.readOnly ? 'csai-badge csai-badge-ok' : 'csai-badge csai-badge-warn', a.readOnly ? 'read' : 'write'));
        if (a.requiresAuth) {
          row.appendChild(el('span', 'csai-badge csai-badge-muted', 'auth'));
        }
        li.appendChild(row);
        if (a.description) {
          li.appendChild(el('div', 'csai-subnote', a.description));
        }
        list.appendChild(li);
      });
      actCard.appendChild(list);
    }
    drawer.appendChild(actCard);

    // API key management panel scoped to this app
    const keysHost = el('div', 'csai-drawer-keys');
    drawer.appendChild(keysHost);
    _panelCleanup = renderPanel(keysHost, {
      defaultScope: slug,
      onOpenLogin: options.onOpenLogin
    });

    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeDrawer();
    });

    backdrop.appendChild(drawer);
    document.body.appendChild(backdrop);
    _drawerEl = backdrop;
  }

  function createSettingsIcon() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('d', 'M6 1 H10 V3 H13 V6 H15 V10 H13 V13 H10 V15 H6 V13 H3 V10 H1 V6 H3 V3 H6 Z M6 6 V10 H10 V6 Z');
    svg.appendChild(path);
    return svg;
  }

  function isFloatingTriggerEnabled() {
    try {
      const store = (root && root.localStorage)
        ? root.localStorage
        : (typeof localStorage !== 'undefined' ? localStorage : null);
      if (!store || typeof store.getItem !== 'function') return false;
      return store.getItem(FLOATING_TRIGGER_PREF_KEY) === '1';
    } catch (_e) {
      return false;
    }
  }

  function syncFloatingTriggerVisibility(overrideEnabled) {
    const enabled = typeof overrideEnabled === 'boolean'
      ? overrideEnabled
      : isFloatingTriggerEnabled();
    if (_triggerEl) {
      _triggerEl.hidden = !enabled;
    }
    if (!enabled && _drawerOpen) {
      closeDrawer();
    }
    return enabled;
  }

  function ensureTriggerVisibilityListeners() {
    if (_triggerListenersBound) return;
    _triggerListenersBound = true;

    const onStorage = function (ev) {
      if (!ev || ev.key === FLOATING_TRIGGER_PREF_KEY || ev.key === null) {
        syncFloatingTriggerVisibility();
      }
    };
    const onVisibilityEvent = function (ev) {
      syncFloatingTriggerVisibility(
        ev && ev.detail && typeof ev.detail.enabled === 'boolean'
          ? ev.detail.enabled
          : undefined
      );
    };

    if (root && typeof root.addEventListener === 'function') {
      root.addEventListener('storage', onStorage);
      root.addEventListener(FLOATING_TRIGGER_EVENT, onVisibilityEvent);
    }

    try {
      if (root && root.parent && root.parent !== root &&
          typeof root.parent.addEventListener === 'function') {
        const parentWin = root.parent;
        parentWin.addEventListener(FLOATING_TRIGGER_EVENT, onVisibilityEvent);
        if (typeof root.addEventListener === 'function') {
          const cleanupParent = function () {
            try {
              parentWin.removeEventListener(FLOATING_TRIGGER_EVENT, onVisibilityEvent);
            } catch (_e) { /* ignore */ }
          };
          root.addEventListener('pagehide', cleanupParent);
          root.addEventListener('unload', cleanupParent);
        }
      }
    } catch (_e) { /* ignore cross-origin */ }
  }

  function mountFloatingTrigger(opts) {
    if (typeof document === 'undefined' || !document.body) return null;
    if (_triggerEl && _triggerEl.parentNode) {
      _triggerEl.parentNode.removeChild(_triggerEl);
    }
    const options = opts && typeof opts === 'object' ? opts : {};
    const btn = el('button', 'csai-fab');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Open AI & API settings');
    btn.title = 'AI & API Settings';
    btn.hidden = !isFloatingTriggerEnabled();
    btn.appendChild(createSettingsIcon());
    btn.addEventListener('click', function () {
      if (_drawerOpen) {
        closeDrawer();
      } else {
        openDrawer({
          slug: options.slug,
          title: options.title,
          actions: typeof options.getActions === 'function' ? options.getActions() : options.actions,
          onOpenLogin: options.onOpenLogin
        });
      }
    });
    document.body.appendChild(btn);
    _triggerEl = btn;
    ensureTriggerVisibilityListeners();
    return btn;
  }

  return Object.freeze({
    FLOATING_TRIGGER_PREF_KEY,
    isFloatingTriggerEnabled,
    syncFloatingTriggerVisibility,
    renderPanel,
    openDrawer,
    closeDrawer,
    mountFloatingTrigger
  });
});
