'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsNode = require('node:fs');
const pathNode = require('node:path');

const FS = require('../system/shell/shell-fs.js');
const Commands = require('../system/shell/shell-commands.js');
const Copilot = require('../system/shell/shell-copilot.js');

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
    allowedProviders: ['github-copilot'],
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
    copilotPolicy: o.policy,
    copilotVirtualFiles: o.virtualFiles,
    copilotProvider: o.provider || {
      getSettings() { return { endpointMode: 'custom', customBaseUrl: 'https://example.test', apiVersion: '2026-03-10' }; },
      async *chatStream(params) {
        captured.push(params);
        yield { type: 'text', text: 'Mock Copilot reply' };
        yield { type: 'done', finishReason: 'stop' };
      }
    },
    copilotKeyVault: o.keyVault || { getKey(id) { return id === 'github-copilot' ? 'ghp_test_token' : ''; } }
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

test('copilot command is registered in shell-commands.js and listed in getCommandNames()', () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  assert.ok(h.runtime.getCommandNames().includes('copilot'));
});

test('copilot help topics and completion scripts work', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  const help = await h.exec('copilot help permissions');
  assert.equal(help.errorLevel, 0);
  assert.ok(help.out.some((l) => l.includes('IAM-enforced')));
  assert.ok(help.out.some((l) => l.includes('docs.github.com/en/copilot/how-tos/copilot-cli')));

  for (const sh of ['bash', 'zsh', 'fish']) {
    const comp = await h.exec('copilot completion ' + sh);
    assert.equal(comp.errorLevel, 0);
    assert.ok(comp.out.join('\n').includes('copilot'));
  }
});

test('checkFileAccess allows non-locked file in cwd when org policy and IAM allow', async () => {
  const res = await Copilot.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read',
    cwd: '/data/alice',
    allowedDirs: ['/data/alice'],
    policy: makePolicy(),
    virtualFiles: makeVirtualFiles()
  });
  assert.equal(res.allowed, true);
  assert.equal(res.storage, 'virtual');
});

test('checkFileAccess denies locked files, other users files, audit paths, traversal, and out-of-cwd', async () => {
  const policy = makePolicy();
  const vf = makeVirtualFiles({ user: 'alice' });

  const defLocked = await Copilot.checkFileAccess('/data/alice/locked-default.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(defLocked.allowed, false);
  assert.equal(defLocked.source, 'file-locked');

  const admLocked = await Copilot.checkFileAccess('/data/alice/locked-admin.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(admLocked.allowed, false);
  assert.equal(admLocked.source, 'file-locked');

  const otherUser = await Copilot.checkFileAccess('/data/bob/private.txt', {
    mode: 'read', cwd: '/data', allowedDirs: ['/data'], policy, virtualFiles: vf
  });
  assert.equal(otherUser.allowed, false);
  assert.equal(otherUser.source, 'iam-file-access');

  const audit = await Copilot.checkFileAccess('/data/system/ai-audit/org_1/log.json', {
    mode: 'read', cwd: '/data', allowedDirs: ['/data'], policy, virtualFiles: vf
  });
  assert.equal(audit.allowed, false);
  assert.equal(audit.source, 'audit-protected');

  const traversal = await Copilot.checkFileAccess('../bob/private.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(traversal.allowed, false);
  assert.equal(traversal.source, 'path-traversal');

  const outOfScope = await Copilot.checkFileAccess('/apps/demo/app.js', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(outOfScope.allowed, false);
  assert.equal(outOfScope.source, 'dir-scope');
});

test('checkFileAccess denies when session is guest/locked or org disallows file access', async () => {
  const vf = makeVirtualFiles();

  const guest = await Copilot.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'],
    policy: makePolicy({ isGuest: true }), virtualFiles: vf
  });
  assert.equal(guest.allowed, false);
  assert.equal(guest.source, 'session-locked');

  const noOrgTools = await Copilot.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'],
    policy: makePolicy({ allowedTools: ['hub.list_apps'] }), virtualFiles: vf
  });
  assert.equal(noOrgTools.allowed, false);

  const noProvider = await Copilot.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'],
    policy: makePolicy({ allowedProviders: ['gemini'] }), virtualFiles: vf
  });
  assert.equal(noProvider.allowed, false);
});

test('copilot -p attaches allowed @file in cwd and denies locked/out-of-cwd @file', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  await h.exec('cd /apps/demo');
  const res = await h.exec('copilot -p "Explain @app.js and @/README.md"');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.includes('Mock Copilot reply'));
  assert.ok(res.err.some((l) => l.includes('README.md') && l.includes('outside allowed directories')));
  assert.equal(h.captured.length, 1);
  const sent = h.captured[0].messages.map((m) => m.content).join('\n');
  assert.ok(sent.includes('console.log("demo");'));
  assert.ok(!sent.includes('# carn.si README'));
});

test('copilot interactive slash commands work and /exit terminates cleanly', async () => {
  const h = makeHarness({
    policy: makePolicy(),
    virtualFiles: makeVirtualFiles(),
    interactiveQueue: [
      '/model gpt-5',
      '/context',
      '/list-dirs',
      '/allow-all-tools',
      '/exit'
    ]
  });
  const res = await h.exec('copilot');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.some((l) => l.includes('Model set to: gpt-5')));
  assert.ok(res.out.some((l) => l.includes('Allowed directories:')));
  assert.ok(res.out.some((l) => l.includes('Auto-approve tools: ON')));
});

test('copilot init blocks writing to read-only repo files and allows unlocked overlay/data dir', async () => {
  const vf = makeVirtualFiles();
  const h = makeHarness({ policy: makePolicy(), virtualFiles: vf });
  h.runtime.state.cwd = '/data/alice';
  const ok = await h.exec('copilot init');
  assert.equal(ok.errorLevel, 0);
  assert.ok(ok.out.some((l) => l.includes('/data/alice/.github/copilot-instructions.md')));

  const deniedH = makeHarness({
    policy: makePolicy({ allowedTools: ['fs.virtual.read'] }),
    virtualFiles: vf
  });
  deniedH.runtime.state.cwd = '/data/alice';
  const denied = await deniedH.exec('copilot init');
  assert.equal(denied.errorLevel, 1);
});

test('shell-copilot.js contains no blocked legacy hosts', () => {
  const src = fsNode.readFileSync(pathNode.join(__dirname, '../system/shell/shell-copilot.js'), 'utf8');
  // Ignore comment lines that mention blocked host names explicitly
  const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!codeOnly.includes('models.github.ai'));
  assert.ok(!codeOnly.includes('api.githubcopilot.com'));
});
