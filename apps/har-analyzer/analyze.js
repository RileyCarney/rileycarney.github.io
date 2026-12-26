/* ============================================================
   analyze.js — Web-analyst rule engine & metrics calculator for HARs
   Works in both browser (window.HarAnalyze) and Node.js (module.exports)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./har-parse.js'));
  } else {
    root.HarAnalyze = factory(root.HarParse);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (HarParse) {
  'use strict';

  var DEFAULT_THRESHOLDS = {
    slowRequestMs: 1000,
    verySlowRequestMs: 3000,
    highTtfbMs: 600,
    highDnsMs: 150,
    highConnectMs: 300,
    highSslMs: 300,
    highBlockedMs: 250,
    largePayloadBytes: 1024 * 1024,      // 1 MB
    oversizedImageBytes: 300 * 1024,     // 300 KB
    minCompressibleBytes: 1024,          // 1 KB
    heavyPageBytes: 3 * 1024 * 1024,     // 3 MB
    highRequestCount: 100,
    manyHostsCount: 12,
    shortStaticCacheSeconds: 86400,      // 24 hours
    redirectChainMinHops: 3,             // > 2 hops
    pollingMinCount: 4,
    nPlusOneMinCount: 6,
    nPlusOneWindowMs: 10000,
    retryStormMinCount: 3,
    retryStormWindowMs: 15000,
    serialChainMinLength: 5,
    thirdPartyShareThreshold: 0.4
  };

  var TRACKER_DOMAINS = new Set([
    'google-analytics.com', 'googletagmanager.com', 'doubleclick.net',
    'googlesyndication.com', 'googleadservices.com', 'adservice.google.com',
    'facebook.net', 'facebook.com', 'fbcdn.net', 'ads-twitter.com',
    'analytics.twitter.com', 'bat.bing.com', 'clarity.ms', 'hotjar.com',
    'segment.io', 'segment.com', 'mixpanel.com', 'amplitude.com',
    'fullstory.com', 'heap.io', 'heapanalytics.com', 'newrelic.com',
    'nr-data.net', 'datadoghq.com', 'browser-intake-datadoghq.com',
    'sentry.io', 'criteo.com', 'taboola.com', 'outbrain.com',
    'quantserve.com', 'scorecardresearch.com', 'hubspot.com',
    'hs-scripts.com', 'hs-analytics.net', 'intercom.io', 'optimizely.com',
    'snap.licdn.com', 'px.ads.linkedin.com', 'tiktok.com', 'analytics.tiktok.com',
    'pinterest.com', 'ct.pinterest.com', 'adnxs.com', 'rubiconproject.com',
    'pubmatic.com', 'openx.net', 'amazon-adsystem.com', 'branch.io', 'app.link'
  ]);

  var SENSITIVE_QUERY_KEYS = /^(?:token|access_?token|refresh_?token|id_?token|auth|auth_?token|key|api_?key|apikey|secret|client_?secret|password|passwd|pwd|sig|signature|code|session|session_?id|sid|jwt|bearer|credential|private_?key|sas|x-amz-signature|x-amz-credential|x-amz-security-token|ssn|credit_?card)$/i;

  var AUTH_HEADER_PATTERN = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|apikey|x-auth-.*|x-csrf-.*|x-xsrf-.*|x-access-token|x-session-.*|x-amz-security-token|x-goog-api-key)$/i;

  var COMPRESSIBLE_MIME_RE = /^(?:text\/|application\/(?:javascript|x-javascript|ecmascript|json|xml|xhtml\+xml|wasm|rss\+xml|atom\+xml)|image\/svg\+xml)/i;

  var STATIC_TYPES = new Set(['script', 'stylesheet', 'image', 'font']);

  var SEVERITY_ORDER = { high: 0, medium: 1, low: 2, info: 3 };

  function isTrackerHost(hostname) {
    if (!hostname) return false;
    var h = hostname.toLowerCase();
    if (TRACKER_DOMAINS.has(h)) return true;
    var apex = HarParse.getApexDomain(h);
    if (TRACKER_DOMAINS.has(apex)) return true;
    // Check 3-part suffixes like bam.nr-data.net
    var parts = h.split('.');
    if (parts.length >= 3) {
      var lastThree = parts.slice(-3).join('.');
      if (TRACKER_DOMAINS.has(lastThree)) return true;
    }
    return false;
  }

  function percentile(sortedNums, p) {
    if (!sortedNums.length) return 0;
    var idx = Math.ceil((p / 100) * sortedNums.length) - 1;
    if (idx < 0) idx = 0;
    if (idx >= sortedNums.length) idx = sortedNums.length - 1;
    return sortedNums[idx];
  }

  function uniqueIndices(entries) {
    var seen = new Set();
    var out = [];
    for (var i = 0; i < entries.length; i++) {
      var id = typeof entries[i] === 'number' ? entries[i] : entries[i].index;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function uniqueExamples(entries, limit) {
    var seen = new Set();
    var out = [];
    var max = limit || 5;
    for (var i = 0; i < entries.length && out.length < max; i++) {
      var e = entries[i];
      var label = (e.method ? e.method + ' ' : '') + (e.urlNoQuery || e.url || '(unknown)');
      if (!seen.has(label)) {
        seen.add(label);
        out.push(label);
      }
    }
    return out;
  }

  function normalizeApiPath(pathname) {
    if (!pathname) return '/';
    return pathname
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:uuid')
      .replace(/\/[0-9a-f]{24,}(?=\/|$)/gi, '/:hexid')
      .replace(/\/\d+(?=\/|$)/g, '/:id');
  }

  function parseMaxAge(cacheControl) {
    if (!cacheControl) return null;
    var m = /max-age\s*=\s*(\d+)/i.exec(cacheControl);
    return m ? parseInt(m[1], 10) : null;
  }

  function resolveRedirectTarget(fromUrl, location) {
    if (!location) return '';
    try {
      return new URL(location, fromUrl).href;
    } catch (_) {
      return location;
    }
  }

  // ============================================================
  // RULE REGISTRY
  // Each rule: (entries, pages, meta, thresholds, ctx) => Finding[]
  // ============================================================

  var RULES = [
    // ----------------------------------------------------------
    // 1. ERRORS
    // ----------------------------------------------------------
    function checkServerErrors(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.errors5xx : entries.filter(function (e) { return e.status >= 500 && e.status < 600; });
      if (!hits.length) return [];
      var codes = {};
      hits.forEach(function (e) { codes[e.status] = (codes[e.status] || 0) + 1; });
      var codeSummary = Object.keys(codes).map(function (c) { return c + ' (' + codes[c] + ')'; }).join(', ');
      return [{
        id: 'server-errors',
        category: 'Errors',
        severity: 'high',
        title: hits.length + ' server error response' + (hits.length === 1 ? '' : 's') + ' (5xx)',
        explanation: 'Server-side failures detected across status codes: ' + codeSummary + '. These indicate backend exceptions, upstream gateway timeouts, or service unavailability.',
        recommendation: 'Inspect backend application logs and reverse-proxy/gateway timeouts corresponding to the failing endpoints and timestamps.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkClientErrors(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.errors4xx : entries.filter(function (e) { return e.status >= 400 && e.status < 500; });
      if (!hits.length) return [];
      var codes = {};
      var hasDocError = false;
      hits.forEach(function (e) {
        codes[e.status] = (codes[e.status] || 0) + 1;
        if (e.resourceType === 'document') hasDocError = true;
      });
      var codeSummary = Object.keys(codes).map(function (c) { return c + ' (' + codes[c] + ')'; }).join(', ');
      var ratio = entries.length ? hits.length / entries.length : 0;
      var severity = (hasDocError || ratio > 0.1 || hits.some(function (e) { return e.status === 401 || e.status === 403 || e.status === 429; }))
        ? 'high'
        : 'medium';
      return [{
        id: 'client-errors',
        category: 'Errors',
        severity: severity,
        title: hits.length + ' client error response' + (hits.length === 1 ? '' : 's') + ' (4xx)',
        explanation: 'Client error status codes encountered: ' + codeSummary + '. Common causes include missing assets (404), expired sessions/permissions (401/403), invalid payloads (400/422), or rate limiting (429).',
        recommendation: 'Verify auth/session tokens for 401/403, fix broken links or bundle paths for 404, and implement backoff for 429 responses.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkFailedRequests(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.failed : entries.filter(function (e) { return e.status === 0 || Boolean(e.errorText); });
      if (!hits.length) return [];
      return [{
        id: 'failed-requests',
        category: 'Errors',
        severity: 'high',
        title: hits.length + ' failed, blocked, or aborted request' + (hits.length === 1 ? '' : 's'),
        explanation: 'Requests completed with HTTP status 0 or a network error, indicating DNS failure, TCP/TLS reset, CORS/CSP/ad-blocker blocking, or client cancellation.',
        recommendation: 'Check browser console/security policies (CORS/CSP), TLS certificates, and whether navigation or timeouts aborted in-flight requests.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkRepeatedFailures(entries, pages, meta, thresholds, ctx) {
      var source = (ctx && ctx.buckets) ? ctx.buckets.errorOrFailed : entries;
      var byUrl = new Map();
      for (var i = 0; i < source.length; i++) {
        var e = source[i];
        if (e.status === 0 || e.status >= 400) {
          var key = e.method + ' ' + e.urlNoQuery;
          if (!byUrl.has(key)) byUrl.set(key, []);
          byUrl.get(key).push(e);
        }
      }
      var repeated = [];
      var distinctUrls = 0;
      byUrl.forEach(function (list) {
        if (list.length >= 2) {
          distinctUrls++;
          for (var j = 0; j < list.length; j++) repeated.push(list[j]);
        }
      });
      if (!repeated.length) return [];
      return [{
        id: 'repeated-failures',
        category: 'Errors',
        severity: 'high',
        title: 'Repeated failures to ' + distinctUrls + ' endpoint' + (distinctUrls === 1 ? '' : 's'),
        explanation: repeated.length + ' total failed requests hit the same endpoint(s) multiple times without succeeding, indicating persistent failures or unthrottled client retries.',
        recommendation: 'Fix the underlying failing endpoint and ensure client retry logic uses bounded exponential backoff with jitter.',
        entryIndices: uniqueIndices(repeated),
        count: repeated.length,
        examples: uniqueExamples(repeated, 5)
      }];
    },

    // ----------------------------------------------------------
    // 2. REDIRECTS
    // ----------------------------------------------------------
    function checkRedirects(entries, pages, meta, thresholds, ctx) {
      var findings = [];
      var redirects = (ctx && ctx.buckets) ? ctx.buckets.redirects : entries.filter(function (e) {
        return e.status >= 300 && e.status < 400 && e.status !== 304 && e.redirectURL;
      });
      if (!redirects.length) return findings;

      // Map source URL -> first redirect entry index for chain tracing
      var byUrl = new Map();
      for (var i = 0; i < redirects.length; i++) {
        var r = redirects[i];
        if (!byUrl.has(r.url)) byUrl.set(r.url, r);
      }

      var longChainEntries = [];
      var loopEntries = [];
      var seenChainStart = new Set();

      for (var j = 0; j < redirects.length; j++) {
        var start = redirects[j];
        if (seenChainStart.has(start.url)) continue;

        var chain = [start];
        var visited = new Set([start.url]);
        var cur = start;
        var isLoop = false;

        while (cur && cur.redirectURL && chain.length <= 20) {
          var nextUrl = resolveRedirectTarget(cur.url, cur.redirectURL);
          if (visited.has(nextUrl)) {
            isLoop = true;
            break;
          }
          visited.add(nextUrl);
          var nextEntry = byUrl.get(nextUrl);
          if (!nextEntry) break;
          chain.push(nextEntry);
          seenChainStart.add(nextEntry.url);
          cur = nextEntry;
        }

        if (isLoop) {
          chain.forEach(function (c) { loopEntries.push(c); });
        } else if (chain.length >= thresholds.redirectChainMinHops) {
          chain.forEach(function (c) { longChainEntries.push(c); });
        }
      }

      if (loopEntries.length) {
        var uniqueLoopIds = uniqueIndices(loopEntries);
        findings.push({
          id: 'redirect-loops',
          category: 'Redirects',
          severity: 'high',
          title: 'Redirect loop detected (' + uniqueLoopIds.length + ' hops)',
          explanation: 'A circular redirect sequence points back to an already-visited URL, causing ERR_TOO_MANY_REDIRECTS or authentication bounce loops.',
          recommendation: 'Inspect proxy/CDN rules, trailing-slash canonicalization, and SSO/session cookie conditions causing the redirect cycle.',
          entryIndices: uniqueLoopIds,
          count: uniqueLoopIds.length,
          examples: uniqueExamples(loopEntries, 5)
        });
      }

      if (longChainEntries.length) {
        var uniqueChainIds = uniqueIndices(longChainEntries);
        findings.push({
          id: 'redirect-chains',
          category: 'Redirects',
          severity: 'medium',
          title: 'Multi-hop redirect chain (' + uniqueChainIds.length + ' redirect entries)',
          explanation: 'Chains of ' + thresholds.redirectChainMinHops + '+ redirects add serial network round-trips before the browser can fetch the final resource.',
          recommendation: 'Collapse intermediate hops (e.g., HTTP → apex → www → trailing slash) into a single direct redirect to the canonical URL.',
          entryIndices: uniqueChainIds,
          count: uniqueChainIds.length,
          examples: uniqueExamples(longChainEntries, 5)
        });
      }

      // HTTP -> HTTPS redirects
      var httpUpgrades = redirects.filter(function (e) {
        var target = resolveRedirectTarget(e.url, e.redirectURL);
        return e.protocol === 'http:' && target.indexOf('https://') === 0;
      });
      if (httpUpgrades.length) {
        findings.push({
          id: 'http-to-https-redirect',
          category: 'Redirects',
          severity: 'low',
          title: httpUpgrades.length + ' HTTP → HTTPS upgrade redirect' + (httpUpgrades.length === 1 ? '' : 's'),
          explanation: 'Initial requests were sent over plaintext HTTP before being redirected to HTTPS, adding an unnecessary round-trip and brief exposure.',
          recommendation: 'Update hardcoded links to https:// and enable HSTS (with preload where appropriate) so browsers upgrade automatically.',
          entryIndices: uniqueIndices(httpUpgrades),
          count: httpUpgrades.length,
          examples: uniqueExamples(httpUpgrades, 5)
        });
      }

      // 301/302 on non-GET (POST/PUT/DELETE) where 307/308 is safer
      var postRedirects = redirects.filter(function (e) {
        return (e.status === 301 || e.status === 302) && e.method !== 'GET' && e.method !== 'HEAD';
      });
      if (postRedirects.length) {
        findings.push({
          id: 'redirect-method-downgrade',
          category: 'Redirects',
          severity: 'low',
          title: postRedirects.length + ' 301/302 redirect' + (postRedirects.length === 1 ? '' : 's') + ' on ' + postRedirects[0].method + ' requests',
          explanation: 'HTTP 301/302 redirects on non-GET requests can cause browsers to rewrite the method to GET and drop the request body.',
          recommendation: 'Use 307 (temporary) or 308 (permanent) if the HTTP method and payload should be preserved, or 303 for intentional Post/Redirect/Get.',
          entryIndices: uniqueIndices(postRedirects),
          count: postRedirects.length,
          examples: uniqueExamples(postRedirects, 5)
        });
      }

      return findings;
    },

    // ----------------------------------------------------------
    // 3. PERFORMANCE
    // ----------------------------------------------------------
    function checkSlowRequests(entries, pages, meta, thresholds, ctx) {
      var cutoff = thresholds.slowRequestMs;
      var hits = (ctx && ctx.buckets) ? ctx.buckets.slowRequests.slice() : entries.filter(function (e) { return e.time >= cutoff; });
      if (!hits.length) return [];
      var hasVerySlow = hits.some(function (e) { return e.time >= thresholds.verySlowRequestMs; });
      hits.sort(function (a, b) { return b.time - a.time; });
      return [{
        id: 'slow-requests',
        category: 'Performance',
        severity: hasVerySlow ? 'high' : 'medium',
        title: hits.length + ' slow request' + (hits.length === 1 ? '' : 's') + ' (> ' + HarParse.formatMs(cutoff) + ')',
        explanation: 'Slowest request took ' + HarParse.formatMs(hits[0].time) + ' (capture p95 is ' + HarParse.formatMs(ctx.p95Ms) + '). Long-running requests stall page rendering and API responsiveness.',
        recommendation: 'Break down the slowest requests by timing phase (Wait/TTFB vs Receive vs Blocked) in the Requests tab to isolate backend vs payload bottlenecks.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkHighTtfb(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.highTtfb.slice() : entries.filter(function (e) { return e.timings.wait >= thresholds.highTtfbMs; });
      if (!hits.length) return [];
      hits.sort(function (a, b) { return b.timings.wait - a.timings.wait; });
      return [{
        id: 'high-ttfb',
        category: 'Performance',
        severity: hits[0].timings.wait >= 2000 ? 'high' : 'medium',
        title: hits.length + ' request' + (hits.length === 1 ? '' : 's') + ' with high TTFB / Wait (> ' + HarParse.formatMs(thresholds.highTtfbMs) + ')',
        explanation: 'Peak Time-To-First-Byte (Wait) reached ' + HarParse.formatMs(hits[0].timings.wait) + '. High wait time points to slow server processing, database queries, cold starts, or uncached origin hits.',
        recommendation: 'Profile backend queries/compute on these endpoints, add server-side or CDN edge caching, and check Server-Timing headers if available.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkConnectionOverhead(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.connectionOverhead : entries.filter(function (e) {
        return e.timings.dns >= thresholds.highDnsMs ||
               e.timings.connect >= thresholds.highConnectMs ||
               e.timings.ssl >= thresholds.highSslMs;
      });
      if (!hits.length) return [];
      var maxDns = 0, maxConn = 0, maxSsl = 0;
      hits.forEach(function (e) {
        if (e.timings.dns > maxDns) maxDns = e.timings.dns;
        if (e.timings.connect > maxConn) maxConn = e.timings.connect;
        if (e.timings.ssl > maxSsl) maxSsl = e.timings.ssl;
      });
      return [{
        id: 'slow-connection-setup',
        category: 'Performance',
        severity: 'low',
        title: hits.length + ' request' + (hits.length === 1 ? '' : 's') + ' with slow DNS/TCP/TLS setup',
        explanation: 'Connection establishment overhead exceeded thresholds (max DNS: ' + HarParse.formatMs(maxDns) + ', Connect: ' + HarParse.formatMs(maxConn) + ', TLS: ' + HarParse.formatMs(maxSsl) + ').',
        recommendation: 'Add <link rel="preconnect"> for critical third-party origins, enable TLS 1.3 / HTTP/2/3 connection reuse, and consolidate hostnames.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkLargePayloads(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.largePayloads.slice() : entries.filter(function (e) {
        return Math.max(e.transferSize, e.contentSize) >= thresholds.largePayloadBytes;
      });
      if (!hits.length) return [];
      hits.sort(function (a, b) { return Math.max(b.transferSize, b.contentSize) - Math.max(a.transferSize, a.contentSize); });
      return [{
        id: 'large-payloads',
        category: 'Performance',
        severity: 'medium',
        title: hits.length + ' large payload' + (hits.length === 1 ? '' : 's') + ' (> ' + HarParse.formatBytes(thresholds.largePayloadBytes) + ')',
        explanation: 'Largest payload is ' + HarParse.formatBytes(Math.max(hits[0].transferSize, hits[0].contentSize)) + '. Heavy responses consume bandwidth and main-thread parse/decode time.',
        recommendation: 'Code-split JS bundles, paginate large JSON APIs, compress media assets, and lazy-load below-the-fold content.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkUncompressedText(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.uncompressedText : entries.filter(function (e) {
        if (e.status < 200 || e.status >= 300 || e.status === 204) return false;
        if (e.isCompressed) return false;
        if (!COMPRESSIBLE_MIME_RE.test(e.mimeType)) return false;
        return Math.max(e.transferSize, e.contentSize) >= thresholds.minCompressibleBytes;
      });
      if (!hits.length) return [];
      var totalUncompressed = hits.reduce(function (s, e) { return s + Math.max(e.contentSize, e.transferSize); }, 0);
      return [{
        id: 'uncompressed-text',
        category: 'Performance',
        severity: totalUncompressed > 100 * 1024 ? 'medium' : 'low',
        title: hits.length + ' uncompressed text response' + (hits.length === 1 ? '' : 's') + ' (' + HarParse.formatBytes(totalUncompressed) + ')',
        explanation: 'Text-based assets (HTML, JS, CSS, JSON, SVG) were served without gzip/Brotli/zstd Content-Encoding, typically wasting 60–80% of transfer bytes.',
        recommendation: 'Enable Brotli (br) or gzip compression at your CDN or web server for compressible MIME types.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkOversizedImages(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.oversizedImages.slice() : entries.filter(function (e) {
        return e.resourceType === 'image' && Math.max(e.transferSize, e.contentSize) >= thresholds.oversizedImageBytes;
      });
      if (!hits.length) return [];
      hits.sort(function (a, b) { return b.transferSize - a.transferSize; });
      return [{
        id: 'oversized-images',
        category: 'Performance',
        severity: 'low',
        title: hits.length + ' oversized image' + (hits.length === 1 ? '' : 's') + ' (> ' + HarParse.formatBytes(thresholds.oversizedImageBytes) + ')',
        explanation: 'Largest image transferred ' + HarParse.formatBytes(Math.max(hits[0].transferSize, hits[0].contentSize)) + '. Unoptimized images delay LCP and waste mobile bandwidth.',
        recommendation: 'Convert to WebP/AVIF, serve responsive srcset sizes matching display dimensions, and lazy-load offscreen images.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkPageWeightAndCount(entries, pages, meta, thresholds, ctx) {
      var findings = [];
      if (ctx.totalTransferBytes >= thresholds.heavyPageBytes) {
        findings.push({
          id: 'heavy-page-weight',
          category: 'Performance',
          severity: ctx.totalTransferBytes >= 8 * 1024 * 1024 ? 'high' : 'medium',
          title: 'Heavy total transfer weight (' + HarParse.formatBytes(ctx.totalTransferBytes) + ')',
          explanation: 'Total transferred data across ' + entries.length + ' requests exceeds the ' + HarParse.formatBytes(thresholds.heavyPageBytes) + ' budget.',
          recommendation: 'Audit the largest resource types and third-party scripts in the Overview tab to trim unused JS, media, and fonts.',
          entryIndices: [],
          count: entries.length,
          examples: uniqueExamples(entries.slice().sort(function (a, b) { return b.transferSize - a.transferSize; }), 3)
        });
      }
      if (entries.length >= thresholds.highRequestCount) {
        findings.push({
          id: 'high-request-count',
          category: 'Performance',
          severity: entries.length >= 250 ? 'medium' : 'low',
          title: 'High total request volume (' + entries.length + ' requests)',
          explanation: 'Excessive HTTP requests increase scheduling overhead, TLS/TCP contention, and third-party main-thread work.',
          recommendation: 'Bundle small modules, remove redundant API calls, defer non-critical scripts, and audit third-party tags.',
          entryIndices: [],
          count: entries.length,
          examples: []
        });
      }
      return findings;
    },

    // ----------------------------------------------------------
    // 4. CACHING
    // ----------------------------------------------------------
    function checkStaticCaching(entries, pages, meta, thresholds) {
      var uncached = [];
      var shortCache = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!STATIC_TYPES.has(e.resourceType) || e.status !== 200) continue;
        var cc = HarParse.getHeader(e.resHeaderMap, 'cache-control').toLowerCase();
        var expires = HarParse.getHeader(e.resHeaderMap, 'expires');
        if (!cc && !expires) {
          uncached.push(e);
        } else if (/\b(no-store|no-cache|max-age=0)\b/.test(cc)) {
          uncached.push(e);
        } else {
          var maxAge = parseMaxAge(cc);
          if (maxAge !== null && maxAge < thresholds.shortStaticCacheSeconds) {
            shortCache.push(e);
          }
        }
      }
      var findings = [];
      if (uncached.length) {
        findings.push({
          id: 'uncached-static-assets',
          category: 'Caching',
          severity: uncached.length >= 5 ? 'medium' : 'low',
          title: uncached.length + ' static asset' + (uncached.length === 1 ? '' : 's') + ' missing or disabling cache',
          explanation: 'Static resources (JS, CSS, images, fonts) lack Cache-Control/Expires or specify no-store/no-cache/max-age=0, forcing re-downloads on repeat visits.',
          recommendation: 'Use content-hashed filenames with Cache-Control: public, max-age=31536000, immutable for static bundles and media.',
          entryIndices: uniqueIndices(uncached),
          count: uncached.length,
          examples: uniqueExamples(uncached, 5)
        });
      }
      if (shortCache.length) {
        findings.push({
          id: 'short-static-cache',
          category: 'Caching',
          severity: 'low',
          title: shortCache.length + ' static asset' + (shortCache.length === 1 ? '' : 's') + ' with short max-age (< 24h)',
          explanation: 'Static files specify a short Cache-Control max-age, causing frequent revalidation or re-fetching for returning users.',
          recommendation: 'Increase max-age for fingerprinted static assets to at least 7–365 days.',
          entryIndices: uniqueIndices(shortCache),
          count: shortCache.length,
          examples: uniqueExamples(shortCache, 5)
        });
      }
      return findings;
    },

    function checkMissingValidators(entries) {
      var hits = entries.filter(function (e) {
        if (e.status !== 200) return false;
        if (!STATIC_TYPES.has(e.resourceType) && e.resourceType !== 'document') return false;
        var cc = HarParse.getHeader(e.resHeaderMap, 'cache-control').toLowerCase();
        if (/\b(no-store|immutable)\b/.test(cc)) return false;
        var etag = HarParse.getHeader(e.resHeaderMap, 'etag');
        var lastMod = HarParse.getHeader(e.resHeaderMap, 'last-modified');
        return !etag && !lastMod;
      });
      if (hits.length < 3) return [];
      return [{
        id: 'missing-cache-validators',
        category: 'Caching',
        severity: 'low',
        title: hits.length + ' cacheable response' + (hits.length === 1 ? '' : 's') + ' missing ETag and Last-Modified',
        explanation: 'Without ETag or Last-Modified validators, browsers cannot issue conditional requests (304 Not Modified) when cached entries expire.',
        recommendation: 'Configure your web server or CDN to emit ETag or Last-Modified headers for cacheable responses.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkDuplicateRequests(entries) {
      var byExactUrl = new Map();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (e.method !== 'GET' || e.status !== 200 || e.fromCache) continue;
        if (!byExactUrl.has(e.url)) byExactUrl.set(e.url, []);
        byExactUrl.get(e.url).push(e);
      }
      var dupEntries = [];
      var dupUrls = 0;
      byExactUrl.forEach(function (list) {
        if (list.length >= 2) {
          dupUrls++;
          list.forEach(function (e) { dupEntries.push(e); });
        }
      });
      if (!dupEntries.length) return [];
      return [{
        id: 'duplicate-requests',
        category: 'Caching',
        severity: dupEntries.length >= 6 ? 'medium' : 'low',
        title: 'Duplicate uncached GET requests across ' + dupUrls + ' URL' + (dupUrls === 1 ? '' : 's'),
        explanation: dupEntries.length + ' identical GET requests returned 200 over the network during the same capture instead of being deduplicated or cached.',
        recommendation: 'Deduplicate concurrent client fetches (e.g., React Query/SWR/in-flight cache) and add appropriate Cache-Control headers.',
        entryIndices: uniqueIndices(dupEntries),
        count: dupEntries.length,
        examples: uniqueExamples(dupEntries, 5)
      }];
    },

    function check304Ratio(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.notModified : entries.filter(function (e) { return e.status === 304; });
      if (hits.length < 5 || !entries.length) return [];
      var ratio = hits.length / entries.length;
      if (ratio < 0.2) return [];
      return [{
        id: 'high-304-ratio',
        category: 'Caching',
        severity: 'info',
        title: 'High 304 revalidation rate (' + hits.length + ' / ' + Math.round(ratio * 100) + '%)',
        explanation: 'A large share of requests are conditional revalidations (304 Not Modified), which still pay a full network round-trip even though the body did not change.',
        recommendation: 'Consider versioned URLs with long max-age + immutable for static assets so the browser skips revalidation completely.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    // ----------------------------------------------------------
    // 5. PATTERNS
    // ----------------------------------------------------------
    function checkPollingAndBursts(entries, pages, meta, thresholds) {
      var byEndpoint = new Map();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e.startedMs || e.startedMs <= 0) continue;
        var key = e.method + ' ' + e.urlNoQuery;
        if (!byEndpoint.has(key)) byEndpoint.set(key, []);
        byEndpoint.get(key).push(e);
      }
      var pollingHits = [];
      var pollingEndpoints = 0;
      byEndpoint.forEach(function (list) {
        if (list.length < thresholds.pollingMinCount) return;
        list.sort(function (a, b) { return a.startedMs - b.startedMs; });
        var intervals = [];
        for (var j = 1; j < list.length; j++) {
          intervals.push(list[j].startedMs - list[j - 1].startedMs);
        }
        var avg = intervals.reduce(function (s, v) { return s + v; }, 0) / intervals.length;
        // Flag if rapid burst (avg < 3s) or steady periodic polling (stdDev < 0.45 * avg)
        var variance = intervals.reduce(function (s, v) { return s + Math.pow(v - avg, 2); }, 0) / intervals.length;
        var stdDev = Math.sqrt(variance);
        if (avg <= 3000 || (avg > 0 && stdDev / avg < 0.45)) {
          pollingEndpoints++;
          list.forEach(function (e) { pollingHits.push(e); });
        }
      });
      if (!pollingHits.length) return [];
      return [{
        id: 'polling-burst-pattern',
        category: 'Patterns',
        severity: pollingHits.length >= 12 ? 'medium' : 'info',
        title: 'Polling or burst pattern on ' + pollingEndpoints + ' endpoint' + (pollingEndpoints === 1 ? '' : 's') + ' (' + pollingHits.length + ' requests)',
        explanation: 'The same endpoint(s) were called repeatedly in a tight burst or regular interval. Aggressive polling increases server load and battery/network usage.',
        recommendation: 'Evaluate whether Server-Sent Events (SSE), WebSockets, longer polling intervals, or request debouncing would be more efficient.',
        entryIndices: uniqueIndices(pollingHits),
        count: pollingHits.length,
        examples: uniqueExamples(pollingHits, 5)
      }];
    },

    function checkNPlusOneApi(entries, pages, meta, thresholds) {
      var byPattern = new Map();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e.startedMs || e.startedMs <= 0) continue;
        if (e.resourceType !== 'xhr' && e.mimeType.indexOf('json') === -1) continue;
        var normPath = normalizeApiPath(e.pathname);
        if (normPath === e.pathname) continue; // Only patterns with parameterized IDs
        var key = e.method + ' ' + e.host + normPath;
        if (!byPattern.has(key)) byPattern.set(key, []);
        byPattern.get(key).push(e);
      }
      var hits = [];
      var patternCount = 0;
      byPattern.forEach(function (list) {
        if (list.length < thresholds.nPlusOneMinCount) return;
        // Ensure distinct URLs (not just polling the exact same ID)
        var distinctUrls = new Set(list.map(function (e) { return e.urlNoQuery; }));
        if (distinctUrls.size < thresholds.nPlusOneMinCount) return;
        list.sort(function (a, b) { return a.startedMs - b.startedMs; });
        var span = list[list.length - 1].startedMs - list[0].startedMs;
        if (span <= thresholds.nPlusOneWindowMs) {
          patternCount++;
          list.forEach(function (e) { hits.push(e); });
        }
      });
      if (!hits.length) return [];
      return [{
        id: 'n-plus-one-api',
        category: 'Patterns',
        severity: 'medium',
        title: 'N+1 API fan-out pattern (' + hits.length + ' calls across ' + patternCount + ' template' + (patternCount === 1 ? '' : 's') + ')',
        explanation: 'Multiple individual API calls targeted distinct resource IDs under the same parameterized endpoint pattern, a classic N+1 client-side fan-out.',
        recommendation: 'Introduce a batch/bulk endpoint (e.g., ?ids=1,2,3) or embed related fields in the parent list response.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkRetryStorms(entries, pages, meta, thresholds, ctx) {
      var source = (ctx && ctx.buckets) ? ctx.buckets.errorOrFailed : entries;
      var byEndpoint = new Map();
      for (var i = 0; i < source.length; i++) {
        var e = source[i];
        if (!e.startedMs || e.startedMs <= 0) continue;
        if (e.status !== 0 && e.status < 400) continue;
        var key = e.method + ' ' + e.urlNoQuery;
        if (!byEndpoint.has(key)) byEndpoint.set(key, []);
        byEndpoint.get(key).push(e);
      }
      var hits = [];
      var stormEndpoints = 0;
      byEndpoint.forEach(function (list) {
        if (list.length < thresholds.retryStormMinCount) return;
        list.sort(function (a, b) { return a.startedMs - b.startedMs; });
        // Sliding window check
        for (var a = 0; a < list.length; a++) {
          var b = a;
          while (b < list.length && list[b].startedMs - list[a].startedMs <= thresholds.retryStormWindowMs) {
            b++;
          }
          if (b - a >= thresholds.retryStormMinCount) {
            stormEndpoints++;
            list.forEach(function (e) { hits.push(e); });
            break;
          }
        }
      });
      if (!hits.length) return [];
      return [{
        id: 'retry-storms',
        category: 'Patterns',
        severity: 'high',
        title: 'Retry storm on ' + stormEndpoints + ' failing endpoint' + (stormEndpoints === 1 ? '' : 's') + ' (' + hits.length + ' failures)',
        explanation: 'Rapid consecutive failed attempts (' + thresholds.retryStormMinCount + '+ within ' + (thresholds.retryStormWindowMs / 1000) + 's) to the same endpoint can amplify outages and trigger rate limits.',
        recommendation: 'Cap maximum retry attempts, add exponential backoff with jitter, and avoid retrying non-transient 4xx errors.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkSerialWaterfall(entries, pages, meta, thresholds) {
      var candidates = entries.filter(function (e) {
        return (e.resourceType === 'xhr' || e.resourceType === 'script') && e.startedMs > 0 && e.time > 20;
      });
      if (candidates.length < thresholds.serialChainMinLength) return [];
      candidates.sort(function (a, b) { return a.startedMs - b.startedMs; });

      var bestChain = [];
      var currentChain = [candidates[0]];
      for (var i = 1; i < candidates.length; i++) {
        var prev = currentChain[currentChain.length - 1];
        var curr = candidates[i];
        var prevEnd = prev.startedMs + prev.time;
        var gap = curr.startedMs - prevEnd;
        // Strictly sequential: starts near or shortly after previous ends (tolerance -15ms to +150ms)
        if (gap >= -15 && gap <= 150) {
          currentChain.push(curr);
        } else if (curr.startedMs >= prevEnd) {
          if (currentChain.length > bestChain.length) bestChain = currentChain;
          currentChain = [curr];
        }
      }
      if (currentChain.length > bestChain.length) bestChain = currentChain;

      if (bestChain.length < thresholds.serialChainMinLength) return [];
      var totalChainMs = (bestChain[bestChain.length - 1].startedMs + bestChain[bestChain.length - 1].time) - bestChain[0].startedMs;
      return [{
        id: 'serial-waterfall',
        category: 'Patterns',
        severity: totalChainMs >= 2000 ? 'medium' : 'low',
        title: 'Serial request waterfall (' + bestChain.length + ' sequential calls, ' + HarParse.formatMs(totalChainMs) + ')',
        explanation: 'A chain of ' + bestChain.length + ' XHR/script requests executed back-to-back instead of in parallel, compounding network latency.',
        recommendation: 'Fire independent requests concurrently with Promise.all, preload critical scripts, or combine chained API lookups.',
        entryIndices: uniqueIndices(bestChain),
        count: bestChain.length,
        examples: uniqueExamples(bestChain, 5)
      }];
    },

    function checkTooManyHosts(entries, pages, meta, thresholds) {
      var hosts = new Set();
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].hostname) hosts.add(entries[i].hostname);
      }
      if (hosts.size <= thresholds.manyHostsCount) return [];
      return [{
        id: 'too-many-hosts',
        category: 'Patterns',
        severity: hosts.size >= 25 ? 'medium' : 'low',
        title: 'High host fan-out (' + hosts.size + ' distinct hostnames)',
        explanation: 'Requests span ' + hosts.size + ' distinct origins, each requiring separate DNS lookup, TCP handshake, and TLS negotiation.',
        recommendation: 'Consolidate first-party subdomains onto HTTP/2/3 origins and trim unnecessary third-party scripts.',
        entryIndices: [],
        count: hosts.size,
        examples: Array.from(hosts).slice(0, 5)
      }];
    },

    function checkHttp1Queueing(entries, pages, meta, thresholds, ctx) {
      var hits = (ctx && ctx.buckets) ? ctx.buckets.http1Queueing.slice() : entries.filter(function (e) {
        return (e.httpVersion === 'HTTP/1.1' || e.httpVersion === 'HTTP/1.0') &&
               e.timings.blocked >= thresholds.highBlockedMs;
      });
      if (!hits.length) return [];
      hits.sort(function (a, b) { return b.timings.blocked - a.timings.blocked; });
      return [{
        id: 'http1-queueing',
        category: 'Patterns',
        severity: hits.length >= 4 ? 'medium' : 'low',
        title: hits.length + ' HTTP/1.x request' + (hits.length === 1 ? '' : 's') + ' stalled in connection queue',
        explanation: 'Requests over HTTP/1.x spent up to ' + HarParse.formatMs(hits[0].timings.blocked) + ' blocked waiting for a free browser socket (typically capped at 6 connections per host).',
        recommendation: 'Upgrade the origin/CDN to HTTP/2 or HTTP/3 to multiplex concurrent requests over a single connection.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    // ----------------------------------------------------------
    // 6. SECURITY
    // ----------------------------------------------------------
    function checkSecurityHeaders(entries, pages, meta, thresholds, ctx) {
      var docs = (ctx && ctx.buckets) ? ctx.buckets.docs : entries.filter(function (e) {
        return e.resourceType === 'document' && e.status >= 200 && e.status < 300;
      });
      if (!docs.length) return [];

      var missingList = [];
      var missingNames = new Set();
      docs.forEach(function (e) {
        var missing = [];
        if (e.protocol === 'https:' && !HarParse.getHeader(e.resHeaderMap, 'strict-transport-security')) {
          missing.push('Strict-Transport-Security');
        }
        var csp = HarParse.getHeader(e.resHeaderMap, 'content-security-policy');
        if (!csp) missing.push('Content-Security-Policy');
        if (!HarParse.getHeader(e.resHeaderMap, 'x-content-type-options')) {
          missing.push('X-Content-Type-Options');
        }
        var xfo = HarParse.getHeader(e.resHeaderMap, 'x-frame-options');
        var hasFrameAncestors = /frame-ancestors/i.test(csp);
        if (!xfo && !hasFrameAncestors) {
          missing.push('X-Frame-Options / CSP frame-ancestors');
        }
        if (missing.length) {
          missingList.push(e);
          missing.forEach(function (m) { missingNames.add(m); });
        }
      });

      if (!missingList.length) return [];
      return [{
        id: 'missing-security-headers',
        category: 'Security',
        severity: 'medium',
        title: 'Missing security headers on ' + missingList.length + ' document response' + (missingList.length === 1 ? '' : 's'),
        explanation: 'Document responses are missing recommended defense-in-depth headers: ' + Array.from(missingNames).join(', ') + '.',
        recommendation: 'Configure HSTS, a strict Content-Security-Policy, X-Content-Type-Options: nosniff, and clickjacking protection (frame-ancestors / X-Frame-Options) on HTML responses.',
        entryIndices: uniqueIndices(missingList),
        count: missingList.length,
        examples: uniqueExamples(missingList, 5)
      }];
    },

    function checkInsecureHttpAndMixedContent(entries, pages, meta, thresholds, ctx) {
      var findings = [];
      var httpEntries = (ctx && ctx.buckets) ? ctx.buckets.httpEntries : entries.filter(function (e) { return e.protocol === 'http:'; });
      if (!httpEntries.length) return findings;

      if (meta.primaryProtocol === 'https:') {
        findings.push({
          id: 'mixed-content',
          category: 'Security',
          severity: 'high',
          title: httpEntries.length + ' mixed-content (HTTP) request' + (httpEntries.length === 1 ? '' : 's') + ' on an HTTPS page',
          explanation: 'An HTTPS page issued plaintext HTTP requests, exposing traffic to interception/tampering and risking browser mixed-content blocking.',
          recommendation: 'Upgrade all subresource and API URLs to HTTPS or add upgrade-insecure-requests to your CSP.',
          entryIndices: uniqueIndices(httpEntries),
          count: httpEntries.length,
          examples: uniqueExamples(httpEntries, 5)
        });
      } else {
        var sensitiveHttp = httpEntries.some(function (e) {
          return e.method === 'POST' || e.resourceType === 'document' || e.resourceType === 'xhr';
        });
        findings.push({
          id: 'insecure-http',
          category: 'Security',
          severity: sensitiveHttp ? 'high' : 'medium',
          title: httpEntries.length + ' plaintext HTTP request' + (httpEntries.length === 1 ? '' : 's') + ' (non-TLS)',
          explanation: 'Traffic sent over unencrypted http:// can be read or modified in transit by network intermediaries.',
          recommendation: 'Serve all endpoints exclusively over HTTPS with HSTS enabled.',
          entryIndices: uniqueIndices(httpEntries),
          count: httpEntries.length,
          examples: uniqueExamples(httpEntries, 5)
        });
      }
      return findings;
    },

    function checkInsecureCookies(entries) {
      var hits = [];
      var issues = new Set();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var setCookies = HarParse.getHeaderAll(e.resHeaderMap, 'set-cookie');
        if (!setCookies.length) continue;
        var entryFlagged = false;
        for (var j = 0; j < setCookies.length; j++) {
          var raw = setCookies[j];
          var low = raw.toLowerCase();
          if (e.protocol === 'https:' && !/;\s*secure\b/.test(low)) {
            issues.add('missing Secure');
            entryFlagged = true;
          }
          if (!/;\s*httponly\b/.test(low)) {
            issues.add('missing HttpOnly');
            entryFlagged = true;
          }
          if (!/;\s*samesite\s*=/.test(low)) {
            issues.add('missing SameSite');
            entryFlagged = true;
          }
        }
        if (entryFlagged) hits.push(e);
      }
      if (!hits.length) return [];
      return [{
        id: 'insecure-cookies',
        category: 'Security',
        severity: issues.has('missing Secure') || issues.has('missing HttpOnly') ? 'medium' : 'low',
        title: hits.length + ' response' + (hits.length === 1 ? '' : 's') + ' setting cookies with weak attributes',
        explanation: 'Set-Cookie headers were found with: ' + Array.from(issues).join(', ') + '. Missing flags weaken protection against XSS cookie theft and CSRF.',
        recommendation: 'Set Secure, HttpOnly (for session/auth cookies), and SameSite=Lax or Strict on Set-Cookie headers.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkCorsMisconfig(entries) {
      var hits = entries.filter(function (e) {
        var acao = HarParse.getHeader(e.resHeaderMap, 'access-control-allow-origin').trim();
        var acac = HarParse.getHeader(e.resHeaderMap, 'access-control-allow-credentials').trim().toLowerCase();
        return acao === '*' && acac === 'true';
      });
      if (!hits.length) return [];
      return [{
        id: 'cors-wildcard-credentials',
        category: 'Security',
        severity: 'high',
        title: hits.length + ' invalid CORS wildcard with credentials response' + (hits.length === 1 ? '' : 's'),
        explanation: 'Responses combine Access-Control-Allow-Origin: * with Access-Control-Allow-Credentials: true, which browsers reject and indicates a misconfigured CORS policy.',
        recommendation: 'Echo a validated allowlisted origin instead of "*" whenever Access-Control-Allow-Credentials: true is required, and set Vary: Origin.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkSecretsInUrl(entries) {
      var hits = [];
      var paramNames = new Set();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var flagged = false;
        for (var j = 0; j < e.queryParams.length; j++) {
          var q = e.queryParams[j];
          var val = q.value || '';
          if (val === '[REDACTED]' || val.indexOf('[REDACTED:') === 0) continue;
          var keyMatches = SENSITIVE_QUERY_KEYS.test(q.name || '');
          var valLooksJwt = /^eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+$/.test(val);
          if ((keyMatches && val.length > 0) || valLooksJwt) {
            flagged = true;
            if (q.name) paramNames.add(q.name);
          }
        }
        if (flagged) hits.push(e);
      }
      if (!hits.length) return [];
      return [{
        id: 'secrets-in-url',
        category: 'Security',
        severity: 'high',
        title: 'Potential secrets in URL query strings (' + hits.length + ' request' + (hits.length === 1 ? '' : 's') + ')',
        explanation: 'Sensitive-looking query parameters (' + Array.from(paramNames).slice(0, 6).join(', ') + ') appear in URLs, where they leak into browser history, server access logs, and Referer headers.',
        recommendation: 'Move tokens, keys, and credentials to HTTP Authorization headers or POST request bodies, and use the Sanitize tab before sharing this HAR.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 5)
      }];
    },

    function checkAuthHeadersPresent(entries) {
      var hits = [];
      var headerNames = new Set();
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var flagged = false;
        var allH = e.reqHeaders.concat(e.resHeaders);
        for (var j = 0; j < allH.length; j++) {
          var h = allH[j];
          if (!AUTH_HEADER_PATTERN.test(h.name)) continue;
          if (!h.value || h.value === '[REDACTED]' || h.value.indexOf('[REDACTED:') === 0) continue;
          flagged = true;
          headerNames.add(h.name);
        }
        if (flagged) hits.push(e);
      }
      if (!hits.length) return [];
      return [{
        id: 'auth-headers-present',
        category: 'Security',
        severity: 'info',
        title: 'Sensitive auth/cookie headers present in ' + hits.length + ' entry' + (hits.length === 1 ? '' : ' entries'),
        explanation: 'This capture contains live authentication or session headers (' + Array.from(headerNames).slice(0, 6).join(', ') + '). Sharing an unsanitized HAR can allow session hijacking.',
        recommendation: 'Use the Sanitize tab to strip cookies, Authorization headers, and tokens before attaching this HAR to tickets or chats.',
        entryIndices: uniqueIndices(hits),
        count: hits.length,
        examples: uniqueExamples(hits, 3)
      }];
    },

    // ----------------------------------------------------------
    // 7. THIRD PARTY
    // ----------------------------------------------------------
    function checkThirdPartyImpact(entries, pages, meta, thresholds, ctx) {
      var findings = [];
      var thirdParty = (ctx && ctx.buckets) ? ctx.buckets.thirdParty : entries.filter(function (e) { return e.isThirdParty; });
      if (thirdParty.length && entries.length >= 4) {
        var tpBytes = thirdParty.reduce(function (s, e) { return s + e.transferSize; }, 0);
        var tpTime = thirdParty.reduce(function (s, e) { return s + e.time; }, 0);
        var reqShare = thirdParty.length / entries.length;
        var byteShare = ctx.totalTransferBytes > 0 ? tpBytes / ctx.totalTransferBytes : 0;
        var timeShare = ctx.totalTimeSum > 0 ? tpTime / ctx.totalTimeSum : 0;

        if (reqShare >= thresholds.thirdPartyShareThreshold || byteShare >= thresholds.thirdPartyShareThreshold || timeShare >= thresholds.thirdPartyShareThreshold) {
          findings.push({
            id: 'third-party-impact',
            category: 'Third Party',
            severity: reqShare >= 0.65 || byteShare >= 0.65 ? 'medium' : 'low',
            title: 'Heavy third-party footprint (' + Math.round(reqShare * 100) + '% requests, ' + Math.round(byteShare * 100) + '% bytes)',
            explanation: thirdParty.length + ' of ' + entries.length + ' requests (' + HarParse.formatBytes(tpBytes) + ') go to external domains outside ' + (meta.primaryApex || 'the primary domain') + '.',
            recommendation: 'Audit third-party scripts and widgets for necessity, defer non-essential tags, and self-host critical static assets like fonts.',
            entryIndices: uniqueIndices(thirdParty),
            count: thirdParty.length,
            examples: uniqueExamples(thirdParty, 5)
          });
        }
      }

      var trackers = (ctx && ctx.buckets) ? ctx.buckets.trackers : entries.filter(function (e) { return isTrackerHost(e.hostname); });
      if (trackers.length) {
        var trackerHosts = Array.from(new Set(trackers.map(function (e) { return e.hostname; })));
        findings.push({
          id: 'tracker-domains',
          category: 'Third Party',
          severity: 'info',
          title: trackers.length + ' request' + (trackers.length === 1 ? '' : 's') + ' to analytics / ad / tracker domains',
          explanation: 'Detected requests to ' + trackerHosts.length + ' known analytics, telemetry, or advertising host(s): ' + trackerHosts.slice(0, 6).join(', ') + '.',
          recommendation: 'Verify these tags are expected, respect user consent, and load asynchronously so they do not block rendering.',
          entryIndices: uniqueIndices(trackers),
          count: trackers.length,
          examples: uniqueExamples(trackers, 5)
        });
      }
      return findings;
    },

    // ----------------------------------------------------------
    // 8. CORRECTNESS
    // ----------------------------------------------------------
    function checkContentTypeCorrectness(entries) {
      var missingCt = [];
      var mismatchCt = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (e.status !== 200 || e.contentSize <= 0) continue;
        if (!e.mimeType) {
          missingCt.push(e);
          continue;
        }
        var p = e.pathname.toLowerCase();
        if (/\.js$/.test(p) && e.mimeType.indexOf('javascript') === -1 && e.mimeType.indexOf('ecmascript') === -1) {
          mismatchCt.push(e);
        } else if (/\.css$/.test(p) && e.mimeType !== 'text/css') {
          mismatchCt.push(e);
        } else if (/\.json$/.test(p) && e.mimeType.indexOf('json') === -1) {
          mismatchCt.push(e);
        }
      }
      var findings = [];
      if (missingCt.length) {
        findings.push({
          id: 'missing-content-type',
          category: 'Correctness',
          severity: 'low',
          title: missingCt.length + ' response' + (missingCt.length === 1 ? '' : 's') + ' with body missing Content-Type',
          explanation: '200 OK responses with non-empty bodies omitted the Content-Type header, forcing browsers into MIME sniffing.',
          recommendation: 'Always send an explicit Content-Type header paired with X-Content-Type-Options: nosniff.',
          entryIndices: uniqueIndices(missingCt),
          count: missingCt.length,
          examples: uniqueExamples(missingCt, 5)
        });
      }
      if (mismatchCt.length) {
        findings.push({
          id: 'content-type-mismatch',
          category: 'Correctness',
          severity: 'medium',
          title: mismatchCt.length + ' MIME / Content-Type mismatch' + (mismatchCt.length === 1 ? '' : 'es'),
          explanation: 'Static files (.js, .css, .json) were served with an unexpected Content-Type (for example, an SPA HTML fallback or text/plain), which fails under nosniff.',
          recommendation: 'Fix server MIME mappings or SPA rewrite rules so missing static files return 404 instead of text/html 200.',
          entryIndices: uniqueIndices(mismatchCt),
          count: mismatchCt.length,
          examples: uniqueExamples(mismatchCt, 5)
        });
      }
      return findings;
    },

    function checkVaryAndProtocol(entries, pages, meta, thresholds, ctx) {
      var findings = [];
      var varyIssues = entries.filter(function (e) {
        if (e.status !== 200) return false;
        var vary = HarParse.getHeader(e.resHeaderMap, 'vary').toLowerCase();
        if (vary === '*') return true;
        if (e.isCompressed && vary.indexOf('accept-encoding') === -1 && STATIC_TYPES.has(e.resourceType)) {
          return true;
        }
        return false;
      });
      if (varyIssues.length) {
        findings.push({
          id: 'vary-header-issues',
          category: 'Correctness',
          severity: 'low',
          title: varyIssues.length + ' response' + (varyIssues.length === 1 ? '' : 's') + ' with Vary header issues',
          explanation: 'Compressed static responses are missing "Vary: Accept-Encoding" (risking corrupted proxy caches) or specify "Vary: *" (disabling shared caching).',
          recommendation: 'Emit "Vary: Accept-Encoding" on compressed assets and avoid "Vary: *".',
          entryIndices: uniqueIndices(varyIssues),
          count: varyIssues.length,
          examples: uniqueExamples(varyIssues, 5)
        });
      }

      var deprecatedProto = (ctx && ctx.buckets) ? ctx.buckets.deprecatedProto : entries.filter(function (e) {
        return e.httpVersion === 'HTTP/1.0' || e.httpVersion === 'HTTP/0.9';
      });
      if (deprecatedProto.length) {
        findings.push({
          id: 'deprecated-http-version',
          category: 'Correctness',
          severity: 'low',
          title: deprecatedProto.length + ' request' + (deprecatedProto.length === 1 ? '' : 's') + ' using legacy HTTP/1.0',
          explanation: 'Legacy HTTP/1.0 lacks persistent connections by default and modern multiplexing.',
          recommendation: 'Upgrade servers/proxies to HTTP/2 or HTTP/3 (minimum HTTP/1.1 with keep-alive).',
          entryIndices: uniqueIndices(deprecatedProto),
          count: deprecatedProto.length,
          examples: uniqueExamples(deprecatedProto, 5)
        });
      }
      return findings;
    }
  ];

  // ============================================================
  // MAIN ANALYSIS ENTRYPOINT
  // ============================================================
  function analyzeHar(parsedHar, customThresholds) {
    var thresholds = Object.assign({}, DEFAULT_THRESHOLDS, customThresholds || {});
    var entries = parsedHar.entries || [];
    var pages = parsedHar.pages || [];
    var meta = parsedHar.meta || {};

    // Precompute shared stats once
    var times = [];
    var totalTransferBytes = 0;
    var totalContentBytes = 0;
    var totalTimeSum = 0;
    var minStart = Infinity;
    var maxEnd = 0;

    var statusDistribution = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0, failed: 0, other: 0 };
    var typeMap = Object.create(null);
    var hostMap = new Map();

    // Pre-bucket commonly filtered slices in a single pass
    var buckets = {
      errors5xx: [],
      errors4xx: [],
      failed: [],
      errorOrFailed: [],
      redirects: [],
      httpEntries: [],
      thirdParty: [],
      trackers: [],
      docs: [],
      notModified: [],
      slowRequests: [],
      highTtfb: [],
      connectionOverhead: [],
      largePayloads: [],
      uncompressedText: [],
      oversizedImages: [],
      http1Queueing: [],
      deprecatedProto: []
    };

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      e.flags = []; // Reset flags
      times.push(e.time);
      totalTransferBytes += e.transferSize;
      totalContentBytes += e.contentSize;
      totalTimeSum += e.time;

      if (e.startedMs > 0) {
        if (e.startedMs < minStart) minStart = e.startedMs;
        if (e.startedMs + e.time > maxEnd) maxEnd = e.startedMs + e.time;
      }

      if (statusDistribution[e.statusClass] !== undefined) {
        statusDistribution[e.statusClass]++;
      } else {
        statusDistribution.other++;
      }

      var rt = e.resourceType || 'other';
      if (!typeMap[rt]) typeMap[rt] = { type: rt, count: 0, transferBytes: 0, contentBytes: 0, totalTimeMs: 0 };
      typeMap[rt].count++;
      typeMap[rt].transferBytes += e.transferSize;
      typeMap[rt].contentBytes += e.contentSize;
      typeMap[rt].totalTimeMs += e.time;

      var hKey = e.host || '(no host)';
      if (!hostMap.has(hKey)) {
        hostMap.set(hKey, {
          host: hKey,
          hostname: e.hostname,
          isThirdParty: e.isThirdParty,
          isTracker: isTrackerHost(e.hostname),
          count: 0,
          transferBytes: 0,
          totalTimeMs: 0,
          errorCount: 0
        });
      }
      var hInfo = hostMap.get(hKey);
      hInfo.count++;
      hInfo.transferBytes += e.transferSize;
      hInfo.totalTimeMs += e.time;
      if (e.status === 0 || e.status >= 400) {
        hInfo.errorCount++;
        buckets.errorOrFailed.push(e);
      }

      if (e.status >= 500 && e.status < 600) buckets.errors5xx.push(e);
      else if (e.status >= 400 && e.status < 500) buckets.errors4xx.push(e);
      else if (e.status === 304) buckets.notModified.push(e);
      else if (e.status >= 300 && e.status < 400 && e.redirectURL) buckets.redirects.push(e);

      if (e.status === 0 || Boolean(e.errorText)) buckets.failed.push(e);
      if (e.protocol === 'http:') buckets.httpEntries.push(e);
      if (e.isThirdParty) buckets.thirdParty.push(e);
      if (hInfo.isTracker) buckets.trackers.push(e);
      if (e.resourceType === 'document' && e.status >= 200 && e.status < 300) buckets.docs.push(e);

      if (e.time >= thresholds.slowRequestMs) buckets.slowRequests.push(e);
      if (e.timings.wait >= thresholds.highTtfbMs) buckets.highTtfb.push(e);
      if (e.timings.dns >= thresholds.highDnsMs ||
          e.timings.connect >= thresholds.highConnectMs ||
          e.timings.ssl >= thresholds.highSslMs) {
        buckets.connectionOverhead.push(e);
      }

      var maxSize = Math.max(e.transferSize, e.contentSize);
      if (maxSize >= thresholds.largePayloadBytes) buckets.largePayloads.push(e);
      if (e.status >= 200 && e.status < 300 && e.status !== 204 &&
          !e.isCompressed && COMPRESSIBLE_MIME_RE.test(e.mimeType) &&
          maxSize >= thresholds.minCompressibleBytes) {
        buckets.uncompressedText.push(e);
      }
      if (e.resourceType === 'image' && maxSize >= thresholds.oversizedImageBytes) {
        buckets.oversizedImages.push(e);
      }
      if ((e.httpVersion === 'HTTP/1.1' || e.httpVersion === 'HTTP/1.0') &&
          e.timings.blocked >= thresholds.highBlockedMs) {
        buckets.http1Queueing.push(e);
      }
      if (e.httpVersion === 'HTTP/1.0' || e.httpVersion === 'HTTP/0.9') {
        buckets.deprecatedProto.push(e);
      }
    }

    var sortedTimes = times.slice().sort(function (a, b) { return a - b; });
    var p50Ms = percentile(sortedTimes, 50);
    var p95Ms = percentile(sortedTimes, 95);
    var avgMs = entries.length ? totalTimeSum / entries.length : 0;
    var maxMs = sortedTimes.length ? sortedTimes[sortedTimes.length - 1] : 0;
    var durationMs = isFinite(minStart) && maxEnd >= minStart ? maxEnd - minStart : maxMs;

    var ctx = {
      p50Ms: p50Ms,
      p95Ms: p95Ms,
      avgMs: avgMs,
      maxMs: maxMs,
      durationMs: durationMs,
      totalTransferBytes: totalTransferBytes,
      totalContentBytes: totalContentBytes,
      totalTimeSum: totalTimeSum,
      buckets: buckets
    };

    // Execute all rules
    var findings = [];
    for (var r = 0; r < RULES.length; r++) {
      var produced = RULES[r](entries, pages, meta, thresholds, ctx);
      if (Array.isArray(produced) && produced.length) {
        for (var f = 0; f < produced.length; f++) {
          findings.push(produced[f]);
        }
      }
    }

    // Sort findings by severity (high -> info), then count desc
    findings.sort(function (a, b) {
      var rankA = SEVERITY_ORDER[a.severity] !== undefined ? SEVERITY_ORDER[a.severity] : 9;
      var rankB = SEVERITY_ORDER[b.severity] !== undefined ? SEVERITY_ORDER[b.severity] : 9;
      var sDiff = rankA - rankB;
      if (sDiff !== 0) return sDiff;
      return (b.count || 0) - (a.count || 0);
    });

    // Attach flags back to each entry
    var entryByIndex = new Map();
    for (var k = 0; k < entries.length; k++) {
      entryByIndex.set(entries[k].index, entries[k]);
    }
    var severityCounts = { high: 0, medium: 0, low: 0, info: 0 };
    for (var fi = 0; fi < findings.length; fi++) {
      var finding = findings[fi];
      if (severityCounts[finding.severity] !== undefined) {
        severityCounts[finding.severity]++;
      }
      var idxs = finding.entryIndices || [];
      for (var ei = 0; ei < idxs.length; ei++) {
        var target = entryByIndex.get(idxs[ei]);
        if (target) {
          target.flags.push({
            id: finding.id,
            severity: finding.severity,
            category: finding.category,
            title: finding.title
          });
        }
      }
    }

    var errorCount = statusDistribution['4xx'] + statusDistribution['5xx'] + statusDistribution.failed;
    var errorRate = entries.length ? (errorCount / entries.length) * 100 : 0;

    var typeBreakdown = Object.keys(typeMap)
      .map(function (t) { return typeMap[t]; })
      .sort(function (a, b) { return b.transferBytes - a.transferBytes || b.count - a.count; });

    var topHosts = Array.from(hostMap.values())
      .sort(function (a, b) { return b.count - a.count || b.transferBytes - a.transferBytes; });

    var slowestRequests = entries.slice().sort(function (a, b) { return b.time - a.time; }).slice(0, 10);
    var largestRequests = entries.slice().sort(function (a, b) { return b.transferSize - a.transferSize; }).slice(0, 10);
    var failingRequests = buckets.errorOrFailed
      .slice()
      .sort(function (a, b) { return b.status - a.status || b.time - a.time; })
      .slice(0, 10);

    var firstPage = pages.length ? pages[0] : null;

    return {
      findings: findings,
      metrics: {
        totalRequests: entries.length,
        totalTransferBytes: totalTransferBytes,
        totalContentBytes: totalContentBytes,
        errorCount: errorCount,
        errorRate: errorRate,
        failedCount: statusDistribution.failed,
        durationMs: durationMs,
        p50Ms: p50Ms,
        p95Ms: p95Ms,
        avgMs: avgMs,
        maxMs: maxMs,
        onContentLoadMs: firstPage ? firstPage.onContentLoad : null,
        onLoadMs: firstPage ? firstPage.onLoad : null,
        hostCount: hostMap.size,
        statusDistribution: statusDistribution,
        typeBreakdown: typeBreakdown,
        topHosts: topHosts,
        slowestRequests: slowestRequests,
        largestRequests: largestRequests,
        failingRequests: failingRequests,
        severityCounts: severityCounts
      }
    };
  }

  return {
    DEFAULT_THRESHOLDS: DEFAULT_THRESHOLDS,
    TRACKER_DOMAINS: TRACKER_DOMAINS,
    RULES: RULES,
    isTrackerHost: isTrackerHost,
    analyzeHar: analyzeHar
  };
}));
