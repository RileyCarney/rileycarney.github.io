'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCIAM = require('../system/auth/iam.js');
const Policy = require('../system/ai/connectors/policy.js');
const ToolHost = require('../system/ai/connectors/tool-host.js');

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] || null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

test('default permissions: admin allowed, member and guest denied by default', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('AI Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'carol', 'guest', { rawStorage });

  assert.equal(RCIAM.canUseAi(org.id, 'alice', 'gemini', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUseAiTool(org.id, 'alice', 'fs.virtual.read', {}, { rawStorage }).allowed, true);

  assert.equal(RCIAM.canUseAi(org.id, 'bob', 'gemini', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canUseAiTool(org.id, 'bob', 'fs.virtual.read', {}, { rawStorage }).allowed, false);

  assert.equal(RCIAM.canUseAi(org.id, 'carol', 'gemini', { rawStorage }).allowed, false);
});

test('group overrides can widen or narrow org AI policy and track source map', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Override Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  RCIAM.setAiPolicy(org.id, 'alice', {
    allowedProviders: ['gemini'],
    allowedTools: ['fs.virtual.read'],
    requireApproval: 'writes'
  }, { rawStorage });

  const g1 = RCIAM.createGroup(org.id, 'alice', 'AI Devs', { rawStorage });
  RCIAM.addGroupMember(org.id, 'alice', g1.id, 'bob', { rawStorage });
  RCIAM.updateGroupPermissions(org.id, 'alice', g1.id, { useAiConnectors: true, aiTools: true }, { rawStorage });
  RCIAM.setGroupAiPolicy(org.id, 'alice', g1.id, {
    allowedProviders: ['anthropic', 'openai'],
    allowedTools: ['fs.virtual.read', 'shell.exec'],
    requireApproval: 'never'
  }, { rawStorage });

  const eff1 = RCIAM.resolveAiPolicy(org.id, 'bob', { rawStorage });
  assert.equal(eff1.allowed, true);
  assert.equal(eff1.canUseTools, true);
  assert.deepEqual(eff1.policy.allowedProviders.sort(), ['anthropic', 'openai']);
  assert.equal(eff1.source.allowedProviders, 'group:' + g1.id);
  assert.equal(RCIAM.canUseAi(org.id, 'bob', 'gemini', { rawStorage }).allowed, false);
  assert.equal(RCIAM.canUseAi(org.id, 'bob', 'anthropic', { rawStorage }).allowed, true);

  // Second group: multi-group union for lists, strictest for requireApproval, deny-wins for booleans
  const g2 = RCIAM.createGroup(org.id, 'alice', 'Strict Group', { rawStorage });
  RCIAM.addGroupMember(org.id, 'alice', g2.id, 'bob', { rawStorage });
  RCIAM.setGroupAiPolicy(org.id, 'alice', g2.id, {
    allowedProviders: ['gemini'],
    allowUserOwnedKeys: false,
    requireApproval: 'always'
  }, { rawStorage });

  const eff2 = RCIAM.resolveAiPolicy(org.id, 'bob', { rawStorage });
  assert.deepEqual(eff2.policy.allowedProviders.sort(), ['anthropic', 'gemini', 'openai']);
  assert.equal(eff2.policy.requireApproval, 'always');
  assert.equal(eff2.policy.allowUserOwnedKeys, false);
  assert.ok(eff2.source.requireApproval.startsWith('groups:'));
});

test('service accounts are denied unless explicitly granted via group policy', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('SA Org', 'alice', { rawStorage });
  const sa = RCIAM.createServiceAccount(org.id, 'alice', { name: 'Bot', description: 'AI bot' }, { rawStorage });

  assert.equal(RCIAM.canUseAi(org.id, { serviceAccountId: sa.id }, 'gemini', { rawStorage }).allowed, false);

  const g = RCIAM.createGroup(org.id, 'alice', 'Bot Group', { rawStorage });
  RCIAM.addGroupServiceAccount(org.id, 'alice', g.id, sa.id, { rawStorage });
  RCIAM.updateGroupPermissions(org.id, 'alice', g.id, { useAiConnectors: true }, { rawStorage });

  assert.equal(RCIAM.canUseAi(org.id, { serviceAccountId: sa.id }, 'gemini', { rawStorage }).allowed, true);
  assert.equal(RCIAM.canUseAiTool(org.id, { serviceAccountId: sa.id }, 'fs.virtual.read', {}, { rawStorage }).allowed, false);
});

test('user preferences may only narrow effective policy, never widen', () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Narrow Org', 'alice', { rawStorage });
  RCIAM.setAiPolicy(org.id, 'alice', {
    allowedProviders: ['gemini', 'anthropic'],
    requireApproval: 'writes'
  }, { rawStorage });

  const storeMem = makeMemoryStorage();
  const secureStore = {
    isUnlocked: () => true,
    getItem: (k) => storeMem.getItem(k),
    setItem: (k, v) => storeMem.setItem(k, v)
  };
  const session = { isAuthenticated: () => true, getCurrentUser: () => ({ username: 'alice' }) };
  Policy.configure({ iam: RCIAM, session, secureStore, rawStorage });

  // Attempt to widen providers (openai) and weaken approval (never)
  Policy.setUserNarrowing({
    allowedProviders: ['gemini', 'openai'],
    requireApproval: 'never'
  });

  const eff = Policy.getEffectivePolicy();
  assert.deepEqual(eff.policy.allowedProviders, ['gemini']);
  assert.equal(eff.policy.requireApproval, 'writes');
  assert.equal(Policy.canUseProvider('openai').allowed, false);
  assert.equal(Policy.canUseProvider('anthropic').allowed, false);
  assert.equal(Policy.canUseProvider('gemini').allowed, true);

  // Stronger approval works
  Policy.setUserNarrowing({ requireApproval: 'always' });
  assert.equal(Policy.getEffectivePolicy().policy.requireApproval, 'always');

  Policy.resetConfig();
});

test('legacy org migration defaults missing useAiConnectors and aiTools to false for members and true for admin', () => {
  const rawStorage = makeMemoryStorage();
  rawStorage.setItem(RCIAM.IAM_REGISTRY_KEY, JSON.stringify({
    version: 1,
    deviceLock: null,
    activeOrgByUser: {},
    orgs: {
      org_legacy: {
        id: 'org_legacy',
        name: 'Legacy Org',
        name_lc: 'legacy org',
        defaultRole: 'member',
        roles: {
          administrator: {
            name: 'administrator',
            label: 'Administrator',
            permissions: { manageOrg: true, manageSettings: true, accessProtectedApps: true, installApps: true, exportProfiles: true, exportSite: true }
          },
          member: {
            name: 'member',
            label: 'Member',
            permissions: { manageOrg: false, manageSettings: true, accessProtectedApps: true, installApps: false, exportProfiles: true, exportSite: true }
          }
        },
        members: {
          alice: { username: 'alice', username_lc: 'alice', role: 'administrator', permissions: { manageOrg: true, manageSettings: true, accessProtectedApps: true, installApps: true, exportProfiles: true, exportSite: true } },
          bob: { username: 'bob', username_lc: 'bob', role: 'member', permissions: { manageOrg: false, manageSettings: true, accessProtectedApps: true, installApps: false, exportProfiles: true, exportSite: true } }
        }
      }
    }
  }));

  const org = RCIAM.getOrg('org_legacy', { rawStorage });
  assert.equal(org.members.alice.permissions.useAiConnectors, true);
  assert.equal(org.members.alice.permissions.aiTools, true);
  assert.equal(org.members.bob.permissions.useAiConnectors, false);
  assert.equal(org.members.bob.permissions.aiTools, false);
  assert.deepEqual(org.aiConnectors.allowedProviders, ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot']);
});

test('locked session and non-admin policy edits are rejected; revocation aborts running tool', async () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Live Org', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  assert.throws(() => RCIAM.setAiPolicy(org.id, 'bob', { requireApproval: 'never' }, { rawStorage }), /administrators/);

  const listeners = new Set();
  const mockPolicy = {
    canUseTool: () => ({ allowed: true, requireApproval: 'never', source: 'org', effective: { canUseTools: true, policy: { allowedTools: ['slow_tool'] } } }),
    onPolicyChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    getSessionState: () => ({ orgId: org.id, username: 'alice' })
  };

  ToolHost.configure({ policy: mockPolicy });
  ToolHost.clearTools();
  ToolHost.registerTool({
    id: 'slow_tool',
    execute: (_args, ctx) => new Promise((_resolve, reject) => {
      ctx.signal.addEventListener('abort', () => {
        const e = new Error('aborted');
        e.name = 'AbortError';
        reject(e);
      });
    })
  });

  const execPromise = ToolHost.executeToolCall({ toolId: 'slow_tool', args: {} });
  setTimeout(() => listeners.forEach((fn) => fn({ action: 'ai-policy' })), 10);
  const res = await execPromise;
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'aborted');

  ToolHost.resetConfig();
});
