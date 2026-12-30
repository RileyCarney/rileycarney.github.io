'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const FS = require('../system/shell/shell-fs.js');
const Commands = require('../system/shell/shell-commands.js');
const OpenRouter = require('../system/shell/shell-openrouter.js');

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
    allowedProviders: ['openrouter', 'gemini', 'github-copilot'],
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
    files,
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
    openrouterPolicy: o.policy,
    openrouterVirtualFiles: o.virtualFiles,
    openrouterProvider: o.provider || {
      getSettings() { return { sort: '', zdr: false, dataCollection: 'deny', allowFallbacks: true }; },
      async listModels() {
        return [
          { id: 'openai/gpt-4.1-mini', label: 'GPT-4.1 Mini' },
          { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' }
        ];
      },
      async *chatStream(params) {
        captured.push(params);
        yield { type: 'text', text: 'Mock OpenRouter reply' };
        yield { type: 'usage', inputTokens: 15, outputTokens: 8 };
        yield { type: 'done', finishReason: 'stop' };
      }
    },
    openrouterKeyVault: o.keyVault || { getKey(id) { return id === 'openrouter' ? 'sk-or-test-key' : ''; } }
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

test('openrouter, codex, agy, and copilot are all registered in shell-commands.js', () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  const names = h.runtime.getCommandNames();
  assert.ok(names.includes('openrouter'));
  assert.ok(names.includes('codex'));
  assert.ok(names.includes('agy'));
  assert.ok(names.includes('copilot'));
});

test('openrouter help, codex-config, usage, and completions work', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  const help = await h.exec('openrouter help permissions');
  assert.equal(help.errorLevel, 0);
  assert.ok(help.out.some((l) => l.includes('IAM-enforced')));
  assert.ok(help.out.some((l) => l.includes('openrouter.ai/docs/cookbook/coding-agents/codex-cli')));

  const cfg = await h.exec('codex codex-config');
  assert.equal(cfg.errorLevel, 0);
  const toml = cfg.out.join('\n');
  assert.ok(toml.includes('base_url = "https://openrouter.ai/api/v1"'));
  assert.ok(toml.includes('wire_api = "responses"'));
  assert.ok(!toml.includes('sk-or-test-key'));

  const usage = await h.exec('openrouter usage');
  assert.equal(usage.errorLevel, 0);
  assert.ok(usage.out.some((l) => l.includes('OpenRouter CLI usage:')));

  for (const sh of ['bash', 'zsh', 'fish']) {
    const comp = await h.exec('openrouter completion ' + sh);
    assert.equal(comp.errorLevel, 0);
    assert.ok(comp.out.join('\n').includes('openrouter'));
  }
});

test('openrouter parseFlags handles Codex/OpenRouter CLI flags', () => {
  const parsed = OpenRouter.parseFlags([
    '-m', 'anthropic/claude-sonnet-4',
    '--effort', 'medium',
    '-C', '/apps/demo',
    '--add-dir', '/data/alice',
    '--sort=latency',
    '--zdr',
    '--full-auto',
    '-p', 'refactor'
  ]);
  assert.equal(parsed.model, 'anthropic/claude-sonnet-4');
  assert.equal(parsed.effort, 'medium');
  assert.equal(parsed.cd, '/apps/demo');
  assert.deepEqual(parsed.addDirs, ['/data/alice']);
  assert.equal(parsed.sort, 'latency');
  assert.equal(parsed.zdr, true);
  assert.equal(parsed.fullAuto, true);
  assert.equal(parsed.prompt, 'refactor');
});

test('checkFileAccess enforces IAM, provider, directory scope, and locks', async () => {
  const policy = makePolicy();
  const vf = makeVirtualFiles({ user: 'alice' });

  const ok = await OpenRouter.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.storage, 'virtual');

  const defLocked = await OpenRouter.checkFileAccess('/data/alice/locked-default.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(defLocked.allowed, false);
  assert.equal(defLocked.source, 'file-locked');

  const audit = await OpenRouter.checkFileAccess('/data/system/ai-audit/org_1/log.json', {
    mode: 'read', cwd: '/data', allowedDirs: ['/data'], policy, virtualFiles: vf
  });
  assert.equal(audit.allowed, false);
  assert.equal(audit.source, 'audit-protected');

  const traversal = await OpenRouter.checkFileAccess('../bob/private.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'], policy, virtualFiles: vf
  });
  assert.equal(traversal.allowed, false);
  assert.equal(traversal.source, 'path-traversal');

  const noProvider = await OpenRouter.checkFileAccess('/data/alice/notes.txt', {
    mode: 'read', cwd: '/data/alice', allowedDirs: ['/data/alice'],
    policy: makePolicy({ allowedProviders: ['gemini'] }), virtualFiles: vf
  });
  assert.equal(noProvider.allowed, false);
});

test('openrouter exec attaches allowed @file in cwd, denies out-of-cwd, and passes routing prefs', async () => {
  const h = makeHarness({ policy: makePolicy(), virtualFiles: makeVirtualFiles() });
  await h.exec('cd /apps/demo');
  const res = await h.exec('openrouter --sort price --zdr exec "Explain @app.js and @/README.md"');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.includes('Mock OpenRouter reply'));
  assert.ok(res.err.some((l) => l.includes('README.md') && l.includes('outside allowed directories')));
  assert.equal(h.captured.length, 1);
  assert.equal(h.captured[0].model, OpenRouter.DEFAULT_MODEL);
  assert.equal(h.captured[0].openrouterSettings.sort, 'price');
  assert.equal(h.captured[0].openrouterSettings.zdr, true);
  const sent = h.captured[0].messages.map((m) => m.content).join('\n');
  assert.ok(sent.includes('console.log("demo");'));
  assert.ok(!sent.includes('# carn.si README'));
});

test('openrouter interactive slash commands work and /exit terminates cleanly', async () => {
  const h = makeHarness({
    policy: makePolicy(),
    virtualFiles: makeVirtualFiles(),
    interactiveQueue: [
      '/model anthropic/claude-sonnet-4',
      '/models',
      '/effort low',
      '/sort throughput',
      '/zdr',
      '/codex-config',
      '/config',
      '/usage',
      '/exit'
    ]
  });
  const res = await h.exec('openrouter');
  assert.equal(res.errorLevel, 0);
  assert.ok(res.out.some((l) => l.includes('Model set to: anthropic/claude-sonnet-4')));
  assert.ok(res.out.some((l) => l.includes('anthropic/claude-sonnet-4 — Claude Sonnet 4')));
  assert.ok(res.out.some((l) => l.includes('Effort set to: low')));
  assert.ok(res.out.some((l) => l.includes('Routing sort set to: throughput')));
  assert.ok(res.out.some((l) => l.includes('Zero Data Retention (ZDR): ON')));
  assert.ok(res.out.some((l) => l.includes('wire_api = "responses"')));
});

test('openrouter init writes .codex/config.toml without plaintext key and respects IAM denials', async () => {
  const vf = makeVirtualFiles();
  const h = makeHarness({ policy: makePolicy(), virtualFiles: vf });
  h.runtime.state.cwd = '/data/alice';
  const ok = await h.exec('openrouter init');
  assert.equal(ok.errorLevel, 0);
  assert.ok(ok.out.some((l) => l.includes('/data/alice/.codex/config.toml')));
  assert.ok(vf.files['/data/alice/.codex/config.toml'].text.includes('https://openrouter.ai/api/v1'));
  assert.ok(!vf.files['/data/alice/.codex/config.toml'].text.includes('sk-or-test-key'));

  const deniedH = makeHarness({
    policy: makePolicy({ allowedTools: ['fs.virtual.read'] }),
    virtualFiles: vf
  });
  deniedH.runtime.state.cwd = '/data/alice';
  const denied = await deniedH.exec('openrouter init');
  assert.equal(denied.errorLevel, 1);
});
