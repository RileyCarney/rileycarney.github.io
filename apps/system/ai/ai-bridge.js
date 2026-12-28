/* ==========================================================================
   apps/system/ai/ai-bridge.js
   Unified client-side AI & RPC bridge loaded by individual carn.si apps.
   - Zero external dependencies. UMD: window.CarnSiAI / module.exports
   - Registers actions for in-browser calls, WebMCP (document/navigator.modelContext),
     RiApp relay, and same-origin postMessage RPC from the Hub.
   - Enforces JSON Schema validation, optional API key checks, RCSession auth,
     and write confirmation guardrails.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  let _app = null; // { slug, title, version, protected, ephemeral }
  let _actions = new Map(); // name -> spec
  let _registeredTools = [];
  let _messageListenerBound = false;
  let _overrides = {};

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function reset() {
    _app = null;
    _actions = new Map();
    _registeredTools = [];
    _overrides = {};
  }

  function isOpaqueOrigin() {
    try {
      const loc = root && root.location;
      if (!loc) return true;
      return loc.protocol === 'file:' || !loc.origin || loc.origin === 'null';
    } catch (_e) {
      return true;
    }
  }

  function targetOrigin() {
    return isOpaqueOrigin() ? '*' : root.location.origin;
  }

  function getSession() {
    if (_overrides.session !== undefined) return _overrides.session;
    try {
      if (root && root.RCSession && typeof root.RCSession.isAuthenticated === 'function') {
        return root.RCSession;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (root && root.parent && root.parent !== root && root.parent.RCSession &&
          typeof root.parent.RCSession.isAuthenticated === 'function') {
        return root.parent.RCSession;
      }
    } catch (_e) { /* ignore cross-origin */ }
    try {
      if (root && root.opener && root.opener !== root && root.opener.RCSession &&
          typeof root.opener.RCSession.isAuthenticated === 'function') {
        return root.opener.RCSession;
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function getIamMod() {
    if (_overrides.iam !== undefined) return _overrides.iam;
    const targetRoot = _overrides.env || root;
    if (!targetRoot) return null;
    const candidates = ['self', 'parent', 'opener'];
    for (let i = 0; i < candidates.length; i++) {
      try {
        const win = candidates[i] === 'self' ? targetRoot : targetRoot[candidates[i]];
        if (win && (candidates[i] === 'self' || win !== targetRoot) &&
            win.RCIAM && typeof win.RCIAM.isAppApiAllowed === 'function') {
          return win.RCIAM;
        }
      } catch (_e) { /* ignore cross-origin */ }
    }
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

  function getStorage() {
    if (_overrides.storage !== undefined) return _overrides.storage;
    const targetRoot = _overrides.env || root;
    if (targetRoot) {
      const candidates = ['self', 'parent', 'opener'];
      for (let i = 0; i < candidates.length; i++) {
        try {
          const win = candidates[i] === 'self' ? targetRoot : targetRoot[candidates[i]];
          if (win && (candidates[i] === 'self' || win !== targetRoot) &&
              win.RCSecureStore && win.RCSecureStore.localStorage &&
              typeof win.RCSecureStore.localStorage.getItem === 'function') {
            return win.RCSecureStore.localStorage;
          }
        } catch (_e) { /* ignore cross-origin */ }
      }
    }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (_e) { /* ignore */ }
    return null;
  }

  function isAppInstalled(slug) {
    const s = String(slug || '').trim().toLowerCase();
    if (!s) return false;
    if (typeof _overrides.isInstalled === 'function') {
      return Boolean(_overrides.isInstalled(s));
    }
    const targetRoot = _overrides.env || root;
    try {
      if (targetRoot && targetRoot.parent && targetRoot.parent !== targetRoot &&
          targetRoot.parent.CarnSiHubAI &&
          typeof targetRoot.parent.CarnSiHubAI.isAppInstalled === 'function') {
        return Boolean(targetRoot.parent.CarnSiHubAI.isAppInstalled(s));
      }
    } catch (_e) { /* ignore cross-origin */ }
    const ls = getStorage();
    if (ls && typeof ls.getItem === 'function') {
      try {
        const raw = ls.getItem('carnsi_hidden_apps_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.some(function (item) {
            return typeof item === 'string' && item.trim().toLowerCase() === s;
          })) {
            return false;
          }
        }
      } catch (_e) { /* ignore malformed storage */ }
    }
    return true;
  }

  function getApiKeysMod() {
    if (_overrides.apiKeys !== undefined) return _overrides.apiKeys;
    if (root && root.CarnSiApiKeys) return root.CarnSiApiKeys;
    try {
      if (root && root.parent && root.parent !== root && root.parent.CarnSiApiKeys) {
        return root.parent.CarnSiApiKeys;
      }
    } catch (_e) { /* ignore cross-origin */ }
    return null;
  }

  function getModelContext(env) {
    const e = env || _overrides.env || root;
    const doc = e && e.document;
    const nav = e && e.navigator;
    try {
      if (doc && doc.modelContext && typeof doc.modelContext.registerTool === 'function') {
        return { ctx: doc.modelContext, source: 'document.modelContext' };
      }
    } catch (_e) { /* ignore restricted getter */ }
    try {
      if (nav && nav.modelContext && typeof nav.modelContext.registerTool === 'function') {
        return { ctx: nav.modelContext, source: 'navigator.modelContext' };
      }
    } catch (_e) { /* ignore restricted getter */ }
    return { ctx: null, source: 'none' };
  }

  function toolNameFor(slug, action) {
    const s = String(slug || 'app').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const a = String(action || 'action').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return 'carnsi_' + s + '_' + a;
  }

  function validateValue(val, schema, path) {
    if (!schema || typeof schema !== 'object') return null;
    if (schema.enum && Array.isArray(schema.enum)) {
      if (!schema.enum.includes(val)) {
        return path + ' must be one of: ' + schema.enum.join(', ');
      }
    }
    const t = schema.type;
    if (t === 'string') {
      if (typeof val !== 'string') return path + ' must be a string';
      if (typeof schema.minLength === 'number' && val.length < schema.minLength) {
        return path + ' must have length >= ' + schema.minLength;
      }
      if (typeof schema.maxLength === 'number' && val.length > schema.maxLength) {
        return path + ' must have length <= ' + schema.maxLength;
      }
    } else if (t === 'number') {
      if (typeof val !== 'number' || !Number.isFinite(val)) return path + ' must be a finite number';
      if (typeof schema.minimum === 'number' && val < schema.minimum) return path + ' must be >= ' + schema.minimum;
      if (typeof schema.maximum === 'number' && val > schema.maximum) return path + ' must be <= ' + schema.maximum;
    } else if (t === 'integer') {
      if (typeof val !== 'number' || !Number.isInteger(val)) return path + ' must be an integer';
      if (typeof schema.minimum === 'number' && val < schema.minimum) return path + ' must be >= ' + schema.minimum;
      if (typeof schema.maximum === 'number' && val > schema.maximum) return path + ' must be <= ' + schema.maximum;
    } else if (t === 'boolean') {
      if (typeof val !== 'boolean') return path + ' must be a boolean';
    } else if (t === 'array') {
      if (!Array.isArray(val)) return path + ' must be an array';
    } else if (t === 'object') {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return path + ' must be an object';
    }
    return null;
  }

  function validateParams(params, schema) {
    if (!schema || typeof schema !== 'object') return null;
    const obj = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
    if (Array.isArray(schema.required)) {
      for (let i = 0; i < schema.required.length; i++) {
        const key = schema.required[i];
        if (obj[key] === undefined || obj[key] === null) {
          return 'Missing required parameter: ' + key;
        }
      }
    }
    if (schema.properties && typeof schema.properties === 'object') {
      const keys = Object.keys(schema.properties);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (obj[k] !== undefined) {
          const err = validateValue(obj[k], schema.properties[k], k);
          if (err) return err;
        }
      }
    }
    return null;
  }

  function listActions() {
    const out = [];
    _actions.forEach(function (spec, name) {
      out.push({
        name: name,
        description: spec.description,
        readOnly: spec.readOnly,
        requiresAuth: spec.requiresAuth,
        requiresConfirmation: spec.requiresConfirmation,
        inputSchema: spec.inputSchema,
        webMcpTool: _app ? toolNameFor(_app.slug, name) : name
      });
    });
    return out;
  }

  function getOpenAPIUrl() {
    if (!_app) return '/openapi.json';
    return '/apps/' + _app.slug + '/openapi.json';
  }

  function describe() {
    if (!_app) return null;
    return {
      slug: _app.slug,
      title: _app.title,
      version: _app.version,
      protected: _app.protected,
      ephemeral: _app.ephemeral,
      openApiUrl: getOpenAPIUrl(),
      llmsTxtUrl: '/apps/' + _app.slug + '/llms.txt',
      actions: listActions()
    };
  }

  function makeEnvelopeError(action, code, message, transport, startMs) {
    return {
      ok: false,
      app: _app ? _app.slug : '',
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

  async function call(action, params, opts) {
    const startMs = Date.now();
    const options = opts && typeof opts === 'object' ? opts : {};
    const transport = options.transport || 'client-bridge';
    const name = String(action || '');
    const spec = _actions.get(name);
    if (!_app || !spec) {
      return makeEnvelopeError(name, 'NOT_FOUND', 'Unknown action: ' + name, transport, startMs);
    }

    if (!isAppInstalled(_app.slug)) {
      return makeEnvelopeError(
        name,
        'APP_NOT_INSTALLED',
        'App "' + _app.slug + '" is not installed.',
        transport,
        startMs
      );
    }

    const safeParams = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
    const validationErr = validateParams(safeParams, spec.inputSchema);
    if (validationErr) {
      return makeEnvelopeError(name, 'INVALID_PARAMS', validationErr, transport, startMs);
    }

    const iam = getIamMod();
    const session = getSession();
    const currentUser = (session && typeof session.getCurrentUser === 'function') ? session.getCurrentUser() : null;
    if (iam && currentUser && currentUser.username) {
      const apiPolicy = iam.isAppApiAllowed(currentUser.username, _app.slug, { readOnly: spec.readOnly });
      if (apiPolicy && apiPolicy.allowed === false) {
        return makeEnvelopeError(
          name,
          'FORBIDDEN_BY_ORG_POLICY',
          apiPolicy.reason || ('API access for app "' + _app.slug + '" is disabled by your organization.'),
          transport,
          startMs
        );
      }
    }

    if (options.apiKey !== undefined && options.apiKey !== null) {
      const keysApi = getApiKeysMod();
      if (!keysApi || typeof keysApi.verifyKey !== 'function') {
        return makeEnvelopeError(name, 'INTERNAL_ERROR', 'API key verification module is unavailable.', transport, startMs);
      }
      const verification = await keysApi.verifyKey(options.apiKey, {
        slug: _app.slug,
        readOnly: spec.readOnly
      });
      if (!verification.ok) {
        return makeEnvelopeError(name, verification.code || 'INVALID_API_KEY', verification.message || 'Invalid API key.', transport, startMs);
      }
    }

    if (spec.requiresAuth && !isAuthenticated()) {
      return makeEnvelopeError(name, 'AUTH_REQUIRED', 'Sign in to access protected app data.', transport, startMs);
    }

    if (!spec.readOnly && spec.requiresConfirmation && safeParams.confirm !== true && !options.confirmed) {
      return makeEnvelopeError(
        name,
        'CONFIRMATION_REQUIRED',
        'Mutating action "' + name + '" requires confirm: true.',
        transport,
        startMs
      );
    }

    try {
      const data = await spec.handler(safeParams, { transport: transport });
      return {
        ok: true,
        app: _app.slug,
        action: name,
        data: data,
        meta: {
          durationMs: Math.max(0, Date.now() - startMs),
          transport: transport
        }
      };
    } catch (err) {
      const code = (err && typeof err.code === 'string' && err.code) ? err.code : 'INTERNAL_ERROR';
      const message = err && err.message ? err.message : String(err);
      return makeEnvelopeError(name, code, message, transport, startMs);
    }
  }

  function registerWithWebMcp() {
    const found = getModelContext();
    if (!found.ctx || !_app) return [];
    const registered = [];
    _actions.forEach(function (spec, name) {
      const toolName = toolNameFor(_app.slug, name);
      try {
        found.ctx.registerTool({
          name: toolName,
          description: spec.description || ('Run ' + name + ' on ' + _app.title),
          inputSchema: spec.inputSchema || { type: 'object', properties: {} },
          annotations: {
            readOnlyHint: spec.readOnly
          },
          execute: function (args) {
            return call(name, args, { transport: 'webmcp' });
          }
        });
        registered.push(toolName);
      } catch (_e) { /* ignore host rejection */ }
    });
    _registeredTools = registered;
    return registered;
  }

  function relayToRiApp() {
    const ri = root && root.RiApp;
    if (!ri || typeof ri.register !== 'function') return;
    const map = {};
    _actions.forEach(function (spec, name) {
      map[name] = {
        write: !spec.readOnly,
        description: spec.description || '',
        handler: async function (args) {
          const res = await call(name, args || {}, { transport: 'postmessage' });
          if (!res.ok) {
            const err = new Error((res.error && res.error.message) || 'Action failed');
            err.code = (res.error && res.error.code) || 'INTERNAL_ERROR';
            throw err;
          }
          return res.data;
        }
      };
    });
    try {
      ri.register(map);
    } catch (_e) { /* ignore */ }
  }

  function announceReady() {
    if (!root || !root.parent || root.parent === root || !_app) return;
    try {
      root.parent.postMessage({
        type: 'carnsi:ai-ready',
        slug: _app.slug,
        title: _app.title,
        actions: listActions()
      }, targetOrigin());
    } catch (_e) { /* ignore */ }
  }

  function installMessageListener() {
    if (_messageListenerBound || !root || typeof root.addEventListener !== 'function') return;
    _messageListenerBound = true;
    root.addEventListener('message', async function (ev) {
      if (root.parent && ev.source !== root.parent) return;
      if (!isOpaqueOrigin() && ev.origin !== root.location.origin) return;
      const data = ev.data;
      if (!data || data.type !== 'carnsi:ai-call') return;
      const id = typeof data.id === 'string' ? data.id : '';
      const envelope = await call(data.action, data.params, {
        transport: 'postmessage',
        apiKey: data.apiKey
      });
      if (ev.source && typeof ev.source.postMessage === 'function') {
        try {
          ev.source.postMessage(Object.assign({
            type: 'carnsi:ai-result',
            id: id
          }, envelope), targetOrigin());
        } catch (_e) { /* ignore */ }
      }
    });
  }

  function openApiKeyUI() {
    if (!root || !root.CarnSiApiKeysUI || !_app) return;
    root.CarnSiApiKeysUI.openDrawer({
      slug: _app.slug,
      title: _app.title,
      actions: listActions()
    });
  }

  function parseUrlParams() {
    const out = {};
    try {
      const search = root && root.location && root.location.search;
      if (!search) return out;
      const sp = new URLSearchParams(search);
      sp.forEach(function (v, k) {
        out[k] = v;
      });
    } catch (_e) { /* ignore */ }
    return out;
  }

  function registerApp(def) {
    if (!def || typeof def !== 'object' || !def.slug) {
      throw new Error('CarnSiAI.registerApp requires a slug.');
    }
    _app = {
      slug: String(def.slug).trim().toLowerCase(),
      title: String(def.title || def.slug),
      version: String(def.version || '1.0.0'),
      protected: Boolean(def.protected),
      ephemeral: Boolean(def.ephemeral)
    };
    _actions = new Map();
    const rawActions = def.actions && typeof def.actions === 'object' ? def.actions : {};
    Object.keys(rawActions).forEach(function (name) {
      const raw = rawActions[name];
      if (!raw || typeof raw.handler !== 'function') return;
      const readOnly = raw.readOnly !== undefined ? Boolean(raw.readOnly) : true;
      _actions.set(name, {
        description: String(raw.description || ''),
        readOnly: readOnly,
        requiresAuth: raw.requiresAuth !== undefined ? Boolean(raw.requiresAuth) : _app.protected,
        requiresConfirmation: raw.requiresConfirmation !== undefined ? Boolean(raw.requiresConfirmation) : !readOnly,
        inputSchema: raw.inputSchema || { type: 'object', properties: {} },
        handler: raw.handler
      });
    });

    installMessageListener();
    if (def.relayToRi !== false) relayToRiApp();
    registerWithWebMcp();
    announceReady();

    if (def.mountUI !== false && typeof document !== 'undefined' && root && root.CarnSiApiKeysUI &&
        typeof root.CarnSiApiKeysUI.mountFloatingTrigger === 'function') {
      root.CarnSiApiKeysUI.mountFloatingTrigger({
        slug: _app.slug,
        title: _app.title,
        getActions: listActions
      });
    }

    return describe();
  }

  return Object.freeze({
    configure,
    reset,
    registerApp,
    describe,
    listActions,
    getOpenAPIUrl,
    getRegisteredWebMcpTools: function () { return _registeredTools.slice(); },
    isAppInstalled,
    call,
    openApiKeyUI,
    parseUrlParams
  });
});
