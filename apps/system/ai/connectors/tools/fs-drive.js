/* ==========================================================================
   apps/system/ai/connectors/tools/fs-drive.js
   Browser tool adapter for mounted/unlocked encrypted drives (RCEncryptedDrives).
   Zero external dependencies. UMD: window.CarnSiAiToolsFsDrive / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsFsDrive = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function normalizeDrivePath(raw) {
    if (typeof raw !== 'string') return '/';
    if (raw.indexOf('\0') !== -1) throw new Error('Path contains null byte.');
    const parts = raw.replace(/\\/g, '/').split('/').filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === '.') continue;
      if (parts[i] === '..') throw new Error('Path traversal ("..") is not allowed.');
      out.push(parts[i]);
    }
    return '/' + out.join('/');
  }

  function createTools(deps) {
    const getDrives = function () {
      return (deps && deps.encryptedDrives) || (root && root.RCEncryptedDrives) || null;
    };

    const assertUnlocked = function (drives, driveId) {
      if (!drives) throw new Error('Encrypted drives module is unavailable.');
      if (typeof drives.isUnlocked === 'function' && !drives.isUnlocked(driveId)) {
        throw new Error('Drive "' + driveId + '" is locked. Unlock it before granting tool access.');
      }
    };

    return [
      {
        id: 'fs.drive.list',
        name: 'fs_drive_list',
        isWrite: false,
        description: 'List files in an unlocked encrypted drive.',
        parameters: {
          type: 'object',
          required: ['driveId'],
          properties: {
            driveId: { type: 'string', description: 'ID of an unlocked encrypted drive.' },
            path: { type: 'string', description: 'Directory path inside the drive (default: /).' }
          }
        },
        execute: async function (args) {
          const drives = getDrives();
          const driveId = String((args && args.driveId) || '').trim();
          if (!driveId) throw new Error('driveId is required.');
          assertUnlocked(drives, driveId);
          const norm = normalizeDrivePath((args && args.path) || '/');
          const entries = await drives.listFiles(driveId, norm);
          return { driveId: driveId, path: norm, entries: entries || [] };
        }
      },
      {
        id: 'fs.drive.read',
        name: 'fs_drive_read',
        isWrite: false,
        description: 'Read a text file from an unlocked encrypted drive.',
        parameters: {
          type: 'object',
          required: ['driveId', 'path'],
          properties: {
            driveId: { type: 'string' },
            path: { type: 'string' }
          }
        },
        execute: async function (args) {
          const drives = getDrives();
          const driveId = String((args && args.driveId) || '').trim();
          if (!driveId) throw new Error('driveId is required.');
          assertUnlocked(drives, driveId);
          const norm = normalizeDrivePath(args && args.path);
          const file = await drives.readFile(driveId, norm);
          return {
            driveId: driveId,
            path: norm,
            content: typeof file === 'string' ? file : (file && typeof file.text === 'string' ? file.text : '[binary content]')
          };
        }
      },
      {
        id: 'fs.drive.write',
        name: 'fs_drive_write',
        isWrite: true,
        description: 'Write a text file into an unlocked encrypted drive.',
        parameters: {
          type: 'object',
          required: ['driveId', 'path', 'content'],
          properties: {
            driveId: { type: 'string' },
            path: { type: 'string' },
            content: { type: 'string' }
          }
        },
        execute: async function (args) {
          const drives = getDrives();
          const driveId = String((args && args.driveId) || '').trim();
          if (!driveId) throw new Error('driveId is required.');
          assertUnlocked(drives, driveId);
          const norm = normalizeDrivePath(args && args.path);
          const content = String(args && args.content != null ? args.content : '');
          await drives.putFile(driveId, norm, content);
          return { driveId: driveId, path: norm, written: true, size: content.length };
        }
      }
    ];
  }

  return { normalizeDrivePath, createTools };
});
