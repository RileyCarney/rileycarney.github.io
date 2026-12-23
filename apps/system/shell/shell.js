(function () {
  'use strict';

  const REPO_OWNER = 'RileyCarney';
  const REPO_NAME = 'rileycarney.github.io';
  const TREE_CACHE_KEY = 'carnsi_shell_tree_v1';
  const TREE_CACHE_TTL_MS = 5 * 60 * 1000;

  const FALLBACK_PATHS = [
    '.gitignore',
    'CNAME',
    'LICENSE',
    'README.md',
    'index.html',
    'llms.txt',
    'sitemap-root.xml',
    'sitemap.xml',
    'assets/LogoReduced.jpg',
    'assets/apps-icon.png',
    'assets/logo-pixel-art.png',
    'assets/profile.jpg',
    'css/landing.css',
    'css/loader.css',
    'js/landing.js',
    'js/loader.js',
    'start-up/index.html',
    'start-up/start-up.css',
    'start-up/start-up.js',
    'portfolio/index.html',
    'portfolio/llms.txt',
    'portfolio/sitemap.xml',
    'portfolio/css/print.css',
    'portfolio/css/style.css',
    'portfolio/js/main.js',
    'portfolio/assets/check-icon.svg',
    'portfolio/assets/copy-icon.svg',
    'portfolio/assets/pdf-icon.svg',
    'apps/index.html',
    'apps/apps.css',
    'apps/apps.js',
    'apps/ui-extras.js',
    'apps/llms.txt',
    'apps/sitemap.xml',
    'apps/calendar/calendar-data.js',
    'apps/calendar/calendar-day.js',
    'apps/calendar/calendar-theme.js',
    'apps/calendar/calendar.css',
    'apps/calendar/index.html',
    'apps/system/browser/coi-serviceworker.js',
    'apps/system/browser/index.html',
    'apps/.Archive/is-it-true/index.html',
    'apps/system/shell/index.html',
    'apps/system/shell/shell.css',
    'apps/system/shell/shell.js',
    'apps/dashboard-design/index.html',
    'apps/dashboard-design/llms.txt',
    'apps/dashboard-design/sitemap.xml',
    'apps/general-design/index.html',
    'apps/general-design/llms.txt',
    'apps/general-design/sitemap.xml',
    'apps/icon-design/index.html',
    'apps/icon-design/llms.txt',
    'apps/icon-design/sitemap.xml',
    'apps/har-analyzer/analyze.js',
    'apps/har-analyzer/app.js',
    'apps/har-analyzer/export.js',
    'apps/har-analyzer/har-parse.js',
    'apps/har-analyzer/index.html',
    'apps/har-analyzer/llms.txt',
    'apps/har-analyzer/sanitize.js',
    'apps/har-analyzer/sitemap.xml',
    'apps/har-analyzer/style.css',
    'apps/har-analyzer/test/har-analyzer.test.js',
    'apps/previews/dashboard-design.svg',
    'apps/previews/default.svg',
    'apps/previews/har-analyzer.svg',
    'apps/previews/rc-travel.svg',
    'apps/previews/rc-typing.svg',
    'apps/rc-travel/index.html',
    'apps/rc-travel/llms.txt',
    'apps/rc-travel/sitemap.xml',
    'apps/rc-travel/maps/README.md',
    'apps/rc-travel/maps/index.html',
    'apps/rc-travel/maps/sitemap.xml',
    'apps/rc-typing/assets/app.js',
    'apps/rc-typing/assets/corpus.js',
    'apps/rc-typing/assets/crypto.js',
    'apps/rc-typing/assets/engine.js',
    'apps/rc-typing/assets/favicon.svg',
    'apps/rc-typing/assets/styles.css',
    'apps/rc-typing/index.html',
    'apps/rc-typing/llms.txt',
    'apps/rc-typing/sitemap.xml',
    'apps/to-do-list/index.html',
    'apps/to-do-list/llms.txt',
    'apps/to-do-list/sitemap.xml',
    'apps/to-do-list/assets/app.js',
    'apps/to-do-list/assets/crypto.js',
    'apps/to-do-list/assets/engine.js',
    'apps/to-do-list/assets/favicon.svg',
    'apps/to-do-list/assets/styles.css',
    'apps/website-design/index.html',
    'apps/website-design/llms.txt',
    'apps/website-design/sitemap.xml'
  ];

  const BINARY_EXT_RE = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|wasm|iso|img|bin|dsk|zip|pdf|db)$/i;
  const HTML_EXT_RE = /\.html?$/i;
  const CODE_EXT_RE = /\.(js|css|json|xml|md|txt|svg|py|sh|yml|yaml)$/i;
  const PREVIEWABLE_EXT_RE = /\.(html?|svg|png|jpe?g|gif|webp|ico|bmp|avif|pdf|mp3|wav|ogg|m4a|flac|mp4|webm|mov|txt|xml|json|md|markdown|csv|tsv|css|js|mjs|cjs|ts|tsx|jsx|py|sh|ya?ml|toml|ini|gitignore)$/i;

  const termShell = document.getElementById('term-shell');
  const termOutput = document.getElementById('term-output');
  const termForm = document.getElementById('term-form');
  const termPrompt = document.getElementById('term-prompt');
  const termInput = document.getElementById('term-input');

  const fsDirs = new Map();
  const fsFiles = new Map();
  const fileContentCache = new Map();
  let cwd = '/';
  let currentUser = resolveInitialUser();
  let treeSource = 'builtin';
  let activeBranch = 'main';
  const cmdHistory = [];
  let historyIdx = -1;
  let lastOutputSnapshot = { command: null, lines: [] };

  function buildTreeIndex(items) {
    fsDirs.clear();
    fsFiles.clear();
    fsDirs.set('/', new Set());

    items.forEach(function (item) {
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

  function resolvePath(raw) {
    if (!raw || raw === '~') return '/';
    let input = raw.trim();
    if (input === '~/' || input.indexOf('~/') === 0) {
      input = '/' + input.slice(2);
    }
    const base = input.charAt(0) === '/' ? '' : (cwd === '/' ? '' : cwd);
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

  function isDir(absPath) {
    return fsDirs.has(absPath);
  }

  function isFile(absPath) {
    return fsFiles.has(absPath);
  }

  function resolveInitialUser() {
    try {
      const params = new URLSearchParams(window.location.search);
      const paramUser = (params.get('user') || '').trim();
      if (paramUser) return paramUser;
    } catch (_err) {
      // Ignore malformed query strings
    }
    return 'guest';
  }

  function updatePrompt() {
    if (termPrompt) {
      termPrompt.textContent = currentUser + '@carn.si:' + cwd + '$';
    }
  }

  function scrollBottom() {
    if (termShell) {
      termShell.scrollTop = termShell.scrollHeight;
    }
  }

  function extractOutputLines(startIndex) {
    const lines = [];
    const children = termOutput.children;
    for (let i = Math.max(0, startIndex); i < children.length; i++) {
      const el = children[i];
      if (el.classList && el.classList.contains('term-ls-grid')) {
        const items = [];
        for (let j = 0; j < el.children.length; j++) {
          items.push(el.children[j].textContent || '');
        }
        lines.push(items.join('  '));
      } else {
        const text = el.textContent || '';
        const parts = text.split('\n');
        for (let j = 0; j < parts.length; j++) {
          lines.push(parts[j]);
        }
      }
    }
    return lines;
  }

  function printLine(text, cls) {
    const div = document.createElement('div');
    div.className = 'term-line' + (cls ? ' ' + cls : '');
    div.textContent = text;
    termOutput.appendChild(div);
    scrollBottom();
  }

  function classifyEntryClass(name, isDirectory) {
    if (isDirectory) return 'term-entry-dir';
    if (HTML_EXT_RE.test(name)) return 'term-entry-html';
    if (CODE_EXT_RE.test(name)) return 'term-entry-code';
    if (BINARY_EXT_RE.test(name)) return 'term-entry-asset';
    return 'term-entry-file';
  }

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes)) return '     -';
    if (bytes < 1024) return String(bytes).padStart(5, ' ') + 'B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1).padStart(5, ' ') + 'K';
    return (bytes / (1024 * 1024)).toFixed(1).padStart(5, ' ') + 'M';
  }

  function tokenizeCommand(line) {
    const args = [];
    let current = '';
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\' && i + 1 < line.length && quote === '"') {
          i += 1;
          current += line[i];
        } else if (ch === quote) {
          quote = null;
        } else {
          current += ch;
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (/\s/.test(ch)) {
        if (current.length > 0) {
          args.push(current);
          current = '';
        }
      } else if (ch === '\\' && i + 1 < line.length) {
        i += 1;
        current += line[i];
      } else {
        current += ch;
      }
    }
    if (current.length > 0) args.push(current);
    return args;
  }

  const pendingShellReplies = new Map();
  let shellReqSeq = 0;

  const IS_OPAQUE_ORIGIN = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
  const TRUSTED_ORIGIN = IS_OPAQUE_ORIGIN ? '*' : window.location.origin;

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    if (!IS_OPAQUE_ORIGIN && e.origin !== window.location.origin) return;
    const data = e && e.data;
    if (!data) return;
    if (data.type === 'carnsi-shell-user' && typeof data.username === 'string') {
      const nextUser = data.username.trim() || 'guest';
      if (nextUser !== currentUser) {
        currentUser = nextUser;
        updatePrompt();
      }
      return;
    }
    if (data.type === 'carnsi-shell-get-output' && data.reqId) {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'carnsi-shell-output-reply',
            reqId: data.reqId,
            cwd: cwd,
            command: lastOutputSnapshot.command,
            lines: lastOutputSnapshot.lines.slice()
          },
          TRUSTED_ORIGIN
        );
      }
      return;
    }
    if (data.type !== 'carnsi-shell-reply' || !data.reqId) return;
    const resolver = pendingShellReplies.get(data.reqId);
    if (resolver) {
      pendingShellReplies.delete(data.reqId);
      resolver({ ok: Boolean(data.ok), lines: Array.isArray(data.lines) ? data.lines : [] });
    }
  });

  function sendParentAction(payload) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(Object.assign({ type: 'carnsi-shell-action' }, payload), TRUSTED_ORIGIN);
      return true;
    }
    return false;
  }

  function requestParentAction(payload) {
    if (!window.parent || window.parent === window) {
      return Promise.resolve({ ok: false, lines: ['Desktop manager unavailable outside carn.si/apps.'] });
    }
    shellReqSeq += 1;
    const reqId = 'req-' + shellReqSeq + '-' + Date.now();
    return new Promise(function (resolve) {
      const timer = window.setTimeout(function () {
        pendingShellReplies.delete(reqId);
        resolve({ ok: false, lines: ['Timed out waiting for desktop manager response.'] });
      }, 6000);
      pendingShellReplies.set(reqId, function (res) {
        clearTimeout(timer);
        resolve(res);
      });
      window.parent.postMessage(Object.assign({ type: 'carnsi-shell-action', reqId: reqId }, payload), TRUSTED_ORIGIN);
    });
  }

  async function loadSiteTree() {
    buildTreeIndex(FALLBACK_PATHS);

    try {
      const cachedRaw = sessionStorage.getItem(TREE_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.ts && Date.now() - cached.ts < TREE_CACHE_TTL_MS && Array.isArray(cached.tree)) {
          buildTreeIndex(cached.tree);
          activeBranch = cached.branch || 'main';
          treeSource = 'github-cache (' + activeBranch + ')';
          return;
        }
      }
    } catch (_err) {
      // Ignore storage errors
    }

    const branches = ['main', 'HEAD'];
    for (let i = 0; i < branches.length; i++) {
      const branch = branches[i];
      const url =
        'https://api.github.com/repos/' +
        encodeURIComponent(REPO_OWNER) +
        '/' +
        encodeURIComponent(REPO_NAME) +
        '/git/trees/' +
        encodeURIComponent(branch) +
        '?recursive=1';
      try {
        const resp = await fetch(url, {
          headers: { Accept: 'application/vnd.github+json' },
          referrerPolicy: 'no-referrer'
        });
        if (!resp.ok) continue;
        const data = await resp.json();
        if (data && Array.isArray(data.tree) && data.tree.length > 0) {
          const blobs = data.tree.filter(function (item) {
            return item && item.type === 'blob' && typeof item.path === 'string';
          });
          buildTreeIndex(blobs);
          activeBranch = branch;
          treeSource = 'github (' + branch + ')';
          try {
            sessionStorage.setItem(
              TREE_CACHE_KEY,
              JSON.stringify({
                ts: Date.now(),
                branch: branch,
                tree: blobs.map(function (b) { return { path: b.path, type: 'blob', size: b.size }; })
              })
            );
          } catch (_e) {
            // Ignore quota errors
          }
          return;
        }
      } catch (_err) {
        // Offline / rate-limited -> keep builtin fallback tree
      }
    }
  }

  async function fetchFileText(absPath) {
    const file = fsFiles.get(absPath);
    if (!file) throw new Error('No such file: ' + absPath);
    if (BINARY_EXT_RE.test(file.name)) {
      throw new Error('Binary asset (' + file.name + ') — use "preview ' + absPath + '" to view it.');
    }
    if (fileContentCache.has(absPath)) {
      return fileContentCache.get(absPath);
    }

    if (window.location.protocol !== 'file:') {
      try {
        const localResp = await fetch('../../../' + file.relPath, { cache: 'no-cache' });
        if (localResp.ok) {
          const text = await localResp.text();
          fileContentCache.set(absPath, text);
          return text;
        }
      } catch (_err) {
        // Fall through to GitHub API
      }
    }

    const ghUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(REPO_OWNER) +
      '/' +
      encodeURIComponent(REPO_NAME) +
      '/contents/' +
      file.relPath.split('/').map(encodeURIComponent).join('/') +
      '?ref=' +
      encodeURIComponent(activeBranch);

    const ghResp = await fetch(ghUrl, {
      headers: { Accept: 'application/vnd.github+json' },
      referrerPolicy: 'no-referrer'
    });
    if (!ghResp.ok) {
      throw new Error('Could not read ' + absPath + ' (HTTP ' + ghResp.status + ')');
    }
    const data = await ghResp.json();
    if (!data || typeof data.content !== 'string') {
      throw new Error('Empty response for ' + absPath);
    }
    const rawB64 = data.content.replace(/\s+/g, '');
    const binStr = atob(rawB64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8').decode(bytes);
    fileContentCache.set(absPath, decoded);
    return decoded;
  }

  function getDirEntries(absDir, showHidden) {
    const set = fsDirs.get(absDir);
    if (!set) return [];
    const list = Array.from(set).filter(function (entry) {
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

  function findPreviewTarget(rawArg) {
    const target = rawArg ? resolvePath(rawArg) : cwd;
    if (isFile(target)) {
      const file = fsFiles.get(target);
      if (!PREVIEWABLE_EXT_RE.test(file.name)) {
        return { error: 'Not directly previewable (' + target + '). Try "code ' + target + '".' };
      }
      return { path: file.relPath, absPath: target };
    }
    if (isDir(target)) {
      const indexCandidate = target === '/' ? '/index.html' : target + '/index.html';
      if (isFile(indexCandidate)) {
        return { path: fsFiles.get(indexCandidate).relPath, absPath: indexCandidate };
      }
      const entries = getDirEntries(target, false);
      const htmlEntry = entries.find(function (e) { return !e.endsWith('/') && HTML_EXT_RE.test(e); });
      if (htmlEntry) {
        const htmlAbs = target === '/' ? '/' + htmlEntry : target + '/' + htmlEntry;
        return { path: fsFiles.get(htmlAbs).relPath, absPath: htmlAbs };
      }
      return { error: 'No index.html or HTML entry found in ' + target };
    }
    return { error: 'preview: cannot access \'' + (rawArg || target) + '\': No such file or directory' };
  }

  function cmdLs(args) {
    let showHidden = false;
    let longFmt = false;
    let targetArg = null;

    args.forEach(function (arg) {
      if (arg.startsWith('-') && arg.length > 1) {
        if (arg.includes('a')) showHidden = true;
        if (arg.includes('l')) longFmt = true;
      } else if (!targetArg) {
        targetArg = arg;
      }
    });

    const target = targetArg ? resolvePath(targetArg) : cwd;
    if (isFile(target)) {
      const f = fsFiles.get(target);
      printLine(longFmt ? formatSize(f.size) + '  ' + f.name : f.name, classifyEntryClass(f.name, false));
      return;
    }
    if (!isDir(target)) {
      printLine('ls: cannot access \'' + (targetArg || target) + '\': No such file or directory', 'is-err');
      return;
    }

    const entries = getDirEntries(target, showHidden);
    if (entries.length === 0) return;

    if (longFmt) {
      entries.forEach(function (entry) {
        const dirFlag = entry.endsWith('/');
        const full = target === '/' ? '/' + entry.replace(/\/$/, '') : target + '/' + entry.replace(/\/$/, '');
        const sizeStr = dirFlag ? '  dir' : formatSize(fsFiles.get(full).size);
        const row = document.createElement('div');
        row.className = 'term-line';
        const prefix = document.createElement('span');
        prefix.className = 'is-muted';
        prefix.textContent = sizeStr + '  ';
        const nameSpan = document.createElement('span');
        nameSpan.className = classifyEntryClass(entry, dirFlag);
        nameSpan.textContent = entry;
        row.appendChild(prefix);
        row.appendChild(nameSpan);
        termOutput.appendChild(row);
      });
      scrollBottom();
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'term-ls-grid';
    entries.forEach(function (entry) {
      const span = document.createElement('span');
      span.className = classifyEntryClass(entry, entry.endsWith('/'));
      span.textContent = entry;
      grid.appendChild(span);
    });
    termOutput.appendChild(grid);
    scrollBottom();
  }

  function cmdTree(args) {
    let showHidden = false;
    let targetArg = null;
    args.forEach(function (arg) {
      if (arg === '-a') showHidden = true;
      else if (!targetArg) targetArg = arg;
    });

    const rootPath = targetArg ? resolvePath(targetArg) : cwd;
    if (!isDir(rootPath)) {
      printLine('tree: \'' + (targetArg || rootPath) + '\': Not a directory', 'is-err');
      return;
    }

    let dirCount = 0;
    let fileCount = 0;
    printLine(rootPath, 'term-entry-dir');

    function walk(dirPath, prefix) {
      const entries = getDirEntries(dirPath, showHidden);
      entries.forEach(function (entry, idx) {
        const isLast = idx === entries.length - 1;
        const connector = isLast ? '└── ' : '├── ';
        const childPrefix = prefix + (isLast ? '    ' : '│   ');
        const isDirectory = entry.endsWith('/');
        const cleanName = entry.replace(/\/$/, '');
        const full = dirPath === '/' ? '/' + cleanName : dirPath + '/' + cleanName;

        const row = document.createElement('div');
        row.className = 'term-line';
        const branchSpan = document.createElement('span');
        branchSpan.className = 'is-muted';
        branchSpan.textContent = prefix + connector;
        const labelSpan = document.createElement('span');
        labelSpan.className = classifyEntryClass(entry, isDirectory);
        labelSpan.textContent = entry;
        row.appendChild(branchSpan);
        row.appendChild(labelSpan);
        termOutput.appendChild(row);

        if (isDirectory) {
          dirCount += 1;
          walk(full, childPrefix);
        } else {
          fileCount += 1;
        }
      });
    }

    walk(rootPath, '');
    printLine(dirCount + ' directories, ' + fileCount + ' files', 'is-muted');
  }

  function cmdFind(args) {
    const query = (args[0] || '').toLowerCase();
    const prefix = cwd === '/' ? '/' : cwd + '/';
    let matches = 0;
    Array.from(fsFiles.keys()).sort().forEach(function (p) {
      if (cwd !== '/' && p.indexOf(prefix) !== 0) return;
      if (!query || p.toLowerCase().indexOf(query) !== -1) {
        printLine(p, classifyEntryClass(p, false));
        matches += 1;
      }
    });
    if (matches === 0) {
      printLine('find: no matching files under ' + cwd, 'is-muted');
    }
  }

  async function cmdReadFile(cmdName, args) {
    let limit = null;
    let fileArg = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '-n' && i + 1 < args.length) {
        limit = Math.max(1, parseInt(args[i + 1], 10) || 10);
        i += 1;
      } else if (/^-\d+$/.test(args[i])) {
        limit = Math.max(1, parseInt(args[i].slice(1), 10) || 10);
      } else if (!fileArg) {
        fileArg = args[i];
      }
    }
    if (!fileArg) {
      printLine('usage: ' + cmdName + ' <file>', 'is-err');
      return;
    }
    const target = resolvePath(fileArg);
    if (isDir(target)) {
      printLine(cmdName + ': ' + fileArg + ': Is a directory', 'is-err');
      return;
    }
    if (!isFile(target)) {
      printLine(cmdName + ': ' + fileArg + ': No such file', 'is-err');
      return;
    }

    try {
      const content = await fetchFileText(target);
      let lines = content.split(/\r?\n/);
      if (cmdName === 'head') {
        lines = lines.slice(0, limit || 20);
      } else if (cmdName === 'tail') {
        lines = lines.slice(-(limit || 20));
      }
      const maxDisplay = 400;
      if (cmdName === 'cat' && lines.length > maxDisplay) {
        printLine(lines.slice(0, maxDisplay).join('\n'));
        printLine('... (' + (lines.length - maxDisplay) + ' more lines — run "code ' + target + '" to view full file)', 'is-warn');
      } else {
        printLine(lines.join('\n'));
      }
    } catch (err) {
      printLine(err && err.message ? err.message : String(err), 'is-err');
    }
  }

  async function cmdGrep(args) {
    if (args.length < 2) {
      printLine('usage: grep <pattern> <file>', 'is-err');
      return;
    }
    const pattern = args[0];
    const target = resolvePath(args[1]);
    if (!isFile(target)) {
      printLine('grep: ' + args[1] + ': No such file', 'is-err');
      return;
    }
    try {
      const content = await fetchFileText(target);
      const lines = content.split(/\r?\n/);
      const needle = pattern.toLowerCase();
      let hits = 0;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().indexOf(needle) !== -1) {
          printLine(String(i + 1).padStart(4, ' ') + ': ' + lines[i]);
          hits += 1;
          if (hits >= 120) {
            printLine('... truncated after 120 matches', 'is-muted');
            break;
          }
        }
      }
      if (hits === 0) {
        printLine('(no matches)', 'is-muted');
      }
    } catch (err) {
      printLine(err && err.message ? err.message : String(err), 'is-err');
    }
  }

  async function cmdCode(args) {
    if (!args[0]) {
      printLine('usage: code <file>', 'is-err');
      return;
    }
    const target = resolvePath(args[0]);
    if (isDir(target)) {
      printLine('code: ' + args[0] + ': Is a directory (try "ls ' + target + '" or "preview ' + target + '")', 'is-err');
      return;
    }
    if (!isFile(target)) {
      printLine('code: ' + args[0] + ': No such file', 'is-err');
      return;
    }

    const file = fsFiles.get(target);
    try {
      printLine('Opening ' + target + ' in Code Viewer...', 'is-muted');
      const content = await fetchFileText(target);
      if (!sendParentAction({ action: 'code', path: file.relPath, content: content })) {
        printLine(content);
      } else {
        printLine('Opened ' + target, 'is-ok');
      }
    } catch (err) {
      printLine(err && err.message ? err.message : String(err), 'is-err');
    }
  }

  function cmdPreview(args) {
    const res = findPreviewTarget(args[0]);
    if (res.error) {
      printLine(res.error, 'is-err');
      return;
    }
    if (!sendParentAction({ action: 'preview', path: res.path })) {
      window.open('../../../' + res.path, '_blank', 'noopener,noreferrer');
      return;
    }
    printLine('Previewing /' + res.path + ' in desktop window', 'is-ok');
  }

  function printHelp() {
    const lines = [
      'carn.si interactive website shell',
      '',
      'Navigation & files:',
      '  ls [-a] [-l] [path]   list directory contents',
      '  cd [path]             change directory (/, .., ~, apps/rc-typing)',
      '  pwd                   print working directory',
      '  tree [-a] [path]      print directory tree',
      '  find [pattern]        find matching files under current directory',
      '  cat <file>            print file contents in terminal',
      '  head / tail [-n N]    print first/last N lines of a file',
      '  grep <text> <file>    search lines inside a file',
      '',
      'Code & preview (opens inside carn.si desktop):',
      '  code <file>           open site source code in a Code Viewer window (aliases: view, edit)',
      '  preview [path]        preview a page or folder in a desktop window (alias: open)',
      '',
      'Apps (lists, opens, and uninstalls carn.si apps):',
      '  app | app list              list built-in and user-installed apps',
      '  app open <app_name>         open an app in a desktop window',
      '  app uninstall <app_name>    uninstall a user-installed app',
      '',
      'Styles (changes carn.si desktop appearance):',
      '  style | style list    list all available styles',
      '  style use <style>     select and apply a style',
      '  style add <name>      add a style from the website-design folder',
      '',
      'Linux VMs (each saved with its own IndexedDB database):',
      '  vm list               list VMs and their saved databases',
      '  vm add <name>         create a new VM with its own database',
      '  vm delete <name>      delete a VM and its database',
      '  vm open <name>        open/focus a VM window (starts if stopped)',
      '  vm start <name>       start a VM (restores saved snapshot if available)',
      '  vm stop <name>        save snapshot to VM database and stop VM',
      '',
      'Shell manager (aliases: manage, mgr):',
      '  manager | manager list    list open shells and show the current shell',
      '  manager new [name]        open a new shell (alias: manage new [name])',
      '  manager remove <shell_id> close an open shell by ID or name',
      '  manager get <shell_id>    get the latest output from a shell',
      '',
      'Other:',
      '  clear | history | whoami | uname [-a] | exit'
    ];
    printLine(lines.join('\n'));
  }

  async function runCommand(rawLine) {
    const trimmed = rawLine.trim();
    printLine(termPrompt.textContent + ' ' + rawLine, 'is-cmd');
    if (!trimmed) return;

    cmdHistory.push(trimmed);
    historyIdx = cmdHistory.length;

    const tokens = tokenizeCommand(trimmed);
    const cmd = (tokens[0] || '').toLowerCase();
    const args = tokens.slice(1);
    const outputStartIdx = termOutput.children.length;

    switch (cmd) {
      case 'help':
      case '?':
        printHelp();
        break;
      case 'pwd':
        printLine(cwd);
        break;
      case 'cd': {
        const next = args[0] ? resolvePath(args[0]) : '/';
        if (!isDir(next)) {
          printLine('cd: ' + (args[0] || next) + ': No such directory', 'is-err');
        } else {
          cwd = next;
          updatePrompt();
        }
        break;
      }
      case 'ls':
      case 'll':
      case 'list':
        cmdLs(cmd === 'll' ? ['-la'].concat(args) : args);
        break;
      case 'tree':
        cmdTree(args);
        break;
      case 'find':
        cmdFind(args);
        break;
      case 'cat':
      case 'head':
      case 'tail':
        await cmdReadFile(cmd, args);
        break;
      case 'grep':
        await cmdGrep(args);
        break;
      case 'code':
      case 'view':
      case 'edit':
        await cmdCode(args);
        break;
      case 'preview':
      case 'open':
        cmdPreview(args);
        break;
      case 'app':
      case 'apps': {
        if (!window.parent || window.parent === window) {
          printLine('Desktop app manager unavailable outside carn.si/apps.', 'is-err');
          break;
        }
        const subcmd = args[0] || 'list';
        const res = await requestParentAction({
          action: 'app-cmd',
          subcmd: subcmd,
          args: args.slice(1)
        });
        const lines = Array.isArray(res.lines) ? res.lines : [];
        lines.forEach(function (line) {
          printLine(line, res.ok ? '' : 'is-err');
        });
        break;
      }
      case 'style':
      case 'styles': {
        if (!window.parent || window.parent === window) {
          printLine('Desktop style manager unavailable outside carn.si/apps.', 'is-err');
          break;
        }
        const subcmd = args[0] || 'list';
        const res = await requestParentAction({
          action: 'style-cmd',
          subcmd: subcmd,
          args: args.slice(1)
        });
        const lines = Array.isArray(res.lines) ? res.lines : [];
        lines.forEach(function (line) {
          printLine(line, res.ok ? '' : 'is-err');
        });
        break;
      }
      case 'vm':
      case 'linux': {
        if (!window.parent || window.parent === window) {
          window.open('../browser/index.html?mode=cli', '_blank', 'noopener,noreferrer');
          break;
        }
        const subcmd = args[0] || 'help';
        const res = await requestParentAction({
          action: 'vm-cmd',
          subcmd: subcmd,
          args: args.slice(1)
        });
        const lines = Array.isArray(res.lines) ? res.lines : [];
        lines.forEach(function (line) {
          printLine(line, res.ok ? '' : 'is-err');
        });
        break;
      }
      case 'manager':
      case 'manage':
      case 'mgr': {
        if (!window.parent || window.parent === window) {
          printLine('Desktop shell manager unavailable outside carn.si/apps.', 'is-err');
          break;
        }
        const subcmd = args[0] || 'list';
        const res = await requestParentAction({
          action: 'manager-cmd',
          subcmd: subcmd,
          args: args.slice(1)
        });
        const lines = Array.isArray(res.lines) ? res.lines : [];
        lines.forEach(function (line) {
          printLine(line, res.ok ? '' : 'is-err');
        });
        break;
      }
      case 'clear':
      case 'cls':
        termOutput.textContent = '';
        break;
      case 'history':
        cmdHistory.forEach(function (entry, i) {
          printLine(String(i + 1).padStart(4, ' ') + '  ' + entry);
        });
        break;
      case 'whoami':
        printLine(currentUser);
        break;
      case 'uname':
        printLine(args.indexOf('-a') !== -1
          ? 'Linux carn.si 6.6-web #1 SMP browser wasm-x86_64 GNU/Linux'
          : 'Linux');
        break;
      case 'echo':
        printLine(args.join(' '));
        break;
      case 'exit':
      case 'logout':
        if (!sendParentAction({ action: 'exit' })) {
          window.close();
          window.setTimeout(function () {
            if (!window.closed) {
              printLine('Session closed. Browser blocked closing this tab — please close it manually.', 'is-muted');
            }
          }, 100);
        }
        break;
      default:
        printLine(cmd + ': command not found (type "help" for commands)', 'is-err');
        break;
    }

    if (cmd === 'clear' || cmd === 'cls') {
      lastOutputSnapshot = { command: trimmed, lines: [] };
    } else {
      lastOutputSnapshot = { command: trimmed, lines: extractOutputLines(outputStartIdx) };
    }
  }

  function handleAutocomplete() {
    const val = termInput.value;
    const parts = val.split(/\s+/);
    const commands = ['help', 'ls', 'list', 'cd', 'pwd', 'tree', 'find', 'cat', 'head', 'tail', 'grep', 'code', 'preview', 'open', 'app', 'style', 'vm', 'manager', 'manage', 'mgr', 'clear', 'history', 'whoami', 'uname', 'exit'];

    if (parts.length <= 1) {
      const prefix = parts[0] || '';
      const matches = commands.filter(function (c) { return c.indexOf(prefix) === 0; });
      if (matches.length === 1) {
        termInput.value = matches[0] + ' ';
      } else if (matches.length > 1) {
        printLine(matches.join('  '), 'is-muted');
      }
      return;
    }

    if (parts.length === 2 && (parts[0] === 'app' || parts[0] === 'apps')) {
      const appSubcmds = ['list', 'open', 'uninstall', 'help'];
      const subPrefix = parts[1] || '';
      const subMatches = appSubcmds.filter(function (s) { return s.indexOf(subPrefix) === 0; });
      if (subMatches.length === 1) {
        parts[1] = subMatches[0];
        termInput.value = parts.join(' ') + ' ';
      } else if (subMatches.length > 1) {
        printLine(subMatches.join('  '), 'is-muted');
      }
      return;
    }

    if (parts.length === 2 && (parts[0] === 'style' || parts[0] === 'styles')) {
      const styleSubcmds = ['list', 'use', 'add', 'help'];
      const subPrefix = parts[1] || '';
      const subMatches = styleSubcmds.filter(function (s) { return s.indexOf(subPrefix) === 0; });
      if (subMatches.length === 1) {
        parts[1] = subMatches[0];
        termInput.value = parts.join(' ') + ' ';
      } else if (subMatches.length > 1) {
        printLine(subMatches.join('  '), 'is-muted');
      }
      return;
    }

    if (parts.length === 2 && (parts[0] === 'vm' || parts[0] === 'linux')) {
      const subcmds = ['list', 'add', 'new', 'delete', 'remove', 'open', 'start', 'stop', 'help'];
      const subPrefix = parts[1] || '';
      const subMatches = subcmds.filter(function (s) { return s.indexOf(subPrefix) === 0; });
      if (subMatches.length === 1) {
        parts[1] = subMatches[0];
        termInput.value = parts.join(' ') + ' ';
      } else if (subMatches.length > 1) {
        printLine(subMatches.join('  '), 'is-muted');
      }
      return;
    }

    if (parts.length === 2 && (parts[0] === 'manager' || parts[0] === 'manage' || parts[0] === 'mgr')) {
      const mgrSubcmds = ['list', 'new', 'remove', 'get', 'help'];
      const subPrefix = parts[1] || '';
      const subMatches = mgrSubcmds.filter(function (s) { return s.indexOf(subPrefix) === 0; });
      if (subMatches.length === 1) {
        parts[1] = subMatches[0];
        termInput.value = parts.join(' ') + ' ';
      } else if (subMatches.length > 1) {
        printLine(subMatches.join('  '), 'is-muted');
      }
      return;
    }

    const rawArg = parts[parts.length - 1];
    const slashIdx = rawArg.lastIndexOf('/');
    const dirPart = slashIdx >= 0 ? rawArg.slice(0, slashIdx + 1) : '';
    const namePrefix = slashIdx >= 0 ? rawArg.slice(slashIdx + 1) : rawArg;
    const searchDir = dirPart ? resolvePath(dirPart) : cwd;
    if (!isDir(searchDir)) return;

    const entries = getDirEntries(searchDir, namePrefix.startsWith('.'));
    const matches = entries.filter(function (e) { return e.indexOf(namePrefix) === 0; });
    if (matches.length === 1) {
      parts[parts.length - 1] = dirPart + matches[0];
      termInput.value = parts.join(' ');
    } else if (matches.length > 1) {
      printLine(matches.join('  '), 'is-muted');
    }
  }

  termForm.addEventListener('submit', function (e) {
    e.preventDefault();
    const cmdText = termInput.value;
    termInput.value = '';
    runCommand(cmdText);
  });

  termInput.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      e.preventDefault();
      handleAutocomplete();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length > 0 && historyIdx > 0) {
        historyIdx -= 1;
        termInput.value = cmdHistory[historyIdx];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIdx < cmdHistory.length - 1) {
        historyIdx += 1;
        termInput.value = cmdHistory[historyIdx];
      } else {
        historyIdx = cmdHistory.length;
        termInput.value = '';
      }
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      termOutput.textContent = '';
      lastOutputSnapshot = { command: null, lines: [] };
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      printLine(termPrompt.textContent + ' ' + termInput.value + '^C', 'is-muted');
      termInput.value = '';
    }
  });

  termShell.addEventListener('click', function () {
    const sel = window.getSelection();
    if (!sel || !sel.toString()) {
      termInput.focus();
    }
  });

  window.addEventListener('focus', function () {
    termInput.focus();
  });

  updatePrompt();
  buildTreeIndex(FALLBACK_PATHS);
  printLine('Commands: "ls", "cd", "cat", "code <file>", "preview <path>", "app", "style", "vm", or "manager" (type "help").', 'is-ok');
  lastOutputSnapshot = { command: null, lines: extractOutputLines(0) };
  termInput.focus();

  if (window.parent && window.parent !== window) {
    requestParentAction({ action: 'get-user' }).then(function (res) {
      if (res && res.ok && Array.isArray(res.lines) && typeof res.lines[0] === 'string') {
        const nextUser = res.lines[0].trim() || 'guest';
        if (nextUser !== currentUser) {
          currentUser = nextUser;
          updatePrompt();
        }
      }
    });
  }

  loadSiteTree();
})();
