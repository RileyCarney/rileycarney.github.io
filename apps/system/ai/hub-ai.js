/* ==========================================================================
   apps/system/ai/hub-ai.js
   Hub-level AI & RPC dispatcher for APPS.EXE (/apps/index.html).
   - Zero external dependencies. UMD: window.CarnSiHubAI / module.exports
   - Tracks ready apps, dispatches carnsi:ai-call / carnsi:ai-result over
     postMessage, and registers hub-level WebMCP tools when available.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiHubAI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DEFAULT_TIMEOUT_MS = 4000;
  let _impl = null;
  let _readyApps = new Map(); // slug -> { slug, title, actions }
  let _pending = new Map(); // id -> { resolve, timer }
  let _seq = 1;
  let _webMcpRegistered = false;
  let _overrides = {};

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function registerShell(impl) {
    if (!impl || typeof impl !== 'object') return;
    _impl = impl;
    registerWebMcpTools();
  }

  function reset() {
    _impl = null;
    _readyApps = new Map();
    _pending.forEach(function (entry) {
      if (entry.timer) clearTimeout(entry.timer);
    });
    _pending = new Map();
    _seq = 1;
    _webMcpRegistered = false;
    _overrides = {};
  }

  function normalizeSlug(slug) {
    return String(slug || '').trim().toLowerCase();
  }

  function getSession() {
    if (_overrides.session !== undefined) return _overrides.session;
    const targetRoot = _overrides.env || root;
    try {
      if (targetRoot && targetRoot.RCSession && typeof targetRoot.RCSession.isAuthenticated === 'function') {
        return targetRoot.RCSession;
      }
    } catch (_e) { /* ignore cross-origin */ }
    try {
      if (targetRoot && targetRoot.parent && targetRoot.parent !== targetRoot &&
          targetRoot.parent.RCSession && typeof targetRoot.parent.RCSession.isAuthenticated === 'function') {
        return targetRoot.parent.RCSession;
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function isAuthenticated() {
    const s = getSession();
    if (!s || typeof s.isAuthenticated !== 'function') return false;
    try {
      return Boolean(s.isAuthenticated());
    } catch (_e) {
      return false;
    }
  }

  function getApiKeysMod() {
    if (_overrides.apiKeys !== undefined) return _overrides.apiKeys;
    const targetRoot = _overrides.env || root;
    if (targetRoot && targetRoot.CarnSiApiKeys) return targetRoot.CarnSiApiKeys;
    try {
      if (targetRoot && targetRoot.parent && targetRoot.parent !== targetRoot && targetRoot.parent.CarnSiApiKeys) {
        return targetRoot.parent.CarnSiApiKeys;
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function getRootModule(overrideKey, globalName) {
    if (_overrides[overrideKey] !== undefined) return _overrides[overrideKey];
    const targetRoot = _overrides.env || root;
    if (targetRoot && targetRoot[globalName]) return targetRoot[globalName];
    try {
      if (targetRoot && targetRoot.parent && targetRoot.parent !== targetRoot && targetRoot.parent[globalName]) {
        return targetRoot.parent[globalName];
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function getIamMod() { return getRootModule('iam', 'RCIAM'); }
  function getProfilesMod() { return getRootModule('profiles', 'RCProfiles'); }
  function getSecureStoreMod() { return getRootModule('secureStore', 'RCSecureStore'); }

  function isAppInstalled(slug) {
    const s = normalizeSlug(slug);
    if (!s) return false;
    if (_impl && typeof _impl.isAppInstalled === 'function') {
      return Boolean(_impl.isAppInstalled(s));
    }
    return true;
  }

  function makeEnvelopeError(slug, action, code, message, transport, startMs) {
    return {
      ok: false,
      app: slug,
      action: action,
      error: {
        code: code,
        message: message
      },
      meta: {
        durationMs: Math.max(0, Date.now() - startMs),
        transport: transport || 'client-bridge'
      }
    };
  }

  function listApps() {
    if (!_impl || typeof _impl.listApps !== 'function') return [];
    return _impl.listApps().map(function (a) {
      const slug = normalizeSlug(a.slug);
      return Object.assign({}, a, {
        installed: typeof a.installed === 'boolean' ? a.installed : isAppInstalled(slug),
        aiReady: _readyApps.has(slug),
        llmsTxtUrl: '/apps/' + slug + '/llms.txt',
        openApiUrl: '/apps/' + slug + '/openapi.json'
      });
    });
  }

  function openApp(slug) {
    if (!_impl || typeof _impl.openApp !== 'function') {
      throw new Error('CarnSiHubAI shell is not ready.');
    }
    const s = normalizeSlug(slug);
    if (!isAppInstalled(s)) {
      const err = new Error('App "' + s + '" is not installed.');
      err.code = 'APP_NOT_INSTALLED';
      throw err;
    }
    return _impl.openApp(s);
  }

  function closeApp(slug) {
    if (!_impl || typeof _impl.closeApp !== 'function') {
      throw new Error('CarnSiHubAI shell is not ready.');
    }
    const s = normalizeSlug(slug);
    _readyApps.delete(s);
    return _impl.closeApp(s);
  }

  function focusApp(slug) {
    if (!_impl || typeof _impl.focusApp !== 'function') {
      throw new Error('CarnSiHubAI shell is not ready.');
    }
    const s = normalizeSlug(slug);
    if (!isAppInstalled(s)) {
      const err = new Error('App "' + s + '" is not installed.');
      err.code = 'APP_NOT_INSTALLED';
      throw err;
    }
    return _impl.focusApp(s);
  }

  async function authorizeAppMutation(slug, actionName, opts, startMs) {
    const options = opts && typeof opts === 'object' ? opts : {};
    const transport = options.transport || 'client-bridge';
    const s = normalizeSlug(slug);
    if (!s) {
      return { error: makeEnvelopeError('', actionName, 'INVALID_PARAMS', 'App slug is required.', transport, startMs) };
    }
    if (options.apiKey !== undefined && options.apiKey !== null) {
      const keysApi = getApiKeysMod();
      if (!keysApi || typeof keysApi.verifyKey !== 'function') {
        return { error: makeEnvelopeError(s, actionName, 'INTERNAL_ERROR', 'API key verification module is unavailable.', transport, startMs) };
      }
      const verification = await keysApi.verifyKey(options.apiKey, { slug: s, readOnly: false });
      if (!verification.ok) {
        return { error: makeEnvelopeError(s, actionName, verification.code || 'INVALID_API_KEY', verification.message || 'Invalid API key.', transport, startMs) };
      }
    }
    if (!isAuthenticated()) {
      return { error: makeEnvelopeError(s, actionName, 'AUTH_REQUIRED', 'Sign in to install or uninstall applications.', transport, startMs) };
    }
    if (options.confirm !== true) {
      return { error: makeEnvelopeError(s, actionName, 'CONFIRMATION_REQUIRED', 'Mutating action "' + actionName + '" requires confirm: true.', transport, startMs) };
    }
    return { slug: s, options: options, transport: transport };
  }

  async function installApp(slug, opts) {
    const startMs = Date.now();
    const auth = await authorizeAppMutation(slug, 'installApp', opts, startMs);
    if (auth.error) return auth.error;
    if (!_impl || typeof _impl.installApp !== 'function') {
      return makeEnvelopeError(auth.slug, 'installApp', 'INTERNAL_ERROR', 'Hub AI shell does not support installApp.', auth.transport, startMs);
    }
    try {
      const data = await _impl.installApp(auth.slug, auth.options);
      return {
        ok: true,
        app: auth.slug,
        action: 'installApp',
        data: data,
        meta: {
          durationMs: Math.max(0, Date.now() - startMs),
          transport: auth.transport
        }
      };
    } catch (err) {
      const code = (err && typeof err.code === 'string' && err.code) ? err.code : 'INTERNAL_ERROR';
      return makeEnvelopeError(auth.slug, 'installApp', code, err && err.message ? err.message : String(err), auth.transport, startMs);
    }
  }

  async function uninstallApp(slug, opts) {
    const startMs = Date.now();
    const auth = await authorizeAppMutation(slug, 'uninstallApp', opts, startMs);
    if (auth.error) return auth.error;
    if (!_impl || typeof _impl.uninstallApp !== 'function') {
      return makeEnvelopeError(auth.slug, 'uninstallApp', 'INTERNAL_ERROR', 'Hub AI shell does not support uninstallApp.', auth.transport, startMs);
    }
    try {
      const data = await _impl.uninstallApp(auth.slug, auth.options);
      _readyApps.delete(auth.slug);
      return {
        ok: true,
        app: auth.slug,
        action: 'uninstallApp',
        data: data,
        meta: {
          durationMs: Math.max(0, Date.now() - startMs),
          transport: auth.transport
        }
      };
    } catch (err) {
      const code = (err && typeof err.code === 'string' && err.code) ? err.code : 'INTERNAL_ERROR';
      return makeEnvelopeError(auth.slug, 'uninstallApp', code, err && err.message ? err.message : String(err), auth.transport, startMs);
    }
  }

  async function runOrgExport(actionName, params, opts, defaultWithoutAdmin) {
    const startMs = Date.now();
    const p = params && typeof params === 'object' ? params : {};
    const options = opts && typeof opts === 'object' ? opts : {};
    const transport = options.transport || 'client-bridge';
    const apiKey = options.apiKey !== undefined ? options.apiKey : p.apiKey;

    if (apiKey !== undefined && apiKey !== null) {
      const keysApi = getApiKeysMod();
      if (!keysApi || typeof keysApi.verifyKey !== 'function') {
        return makeEnvelopeError('hub', actionName, 'INTERNAL_ERROR', 'API key verification module is unavailable.', transport, startMs);
      }
      const verification = await keysApi.verifyKey(apiKey, { slug: 'hub', readOnly: true });
      if (!verification.ok) {
        return makeEnvelopeError('hub', actionName, verification.code || 'INVALID_API_KEY', verification.message || 'Invalid API key.', transport, startMs);
      }
    }

    if (!isAuthenticated()) {
      return makeEnvelopeError('hub', actionName, 'AUTH_REQUIRED', 'Sign in as an organization administrator to export an organization.', transport, startMs);
    }

    const session = getSession();
    const user = session && typeof session.getCurrentUser === 'function' ? session.getCurrentUser() : null;
    if (!user || !user.username) {
      return makeEnvelopeError('hub', actionName, 'AUTH_REQUIRED', 'Sign in as an organization administrator to export an organization.', transport, startMs);
    }

    const iam = getIamMod();
    if (!iam || typeof iam.exportOrgBundle !== 'function') {
      return makeEnvelopeError('hub', actionName, 'INTERNAL_ERROR', 'RCIAM module is unavailable.', transport, startMs);
    }

    let orgId = p.orgId ? String(p.orgId).trim() : '';
    let org = null;
    try {
      if (orgId) {
        org = typeof iam.getOrg === 'function' ? iam.getOrg(orgId, p.opts) : null;
      } else if (typeof iam.getEffectiveContext === 'function') {
        const ctx = iam.getEffectiveContext(user.username, p.opts);
        org = ctx && ctx.org ? ctx.org : null;
        orgId = org ? org.id : '';
      }
    } catch (err) {
      return makeEnvelopeError('hub', actionName, 'INTERNAL_ERROR', err && err.message ? err.message : String(err), transport, startMs);
    }

    if (!orgId || !org) {
      return makeEnvelopeError('hub', actionName, 'NOT_FOUND', 'No active organization found for "' + user.username + '".', transport, startMs);
    }

    const withoutAdmin = typeof p.withoutAdmin === 'boolean' ? p.withoutAdmin : Boolean(defaultWithoutAdmin);
    let usernames;
    if (Array.isArray(p.usernames)) {
      usernames = p.usernames;
    } else {
      const profilesApi = getProfilesMod();
      const localSet = new Set();
      if (profilesApi && typeof profilesApi.listProfiles === 'function') {
        profilesApi.listProfiles(p.opts).forEach(function (prof) {
          if (prof && prof.username_lc) localSet.add(prof.username_lc);
        });
      }
      usernames = Object.keys(org.members || {})
        .filter(function (uKey) {
          const m = org.members[uKey];
          if (!m) return false;
          if (withoutAdmin && m.permissions && m.permissions.manageOrg) return false;
          if (localSet.size > 0 && !localSet.has(uKey)) return false;
          return true;
        })
        .map(function (uKey) { return org.members[uKey].username; });
    }

    const secureStore = getSecureStoreMod();
    try {
      const res = await iam.exportOrgBundle({
        orgId: orgId,
        actorUsername: user.username,
        usernames: usernames,
        groupIds: Array.isArray(p.groupIds) ? p.groupIds : undefined,
        withoutAdmin: withoutAdmin,
        includeData: Boolean(p.includeData),
        collectUserDataFn: function (uid) {
          return (secureStore && typeof secureStore.collectEncryptedUserData === 'function')
            ? secureStore.collectEncryptedUserData(uid)
            : Promise.resolve({ localStorage: {}, indexedDB: {} });
        },
        opts: p.opts
      });
      return {
        ok: true,
        app: 'hub',
        action: actionName,
        data: {
          filename: res.filename,
          text: res.text,
          exportedAt: res.exportedAt,
          accountCount: res.accountCount,
          policyCount: res.policyCount,
          groupCount: res.groupCount,
          withoutAdmin: Boolean(res.withoutAdmin),
          includesData: Boolean(res.includesData)
        },
        meta: {
          durationMs: Math.max(0, Date.now() - startMs),
          transport: transport
        }
      };
    } catch (err) {
      const code = (err && typeof err.code === 'string' && err.code) ? err.code : 'INTERNAL_ERROR';
      return makeEnvelopeError('hub', actionName, code, err && err.message ? err.message : String(err), transport, startMs);
    }
  }

  function exportOrg(params, opts) {
    return runOrgExport('exportOrg', params, opts, false);
  }

  function exportLockedOrg(params, opts) {
    return runOrgExport('exportLockedOrg', params, opts, true);
  }

  function handleAppReady(slug, info) {
    const s = normalizeSlug(slug || (info && info.slug));
    if (!s) return;
    _readyApps.set(s, {
      slug: s,
      title: (info && info.title) || s,
      actions: (info && Array.isArray(info.actions)) ? info.actions : []
    });
  }

  function handleAppClosed(slug) {
    const s = normalizeSlug(slug);
    if (!s) return;
    _readyApps.delete(s);
  }

  function handleAppResult(msg, sourceSlug) {
    if (!msg || typeof msg.id !== 'string') return;
    const entry = _pending.get(msg.id);
    if (!entry) return;
    if (sourceSlug !== undefined && sourceSlug !== null && sourceSlug !== '' &&
        normalizeSlug(sourceSlug) !== entry.slug) {
      return;
    }
    _pending.delete(msg.id);
    if (entry.timer) clearTimeout(entry.timer);
    entry.resolve({
      ok: Boolean(msg.ok),
      app: msg.app || '',
      action: msg.action || '',
      data: msg.data,
      error: msg.error,
      meta: msg.meta
    });
  }

  function waitForReady(slug, timeoutMs) {
    const s = normalizeSlug(slug);
    const limit = Math.max(50, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
    if (_readyApps.has(s)) return Promise.resolve(true);
    return new Promise(function (resolve) {
      let elapsed = 0;
      const step = 50;
      const iv = setInterval(function () {
        elapsed += step;
        if (_readyApps.has(s)) {
          clearInterval(iv);
          resolve(true);
        } else if (elapsed >= limit) {
          clearInterval(iv);
          resolve(false);
        }
      }, step);
    });
  }

  async function call(slug, action, params, opts) {
    const s = normalizeSlug(slug);
    const options = opts && typeof opts === 'object' ? opts : {};
    const timeoutMs = Math.max(50, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);

    if (!_impl || typeof _impl.sendToApp !== 'function') {
      return {
        ok: false,
        app: s,
        action: action,
        error: { code: 'INTERNAL_ERROR', message: 'Hub AI shell is not initialized.' }
      };
    }

    if (!isAppInstalled(s)) {
      return {
        ok: false,
        app: s,
        action: action,
        error: { code: 'APP_NOT_INSTALLED', message: 'App "' + s + '" is not installed.' }
      };
    }

    if (options.autoOpen !== false && !_readyApps.has(s) && typeof _impl.openApp === 'function') {
      try { _impl.openApp(s); } catch (_e) { /* ignore */ }
    }

    if (!_readyApps.has(s)) {
      const ready = await waitForReady(s, timeoutMs);
      if (!ready) {
        return {
          ok: false,
          app: s,
          action: action,
          error: { code: 'TIMEOUT', message: 'Timed out waiting for app "' + s + '" AI bridge.' }
        };
      }
    }

    const id = 'csai_' + (_seq++);
    return new Promise(function (resolve) {
      const timer = setTimeout(function () {
        if (_pending.has(id)) {
          _pending.delete(id);
          resolve({
            ok: false,
            app: s,
            action: action,
            error: { code: 'TIMEOUT', message: 'Timed out waiting for response from "' + s + '".' }
          });
        }
      }, timeoutMs);

      _pending.set(id, { slug: s, resolve: resolve, timer: timer });

      const sent = _impl.sendToApp(s, {
        type: 'carnsi:ai-call',
        id: id,
        action: String(action || ''),
        params: params && typeof params === 'object' ? params : {},
        apiKey: options.apiKey
      });

      if (!sent) {
        clearTimeout(timer);
        _pending.delete(id);
        resolve({
          ok: false,
          app: s,
          action: action,
          error: { code: 'NOT_FOUND', message: 'App "' + s + '" window is not open.' }
        });
      }
    });
  }

  async function getOpenAPI() {
    if (typeof fetch !== 'function') {
      throw new Error('fetch is not available in this environment.');
    }
    const res = await fetch('/openapi.json');
    if (!res.ok) {
      throw new Error('Failed to fetch /openapi.json (HTTP ' + res.status + ')');
    }
    return res.json();
  }

  function registerWebMcpTools() {
    if (_webMcpRegistered) return;
    const doc = root && root.document;
    const nav = root && root.navigator;
    let ctx = null;
    try {
      if (doc && doc.modelContext && typeof doc.modelContext.registerTool === 'function') ctx = doc.modelContext;
      else if (nav && nav.modelContext && typeof nav.modelContext.registerTool === 'function') ctx = nav.modelContext;
    } catch (_e) { /* ignore */ }
    if (!ctx) return;

    _webMcpRegistered = true;
    const tools = [
      {
        name: 'carnsi_hub_list_apps',
        description: 'List all applications available on carn.si/apps/ with AI readiness status.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true },
        execute: function () { return { ok: true, data: listApps() }; }
      },
      {
        name: 'carnsi_hub_open_app',
        description: 'Open or focus an app window inside APPS.EXE by slug.',
        inputSchema: {
          type: 'object',
          required: ['slug'],
          properties: { slug: { type: 'string' } }
        },
        annotations: { readOnlyHint: false },
        execute: function (args) {
          openApp(args && args.slug);
          return { ok: true, data: { opened: args && args.slug } };
        }
      },
      {
        name: 'carnsi_hub_call_app',
        description: 'Dispatch a client-side API action to an app over the Hub bridge.',
        inputSchema: {
          type: 'object',
          required: ['slug', 'action'],
          properties: {
            slug: { type: 'string' },
            action: { type: 'string' },
            params: { type: 'object' },
            apiKey: { type: 'string' }
          }
        },
        annotations: { readOnlyHint: false },
        execute: function (args) {
          return call(args && args.slug, args && args.action, args && args.params, { apiKey: args && args.apiKey });
        }
      },
      {
        name: 'carnsi_hub_install_app',
        description: 'Install (re-enable) a built-in app in APPS.EXE. Requires sign-in and confirm: true.',
        inputSchema: {
          type: 'object',
          required: ['slug', 'confirm'],
          properties: {
            slug: { type: 'string' },
            confirm: { type: 'boolean' },
            apiKey: { type: 'string' }
          }
        },
        annotations: { readOnlyHint: false },
        execute: function (args) {
          return installApp(args && args.slug, {
            confirm: args && args.confirm,
            apiKey: args && args.apiKey,
            transport: 'webmcp'
          });
        }
      },
      {
        name: 'carnsi_hub_uninstall_app',
        description: 'Uninstall an app from APPS.EXE (deletes custom apps, disables built-in apps). Requires sign-in and confirm: true.',
        inputSchema: {
          type: 'object',
          required: ['slug', 'confirm'],
          properties: {
            slug: { type: 'string' },
            confirm: { type: 'boolean' },
            apiKey: { type: 'string' }
          }
        },
        annotations: { readOnlyHint: false },
        execute: function (args) {
          return uninstallApp(args && args.slug, {
            confirm: args && args.confirm,
            apiKey: args && args.apiKey,
            transport: 'webmcp'
          });
        }
      },
      {
        name: 'carnsi_hub_export_org',
        description: 'Export the active organization as an Org-mode (.org) document containing roles, groups, policies, and selected accounts.',
        inputSchema: {
          type: 'object',
          properties: {
            orgId: { type: 'string' },
            usernames: { type: 'array', items: { type: 'string' } },
            groupIds: { type: 'array', items: { type: 'string' } },
            includeData: { type: 'boolean' },
            withoutAdmin: { type: 'boolean' },
            apiKey: { type: 'string' }
          }
        },
        annotations: { readOnlyHint: true },
        execute: function (args) {
          return exportOrg(args, { apiKey: args && args.apiKey, transport: 'webmcp' });
        }
      },
      {
        name: 'carnsi_hub_export_locked_org',
        description: 'Export the active organization as a locked Org-mode (.org) document without admin accounts so users can sign up with org role permissions.',
        inputSchema: {
          type: 'object',
          properties: {
            orgId: { type: 'string' },
            usernames: { type: 'array', items: { type: 'string' } },
            groupIds: { type: 'array', items: { type: 'string' } },
            includeData: { type: 'boolean' },
            withoutAdmin: { type: 'boolean' },
            apiKey: { type: 'string' }
          }
        },
        annotations: { readOnlyHint: true },
        execute: function (args) {
          return exportLockedOrg(args, { apiKey: args && args.apiKey, transport: 'webmcp' });
        }
      }
    ];
    tools.forEach(function (t) {
      try { ctx.registerTool(t); } catch (_e) { /* ignore */ }
    });
  }

  return Object.freeze({
    registerShell,
    configure,
    reset,
    isAppInstalled,
    listApps,
    openApp,
    closeApp,
    focusApp,
    installApp,
    uninstallApp,
    exportOrg,
    exportLockedOrg,
    handleAppReady,
    handleAppClosed,
    handleAppResult,
    call,
    getOpenAPI
  });
});
