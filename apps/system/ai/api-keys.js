/* ==========================================================================
   apps/system/ai/api-keys.js
   Scoped API key generator, SHA-256 verifier, and encrypted per-user store.
   - Zero external dependencies. UMD: window.CarnSiApiKeys / module.exports
   - Stores ONLY key metadata + SHA-256 digest under carnsi_ai_api_keys_v1
     (encrypted per-user by RCSecureStore when signed in).
   - Strictly requires an authenticated RCSession to create, list, revoke,
     or delete API keys.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiApiKeys = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const STORAGE_KEY = 'carnsi_ai_api_keys_v1';
  const KEY_PREFIX = 'carnsi_live_';
  const MAX_LABEL_LEN = 80;
  const VALID_PERMISSIONS = new Set(['read', 'write']);
  const DEFAULT_APP_SLUGS = Object.freeze([
    'agent-context-studio',
    'ai-connect',
    'ai-cost-calculator',
    'amazon-returns',
    'c2pa-verifier',
    'calendar',
    'dashboard-design',
    'education',
    'general-design',
    'har-analyzer',
    'icon-design',
    'local-media-studio',
    'local-sql-bench',
    'music-player',
    'npc-studio',
    'nugget',
    'paint',
    'passkey-lab',
    'password-manager',
    'pinball',
    'programming',
    'rc-travel',
    'rc-typing',
    'site-exporter',
    'solitaire',
    'testing',
    'to-do-list',
    'website-design'
  ]);

  let _overrides = {};

  function configure(deps) {
    _overrides = deps && typeof deps === 'object' ? Object.assign({}, deps) : {};
  }

  function resetConfig() {
    _overrides = {};
  }

  function getTargetRoot() {
    return _overrides.env || root;
  }

  function getSession() {
    if (_overrides.session !== undefined) return _overrides.session;
    const targetRoot = getTargetRoot();
    if (!targetRoot) return null;
    const candidates = ['self', 'parent', 'opener'];
    for (let i = 0; i < candidates.length; i++) {
      try {
        const win = candidates[i] === 'self' ? targetRoot : targetRoot[candidates[i]];
        if (win && (candidates[i] === 'self' || win !== targetRoot) &&
            win.RCSession && typeof win.RCSession.isAuthenticated === 'function') {
          return win.RCSession;
        }
      } catch (_e) { /* ignore cross-origin */ }
    }
    return null;
  }

  function getIamMod() {
    if (_overrides.iam !== undefined) return _overrides.iam;
    const targetRoot = getTargetRoot();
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

  function getStorage() {
    if (_overrides.storage !== undefined) return _overrides.storage;
    const targetRoot = getTargetRoot();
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

  function nowIso() {
    if (typeof _overrides.now === 'function') {
      const val = _overrides.now();
      return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
    }
    return new Date().toISOString();
  }

  function makeError(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function isLoggedIn() {
    const session = getSession();
    if (!session || typeof session.isAuthenticated !== 'function') return false;
    try {
      return Boolean(session.isAuthenticated());
    } catch (_e) {
      return false;
    }
  }

  function getCurrentUser() {
    if (!isLoggedIn()) return null;
    const session = getSession();
    if (!session || typeof session.getCurrentUser !== 'function') return null;
    try {
      return session.getCurrentUser() || null;
    } catch (_e) {
      return null;
    }
  }

  function requireAuth() {
    if (!isLoggedIn()) {
      throw makeError('AUTH_REQUIRED', 'Sign in to generate and manage API keys.');
    }
  }

  function randomBytes(length) {
    const webCrypto = (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
    if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
      const buf = new Uint8Array(length);
      webCrypto.getRandomValues(buf);
      return buf;
    }
    if (typeof require === 'function') {
      const nodeCrypto = require('node:crypto');
      return new Uint8Array(nodeCrypto.randomBytes(length));
    }
    throw makeError('INTERNAL_ERROR', 'No secure random generator available.');
  }

  function toBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    let b64;
    if (typeof btoa === 'function') {
      b64 = btoa(binary);
    } else if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(bytes).toString('base64');
    } else {
      throw makeError('INTERNAL_ERROR', 'No base64 encoder available.');
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function bytesToHex(bytes) {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  async function sha256Hex(text) {
    const input = String(text);
    const webCrypto = (root && root.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
    if (webCrypto && webCrypto.subtle && typeof webCrypto.subtle.digest === 'function') {
      const enc = new TextEncoder();
      const digest = await webCrypto.subtle.digest('SHA-256', enc.encode(input));
      return bytesToHex(new Uint8Array(digest));
    }
    if (typeof require === 'function') {
      const nodeCrypto = require('node:crypto');
      return nodeCrypto.createHash('sha256').update(input, 'utf8').digest('hex');
    }
    throw makeError('INTERNAL_ERROR', 'No SHA-256 implementation available.');
  }

  function readRecords() {
    const ls = getStorage();
    if (!ls) return [];
    try {
      const raw = ls.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function writeRecords(records) {
    const ls = getStorage();
    if (!ls) {
      throw makeError('INTERNAL_ERROR', 'Storage is unavailable.');
    }
    ls.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  function sanitizeRecord(rec) {
    return {
      id: rec.id,
      label: rec.label,
      prefix: rec.prefix,
      scopes: Array.isArray(rec.scopes) ? rec.scopes.slice() : ['*'],
      permissions: Array.isArray(rec.permissions) ? rec.permissions.slice() : ['read'],
      serviceAccountId: rec.serviceAccountId || null,
      orgId: rec.orgId || null,
      createdAt: rec.createdAt || null,
      lastUsedAt: rec.lastUsedAt || null,
      revokedAt: rec.revokedAt || null
    };
  }

  function normalizeScopes(scopes) {
    if (!Array.isArray(scopes) || scopes.length === 0) return ['*'];
    const cleaned = [];
    const seen = new Set();
    for (let i = 0; i < scopes.length; i++) {
      const s = String(scopes[i] || '').trim().toLowerCase();
      if (!s) continue;
      if (s === '*') return ['*'];
      if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(s)) {
        throw makeError('INVALID_PARAMS', 'Invalid scope: ' + s);
      }
      if (!seen.has(s)) {
        seen.add(s);
        cleaned.push(s);
      }
    }
    return cleaned.length > 0 ? cleaned : ['*'];
  }

  function normalizePermissions(permissions) {
    if (!Array.isArray(permissions) || permissions.length === 0) return ['read'];
    const out = [];
    const seen = new Set();
    for (let i = 0; i < permissions.length; i++) {
      const p = String(permissions[i] || '').trim().toLowerCase();
      if (!VALID_PERMISSIONS.has(p)) {
        throw makeError('INVALID_PARAMS', 'Invalid permission: ' + p);
      }
      if (!seen.has(p)) {
        seen.add(p);
        out.push(p);
      }
    }
    if (out.includes('write') && !out.includes('read')) {
      out.unshift('read');
    }
    return out.length > 0 ? out : ['read'];
  }

  function constantTimeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  async function createKey(opts) {
    requireAuth();
    const options = opts && typeof opts === 'object' ? opts : {};
    const label = String(options.label || '').trim();
    if (!label) {
      throw makeError('INVALID_PARAMS', 'Key label is required.');
    }
    if (label.length > MAX_LABEL_LEN) {
      throw makeError('INVALID_PARAMS', 'Key label must be ' + MAX_LABEL_LEN + ' characters or fewer.');
    }
    const scopes = normalizeScopes(options.scopes);
    const permissions = normalizePermissions(options.permissions);
    const serviceAccountId = typeof options.serviceAccountId === 'string' && options.serviceAccountId.trim()
      ? options.serviceAccountId.trim()
      : null;
    const orgId = typeof options.orgId === 'string' && options.orgId.trim()
      ? options.orgId.trim()
      : null;

    const rawSecret = toBase64Url(randomBytes(32));
    const rawKey = KEY_PREFIX + rawSecret;
    const hash = await sha256Hex(rawKey);
    const id = 'key_' + bytesToHex(randomBytes(6));
    const record = {
      id: id,
      label: label,
      prefix: rawKey.slice(0, 16),
      hash: hash,
      scopes: scopes,
      permissions: permissions,
      serviceAccountId: serviceAccountId,
      orgId: orgId,
      createdAt: nowIso(),
      lastUsedAt: null,
      revokedAt: null
    };

    const records = readRecords();
    records.unshift(record);
    writeRecords(records);

    return {
      record: sanitizeRecord(record),
      rawKey: rawKey
    };
  }

  function listKeys() {
    if (!isLoggedIn()) return [];
    return readRecords().map(sanitizeRecord);
  }

  function revokeKey(id) {
    requireAuth();
    const keyId = String(id || '').trim();
    const records = readRecords();
    let found = null;
    for (let i = 0; i < records.length; i++) {
      if (records[i].id === keyId) {
        if (!records[i].revokedAt) {
          records[i].revokedAt = nowIso();
        }
        found = records[i];
        break;
      }
    }
    if (!found) {
      throw makeError('NOT_FOUND', 'API key not found: ' + keyId);
    }
    writeRecords(records);
    return sanitizeRecord(found);
  }

  function deleteKey(id) {
    requireAuth();
    const keyId = String(id || '').trim();
    const records = readRecords();
    const next = records.filter(function (r) { return r.id !== keyId; });
    if (next.length === records.length) {
      throw makeError('NOT_FOUND', 'API key not found: ' + keyId);
    }
    writeRecords(next);
    return { deleted: true, id: keyId };
  }

  async function verifyKey(rawKey, req) {
    if (!isLoggedIn()) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        message: 'Sign in to validate and use personal API keys.'
      };
    }
    const candidate = String(rawKey || '').trim();
    if (!candidate.startsWith(KEY_PREFIX)) {
      return {
        ok: false,
        code: 'INVALID_API_KEY',
        message: 'API key format is invalid.'
      };
    }
    const hash = await sha256Hex(candidate);
    const records = readRecords();
    let match = null;
    for (let i = 0; i < records.length; i++) {
      if (records[i] && typeof records[i].hash === 'string' && constantTimeEqualHex(records[i].hash, hash)) {
        match = records[i];
        break;
      }
    }
    if (!match) {
      return {
        ok: false,
        code: 'INVALID_API_KEY',
        message: 'API key was not recognized.'
      };
    }
    if (match.revokedAt) {
      return {
        ok: false,
        code: 'INVALID_API_KEY',
        message: 'API key has been revoked.'
      };
    }

    const request = req && typeof req === 'object' ? req : {};
    const slug = String(request.slug || '').trim().toLowerCase();
    const readOnly = request.readOnly !== false;
    const scopes = Array.isArray(match.scopes) ? match.scopes : ['*'];
    const permissions = Array.isArray(match.permissions) ? match.permissions : ['read'];

    if (slug && !scopes.includes('*') && !scopes.includes(slug)) {
      return {
        ok: false,
        code: 'FORBIDDEN_SCOPE',
        message: 'API key does not grant access to app "' + slug + '".'
      };
    }
    if (!readOnly && !permissions.includes('write')) {
      return {
        ok: false,
        code: 'FORBIDDEN_SCOPE',
        message: 'API key is read-only and cannot execute write actions.'
      };
    }

    const iam = getIamMod();
    const user = getCurrentUser();
    if (match.serviceAccountId) {
      let targetOrgId = match.orgId || null;
      if (!targetOrgId && iam && typeof iam.getEffectiveContext === 'function' && user && user.username) {
        const effCtx = iam.getEffectiveContext(user.username);
        if (effCtx && effCtx.org && effCtx.org.id) {
          targetOrgId = effCtx.org.id;
        }
      }
      if (iam && typeof iam.isServiceAccountAppApiAllowed === 'function' && targetOrgId && slug) {
        const saPolicy = iam.isServiceAccountAppApiAllowed(targetOrgId, match.serviceAccountId, slug, { readOnly: readOnly });
        if (saPolicy && saPolicy.allowed === false) {
          return {
            ok: false,
            code: 'FORBIDDEN_BY_ORG_POLICY',
            message: saPolicy.reason || ('Service account is not permitted to access app "' + slug + '".')
          };
        }
      }
    } else if (iam && slug && user && user.username) {
      const apiPolicy = iam.isAppApiAllowed(user.username, slug, { readOnly: readOnly });
      if (apiPolicy && apiPolicy.allowed === false) {
        return {
          ok: false,
          code: 'FORBIDDEN_BY_ORG_POLICY',
          message: apiPolicy.reason || ('API access for app "' + slug + '" is disabled by your organization.')
        };
      }
    }

    match.lastUsedAt = nowIso();
    writeRecords(records);

    return {
      ok: true,
      record: sanitizeRecord(match)
    };
  }

  function buildUsageSnippet(opts) {
    const options = opts && typeof opts === 'object' ? opts : {};
    const key = String(options.rawKey || 'carnsi_live_YOUR_KEY');
    const slug = String(options.slug || 'calendar');
    const targetSlug = slug === '*' ? 'calendar' : slug;
    const origin = String(options.origin || 'https://carn.si').replace(/\/+$/, '');
    const action = options.action || 'listEvents';

    return [
      '// carn.si Client Bridge Usage (in-browser / WebMCP agent)',
      '// OpenAPI 3.1 Spec: ' + origin + '/apps/' + targetSlug + '/openapi.json',
      '',
      'const result = await window.CarnSiHubAI.call(',
      '  ' + JSON.stringify(targetSlug) + ',',
      '  ' + JSON.stringify(action) + ',',
      '  {},',
      '  { apiKey: ' + JSON.stringify(key) + ' }',
      ');',
      '',
      '// Direct inside the app iframe:',
      '// await window.CarnSiAI.call(' + JSON.stringify(action) + ', {}, { apiKey: ' + JSON.stringify(key) + ' });',
      '',
      '// Note: carn.si is 100% static client-side. Keys are verified locally',
      '// against SHA-256 hashes inside encrypted RCSecureStore.'
    ].join('\n');
  }

  return Object.freeze({
    STORAGE_KEY,
    KEY_PREFIX,
    DEFAULT_APP_SLUGS,
    configure,
    resetConfig,
    isLoggedIn,
    getCurrentUser,
    createKey,
    listKeys,
    revokeKey,
    deleteKey,
    verifyKey,
    buildUsageSnippet
  });
});
