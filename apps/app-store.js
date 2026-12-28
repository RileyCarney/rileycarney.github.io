/* ==========================================================================
   apps/app-store.js — Zip/HTML-Installable App Parser, Validator & IndexedDB Store
   Zero external dependencies. Works in browser (window.AppStore) and Node.js.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AppStore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DB_NAME = 'rc-installed-apps';
  const DB_VERSION = 1;
  const STORE_APPS = 'apps';
  const STORE_FILES = 'files';

  const ALLOWED_EXTENSIONS = [
    '.js',
    '.html',
    '.xml',
    '.css',
    '.txt',
    '.svg',
    '.png',
    '.json',
    '.jpg'
  ];

  const ALLOWED_EXT_SET = new Set(ALLOWED_EXTENSIONS);

  const MIME_TYPES = {
    '.js': 'text/javascript; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.json': 'application/json; charset=utf-8',
    '.jpg': 'image/jpeg'
  };

  const MAX_ZIP_BYTES = 25 * 1024 * 1024;
  const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
  const MAX_ENTRIES = 1000;
  const MAX_COMPRESSION_RATIO = 100;
  const RATIO_CHECK_MIN_BYTES = 1024 * 1024;

  const RESERVED_SLUGS = new Set([
    'apps',
    'files',
    'mobile',
    'statistics',
    'activity-monitor',
    'linux-shell',
    'manager',
    'marketplace',
    'messaging',
    'system',
    'previews'
  ]);

  const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
  const INSTALLED_URL_PREFIX = 'installed:';

  /* --------------------------------------------------------------------------
     CRC-32 (IEEE 802.3) — reuses RCSiteDbTransfer.crc32 when loaded in browser
     -------------------------------------------------------------------------- */

  let _crc32Table = null;
  function crc32(bytes) {
    if (typeof globalThis !== 'undefined' && globalThis.RCSiteDbTransfer && typeof globalThis.RCSiteDbTransfer.crc32 === 'function') {
      return globalThis.RCSiteDbTransfer.crc32(bytes);
    }
    if (!_crc32Table) {
      _crc32Table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        _crc32Table[i] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = _crc32Table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  /* --------------------------------------------------------------------------
     Path & Slug Helpers
     -------------------------------------------------------------------------- */

  function getExtension(path) {
    const slash = path.lastIndexOf('/');
    const base = slash >= 0 ? path.slice(slash + 1) : path;
    const dot = base.lastIndexOf('.');
    if (dot <= 0) return '';
    return base.slice(dot).toLowerCase();
  }

  function isSafeSlug(slug) {
    if (typeof slug !== 'string') return false;
    if (!SLUG_RE.test(slug)) return false;
    if (slug.indexOf('..') !== -1) return false;
    if (slug.startsWith('.') || slug.endsWith('.')) return false;
    return true;
  }

  function isIgnoredOsEntry(rawName) {
    if (rawName === '__MACOSX' || rawName.startsWith('__MACOSX/')) return true;
    const base = rawName.slice(rawName.lastIndexOf('/') + 1);
    if (base === '.DS_Store' || base === 'Thumbs.db' || base === 'desktop.ini') return true;
    if (base.startsWith('._')) return true;
    return false;
  }

  function validateRawPath(rawName) {
    if (!rawName || typeof rawName !== 'string') return 'Empty entry name';
    if (rawName.indexOf('\0') !== -1) return 'Path contains null byte';
    if (rawName.indexOf('\\') !== -1) return 'Path contains backslash';
    if (rawName.startsWith('/')) return 'Absolute path not allowed';
    if (/^[a-zA-Z]:/.test(rawName)) return 'Drive letter path not allowed';
    const trimmed = rawName.endsWith('/') ? rawName.slice(0, -1) : rawName;
    const segments = trimmed.split('/');
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg === '' || seg === '.' || seg === '..') {
        return 'Unsafe path segment "' + seg + '"';
      }
    }
    return null;
  }

  function slugToTitle(slug) {
    return String(slug || '')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, function (ch) { return ch.toUpperCase(); })
      .trim() || slug;
  }

  function isInstalledUrl(url) {
    return typeof url === 'string' && url.startsWith(INSTALLED_URL_PREFIX);
  }

  function slugFromInstalledUrl(url) {
    return isInstalledUrl(url) ? url.slice(INSTALLED_URL_PREFIX.length) : '';
  }

  function makeInstalledUrl(slug) {
    return INSTALLED_URL_PREFIX + slug;
  }

  /* --------------------------------------------------------------------------
     Deflate-Raw Inflation (DecompressionStream) with streaming size limit
     -------------------------------------------------------------------------- */

  async function inflateRawWithLimit(compressedBytes, maxBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not supported in this environment.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();

    const writePromise = (async function () {
      try {
        await writer.write(compressedBytes);
        await writer.close();
      } catch (err) {
        try { await writer.abort(err); } catch (_ignore) { /* ignore */ }
        throw err;
      }
    })();
    writePromise.catch(function () { /* handled via await below */ });

    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        const chunk = result.value;
        total += chunk.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch (_ignore) { /* ignore */ }
          throw new Error('Decompressed data exceeds maximum allowed size limit.');
        }
        chunks.push(chunk);
      }
      await writePromise;
    } catch (err) {
      try { await writePromise; } catch (_ignore) { /* ignore */ }
      throw err;
    }

    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].byteLength;
    }
    return out;
  }

  /* --------------------------------------------------------------------------
     Hand-Written ZIP Parser
     -------------------------------------------------------------------------- */

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new Error('Expected ArrayBuffer or Uint8Array.');
  }

  function findEocdOffset(bytes, view) {
    const minOffset = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        const commentLen = view.getUint16(i + 20, true);
        if (i + 22 + commentLen <= bytes.length) {
          return i;
        }
      }
    }
    return -1;
  }

  async function parseZipBuffer(input) {
    const bytes = toUint8Array(input);
    if (bytes.byteLength === 0) {
      throw new Error('ZIP file is empty.');
    }
    if (bytes.byteLength > MAX_ZIP_BYTES) {
      throw new Error('ZIP file exceeds maximum size of ' + Math.round(MAX_ZIP_BYTES / (1024 * 1024)) + ' MB.');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const eocdOffset = findEocdOffset(bytes, view);
    if (eocdOffset < 0) {
      throw new Error('Invalid ZIP archive: End of Central Directory record not found.');
    }

    const diskNumber = view.getUint16(eocdOffset + 4, true);
    const cdDisk = view.getUint16(eocdOffset + 6, true);
    const entriesOnDisk = view.getUint16(eocdOffset + 8, true);
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    if (
      totalEntries === 0xffff ||
      entriesOnDisk === 0xffff ||
      cdSize === 0xffffffff ||
      cdOffset === 0xffffffff
    ) {
      throw new Error('ZIP64 archives are not supported.');
    }
    if (diskNumber !== 0 || cdDisk !== 0 || entriesOnDisk !== totalEntries) {
      throw new Error('Multi-disk ZIP archives are not supported.');
    }
    if (totalEntries > MAX_ENTRIES) {
      throw new Error('ZIP contains too many entries (' + totalEntries + '; max ' + MAX_ENTRIES + ').');
    }
    if (cdOffset + cdSize > bytes.byteLength) {
      throw new Error('Invalid ZIP archive: Central Directory is truncated.');
    }

    const decoder = new TextDecoder('utf-8');
    const entries = [];
    let ptr = cdOffset;
    let declaredUncompressedTotal = 0;

    for (let idx = 0; idx < totalEntries; idx++) {
      if (ptr + 46 > bytes.byteLength) {
        throw new Error('Invalid ZIP archive: truncated Central Directory header.');
      }
      const sig = view.getUint32(ptr, true);
      if (sig !== 0x02014b50) {
        throw new Error('Invalid ZIP archive: bad Central Directory signature.');
      }

      const versionMadeBy = view.getUint16(ptr + 4, true);
      const flags = view.getUint16(ptr + 8, true);
      const method = view.getUint16(ptr + 10, true);
      const expectedCrc = view.getUint32(ptr + 16, true);
      const compressedSize = view.getUint32(ptr + 20, true);
      const uncompressedSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const extAttr = view.getUint32(ptr + 38, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      if (ptr + 46 + nameLen + extraLen + commentLen > bytes.byteLength) {
        throw new Error('Invalid ZIP archive: truncated Central Directory entry data.');
      }

      const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      const name = decoder.decode(nameBytes);
      ptr += 46 + nameLen + extraLen + commentLen;

      if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
        throw new Error('ZIP64 entries are not supported: ' + name);
      }

      if ((flags & 1) !== 0) {
        throw new Error('Encrypted ZIP entries are not supported: ' + name);
      }

      const unixType = (extAttr >>> 16) & 0o170000;
      const isSymlink = unixType === 0o120000;
      if (isSymlink) {
        throw new Error('Symbolic links are not allowed in ZIP archives: ' + name);
      }

      const isDirectory = name.endsWith('/');
      if (!isDirectory) {
        if (method !== 0 && method !== 8) {
          throw new Error('Unsupported compression method (' + method + ') for entry: ' + name);
        }

        declaredUncompressedTotal += uncompressedSize;
        if (declaredUncompressedTotal > MAX_UNCOMPRESSED_BYTES) {
          throw new Error('Archive exceeds maximum uncompressed size of ' + Math.round(MAX_UNCOMPRESSED_BYTES / (1024 * 1024)) + ' MB.');
        }

        if (uncompressedSize > RATIO_CHECK_MIN_BYTES) {
          const ratio = compressedSize > 0 ? uncompressedSize / compressedSize : Infinity;
          if (ratio > MAX_COMPRESSION_RATIO) {
            throw new Error('Suspicious compression ratio detected (possible zip bomb): ' + name);
          }
        }
      }

      entries.push({
        name,
        isDirectory,
        method,
        expectedCrc,
        compressedSize,
        uncompressedSize,
        localHeaderOffset
      });
    }

    let actualUncompressedTotal = 0;
    const output = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.isDirectory) {
        output.push({ name: entry.name, isDirectory: true, bytes: new Uint8Array(0) });
        continue;
      }

      const lhOffset = entry.localHeaderOffset;
      if (lhOffset + 30 > bytes.byteLength) {
        throw new Error('Invalid ZIP archive: truncated Local File Header for ' + entry.name);
      }
      if (view.getUint32(lhOffset, true) !== 0x04034b50) {
        throw new Error('Invalid ZIP archive: bad Local File Header signature for ' + entry.name);
      }

      const lhNameLen = view.getUint16(lhOffset + 26, true);
      const lhExtraLen = view.getUint16(lhOffset + 28, true);
      const dataStart = lhOffset + 30 + lhNameLen + lhExtraLen;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataEnd > bytes.byteLength) {
        throw new Error('Invalid ZIP archive: truncated file data for ' + entry.name);
      }

      const compressedData = bytes.subarray(dataStart, dataEnd);
      let fileBytes;

      if (entry.method === 0) {
        if (compressedData.byteLength > MAX_UNCOMPRESSED_BYTES - actualUncompressedTotal) {
          throw new Error('Archive exceeds maximum uncompressed size limit.');
        }
        fileBytes = compressedData.slice();
      } else {
        const remaining = MAX_UNCOMPRESSED_BYTES - actualUncompressedTotal;
        fileBytes = await inflateRawWithLimit(compressedData, remaining);
      }

      if (fileBytes.byteLength > RATIO_CHECK_MIN_BYTES) {
        const actualRatio = entry.compressedSize > 0 ? fileBytes.byteLength / entry.compressedSize : Infinity;
        if (actualRatio > MAX_COMPRESSION_RATIO) {
          throw new Error('Suspicious compression ratio detected (possible zip bomb): ' + entry.name);
        }
      }

      actualUncompressedTotal += fileBytes.byteLength;
      if (actualUncompressedTotal > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('Archive exceeds maximum uncompressed size limit.');
      }

      if (fileBytes.byteLength !== entry.uncompressedSize) {
        throw new Error('Size mismatch while extracting ' + entry.name);
      }

      const actualCrc = crc32(fileBytes);
      if (actualCrc !== entry.expectedCrc) {
        throw new Error('CRC-32 mismatch for entry: ' + entry.name);
      }

      output.push({
        name: entry.name,
        isDirectory: false,
        bytes: fileBytes
      });
    }

    return output;
  }

  /* --------------------------------------------------------------------------
     Metadata Extraction
     -------------------------------------------------------------------------- */

  function extractHtmlMeta(htmlText, fallbackSlug) {
    const meta = {
      name: '',
      description: '',
      tags: []
    };

    if (!htmlText) return meta;

    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(htmlText, 'text/html');
        const titleEl = doc.querySelector('title');
        if (titleEl && titleEl.textContent) {
          meta.name = titleEl.textContent.replace(/\s+/g, ' ').trim();
        }
        const descEl = doc.querySelector('meta[name="description"]');
        if (descEl && descEl.getAttribute('content')) {
          meta.description = descEl.getAttribute('content').replace(/\s+/g, ' ').trim();
        }
        const tagsEl = doc.querySelector('meta[name="app-tags"]');
        if (tagsEl && tagsEl.getAttribute('content')) {
          meta.tags = tagsEl.getAttribute('content')
            .split(',')
            .map(function (t) { return t.trim(); })
            .filter(Boolean);
        }
        return meta;
      } catch (_ignore) {
        // Fall through to regex fallback
      }
    }

    const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) {
      meta.name = titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    }
    const descMatch = htmlText.match(/<meta\s+[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i)
      || htmlText.match(/<meta\s+[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
    if (descMatch) {
      meta.description = descMatch[1].replace(/\s+/g, ' ').trim();
    }
    const tagsMatch = htmlText.match(/<meta\s+[^>]*name=["']app-tags["'][^>]*content=["']([^"']*)["'][^>]*>/i)
      || htmlText.match(/<meta\s+[^>]*content=["']([^"']*)["'][^>]*name=["']app-tags["'][^>]*>/i);
    if (tagsMatch) {
      meta.tags = tagsMatch[1].split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    }
    if (!meta.name && fallbackSlug) {
      meta.name = slugToTitle(fallbackSlug);
    }
    return meta;
  }

  /* --------------------------------------------------------------------------
     ZIP Inspection & Validation
     -------------------------------------------------------------------------- */

  function slugFromHtmlFilename(fileName) {
    const raw = String(fileName || '');
    const slashIdx = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
    let base = slashIdx >= 0 ? raw.slice(slashIdx + 1) : raw;
    base = base.replace(/\.html$/i, '').trim().toLowerCase();
    base = base
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/\.{2,}/g, '.')
      .replace(/^[._-]+|[._-]+$/g, '');
    if (base.length > 64) {
      base = base.slice(0, 64).replace(/[._-]+$/g, '');
    }
    return base;
  }

  function buildSlugSets(options) {
    const opts = options || {};
    const builtinSet = new Set(Array.from(RESERVED_SLUGS));
    if (Array.isArray(opts.builtinSlugs)) {
      opts.builtinSlugs.forEach(function (s) {
        if (s) builtinSet.add(String(s).toLowerCase());
      });
    } else if (opts.builtinSlugs instanceof Set) {
      opts.builtinSlugs.forEach(function (s) {
        if (s) builtinSet.add(String(s).toLowerCase());
      });
    }

    const installedSet = new Set();
    if (Array.isArray(opts.installedSlugs)) {
      opts.installedSlugs.forEach(function (s) {
        if (s) installedSet.add(String(s).toLowerCase());
      });
    } else if (opts.installedSlugs instanceof Set) {
      opts.installedSlugs.forEach(function (s) {
        if (s) installedSet.add(String(s).toLowerCase());
      });
    }

    return { builtinSet: builtinSet, installedSet: installedSet };
  }

  async function readInputBytes(fileOrBuffer, maxBytes, label) {
    const limit = typeof maxBytes === 'number' ? maxBytes : MAX_ZIP_BYTES;
    const kind = label || 'ZIP file';
    if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function') {
      if (typeof fileOrBuffer.size === 'number' && fileOrBuffer.size > limit) {
        throw new Error(kind + ' exceeds maximum size of ' + Math.round(limit / (1024 * 1024)) + ' MB.');
      }
      const ab = await fileOrBuffer.arrayBuffer();
      return new Uint8Array(ab);
    }
    return toUint8Array(fileOrBuffer);
  }

  async function inspectHtml(fileOrBuffer, options) {
    const opts = options || {};
    const sets = buildSlugSets(opts);
    const builtinSet = sets.builtinSet;
    const installedSet = sets.installedSet;

    const fileName = opts.fileName || (fileOrBuffer && typeof fileOrBuffer.name === 'string' ? fileOrBuffer.name : '');
    const rawSlug = opts.slug !== undefined && opts.slug !== null
      ? String(opts.slug).trim()
      : slugFromHtmlFilename(fileName);

    const report = {
      ok: false,
      errors: [],
      slug: '',
      name: '',
      version: '1.0.0',
      description: '',
      tags: [],
      totalBytes: 0,
      fileCount: 0,
      entry: 'index.html',
      iconPath: null,
      alreadyInstalled: false,
      accepted: [],
      skipped: [],
      rejected: []
    };

    let bytes;
    try {
      bytes = await readInputBytes(fileOrBuffer, MAX_UNCOMPRESSED_BYTES, 'HTML file');
    } catch (err) {
      report.errors.push(err && err.message ? err.message : String(err));
      return report;
    }

    if (bytes.byteLength === 0) {
      report.errors.push('HTML file is empty.');
      return report;
    }
    if (bytes.byteLength > MAX_UNCOMPRESSED_BYTES) {
      report.errors.push('HTML file exceeds maximum size of ' + Math.round(MAX_UNCOMPRESSED_BYTES / (1024 * 1024)) + ' MB.');
      return report;
    }

    report.slug = rawSlug;
    if (!isSafeSlug(rawSlug)) {
      report.errors.push(
        'Invalid app name derived from "' + (fileName || rawSlug) +
        '". Rename the .html file using 1-64 alphanumeric characters, dashes, dots, or underscores.'
      );
    } else if (builtinSet.has(rawSlug.toLowerCase())) {
      report.errors.push('Slug "' + rawSlug + '" collides with a built-in or reserved application and cannot be overwritten.');
    } else if (installedSet.has(rawSlug.toLowerCase())) {
      report.alreadyInstalled = true;
    }

    const item = {
      path: 'index.html',
      mime: MIME_TYPES['.html'],
      sizeBytes: bytes.byteLength,
      bytes: bytes
    };
    report.accepted.push(item);
    report.totalBytes = bytes.byteLength;
    report.fileCount = 1;

    const decoder = new TextDecoder('utf-8');
    const htmlText = decoder.decode(bytes);
    const htmlMeta = extractHtmlMeta(htmlText, report.slug);

    report.name = htmlMeta.name || slugToTitle(report.slug);
    report.version = '1.0.0';
    report.description = htmlMeta.description || 'Installed HTML application (1 file).';
    report.tags = htmlMeta.tags;
    report.ok = report.errors.length === 0 && Boolean(report.slug);

    return report;
  }

  async function inspectZip(fileOrBuffer, options) {
    const sets = buildSlugSets(options);
    const builtinSet = sets.builtinSet;
    const installedSet = sets.installedSet;

    const report = {
      ok: false,
      errors: [],
      slug: '',
      name: '',
      version: '1.0.0',
      description: '',
      tags: [],
      totalBytes: 0,
      fileCount: 0,
      entry: 'index.html',
      iconPath: null,
      alreadyInstalled: false,
      accepted: [],
      skipped: [],
      rejected: []
    };

    let entries;
    try {
      const buf = await readInputBytes(fileOrBuffer);
      entries = await parseZipBuffer(buf);
    } catch (err) {
      report.errors.push(err && err.message ? err.message : String(err));
      return report;
    }

    const topDirs = new Set();
    const files = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const rawName = entry.name;

      if (isIgnoredOsEntry(rawName)) {
        report.skipped.push({ path: rawName, reason: 'OS metadata' });
        continue;
      }

      const pathErr = validateRawPath(rawName);
      if (pathErr) {
        report.rejected.push({ path: rawName, reason: pathErr });
        report.errors.push('Unsafe path "' + rawName + '": ' + pathErr);
        continue;
      }

      if (entry.isDirectory) {
        const dirParts = rawName.slice(0, -1).split('/');
        if (dirParts[0]) topDirs.add(dirParts[0]);
        continue;
      }

      const slash = rawName.indexOf('/');
      if (slash < 0) {
        report.rejected.push({ path: rawName, reason: 'File must be inside <app-name>/ folder' });
        report.errors.push('Loose root file "' + rawName + '" is not inside a single <app-name>/ folder.');
        continue;
      }

      const topDir = rawName.slice(0, slash);
      const relPath = rawName.slice(slash + 1);
      topDirs.add(topDir);
      files.push({ topDir, relPath, rawName, bytes: entry.bytes });
    }

    if (topDirs.size === 0) {
      report.errors.push('ZIP archive does not contain a top-level <app-name>/ folder.');
    } else if (topDirs.size > 1) {
      report.errors.push('ZIP archive must contain exactly one top-level <app-name>/ folder (found: ' + Array.from(topDirs).join(', ') + ').');
    } else {
      const slug = Array.from(topDirs)[0];
      report.slug = slug;
      if (!isSafeSlug(slug)) {
        report.errors.push('Invalid app folder name "' + slug + '". Use 1-64 alphanumeric characters, dashes, dots, or underscores.');
      } else if (builtinSet.has(slug.toLowerCase())) {
        report.errors.push('Slug "' + slug + '" collides with a built-in or reserved application and cannot be overwritten.');
      } else if (installedSet.has(slug.toLowerCase())) {
        report.alreadyInstalled = true;
      }
    }

    const acceptedByLower = new Map();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const ext = getExtension(f.relPath);
      if (ext === '.zip') {
        report.rejected.push({ path: f.relPath, reason: 'Nested .zip archives are not allowed' });
        report.errors.push('Nested archive not allowed: ' + f.relPath);
        continue;
      }
      if (!ALLOWED_EXT_SET.has(ext)) {
        report.skipped.push({ path: f.relPath, reason: 'Unsupported extension' + (ext ? ' (' + ext + ')' : '') });
        continue;
      }
      const lowerRel = f.relPath.toLowerCase();
      if (acceptedByLower.has(lowerRel)) {
        report.rejected.push({ path: f.relPath, reason: 'Duplicate or case-colliding file path' });
        report.errors.push('Duplicate or case-colliding file path: ' + f.relPath);
        continue;
      }
      const mime = MIME_TYPES[ext];
      const sizeBytes = f.bytes.byteLength;
      const item = {
        path: f.relPath,
        mime: mime,
        sizeBytes: sizeBytes,
        bytes: f.bytes
      };
      report.accepted.push(item);
      acceptedByLower.set(lowerRel, item);
      report.totalBytes += sizeBytes;
    }

    report.fileCount = report.accepted.length;

    let indexItem = acceptedByLower.get('index.html');
    if (!indexItem) {
      const htmlCandidates = report.accepted
        .filter(function (item) { return getExtension(item.path) === '.html'; })
        .sort(function (a, b) {
          const aDepth = a.path.indexOf('/') === -1 ? 0 : 1;
          const bDepth = b.path.indexOf('/') === -1 ? 0 : 1;
          if (aDepth !== bDepth) return aDepth - bDepth;
          return a.path.toLowerCase().localeCompare(b.path.toLowerCase());
        });
      indexItem = htmlCandidates[0] || null;
    }
    if (!indexItem) {
      const prefix = report.slug ? report.slug + '/' : '<app-name>/';
      report.errors.push('Missing required ' + prefix + '.html entry file');
    } else {
      report.entry = indexItem.path;
    }

    const decoder = new TextDecoder('utf-8');
    let name = '';
    let version = '1.0.0';
    let description = '';
    let tags = [];

    const manifestItem = acceptedByLower.get('app.json');
    if (manifestItem) {
      try {
        const manifest = JSON.parse(decoder.decode(manifestItem.bytes));
        if (manifest && typeof manifest === 'object') {
          if (manifest.name) name = String(manifest.name).trim();
          else if (manifest.title) name = String(manifest.title).trim();
          if (manifest.version) version = String(manifest.version).trim();
          if (manifest.description) description = String(manifest.description).trim();
          if (Array.isArray(manifest.tags)) {
            tags = manifest.tags.map(function (t) { return String(t).trim(); }).filter(Boolean);
          } else if (typeof manifest.tag === 'string' && manifest.tag.trim()) {
            tags = [manifest.tag.trim()];
          }
        }
      } catch (_ignore) {
        report.skipped.push({ path: manifestItem.path, reason: 'Malformed app.json ignored for metadata' });
      }
    }

    if (indexItem && (!name || !description || tags.length === 0)) {
      const htmlText = decoder.decode(indexItem.bytes);
      const htmlMeta = extractHtmlMeta(htmlText, report.slug);
      if (!name && htmlMeta.name) name = htmlMeta.name;
      if (!description && htmlMeta.description) description = htmlMeta.description;
      if (tags.length === 0 && htmlMeta.tags.length > 0) tags = htmlMeta.tags;
    }

    if (acceptedByLower.has('icon.svg')) {
      report.iconPath = acceptedByLower.get('icon.svg').path;
    } else if (acceptedByLower.has('icon.png')) {
      report.iconPath = acceptedByLower.get('icon.png').path;
    }

    report.name = name || slugToTitle(report.slug);
    report.version = version || '1.0.0';
    report.description = description || ('Installed ZIP application (' + report.fileCount + ' file' + (report.fileCount === 1 ? '' : 's') + ').');
    report.tags = tags;
    report.ok = report.errors.length === 0 && report.rejected.length === 0 && Boolean(report.slug) && Boolean(indexItem);

    return report;
  }

  /* --------------------------------------------------------------------------
     IndexedDB Persistence
     -------------------------------------------------------------------------- */

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable in this environment.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_APPS)) {
          db.createObjectStore(STORE_APPS, { keyPath: 'slug' });
        }
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          const filesStore = db.createObjectStore(STORE_FILES, { keyPath: ['slug', 'path'] });
          filesStore.createIndex('by_slug', 'slug', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Failed to open IndexedDB.')); };
    });
  }

  function deleteSlugFilesInTx(filesStore, slug) {
    return new Promise(function (resolve, reject) {
      const idx = filesStore.index('by_slug');
      const range = IDBKeyRange.only(slug);
      const req = idx.openCursor(range);
      req.onsuccess = function () {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        cursor.delete();
        cursor.continue();
      };
      req.onerror = function () { reject(req.error || new Error('Failed to clear old files.')); };
    });
  }

  async function installFromInspection(inspection) {
    if (!inspection || !inspection.ok) {
      const msg = inspection && inspection.errors && inspection.errors.length
        ? inspection.errors.join(' ')
        : 'ZIP inspection failed.';
      throw new Error(msg);
    }

    const iconEntry = inspection.iconPath
      ? inspection.accepted.find(function (f) { return f.path === inspection.iconPath; })
      : null;
    const iconBytes = iconEntry ? new Uint8Array(iconEntry.bytes) : null;
    const iconMime = iconEntry ? iconEntry.mime : null;

    const record = {
      slug: inspection.slug,
      name: inspection.name,
      version: inspection.version || '1.0.0',
      description: inspection.description || '',
      tags: Array.isArray(inspection.tags) ? inspection.tags.slice() : [],
      installedAt: Date.now(),
      sizeBytes: inspection.totalBytes,
      fileCount: inspection.fileCount,
      entry: inspection.entry || 'index.html',
      iconPath: inspection.iconPath || null,
      iconBytes: iconBytes,
      iconMime: iconMime,
      iconBlob: null,
      allowStorage: Boolean(inspection.allowStorage)
    };

    const fileRows = inspection.accepted.map(function (item) {
      return {
        slug: inspection.slug,
        path: item.path,
        mime: item.mime,
        bytes: new Uint8Array(item.bytes)
      };
    });

    const db = await openDb();
    try {
      await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_APPS, STORE_FILES], 'readwrite');
        const appsStore = tx.objectStore(STORE_APPS);
        const filesStore = tx.objectStore(STORE_FILES);

        const idx = filesStore.index('by_slug');
        const range = IDBKeyRange.only(record.slug);
        const req = idx.openCursor(range);
        req.onsuccess = function () {
          const cursor = req.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
            return;
          }
          try {
            appsStore.put(record);
            for (let i = 0; i < fileRows.length; i++) {
              filesStore.put(fileRows[i]);
            }
          } catch (err) {
            try { tx.abort(); } catch (_ignore) { /* ignore */ }
            reject(err);
          }
        };
        req.onerror = function () {
          try { tx.abort(); } catch (_ignore) { /* ignore */ }
          reject(req.error || new Error('Failed to clear old files.'));
        };

        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('Failed to store installed app.')); };
        tx.onabort = function () { reject(tx.error || new Error('Install transaction aborted.')); };
      });
    } finally {
      db.close();
    }

    return record;
  }

  async function installFromHtml(file, options) {
    const opts = Object.assign({}, options);
    if (!opts.installedSlugs && typeof indexedDB !== 'undefined') {
      try {
        const existing = await list();
        opts.installedSlugs = existing.map(function (a) { return a.slug; });
      } catch (_ignore) {
        // Proceed without existing list
      }
    }
    const inspection = await inspectHtml(file, opts);
    if (!inspection.ok) {
      throw new Error(inspection.errors.join(' '));
    }
    return installFromInspection(inspection);
  }

  async function installFromZip(file, options) {
    const opts = Object.assign({}, options);
    if (!opts.installedSlugs && typeof indexedDB !== 'undefined') {
      try {
        const existing = await list();
        opts.installedSlugs = existing.map(function (a) { return a.slug; });
      } catch (_ignore) {
        // Proceed without existing list
      }
    }
    const inspection = await inspectZip(file, opts);
    if (!inspection.ok) {
      throw new Error(inspection.errors.join(' '));
    }
    return installFromInspection(inspection);
  }

  function hydrateAppRecord(rec) {
    if (!rec) return null;
    if (!rec.iconBlob && rec.iconBytes) {
      rec.iconBlob = new Blob([rec.iconBytes], { type: rec.iconMime || 'application/octet-stream' });
    }
    return rec;
  }

  function hydrateFileRow(row) {
    if (!row) return null;
    if (!row.blob && row.bytes) {
      row.blob = new Blob([row.bytes], { type: row.mime || 'application/octet-stream' });
    }
    return row;
  }

  async function list() {
    const db = await openDb();
    try {
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_APPS], 'readonly');
        const req = tx.objectStore(STORE_APPS).getAll();
        req.onsuccess = function () {
          const rows = (Array.isArray(req.result) ? req.result : []).map(hydrateAppRecord);
          rows.sort(function (a, b) {
            return String(a.name || a.slug).localeCompare(String(b.name || b.slug));
          });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error || new Error('Failed to list installed apps.')); };
      });
    } finally {
      db.close();
    }
  }

  async function getApp(slug) {
    const db = await openDb();
    try {
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_APPS], 'readonly');
        const req = tx.objectStore(STORE_APPS).get(slug);
        req.onsuccess = function () { resolve(hydrateAppRecord(req.result || null)); };
        req.onerror = function () { reject(req.error || new Error('Failed to load installed app.')); };
      });
    } finally {
      db.close();
    }
  }

  async function getAppFiles(slug) {
    const db = await openDb();
    try {
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_FILES], 'readonly');
        const idx = tx.objectStore(STORE_FILES).index('by_slug');
        const req = idx.getAll(IDBKeyRange.only(slug));
        req.onsuccess = function () { resolve((Array.isArray(req.result) ? req.result : []).map(hydrateFileRow)); };
        req.onerror = function () { reject(req.error || new Error('Failed to load app files.')); };
      });
    } finally {
      db.close();
    }
  }

  async function getFile(slug, path) {
    const db = await openDb();
    try {
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_FILES], 'readonly');
        const req = tx.objectStore(STORE_FILES).get([slug, path]);
        req.onsuccess = function () { resolve(hydrateFileRow(req.result || null)); };
        req.onerror = function () { reject(req.error || new Error('Failed to load app file.')); };
      });
    } finally {
      db.close();
    }
  }

  async function uninstall(slug) {
    const db = await openDb();
    try {
      await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_APPS, STORE_FILES], 'readwrite');
        tx.objectStore(STORE_APPS).delete(slug);
        deleteSlugFilesInTx(tx.objectStore(STORE_FILES), slug).catch(function (err) {
          try { tx.abort(); } catch (_ignore) { /* ignore */ }
          reject(err);
        });
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('Failed to uninstall app.')); };
      });
    } finally {
      db.close();
    }
  }

  async function uninstallAll() {
    const db = await openDb();
    try {
      await new Promise(function (resolve, reject) {
        const tx = db.transaction([STORE_APPS, STORE_FILES], 'readwrite');
        tx.objectStore(STORE_APPS).clear();
        tx.objectStore(STORE_FILES).clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('Failed to clear installed apps.')); };
      });
    } finally {
      db.close();
    }
  }

  async function getStorageSummary() {
    const apps = await list();
    let totalBytes = 0;
    let totalFiles = 0;
    const items = apps.map(function (app) {
      const sizeBytes = Number(app.sizeBytes) || 0;
      const fileCount = Number(app.fileCount) || 0;
      totalBytes += sizeBytes;
      totalFiles += fileCount;
      return {
        slug: app.slug,
        name: app.name || app.slug,
        version: app.version || '1.0.0',
        sizeBytes: sizeBytes,
        fileCount: fileCount,
        installedAt: app.installedAt || 0
      };
    });
    return {
      appCount: apps.length,
      totalFiles: totalFiles,
      totalBytes: totalBytes,
      items: items
    };
  }

  return {
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    ALLOWED_EXTENSIONS: ALLOWED_EXTENSIONS,
    MIME_TYPES: MIME_TYPES,
    MAX_ZIP_BYTES: MAX_ZIP_BYTES,
    MAX_UNCOMPRESSED_BYTES: MAX_UNCOMPRESSED_BYTES,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_COMPRESSION_RATIO: MAX_COMPRESSION_RATIO,
    RESERVED_SLUGS: RESERVED_SLUGS,
    INSTALLED_URL_PREFIX: INSTALLED_URL_PREFIX,
    isInstalledUrl: isInstalledUrl,
    slugFromInstalledUrl: slugFromInstalledUrl,
    makeInstalledUrl: makeInstalledUrl,
    isSafeSlug: isSafeSlug,
    slugFromHtmlFilename: slugFromHtmlFilename,
    crc32: crc32,
    parseZipBuffer: parseZipBuffer,
    inspectHtml: inspectHtml,
    inspectZip: inspectZip,
    installFromInspection: installFromInspection,
    installFromHtml: installFromHtml,
    installFromZip: installFromZip,
    list: list,
    getApp: getApp,
    getAppFiles: getAppFiles,
    getFile: getFile,
    uninstall: uninstall,
    uninstallAll: uninstallAll,
    getStorageSummary: getStorageSummary
  };
});
