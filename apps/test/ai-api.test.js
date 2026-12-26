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
