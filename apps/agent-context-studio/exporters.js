/* ============================================================
   exporters.js — Single-file download, clipboard copy, and
   zero-dependency pure-JS STORE ZIP bundle builder (with CRC-32).
   UMD: window.AgentStudioExporters / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AgentStudioExporters = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var j = 0; j < 8; j++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  }());

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    // Fallback for minimal JS runtimes
    var buf = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) buf.push(code);
      else if (code < 0x800) {
        buf.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else {
        buf.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(buf);
  }

  function writeU16(view, offset, val) {
    view.setUint16(offset, val & 0xFFFF, true);
  }

  function writeU32(view, offset, val) {
    view.setUint32(offset, val >>> 0, true);
  }

  function sanitizeZipPath(rawPath) {
    var parts = String(rawPath || 'file.txt')
      .replace(/\0/g, '')
      .replace(/\\/g, '/')
      .split('/')
      .filter(function (seg) { return seg && seg !== '.' && seg !== '..'; });
    return parts.join('/') || 'file.txt';
  }

  function buildZip(files) {
    var list = Array.isArray(files) ? files : [];
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    for (var i = 0; i < list.length; i++) {
      var nameBytes = encodeUtf8(sanitizeZipPath(list[i].path));
      var dataBytes = (list[i].content instanceof Uint8Array)
        ? list[i].content
        : encodeUtf8(String(list[i].content == null ? '' : list[i].content));
      var checksum = crc32(dataBytes);
      var size = dataBytes.length;

      // Local File Header (30 bytes + name)
      var lfh = new Uint8Array(30 + nameBytes.length);
      var lfhView = new DataView(lfh.buffer);
      writeU32(lfhView, 0, 0x04034B50); // signature
      writeU16(lfhView, 4, 20);         // version needed
      writeU16(lfhView, 6, 0x0800);     // UTF-8 flag
      writeU16(lfhView, 8, 0);          // method: STORE
      writeU16(lfhView, 10, 0);         // mod time
      writeU16(lfhView, 12, 0x5A21);    // mod date (2025-01-01)
      writeU32(lfhView, 14, checksum);
      writeU32(lfhView, 18, size);      // compressed
      writeU32(lfhView, 22, size);      // uncompressed
      writeU16(lfhView, 26, nameBytes.length);
      writeU16(lfhView, 28, 0);         // extra len
      lfh.set(nameBytes, 30);

      localParts.push(lfh, dataBytes);

      // Central Directory Header (46 bytes + name)
      var cdh = new Uint8Array(46 + nameBytes.length);
      var cdhView = new DataView(cdh.buffer);
      writeU32(cdhView, 0, 0x02014B50); // signature
      writeU16(cdhView, 4, 20);         // version made by
      writeU16(cdhView, 6, 20);         // version needed
      writeU16(cdhView, 8, 0x0800);     // UTF-8 flag
      writeU16(cdhView, 10, 0);         // method: STORE
      writeU16(cdhView, 12, 0);
      writeU16(cdhView, 14, 0x5A21);
      writeU32(cdhView, 16, checksum);
      writeU32(cdhView, 20, size);
      writeU32(cdhView, 24, size);
      writeU16(cdhView, 28, nameBytes.length);
      writeU16(cdhView, 30, 0);         // extra len
      writeU16(cdhView, 32, 0);         // comment len
      writeU16(cdhView, 34, 0);         // disk start
      writeU16(cdhView, 36, 0);         // internal attr
      writeU32(cdhView, 38, 0);         // external attr
      writeU32(cdhView, 42, offset);    // relative offset of local header
      cdh.set(nameBytes, 46);

      centralParts.push(cdh);
      offset += lfh.length + dataBytes.length;
    }

    var cdSize = 0;
    for (var c = 0; c < centralParts.length; c++) {
      cdSize += centralParts[c].length;
    }

    // End of Central Directory Record (22 bytes)
    var eocd = new Uint8Array(22);
    var eocdView = new DataView(eocd.buffer);
    writeU32(eocdView, 0, 0x06054B50);
    writeU16(eocdView, 4, 0);
    writeU16(eocdView, 6, 0);
    writeU16(eocdView, 8, list.length);
    writeU16(eocdView, 10, list.length);
    writeU32(eocdView, 12, cdSize);
    writeU32(eocdView, 16, offset);
    writeU16(eocdView, 20, 0);

    var totalLen = offset + cdSize + eocd.length;
    var out = new Uint8Array(totalLen);
    var pos = 0;
    for (var lp = 0; lp < localParts.length; lp++) {
      out.set(localParts[lp], pos);
      pos += localParts[lp].length;
    }
    for (var cp = 0; cp < centralParts.length; cp++) {
      out.set(centralParts[cp], pos);
      pos += centralParts[cp].length;
    }
    out.set(eocd, pos);
    return out;
  }

  function downloadFile(content, filename, mimeType) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return { ok: false, error: 'Download APIs unavailable in this environment.' };
    }
    try {
      var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename || 'export.txt';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 250);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  async function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(String(text == null ? '' : text));
        return { ok: true };
      } catch (_e) { /* fallback */ }
    }
    if (typeof document !== 'undefined') {
      try {
        var ta = document.createElement('textarea');
        ta.value = String(text == null ? '' : text);
        ta.setAttribute('readonly', 'readonly');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var copied = document.execCommand('copy');
        document.body.removeChild(ta);
        return copied ? { ok: true } : { ok: false, error: 'Copy command failed.' };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return { ok: false, error: 'Clipboard unavailable.' };
  }

  function escapeHtmlAttr(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  return {
    crc32: crc32,
    buildZip: buildZip,
    sanitizeZipPath: sanitizeZipPath,
    downloadFile: downloadFile,
    copyText: copyText,
    escapeHtmlAttr: escapeHtmlAttr
  };
}));
