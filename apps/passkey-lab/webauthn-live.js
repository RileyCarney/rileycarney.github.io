/* ============================================================
   webauthn-live.js — Browser capability probe & live ceremony lab
   UMD: window.WebAuthnLive / module.exports
   Strictly ephemeral: holds test credentials in memory only.
   Detects sandboxed iframes, opaque origins, and insecure contexts.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./base64-util.js'), require('./webauthn-decode.js'));
  } else {
    root.WebAuthnLive = factory(root.Base64Util, root.WebAuthnDecode);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Base64Util, WebAuthnDecode) {
  'use strict';

  // Strictly in-memory session store — wiped on clearSession() or page unload
  var sessionCredentials = new Map();

  function detectEnvironment(envOverride) {
    var win = envOverride ? envOverride.window : (typeof window !== 'undefined' ? window : null);
    var nav = envOverride ? envOverride.navigator : (typeof navigator !== 'undefined' ? navigator : null);
    var pkc = envOverride ? envOverride.PublicKeyCredential : (typeof PublicKeyCredential !== 'undefined' ? PublicKeyCredential : null);

    var inIframe = false;
    if (win) {
      try {
        inIframe = win.self !== win.top;
      } catch (_crossOriginErr) {
        inIframe = true;
      }
    }

    var origin = win && win.location ? String(win.location.origin || '') : '';
    var isOpaqueOrigin = !origin || origin === 'null';
    var hostname = win && win.location ? String(win.location.hostname || '') : '';
    var protocol = win && win.location ? String(win.location.protocol || '') : '';
    var isSecureContext = Boolean(win && win.isSecureContext);
    var hasCredentialsApi = Boolean(nav && nav.credentials && typeof nav.credentials.create === 'function' && typeof nav.credentials.get === 'function');
    var hasPublicKeyCredential = Boolean(pkc);
    var hasGetClientCapabilities = Boolean(pkc && typeof pkc.getClientCapabilities === 'function');
    var hasParseFromJson = Boolean(
      pkc &&
      typeof pkc.parseCreationOptionsFromJSON === 'function' &&
      typeof pkc.parseRequestOptionsFromJSON === 'function'
    );

    var blockReason = null;
    var blockCode = null;
    if (inIframe || isOpaqueOrigin) {
      blockCode = 'IFRAME_SANDBOX';
      blockReason = 'Live WebAuthn ceremonies require a standalone top-level origin context. Sandboxed iframes and opaque origins block publickey-credentials Permissions-Policy. Open this app standalone to run live ceremonies; Tabs 2–4 work fully right here.';
    } else if (!isSecureContext) {
      blockCode = 'INSECURE_CONTEXT';
      blockReason = 'WebAuthn and Web Crypto require HTTPS (or http://localhost). Serve this page over HTTPS or localhost to run live ceremonies.';
    } else if (!hasCredentialsApi || !hasPublicKeyCredential) {
      blockCode = 'API_UNAVAILABLE';
      blockReason = 'This browser does not expose the WebAuthn PublicKeyCredential API.';
    }

    return {
      isSecureContext: isSecureContext,
      inIframe: inIframe,
      isOpaqueOrigin: isOpaqueOrigin,
      origin: isOpaqueOrigin ? 'null (opaque)' : origin,
      hostname: hostname,
      protocol: protocol,
      hasCredentialsApi: hasCredentialsApi,
      hasPublicKeyCredential: hasPublicKeyCredential,
      hasGetClientCapabilities: hasGetClientCapabilities,
      hasParseFromJson: hasParseFromJson,
      liveCeremonyAllowed: blockReason === null,
      blockCode: blockCode,
      blockReason: blockReason
    };
  }

  function probeCapabilities() {
    var env = detectEnvironment();
    var pills = [];

    function pushPill(key, label, state, detail) {
      pills.push({ key: key, label: label, state: state, detail: detail || '' });
    }

    if (!env.hasPublicKeyCredential) {
      pushPill('webauthn', 'WebAuthn API', 'no', 'PublicKeyCredential unavailable');
      return Promise.resolve({ env: env, source: 'unavailable', raw: null, pills: pills });
    }

    if (env.hasGetClientCapabilities) {
      return PublicKeyCredential.getClientCapabilities()
        .then(function (caps) {
          var raw = caps || {};
          pushPill('platform', 'Platform Auth', raw.passkeyPlatformAuthenticator ? 'yes' : 'no', 'passkeyPlatformAuthenticator');
          pushPill('uvpa', 'User-Verifying', raw.userVerifyingPlatformAuthenticator ? 'yes' : 'no', 'userVerifyingPlatformAuthenticator');
          pushPill('conditional', 'Conditional UI', raw.conditionalGet ? 'yes' : 'no', 'conditionalGet');
          pushPill('hybrid', 'Hybrid Transport', raw.hybridTransport ? 'yes' : 'no', 'hybridTransport (QR/BLE)');
          pushPill('prf', 'PRF Extension', raw['extension:prf'] ? 'yes' : 'unknown', 'extension:prf');
          pushPill('relatedOrigins', 'Related Origins', raw.relatedOrigins ? 'yes' : 'no', 'relatedOrigins');
          pushPill('signal', 'Signal API', raw.signalAllAcceptedCredentials ? 'yes' : 'no', 'signalAllAcceptedCredentials');
          pushPill('l3json', 'L3 JSON Parse', env.hasParseFromJson ? 'yes' : 'fallback', env.hasParseFromJson ? 'Native API' : 'Polyfill active');
          return { env: env, source: 'getClientCapabilities', raw: raw, pills: pills };
        })
        .catch(function (err) {
          return fallbackCapabilityProbe(env, err ? err.message : 'getClientCapabilities failed');
        });
    }

    return fallbackCapabilityProbe(env, 'getClientCapabilities unavailable');
  }

  function fallbackCapabilityProbe(env, note) {
    var uvpaPromise = (typeof PublicKeyCredential !== 'undefined' && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function')
      ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; })
      : Promise.resolve(false);
    var condPromise = (typeof PublicKeyCredential !== 'undefined' && typeof PublicKeyCredential.isConditionalMediationAvailable === 'function')
      ? PublicKeyCredential.isConditionalMediationAvailable().catch(function () { return false; })
      : Promise.resolve(false);

    return Promise.all([uvpaPromise, condPromise]).then(function (results) {
      var uvpa = Boolean(results[0]);
      var cond = Boolean(results[1]);
      var pills = [
        { key: 'platform', label: 'Platform Auth', state: uvpa ? 'yes' : 'no', detail: 'Fallback probe' },
        { key: 'conditional', label: 'Conditional UI', state: cond ? 'yes' : 'no', detail: 'Fallback probe' },
        { key: 'hybrid', label: 'Hybrid Transport', state: 'unknown', detail: 'Requires getClientCapabilities()' },
        { key: 'prf', label: 'PRF Extension', state: 'unknown', detail: 'Requires getClientCapabilities()' },
        { key: 'relatedOrigins', label: 'Related Origins', state: 'unknown', detail: 'Requires getClientCapabilities()' },
        { key: 'signal', label: 'Signal API', state: 'unknown', detail: 'Requires getClientCapabilities()' },
        { key: 'l3json', label: 'L3 JSON Parse', state: env.hasParseFromJson ? 'yes' : 'fallback', detail: env.hasParseFromJson ? 'Native API' : 'Polyfill active' }
      ];
      return { env: env, source: 'fallback', note: note, raw: { uvpa: uvpa, conditional: cond }, pills: pills };
    });
  }

  function buildCreationOptions(cfg) {
    var opts = cfg || {};
    var env = detectEnvironment();
    var challenge = Base64Util.randomBytes(32);
    var userId = Base64Util.randomBytes(16);
    var rpId = opts.rpId || (env.hostname || undefined);
    var rp = { name: opts.rpName || 'Passkey Lab (Synthetic Test)' };
    if (rpId && !env.isOpaqueOrigin) rp.id = rpId;

    var rawJson = {
      rp: rp,
      user: {
        id: Base64Util.bytesToBase64Url(userId),
        name: opts.userName || 'lab-user@example.invalid',
        displayName: opts.userDisplayName || 'Passkey Lab User'
      },
      challenge: Base64Util.bytesToBase64Url(challenge),
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256
        { type: 'public-key', alg: -257 }, // RS256
        { type: 'public-key', alg: -8 }    // Ed25519
      ],
      timeout: 60000,
      attestation: opts.attestation || 'none',
      authenticatorSelection: {
        residentKey: opts.residentKey || 'preferred',
        userVerification: opts.userVerification || 'preferred'
      }
    };

    if (opts.authenticatorAttachment && opts.authenticatorAttachment !== 'any') {
      rawJson.authenticatorSelection.authenticatorAttachment = opts.authenticatorAttachment;
    }

    if (opts.excludeExisting && sessionCredentials.size > 0) {
      rawJson.excludeCredentials = [];
      sessionCredentials.forEach(function (entry) {
        rawJson.excludeCredentials.push({
          type: 'public-key',
          id: entry.id,
          transports: entry.transports || undefined
        });
      });
    }

    if (opts.enablePrf) {
      rawJson.extensions = {
        prf: {
          eval: {
            first: Base64Util.bytesToBase64Url(Base64Util.randomBytes(32))
          }
        }
      };
    }

    var nativeOptions = WebAuthnDecode.parseCreationOptionsFromJSON(rawJson);
    return { rawJson: rawJson, nativeOptions: nativeOptions };
  }

  function buildRequestOptions(cfg) {
    var opts = cfg || {};
    var env = detectEnvironment();
    var challenge = Base64Util.randomBytes(32);

    var rawJson = {
      challenge: Base64Util.bytesToBase64Url(challenge),
      timeout: 60000,
      userVerification: opts.userVerification || 'preferred'
    };

    var rpId = opts.rpId || (env.hostname || '');
    if (rpId && !env.isOpaqueOrigin) rawJson.rpId = rpId;

    if (Array.isArray(opts.allowCredentialIds) && opts.allowCredentialIds.length > 0) {
      rawJson.allowCredentials = opts.allowCredentialIds.map(function (id) {
        var entry = sessionCredentials.get(id);
        return {
          type: 'public-key',
          id: id,
          transports: entry && entry.transports ? entry.transports : undefined
        };
      });
    } else if (opts.useSessionAllowList && sessionCredentials.size > 0) {
      rawJson.allowCredentials = [];
      sessionCredentials.forEach(function (entry) {
        rawJson.allowCredentials.push({
          type: 'public-key',
          id: entry.id,
          transports: entry.transports || undefined
        });
      });
    }

    if (opts.enablePrf) {
      rawJson.extensions = {
        prf: {
          eval: {
            first: Base64Util.bytesToBase64Url(Base64Util.randomBytes(32))
          }
        }
      };
    }

    var nativeOptions = WebAuthnDecode.parseRequestOptionsFromJSON(rawJson);
    return { rawJson: rawJson, nativeOptions: nativeOptions };
  }

  function runCreateCeremony(cfg) {
    var env = detectEnvironment();
    if (!env.liveCeremonyAllowed) {
      return Promise.reject(new Error(env.blockReason || 'Live WebAuthn ceremony is blocked in this context.'));
    }
    var built = buildCreationOptions(cfg);
    return navigator.credentials.create({ publicKey: built.nativeOptions }).then(function (cred) {
      if (!cred) throw new Error('Authenticator returned null credential.');
      var json = WebAuthnDecode.credentialToJSON(cred);
      return WebAuthnDecode.inspectWebAuthnPayload(json, {
        expectedRpId: built.rawJson.rp.id,
        expectedOrigin: env.origin,
        expectedChallenge: built.rawJson.challenge
      }).then(function (decoded) {
        var entry = {
          id: json.id,
          label: built.rawJson.user.name,
          createdAt: new Date().toISOString(),
          rpId: built.rawJson.rp.id || env.hostname,
          origin: env.origin,
          transports: json.response && json.response.transports ? json.response.transports : [],
          coseKeyMap: decoded.authData && decoded.authData.attestedCredentialData
            ? decoded.authData.attestedCredentialData.coseKeyMap
            : null,
          coseAlg: decoded.authData && decoded.authData.attestedCredentialData && decoded.authData.attestedCredentialData.coseKey
            ? decoded.authData.attestedCredentialData.coseKey.coseAlg
            : null,
          jwk: decoded.authData && decoded.authData.attestedCredentialData && decoded.authData.attestedCredentialData.coseKey
            ? decoded.authData.attestedCredentialData.coseKey.jwk
            : null,
          signCount: decoded.authData ? decoded.authData.signCount : 0,
          registrationJson: json
        };
        sessionCredentials.set(entry.id, entry);
        return {
          optionsJson: built.rawJson,
          credentialJson: json,
          decoded: decoded,
          sessionEntry: entry
        };
      });
    });
  }

  function runGetCeremony(cfg) {
    var env = detectEnvironment();
    if (!env.liveCeremonyAllowed) {
      return Promise.reject(new Error(env.blockReason || 'Live WebAuthn ceremony is blocked in this context.'));
    }
    var built = buildRequestOptions(cfg);
    var getParams = { publicKey: built.nativeOptions };
    if (cfg && cfg.useConditional) {
      getParams.mediation = 'conditional';
    }
    return navigator.credentials.get(getParams).then(function (cred) {
      if (!cred) throw new Error('Authenticator returned null assertion.');
      var json = WebAuthnDecode.credentialToJSON(cred);
      var stored = sessionCredentials.get(json.id) || null;
      return WebAuthnDecode.inspectWebAuthnPayload(json, {
        expectedRpId: built.rawJson.rpId,
        expectedOrigin: env.origin,
        expectedChallenge: built.rawJson.challenge
      }).then(function (decoded) {
        var verifyPromise = Promise.resolve(null);
        if (stored && (stored.coseKeyMap || stored.jwk) && json.response) {
          verifyPromise = WebAuthnDecode.verifyAssertionSignature({
            authenticatorData: json.response.authenticatorData,
            clientDataJSON: json.response.clientDataJSON,
            signature: json.response.signature,
            coseKey: stored.coseKeyMap,
            jwk: stored.jwk,
            coseAlg: stored.coseAlg,
            expectedRpId: stored.rpId || built.rawJson.rpId,
            expectedOrigin: env.origin,
            expectedChallenge: built.rawJson.challenge
          });
        }
        return verifyPromise.then(function (verification) {
          return {
            optionsJson: built.rawJson,
            credentialJson: json,
            decoded: decoded,
            matchedSessionCredential: stored,
            verification: verification
          };
        });
      });
    });
  }

  function listCredentials() {
    var list = [];
    sessionCredentials.forEach(function (entry) {
      list.push(entry);
    });
    return list;
  }

  function getCredential(id) {
    return sessionCredentials.get(id) || null;
  }

  function clearSession() {
    sessionCredentials.clear();
  }

  return {
    detectEnvironment: detectEnvironment,
    probeCapabilities: probeCapabilities,
    buildCreationOptions: buildCreationOptions,
    buildRequestOptions: buildRequestOptions,
    runCreateCeremony: runCreateCeremony,
    runGetCeremony: runGetCeremony,
    listCredentials: listCredentials,
    getCredential: getCredential,
    clearSession: clearSession
  };
}));
