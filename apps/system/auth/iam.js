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
  const RESET_CONFIRM_PHRASE = 'RESET CARN.SI';

  const ROLES = Object.freeze(['administrator', 'member', 'guest']);
  const ROLE_SET = new Set(ROLES);

  const PERMISSION_KEYS = Object.freeze([
    'manageOrg',
    'manageSettings',
    'accessProtectedApps',
    'installApps',
    'exportProfiles'
  ]);

  const PERMISSION_LABELS = Object.freeze({
    manageOrg: 'Manage Organization',
    manageSettings: 'Manage Settings',
    accessProtectedApps: 'Protected Apps',
    installApps: 'Install Apps',
    exportProfiles: 'Export / Delete Profile'
  });

  const ROLE_DEFAULTS = Object.freeze({
    administrator: Object.freeze({
      manageOrg: true,
      manageSettings: true,
      accessProtectedApps: true,
      installApps: true,
      exportProfiles: true
    }),
    member: Object.freeze({
      manageOrg: false,
      manageSettings: true,
      accessProtectedApps: true,
      installApps: false,
      exportProfiles: true
    }),
    guest: Object.freeze({
      manageOrg: false,
      manageSettings: false,
      accessProtectedApps: false,
      installApps: false,
      exportProfiles: false
    })
  });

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
        const members = Object.create(null);
        if (o.members && typeof o.members === 'object') {
          Object.keys(o.members).forEach(function (uKey) {
            const m = o.members[uKey];
            if (!m || typeof m !== 'object' || typeof m.username !== 'string') return;
            const role = ROLE_SET.has(m.role) ? m.role : 'guest';
            const perms = m.permissions && typeof m.permissions === 'object'
              ? clonePerms(m.permissions)
              : clonePerms(ROLE_DEFAULTS[role]);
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
        reg.orgs[id] = {
          id: id,
          name: o.name,
          name_lc: String(o.name_lc || o.name).trim().toLowerCase(),
          createdAt: o.createdAt || null,
          createdBy: o.createdBy || null,
          defaultRole: o.defaultRole === 'guest' ? 'guest' : 'member',
          members: members,
          appPolicies: appPolicies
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
        members: plainMembers,
        appPolicies: plainAppPolicies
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
      members: members,
      appPolicies: cloneAppPolicies(o.appPolicies),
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
          permissions: clonePerms(m.permissions),
          deviceLocked: true,
          allowedOnDevice: true
        };
      }
      return {
        org: cloneOrg(lockedOrg),
        membership: null,
        role: 'guest',
        permissions: clonePerms(ROLE_DEFAULTS.guest),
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
          permissions: clonePerms(m.permissions),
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
    if (ctx.org && ctx.membership && ctx.org.appPolicies && ctx.org.appPolicies[clean] && uKey) {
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
    if (clean === 'marketplace' && !ctx.permissions.installApps) {
      return {
        allowed: false,
        reason: 'Your organization permissions do not allow installing apps.'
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
    const defaultAllowed = computeDefaultAppAccess(member.permissions, cleanSlug);
    const policyMap = (org.appPolicies && org.appPolicies[cleanSlug]) || null;
    const rawOverride = policyMap ? policyMap[targetKey] : null;
    const override = (rawOverride === 'allow' || rawOverride === 'deny') ? rawOverride : null;
    return {
      override: override,
      defaultAllowed: defaultAllowed,
      effectiveAllowed: override === 'allow' ? true : (override === 'deny' ? false : defaultAllowed)
    };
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

  function deleteUserFromOrgAppPolicies(org, uKey) {
    if (!org || !org.appPolicies || typeof org.appPolicies !== 'object') return false;
    let changed = false;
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
    const defaultRole = options.defaultRole === 'guest' ? 'guest' : 'member';
    const members = Object.create(null);
    members[creatorKey] = {
      username: creator,
      username_lc: creatorKey,
      role: 'administrator',
      permissions: clonePerms(ROLE_DEFAULTS.administrator),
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
      members: members,
      appPolicies: Object.create(null)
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
    // Never allow self-promoting to administrator when joining an org.
    const role = (options.requestedRole === 'guest' || org.defaultRole === 'guest') ? 'guest' : 'member';
    const now = new Date().toISOString();
    org.members[uKey] = {
      username: uname,
      username_lc: uKey,
      role: role,
      permissions: clonePerms(ROLE_DEFAULTS[role]),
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
    const assignedRole = ROLE_SET.has(role) ? role : 'member';
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const now = new Date().toISOString();
    org.members[targetKey] = {
      username: target,
      username_lc: targetKey,
      role: assignedRole,
      permissions: clonePerms(ROLE_DEFAULTS[assignedRole]),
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
    if (!ROLE_SET.has(newRole)) throw new Error('Invalid role: ' + newRole);
    const targetKey = normUser(targetUsername);
    const reg = readRegistry(opts);
    const org = requireOrg(reg, orgId);
    const actor = requireManager(org, actorUsername);
    const target = org.members[targetKey];
    if (!target) throw new Error('Member not found in this organization.');
    const nextPerms = clonePerms(ROLE_DEFAULTS[newRole]);
    if (target.permissions.manageOrg && !nextPerms.manageOrg && countManagers(org) <= 1) {
      throw new Error('Cannot demote the last administrator of an organization.');
    }
    target.role = newRole;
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
      if (patch.defaultRole !== 'member' && patch.defaultRole !== 'guest') {
        throw new Error('Default role must be member or guest.');
      }
      org.defaultRole = patch.defaultRole;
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
    const members = Object.create(null);
    if (rawOrg.members && typeof rawOrg.members === 'object') {
      Object.keys(rawOrg.members).forEach(function (uKey) {
        const m = rawOrg.members[uKey];
        if (!m || typeof m !== 'object' || typeof m.username !== 'string') return;
        const cleanKey = normUser(m.username_lc || m.username);
        if (!cleanKey || !USERNAME_RE.test(m.username.trim())) return;
        const role = ROLE_SET.has(m.role) ? m.role : 'guest';
        const perms = m.permissions && typeof m.permissions === 'object'
          ? clonePerms(m.permissions)
          : clonePerms(ROLE_DEFAULTS[role]);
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
    return { members: members, appPolicies: appPolicies };
  }

  async function exportOrgBundle(params) {
    const p = params || {};
    const options = p.opts || {};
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
        seen.add(k);
        selectedKeys.push(k);
      }
    });
    if (selectedKeys.length === 0) {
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

    if (!hasAdmin) {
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

    const exportedAt = new Date().toISOString();
    const payload = {
      format: ORG_BUNDLE_FORMAT,
      version: ORG_BUNDLE_VERSION,
      exportedAt: exportedAt,
      exportedBy: actor.username,
      lockDevice: true,
      org: {
        id: org.id,
        name: org.name,
        name_lc: org.name_lc,
        createdAt: org.createdAt || exportedAt,
        createdBy: org.createdBy || actor.username,
        defaultRole: org.defaultRole === 'guest' ? 'guest' : 'member',
        members: filteredMembers,
        appPolicies: filteredPolicies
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
    const text = JSON.stringify(bundle);
    if (text.length > MAX_ORG_BUNDLE_BYTES) {
      throw new Error('Organization export exceeds the 50 MB limit.');
    }

    const dateStamp = exportedAt.slice(0, 10);
    return {
      filename: safeOrgSlugForFilename(org.name) + '-locked-org-' + dateStamp + '.carnsi-org',
      text: text,
      bundle: bundle,
      exportedAt: exportedAt,
      accountCount: accounts.length,
      policyCount: countPolicyEntries(filteredPolicies),
      includesData: p.includeData === true
    };
  }

  function parseAndValidateOrgBundle(bundleText) {
    const rawText = String(bundleText || '');
    if (!rawText) throw new Error('Organization file is empty.');
    if (rawText.length > MAX_ORG_BUNDLE_BYTES) {
      throw new Error('Organization file exceeds the 50 MB limit.');
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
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
    const rawAccounts = Array.isArray(payload.accounts) ? payload.accounts : null;
    if (!rawAccounts || rawAccounts.length === 0) {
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

    if (!hasAdmin) {
      throw new Error('Organization file must include at least one administrator account.');
    }

    const sanitizedOrg = {
      id: rawOrg.id.trim(),
      name: validName.name,
      name_lc: validName.name_lc,
      createdAt: rawOrg.createdAt || null,
      createdBy: rawOrg.createdBy || null,
      defaultRole: rawOrg.defaultRole === 'guest' ? 'guest' : 'member',
      members: cleanOrgData.members,
      appPolicies: cleanOrgData.appPolicies
    };

    return {
      payload: payload,
      org: sanitizedOrg,
      accounts: sanitizedAccounts,
      policyCount: countPolicyEntries(sanitizedOrg.appPolicies)
    };
  }

  function inspectOrgBundle(bundleText) {
    const parsed = parseAndValidateOrgBundle(bundleText);
    return {
      orgId: parsed.org.id,
      orgName: parsed.org.name,
      defaultRole: parsed.org.defaultRole,
      exportedAt: parsed.payload.exportedAt || null,
      exportedBy: parsed.payload.exportedBy || null,
      lockDevice: true,
      accounts: parsed.accounts.map(function (a) {
        return {
          username: a.username,
          username_lc: a.username_lc,
          role: a.role,
          hasData: a.hasData
        };
      }),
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
    PERMISSION_LABELS,
    ROLE_DEFAULTS,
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
    getMemberAppAccess,
    setMemberAppAccess,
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
    inspectOrgBundle,
    importOrgBundle,
    resetInstance
  };
});
