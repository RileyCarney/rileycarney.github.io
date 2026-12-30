/* ==========================================================================
   apps/system/ai/connectors/policy.js
   Live policy evaluator for third-party AI connectors and browser tools.
   - Default deny when session is locked, unauthenticated, or guest.
   - Reads RCIAM org + group effective policy live on every call.
   - User-level preferences may ONLY narrow the resolved org+group policy.
   - Emits policy-change notifications on carnsi:iam-changed so active runs abort.
   Zero external dependencies. UMD: window.CarnSiAiPolicy / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiPolicy = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const NARROWING_STORAGE_KEY = 'carnsi_ai_user_narrowing_v1';
  const APPROVAL_RANK = Object.freeze({ never: 0, writes: 1, always: 2 });

  let _overrides = {};
  let _listeners = new Set();
  let _iamListenerBound = false;

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
    bindIamEvents();
  }

  function resetConfig() {
    _overrides = {};
    _listeners.clear();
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

  function getIam() { return getMod('iam', 'RCIAM'); }
  function getSession() { return getMod('session', 'RCSession'); }
  function getSecureStore() { return getMod('secureStore', 'RCSecureStore'); }
  function getHubLog() { return getMod('log', 'CarnSiHubLog'); }

  function bindIamEvents() {
    if (_iamListenerBound) return;
    if (!root || typeof root.addEventListener !== 'function') return;
    _iamListenerBound = true;
    root.addEventListener('carnsi:iam-changed', function (ev) {
      notifyChange(ev && ev.detail ? ev.detail : { reason: 'iam-changed' });
    });
    root.addEventListener('carnsi:auth-changed', function (ev) {
      notifyChange(ev && ev.detail ? ev.detail : { reason: 'auth-changed' });
    });
  }

  function notifyChange(detail) {
    _listeners.forEach(function (fn) {
      try {
        fn(detail || {});
      } catch (_e) { /* ignore listener errors */ }
    });
  }

  function onPolicyChange(listener) {
    if (typeof listener !== 'function') return function () {};
    bindIamEvents();
    _listeners.add(listener);
    return function () {
      _listeners.delete(listener);
    };
  }

  function getSessionState() {
    const s = getSession();
    const store = getSecureStore();
    if (!s || typeof s.isAuthenticated !== 'function') {
      return { unlocked: false, isGuest: true, username: null, user: null, orgId: null, reason: 'No active session.' };
    }
    let authed = false;
    try { authed = Boolean(s.isAuthenticated()); } catch (_e) { authed = false; }
    if (!authed) {
      return { unlocked: false, isGuest: true, username: null, user: null, orgId: null, reason: 'Session is locked or signed out.' };
    }
    if (store && typeof store.isUnlocked === 'function' && !store.isUnlocked()) {
      return { unlocked: false, isGuest: true, username: null, user: null, orgId: null, reason: 'Encrypted storage is locked.' };
    }
    const user = (typeof s.getCurrentUser === 'function') ? s.getCurrentUser() : null;
    const username = user && (user.username || user.name) ? String(user.username || user.name) : null;
    if (!username) {
      return { unlocked: false, isGuest: true, username: null, user: null, orgId: null, reason: 'Guest session cannot use AI connectors.' };
    }
    const iam = getIam();
    let orgId = null;
    if (iam && typeof iam.getEffectiveContext === 'function') {
      try {
        const eff = iam.getEffectiveContext(username, _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined);
        if (eff && eff.org && eff.org.id) orgId = eff.org.id;
      } catch (_e) { /* ignore */ }
    }
    return { unlocked: true, isGuest: false, username: username, user: user, orgId: orgId, reason: '' };
  }

  function getStoreLs(store) {
    if (store && store.localStorage && typeof store.localStorage.getItem === 'function') {
      return store.localStorage;
    }
    return store;
  }

  function readStorageItem(key) {
    const store = getSecureStore();
    const ls = getStoreLs(store);
    if (ls && typeof ls.getItem === 'function') {
      return ls.getItem(key);
    }
    if (root && root.localStorage && typeof root.localStorage.getItem === 'function') {
      return root.localStorage.getItem(key);
    }
    return null;
  }

  function writeStorageItem(key, val) {
    const store = getSecureStore();
    const ls = getStoreLs(store);
    if (ls && typeof ls.setItem === 'function') {
      ls.setItem(key, val);
      return;
    }
    if (root && root.localStorage && typeof root.localStorage.setItem === 'function') {
      root.localStorage.setItem(key, val);
    }
  }

  function getUserNarrowing() {
    const st = getSessionState();
    if (!st.unlocked) return {};
    try {
      const raw = readStorageItem(NARROWING_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function setUserNarrowing(patch) {
    const st = getSessionState();
    if (!st.unlocked) throw new Error('Session must be unlocked to update AI preferences.');
    const cur = getUserNarrowing();
    const src = (patch && typeof patch === 'object') ? patch : {};
    const next = Object.assign({}, cur);
    const fields = ['allowedProviders', 'allowedTools', 'allowedApps', 'requireApproval', 'allowUserOwnedKeys'];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!Object.prototype.hasOwnProperty.call(src, f)) continue;
      if (src[f] === null || src[f] === undefined) {
        delete next[f];
      } else {
        next[f] = src[f];
      }
    }
    writeStorageItem(NARROWING_STORAGE_KEY, JSON.stringify(next));
    notifyChange({ reason: 'user-narrowing' });
    return next;
  }

  function applyNarrowing(resolved, narrowing) {
    const n = (narrowing && typeof narrowing === 'object') ? narrowing : {};
    const policy = {
      allowedProviders: resolved.policy.allowedProviders.slice(),
      allowUserOwnedKeys: Boolean(resolved.policy.allowUserOwnedKeys),
      allowedTools: resolved.policy.allowedTools.slice(),
      requireApproval: resolved.policy.requireApproval || 'writes',
      allowedApps: resolved.policy.allowedApps.slice()
    };
    const source = Object.assign({}, resolved.source);

    if (Array.isArray(n.allowedProviders)) {
      const allowSet = new Set(n.allowedProviders.map(function (x) { return String(x).trim().toLowerCase(); }));
      const next = policy.allowedProviders.filter(function (p) { return allowSet.has(p); });
      if (next.length !== policy.allowedProviders.length) source.allowedProviders = source.allowedProviders + '+user-narrow';
      policy.allowedProviders = next;
    }

    if (Array.isArray(n.allowedTools)) {
      const allowSet = new Set(n.allowedTools.map(function (x) { return String(x).trim(); }));
      const next = policy.allowedTools.filter(function (t) { return allowSet.has(t); });
      if (next.length !== policy.allowedTools.length) source.allowedTools = source.allowedTools + '+user-narrow';
      policy.allowedTools = next;
    }

    if (Array.isArray(n.allowedApps)) {
      const userSet = new Set(n.allowedApps.map(function (x) { return String(x).trim().toLowerCase(); }).filter(Boolean));
      if (policy.allowedApps.length === 0) {
        policy.allowedApps = Array.from(userSet);
      } else {
        policy.allowedApps = policy.allowedApps.filter(function (a) { return userSet.has(a); });
      }
      source.allowedApps = source.allowedApps + '+user-narrow';
    }

    if (typeof n.requireApproval === 'string' && APPROVAL_RANK[n.requireApproval] !== undefined) {
      const curRank = APPROVAL_RANK[policy.requireApproval] !== undefined ? APPROVAL_RANK[policy.requireApproval] : 1;
      if (APPROVAL_RANK[n.requireApproval] > curRank) {
        policy.requireApproval = n.requireApproval;
        source.requireApproval = source.requireApproval + '+user-narrow';
      }
    }

    if (n.allowUserOwnedKeys === false && policy.allowUserOwnedKeys !== false) {
      policy.allowUserOwnedKeys = false;
      source.allowUserOwnedKeys = source.allowUserOwnedKeys + '+user-narrow';
    }

    return Object.assign({}, resolved, { policy: policy, source: source });
  }

  function getEffectivePolicy(ctx) {
    const st = getSessionState();
    const denyAll = function (reason) {
      return {
        allowed: false,
        canUseTools: false,
        reason: reason,
        orgId: st.orgId,
        username: st.username,
        role: st.isGuest ? 'guest' : null,
        groups: [],
        policy: {
          allowedProviders: [],
          allowUserOwnedKeys: false,
          allowedTools: [],
          requireApproval: 'always',
          allowedApps: []
        },
        source: {
          allowedProviders: 'default-deny',
          allowUserOwnedKeys: 'default-deny',
          allowedTools: 'default-deny',
          requireApproval: 'default-deny',
          allowedApps: 'default-deny'
        }
      };
    };

    if (!st.unlocked) return denyAll(st.reason);
    const iam = getIam();
    if (!iam || typeof iam.resolveAiPolicy !== 'function') {
      return denyAll('IAM policy engine is unavailable (default deny).');
    }

    const subject = (ctx && ctx.serviceAccountId) ? { serviceAccountId: ctx.serviceAccountId } : st.username;
    const orgId = (ctx && ctx.orgId) || st.orgId;
    if (!orgId) {
      // No org on this device: default deny unless standalone non-org user is not allowed by plan
      // Plan: default deny, guests and locked sessions always denied.
      return denyAll('No organization AI policy configured for this user.');
    }

    const iamOpts = _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined;
    const resolved = iam.resolveAiPolicy(orgId, subject, iamOpts);
    const narrowed = applyNarrowing(resolved, getUserNarrowing());
    return Object.assign({}, narrowed, {
      orgId: orgId,
      username: st.username,
      reason: narrowed.allowed ? '' : 'AI Connectors permission (useAiConnectors) is denied.'
    });
  }

  function logDecision(msg) {
    const log = getHubLog();
    if (log && typeof log.append === 'function') {
      try { log.append(msg); } catch (_e) { /* ignore */ }
    }
  }

  function can(action, ctx) {
    const context = (ctx && typeof ctx === 'object') ? ctx : {};
    const st = getSessionState();
    if (!st.unlocked) {
      return { allowed: false, reason: st.reason, source: 'session-locked' };
    }
    const iam = getIam();
    if (!iam) {
      return { allowed: false, reason: 'IAM is unavailable (default deny).', source: 'default-deny' };
    }
    const orgId = context.orgId || st.orgId;
    const subject = context.serviceAccountId ? { serviceAccountId: context.serviceAccountId } : st.username;
    const iamOpts = _overrides.rawStorage ? { rawStorage: _overrides.rawStorage } : undefined;
    const eff = getEffectivePolicy(context);

    if (action === 'manage_keys') {
      if (!eff.allowed) {
        return { allowed: false, reason: eff.reason, source: 'permission:useAiConnectors' };
      }
      if (!eff.policy.allowUserOwnedKeys) {
        return { allowed: false, reason: 'User-owned provider keys are disabled by policy.', source: eff.source.allowUserOwnedKeys };
      }
      if (context.providerId) {
        const prov = String(context.providerId).trim().toLowerCase();
        if (eff.policy.allowedProviders.indexOf(prov) === -1) {
          return { allowed: false, reason: 'Provider "' + prov + '" is disabled by policy.', source: eff.source.allowedProviders };
        }
      }
      return { allowed: true, reason: '', source: eff.source.allowUserOwnedKeys, effective: eff };
    }

    if (action === 'use_provider') {
      const prov = String(context.providerId || '').trim().toLowerCase();
      if (!orgId) {
        return { allowed: false, reason: 'No organization AI policy configured for this user.', source: 'default-deny' };
      }
      const iamRes = iam.canUseAi(orgId, subject, prov, iamOpts);
      if (!iamRes.allowed) {
        logDecision('AI policy denial: user=' + st.username + ' provider=' + prov + ' source=' + iamRes.source);
        return { allowed: false, reason: iamRes.reason, source: iamRes.source, effective: eff };
      }
      if (eff.policy.allowedProviders.indexOf(prov) === -1) {
        return { allowed: false, reason: 'Provider "' + prov + '" is disabled by user preference.', source: eff.source.allowedProviders, effective: eff };
      }
      if (!eff.policy.allowUserOwnedKeys) {
        return { allowed: false, reason: 'User-owned provider keys are disabled by policy.', source: eff.source.allowUserOwnedKeys, effective: eff };
      }
      return { allowed: true, reason: '', source: eff.source.allowedProviders, effective: eff };
    }

    if (action === 'use_tool') {
      const toolId = String(context.toolId || '').trim();
      if (!orgId) {
        return { allowed: false, reason: 'No organization AI policy configured for this user.', source: 'default-deny' };
      }
      const iamRes = iam.canUseAiTool(orgId, subject, toolId, context, iamOpts);
      if (!iamRes.allowed) {
        logDecision('AI tool policy denial: user=' + st.username + ' tool=' + toolId + ' source=' + iamRes.source);
        return { allowed: false, reason: iamRes.reason, source: iamRes.source, effective: eff };
      }
      if (eff.policy.allowedTools.indexOf(toolId) === -1) {
        return { allowed: false, reason: 'Tool "' + toolId + '" is disabled by user preference.', source: eff.source.allowedTools, effective: eff };
      }
      if ((toolId === 'hub.call_app' || toolId === 'hub.open_app') && context.appSlug) {
        const slug = String(context.appSlug).trim().toLowerCase();
        if (eff.policy.allowedApps.length > 0 && eff.policy.allowedApps.indexOf(slug) === -1) {
          return { allowed: false, reason: 'App "' + slug + '" is excluded by user/org allowedApps.', source: eff.source.allowedApps, effective: eff };
        }
      }
      return {
        allowed: true,
        reason: '',
        requireApproval: eff.policy.requireApproval,
        source: eff.source.allowedTools,
        effective: eff
      };
    }

    return { allowed: false, reason: 'Unknown policy action: ' + action, source: 'default-deny' };
  }

  bindIamEvents();

  return {
    NARROWING_STORAGE_KEY,
    configure,
    resetConfig,
    getSessionState,
    getUserNarrowing,
    setUserNarrowing,
    getEffectivePolicy,
    can,
    canUseProvider: function (providerId, ctx) { return can('use_provider', Object.assign({}, ctx, { providerId: providerId })); },
    canUseTool: function (toolId, ctx) { return can('use_tool', Object.assign({}, ctx, { toolId: toolId })); },
    onPolicyChange
  };
});
