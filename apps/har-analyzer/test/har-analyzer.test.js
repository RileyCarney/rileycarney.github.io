'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const HarParse = require('../har-parse.js');
const HarAnalyze = require('../analyze.js');
const HarSanitize = require('../sanitize.js');
const HarExport = require('../export.js');

function makeEntry(overrides = {}) {
  const req = Object.assign({
    method: 'GET',
    url: 'https://app.example.com/index.html',
    httpVersion: 'HTTP/2',
    headers: [],
    queryString: [],
    cookies: [],
    headersSize: 120,
    bodySize: 0
  }, overrides.request || {});

  const res = Object.assign({
    status: 200,
    statusText: 'OK',
    httpVersion: 'HTTP/2',
    headers: [{ name: 'Content-Type', value: 'text/html' }],
    cookies: [],
    content: { size: 512, mimeType: 'text/html', text: '<html></html>' },
    redirectURL: '',
    headersSize: 150,
    bodySize: 512
  }, overrides.response || {});

  return Object.assign({
    startedDateTime: '2026-06-01T12:00:00.000Z',
    time: 50,
    serverIPAddress: '198.51.100.10',
    connection: '1001',
    request: req,
    response: res,
    cache: {},
    timings: Object.assign({ blocked: 2, dns: 0, connect: 0, ssl: 0, send: 1, wait: 35, receive: 12 }, overrides.timings || {})
  }, overrides.entry || {});
}

function wrapHar(entries, pages = []) {
  return {
    log: {
      version: '1.2',
      creator: { name: 'TestSuite', version: '1.0' },
      browser: { name: 'Chrome', version: '126.0' },
      pages,
      entries
    }
  };
}

// ============================================================
// 1. PARSER TESTS
// ============================================================
test('parseHarText rejects malformed JSON and missing log.entries', () => {
  assert.throws(() => HarParse.parseHarText(''), /empty/i);
  assert.throws(() => HarParse.parseHarText('{not valid json'), /Invalid JSON/i);
  assert.throws(() => HarParse.parseHarText('{}'), /missing required "log"/i);
  assert.throws(() => HarParse.parseHarText('{"log":{}}'), /missing required "log.entries"/i);
});

test('parseHarObject handles empty entries cleanly', () => {
  const parsed = HarParse.parseHarObject(wrapHar([]), 'empty.har');
  assert.equal(parsed.entries.length, 0);
  const analysis = HarAnalyze.analyzeHar(parsed);
  assert.equal(analysis.metrics.totalRequests, 0);
  assert.equal(analysis.findings.length, 0);
});

test('parseHarObject + analyzeHar processes 10,000 synthetic entries quickly', () => {
  const base = Date.UTC(2026, 5, 1, 12, 0, 0);
  const entries = new Array(10000);
  for (let i = 0; i < 10000; i++) {
    entries[i] = makeEntry({
      entry: { startedDateTime: new Date(base + i * 5).toISOString(), time: 20 + (i % 150) },
      request: { url: `https://app.example.com/assets/chunk-${i % 200}.js` },
      response: {
        status: i % 500 === 0 ? 500 : 200,
        headers: [
          { name: 'Content-Type', value: 'application/javascript' },
          { name: 'Content-Encoding', value: 'br' },
          { name: 'Cache-Control', value: 'public, max-age=31536000, immutable' }
        ],
        content: { size: 4096, mimeType: 'application/javascript' },
        bodySize: 1200
      }
    });
  }
  const t0 = Date.now();
  const parsed = HarParse.parseHarObject(wrapHar(entries), '10k.har');
  const analysis = HarAnalyze.analyzeHar(parsed);
  const elapsed = Date.now() - t0;

  assert.equal(parsed.entries.length, 10000);
  assert.equal(analysis.metrics.totalRequests, 10000);
  assert.ok(elapsed < 3000, `10k HAR parse+analyze took ${elapsed}ms (expected < 3000ms)`);
});

// ============================================================
// 2. ANALYSIS RULES COVERAGE
// ============================================================
test('analyzeHar detects errors, redirects, perf, caching, patterns, security, third-party, and correctness issues', () => {
  const base = Date.UTC(2026, 5, 1, 12, 0, 0);
  const iso = (ms) => new Date(base + ms).toISOString();

  const entries = [
    // 1) Main HTTPS document missing security headers + weak cookie
    makeEntry({
      entry: { startedDateTime: iso(0), time: 200, _resourceType: 'document' },
      request: { url: 'https://site.example.com/' },
      response: {
        status: 200,
        headers: [
          { name: 'Content-Type', value: 'text/html' },
          { name: 'Set-Cookie', value: 'sid=abc123; Path=/' }
        ],
        content: { size: 5000, mimeType: 'text/html' },
        bodySize: 5000
      }
    }),
    // 2) Mixed content HTTP request + HTTP->HTTPS redirect chain (3 hops)
    makeEntry({
      entry: { startedDateTime: iso(10), time: 60 },
      request: { url: 'http://site.example.com/a' },
      response: { status: 301, redirectURL: 'https://site.example.com/b', headers: [{ name: 'Location', value: 'https://site.example.com/b' }], content: { size: 0 }, bodySize: 0 }
    }),
    makeEntry({
      entry: { startedDateTime: iso(70), time: 60 },
      request: { url: 'https://site.example.com/b' },
      response: { status: 302, redirectURL: 'https://site.example.com/c', headers: [{ name: 'Location', value: 'https://site.example.com/c' }], content: { size: 0 }, bodySize: 0 }
    }),
    makeEntry({
      entry: { startedDateTime: iso(130), time: 60 },
      request: { url: 'https://site.example.com/c' },
      response: { status: 302, redirectURL: 'https://site.example.com/final', headers: [{ name: 'Location', value: 'https://site.example.com/final' }], content: { size: 0 }, bodySize: 0 }
    }),
    // 3) Redirect loop
    makeEntry({
      entry: { startedDateTime: iso(200), time: 40 },
      request: { url: 'https://site.example.com/loop1' },
      response: { status: 302, redirectURL: 'https://site.example.com/loop2', headers: [{ name: 'Location', value: 'https://site.example.com/loop2' }], content: { size: 0 }, bodySize: 0 }
    }),
    makeEntry({
      entry: { startedDateTime: iso(240), time: 40 },
      request: { url: 'https://site.example.com/loop2' },
      response: { status: 302, redirectURL: 'https://site.example.com/loop1', headers: [{ name: 'Location', value: 'https://site.example.com/loop1' }], content: { size: 0 }, bodySize: 0 }
    }),
    // 4) Large uncompressed JS + uncached + HTTP/1.1 queueing + slow TTFB
    makeEntry({
      entry: { startedDateTime: iso(300), time: 2200, _resourceType: 'script' },
      request: { url: 'https://site.example.com/app.js', httpVersion: 'HTTP/1.1' },
      response: {
        status: 200,
        httpVersion: 'HTTP/1.1',
        headers: [{ name: 'Content-Type', value: 'application/javascript' }],
        content: { size: 1500000, mimeType: 'application/javascript' },
        bodySize: 1500000
      },
      timings: { blocked: 400, dns: 200, connect: 100, ssl: 350, send: 10, wait: 900, receive: 240 }
    }),
    // 5) CORS wildcard with credentials + secret in URL + Auth header + MIME mismatch on .css
    makeEntry({
      entry: { startedDateTime: iso(400), time: 90 },
      request: {
        url: 'https://api.site.example.com/styles.css?access_token=secret_query_val',
        queryString: [{ name: 'access_token', value: 'secret_query_val' }],
        headers: [{ name: 'Authorization', value: 'Bearer secret_bearer_val' }]
      },
      response: {
        status: 200,
        headers: [
          { name: 'Content-Type', value: 'text/html' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Credentials', value: 'true' }
        ],
        content: { size: 2048, mimeType: 'text/html' },
        bodySize: 2048
      }
    }),
    // 6) Retry storm (3x 503) + status 0 failed + 404
    makeEntry({ entry: { startedDateTime: iso(500), time: 100 }, request: { url: 'https://api.site.example.com/retry' }, response: { status: 503, statusText: 'Service Unavailable', content: { size: 10 }, bodySize: 10 } }),
    makeEntry({ entry: { startedDateTime: iso(900), time: 100 }, request: { url: 'https://api.site.example.com/retry' }, response: { status: 503, statusText: 'Service Unavailable', content: { size: 10 }, bodySize: 10 } }),
    makeEntry({ entry: { startedDateTime: iso(1300), time: 100 }, request: { url: 'https://api.site.example.com/retry' }, response: { status: 503, statusText: 'Service Unavailable', content: { size: 10 }, bodySize: 10 } }),
    makeEntry({ entry: { startedDateTime: iso(1400), time: 10 }, request: { url: 'https://api.site.example.com/aborted' }, response: { status: 0, statusText: '', content: { size: 0 }, bodySize: 0 } }),
    makeEntry({ entry: { startedDateTime: iso(1500), time: 30 }, request: { url: 'https://site.example.com/missing.png' }, response: { status: 404, statusText: 'Not Found', content: { size: 10 }, bodySize: 10 } }),
    // 7) Tracker third-party + oversized image
    makeEntry({
      entry: { startedDateTime: iso(1600), time: 80, _resourceType: 'image' },
      request: { url: 'https://www.google-analytics.com/collect.png' },
      response: { status: 200, headers: [{ name: 'Content-Type', value: 'image/png' }], content: { size: 400000, mimeType: 'image/png' }, bodySize: 400000 }
    })
  ];

  // Add N+1 API calls (6 distinct IDs)
  for (let id = 1; id <= 6; id++) {
    entries.push(makeEntry({
      entry: { startedDateTime: iso(2000 + id * 50), time: 40, _resourceType: 'xhr' },
      request: { url: `https://api.site.example.com/items/${id}` },
      response: { status: 200, headers: [{ name: 'Content-Type', value: 'application/json' }], content: { size: 300, mimeType: 'application/json' }, bodySize: 300 }
    }));
  }

  const parsed = HarParse.parseHarObject(wrapHar(entries), 'issues.har');
  const { findings } = HarAnalyze.analyzeHar(parsed);
  const ids = new Set(findings.map((f) => f.id));

  const expectedIds = [
    'server-errors',
    'client-errors',
    'failed-requests',
    'repeated-failures',
    'retry-storms',
    'redirect-chains',
    'redirect-loops',
    'http-to-https-redirect',
    'slow-requests',
    'high-ttfb',
    'slow-connection-setup',
    'large-payloads',
    'uncompressed-text',
    'oversized-images',
    'uncached-static-assets',
    'n-plus-one-api',
    'http1-queueing',
    'missing-security-headers',
    'mixed-content',
    'insecure-cookies',
    'cors-wildcard-credentials',
    'secrets-in-url',
    'auth-headers-present',
    'tracker-domains',
    'content-type-mismatch'
  ];

  for (const exp of expectedIds) {
    assert.ok(ids.has(exp), `Expected finding "${exp}" to be detected. Found: ${Array.from(ids).join(', ')}`);
  }
});

// ============================================================
// 3. SANITIZER CANARY TESTS (ZERO SECRET SURVIVAL)
// ============================================================
test('sanitizeHar removes all seeded canary secrets while keeping valid HAR structure and preserving original', () => {
  const canaries = {
    jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjYW5hcnlfOTk5In0.CANARY_SIG_XYZ12345',
    cookieVal: 'CANARY_SESSION_COOKIE_VALUE_777',
    setCookieVal: 'CANARY_SET_COOKIE_SECRET_888',
    apiKeyHeader: 'CANARY_HEADER_API_KEY_444',
    customHeaderVal: 'CANARY_TENANT_SECRET_555',
    queryToken: 'CANARY_QUERY_TOKEN_111',
    queryPass: 'CANARY_QUERY_PASSWORD_222',
    hashToken: 'CANARY_HASH_OAUTH_TOKEN_333',
    refererToken: 'CANARY_REFERER_SECRET_666',
    jsonPassword: 'CANARY_JSON_PASSWORD_999',
    formSecret: 'CANARY_FORM_SECRET_000',
    awsKey: 'AKIAIOSFODNN7CANARY1',
    ghToken: 'ghp_CANARYgithubToken1234567890abcd',
    slackToken: 'xoxb-1234567890-CANARYslackSecret',
    email: 'canary.user@secret-corp.example',
    ssn: '123-45-6789',
    luhnCard: '4532-0151-1283-0366', // valid Luhn test Visa
    base64Secret: 'CANARY_BASE64_JSON_PASSWORD_42',
    customLiteral: 'PROJECT_CODENAME_OBSIDIAN_99',
    serverIp: '198.51.100.77'
  };

  assert.ok(HarSanitize.luhnValid(canaries.luhnCard.replace(/-/g, '')), 'Test card must pass Luhn');

  const base64JsonResp = Buffer.from(JSON.stringify({
    ok: true,
    password: canaries.base64Secret,
    contact: canaries.email
  }), 'utf8').toString('base64');

  const originalHar = wrapHar([
    makeEntry({
      entry: { serverIPAddress: canaries.serverIp, connection: '9911' },
      request: {
        method: 'POST',
        url: `https://api.example.com/v1/login?token=${canaries.queryToken}&password=${canaries.queryPass}&safe=1#access_token=${canaries.hashToken}`,
        queryString: [
          { name: 'token', value: canaries.queryToken },
          { name: 'password', value: canaries.queryPass },
          { name: 'safe', value: '1' }
        ],
        headers: [
          { name: 'Authorization', value: 'Bearer ' + canaries.jwt },
          { name: 'Cookie', value: 'sid=' + canaries.cookieVal },
          { name: 'X-API-Key', value: canaries.apiKeyHeader },
          { name: 'X-Tenant-Secret', value: canaries.customHeaderVal },
          { name: 'Referer', value: `https://app.example.com/cb?code=${canaries.refererToken}` }
        ],
        cookies: [{ name: 'sid', value: canaries.cookieVal }],
        postData: {
          mimeType: 'application/json',
          text: JSON.stringify({
            user: canaries.email,
            password: canaries.jsonPassword,
            notes: `Key ${canaries.awsKey} and ${canaries.customLiteral}`
          })
        }
      },
      response: {
        status: 200,
        redirectURL: `https://app.example.com/done?token=${canaries.queryToken}`,
        headers: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Set-Cookie', value: `auth=${canaries.setCookieVal}; Secure; HttpOnly` }
        ],
        cookies: [{ name: 'auth', value: canaries.setCookieVal }],
        content: {
          size: 400,
          mimeType: 'application/json',
          text: JSON.stringify({
            jwt: canaries.jwt,
            gh: canaries.ghToken,
            slack: canaries.slackToken,
            ssn: canaries.ssn,
            card: canaries.luhnCard,
            email: canaries.email,
            project: canaries.customLiteral
          })
        }
      }
    }),
    makeEntry({
      request: {
        method: 'POST',
        url: 'https://api.example.com/v1/form',
        postData: {
          mimeType: 'application/x-www-form-urlencoded',
          text: `user=alice&secret=${canaries.formSecret}`,
          params: [{ name: 'secret', value: canaries.formSecret }]
        }
      },
      response: {
        status: 200,
        headers: [{ name: 'Content-Type', value: 'application/json' }],
        content: {
          size: 120,
          mimeType: 'application/json',
          encoding: 'base64',
          text: base64JsonResp
        }
      }
    })
  ]);

  const originalSnapshot = JSON.stringify(originalHar);

  const { sanitizedHar, report } = HarSanitize.sanitizeHar(originalHar, {
    customHeaders: ['X-Tenant-Secret'],
    customPatterns: [canaries.customLiteral]
  });

  // Original must not be mutated
  assert.equal(JSON.stringify(originalHar), originalSnapshot, 'Original HAR was mutated!');

  // Output must be valid HAR with preserved entry count
  assert.equal(sanitizedHar.log.entries.length, originalHar.log.entries.length);
  const sanitizedJson = JSON.stringify(sanitizedHar);
  assert.doesNotThrow(() => HarParse.parseHarText(sanitizedJson, 'sanitized.har'));

  // Decode base64 response to verify inner content was also scrubbed
  const resp2 = sanitizedHar.log.entries[1].response.content;
  const decodedResp2 = resp2.encoding === 'base64'
    ? Buffer.from(resp2.text, 'base64').toString('utf8')
    : resp2.text;

  // Verify ZERO canaries survive anywhere
  for (const [name, secret] of Object.entries(canaries)) {
    assert.equal(sanitizedJson.includes(secret), false, `Canary "${name}" survived in sanitized JSON!`);
    assert.equal(decodedResp2.includes(secret), false, `Canary "${name}" survived in decoded base64 response!`);
  }

  // Non-sensitive query param should still be preserved for debuggability
  assert.ok(sanitizedHar.log.entries[0].request.url.includes('safe=1'), 'Safe query param should remain intact');
  assert.ok(report.totalRedactions >= 15, `Expected >= 15 redactions, got ${report.totalRedactions}`);

  // Re-analyzing sanitized HAR should clear secrets-in-url and auth-headers-present
  const reparsed = HarParse.parseHarObject(sanitizedHar, 'sanitized.har');
  const reanalyzed = HarAnalyze.analyzeHar(reparsed);
  const reIds = new Set(reanalyzed.findings.map((f) => f.id));
  assert.equal(reIds.has('secrets-in-url'), false, 'secrets-in-url should clear after sanitization');
  assert.equal(reIds.has('auth-headers-present'), false, 'auth-headers-present should clear after sanitization');
});

test('sanitizeHar dropRequestBodies and dropResponseBodies replace bodies wholesale', () => {
  const har = wrapHar([
    makeEntry({
      request: {
        method: 'POST',
        url: 'https://api.example.com/data',
        postData: { mimeType: 'text/plain', text: 'ARBITRARY_PROPRIETARY_PAYLOAD_XYZ' }
      },
      response: {
        status: 200,
        content: { size: 50, mimeType: 'text/plain', text: 'ARBITRARY_RESPONSE_SECRET_ABC' }
      }
    })
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har, {
    dropRequestBodies: true,
    dropResponseBodies: true
  });
  const dump = JSON.stringify(sanitizedHar);
  assert.equal(dump.includes('ARBITRARY_PROPRIETARY_PAYLOAD_XYZ'), false);
  assert.equal(dump.includes('ARBITRARY_RESPONSE_SECRET_ABC'), false);
});

// ============================================================
// 4. EXPORT SUMMARY PRIVACY & FORMAT TESTS
// ============================================================
test('export summary strips query strings and never leaks headers, cookies, or bodies across md/txt/json', () => {
  const secretQuery = 'SUPER_SECRET_QUERY_98765';
  const secretHeader = 'SUPER_SECRET_HEADER_54321';
  const secretBody = 'SUPER_SECRET_BODY_11111';

  const har = wrapHar([
    makeEntry({
      entry: { time: 1500 },
      request: {
        method: 'POST',
        url: `https://api.example.com/checkout?token=${secretQuery}`,
        queryString: [{ name: 'token', value: secretQuery }],
        headers: [{ name: 'Authorization', value: 'Bearer ' + secretHeader }],
        postData: { mimeType: 'application/json', text: JSON.stringify({ note: secretBody }) }
      },
      response: {
        status: 500,
        statusText: 'Internal Server Error',
        headers: [{ name: 'Set-Cookie', value: 'sid=' + secretHeader }],
        content: { size: 120, mimeType: 'application/json', text: secretBody }
      }
    })
  ]);

  const parsed = HarParse.parseHarObject(har, 'checkout.har');
  const analysis = HarAnalyze.analyzeHar(parsed);

  for (const fmt of ['markdown', 'text', 'json']) {
    const out = HarExport.buildSummary(parsed, analysis, fmt);
    assert.ok(out.includes('https://api.example.com/checkout'), `Expected base URL in ${fmt} export`);
    assert.equal(out.includes(secretQuery), false, `Query secret leaked in ${fmt} export!`);
    assert.equal(out.includes(secretHeader), false, `Header secret leaked in ${fmt} export!`);
    assert.equal(out.includes(secretBody), false, `Body secret leaked in ${fmt} export!`);
    if (fmt === 'json') {
      const obj = JSON.parse(out);
      assert.equal(obj.metrics.totalRequests, 1);
      assert.ok(Array.isArray(obj.findings));
      assert.ok(Array.isArray(obj.recommendedNextSteps));
    }
  }
});

// ============================================================
// 5. SECURITY REGRESSION TESTS
// ============================================================
test('parseHarText and sanitizeHar strip __proto__/constructor/prototype keys and reject excessive nesting', () => {
  const maliciousJson = JSON.stringify({
    log: {
      version: '1.2',
      creator: { name: 'Test', version: '1.0' },
      entries: [
        {
          startedDateTime: '2026-06-01T12:00:00.000Z',
          time: 10,
          request: {
            method: 'POST',
            url: 'https://app.example.com/api',
            headers: [],
            queryString: [],
            cookies: [],
            postData: {
              mimeType: 'application/json',
              text: '{"__proto__":{"polluted":true},"constructor":{"bad":1},"token":"SECRET_XYZ"}'
            }
          },
          response: {
            status: 200,
            headers: [],
            cookies: [],
            content: { size: 2, mimeType: 'application/json', text: '{}' }
          }
        }
      ]
    }
  }).replace('"entries":[', '"__proto__":{"polluted":true},"entries":[');

  const parsed = HarParse.parseHarText(maliciousJson, 'proto.har');
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.raw, '__proto__'), false);
  assert.equal(({}).polluted, undefined);

  const rawWithOwnProto = JSON.parse(maliciousJson);
  const { sanitizedHar } = HarSanitize.sanitizeHar(rawWithOwnProto);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizedHar, '__proto__'), false);
  const bodyObj = JSON.parse(sanitizedHar.log.entries[0].request.postData.text);
  assert.equal(Object.prototype.hasOwnProperty.call(bodyObj, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(bodyObj, 'constructor'), false);
  assert.equal(bodyObj.token, '[REDACTED:secret]');
  assert.equal(({}).polluted, undefined);

  const deepJson = '{"a":'.repeat(150) + '1' + '}'.repeat(150);
  assert.throws(() => HarParse.parseHarText(deepJson, 'deep.har'), /nesting depth/i);
});

test('sanitizeHar scrubs base64-encoded image/svg+xml responses and base64 requests', () => {
  const svgSecret = 'alice@secret-svg.example';
  const reqSecret = 'REQ_B64_SECRET_999';
  const svgPayload = `<svg xmlns="http://www.w3.org/2000/svg"><text>${svgSecret}</text></svg>`;
  const reqPayload = JSON.stringify({ secret: reqSecret });

  const har = wrapHar([
    makeEntry({
      request: {
        method: 'POST',
        url: 'https://app.example.com/upload',
        postData: {
          mimeType: 'application/json',
          encoding: 'BASE64',
          text: Buffer.from(reqPayload, 'utf8').toString('base64')
        }
      },
      response: {
        status: 200,
        headers: [{ name: 'Content-Type', value: 'image/svg+xml; charset=utf-8' }],
        content: {
          size: svgPayload.length,
          mimeType: 'image/svg+xml; charset=utf-8',
          encoding: 'BASE64',
          text: Buffer.from(svgPayload, 'utf8').toString('base64')
        }
      }
    })
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har);
  const decodedReq = Buffer.from(sanitizedHar.log.entries[0].request.postData.text, 'base64').toString('utf8');
  const decodedSvg = Buffer.from(sanitizedHar.log.entries[0].response.content.text, 'base64').toString('utf8');
  assert.equal(decodedReq.includes(reqSecret), false);
  assert.equal(decodedSvg.includes(svgSecret), false);
  assert.ok(decodedSvg.includes('[REDACTED:email]'));
});

test('sanitizeHar scrubs compressed and IPv4-mapped IPv6 addresses without corrupting timestamps', () => {
  const har = wrapHar([
    makeEntry({
      request: {
        url: 'https://[2001:db8::1]:8443/health',
        postData: {
          mimeType: 'application/json',
          text: JSON.stringify({
            loopback: '::1',
            mapped: '::ffff:192.0.2.1',
            compressed: '2001:db8::1',
            timestamp: '2026-06-01T12:00:00Z'
          })
        }
      },
      response: {
        status: 200,
        content: { size: 10, mimeType: 'text/plain', text: 'ok' }
      }
    })
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har, { scrubIpAddresses: true });
  const req = sanitizedHar.log.entries[0].request;
  assert.equal(req.url.includes('2001:db8::1'), false);
  const body = JSON.parse(req.postData.text);
  assert.equal(body.loopback, '[REDACTED:ip]');
  assert.equal(body.mapped, '[REDACTED:ip]');
  assert.equal(body.compressed, '[REDACTED:ip]');
  assert.equal(body.timestamp, '2026-06-01T12:00:00Z');
});

test('sanitizeHar propagates forceRedactPrimitives into nested arrays and objects under sensitive keys', () => {
  const har = wrapHar([
    makeEntry({
      request: {
        method: 'POST',
        url: 'https://app.example.com/auth',
        postData: {
          mimeType: 'application/json',
          text: JSON.stringify({
            tokens: ['opaque_secret_value_1', 'opaque_secret_value_2'],
            credentials: {
              primary: 'opaque_nested_cred',
              code: 987654
            },
            safeList: ['public_value']
          })
        }
      }
    })
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har);
  const parsedBody = JSON.parse(sanitizedHar.log.entries[0].request.postData.text);
  assert.deepEqual(parsedBody.tokens, ['[REDACTED:secret]', '[REDACTED:secret]']);
  assert.equal(parsedBody.credentials.primary, '[REDACTED:secret]');
  assert.equal(parsedBody.credentials.code, '[REDACTED:secret]');
  assert.deepEqual(parsedBody.safeList, ['public_value']);
});

test('sanitizeHar re-encodes scrubbed URL and form-urlencoded values containing %26 and %3D', () => {
  const har = wrapHar([
    makeEntry({
      request: {
        method: 'POST',
        url: 'https://app.example.com/search?note=alice%40example.com%26admin%3D1&safe=ok',
        postData: {
          mimeType: 'application/x-www-form-urlencoded',
          text: 'note=bob%40example.com%26role%3Dsuper&safe=1'
        }
      }
    })
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har);
  const scrubbedUrl = sanitizedHar.log.entries[0].request.url;
  const parsedUrl = new URL(scrubbedUrl);
  assert.equal(parsedUrl.searchParams.get('admin'), null, 'Injected %26admin=1 must remain inside note param');
  assert.equal(parsedUrl.searchParams.get('safe'), 'ok');
  assert.ok(parsedUrl.searchParams.get('note').includes('[REDACTED:email]'));
  assert.equal(scrubbedUrl.includes('alice@example.com'), false);

  const scrubbedForm = new URLSearchParams(sanitizedHar.log.entries[0].request.postData.text);
  assert.equal(scrubbedForm.get('role'), null, 'Injected %26role=super must remain inside form note param');
  assert.equal(scrubbedForm.get('safe'), '1');
  assert.ok(scrubbedForm.get('note').includes('[REDACTED:email]'));
});

test('sanitizeHar scans unclosed PEM private key headers in linear time and redacts valid PEM blocks', () => {
  const unclosedPem = '-----BEGIN RSA PRIVATE KEY-----\n' + 'A'.repeat(200000);
  const validPem = '-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8=\n-----END PRIVATE KEY-----';
  const har = wrapHar([
    makeEntry({
      response: {
        status: 200,
        content: { size: unclosedPem.length, mimeType: 'text/plain', text: unclosedPem }
      }
    }),
    makeEntry({
      response: {
        status: 200,
        content: { size: validPem.length, mimeType: 'text/plain', text: validPem }
      }
    })
  ]);

  const t0 = Date.now();
  const { sanitizedHar } = HarSanitize.sanitizeHar(har);
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 200, `Unclosed PEM scan took ${elapsed}ms (expected < 200ms)`);
  assert.equal(sanitizedHar.log.entries[1].response.content.text, '[REDACTED:private-key]');
});

test('export summary neutralizes Markdown injection and sanitizes download filenames', () => {
  const evilName = '../../evil/`title`\n# Injected\n[phish](https://evil.test)<script>alert(1)</script>.har';
  const har = wrapHar([
    makeEntry({
      request: {
        method: 'GET',
        url: 'https://api.example.com/path?x=1'
      },
      response: { status: 500, statusText: 'Err' }
    })
  ]);

  const parsed = HarParse.parseHarObject(har, evilName);
  const analysis = HarAnalyze.analyzeHar(parsed);
  const md = HarExport.buildSummary(parsed, analysis, 'markdown');

  assert.equal(md.includes('<script>'), false);
  assert.equal(md.includes('[phish]'), false);
  assert.equal(/^# Injected/m.test(md), false);
  assert.ok(md.split('\n')[0].startsWith('# HAR Analysis Summary — '));
  assert.ok(md.includes('&lt;script&gt;'));

  const safeSanName = HarSanitize.makeSanitizedFileName('../../evil/..\\..\\test?foo.har');
  assert.equal(safeSanName.includes('/'), false);
  assert.equal(safeSanName.includes('\\'), false);
  assert.equal(safeSanName.includes('..'), false);
  assert.equal(safeSanName, 'test_foo.sanitized.har');

  const safeSumName = HarExport.makeSummaryFileName('../../evil/.hidden.har', 'markdown');
  assert.equal(safeSumName.includes('/'), false);
  assert.equal(safeSumName.startsWith('.'), false);
  assert.equal(safeSumName, 'hidden.summary.md');
});

test('analyzeHar sorts high severity findings before medium, low, and info', () => {
  const har = wrapHar([
    makeEntry({
      request: { method: 'GET', url: 'http://example.com/a' },
      response: { status: 301, redirectURL: 'https://example.com/a' }
    }),
    makeEntry({
      request: { method: 'GET', url: 'https://example.com/fail' },
      response: { status: 500, statusText: 'Internal Server Error' }
    }),
    makeEntry({
      request: { method: 'GET', url: 'https://example.com/ok' },
      response: { status: 200, headers: [{ name: 'Cache-Control', value: 'no-store' }] }
    })
  ]);
  const analysis = HarAnalyze.analyzeHar(HarParse.parseHarObject(har, 'sort.har'));
  const order = { high: 0, medium: 1, low: 2, info: 3 };
  assert.ok(analysis.findings.some((f) => f.severity === 'high'));
  for (let i = 1; i < analysis.findings.length; i++) {
    assert.ok(
      order[analysis.findings[i - 1].severity] <= order[analysis.findings[i].severity],
      `Expected ${analysis.findings[i - 1].severity} before ${analysis.findings[i].severity}`
    );
  }
});

test('parseHarObject skips null entries in queryString and ignores missing timestamps for burst rules', () => {
  const entries = Array.from({ length: 6 }, (_, i) => ({
    startedDateTime: '',
    time: 10,
    request: {
      method: 'GET',
      url: 'https://api.example.com/poll',
      queryString: i === 0 ? [null, { name: 'a', value: '1' }] : []
    },
    response: { status: 500, headers: [], content: { size: 0, mimeType: 'text/plain' } }
  }));
  const parsed = HarParse.parseHarObject(wrapHar(entries), 'null-qs.har');
  assert.deepEqual(parsed.entries[0].queryParams, [{ name: 'a', value: '1' }]);
  const analysis = HarAnalyze.analyzeHar(parsed);
  assert.equal(analysis.findings.some((f) => f.id === 'polling-burst-pattern'), false);
  assert.equal(analysis.findings.some((f) => f.id === 'retry-storms'), false);
});

test('sanitizeHar scrubs _webSocketMessages, camelCase keys, and case-insensitive custom patterns', () => {
  const har = wrapHar([
    Object.assign(
      makeEntry({
        request: {
          method: 'GET',
          url: 'https://api.example.com/ws?csrfToken=CSRFCANARY123&userPassword=PWDCANARY456'
        },
        response: {
          status: 101,
          headers: [{ name: 'Content-Type', value: 'application/json' }],
          content: {
            size: 100,
            mimeType: 'application/json',
            text: JSON.stringify({ webhook_secret: 'WHCANARY789', note: 'INTERNAL-CORP.EXAMPLE.COM' })
          }
        }
      }),
      {
        _webSocketMessages: [
          { type: 'send', time: 1, opcode: 1, data: '{"token":"WSCANARY999"}' }
        ]
      }
    )
  ]);

  const { sanitizedHar } = HarSanitize.sanitizeHar(har, {
    customPatterns: 'internal-corp.example.com'
  });
  const dump = JSON.stringify(sanitizedHar);
  assert.equal(dump.includes('CSRFCANARY123'), false);
  assert.equal(dump.includes('PWDCANARY456'), false);
  assert.equal(dump.includes('WHCANARY789'), false);
  assert.equal(dump.includes('WSCANARY999'), false);
  assert.equal(dump.includes('INTERNAL-CORP.EXAMPLE.COM'), false);
});

test('sanitizeHar respects typedTokens:false for _webSocketMessages and skips already-redacted values', () => {
  const har = wrapHar([
    Object.assign(makeEntry({
      request: { method: 'GET', url: 'https://example.com/ws' },
      response: { status: 101, headers: [], content: { size: 0, mimeType: 'text/plain', text: '' } }
    }), {
      _webSocketMessages: [
        { type: 'send', time: 1, opcode: 1, data: 'secret-ws-payload' },
        { type: 'receive', time: 2, opcode: 1, data: '[REDACTED]' }
      ]
    })
  ]);
  const { sanitizedHar, report } = HarSanitize.sanitizeHar(har, {
    dropResponseBodies: true,
    typedTokens: false
  });
  assert.equal(sanitizedHar.log.entries[0]._webSocketMessages[0].data, '[REDACTED]');
  assert.equal(sanitizedHar.log.entries[0]._webSocketMessages[1].data, '[REDACTED]');
  assert.equal(report.countsByCategory.responseBodies, 1);
});

test('sanitizeHar gates Cookie and Set-Cookie headers on redactCookies rather than redactAuthHeaders', () => {
  const makeCookieHar = () => wrapHar([
    makeEntry({
      request: {
        method: 'GET',
        url: 'https://example.com/api',
        headers: [
          { name: 'X-Api-Key', value: 'auth-secret' },
          { name: 'Cookie', value: 'sid=cookie-secret' }
        ]
      },
      response: {
        status: 200,
        headers: [{ name: 'Set-Cookie', value: 'sid=set-cookie-secret; HttpOnly' }],
        content: { size: 0, mimeType: 'text/plain', text: '' }
      }
    })
  ]);

  const cookiesOnly = HarSanitize.sanitizeHar(makeCookieHar(), {
    redactAuthHeaders: false,
    redactCookies: true
  }).sanitizedHar;
  const dump1 = JSON.stringify(cookiesOnly);
  assert.equal(dump1.includes('cookie-secret'), false);
  assert.equal(dump1.includes('set-cookie-secret'), false);
  assert.equal(dump1.includes('auth-secret'), true);

  const authOnly = HarSanitize.sanitizeHar(makeCookieHar(), {
    redactAuthHeaders: true,
    redactCookies: false
  }).sanitizedHar;
  const dump2 = JSON.stringify(authOnly);
  assert.equal(dump2.includes('auth-secret'), false);
  assert.equal(dump2.includes('cookie-secret'), true);
  assert.equal(dump2.includes('set-cookie-secret'), true);
});
