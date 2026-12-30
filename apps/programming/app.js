/* ==========================================================================
   apps/programming/app.js
   carn.si Programming IDE controller.
   - Connects to shared virtual /data/ filesystem (RCVirtualFiles)
   - Synchronized syntax highlighting via DOM token nodes (no raw HTML injection)
   - Live & batch autocorrect, formatting, minifying, diagnostics
   - Sandboxed HTML/CSS/SVG preview, JS runner, Markdown/JSON safe preview
   - Exposes window.__programmingController for CarnSiAppAdapters
   ========================================================================== */
(function () {
  'use strict';

  const Engine = window.ProgrammingEngine;

  function getVFS() {
    try {
      if (window.parent && window.parent !== window && window.parent.RCVirtualFiles) {
        return window.parent.RCVirtualFiles;
      }
    } catch (_e) { /* cross-origin */ }
    return window.RCVirtualFiles || null;
  }

  function getProjectsRoot() {
    const vfs = getVFS();
    if (vfs && typeof vfs.getUserDataRoot === 'function') {
      try {
        const root = vfs.getUserDataRoot();
        if (root && root !== '/data') return root.replace(/\/+$/, '') + '/projects';
      } catch (_e) { /* ignore */ }
    }
    return '/data/projects';
  }

  function baseName(path) {
    const p = String(path || '');
    const idx = p.lastIndexOf('/');
    return idx >= 0 ? p.slice(idx + 1) : p;
  }

  function dirName(path) {
    const p = String(path || '');
    const idx = p.lastIndexOf('/');
    return idx > 0 ? p.slice(0, idx) : '/data';
  }

  function joinPath(dir, name) {
    const cleanDir = String(dir || '/data').replace(/\/+$/, '');
    const cleanName = String(name || '').replace(/^\/+/, '');
    return cleanDir + '/' + cleanName;
  }

  function fileIconInfo(name, isDir) {
    if (isDir) return { label: 'DIR', cls: 'is-dir' };
    const lower = String(name || '').toLowerCase();
    if (/\.(html|htm)$/.test(lower)) return { label: 'HTM', cls: 'is-html' };
    if (/\.(css|scss|less)$/.test(lower)) return { label: 'CSS', cls: 'is-css' };
    if (/\.(js|mjs|cjs|jsx|ts|tsx)$/.test(lower)) return { label: 'JS', cls: 'is-js' };
    if (/\.(json|jsonc|webmanifest)$/.test(lower)) return { label: '{}', cls: 'is-json' };
    if (/\.(svg|xml)$/.test(lower)) return { label: 'SVG', cls: 'is-svg' };
    if (/\.(md|markdown)$/.test(lower)) return { label: 'MD', cls: '' };
    return { label: 'TXT', cls: '' };
  }

  async function askPrompt(message, defaultValue, title) {
    if (window.RCDialog && typeof window.RCDialog.prompt === 'function') {
      return await window.RCDialog.prompt(message, { defaultValue: defaultValue || '', title: title || 'Programming IDE' });
    }
    return window.prompt(message, defaultValue || '');
  }

  async function askConfirm(message, title) {
    if (window.RCDialog && typeof window.RCDialog.confirm === 'function') {
      return await window.RCDialog.confirm(message, { title: title || 'Confirm' });
    }
    return window.confirm(message);
  }

  const els = {
    workspace: document.querySelector('.prog-workspace'),
    pathBadge: document.getElementById('prog-path-badge'),
    toggleSidebarBtn: document.getElementById('prog-toggle-sidebar-btn'),
    newFileBtn: document.getElementById('prog-new-file-btn'),
    newFolderBtn: document.getElementById('prog-new-folder-btn'),
    templateBtn: document.getElementById('prog-template-btn'),
    templateMenu: document.getElementById('prog-template-menu'),
    importBtn: document.getElementById('prog-import-btn'),
    fileInput: document.getElementById('prog-file-input'),
    saveBtn: document.getElementById('prog-save-btn'),
    saveAsBtn: document.getElementById('prog-save-as-btn'),
    autocorrectBtn: document.getElementById('prog-autocorrect-btn'),
    liveAutocorrect: document.getElementById('prog-live-autocorrect'),
    formatBtn: document.getElementById('prog-format-btn'),
    minifyBtn: document.getElementById('prog-minify-btn'),
    runBtn: document.getElementById('prog-run-btn'),
    downloadBtn: document.getElementById('prog-download-btn'),
    sidebar: document.getElementById('prog-sidebar'),
    sidebarRefreshBtn: document.getElementById('prog-sidebar-refresh-btn'),
    fileSearch: document.getElementById('prog-file-search'),
    dropBanner: document.getElementById('prog-drop-banner'),
    fileTree: document.getElementById('prog-file-tree'),
    fsRootLabel: document.getElementById('prog-fs-root-label'),
    renameBtn: document.getElementById('prog-rename-btn'),
    deleteBtn: document.getElementById('prog-delete-btn'),
    tabs: document.getElementById('prog-tabs'),
    findToggleBtn: document.getElementById('prog-find-toggle-btn'),
    findBar: document.getElementById('prog-find-bar'),
    findInput: document.getElementById('prog-find-input'),
    replaceInput: document.getElementById('prog-replace-input'),
    findNextBtn: document.getElementById('prog-find-next-btn'),
    replaceBtn: document.getElementById('prog-replace-btn'),
    replaceAllBtn: document.getElementById('prog-replace-all-btn'),
    findCloseBtn: document.getElementById('prog-find-close-btn'),
    gutter: document.getElementById('prog-gutter'),
    highlightLayer: document.getElementById('prog-highlight-layer'),
    codeInput: document.getElementById('prog-code-input'),
    tabPreview: document.getElementById('prog-tab-preview'),
    tabConsole: document.getElementById('prog-tab-console'),
    tabProblems: document.getElementById('prog-tab-problems'),
    panelPreview: document.getElementById('prog-panel-preview'),
    panelConsole: document.getElementById('prog-panel-console'),
    panelProblems: document.getElementById('prog-panel-problems'),
    previewFrame: document.getElementById('prog-preview-frame'),
    richPreview: document.getElementById('prog-rich-preview'),
    consoleCount: document.getElementById('prog-console-count'),
    consoleList: document.getElementById('prog-console-list'),
    clearConsoleBtn: document.getElementById('prog-clear-console-btn'),
    problemsCount: document.getElementById('prog-problems-count'),
    problemsList: document.getElementById('prog-problems-list'),
    cursorPos: document.getElementById('prog-cursor-pos'),
    diagSummary: document.getElementById('prog-diag-summary'),
    statusMsg: document.getElementById('prog-status-msg'),
    langSelect: document.getElementById('prog-lang-select')
  };

  const state = {
    projectsRoot: getProjectsRoot(),
    vfsEntries: [],
    selectedTreePath: null,
    selectedTreeMeta: null,
    tabs: [], // { path, name, content, langId, dirty, savedToVfs }
    activeTabPath: null,
    diagnostics: [],
    consoleEntries: [],
    activeOutputTab: 'preview',
    analyzeTimer: null,
    statusTimer: null,
    searchQuery: '',
    sidebarCollapsed: false,
    pendingPreviewHtml: null,
    previewRunSeq: 0
  };

  function setStatus(msg, isError) {
    if (!els.statusMsg) return;
    els.statusMsg.textContent = msg;
    els.statusMsg.classList.toggle('is-error', Boolean(isError));
    if (state.statusTimer) clearTimeout(state.statusTimer);
    if (!isError) {
      state.statusTimer = setTimeout(function () {
        els.statusMsg.textContent = 'Ready';
      }, 4500);
    }
  }

  function getActiveTab() {
    return state.tabs.find(function (t) { return t.path === state.activeTabPath; }) || null;
  }

  function getTab(filePath) {
    return state.tabs.find(function (t) { return t.path === filePath; }) || null;
  }

  function makeUniquePath(dir, filename) {
    const base = joinPath(dir, filename);
    if (!getTab(base)) return base;
    const dot = filename.lastIndexOf('.');
    const stem = dot >= 0 ? filename.slice(0, dot) : filename;
    const ext = dot >= 0 ? filename.slice(dot) : '';
    let i = 2;
    while (getTab(joinPath(dir, stem + '-' + i + ext))) i++;
    return joinPath(dir, stem + '-' + i + ext);
  }

  function openOrFocusTab(filePath, content, opts) {
    const options = opts || {};
    const existing = getTab(filePath);
    if (existing) {
      if (options.replaceContent && typeof content === 'string') {
        existing.content = content;
        existing.dirty = Boolean(options.dirty);
        if (options.savedToVfs !== undefined) existing.savedToVfs = Boolean(options.savedToVfs);
      }
      state.activeTabPath = existing.path;
      syncEditorFromActiveTab();
      renderTabs();
      return existing;
    }

    const name = baseName(filePath);
    const lang = Engine.detectLanguage(name, content);
    const tab = {
      path: filePath,
      name: name,
      content: typeof content === 'string' ? content : '',
      langId: options.langId || lang.id,
      dirty: Boolean(options.dirty),
      savedToVfs: Boolean(options.savedToVfs)
    };
    state.tabs.push(tab);
    state.activeTabPath = tab.path;
    syncEditorFromActiveTab();
    renderTabs();
    return tab;
  }

  function closeTab(filePath) {
    const idx = state.tabs.findIndex(function (t) { return t.path === filePath; });
    if (idx === -1) return;
    state.tabs.splice(idx, 1);
    if (state.activeTabPath === filePath) {
      const next = state.tabs[Math.min(idx, state.tabs.length - 1)] || null;
      state.activeTabPath = next ? next.path : null;
    }
    syncEditorFromActiveTab();
    renderTabs();
  }

  function renderTabs() {
    if (!els.tabs) return;
    while (els.tabs.firstChild) els.tabs.removeChild(els.tabs.firstChild);

    state.tabs.forEach(function (tab) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prog-tab' + (tab.path === state.activeTabPath ? ' is-active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', tab.path === state.activeTabPath ? 'true' : 'false');
      btn.title = tab.path;

      const label = document.createElement('span');
      label.textContent = tab.name;
      btn.appendChild(label);

      if (tab.dirty) {
        const dot = document.createElement('span');
        dot.className = 'prog-tab-dirty';
        dot.title = 'Unsaved changes';
        btn.appendChild(dot);
      }

      const close = document.createElement('span');
      close.className = 'prog-tab-close';
      close.textContent = '\u00d7';
      close.setAttribute('aria-label', 'Close ' + tab.name);
      close.addEventListener('click', function (ev) {
        ev.stopPropagation();
        closeTab(tab.path);
      });
      btn.appendChild(close);

      btn.addEventListener('click', function () {
        state.activeTabPath = tab.path;
        syncEditorFromActiveTab();
        renderTabs();
      });

      els.tabs.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------------
     Syntax Highlighting & Gutter Rendering (DOM token nodes only)
     ------------------------------------------------------------------------ */
  function renderHighlight() {
    const tab = getActiveTab();
    const code = els.codeInput.value;
    const langId = tab ? tab.langId : 'txt';
    const lines = Engine.tokenize(code, langId);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const lineTokens = lines[i];
      for (let j = 0; j < lineTokens.length; j++) {
        const tok = lineTokens[j];
        if (tok.type === 'plain') {
          frag.appendChild(document.createTextNode(tok.value));
        } else {
          const span = document.createElement('span');
          span.className = 'tok-' + tok.type;
          span.textContent = tok.value;
          frag.appendChild(span);
        }
      }
      if (i < lines.length - 1) {
        frag.appendChild(document.createTextNode('\n'));
      }
    }
    // Keep trailing newline height matched with textarea
    if (code.endsWith('\n')) {
      frag.appendChild(document.createTextNode(' '));
    }

    while (els.highlightLayer.firstChild) els.highlightLayer.removeChild(els.highlightLayer.firstChild);
    els.highlightLayer.appendChild(frag);

    const nums = [];
    for (let i = 1; i <= lines.length; i++) nums.push(String(i));
    els.gutter.textContent = nums.join('\n');
    syncScroll();
  }

  function syncScroll() {
    els.highlightLayer.scrollTop = els.codeInput.scrollTop;
    els.highlightLayer.scrollLeft = els.codeInput.scrollLeft;
    els.gutter.scrollTop = els.codeInput.scrollTop;
  }

  function updateCursorStatus() {
    const pos = els.codeInput.selectionStart || 0;
    const before = els.codeInput.value.slice(0, pos);
    const lines = before.split('\n');
    els.cursorPos.textContent = 'Ln ' + lines.length + ', Col ' + (lines[lines.length - 1].length + 1);
  }

  function syncEditorFromActiveTab() {
    const tab = getActiveTab();
    if (!tab) {
      els.codeInput.value = '';
      els.pathBadge.textContent = 'No file open';
      els.langSelect.value = 'txt';
      renderHighlight();
      updateDiagnostics();
      updateCursorStatus();
      return;
    }
    if (els.codeInput.value !== tab.content) {
      els.codeInput.value = tab.content;
    }
    els.pathBadge.textContent = tab.path + (tab.dirty ? ' *' : '');
    els.langSelect.value = tab.langId;
    renderHighlight();
    updateDiagnostics();
    updateCursorStatus();
  }

  /* ------------------------------------------------------------------------
     Diagnostics & Output Tabs
     ------------------------------------------------------------------------ */
  function updateDiagnostics() {
    const tab = getActiveTab();
    const res = Engine.analyzeCode(tab ? tab.content : '', tab ? tab.langId : 'txt');
    state.diagnostics = res.diagnostics;

    const total = res.summary.total;
    els.problemsCount.textContent = String(total);
    els.diagSummary.textContent = total === 0
      ? '0 problems'
      : res.summary.errors + ' err, ' + res.summary.warnings + ' warn';

    while (els.problemsList.firstChild) els.problemsList.removeChild(els.problemsList.firstChild);

    if (total === 0) {
      const ok = document.createElement('div');
      ok.className = 'prog-tree-empty';
      ok.textContent = 'No problems detected.';
      els.problemsList.appendChild(ok);
      return;
    }

    res.diagnostics.forEach(function (d) {
      const item = document.createElement('div');
      item.className = 'prog-problem-item is-' + d.severity;

      const main = document.createElement('div');
      main.className = 'prog-problem-main';
      const msg = document.createElement('div');
      msg.textContent = d.message;
      const meta = document.createElement('div');
      meta.className = 'prog-problem-meta mono';
      meta.textContent = d.severity.toUpperCase() + ' \u2022 Ln ' + d.line + ', Col ' + d.col + ' \u2022 ' + d.code;
      main.appendChild(msg);
      main.appendChild(meta);
      main.addEventListener('click', function () { jumpToLine(d.line, d.col); });
      item.appendChild(main);

      if (d.fix) {
        const fixBtn = document.createElement('button');
        fixBtn.type = 'button';
        fixBtn.className = 'prog-btn prog-btn-xs prog-btn-accent';
        fixBtn.textContent = 'Fix';
        fixBtn.title = d.fix.label || 'Apply fix';
        fixBtn.addEventListener('click', function () {
          applySingleFix(d.fix);
        });
        item.appendChild(fixBtn);
      }

      els.problemsList.appendChild(item);
    });
  }

  function applySingleFix(fix) {
    const tab = getActiveTab();
    if (!tab || !fix) return;
    const src = tab.content;
    const next = src.slice(0, fix.from) + fix.replacement + src.slice(fix.to);
    tab.content = next;
    tab.dirty = true;
    els.codeInput.value = next;
    syncEditorFromActiveTab();
    renderTabs();
    setStatus('Applied fix: ' + (fix.label || 'autocorrect'));
  }

  function jumpToLine(line, col) {
    const lines = els.codeInput.value.split('\n');
    const targetLine = Math.max(1, Math.min(lines.length, Number(line) || 1));
    let offset = 0;
    for (let i = 0; i < targetLine - 1; i++) {
      offset += lines[i].length + 1;
    }
    offset += Math.max(0, (Number(col) || 1) - 1);
    els.codeInput.focus();
    els.codeInput.setSelectionRange(offset, offset);
    updateCursorStatus();
  }

  function scheduleAnalyze() {
    if (state.analyzeTimer) clearTimeout(state.analyzeTimer);
    state.analyzeTimer = setTimeout(updateDiagnostics, 180);
  }

  function switchOutputTab(name) {
    state.activeOutputTab = name;
    const tabs = [
      { id: 'preview', btn: els.tabPreview, panel: els.panelPreview },
      { id: 'console', btn: els.tabConsole, panel: els.panelConsole },
      { id: 'problems', btn: els.tabProblems, panel: els.panelProblems }
    ];
    tabs.forEach(function (t) {
      const active = t.id === name;
      t.btn.classList.toggle('is-active', active);
      t.btn.setAttribute('aria-selected', active ? 'true' : 'false');
      t.panel.classList.toggle('is-active', active);
      t.panel.hidden = !active;
    });
  }

  function appendConsole(level, args) {
    const lv = (level === 'error' || level === 'warn' || level === 'info') ? level : 'log';
    const text = Array.isArray(args) ? args.join(' ') : String(args || '');
    state.consoleEntries.push({ level: lv, text: text });
    els.consoleCount.textContent = String(state.consoleEntries.length);

    const row = document.createElement('div');
    row.className = 'prog-console-line is-' + lv;
    row.textContent = '[' + lv.toUpperCase() + '] ' + text;
    els.consoleList.appendChild(row);
    els.consoleList.scrollTop = els.consoleList.scrollHeight;
  }

  function clearConsole() {
    state.consoleEntries = [];
    els.consoleCount.textContent = '0';
    while (els.consoleList.firstChild) els.consoleList.removeChild(els.consoleList.firstChild);
  }

  /* ------------------------------------------------------------------------
     Run / Process & Live Preview
     ------------------------------------------------------------------------ */
  async function buildWorkspaceFilesMap() {
    const map = Object.create(null);
    // Include open tabs (prefer live unsaved buffer contents)
    state.tabs.forEach(function (t) {
      map[t.path] = t.content;
      map[t.name] = t.content;
    });
    // Also read sibling files from VFS if available
    const vfs = getVFS();
    const active = getActiveTab();
    if (vfs && active) {
      const folder = dirName(active.path);
      for (let i = 0; i < state.vfsEntries.length; i++) {
        const entry = state.vfsEntries[i];
        if (!entry || entry.type !== 'file') continue;
        if (dirName(entry.path) !== folder) continue;
        if (Object.prototype.hasOwnProperty.call(map, entry.path)) continue;
        if (/\.(css|js|mjs|html|htm|svg|json)$/i.test(entry.name)) {
          try {
            const res = await vfs.readFile(entry.path);
            if (typeof res.text === 'string') {
              map[entry.path] = res.text;
              map[entry.name] = res.text;
            }
          } catch (_e) { /* skip unreadable */ }
        }
      }
    }
    return map;
  }

  function renderMarkdownPreview(mdText) {
    const blocks = Engine.parseMarkdownBlocks(mdText);
    while (els.richPreview.firstChild) els.richPreview.removeChild(els.richPreview.firstChild);

    blocks.forEach(function (b) {
      if (b.type === 'heading') {
        const tag = 'h' + Math.min(6, Math.max(1, b.level || 1));
        const el = document.createElement(tag);
        el.textContent = b.text;
        els.richPreview.appendChild(el);
      } else if (b.type === 'code') {
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.className = 'mono';
        code.textContent = b.text;
        pre.appendChild(code);
        els.richPreview.appendChild(pre);
      } else if (b.type === 'blockquote') {
        const bq = document.createElement('blockquote');
        bq.textContent = b.text;
        els.richPreview.appendChild(bq);
      } else if (b.type === 'list') {
        const list = document.createElement(b.ordered ? 'ol' : 'ul');
        b.items.forEach(function (itemText) {
          const li = document.createElement('li');
          li.textContent = itemText;
          list.appendChild(li);
        });
        els.richPreview.appendChild(list);
      } else {
        const p = document.createElement('p');
        p.textContent = b.text;
        els.richPreview.appendChild(p);
      }
    });
  }

  function renderJsonPreview(jsonText) {
    while (els.richPreview.firstChild) els.richPreview.removeChild(els.richPreview.firstChild);
    try {
      const parsed = JSON.parse(jsonText);
      const h = document.createElement('h2');
      h.textContent = 'Valid JSON';
      els.richPreview.appendChild(h);
      const pre = document.createElement('pre');
      pre.className = 'mono';
      pre.textContent = JSON.stringify(parsed, null, 2);
      els.richPreview.appendChild(pre);
    } catch (err) {
      const h = document.createElement('h2');
      h.textContent = 'JSON Error';
      els.richPreview.appendChild(h);
      const p = document.createElement('p');
      p.textContent = err && err.message ? err.message : String(err);
      els.richPreview.appendChild(p);
    }
  }

  function loadPreviewDocument(html) {
    state.pendingPreviewHtml = String(html || '');
    state.previewRunSeq += 1;
    els.previewFrame.removeAttribute('srcdoc');
    els.previewFrame.src = 'preview.html?run=' + state.previewRunSeq;
  }

  async function runActiveFile() {
    const tab = getActiveTab();
    if (!tab) return;
    clearConsole();

    const langId = tab.langId;
    if (langId === 'md') {
      els.previewFrame.hidden = true;
      els.richPreview.hidden = false;
      renderMarkdownPreview(tab.content);
      switchOutputTab('preview');
      setStatus('Rendered Markdown preview');
      return;
    }

    if (langId === 'json') {
      els.previewFrame.hidden = true;
      els.richPreview.hidden = false;
      renderJsonPreview(tab.content);
      switchOutputTab('preview');
      setStatus('Validated JSON');
      return;
    }

    if (langId === 'js' || langId === 'jsx') {
      els.previewFrame.hidden = false;
      els.richPreview.hidden = true;
      loadPreviewDocument(Engine.buildJsRunnerDocument(tab.content));
      switchOutputTab('console');
      setStatus('Running ' + tab.name + '...');
      return;
    }

    // HTML / SVG / CSS preview
    const workspaceFiles = await buildWorkspaceFilesMap();
    els.previewFrame.hidden = false;
    els.richPreview.hidden = true;
    loadPreviewDocument(Engine.buildPreviewDocument({ filename: tab.name, content: tab.content }, workspaceFiles));
    switchOutputTab('preview');
    if (langId === 'css' || langId === 'scss') {
      const stats = Engine.extractCssStats(tab.content);
      appendConsole('info', 'CSS processed: ' + stats.rules + ' rule(s), ' + stats.colors.length + ' unique color(s).');
    }
    setStatus('Preview updated for ' + tab.name);
  }

  /* ------------------------------------------------------------------------
     Transform Actions (Autocorrect, Format, Minify, Download)
     ------------------------------------------------------------------------ */
  function runAutocorrect() {
    const tab = getActiveTab();
    if (!tab) return;
    const res = Engine.autocorrectCode(tab.content, tab.langId);
    if (res.appliedCount === 0) {
      setStatus('No autocorrect changes needed.');
      return;
    }
    tab.content = res.code;
    tab.dirty = true;
    els.codeInput.value = res.code;
    syncEditorFromActiveTab();
    renderTabs();
    appendConsole('info', 'Autocorrect applied ' + res.appliedCount + ' fix(es):');
    res.fixes.slice(0, 12).forEach(function (f) {
      appendConsole('info', '  Ln ' + f.line + ': ' + f.before + ' -> ' + f.after + ' (' + f.reason + ')');
    });
    setStatus('Autocorrected ' + res.appliedCount + ' issue(s)');
  }

  function runFormat() {
    const tab = getActiveTab();
    if (!tab) return;
    const formatted = Engine.formatCode(tab.content, tab.langId);
    if (formatted !== tab.content) {
      tab.content = formatted;
      tab.dirty = true;
      els.codeInput.value = formatted;
      syncEditorFromActiveTab();
      renderTabs();
    }
    setStatus('Formatted ' + tab.name);
  }

  function runMinify() {
    const tab = getActiveTab();
    if (!tab) return;
    try {
      const minified = Engine.minifyCode(tab.content, tab.langId);
      tab.content = minified;
      tab.dirty = true;
      els.codeInput.value = minified;
      syncEditorFromActiveTab();
      renderTabs();
      setStatus('Minified ' + tab.name + ' (' + minified.length + ' bytes)');
    } catch (err) {
      setStatus('Minify failed: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  function downloadActiveFile() {
    const tab = getActiveTab();
    if (!tab) return;
    const lang = Engine.getLanguageById(tab.langId);
    const blob = new Blob([tab.content], { type: lang.mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tab.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    setStatus('Downloaded ' + tab.name);
  }

  /* ------------------------------------------------------------------------
     Virtual /data/ Filesystem (RCVirtualFiles) Integration
     ------------------------------------------------------------------------ */
  async function ensureProjectsFolder() {
    const vfs = getVFS();
    if (!vfs) return;
    state.projectsRoot = getProjectsRoot();
    if (els.fsRootLabel) els.fsRootLabel.textContent = state.projectsRoot;
    try {
      const entry = await vfs.getEntry(state.projectsRoot);
      if (!entry) {
        await vfs.createFolder(state.projectsRoot);
      }
    } catch (_e) { /* folder may already exist or user is read-only */ }
  }

  async function refreshFileTree() {
    const vfs = getVFS();
    if (!vfs || typeof vfs.listAll !== 'function') {
      renderFileTree([]);
      return;
    }
    try {
      state.projectsRoot = getProjectsRoot();
      if (els.fsRootLabel) els.fsRootLabel.textContent = state.projectsRoot;
      const all = await vfs.listAll();
      state.vfsEntries = Array.isArray(all) ? all : [];
      renderFileTree(state.vfsEntries);
    } catch (err) {
      setStatus('Files list error: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  function renderFileTree(entries) {
    if (!els.fileTree) return;
    while (els.fileTree.firstChild) els.fileTree.removeChild(els.fileTree.firstChild);

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = (entries || []).filter(function (e) {
      if (!e || !e.path || e.path === '/data') return false;
      if (query) {
        return e.path.toLowerCase().includes(query) || String(e.name || '').toLowerCase().includes(query);
      }
      return true;
    }).sort(function (a, b) {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return String(a.path).localeCompare(String(b.path));
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'prog-tree-empty';
      empty.textContent = query ? 'No matching files.' : 'No saved files yet. Click Save or Templates.';
      els.fileTree.appendChild(empty);
      return;
    }

    filtered.forEach(function (entry) {
      const isDir = entry.type === 'folder';
      const iconInfo = fileIconInfo(entry.name, isDir);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prog-tree-item' + (entry.path === state.selectedTreePath ? ' is-selected' : '');
      btn.setAttribute('role', 'treeitem');
      btn.title = entry.path;

      const rel = entry.path.replace(/^\/data\//, '');
      const depth = Math.max(0, rel.split('/').length - 1);
      btn.style.paddingLeft = (8 + depth * 12) + 'px';

      const badge = document.createElement('span');
      badge.className = 'prog-tree-icon mono ' + iconInfo.cls;
      badge.textContent = iconInfo.label;
      btn.appendChild(badge);

      const name = document.createElement('span');
      name.className = 'prog-tree-name';
      name.textContent = entry.name || baseName(entry.path);
      btn.appendChild(name);

      if (entry.defaultLocked || entry.adminLock) {
        const lock = document.createElement('span');
        lock.className = 'prog-tree-lock';
        lock.textContent = 'LOCK';
        lock.title = entry.defaultLocked ? 'Default always-locked item' : 'Locked by org admin';
        btn.appendChild(lock);
      }

      btn.addEventListener('click', function () {
        state.selectedTreePath = entry.path;
        state.selectedTreeMeta = entry;
        syncTreeActionButtons();
        renderFileTree(state.vfsEntries);
        if (!isDir) {
          openFileFromVfs(entry.path);
        }
      });

      els.fileTree.appendChild(btn);
    });
  }

  function syncTreeActionButtons() {
    const meta = state.selectedTreeMeta;
    const locked = Boolean(meta && (meta.defaultLocked || meta.adminLock));
    els.renameBtn.disabled = !meta || locked;
    els.deleteBtn.disabled = !meta || locked;
  }

  async function openFileFromVfs(filePath) {
    const vfs = getVFS();
    if (!vfs) {
      setStatus('Virtual filesystem unavailable.', true);
      return;
    }
    try {
      const res = await vfs.readFile(filePath);
      if (typeof res.text !== 'string') {
        setStatus('Cannot open binary file in code editor: ' + filePath, true);
        return;
      }
      openOrFocusTab(res.path, res.text, { replaceContent: true, dirty: false, savedToVfs: true });
      setStatus('Opened ' + res.path);
    } catch (err) {
      setStatus('Open failed: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function saveActiveFile(forceSaveAs) {
    const tab = getActiveTab();
    if (!tab) return null;
    const vfs = getVFS();
    if (!vfs || typeof vfs.putFile !== 'function') {
      setStatus('Virtual /data/ filesystem unavailable.', true);
      return null;
    }

    let targetPath = tab.path;
    if (forceSaveAs || !targetPath.startsWith('/data/')) {
      const input = await askPrompt('Save path under /data/ Files system:', targetPath, 'Save File');
      if (!input) return null;
      targetPath = input.trim();
      if (!targetPath.startsWith('/data/')) {
        targetPath = joinPath(state.projectsRoot, targetPath);
      }
    }

    try {
      const norm = vfs.normalizePath(targetPath);
      const lang = Engine.getLanguageById(tab.langId);
      await ensureProjectsFolder();
      await vfs.putFile(norm, tab.content, lang.mimeType || 'text/plain; charset=utf-8');
      const oldPath = tab.path;
      tab.path = norm;
      tab.name = baseName(norm);
      tab.dirty = false;
      tab.savedToVfs = true;
      tab.langId = Engine.detectLanguage(tab.name, tab.content).id;
      if (state.activeTabPath === oldPath) state.activeTabPath = norm;
      syncEditorFromActiveTab();
      renderTabs();
      await refreshFileTree();
      setStatus('Saved to ' + norm);
      return norm;
    } catch (err) {
      setStatus('Save failed: ' + (err && err.message ? err.message : String(err)), true);
      return null;
    }
  }

  async function createNewFile() {
    const baseDir = (state.selectedTreeMeta && state.selectedTreeMeta.type === 'folder')
      ? state.selectedTreePath
      : state.projectsRoot;
    const input = await askPrompt('New file name (e.g. app.js, page.html, style.css):', 'untitled.html', 'New File');
    if (!input) return;
    const clean = input.trim();
    if (!clean) return;
    const targetPath = clean.startsWith('/data/') ? clean : joinPath(baseDir, clean);
    const lang = Engine.detectLanguage(targetPath, '');
    const tmpl = Engine.STARTER_TEMPLATES[lang.id];
    const content = tmpl ? tmpl.content : '';
    openOrFocusTab(targetPath, content, { dirty: true, savedToVfs: false });
    setStatus('Created ' + baseName(targetPath) + ' (click Save to store in /data/)');
  }

  async function createNewFolder() {
    const vfs = getVFS();
    if (!vfs) return;
    const baseDir = (state.selectedTreeMeta && state.selectedTreeMeta.type === 'folder')
      ? state.selectedTreePath
      : state.projectsRoot;
    const input = await askPrompt('New folder name under ' + baseDir + ':', 'my-site', 'New Folder');
    if (!input) return;
    const clean = input.trim();
    if (!clean) return;
    const target = clean.startsWith('/data/') ? clean : joinPath(baseDir, clean);
    try {
      await vfs.createFolder(target);
      await refreshFileTree();
      setStatus('Created folder ' + target);
    } catch (err) {
      setStatus('Create folder failed: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function renameSelected() {
    const vfs = getVFS();
    const meta = state.selectedTreeMeta;
    if (!vfs || !meta) return;
    const nextName = await askPrompt('New name or path:', meta.path, 'Rename Entry');
    if (!nextName || nextName.trim() === meta.path) return;
    const dst = nextName.trim().startsWith('/data/') ? nextName.trim() : joinPath(dirName(meta.path), nextName.trim());
    try {
      await vfs.moveEntry(meta.path, dst);
      const tab = getTab(meta.path);
      if (tab) {
        const oldPath = tab.path;
        tab.path = dst;
        tab.name = baseName(dst);
        if (state.activeTabPath === oldPath) state.activeTabPath = dst;
      }
      state.selectedTreePath = dst;
      syncEditorFromActiveTab();
      renderTabs();
      await refreshFileTree();
      setStatus('Renamed to ' + dst);
    } catch (err) {
      setStatus('Rename failed: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function deleteSelected() {
    const vfs = getVFS();
    const meta = state.selectedTreeMeta;
    if (!vfs || !meta) return;
    const ok = await askConfirm('Delete "' + meta.path + '" from virtual /data/ Files system?', 'Delete Entry');
    if (!ok) return;
    try {
      await vfs.deleteEntry(meta.path);
      closeTab(meta.path);
      state.selectedTreePath = null;
      state.selectedTreeMeta = null;
      syncTreeActionButtons();
      await refreshFileTree();
      setStatus('Deleted ' + meta.path);
    } catch (err) {
      setStatus('Delete failed: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function importDiskFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const baseDir = (state.selectedTreeMeta && state.selectedTreeMeta.type === 'folder')
      ? state.selectedTreePath
      : state.projectsRoot;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const text = await f.text();
        const target = joinPath(baseDir, f.name);
        openOrFocusTab(target, text, { replaceContent: true, dirty: true, savedToVfs: false });
      } catch (err) {
        setStatus('Import failed for ' + f.name + ': ' + (err && err.message ? err.message : String(err)), true);
      }
    }
    setStatus('Imported ' + files.length + ' file(s). Click Save to persist in /data/.');
  }

  function loadTemplate(templateKey) {
    els.templateMenu.hidden = true;
    els.templateBtn.setAttribute('aria-expanded', 'false');

    if (templateKey === 'bundle') {
      const bundle = Engine.getWebProjectBundle();
      bundle.forEach(function (item) {
        const p = makeUniquePath(state.projectsRoot, item.filename);
        openOrFocusTab(p, item.content, { dirty: true, savedToVfs: false });
      });
      const htmlTab = state.tabs.find(function (t) { return t.name.startsWith('index') && t.name.endsWith('.html'); });
      if (htmlTab) {
        state.activeTabPath = htmlTab.path;
        syncEditorFromActiveTab();
        renderTabs();
      }
      runActiveFile();
      setStatus('Loaded HTML + CSS + JS starter project');
      return;
    }

    const tmpl = Engine.STARTER_TEMPLATES[templateKey];
    if (!tmpl) return;
    const p = makeUniquePath(state.projectsRoot, tmpl.filename);
    openOrFocusTab(p, tmpl.content, { dirty: true, savedToVfs: false });
    runActiveFile();
    setStatus('Loaded template: ' + tmpl.label);
  }

  /* ------------------------------------------------------------------------
     Find & Replace
     ------------------------------------------------------------------------ */
  function findNext() {
    const q = els.findInput.value;
    if (!q) return;
    const val = els.codeInput.value;
    const start = els.codeInput.selectionEnd || 0;
    let idx = val.indexOf(q, start);
    if (idx === -1) idx = val.indexOf(q, 0);
    if (idx === -1) {
      setStatus('Not found: ' + q);
      return;
    }
    els.codeInput.focus();
    els.codeInput.setSelectionRange(idx, idx + q.length);
    updateCursorStatus();
  }

  function replaceOne() {
    const q = els.findInput.value;
    if (!q) return;
    const rep = els.replaceInput.value;
    const s = els.codeInput.selectionStart;
    const e = els.codeInput.selectionEnd;
    const selected = els.codeInput.value.slice(s, e);
    if (selected === q) {
      const next = els.codeInput.value.slice(0, s) + rep + els.codeInput.value.slice(e);
      const tab = getActiveTab();
      if (tab) { tab.content = next; tab.dirty = true; }
      els.codeInput.value = next;
      els.codeInput.setSelectionRange(s + rep.length, s + rep.length);
      syncEditorFromActiveTab();
      renderTabs();
    }
    findNext();
  }

  function replaceAll() {
    const q = els.findInput.value;
    if (!q) return;
    const rep = els.replaceInput.value;
    const tab = getActiveTab();
    if (!tab) return;
    const count = tab.content.split(q).length - 1;
    if (count === 0) {
      setStatus('Not found: ' + q);
      return;
    }
    tab.content = tab.content.split(q).join(rep);
    tab.dirty = true;
    els.codeInput.value = tab.content;
    syncEditorFromActiveTab();
    renderTabs();
    setStatus('Replaced ' + count + ' occurrence(s)');
  }

  /* ------------------------------------------------------------------------
     Editor Key Handling (Indent, Auto-close pairs, Live Autocorrect, Shortcuts)
     ------------------------------------------------------------------------ */
  const CLOSE_PAIRS = { '(': ')', '{': '}', '[': ']', '"': '"', "'": "'", '`': '`' };
  const BOUNDARY_KEYS = new Set([' ', 'Enter', ';', '>', ':', '(', ')']);

  function handleEditorKeydown(ev) {
    const isMod = ev.ctrlKey || ev.metaKey;

    if (isMod && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      saveActiveFile(ev.shiftKey);
      return;
    }
    if (isMod && ev.key === 'Enter') {
      ev.preventDefault();
      runActiveFile();
      return;
    }
    if (isMod && ev.shiftKey && ev.key.toLowerCase() === 'f') {
      ev.preventDefault();
      runFormat();
      return;
    }
    if (isMod && !ev.shiftKey && ev.key.toLowerCase() === 'f') {
      ev.preventDefault();
      els.findBar.hidden = false;
      els.findInput.focus();
      return;
    }

    const input = els.codeInput;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const val = input.value;

    // Tab / Shift+Tab indentation
    if (ev.key === 'Tab') {
      ev.preventDefault();
      if (start === end && !ev.shiftKey) {
        const next = val.slice(0, start) + '  ' + val.slice(end);
        applyEditorEdit(next, start + 2, start + 2);
      } else {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const lineEndRaw = val.indexOf('\n', end);
        const lineEnd = lineEndRaw === -1 ? val.length : lineEndRaw;
        const block = val.slice(lineStart, lineEnd);
        const lines = block.split('\n');
        let delta = 0;
        const updated = lines.map(function (ln, idx) {
          if (ev.shiftKey) {
            if (ln.startsWith('  ')) { if (idx === 0) delta = -2; return ln.slice(2); }
            if (ln.startsWith('\t') || ln.startsWith(' ')) { if (idx === 0) delta = -1; return ln.slice(1); }
            return ln;
          }
          if (idx === 0) delta = 2;
          return '  ' + ln;
        }).join('\n');
        const next = val.slice(0, lineStart) + updated + val.slice(lineEnd);
        applyEditorEdit(next, Math.max(lineStart, start + delta), lineStart + updated.length);
      }
      return;
    }

    // Live autocorrect on word boundary
    if (els.liveAutocorrect.checked && BOUNDARY_KEYS.has(ev.key) && start === end) {
      const tab = getActiveTab();
      if (tab) {
        const res = Engine.autocorrectAtCursor(val, start, tab.langId);
        if (res.changed) {
          applyEditorEdit(res.code, res.cursorOffset, res.cursorOffset);
          setStatus('Autocorrected "' + res.before + '" -> "' + res.after + '"');
        }
      }
    }

    // Enter auto-indent
    if (ev.key === 'Enter' && start === end) {
      ev.preventDefault();
      const curVal = input.value;
      const curPos = input.selectionStart;
      const lineStart = curVal.lastIndexOf('\n', curPos - 1) + 1;
      const curLine = curVal.slice(lineStart, curPos);
      const indentMatch = /^\s*/.exec(curLine);
      let indent = indentMatch ? indentMatch[0] : '';
      if (/[{([]\s*$/.test(curLine)) indent += '  ';
      const next = curVal.slice(0, curPos) + '\n' + indent + curVal.slice(curPos);
      applyEditorEdit(next, curPos + 1 + indent.length, curPos + 1 + indent.length);
      return;
    }

    // Auto-close brackets & quotes
    if (Object.prototype.hasOwnProperty.call(CLOSE_PAIRS, ev.key) && !isMod && !ev.altKey && start === end) {
      const closer = CLOSE_PAIRS[ev.key];
      const nextChar = val[start] || '';
      if ((ev.key === '"' || ev.key === "'" || ev.key === '`') && nextChar === ev.key) {
        ev.preventDefault();
        input.setSelectionRange(start + 1, start + 1);
        return;
      }
      if (!/[a-zA-Z0-9_$]/.test(nextChar)) {
        ev.preventDefault();
        const next = val.slice(0, start) + ev.key + closer + val.slice(start);
        applyEditorEdit(next, start + 1, start + 1);
      }
    }
  }

  function applyEditorEdit(nextValue, selStart, selEnd) {
    const tab = getActiveTab();
    els.codeInput.value = nextValue;
    els.codeInput.setSelectionRange(selStart, selEnd);
    if (tab) {
      tab.content = nextValue;
      tab.dirty = true;
      els.pathBadge.textContent = tab.path + ' *';
    }
    renderHighlight();
    renderTabs();
    scheduleAnalyze();
    updateCursorStatus();
  }

  /* ------------------------------------------------------------------------
     Event Binding & Initialization
     ------------------------------------------------------------------------ */
  function bindEvents() {
    els.codeInput.addEventListener('input', function () {
      const tab = getActiveTab();
      if (tab) {
        tab.content = els.codeInput.value;
        tab.dirty = true;
        els.pathBadge.textContent = tab.path + ' *';
        renderTabs();
      }
      renderHighlight();
      scheduleAnalyze();
      updateCursorStatus();
    });

    els.codeInput.addEventListener('scroll', syncScroll);
    els.codeInput.addEventListener('click', updateCursorStatus);
    els.codeInput.addEventListener('keyup', updateCursorStatus);
    els.codeInput.addEventListener('keydown', handleEditorKeydown);

    els.langSelect.addEventListener('change', function () {
      const tab = getActiveTab();
      if (!tab) return;
      tab.langId = els.langSelect.value;
      renderHighlight();
      updateDiagnostics();
    });

    els.toggleSidebarBtn.addEventListener('click', function () {
      if (window.matchMedia && window.matchMedia('(max-width: 900px)').matches) {
        els.workspace.classList.toggle('is-mobile-sidebar-open');
      } else {
        state.sidebarCollapsed = !state.sidebarCollapsed;
        els.workspace.classList.toggle('is-sidebar-collapsed', state.sidebarCollapsed);
      }
    });

    els.newFileBtn.addEventListener('click', createNewFile);
    els.newFolderBtn.addEventListener('click', createNewFolder);
    els.saveBtn.addEventListener('click', function () { saveActiveFile(false); });
    els.saveAsBtn.addEventListener('click', function () { saveActiveFile(true); });
    els.autocorrectBtn.addEventListener('click', runAutocorrect);
    els.formatBtn.addEventListener('click', runFormat);
    els.minifyBtn.addEventListener('click', runMinify);
    els.runBtn.addEventListener('click', runActiveFile);
    els.downloadBtn.addEventListener('click', downloadActiveFile);
    els.sidebarRefreshBtn.addEventListener('click', refreshFileTree);
    els.renameBtn.addEventListener('click', renameSelected);
    els.deleteBtn.addEventListener('click', deleteSelected);

    els.templateBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      const willShow = els.templateMenu.hidden;
      els.templateMenu.hidden = !willShow;
      els.templateBtn.setAttribute('aria-expanded', willShow ? 'true' : 'false');
    });

    document.addEventListener('click', function () {
      if (!els.templateMenu.hidden) {
        els.templateMenu.hidden = true;
        els.templateBtn.setAttribute('aria-expanded', 'false');
      }
    });

    els.templateMenu.querySelectorAll('[data-template]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        loadTemplate(btn.getAttribute('data-template'));
      });
    });

    els.importBtn.addEventListener('click', function () { els.fileInput.click(); });
    els.fileInput.addEventListener('change', function () {
      importDiskFiles(els.fileInput.files);
      els.fileInput.value = '';
    });

    els.fileSearch.addEventListener('input', function () {
      state.searchQuery = els.fileSearch.value;
      renderFileTree(state.vfsEntries);
    });

    // Drag & drop import on sidebar
    ['dragenter', 'dragover'].forEach(function (type) {
      els.sidebar.addEventListener(type, function (ev) {
        ev.preventDefault();
        els.sidebar.classList.add('is-dragover');
        els.dropBanner.hidden = false;
      });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      els.sidebar.addEventListener(type, function (ev) {
        ev.preventDefault();
        els.sidebar.classList.remove('is-dragover');
        els.dropBanner.hidden = true;
      });
    });
    els.sidebar.addEventListener('drop', function (ev) {
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
        importDiskFiles(ev.dataTransfer.files);
      }
    });

    // Find & replace
    els.findToggleBtn.addEventListener('click', function () {
      els.findBar.hidden = !els.findBar.hidden;
      if (!els.findBar.hidden) els.findInput.focus();
    });
    els.findCloseBtn.addEventListener('click', function () { els.findBar.hidden = true; });
    els.findNextBtn.addEventListener('click', findNext);
    els.replaceBtn.addEventListener('click', replaceOne);
    els.replaceAllBtn.addEventListener('click', replaceAll);
    els.findInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); findNext(); }
      if (ev.key === 'Escape') { els.findBar.hidden = true; }
    });

    // Output tabs
    els.tabPreview.addEventListener('click', function () { switchOutputTab('preview'); });
    els.tabConsole.addEventListener('click', function () { switchOutputTab('console'); });
    els.tabProblems.addEventListener('click', function () { switchOutputTab('problems'); });
    els.clearConsoleBtn.addEventListener('click', clearConsole);

    // Messages from sandboxed preview iframe and parent hub
    window.addEventListener('message', function (ev) {
      const data = ev && ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'carnsi:prog-ready' && ev.source === els.previewFrame.contentWindow) {
        if (state.pendingPreviewHtml !== null && els.previewFrame.contentWindow) {
          const htmlToRun = state.pendingPreviewHtml;
          state.pendingPreviewHtml = null;
          els.previewFrame.contentWindow.postMessage({ type: 'carnsi:prog-render', html: htmlToRun }, '*');
        }
        return;
      }
      if (data.type === 'carnsi:prog-console' && ev.source === els.previewFrame.contentWindow) {
        appendConsole(data.level, data.args);
        return;
      }
      if (data.type === 'carnsi:programming-open-file' && typeof data.path === 'string') {
        const isOpaqueOrigin = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
        if (ev.source !== window.parent || (!isOpaqueOrigin && ev.origin !== window.location.origin)) return;
        openFileFromVfs(data.path);
      }
    });
  }

  function exposeController() {
    window.__programmingController = {
      getState: function () {
        const active = getActiveTab();
        return {
          projectsRoot: state.projectsRoot,
          activePath: active ? active.path : null,
          activeLanguage: active ? active.langId : null,
          openTabs: state.tabs.map(function (t) {
            return { path: t.path, name: t.name, langId: t.langId, dirty: t.dirty, savedToVfs: t.savedToVfs };
          }),
          diagnosticsCount: state.diagnostics.length,
          consoleCount: state.consoleEntries.length
        };
      },
      openFile: function (filePath) {
        return openFileFromVfs(filePath);
      },
      saveFile: function (targetPath, content) {
        if (typeof targetPath === 'string' && typeof content === 'string') {
          openOrFocusTab(targetPath, content, { replaceContent: true, dirty: true });
        }
        return saveActiveFile(false);
      },
      autocorrect: function () {
        runAutocorrect();
        return { activePath: state.activeTabPath, diagnostics: state.diagnostics };
      },
      format: function () {
        runFormat();
        return { activePath: state.activeTabPath };
      },
      run: function () {
        return runActiveFile();
      }
    };
  }

  async function init() {
    bindEvents();
    exposeController();

    const vfs = getVFS();
    if (vfs && typeof vfs.subscribe === 'function') {
      vfs.subscribe(function () { refreshFileTree(); });
    }

    await ensureProjectsFolder();
    await refreshFileTree();

    // Check URL query param ?file=/data/...
    const params = new URLSearchParams(window.location.search || '');
    const requestedFile = params.get('file');
    if (requestedFile && requestedFile.startsWith('/data/')) {
      await openFileFromVfs(requestedFile);
      runActiveFile();
      return;
    }

    // Default starter HTML + CSS + JS workspace
    const bundle = Engine.getWebProjectBundle();
    bundle.forEach(function (item) {
      openOrFocusTab(joinPath(state.projectsRoot, item.filename), item.content, { dirty: false, savedToVfs: false });
    });
    const htmlTab = state.tabs[0];
    if (htmlTab) {
      state.activeTabPath = htmlTab.path;
      syncEditorFromActiveTab();
      renderTabs();
    }
    runActiveFile();
  }

  init();
})();
