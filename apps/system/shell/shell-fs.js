(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CarnsiShellFS = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_STORAGE_KEY = 'carnsi_shell_overlay_v1';
  const DEFAULT_MAX_OVERLAY_BYTES = 512 * 1024;
  const MAX_LINK_HOPS = 8;

  function detectDefaultStorage() {
    if (typeof window === 'undefined') return null;
    try {
      if (window.localStorage) {
        const probe = '__carnsi_probe__';
        window.localStorage.setItem(probe, '1');
        window.localStorage.removeItem(probe);
        return window.localStorage;
      }
    } catch (_err) {
      // Fall through to sessionStorage
    }
    try {
      if (window.sessionStorage) {
        const probe = '__carnsi_probe__';
        window.sessionStorage.setItem(probe, '1');
        window.sessionStorage.removeItem(probe);
        return window.sessionStorage;
      }
    } catch (_err) {
      // Memory-only fallback
    }
    return null;
  }

  function byteLength(str) {
    if (typeof str !== 'string' || !str.length) return 0;
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.byteLength(str, 'utf8');
    }
    return str.length;
  }

  function parentOf(absPath) {
    if (!absPath || absPath === '/') return '/';
    const idx = absPath.lastIndexOf('/');
    if (idx <= 0) return '/';
    return absPath.slice(0, idx);
  }

  function baseNameOf(absPath) {
    if (!absPath || absPath === '/') return '';
    const idx = absPath.lastIndexOf('/');
    return absPath.slice(idx + 1);
  }

  function joinPath(dir, name) {
    if (!dir || dir === '/') return '/' + name;
    return dir + '/' + name;
  }

  function globToRegExp(pattern, caseInsensitive) {
    const src = String(pattern || '');
    let re = '^';
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '*') {
        re += '.*';
      } else if (ch === '?') {
        re += '.';
      } else if (/[.+^${}()|[\]\\]/.test(ch)) {
        re += '\\' + ch;
      } else {
        re += ch;
      }
    }
    re += '$';
    return new RegExp(re, caseInsensitive !== false ? 'i' : '');
  }

  function hasWildcard(str) {
    return /[*?]/.test(String(str || ''));
  }

  function createShellFS(options) {
    const opts = options || {};
    const storageKey = opts.storageKey || DEFAULT_STORAGE_KEY;
    const maxOverlayBytes = typeof opts.maxOverlayBytes === 'number'
      ? opts.maxOverlayBytes
      : DEFAULT_MAX_OVERLAY_BYTES;
    const storage = opts.storage !== undefined ? opts.storage : detectDefaultStorage();
    let fallbackStorage = null;
    if (opts.storage === undefined && typeof window !== 'undefined') {
      try {
        if (window.sessionStorage && window.sessionStorage !== storage) {
          fallbackStorage = window.sessionStorage;
        }
      } catch (_err) {
        fallbackStorage = null;
      }
    }

    const fsDirs = new Map();
    const fsFiles = new Map();
    const fileContentCache = new Map();

    const overlayDirs = new Set();
    const overlayFiles = new Map();
    const overlayLinks = new Map();
    const substDrives = new Map();
    let volumeLabel = 'carn.si';
    let umask = 0o022;
    let maxFileBytes = null;

    function buildTreeIndex(items) {
      fsDirs.clear();
      fsFiles.clear();
      fsDirs.set('/', new Set());

      (items || []).forEach(function (item) {
        const rel = typeof item === 'string' ? item : item && item.path;
        if (!rel || typeof rel !== 'string') return;
        if (typeof item === 'object' && item.type && item.type !== 'blob') return;

        const clean = rel.replace(/^\/+|\/+$/g, '');
        if (!clean) return;
        const parts = clean.split('/');

        let parent = '/';
        for (let i = 0; i < parts.length - 1; i++) {
          const seg = parts[i];
          if (!seg || seg === '.' || seg === '..') return;
          const dirPath = parent === '/' ? '/' + seg : parent + '/' + seg;
          if (!fsDirs.has(parent)) fsDirs.set(parent, new Set());
          fsDirs.get(parent).add(seg + '/');
          if (!fsDirs.has(dirPath)) fsDirs.set(dirPath, new Set());
          parent = dirPath;
        }

        const fileName = parts[parts.length - 1];
        if (!fileName || fileName === '.' || fileName === '..') return;
        const fullPath = '/' + clean;
        if (!fsDirs.has(parent)) fsDirs.set(parent, new Set());
        fsDirs.get(parent).add(fileName);
        fsFiles.set(fullPath, {
          path: fullPath,
          relPath: clean,
          name: fileName,
          size: typeof item === 'object' && typeof item.size === 'number' ? item.size : null
        });
      });
    }

    function getOverlayBytes() {
      let total = 0;
      overlayFiles.forEach(function (f) {
        total += byteLength(f.content || '');
      });
      return total;
    }

    function serializeOverlay() {
      const files = [];
      overlayFiles.forEach(function (f, p) {
        files.push({
          path: p,
          name: f.name,
          content: f.content,
          size: f.size,
          attrs: f.attrs || 'A',
          mode: typeof f.mode === 'number' ? f.mode : 0o644,
          mtime: f.mtime || Date.now()
        });
      });
      const links = [];
      overlayLinks.forEach(function (l, p) {
        links.push({ path: p, target: l.target, type: l.type });
      });
      const subst = [];
      substDrives.forEach(function (target, drive) {
        subst.push({ drive: drive, target: target });
      });
      return JSON.stringify({
        version: 1,
        volumeLabel: volumeLabel,
        dirs: Array.from(overlayDirs),
        files: files,
        links: links,
        subst: subst
      });
    }

    function saveOverlay() {
      const payload = serializeOverlay();
      if (!storage && !fallbackStorage) {
        return { ok: true, persisted: false };
      }
      if (storage) {
        try {
          storage.setItem(storageKey, payload);
          return { ok: true, persisted: true };
        } catch (_err) {
          // Try fallbackStorage
        }
      }
      if (fallbackStorage) {
        try {
          fallbackStorage.setItem(storageKey, payload);
          return { ok: true, persisted: true };
        } catch (_err) {
          // Memory-only fallback
        }
      }
      return { ok: true, persisted: false };
    }

    function loadOverlay() {
      let raw = null;
      if (storage) {
        try {
          raw = storage.getItem(storageKey);
        } catch (_err) {
          raw = null;
        }
      }
      if (!raw && fallbackStorage) {
        try {
          raw = fallbackStorage.getItem(storageKey);
        } catch (_err) {
          raw = null;
        }
      }
      if (!raw) return false;
      try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return false;
        overlayDirs.clear();
        overlayFiles.clear();
        overlayLinks.clear();
        substDrives.clear();
        if (typeof data.volumeLabel === 'string' && data.volumeLabel.length > 0) {
          volumeLabel = data.volumeLabel;
        }
        if (Array.isArray(data.dirs)) {
          data.dirs.forEach(function (d) {
            if (typeof d === 'string' && d.charAt(0) === '/' && d !== '/') {
              overlayDirs.add(d);
            }
          });
        }
        if (Array.isArray(data.files)) {
          data.files.forEach(function (f) {
            if (f && typeof f.path === 'string' && f.path.charAt(0) === '/' && typeof f.content === 'string') {
              const name = f.name || baseNameOf(f.path);
              overlayFiles.set(f.path, {
                path: f.path,
                name: name,
                content: f.content,
                size: typeof f.size === 'number' ? f.size : byteLength(f.content),
                attrs: typeof f.attrs === 'string' ? f.attrs : 'A',
                mode: typeof f.mode === 'number' ? f.mode : 0o644,
                mtime: typeof f.mtime === 'number' ? f.mtime : Date.now()
              });
            }
          });
        }
        if (Array.isArray(data.links)) {
          data.links.forEach(function (l) {
            if (l && typeof l.path === 'string' && typeof l.target === 'string') {
              overlayLinks.set(l.path, {
                target: l.target,
                type: l.type || 'file'
              });
            }
          });
        }
        if (Array.isArray(data.subst)) {
          data.subst.forEach(function (s) {
            if (s && typeof s.drive === 'string' && typeof s.target === 'string') {
              substDrives.set(s.drive.toUpperCase(), s.target);
            }
          });
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    function normalizeWinPath(raw) {
      let s = String(raw || '').trim();
      // Strip surrounding quotes if present
      if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        if (s.length >= 2) s = s.slice(1, -1);
      }
      // Convert backslashes to forward slashes
      s = s.replace(/\\/g, '/');

      // Handle drive letters like C:, C:\apps, X:/foo
      const driveMatch = s.match(/^([a-zA-Z]):(?:\/(.*)|(.*))$/);
      if (driveMatch) {
        const drive = driveMatch[1].toUpperCase();
        const rest = driveMatch[2] !== undefined ? driveMatch[2] : (driveMatch[3] || '');
        if (substDrives.has(drive)) {
          const base = substDrives.get(drive).replace(/\/+$/, '');
          const cleanRest = rest.replace(/^\/+/, '');
          s = cleanRest ? (base === '/' ? '/' + cleanRest : base + '/' + cleanRest) : (base || '/');
        } else if (drive === 'C') {
          const cleanRest = rest.replace(/^\/+/, '');
          s = '/' + cleanRest;
        } else {
          // Unknown drive letter — map to root for safety
          const cleanRest = rest.replace(/^\/+/, '');
          s = '/' + cleanRest;
        }
      }
      return s;
    }

    function collapsePath(rawInput, cwd) {
      const current = cwd || '/';
      if (!rawInput || rawInput === '~') return '/';
      let input = normalizeWinPath(rawInput);
      if (!input || input === '~') return '/';
      if (input === '~/' || input.indexOf('~/') === 0) {
        input = '/' + input.slice(2);
      }
      const base = input.charAt(0) === '/' ? '' : (current === '/' ? '' : current);
      const combined = (base + '/' + input).split('/');
      const stack = [];
      for (let i = 0; i < combined.length; i++) {
        const seg = combined[i];
        if (!seg || seg === '.') continue;
        if (seg === '..') {
          stack.pop();
        } else {
          stack.push(seg);
        }
      }
      return '/' + stack.join('/');
    }

    function resolvePathNoFollow(raw, cwd) {
      return collapsePath(raw, cwd);
    }

    function resolvePath(raw, cwd) {
      let current = collapsePath(raw, cwd);
      for (let hop = 0; hop < MAX_LINK_HOPS; hop++) {
        // Direct link match
        if (overlayLinks.has(current)) {
          current = collapsePath(overlayLinks.get(current).target, parentOf(current));
          continue;
        }
        // Check ancestor directory links
        const parts = current.split('/').filter(Boolean);
        let rewritten = false;
        let prefix = '';
        for (let i = 0; i < parts.length - 1; i++) {
          prefix += '/' + parts[i];
          if (overlayLinks.has(prefix)) {
            const link = overlayLinks.get(prefix);
            if (link.type === 'dir' || link.type === 'junction') {
              const targetBase = collapsePath(link.target, parentOf(prefix));
              const tail = parts.slice(i + 1).join('/');
              current = targetBase === '/' ? '/' + tail : targetBase + '/' + tail;
              rewritten = true;
              break;
            }
          }
        }
        if (!rewritten) break;
      }
      return current;
    }

    function isRepoDir(absPath) {
      return fsDirs.has(absPath);
    }

    function isRepoFile(absPath) {
      return fsFiles.has(absPath);
    }

    function isOverlayDir(absPath) {
      return overlayDirs.has(absPath);
    }

    function isOverlayFile(absPath) {
      return overlayFiles.has(absPath);
    }

    function isDir(absPath) {
      if (absPath === '/') return true;
      if (fsDirs.has(absPath) || overlayDirs.has(absPath)) return true;
      const link = overlayLinks.get(absPath);
      if (link && (link.type === 'dir' || link.type === 'junction')) {
        const target = resolvePath(link.target, parentOf(absPath));
        return target !== absPath && (fsDirs.has(target) || overlayDirs.has(target));
      }
      return false;
    }

    function isFile(absPath) {
      if (fsFiles.has(absPath) || overlayFiles.has(absPath)) return true;
      const link = overlayLinks.get(absPath);
      if (link && (link.type === 'file' || link.type === 'hard')) {
        const target = resolvePath(link.target, parentOf(absPath));
        return target !== absPath && (fsFiles.has(target) || overlayFiles.has(target));
      }
      return false;
    }

    function getFileMeta(absPath) {
      if (overlayFiles.has(absPath)) {
        const f = overlayFiles.get(absPath);
        return {
          path: absPath,
          relPath: absPath.slice(1),
          name: f.name,
          size: f.size,
          attrs: f.attrs || 'A',
          mtime: f.mtime || Date.now(),
          isOverlay: true,
          isLink: false
        };
      }
      if (fsFiles.has(absPath)) {
        const f = fsFiles.get(absPath);
        return {
          path: absPath,
          relPath: f.relPath,
          name: f.name,
          size: f.size,
          attrs: 'R',
          mtime: null,
          isOverlay: false,
          isLink: false
        };
      }
      if (overlayLinks.has(absPath)) {
        const link = overlayLinks.get(absPath);
        const resolved = resolvePath(absPath, '/');
        if (resolved !== absPath && (overlayFiles.has(resolved) || fsFiles.has(resolved))) {
          const inner = getFileMeta(resolved);
          return Object.assign({}, inner, {
            path: absPath,
            relPath: absPath.slice(1),
            name: baseNameOf(absPath),
            isLink: true,
            linkTarget: link.target,
            linkType: link.type
          });
        }
      }
      return null;
    }

    function getDirEntries(absDir, showHidden) {
      const merged = new Set();

      const repoSet = fsDirs.get(absDir);
      if (repoSet) {
        repoSet.forEach(function (entry) {
          merged.add(entry);
        });
      }

      const prefix = absDir === '/' ? '/' : absDir + '/';

      overlayDirs.forEach(function (d) {
        if (d.indexOf(prefix) !== 0) return;
        const rest = d.slice(prefix.length);
        if (!rest) return;
        const slash = rest.indexOf('/');
        const child = slash === -1 ? rest : rest.slice(0, slash);
        if (child) merged.add(child + '/');
      });

      overlayFiles.forEach(function (f, p) {
        if (p.indexOf(prefix) !== 0) return;
        const rest = p.slice(prefix.length);
        if (!rest || rest.indexOf('/') !== -1) return;
        if (!showHidden && (f.attrs || '').indexOf('H') !== -1) return;
        merged.add(rest);
      });

      overlayLinks.forEach(function (link, p) {
        if (p.indexOf(prefix) !== 0) return;
        const rest = p.slice(prefix.length);
        if (!rest || rest.indexOf('/') !== -1) return;
        if (link.type === 'dir' || link.type === 'junction') {
          merged.add(rest + '/');
        } else {
          merged.add(rest);
        }
      });

      const list = Array.from(merged).filter(function (entry) {
        if (showHidden) return true;
        return !entry.startsWith('.');
      });

      list.sort(function (a, b) {
        const aDir = a.endsWith('/');
        const bDir = b.endsWith('/');
        if (aDir !== bDir) return aDir ? -1 : 1;
        return a.localeCompare(b);
      });

      return list;
    }

    function getAllFiles() {
      const set = new Set();
      fsFiles.forEach(function (_v, k) { set.add(k); });
      overlayFiles.forEach(function (_v, k) { set.add(k); });
      overlayLinks.forEach(function (link, k) {
        if (link.type === 'file' || link.type === 'hard') set.add(k);
      });
      return Array.from(set).sort();
    }

    function getAllDirs() {
      const set = new Set();
      set.add('/');
      fsDirs.forEach(function (_v, k) { set.add(k); });
      overlayDirs.forEach(function (k) { set.add(k); });
      overlayLinks.forEach(function (link, k) {
        if (link.type === 'dir' || link.type === 'junction') set.add(k);
      });
      return Array.from(set).sort();
    }

    function expandWildcard(pattern, cwd, opts) {
      const options = opts || {};
      const norm = normalizeWinPath(pattern);
      const lastSlash = norm.lastIndexOf('/');
      let dirRaw = '';
      let namePattern = norm;
      if (lastSlash >= 0) {
        dirRaw = norm.slice(0, lastSlash) || '/';
        namePattern = norm.slice(lastSlash + 1);
      }
      const searchDir = dirRaw ? resolvePath(dirRaw, cwd) : (cwd || '/');
      if (!isDir(searchDir)) return [];
      const re = globToRegExp(namePattern || '*', true);
      const entries = getDirEntries(searchDir, Boolean(options.showHidden));
      const matches = [];
      entries.forEach(function (entry) {
        const isDirectory = entry.endsWith('/');
        const cleanName = isDirectory ? entry.slice(0, -1) : entry;
        if (options.dirsOnly && !isDirectory) return;
        if (options.filesOnly && isDirectory) return;
        if (re.test(cleanName)) {
          matches.push(joinPath(searchDir, cleanName));
        }
      });
      return matches;
    }

    function ensureOverlayParentDirs(absPath) {
      const parts = absPath.split('/').filter(Boolean);
      let cur = '';
      for (let i = 0; i < parts.length - 1; i++) {
        cur += '/' + parts[i];
        if (!fsDirs.has(cur) && !overlayDirs.has(cur)) {
          overlayDirs.add(cur);
        }
      }
    }

    function mkdir(absPath) {
      if (!absPath || absPath === '/') {
        return { ok: false, error: 'A subdirectory or file already exists.' };
      }
      if (isRepoFile(absPath) || isOverlayFile(absPath)) {
        return { ok: false, error: 'A file with that name already exists.' };
      }
      if (isRepoDir(absPath) || isOverlayDir(absPath)) {
        return { ok: false, error: 'A subdirectory or file ' + absPath + ' already exists.' };
      }
      const parts = absPath.split('/').filter(Boolean);
      let cur = '';
      for (let i = 0; i < parts.length; i++) {
        cur += '/' + parts[i];
        if (isRepoFile(cur) || isOverlayFile(cur)) {
          return { ok: false, error: 'The directory name is invalid.' };
        }
        if (!fsDirs.has(cur)) {
          overlayDirs.add(cur);
        }
      }
      saveOverlay();
      return { ok: true };
    }

    function hasRepoDescendant(absDir) {
      const prefix = absDir === '/' ? '/' : absDir + '/';
      for (const k of fsDirs.keys()) {
        if (k === absDir || k.indexOf(prefix) === 0) return true;
      }
      for (const k of fsFiles.keys()) {
        if (k.indexOf(prefix) === 0) return true;
      }
      return false;
    }

    function rmdir(absPath, recursive) {
      if (!absPath || absPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      if (overlayLinks.has(absPath)) {
        const link = overlayLinks.get(absPath);
        if (link.type === 'dir' || link.type === 'junction') {
          overlayLinks.delete(absPath);
          saveOverlay();
          return { ok: true };
        }
      }
      if (isRepoDir(absPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      if (!isOverlayDir(absPath)) {
        return { ok: false, error: 'The system cannot find the file specified.' };
      }
      const entries = getDirEntries(absPath, true);
      if (entries.length > 0 && !recursive) {
        return { ok: false, error: 'The directory is not empty.' };
      }
      if (recursive) {
        if (hasRepoDescendant(absPath)) {
          return { ok: false, error: 'Access is denied.' };
        }
        const prefix = absPath + '/';
        Array.from(overlayFiles.keys()).forEach(function (k) {
          if (k.indexOf(prefix) === 0) overlayFiles.delete(k);
        });
        Array.from(overlayLinks.keys()).forEach(function (k) {
          if (k.indexOf(prefix) === 0) overlayLinks.delete(k);
        });
        Array.from(overlayDirs).forEach(function (k) {
          if (k === absPath || k.indexOf(prefix) === 0) overlayDirs.delete(k);
        });
      } else {
        overlayDirs.delete(absPath);
      }
      saveOverlay();
      return { ok: true };
    }

    function writeFile(absPath, content, append, opts) {
      const options = opts || {};
      if (!absPath || absPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isRepoFile(absPath) || isRepoDir(absPath) || isOverlayDir(absPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      const parent = parentOf(absPath);
      if (parent !== '/' && !isDir(parent)) {
        if (options.createParents) {
          ensureOverlayParentDirs(absPath);
        } else {
          return { ok: false, error: 'The system cannot find the path specified.' };
        }
      }
      const existing = overlayFiles.get(absPath);
      if (existing && (existing.attrs || '').indexOf('R') !== -1 && !options.force) {
        return { ok: false, error: 'Access is denied.' };
      }
      const incoming = String(content === undefined || content === null ? '' : content);
      const nextContent = append && existing ? existing.content + incoming : incoming;
      const oldBytes = existing ? byteLength(existing.content) : 0;
      const newBytes = byteLength(nextContent);
      if (typeof maxFileBytes === 'number' && maxFileBytes >= 0 && newBytes > maxFileBytes) {
        return { ok: false, error: 'File size limit exceeded.' };
      }
      const currentTotal = getOverlayBytes();
      if (currentTotal - oldBytes + newBytes > maxOverlayBytes) {
        return { ok: false, error: 'Insufficient disk space in virtual overlay.' };
      }
      overlayFiles.set(absPath, {
        path: absPath,
        name: baseNameOf(absPath),
        content: nextContent,
        size: newBytes,
        attrs: existing ? existing.attrs : 'A',
        mode: existing && typeof existing.mode === 'number' ? existing.mode : (0o666 & ~umask),
        mtime: Date.now()
      });
      saveOverlay();
      return { ok: true, size: newBytes };
    }

    function deleteFile(absPath, force) {
      if (!absPath || absPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isRepoFile(absPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      if (overlayLinks.has(absPath)) {
        const link = overlayLinks.get(absPath);
        if (link.type === 'file' || link.type === 'hard') {
          overlayLinks.delete(absPath);
          saveOverlay();
          return { ok: true };
        }
      }
      const existing = overlayFiles.get(absPath);
      if (!existing) {
        return { ok: false, error: 'Could Not Find ' + absPath };
      }
      if ((existing.attrs || '').indexOf('R') !== -1 && !force) {
        return { ok: false, error: 'Access is denied.' };
      }
      overlayFiles.delete(absPath);
      saveOverlay();
      return { ok: true };
    }

    function copyFile(_srcPath, dstPath, content, opts) {
      return writeFile(dstPath, content, false, opts);
    }

    function renameEntry(srcPath, newName) {
      if (!srcPath || srcPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      const cleanName = String(newName || '').trim().replace(/^.*[\\/]/, '');
      if (!cleanName || cleanName === '.' || cleanName === '..') {
        return { ok: false, error: 'The syntax of the command is incorrect.' };
      }
      const dstPath = joinPath(parentOf(srcPath), cleanName);
      if (isRepoFile(srcPath) || isRepoDir(srcPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isFile(dstPath) || isDir(dstPath) || overlayLinks.has(dstPath)) {
        return { ok: false, error: 'A duplicate file name exists, or the file cannot be found.' };
      }
      if (overlayFiles.has(srcPath)) {
        const f = overlayFiles.get(srcPath);
        overlayFiles.delete(srcPath);
        overlayFiles.set(dstPath, Object.assign({}, f, {
          path: dstPath,
          name: cleanName,
          mtime: Date.now()
        }));
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      if (overlayLinks.has(srcPath)) {
        const link = overlayLinks.get(srcPath);
        overlayLinks.delete(srcPath);
        overlayLinks.set(dstPath, link);
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      if (overlayDirs.has(srcPath)) {
        if (hasRepoDescendant(srcPath)) {
          return { ok: false, error: 'Access is denied.' };
        }
        const prefix = srcPath + '/';
        const nextPrefix = dstPath + '/';
        const dirMoves = [];
        overlayDirs.forEach(function (d) {
          if (d === srcPath) dirMoves.push([d, dstPath]);
          else if (d.indexOf(prefix) === 0) dirMoves.push([d, nextPrefix + d.slice(prefix.length)]);
        });
        const fileMoves = [];
        overlayFiles.forEach(function (f, p) {
          if (p.indexOf(prefix) === 0) fileMoves.push([p, nextPrefix + p.slice(prefix.length), f]);
        });
        const linkMoves = [];
        overlayLinks.forEach(function (l, p) {
          if (p.indexOf(prefix) === 0) linkMoves.push([p, nextPrefix + p.slice(prefix.length), l]);
        });
        dirMoves.forEach(function (m) { overlayDirs.delete(m[0]); });
        dirMoves.forEach(function (m) { overlayDirs.add(m[1]); });
        fileMoves.forEach(function (m) { overlayFiles.delete(m[0]); });
        fileMoves.forEach(function (m) {
          overlayFiles.set(m[1], Object.assign({}, m[2], { path: m[1] }));
        });
        linkMoves.forEach(function (m) { overlayLinks.delete(m[0]); });
        linkMoves.forEach(function (m) { overlayLinks.set(m[1], m[2]); });
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      return { ok: false, error: 'The system cannot find the file specified.' };
    }

    function moveEntry(srcPath, dstPath) {
      if (!srcPath || srcPath === '/' || !dstPath || dstPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isRepoFile(srcPath) || isRepoDir(srcPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isRepoFile(dstPath) || isRepoDir(dstPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      const dstParent = parentOf(dstPath);
      if (dstParent !== '/' && !isDir(dstParent)) {
        return { ok: false, error: 'The system cannot find the path specified.' };
      }
      if (overlayFiles.has(srcPath)) {
        const f = overlayFiles.get(srcPath);
        if (isOverlayDir(dstPath)) {
          return { ok: false, error: 'Access is denied.' };
        }
        overlayFiles.delete(srcPath);
        overlayFiles.set(dstPath, Object.assign({}, f, {
          path: dstPath,
          name: baseNameOf(dstPath),
          mtime: Date.now()
        }));
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      if (overlayDirs.has(srcPath)) {
        if (dstPath === srcPath || dstPath.indexOf(srcPath + '/') === 0) {
          return { ok: false, error: 'Cannot move a directory into itself.' };
        }
        if (hasRepoDescendant(srcPath)) {
          return { ok: false, error: 'Access is denied.' };
        }
        if (isOverlayFile(dstPath) || overlayLinks.has(dstPath)) {
          return { ok: false, error: 'Access is denied.' };
        }
        const prefix = srcPath + '/';
        const nextPrefix = dstPath + '/';
        const dirMoves = [];
        overlayDirs.forEach(function (d) {
          if (d === srcPath) dirMoves.push([d, dstPath]);
          else if (d.indexOf(prefix) === 0) dirMoves.push([d, nextPrefix + d.slice(prefix.length)]);
        });
        const fileMoves = [];
        overlayFiles.forEach(function (f, p) {
          if (p.indexOf(prefix) === 0) fileMoves.push([p, nextPrefix + p.slice(prefix.length), f]);
        });
        const linkMoves = [];
        overlayLinks.forEach(function (l, p) {
          if (p.indexOf(prefix) === 0) linkMoves.push([p, nextPrefix + p.slice(prefix.length), l]);
        });
        dirMoves.forEach(function (m) { overlayDirs.delete(m[0]); });
        dirMoves.forEach(function (m) { overlayDirs.add(m[1]); });
        fileMoves.forEach(function (m) { overlayFiles.delete(m[0]); });
        fileMoves.forEach(function (m) {
          overlayFiles.set(m[1], Object.assign({}, m[2], { path: m[1] }));
        });
        linkMoves.forEach(function (m) { overlayLinks.delete(m[0]); });
        linkMoves.forEach(function (m) { overlayLinks.set(m[1], m[2]); });
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      if (overlayLinks.has(srcPath)) {
        const link = overlayLinks.get(srcPath);
        overlayLinks.delete(srcPath);
        overlayLinks.set(dstPath, link);
        saveOverlay();
        return { ok: true, path: dstPath };
      }
      return { ok: false, error: 'The system cannot find the file specified.' };
    }

    function setAttrib(absPath, changes) {
      if (isRepoFile(absPath) || isRepoDir(absPath)) {
        return { ok: false, error: 'Access is denied.' };
      }
      const existing = overlayFiles.get(absPath);
      if (!existing) {
        return { ok: false, error: 'File not found - ' + absPath };
      }
      const attrSet = new Set((existing.attrs || '').toUpperCase().split('').filter(Boolean));
      (changes || []).forEach(function (ch) {
        const m = String(ch || '').match(/^([+-])([RHA])$/i);
        if (!m) return;
        const flag = m[2].toUpperCase();
        if (m[1] === '+') attrSet.add(flag);
        else attrSet.delete(flag);
      });
      existing.attrs = Array.from(attrSet).sort().join('');
      saveOverlay();
      return { ok: true, attrs: existing.attrs };
    }

    function mklink(linkPath, targetPath, type) {
      if (!linkPath || linkPath === '/') {
        return { ok: false, error: 'Access is denied.' };
      }
      if (isRepoFile(linkPath) || isRepoDir(linkPath) || isOverlayFile(linkPath) || isOverlayDir(linkPath) || overlayLinks.has(linkPath)) {
        return { ok: false, error: 'Cannot create a file when that file already exists.' };
      }
      const parent = parentOf(linkPath);
      if (parent !== '/' && !isDir(parent)) {
        return { ok: false, error: 'The system cannot find the path specified.' };
      }
      overlayLinks.set(linkPath, {
        target: targetPath,
        type: type || 'file'
      });
      saveOverlay();
      return { ok: true };
    }

    function setSubst(drive, absPath) {
      const letter = String(drive || '').replace(/:$/, '').toUpperCase();
      if (!/^[A-Z]$/.test(letter) || letter === 'C') {
        return { ok: false, error: 'Invalid parameter - ' + drive };
      }
      if (!isDir(absPath)) {
        return { ok: false, error: 'Path not found - ' + absPath };
      }
      substDrives.set(letter, absPath);
      saveOverlay();
      return { ok: true };
    }

    function deleteSubst(drive) {
      const letter = String(drive || '').replace(/:$/, '').toUpperCase();
      if (!substDrives.has(letter)) {
        return { ok: false, error: 'Invalid parameter - ' + drive };
      }
      substDrives.delete(letter);
      saveOverlay();
      return { ok: true };
    }

    function setVolumeLabel(label) {
      const clean = String(label || '').trim().slice(0, 32);
      volumeLabel = clean || 'carn.si';
      saveOverlay();
      return { ok: true, volumeLabel: volumeLabel };
    }

    if (Array.isArray(opts.fallbackPaths) && opts.fallbackPaths.length > 0) {
      buildTreeIndex(opts.fallbackPaths);
    }
    loadOverlay();

    return {
      fsDirs: fsDirs,
      fsFiles: fsFiles,
      fileContentCache: fileContentCache,
      overlayDirs: overlayDirs,
      overlayFiles: overlayFiles,
      overlayLinks: overlayLinks,
      substDrives: substDrives,
      storageKey: storageKey,
      maxOverlayBytes: maxOverlayBytes,
      buildTreeIndex: buildTreeIndex,
      loadOverlay: loadOverlay,
      saveOverlay: saveOverlay,
      normalizeWinPath: normalizeWinPath,
      resolvePath: resolvePath,
      resolvePathNoFollow: resolvePathNoFollow,
      parentOf: parentOf,
      baseNameOf: baseNameOf,
      joinPath: joinPath,
      globToRegExp: globToRegExp,
      hasWildcard: hasWildcard,
      isDir: isDir,
      isFile: isFile,
      isRepoDir: isRepoDir,
      isRepoFile: isRepoFile,
      isOverlayDir: isOverlayDir,
      isOverlayFile: isOverlayFile,
      getFileMeta: getFileMeta,
      getDirEntries: getDirEntries,
      getAllFiles: getAllFiles,
      getAllDirs: getAllDirs,
      expandWildcard: expandWildcard,
      mkdir: mkdir,
      rmdir: rmdir,
      writeFile: writeFile,
      deleteFile: deleteFile,
      copyFile: copyFile,
      renameEntry: renameEntry,
      moveEntry: moveEntry,
      setAttrib: setAttrib,
      mklink: mklink,
      setSubst: setSubst,
      deleteSubst: deleteSubst,
      getVolumeLabel: function () { return volumeLabel; },
      setVolumeLabel: setVolumeLabel,
      getOverlayBytes: getOverlayBytes,
      getOverlayStats: function () {
        const used = getOverlayBytes();
        return {
          usedBytes: used,
          maxBytes: maxOverlayBytes,
          freeBytes: Math.max(0, maxOverlayBytes - used),
          dirCount: overlayDirs.size,
          fileCount: overlayFiles.size,
          linkCount: overlayLinks.size
        };
      },
      getRepoFile: function (absPath) { return fsFiles.get(absPath) || null; },
      getOverlayFile: function (absPath) { return overlayFiles.get(absPath) || null; },
      getOverlayLink: function (absPath) { return overlayLinks.get(absPath) || null; },
      isLink: function (absPath) { return overlayLinks.has(absPath); },
      getUmask: function () { return umask; },
      setUmask: function (m) { umask = (Number(m) & 0o777); return umask; },
      getMaxFileBytes: function () { return maxFileBytes; },
      setMaxFileBytes: function (b) { maxFileBytes = (b === null || b === undefined) ? null : Number(b); },
      getMode: function (absPath) {
        if (overlayFiles.has(absPath)) {
          const f = overlayFiles.get(absPath);
          return typeof f.mode === 'number' ? f.mode : 0o644;
        }
        if (isRepoFile(absPath)) return 0o444;
        if (isRepoDir(absPath)) return 0o555;
        if (isOverlayDir(absPath)) return 0o755;
        return 0;
      },
      getSubstDrives: function () { return new Map(substDrives); }
    };
  }

  return {
    createShellFS: createShellFS,
    globToRegExp: globToRegExp,
    hasWildcard: hasWildcard,
    byteLength: byteLength
  };
});
