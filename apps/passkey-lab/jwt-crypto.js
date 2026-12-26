/* ============================================================
   jwt-crypto.js — JWT/JWS/JWK parser, security linter & verifier
   UMD: window.JwtCrypto / module.exports
   Enforces explicit algorithm/key matching, rejects alg:"none",
   flags HS* public-key confusion, and never fetches jku/x5u URLs.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./base64-util.js'), require('./cbor-der.js'));
  } else {
    root.JwtCrypto = factory(root.Base64Util, root.CborDer);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Base64Util, CborDer) {
  'use strict';

  var MAX_TOKEN_LENGTH = 65536;
  var MAX_HEADER_LENGTH = 8192;
  var DEFAULT_CLOCK_SKEW_SEC = 60;

  var SUPPORTED_VERIFY_ALGS = {
    RS256: { kty: 'RSA', importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verifyParams: { name: 'RSASSA-PKCS1-v1_5' } },
    RS384: { kty: 'RSA', importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' }, verifyParams: { name: 'RSASSA-PKCS1-v1_5' } },
    RS512: { kty: 'RSA', importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' }, verifyParams: { name: 'RSASSA-PKCS1-v1_5' } },
    PS256: { kty: 'RSA', importParams: { name: 'RSA-PSS', hash: 'SHA-256' }, verifyParams: { name: 'RSA-PSS', saltLength: 32 } },
    PS384: { kty: 'RSA', importParams: { name: 'RSA-PSS', hash: 'SHA-384' }, verifyParams: { name: 'RSA-PSS', saltLength: 48 } },
    PS512: { kty: 'RSA', importParams: { name: 'RSA-PSS', hash: 'SHA-512' }, verifyParams: { name: 'RSA-PSS', saltLength: 64 } },
    ES256: { kty: 'EC', crv: 'P-256', sigLen: 64, importParams: { name: 'ECDSA', namedCurve: 'P-256' }, verifyParams: { name: 'ECDSA', hash: 'SHA-256' } },
    ES384: { kty: 'EC', crv: 'P-384', sigLen: 96, importParams: { name: 'ECDSA', namedCurve: 'P-384' }, verifyParams: { name: 'ECDSA', hash: 'SHA-384' } },
    ES512: { kty: 'EC', crv: 'P-521', sigLen: 132, importParams: { name: 'ECDSA', namedCurve: 'P-521' }, verifyParams: { name: 'ECDSA', hash: 'SHA-512' } },
    EdDSA: { kty: 'OKP', crv: 'Ed25519', sigLen: 64, importParams: { name: 'Ed25519' }, verifyParams: { name: 'Ed25519' } }
  };

  var SYMMETRIC_ALGS = { HS256: true, HS384: true, HS512: true };
  var PRIVATE_JWK_FIELDS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];

  function parseJwt(tokenInput) {
    var errors = [];
    var warnings = [];
    var raw = String(tokenInput || '').trim();
    if (!raw) {
      return { validStructure: false, errors: ['JWT input is empty.'], warnings: warnings };
    }
    if (raw.length > MAX_TOKEN_LENGTH) {
      return { validStructure: false, errors: ['JWT exceeds maximum length (' + MAX_TOKEN_LENGTH + ' bytes).'], warnings: warnings };
    }
    if (/\s/.test(raw)) {
      warnings.push('JWT contains whitespace characters that were stripped.');
      raw = raw.replace(/\s+/g, '');
    }

    var parts = raw.split('.');
    if (parts.length === 5) {
      return {
        validStructure: false,
        kind: 'JWE',
        parts: parts,
        errors: ['This is a 5-part JWE (encrypted token). Decryption requires the recipient private key and is not supported in this verifier.'],
        warnings: warnings
      };
    }
    if (parts.length !== 3) {
      return {
        validStructure: false,
        parts: parts,
        errors: ['Expected a 3-part dot-separated JWS/JWT (header.payload.signature), got ' + parts.length + ' segment(s).'],
        warnings: warnings
      };
    }

    var header = null;
    var payload = null;
    var headerText = '';
    var payloadText = '';
    var signatureBytes = new Uint8Array(0);

    try {
      var hBytes = Base64Util.base64UrlToBytes(parts[0]);
      headerText = Base64Util.bytesToUtf8(hBytes, { fatal: true });
      if (headerText.length > MAX_HEADER_LENGTH) {
        warnings.push('Oversized JWT header (' + headerText.length + ' chars).');
      }
      header = JSON.parse(headerText);
      if (!header || typeof header !== 'object' || Array.isArray(header)) {
        errors.push('JWT header must be a JSON object.');
        header = null;
      }
    } catch (err) {
      errors.push('Invalid JWT header: ' + err.message);
    }

    try {
      var pBytes = Base64Util.base64UrlToBytes(parts[1]);
      payloadText = Base64Util.bytesToUtf8(pBytes, { fatal: true });
      payload = JSON.parse(payloadText);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        errors.push('JWT payload must be a JSON object.');
        payload = null;
      }
    } catch (err) {
      errors.push('Invalid JWT payload: ' + err.message);
    }

    try {
      signatureBytes = parts[2].length > 0 ? Base64Util.base64UrlToBytes(parts[2]) : new Uint8Array(0);
    } catch (err) {
      errors.push('Invalid JWT signature encoding: ' + err.message);
    }

    var signingInput = Base64Util.utf8ToBytes(parts[0] + '.' + parts[1]);

    return {
      validStructure: errors.length === 0,
      kind: 'JWS',
      raw: raw,
      parts: parts,
      header: header,
      headerText: headerText,
      payload: payload,
      payloadText: payloadText,
      signatureBytes: signatureBytes,
      signingInput: signingInput,
      errors: errors,
      warnings: warnings
    };
  }

  function formatTimestampClaims(payload, nowSec) {
    if (!payload || typeof payload !== 'object') return [];
    var now = typeof nowSec === 'number' ? nowSec : Math.floor(Date.now() / 1000);
    var fields = ['exp', 'nbf', 'iat', 'auth_time'];
    var out = [];
    for (var i = 0; i < fields.length; i++) {
      var k = fields[i];
      if (typeof payload[k] === 'number' && isFinite(payload[k])) {
        var ts = payload[k];
        var d = new Date(ts * 1000);
        var delta = ts - now;
        var absDelta = Math.abs(delta);
        var unit;
        if (absDelta < 60) unit = absDelta + 's';
        else if (absDelta < 3600) unit = Math.round(absDelta / 60) + 'm';
        else if (absDelta < 86400) unit = Math.round(absDelta / 3600) + 'h';
        else unit = Math.round(absDelta / 86400) + 'd';
        var relative = delta >= 0 ? ('in ' + unit) : (unit + ' ago');
        out.push({
          claim: k,
          epoch: ts,
          isoUtc: d.toISOString(),
          localString: d.toLocaleString(),
          relative: relative,
          isExpired: k === 'exp' && delta < 0,
          isFuture: (k === 'nbf' || k === 'iat') && delta > 0
        });
      }
    }
    return out;
  }

  function lintJwt(parsed, options) {
    var findings = [];
    var opts = options || {};
    var nowSec = typeof opts.nowSec === 'number' ? opts.nowSec : Math.floor(Date.now() / 1000);
    var skew = typeof opts.clockSkewSec === 'number' ? opts.clockSkewSec : DEFAULT_CLOCK_SKEW_SEC;

    if (!parsed || !parsed.header) return findings;
    var h = parsed.header;
    var p = parsed.payload || {};
    var alg = typeof h.alg === 'string' ? h.alg : '';
    var algLower = alg.toLowerCase();

    if (!alg) {
      findings.push({
        id: 'ALG_MISSING',
        severity: 'critical',
        title: 'Missing "alg" header parameter',
        detail: 'JWT header does not declare a signing algorithm.'
      });
    } else if (algLower === 'none') {
      findings.push({
        id: 'ALG_NONE',
        severity: 'critical',
        title: 'Unsafe algorithm: alg="' + alg + '"',
        detail: 'Unsecured JWTs MUST NEVER be accepted as verified credentials.'
      });
    } else if (SYMMETRIC_ALGS[alg]) {
      findings.push({
        id: 'ALG_SYMMETRIC',
        severity: 'medium',
        title: 'Symmetric HMAC algorithm (' + alg + ')',
        detail: 'Shared-secret signing requires careful key distribution. Never pass an asymmetric public key as the HMAC secret (key-confusion attack).'
      });
    } else if (!SUPPORTED_VERIFY_ALGS[alg]) {
      findings.push({
        id: 'ALG_UNKNOWN',
        severity: 'high',
        title: 'Unrecognized or unsupported algorithm: ' + alg,
        detail: 'Verifier supports RS256/384/512, PS256/384/512, ES256/384/512, and EdDSA (Ed25519).'
      });
    }

    if (opts.expectedAlg && alg && opts.expectedAlg !== alg) {
      findings.push({
        id: 'ALG_PIN_MISMATCH',
        severity: 'high',
        title: 'Algorithm does not match pinned expectation',
        detail: 'Token declares "' + alg + '" but expectedAlg is "' + opts.expectedAlg + '".'
      });
    }

    if (h.jku) {
      findings.push({
        id: 'REMOTE_JKU',
        severity: 'high',
        title: 'Remote "jku" key URL present (never fetched)',
        detail: 'Ignoring jku header ("' + String(h.jku).slice(0, 120) + '"). Verifiers must never fetch untrusted remote key URLs.'
      });
    }
    if (h.x5u) {
      findings.push({
        id: 'REMOTE_X5U',
        severity: 'high',
        title: 'Remote "x5u" certificate URL present (never fetched)',
        detail: 'Ignoring x5u header ("' + String(h.x5u).slice(0, 120) + '").'
      });
    }
    if (h.jwk) {
      findings.push({
        id: 'EMBEDDED_JWK',
        severity: 'high',
        title: 'Embedded "jwk" header parameter present',
        detail: 'Do not blindly trust a public key embedded inside the token itself without pinning or validating against a trusted issuer.'
      });
    }
    if (Array.isArray(h.crit) && h.crit.length > 0) {
      findings.push({
        id: 'CRIT_HEADER',
        severity: 'medium',
        title: 'Critical ("crit") extension header(s) declared',
        detail: 'Headers marked critical: ' + h.crit.join(', ')
      });
    }
    if (parsed.headerText && parsed.headerText.length > MAX_HEADER_LENGTH) {
      findings.push({
        id: 'OVERSIZED_HEADER',
        severity: 'medium',
        title: 'Oversized JWT header',
        detail: 'Header length is ' + parsed.headerText.length + ' bytes (exceeds ' + MAX_HEADER_LENGTH + ').'
      });
    }

    if (typeof p.exp === 'number') {
      if (p.exp + skew < nowSec) {
        findings.push({
          id: 'TOKEN_EXPIRED',
          severity: 'high',
          title: 'Token is expired (exp)',
          detail: 'Expired at ' + new Date(p.exp * 1000).toISOString() + ' (skew tolerance ' + skew + 's).'
        });
      }
    } else {
      findings.push({
        id: 'MISSING_EXP',
        severity: 'low',
        title: 'Missing "exp" (expiration) claim',
        detail: 'Tokens without expiration may remain valid indefinitely.'
      });
    }

    if (typeof p.nbf === 'number' && p.nbf - skew > nowSec) {
      findings.push({
        id: 'TOKEN_NOT_YET_VALID',
        severity: 'high',
        title: 'Token is not yet valid (nbf)',
        detail: 'Valid starting ' + new Date(p.nbf * 1000).toISOString() + ' (skew tolerance ' + skew + 's).'
      });
    }
    if (typeof p.iat === 'number' && p.iat - skew > nowSec) {
      findings.push({
        id: 'FUTURE_IAT',
        severity: 'medium',
        title: 'Issued-at ("iat") timestamp is in the future',
        detail: 'iat is ' + new Date(p.iat * 1000).toISOString() + '.'
      });
    }

    if (!p.iss) {
      findings.push({
        id: 'MISSING_ISS',
        severity: 'info',
        title: 'Missing "iss" (issuer) claim',
        detail: 'OIDC ID tokens and enterprise access tokens normally declare an issuer.'
      });
    }
    if (!p.aud) {
      findings.push({
        id: 'MISSING_AUD',
        severity: 'info',
        title: 'Missing "aud" (audience) claim',
        detail: 'Missing audience makes cross-service token replay harder to detect.'
      });
    }

    if (parsed.signatureBytes && parsed.signatureBytes.length === 0 && algLower !== 'none') {
      findings.push({
        id: 'EMPTY_SIGNATURE',
        severity: 'critical',
        title: 'Empty signature segment',
        detail: 'Token declares "' + alg + '" but contains no signature bytes.'
      });
    }

    return findings;
  }

  function extractSpkiFromX509Der(certDer) {
    var root = CborDer.parseDer(certDer);
    if (!root.children || !root.children[0] || !root.children[0].children) {
      throw new Error('Invalid X.509 certificate structure.');
    }
    var tbs = root.children[0];
    var idx = (tbs.children[0] && tbs.children[0].tag === 0xa0) ? 1 : 0;
    var spkiNode = tbs.children[idx + 5];
    if (!spkiNode) throw new Error('Could not locate SubjectPublicKeyInfo inside certificate.');
    return certDer.slice(spkiNode.offset, spkiNode.endOffset);
  }

  function detectKeyInputType(keyInput) {
    if (typeof keyInput === 'object' && keyInput !== null && !Array.isArray(keyInput)) {
      return { format: 'jwk', jwk: keyInput };
    }
    var str = String(keyInput || '').trim();
    if (!str) return null;
    if (str.charAt(0) === '{') {
      var parsed = JSON.parse(str);
      if (parsed && Array.isArray(parsed.keys)) {
        return { format: 'jwks', jwks: parsed };
      }
      return { format: 'jwk', jwk: parsed };
    }
    if (/-----BEGIN [A-Z0-9 ]+-----/.test(str)) {
      var pem = CborDer.pemToDer(str);
      if (pem.label === 'PUBLIC KEY') {
        return { format: 'spki', der: pem.bytes, spkiInfo: CborDer.parseSpkiInfo(pem.bytes) };
      }
      if (pem.label === 'CERTIFICATE') {
        var spkiDer = extractSpkiFromX509Der(pem.bytes);
        return {
          format: 'x509',
          der: spkiDer,
          spkiInfo: CborDer.parseSpkiInfo(spkiDer),
          certInfo: CborDer.parseX509BasicInfo(pem.bytes)
        };
      }
      if (/PRIVATE KEY/.test(pem.label)) {
        var err = new Error('Private key pasted! Remove private keys immediately — only paste public keys (SPKI PEM, X.509 cert, or public JWK).');
        err.code = 'PRIVATE_KEY_REJECTED';
        throw err;
      }
      throw new Error('Unsupported PEM block type: ' + pem.label);
    }
    throw new Error('Unrecognized key format. Provide a JWK/JWKS JSON object, SPKI PUBLIC KEY PEM, or X.509 CERTIFICATE PEM.');
  }

  function selectJwkFromJwks(jwks, kid) {
    if (!jwks || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
      throw new Error('JWKS contains no keys.');
    }
    if (kid) {
      for (var i = 0; i < jwks.keys.length; i++) {
        if (jwks.keys[i].kid === kid) return jwks.keys[i];
      }
    }
    if (jwks.keys.length === 1) return jwks.keys[0];
    throw new Error('JWKS has multiple keys and none matched token kid "' + (kid || '') + '".');
  }

  function inferKeyKind(parsedKey) {
    if (parsedKey.format === 'jwk') {
      return {
        kty: parsedKey.jwk.kty || null,
        crv: parsedKey.jwk.crv || null,
        alg: parsedKey.jwk.alg || null
      };
    }
    var spki = parsedKey.spkiInfo;
    if (!spki) return { kty: null, crv: null, alg: null };
    if (spki.algorithmOid === '1.2.840.113549.1.1.1') return { kty: 'RSA', crv: null, alg: null };
    if (spki.algorithmOid === '1.2.840.10045.2.1') {
      var crv = null;
      if (spki.curveOid === '1.2.840.10045.3.1.7') crv = 'P-256';
      else if (spki.curveOid === '1.3.132.0.34') crv = 'P-384';
      else if (spki.curveOid === '1.3.132.0.35') crv = 'P-521';
      return { kty: 'EC', crv: crv, alg: null };
    }
    if (spki.algorithmOid === '1.3.101.112') return { kty: 'OKP', crv: 'Ed25519', alg: null };
    return { kty: null, crv: null, alg: null };
  }

  function verifyJwt(tokenInput, keyInput, options) {
    var opts = options || {};
    var parsed = parseJwt(tokenInput);
    var lint = lintJwt(parsed, opts);
    var claims = formatTimestampClaims(parsed.payload, opts.nowSec);

    function finish(verification) {
      return {
        parsed: parsed,
        lint: lint,
        claims: claims,
        verification: verification
      };
    }

    if (!parsed.validStructure) {
      return Promise.resolve(finish({
        verified: false,
        status: 'INVALID_STRUCTURE',
        message: parsed.errors.join(' ')
      }));
    }

    var tokenAlg = parsed.header.alg;
    var algLower = typeof tokenAlg === 'string' ? tokenAlg.toLowerCase() : '';

    if (!tokenAlg || algLower === 'none') {
      return Promise.resolve(finish({
        verified: false,
        status: 'REJECTED_ALG_NONE',
        alg: tokenAlg || null,
        message: 'Rejected: JWT uses alg="' + String(tokenAlg || 'missing') + '". Unsigned tokens are never verified.'
      }));
    }

    if (opts.expectedAlg && opts.expectedAlg !== tokenAlg) {
      return Promise.resolve(finish({
        verified: false,
        status: 'REJECTED_ALG_MISMATCH',
        alg: tokenAlg,
        expectedAlg: opts.expectedAlg,
        message: 'Rejected: token declares "' + tokenAlg + '", which does not match expected algorithm "' + opts.expectedAlg + '".'
      }));
    }

    if (!keyInput || (typeof keyInput === 'string' && !keyInput.trim())) {
      return Promise.resolve(finish({
        verified: false,
        status: 'NO_KEY_PROVIDED',
        alg: tokenAlg,
        message: 'Provide a public JWK, JWKS, SPKI PEM, or X.509 certificate to verify the signature.'
      }));
    }

    var parsedKey;
    try {
      parsedKey = detectKeyInputType(keyInput);
      if (parsedKey.format === 'jwks') {
        parsedKey = { format: 'jwk', jwk: selectJwkFromJwks(parsedKey.jwks, parsed.header.kid) };
      }
    } catch (err) {
      return Promise.resolve(finish({
        verified: false,
        status: err.code || 'INVALID_KEY',
        alg: tokenAlg,
        message: err.message
      }));
    }

    // Refuse private JWK material
    if (parsedKey.format === 'jwk') {
      var hasPriv = PRIVATE_JWK_FIELDS.some(function (f) {
        return Object.prototype.hasOwnProperty.call(parsedKey.jwk, f);
      });
      if (hasPriv) {
        lint.unshift({
          id: 'PRIVATE_KEY_DETECTED',
          severity: 'critical',
          title: 'Private/symmetric JWK parameter detected',
          detail: 'Never paste private or secret keys into a web debugger. Only public verification keys are accepted.'
        });
        return Promise.resolve(finish({
          verified: false,
          status: 'PRIVATE_KEY_REJECTED',
          alg: tokenAlg,
          message: 'Rejected: JWK contains private or symmetric secret field(s). Only public keys are accepted.'
        }));
      }
    }

    var keyKind = inferKeyKind(parsedKey);

    // Explicit key-confusion check: HS* paired with asymmetric public key
    if (SYMMETRIC_ALGS[tokenAlg]) {
      if (keyKind.kty === 'RSA' || keyKind.kty === 'EC' || keyKind.kty === 'OKP' || parsedKey.format === 'spki' || parsedKey.format === 'x509') {
        lint.unshift({
          id: 'KEY_CONFUSION_REJECTED',
          severity: 'critical',
          title: 'Key-confusion attack prevented (' + tokenAlg + ' with ' + (keyKind.kty || parsedKey.format) + ' public key)',
          detail: 'Refused to treat an asymmetric public key as an HMAC shared secret.'
        });
        return Promise.resolve(finish({
          verified: false,
          status: 'REJECTED_KEY_CONFUSION',
          alg: tokenAlg,
          message: 'Rejected: symmetric algorithm ' + tokenAlg + ' cannot be verified with an asymmetric public key.'
        }));
      }
      return Promise.resolve(finish({
        verified: false,
        status: 'SYMMETRIC_UNSUPPORTED',
        alg: tokenAlg,
        message: 'Symmetric HMAC verification with pasted secrets is intentionally disabled to prevent secret exposure.'
      }));
    }

    var spec = SUPPORTED_VERIFY_ALGS[tokenAlg];
    if (!spec) {
      return Promise.resolve(finish({
        verified: false,
        status: 'ALG_UNSUPPORTED_IN_BROWSER',
        alg: tokenAlg,
        message: 'Algorithm "' + tokenAlg + '" is not supported.'
      }));
    }

    // Explicit kty / crv compatibility checks
    if (keyKind.kty && keyKind.kty !== spec.kty) {
      return Promise.resolve(finish({
        verified: false,
        status: 'REJECTED_KEY_MISMATCH',
        alg: tokenAlg,
        message: 'Key type mismatch: ' + tokenAlg + ' requires ' + spec.kty + ' key, got ' + keyKind.kty + '.'
      }));
    }
    if (spec.crv && keyKind.crv && keyKind.crv !== spec.crv) {
      return Promise.resolve(finish({
        verified: false,
        status: 'REJECTED_KEY_MISMATCH',
        alg: tokenAlg,
        message: 'Curve mismatch: ' + tokenAlg + ' requires ' + spec.crv + ', got ' + keyKind.crv + '.'
      }));
    }
    var isCompatibleEdAlg = (tokenAlg === 'EdDSA' && keyKind.alg === 'Ed25519');
    if (keyKind.alg && keyKind.alg !== tokenAlg && !isCompatibleEdAlg) {
      return Promise.resolve(finish({
        verified: false,
        status: 'REJECTED_ALG_MISMATCH',
        alg: tokenAlg,
        message: 'Key declares alg="' + keyKind.alg + '", which does not match token alg="' + tokenAlg + '".'
      }));
    }
    if (spec.sigLen && parsed.signatureBytes.length !== spec.sigLen) {
      return Promise.resolve(finish({
        verified: false,
        status: 'INVALID_SIGNATURE_LENGTH',
        alg: tokenAlg,
        message: 'Invalid raw signature length for ' + tokenAlg + ': expected ' + spec.sigLen + ' bytes, got ' + parsed.signatureBytes.length + '.'
      }));
    }

    var subtle = Base64Util.getSubtleCrypto();
    if (!subtle) {
      return Promise.resolve(finish({
        verified: false,
        status: 'WEB_CRYPTO_UNAVAILABLE',
        alg: tokenAlg,
        message: 'Web Crypto API (crypto.subtle) is unavailable in this context.'
      }));
    }

    var importPromise;
    if (parsedKey.format === 'jwk') {
      var pubJwk = { kty: parsedKey.jwk.kty, ext: true };
      if (parsedKey.jwk.kty === 'RSA') {
        pubJwk.n = parsedKey.jwk.n;
        pubJwk.e = parsedKey.jwk.e;
      } else if (parsedKey.jwk.kty === 'EC') {
        pubJwk.crv = parsedKey.jwk.crv;
        pubJwk.x = parsedKey.jwk.x;
        pubJwk.y = parsedKey.jwk.y;
      } else if (parsedKey.jwk.kty === 'OKP') {
        pubJwk.crv = parsedKey.jwk.crv;
        pubJwk.x = parsedKey.jwk.x;
      }
      importPromise = subtle.importKey('jwk', pubJwk, spec.importParams, false, ['verify']);
    } else {
      importPromise = subtle.importKey('spki', parsedKey.der, spec.importParams, false, ['verify']);
    }

    return importPromise
      .then(function (cryptoKey) {
        return subtle.verify(spec.verifyParams, cryptoKey, parsed.signatureBytes, parsed.signingInput);
      })
      .then(function (sigOk) {
        var expired = lint.some(function (f) { return f.id === 'TOKEN_EXPIRED'; });
        var notYetValid = lint.some(function (f) { return f.id === 'TOKEN_NOT_YET_VALID'; });
        var status = sigOk
          ? (expired ? 'SIGNATURE_VALID_EXPIRED' : (notYetValid ? 'SIGNATURE_VALID_NOT_YET_VALID' : 'VERIFIED'))
          : 'SIGNATURE_INVALID';
        var msg = sigOk
          ? (expired ? 'Signature valid, but token is expired.' : (notYetValid ? 'Signature valid, but token is not yet valid (nbf).' : 'JWT signature verified locally via Web Crypto.'))
          : 'JWT signature verification failed (token may be tampered or key does not match).';
        return finish({
          verified: Boolean(sigOk && !expired && !notYetValid),
          signatureValid: Boolean(sigOk),
          status: status,
          alg: tokenAlg,
          keyFormat: parsedKey.format,
          certInfo: parsedKey.certInfo || null,
          message: msg
        });
      })
      .catch(function (err) {
        if (err && (err.name === 'NotSupportedError' || /not supported/i.test(err.message || ''))) {
          return finish({
            verified: false,
            status: 'ALG_UNSUPPORTED_IN_BROWSER',
            alg: tokenAlg,
            message: 'Algorithm ' + tokenAlg + ' is not supported by this browser Web Crypto implementation.'
          });
        }
        return finish({
          verified: false,
          status: 'CRYPTO_ERROR',
          alg: tokenAlg,
          message: err ? err.message : 'Verification error.'
        });
      });
  }

  return {
    MAX_TOKEN_LENGTH: MAX_TOKEN_LENGTH,
    MAX_HEADER_LENGTH: MAX_HEADER_LENGTH,
    SUPPORTED_VERIFY_ALGS: Object.keys(SUPPORTED_VERIFY_ALGS),
    parseJwt: parseJwt,
    lintJwt: lintJwt,
    formatTimestampClaims: formatTimestampClaims,
    verifyJwt: verifyJwt
  };
}));
