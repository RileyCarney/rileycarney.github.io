/* ==========================================================================
   apps/system/ai/connectors/tools/fs-picker.js
   Browser tool adapter for user-picked File System Access API directory grants.
   Strictly scoped to explicitly granted handles; rejects path traversal.
   Zero external dependencies. UMD: window.CarnSiAiToolsFsPicker / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsFsPicker = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const _grants = new Map(); // grantId -> { id, label, handle }

  function registerGrant(id, handle, label) {
    if (!id || !handle) throw new Error('Grant id and directory handle are required.');
    const g = { id: String(id), label: String(label || handle.name || id), handle: handle };
    _grants.set(g.id, g);
    return { id: g.id, label: g.label };
  }

  function revokeGrant(id) {
    return _grants.delete(String(id || ''));
  }

  function listGrants() {
    return Array.from(_grants.values()).map(function (g) {
      return { id: g.id, label: g.label };
    });
  }

  function clearGrants() {
    _grants.clear();
  }

  function normalizeRelPath(raw) {
    if (typeof raw !== 'string') throw new Error('Relative path must be a string.');
    if (raw.indexOf('\0') !== -1) throw new Error('Path contains null byte.');
    const cleaned = raw.replace(/\\/g, '/').trim();
    if (!cleaned || cleaned.startsWith('/') || /^[A-Za-z]:/.test(cleaned)) {
      throw new Error('Absolute paths are not allowed; use a relative path inside the granted folder.');
    }
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length === 0) throw new Error('Relative file path is required.');
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '.' || parts[i] === '..') {
        throw new Error('Path traversal (".." or ".") is not allowed.');
      }
    }
    return parts;
  }

  async function resolveHandle(rootHandle, parts, create) {
    let dir = rootHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: Boolean(create) });
    }
    return dir.getFileHandle(parts[parts.length - 1], { create: Boolean(create) });
  }

  function createTools() {
    return [
      {
        id: 'fs.picker.read',
        name: 'fs_picker_read',
        isWrite: false,
        description: 'Read a file inside a user-picked directory grant.',
        parameters: {
          type: 'object',
          required: ['grantId', 'path'],
          properties: {
            grantId: { type: 'string', description: 'ID of the user-granted directory handle.' },
            path: { type: 'string', description: 'Relative path inside the granted directory.' }
          }
        },
        execute: async function (args) {
          const grant = _grants.get(String((args && args.grantId) || ''));
          if (!grant) throw new Error('No active directory grant found for grantId.');
          const parts = normalizeRelPath(args && args.path);
          const fh = await resolveHandle(grant.handle, parts, false);
          const file = await fh.getFile();
          const text = await file.text();
          return { grantId: grant.id, path: parts.join('/'), size: file.size || text.length, content: text };
        }
      },
      {
        id: 'fs.picker.write',
        name: 'fs_picker_write',
        isWrite: true,
        description: 'Write a text file inside a user-picked directory grant.',
        parameters: {
          type: 'object',
          required: ['grantId', 'path', 'content'],
          properties: {
            grantId: { type: 'string', description: 'ID of the user-granted directory handle.' },
            path: { type: 'string', description: 'Relative path inside the granted directory.' },
            content: { type: 'string', description: 'Text content to write.' }
          }
        },
        execute: async function (args) {
          const grant = _grants.get(String((args && args.grantId) || ''));
          if (!grant) throw new Error('No active directory grant found for grantId.');
          const parts = normalizeRelPath(args && args.path);
          const content = String(args && args.content != null ? args.content : '');
          const fh = await resolveHandle(grant.handle, parts, true);
          const writable = await fh.createWritable();
          await writable.write(content);
          await writable.close();
          return { grantId: grant.id, path: parts.join('/'), written: true, size: content.length };
        }
      }
    ];
  }

  return {
    registerGrant,
    revokeGrant,
    listGrants,
    clearGrants,
    normalizeRelPath,
    createTools
  };
});
