/* ============================================================
   app.js — Agent Context & WebMCP Studio workspace controller
   - Persists drafts under rc_agent_studio_v1 via window.RCSecureStore
     (falls back strictly to in-memory Map in guest/standalone mode).
   - Pure-DOM safe Markdown preview (textContent only, never innerHTML).
   - Optional read-only RiApp hook (memory.snapshot, write: false).
   - Zero raw HTML injection, zero external requests.
   UMD: exposes helpers via window.AgentStudioApp / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AgentStudioApp = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_KEY = 'rc_agent_studio_v1';
  var SCHEMA_VERSION = 1;
  var MAX_STORAGE_BYTES = 512 * 1024;
  var MAX_UNDO_DEPTH = 40;

  // ============================================================
  // SAFE STORAGE BRIDGE (RCSecureStore -> in-memory fallback)
  // ============================================================
  function resolveSecureStore(winObj) {
    var win = winObj !== undefined ? winObj : (typeof window !== 'undefined' ? window : null);
    if (!win) return null;
    try {
      if (win.RCSecureStore && win.RCSecureStore.localStorage) {
        return win.RCSecureStore;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (win.parent && win.parent !== win && win.parent.RCSecureStore && win.parent.RCSecureStore.localStorage) {
        return win.parent.RCSecureStore;
      }
    } catch (_e) { /* cross-origin or sandboxed parent */ }
    return null;
  }

  function utf8ByteLength(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str || '')).length;
    }
    return String(str || '').length;
  }

  function createStorageAdapter(winObj) {
    var memory = new Map();

    function getActiveBackend() {
      var store = resolveSecureStore(winObj);
      if (store && store.localStorage && typeof store.localStorage.getItem === 'function' && typeof store.localStorage.setItem === 'function') {
        try {
          var unlocked = typeof store.isUnlocked === 'function' ? store.isUnlocked() : true;
          if (unlocked) {
            return { persistent: true, api: store.localStorage };
          }
        } catch (_e) {
          return { persistent: false, api: null };
        }
      }
      return { persistent: false, api: null };
    }

    function readRaw() {
      var backend = getActiveBackend();
      if (backend.persistent) {
        try {
          var val = backend.api.getItem(STORAGE_KEY);
          if (typeof val === 'string') return val;
        } catch (_e) { /* fallback to memory */ }
      }
      return memory.has(STORAGE_KEY) ? memory.get(STORAGE_KEY) : null;
    }

    function writeRaw(jsonStr) {
      var bytes = utf8ByteLength(jsonStr);
      if (bytes > MAX_STORAGE_BYTES) {
        return { ok: false, bytes: bytes, error: 'Workspace exceeds 512 KB storage limit (' + Math.ceil(bytes / 1024) + ' KB).' };
      }
      var backend = getActiveBackend();
      if (backend.persistent) {
        try {
          backend.api.setItem(STORAGE_KEY, jsonStr);
          memory.set(STORAGE_KEY, jsonStr);
          return { ok: true, bytes: bytes, persistent: true };
        } catch (err) {
          memory.set(STORAGE_KEY, jsonStr);
          return { ok: true, bytes: bytes, persistent: false, warning: err && err.message ? err.message : 'Stored in memory only.' };
        }
      }
      memory.set(STORAGE_KEY, jsonStr);
      return { ok: true, bytes: bytes, persistent: false };
    }

    function clear() {
      memory.delete(STORAGE_KEY);
      var backend = getActiveBackend();
      if (backend.persistent && typeof backend.api.removeItem === 'function') {
        try { backend.api.removeItem(STORAGE_KEY); } catch (_e) { /* ignore */ }
      }
    }

    function isPersistent() {
      return getActiveBackend().persistent;
    }

    return {
      key: STORAGE_KEY,
      maxBytes: MAX_STORAGE_BYTES,
      readRaw: readRaw,
      writeRaw: writeRaw,
      clear: clear,
      isPersistent: isPersistent
    };
  }

  // ============================================================
  // SAFE PURE-DOM MARKDOWN RENDERER (zero innerHTML)
  // ============================================================
  function isSafeMarkdownUrl(url) {
    if (!url || typeof url !== 'string') return false;
    var trimmed = url.trim();
    if (!trimmed) return false;
    // Reject control chars, dangerous schemes, and protocol-relative // URLs; allow http(s) and relative paths.
    if (/[\x00-\x1F]/.test(trimmed)) return false;
    if (/^\/\//.test(trimmed)) return false;
    if (/^(?:javascript|vbscript|data|file):/i.test(trimmed)) return false;
    if (/^https?:\/\//i.test(trimmed)) return true;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
    return true;
  }

  function appendInlineNodes(doc, parent, text) {
    var src = String(text == null ? '' : text);
    var re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(\[([^\]]+)\]\(([^)]+)\))/g;
    var lastIdx = 0;
    var match;

    while ((match = re.exec(src)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(doc.createTextNode(src.slice(lastIdx, match.index)));
      }
      if (match[1]) {
        var code = doc.createElement('code');
        code.textContent = match[1].slice(1, -1);
        parent.appendChild(code);
      } else if (match[2]) {
        var strong = doc.createElement('strong');
        strong.textContent = match[2].slice(2, -2);
        parent.appendChild(strong);
      } else if (match[3]) {
        var em = doc.createElement('em');
        em.textContent = match[3].slice(1, -1);
        parent.appendChild(em);
      } else if (match[4]) {
        var label = match[5];
        var href = match[6].trim();
        if (isSafeMarkdownUrl(href)) {
          var a = doc.createElement('a');
          a.textContent = label;
          a.setAttribute('href', href);
          if (/^https?:\/\//i.test(href)) {
            a.setAttribute('rel', 'noopener noreferrer');
            a.setAttribute('target', '_blank');
          }
          parent.appendChild(a);
        } else {
          var blocked = doc.createElement('code');
          blocked.textContent = '[blocked-link: ' + label + ']';
          parent.appendChild(blocked);
        }
      }
      lastIdx = re.lastIndex;
    }

    if (lastIdx < src.length) {
      parent.appendChild(doc.createTextNode(src.slice(lastIdx)));
    }
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function renderSafeMarkdown(container, rawText, options) {
    var doc = (options && options.document) || (typeof document !== 'undefined' ? document : null);
    if (!doc || !container) return;
    clearNode(container);

    var opts = options || {};
    var text = String(rawText == null ? '' : rawText).replace(/\r\n/g, '\n');

    // Render JSON format nicely as escaped <pre><code>
    if (opts.format === 'mcp-json') {
      var jPre = doc.createElement('pre');
      var jCode = doc.createElement('code');
      try {
        jCode.textContent = JSON.stringify(JSON.parse(text), null, 2);
      } catch (_e) {
        jCode.textContent = text;
      }
      jPre.appendChild(jCode);
      container.appendChild(jPre);
      return;
    }

    var body = text;
    if (opts.frontmatter && opts.frontmatter.hasFrontmatter) {
      var fmBox = doc.createElement('div');
      fmBox.className = 'preview-fm-box';
      var fmTitle = doc.createElement('div');
      fmTitle.className = 'preview-fm-title';
      fmTitle.textContent = 'YAML Frontmatter';
      fmBox.appendChild(fmTitle);

      var data = opts.frontmatter.data || {};
      var keys = Object.keys(data);
      if (keys.length === 0) {
        var emptyP = doc.createElement('div');
        emptyP.textContent = opts.frontmatter.errors && opts.frontmatter.errors.length > 0
          ? 'Frontmatter has parse errors.'
          : '(empty frontmatter)';
        fmBox.appendChild(emptyP);
      } else {
        keys.forEach(function (k) {
          var row = doc.createElement('div');
          var keyEl = doc.createElement('strong');
          keyEl.textContent = k + ': ';
          row.appendChild(keyEl);
          var valStr = Array.isArray(data[k]) ? data[k].join(', ') : (typeof data[k] === 'object' && data[k] !== null ? JSON.stringify(data[k]) : String(data[k]));
          row.appendChild(doc.createTextNode(valStr));
          fmBox.appendChild(row);
        });
      }
      container.appendChild(fmBox);
      body = opts.frontmatter.body || '';
    }

    var lines = body.split('\n');
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Fenced code block
      var fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
      if (fenceMatch) {
        var fenceToken = fenceMatch[1][0];
        var fenceLen = fenceMatch[1].length;
        var codeLines = [];
        i++;
        while (i < lines.length) {
          var closeLine = lines[i].trim();
          if (closeLine[0] === fenceToken && new RegExp('^' + fenceToken + '{' + fenceLen + ',}\\s*$').test(closeLine)) {
            i++;
            break;
          }
          codeLines.push(lines[i]);
          i++;
        }
        var pre = doc.createElement('pre');
        var codeEl = doc.createElement('code');
        codeEl.textContent = codeLines.join('\n');
        pre.appendChild(codeEl);
        container.appendChild(pre);
        continue;
      }

      // ATX Heading
      var hMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (hMatch) {
        var level = hMatch[1].length;
        var hEl = doc.createElement('h' + level);
        appendInlineNodes(doc, hEl, hMatch[2].replace(/\s+#+$/, ''));
        container.appendChild(hEl);
        i++;
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(trimmed)) {
        var bqLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        var bq = doc.createElement('blockquote');
        appendInlineNodes(doc, bq, bqLines.join(' '));
        container.appendChild(bq);
        continue;
      }

      // Markdown table
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())) {
        var table = doc.createElement('table');
        var thead = doc.createElement('thead');
        var headRow = doc.createElement('tr');
        var splitCells = function (rowStr) {
          return rowStr.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
        };
        splitCells(trimmed).forEach(function (cell) {
          var th = doc.createElement('th');
          appendInlineNodes(doc, th, cell);
          headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);
        i += 2;
        var tbody = doc.createElement('tbody');
        while (i < lines.length && lines[i].trim().indexOf('|') !== -1 && lines[i].trim() !== '') {
          var tr = doc.createElement('tr');
          splitCells(lines[i]).forEach(function (cell) {
            var td = doc.createElement('td');
            appendInlineNodes(doc, td, cell);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        container.appendChild(table);
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(trimmed)) {
        var ul = doc.createElement('ul');
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          var li = doc.createElement('li');
          appendInlineNodes(doc, li, lines[i].trim().replace(/^[-*+]\s+/, ''));
          ul.appendChild(li);
          i++;
        }
        container.appendChild(ul);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        var ol = doc.createElement('ol');
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          var oli = doc.createElement('li');
          appendInlineNodes(doc, oli, lines[i].trim().replace(/^\d+\.\s+/, ''));
          ol.appendChild(oli);
          i++;
        }
        container.appendChild(ol);
        continue;
      }

      // Paragraph
      var pLines = [];
      while (i < lines.length) {
        var cur = lines[i].trim();
        if (!cur || /^(#{1,6})\s+/.test(lines[i]) || /^(`{3,}|~{3,})/.test(cur) || /^>\s?/.test(cur) || /^[-*+]\s+/.test(cur) || /^\d+\.\s+/.test(cur)) {
          break;
        }
        pLines.push(cur);
        i++;
      }
      var p = doc.createElement('p');
      appendInlineNodes(doc, p, pLines.join(' '));
      container.appendChild(p);
    }
  }

  // ============================================================
  // BROWSER BOOTSTRAP
  // ============================================================
  function initBrowserApp() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (!document.getElementById('source-editor')) return;

    var Templates = window.AgentStudioTemplates;
    var SchemaLint = window.SchemaLint;
    var TokenEstimate = window.TokenEstimate;
    var WebMcpSim = window.WebMcpSim;
    var BuiltinAi = window.BuiltinAiAdapter;
    var RepoScanner = window.RepoScanner;
    var Exporters = window.AgentStudioExporters;

    var storage = createStorageAdapter(window);

    // DOM refs
    var el = function (id) { return document.getElementById(id); };
    var alertBanner = el('alert-banner');
    var alertBannerText = el('alert-banner-text');
    var storageUsageText = el('storage-usage-text');

    var draftSelect = el('draft-select');
    var formatSelect = el('format-select');
    var editor = el('source-editor');
    var saveStatus = el('save-status');

    var budgetBadge = el('budget-badge');
    var budgetTokens = el('budget-tokens');
    var budgetMeta = el('budget-meta');
    var budgetFill = el('budget-fill');
    var budgetBar = el('budget-progressbar');
    var budgetSections = el('budget-sections-panel');
    var btnToggleSections = el('btn-toggle-sections');
    var lintScoreBadge = el('lint-score-badge');
    var issueCountBadge = el('issue-count-badge');
    var lintIssuesList = el('lint-issues-list');
    var safePreview = el('safe-preview');

    var aiBadge = el('ai-availability-badge');
    var aiDetail = el('ai-availability-detail');
    var aiProgress = el('ai-progress');
    var aiOutputWrap = el('ai-output-wrap');
    var aiOutputSource = el('ai-output-source');
    var aiOutput = el('ai-output');
    var btnAiApply = el('btn-ai-apply');

    var toolListEl = el('webmcp-tool-list');
    var tabCountTools = el('tab-count-tools');
    var toolForm = el('webmcp-tool-form');
    var toolNameInput = el('tool-name-input');
    var toolDescInput = el('tool-desc-input');
    var toolPresetSelect = el('tool-preset-select');
    var toolSchemaInput = el('tool-schema-input');
    var btnToolUnregister = el('btn-tool-unregister-live');
    var simArgsInput = el('sim-args-input');
    var simStatusBadge = el('webmcp-sim-status');
    var simLatency = el('sim-latency');
    var simResultOutput = el('sim-result-output');
    var snippetOutput = el('webmcp-snippet-output');

    var repoPickerNotice = el('repo-picker-notice');
    var repoDropzone = el('repo-dropzone');
    var repoDirInput = el('repo-dir-input');
    var repoFilesInput = el('repo-files-input');
    var repoBtnClear = el('btn-repo-clear');
    var repoResults = el('repo-results');
    var repoResultsBackdrop = el('repo-results-backdrop');
    var repoResultsTitle = el('repo-results-title');
    var btnRepoModalClose = el('btn-repo-modal-close');
    var repoResultsOpen = false;
    var renameModalBackdrop = el('rename-modal-backdrop');
    var renameModalForm = el('rename-modal-form');
    var renameModalInput = el('rename-modal-input');
    var btnRenameModalClose = el('btn-rename-modal-close');
    var btnRenameCancel = el('btn-rename-cancel');
    var renameModalOpen = false;
    var repoKpiGrid = el('repo-kpi-grid');
    var repoFilesStatus = el('repo-files-status');
    var repoDirsList = el('repo-dirs-list');
    var repoIssuesList = el('repo-issues-list');

    // State
    var state = loadInitialState();
    var undoStacks = new Map();
    var activeSevFilter = 'all';
    var activeSnippetFmt = 'js';
    var lastLintResult = null;
    var lastAiDraftText = '';
    var selectedToolName = null;
    var currentAudit = null; // Strictly in-memory; NEVER persisted

    var registry = WebMcpSim.createToolRegistry(
      (state.webmcpTools && state.webmcpTools.length > 0)
        ? state.webmcpTools
        : Templates.DEFAULT_WEBMCP_TOOLS
    );

    function makeDefaultState() {
      var skillTmpl = Templates.getTemplate('skill');
      var agentsTmpl = Templates.getTemplate('agents');
      var now = new Date().toISOString();
      return {
        version: SCHEMA_VERSION,
        lastEdited: now,
        activeDraftId: 'draft-skill-1',
        drafts: [
          { id: 'draft-skill-1', title: 'SKILL.md', format: 'skill', content: skillTmpl.content, updatedAt: now },
          { id: 'draft-agents-1', title: 'AGENTS.md', format: 'agents', content: agentsTmpl.content, updatedAt: now }
        ],
        webmcpTools: JSON.parse(JSON.stringify(Templates.DEFAULT_WEBMCP_TOOLS))
      };
    }

    function loadInitialState() {
      var raw = storage.readRaw();
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.version === SCHEMA_VERSION && Array.isArray(parsed.drafts)) {
            return parsed;
          }
        } catch (_e) { /* fall back to default */ }
      }
      return makeDefaultState();
    }

    function persistState() {
      state.lastEdited = new Date().toISOString();
      state.webmcpTools = registry.listTools();
      var serialized = JSON.stringify(state);
      var res = storage.writeRaw(serialized);
      var kb = (res.bytes / 1024).toFixed(1);
      storageUsageText.textContent = kb + ' KB / 512 KB';

      if (saveStatus) {
        if (storage.isPersistent()) {
          saveStatus.textContent = res.ok ? 'Saved (encrypted)' : 'Limit reached';
        } else {
          saveStatus.textContent = res.ok ? 'In-memory' : 'Limit reached';
        }
      }

      if (!res.ok) {
        showAlert(res.error, 'error');
      }
    }

    function showAlert(msg, kind) {
      alertBannerText.textContent = msg;
      alertBanner.className = 'alert-banner' + (kind === 'error' ? ' alert-error' : (kind === 'success' ? ' alert-success' : ''));
      alertBanner.classList.remove('hidden');
    }

    function getActiveDraft() {
      for (var i = 0; i < state.drafts.length; i++) {
        if (state.drafts[i].id === state.activeDraftId) return state.drafts[i];
      }
      return state.drafts[0] || null;
    }

    function pushUndo(draftId, content) {
      if (!undoStacks.has(draftId)) undoStacks.set(draftId, []);
      var stack = undoStacks.get(draftId);
      if (stack.length > 0 && stack[stack.length - 1] === content) return;
      stack.push(content);
      if (stack.length > MAX_UNDO_DEPTH) stack.shift();
    }

    function renderDraftSelect() {
      clearNode(draftSelect);
      if (state.drafts.length === 0) {
        var emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = 'No drafts';
        emptyOpt.selected = true;
        emptyOpt.disabled = true;
        draftSelect.appendChild(emptyOpt);
        draftSelect.disabled = true;
        return;
      }
      draftSelect.disabled = false;
      state.drafts.forEach(function (d) {
        var opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = d.title + ' (' + d.format + ')';
        if (d.id === state.activeDraftId) opt.selected = true;
        draftSelect.appendChild(opt);
      });
    }

    function setDraftControlsEnabled(enabled) {
      ['btn-rename-draft', 'btn-delete-draft', 'btn-load-template', 'btn-undo', 'btn-autofix', 'btn-copy-doc', 'btn-download-doc'].forEach(function (id) {
        var btn = el(id);
        if (btn) btn.disabled = !enabled;
      });
    }

    function syncEditorFromDraft() {
      var d = getActiveDraft();
      if (!d) {
        state.activeDraftId = null;
        editor.value = '';
        editor.disabled = true;
        editor.placeholder = 'No drafts. Click + to create a new draft.';
        setDraftControlsEnabled(false);
        renderDraftSelect();
        lastLintResult = null;
        budgetTokens.textContent = '0 tokens';
        budgetMeta.textContent = '0 lines · 0 words · 0 chars';
        budgetBadge.textContent = 'Optimal';
        budgetBadge.className = 'badge badge-green';
        budgetFill.style.width = '0%';
        budgetFill.className = 'budget-fill budget-fill-green';
        budgetBar.setAttribute('aria-valuenow', '0');
        clearNode(budgetSections);
        if (lintScoreBadge) lintScoreBadge.textContent = 'Score: 100';
        if (issueCountBadge) issueCountBadge.textContent = '0';
        clearNode(lintIssuesList);
        clearNode(safePreview);
        return;
      }
      state.activeDraftId = d.id;
      editor.disabled = false;
      editor.placeholder = 'Write or paste content here...';
      setDraftControlsEnabled(true);
      formatSelect.value = d.format;
      editor.value = d.content;
      renderDraftSelect();
      runLiveAnalysis();
    }

    function jumpToLine(lineNum) {
      var target = Math.max(1, Number(lineNum) || 1);
      var lines = editor.value.split('\n');
      var offset = 0;
      for (var i = 0; i < Math.min(target - 1, lines.length); i++) {
        offset += lines[i].length + 1;
      }
      editor.focus();
      editor.setSelectionRange(offset, offset + (lines[target - 1] ? lines[target - 1].length : 0));
    }

    function runLiveAnalysis() {
      var d = getActiveDraft();
      if (!d) return;
      var text = d.content;
      var format = d.format;

      var result = SchemaLint.lint(text, format);
      lastLintResult = result;

      // Token budget UI
      var budget = result.tokenBudget || TokenEstimate.analyzeBudget(text, { format: format });
      budgetTokens.textContent = budget.totalTokens.toLocaleString() + ' tokens';
      budgetMeta.textContent = budget.lines + ' lines · ' + budget.words + ' words · ' + budget.chars + ' chars';
      budgetBadge.textContent = budget.status === 'green' ? 'Optimal' : (budget.status === 'amber' ? 'Watch Budget' : 'Oversized');
      budgetBadge.className = 'badge ' + (budget.status === 'green' ? 'badge-green' : (budget.status === 'amber' ? 'badge-amber' : 'badge-red'));

      var pct = Math.min(100, Math.round((budget.totalTokens / 6000) * 100));
      budgetFill.style.width = pct + '%';
      budgetFill.className = 'budget-fill budget-fill-' + budget.status;
      budgetBar.setAttribute('aria-valuenow', String(budget.totalTokens));

      clearNode(budgetSections);
      if (budget.sections.length === 0) {
        var noSec = document.createElement('div');
        noSec.className = 'muted-text';
        noSec.textContent = 'No sections to break down yet.';
        budgetSections.appendChild(noSec);
      } else {
        budget.sections.forEach(function (sec) {
          var row = document.createElement('div');
          row.className = 'section-bar-row';
          var nameEl = document.createElement('span');
          nameEl.textContent = sec.heading;
          var track = document.createElement('div');
          track.className = 'section-bar-track';
          var fill = document.createElement('div');
          fill.className = 'section-bar-fill';
          fill.style.width = Math.max(2, sec.pct) + '%';
          track.appendChild(fill);
          var countEl = document.createElement('span');
          countEl.className = 'mono muted-text';
          countEl.textContent = sec.tokens + ' tok (' + sec.pct + '%)';
          row.appendChild(nameEl);
          row.appendChild(track);
          row.appendChild(countEl);
          budgetSections.appendChild(row);
        });
      }

      lintScoreBadge.textContent = 'Score: ' + result.summary.score;
      lintScoreBadge.className = 'badge ' + (result.summary.errors > 0 ? 'badge-red' : (result.summary.warnings > 0 ? 'badge-amber' : 'badge-green'));
      issueCountBadge.textContent = String(result.summary.total);

      renderIssuesList(result.issues);
      renderSafeMarkdown(safePreview, text, { format: format, frontmatter: result.frontmatter, document: document });
    }

    function renderIssuesList(issues) {
      clearNode(lintIssuesList);
      var filtered = (issues || []).filter(function (iss) {
        if (activeSevFilter === 'all') return true;
        if (activeSevFilter === 'security') return iss.category === 'security';
        return iss.severity === activeSevFilter;
      });

      if (filtered.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = activeSevFilter === 'all'
          ? 'No lint or security issues found.'
          : ('No "' + activeSevFilter + '" issues found.');
        lintIssuesList.appendChild(empty);
        return;
      }

      filtered.forEach(function (iss) {
        var card = document.createElement('div');
        card.className = 'issue-item sev-' + iss.severity;
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');

        var head = document.createElement('div');
        head.className = 'issue-head';

        var left = document.createElement('div');
        left.className = 'inline-actions';
        var badge = document.createElement('span');
        badge.className = 'badge ' + (iss.severity === 'error' ? 'badge-red' : (iss.severity === 'warning' ? 'badge-amber' : 'badge-info'));
        badge.textContent = iss.severity;
        left.appendChild(badge);
        if (iss.category === 'security') {
          var secBadge = document.createElement('span');
          secBadge.className = 'badge badge-red';
          secBadge.textContent = 'security';
          left.appendChild(secBadge);
        }
        if (iss.fixable) {
          var fixBadge = document.createElement('span');
          fixBadge.className = 'badge badge-green';
          fixBadge.textContent = 'auto-fix';
          left.appendChild(fixBadge);
        }

        var ruleMeta = document.createElement('span');
        ruleMeta.className = 'issue-rule';
        ruleMeta.textContent = iss.rule + ' · L' + iss.line + ':' + iss.column;

        head.appendChild(left);
        head.appendChild(ruleMeta);
        card.appendChild(head);

        var msg = document.createElement('div');
        msg.className = 'issue-msg';
        msg.textContent = iss.message;
        card.appendChild(msg);

        if (iss.excerpt) {
          var ex = document.createElement('div');
          ex.className = 'issue-excerpt';
          ex.textContent = iss.excerpt;
          card.appendChild(ex);
        }

        var handleJump = function () { jumpToLine(iss.line); };
        card.addEventListener('click', handleJump);
        card.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            handleJump();
          }
        });

        lintIssuesList.appendChild(card);
      });
    }

    // ============================================================
    // CAPABILITY PROBES (WebMCP, Built-in AI, iframe)
    // ============================================================
    function updateCapabilityPills() {
      var fsCheck = RepoScanner.canUseDirectoryPicker({ window: window });
      if (!fsCheck.available && fsCheck.reason) {
        repoPickerNotice.textContent = fsCheck.reason;
        repoPickerNotice.classList.remove('hidden');
      } else {
        repoPickerNotice.classList.add('hidden');
      }

      if (BuiltinAi) {
        BuiltinAi.probeStatus(globalThis).then(function (status) {
          aiBadge.textContent = status.badgeText;
          aiBadge.className = 'badge ' + (status.available ? 'badge-green' : (status.downloadable ? 'badge-amber' : 'badge-neutral'));
          aiDetail.textContent = status.detail;
        }).catch(function () {
          aiBadge.textContent = 'Unavailable — using rule-based tools';
        });
      }
    }

    // ============================================================
    // WEBMCP PLAYGROUND
    // ============================================================
    function populatePresets() {
      clearNode(toolPresetSelect);
      Templates.PRESET_LABELS.forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        toolPresetSelect.appendChild(opt);
      });
    }

    function renderToolList() {
      var list = registry.listTools();
      tabCountTools.textContent = String(list.length);
      clearNode(toolListEl);
      if (list.length === 0) {
        var emp = document.createElement('div');
        emp.className = 'muted-text';
        emp.textContent = 'No tools defined yet. Click "Add Tool".';
        toolListEl.appendChild(emp);
        snippetOutput.textContent = '// Define a tool to generate snippets.';
        return;
      }
      if (!selectedToolName || !registry.getTool(selectedToolName)) {
        selectedToolName = list[0].name;
      }
      list.forEach(function (t) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tool-chip' + (t.name === selectedToolName ? ' active' : '') + (registry.isLiveRegistered(t.name) ? ' is-live' : '');
        btn.textContent = t.name + (registry.isLiveRegistered(t.name) ? ' [LIVE]' : '');
        btn.addEventListener('click', function () {
          selectedToolName = t.name;
          loadToolIntoForm(t);
          renderToolList();
        });
        toolListEl.appendChild(btn);
      });
      var selected = registry.getTool(selectedToolName);
      if (selected) {
        loadToolIntoForm(selected);
      }
      renderSnippet();
    }

    function loadToolIntoForm(tool) {
      toolNameInput.value = tool.name;
      toolDescInput.value = tool.description || '';
      toolPresetSelect.value = tool.preset || 'echo';
      toolSchemaInput.value = JSON.stringify(tool.inputSchema || { type: 'object', properties: {} }, null, 2);
      simArgsInput.value = JSON.stringify(tool.sampleArgs || {}, null, 2);
      if (registry.isLiveRegistered(tool.name)) {
        btnToolUnregister.classList.remove('hidden');
      } else {
        btnToolUnregister.classList.add('hidden');
      }
    }

    function renderSnippet() {
      var list = registry.listTools();
      snippetOutput.textContent = activeSnippetFmt === 'html'
        ? WebMcpSim.exportDeclarativeHtmlSnippet(list)
        : WebMcpSim.exportImperativeSnippet(list);
    }

    // ============================================================
    // REPO AUDITOR
    // ============================================================
    function openRepoResultsModal() {
      if (!repoResultsBackdrop) return;
      repoResultsOpen = true;
      if (repoResultsTitle) {
        repoResultsTitle.textContent = currentAudit && currentAudit.rootName
          ? 'Repo Audit: ' + currentAudit.rootName
          : 'Repo Audit Results';
      }
      repoResultsBackdrop.classList.remove('hidden');
      repoResultsBackdrop.hidden = false;
      if (btnRepoModalClose && typeof btnRepoModalClose.focus === 'function') {
        btnRepoModalClose.focus();
      }
    }

    function closeRepoResultsModal() {
      if (!repoResultsOpen) return;
      repoResultsOpen = false;
      if (repoResultsBackdrop) {
        repoResultsBackdrop.classList.add('hidden');
        repoResultsBackdrop.hidden = true;
      }
      var pickBtn = el('btn-repo-webkit');
      if (pickBtn && activeMode === 'repo' && typeof pickBtn.focus === 'function') {
        pickBtn.focus();
      }
    }

    function renderRepoAudit(audit) {
      currentAudit = audit;
      if (!audit) {
        repoResults.classList.add('hidden');
        repoBtnClear.classList.add('hidden');
        closeRepoResultsModal();
        return;
      }
      repoResults.classList.remove('hidden');
      repoBtnClear.classList.remove('hidden');

      clearNode(repoKpiGrid);
      var kpis = [
        { label: 'Folder', value: audit.rootName },
        { label: 'Scanned Files', value: String(audit.scannedFiles) + (audit.truncated ? '+' : '') },
        { label: 'Ignored Files', value: String(audit.ignoredFiles) },
        { label: 'Missing Agent Docs', value: String(audit.missingFiles.length) },
        { label: 'Broken Links', value: String(audit.brokenLinks.length) }
      ];
      kpis.forEach(function (k) {
        var card = document.createElement('div');
        card.className = 'kpi-card';
        var lbl = document.createElement('div');
        lbl.className = 'kpi-label';
        lbl.textContent = k.label;
        var val = document.createElement('div');
        val.className = 'kpi-value';
        val.textContent = k.value;
        card.appendChild(lbl);
        card.appendChild(val);
        repoKpiGrid.appendChild(card);
      });

      clearNode(repoFilesStatus);
      var checks = [
        { name: 'llms.txt', found: audit.agentFiles.llmsTxt.length > 0, detail: audit.agentFiles.llmsTxt.join(', ') || 'Missing' },
        { name: 'AGENTS.md', found: audit.agentFiles.agentsMd.length > 0, detail: audit.agentFiles.agentsMd.join(', ') || 'Missing' },
        { name: 'SKILL.md', found: audit.agentFiles.skillMd.length > 0, detail: audit.agentFiles.skillMd.length + ' found' },
        { name: 'README.md', found: audit.agentFiles.readmeMd.length > 0, detail: audit.agentFiles.readmeMd.length + ' found' },
        { name: 'sitemap.xml', found: audit.agentFiles.sitemapXml.length > 0, detail: audit.agentFiles.sitemapXml.length + ' found' }
      ];
      checks.forEach(function (c) {
        var li = document.createElement('li');
        var nameSpan = document.createElement('strong');
        nameSpan.className = 'mono';
        nameSpan.textContent = c.name;
        var badge = document.createElement('span');
        badge.className = 'badge ' + (c.found ? 'badge-green' : 'badge-amber');
        badge.textContent = c.found ? c.detail : 'Missing';
        li.appendChild(nameSpan);
        li.appendChild(badge);
        repoFilesStatus.appendChild(li);
      });

      clearNode(repoDirsList);
      if (audit.treeSummary.length === 0) {
        var emptyDir = document.createElement('li');
        emptyDir.textContent = 'No subdirectories detected.';
        repoDirsList.appendChild(emptyDir);
      } else {
        audit.treeSummary.forEach(function (d) {
          var li = document.createElement('li');
          var dirName = document.createElement('span');
          dirName.className = 'mono';
          dirName.textContent = d.dir + '/';
          var cnt = document.createElement('span');
          cnt.className = 'muted-text mono';
          cnt.textContent = d.fileCount + ' file(s)';
          li.appendChild(dirName);
          li.appendChild(cnt);
          repoDirsList.appendChild(li);
        });
      }

      clearNode(repoIssuesList);
      if (audit.issues.length === 0) {
        var okEl = document.createElement('div');
        okEl.className = 'empty-state';
        okEl.textContent = 'No issues detected inside existing agent files.';
        repoIssuesList.appendChild(okEl);
      } else {
        audit.issues.slice(0, 60).forEach(function (iss) {
          var card = document.createElement('div');
          card.className = 'issue-item sev-' + iss.severity;
          var head = document.createElement('div');
          head.className = 'issue-head';
          var b = document.createElement('span');
          b.className = 'badge ' + (iss.severity === 'error' ? 'badge-red' : (iss.severity === 'warning' ? 'badge-amber' : 'badge-info'));
          b.textContent = iss.severity;
          var meta = document.createElement('span');
          meta.className = 'issue-rule';
          meta.textContent = (iss.file || '') + ' · ' + iss.rule + ' · L' + iss.line;
          head.appendChild(b);
          head.appendChild(meta);
          var msg = document.createElement('div');
          msg.className = 'issue-msg';
          msg.textContent = iss.message;
          card.appendChild(head);
          card.appendChild(msg);
          repoIssuesList.appendChild(card);
        });
      }

      openRepoResultsModal();
    }

    function loadGeneratedDraft(title, format, content) {
      var id = 'draft-' + Date.now();
      var newDraft = {
        id: id,
        title: title,
        format: format,
        content: content,
        updatedAt: new Date().toISOString()
      };
      state.drafts.push(newDraft);
      state.activeDraftId = id;
      persistState();
      syncEditorFromDraft();
      switchMode('editor');
      showAlert('Loaded generated ' + title + ' into the editor.', 'success');
    }

    // ============================================================
    // POPUP WINDOW & SUBTAB SWITCHING
    // ============================================================
    var modalBackdrop = el('studio-modal-backdrop');
    var modalWindow = el('studio-modal-window');
    var modalTitle = el('studio-modal-title');
    var btnModalClose = el('btn-modal-close');
    var activeMode = null;
    var lastTriggerBtn = null;
    var MODE_TITLES = {
      editor: 'Editor',
      webmcp: 'WebMCP',
      repo: 'Repo Audit'
    };

    function isDesktopLayout() {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 821px)').matches
        : true;
    }

    function syncModalA11y() {
      if (!modalWindow) return;
      if (isDesktopLayout()) {
        modalWindow.setAttribute('role', 'region');
        modalWindow.removeAttribute('aria-modal');
      } else {
        modalWindow.setAttribute('role', 'dialog');
        modalWindow.setAttribute('aria-modal', 'true');
      }
    }

    function switchMode(mode, triggerEl) {
      if (!MODE_TITLES[mode]) return;
      if (triggerEl) lastTriggerBtn = triggerEl;
      activeMode = mode;

      document.querySelectorAll('.tab-btn').forEach(function (btn) {
        var active = btn.getAttribute('data-mode') === mode;
        btn.classList.toggle('active', active);
      });
      ['editor', 'webmcp', 'repo'].forEach(function (m) {
        var panel = el('panel-' + m);
        var active = m === mode;
        panel.classList.toggle('active', active);
        panel.classList.toggle('hidden', !active);
        panel.hidden = !active;
      });
      if (mode !== 'repo' && currentAudit) {
        // Clear scanned repo contents when leaving the Repo Auditor view per privacy spec
        renderRepoAudit(null);
      }

      syncModalA11y();
      if (modalTitle) modalTitle.textContent = MODE_TITLES[mode];
      if (modalBackdrop) {
        modalBackdrop.classList.remove('hidden');
        modalBackdrop.hidden = false;
      }
      if (btnModalClose && !isDesktopLayout()) btnModalClose.focus();
    }

    function closeModal() {
      if (!activeMode) return;
      if (activeMode === 'repo' && currentAudit) {
        renderRepoAudit(null);
      }
      activeMode = null;
      document.querySelectorAll('.tab-btn').forEach(function (btn) {
        btn.classList.remove('active');
      });
      ['editor', 'webmcp', 'repo'].forEach(function (m) {
        var panel = el('panel-' + m);
        panel.classList.remove('active');
        panel.classList.add('hidden');
        panel.hidden = true;
      });
      if (modalBackdrop) {
        modalBackdrop.classList.add('hidden');
        modalBackdrop.hidden = true;
      }
      if (lastTriggerBtn && typeof lastTriggerBtn.focus === 'function') {
        lastTriggerBtn.focus();
      }
    }

    function switchSubtab(subtab) {
      document.querySelectorAll('.subtab-btn').forEach(function (btn) {
        var active = btn.getAttribute('data-subtab') === subtab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      ['lint', 'preview', 'ai'].forEach(function (s) {
        var panel = el('subpanel-' + s);
        var active = s === subtab;
        panel.classList.toggle('active', active);
        panel.classList.toggle('hidden', !active);
        panel.hidden = !active;
      });
    }

    // ============================================================
    // EVENT BINDING
    // ============================================================
    el('alert-banner-close').addEventListener('click', function () {
      alertBanner.classList.add('hidden');
    });

    if (btnModalClose) {
      btnModalClose.addEventListener('click', closeModal);
    }

    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', function (ev) {
        if (ev.target === modalBackdrop) closeModal();
      });
    }

    if (btnRepoModalClose) {
      btnRepoModalClose.addEventListener('click', closeRepoResultsModal);
    }

    if (repoResultsBackdrop) {
      repoResultsBackdrop.addEventListener('click', function (ev) {
        if (ev.target === repoResultsBackdrop) closeRepoResultsModal();
      });
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (renameModalOpen) {
          ev.preventDefault();
          closeRenameModal();
          return;
        }
        if (repoResultsOpen) {
          ev.preventDefault();
          closeRepoResultsModal();
          return;
        }
        if (activeMode) {
          ev.preventDefault();
          closeModal();
        }
      }
    });

    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-mode');
        if (isDesktopLayout() && activeMode === mode) {
          closeModal();
          return;
        }
        switchMode(mode, btn);
      });
    });

    document.querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchSubtab(btn.getAttribute('data-subtab'));
      });
    });

    document.querySelectorAll('[data-sev-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeSevFilter = btn.getAttribute('data-sev-filter');
        document.querySelectorAll('[data-sev-filter]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        if (lastLintResult) renderIssuesList(lastLintResult.issues);
      });
    });

    var analysisTimer = null;
    editor.addEventListener('input', function () {
      var d = getActiveDraft();
      if (!d) return;
      pushUndo(d.id, d.content);
      d.content = editor.value;
      d.updatedAt = new Date().toISOString();
      clearTimeout(analysisTimer);
      analysisTimer = setTimeout(function () {
        persistState();
        runLiveAnalysis();
      }, 120);
    });

    draftSelect.addEventListener('change', function () {
      state.activeDraftId = draftSelect.value;
      persistState();
      syncEditorFromDraft();
    });

    formatSelect.addEventListener('change', function () {
      var d = getActiveDraft();
      if (!d) return;
      d.format = formatSelect.value;
      persistState();
      renderDraftSelect();
      runLiveAnalysis();
    });

    el('btn-new-draft').addEventListener('click', function () {
      var fmt = formatSelect.value || 'skill';
      var tmpl = Templates.getTemplate(fmt);
      var id = 'draft-' + Date.now();
      state.drafts.push({
        id: id,
        title: tmpl.filename,
        format: fmt,
        content: tmpl.content,
        updatedAt: new Date().toISOString()
      });
      state.activeDraftId = id;
      persistState();
      syncEditorFromDraft();
    });

    function openRenameModal() {
      var d = getActiveDraft();
      if (!d || !renameModalBackdrop) return;
      renameModalOpen = true;
      renameModalInput.value = d.title;
      renameModalBackdrop.classList.remove('hidden');
      renameModalBackdrop.hidden = false;
      if (typeof renameModalInput.focus === 'function') {
        renameModalInput.focus();
        if (typeof renameModalInput.select === 'function') renameModalInput.select();
      }
    }

    function closeRenameModal() {
      if (!renameModalOpen) return;
      renameModalOpen = false;
      if (renameModalBackdrop) {
        renameModalBackdrop.classList.add('hidden');
        renameModalBackdrop.hidden = true;
      }
      var renameBtn = el('btn-rename-draft');
      if (renameBtn && !renameBtn.disabled && typeof renameBtn.focus === 'function') {
        renameBtn.focus();
      }
    }

    el('btn-rename-draft').addEventListener('click', openRenameModal);
    if (btnRenameModalClose) btnRenameModalClose.addEventListener('click', closeRenameModal);
    if (btnRenameCancel) btnRenameCancel.addEventListener('click', closeRenameModal);
    if (renameModalBackdrop) {
      renameModalBackdrop.addEventListener('click', function (ev) {
        if (ev.target === renameModalBackdrop) closeRenameModal();
      });
    }
    if (renameModalForm) {
      renameModalForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var d = getActiveDraft();
        var next = renameModalInput.value;
        if (d && next && next.trim()) {
          d.title = next.trim().slice(0, 64);
          persistState();
          renderDraftSelect();
        }
        closeRenameModal();
      });
    }

    el('btn-delete-draft').addEventListener('click', function () {
      if (state.drafts.length === 0) return;
      var idx = state.drafts.findIndex(function (d) { return d.id === state.activeDraftId; });
      if (idx !== -1) state.drafts.splice(idx, 1);
      state.activeDraftId = state.drafts.length > 0 ? state.drafts[0].id : null;
      persistState();
      syncEditorFromDraft();
    });

    el('btn-load-template').addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d) return;
      pushUndo(d.id, d.content);
      var tmpl = Templates.getTemplate(d.format);
      d.content = tmpl.content;
      editor.value = d.content;
      persistState();
      runLiveAnalysis();
      showAlert('Loaded starter template for ' + tmpl.label + '.', 'success');
    });

    el('btn-undo').addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d) return;
      var stack = undoStacks.get(d.id);
      if (!stack || stack.length === 0) return;
      d.content = stack.pop();
      editor.value = d.content;
      persistState();
      runLiveAnalysis();
    });

    el('btn-autofix').addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d) return;
      pushUndo(d.id, d.content);
      var fixed = SchemaLint.applyAutoFixes(d.content, d.format);
      d.content = fixed.text;
      editor.value = d.content;
      persistState();
      runLiveAnalysis();
      showAlert(
        fixed.applied.length > 0 ? ('Applied fixes: ' + fixed.applied.join('; ')) : 'No deterministic auto-fixes needed.',
        fixed.applied.length > 0 ? 'success' : ''
      );
    });

    el('btn-copy-doc').addEventListener('click', function () {
      Exporters.copyText(editor.value).then(function (res) {
        showAlert(res.ok ? 'Copied document to clipboard.' : (res.error || 'Copy failed.'), res.ok ? 'success' : 'error');
      });
    });

    el('btn-download-doc').addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d) return;
      var mime = d.format === 'mcp-json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';
      Exporters.downloadFile(d.content, d.title || 'document.txt', mime);
    });

    el('btn-export-zip').addEventListener('click', function () {
      var files = state.drafts.map(function (d) {
        return { path: d.title || (d.format + '.txt'), content: d.content };
      });
      files.push({
        path: 'webmcp-tools.json',
        content: JSON.stringify({ tools: registry.listTools() }, null, 2) + '\n'
      });
      var zipBytes = Exporters.buildZip(files);
      var res = Exporters.downloadFile(zipBytes, 'agent-context-bundle.zip', 'application/zip');
      if (res.ok) showAlert('Exported ' + files.length + ' file(s) as agent-context-bundle.zip.', 'success');
    });

    el('import-file-input').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      if (file.size > MAX_STORAGE_BYTES) {
        showAlert('Imported file exceeds 512 KB workspace limit.', 'error');
        return;
      }
      file.text().then(function (txt) {
        var fmt = SchemaLint.detectFormat(txt, file.name);
        loadGeneratedDraft(file.name, fmt, txt);
      }).catch(function () {
        showAlert('Could not read imported file.', 'error');
      });
      ev.target.value = '';
    });

    btnToggleSections.addEventListener('click', function () {
      var open = budgetSections.classList.toggle('hidden');
      btnToggleSections.setAttribute('aria-expanded', open ? 'false' : 'true');
    });

    // AI Assist actions
    function runAiAction(kind) {
      var d = getActiveDraft();
      if (!d || !BuiltinAi) return;
      aiProgress.classList.remove('hidden');
      aiProgress.textContent = 'Running ' + kind + '…';
      var opts = {
        env: globalThis,
        allowDownload: true,
        onDownloadProgress: function (loaded) {
          aiProgress.textContent = 'Downloading on-device model: ' + Math.round(loaded * 100) + '%';
        }
      };
      var promise;
      if (kind === 'critique') {
        promise = BuiltinAi.critique(d.content, d.format, opts);
      } else if (kind === 'condense') {
        promise = BuiltinAi.condense(d.content, d.format, opts);
      } else {
        var promptVal = el('ai-draft-prompt').value.trim();
        promise = BuiltinAi.draftStarter(promptVal, d.format, opts);
      }
      promise.then(function (res) {
        aiProgress.classList.add('hidden');
        aiOutputWrap.classList.remove('hidden');
        aiOutputSource.textContent = res.source === 'builtin-ai' ? 'on-device AI' : 'rule-based fallback';
        aiOutputSource.className = 'badge ' + (res.source === 'builtin-ai' ? 'badge-green' : 'badge-neutral');
        aiOutput.textContent = res.text;
        if (kind === 'draft' || res.condensed) {
          lastAiDraftText = kind === 'draft' ? res.text : res.condensed;
          btnAiApply.classList.remove('hidden');
        } else {
          lastAiDraftText = '';
          btnAiApply.classList.add('hidden');
        }
      }).catch(function () {
        aiProgress.classList.add('hidden');
        showAlert('AI Assist encountered an error; deterministic linter remains active.', 'error');
      });
    }

    el('btn-ai-critique').addEventListener('click', function () { runAiAction('critique'); });
    el('btn-ai-condense').addEventListener('click', function () { runAiAction('condense'); });
    el('btn-ai-draft').addEventListener('click', function () { runAiAction('draft'); });
    btnAiApply.addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d || !lastAiDraftText) return;
      pushUndo(d.id, d.content);
      d.content = lastAiDraftText;
      editor.value = d.content;
      persistState();
      runLiveAnalysis();
      showAlert('Applied generated text to editor.', 'success');
    });

    // WebMCP playground actions
    el('btn-tool-new').addEventListener('click', function () {
      var baseName = 'custom_tool_' + (registry.listTools().length + 1);
      registry.addTool({
        name: baseName,
        description: 'Describe what this tool does.',
        inputSchema: {
          type: 'object',
          properties: {
            input: { type: 'string', description: 'Primary input value.' }
          },
          required: ['input'],
          additionalProperties: false
        },
        preset: 'echo',
        sampleArgs: { input: 'hello' }
      });
      selectedToolName = baseName;
      persistState();
      renderToolList();
    });

    el('btn-tool-import-editor').addEventListener('click', function () {
      var d = getActiveDraft();
      if (!d) return;
      var lintRes = SchemaLint.lintMcpJson(d.content);
      if (!lintRes.parsedTools || lintRes.parsedTools.length === 0) {
        showAlert('Active editor does not contain valid MCP/WebMCP tool JSON.', 'error');
        return;
      }
      var added = 0;
      lintRes.parsedTools.forEach(function (t) {
        try {
          registry.addTool(t);
          selectedToolName = t.name;
          added++;
        } catch (_e) { /* skip invalid */ }
      });
      persistState();
      renderToolList();
      showAlert('Synced ' + added + ' tool(s) from editor JSON.', 'success');
    });

    toolForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var schemaObj;
      try {
        schemaObj = JSON.parse(toolSchemaInput.value || '{}');
      } catch (err) {
        showAlert('Invalid inputSchema JSON: ' + err.message, 'error');
        return;
      }
      var sampleArgsObj = {};
      try {
        sampleArgsObj = simArgsInput.value.trim() ? JSON.parse(simArgsInput.value) : {};
      } catch (_e) { /* keep empty */ }
      try {
        var updated = registry.updateTool(selectedToolName, {
          name: toolNameInput.value.trim(),
          description: toolDescInput.value.trim(),
          preset: toolPresetSelect.value,
          inputSchema: schemaObj,
          sampleArgs: sampleArgsObj
        });
        selectedToolName = updated.name;
        persistState();
        renderToolList();
        showAlert('Saved tool "' + updated.name + '".', 'success');
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });

    el('btn-tool-delete').addEventListener('click', function () {
      if (!selectedToolName) return;
      registry.unregisterLive(selectedToolName, { window: window, document: document, navigator: navigator });
      registry.removeTool(selectedToolName);
      selectedToolName = null;
      persistState();
      renderToolList();
    });

    el('btn-tool-register-live').addEventListener('click', function () {
      if (!selectedToolName) return;
      var res = registry.registerLive(selectedToolName, { window: window, document: document, navigator: navigator });
      if (res.ok) {
        showAlert('Registered "' + res.name + '" via ' + res.apiSource + '.', 'success');
        renderToolList();
      } else {
        showAlert(res.error, 'error');
      }
    });

    btnToolUnregister.addEventListener('click', function () {
      if (!selectedToolName) return;
      var res = registry.unregisterLive(selectedToolName, { window: window, document: document, navigator: navigator });
      renderToolList();
      showAlert(res.ok ? ('Unregistered "' + selectedToolName + '".') : res.error, res.ok ? 'success' : 'error');
    });

    el('btn-sim-invoke').addEventListener('click', function () {
      if (!selectedToolName) return;
      var res = registry.invoke(selectedToolName, simArgsInput.value);
      simLatency.textContent = res.latencyMs + ' ms';
      if (res.ok) {
        simStatusBadge.textContent = 'PASS';
        simStatusBadge.className = 'badge badge-green';
        simResultOutput.textContent = JSON.stringify(res, null, 2);
      } else {
        simStatusBadge.textContent = 'SCHEMA FAIL';
        simStatusBadge.className = 'badge badge-red';
        simResultOutput.textContent = JSON.stringify(res, null, 2);
      }
    });

    document.querySelectorAll('[data-snippet-fmt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeSnippetFmt = btn.getAttribute('data-snippet-fmt');
        document.querySelectorAll('[data-snippet-fmt]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderSnippet();
      });
    });

    el('btn-copy-snippet').addEventListener('click', function () {
      Exporters.copyText(snippetOutput.textContent).then(function (res) {
        showAlert(res.ok ? 'Copied WebMCP snippet to clipboard.' : 'Copy failed.', res.ok ? 'success' : 'error');
      });
    });

    // Repo Auditor actions
    el('btn-repo-webkit').addEventListener('click', function () { repoDirInput.click(); });

    function handleFileSelection(fileList) {
      if (!fileList || fileList.length === 0) return;
      RepoScanner.scanFromFileList(fileList).then(function (audit) {
        renderRepoAudit(audit);
        showAlert('Scanned "' + audit.rootName + '" (' + audit.scannedFiles + ' files).', 'success');
      }).catch(function () {
        showAlert('Could not scan selected files.', 'error');
      });
    }

    repoDirInput.addEventListener('change', function (ev) {
      handleFileSelection(ev.target.files);
      ev.target.value = '';
    });
    repoFilesInput.addEventListener('change', function (ev) {
      handleFileSelection(ev.target.files);
      ev.target.value = '';
    });

    ['dragenter', 'dragover'].forEach(function (evtName) {
      repoDropzone.addEventListener(evtName, function (ev) {
        ev.preventDefault();
        repoDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (evtName) {
      repoDropzone.addEventListener(evtName, function (ev) {
        ev.preventDefault();
        repoDropzone.classList.remove('is-dragover');
      });
    });
    repoDropzone.addEventListener('drop', function (ev) {
      if (ev.dataTransfer && ev.dataTransfer.files) {
        handleFileSelection(ev.dataTransfer.files);
      }
    });

    repoBtnClear.addEventListener('click', function () {
      renderRepoAudit(null);
      showAlert('Cleared in-memory repository scan.', '');
    });

    el('btn-load-draft-llms').addEventListener('click', function () {
      if (!currentAudit) return;
      loadGeneratedDraft('llms.txt', 'llms', currentAudit.draftLlmsTxt);
    });
    el('btn-load-draft-agents').addEventListener('click', function () {
      if (!currentAudit) return;
      loadGeneratedDraft('AGENTS.md', 'agents', currentAudit.draftAgentsMd);
    });

    // Optional read-only Memory NPC hook (never exposes raw draft text)
    try {
      if (window.RiApp && typeof window.RiApp.register === 'function') {
        window.RiApp.register({
          'memory.snapshot': {
            write: false,
            description: 'Return read-only draft count and template count.',
            handler: function () {
              return {
                draftCount: state.drafts.length,
                lastEdited: state.lastEdited,
                templatesCount: Templates.listTemplates().length
              };
            }
          }
        });
      }
    } catch (_e) { /* optional hook */ }

    // Initial render
    populatePresets();
    syncEditorFromDraft();
    renderToolList();
    updateCapabilityPills();
    persistState();

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('carnsi:auth-changed', function (ev) {
        var authed = Boolean(ev && ev.detail && ev.detail.authenticated);
        if (!authed && typeof window.location !== 'undefined' && typeof window.location.reload === 'function') {
          window.location.reload();
          return;
        }
        syncEditorFromDraft();
        renderToolList();
        updateCapabilityPills();
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initBrowserApp);
    } else {
      initBrowserApp();
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    MAX_STORAGE_BYTES: MAX_STORAGE_BYTES,
    createStorageAdapter: createStorageAdapter,
    isSafeMarkdownUrl: isSafeMarkdownUrl,
    renderSafeMarkdown: renderSafeMarkdown
  };
}));
