/* ==========================================================================
   apps/system/ai/connectors/tools/fs-virtual.js
   Browser tool adapter for the virtual /data/ filesystem (RCVirtualFiles).
   Enforces strict path normalization and blocks /data/system/ai-audit.
   Zero external dependencies. UMD: window.CarnSiAiToolsFsVirtual / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsFsVirtual = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function normalizeVirtualPath(raw) {
    if (typeof raw !== 'string') throw new Error('Path must be a string.');
    if (raw.indexOf('\0') !== -1) throw new Error('Path contains null byte.');
    const cleaned = raw.replace(/\\/g, '/').trim();
    if (!cleaned.startsWith('/data')) {
      throw new Error('Path must be inside /data/.');
    }
    const parts = cleaned.split('/').filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      if (seg === '.') continue;
      if (seg === '..') throw new Error('Path traversal ("..") is not allowed.');
      out.push(seg);
    }
    const norm = '/' + out.join('/');
    if (norm !== '/data' && !norm.startsWith('/data/')) {
      throw new Error('Path escapes /data/.');
    }
    if (norm === '/data/system/ai-audit' || norm.startsWith('/data/system/ai-audit/')) {
      throw new Error('Access to central AI audit directory is denied to tools.');
    }
    return norm;
  }

  function createTools(deps) {
    const getVF = function () {
      return (deps && deps.virtualFiles) || (root && root.RCVirtualFiles) || null;
    };
    const getOpts = function () {
      return (deps && deps.vfOpts) || undefined;
    };

    return [
      {
        id: 'fs.virtual.list',
        name: 'fs_virtual_list',
        isWrite: false,
        description: 'List files and folders inside a virtual /data/ directory.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Directory path under /data/ (default: /data).' }
          }
        },
        execute: async function (args) {
          const vf = getVF();
          if (!vf || typeof vf.listDirectory !== 'function') throw new Error('Virtual filesystem is unavailable.');
          const norm = normalizeVirtualPath((args && args.path) || '/data');
          const entries = await vf.listDirectory(norm, getOpts());
          return {
            path: norm,
            entries: (Array.isArray(entries) ? entries : [])
              .filter(function (e) {
                return e && e.path !== '/data/system/ai-audit' && !String(e.path || '').startsWith('/data/system/ai-audit/');
              })
              .map(function (e) {
                return { name: e.name, path: e.path, type: e.type, size: e.size || 0, mimeType: e.mimeType || '' };
              })
          };
        }
      },
      {
        id: 'fs.virtual.read',
        name: 'fs_virtual_read',
        isWrite: false,
        description: 'Read a text file inside the virtual /data/ filesystem.',
        parameters: {
          type: 'object',
          required: ['path'],
          properties: {
            path: { type: 'string', description: 'File path under /data/.' }
          }
        },
        execute: async function (args) {
          const vf = getVF();
          if (!vf || typeof vf.readFile !== 'function') throw new Error('Virtual filesystem is unavailable.');
          const norm = normalizeVirtualPath(args && args.path);
          const file = await vf.readFile(norm, getOpts());
          return {
            path: norm,
            mimeType: file.mimeType || 'text/plain',
            size: file.size || 0,
            content: typeof file.text === 'string' ? file.text : '[binary content]'
          };
        }
      },
      {
        id: 'fs.virtual.write',
        name: 'fs_virtual_write',
        isWrite: true,
        description: 'Create or overwrite a text file inside the virtual /data/ filesystem.',
        parameters: {
          type: 'object',
          required: ['path', 'content'],
          properties: {
            path: { type: 'string', description: 'Destination file path under /data/.' },
            content: { type: 'string', description: 'UTF-8 text content to write.' },
            mimeType: { type: 'string', description: 'Optional MIME type.' }
          }
        },
        execute: async function (args) {
          const vf = getVF();
          if (!vf || typeof vf.putFile !== 'function') throw new Error('Virtual filesystem is unavailable.');
          const norm = normalizeVirtualPath(args && args.path);
          const content = String(args && args.content != null ? args.content : '');
          const mimeType = (args && args.mimeType) || 'text/plain; charset=utf-8';
          const meta = await vf.putFile(norm, content, mimeType, getOpts());
          return { path: norm, size: meta ? meta.size : content.length, written: true };
        }
      }
    ];
  }

  return { normalizeVirtualPath, createTools };
});
