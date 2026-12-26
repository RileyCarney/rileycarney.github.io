/* ============================================================
   webauthn-decode.js — WebAuthn Level 3 & FIDO2 decoder/verifier
   UMD: window.WebAuthnDecode / module.exports
   Parses authenticatorData bitfields, AAGUID, COSE keys -> JWK,
   attestationObject, clientDataJSON, L3 JSON conversion helpers,
   and verifies assertions locally via Web Crypto (DER -> P1363).
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./base64-util.js'), require('./cbor-der.js'));
  } else {
    root.WebAuthnDecode = factory(root.Base64Util, root.CborDer);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Base64Util, CborDer) {
  'use strict';

  var KNOWN_AAGUIDS = {
    '00000000-0000-0000-0000-000000000000': 'Zero AAGUID (none / software)',
    'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'Apple Passwords / iCloud Keychain',
    'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud Keychain (Managed)',
    'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
    'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
    'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
    '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
    '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello (Hardware)',
    'cb69481e-8ff7-4039-93ec-0a2729a154a8': 'YubiKey 5 Series (FIPS)',
    'ee882879-721c-4913-9775-3dfcce97072a': 'YubiKey 5 Series',
    '2fc0579f-8113-47ea-b116-bb5a8db9202a': 'YubiKey 5C / Bio',
    '149a2021-8ef6-4133-96b8-81f8d5b7f1f5': 'YubiKey 5 NFC'
  };

  var COSE_KTY_NAMES = {
    1: 'OKP',
    2: 'EC2',
    3: 'RSA',
    4: 'Symmetric'
  };

  var COSE_ALG_NAMES = {
    '-7': 'ES256 (ECDSA w/ SHA-256)',
    '-8': 'EdDSA (Ed25519)',
    '-35': 'ES384 (ECDSA w/ SHA-384)',
    '-36': 'ES512 (ECDSA w/ SHA-512)',
    '-37': 'PS256 (RSASSA-PSS w/ SHA-256)',
    '-38': 'PS384 (RSASSA-PSS w/ SHA-384)',
    '-39': 'PS512 (RSASSA-PSS w/ SHA-512)',
    '-257': 'RS256 (RSASSA-PKCS1-v1_5 w/ SHA-256)',
    '-258': 'RS384 (RSASSA-PKCS1-v1_5 w/ SHA-384)',
    '-259': 'RS512 (RSASSA-PKCS1-v1_5 w/ SHA-512)',
    '-65535': 'RS1 (RSASSA-PKCS1-v1_5 w/ SHA-1 — deprecated)'
  };

  var COSE_EC2_CURVES = {
    1: { crv: 'P-256', size: 32, defaultAlg: -7 },
    2: { crv: 'P-384', size: 48, defaultAlg: -35 },
    3: { crv: 'P-521', size: 66, defaultAlg: -36 }
  };

  var COSE_OKP_CURVES = {
    4: { crv: 'X25519', size: 32 },
    6: { crv: 'Ed25519', size: 32, defaultAlg: -8 }
  };

  function getMapVal(mapOrObj, key) {
    if (mapOrObj instanceof Map) {
      return mapOrObj.get(key);
    }
    if (mapOrObj && typeof mapOrObj === 'object') {
      if (Object.prototype.hasOwnProperty.call(mapOrObj, key)) {
        return mapOrObj[key];
      }
      var sk = String(key);
      if (Object.prototype.hasOwnProperty.call(mapOrObj, sk)) {
        return mapOrObj[sk];
      }
    }
    return undefined;
  }

  function hasMapKey(mapOrObj, key) {
    if (mapOrObj instanceof Map) return mapOrObj.has(key);
    if (mapOrObj && typeof mapOrObj === 'object') {
      return Object.prototype.hasOwnProperty.call(mapOrObj, key) ||
        Object.prototype.hasOwnProperty.call(mapOrObj, String(key));
    }
    return false;
  }

  function decodeInputBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer || ArrayBuffer.isView(input)) {
      return Base64Util.toUint8Array(input);
    }
    if (typeof input === 'string') {
      var trimmed = input.trim();
      if (/^[0-9a-fA-F\s:_-]+$/.test(trimmed) && trimmed.replace(/[\s:_-]+/g, '').length >= 2 && trimmed.replace(/[\s:_-]+/g, '').length % 2 === 0 && /^[0-9a-fA-F]+$/.test(trimmed.replace(/[\s:_-]+/g, '')) && trimmed.length > 64 && !/[g-zG-Z\-_]/.test(trimmed)) {
        // Ambiguous long hex-only strings are normally rare; prefer base64url unless prefixed with 0x
      }
      if (/^0x/i.test(trimmed)) {
        return Base64Util.hexToBytes(trimmed.slice(2));
      }
      if (/[+/=]/.test(trimmed)) {
        return Base64Util.base64ToBytes(trimmed);
      }
      return Base64Util.base64UrlToBytes(trimmed);
    }
    throw new TypeError('Expected Uint8Array, ArrayBuffer, or Base64/Base64URL string.');
  }

  function coseKeyToJwk(coseMap) {
    var warnings = [];
    var kty = getMapVal(coseMap, 1);
    var alg = getMapVal(coseMap, 3);
    var kid = getMapVal(coseMap, 2);

    var algName = alg !== undefined ? (COSE_ALG_NAMES[String(alg)] || ('COSE alg ' + alg)) : 'Unspecified';
    var base = {
      ok: false,
      coseKty: kty,
      keyType: COSE_KTY_NAMES[kty] || ('Unknown (' + String(kty) + ')'),
      coseAlg: alg !== undefined ? alg : null,
      algorithm: algName,
      curve: null,
      kid: kid instanceof Uint8Array ? Base64Util.bytesToBase64Url(kid) : (kid || null),
      jwk: null,
      parameters: CborDer.toJsonSafe(coseMap),
      warnings: warnings
    };

    if (alg === -65535) {
      warnings.push('Legacy SHA-1 algorithm (RS1 / -65535) detected.');
    }

    if (kty === 2) {
      // EC2
      var crvId = getMapVal(coseMap, -1);
      var xBytes = getMapVal(coseMap, -2);
      var yBytes = getMapVal(coseMap, -3);
      var ecSpec = COSE_EC2_CURVES[crvId];
      if (!ecSpec) {
        warnings.push('Unsupported EC2 curve id: ' + String(crvId));
        return base;
      }
      if (!(xBytes instanceof Uint8Array) || !(yBytes instanceof Uint8Array)) {
        warnings.push('EC2 COSE key is missing x (-2) or y (-3) coordinate bytes.');
        return base;
      }
      if (xBytes.length !== ecSpec.size || yBytes.length !== ecSpec.size) {
        warnings.push('EC2 coordinate length mismatch for ' + ecSpec.crv + ' (expected ' + ecSpec.size + ' bytes, got x=' + xBytes.length + ', y=' + yBytes.length + ').');
        return base;
      }
      base.curve = ecSpec.crv;
      base.jwk = {
        kty: 'EC',
        crv: ecSpec.crv,
        x: Base64Util.bytesToBase64Url(xBytes),
        y: Base64Util.bytesToBase64Url(yBytes),
        ext: true
      };
      if (base.coseAlg === null) base.coseAlg = ecSpec.defaultAlg;
      base.ok = true;
      return base;
    }

    if (kty === 3) {
      // RSA
      var nBytes = getMapVal(coseMap, -1);
      var eBytes = getMapVal(coseMap, -2);
      if (!(nBytes instanceof Uint8Array) || !(eBytes instanceof Uint8Array)) {
        warnings.push('RSA COSE key is missing modulus n (-1) or exponent e (-2).');
        return base;
      }
      if (nBytes.length < 128) {
        warnings.push('RSA modulus length is unusually short (' + (nBytes.length * 8) + ' bits).');
      }
      base.curve = (nBytes.length * 8) + '-bit modulus';
      base.jwk = {
        kty: 'RSA',
        n: Base64Util.bytesToBase64Url(nBytes),
        e: Base64Util.bytesToBase64Url(eBytes),
        ext: true
      };
      base.ok = true;
      return base;
    }

    if (kty === 1) {
      // OKP
      var okpCrvId = getMapVal(coseMap, -1);
      var okpX = getMapVal(coseMap, -2);
      var okpSpec = COSE_OKP_CURVES[okpCrvId];
      if (!okpSpec) {
        warnings.push('Unsupported OKP curve id: ' + String(okpCrvId));
        return base;
      }
      if (!(okpX instanceof Uint8Array) || okpX.length !== okpSpec.size) {
        warnings.push('OKP public key coordinate length mismatch for ' + okpSpec.crv + '.');
        return base;
      }
      base.curve = okpSpec.crv;
      base.jwk = {
        kty: 'OKP',
        crv: okpSpec.crv,
        x: Base64Util.bytesToBase64Url(okpX),
        ext: true
      };
      if (okpSpec.defaultAlg !== undefined && base.coseAlg === null) {
        base.coseAlg = okpSpec.defaultAlg;
      }
      base.ok = true;
      return base;
    }

    warnings.push('Unsupported COSE key type: ' + String(kty));
    return base;
  }

  function parseAuthenticatorData(input) {
    var bytes = decodeInputBytes(input);
    if (bytes.length < 37) {
      throw new Error('authenticatorData is too short (' + bytes.length + ' bytes; minimum is 37).');
    }

    var warnings = [];
    var rpIdHash = bytes.slice(0, 32);
    var flagsByte = bytes[32];
    var signCount = Base64Util.readUint32BE(bytes, 33);

    var flags = {
      raw: flagsByte,
      binary: flagsByte.toString(2).padStart(8, '0'),
      hex: '0x' + flagsByte.toString(16).padStart(2, '0'),
      up: (flagsByte & 0x01) !== 0,
      rfu1: (flagsByte & 0x02) !== 0,
      uv: (flagsByte & 0x04) !== 0,
      be: (flagsByte & 0x08) !== 0,
      bs: (flagsByte & 0x10) !== 0,
      rfu2: (flagsByte & 0x20) !== 0,
      at: (flagsByte & 0x40) !== 0,
      ed: (flagsByte & 0x80) !== 0
    };

    if (flags.bs && !flags.be) {
      warnings.push('Invalid backup flag combination: BS (Backup State) is 1 while BE (Backup Eligible) is 0.');
    }
    if (flags.rfu1 || flags.rfu2) {
      warnings.push('Reserved authenticatorData flag bit(s) are set.');
    }

    var offset = 37;
    var attestedCredentialData = null;
    var extensions = null;
    var segments = [
      { label: 'rpIdHash', start: 0, end: 32, length: 32 },
      { label: 'flags', start: 32, end: 33, length: 1 },
      { label: 'signCount', start: 33, end: 37, length: 4 }
    ];

    if (flags.at) {
      if (offset + 18 > bytes.length) {
        throw new Error('authenticatorData has AT flag set but is truncated before credentialIdLength.');
      }
      var aaguidBytes = bytes.slice(offset, offset + 16);
      var aaguid = Base64Util.formatUuid(aaguidBytes);
      segments.push({ label: 'aaguid', start: offset, end: offset + 16, length: 16 });
      offset += 16;

      var credIdLen = Base64Util.readUint16BE(bytes, offset);
      segments.push({ label: 'credentialIdLength', start: offset, end: offset + 2, length: 2 });
      offset += 2;

      if (offset + credIdLen > bytes.length) {
        throw new Error('authenticatorData credentialId extends past end of buffer (' + credIdLen + ' bytes expected).');
      }
      var credentialId = bytes.slice(offset, offset + credIdLen);
      segments.push({ label: 'credentialId', start: offset, end: offset + credIdLen, length: credIdLen });
      offset += credIdLen;

      var coseDecoded = CborDer.decodeCbor(bytes, {
        offset: offset,
        allowTrailing: true,
        mapMode: 'map'
      });
      if (!(coseDecoded.value instanceof Map)) {
        throw new Error('COSE credentialPublicKey must be a CBOR map.');
      }
      segments.push({
        label: 'credentialPublicKey (COSE)',
        start: offset,
        end: coseDecoded.endOffset,
        length: coseDecoded.bytesRead
      });
      offset = coseDecoded.endOffset;

      var coseInfo = coseKeyToJwk(coseDecoded.value);
      if (coseInfo.warnings.length > 0) {
        warnings = warnings.concat(coseInfo.warnings);
      }

      attestedCredentialData = {
        aaguid: aaguid,
        aaguidLabel: KNOWN_AAGUIDS[aaguid] || 'Unknown Authenticator',
        credentialIdLength: credIdLen,
        credentialIdBytes: credentialId,
        credentialIdBase64Url: Base64Util.bytesToBase64Url(credentialId),
        credentialIdHex: Base64Util.bytesToHex(credentialId),
        coseKeyMap: coseDecoded.value,
        coseKey: coseInfo
      };
    }

    if (flags.ed) {
      if (offset >= bytes.length) {
        warnings.push('ED (Extension Data) flag is set but no extension bytes remain.');
      } else {
        var extDecoded = CborDer.decodeCbor(bytes, {
          offset: offset,
          allowTrailing: false,
          mapMode: 'map'
        });
        segments.push({
          label: 'extensions (CBOR)',
          start: offset,
          end: extDecoded.endOffset,
          length: extDecoded.bytesRead
        });
        offset = extDecoded.endOffset;
        extensions = CborDer.toJsonSafe(extDecoded.value);
      }
    }

    var trailingBytes = bytes.length - offset;
    if (trailingBytes > 0) {
      warnings.push('Found ' + trailingBytes + ' unexpected trailing byte(s) after authenticatorData.');
    }

    return {
      rawBytes: bytes,
      byteLength: bytes.length,
      rpIdHashBytes: rpIdHash,
      rpIdHashHex: Base64Util.bytesToHex(rpIdHash),
      rpIdHashBase64Url: Base64Util.bytesToBase64Url(rpIdHash),
      flags: flags,
      signCount: signCount,
      attestedCredentialData: attestedCredentialData,
      extensions: extensions,
      segments: segments,
      warnings: warnings,
      hexDump: Base64Util.formatHexDump(bytes)
    };
  }

  function decodeAttestationObject(input) {
    var bytes = decodeInputBytes(input);
    var decoded = CborDer.decodeCbor(bytes, { allowTrailing: false, mapMode: 'map' });
    if (!(decoded.value instanceof Map)) {
      throw new Error('attestationObject must be a CBOR map.');
    }
    var fmt = getMapVal(decoded.value, 'fmt');
    var authDataBytes = getMapVal(decoded.value, 'authData');
    var attStmt = getMapVal(decoded.value, 'attStmt');

    if (typeof fmt !== 'string') {
      throw new Error('attestationObject is missing string "fmt" field.');
    }
    if (!(authDataBytes instanceof Uint8Array)) {
      throw new Error('attestationObject is missing byte-string "authData" field.');
    }

    var authData = parseAuthenticatorData(authDataBytes);
    var warnings = authData.warnings.slice();
    var knownFormats = ['none', 'packed', 'fido-u2f', 'apple', 'tpm', 'android-key', 'android-safetynet'];
    var knownFormat = knownFormats.indexOf(fmt) !== -1;
    if (!knownFormat) {
      warnings.push('Unrecognized attestation format "' + fmt + '". Showing raw CBOR & hex dump.');
    }

    var attStmtSummary = {
      format: fmt,
      knownFormat: knownFormat,
      raw: CborDer.toJsonSafe(attStmt),
      alg: null,
      algName: null,
      sigLength: null,
      certificates: []
    };

    if (attStmt instanceof Map) {
      var attAlg = getMapVal(attStmt, 'alg');
      if (typeof attAlg === 'number') {
        attStmtSummary.alg = attAlg;
        attStmtSummary.algName = COSE_ALG_NAMES[String(attAlg)] || ('COSE alg ' + attAlg);
      }
      var attSig = getMapVal(attStmt, 'sig');
      if (attSig instanceof Uint8Array) {
        attStmtSummary.sigLength = attSig.length;
        attStmtSummary.sigHex = Base64Util.bytesToHex(attSig);
      }
      var x5c = getMapVal(attStmt, 'x5c');
      if (Array.isArray(x5c)) {
        for (var i = 0; i < x5c.length; i++) {
          if (x5c[i] instanceof Uint8Array) {
            try {
              attStmtSummary.certificates.push(CborDer.parseX509BasicInfo(x5c[i]));
            } catch (err) {
              attStmtSummary.certificates.push({
                parseError: err.message,
                byteLength: x5c[i].length
              });
            }
          }
        }
      }
    }

    return {
      fmt: fmt,
      authData: authData,
      attStmt: attStmtSummary,
      rawBytes: bytes,
      hexDump: Base64Util.formatHexDump(bytes),
      warnings: warnings
    };
  }

  function decodeClientDataJSON(input) {
    var bytes;
    var text;
    if (typeof input === 'string') {
      var trimmed = input.trim();
      if (trimmed.charAt(0) === '{') {
        text = trimmed;
        bytes = Base64Util.utf8ToBytes(trimmed);
      } else {
        bytes = decodeInputBytes(trimmed);
        text = Base64Util.bytesToUtf8(bytes, { fatal: true });
      }
    } else {
      bytes = Base64Util.toUint8Array(input);
      text = Base64Util.bytesToUtf8(bytes, { fatal: true });
    }

    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('clientDataJSON must decode to a JSON object.');
    }

    return {
      rawBytes: bytes,
      rawText: text,
      type: parsed.type || null,
      challenge: parsed.challenge || null,
      origin: parsed.origin || null,
      crossOrigin: typeof parsed.crossOrigin === 'boolean' ? parsed.crossOrigin : null,
      topOrigin: parsed.topOrigin || null,
      tokenBinding: parsed.tokenBinding || null,
      parsed: parsed
    };
  }

  function verifyRpIdHash(rpIdHashBytes, expectedRpId) {
    var hashBytes = decodeInputBytes(rpIdHashBytes);
    var rpId = String(expectedRpId || '').trim();
    if (!rpId) {
      return Promise.resolve({ checked: false, match: null, expectedHashHex: null });
    }
    return Base64Util.sha256(Base64Util.utf8ToBytes(rpId)).then(function (expectedHash) {
      return {
        checked: true,
        expectedRpId: rpId,
        expectedHashHex: Base64Util.bytesToHex(expectedHash),
        actualHashHex: Base64Util.bytesToHex(hashBytes),
        match: Base64Util.bytesEqual(hashBytes, expectedHash)
      };
    });
  }

  function mapCoseAlgToWebCrypto(coseAlg, jwk) {
    if (coseAlg === -7 || (coseAlg === null && jwk.kty === 'EC' && jwk.crv === 'P-256')) {
      return {
        importParams: { name: 'ECDSA', namedCurve: 'P-256' },
        verifyParams: { name: 'ECDSA', hash: 'SHA-256' },
        ecSize: 32,
        label: 'ES256'
      };
    }
    if (coseAlg === -35 || (coseAlg === null && jwk.kty === 'EC' && jwk.crv === 'P-384')) {
      return {
        importParams: { name: 'ECDSA', namedCurve: 'P-384' },
        verifyParams: { name: 'ECDSA', hash: 'SHA-384' },
        ecSize: 48,
        label: 'ES384'
      };
    }
    if (coseAlg === -36 || (coseAlg === null && jwk.kty === 'EC' && jwk.crv === 'P-521')) {
      return {
        importParams: { name: 'ECDSA', namedCurve: 'P-521' },
        verifyParams: { name: 'ECDSA', hash: 'SHA-512' },
        ecSize: 66,
        label: 'ES512'
      };
    }
    if (coseAlg === -8 || (coseAlg === null && jwk.kty === 'OKP' && jwk.crv === 'Ed25519')) {
      return {
        importParams: { name: 'Ed25519' },
        verifyParams: { name: 'Ed25519' },
        ecSize: null,
        label: 'EdDSA (Ed25519)'
      };
    }
    if (coseAlg === -257 || (coseAlg === null && jwk.kty === 'RSA')) {
      return {
        importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        verifyParams: { name: 'RSASSA-PKCS1-v1_5' },
        ecSize: null,
        label: 'RS256'
      };
    }
    if (coseAlg === -258) {
      return {
        importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-384' },
        verifyParams: { name: 'RSASSA-PKCS1-v1_5' },
        ecSize: null,
        label: 'RS384'
      };
    }
    if (coseAlg === -259) {
      return {
        importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-512' },
        verifyParams: { name: 'RSASSA-PKCS1-v1_5' },
        ecSize: null,
        label: 'RS512'
      };
    }
    if (coseAlg === -37) {
      return {
        importParams: { name: 'RSA-PSS', hash: 'SHA-256' },
        verifyParams: { name: 'RSA-PSS', saltLength: 32 },
        ecSize: null,
        label: 'PS256'
      };
    }
    if (coseAlg === -38) {
      return {
        importParams: { name: 'RSA-PSS', hash: 'SHA-384' },
        verifyParams: { name: 'RSA-PSS', saltLength: 48 },
        ecSize: null,
        label: 'PS384'
      };
    }
    if (coseAlg === -39) {
      return {
        importParams: { name: 'RSA-PSS', hash: 'SHA-512' },
        verifyParams: { name: 'RSA-PSS', saltLength: 64 },
        ecSize: null,
        label: 'PS512'
      };
    }
    return null;
  }

  function verifyAssertionSignature(params) {
    var subtle = Base64Util.getSubtleCrypto();
    if (!subtle) {
      return Promise.resolve({
        verified: false,
        code: 'WEB_CRYPTO_UNAVAILABLE',
        message: 'Web Crypto API is unavailable in this context.'
      });
    }

    var authDataBytes;
    var clientDataBytes;
    var sigBytes;
    var clientData;
    var authData;
    try {
      authDataBytes = decodeInputBytes(params.authenticatorData);
      authData = parseAuthenticatorData(authDataBytes);
      clientData = decodeClientDataJSON(params.clientDataJSON);
      clientDataBytes = clientData.rawBytes;
      sigBytes = decodeInputBytes(params.signature);
    } catch (err) {
      return Promise.resolve({
        verified: false,
        code: 'INVALID_INPUT',
        message: err.message
      });
    }

    var jwk = null;
    var coseAlg = params.coseAlg !== undefined ? params.coseAlg : null;
    if (params.coseKey) {
      var coseMap = params.coseKey instanceof Map
        ? params.coseKey
        : CborDer.decodeCbor(decodeInputBytes(params.coseKey), { mapMode: 'map' }).value;
      var conv = coseKeyToJwk(coseMap);
      if (!conv.ok) {
        return Promise.resolve({
          verified: false,
          code: 'INVALID_COSE_KEY',
          message: conv.warnings.join(' ') || 'Unable to convert COSE key to JWK.'
        });
      }
      jwk = conv.jwk;
      if (coseAlg === null) coseAlg = conv.coseAlg;
    } else if (params.jwk) {
      jwk = typeof params.jwk === 'string' ? JSON.parse(params.jwk) : params.jwk;
    } else {
      return Promise.resolve({
        verified: false,
        code: 'MISSING_KEY',
        message: 'A COSE public key or JWK public key is required to verify the assertion signature.'
      });
    }

    var algSpec = mapCoseAlgToWebCrypto(coseAlg, jwk);
    if (!algSpec) {
      return Promise.resolve({
        verified: false,
        code: 'ALG_UNSUPPORTED_IN_BROWSER',
        message: 'Unsupported COSE algorithm: ' + String(coseAlg)
      });
    }

    // Build safe public-only JWK
    var pubJwk = { kty: jwk.kty, ext: true };
    if (jwk.kty === 'EC') {
      pubJwk.crv = jwk.crv;
      pubJwk.x = jwk.x;
      pubJwk.y = jwk.y;
    } else if (jwk.kty === 'RSA') {
      pubJwk.n = jwk.n;
      pubJwk.e = jwk.e;
    } else if (jwk.kty === 'OKP') {
      pubJwk.crv = jwk.crv;
      pubJwk.x = jwk.x;
    }

    var sigToVerify = sigBytes;
    if (algSpec.ecSize) {
      try {
        sigToVerify = CborDer.derToP1363(sigBytes, algSpec.ecSize);
      } catch (err) {
        return Promise.resolve({
          verified: false,
          code: 'INVALID_DER_SIGNATURE',
          message: 'Failed to convert ASN.1 DER signature to P1363: ' + err.message
        });
      }
    }

    return Promise.all([
      Base64Util.sha256(clientDataBytes),
      verifyRpIdHash(authData.rpIdHashBytes, params.expectedRpId)
    ]).then(function (results) {
      var clientDataHash = results[0];
      var rpCheck = results[1];
      var signedData = Base64Util.concatBytes(authDataBytes, clientDataHash);

      return subtle.importKey('jwk', pubJwk, algSpec.importParams, false, ['verify'])
        .then(function (cryptoKey) {
          return subtle.verify(algSpec.verifyParams, cryptoKey, sigToVerify, signedData);
        })
        .then(function (sigOk) {
          var checks = {
            signatureValid: Boolean(sigOk),
            rpIdHash: rpCheck,
            originMatch: params.expectedOrigin ? (clientData.origin === params.expectedOrigin) : null,
            challengeMatch: params.expectedChallenge ? (clientData.challenge === params.expectedChallenge) : null,
            typeIsGet: clientData.type === 'webauthn.get'
          };
          var issues = [];
          if (!sigOk) issues.push('Cryptographic signature over authData || SHA-256(clientDataJSON) failed.');
          if (rpCheck.checked && !rpCheck.match) issues.push('RP ID hash mismatch.');
          if (checks.originMatch === false) issues.push('Origin mismatch (got ' + clientData.origin + ').');
          if (checks.challengeMatch === false) issues.push('Challenge mismatch.');
          if (!checks.typeIsGet) issues.push('clientDataJSON.type is "' + clientData.type + '" (expected "webauthn.get").');

          return {
            verified: sigOk && (rpCheck.match !== false) && (checks.originMatch !== false) && (checks.challengeMatch !== false) && checks.typeIsGet,
            signatureValid: Boolean(sigOk),
            algorithm: algSpec.label,
            code: sigOk ? (issues.length === 0 ? 'VERIFIED' : 'VERIFIED_SIG_WITH_CLAIM_MISMATCH') : 'SIGNATURE_INVALID',
            checks: checks,
            issues: issues,
            message: sigOk
              ? (issues.length === 0 ? 'Assertion signature and checks verified.' : 'Signature valid, but binding check(s) failed: ' + issues.join(' '))
              : 'Assertion signature did not verify.'
          };
        })
        .catch(function (err) {
          if (err && (err.name === 'NotSupportedError' || /not supported/i.test(err.message || ''))) {
            return {
              verified: false,
              code: 'ALG_UNSUPPORTED_IN_BROWSER',
              algorithm: algSpec.label,
              message: 'Algorithm ' + algSpec.label + ' is not supported by this browser Web Crypto implementation.'
            };
          }
          return {
            verified: false,
            code: 'CRYPTO_ERROR',
            algorithm: algSpec.label,
            message: err ? err.message : 'Verification error.'
          };
        });
    });
  }

  /* ---- WebAuthn Level 3 JSON Conversion Helpers (Fallback + Native) ---- */
  function convertDescriptorList(list) {
    if (!Array.isArray(list)) return undefined;
    return list.map(function (item) {
      var out = {
        type: item.type || 'public-key',
        id: Base64Util.base64UrlToBytes(item.id)
      };
      if (Array.isArray(item.transports)) out.transports = item.transports.slice();
      return out;
    });
  }

  function convertPrfValues(vals) {
    if (!vals || typeof vals !== 'object') return undefined;
    var out = {};
    if (vals.first) out.first = Base64Util.base64UrlToBytes(vals.first);
    if (vals.second) out.second = Base64Util.base64UrlToBytes(vals.second);
    return out;
  }

  function parseCreationOptionsFromJSON(jsonInput, options) {
    var obj = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
    var preferNative = !(options && options.useFallback);
    if (preferNative && typeof PublicKeyCredential !== 'undefined' && typeof PublicKeyCredential.parseCreationOptionsFromJSON === 'function') {
      return PublicKeyCredential.parseCreationOptionsFromJSON(obj);
    }
    var out = {
      rp: Object.assign({}, obj.rp),
      user: {
        id: Base64Util.base64UrlToBytes(obj.user.id),
        name: obj.user.name,
        displayName: obj.user.displayName
      },
      challenge: Base64Util.base64UrlToBytes(obj.challenge),
      pubKeyCredParams: (obj.pubKeyCredParams || []).map(function (p) {
        return { type: p.type, alg: p.alg };
      })
    };
    if (typeof obj.timeout === 'number') out.timeout = obj.timeout;
    if (obj.attestation) out.attestation = obj.attestation;
    if (obj.authenticatorSelection) out.authenticatorSelection = Object.assign({}, obj.authenticatorSelection);
    if (obj.excludeCredentials) out.excludeCredentials = convertDescriptorList(obj.excludeCredentials);
    if (obj.extensions) {
      out.extensions = Object.assign({}, obj.extensions);
      if (obj.extensions.prf && obj.extensions.prf.eval) {
        out.extensions.prf = { eval: convertPrfValues(obj.extensions.prf.eval) };
      }
    }
    return out;
  }

  function parseRequestOptionsFromJSON(jsonInput, options) {
    var obj = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
    var preferNative = !(options && options.useFallback);
    if (preferNative && typeof PublicKeyCredential !== 'undefined' && typeof PublicKeyCredential.parseRequestOptionsFromJSON === 'function') {
      return PublicKeyCredential.parseRequestOptionsFromJSON(obj);
    }
    var out = {
      challenge: Base64Util.base64UrlToBytes(obj.challenge)
    };
    if (obj.rpId) out.rpId = obj.rpId;
    if (typeof obj.timeout === 'number') out.timeout = obj.timeout;
    if (obj.userVerification) out.userVerification = obj.userVerification;
    if (obj.allowCredentials) out.allowCredentials = convertDescriptorList(obj.allowCredentials);
    if (obj.extensions) {
      out.extensions = Object.assign({}, obj.extensions);
      if (obj.extensions.prf) {
        var prfOut = {};
        if (obj.extensions.prf.eval) prfOut.eval = convertPrfValues(obj.extensions.prf.eval);
        if (obj.extensions.prf.evalByCredential) {
          prfOut.evalByCredential = {};
          Object.keys(obj.extensions.prf.evalByCredential).forEach(function (k) {
            prfOut.evalByCredential[k] = convertPrfValues(obj.extensions.prf.evalByCredential[k]);
          });
        }
        out.extensions.prf = prfOut;
      }
    }
    return out;
  }

  function credentialToJSON(cred) {
    if (!cred) return null;
    if (typeof cred.toJSON === 'function') {
      return cred.toJSON();
    }
    var resp = cred.response || {};
    var json = {
      id: cred.id,
      rawId: cred.rawId ? Base64Util.bytesToBase64Url(cred.rawId) : cred.id,
      type: cred.type || 'public-key',
      authenticatorAttachment: cred.authenticatorAttachment || null,
      response: {},
      clientExtensionResults: {}
    };
    if (resp.clientDataJSON) {
      json.response.clientDataJSON = Base64Util.bytesToBase64Url(resp.clientDataJSON);
    }
    if (resp.attestationObject) {
      json.response.attestationObject = Base64Util.bytesToBase64Url(resp.attestationObject);
      if (typeof resp.getTransports === 'function') {
        json.response.transports = resp.getTransports();
      }
      if (typeof resp.getAuthenticatorData === 'function') {
        var ad = resp.getAuthenticatorData();
        if (ad) json.response.authenticatorData = Base64Util.bytesToBase64Url(ad);
      }
      if (typeof resp.getPublicKey === 'function') {
        var pk = resp.getPublicKey();
        if (pk) json.response.publicKey = Base64Util.bytesToBase64Url(pk);
      }
      if (typeof resp.getPublicKeyAlgorithm === 'function') {
        json.response.publicKeyAlgorithm = resp.getPublicKeyAlgorithm();
      }
    } else if (resp.authenticatorData) {
      json.response.authenticatorData = Base64Util.bytesToBase64Url(resp.authenticatorData);
      if (resp.signature) json.response.signature = Base64Util.bytesToBase64Url(resp.signature);
      if (resp.userHandle) json.response.userHandle = Base64Util.bytesToBase64Url(resp.userHandle);
    }
    if (typeof cred.getClientExtensionResults === 'function') {
      var ext = cred.getClientExtensionResults() || {};
      var extOut = {};
      if (ext.prf) {
        extOut.prf = {};
        if (typeof ext.prf.enabled === 'boolean') extOut.prf.enabled = ext.prf.enabled;
        if (ext.prf.results) {
          extOut.prf.results = {};
          if (ext.prf.results.first) extOut.prf.results.first = Base64Util.bytesToBase64Url(ext.prf.results.first);
          if (ext.prf.results.second) extOut.prf.results.second = Base64Util.bytesToBase64Url(ext.prf.results.second);
        }
      }
      json.clientExtensionResults = extOut;
    }
    return json;
  }

  function inspectWebAuthnPayload(input, options) {
    var opts = options || {};
    var warnings = [];
    var report = {
      kind: 'unknown',
      id: null,
      authenticatorAttachment: null,
      transports: null,
      attestation: null,
      authData: null,
      clientData: null,
      signature: null,
      userHandle: null,
      clientExtensionResults: null,
      checks: {
        rpIdHash: { checked: false, match: null },
        originMatch: null,
        challengeMatch: null
      },
      warnings: warnings
    };

    var obj = null;
    if (typeof input === 'string') {
      var trimmed = input.trim();
      if (!trimmed) throw new Error('Input payload is empty.');
      if (trimmed.charAt(0) === '{') {
        obj = JSON.parse(trimmed);
      } else {
        // Raw Base64URL: try attestationObject first, then authenticatorData
        var rawBytes = decodeInputBytes(trimmed);
        try {
          var att = decodeAttestationObject(rawBytes);
          report.kind = 'attestation';
          report.attestation = att;
          report.authData = att.authData;
          warnings = warnings.concat(att.warnings);
        } catch (_attErr) {
          report.kind = 'authData';
          report.authData = parseAuthenticatorData(rawBytes);
          warnings = warnings.concat(report.authData.warnings);
        }
      }
    } else if (input && typeof input === 'object') {
      obj = input;
    } else {
      throw new TypeError('Unsupported WebAuthn payload input.');
    }

    if (obj) {
      report.id = obj.id || null;
      report.authenticatorAttachment = obj.authenticatorAttachment || null;
      report.clientExtensionResults = obj.clientExtensionResults || null;
      var resp = obj.response || obj;

      if (resp.transports) report.transports = resp.transports;
      if (resp.clientDataJSON) {
        report.clientData = decodeClientDataJSON(resp.clientDataJSON);
      }
      if (resp.attestationObject) {
        report.kind = 'attestation';
        report.attestation = decodeAttestationObject(resp.attestationObject);
        report.authData = report.attestation.authData;
        warnings = warnings.concat(report.attestation.warnings);
      } else if (resp.authenticatorData) {
        report.kind = resp.signature ? 'assertion' : 'authData';
        report.authData = parseAuthenticatorData(resp.authenticatorData);
        warnings = warnings.concat(report.authData.warnings);
      } else {
        throw new Error('JSON payload does not contain attestationObject or authenticatorData.');
      }

      if (resp.signature) {
        var sigBytes = decodeInputBytes(resp.signature);
        report.signature = {
          base64url: Base64Util.bytesToBase64Url(sigBytes),
          hex: Base64Util.bytesToHex(sigBytes),
          byteLength: sigBytes.length
        };
      }
      if (resp.userHandle) {
        var uhBytes = decodeInputBytes(resp.userHandle);
        report.userHandle = {
          base64url: Base64Util.bytesToBase64Url(uhBytes),
          hex: Base64Util.bytesToHex(uhBytes),
          utf8: Base64Util.bytesToUtf8(uhBytes),
          byteLength: uhBytes.length
        };
      }
    }

    report.warnings = warnings;

    var rpPromise = (report.authData && opts.expectedRpId)
      ? verifyRpIdHash(report.authData.rpIdHashBytes, opts.expectedRpId)
      : Promise.resolve({ checked: false, match: null });

    return rpPromise.then(function (rpCheck) {
      report.checks.rpIdHash = rpCheck;
      if (report.clientData) {
        if (opts.expectedOrigin) {
          report.checks.originMatch = report.clientData.origin === opts.expectedOrigin;
        }
        if (opts.expectedChallenge) {
          report.checks.challengeMatch = report.clientData.challenge === opts.expectedChallenge;
        }
      }
      return report;
    });
  }

  return {
    KNOWN_AAGUIDS: KNOWN_AAGUIDS,
    COSE_ALG_NAMES: COSE_ALG_NAMES,
    coseKeyToJwk: coseKeyToJwk,
    parseAuthenticatorData: parseAuthenticatorData,
    decodeAttestationObject: decodeAttestationObject,
    decodeClientDataJSON: decodeClientDataJSON,
    verifyRpIdHash: verifyRpIdHash,
    verifyAssertionSignature: verifyAssertionSignature,
    parseCreationOptionsFromJSON: parseCreationOptionsFromJSON,
    parseRequestOptionsFromJSON: parseRequestOptionsFromJSON,
    credentialToJSON: credentialToJSON,
    inspectWebAuthnPayload: inspectWebAuthnPayload
  };
}));
