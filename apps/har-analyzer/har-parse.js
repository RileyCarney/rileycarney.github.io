/* ============================================================
   har-parse.js — HAR 1.2 loader, validator, and normalizer
   Works in both browser (window.HarParse) and Node.js (module.exports)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HarParse = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_JSON_DEPTH = 128;

  function checkJsonDepth(jsonText, maxDepth) {
    var depth = 0;
    var inString = false;
    var escaped = false;
    for (var i = 0; i < jsonText.length; i++) {
      var ch = jsonText.charCodeAt(i);
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === 92) {
          escaped = true;
        } else if (ch === 34) {
          inString = false;
        }
      } else {
        if (ch === 34) {
          inString = true;
        } else if (ch === 123 || ch === 91) {
          depth++;
          if (depth > maxDepth) {
            throw new Error('JSON nesting depth exceeds maximum allowed (' + maxDepth + ').');
          }
        } else if (ch === 125 || ch === 93) {
          if (depth > 0) depth--;
        }
      }
    }
  }

  function safeJsonParse(jsonText, maxDepth) {
    var limit = typeof maxDepth === 'number' && maxDepth > 0 ? maxDepth : MAX_JSON_DEPTH;
    checkJsonDepth(jsonText, limit);
    return JSON.parse(jsonText, function (key, value) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    });
  }

  var TWO_PART_TLDS = new Set([
    'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'net.au', 'org.au',
    'co.jp', 'ne.jp', 'or.jp', 'co.nz', 'co.in', 'com.br', 'com.mx',
    'com.cn', 'com.sg', 'co.za', 'com.tw', 'co.kr', 'com.hk'
  ]);

  function getApexDomain(hostname) {
    if (!hostname || typeof hostname !== 'string') return '';
    var host = hostname.toLowerCase().replace(/\.$/, '');
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.indexOf(':') !== -1 || host === 'localhost') {
      return host;
    }
    var parts = host.split('.');
    if (parts.length <= 2) return host;
    var lastTwo = parts.slice(-2).join('.');
    if (TWO_PART_TLDS.has(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  }

  function stripQueryFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      var u = new URL(rawUrl);
      return u.origin + u.pathname;
    } catch (_) {
      var qIdx = rawUrl.indexOf('?');
      var hIdx = rawUrl.indexOf('#');
      var cut = rawUrl.length;
      if (qIdx !== -1 && qIdx < cut) cut = qIdx;
      if (hIdx !== -1 && hIdx < cut) cut = hIdx;
      return rawUrl.slice(0, cut);
    }
  }

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes === 0) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB'];
    var i = 0;
    var val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return (i === 0 ? Math.round(val) : val.toFixed(val >= 100 ? 0 : 1)) + ' ' + units[i];
  }

  function formatMs(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '0 ms';
    if (ms < 1000) return Math.round(ms) + ' ms';
    if (ms < 60000) return (ms / 1000).toFixed(2) + ' s';
    var mins = Math.floor(ms / 60000);
    var secs = ((ms % 60000) / 1000).toFixed(1);
    return mins + 'm ' + secs + 's';
  }

  function normalizeHeaders(headers) {
    var list = [];
    var map = Object.create(null);
    if (!Array.isArray(headers)) return { list: list, map: map };
    for (var i = 0; i < headers.length; i++) {
      var h = headers[i];
      if (!h || typeof h.name !== 'string') continue;
      var name = h.name;
      var value = h.value != null ? String(h.value) : '';
      list.push({ name: name, value: value });
      var lower = name.toLowerCase();
      if (map[lower] === undefined) {
        map[lower] = value;
      } else if (Array.isArray(map[lower])) {
        map[lower].push(value);
      } else {
        map[lower] = [map[lower], value];
      }
    }
    return { list: list, map: map };
  }

  function getHeader(headerMap, name) {
    var val = headerMap[name.toLowerCase()];
    if (val === undefined) return '';
    return Array.isArray(val) ? val.join(', ') : val;
  }

  function getHeaderAll(headerMap, name) {
    var val = headerMap[name.toLowerCase()];
    if (val === undefined) return [];
    return Array.isArray(val) ? val : [val];
  }

  function normalizeHttpVersion(raw) {
    if (!raw || typeof raw !== 'string') return 'Unknown';
    var v = raw.trim().toLowerCase();
    if (v === 'http/2.0' || v === 'http/2' || v === 'h2' || v === 'h2c') return 'HTTP/2';
    if (v === 'http/3' || v === 'http/3.0' || v === 'h3' || v.indexOf('h3-') === 0 || v === 'quic') return 'HTTP/3';
    if (v === 'http/1.1') return 'HTTP/1.1';
    if (v === 'http/1.0') return 'HTTP/1.0';
    if (v === 'http/0.9') return 'HTTP/0.9';
    return raw.toUpperCase();
  }

  function inferResourceType(entry, mimeType, pathname, reqHeaderMap) {
    var rt = entry._resourceType || entry._resource_type || '';
    if (typeof rt === 'string' && rt) {
      var low = rt.toLowerCase();
      if (low === 'document' || low === 'doc') return 'document';
      if (low === 'script') return 'script';
      if (low === 'stylesheet' || low === 'css') return 'stylesheet';
      if (low === 'xhr' || low === 'fetch') return 'xhr';
      if (low === 'image' || low === 'img') return 'image';
      if (low === 'font') return 'font';
      if (low === 'media') return 'media';
      if (low === 'websocket') return 'websocket';
      if (low === 'manifest' || low === 'preflight' || low === 'ping' || low === 'other') return low;
    }

    var m = (mimeType || '').toLowerCase();
    if (m.indexOf('text/html') === 0 || m.indexOf('application/xhtml') === 0) return 'document';
    if (m.indexOf('javascript') !== -1 || m.indexOf('ecmascript') !== -1) return 'script';
    if (m.indexOf('text/css') === 0) return 'stylesheet';
    if (m.indexOf('application/json') !== -1 || m.indexOf('+json') !== -1 || m.indexOf('application/xml') !== -1 || m.indexOf('text/xml') !== -1) return 'xhr';
    if (m.indexOf('image/') === 0) return 'image';
    if (m.indexOf('font/') === 0 || m.indexOf('woff') !== -1 || m.indexOf('opentype') !== -1 || m.indexOf('truetype') !== -1) return 'font';
    if (m.indexOf('audio/') === 0 || m.indexOf('video/') === 0) return 'media';

    var pathLow = (pathname || '').toLowerCase();
    if (/\.(js|mjs|cjs)$/.test(pathLow)) return 'script';
    if (/\.css$/.test(pathLow)) return 'stylesheet';
    if (/\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/.test(pathLow)) return 'image';
    if (/\.(woff2?|ttf|otf|eot)$/.test(pathLow)) return 'font';
    if (/\.(mp4|webm|ogg|mp3|m4a|m3u8|ts)$/.test(pathLow)) return 'media';
    if (/\.(html?|xhtml)$/.test(pathLow)) return 'document';

    var xrw = getHeader(reqHeaderMap, 'x-requested-with').toLowerCase();
    var secDest = getHeader(reqHeaderMap, 'sec-fetch-dest').toLowerCase();
    if (secDest === 'document') return 'document';
    if (secDest === 'script') return 'script';
    if (secDest === 'style') return 'stylesheet';
    if (secDest === 'image') return 'image';
    if (secDest === 'font') return 'font';
    if (secDest === 'empty' || xrw === 'xmlhttprequest') return 'xhr';

    return 'other';
  }

  function safeNum(val) {
    return typeof val === 'number' && isFinite(val) && val > 0 ? val : 0;
  }

  function normalizeTimings(rawTimings) {
    var t = rawTimings && typeof rawTimings === 'object' ? rawTimings : {};
    return {
      blocked: safeNum(t.blocked),
      dns: safeNum(t.dns),
      connect: safeNum(t.connect),
      ssl: safeNum(t.ssl),
      send: safeNum(t.send),
      wait: safeNum(t.wait),
      receive: safeNum(t.receive)
    };
  }

  function statusClassOf(status) {
    if (!status || status <= 0) return 'failed';
    if (status >= 200 && status < 300) return '2xx';
    if (status >= 300 && status < 400) return '3xx';
    if (status >= 400 && status < 500) return '4xx';
    if (status >= 500 && status < 600) return '5xx';
    return '1xx';
  }

  function parseHarObject(rawHar, fileName) {
    if (!rawHar || typeof rawHar !== 'object') {
      throw new Error('Invalid HAR: root value must be a JSON object.');
    }
    if (!rawHar.log || typeof rawHar.log !== 'object') {
      throw new Error('Invalid HAR: missing required "log" object.');
    }
    if (!Array.isArray(rawHar.log.entries)) {
      throw new Error('Invalid HAR: missing required "log.entries" array.');
    }

    var log = rawHar.log;
    var rawEntries = log.entries;
    var rawPages = Array.isArray(log.pages) ? log.pages : [];

    var pages = rawPages.map(function (p, idx) {
      var startedMs = p && p.startedDateTime ? Date.parse(p.startedDateTime) : NaN;
      var pt = (p && p.pageTimings) || {};
      return {
        id: (p && p.id) || ('page_' + (idx + 1)),
        title: (p && p.title) || '',
        startedDateTime: (p && p.startedDateTime) || '',
        startedMs: isFinite(startedMs) ? startedMs : 0,
        onContentLoad: typeof pt.onContentLoad === 'number' && pt.onContentLoad >= 0 ? pt.onContentLoad : null,
        onLoad: typeof pt.onLoad === 'number' && pt.onLoad >= 0 ? pt.onLoad : null
      };
    });

    var minStartMs = Infinity;
    var parsedStarts = new Array(rawEntries.length);
    for (var i = 0; i < rawEntries.length; i++) {
      var rawE = rawEntries[i];
      var ms = rawE && rawE.startedDateTime ? Date.parse(rawE.startedDateTime) : NaN;
      parsedStarts[i] = isFinite(ms) ? ms : 0;
      if (isFinite(ms) && ms > 0 && ms < minStartMs) {
        minStartMs = ms;
      }
    }
    if (!isFinite(minStartMs)) minStartMs = 0;

    var entries = new Array(rawEntries.length);

    for (var idx = 0; idx < rawEntries.length; idx++) {
      var e = rawEntries[idx] || {};
      var req = e.request && typeof e.request === 'object' ? e.request : {};
      var res = e.response && typeof e.response === 'object' ? e.response : {};
      var content = res.content && typeof res.content === 'object' ? res.content : {};

      var urlStr = typeof req.url === 'string' ? req.url : '';
      var origin = '';
      var host = '';
      var hostname = '';
      var pathname = urlStr;
      var pathWithQuery = urlStr;
      var protocol = '';
      var urlParams = [];

      if (urlStr) {
        try {
          var parsedUrl = new URL(urlStr);
          origin = parsedUrl.origin;
          host = parsedUrl.host;
          hostname = parsedUrl.hostname.toLowerCase();
          pathname = parsedUrl.pathname || '/';
          pathWithQuery = pathname + (parsedUrl.search || '');
          protocol = parsedUrl.protocol.toLowerCase();
          parsedUrl.searchParams.forEach(function (val, key) {
            urlParams.push({ name: key, value: val });
          });
        } catch (_) {
          var protoMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//.exec(urlStr);
          if (protoMatch) protocol = protoMatch[1].toLowerCase() + ':';
        }
      }

      var queryParams = Array.isArray(req.queryString) && req.queryString.length > 0
        ? req.queryString.filter(function (q) {
            return q && typeof q === 'object';
          }).map(function (q) {
            return { name: String(q.name || ''), value: q.value != null ? String(q.value) : '' };
          })
        : urlParams;

      var reqH = normalizeHeaders(req.headers);
      var resH = normalizeHeaders(res.headers);

      var rawMime = typeof content.mimeType === 'string' && content.mimeType
        ? content.mimeType
        : getHeader(resH.map, 'content-type');
      var mimeType = rawMime ? rawMime.split(';')[0].trim().toLowerCase() : '';

      var status = typeof res.status === 'number' && isFinite(res.status) ? res.status : 0;
      var statusText = typeof res.statusText === 'string' ? res.statusText : '';
      var statusClass = statusClassOf(status);

      var httpVersion = normalizeHttpVersion(res.httpVersion || req.httpVersion || '');
      var resourceType = inferResourceType(e, mimeType, pathname, reqH.map);

      var rawTransfer = typeof res._transferSize === 'number' && res._transferSize >= 0 ? res._transferSize : null;
      var resBodySize = typeof res.bodySize === 'number' && res.bodySize >= 0 ? res.bodySize : 0;
      var resHeadersSize = typeof res.headersSize === 'number' && res.headersSize >= 0 ? res.headersSize : 0;
      var contentSize = typeof content.size === 'number' && content.size >= 0
        ? content.size
        : (typeof content.text === 'string' ? content.text.length : 0);

      var transferSize;
      if (rawTransfer !== null) {
        transferSize = rawTransfer;
      } else if (resBodySize > 0) {
        transferSize = resBodySize + resHeadersSize;
      } else if (status === 304 || status === 204 || status === 0) {
        transferSize = resHeadersSize;
      } else {
        transferSize = contentSize + resHeadersSize;
      }

      var timings = normalizeTimings(e.timings);
      var timingSum = timings.blocked + timings.dns + timings.connect + timings.send + timings.wait + timings.receive;
      var time = typeof e.time === 'number' && isFinite(e.time) && e.time >= 0 ? e.time : timingSum;

      var contentEncoding = getHeader(resH.map, 'content-encoding').toLowerCase();
      var isCompressed = /\b(gzip|br|deflate|zstd)\b/.test(contentEncoding);

      var fromCache = Boolean(
        status === 304 ||
        e._fromCache ||
        (transferSize === 0 && status === 200 && contentSize > 0)
      );

      var redirectURL = (typeof res.redirectURL === 'string' && res.redirectURL)
        ? res.redirectURL
        : getHeader(resH.map, 'location');

      var startedMs = parsedStarts[idx];
      var relStartMs = minStartMs > 0 && startedMs >= minStartMs ? startedMs - minStartMs : 0;

      var reqCookies = Array.isArray(req.cookies) ? req.cookies : [];
      var resCookies = Array.isArray(res.cookies) ? res.cookies : [];

      var postData = req.postData && typeof req.postData === 'object' ? {
        mimeType: req.postData.mimeType || '',
        text: typeof req.postData.text === 'string' ? req.postData.text : '',
        params: Array.isArray(req.postData.params) ? req.postData.params : []
      } : null;

      entries[idx] = {
        index: idx + 1,
        rawIndex: idx,
        startedDateTime: typeof e.startedDateTime === 'string' ? e.startedDateTime : '',
        startedMs: startedMs,
        relStartMs: relStartMs,
        method: typeof req.method === 'string' && req.method ? req.method.toUpperCase() : 'GET',
        url: urlStr,
        urlNoQuery: stripQueryFromUrl(urlStr),
        origin: origin,
        host: host,
        hostname: hostname,
        apexDomain: getApexDomain(hostname),
        pathname: pathname,
        pathWithQuery: pathWithQuery,
        protocol: protocol,
        queryParams: queryParams,
        status: status,
        statusText: statusText,
        statusClass: statusClass,
        httpVersion: httpVersion,
        mimeType: mimeType,
        rawContentType: getHeader(resH.map, 'content-type'),
        resourceType: resourceType,
        transferSize: transferSize,
        bodySize: resBodySize,
        contentSize: contentSize,
        headersSize: resHeadersSize,
        reqBodySize: typeof req.bodySize === 'number' && req.bodySize > 0
          ? req.bodySize
          : (postData && postData.text ? postData.text.length : 0),
        time: time,
        timings: timings,
        pageref: typeof e.pageref === 'string' ? e.pageref : '',
        serverIPAddress: typeof e.serverIPAddress === 'string' ? e.serverIPAddress : '',
        connection: typeof e.connection === 'string' ? e.connection : '',
        cache: e.cache || {},
        reqHeaders: reqH.list,
        reqHeaderMap: reqH.map,
        resHeaders: resH.list,
        resHeaderMap: resH.map,
        reqCookies: reqCookies,
        resCookies: resCookies,
        postData: postData,
        responseText: typeof content.text === 'string' ? content.text : '',
        responseEncoding: typeof content.encoding === 'string' ? content.encoding : '',
        redirectURL: redirectURL,
        initiator: e._initiator || null,
        errorText: res._error || e._error || '',
        isCompressed: isCompressed,
        contentEncoding: contentEncoding,
        fromCache: fromCache,
        flags: []
      };
    }

    // Identify primary host & apex domain (from first document entry, else first entry with a host)
    var primaryHost = '';
    var primaryProtocol = '';
    for (var j = 0; j < entries.length; j++) {
      if (entries[j].resourceType === 'document' && entries[j].hostname) {
        primaryHost = entries[j].hostname;
        primaryProtocol = entries[j].protocol;
        break;
      }
    }
    if (!primaryHost) {
      for (var k = 0; k < entries.length; k++) {
        if (entries[k].hostname) {
          primaryHost = entries[k].hostname;
          primaryProtocol = entries[k].protocol;
          break;
        }
      }
    }
    var primaryApex = getApexDomain(primaryHost);

    for (var m = 0; m < entries.length; m++) {
      var ent = entries[m];
      ent.isThirdParty = Boolean(primaryApex && ent.apexDomain && ent.apexDomain !== primaryApex);
    }

    return {
      fileName: fileName || 'capture.har',
      raw: rawHar,
      meta: {
        version: log.version || '1.2',
        creator: log.creator ? { name: log.creator.name || '', version: log.creator.version || '' } : null,
        browser: log.browser ? { name: log.browser.name || '', version: log.browser.version || '' } : null,
        comment: log.comment || '',
        entryCount: entries.length,
        pageCount: pages.length,
        primaryHost: primaryHost,
        primaryApex: primaryApex,
        primaryProtocol: primaryProtocol,
        captureStart: entries.length > 0 ? entries[0].startedDateTime : ''
      },
      pages: pages,
      entries: entries
    };
  }

  function parseHarText(jsonText, fileName) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      throw new Error('The file is empty.');
    }
    var parsed;
    try {
      parsed = safeJsonParse(jsonText, MAX_JSON_DEPTH);
    } catch (err) {
      if (err && /nesting depth/i.test(err.message)) {
        throw err;
      }
      throw new Error('Invalid JSON syntax: ' + err.message);
    }
    return parseHarObject(parsed, fileName);
  }

  return {
    parseHarText: parseHarText,
    parseHarObject: parseHarObject,
    safeJsonParse: safeJsonParse,
    getApexDomain: getApexDomain,
    stripQueryFromUrl: stripQueryFromUrl,
    formatBytes: formatBytes,
    formatMs: formatMs,
    getHeader: getHeader,
    getHeaderAll: getHeaderAll
  };
}));
