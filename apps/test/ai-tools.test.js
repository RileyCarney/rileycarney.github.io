'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCCrypto = require('../system/crypto/rccrypto.js');
const Base = require('../system/ai/connectors/provider-base.js');
const FsVirtual = require('../system/ai/connectors/tools/fs-virtual.js');
const FsPicker = require('../system/ai/connectors/tools/fs-picker.js');
const ToolHost = require('../system/ai/connectors/tool-host.js');

test('fs-virtual and fs-picker block path traversal, outside paths, and central ai-audit directory', () => {
  assert.throws(() => FsVirtual.normalizeVirtualPath('/etc/passwd'), /inside \/data/);
  assert.throws(() => FsVirtual.normalizeVirtualPath('/data/../secret'), /traversal/);
  assert.throws(() => FsVirtual.normalizeVirtualPath('/data/system/ai-audit/org_1/2026-01.log'), /audit directory/);
  assert.throws(() => FsVirtual.normalizeVirtualPath('/data/a\0b'), /null byte/);
  assert.equal(FsVirtual.normalizeVirtualPath('/data/notes/todo.txt'), '/data/notes/todo.txt');

  assert.throws(() => FsPicker.normalizeRelPath('/abs/path'), /Absolute/);
  assert.throws(() => FsPicker.normalizeRelPath('../escape.txt'), /traversal/);
  assert.throws(() => FsPicker.normalizeRelPath('a/../b.txt'), /traversal/);
  assert.deepEqual(FsPicker.normalizeRelPath('sub/file.txt'), ['sub', 'file.txt']);
});

test('tool-host enforces approval modes (always / writes / never) and session grants', async () => {
  let requireApproval = 'writes';
  const mockPolicy = {
    canUseTool: (toolId) => ({
      allowed: true,
      requireApproval,
      source: 'org',
      effective: { canUseTools: true, policy: { allowedTools: [toolId] } }
    }),
    onPolicyChange: () => () => {},
    getSessionState: () => ({ orgId: 'org_1', username: 'alice' })
  };

  ToolHost.configure({ policy: mockPolicy, providerBase: Base, crypto: RCCrypto, conversationLog: null });
  ToolHost.clearTools();
  ToolHost.registerTool({ id: 't.read', isWrite: false, execute: async () => 'read-ok' });
  ToolHost.registerTool({ id: 't.write', isWrite: true, execute: async () => 'write-ok' });

  // writes mode: read auto-runs, write requires approval
  const r1 = await ToolHost.executeToolCall({ toolId: 't.read', args: {}, sessionId: 's1' });
  assert.equal(r1.ok, true);
  assert.ok(r1.output.includes(Base.UNTRUSTED_HEADER));

  const wDenied = await ToolHost.executeToolCall({ toolId: 't.write', args: {}, sessionId: 's1' });
  assert.equal(wDenied.ok, false);
  assert.equal(wDenied.error.code, 'approval_required');

  // allow_session approves subsequent calls in same session only
  let promptCalls = 0;
  const approver = async () => { promptCalls++; return 'allow_session'; };
  const w1 = await ToolHost.executeToolCall({ toolId: 't.write', args: {}, sessionId: 's1', requestApproval: approver });
  const w2 = await ToolHost.executeToolCall({ toolId: 't.write', args: {}, sessionId: 's1', requestApproval: approver });
  assert.equal(w1.ok, true);
  assert.equal(w2.ok, true);
  assert.equal(promptCalls, 1);

  // Different session still prompts
  const w3 = await ToolHost.executeToolCall({ toolId: 't.write', args: {}, sessionId: 's2', requestApproval: async () => 'deny' });
  assert.equal(w3.ok, false);
  assert.equal(w3.error.code, 'user_denied');

  // always mode prompts even for reads
  requireApproval = 'always';
  const r2 = await ToolHost.executeToolCall({ toolId: 't.read', args: {}, sessionId: 's3' });
  assert.equal(r2.ok, false);
  assert.equal(r2.error.code, 'approval_required');

  ToolHost.resetConfig();
});

test('tool-host truncates oversized outputs, labels untrusted data, and enforces timeout', async () => {
  const mockPolicy = {
    canUseTool: () => ({
      allowed: true,
      requireApproval: 'never',
      source: 'org',
      effective: { canUseTools: true, policy: { allowedTools: ['big', 'slow'] } }
    }),
    onPolicyChange: () => () => {},
    getSessionState: () => ({ orgId: 'org_1', username: 'alice' })
  };

  ToolHost.configure({ policy: mockPolicy, providerBase: Base, crypto: RCCrypto, conversationLog: null });
  ToolHost.clearTools();
  ToolHost.registerTool({ id: 'big', execute: async () => 'X'.repeat(5000) });
  ToolHost.registerTool({ id: 'slow', execute: async () => new Promise(() => {}) });

  const bigRes = await ToolHost.executeToolCall({ toolId: 'big', args: {}, maxOutputBytes: 256 });
  assert.equal(bigRes.ok, true);
  assert.equal(bigRes.truncated, true);
  assert.equal(bigRes.untrusted, true);
  assert.ok(bigRes.output.includes('[TRUNCATED:'));
  assert.ok(bigRes.output.includes(Base.UNTRUSTED_HEADER));

  const slowRes = await ToolHost.executeToolCall({ toolId: 'slow', args: {}, timeoutMs: 30 });
  assert.equal(slowRes.ok, false);
  assert.equal(slowRes.error.code, 'timeout');

  ToolHost.resetConfig();
});

test('hub.call_app enforces allowedApps and accessProtectedApps permission', async () => {
  const hubCalls = [];
  const mockHub = {
    listApps: () => [{ slug: 'calendar', title: 'Calendar' }, { slug: 'password-manager', title: 'Passwords' }],
    openApp: (slug) => hubCalls.push('open:' + slug),
    call: async (slug, action) => { hubCalls.push(slug + ':' + action); return { ok: true }; }
  };
  const mockProtected = { isProtectedApp: (slug) => slug === 'password-manager' };
  const mockPolicy = {
    canUseTool: (_toolId, ctx) => {
      if (ctx.appSlug === 'forbidden') return { allowed: false, reason: 'not allowed', source: 'org' };
      return {
        allowed: true,
        requireApproval: 'never',
        source: 'org',
        effective: {
          canUseTools: true,
          permissions: { accessProtectedApps: false },
          policy: { allowedTools: ['hub.call_app'], allowedApps: ['calendar', 'password-manager'] }
        }
      };
    },
    onPolicyChange: () => () => {},
    getSessionState: () => ({ orgId: 'org_1', username: 'alice' })
  };

  ToolHost.configure({ policy: mockPolicy, providerBase: Base, crypto: RCCrypto, conversationLog: null });
  ToolHost.clearTools();
  ToolHost.registerBuiltInTools({ hubAi: mockHub, protectedApps: mockProtected });

  const denied = await ToolHost.executeToolCall({ toolId: 'hub.call_app', args: { slug: 'forbidden', action: 'run' } });
  assert.equal(denied.ok, false);
  assert.equal(denied.error.code, 'policy_denied');

  const protDenied = await ToolHost.executeToolCall({ toolId: 'hub.call_app', args: { slug: 'password-manager', action: 'list' } });
  assert.equal(protDenied.ok, false);
  assert.equal(protDenied.error.code, 'policy_denied');

  const okRes = await ToolHost.executeToolCall({ toolId: 'hub.call_app', args: { slug: 'calendar', action: 'list' } });
  assert.equal(okRes.ok, true);
  assert.deepEqual(hubCalls, ['calendar:list']);

  ToolHost.resetConfig();
});
