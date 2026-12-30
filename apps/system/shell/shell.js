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
    'apps/calendar/calendar.css',
    'apps/calendar/index.html',
    'apps/system/browser/coi-serviceworker.js',
    'apps/system/browser/index.html',
    'apps/.Archive/is-it-true/index.html',
    'apps/system/shell/index.html',
    'apps/system/shell/shell.css',
    'apps/system/shell/shell-fs.js',
    'apps/system/shell/shell-parser.js',
    'apps/system/shell/shell-batch.js',
    'apps/system/shell/shell-bash.js',
    'apps/system/shell/shell-copilot.js',
    'apps/system/shell/shell-agy.js',
    'apps/system/shell/shell-openrouter.js',
    'apps/system/shell/shell-commands.js',
    'apps/system/shell/shell.js',
    'apps/amazon-returns/index.html',
    'apps/amazon-returns/llms.txt',
    'apps/amazon-returns/sitemap.xml',
    'apps/amazon-returns/assets/app.js',
    'apps/amazon-returns/assets/db.js',
    'apps/amazon-returns/assets/favicon.svg',
    'apps/amazon-returns/assets/io.js',
    'apps/amazon-returns/assets/styles.css',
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

  const BINARY_EXT_RE = window.CarnsiShellCommands.BINARY_EXT_RE;

  const termShell = document.getElementById('term-shell');
  const termOutput = document.getElementById('term-output');
  const termForm = document.getElementById('term-form');
  const termPrompt = document.getElementById('term-prompt');
  const termInput = document.getElementById('term-input');

  let activeBranch = 'main';
  let historyIdx = -1;
  let lastOutputSnapshot = { command: null, lines: [] };
  let isExecuting = false;
  let pendingInteractive = null;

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

  let BLANK_SITE_CFG = null;
  try {
    BLANK_SITE_CFG = window.__CARNSI_BLANK_SITE__ ||
      (window.parent && window.parent !== window && window.parent.__CARNSI_BLANK_SITE__) ||
      null;
  } catch (_err) {
    BLANK_SITE_CFG = null;
  }

  const fs = window.CarnsiShellFS.createShellFS({
    fallbackPaths: (BLANK_SITE_CFG && Array.isArray(BLANK_SITE_CFG.files) && BLANK_SITE_CFG.files.length > 0)
      ? BLANK_SITE_CFG.files
      : FALLBACK_PATHS
  });

  function scrollBottom() {
    if (termShell) {
      termShell.scrollTop = termShell.scrollHeight;
    }
  }
  if (typeof window !== 'undefined' && window.visualViewport) {
    window.visualViewport.addEventListener('resize', scrollBottom);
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

  function printCustom(kind, payload) {
    if (kind === 'ls-grid') {
      const grid = document.createElement('div');
      grid.className = 'term-ls-grid';
      payload.entries.forEach(function (item) {
        const span = document.createElement('span');
        span.className = item.cls;
        span.textContent = item.entry;
        grid.appendChild(span);
      });
      termOutput.appendChild(grid);
      scrollBottom();
      return;
    }
    if (kind === 'ls-row') {
      const row = document.createElement('div');
      row.className = 'term-line';
      const prefix = document.createElement('span');
      prefix.className = 'is-muted';
      prefix.textContent = payload.sizeStr + '  ';
      const nameSpan = document.createElement('span');
      nameSpan.className = payload.cls;
      nameSpan.textContent = payload.entry;
      row.appendChild(prefix);
      row.appendChild(nameSpan);
      termOutput.appendChild(row);
      scrollBottom();
      return;
    }
    if (kind === 'tree-row') {
      const row = document.createElement('div');
      row.className = 'term-line';
      const branchSpan = document.createElement('span');
      branchSpan.className = 'is-muted';
      branchSpan.textContent = payload.branch;
      const labelSpan = document.createElement('span');
      labelSpan.className = payload.cls;
      labelSpan.textContent = payload.entry;
      row.appendChild(branchSpan);
      row.appendChild(labelSpan);
      termOutput.appendChild(row);
      scrollBottom();
    }
  }

  const pendingShellReplies = new Map();
  let shellReqSeq = 0;

  const IS_OPAQUE_ORIGIN = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
  const TRUSTED_ORIGIN = IS_OPAQUE_ORIGIN ? '*' : window.location.origin;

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

  async function fetchFileText(absPath) {
    const ov = fs.getOverlayFile(absPath);
    if (ov) return ov.content;

    const resolved = fs.resolvePath(absPath, '/');
    const ovResolved = fs.getOverlayFile(resolved);
    if (ovResolved) return ovResolved.content;

    const file = fs.getRepoFile(resolved);
    if (!file) throw new Error('No such file: ' + absPath);
    if (BINARY_EXT_RE.test(file.name)) {
      throw new Error('Binary asset (' + file.name + ') — use "preview ' + resolved + '" to view it.');
    }
    if (fs.fileContentCache.has(resolved)) {
      return fs.fileContentCache.get(resolved);
    }

    if (window.location.protocol !== 'file:') {
      try {
        const localResp = await fetch('../../../' + file.relPath, { cache: 'no-cache' });
        if (localResp.ok) {
          const text = await localResp.text();
          fs.fileContentCache.set(resolved, text);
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
      throw new Error('Could not read ' + resolved + ' (HTTP ' + ghResp.status + ')');
    }
    const data = await ghResp.json();
    if (!data || typeof data.content !== 'string') {
      throw new Error('Empty response for ' + resolved);
    }
    const rawB64 = data.content.replace(/\s+/g, '');
    const binStr = atob(rawB64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8').decode(bytes);
    fs.fileContentCache.set(resolved, decoded);
    return decoded;
  }

  function promptInteractive(promptText, opts) {
    const options = opts || {};
    return new Promise(function (resolve) {
      const prevPrompt = termPrompt.textContent;
      if (promptText) {
        termPrompt.textContent = promptText;
      } else if (options.singleKey) {
        termPrompt.textContent = '';
      }
      pendingInteractive = {
        singleKey: Boolean(options.singleKey),
        resolve: function (val) {
          termPrompt.textContent = prevPrompt;
          pendingInteractive = null;
          updatePrompt();
          resolve(val);
        }
      };
      scrollBottom();
      termInput.focus();
    });
  }

  function setColors(bg, fg) {
    document.documentElement.style.setProperty('--term-bg', bg);
    document.documentElement.style.setProperty('--term-fg', fg);
  }

  function getViewportSize() {
    const w = termShell ? termShell.clientWidth : 720;
    const h = termShell ? termShell.clientHeight : 440;
    return {
      cols: Math.max(40, Math.floor((w - 24) / 7.8)),
      lines: Math.max(10, Math.floor((h - 40) / 18.5))
    };
  }

  function printText(filePath, text) {
    const win = window.open('', '_blank', 'width=720,height=640');
    if (!win) return false;
    win.opener = null;
    win.document.title = 'Print: ' + filePath;
    const pre = win.document.createElement('pre');
    pre.style.fontFamily = 'monospace';
    pre.style.fontSize = '12px';
    pre.style.whiteSpace = 'pre-wrap';
    pre.textContent = text;
    win.document.body.appendChild(pre);
    win.focus();
    win.print();
    return true;
  }

  let runtime = null;

  function updatePrompt() {
    if (termPrompt && runtime) {
      termPrompt.textContent = runtime.getPromptString();
    }
  }

  runtime = window.CarnsiShellCommands.createShellRuntime({
    fs: fs,
    fetchFileText: fetchFileText,
    requestParentAction: requestParentAction,
    sendParentAction: sendParentAction,
    printLine: printLine,
    printCustom: printCustom,
    clearOutput: function () { termOutput.textContent = ''; },
    promptInteractive: promptInteractive,
    setColors: setColors,
    setTitle: function (t) { document.title = t; },
    getViewportSize: getViewportSize,
    reloadPage: function () {
      if (window.parent && window.parent !== window) window.parent.location.reload();
      else window.location.reload();
    },
    printText: printText,
    updatePrompt: updatePrompt,
    initialUser: resolveInitialUser(),
    repoName: REPO_NAME
  });

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    if (!IS_OPAQUE_ORIGIN && e.origin !== window.location.origin) return;
    const data = e && e.data;
    if (!data) return;
    if (data.type === 'carnsi-shell-user' && typeof data.username === 'string') {
      const nextUser = data.username.trim() || 'guest';
      if (nextUser !== runtime.state.user) {
        runtime.state.user = nextUser;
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
            cwd: runtime.state.cwd,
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

  async function loadSiteTree() {
    if (BLANK_SITE_CFG && Array.isArray(BLANK_SITE_CFG.files)) {
      fs.buildTreeIndex(BLANK_SITE_CFG.files.map(function (p) { return { path: p, type: 'blob' }; }));
      activeBranch = 'local';
      return;
    }
    try {
      const cachedRaw = sessionStorage.getItem(TREE_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.ts && Date.now() - cached.ts < TREE_CACHE_TTL_MS && Array.isArray(cached.tree)) {
          fs.buildTreeIndex(cached.tree);
          activeBranch = cached.branch || 'main';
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
          fs.buildTreeIndex(blobs);
          activeBranch = branch;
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

  async function runCommand(rawLine) {
    const trimmed = rawLine.trim();
    const promptEcho = runtime.getPromptString();
    printLine(promptEcho + ' ' + rawLine, 'is-cmd');
    if (!trimmed) return;

    historyIdx = runtime.state.cmdHistory.length + 1;
    const outputStartIdx = termOutput.children.length;
    isExecuting = true;
    runtime.resetAbort();
    try {
      await runtime.executeLine(rawLine);
    } finally {
      isExecuting = false;
      historyIdx = runtime.state.cmdHistory.length;
      updatePrompt();
    }

    const firstToken = (trimmed.split(/\s+/)[0] || '').toLowerCase();
    if (firstToken === 'clear' || firstToken === 'cls') {
      lastOutputSnapshot = { command: trimmed, lines: [] };
    } else {
      lastOutputSnapshot = { command: trimmed, lines: extractOutputLines(outputStartIdx) };
    }
  }

  function handleAutocomplete() {
    const val = termInput.value;
    const parts = val.split(/\s+/);
    const commands = runtime.getCommandNames();

    if (parts.length <= 1) {
      const prefix = (parts[0] || '').toLowerCase();
      const matches = commands.filter(function (c) { return c.indexOf(prefix) === 0; });
      if (matches.length === 1) {
        termInput.value = matches[0] + ' ';
      } else if (matches.length > 1) {
        printLine(matches.join('  '), 'is-muted');
      }
      return;
    }

    const subcmdMap = {
      app: ['list', 'open', 'uninstall', 'help'],
      apps: ['list', 'open', 'uninstall', 'help'],
      style: ['list', 'use', 'add', 'help'],
      styles: ['list', 'use', 'add', 'help'],
      vm: ['list', 'add', 'new', 'delete', 'remove', 'open', 'start', 'stop', 'help'],
      linux: ['list', 'add', 'new', 'delete', 'remove', 'open', 'start', 'stop', 'help'],
      manager: ['list', 'new', 'remove', 'get', 'help'],
      manage: ['list', 'new', 'remove', 'get', 'help'],
      mgr: ['list', 'new', 'remove', 'get', 'help']
    };
    const firstCmd = (parts[0] || '').toLowerCase();
    if (runtime.bash && runtime.bash.getCompletionsFor) {
      const word = parts[parts.length - 1] || '';
      const specMatches = runtime.bash.getCompletionsFor(firstCmd, word);
      if (specMatches && specMatches.length === 1) {
        parts[parts.length - 1] = specMatches[0];
        termInput.value = parts.join(' ') + ' ';
        return;
      }
      if (specMatches && specMatches.length > 1) {
        printLine(specMatches.join('  '), 'is-muted');
        return;
      }
    }
    if (parts.length === 2 && subcmdMap[firstCmd]) {
      const subPrefix = (parts[1] || '').toLowerCase();
      const subMatches = subcmdMap[firstCmd].filter(function (s) { return s.indexOf(subPrefix) === 0; });
      if (subMatches.length === 1) {
        parts[1] = subMatches[0];
        termInput.value = parts.join(' ') + ' ';
      } else if (subMatches.length > 1) {
        printLine(subMatches.join('  '), 'is-muted');
      }
      return;
    }

    const rawArg = parts[parts.length - 1];
    const normArg = rawArg.replace(/\\/g, '/');
    const slashIdx = normArg.lastIndexOf('/');
    const dirPart = slashIdx >= 0 ? rawArg.slice(0, slashIdx + 1) : '';
    const namePrefix = slashIdx >= 0 ? normArg.slice(slashIdx + 1) : normArg;
    const searchDir = dirPart ? fs.resolvePath(dirPart, runtime.state.cwd) : runtime.state.cwd;
    if (!fs.isDir(searchDir)) return;

    const entries = fs.getDirEntries(searchDir, namePrefix.startsWith('.'));
    const matches = entries.filter(function (e) {
      return e.toLowerCase().indexOf(namePrefix.toLowerCase()) === 0;
    });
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
    if (pendingInteractive) {
      printLine(termPrompt.textContent + (cmdText ? ' ' + cmdText : ''), 'is-cmd');
      pendingInteractive.resolve(cmdText);
      return;
    }
    if (isExecuting) return;
    runCommand(cmdText);
  });

  termInput.addEventListener('keydown', function (e) {
    if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (runtime.bash && runtime.bash.fireTrap) runtime.bash.fireTrap('INT', {});
      runtime.abort();
      if (pendingInteractive) {
        printLine(termPrompt.textContent + ' ^C', 'is-muted');
        termInput.value = '';
        pendingInteractive.resolve(null);
      } else {
        printLine(termPrompt.textContent + ' ' + termInput.value + '^C', 'is-muted');
        termInput.value = '';
      }
      return;
    }
    if (pendingInteractive && pendingInteractive.singleKey) {
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].indexOf(e.key) !== -1) return;
      e.preventDefault();
      const ch = e.key === 'Enter' ? '\n' : e.key;
      if (termPrompt.textContent) {
        printLine(termPrompt.textContent, 'is-muted');
      }
      pendingInteractive.resolve(ch);
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      handleAutocomplete();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const hist = runtime.state.cmdHistory;
      if (hist.length > 0 && historyIdx > 0) {
        historyIdx -= 1;
        termInput.value = hist[historyIdx];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const hist = runtime.state.cmdHistory;
      if (historyIdx < hist.length - 1) {
        historyIdx += 1;
        termInput.value = hist[historyIdx];
      } else {
        historyIdx = hist.length;
        termInput.value = '';
      }
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      termOutput.textContent = '';
      lastOutputSnapshot = { command: null, lines: [] };
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && runtime.bash) {
      const keyName = 'C-' + e.key.toLowerCase();
      if (runtime.bash.keyMacros && runtime.bash.keyMacros.has(keyName)) {
        e.preventDefault();
        termInput.value += runtime.bash.keyMacros.get(keyName);
      } else if (runtime.bash.keybindings && runtime.bash.keybindings.has(keyName)) {
        const fn = runtime.bash.keybindings.get(keyName);
        if (fn === 'unix-line-discard') { e.preventDefault(); termInput.value = ''; }
        else if (fn === 'unix-word-rubout') { e.preventDefault(); termInput.value = termInput.value.replace(/\S+\s*$/, ''); }
        else if (fn === 'beginning-of-line') { e.preventDefault(); termInput.setSelectionRange(0, 0); }
        else if (fn === 'end-of-line') { e.preventDefault(); const len = termInput.value.length; termInput.setSelectionRange(len, len); }
      }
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
  printLine('Shell - type "help" for commands', 'is-ok');
  lastOutputSnapshot = { command: null, lines: extractOutputLines(0) };
  termInput.focus();

  if (window.parent && window.parent !== window) {
    requestParentAction({ action: 'get-user' }).then(function (res) {
      if (res && res.ok && Array.isArray(res.lines) && typeof res.lines[0] === 'string') {
        const nextUser = res.lines[0].trim() || 'guest';
        if (nextUser !== runtime.state.user) {
          runtime.state.user = nextUser;
          updatePrompt();
        }
      }
    });
  }

  loadSiteTree();
})();
