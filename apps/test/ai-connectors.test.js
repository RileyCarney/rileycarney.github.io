'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const RCCrypto = require('../system/crypto/rccrypto.js');
const RCIAM = require('../system/auth/iam.js');
const Base = require('../system/ai/connectors/provider-base.js');
const Gemini = require('../system/ai/connectors/providers/gemini.js');
const Anthropic = require('../system/ai/connectors/providers/anthropic.js');
const OpenAI = require('../system/ai/connectors/providers/openai.js');
const OpenRouter = require('../system/ai/connectors/providers/openrouter.js');
const GitHubCopilot = require('../system/ai/connectors/providers/github-copilot.js');
const Registry = require('../system/ai/connectors/connector-registry.js');
const Policy = require('../system/ai/connectors/policy.js');
const KeyVault = require('../system/ai/connectors/key-vault.js');
const ToolHost = require('../system/ai/connectors/tool-host.js');
const ConvLog = require('../system/ai/connectors/conversation-log.js');
const ChatSession = require('../system/ai/connectors/chat-session.js');

function makeSseResponse(chunks, status = 200, headers = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    }
  });
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => headers[String(k).toLowerCase()] || null },
    body,
    text: async () => chunks.join(''),
    json: async () => JSON.parse(chunks.join(''))
  };
}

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

function makeMockVF() {
  const files = new Map();
  return {
    files,
    getUserLogsRoot: () => '/data/alice/logs',
    listDirectory: async (dir) => {
      const prefix = dir.endsWith('/') ? dir : dir + '/';
      const out = [];
      for (const [p, rec] of files.entries()) {
        if (!p.startsWith(prefix)) continue;
        const rest = p.slice(prefix.length);
        if (!rest.includes('/')) {
          out.push({ path: p, name: rest, type: 'file', size: rec.size, updatedAt: rec.updatedAt });
        }
      }
      return out;
    },
    readFile: async (p) => {
      const rec = files.get(p);
      if (!rec) {
        const err = new Error('Not found: ' + p);
        err.code = 'NOT_FOUND';
        throw err;
      }
      return { path: p, text: rec.text, bytes: rec.bytes, size: rec.size };
    },
    putFile: async (p, data) => {
      const bytes = data instanceof Uint8Array ? data.slice() : new TextEncoder().encode(String(data));
      const text = typeof data === 'string' ? data : null;
      const rec = { path: p, bytes, text, size: bytes.byteLength, updatedAt: Date.now() };
      files.set(p, rec);
      return rec;
    },
    deleteEntry: async (p) => {
      if (!files.delete(p)) {
        const err = new Error('Not found');
        err.code = 'NOT_FOUND';
        throw err;
      }
      return { deleted: true };
    }
  };
}

test('connector registry auto-registers gemini, anthropic, openai, openrouter, and github-copilot', () => {
  assert.equal(Registry.has('gemini'), true);
  assert.equal(Registry.has('anthropic'), true);
  assert.equal(Registry.has('openai'), true);
  assert.equal(Registry.has('openrouter'), true);
  assert.equal(Registry.has('github-copilot'), true);
  assert.equal(Registry.get('gemini').label, 'Antigravity (Gemini)');
  assert.equal(Registry.get('anthropic').label, 'Claude Code (Anthropic)');
  assert.equal(Registry.get('openai').label, 'Codex (OpenAI)');
  assert.equal(Registry.get('openrouter').label, 'OpenRouter');
  assert.equal(Registry.get('github-copilot').label, 'GitHub Copilot');
});

test('gemini adapter streams text, tool_call, usage, and handles listModels/validateKey', async () => {
  const sseChunks = [
    'data: {"candidates":[{"content":{"parts":[{"text":"Hel"}]}}]}\n\n',
    'data: {"candidates":[{"content":{"parts":[{"text":"lo!"}]}}]}\n\n',
    'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"fs_virtual_list","args":{"path":"/data"}}}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15}}\n\n'
  ];
  let seenHeaders = null;
  const mockFetch = async (url, init) => {
    seenHeaders = init.headers;
    if (url.includes('streamGenerateContent')) return makeSseResponse(sseChunks);
    if (url.includes('/models?pageSize=1')) return makeSseResponse(['{"models":[]}']);
    return makeSseResponse([JSON.stringify({
      models: [
        { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }
      ]
    })]);
  };

  const valid = await Gemini.validateKey('test-key', { fetchFn: mockFetch });
  assert.equal(valid.ok, true);
  assert.equal(seenHeaders['x-goog-api-key'], 'test-key');

  const models = await Gemini.listModels('test-key', { fetchFn: mockFetch });
  assert.equal(models.length, 1);
  assert.equal(models[0].id, 'gemini-2.5-flash');

  const events = [];
  for await (const ev of Gemini.chatStream({
    key: 'test-key',
    model: 'gemini-2.5-flash',
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: mockFetch
  })) {
    events.push(ev);
  }
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'Hello!');
  const tc = events.find((e) => e.type === 'tool_call');
  assert.equal(tc.name, 'fs_virtual_list');
  assert.deepEqual(tc.arguments, { path: '/data' });
  const usage = events.find((e) => e.type === 'usage');
  assert.equal(usage.totalTokens, 15);
  assert.equal(events[events.length - 1].type, 'done');
});

test('anthropic adapter streams text, fragmented tool_use JSON, usage, and sends browser header', async () => {
  const sseChunks = [
    'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":12,"output_tokens":0}}}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi there"}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
    'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"tu_1","name":"hub_list_apps","input":{}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"x\\":"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"1}"}}\n\n',
    'event: content_block_stop\ndata: {"type":"content_block_stop","index":1}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":8}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n'
  ];
  let capturedHeaders = null;
  const mockFetch = async (_url, init) => {
    capturedHeaders = init.headers;
    return makeSseResponse(sseChunks);
  };

  const events = [];
  for await (const ev of Anthropic.chatStream({
    key: 'anth-test-key',
    model: 'claude-sonnet-4-20250514',
    messages: [{ role: 'user', content: 'list apps' }],
    fetchFn: mockFetch
  })) {
    events.push(ev);
  }
  assert.equal(capturedHeaders['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(capturedHeaders['x-api-key'], 'anth-test-key');
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'Hi there');
  const tc = events.find((e) => e.type === 'tool_call');
  assert.equal(tc.id, 'tu_1');
  assert.deepEqual(tc.arguments, { x: 1 });
  assert.equal(events[events.length - 1].type, 'done');
});

test('openai responses adapter streams text deltas, function calls, and usage', async () => {
  const sseChunks = [
    'data: {"type":"response.output_text.delta","delta":"Codex "}\n\n',
    'data: {"type":"response.output_text.delta","delta":"ok"}\n\n',
    'data: {"type":"response.output_item.added","item":{"id":"item_1","call_id":"call_1","type":"function_call","name":"fs_virtual_read","arguments":""}}\n\n',
    'data: {"type":"response.function_call_arguments.delta","item_id":"item_1","delta":"{\\"path\\":\\"/data/a.txt\\"}"}\n\n',
    'data: {"type":"response.function_call_arguments.done","item_id":"item_1","arguments":"{\\"path\\":\\"/data/a.txt\\"}"}\n\n',
    'data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":7,"output_tokens":9,"total_tokens":16}}}\n\n',
    'data: [DONE]\n\n'
  ];
  let capturedHeaders = null;
  const mockFetch = async (_url, init) => {
    capturedHeaders = init.headers;
    return makeSseResponse(sseChunks);
  };

  const events = [];
  for await (const ev of OpenAI.chatStream({
    key: 'oai-key',
    model: 'gpt-4.1',
    messages: [{ role: 'user', content: 'read' }],
    fetchFn: mockFetch
  })) {
    events.push(ev);
  }
  assert.equal(capturedHeaders.Authorization, 'Bearer oai-key');
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'Codex ok');
  const tc = events.find((e) => e.type === 'tool_call');
  assert.equal(tc.id, 'call_1');
  assert.equal(tc.name, 'fs_virtual_read');
  assert.deepEqual(tc.arguments, { path: '/data/a.txt' });
  const usage = events.find((e) => e.type === 'usage');
  assert.equal(usage.totalTokens, 16);
});

test('fetchWithBackoff retries 429 and returns success', async () => {
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    if (calls === 1) return makeSseResponse(['rate limited'], 429, { 'retry-after': '0' });
    return makeSseResponse(['ok'], 200);
  };
  const res = await Base.fetchWithBackoff(mockFetch, 'https://example.com', {}, { maxRetries: 2, baseDelayMs: 1 });
  assert.equal(res.status, 200);
  assert.equal(calls, 2);
});

test('conversation-log dual writes, verifies hash chain, enforces admin-only central read, batches deletion alerts, and creates encrypted monthly archives', async () => {
  const rawStorage = makeMemoryStorage();
  const vf = makeMockVF();
  const hubLines = [];
  const storeMem = makeMemoryStorage();
  const secureStore = {
    isUnlocked: () => true,
    getItem: (k) => storeMem.getItem(k),
    setItem: (k, v) => storeMem.setItem(k, v)
  };
  const org = RCIAM.createOrg('Audit Corp', 'alice', { rawStorage });
  RCIAM.addMember(org.id, 'alice', 'bob', 'member', { rawStorage });

  ConvLog.configure({
    virtualFiles: vf,
    crypto: RCCrypto,
    iam: RCIAM,
    rawStorage,
    secureStore,
    hubLog: { append: (l) => hubLines.push(l) }
  });

  // Record a turn in a past month (2025-11) with a secret-like string to verify redaction
  const conv = {
    id: 'conv_1',
    title: 'Test',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    messages: [{ role: 'user', content: 'hi' }]
  };
  await ConvLog.recordTurn({
    ts: '2025-11-15T10:00:00.000Z',
    conversation: conv,
    orgId: org.id,
    user: 'alice',
    groups: [],
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    eventType: 'message',
    role: 'user',
    content: 'hello sk-ant-api03-SECRETSECRETSECRET123456'
  });

  // Non-admin cannot read central log
  await assert.rejects(() => ConvLog.readCentralLog(org.id, '2025-11', 'bob'), /administrators/);

  // Admin can read central log; secret redacted; chain valid
  const read = await ConvLog.readCentralLog(org.id, '2025-11', 'alice');
  assert.equal(read.entries.length, 1);
  assert.equal(read.chain.valid, true);
  assert.equal(read.entries[0].content.includes('SECRETSECRETSECRET'), false);

  // Tampering breaks hash chain verification
  const tampered = [Object.assign({}, read.entries[0], { content: 'tampered' })];
  assert.equal(ConvLog.verifyChain(tampered).valid, false);

  // Deletion alert is deduped/batched per user per hour
  await ConvLog.deleteProfileTranscript('conv_1', { orgId: org.id, user: 'bob', provider: 'gemini' });
  await ConvLog.deleteProfileTranscript('conv_2', { orgId: org.id, user: 'bob', provider: 'gemini' });
  const notices = await ConvLog.listAdminNotifications(org.id, 'alice');
  const delNotices = notices.filter((n) => n.type === 'transcript_deleted');
  assert.equal(delNotices.length, 1);
  assert.equal(delNotices[0].count, 2);

  // Monthly archive defers when passphrase unset & plain opt-out is false
  const defRes = await ConvLog.checkAndRunMonthlyArchive(org.id, { currentMonth: '2026-01' });
  assert.deepEqual(defRes.deferred, ['2025-11']);

  // Set passphrase and run archive catch-up
  await ConvLog.setArchivePassphrase(org.id, 'alice', 'super-secret-pass-123');
  const archRes = await ConvLog.checkAndRunMonthlyArchive(org.id, { currentMonth: '2026-01' });
  assert.equal(archRes.archived.length, 1);
  assert.equal(archRes.archived[0].encrypted, true);
  assert.equal(archRes.archived[0].pendingExport, true);

  // Decrypt archive and verify zip magic (PK\x03\x04)
  const storedArch = await ConvLog.readArchive(org.id, '2025-11', 'alice');
  const zipBytes = await ConvLog.decryptArchiveBytes(storedArch.bytes, 'super-secret-pass-123');
  assert.equal(zipBytes[0], 0x50); // P
  assert.equal(zipBytes[1], 0x4b); // K

  // Hub event lines contain no message content
  assert.ok(hubLines.length >= 2);
  assert.equal(hubLines.some((l) => l.includes('SECRETSECRETSECRET')), false);

  ConvLog.resetConfig();
});

test('chat-session loops through tool call and returns final assistant response', async () => {
  const rawStorage = makeMemoryStorage();
  const org = RCIAM.createOrg('Loop Org', 'alice', { rawStorage });
  const storeMem = makeMemoryStorage();
  const secureStore = {
    isUnlocked: () => true,
    getItem: (k) => storeMem.getItem(k),
    setItem: (k, v) => storeMem.setItem(k, v)
  };
  const session = {
    isAuthenticated: () => true,
    getCurrentUser: () => ({ username: 'alice' })
  };
  Policy.configure({ iam: RCIAM, session, secureStore, rawStorage });
  KeyVault.configure({ secureStore, policy: Policy, registry: Registry });
  KeyVault.setKey('gemini', 'mock-key-123');

  const vf = makeMockVF();
  await vf.putFile('/data/note.txt', 'hello world');
  ToolHost.configure({ policy: Policy, providerBase: Base, crypto: RCCrypto, conversationLog: null });
  ToolHost.clearTools();
  ToolHost.registerBuiltInTools({ virtualFiles: vf });

  let turn = 0;
  const mockFetch = async () => {
    turn++;
    if (turn === 1) {
      return makeSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"fs_virtual_read","args":{"path":"/data/note.txt"}}}]},"finishReason":"STOP"}]}\n\n'
      ]);
    }
    return makeSseResponse([
      'data: {"candidates":[{"content":{"parts":[{"text":"File says hello world"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":4,"totalTokenCount":9}}\n\n'
    ]);
  };

  ChatSession.configure({ secureStore, registry: Registry, keyVault: KeyVault, policy: Policy, toolHost: ToolHost, conversationLog: null });
  const conv = ChatSession.createConversation({ provider: 'gemini', model: 'gemini-2.5-flash' });
  const res = await ChatSession.sendMessage(conv.id, 'Read note.txt', { fetchFn: mockFetch });
  assert.equal(res.text, 'File says hello world');
  assert.equal(res.toolDepth, 1);
  assert.equal(res.usage.totalTokens, 9);

  ChatSession.resetConfig();
  ToolHost.resetConfig();
  KeyVault.resetConfig();
  Policy.resetConfig();
});

test('openrouter adapter supports settings persistence, attribution headers, routing, streaming, tool_calls, usage, and key redaction', async () => {
  const backing = makeMemoryStorage();
  const realShapedStore = {
    isUnlocked: () => true,
    localStorage: {
      getItem: (k) => backing.getItem(k),
      setItem: (k, v) => backing.setItem(k, v)
    }
  };
  OpenRouter.configure({ secureStore: realShapedStore });

  // Defaults + setSettings + resetSettings
  const defs = OpenRouter.getSettings();
  assert.equal(defs.dataCollection, 'deny');
  assert.equal(defs.allowFallbacks, true);

  const saved = OpenRouter.setSettings({
    siteUrl: 'https://example.carn.si',
    appTitle: 'Test App',
    sort: 'latency',
    dataCollection: 'deny',
    zdr: true,
    allowFallbacks: false,
    providerOrder: 'Anthropic, DeepInfra',
    onlyProviders: ['Anthropic'],
    ignoreProviders: ['SlowHost'],
    fallbackModels: ['openai/gpt-4.1']
  });
  assert.equal(saved.zdr, true);
  assert.deepEqual(saved.providerOrder, ['Anthropic', 'DeepInfra']);
  assert.deepEqual(OpenRouter.getSettings().fallbackModels, ['openai/gpt-4.1']);

  const sseChunks = [
    'data: {"choices":[{"delta":{"content":"Open"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"Router"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"or_call_1","function":{"name":"fs_virtual_","arguments":"{\\"path\\":"}}]}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"read","arguments":"\\"/data/a.txt\\"}"}}]},"finish_reason":"tool_calls"}]}\n\n',
    'data: {"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18}}\n\n',
    'data: [DONE]\n\n'
  ];

  let lastHeaders = null;
  let lastBody = null;
  const mockFetch = async (url, init) => {
    lastHeaders = init.headers;
    if (init.body) lastBody = JSON.parse(init.body);
    if (url.endsWith('/auth/key')) return makeSseResponse(['{"data":{}}']);
    if (url.endsWith('/models')) {
      return makeSseResponse([JSON.stringify({ data: [{ id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4' }] })]);
    }
    return makeSseResponse(sseChunks);
  };

  const v = await OpenRouter.validateKey('sk-or-v1-TESTSECRETKEY1234567890', { fetchFn: mockFetch });
  assert.equal(v.ok, true);
  assert.equal(lastHeaders.Authorization, 'Bearer sk-or-v1-TESTSECRETKEY1234567890');
  assert.equal(lastHeaders['HTTP-Referer'], 'https://example.carn.si');
  assert.equal(lastHeaders['X-Title'], 'Test App');

  const models = await OpenRouter.listModels('sk-or-v1-TESTSECRETKEY1234567890', { fetchFn: mockFetch });
  assert.equal(models.length, 1);
  assert.equal(models[0].id, 'anthropic/claude-sonnet-4');

  const events = [];
  for await (const ev of OpenRouter.chatStream({
    key: 'sk-or-v1-TESTSECRETKEY1234567890',
    model: 'anthropic/claude-sonnet-4',
    messages: [{ role: 'user', content: 'hi' }],
    tools: [{ id: 'fs.virtual.read', name: 'fs_virtual_read', description: 'Read file', parameters: { type: 'object', properties: {} } }],
    fetchFn: mockFetch
  })) {
    events.push(ev);
  }
  assert.deepEqual(lastBody.models, ['anthropic/claude-sonnet-4', 'openai/gpt-4.1']);
  assert.deepEqual(lastBody.provider, {
    order: ['Anthropic', 'DeepInfra'],
    only: ['Anthropic'],
    ignore: ['SlowHost'],
    sort: 'latency',
    data_collection: 'deny',
    zdr: true,
    allow_fallbacks: false
  });
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'OpenRouter');
  const tc = events.find((e) => e.type === 'tool_call');
  assert.equal(tc.id, 'or_call_1');
  assert.equal(tc.name, 'fs_virtual_read');
  assert.deepEqual(tc.arguments, { path: '/data/a.txt' });
  assert.equal(events.find((e) => e.type === 'usage').totalTokens, 18);
  assert.equal(events[events.length - 1].type, 'done');

  // Redaction catches sk-or-v1-* keys before generic sk-*
  assert.equal(Base.redactSecrets('bad key sk-or-v1-ABCDEF1234567890abcdef'), 'bad key [REDACTED_OPENROUTER_KEY]');
  assert.equal(ConvLog.sanitizeKeySecrets('bad key sk-or-v1-ABCDEF1234567890abcdef'), 'bad key [REDACTED_OPENROUTER_KEY]');

  const reset = OpenRouter.resetSettings();
  assert.equal(reset.zdr, false);
  assert.deepEqual(reset.fallbackModels, []);
  OpenRouter.resetConfig();
});

test('github-copilot adapter supports settings persistence, org routing, catalog & openai listModels, streaming, tool_calls, usage, custom endpoint validation, and token redaction', async () => {
  const backing = makeMemoryStorage();
  const realShapedStore = {
    isUnlocked: () => true,
    localStorage: {
      getItem: (k) => backing.getItem(k),
      setItem: (k, v) => backing.setItem(k, v)
    }
  };
  GitHubCopilot.configure({ secureStore: realShapedStore });

  const defs = GitHubCopilot.getSettings();
  assert.equal(defs.endpointMode, 'agent-tasks');
  assert.equal(defs.apiVersion, '2026-03-10');
  assert.equal(GitHubCopilot.docsUrl, 'https://docs.github.com/en/rest/copilot?apiVersion=2026-03-10');
  assert.equal(GitHubCopilot.agentTasksDocsUrl, 'https://docs.github.com/en/rest/agent-tasks/agent-tasks?apiVersion=2026-03-10');
  assert.equal(GitHubCopilot.origin, 'https://api.github.com');

  assert.throws(() => GitHubCopilot.setSettings({ endpointMode: 'custom', customBaseUrl: 'http://evil.example.com' }), /https:\/\//);
  assert.throws(() => GitHubCopilot.setSettings({ endpointMode: 'custom', customBaseUrl: 'https://models.github.ai/v1' }), /blocked/);
  assert.throws(() => GitHubCopilot.setSettings({ endpointMode: 'custom', customBaseUrl: 'https://api.githubcopilot.com' }), /blocked/);
  assert.throws(() => GitHubCopilot.setSettings({ repository: 'bad-repo-format' }), /owner\/repo/);

  // Test agent-tasks mode (default)
  const ghToken = 'ghp_TESTSECRETGITHUBTOKEN1234567890';
  GitHubCopilot.setSettings({
    endpointMode: 'agent-tasks',
    repository: 'octocat/hello-world',
    customAgent: 'fix-agent',
    baseRef: 'main',
    createPullRequest: true,
    pollIntervalMs: 0,
    maxPollAttempts: 3,
    apiVersion: '2026-03-10'
  });
  const atEp = GitHubCopilot.resolveEndpoints();
  assert.equal(atEp.tasksUrl, 'https://api.github.com/agents/repos/octocat/hello-world/tasks');

  let lastUrl = '';
  let lastHeaders = null;
  let lastBody = null;
  let pollCount = 0;
  const agentMockFetch = async (url, init) => {
    lastUrl = url;
    lastHeaders = init.headers;
    lastBody = init.body ? JSON.parse(init.body) : null;
    if (init.method === 'POST' && url.endsWith('/tasks')) {
      return makeSseResponse([JSON.stringify({ id: 'task-123', state: 'queued', html_url: 'https://github.com/octocat/hello-world/tasks/123' })]);
    }
    if (init.method === 'GET' && url.includes('/tasks/task-123')) {
      pollCount++;
      const state = pollCount >= 2 ? 'completed' : 'in_progress';
      return makeSseResponse([JSON.stringify({ id: 'task-123', state, summary: 'Opened fix PR.', pull_request: { html_url: 'https://github.com/octocat/hello-world/pull/42' } })]);
    }
    return makeSseResponse([JSON.stringify([{ id: 'task-123', state: 'completed' }])]);
  };

  const atValid = await GitHubCopilot.validateKey(ghToken, { fetchFn: agentMockFetch });
  assert.equal(atValid.ok, true);
  assert.equal(lastUrl, 'https://api.github.com/agents/repos/octocat/hello-world/tasks?per_page=1');
  assert.equal(lastHeaders.Authorization, 'Bearer ' + ghToken);
  assert.equal(lastHeaders['X-GitHub-Api-Version'], '2026-03-10');
  assert.equal(lastHeaders.Accept, 'application/vnd.github+json');

  const atModels = await GitHubCopilot.listModels(ghToken, { fetchFn: agentMockFetch });
  assert.equal(atModels[0].id, 'copilot-cloud-agent');

  const listed = await GitHubCopilot.listTasks(ghToken, { state: 'completed', fetchFn: agentMockFetch });
  assert.equal(listed.length, 1);
  assert.ok(lastUrl.includes('state=completed'));

  const atEvents = [];
  for await (const ev of GitHubCopilot.chatStream({
    key: ghToken,
    model: 'copilot-cloud-agent',
    messages: [{ role: 'user', content: 'Fix failing test' }],
    fetchFn: agentMockFetch
  })) {
    atEvents.push(ev);
  }
  assert.equal(atEvents[atEvents.length - 1].type, 'done');
  const atText = atEvents.filter((e) => e.type === 'text').map((e) => e.text).join('');
  assert.ok(atText.includes('task-123'));
  assert.ok(atText.includes('completed'));
  assert.ok(atText.includes('pull/42'));

  // Test custom HTTPS OpenAI-compatible proxy mode
  const saved = GitHubCopilot.setSettings({
    endpointMode: 'custom',
    customBaseUrl: 'https://copilot-proxy.example.com/v1',
    organization: 'my-org',
    apiVersion: '2026-03-10'
  });
  assert.equal(saved.organization, 'my-org');
  assert.equal(GitHubCopilot.resolveEndpoints().chatUrl, 'https://copilot-proxy.example.com/v1/chat/completions');

  const sseChunks = [
    'data: {"choices":[{"delta":{"content":"Copilot "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"ready"}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"gh_call_1","function":{"name":"fs_virtual_","arguments":"{\\"path\\":"}}]}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"read","arguments":"\\"/data/b.txt\\"}"}}]},"finish_reason":"tool_calls"}]}\n\n',
    'data: {"usage":{"prompt_tokens":9,"completion_tokens":6,"total_tokens":15}}\n\n',
    'data: [DONE]\n\n'
  ];

  const mockFetch = async (url, init) => {
    lastUrl = url;
    lastHeaders = init.headers;
    if (url.endsWith('/models')) {
      return makeSseResponse([JSON.stringify({ data: [{ id: 'gpt-4o', name: 'GPT-4o' }] })]);
    }
    return makeSseResponse(sseChunks);
  };

  const valid = await GitHubCopilot.validateKey(ghToken, { fetchFn: mockFetch });
  assert.equal(valid.ok, true);
  assert.equal(lastUrl, 'https://copilot-proxy.example.com/v1/models');
  assert.equal(lastHeaders.Authorization, 'Bearer ' + ghToken);
  assert.equal(lastHeaders['X-GitHub-Api-Version'], '2026-03-10');

  const models = await GitHubCopilot.listModels(ghToken, { fetchFn: mockFetch });
  assert.equal(models.length, 1);
  assert.equal(models[0].id, 'gpt-4o');

  const events = [];
  for await (const ev of GitHubCopilot.chatStream({
    key: ghToken,
    model: 'gpt-4o',
    messages: [{ role: 'user', content: 'hi' }],
    fetchFn: mockFetch
  })) {
    events.push(ev);
  }
  assert.equal(lastUrl, 'https://copilot-proxy.example.com/v1/chat/completions');
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.text).join(''), 'Copilot ready');
  const tc = events.find((e) => e.type === 'tool_call');
  assert.equal(tc.id, 'gh_call_1');
  assert.equal(tc.name, 'fs_virtual_read');
  assert.deepEqual(tc.arguments, { path: '/data/b.txt' });
  assert.equal(events.find((e) => e.type === 'usage').totalTokens, 15);
  assert.equal(events[events.length - 1].type, 'done');

  // Token redaction catches both ghp_* and github_pat_*
  assert.equal(Base.redactSecrets('tok ' + ghToken), 'tok [REDACTED_GITHUB_TOKEN]');
  assert.equal(Base.redactSecrets('tok github_pat_11ABCDEFG_1234567890abcdef'), 'tok [REDACTED_GITHUB_TOKEN]');
  assert.equal(ConvLog.sanitizeKeySecrets('tok ' + ghToken), 'tok [REDACTED_GITHUB_TOKEN]');

  const reset = GitHubCopilot.resetSettings();
  assert.equal(reset.endpointMode, 'agent-tasks');
  assert.equal(reset.apiVersion, '2026-03-10');
  assert.equal(reset.repository, '');
  assert.equal(reset.organization, '');
  GitHubCopilot.resetConfig();
});

test('central logs strip PII and identifiers while personal profile logs preserve them', async () => {
  const rawStorage = makeMemoryStorage();
  const vf = makeMockVF();
  const org = RCIAM.createOrg('Privacy Corp', 'alice', { rawStorage });

  ConvLog.configure({
    virtualFiles: vf,
    crypto: RCCrypto,
    iam: RCIAM,
    rawStorage
  });

  const sampleText = [
    'Contact alice@example.com or (555) 123-4567.',
    'SSN 123-45-6789, card 4111-1111-1111-1111.',
    'IP 192.168.1.42 and 2001:db8::1, UUID 550e8400-e29b-41d4-a716-446655440000.',
    'Link https://example.com/cb?email=bob@example.com&token=secretval&user_id=u99',
    'Home C:\\Users\\alice\\doc.txt and /home/alice/notes.md',
    'Key sk-ant-api03-SECRETSECRETSECRET123456',
    'Auth Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'
  ].join(' ');

  const conv = {
    id: 'conv_pii_42',
    title: 'PII Test',
    provider: 'openai',
    model: 'gpt-4.1',
    messages: [{ role: 'user', content: sampleText }]
  };

  await ConvLog.recordTurn({
    ts: '2026-12-01T12:00:00.000Z',
    conversation: conv,
    orgId: org.id,
    user: 'alice',
    groups: ['grp_engineering'],
    provider: 'openai',
    model: 'gpt-4.1',
    eventType: 'message',
    role: 'user',
    content: sampleText,
    toolCall: {
      toolId: 'fs_virtual_read',
      email: 'alice@example.com',
      userId: 'u-123',
      ipAddress: '10.0.0.5',
      note: 'called by bob@example.com'
    },
    policySource: {
      orgId: org.id,
      username: 'alice',
      sessionId: 'sess_999'
    }
  });

  // Personal profile log preserves PII and identifiers (still redacts API keys)
  const personal = await ConvLog.readProfileTranscript('conv_pii_42');
  assert.equal(personal.id, 'conv_pii_42');
  assert.equal(personal.messages[0].content.includes('alice@example.com'), true);
  assert.equal(personal.messages[0].content.includes('(555) 123-4567'), true);
  assert.equal(personal.messages[0].content.includes('123-45-6789'), true);
  assert.equal(personal.messages[0].content.includes('4111-1111-1111-1111'), true);
  assert.equal(personal.messages[0].content.includes('192.168.1.42'), true);
  assert.equal(personal.messages[0].content.includes('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(personal.messages[0].content.includes('C:\\Users\\alice\\doc.txt'), true);
  assert.equal(personal.messages[0].content.includes('SECRETSECRETSECRET'), false);

  // Central log strips PII and identifiers everywhere, while keeping valid hash chain
  const central = await ConvLog.readCentralLog(org.id, '2026-12', 'alice');
  assert.equal(central.chain.valid, true);
  assert.equal(central.entries.length, 1);
  const entry = central.entries[0];

  assert.equal(entry.user, '[REDACTED]');
  assert.equal(entry.conversationId, '[REDACTED]');
  assert.deepEqual(entry.groups, ['[REDACTED]']);

  assert.equal(entry.content.includes('alice@example.com'), false);
  assert.equal(entry.content.includes('(555) 123-4567'), false);
  assert.equal(entry.content.includes('123-45-6789'), false);
  assert.equal(entry.content.includes('4111-1111-1111-1111'), false);
  assert.equal(entry.content.includes('192.168.1.42'), false);
  assert.equal(entry.content.includes('2001:db8::1'), false);
  assert.equal(entry.content.includes('550e8400-e29b-41d4-a716-446655440000'), false);
  assert.equal(entry.content.includes('bob@example.com'), false);
  assert.equal(entry.content.includes('secretval'), false);
  assert.equal(entry.content.includes('u99'), false);
  assert.equal(entry.content.includes('C:\\Users\\alice'), false);
  assert.equal(entry.content.includes('/home/alice'), false);
  assert.equal(entry.content.includes('SECRETSECRETSECRET'), false);
  assert.equal(entry.content.includes('eyJhbGciOiJIUzI1NiJ9'), false);

  assert.equal(entry.content.includes('[REDACTED_EMAIL]'), true);
  assert.equal(entry.content.includes('[REDACTED_PHONE]'), true);
  assert.equal(entry.content.includes('[REDACTED_SSN]'), true);
  assert.equal(entry.content.includes('[REDACTED_CARD]'), true);
  assert.equal(entry.content.includes('[REDACTED_IP]'), true);
  assert.equal(entry.content.includes('[REDACTED_UUID]'), true);
  assert.equal(entry.content.includes('[REDACTED_USER]'), true);

  assert.equal(entry.toolCall.toolId, 'fs_virtual_read');
  assert.equal(entry.toolCall.email, '[REDACTED]');
  assert.equal(entry.toolCall.userId, '[REDACTED]');
  assert.equal(entry.toolCall.ipAddress, '[REDACTED]');
  assert.equal(entry.toolCall.note, 'called by [REDACTED_EMAIL]');

  assert.equal(entry.policySource.username, '[REDACTED]');
  assert.equal(entry.policySource.sessionId, '[REDACTED]');

  ConvLog.resetConfig();
});

test('chat-session tracks per-model usage across provider switches and openrouter normalizes pricing', async () => {
  const rawStorage = makeMemoryStorage();
  RCIAM.createOrg('Usage Org', 'alice', { rawStorage });
  const storeMem = makeMemoryStorage();
  const secureStore = {
    isUnlocked: () => true,
    getItem: (k) => storeMem.getItem(k),
    setItem: (k, v) => storeMem.setItem(k, v)
  };
  const session = {
    isAuthenticated: () => true,
    getCurrentUser: () => ({ username: 'alice' })
  };
  Policy.configure({ iam: RCIAM, session, secureStore, rawStorage });
  KeyVault.configure({ secureStore, policy: Policy, registry: Registry });
  KeyVault.setKey('gemini', 'mock-gem-key');
  KeyVault.setKey('anthropic', 'mock-ant-key');

  const gemFetch = async () => makeSseResponse([
    'data: {"candidates":[{"content":{"parts":[{"text":"Hi from Gemini"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":100,"candidatesTokenCount":50,"totalTokenCount":150}}\n\n'
  ]);
  const antFetch = async () => makeSseResponse([
    'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":40,"output_tokens":0}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi from Claude"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":60}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n'
  ]);

  ChatSession.configure({ secureStore, registry: Registry, keyVault: KeyVault, policy: Policy, toolHost: null, conversationLog: null });
  const conv = ChatSession.createConversation({ provider: 'gemini', model: 'gemini-2.5-flash' });

  const r1 = await ChatSession.sendMessage(conv.id, 'First turn', { provider: 'gemini', model: 'gemini-2.5-flash', fetchFn: gemFetch });
  const r2 = await ChatSession.sendMessage(conv.id, 'Second turn', { provider: 'anthropic', model: 'claude-sonnet-4', fetchFn: antFetch });

  assert.equal(r1.usage.totalTokens, 150);
  assert.equal(r2.usage.inputTokens, 140);
  assert.equal(r2.usage.outputTokens, 110);
  assert.equal(r2.usage.totalTokens, 250);
  assert.deepEqual(r2.usage.byModel['gemini::gemini-2.5-flash'], {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    inputTokens: 100,
    outputTokens: 50,
    totalTokens: 150
  });
  assert.deepEqual(r2.usage.byModel['anthropic::claude-sonnet-4'], {
    provider: 'anthropic',
    model: 'claude-sonnet-4',
    inputTokens: 40,
    outputTokens: 60,
    totalTokens: 100
  });

  // OpenRouter listModels normalizes pricing to USD per 1M tokens
  const orFetch = async () => makeSseResponse([
    JSON.stringify({
      data: [
        {
          id: 'openai/gpt-4o-mini',
          name: 'GPT-4o Mini',
          description: 'Fast model',
          pricing: { prompt: '0.00000015', completion: '0.0000006' }
        },
        {
          id: 'vendor/unpriced',
          name: 'Unpriced Model',
          description: ''
        }
      ]
    })
  ]);
  const models = await OpenRouter.listModels('sk-or-v1-testkey1234567890', { fetchFn: orFetch });
  const priced = models.find((m) => m.id === 'openai/gpt-4o-mini');
  const unpriced = models.find((m) => m.id === 'vendor/unpriced');
  assert.ok(Math.abs(priced.pricing.inputPerMillion - 0.15) < 1e-9);
  assert.ok(Math.abs(priced.pricing.outputPerMillion - 0.6) < 1e-9);
  assert.equal(unpriced.pricing, null);

  ChatSession.resetConfig();
  KeyVault.resetConfig();
  Policy.resetConfig();
});

test('github REST API 2026-03-10 tool adapter covers core endpoints and guards api.github.com paths', async () => {
  const GitHubTools = require('../system/ai/connectors/tools/github.js');
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('/contents/README.md')) {
      return makeSseResponse([JSON.stringify({ name: 'README.md', encoding: 'base64', content: Buffer.from('# Hello\n', 'utf8').toString('base64') })]);
    }
    return makeSseResponse([JSON.stringify({ ok: true, url })]);
  };
  const tools = GitHubTools.createTools({
    providerBase: Base,
    fetchFn: mockFetch,
    keyVault: { getKey: (id) => (id === 'github-copilot' ? 'ghp_TOOLTESTTOKEN123456' : '') }
  });
  const byId = new Map(tools.map((t) => [t.id, t]));
  assert.equal(tools.length, 12);

  // Path validation blocks absolute URLs, traversal, backslashes, and malformed percent-encoding
  await assert.rejects(() => byId.get('github.request').execute({ path: 'https://evil.example.com/steal' }, {}), /Absolute URLs/);
  await assert.rejects(() => byId.get('github.request').execute({ path: '/repos/../secret' }, {}), /Path traversal/);
  await assert.rejects(() => byId.get('github.request').execute({ path: '/repos\\evil' }, {}), /Backslashes/);
  await assert.rejects(() => byId.get('github.request').execute({ path: '/repos/%E0%A4%A' }, {}), /percent-encoding/);

  // Core endpoints
  await byId.get('github.get_user').execute({}, {});
  assert.equal(calls[calls.length - 1].url, 'https://api.github.com/user');
  assert.equal(calls[calls.length - 1].headers['X-GitHub-Api-Version'], '2026-03-10');
  assert.equal(calls[calls.length - 1].headers.Authorization, 'Bearer ghp_TOOLTESTTOKEN123456');

  await byId.get('github.create_issue').execute({ repo: 'octocat/hello-world', title: 'Bug' }, {});
  assert.equal(calls[calls.length - 1].method, 'POST');
  assert.equal(calls[calls.length - 1].url, 'https://api.github.com/repos/octocat/hello-world/issues');
  assert.deepEqual(calls[calls.length - 1].body, { title: 'Bug' });

  const fileRes = await byId.get('github.get_file').execute({ repo: 'octocat/hello-world', path: 'README.md', ref: 'main' }, {});
  assert.equal(fileRes.decodedContent, '# Hello\n');

  await byId.get('github.search').execute({ kind: 'repositories', q: 'copilot' }, {});
  assert.ok(calls[calls.length - 1].url.startsWith('https://api.github.com/search/repositories?q=copilot'));

  await byId.get('github.list_workflows').execute({ repo: 'octocat/hello-world' }, {});
  assert.equal(calls[calls.length - 1].url, 'https://api.github.com/repos/octocat/hello-world/actions/workflows');

  await byId.get('github.start_agent_task').execute({ repo: 'octocat/hello-world', prompt: 'Add tests', create_pull_request: true }, {});
  assert.equal(calls[calls.length - 1].method, 'POST');
  assert.equal(calls[calls.length - 1].url, 'https://api.github.com/agents/repos/octocat/hello-world/tasks');

  await byId.get('github.request').execute({ method: 'GET', path: '/repos/octocat/hello-world/releases' }, {});
  assert.equal(calls[calls.length - 1].url, 'https://api.github.com/repos/octocat/hello-world/releases');
});
