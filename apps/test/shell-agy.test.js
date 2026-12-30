'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const FS = require('../system/shell/shell-fs.js');
const Commands = require('../system/shell/shell-commands.js');
const Agy = require('../system/shell/shell-agy.js');

function makeMockStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
}

function makePolicy(opts) {
  const o = Object.assign({
    unlocked: true,
    isGuest: false,
    username: 'alice',
    orgId: 'org_1',
    allowed: true,
    canUseTools: true,
    allowedProviders: ['gemini', 'github-copilot'],
    allowedTools: ['fs.virtual.list', 'fs.virtual.read', 'fs.virtual.write']
  }, opts || {});

  return {
    getSessionState() {
      return {
        unlocked: o.unlocked,
        isGuest: o.isGuest,
        username: o.isGuest ? null : o.username,
        orgId: o.orgId,
        reason: o.unlocked ? '' : 'Session is locked.'
      };
    },
    getEffectivePolicy() {
      return {
        allowed: o.allowed,
        canUseTools: o.canUseTools,
        orgId: o.orgId,
        username: o.username,
        policy: {
          allowedProviders: o.allowedProviders.slice(),
          allowedTools: o.allowedTools.slice()
        }
      };
    },
    canUseProvider(prov) {
      if (!o.unlocked || o.isGuest) return { allowed: false, reason: 'Session locked or guest.', source: 'session-locked' };
      if (!o.allowed) return { allowed: false, reason: 'useAiConnectors denied.', source: 'permission:useAiConnectors' };
      if (o.allowedProviders.indexOf(prov) === -1) return { allowed: false, reason: 'Provider disabled by org.', source: 'org' };
      return { allowed: true, reason: '', source: 'org' };
    },
    canUseTool(toolId) {
      if (!o.unlocked || o.isGuest) return { allowed: false, reason: 'Session locked or guest.', source: 'session-locked' };
      if (!o.allowed) return { allowed: false, reason: 'useAiConnectors denied.', source: 'permission:useAiConnectors' };
      if (!o.canUseTools) return { allowed: false, reason: 'aiTools denied.', source: 'permission:aiTools' };
      if (o.allowedTools.indexOf(toolId) === -1) return { allowed: false, reason: 'Tool ' + toolId + ' disabled by org.', source: 'org' };
      return { allowed: true, reason: '', source: 'org' };
    }
  };
}

function makeVirtualFiles(opts) {
  const o = opts || {};
  const files = o.files || {
    '/data/alice/notes.txt': { text: 'hello alice', defaultLocked: false, adminLock: null },
    '/data/alice/locked-default.txt': { text: 'default secret', defaultLocked: true, adminLock: null },
    '/data/alice/locked-admin.txt': { text: 'admin secret', defaultLocked: false, adminLock: { orgId: 'org_1', lockedBy: 'admin' } },
    '/data/bob/private.txt': { text: 'bob secret', defaultLocked: false, adminLock: null }
  };
  const currentUser = o.user || 'alice';

  return {
    canAccessPath(targetPath) {
      if (targetPath.startsWith('/data/system/ai-audit')) {
        return { allowed: false, reason: 'Central AI audit logs are restricted.' };
      }
      if (targetPath.startsWith('/data/bob/') && currentUser !== 'bob') {
        return { allowed: false, reason: 'Access denied: you do not have permission to access "bob"\'s folder.' };
      }
      return { allowed: true, reason: '' };
    },
    async listDirectory(dir) {
      return Object.keys(files)
        .filter((p) => p.startsWith(dir.replace(/\/+$/, '') + '/'))
        .map((p) => ({
          path: p,
          name: p.split('/').pop(),
          defaultLocked: files[p].defaultLocked,
          adminLock: files[p].adminLock
        }));
    },
    async readFile(p) {
      if (!files[p]) throw new Error('Not found: ' + p);
      return { path: p, text: files[p].text };
    },
    async putFile(p, content) {
      files[p] = { text: content, defaultLocked: false, adminLock: null };
      return { path: p, size: content.length };
    }
  };
}

function makeHarness(opts) {
  const o = opts || {};
  const fs = FS.createShellFS({
    storage: makeMockStorage(),
    fallbackPaths: [
      { path: 'README.md', type: 'blob', size: 100 },
      { path: 'apps/demo/index.html', type: 'blob', size: 200 },
      { path: 'apps/demo/app.js', type: 'blob', size: 300 }
    ]
  });
  const captured = [];
  const runtime = Commands.createShellRuntime({
    fs,
    initialUser: o.user || 'alice',
    fetchFileText: async (absPath) => {
      if (absPath === '/apps/demo/app.js') return 'console.log("demo");';
      if (absPath === '/README.md') return '# carn.si README';
      const ov = fs.getOverlayFile(absPath);
      if (ov) return ov.content;
      throw new Error('No such file: ' + absPath);
    },
    promptInteractive: async () => (o.interactiveQueue && o.interactiveQueue.length > 0 ? o.interactiveQueue.shift() : null),
    agyPolicy: o.policy,
    agyVirtualFiles: o.virtualFiles,
    agyProvider: o.provider || {
      async *chatStream(params) {
        captured.push(params);
        yield { type: 'text', text: 'Mock Antigravity reply' };
        yield { type: 'usage', inputTokens: 12, outputTokens: 5 };
        yield { type: 'done', finishReason: 'stop' };
      }
    },
    agyKeyVault: o.keyVault || { getKey(id) { return id === 'gemini' ? 'test_gemini_key' : ''; } }
  });

  async function exec(cmd) {
    const out = [];
    const err = [];
    await runtime.executeLine(cmd, {
      out: (line) => out.push(String(line)),
      err: (line) => err.push(String(line))
    });
    return { out, err, errorLevel: runtime.getErrorLevel() };
  }

  return { fs, runtime, exec, captured };
}

test('both agy and copilot commands are registered in shell-commands.js', () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  const names = h.runtime.getCommandNames();
  assert.ok(names.includes('agy'));
  assert.ok(names.includes('copilot'));
});

test('agy help topics, usage, agentview, and completion scripts work', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  const help = await h.exec('agy help permissions');
  assert.equal(help.errorLevel, 0);
  assert.ok(help.out.some((l) => l.includes('IAM-enforced')));
  assert.ok(help.out.some((l) => l.includes('antigravity.google/docs/features/?tab=cli')));

  const usage = await h.exec('agy usage');
  assert.equal(usage.errorLevel, 0);
  assert.ok(usage.out.some((l) => l.includes('Antigravity CLI usage:')));

  const av = await h.exec('agy agentview');
  assert.equal(av.errorLevel, 0);
  assert.ok(av.out.some((l) => l.includes('Antigravity AgentView')));

  for (const sh of ['bash', 'zsh', 'fish']) {
    const comp = await h.exec('agy completion ' + sh);
    assert.equal(comp.errorLevel, 0);
    assert.ok(comp.out.join('\n').includes('agy'));
  }
});

test('agy parseFlags handles Antigravity CLI startup flags', () => {
  const parsed = Agy.parseFlags([
    '--mode', 'accept-edits',
    '--model=gemini-2.5-pro',
    '--effort', 'high',
    '-c',
    '--sandbox',
    '--project', '/apps/demo',
    '--add-dir', '/data/alice',
    '--dangerously-skip-permissions',
    '-p', 'hello world'
  ]);
  assert.equal(parsed.mode, 'accept-edits');
  assert.equal(parsed.model, 'gemini-2.5-pro');
  assert.equal(parsed.effort, 'high');
  assert.equal(parsed.continueSession, true);
  assert.equal(parsed.sandbox, true);
  assert.equal(parsed.project, '/apps/demo');
  assert.deepEqual(parsed.addDirs, ['/data/alice']);
  assert.equal(parsed.dangerouslySkipPermissions, true);
  assert.equal(parsed.prompt, 'hello world');
});

test('checkFileAccess enforces IAM, provider, directory scope, and locks', async () => {
  const policy = makePolicy();
  const vf = makeVirtualFiles({ user: 'alice' });

  const ok = await Agy.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.storage, 'virtual');

  const defLocked = await Agy.checkFileAccess('/data/alice/locked-default.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(defLocked.allowed, false);
  assert.equal(defLocked.source, 'file-locked');

  const admLocked = await Agy.checkFileAccess('/data/alice/locked-admin.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(admLocked.allowed, false);
  assert.equal(admLocked.source, 'file-locked');

  const otherUser = await Agy.checkFileAccess('/data/bob/private.txt', {
    mode: 'read', cwd: '/data', allowedDirs: ['/data'], policy, virtualFiles: vf
  });
  assert.equal(otherUser.allowed, false);
  assert.equal(otherUser.source, 'iam-file-access');

  const audit = await Agy.checkFileAccess('/data/system/ai-audit/org_1/log.json', {
    mode: 'read', cwd: '/data', allowedDirs: ['/data'], policy, virtualFiles: vf
  });
  assert.equal(audit.allowed, false);
  assert.equal(audit.source, 'audit-protected');

  const traversal = await Agy.checkFileAccess('../bob/private.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(traversal.allowed, false);
  assert.equal(traversal.source, 'path-traversal');

  const noProvider = await Agy.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'],
    policy: makePolicy({ allowedProviders: ['github-copilot'] }), virtualFiles: vf
  });
  assert.equal(noProvider.allowed, false);
});

test('agy -p attaches allowed @file in cwd and denies out-of-cwd @file', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  await h.exec('cd /apps/demo');
  const res = await h.exec('agy -p "Explain @app.js and @/README.md"');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.includes('Mock Antigravity reply'));
  assert.ok(res.err.some((l) => l.includes('README.md') && l.includes('outside allowed directories')));
  assert.equal(h.captured.length, 1);
  assert.equal(h.captured[0].model, Agy.DEFAULT_MODEL);
  const sent = h.captured[0].messages.map((m) => m.content).join('\n');
  assert.ok(sent.includes('console.log("demo");'));
  assert.ok(!sent.includes('# carn.si README'));
});

test('agy interactive slash commands work and /exit terminates cleanly', async () => {
  const h = makeHarness({
    policy: makePolicy(),
    virtualFiles: makeVirtualFiles(),
    interactiveQueue: [
      '/mode accept-edits',
      '/effort high',
      '/model gemini-2.5-pro',
      '/sandbox',
      '/agents',
      '/btw quick question',
      '/usage',
      '/config',
      '/exit'
    ]
  });
  const res = await h.exec('agy');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.some((l) => l.includes('Mode set to: accept-edits')));
  assert.ok(res.out.some((l) => l.includes('Effort set to: high')));
  assert.ok(res.out.some((l) => l.includes('Model set to: gemini-2.5-pro')));
  assert.ok(res.out.some((l) => l.includes('Sandbox mode: ON')));
  assert.ok(res.out.some((l) => l.includes('Active sessions: 1')));
  assert.ok(res.out.some((l) => l.includes('Reported input tokens: 12')));
  assert.ok(res.out.some((l) => l.includes('Mock Antigravity reply')));
  // /btw is ephemeral so message count stays 0
  assert.ok(res.out.some((l) => l.includes('Messages: 0')));
});

test('agy init allows unlocked virtual data dir and respects IAM write denials', async () => {
  const vf = makeVirtualFiles();
  const h = makeHarness({ policy: makePolicy(), virtualFiles: vf });
  h.runtime.state.cwd = '/data/alice';
  const ok = await h.exec('agy init');
  assert.equal(ok.errorLevel, 0);
  assert.ok(ok.out.some((l) => l.includes('/data/alice/.antigravity/rules.md')));

  const deniedH = makeHarness({
    policy: makePolicy({ allowedTools: ['fs.virtual.read'] }),
    virtualFiles: vf
  });
  deniedH.runtime.state.cwd = '/data/alice';
  const denied = await deniedH.exec('agy init');
  assert.equal(denied.errorLevel, 1);
});
