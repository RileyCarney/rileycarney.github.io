/* ============================================================
   app.js — Passkey Lab UI controller & strictly safe DOM renderer
   Uses textContent / createElement exclusively — never raw HTML strings.
   Strictly ephemeral: zero persistent browser storage, zero network calls.
   ============================================================ */
(function () {
  'use strict';

  var lastLiveResult = null;

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else if (k.slice(0, 5) === 'data-') node.setAttribute(k, String(v));
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, String(v));
      });
    }
    if (Array.isArray(children)) {
      children.forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        if (typeof c === 'string' || typeof c === 'number') {
          node.appendChild(document.createTextNode(String(c)));
        } else {
          node.appendChild(c);
        }
      });
    } else if (typeof children === 'string' || typeof children === 'number') {
      node.textContent = String(children);
    }
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function showAlert(msg, kind) {
    var banner = $('alert-banner');
    var text = $('alert-banner-text');
    banner.className = 'alert-banner' + (kind === 'error' ? ' is-error' : (kind === 'ok' ? ' is-ok' : ''));
    text.textContent = msg;
    banner.classList.remove('hidden');
  }

  function hideAlert() {
    $('alert-banner').classList.add('hidden');
  }

  function makeCard(title, badgeText, badgeClass, bodyNodes) {
    var headChildren = [el('h3', { text: title })];
    if (badgeText) {
      headChildren.push(el('span', { className: 'badge ' + (badgeClass || ''), text: badgeText }));
    }
    var card = el('div', { className: 'panel-card' }, [
      el('div', { className: 'card-header' }, headChildren)
    ]);
    bodyNodes.forEach(function (n) {
      if (n) card.appendChild(n);
    });
    return card;
  }

  function makeKvList(pairs) {
    var dl = el('dl', { className: 'kv-list' });
    pairs.forEach(function (pair) {
      var val = pair[1];
      if (val === null || val === undefined || val === '') val = '—';
      dl.appendChild(el('dt', { className: 'kv-key', text: pair[0] }));
      dl.appendChild(el('dd', { className: 'kv-val', text: String(val) }));
    });
    return dl;
  }

  function makeFindings(items) {
    var wrap = el('div', { className: 'finding-list' });
    items.forEach(function (f) {
      var sev = (f.severity || 'info').toLowerCase();
      wrap.appendChild(
        el('div', { className: 'finding-item', 'data-sev': sev }, [
          el('div', { className: 'finding-head' }, [
            el('span', { className: 'badge badge-' + (sev === 'critical' ? 'critical' : sev), text: sev.toUpperCase() }),
            el('span', { text: f.title || f })
          ]),
          f.detail ? el('div', { className: 'finding-detail', text: f.detail }) : null
        ])
      );
    });
    return wrap;
  }

  /* ---- Tab Controller (with keyboard navigation) ---- */
  var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));

  function activateTab(tabId) {
    tabButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      var panel = document.getElementById(btn.getAttribute('aria-controls'));
      if (panel) panel.hidden = !active;
    });
  }

  tabButtons.forEach(function (btn, idx) {
    btn.addEventListener('click', function () {
      activateTab(btn.getAttribute('data-tab'));
    });
    btn.addEventListener('keydown', function (ev) {
      var nextIdx = -1;
      if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
      else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
      else if (ev.key === 'Home') nextIdx = 0;
      else if (ev.key === 'End') nextIdx = tabButtons.length - 1;
      if (nextIdx >= 0) {
        ev.preventDefault();
        tabButtons[nextIdx].focus();
        activateTab(tabButtons[nextIdx].getAttribute('data-tab'));
      }
    });
  });

  /* ---- Wipe Session & Auto-Clear ---- */
  function wipeSession(silent) {
    lastLiveResult = null;
    if (window.WebAuthnLive) window.WebAuthnLive.clearSession();

    ['wa-input', 'wa-expected-rp', 'wa-expected-origin', 'wa-expected-challenge', 'wa-pubkey-jwk',
      'jwt-token-input', 'jwt-key-input', 'saml-input'].forEach(function (id) {
      var input = $(id);
      if (input) input.value = '';
    });
    $('jwt-expected-alg').value = '';
    $('live-options-json').textContent = '';
    $('live-options-wrap').classList.add('hidden');
    $('live-result-json').textContent = '';
    $('live-result-wrap').classList.add('hidden');
    $('jwt-colored-wrap').classList.add('hidden');
    clearNode($('jwt-colored-token'));

    ['wa-output', 'jwt-output', 'saml-output'].forEach(function (id) {
      var out = $(id);
      clearNode(out);
      out.classList.add('hidden');
    });

    renderSessionCredentials();
    if (!silent) {
      showAlert('Session wiped. All inputs, decoded views, and in-memory keys have been cleared.', 'ok');
    }
  }

  $('btn-wipe-session').addEventListener('click', function () {
    wipeSession(false);
  });

  $('alert-banner-close').addEventListener('click', hideAlert);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && $('chk-autoclear-hidden').checked) {
      wipeSession(true);
    }
  });

  /* ---- TAB 1: LIVE CEREMONY LAB ---- */
  function renderCapabilities(report) {
    var badge = $('cap-source-badge');
    badge.textContent = report.source === 'getClientCapabilities'
      ? 'WebAuthn L3 getClientCapabilities()'
      : (report.source === 'fallback' ? 'Legacy Fallback Probe' : 'API Unavailable');

    var strip = $('capability-pills');
    clearNode(strip);
    report.pills.forEach(function (p) {
      var symbol = p.state === 'yes' ? '✓ ' : (p.state === 'no' ? '✗ ' : '• ');
      strip.appendChild(el('span', {
        className: 'cap-pill',
        'data-state': p.state,
        title: p.detail || '',
        text: symbol + p.label
      }));
    });

    var envBanner = $('live-env-banner');
    if (!report.env.liveCeremonyAllowed) {
      $('live-env-reason').textContent = report.env.blockReason;
      envBanner.classList.remove('hidden');
      $('btn-live-create').disabled = true;
      $('btn-live-get').disabled = true;
    } else {
      envBanner.classList.add('hidden');
      $('btn-live-create').disabled = false;
      $('btn-live-get').disabled = false;
    }
  }

  function getLiveConfig() {
    return {
      userName: $('live-user-name').value.trim() || 'lab-user@example.invalid',
      userVerification: $('live-uv').value,
      residentKey: $('live-rk').value,
      authenticatorAttachment: $('live-attachment').value,
      enablePrf: $('live-prf').checked,
      useSessionAllowList: $('live-allow-session').checked
    };
  }

  function renderSessionCredentials() {
    var list = window.WebAuthnLive ? window.WebAuthnLive.listCredentials() : [];
    $('session-cred-count').textContent = list.length + ' Stored';
    var container = $('session-creds-list');
    clearNode(container);

    if (list.length === 0) {
      container.appendChild(el('p', { className: 'muted-text', text: 'No synthetic passkeys created in this session yet.' }));
      return;
    }

    list.forEach(function (entry) {
      var btnInspect = el('button', { type: 'button', className: 'btn btn-secondary btn-sm', text: 'Inspect' });
      btnInspect.addEventListener('click', function () {
        $('wa-input').value = JSON.stringify(entry.registrationJson, null, 2);
        $('wa-expected-rp').value = entry.rpId || '';
        $('wa-expected-origin').value = entry.origin || '';
        if (entry.jwk) $('wa-pubkey-jwk').value = JSON.stringify(entry.jwk, null, 2);
        activateTab('webauthn');
        decodeWebAuthnFromUi();
      });

      container.appendChild(el('div', { className: 'finding-item', 'data-sev': 'info', style: 'margin-bottom:8px' }, [
        el('div', { className: 'finding-head' }, [
          el('span', { className: 'badge badge-ok', text: entry.jwk ? entry.jwk.kty : 'KEY' }),
          el('span', { text: entry.label })
        ]),
        el('div', { className: 'finding-detail mono', text: 'ID: ' + entry.id.slice(0, 28) + (entry.id.length > 28 ? '…' : '') + ' · signCount=' + entry.signCount }),
        el('div', { className: 'action-row' }, [btnInspect])
      ]));
    });
  }

  $('btn-copy-url').addEventListener('click', function () {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(window.location.href).then(function () {
        showAlert('Page URL copied to clipboard.', 'ok');
      }).catch(function () {
        showAlert('Could not copy automatically. Use the Open Standalone link.', 'error');
      });
    } else {
      showAlert('Clipboard API unavailable. Right-click Open Standalone to copy link.', 'error');
    }
  });

  $('btn-live-preview').addEventListener('click', function () {
    try {
      var cfg = getLiveConfig();
      var createOpts = window.WebAuthnLive.buildCreationOptions(cfg);
      $('live-options-json').textContent = JSON.stringify(createOpts.rawJson, null, 2);
      $('live-options-wrap').classList.remove('hidden');
    } catch (err) {
      showAlert('Failed to build options: ' + err.message, 'error');
    }
  });

  $('btn-live-create').addEventListener('click', function () {
    hideAlert();
    var cfg = getLiveConfig();
    window.WebAuthnLive.runCreateCeremony(cfg).then(function (res) {
      lastLiveResult = res;
      $('live-options-json').textContent = JSON.stringify(res.optionsJson, null, 2);
      $('live-options-wrap').classList.remove('hidden');
      $('live-result-json').textContent = JSON.stringify(res.credentialJson, null, 2);
      $('live-result-wrap').classList.remove('hidden');
      renderSessionCredentials();
      showAlert('Synthetic passkey created and stored in RAM only. Click "Inspect in Tab 2" or run Authenticate.', 'ok');
    }).catch(function (err) {
      showAlert('Registration ceremony failed: ' + err.message, 'error');
    });
  });

  $('btn-live-get').addEventListener('click', function () {
    hideAlert();
    var cfg = getLiveConfig();
    window.WebAuthnLive.runGetCeremony(cfg).then(function (res) {
      lastLiveResult = res;
      $('live-options-json').textContent = JSON.stringify(res.optionsJson, null, 2);
      $('live-options-wrap').classList.remove('hidden');
      $('live-result-json').textContent = JSON.stringify({
        credential: res.credentialJson,
        verification: res.verification
      }, null, 2);
      $('live-result-wrap').classList.remove('hidden');
      if (res.verification && res.verification.verified) {
        showAlert('Assertion received and cryptographically verified locally!', 'ok');
      } else if (res.verification) {
        showAlert('Assertion received: ' + res.verification.message, 'error');
      } else {
        showAlert('Assertion received (no matching in-memory public key to verify automatically).', 'ok');
      }
    }).catch(function (err) {
      showAlert('Authentication ceremony failed: ' + err.message, 'error');
    });
  });

  $('btn-send-to-inspector').addEventListener('click', function () {
    if (!lastLiveResult) return;
    $('wa-input').value = JSON.stringify(lastLiveResult.credentialJson, null, 2);
    if (lastLiveResult.optionsJson) {
      $('wa-expected-challenge').value = lastLiveResult.optionsJson.challenge || '';
      if (lastLiveResult.optionsJson.rp && lastLiveResult.optionsJson.rp.id) {
        $('wa-expected-rp').value = lastLiveResult.optionsJson.rp.id;
      } else if (lastLiveResult.optionsJson.rpId) {
        $('wa-expected-rp').value = lastLiveResult.optionsJson.rpId;
      }
    }
    if (window.location.origin && window.location.origin !== 'null') {
      $('wa-expected-origin').value = window.location.origin;
    }
    if (lastLiveResult.matchedSessionCredential && lastLiveResult.matchedSessionCredential.jwk) {
      $('wa-pubkey-jwk').value = JSON.stringify(lastLiveResult.matchedSessionCredential.jwk, null, 2);
    } else if (lastLiveResult.sessionEntry && lastLiveResult.sessionEntry.jwk) {
      $('wa-pubkey-jwk').value = JSON.stringify(lastLiveResult.sessionEntry.jwk, null, 2);
    }
    activateTab('webauthn');
    decodeWebAuthnFromUi();
  });

  /* ---- TAB 2: WEBAUTHN INSPECTOR ---- */
  function renderWebAuthnReport(report, verifyResult) {
    var out = $('wa-output');
    clearNode(out);
    out.classList.remove('hidden');

    if (verifyResult) {
      out.appendChild(el('div', {
        className: 'notice-banner ' + (verifyResult.verified ? 'notice-ok' : 'notice-warn')
      }, [
        el('strong', { text: verifyResult.verified ? 'ASSERTION VERIFIED: ' : 'ASSERTION NOT VERIFIED (' + verifyResult.code + '): ' }),
        el('span', { text: verifyResult.message })
      ]));
    }

    if (report.warnings && report.warnings.length > 0) {
      out.appendChild(makeCard('Warnings', report.warnings.length + ' Issue(s)', 'badge-warn', [
        makeFindings(report.warnings.map(function (w) { return { severity: 'medium', title: w }; }))
      ]));
    }

    if (report.authData) {
      var f = report.authData.flags;
      var flagDefs = [
        { code: 'UP', name: 'User Present', on: f.up, bit: 'bit 0 (0x01)' },
        { code: 'UV', name: 'User Verified', on: f.uv, bit: 'bit 2 (0x04)' },
        { code: 'BE', name: 'Backup Eligible', on: f.be, bit: 'bit 3 (0x08)' },
        { code: 'BS', name: 'Backup State', on: f.bs, bit: 'bit 4 (0x10)' },
        { code: 'AT', name: 'Attested Data', on: f.at, bit: 'bit 6 (0x40)' },
        { code: 'ED', name: 'Extensions', on: f.ed, bit: 'bit 7 (0x80)' }
      ];
      var grid = el('div', { className: 'flag-grid' });
      flagDefs.forEach(function (fd) {
        grid.appendChild(el('div', { className: 'flag-cell' + (fd.on ? ' is-on' : '') }, [
          el('div', { className: 'flag-code', text: fd.code }),
          el('div', { className: 'flag-name', text: fd.name }),
          el('div', { className: 'flag-val', text: (fd.on ? '1 · SET' : '0 · CLEAR') + ' (' + fd.bit + ')' })
        ]));
      });

      var rpStatus = report.checks.rpIdHash.checked
        ? (report.checks.rpIdHash.match ? 'MATCH (' + report.checks.rpIdHash.expectedRpId + ')' : 'MISMATCH (' + report.checks.rpIdHash.expectedRpId + ')')
        : 'Not checked (enter Expected RP ID)';

      out.appendChild(makeCard('authenticatorData', report.authData.byteLength + ' bytes', 'badge-info', [
        grid,
        makeKvList([
          ['Payload Kind', report.kind],
          ['Flags Byte', f.hex + ' (0b' + f.binary + ')'],
          ['Sign Count', report.authData.signCount],
          ['RP ID Hash (hex)', report.authData.rpIdHashHex],
          ['RP ID Hash Check', rpStatus]
        ])
      ]));

      if (report.authData.attestedCredentialData) {
        var acd = report.authData.attestedCredentialData;
        var cose = acd.coseKey;
        var keyNodes = [
          makeKvList([
            ['AAGUID', acd.aaguid + ' — ' + acd.aaguidLabel],
            ['Credential ID Len', acd.credentialIdLength + ' bytes'],
            ['Credential ID (b64u)', acd.credentialIdBase64Url],
            ['COSE Key Type', cose.keyType],
            ['COSE Algorithm', cose.algorithm],
            ['Curve / Size', cose.curve || '—']
          ])
        ];
        if (cose.jwk) {
          keyNodes.push(el('h4', { style: 'margin-top:12px;margin-bottom:6px;font-size:0.8rem', text: 'Converted JWK Preview' }));
          keyNodes.push(el('pre', { className: 'code-box', text: JSON.stringify(cose.jwk, null, 2) }));
        }
        out.appendChild(makeCard('Attested Credential Data & COSE Public Key', cose.ok ? 'Valid' : 'Warning', cose.ok ? 'badge-ok' : 'badge-warn', keyNodes));
      }

      if (report.authData.extensions) {
        out.appendChild(makeCard('Authenticator Extensions', 'CBOR', 'badge-info', [
          el('pre', { className: 'code-box', text: JSON.stringify(report.authData.extensions, null, 2) })
        ]));
      }

      out.appendChild(makeCard('Byte-Level Hex Dump', report.authData.byteLength + ' bytes', '', [
        el('pre', { className: 'code-box is-hex', text: report.authData.hexDump })
      ]));
    }

    if (report.attestation) {
      var attNodes = [
        makeKvList([
          ['Format (fmt)', report.attestation.fmt],
          ['Known Format', report.attestation.attStmt.knownFormat ? 'Yes' : 'No (unrecognized)'],
          ['attStmt Algorithm', report.attestation.attStmt.algName || '—'],
          ['attStmt Signature', report.attestation.attStmt.sigLength !== null ? (report.attestation.attStmt.sigLength + ' bytes') : '—']
        ])
      ];
      if (report.attestation.attStmt.certificates.length > 0) {
        attNodes.push(el('h4', { style: 'margin-top:12px;margin-bottom:6px;font-size:0.8rem', text: 'Attestation Certificate Metadata (x5c — read-only)' }));
        attNodes.push(el('pre', { className: 'code-box', text: JSON.stringify(report.attestation.attStmt.certificates, null, 2) }));
      }
      out.appendChild(makeCard('Attestation Statement', report.attestation.fmt, 'badge-info', attNodes));
    }

    if (report.clientData) {
      var cd = report.clientData;
      var originCheck = report.checks.originMatch === null ? 'Not checked' : (report.checks.originMatch ? 'MATCH' : 'MISMATCH');
      var chalCheck = report.checks.challengeMatch === null ? 'Not checked' : (report.checks.challengeMatch ? 'MATCH' : 'MISMATCH');
      out.appendChild(makeCard('clientDataJSON', cd.type || 'JSON', 'badge-info', [
        makeKvList([
          ['type', cd.type],
          ['origin', cd.origin + ' (' + originCheck + ')'],
          ['challenge', cd.challenge + ' (' + chalCheck + ')'],
          ['crossOrigin', cd.crossOrigin === null ? '—' : String(cd.crossOrigin)],
          ['topOrigin', cd.topOrigin || '—']
        ])
      ]));
    }
  }

  function decodeWebAuthnFromUi() {
    hideAlert();
    var raw = $('wa-input').value.trim();
    if (!raw) {
      showAlert('Paste a WebAuthn JSON object, attestationObject, or authenticatorData first.', 'error');
      return;
    }
    window.WebAuthnDecode.inspectWebAuthnPayload(raw, {
      expectedRpId: $('wa-expected-rp').value.trim() || undefined,
      expectedOrigin: $('wa-expected-origin').value.trim() || undefined,
      expectedChallenge: $('wa-expected-challenge').value.trim() || undefined
    }).then(function (report) {
      renderWebAuthnReport(report, null);
    }).catch(function (err) {
      showAlert('WebAuthn decode failed: ' + err.message, 'error');
    });
  }

  $('btn-wa-decode').addEventListener('click', decodeWebAuthnFromUi);

  $('btn-wa-verify').addEventListener('click', function () {
    hideAlert();
    var raw = $('wa-input').value.trim();
    var jwkStr = $('wa-pubkey-jwk').value.trim();
    if (!raw || !jwkStr) {
      showAlert('Provide both an assertion JSON payload and a public key JWK to verify.', 'error');
      return;
    }
    var obj;
    var jwk;
    try {
      obj = JSON.parse(raw);
      jwk = JSON.parse(jwkStr);
    } catch (err) {
      showAlert('Invalid JSON input: ' + err.message, 'error');
      return;
    }
    var resp = obj.response || obj;
    window.WebAuthnDecode.inspectWebAuthnPayload(obj, {
      expectedRpId: $('wa-expected-rp').value.trim() || undefined,
      expectedOrigin: $('wa-expected-origin').value.trim() || undefined,
      expectedChallenge: $('wa-expected-challenge').value.trim() || undefined
    }).then(function (report) {
      return window.WebAuthnDecode.verifyAssertionSignature({
        authenticatorData: resp.authenticatorData,
        clientDataJSON: resp.clientDataJSON,
        signature: resp.signature,
        jwk: jwk,
        expectedRpId: $('wa-expected-rp').value.trim() || undefined,
        expectedOrigin: $('wa-expected-origin').value.trim() || undefined,
        expectedChallenge: $('wa-expected-challenge').value.trim() || undefined
      }).then(function (ver) {
        renderWebAuthnReport(report, ver);
      });
    }).catch(function (err) {
      showAlert('Assertion verification error: ' + err.message, 'error');
    });
  });

  function generateSampleAttestation() {
    var subtle = window.Base64Util.getSubtleCrypto();
    if (!subtle) return Promise.reject(new Error('Web Crypto unavailable.'));
    return subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
      .then(function (kp) {
        return subtle.exportKey('jwk', kp.publicKey);
      })
      .then(function (jwk) {
        return window.Base64Util.sha256(window.Base64Util.utf8ToBytes('example.com')).then(function (rpHash) {
          var flags = new Uint8Array([0x5d]); // UP | UV | BE | BS | AT
          var signCount = new Uint8Array([0x00, 0x00, 0x00, 0x01]);
          var aaguid = window.Base64Util.hexToBytes('fbfc3007154e4ecc8c0b6e020557d7bd');
          var credId = window.Base64Util.randomBytes(16);
          var credLen = new Uint8Array([0x00, credId.length]);
          var cose = new Map([
            [1, 2],
            [3, -7],
            [-1, 1],
            [-2, window.Base64Util.base64UrlToBytes(jwk.x)],
            [-3, window.Base64Util.base64UrlToBytes(jwk.y)]
          ]);
          var authData = window.Base64Util.concatBytes(rpHash, flags, signCount, aaguid, credLen, credId, window.CborDer.encodeCbor(cose));
          var attObj = new Map([
            ['fmt', 'none'],
            ['authData', authData],
            ['attStmt', new Map()]
          ]);
          var challenge = window.Base64Util.bytesToBase64Url(window.Base64Util.randomBytes(16));
          var clientData = JSON.stringify({
            type: 'webauthn.create',
            challenge: challenge,
            origin: 'https://example.com',
            crossOrigin: false
          });
          return {
            json: {
              id: window.Base64Util.bytesToBase64Url(credId),
              rawId: window.Base64Util.bytesToBase64Url(credId),
              type: 'public-key',
              authenticatorAttachment: 'platform',
              response: {
                attestationObject: window.Base64Util.bytesToBase64Url(window.CborDer.encodeCbor(attObj)),
                clientDataJSON: window.Base64Util.bytesToBase64Url(window.Base64Util.utf8ToBytes(clientData)),
                transports: ['internal', 'hybrid']
              }
            },
            jwk: jwk,
            challenge: challenge
          };
        });
      });
  }

  $('btn-sample-webauthn-att').addEventListener('click', function () {
    generateSampleAttestation().then(function (s) {
      $('wa-input').value = JSON.stringify(s.json, null, 2);
      $('wa-expected-rp').value = 'example.com';
      $('wa-expected-origin').value = 'https://example.com';
      $('wa-expected-challenge').value = s.challenge;
      $('wa-pubkey-jwk').value = JSON.stringify(s.jwk, null, 2);
      decodeWebAuthnFromUi();
    }).catch(function (err) {
      showAlert(err.message, 'error');
    });
  });

  $('btn-sample-webauthn-assert').addEventListener('click', function () {
    var subtle = window.Base64Util.getSubtleCrypto();
    if (!subtle) { showAlert('Web Crypto unavailable.', 'error'); return; }
    subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']).then(function (kp) {
      return Promise.all([
        subtle.exportKey('jwk', kp.publicKey),
        window.Base64Util.sha256(window.Base64Util.utf8ToBytes('example.com'))
      ]).then(function (res) {
        var jwk = res[0];
        var rpHash = res[1];
        var authData = window.Base64Util.concatBytes(rpHash, new Uint8Array([0x1d, 0x00, 0x00, 0x00, 0x07]));
        var challenge = window.Base64Util.bytesToBase64Url(window.Base64Util.randomBytes(16));
        var clientDataBytes = window.Base64Util.utf8ToBytes(JSON.stringify({
          type: 'webauthn.get',
          challenge: challenge,
          origin: 'https://example.com',
          crossOrigin: false
        }));
        return window.Base64Util.sha256(clientDataBytes).then(function (cdHash) {
          var signed = window.Base64Util.concatBytes(authData, cdHash);
          return subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, signed).then(function (sigP1363) {
            var derSig = window.CborDer.p1363ToDer(new Uint8Array(sigP1363), 32);
            var payload = {
              id: 'sample-cred-id',
              type: 'public-key',
              response: {
                authenticatorData: window.Base64Util.bytesToBase64Url(authData),
                clientDataJSON: window.Base64Util.bytesToBase64Url(clientDataBytes),
                signature: window.Base64Util.bytesToBase64Url(derSig)
              }
            };
            $('wa-input').value = JSON.stringify(payload, null, 2);
            $('wa-expected-rp').value = 'example.com';
            $('wa-expected-origin').value = 'https://example.com';
            $('wa-expected-challenge').value = challenge;
            $('wa-pubkey-jwk').value = JSON.stringify(jwk, null, 2);
            $('btn-wa-verify').click();
          });
        });
      });
    }).catch(function (err) {
      showAlert(err.message, 'error');
    });
  });

  /* ---- TAB 3: JWT / JWK VERIFIER ---- */
  function renderColoredJwt(parts) {
    var wrap = $('jwt-colored-wrap');
    var container = $('jwt-colored-token');
    clearNode(container);
    if (!parts || parts.length !== 3) {
      wrap.classList.add('hidden');
      return;
    }
    container.appendChild(el('span', { className: 'jwt-seg-header', text: parts[0] }));
    container.appendChild(el('span', { className: 'jwt-seg-dot', text: '.' }));
    container.appendChild(el('span', { className: 'jwt-seg-payload', text: parts[1] }));
    container.appendChild(el('span', { className: 'jwt-seg-dot', text: '.' }));
    container.appendChild(el('span', { className: 'jwt-seg-sig', text: parts[2] }));
    wrap.classList.remove('hidden');
  }

  function verifyJwtFromUi() {
    hideAlert();
    var token = $('jwt-token-input').value.trim();
    var key = $('jwt-key-input').value.trim();
    var expectedAlg = $('jwt-expected-alg').value || undefined;
    if (!token) {
      showAlert('Paste a JWT token to inspect or verify.', 'error');
      return;
    }
    window.JwtCrypto.verifyJwt(token, key, { expectedAlg: expectedAlg }).then(function (report) {
      renderColoredJwt(report.parsed.parts);
      var out = $('jwt-output');
      clearNode(out);
      out.classList.remove('hidden');

      var ver = report.verification;
      var verClass = ver.verified ? 'notice-ok' : (ver.status === 'NO_KEY_PROVIDED' ? 'notice-info' : 'notice-warn');
      out.appendChild(el('div', { className: 'notice-banner ' + verClass }, [
        el('strong', { text: ver.status + ': ' }),
        el('span', { text: ver.message })
      ]));

      if (report.lint.length > 0) {
        out.appendChild(makeCard('Security Lint Strip', report.lint.length + ' Finding(s)', 'badge-warn', [
          makeFindings(report.lint)
        ]));
      }

      if (report.parsed.header || report.parsed.payload) {
        out.appendChild(el('div', { className: 'grid-2' }, [
          makeCard('Header', report.parsed.header && report.parsed.header.alg ? report.parsed.header.alg : '', 'badge-info', [
            el('pre', { className: 'code-box', text: JSON.stringify(report.parsed.header, null, 2) })
          ]),
          makeCard('Payload (Claims)', '', 'badge-info', [
            el('pre', { className: 'code-box', text: JSON.stringify(report.parsed.payload, null, 2) })
          ])
        ]));
      }

      if (report.claims && report.claims.length > 0) {
        var tbody = el('tbody');
        report.claims.forEach(function (c) {
          tbody.appendChild(el('tr', null, [
            el('td', { className: 'mono', text: c.claim }),
            el('td', { className: 'mono', text: String(c.epoch) }),
            el('td', { className: 'mono', text: c.isoUtc }),
            el('td', { text: c.localString }),
            el('td', null, [
              el('span', {
                className: 'badge ' + (c.isExpired ? 'badge-error' : (c.isFuture ? 'badge-warn' : 'badge-ok')),
                text: c.relative
              })
            ])
          ]));
        });
        out.appendChild(makeCard('Timestamp Claims', report.claims.length + ' Claim(s)', '', [
          el('div', { className: 'table-wrap' }, [
            el('table', { className: 'data-table' }, [
              el('thead', null, [
                el('tr', null, [
                  el('th', { text: 'Claim' }),
                  el('th', { text: 'Epoch' }),
                  el('th', { text: 'ISO UTC' }),
                  el('th', { text: 'Local Time' }),
                  el('th', { text: 'Relative' })
                ])
              ]),
              tbody
            ])
          ])
        ]));
      }
    }).catch(function (err) {
      showAlert('JWT inspection failed: ' + err.message, 'error');
    });
  }

  $('btn-jwt-verify').addEventListener('click', verifyJwtFromUi);

  $('btn-sample-jwt-valid').addEventListener('click', function () {
    var subtle = window.Base64Util.getSubtleCrypto();
    if (!subtle) { showAlert('Web Crypto unavailable.', 'error'); return; }
    var now = Math.floor(Date.now() / 1000);
    subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']).then(function (kp) {
      return subtle.exportKey('jwk', kp.publicKey).then(function (pubJwk) {
        var header = window.Base64Util.bytesToBase64Url(window.Base64Util.utf8ToBytes(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'ephemeral-sample-1' })));
        var payload = window.Base64Util.bytesToBase64Url(window.Base64Util.utf8ToBytes(JSON.stringify({
          iss: 'https://idp.example.com',
          aud: 'https://api.example.com',
          sub: 'alice@example.com',
          iat: now,
          nbf: now - 5,
          exp: now + 3600
        })));
        var signingInput = header + '.' + payload;
        return subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, window.Base64Util.utf8ToBytes(signingInput)).then(function (sig) {
          var token = signingInput + '.' + window.Base64Util.bytesToBase64Url(new Uint8Array(sig));
          $('jwt-token-input').value = token;
          $('jwt-key-input').value = JSON.stringify(pubJwk, null, 2);
          $('jwt-expected-alg').value = 'ES256';
          verifyJwtFromUi();
        });
      });
    }).catch(function (err) {
      showAlert(err.message, 'error');
    });
  });

  $('btn-sample-jwt-none').addEventListener('click', function () {
    var h = window.Base64Util.bytesToBase64Url(window.Base64Util.utf8ToBytes(JSON.stringify({ alg: 'none', typ: 'JWT' })));
    var p = window.Base64Util.bytesToBase64Url(window.Base64Util.utf8ToBytes(JSON.stringify({
      sub: 'admin@example.com',
      role: 'superadmin',
      exp: Math.floor(Date.now() / 1000) - 120
    })));
    $('jwt-token-input').value = h + '.' + p + '.';
    $('jwt-key-input').value = '';
    verifyJwtFromUi();
  });

  /* ---- TAB 4: SAML / OIDC DECODER ---- */
  function renderSamlReport(report) {
    var out = $('saml-output');
    clearNode(out);
    out.classList.remove('hidden');

    if (report.warnings.length > 0) {
      out.appendChild(makeCard('Warnings & Signature Notices', report.warnings.length + ' Note(s)', 'badge-warn', [
        makeFindings(report.warnings.map(function (w) {
          var isSha1 = /SHA-1/i.test(w);
          return { severity: isSha1 ? 'high' : 'medium', title: w };
        }))
      ]));
    }

    var summaryPairs = [
      ['Root Element', report.rootType],
      ['Encoding Detected', report.encodingDetected + ' (' + report.inputBytes + 'B -> ' + report.outputBytes + 'B)'],
      ['ID', report.id],
      ['Version', report.version],
      ['IssueInstant', report.issueInstant],
      ['Destination', report.destination],
      ['InResponseTo', report.inResponseTo],
      ['Issuer', report.issuer]
    ];
    if (report.status) {
      summaryPairs.push(['StatusCode', report.status.statusCode]);
      if (report.status.subStatusCode) summaryPairs.push(['SubStatusCode', report.status.subStatusCode]);
      if (report.status.statusMessage) summaryPairs.push(['StatusMessage', report.status.statusMessage]);
    }
    out.appendChild(makeCard('SAML Envelope', report.rootType, 'badge-info', [makeKvList(summaryPairs)]));

    report.assertions.forEach(function (a, i) {
      var body = [
        makeKvList([
          ['Assertion ID', a.id],
          ['Issuer', a.issuer],
          ['NameID', a.subject ? a.subject.nameId : null],
          ['NameID Format', a.subject ? a.subject.format : null],
          ['NotBefore', a.conditions.notBefore + (a.conditions.isNotYetValid ? ' (FUTURE!)' : '')],
          ['NotOnOrAfter', a.conditions.notOnOrAfter + (a.conditions.isExpired ? ' (EXPIRED!)' : '')],
          ['Audiences', a.conditions.audiences.join(', ')],
          ['AuthnContext', a.authnStatement ? a.authnStatement.authnContextClassRef : null],
          ['SessionIndex', a.authnStatement ? a.authnStatement.sessionIndex : null],
          ['XML Signature', a.signatureInfo.present ? (a.signatureInfo.usesSha1 ? 'Present (SHA-1 WARNING — unverified)' : 'Present (unverified metadata only)') : 'None']
        ])
      ];

      if (a.signatureInfo.present && a.signatureInfo.algorithms) {
        body.push(el('h4', { style: 'margin-top:12px;margin-bottom:6px;font-size:0.8rem', text: 'Signature Algorithms' }));
        body.push(makeKvList([
          ['Canonicalization', a.signatureInfo.algorithms.canonicalizationMethod],
          ['SignatureMethod', a.signatureInfo.algorithms.signatureMethod],
          ['DigestMethod', a.signatureInfo.algorithms.digestMethod]
        ]));
      }

      if (a.signatureInfo.certificateMetadata) {
        body.push(el('h4', { style: 'margin-top:12px;margin-bottom:6px;font-size:0.8rem', text: 'Embedded X.509 Certificate Metadata (read-only)' }));
        body.push(el('pre', { className: 'code-box', text: JSON.stringify(a.signatureInfo.certificateMetadata, null, 2) }));
      }

      if (a.attributes.length > 0) {
        var tbody = el('tbody');
        a.attributes.forEach(function (attr) {
          tbody.appendChild(el('tr', null, [
            el('td', { className: 'mono', text: attr.name }),
            el('td', { text: attr.friendlyName || '—' }),
            el('td', { className: 'mono', text: attr.values.join(', ') })
          ]));
        });
        body.push(el('h4', { style: 'margin-top:12px;margin-bottom:6px;font-size:0.8rem', text: 'Attributes (' + a.attributes.length + ')' }));
        body.push(el('div', { className: 'table-wrap' }, [
          el('table', { className: 'data-table' }, [
            el('thead', null, [
              el('tr', null, [
                el('th', { text: 'Name' }),
                el('th', { text: 'FriendlyName' }),
                el('th', { text: 'Values' })
              ])
            ]),
            tbody
          ])
        ]));
      }

      out.appendChild(makeCard('Assertion #' + (i + 1), a.conditions.isExpired ? 'EXPIRED' : 'Decoded', a.conditions.isExpired ? 'badge-error' : 'badge-ok', body));
    });

    out.appendChild(el('div', { className: 'panel-card' }, [
      el('details', { className: 'section-details' }, [
        el('summary', { text: 'Decoded XML Source (' + report.outputBytes + ' bytes)' }),
        el('pre', { className: 'code-box', text: report.xml })
      ])
    ]));
  }

  $('btn-saml-decode').addEventListener('click', function () {
    hideAlert();
    var raw = $('saml-input').value.trim();
    if (!raw) {
      showAlert('Paste a SAML XML, Base64, or HTTP-Redirect DEFLATE payload first.', 'error');
      return;
    }
    window.SamlParse.parseSaml(raw).then(function (report) {
      renderSamlReport(report);
    }).catch(function (err) {
      showAlert('SAML decode rejected/failed: ' + err.message, 'error');
    });
  });

  $('btn-sample-saml').addEventListener('click', function () {
    var now = new Date();
    var notBefore = new Date(now.getTime() - 60000).toISOString();
    var notAfter = new Date(now.getTime() + 300000).toISOString();
    var sampleXml = [
      '<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" ID="_resp_sample" Version="2.0" IssueInstant="' + now.toISOString() + '" Destination="https://sp.example.com/acs">',
      '  <saml:Issuer>https://idp.example.com/saml</saml:Issuer>',
      '  <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>',
      '  <saml:Assertion ID="_assert_sample" Version="2.0" IssueInstant="' + now.toISOString() + '">',
      '    <saml:Issuer>https://idp.example.com/saml</saml:Issuer>',
      '    <ds:Signature>',
      '      <ds:SignedInfo>',
      '        <ds:CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"/>',
      '        <ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>',
      '        <ds:Reference URI="#_assert_sample"><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/></ds:Reference>',
      '      </ds:SignedInfo>',
      '    </ds:Signature>',
      '    <saml:Subject>',
      '      <saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">alice@example.com</saml:NameID>',
      '      <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">',
      '        <saml:SubjectConfirmationData Recipient="https://sp.example.com/acs" NotOnOrAfter="' + notAfter + '"/>',
      '      </saml:SubjectConfirmation>',
      '    </saml:Subject>',
      '    <saml:Conditions NotBefore="' + notBefore + '" NotOnOrAfter="' + notAfter + '">',
      '      <saml:AudienceRestriction><saml:Audience>https://sp.example.com/metadata</saml:Audience></saml:AudienceRestriction>',
      '    </saml:Conditions>',
      '    <saml:AuthnStatement AuthnInstant="' + now.toISOString() + '" SessionIndex="_sess_01">',
      '      <saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext>',
      '    </saml:AuthnStatement>',
      '    <saml:AttributeStatement>',
      '      <saml:Attribute Name="email" FriendlyName="Email Address"><saml:AttributeValue>alice@example.com</saml:AttributeValue></saml:Attribute>',
      '      <saml:Attribute Name="groups" FriendlyName="Groups"><saml:AttributeValue>iam-engineers</saml:AttributeValue><saml:AttributeValue>security-review</saml:AttributeValue></saml:Attribute>',
      '    </saml:AttributeStatement>',
      '  </saml:Assertion>',
      '</samlp:Response>'
    ].join('\n');
    $('saml-input').value = window.Base64Util.bytesToBase64(window.Base64Util.utf8ToBytes(sampleXml));
    $('btn-saml-decode').click();
  });

  /* ---- Boot ---- */
  renderSessionCredentials();
  if (window.WebAuthnLive) {
    window.WebAuthnLive.probeCapabilities().then(renderCapabilities);
  }
})();
