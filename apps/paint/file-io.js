/* ==========================================================================
   apps/paint/file-io.js — Magic-byte validation, image/project I/O & autosave
   Zero external dependencies. UMD: window.PaintFileIO / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  let engine = null;
  if (typeof module === 'object' && module.exports) {
    engine = require('./canvas-engine.js');
  } else if (root && root.PaintEngine) {
    engine = root.PaintEngine;
  }
  const api = factory(engine);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PaintFileIO = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PaintEngine) {
  'use strict';

  const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
  const MAX_DECODE_DIM = 16384;
  const PROJECT_VERSION = 1;
  const AUTOSAVE_DB = 'rc-paint-autosave';
  const AUTOSAVE_STORE = 'workspace';
  const AUTOSAVE_KEY = 'current';
  const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';

  function decodeBase64Prefix(b64, maxBytes) {
    if (typeof b64 !== 'string' || !b64) return new Uint8Array(0);
    const needed = typeof maxBytes === 'number' && maxBytes > 0 ? maxBytes : 16;
    const neededChars = Math.ceil(needed / 3) * 4;
    const slice = b64.slice(0, Math.min(b64.length, neededChars));
    try {
      if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
        const buf = Buffer.from(slice, 'base64');
        return new Uint8Array(buf.buffer, buf.byteOffset, Math.min(buf.length, needed));
      }
      if (typeof atob === 'function') {
        const binary = atob(slice);
        const len = Math.min(binary.length, needed);
        const out = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          out[i] = binary.charCodeAt(i) & 255;
        }
        return out;
      }
    } catch (_err) {
      return new Uint8Array(0);
    }
    return new Uint8Array(0);
  }

  function hasPngMagic(bytes) {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  function readAscii(bytes, start, len) {
    let s = '';
    const end = Math.min(bytes.length, start + len);
    for (let i = start; i < end; i++) {
      s += String.fromCharCode(bytes[i]);
    }
    return s;
  }

  function detectImageFormat(uint8Array) {
    if (!uint8Array || typeof uint8Array.length !== 'number' || uint8Array.length < 2) {
      return null;
    }
    const b = uint8Array;

    // PNG
    if (hasPngMagic(b)) return 'png';

    // JPEG
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      return 'jpeg';
    }

    // GIF
    if (b.length >= 6) {
      const sig6 = readAscii(b, 0, 6);
      if (sig6 === 'GIF87a' || sig6 === 'GIF89a') return 'gif';
    }

    // WebP: RIFF....WEBP
    if (b.length >= 12 && readAscii(b, 0, 4) === 'RIFF' && readAscii(b, 8, 4) === 'WEBP') {
      return 'webp';
    }

    // BMP
    if (b[0] === 0x42 && b[1] === 0x4d) {
      return 'bmp';
    }

    // ICO
    if (b.length >= 4 && b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) {
      return 'ico';
    }

    // AVIF (ISO BMFF ftyp box)
    if (b.length >= 12 && readAscii(b, 4, 4) === 'ftyp') {
      const brand = readAscii(b, 8, Math.min(24, b.length - 8));
      if (brand.includes('avif') || brand.includes('avis')) {
        return 'avif';
      }
    }

    // SVG (UTF-8 text header)
    const sampleLen = Math.min(b.length, 512);
    let text = '';
    for (let i = 0; i < sampleLen; i++) {
      // Reject binary control bytes other than whitespace
      const ch = b[i];
      if (ch === 0x00 || (ch < 0x09) || (ch > 0x0d && ch < 0x20)) {
        text = '';
        break;
      }
      text += String.fromCharCode(ch);
    }
    if (text) {
      const trimmed = text.replace(/^\uFEFF/, '').trimStart().toLowerCase();
      if (trimmed.startsWith('<svg') || (trimmed.startsWith('<?xml') && trimmed.includes('<svg'))) {
        return 'svg';
      }
    }

    return null;
  }

  function validateProjectJson(obj, maxLayers) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, error: 'Project file must be a JSON object.' };
    }
    if (obj.version !== PROJECT_VERSION) {
      return {
        ok: false,
        error: 'Unsupported project version (' + String(obj.version) + '). Expected version ' + PROJECT_VERSION + '.'
      };
    }

    const dimCheck = PaintEngine.validateDimensions(obj.width, obj.height);
    if (!dimCheck.ok) {
      return { ok: false, error: 'Invalid project dimensions: ' + dimCheck.error };
    }

    const limit = typeof maxLayers === 'number' && maxLayers >= 1
      ? maxLayers
      : PaintEngine.getMaxLayers(typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined);

    if (!Array.isArray(obj.layers) || obj.layers.length === 0) {
      return { ok: false, error: 'Project must contain at least 1 layer.' };
    }
    if (obj.layers.length > limit) {
      return {
        ok: false,
        error: 'Project has ' + obj.layers.length + ' layers, exceeding this device limit of ' + limit + '.'
      };
    }

    const blendSet = new Set(PaintEngine.BLEND_MODES);
    const seenIds = new Set();
    const cleanLayers = [];

    for (let i = 0; i < obj.layers.length; i++) {
      const layer = obj.layers[i];
      if (!layer || typeof layer !== 'object' || Array.isArray(layer)) {
        return { ok: false, error: 'Layer ' + (i + 1) + ' is invalid.' };
      }
      if (typeof layer.id !== 'string' || !layer.id.trim()) {
        return { ok: false, error: 'Layer ' + (i + 1) + ' is missing a valid id.' };
      }
      if (seenIds.has(layer.id)) {
        return { ok: false, error: 'Duplicate layer id found: ' + layer.id };
      }
      seenIds.add(layer.id);

      if (typeof layer.name !== 'string') {
        return { ok: false, error: 'Layer ' + (i + 1) + ' must have a string name.' };
      }
      if (typeof layer.visible !== 'boolean') {
        return { ok: false, error: 'Layer "' + layer.name + '" has invalid visible flag.' };
      }
      if (typeof layer.opacity !== 'number' || !Number.isFinite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1) {
        return { ok: false, error: 'Layer "' + layer.name + '" opacity must be between 0 and 1.' };
      }
      if (typeof layer.blendMode !== 'string' || !blendSet.has(layer.blendMode)) {
        return { ok: false, error: 'Layer "' + layer.name + '" has unsupported blendMode.' };
      }
      if (typeof layer.locked !== 'boolean') {
        return { ok: false, error: 'Layer "' + layer.name + '" has invalid locked flag.' };
      }
      if (typeof layer.data !== 'string' || !layer.data.startsWith(PNG_DATA_URL_PREFIX)) {
        return { ok: false, error: 'Layer "' + layer.name + '" must contain a PNG data URL.' };
      }
      const b64 = layer.data.slice(PNG_DATA_URL_PREFIX.length);
      const header = decodeBase64Prefix(b64, 8);
      if (!hasPngMagic(header)) {
        return { ok: false, error: 'Layer "' + layer.name + '" data failed PNG magic-byte check.' };
      }

      cleanLayers.push({
        id: layer.id,
        name: layer.name.trim() || ('Layer ' + (i + 1)),
        visible: layer.visible,
        opacity: layer.opacity,
        blendMode: layer.blendMode,
        locked: layer.locked,
        data: layer.data
      });
    }

    if (typeof obj.activeLayerId !== 'string' || !seenIds.has(obj.activeLayerId)) {
      return { ok: false, error: 'Project activeLayerId does not match any layer.' };
    }

    return {
      ok: true,
      project: {
        version: PROJECT_VERSION,
        width: obj.width,
        height: obj.height,
        activeLayerId: obj.activeLayerId,
        layers: cleanLayers
      }
    };
  }

  function decodeBlobWithImage(blob) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve({
          source: img,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          close: function () {}
        });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Browser could not decode this image file.'));
      };
      img.src = url;
    });
  }

  async function decodeImageBlob(blob, format) {
    // SVG is always rasterized via Image (never DOM-injected)
    if (format === 'svg' || typeof createImageBitmap !== 'function') {
      return decodeBlobWithImage(blob);
    }
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: function () {
          try { bitmap.close(); } catch (_ignore) {}
        }
      };
    } catch (_err) {
      return decodeBlobWithImage(blob);
    }
  }

  async function openImageFile(file) {
    if (!file) throw new Error('No file provided.');
    if (file.size > MAX_FILE_BYTES) {
      throw new Error('File exceeds the 50 MB limit (' + (file.size / (1024 * 1024)).toFixed(1) + ' MB).');
    }
    if (file.size === 0) {
      throw new Error('File is empty.');
    }

    const headBuf = await file.slice(0, 512).arrayBuffer();
    const headBytes = new Uint8Array(headBuf);
    const format = detectImageFormat(headBytes);
    if (!format) {
      throw new Error('Unsupported or corrupt image file (failed magic-byte check).');
    }

    const decoded = await decodeImageBlob(file, format);
    if (!decoded.width || !decoded.height) {
      decoded.close();
      throw new Error('Decoded image has zero dimensions.');
    }
    if (decoded.width > MAX_DECODE_DIM || decoded.height > MAX_DECODE_DIM) {
      decoded.close();
      throw new Error('Image dimensions (' + decoded.width + '×' + decoded.height + ') exceed maximum decode limit of ' + MAX_DECODE_DIM + ' px.');
    }

    const fitted = PaintEngine.fitDimensionsTo4K(decoded.width, decoded.height);
    return {
      format: format,
      name: file.name || ('image.' + format),
      source: decoded.source,
      width: decoded.width,
      height: decoded.height,
      needsScale: fitted.scaled,
      scaledWidth: fitted.width,
      scaledHeight: fitted.height,
      close: decoded.close
    };
  }

  function dataUrlToBlob(dataUrl) {
    const idx = dataUrl.indexOf(',');
    const header = dataUrl.slice(0, idx);
    const b64 = dataUrl.slice(idx + 1);
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function serializeProject(doc) {
    const payload = {
      version: PROJECT_VERSION,
      width: doc.width,
      height: doc.height,
      activeLayerId: doc.activeLayerId,
      layers: doc.layers.map(function (layer) {
        return {
          id: layer.id,
          name: layer.name,
          visible: layer.visible,
          opacity: layer.opacity,
          blendMode: layer.blendMode,
          locked: layer.locked,
          data: layer.canvas.toDataURL('image/png')
        };
      })
    };
    return JSON.stringify(payload);
  }

  async function loadProjectFile(file, maxLayers) {
    if (!file) throw new Error('No project file provided.');
    if (file.size > MAX_FILE_BYTES * 2) {
      throw new Error('Project file exceeds maximum allowed size.');
    }
    const text = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_err) {
      throw new Error('Project file is not valid JSON.');
    }

    const result = validateProjectJson(parsed, maxLayers);
    if (!result.ok) {
      throw new Error(result.error);
    }

    const decodedLayers = [];
    try {
      for (let i = 0; i < result.project.layers.length; i++) {
        const layer = result.project.layers[i];
        const blob = dataUrlToBlob(layer.data);
        const decoded = await decodeImageBlob(blob, 'png');
        decodedLayers.push({
          id: layer.id,
          name: layer.name,
          visible: layer.visible,
          opacity: layer.opacity,
          blendMode: layer.blendMode,
          locked: layer.locked,
          decoded: decoded
        });
      }
    } catch (err) {
      for (let j = 0; j < decodedLayers.length; j++) {
        decodedLayers[j].decoded.close();
      }
      throw err;
    }

    return {
      width: result.project.width,
      height: result.project.height,
      activeLayerId: result.project.activeLayerId,
      layers: decodedLayers
    };
  }

  function notifyPaintSaved() {
    try {
      if (window.parent && window.parent !== window) {
        const targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
        window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'paint', event: 'paint-saved' }, targetOrigin);
      }
    } catch (_err) { /* ignore */ }
  }

  function triggerDownloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    notifyPaintSaved();
  }

  async function saveBlobWithPicker(blob, filename, mimeType, extDesc) {
    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
      try {
        const ext = filename.includes('.') ? '.' + filename.split('.').pop() : '';
        const accept = {};
        accept[mimeType] = ext ? [ext] : [];
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: extDesc || 'File', accept: accept }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        notifyPaintSaved();
        return true;
      } catch (err) {
        if (err && err.name === 'AbortError') return false;
        // Fallback to download anchor if picker fails unexpectedly
      }
    }
    triggerDownloadBlob(blob, filename);
    return true;
  }

  function canvasToBlobAsync(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode image as ' + type + '.'));
      }, type, quality);
    });
  }

  async function exportCanvas(doc, opts) {
    const o = opts || {};
    const format = o.format || 'png';
    const mimeMap = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
    const extMap = { png: '.png', jpeg: '.jpg', webp: '.webp' };
    const mime = mimeMap[format] || 'image/png';
    const ext = extMap[format] || '.png';
    const quality = typeof o.quality === 'number' ? Math.min(1, Math.max(0.05, o.quality)) : 0.92;
    const bg = format === 'jpeg' ? (o.bgColor || '#ffffff') : 'transparent';
    const baseName = (o.filename || 'painting').replace(/\.(png|jpe?g|webp|paint\.json)$/i, '').replace(/[\\/]+/g, '_');
    const outName = baseName + ext;

    const flat = doc.exportFlattenedCanvas(bg);
    const blob = await canvasToBlobAsync(flat, mime, format === 'png' ? undefined : quality);
    return saveBlobWithPicker(blob, outName, mime, format.toUpperCase() + ' Image');
  }

  async function saveProjectFile(jsonStr, filename) {
    const baseName = (filename || 'painting').replace(/\.(png|jpe?g|webp|paint\.json)$/i, '').replace(/[\\/]+/g, '_');
    const outName = baseName + '.paint.json';
    const blob = new Blob([jsonStr], { type: 'application/json' });
    return saveBlobWithPicker(blob, outName, 'application/json', 'Paint Project (.paint.json)');
  }

  // IndexedDB autosave (graceful no-op if unavailable)
  function openAutosaveDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(AUTOSAVE_DB, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUTOSAVE_STORE)) {
          db.createObjectStore(AUTOSAVE_STORE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
    });
  }

  async function autosaveSave(jsonStr, title) {
    try {
      const db = await openAutosaveDb();
      return await new Promise(function (resolve) {
        const tx = db.transaction(AUTOSAVE_STORE, 'readwrite');
        tx.objectStore(AUTOSAVE_STORE).put({ json: jsonStr, title: title || 'Untitled', ts: Date.now() }, AUTOSAVE_KEY);
        tx.oncomplete = function () { db.close(); resolve(true); };
        tx.onerror = function () { db.close(); resolve(false); };
      });
    } catch (_err) {
      return false;
    }
  }

  async function autosaveLoad() {
    try {
      const db = await openAutosaveDb();
      return await new Promise(function (resolve) {
        const tx = db.transaction(AUTOSAVE_STORE, 'readonly');
        const req = tx.objectStore(AUTOSAVE_STORE).get(AUTOSAVE_KEY);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); resolve(null); };
      });
    } catch (_err) {
      return null;
    }
  }

  async function autosaveClear() {
    try {
      const db = await openAutosaveDb();
      return await new Promise(function (resolve) {
        const tx = db.transaction(AUTOSAVE_STORE, 'readwrite');
        tx.objectStore(AUTOSAVE_STORE).delete(AUTOSAVE_KEY);
        tx.oncomplete = function () { db.close(); resolve(true); };
        tx.onerror = function () { db.close(); resolve(false); };
      });
    } catch (_err) {
      return false;
    }
  }

  return {
    MAX_FILE_BYTES: MAX_FILE_BYTES,
    MAX_DECODE_DIM: MAX_DECODE_DIM,
    PROJECT_VERSION: PROJECT_VERSION,
    decodeBase64Prefix: decodeBase64Prefix,
    detectImageFormat: detectImageFormat,
    validateProjectJson: validateProjectJson,
    openImageFile: openImageFile,
    serializeProject: serializeProject,
    loadProjectFile: loadProjectFile,
    exportCanvas: exportCanvas,
    saveProjectFile: saveProjectFile,
    decodeImageBlob: decodeImageBlob,
    dataUrlToBlob: dataUrlToBlob,
    autosaveSave: autosaveSave,
    autosaveLoad: autosaveLoad,
    autosaveClear: autosaveClear
  };
});
