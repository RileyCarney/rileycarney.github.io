/* ============================================================
   saml-parse.js — Safe SAML Response/Assertion/Redirect decoder
   UMD: window.SamlParse / module.exports
   Rejects DTD/XXE entities, enforces strict input (512 KB) and
   decompressed DEFLATE (1 MB) caps, and flags SHA-1 signatures.
   Uses DOMParser('application/xml') in browser and a strict pure-JS
   fallback parser in Node.js (node:test ready).
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./base64-util.js'), require('./cbor-der.js'));
  } else {
    root.SamlParse = factory(root.Base64Util, root.CborDer);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Base64Util, CborDer) {
  'use strict';

  var MAX_RAW_INPUT_BYTES = 524288;    // 512 KB
  var MAX_DECOMPRESSED_BYTES = 1048576; // 1 MB
  var MAX_XML_DEPTH = 32;
  var DEFAULT_CLOCK_SKEW_SEC = 60;

  var XML_SIG_NOTE = 'XML Signature element present — full XML-DSig C14N verification requires verifying the IdP certificate (read-only metadata inspection shown).';

  function samlError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  function decodeXmlEntities(str) {
    return str.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, function (match, ent) {
      if (ent === 'lt') return '<';
      if (ent === 'gt') return '>';
      if (ent === 'amp') return '&';
      if (ent === 'quot') return '"';
      if (ent === 'apos') return "'";
      if (ent.charAt(0) === '#') {
        var code = ent.charAt(1) === 'x'
          ? parseInt(ent.slice(2), 16)
          : parseInt(ent.slice(1), 10);
        if (code >= 0x09 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
      }
      return match;
    });
  }

  function validateXmlSafety(xml) {
    if (typeof xml !== 'string' || !xml.trim()) {
      throw samlError('EMPTY_XML', 'SAML XML payload is empty.');
    }
    var byteLen = Base64Util.utf8ToBytes(xml).length;
    if (byteLen > MAX_DECOMPRESSED_BYTES) {
      throw samlError('XML_SIZE_LIMIT', 'XML payload exceeds maximum allowed size (' + MAX_DECOMPRESSED_BYTES + ' bytes).');
    }
    if (xml.indexOf('\u0000') !== -1) {
      throw samlError('INVALID_XML_CHAR', 'XML payload contains forbidden null byte.');
    }
    if (/<!ENTITY\b/i.test(xml)) {
      throw samlError('XXE_ENTITY_REJECTED', 'Rejected: XML contains forbidden <!ENTITY declaration (XXE/entity-expansion protection).');
    }
    if (/<!DOCTYPE\b/i.test(xml)) {
      throw samlError('DOCTYPE_REJECTED', 'Rejected: XML contains forbidden <!DOCTYPE declaration.');
    }

    // Fast depth guard scan ignoring comments, CDATA, and PIs
    var stripped = xml
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
      .replace(/<\?[\s\S]*?\?>/g, '');
    var tagRe = /<\/?([A-Za-z_][\w:.-]*)(?:\s[^<>]*)?(\/?)>/g;
    var depth = 0;
    var m;
    while ((m = tagRe.exec(stripped)) !== null) {
      var full = m[0];
      if (full.charAt(1) === '/') {
        if (depth > 0) depth--;
      } else if (m[2] !== '/') {
        depth++;
        if (depth > MAX_XML_DEPTH) {
          throw samlError('XML_DEPTH_EXCEEDED', 'Rejected: XML nesting depth exceeds maximum (' + MAX_XML_DEPTH + ').');
        }
      }
    }
  }

  /* ---- Incremental DEFLATE-raw decompression with hard cap ---- */
  function inflateRawWithCap(compressedBytes, maxBytes) {
    if (typeof DecompressionStream !== 'function') {
      return Promise.reject(samlError('DEFLATE_UNSUPPORTED', 'DecompressionStream("deflate-raw") is unavailable in this environment.'));
    }
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    var reader = ds.readable.getReader();

    var chunks = [];
    var total = 0;

    var writePromise = writer.write(compressedBytes).then(function () {
      return writer.close();
    }).catch(function (err) {
      // Errors also surface on reader; swallow here only after cancel
      return err;
    });

    function readLoop() {
      return reader.read().then(function (result) {
        if (result.done) {
          return writePromise.then(function () {
            var out = new Uint8Array(total);
            var off = 0;
            for (var i = 0; i < chunks.length; i++) {
              out.set(chunks[i], off);
              off += chunks[i].length;
            }
            return out;
          });
        }
        var chunk = result.value;
        total += chunk.byteLength;
        if (total > maxBytes) {
          return reader.cancel('DEFLATE_SIZE_LIMIT').then(function () {
            throw samlError('DEFLATE_SIZE_LIMIT', 'Rejected: decompressed DEFLATE payload exceeds maximum (' + maxBytes + ' bytes).');
          });
        }
        chunks.push(chunk);
        return readLoop();
      });
    }

    return readLoop().catch(function (err) {
      if (err && err.code === 'DEFLATE_SIZE_LIMIT') throw err;
      throw samlError('DEFLATE_INVALID', 'Failed to inflate HTTP-Redirect DEFLATE payload: ' + (err ? err.message : 'invalid stream'));
    });
  }

  function extractSamlParam(raw) {
    var trimmed = raw.trim();
    var match = /(?:^|[?&#])(SAMLResponse|SAMLRequest)=([^&#]+)/i.exec(trimmed);
    if (match) {
      return {
        paramName: match[1],
        value: match[2].replace(/\+/g, ' ')
      };
    }
    return null;
  }

  function decodeSamlInput(rawInput) {
    var input = String(rawInput || '').trim();
    if (!input) {
      return Promise.reject(samlError('EMPTY_INPUT', 'SAML input is empty.'));
    }
    var inputBytes = Base64Util.utf8ToBytes(input).length;
    if (inputBytes > MAX_RAW_INPUT_BYTES) {
      return Promise.reject(samlError('INPUT_SIZE_LIMIT', 'Raw input exceeds maximum allowed size (' + MAX_RAW_INPUT_BYTES + ' bytes).'));
    }

    // 1. Direct XML
    if (input.charAt(0) === '<') {
      try {
        validateXmlSafety(input);
      } catch (err) {
        return Promise.reject(err);
      }
      return Promise.resolve({
        xml: input,
        encodingDetected: 'raw-xml',
        inputBytes: inputBytes,
        outputBytes: inputBytes
      });
    }

    // 2. Query string / URL parameter extraction
    var extracted = extractSamlParam(input);
    var candidate = extracted ? extracted.value : input;
    var urlDecoded = false;
    if (/%[0-9a-fA-F]{2}/.test(candidate)) {
      try {
        candidate = decodeURIComponent(candidate);
        urlDecoded = true;
      } catch (_e) {
        // Leave as-is if not valid percent-encoding
      }
    }

    // 2b. If percent-decoding yielded raw XML
    if (candidate.trim().charAt(0) === '<') {
      var xmlTrim = candidate.trim();
      try {
        validateXmlSafety(xmlTrim);
      } catch (err) {
        return Promise.reject(err);
      }
      return Promise.resolve({
        xml: xmlTrim,
        encodingDetected: 'url-encoded-xml',
        inputBytes: inputBytes,
        outputBytes: Base64Util.utf8ToBytes(xmlTrim).length
      });
    }

    // 3. Base64 decode -> raw XML or raw-DEFLATE XML
    var b64Bytes;
    try {
      b64Bytes = Base64Util.base64ToBytes(candidate, { allowWhitespace: true });
    } catch (err) {
      return Promise.reject(samlError('INVALID_SAML_ENCODING', 'Input is neither valid XML nor valid Base64 SAML payload: ' + err.message));
    }

    // Check if decoded bytes already look like XML (starts with '<' or UTF-8 BOM + '<')
    var asText = '';
    try {
      asText = Base64Util.bytesToUtf8(b64Bytes, { fatal: true }).trim();
    } catch (_utfErr) {
      asText = '';
    }
    if (asText && asText.replace(/^\uFEFF/, '').charAt(0) === '<') {
      var cleanXml = asText.replace(/^\uFEFF/, '');
      try {
        validateXmlSafety(cleanXml);
      } catch (err) {
        return Promise.reject(err);
      }
      return Promise.resolve({
        xml: cleanXml,
        encodingDetected: extracted ? 'url-param+base64' : (urlDecoded ? 'url-encoded+base64' : 'base64'),
        inputBytes: inputBytes,
        outputBytes: Base64Util.utf8ToBytes(cleanXml).length
      });
    }

    // 4. Try HTTP-Redirect raw DEFLATE decompression
    return inflateRawWithCap(b64Bytes, MAX_DECOMPRESSED_BYTES).then(function (inflated) {
      var inflatedXml = Base64Util.bytesToUtf8(inflated, { fatal: true }).trim().replace(/^\uFEFF/, '');
      if (inflatedXml.charAt(0) !== '<') {
        throw samlError('INVALID_SAML_XML', 'Decompressed DEFLATE payload does not contain XML.');
      }
      validateXmlSafety(inflatedXml);
      return {
        xml: inflatedXml,
        encodingDetected: extracted ? 'http-redirect-deflate' : 'base64+deflate-raw',
        inputBytes: inputBytes,
        outputBytes: inflated.length
      };
    });
  }

  /* ---- Minimal strict XML tree parser (Node fallback) ---- */
  function parseXmlFallback(xml) {
    var pos = 0;
    var len = xml.length;

    function createNode(tagName, attrs) {
      var colonIdx = tagName.indexOf(':');
      return {
        tagName: tagName,
        localName: colonIdx === -1 ? tagName : tagName.slice(colonIdx + 1),
        attributes: attrs || {},
        children: [],
        text: ''
      };
    }

    var stack = [];
    var root = null;

    function current() {
      return stack.length > 0 ? stack[stack.length - 1] : null;
    }

    function parseAttrs(attrStr) {
      var attrs = {};
      var re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      var m;
      while ((m = re.exec(attrStr)) !== null) {
        attrs[m[1]] = decodeXmlEntities(m[2] !== undefined ? m[2] : m[3]);
      }
      return attrs;
    }

    while (pos < len) {
      var lt = xml.indexOf('<', pos);
      if (lt === -1) {
        var tail = xml.slice(pos);
        if (current() && tail) current().text += decodeXmlEntities(tail);
        break;
      }
      if (lt > pos) {
        var txt = xml.slice(pos, lt);
        if (current() && txt) current().text += decodeXmlEntities(txt);
      }

      if (xml.startsWith('<!--', lt)) {
        var endC = xml.indexOf('-->', lt + 4);
        if (endC === -1) throw samlError('XML_SYNTAX_ERROR', 'Unclosed XML comment.');
        pos = endC + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        var endCd = xml.indexOf(']]>', lt + 9);
        if (endCd === -1) throw samlError('XML_SYNTAX_ERROR', 'Unclosed CDATA section.');
        if (current()) current().text += xml.slice(lt + 9, endCd);
        pos = endCd + 3;
        continue;
      }
      if (xml.startsWith('<?', lt)) {
        var endPi = xml.indexOf('?>', lt + 2);
        if (endPi === -1) throw samlError('XML_SYNTAX_ERROR', 'Unclosed XML processing instruction.');
        pos = endPi + 2;
        continue;
      }
      if (xml.startsWith('<!', lt)) {
        throw samlError('XML_FORBIDDEN_CONSTRUCT', 'Forbidden XML declaration construct encountered.');
      }

      var gt = xml.indexOf('>', lt + 1);
      if (gt === -1) throw samlError('XML_SYNTAX_ERROR', 'Unclosed XML tag.');
      var inner = xml.slice(lt + 1, gt).trim();
      pos = gt + 1;

      if (inner.charAt(0) === '/') {
        var closeName = inner.slice(1).trim();
        var top = stack.pop();
        if (!top || top.tagName !== closeName) {
          throw samlError('XML_SYNTAX_ERROR', 'Mismatched closing tag </' + closeName + '>.');
        }
        continue;
      }

      var selfClosing = inner.charAt(inner.length - 1) === '/';
      if (selfClosing) inner = inner.slice(0, -1).trim();

      var spaceIdx = inner.search(/\s/);
      var tagName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
      var attrPart = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);
      if (!/^[A-Za-z_][\w:.-]*$/.test(tagName)) {
        throw samlError('XML_SYNTAX_ERROR', 'Invalid XML element name: ' + tagName);
      }

      var node = createNode(tagName, parseAttrs(attrPart));
      if (current()) {
        current().children.push(node);
      } else if (!root) {
        root = node;
      } else {
        throw samlError('XML_SYNTAX_ERROR', 'Multiple root XML elements.');
      }

      if (!selfClosing) {
        stack.push(node);
        if (stack.length > MAX_XML_DEPTH) {
          throw samlError('XML_DEPTH_EXCEEDED', 'XML nesting depth exceeds maximum (' + MAX_XML_DEPTH + ').');
        }
      }
    }

    if (stack.length > 0) {
      throw samlError('XML_SYNTAX_ERROR', 'Unclosed XML element <' + stack[stack.length - 1].tagName + '>.');
    }
    if (!root) {
      throw samlError('XML_SYNTAX_ERROR', 'No root XML element found.');
    }
    return root;
  }

  function domElementToNode(el) {
    var attrs = {};
    if (el.attributes) {
      for (var i = 0; i < el.attributes.length; i++) {
        var a = el.attributes[i];
        attrs[a.name] = a.value;
      }
    }
    var node = {
      tagName: el.tagName,
      localName: el.localName || el.tagName.split(':').pop(),
      attributes: attrs,
      children: [],
      text: ''
    };
    for (var j = 0; j < el.childNodes.length; j++) {
      var child = el.childNodes[j];
      if (child.nodeType === 1) {
        node.children.push(domElementToNode(child));
      } else if (child.nodeType === 3 || child.nodeType === 4) {
        node.text += child.nodeValue || '';
      }
    }
    return node;
  }

  function parseXmlToTree(xml) {
    validateXmlSafety(xml);
    if (typeof DOMParser !== 'undefined') {
      var parser = new DOMParser();
      var doc = parser.parseFromString(xml, 'application/xml');
      var errEl = doc.getElementsByTagName('parsererror')[0];
      if (errEl) {
        throw samlError('XML_SYNTAX_ERROR', 'Invalid XML: ' + (errEl.textContent || 'parse error').trim().slice(0, 200));
      }
      if (!doc.documentElement) {
        throw samlError('XML_SYNTAX_ERROR', 'XML document has no root element.');
      }
      return domElementToNode(doc.documentElement);
    }
    return parseXmlFallback(xml);
  }

  function findChild(node, localName) {
    if (!node) return null;
    for (var i = 0; i < node.children.length; i++) {
      if (node.children[i].localName === localName) return node.children[i];
    }
    return null;
  }

  function findChildren(node, localName) {
    var out = [];
    if (!node) return out;
    for (var i = 0; i < node.children.length; i++) {
      if (node.children[i].localName === localName) out.push(node.children[i]);
    }
    return out;
  }

  function getAttr(node, name) {
    if (!node || !node.attributes) return null;
    if (Object.prototype.hasOwnProperty.call(node.attributes, name)) return node.attributes[name];
    return null;
  }

  function isSha1Uri(uri) {
    return typeof uri === 'string' && /[#/-]sha1$/i.test(uri.trim());
  }

  function extractSignatureInfo(parentNode) {
    var sigNode = findChild(parentNode, 'Signature');
    if (!sigNode) {
      return { present: false, verified: false, algorithms: null, warnings: [], note: 'No <ds:Signature> element found.' };
    }
    var signedInfo = findChild(sigNode, 'SignedInfo');
    var c14n = signedInfo ? getAttr(findChild(signedInfo, 'CanonicalizationMethod'), 'Algorithm') : null;
    var sigMethod = signedInfo ? getAttr(findChild(signedInfo, 'SignatureMethod'), 'Algorithm') : null;
    var refNode = signedInfo ? findChild(signedInfo, 'Reference') : null;
    var digestMethod = refNode ? getAttr(findChild(refNode, 'DigestMethod'), 'Algorithm') : null;

    var warnings = [XML_SIG_NOTE];
    if (isSha1Uri(sigMethod)) {
      warnings.push('Legacy SHA-1 SignatureMethod detected (' + sigMethod + '). Migrate IdP to RSA-SHA256 or ECDSA-SHA256.');
    }
    if (isSha1Uri(digestMethod)) {
      warnings.push('Legacy SHA-1 DigestMethod detected (' + digestMethod + '). Migrate IdP to SHA-256.');
    }

    var keyInfo = findChild(sigNode, 'KeyInfo');
    var x509Data = keyInfo ? findChild(keyInfo, 'X509Data') : null;
    var x509CertNode = x509Data ? findChild(x509Data, 'X509Certificate') : null;
    var certInfo = null;
    if (x509CertNode && x509CertNode.text.trim()) {
      try {
        var certDer = Base64Util.base64ToBytes(x509CertNode.text, { allowWhitespace: true });
        certInfo = CborDer.parseX509BasicInfo(certDer);
        if (certInfo.isSha1) {
          warnings.push('Embedded X.509 signing certificate uses SHA-1.');
        }
        if (certInfo.expired) {
          warnings.push('Embedded X.509 signing certificate is expired (notAfter: ' + certInfo.notAfter + ').');
        }
      } catch (err) {
        certInfo = { parseError: err.message };
      }
    }

    return {
      present: true,
      verified: false,
      note: XML_SIG_NOTE,
      algorithms: {
        canonicalizationMethod: c14n,
        signatureMethod: sigMethod,
        digestMethod: digestMethod
      },
      usesSha1: isSha1Uri(sigMethod) || isSha1Uri(digestMethod),
      certificateMetadata: certInfo,
      warnings: warnings
    };
  }

  function parseAssertionNode(node, nowMs, skewSec) {
    var issuerNode = findChild(node, 'Issuer');
    var subjectNode = findChild(node, 'Subject');
    var condNode = findChild(node, 'Conditions');
    var authnNode = findChild(node, 'AuthnStatement');
    var attrStmtNode = findChild(node, 'AttributeStatement');

    var subject = null;
    if (subjectNode) {
      var nameIdNode = findChild(subjectNode, 'NameID');
      var confs = findChildren(subjectNode, 'SubjectConfirmation').map(function (c) {
        var data = findChild(c, 'SubjectConfirmationData');
        return {
          method: getAttr(c, 'Method'),
          recipient: data ? getAttr(data, 'Recipient') : null,
          inResponseTo: data ? getAttr(data, 'InResponseTo') : null,
          notOnOrAfter: data ? getAttr(data, 'NotOnOrAfter') : null
        };
      });
      subject = {
        nameId: nameIdNode ? nameIdNode.text.trim() : null,
        format: nameIdNode ? getAttr(nameIdNode, 'Format') : null,
        subjectConfirmations: confs
      };
    }

    var skewMs = skewSec * 1000;
    var warnings = [];
    var conditions = {
      notBefore: null,
      notOnOrAfter: null,
      isExpired: false,
      isNotYetValid: false,
      audiences: [],
      oneTimeUse: false
    };

    if (condNode) {
      conditions.notBefore = getAttr(condNode, 'NotBefore');
      conditions.notOnOrAfter = getAttr(condNode, 'NotOnOrAfter');
      conditions.oneTimeUse = Boolean(findChild(condNode, 'OneTimeUse'));
      var audRestr = findChildren(condNode, 'AudienceRestriction');
      for (var i = 0; i < audRestr.length; i++) {
        var audNodes = findChildren(audRestr[i], 'Audience');
        for (var j = 0; j < audNodes.length; j++) {
          var audVal = audNodes[j].text.trim();
          if (audVal) conditions.audiences.push(audVal);
        }
      }
      if (conditions.notOnOrAfter) {
        var expMs = Date.parse(conditions.notOnOrAfter);
        if (!isNaN(expMs) && expMs + skewMs < nowMs) {
          conditions.isExpired = true;
          warnings.push('Assertion Conditions.NotOnOrAfter is expired (' + conditions.notOnOrAfter + ').');
        }
      } else {
        warnings.push('Assertion is missing Conditions/@NotOnOrAfter.');
      }
      if (conditions.notBefore) {
        var nbMs = Date.parse(conditions.notBefore);
        if (!isNaN(nbMs) && nbMs - skewMs > nowMs) {
          conditions.isNotYetValid = true;
          warnings.push('Assertion Conditions.NotBefore is in the future (' + conditions.notBefore + ').');
        }
      }
      if (conditions.audiences.length === 0) {
        warnings.push('Assertion has no AudienceRestriction.');
      }
    } else {
      warnings.push('Assertion is missing <saml:Conditions>.');
    }

    var authnStatement = null;
    if (authnNode) {
      var ctx = findChild(authnNode, 'AuthnContext');
      var ctxRef = ctx ? findChild(ctx, 'AuthnContextClassRef') : null;
      authnStatement = {
        authnInstant: getAttr(authnNode, 'AuthnInstant'),
        sessionIndex: getAttr(authnNode, 'SessionIndex'),
        sessionNotOnOrAfter: getAttr(authnNode, 'SessionNotOnOrAfter'),
        authnContextClassRef: ctxRef ? ctxRef.text.trim() : null
      };
    }

    var attributes = [];
    if (attrStmtNode) {
      var attrNodes = findChildren(attrStmtNode, 'Attribute');
      for (var k = 0; k < attrNodes.length; k++) {
        var an = attrNodes[k];
        var vals = findChildren(an, 'AttributeValue').map(function (v) { return v.text.trim(); });
        attributes.push({
          name: getAttr(an, 'Name') || '',
          friendlyName: getAttr(an, 'FriendlyName') || '',
          nameFormat: getAttr(an, 'NameFormat') || '',
          values: vals
        });
      }
    }

    var sigInfo = extractSignatureInfo(node);
    if (sigInfo.warnings.length > 0) {
      warnings = warnings.concat(sigInfo.warnings);
    }

    return {
      id: getAttr(node, 'ID'),
      version: getAttr(node, 'Version'),
      issueInstant: getAttr(node, 'IssueInstant'),
      issuer: issuerNode ? issuerNode.text.trim() : null,
      subject: subject,
      conditions: conditions,
      authnStatement: authnStatement,
      attributes: attributes,
      signatureInfo: sigInfo,
      warnings: warnings
    };
  }

  function parseSaml(rawInput, options) {
    var opts = options || {};
    var nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
    var skewSec = typeof opts.clockSkewSec === 'number' ? opts.clockSkewSec : DEFAULT_CLOCK_SKEW_SEC;

    return decodeSamlInput(rawInput).then(function (decoded) {
      var root = parseXmlToTree(decoded.xml);
      var rootType = root.localName;
      var issuerNode = findChild(root, 'Issuer');
      var statusNode = findChild(root, 'Status');
      var status = null;
      if (statusNode) {
        var sc = findChild(statusNode, 'StatusCode');
        var subSc = sc ? findChild(sc, 'StatusCode') : null;
        var sm = findChild(statusNode, 'StatusMessage');
        status = {
          statusCode: sc ? getAttr(sc, 'Value') : null,
          subStatusCode: subSc ? getAttr(subSc, 'Value') : null,
          statusMessage: sm ? sm.text.trim() : null
        };
      }

      var topSig = extractSignatureInfo(root);
      var assertions = [];
      if (rootType === 'Assertion') {
        assertions.push(parseAssertionNode(root, nowMs, skewSec));
      } else {
        var assertionNodes = findChildren(root, 'Assertion');
        for (var i = 0; i < assertionNodes.length; i++) {
          assertions.push(parseAssertionNode(assertionNodes[i], nowMs, skewSec));
        }
      }

      var warnings = [];
      if (topSig.warnings.length > 0 && rootType !== 'Assertion') {
        warnings = warnings.concat(topSig.warnings);
      }
      for (var j = 0; j < assertions.length; j++) {
        warnings = warnings.concat(assertions[j].warnings);
      }
      if (!topSig.present && assertions.length > 0 && !assertions.some(function (a) { return a.signatureInfo.present; })) {
        warnings.push('No <ds:Signature> element found on Response or Assertion.');
      }

      var hasEncrypted = Boolean(findChild(root, 'EncryptedAssertion'));
      if (hasEncrypted) {
        warnings.push('Response contains an <EncryptedAssertion>. Decryption requires the SP private key.');
      }

      return {
        rootType: rootType,
        encodingDetected: decoded.encodingDetected,
        inputBytes: decoded.inputBytes,
        outputBytes: decoded.outputBytes,
        id: getAttr(root, 'ID'),
        version: getAttr(root, 'Version'),
        issueInstant: getAttr(root, 'IssueInstant'),
        destination: getAttr(root, 'Destination'),
        inResponseTo: getAttr(root, 'InResponseTo'),
        issuer: issuerNode ? issuerNode.text.trim() : null,
        status: status,
        topLevelSignatureInfo: rootType === 'Assertion' ? null : topSig,
        assertions: assertions,
        hasEncryptedAssertion: hasEncrypted,
        warnings: warnings,
        xml: decoded.xml
      };
    });
  }

  return {
    MAX_RAW_INPUT_BYTES: MAX_RAW_INPUT_BYTES,
    MAX_DECOMPRESSED_BYTES: MAX_DECOMPRESSED_BYTES,
    MAX_XML_DEPTH: MAX_XML_DEPTH,
    XML_SIG_NOTE: XML_SIG_NOTE,
    validateXmlSafety: validateXmlSafety,
    decodeSamlInput: decodeSamlInput,
    parseSaml: parseSaml
  };
}));
