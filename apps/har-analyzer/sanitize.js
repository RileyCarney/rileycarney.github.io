/* ============================================================
   sanitize.js — HAR sensitive data redaction engine
   Works in both browser (window.HarSanitize) and Node.js (module.exports)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./har-parse.js'));
  } else {
    root.HarSanitize = factory(root.HarParse);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (HarParse) {
  'use strict';

  var DEFAULT_OPTIONS = {
    redactAuthHeaders: true,
    redactCookies: true,
    redactSensitiveQueryParams: true,
    redactRequestBodies: true,
    dropRequestBodies: false,
    scrubResponseBodies: true,
    dropResponseBodies: false,
    scrubPiiPatterns: true,
    scrubIpAddresses: false,
    stripServerIp: true,
    stripUserAgent: false,
    stripVendorFields: false,
    typedTokens: true,
    customHeaders: [],
    customParams: [],
    customPatterns: []
  };

  var SENSITIVE_HEADER_PATTERNS = [
    /^authorization$/i,
    /^proxy-authorization$/i,
    /^x-api-key$/i,
    /^api-key$/i,
    /^apikey$/i,
    /^x-auth-/i,
    /^x-csrf-/i,
    /^x-xsrf-/i,
    /^x-access-token$/i,
    /^x-refresh-token$/i,
    /^x-id-token$/i,
    /^x-session-/i,
    /^x-amz-security-token$/i,
    /^x-amz-credential$/i,
    /^x-goog-api-key$/i,
    /^cf-access-/i,
    /^x-secret/i,
    /^x-token/i,
    /^www-authenticate$/i,
    /^proxy-authenticate$/i,
    /^x-amz-signature$/i,
    /^x-github-signature/i,
    /^x-hub-signature/i,
    /^stripe-signature$/i,
    /^x-webhook-signature$/i,
    /^x-signature/i,
    /^sec-websocket-key$/i
  ];

  var USER_AGENT_HEADER_RE = /^(?:user-agent|sec-ch-ua.*)$/i;

  var SENSITIVE_PARAM_RE = /(?:(?:^|[_-])(token|access_?token|refresh_?token|id_?token|auth|auth_?token|key|api_?key|apikey|secret|client_?secret|password|passwd|pwd|sig|signature|code|session|session_?id|sid|jwt|bearer|credential|private_?key|sas|x-amz-signature|x-amz-credential|x-amz-security-token|ssn|credit_?card|card_?number|cvv|cvc|pin|passphrase|email)(?:$|[_-]))|(?:Token|Secret|Password|Passwd|ApiKey|AuthToken|SessionId|PrivateKey|Signature|Email)$/i;

  var SENSITIVE_JSON_KEY_RE = /^(?:passwords?|passwd|pwd|passphrase|secrets?|client_?secrets?|webhook_?secrets?|signing_?secrets?|api_?secrets?|access_?keys?|secret_?keys?|secret_?access_?keys?|api_?keys?|apikeys?|tokens?|access_?tokens?|refresh_?tokens?|id_?tokens?|auth_?tokens?|csrf_?tokens?|xsrf_?tokens?|session_?tokens?|auth|authorization|bearer|jwt|cookies?|sessions?|session_?id|sid|private_?keys?|credentials?|sig|signature|sas|key|code|ssn|social_?security|credit_?card|card_?number|cardNumber|cvv|cvc|security_?code|pin|otp|mfa_?code|recovery_?code)$/i;

  var TEXT_MIME_RE = /^(?:text\/|image\/svg\+xml\b|application\/(?:json|.*\+json|xml|.*\+xml|javascript|x-javascript|ecmascript|x-www-form-urlencoded|graphql))/i;

  var MAX_JSON_DEPTH = 128;

  function isUnsafeKey(key) {
    return key === '__proto__' || key === 'constructor' || key === 'prototype';
  }

  function safeJsonParse(jsonText, maxDepth) {
    return HarParse.safeJsonParse(jsonText, maxDepth || MAX_JSON_DEPTH);
  }

  function safeJsonClone(obj) {
    return safeJsonParse(JSON.stringify(obj), MAX_JSON_DEPTH);
  }

  function isValidIpv4(str) {
    var parts = str.split('.');
    if (parts.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
      if (!/^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(parts[i])) return false;
    }
    return true;
  }

  function isValidIpv6(candidate) {
    if (typeof candidate !== 'string' || candidate.indexOf(':') === -1) return false;
    var pctIdx = candidate.indexOf('%');
    var addr = pctIdx !== -1 ? candidate.slice(0, pctIdx) : candidate;
    if (pctIdx !== -1 && !candidate.slice(pctIdx + 1)) return false;
    if (addr.length < 3 || addr.length > 45) return false;

    var dblIdx = addr.indexOf('::');
    if (dblIdx !== -1) {
      if (addr.indexOf('::', dblIdx + 2) !== -1) return false; // at most one ::
      var leftStr = addr.slice(0, dblIdx);
      var rightStr = addr.slice(dblIdx + 2);
      if (leftStr.indexOf('.') !== -1) return false;
      var left = leftStr ? leftStr.split(':') : [];
      var right = rightStr ? rightStr.split(':') : [];
      var total = 0;
      for (var i = 0; i < left.length; i++) {
        if (!/^[0-9a-fA-F]{1,4}$/.test(left[i])) return false;
        total++;
      }
      for (var j = 0; j < right.length; j++) {
        if (j === right.length - 1 && right[j].indexOf('.') !== -1) {
          if (!isValidIpv4(right[j])) return false;
          total += 2;
        } else {
          if (!/^[0-9a-fA-F]{1,4}$/.test(right[j])) return false;
          total++;
        }
      }
      return total >= 1 && total < 8;
    }

    var groups = addr.split(':');
    var count = 0;
    for (var k = 0; k < groups.length; k++) {
      if (k === groups.length - 1 && groups[k].indexOf('.') !== -1) {
        if (!isValidIpv4(groups[k])) return false;
        count += 2;
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(groups[k])) return false;
        count++;
      }
    }
    return count === 8;
  }

  function scrubPemPrivateKeys(str, replacement) {
    var BEGIN_PREFIX = '-----BEGIN ';
    var END_PREFIX = '-----END ';
    var KEY_SUFFIX = 'PRIVATE KEY-----';
    var MAX_PEM_BLOCK = 16384;
    if (str.indexOf(BEGIN_PREFIX) === -1) return { text: str, count: 0 };

    var out = '';
    var pos = 0;
    var hits = 0;
    while (pos < str.length) {
      var bIdx = str.indexOf(BEGIN_PREFIX, pos);
      if (bIdx === -1) {
        out += str.slice(pos);
        break;
      }
      var bEnd = str.indexOf(KEY_SUFFIX, bIdx + BEGIN_PREFIX.length);
      if (bEnd === -1 || bEnd - bIdx > 96 || !/^[A-Z0-9 ]*$/.test(str.slice(bIdx + BEGIN_PREFIX.length, bEnd))) {
        out += str.slice(pos, bIdx + BEGIN_PREFIX.length);
        pos = bIdx + BEGIN_PREFIX.length;
        continue;
      }
      var headerEnd = bEnd + KEY_SUFFIX.length;
      var eIdx = str.indexOf(END_PREFIX, headerEnd);
      if (eIdx === -1) {
        // No closing END anywhere in remainder — linear O(N) exit
        out += str.slice(pos);
        break;
      }
      if (eIdx - headerEnd > MAX_PEM_BLOCK) {
        out += str.slice(pos, headerEnd);
        pos = headerEnd;
        continue;
      }
      var eEnd = str.indexOf(KEY_SUFFIX, eIdx + END_PREFIX.length);
      if (eEnd === -1 || eEnd - eIdx > 96 || !/^[A-Z0-9 ]*$/.test(str.slice(eIdx + END_PREFIX.length, eEnd))) {
        out += str.slice(pos, headerEnd);
        pos = headerEnd;
        continue;
      }
      out += str.slice(pos, bIdx) + replacement;
      pos = eEnd + KEY_SUFFIX.length;
      hits++;
    }
    return { text: out, count: hits };
  }

  function makeToken(options, type) {
    return options.typedTokens && type ? '[REDACTED:' + type + ']' : '[REDACTED]';
  }

  function isAlreadyRedacted(val) {
    return typeof val === 'string' && /^\[REDACTED(?::[a-z0-9_-]+)?\]$/.test(val.trim());
  }

  function luhnValid(digits) {
    var sum = 0;
    var shouldDouble = false;
    for (var i = digits.length - 1; i >= 0; i--) {
      var d = digits.charCodeAt(i) - 48;
      if (d < 0 || d > 9) return false;
      if (shouldDouble) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  function maskSnippet(str) {
    if (typeof str !== 'string') return '';
    var clean = str.replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (clean.length <= 12) return '[REDACTED (' + clean.length + ' chars)]';
    return clean.slice(0, 2) + '… (' + clean.length + ' chars)';
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function parseListOption(val) {
    if (Array.isArray(val)) {
      return val.map(function (s) { return String(s || '').trim(); }).filter(Boolean);
    }
    if (typeof val === 'string') {
      return val.split(/[\n,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    return [];
  }

  function decodeBase64Utf8(b64) {
    try {
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(b64, 'base64').toString('utf8');
      }
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch (_) {
      return null;
    }
  }

  function encodeBase64Utf8(str) {
    try {
      if (typeof Buffer !== 'undefined') {
        return Buffer.from(str, 'utf8').toString('base64');
      }
      var bytes = new TextEncoder().encode(str);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin);
    } catch (_) {
      return null;
    }
  }

  function sanitizeHar(rawHar, userOptions) {
    if (!rawHar || typeof rawHar !== 'object' || !rawHar.log || !Array.isArray(rawHar.log.entries)) {
      throw new Error('Invalid HAR object provided to sanitizer.');
    }

    var options = Object.assign({}, DEFAULT_OPTIONS, userOptions || {});
    var customHeaderSet = new Set(parseListOption(options.customHeaders).map(function (h) { return h.toLowerCase(); }));
    var customParamSet = new Set(parseListOption(options.customParams).map(function (p) { return p.toLowerCase(); }));
    var customLiterals = parseListOption(options.customPatterns);
    var customLiteralRegexes = customLiterals.map(function (lit) {
      return new RegExp(escapeRegex(lit), 'gi');
    });

    // Deep clone — never mutate the caller's object
    var cloned = safeJsonClone(rawHar);

    var report = {
      totalRedactions: 0,
      entriesModified: 0,
      countsByCategory: {
        headers: 0,
        cookies: 0,
        queryParams: 0,
        requestBodies: 0,
        responseBodies: 0,
        piiPatterns: 0,
        metadata: 0
      },
      samples: []
    };

    var MAX_SAMPLES = 20;

    function record(category, entryIndex, urlNoQuery, field, beforeVal, afterVal, count) {
      var n = typeof count === 'number' && count > 0 ? count : 1;
      report.totalRedactions += n;
      if (report.countsByCategory[category] !== undefined) {
        report.countsByCategory[category] += n;
      }
      if (report.samples.length < MAX_SAMPLES && beforeVal !== afterVal) {
        report.samples.push({
          entryIndex: entryIndex,
          category: category,
          field: field,
          url: urlNoQuery || '(metadata)',
          beforeMasked: maskSnippet(String(beforeVal || '')),
          after: String(afterVal || '').slice(0, 80)
        });
      }
    }

    function isSensitiveHeader(name) {
      if (!name) return false;
      var lower = name.toLowerCase();
      if (customHeaderSet.has(lower)) return true;
      for (var i = 0; i < SENSITIVE_HEADER_PATTERNS.length; i++) {
        if (SENSITIVE_HEADER_PATTERNS[i].test(name)) return true;
      }
      return false;
    }

    function isSensitiveParam(name) {
      if (!name) return false;
      var lower = name.toLowerCase();
      if (customParamSet.has(lower)) return true;
      return SENSITIVE_PARAM_RE.test(name);
    }

    function scrubTextPatterns(text) {
      if (typeof text !== 'string' || !text) return { text: text, count: 0 };
      var out = text;
      var hits = 0;

      function replaceAll(re, tokenType, validator) {
        out = out.replace(re, function (match) {
          if (validator && !validator(match)) return match;
          hits++;
          return makeToken(options, tokenType);
        });
      }

      // Custom literal patterns always apply if configured
      for (var c = 0; c < customLiteralRegexes.length; c++) {
        replaceAll(customLiteralRegexes[c], 'custom');
      }

      if (options.scrubPiiPatterns) {
        // PEM Private keys (bounded linear scanner)
        var pemRes = scrubPemPrivateKeys(out, makeToken(options, 'private-key'));
        if (pemRes.count > 0) {
          out = pemRes.text;
          hits += pemRes.count;
        }
        // JWTs
        replaceAll(/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, 'jwt');
        // Bearer / Basic tokens
        out = out.replace(/\b(Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{8,})/gi, function (m, scheme, tok) {
          if (isAlreadyRedacted(tok)) return m;
          hits++;
          return scheme + ' ' + makeToken(options, 'token');
        });
        // AWS Access Key IDs
        replaceAll(/\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g, 'aws-key');
        // GitHub tokens
        replaceAll(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, 'api-key');
        replaceAll(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, 'api-key');
        // Slack tokens
        replaceAll(/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, 'api-key');
        // Stripe keys
        replaceAll(/\b[sr]k_(?:live|test)_[A-Za-z0-9]{16,}\b/g, 'api-key');
        // Google API keys
        replaceAll(/\bAIza[0-9A-Za-z_-]{35}\b/g, 'api-key');
        // OpenAI / Anthropic keys
        replaceAll(/\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g, 'api-key');
        // Email addresses
        replaceAll(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'email');
        // US SSN (XXX-XX-XXXX)
        replaceAll(/\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, 'ssn');
        // Credit card numbers with Luhn validation
        replaceAll(/\b(?:\d[ -]*?){13,19}\b/g, 'card', function (match) {
          var digits = match.replace(/[^0-9]/g, '');
          if (digits.length < 13 || digits.length > 19) return false;
          // Exclude obvious timestamps / repeated single digits
          if (/^(\d)\1+$/.test(digits)) return false;
          return luhnValid(digits);
        });
      }

      if (options.scrubIpAddresses) {
        // IPv6 (full, compressed ::, IPv4-mapped ::ffff:..., optional %zone) — before IPv4
        replaceAll(/(?<![A-Za-z0-9:.])[0-9a-fA-F:.]{3,45}(?:%[0-9A-Za-z._-]+)?(?![A-Za-z0-9:.])/g, 'ip', isValidIpv6);
        // IPv4
        replaceAll(/\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g, 'ip');
      }

      return { text: out, count: hits };
    }

    function scrubUrl(rawUrl) {
      if (typeof rawUrl !== 'string' || !rawUrl) return { url: rawUrl, count: 0 };
      var changed = 0;

      // Split hash fragment first (e.g. #access_token=...)
      var hashIdx = rawUrl.indexOf('#');
      var baseAndQuery = hashIdx !== -1 ? rawUrl.slice(0, hashIdx) : rawUrl;
      var hashPart = hashIdx !== -1 ? rawUrl.slice(hashIdx + 1) : null;

      var qIdx = baseAndQuery.indexOf('?');
      var basePart = qIdx !== -1 ? baseAndQuery.slice(0, qIdx) : baseAndQuery;
      var queryPart = qIdx !== -1 ? baseAndQuery.slice(qIdx + 1) : null;

      function scrubParamString(paramStr) {
        if (!paramStr) return paramStr;
        var pairs = paramStr.split('&');
        var outPairs = [];
        for (var i = 0; i < pairs.length; i++) {
          var pair = pairs[i];
          var eqIdx = pair.indexOf('=');
          if (eqIdx === -1) {
            var scrubbedSolo = scrubTextPatterns(pair);
            changed += scrubbedSolo.count;
            outPairs.push(scrubbedSolo.text);
            continue;
          }
          var rawKey = pair.slice(0, eqIdx);
          var rawVal = pair.slice(eqIdx + 1);
          var decodedKey;
          var decodedVal;
          try { decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' ')); } catch (_) { decodedKey = rawKey; }
          try { decodedVal = decodeURIComponent(rawVal.replace(/\+/g, ' ')); } catch (_) { decodedVal = rawVal; }

          if (options.redactSensitiveQueryParams && isSensitiveParam(decodedKey) && rawVal && !isAlreadyRedacted(decodedVal)) {
            changed++;
            outPairs.push(rawKey + '=' + makeToken(options, 'param'));
          } else {
            var resVal = scrubTextPatterns(decodedVal);
            if (resVal.count > 0) {
              changed += resVal.count;
              outPairs.push(rawKey + '=' + encodeURIComponent(resVal.text));
            } else {
              var resRaw = scrubTextPatterns(rawVal);
              if (resRaw.count > 0) {
                changed += resRaw.count;
                outPairs.push(rawKey + '=' + resRaw.text);
              } else {
                outPairs.push(pair);
              }
            }
          }
        }
        return outPairs.join('&');
      }

      // Strip URL userinfo credentials (e.g. https://user:pass@host/path) before pattern scrubbing
      basePart = basePart.replace(/^([a-z][a-z0-9+.-]*:\/\/)([^/?#@]+)@/i, function (_m, scheme) {
        changed++;
        return scheme + makeToken(options, 'auth') + '@';
      });

      // Scrub base URL path too for embedded emails/tokens/custom literals
      var baseRes = scrubTextPatterns(basePart);
      changed += baseRes.count;
      basePart = baseRes.text;

      if (queryPart !== null) {
        queryPart = scrubParamString(queryPart);
      }
      if (hashPart !== null) {
        if (hashPart.indexOf('=') !== -1) {
          hashPart = scrubParamString(hashPart);
        } else {
          var hRes = scrubTextPatterns(hashPart);
          changed += hRes.count;
          hashPart = hRes.text;
        }
      }

      var rebuilt = basePart + (queryPart !== null ? '?' + queryPart : '') + (hashPart !== null ? '#' + hashPart : '');
      return { url: rebuilt, count: changed };
    }

    function scrubJsonRecursive(node, state, forceRedact) {
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) {
          node[i] = scrubJsonRecursive(node[i], state, forceRedact);
        }
        return node;
      }
      if (node && typeof node === 'object') {
        var keys = Object.keys(node);
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          if (isUnsafeKey(key) || !Object.prototype.hasOwnProperty.call(node, key)) continue;
          var val = node[key];
          var isSensKey = SENSITIVE_JSON_KEY_RE.test(key) || customParamSet.has(key.toLowerCase());
          var nextForce = Boolean(forceRedact || isSensKey);
          if (nextForce && val !== null && val !== undefined && typeof val !== 'object') {
            var strVal = String(val);
            if (strVal && !isAlreadyRedacted(strVal)) {
              node[key] = makeToken(options, 'secret');
              state.keyHits++;
              if (!state.firstField) {
                state.firstField = key;
                state.firstBefore = strVal;
                state.firstAfter = node[key];
              }
              continue;
            }
          }
          node[key] = scrubJsonRecursive(val, state, nextForce);
        }
        return node;
      }
      if (forceRedact && (typeof node === 'string' || typeof node === 'number')) {
        var leafStr = String(node);
        if (leafStr && !isAlreadyRedacted(leafStr)) {
          var redTok = makeToken(options, 'secret');
          state.keyHits++;
          if (!state.firstField) {
            state.firstField = 'json-value';
            state.firstBefore = leafStr;
            state.firstAfter = redTok;
          }
          return redTok;
        }
      }
      if (typeof node === 'string') {
        var res = scrubTextPatterns(node);
        if (res.count > 0) {
          state.piiHits += res.count;
          if (!state.firstField) {
            state.firstField = 'json-value';
            state.firstBefore = node;
            state.firstAfter = res.text;
          }
          return res.text;
        }
      }
      return node;
    }

    function scrubBodyText(text, mimeType, category, entryIndex, urlNoQuery, isRequest) {
      if (typeof text !== 'string' || !text) return { text: text, modified: false };
      var mime = (mimeType || '').toLowerCase();
      var trimmed = text.trim();

      // 1. JSON body
      if (mime.indexOf('json') !== -1 || trimmed[0] === '{' || trimmed[0] === '[') {
        try {
          var parsed = safeJsonParse(text, MAX_JSON_DEPTH);
          var state = { keyHits: 0, piiHits: 0, firstField: '', firstBefore: '', firstAfter: '' };
          scrubJsonRecursive(parsed, state, false);
          if (state.keyHits > 0 || state.piiHits > 0) {
            if (state.keyHits > 0) {
              record(category, entryIndex, urlNoQuery, (isRequest ? 'request.postData.' : 'response.json.') + state.firstField, state.firstBefore, state.firstAfter, state.keyHits);
            }
            if (state.piiHits > 0) {
              record('piiPatterns', entryIndex, urlNoQuery, (isRequest ? 'request.postData' : 'response.body') + ' (pattern)', state.firstBefore, state.firstAfter, state.piiHits);
            }
            return { text: JSON.stringify(parsed), modified: true };
          }
          return { text: text, modified: false };
        } catch (_) {
          // Fall through to form/plain text scrubbing
        }
      }

      // 2. Form-urlencoded body
      if (mime.indexOf('x-www-form-urlencoded') !== -1) {
        var pairs = text.split('&');
        var formHits = 0;
        var piiHits = 0;
        var sampleBefore = '';
        var sampleField = '';
        var outPairs = pairs.map(function (pair) {
          var eq = pair.indexOf('=');
          if (eq === -1) {
            var s = scrubTextPatterns(pair);
            piiHits += s.count;
            return s.text;
          }
          var k = pair.slice(0, eq);
          var v = pair.slice(eq + 1);
          var decK, decV;
          try { decK = decodeURIComponent(k.replace(/\+/g, ' ')); } catch (_) { decK = k; }
          try { decV = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (_) { decV = v; }
          if (isSensitiveParam(decK) && v && !isAlreadyRedacted(decV)) {
            formHits++;
            if (!sampleField) { sampleField = decK; sampleBefore = decV; }
            return k + '=' + makeToken(options, 'field');
          }
          var sv = scrubTextPatterns(decV);
          if (sv.count > 0) {
            piiHits += sv.count;
            if (!sampleField) { sampleField = decK; sampleBefore = decV; }
            return k + '=' + encodeURIComponent(sv.text);
          }
          return pair;
        });
        if (formHits > 0) {
          record(category, entryIndex, urlNoQuery, 'postData.form.' + sampleField, sampleBefore, makeToken(options, 'field'), formHits);
        }
        if (piiHits > 0) {
          record('piiPatterns', entryIndex, urlNoQuery, 'postData.form (pattern)', sampleBefore, makeToken(options, 'pii'), piiHits);
        }
        return { text: outPairs.join('&'), modified: formHits > 0 || piiHits > 0 };
      }

      // 3. Plain / HTML / XML / JS / other text
      var pRes = scrubTextPatterns(text);
      if (pRes.count > 0) {
        record('piiPatterns', entryIndex, urlNoQuery, isRequest ? 'request.postData' : 'response.content.text', text.slice(0, 60), makeToken(options, 'pattern'), pRes.count);
        return { text: pRes.text, modified: true };
      }
      return { text: text, modified: false };
    }

    function stripVendorFromObject(obj, entryIndex, urlNoQuery) {
      if (!obj || typeof obj !== 'object') return false;
      var changed = false;
      if (Array.isArray(obj)) {
        for (var i = 0; i < obj.length; i++) {
          if (stripVendorFromObject(obj[i], entryIndex, urlNoQuery)) changed = true;
        }
        return changed;
      }
      var keys = Object.keys(obj);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (isUnsafeKey(key) || !Object.prototype.hasOwnProperty.call(obj, key)) continue;
        if (key[0] === '_' || key === 'comment') {
          var prev = obj[key];
          delete obj[key];
          if (prev !== undefined && prev !== '') {
            record('metadata', entryIndex, urlNoQuery, key, String(prev), '(removed)', 1);
            changed = true;
          }
        } else if (obj[key] && typeof obj[key] === 'object') {
          if (stripVendorFromObject(obj[key], entryIndex, urlNoQuery)) changed = true;
        }
      }
      return changed;
    }

    // Scrub top-level pages URLs/titles if needed
    if (Array.isArray(cloned.log.pages)) {
      for (var p = 0; p < cloned.log.pages.length; p++) {
        var page = cloned.log.pages[p];
        if (page && typeof page.title === 'string') {
          var pt = scrubUrl(page.title);
          if (pt.count > 0) {
            record('queryParams', 0, 'page.title', 'log.pages[' + p + '].title', page.title, pt.url, pt.count);
            page.title = pt.url;
          }
        }
      }
    }

    if (options.stripVendorFields) {
      if (cloned.log.comment) {
        record('metadata', 0, '(log)', 'log.comment', cloned.log.comment, '(removed)', 1);
        delete cloned.log.comment;
      }
      Object.keys(cloned.log).forEach(function (k) {
        if (k[0] === '_') {
          delete cloned.log[k];
          record('metadata', 0, '(log)', 'log.' + k, '(vendor)', '(removed)', 1);
        }
      });
    }

    // Process each entry
    var entries = cloned.log.entries;
    for (var idx = 0; idx < entries.length; idx++) {
      var entry = entries[idx];
      if (!entry || typeof entry !== 'object') continue;
      var entryNum = idx + 1;
      var req = entry.request && typeof entry.request === 'object' ? entry.request : {};
      var res = entry.response && typeof entry.response === 'object' ? entry.response : {};
      var urlNoQuery = HarParse.stripQueryFromUrl(req.url || '');
      var entryChanged = false;

      // 1. Request URL & QueryString
      if (typeof req.url === 'string' && req.url) {
        var urlRes = scrubUrl(req.url);
        if (urlRes.count > 0) {
          record('queryParams', entryNum, urlNoQuery, 'request.url', req.url, urlRes.url, urlRes.count);
          req.url = urlRes.url;
          entryChanged = true;
        }
      }

      if (Array.isArray(req.queryString)) {
        for (var qi = 0; qi < req.queryString.length; qi++) {
          var q = req.queryString[qi];
          if (!q || typeof q.value !== 'string') continue;
          if (options.redactSensitiveQueryParams && isSensitiveParam(q.name) && q.value && !isAlreadyRedacted(q.value)) {
            var tokQ = makeToken(options, 'param');
            record('queryParams', entryNum, urlNoQuery, 'queryString.' + q.name, q.value, tokQ, 1);
            q.value = tokQ;
            entryChanged = true;
          } else {
            var qScrub = scrubTextPatterns(q.value);
            if (qScrub.count > 0) {
              record('piiPatterns', entryNum, urlNoQuery, 'queryString.' + q.name, q.value, qScrub.text, qScrub.count);
              q.value = qScrub.text;
              entryChanged = true;
            }
          }
        }
      }

      // 2. Response redirectURL
      if (typeof res.redirectURL === 'string' && res.redirectURL) {
        var redirRes = scrubUrl(res.redirectURL);
        if (redirRes.count > 0) {
          record('queryParams', entryNum, urlNoQuery, 'response.redirectURL', res.redirectURL, redirRes.url, redirRes.count);
          res.redirectURL = redirRes.url;
          entryChanged = true;
        }
      }

      // 3. Request & Response Headers
      function processHeaders(headers, prefix) {
        if (!Array.isArray(headers)) return;
        for (var hi = 0; hi < headers.length; hi++) {
          var h = headers[hi];
          if (!h || typeof h.name !== 'string') continue;
          var val = h.value != null ? String(h.value) : '';
          if (!val || isAlreadyRedacted(val)) continue;

          if (/^(?:set-)?cookie$/i.test(h.name)) {
            if (options.redactCookies) {
              var tokCookieH = makeToken(options, 'cookie');
              record('cookies', entryNum, urlNoQuery, prefix + '.header.' + h.name, val, tokCookieH, 1);
              h.value = tokCookieH;
              entryChanged = true;
            }
            continue;
          }

          if (options.redactAuthHeaders && isSensitiveHeader(h.name)) {
            var tokH = makeToken(options, 'header');
            record('headers', entryNum, urlNoQuery, prefix + '.header.' + h.name, val, tokH, 1);
            h.value = tokH;
            entryChanged = true;
            continue;
          }

          if (options.stripUserAgent && USER_AGENT_HEADER_RE.test(h.name)) {
            var tokUa = makeToken(options, 'user-agent');
            record('metadata', entryNum, urlNoQuery, prefix + '.header.' + h.name, val, tokUa, 1);
            h.value = tokUa;
            entryChanged = true;
            continue;
          }

          var hLower = h.name.toLowerCase();
          if (hLower === 'referer' || hLower === 'referrer' || hLower === 'location' || hLower === 'origin') {
            var hUrl = scrubUrl(val);
            if (hUrl.count > 0) {
              record('queryParams', entryNum, urlNoQuery, prefix + '.header.' + h.name, val, hUrl.url, hUrl.count);
              h.value = hUrl.url;
              entryChanged = true;
              continue;
            }
          }

          // Catch any leaked secrets / custom patterns in arbitrary headers
          var hPii = scrubTextPatterns(val);
          if (hPii.count > 0) {
            record('piiPatterns', entryNum, urlNoQuery, prefix + '.header.' + h.name, val, hPii.text, hPii.count);
            h.value = hPii.text;
            entryChanged = true;
          }
        }
      }

      processHeaders(req.headers, 'request');
      processHeaders(res.headers, 'response');

      // 4. Cookies arrays
      function processCookies(cookies, prefix) {
        if (!options.redactCookies || !Array.isArray(cookies)) return;
        for (var ci = 0; ci < cookies.length; ci++) {
          var c = cookies[ci];
          if (!c || typeof c !== 'object') continue;
          if (c.value && !isAlreadyRedacted(String(c.value))) {
            var tokC = makeToken(options, 'cookie');
            record('cookies', entryNum, urlNoQuery, prefix + '.cookie.' + (c.name || ci), String(c.value), tokC, 1);
            c.value = tokC;
            entryChanged = true;
          }
        }
      }

      processCookies(req.cookies, 'request');
      processCookies(res.cookies, 'response');

      // 5. Request postData
      if (req.postData && typeof req.postData === 'object') {
        if (options.dropRequestBodies) {
          if (req.postData.text && !isAlreadyRedacted(req.postData.text)) {
            var tokRb = makeToken(options, 'request-body');
            record('requestBodies', entryNum, urlNoQuery, 'request.postData.text', req.postData.text, tokRb, 1);
            req.postData.text = tokRb;
            if (req.postData.encoding) delete req.postData.encoding;
            entryChanged = true;
          }
          if (Array.isArray(req.postData.params)) {
            for (var pi = 0; pi < req.postData.params.length; pi++) {
              var prm = req.postData.params[pi];
              if (prm && prm.value && !isAlreadyRedacted(String(prm.value))) {
                var tokP = makeToken(options, 'request-body');
                record('requestBodies', entryNum, urlNoQuery, 'request.postData.param.' + (prm.name || pi), String(prm.value), tokP, 1);
                prm.value = tokP;
                entryChanged = true;
              }
            }
          }
        } else if (options.redactRequestBodies) {
          if (typeof req.postData.text === 'string' && req.postData.text) {
            var reqMime = req.postData.mimeType || '';
            if (!reqMime && Array.isArray(req.headers)) {
              for (var rhm = 0; rhm < req.headers.length; rhm++) {
                if (req.headers[rhm] && /^content-type$/i.test(req.headers[rhm].name || '')) {
                  reqMime = String(req.headers[rhm].value || '');
                  break;
                }
              }
            }
            if (String(req.postData.encoding || '').toLowerCase() === 'base64') {
              if (TEXT_MIME_RE.test(reqMime)) {
                var decodedReq = decodeBase64Utf8(req.postData.text);
                if (decodedReq !== null) {
                  var decReqScrub = scrubBodyText(decodedReq, reqMime, 'requestBodies', entryNum, urlNoQuery, true);
                  if (decReqScrub.modified) {
                    var reEncodedReq = encodeBase64Utf8(decReqScrub.text);
                    if (reEncodedReq !== null) {
                      req.postData.text = reEncodedReq;
                    } else {
                      req.postData.text = decReqScrub.text;
                      delete req.postData.encoding;
                    }
                    entryChanged = true;
                  }
                }
              }
            } else {
              var rbRes = scrubBodyText(req.postData.text, reqMime, 'requestBodies', entryNum, urlNoQuery, true);
              if (rbRes.modified) {
                req.postData.text = rbRes.text;
                entryChanged = true;
              }
            }
          }
          if (Array.isArray(req.postData.params)) {
            for (var p2 = 0; p2 < req.postData.params.length; p2++) {
              var prm2 = req.postData.params[p2];
              if (!prm2 || typeof prm2.value !== 'string' || !prm2.value) continue;
              if (isSensitiveParam(prm2.name) && !isAlreadyRedacted(prm2.value)) {
                var tokP2 = makeToken(options, 'field');
                record('requestBodies', entryNum, urlNoQuery, 'request.postData.param.' + prm2.name, prm2.value, tokP2, 1);
                prm2.value = tokP2;
                entryChanged = true;
              } else {
                var prmScrub = scrubTextPatterns(prm2.value);
                if (prmScrub.count > 0) {
                  record('piiPatterns', entryNum, urlNoQuery, 'request.postData.param.' + prm2.name, prm2.value, prmScrub.text, prmScrub.count);
                  prm2.value = prmScrub.text;
                  entryChanged = true;
                }
              }
            }
          }
        }
      }

      // 6. Response content
      if (res.content && typeof res.content === 'object' && typeof res.content.text === 'string' && res.content.text) {
        if (options.dropResponseBodies) {
          if (!isAlreadyRedacted(res.content.text)) {
            var tokRespDrop = makeToken(options, 'response-body');
            record('responseBodies', entryNum, urlNoQuery, 'response.content.text', res.content.text, tokRespDrop, 1);
            res.content.text = tokRespDrop;
            if (res.content.encoding) delete res.content.encoding;
            entryChanged = true;
          }
        } else if (options.scrubResponseBodies) {
          var contentMime = res.content.mimeType || '';
          if (!contentMime && Array.isArray(res.headers)) {
            for (var shm = 0; shm < res.headers.length; shm++) {
              if (res.headers[shm] && /^content-type$/i.test(res.headers[shm].name || '')) {
                contentMime = String(res.headers[shm].value || '');
                break;
              }
            }
          }
          if (String(res.content.encoding || '').toLowerCase() === 'base64') {
            if (TEXT_MIME_RE.test(contentMime)) {
              var decoded = decodeBase64Utf8(res.content.text);
              if (decoded !== null) {
                var decScrub = scrubBodyText(decoded, contentMime, 'responseBodies', entryNum, urlNoQuery, false);
                if (decScrub.modified) {
                  var reEncoded = encodeBase64Utf8(decScrub.text);
                  if (reEncoded !== null) {
                    res.content.text = reEncoded;
                  } else {
                    res.content.text = decScrub.text;
                    delete res.content.encoding;
                  }
                  entryChanged = true;
                }
              }
            }
          } else {
            var respScrub = scrubBodyText(res.content.text, contentMime, 'responseBodies', entryNum, urlNoQuery, false);
            if (respScrub.modified) {
              res.content.text = respScrub.text;
              entryChanged = true;
            }
          }
        }
      }

      // 7. Metadata stripping
      if (options.stripServerIp) {
        if (entry.serverIPAddress) {
          var tokIp = makeToken(options, 'ip');
          record('metadata', entryNum, urlNoQuery, 'entry.serverIPAddress', entry.serverIPAddress, tokIp, 1);
          entry.serverIPAddress = tokIp;
          entryChanged = true;
        }
        if (entry.connection) {
          delete entry.connection;
          record('metadata', entryNum, urlNoQuery, 'entry.connection', '(connection-id)', '(removed)', 1);
          entryChanged = true;
        }
      }

      if (options.stripVendorFields) {
        if (stripVendorFromObject(entry, entryNum, urlNoQuery)) {
          entryChanged = true;
        }
      } else {
        if (entry._initiator && typeof entry._initiator === 'object') {
          var scrubInitiatorNode = function (node) {
            if (Array.isArray(node)) {
              for (var ii = 0; ii < node.length; ii++) {
                scrubInitiatorNode(node[ii]);
              }
              return;
            }
            if (!node || typeof node !== 'object') return;
            var ikeys = Object.keys(node);
            for (var ik = 0; ik < ikeys.length; ik++) {
              var ikey = ikeys[ik];
              if (isUnsafeKey(ikey) || !Object.prototype.hasOwnProperty.call(node, ikey)) continue;
              var ival = node[ikey];
              if (typeof ival === 'string' && ival) {
                if (/^(?:https?|wss?):\/\//i.test(ival) || ikey === 'url') {
                  var iUrlRes = scrubUrl(ival);
                  if (iUrlRes.count > 0) {
                    record('queryParams', entryNum, urlNoQuery, 'entry._initiator.' + ikey, ival, iUrlRes.url, iUrlRes.count);
                    node[ikey] = iUrlRes.url;
                    entryChanged = true;
                  }
                } else {
                  var iTxtRes = scrubTextPatterns(ival);
                  if (iTxtRes.count > 0) {
                    record('piiPatterns', entryNum, urlNoQuery, 'entry._initiator.' + ikey, ival, iTxtRes.text, iTxtRes.count);
                    node[ikey] = iTxtRes.text;
                    entryChanged = true;
                  }
                }
              } else if (ival && typeof ival === 'object') {
                scrubInitiatorNode(ival);
              }
            }
          };
          scrubInitiatorNode(entry._initiator);
        }

        if (Array.isArray(entry._webSocketMessages)) {
          for (var wm = 0; wm < entry._webSocketMessages.length; wm++) {
            var msg = entry._webSocketMessages[wm];
            if (!msg || typeof msg !== 'object' || typeof msg.data !== 'string' || !msg.data) continue;
            if (options.dropResponseBodies || options.dropRequestBodies) {
              if (!isAlreadyRedacted(msg.data)) {
                var prevWs = msg.data;
                msg.data = makeToken(options, 'websocket-message');
                record('responseBodies', entryNum, urlNoQuery, 'entry._webSocketMessages[' + wm + '].data', prevWs, msg.data, 1);
                entryChanged = true;
              }
            } else if (options.scrubResponseBodies || options.redactRequestBodies || options.scrubPiiPatterns) {
              var wsRes = scrubBodyText(msg.data, '', 'responseBodies', entryNum, urlNoQuery, false);
              if (wsRes.modified) {
                msg.data = wsRes.text;
                entryChanged = true;
              }
            }
          }
        }
      }

      if (entryChanged) {
        report.entriesModified++;
      }
    }

    return {
      sanitizedHar: cloned,
      report: report,
      options: options
    };
  }

  function sanitizeFileBase(name, fallback) {
    var raw = String(name || '').trim();
    var slashIdx = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
    if (slashIdx !== -1) raw = raw.slice(slashIdx + 1);
    raw = raw.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
    if (!raw) return fallback || 'capture.har';
    return raw.length > 180 ? raw.slice(0, 180) : raw;
  }

  function makeSanitizedFileName(originalName) {
    var base = sanitizeFileBase(originalName, 'capture.har');
    if (/\.sanitized\.har$/i.test(base)) return base;
    if (/\.har$/i.test(base)) return base.replace(/\.har$/i, '.sanitized.har');
    if (/\.json$/i.test(base)) return base.replace(/\.json$/i, '.sanitized.har');
    return base + '.sanitized.har';
  }

  return {
    DEFAULT_OPTIONS: DEFAULT_OPTIONS,
    sanitizeHar: sanitizeHar,
    makeSanitizedFileName: makeSanitizedFileName,
    luhnValid: luhnValid
  };
}));
