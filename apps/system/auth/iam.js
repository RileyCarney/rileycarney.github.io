/* ==========================================================================
   apps/system/auth/iam.js
   Identity and Access Permissions: device organizations, roles
   (administrator, member, guest), admin-controlled per-user permissions,
   and irreversible device org lock (cleared only by full instance reset).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const pa = (root && root.RCProtectedApps) || (typeof require === 'function' ? require('./protected-apps.js') : null);
  const rcc = (root && root.RCCrypto) || (typeof require === 'function' ? (() => {
    try { return require('../crypto/rccrypto.js'); } catch (_e) { return null; }
  })() : null);
  const vc = (root && root.RCVaultCore) || (typeof require === 'function' ? (() => {
    try { return require('../crypto/vault-core.js'); } catch (_e) { return null; }
  })() : null);
  if (!pa) {
    throw new Error('RCProtectedApps must load before iam.js');
  }
  const api = factory(pa, rcc, vc, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCIAM = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (RCProtectedApps, RCCrypto, RCVaultCore, root) {
  'use strict';

  const IAM_REGISTRY_KEY = RCProtectedApps.IAM_REGISTRY_KEY || 'carnsi_iam_v1';
  const PROFILE_REGISTRY_KEY = RCProtectedApps.PROFILE_REGISTRY_KEY || 'carnsi_profiles_v1';
  const REGISTRY_VERSION = 1;
  const ORG_BUNDLE_FORMAT = 'carnsi-org-v1';
  const ORG_BUNDLE_VERSION = 1;
  const MAX_ORG_BUNDLE_BYTES = 50 * 1024 * 1024;
  const USERNAME_RE = /^[A-Za-z0-9._-]{3,32}$/;
  const USER_ID_RE = /^[0-9a-f]{16}$/i;
  const MIN_ORG_NAME_LEN = 2;
  const MAX_ORG_NAME_LEN = 48;
  const MIN_GROUP_NAME_LEN = 2;
  const MAX_GROUP_NAME_LEN = 48;
  const MIN_SERVICE_ACCOUNT_NAME_LEN = 2;
  const MAX_SERVICE_ACCOUNT_NAME_LEN = 48;
  const MAX_SERVICE_ACCOUNT_DESC_LEN = 160;
  const MIN_ROLE_NAME_LEN = 2;
  const MAX_ROLE_NAME_LEN = 32;
  const MAX_ROLE_ICON_LEN = 128 * 1024;
  const ROLE_ICON_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
  const ADMIN_ROLE_KEY = 'administrator';
  const RESET_CONFIRM_PHRASE = 'DELETE ALL MY DATA';

  const ROLES = Object.freeze(['administrator', 'member', 'guest']);
  const ROLE_SET = new Set(ROLES);

  const PERMISSION_KEYS = Object.freeze([
    'manageOrg',
    'manageSettings',
    'accessProtectedApps',
    'installApps',
    'exportProfiles',
    'exportSite',
    'useAiConnectors',
    'aiTools'
  ]);

  const GROUP_PERMISSION_KEYS = Object.freeze([
    'manageSettings',
    'accessProtectedApps',
    'installApps',
    'exportProfiles',
    'exportSite',
    'useAiConnectors',
    'aiTools'
  ]);
  const GROUP_PERMISSION_SET = new Set(GROUP_PERMISSION_KEYS);

  const PERMISSION_LABELS = Object.freeze({
    manageOrg: 'Manage Organization',
    manageSettings: 'Manage Settings',
    accessProtectedApps: 'Protected Apps',
    installApps: 'Install Apps',
    exportProfiles: 'Export / Delete Profile',
    exportSite: 'Export Site',
    useAiConnectors: 'AI Connectors',
    aiTools: 'AI Tool Access'
  });

  const ROLE_DEFAULTS = Object.freeze({
    administrator: Object.freeze({
      manageOrg: true,
      manageSettings: true,
      accessProtectedApps: true,
      installApps: true,
      exportProfiles: true,
      exportSite: true,
      useAiConnectors: true,
      aiTools: true
    }),
    member: Object.freeze({
      manageOrg: false,
      manageSettings: true,
      accessProtectedApps: true,
      installApps: false,
      exportProfiles: true,
      exportSite: true,
      useAiConnectors: false,
      aiTools: false
    }),
    guest: Object.freeze({
      manageOrg: false,
      manageSettings: false,
      accessProtectedApps: false,
      installApps: false,
      exportProfiles: false,
      exportSite: false,
      useAiConnectors: false,
      aiTools: false
    })
  });

  const AI_PROVIDERS = Object.freeze(['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot']);
  const AI_PROVIDER_SET = new Set(AI_PROVIDERS);
  const AI_TOOLS = Object.freeze([
    'fs.virtual.list',
    'fs.virtual.read',
    'fs.virtual.write',
    'fs.drive.list',
    'fs.drive.read',
    'fs.drive.write',
    'fs.picker.read',
    'fs.picker.write',
    'shell.exec',
    'hub.list_apps',
    'hub.open_app',
    'hub.call_app'
  ]);
  const AI_TOOL_SET = new Set(AI_TOOLS);
  const AI_DEFAULT_TOOLS = Object.freeze([
    'fs.virtual.list',
    'fs.virtual.read',
    'fs.virtual.write',
    'fs.picker.read',
    'shell.exec',
    'hub.list_apps',
    'hub.open_app',
    'hub.call_app'
  ]);
  const AI_APPROVAL_MODES = Object.freeze(['always', 'writes', 'never']);
  const AI_APPROVAL_SET = new Set(AI_APPROVAL_MODES);
  const AI_APPROVAL_RANK = Object.freeze({ never: 0, writes: 1, always: 2 });

  function normalizeAiList(arr, allowedSet, lowercase) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    for (let i = 0; i < arr.length; i++) {
      const raw = typeof arr[i] === 'string' ? arr[i].trim() : '';
      const val = lowercase ? raw.toLowerCase() : raw;
      if (!val) continue;
      if (allowedSet && !allowedSet.has(val)) continue;
      seen.add(val);
    }
    return Array.from(seen);
  }

  function sanitizeArchivePassphraseVerifier(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const salt = typeof raw.salt === 'string' ? raw.salt.trim() : '';
    const hash = typeof raw.hash === 'string' ? raw.hash.trim() : '';
    if (!salt || !hash || salt.length > 128 || hash.length > 256) return null;
    return {
      salt: salt,
      hash: hash,
      setAt: typeof raw.setAt === 'string' ? raw.setAt : null
    };
  }

  function defaultOrgAiPolicy() {
    return {
      allowedProviders: AI_PROVIDERS.slice(),
      allowUserOwnedKeys: true,
      allowedTools: AI_DEFAULT_TOOLS.slice(),
      requireApproval: 'writes',
      allowedApps: [],
      archiveEncryptDefault: true,
      archivePlainOptOut: false,
      archivePassphraseVerifier: null
    };
  }

  function sanitizeOrgAiPolicy(raw) {
    const def = defaultOrgAiPolicy();
    if (!raw || typeof raw !== 'object') return def;
    const allowedProviders = raw.allowedProviders !== undefined
      ? normalizeAiList(raw.allowedProviders, AI_PROVIDER_SET, true)
      : def.allowedProviders;
    const allowUserOwnedKeys = raw.allowUserOwnedKeys !== undefined
      ? Boolean(raw.allowUserOwnedKeys)
      : def.allowUserOwnedKeys;
    const allowedTools = raw.allowedTools !== undefined
      ? normalizeAiList(raw.allowedTools, AI_TOOL_SET, false)
      : def.allowedTools;
    const requireApproval = (typeof raw.requireApproval === 'string' && AI_APPROVAL_SET.has(raw.requireApproval))
      ? raw.requireApproval
      : def.requireApproval;
    const allowedApps = raw.allowedApps !== undefined
      ? normalizeAiList(raw.allowedApps, null, true)
      : def.allowedApps;
    const archiveEncryptDefault = raw.archiveEncryptDefault !== undefined
      ? Boolean(raw.archiveEncryptDefault)
      : def.archiveEncryptDefault;
    const archivePlainOptOut = raw.archivePlainOptOut !== undefined
      ? Boolean(raw.archivePlainOptOut)
      : def.archivePlainOptOut;
    const archivePassphraseVerifier = raw.archivePassphraseVerifier !== undefined
      ? sanitizeArchivePassphraseVerifier(raw.archivePassphraseVerifier)
      : def.archivePassphraseVerifier;
    return {
      allowedProviders: allowedProviders,
      allowUserOwnedKeys: allowUserOwnedKeys,
      allowedTools: allowedTools,
      requireApproval: requireApproval,
      allowedApps: allowedApps,
      archiveEncryptDefault: archiveEncryptDefault,
      archivePlainOptOut: archivePlainOptOut,
      archivePassphraseVerifier: archivePassphraseVerifier
    };
  }

  function cloneOrgAiPolicy(raw) {
    const p = sanitizeOrgAiPolicy(raw);
    return {
      allowedProviders: p.allowedProviders.slice(),
      allowUserOwnedKeys: p.allowUserOwnedKeys,
      allowedTools: p.allowedTools.slice(),
      requireApproval: p.requireApproval,
      allowedApps: p.allowedApps.slice(),
      archiveEncryptDefault: p.archiveEncryptDefault,
      archivePlainOptOut: p.archivePlainOptOut,
      archivePassphraseVerifier: p.archivePassphraseVerifier
        ? {
            salt: p.archivePassphraseVerifier.salt,
            hash: p.archivePassphraseVerifier.hash,
            setAt: p.archivePassphraseVerifier.setAt || null
          }
        : null
    };
  }

  function sanitizeGroupAiPolicy(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    let hasAny = false;
    if (Array.isArray(raw.allowedProviders)) {
      out.allowedProviders = normalizeAiList(raw.allowedProviders, AI_PROVIDER_SET, true);
      hasAny = true;
    }
    if (typeof raw.allowUserOwnedKeys === 'boolean') {
      out.allowUserOwnedKeys = raw.allowUserOwnedKeys;
      hasAny = true;
    }
    if (Array.isArray(raw.allowedTools)) {
      out.allowedTools = normalizeAiList(raw.allowedTools, AI_TOOL_SET, false);
      hasAny = true;
    }
    if (typeof raw.requireApproval === 'string' && AI_APPROVAL_SET.has(raw.requireApproval)) {
      out.requireApproval = raw.requireApproval;
      hasAny = true;
    }
    if (Array.isArray(raw.allowedApps)) {
      out.allowedApps = normalizeAiList(raw.allowedApps, null, true);
      hasAny = true;
    }
    return hasAny ? out : null;
  }

  function cloneGroupAiPolicy(raw) {
    const clean = sanitizeGroupAiPolicy(raw);
    if (!clean) return null;
    const out = {};
    if (clean.allowedProviders !== undefined) out.allowedProviders = clean.allowedProviders.slice();
    if (clean.allowUserOwnedKeys !== undefined) out.allowUserOwnedKeys = clean.allowUserOwnedKeys;
    if (clean.allowedTools !== undefined) out.allowedTools = clean.allowedTools.slice();
    if (clean.requireApproval !== undefined) out.requireApproval = clean.requireApproval;
    if (clean.allowedApps !== undefined) out.allowedApps = clean.allowedApps.slice();
    return out;
  }

  function normalizeSiteVersionId(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed === 'main' || trimmed === 'latest') return 'latest';
    const m = trimmed.match(/^v(\d+)\.(\d+)\.0$/);
    if (!m) return null;
    const major = parseInt(m[1], 10);
    const minor = parseInt(m[2], 10);
    if (major === 0 && minor === 0) return null;
    return trimmed;
  }

  function isMinorSiteVersionId(id) {
    return typeof id === 'string' && /^v(\d+)\.([1-9]\d*)\.0$/.test(id);
  }

  function compareSiteVersionIds(a, b) {
    if (a === 'latest' && b !== 'latest') return -1;
    if (b === 'latest' && a !== 'latest') return 1;
    const ma = String(a || '').match(/^v(\d+)\.(\d+)\.0$/);
    const mb = String(b || '').match(/^v(\d+)\.(\d+)\.0$/);
    const aMaj = ma ? parseInt(ma[1], 10) : -1;
    const bMaj = mb ? parseInt(mb[1], 10) : -1;
    if (bMaj !== aMaj) return bMaj - aMaj;
    const aMin = ma ? parseInt(ma[2], 10) : -1;
    const bMin = mb ? parseInt(mb[2], 10) : -1;
    return bMin - aMin;
  }

  function defaultSiteVersionPolicy() {
    return {
      mode: 'all',
      allowMinor: true,
      allowedVersions: [],
      deniedVersions: []
    };
  }

  function sanitizeSiteVersionPolicy(raw) {
    if (!raw || typeof raw !== 'object') return defaultSiteVersionPolicy();
    const mode = raw.mode === 'allowlist' ? 'allowlist' : 'all';
    const allowMinor = raw.allowMinor !== false;
    const normList = function (arr) {
      if (!Array.isArray(arr)) return [];
      const seen = new Set();
      for (let i = 0; i < arr.length; i++) {
        const id = normalizeSiteVersionId(arr[i]);
        if (id) seen.add(id);
      }
      return Array.from(seen).sort(compareSiteVersionIds);
    };
    return {
      mode: mode,
      allowMinor: allowMinor,
      allowedVersions: normList(raw.allowedVersions),
      deniedVersions: normList(raw.deniedVersions)
    };
  }

  function cloneSiteVersionPolicy(raw) {
    const p = sanitizeSiteVersionPolicy(raw);
    return {
      mode: p.mode,
      allowMinor: p.allowMinor,
      allowedVersions: p.allowedVersions.slice(),
      deniedVersions: p.deniedVersions.slice()
    };
  }

  function hasUnsafeKeys(obj) {
    if (RCCrypto && typeof RCCrypto.hasUnsafeKeys === 'function') {
      return RCCrypto.hasUnsafeKeys(obj);
    }
    const stack = [obj];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      const keys = Object.keys(cur);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return true;
        if (cur[k] && typeof cur[k] === 'object') stack.push(cur[k]);
      }
    }
    return false;
  }

  function randomHex(byteLen) {
    if (RCCrypto && typeof RCCrypto.randomBytes === 'function') {
      const b = RCCrypto.randomBytes(byteLen);
      return Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    }
    const c = (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
    if (c && typeof c.getRandomValues === 'function') {
      const b = new Uint8Array(byteLen);
      c.getRandomValues(b);
      return Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    }
    let out = '';
    for (let i = 0; i < byteLen * 2; i++) {
      out += Math.floor(Math.random() * 16).toString(16);
    }
    return out;
  }

  function getRawStorage(override) {
    if (override) return override;
    if (root && root.RCSecureStore && typeof root.RCSecureStore.getRawLocalStorage === 'function') {
      return root.RCSecureStore.getRawLocalStorage();
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
    throw new Error('localStorage is unavailable.');
  }

  function normUser(name) {
    return String(name || '').trim().toLowerCase();
  }

  function clonePerms(src) {
    const out = {};
    for (let i = 0; i < PERMISSION_KEYS.length; i++) {
      const k = PERMISSION_KEYS[i];
      out[k] = Boolean(src && src[k]);
    }
    return out;
  }

  function allTruePerms() {
    const out = {};
    for (let i = 0; i < PERMISSION_KEYS.length; i++) {
      out[PERMISSION_KEYS[i]] = true;
    }
    return out;
  }

  function defaultRegistry() {
    return {
      version: REGISTRY_VERSION,
      deviceLock: null,
      activeOrgByUser: Object.create(null),
      orgs: Object.create(null)
    };
  }

  function defaultOrgRoles() {
    const roles = Object.create(null);
    roles.administrator = {
      name: 'administrator',
      label: 'Administrator',
      permissions: clonePerms(ROLE_DEFAULTS.administrator)
    };
    roles.member = {
      name: 'member',
      label: 'Member',
      permissions: clonePerms(ROLE_DEFAULTS.member)
    };
    roles.guest = {
      name: 'guest',
      label: 'Guest',
      permissions: clonePerms(ROLE_DEFAULTS.guest)
    };
    return roles;
  }

  function normalizeRoleKey(label) {
    return String(label || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function validateRoleName(label) {
    const trimmed = String(label || '').trim();
    if (trimmed.length < MIN_ROLE_NAME_LEN || trimmed.length > MAX_ROLE_NAME_LEN) {
      return {
        ok: false,
        error: 'Role name must be ' + MIN_ROLE_NAME_LEN + '-' + MAX_ROLE_NAME_LEN + ' characters.'
      };
    }
    const key = normalizeRoleKey(trimmed);
    if (key.length < MIN_ROLE_NAME_LEN) {
      return {
        ok: false,
        error: 'Role name must contain at least ' + MIN_ROLE_NAME_LEN + ' letters or numbers.'
      };
    }
    return { ok: true, name: key, label: trimmed };
  }

  function validateRoleIcon(rawIcon) {
    if (rawIcon === null || rawIcon === undefined) {
      return { ok: true, icon: '' };
    }
    const compact = String(rawIcon).trim().replace(/\s+/g, '');
    if (!compact) {
      return { ok: true, icon: '' };
    }
    if (compact.length > MAX_ROLE_ICON_LEN) {
      return {
        ok: false,
        error: 'Role icon base64 image must be ' + Math.round(MAX_ROLE_ICON_LEN / 1024) + ' KB or smaller.'
      };
    }
    if (!ROLE_ICON_DATA_URL_RE.test(compact)) {
      return {
        ok: false,
        error: 'Role icon must be a valid base64 image data URL (e.g., data:image/png;base64,...).'
      };
    }
    return { ok: true, icon: compact };
  }

  function sanitizeRoleIcon(rawIcon) {
    const v = validateRoleIcon(rawIcon);
    return v.ok ? v.icon : '';
  }

  function sanitizeRolesMap(rawRoles) {
    const hasRaw = rawRoles && typeof rawRoles === 'object' && Object.keys(rawRoles).length > 0;
    if (!hasRaw) return defaultOrgRoles();
    const roles = Object.create(null);
    Object.keys(rawRoles).forEach(function (rawKey) {
      const entry = rawRoles[rawKey];
      if (!entry || typeof entry !== 'object') return;
      const key = normalizeRoleKey(entry.name || rawKey);
      if (!key || key.length < MIN_ROLE_NAME_LEN) return;
      const label = (typeof entry.label === 'string' && entry.label.trim())
        ? entry.label.trim().slice(0, MAX_ROLE_NAME_LEN)
        : (key.charAt(0).toUpperCase() + key.slice(1));
      const perms = clonePerms(entry.permissions);
      if (!entry.permissions || typeof entry.permissions !== 'object' || entry.permissions.exportSite === undefined) {
        perms.exportSite = key === ADMIN_ROLE_KEY
          ? true
          : (ROLE_DEFAULTS[key] ? ROLE_DEFAULTS[key].exportSite : Boolean(entry.permissions && entry.permissions.exportProfiles));
      }
      if (!entry.permissions || typeof entry.permissions !== 'object' || entry.permissions.useAiConnectors === undefined) {
        perms.useAiConnectors = key === ADMIN_ROLE_KEY
          ? true
          : (ROLE_DEFAULTS[key] ? ROLE_DEFAULTS[key].useAiConnectors : false);
      }
      if (!entry.permissions || typeof entry.permissions !== 'object' || entry.permissions.aiTools === undefined) {
        perms.aiTools = key === ADMIN_ROLE_KEY
          ? true
          : (ROLE_DEFAULTS[key] ? ROLE_DEFAULTS[key].aiTools : false);
      }
      if (key === ADMIN_ROLE_KEY) perms.manageOrg = true;
      const roleEntry = { name: key, label: label, permissions: perms };
      const icon = sanitizeRoleIcon(entry.icon);
      if (icon) roleEntry.icon = icon;
      roles[key] = roleEntry;
    });
    if (!roles[ADMIN_ROLE_KEY]) {
      roles[ADMIN_ROLE_KEY] = {
        name: ADMIN_ROLE_KEY,
        label: 'Administrator',
        permissions: clonePerms(ROLE_DEFAULTS.administrator)
      };
    } else {
      roles[ADMIN_ROLE_KEY].permissions.manageOrg = true;
    }
    const hasNonAdmin = Object.keys(roles).some(function (k) {
      return !roles[k].permissions.manageOrg;
    });
    if (!hasNonAdmin) {
      roles.member = {
        name: 'member',
        label: 'Member',
        permissions: clonePerms(ROLE_DEFAULTS.member)
      };
    }
    return roles;
  }

  function cloneRolesMap(src) {
    const roles = sanitizeRolesMap(src);
    const out = {};
    const keys = Object.keys(roles).sort(function (a, b) {
      if (a === ADMIN_ROLE_KEY) return -1;
      if (b === ADMIN_ROLE_KEY) return 1;
      return a.localeCompare(b);
    });
    keys.forEach(function (k) {
      const r = roles[k];
      const cloned = { name: r.name, label: r.label, permissions: clonePerms(r.permissions) };
      if (r.icon) cloned.icon = r.icon;
      out[k] = cloned;
    });
    return out;
  }

  function resolveDefaultRole(roles, preferred) {
    const map = roles || defaultOrgRoles();
    const pref = normalizeRoleKey(preferred);
    if (pref && map[pref] && !map[pref].permissions.manageOrg) return pref;
    if (map.member && !map.member.permissions.manageOrg) return 'member';
    const keys = Object.keys(map).sort();
    for (let i = 0; i < keys.length; i++) {
      if (!map[keys[i]].permissions.manageOrg) return keys[i];
    }
    return 'member';
  }

  function getRolePermsFromOrg(org, roleKey) {
    const key = normalizeRoleKey(roleKey);
    if (org && org.roles && org.roles[key] && org.roles[key].permissions) {
      return clonePerms(org.roles[key].permissions);
    }
    if (ROLE_DEFAULTS[key]) return clonePerms(ROLE_DEFAULTS[key]);
    return clonePerms(ROLE_DEFAULTS.guest);
  }

  function sanitizeRegistry(raw) {
    if (!raw || typeof raw !== 'object' || hasUnsafeKeys(raw)) return defaultRegistry();
    const reg = defaultRegistry();
    if (raw.activeOrgByUser && typeof raw.activeOrgByUser === 'object') {
      Object.keys(raw.activeOrgByUser).forEach(function (u) {
        if (typeof raw.activeOrgByUser[u] === 'string') {
          reg.activeOrgByUser[u] = raw.activeOrgByUser[u];
        }
      });
    }
    if (raw.orgs && typeof raw.orgs === 'object') {
      Object.keys(raw.orgs).forEach(function (id) {
        const o = raw.orgs[id];
        if (!o || typeof o !== 'object' || typeof o.name !== 'string') return;
        const roles = sanitizeRolesMap(o.roles);
        const defaultRole = resolveDefaultRole(roles, o.defaultRole);
        const members = Object.create(null);
        if (o.members && typeof o.members === 'object') {
          Object.keys(o.members).forEach(function (uKey) {
            const m = o.members[uKey];
            if (!m || typeof m !== 'object' || typeof m.username !== 'string') return;
            const roleKey = normalizeRoleKey(m.role);
            const role = roles[roleKey] ? roleKey : defaultRole;
            const perms = m.permissions && typeof m.permissions === 'object'
              ? clonePerms(m.permissions)
              : clonePerms(roles[role].permissions);
            if (m.permissions && typeof m.permissions === 'object' && m.permissions.exportSite === undefined) {
              perms.exportSite = roles[role].permissions.exportSite;
            }
            if (m.permissions && typeof m.permissions === 'object' && m.permissions.useAiConnectors === undefined) {
              perms.useAiConnectors = roles[role].permissions.useAiConnectors;
            }
            if (m.permissions && typeof m.permissions === 'object' && m.permissions.aiTools === undefined) {
              perms.aiTools = roles[role].permissions.aiTools;
            }
            members[uKey] = {
              username: m.username,
              username_lc: normUser(m.username_lc || m.username),
              role: role,
              permissions: perms,
              updatedAt: m.updatedAt || null,
              updatedBy: m.updatedBy || null
            };
          });
        }
        const appPolicies = Object.create(null);
        if (o.appPolicies && typeof o.appPolicies === 'object') {
          Object.keys(o.appPolicies).forEach(function (slugKey) {
            const cleanSlug = String(slugKey || '').trim().toLowerCase();
            const map = o.appPolicies[slugKey];
            if (!cleanSlug || !map || typeof map !== 'object') return;
            const cleanMap = Object.create(null);
            let hasEntry = false;
            Object.keys(map).forEach(function (uKey) {
              const mode = map[uKey];
              const cleanUser = normUser(uKey);
              if (cleanUser && (mode === 'allow' || mode === 'deny') && members[cleanUser]) {
                cleanMap[cleanUser] = mode;
                hasEntry = true;
              }
            });
            if (hasEntry) {
              appPolicies[cleanSlug] = cleanMap;
            }
          });
        }
        const appApiPolicies = sanitizeAppApiPoliciesMap(o.appApiPolicies, members);
        const serviceAccounts = sanitizeServiceAccountsMap(o.serviceAccounts);
        const groups = sanitizeGroupsMap(o.groups, members, serviceAccounts);
        const siteVersionPolicy = sanitizeSiteVersionPolicy(o.siteVersionPolicy);
        const aiConnectors = sanitizeOrgAiPolicy(o.aiConnectors);
        reg.orgs[id] = {
          id: id,
          name: o.name,
          name_lc: String(o.name_lc || o.name).trim().toLowerCase(),
          createdAt: o.createdAt || null,
          createdBy: o.createdBy || null,
          defaultRole: defaultRole,
          roles: roles,
          members: members,
          serviceAccounts: serviceAccounts,
          appPolicies: appPolicies,
          appApiPolicies: appApiPolicies,
          groups: groups,
          siteVersionPolicy: siteVersionPolicy,
          aiConnectors: aiConnectors
        };
      });
    }
    if (raw.deviceLock && typeof raw.deviceLock === 'object' && typeof raw.deviceLock.orgId === 'string') {
      if (reg.orgs[raw.deviceLock.orgId]) {
        reg.deviceLock = {
          orgId: raw.deviceLock.orgId,
          lockedAt: raw.deviceLock.lockedAt || null,
          lockedBy: raw.deviceLock.lockedBy || null
        };
      }
    }
    return reg;
  }

  function readRegistry(opts) {
    const store = getRawStorage(opts && opts.rawStorage);
    try {
      const text = store.getItem(IAM_REGISTRY_KEY);
      if (!text) return defaultRegistry();
      return sanitizeRegistry(JSON.parse(text));
    } catch (_e) {
      return defaultRegistry();
    }
  }

  function emitChanged(detail) {
    if (root && typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        root.dispatchEvent(new CustomEvent('carnsi:iam-changed', { detail: detail || {} }));
      } catch (_e) { /* ignore */ }
    }
  }

  function writeRegistry(reg, opts, detail) {
    const store = getRawStorage(opts && opts.rawStorage);
    const plainOrgs = {};
    Object.keys(reg.orgs).forEach(function (id) {
      const o = reg.orgs[id];
      const plainMembers = {};
      Object.keys(o.members).forEach(function (u) {
        const m = o.members[u];
        plainMembers[u] = {
          username: m.username,
          username_lc: m.username_lc,
          role: m.role,
          permissions: clonePerms(m.permissions),
          updatedAt: m.updatedAt,
          updatedBy: m.updatedBy
        };
      });
      const plainAppPolicies = {};
      if (o.appPolicies && typeof o.appPolicies === 'object') {
        Object.keys(o.appPolicies).forEach(function (slugKey) {
          const map = o.appPolicies[slugKey];
          if (!map || typeof map !== 'object') return;
          const plainMap = {};
          let hasEntry = false;
          Object.keys(map).forEach(function (uKey) {
            if (map[uKey] === 'allow' || map[uKey] === 'deny') {
              plainMap[uKey] = map[uKey];
              hasEntry = true;
            }
          });
          if (hasEntry) {
            plainAppPolicies[slugKey] = plainMap;
          }
        });
      }
      plainOrgs[id] = {
        id: o.id,
        name: o.name,
        name_lc: o.name_lc,
        createdAt: o.createdAt,
        createdBy: o.createdBy,
        defaultRole: o.defaultRole,
        roles: cloneRolesMap(o.roles),
        members: plainMembers,
        serviceAccounts: cloneServiceAccountsMap(o.serviceAccounts),
        appPolicies: plainAppPolicies,
        appApiPolicies: cloneAppApiPoliciesMap(o.appApiPolicies),
        groups: cloneGroupsMap(o.groups),
        siteVersionPolicy: cloneSiteVersionPolicy(o.siteVersionPolicy),
        aiConnectors: cloneOrgAiPolicy(o.aiConnectors)
      };
    });
    const plainActive = {};
    Object.keys(reg.activeOrgByUser).forEach(function (u) {
      plainActive[u] = reg.activeOrgByUser[u];
    });
    store.setItem(IAM_REGISTRY_KEY, JSON.stringify({
      version: REGISTRY_VERSION,
      deviceLock: reg.deviceLock ? Object.assign({}, reg.deviceLock) : null,
      activeOrgByUser: plainActive,
      orgs: plainOrgs
    }));
    emitChanged(detail);
  }

  function cloneMember(m) {
    if (!m) return null;
    return {
      username: m.username,
      username_lc: m.username_lc,
      role: m.role,
      permissions: clonePerms(m.permissions),
      updatedAt: m.updatedAt,
      updatedBy: m.updatedBy
    };
  }

  function cloneAppPolicies(src) {
    const out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).sort().forEach(function (slugKey) {
      const map = src[slugKey];
      if (!map || typeof map !== 'object') return;
      const cleanMap = {};
      let hasEntry = false;
      Object.keys(map).sort().forEach(function (uKey) {
        if (map[uKey] === 'allow' || map[uKey] === 'deny') {
          cleanMap[uKey] = map[uKey];
          hasEntry = true;
        }
      });
      if (hasEntry) out[slugKey] = cleanMap;
    });
    return out;
  }

  function sanitizeServiceAccountAppApiPolicyEntry(raw) {
    if (!raw || typeof raw !== 'object') {
      return { enabled: true, read: true, write: false };
    }
    const enabled = raw.enabled !== false;
    let read = raw.read;
    let write = raw.write;
    if (Array.isArray(raw.permissions)) {
      const perms = raw.permissions.map(function (p) { return String(p || '').trim().toLowerCase(); });
      if (read === undefined) read = perms.indexOf('read') !== -1 || perms.indexOf('write') !== -1;
      if (write === undefined) write = perms.indexOf('write') !== -1;
    }
    const finalWrite = write === undefined ? false : Boolean(write);
    const finalRead = read === undefined ? true : Boolean(read);
    return {
      enabled: enabled,
      read: finalWrite && read === undefined ? true : finalRead,
      write: finalWrite
    };
  }

  function isDefaultServiceAccountAppApiPolicy(entry) {
    return Boolean(entry && entry.enabled === true && entry.read === true && entry.write === false);
  }

  function sanitizeServiceAccountAppApiPoliciesMap(raw) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (slugKey) {
      const cleanSlug = String(slugKey || '').trim().toLowerCase();
      if (!cleanSlug) return;
      const entry = sanitizeServiceAccountAppApiPolicyEntry(raw[slugKey]);
      if (!isDefaultServiceAccountAppApiPolicy(entry)) {
        out[cleanSlug] = entry;
      }
    });
    return out;
  }

  function cloneServiceAccountAppApiPoliciesMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).sort().forEach(function (slugKey) {
      const entry = sanitizeServiceAccountAppApiPolicyEntry(raw[slugKey]);
      if (!isDefaultServiceAccountAppApiPolicy(entry)) {
        out[slugKey] = entry;
      }
    });
    return out;
  }

  function sanitizeServiceAccountsMap(rawServiceAccounts) {
    const out = Object.create(null);
    if (!rawServiceAccounts || typeof rawServiceAccounts !== 'object') return out;
    Object.keys(rawServiceAccounts).forEach(function (saId) {
      const sa = rawServiceAccounts[saId];
      if (!sa || typeof sa !== 'object' || typeof sa.name !== 'string') return;
      const cleanId = String(sa.id || saId || '').trim();
      if (!cleanId) return;
      const trimmedName = sa.name.trim();
      if (!trimmedName) return;
      const perms = clonePerms(sa.permissions);
      perms.manageOrg = false;
      const appPolicies = Object.create(null);
      if (sa.appPolicies && typeof sa.appPolicies === 'object') {
        Object.keys(sa.appPolicies).forEach(function (slugKey) {
          const cleanSlug = String(slugKey || '').trim().toLowerCase();
          const mode = sa.appPolicies[slugKey];
          if (cleanSlug && (mode === 'allow' || mode === 'deny')) {
            appPolicies[cleanSlug] = mode;
          }
        });
      }
      const desc = typeof sa.description === 'string'
        ? sa.description.trim().slice(0, MAX_SERVICE_ACCOUNT_DESC_LEN)
        : '';
      out[cleanId] = {
        id: cleanId,
        name: trimmedName.slice(0, MAX_SERVICE_ACCOUNT_NAME_LEN),
        name_lc: String(sa.name_lc || trimmedName).trim().toLowerCase(),
        description: desc,
        enabled: sa.enabled !== false,
        permissions: perms,
        appPolicies: appPolicies,
        appApiPolicies: sanitizeServiceAccountAppApiPoliciesMap(sa.appApiPolicies),
        createdAt: sa.createdAt || null,
        createdBy: sa.createdBy || null,
        updatedAt: sa.updatedAt || null,
        updatedBy: sa.updatedBy || null
      };
    });
    return out;
  }

  function cloneServiceAccount(sa) {
    if (!sa) return null;
    const perms = clonePerms(sa.permissions);
    perms.manageOrg = false;
    const appPolicies = {};
    if (sa.appPolicies && typeof sa.appPolicies === 'object') {
      Object.keys(sa.appPolicies).sort().forEach(function (slugKey) {
        if (sa.appPolicies[slugKey] === 'allow' || sa.appPolicies[slugKey] === 'deny') {
          appPolicies[slugKey] = sa.appPolicies[slugKey];
        }
      });
    }
    return {
      id: sa.id,
      name: sa.name,
      name_lc: sa.name_lc,
      description: sa.description || '',
      enabled: sa.enabled !== false,
      permissions: perms,
      appPolicies: appPolicies,
      appApiPolicies: cloneServiceAccountAppApiPoliciesMap(sa.appApiPolicies),
      createdAt: sa.createdAt || null,
      createdBy: sa.createdBy || null,
      updatedAt: sa.updatedAt || null,
      updatedBy: sa.updatedBy || null
    };
  }

  function cloneServiceAccountsMap(src) {
    const out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).sort().forEach(function (saId) {
      const cloned = cloneServiceAccount(src[saId]);
      if (cloned) out[saId] = cloned;
    });
    return out;
  }

  function requireServiceAccount(org, serviceAccountId) {
    if (!org.serviceAccounts || typeof org.serviceAccounts !== 'object' || !serviceAccountId || !org.serviceAccounts[serviceAccountId]) {
      throw new Error('Service account not found in this organization.');
    }
    return org.serviceAccounts[serviceAccountId];
  }

  function validateServiceAccountName(name) {
    const trimmed = String(name || '').trim();
    if (trimmed.length < MIN_SERVICE_ACCOUNT_NAME_LEN || trimmed.length > MAX_SERVICE_ACCOUNT_NAME_LEN) {
      return {
        ok: false,
        error: 'Service account name must be ' + MIN_SERVICE_ACCOUNT_NAME_LEN + '-' + MAX_SERVICE_ACCOUNT_NAME_LEN + ' characters.'
      };
    }
    return { ok: true, name: trimmed, name_lc: trimmed.toLowerCase() };
  }

  function sanitizeGroupsMap(rawGroups, members, serviceAccounts) {
    const groups = Object.create(null);
    if (!rawGroups || typeof rawGroups !== 'object') return groups;
    Object.keys(rawGroups).forEach(function (gid) {
      const g = rawGroups[gid];
      if (!g || typeof g !== 'object' || typeof g.name !== 'string') return;
      const trimmedName = g.name.trim();
      if (!trimmedName) return;
      const memberSet = new Set();
      if (Array.isArray(g.members)) {
        g.members.forEach(function (u) {
          const uk = normUser(u);
          if (uk && members && members[uk]) memberSet.add(uk);
        });
      }
      const saSet = new Set();
      if (Array.isArray(g.serviceAccounts)) {
        g.serviceAccounts.forEach(function (saId) {
          const id = String(saId || '').trim();
          if (id && (!serviceAccounts || serviceAccounts[id])) saSet.add(id);
        });
      }
      const perms = Object.create(null);
      if (g.permissions && typeof g.permissions === 'object') {
        GROUP_PERMISSION_KEYS.forEach(function (k) {
          if (typeof g.permissions[k] === 'boolean') {
            perms[k] = g.permissions[k];
          }
        });
      }
      const appPolicies = Object.create(null);
      if (g.appPolicies && typeof g.appPolicies === 'object') {
        Object.keys(g.appPolicies).forEach(function (slugKey) {
          const cleanSlug = String(slugKey || '').trim().toLowerCase();
          const mode = g.appPolicies[slugKey];
          if (cleanSlug && (mode === 'allow' || mode === 'deny')) {
            appPolicies[cleanSlug] = mode;
          }
        });
      }
      const aiConnectors = sanitizeGroupAiPolicy(g.aiConnectors);
      const entry = {
        id: gid,
        name: trimmedName,
        name_lc: String(g.name_lc || trimmedName).trim().toLowerCase(),
        createdAt: g.createdAt || null,
        createdBy: g.createdBy || null,
        members: Array.from(memberSet).sort(),
        serviceAccounts: Array.from(saSet).sort(),
        permissions: perms,
        appPolicies: appPolicies
      };
      if (aiConnectors) entry.aiConnectors = aiConnectors;
      groups[gid] = entry;
    });
    return groups;
  }

  function cloneGroup(g) {
    if (!g) return null;
    const perms = {};
    if (g.permissions && typeof g.permissions === 'object') {
      GROUP_PERMISSION_KEYS.forEach(function (k) {
        if (typeof g.permissions[k] === 'boolean') {
          perms[k] = g.permissions[k];
        }
      });
    }
    const appPolicies = {};
    if (g.appPolicies && typeof g.appPolicies === 'object') {
      Object.keys(g.appPolicies).sort().forEach(function (slugKey) {
        if (g.appPolicies[slugKey] === 'allow' || g.appPolicies[slugKey] === 'deny') {
          appPolicies[slugKey] = g.appPolicies[slugKey];
        }
      });
    }
    const aiConnectors = cloneGroupAiPolicy(g.aiConnectors);
    const out = {
      id: g.id,
      name: g.name,
      name_lc: g.name_lc,
      createdAt: g.createdAt || null,
      createdBy: g.createdBy || null,
      members: Array.isArray(g.members) ? g.members.slice().sort() : [],
      serviceAccounts: Array.isArray(g.serviceAccounts) ? g.serviceAccounts.slice().sort() : [],
      permissions: perms,
      appPolicies: appPolicies
    };
    if (aiConnectors) out.aiConnectors = aiConnectors;
    return out;
  }

  function cloneGroupsMap(src) {
    const out = {};
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).sort().forEach(function (gid) {
      const cloned = cloneGroup(src[gid]);
      if (cloned) out[gid] = cloned;
    });
    return out;
  }

  function getGroupsForMember(org, uKey) {
    if (!org || !org.groups || !uKey) return [];
    const out = [];
    Object.keys(org.groups).forEach(function (gid) {
      const g = org.groups[gid];
      if (g && Array.isArray(g.members) && g.members.indexOf(uKey) !== -1) {
        out.push(g);
      }
    });
    return out.sort(function (a, b) { return a.name_lc.localeCompare(b.name_lc); });
  }

  function getGroupsForServiceAccount(org, saId) {
    if (!org || !org.groups || !saId) return [];
    const out = [];
    Object.keys(org.groups).forEach(function (gid) {
      const g = org.groups[gid];
      if (g && Array.isArray(g.serviceAccounts) && g.serviceAccounts.indexOf(saId) !== -1) {
        out.push(g);
      }
    });
    return out.sort(function (a, b) { return a.name_lc.localeCompare(b.name_lc); });
  }

  function deleteServiceAccountFromOrgGroups(org, saId) {
    if (!org || !org.groups || typeof org.groups !== 'object') return false;
    let changed = false;
    Object.keys(org.groups).forEach(function (gid) {
      const g = org.groups[gid];
      if (!g || !Array.isArray(g.serviceAccounts)) return;
      const idx = g.serviceAccounts.indexOf(saId);
      if (idx !== -1) {
        g.serviceAccounts.splice(idx, 1);
        changed = true;
      }
    });
    return changed;
  }

  function computeServiceAccountEffectivePermissions(org, sa) {
    const out = clonePerms(sa && sa.permissions);
    if (org && sa) {
      const saGroups = getGroupsForServiceAccount(org, sa.id);
      if (saGroups.length > 0) {
        GROUP_PERMISSION_KEYS.forEach(function (k) {
          let sawAllow = false;
          let sawDeny = false;
          for (let i = 0; i < saGroups.length; i++) {
            const gp = saGroups[i].permissions;
            if (!gp) continue;
            if (gp[k] === false) sawDeny = true;
            else if (gp[k] === true) sawAllow = true;
          }
          if (sawDeny) out[k] = false;
          else if (sawAllow) out[k] = true;
        });
      }
    }
    out.manageOrg = false;
    return out;
  }

  function computeGroupAppDecisionForServiceAccount(org, saId, cleanSlug) {
    const saGroups = getGroupsForServiceAccount(org, saId);
    const denyNames = [];
    const allowNames = [];
    for (let i = 0; i < saGroups.length; i++) {
      const g = saGroups[i];
      const mode = g.appPolicies && g.appPolicies[cleanSlug];
      if (mode === 'deny') denyNames.push(g.name);
      else if (mode === 'allow') allowNames.push(g.name);
    }
    if (denyNames.length > 0) return { decision: 'deny', groupNames: denyNames };
    if (allowNames.length > 0) return { decision: 'allow', groupNames: allowNames };
    return { decision: null, groupNames: [] };
  }

  function computeServiceAccountDefaultAppAccess(perms, cleanSlug) {
    if (!perms) return false;
    if (cleanSlug === 'marketplace') {
      return Boolean(perms.installApps);
    }
    if (cleanSlug === 'site-exporter') {
      return Boolean(perms.exportSite);
    }
    if (RCProtectedApps.isProtectedApp(cleanSlug)) {
      return Boolean(perms.accessProtectedApps);
    }
    return false;
  }

  function computeEffectivePermissions(org, member) {
    const out = clonePerms(member && member.permissions);
    if (!org || !member) return out;
    const memberGroups = getGroupsForMember(org, member.username_lc);
    if (memberGroups.length > 0) {
      GROUP_PERMISSION_KEYS.forEach(function (k) {
        let sawAllow = false;
        let sawDeny = false;
        for (let i = 0; i < memberGroups.length; i++) {
          const gp = memberGroups[i].permissions;
          if (!gp) continue;
          if (gp[k] === false) sawDeny = true;
          else if (gp[k] === true) sawAllow = true;
        }
        if (sawDeny) out[k] = false;
        else if (sawAllow) out[k] = true;
      });
    }
    out.manageOrg = Boolean(member.permissions && member.permissions.manageOrg);
    return out;
  }

  function computeGroupAppDecision(org, uKey, cleanSlug) {
    const memberGroups = getGroupsForMember(org, uKey);
    const denyNames = [];
    const allowNames = [];
    for (let i = 0; i < memberGroups.length; i++) {
      const g = memberGroups[i];
      const mode = g.appPolicies && g.appPolicies[cleanSlug];
      if (mode === 'deny') denyNames.push(g.name);
      else if (mode === 'allow') allowNames.push(g.name);
    }
    if (denyNames.length > 0) return { decision: 'deny', groupNames: denyNames };
    if (allowNames.length > 0) return { decision: 'allow', groupNames: allowNames };
    return { decision: null, groupNames: [] };
  }

  function cloneOrg(o) {
    if (!o) return null;
    const members = {};
    Object.keys(o.members).sort().forEach(function (u) {
      members[u] = cloneMember(o.members[u]);
    });
    return {
      id: o.id,
      name: o.name,
      name_lc: o.name_lc,
      createdAt: o.createdAt,
      createdBy: o.createdBy,
      defaultRole: o.defaultRole,
      roles: cloneRolesMap(o.roles),
      members: members,
      serviceAccounts: cloneServiceAccountsMap(o.serviceAccounts),
      appPolicies: cloneAppPolicies(o.appPolicies),
      appApiPolicies: cloneAppApiPoliciesMap(o.appApiPolicies),
      groups: cloneGroupsMap(o.groups),
      siteVersionPolicy: cloneSiteVersionPolicy(o.siteVersionPolicy),
      aiConnectors: cloneOrgAiPolicy(o.aiConnectors),
      memberCount: Object.keys(members).length
    };
  }

  function countManagers(org) {
    let count = 0;
    const keys = Object.keys(org.members);
    for (let i = 0; i < keys.length; i++) {
      const m = org.members[keys[i]];
      if (m && m.permissions && m.permissions.manageOrg) count++;
    }
    return count;
  }

  function requireOrg(reg, orgId) {
    const org = orgId && reg.orgs[orgId];
    if (!org) throw new Error('Organization not found.');
    return org;
  }

  function requireManager(org, actorUsername) {
    const actor = org.members[normUser(actorUsername)];
    if (!actor || !actor.permissions || !actor.permissions.manageOrg) {
      throw new Error('Only organization administrators can perform this action.');
    }
    return actor;
  }

  function validateOrgName(name) {
    const trimmed = String(name || '').trim();
    if (trimmed.length < MIN_ORG_NAME_LEN || trimmed.length > MAX_ORG_NAME_LEN) {
      return {
        ok: false,
        error: 'Organization name must be ' + MIN_ORG_NAME_LEN + '-' + MAX_ORG_NAME_LEN + ' characters.'
      };
    }
    return { ok: true, name: trimmed, name_lc: trimmed.toLowerCase() };
  }

  function listOrgs(opts) {
    const reg = readRegistry(opts);
    return Object.keys(reg.orgs)
      .map(function (id) { return cloneOrg(reg.orgs[id]); })
      .sort(function (a, b) { return a.name_lc.localeCompare(b.name_lc); });
  }

  function getOrg(orgId, opts) {
    const reg = readRegistry(opts);
    return reg.orgs[orgId] ? cloneOrg(reg.orgs[orgId]) : null;
  }

  function getAiPolicy(orgId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org) return defaultOrgAiPolicy();
    return cloneOrgAiPolicy(org.aiConnectors);
  }

  function setAiPolicy(orgId, actorUsername, patch, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const current = sanitizeOrgAiPolicy(org.aiConnectors);
    const src = (patch && typeof patch === 'object') ? patch : {};

    if (src.allowedProviders !== undefined) {
      if (!Array.isArray(src.allowedProviders)) throw new Error('allowedProviders must be an array.');
      current.allowedProviders = normalizeAiList(src.allowedProviders, AI_PROVIDER_SET, true);
    }
    if (src.allowUserOwnedKeys !== undefined) {
      current.allowUserOwnedKeys = Boolean(src.allowUserOwnedKeys);
    }
    if (src.allowedTools !== undefined) {
      if (!Array.isArray(src.allowedTools)) throw new Error('allowedTools must be an array.');
      current.allowedTools = normalizeAiList(src.allowedTools, AI_TOOL_SET, false);
    }
    if (src.requireApproval !== undefined) {
      if (!AI_APPROVAL_SET.has(src.requireApproval)) {
        throw new Error('requireApproval must be "always", "writes", or "never".');
      }
      current.requireApproval = src.requireApproval;
    }
    if (src.allowedApps !== undefined) {
      if (!Array.isArray(src.allowedApps)) throw new Error('allowedApps must be an array.');
      current.allowedApps = normalizeAiList(src.allowedApps, null, true);
    }
    if (src.archiveEncryptDefault !== undefined) {
      current.archiveEncryptDefault = Boolean(src.archiveEncryptDefault);
    }
    if (src.archivePlainOptOut !== undefined) {
      current.archivePlainOptOut = Boolean(src.archivePlainOptOut);
    }
    if (src.archivePassphraseVerifier !== undefined) {
      current.archivePassphraseVerifier = src.archivePassphraseVerifier === null
        ? null
        : sanitizeArchivePassphraseVerifier(src.archivePassphraseVerifier);
    }

    org.aiConnectors = current;
    writeRegistry(reg, opts, { action: 'ai-policy', orgId: orgId });
    return cloneOrgAiPolicy(org.aiConnectors);
  }

  function getGroupAiPolicy(orgId, groupId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.groups || !org.groups[groupId]) return null;
    return cloneGroupAiPolicy(org.groups[groupId].aiConnectors);
  }

  function setGroupAiPolicy(orgId, actorUsername, groupId, patch, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const g = org.groups && org.groups[groupId];
    if (!g) throw new Error('Group not found.');

    if (patch === null) {
      delete g.aiConnectors;
      writeRegistry(reg, opts, { action: 'group-ai-policy', orgId: orgId, groupId: groupId });
      return null;
    }
    if (typeof patch !== 'object') {
      throw new Error('Group AI policy patch must be an object or null.');
    }

    const current = cloneGroupAiPolicy(g.aiConnectors) || {};
    const fields = ['allowedProviders', 'allowUserOwnedKeys', 'allowedTools', 'requireApproval', 'allowedApps'];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!Object.prototype.hasOwnProperty.call(patch, f)) continue;
      const val = patch[f];
      if (val === undefined || val === null) {
        delete current[f];
        continue;
      }
      if (f === 'allowedProviders') {
        if (!Array.isArray(val)) throw new Error('allowedProviders must be an array or null.');
        current.allowedProviders = normalizeAiList(val, AI_PROVIDER_SET, true);
      } else if (f === 'allowedTools') {
        if (!Array.isArray(val)) throw new Error('allowedTools must be an array or null.');
        current.allowedTools = normalizeAiList(val, AI_TOOL_SET, false);
      } else if (f === 'allowedApps') {
        if (!Array.isArray(val)) throw new Error('allowedApps must be an array or null.');
        current.allowedApps = normalizeAiList(val, null, true);
      } else if (f === 'requireApproval') {
        if (!AI_APPROVAL_SET.has(val)) throw new Error('requireApproval must be "always", "writes", or "never".');
        current.requireApproval = val;
      } else if (f === 'allowUserOwnedKeys') {
        current.allowUserOwnedKeys = Boolean(val);
      }
    }

    const cleaned = sanitizeGroupAiPolicy(current);
    if (cleaned) g.aiConnectors = cleaned;
    else delete g.aiConnectors;

    writeRegistry(reg, opts, { action: 'group-ai-policy', orgId: orgId, groupId: groupId });
    return cloneGroupAiPolicy(g.aiConnectors);
  }

  function resolveAiPolicy(orgId, user, opts) {
    const reg = readRegistry(opts);
    const isSa = Boolean(user && typeof user === 'object' && user.serviceAccountId) ||
      Boolean(typeof user === 'string' && orgId && reg.orgs[orgId] && reg.orgs[orgId].serviceAccounts && reg.orgs[orgId].serviceAccounts[user] && !reg.orgs[orgId].members[normUser(user)]);
    const emptyPolicy = {
      allowedProviders: [],
      allowUserOwnedKeys: false,
      allowedTools: [],
      requireApproval: 'always',
      allowedApps: []
    };
    const org = orgId ? reg.orgs[orgId] : null;
    if (!org) {
      return {
        allowed: false,
        canUseTools: false,
        policy: emptyPolicy,
        source: {
          allowedProviders: 'default-deny',
          allowUserOwnedKeys: 'default-deny',
          allowedTools: 'default-deny',
          requireApproval: 'default-deny',
          allowedApps: 'default-deny'
        },
        role: null,
        groups: [],
        permissions: clonePerms(ROLE_DEFAULTS.guest),
        isServiceAccount: isSa
      };
    }

    let role = null;
    let memberGroups = [];
    let effectivePerms = clonePerms(ROLE_DEFAULTS.guest);
    let subjectId = null;

    if (isSa) {
      const saId = (user && typeof user === 'object') ? user.serviceAccountId : user;
      const sa = org.serviceAccounts && org.serviceAccounts[saId];
      if (!sa) {
        return {
          allowed: false,
          canUseTools: false,
          policy: emptyPolicy,
          source: {
            allowedProviders: 'default-deny',
            allowUserOwnedKeys: 'default-deny',
            allowedTools: 'default-deny',
            requireApproval: 'default-deny',
            allowedApps: 'default-deny'
          },
          role: 'service-account',
          groups: [],
          permissions: effectivePerms,
          isServiceAccount: true
        };
      }
      subjectId = sa.id;
      role = 'service-account';
      memberGroups = getGroupsForServiceAccount(org, sa.id);
      effectivePerms = computeServiceAccountEffectivePermissions(org, sa);
    } else {
      const uKey = normUser((user && typeof user === 'object') ? (user.username || user.user) : user);
      const m = uKey ? org.members[uKey] : null;
      if (!m) {
        return {
          allowed: false,
          canUseTools: false,
          policy: emptyPolicy,
          source: {
            allowedProviders: 'default-deny',
            allowUserOwnedKeys: 'default-deny',
            allowedTools: 'default-deny',
            requireApproval: 'default-deny',
            allowedApps: 'default-deny'
          },
          role: 'guest',
          groups: [],
          permissions: effectivePerms,
          isServiceAccount: false
        };
      }
      subjectId = m.username_lc;
      role = m.role;
      memberGroups = getGroupsForMember(org, uKey);
      effectivePerms = computeEffectivePermissions(org, m);
    }

    const orgPolicy = sanitizeOrgAiPolicy(org.aiConnectors);
    const resolved = {
      allowedProviders: orgPolicy.allowedProviders.slice(),
      allowUserOwnedKeys: orgPolicy.allowUserOwnedKeys,
      allowedTools: orgPolicy.allowedTools.slice(),
      requireApproval: orgPolicy.requireApproval,
      allowedApps: orgPolicy.allowedApps.slice()
    };
    const source = {
      allowedProviders: 'org',
      allowUserOwnedKeys: 'org',
      allowedTools: 'org',
      requireApproval: 'org',
      allowedApps: 'org'
    };

    const mergeListField = function (field, allowedSet, lowercase) {
      const overriding = memberGroups.filter(function (g) {
        return g.aiConnectors && Array.isArray(g.aiConnectors[field]);
      });
      if (overriding.length === 0) return;
      const union = new Set();
      for (let i = 0; i < overriding.length; i++) {
        const list = normalizeAiList(overriding[i].aiConnectors[field], allowedSet, lowercase);
        for (let j = 0; j < list.length; j++) union.add(list[j]);
      }
      resolved[field] = Array.from(union);
      source[field] = overriding.length === 1
        ? ('group:' + overriding[0].id)
        : ('groups:' + overriding.map(function (g) { return g.id; }).join(','));
    };

    mergeListField('allowedProviders', AI_PROVIDER_SET, true);
    mergeListField('allowedTools', AI_TOOL_SET, false);
    mergeListField('allowedApps', null, true);

    const approvalGroups = memberGroups.filter(function (g) {
      return g.aiConnectors && typeof g.aiConnectors.requireApproval === 'string' && AI_APPROVAL_SET.has(g.aiConnectors.requireApproval);
    });
    if (approvalGroups.length > 0) {
      let strictest = approvalGroups[0].aiConnectors.requireApproval;
      for (let i = 1; i < approvalGroups.length; i++) {
        const candidate = approvalGroups[i].aiConnectors.requireApproval;
        if (AI_APPROVAL_RANK[candidate] > AI_APPROVAL_RANK[strictest]) {
          strictest = candidate;
        }
      }
      resolved.requireApproval = strictest;
      source.requireApproval = approvalGroups.length === 1
        ? ('group:' + approvalGroups[0].id)
        : ('groups:' + approvalGroups.map(function (g) { return g.id; }).join(','));
    }

    const keyGroups = memberGroups.filter(function (g) {
      return g.aiConnectors && typeof g.aiConnectors.allowUserOwnedKeys === 'boolean';
    });
    if (keyGroups.length > 0) {
      let allowedKeys = true;
      for (let i = 0; i < keyGroups.length; i++) {
        if (keyGroups[i].aiConnectors.allowUserOwnedKeys === false) {
          allowedKeys = false;
          break;
        }
      }
      resolved.allowUserOwnedKeys = allowedKeys;
      source.allowUserOwnedKeys = keyGroups.length === 1
        ? ('group:' + keyGroups[0].id)
        : ('groups:' + keyGroups.map(function (g) { return g.id; }).join(','));
    }

    // Hard ceiling against unimplemented providers/tools
    resolved.allowedProviders = resolved.allowedProviders.filter(function (p) { return AI_PROVIDER_SET.has(p); });
    resolved.allowedTools = resolved.allowedTools.filter(function (t) { return AI_TOOL_SET.has(t); });

    const allowed = Boolean(effectivePerms.useAiConnectors);
    const canUseTools = Boolean(allowed && effectivePerms.aiTools);

    return {
      allowed: allowed,
      canUseTools: canUseTools,
      policy: resolved,
      source: source,
      role: role,
      subjectId: subjectId,
      groups: memberGroups.map(function (g) { return { id: g.id, name: g.name }; }),
      permissions: effectivePerms,
      isServiceAccount: isSa
    };
  }

  function canUseAi(orgId, user, providerId, opts) {
    const prov = String(providerId || '').trim().toLowerCase();
    const res = resolveAiPolicy(orgId, user, opts);
    if (!res.allowed) {
      return {
        allowed: false,
        reason: 'AI Connectors permission (useAiConnectors) is denied.',
        source: 'permission:useAiConnectors',
        effective: res
      };
    }
    if (!AI_PROVIDER_SET.has(prov)) {
      return {
        allowed: false,
        reason: 'Unknown or unsupported provider: ' + prov,
        source: 'hard-ceiling',
        effective: res
      };
    }
    if (res.policy.allowedProviders.indexOf(prov) === -1) {
      return {
        allowed: false,
        reason: 'Provider "' + prov + '" is disabled by organization/group AI policy.',
        source: res.source.allowedProviders,
        effective: res
      };
    }
    return {
      allowed: true,
      reason: '',
      source: res.source.allowedProviders,
      effective: res
    };
  }

  function canUseAiTool(orgId, user, toolId, ctx, opts) {
    const tid = String(toolId || '').trim();
    const context = (ctx && typeof ctx === 'object') ? ctx : {};
    const res = resolveAiPolicy(orgId, user, opts);
    if (!res.allowed) {
      return {
        allowed: false,
        reason: 'AI Connectors permission (useAiConnectors) is denied.',
        source: 'permission:useAiConnectors',
        effective: res
      };
    }
    if (!res.canUseTools) {
      return {
        allowed: false,
        reason: 'AI Tool Access permission (aiTools) is denied.',
        source: 'permission:aiTools',
        effective: res
      };
    }
    if (!AI_TOOL_SET.has(tid)) {
      return {
        allowed: false,
        reason: 'Tool "' + tid + '" is not implemented or allowed.',
        source: 'hard-ceiling',
        effective: res
      };
    }
    if (res.policy.allowedTools.indexOf(tid) === -1) {
      return {
        allowed: false,
        reason: 'Tool "' + tid + '" is disabled by organization/group AI policy.',
        source: res.source.allowedTools,
        effective: res
      };
    }
    if ((tid === 'hub.call_app' || tid === 'hub.open_app') && context.appSlug) {
      const slug = String(context.appSlug).trim().toLowerCase();
      if (res.policy.allowedApps.length > 0 && res.policy.allowedApps.indexOf(slug) === -1) {
        return {
          allowed: false,
          reason: 'App "' + slug + '" is not in allowedApps policy.',
          source: res.source.allowedApps,
          effective: res
        };
      }
      if (RCProtectedApps.isProtectedApp(slug) && !res.permissions.accessProtectedApps) {
        return {
          allowed: false,
          reason: 'Protected app "' + slug + '" requires accessProtectedApps permission.',
          source: 'permission:accessProtectedApps',
          effective: res
        };
      }
    }
    return {
      allowed: true,
      reason: '',
      requireApproval: res.policy.requireApproval,
      source: res.source.allowedTools,
      effective: res
    };
  }

  function getSiteVersionPolicy(orgId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org) return defaultSiteVersionPolicy();
    return cloneSiteVersionPolicy(org.siteVersionPolicy);
  }

  function setSiteVersionPolicy(orgId, actorUsername, policy, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const src = (policy && typeof policy === 'object') ? policy : {};
    const current = sanitizeSiteVersionPolicy(org.siteVersionPolicy);

    const validateList = function (arr, fieldLabel) {
      if (arr === undefined) return undefined;
      if (!Array.isArray(arr)) {
        throw new Error(fieldLabel + ' must be an array of version strings.');
      }
      const seen = new Set();
      for (let i = 0; i < arr.length; i++) {
        const raw = String(arr[i] || '').trim();
        const norm = normalizeSiteVersionId(raw);
        if (!norm) {
          throw new Error('Invalid website version "' + raw + '" in ' + fieldLabel + '. Only "latest", vN.0.0, and vN.M.0 branches are allowed.');
        }
        seen.add(norm);
      }
      return Array.from(seen).sort(compareSiteVersionIds);
    };

    const nextMode = src.mode !== undefined
      ? (src.mode === 'allowlist' ? 'allowlist' : (src.mode === 'all' ? 'all' : null))
      : current.mode;
    if (!nextMode) {
      throw new Error('Invalid site version policy mode. Expected "all" or "allowlist".');
    }
    const nextAllowMinor = src.allowMinor !== undefined ? Boolean(src.allowMinor) : current.allowMinor;
    const nextAllowed = validateList(src.allowedVersions, 'allowedVersions');
    const nextDenied = validateList(src.deniedVersions, 'deniedVersions');

    org.siteVersionPolicy = {
      mode: nextMode,
      allowMinor: nextAllowMinor,
      allowedVersions: nextAllowed !== undefined ? nextAllowed : current.allowedVersions,
      deniedVersions: nextDenied !== undefined ? nextDenied : current.deniedVersions
    };

    writeRegistry(reg, opts, { action: 'site-version-policy', orgId: orgId });
    return cloneSiteVersionPolicy(org.siteVersionPolicy);
  }

  function isSiteVersionAllowed(username, branchId, opts) {
    const id = normalizeSiteVersionId(branchId);
    if (!id) {
      return {
        allowed: false,
        reason: 'Invalid or unsupported website version (only latest, vN.0.0, and vN.M.0 are allowed).',
        orgName: null
      };
    }
    const ctx = getEffectiveContext(username, opts);
    if (!ctx || !ctx.org) {
      return { allowed: true, reason: 'no-org', orgName: null };
    }
    const policy = sanitizeSiteVersionPolicy(ctx.org.siteVersionPolicy);
    if (policy.mode === 'allowlist') {
      const effectiveAllowed = policy.allowedVersions.length > 0 ? policy.allowedVersions : ['latest'];
      if (effectiveAllowed.indexOf(id) !== -1) {
        return { allowed: true, reason: 'allowlist', orgName: ctx.org.name };
      }
      return {
        allowed: false,
        reason: 'Version "' + id + '" is not enabled by organization "' + ctx.org.name + '".',
        orgName: ctx.org.name
      };
    }
    if (policy.deniedVersions.indexOf(id) !== -1) {
      return {
        allowed: false,
        reason: 'Version "' + id + '" is blocked by organization "' + ctx.org.name + '".',
        orgName: ctx.org.name
      };
    }
    if (!policy.allowMinor && isMinorSiteVersionId(id)) {
      return {
        allowed: false,
        reason: 'Minor release versions (vN.M.0) are disabled by organization "' + ctx.org.name + '".',
        orgName: ctx.org.name
      };
    }
    return { allowed: true, reason: 'policy-all', orgName: ctx.org.name };
  }

  function filterAllowedSiteVersions(username, branches, opts) {
    if (!Array.isArray(branches)) return [];
    return branches.filter(function (b) {
      const id = typeof b === 'string' ? b : (b && (b.id || b.name || b.gitBranch));
      return isSiteVersionAllowed(username, id, opts).allowed;
    });
  }

  function getDeviceLock(opts) {
    const reg = readRegistry(opts);
    if (!reg.deviceLock) return null;
    const org = reg.orgs[reg.deviceLock.orgId];
    return {
      orgId: reg.deviceLock.orgId,
      orgName: org ? org.name : reg.deviceLock.orgId,
      lockedAt: reg.deviceLock.lockedAt,
      lockedBy: reg.deviceLock.lockedBy
    };
  }

  function isDeviceLocked(opts) {
    return getDeviceLock(opts) !== null;
  }

  function getUserOrgs(username, opts) {
    const uKey = normUser(username);
    if (!uKey) return [];
    const reg = readRegistry(opts);
    const out = [];
    Object.keys(reg.orgs).forEach(function (id) {
      const o = reg.orgs[id];
      const m = o.members[uKey];
      if (m) {
        out.push({
          org: cloneOrg(o),
          membership: cloneMember(m),
          isLockedOrg: Boolean(reg.deviceLock && reg.deviceLock.orgId === id)
        });
      }
    });
    return out.sort(function (a, b) { return a.org.name_lc.localeCompare(b.org.name_lc); });
  }

  function getEffectiveContext(username, opts) {
    const reg = readRegistry(opts);
    const uKey = normUser(username);
    const lock = reg.deviceLock;

    if (lock && reg.orgs[lock.orgId]) {
      const lockedOrg = reg.orgs[lock.orgId];
      const m = uKey ? lockedOrg.members[uKey] : null;
      if (m) {
        return {
          org: cloneOrg(lockedOrg),
          membership: cloneMember(m),
          role: m.role,
          permissions: computeEffectivePermissions(lockedOrg, m),
          groups: getGroupsForMember(lockedOrg, uKey).map(function (g) { return { id: g.id, name: g.name }; }),
          deviceLocked: true,
          allowedOnDevice: true
        };
      }
      return {
        org: cloneOrg(lockedOrg),
        membership: null,
        role: 'guest',
        permissions: clonePerms(ROLE_DEFAULTS.guest),
        groups: [],
        deviceLocked: true,
        allowedOnDevice: false
      };
    }

    if (uKey) {
      const preferredId = reg.activeOrgByUser[uKey];
      let targetOrg = (preferredId && reg.orgs[preferredId] && reg.orgs[preferredId].members[uKey])
        ? reg.orgs[preferredId]
        : null;
      if (!targetOrg) {
        const ids = Object.keys(reg.orgs).sort(function (a, b) {
          return reg.orgs[a].name_lc.localeCompare(reg.orgs[b].name_lc);
        });
        for (let i = 0; i < ids.length; i++) {
          if (reg.orgs[ids[i]].members[uKey]) {
            targetOrg = reg.orgs[ids[i]];
            break;
          }
        }
      }
      if (targetOrg) {
        const m = targetOrg.members[uKey];
        return {
          org: cloneOrg(targetOrg),
          membership: cloneMember(m),
          role: m.role,
          permissions: computeEffectivePermissions(targetOrg, m),
          groups: getGroupsForMember(targetOrg, uKey).map(function (g) { return { id: g.id, name: g.name }; }),
          deviceLocked: false,
          allowedOnDevice: true
        };
      }
    }

    return {
      org: null,
      membership: null,
      role: null,
      permissions: allTruePerms(),
      groups: [],
      deviceLocked: false,
      allowedOnDevice: true
    };
  }

  function setActiveOrgForUser(username, orgId, opts) {
    const uKey = normUser(username);
    if (!uKey) throw new Error('Username is required.');
    const reg = readRegistry(opts);
    if (reg.deviceLock && reg.deviceLock.orgId !== orgId) {
      throw new Error('This computer is locked to another organization.');
    }
    const org = requireOrg(reg, orgId);
    if (!org.members[uKey]) {
      throw new Error('User is not a member of that organization.');
    }
    reg.activeOrgByUser[uKey] = orgId;
    writeRegistry(reg, opts, { action: 'active-org', orgId: orgId });
    return cloneOrg(org);
  }

  function computeDefaultAppAccess(perms, cleanSlug) {
    if (!perms) return true;
    if (cleanSlug === 'marketplace') {
      return Boolean(perms.installApps);
    }
    if (cleanSlug === 'site-exporter') {
      return Boolean(perms.exportSite);
    }
    if (RCProtectedApps.isProtectedApp(cleanSlug)) {
      return Boolean(perms.accessProtectedApps);
    }
    return true;
  }

  function canUserAccessApp(username, slug, opts) {
    const ctx = getEffectiveContext(username, opts);
    if (!ctx.allowedOnDevice) {
      return {
        allowed: false,
        reason: 'This computer is locked to organization "' + (ctx.org ? ctx.org.name : '') + '". Only members of that organization can access apps.'
      };
    }
    const clean = String(slug || '').trim().toLowerCase();
    const uKey = normUser(username);
    if (ctx.org && ctx.membership && uKey) {
      if (ctx.org.appPolicies && ctx.org.appPolicies[clean]) {
        const override = ctx.org.appPolicies[clean][uKey];
        if (override === 'deny') {
          return {
            allowed: false,
            reason: 'Your organization administrator has restricted access to "' + clean + '".'
          };
        }
        if (override === 'allow') {
          return { allowed: true, reason: '' };
        }
      }
      const groupInfo = computeGroupAppDecision(ctx.org, uKey, clean);
      if (groupInfo.decision === 'deny') {
        return {
          allowed: false,
          reason: 'Access to "' + clean + '" is restricted by group policy (' + groupInfo.groupNames.join(', ') + ').'
        };
      }
      if (groupInfo.decision === 'allow') {
        return { allowed: true, reason: '' };
      }
    }
    if (clean === 'marketplace' && !ctx.permissions.installApps) {
      return {
        allowed: false,
        reason: 'Your organization permissions do not allow installing apps.'
      };
    }
    if (clean === 'site-exporter' && !ctx.permissions.exportSite) {
      return {
        allowed: false,
        reason: 'Your organization permissions do not allow using Site Exporter.'
      };
    }
    if (RCProtectedApps.isProtectedApp(clean) && !ctx.permissions.accessProtectedApps) {
      return {
        allowed: false,
        reason: 'Your organization permissions do not allow access to protected apps.'
      };
    }
    return { allowed: true, reason: '' };
  }

  function getAppPolicy(orgId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) return {};
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.appPolicies || !org.appPolicies[cleanSlug]) return {};
    const src = org.appPolicies[cleanSlug];
    const out = {};
    Object.keys(src).sort().forEach(function (uKey) {
      if (src[uKey] === 'allow' || src[uKey] === 'deny') {
        out[uKey] = src[uKey];
      }
    });
    return out;
  }

  function getMemberAppAccess(orgId, targetUsername, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const member = org.members[targetKey];
    if (!member) {
      throw new Error('Member not found in this organization.');
    }
    const effectivePerms = computeEffectivePermissions(org, member);
    const roleDefaultAllowed = computeDefaultAppAccess(effectivePerms, cleanSlug);
    const groupInfo = computeGroupAppDecision(org, targetKey, cleanSlug);
    const defaultAllowed = groupInfo.decision === 'allow'
      ? true
      : (groupInfo.decision === 'deny' ? false : roleDefaultAllowed);
    const policyMap = (org.appPolicies && org.appPolicies[cleanSlug]) || null;
    const rawOverride = policyMap ? policyMap[targetKey] : null;
    const override = (rawOverride === 'allow' || rawOverride === 'deny') ? rawOverride : null;
    return {
      override: override,
      groupDecision: groupInfo.decision,
      groupNames: groupInfo.groupNames,
      defaultAllowed: defaultAllowed,
      effectiveAllowed: override === 'allow' ? true : (override === 'deny' ? false : defaultAllowed)
    };
  }

  function requireGroup(org, groupId) {
    if (!org.groups || typeof org.groups !== 'object' || !groupId || !org.groups[groupId]) {
      throw new Error('Group not found in this organization.');
    }
    return org.groups[groupId];
  }

  function validateGroupName(name) {
    const trimmed = String(name || '').trim();
    if (trimmed.length < MIN_GROUP_NAME_LEN || trimmed.length > MAX_GROUP_NAME_LEN) {
      return {
        ok: false,
        error: 'Group name must be ' + MIN_GROUP_NAME_LEN + '-' + MAX_GROUP_NAME_LEN + ' characters.'
      };
    }
    return { ok: true, name: trimmed, name_lc: trimmed.toLowerCase() };
  }

  function listGroups(orgId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.groups) return [];
    return Object.keys(org.groups)
      .map(function (gid) { return cloneGroup(org.groups[gid]); })
      .sort(function (a, b) { return a.name_lc.localeCompare(b.name_lc); });
  }

  function getUserGroups(orgId, username, opts) {
    const uKey = normUser(username);
    if (!uKey) return [];
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org) return [];
    return getGroupsForMember(org, uKey).map(cloneGroup);
  }

  function createGroup(orgId, actorUsername, name, opts) {
    const v = validateGroupName(name);
    if (!v.ok) throw new Error(v.error);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    if (!org.groups || typeof org.groups !== 'object') {
      org.groups = Object.create(null);
    }
    const existingIds = Object.keys(org.groups);
    for (let i = 0; i < existingIds.length; i++) {
      if (org.groups[existingIds[i]].name_lc === v.name_lc) {
        throw new Error('A group with that name already exists in this organization.');
      }
    }
    const gid = 'grp_' + randomHex(8);
    org.groups[gid] = {
      id: gid,
      name: v.name,
      name_lc: v.name_lc,
      createdAt: new Date().toISOString(),
      createdBy: actor.username,
      members: [],
      serviceAccounts: [],
      permissions: Object.create(null),
      appPolicies: Object.create(null)
    };
    writeRegistry(reg, opts, { action: 'create-group', orgId: orgId, groupId: gid });
    return cloneGroup(org.groups[gid]);
  }

  function deleteGroup(orgId, actorUsername, groupId, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    requireGroup(org, groupId);
    delete org.groups[groupId];
    writeRegistry(reg, opts, { action: 'delete-group', orgId: orgId, groupId: groupId });
    return { deleted: true };
  }

  function listServiceAccounts(orgId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.serviceAccounts) return [];
    return Object.keys(org.serviceAccounts)
      .map(function (saId) { return cloneServiceAccount(org.serviceAccounts[saId]); })
      .sort(function (a, b) { return a.name_lc.localeCompare(b.name_lc); });
  }

  function getServiceAccount(orgId, serviceAccountId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.serviceAccounts || !org.serviceAccounts[serviceAccountId]) return null;
    return cloneServiceAccount(org.serviceAccounts[serviceAccountId]);
  }

  function getServiceAccountGroups(orgId, serviceAccountId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !serviceAccountId) return [];
    return getGroupsForServiceAccount(org, serviceAccountId).map(cloneGroup);
  }

  function createServiceAccount(orgId, actorUsername, params, opts) {
    const isStr = typeof params === 'string';
    const p = isStr ? { name: params } : (params && typeof params === 'object' ? params : {});
    const v = validateServiceAccountName(p.name);
    if (!v.ok) throw new Error(v.error);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    if (!org.serviceAccounts || typeof org.serviceAccounts !== 'object') {
      org.serviceAccounts = Object.create(null);
    }
    const existingIds = Object.keys(org.serviceAccounts);
    for (let i = 0; i < existingIds.length; i++) {
      if (org.serviceAccounts[existingIds[i]].name_lc === v.name_lc) {
        throw new Error('A service account with that name already exists in this organization.');
      }
    }
    const now = new Date().toISOString();
    const saId = 'sa_' + randomHex(8);
    const perms = clonePerms(p.permissions);
    perms.manageOrg = false;
    const appPolicies = Object.create(null);
    if (p.appPolicies && typeof p.appPolicies === 'object') {
      Object.keys(p.appPolicies).forEach(function (slugKey) {
        const cleanSlug = String(slugKey || '').trim().toLowerCase();
        const mode = p.appPolicies[slugKey];
        if (cleanSlug && (mode === 'allow' || mode === 'deny')) {
          appPolicies[cleanSlug] = mode;
        }
      });
    }
    const desc = typeof p.description === 'string'
      ? p.description.trim().slice(0, MAX_SERVICE_ACCOUNT_DESC_LEN)
      : '';
    org.serviceAccounts[saId] = {
      id: saId,
      name: v.name,
      name_lc: v.name_lc,
      description: desc,
      enabled: p.enabled !== false,
      permissions: perms,
      appPolicies: appPolicies,
      appApiPolicies: sanitizeServiceAccountAppApiPoliciesMap(p.appApiPolicies),
      createdAt: now,
      createdBy: actor.username,
      updatedAt: now,
      updatedBy: actor.username
    };
    if (Array.isArray(p.groupIds) && org.groups && typeof org.groups === 'object') {
      p.groupIds.forEach(function (gid) {
        const g = org.groups[gid];
        if (!g) throw new Error('Group not found in this organization.');
        if (!Array.isArray(g.serviceAccounts)) g.serviceAccounts = [];
        if (g.serviceAccounts.indexOf(saId) === -1) {
          g.serviceAccounts.push(saId);
          g.serviceAccounts.sort();
        }
      });
    }
    writeRegistry(reg, opts, { action: 'create-service-account', orgId: orgId, serviceAccountId: saId });
    return cloneServiceAccount(org.serviceAccounts[saId]);
  }

  function updateServiceAccount(orgId, actorUsername, serviceAccountId, patch, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const sa = requireServiceAccount(org, serviceAccountId);
    const p = patch && typeof patch === 'object' ? patch : {};
    if (p.name !== undefined) {
      const v = validateServiceAccountName(p.name);
      if (!v.ok) throw new Error(v.error);
      const existingIds = Object.keys(org.serviceAccounts);
      for (let i = 0; i < existingIds.length; i++) {
        const otherId = existingIds[i];
        if (otherId !== sa.id && org.serviceAccounts[otherId].name_lc === v.name_lc) {
          throw new Error('A service account with that name already exists in this organization.');
        }
      }
      sa.name = v.name;
      sa.name_lc = v.name_lc;
    }
    if (p.description !== undefined) {
      sa.description = String(p.description || '').trim().slice(0, MAX_SERVICE_ACCOUNT_DESC_LEN);
    }
    if (p.enabled !== undefined) {
      sa.enabled = Boolean(p.enabled);
    }
    sa.updatedAt = new Date().toISOString();
    sa.updatedBy = actor.username;
    writeRegistry(reg, opts, { action: 'update-service-account', orgId: orgId, serviceAccountId: sa.id });
    return cloneServiceAccount(sa);
  }

  function updateServiceAccountPermissions(orgId, actorUsername, serviceAccountId, partialPerms, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const sa = requireServiceAccount(org, serviceAccountId);
    const nextPerms = clonePerms(sa.permissions);
    if (partialPerms && typeof partialPerms === 'object') {
      GROUP_PERMISSION_KEYS.forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(partialPerms, k)) {
          nextPerms[k] = Boolean(partialPerms[k]);
        }
      });
    }
    nextPerms.manageOrg = false;
    sa.permissions = nextPerms;
    sa.updatedAt = new Date().toISOString();
    sa.updatedBy = actor.username;
    writeRegistry(reg, opts, { action: 'update-service-account-perms', orgId: orgId, serviceAccountId: sa.id });
    return cloneServiceAccount(sa);
  }

  function setServiceAccountAppAccess(orgId, actorUsername, serviceAccountId, slug, mode, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) throw new Error('App slug is required.');
    let normalizedMode = null;
    if (mode === null || mode === undefined || mode === '' || mode === 'default' || mode === 'inherit') {
      normalizedMode = null;
    } else if (mode === 'allow' || mode === 'deny') {
      normalizedMode = mode;
    } else {
      throw new Error('Invalid access mode: ' + mode);
    }
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const sa = requireServiceAccount(org, serviceAccountId);
    if (!sa.appPolicies || typeof sa.appPolicies !== 'object') {
      sa.appPolicies = Object.create(null);
    }
    if (normalizedMode === null) {
      delete sa.appPolicies[cleanSlug];
    } else {
      sa.appPolicies[cleanSlug] = normalizedMode;
    }
    sa.updatedAt = new Date().toISOString();
    sa.updatedBy = actor.username;
    writeRegistry(reg, opts, { action: 'service-account-app-policy', orgId: orgId, serviceAccountId: sa.id, slug: cleanSlug, mode: normalizedMode });
    return { serviceAccountId: sa.id, slug: cleanSlug, mode: normalizedMode };
  }

  function getServiceAccountAppApiPolicy(orgId, serviceAccountId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !cleanSlug || !org.serviceAccounts || !org.serviceAccounts[serviceAccountId]) {
      return { enabled: true, read: true, write: false, isDefault: true };
    }
    const sa = org.serviceAccounts[serviceAccountId];
    const entry = sa.appApiPolicies && sa.appApiPolicies[cleanSlug];
    if (!entry) {
      return { enabled: true, read: true, write: false, isDefault: true };
    }
    const clean = sanitizeServiceAccountAppApiPolicyEntry(entry);
    return {
      enabled: clean.enabled,
      read: clean.read,
      write: clean.write,
      isDefault: isDefaultServiceAccountAppApiPolicy(clean)
    };
  }

  function setServiceAccountAppApiPolicy(orgId, actorUsername, serviceAccountId, slug, patch, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) throw new Error('App slug is required.');
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const sa = requireServiceAccount(org, serviceAccountId);
    if (!sa.appApiPolicies || typeof sa.appApiPolicies !== 'object') {
      sa.appApiPolicies = Object.create(null);
    }
    const existing = sa.appApiPolicies[cleanSlug]
      ? sanitizeServiceAccountAppApiPolicyEntry(sa.appApiPolicies[cleanSlug])
      : { enabled: true, read: true, write: false };
    const p = patch && typeof patch === 'object' ? patch : {};
    const next = {
      enabled: p.enabled !== undefined ? Boolean(p.enabled) : existing.enabled,
      read: p.read !== undefined ? Boolean(p.read) : existing.read,
      write: p.write !== undefined ? Boolean(p.write) : existing.write
    };
    if (Array.isArray(p.permissions)) {
      const perms = p.permissions.map(function (x) { return String(x || '').trim().toLowerCase(); });
      next.read = perms.indexOf('read') !== -1 || perms.indexOf('write') !== -1;
      next.write = perms.indexOf('write') !== -1;
    }
    if (isDefaultServiceAccountAppApiPolicy(next)) {
      delete sa.appApiPolicies[cleanSlug];
    } else {
      sa.appApiPolicies[cleanSlug] = next;
    }
    sa.updatedAt = new Date().toISOString();
    sa.updatedBy = actor.username;
    writeRegistry(reg, opts, {
      action: 'service-account-app-api-policy',
      orgId: orgId,
      serviceAccountId: sa.id,
      slug: cleanSlug,
      policy: next
    });
    return {
      serviceAccountId: sa.id,
      slug: cleanSlug,
      enabled: next.enabled,
      read: next.read,
      write: next.write,
      isDefault: isDefaultServiceAccountAppApiPolicy(next)
    };
  }

  function deleteServiceAccount(orgId, actorUsername, serviceAccountId, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    requireServiceAccount(org, serviceAccountId);
    delete org.serviceAccounts[serviceAccountId];
    deleteServiceAccountFromOrgGroups(org, serviceAccountId);
    writeRegistry(reg, opts, { action: 'delete-service-account', orgId: orgId, serviceAccountId: serviceAccountId });
    return { deleted: true };
  }

  function setGroupServiceAccounts(orgId, actorUsername, groupId, serviceAccountIds, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    const list = Array.isArray(serviceAccountIds) ? serviceAccountIds : [];
    const seen = new Set();
    list.forEach(function (saId) {
      const id = String(saId || '').trim();
      if (!id) return;
      if (!org.serviceAccounts || !org.serviceAccounts[id]) {
        throw new Error('Service account "' + id + '" not found in this organization.');
      }
      seen.add(id);
    });
    group.serviceAccounts = Array.from(seen).sort();
    writeRegistry(reg, opts, { action: 'group-service-accounts', orgId: orgId, groupId: groupId });
    return cloneGroup(group);
  }

  function addGroupServiceAccount(orgId, actorUsername, groupId, serviceAccountId, opts) {
    const id = String(serviceAccountId || '').trim();
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    requireServiceAccount(org, id);
    if (!Array.isArray(group.serviceAccounts)) group.serviceAccounts = [];
    if (group.serviceAccounts.indexOf(id) === -1) {
      group.serviceAccounts.push(id);
      group.serviceAccounts.sort();
      writeRegistry(reg, opts, { action: 'group-add-service-account', orgId: orgId, groupId: groupId, serviceAccountId: id });
    }
    return cloneGroup(group);
  }

  function removeGroupServiceAccount(orgId, actorUsername, groupId, serviceAccountId, opts) {
    const id = String(serviceAccountId || '').trim();
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    if (!Array.isArray(group.serviceAccounts)) group.serviceAccounts = [];
    const idx = group.serviceAccounts.indexOf(id);
    if (idx !== -1) {
      group.serviceAccounts.splice(idx, 1);
      writeRegistry(reg, opts, { action: 'group-remove-service-account', orgId: orgId, groupId: groupId, serviceAccountId: id });
    }
    return cloneGroup(group);
  }

  function getServiceAccountEffectiveContext(orgId, serviceAccountId, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const sa = requireServiceAccount(org, serviceAccountId);
    return {
      org: cloneOrg(org),
      serviceAccount: cloneServiceAccount(sa),
      enabled: sa.enabled !== false,
      permissions: computeServiceAccountEffectivePermissions(org, sa),
      groups: getGroupsForServiceAccount(org, sa.id).map(function (g) { return { id: g.id, name: g.name }; })
    };
  }

  function getServiceAccountAppAccess(orgId, serviceAccountId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const sa = requireServiceAccount(org, serviceAccountId);
    const enabled = sa.enabled !== false;
    const effectivePerms = computeServiceAccountEffectivePermissions(org, sa);
    const permDefaultAllowed = computeServiceAccountDefaultAppAccess(effectivePerms, cleanSlug);
    const groupInfo = computeGroupAppDecisionForServiceAccount(org, sa.id, cleanSlug);
    const defaultAllowed = groupInfo.decision === 'allow'
      ? true
      : (groupInfo.decision === 'deny' ? false : permDefaultAllowed);
    const rawOverride = (sa.appPolicies && sa.appPolicies[cleanSlug]) || null;
    const override = (rawOverride === 'allow' || rawOverride === 'deny') ? rawOverride : null;
    const effectiveAllowed = enabled
      ? (override === 'allow' ? true : (override === 'deny' ? false : defaultAllowed))
      : false;
    return {
      enabled: enabled,
      override: override,
      groupDecision: groupInfo.decision,
      groupNames: groupInfo.groupNames,
      defaultAllowed: defaultAllowed,
      effectiveAllowed: effectiveAllowed
    };
  }

  function canServiceAccountAccessApp(orgId, serviceAccountId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org) {
      return { allowed: false, reason: 'Organization not found.' };
    }
    const sa = org.serviceAccounts && org.serviceAccounts[serviceAccountId];
    if (!sa) {
      return { allowed: false, reason: 'Service account not found in this organization.' };
    }
    if (sa.enabled === false) {
      return { allowed: false, reason: 'Service account "' + sa.name + '" is disabled.' };
    }
    const rawOverride = (sa.appPolicies && sa.appPolicies[cleanSlug]) || null;
    if (rawOverride === 'deny') {
      return { allowed: false, reason: 'Service account "' + sa.name + '" is explicitly denied access to "' + cleanSlug + '".' };
    }
    if (rawOverride === 'allow') {
      return { allowed: true, reason: '' };
    }
    const groupInfo = computeGroupAppDecisionForServiceAccount(org, sa.id, cleanSlug);
    if (groupInfo.decision === 'deny') {
      return {
        allowed: false,
        reason: 'Access to "' + cleanSlug + '" is restricted by group policy (' + groupInfo.groupNames.join(', ') + ').'
      };
    }
    if (groupInfo.decision === 'allow') {
      return { allowed: true, reason: '' };
    }
    const effectivePerms = computeServiceAccountEffectivePermissions(org, sa);
    if (computeServiceAccountDefaultAppAccess(effectivePerms, cleanSlug)) {
      return { allowed: true, reason: '' };
    }
    return {
      allowed: false,
      reason: 'Service account "' + sa.name + '" does not have permission to access "' + cleanSlug + '".'
    };
  }

  function isServiceAccountAppApiAllowed(orgId, serviceAccountId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const appAccess = canServiceAccountAccessApp(orgId, serviceAccountId, cleanSlug, opts);
    if (!appAccess.allowed) {
      return {
        allowed: false,
        reason: appAccess.reason,
        permissions: { read: false, write: false }
      };
    }
    const policy = getServiceAccountAppApiPolicy(orgId, serviceAccountId, cleanSlug, opts);
    if (!policy.enabled) {
      return {
        allowed: false,
        reason: 'API access for app "' + cleanSlug + '" is disabled for this service account.',
        permissions: { read: false, write: false }
      };
    }
    const wantsWrite = opts && opts.readOnly === false;
    if (wantsWrite && !policy.write) {
      return {
        allowed: false,
        reason: 'Write API permission for app "' + cleanSlug + '" is disabled for this service account.',
        permissions: { read: policy.read, write: false }
      };
    }
    if (!wantsWrite && !policy.read) {
      return {
        allowed: false,
        reason: 'Read API permission for app "' + cleanSlug + '" is disabled for this service account.',
        permissions: { read: false, write: policy.write }
      };
    }
    return {
      allowed: true,
      permissions: { read: policy.read, write: policy.write }
    };
  }

  function setGroupMembers(orgId, actorUsername, groupId, usernames, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    const list = Array.isArray(usernames) ? usernames : [];
    const seen = new Set();
    list.forEach(function (name) {
      const uKey = normUser(name);
      if (!uKey) return;
      if (!org.members[uKey]) {
        throw new Error('User "' + name + '" is not a member of this organization.');
      }
      seen.add(uKey);
    });
    group.members = Array.from(seen).sort();
    writeRegistry(reg, opts, { action: 'group-members', orgId: orgId, groupId: groupId });
    return cloneGroup(group);
  }

  function addGroupMember(orgId, actorUsername, groupId, targetUsername, opts) {
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    if (!targetKey || !org.members[targetKey]) {
      throw new Error('Member not found in this organization.');
    }
    if (group.members.indexOf(targetKey) === -1) {
      group.members.push(targetKey);
      group.members.sort();
      writeRegistry(reg, opts, { action: 'group-add-member', orgId: orgId, groupId: groupId, username: targetUsername });
    }
    return cloneGroup(group);
  }

  function removeGroupMember(orgId, actorUsername, groupId, targetUsername, opts) {
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    const idx = group.members.indexOf(targetKey);
    if (idx !== -1) {
      group.members.splice(idx, 1);
      writeRegistry(reg, opts, { action: 'group-remove-member', orgId: orgId, groupId: groupId, username: targetUsername });
    }
    return cloneGroup(group);
  }

  function updateGroupPermissions(orgId, actorUsername, groupId, partialPerms, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    if (!group.permissions || typeof group.permissions !== 'object') {
      group.permissions = Object.create(null);
    }
    if (partialPerms && typeof partialPerms === 'object') {
      Object.keys(partialPerms).forEach(function (k) {
        if (!GROUP_PERMISSION_SET.has(k)) return;
        const val = partialPerms[k];
        if (val === true || val === false) {
          group.permissions[k] = val;
        } else if (val === null || val === undefined || val === 'inherit' || val === 'default' || val === '') {
          delete group.permissions[k];
        } else {
          throw new Error('Invalid group permission value for ' + k + '.');
        }
      });
    }
    writeRegistry(reg, opts, { action: 'group-perms', orgId: orgId, groupId: groupId });
    return cloneGroup(group);
  }

  function setGroupAppAccess(orgId, actorUsername, groupId, slug, mode, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) throw new Error('App slug is required.');
    let normalizedMode = null;
    if (mode === null || mode === undefined || mode === '' || mode === 'default' || mode === 'inherit') {
      normalizedMode = null;
    } else if (mode === 'allow' || mode === 'deny') {
      normalizedMode = mode;
    } else {
      throw new Error('Invalid access mode: ' + mode);
    }
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const group = requireGroup(org, groupId);
    if (!group.appPolicies || typeof group.appPolicies !== 'object') {
      group.appPolicies = Object.create(null);
    }
    if (normalizedMode === null) {
      delete group.appPolicies[cleanSlug];
    } else {
      group.appPolicies[cleanSlug] = normalizedMode;
    }
    writeRegistry(reg, opts, { action: 'group-app-policy', orgId: orgId, groupId: groupId, slug: cleanSlug, mode: normalizedMode });
    return { groupId: groupId, slug: cleanSlug, mode: normalizedMode };
  }

  function getGroupAppPolicy(orgId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) return {};
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.groups) return {};
    const out = {};
    Object.keys(org.groups).sort().forEach(function (gid) {
      const g = org.groups[gid];
      const mode = g && g.appPolicies && g.appPolicies[cleanSlug];
      if (mode === 'allow' || mode === 'deny') {
        out[gid] = mode;
      }
    });
    return out;
  }

  function deleteUserFromOrgGroups(org, uKey) {
    if (!org || !org.groups || typeof org.groups !== 'object') return false;
    let changed = false;
    Object.keys(org.groups).forEach(function (gid) {
      const g = org.groups[gid];
      if (!g || !Array.isArray(g.members)) return;
      const idx = g.members.indexOf(uKey);
      if (idx !== -1) {
        g.members.splice(idx, 1);
        changed = true;
      }
    });
    return changed;
  }

  function setMemberAppAccess(orgId, actorUsername, targetUsername, slug, mode, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) throw new Error('App slug is required.');
    const targetKey = normUser(targetUsername);
    if (!targetKey) throw new Error('Target username is required.');

    let normalizedMode = null;
    if (mode === null || mode === undefined || mode === '' || mode === 'default') {
      normalizedMode = null;
    } else if (mode === 'allow' || mode === 'deny') {
      normalizedMode = mode;
    } else {
      throw new Error('Invalid access mode: ' + mode);
    }

    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');

    if (!org.appPolicies || typeof org.appPolicies !== 'object') {
      org.appPolicies = Object.create(null);
    }
    if (normalizedMode === null) {
      if (org.appPolicies[cleanSlug]) {
        delete org.appPolicies[cleanSlug][targetKey];
        if (Object.keys(org.appPolicies[cleanSlug]).length === 0) {
          delete org.appPolicies[cleanSlug];
        }
      }
    } else {
      if (!org.appPolicies[cleanSlug] || typeof org.appPolicies[cleanSlug] !== 'object') {
        org.appPolicies[cleanSlug] = Object.create(null);
      }
      org.appPolicies[cleanSlug][targetKey] = normalizedMode;
    }

    writeRegistry(reg, opts, {
      action: 'app-policy',
      orgId: orgId,
      slug: cleanSlug,
      username: target.username,
      mode: normalizedMode
    });
    return { slug: cleanSlug, username: target.username, mode: normalizedMode };
  }

  function sanitizeAppApiPolicyEntry(raw) {
    if (!raw || typeof raw !== 'object') {
      return { enabled: true, read: true, write: true };
    }
    const enabled = raw.enabled !== false;
    let read = raw.read;
    let write = raw.write;
    if (Array.isArray(raw.permissions)) {
      const perms = raw.permissions.map(function (p) { return String(p || '').trim().toLowerCase(); });
      if (read === undefined) read = perms.indexOf('read') !== -1 || perms.indexOf('write') !== -1;
      if (write === undefined) write = perms.indexOf('write') !== -1;
    }
    const finalWrite = write === undefined ? true : Boolean(write);
    const finalRead = read === undefined ? true : Boolean(read);
    return {
      enabled: enabled,
      read: finalWrite && read === undefined ? true : finalRead,
      write: finalWrite
    };
  }

  function isDefaultAppApiPolicy(entry) {
    return Boolean(entry && entry.enabled === true && entry.read === true && entry.write === true);
  }

  function sanitizeAppApiPoliciesMap(raw, members) {
    const out = Object.create(null);
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (slugKey) {
      const cleanSlug = String(slugKey || '').trim().toLowerCase();
      const map = raw[slugKey];
      if (!cleanSlug || !map || typeof map !== 'object') return;
      const cleanMap = Object.create(null);
      let hasEntry = false;
      Object.keys(map).forEach(function (uKey) {
        const cleanUser = normUser(uKey);
        if (!cleanUser || (members && !members[cleanUser])) return;
        const entry = sanitizeAppApiPolicyEntry(map[uKey]);
        if (!isDefaultAppApiPolicy(entry)) {
          cleanMap[cleanUser] = entry;
          hasEntry = true;
        }
      });
      if (hasEntry) {
        out[cleanSlug] = cleanMap;
      }
    });
    return out;
  }

  function cloneAppApiPoliciesMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).sort().forEach(function (slugKey) {
      const map = raw[slugKey];
      if (!map || typeof map !== 'object') return;
      const plainMap = {};
      let hasEntry = false;
      Object.keys(map).sort().forEach(function (uKey) {
        const entry = sanitizeAppApiPolicyEntry(map[uKey]);
        if (!isDefaultAppApiPolicy(entry)) {
          plainMap[uKey] = entry;
          hasEntry = true;
        }
      });
      if (hasEntry) {
        out[slugKey] = plainMap;
      }
    });
    return out;
  }

  function getAppApiPolicy(orgId, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) return {};
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !org.appApiPolicies || !org.appApiPolicies[cleanSlug]) return {};
    const src = org.appApiPolicies[cleanSlug];
    const out = {};
    Object.keys(src).forEach(function (uKey) {
      out[uKey] = sanitizeAppApiPolicyEntry(src[uKey]);
    });
    return out;
  }

  function getMemberAppApiPolicy(orgId, targetUsername, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org || !cleanSlug || !targetKey) {
      return { enabled: true, read: true, write: true, isDefault: true };
    }
    const entry = org.appApiPolicies && org.appApiPolicies[cleanSlug] && org.appApiPolicies[cleanSlug][targetKey];
    if (!entry) {
      return { enabled: true, read: true, write: true, isDefault: true };
    }
    const clean = sanitizeAppApiPolicyEntry(entry);
    return {
      enabled: clean.enabled,
      read: clean.read,
      write: clean.write,
      isDefault: isDefaultAppApiPolicy(clean)
    };
  }

  function setMemberAppApiPolicy(orgId, actorUsername, targetUsername, slug, patch, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    if (!cleanSlug) throw new Error('App slug is required.');
    const targetKey = normUser(targetUsername);
    if (!targetKey) throw new Error('Target username is required.');

    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');

    if (!org.appApiPolicies || typeof org.appApiPolicies !== 'object') {
      org.appApiPolicies = Object.create(null);
    }

    const existing = (org.appApiPolicies[cleanSlug] && org.appApiPolicies[cleanSlug][targetKey])
      ? sanitizeAppApiPolicyEntry(org.appApiPolicies[cleanSlug][targetKey])
      : { enabled: true, read: true, write: true };

    const p = patch && typeof patch === 'object' ? patch : {};
    const next = {
      enabled: p.enabled !== undefined ? Boolean(p.enabled) : existing.enabled,
      read: p.read !== undefined ? Boolean(p.read) : existing.read,
      write: p.write !== undefined ? Boolean(p.write) : existing.write
    };
    if (Array.isArray(p.permissions)) {
      const perms = p.permissions.map(function (x) { return String(x || '').trim().toLowerCase(); });
      next.read = perms.indexOf('read') !== -1 || perms.indexOf('write') !== -1;
      next.write = perms.indexOf('write') !== -1;
    }

    if (isDefaultAppApiPolicy(next)) {
      if (org.appApiPolicies[cleanSlug]) {
        delete org.appApiPolicies[cleanSlug][targetKey];
        if (Object.keys(org.appApiPolicies[cleanSlug]).length === 0) {
          delete org.appApiPolicies[cleanSlug];
        }
      }
    } else {
      if (!org.appApiPolicies[cleanSlug] || typeof org.appApiPolicies[cleanSlug] !== 'object') {
        org.appApiPolicies[cleanSlug] = Object.create(null);
      }
      org.appApiPolicies[cleanSlug][targetKey] = next;
    }

    writeRegistry(reg, opts, {
      action: 'app-api-policy',
      orgId: orgId,
      slug: cleanSlug,
      username: target.username,
      policy: next
    });
    return {
      slug: cleanSlug,
      username: target.username,
      enabled: next.enabled,
      read: next.read,
      write: next.write,
      isDefault: isDefaultAppApiPolicy(next)
    };
  }

  function isAppApiAllowed(username, slug, opts) {
    const cleanSlug = String(slug || '').trim().toLowerCase();
    const uKey = normUser(username);
    if (!uKey || !cleanSlug) {
      return { allowed: true, permissions: { read: true, write: true } };
    }
    let ctx;
    try {
      ctx = getEffectiveContext(username, opts);
    } catch (_e) {
      return { allowed: true, permissions: { read: true, write: true } };
    }
    if (!ctx || !ctx.org) {
      return { allowed: true, permissions: { read: true, write: true } };
    }
    const entry = ctx.org.appApiPolicies && ctx.org.appApiPolicies[cleanSlug] && ctx.org.appApiPolicies[cleanSlug][uKey];
    if (!entry) {
      return { allowed: true, permissions: { read: true, write: true } };
    }
    const policy = sanitizeAppApiPolicyEntry(entry);
    if (!policy.enabled) {
      return {
        allowed: false,
        reason: 'API access for app "' + cleanSlug + '" is disabled by your organization administrator.',
        permissions: { read: false, write: false }
      };
    }
    const wantsWrite = opts && opts.readOnly === false;
    if (wantsWrite && !policy.write) {
      return {
        allowed: false,
        reason: 'Write API permission for app "' + cleanSlug + '" is disabled by your organization administrator.',
        permissions: { read: policy.read, write: false }
      };
    }
    if (!wantsWrite && !policy.read) {
      return {
        allowed: false,
        reason: 'Read API permission for app "' + cleanSlug + '" is disabled by your organization administrator.',
        permissions: { read: false, write: policy.write }
      };
    }
    return {
      allowed: true,
      permissions: { read: policy.read, write: policy.write }
    };
  }

  function deleteUserFromOrgAppPolicies(org, uKey) {
    let changed = false;
    if (org && org.appPolicies && typeof org.appPolicies === 'object') {
      Object.keys(org.appPolicies).forEach(function (slugKey) {
        const map = org.appPolicies[slugKey];
        if (map && Object.prototype.hasOwnProperty.call(map, uKey)) {
          delete map[uKey];
          changed = true;
          if (Object.keys(map).length === 0) {
            delete org.appPolicies[slugKey];
          }
        }
      });
    }
    if (org && org.appApiPolicies && typeof org.appApiPolicies === 'object') {
      Object.keys(org.appApiPolicies).forEach(function (slugKey) {
        const map = org.appApiPolicies[slugKey];
        if (map && Object.prototype.hasOwnProperty.call(map, uKey)) {
          delete map[uKey];
          changed = true;
          if (Object.keys(map).length === 0) {
            delete org.appApiPolicies[slugKey];
          }
        }
      });
    }
    return changed;
  }

  function createOrg(name, creatorUsername, opts) {
    const options = opts || {};
    const v = validateOrgName(name);
    if (!v.ok) throw new Error(v.error);
    const creator = String(creatorUsername || '').trim();
    const creatorKey = normUser(creator);
    if (!creatorKey) throw new Error('A signed-in user is required to create an organization.');

    const reg = readRegistry(options);
    if (reg.deviceLock) {
      const locked = reg.orgs[reg.deviceLock.orgId];
      throw new Error('This computer is locked to organization "' + (locked ? locked.name : reg.deviceLock.orgId) + '".');
    }
    const existingIds = Object.keys(reg.orgs);
    for (let i = 0; i < existingIds.length; i++) {
      if (reg.orgs[existingIds[i]].name_lc === v.name_lc) {
        throw new Error('An organization with that name already exists on this device.');
      }
    }

    const now = new Date().toISOString();
    const orgId = 'org_' + randomHex(8);
    const roles = defaultOrgRoles();
    const defaultRole = resolveDefaultRole(roles, options.defaultRole);
    const members = Object.create(null);
    members[creatorKey] = {
      username: creator,
      username_lc: creatorKey,
      role: ADMIN_ROLE_KEY,
      permissions: getRolePermsFromOrg({ roles: roles }, ADMIN_ROLE_KEY),
      updatedAt: now,
      updatedBy: creator
    };
    reg.orgs[orgId] = {
      id: orgId,
      name: v.name,
      name_lc: v.name_lc,
      createdAt: now,
      createdBy: creator,
      defaultRole: defaultRole,
      roles: roles,
      members: members,
      serviceAccounts: Object.create(null),
      appPolicies: Object.create(null),
      appApiPolicies: Object.create(null),
      groups: Object.create(null),
      siteVersionPolicy: defaultSiteVersionPolicy(),
      aiConnectors: defaultOrgAiPolicy()
    };
    reg.activeOrgByUser[creatorKey] = orgId;
    if (options.lockDevice === true) {
      reg.deviceLock = {
        orgId: orgId,
        lockedAt: now,
        lockedBy: creator
      };
    }
    writeRegistry(reg, options, { action: 'create-org', orgId: orgId });
    return cloneOrg(reg.orgs[orgId]);
  }

  function listRoles(orgId, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    if (!org) return [];
    const roles = cloneRolesMap(org.roles);
    return Object.keys(roles).map(function (k) { return roles[k]; });
  }

  function getOrgRolePermissions(orgId, roleName, opts) {
    const reg = readRegistry(opts);
    const org = reg.orgs[orgId];
    return getRolePermsFromOrg(org, roleName);
  }

  function createRole(orgId, actorUsername, label, permissions, opts) {
    const v = validateRoleName(label);
    if (!v.ok) throw new Error(v.error);
    const iconCheck = validateRoleIcon(opts && opts.icon);
    if (!iconCheck.ok) throw new Error(iconCheck.error);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (!org.roles || typeof org.roles !== 'object') {
      org.roles = defaultOrgRoles();
    }
    if (org.roles[v.name]) {
      throw new Error('A role with that name already exists in this organization.');
    }
    const roleEntry = {
      name: v.name,
      label: v.label,
      permissions: clonePerms(permissions)
    };
    if (iconCheck.icon) {
      roleEntry.icon = iconCheck.icon;
    }
    org.roles[v.name] = roleEntry;
    writeRegistry(reg, opts, { action: 'create-role', orgId: orgId, role: v.name });
    const result = { name: v.name, label: v.label, permissions: clonePerms(roleEntry.permissions) };
    if (roleEntry.icon) result.icon = roleEntry.icon;
    return result;
  }

  function updateRoleIcon(orgId, actorUsername, roleName, iconDataUrl, opts) {
    const key = normalizeRoleKey(roleName);
    const iconCheck = validateRoleIcon(iconDataUrl);
    if (!iconCheck.ok) throw new Error(iconCheck.error);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (!org.roles || !org.roles[key]) {
      throw new Error('Role not found in this organization.');
    }
    if (iconCheck.icon) {
      org.roles[key].icon = iconCheck.icon;
    } else {
      delete org.roles[key].icon;
    }
    writeRegistry(reg, opts, { action: 'update-role-icon', orgId: orgId, role: key });
    const result = {
      name: key,
      label: org.roles[key].label,
      permissions: clonePerms(org.roles[key].permissions)
    };
    if (org.roles[key].icon) result.icon = org.roles[key].icon;
    return result;
  }

  function updateRolePermissions(orgId, actorUsername, roleName, partialPerms, opts) {
    const key = normalizeRoleKey(roleName);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (!org.roles || !org.roles[key]) {
      throw new Error('Role not found in this organization.');
    }
    const nextPerms = clonePerms(org.roles[key].permissions);
    if (partialPerms && typeof partialPerms === 'object') {
      PERMISSION_KEYS.forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(partialPerms, k)) {
          nextPerms[k] = Boolean(partialPerms[k]);
        }
      });
    }
    if (key === ADMIN_ROLE_KEY && !nextPerms.manageOrg) {
      throw new Error('Cannot remove Manage Organization from the Administrator role.');
    }
    org.roles[key].permissions = nextPerms;
    writeRegistry(reg, opts, { action: 'update-role-perms', orgId: orgId, role: key });
    return { name: key, label: org.roles[key].label, permissions: clonePerms(nextPerms) };
  }

  function deleteRole(orgId, actorUsername, roleName, opts) {
    const key = normalizeRoleKey(roleName);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (!org.roles || !org.roles[key]) {
      throw new Error('Role not found in this organization.');
    }
    if (key === ADMIN_ROLE_KEY) {
      throw new Error('Cannot delete the Administrator role.');
    }
    const remainingNonAdmin = Object.keys(org.roles).filter(function (k) {
      return k !== key && !org.roles[k].permissions.manageOrg;
    });
    if (remainingNonAdmin.length === 0) {
      throw new Error('Cannot delete the last non-administrator role in this organization.');
    }
    delete org.roles[key];
    if (org.defaultRole === key) {
      org.defaultRole = resolveDefaultRole(org.roles, null);
    }
    Object.keys(org.members).forEach(function (uKey) {
      if (org.members[uKey].role === key) {
        org.members[uKey].role = org.defaultRole;
      }
    });
    writeRegistry(reg, opts, { action: 'delete-role', orgId: orgId, role: key });
    return { deleted: true, defaultRole: org.defaultRole };
  }

  function joinOrg(orgId, username, opts) {
    const options = opts || {};
    const uname = String(username || '').trim();
    const uKey = normUser(uname);
    if (!uKey) throw new Error('Username is required.');
    const reg = readRegistry(options);
    if (reg.deviceLock && reg.deviceLock.orgId !== orgId) {
      throw new Error('This computer is locked to a different organization.');
    }
    const org = requireOrg(reg, orgId);
    if (org.members[uKey]) {
      return cloneMember(org.members[uKey]);
    }
    // Never allow self-promoting above the org's defaultRole permissions when joining.
    const defaultRoleKey = resolveDefaultRole(org.roles, org.defaultRole);
    const defaultPerms = getRolePermsFromOrg(org, defaultRoleKey);
    const reqKey = normalizeRoleKey(options.requestedRole);
    let role = defaultRoleKey;
    if (reqKey && org.roles[reqKey] && reqKey !== defaultRoleKey && !org.roles[reqKey].permissions.manageOrg) {
      const reqPerms = org.roles[reqKey].permissions;
      const isSubsetOrEqual = PERMISSION_KEYS.every(function (k) {
        return !reqPerms[k] || Boolean(defaultPerms[k]);
      });
      if (isSubsetOrEqual) {
        role = reqKey;
      }
    }
    const now = new Date().toISOString();
    org.members[uKey] = {
      username: uname,
      username_lc: uKey,
      role: role,
      permissions: getRolePermsFromOrg(org, role),
      updatedAt: now,
      updatedBy: uname
    };
    reg.activeOrgByUser[uKey] = orgId;
    writeRegistry(reg, options, { action: 'join-org', orgId: orgId, username: uname });
    return cloneMember(org.members[uKey]);
  }

  function addMember(orgId, actorUsername, targetUsername, role, opts) {
    const target = String(targetUsername || '').trim();
    const targetKey = normUser(target);
    if (!targetKey) throw new Error('Target username is required.');
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const reqKey = normalizeRoleKey(role);
    const assignedRole = (reqKey && org.roles[reqKey]) ? reqKey : resolveDefaultRole(org.roles, org.defaultRole);
    const now = new Date().toISOString();
    org.members[targetKey] = {
      username: target,
      username_lc: targetKey,
      role: assignedRole,
      permissions: getRolePermsFromOrg(org, assignedRole),
      updatedAt: now,
      updatedBy: actor.username
    };
    if (!reg.activeOrgByUser[targetKey]) {
      reg.activeOrgByUser[targetKey] = orgId;
    }
    writeRegistry(reg, opts, { action: 'add-member', orgId: orgId, username: target });
    return cloneMember(org.members[targetKey]);
  }

  function updateMemberRole(orgId, actorUsername, targetUsername, newRole, opts) {
    const roleKey = normalizeRoleKey(newRole);
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    if (!org.roles || !org.roles[roleKey]) throw new Error('Invalid role: ' + newRole);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');
    const nextPerms = getRolePermsFromOrg(org, roleKey);
    if (target.permissions.manageOrg && !nextPerms.manageOrg && countManagers(org) <= 1) {
      throw new Error('Cannot demote the last administrator of an organization.');
    }
    target.role = roleKey;
    target.permissions = nextPerms;
    target.updatedAt = new Date().toISOString();
    target.updatedBy = actor.username;
    writeRegistry(reg, opts, { action: 'update-role', orgId: orgId, username: target.username });
    return cloneMember(target);
  }

  function updateMemberPermissions(orgId, actorUsername, targetUsername, partialPerms, opts) {
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');
    const nextPerms = clonePerms(target.permissions);
    if (partialPerms && typeof partialPerms === 'object') {
      PERMISSION_KEYS.forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(partialPerms, k)) {
          nextPerms[k] = Boolean(partialPerms[k]);
        }
      });
    }
    if (target.permissions.manageOrg && !nextPerms.manageOrg && countManagers(org) <= 1) {
      throw new Error('Cannot remove Manage Organization from the last administrator.');
    }
    target.permissions = nextPerms;
    target.updatedAt = new Date().toISOString();
    target.updatedBy = actor.username;
    writeRegistry(reg, opts, { action: 'update-perms', orgId: orgId, username: target.username });
    return cloneMember(target);
  }

  function removeMember(orgId, actorUsername, targetUsername, opts) {
    const actorKey = normUser(actorUsername);
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');
    const isSelf = actorKey && actorKey === targetKey;
    if (isSelf) {
      if (reg.deviceLock && reg.deviceLock.orgId === orgId) {
        throw new Error('Cannot leave the organization this computer is locked to.');
      }
      const actorMember = org.members[actorKey];
      if (!actorMember) throw new Error('Not a member of this organization.');
    } else {
      requireManager(org, actorUsername);
    }
    if (target.permissions.manageOrg && countManagers(org) <= 1) {
      throw new Error('Cannot remove the last administrator of an organization.');
    }
    delete org.members[targetKey];
    deleteUserFromOrgAppPolicies(org, targetKey);
    deleteUserFromOrgGroups(org, targetKey);
    if (reg.activeOrgByUser[targetKey] === orgId) {
      delete reg.activeOrgByUser[targetKey];
    }
    writeRegistry(reg, opts, { action: 'remove-member', orgId: orgId, username: target.username });
    return { removed: true };
  }

  function updateOrgSettings(orgId, actorUsername, patch, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (patch && typeof patch === 'object' && patch.defaultRole !== undefined) {
      const defKey = normalizeRoleKey(patch.defaultRole);
      if (!org.roles || !org.roles[defKey] || org.roles[defKey].permissions.manageOrg) {
        throw new Error('Default role must be an existing non-administrator role.');
      }
      org.defaultRole = defKey;
    }
    writeRegistry(reg, opts, { action: 'update-org', orgId: orgId });
    return cloneOrg(org);
  }

  function deleteOrg(orgId, actorUsername, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    requireManager(org, actorUsername);
    if (reg.deviceLock && reg.deviceLock.orgId === orgId) {
      throw new Error('Cannot delete an organization that this computer is locked to. Reset the carn.si instance instead.');
    }
    delete reg.orgs[orgId];
    Object.keys(reg.activeOrgByUser).forEach(function (u) {
      if (reg.activeOrgByUser[u] === orgId) delete reg.activeOrgByUser[u];
    });
    writeRegistry(reg, opts, { action: 'delete-org', orgId: orgId });
    return { deleted: true };
  }

  // Intentionally irreversible within IAM: no unlock method exists.
  // Only resetting the entire carn.si instance clears deviceLock.
  function lockDeviceToOrg(orgId, actorUsername, opts) {
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    if (reg.deviceLock) {
      if (reg.deviceLock.orgId === orgId) return getDeviceLock(opts);
      throw new Error('This computer is already locked to another organization.');
    }
    reg.deviceLock = {
      orgId: orgId,
      lockedAt: new Date().toISOString(),
      lockedBy: actor.username
    };
    writeRegistry(reg, opts, { action: 'device-lock', orgId: orgId });
    return getDeviceLock(opts);
  }

  function canRemoveProfile(username, opts) {
    const uKey = normUser(username);
    if (!uKey) return { allowed: true, reason: '' };
    const reg = readRegistry(opts);
    if (!reg.deviceLock) return { allowed: true, reason: '' };
    const org = reg.orgs[reg.deviceLock.orgId];
    if (!org) return { allowed: true, reason: '' };
    const m = org.members[uKey];
    if (m && m.permissions && m.permissions.manageOrg && countManagers(org) <= 1) {
      return {
        allowed: false,
        reason: 'Cannot remove the sole administrator of locked organization "' + org.name + '". Assign another administrator first or reset the carn.si instance.'
      };
    }
    return { allowed: true, reason: '' };
  }

  function pruneRemovedUser(username, opts) {
    const uKey = normUser(username);
    if (!uKey) return;
    const reg = readRegistry(opts);
    let changed = false;
    if (Object.prototype.hasOwnProperty.call(reg.activeOrgByUser, uKey)) {
      delete reg.activeOrgByUser[uKey];
      changed = true;
    }
    Object.keys(reg.orgs).forEach(function (id) {
      const o = reg.orgs[id];
      if (o.members[uKey]) {
        delete o.members[uKey];
        changed = true;
      }
      if (deleteUserFromOrgAppPolicies(o, uKey)) {
        changed = true;
      }
      if (deleteUserFromOrgGroups(o, uKey)) {
        changed = true;
      }
    });
    if (changed) {
      writeRegistry(reg, opts, { action: 'prune-user', username: username });
    }
  }

  function readProfilesRegistry(opts) {
    const store = getRawStorage(opts && opts.rawStorage);
    try {
      const text = store.getItem(PROFILE_REGISTRY_KEY);
      if (!text) return { version: 1, profiles: Object.create(null) };
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || hasUnsafeKeys(parsed) || !parsed.profiles || typeof parsed.profiles !== 'object') {
        return { version: 1, profiles: Object.create(null) };
      }
      return {
        version: 1,
        profiles: Object.assign(Object.create(null), parsed.profiles)
      };
    } catch (_e) {
      return { version: 1, profiles: Object.create(null) };
    }
  }

  function writeProfilesRegistry(reg, opts) {
    const store = getRawStorage(opts && opts.rawStorage);
    store.setItem(PROFILE_REGISTRY_KEY, JSON.stringify({
      version: 1,
      profiles: Object.assign({}, reg.profiles)
    }));
  }

  function safeOrgSlugForFilename(name) {
    const clean = String(name || 'org')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return clean || 'org';
  }

  function countPolicyEntries(appPolicies) {
    if (!appPolicies || typeof appPolicies !== 'object') return 0;
    let total = 0;
    Object.keys(appPolicies).forEach(function (slugKey) {
      const map = appPolicies[slugKey];
      if (map && typeof map === 'object') {
        total += Object.keys(map).length;
      }
    });
    return total;
  }

  function sanitizeOrgBundleMembersAndPolicies(rawOrg) {
    const roles = sanitizeRolesMap(rawOrg.roles);
    const defaultRole = resolveDefaultRole(roles, rawOrg.defaultRole);
    const members = Object.create(null);
    if (rawOrg.members && typeof rawOrg.members === 'object') {
      Object.keys(rawOrg.members).forEach(function (uKey) {
        const m = rawOrg.members[uKey];
        if (!m || typeof m !== 'object' || typeof m.username !== 'string') return;
        const cleanKey = normUser(m.username_lc || m.username);
        if (!cleanKey || !USERNAME_RE.test(m.username.trim())) return;
        const roleKey = normalizeRoleKey(m.role);
        const role = roles[roleKey] ? roleKey : defaultRole;
        const perms = m.permissions && typeof m.permissions === 'object'
          ? clonePerms(m.permissions)
          : clonePerms(roles[role].permissions);
        members[cleanKey] = {
          username: m.username.trim(),
          username_lc: cleanKey,
          role: role,
          permissions: perms,
          updatedAt: m.updatedAt || null,
          updatedBy: m.updatedBy || null
        };
      });
    }
    const appPolicies = Object.create(null);
    if (rawOrg.appPolicies && typeof rawOrg.appPolicies === 'object') {
      Object.keys(rawOrg.appPolicies).forEach(function (slugKey) {
        const cleanSlug = String(slugKey || '').trim().toLowerCase();
        const map = rawOrg.appPolicies[slugKey];
        if (!cleanSlug || !map || typeof map !== 'object') return;
        const cleanMap = Object.create(null);
        let hasEntry = false;
        Object.keys(map).forEach(function (uKey) {
          const cleanUser = normUser(uKey);
          const mode = map[uKey];
          if (cleanUser && (mode === 'allow' || mode === 'deny') && members[cleanUser]) {
            cleanMap[cleanUser] = mode;
            hasEntry = true;
          }
        });
        if (hasEntry) appPolicies[cleanSlug] = cleanMap;
      });
    }
    const serviceAccounts = sanitizeServiceAccountsMap(rawOrg.serviceAccounts);
    const groups = sanitizeGroupsMap(rawOrg.groups, members, serviceAccounts);
    const siteVersionPolicy = sanitizeSiteVersionPolicy(rawOrg.siteVersionPolicy);
    const aiConnectors = sanitizeOrgAiPolicy(rawOrg.aiConnectors);
    return { roles: roles, defaultRole: defaultRole, members: members, serviceAccounts: serviceAccounts, appPolicies: appPolicies, groups: groups, siteVersionPolicy: siteVersionPolicy, aiConnectors: aiConnectors };
  }

  async function exportOrgBundle(params) {
    const p = params || {};
    const options = p.opts || {};
    const withoutAdmin = Boolean(p.withoutAdmin);
    if (!RCCrypto || typeof RCCrypto.canonicalJsonHash !== 'function') {
      throw new Error('RCCrypto is required to export an organization bundle.');
    }
    const reg = readRegistry(options);
    const org = requireOrg(reg, p.orgId);
    const actor = requireManager(org, p.actorUsername);

    const rawList = Array.isArray(p.usernames) ? p.usernames : [];
    const selectedKeys = [];
    const seen = new Set();
    rawList.forEach(function (name) {
      const k = normUser(name);
      if (k && !seen.has(k)) {
        const m = org.members[k];
        if (withoutAdmin && m && m.permissions && m.permissions.manageOrg) {
          return;
        }
        seen.add(k);
        selectedKeys.push(k);
      }
    });
    if (!withoutAdmin && selectedKeys.length === 0) {
      throw new Error('Select at least one user account to include in the organization export.');
    }

    const profReg = readProfilesRegistry(options);
    const filteredMembers = {};
    const accounts = [];
    let hasAdmin = false;

    for (let i = 0; i < selectedKeys.length; i++) {
      const uKey = selectedKeys[i];
      const member = org.members[uKey];
      if (!member) {
        throw new Error('User "' + uKey + '" is not a member of this organization.');
      }
      const prof = profReg.profiles[uKey];
      if (!prof || !prof.vault || typeof prof.username !== 'string') {
        throw new Error('User "' + member.username + '" does not have a local profile on this computer.');
      }
      if (member.permissions && member.permissions.manageOrg) {
        hasAdmin = true;
      }
      filteredMembers[uKey] = cloneMember(member);

      let data = null;
      if (p.includeData === true && typeof p.collectUserDataFn === 'function') {
        const collected = await p.collectUserDataFn(prof.userId);
        data = {
          localStorage: (collected && collected.localStorage && typeof collected.localStorage === 'object') ? collected.localStorage : {},
          indexedDB: (collected && collected.indexedDB && typeof collected.indexedDB === 'object') ? collected.indexedDB : {}
        };
      }
      accounts.push({
        userId: prof.userId,
        username: prof.username,
        username_lc: prof.username_lc || normUser(prof.username),
        createdAt: prof.createdAt || null,
        migrated_v1: Boolean(prof.migrated_v1),
        vault: prof.vault,
        data: data
      });
    }

    if (!withoutAdmin && !hasAdmin) {
      throw new Error('Include at least one administrator account so the locked computer can be managed.');
    }

    const filteredPolicies = {};
    if (org.appPolicies && typeof org.appPolicies === 'object') {
      Object.keys(org.appPolicies).sort().forEach(function (slugKey) {
        const map = org.appPolicies[slugKey];
        if (!map || typeof map !== 'object') return;
        const cleanMap = {};
        let hasEntry = false;
        Object.keys(map).sort().forEach(function (uKey) {
          if (seen.has(uKey) && (map[uKey] === 'allow' || map[uKey] === 'deny')) {
            cleanMap[uKey] = map[uKey];
            hasEntry = true;
          }
        });
        if (hasEntry) filteredPolicies[slugKey] = cleanMap;
      });
    }

    const filteredServiceAccounts = {};
    const includedSaSet = new Set();
    if (org.serviceAccounts && typeof org.serviceAccounts === 'object') {
      const selectedSaSet = Array.isArray(p.serviceAccountIds) ? new Set(p.serviceAccountIds) : null;
      Object.keys(org.serviceAccounts).sort().forEach(function (saId) {
        if (selectedSaSet && !selectedSaSet.has(saId)) return;
        const clonedSa = cloneServiceAccount(org.serviceAccounts[saId]);
        if (!clonedSa) return;
        filteredServiceAccounts[saId] = clonedSa;
        includedSaSet.add(saId);
      });
    }

    const filteredGroups = {};
    if (org.groups && typeof org.groups === 'object') {
      const selectedGroupSet = Array.isArray(p.groupIds) ? new Set(p.groupIds) : null;
      Object.keys(org.groups).sort().forEach(function (gid) {
        if (selectedGroupSet && !selectedGroupSet.has(gid)) return;
        const g = cloneGroup(org.groups[gid]);
        if (!g) return;
        g.members = g.members.filter(function (uKey) { return seen.has(uKey); });
        g.serviceAccounts = (g.serviceAccounts || []).filter(function (saId) { return includedSaSet.has(saId); });
        filteredGroups[gid] = g;
      });
    }

    const exportedAt = new Date().toISOString();
    const payload = {
      format: ORG_BUNDLE_FORMAT,
      version: ORG_BUNDLE_VERSION,
      exportedAt: exportedAt,
      exportedBy: actor.username,
      lockDevice: true,
      withoutAdmin: withoutAdmin,
      org: {
        id: org.id,
        name: org.name,
        name_lc: org.name_lc,
        createdAt: org.createdAt || exportedAt,
        createdBy: org.createdBy || actor.username,
        defaultRole: resolveDefaultRole(org.roles, org.defaultRole),
        roles: cloneRolesMap(org.roles),
        members: filteredMembers,
        serviceAccounts: filteredServiceAccounts,
        appPolicies: filteredPolicies,
        groups: filteredGroups,
        siteVersionPolicy: cloneSiteVersionPolicy(org.siteVersionPolicy),
        aiConnectors: cloneOrgAiPolicy(org.aiConnectors)
      },
      accounts: accounts
    };

    const integrity = RCCrypto.canonicalJsonHash(payload);
    const bundle = {
      format: ORG_BUNDLE_FORMAT,
      version: ORG_BUNDLE_VERSION,
      integrity: integrity,
      payload: payload
    };
    const orgText = formatOrgModeDocument(bundle);
    if (orgText.length > MAX_ORG_BUNDLE_BYTES) {
      throw new Error('Organization export exceeds the 50 MB limit.');
    }

    const dateStamp = exportedAt.slice(0, 10);
    const suffix = withoutAdmin ? '-locked-no-admin-' : '-';
    return {
      filename: safeOrgSlugForFilename(org.name) + suffix + dateStamp + '.org',
      text: orgText,
      bundle: bundle,
      exportedAt: exportedAt,
      accountCount: accounts.length,
      serviceAccountCount: Object.keys(filteredServiceAccounts).length,
      policyCount: countPolicyEntries(filteredPolicies),
      groupCount: Object.keys(filteredGroups).length,
      withoutAdmin: withoutAdmin,
      includesData: p.includeData === true
    };
  }

  function formatOrgTimestamp(isoString) {
    const d = isoString ? new Date(isoString) : new Date();
    if (Number.isNaN(d.getTime())) return '[1970-01-01 Thu 00:00]';
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return '[' + d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
      ' ' + days[d.getUTCDay()] + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ']';
  }

  function escapeOrgCell(val) {
    return String(val == null ? '' : val)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\|/g, '\\|')
      .trim();
  }

  function formatOrgTable(headers, rows) {
    const lines = [];
    const widths = headers.map(function (h) { return escapeOrgCell(h).length; });
    const cleanRows = rows.map(function (r) {
      return r.map(function (cell, idx) {
        const s = escapeOrgCell(cell);
        if (s.length > widths[idx]) widths[idx] = s.length;
        return s;
      });
    });
    const padCell = function (s, w) { return s + ' '.repeat(Math.max(0, w - s.length)); };
    lines.push('| ' + headers.map(function (h, i) { return padCell(escapeOrgCell(h), widths[i]); }).join(' | ') + ' |');
    lines.push('|-' + widths.map(function (w) { return '-'.repeat(w); }).join('-+-') + '-|');
    cleanRows.forEach(function (r) {
      lines.push('| ' + r.map(function (s, i) { return padCell(s, widths[i]); }).join(' | ') + ' |');
    });
    return lines.join('\n');
  }

  function formatOrgModeDocument(bundle) {
    const payload = bundle.payload;
    const org = payload.org;
    const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    const groupsObj = org.groups && typeof org.groups === 'object' ? org.groups : {};
    const groupKeys = Object.keys(groupsObj).sort();
    const serviceAccountsObj = org.serviceAccounts && typeof org.serviceAccounts === 'object' ? org.serviceAccounts : {};
    const saKeys = Object.keys(serviceAccountsObj).sort();
    const policiesObj = org.appPolicies && typeof org.appPolicies === 'object' ? org.appPolicies : {};
    const policySlugs = Object.keys(policiesObj).sort();
    const policyCount = countPolicyEntries(policiesObj);
    const ts = formatOrgTimestamp(payload.exportedAt);

    const lines = [];
    lines.push('#+TITLE: ' + escapeOrgCell(org.name) + ' — carn.si Organization');
    lines.push('#+AUTHOR: ' + escapeOrgCell(payload.exportedBy || org.createdBy || 'administrator'));
    lines.push('#+DATE: ' + ts);
    lines.push('#+STARTUP: overview');
    lines.push('#+PROPERTY: header-args :eval never');
    lines.push('');

    lines.push('* DONE Organization Export ' + ts);
    lines.push('  CLOSED: ' + ts);
    lines.push('');
    lines.push('Exported from carn.si IAM as a locked device organization instance.');
    lines.push('');
    const metaRows = [
      ['Organization', org.name],
      ['Org ID', org.id],
      ['Default Role', org.defaultRole],
      ['Device Lock', payload.lockDevice ? 'Enabled (on import)' : 'Disabled'],
      ['Admin Accounts', payload.withoutAdmin ? 'Excluded (Self-signup locked instance)' : 'Included'],
      ['Exported By', payload.exportedBy || 'unknown'],
      ['Exported At', payload.exportedAt || ''],
      ['Accounts', String(accounts.length)],
      ['Service Accounts', String(saKeys.length)],
      ['Groups', String(groupKeys.length)],
      ['App Overrides', String(policyCount)]
    ];
    lines.push(formatOrgTable(['Field', 'Value'], metaRows));
    lines.push('');

    const rolesObj = org.roles && typeof org.roles === 'object' ? org.roles : cloneRolesMap(null);
    lines.push('** DONE Organization Roles');
    lines.push(formatOrgTable(
      ['Role', 'Default', 'Permissions'],
      Object.keys(rolesObj).sort().map(function (rk) {
        const r = rolesObj[rk];
        const permList = PERMISSION_KEYS.filter(function (pk) { return r.permissions && r.permissions[pk]; }).join(', ') || '(none)';
        return [r.label || rk, rk === org.defaultRole ? 'Yes' : 'No', permList];
      })
    ));
    lines.push('');

    lines.push('** DONE Selected User Accounts');
    if (accounts.length === 0) {
      lines.push('No pre-created accounts included. Users can create accounts on the locked computer with the default role (' + org.defaultRole + ').');
    } else {
      lines.push(formatOrgTable(
        ['Username', 'Role', 'Admin', 'Encrypted App Data'],
        accounts.map(function (a) {
          const m = org.members && org.members[a.username_lc];
          const role = m ? m.role : org.defaultRole;
          const isAdmin = Boolean(m && m.permissions && m.permissions.manageOrg);
          const hasData = Boolean(
            a.data &&
            typeof a.data === 'object' &&
            (
              (a.data.localStorage && Object.keys(a.data.localStorage).length > 0) ||
              (a.data.indexedDB && Object.keys(a.data.indexedDB).length > 0)
            )
          );
          return [a.username, role, isAdmin ? 'Yes' : 'No', hasData ? 'Included' : 'Excluded'];
        })
      ));
    }
    lines.push('');

    lines.push('** DONE Service Accounts');
    if (saKeys.length === 0) {
      lines.push('No service accounts included in this export.');
    } else {
      lines.push(formatOrgTable(
        ['Name', 'ID', 'Enabled', 'Permissions', 'App Rules'],
        saKeys.map(function (saId) {
          const sa = serviceAccountsObj[saId];
          const permList = GROUP_PERMISSION_KEYS.filter(function (pk) { return sa.permissions && sa.permissions[pk]; }).join(', ') || '(none)';
          const appRules = sa.appPolicies && typeof sa.appPolicies === 'object'
            ? Object.keys(sa.appPolicies).sort().map(function (slug) {
              return slug + ':' + sa.appPolicies[slug];
            }).join(', ') || '(none)'
            : '(none)';
          return [sa.name, sa.id, sa.enabled !== false ? 'Yes' : 'No', permList, appRules];
        })
      ));
    }
    lines.push('');

    lines.push('** DONE Group Policies');
    if (groupKeys.length === 0) {
      lines.push('No group policies included in this export.');
    } else {
      lines.push(formatOrgTable(
        ['Group', 'Members', 'Service Accounts', 'Permission Overrides', 'App Rules'],
        groupKeys.map(function (gid) {
          const g = groupsObj[gid];
          const membersList = Array.isArray(g.members) && g.members.length > 0 ? g.members.join(', ') : '(none)';
          const saList = Array.isArray(g.serviceAccounts) && g.serviceAccounts.length > 0
            ? g.serviceAccounts.map(function (id) { return serviceAccountsObj[id] ? serviceAccountsObj[id].name : id; }).join(', ')
            : '(none)';
          const perms = g.permissions && typeof g.permissions === 'object'
            ? Object.keys(g.permissions).sort().map(function (k) {
              return k + '=' + (g.permissions[k] ? 'allow' : 'deny');
            }).join(', ') || '(inherit)'
            : '(inherit)';
          const appRules = g.appPolicies && typeof g.appPolicies === 'object'
            ? Object.keys(g.appPolicies).sort().map(function (slug) {
              return slug + ':' + g.appPolicies[slug];
            }).join(', ') || '(none)'
            : '(none)';
          return [g.name, membersList, saList, perms, appRules];
        })
      ));
    }
    lines.push('');

    lines.push('** DONE Per-App User Overrides');
    const overrideRows = [];
    policySlugs.forEach(function (slug) {
      const map = policiesObj[slug];
      if (!map || typeof map !== 'object') return;
      Object.keys(map).sort().forEach(function (uKey) {
        overrideRows.push([slug, uKey, map[uKey]]);
      });
    });
    if (overrideRows.length === 0) {
      lines.push('No individual per-app user overrides included in this export.');
    } else {
      lines.push(formatOrgTable(['App Slug', 'Member', 'Policy'], overrideRows));
    }
    lines.push('');

    lines.push('* TODO Import on Target Computer');
    lines.push('** TODO Open Settings → Org on an unlinked computer and import this .org file');
    lines.push('Importing this document installs the organization, groups, policies, and selected accounts, and locks the target computer to this organization.');
    lines.push('');

    lines.push('* Organization Bundle Data');
    lines.push('#+NAME: carnsi-org-bundle');
    lines.push('#+BEGIN_SRC json :tangle carnsi-org.json');
    lines.push(JSON.stringify(bundle, null, 2));
    lines.push('#+END_SRC');
    lines.push('');

    return lines.join('\n');
  }

  function extractOrgBundleJson(rawText) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) throw new Error('Organization file is empty.');
    if (trimmed.charAt(0) === '{') {
      return trimmed;
    }
    const namedRe = /#\+NAME:\s*carnsi-org-bundle\s*\r?\n#\+BEGIN_SRC\s+json[^\r\n]*\r?\n([\s\S]*?)\r?\n#\+END_SRC/i;
    const namedMatch = trimmed.match(namedRe);
    if (namedMatch && namedMatch[1]) {
      return namedMatch[1].trim();
    }
    const genericRe = /#\+BEGIN_SRC\s+json[^\r\n]*\r?\n([\s\S]*?)\r?\n#\+END_SRC/i;
    const genericMatch = trimmed.match(genericRe);
    if (genericMatch && genericMatch[1]) {
      return genericMatch[1].trim();
    }
    throw new Error('Organization .org file is missing the carnsi-org-bundle JSON code block.');
  }

  function parseAndValidateOrgBundle(bundleText) {
    const rawText = String(bundleText || '');
    if (!rawText) throw new Error('Organization file is empty.');
    if (rawText.length > MAX_ORG_BUNDLE_BYTES) {
      throw new Error('Organization file exceeds the 50 MB limit.');
    }
    const jsonText = extractOrgBundleJson(rawText);
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_e) {
      throw new Error('Organization file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || hasUnsafeKeys(parsed)) {
      throw new Error('Organization file contains unsafe or malformed structure.');
    }
    if (parsed.format !== ORG_BUNDLE_FORMAT || parsed.version !== ORG_BUNDLE_VERSION) {
      throw new Error('Unsupported organization file format or version.');
    }
    if (!parsed.payload || typeof parsed.payload !== 'object' || typeof parsed.integrity !== 'string') {
      throw new Error('Organization file is missing required payload or integrity hash.');
    }
    if (!RCCrypto || typeof RCCrypto.canonicalJsonHash !== 'function' || typeof RCCrypto.constantTimeEqual !== 'function') {
      throw new Error('RCCrypto is required to verify organization bundles.');
    }
    const expectedHash = RCCrypto.canonicalJsonHash(parsed.payload);
    if (!RCCrypto.constantTimeEqual(RCCrypto.utf8Encode(expectedHash), RCCrypto.utf8Encode(parsed.integrity))) {
      throw new Error('Organization file integrity check failed (file may be tampered or corrupted).');
    }

    const payload = parsed.payload;
    const rawOrg = payload.org;
    if (!rawOrg || typeof rawOrg !== 'object' || typeof rawOrg.id !== 'string' || !rawOrg.id.trim()) {
      throw new Error('Organization metadata inside file is malformed.');
    }
    const validName = validateOrgName(rawOrg.name);
    if (!validName.ok) {
      throw new Error('Invalid organization name in bundle: ' + validName.error);
    }

    const cleanOrgData = sanitizeOrgBundleMembersAndPolicies(rawOrg);
    const withoutAdmin = Boolean(payload.withoutAdmin);
    const rawAccounts = Array.isArray(payload.accounts) ? payload.accounts : (withoutAdmin ? [] : null);
    if (!rawAccounts || (!withoutAdmin && rawAccounts.length === 0)) {
      throw new Error('Organization file must include at least one user account.');
    }

    const seenUsers = new Set();
    const seenIds = new Set();
    const sanitizedAccounts = [];
    let hasAdmin = false;

    for (let i = 0; i < rawAccounts.length; i++) {
      const a = rawAccounts[i];
      if (!a || typeof a !== 'object' || typeof a.username !== 'string' || !a.vault || typeof a.vault !== 'object') {
        throw new Error('Account record inside organization file is malformed.');
      }
      const trimmedName = a.username.trim();
      if (!USERNAME_RE.test(trimmedName)) {
        throw new Error('Organization file contains an invalid username: ' + trimmedName);
      }
      const uKey = normUser(trimmedName);
      if (typeof a.userId !== 'string' || !USER_ID_RE.test(a.userId)) {
        throw new Error('Organization file contains an invalid userId for "' + trimmedName + '".');
      }
      const userId = a.userId.toLowerCase();
      if (seenUsers.has(uKey)) {
        throw new Error('Organization file contains duplicate account "' + trimmedName + '".');
      }
      if (seenIds.has(userId)) {
        throw new Error('Organization file contains duplicate key ID "' + userId + '".');
      }
      if (RCVaultCore && typeof RCVaultCore.validateVaultKdf === 'function') {
        RCVaultCore.validateVaultKdf(a.vault);
      }
      const member = cleanOrgData.members[uKey];
      if (!member) {
        throw new Error('Account "' + trimmedName + '" is missing from organization membership.');
      }
      if (member.permissions && member.permissions.manageOrg) {
        if (withoutAdmin) {
          throw new Error('Locked no-admin organization file must not include administrator account "' + trimmedName + '".');
        }
        hasAdmin = true;
      }
      seenUsers.add(uKey);
      seenIds.add(userId);
      const hasData = Boolean(
        a.data &&
        typeof a.data === 'object' &&
        (
          (a.data.localStorage && typeof a.data.localStorage === 'object' && Object.keys(a.data.localStorage).length > 0) ||
          (a.data.indexedDB && typeof a.data.indexedDB === 'object' && Object.keys(a.data.indexedDB).length > 0)
        )
      );
      sanitizedAccounts.push({
        userId: userId,
        username: trimmedName,
        username_lc: uKey,
        createdAt: a.createdAt || null,
        migrated_v1: Boolean(a.migrated_v1),
        vault: a.vault,
        data: (a.data && typeof a.data === 'object') ? {
          localStorage: (a.data.localStorage && typeof a.data.localStorage === 'object') ? a.data.localStorage : {},
          indexedDB: (a.data.indexedDB && typeof a.data.indexedDB === 'object') ? a.data.indexedDB : {}
        } : null,
        hasData: hasData,
        role: member.role
      });
    }

    if (!withoutAdmin && !hasAdmin) {
      throw new Error('Organization file must include at least one administrator account.');
    }

    const sanitizedOrg = {
      id: rawOrg.id.trim(),
      name: validName.name,
      name_lc: validName.name_lc,
      createdAt: rawOrg.createdAt || null,
      createdBy: rawOrg.createdBy || null,
      defaultRole: cleanOrgData.defaultRole,
      roles: cleanOrgData.roles,
      members: cleanOrgData.members,
      serviceAccounts: cleanOrgData.serviceAccounts,
      appPolicies: cleanOrgData.appPolicies,
      groups: cleanOrgData.groups,
      siteVersionPolicy: cloneSiteVersionPolicy(cleanOrgData.siteVersionPolicy),
      aiConnectors: cloneOrgAiPolicy(cleanOrgData.aiConnectors)
    };

    return {
      payload: payload,
      org: sanitizedOrg,
      accounts: sanitizedAccounts,
      withoutAdmin: withoutAdmin,
      policyCount: countPolicyEntries(sanitizedOrg.appPolicies),
      groupCount: Object.keys(sanitizedOrg.groups).length,
      serviceAccountCount: Object.keys(sanitizedOrg.serviceAccounts).length
    };
  }

  function inspectOrgBundle(bundleText) {
    const parsed = parseAndValidateOrgBundle(bundleText);
    const groupsSummary = Object.keys(parsed.org.groups).sort().map(function (gid) {
      const g = parsed.org.groups[gid];
      return {
        id: g.id,
        name: g.name,
        memberCount: g.members.length,
        serviceAccountCount: Array.isArray(g.serviceAccounts) ? g.serviceAccounts.length : 0,
        appPolicyCount: Object.keys(g.appPolicies || {}).length
      };
    });
    const serviceAccountsSummary = Object.keys(parsed.org.serviceAccounts || {}).sort().map(function (saId) {
      const sa = parsed.org.serviceAccounts[saId];
      return {
        id: sa.id,
        name: sa.name,
        enabled: sa.enabled !== false,
        appPolicyCount: Object.keys(sa.appPolicies || {}).length
      };
    });
    const rolesMap = cloneRolesMap(parsed.org.roles);
    const defRoleObj = rolesMap[parsed.org.defaultRole] || null;
    return {
      orgId: parsed.org.id,
      orgName: parsed.org.name,
      defaultRole: parsed.org.defaultRole,
      defaultRoleLabel: defRoleObj ? defRoleObj.label : parsed.org.defaultRole,
      defaultRolePermissions: defRoleObj ? clonePerms(defRoleObj.permissions) : clonePerms(ROLE_DEFAULTS.guest),
      roles: Object.keys(rolesMap).map(function (k) { return rolesMap[k]; }),
      exportedAt: parsed.payload.exportedAt || null,
      exportedBy: parsed.payload.exportedBy || null,
      lockDevice: true,
      withoutAdmin: parsed.withoutAdmin,
      accounts: parsed.accounts.map(function (a) {
        return {
          username: a.username,
          username_lc: a.username_lc,
          role: a.role,
          hasData: a.hasData
        };
      }),
      serviceAccounts: serviceAccountsSummary,
      serviceAccountCount: serviceAccountsSummary.length,
      groups: groupsSummary,
      groupCount: groupsSummary.length,
      policyCount: parsed.policyCount
    };
  }

  async function importOrgBundle(params) {
    const p = params || {};
    const options = p.opts || {};
    const iamReg = readRegistry(options);
    if (iamReg.deviceLock) {
      const locked = iamReg.orgs[iamReg.deviceLock.orgId];
      throw new Error('This computer is already locked to organization "' + (locked ? locked.name : iamReg.deviceLock.orgId) + '".');
    }
    if (Object.keys(iamReg.orgs).length > 0) {
      throw new Error('This computer is already linked to an organization. Reset the carn.si instance before importing another organization.');
    }

    const parsed = parseAndValidateOrgBundle(p.bundleText);
    const profReg = readProfilesRegistry(options);
    const conflicts = [];
    const incomingUsers = new Set(parsed.accounts.map(function (a) { return a.username_lc; }));
    const incomingIds = new Set(parsed.accounts.map(function (a) { return a.userId; }));

    Object.keys(profReg.profiles).forEach(function (k) {
      const existing = profReg.profiles[k];
      if (!existing) return;
      if (incomingUsers.has(k) || incomingIds.has(existing.userId)) {
        conflicts.push(existing.username || k);
      }
    });

    if (conflicts.length > 0 && p.replaceExistingProfiles !== true) {
      const err = new Error('Local profile conflict(s): ' + conflicts.join(', ') + '.');
      err.code = 'PROFILE_CONFLICT';
      err.conflicts = conflicts;
      throw err;
    }

    let importedKeys = 0;
    let importedDbs = 0;
    for (let i = 0; i < parsed.accounts.length; i++) {
      const acc = parsed.accounts[i];
      if (acc.data && typeof p.writeUserDataFn === 'function') {
        const stats = await p.writeUserDataFn(acc.userId, acc.data);
        if (stats && typeof stats === 'object') {
          importedKeys += Number(stats.importedKeys) || 0;
          importedDbs += Number(stats.importedDbs) || 0;
        }
      }
    }

    if (conflicts.length > 0 && p.replaceExistingProfiles === true) {
      Object.keys(profReg.profiles).forEach(function (k) {
        const existing = profReg.profiles[k];
        if (!existing) return;
        if (incomingUsers.has(k) || incomingIds.has(existing.userId)) {
          delete profReg.profiles[k];
        }
      });
    }

    const now = new Date().toISOString();
    parsed.accounts.forEach(function (acc) {
      profReg.profiles[acc.username_lc] = {
        userId: acc.userId,
        username: acc.username,
        username_lc: acc.username_lc,
        createdAt: acc.createdAt || now,
        lastExportAt: parsed.payload.exportedAt || null,
        migrated_v1: Boolean(acc.migrated_v1),
        vault: acc.vault,
        backoff: { fails: 0, unlockAt: 0 }
      };
    });
    writeProfilesRegistry(profReg, options);

    iamReg.orgs[parsed.org.id] = parsed.org;
    Object.keys(parsed.org.members).forEach(function (uKey) {
      iamReg.activeOrgByUser[uKey] = parsed.org.id;
    });
    iamReg.deviceLock = {
      orgId: parsed.org.id,
      lockedAt: now,
      lockedBy: parsed.payload.exportedBy || parsed.org.createdBy || 'import'
    };
    writeRegistry(iamReg, options, { action: 'import-org', orgId: parsed.org.id });

    if (root && root.RCSession && typeof root.RCSession.getCurrentUser === 'function' && typeof root.RCSession.logout === 'function') {
      const curUser = root.RCSession.getCurrentUser();
      if (curUser && !parsed.org.members[normUser(curUser.username)]) {
        try { root.RCSession.logout(); } catch (_e) { /* ignore */ }
      }
    }

    return {
      org: cloneOrg(parsed.org),
      deviceLock: getDeviceLock(options),
      importedAccounts: parsed.accounts.length,
      importedServiceAccounts: Object.keys(parsed.org.serviceAccounts || {}).length,
      importedGroups: Object.keys(parsed.org.groups || {}).length,
      importedKeys: importedKeys,
      importedDbs: importedDbs
    };
  }

  async function resetInstance(opts) {
    const options = opts || {};
    if (options.confirmation !== RESET_CONFIRM_PHRASE) {
      throw new Error('Type "' + RESET_CONFIRM_PHRASE + '" exactly to reset the carn.si instance.');
    }
    if (root && root.RCSession && typeof root.RCSession.logout === 'function') {
      try { root.RCSession.logout(); } catch (_e) { /* ignore */ }
    }
    try {
      const ls = getRawStorage(options.rawStorage);
      if (ls && typeof ls.clear === 'function') {
        ls.clear();
      } else if (ls && typeof ls.length === 'number') {
        const keys = [];
        for (let i = 0; i < ls.length; i++) keys.push(ls.key(i));
        keys.forEach(function (k) { if (k != null) ls.removeItem(k); });
      }
    } catch (_e) { /* ignore */ }
    try {
      const ss = options.sessionStorage || (root && root.sessionStorage) || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
      if (ss && typeof ss.clear === 'function') ss.clear();
    } catch (_e) { /* ignore */ }

    const idb = options.indexedDB || (root && root.indexedDB) || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    if (idb && typeof idb.deleteDatabase === 'function') {
      const dbNames = new Set((RCProtectedApps.PROTECTED_IDB_NAMES || []).concat(['carnsi_session_cache_v1']));
      if (typeof idb.databases === 'function') {
        try {
          const list = await idb.databases();
          if (Array.isArray(list)) {
            list.forEach(function (info) { if (info && info.name) dbNames.add(info.name); });
          }
        } catch (_e) { /* ignore */ }
      }
      await Promise.all(Array.from(dbNames).map(function (name) {
        return new Promise(function (resolve) {
          try {
            const req = idb.deleteDatabase(name);
            req.onsuccess = function () { resolve(); };
            req.onerror = function () { resolve(); };
            req.onblocked = function () { resolve(); };
          } catch (_e) {
            resolve();
          }
        });
      }));
    }

    const cacheStorage = options.caches || (root && root.caches) || (typeof caches !== 'undefined' ? caches : null);
    if (cacheStorage && typeof cacheStorage.keys === 'function') {
      try {
        const keys = await cacheStorage.keys();
        await Promise.all(keys.map(function (k) { return cacheStorage.delete(k); }));
      } catch (_e) { /* ignore */ }
    }

    if (root && typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try {
        root.dispatchEvent(new CustomEvent('carnsi:instance-reset'));
      } catch (_e) { /* ignore */ }
    }
    if (!options.skipReload && root && root.location && typeof root.location.reload === 'function') {
      root.location.reload();
    }
    return { reset: true };
  }

  return {
    IAM_REGISTRY_KEY,
    ORG_BUNDLE_FORMAT,
    ORG_BUNDLE_VERSION,
    MAX_ORG_BUNDLE_BYTES,
    ROLES,
    PERMISSION_KEYS,
    GROUP_PERMISSION_KEYS,
    PERMISSION_LABELS,
    ROLE_DEFAULTS,
    AI_PROVIDERS,
    AI_TOOLS,
    AI_APPROVAL_MODES,
    RESET_CONFIRM_PHRASE,
    validateOrgName,
    listOrgs,
    getOrg,
    getDeviceLock,
    isDeviceLocked,
    getUserOrgs,
    getEffectiveContext,
    setActiveOrgForUser,
    canUserAccessApp,
    getAppPolicy,
    getGroupAppPolicy,
    getMemberAppAccess,
    setMemberAppAccess,
    getAppApiPolicy,
    getMemberAppApiPolicy,
    setMemberAppApiPolicy,
    isAppApiAllowed,
    normalizeSiteVersionId,
    getSiteVersionPolicy,
    setSiteVersionPolicy,
    getAiPolicy,
    setAiPolicy,
    getGroupAiPolicy,
    setGroupAiPolicy,
    resolveAiPolicy,
    canUseAi,
    canUseAiTool,
    isSiteVersionAllowed,
    filterAllowedSiteVersions,
    validateGroupName,
    listGroups,
    getUserGroups,
    createGroup,
    deleteGroup,
    setGroupMembers,
    addGroupMember,
    removeGroupMember,
    setGroupServiceAccounts,
    addGroupServiceAccount,
    removeGroupServiceAccount,
    updateGroupPermissions,
    setGroupAppAccess,
    validateServiceAccountName,
    listServiceAccounts,
    getServiceAccount,
    getServiceAccountGroups,
    createServiceAccount,
    updateServiceAccount,
    updateServiceAccountPermissions,
    setServiceAccountAppAccess,
    getServiceAccountAppApiPolicy,
    setServiceAccountAppApiPolicy,
    deleteServiceAccount,
    getServiceAccountEffectiveContext,
    getServiceAccountAppAccess,
    canServiceAccountAccessApp,
    isServiceAccountAppApiAllowed,
    validateRoleName,
    validateRoleIcon,
    listRoles,
    getOrgRolePermissions,
    createRole,
    updateRoleIcon,
    updateRolePermissions,
    deleteRole,
    createOrg,
    joinOrg,
    addMember,
    updateMemberRole,
    updateMemberPermissions,
    removeMember,
    updateOrgSettings,
    deleteOrg,
    lockDeviceToOrg,
    canRemoveProfile,
    pruneRemovedUser,
    exportOrgBundle,
    exportOrg: function (params) {
      const p = params && typeof params === 'object' ? params : {};
      return exportOrgBundle(Object.assign({}, p, { withoutAdmin: Boolean(p.withoutAdmin) }));
    },
    exportLockedOrg: function (params) {
      const p = params && typeof params === 'object' ? params : {};
      return exportOrgBundle(Object.assign({}, p, { withoutAdmin: p.withoutAdmin === false ? false : true }));
    },
    inspectOrgBundle,
    importOrgBundle,
    resetInstance
  };
});
