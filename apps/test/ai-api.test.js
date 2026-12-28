'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ApiKeys = require('../system/ai/api-keys.js');
const CarnSiAI = require('../system/ai/ai-bridge.js');
const CarnSiHubAI = require('../system/ai/hub-ai.js');
const CarnSiAppAdapters = require('../system/ai/app-adapters.js');
const { getActualAppSlugs } = require('../system/ai/build-specs.js');

const REPO_ROOT = path.resolve(__dirname, '../..');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    _raw() { return map; }
  };
}

function makeSession(loggedIn, username) {
  return {
    isAuthenticated() { return Boolean(loggedIn); },
    getCurrentUser() { return loggedIn ? { id: 'u1', username: username || 'riley' } : null; }
  };
}

test('CarnSiApiKeys rejects key creation when logged out', async () => {
  const storage = makeMemoryStorage();
  ApiKeys.configure({ storage, session: makeSession(false) });

  assert.equal(ApiKeys.isLoggedIn(), false);
  assert.deepEqual(ApiKeys.listKeys(), []);
  await assert.rejects(() => ApiKeys.createKey({ label: 'Test' }), (err) => err && err.code === 'AUTH_REQUIRED');
  assert.throws(() => ApiKeys.revokeKey('key_abc'), (err) => err && err.code === 'AUTH_REQUIRED');
  assert.throws(() => ApiKeys.deleteKey('key_abc'), (err) => err && err.code === 'AUTH_REQUIRED');

  ApiKeys.resetConfig();
});

test('CarnSiApiKeys creates hashed keys, enforces scope/permissions, revokes, and deletes', async () => {
  const storage = makeMemoryStorage();
  ApiKeys.configure({ storage, session: makeSession(true, 'riley') });

  const { record, rawKey } = await ApiKeys.createKey({
    label: 'Calendar Reader',
    scopes: ['calendar'],
    permissions: ['read']
  });

  assert.ok(rawKey.startsWith('carnsi_live_'));
  assert.equal(record.label, 'Calendar Reader');
  assert.deepEqual(record.scopes, ['calendar']);
  assert.deepEqual(record.permissions, ['read']);

  // Raw secret must NEVER appear in storage
  const rawStored = storage.getItem(ApiKeys.STORAGE_KEY);
  assert.ok(rawStored);
  assert.equal(rawStored.includes(rawKey), false);

  // Listed record must not expose hash
  const listed = ApiKeys.listKeys();
  assert.equal(listed.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(listed[0], 'hash'), false);

  // Valid read in matching scope
  const okRes = await ApiKeys.verifyKey(rawKey, { slug: 'calendar', readOnly: true });
  assert.equal(okRes.ok, true);
  assert.ok(okRes.record.lastUsedAt);

  // Forbidden scope (wrong app)
  const wrongApp = await ApiKeys.verifyKey(rawKey, { slug: 'to-do-list', readOnly: true });
  assert.equal(wrongApp.ok, false);
  assert.equal(wrongApp.code, 'FORBIDDEN_SCOPE');

  // Forbidden write on read-only key
  const writeDenied = await ApiKeys.verifyKey(rawKey, { slug: 'calendar', readOnly: false });
  assert.equal(writeDenied.ok, false);
  assert.equal(writeDenied.code, 'FORBIDDEN_SCOPE');

  // Revoke invalidates key
  const revoked = ApiKeys.revokeKey(record.id);
  assert.ok(revoked.revokedAt);
  const afterRevoke = await ApiKeys.verifyKey(rawKey, { slug: 'calendar', readOnly: true });
  assert.equal(afterRevoke.ok, false);
  assert.equal(afterRevoke.code, 'INVALID_API_KEY');

  // Delete removes record
  const del = ApiKeys.deleteKey(record.id);
  assert.equal(del.deleted, true);
  assert.deepEqual(ApiKeys.listKeys(), []);

  // Usage snippet references rawKey and app slug
  const snippet = ApiKeys.buildUsageSnippet({ rawKey, slug: 'calendar', action: 'listEvents' });
  assert.ok(snippet.includes(rawKey));
  assert.ok(snippet.includes('calendar'));

  ApiKeys.resetConfig();
});

test('CarnSiAI validates params, enforces auth/confirmation, verifies API keys, and registers WebMCP tools', async () => {
  const storage = makeMemoryStorage();
  ApiKeys.configure({ storage, session: makeSession(true, 'riley') });
  const { rawKey } = await ApiKeys.createKey({
    label: 'Full Calendar',
    scopes: ['calendar'],
    permissions: ['read', 'write']
  });

  const registeredTools = [];
  const mockEnv = {
    document: {
      modelContext: {
        registerTool(tool) { registeredTools.push(tool); }
      }
    }
  };

  CarnSiAI.reset();
  CarnSiAI.configure({ session: makeSession(false), apiKeys: ApiKeys, env: mockEnv });
  CarnSiAI.registerApp({
    slug: 'calendar',
    title: 'Calendar',
    protected: true,
    relayToRi: false,
    mountUI: false,
    actions: {
      listEvents: {
        description: 'List events',
        readOnly: true,
        inputSchema: {
          type: 'object',
          required: ['date'],
          properties: { date: { type: 'string', minLength: 10 } }
        },
        handler(params) { return { date: params.date, events: [] }; }
      },
      createEvent: {
        description: 'Create event',
        readOnly: false,
        inputSchema: {
          type: 'object',
          required: ['title'],
          properties: { title: { type: 'string', minLength: 1 }, confirm: { type: 'boolean' } }
        },
        handler(params) { return { created: params.title }; }
      }
    }
  });

  assert.equal(registeredTools.length, 2);
  assert.equal(registeredTools[0].name, 'carnsi_calendar_list_events');
  assert.equal(registeredTools[0].annotations.readOnlyHint, true);

  // Schema validation error
  const bad = await CarnSiAI.call('listEvents', {});
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'INVALID_PARAMS');

  // Auth required when signed out
  const unauth = await CarnSiAI.call('listEvents', { date: '2026-12-25' });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.error.code, 'AUTH_REQUIRED');

  // Now sign in
  CarnSiAI.configure({ session: makeSession(true, 'riley'), apiKeys: ApiKeys, env: mockEnv });
  const okRead = await CarnSiAI.call('listEvents', { date: '2026-12-25' }, { apiKey: rawKey });
  assert.equal(okRead.ok, true);
  assert.deepEqual(okRead.data, { date: '2026-12-25', events: [] });

  // Write requires confirm: true
  const needConfirm = await CarnSiAI.call('createEvent', { title: 'Lunch' }, { apiKey: rawKey });
  assert.equal(needConfirm.ok, false);
  assert.equal(needConfirm.error.code, 'CONFIRMATION_REQUIRED');

  const okWrite = await CarnSiAI.call('createEvent', { title: 'Lunch', confirm: true }, { apiKey: rawKey });
  assert.equal(okWrite.ok, true);
  assert.deepEqual(okWrite.data, { created: 'Lunch' });

  // Bad API key rejected
  const badKey = await CarnSiAI.call('listEvents', { date: '2026-12-25' }, { apiKey: 'carnsi_live_invalid' });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error.code, 'INVALID_API_KEY');

  // Explicit empty string API key must not bypass verification
  const emptyKey = await CarnSiAI.call('listEvents', { date: '2026-12-25' }, { apiKey: '' });
  assert.equal(emptyKey.ok, false);
  assert.equal(emptyKey.error.code, 'INVALID_API_KEY');

  CarnSiAI.reset();
  ApiKeys.resetConfig();
});

test('CarnSiHubAI dispatches RPC roundtrip and handles timeouts', async () => {
  CarnSiHubAI.reset();
  const sent = [];
  CarnSiHubAI.registerShell({
    listApps() { return [{ slug: 'nugget', title: 'Nugget' }]; },
    openApp() {},
    closeApp() {},
    focusApp() {},
    sendToApp(slug, msg) {
      sent.push({ slug, msg });
      setTimeout(() => {
        CarnSiHubAI.handleAppResult({
          type: 'carnsi:ai-result',
          id: msg.id,
          ok: true,
          app: slug,
          action: msg.action,
          data: { total: 42 }
        });
      }, 10);
      return true;
    }
  });

  CarnSiHubAI.handleAppReady('nugget', { slug: 'nugget', title: 'Nugget', actions: [] });
  const apps = CarnSiHubAI.listApps();
  assert.equal(apps.length, 1);
  assert.equal(apps[0].aiReady, true);
  assert.equal(apps[0].openApiUrl, '/apps/nugget/openapi.json');

  const res = await CarnSiHubAI.call('nugget', 'getStats', {}, { timeoutMs: 500 });
  assert.equal(res.ok, true);
  assert.deepEqual(res.data, { total: 42 });
  assert.equal(sent.length, 1);

  // Timeout when app never becomes ready
  const timedOut = await CarnSiHubAI.call('unknown-app', 'ping', {}, { autoOpen: false, timeoutMs: 60 });
  assert.equal(timedOut.ok, false);
  assert.equal(timedOut.error.code, 'TIMEOUT');

  CarnSiHubAI.reset();
});

test('OpenAPI 3.1.0 master spec, per-app slices, ai-manifest.json, and llms-full.txt are valid and aligned', () => {
  const masterPath = path.join(REPO_ROOT, 'openapi.json');
  const manifestPath = path.join(REPO_ROOT, '.well-known/ai-manifest.json');
  const llmsFullPath = path.join(REPO_ROOT, 'llms-full.txt');

  assert.ok(fs.existsSync(masterPath), 'Missing /openapi.json');
  assert.ok(fs.existsSync(manifestPath), 'Missing /.well-known/ai-manifest.json');
  assert.ok(fs.existsSync(llmsFullPath), 'Missing /llms-full.txt');

  const master = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
  assert.ok(master.openapi.startsWith('3.1.'));
  assert.ok(master.components.securitySchemes.CarnSiApiKey);
  assert.ok(master.paths['/api/v1/auth/api-keys']);

  const actualSlugs = getActualAppSlugs();
  const enumSlugs = master.components.schemas.AppSlug.enum.slice().sort();
  assert.deepEqual(enumSlugs, actualSlugs);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.deepEqual(manifest.apps.map((a) => a.slug).sort(), actualSlugs);

  for (const slug of actualSlugs) {
    const slicePath = path.join(REPO_ROOT, 'apps', slug, 'openapi.json');
    assert.ok(fs.existsSync(slicePath), 'Missing per-app OpenAPI spec: ' + slug);
    const slice = JSON.parse(fs.readFileSync(slicePath, 'utf8'));
    assert.ok(slice.openapi.startsWith('3.1.'));
    assert.ok(Object.keys(slice.paths).length > 0, 'Empty paths in ' + slug + '/openapi.json');
  }
});

test('all 19 apps have complete AI metadata, llms.txt, adapters, and docs.html is CSP-safe', () => {
  const actualSlugs = getActualAppSlugs();
  assert.deepEqual(CarnSiAppAdapters.ADAPTER_SLUGS.slice().sort(), actualSlugs);

  const llmsFull = fs.readFileSync(path.join(REPO_ROOT, 'llms-full.txt'), 'utf8');
  assert.ok(llmsFull.includes('# apps/calendar/'), 'llms-full.txt must include calendar');

  for (const slug of actualSlugs) {
    const dir = path.join(REPO_ROOT, 'apps', slug);
    const llms = fs.readFileSync(path.join(dir, 'llms.txt'), 'utf8');
    assert.ok(llms.includes('## AI API & Capabilities'), slug + '/llms.txt missing AI API section');

    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.ok(/<meta\b[^>]*name=["']description["']/i.test(html), slug + '/index.html missing description');
    assert.ok(/<meta\b[^>]*name=["']app-tags["']/i.test(html), slug + '/index.html missing app-tags');
    assert.ok(html.includes(`name="carnsi-app-slug" content="${slug}"`), slug + '/index.html missing carnsi-app-slug');
    assert.ok(/rel=["']alternate["'][^>]*llms\.txt/i.test(html), slug + '/index.html missing llms.txt link');
    assert.ok(/rel=["']describedby["'][^>]*openapi\.json/i.test(html), slug + '/index.html missing openapi.json link');
    assert.ok(html.includes('../system/ai/ai-bridge.js'), slug + '/index.html missing ai-bridge.js');
    assert.ok(html.includes('../system/ai/app-adapters.js'), slug + '/index.html missing app-adapters.js');

    const def = CarnSiAppAdapters.getAdapterDefinition(slug, {});
    assert.ok(def, 'Missing adapter definition for ' + slug);
    assert.equal(def.slug, slug);
    assert.ok(Object.keys(def.actions).length >= 2, 'Expected >=2 actions for ' + slug);

    CarnSiAI.reset();
    const desc = CarnSiAI.registerApp(Object.assign({}, def, { relayToRi: false, mountUI: false }));
    assert.equal(desc.slug, slug);
    assert.ok(desc.actions.length >= 2);
  }
  CarnSiAI.reset();

  const docsPath = path.join(REPO_ROOT, 'apps/system/ai/docs.html');
  assert.ok(fs.existsSync(docsPath), 'Missing docs.html');
  const docsHtml = fs.readFileSync(docsPath, 'utf8');
  assert.ok(/http-equiv=["']Content-Security-Policy["']/i.test(docsHtml), 'docs.html missing CSP');
  assert.ok(!/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(docsHtml), 'docs.html must have zero inline scripts');
});

test('CarnSiApiKeys delegates storage to parent.RCSecureStore.localStorage', async () => {
  const secureStorage = makeMemoryStorage();
  const mockEnv = {
    parent: {
      RCSecureStore: { localStorage: secureStorage },
      RCSession: makeSession(true, 'riley')
    }
  };
  ApiKeys.configure({ env: mockEnv });

  const { rawKey } = await ApiKeys.createKey({ label: 'Parent Store Key', scopes: ['calendar'], permissions: ['read'] });
  const stored = secureStorage.getItem(ApiKeys.STORAGE_KEY);
  assert.ok(stored, 'Expected key metadata written to parent.RCSecureStore.localStorage');
  assert.equal(stored.includes(rawKey), false);

  ApiKeys.resetConfig();
});

test('CarnSiAI fails closed when apiKey provided without apiKeys module and enforces guardrails on RiApp relay', async () => {
  const relayed = {};
  const mockRoot = globalThis;
  const prevRiApp = mockRoot.RiApp;
  mockRoot.RiApp = {
    register(map) { Object.assign(relayed, map); }
  };

  try {
    CarnSiAI.reset();
    CarnSiAI.configure({ session: makeSession(false), apiKeys: null });
    CarnSiAI.registerApp({
      slug: 'calendar',
      title: 'Calendar',
      protected: true,
      relayToRi: true,
      mountUI: false,
      actions: {
        createEvent: {
          description: 'Create event',
          readOnly: false,
          inputSchema: {
            type: 'object',
            required: ['title'],
            properties: { title: { type: 'string', minLength: 1 }, confirm: { type: 'boolean' } }
          },
          handler(params) { return { created: params.title }; }
        }
      }
    });

    // Fail closed when apiKey supplied but verifier module missing
    const noMod = await CarnSiAI.call('createEvent', { title: 'Test', confirm: true }, { apiKey: 'carnsi_live_abc' });
    assert.equal(noMod.ok, false);
    assert.equal(noMod.error.code, 'INTERNAL_ERROR');

    // RiApp relay rejects missing required param
    assert.ok(relayed.createEvent);
    await assert.rejects(() => relayed.createEvent.handler({}), (err) => err && err.code === 'INVALID_PARAMS');

    // RiApp relay rejects unauthenticated call
    await assert.rejects(() => relayed.createEvent.handler({ title: 'Test', confirm: true }), (err) => err && err.code === 'AUTH_REQUIRED');

    // RiApp relay rejects unconfirmed write when signed in
    CarnSiAI.configure({ session: makeSession(true, 'riley'), apiKeys: null });
    await assert.rejects(() => relayed.createEvent.handler({ title: 'Test' }), (err) => err && err.code === 'CONFIRMATION_REQUIRED');

    // RiApp relay succeeds when valid, authed, and confirmed
    const ok = await relayed.createEvent.handler({ title: 'Test', confirm: true });
    assert.deepEqual(ok, { created: 'Test' });
  } finally {
    if (prevRiApp === undefined) delete mockRoot.RiApp;
    else mockRoot.RiApp = prevRiApp;
    CarnSiAI.reset();
  }
});

test('CarnSiHubAI clears readiness on handleAppClosed and ignores spoofed sourceSlug results', async () => {
  CarnSiHubAI.reset();
  let openedCount = 0;
  let lastMsgId = null;

  CarnSiHubAI.registerShell({
    listApps() { return [{ slug: 'calendar', title: 'Calendar' }]; },
    openApp(slug) {
      openedCount++;
      setTimeout(() => {
        CarnSiHubAI.handleAppReady(slug, { slug, title: slug, actions: [] });
      }, 15);
    },
    closeApp() {},
    focusApp() {},
    sendToApp(slug, msg) {
      lastMsgId = msg.id;
      // Spoofed response from a different app must be ignored
      setTimeout(() => {
        CarnSiHubAI.handleAppResult({ type: 'carnsi:ai-result', id: msg.id, ok: true, data: { spoofed: true } }, 'other-app');
      }, 10);
      // Genuine response from expected app resolves
      setTimeout(() => {
        CarnSiHubAI.handleAppResult({ type: 'carnsi:ai-result', id: msg.id, ok: true, data: { genuine: true } }, slug);
      }, 30);
      return true;
    }
  });

  CarnSiHubAI.handleAppReady('calendar', { slug: 'calendar', title: 'Calendar', actions: [] });
  assert.equal(CarnSiHubAI.listApps()[0].aiReady, true);

  CarnSiHubAI.handleAppClosed('calendar');
  assert.equal(CarnSiHubAI.listApps()[0].aiReady, false);

  const res = await CarnSiHubAI.call('calendar', 'listEvents', {}, { timeoutMs: 500 });
  assert.equal(openedCount, 1);
  assert.ok(lastMsgId);
  assert.equal(res.ok, true);
  assert.deepEqual(res.data, { genuine: true });

  CarnSiHubAI.reset();
});

test('app-adapters integrate properly with real app modules and enforce SQL safety', async () => {
  const HarSanitize = require('../har-analyzer/sanitize.js');
  const SchemaLint = require('../agent-context-studio/schema-lint.js');
  const JwtCrypto = require('../passkey-lab/jwt-crypto.js');
  const SamlParse = require('../passkey-lab/saml-parse.js');
  const LocalSqlEngine = require('../local-sql-bench/sql-engine.js');

  // 1. har-analyzer sanitizeHar actually redacts Authorization header
  const harDef = CarnSiAppAdapters.getAdapterDefinition('har-analyzer', { HarSanitize });
  const harRes = await harDef.actions.sanitizeHar.handler({
    har: {
      log: {
        version: '1.2',
        entries: [{
          request: { method: 'GET', url: 'https://example.com', headers: [{ name: 'Authorization', value: 'Bearer secret123' }] },
          response: { status: 200, headers: [] }
        }]
      }
    }
  });
  assert.equal(JSON.stringify(harRes).includes('secret123'), false);

  // 2. har-analyzer sanitizeHar throws when module missing (never returns raw input)
  const harMissing = CarnSiAppAdapters.getAdapterDefinition('har-analyzer', {});
  assert.throws(() => harMissing.actions.sanitizeHar.handler({ har: { log: {} } }), (err) => err && err.code === 'INTERNAL_ERROR');

  // 3. agent-context-studio lintDocument calls real SchemaLint.lint including mcp-schema -> mcp-json
  const acsDef = CarnSiAppAdapters.getAdapterDefinition('agent-context-studio', { SchemaLint });
  const acsRes = await acsDef.actions.lintDocument.handler({
    kind: 'mcp-schema',
    content: JSON.stringify({ name: 'demo', description: 'Demo tool', inputSchema: { type: 'object', properties: {} } })
  });
  assert.ok(acsRes.findings && Array.isArray(acsRes.findings.issues));

  // 4. passkey-lab decodeJwt uses JwtCrypto.parseJwt + lintJwt; decodeSaml uses SamlParse.parseSaml
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const fakeJwt = b64u({ alg: 'none', typ: 'JWT' }) + '.' + b64u({ sub: 'u1' }) + '.';
  const pkDef = CarnSiAppAdapters.getAdapterDefinition('passkey-lab', { JwtCrypto, SamlParse });
  const jwtRes = await pkDef.actions.decodeJwt.handler({ token: fakeJwt });
  assert.ok(jwtRes.parsed && jwtRes.parsed.header && jwtRes.parsed.header.alg === 'none');
  assert.ok(Array.isArray(jwtRes.lint) && jwtRes.lint.length > 0);

  const samlXml = '<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_1" IssueInstant="2026-01-01T00:00:00Z" Version="2.0"><saml:Issuer>https://idp.example</saml:Issuer></saml:Assertion>';
  const samlRes = await pkDef.actions.decodeSaml.handler({ payload: samlXml });
  assert.ok(samlRes && samlRes.issuer === 'https://idp.example');

  // 5. calendar createEvent writes numeric startMin/endMin
  const calStorage = makeMemoryStorage();
  const calDef = CarnSiAppAdapters.getAdapterDefinition('calendar', {
    RCSecureStore: { localStorage: calStorage }
  });
  const calRes = await calDef.actions.createEvent.handler({
    date: '2026-12-25',
    title: 'Standup',
    startTime: '09:30',
    endTime: '10:00'
  });
  assert.equal(calRes.created, true);
  assert.equal(calRes.event.startMin, 570);
  assert.equal(calRes.event.endMin, 600);

  // 6. local-sql-bench runQuery rejects multi-statement SQL
  const sqlDef = CarnSiAppAdapters.getAdapterDefinition('local-sql-bench', { LocalSqlEngine });
  assert.throws(() => sqlDef.actions.runQuery.handler({ sql: 'SELECT 1; DROP TABLE users' }), (err) => err && err.code === 'INVALID_PARAMS');
});

test('CarnSiAI blocks API calls when an app is uninstalled via hidden list or parent hub', async () => {
  const secureStorage = makeMemoryStorage();
  secureStorage.setItem('carnsi_hidden_apps_v1', JSON.stringify(['nugget']));

  CarnSiAI.reset();
  CarnSiAI.configure({ env: { parent: { RCSecureStore: { localStorage: secureStorage } } } });
  CarnSiAI.registerApp({
    slug: 'nugget',
    title: 'Nugget',
    protected: false,
    relayToRi: false,
    mountUI: false,
    actions: {
      ping: {
        description: 'Ping',
        readOnly: true,
        inputSchema: { type: 'object', properties: {} },
        handler() { return { pong: true }; }
      }
    }
  });

  // Blocked by carnsi_hidden_apps_v1 in parent.RCSecureStore.localStorage
  assert.equal(CarnSiAI.isAppInstalled('nugget'), false);
  const hiddenRes = await CarnSiAI.call('ping', {});
  assert.equal(hiddenRes.ok, false);
  assert.equal(hiddenRes.error.code, 'APP_NOT_INSTALLED');

  // Allowed again once removed from hidden list
  secureStorage.setItem('carnsi_hidden_apps_v1', JSON.stringify([]));
  assert.equal(CarnSiAI.isAppInstalled('nugget'), true);
  const okRes = await CarnSiAI.call('ping', {});
  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.data, { pong: true });

  // Blocked when parent.CarnSiHubAI.isAppInstalled returns false
  let parentInstalled = false;
  CarnSiAI.configure({
    env: {
      parent: {
        RCSecureStore: { localStorage: secureStorage },
        CarnSiHubAI: { isAppInstalled() { return parentInstalled; } }
      }
    }
  });
  const hubBlocked = await CarnSiAI.call('ping', {});
  assert.equal(hubBlocked.ok, false);
  assert.equal(hubBlocked.error.code, 'APP_NOT_INSTALLED');

  parentInstalled = true;
  const hubAllowed = await CarnSiAI.call('ping', {});
  assert.equal(hubAllowed.ok, true);

  CarnSiAI.reset();
});

test('CarnSiHubAI blocks uninstalled apps and exposes installApp/uninstallApp with auth, confirm, and scope checks', async () => {
  const storage = makeMemoryStorage();
  ApiKeys.configure({ storage, session: makeSession(true, 'riley') });
  const { rawKey: readOnlyKey } = await ApiKeys.createKey({
    label: 'Read Only',
    scopes: ['*'],
    permissions: ['read']
  });
  const { rawKey: rwKey } = await ApiKeys.createKey({
    label: 'Read Write',
    scopes: ['nugget'],
    permissions: ['read', 'write']
  });

  const installed = new Set(['nugget', 'shell']);
  const protectedApps = new Set(['shell']);
  let openCalls = 0;
  let sendCalls = 0;

  CarnSiHubAI.reset();
  CarnSiHubAI.configure({ session: makeSession(false), apiKeys: ApiKeys });
  CarnSiHubAI.registerShell({
    listApps() {
      return [
        { slug: 'nugget', title: 'Nugget' },
        { slug: 'shell', title: 'Shell' }
      ];
    },
    isAppInstalled(slug) {
      return installed.has(slug);
    },
    openApp() { openCalls++; },
    closeApp() {},
    focusApp() {},
    installApp(slug) {
      installed.add(slug);
      return { slug, installed: true, alreadyInstalled: false, kind: 'built-in' };
    },
    uninstallApp(slug) {
      if (protectedApps.has(slug)) {
        const err = new Error('System management apps cannot be uninstalled.');
        err.code = 'FORBIDDEN';
        throw err;
      }
      installed.delete(slug);
      return { slug, installed: false, kind: 'built-in' };
    },
    sendToApp(slug, msg) {
      sendCalls++;
      setTimeout(() => {
        CarnSiHubAI.handleAppResult({ type: 'carnsi:ai-result', id: msg.id, ok: true, app: slug, action: msg.action, data: { ok: 1 } }, slug);
      }, 5);
      return true;
    }
  });

  // Rejects when logged out
  const outRes = await CarnSiHubAI.uninstallApp('nugget', { confirm: true });
  assert.equal(outRes.ok, false);
  assert.equal(outRes.error.code, 'AUTH_REQUIRED');

  // Sign in
  CarnSiHubAI.configure({ session: makeSession(true, 'riley'), apiKeys: ApiKeys });

  // Rejects without confirm: true
  const unconfirmed = await CarnSiHubAI.uninstallApp('nugget', { apiKey: rwKey });
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.error.code, 'CONFIRMATION_REQUIRED');

  // Rejects read-only API key
  const roDenied = await CarnSiHubAI.uninstallApp('nugget', { confirm: true, apiKey: readOnlyKey });
  assert.equal(roDenied.ok, false);
  assert.equal(roDenied.error.code, 'FORBIDDEN_SCOPE');

  // Rejects uninstalling protected system app
  const sysDenied = await CarnSiHubAI.uninstallApp('shell', { confirm: true });
  assert.equal(sysDenied.ok, false);
  assert.equal(sysDenied.error.code, 'FORBIDDEN');

  // Uninstall nugget
  CarnSiHubAI.handleAppReady('nugget', { slug: 'nugget', title: 'Nugget', actions: [] });
  const uninst = await CarnSiHubAI.uninstallApp('nugget', { confirm: true, apiKey: rwKey });
  assert.equal(uninst.ok, true);
  assert.equal(uninst.data.installed, false);
  assert.equal(CarnSiHubAI.listApps().find((a) => a.slug === 'nugget').installed, false);

  // Subsequent call() and openApp() fail with APP_NOT_INSTALLED without opening or sending
  const blockedCall = await CarnSiHubAI.call('nugget', 'listNuggets', {});
  assert.equal(blockedCall.ok, false);
  assert.equal(blockedCall.error.code, 'APP_NOT_INSTALLED');
  assert.equal(openCalls, 0);
  assert.equal(sendCalls, 0);
  assert.throws(() => CarnSiHubAI.openApp('nugget'), (err) => err && err.code === 'APP_NOT_INSTALLED');

  // Reinstall nugget -> call() works again
  const inst = await CarnSiHubAI.installApp('nugget', { confirm: true, apiKey: rwKey });
  assert.equal(inst.ok, true);
  assert.equal(inst.data.installed, true);
  CarnSiHubAI.handleAppReady('nugget', { slug: 'nugget', title: 'Nugget', actions: [] });
  const restoredCall = await CarnSiHubAI.call('nugget', 'listNuggets', {});
  assert.equal(restoredCall.ok, true);
  assert.deepEqual(restoredCall.data, { ok: 1 });
  assert.equal(sendCalls, 1);

  // OpenAPI master spec includes install/uninstall routes and APP_NOT_INSTALLED error code
  const master = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'openapi.json'), 'utf8'));
  assert.ok(master.paths['/api/v1/hub/apps/{slug}/install']);
  assert.ok(master.paths['/api/v1/hub/apps/{slug}/uninstall']);
  assert.ok(master.components.schemas.ApiEnvelope.properties.error.properties.code.enum.includes('APP_NOT_INSTALLED'));
  assert.ok(master.components.schemas.ApiEnvelope.properties.error.properties.code.enum.includes('FORBIDDEN'));

  CarnSiHubAI.reset();
  ApiKeys.resetConfig();
});

test('CarnSiApiKeysUI mounts a top-right settings icon button instead of AI / API text', () => {
  const CarnSiApiKeysUI = require('../system/ai/api-keys-ui.js');

  function makeNode(tag, ns) {
    const attrs = {};
    const node = {
      tagName: tag.toUpperCase(),
      namespaceURI: ns || null,
      className: '',
      textContent: '',
      title: '',
      type: '',
      children: [],
      parentNode: null,
      setAttribute(k, v) { attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      appendChild(child) {
        child.parentNode = node;
        node.children.push(child);
        return child;
      },
      removeChild(child) {
        const idx = node.children.indexOf(child);
        if (idx !== -1) node.children.splice(idx, 1);
        child.parentNode = null;
        return child;
      },
      addEventListener() {}
    };
    return node;
  }

  const prevDocument = global.document;
  const prevLocalStorage = Object.getOwnPropertyDescriptor(global, 'localStorage');
  const store = new Map();
  Object.defineProperty(global, 'localStorage', {
    configurable: true,
    value: {
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    }
  });
  const body = makeNode('body');
  global.document = {
    body,
    createElement(tag) { return makeNode(tag); },
    createElementNS(ns, tag) { return makeNode(tag, ns); }
  };

  try {
    assert.equal(CarnSiApiKeysUI.isFloatingTriggerEnabled(), false);
    const btn = CarnSiApiKeysUI.mountFloatingTrigger({ slug: 'nugget', title: 'Nugget' });
    assert.ok(btn);
    assert.equal(btn.className, 'csai-fab');
    assert.equal(btn.hidden, true);
    assert.equal(btn.textContent, '');
    assert.equal(btn.textContent.includes('AI / API'), false);
    assert.equal(btn.getAttribute('aria-label'), 'Open AI & API settings');
    assert.equal(btn.title, 'AI & API Settings');
    assert.equal(btn.parentNode, body);

    const svg = btn.children[0];
    assert.ok(svg);
    assert.equal(svg.tagName, 'SVG');
    assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
    const pathNode = svg.children[0];
    assert.ok(pathNode);
    assert.equal(pathNode.tagName, 'PATH');
    assert.equal(pathNode.getAttribute('fill-rule'), 'evenodd');

    CarnSiApiKeysUI.syncFloatingTriggerVisibility(true);
    assert.equal(btn.hidden, false);
    CarnSiApiKeysUI.syncFloatingTriggerVisibility(false);
    assert.equal(btn.hidden, true);

    store.set('carnsi_apps_ai_api_btn_v1', '1');
    assert.equal(CarnSiApiKeysUI.isFloatingTriggerEnabled(), true);
    const enabledBtn = CarnSiApiKeysUI.mountFloatingTrigger({ slug: 'nugget', title: 'Nugget' });
    assert.equal(enabledBtn.hidden, false);
  } finally {
    if (prevDocument === undefined) delete global.document;
    else global.document = prevDocument;
    if (prevLocalStorage === undefined) delete global.localStorage;
    else Object.defineProperty(global, 'localStorage', prevLocalStorage);
  }

  const css = fs.readFileSync(path.join(REPO_ROOT, 'apps/system/ai/ai-ui.css'), 'utf8');
  const fabMatch = css.match(/\.csai-fab\s*\{([^}]*)\}/);
  assert.ok(fabMatch, 'Missing .csai-fab rule in ai-ui.css');
  const fabBody = fabMatch[1];
  assert.match(fabBody, /\btop:\s*12px;/);
  assert.match(fabBody, /\bright:\s*12px;/);
  assert.doesNotMatch(fabBody, /\bbottom:/);
  const fabHiddenMatch = css.match(/\.csai-fab\[hidden\]\s*\{([^}]*)\}/);
  assert.ok(fabHiddenMatch, 'Missing .csai-fab[hidden] rule in ai-ui.css');
  assert.match(fabHiddenMatch[1], /\bdisplay:\s*none;/);

  const hubHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  const labelMatch = hubHtml.match(/<label\s+[^>]*id="settings-app-ai-api-label"[^>]*>/);
  assert.ok(labelMatch, 'Missing #settings-app-ai-api-label in apps/index.html');
  assert.match(labelMatch[0], /\bhidden\b/);
  const toggleMatch = hubHtml.match(/<input\s+[^>]*id="settings-app-ai-api-toggle"[^>]*>/);
  assert.ok(toggleMatch, 'Missing #settings-app-ai-api-toggle in apps/index.html');
  assert.doesNotMatch(toggleMatch[0], /\bchecked\b/);
  assert.match(toggleMatch[0], /\bdisabled\b/);
  assert.match(hubHtml, /<span>App AI\/API Settings<\/span>/);

  const hubCss = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.css'), 'utf8');
  const toggleHiddenMatch = hubCss.match(/\.settings-toggle-row\[hidden\]\s*\{([^}]*)\}/);
  assert.ok(toggleHiddenMatch, 'Missing .settings-toggle-row[hidden] rule in apps/apps.css');
  assert.match(toggleHiddenMatch[1], /\bdisplay:\s*none;/);

  const hubJs = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.js'), 'utf8');
  assert.match(hubJs, /settings-app-ai-api-toggle/);
  assert.match(hubJs, /settings-app-ai-api-label/);
  assert.match(hubJs, /canManageAppAiApiSettings/);
  assert.match(hubJs, /carnsi_apps_ai_api_btn_v1/);
  assert.match(hubJs, /carnsi:app-ai-api-visibility-changed/);

  const iamUiJs = fs.readFileSync(path.join(REPO_ROOT, 'apps/system/auth/iam-ui.js'), 'utf8');
  assert.match(iamUiJs, /apiToggleInput\.disabled\s*=\s*!canManageSettings/);
  assert.match(iamUiJs, /apiToggleLabel\.hidden\s*=\s*true/);
  assert.match(iamUiJs, /activeCtx\.permissions\.manageSettings\s*!==\s*false/);
});

test('CarnSiHubAI exposes exportOrg and exportLockedOrg with auth, API key checks, and WebMCP tools', async () => {
  const RCProtectedApps = require('../system/auth/protected-apps.js');
  const RCIAM = require('../system/auth/iam.js');

  const rawMap = new Map();
  const rawStorage = {
    get length() { return rawMap.size; },
    key(i) { return Array.from(rawMap.keys())[i] || null; },
    getItem(k) { return rawMap.has(k) ? rawMap.get(k) : null; },
    setItem(k, v) { rawMap.set(String(k), String(v)); },
    removeItem(k) { rawMap.delete(k); },
    clear() { rawMap.clear(); }
  };

  rawStorage.setItem(RCProtectedApps.PROFILE_REGISTRY_KEY, JSON.stringify({
    version: 1,
    profiles: {
      alice: {
        userId: '0123456789abcdef',
        username: 'Alice',
        username_lc: 'alice',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastExportAt: null,
        migrated_v1: true,
        vault: {
          version: 4,
          kdf: 'Argon2id',
          kem: 'ML-KEM-768',
          kdf_labels: 'rc-vault/v4',
          hkdf_hash: 'SHA-256',
          argon2: { m: 131072, t: 3, p: 1, v: 19 },
          salt_len: 32,
          scheme: 'ML-KEM-768+Argon2id+HKDF-SHA256+AES-256-GCM',
          salt: '00'.repeat(32),
          ek: '01'.repeat(16),
          wrapped_dk: '02'.repeat(16)
        },
        backoff: { fails: 0, unlockAt: 0 }
      }
    }
  }));

  const org = RCIAM.createOrg('API Org', 'Alice', { rawStorage });
  const keyStorage = makeMemoryStorage();
  ApiKeys.configure({ storage: keyStorage, session: makeSession(true, 'Alice') });
  const { rawKey: hubKey } = await ApiKeys.createKey({ label: 'Hub Read', scopes: ['hub'], permissions: ['read'] });
  const { rawKey: wrongKey } = await ApiKeys.createKey({ label: 'Wrong Scope', scopes: ['calendar'], permissions: ['read'] });

  const registeredTools = [];
  const prevDoc = global.document;
  global.document = {
    modelContext: {
      registerTool(t) { registeredTools.push(t); }
    }
  };
  try {
    CarnSiHubAI.reset();
    CarnSiHubAI.configure({
      session: makeSession(false),
      apiKeys: ApiKeys,
      iam: RCIAM,
      profiles: { listProfiles: () => [{ username: 'Alice', username_lc: 'alice' }] }
    });
    CarnSiHubAI.registerShell({ listApps: () => [] });

    const toolNames = registeredTools.map((t) => t.name);
    assert.ok(toolNames.includes('carnsi_hub_export_org'));
    assert.ok(toolNames.includes('carnsi_hub_export_locked_org'));

    const unauth1 = await CarnSiHubAI.exportOrg({ orgId: org.id, opts: { rawStorage } });
    assert.equal(unauth1.ok, false);
    assert.equal(unauth1.error.code, 'AUTH_REQUIRED');

    const unauth2 = await CarnSiHubAI.exportLockedOrg({ orgId: org.id, opts: { rawStorage } });
    assert.equal(unauth2.ok, false);
    assert.equal(unauth2.error.code, 'AUTH_REQUIRED');

    // Switch to authenticated admin
    CarnSiHubAI.configure({
      session: makeSession(true, 'Alice'),
      apiKeys: ApiKeys,
      iam: RCIAM,
      profiles: { listProfiles: () => [{ username: 'Alice', username_lc: 'alice' }] }
    });

    const badScope = await CarnSiHubAI.exportOrg({ orgId: org.id, opts: { rawStorage } }, { apiKey: wrongKey });
    assert.equal(badScope.ok, false);
    assert.equal(badScope.error.code, 'FORBIDDEN_SCOPE');

    const resOrg = await CarnSiHubAI.exportOrg({ orgId: org.id, opts: { rawStorage } }, { apiKey: hubKey });
    assert.equal(resOrg.ok, true);
    assert.equal(resOrg.action, 'exportOrg');
    assert.equal(resOrg.data.withoutAdmin, false);
    assert.equal(resOrg.data.accountCount, 1);
    assert.match(resOrg.data.filename, /\.org$/);
    assert.ok(resOrg.data.text.includes('#+BEGIN_SRC json'));

    const resLocked = await CarnSiHubAI.exportLockedOrg({ orgId: org.id, opts: { rawStorage } }, { apiKey: hubKey });
    assert.equal(resLocked.ok, true);
    assert.equal(resLocked.action, 'exportLockedOrg');
    assert.equal(resLocked.data.withoutAdmin, true);
    assert.equal(resLocked.data.accountCount, 0);
    assert.match(resLocked.data.filename, /-locked-no-admin-.*\.org$/);
    assert.ok(resLocked.data.text.includes('Excluded (Self-signup locked instance)'));
  } finally {
    if (prevDoc === undefined) delete global.document;
    else global.document = prevDoc;
    CarnSiHubAI.reset();
    ApiKeys.resetConfig();
  }
});
