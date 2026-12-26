'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const WebMcpSim = require('../webmcp-sim.js');
const Templates = require('../templates.js');

test('detectCapabilities handles unsupported, active, and iframe-restricted environments', () => {
  const none = WebMcpSim.detectCapabilities({ window: { self: 1, top: 1 }, document: {}, navigator: {} });
  assert.equal(none.status, 'unsupported');
  assert.equal(none.canRegister, false);

  const active = WebMcpSim.detectCapabilities({
    window: { self: 1, top: 1 },
    document: { modelContext: { registerTool() {}, unregisterTool() {} } },
    navigator: {}
  });
  assert.equal(active.status, 'active');
  assert.equal(active.apiSource, 'document.modelContext');

  const iframe = WebMcpSim.detectCapabilities({
    window: { self: 1, top: 2 },
    document: { modelContext: { registerTool() {} } },
    navigator: {}
  });
  assert.equal(iframe.status, 'iframe-restricted');
  assert.equal(iframe.inIframe, true);
});

test('registry registers/unregisters against mocked document.modelContext and validates calls', () => {
  const registered = new Map();
  const env = {
    window: { self: 1, top: 1 },
    document: {
      modelContext: {
        registerTool(spec) { registered.set(spec.name, spec); },
        unregisterTool(name) { registered.delete(name); }
      }
    },
    navigator: {}
  };

  const reg = WebMcpSim.createToolRegistry(Templates.DEFAULT_WEBMCP_TOOLS);
  const rOk = reg.registerLive('search_docs', env);
  assert.equal(rOk.ok, true);
  assert.equal(registered.has('search_docs'), true);
  assert.equal(reg.isLiveRegistered('search_docs'), true);

  // Valid simulated invocation
  const pass = reg.invoke('search_docs', '{"query":"webmcp","limit":2}');
  assert.equal(pass.ok, true);
  assert.ok(pass.payload.totalMatches >= 1);

  // Invalid invocation rejected by schema
  const fail = reg.invoke('search_docs', '{"query":"a","extra":true}');
  assert.equal(fail.ok, false);
  assert.ok(fail.validationErrors.length >= 2);

  // Unregister cleanup
  const uOk = reg.unregisterLive('search_docs', env);
  assert.equal(uOk.ok, true);
  assert.equal(registered.has('search_docs'), false);
  assert.equal(reg.isLiveRegistered('search_docs'), false);
});

test('handles SecurityError from live registerTool without throwing', () => {
  const env = {
    window: { self: 1, top: 1 },
    document: {
      modelContext: {
        registerTool() {
          const e = new Error('blocked');
          e.name = 'SecurityError';
          throw e;
        }
      }
    },
    navigator: {}
  };
  const reg = WebMcpSim.createToolRegistry(Templates.DEFAULT_WEBMCP_TOOLS);
  const res = reg.registerLive('search_docs', env);
  assert.equal(res.ok, false);
  assert.equal(res.status, 'iframe-restricted');
});

test('exportImperativeSnippet and exportDeclarativeHtmlSnippet escape untrusted attribute characters', () => {
  const tool = {
    name: 'xss_test',
    description: '"><script>alert(1)</script>',
    inputSchema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['a"b', '<c>'] }
      },
      required: ['mode']
    }
  };
  const js = WebMcpSim.exportImperativeSnippet([tool]);
  assert.match(js, /registerTool/);
  assert.ok(js.includes(JSON.stringify(tool.description)));

  const html = WebMcpSim.exportDeclarativeHtmlSnippet([tool]);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('a&quot;b'));
});
