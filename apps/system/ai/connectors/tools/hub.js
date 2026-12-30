/* ==========================================================================
   apps/system/ai/connectors/tools/hub.js
   Browser tool adapter for carn.si hub apps (window.CarnSiHubAI).
   Enforces allowedApps policy and accessProtectedApps permission.
   Zero external dependencies. UMD: window.CarnSiAiToolsHub / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsHub = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function createTools(deps) {
    const getHub = function () {
      return (deps && deps.hubAi) || (root && root.CarnSiHubAI) || null;
    };
    const getProtectedApps = function () {
      return (deps && deps.protectedApps) || (root && root.RCProtectedApps) || null;
    };

    const assertAppAllowed = function (slug, execCtx) {
      const clean = String(slug || '').trim().toLowerCase();
      if (!clean) throw new Error('app slug is required.');
      const eff = execCtx && execCtx.effectivePolicy;
      if (eff && eff.policy && Array.isArray(eff.policy.allowedApps) && eff.policy.allowedApps.length > 0) {
        if (eff.policy.allowedApps.indexOf(clean) === -1) {
          const err = new Error('App "' + clean + '" is not permitted by allowedApps policy.');
          err.code = 'policy_denied';
          throw err;
        }
      }
      const pa = getProtectedApps();
      if (pa && typeof pa.isProtectedApp === 'function' && pa.isProtectedApp(clean)) {
        const hasPerm = eff && eff.permissions && eff.permissions.accessProtectedApps === true;
        if (!hasPerm) {
          const err = new Error('Protected app "' + clean + '" requires accessProtectedApps permission.');
          err.code = 'policy_denied';
          throw err;
        }
      }
      return clean;
    };

    return [
      {
        id: 'hub.list_apps',
        name: 'hub_list_apps',
        isWrite: false,
        description: 'List available applications in the carn.si hub.',
        parameters: {
          type: 'object',
          properties: {}
        },
        execute: async function (_args, execCtx) {
          const hub = getHub();
          if (!hub || typeof hub.listApps !== 'function') throw new Error('CarnSiHubAI is unavailable.');
          const apps = hub.listApps() || [];
          const eff = execCtx && execCtx.effectivePolicy;
          const allowList = (eff && eff.policy && Array.isArray(eff.policy.allowedApps) && eff.policy.allowedApps.length > 0)
            ? new Set(eff.policy.allowedApps)
            : null;
          return apps
            .filter(function (a) { return !allowList || allowList.has(String(a.slug || '').toLowerCase()); })
            .map(function (a) {
              return { slug: a.slug, title: a.title || a.slug, installed: a.installed, aiReady: a.aiReady };
            });
        }
      },
      {
        id: 'hub.open_app',
        name: 'hub_open_app',
        isWrite: false,
        description: 'Open an application window in the carn.si desktop hub.',
        parameters: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string', description: 'Application slug to open.' }
          }
        },
        execute: async function (args, execCtx) {
          const hub = getHub();
          if (!hub || typeof hub.openApp !== 'function') throw new Error('CarnSiHubAI is unavailable.');
          const slug = assertAppAllowed(args && args.slug, execCtx);
          hub.openApp(slug);
          return { opened: true, slug: slug };
        }
      },
      {
        id: 'hub.call_app',
        name: 'hub_call_app',
        isWrite: true,
        description: 'Invoke a client-side AI action on a carn.si hub application.',
        parameters: {
          type: 'object',
          required: ['slug', 'action'],
          properties: {
            slug: { type: 'string', description: 'Target application slug.' },
            action: { type: 'string', description: 'Action name registered by the app.' },
            params: { type: 'object', description: 'Action parameters.' }
          }
        },
        execute: async function (args, execCtx) {
          const hub = getHub();
          if (!hub || typeof hub.call !== 'function') throw new Error('CarnSiHubAI is unavailable.');
          const slug = assertAppAllowed(args && args.slug, execCtx);
          const action = String((args && args.action) || '').trim();
          if (!action) throw new Error('action is required.');
          return hub.call(slug, action, (args && args.params) || {});
        }
      }
    ];
  }

  return { createTools };
});
