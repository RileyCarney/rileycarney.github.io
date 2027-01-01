/* ==========================================================================
   carn.si/apps/ — Dynamic Application Hub Discovery & Runner Engine
   Zero external dependencies. Discovers any subdirectory under ./apps/ via:
     1. GitHub Git Trees API (live zero-config discovery on GitHub Pages)
     2. Same-origin site link crawler (../index.html for local / unpushed apps)
     3. Same-origin HTML introspection (live <title>, <meta>, payload, latency)
   ========================================================================== */

(function () {
  'use strict';

  const BLANK_SITE_CFG = (typeof window !== 'undefined' && window.__CARNSI_BLANK_SITE__) || null;
  const IS_BLANK_SYSTEM_ONLY = Boolean(BLANK_SITE_CFG && BLANK_SITE_CFG.systemAppsOnly);

  const REPO_CONFIG = {
    owner: 'RileyCarney',
    repo: 'rileycarney.github.io',
    branches: ['HEAD', 'main', 'website'],
    appsDir: 'apps',
    excludedDirs: ['apps/.Archive', 'apps/system'],
    cacheKey: 'carnsi_apps_hub_tree_v2',
    cacheTtlMs: 5 * 60 * 1000
  };

  // Optional display name overrides per application slug
  const APP_TITLES = {
    'agent-context-studio': 'Agent Context Studio',
    'ai-connect': 'Connect.AI',
    'amazon-returns': 'Amazon Returns',
    'browser': 'Browser',
    'c2pa-verifier': 'C2PA Verifier',
    'calendar': 'Calendar',
    'dashboard-design': 'Dashboard Design',
    'education': 'Education',
    'website-design': 'Website Design',
    'general-design': 'General Design',
    'icon-design': 'Icon Design',
    'local-media-studio': 'Media Studio',
    'local-sql-bench': 'Local SQL Bench',
    'music-player': 'Music Player',
    'npc-studio': 'NPC Studio',
    'nugget': 'Nugget',
    'paint': 'Paint',
    'passkey-lab': 'Passkey Lab',
    'password-manager': 'Password Manager',
    'pinball': 'Pinball',
    'programming': 'Programming',
    'ai-cost-calculator': 'AI Cost Calculator',
    'har-analyzer': '.har Analyzer',
    'rc-travel': 'Travel',
    'rc-typing': 'Typist (WPM)',
    'sheet': 'Sheet',
    'site-exporter': 'Site Exporter',
    'solitaire': 'Solitaire',
    'testing': 'Testing',
    'to-do-list': 'To do'
  };

  // Optional display description overrides per application slug
  const APP_DESCRIPTIONS = {
    'agent-context-studio': 'Author, lint, and audit AGENTS.md, SKILL.md, llms.txt, and MCP/WebMCP schemas locally.',
    'amazon-returns': 'Track Amazon return items, QR codes, drop-off types, and order groupings with JSON export/import.',
    'browser': 'Tabbed client-side web browser with bookmarks, history, omnibox search, and external site fallback.',
    'c2pa-verifier': 'Verify C2PA Content Credentials, inspect EXIF/XMP/GPS, and strip metadata locally.',
    'calendar': 'A daily schedule and event breakdown calendar synced with your apps.',
    'dashboard-design': 'A .HTML displaying dashboards, with each having their own SKILL.md file.',
    'education': 'Interactive task playbooks teaching both humans and AI agents across IT, Programming, Mathematics, Design, and Social Media.',
    'website-design': 'A .HTML displaying websites, with each having their own SKILL.md file.',
    'general-design': 'A .HTML displaying design styles across many disciplines, with each having their own SKILL.md file.',
    'icon-design': 'A .HTML displaying 200 icon design styles across subjects and topics, with each having their own SKILL.md file.',
    'local-media-studio': 'Trim, redact, edit audio, and convert local video/audio files in your browser.',
    'local-sql-bench': 'Query, profile, chart, and export CSV/TSV/JSON/JSONL files locally with SQL.',
    'music-player': 'Import and play local audio files organized into folders in the shared virtual /data/ drive.',
    'npc-studio': 'No-code visual editor for Custom NPC pixel sprites, frame animations, rule/block behaviours, and sandboxed ES5 scripts.',
    'nugget': 'Every bite-sized nugget Ri can chat out on the desktop, with tracking for when each one was shown.',
    'paint': 'A client-side layered paint app for drawing and editing PNG, JPG, WebP, GIF, BMP, AVIF, and SVG images with .paint.json project saving.',
    'passkey-lab': 'Ephemeral local debugger for WebAuthn passkeys, JWT/JWK, and SAML assertions.',
    'password-manager': 'Encrypted client-side password manager with notes and groups.',
    'pinball': 'Old-school pinball with flippers, bumpers, missions, and three selectable tables.',
    'programming': 'Client-side web development IDE with syntax highlighting, autocorrect, formatting, live preview, JS runner, and virtual /data/ filesystem saving.',
    'ai-cost-calculator': 'Estimate tokens and compare AI API and subscription costs across providers, in USD or converted currencies.',
    'har-analyzer': 'An application that takes an imported .har file and displays it neatly within an .HTML form.',
    'rc-travel': 'An organizational tool for travel planning.',
    'rc-typing': 'An application where users can practice their typing and encrypt documents.',
    'sheet': 'Interactive table graph and spreadsheet with drag-to-highlight selection, bulk fill, and live Custom NPC editing.',
    'site-exporter': 'Export custom, blank, full, or GitHub repository .zip archives of carn.si with per-file and per-app selection.',
    'solitaire': 'Classic Klondike Solitaire with drag-and-drop cards, Draw 1/3 modes, undo, and mobile-friendly controls.',
    'testing': 'Interactive tests across Mathematics, AI, IT Concepts, Psychological Screeners, and Memory Tests with percentage grading.',
    'to-do-list': 'A simple scrollable to-do list with folder organization and optional password-protected encryption.'
  };

  // Category tags per application slug
  const APP_TAGS = {
    'agent-context-studio': ['AI', 'IT'],
    'amazon-returns': ['Organization'],
    'browser': ['Utility', 'IT', 'Web'],
    'c2pa-verifier': ['Media', 'IT'],
    'calendar': ['Organization'],
    'dashboard-design': ['AI', 'UI', 'skill.md'],
    'education': ['AI', 'IT', 'skill.md'],
    'website-design': ['AI', 'UI', 'skill.md'],
    'general-design': ['AI', 'UI', 'skill.md'],
    'icon-design': ['AI', 'UI', 'skill.md'],
    'local-media-studio': ['Media', 'Utility'],
    'local-sql-bench': ['Data Science', 'IT'],
    'music-player': ['Media'],
    'npc-studio': ['Design', 'Utility', 'AI'],
    'nugget': ['Reading'],
    'paint': ['Design'],
    'passkey-lab': ['Security', 'IT'],
    'password-manager': ['Security', 'Organization'],
    'pinball': ['Game'],
    'programming': ['IT', 'Utility'],
    'ai-cost-calculator': ['AI', 'Finance', 'Utility'],
    'har-analyzer': ['Data Science', 'IT'],
    'rc-travel': ['Organization'],
    'rc-typing': ['IT'],
    'sheet': ['Data Science', 'Organization', 'Utility'],
    'site-exporter': ['Utility', 'IT'],
    'solitaire': ['Game'],
    'testing': ['AI', 'IT', 'Education'],
    'to-do-list': ['Organization']
  };

  const PREVIEW_VIEWPORT_W = 1280;
  const PREVIEW_VIEWPORT_H = 800;

  // Used only if all live discovery mechanisms return zero apps (e.g. offline file://)
  const OFFLINE_FALLBACK_APPS = [
    { slug: 'agent-context-studio', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'ai-connect', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'amazon-returns', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'browser', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'c2pa-verifier', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'calendar', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'dashboard-design', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'education', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'website-design', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'general-design', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'icon-design', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'local-media-studio', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'local-sql-bench', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'music-player', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'npc-studio', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'nugget', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'paint', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'passkey-lab', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'password-manager', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'pinball', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'programming', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'ai-cost-calculator', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'har-analyzer', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'rc-travel', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'rc-typing', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'sheet', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'site-exporter', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'solitaire', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'testing', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'to-do-list', entry: 'index.html', source: 'FALLBACK' }
  ];

  const state = {
    apps: [],
    selectedSlug: null,
    mountedSlug: null,
    filterText: '',
    sortKey: 'name',
    sortDir: 'asc',
    appUses: Object.create(null),
    discoverySources: [],
    lastScanDate: null,
    logLines: [],
    clientIp: null,
    clientIpError: false,
    clientIpRevealed: false
  };

  const cardRegistry = new Map();
  let gridEmptyEl = null;

  function updatePreviewScale(media, iframe) {
    if (!media || !iframe) return;
    const w = media.clientWidth;
    if (!w) return;
    iframe.style.transform = 'scale(' + (w / PREVIEW_VIEWPORT_W) + ')';
  }

  function updateAllPreviewScales() {
    cardRegistry.forEach(function (entry) {
      if (!entry.card.hidden) {
        updatePreviewScale(entry.media, entry.iframe);
      }
    });
  }

  const previewResizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(function (entries) {
        for (let i = 0; i < entries.length; i++) {
          const media = entries[i].target;
          const card = media.closest('.app-card[data-slug]');
          if (!card) continue;
          const entry = cardRegistry.get(card.getAttribute('data-slug'));
          if (entry) {
            updatePreviewScale(entry.media, entry.iframe);
          }
        }
      })
    : null;

  // DOM References
  const dom = {
    stage: document.getElementById('dashboard-stage'),
    winFrame: document.getElementById('retro-win-frame'),
    mainTitlebar: document.getElementById('main-win-titlebar'),
    winBody: document.getElementById('retro-win-body'),
    winMinimize: document.getElementById('win-minimize'),
    winMaximize: document.getElementById('win-maximize'),
    winClose: document.getElementById('win-close'),
    desktopIconApps: document.getElementById('desktop-icon-apps'),
    desktopIconMobile: document.getElementById('desktop-icon-mobile'),
    desktopIconFiles: document.getElementById('desktop-icon-files'),
    desktopIconStatistics: document.getElementById('desktop-icon-statistics'),
    desktopIconLog: document.getElementById('desktop-icon-log'),
    desktopIconAppManager: document.getElementById('desktop-icon-app-manager'),
    desktopIconMarketplace: document.getElementById('desktop-icon-marketplace'),
    desktopIconShell: document.getElementById('desktop-icon-shell'),
    desktopAppIcons: document.getElementById('desktop-app-icons'),
    leftAppsLauncher: document.getElementById('left-apps-launcher'),
    leftAppsToggle: document.getElementById('left-apps-toggle'),
    leftAppsGroups: document.getElementById('left-apps-groups'),
    aboutPanel: document.getElementById('about-panel'),
    closeAboutBtn: document.getElementById('close-about-btn'),
    palettePanel: document.getElementById('palette-panel'),
    paletteWinFrame: document.getElementById('palette-win-frame'),
    paletteTitlebar: document.getElementById('palette-titlebar'),
    closePaletteBtn: document.getElementById('close-palette-btn'),
    paletteResetBtn: document.getElementById('btn-palette-reset'),
    kpiCount: document.getElementById('kpi-count'),
    kpiCountDelta: document.getElementById('kpi-count-delta'),
    kpiHealth: document.getElementById('kpi-health'),
    kpiHealthDelta: document.getElementById('kpi-health-delta'),
    kpiLatency: document.getElementById('kpi-latency'),
    kpiLatencyDelta: document.getElementById('kpi-latency-delta'),
    kpiPayload: document.getElementById('kpi-payload'),
    kpiPayloadDelta: document.getElementById('kpi-payload-delta'),
    filterInput: document.getElementById('app-filter'),
    appSortBtn: document.getElementById('btn-app-sort'),
    appSortMenu: document.getElementById('menu-app-sort'),
    contextMenu: document.getElementById('context-menu'),
    contextActionActivity: document.getElementById('context-action-activity'),
    contextActionTidy: document.getElementById('context-action-tidy'),
    contextActionCloseAll: document.getElementById('context-action-close-all'),
    contextActionOpen: document.getElementById('context-action-open'),
    contextActionRename: document.getElementById('context-action-rename'),
    contextActionAddIcon: document.getElementById('context-action-add-icon'),
    contextActionRemoveIcon: document.getElementById('context-action-remove-icon'),
    contextAppSep: document.getElementById('context-app-sep'),
    contextSortWrap: document.getElementById('context-sort-wrap'),
    contextSubmenuSort: document.getElementById('context-submenu-sort'),
    contextActionChangeBg: document.getElementById('context-action-change-bg'),
    filterCount: document.getElementById('filter-count'),
    rescanBtn: document.getElementById('btn-rescan'),
    appsGrid: document.getElementById('apps-grid'),
    appActionsBtn: document.getElementById('btn-app-actions'),
    appActionsMenu: document.getElementById('menu-app-actions'),
    actionsMenuTarget: document.getElementById('actions-menu-target'),
    actionLoadHere: document.getElementById('action-load-here'),
    actionOpenTab: document.getElementById('action-open-tab'),
    actionOpenGit: document.getElementById('action-open-git'),
    runnerSection: document.getElementById('runner-section'),
    runnerTitle: document.getElementById('runner-title'),
    runnerUrl: document.getElementById('runner-url'),
    runnerIframe: document.getElementById('app-viewport'),
    runnerReload: document.getElementById('runner-reload'),
    runnerHeight: document.getElementById('runner-height'),
    runnerOpenTab: document.getElementById('runner-open-tab'),
    runnerClose: document.getElementById('runner-close'),
    logClientSection: document.getElementById('log-client-section'),
    telemetrySection: document.getElementById('telemetry-section'),
    kpiSection: document.getElementById('kpi-section'),
    chartWrap: document.getElementById('telemetry-chart-wrap'),
    chartCaption: document.getElementById('chart-caption'),
    inspectorSlug: document.getElementById('inspector-slug'),
    inspectorTbody: document.getElementById('inspector-tbody'),
    discoveryLog: document.getElementById('discovery-log'),
    toggleIpBtn: document.getElementById('btn-toggle-ip'),
    clientBrowser: document.getElementById('client-browser'),
    clientPlatform: document.getElementById('client-platform'),
    clientDisplay: document.getElementById('client-display'),
    clientLocale: document.getElementById('client-locale'),
    clientNetwork: document.getElementById('client-network'),
    clientUa: document.getElementById('client-ua'),
    copyLogBtn: document.getElementById('btn-copy-log'),
    copyClientBtn: document.getElementById('btn-copy-client'),
    copyTelemetryBtn: document.getElementById('btn-copy-telemetry'),
    copyConfigBtn: document.getElementById('btn-copy-config'),
    statusMain: document.getElementById('status-main'),
    statusScanTime: document.getElementById('status-scan-time'),
    statusMem: document.getElementById('status-mem'),
    desktopWindowsLayer: document.getElementById('desktop-windows-layer'),
    taskbarShellBtn: document.getElementById('taskbar-shell-btn'),
    taskbarShellMenu: document.getElementById('taskbar-shell-menu'),
    taskbarWindows: document.getElementById('taskbar-windows'),
    taskbarWinApps: document.getElementById('taskbar-win-apps'),
    taskbarWinPalette: document.getElementById('taskbar-win-palette'),
    taskbarClock: document.getElementById('taskbar-clock'),
    mobileAppsGrid: document.getElementById('mobile-apps-grid'),
    mobileClock: document.getElementById('mobile-clock'),
    mobileSettingsBtn: document.getElementById('mobile-settings-btn'),
    mobileSettingsMenu: document.getElementById('mobile-settings-menu'),
    appsLoadingOverlay: document.getElementById('apps-loading-overlay'),
    appsLoadingProgress: document.getElementById('apps-loading-progress')
  };

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */

  function nowStamp() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  const DISCOVERY_REQUEST_TIMEOUT_MS = 8000;

  function withRequestTimeout(request, timeoutMs) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timeoutId = null;
    const timeout = new Promise(function (_resolve, reject) {
      timeoutId = window.setTimeout(function () {
        if (controller) controller.abort();
        reject(new Error('Request timed out after ' + timeoutMs + ' ms'));
      }, timeoutMs);
    });
    const pendingRequest = Promise.resolve().then(function () {
      return request(controller ? controller.signal : undefined);
    });

    return Promise.race([pendingRequest, timeout]).finally(function () {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    });
  }

  const logListeners = new Set();
  const MAX_LOG_LINES = 200;
  const LOG_STORAGE_PREFIX = 'carnsi_system_log_v1';
  const LOG_SAVE_DEBOUNCE_MS = 900;
  let currentLogFilePath = null;
  let logSaveTimer = null;
  let logSaveStatus = 'Saved';
  let logSaveInFlight = false;

  function getLogStorageKey() {
    try {
      if (window.RCSession && typeof window.RCSession.getCurrentUser === 'function') {
        const user = window.RCSession.getCurrentUser();
        if (user && user.username) {
          return LOG_STORAGE_PREFIX + ':' + String(user.username).trim().toLowerCase();
        }
      }
    } catch (_err) {
      // Fallback to guest key
    }
    return LOG_STORAGE_PREFIX;
  }

  function makeSessionLogFilename() {
    const d = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return 'session-' +
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '_' +
      pad(d.getHours()) + '-' + pad(d.getMinutes()) + '-' + pad(d.getSeconds()) + '.log';
  }

  function getActiveLogsDir() {
    if (window.RCVirtualFiles && typeof window.RCVirtualFiles.getUserLogsRoot === 'function') {
      try {
        return window.RCVirtualFiles.getUserLogsRoot();
      } catch (_err) {
        // Fallback below
      }
    }
    return '/data/logs';
  }

  function ensureCurrentLogFilePath() {
    const dir = getActiveLogsDir();
    if (!currentLogFilePath || !currentLogFilePath.startsWith(dir + '/')) {
      currentLogFilePath = dir + '/' + makeSessionLogFilename();
    }
    return currentLogFilePath;
  }

  function persistLogToLocalStorage() {
    try {
      localStorage.setItem(getLogStorageKey(), JSON.stringify({
        lines: state.logLines,
        filePath: currentLogFilePath,
        updatedAt: Date.now()
      }));
    } catch (_err) {
      // Ignore storage quota or private mode errors
    }
  }

  function restorePersistedLogLines() {
    try {
      const raw = localStorage.getItem(getLogStorageKey());
      if (!raw) {
        state.logLines = [];
        currentLogFilePath = null;
      } else {
        const parsed = JSON.parse(raw);
        const lines = parsed && Array.isArray(parsed.lines)
          ? parsed.lines.filter(function (l) { return typeof l === 'string'; }).slice(-MAX_LOG_LINES)
          : [];
        state.logLines = lines;
        const dir = getActiveLogsDir();
        if (parsed && typeof parsed.filePath === 'string' && parsed.filePath.startsWith(dir + '/')) {
          currentLogFilePath = parsed.filePath;
        } else {
          currentLogFilePath = null;
        }
      }
    } catch (_err) {
      state.logLines = [];
      currentLogFilePath = null;
    }
    logSaveStatus = 'Saved';
    if (dom.discoveryLog) {
      dom.discoveryLog.textContent = state.logLines.join('\n');
      dom.discoveryLog.scrollTop = dom.discoveryLog.scrollHeight;
    }
    notifyLogListeners();
  }

  async function flushLogToVirtualFiles(opts) {
    if (logSaveTimer) {
      window.clearTimeout(logSaveTimer);
      logSaveTimer = null;
    }
    if (!window.RCVirtualFiles || typeof window.RCVirtualFiles.putFile !== 'function') {
      return null;
    }
    const force = Boolean(opts && opts.force);
    const linesSnapshot = (opts && Array.isArray(opts.lines)) ? opts.lines.slice() : state.logLines.slice();
    if (linesSnapshot.length === 0 && !force) {
      return null;
    }
    const targetPath = (opts && typeof opts.filePath === 'string' && opts.filePath)
      ? opts.filePath
      : ensureCurrentLogFilePath();
    if (logSaveInFlight && !force) {
      return null;
    }
    logSaveInFlight = true;
    logSaveStatus = 'Saving...';
    notifyLogListeners();
    try {
      const content = linesSnapshot.length > 0 ? linesSnapshot.join('\n') + '\n' : '';
      await window.RCVirtualFiles.putFile(targetPath, content, 'text/plain; charset=utf-8');
      logSaveStatus = 'Saved';
      persistLogToLocalStorage();
      notifyLogListeners();
      return targetPath;
    } catch (_err) {
      logSaveStatus = 'Local only';
      notifyLogListeners();
      return null;
    } finally {
      logSaveInFlight = false;
    }
  }

  function scheduleLogPersist() {
    persistLogToLocalStorage();
    if (logSaveTimer) {
      window.clearTimeout(logSaveTimer);
    }
    logSaveTimer = window.setTimeout(function () {
      logSaveTimer = null;
      flushLogToVirtualFiles();
    }, LOG_SAVE_DEBOUNCE_MS);
  }

  async function listSavedLogFiles() {
    if (!window.RCVirtualFiles || typeof window.RCVirtualFiles.listDirectory !== 'function') {
      return [];
    }
    try {
      const dir = getActiveLogsDir();
      const entries = await window.RCVirtualFiles.listDirectory(dir);
      return (Array.isArray(entries) ? entries : [])
        .filter(function (e) { return e && e.type === 'file' && /\.log$/i.test(e.name || ''); })
        .sort(function (a, b) {
          const dt = (b.updatedAt || 0) - (a.updatedAt || 0);
          if (dt !== 0) return dt;
          return String(b.name || '').localeCompare(String(a.name || ''));
        });
    } catch (_err) {
      return [];
    }
  }

  function notifyLogListeners() {
    logListeners.forEach(function (fn) {
      try {
        fn(state.logLines);
      } catch (_err) {
        // Ignore listener error
      }
    });
  }

  function clearLogLines() {
    if (state.logLines.length > 0) {
      const archivePath = ensureCurrentLogFilePath();
      const archiveLines = state.logLines.slice();
      flushLogToVirtualFiles({ force: true, filePath: archivePath, lines: archiveLines });
    }
    currentLogFilePath = null;
    state.logLines = [];
    if (dom.discoveryLog) {
      dom.discoveryLog.textContent = '';
    }
    logSaveStatus = 'Saved';
    persistLogToLocalStorage();
    notifyLogListeners();
  }

  function addLog(message) {
    state.logLines.push('[' + nowStamp() + '] ' + message);
    if (state.logLines.length > MAX_LOG_LINES) {
      state.logLines = state.logLines.slice(-MAX_LOG_LINES);
    }
    if (dom.discoveryLog) {
      dom.discoveryLog.textContent = state.logLines.join('\n');
      dom.discoveryLog.scrollTop = dom.discoveryLog.scrollHeight;
    }
    scheduleLogPersist();
    notifyLogListeners();
  }

  window.CarnSiHubLog = {
    append: function (line) {
      addLog(String(line == null ? '' : line));
    },
    listAiConversationLogs: async function () {
      if (window.CarnSiAiConversationLog && typeof window.CarnSiAiConversationLog.listProfileTranscripts === 'function') {
        return window.CarnSiAiConversationLog.listProfileTranscripts();
      }
      return [];
    }
  };

  function scheduleAiAuditArchiveCheck() {
    const runCheck = function () {
      try {
        const logMod = window.CarnSiAiConversationLog;
        const iam = window.RCIAM;
        const session = window.RCSession;
        if (!logMod || typeof logMod.checkAndRunMonthlyArchive !== 'function' || !iam || !session) return;
        const user = session.isAuthenticated && session.isAuthenticated() && session.getCurrentUser ? session.getCurrentUser() : null;
        if (!user || !user.username) return;
        const ctx = iam.getEffectiveContext(user.username);
        if (ctx && ctx.org && ctx.org.id) {
          logMod.checkAndRunMonthlyArchive(ctx.org.id).catch(function () { /* ignore */ });
        }
      } catch (_err) { /* ignore */ }
    };
    window.setTimeout(runCheck, 2000);
    window.setInterval(runCheck, 60 * 60 * 1000);
    window.addEventListener('carnsi:auth-changed', function () {
      window.setTimeout(runCheck, 500);
    });
  }
  scheduleAiAuditArchiveCheck();

  function setStatus(text) {
    if (dom.statusMain) {
      dom.statusMain.textContent = text;
    }
  }

  function slugToTitle(slug) {
    return slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, function (c) {
        return c.toUpperCase();
      });
  }

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '--';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatMs(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '--';
    return Math.round(ms) + ' ms';
  }

  function cleanTitle(rawTitle, slug) {
    if (!rawTitle) return slugToTitle(slug);
    const trimmed = rawTitle.replace(/\s+/g, ' ').trim();
    if (!trimmed) return slugToTitle(slug);
    // Strip trailing " — Riley Carney" if present while preserving meaningful subtitle
    return trimmed.replace(/\s+[—–-]\s+Riley Carney$/i, '').trim() || trimmed;
  }

  function getRepoIdentity() {
    const host = window.location.hostname || '';
    const match = host.match(/^([a-z0-9-]+)\.github\.io$/i);
    if (match) {
      const owner = match[1];
      const parts = (window.location.pathname || '/').split('/').filter(Boolean);
      // Project page vs user site
      if (parts.length > 0 && parts[0].toLowerCase() !== REPO_CONFIG.appsDir) {
        return { owner: owner, repo: parts[0] };
      }
      return { owner: owner, repo: owner + '.github.io' };
    }
    return { owner: REPO_CONFIG.owner, repo: REPO_CONFIG.repo };
  }

  function isInstalledApp(app) {
    return Boolean(app && (app.source === 'INSTALLED' || (window.AppStore && window.AppStore.isInstalledUrl(app.url))));
  }

  function getBuiltinSlugs() {
    const slugs = new Set();
    state.apps.forEach(function (a) {
      if (!isInstalledApp(a) && a.slug) slugs.add(a.slug);
    });
    OFFLINE_FALLBACK_APPS.forEach(function (a) {
      if (a && a.slug) slugs.add(a.slug);
    });
    Object.keys(BUILTIN_APP_TITLES).forEach(function (s) { slugs.add(s); });
    return Array.from(slugs);
  }

  function revokeSessionHolder(holder) {
    if (!holder) return;
    holder.seq = (holder.seq || 0) + 1;
    if (holder.session) {
      try { holder.session.revoke(); } catch (_ignore) { /* ignore */ }
      holder.session = null;
    }
  }

  const runnerSessionHolder = { session: null, seq: 0 };

  function mountIframeForApp(iframe, app, sessionHolder, opts) {
    if (!iframe || !app) return;
    const holder = sessionHolder || { session: null, seq: 0 };
    revokeSessionHolder(holder);
    const seq = holder.seq;
    const options = opts || {};

    if (!isInstalledApp(app)) {
      iframe.removeAttribute('sandbox');
      iframe.src = options.urlOverride || app.url;
      if (typeof options.onMounted === 'function') options.onMounted(null);
      return;
    }

    if (!window.AppLoader) {
      addLog('AppLoader unavailable; cannot mount installed app ' + app.slug);
      return;
    }

    const sandboxAttr = (app.allowStorage && window.AppLoader.SANDBOX_STORAGE_ATTR)
      ? window.AppLoader.SANDBOX_STORAGE_ATTR
      : window.AppLoader.SANDBOX_ATTR;
    iframe.setAttribute('sandbox', sandboxAttr);
    window.AppLoader.mountInstalledApp(app.slug).then(function (session) {
      if (holder.seq !== seq || !iframe.isConnected) {
        try { session.revoke(); } catch (_ignore) { /* ignore */ }
        return;
      }
      holder.session = session;
      const isFileProtocol = window.location && window.location.protocol === 'file:';
      if (isFileProtocol && session.entryHtml && 'srcdoc' in iframe) {
        iframe.removeAttribute('src');
        iframe.srcdoc = session.entryHtml;
      } else if (session.entryUrl) {
        iframe.removeAttribute('srcdoc');
        iframe.src = session.entryUrl;
      } else if (session.entryHtml && 'srcdoc' in iframe) {
        iframe.removeAttribute('src');
        iframe.srcdoc = session.entryHtml;
      }
      if (typeof options.onMounted === 'function') options.onMounted(session);
    }).catch(function (err) {
      if (holder.seq !== seq) return;
      const msg = err && err.message ? err.message : String(err);
      addLog('Failed to mount installed app ' + app.slug + ': ' + msg);
      if ('srcdoc' in iframe) {
        const safeMsg = msg
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
        iframe.srcdoc = '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\';"><body style="font-family:monospace;padding:16px;color:#9b2c2c;background:#fff5f5;">Failed to load app: ' + safeMsg + '</body>';
      }
      if (typeof options.onError === 'function') options.onError(err);
    });
  }

  function getAppGitHubUrl(app) {
    if (isInstalledApp(app)) return '#';
    const repoInfo = getRepoIdentity();
    const branch = app.branch && app.branch !== 'HEAD' ? app.branch : 'main';
    return (
      'https://github.com/' +
      encodeURIComponent(repoInfo.owner) +
      '/' +
      encodeURIComponent(repoInfo.repo) +
      '/tree/' +
      encodeURIComponent(branch) +
      '/' +
      encodeURIComponent(REPO_CONFIG.appsDir) +
      '/' +
      encodeURIComponent(app.slug)
    );
  }

  /* --------------------------------------------------------------------------
     Tier 1: GitHub Git Trees API Dynamic Discovery
     -------------------------------------------------------------------------- */

  function isExcludedDir(path) {
    if (typeof path !== 'string' || !path) return false;
    const normalized = path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
    for (let i = 0; i < REPO_CONFIG.excludedDirs.length; i++) {
      const excluded = REPO_CONFIG.excludedDirs[i].replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
      if (!excluded) continue;
      if (normalized === excluded || normalized.startsWith(excluded + '/')) {
        return true;
      }
    }
    return false;
  }

  function isSafeSlug(slug) {
    if (typeof slug !== 'string' || !slug || slug.length > 128) return false;
    if (slug === '.' || slug === '..' || slug.includes('..')) return false;
    if (slug.startsWith('.') || slug.startsWith('_')) return false;
    if (isExcludedDir(REPO_CONFIG.appsDir + '/' + slug)) return false;
    if (/[\\/?#\x00-\x1f\s]/.test(slug)) return false;
    return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug);
  }

  function isSafeEntry(entry) {
    if (typeof entry !== 'string' || !entry || entry.length > 256) return false;
    if (entry.includes('..') || /[\\?#\x00-\x1f\s]/.test(entry)) return false;
    if (entry.startsWith('/') || entry.endsWith('/')) return false;
    if (!/\.html?$/i.test(entry)) return false;
    const segments = entry.split('/');
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg === '.' || seg === '..') return false;
      if (seg.startsWith('.') || seg.startsWith('_')) return false;
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(seg)) return false;
    }
    return true;
  }

  function isSafeRelativeAppUrl(u) {
    if (typeof u !== 'string' || !u || u.length > 256) return false;
    if (/[\\?#\x00-\x1f\s]/.test(u) || /:\/\/|^javascript:/i.test(u)) return false;
    if (!/^(?:\.\/|\.\.\/)/.test(u)) return false;
    if (u.startsWith('../')) {
      const rest = u.slice(3);
      if (rest.includes('..') || !/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._/-]+\.html?$/i.test(rest)) return false;
      return true;
    }
    const rest = u.slice(2);
    if (rest.includes('..') || !/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._/-]+\.html?$/i.test(rest)) return false;
    return true;
  }

  function extractAppsFromTree(treeItems, branchName) {
    const prefix = REPO_CONFIG.appsDir + '/';
    const grouped = new Map();

    for (let i = 0; i < treeItems.length; i++) {
      const item = treeItems[i];
      if (!item || item.type !== 'blob' || typeof item.path !== 'string') continue;
      if (isExcludedDir(item.path)) continue;
      if (!item.path.startsWith(prefix)) continue;

      const rest = item.path.slice(prefix.length);
      const segments = rest.split('/');
      // Require a subdirectory under apps/ (ignore apps/index.html, apps/apps.js, etc.)
      if (segments.length < 2) continue;

      const slug = segments[0];
      if (!isSafeSlug(slug)) continue;

      const relPath = segments.slice(1).join('/');
      if (!grouped.has(slug)) {
        grouped.set(slug, {
          slug: slug,
          files: [],
          totalBytes: 0,
          hasManifest: false
        });
      }
      const bucket = grouped.get(slug);
      bucket.files.push({
        relPath: relPath,
        depth: segments.length - 1,
        size: typeof item.size === 'number' ? item.size : 0
      });
      bucket.totalBytes += typeof item.size === 'number' ? item.size : 0;
      if (relPath.toLowerCase() === 'app.json') {
        bucket.hasManifest = true;
      }
    }

    const discovered = [];
    grouped.forEach(function (bucket) {
      const htmlFiles = bucket.files.filter(function (f) {
        return isSafeEntry(f.relPath);
      });
      if (htmlFiles.length === 0) return;

      // Priority: root index.html > root *.html (largest first) > shallowest index.html > shallowest *.html
      htmlFiles.sort(function (a, b) {
        const aRootIndex = a.relPath.toLowerCase() === 'index.html' ? 0 : 1;
        const bRootIndex = b.relPath.toLowerCase() === 'index.html' ? 0 : 1;
        if (aRootIndex !== bRootIndex) return aRootIndex - bRootIndex;

        if (a.depth !== b.depth) return a.depth - b.depth;

        const aIsIndex = /(^|\/)index\.html?$/i.test(a.relPath) ? 0 : 1;
        const bIsIndex = /(^|\/)index\.html?$/i.test(b.relPath) ? 0 : 1;
        if (aIsIndex !== bIsIndex) return aIsIndex - bIsIndex;

        if (b.size !== a.size) return b.size - a.size;
        return a.relPath.localeCompare(b.relPath);
      });

      discovered.push({
        slug: bucket.slug,
        entry: htmlFiles[0].relPath,
        fileCount: bucket.files.length,
        folderBytes: bucket.totalBytes,
        hasManifest: bucket.hasManifest,
        branch: branchName,
        source: 'GH-TREE',
        sourceDetail: 'GITHUB'
      });
    });

    return discovered;
  }

  async function discoverFromGitHub(bypassCache) {
    const repoInfo = getRepoIdentity();

    if (!bypassCache) {
      try {
        const raw = sessionStorage.getItem(REPO_CONFIG.cacheKey);
        if (raw) {
          const cached = JSON.parse(raw);
          if (
            cached &&
            typeof cached === 'object' &&
            typeof cached.ts === 'number' &&
            Number.isFinite(cached.ts) &&
            Date.now() - cached.ts >= 0 &&
            Date.now() - cached.ts < REPO_CONFIG.cacheTtlMs &&
            Array.isArray(cached.apps) &&
            cached.apps.length > 0
          ) {
            const cachedBranch =
              typeof cached.branch === 'string' && /^[A-Za-z0-9._/-]{1,64}$/.test(cached.branch)
                ? cached.branch
                : 'main';
            const validApps = [];
            for (let i = 0; i < cached.apps.length; i++) {
              const item = cached.apps[i];
              if (!item || typeof item !== 'object') continue;
              if (!isSafeSlug(item.slug) || !isSafeEntry(item.entry)) continue;
              validApps.push({
                slug: item.slug,
                entry: item.entry,
                fileCount: typeof item.fileCount === 'number' && Number.isFinite(item.fileCount) ? item.fileCount : null,
                folderBytes: typeof item.folderBytes === 'number' && Number.isFinite(item.folderBytes) ? item.folderBytes : null,
                hasManifest: Boolean(item.hasManifest),
                branch:
                  typeof item.branch === 'string' && /^[A-Za-z0-9._/-]{1,64}$/.test(item.branch)
                    ? item.branch
                    : cachedBranch,
                source: 'GH-TREE',
                sourceDetail: 'GITHUB'
              });
            }
            if (validApps.length > 0) {
              addLog('GitHub cache hit (' + validApps.length + ' apps from ' + cachedBranch + ')');
              return { apps: validApps, label: 'GitHub' };
            }
          }
        }
      } catch (_err) {
        // Ignore storage errors
      }
    }

    for (let i = 0; i < REPO_CONFIG.branches.length; i++) {
      const branch = REPO_CONFIG.branches[i];
      const url =
        'https://api.github.com/repos/' +
        encodeURIComponent(repoInfo.owner) +
        '/' +
        encodeURIComponent(repoInfo.repo) +
        '/git/trees/' +
        encodeURIComponent(branch) +
        '?recursive=1';

      try {
        addLog('Querying GitHub tree: ' + repoInfo.owner + '/' + repoInfo.repo + '@' + branch);
        const result = await withRequestTimeout(async function (signal) {
          const resp = await fetch(url, {
            headers: { Accept: 'application/vnd.github+json' },
            cache: bypassCache ? 'no-store' : 'default',
            referrerPolicy: 'no-referrer',
            signal: signal
          });
          return { resp: resp, data: resp.ok ? await resp.json() : null };
        }, DISCOVERY_REQUEST_TIMEOUT_MS);
        const resp = result.resp;

        if (resp.status === 403) {
          addLog('GitHub API rate limit reached (HTTP 403); falling back to local discovery');
          return { apps: [], label: null };
        }
        if (!resp.ok) {
          addLog('Branch ' + branch + ' returned HTTP ' + resp.status);
          continue;
        }

        const data = result.data;
        if (!data || !Array.isArray(data.tree)) continue;

        const apps = extractAppsFromTree(data.tree, branch);
        if (apps.length > 0) {
          addLog('GitHub tree discovered ' + apps.length + ' app(s) on ' + branch);
          try {
            sessionStorage.setItem(
              REPO_CONFIG.cacheKey,
              JSON.stringify({ ts: Date.now(), branch: branch, apps: apps })
            );
          } catch (_e) {
            // Ignore quota errors
          }
          return { apps: apps, label: 'GitHub API (' + branch + ')' };
        }
        addLog('No ./apps/ subdirectories on branch ' + branch);
      } catch (err) {
        addLog('GitHub API unreachable (' + (err && err.message ? err.message : 'network error') + ')');
        return { apps: [], label: null };
      }
    }

    return { apps: [], label: null };
  }

  /* --------------------------------------------------------------------------
     Tier 2: Same-Origin Site Link Crawler (../index.html)
     -------------------------------------------------------------------------- */

  async function discoverFromSiteLinks() {
    if (window.location.protocol === 'file:') {
      addLog('file:// protocol detected; skipping same-origin HTML crawl');
      return { apps: [], label: null };
    }

    try {
      addLog('Crawling ../index.html for ./apps/ links...');
      const result = await withRequestTimeout(async function (signal) {
        const resp = await fetch('../index.html', { cache: 'no-cache', signal: signal });
        return { resp: resp, html: resp.ok ? await resp.text() : '' };
      }, DISCOVERY_REQUEST_TIMEOUT_MS);
      const resp = result.resp;
      if (!resp.ok) {
        addLog('Site crawl skipped (../index.html HTTP ' + resp.status + ')');
        return { apps: [], label: null };
      }

      const html = result.html;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const anchors = doc.querySelectorAll('a[href]');
      const found = new Map();

      anchors.forEach(function (a) {
        const href = (a.getAttribute('href') || '').trim();
        if (!href) return;

        // Match apps/<slug>/<entry.html> or apps/<slug>/
        const match = href.match(/^(?:\.\/|\/)?apps\/([^/?#]+)(?:\/([^?#]+))?$/i);
        if (!match) return;

        const slug = match[1];
        if (!isSafeSlug(slug) || /\.html?$/i.test(slug)) return;

        let entry = match[2] || 'index.html';
        if (entry.endsWith('/')) entry += 'index.html';
        if (!isSafeEntry(entry)) return;

        if (!found.has(slug)) {
          const linkLabel = (a.textContent || '').replace(/\s+/g, ' ').trim();
          found.set(slug, {
            slug: slug,
            entry: entry,
            linkLabel: linkLabel || null,
            source: 'SITE-CRAWL',
            sourceDetail: 'Crawled ../index.html'
          });
        }
      });

      const list = Array.from(found.values());
      if (list.length > 0) {
        addLog('Site link crawl found ' + list.length + ' local app(s)');
        return { apps: list, label: 'Site Link Crawl' };
      }
    } catch (err) {
      addLog('Site link crawl failed (' + (err && err.message ? err.message : 'error') + ')');
    }

    return { apps: [], label: null };
  }

  /* --------------------------------------------------------------------------
     Tier 3: Live Same-Origin HTML Introspection & Benchmarking
     -------------------------------------------------------------------------- */

  async function discoverFromAppsIndex() {
    if (window.location.protocol === 'file:') {
      return { apps: [], label: null };
    }
    try {
      const result = await withRequestTimeout(async function (signal) {
        const resp = await fetch('./apps-index.json', { cache: 'default', signal: signal });
        return { ok: resp.ok, data: resp.ok ? await resp.json() : null };
      }, DISCOVERY_REQUEST_TIMEOUT_MS);
      if (!result.ok || !result.data || !Array.isArray(result.data.apps)) {
        return { apps: [], label: null };
      }
      const list = [];
      for (let i = 0; i < result.data.apps.length; i++) {
        const item = result.data.apps[i];
        if (!item || typeof item !== 'object') continue;
        if (!isSafeSlug(item.slug) || !isSafeEntry(item.entry)) continue;
        list.push({
          slug: item.slug,
          entry: item.entry,
          url: isSafeRelativeAppUrl(item.url) ? item.url : null,
          plugin: Boolean(item.plugin),
          fileCount: typeof item.fileCount === 'number' && Number.isFinite(item.fileCount) ? item.fileCount : null,
          folderBytes: typeof item.folderBytes === 'number' && Number.isFinite(item.folderBytes) ? item.folderBytes : null,
          entryBytes: typeof item.entryBytes === 'number' && Number.isFinite(item.entryBytes) ? item.entryBytes : null,
          hasManifest: Boolean(item.hasManifest),
          title: typeof item.title === 'string' ? item.title : '',
          description: typeof item.description === 'string' ? item.description : '',
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          source: 'INDEX',
          sourceDetail: 'Prebuilt Index'
        });
      }
      if (list.length > 0) {
        addLog('Loaded ' + list.length + ' app(s) from ./apps-index.json');
        return { apps: list, label: 'Prebuilt Index' };
      }
    } catch (err) {
      addLog('Prebuilt apps-index.json unavailable (' + (err && err.message ? err.message : 'error') + ')');
    }
    return { apps: [], label: null };
  }

  function buildRecordFromIndexItem(item) {
    const rawTitle = item.title || '';
    const title = APP_TITLES[item.slug] || (rawTitle ? cleanTitle(rawTitle, item.slug) : slugToTitle(item.slug));
    const description = APP_DESCRIPTIONS[item.slug] || item.description || '';
    const tags = (APP_TAGS[item.slug] && APP_TAGS[item.slug].length > 0)
      ? APP_TAGS[item.slug].slice()
      : (Array.isArray(item.tags) && item.tags.length > 0 ? item.tags.slice() : ['App']);
    return {
      slug: item.slug,
      entry: item.entry,
      url: isSafeRelativeAppUrl(item.url) ? item.url : ('./' + item.slug + '/' + item.entry),
      plugin: Boolean(item.plugin),
      title: title,
      description: description,
      fileCount: typeof item.fileCount === 'number' ? item.fileCount : null,
      folderBytes: typeof item.folderBytes === 'number' ? item.folderBytes : null,
      entryBytes: typeof item.entryBytes === 'number' ? item.entryBytes : null,
      latencyMs: null,
      httpStatus: 200,
      ok: true,
      cspNote: 'Standard',
      tags: tags,
      scriptCount: null,
      branch: null,
      source: 'INDEX',
      sourceDetail: 'Prebuilt Index'
    };
  }

  async function introspectApp(seed, bypassCache) {
    const relUrl = isSafeRelativeAppUrl(seed.url) ? seed.url : ('./' + seed.slug + '/' + seed.entry);
    const record = {
      slug: seed.slug,
      entry: seed.entry,
      url: relUrl,
      plugin: Boolean(seed.plugin),
      title: APP_TITLES[seed.slug] || seed.linkLabel || slugToTitle(seed.slug),
      description: APP_DESCRIPTIONS[seed.slug] || '',
      fileCount: typeof seed.fileCount === 'number' ? seed.fileCount : null,
      folderBytes: typeof seed.folderBytes === 'number' ? seed.folderBytes : null,
      entryBytes: null,
      latencyMs: null,
      httpStatus: null,
      ok: false,
      cspNote: 'Standard',
      tags: (APP_TAGS[seed.slug] || []).slice(),
      scriptCount: null,
      branch: seed.branch || null,
      source: seed.source || 'DISCOVERED',
      sourceDetail: seed.sourceDetail || seed.source || 'Live Scan'
    };

    if (window.location.protocol === 'file:') {
      record.httpStatus = 'FILE://';
      record.ok = true;
      record.description = APP_DESCRIPTIONS[seed.slug] || 'Local file mode — open directly or serve over HTTP for live metadata probe.';
      return record;
    }

    const t0 = performance.now();
    const fetchCacheMode = bypassCache ? 'no-cache' : 'default';
    try {
      const result = await withRequestTimeout(async function (signal) {
        let resp = await fetch(relUrl, { cache: fetchCacheMode, signal: signal });
        let url = relUrl;
        if (!resp.ok) {
          const fallbackUrl = './' + seed.slug + '/index.html';
          if (relUrl !== fallbackUrl) {
            const fbResp = await fetch(fallbackUrl, { cache: fetchCacheMode, signal: signal });
            if (fbResp.ok) {
              resp = fbResp;
              url = fallbackUrl;
            }
          }
        }
        return { resp: resp, url: url, html: await resp.text() };
      }, DISCOVERY_REQUEST_TIMEOUT_MS);
      const resp = result.resp;
      if (result.url !== relUrl) {
        record.entry = 'index.html';
        record.url = result.url;
      }
      const html = result.html;
      const t1 = performance.now();

      record.latencyMs = Math.max(0.5, t1 - t0);
      record.httpStatus = resp.status;
      record.ok = resp.ok;
      record.entryBytes = new TextEncoder().encode(html).length;

      if (resp.ok) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const rawTitle = doc.querySelector('title') ? doc.querySelector('title').textContent : '';
        if (APP_TITLES[seed.slug]) {
          record.title = APP_TITLES[seed.slug];
        } else {
          record.title = cleanTitle(rawTitle, seed.slug);
          if (seed.linkLabel && record.title.toLowerCase() === seed.slug.toLowerCase() && seed.linkLabel.toLowerCase() !== record.title.toLowerCase()) {
            record.title = record.title + ' — ' + seed.linkLabel;
          }
        }

        if (APP_DESCRIPTIONS[seed.slug]) {
          record.description = APP_DESCRIPTIONS[seed.slug];
        } else {
          const metaDesc = doc.querySelector('meta[name="description"]');
          if (metaDesc && metaDesc.getAttribute('content')) {
            record.description = metaDesc.getAttribute('content').replace(/\s+/g, ' ').trim();
          } else {
            // Synthesize clean description from primary non-sidebar heading when meta description is absent
            const heading = doc.querySelector('main h1, header h1, h1');
            const headingText = heading ? heading.textContent.replace(/\s+/g, ' ').trim() : '';
            if (headingText && headingText.length >= 16 && headingText.toLowerCase() !== record.title.toLowerCase()) {
              record.description = headingText;
            } else {
              record.description = 'Self-contained web application located at ./' + seed.slug + '/' + seed.entry;
            }
          }
        }

        const cspMeta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
        if (cspMeta) {
          const content = cspMeta.getAttribute('content') || '';
          if (/connect-src\s+'none'/i.test(content)) {
            record.cspNote = 'Zero-Network CSP';
          } else {
            record.cspNote = 'Strict CSP';
          }
        } else {
          record.cspNote = 'Unrestricted';
        }

        record.scriptCount = doc.querySelectorAll('script').length;

        const metaTags = doc.querySelector('meta[name="app-tags"]');
        if (metaTags && metaTags.getAttribute('content')) {
          const parsedTags = metaTags.getAttribute('content')
            .split(',')
            .map(function (t) { return t.trim(); })
            .filter(Boolean);
          if (parsedTags.length > 0) record.tags = parsedTags;
        }
      } else {
        record.description = 'Entry file returned HTTP ' + resp.status;
      }
    } catch (_err) {
      record.latencyMs = Math.max(0.5, performance.now() - t0);
      record.httpStatus = 'ERR';
      record.ok = false;
      record.description = 'Unable to probe entry HTML.';
    }

    // Optional per-app app.json manifest (only fetched when known to exist in Git tree)
    if (seed.hasManifest) {
      try {
        const manifestResult = await withRequestTimeout(async function (signal) {
          const mResp = await fetch('./' + seed.slug + '/app.json', { cache: bypassCache ? 'no-cache' : 'default', signal: signal });
          return { ok: mResp.ok, manifest: mResp.ok ? await mResp.json() : null };
        }, DISCOVERY_REQUEST_TIMEOUT_MS);
        if (manifestResult.ok) {
          const manifest = manifestResult.manifest;
          if (manifest.name && !APP_TITLES[seed.slug]) record.title = String(manifest.name);
          if (manifest.description && !APP_DESCRIPTIONS[seed.slug]) record.description = String(manifest.description);
          if (Array.isArray(manifest.tags) && manifest.tags.length > 0) {
            record.tags = manifest.tags.map(String);
          } else if (manifest.tag) {
            record.tags = [String(manifest.tag)];
          }
        }
      } catch (_ignore) {
        // Non-fatal
      }
    }

    if (!record.tags || record.tags.length === 0) {
      record.tags = ['App'];
    }

    return record;
  }

  /* --------------------------------------------------------------------------
     Master Scan Pipeline
     -------------------------------------------------------------------------- */

  let appsLoadingHideTimer = null;
  const APPS_LOADING_EXTRA_MS = 0;

  function setAppsLoading(isLoading) {
    if (appsLoadingHideTimer !== null) {
      clearTimeout(appsLoadingHideTimer);
      appsLoadingHideTimer = null;
    }
    if (isLoading) {
      if (dom.appsLoadingOverlay) dom.appsLoadingOverlay.hidden = false;
      document.body.classList.add('is-apps-loading');
      return;
    }
    appsLoadingHideTimer = window.setTimeout(function () {
      appsLoadingHideTimer = null;
      if (dom.appsLoadingOverlay) dom.appsLoadingOverlay.hidden = true;
      document.body.classList.remove('is-apps-loading');
    }, APPS_LOADING_EXTRA_MS);
  }

  function setAppsLoadingProgress(loaded, total) {
    if (!dom.appsLoadingProgress) return;
    const t = Number(total) > 0 ? Math.floor(Number(total)) : OFFLINE_FALLBACK_APPS.length;
    const l = Math.max(0, Math.min(t, Math.floor(Number(loaded) || 0)));
    dom.appsLoadingProgress.textContent = l + '/' + t;
  }

  let didInitialAutoOpen = false;

  async function scanApplications(bypassCache) {
    setStatus('Scanning ./apps/ directory...');
    setAppsLoadingProgress(0, OFFLINE_FALLBACK_APPS.length);
    setAppsLoading(true);
    dom.rescanBtn.disabled = true;

    try {
      const activeSources = [];
      let probed = [];

      if (IS_BLANK_SYSTEM_ONLY) {
        activeSources.push('System Only (Blank Export)');
        setAppsLoadingProgress(0, 0);
        addLog('Blank site mode: skipping built-in app discovery (system apps only).');
      } else {
        const indexResult = !bypassCache ? await discoverFromAppsIndex() : { apps: [], label: null };
        if (indexResult.apps.length > 0) {
          activeSources.push(indexResult.label);
          probed = indexResult.apps.map(buildRecordFromIndexItem);
          setAppsLoadingProgress(probed.length, probed.length);
        } else {
          const merged = new Map();

          // Run GitHub Tree API only on explicit refresh or when prebuilt index is unavailable
          const [ghResult, crawlResult] = await Promise.all([
            discoverFromGitHub(bypassCache),
            discoverFromSiteLinks()
          ]);

          if (ghResult.apps.length > 0) {
            activeSources.push(ghResult.label);
            ghResult.apps.forEach(function (app) {
              merged.set(app.slug, app);
            });
          }

          if (crawlResult.apps.length > 0) {
            activeSources.push(crawlResult.label);
            crawlResult.apps.forEach(function (app) {
              if (merged.has(app.slug)) {
                // Enrich GitHub entry with linkLabel if present
                const existing = merged.get(app.slug);
                if (!existing.linkLabel && app.linkLabel) {
                  existing.linkLabel = app.linkLabel;
                }
              } else {
                merged.set(app.slug, app);
              }
            });
          }

          if (merged.size === 0) {
            addLog('No live sources returned apps; engaging offline fallback seeds');
            activeSources.push('Offline Fallback');
            OFFLINE_FALLBACK_APPS.forEach(function (app) {
              merged.set(app.slug, Object.assign({}, app, { sourceDetail: 'Offline Fallback Seed' }));
            });
          } else {
            let localAdded = 0;
            const isFileProtocol = window.location.protocol === 'file:';
            OFFLINE_FALLBACK_APPS.forEach(function (app) {
              if (!merged.has(app.slug)) {
                merged.set(app.slug, Object.assign({}, app, { sourceDetail: 'Local Registry Seed' }));
                localAdded++;
              } else if (isFileProtocol) {
                merged.get(app.slug).entry = app.entry;
              }
            });
            if (localAdded > 0) {
              activeSources.push('Local Registry');
              addLog('Merged ' + localAdded + ' local registry app(s) not yet on remote tree');
            }
          }

          const candidates = Array.from(merged.values());
          addLog('Introspecting ' + candidates.length + ' discovered application(s)...');

          let loadedCount = 0;
          const totalCount = candidates.length;
          setAppsLoadingProgress(0, totalCount);

          probed = await Promise.all(candidates.map(function (candidate) {
            return introspectApp(candidate, bypassCache).then(function (result) {
              loadedCount += 1;
              setAppsLoadingProgress(loadedCount, totalCount);
              return result;
            });
          }));
        }

        if (BLANK_SITE_CFG && Array.isArray(BLANK_SITE_CFG.includedApps)) {
          const allowedSlugSet = new Set(BLANK_SITE_CFG.includedApps.map(function (s) {
            return String(s || '').trim().toLowerCase();
          }));
          probed = probed.filter(function (a) {
            return a && allowedSlugSet.has(String(a.slug || '').toLowerCase());
          });
        }
      }
      const builtinSlugSet = new Set(
        IS_BLANK_SYSTEM_ONLY
          ? []
          : probed.map(function (a) { return String(a.slug).toLowerCase(); })
      );
      if (!IS_BLANK_SYSTEM_ONLY) {
        Object.keys(BUILTIN_APP_TITLES).forEach(function (s) { builtinSlugSet.add(s.toLowerCase()); });
      }

      if (window.AppStore && typeof window.AppStore.list === 'function') {
        try {
          const installedRecords = await window.AppStore.list();
          let installedCount = 0;
          installedRecords.forEach(function (rec) {
            if (!rec || !rec.slug) return;
            if (builtinSlugSet.has(String(rec.slug).toLowerCase())) return;
            if (rec.iconBlob && window.AppLoader) {
              window.AppLoader.cacheInstalledIcon(rec.slug, rec.iconBlob);
            }
            const tags = Array.isArray(rec.tags) ? rec.tags.slice() : [];
            if (!tags.some(function (t) { return String(t).toLowerCase() === 'installed'; })) {
              tags.unshift('Installed');
            }
            probed.push({
              slug: rec.slug,
              entry: rec.entry || 'index.html',
              url: window.AppStore.makeInstalledUrl(rec.slug),
              title: rec.name || slugToTitle(rec.slug),
              version: rec.version || '1.0.0',
              description: rec.description || ('Installed ZIP application (' + (rec.fileCount || 0) + ' file(s)).'),
              fileCount: typeof rec.fileCount === 'number' ? rec.fileCount : null,
              folderBytes: typeof rec.sizeBytes === 'number' ? rec.sizeBytes : null,
              entryBytes: typeof rec.sizeBytes === 'number' ? rec.sizeBytes : null,
              latencyMs: 0,
              httpStatus: 'LOCAL',
              ok: true,
              cspNote: 'Sandboxed Blob',
              tags: tags,
              scriptCount: null,
              branch: null,
              source: 'INSTALLED',
              sourceDetail: 'Installed (.zip / .html / IndexedDB)',
              iconPath: rec.iconPath || null,
              installedAt: rec.installedAt || 0,
              allowStorage: Boolean(rec.allowStorage)
            });
            installedCount += 1;
          });
          if (installedCount > 0) {
            activeSources.push('Installed (IndexedDB)');
            addLog('Loaded ' + installedCount + ' installed ZIP application(s) from IndexedDB');
          }
        } catch (err) {
          addLog('Could not load installed apps: ' + (err && err.message ? err.message : String(err)));
        }
      }

      applyAppCustomTitles(probed);
      setAppsLoadingProgress(probed.length, probed.length);
      state.apps = probed;
      if (!hasSavedHiddenApps) {
        applyDefaultHiddenApps(state.apps);
      }
      state.discoverySources = activeSources;
      state.lastScanDate = new Date();

      if (!state.selectedSlug || !state.apps.some(function (a) { return a.slug === state.selectedSlug; })) {
        const sorted = getVisibleApps();
        state.selectedSlug = sorted.length > 0 ? sorted[0].slug : null;
      }

      if (dom.statusScanTime) {
        dom.statusScanTime.textContent = 'SCAN: ' + nowStamp();
      }

      renderAll(Boolean(bypassCache));

      setStatus('Ready');
      addLog('Scan complete: ' + state.apps.length + ' apps ready.');

      // Auto-open if ?app=<slug> is present in query string (initial boot only)
      if (!didInitialAutoOpen) {
        didInitialAutoOpen = true;
        const params = new URLSearchParams(window.location.search);
        const requestedSlug = params.get('app');
        if (requestedSlug === 'statistics') {
          if (isMobileViewport()) {
            openMobileStatisticsOverlay();
          } else {
            openStatisticsWindow();
          }
        } else if (requestedSlug === 'log') {
          if (isMobileViewport()) {
            openMobileLogOverlay();
          } else {
            openLogWindow();
          }
        } else if (requestedSlug === 'activity-monitor') {
          openActivityMonitorWindow();
        } else if (requestedSlug === 'manager') {
          openAppManagerWindow();
        } else if (requestedSlug === 'marketplace') {
          openMarketplaceWindow();
        } else if (requestedSlug) {
          const target = state.apps.find(function (a) { return a.slug === requestedSlug; });
          if (target) {
            if (isMobileViewport()) {
              openMobileAppOverlay(target);
            } else {
              openAppWindow(target.slug);
            }
          }
        }
      }
    } finally {
      dom.rescanBtn.disabled = false;
      setAppsLoading(false);
    }
  }

  /* --------------------------------------------------------------------------
     Filtering & Sorting
     -------------------------------------------------------------------------- */

  const APP_USES_DB = 'carnsi_apps_usage_db';
  const APP_USES_STORE = 'uses';
  const APP_USES_FALLBACK_KEY = 'carnsi_apps_uses_fallback_v1';
  const APP_STATS_STORE = 'stats';
  const APP_ACTIVITY_STORE = 'activity';

  function openAppUsesDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(APP_USES_DB, 3);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(APP_USES_STORE)) {
          db.createObjectStore(APP_USES_STORE, { keyPath: 'slug' });
        }
        if (!db.objectStoreNames.contains(APP_STATS_STORE)) {
          db.createObjectStore(APP_STATS_STORE, { keyPath: 'slug' });
        }
        if (!db.objectStoreNames.contains(APP_ACTIVITY_STORE)) {
          db.createObjectStore(APP_ACTIVITY_STORE, { keyPath: 'slug' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Failed to open app usage database')); };
    });
  }

  function readFallbackAppUses() {
    try {
      const raw = localStorage.getItem(APP_USES_FALLBACK_KEY);
      if (!raw) return Object.create(null);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return Object.create(null);
      }
      const out = Object.create(null);
      Object.keys(parsed).forEach(function (slug) {
        const val = Number(parsed[slug]);
        if (Number.isFinite(val) && val > 0) out[slug] = Math.floor(val);
      });
      return out;
    } catch (_err) {
      return Object.create(null);
    }
  }

  function writeFallbackAppUses(map) {
    try {
      const plain = {};
      Object.keys(map).forEach(function (slug) {
        if (map[slug] > 0) plain[slug] = map[slug];
      });
      localStorage.setItem(APP_USES_FALLBACK_KEY, JSON.stringify(plain));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  function getAppUses(slug) {
    if (!slug) return 0;
    const val = Number(state.appUses[slug]);
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  }

  async function loadAppUses() {
    let loaded = null;
    try {
      const db = await openAppUsesDb();
      loaded = await new Promise(function (resolve, reject) {
        const tx = db.transaction(APP_USES_STORE, 'readonly');
        const req = tx.objectStore(APP_USES_STORE).getAll();
        req.onsuccess = function () {
          db.close();
          const map = Object.create(null);
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.forEach(function (row) {
            if (row && row.slug && Number(row.count) > 0) {
              map[row.slug] = Math.floor(Number(row.count));
            }
          });
          resolve(map);
        };
        req.onerror = function () {
          db.close();
          reject(req.error || new Error('Read failed'));
        };
      });
    } catch (_err) {
      loaded = readFallbackAppUses();
    }

    if (loaded) {
      Object.keys(loaded).forEach(function (slug) {
        const current = getAppUses(slug);
        state.appUses[slug] = Math.max(current, loaded[slug]);
        if (typeof syncStatOpensFromUses === 'function') {
          syncStatOpensFromUses(slug, state.appUses[slug]);
        }
      });
      if (state.apps.length > 0) {
        renderTable();
        renderInspector();
        renderDesktopAppIcons();
      }
    }
  }

  function recordAppUse(slug) {
    if (!slug) return;
    const nextCount = getAppUses(slug) + 1;
    state.appUses[slug] = nextCount;
    const record = { slug: slug, count: nextCount, lastOpened: Date.now() };
    writeFallbackAppUses(state.appUses);
    recordStatOpen(slug, record.lastOpened);

    openAppUsesDb().then(function (db) {
      try {
        const tx = db.transaction(APP_USES_STORE, 'readwrite');
        tx.objectStore(APP_USES_STORE).put(record);
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Fallback already persisted to localStorage
    });
  }

  /* --------------------------------------------------------------------------
     User Statistics Tracker (Opens, Time Spent, Clicks, Keystrokes)
     -------------------------------------------------------------------------- */

  const APP_STATS_STORAGE_KEY = 'carnsi_apps_stats_v1';
  const BUILTIN_APP_TITLES = {
    apps: 'carn.si/apps',
    files: 'Files',
    mobile: 'Mobile',
    statistics: 'Statistics',
    log: 'Log',
    'activity-monitor': 'Activity Monitor',
    'linux-shell': 'Shell',
    'manager': 'Manager',
    'marketplace': 'Marketplace'
  };
  const appStats = Object.create(null);
  const statsListeners = new Set();
  const externalAppWindows = new Map();
  let appStatsDirty = false;
  const dirtyStatSlugs = new Set();
  const APP_STATS_SAVE_INTERVAL_MS = 30000;
  let appStatsLastSaveAt = 0;
  let appStatsEpoch = 0;
  let activeStatTickAt = Date.now();
  let appStatsStarted = false;
  let mobileStatsOpen = false;
  let simStatsOpen = false;
  let simActiveAppSlug = null;

  function pruneClosedExternalWindows() {
    let removed = false;
    externalAppWindows.forEach(function (entry, winKey) {
      if (!entry.win || entry.win.closed) {
        if (externalAppWindows.delete(winKey) && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function' && entry.slug) {
          window.RCSecureStore.closeAppScope(entry.slug);
        }
        removed = true;
      }
    });
    return removed;
  }

  function closeExternalAppWindow(entry) {
    if (!entry) return;
    try {
      if (entry.win && !entry.win.closed) {
        const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
        try {
          entry.win.postMessage({ type: 'carnsi:external-close', slug: entry.slug }, isOpaque ? '*' : window.location.origin);
        } catch (_ignore) {
          // Fallback to direct close below
        }
        entry.win.close();
      }
    } catch (_err) {
      // Ignore if browser blocks close
    }
    if (externalAppWindows.delete(entry.windowKey) && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function' && entry.slug) {
      window.RCSecureStore.closeAppScope(entry.slug);
    }
    if (typeof notifyActivityListeners === 'function') notifyActivityListeners();
  }

  function bindExternalWindowFallback(entry) {
    if (!entry || !entry.win || entry.win.closed) return;
    let doc = null;
    let href = '';
    try {
      doc = entry.win.document;
      href = String((entry.win.location && entry.win.location.href) || '');
    } catch (_err) {
      // Cross-origin (including file:// in Chromium): rely on postMessage from app-telemetry.js
      return;
    }
    if (!doc || !href || href === 'about:blank') return;
    if (entry.boundDoc === doc || doc.__carnsiStatsBound) {
      entry.boundDoc = doc;
      return;
    }
    doc.__carnsiStatsBound = true;
    entry.boundDoc = doc;
    doc.addEventListener('click', function () {
      recordStatClick(entry.slug);
      entry.clicks += 1;
    }, true);
    doc.addEventListener('keydown', function (e) {
      if (e && e.repeat) return;
      recordStatKeystroke(entry.slug);
      entry.keystrokes += 1;
    }, true);
  }

  function openAppInNewWindow(app) {
    if (!app || !app.url || isInstalledApp(app)) return null;
    if (isAppAuthRequired(app.slug)) {
      promptAuthThen(app.slug, app.title || app.slug, function () {
        openAppInNewWindow(app);
      });
      return null;
    }
    if (!checkIamAppAccess(app.slug)) return null;
    recordAppUse(app.slug);
    renderTable();
    renderInspector();

    const winKey = 'ext:' + app.slug;
    const existing = externalAppWindows.get(winKey);
    if (existing && existing.win && !existing.win.closed) {
      try {
        existing.win.focus();
      } catch (_err) {
        // Ignore
      }
      return existing.win;
    }

    const doOpenPopup = function () {
      let isCrossOrigin = false;
      try {
        isCrossOrigin = new URL(app.url, window.location.href).origin !== window.location.origin;
      } catch (_err) {
        isCrossOrigin = true;
      }
      const popup = isCrossOrigin
        ? window.open(app.url, 'carnsi_app_' + app.slug, 'noopener,noreferrer')
        : window.open(app.url, 'carnsi_app_' + app.slug);
      if (isCrossOrigin) {
        addLog('Opened external app ' + app.title + ' with noopener,noreferrer');
        return null;
      }
      if (!popup) {
        addLog('Popup blocked when opening ' + app.title + ' in a new window');
        return null;
      }

      const now = Date.now();
      const entry = {
        windowKey: winKey,
        slug: app.slug,
        title: app.title || getAppStatTitle(app.slug),
        url: app.url,
        win: popup,
        openedAt: now,
        lastHeartbeatAt: now,
        lastStatsTickAt: now,
        status: 'Active',
        domNodes: 0,
        memoryMb: null,
        memoryEstimated: true,
        cpuPct: null,
        eventLoopLagMs: 0,
        hwDetail: 'Window',
        uptimeMs: 0,
        clicks: 0,
        keystrokes: 0,
        hasHeartbeat: false,
        boundDoc: null
      };
      externalAppWindows.set(winKey, entry);
      if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug) {
        window.RCSecureStore.openAppScope(app.slug);
      }
      bindExternalWindowFallback(entry);
      window.setTimeout(function () { bindExternalWindowFallback(entry); }, 600);
      window.setTimeout(function () { bindExternalWindowFallback(entry); }, 2000);
      try {
        if (typeof sampleActivityMetrics === 'function') sampleActivityMetrics(true);
      } catch (_err) {
        // Ignore if activity monitor hasn't initialized yet
      }
      addLog('Opened ' + app.title + ' in tracked external window');
      return popup;
    };

    if (window.RCRiDirector && typeof window.RCRiDirector.isAchievementBusy === 'function' && window.RCRiDirector.isAchievementBusy()) {
      window.RCRiDirector.runAfterAchievements(doOpenPopup);
      return null;
    }
    return doOpenPopup();
  }

  function handleExternalTelemetryMessage(e) {
    const data = e && e.data;
    if (!data || data.type !== 'carnsi:external-telemetry') return false;
    const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
    if (!isOpaque && e.origin !== window.location.origin) return false;
    let entry = null;
    externalAppWindows.forEach(function (candidate) {
      if (!entry && candidate.win && !candidate.win.closed && candidate.win === e.source) {
        entry = candidate;
      }
    });
    if (!entry) return true;

    const now = Date.now();
    if (typeof data.title === 'string' && data.title.trim()) {
      entry.title = data.title.trim();
    }
    if (data.event === 'click') {
      // app-telemetry.js suppresses postMessage clicks when doc.__carnsiStatsBound is set
      recordStatClick(entry.slug);
      entry.clicks += 1;
      entry.lastHeartbeatAt = now;
      return true;
    }
    if (data.event === 'keydown') {
      recordStatKeystroke(entry.slug);
      entry.keystrokes += 1;
      entry.lastHeartbeatAt = now;
      return true;
    }
    if (data.event === 'heartbeat') {
      const extDelta = Math.max(0, now - (entry.lastStatsTickAt || now));
      entry.lastStatsTickAt = now;
      if (entry.status === 'Active' && extDelta > 0) {
        recordStatTime(entry.slug, extDelta);
      }
      entry.hasHeartbeat = true;
      entry.lastHeartbeatAt = now;
      if (typeof data.status === 'string' && data.status) entry.status = data.status;
      if (Number.isFinite(Number(data.domNodes))) entry.domNodes = Math.max(0, Math.floor(Number(data.domNodes)));
      if (typeof data.memoryMb === 'number' && Number.isFinite(data.memoryMb) && data.memoryMb >= 0) {
        entry.memoryMb = Number(data.memoryMb.toFixed(1));
      }
      entry.memoryEstimated = Boolean(data.memoryEstimated);
      if (typeof data.cpuPct === 'number' && Number.isFinite(data.cpuPct) && data.cpuPct >= 0) {
        entry.cpuPct = Number(data.cpuPct.toFixed(1));
      }
      if (typeof data.eventLoopLagMs === 'number' && Number.isFinite(data.eventLoopLagMs)) {
        entry.eventLoopLagMs = Math.max(0, data.eventLoopLagMs);
      }
      if (typeof data.hwDetail === 'string' && data.hwDetail.trim()) {
        entry.hwDetail = data.hwDetail.trim();
      }
      if (typeof data.uptimeMs === 'number' && Number.isFinite(data.uptimeMs) && data.uptimeMs >= 0) {
        entry.uptimeMs = Math.floor(data.uptimeMs);
      }
      return true;
    }
    if (data.event === 'unload') {
      const extDelta = Math.max(0, now - (entry.lastStatsTickAt || now));
      entry.lastStatsTickAt = now;
      if (entry.status === 'Active' && extDelta > 0) {
        recordStatTime(entry.slug, extDelta);
      }
      entry.status = 'Background';
      window.setTimeout(function () {
        if (pruneClosedExternalWindows() && typeof sampleActivityMetrics === 'function') {
          sampleActivityMetrics(true);
        }
      }, 250);
      return true;
    }
    return true;
  }

  function getAppStatTitle(slug) {
    if (!slug) return 'Unknown';
    const found = state.apps.find(function (a) { return a.slug === slug; });
    if (found && found.title) return found.title;
    if (BUILTIN_APP_TITLES[slug]) return BUILTIN_APP_TITLES[slug];
    if (appStats[slug] && appStats[slug].title) return appStats[slug].title;
    return slug;
  }

  function ensureAppStat(slug) {
    if (!slug) return null;
    if (!appStats[slug]) {
      appStats[slug] = {
        slug: slug,
        title: getAppStatTitle(slug),
        opens: 0,
        timeMs: 0,
        clicks: 0,
        keystrokes: 0,
        lastOpened: 0
      };
    } else {
      const title = getAppStatTitle(slug);
      if (title && title !== slug) appStats[slug].title = title;
    }
    return appStats[slug];
  }

  function mergeAppStatRow(slug, row) {
    if (!slug || !row || typeof row !== 'object') return false;
    const entry = ensureAppStat(slug);
    if (!entry) return false;
    let changed = false;
    if (typeof row.title === 'string' && row.title && (!entry.title || entry.title === slug)) {
      entry.title = row.title;
      changed = true;
    }
    const nextOpens = Math.max(0, Math.floor(Number(row.opens) || 0));
    const nextTimeMs = Math.max(0, Math.floor(Number(row.timeMs) || 0));
    const nextClicks = Math.max(0, Math.floor(Number(row.clicks) || 0));
    const nextKeys = Math.max(0, Math.floor(Number(row.keystrokes) || 0));
    const nextLast = Math.max(0, Math.floor(Number(row.lastOpened) || 0));
    if (nextOpens > entry.opens) { entry.opens = nextOpens; changed = true; }
    if (nextTimeMs > entry.timeMs) { entry.timeMs = nextTimeMs; changed = true; }
    if (nextClicks > entry.clicks) { entry.clicks = nextClicks; changed = true; }
    if (nextKeys > entry.keystrokes) { entry.keystrokes = nextKeys; changed = true; }
    if (nextLast > entry.lastOpened) { entry.lastOpened = nextLast; changed = true; }
    return changed;
  }

  function loadAppStats() {
    try {
      const raw = localStorage.getItem(APP_STATS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.keys(parsed).forEach(function (slug) {
            mergeAppStatRow(slug, parsed[slug]);
          });
        }
      }
    } catch (_err) {
      // Ignore malformed/blocked localStorage
    }
    Object.keys(state.appUses).forEach(function (slug) {
      syncStatOpensFromUses(slug, getAppUses(slug));
    });
    loadAppStatsFromDb();
  }

  async function loadAppStatsFromDb() {
    const startEpoch = appStatsEpoch;
    try {
      const db = await openAppUsesDb();
      const rows = await new Promise(function (resolve, reject) {
        if (!db.objectStoreNames.contains(APP_STATS_STORE)) {
          db.close();
          resolve([]);
          return;
        }
        const tx = db.transaction(APP_STATS_STORE, 'readonly');
        const req = tx.objectStore(APP_STATS_STORE).getAll();
        req.onsuccess = function () {
          db.close();
          resolve(Array.isArray(req.result) ? req.result : []);
        };
        req.onerror = function () {
          db.close();
          reject(req.error || new Error('Read failed'));
        };
      });
      if (startEpoch !== appStatsEpoch) return;
      let changed = false;
      const dbSlugs = new Set();
      rows.forEach(function (row) {
        if (!row || !row.slug) return;
        dbSlugs.add(row.slug);
        if (mergeAppStatRow(row.slug, row)) changed = true;
      });
      const needsDbBackfill = Object.keys(appStats).some(function (slug) {
        if (!dbSlugs.has(slug)) {
          dirtyStatSlugs.add(slug);
          return true;
        }
        return false;
      });
      if (changed || needsDbBackfill) {
        saveAppStats(true);
        if (changed) notifyStatsChanged();
      }
    } catch (_err) {
      // IndexedDB unavailable; localStorage copy remains active
    }
  }

  function saveAppStats(force) {
    const now = Date.now();
    if (!force && now - appStatsLastSaveAt < APP_STATS_SAVE_INTERVAL_MS) return;
    appStatsLastSaveAt = now;
    const plain = {};
    const records = [];
    const slugsToPersist = Array.from(dirtyStatSlugs);
    dirtyStatSlugs.clear();
    appStatsDirty = false;
    Object.keys(appStats).forEach(function (slug) {
      const r = appStats[slug];
      const title = getAppStatTitle(slug);
      const timeMs = Math.round(r.timeMs);
      plain[slug] = {
        title: title,
        opens: r.opens,
        timeMs: timeMs,
        clicks: r.clicks,
        keystrokes: r.keystrokes,
        lastOpened: r.lastOpened
      };
    });
    slugsToPersist.forEach(function (slug) {
      const r = appStats[slug];
      if (!r) return;
      records.push({
        slug: slug,
        title: getAppStatTitle(slug),
        opens: r.opens,
        timeMs: Math.round(r.timeMs),
        clicks: r.clicks,
        keystrokes: r.keystrokes,
        lastOpened: r.lastOpened
      });
    });
    try {
      localStorage.setItem(APP_STATS_STORAGE_KEY, JSON.stringify(plain));
    } catch (_err) {
      // Ignore quota/storage errors
    }
    if (records.length === 0) return;
    openAppUsesDb().then(function (db) {
      try {
        if (!db.objectStoreNames.contains(APP_STATS_STORE)) {
          db.close();
          return;
        }
        const tx = db.transaction(APP_STATS_STORE, 'readwrite');
        const store = tx.objectStore(APP_STATS_STORE);
        records.forEach(function (rec) {
          store.put(rec);
        });
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Fallback already persisted to localStorage
    });
  }

  function notifyStatsChanged() {
    statsListeners.forEach(function (fn) {
      try {
        fn();
      } catch (_err) {
        // Ignore listener errors
      }
    });
  }

  function syncStatOpensFromUses(slug, count) {
    if (!slug || !Number.isFinite(count) || count <= 0) return;
    const entry = ensureAppStat(slug);
    if (count > entry.opens) {
      entry.opens = Math.floor(count);
      appStatsDirty = true;
      dirtyStatSlugs.add(slug);
    }
  }

  function recordStatOpen(slug, timestamp) {
    const entry = ensureAppStat(slug);
    if (!entry) return;
    entry.opens += 1;
    entry.lastOpened = timestamp || Date.now();
    appStatsDirty = true;
    dirtyStatSlugs.add(slug);
    saveAppStats(true);
    notifyStatsChanged();
    if (typeof trackAchievementAppOpen === 'function') trackAchievementAppOpen(slug);
  }

  function recordStatClick(slug) {
    const entry = ensureAppStat(slug);
    if (!entry) return;
    entry.clicks += 1;
    appStatsDirty = true;
    dirtyStatSlugs.add(slug);
    if (typeof trackAchievementClick === 'function') trackAchievementClick();
  }

  function recordStatKeystroke(slug) {
    const entry = ensureAppStat(slug);
    if (!entry) return;
    entry.keystrokes += 1;
    appStatsDirty = true;
    dirtyStatSlugs.add(slug);
  }

  function recordStatTime(slug, deltaMs) {
    if (!slug || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
    const clamped = Math.min(5000, Math.round(deltaMs));
    const entry = ensureAppStat(slug);
    if (!entry) return;
    entry.timeMs += clamped;
    appStatsDirty = true;
    dirtyStatSlugs.add(slug);
    if (typeof evaluateAchievements === 'function') evaluateAchievements(false, true);
  }

  /* --------------------------------------------------------------------------
     Achievements ("12-2026") Integration — per-profile, survives stats clear
     -------------------------------------------------------------------------- */
  const achievementListeners = new Set();
  const achOpenedTodaySet = new Set();
  let achOpenedTodayDate = '';
  let achSessionClicks = 0;
  let achRecentClickTs = [];
  let achLastEvalAt = 0;
  let achIntroInteracted = Boolean(window.__carnsiIntroInteracted);
  const GUEST_IMPATIENT_KEY = 'carnsi_ri_intro_impatient_ts';
  let achGuestImpatientUnlockedAt = (function () {
    try {
      const raw = window.sessionStorage ? window.sessionStorage.getItem(GUEST_IMPATIENT_KEY) : null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : 0;
    } catch (_err) {
      return 0;
    }
  })();
  let achKonamiIdx = 0;
  const ACH_KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

  function getAchievementProfileId() {
    try {
      if (window.RCSession && typeof window.RCSession.getCurrentUser === 'function') {
        const u = window.RCSession.getCurrentUser();
        if (u && (u.userId || u.id)) return String(u.userId || u.id);
      }
    } catch (_err) { /* ignore */ }
    return 'guest';
  }

  function notifyAchievementsChanged() {
    achievementListeners.forEach(function (fn) {
      try { fn(); } catch (_err) { /* ignore */ }
    });
  }

  const ACH_ANIM_PREF_KEY = 'carnsi_apps_ach_anim_v1';
  let achPopupEl = null;
  let achPopupListEl = null;
  let achPopupTitleEl = null;
  let achPopupIds = new Set();

  function getShowAchievementAnimation() {
    try {
      return localStorage.getItem(ACH_ANIM_PREF_KEY) === '1';
    } catch (_err) {
      return false;
    }
  }

  function setShowAchievementAnimation(enabled) {
    try {
      localStorage.setItem(ACH_ANIM_PREF_KEY, enabled ? '1' : '0');
    } catch (_err) { /* ignore */ }
  }

  function closeAchievementPopup() {
    if (!achPopupEl) return;
    achPopupEl.hidden = true;
    achPopupIds.clear();
    if (achPopupListEl) achPopupListEl.textContent = '';
  }

  function ensureAchievementPopup() {
    if (achPopupEl) return achPopupEl;
    const wrap = document.createElement('div');
    wrap.id = 'ach-popup-window';
    wrap.className = 'ach-popup-window';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'false');
    wrap.setAttribute('aria-label', 'Achievement Unlocked');
    wrap.hidden = true;

    const frame = document.createElement('div');
    frame.className = 'retro-win-frame';

    const win = document.createElement('div');
    win.className = 'retro-win';

    const titlebar = document.createElement('header');
    titlebar.className = 'retro-titlebar is-draggable-titlebar';

    const left = document.createElement('div');
    left.className = 'retro-titlebar-left';
    const glyph = document.createElement('img');
    glyph.className = 'titlebar-glyph';
    glyph.src = '../assets/apps-icon.png';
    glyph.alt = '';
    glyph.width = 12;
    glyph.height = 12;
    glyph.setAttribute('aria-hidden', 'true');
    const titleEl = document.createElement('h2');
    titleEl.className = 'retro-titlebar-title';
    titleEl.textContent = 'Achievement Unlocked!';
    left.appendChild(glyph);
    left.appendChild(titleEl);

    const ctrls = document.createElement('div');
    ctrls.className = 'retro-win-controls';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'win-ctrl-btn';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close achievement popup');
    closeBtn.textContent = 'X';
    closeBtn.addEventListener('click', closeAchievementPopup);
    ctrls.appendChild(closeBtn);

    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = document.createElement('div');
    body.className = 'retro-body';

    const listEl = document.createElement('div');
    listEl.className = 'ach-popup-list';

    const footer = document.createElement('div');
    footer.className = 'ach-popup-footer';
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'retro-btn retro-btn-sm';
    okBtn.textContent = 'OK';
    okBtn.addEventListener('click', closeAchievementPopup);
    footer.appendChild(okBtn);

    body.appendChild(listEl);
    body.appendChild(footer);
    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    wrap.appendChild(frame);
    document.body.appendChild(wrap);

    let dragState = null;
    titlebar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.win-ctrl-btn, button, a')) return;
      const rect = wrap.getBoundingClientRect();
      wrap.classList.add('is-floating');
      wrap.style.left = rect.left + 'px';
      wrap.style.top = rect.top + 'px';
      document.body.classList.add('is-window-interacting');
      titlebar.classList.add('is-dragging');
      titlebar.setPointerCapture(e.pointerId);
      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width
      };
    });
    titlebar.addEventListener('pointermove', function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
      const maxY = Math.max(8, window.innerHeight - 40);
      wrap.style.left = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX) + 'px';
      wrap.style.top = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY) + 'px';
    });
    function endDrag(e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      dragState = null;
      document.body.classList.remove('is-window-interacting');
      titlebar.classList.remove('is-dragging');
    }
    titlebar.addEventListener('pointerup', endDrag);
    titlebar.addEventListener('pointercancel', endDrag);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && achPopupEl && !achPopupEl.hidden) {
        closeAchievementPopup();
      }
    });

    achPopupEl = wrap;
    achPopupListEl = listEl;
    achPopupTitleEl = titleEl;
    return wrap;
  }

  function showAchievementPopup(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    ensureAchievementPopup();
    if (achPopupEl.hidden) {
      achPopupIds.clear();
      achPopupListEl.textContent = '';
    }
    items.forEach(function (item) {
      if (!item) return;
      const id = item.id || item.name;
      if (achPopupIds.has(id)) return;
      achPopupIds.add(id);

      const row = document.createElement('div');
      row.className = 'retro-inset ach-popup-item';

      const badge = document.createElement('span');
      badge.className = 'ach-popup-trophy';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = '★';

      const meta = document.createElement('div');
      meta.className = 'ach-popup-meta';

      const titleRow = document.createElement('div');
      titleRow.className = 'mp-card-title-row';
      const nameEl = document.createElement('strong');
      nameEl.className = 'ach-popup-title';
      nameEl.textContent = item.name || item.title || 'Achievement';
      titleRow.appendChild(nameEl);
      const tagLabel = item.tier || item.category || '';
      if (tagLabel) {
        const tag = document.createElement('span');
        tag.className = 'retro-tag';
        tag.textContent = String(tagLabel);
        titleRow.appendChild(tag);
      }
      meta.appendChild(titleRow);

      if (item.desc || item.description) {
        const desc = document.createElement('div');
        desc.className = 'ach-popup-desc';
        desc.textContent = item.desc || item.description;
        meta.appendChild(desc);
      }

      row.appendChild(badge);
      row.appendChild(meta);
      achPopupListEl.appendChild(row);
    });

    if (achPopupIds.size === 0) return;
    if (achPopupTitleEl) {
      achPopupTitleEl.textContent = achPopupIds.size === 1
        ? 'Achievement Unlocked!'
        : 'Achievements Unlocked (' + achPopupIds.size + ')';
    }
    achPopupEl.hidden = false;
  }

  function showAchievementToast(newlyIds) {
    if (!Array.isArray(newlyIds) || newlyIds.length === 0) return;
    const ach = window.CarnsiAchievements;
    if (!ach) return;
    const items = newlyIds.map(function (aid) { return ach.getById(aid); }).filter(Boolean);
    if (items.length === 0) return;
    if (!getShowAchievementAnimation() || !(window.RCRiDirector && typeof window.RCRiDirector.queueAchievement === 'function')) {
      showAchievementPopup(items);
      return;
    }
    items.forEach(function (item) {
      window.RCRiDirector.queueAchievement(item);
    });
  }

  function buildAchievementContext(extra) {
    const now = Date.now();
    const ach = window.CarnsiAchievements;
    const dateKey = ach ? ach.getDateKey(now) : '';
    if (dateKey && dateKey !== achOpenedTodayDate) {
      achOpenedTodayDate = dateKey;
      achOpenedTodaySet.clear();
    }
    const base = {
      now: now,
      profileId: getAchievementProfileId(),
      openWindowCount: openAppWindows ? openAppWindows.size : 0,
      openedToday: Array.from(achOpenedTodaySet),
      sessionClicks: achSessionClicks,
      clickStorm: false,
      appUsedNow: false,
      konami: false,
      introInteracted: achIntroInteracted
    };
    if (extra && typeof extra === 'object') {
      Object.assign(base, extra);
    }
    return base;
  }

  function setGuestImpatientUnlockedAt(ts) {
    const num = Number(ts);
    achGuestImpatientUnlockedAt = Number.isFinite(num) && num > 0 ? num : 0;
    try {
      if (window.sessionStorage) {
        if (achGuestImpatientUnlockedAt > 0) {
          window.sessionStorage.setItem(GUEST_IMPATIENT_KEY, String(achGuestImpatientUnlockedAt));
        } else {
          window.sessionStorage.removeItem(GUEST_IMPATIENT_KEY);
        }
      }
    } catch (_err) { /* ignore */ }
  }

  function carryOverGuestIntroAchievement(profileId) {
    const ach = window.CarnsiAchievements;
    if (!ach || !profileId || profileId === 'guest') return false;
    const unlockedAt = achGuestImpatientUnlockedAt;
    if (!unlockedAt) return false;
    const prev = ach.loadState(profileId);
    if (!prev.unlocked['hidden:impatient']) {
      const next = ach.normalizeState(prev);
      next.unlocked['hidden:impatient'] = unlockedAt;
      ach.saveState(profileId, next);
      notifyAchievementsChanged();
    }
    setGuestImpatientUnlockedAt(0);
    return true;
  }

  function evaluateAchievements(force, appUsedNow, extra) {
    const ach = window.CarnsiAchievements;
    if (!ach) return [];
    const now = Date.now();
    if (!force && (now - achLastEvalAt) < 5000) return [];
    achLastEvalAt = now;
    const profileId = getAchievementProfileId();
    const ctx = buildAchievementContext(Object.assign({ now: now, profileId: profileId, appUsedNow: Boolean(appUsedNow) }, extra || {}));
    if (profileId === 'guest') {
      if (!ctx.introInteracted) return [];
      const prevGuest = ach.loadState('guest');
      const guestRes = ach.evaluate({}, prevGuest, { now: now, profileId: 'guest', introInteracted: true });
      if (achIntroInteracted) {
        achIntroInteracted = false;
        try { delete window.__carnsiIntroInteracted; } catch (_err) { window.__carnsiIntroInteracted = false; }
      }
      if (guestRes.newlyUnlocked.includes('hidden:impatient')) {
        const nextGuest = ach.normalizeState(prevGuest);
        nextGuest.unlocked['hidden:impatient'] = guestRes.nextState.unlocked['hidden:impatient'] || now;
        ach.saveState('guest', nextGuest);
        setGuestImpatientUnlockedAt(nextGuest.unlocked['hidden:impatient']);
        showAchievementToast(['hidden:impatient']);
        notifyAchievementsChanged();
        return ['hidden:impatient'];
      }
      return [];
    }
    const prev = ach.loadState(profileId);
    const res = ach.evaluate(appStats, prev, ctx);
    if (ctx.introInteracted && achIntroInteracted) {
      achIntroInteracted = false;
      try { delete window.__carnsiIntroInteracted; } catch (_err) { window.__carnsiIntroInteracted = false; }
    }
    if (res.newlyUnlocked.length > 0) {
      ach.saveState(profileId, res.nextState);
      showAchievementToast(res.newlyUnlocked);
      notifyAchievementsChanged();
    }
    return res.newlyUnlocked;
  }

  function trackAchievementAppOpen(slug) {
    const ach = window.CarnsiAchievements;
    if (!ach) return;
    const dateKey = ach.getDateKey(Date.now());
    if (dateKey !== achOpenedTodayDate) {
      achOpenedTodayDate = dateKey;
      achOpenedTodaySet.clear();
    }
    if (slug) achOpenedTodaySet.add(slug);
    evaluateAchievements(true, true);
  }

  function trackAchievementClick() {
    const now = Date.now();
    achSessionClicks += 1;
    achRecentClickTs.push(now);
    const cutoff = now - 5000;
    while (achRecentClickTs.length > 0 && achRecentClickTs[0] < cutoff) {
      achRecentClickTs.shift();
    }
    if (achRecentClickTs.length >= 20) {
      evaluateAchievements(true, true, { clickStorm: true });
    } else if (achSessionClicks === 50) {
      evaluateAchievements(true, true);
    } else {
      evaluateAchievements(false, true);
    }
  }

  function handleAchievementEventMessage(e) {
    const ach = window.CarnsiAchievements;
    if (!ach || !e || !e.data) return;
    const data = e.data;
    const app = typeof data.app === 'string' ? data.app.trim() : '';
    const event = typeof data.event === 'string' ? data.event.trim() : '';
    if (!ach.isAllowedEvent(app, event)) return;
    const profileId = getAchievementProfileId();
    if (profileId === 'guest') return;
    const prev = ach.loadState(profileId);
    const ctx = buildAchievementContext({ profileId: profileId, appUsedNow: true });
    const res = ach.applyEvent(prev, app, event, data.value, ctx);
    if (!res.accepted) return;
    ach.saveState(profileId, res.nextState);
    if (res.newlyUnlocked.length > 0) {
      showAchievementToast(res.newlyUnlocked);
    }
    notifyAchievementsChanged();
  }

  window.addEventListener('carnsi:ri-throw', function (ev) {
    const dist = ev && ev.detail ? Number(ev.detail.distance) : 0;
    if (!Number.isFinite(dist) || dist < 1) return;
    handleAchievementEventMessage({
      data: { app: 'ri', event: 'longest-throw', value: Math.round(dist) }
    });
  });

  window.addEventListener('carnsi:ri-intro-interacted', function () {
    achIntroInteracted = true;
    evaluateAchievements(true, true, { introInteracted: true });
  });

  document.addEventListener('keydown', function (e) {
    if (!e || !e.key) return;
    const expected = ACH_KONAMI[achKonamiIdx];
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === expected) {
      achKonamiIdx += 1;
      if (achKonamiIdx === ACH_KONAMI.length) {
        achKonamiIdx = 0;
        evaluateAchievements(true, true, { konami: true });
      }
    } else {
      achKonamiIdx = key === ACH_KONAMI[0] ? 1 : 0;
    }
  });

  function getActiveStatSlug() {
    if (document.visibilityState !== 'visible') return null;
    if (window.matchMedia && window.matchMedia('(max-width: 640px)').matches) {
      return mobileStatsOpen ? 'statistics' : 'apps';
    }
    if (activeWindowKey === 'mobile') {
      if (simStatsOpen) return 'statistics';
      if (simActiveAppSlug) return simActiveAppSlug;
      return 'mobile';
    }
    if (activeWindowKey && openAppWindows.has(activeWindowKey)) {
      const w = openAppWindows.get(activeWindowKey);
      if (w && !w.isMinimized && w.app && w.app.slug) {
        return w.app.slug;
      }
      return 'apps';
    }
    if (state.mountedSlug) return state.mountedSlug;
    return 'apps';
  }

  function flushActiveAppTime(shouldNotify, forceSave) {
    const now = Date.now();
    const delta = Math.max(0, now - activeStatTickAt);
    activeStatTickAt = now;
    const slug = getActiveStatSlug();
    if (slug && delta > 0) {
      recordStatTime(slug, delta);
    }
    if (pruneClosedExternalWindows() && typeof sampleActivityMetrics === 'function') {
      sampleActivityMetrics(true);
    }
    externalAppWindows.forEach(function (entry) {
      const extDelta = Math.max(0, now - (entry.lastStatsTickAt || now));
      entry.lastStatsTickAt = now;
      if (entry.win && !entry.win.closed && entry.status === 'Active' && extDelta > 0) {
        recordStatTime(entry.slug, extDelta);
      }
    });
    if (appStatsDirty) {
      saveAppStats(Boolean(forceSave));
      if (shouldNotify) notifyStatsChanged();
    }
  }

  function bindIframeStatsListeners(iframe, getSlug) {
    if (!iframe || typeof getSlug !== 'function') return;
    const attach = function () {
      let doc = null;
      try {
        doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
      } catch (_err) {
        return;
      }
      if (!doc || doc.__carnsiStatsBound) return;
      doc.__carnsiStatsBound = true;
      doc.addEventListener('click', function () {
        const s = getSlug();
        if (s) recordStatClick(s);
      }, true);
      doc.addEventListener('keydown', function (e) {
        if (window.RCGlobalSearch && typeof window.RCGlobalSearch.isSearchShortcut === 'function' && window.RCGlobalSearch.isSearchShortcut(e)) {
          e.preventDefault();
          e.stopPropagation();
          cancelMetaShellTimer();
          closeAllMenus();
          window.RCGlobalSearch.toggle();
          return;
        }
        if (e && e.repeat) return;
        const s = getSlug();
        if (s) recordStatKeystroke(s);
      }, true);
      doc.addEventListener('contextmenu', function (e) {
        if (!e || e.defaultPrevented) return;
        closeContextMenus();
        if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) {
          return;
        }
        e.preventDefault();
      });
    };
    iframe.addEventListener('load', attach);
    attach();
  }

  function startAppStatsTracking() {
    if (appStatsStarted) return;
    appStatsStarted = true;
    activeStatTickAt = Date.now();
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(function () {
        // Ignore browsers that decline persistent storage
      });
    }

    if (dom.winFrame) {
      dom.winFrame.addEventListener('click', function () {
        recordStatClick(state.mountedSlug || 'apps');
      }, true);
      dom.winFrame.addEventListener('keydown', function (e) {
        if (e && e.repeat) return;
        recordStatKeystroke(state.mountedSlug || 'apps');
      }, true);
    }

    const mobileScreen = document.getElementById('mobile-app-screen');
    if (mobileScreen) {
      mobileScreen.addEventListener('click', function () {
        recordStatClick(mobileStatsOpen ? 'statistics' : 'apps');
      }, true);
      mobileScreen.addEventListener('keydown', function (e) {
        if (e && e.repeat) return;
        recordStatKeystroke(mobileStatsOpen ? 'statistics' : 'apps');
      }, true);
    }

    if (dom.runnerIframe) {
      bindIframeStatsListeners(dom.runnerIframe, function () {
        return state.mountedSlug;
      });
    }

    let activeStatIntervalId = null;
    const stopActiveStatInterval = function () {
      if (activeStatIntervalId !== null) {
        window.clearInterval(activeStatIntervalId);
        activeStatIntervalId = null;
      }
    };
    const startActiveStatInterval = function () {
      if (activeStatIntervalId !== null || document.visibilityState === 'hidden') return;
      activeStatIntervalId = window.setInterval(function () {
        flushActiveAppTime(true, false);
      }, 1000);
    };

    startActiveStatInterval();

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        stopActiveStatInterval();
        flushActiveAppTime(false, true);
      } else {
        activeStatTickAt = Date.now();
        startActiveStatInterval();
      }
    });

    window.addEventListener('pagehide', function () {
      flushActiveAppTime(false, true);
    });
    window.addEventListener('beforeunload', function () {
      flushActiveAppTime(false, true);
    });
  }

  function formatStatDuration(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (totalSec < 60) return totalSec + 's';
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return hrs + 'h ' + String(mins).padStart(2, '0') + 'm ' + String(secs).padStart(2, '0') + 's';
    }
    return mins + 'm ' + String(secs).padStart(2, '0') + 's';
  }

  function getStatsReportRows() {
    const bySlug = Object.create(null);
    Object.keys(appStats).forEach(function (slug) {
      const r = appStats[slug];
      bySlug[slug] = {
        slug: slug,
        title: getAppStatTitle(slug),
        opens: Math.max(r.opens || 0, getAppUses(slug)),
        timeMs: r.timeMs || 0,
        clicks: r.clicks || 0,
        keystrokes: r.keystrokes || 0,
        lastOpened: r.lastOpened || 0
      };
    });
    state.apps.forEach(function (app) {
      if (!bySlug[app.slug]) {
        bySlug[app.slug] = {
          slug: app.slug,
          title: app.title,
          opens: getAppUses(app.slug),
          timeMs: 0,
          clicks: 0,
          keystrokes: 0,
          lastOpened: 0
        };
      }
    });
    return Object.keys(bySlug).map(function (k) { return bySlug[k]; });
  }

  function removeAppStats(slug) {
    if (!slug) return;
    delete appStats[slug];
    delete state.appUses[slug];
    dirtyStatSlugs.delete(slug);
    appStatsDirty = false;
    saveAppStats(true);
    writeFallbackAppUses(state.appUses);
    openAppUsesDb().then(function (db) {
      try {
        const stores = [APP_USES_STORE];
        if (db.objectStoreNames.contains(APP_STATS_STORE)) {
          stores.push(APP_STATS_STORE);
        }
        const tx = db.transaction(stores, 'readwrite');
        tx.objectStore(APP_USES_STORE).delete(slug);
        if (stores.length > 1) {
          tx.objectStore(APP_STATS_STORE).delete(slug);
        }
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Ignore IndexedDB errors
    });
    notifyStatsChanged();
  }

  function exportAppStatsJson() {
    flushActiveAppTime(false, true);
    const rows = getStatsReportRows().sort(function (a, b) {
      return (b.timeMs - a.timeMs) || (b.opens - a.opens) || a.title.localeCompare(b.title);
    });
    const totals = rows.reduce(function (acc, r) {
      acc.opens += r.opens;
      acc.timeMs += r.timeMs;
      acc.clicks += r.clicks;
      acc.keystrokes += r.keystrokes;
      return acc;
    }, { appsWithActivity: rows.filter(function (r) { return r.opens > 0 || r.timeMs > 0 || r.clicks > 0 || r.keystrokes > 0; }).length, opens: 0, timeMs: 0, clicks: 0, keystrokes: 0 });
    const achExport = window.CarnsiAchievements
      ? {
          group: window.CarnsiAchievements.GROUP,
          profileId: getAchievementProfileId(),
          state: window.CarnsiAchievements.loadState(getAchievementProfileId())
        }
      : null;
    const payload = {
      generatedAt: new Date().toISOString(),
      totals: totals,
      applications: rows,
      achievements: achExport
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carnsi-statistics.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    addLog('Exported user statistics JSON');
  }

  function resetAppStats() {
    appStatsEpoch += 1;
    Object.keys(appStats).forEach(function (slug) {
      delete appStats[slug];
    });
    Object.keys(state.appUses).forEach(function (slug) {
      delete state.appUses[slug];
    });
    appStatsDirty = false;
    dirtyStatSlugs.clear();
    appStatsLastSaveAt = Date.now();
    activeStatTickAt = Date.now();
    try {
      localStorage.removeItem(APP_STATS_STORAGE_KEY);
      localStorage.removeItem(APP_USES_FALLBACK_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
    openAppUsesDb().then(function (db) {
      try {
        const stores = [APP_USES_STORE];
        if (db.objectStoreNames.contains(APP_STATS_STORE)) {
          stores.push(APP_STATS_STORE);
        }
        const tx = db.transaction(stores, 'readwrite');
        tx.objectStore(APP_USES_STORE).clear();
        if (stores.length > 1) {
          tx.objectStore(APP_STATS_STORE).clear();
        }
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Ignore IndexedDB errors
    });
    renderTable();
    renderInspector();
    renderDesktopAppIcons();
    notifyStatsChanged();
    addLog('Cleared user statistics');
  }

  function sortApps(list) {
    const dir = state.sortDir === 'desc' ? -1 : 1;
    return list.sort(function (a, b) {
      switch (state.sortKey) {
        case 'size': {
          const av = a.folderBytes != null ? a.folderBytes : (a.entryBytes != null ? a.entryBytes : -1);
          const bv = b.folderBytes != null ? b.folderBytes : (b.entryBytes != null ? b.entryBytes : -1);
          if (av !== bv) return (av - bv) * dir;
          return a.title.localeCompare(b.title);
        }
        case 'uses': {
          const av = getAppUses(a.slug);
          const bv = getAppUses(b.slug);
          if (av !== bv) return (av - bv) * dir;
          return a.title.localeCompare(b.title);
        }
        case 'latency': {
          const av = a.latencyMs != null ? a.latencyMs : Number.MAX_SAFE_INTEGER;
          const bv = b.latencyMs != null ? b.latencyMs : Number.MAX_SAFE_INTEGER;
          return (av - bv) * dir;
        }
        case 'slug':
          return a.slug.localeCompare(b.slug) * dir;
        case 'source':
          return a.source.localeCompare(b.source) * dir;
        case 'idx':
          return (state.apps.indexOf(a) - state.apps.indexOf(b)) * dir;
        case 'name':
        default:
          return a.title.localeCompare(b.title) * dir;
      }
    });
  }

  const HIDDEN_APPS_STORAGE_KEY = 'carnsi_hidden_apps_v1';
  const hiddenAppsSet = new Set();
  let hasSavedHiddenApps = false;

  const PROTECTED_SYSTEM_SLUGS = new Set(['shell', 'manager', 'marketplace', 'statistics', 'log', 'files', 'mobile', 'site-exporter']);
  const DEFAULT_UNHIDDEN_APP_SLUGS = new Set([
    'apps',
    'manager',
    'marketplace',
    'shell',
    'statistics',
    'log',
    'files',
    'mobile',
    'messaging',
    'calendar'
  ]);
  const DEFAULT_GUEST_UNHIDDEN_SLUGS = new Set([
    'pinball',
    'solitaire'
  ]);

  function isDefaultUnhiddenApp(slug) {
    return typeof slug === 'string' && DEFAULT_UNHIDDEN_APP_SLUGS.has(slug.trim().toLowerCase());
  }

  function isDefaultGuestUnhiddenApp(slug) {
    return typeof slug === 'string' && DEFAULT_GUEST_UNHIDDEN_SLUGS.has(slug.trim().toLowerCase());
  }

  function isGuestSession() {
    return !(window.RCSession && typeof window.RCSession.isAuthenticated === 'function' && window.RCSession.isAuthenticated());
  }

  function applyDefaultHiddenApps(apps) {
    const sourceList = Array.isArray(apps) && apps.length > 0
      ? apps
      : (IS_BLANK_SYSTEM_ONLY ? [] : OFFLINE_FALLBACK_APPS);
    const isGuest = isGuestSession();
    sourceList.forEach(function (app) {
      if (!app || !app.slug) return;
      if (isInstalledApp(app)) return;
      if (isGuest && isDefaultGuestUnhiddenApp(app.slug)) return;
      if (!isProtectedSystemApp(app.slug) && !isDefaultUnhiddenApp(app.slug)) {
        hiddenAppsSet.add(app.slug);
      }
    });
  }

  const SYSTEM_MANAGEMENT_APPS = [
    { slug: 'files', title: 'Files', tags: ['Management'], iconId: 'desktop-icon-files', isSystemApp: true },
    { slug: 'manager', title: 'Manager', tags: ['Management'], iconId: 'desktop-icon-app-manager', isSystemApp: true },
    { slug: 'marketplace', title: 'Marketplace', tags: ['Management'], iconId: 'desktop-icon-marketplace', isSystemApp: true },
    { slug: 'mobile', title: 'Mobile', tags: ['Management'], iconId: 'desktop-icon-mobile', isSystemApp: true },
    { slug: 'shell', title: 'Shell', tags: ['Management'], iconId: 'desktop-icon-shell', isSystemApp: true },
    { slug: 'statistics', title: 'Statistics', tags: ['Management'], iconId: 'desktop-icon-statistics', isSystemApp: true },
    { slug: 'log', title: 'Log', tags: ['Management'], iconId: 'desktop-icon-log', isSystemApp: true }
  ];

  function isProtectedSystemApp(slug) {
    return typeof slug === 'string' && PROTECTED_SYSTEM_SLUGS.has(slug.trim().toLowerCase());
  }

  function openSystemAppFromMenu(slug) {
    const key = String(slug || '').trim().toLowerCase();
    if (key === 'files') {
      openFilesWindow(dom.desktopIconFiles);
      return true;
    }
    if (key === 'manager') {
      openAppManagerWindow(dom.desktopIconAppManager);
      return true;
    }
    if (key === 'marketplace') {
      openMarketplaceWindow(dom.desktopIconMarketplace);
      return true;
    }
    if (key === 'mobile') {
      openMobileWindow(dom.desktopIconMobile);
      return true;
    }
    if (key === 'shell') {
      spawnShellWindow();
      return true;
    }
    if (key === 'statistics') {
      openStatisticsWindow(dom.desktopIconStatistics);
      return true;
    }
    if (key === 'log') {
      openLogWindow(dom.desktopIconLog);
      return true;
    }
    return false;
  }

  function loadHiddenApps() {
    hiddenAppsSet.clear();
    hasSavedHiddenApps = false;
    try {
      const raw = localStorage.getItem(HIDDEN_APPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          hasSavedHiddenApps = true;
          parsed.forEach(function (slug) {
            if (typeof slug === 'string' && slug.trim() && !isProtectedSystemApp(slug)) {
              hiddenAppsSet.add(slug.trim());
            }
          });
          return;
        }
      }
    } catch (_err) {
      // Ignore malformed/blocked localStorage
    }
    applyDefaultHiddenApps(state.apps);
  }

  function saveHiddenApps() {
    hasSavedHiddenApps = true;
    try {
      localStorage.setItem(HIDDEN_APPS_STORAGE_KEY, JSON.stringify(Array.from(hiddenAppsSet)));
    } catch (_err) {
      // Ignore blocked/full localStorage
    }
  }

  function isAppHidden(slug) {
    return typeof slug === 'string' && hiddenAppsSet.has(slug);
  }

  const MOBILE_HIDDEN_APP_SLUGS = new Set(['npc-studio', 'programming', 'ai-cost-calculator', 'rc-typing', 'ai-connect']);

  function isAppHiddenOnMobile(slug) {
    return typeof slug === 'string' && MOBILE_HIDDEN_APP_SLUGS.has(slug);
  }

  function getUnhiddenApps() {
    return state.apps.filter(function (a) {
      return a && !isAppHidden(a.slug);
    });
  }

  function setAppHidden(slug, hidden) {
    if (!slug) return;
    const shouldHide = Boolean(hidden);
    if (shouldHide && isProtectedSystemApp(slug)) return;
    if (shouldHide) {
      hiddenAppsSet.add(slug);
      if (state.selectedSlug === slug) {
        const next = getUnhiddenApps()[0];
        state.selectedSlug = next ? next.slug : null;
      }
      if (openAppWindows.has(slug)) {
        const win = openAppWindows.get(slug);
        if (win && typeof win.closeWindow === 'function') {
          win.closeWindow();
        }
      }
      if (state.mountedSlug === slug) {
        unmountApp();
      }
      if (window.CarnSiHubAI && typeof window.CarnSiHubAI.handleAppClosed === 'function') {
        window.CarnSiHubAI.handleAppClosed(slug);
      }
    } else {
      hiddenAppsSet.delete(slug);
    }
    saveHiddenApps();
    renderAll();
    if (activeAppManagerCtrl && typeof activeAppManagerCtrl.refresh === 'function') {
      activeAppManagerCtrl.refresh();
    }
    if (activeMarketplaceCtrl && typeof activeMarketplaceCtrl.refresh === 'function') {
      activeMarketplaceCtrl.refresh();
    }
    addLog((shouldHide ? 'Hidden app: ' : 'Unhidden app: ') + slug);
  }

  const HIDDEN_DESKTOP_ICONS_STORAGE_KEY = 'carnsi_hidden_desktop_icons_v1';
  const hiddenDesktopIconsSet = new Set();

  function loadHiddenDesktopIcons() {
    hiddenDesktopIconsSet.clear();
    try {
      const raw = localStorage.getItem(HIDDEN_DESKTOP_ICONS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      parsed.forEach(function (slug) {
        if (typeof slug === 'string' && slug.trim()) {
          hiddenDesktopIconsSet.add(slug.trim());
        }
      });
    } catch (_err) {
      // Ignore malformed/blocked localStorage
    }
  }

  function saveHiddenDesktopIcons() {
    try {
      localStorage.setItem(HIDDEN_DESKTOP_ICONS_STORAGE_KEY, JSON.stringify(Array.from(hiddenDesktopIconsSet)));
    } catch (_err) {
      // Ignore blocked/full localStorage
    }
  }

  function isDesktopIconHidden(slug) {
    return typeof slug === 'string' && hiddenDesktopIconsSet.has(slug);
  }

  function setDesktopIconHidden(slug, hidden) {
    if (!slug) return;
    const shouldHide = Boolean(hidden);
    if (shouldHide) {
      hiddenDesktopIconsSet.add(slug);
      if (selectedDesktopIcons.delete('desktop-icon-app-' + slug)) {
        syncDesktopIconSelectionDom();
      }
    } else {
      hiddenDesktopIconsSet.delete(slug);
    }
    saveHiddenDesktopIcons();
    renderDesktopAppIcons();
    addLog((shouldHide ? 'Removed desktop icon: ' : 'Added desktop icon: ') + slug);
  }

  function getVisibleApps() {
    const q = state.filterText.trim().toLowerCase();
    let list = getUnhiddenApps();

    if (q) {
      list = list.filter(function (app) {
        const hay = [app.title, app.slug, app.entry, app.description, app.source, app.cspNote, (app.tags || []).join(' ')]
          .join(' ')
          .toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }

    return sortApps(list);
  }

  /* --------------------------------------------------------------------------
     Rendering: KPI Strip, Raw HTML Table, Launch Menu, Inspector, Stepped SVG
     -------------------------------------------------------------------------- */

  function renderAll(forceReloadPreviews) {
    renderKpis();
    renderTable(forceReloadPreviews);
    renderInspector();
    renderSteppedTelemetryChart();
    renderMobileAppScreen();
    renderDesktopAppIcons();
    renderLeftAppsLauncher();
  }

  const telemetryListeners = new Set();

  function notifyTelemetryListeners() {
    telemetryListeners.forEach(function (fn) {
      try {
        fn();
      } catch (_err) {
        // Ignore listener error
      }
    });
  }

  function computeKpiSummary() {
    const total = state.apps.length;
    const okApps = state.apps.filter(function (a) { return a.ok; });
    const latencies = state.apps
      .map(function (a) { return a.latencyMs; })
      .filter(function (v) { return typeof v === 'number' && isFinite(v); });
    const payloadBytes = state.apps.reduce(function (sum, a) {
      return sum + (typeof a.entryBytes === 'number' ? a.entryBytes : 0);
    }, 0);
    const totalFiles = state.apps.reduce(function (sum, a) {
      return sum + (typeof a.fileCount === 'number' ? a.fileCount : 0);
    }, 0);
    const pct = total > 0 ? Math.round((okApps.length / total) * 100) : 0;

    let latencyVal = 'N/A';
    let latencyDelta = window.location.protocol === 'file:' ? 'Local file mode' : 'No probes';
    if (latencies.length > 0) {
      const avg = latencies.reduce(function (s, v) { return s + v; }, 0) / latencies.length;
      const min = Math.min.apply(null, latencies);
      const max = Math.max.apply(null, latencies);
      latencyVal = Math.round(avg) + ' ms';
      latencyDelta = 'Range: ' + Math.round(min) + '–' + Math.round(max) + ' ms';
    }

    return {
      total: total,
      okCount: okApps.length,
      countVal: String(total),
      countDelta: state.discoverySources.join(' + ') || 'Idle',
      healthVal: okApps.length + ' / ' + total + ' OK',
      healthDelta: pct + '% reachable',
      latencyVal: latencyVal,
      latencyDelta: latencyDelta,
      payloadVal: payloadBytes > 0 ? formatBytes(payloadBytes) : '-- KB',
      payloadDelta: totalFiles > 0 ? totalFiles + ' files across ' + total + ' directories' : total + ' HTML entry docs',
      payloadBytes: payloadBytes
    };
  }

  function renderKpis() {
    const summary = computeKpiSummary();
    const total = summary.total;

    if (dom.kpiCount) dom.kpiCount.textContent = summary.countVal;
    if (dom.kpiCountDelta) dom.kpiCountDelta.textContent = summary.countDelta;
    if (dom.kpiHealth) dom.kpiHealth.textContent = summary.healthVal;
    if (dom.kpiHealthDelta) dom.kpiHealthDelta.textContent = summary.healthDelta;
    if (dom.kpiLatency) dom.kpiLatency.textContent = summary.latencyVal;
    if (dom.kpiLatencyDelta) dom.kpiLatencyDelta.textContent = summary.latencyDelta;
    if (dom.kpiPayload) dom.kpiPayload.textContent = summary.payloadVal;
    if (dom.kpiPayloadDelta) dom.kpiPayloadDelta.textContent = summary.payloadDelta;

    if (dom.statusMem) {
      const memBytes = state.apps.reduce(function (sum, a) {
        if (typeof a.folderBytes === 'number') return sum + a.folderBytes;
        if (typeof a.entryBytes === 'number') return sum + a.entryBytes;
        return sum;
      }, 0);
      const memState =
        total === 0 ? 'EMPTY' : summary.okCount === total ? 'OK' : summary.okCount + '/' + total + ' OK';
      dom.statusMem.textContent = 'MEM: ' + (memBytes > 0 ? formatBytes(memBytes) : '--') + ' ' + memState;
    }

    notifyTelemetryListeners();
  }

  function renderActionsMenu() {
    if (!dom.appActionsBtn || !dom.appActionsMenu) return;
    const app = state.apps.find(function (a) { return a.slug === state.selectedSlug; });
    if (!app) {
      dom.appActionsBtn.disabled = true;
      dom.appActionsBtn.setAttribute('aria-expanded', 'false');
      dom.appActionsMenu.hidden = true;
      if (dom.actionsMenuTarget) dom.actionsMenuTarget.textContent = 'No application selected';
      if (dom.actionLoadHere) dom.actionLoadHere.textContent = 'Load Here';
      if (dom.actionOpenTab) dom.actionOpenTab.href = '#';
      if (dom.actionOpenGit) dom.actionOpenGit.href = '#';
      return;
    }

    dom.appActionsBtn.disabled = false;
    if (dom.actionsMenuTarget) dom.actionsMenuTarget.textContent = app.title;
    if (dom.actionLoadHere) {
      dom.actionLoadHere.textContent = app.slug === state.mountedSlug ? 'Reload' : 'Load Here';
    }
    const installed = isInstalledApp(app);
    if (dom.actionOpenTab) {
      dom.actionOpenTab.href = installed ? '#' : app.url;
      dom.actionOpenTab.hidden = installed;
    }
    if (dom.actionOpenGit) {
      dom.actionOpenGit.href = installed ? '#' : getAppGitHubUrl(app);
      dom.actionOpenGit.hidden = installed;
    }
  }

  function ensureGridEmptyEl() {
    if (gridEmptyEl) return gridEmptyEl;
    dom.appsGrid.textContent = '';
    gridEmptyEl = document.createElement('div');
    gridEmptyEl.className = 'apps-empty mono';
    gridEmptyEl.hidden = true;
    dom.appsGrid.appendChild(gridEmptyEl);
    return gridEmptyEl;
  }

  function isMainWindowReadyForPreviews() {
    if (!dom.winFrame) return false;
    return (
      !dom.winFrame.classList.contains('is-closed') &&
      !dom.winFrame.classList.contains('is-minimized') &&
      !dom.winFrame.classList.contains('is-restoring-hidden') &&
      !dom.winFrame.classList.contains('is-maximizing-anim')
    );
  }

  function armPreviewLoad(entry, app) {
    const url = app && app.url ? app.url : '';
    entry.pendingApp = app || null;
    entry.pendingUrl = url;
    if (entry.safetyTimer !== null) {
      clearTimeout(entry.safetyTimer);
      entry.safetyTimer = null;
    }
    if (entry.settleTimer !== null) {
      clearTimeout(entry.settleTimer);
      entry.settleTimer = null;
    }

    entry.loadSeq += 1;
    const seq = entry.loadSeq;
    entry.media.classList.remove('is-ready');

    if (!isMainWindowReadyForPreviews() || !app) {
      entry.url = null;
      revokeSessionHolder(entry.sessionHolder);
      if (entry.placeholder) {
        entry.placeholder.textContent = 'Capturing preview...';
      }
      return;
    }

    entry.url = url;
    if (entry.placeholder) {
      entry.placeholder.textContent = 'Capturing preview...';
    }

    entry.safetyTimer = window.setTimeout(function () {
      if (entry.loadSeq !== seq) return;
      entry.safetyTimer = null;
      entry.media.classList.add('is-ready');
      updatePreviewScale(entry.media, entry.iframe);
    }, 4000);

    mountIframeForApp(entry.iframe, app, entry.sessionHolder);
  }

  let pendingPreviewRaf1 = null;
  let pendingPreviewRaf2 = null;

  function cancelScheduledPreviewLoad() {
    if (pendingPreviewRaf1 !== null) {
      cancelAnimationFrame(pendingPreviewRaf1);
      pendingPreviewRaf1 = null;
    }
    if (pendingPreviewRaf2 !== null) {
      cancelAnimationFrame(pendingPreviewRaf2);
      pendingPreviewRaf2 = null;
    }
  }

  const previewIntersectionObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(function (entries) {
        for (let i = 0; i < entries.length; i++) {
          const ioEntry = entries[i];
          if (!ioEntry.isIntersecting) continue;
          const card = ioEntry.target;
          const slug = card.getAttribute('data-slug');
          if (!slug) continue;
          const entry = cardRegistry.get(slug);
          if (!entry || isAppHidden(slug)) continue;
          if (entry.pendingUrl && entry.pendingApp && entry.url !== entry.pendingUrl) {
            armPreviewLoad(entry, entry.pendingApp);
          }
          previewIntersectionObserver.unobserve(card);
        }
      }, { rootMargin: '120px' })
    : null;

  function loadPendingPreviewsIfReady() {
    if (!isMainWindowReadyForPreviews()) return;
    cardRegistry.forEach(function (entry, slug) {
      if (isAppHidden(slug)) return;
      if (entry.pendingUrl && entry.pendingApp && entry.url !== entry.pendingUrl) {
        if (previewIntersectionObserver && entry.card) {
          previewIntersectionObserver.observe(entry.card);
        } else {
          armPreviewLoad(entry, entry.pendingApp);
        }
      }
    });
  }

  function schedulePendingPreviewsAfterPaint() {
    cancelScheduledPreviewLoad();
    pendingPreviewRaf1 = requestAnimationFrame(function () {
      pendingPreviewRaf1 = null;
      pendingPreviewRaf2 = requestAnimationFrame(function () {
        pendingPreviewRaf2 = null;
        loadPendingPreviewsIfReady();
      });
    });
  }

  function unloadAllPreviews() {
    cancelScheduledPreviewLoad();
    cardRegistry.forEach(function (entry) {
      if (entry.safetyTimer !== null) {
        clearTimeout(entry.safetyTimer);
        entry.safetyTimer = null;
      }
      if (entry.settleTimer !== null) {
        clearTimeout(entry.settleTimer);
        entry.settleTimer = null;
      }
      entry.loadSeq += 1;
      entry.url = null;
      revokeSessionHolder(entry.sessionHolder);
      entry.media.classList.remove('is-ready');
      if (entry.placeholder) {
        entry.placeholder.textContent = 'Capturing preview...';
      }
      if (entry.iframe) {
        entry.iframe.removeAttribute('srcdoc');
        if (entry.iframe.hasAttribute('src')) {
          entry.iframe.removeAttribute('src');
        }
      }
    });
  }

  function createAppCard(app) {
    const card = document.createElement('article');
    card.className = 'app-card';
    card.setAttribute('data-slug', app.slug);
    card.setAttribute('role', 'option');
    card.setAttribute('tabindex', '0');

    // Live scaled application preview iframe
    const media = document.createElement('div');
    media.className = 'app-card-media';
    media.setAttribute('role', 'img');
    media.setAttribute('aria-label', app.title + ' preview');

    const placeholder = document.createElement('div');
    placeholder.className = 'app-preview-placeholder mono';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.textContent = 'Capturing preview...';

    const iframe = document.createElement('iframe');
    iframe.className = 'app-preview-iframe';
    iframe.width = String(PREVIEW_VIEWPORT_W);
    iframe.height = String(PREVIEW_VIEWPORT_H);
    iframe.title = app.title + ' preview';
    iframe.tabIndex = -1;
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('scrolling', 'no');
    iframe.setAttribute('loading', 'lazy');
    iframe.setAttribute('inert', '');

    media.appendChild(placeholder);
    media.appendChild(iframe);
    card.appendChild(media);

    // Application Title + Description + Tags beneath preview
    const body = document.createElement('div');
    body.className = 'app-card-body';

    const titleLink = document.createElement('a');
    titleLink.className = 'app-title-link';
    body.appendChild(titleLink);

    const descEl = document.createElement('div');
    descEl.className = 'app-desc';
    body.appendChild(descEl);

    const flagsEl = document.createElement('div');
    flagsEl.className = 'app-flags';
    body.appendChild(flagsEl);

    card.appendChild(body);

    const entry = {
      card: card,
      media: media,
      placeholder: placeholder,
      iframe: iframe,
      titleLink: titleLink,
      descEl: descEl,
      flagsEl: flagsEl,
      url: null,
      pendingUrl: null,
      pendingApp: null,
      sessionHolder: { session: null, seq: 0 },
      loadSeq: 0,
      settleTimer: null,
      safetyTimer: null
    };

    iframe.addEventListener('load', function () {
      const seq = entry.loadSeq;
      if (entry.safetyTimer !== null) {
        clearTimeout(entry.safetyTimer);
        entry.safetyTimer = null;
      }
      if (entry.settleTimer !== null) {
        clearTimeout(entry.settleTimer);
        entry.settleTimer = null;
      }

      try {
        const doc = iframe.contentDocument;
        if (doc) {
          if (doc.documentElement) doc.documentElement.style.overflow = 'hidden';
          if (doc.body) doc.body.style.overflow = 'hidden';
        }
      } catch (_e) {
        // Cross-origin (e.g., file:// opaque origin) — ignore
      }

      if (document.activeElement === iframe) {
        iframe.blur();
      }

      const settleMs = window.location.protocol === 'file:' ? 450 : 250;
      entry.settleTimer = window.setTimeout(function () {
        if (entry.loadSeq !== seq) return;
        entry.settleTimer = null;
        media.classList.add('is-ready');
        updatePreviewScale(media, iframe);
        if (document.activeElement === iframe) {
          iframe.blur();
        }
      }, settleMs);
    });

    if (previewResizeObserver) {
      previewResizeObserver.observe(media);
    }

    return entry;
  }

  function updateAppCard(entry, app, forceReloadPreviews) {
    const isSelected = app.slug === state.selectedSlug;
    const isMounted = app.slug === state.mountedSlug;

    entry.card.classList.toggle('is-selected', isSelected);
    entry.card.classList.toggle('is-mounted', isMounted);
    entry.card.setAttribute('aria-selected', isSelected ? 'true' : 'false');

    entry.media.setAttribute('aria-label', app.title + ' preview');
    entry.iframe.title = app.title + ' preview';

    entry.titleLink.href = app.url;
    entry.titleLink.textContent = app.title;

    if (app.description) {
      entry.descEl.textContent = app.description;
      entry.descEl.hidden = false;
    } else {
      entry.descEl.textContent = '';
      entry.descEl.hidden = true;
    }

    entry.flagsEl.textContent = '';
    if (isInstalledApp(app)) {
      const extTag = document.createElement('span');
      extTag.className = 'retro-tag am-badge-external';
      extTag.textContent = 'External';
      entry.flagsEl.appendChild(extTag);
    }
    (app.tags || []).forEach(function (tag) {
      const tagBtn = document.createElement('button');
      tagBtn.type = 'button';
      const isActive = state.filterText.trim().toLowerCase() === tag.toLowerCase();
      tagBtn.className = 'retro-tag retro-tag-btn' + (isActive ? ' is-active' : '');
      tagBtn.setAttribute('data-filter-tag', tag);
      tagBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      tagBtn.title = isActive ? 'Clear tag filter: ' + tag : 'Filter by tag: ' + tag;
      tagBtn.textContent = tag;
      entry.flagsEl.appendChild(tagBtn);
    });

    if (isMounted) {
      const mountedTag = document.createElement('span');
      mountedTag.className = 'retro-tag retro-tag-accent2';
      mountedTag.textContent = 'Active';
      entry.flagsEl.appendChild(mountedTag);
    }

    if (forceReloadPreviews || entry.url !== app.url) {
      armPreviewLoad(entry, app);
    }
  }

  function renderSortMenu() {
    const keyLabels = { name: 'Name', size: 'Size', uses: 'Uses', slug: 'Slug', latency: 'Latency' };
    const isAsc = state.sortDir !== 'desc';
    if (dom.appSortMenu) {
      dom.appSortMenu.querySelectorAll('[data-sort-key]').forEach(function (btn) {
        btn.setAttribute('aria-checked', String(btn.getAttribute('data-sort-key') === state.sortKey));
      });
      dom.appSortMenu.querySelectorAll('[data-sort-dir]').forEach(function (btn) {
        btn.setAttribute('aria-checked', String(btn.getAttribute('data-sort-dir') === (isAsc ? 'asc' : 'desc')));
      });
    }
    if (dom.contextMenu) {
      dom.contextMenu.querySelectorAll('[data-context-sort-key]').forEach(function (btn) {
        btn.setAttribute('aria-checked', String(btn.getAttribute('data-context-sort-key') === state.sortKey));
      });
    }
    if (dom.appSortBtn) {
      dom.appSortBtn.title = 'Sort: ' + (keyLabels[state.sortKey] || 'Name') + ' (' + (isAsc ? 'Asc' : 'Desc') + ')';
    }
  }

  function renderTable(forceReloadPreviews) {
    const emptyEl = ensureGridEmptyEl();
    const unhiddenApps = getUnhiddenApps();
    const visible = getVisibleApps();
    dom.filterCount.textContent = visible.length + ' / ' + unhiddenApps.length + ' apps';

    renderSortMenu();

    const activeSlugs = new Set(unhiddenApps.map(function (a) { return a.slug; }));
    Array.from(cardRegistry.keys()).forEach(function (slug) {
      if (!activeSlugs.has(slug)) {
        const old = cardRegistry.get(slug);
        if (previewResizeObserver) {
          previewResizeObserver.unobserve(old.media);
        }
        if (old.safetyTimer !== null) clearTimeout(old.safetyTimer);
        if (old.settleTimer !== null) clearTimeout(old.settleTimer);
        revokeSessionHolder(old.sessionHolder);
        if (old.iframe) {
          old.iframe.removeAttribute('srcdoc');
          old.iframe.removeAttribute('src');
        }
        old.card.remove();
        cardRegistry.delete(slug);
      }
    });

    unhiddenApps.forEach(function (app) {
      let entry = cardRegistry.get(app.slug);
      if (!entry) {
        entry = createAppCard(app);
        cardRegistry.set(app.slug, entry);
        dom.appsGrid.appendChild(entry.card);
      }
      updateAppCard(entry, app, Boolean(forceReloadPreviews));
    });

    const visibleOrder = new Map();
    visible.forEach(function (app, idx) {
      visibleOrder.set(app.slug, idx);
    });

    cardRegistry.forEach(function (entry, slug) {
      if (visibleOrder.has(slug)) {
        entry.card.hidden = false;
        entry.card.style.order = String(visibleOrder.get(slug));
      } else {
        entry.card.hidden = true;
      }
    });

    if (visible.length === 0) {
      emptyEl.textContent = unhiddenApps.length === 0
        ? (state.apps.length === 0
          ? 'No applications discovered under ./apps/.'
          : 'All applications are hidden. Install them in Marketplace.')
        : 'No applications match filter "' + state.filterText + '".';
      emptyEl.hidden = false;
    } else {
      emptyEl.hidden = true;
    }

    requestAnimationFrame(updateAllPreviewScales);
    renderActionsMenu();
  }

  function createMobileHomeIconSvg(size) {
    const px = size || 14;
    const svg = createSvgEl('svg', { viewBox: '0 0 16 16', width: px, height: px, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
    [
      { x: 7, y: 1, w: 2, h: 2 },
      { x: 5, y: 3, w: 6, h: 2 },
      { x: 3, y: 5, w: 10, h: 2 },
      { x: 1, y: 7, w: 14, h: 1 },
      { x: 3, y: 8, w: 10, h: 7 }
    ].forEach(function (r) {
      svg.appendChild(createSvgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'currentColor' }));
    });
    svg.appendChild(createSvgEl('rect', { x: 6, y: 10, width: 4, height: 5, fill: 'var(--d-surface2)' }));
    return svg;
  }

  function createAppIconSvg(slug, size) {
    const px = size || 28;
    const svg = createSvgEl('svg', {
      viewBox: '0 0 16 16',
      width: px,
      height: px,
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true'
    });

    function drawPaintbrushBadge() {
      // Backing halo so the brush reads cleanly over any icon background
      svg.appendChild(createSvgEl('rect', { x: 0, y: 0, width: 3, height: 2, fill: 'var(--d-surface)' }));
      svg.appendChild(createSvgEl('rect', { x: 0, y: 1, width: 4, height: 2, fill: 'var(--d-surface)' }));
      svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 4, height: 2, fill: 'var(--d-surface)' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 5, height: 3, fill: 'var(--d-surface)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 5, width: 3, height: 2, fill: 'var(--d-surface)' }));
      // Handle
      svg.appendChild(createSvgEl('rect', { x: 1, y: 0, width: 1, height: 1, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 1, y: 1, width: 2, height: 1, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 2, height: 1, fill: 'var(--d-text)' }));
      // Ferrule
      svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 2, height: 1, fill: 'var(--d-border)' }));
      // Bristles
      svg.appendChild(createSvgEl('rect', { x: 4, y: 4, width: 2, height: 2, fill: 'var(--d-accent2)' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 5, width: 2, height: 1, fill: 'var(--d-accent2)' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 1, fill: 'var(--d-accent2)' }));
    }

    switch (slug) {
      case 'dashboard-design':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 13, height: 13, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 11, height: 11, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 9, width: 2, height: 4, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 7, width: 2, height: 6, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 5, width: 2, height: 8, fill: 'var(--d-accent)' }));
        drawPaintbrushBadge();
        break;
      case 'website-design':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 13, height: 11, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 4, width: 11, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 6, width: 11, height: 7, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 3, height: 5, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 7, width: 5, height: 2, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 10, width: 5, height: 2, fill: 'var(--d-border)' }));
        drawPaintbrushBadge();
        break;
      case 'general-design':
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 5, height: 5, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 3, width: 5, height: 5, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 5, height: 5, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 8, width: 5, height: 5, fill: 'var(--d-text)' }));
        drawPaintbrushBadge();
        break;
      case 'icon-design':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 13, height: 13, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 11, height: 11, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 4, width: 1, height: 9, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 9, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 5, height: 5, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        drawPaintbrushBadge();
        break;
      case 'ai-connect':
        // Plug / neural connector node
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 12, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 10, height: 10, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 5, width: 3, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 5, width: 3, height: 3, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 9, width: 4, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 2, height: 2, fill: 'var(--d-text)' }));
        break;
      case 'ai-cost-calculator':
        // Calculator with dollar sign
        svg.appendChild(createSvgEl('rect', { x: 1, y: 1, width: 13, height: 14, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 11, height: 12, fill: 'var(--d-surface2)' }));
        // Display screen
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 9, height: 3, fill: 'var(--d-accent)' }));
        // Side keypad buttons
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 1, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 10, width: 1, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 12, width: 1, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 8, width: 1, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 10, width: 1, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 12, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        // Centered dollar sign
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 1, height: 7, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 5, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 9, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 5, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 11, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 12, width: 5, height: 1, fill: 'var(--d-text)' }));
        break;
      case 'har-analyzer':
        // Circular magnifying glass rim
        svg.appendChild(createSvgEl('rect', { x: 4, y: 1, width: 4, height: 10, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 8, height: 8, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 4, width: 10, height: 4, fill: 'var(--d-border)' }));
        // Inner lens
        svg.appendChild(createSvgEl('rect', { x: 4, y: 2, width: 4, height: 8, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 6, height: 6, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 4, width: 8, height: 4, fill: 'var(--d-surface2)' }));
        // Lens accent line
        svg.appendChild(createSvgEl('rect', { x: 4, y: 5, width: 4, height: 1, fill: 'var(--d-accent)' }));
        // Diagonal handle
        svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 2, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 11, width: 2, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 13, width: 2, height: 2, fill: 'var(--d-text)' }));
        break;
      case 'rc-travel':
        // Notebook cover & page
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: 'var(--d-surface2)' }));
        // Header band
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 2, fill: 'var(--d-accent)' }));
        // Right-edge planner tabs
        svg.appendChild(createSvgEl('rect', { x: 14, y: 3, width: 1, height: 2, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 14, y: 7, width: 1, height: 2, fill: 'var(--d-accent)' }));
        // Spiral binding rings
        svg.appendChild(createSvgEl('rect', { x: 1, y: 3, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 6, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 9, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 12, width: 2, height: 1, fill: 'var(--d-text)' }));
        // Itinerary checkboxes & ruled lines
        svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 6, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 9, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 9, width: 5, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 12, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 12, width: 4, height: 1, fill: 'var(--d-border)' }));
        break;
      case 'rc-typing':
        // Cable
        svg.appendChild(createSvgEl('rect', { x: 7, y: 2, width: 3, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 3, width: 1, height: 1, fill: 'var(--d-border)' }));
        // Outer chassis & inner bezel
        svg.appendChild(createSvgEl('rect', { x: 0, y: 4, width: 16, height: 10, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 14, height: 8, fill: 'var(--d-surface2)' }));
        // Top key row
        svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 6, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 6, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 6, width: 2, height: 1, fill: 'var(--d-text)' }));
        // Middle key row (Tab/Caps + keys + Enter)
        svg.appendChild(createSvgEl('rect', { x: 2, y: 8, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 8, width: 3, height: 1, fill: 'var(--d-text)' }));
        // Bottom row (modifiers + Spacebar)
        svg.appendChild(createSvgEl('rect', { x: 2, y: 10, width: 2, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 6, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 10, width: 2, height: 2, fill: 'var(--d-text)' }));
        break;
      case 'pinball':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: '#12142b' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 4, width: 2, height: 2, fill: '#eef2ff' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 1, height: 1, fill: '#ffdf73' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 7, width: 1, height: 1, fill: '#ffdf73' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 3, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 10, width: 3, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 11, width: 1, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 11, width: 1, height: 1, fill: 'var(--d-accent)' }));
        break;
      case 'solitaire':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: '#faf9f6' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 4, width: 2, height: 2, fill: '#171717' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 4, height: 3, fill: '#171717' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 6, height: 2, fill: '#171717' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 2, height: 2, fill: '#171717' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 11, width: 4, height: 1, fill: '#171717' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 3, width: 1, height: 1, fill: 'var(--d-accent)' }));
        break;
      case 'amazon-returns':
        // Return box frame with left return arrow
        svg.appendChild(createSvgEl('rect', { x: 1, y: 3, width: 14, height: 11, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 4, width: 12, height: 9, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 1, width: 10, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 2, width: 8, height: 1, fill: 'var(--d-muted)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 7, height: 2, fill: '#f59e0b' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 1, height: 2, fill: '#f59e0b' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 1, height: 4, fill: '#f59e0b' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 1, height: 1, fill: '#f59e0b' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 11, width: 1, height: 1, fill: '#f59e0b' }));
        break;
      case 'to-do-list':
        // Todo card frame & page
        svg.appendChild(createSvgEl('rect', { x: 1, y: 0, width: 14, height: 16, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-surface2)' }));
        // Row 1: checked box + task line
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 3, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 4, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 3, width: 5, height: 1, fill: 'var(--d-muted)' }));
        // Row 2: checked box + task line
        svg.appendChild(createSvgEl('rect', { x: 3, y: 6, width: 3, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 4, height: 1, fill: 'var(--d-muted)' }));
        // Row 3: blank hollow checkbox + task line
        svg.appendChild(createSvgEl('rect', { x: 3, y: 10, width: 3, height: 3, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 11, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 11, width: 5, height: 1, fill: 'var(--d-text)' }));
        break;
      case 'shell':
      case 'linux-shell':
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 8, fill: '#111111' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 9, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 3, height: 1, fill: '#33ff66' }));
        break;
      case 'messaging':
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 3, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 2, width: 3, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 4, width: 14, height: 2, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 0, y: 6, width: 16, height: 5, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 11, width: 14, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 12, width: 4, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 12, width: 4, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 13, width: 2, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 13, width: 2, height: 1, fill: '#5865F2' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 3, height: 3, fill: '#ffffff' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 7, width: 3, height: 3, fill: '#ffffff' }));
        break;
      case 'code':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: '#111111' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 1, height: 2, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 9, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 2, height: 4, fill: '#6cb6ff' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 7, width: 1, height: 2, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 6, width: 1, height: 1, fill: '#33ff66' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 9, width: 1, height: 1, fill: '#33ff66' }));
        break;
      case 'preview':
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 8, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 6, height: 4, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 2, height: 2, fill: '#ffffff' }));
        break;
      case 'files':
        svg.appendChild(createSvgEl('rect', { x: 1, y: 3, width: 6, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 4, width: 4, height: 2, fill: '#e6b84c' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 14, height: 9, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 12, height: 7, fill: '#f2cf66' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 12, height: 1, fill: '#fff0b3' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 12, width: 12, height: 1, fill: '#c9972c' }));
        break;
      case 'statistics':
        svg.appendChild(createSvgEl('rect', { x: 5, y: 1, width: 6, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 10, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 14, height: 6, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 6, height: 12, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 10, height: 10, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 6, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 4, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 7, width: 3, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 2, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 11, width: 4, height: 1, fill: 'var(--d-accent)' }));
        break;
      case 'log':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 4, width: 2, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 4, width: 5, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 2, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 4, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 2, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 5, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 2, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 10, width: 3, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 12, width: 6, height: 1, fill: 'var(--d-border)' }));
        break;
      case 'manager':
        svg.appendChild(createSvgEl('rect', { x: 0, y: 1, width: 16, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 2, width: 1, height: 1, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 4, width: 14, height: 10, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 5, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 5, width: 2, height: 2, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 5, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 9, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 9, width: 2, height: 2, fill: 'var(--d-accent2)' }));
        break;
      case 'marketplace':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 3, width: 2, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 3, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 3, width: 2, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 3, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 14, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 7, width: 12, height: 7, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 10, height: 6, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 9, width: 4, height: 3, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 3, height: 4, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 13, width: 14, height: 1, fill: 'var(--d-text)' }));
        break;
      case 'activity-monitor':
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 10, fill: '#0b1912' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 8, width: 3, height: 1, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 2, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 4, width: 1, height: 2, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 1, height: 5, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 9, width: 1, height: 2, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 7, width: 1, height: 2, fill: '#33d17a' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 8, width: 4, height: 1, fill: '#33d17a' }));
        break;
      case 'mobile':
        svg.appendChild(createSvgEl('rect', { x: 4, y: 1, width: 8, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 6, height: 12, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 3, width: 6, height: 9, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 2, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 4, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 4, width: 1, height: 2, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 7, width: 1, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 7, width: 2, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 13, width: 2, height: 1, fill: 'var(--d-text)' }));
        break;
      case 'paint':
        // Paint brushes in a paint bucket
        // Left brush (red bristles, metal ferrule, wooden handle)
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 2, height: 2, fill: '#d94848' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 2, height: 1, fill: '#9aa4af' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 4, width: 1, height: 2, fill: '#b57c42' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 5, width: 1, height: 2, fill: '#b57c42' }));
        // Center brush (yellow bristles, metal ferrule, wooden handle)
        svg.appendChild(createSvgEl('rect', { x: 7, y: 0, width: 2, height: 2, fill: '#f2b824' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 2, width: 2, height: 1, fill: '#9aa4af' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 3, width: 2, height: 4, fill: '#8c5c2e' }));
        // Right brush (blue bristles, metal ferrule, wooden handle)
        svg.appendChild(createSvgEl('rect', { x: 12, y: 1, width: 2, height: 2, fill: '#2e7dd1' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 3, width: 2, height: 1, fill: '#9aa4af' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 4, width: 1, height: 2, fill: '#c48e54' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 5, width: 1, height: 2, fill: '#c48e54' }));
        // Bucket side wire handle nubs
        svg.appendChild(createSvgEl('rect', { x: 2, y: 8, width: 1, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 8, width: 1, height: 3, fill: 'var(--d-text)' }));
        // Paint bucket body
        svg.appendChild(createSvgEl('rect', { x: 3, y: 6, width: 10, height: 9, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 8, height: 1, fill: '#cfd4d9' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 8, height: 6, fill: '#dfe4ea' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 2, height: 6, fill: '#f5f7fa' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 8, width: 2, height: 6, fill: '#b0b8c2' }));
        // Overflowing paint drip along rim
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 8, height: 1, fill: '#2e7dd1' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 2, height: 2, fill: '#2e7dd1' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 8, width: 1, height: 3, fill: '#2e7dd1' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 8, width: 1, height: 1, fill: '#2e7dd1' }));
        break;
      case 'education':
        // Simple graduation cap (mortarboard) pixel icon
        svg.appendChild(createSvgEl('rect', { x: 7, y: 3, width: 2, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 4, width: 6, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 5, width: 10, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 6, width: 14, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 10, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 6, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 2, height: 1, fill: 'var(--d-text)' }));
        // Skull cap
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 8, width: 1, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 9, width: 3, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 9, width: 3, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 10, width: 10, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 11, width: 8, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 12, width: 4, height: 1, fill: 'var(--d-text)' }));
        // Simple hanging tassel
        svg.appendChild(createSvgEl('rect', { x: 14, y: 7, width: 1, height: 5, fill: '#e3b341' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 12, width: 3, height: 1, fill: '#e3b341' }));
        break;
      case 'testing':
        // Clipboard pixel icon with checkmark and grade badge
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 13, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 10, height: 11, fill: 'var(--d-surface2)' }));
        // Top clip
        svg.appendChild(createSvgEl('rect', { x: 5, y: 1, width: 6, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 2, width: 4, height: 1, fill: '#e3b341' }));
        // Test lines
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 6, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 4, height: 1, fill: 'var(--d-text)' }));
        // Green checkmark
        svg.appendChild(createSvgEl('rect', { x: 5, y: 11, width: 1, height: 1, fill: '#15803d' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 12, width: 1, height: 1, fill: '#15803d' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 11, width: 1, height: 1, fill: '#15803d' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 10, width: 1, height: 1, fill: '#15803d' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 2, height: 1, fill: '#15803d' }));
        break;
      case 'programming':
        // Simple pixel IDE window icon with </> emblem
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 8, fill: '#0f172a' }));
        // <
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 9, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 1, height: 1, fill: '#38bdf8' }));
        // /
        svg.appendChild(createSvgEl('rect', { x: 8, y: 6, width: 1, height: 2, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 9, width: 1, height: 2, fill: '#38bdf8' }));
        // >
        svg.appendChild(createSvgEl('rect', { x: 10, y: 6, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 7, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 8, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 9, width: 1, height: 1, fill: '#38bdf8' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 10, width: 1, height: 1, fill: '#38bdf8' }));
        break;
      case 'npc-studio':
        // Pixel character sprite editor icon
        svg.appendChild(createSvgEl('rect', { x: 1, y: 1, width: 14, height: 14, fill: '#1e1b2e' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 3, width: 8, height: 6, fill: '#4f86f7' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 5, width: 2, height: 2, fill: '#ffffff' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 5, width: 2, height: 2, fill: '#ffffff' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 9, width: 6, height: 3, fill: '#2d5ec4' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 12, width: 2, height: 2, fill: '#4f86f7' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 12, width: 2, height: 2, fill: '#4f86f7' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 2, width: 3, height: 3, fill: '#f5c542' }));
        break;
      case 'browser':
        // Pixel web browser globe icon
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 8, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 4, height: 6, fill: '#2f81f7' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 6, height: 4, fill: '#2f81f7' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 6, height: 1, fill: '#ffffff' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 2, height: 6, fill: '#58a6ff' }));
        break;
      case 'sheet':
        // Spreadsheet / table graph pixel icon
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 3, fill: '#1f883d' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 7, width: 12, height: 6, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 7, width: 1, height: 6, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 7, width: 1, height: 6, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 10, width: 12, height: 1, fill: 'var(--d-border)' }));
        break;
      case 'site-exporter':
        // Archive box icon with downward export arrow
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 13, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 10, height: 3, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 10, height: 7, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 2, height: 4, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 11, width: 6, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 12, width: 4, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 13, width: 2, height: 1, fill: 'var(--d-accent)' }));
        break;
      case 'nugget':
        // Hardcover pixel book icon with spine, pages, and bookmark ribbon
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: '#2a1745' }));
        // Cover
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 8, height: 10, fill: '#6b3fa0' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 8, height: 1, fill: '#8a5cc4' }));
        // Spine
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 2, height: 12, fill: '#4f2d7a' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 4, width: 2, height: 1, fill: '#e3b341' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 10, width: 2, height: 1, fill: '#e3b341' }));
        // Gold cover emblem / title lines
        svg.appendChild(createSvgEl('rect', { x: 7, y: 5, width: 4, height: 1, fill: '#e3b341' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 3, height: 1, fill: '#ffe07d' }));
        // Cream pages at bottom edge
        svg.appendChild(createSvgEl('rect', { x: 4, y: 12, width: 9, height: 2, fill: '#f5f0e1' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 13, width: 9, height: 1, fill: '#d4cbb5' }));
        // Bookmark ribbon
        svg.appendChild(createSvgEl('rect', { x: 9, y: 12, width: 2, height: 3, fill: '#c0392b' }));
        break;
      case 'calendar':
        // Classic calendar icon with binding rings, red header, and day grid
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 13, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 3, fill: '#cc3333' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 12, height: 8, fill: 'var(--d-surface2)' }));
        // Top binding rings
        svg.appendChild(createSvgEl('rect', { x: 4, y: 1, width: 2, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 2, width: 1, height: 1, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 1, width: 2, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 2, width: 1, height: 1, fill: 'var(--d-surface2)' }));
        // Day grid (3x2) with highlighted active date
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 7, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 11, width: 2, height: 2, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 11, width: 2, height: 2, fill: '#cc3333' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 11, width: 2, height: 2, fill: 'var(--d-border)' }));
        break;
      case 'agent-context-studio':
        // Document outline with header bar and context/schema lines
        svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 12, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 12, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 2, fill: 'var(--d-accent)' }));
        // Folded corner hint
        svg.appendChild(createSvgEl('rect', { x: 11, y: 1, width: 3, height: 3, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 1, width: 1, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 3, width: 3, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 2, width: 1, height: 1, fill: 'var(--d-border)' }));
        // Braces + code/context lines
        svg.appendChild(createSvgEl('rect', { x: 5, y: 6, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 1, height: 3, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 4, height: 1, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 8, width: 3, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 10, width: 4, height: 1, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 12, width: 1, height: 1, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 12, width: 6, height: 1, fill: 'var(--d-muted)' }));
        break;
      case 'c2pa-verifier':
        // Shield outline with green verification checkmark
        svg.appendChild(createSvgEl('rect', { x: 3, y: 1, width: 10, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 6, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 10, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 8, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 12, width: 6, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 13, width: 4, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 14, width: 2, height: 1, fill: 'var(--d-text)' }));
        // Inner surface
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 6, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 8, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 6, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 12, width: 4, height: 1, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 13, width: 2, height: 1, fill: 'var(--d-surface2)' }));
        // Checkmark
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 1, height: 2, fill: '#2e8b57' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 8, width: 1, height: 2, fill: '#2e8b57' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 1, height: 2, fill: '#2e8b57' }));
        svg.appendChild(createSvgEl('rect', { x: 8, y: 6, width: 1, height: 2, fill: '#2e8b57' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 5, width: 1, height: 2, fill: '#2e8b57' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 4, width: 1, height: 2, fill: '#2e8b57' }));
        break;
      case 'local-media-studio':
        // Film frame with sprocket holes and center redaction bar
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-text)' }));
        // Sprocket holes
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 1, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 7, width: 1, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 11, width: 1, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 3, width: 1, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 7, width: 1, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 11, width: 1, height: 2, fill: 'var(--d-surface)' }));
        // Inner viewport
        svg.appendChild(createSvgEl('rect', { x: 4, y: 3, width: 8, height: 10, fill: '#1f2430' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 4, width: 6, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 4, height: 2, fill: 'var(--d-border)' }));
        // Center redaction bar
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 8, height: 2, fill: '#000000' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 1, height: 2, fill: '#e05252' }));
        svg.appendChild(createSvgEl('rect', { x: 11, y: 7, width: 1, height: 2, fill: '#e05252' }));
        break;
      case 'local-sql-bench':
        // Stacked 3-tier database cylinder
        svg.appendChild(createSvgEl('rect', { x: 3, y: 1, width: 10, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 14, width: 10, height: 1, fill: 'var(--d-text)' }));
        // Top cap
        svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 10, height: 2, fill: 'var(--d-accent)' }));
        // Tier 1
        svg.appendChild(createSvgEl('rect', { x: 3, y: 5, width: 10, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 5, width: 2, height: 1, fill: 'var(--d-accent)' }));
        // Tier 2
        svg.appendChild(createSvgEl('rect', { x: 3, y: 8, width: 10, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 2, height: 1, fill: 'var(--d-accent2)' }));
        // Tier 3
        svg.appendChild(createSvgEl('rect', { x: 3, y: 11, width: 10, height: 2, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 11, width: 2, height: 1, fill: 'var(--d-accent)' }));
        break;
      case 'music-player':
        // Pixel-art headphones / musical note
        svg.appendChild(createSvgEl('rect', { x: 1, y: 1, width: 14, height: 14, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 12, fill: 'var(--d-surface2)' }));
        // Beam
        svg.appendChild(createSvgEl('rect', { x: 6, y: 3, width: 7, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 5, width: 7, height: 1, fill: 'var(--d-text)' }));
        // Stems
        svg.appendChild(createSvgEl('rect', { x: 6, y: 5, width: 1, height: 6, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 12, y: 5, width: 1, height: 5, fill: 'var(--d-text)' }));
        // Note heads
        svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 3, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 9, width: 3, height: 2, fill: 'var(--d-accent2)' }));
        break;
      case 'passkey-lab':
        // Gold pixel key
        // Bow outline
        svg.appendChild(createSvgEl('rect', { x: 2, y: 4, width: 4, height: 8, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 6, height: 6, fill: 'var(--d-text)' }));
        // Bow gold fill + cutout hole
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 4, height: 6, fill: '#e6b84c' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 1, height: 2, fill: 'var(--d-surface)' }));
        // Shaft outline + gold bar
        svg.appendChild(createSvgEl('rect', { x: 7, y: 6, width: 8, height: 4, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 7, width: 7, height: 2, fill: '#e6b84c' }));
        // Key teeth
        svg.appendChild(createSvgEl('rect', { x: 10, y: 10, width: 2, height: 2, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 9, width: 1, height: 2, fill: '#e6b84c' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 10, width: 2, height: 3, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 13, y: 9, width: 1, height: 3, fill: '#e6b84c' }));
        break;
      case 'password-manager':
        // Pixel padlock icon
        svg.appendChild(createSvgEl('rect', { x: 5, y: 2, width: 6, height: 1, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 3, width: 2, height: 4, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 10, y: 3, width: 2, height: 4, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 7, width: 10, height: 7, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 8, height: 5, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 2, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 11, width: 2, height: 1, fill: 'var(--d-surface)' }));
        break;
      case 'apps':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 5, height: 5, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 2, width: 5, height: 5, fill: 'var(--d-accent2)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 9, width: 5, height: 5, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 5, height: 5, fill: 'var(--d-text)' }));
        break;
      case 'ai':
        svg.appendChild(createSvgEl('rect', { x: 2, y: 2, width: 12, height: 12, fill: 'var(--d-text)' }));
        svg.appendChild(createSvgEl('rect', { x: 3, y: 3, width: 10, height: 10, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 7, y: 4, width: 2, height: 8, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 8, height: 2, fill: 'var(--d-surface)' }));
        svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 4, height: 4, fill: 'var(--d-accent2)' }));
        break;
      default:
        svg.appendChild(createSvgEl('rect', { x: 1, y: 2, width: 14, height: 12, fill: 'var(--d-border)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 3, width: 12, height: 2, fill: 'var(--d-accent)' }));
        svg.appendChild(createSvgEl('rect', { x: 2, y: 5, width: 12, height: 8, fill: 'var(--d-surface2)' }));
        svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 6, height: 4, fill: 'var(--d-accent2)' }));
        break;
    }

    return svg;
  }

  function computeMobileGridMetrics(availW, availH) {
    if (availW <= 0 || availH <= 0) return null;
    const cols = 3;
    const rows = 3;
    const gapX = Math.max(4, Math.min(14, Math.round(availW * 0.025)));
    const gapY = Math.max(4, Math.min(14, Math.round(availH * 0.025)));
    const pad = 4;
    const cellW = (availW - pad - gapX * 2) / 3;
    const cellH = (availH - pad - gapY * 2) / 3;
    if (cellW <= 0 || cellH <= 0) return null;

    let tilePad = cellH < 72 ? 1 : (cellH < 96 ? 2 : 4);
    let tileGap = cellH < 72 ? 2 : (cellH < 96 ? 4 : 6);
    let labelLines = cellH < 76 ? 1 : 2;
    let fontSize = Math.max(9, Math.min(13, Math.round(Math.min(cellW * 0.14, cellH * 0.14))));
    let labelMaxH = Math.ceil(labelLines * fontSize * 1.18) + 4;
    let maxIconFromH = Math.floor(cellH - tilePad * 2 - tileGap - labelMaxH - 2);
    let maxIconFromW = Math.floor(cellW - tilePad * 2 - 4);
    let iconSize = Math.min(64, maxIconFromH, maxIconFromW);

    if (iconSize < 20 && labelLines === 2) {
      labelLines = 1;
      tilePad = 1;
      tileGap = 2;
      fontSize = Math.max(9, Math.min(11, fontSize));
      labelMaxH = Math.ceil(labelLines * fontSize * 1.18) + 4;
      maxIconFromH = Math.floor(cellH - tilePad * 2 - tileGap - labelMaxH - 2);
      maxIconFromW = Math.floor(cellW - tilePad * 2 - 4);
      iconSize = Math.min(64, maxIconFromH, maxIconFromW);
    }

    iconSize = Math.max(18, iconSize);
    const svgSize = Math.max(14, Math.min(42, Math.round(iconSize * 0.64)));
    return {
      cols: cols,
      rows: rows,
      gapX: gapX,
      gapY: gapY,
      tilePad: tilePad,
      tileGap: tileGap,
      labelLines: labelLines,
      fontSize: fontSize,
      iconSize: iconSize,
      svgSize: svgSize
    };
  }

  function fitMobileAppGrid(gridEl, containerEl) {
    if (!gridEl) return;
    const pagerEl = gridEl.querySelector('.mobile-apps-pager');
    const host = pagerEl || containerEl || gridEl;
    const availW = host.clientWidth;
    const availH = host.clientHeight;
    if (availW <= 0 || availH <= 0) return;

    const metrics = computeMobileGridMetrics(availW, availH);
    if (!metrics) return;

    gridEl.style.setProperty('--mobile-cols', String(metrics.cols));
    gridEl.style.setProperty('--mobile-rows', String(metrics.rows));
    gridEl.style.setProperty('--mobile-icon-size', metrics.iconSize + 'px');
    gridEl.style.setProperty('--mobile-svg-size', metrics.svgSize + 'px');
    gridEl.style.setProperty('--mobile-label-size', metrics.fontSize + 'px');
    gridEl.style.setProperty('--mobile-label-lines', String(metrics.labelLines));
    gridEl.style.setProperty('--mobile-gap-x', metrics.gapX + 'px');
    gridEl.style.setProperty('--mobile-gap-y', metrics.gapY + 'px');
    gridEl.style.setProperty('--mobile-tile-pad', metrics.tilePad + 'px');
    gridEl.style.setProperty('--mobile-tile-gap', metrics.tileGap + 'px');
  }

  function createMobilePagerController(gridEl) {
    const PAGE_SIZE = 9;
    let pageIndex = 0;
    let pageCount = 1;
    let pagerEl = null;
    let trackEl = null;
    let dotsEl = null;
    let dragState = null;
    let suppressClickUntil = 0;

    const detachDragListeners = function () {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };

    const goToPage = function (nextIndex) {
      pageIndex = Math.max(0, Math.min(pageCount - 1, nextIndex));
      if (trackEl) {
        trackEl.style.transform = 'translate3d(' + (-pageIndex * 100) + '%, 0, 0)';
      }
      if (dotsEl) {
        const dots = dotsEl.querySelectorAll('.mobile-page-dot');
        dots.forEach(function (dot, idx) {
          const active = idx === pageIndex;
          dot.classList.toggle('is-active', active);
          if (active) {
            dot.setAttribute('aria-current', 'page');
          } else {
            dot.removeAttribute('aria-current');
          }
        });
      }
    };

    const onPointerMove = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId || !pagerEl || !trackEl) return;
      const rawDx = e.clientX - dragState.startX;
      const rawDy = e.clientY - dragState.startY;
      if (!dragState.isDragging) {
        if (Math.abs(rawDy) >= 8 && Math.abs(rawDy) > Math.abs(rawDx)) {
          dragState = null;
          detachDragListeners();
          return;
        }
        if (Math.abs(rawDx) < 8) return;
        dragState.isDragging = true;
        pagerEl.classList.add('is-dragging');
      }
      let dx = rawDx;
      if ((pageIndex === 0 && rawDx > 0) || (pageIndex === pageCount - 1 && rawDx < 0)) {
        dx = rawDx * 0.3;
      }
      dragState.dx = dx;
      trackEl.style.transform = 'translate3d(calc(' + (-pageIndex * 100) + '% + ' + Math.round(dx) + 'px), 0, 0)';
    };

    const onPointerEnd = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const stateSnapshot = dragState;
      dragState = null;
      detachDragListeners();
      if (pagerEl) {
        pagerEl.classList.remove('is-dragging');
      }
      if (stateSnapshot.isDragging) {
        suppressClickUntil = Date.now() + 300;
        const dt = Math.max(1, Date.now() - stateSnapshot.startTime);
        const dx = stateSnapshot.dx;
        const width = (pagerEl && pagerEl.clientWidth) || 300;
        const threshold = Math.min(72, width * 0.2);
        const isFastFlick = Math.abs(dx) >= 24 && dt < 260;
        if (dx < 0 && (Math.abs(dx) >= threshold || isFastFlick) && pageIndex < pageCount - 1) {
          goToPage(pageIndex + 1);
        } else if (dx > 0 && (Math.abs(dx) >= threshold || isFastFlick) && pageIndex > 0) {
          goToPage(pageIndex - 1);
        } else {
          goToPage(pageIndex);
        }
      }
    };

    const onPointerDown = function (e) {
      if (pageCount <= 1) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      detachDragListeners();
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        dx: 0,
        startTime: Date.now(),
        isDragging: false
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerEnd);
      window.addEventListener('pointercancel', onPointerEnd);
    };

    const fit = function () {
      fitMobileAppGrid(gridEl, pagerEl || gridEl);
    };

    const render = function (tiles) {
      detachDragListeners();
      dragState = null;
      gridEl.textContent = '';
      if (!tiles || tiles.length === 0) {
        pagerEl = null;
        trackEl = null;
        dotsEl = null;
        pageCount = 1;
        pageIndex = 0;
        return;
      }

      pageCount = Math.ceil(tiles.length / PAGE_SIZE);
      pagerEl = document.createElement('div');
      pagerEl.className = 'mobile-apps-pager' + (pageCount > 1 ? ' is-swipeable' : '');

      trackEl = document.createElement('div');
      trackEl.className = 'mobile-apps-track';

      for (let p = 0; p < pageCount; p++) {
        const pageEl = document.createElement('div');
        pageEl.className = 'mobile-apps-page';
        pageEl.setAttribute('role', 'group');
        pageEl.setAttribute('aria-label', 'Page ' + (p + 1) + ' of ' + pageCount);
        const slice = tiles.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
        slice.forEach(function (tile) {
          tile.draggable = false;
          pageEl.appendChild(tile);
        });
        trackEl.appendChild(pageEl);
      }

      pagerEl.appendChild(trackEl);
      pagerEl.addEventListener('pointerdown', onPointerDown);
      pagerEl.addEventListener('dragstart', function (e) {
        e.preventDefault();
      });
      pagerEl.addEventListener('click', function (e) {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);

      dotsEl = document.createElement('div');
      dotsEl.className = 'mobile-page-dots';
      dotsEl.setAttribute('role', 'navigation');
      dotsEl.setAttribute('aria-label', 'Application pages');
      dotsEl.hidden = pageCount <= 1;

      for (let p = 0; p < pageCount; p++) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'mobile-page-dot';
        dot.setAttribute('aria-label', 'Go to page ' + (p + 1));
        dot.addEventListener('click', function () {
          goToPage(p);
        });
        dotsEl.appendChild(dot);
      }

      gridEl.appendChild(pagerEl);
      gridEl.appendChild(dotsEl);

      goToPage(pageIndex);
      fit();
      requestAnimationFrame(fit);
    };

    const destroy = function () {
      detachDragListeners();
      dragState = null;
    };

    return {
      render: render,
      fit: fit,
      goToPage: goToPage,
      destroy: destroy
    };
  }

  function createAppIconVisual(appOrSlug, size, imgClass) {
    const slug = typeof appOrSlug === 'string' ? appOrSlug : (appOrSlug && appOrSlug.slug);
    if (slug && window.AppLoader && typeof window.AppLoader.getInstalledIconUrl === 'function') {
      const iconUrl = window.AppLoader.getInstalledIconUrl(slug);
      if (iconUrl) {
        const img = document.createElement('img');
        img.src = iconUrl;
        img.alt = '';
        img.width = size || 28;
        img.height = size || 28;
        img.className = imgClass || 'desktop-icon-img desktop-icon-img-installed';
        img.setAttribute('aria-hidden', 'true');
        return img;
      }
    }
    return createAppIconSvg(slug, size);
  }

  let mainMobilePager = null;

  function renderMobileAppScreen() {
    if (!dom.mobileAppsGrid) return;
    const apps = getUnhiddenApps().filter(function (a) {
      return a && !isAppHiddenOnMobile(a.slug);
    }).sort(function (a, b) {
      return a.title.localeCompare(b.title);
    });
    if (state.apps.length === 0) {
      dom.mobileAppsGrid.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'apps-empty mono';
      empty.textContent = 'Loading applications...';
      dom.mobileAppsGrid.appendChild(empty);
      return;
    }
    const tiles = [];
    apps.forEach(function (app) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'mobile-app-tile phone-sim-tile';
      tile.setAttribute('role', 'listitem');
      tile.addEventListener('click', function () {
        openMobileAppOverlay(app);
      });

      const iconBox = document.createElement('span');
      iconBox.className = 'mobile-app-icon';
      iconBox.appendChild(createAppIconVisual(app, 28, 'mobile-app-icon-img'));

      const label = document.createElement('span');
      label.className = 'mobile-app-label';
      label.textContent = app.title;

      tile.appendChild(iconBox);
      tile.appendChild(label);
      tiles.push(tile);
    });

    const msgTile = document.createElement('a');
    msgTile.className = 'mobile-app-tile';
    msgTile.setAttribute('role', 'listitem');
    msgTile.href = 'https://discord.com/invite/GhMc5qKvJ9';
    msgTile.target = '_blank';
    msgTile.rel = 'noopener noreferrer';

    const msgIconBox = document.createElement('span');
    msgIconBox.className = 'mobile-app-icon';
    msgIconBox.appendChild(createAppIconSvg('messaging', 28));

    const msgLabel = document.createElement('span');
    msgLabel.className = 'mobile-app-label';
    msgLabel.textContent = 'Messaging';

    msgTile.appendChild(msgIconBox);
    msgTile.appendChild(msgLabel);
    tiles.push(msgTile);

    const statsTile = document.createElement('button');
    statsTile.type = 'button';
    statsTile.className = 'mobile-app-tile phone-sim-tile';
    statsTile.setAttribute('role', 'listitem');
    statsTile.title = 'Open Statistics';
    statsTile.setAttribute('aria-label', 'Open Statistics');

    const statsIconBox = document.createElement('span');
    statsIconBox.className = 'mobile-app-icon';
    statsIconBox.appendChild(createAppIconSvg('statistics', 28));

    const statsLabel = document.createElement('span');
    statsLabel.className = 'mobile-app-label';
    statsLabel.textContent = 'Statistics';

    statsTile.appendChild(statsIconBox);
    statsTile.appendChild(statsLabel);
    statsTile.addEventListener('click', function () {
      openMobileStatisticsOverlay();
    });
    tiles.push(statsTile);

    const logTile = document.createElement('button');
    logTile.type = 'button';
    logTile.className = 'mobile-app-tile phone-sim-tile';
    logTile.setAttribute('role', 'listitem');
    logTile.title = 'Open Log';
    logTile.setAttribute('aria-label', 'Open Log');

    const logIconBox = document.createElement('span');
    logIconBox.className = 'mobile-app-icon';
    logIconBox.appendChild(createAppIconSvg('log', 28));

    const logLabel = document.createElement('span');
    logLabel.className = 'mobile-app-label';
    logLabel.textContent = 'Log';

    logTile.appendChild(logIconBox);
    logTile.appendChild(logLabel);
    logTile.addEventListener('click', function () {
      openMobileLogOverlay();
    });
    tiles.push(logTile);

    const amTile = document.createElement('button');
    amTile.type = 'button';
    amTile.className = 'mobile-app-tile phone-sim-tile';
    amTile.setAttribute('role', 'listitem');
    amTile.title = 'Open Manager';
    amTile.setAttribute('aria-label', 'Open Manager');

    const amIconBox = document.createElement('span');
    amIconBox.className = 'mobile-app-icon';
    amIconBox.appendChild(createAppIconSvg('manager', 28));

    const amLabel = document.createElement('span');
    amLabel.className = 'mobile-app-label';
    amLabel.textContent = 'Manager';

    amTile.appendChild(amIconBox);
    amTile.appendChild(amLabel);
    amTile.addEventListener('click', function () {
      openAppManagerWindow();
    });
    tiles.push(amTile);

    const mpTile = document.createElement('button');
    mpTile.type = 'button';
    mpTile.className = 'mobile-app-tile phone-sim-tile';
    mpTile.setAttribute('role', 'listitem');
    mpTile.title = 'Open Marketplace';
    mpTile.setAttribute('aria-label', 'Open Marketplace');

    const mpIconBox = document.createElement('span');
    mpIconBox.className = 'mobile-app-icon';
    mpIconBox.appendChild(createAppIconSvg('marketplace', 28));

    const mpLabel = document.createElement('span');
    mpLabel.className = 'mobile-app-label';
    mpLabel.textContent = 'Marketplace';

    mpTile.appendChild(mpIconBox);
    mpTile.appendChild(mpLabel);
    mpTile.addEventListener('click', function () {
      openMarketplaceWindow();
    });
    tiles.push(mpTile);

    if (!mainMobilePager) {
      mainMobilePager = createMobilePagerController(dom.mobileAppsGrid);
    }
    mainMobilePager.render(tiles);

    if (typeof mobileSimRefreshGrid === 'function') {
      mobileSimRefreshGrid();
    }
  }

  let mobileSimRefreshGrid = null;
  let mobileSimCloseProtected = null;
  let mobileSimShowHome = null;
  let mobileSimSyncAuth = null;

  function createOpenPageIconSvg(size) {
    const px = size || 14;
    const svg = createSvgEl('svg', { viewBox: '0 0 16 16', width: px, height: px, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
    [
      { x: 9, y: 2, w: 5, h: 2 },
      { x: 12, y: 2, w: 2, h: 5 },
      { x: 9, y: 5, w: 2, h: 2 },
      { x: 7, y: 7, w: 2, h: 2 },
      { x: 2, y: 5, w: 5, h: 2 },
      { x: 2, y: 5, w: 2, h: 9 },
      { x: 2, y: 12, w: 9, h: 2 },
      { x: 9, y: 9, w: 2, h: 5 }
    ].forEach(function (r) {
      svg.appendChild(createSvgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'currentColor' }));
    });
    return svg;
  }

  let staticDesktopIconEntries = null;

  function getStaticDesktopIconEntries() {
    if (staticDesktopIconEntries) return staticDesktopIconEntries;
    const topBar = document.querySelector('.desktop-icons:not(#desktop-app-icons)');
    if (!topBar) return [];
    staticDesktopIconEntries = Array.from(topBar.querySelectorAll('.desktop-icon[id]')).map(function (el) {
      const labelEl = el.querySelector('.desktop-icon-label');
      const title = labelEl ? labelEl.textContent.trim() : el.id;
      const slug = el.id.replace(/^desktop-icon-/, '');
      return {
        el: el,
        slug: slug,
        title: title,
        source: 'system',
        folderBytes: null,
        entryBytes: null,
        latencyMs: null,
        isStatic: true
      };
    });
    return staticDesktopIconEntries;
  }

  function arrangeDesktopAppIcons() {
    if (!dom.desktopAppIcons) return;
    getStaticDesktopIconEntries();
    if (typeof clearDesktopAppIconPositions === 'function') {
      clearDesktopAppIconPositions();
    }
    dom.desktopAppIcons.style.top = '18px';
    dom.desktopAppIcons.classList.add('is-sorted-grid');
    delete dom.desktopAppIcons.dataset.renderedSig;
    renderDesktopAppIcons();
  }

  function renderDesktopAppIcons() {
    if (!dom.desktopAppIcons) return;
    const isSortedGrid = dom.desktopAppIcons.classList.contains('is-sorted-grid');
    const staticEntries = isSortedGrid ? getStaticDesktopIconEntries() : [];
    const unhiddenApps = getUnhiddenApps().filter(function (a) {
      return !isDesktopIconHidden(a.slug);
    });
    const items = isSortedGrid
      ? sortApps(unhiddenApps.concat(staticEntries))
      : sortApps(unhiddenApps);
    const sig =
      (isSortedGrid ? 'grid:' : 'dock:') +
      state.sortKey + ':' + state.sortDir + '|' +
      items.map(function (a) {
        const iconTag = (window.AppLoader && window.AppLoader.getInstalledIconUrl(a.slug)) ? 'i' : '';
        return a.slug + ':' + a.title + ':' + iconTag;
      }).join('|');
    if (dom.desktopAppIcons.dataset.renderedSig === sig) return;
    dom.desktopAppIcons.dataset.renderedSig = sig;

    const staticSet = new Set();
    staticEntries.forEach(function (entry) {
      staticSet.add(entry.el);
    });
    Array.from(dom.desktopAppIcons.children).forEach(function (child) {
      if (!staticSet.has(child)) {
        dom.desktopAppIcons.removeChild(child);
      }
    });

    items.forEach(function (app) {
      if (app.isStatic && app.el) {
        dom.desktopAppIcons.appendChild(app.el);
        return;
      }

      const btn = document.createElement('button');
      btn.id = 'desktop-icon-app-' + app.slug;
      btn.type = 'button';
      btn.className = 'desktop-icon';
      btn.setAttribute('data-app-slug', app.slug);
      btn.title = 'Open ' + app.title;
      btn.setAttribute('aria-label', 'Open ' + app.title);

      const art = document.createElement('span');
      art.className = 'desktop-icon-art';
      art.setAttribute('aria-hidden', 'true');
      art.appendChild(createAppIconVisual(app, 32, 'desktop-icon-img desktop-icon-img-installed'));

      const label = document.createElement('span');
      label.className = 'desktop-icon-label';
      label.textContent = app.title;

      btn.appendChild(art);
      btn.appendChild(label);

      btn.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(btn.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openAppWindow(app.slug, { pushUpFrom: btn, use10PctPadding: true });
      });

      dom.desktopAppIcons.appendChild(btn);
      if (typeof bindDesktopIconDrag === 'function') {
        bindDesktopIconDrag(btn);
      }
    });
    if (typeof syncDesktopIconSelectionDom === 'function') {
      syncDesktopIconSelectionDom();
    }
  }

  const openAppWindows = new Map();
  let topWindowZ = 60;
  let activeWindowKey = null;
  let cascadeStep = 0;
  let shellProcessSeq = 0;
  let windowProcessSeq = 1000;

  function nextWindowZ() {
    if (topWindowZ >= 700) {
      const entries = [];
      if (dom.winFrame) {
        entries.push({ frame: dom.winFrame, z: Number(dom.winFrame.style.zIndex) || 50 });
      }
      openAppWindows.forEach(function (win) {
        entries.push({ frame: win.frame, z: win.zIndex || 60 });
      });
      entries.sort(function (a, b) { return a.z - b.z; });
      topWindowZ = 60;
      entries.forEach(function (item) {
        topWindowZ += 1;
        item.frame.style.zIndex = String(topWindowZ);
      });
      openAppWindows.forEach(function (win) {
        win.zIndex = Number(win.frame.style.zIndex) || 60;
      });
    }
    topWindowZ += 1;
    return topWindowZ;
  }

  function updateTaskbarCompaction() {
    if (!dom.taskbarWindows) return;
    const btns = dom.taskbarWindows.querySelectorAll('.taskbar-win-btn');
    let visibleCount = 0;
    for (let i = 0; i < btns.length; i++) {
      if (!btns[i].hidden) visibleCount += 1;
    }
    const avail = dom.taskbarWindows.clientWidth;
    if (avail <= 0) {
      dom.taskbarWindows.classList.remove('is-compact');
      return;
    }
    const needed = visibleCount * 138 + Math.max(0, visibleCount - 1) * 6;
    dom.taskbarWindows.classList.toggle('is-compact', needed > avail);
  }

  function focusWindow(key) {
    activeWindowKey = key;
    const z = key ? nextWindowZ() : topWindowZ;

    if (dom.winFrame) {
      if (key === 'apps') {
        dom.winFrame.style.zIndex = String(z);
        dom.winFrame.classList.remove('is-inactive');
      } else {
        dom.winFrame.classList.add('is-inactive');
      }
    }

    openAppWindows.forEach(function (win, slug) {
      if (slug === key) {
        win.zIndex = z;
        win.frame.style.zIndex = String(z);
        win.frame.classList.remove('is-inactive');
        if (win.autoFocusIframe && win.iframe && !win.isMinimized) {
          try {
            win.iframe.focus();
          } catch (_err) {
            // Ignore focus restrictions
          }
        }
      } else {
        win.frame.classList.add('is-inactive');
      }
    });

    syncTaskbarWindows();

    const focusedWin = key && openAppWindows.has(key) ? openAppWindows.get(key) : null;
    if (focusedWin && focusedWin.app && focusedWin.app.slug && window.RCRiBridge && typeof window.RCRiBridge.emitShellEvent === 'function') {
      window.RCRiBridge.emitShellEvent('app:focused', { slug: focusedWin.app.slug });
    }
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('carnsi:window-focus-changed', {
        detail: {
          key: key,
          slug: focusedWin && focusedWin.app ? focusedWin.app.slug : null,
          title: focusedWin && focusedWin.app ? focusedWin.app.title : null,
          frame: focusedWin ? focusedWin.frame : null
        }
      }));
    }
  }

  function syncTaskbarWindows() {
    const mainClosed = Boolean(dom.winFrame && dom.winFrame.classList.contains('is-closed'));
    const mainMinimized = Boolean(dom.winFrame && dom.winFrame.classList.contains('is-minimized'));
    const paletteVisible = Boolean(dom.palettePanel && !dom.palettePanel.hidden);

    if (dom.taskbarWinApps) {
      const appsActive = !mainClosed && !mainMinimized && !paletteVisible && activeWindowKey === 'apps';
      dom.taskbarWinApps.hidden = mainClosed;
      dom.taskbarWinApps.classList.toggle('is-active', appsActive);
      dom.taskbarWinApps.classList.toggle('is-minimized', mainMinimized);
      dom.taskbarWinApps.setAttribute('aria-pressed', String(appsActive));
    }

    if (dom.taskbarWinPalette) {
      dom.taskbarWinPalette.hidden = !paletteVisible;
      dom.taskbarWinPalette.classList.toggle('is-active', paletteVisible);
      dom.taskbarWinPalette.setAttribute('aria-pressed', String(paletteVisible));
    }

    openAppWindows.forEach(function (win, slug) {
      const isActive = !win.isMinimized && !paletteVisible && activeWindowKey === slug;
      win.taskbarBtn.classList.toggle('is-active', isActive);
      win.taskbarBtn.classList.toggle('is-minimized', win.isMinimized);
      win.taskbarBtn.setAttribute('aria-pressed', String(isActive));
    });

    updateTaskbarCompaction();
  }

  function createWindowGhost(titleText, iconNode) {
    const ghost = document.createElement('div');
    ghost.className = 'win-minimize-ghost';
    ghost.setAttribute('aria-hidden', 'true');

    const win = document.createElement('div');
    win.className = 'arrival-win';

    const bar = document.createElement('div');
    bar.className = 'retro-titlebar';

    const left = document.createElement('div');
    left.className = 'retro-titlebar-left';
    if (iconNode) {
      left.appendChild(iconNode.cloneNode(true));
    }

    const title = document.createElement('span');
    title.className = 'retro-titlebar-title';
    title.textContent = titleText;
    left.appendChild(title);

    const ctrls = document.createElement('div');
    ctrls.className = 'retro-win-controls';
    ['-', '\u25A1', 'X'].forEach(function (sym) {
      const btn = document.createElement('span');
      btn.className = 'win-ctrl-btn';
      btn.textContent = sym;
      ctrls.appendChild(btn);
    });

    bar.appendChild(left);
    bar.appendChild(ctrls);
    win.appendChild(bar);
    ghost.appendChild(win);
    document.body.appendChild(ghost);
    return ghost;
  }

  function getTaskbarBtnRect(targetBtn) {
    if (targetBtn) {
      const r = targetBtn.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return r;
    }
    return {
      left: 56,
      top: window.innerHeight - 30,
      width: 140,
      height: 24
    };
  }

  function animateWindowMinimize(opts) {
    const frame = opts.frame;
    const fromRect = frame.getBoundingClientRect();
    const toRect = getTaskbarBtnRect(opts.targetBtn);
    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    frame.classList.remove('is-restoring-hidden');
    frame.classList.add('is-minimized');
    if (opts.onHidden) opts.onHidden();

    if (prefersReducedMotion || fromRect.width <= 0 || fromRect.height <= 0) {
      return;
    }

    const ghost = createWindowGhost(opts.titleText, opts.iconNode);
    ghost.style.left = fromRect.left + 'px';
    ghost.style.top = fromRect.top + 'px';
    ghost.style.width = fromRect.width + 'px';
    ghost.style.height = fromRect.height + 'px';
    ghost.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
    ghost.style.opacity = '1';

    let done = false;
    let timerId = null;
    const finish = function () {
      if (done) return;
      done = true;
      if (timerId !== null) clearTimeout(timerId);
      ghost.removeEventListener('transitionend', onEnd);
      ghost.remove();
      opts.clearCancel(finish);
    };
    const onEnd = function (te) {
      if (te.target === ghost && te.propertyName === 'transform') finish();
    };

    opts.setCancel(finish);
    ghost.addEventListener('transitionend', onEnd);
    void ghost.offsetWidth;

    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;
    const sx = Math.max(0.05, toRect.width / fromRect.width);
    const sy = Math.max(0.04, toRect.height / fromRect.height);

    ghost.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(' + sx + ', ' + sy + ')';
    ghost.style.opacity = '0.15';
    timerId = window.setTimeout(finish, 500);
  }

  function animateWindowRestore(opts) {
    const frame = opts.frame;
    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      frame.classList.remove('is-minimized', 'is-restoring-hidden');
      if (opts.onRevealed) opts.onRevealed();
      return;
    }

    frame.classList.remove('is-minimized');
    frame.classList.add('is-restoring-hidden');
    if (opts.onPrepare) opts.onPrepare();

    const toRect = frame.getBoundingClientRect();
    const fromRect = getTaskbarBtnRect(opts.targetBtn);

    if (toRect.width <= 0 || toRect.height <= 0) {
      frame.classList.remove('is-restoring-hidden');
      if (opts.onRevealed) opts.onRevealed();
      return;
    }

    const ghost = createWindowGhost(opts.titleText, opts.iconNode);
    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    const sx = Math.max(0.05, fromRect.width / toRect.width);
    const sy = Math.max(0.04, fromRect.height / toRect.height);

    ghost.style.transition = 'none';
    ghost.style.left = toRect.left + 'px';
    ghost.style.top = toRect.top + 'px';
    ghost.style.width = toRect.width + 'px';
    ghost.style.height = toRect.height + 'px';
    ghost.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(' + sx + ', ' + sy + ')';
    ghost.style.opacity = '0.2';

    let done = false;
    let timerId = null;
    const finish = function (cancelled) {
      if (done) return;
      done = true;
      if (timerId !== null) clearTimeout(timerId);
      ghost.removeEventListener('transitionend', onEnd);
      ghost.remove();
      frame.classList.remove('is-restoring-hidden');
      if (!cancelled && opts.onRevealed) opts.onRevealed();
      opts.clearCancel(cancelFn);
    };
    const cancelFn = function () {
      finish(true);
    };
    const onEnd = function (te) {
      if (te.target === ghost && te.propertyName === 'transform') finish(false);
    };

    opts.setCancel(cancelFn);
    ghost.addEventListener('transitionend', onEnd);
    void ghost.offsetWidth;

    ghost.style.removeProperty('transition');
    ghost.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
    ghost.style.opacity = '1';
    timerId = window.setTimeout(function () {
      finish(false);
    }, 500);
  }

  function animateWindowMaximizeFlip(frame, toggleFn, getCancel, setCancel, onDone) {
    const existing = getCancel();
    if (existing) {
      existing();
      setCancel(null);
    }

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fromRect = frame.getBoundingClientRect();

    toggleFn();

    if (prefersReducedMotion || fromRect.width <= 0 || fromRect.height <= 0) {
      if (onDone) onDone();
      return;
    }

    const toRect = frame.getBoundingClientRect();
    if (toRect.width <= 0 || toRect.height <= 0) {
      if (onDone) onDone();
      return;
    }

    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    const sx = fromRect.width / toRect.width;
    const sy = fromRect.height / toRect.height;

    frame.style.transition = 'none';
    frame.style.transformOrigin = 'top left';
    frame.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(' + sx + ', ' + sy + ')';
    void frame.offsetWidth;

    let done = false;
    let timerId = null;
    const finish = function () {
      if (done) return;
      done = true;
      if (timerId !== null) clearTimeout(timerId);
      frame.removeEventListener('transitionend', onEnd);
      frame.classList.remove('is-maximizing-anim');
      frame.style.removeProperty('transition');
      frame.style.removeProperty('transform');
      frame.style.removeProperty('transform-origin');
      if (onDone) onDone();
      if (getCancel() === finish) setCancel(null);
    };
    const onEnd = function (te) {
      if (te.target === frame && te.propertyName === 'transform') finish();
    };

    setCancel(finish);
    frame.addEventListener('transitionend', onEnd);
    frame.classList.add('is-maximizing-anim');
    frame.style.removeProperty('transition');
    frame.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
    timerId = window.setTimeout(finish, 460);
  }

  function getCenteredPaddedWindowRect() {
    const availW = window.innerWidth;
    const availH = Math.max(260, window.innerHeight - 36);
    const padX = Math.round(availW * 0.1);
    const padY = Math.round(availH * 0.1);
    const winW = Math.min(availW - 16, Math.max(360, availW - padX * 2));
    const winH = Math.min(availH - 16, Math.max(260, availH - padY * 2));
    const left = Math.max(0, Math.round((availW - winW) / 2));
    const top = Math.max(0, Math.round((availH - winH) / 2));
    return { left: left, top: top, width: winW, height: winH };
  }

  function getAvailableFreeSpaceRect(targetFrame) {
    const taskbarEl = document.getElementById('retro-taskbar');
    const taskbarRect = taskbarEl ? taskbarEl.getBoundingClientRect() : null;
    const taskbarH = taskbarRect && taskbarRect.height > 0 ? Math.round(taskbarRect.height) : 36;
    const workLeft = 0;
    const workTop = 0;
    const workRight = window.innerWidth;
    const workBottom = Math.max(260, window.innerHeight - taskbarH);
    const fullW = Math.max(340, workRight - workLeft);
    const fullH = Math.max(240, workBottom - workTop);

    const obstacles = [];
    const addObstacle = function (el) {
      if (!el || el === targetFrame) return;
      if (
        el.classList.contains('is-closed') ||
        el.classList.contains('is-minimized') ||
        el.classList.contains('is-restoring-hidden')
      ) {
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        obstacles.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    };

    addObstacle(dom.winFrame);
    openAppWindows.forEach(function (win) {
      if (!win.isMinimized) {
        addObstacle(win.frame);
      }
    });
    if (dom.palettePanel && !dom.palettePanel.hidden) {
      addObstacle(dom.paletteWinFrame);
    }

    if (obstacles.length === 0) {
      return { left: workLeft, top: workTop, width: fullW, height: fullH, isFullWorkspace: true };
    }

    const raw = targetFrame ? targetFrame.getBoundingClientRect() : { left: 0, top: 0, right: fullW, bottom: fullH };
    const curLeft = Math.max(workLeft, Math.min(workRight - 1, raw.left));
    const curTop = Math.max(workTop, Math.min(workBottom - 1, raw.top));
    const curRight = Math.max(curLeft + 1, Math.min(workRight, raw.right));
    const curBottom = Math.max(curTop + 1, Math.min(workBottom, raw.bottom));
    const cx = (curLeft + curRight) / 2;
    const cy = (curTop + curBottom) / 2;

    const expandX = function (top, bottom) {
      let l = workLeft;
      let r = workRight;
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        if (ob.bottom <= top || ob.top >= bottom) continue;
        if (ob.right <= cx) {
          l = Math.max(l, ob.right);
        } else if (ob.left >= cx) {
          r = Math.min(r, ob.left);
        } else if (cx - ob.left <= ob.right - cx) {
          r = Math.min(r, ob.left);
        } else {
          l = Math.max(l, ob.right);
        }
      }
      return { left: l, right: r };
    };

    const expandY = function (left, right) {
      let t = workTop;
      let b = workBottom;
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        if (ob.right <= left || ob.left >= right) continue;
        if (ob.bottom <= cy) {
          t = Math.max(t, ob.bottom);
        } else if (ob.top >= cy) {
          b = Math.min(b, ob.top);
        } else if (cy - ob.top <= ob.bottom - cy) {
          b = Math.min(b, ob.top);
        } else {
          t = Math.max(t, ob.bottom);
        }
      }
      return { top: t, bottom: b };
    };

    const x1 = expandX(curTop, curBottom);
    const y1 = expandY(x1.left, x1.right);
    const candH = {
      left: Math.round(x1.left),
      top: Math.round(y1.top),
      width: Math.round(x1.right - x1.left),
      height: Math.round(y1.bottom - y1.top)
    };

    const y2 = expandY(curLeft, curRight);
    const x2 = expandX(y2.top, y2.bottom);
    const candV = {
      left: Math.round(x2.left),
      top: Math.round(y2.top),
      width: Math.round(x2.right - x2.left),
      height: Math.round(y2.bottom - y2.top)
    };

    const validH = candH.width >= 340 && candH.height >= 240;
    const validV = candV.width >= 340 && candV.height >= 240;
    let best = null;
    if (validH && validV) {
      best = candH.width * candH.height >= candV.width * candV.height ? candH : candV;
    } else if (validH) {
      best = candH;
    } else if (validV) {
      best = candV;
    }

    if (!best) {
      return { left: workLeft, top: workTop, width: fullW, height: fullH, isFullWorkspace: true };
    }

    const isFullWorkspace = best.width >= fullW - 2 && best.height >= fullH - 2;
    return {
      left: best.left,
      top: best.top,
      width: best.width,
      height: best.height,
      isFullWorkspace: isFullWorkspace
    };
  }

  function openDesktopWindow(app, windowKey, options) {
    if (!app || !dom.desktopWindowsLayer) return;
    const opts = options || {};

    const existing = openAppWindows.get(windowKey);
    if (existing) {
      if (typeof existing.onReopen === 'function') {
        existing.onReopen(opts);
      }
      if (existing.isMinimized) {
        existing.setMinimized(false);
      }
      focusWindow(windowKey);
      return;
    }

    if (window.RCRiDirector && typeof window.RCRiDirector.isAchievementBusy === 'function' && window.RCRiDirector.isAchievementBusy()) {
      window.RCRiDirector.runAfterAchievements(function () {
        openDesktopWindow(app, windowKey, opts);
      });
      return;
    }

    const frame = document.createElement('div');
    frame.className = 'retro-win-frame app-win-frame';
    frame.setAttribute('data-app-window', windowKey);
    frame.setAttribute('data-app-slug', app.slug);
    frame.setAttribute('role', 'region');
    frame.setAttribute('aria-label', app.title + ' Window');
    if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug) {
      window.RCSecureStore.openAppScope(app.slug);
    }

    const winEl = document.createElement('div');
    winEl.className = 'retro-win';

    const titlebar = document.createElement('header');
    titlebar.className = 'retro-titlebar is-draggable-titlebar';
    titlebar.title = 'Drag to move window (double-click to fill free space)';

    const tbLeft = document.createElement('div');
    tbLeft.className = 'retro-titlebar-left';
    const titleIcon = createAppIconSvg(app.slug, 14);
    const tbTitle = document.createElement('h2');
    tbTitle.className = 'retro-titlebar-title';
    tbTitle.textContent = app.title;
    tbLeft.appendChild(titleIcon);
    tbLeft.appendChild(tbTitle);

    const tbCtrls = document.createElement('div');
    tbCtrls.className = 'retro-win-controls';
    tbCtrls.setAttribute('role', 'group');
    tbCtrls.setAttribute('aria-label', app.title + ' window controls');

    let fileBtn = null;
    let fileMenu = null;
    let forceRefreshBtn = null;
    let mobileViewBtn = null;
    let fileMenuWrap = null;
    const hasOpenTab = Boolean(app.url && !opts.hideOpenTab && !isInstalledApp(app));
    const hasIframeActions = typeof opts.buildBody !== 'function';
    const hasForceRefresh = hasIframeActions || typeof opts.onForceRefresh === 'function';
    const hasMobileView = hasIframeActions || Boolean(opts.allowMobileView);
    if (hasOpenTab || hasForceRefresh || hasMobileView) {
      fileMenuWrap = document.createElement('div');
      fileMenuWrap.className = 'menu-item-wrap app-file-menu-wrap';

      fileBtn = document.createElement('button');
      fileBtn.className = 'app-file-menu-btn';
      fileBtn.type = 'button';
      fileBtn.setAttribute('aria-haspopup', 'true');
      fileBtn.setAttribute('aria-expanded', 'false');
      fileBtn.title = 'Options';
      fileBtn.setAttribute('aria-label', 'Options for ' + app.title);
      fileBtn.textContent = '\u25BE';

      fileMenu = document.createElement('div');
      fileMenu.className = 'menu-dropdown app-file-menu-dropdown';
      fileMenu.setAttribute('role', 'menu');
      fileMenu.hidden = true;

      if (hasOpenTab) {
        const openTabItem = document.createElement('a');
        openTabItem.className = 'menu-action';
        openTabItem.setAttribute('role', 'menuitem');
        openTabItem.href = app.url;
        openTabItem.target = '_blank';
        openTabItem.rel = 'noopener noreferrer';
        openTabItem.textContent = 'Open in new tab';
        openTabItem.addEventListener('click', function (e) {
          e.preventDefault();
          closeAllMenus();
          openAppInNewWindow(app);
        });
        fileMenu.appendChild(openTabItem);
      }

      if (hasForceRefresh) {
        forceRefreshBtn = document.createElement('button');
        forceRefreshBtn.className = 'menu-action';
        forceRefreshBtn.type = 'button';
        forceRefreshBtn.setAttribute('role', 'menuitem');
        forceRefreshBtn.textContent = 'Force Refresh';
        fileMenu.appendChild(forceRefreshBtn);
      }

      if (hasMobileView) {
        mobileViewBtn = document.createElement('button');
        mobileViewBtn.className = 'menu-action';
        mobileViewBtn.type = 'button';
        mobileViewBtn.setAttribute('role', 'menuitemcheckbox');
        mobileViewBtn.setAttribute('aria-checked', 'false');
        mobileViewBtn.textContent = 'View as Mobile';
        fileMenu.appendChild(mobileViewBtn);
      }

      fileMenuWrap.appendChild(fileBtn);
      fileMenuWrap.appendChild(fileMenu);
    }

    const minBtn = document.createElement('button');
    minBtn.className = 'win-ctrl-btn';
    minBtn.type = 'button';
    minBtn.title = 'Minimize window to taskbar';
    minBtn.setAttribute('aria-label', 'Minimize ' + app.title + ' to taskbar');
    minBtn.setAttribute('aria-pressed', 'false');
    minBtn.textContent = '-';

    const maxBtn = document.createElement('button');
    maxBtn.className = 'win-ctrl-btn win-ctrl-max';
    maxBtn.type = 'button';
    maxBtn.title = 'Maximize / restore window';
    maxBtn.setAttribute('aria-label', 'Maximize or restore ' + app.title);
    maxBtn.setAttribute('aria-pressed', 'false');
    maxBtn.textContent = '\u25A1';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'win-ctrl-btn';
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close ' + app.title);
    closeBtn.textContent = 'X';

    if (fileMenuWrap) {
      tbLeft.appendChild(fileMenuWrap);
    }
    tbCtrls.appendChild(minBtn);
    tbCtrls.appendChild(maxBtn);
    tbCtrls.appendChild(closeBtn);
    titlebar.appendChild(tbLeft);
    titlebar.appendChild(tbCtrls);

    const body = document.createElement('div');
    body.className = 'retro-body';
    let iframe = null;
    const winSessionHolder = { session: null, seq: 0 };
    if (typeof opts.buildBody === 'function') {
      opts.buildBody(body);
      frame.addEventListener('click', function () {
        if (windowKey === 'mobile' && (simStatsOpen || simActiveAppSlug)) return;
        recordStatClick(app.slug);
      }, true);
      frame.addEventListener('keydown', function (e) {
        if (e && e.repeat) return;
        if (windowKey === 'mobile' && (simStatsOpen || simActiveAppSlug)) return;
        recordStatKeystroke(app.slug);
      }, true);
    } else {
      const well = document.createElement('div');
      well.className = 'app-win-frame-well';
      iframe = document.createElement('iframe');
      iframe.className = 'app-win-iframe';
      iframe.title = app.title;
      iframe.loading = 'eager';
      let winLoader = null;
      if (!isMobileViewport() && !opts.mobileOnly) {
        winLoader = document.createElement('div');
        winLoader.className = 'app-win-loader';
        winLoader.setAttribute('role', 'status');
        winLoader.setAttribute('aria-live', 'polite');
        winLoader.setAttribute('aria-label', 'Loading ' + app.title);
        const winLoaderRing = document.createElement('div');
        winLoaderRing.className = 'app-win-loader-ring';
        const winLoaderLogo = document.createElement('div');
        winLoaderLogo.className = 'app-win-loader-logo';
        const winLoaderImg = document.createElement('img');
        winLoaderImg.src = '../assets/LogoReduced.jpg';
        winLoaderImg.alt = '';
        winLoaderImg.width = 84;
        winLoaderImg.height = 84;
        winLoaderImg.decoding = 'async';
        winLoaderLogo.appendChild(winLoaderImg);
        winLoaderRing.appendChild(winLoaderLogo);
        const winLoaderTxt = document.createElement('span');
        winLoaderTxt.className = 'app-win-loader-txt';
        winLoaderTxt.textContent = 'Loading…';
        winLoader.appendChild(winLoaderRing);
        winLoader.appendChild(winLoaderTxt);
        let winLoaderClosed = false;
        const hideWinLoader = function (delay) {
          if (winLoaderClosed) return;
          winLoaderClosed = true;
          window.setTimeout(function () {
            winLoader.classList.add('is-done');
            window.setTimeout(function () {
              if (winLoader.parentNode) winLoader.parentNode.removeChild(winLoader);
            }, 260);
          }, delay);
        };
        iframe.addEventListener('load', function () {
          let hasInnerLoader = false;
          try {
            hasInnerLoader = Boolean(iframe.contentDocument && iframe.contentDocument.getElementById('app-loader'));
          } catch (_ignore) {
            hasInnerLoader = false;
          }
          hideWinLoader(hasInnerLoader ? 0 : 500);
        }, { once: true });
        window.setTimeout(function () {
          hideWinLoader(0);
        }, 4000);
      }
      bindIframeStatsListeners(iframe, function () { return app.slug; });
      if (!opts.pushUpFrom) {
        mountIframeForApp(iframe, app, winSessionHolder, { urlOverride: opts.urlOverride });
      }
      well.appendChild(iframe);
      if (winLoader) {
        well.appendChild(winLoader);
      }
      body.appendChild(well);
    }

    winEl.appendChild(titlebar);
    winEl.appendChild(body);
    frame.appendChild(winEl);

    ['e', 'w', 's', 'nw', 'ne', 'sw', 'se'].forEach(function (dir) {
      const handle = document.createElement('div');
      handle.className = 'win-resize-handle win-resize-' + dir;
      handle.setAttribute('data-resize', dir);
      handle.setAttribute('aria-hidden', 'true');
      frame.appendChild(handle);
    });

    const phoneVolumeBtn = document.createElement('div');
    phoneVolumeBtn.className = 'phone-hw-btn phone-hw-volume';
    phoneVolumeBtn.setAttribute('aria-hidden', 'true');
    frame.appendChild(phoneVolumeBtn);

    const phonePowerBtn = document.createElement('div');
    phonePowerBtn.className = 'phone-hw-btn phone-hw-power';
    phonePowerBtn.setAttribute('aria-hidden', 'true');
    frame.appendChild(phonePowerBtn);

    let initLeft;
    let initTop;
    let winW;
    let winH;
    if (opts.mobileOnly) {
      const mobileRect = getMobileWindowRect();
      winW = mobileRect.width;
      winH = mobileRect.height;
      initLeft = mobileRect.left;
      initTop = mobileRect.top;
      frame.classList.add('is-mobile-view');
    } else if (opts.use10PctPadding) {
      const paddedRect = getCenteredPaddedWindowRect();
      initLeft = paddedRect.left;
      initTop = paddedRect.top;
      winW = paddedRect.width;
      winH = paddedRect.height;
    } else {
      const maxUsableW = Math.max(360, window.innerWidth - 24);
      const maxUsableH = Math.max(260, window.innerHeight - 52);
      winW = Math.min(opts.width || 920, maxUsableW);
      winH = Math.min(opts.height || 620, maxUsableH);
      const offset = (cascadeStep % 6) * 26;
      cascadeStep += 1;
      initLeft = opts.alignBottomLeft
        ? Math.min(Math.max(12, 18 + offset), Math.max(12, window.innerWidth - winW - 12))
        : Math.min(Math.max(12, 48 + offset), Math.max(12, window.innerWidth - winW - 12));
      initTop = opts.alignBottomLeft
        ? Math.max(12, window.innerHeight - winH - 46 - offset)
        : Math.min(Math.max(12, 34 + offset), Math.max(12, window.innerHeight - winH - 44));
    }

    frame.style.left = initLeft + 'px';
    frame.style.top = initTop + 'px';
    frame.style.width = winW + 'px';
    frame.style.height = winH + 'px';

    const taskbarBtn = document.createElement('button');
    taskbarBtn.className = 'taskbar-btn taskbar-win-btn';
    taskbarBtn.type = 'button';
    taskbarBtn.setAttribute('data-win-key', windowKey);
    taskbarBtn.title = app.title;
    taskbarBtn.setAttribute('aria-label', app.title);
    taskbarBtn.setAttribute('aria-pressed', 'true');
    const tbIcon = createAppIconSvg(app.slug, 14);
    const tbLabel = document.createElement('span');
    tbLabel.className = 'taskbar-win-label';
    tbLabel.textContent = app.title;
    taskbarBtn.appendChild(tbIcon);
    taskbarBtn.appendChild(tbLabel);

    windowProcessSeq += 1;
    const winRecord = {
      app: app,
      frame: frame,
      iframe: iframe,
      sessionHolder: winSessionHolder,
      taskbarBtn: taskbarBtn,
      windowKey: windowKey,
      pid: windowProcessSeq,
      isShell: Boolean(opts.isShell),
      shellId: typeof opts.shellId === 'number' ? opts.shellId : null,
      autoFocusIframe: Boolean(opts.autoFocusIframe),
      onReopen: typeof opts.onReopen === 'function' ? opts.onReopen : null,
      closeWindow: null,
      setTitle: null,
      isMinimized: false,
      isMaximized: false,
      isMobileView: Boolean(opts.mobileOnly),
      desktopRect: null,
      setMobileView: null,
      cancelMinimizeAnim: null,
      cancelMaximizeAnim: null,
      zIndex: 60
    };

    winRecord.setTitle = function (nextTitle) {
      const clean = String(nextTitle || '').trim().slice(0, 80);
      if (!clean) return;
      app.title = clean;
      tbTitle.textContent = clean;
      tbLabel.textContent = clean;
      taskbarBtn.title = clean;
      taskbarBtn.setAttribute('aria-label', clean);
      frame.setAttribute('aria-label', clean + ' Window');
    };

    winRecord.setMobileView = function (enabled) {
      if (opts.mobileOnly) return;
      const next = Boolean(enabled);
      if (next === winRecord.isMobileView) return;
      if (next) {
        const cur = frame.getBoundingClientRect();
        winRecord.desktopRect = {
          left: cur.left,
          top: cur.top,
          width: cur.width,
          height: cur.height,
          isMaximized: winRecord.isMaximized,
          prevRect: winRecord.prevRect
        };
        if (winRecord.isMaximized) {
          winRecord.isMaximized = false;
          frame.classList.remove('is-maximized');
          maxBtn.setAttribute('aria-pressed', 'false');
        }
        const centerX = cur.left + cur.width / 2;
        const centerY = cur.top + cur.height / 2;
        const mobileRect = getMobileWindowRect(centerX, centerY);
        const mobileW = mobileRect.width;
        const mobileH = mobileRect.height;
        const nextLeft = mobileRect.left;
        const nextTop = mobileRect.top;
        winRecord.isMobileView = true;
        frame.classList.add('is-mobile-view');
        if (mobileViewBtn) mobileViewBtn.setAttribute('aria-checked', 'true');
        if (typeof opts.onMobileViewChange === 'function') opts.onMobileViewChange(true);
        frame.style.left = nextLeft + 'px';
        frame.style.top = nextTop + 'px';
        frame.style.width = mobileW + 'px';
        frame.style.height = mobileH + 'px';
      } else {
        winRecord.isMobileView = false;
        frame.classList.remove('is-mobile-view');
        if (mobileViewBtn) mobileViewBtn.setAttribute('aria-checked', 'false');
        if (typeof opts.onMobileViewChange === 'function') opts.onMobileViewChange(false);
        const prev = winRecord.desktopRect;
        winRecord.desktopRect = null;
        if (prev) {
          frame.style.left = prev.left + 'px';
          frame.style.top = prev.top + 'px';
          frame.style.width = prev.width + 'px';
          frame.style.height = prev.height + 'px';
          winRecord.prevRect = prev.prevRect || null;
          if (prev.isMaximized) {
            winRecord.isMaximized = true;
            frame.classList.add('is-maximized');
            maxBtn.setAttribute('aria-pressed', 'true');
          }
        }
      }
    };

    winRecord.setMinimized = function (collapsed) {
      if (winRecord.cancelMinimizeAnim) {
        winRecord.cancelMinimizeAnim();
        winRecord.cancelMinimizeAnim = null;
      }
      if (collapsed) {
        if (winRecord.isMinimized) return;
        winRecord.isMinimized = true;
        minBtn.setAttribute('aria-pressed', 'true');
        closeAllMenus();
        animateWindowMinimize({
          frame: frame,
          targetBtn: taskbarBtn,
          titleText: app.title,
          iconNode: titleIcon,
          setCancel: function (fn) { winRecord.cancelMinimizeAnim = fn; },
          clearCancel: function (fn) { if (winRecord.cancelMinimizeAnim === fn) winRecord.cancelMinimizeAnim = null; },
          onHidden: function () {
            if (activeWindowKey === windowKey) {
              activeWindowKey = 'apps';
              if (dom.winFrame) dom.winFrame.classList.remove('is-inactive');
            }
            syncTaskbarWindows();
          }
        });
      } else {
        if (!winRecord.isMinimized) return;
        winRecord.isMinimized = false;
        minBtn.setAttribute('aria-pressed', 'false');
        animateWindowRestore({
          frame: frame,
          targetBtn: taskbarBtn,
          titleText: app.title,
          iconNode: titleIcon,
          setCancel: function (fn) { winRecord.cancelMinimizeAnim = fn; },
          clearCancel: function (fn) { if (winRecord.cancelMinimizeAnim === fn) winRecord.cancelMinimizeAnim = null; },
          onPrepare: function () { focusWindow(windowKey); },
          onRevealed: function () {
          focusWindow(windowKey);
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              if (!openAppWindows.has(windowKey) || winRecord.isMinimized) return;
              if (iframe && !iframe.getAttribute('src') && !iframe.getAttribute('srcdoc')) {
                mountIframeForApp(iframe, app, winSessionHolder, { urlOverride: opts.urlOverride });
              }
            });
          });
        }
        });
      }
    };

    const toggleMaximize = function () {
      if (winRecord.isMobileView) return;
      animateWindowMaximizeFlip(
        frame,
        function () {
          winRecord.prevRect = null;
          winRecord.isMaximized = frame.classList.toggle('is-maximized');
          maxBtn.setAttribute('aria-pressed', String(winRecord.isMaximized));
        },
        function () { return winRecord.cancelMaximizeAnim; },
        function (fn) { winRecord.cancelMaximizeAnim = fn; }
      );
    };

    const closeAppWindow = function () {
      if (winRecord.cancelMinimizeAnim) winRecord.cancelMinimizeAnim();
      if (winRecord.cancelMaximizeAnim) winRecord.cancelMaximizeAnim();
      revokeSessionHolder(winSessionHolder);
      if (iframe) iframe.src = 'about:blank';
      frame.remove();
      taskbarBtn.remove();
      openAppWindows.delete(windowKey);
      if (window.RCRiBridge && typeof window.RCRiBridge.unregisterCapabilities === 'function' && app && app.slug) {
        window.RCRiBridge.unregisterCapabilities(app.slug);
      }
      if (window.RCRiBridge && typeof window.RCRiBridge.emitShellEvent === 'function' && app && app.slug) {
        window.RCRiBridge.emitShellEvent('app:closed', { slug: app.slug });
      }
      if (window.CarnSiHubAI && typeof window.CarnSiHubAI.handleAppClosed === 'function' && app && app.slug) {
        window.CarnSiHubAI.handleAppClosed(app.slug);
      }
      if (window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function' && app && app.slug) {
        window.RCSecureStore.closeAppScope(app.slug);
      }
      if (activeWindowKey === windowKey) {
        activeWindowKey = 'apps';
        if (dom.winFrame) dom.winFrame.classList.remove('is-inactive');
      }
      syncTaskbarWindows();
      if (typeof opts.onClose === 'function') {
        opts.onClose();
      }
      addLog('Closed ' + app.title + ' window');
    };
    winRecord.closeWindow = closeAppWindow;

    frame.addEventListener('pointerdown', function () {
      focusWindow(windowKey);
    });

    if (fileBtn && fileMenu) {
      fileBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        focusWindow(windowKey);
        const wasOpen = !fileMenu.hidden;
        closeAllMenus();
        if (!wasOpen) {
          fileMenu.hidden = false;
          fileBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    const runForceRefresh = function () {
      if (typeof opts.onForceRefresh === 'function') {
        opts.onForceRefresh();
        addLog('Force refreshed ' + app.title);
        return;
      }
      if (!iframe) return;
      if (isInstalledApp(app)) {
        mountIframeForApp(iframe, app, winSessionHolder, { urlOverride: opts.urlOverride });
        addLog('Force refreshed ' + app.title);
        return;
      }
      let targetUrl = app.url;
      try {
        const href = iframe.contentWindow && iframe.contentWindow.location && iframe.contentWindow.location.href;
        if (href && href !== 'about:blank') {
          targetUrl = href;
        }
      } catch (_err) {
        // Cross-origin or file:// access blocked; fall back to app.url
      }
      let nextSrc = targetUrl;
      try {
        const resolved = new URL(targetUrl, window.location.href);
        if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
          resolved.searchParams.set('_refresh', String(Date.now()));
          nextSrc = resolved.toString();
        }
      } catch (_err) {
        // Keep targetUrl as-is
      }
      if (nextSrc !== targetUrl) {
        iframe.src = nextSrc;
      } else {
        iframe.src = 'about:blank';
        window.setTimeout(function () {
          iframe.src = nextSrc;
        }, 0);
      }
      addLog('Force refreshed ' + app.title);
    };
    winRecord.forceRefresh = runForceRefresh;

    if (forceRefreshBtn) {
      forceRefreshBtn.addEventListener('click', function () {
        closeAllMenus();
        runForceRefresh();
      });
    }

    if (mobileViewBtn) {
      mobileViewBtn.addEventListener('click', function () {
        winRecord.setMobileView(!winRecord.isMobileView);
        closeAllMenus();
      });
    }

    minBtn.addEventListener('click', function () {
      winRecord.setMinimized(true);
    });

    maxBtn.addEventListener('click', function () {
      focusWindow(windowKey);
      toggleMaximize();
    });

    closeBtn.addEventListener('click', closeAppWindow);

    taskbarBtn.addEventListener('click', function () {
      if (winRecord.isMinimized) {
        if (dom.palettePanel && !dom.palettePanel.hidden) setPaletteOpen(false);
        winRecord.setMinimized(false);
        return;
      }
      if (dom.palettePanel && !dom.palettePanel.hidden) {
        setPaletteOpen(false);
        focusWindow(windowKey);
        return;
      }
      if (activeWindowKey !== windowKey) {
        focusWindow(windowKey);
        return;
      }
      winRecord.setMinimized(true);
    });

    let dragState = null;
    titlebar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.win-ctrl-btn, .app-file-menu-wrap, button, a')) return;
      focusWindow(windowKey);
      if (winRecord.isMaximized) return;
      const rect = frame.getBoundingClientRect();
      document.body.classList.add('is-window-interacting');
      titlebar.classList.add('is-dragging');
      titlebar.setPointerCapture(e.pointerId);
      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width
      };
    });

    titlebar.addEventListener('pointermove', function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const minLeft = Math.min(8, -(dragState.width - 120));
      const maxLeft = Math.max(8, window.innerWidth - 120);
      const maxTop = Math.max(4, window.innerHeight - 68);
      const nextLeft = Math.min(Math.max(minLeft, e.clientX - dragState.offsetX), maxLeft);
      const nextTop = Math.min(Math.max(4, e.clientY - dragState.offsetY), maxTop);
      frame.style.left = nextLeft + 'px';
      frame.style.top = nextTop + 'px';
    });

    const endDrag = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      document.body.classList.remove('is-window-interacting');
      titlebar.classList.remove('is-dragging');
      if (titlebar.hasPointerCapture(e.pointerId)) {
        titlebar.releasePointerCapture(e.pointerId);
      }
      dragState = null;
    };

    titlebar.addEventListener('pointerup', endDrag);
    titlebar.addEventListener('pointercancel', endDrag);

    titlebar.addEventListener('dblclick', function (e) {
      if (e.target.closest('.win-ctrl-btn, .app-file-menu-wrap, button, a')) return;
      if (winRecord.isMobileView) return;
      focusWindow(windowKey);
      const wasFilled = Boolean(winRecord.isMaximized || winRecord.prevRect);
      if (wasFilled) {
        const prev = winRecord.prevRect;
        animateWindowMaximizeFlip(
          frame,
          function () {
            winRecord.isMaximized = false;
            frame.classList.remove('is-maximized');
            maxBtn.setAttribute('aria-pressed', 'false');
            if (prev) {
              frame.style.left = prev.left + 'px';
              frame.style.top = prev.top + 'px';
              frame.style.width = prev.width + 'px';
              frame.style.height = prev.height + 'px';
            }
            winRecord.prevRect = null;
          },
          function () { return winRecord.cancelMaximizeAnim; },
          function (fn) { winRecord.cancelMaximizeAnim = fn; }
        );
        return;
      }
      const before = frame.getBoundingClientRect();
      winRecord.prevRect = { left: before.left, top: before.top, width: before.width, height: before.height };
      animateWindowMaximizeFlip(
        frame,
        function () {
          const rect = getAvailableFreeSpaceRect(frame);
          winRecord.isMaximized = rect.isFullWorkspace;
          frame.classList.toggle('is-maximized', rect.isFullWorkspace);
          maxBtn.setAttribute('aria-pressed', String(rect.isFullWorkspace));
          if (!rect.isFullWorkspace) {
            frame.style.left = rect.left + 'px';
            frame.style.top = rect.top + 'px';
            frame.style.width = rect.width + 'px';
            frame.style.height = rect.height + 'px';
          }
        },
        function () { return winRecord.cancelMaximizeAnim; },
        function (fn) { winRecord.cancelMaximizeAnim = fn; }
      );
    });

    let resizeState = null;
    frame.querySelectorAll('.win-resize-handle[data-resize]').forEach(function (handle) {
      handle.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (winRecord.isMaximized || winRecord.isMobileView) return;
        e.preventDefault();
        e.stopPropagation();
        focusWindow(windowKey);
        const rect = frame.getBoundingClientRect();
        document.body.classList.add('is-window-interacting');
        handle.setPointerCapture(e.pointerId);
        resizeState = {
          pointerId: e.pointerId,
          dir: handle.getAttribute('data-resize') || '',
          startX: e.clientX,
          startY: e.clientY,
          startLeft: rect.left,
          startTop: rect.top,
          startWidth: rect.width,
          startHeight: rect.height
        };
      });

      handle.addEventListener('pointermove', function (e) {
        if (!resizeState || e.pointerId !== resizeState.pointerId) return;
        const MIN_W = 340;
        const MIN_H = 240;
        const dx = e.clientX - resizeState.startX;
        const dy = e.clientY - resizeState.startY;
        const dir = resizeState.dir;

        if (dir.indexOf('e') !== -1) {
          frame.style.width = Math.max(MIN_W, resizeState.startWidth + dx) + 'px';
        }
        if (dir.indexOf('w') !== -1) {
          const nextW = Math.max(MIN_W, resizeState.startWidth - dx);
          frame.style.width = nextW + 'px';
          frame.style.left = (resizeState.startLeft + (resizeState.startWidth - nextW)) + 'px';
        }
        if (dir.indexOf('s') !== -1) {
          const maxH = Math.max(MIN_H, window.innerHeight - resizeState.startTop - 40);
          frame.style.height = Math.min(maxH, Math.max(MIN_H, resizeState.startHeight + dy)) + 'px';
        }
        if (dir.indexOf('n') !== -1) {
          const maxGrowUp = Math.max(0, resizeState.startTop - 4);
          const nextH = Math.min(resizeState.startHeight + maxGrowUp, Math.max(MIN_H, resizeState.startHeight - dy));
          frame.style.height = nextH + 'px';
          frame.style.top = (resizeState.startTop + (resizeState.startHeight - nextH)) + 'px';
        }
      });

      const endResize = function (e) {
        if (!resizeState || e.pointerId !== resizeState.pointerId) return;
        document.body.classList.remove('is-window-interacting');
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
        resizeState = null;
      };

      handle.addEventListener('pointerup', endResize);
      handle.addEventListener('pointercancel', endResize);
    });

    openAppWindows.set(windowKey, winRecord);
    if (window.RCRiBridge && typeof window.RCRiBridge.emitShellEvent === 'function' && app && app.slug) {
      window.RCRiBridge.emitShellEvent('app:opened', { slug: app.slug });
    }
    dom.desktopWindowsLayer.appendChild(frame);
    if (dom.taskbarWindows) {
      dom.taskbarWindows.appendChild(taskbarBtn);
    }

    focusWindow(windowKey);
    if (opts.pushUpFrom) {
      animateWindowRestore({
        frame: frame,
        targetBtn: opts.pushUpFrom,
        titleText: app.title,
        iconNode: titleIcon,
        setCancel: function (fn) { winRecord.cancelMinimizeAnim = fn; },
        clearCancel: function (fn) { if (winRecord.cancelMinimizeAnim === fn) winRecord.cancelMinimizeAnim = null; },
        onRevealed: function () {
          focusWindow(windowKey);
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              if (!openAppWindows.has(windowKey) || winRecord.isMinimized) return;
              if (iframe && !iframe.getAttribute('src') && !iframe.getAttribute('srcdoc')) {
                mountIframeForApp(iframe, app, winSessionHolder, { urlOverride: opts.urlOverride });
              }
            });
          });
        }
      });
    }
    addLog('Opened ' + app.title + ' window');
  }

  function isAppAuthRequired(slug) {
    return Boolean(
      window.RCProtectedApps &&
      typeof window.RCProtectedApps.isProtectedApp === 'function' &&
      window.RCProtectedApps.isProtectedApp(slug) &&
      window.RCSession &&
      !window.RCSession.isAuthenticated()
    );
  }

  function checkIamAppAccess(slug) {
    if (!window.RCIAM || typeof window.RCIAM.canUserAccessApp !== 'function') return true;
    const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
    const res = window.RCIAM.canUserAccessApp(user ? user.username : null, slug);
    if (!res.allowed) {
      window.RCDialog.alert(res.reason || 'Access denied by organization permissions.', { title: 'Access Denied' });
      return false;
    }
    return true;
  }

  function promptAuthThen(slug, title, callback) {
    if (!isAppAuthRequired(slug)) {
      if (!checkIamAppAccess(slug)) return;
      callback();
      return;
    }
    if (window.RCLoginUI && typeof window.RCLoginUI.requireAuthModal === 'function') {
      window.RCLoginUI.requireAuthModal({ appTitle: title || slug }).then(function (ok) {
        if (ok && checkIamAppAccess(slug)) callback();
      });
    }
  }

  function openAppWindow(slug, options) {
    const app = state.apps.find(function (a) { return a.slug === slug; });
    if (!app) return;
    if (isMobileViewport()) {
      openMobileAppOverlay(app);
      return;
    }
    promptAuthThen(app.slug, app.title || app.slug, function () {
      recordAppUse(app.slug);
      state.selectedSlug = app.slug;
      renderTable();
      renderInspector();
      renderDesktopAppIcons();
      openDesktopWindow(app, app.slug, options);
    });
  }

  function openCalendarApp(dateKey) {
    promptAuthThen('calendar', 'Calendar', function () {
      const validDate = (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) ? dateKey : '';
      const existing = openAppWindows.get('calendar');
      if (existing) {
        if (existing.isMinimized) {
          existing.setMinimized(false);
        }
        focusWindow('calendar');
        if (validDate && existing.iframe) {
          const baseUrl = ((existing.app && existing.app.url) || './calendar/index.html').split('?')[0];
          let isLoaded = false;
          try {
            isLoaded = Boolean(
              existing.iframe.getAttribute('src') &&
              existing.iframe.contentDocument &&
              existing.iframe.contentDocument.readyState === 'complete' &&
              existing.iframe.contentWindow
            );
          } catch (_err) {
            isLoaded = false;
          }
          if (isLoaded) {
            const targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
            existing.iframe.contentWindow.postMessage({ type: 'carnsi:calendar-set-date', date: validDate }, targetOrigin);
          } else {
            existing.iframe.src = baseUrl + '?date=' + encodeURIComponent(validDate);
          }
        }
        return;
      }

      const app = state.apps.find(function (a) { return a.slug === 'calendar'; });
      const baseUrl = ((app && app.url) || './calendar/index.html').split('?')[0];
      const targetUrl = validDate ? baseUrl + '?date=' + encodeURIComponent(validDate) : baseUrl;
      if (app) {
        openAppWindow('calendar', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'calendar', title: 'Calendar', url: baseUrl, entry: 'index.html' }, 'calendar', { urlOverride: targetUrl });
      }
    });
  }

  function openNuggetApp(nuggetId) {
    promptAuthThen('nugget', 'Nugget', function () {
      const validId = typeof nuggetId === 'string' ? nuggetId.trim() : '';
      const existing = openAppWindows.get('nugget');
      if (existing) {
        if (existing.isMinimized) {
          existing.setMinimized(false);
        }
        focusWindow('nugget');
        if (validId) {
          if (window.RCRiBridge && typeof window.RCRiBridge.hasCapability === 'function' && window.RCRiBridge.hasCapability('nugget', 'focusNugget')) {
            window.RCRiBridge.sendToApp('nugget', 'focusNugget', { id: validId });
          } else if (existing.iframe) {
            const baseUrl = ((existing.app && existing.app.url) || './nugget/index.html').split('?')[0];
            existing.iframe.src = baseUrl + '?id=' + encodeURIComponent(validId);
          }
        }
        return;
      }

      const app = state.apps.find(function (a) { return a.slug === 'nugget'; });
      const baseUrl = ((app && app.url) || './nugget/index.html').split('?')[0];
      const targetUrl = validId ? baseUrl + '?id=' + encodeURIComponent(validId) : baseUrl;
      if (app) {
        openAppWindow('nugget', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'nugget', title: 'Nugget', url: baseUrl, entry: 'index.html' }, 'nugget', { urlOverride: targetUrl });
      }
    });
  }

  function openProgrammingApp(filePath) {
    promptAuthThen('programming', 'Programming', function () {
      const validPath = typeof filePath === 'string' && filePath.trim().startsWith('/data/') ? filePath.trim() : '';
      const existing = openAppWindows.get('programming');
      if (existing) {
        if (existing.isMinimized) existing.setMinimized(false);
        focusWindow('programming');
        if (validPath && existing.iframe && existing.iframe.contentWindow) {
          const targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
          try {
            existing.iframe.contentWindow.postMessage({ type: 'carnsi:programming-open-file', path: validPath }, targetOrigin);
          } catch (_e) { /* ignore */ }
        }
        return;
      }
      const app = state.apps.find(function (a) { return a.slug === 'programming'; });
      const baseUrl = ((app && app.url) || './programming/index.html').split('?')[0];
      const targetUrl = validPath ? (baseUrl + '?file=' + encodeURIComponent(validPath)) : baseUrl;
      if (app) {
        openAppWindow('programming', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'programming', title: 'Programming', url: baseUrl, entry: 'index.html' }, 'programming', { urlOverride: targetUrl });
      }
    });
  }

  function openNpcStudioApp(npcId) {
    promptAuthThen('npc-studio', 'NPC Studio', function () {
      const validId = typeof npcId === 'string' ? npcId.trim() : '';
      const existing = openAppWindows.get('npc-studio');
      if (existing) {
        if (existing.isMinimized) existing.setMinimized(false);
        focusWindow('npc-studio');
        if (validId && existing.iframe && existing.iframe.contentWindow) {
          const targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
          try {
            existing.iframe.contentWindow.postMessage({ type: 'carnsi:npc-studio-open', npcId: validId }, targetOrigin);
          } catch (_e) { /* ignore */ }
        }
        return;
      }
      const app = state.apps.find(function (a) { return a.slug === 'npc-studio'; });
      const baseUrl = ((app && app.url) || './npc-studio/index.html').split('?')[0];
      const targetUrl = validId ? (baseUrl + '?npc=' + encodeURIComponent(validId)) : baseUrl;
      if (app) {
        openAppWindow('npc-studio', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'npc-studio', title: 'NPC Studio', url: baseUrl, entry: 'index.html' }, 'npc-studio', { urlOverride: targetUrl });
      }
    });
  }

  function openSheetApp(mode) {
    promptAuthThen('sheet', 'Sheet', function () {
      const validMode = mode === 'blank' ? 'blank' : 'npcs';
      const existing = openAppWindows.get('sheet');
      if (existing) {
        if (existing.isMinimized) {
          existing.setMinimized(false);
        }
        focusWindow('sheet');
        if (existing.iframe) {
          let isLoaded = false;
          try {
            isLoaded = Boolean(
              existing.iframe.getAttribute('src') &&
              existing.iframe.contentDocument &&
              existing.iframe.contentDocument.readyState === 'complete' &&
              existing.iframe.contentWindow
            );
          } catch (_err) {
            isLoaded = false;
          }
          if (isLoaded) {
            const targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
            existing.iframe.contentWindow.postMessage({ type: 'carnsi:sheet-set-mode', mode: validMode }, targetOrigin);
          } else {
            const baseUrl = ((existing.app && existing.app.url) || './sheet/index.html').split('?')[0];
            existing.iframe.src = baseUrl + '?mode=' + encodeURIComponent(validMode);
          }
        }
        return;
      }

      const app = state.apps.find(function (a) { return a.slug === 'sheet'; });
      const baseUrl = ((app && app.url) || './sheet/index.html').split('?')[0];
      const targetUrl = baseUrl + '?mode=' + encodeURIComponent(validMode);
      if (app) {
        openAppWindow('sheet', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'sheet', title: 'Sheet', url: baseUrl, entry: 'index.html' }, 'sheet', { urlOverride: targetUrl });
      }
    });
  }

  function openSiteExporterApp(versionId) {
    promptAuthThen('site-exporter', 'Site Exporter', function () {
      const validId = typeof versionId === 'string' ? versionId.trim() : '';
      const existing = openAppWindows.get('site-exporter');
      if (existing) {
        if (existing.isMinimized) {
          existing.setMinimized(false);
        }
        focusWindow('site-exporter');
        if (validId && existing.iframe) {
          let isLoaded = false;
          try {
            isLoaded = Boolean(
              existing.iframe.getAttribute('src') &&
              existing.iframe.contentDocument &&
              existing.iframe.contentDocument.readyState === 'complete' &&
              existing.iframe.contentWindow
            );
          } catch (_err) {
            isLoaded = false;
          }
          if (isLoaded) {
            const targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
            existing.iframe.contentWindow.postMessage({ type: 'carnsi:site-exporter-select-version', versionId: validId }, targetOrigin);
          } else {
            const baseUrl = ((existing.app && existing.app.url) || './site-exporter/index.html').split('?')[0];
            existing.iframe.src = baseUrl + '?version=' + encodeURIComponent(validId);
          }
        }
        return;
      }

      const app = state.apps.find(function (a) { return a.slug === 'site-exporter'; });
      const baseUrl = ((app && app.url) || './site-exporter/index.html').split('?')[0];
      const targetUrl = validId ? baseUrl + '?version=' + encodeURIComponent(validId) : baseUrl;
      if (app) {
        openAppWindow('site-exporter', { urlOverride: targetUrl });
      } else {
        openDesktopWindow({ slug: 'site-exporter', title: 'Site Exporter', url: baseUrl, entry: 'index.html' }, 'site-exporter', { urlOverride: targetUrl });
      }
    });
  }

  function sanitizeSitePath(rawPath) {
    if (typeof rawPath !== 'string') return null;
    let cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (!cleaned || cleaned.length > 300) return null;
    let decoded = cleaned;
    try {
      decoded = decodeURIComponent(cleaned);
    } catch (_err) {
      return null;
    }
    if (
      cleaned.includes('..') ||
      decoded.includes('..') ||
      decoded.includes('\\') ||
      /[?#\x00-\x1f]/.test(cleaned) ||
      /[?#\x00-\x1f]/.test(decoded) ||
      /^[a-z][a-z0-9+.-]*:/i.test(cleaned) ||
      /^[a-z][a-z0-9+.-]*:/i.test(decoded)
    ) {
      return null;
    }
    return cleaned;
  }

  function detectPreviewMode(filePath) {
    const clean = (filePath || '').toLowerCase();
    const base = clean.split('/').pop() || '';
    if (/\.html?$/i.test(base)) return { kind: 'html', label: 'HTML LIVE' };
    if (/\.pdf$/i.test(base)) return { kind: 'pdf', label: 'PDF' };
    if (/\.svg$/i.test(base)) return { kind: 'image', label: 'SVG IMAGE', isSvg: true };
    if (/\.(png|jpe?g|gif|webp|ico|bmp|avif)$/i.test(base)) return { kind: 'image', label: 'IMAGE', isSvg: false };
    if (/\.(mp3|wav|ogg|m4a|flac)$/i.test(base)) return { kind: 'audio', label: 'AUDIO' };
    if (/\.(mp4|webm|mov)$/i.test(base)) return { kind: 'video', label: 'VIDEO' };
    if (/\.(md|markdown)$/i.test(base) || base === 'llms.txt') return { kind: 'md', label: 'MARKDOWN' };
    if (/\.json$/i.test(base)) return { kind: 'json', label: 'JSON TREE' };
    if (/\.xml$/i.test(base)) return { kind: 'xml', label: 'XML TREE' };
    if (/\.csv$/i.test(base)) return { kind: 'csv', label: 'CSV TABLE', delimiter: ',' };
    if (/\.tsv$/i.test(base)) return { kind: 'csv', label: 'TSV TABLE', delimiter: '\t' };
    if (/\.css$/i.test(base)) return { kind: 'css', label: 'CSS PREVIEW' };
    if (/\.(js|mjs|cjs|ts|tsx|jsx|py|sh|ya?ml|toml|ini)$/i.test(base) || base === '.gitignore') {
      return { kind: 'code', label: detectCodeLanguage(filePath).label + ' PREVIEW' };
    }
    return { kind: 'text', label: 'TEXT PREVIEW' };
  }

  function resolvePreviewUrl(basePath, rawHref, allowDataImage) {
    if (!rawHref) return null;
    const trimmed = String(rawHref).replace(/[\x00-\x1f\x7f]+/g, '').trim();
    if (!trimmed) return null;
    if (/^data:/i.test(trimmed)) {
      if (allowDataImage && /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(trimmed)) {
        return trimmed;
      }
      return null;
    }
    if (/^(https?:|mailto:|#)/i.test(trimmed)) return trimmed;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
    const parts = (basePath || '').split('/');
    parts.pop();
    const rel = trimmed.replace(/^\//, '');
    const segments = (trimmed.startsWith('/') ? [] : parts).concat(rel.split('/'));
    const resolved = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        resolved.pop();
      } else {
        resolved.push(seg);
      }
    }
    return '../' + resolved.join('/');
  }

  function makePreviewSectionHeader(text) {
    const h = document.createElement('div');
    h.className = 'preview-section-title mono';
    h.textContent = text;
    return h;
  }

  function makePreviewErrorBanner(message) {
    const banner = document.createElement('div');
    banner.className = 'preview-error-banner mono';
    banner.textContent = message;
    return banner;
  }

  function appendHighlightedCodeBlock(container, text, langId) {
    const well = document.createElement('div');
    well.className = 'preview-code-well';
    const pre = document.createElement('pre');
    pre.className = 'code-win-pre';
    const lines = (typeof text === 'string' ? text : '').split(/\r?\n/);
    const hlState = { inBlockComment: false, inHtmlComment: false, pyQuote: null, inMdFence: false };
    const frag = document.createDocumentFragment();
    for (let i = 0; i < lines.length; i++) {
      const row = document.createElement('div');
      row.className = 'code-win-line';
      const ln = document.createElement('span');
      ln.className = 'code-win-ln';
      ln.textContent = String(i + 1);
      const codeSpan = document.createElement('span');
      codeSpan.className = 'code-win-text';
      highlightCodeLine(codeSpan, lines[i], langId || 'plain', hlState);
      row.appendChild(ln);
      row.appendChild(codeSpan);
      frag.appendChild(row);
    }
    pre.appendChild(frag);
    well.appendChild(pre);
    container.appendChild(well);
  }

  const NAMED_HTML_ENTITIES = {
    copy: '\u00A9',
    reg: '\u00AE',
    trade: '\u2122',
    nbsp: '\u00A0',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: '\'',
    mdash: '\u2014',
    ndash: '\u2013',
    hellip: '\u2026',
    lsquo: '\u2018',
    rsquo: '\u2019',
    ldquo: '\u201C',
    rdquo: '\u201D',
    bull: '\u2022',
    middot: '\u00B7',
    times: '\u00D7',
    deg: '\u00B0'
  };

  function decodeHtmlEntities(str) {
    if (!str || str.indexOf('&') === -1) return str;
    return str.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, function (match, entity) {
      if (entity[0] === '#') {
        const codePoint = entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
        if (Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10FFFF) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      const lower = entity.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)
        ? NAMED_HTML_ENTITIES[lower]
        : match;
    });
  }

  function appendInlineMarkdown(parent, text, filePath) {
    let remaining = text;
    const inlineRe = /(!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*]+)\*|_([^_]+)_|(https?:\/\/[^\s<>)\]]+))/;
    while (remaining.length > 0) {
      const m = inlineRe.exec(remaining);
      if (!m) {
        parent.appendChild(document.createTextNode(decodeHtmlEntities(remaining)));
        break;
      }
      if (m.index > 0) {
        parent.appendChild(document.createTextNode(decodeHtmlEntities(remaining.slice(0, m.index))));
      }
      if (m[2] !== undefined || m[3] !== undefined) {
        const imgUrl = resolvePreviewUrl(filePath, m[3], true);
        if (imgUrl) {
          const img = document.createElement('img');
          img.src = imgUrl;
          img.alt = m[2] || '';
          img.className = 'preview-md-img';
          img.loading = 'lazy';
          parent.appendChild(img);
        } else {
          parent.appendChild(document.createTextNode(m[0]));
        }
      } else if (m[4] !== undefined && m[5] !== undefined) {
        const href = resolvePreviewUrl(filePath, m[5], false);
        if (href) {
          const a = document.createElement('a');
          a.href = href;
          if (/^https?:/i.test(href) || !href.startsWith('#')) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          }
          a.className = 'preview-md-link';
          appendInlineMarkdown(a, m[4], filePath);
          parent.appendChild(a);
        } else {
          parent.appendChild(document.createTextNode(m[4]));
        }
      } else if (m[6] !== undefined) {
        const code = document.createElement('code');
        code.className = 'preview-md-inline-code';
        code.textContent = m[6];
        parent.appendChild(code);
      } else if (m[7] !== undefined || m[8] !== undefined) {
        const strong = document.createElement('strong');
        appendInlineMarkdown(strong, m[7] !== undefined ? m[7] : m[8], filePath);
        parent.appendChild(strong);
      } else if (m[9] !== undefined) {
        const del = document.createElement('del');
        appendInlineMarkdown(del, m[9], filePath);
        parent.appendChild(del);
      } else if (m[10] !== undefined || m[11] !== undefined) {
        const em = document.createElement('em');
        appendInlineMarkdown(em, m[10] !== undefined ? m[10] : m[11], filePath);
        parent.appendChild(em);
      } else if (m[12] !== undefined) {
        const a = document.createElement('a');
        a.href = m[12];
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'preview-md-link';
        a.textContent = m[12];
        parent.appendChild(a);
      }
      remaining = remaining.slice(m.index + m[0].length);
    }
  }

  function renderMarkdownPreview(container, text, filePath) {
    const doc = document.createElement('article');
    doc.className = 'preview-md';
    const lines = (typeof text === 'string' ? text : '').split(/\r?\n/);
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) {
        i++;
        continue;
      }

      // Fenced code block
      const fenceMatch = /^(\s*)```([^\s`]*)\s*$/.exec(line);
      if (fenceMatch) {
        const fenceLang = fenceMatch[2] || 'plain';
        const codeLines = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const wrap = document.createElement('div');
        wrap.className = 'preview-md-fence';
        const badge = document.createElement('div');
        badge.className = 'preview-md-fence-lang mono';
        badge.textContent = fenceLang.toUpperCase();
        wrap.appendChild(badge);
        appendHighlightedCodeBlock(wrap, codeLines.join('\n'), fenceLang.toLowerCase());
        doc.appendChild(wrap);
        continue;
      }

      // Horizontal rule
      if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) {
        doc.appendChild(document.createElement('hr'));
        i++;
        continue;
      }

      // Heading
      const headingMatch = /^(#{1,6})\s+(.*?)\s*#*$/.exec(line);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const h = document.createElement('h' + level);
        h.className = 'preview-md-h' + level;
        appendInlineMarkdown(h, headingMatch[2], filePath);
        doc.appendChild(h);
        i++;
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        const bq = document.createElement('blockquote');
        bq.className = 'preview-md-quote';
        renderMarkdownPreview(bq, quoteLines.join('\n'), filePath);
        doc.appendChild(bq);
        continue;
      }

      // Table
      if (
        line.indexOf('|') !== -1 &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])
      ) {
        const parseRow = function (rowStr) {
          return rowStr
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map(function (c) { return c.trim(); });
        };
        const headers = parseRow(line);
        i += 2;
        const tableWrap = document.createElement('div');
        tableWrap.className = 'preview-table-wrap';
        const table = document.createElement('table');
        table.className = 'preview-data-table';
        const thead = document.createElement('thead');
        const headTr = document.createElement('tr');
        for (let c = 0; c < headers.length; c++) {
          const th = document.createElement('th');
          appendInlineMarkdown(th, headers[c], filePath);
          headTr.appendChild(th);
        }
        thead.appendChild(headTr);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        while (i < lines.length && lines[i].trim() && lines[i].indexOf('|') !== -1) {
          const cells = parseRow(lines[i]);
          const tr = document.createElement('tr');
          for (let c = 0; c < Math.max(headers.length, cells.length); c++) {
            const td = document.createElement('td');
            appendInlineMarkdown(td, cells[c] || '', filePath);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        doc.appendChild(tableWrap);
        continue;
      }

      // Lists (unordered / task / ordered)
      const ulMatch = /^\s*[-*+]\s+(.*)$/.exec(line);
      const olMatch = /^\s*\d+\.\s+(.*)$/.exec(line);
      if (ulMatch || olMatch) {
        const isOrdered = Boolean(olMatch);
        const listEl = document.createElement(isOrdered ? 'ol' : 'ul');
        listEl.className = 'preview-md-list';
        const itemRe = isOrdered ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/;
        while (i < lines.length) {
          const lm = itemRe.exec(lines[i]);
          if (!lm) break;
          const li = document.createElement('li');
          const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(lm[1]);
          if (taskMatch) {
            li.className = 'preview-md-task';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = taskMatch[1].toLowerCase() === 'x';
            cb.disabled = true;
            li.appendChild(cb);
            li.appendChild(document.createTextNode(' '));
            appendInlineMarkdown(li, taskMatch[2], filePath);
          } else {
            appendInlineMarkdown(li, lm[1], filePath);
          }
          listEl.appendChild(li);
          i++;
        }
        doc.appendChild(listEl);
        continue;
      }

      // Paragraph
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s+|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|\s*```)/.test(lines[i]) &&
        !/^\s*([-*_])\s*(\1\s*){2,}$/.test(lines[i])
      ) {
        pLines.push(lines[i].trim());
        i++;
      }
      const p = document.createElement('p');
      p.className = 'preview-md-p';
      appendInlineMarkdown(p, pLines.join(' '), filePath);
      doc.appendChild(p);
    }

    container.appendChild(doc);
  }

  function buildJsonTreeNode(keyName, value, depth) {
    const isArr = Array.isArray(value);
    const isObj = value !== null && typeof value === 'object';

    if (!isObj) {
      const row = document.createElement('div');
      row.className = 'preview-tree-leaf mono';
      if (keyName !== null) {
        const k = document.createElement('span');
        k.className = 'preview-tree-key';
        k.textContent = JSON.stringify(keyName) + ': ';
        row.appendChild(k);
      }
      const v = document.createElement('span');
      if (typeof value === 'string') {
        v.className = 'preview-tree-str';
        v.textContent = JSON.stringify(value);
      } else if (typeof value === 'number') {
        v.className = 'preview-tree-num';
        v.textContent = String(value);
      } else if (typeof value === 'boolean') {
        v.className = 'preview-tree-bool';
        v.textContent = String(value);
      } else {
        v.className = 'preview-tree-null';
        v.textContent = 'null';
      }
      row.appendChild(v);
      return row;
    }

    const keys = isArr ? null : Object.keys(value);
    const count = isArr ? value.length : keys.length;
    const details = document.createElement('details');
    details.className = 'preview-tree-branch';
    details.open = depth < 2;

    const summary = document.createElement('summary');
    summary.className = 'preview-tree-summary mono';
    if (keyName !== null) {
      const k = document.createElement('span');
      k.className = 'preview-tree-key';
      k.textContent = JSON.stringify(keyName) + ': ';
      summary.appendChild(k);
    }
    const typeSpan = document.createElement('span');
    typeSpan.className = 'preview-tree-meta';
    typeSpan.textContent = isArr
      ? 'Array [' + count + (count === 1 ? ' item]' : ' items]')
      : 'Object {' + count + (count === 1 ? ' key}' : ' keys}');
    summary.appendChild(typeSpan);
    details.appendChild(summary);

    const childrenWrap = document.createElement('div');
    childrenWrap.className = 'preview-tree-children';
    if (count === 0) {
      const empty = document.createElement('div');
      empty.className = 'preview-tree-leaf preview-tree-meta mono';
      empty.textContent = isArr ? '[]' : '{}';
      childrenWrap.appendChild(empty);
    } else if (isArr) {
      for (let i = 0; i < value.length; i++) {
        childrenWrap.appendChild(buildJsonTreeNode(i, value[i], depth + 1));
      }
    } else {
      for (let i = 0; i < keys.length; i++) {
        childrenWrap.appendChild(buildJsonTreeNode(keys[i], value[keys[i]], depth + 1));
      }
    }
    details.appendChild(childrenWrap);
    return details;
  }

  function appendTreeExpandButtons(toolbarActions, treeRoot) {
    if (!toolbarActions) return;
    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'retro-btn retro-btn-sm';
    expandBtn.textContent = 'Expand';
    expandBtn.addEventListener('click', function () {
      const nodes = treeRoot.querySelectorAll('details.preview-tree-branch');
      for (let i = 0; i < nodes.length; i++) nodes[i].open = true;
    });

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'retro-btn retro-btn-sm';
    collapseBtn.textContent = 'Collapse';
    collapseBtn.addEventListener('click', function () {
      const nodes = treeRoot.querySelectorAll('details.preview-tree-branch');
      for (let i = 0; i < nodes.length; i++) nodes[i].open = false;
    });

    toolbarActions.appendChild(expandBtn);
    toolbarActions.appendChild(collapseBtn);
  }

  function renderJsonPreview(container, text, toolbarActions) {
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      container.appendChild(
        makePreviewErrorBanner('Invalid JSON: ' + (err && err.message ? err.message : 'Parse error'))
      );
      appendHighlightedCodeBlock(container, text, 'json');
      return;
    }

    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    const rootDesc = Array.isArray(parsed)
      ? 'Root: Array (' + parsed.length + ' items)'
      : parsed && typeof parsed === 'object'
        ? 'Root: Object (' + Object.keys(parsed).length + ' keys)'
        : 'Root: ' + typeof parsed;
    stats.textContent = rootDesc + '  \u2022  Valid JSON';
    container.appendChild(stats);

    const treeWrap = document.createElement('div');
    treeWrap.className = 'preview-tree-wrap';
    treeWrap.appendChild(buildJsonTreeNode(null, parsed, 0));
    container.appendChild(treeWrap);
    appendTreeExpandButtons(toolbarActions, treeWrap);
  }

  function buildXmlTreeNode(node, depth) {
    if (node.nodeType === 3) {
      const txt = (node.nodeValue || '').trim();
      if (!txt) return null;
      const leaf = document.createElement('div');
      leaf.className = 'preview-tree-leaf mono';
      if (/^https?:\/\/\S+$/i.test(txt)) {
        const a = document.createElement('a');
        a.href = txt;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'preview-md-link';
        a.textContent = txt;
        leaf.appendChild(a);
      } else {
        const span = document.createElement('span');
        span.className = 'preview-tree-str';
        span.textContent = txt;
        leaf.appendChild(span);
      }
      return leaf;
    }
    if (node.nodeType === 8) {
      const c = document.createElement('div');
      c.className = 'preview-tree-leaf tok-comment mono';
      c.textContent = '<!-- ' + (node.nodeValue || '').trim() + ' -->';
      return c;
    }
    if (node.nodeType !== 1) return null;

    const attrs = node.attributes || [];
    const childNodes = [];
    for (let i = 0; i < node.childNodes.length; i++) {
      const built = buildXmlTreeNode(node.childNodes[i], depth + 1);
      if (built) childNodes.push(built);
    }

    const details = document.createElement('details');
    details.className = 'preview-tree-branch';
    details.open = depth < 2;

    const summary = document.createElement('summary');
    summary.className = 'preview-tree-summary mono';
    const tagSpan = document.createElement('span');
    tagSpan.className = 'tok-tag';
    tagSpan.textContent = '<' + node.tagName;
    summary.appendChild(tagSpan);

    for (let i = 0; i < attrs.length; i++) {
      summary.appendChild(document.createTextNode(' '));
      const ak = document.createElement('span');
      ak.className = 'tok-attr';
      ak.textContent = attrs[i].name;
      summary.appendChild(ak);
      summary.appendChild(document.createTextNode('='));
      const av = document.createElement('span');
      av.className = 'preview-tree-str';
      av.textContent = '"' + attrs[i].value + '"';
      summary.appendChild(av);
    }

    const closeBracket = document.createElement('span');
    closeBracket.className = 'tok-tag';
    closeBracket.textContent = childNodes.length === 0 ? ' />' : '>';
    summary.appendChild(closeBracket);

    if (childNodes.length > 0) {
      const meta = document.createElement('span');
      meta.className = 'preview-tree-meta';
      meta.textContent = '  (' + childNodes.length + ')';
      summary.appendChild(meta);
    }

    details.appendChild(summary);
    if (childNodes.length > 0) {
      const childrenWrap = document.createElement('div');
      childrenWrap.className = 'preview-tree-children';
      for (let i = 0; i < childNodes.length; i++) {
        childrenWrap.appendChild(childNodes[i]);
      }
      details.appendChild(childrenWrap);
    }
    return details;
  }

  function renderXmlPreview(container, text, toolbarActions) {
    let xmlDoc = null;
    try {
      const parser = new DOMParser();
      xmlDoc = parser.parseFromString(text, 'application/xml');
    } catch (err) {
      container.appendChild(
        makePreviewErrorBanner('Invalid XML: ' + (err && err.message ? err.message : 'Parse error'))
      );
      appendHighlightedCodeBlock(container, text, 'xml');
      return;
    }

    const parseErr = xmlDoc.querySelector('parsererror');
    if (parseErr) {
      container.appendChild(makePreviewErrorBanner('XML parse error: ' + (parseErr.textContent || '').trim().slice(0, 220)));
      appendHighlightedCodeBlock(container, text, 'xml');
      return;
    }

    const allElements = xmlDoc.getElementsByTagName('*').length;
    const locNodes = xmlDoc.getElementsByTagName('loc').length;
    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent =
      'Root: <' + (xmlDoc.documentElement ? xmlDoc.documentElement.tagName : '?') + '>' +
      '  \u2022  ' + allElements + ' elements' +
      (locNodes > 0 ? '  \u2022  ' + locNodes + ' URLs' : '');
    container.appendChild(stats);

    const treeWrap = document.createElement('div');
    treeWrap.className = 'preview-tree-wrap';
    for (let i = 0; i < xmlDoc.childNodes.length; i++) {
      const built = buildXmlTreeNode(xmlDoc.childNodes[i], 0);
      if (built) treeWrap.appendChild(built);
    }
    container.appendChild(treeWrap);
    appendTreeExpandButtons(toolbarActions, treeWrap);
  }

  function parseDelimitedText(text, delimiter) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function renderCsvPreview(container, text, delimiter) {
    const rows = parseDelimitedText(text, delimiter || ',');
    if (rows.length === 0) {
      container.appendChild(makePreviewErrorBanner('Empty delimited file.'));
      return;
    }
    const headers = rows[0];
    const maxCols = rows.reduce(function (m, r) { return Math.max(m, r.length); }, headers.length);
    const bodyRows = rows.slice(1);

    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent = bodyRows.length + ' rows  \u2022  ' + maxCols + ' columns';
    container.appendChild(stats);

    const wrap = document.createElement('div');
    wrap.className = 'preview-table-wrap';
    const table = document.createElement('table');
    table.className = 'preview-data-table';
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    const idxTh = document.createElement('th');
    idxTh.className = 'preview-table-idx';
    idxTh.textContent = '#';
    htr.appendChild(idxTh);
    for (let c = 0; c < maxCols; c++) {
      const th = document.createElement('th');
      th.textContent = headers[c] !== undefined ? headers[c] : 'Col ' + (c + 1);
      htr.appendChild(th);
    }
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const maxRender = Math.min(bodyRows.length, 500);
    for (let r = 0; r < maxRender; r++) {
      const tr = document.createElement('tr');
      const numTd = document.createElement('td');
      numTd.className = 'preview-table-idx';
      numTd.textContent = String(r + 1);
      tr.appendChild(numTd);
      for (let c = 0; c < maxCols; c++) {
        const td = document.createElement('td');
        td.textContent = bodyRows[r][c] !== undefined ? bodyRows[r][c] : '';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    container.appendChild(wrap);

    if (bodyRows.length > maxRender) {
      const note = document.createElement('div');
      note.className = 'preview-stats-bar mono';
      note.textContent = 'Showing first ' + maxRender + ' of ' + bodyRows.length + ' rows.';
      container.appendChild(note);
    }
  }

  function renderCssPreview(container, text) {
    const colorRe = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\([^)]+\)|hsla?\([^)]+\)/g;
    const varRe = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}\n]+)/g;
    const mediaCount = (text.match(/@media\b/g) || []).length;
    const keyframeCount = (text.match(/@keyframes\b/g) || []).length;
    const ruleCount = (text.match(/\{/g) || []).length;

    const colors = [];
    const seenColors = new Set();
    let cm;
    while ((cm = colorRe.exec(text)) !== null) {
      const val = cm[0].trim();
      const key = val.toLowerCase();
      if (!seenColors.has(key)) {
        seenColors.add(key);
        colors.push(val);
      }
      if (colors.length >= 64) break;
    }

    const vars = [];
    const seenVars = new Set();
    let vm;
    while ((vm = varRe.exec(text)) !== null) {
      const name = vm[1].trim();
      const val = vm[2].trim();
      if (!seenVars.has(name)) {
        seenVars.add(name);
        vars.push({ name: name, value: val });
      }
      if (vars.length >= 80) break;
    }

    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent =
      ruleCount + ' rule blocks  \u2022  ' +
      seenColors.size + ' unique colors  \u2022  ' +
      vars.length + ' CSS variables  \u2022  ' +
      mediaCount + ' @media  \u2022  ' +
      keyframeCount + ' @keyframes';
    container.appendChild(stats);

    if (colors.length > 0) {
      container.appendChild(makePreviewSectionHeader('Color Palette (' + colors.length + ')'));
      const grid = document.createElement('div');
      grid.className = 'preview-swatch-grid';
      for (let i = 0; i < colors.length; i++) {
        const card = document.createElement('div');
        card.className = 'preview-swatch-card';
        const chip = document.createElement('div');
        chip.className = 'preview-swatch-chip';
        chip.style.backgroundColor = colors[i];
        const label = document.createElement('div');
        label.className = 'preview-swatch-label mono';
        label.textContent = colors[i];
        card.appendChild(chip);
        card.appendChild(label);
        grid.appendChild(card);
      }
      container.appendChild(grid);
    }

    if (vars.length > 0) {
      container.appendChild(makePreviewSectionHeader('Custom Properties (' + vars.length + ')'));
      const wrap = document.createElement('div');
      wrap.className = 'preview-table-wrap';
      const table = document.createElement('table');
      table.className = 'preview-data-table';
      const tbody = document.createElement('tbody');
      for (let i = 0; i < vars.length; i++) {
        const tr = document.createElement('tr');
        const tdName = document.createElement('td');
        tdName.className = 'mono preview-tree-key';
        tdName.textContent = vars[i].name;
        const tdVal = document.createElement('td');
        tdVal.className = 'mono';
        if (/^(#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\()/i.test(vars[i].value)) {
          const dot = document.createElement('span');
          dot.className = 'preview-inline-swatch';
          dot.style.backgroundColor = vars[i].value;
          tdVal.appendChild(dot);
        }
        tdVal.appendChild(document.createTextNode(vars[i].value));
        tr.appendChild(tdName);
        tr.appendChild(tdVal);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      container.appendChild(wrap);
    }

    container.appendChild(makePreviewSectionHeader('Formatted Stylesheet'));
    appendHighlightedCodeBlock(container, text, 'css');
  }

  function extractCodeOutline(text, langId) {
    const lines = text.split(/\r?\n/);
    const symbols = [];
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const trimmed = ln.trim();
      if (!trimmed) continue;
      let m = null;
      if (langId === 'js' || langId === 'plain') {
        if ((m = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(trimmed))) {
          symbols.push({ kind: 'fn', name: m[1], line: i + 1 });
        } else if ((m = /^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/.exec(trimmed))) {
          symbols.push({ kind: 'class', name: m[1], line: i + 1 });
        } else if ((m = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>)/.exec(trimmed))) {
          symbols.push({ kind: 'fn', name: m[1], line: i + 1 });
        } else if (/^import\b/.test(trimmed)) {
          symbols.push({ kind: 'import', name: trimmed.slice(0, 72), line: i + 1 });
        }
      } else if (langId === 'py') {
        if ((m = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(trimmed))) {
          symbols.push({ kind: 'def', name: m[1], line: i + 1 });
        } else if ((m = /^class\s+([A-Za-z_]\w*)/.exec(trimmed))) {
          symbols.push({ kind: 'class', name: m[1], line: i + 1 });
        }
      } else if (langId === 'gitignore') {
        if (!trimmed.startsWith('#')) {
          symbols.push({ kind: trimmed.startsWith('!') ? 'allow' : 'ignore', name: trimmed, line: i + 1 });
        }
      } else if (/^[A-Za-z0-9_.-]+\s*:/.test(ln)) {
        symbols.push({ kind: 'key', name: trimmed.slice(0, 64), line: i + 1 });
      }
      if (symbols.length >= 120) break;
    }
    return symbols;
  }

  function renderCodeOutlinePreview(container, text, lang) {
    const lines = text.split(/\r?\n/);
    const nonEmpty = lines.filter(function (l) { return l.trim().length > 0; }).length;
    const symbols = extractCodeOutline(text, lang.id);

    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent =
      lang.label + '  \u2022  ' +
      lines.length + ' lines  \u2022  ' +
      nonEmpty + ' non-empty  \u2022  ' +
      symbols.length + ' symbols';
    container.appendChild(stats);

    if (symbols.length > 0) {
      container.appendChild(makePreviewSectionHeader('Outline (' + symbols.length + ')'));
      const list = document.createElement('div');
      list.className = 'preview-outline-grid';
      for (let i = 0; i < symbols.length; i++) {
        const item = document.createElement('div');
        item.className = 'preview-outline-item mono';
        const kind = document.createElement('span');
        kind.className = 'preview-outline-kind';
        kind.textContent = symbols[i].kind;
        const name = document.createElement('span');
        name.className = 'preview-outline-name';
        name.textContent = symbols[i].name;
        const lineNum = document.createElement('span');
        lineNum.className = 'preview-outline-line';
        lineNum.textContent = 'L' + symbols[i].line;
        item.appendChild(kind);
        item.appendChild(name);
        item.appendChild(lineNum);
        list.appendChild(item);
      }
      container.appendChild(list);
    }

    container.appendChild(makePreviewSectionHeader('Formatted Source'));
    appendHighlightedCodeBlock(container, text, lang.id);
  }

  function renderPlainTextPreview(container, text, filePath) {
    const trimmed = text.trim();
    const lines = text.split(/\r?\n/);
    const words = trimmed ? trimmed.split(/\s+/).length : 0;

    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent =
      lines.length + ' lines  \u2022  ' +
      words + ' words  \u2022  ' +
      text.length + ' chars';
    container.appendChild(stats);

    const prose = document.createElement('article');
    prose.className = 'preview-text-prose';
    const blocks = text.split(/\r?\n\s*\r?\n/);
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i].trim();
      if (!b) continue;
      const p = document.createElement('p');
      p.className = 'preview-text-p';
      appendInlineMarkdown(p, b, filePath);
      prose.appendChild(p);
    }
    container.appendChild(prose);
  }

  function renderImagePreview(container, filePath, url, isSvg) {
    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent = (isSvg ? 'Vector SVG' : 'Raster Image') + '  \u2022  /' + filePath;
    container.appendChild(stats);

    const stage = document.createElement('div');
    stage.className = 'preview-image-stage';
    const img = document.createElement('img');
    img.src = url;
    img.alt = filePath;
    img.className = 'preview-image-el';
    img.addEventListener('load', function () {
      const dims = img.naturalWidth && img.naturalHeight
        ? img.naturalWidth + ' \u00d7 ' + img.naturalHeight + ' px'
        : 'loaded';
      stats.textContent = (isSvg ? 'Vector SVG' : 'Raster Image') + '  \u2022  ' + dims + '  \u2022  /' + filePath;
    });
    img.addEventListener('error', function () {
      stats.textContent = 'Failed to load image: /' + filePath;
    });
    stage.appendChild(img);
    container.appendChild(stage);
  }

  function renderMediaPreview(container, filePath, url, kind) {
    const stats = document.createElement('div');
    stats.className = 'preview-stats-bar mono';
    stats.textContent = kind.toUpperCase() + '  \u2022  /' + filePath;
    container.appendChild(stats);

    const stage = document.createElement('div');
    stage.className = 'preview-image-stage';
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    el.src = url;
    el.controls = true;
    el.className = kind === 'video' ? 'preview-video-el' : 'preview-audio-el';
    stage.appendChild(el);
    container.appendChild(stage);
  }

  function openPreviewWindow(rawPath, contentOverride) {
    const cleanPath = sanitizeSitePath(rawPath);
    if (!cleanPath) return;

    const mode = detectPreviewMode(cleanPath);
    const fileUrl = '../' + cleanPath;

    if (mode.kind === 'html' || mode.kind === 'pdf') {
      openDesktopWindow(
        {
          slug: 'preview',
          title: 'Preview: /' + cleanPath,
          url: fileUrl
        },
        'preview:' + cleanPath,
        {
          width: 920,
          height: 620
        }
      );
      return;
    }

    let currentContent = typeof contentOverride === 'string' ? contentOverride : null;
    let bodyWell = null;
    let toolbarActions = null;
    let metaEl = null;

    const renderProcessed = function (text) {
      if (!bodyWell) return;
      bodyWell.textContent = '';
      if (toolbarActions) toolbarActions.textContent = '';
      if (metaEl) {
        const suffix = typeof text === 'string' ? ' (' + formatBytes(new TextEncoder().encode(text).length) + ')' : '';
        metaEl.textContent = '/' + cleanPath + ' [' + mode.label + ']' + suffix;
      }

      if (mode.kind === 'image') {
        renderImagePreview(bodyWell, cleanPath, fileUrl, Boolean(mode.isSvg));
        return;
      }
      if (mode.kind === 'audio' || mode.kind === 'video') {
        renderMediaPreview(bodyWell, cleanPath, fileUrl, mode.kind);
        return;
      }
      if (typeof text !== 'string') {
        const loading = document.createElement('div');
        loading.className = 'preview-stats-bar mono';
        loading.textContent = 'Loading preview for /' + cleanPath + '...';
        bodyWell.appendChild(loading);
        fetch(fileUrl, { cache: 'no-store' })
          .then(function (resp) {
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            return resp.text();
          })
          .then(function (fetchedText) {
            currentContent = fetchedText;
            renderProcessed(fetchedText);
          })
          .catch(function (err) {
            bodyWell.textContent = '';
            bodyWell.appendChild(
              makePreviewErrorBanner('Unable to load /' + cleanPath + ': ' + (err && err.message ? err.message : 'Fetch error'))
            );
          });
        return;
      }

      switch (mode.kind) {
        case 'md':
          renderMarkdownPreview(bodyWell, text, cleanPath);
          break;
        case 'json':
          renderJsonPreview(bodyWell, text, toolbarActions);
          break;
        case 'xml':
          renderXmlPreview(bodyWell, text, toolbarActions);
          break;
        case 'csv':
          renderCsvPreview(bodyWell, text, mode.delimiter);
          break;
        case 'css':
          renderCssPreview(bodyWell, text);
          break;
        case 'code':
          renderCodeOutlinePreview(bodyWell, text, detectCodeLanguage(cleanPath));
          break;
        default:
          renderPlainTextPreview(bodyWell, text, cleanPath);
          break;
      }
    };

    openDesktopWindow(
      {
        slug: 'preview',
        title: 'Preview: /' + cleanPath,
        url: fileUrl
      },
      'preview:' + cleanPath,
      {
        width: 920,
        height: 620,
        onReopen: function (nextOpts) {
          if (nextOpts && typeof nextOpts.nextContent === 'string') {
            currentContent = nextOpts.nextContent;
            renderProcessed(currentContent);
          }
        },
        nextContent: currentContent,
        buildBody: function (body) {
          const toolbar = document.createElement('div');
          toolbar.className = 'preview-win-toolbar';

          metaEl = document.createElement('span');
          metaEl.className = 'preview-win-meta mono';

          toolbarActions = document.createElement('div');
          toolbarActions.className = 'preview-win-actions';

          toolbar.appendChild(metaEl);
          toolbar.appendChild(toolbarActions);

          bodyWell = document.createElement('div');
          bodyWell.className = 'preview-win-well';

          body.appendChild(toolbar);
          body.appendChild(bodyWell);
          renderProcessed(currentContent);
        }
      }
    );
  }

  function detectCodeLanguage(filePath) {
    const clean = (filePath || '').toLowerCase();
    const base = clean.split('/').pop() || '';
    if (base === '.gitignore') return { id: 'gitignore', label: 'GITIGNORE' };
    if (/\.js$/i.test(base)) return { id: 'js', label: 'JS' };
    if (/\.html?$/i.test(base)) return { id: 'html', label: 'HTML' };
    if (/\.xml$/i.test(base)) return { id: 'xml', label: 'XML' };
    if (/\.svg$/i.test(base)) return { id: 'svg', label: 'SVG' };
    if (/\.css$/i.test(base)) return { id: 'css', label: 'CSS' };
    if (/\.json$/i.test(base)) return { id: 'json', label: 'JSON' };
    if (/\.py$/i.test(base)) return { id: 'py', label: 'PYTHON' };
    if (/\.md$/i.test(base)) return { id: 'md', label: 'MARKDOWN' };
    return { id: 'plain', label: 'TEXT' };
  }

  function appendCodeToken(parent, text, tokClass) {
    if (!text) return;
    if (!tokClass) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    const span = document.createElement('span');
    span.className = tokClass;
    span.textContent = text;
    parent.appendChild(span);
  }

  const JS_KEYWORDS = new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
    'default', 'delete', 'do', 'else', 'export', 'extends', 'finally', 'for', 'from',
    'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'of', 'return',
    'static', 'super', 'switch', 'this', 'throw', 'try', 'typeof', 'var', 'void',
    'while', 'with', 'yield'
  ]);
  const JS_BOOLEANS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
  const PY_KEYWORDS = new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
    'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if',
    'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise',
    'return', 'try', 'while', 'with', 'yield'
  ]);
  const PY_BOOLEANS = new Set(['True', 'False', 'None']);

  function scanQuotedToken(line, start) {
    const q = line[start];
    let i = start + 1;
    while (i < line.length) {
      if (line[i] === '\\' && i + 1 < line.length) {
        i += 2;
      } else if (line[i] === q) {
        i += 1;
        break;
      } else {
        i += 1;
      }
    }
    return i;
  }

  function highlightCStyleLine(parent, line, langId, state) {
    let i = 0;
    const isCss = langId === 'css';
    while (i < line.length) {
      if (state.inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-comment');
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 2), 'tok-comment');
        state.inBlockComment = false;
        i = end + 2;
        continue;
      }

      if (line[i] === '/' && line[i + 1] === '*') {
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-comment');
          state.inBlockComment = true;
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 2), 'tok-comment');
        i = end + 2;
        continue;
      }

      if (!isCss && line[i] === '/' && line[i + 1] === '/') {
        appendCodeToken(parent, line.slice(i), 'tok-comment');
        return;
      }

      if (line[i] === '"' || line[i] === "'" || (!isCss && line[i] === '`')) {
        const end = scanQuotedToken(line, i);
        appendCodeToken(parent, line.slice(i, end), 'tok-string');
        i = end;
        continue;
      }

      if (isCss && line[i] === '@' && /[A-Za-z-]/.test(line[i + 1] || '')) {
        const m = line.slice(i).match(/^@[A-Za-z0-9_-]+/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-keyword');
          i += m[0].length;
          continue;
        }
      }

      if (isCss && line[i] === '#' && /[0-9a-fA-F]{3,8}\b/.test(line.slice(i + 1))) {
        const m = line.slice(i).match(/^#[0-9a-fA-F]{3,8}\b/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-number');
          i += m[0].length;
          continue;
        }
      }

      if (/[0-9]/.test(line[i])) {
        const numRe = isCss
          ? /^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:px|rem|em|vh|vw|dvh|dvw|%|s|ms|deg|fr)?)/
          : /^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)/;
        const m = line.slice(i).match(numRe);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-number');
          i += m[0].length;
          continue;
        }
      }

      if (isCss && line[i] === '!' && /^!important\b/.test(line.slice(i))) {
        appendCodeToken(parent, '!important', 'tok-keyword');
        i += 10;
        continue;
      }

      if (/[A-Za-z_$]/.test(line[i]) || (isCss && line[i] === '-' && line[i + 1] === '-')) {
        const idRe = isCss ? /^(?:--[A-Za-z0-9_-]+|[A-Za-z_$-][A-Za-z0-9_-]*)/ : /^[A-Za-z_$][A-Za-z0-9_$]*/;
        const m = line.slice(i).match(idRe);
        if (m) {
          const word = m[0];
          const after = line.slice(i + word.length);
          let cls = null;
          if (isCss) {
            if (word.startsWith('--')) cls = 'tok-attr';
            else if (/^\s*:/.test(after)) cls = 'tok-attr';
            else if (/^\s*\(/.test(after)) cls = 'tok-fn';
          } else {
            if (JS_KEYWORDS.has(word)) cls = 'tok-keyword';
            else if (JS_BOOLEANS.has(word)) cls = 'tok-bool';
            else if (/^\s*\(/.test(after)) cls = 'tok-fn';
          }
          appendCodeToken(parent, word, cls);
          i += word.length;
          continue;
        }
      }

      appendCodeToken(parent, line[i], null);
      i += 1;
    }
  }

  function highlightPythonLine(parent, line, state) {
    let i = 0;
    while (i < line.length) {
      if (state.pyQuote) {
        const end = line.indexOf(state.pyQuote, i);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-string');
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 3), 'tok-string');
        state.pyQuote = null;
        i = end + 3;
        continue;
      }

      if (line[i] === '#') {
        appendCodeToken(parent, line.slice(i), 'tok-comment');
        return;
      }

      if (line.slice(i, i + 3) === '"""' || line.slice(i, i + 3) === "'''") {
        const triple = line.slice(i, i + 3);
        const end = line.indexOf(triple, i + 3);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-string');
          state.pyQuote = triple;
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 3), 'tok-string');
        i = end + 3;
        continue;
      }

      if (line[i] === '"' || line[i] === "'") {
        const end = scanQuotedToken(line, i);
        appendCodeToken(parent, line.slice(i, end), 'tok-string');
        i = end;
        continue;
      }

      if (line[i] === '@' && /[A-Za-z_]/.test(line[i + 1] || '')) {
        const m = line.slice(i).match(/^@[A-Za-z_][A-Za-z0-9_.]*/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-fn');
          i += m[0].length;
          continue;
        }
      }

      if (/[0-9]/.test(line[i])) {
        const m = line.slice(i).match(/^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-number');
          i += m[0].length;
          continue;
        }
      }

      if (/[A-Za-z_]/.test(line[i])) {
        const m = line.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
        if (m) {
          const word = m[0];
          const after = line.slice(i + word.length);
          let cls = null;
          if (PY_KEYWORDS.has(word)) cls = 'tok-keyword';
          else if (PY_BOOLEANS.has(word)) cls = 'tok-bool';
          else if (/^\s*\(/.test(after)) cls = 'tok-fn';
          appendCodeToken(parent, word, cls);
          i += word.length;
          continue;
        }
      }

      appendCodeToken(parent, line[i], null);
      i += 1;
    }
  }

  function highlightMarkupLine(parent, line, state) {
    let i = 0;
    while (i < line.length) {
      if (state.inHtmlComment) {
        const end = line.indexOf('-->', i);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-comment');
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 3), 'tok-comment');
        state.inHtmlComment = false;
        i = end + 3;
        continue;
      }

      if (line.slice(i, i + 4) === '<!--') {
        const end = line.indexOf('-->', i + 4);
        if (end === -1) {
          appendCodeToken(parent, line.slice(i), 'tok-comment');
          state.inHtmlComment = true;
          return;
        }
        appendCodeToken(parent, line.slice(i, end + 3), 'tok-comment');
        i = end + 3;
        continue;
      }

      if (line[i] === '<') {
        const tagClose = line.indexOf('>', i + 1);
        const slice = tagClose === -1 ? line.slice(i) : line.slice(i, tagClose + 1);
        if (/^<![A-Za-z]/.test(slice)) {
          appendCodeToken(parent, slice, 'tok-keyword');
          i += slice.length;
          continue;
        }
        const m = slice.match(/^<\/?[A-Za-z0-9:_-]+/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-tag');
          let j = m[0].length;
          while (j < slice.length) {
            if (slice[j] === '"' || slice[j] === "'") {
              const endQ = scanQuotedToken(slice, j);
              appendCodeToken(parent, slice.slice(j, endQ), 'tok-string');
              j = endQ;
            } else if (/[A-Za-z_:]/.test(slice[j])) {
              const am = slice.slice(j).match(/^[A-Za-z_:][A-Za-z0-9_.:-]*/);
              if (am) {
                appendCodeToken(parent, am[0], 'tok-attr');
                j += am[0].length;
              } else {
                appendCodeToken(parent, slice[j], null);
                j += 1;
              }
            } else if (slice.slice(j) === '/>' || slice.slice(j) === '>') {
              appendCodeToken(parent, slice.slice(j), 'tok-tag');
              j = slice.length;
            } else {
              appendCodeToken(parent, slice[j], null);
              j += 1;
            }
          }
          i += slice.length;
          continue;
        }
      }

      const nextLt = line.indexOf('<', i + 1);
      if (nextLt === -1) {
        appendCodeToken(parent, line.slice(i), null);
        return;
      }
      appendCodeToken(parent, line.slice(i, nextLt), null);
      i = nextLt;
    }
  }

  function highlightJsonLine(parent, line) {
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"') {
        const end = scanQuotedToken(line, i);
        const after = line.slice(end);
        const cls = /^\s*:/.test(after) ? 'tok-attr' : 'tok-string';
        appendCodeToken(parent, line.slice(i, end), cls);
        i = end;
        continue;
      }
      if (/^-?\d/.test(line.slice(i))) {
        const m = line.slice(i).match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-number');
          i += m[0].length;
          continue;
        }
      }
      if (/^(?:true|false|null)\b/.test(line.slice(i))) {
        const m = line.slice(i).match(/^(?:true|false|null)\b/);
        appendCodeToken(parent, m[0], 'tok-bool');
        i += m[0].length;
        continue;
      }
      appendCodeToken(parent, line[i], null);
      i += 1;
    }
  }

  function highlightMarkdownLine(parent, line, state) {
    if (/^\s*```/.test(line)) {
      state.inMdFence = !state.inMdFence;
      appendCodeToken(parent, line, 'tok-keyword');
      return;
    }
    if (state.inMdFence) {
      appendCodeToken(parent, line, 'tok-string');
      return;
    }
    if (/^\s{0,3}#{1,6}\s/.test(line)) {
      appendCodeToken(parent, line, 'tok-tag');
      return;
    }
    if (/^\s*>/.test(line)) {
      appendCodeToken(parent, line, 'tok-comment');
      return;
    }
    let i = 0;
    while (i < line.length) {
      if (line[i] === '`') {
        const end = line.indexOf('`', i + 1);
        if (end !== -1) {
          appendCodeToken(parent, line.slice(i, end + 1), 'tok-string');
          i = end + 1;
          continue;
        }
      }
      if (line.slice(i, i + 2) === '**') {
        const end = line.indexOf('**', i + 2);
        if (end !== -1) {
          appendCodeToken(parent, line.slice(i, end + 2), 'tok-keyword');
          i = end + 2;
          continue;
        }
      }
      if (line[i] === '[') {
        const m = line.slice(i).match(/^\[[^\]]+\]\([^)]+\)/);
        if (m) {
          appendCodeToken(parent, m[0], 'tok-attr');
          i += m[0].length;
          continue;
        }
      }
      appendCodeToken(parent, line[i], null);
      i += 1;
    }
  }

  function highlightCodeLine(parent, line, langId, state) {
    switch (langId) {
      case 'js':
      case 'css':
        highlightCStyleLine(parent, line, langId, state);
        break;
      case 'py':
        highlightPythonLine(parent, line, state);
        break;
      case 'html':
      case 'xml':
      case 'svg':
        highlightMarkupLine(parent, line, state);
        break;
      case 'json':
        highlightJsonLine(parent, line);
        break;
      case 'md':
        highlightMarkdownLine(parent, line, state);
        break;
      case 'gitignore':
        if (/^\s*#/.test(line)) {
          appendCodeToken(parent, line, 'tok-comment');
        } else if (line.trim()) {
          appendCodeToken(parent, line, 'tok-attr');
        } else {
          appendCodeToken(parent, line, null);
        }
        break;
      default:
        appendCodeToken(parent, line, null);
        break;
    }
  }

  const CODE_MINIMAP_COLORS = {
    'tok-comment': '#8b949e',
    'tok-keyword': '#ff7b72',
    'tok-string': '#a5d6ff',
    'tok-number': '#79c0ff',
    'tok-bool': '#79c0ff',
    'tok-tag': '#7ee787',
    'tok-attr': '#79c0ff',
    'tok-fn': '#d2a8ff'
  };
  const CODE_MINIMAP_DEFAULT_COLOR = '#c9d1d9';
  const CODE_MINIMAP_BG = '#0b0e14';
  const CODE_MINIMAP_PAD_Y = 6;
  const CODE_MINIMAP_PAD_X = 6;

  function extractMinimapLineRuns(codeSpan) {
    const runs = [];
    let col = 0;
    const nodes = codeSpan.childNodes;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const raw = node.textContent || '';
      if (!raw) continue;
      const expanded = raw.indexOf('\t') !== -1 ? raw.replace(/\t/g, '  ') : raw;
      const cls = node.nodeType === 1 ? node.className : '';
      const color = (cls && CODE_MINIMAP_COLORS[cls]) || CODE_MINIMAP_DEFAULT_COLOR;
      const isHeading = cls === 'tok-tag';
      // Skip leading/trailing whitespace so ink blocks align cleanly with visible code
      let j = 0;
      while (j < expanded.length) {
        while (j < expanded.length && expanded[j] === ' ') {
          j += 1;
          col += 1;
        }
        const start = col;
        let len = 0;
        while (j < expanded.length && expanded[j] !== ' ') {
          j += 1;
          len += 1;
          col += 1;
        }
        if (len > 0) {
          runs.push([start, len, color, isHeading]);
        }
      }
    }
    return { runs: runs, cols: col };
  }

  function openCodeWindow(rawPath, initialContent) {
    const cleanPath = sanitizeSitePath(rawPath);
    if (!cleanPath) return;

    const lang = detectCodeLanguage(cleanPath);
    let currentText = typeof initialContent === 'string' ? initialContent : '';
    let metaEl = null;
    let scrollerEl = null;
    let preEl = null;
    let minimapEl = null;
    let minimapCanvas = null;
    let minimapViewport = null;
    let minimapLines = [];
    let minimapMaxCols = 80;
    let mapMetrics = { padTop: CODE_MINIMAP_PAD_Y, contentH: 1, vpH: 18 };
    let resizeObserver = null;
    let isDraggingMinimap = false;

    const updateMinimapViewport = function () {
      if (!scrollerEl || !minimapEl || !minimapViewport) return;
      const scrollHeight = scrollerEl.scrollHeight;
      const clientHeight = scrollerEl.clientHeight;
      const scrollTop = scrollerEl.scrollTop;
      const maxScroll = Math.max(0, scrollHeight - clientHeight);
      const contentH = mapMetrics.contentH;
      const padTop = mapMetrics.padTop;

      if (maxScroll <= 0) {
        minimapEl.dataset.scrollable = '0';
        mapMetrics.vpH = contentH;
        minimapViewport.style.top = padTop + 'px';
        minimapViewport.style.height = Math.max(12, contentH) + 'px';
        minimapEl.setAttribute('aria-valuenow', '0');
        return;
      }

      minimapEl.dataset.scrollable = '1';
      const visibleRatio = clientHeight / scrollHeight;
      const vpH = Math.min(contentH, Math.max(18, contentH * visibleRatio));
      const frac = Math.max(0, Math.min(1, scrollTop / maxScroll));
      const vpTop = padTop + frac * Math.max(0, contentH - vpH);
      mapMetrics.vpH = vpH;
      minimapViewport.style.top = vpTop + 'px';
      minimapViewport.style.height = vpH + 'px';
      minimapEl.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
    };

    const drawMinimap = function () {
      if (!minimapEl || !minimapCanvas) return;
      if (resizeObserver && !minimapEl.isConnected) {
        resizeObserver.disconnect();
        resizeObserver = null;
        return;
      }
      const mapW = minimapEl.clientWidth;
      const mapH = minimapEl.clientHeight;
      if (mapW <= 0 || mapH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(mapW * dpr);
      const targetH = Math.round(mapH * dpr);
      if (minimapCanvas.width !== targetW || minimapCanvas.height !== targetH) {
        minimapCanvas.width = targetW;
        minimapCanvas.height = targetH;
      }
      const ctx = minimapCanvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = CODE_MINIMAP_BG;
      ctx.fillRect(0, 0, mapW, mapH);

      const totalLines = Math.max(1, minimapLines.length);
      const availH = Math.max(1, mapH - CODE_MINIMAP_PAD_Y * 2);
      const lineStep = Math.min(3.5, availH / totalLines);
      const barH = Math.max(0.9, lineStep * 0.68);
      const contentH = Math.min(availH, totalLines * lineStep);
      const availW = Math.max(1, mapW - CODE_MINIMAP_PAD_X * 2);
      const colScale = availW / Math.max(80, Math.min(minimapMaxCols, 140));

      mapMetrics.padTop = CODE_MINIMAP_PAD_Y;
      mapMetrics.contentH = Math.max(1, contentH);

      for (let i = 0; i < minimapLines.length; i++) {
        const runs = minimapLines[i];
        if (!runs || runs.length === 0) continue;
        const y = CODE_MINIMAP_PAD_Y + i * lineStep;
        if (y > mapH - CODE_MINIMAP_PAD_Y) break;
        for (let r = 0; r < runs.length; r++) {
          const run = runs[r];
          const x = CODE_MINIMAP_PAD_X + run[0] * colScale;
          if (x >= mapW - CODE_MINIMAP_PAD_X) break;
          const w = Math.max(1.2, Math.min(run[1] * colScale, mapW - CODE_MINIMAP_PAD_X - x));
          const isHeading = run[3];
          ctx.fillStyle = run[2];
          ctx.globalAlpha = isHeading ? 0.95 : 0.78;
          ctx.fillRect(x, y, w, isHeading ? Math.min(lineStep, barH * 1.25) : barH);
        }
      }
      ctx.globalAlpha = 1;
      updateMinimapViewport();
    };

    const scrollToMinimapY = function (clientY) {
      if (!scrollerEl || !minimapEl) return;
      const maxScroll = Math.max(0, scrollerEl.scrollHeight - scrollerEl.clientHeight);
      if (maxScroll <= 0) return;
      const rect = minimapEl.getBoundingClientRect();
      const y = clientY - rect.top;
      const travel = Math.max(1, mapMetrics.contentH - mapMetrics.vpH);
      const frac = Math.max(0, Math.min(1, (y - mapMetrics.vpH / 2 - mapMetrics.padTop) / travel));
      scrollerEl.scrollTop = frac * maxScroll;
    };

    const renderLines = function (text) {
      currentText = typeof text === 'string' ? text : '';
      const lines = currentText.split(/\r?\n/);
      if (metaEl) {
        const bytes = new TextEncoder().encode(currentText).length;
        metaEl.textContent =
          '/' + cleanPath + ' [' + lang.label + '] \u2014 ' + lines.length + ' lines (' + formatBytes(bytes) + ')';
      }
      if (!preEl) return;
      preEl.textContent = '';
      minimapLines = new Array(lines.length);
      let maxCols = 80;
      const frag = document.createDocumentFragment();
      const hlState = { inBlockComment: false, inHtmlComment: false, pyQuote: null, inMdFence: false };
      for (let i = 0; i < lines.length; i++) {
        const row = document.createElement('div');
        row.className = 'code-win-line';
        const ln = document.createElement('span');
        ln.className = 'code-win-ln';
        ln.textContent = String(i + 1);
        const codeSpan = document.createElement('span');
        codeSpan.className = 'code-win-text';
        highlightCodeLine(codeSpan, lines[i], lang.id, hlState);
        const extracted = extractMinimapLineRuns(codeSpan);
        minimapLines[i] = extracted.runs;
        if (extracted.cols > maxCols) maxCols = extracted.cols;
        row.appendChild(ln);
        row.appendChild(codeSpan);
        frag.appendChild(row);
      }
      minimapMaxCols = maxCols;
      preEl.appendChild(frag);
      window.requestAnimationFrame(drawMinimap);
    };

    openDesktopWindow(
      {
        slug: 'code',
        title: 'Code: /' + cleanPath,
        url: '../' + cleanPath
      },
      'code:' + cleanPath,
      {
        width: 820,
        height: 560,
        hideOpenTab: true,
        onReopen: function (nextOpts) {
          if (nextOpts && typeof nextOpts.nextContent === 'string') {
            renderLines(nextOpts.nextContent);
          }
        },
        nextContent: currentText,
        buildBody: function (body) {
          const toolbar = document.createElement('div');
          toolbar.className = 'code-win-toolbar';

          metaEl = document.createElement('span');
          metaEl.className = 'code-win-meta mono';

          const actions = document.createElement('div');
          actions.className = 'code-win-actions';

          const copyBtn = document.createElement('button');
          copyBtn.type = 'button';
          copyBtn.className = 'retro-btn retro-btn-sm';
          copyBtn.textContent = 'Copy';
          copyBtn.addEventListener('click', function () {
            copyTextToClipboard(currentText, copyBtn);
          });
          actions.appendChild(copyBtn);

          const previewBtn = document.createElement('button');
          previewBtn.type = 'button';
          previewBtn.className = 'retro-btn retro-btn-sm retro-btn-primary';
          previewBtn.textContent = 'Preview';
          previewBtn.addEventListener('click', function () {
            openPreviewWindow(cleanPath, currentText);
          });
          actions.appendChild(previewBtn);

          toolbar.appendChild(metaEl);
          toolbar.appendChild(actions);

          const well = document.createElement('div');
          well.className = 'code-win-well';

          scrollerEl = document.createElement('div');
          scrollerEl.className = 'code-win-scroller';
          preEl = document.createElement('pre');
          preEl.className = 'code-win-pre';
          scrollerEl.appendChild(preEl);

          minimapEl = document.createElement('div');
          minimapEl.className = 'code-win-minimap';
          minimapEl.setAttribute('role', 'scrollbar');
          minimapEl.setAttribute('aria-orientation', 'vertical');
          minimapEl.setAttribute('aria-valuemin', '0');
          minimapEl.setAttribute('aria-valuemax', '100');
          minimapEl.setAttribute('aria-valuenow', '0');
          minimapEl.setAttribute('aria-label', 'File minimap');
          minimapEl.title = 'Click or drag to scroll';

          minimapCanvas = document.createElement('canvas');
          minimapCanvas.className = 'code-win-minimap-canvas';
          minimapCanvas.setAttribute('aria-hidden', 'true');

          minimapViewport = document.createElement('div');
          minimapViewport.className = 'code-win-minimap-viewport';

          minimapEl.appendChild(minimapCanvas);
          minimapEl.appendChild(minimapViewport);

          scrollerEl.addEventListener('scroll', updateMinimapViewport, { passive: true });

          minimapEl.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            e.preventDefault();
            isDraggingMinimap = true;
            minimapEl.classList.add('is-dragging');
            try {
              minimapEl.setPointerCapture(e.pointerId);
            } catch (_) {
              // ignore
            }
            scrollToMinimapY(e.clientY);
          });

          minimapEl.addEventListener('pointermove', function (e) {
            if (!isDraggingMinimap) return;
            scrollToMinimapY(e.clientY);
          });

          const endDrag = function (e) {
            if (!isDraggingMinimap) return;
            isDraggingMinimap = false;
            minimapEl.classList.remove('is-dragging');
            try {
              if (e && typeof e.pointerId === 'number') {
                minimapEl.releasePointerCapture(e.pointerId);
              }
            } catch (_) {
              // ignore
            }
          };
          minimapEl.addEventListener('pointerup', endDrag);
          minimapEl.addEventListener('pointercancel', endDrag);

          minimapEl.addEventListener(
            'wheel',
            function (e) {
              if (!scrollerEl) return;
              scrollerEl.scrollTop += e.deltaY;
              e.preventDefault();
            },
            { passive: false }
          );

          well.appendChild(scrollerEl);
          well.appendChild(minimapEl);

          body.appendChild(toolbar);
          body.appendChild(well);
          renderLines(currentText);

          if (typeof ResizeObserver === 'function') {
            resizeObserver = new ResizeObserver(function () {
              drawMinimap();
            });
            resizeObserver.observe(well);
            resizeObserver.observe(scrollerEl);
          }
        }
      }
    );
  }

  const FILES_TREE_CACHE_KEY = 'carnsi_files_tree_v1';
  const FILES_SHELL_CACHE_KEY = 'carnsi_shell_tree_v1';
  const FILES_TREE_CACHE_TTL_MS = 5 * 60 * 1000;
  const FILES_BINARY_EXT_RE = /\.(png|jpe?g|gif|webp|ico|bmp|avif|woff2?|ttf|eot|wasm|iso|img|bin|dsk|zip|pdf|db|mp3|wav|ogg|m4a|flac|mp4|webm|mov)$/i;
  const FILES_HTML_EXT_RE = /\.html?$/i;
  const FILES_IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|ico|bmp|avif|svg)$/i;
  const FILES_CODE_EXT_RE = /\.(js|mjs|cjs|ts|tsx|jsx|css|json|xml|py|sh|ya?ml|toml|ini|md|markdown|txt)$/i;
  const FILES_AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i;
  const FILES_APP_EXT_RE = /\.app$/i;
  const FILES_FALLBACK_PATHS = [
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
    'portfolio/index.html',
    'portfolio/llms.txt',
    'portfolio/sitemap.xml',
    'portfolio/css/print.css',
    'portfolio/css/style.css',
    'portfolio/js/main.js',
    'portfolio/assets/check-icon.svg',
    'portfolio/assets/copy-icon.svg',
    'portfolio/assets/pdf-icon.svg',
    'start-up/index.html',
    'start-up/start-up.css',
    'start-up/start-up.js',
    'apps/index.html',
    'apps/apps.css',
    'apps/apps.js',
    'apps/ui-extras.js',
    'apps/llms.txt',
    'apps/sitemap.xml',
    'apps/system/browser/coi-serviceworker.js',
    'apps/system/browser/index.html',
    'apps/system/shell/index.html',
    'apps/system/shell/shell.css',
    'apps/system/shell/shell.js',
    'apps/amazon-returns/index.html',
    'apps/amazon-returns/llms.txt',
    'apps/amazon-returns/sitemap.xml',
    'apps/calendar/calendar.css',
    'apps/calendar/calendar-data.js',
    'apps/calendar/calendar-day.js',
    'apps/calendar/index.html',
    'apps/dashboard-design/index.html',
    'apps/dashboard-design/llms.txt',
    'apps/dashboard-design/sitemap.xml',
    'apps/general-design/index.html',
    'apps/general-design/llms.txt',
    'apps/general-design/sitemap.xml',
    'apps/icon-design/index.html',
    'apps/icon-design/llms.txt',
    'apps/icon-design/sitemap.xml',
    'apps/ai-cost-calculator/app.js',
    'apps/ai-cost-calculator/convert.js',
    'apps/ai-cost-calculator/estimate.js',
    'apps/ai-cost-calculator/export.js',
    'apps/ai-cost-calculator/fx-data.js',
    'apps/ai-cost-calculator/index.html',
    'apps/ai-cost-calculator/llms.txt',
    'apps/ai-cost-calculator/pricing-data.js',
    'apps/ai-cost-calculator/pricing.js',
    'apps/ai-cost-calculator/scenarios.js',
    'apps/ai-cost-calculator/sitemap.xml',
    'apps/ai-cost-calculator/style.css',
    'apps/ai-cost-calculator/tutorial.json',
    'apps/har-analyzer/analyze.js',
    'apps/har-analyzer/app.js',
    'apps/har-analyzer/export.js',
    'apps/har-analyzer/har-parse.js',
    'apps/har-analyzer/index.html',
    'apps/har-analyzer/llms.txt',
    'apps/har-analyzer/sanitize.js',
    'apps/har-analyzer/sitemap.xml',
    'apps/har-analyzer/style.css',
    'apps/pinball/index.html',
    'apps/pinball/llms.txt',
    'apps/pinball/sitemap.xml',
    'apps/rc-travel/index.html',
    'apps/rc-travel/llms.txt',
    'apps/rc-travel/sitemap.xml',
    'apps/rc-typing/index.html',
    'apps/rc-typing/llms.txt',
    'apps/rc-typing/sitemap.xml',
    'apps/solitaire/index.html',
    'apps/solitaire/llms.txt',
    'apps/solitaire/sitemap.xml',
    'apps/to-do-list/index.html',
    'apps/to-do-list/llms.txt',
    'apps/to-do-list/sitemap.xml',
    'apps/website-design/index.html',
    'apps/website-design/llms.txt',
    'apps/website-design/sitemap.xml'
  ];

  function createFilesItemIconSvg(name, isDir, size) {
    const px = size || 32;
    const svg = createSvgEl('svg', {
      viewBox: '0 0 16 16',
      width: px,
      height: px,
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true'
    });

    if (isDir) {
      svg.appendChild(createSvgEl('rect', { x: 1, y: 3, width: 6, height: 2, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 4, width: 4, height: 2, fill: '#e6b84c' }));
      svg.appendChild(createSvgEl('rect', { x: 1, y: 5, width: 14, height: 9, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 12, height: 7, fill: '#f2cf66' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 6, width: 12, height: 1, fill: '#fff0b3' }));
      svg.appendChild(createSvgEl('rect', { x: 2, y: 12, width: 12, height: 1, fill: '#c9972c' }));
      return svg;
    }

    // Base document outline
    svg.appendChild(createSvgEl('rect', { x: 2, y: 1, width: 10, height: 14, fill: 'var(--d-text)' }));
    svg.appendChild(createSvgEl('rect', { x: 11, y: 2, width: 2, height: 13, fill: 'var(--d-text)' }));
    svg.appendChild(createSvgEl('rect', { x: 12, y: 3, width: 2, height: 12, fill: 'var(--d-text)' }));
    svg.appendChild(createSvgEl('rect', { x: 3, y: 2, width: 8, height: 12, fill: 'var(--d-surface)' }));
    svg.appendChild(createSvgEl('rect', { x: 11, y: 4, width: 2, height: 10, fill: 'var(--d-surface)' }));
    svg.appendChild(createSvgEl('rect', { x: 10, y: 2, width: 1, height: 2, fill: 'var(--d-border)' }));
    svg.appendChild(createSvgEl('rect', { x: 10, y: 4, width: 3, height: 1, fill: 'var(--d-border)' }));

    if (FILES_HTML_EXT_RE.test(name)) {
      svg.appendChild(createSvgEl('rect', { x: 4, y: 7, width: 8, height: 5, fill: 'var(--d-accent)' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 1, height: 1, fill: '#ffffff' }));
      svg.appendChild(createSvgEl('rect', { x: 6, y: 9, width: 1, height: 1, fill: '#ffffff' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 10, width: 1, height: 1, fill: '#ffffff' }));
      svg.appendChild(createSvgEl('rect', { x: 10, y: 8, width: 1, height: 1, fill: '#ffffff' }));
      svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 1, height: 1, fill: '#ffffff' }));
      svg.appendChild(createSvgEl('rect', { x: 10, y: 10, width: 1, height: 1, fill: '#ffffff' }));
    } else if (FILES_IMAGE_EXT_RE.test(name)) {
      svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 8, height: 6, fill: '#8ecae6' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 7, width: 2, height: 2, fill: '#ffd166' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 3, height: 2, fill: '#2a9d8f' }));
      svg.appendChild(createSvgEl('rect', { x: 7, y: 9, width: 5, height: 3, fill: '#264653' }));
    } else if (FILES_AUDIO_EXT_RE.test(name)) {
      svg.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 5, height: 1, fill: 'var(--d-accent)' }));
      svg.appendChild(createSvgEl('rect', { x: 6, y: 7, width: 1, height: 4, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 10, y: 7, width: 1, height: 3, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 3, height: 2, fill: 'var(--d-accent)' }));
      svg.appendChild(createSvgEl('rect', { x: 8, y: 9, width: 3, height: 2, fill: 'var(--d-accent2)' }));
    } else if (FILES_APP_EXT_RE.test(name)) {
      svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 8, height: 6, fill: 'var(--d-surface2)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 8, height: 2, fill: 'var(--d-accent)' }));
      svg.appendChild(createSvgEl('rect', { x: 6, y: 9, width: 2, height: 2, fill: 'var(--d-accent2)' }));
      svg.appendChild(createSvgEl('rect', { x: 9, y: 9, width: 2, height: 2, fill: 'var(--d-text)' }));
    } else if (FILES_CODE_EXT_RE.test(name)) {
      svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 5, height: 1, fill: 'var(--d-accent)' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 8, width: 6, height: 1, fill: 'var(--d-accent2)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 7, height: 1, fill: 'var(--d-text)' }));
      svg.appendChild(createSvgEl('rect', { x: 5, y: 12, width: 4, height: 1, fill: 'var(--d-muted)' }));
    } else {
      svg.appendChild(createSvgEl('rect', { x: 4, y: 6, width: 6, height: 1, fill: 'var(--d-muted)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 8, width: 7, height: 1, fill: 'var(--d-muted)' }));
      svg.appendChild(createSvgEl('rect', { x: 4, y: 10, width: 5, height: 1, fill: 'var(--d-muted)' }));
    }

    return svg;
  }

  function buildFilesTreeIndex(items) {
    const dirs = new Map();
    const files = new Map();
    dirs.set('/', new Set());

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const rel = typeof item === 'string' ? item : item && item.path;
      if (!rel || typeof rel !== 'string') continue;
      if (typeof item === 'object' && item.type && item.type !== 'blob') continue;
      const clean = rel.replace(/^\/+|\/+$/g, '');
      if (!clean) continue;
      const parts = clean.split('/');

      let parent = '/';
      let invalid = false;
      for (let j = 0; j < parts.length - 1; j++) {
        const seg = parts[j];
        if (!seg || seg === '.' || seg === '..') {
          invalid = true;
          break;
        }
        const dirPath = parent === '/' ? '/' + seg : parent + '/' + seg;
        if (!dirs.has(parent)) dirs.set(parent, new Set());
        dirs.get(parent).add(seg + '/');
        if (!dirs.has(dirPath)) dirs.set(dirPath, new Set());
        parent = dirPath;
      }
      if (invalid) continue;

      const fileName = parts[parts.length - 1];
      if (!fileName || fileName === '.' || fileName === '..') continue;
      const fullPath = '/' + clean;
      if (!dirs.has(parent)) dirs.set(parent, new Set());
      dirs.get(parent).add(fileName);
      files.set(fullPath, {
        path: fullPath,
        relPath: clean,
        name: fileName,
        size: typeof item === 'object' && typeof item.size === 'number' ? item.size : null
      });
    }

    return { dirs: dirs, files: files };
  }

  async function loadFilesRepoTree(bypassCache) {
    if (BLANK_SITE_CFG && Array.isArray(BLANK_SITE_CFG.files)) {
      return {
        items: BLANK_SITE_CFG.files.map(function (p) { return { path: p, type: 'blob', size: 0 }; }),
        branch: 'local',
        source: 'blank-site'
      };
    }
    const repoInfo = getRepoIdentity();
    const readCache = function (key) {
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          parsed.ts &&
          Date.now() - parsed.ts < FILES_TREE_CACHE_TTL_MS &&
          Array.isArray(parsed.tree) &&
          parsed.tree.length > 0
        ) {
          return {
            items: parsed.tree,
            branch: parsed.branch || 'main',
            source: 'github-cache (' + (parsed.branch || 'main') + ')'
          };
        }
      } catch (_err) {
        // Ignore storage errors
      }
      return null;
    };

    if (!bypassCache) {
      const cached = readCache(FILES_TREE_CACHE_KEY) || readCache(FILES_SHELL_CACHE_KEY);
      if (cached) return cached;
    }

    const branches = ['main', 'HEAD', 'website'];
    for (let i = 0; i < branches.length; i++) {
      const branch = branches[i];
      const url =
        'https://api.github.com/repos/' +
        encodeURIComponent(repoInfo.owner) +
        '/' +
        encodeURIComponent(repoInfo.repo) +
        '/git/trees/' +
        encodeURIComponent(branch) +
        '?recursive=1';
      try {
        const resp = await fetch(url, {
          headers: { Accept: 'application/vnd.github+json' },
          cache: bypassCache ? 'no-store' : 'default',
          referrerPolicy: 'no-referrer'
        });
        if (!resp.ok) continue;
        const data = await resp.json();
        if (data && Array.isArray(data.tree) && data.tree.length > 0) {
          const blobs = data.tree
            .filter(function (item) { return item && item.type === 'blob' && typeof item.path === 'string'; })
            .map(function (b) { return { path: b.path, type: 'blob', size: b.size }; });
          try {
            sessionStorage.setItem(
              FILES_TREE_CACHE_KEY,
              JSON.stringify({ ts: Date.now(), branch: branch, tree: blobs })
            );
          } catch (_e) {
            // Ignore quota errors
          }
          return {
            items: blobs,
            branch: branch,
            source: 'github (' + branch + ')'
          };
        }
      } catch (_err) {
        // Fallback below
      }
    }

    return {
      items: FILES_FALLBACK_PATHS,
      branch: 'main',
      source: 'builtin'
    };
  }

  async function fetchRepoFileText(relPath, branch, contentCache) {
    if (contentCache.has(relPath)) return contentCache.get(relPath);

    if (window.location.protocol !== 'file:') {
      try {
        const localResp = await fetch('../' + relPath, { cache: 'no-cache' });
        if (localResp.ok) {
          const text = await localResp.text();
          contentCache.set(relPath, text);
          return text;
        }
      } catch (_err) {
        // Fallback to GitHub API
      }
    }

    const repoInfo = getRepoIdentity();
    const ghUrl =
      'https://api.github.com/repos/' +
      encodeURIComponent(repoInfo.owner) +
      '/' +
      encodeURIComponent(repoInfo.repo) +
      '/contents/' +
      relPath.split('/').map(encodeURIComponent).join('/') +
      '?ref=' +
      encodeURIComponent(branch || 'main');

    const ghResp = await fetch(ghUrl, {
      headers: { Accept: 'application/vnd.github+json' },
      referrerPolicy: 'no-referrer'
    });
    if (!ghResp.ok) {
      throw new Error('Could not read /' + relPath + ' (HTTP ' + ghResp.status + ')');
    }
    const data = await ghResp.json();
    if (!data || typeof data.content !== 'string') {
      throw new Error('Empty response for /' + relPath);
    }
    const rawB64 = data.content.replace(/\s+/g, '');
    const binStr = atob(rawB64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8').decode(bytes);
    contentCache.set(relPath, decoded);
    return decoded;
  }

  function openFilesWindow(pushUpFrom, initialPath) {
    const existingWin = openAppWindows.get('files');
    if (existingWin) {
      openDesktopWindow({ slug: 'files', title: 'Files' }, 'files', { pushUpFrom: pushUpFrom || null });
      if (initialPath && typeof existingWin.navigateToPath === 'function') {
        existingWin.navigateToPath(initialPath);
      }
      return;
    }
    recordAppUse('files');
    const initialIndex = buildFilesTreeIndex(FILES_FALLBACK_PATHS);
    const stateFiles = {
      mode: 'repo', // 'repo' | 'drive' | 'create-drive'
      dirs: initialIndex.dirs,
      files: initialIndex.files,
      cwd: '/',
      history: ['/'],
      historyIdx: 0,
      expanded: new Set(['/']),
      selected: null,
      selectedSet: new Set(),
      filter: '',
      branch: 'main',
      source: 'loading...',
      statusMsg: '',
      contentCache: new Map(),
      drives: [],
      activeDriveId: null,
      driveCwd: '',
      driveFiles: [],
      driveError: '',
      repoDirs: initialIndex.dirs,
      repoFiles: initialIndex.files,
      virtualEntries: new Map(),
      virtualError: '',
      unsubscribeVirtual: null,
      cleanupAuthListeners: null
    };

    const isVirtualPath = function (p) {
      return p === '/data' || (typeof p === 'string' && p.startsWith('/data/'));
    };

    const mergeVirtualIntoTree = function () {
      const nextDirs = new Map();
      stateFiles.repoDirs.forEach(function (set, key) {
        nextDirs.set(key, new Set(set));
      });
      const nextFiles = new Map(stateFiles.repoFiles);

      if (!nextDirs.has('/')) nextDirs.set('/', new Set());
      nextDirs.get('/').add('data/');
      if (!nextDirs.has('/data')) nextDirs.set('/data', new Set());

      stateFiles.virtualEntries.forEach(function (entry) {
        if (!entry || !entry.path) return;
        const p = entry.path;
        if (entry.type === 'dir') {
          if (!nextDirs.has(p)) nextDirs.set(p, new Set());
          if (entry.parent && entry.parent !== '/') {
            if (!nextDirs.has(entry.parent)) nextDirs.set(entry.parent, new Set());
            nextDirs.get(entry.parent).add(entry.name + '/');
          } else if (entry.parent === '/') {
            nextDirs.get('/').add(entry.name + '/');
          }
        } else {
          const parent = entry.parent || '/data';
          if (!nextDirs.has(parent)) nextDirs.set(parent, new Set());
          nextDirs.get(parent).add(entry.name);
          nextFiles.set(p, {
            path: p,
            relPath: p.slice(1),
            name: entry.name,
            size: typeof entry.size === 'number' ? entry.size : 0,
            mimeType: entry.mimeType || 'application/octet-stream',
            isVirtual: true,
            defaultLocked: Boolean(entry.defaultLocked),
            adminLock: entry.adminLock || null
          });
        }
      });

      stateFiles.dirs = nextDirs;
      stateFiles.files = nextFiles;
    };

    const refreshVirtualFiles = async function () {
      if (!window.RCVirtualFiles || typeof window.RCVirtualFiles.listAll !== 'function') {
        mergeVirtualIntoTree();
        return;
      }
      try {
        const list = await window.RCVirtualFiles.listAll();
        const nextMap = new Map();
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].path) {
            nextMap.set(list[i].path, list[i]);
          }
        }
        stateFiles.virtualEntries = nextMap;
      } catch (_err) {
        // Keep existing map on transient error
      }
      mergeVirtualIntoTree();
    };

    mergeVirtualIntoTree();

    let backBtn = null;
    let upBtn = null;
    let breadcrumbEl = null;
    let filterInput = null;
    let newDriveBtn = null;
    let refreshBtn = null;
    let treeEl = null;
    let gridEl = null;
    let marqueeEl = null;
    let suppressDeselectClickUntil = 0;
    let statusLeftEl = null;
    let statusRightEl = null;
    let virtualLockBtn = null;

    const getActiveDrive = function () {
      if (!stateFiles.activeDriveId) return null;
      return stateFiles.drives.find(function (d) { return d.id === stateFiles.activeDriveId; }) || null;
    };

    const refreshDrivesList = async function () {
      if (!window.RCEncryptedDrives || typeof window.RCEncryptedDrives.listDrives !== 'function') {
        stateFiles.drives = [];
        return;
      }
      try {
        stateFiles.drives = await window.RCEncryptedDrives.listDrives();
      } catch (_err) {
        stateFiles.drives = [];
      }
    };

    const refreshActiveDriveFiles = async function () {
      const drv = getActiveDrive();
      if (!drv || !drv.unlocked || !window.RCEncryptedDrives) {
        stateFiles.driveFiles = [];
        return;
      }
      try {
        stateFiles.driveFiles = await window.RCEncryptedDrives.listFiles(drv.id);
      } catch (_err) {
        stateFiles.driveFiles = [];
      }
    };

    const openDriveView = async function (driveId, subPath) {
      await refreshDrivesList();
      stateFiles.mode = 'drive';
      stateFiles.activeDriveId = driveId;
      stateFiles.driveCwd = subPath || '';
      stateFiles.driveError = '';
      stateFiles.selected = null;
      stateFiles.selectedSet = new Set();
      stateFiles.statusMsg = '';
      await refreshActiveDriveFiles();
      syncNavButtons();
      renderBreadcrumbs();
      renderTree();
      renderGrid();
    };

    const downloadBytesAsFile = function (bytes, fileName, mimeType) {
      try {
        const blob = new Blob([bytes], { type: mimeType || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName || 'download';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      } catch (_err) { /* ignore */ }
    };

    const openEncryptedFile = async function (drive, filePath) {
      if (!window.RCEncryptedDrives || !drive || !drive.unlocked) return;
      stateFiles.statusMsg = 'Decrypting ' + filePath + '...';
      updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);
      try {
        const res = await window.RCEncryptedDrives.readFile(drive.id, filePath);
        if (typeof res.text === 'string') {
          openCodeWindow(drive.name + ':/' + res.path, res.text);
          stateFiles.statusMsg = 'Decrypted ' + res.path + ' (opened in Code)';
        } else {
          downloadBytesAsFile(res.bytes, res.name, res.mimeType);
          stateFiles.statusMsg = 'Decrypted and downloaded ' + res.path;
        }
      } catch (err) {
        stateFiles.statusMsg = 'Decrypt failed: ' + (err && err.message ? err.message : String(err));
      }
      updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);
    };

    const setFilesSelection = function (nextSet) {
      stateFiles.selectedSet = nextSet;
      stateFiles.selected = nextSet.size > 0 ? nextSet.values().next().value : null;
      if (!gridEl) return;
      gridEl.querySelectorAll('.files-item').forEach(function (el) {
        el.classList.toggle('is-selected', nextSet.has(el.getAttribute('data-files-path')));
      });
      if (virtualLockBtn) {
        const selMeta = stateFiles.selected ? stateFiles.virtualEntries.get(stateFiles.selected) : null;
        virtualLockBtn.textContent = (selMeta && selMeta.adminLock) ? 'Unlock (Admin)' : 'Lock (Admin)';
      }
    };

    const selectAllFiles = function () {
      if (!gridEl) return;
      const allPaths = new Set();
      gridEl.querySelectorAll('.files-item').forEach(function (el) {
        const p = el.getAttribute('data-files-path');
        if (p) allPaths.add(p);
      });
      setFilesSelection(allPaths);
    };

    const getSortedDirEntries = function (absDir) {
      const set = stateFiles.dirs.get(absDir);
      if (!set) return [];
      const arr = Array.from(set);
      arr.sort(function (a, b) {
        const aDir = a.endsWith('/');
        const bDir = b.endsWith('/');
        if (aDir !== bDir) return aDir ? -1 : 1;
        return a.localeCompare(b, undefined, { sensitivity: 'base' });
      });
      return arr;
    };

    const getSubdirs = function (absDir) {
      return getSortedDirEntries(absDir)
        .filter(function (e) { return e.endsWith('/'); })
        .map(function (e) { return e.slice(0, -1); });
    };

    const expandParents = function (absDir) {
      stateFiles.expanded.add('/');
      if (absDir === '/') return;
      const parts = absDir.split('/').filter(Boolean);
      let cur = '';
      for (let i = 0; i < parts.length; i++) {
        cur += '/' + parts[i];
        stateFiles.expanded.add(cur);
      }
    };

    const updateStatusBar = function (visibleCount) {
      if (stateFiles.mode === 'create-drive') {
        if (statusLeftEl) statusLeftEl.textContent = stateFiles.statusMsg || 'Create an encrypted drive';
        if (statusRightEl) statusRightEl.textContent = 'Vault v4 (ML-KEM-768 + Argon2id + AES-256-GCM)';
        return;
      }
      if (stateFiles.mode === 'drive') {
        const drv = getActiveDrive();
        const label = drv ? drv.name : 'Drive';
        const loc = label + ':/' + stateFiles.driveCwd;
        if (statusLeftEl) {
          statusLeftEl.textContent = stateFiles.statusMsg || (visibleCount + ' item' + (visibleCount === 1 ? '' : 's') + ' in ' + loc);
        }
        if (statusRightEl) {
          statusRightEl.textContent = drv
            ? (drv.unlocked ? 'Unlocked · Encrypted Drive' : 'Locked · Encrypted Drive')
            : 'Encrypted Drive';
        }
        return;
      }
      if (statusLeftEl) {
        if (stateFiles.statusMsg) {
          statusLeftEl.textContent = stateFiles.statusMsg;
        } else {
          statusLeftEl.textContent = visibleCount + ' item' + (visibleCount === 1 ? '' : 's') + ' in ' + stateFiles.cwd;
        }
      }
      if (statusRightEl) {
        const totalDirs = Math.max(0, stateFiles.dirs.size - 1);
        const totalFiles = stateFiles.files.size;
        statusRightEl.textContent = totalDirs + ' folders, ' + totalFiles + ' files | ' + stateFiles.source +
          (!isVirtualPath(stateFiles.cwd) ? ' · Read-only (Locked)' : '');
      }
    };

    const renderBreadcrumbs = function () {
      if (!breadcrumbEl) return;
      breadcrumbEl.textContent = '';

      if (stateFiles.mode === 'create-drive') {
        const label = document.createElement('span');
        label.className = 'files-crumb-btn is-current';
        label.textContent = 'New Encrypted Drive';
        breadcrumbEl.appendChild(label);
        return;
      }

      if (stateFiles.mode === 'drive') {
        const drv = getActiveDrive();
        const rootBtn = document.createElement('button');
        rootBtn.type = 'button';
        rootBtn.className = 'files-crumb-btn' + (!stateFiles.driveCwd ? ' is-current' : '');
        rootBtn.textContent = (drv ? drv.name : 'Drive') + ':/';
        rootBtn.addEventListener('click', function () {
          if (drv) openDriveView(drv.id, '');
        });
        breadcrumbEl.appendChild(rootBtn);

        if (stateFiles.driveCwd) {
          const parts = stateFiles.driveCwd.split('/').filter(Boolean);
          let acc = '';
          for (let i = 0; i < parts.length; i++) {
            const sep = document.createElement('span');
            sep.className = 'files-crumb-sep';
            sep.textContent = '>';
            breadcrumbEl.appendChild(sep);
            acc = acc ? acc + '/' + parts[i] : parts[i];
            const target = acc;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'files-crumb-btn' + (i === parts.length - 1 ? ' is-current' : '');
            btn.textContent = parts[i];
            btn.addEventListener('click', function () {
              if (drv) openDriveView(drv.id, target);
            });
            breadcrumbEl.appendChild(btn);
          }
        }
        return;
      }

      const rootBtn = document.createElement('button');
      rootBtn.type = 'button';
      rootBtn.className = 'files-crumb-btn' + (stateFiles.cwd === '/' ? ' is-current' : '');
      rootBtn.textContent = '/';
      rootBtn.addEventListener('click', function () {
        navigateTo('/');
      });
      breadcrumbEl.appendChild(rootBtn);

      if (stateFiles.cwd !== '/') {
        const parts = stateFiles.cwd.split('/').filter(Boolean);
        let acc = '';
        for (let i = 0; i < parts.length; i++) {
          const sep = document.createElement('span');
          sep.className = 'files-crumb-sep';
          sep.textContent = '>';
          breadcrumbEl.appendChild(sep);

          acc += '/' + parts[i];
          const targetPath = acc;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'files-crumb-btn' + (i === parts.length - 1 ? ' is-current' : '');
          btn.textContent = parts[i];
          btn.addEventListener('click', function () {
            navigateTo(targetPath);
          });
          breadcrumbEl.appendChild(btn);
        }
      }
    };

    const renderTree = function () {
      if (!treeEl) return;
      treeEl.textContent = '';

      const renderNode = function (dirPath, label, depth) {
        const subdirs = getSubdirs(dirPath);
        const hasChildren = subdirs.length > 0;
        const isExpanded = stateFiles.expanded.has(dirPath);

        const row = document.createElement('div');
        row.className = 'files-tree-row' + (stateFiles.cwd === dirPath ? ' is-active' : '');
        row.style.paddingLeft = (6 + depth * 14) + 'px';

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'files-tree-toggle';
        toggleBtn.tabIndex = -1;
        toggleBtn.textContent = hasChildren ? (isExpanded ? '\u25BE' : '\u25B8') : '';
        if (hasChildren) {
          toggleBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (stateFiles.expanded.has(dirPath)) {
              stateFiles.expanded.delete(dirPath);
            } else {
              stateFiles.expanded.add(dirPath);
            }
            renderTree();
          });
        }

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'files-tree-label';
        openBtn.title = dirPath;
        openBtn.appendChild(createFilesItemIconSvg(label, true, 14));
        const textSpan = document.createElement('span');
        textSpan.textContent = label;
        openBtn.appendChild(textSpan);
        openBtn.addEventListener('click', function () {
          stateFiles.expanded.add(dirPath);
          navigateTo(dirPath);
        });

        row.appendChild(toggleBtn);
        row.appendChild(openBtn);
        treeEl.appendChild(row);

        if (hasChildren && isExpanded) {
          for (let i = 0; i < subdirs.length; i++) {
            const name = subdirs[i];
            const childPath = dirPath === '/' ? '/' + name : dirPath + '/' + name;
            renderNode(childPath, name, depth + 1);
          }
        }
      };

      renderNode('/', 'carn.si', 0);

      const section = document.createElement('div');
      section.className = 'files-tree-section';
      section.textContent = 'Encrypted Drives';
      treeEl.appendChild(section);

      if (!stateFiles.drives || stateFiles.drives.length === 0) {
        const hint = document.createElement('div');
        hint.className = 'files-tree-row';
        hint.style.paddingLeft = '12px';
        const hintLbl = document.createElement('span');
        hintLbl.className = 'files-drive-note';
        hintLbl.textContent = 'No drives yet';
        hint.appendChild(hintLbl);
        treeEl.appendChild(hint);
      } else {
        stateFiles.drives.forEach(function (drv) {
          const isActiveDrive = stateFiles.mode === 'drive' && stateFiles.activeDriveId === drv.id;
          const row = document.createElement('div');
          row.className = 'files-tree-row' + (isActiveDrive && !stateFiles.driveCwd ? ' is-active' : '');
          row.style.paddingLeft = '6px';

          const lockMark = document.createElement('span');
          lockMark.className = 'files-tree-toggle';
          lockMark.textContent = drv.unlocked ? '\uD83D\uDD13' : '\uD83D\uDD12';

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'files-tree-label';
          btn.title = drv.name + (drv.unlocked ? ' (unlocked)' : ' (locked)');
          const span = document.createElement('span');
          span.textContent = drv.name;
          btn.appendChild(span);
          btn.addEventListener('click', function () {
            openDriveView(drv.id, '');
          });

          row.appendChild(lockMark);
          row.appendChild(btn);
          treeEl.appendChild(row);

          if (drv.unlocked && Array.isArray(drv.folders) && drv.folders.length > 0) {
            drv.folders.forEach(function (fp) {
              const depth = fp.split('/').length;
              const frow = document.createElement('div');
              frow.className = 'files-tree-row' + (isActiveDrive && stateFiles.driveCwd === fp ? ' is-active' : '');
              frow.style.paddingLeft = (8 + depth * 12) + 'px';

              const spacer = document.createElement('span');
              spacer.className = 'files-tree-toggle';

              const fbtn = document.createElement('button');
              fbtn.type = 'button';
              fbtn.className = 'files-tree-label';
              fbtn.appendChild(createFilesItemIconSvg(fp.split('/').pop(), true, 14));
              const flbl = document.createElement('span');
              flbl.textContent = fp.split('/').pop();
              fbtn.appendChild(flbl);
              fbtn.addEventListener('click', function () {
                openDriveView(drv.id, fp);
              });

              frow.appendChild(spacer);
              frow.appendChild(fbtn);
              treeEl.appendChild(frow);
            });
          }
        });
      }
    };

    const openFileInCode = async function (absPath) {
      const file = stateFiles.files.get(absPath);
      if (!file) return;

      if (file.isVirtual && window.RCVirtualFiles) {
        if (absPath === '/data/music-player.app') {
          openAppWindow('music-player');
          stateFiles.statusMsg = 'Launched Music Player';
          updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);
          return;
        }
        if (window.RCVirtualFiles.isAudioFile && window.RCVirtualFiles.isAudioFile(file.name, file.mimeType)) {
          try {
            window.__rcMusicPlayerPendingTrack = absPath;
            if (typeof BroadcastChannel !== 'undefined') {
              const ch = new BroadcastChannel('carnsi_music_player_v1');
              ch.postMessage({ type: 'play-track', path: absPath });
              ch.close();
            }
          } catch (_e) { /* ignore */ }
          openAppWindow('music-player');
          stateFiles.statusMsg = 'Opening ' + file.name + ' in Music Player';
          updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);
          return;
        }
        try {
          const vRes = await window.RCVirtualFiles.readFile(absPath);
          if (typeof vRes.text === 'string') {
            openCodeWindow(vRes.path, vRes.text);
            stateFiles.statusMsg = 'Opened ' + vRes.path + ' in Code';
          } else {
            downloadBytesAsFile(vRes.bytes, vRes.name, vRes.mimeType);
            stateFiles.statusMsg = 'Downloaded ' + vRes.path;
          }
        } catch (err) {
          stateFiles.statusMsg = 'Open failed: ' + (err && err.message ? err.message : String(err));
        }
        updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);
        return;
      }

      if (FILES_BINARY_EXT_RE.test(file.name)) {
        openPreviewWindow(file.relPath);
        stateFiles.statusMsg = 'Opened /' + file.relPath + ' in Preview';
        updateStatusBar(gridEl ? gridEl.children.length : 0);
        return;
      }

      stateFiles.statusMsg = 'Opening /' + file.relPath + ' in Code...';
      updateStatusBar(gridEl ? gridEl.children.length : 0);
      try {
        const content = await fetchRepoFileText(file.relPath, stateFiles.branch, stateFiles.contentCache);
        openCodeWindow(file.relPath, content);
        stateFiles.statusMsg = '';
        updateStatusBar(gridEl ? gridEl.children.length : 0);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        stateFiles.statusMsg = msg;
        openCodeWindow(file.relPath, '// Error loading /' + file.relPath + '\n// ' + msg + '\n');
        updateStatusBar(gridEl ? gridEl.children.length : 0);
      }
    };

    const activateEntry = function (entryPath, isDir) {
      if (stateFiles.mode === 'drive') {
        const drv = getActiveDrive();
        if (!drv || !drv.unlocked) return;
        if (isDir) {
          openDriveView(drv.id, entryPath);
        } else {
          openEncryptedFile(drv, entryPath);
        }
        return;
      }
      if (isDir) {
        expandParents(entryPath);
        navigateTo(entryPath);
      } else {
        openFileInCode(entryPath);
      }
    };

    const renderCreateDrivePanel = function () {
      const panel = document.createElement('div');
      panel.className = 'files-drive-panel';

      const title = document.createElement('div');
      title.className = 'files-drive-title';
      title.textContent = 'Create Encrypted Drive';
      panel.appendChild(title);

      const note = document.createElement('p');
      note.className = 'files-drive-note';
      note.textContent = 'Files are encrypted locally with Vault v4 (ML-KEM-768 + Argon2id + AES-256-GCM) and stored in IndexedDB.';
      panel.appendChild(note);

      const form = document.createElement('form');
      form.className = 'files-drive-form';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'retro-input';
      nameInput.placeholder = 'Drive name (e.g. Vault)';
      nameInput.maxLength = 64;
      nameInput.required = true;

      const pwInput = document.createElement('input');
      pwInput.type = 'password';
      pwInput.className = 'retro-input';
      pwInput.placeholder = 'Passphrase (min 6 characters)';
      pwInput.required = true;

      const confirmInput = document.createElement('input');
      confirmInput.type = 'password';
      confirmInput.className = 'retro-input';
      confirmInput.placeholder = 'Confirm passphrase';
      confirmInput.required = true;

      const errEl = document.createElement('p');
      errEl.className = 'files-drive-error';
      errEl.textContent = stateFiles.driveError || '';
      errEl.hidden = !stateFiles.driveError;

      const btnRow = document.createElement('div');
      btnRow.className = 'files-drive-row';

      const createBtn = document.createElement('button');
      createBtn.type = 'submit';
      createBtn.className = 'retro-btn retro-btn-sm';
      createBtn.textContent = 'Create Drive';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'retro-btn retro-btn-sm';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', function () {
        stateFiles.mode = 'repo';
        stateFiles.driveError = '';
        syncNavButtons();
        renderBreadcrumbs();
        renderTree();
        renderGrid();
      });

      btnRow.appendChild(createBtn);
      btnRow.appendChild(cancelBtn);
      form.appendChild(nameInput);
      form.appendChild(pwInput);
      form.appendChild(confirmInput);
      form.appendChild(errEl);
      form.appendChild(btnRow);

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const name = nameInput.value.trim();
        const pw = pwInput.value;
        const pw2 = confirmInput.value;
        if (!name) {
          stateFiles.driveError = 'Enter a drive name.';
          errEl.textContent = stateFiles.driveError;
          errEl.hidden = false;
          return;
        }
        if (pw.length < 6) {
          stateFiles.driveError = 'Passphrase must be at least 6 characters.';
          errEl.textContent = stateFiles.driveError;
          errEl.hidden = false;
          return;
        }
        if (pw !== pw2) {
          stateFiles.driveError = 'Passphrases do not match.';
          errEl.textContent = stateFiles.driveError;
          errEl.hidden = false;
          return;
        }
        if (!window.RCEncryptedDrives) {
          stateFiles.driveError = 'Encrypted drives module is not loaded.';
          errEl.textContent = stateFiles.driveError;
          errEl.hidden = false;
          return;
        }
        createBtn.disabled = true;
        createBtn.textContent = 'Encrypting...';
        try {
          const drv = await window.RCEncryptedDrives.createDrive({ name: name, passphrase: pw });
          pwInput.value = '';
          confirmInput.value = '';
          stateFiles.driveError = '';
          await openDriveView(drv.id, '');
        } catch (err) {
          createBtn.disabled = false;
          createBtn.textContent = 'Create Drive';
          stateFiles.driveError = err && err.message ? err.message : String(err);
          errEl.textContent = stateFiles.driveError;
          errEl.hidden = false;
        }
      });

      panel.appendChild(form);
      gridEl.appendChild(panel);
      updateStatusBar(0);
    };

    const renderDriveGrid = function () {
      const drv = getActiveDrive();
      if (!drv) {
        stateFiles.mode = 'repo';
        renderBreadcrumbs();
        renderTree();
        renderGrid();
        return;
      }

      if (!drv.unlocked) {
        const panel = document.createElement('div');
        panel.className = 'files-drive-panel';

        const title = document.createElement('div');
        title.className = 'files-drive-title';
        title.textContent = 'Unlock "' + drv.name + '"';
        panel.appendChild(title);

        const note = document.createElement('p');
        note.className = 'files-drive-note';
        note.textContent = 'Enter your passphrase to decrypt and browse files in this drive.';
        panel.appendChild(note);

        const form = document.createElement('form');
        form.className = 'files-drive-form';

        const pwInput = document.createElement('input');
        pwInput.type = 'password';
        pwInput.className = 'retro-input';
        pwInput.placeholder = 'Passphrase';
        pwInput.required = true;

        const errEl = document.createElement('p');
        errEl.className = 'files-drive-error';
        errEl.textContent = stateFiles.driveError || '';
        errEl.hidden = !stateFiles.driveError;

        const btnRow = document.createElement('div');
        btnRow.className = 'files-drive-row';

        const unlockBtn = document.createElement('button');
        unlockBtn.type = 'submit';
        unlockBtn.className = 'retro-btn retro-btn-sm';
        unlockBtn.textContent = 'Unlock Drive';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'retro-btn retro-btn-sm';
        delBtn.textContent = 'Delete Drive';
        delBtn.addEventListener('click', async function () {
          if (!await window.RCDialog.confirm('Permanently delete encrypted drive "' + drv.name + '" and all of its files?', { title: 'Delete Encrypted Drive', okText: 'Delete', danger: true })) return;
          if (window.RCEncryptedDrives) {
            await window.RCEncryptedDrives.deleteDrive(drv.id);
          }
          await refreshDrivesList();
          stateFiles.mode = 'repo';
          stateFiles.activeDriveId = null;
          stateFiles.driveCwd = '';
          syncNavButtons();
          renderBreadcrumbs();
          renderTree();
          renderGrid();
        });

        btnRow.appendChild(unlockBtn);
        btnRow.appendChild(delBtn);
        form.appendChild(pwInput);
        form.appendChild(errEl);
        form.appendChild(btnRow);

        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          unlockBtn.disabled = true;
          unlockBtn.textContent = 'Unlocking...';
          try {
            await window.RCEncryptedDrives.unlockDrive(drv.id, pwInput.value);
            pwInput.value = '';
            stateFiles.driveError = '';
            await openDriveView(drv.id, stateFiles.driveCwd);
          } catch (err) {
            unlockBtn.disabled = false;
            unlockBtn.textContent = 'Unlock Drive';
            stateFiles.driveError = err && err.message ? err.message : 'Incorrect passphrase.';
            errEl.textContent = stateFiles.driveError;
            errEl.hidden = false;
          }
        });

        panel.appendChild(form);
        gridEl.appendChild(panel);
        updateStatusBar(0);
        return;
      }

      // Unlocked drive action bar
      const bar = document.createElement('div');
      bar.className = 'files-drive-actions';

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.multiple = true;
      fileInput.hidden = true;
      fileInput.addEventListener('change', async function () {
        const list = Array.from(fileInput.files || []);
        if (!list.length) return;
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const buf = await f.arrayBuffer();
          const targetPath = stateFiles.driveCwd ? stateFiles.driveCwd + '/' + f.name : f.name;
          await window.RCEncryptedDrives.putFile(drv.id, targetPath, new Uint8Array(buf), f.type || 'application/octet-stream');
        }
        fileInput.value = '';
        stateFiles.statusMsg = 'Encrypted and stored ' + list.length + ' file' + (list.length === 1 ? '' : 's') + '.';
        await refreshDrivesList();
        await refreshActiveDriveFiles();
        renderTree();
        renderGrid();
      });

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.className = 'retro-btn retro-btn-sm';
      uploadBtn.textContent = 'Upload Files';
      uploadBtn.addEventListener('click', function () { fileInput.click(); });

      const newFileBtn = document.createElement('button');
      newFileBtn.type = 'button';
      newFileBtn.className = 'retro-btn retro-btn-sm';
      newFileBtn.textContent = 'New File';
      newFileBtn.addEventListener('click', async function () {
        const name = (await window.RCDialog.prompt('New file name:', 'notes.txt', { title: 'New File', okText: 'Create' }) || '').trim();
        if (!name) return;
        const text = await window.RCDialog.prompt('File contents:', '', { title: 'File Contents', okText: 'Save', multiline: true });
        if (text === null) return;
        const targetPath = stateFiles.driveCwd ? stateFiles.driveCwd + '/' + name : name;
        try {
          await window.RCEncryptedDrives.putFile(drv.id, targetPath, text, 'text/plain');
          stateFiles.statusMsg = 'Encrypted ' + targetPath;
          await refreshDrivesList();
          await refreshActiveDriveFiles();
          renderTree();
          renderGrid();
        } catch (err) {
          stateFiles.statusMsg = err && err.message ? err.message : String(err);
          updateStatusBar(0);
        }
      });

      const newFolderBtn = document.createElement('button');
      newFolderBtn.type = 'button';
      newFolderBtn.className = 'retro-btn retro-btn-sm';
      newFolderBtn.textContent = 'New Folder';
      newFolderBtn.addEventListener('click', async function () {
        const name = (await window.RCDialog.prompt('New folder name:', '', { title: 'New Folder', okText: 'Create' }) || '').trim();
        if (!name) return;
        const targetPath = stateFiles.driveCwd ? stateFiles.driveCwd + '/' + name : name;
        try {
          await window.RCEncryptedDrives.createFolder(drv.id, targetPath);
          await refreshDrivesList();
          renderTree();
          renderGrid();
        } catch (err) {
          stateFiles.statusMsg = err && err.message ? err.message : String(err);
          updateStatusBar(0);
        }
      });

      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'retro-btn retro-btn-sm';
      dlBtn.textContent = 'Download';
      dlBtn.addEventListener('click', async function () {
        const sel = stateFiles.selected;
        if (!sel) {
          stateFiles.statusMsg = 'Select a file to download.';
          updateStatusBar(gridEl.querySelectorAll('.files-item').length);
          return;
        }
        try {
          const res = await window.RCEncryptedDrives.readFile(drv.id, sel);
          downloadBytesAsFile(res.bytes, res.name, res.mimeType);
          stateFiles.statusMsg = 'Downloaded ' + res.path;
        } catch (err) {
          stateFiles.statusMsg = err && err.message ? err.message : String(err);
        }
        updateStatusBar(gridEl.querySelectorAll('.files-item').length);
      });

      const delFileBtn = document.createElement('button');
      delFileBtn.type = 'button';
      delFileBtn.className = 'retro-btn retro-btn-sm';
      delFileBtn.textContent = 'Delete';
      delFileBtn.addEventListener('click', async function () {
        const sel = stateFiles.selected;
        if (!sel) return;
        if (!await window.RCDialog.confirm('Delete encrypted file "' + sel + '"?', { title: 'Delete File', okText: 'Delete', danger: true })) return;
        try {
          await window.RCEncryptedDrives.deleteFile(drv.id, sel);
          stateFiles.selected = null;
          stateFiles.selectedSet = new Set();
          await refreshActiveDriveFiles();
          renderGrid();
        } catch (err) {
          stateFiles.statusMsg = err && err.message ? err.message : String(err);
          updateStatusBar(gridEl.querySelectorAll('.files-item').length);
        }
      });

      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'retro-btn retro-btn-sm';
      lockBtn.textContent = 'Lock';
      lockBtn.addEventListener('click', async function () {
        window.RCEncryptedDrives.lockDrive(drv.id);
        stateFiles.driveFiles = [];
        stateFiles.selected = null;
        stateFiles.selectedSet = new Set();
        await refreshDrivesList();
        renderTree();
        renderGrid();
      });

      const delDriveBtn = document.createElement('button');
      delDriveBtn.type = 'button';
      delDriveBtn.className = 'retro-btn retro-btn-sm';
      delDriveBtn.textContent = 'Delete Drive';
      delDriveBtn.addEventListener('click', async function () {
        if (!await window.RCDialog.confirm('Permanently delete encrypted drive "' + drv.name + '" and all of its files?', { title: 'Delete Encrypted Drive', okText: 'Delete', danger: true })) return;
        await window.RCEncryptedDrives.deleteDrive(drv.id);
        await refreshDrivesList();
        stateFiles.mode = 'repo';
        stateFiles.activeDriveId = null;
        stateFiles.driveCwd = '';
        syncNavButtons();
        renderBreadcrumbs();
        renderTree();
        renderGrid();
      });

      bar.appendChild(fileInput);
      bar.appendChild(uploadBtn);
      bar.appendChild(newFileBtn);
      bar.appendChild(newFolderBtn);
      bar.appendChild(dlBtn);
      bar.appendChild(delFileBtn);
      bar.appendChild(lockBtn);
      bar.appendChild(delDriveBtn);
      gridEl.appendChild(bar);

      const prefix = stateFiles.driveCwd ? stateFiles.driveCwd + '/' : '';
      const q = stateFiles.filter.trim().toLowerCase();
      const childDirs = new Set();
      (drv.folders || []).forEach(function (fp) {
        if (prefix && fp.indexOf(prefix) !== 0) return;
        const rest = prefix ? fp.slice(prefix.length) : fp;
        if (!rest) return;
        const first = rest.split('/')[0];
        if (first) childDirs.add(first);
      });
      const childFiles = stateFiles.driveFiles.filter(function (f) {
        return f.dir === stateFiles.driveCwd;
      });

      const entries = [];
      Array.from(childDirs).sort().forEach(function (name) {
        entries.push({ name: name, path: prefix + name, isDir: true, size: null });
      });
      childFiles.forEach(function (f) {
        entries.push({ name: f.name, path: f.path, isDir: false, size: f.size });
      });

      const filtered = q
        ? entries.filter(function (en) { return en.name.toLowerCase().indexOf(q) !== -1; })
        : entries;

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'files-empty mono';
        empty.textContent = q ? 'No items match "' + stateFiles.filter + '".' : 'This encrypted drive folder is empty. Upload or create a file.';
        gridEl.appendChild(empty);
        updateStatusBar(0);
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach(function (en) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'files-item' + (stateFiles.selectedSet.has(en.path) ? ' is-selected' : '');
        btn.setAttribute('data-files-path', en.path);
        btn.setAttribute('data-files-dir', en.isDir ? '1' : '0');
        btn.title = en.isDir
          ? en.path + ' (double-click to open folder)'
          : en.path + (typeof en.size === 'number' ? ' (' + formatBytes(en.size) + ')' : '') + ' (double-click to decrypt)';

        const art = document.createElement('span');
        art.className = 'files-item-art';
        art.appendChild(createFilesItemIconSvg(en.name, en.isDir, 32));

        const lbl = document.createElement('span');
        lbl.className = 'files-item-label';
        lbl.textContent = en.name;

        btn.appendChild(art);
        btn.appendChild(lbl);

        btn.addEventListener('click', function () {
          setFilesSelection(new Set([en.path]));
        });
        btn.addEventListener('dblclick', function (e) {
          e.preventDefault();
          activateEntry(en.path, en.isDir);
        });
        frag.appendChild(btn);
      });
      gridEl.appendChild(frag);
      updateStatusBar(filtered.length);
    };

    const renderGrid = function () {
      if (!gridEl) return;
      gridEl.textContent = '';

      if (stateFiles.mode === 'create-drive') {
        renderCreateDrivePanel();
        return;
      }
      if (stateFiles.mode === 'drive') {
        renderDriveGrid();
        return;
      }

      const inVirtual = isVirtualPath(stateFiles.cwd);
      virtualLockBtn = null;
      if (inVirtual && window.RCVirtualFiles) {
        const bar = document.createElement('div');
        bar.className = 'files-drive-actions';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.multiple = true;
        fileInput.hidden = true;
        fileInput.addEventListener('change', async function () {
          const list = Array.from(fileInput.files || []);
          if (!list.length) return;
          let added = 0;
          let lastErr = '';
          for (let i = 0; i < list.length; i++) {
            const f = list[i];
            const targetPath = stateFiles.cwd === '/data' ? '/data/' + f.name : stateFiles.cwd + '/' + f.name;
            try {
              const buf = await f.arrayBuffer();
              await window.RCVirtualFiles.putFile(targetPath, new Uint8Array(buf), f.type || undefined);
              added++;
            } catch (err) {
              lastErr = err && err.message ? err.message : String(err);
            }
          }
          fileInput.value = '';
          stateFiles.statusMsg = lastErr
            ? ('Added ' + added + ' file(s). Error: ' + lastErr)
            : ('Added ' + added + ' file' + (added === 1 ? '' : 's') + ' to ' + stateFiles.cwd);
          await refreshVirtualFiles();
          renderTree();
          renderGrid();
        });

        const uploadBtn = document.createElement('button');
        uploadBtn.type = 'button';
        uploadBtn.className = 'retro-btn retro-btn-sm';
        uploadBtn.textContent = 'Upload Files';
        uploadBtn.addEventListener('click', function () { fileInput.click(); });

        const newFileBtn = document.createElement('button');
        newFileBtn.type = 'button';
        newFileBtn.className = 'retro-btn retro-btn-sm';
        newFileBtn.textContent = 'New File';
        newFileBtn.addEventListener('click', async function () {
          const name = (await window.RCDialog.prompt('New file name:', 'notes.txt', { title: 'New File', okText: 'Create' }) || '').trim();
          if (!name) return;
          const text = await window.RCDialog.prompt('File contents:', '', { title: 'File Contents', okText: 'Save', multiline: true });
          if (text === null) return;
          const targetPath = stateFiles.cwd === '/data' ? '/data/' + name : stateFiles.cwd + '/' + name;
          try {
            await window.RCVirtualFiles.putFile(targetPath, text, undefined);
            stateFiles.statusMsg = 'Created ' + targetPath;
            await refreshVirtualFiles();
            renderTree();
            renderGrid();
          } catch (err) {
            stateFiles.statusMsg = err && err.message ? err.message : String(err);
            updateStatusBar(gridEl.querySelectorAll('.files-item').length);
          }
        });

        const newFolderBtn = document.createElement('button');
        newFolderBtn.type = 'button';
        newFolderBtn.className = 'retro-btn retro-btn-sm';
        newFolderBtn.textContent = 'New Folder';
        newFolderBtn.addEventListener('click', async function () {
          const name = (await window.RCDialog.prompt('New folder name:', '', { title: 'New Folder', okText: 'Create' }) || '').trim();
          if (!name) return;
          const targetPath = stateFiles.cwd === '/data' ? '/data/' + name : stateFiles.cwd + '/' + name;
          try {
            await window.RCVirtualFiles.createFolder(targetPath);
            stateFiles.statusMsg = 'Created folder ' + targetPath;
            await refreshVirtualFiles();
            renderTree();
            renderGrid();
          } catch (err) {
            stateFiles.statusMsg = err && err.message ? err.message : String(err);
            updateStatusBar(gridEl.querySelectorAll('.files-item').length);
          }
        });

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'retro-btn retro-btn-sm';
        dlBtn.textContent = 'Download';
        dlBtn.addEventListener('click', async function () {
          const sel = stateFiles.selected;
          if (!sel || !isVirtualPath(sel)) {
            stateFiles.statusMsg = 'Select a file to download.';
            updateStatusBar(gridEl.querySelectorAll('.files-item').length);
            return;
          }
          try {
            const vRes = await window.RCVirtualFiles.readFile(sel);
            downloadBytesAsFile(vRes.bytes, vRes.name, vRes.mimeType);
            stateFiles.statusMsg = 'Downloaded ' + vRes.path;
          } catch (err) {
            stateFiles.statusMsg = err && err.message ? err.message : String(err);
          }
          updateStatusBar(gridEl.querySelectorAll('.files-item').length);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'retro-btn retro-btn-sm';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async function () {
          const targets = Array.from(stateFiles.selectedSet).filter(isVirtualPath);
          if (targets.length === 0) {
            stateFiles.statusMsg = 'Select a file or folder to delete.';
            updateStatusBar(gridEl.querySelectorAll('.files-item').length);
            return;
          }
          const label = targets.length === 1 ? ('"' + targets[0] + '"') : (targets.length + ' selected items');
          if (!await window.RCDialog.confirm('Delete ' + label + ' from /data/?', { title: 'Delete from /data/', okText: 'Delete', danger: true })) return;
          let deleted = 0;
          let lastErr = '';
          for (let i = 0; i < targets.length; i++) {
            try {
              await window.RCVirtualFiles.deleteEntry(targets[i]);
              deleted++;
            } catch (err) {
              lastErr = err && err.message ? err.message : String(err);
            }
          }
          stateFiles.selected = null;
          stateFiles.selectedSet = new Set();
          stateFiles.statusMsg = lastErr
            ? (deleted > 0 ? ('Deleted ' + deleted + '. ' + lastErr) : lastErr)
            : ('Deleted ' + deleted + ' item' + (deleted === 1 ? '' : 's') + '.');
          await refreshVirtualFiles();
          renderTree();
          renderGrid();
        });

        const openIdeBtn = document.createElement('button');
        openIdeBtn.type = 'button';
        openIdeBtn.className = 'retro-btn retro-btn-sm';
        openIdeBtn.textContent = 'Open in IDE';
        openIdeBtn.addEventListener('click', function () {
          const sel = stateFiles.selected;
          if (!sel || !isVirtualPath(sel)) {
            stateFiles.statusMsg = 'Select a file in /data/ to open in Programming IDE.';
            updateStatusBar(gridEl.querySelectorAll('.files-item').length);
            return;
          }
          openProgrammingApp(sel);
        });

        bar.appendChild(fileInput);
        bar.appendChild(uploadBtn);
        bar.appendChild(newFileBtn);
        bar.appendChild(newFolderBtn);
        bar.appendChild(openIdeBtn);
        bar.appendChild(dlBtn);
        bar.appendChild(delBtn);

        const adminStatus = typeof window.RCVirtualFiles.getAdminStatus === 'function'
          ? window.RCVirtualFiles.getAdminStatus()
          : { isOrgAdmin: false };
        if (adminStatus && adminStatus.isOrgAdmin) {
          const selMeta = stateFiles.selected ? stateFiles.virtualEntries.get(stateFiles.selected) : null;
          const lockBtn = document.createElement('button');
          lockBtn.type = 'button';
          lockBtn.className = 'retro-btn retro-btn-sm';
          lockBtn.textContent = (selMeta && selMeta.adminLock) ? 'Unlock (Admin)' : 'Lock (Admin)';
          virtualLockBtn = lockBtn;
          lockBtn.addEventListener('click', async function () {
            const sel = stateFiles.selected;
            if (!sel || !isVirtualPath(sel)) {
              stateFiles.statusMsg = 'Select an item in /data/ to lock or unlock.';
              updateStatusBar(gridEl.querySelectorAll('.files-item').length);
              return;
            }
            const meta = stateFiles.virtualEntries.get(sel);
            const nextLocked = !(meta && meta.adminLock);
            try {
              await window.RCVirtualFiles.setAdminLock(sel, nextLocked);
              stateFiles.statusMsg = (nextLocked ? 'Locked ' : 'Unlocked ') + sel + ' (org admin).';
              await refreshVirtualFiles();
              renderTree();
              renderGrid();
            } catch (err) {
              stateFiles.statusMsg = err && err.message ? err.message : String(err);
              updateStatusBar(gridEl.querySelectorAll('.files-item').length);
            }
          });
          bar.appendChild(lockBtn);
        }

        gridEl.appendChild(bar);
      }

      if (inVirtual && stateFiles.virtualError) {
        const errBanner = document.createElement('div');
        errBanner.className = 'files-drive-error files-virtual-error';
        errBanner.setAttribute('role', 'alert');
        errBanner.textContent = stateFiles.virtualError;
        gridEl.appendChild(errBanner);
      }

      const rawEntries = getSortedDirEntries(stateFiles.cwd);
      const q = stateFiles.filter.trim().toLowerCase();
      const filtered = q
        ? rawEntries.filter(function (entry) { return entry.toLowerCase().indexOf(q) !== -1; })
        : rawEntries;

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'files-empty mono';
        empty.textContent = q ? 'No items match "' + stateFiles.filter + '".' : (inVirtual ? 'This folder is empty. Upload or create a file.' : 'This folder is empty.');
        gridEl.appendChild(empty);
        updateStatusBar(0);
        return;
      }

      const frag = document.createDocumentFragment();
      for (let i = 0; i < filtered.length; i++) {
        const entry = filtered[i];
        const isDir = entry.endsWith('/');
        const cleanName = isDir ? entry.slice(0, -1) : entry;
        const absPath = stateFiles.cwd === '/' ? '/' + cleanName : stateFiles.cwd + '/' + cleanName;
        const fileMeta = isDir ? null : stateFiles.files.get(absPath);
        const vMeta = isVirtualPath(absPath) ? stateFiles.virtualEntries.get(absPath) : null;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'files-item' + (stateFiles.selectedSet.has(absPath) ? ' is-selected' : '');
        btn.setAttribute('data-files-path', absPath);
        btn.setAttribute('data-files-dir', isDir ? '1' : '0');
        const isRepoLocked = !isVirtualPath(absPath);
        let titleText = isDir
          ? absPath + ' (double-click to open folder)'
          : absPath + (fileMeta && typeof fileMeta.size === 'number' ? ' (' + formatBytes(fileMeta.size) + ')' : '') +
            (absPath === '/data/music-player.app'
              ? ' (double-click to launch Music Player)'
              : (fileMeta && fileMeta.isVirtual ? ' (double-click to open)' : ' (double-click to open in Code)'));
        if (isRepoLocked) {
          btn.setAttribute('data-files-locked', 'repo');
          titleText += ' — Always Locked (carn.si repository)';
        } else if (vMeta && vMeta.isProfileRoot) {
          const accessCheck = (window.RCVirtualFiles && typeof window.RCVirtualFiles.canAccessPath === 'function')
            ? window.RCVirtualFiles.canAccessPath(absPath)
            : { allowed: true };
          titleText += accessCheck.allowed
            ? (' — Profile folder' + (vMeta.ownerUsername ? ' (' + vMeta.ownerUsername + ')' : ''))
            : (' — ' + accessCheck.reason);
        } else if (vMeta && vMeta.defaultLocked) {
          titleText += ' — Always Locked (default)';
        } else if (vMeta && vMeta.adminLock) {
          titleText += ' — Locked by ' + vMeta.adminLock.lockedBy + (vMeta.adminLock.orgName ? ' (' + vMeta.adminLock.orgName + ')' : '');
        }
        if (vMeta && vMeta.encrypted) {
          titleText += ' — Encrypted';
        }
        btn.title = titleText;

        const art = document.createElement('span');
        art.className = 'files-item-art';
        art.appendChild(createFilesItemIconSvg(cleanName, isDir, 32));

        const lbl = document.createElement('span');
        lbl.className = 'files-item-label';
        lbl.textContent = cleanName;

        btn.appendChild(art);
        btn.appendChild(lbl);

        if (isRepoLocked || (vMeta && vMeta.defaultLocked)) {
          const badge = document.createElement('span');
          badge.className = 'files-item-badge is-default-lock';
          badge.textContent = (vMeta && vMeta.isProfileRoot) ? 'Profile' : 'Locked';
          btn.appendChild(badge);
        } else if (vMeta && vMeta.adminLock) {
          const badge = document.createElement('span');
          badge.className = 'files-item-badge is-admin-lock';
          badge.textContent = 'Org Lock';
          btn.appendChild(badge);
        } else if (vMeta && vMeta.encrypted) {
          const badge = document.createElement('span');
          badge.className = 'files-item-badge is-encrypted';
          badge.textContent = 'Enc';
          btn.appendChild(badge);
        }

        btn.addEventListener('click', function (e) {
          if (isDir && isVirtualPath(absPath) && window.RCVirtualFiles && typeof window.RCVirtualFiles.canAccessPath === 'function') {
            const access = window.RCVirtualFiles.canAccessPath(absPath);
            if (!access.allowed) {
              stateFiles.virtualError = access.reason;
              stateFiles.statusMsg = access.reason;
              setFilesSelection(new Set([absPath]));
              renderGrid();
              return;
            }
          }
          stateFiles.virtualError = '';
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            const next = new Set(stateFiles.selectedSet);
            if (next.has(absPath)) {
              next.delete(absPath);
            } else {
              next.add(absPath);
            }
            setFilesSelection(next);
          } else {
            setFilesSelection(new Set([absPath]));
          }
        });

        btn.addEventListener('dblclick', function (e) {
          e.preventDefault();
          activateEntry(absPath, isDir);
        });

        frag.appendChild(btn);
      }
      gridEl.appendChild(frag);
      if (marqueeEl) gridEl.appendChild(marqueeEl);
      updateStatusBar(filtered.length);
    };

    const syncNavButtons = function () {
      if (backBtn) backBtn.disabled = stateFiles.mode !== 'repo' || stateFiles.historyIdx <= 0;
      if (upBtn) {
        upBtn.disabled = stateFiles.mode === 'repo'
          ? stateFiles.cwd === '/'
          : (stateFiles.mode === 'drive' ? !stateFiles.driveCwd : true);
      }
    };

    const navigateTo = function (absDir, skipHistory) {
      if (!stateFiles.dirs.has(absDir)) return;
      if (isVirtualPath(absDir) && window.RCVirtualFiles && typeof window.RCVirtualFiles.canAccessPath === 'function') {
        const access = window.RCVirtualFiles.canAccessPath(absDir);
        if (!access.allowed) {
          stateFiles.virtualError = access.reason;
          stateFiles.statusMsg = access.reason;
          renderGrid();
          return;
        }
      }
      stateFiles.virtualError = '';
      stateFiles.mode = 'repo';
      stateFiles.activeDriveId = null;
      stateFiles.cwd = absDir;
      stateFiles.selected = null;
      stateFiles.selectedSet = new Set();
      stateFiles.statusMsg = '';
      if (!skipHistory && stateFiles.history[stateFiles.historyIdx] !== absDir) {
        stateFiles.history = stateFiles.history.slice(0, stateFiles.historyIdx + 1);
        stateFiles.history.push(absDir);
        stateFiles.historyIdx = stateFiles.history.length - 1;
      }
      expandParents(absDir);
      syncNavButtons();
      renderBreadcrumbs();
      renderTree();
      renderGrid();
    };

    const refreshTree = async function (bypassCache) {
      stateFiles.statusMsg = 'Loading website file tree...';
      if (refreshBtn) refreshBtn.disabled = true;
      updateStatusBar(gridEl ? gridEl.querySelectorAll('.files-item').length : 0);

      const res = await loadFilesRepoTree(Boolean(bypassCache));
      const idx = buildFilesTreeIndex(res.items);
      stateFiles.repoDirs = idx.dirs;
      stateFiles.repoFiles = idx.files;
      mergeVirtualIntoTree();
      stateFiles.branch = res.branch || 'main';
      stateFiles.source = res.source || 'builtin';
      stateFiles.statusMsg = '';
      if (!stateFiles.dirs.has(stateFiles.cwd)) {
        stateFiles.cwd = '/';
      }
      if (refreshBtn) refreshBtn.disabled = false;
      syncNavButtons();
      renderBreadcrumbs();
      renderTree();
      renderGrid();
    };

    openDesktopWindow(
      {
        slug: 'files',
        title: 'Files'
      },
      'files',
      {
        width: 820,
        height: 560,
        hideOpenTab: true,
        pushUpFrom: pushUpFrom || null,
        onClose: function () {
          if (typeof stateFiles.unsubscribeVirtual === 'function') {
            stateFiles.unsubscribeVirtual();
            stateFiles.unsubscribeVirtual = null;
          }
          if (typeof stateFiles.cleanupAuthListeners === 'function') {
            stateFiles.cleanupAuthListeners();
            stateFiles.cleanupAuthListeners = null;
          }
        },
        buildBody: function (body) {
          const toolbar = document.createElement('div');
          toolbar.className = 'files-toolbar';

          const navBtns = document.createElement('div');
          navBtns.className = 'files-nav-btns';

          backBtn = document.createElement('button');
          backBtn.type = 'button';
          backBtn.className = 'retro-btn retro-btn-sm';
          backBtn.title = 'Back';
          backBtn.setAttribute('aria-label', 'Go back');
          backBtn.textContent = '\u2190';
          backBtn.addEventListener('click', function () {
            if (stateFiles.historyIdx > 0) {
              stateFiles.historyIdx -= 1;
              navigateTo(stateFiles.history[stateFiles.historyIdx], true);
            }
          });

          upBtn = document.createElement('button');
          upBtn.type = 'button';
          upBtn.className = 'retro-btn retro-btn-sm';
          upBtn.title = 'Up one folder';
          upBtn.setAttribute('aria-label', 'Go up one folder');
          upBtn.textContent = '\u2191';
          upBtn.addEventListener('click', function () {
            if (stateFiles.mode === 'drive') {
              const drv = getActiveDrive();
              if (!drv || !stateFiles.driveCwd) return;
              const parts = stateFiles.driveCwd.split('/').filter(Boolean);
              parts.pop();
              openDriveView(drv.id, parts.join('/'));
              return;
            }
            if (stateFiles.cwd === '/') return;
            const parts = stateFiles.cwd.split('/').filter(Boolean);
            parts.pop();
            navigateTo(parts.length ? '/' + parts.join('/') : '/');
          });

          navBtns.appendChild(backBtn);
          navBtns.appendChild(upBtn);

          breadcrumbEl = document.createElement('div');
          breadcrumbEl.className = 'files-breadcrumb mono';
          breadcrumbEl.setAttribute('aria-label', 'Current folder path');

          filterInput = document.createElement('input');
          filterInput.type = 'search';
          filterInput.className = 'retro-input files-filter-input';
          filterInput.placeholder = 'Filter...';
          filterInput.setAttribute('aria-label', 'Filter files in current folder');
          filterInput.addEventListener('input', function () {
            stateFiles.filter = filterInput.value || '';
            renderGrid();
          });

          newDriveBtn = document.createElement('button');
          newDriveBtn.type = 'button';
          newDriveBtn.className = 'retro-btn retro-btn-sm';
          newDriveBtn.textContent = '+ New Drive';
          newDriveBtn.addEventListener('click', function () {
            stateFiles.mode = 'create-drive';
            stateFiles.driveError = '';
            stateFiles.statusMsg = '';
            syncNavButtons();
            renderBreadcrumbs();
            renderTree();
            renderGrid();
          });

          refreshBtn = document.createElement('button');
          refreshBtn.type = 'button';
          refreshBtn.className = 'retro-btn retro-btn-sm';
          refreshBtn.textContent = 'Refresh';
          refreshBtn.addEventListener('click', function () {
            refreshTree(true);
            refreshVirtualFiles().then(function () { renderTree(); if (stateFiles.mode === 'repo') renderGrid(); });
            refreshDrivesList().then(function () { renderTree(); if (stateFiles.mode === 'drive') renderGrid(); });
          });

          toolbar.appendChild(navBtns);
          toolbar.appendChild(breadcrumbEl);
          toolbar.appendChild(filterInput);
          toolbar.appendChild(newDriveBtn);
          toolbar.appendChild(refreshBtn);

          const split = document.createElement('div');
          split.className = 'files-split';

          treeEl = document.createElement('nav');
          treeEl.className = 'files-tree';
          treeEl.setAttribute('aria-label', 'Folder structure');

          gridEl = document.createElement('div');
          gridEl.className = 'files-grid';
          gridEl.tabIndex = 0;
          gridEl.setAttribute('role', 'region');
          gridEl.setAttribute('aria-label', 'Folder contents (double-click a file to open in Code)');

          marqueeEl = document.createElement('div');
          marqueeEl.className = 'desktop-marquee files-marquee';
          marqueeEl.setAttribute('aria-hidden', 'true');
          marqueeEl.hidden = true;
          gridEl.appendChild(marqueeEl);

          let dragState = null;

          const updateMarquee = function (clientX, clientY) {
            if (!dragState) return;
            const left = Math.min(dragState.startX, clientX);
            const top = Math.min(dragState.startY, clientY);
            const right = Math.max(dragState.startX, clientX);
            const bottom = Math.max(dragState.startY, clientY);

            const gridRect = gridEl.getBoundingClientRect();
            const relLeft = left - gridRect.left + gridEl.scrollLeft;
            const relTop = top - gridRect.top + gridEl.scrollTop;
            marqueeEl.style.left = relLeft + 'px';
            marqueeEl.style.top = relTop + 'px';
            marqueeEl.style.width = (right - left) + 'px';
            marqueeEl.style.height = (bottom - top) + 'px';

            const nextSelection = new Set(dragState.baseSelection);
            gridEl.querySelectorAll('.files-item').forEach(function (item) {
              const rect = item.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return;
              const intersects = !(
                rect.right < left ||
                rect.left > right ||
                rect.bottom < top ||
                rect.top > bottom
              );
              if (intersects) {
                nextSelection.add(item.getAttribute('data-files-path'));
              }
            });
            setFilesSelection(nextSelection);
          };

          const onMarqueeMove = function (e) {
            if (!dragState || e.pointerId !== dragState.pointerId) return;
            const dx = e.clientX - dragState.startX;
            const dy = e.clientY - dragState.startY;
            if (!dragState.active && Math.hypot(dx, dy) < 4) return;
            if (!dragState.active) {
              dragState.active = true;
              marqueeEl.hidden = false;
            }
            updateMarquee(e.clientX, e.clientY);
          };

          const endMarquee = function (e) {
            if (!dragState) return;
            if (e && typeof e.pointerId === 'number' && e.pointerId !== dragState.pointerId) return;
            const wasActive = dragState.active;
            dragState = null;
            window.removeEventListener('pointermove', onMarqueeMove);
            window.removeEventListener('pointerup', endMarquee);
            window.removeEventListener('pointercancel', endMarquee);
            if (marqueeEl) marqueeEl.hidden = true;
            if (wasActive) {
              suppressDeselectClickUntil = Date.now() + 250;
            }
          };

          gridEl.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            if (e.target !== gridEl) return;
            const additive = Boolean(e.shiftKey || e.ctrlKey || e.metaKey);
            dragState = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startY: e.clientY,
              active: false,
              baseSelection: additive ? new Set(stateFiles.selectedSet) : new Set()
            };
            window.addEventListener('pointermove', onMarqueeMove);
            window.addEventListener('pointerup', endMarquee);
            window.addEventListener('pointercancel', endMarquee);
          });

          gridEl.addEventListener('click', function (e) {
            if (Date.now() < suppressDeselectClickUntil) {
              suppressDeselectClickUntil = 0;
              return;
            }
            if (e.target === gridEl) {
              setFilesSelection(new Set());
            }
          });
          gridEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && stateFiles.selectedSet.size > 0) {
              const selectedEls = Array.from(gridEl.querySelectorAll('.files-item.is-selected'));
              if (selectedEls.length > 0) {
                e.preventDefault();
                if (selectedEls.length === 1) {
                  activateEntry(
                    selectedEls[0].getAttribute('data-files-path'),
                    selectedEls[0].getAttribute('data-files-dir') === '1'
                  );
                } else {
                  const filesToOpen = selectedEls.filter(function (el) {
                    return el.getAttribute('data-files-dir') !== '1';
                  });
                  if (filesToOpen.length > 0) {
                    filesToOpen.forEach(function (el) {
                      activateEntry(el.getAttribute('data-files-path'), false);
                    });
                  } else {
                    activateEntry(selectedEls[0].getAttribute('data-files-path'), true);
                  }
                }
              }
            } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a') {
              e.preventDefault();
              e.stopPropagation();
              selectAllFiles();
            } else if (
              !e.ctrlKey && !e.metaKey && !e.altKey &&
              (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')
            ) {
              const items = Array.from(gridEl.querySelectorAll('.files-item'));
              if (items.length === 0) return;
              e.preventDefault();
              e.stopPropagation();

              const activeItem = e.target && e.target.closest ? e.target.closest('.files-item') : null;
              let idx = activeItem ? items.indexOf(activeItem) : -1;
              if (idx < 0 && stateFiles.selected) {
                idx = items.findIndex(function (el) {
                  return el.getAttribute('data-files-path') === stateFiles.selected;
                });
              }

              let nextIdx = idx;
              if (idx < 0) {
                nextIdx = (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? items.length - 1 : 0;
              } else if (e.key === 'ArrowLeft') {
                nextIdx = Math.max(0, idx - 1);
              } else if (e.key === 'ArrowRight') {
                nextIdx = Math.min(items.length - 1, idx + 1);
              } else {
                const curRect = items[idx].getBoundingClientRect();
                const curCx = curRect.left + curRect.width / 2;
                const goingDown = e.key === 'ArrowDown';
                let targetRowTop = null;
                for (let i = 0; i < items.length; i++) {
                  const r = items[i].getBoundingClientRect();
                  const delta = goingDown ? (r.top - curRect.top) : (curRect.top - r.top);
                  if (delta > 4) {
                    if (targetRowTop === null || (goingDown ? r.top < targetRowTop : r.top > targetRowTop)) {
                      targetRowTop = r.top;
                    }
                  }
                }
                if (targetRowTop !== null) {
                  let bestDist = Infinity;
                  for (let i = 0; i < items.length; i++) {
                    const r = items[i].getBoundingClientRect();
                    if (Math.abs(r.top - targetRowTop) <= 4) {
                      const dist = Math.abs((r.left + r.width / 2) - curCx);
                      if (dist < bestDist) {
                        bestDist = dist;
                        nextIdx = i;
                      }
                    }
                  }
                }
              }

              const nextEl = items[nextIdx];
              const nextPath = nextEl.getAttribute('data-files-path');
              if (nextPath) {
                setFilesSelection(new Set([nextPath]));
                nextEl.focus({ preventScroll: true });
                nextEl.scrollIntoView({ block: 'nearest' });
              }
            } else if (e.key === 'Delete' && stateFiles.mode === 'repo' && stateFiles.selectedSet.size > 0) {
              const selectedArr = Array.from(stateFiles.selectedSet);
              const hasRepoItem = selectedArr.some(function (p) { return !isVirtualPath(p); });
              if (hasRepoItem) {
                e.preventDefault();
                stateFiles.statusMsg = 'Cannot delete: carn.si repository files are always locked.';
                updateStatusBar(gridEl.querySelectorAll('.files-item').length);
              }
            } else if (e.key === 'Backspace' && stateFiles.cwd !== '/') {
              e.preventDefault();
              const parts = stateFiles.cwd.split('/').filter(Boolean);
              parts.pop();
              navigateTo(parts.length ? '/' + parts.join('/') : '/');
            }
          });

          split.appendChild(treeEl);
          split.appendChild(gridEl);

          const statusBar = document.createElement('div');
          statusBar.className = 'files-statusbar mono';
          statusLeftEl = document.createElement('span');
          statusRightEl = document.createElement('span');
          statusBar.appendChild(statusLeftEl);
          statusBar.appendChild(statusRightEl);

          body.classList.add('files-win-body');
          body.appendChild(toolbar);
          body.appendChild(split);
          body.appendChild(statusBar);

          syncNavButtons();
          renderBreadcrumbs();
          renderTree();
          renderGrid();
          refreshTree(false);
          refreshVirtualFiles().then(function () {
            if (!treeEl || !treeEl.isConnected) return;
            if (initialPath && stateFiles.dirs.has(initialPath)) {
              navigateTo(initialPath, true);
              return;
            }
            renderTree();
            if (stateFiles.mode === 'repo') renderGrid();
          });
          if (window.RCVirtualFiles && typeof window.RCVirtualFiles.subscribe === 'function') {
            stateFiles.unsubscribeVirtual = window.RCVirtualFiles.subscribe(function () {
              refreshVirtualFiles().then(function () {
                if (!treeEl || !treeEl.isConnected) return;
                renderTree();
                if (stateFiles.mode === 'repo') renderGrid();
              });
            });
          }
          const onAuthOrIamChange = function () {
            refreshVirtualFiles().then(function () {
              if (!treeEl || !treeEl.isConnected) return;
              if (
                isVirtualPath(stateFiles.cwd) &&
                window.RCVirtualFiles &&
                typeof window.RCVirtualFiles.canAccessPath === 'function' &&
                !window.RCVirtualFiles.canAccessPath(stateFiles.cwd).allowed
              ) {
                stateFiles.cwd = '/data';
                stateFiles.selected = null;
                stateFiles.selectedSet = new Set();
                stateFiles.virtualError = '';
              }
              renderBreadcrumbs();
              renderTree();
              if (stateFiles.mode === 'repo') renderGrid();
            });
          };
          window.addEventListener('carnsi:auth-changed', onAuthOrIamChange);
          window.addEventListener('carnsi:iam-changed', onAuthOrIamChange);
          stateFiles.cleanupAuthListeners = function () {
            window.removeEventListener('carnsi:auth-changed', onAuthOrIamChange);
            window.removeEventListener('carnsi:iam-changed', onAuthOrIamChange);
          };
          refreshDrivesList().then(function () { renderTree(); });
        }
      }
    );

    const filesWin = openAppWindows.get('files');
    if (filesWin) {
      filesWin.selectAll = selectAllFiles;
      filesWin.navigateToPath = function (dir) {
        refreshVirtualFiles().then(function () {
          if (stateFiles.dirs.has(dir)) {
            navigateTo(dir);
          }
        });
      };
    }
  }

  const SITE_VM_DB = 'carnsi_site_db';
  const SITE_VM_STORE = 'vms';
  const SITE_VM_FALLBACK_KEY = 'carnsi_site_db_vms_fallback_v1';
  const pendingVmStops = new Map();
  const deletingVmIds = new Set();

  function openSiteVmDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(SITE_VM_DB, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(SITE_VM_STORE)) {
          const store = db.createObjectStore(SITE_VM_STORE, { keyPath: 'id' });
          store.createIndex('name', 'name', { unique: true });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('Failed to open site VM database')); };
    });
  }

  function readFallbackVmList() {
    try {
      const raw = localStorage.getItem(SITE_VM_FALLBACK_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function writeFallbackVmList(list) {
    try {
      localStorage.setItem(SITE_VM_FALLBACK_KEY, JSON.stringify(list));
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  async function listVmRecords() {
    try {
      const db = await openSiteVmDb();
      return await new Promise(function (resolve, reject) {
        const tx = db.transaction(SITE_VM_STORE, 'readonly');
        const req = tx.objectStore(SITE_VM_STORE).getAll();
        req.onsuccess = function () {
          db.close();
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
          resolve(rows);
        };
        req.onerror = function () {
          db.close();
          reject(req.error || new Error('Read failed'));
        };
      });
    } catch (_err) {
      return readFallbackVmList();
    }
  }

  async function putVmRecord(record) {
    try {
      const db = await openSiteVmDb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(SITE_VM_STORE, 'readwrite');
        tx.objectStore(SITE_VM_STORE).put(record);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('Write failed')); };
      });
    } catch (_err) {
      const list = readFallbackVmList().filter(function (v) { return v.id !== record.id; });
      list.push(record);
      writeFallbackVmList(list);
    }
  }

  async function deleteVmRecord(id) {
    try {
      const db = await openSiteVmDb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction(SITE_VM_STORE, 'readwrite');
        tx.objectStore(SITE_VM_STORE).delete(id);
        tx.oncomplete = function () { db.close(); resolve(); };
        tx.onerror = function () { db.close(); reject(tx.error || new Error('Delete failed')); };
      });
    } catch (_err) {
      const list = readFallbackVmList().filter(function (v) { return v.id !== id; });
      writeFallbackVmList(list);
    }
  }

  async function getVmRecordByNameOrId(query) {
    if (!query) return null;
    const needle = String(query).trim().toLowerCase();
    const list = await listVmRecords();
    return list.find(function (v) {
      return v.name.toLowerCase() === needle || v.id.toLowerCase() === needle;
    }) || null;
  }

  function provisionVmDatabase(dbName, meta) {
    return new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') {
        resolve(false);
        return;
      }
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      };
      req.onsuccess = function () {
        const db = req.result;
        try {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(meta, 'meta');
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); resolve(false); };
        } catch (_err) {
          db.close();
          resolve(false);
        }
      };
      req.onerror = function () { resolve(false); };
    });
  }

  function getVmDatabaseStateBytes(dbName) {
    return new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') {
        resolve(0);
        return;
      }
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      };
      req.onsuccess = function () {
        const db = req.result;
        try {
          const tx = db.transaction('kv', 'readonly');
          const gReq = tx.objectStore('kv').get('state');
          gReq.onsuccess = function () {
            const val = gReq.result;
            db.close();
            if (val && typeof val.byteLength === 'number') {
              resolve(val.byteLength);
            } else {
              resolve(0);
            }
          };
          gReq.onerror = function () { db.close(); resolve(0); };
        } catch (_err) {
          db.close();
          resolve(0);
        }
      };
      req.onerror = function () { resolve(0); };
    });
  }

  function deleteVmDatabase(dbName) {
    return new Promise(function (resolve) {
      if (typeof indexedDB === 'undefined') {
        resolve();
        return;
      }
      try {
        const req = indexedDB.deleteDatabase(dbName);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { resolve(); };
        req.onblocked = function () { resolve(); };
      } catch (_err) {
        resolve();
      }
    });
  }

  async function openVmWindow(vm) {
    const windowKey = 'vm:' + vm.id;
    if (isAppAuthRequired(windowKey)) {
      const ok = window.RCLoginUI ? await window.RCLoginUI.requireAuthModal({ appTitle: 'VM: ' + vm.name }) : false;
      if (!ok) return;
    }
    const url =
      './system/browser/index.html?mode=cli' +
      '&vmId=' + encodeURIComponent(vm.id) +
      '&vmDb=' + encodeURIComponent(vm.dbName) +
      '&vmName=' + encodeURIComponent(vm.name) +
      '&profile=' + encodeURIComponent(vm.profile || 'v86-linux');

    const wasOpen = openAppWindows.has(windowKey);
    vm.status = 'running';
    vm.lastStartedAt = new Date().toISOString();
    await putVmRecord(vm);

    openDesktopWindow(
      {
        slug: 'linux-shell',
        title: 'VM: ' + vm.name,
        url: url
      },
      windowKey,
      {
        width: 740,
        height: 460,
        alignBottomLeft: true,
        pushUpFrom: wasOpen ? null : dom.taskbarShellBtn,
        autoFocusIframe: true,
        onClose: function () {
          if (deletingVmIds.has(vm.id)) return;
          listVmRecords().then(function (rows) {
            if (deletingVmIds.has(vm.id)) return;
            const rec = rows.find(function (r) { return r.id === vm.id; });
            if (!rec) return;
            rec.status = 'stopped';
            rec.lastStoppedAt = new Date().toISOString();
            getVmDatabaseStateBytes(rec.dbName).then(function (bytes) {
              if (deletingVmIds.has(vm.id)) return;
              rec.stateBytes = bytes;
              putVmRecord(rec);
            });
          });
        }
      }
    );
  }

  async function stopVmWindow(vm) {
    const windowKey = 'vm:' + vm.id;
    const win = openAppWindows.get(windowKey);
    let savedBytes = vm.stateBytes || 0;

    if (win) {
      if (win.iframe && win.iframe.contentWindow) {
        savedBytes = await new Promise(function (resolve) {
          const timer = window.setTimeout(function () {
            pendingVmStops.delete(vm.id);
            resolve(savedBytes);
          }, 2500);
          pendingVmStops.set(vm.id, function (bytes) {
            clearTimeout(timer);
            pendingVmStops.delete(vm.id);
            resolve(typeof bytes === 'number' ? bytes : savedBytes);
          });
          try {
            const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
            const trustedOrigin = isOpaque ? '*' : window.location.origin;
            win.iframe.contentWindow.postMessage(
              { type: 'carnsi-vm-control', cmd: 'save-and-stop', vmId: vm.id },
              trustedOrigin
            );
          } catch (_err) {
            clearTimeout(timer);
            pendingVmStops.delete(vm.id);
            resolve(savedBytes);
          }
        });
      }
      if (typeof win.closeWindow === 'function') {
        win.closeWindow();
      }
    }

    const latestBytes = await getVmDatabaseStateBytes(vm.dbName);
    vm.status = 'stopped';
    vm.lastStoppedAt = new Date().toISOString();
    vm.stateBytes = latestBytes || savedBytes;
    await putVmRecord(vm);
    return vm;
  }

  async function handleVmCommand(subcmdRaw, args) {
    const subcmd = (subcmdRaw || 'help').toLowerCase();
    const listArgs = Array.isArray(args) ? args : [];

    if (subcmd !== 'help' && subcmd !== '?' && isAppAuthRequired('vm:')) {
      return { ok: false, lines: ['vm: Sign in required to manage or inspect virtual machines.'] };
    }

    switch (subcmd) {
      case 'list':
      case 'ls': {
        const vms = await listVmRecords();
        if (vms.length === 0) {
          return {
            ok: true,
            lines: [
              'No VMs registered in site database (' + SITE_VM_DB + ').',
              'Create one with: vm add <name>'
            ]
          };
        }
        const lines = [
          'NAME              STATUS    PROFILE     DATABASE              SAVED STATE',
          '----------------  --------  ----------  --------------------  -----------'
        ];
        for (let i = 0; i < vms.length; i++) {
          const vm = vms[i];
          const isOpen = openAppWindows.has('vm:' + vm.id);
          const status = isOpen ? 'running' : 'stopped';
          if (vm.status !== status) {
            vm.status = status;
            await putVmRecord(vm);
          }
          const bytes = await getVmDatabaseStateBytes(vm.dbName);
          const stateText = bytes > 0 ? formatBytes(bytes) : 'fresh';
          lines.push(
            vm.name.padEnd(18, ' ') +
            status.padEnd(10, ' ') +
            (vm.profile || 'v86-linux').padEnd(12, ' ') +
            vm.dbName.padEnd(22, ' ') +
            stateText
          );
        }
        return { ok: true, lines: lines };
      }

      case 'add':
      case 'create':
      case 'new': {
        const rawName = (listArgs[0] || '').trim();
        if (!rawName || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(rawName)) {
          return {
            ok: false,
            lines: ['usage: vm add <name> [v86-linux]  (name: 1-32 chars, letters/digits/-/_)']
          };
        }
        const existing = await getVmRecordByNameOrId(rawName);
        if (existing) {
          return { ok: false, lines: ['vm add: VM "' + existing.name + '" already exists.'] };
        }
        const profile = 'v86-linux';
        const safeSlug = rawName.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        const id = safeSlug + '-' + Date.now().toString(36);
        const dbName = 'carnsi_vm_' + safeSlug;
        const record = {
          id: id,
          name: rawName,
          profile: profile,
          dbName: dbName,
          status: 'stopped',
          stateBytes: 0,
          createdAt: new Date().toISOString()
        };
        await provisionVmDatabase(dbName, {
          id: id,
          name: rawName,
          profile: profile,
          createdAt: record.createdAt,
          bootCount: 0
        });
        await putVmRecord(record);
        addLog('Created VM "' + rawName + '" (DB: ' + dbName + ')');
        return {
          ok: true,
          lines: [
            'Created VM "' + rawName + '" (' + profile + ')',
            '  site DB : ' + SITE_VM_DB,
            '  vm DB   : ' + dbName,
            'Run "vm start ' + rawName + '" or "vm open ' + rawName + '" to launch.'
          ]
        };
      }

      case 'delete':
      case 'remove':
      case 'rm':
      case 'del': {
        const targetName = listArgs[0];
        if (!targetName) {
          return { ok: false, lines: ['usage: vm delete <name>'] };
        }
        const vm = await getVmRecordByNameOrId(targetName);
        if (!vm) {
          return { ok: false, lines: ['vm delete: VM "' + targetName + '" not found.'] };
        }
        deletingVmIds.add(vm.id);
        try {
          if (openAppWindows.has('vm:' + vm.id)) {
            const win = openAppWindows.get('vm:' + vm.id);
            if (win && typeof win.closeWindow === 'function') {
              win.closeWindow();
            }
          }
          await deleteVmRecord(vm.id);
          await deleteVmDatabase(vm.dbName);
        } finally {
          deletingVmIds.delete(vm.id);
        }
        addLog('Deleted VM "' + vm.name + '" and database ' + vm.dbName);
        return {
          ok: true,
          lines: ['Deleted VM "' + vm.name + '" and removed database "' + vm.dbName + '".']
        };
      }

      case 'start': {
        const targetName = listArgs[0];
        if (!targetName) {
          return { ok: false, lines: ['usage: vm start <name>'] };
        }
        const vm = await getVmRecordByNameOrId(targetName);
        if (!vm) {
          return { ok: false, lines: ['vm start: VM "' + targetName + '" not found. Run "vm add ' + targetName + '" first.'] };
        }
        const alreadyRunning = openAppWindows.has('vm:' + vm.id);
        await openVmWindow(vm);
        return {
          ok: true,
          lines: [
            alreadyRunning
              ? 'VM "' + vm.name + '" is already running (focused window).'
              : 'Started VM "' + vm.name + '" using database "' + vm.dbName + '".'
          ]
        };
      }

      case 'open': {
        const targetName = listArgs[0];
        if (!targetName) {
          return { ok: false, lines: ['usage: vm open <name>'] };
        }
        const vm = await getVmRecordByNameOrId(targetName);
        if (!vm) {
          return { ok: false, lines: ['vm open: VM "' + targetName + '" not found. Run "vm add ' + targetName + '" first.'] };
        }
        const wasRunning = openAppWindows.has('vm:' + vm.id);
        await openVmWindow(vm);
        return {
          ok: true,
          lines: [
            wasRunning
              ? 'Opened running VM "' + vm.name + '" window.'
              : 'Started and opened VM "' + vm.name + '" (' + vm.dbName + ').'
          ]
        };
      }

      case 'stop': {
        const targetName = listArgs[0];
        if (!targetName) {
          return { ok: false, lines: ['usage: vm stop <name>'] };
        }
        const vm = await getVmRecordByNameOrId(targetName);
        if (!vm) {
          return { ok: false, lines: ['vm stop: VM "' + targetName + '" not found.'] };
        }
        if (!openAppWindows.has('vm:' + vm.id) && vm.status !== 'running') {
          return { ok: true, lines: ['VM "' + vm.name + '" is already stopped.'] };
        }
        const updated = await stopVmWindow(vm);
        const savedMsg = updated.stateBytes > 0
          ? ' (saved ' + formatBytes(updated.stateBytes) + ' snapshot to ' + vm.dbName + ')'
          : '';
        return {
          ok: true,
          lines: ['Stopped VM "' + vm.name + '"' + savedMsg + '.']
        };
      }

      case 'help':
      case '-h':
      case '--help':
      default:
        return {
          ok: subcmd === 'help' || subcmd === '-h' || subcmd === '--help',
          lines: [
            'usage: vm <command> [args]',
            '  vm list                  list VMs & per-VM databases in ' + SITE_VM_DB,
            '  vm add <name> [profile]  create a new VM with its own IndexedDB database',
            '  vm delete <name>         delete a VM and its dedicated database',
            '  vm open <name>           open/focus a VM window (starts it if stopped)',
            '  vm start <name>          boot a stopped VM (restores saved state if present)',
            '  vm stop <name>           save snapshot to VM database and stop the VM'
          ]
        };
    }
  }

  function spawnLinuxVmWindow() {
    shellProcessSeq += 1;
    const windowKey = 'linux-vm-' + shellProcessSeq;
    openDesktopWindow(
      {
        slug: 'linux-shell',
        title: 'Linux VM (v86)',
        url: './system/browser/index.html?mode=cli'
      },
      windowKey,
      {
        width: 720,
        height: 440,
        alignBottomLeft: true,
        pushUpFrom: dom.taskbarShellBtn,
        autoFocusIframe: true
      }
    );
  }

  const pendingShellOutputRequests = new Map();
  let shellOutputReqSeq = 0;

  function getCurrentShellUsername() {
    const user = window.RCSession && typeof window.RCSession.getCurrentUser === 'function'
      ? window.RCSession.getCurrentUser()
      : null;
    return (user && typeof user.username === 'string' && user.username.trim())
      ? user.username.trim()
      : 'guest';
  }

  function syncOpenShellUsers() {
    const username = getCurrentShellUsername();
    const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
    const trustedOrigin = isOpaque ? '*' : window.location.origin;
    getOpenShellWindows().forEach(function (win) {
      if (win && win.iframe && win.iframe.contentWindow) {
        win.iframe.contentWindow.postMessage(
          { type: 'carnsi-shell-user', username: username },
          trustedOrigin
        );
      }
    });
  }

  function spawnShellWindow(customName) {
    shellProcessSeq += 1;
    const shellId = shellProcessSeq;
    const windowKey = 'linux-shell-' + shellId;
    const trimmedName = typeof customName === 'string' ? customName.trim() : '';
    const title = trimmedName || (shellId === 1 ? 'carn.si Shell' : 'carn.si Shell #' + shellId);
    const shellUser = getCurrentShellUsername();
    openDesktopWindow(
      {
        slug: 'linux-shell',
        title: title,
        url: './system/shell/index.html?user=' + encodeURIComponent(shellUser)
      },
      windowKey,
      {
        width: 720,
        height: 440,
        alignBottomLeft: true,
        pushUpFrom: dom.taskbarShellBtn,
        autoFocusIframe: true,
        isShell: true,
        shellId: shellId
      }
    );
    return { shellId: shellId, windowKey: windowKey, title: title };
  }

  function getOpenShellWindows() {
    const shells = [];
    openAppWindows.forEach(function (win) {
      if (win && win.isShell === true) {
        shells.push(win);
      }
    });
    shells.sort(function (a, b) {
      return (a.shellId || 0) - (b.shellId || 0);
    });
    return shells;
  }

  function findOpenShellByIdOrName(query) {
    const raw = typeof query === 'string' ? query.trim() : '';
    if (!raw) return null;
    const shells = getOpenShellWindows();
    const normalizedId = raw.replace(/^(?:#|linux-shell-|shell-)/i, '');
    const exactIdMatch = shells.find(function (win) {
      return String(win.shellId) === normalizedId || win.windowKey === raw;
    });
    if (exactIdMatch) return exactIdMatch;
    const lower = raw.toLowerCase();
    return shells.find(function (win) {
      return String(win.app.title || '').toLowerCase() === lower;
    }) || null;
  }

  function requestShellLatestOutput(targetWin) {
    if (!targetWin || !targetWin.iframe || !targetWin.iframe.contentWindow) {
      return Promise.resolve({ ok: false, error: 'Shell iframe is not available.' });
    }
    shellOutputReqSeq += 1;
    const reqId = 'shell-out-' + shellOutputReqSeq + '-' + Date.now();
    return new Promise(function (resolve) {
      const timer = window.setTimeout(function () {
        pendingShellOutputRequests.delete(reqId);
        resolve({
          ok: false,
          error: 'Shell ' + targetWin.shellId + ' ("' + targetWin.app.title + '") did not respond (it may still be loading).'
        });
      }, 3000);
      pendingShellOutputRequests.set(reqId, function (res) {
        clearTimeout(timer);
        resolve(res);
      });
      const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
      const trustedOrigin = isOpaque ? '*' : window.location.origin;
      targetWin.iframe.contentWindow.postMessage(
        { type: 'carnsi-shell-get-output', reqId: reqId },
        trustedOrigin
      );
    });
  }

  function findAppByRef(rawRef) {
    const q = String(rawRef || '').trim().toLowerCase();
    if (!q) return { app: null, error: null };

    const exactSlug = state.apps.find(function (a) {
      return a && String(a.slug || '').toLowerCase() === q;
    });
    if (exactSlug) return { app: exactSlug, error: null };

    const exactTitle = state.apps.find(function (a) {
      return a && String(a.title || '').toLowerCase() === q;
    });
    if (exactTitle) return { app: exactTitle, error: null };

    const exactFolder = state.apps.find(function (a) {
      return a && a.folderName && String(a.folderName).toLowerCase() === q;
    });
    if (exactFolder) return { app: exactFolder, error: null };

    const partialMatches = state.apps.filter(function (a) {
      if (!a) return false;
      const slug = String(a.slug || '').toLowerCase();
      const title = String(a.title || '').toLowerCase();
      return slug.indexOf(q) !== -1 || title.indexOf(q) !== -1;
    });
    if (partialMatches.length === 1) return { app: partialMatches[0], error: null };
    if (partialMatches.length > 1) {
      const names = partialMatches.slice(0, 6).map(function (a) { return a.slug; }).join(', ');
      return {
        app: null,
        error: 'Ambiguous app name "' + rawRef + '" (matches: ' + names + (partialMatches.length > 6 ? ', ...' : '') + ').'
      };
    }
    return { app: null, error: null };
  }

  async function handleAppCommand(subcmdRaw, args) {
    const subcmd = String(subcmdRaw || 'list').toLowerCase();
    const listArgs = Array.isArray(args) ? args : [];

    switch (subcmd) {
      case '':
      case 'list':
      case 'ls': {
        const apps = getUnhiddenApps();
        if (apps.length === 0) {
          return { ok: true, lines: ['No apps found.'] };
        }
        const installedApps = apps.filter(isInstalledApp).sort(function (a, b) {
          return String(a.slug || '').localeCompare(String(b.slug || ''));
        });
        const builtinApps = apps.filter(function (a) { return !isInstalledApp(a); }).sort(function (a, b) {
          return String(a.slug || '').localeCompare(String(b.slug || ''));
        });
        const ordered = builtinApps.concat(installedApps);

        const lines = [
          '  SLUG                        NAME                              SOURCE',
          '  --------------------------  --------------------------------  ---------'
        ];
        ordered.forEach(function (app) {
          const isUser = isInstalledApp(app);
          lines.push(
            '  ' +
            String(app.slug || '').padEnd(28, ' ') +
            String(app.title || app.slug || '').padEnd(34, ' ') +
            (isUser ? 'external' : '')
          );
        });
        lines.push('');
        lines.push(
          'Total: ' + ordered.length + ' app' + (ordered.length === 1 ? '' : 's') +
          (installedApps.length > 0 ? ' (' + installedApps.length + ' external)' : '') + '.'
        );
        lines.push('Use "app open <app_name>" to open or "app uninstall <app_name>" to uninstall a user-installed app.');
        return { ok: true, lines: lines };
      }

      case 'open':
      case 'launch':
      case 'run': {
        const query = listArgs.join(' ').trim();
        if (!query) {
          return { ok: false, lines: ['usage: app open <app_name>'] };
        }
        const match = findAppByRef(query);
        if (match.error) {
          return { ok: false, lines: ['app open: ' + match.error] };
        }
        if (!match.app) {
          return {
            ok: false,
            lines: ['app open: app "' + query + '" not found. Run "app list" to see available apps.']
          };
        }
        openAppWindow(match.app.slug);
        return {
          ok: true,
          lines: ['Opened app "' + (match.app.title || match.app.slug) + '" (' + match.app.slug + ').']
        };
      }

      case 'uninstall':
      case 'remove':
      case 'rm': {
        if (isAppAuthRequired('manager')) {
          return { ok: false, lines: ['app uninstall: Sign in required to uninstall applications.'] };
        }
        const query = listArgs.join(' ').trim();
        if (!query) {
          return { ok: false, lines: ['usage: app uninstall <app_name>'] };
        }
        const match = findAppByRef(query);
        if (match.error) {
          return { ok: false, lines: ['app uninstall: ' + match.error] };
        }
        if (!match.app) {
          return {
            ok: false,
            lines: ['app uninstall: app "' + query + '" not found. Run "app list" to see installed apps.']
          };
        }
        if (!isInstalledApp(match.app)) {
          return {
            ok: false,
            lines: [
              'app uninstall: "' + (match.app.title || match.app.slug) + '" (' + match.app.slug + ') cannot be uninstalled.'
            ]
          };
        }
        const label = match.app.title || match.app.slug;
        const slug = match.app.slug;
        await uninstallInstalledApp(slug);
        return {
          ok: true,
          lines: ['Uninstalled app "' + label + '" (' + slug + ').']
        };
      }

      case 'help':
      case '?':
        return {
          ok: true,
          lines: [
            'usage:',
            '  app                         list all apps',
            '  app list                    list all apps',
            '  app open <app_name>         open an app in a desktop window',
            '  app uninstall <app_name>    uninstall a user-installed app'
          ]
        };

      default:
        return {
          ok: false,
          lines: ['app: unknown subcommand "' + subcmdRaw + '". Run "app help" for usage.']
        };
    }
  }

  async function handleTaskCommand(subcmd, args) {
    const verb = String(subcmd || 'list').toLowerCase();
    const listArgs = Array.isArray(args) ? args : [];

    if (verb === 'list') {
      const wins = [];
      openAppWindows.forEach(function (win) {
        if (win && win.app) wins.push(win);
      });
      if (wins.length === 0) {
        return { ok: true, lines: ['INFO: No tasks are running.'] };
      }
      const lines = [
        'Image Name                 PID Session Name    Window Title',
        '========================= ==== ==============  =============================='
      ];
      wins.forEach(function (win) {
        const img = String((win.app.slug || 'window') + '.exe').slice(0, 25).padEnd(25, ' ');
        const pid = String(win.pid || 0).padStart(4, ' ');
        const session = 'Desktop       ';
        const title = String(win.app.title || '');
        lines.push(img + ' ' + pid + ' ' + session + '  ' + title);
      });
      return { ok: true, lines: lines };
    }

    if (verb === 'openfiles') {
      const openFiles = [];
      openAppWindows.forEach(function (win) {
        if (!win || !win.app) return;
        const key = String(win.windowKey || '');
        const slug = String(win.app.slug || '').toLowerCase();
        if (key.indexOf('code:') === 0 || key.indexOf('preview:') === 0 || slug === 'code-viewer' || slug === 'preview') {
          openFiles.push(String(win.pid || 0).padStart(5, ' ') + '  ' + (win.app.title || key));
        }
      });
      if (openFiles.length === 0) {
        return { ok: true, lines: ['INFO: No open Code Viewer or Preview files found.'] };
      }
      return { ok: true, lines: ['  PID  Open File / Window'].concat(openFiles) };
    }

    if (verb === 'kill') {
      let targetPid = null;
      let targetIm = null;
      for (let i = 0; i < listArgs.length; i++) {
        const lower = String(listArgs[i] || '').toLowerCase();
        if (lower === '/pid' && i + 1 < listArgs.length) {
          targetPid = parseInt(listArgs[i + 1], 10);
          i += 1;
        } else if (lower === '/im' && i + 1 < listArgs.length) {
          targetIm = String(listArgs[i + 1] || '').toLowerCase().replace(/\.exe$/, '');
          i += 1;
        }
      }
      if (targetPid === null && !targetIm) {
        return { ok: false, lines: ['ERROR: Invalid syntax. Specify /pid <id> or /im <name>.'] };
      }
      const matches = [];
      openAppWindows.forEach(function (win) {
        if (!win || !win.app) return;
        if (targetPid !== null && win.pid === targetPid) {
          matches.push(win);
        } else if (targetIm) {
          const slug = String(win.app.slug || '').toLowerCase();
          const title = String(win.app.title || '').toLowerCase();
          if (slug === targetIm || title === targetIm) {
            matches.push(win);
          }
        }
      });
      if (matches.length === 0) {
        return { ok: false, lines: ['ERROR: The process "' + (targetPid !== null ? targetPid : targetIm) + '" not found.'] };
      }
      const lines = [];
      matches.forEach(function (win) {
        if (typeof win.closeWindow === 'function') {
          win.closeWindow();
        }
        lines.push('SUCCESS: Sent termination signal to the process "' + (win.app.slug || 'window') + '.exe" with PID ' + (win.pid || 0) + '.');
      });
      return { ok: true, lines: lines };
    }

    return { ok: false, lines: ['Unknown task command: ' + verb] };
  }

  async function handleShellManagerCommand(subcmd, args, sourceWin) {
    const verb = String(subcmd || 'list').toLowerCase();
    const listArgs = Array.isArray(args) ? args : [];

    switch (verb) {
      case '':
      case 'list':
      case 'ls': {
        const shells = getOpenShellWindows();
        if (shells.length === 0) {
          return { ok: true, lines: ['No open shells.'] };
        }
        const lines = ['ID | Shell Name | Selected'];
        shells.forEach(function (win) {
          const isCurrent = win === sourceWin;
          lines.push(String(win.shellId) + ' | ' + win.app.title + (isCurrent ? ' | *' : ' |'));
        });
        return { ok: true, lines: lines };
      }

      case 'new':
      case 'open':
      case 'add': {
        const customName = listArgs.join(' ').trim();
        const created = spawnShellWindow(customName);
        return {
          ok: true,
          lines: ['Opened shell ' + created.shellId + ' ("' + created.title + '").']
        };
      }

      case 'remove':
      case 'rm':
      case 'close':
      case 'delete':
      case 'del': {
        const targetRef = listArgs.join(' ').trim();
        if (!targetRef) {
          return { ok: false, lines: ['usage: manager remove <shell_id>'] };
        }
        const targetWin = findOpenShellByIdOrName(targetRef);
        if (!targetWin) {
          return {
            ok: false,
            lines: ['manager remove: shell "' + targetRef + '" not found. Run "manager list" to see open shells.']
          };
        }
        const msg = 'Closed shell ' + targetWin.shellId + ' ("' + targetWin.app.title + '").';
        if (targetWin === sourceWin) {
          window.setTimeout(function () {
            if (typeof targetWin.closeWindow === 'function') {
              targetWin.closeWindow();
            }
          }, 0);
        } else if (typeof targetWin.closeWindow === 'function') {
          targetWin.closeWindow();
        }
        return { ok: true, lines: [msg] };
      }

      case 'get': {
        const targetRef = listArgs.join(' ').trim();
        if (!targetRef) {
          return { ok: false, lines: ['usage: manager get <shell_id>'] };
        }
        const targetWin = findOpenShellByIdOrName(targetRef);
        if (!targetWin) {
          return {
            ok: false,
            lines: ['manager get: shell "' + targetRef + '" not found. Run "manager list" to see open shells.']
          };
        }
        const reply = await requestShellLatestOutput(targetWin);
        if (!reply.ok) {
          return { ok: false, lines: [reply.error || 'Could not retrieve shell output.'] };
        }
        const header =
          'Latest output from shell ' +
          targetWin.shellId +
          ' (' +
          targetWin.app.title +
          ')' +
          (reply.cwd ? ' [' + reply.cwd + ']' : '') +
          ':';
        const lines = [header];
        if (reply.command) {
          lines.push('  $ ' + reply.command);
        }
        if (Array.isArray(reply.lines) && reply.lines.length > 0) {
          reply.lines.forEach(function (line) {
            lines.push(line);
          });
        } else {
          lines.push('(no output)');
        }
        return { ok: true, lines: lines };
      }

      case 'help':
      case '-h':
      case '--help':
      default:
        return {
          ok: verb === 'help' || verb === '-h' || verb === '--help',
          lines: [
            'usage: manager [command] [args] (aliases: manage, mgr)',
            '  manager | manager list       list open shells and show the current shell',
            '  manager new [name]           open a new shell (alias: manage new [name])',
            '  manager remove <shell_id>    close an open shell by ID or name',
            '  manager get <shell_id>       get the latest output from a shell'
          ]
        };
    }
  }

  function getMobileWindowRect(centerX, centerY) {
    const width = Math.min(414, Math.max(260, window.innerWidth - 24));
    const height = Math.min(760, Math.max(280, window.innerHeight - 52));
    const targetCx = typeof centerX === 'number' ? centerX : window.innerWidth / 2;
    const targetCy = typeof centerY === 'number' ? centerY : (window.innerHeight - 36) / 2;
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const maxTop = Math.max(8, window.innerHeight - height - 44);
    const left = Math.min(Math.max(8, Math.round(targetCx - width / 2)), maxLeft);
    const top = Math.min(Math.max(8, Math.round(targetCy - height / 2)), maxTop);
    return { left: left, top: top, width: width, height: height };
  }

  function openMobileWindow(pushUpFrom) {
    recordAppUse('mobile');
    let simGrid = null;
    let simClock = null;
    let simHomeView = null;
    let simFrameWrap = null;
    let simStatsWrap = null;
    let simStatsCtrl = null;
    let simIframe = null;
    let simStatusTitle = null;
    let simHomeBtn = null;
    let simOpenTabBtn = null;
    let simSettingsBtn = null;
    let simSettingsMenu = null;
    let simAuthStatusEl = null;
    let simAuthAccountBtn = null;
    let simAuthSignInBtn = null;
    let simAuthLogoutBtn = null;
    let simActiveApp = null;
    let simResizeObserver = null;
    let simPager = null;
    let simMobileSwitcher = null;
    const simSessionHolder = { session: null, seq: 0 };

    const syncSimAuthUI = function () {
      const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
      const inOrg = isUserInOrganization(user);
      if (simAuthStatusEl) simAuthStatusEl.textContent = user ? ('Signed in: ' + user.username) : 'Guest';
      if (simAuthAccountBtn) {
        simAuthAccountBtn.hidden = false;
        simAuthAccountBtn.textContent = inOrg ? 'Org Settings' : 'Account Settings';
      }
      if (simAuthSignInBtn) simAuthSignInBtn.hidden = Boolean(user);
      if (simAuthLogoutBtn) simAuthLogoutBtn.hidden = !user;
    };

    const showHome = function () {
      if (simMobileSwitcher) {
        simMobileSwitcher.goHome();
        return;
      }
      if (simActiveAppSlug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
        window.RCSecureStore.closeAppScope(simActiveAppSlug);
      }
      simActiveAppSlug = null;
      simActiveApp = null;
      simStatsOpen = false;
      revokeSessionHolder(simSessionHolder);
      if (simIframe) simIframe.src = 'about:blank';
      if (simFrameWrap) simFrameWrap.hidden = true;
      if (simStatsWrap) {
        simStatsWrap.hidden = true;
        if (simStatsCtrl) {
          simStatsCtrl.destroy();
          simStatsCtrl = null;
        }
        simStatsWrap.textContent = '';
      }
      if (simHomeView) simHomeView.hidden = false;
      if (simStatusTitle) simStatusTitle.textContent = 'carn.si/apps';
      if (simHomeBtn) simHomeBtn.hidden = true;
      if (simOpenTabBtn) simOpenTabBtn.hidden = true;
      requestAnimationFrame(function () {
        if (simPager) simPager.fit();
      });
    };

    const populateSimGrid = function () {
      if (!simGrid) return;
      const apps = getUnhiddenApps().filter(function (a) {
        return a && !isAppHiddenOnMobile(a.slug);
      }).sort(function (a, b) {
        return a.title.localeCompare(b.title);
      });
      if (state.apps.length === 0) {
        simGrid.textContent = '';
        const empty = document.createElement('div');
        empty.className = 'apps-empty mono';
        empty.textContent = 'Loading applications...';
        simGrid.appendChild(empty);
        return;
      }
      const tiles = [];
      apps.forEach(function (app) {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'mobile-app-tile phone-sim-tile';
        tile.setAttribute('role', 'listitem');
        tile.title = 'Open ' + app.title;

        const iconBox = document.createElement('span');
        iconBox.className = 'mobile-app-icon';
        iconBox.appendChild(createAppIconVisual(app, 28, 'mobile-app-icon-img'));

        const label = document.createElement('span');
        label.className = 'mobile-app-label';
        label.textContent = app.title;

        tile.appendChild(iconBox);
        tile.appendChild(label);
        tile.addEventListener('click', function () {
          if (simSettingsMenu) {
            simSettingsMenu.hidden = true;
            if (simSettingsBtn) simSettingsBtn.setAttribute('aria-expanded', 'false');
          }
          promptAuthThen(app.slug, app.title || app.slug, function () {
            if (simMobileSwitcher) {
              recordAppUse(app.slug);
              simMobileSwitcher.openApp({
                slug: app.slug,
                title: app.title || app.slug,
                app: app,
                mount: function (slotBody) {
                  if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug) {
                    window.RCSecureStore.openAppScope(app.slug);
                  }
                  const frame = document.createElement('iframe');
                  frame.className = 'app-win-iframe phone-sim-iframe';
                  frame.title = (app.title || app.slug) + ' viewport';
                  frame.loading = 'eager';
                  bindIframeStatsListeners(frame, function () { return app.slug; });
                  slotBody.appendChild(frame);
                  const holder = { session: null, seq: 0 };
                  mountIframeForApp(frame, app, holder);
                  return {
                    iframe: frame,
                    destroy: function () {
                      revokeSessionHolder(holder);
                      if (window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function' && app.slug) {
                        window.RCSecureStore.closeAppScope(app.slug);
                      }
                    }
                  };
                }
              });
              return;
            }
            if (simActiveAppSlug && simActiveAppSlug !== app.slug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
              window.RCSecureStore.closeAppScope(simActiveAppSlug);
            }
            if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug && simActiveAppSlug !== app.slug) {
              window.RCSecureStore.openAppScope(app.slug);
            }
            recordAppUse(app.slug);
            simActiveAppSlug = app.slug;
            simActiveApp = app;
            simStatsOpen = false;
            if (simStatsWrap) {
              simStatsWrap.hidden = true;
              if (simStatsCtrl) {
                simStatsCtrl.destroy();
                simStatsCtrl = null;
              }
              simStatsWrap.textContent = '';
            }
            if (simIframe) mountIframeForApp(simIframe, app, simSessionHolder);
            if (simHomeView) simHomeView.hidden = true;
            if (simFrameWrap) simFrameWrap.hidden = false;
            if (simStatusTitle) simStatusTitle.textContent = app.title;
            if (simHomeBtn) simHomeBtn.hidden = false;
            if (simOpenTabBtn) simOpenTabBtn.hidden = isInstalledApp(app) || !app.url;
          });
        });
        tiles.push(tile);
      });

      const msgTile = document.createElement('a');
      msgTile.className = 'mobile-app-tile';
      msgTile.setAttribute('role', 'listitem');
      msgTile.href = 'https://discord.com/invite/GhMc5qKvJ9';
      msgTile.target = '_blank';
      msgTile.rel = 'noopener noreferrer';

      const msgIconBox = document.createElement('span');
      msgIconBox.className = 'mobile-app-icon';
      msgIconBox.appendChild(createAppIconSvg('messaging', 28));

      const msgLabel = document.createElement('span');
      msgLabel.className = 'mobile-app-label';
      msgLabel.textContent = 'Messaging';

      msgTile.appendChild(msgIconBox);
      msgTile.appendChild(msgLabel);
      tiles.push(msgTile);

      const statsTile = document.createElement('button');
      statsTile.type = 'button';
      statsTile.className = 'mobile-app-tile phone-sim-tile';
      statsTile.setAttribute('role', 'listitem');
      statsTile.title = 'Open Statistics';
      statsTile.setAttribute('aria-label', 'Open Statistics');

      const statsIconBox = document.createElement('span');
      statsIconBox.className = 'mobile-app-icon';
      statsIconBox.appendChild(createAppIconSvg('statistics', 28));

      const statsLabel = document.createElement('span');
      statsLabel.className = 'mobile-app-label';
      statsLabel.textContent = 'Statistics';

      statsTile.appendChild(statsIconBox);
      statsTile.appendChild(statsLabel);
      statsTile.addEventListener('click', function () {
        if (simSettingsMenu) {
          simSettingsMenu.hidden = true;
          if (simSettingsBtn) simSettingsBtn.setAttribute('aria-expanded', 'false');
        }
        if (simMobileSwitcher) {
          recordAppUse('statistics');
          simMobileSwitcher.openApp({
            slug: 'statistics',
            title: 'Statistics',
            iconKind: 'statistics',
            mount: function (slotBody) {
              const ctrl = buildStatisticsView({ compact: true });
              slotBody.appendChild(ctrl.el);
              return {
                destroy: function () {
                  ctrl.destroy();
                }
              };
            }
          });
          return;
        }
        if (simActiveAppSlug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
          window.RCSecureStore.closeAppScope(simActiveAppSlug);
        }
        recordAppUse('statistics');
        simActiveAppSlug = null;
        simActiveApp = null;
        simStatsOpen = true;
        revokeSessionHolder(simSessionHolder);
        if (simIframe) simIframe.src = 'about:blank';
        if (simFrameWrap) simFrameWrap.hidden = true;
        if (simHomeView) simHomeView.hidden = true;
        if (simStatsWrap) {
          simStatsWrap.textContent = '';
          if (simStatsCtrl) simStatsCtrl.destroy();
          simStatsCtrl = buildStatisticsView({ compact: true });
          simStatsWrap.appendChild(simStatsCtrl.el);
          simStatsWrap.hidden = false;
        }
        if (simStatusTitle) simStatusTitle.textContent = 'Statistics';
        if (simHomeBtn) simHomeBtn.hidden = false;
        if (simOpenTabBtn) simOpenTabBtn.hidden = true;
      });
      tiles.push(statsTile);

      const filesSimTile = document.createElement('button');
      filesSimTile.type = 'button';
      filesSimTile.className = 'mobile-app-tile phone-sim-tile';
      filesSimTile.setAttribute('role', 'listitem');
      filesSimTile.title = 'Open Files';
      filesSimTile.setAttribute('aria-label', 'Open Files');
      const filesSimIconBox = document.createElement('span');
      filesSimIconBox.className = 'mobile-app-icon';
      filesSimIconBox.appendChild(createAppIconSvg('files', 28));
      const filesSimLabel = document.createElement('span');
      filesSimLabel.className = 'mobile-app-label';
      filesSimLabel.textContent = 'Files';
      filesSimTile.appendChild(filesSimIconBox);
      filesSimTile.appendChild(filesSimLabel);
      filesSimTile.addEventListener('click', function () {
        if (simSettingsMenu) {
          simSettingsMenu.hidden = true;
          if (simSettingsBtn) simSettingsBtn.setAttribute('aria-expanded', 'false');
        }
        openFilesWindow();
      });
      tiles.push(filesSimTile);

      const amSimTile = document.createElement('button');
      amSimTile.type = 'button';
      amSimTile.className = 'mobile-app-tile phone-sim-tile';
      amSimTile.setAttribute('role', 'listitem');
      amSimTile.title = 'Open Manager';
      amSimTile.setAttribute('aria-label', 'Open Manager');
      const amSimIconBox = document.createElement('span');
      amSimIconBox.className = 'mobile-app-icon';
      amSimIconBox.appendChild(createAppIconSvg('manager', 28));
      const amSimLabel = document.createElement('span');
      amSimLabel.className = 'mobile-app-label';
      amSimLabel.textContent = 'Manager';
      amSimTile.appendChild(amSimIconBox);
      amSimTile.appendChild(amSimLabel);
      amSimTile.addEventListener('click', function () {
        if (simSettingsMenu) {
          simSettingsMenu.hidden = true;
          if (simSettingsBtn) simSettingsBtn.setAttribute('aria-expanded', 'false');
        }
        openAppManagerWindow();
      });
      tiles.push(amSimTile);

      const mpSimTile = document.createElement('button');
      mpSimTile.type = 'button';
      mpSimTile.className = 'mobile-app-tile phone-sim-tile';
      mpSimTile.setAttribute('role', 'listitem');
      mpSimTile.title = 'Open Marketplace';
      mpSimTile.setAttribute('aria-label', 'Open Marketplace');
      const mpSimIconBox = document.createElement('span');
      mpSimIconBox.className = 'mobile-app-icon';
      mpSimIconBox.appendChild(createAppIconSvg('marketplace', 28));
      const mpSimLabel = document.createElement('span');
      mpSimLabel.className = 'mobile-app-label';
      mpSimLabel.textContent = 'Marketplace';
      mpSimTile.appendChild(mpSimIconBox);
      mpSimTile.appendChild(mpSimLabel);
      mpSimTile.addEventListener('click', function () {
        if (simSettingsMenu) {
          simSettingsMenu.hidden = true;
          if (simSettingsBtn) simSettingsBtn.setAttribute('aria-expanded', 'false');
        }
        openMarketplaceWindow();
      });
      tiles.push(mpSimTile);

      if (simPager) {
        simPager.render(tiles);
      }
    };

    const syncSimClock = function () {
      if (!simClock) return;
      const d = new Date();
      simClock.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    };

    openDesktopWindow(
      {
        slug: 'mobile',
        title: 'Mobile'
      },
      'mobile',
      {
        mobileOnly: true,
        hideOpenTab: true,
        pushUpFrom: pushUpFrom || null,
        onReopen: function () {
          populateSimGrid();
          syncSimClock();
          requestAnimationFrame(function () {
            if (simPager) simPager.fit();
          });
        },
        onClose: function () {
          if (simResizeObserver) {
            simResizeObserver.disconnect();
            simResizeObserver = null;
          }
          if (simPager) {
            simPager.destroy();
            simPager = null;
          }
          if (simActiveAppSlug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
            window.RCSecureStore.closeAppScope(simActiveAppSlug);
          }
          if (simMobileSwitcher) {
            simMobileSwitcher.destroy();
            simMobileSwitcher = null;
          }
          mobileSimRefreshGrid = null;
          mobileSimShowHome = null;
          mobileSimSyncAuth = null;
          mobileSimCloseProtected = null;
          simActiveAppSlug = null;
          simActiveApp = null;
          simStatsOpen = false;
          if (simStatsCtrl) {
            simStatsCtrl.destroy();
            simStatsCtrl = null;
          }
          revokeSessionHolder(simSessionHolder);
          if (simIframe) simIframe.src = 'about:blank';
        },
        buildBody: function (body) {
          const well = document.createElement('div');
          well.className = 'app-win-frame-well phone-sim-well';

          const screen = document.createElement('div');
          screen.className = 'phone-sim-screen';
          applyMobileStyleToElement(screen, activeMobileStyle, activeMobilePalette);

          const statusBar = document.createElement('header');
          statusBar.className = 'mobile-status-bar phone-sim-status-bar';
          const statusLeft = document.createElement('div');
          statusLeft.className = 'mobile-status-left';
          const glyph = document.createElement('img');
          glyph.className = 'titlebar-glyph';
          glyph.src = '../assets/apps-icon.png';
          glyph.alt = '';
          glyph.width = 12;
          glyph.height = 12;
          glyph.setAttribute('aria-hidden', 'true');
          simStatusTitle = document.createElement('span');
          simStatusTitle.className = 'mobile-status-title';
          simStatusTitle.textContent = 'carn.si/apps';
          statusLeft.appendChild(glyph);
          statusLeft.appendChild(simStatusTitle);

          simClock = document.createElement('span');
          simClock.className = 'mobile-clock mono';
          simClock.textContent = '--:--';
          statusBar.appendChild(statusLeft);
          statusBar.appendChild(simClock);

          simHomeView = document.createElement('div');
          simHomeView.className = 'phone-sim-home';
          simGrid = document.createElement('div');
          simGrid.className = 'mobile-apps-grid phone-sim-grid';
          simGrid.setAttribute('role', 'list');
          simGrid.setAttribute('aria-label', 'Applications');
          simHomeView.appendChild(simGrid);
          simPager = createMobilePagerController(simGrid);

          simFrameWrap = document.createElement('div');
          simFrameWrap.className = 'phone-sim-iframe-wrap';
          simFrameWrap.hidden = true;
          simIframe = document.createElement('iframe');
          simIframe.className = 'app-win-iframe phone-sim-iframe';
          simIframe.title = 'Mobile application viewport';
          simIframe.loading = 'eager';
          bindIframeStatsListeners(simIframe, function () { return simActiveAppSlug; });
          simFrameWrap.appendChild(simIframe);

          simStatsWrap = document.createElement('div');
          simStatsWrap.className = 'phone-sim-stats-wrap';
          simStatsWrap.hidden = true;

          const dock = document.createElement('nav');
          dock.className = 'mobile-dock phone-sim-dock';
          dock.setAttribute('aria-label', 'Mobile Dock');

          simHomeBtn = document.createElement('button');
          simHomeBtn.type = 'button';
          simHomeBtn.className = 'mobile-dock-btn';
          simHomeBtn.hidden = true;
          simHomeBtn.title = 'Home';
          simHomeBtn.setAttribute('aria-label', 'Home');
          simHomeBtn.appendChild(createMobileHomeIconSvg(14));
          simHomeBtn.addEventListener('click', showHome);

          simOpenTabBtn = document.createElement('button');
          simOpenTabBtn.type = 'button';
          simOpenTabBtn.className = 'mobile-dock-btn';
          simOpenTabBtn.hidden = true;
          simOpenTabBtn.title = 'Open App Page';
          simOpenTabBtn.setAttribute('aria-label', 'Open App Page');
          simOpenTabBtn.appendChild(createOpenPageIconSvg(14));
          simOpenTabBtn.addEventListener('click', function () {
            if (simActiveApp && !isInstalledApp(simActiveApp) && simActiveApp.url) {
              openAppInNewWindow(simActiveApp);
            }
          });

          const settingsWrap = document.createElement('div');
          settingsWrap.className = 'mobile-dock-settings-wrap';

          simSettingsBtn = document.createElement('button');
          simSettingsBtn.type = 'button';
          simSettingsBtn.className = 'mobile-dock-btn';
          simSettingsBtn.setAttribute('aria-haspopup', 'true');
          simSettingsBtn.setAttribute('aria-expanded', 'false');
          const gear = createSvgEl('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' });
          [
            { x: 6, y: 1, w: 4, h: 2 },
            { x: 6, y: 13, w: 4, h: 2 },
            { x: 1, y: 6, w: 2, h: 4 },
            { x: 13, y: 6, w: 2, h: 4 },
            { x: 3, y: 3, w: 2, h: 2 },
            { x: 11, y: 3, w: 2, h: 2 },
            { x: 3, y: 11, w: 2, h: 2 },
            { x: 11, y: 11, w: 2, h: 2 },
            { x: 4, y: 3, w: 8, h: 10 },
            { x: 3, y: 4, w: 10, h: 8 }
          ].forEach(function (r) {
            gear.appendChild(createSvgEl('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: 'currentColor' }));
          });
          gear.appendChild(createSvgEl('rect', { x: 6, y: 6, width: 4, height: 4, fill: 'var(--d-surface)' }));
          const settingsLabel = document.createElement('span');
          settingsLabel.textContent = 'Settings';
          simSettingsBtn.appendChild(gear);
          simSettingsBtn.appendChild(settingsLabel);

          simSettingsMenu = document.createElement('div');
          simSettingsMenu.className = 'menu-dropdown mobile-settings-menu phone-sim-settings-menu';
          simSettingsMenu.setAttribute('role', 'menu');
          simSettingsMenu.hidden = true;

          simAuthStatusEl = document.createElement('div');
          simAuthStatusEl.className = 'menu-action mono';
          simAuthStatusEl.setAttribute('role', 'presentation');
          simAuthStatusEl.textContent = 'Guest';
          simSettingsMenu.appendChild(simAuthStatusEl);

          simAuthAccountBtn = document.createElement('button');
          simAuthAccountBtn.type = 'button';
          simAuthAccountBtn.className = 'menu-action';
          simAuthAccountBtn.setAttribute('role', 'menuitem');
          simAuthAccountBtn.textContent = 'Account';
          simAuthAccountBtn.hidden = true;
          simAuthAccountBtn.addEventListener('click', function () {
            simSettingsMenu.hidden = true;
            simSettingsBtn.setAttribute('aria-expanded', 'false');
            closeAllMenus();
            openSettingsModal('org');
          });
          simSettingsMenu.appendChild(simAuthAccountBtn);

          simAuthSignInBtn = document.createElement('button');
          simAuthSignInBtn.type = 'button';
          simAuthSignInBtn.className = 'menu-action';
          simAuthSignInBtn.setAttribute('role', 'menuitem');
          simAuthSignInBtn.textContent = 'Sign In';
          simAuthSignInBtn.addEventListener('click', function () {
            simSettingsMenu.hidden = true;
            simSettingsBtn.setAttribute('aria-expanded', 'false');
            closeAllMenus();
            if (window.RCLoginUI) window.RCLoginUI.requireAuthModal({ appTitle: 'carn.si/apps' });
          });
          simSettingsMenu.appendChild(simAuthSignInBtn);

          simAuthLogoutBtn = document.createElement('button');
          simAuthLogoutBtn.type = 'button';
          simAuthLogoutBtn.className = 'menu-action';
          simAuthLogoutBtn.setAttribute('role', 'menuitem');
          simAuthLogoutBtn.textContent = 'Logout';
          simAuthLogoutBtn.hidden = true;
          simAuthLogoutBtn.addEventListener('click', function () {
            simSettingsMenu.hidden = true;
            simSettingsBtn.setAttribute('aria-expanded', 'false');
            closeAllMenus();
            if (window.RCSession) window.RCSession.logout();
            if (window.RCLoginUI) window.RCLoginUI.showStartupLogin();
          });
          simSettingsMenu.appendChild(simAuthLogoutBtn);

          const menuActions = [
            { label: 'Force Refresh', action: 'rescan-fresh' },
            { label: 'About', action: 'toggle-about' }
          ];
          menuActions.forEach(function (item) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'menu-action';
            btn.setAttribute('role', 'menuitem');
            btn.setAttribute('data-action', item.action);
            btn.textContent = item.label;
            btn.addEventListener('click', function () {
              simSettingsMenu.hidden = true;
              simSettingsBtn.setAttribute('aria-expanded', 'false');
              closeAllMenus();
              handleMenuAction(item.action, 'mobile');
            });
            simSettingsMenu.appendChild(btn);
          });

          simSettingsBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            const open = simSettingsMenu.hidden;
            simSettingsMenu.hidden = !open;
            simSettingsBtn.setAttribute('aria-expanded', String(open));
          });

          screen.addEventListener('click', function (e) {
            if (!simSettingsMenu.hidden && !settingsWrap.contains(e.target)) {
              simSettingsMenu.hidden = true;
              simSettingsBtn.setAttribute('aria-expanded', 'false');
            }
          });

          settingsWrap.appendChild(simSettingsBtn);
          settingsWrap.appendChild(simSettingsMenu);
          dock.appendChild(simHomeBtn);
          dock.appendChild(simOpenTabBtn);
          dock.appendChild(settingsWrap);

          screen.appendChild(statusBar);
          screen.appendChild(simHomeView);
          screen.appendChild(simFrameWrap);
          screen.appendChild(simStatsWrap);
          screen.appendChild(dock);
          well.appendChild(screen);
          body.appendChild(well);

          if (typeof ResizeObserver === 'function') {
            simResizeObserver = new ResizeObserver(function () {
              if (simPager) simPager.fit();
            });
            simResizeObserver.observe(simHomeView);
          }

          if (window.RCMobileSwitcher && typeof window.RCMobileSwitcher.create === 'function') {
            simMobileSwitcher = window.RCMobileSwitcher.create({
              screenEl: screen,
              isSimulator: true,
              autoCloseMs: 5000,
              createIconEl: function (descriptor) {
                if (descriptor && descriptor.iconKind) {
                  return createAppIconSvg(descriptor.iconKind, 16);
                }
                if (descriptor && descriptor.app) {
                  return createAppIconVisual(descriptor.app, 16, 'mobile-app-icon-img');
                }
                return null;
              },
              onActiveChange: function (slug, descriptor) {
                if (slug === 'statistics') {
                  simActiveAppSlug = null;
                  simActiveApp = null;
                  simStatsOpen = true;
                  if (simHomeView) simHomeView.hidden = true;
                  if (simStatusTitle) simStatusTitle.textContent = 'Statistics';
                  if (simHomeBtn) simHomeBtn.hidden = false;
                  if (simOpenTabBtn) simOpenTabBtn.hidden = true;
                } else if (slug && descriptor) {
                  simActiveAppSlug = slug;
                  simActiveApp = descriptor.app || null;
                  simStatsOpen = false;
                  if (simHomeView) simHomeView.hidden = true;
                  if (simStatusTitle) simStatusTitle.textContent = descriptor.title || slug;
                  if (simHomeBtn) simHomeBtn.hidden = false;
                  if (simOpenTabBtn) simOpenTabBtn.hidden = !simActiveApp || isInstalledApp(simActiveApp) || !simActiveApp.url;
                } else {
                  simActiveAppSlug = null;
                  simActiveApp = null;
                  simStatsOpen = false;
                  if (simStatusTitle) simStatusTitle.textContent = 'carn.si/apps';
                  if (simHomeBtn) simHomeBtn.hidden = true;
                  if (simOpenTabBtn) simOpenTabBtn.hidden = true;
                }
              },
              onHome: function () {
                if (simHomeView) simHomeView.hidden = false;
                requestAnimationFrame(function () {
                  if (simPager) simPager.fit();
                });
              }
            });
          }

          mobileSimRefreshGrid = populateSimGrid;
          mobileSimShowHome = showHome;
          mobileSimSyncAuth = syncSimAuthUI;
          mobileSimCloseProtected = function () {
            if (!simMobileSwitcher) return;
            simMobileSwitcher.closeAll({
              clearScreenshots: true,
              predicate: function (desc) {
                const a = desc && desc.app;
                const s = desc && desc.slug;
                return Boolean(
                  (a && isInstalledApp(a)) ||
                  (s && window.RCProtectedApps && window.RCProtectedApps.isProtectedApp(s))
                );
              }
            });
          };
          syncSimAuthUI();
          populateSimGrid();
          syncSimClock();
        }
      }
    );
  }

  /* --------------------------------------------------------------------------
     Activity Monitor (Real-time Running Apps, Memory, Hardware & Database)
     -------------------------------------------------------------------------- */

  const APP_ACTIVITY_FALLBACK_KEY = 'carnsi_apps_activity_v1';
  const APP_ACTIVITY_SAVE_INTERVAL_MS = 30000;
  const activityDb = Object.create(null);
  const dirtyActivitySlugs = new Set();
  const activityListeners = new Set();
  const processStartTimes = new Map();
  let activityDbEpoch = 0;
  let activityIntervalId = null;
  let activityLastTickAt = Date.now();
  let activityLastSaveAt = 0;
  let activityLastSnapshot = [];
  let cachedGpuLabel = null;
  let lastEventLoopLagMs = 0;
  let activityRafProbeActive = false;

  function getHardwareInfo() {
    const cores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
      ? navigator.hardwareConcurrency
      : null;
    const deviceMemGb = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0
      ? navigator.deviceMemory
      : null;
    if (cachedGpuLabel === null) {
      cachedGpuLabel = 'WebGL N/A';
      try {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (gl) {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const raw = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
          if (raw) {
            cachedGpuLabel = String(raw).replace(/^ANGLE\s*\([^,]*,\s*/i, '').replace(/,\s*OpenGL.*$/i, '').replace(/\)$/, '').trim().slice(0, 32);
          } else {
            cachedGpuLabel = 'WebGL';
          }
        }
      } catch (_err) {
        cachedGpuLabel = 'WebGL';
      }
    }
    const parts = [];
    if (cores) parts.push(cores + 'C');
    if (deviceMemGb) parts.push(deviceMemGb + 'GB RAM');
    if (cachedGpuLabel && cachedGpuLabel !== 'WebGL N/A') parts.push(cachedGpuLabel);
    return {
      cores: cores,
      deviceMemGb: deviceMemGb,
      gpu: cachedGpuLabel,
      summary: parts.length ? parts.join(' / ') : 'Browser Runtime'
    };
  }

  function startEventLoopProbe() {
    if (activityRafProbeActive || activityListeners.size === 0 || document.visibilityState === 'hidden') return;
    activityRafProbeActive = true;
    let lastTs = performance.now();
    const tick = function (now) {
      if (activityListeners.size === 0 || document.visibilityState === 'hidden') {
        activityRafProbeActive = false;
        return;
      }
      const delta = now - lastTs;
      lastTs = now;
      // Smooth deviation above 16.67ms 60Hz frame budget
      const lag = Math.max(0, delta - 16.67);
      lastEventLoopLagMs = lastEventLoopLagMs * 0.7 + lag * 0.3;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function measureIframeDomNodes(iframe) {
    if (!iframe) return 0;
    try {
      const doc = iframe.contentDocument;
      if (doc && doc.getElementsByTagName) {
        return doc.getElementsByTagName('*').length;
      }
    } catch (_err) {
      // Cross-origin iframe
    }
    return 0;
  }

  function ensureActivityRow(slug, title) {
    if (!slug) return null;
    if (!activityDb[slug]) {
      activityDb[slug] = {
        slug: slug,
        title: title || getAppStatTitle(slug),
        samples: 0,
        avgMemoryMb: 0,
        peakMemoryMb: 0,
        lastMemoryMb: 0,
        avgCpuPct: 0,
        peakCpuPct: 0,
        lastCpuPct: 0,
        totalUptimeMs: 0,
        hardware: '',
        lastSeen: 0,
        lastStatus: 'Closed'
      };
    } else if (title && title !== slug) {
      activityDb[slug].title = title;
    }
    return activityDb[slug];
  }

  function mergeActivityRow(slug, row) {
    if (!slug || !row || typeof row !== 'object') return false;
    const entry = ensureActivityRow(slug, typeof row.title === 'string' ? row.title : '');
    if (!entry) return false;
    const incomingSamples = Math.max(0, Math.floor(Number(row.samples) || 0));
    if (incomingSamples > entry.samples) {
      entry.samples = incomingSamples;
      entry.avgMemoryMb = Math.max(0, Number(row.avgMemoryMb) || 0);
      entry.avgCpuPct = Math.max(0, Number(row.avgCpuPct) || 0);
      entry.lastMemoryMb = Math.max(0, Number(row.lastMemoryMb) || 0);
      entry.lastCpuPct = Math.max(0, Number(row.lastCpuPct) || 0);
      entry.lastSeen = Math.max(entry.lastSeen, Math.floor(Number(row.lastSeen) || 0));
      entry.lastStatus = typeof row.lastStatus === 'string' ? row.lastStatus : entry.lastStatus;
      entry.hardware = typeof row.hardware === 'string' ? row.hardware : entry.hardware;
      entry.peakMemoryMb = Math.max(entry.peakMemoryMb, Number(row.peakMemoryMb) || 0);
      entry.peakCpuPct = Math.max(entry.peakCpuPct, Number(row.peakCpuPct) || 0);
      entry.totalUptimeMs = Math.max(entry.totalUptimeMs, Math.floor(Number(row.totalUptimeMs) || 0));
      return true;
    }
    return false;
  }

  function loadActivityDb() {
    try {
      const raw = localStorage.getItem(APP_ACTIVITY_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          Object.keys(parsed).forEach(function (slug) {
            mergeActivityRow(slug, parsed[slug]);
          });
        }
      }
    } catch (_err) {
      // Ignore malformed/blocked localStorage
    }
    const startEpoch = activityDbEpoch;
    openAppUsesDb().then(function (db) {
      if (!db.objectStoreNames.contains(APP_ACTIVITY_STORE)) {
        db.close();
        return;
      }
      const tx = db.transaction(APP_ACTIVITY_STORE, 'readonly');
      const req = tx.objectStore(APP_ACTIVITY_STORE).getAll();
      req.onsuccess = function () {
        db.close();
        if (startEpoch !== activityDbEpoch) return;
        const rows = Array.isArray(req.result) ? req.result : [];
        let changed = false;
        rows.forEach(function (row) {
          if (row && row.slug && mergeActivityRow(row.slug, row)) changed = true;
        });
        if (changed) notifyActivityListeners();
      };
      req.onerror = function () { db.close(); };
    }).catch(function () {
      // IndexedDB unavailable; localStorage remains active
    });
  }

  function saveActivityDb(force) {
    const now = Date.now();
    if (!force && now - activityLastSaveAt < APP_ACTIVITY_SAVE_INTERVAL_MS) return;
    if (dirtyActivitySlugs.size === 0) return;
    activityLastSaveAt = now;
    const plain = {};
    const records = [];
    const slugsToPersist = Array.from(dirtyActivitySlugs);
    dirtyActivitySlugs.clear();
    Object.keys(activityDb).forEach(function (slug) {
      const r = activityDb[slug];
      plain[slug] = {
        slug: slug,
        title: r.title || getAppStatTitle(slug),
        samples: r.samples,
        avgMemoryMb: Number(r.avgMemoryMb.toFixed(2)),
        peakMemoryMb: Number(r.peakMemoryMb.toFixed(2)),
        lastMemoryMb: Number(r.lastMemoryMb.toFixed(2)),
        avgCpuPct: Number(r.avgCpuPct.toFixed(2)),
        peakCpuPct: Number(r.peakCpuPct.toFixed(2)),
        lastCpuPct: Number(r.lastCpuPct.toFixed(2)),
        totalUptimeMs: Math.round(r.totalUptimeMs),
        hardware: r.hardware || '',
        lastSeen: r.lastSeen,
        lastStatus: r.lastStatus || 'Closed'
      };
    });
    slugsToPersist.forEach(function (slug) {
      if (plain[slug]) records.push(plain[slug]);
    });
    try {
      localStorage.setItem(APP_ACTIVITY_FALLBACK_KEY, JSON.stringify(plain));
    } catch (_err) {
      // Ignore quota/storage errors
    }
    if (records.length === 0) return;
    openAppUsesDb().then(function (db) {
      try {
        if (!db.objectStoreNames.contains(APP_ACTIVITY_STORE)) {
          db.close();
          return;
        }
        const tx = db.transaction(APP_ACTIVITY_STORE, 'readwrite');
        const store = tx.objectStore(APP_ACTIVITY_STORE);
        records.forEach(function (rec) { store.put(rec); });
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Fallback already persisted
    });
  }

  function exportActivityDbJson() {
    sampleActivityMetrics(true);
    const rows = getActivityDbRows().sort(function (a, b) {
      return (b.samples - a.samples) || a.title.localeCompare(b.title);
    });
    const payload = {
      generatedAt: new Date().toISOString(),
      hardware: getHardwareInfo(),
      memoryApi: Boolean(performance && performance.memory),
      applications: rows
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'carnsi-activity-monitor.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    addLog('Exported activity monitor database JSON');
  }

  function resetActivityDb() {
    activityDbEpoch += 1;
    dirtyActivitySlugs.clear();
    Object.keys(activityDb).forEach(function (slug) {
      delete activityDb[slug];
    });
    try {
      localStorage.removeItem(APP_ACTIVITY_FALLBACK_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
    openAppUsesDb().then(function (db) {
      try {
        if (!db.objectStoreNames.contains(APP_ACTIVITY_STORE)) {
          db.close();
          return;
        }
        const tx = db.transaction(APP_ACTIVITY_STORE, 'readwrite');
        tx.objectStore(APP_ACTIVITY_STORE).clear();
        tx.oncomplete = function () { db.close(); };
        tx.onerror = function () { db.close(); };
      } catch (_err) {
        db.close();
      }
    }).catch(function () {
      // Ignore IndexedDB errors
    });
    notifyActivityListeners();
    addLog('Cleared activity monitor database');
  }

  function getActivityDbRows() {
    return Object.keys(activityDb).map(function (slug) {
      return Object.assign({}, activityDb[slug]);
    });
  }

  function notifyActivityListeners() {
    activityListeners.forEach(function (fn) {
      try {
        fn();
      } catch (_err) {
        // Ignore listener errors
      }
    });
  }

  function sampleActivityMetrics(forceSave) {
    if (!forceSave && activityListeners.size === 0) {
      if (externalAppWindows.size > 0) pruneClosedExternalWindows();
      return null;
    }
    const now = Date.now();
    const dtMs = Math.max(0, Math.min(15000, now - activityLastTickAt));
    activityLastTickAt = now;

    const hw = getHardwareInfo();
    const memMeasured = Boolean(performance && performance.memory && performance.memory.usedJSHeapSize > 0);
    const totalHeapMb = memMeasured
      ? performance.memory.usedJSHeapSize / (1024 * 1024)
      : null;

    const runningKeys = new Set();
    const procs = [];

    // Main desktop shell process
    if (!processStartTimes.has('apps')) processStartTimes.set('apps', now);
    const mainDomNodes = document.getElementsByTagName('*').length;
    runningKeys.add('apps');
    procs.push({
      key: 'apps',
      slug: 'apps',
      title: 'carn.si/apps',
      status: (!activeWindowKey && dom.retroWinFrame && !dom.retroWinFrame.classList.contains('is-closed')) ? 'Active' : 'Running',
      domNodes: mainDomNodes,
      weight: 1.4,
      closable: false,
      closeFn: null,
      uptimeMs: now - processStartTimes.get('apps'),
      hwDetail: 'DOM ' + mainDomNodes + (hw.cores ? ' / ' + hw.cores + 'C' : '')
    });

    // All open desktop windows (apps, Statistics, Activity Monitor, Shell, VMs, Mobile sim)
    openAppWindows.forEach(function (win, winKey) {
      const slug = (win.app && win.app.slug) ? win.app.slug : winKey;
      const title = (win.app && win.app.title) ? win.app.title : getAppStatTitle(slug);
      if (!processStartTimes.has(winKey)) processStartTimes.set(winKey, now);
      const status = win.isMinimized ? 'Minimized' : (activeWindowKey === winKey ? 'Active' : 'Running');
      const iframeNodes = measureIframeDomNodes(win.iframe);
      const weight = (status === 'Active' ? 2.2 : (status === 'Running' ? 1.1 : 0.35)) + (iframeNodes > 0 ? Math.min(2.5, iframeNodes / 600) : (win.iframe ? 0.8 : 0.25));
      runningKeys.add(winKey);
      procs.push({
        key: winKey,
        slug: slug,
        title: title,
        status: status,
        domNodes: iframeNodes,
        weight: weight,
        closable: winKey !== 'activity-monitor' && typeof win.closeWindow === 'function',
        closeFn: typeof win.closeWindow === 'function' ? win.closeWindow : null,
        uptimeMs: now - processStartTimes.get(winKey),
        hwDetail: iframeNodes > 0
          ? 'DOM ' + iframeNodes + (win.iframe ? ' / iframe' : '')
          : (win.iframe ? 'iframe / ' + hw.gpu : (hw.cores ? hw.cores + 'C thread' : 'DOM view'))
      });
    });

    // All open external windows/tabs launched from carn.si/apps
    pruneClosedExternalWindows();
    externalAppWindows.forEach(function (entry, winKey) {
      if (!entry.win || entry.win.closed) return;
      if (!entry.hasHeartbeat) {
        bindExternalWindowFallback(entry);
        try {
          const extDoc = entry.win.document;
          if (extDoc && extDoc.getElementsByTagName) {
            entry.domNodes = extDoc.getElementsByTagName('*').length;
            entry.status = extDoc.visibilityState === 'hidden'
              ? 'Background'
              : (extDoc.hasFocus() ? 'Active' : 'Running');
          }
          if (entry.win.performance && entry.win.performance.memory && entry.win.performance.memory.usedJSHeapSize > 0) {
            entry.memoryMb = Number((entry.win.performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1));
            entry.memoryEstimated = false;
          }
        } catch (_err) {
          // Cross-origin without heartbeat yet
        }
      }
      if (!processStartTimes.has(winKey)) processStartTimes.set(winKey, entry.openedAt || now);
      const extNodes = entry.domNodes || 0;
      const extWeight = (entry.status === 'Active' ? 2.2 : (entry.status === 'Running' ? 1.1 : 0.45)) + (extNodes > 0 ? Math.min(2.5, extNodes / 600) : 0.8);
      runningKeys.add(winKey);
      const baseHw = entry.hwDetail && entry.hwDetail !== 'Window'
        ? entry.hwDetail
        : (extNodes > 0 ? 'DOM ' + extNodes : (hw.cores ? hw.cores + 'C' : hw.gpu));
      procs.push({
        key: winKey,
        slug: entry.slug,
        title: entry.title || getAppStatTitle(entry.slug),
        status: entry.status || 'Running',
        domNodes: extNodes,
        weight: extWeight,
        closable: true,
        closeFn: function () { closeExternalAppWindow(entry); },
        uptimeMs: entry.uptimeMs || (now - (entry.openedAt || now)),
        hwDetail: 'Window / ' + baseHw,
        externalMemoryMb: entry.memoryMb,
        externalMemoryEstimated: entry.memoryEstimated,
        externalCpuPct: entry.cpuPct
      });
    });

    // Clear uptime tracking for closed processes
    Array.from(processStartTimes.keys()).forEach(function (k) {
      if (!runningKeys.has(k)) processStartTimes.delete(k);
    });

    const totalWeight = procs.reduce(function (s, p) { return s + p.weight; }, 0) || 1;
    // shortcut: browser sandbox hides OS per-process CPU/RAM, so allocate measured heap/lag proportionally
    const baseCpuTotal = Math.min(96, Math.max(1.2, 1.5 + procs.length * 0.9 + lastEventLoopLagMs * 1.4));
    const effectiveTotalMemMb = totalHeapMb !== null
      ? totalHeapMb
      : (18 + procs.reduce(function (s, p) { return s + p.weight * 7.5; }, 0));

    const liveSlugs = new Set();
    procs.forEach(function (p) {
      const share = p.weight / totalWeight;
      if (typeof p.externalMemoryMb === 'number' && Number.isFinite(p.externalMemoryMb)) {
        p.memoryMb = Number(p.externalMemoryMb.toFixed(1));
        p.memoryEstimated = Boolean(p.externalMemoryEstimated);
      } else {
        p.memoryMb = Number((effectiveTotalMemMb * share).toFixed(1));
        p.memoryEstimated = !memMeasured;
      }
      if (typeof p.externalCpuPct === 'number' && Number.isFinite(p.externalCpuPct)) {
        p.cpuPct = Number(p.externalCpuPct.toFixed(1));
      } else {
        p.cpuPct = Number((baseCpuTotal * share).toFixed(1));
      }
      liveSlugs.add(p.slug);

      const rec = ensureActivityRow(p.slug, p.title);
      const n = rec.samples;
      rec.samples = n + 1;
      rec.avgMemoryMb = ((rec.avgMemoryMb * n) + p.memoryMb) / (n + 1);
      rec.peakMemoryMb = Math.max(rec.peakMemoryMb, p.memoryMb);
      rec.lastMemoryMb = p.memoryMb;
      rec.avgCpuPct = ((rec.avgCpuPct * n) + p.cpuPct) / (n + 1);
      rec.peakCpuPct = Math.max(rec.peakCpuPct, p.cpuPct);
      rec.lastCpuPct = p.cpuPct;
      rec.totalUptimeMs += dtMs;
      rec.hardware = p.hwDetail;
      rec.lastSeen = now;
      rec.lastStatus = p.status;
      dirtyActivitySlugs.add(p.slug);
    });

    Object.keys(activityDb).forEach(function (slug) {
      if (!liveSlugs.has(slug) && activityDb[slug].lastStatus !== 'Closed') {
        activityDb[slug].lastStatus = 'Closed';
        dirtyActivitySlugs.add(slug);
      }
    });

    activityLastSnapshot = procs;
    saveActivityDb(Boolean(forceSave));
    notifyActivityListeners();
    return {
      procs: procs,
      hardware: hw,
      totalMemoryMb: Number(effectiveTotalMemMb.toFixed(1)),
      totalCpuPct: Number(baseCpuTotal.toFixed(1)),
      memoryEstimated: !memMeasured
    };
  }

  function createBombIconSvg(size) {
    const px = size || 14;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(px));
    svg.setAttribute('height', String(px));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.classList.add('act-bomb-icon');

    const rects = [
      // Spark
      [12, 1, 1, 1], [14, 1, 1, 1], [13, 2, 1, 1], [11, 2, 1, 1],
      // Fuse
      [10, 3, 2, 1], [9, 4, 1, 1],
      // Cap / neck
      [6, 4, 3, 2],
      // Bomb body
      [4, 6, 7, 1],
      [3, 7, 9, 1],
      [2, 8, 11, 4],
      [3, 12, 9, 1],
      [4, 13, 7, 1],
      [5, 14, 5, 1]
    ];
    rects.forEach(function (r) {
      const el = document.createElementNS(ns, 'rect');
      el.setAttribute('x', String(r[0]));
      el.setAttribute('y', String(r[1]));
      el.setAttribute('width', String(r[2]));
      el.setAttribute('height', String(r[3]));
      el.setAttribute('fill', 'currentColor');
      svg.appendChild(el);
    });

    // Small specular highlight inside bomb body
    const shine = document.createElementNS(ns, 'rect');
    shine.setAttribute('x', '4');
    shine.setAttribute('y', '8');
    shine.setAttribute('width', '2');
    shine.setAttribute('height', '2');
    shine.setAttribute('fill', 'var(--d-surface, #fff)');
    svg.appendChild(shine);

    return svg;
  }

  function getClosableProcsBySlug(slug) {
    const targets = [];
    if (!slug || slug === 'apps' || slug === 'activity-monitor') {
      return targets;
    }
    openAppWindows.forEach(function (win, winKey) {
      const winSlug = (win.app && win.app.slug) ? win.app.slug : winKey;
      if (winSlug === slug && winKey !== 'activity-monitor' && typeof win.closeWindow === 'function') {
        targets.push({ closeFn: win.closeWindow });
      }
    });
    pruneClosedExternalWindows();
    externalAppWindows.forEach(function (entry) {
      if (entry.win && !entry.win.closed && entry.slug === slug) {
        targets.push({ closeFn: function () { closeExternalAppWindow(entry); } });
      }
    });
    return targets;
  }

  function startActivityMonitoring() {
    if (activityIntervalId !== null) return;
    activityIntervalId = window.setInterval(function () {
      if (activityListeners.size === 0) {
        if (externalAppWindows.size > 0) pruneClosedExternalWindows();
        return;
      }
      if (document.visibilityState === 'hidden' && externalAppWindows.size === 0) return;
      if (document.visibilityState !== 'hidden') startEventLoopProbe();
      sampleActivityMetrics(false);
    }, 1000);
    window.addEventListener('beforeunload', function () {
      saveActivityDb(true);
    });
  }

  function getDeviceType() {
    const ua = navigator.userAgent || '';
    const touchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
    const isIpad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
    const isTablet = isIpad || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || /Tablet|PlayBook|Silk/i.test(ua);
    if (isTablet) return 'Tablet';
    const isMobileUaData = Boolean(navigator.userAgentData && navigator.userAgentData.mobile);
    if (isMobileUaData || /iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return 'Phone';
    }
    return 'Desktop / Laptop';
  }

  function openHardwareSpecsPopup(triggerEl) {
    const existing = document.getElementById('hw-specs-popup');
    if (existing) existing.remove();

    const hw = getHardwareInfo();
    const ua = navigator.userAgent || '';
    const deviceType = getDeviceType();
    const dpr = window.devicePixelRatio ? Number(window.devicePixelRatio.toFixed(2)) + 'x' : '1x';
    const scr = window.screen ? (window.screen.width + ' × ' + window.screen.height + ' px (' + (window.screen.colorDepth || 24) + '-bit, ' + dpr + ' DPR)') : 'Not reported';
    const vp = window.innerWidth + ' × ' + window.innerHeight + ' px';
    const touchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const netParts = [navigator.onLine ? 'Online' : 'Offline'];
    if (conn && conn.effectiveType) netParts.push(String(conn.effectiveType).toUpperCase());
    let tz = '';
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (_err) {
      tz = '';
    }

    const specs = [
      ['Device Type', deviceType],
      ['Operating System', parseOsName(ua)],
      ['Browser', parseBrowserName(ua)],
      ['CPU', hw.cores ? hw.cores + ' logical cores' : 'Not reported'],
      ['Memory', hw.deviceMemGb ? hw.deviceMemGb + ' GB (approx.)' : 'Not reported'],
      ['GPU / Renderer', hw.gpu || 'Not reported'],
      ['Screen', scr],
      ['Viewport', vp],
      ['Input', touchPoints > 0 ? 'Touch (' + touchPoints + ' pts)' : 'Pointer / Keyboard'],
      ['Network', netParts.join(' · ')],
      ['Language', navigator.language || 'Not reported'],
      ['Timezone', tz || 'Not reported']
    ];

    const backdrop = document.createElement('div');
    backdrop.id = 'hw-specs-popup';
    backdrop.className = 'about-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'hw-specs-title');

    const frame = document.createElement('div');
    frame.className = 'retro-win-frame hw-popup-frame';

    const win = document.createElement('div');
    win.className = 'retro-win';

    const header = document.createElement('header');
    header.className = 'retro-titlebar is-draggable-titlebar';

    const left = document.createElement('div');
    left.className = 'retro-titlebar-left';
    left.appendChild(createAppIconSvg('activity-monitor', 14));
    const title = document.createElement('h2');
    title.id = 'hw-specs-title';
    title.className = 'retro-titlebar-title';
    title.textContent = 'Hardware Specifications';
    left.appendChild(title);

    const ctrls = document.createElement('div');
    ctrls.className = 'retro-win-controls';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'win-ctrl-btn';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Hardware Specifications window');
    closeBtn.textContent = 'X';
    ctrls.appendChild(closeBtn);

    header.appendChild(left);
    header.appendChild(ctrls);

    const body = document.createElement('div');
    body.className = 'retro-body';

    const deviceBanner = document.createElement('div');
    deviceBanner.className = 'hw-spec-device';
    const deviceLabel = document.createElement('span');
    deviceLabel.className = 'hw-spec-device-label';
    deviceLabel.textContent = 'Device Type';
    const deviceVal = document.createElement('strong');
    deviceVal.className = 'hw-spec-device-value mono';
    deviceVal.textContent = deviceType;
    deviceBanner.appendChild(deviceLabel);
    deviceBanner.appendChild(deviceVal);

    const list = document.createElement('ul');
    list.className = 'hw-spec-list';
    specs.forEach(function (pair) {
      const li = document.createElement('li');
      li.className = 'hw-spec-item';
      const k = document.createElement('span');
      k.className = 'hw-spec-key';
      k.textContent = pair[0];
      const v = document.createElement('span');
      v.className = 'hw-spec-val mono';
      v.textContent = pair[1];
      li.appendChild(k);
      li.appendChild(v);
      list.appendChild(li);
    });

    body.appendChild(deviceBanner);
    body.appendChild(list);
    win.appendChild(header);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    let dragState = null;

    const endDrag = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      document.body.classList.remove('is-window-interacting');
      header.classList.remove('is-dragging');
      if (header.hasPointerCapture(e.pointerId)) {
        header.releasePointerCapture(e.pointerId);
      }
      dragState = null;
    };

    header.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.win-ctrl-btn, button, a')) return;
      const rect = frame.getBoundingClientRect();
      frame.classList.add('is-floating');
      frame.style.left = rect.left + 'px';
      frame.style.top = rect.top + 'px';
      frame.style.width = rect.width + 'px';
      document.body.classList.add('is-window-interacting');
      header.classList.add('is-dragging');
      header.setPointerCapture(e.pointerId);
      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width
      };
    });

    header.addEventListener('pointermove', function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const minLeft = Math.min(8, -(dragState.width - 120));
      const maxLeft = Math.max(8, window.innerWidth - 120);
      const maxTop = Math.max(4, window.innerHeight - 68);
      const nextLeft = Math.min(Math.max(minLeft, e.clientX - dragState.offsetX), maxLeft);
      const nextTop = Math.min(Math.max(4, e.clientY - dragState.offsetY), maxTop);
      frame.style.left = nextLeft + 'px';
      frame.style.top = nextTop + 'px';
    });

    header.addEventListener('pointerup', endDrag);
    header.addEventListener('pointercancel', endDrag);

    const onKeyDown = function (e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closePopup();
      }
    };

    const closePopup = function () {
      if (dragState) {
        document.body.classList.remove('is-window-interacting');
        header.classList.remove('is-dragging');
        if (header.hasPointerCapture(dragState.pointerId)) {
          header.releasePointerCapture(dragState.pointerId);
        }
        dragState = null;
      }
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (triggerEl && typeof triggerEl.focus === 'function') triggerEl.focus();
    };

    closeBtn.addEventListener('click', closePopup);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closePopup();
    });
    document.addEventListener('keydown', onKeyDown, true);

    document.body.appendChild(backdrop);
    closeBtn.focus();
  }

  function buildActivityMonitorView() {
    const root = document.createElement('div');
    root.className = 'stats-view';

    let sortKey = 'memoryMb';
    let sortDir = 'desc';
    let filterText = '';
    let paused = false;

    const topRow = document.createElement('div');
    topRow.className = 'act-top-row';

    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'stats-kpis act-kpis';
    const makeKpi = function (labelText, onClick) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'retro-btn stats-kpi act-kpi-btn';
      const lbl = document.createElement('div');
      lbl.className = 'stats-kpi-label';
      lbl.textContent = labelText;
      const val = document.createElement('div');
      val.className = 'stats-kpi-value mono';
      val.textContent = '--';
      cell.appendChild(lbl);
      cell.appendChild(val);
      if (onClick) cell.addEventListener('click', onClick);
      kpiGrid.appendChild(cell);
      return val;
    };

    const kpiAppsEl = makeKpi('Running Apps', function () {
      sortKey = 'title';
      sortDir = 'asc';
      render(true);
    });
    const kpiMemEl = makeKpi('Memory Usage', function () {
      sortKey = 'memoryMb';
      sortDir = 'desc';
      render(true);
    });
    const kpiCpuEl = makeKpi('CPU Load', function () {
      sortKey = 'cpuPct';
      sortDir = 'desc';
      render(true);
    });

    const controlsCol = document.createElement('div');
    controlsCol.className = 'act-controls-col';

    const filterInput = document.createElement('input');
    filterInput.type = 'search';
    filterInput.className = 'retro-input act-filter-input';
    filterInput.placeholder = 'Filter apps...';
    filterInput.autocomplete = 'off';
    filterInput.spellcheck = false;
    filterInput.setAttribute('aria-label', 'Filter apps');

    const btnGroup = document.createElement('div');
    btnGroup.className = 'stats-toolbar-btns';

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'retro-btn retro-btn-sm';
    pauseBtn.textContent = 'Pause';
    pauseBtn.setAttribute('aria-pressed', 'false');

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'retro-btn retro-btn-sm';
    refreshBtn.textContent = 'Refresh';

    const hwBtn = document.createElement('button');
    hwBtn.type = 'button';
    hwBtn.className = 'retro-btn retro-btn-sm';
    hwBtn.textContent = 'Hardware';
    hwBtn.setAttribute('aria-haspopup', 'dialog');
    hwBtn.addEventListener('click', function () {
      openHardwareSpecsPopup(hwBtn);
    });

    btnGroup.appendChild(pauseBtn);
    btnGroup.appendChild(refreshBtn);
    btnGroup.appendChild(hwBtn);
    controlsCol.appendChild(filterInput);
    controlsCol.appendChild(btnGroup);
    topRow.appendChild(kpiGrid);
    topRow.appendChild(controlsCol);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'stats-table-wrap';

    const table = document.createElement('table');
    table.className = 'stats-table';
    table.setAttribute('aria-label', 'Running applications and resource usage');

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    const cols = [
      { key: 'title', label: 'Application' },
      { key: 'cpuPct', label: 'CPU %' },
      { key: 'memoryMb', label: 'Memory' },
      { key: 'hwDetail', label: 'Hardware' },
      { key: 'uptimeMs', label: 'Uptime' },
      { key: 'action', label: 'Action', nosort: true }
    ];
    const thButtons = [];
    cols.forEach(function (col) {
      const th = document.createElement('th');
      if (col.nosort) {
        th.style.padding = '5px 8px';
        th.style.fontSize = '11px';
        th.textContent = col.label;
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stats-sort-btn';
        btn.setAttribute('data-sort-key', col.key);
        btn.addEventListener('click', function () {
          if (sortKey === col.key) {
            sortDir = sortDir === 'desc' ? 'asc' : 'desc';
          } else {
            sortKey = col.key;
            sortDir = col.key === 'title' ? 'asc' : 'desc';
          }
          render(false);
        });
        th.appendChild(btn);
        thButtons.push({ key: col.key, label: col.label, btn: btn });
      }
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    table.appendChild(tbody);
    tableWrap.appendChild(table);

    const statusBar = document.createElement('div');
    statusBar.className = 'stats-statusbar mono';
    const statusLeft = document.createElement('span');
    const statusRight = document.createElement('span');
    statusBar.appendChild(statusLeft);
    statusBar.appendChild(statusRight);

    root.appendChild(topRow);
    root.appendChild(tableWrap);
    root.appendChild(statusBar);

    const render = function (force) {
      if (paused && !force) return;
      const hw = getHardwareInfo();
      const memMeasured = Boolean(performance && performance.memory && performance.memory.usedJSHeapSize > 0);
      const procs = activityLastSnapshot.slice();
      const totalMem = procs.reduce(function (s, p) { return s + (p.memoryMb || 0); }, 0);
      const totalCpu = procs.reduce(function (s, p) { return s + (p.cpuPct || 0); }, 0);
      const maxMem = procs.reduce(function (m, p) { return Math.max(m, p.memoryMb || 0); }, 0);

      kpiAppsEl.textContent = String(procs.length);
      kpiMemEl.textContent = totalMem.toFixed(1) + ' MB' + (memMeasured ? '' : '*');
      kpiCpuEl.textContent = totalCpu.toFixed(1) + '%';
      hwBtn.title = hw.summary + ' — click for device type and specifications';

      thButtons.forEach(function (item) {
        const active = item.key === sortKey;
        const arrow = active ? (sortDir === 'desc' ? ' ▼' : ' ▲') : '';
        item.btn.textContent = item.label + arrow;
        item.btn.classList.toggle('is-active', active);
      });

      const q = filterText.trim().toLowerCase();
      const filtered = procs.filter(function (p) {
        if (!q) return true;
        return p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q) || p.status.toLowerCase().includes(q);
      });

      const dir = sortDir === 'desc' ? -1 : 1;
      filtered.sort(function (a, b) {
        if (sortKey === 'title' || sortKey === 'hwDetail') {
          return String(a[sortKey] || '').localeCompare(String(b[sortKey] || '')) * dir;
        }
        return ((Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0)) * dir;
      });

      tbody.textContent = '';
      if (filtered.length === 0) {
        const emptyRow = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 6;
        td.className = 'stats-empty mono';
        td.textContent = q ? 'No matching running apps.' : 'No running apps detected.';
        emptyRow.appendChild(td);
        tbody.appendChild(emptyRow);
      } else {
        filtered.forEach(function (p) {
          const tr = document.createElement('tr');

          const tdApp = document.createElement('td');
          tdApp.className = 'stats-cell-app';
          const wrap = document.createElement('div');
          wrap.className = 'stats-app-cell-inner';
          wrap.appendChild(createAppIconSvg(p.slug, 14));
          const name = document.createElement('span');
          name.className = 'stats-app-name';
          name.textContent = p.title;
          const badge = document.createElement('span');
          badge.className = 'act-status-badge' + (p.status === 'Active' ? ' is-active' : '');
          badge.textContent = p.status;
          wrap.appendChild(name);
          wrap.appendChild(badge);
          tdApp.appendChild(wrap);

          const tdCpu = document.createElement('td');
          tdCpu.className = 'stats-cell-num mono';
          tdCpu.textContent = p.cpuPct.toFixed(1) + '%';

          const tdMem = document.createElement('td');
          tdMem.className = 'stats-cell-time mono';
          const memTxt = document.createElement('span');
          memTxt.textContent = p.memoryMb.toFixed(1) + ' MB';
          tdMem.appendChild(memTxt);
          if (maxMem > 0) {
            const track = document.createElement('span');
            track.className = 'stats-bar-track';
            track.setAttribute('aria-hidden', 'true');
            const fill = document.createElement('span');
            fill.className = 'stats-bar-fill';
            fill.style.width = Math.max(4, Math.round((p.memoryMb / maxMem) * 100)) + '%';
            track.appendChild(fill);
            tdMem.appendChild(track);
          }

          const tdHw = document.createElement('td');
          tdHw.className = 'act-hw-cell mono';
          tdHw.textContent = p.hwDetail;
          tdHw.title = p.hwDetail;

          const tdUp = document.createElement('td');
          tdUp.className = 'stats-cell-num mono';
          tdUp.textContent = formatStatDuration(p.uptimeMs);

          const tdAct = document.createElement('td');
          tdAct.className = 'stats-cell-num';
          if (p.closable && p.closeFn) {
            const endBtn = document.createElement('button');
            endBtn.type = 'button';
            endBtn.className = 'retro-btn retro-btn-sm act-end-btn';
            endBtn.textContent = 'End';
            endBtn.addEventListener('click', function () {
              p.closeFn();
              sampleActivityMetrics(true);
              render(true);
            });
            tdAct.appendChild(endBtn);
          } else {
            tdAct.textContent = '—';
          }

          tr.appendChild(tdApp);
          tr.appendChild(tdCpu);
          tr.appendChild(tdMem);
          tr.appendChild(tdHw);
          tr.appendChild(tdUp);
          tr.appendChild(tdAct);
          tbody.appendChild(tr);
        });
      }

      const d = new Date();
      const stamp =
        String(d.getHours()).padStart(2, '0') + ':' +
        String(d.getMinutes()).padStart(2, '0') + ':' +
        String(d.getSeconds()).padStart(2, '0');
      statusLeft.textContent = filtered.length + ' running | Updated ' + stamp + (paused ? ' (Paused)' : ' (Live)');
      statusRight.textContent = memMeasured ? '' : '*Est. RAM (browser sandbox)';
    };

    filterInput.addEventListener('input', function () {
      filterText = filterInput.value || '';
      render(true);
    });

    pauseBtn.addEventListener('click', function () {
      paused = !paused;
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
      pauseBtn.setAttribute('aria-pressed', String(paused));
      render(true);
    });

    refreshBtn.addEventListener('click', function () {
      sampleActivityMetrics(true);
      render(true);
    });

    const onUpdate = function () { render(false); };
    activityListeners.add(onUpdate);
    startEventLoopProbe();
    sampleActivityMetrics(false);
    render(true);

    return {
      el: root,
      refresh: function () {
        sampleActivityMetrics(false);
        render(true);
      },
      destroy: function () {
        activityListeners.delete(onUpdate);
      }
    };
  }

  function openActivityMonitorWindow(pushUpFrom) {
    recordAppUse('activity-monitor');
    let viewCtrl = null;
    let url = '?app=activity-monitor';
    try {
      const resolved = new URL(window.location.href);
      resolved.searchParams.set('app', 'activity-monitor');
      url = resolved.toString();
    } catch (_err) {
      // Keep relative query
    }

    openDesktopWindow(
      {
        slug: 'activity-monitor',
        title: 'Activity Monitor',
        url: url
      },
      'activity-monitor',
      {
        width: 780,
        height: 460,
        pushUpFrom: pushUpFrom || null,
        onForceRefresh: function () {
          if (viewCtrl) viewCtrl.refresh();
        },
        onReopen: function () {
          if (viewCtrl) viewCtrl.refresh();
        },
        onClose: function () {
          if (viewCtrl) {
            viewCtrl.destroy();
            viewCtrl = null;
          }
        },
        buildBody: function (body) {
          body.classList.add('stats-win-body');
          viewCtrl = buildActivityMonitorView();
          body.appendChild(viewCtrl.el);
        }
      }
    );
  }

  function buildStatisticsView(options) {
    const opts = options || {};
    const isCompact = Boolean(opts.compact);
    const root = document.createElement('div');
    root.className = 'stats-view' + (isCompact ? ' is-compact' : '');

    let sortKey = 'timeMs';
    let sortDir = 'desc';
    let filterText = '';
    let actSortKey = 'samples';
    let actSortDir = 'desc';
    let actFilterText = '';

    // Tab bar: Usage | Activity Monitor | Achievements | Application
    const tabBar = document.createElement('div');
    tabBar.className = 'stats-tabs';
    tabBar.setAttribute('role', 'tablist');

    const usageTabBtn = document.createElement('button');
    usageTabBtn.type = 'button';
    usageTabBtn.className = 'stats-tab is-active';
    usageTabBtn.setAttribute('role', 'tab');
    usageTabBtn.setAttribute('aria-selected', 'true');
    usageTabBtn.setAttribute('data-stats-tab', 'usage');
    usageTabBtn.textContent = 'Usage';

    const actTabBtn = document.createElement('button');
    actTabBtn.type = 'button';
    actTabBtn.className = 'stats-tab';
    actTabBtn.setAttribute('role', 'tab');
    actTabBtn.setAttribute('aria-selected', 'false');
    actTabBtn.setAttribute('data-stats-tab', 'activity');
    actTabBtn.textContent = 'Activity Monitor';

    const achTabBtn = document.createElement('button');
    achTabBtn.type = 'button';
    achTabBtn.className = 'stats-tab';
    achTabBtn.setAttribute('role', 'tab');
    achTabBtn.setAttribute('aria-selected', 'false');
    achTabBtn.setAttribute('data-stats-tab', 'achievements');
    achTabBtn.textContent = 'Achievements';

    const appTabBtn = document.createElement('button');
    appTabBtn.type = 'button';
    appTabBtn.className = 'stats-tab';
    appTabBtn.setAttribute('role', 'tab');
    appTabBtn.setAttribute('aria-selected', 'false');
    appTabBtn.setAttribute('data-stats-tab', 'application');
    appTabBtn.textContent = 'Application';

    tabBar.appendChild(usageTabBtn);
    tabBar.appendChild(actTabBtn);
    tabBar.appendChild(achTabBtn);
    tabBar.appendChild(appTabBtn);

    const usagePanel = document.createElement('div');
    usagePanel.className = 'stats-tab-panel';
    usagePanel.setAttribute('role', 'tabpanel');
    usagePanel.setAttribute('data-stats-panel', 'usage');

    const actPanel = document.createElement('div');
    actPanel.className = 'stats-tab-panel';
    actPanel.setAttribute('role', 'tabpanel');
    actPanel.setAttribute('data-stats-panel', 'activity');
    actPanel.hidden = true;

    const achPanel = document.createElement('div');
    achPanel.className = 'stats-tab-panel ach-panel';
    achPanel.setAttribute('role', 'tabpanel');
    achPanel.setAttribute('data-stats-panel', 'achievements');
    achPanel.hidden = true;

    const appPanel = document.createElement('div');
    appPanel.className = 'stats-tab-panel stats-app-panel';
    appPanel.setAttribute('role', 'tabpanel');
    appPanel.setAttribute('data-stats-panel', 'application');
    appPanel.hidden = true;

    const makeCopyBtn = function (label) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'retro-btn retro-btn-sm retro-icon-btn';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      const copySvg = createSvgEl('svg', {
        class: 'icon-copy',
        viewBox: '0 0 16 16',
        width: 12,
        height: 12,
        'aria-hidden': 'true',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.5,
        'stroke-linejoin': 'miter'
      });
      copySvg.appendChild(createSvgEl('rect', { x: 5, y: 5, width: 9, height: 9 }));
      copySvg.appendChild(createSvgEl('path', { d: 'M11 5V2H2v9h3' }));
      const checkSvg = createSvgEl('svg', {
        class: 'icon-check',
        viewBox: '0 0 16 16',
        width: 12,
        height: 12,
        'aria-hidden': 'true',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 2,
        'stroke-linecap': 'square',
        'stroke-linejoin': 'miter'
      });
      checkSvg.appendChild(createSvgEl('path', { d: 'M2.5 8.5l3.5 3.5 7.5-7.5' }));
      btn.appendChild(copySvg);
      btn.appendChild(checkSvg);
      return btn;
    };

    const makeInfoBtn = function (label) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'retro-btn retro-btn-sm retro-icon-btn';
      btn.title = label;
      btn.setAttribute('aria-label', label);
      const infoSvg = createSvgEl('svg', {
        class: 'icon-info',
        viewBox: '0 0 16 16',
        width: 12,
        height: 12,
        'aria-hidden': 'true',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.5,
        'stroke-linecap': 'round'
      });
      infoSvg.appendChild(createSvgEl('circle', { cx: 8, cy: 8, r: 6.25 }));
      infoSvg.appendChild(createSvgEl('line', { x1: 8, y1: 7.25, x2: 8, y2: 11.25 }));
      infoSvg.appendChild(createSvgEl('circle', { cx: 8, cy: 4.75, r: 0.75, fill: 'currentColor', stroke: 'none' }));
      btn.appendChild(infoSvg);
      return btn;
    };

    const openMinimalInfoPopup = function (id, ariaLabel, triggerEl, buildContent) {
      const existing = document.getElementById(id);
      if (existing) {
        existing.remove();
        return;
      }

      const backdrop = document.createElement('div');
      backdrop.id = id;
      backdrop.className = 'about-modal-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-label', ariaLabel);

      const frame = document.createElement('div');
      frame.className = 'retro-win-frame hw-popup-frame';

      const win = document.createElement('div');
      win.className = 'retro-win';

      const header = document.createElement('header');
      header.className = 'retro-titlebar is-draggable-titlebar app-config-popup-header';

      const ctrls = document.createElement('div');
      ctrls.className = 'retro-win-controls';
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'win-ctrl-btn';
      closeBtn.title = 'Close window';
      closeBtn.setAttribute('aria-label', 'Close ' + ariaLabel + ' window');
      closeBtn.textContent = 'X';
      ctrls.appendChild(closeBtn);

      header.appendChild(ctrls);

      const body = document.createElement('div');
      body.className = 'retro-body';
      buildContent(body);

      win.appendChild(header);
      win.appendChild(body);
      frame.appendChild(win);
      backdrop.appendChild(frame);

      let dragState = null;

      const endDrag = function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        document.body.classList.remove('is-window-interacting');
        header.classList.remove('is-dragging');
        if (header.hasPointerCapture(e.pointerId)) {
          header.releasePointerCapture(e.pointerId);
        }
        dragState = null;
      };

      header.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        const rect = frame.getBoundingClientRect();
        frame.classList.add('is-floating');
        frame.style.left = rect.left + 'px';
        frame.style.top = rect.top + 'px';
        frame.style.width = rect.width + 'px';
        document.body.classList.add('is-window-interacting');
        header.classList.add('is-dragging');
        header.setPointerCapture(e.pointerId);
        dragState = {
          pointerId: e.pointerId,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
          width: rect.width
        };
      });

      header.addEventListener('pointermove', function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const minLeft = Math.min(8, -(dragState.width - 120));
        const maxLeft = Math.max(8, window.innerWidth - 120);
        const maxTop = Math.max(4, window.innerHeight - 68);
        const nextLeft = Math.min(Math.max(minLeft, e.clientX - dragState.offsetX), maxLeft);
        const nextTop = Math.min(Math.max(4, e.clientY - dragState.offsetY), maxTop);
        frame.style.left = nextLeft + 'px';
        frame.style.top = nextTop + 'px';
      });

      header.addEventListener('pointerup', endDrag);
      header.addEventListener('pointercancel', endDrag);

      const onKeyDown = function (e) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          closePopup();
        }
      };

      const closePopup = function () {
        if (dragState) {
          document.body.classList.remove('is-window-interacting');
          header.classList.remove('is-dragging');
          if (header.hasPointerCapture(dragState.pointerId)) {
            header.releasePointerCapture(dragState.pointerId);
          }
          dragState = null;
        }
        document.removeEventListener('keydown', onKeyDown, true);
        backdrop.remove();
        if (triggerEl && typeof triggerEl.focus === 'function') triggerEl.focus();
      };

      closeBtn.addEventListener('click', closePopup);
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closePopup();
      });
      document.addEventListener('keydown', onKeyDown, true);

      document.body.appendChild(backdrop);
      closeBtn.focus();
    };

    const openAppConfigInfoPopup = function (triggerEl) {
      openMinimalInfoPopup('app-config-info-popup', 'Application Configuration Details', triggerEl, function (body) {
        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.className = 'inspector-table';
        table.setAttribute('border', '1');
        table.setAttribute('cellpadding', '3');
        table.setAttribute('cellspacing', '0');
        const tbody = document.createElement('tbody');
        table.appendChild(tbody);
        scroll.appendChild(table);
        body.appendChild(scroll);
        renderInspectorInto(null, tbody);
      });
    };

    const openClientInfoPopup = function (triggerEl) {
      openMinimalInfoPopup('client-info-popup', 'Client Details', triggerEl, function (body) {
        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        const table = document.createElement('table');
        table.className = 'inspector-table client-table';
        table.setAttribute('border', '1');
        table.setAttribute('cellpadding', '3');
        table.setAttribute('cellspacing', '0');
        const tbody = document.createElement('tbody');

        const ipRow = document.createElement('tr');
        const ipTh = document.createElement('th');
        ipTh.textContent = 'IP Address';
        const ipTd = document.createElement('td');
        ipTd.className = 'mono';
        const popupIpBtn = document.createElement('button');
        popupIpBtn.type = 'button';
        popupIpBtn.className = 'ip-reveal-btn mono';
        popupIpBtn.title = 'Click to reveal IP address';
        applyClientIpToButton(popupIpBtn);
        popupIpBtn.addEventListener('click', function () {
          const nextRevealed = !state.clientIpRevealed;
          if (nextRevealed && !state.clientIp && !state.clientIpLoading) {
            state.clientIpRevealed = true;
            fetchClientIp();
          } else {
            state.clientIpRevealed = nextRevealed;
            renderClientIp();
          }
          applyClientIpToButton(popupIpBtn);
        });
        ipTd.appendChild(popupIpBtn);
        ipRow.appendChild(ipTh);
        ipRow.appendChild(ipTd);
        tbody.appendChild(ipRow);

        const clientFields = computeClientInfoFields();
        [
          ['Browser', clientFields.browser],
          ['Platform', clientFields.platform],
          ['Display', clientFields.display],
          ['Locale', clientFields.locale],
          ['Network', clientFields.network],
          ['User-Agent', clientFields.userAgent, 'client-ua-cell']
        ].forEach(function (item) {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.textContent = item[0];
          const td = document.createElement('td');
          td.className = 'mono' + (item[2] ? ' ' + item[2] : '');
          td.textContent = item[1];
          tr.appendChild(th);
          tr.appendChild(td);
          tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        scroll.appendChild(table);
        body.appendChild(scroll);
      });
    };

    const appKpiGrid = document.createElement('div');
    appKpiGrid.className = 'stats-kpis stats-app-kpis';

    const makeAppKpi = function (labelText) {
      const cell = document.createElement('div');
      cell.className = 'retro-inset kpi-cell stats-app-kpi-cell';
      const lbl = document.createElement('div');
      lbl.className = 'kpi-label';
      lbl.textContent = labelText;
      const val = document.createElement('div');
      val.className = 'kpi-value mono';
      val.textContent = '--';
      const delta = document.createElement('div');
      delta.className = 'kpi-delta';
      delta.textContent = '';
      cell.appendChild(lbl);
      cell.appendChild(val);
      cell.appendChild(delta);
      appKpiGrid.appendChild(cell);
      return { val: val, delta: delta };
    };

    const appKpiCount = makeAppKpi('MOUNTED APPLICATIONS');
    const appKpiHealth = makeAppKpi('HEALTH');
    const appKpiLatency = makeAppKpi('MEAN LATENCY');
    const appKpiPayload = makeAppKpi('PAYLOAD');

    const appGrid = document.createElement('div');
    appGrid.className = 'stats-app-grid';

    // Telemetry Panel
    const telemetryPanel = document.createElement('div');
    telemetryPanel.className = 'retro-inset telemetry-panel';

    const telHeader = document.createElement('div');
    telHeader.className = 'panel-header-row';
    const telHeaderActions = document.createElement('div');
    telHeaderActions.className = 'panel-header-actions';
    const telTitle = document.createElement('strong');
    telTitle.textContent = 'Telemetry';
    const telCopyBtn = makeCopyBtn('Copy telemetry statistics as JSON');
    telCopyBtn.addEventListener('click', function () {
      copyTextToClipboard(JSON.stringify(getTelemetryStats(), null, 2), telCopyBtn);
    });

    const legend = document.createElement('div');
    legend.className = 'chart-legend mono';
    const makeLegendItem = function (swatchClass, text) {
      const item = document.createElement('span');
      item.className = 'legend-item';
      const swatch = document.createElement('span');
      swatch.className = 'legend-swatch ' + swatchClass;
      swatch.setAttribute('aria-hidden', 'true');
      item.appendChild(swatch);
      item.appendChild(document.createTextNode(text));
      return item;
    };
    legend.appendChild(makeLegendItem('swatch-primary', 'Payload KB'));
    legend.appendChild(makeLegendItem('swatch-secondary', 'Latency ms'));
    legend.appendChild(makeLegendItem('swatch-muted', 'Mean KB'));

    telHeaderActions.appendChild(legend);
    telHeaderActions.appendChild(telCopyBtn);

    telHeader.appendChild(telTitle);
    telHeader.appendChild(telHeaderActions);

    const appChartWrap = document.createElement('div');
    appChartWrap.className = 'svg-wrap';
    appChartWrap.setAttribute('role', 'img');
    appChartWrap.setAttribute('aria-label', 'Stepped telemetry chart of application payload sizes and probe latencies');

    const appChartCaption = document.createElement('div');
    appChartCaption.className = 'chart-caption mono';
    appChartCaption.textContent = 'Awaiting live probe telemetry...';

    telemetryPanel.appendChild(telHeader);
    telemetryPanel.appendChild(appChartWrap);
    telemetryPanel.appendChild(appChartCaption);

    // Application Configuration Inspector Panel
    const inspectorPanel = document.createElement('div');
    inspectorPanel.className = 'retro-inset inspector-panel';

    const inspHeader = document.createElement('div');
    inspHeader.className = 'panel-header-row';
    const inspHeaderActions = document.createElement('div');
    inspHeaderActions.className = 'panel-header-actions';
    const inspTitle = document.createElement('strong');
    inspTitle.textContent = 'Application Configuration';
    const inspCopyBtn = makeCopyBtn('Copy Application Configuration as JSON');
    inspCopyBtn.addEventListener('click', function () {
      const config = getSelectedAppConfig();
      if (!config) return;
      copyTextToClipboard(JSON.stringify(config, null, 2), inspCopyBtn);
    });
    const inspInfoBtn = makeInfoBtn('View Application Configuration details');
    inspInfoBtn.addEventListener('click', function () {
      openAppConfigInfoPopup(inspInfoBtn);
    });
    inspHeaderActions.appendChild(inspCopyBtn);
    inspHeaderActions.appendChild(inspInfoBtn);

    inspHeader.appendChild(inspTitle);
    inspHeader.appendChild(inspHeaderActions);

    inspectorPanel.appendChild(inspHeader);

    // Client Connection Information Panel
    const clientPanel = document.createElement('div');
    clientPanel.className = 'retro-inset client-panel stats-app-client-panel';

    const clientHeader = document.createElement('div');
    clientHeader.className = 'panel-header-row';
    const clientHeaderActions = document.createElement('div');
    clientHeaderActions.className = 'panel-header-actions';
    const clientTitle = document.createElement('strong');
    clientTitle.textContent = 'Client';
    const clientCopyBtn = makeCopyBtn('Copy client information as JSON');
    clientCopyBtn.addEventListener('click', function () {
      copyTextToClipboard(JSON.stringify(getClientInfoPayload(), null, 2), clientCopyBtn);
    });
    const clientInfoBtn = makeInfoBtn('View Client details');
    clientInfoBtn.addEventListener('click', function () {
      openClientInfoPopup(clientInfoBtn);
    });
    clientHeaderActions.appendChild(clientCopyBtn);
    clientHeaderActions.appendChild(clientInfoBtn);

    clientHeader.appendChild(clientTitle);
    clientHeader.appendChild(clientHeaderActions);

    clientPanel.appendChild(clientHeader);

    const appConfigClientStack = document.createElement('div');
    appConfigClientStack.className = 'stats-app-config-stack';
    appConfigClientStack.appendChild(inspectorPanel);
    appConfigClientStack.appendChild(clientPanel);

    const appMainCol = document.createElement('div');
    appMainCol.className = 'stats-app-main-col';
    appMainCol.appendChild(appConfigClientStack);
    appMainCol.appendChild(telemetryPanel);

    appGrid.appendChild(appMainCol);
    appGrid.appendChild(appKpiGrid);

    appPanel.appendChild(appGrid);

    const renderApplicationTab = function () {
      const summary = computeKpiSummary();
      appKpiCount.val.textContent = summary.countVal;
      appKpiCount.delta.textContent = summary.countDelta;
      appKpiHealth.val.textContent = summary.healthVal;
      appKpiHealth.delta.textContent = summary.healthDelta;
      appKpiLatency.val.textContent = summary.latencyVal;
      appKpiLatency.delta.textContent = summary.latencyDelta;
      appKpiPayload.val.textContent = summary.payloadVal;
      appKpiPayload.delta.textContent = summary.payloadDelta;

      renderSteppedTelemetryChart(appChartWrap, appChartCaption);
    };

    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'stats-kpis';

    const makeKpi = function (parent, labelText) {
      const cell = document.createElement('div');
      cell.className = 'stats-kpi';
      const lbl = document.createElement('div');
      lbl.className = 'stats-kpi-label';
      lbl.textContent = labelText;
      const val = document.createElement('div');
      val.className = 'stats-kpi-value mono';
      val.textContent = '0';
      cell.appendChild(lbl);
      cell.appendChild(val);
      parent.appendChild(cell);
      return val;
    };

    const kpiOpensEl = makeKpi(kpiGrid, 'Apps Opened');
    const kpiTimeEl = makeKpi(kpiGrid, 'Total Time');
    const kpiClicksEl = makeKpi(kpiGrid, 'Mouse Clicks');
    const kpiKeysEl = makeKpi(kpiGrid, 'Keys Typed');

    const toolbar = document.createElement('div');
    toolbar.className = 'stats-toolbar';

    const filterInput = document.createElement('input');
    filterInput.type = 'search';
    filterInput.className = 'retro-input stats-filter-input';
    filterInput.placeholder = 'Filter applications...';
    filterInput.autocomplete = 'off';
    filterInput.spellcheck = false;
    filterInput.setAttribute('aria-label', 'Filter applications in statistics report');

    const btnGroup = document.createElement('div');
    btnGroup.className = 'stats-toolbar-btns';

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'retro-btn retro-btn-sm';
    refreshBtn.textContent = 'Refresh';

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'retro-btn retro-btn-sm';
    exportBtn.textContent = 'Export JSON';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'retro-btn retro-btn-sm';
    resetBtn.textContent = 'Reset';

    btnGroup.appendChild(refreshBtn);
    btnGroup.appendChild(exportBtn);
    btnGroup.appendChild(resetBtn);
    toolbar.appendChild(filterInput);
    toolbar.appendChild(btnGroup);

    const tableWrap = document.createElement('div');
    tableWrap.className = 'stats-table-wrap';

    const table = document.createElement('table');
    table.className = 'stats-table';
    table.setAttribute('aria-label', 'Application usage statistics');

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    const cols = [
      { key: 'title', label: 'Application' },
      { key: 'opens', label: 'Opened' },
      { key: 'timeMs', label: 'Time Spent' },
      { key: 'clicks', label: 'Clicks' },
      { key: 'keystrokes', label: 'Typed' }
    ];
    const thButtons = [];
    cols.forEach(function (col) {
      const th = document.createElement('th');
      th.className = 'stats-th-' + col.key;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stats-sort-btn';
      btn.setAttribute('data-sort-key', col.key);
      btn.addEventListener('click', function () {
        if (sortKey === col.key) {
          sortDir = sortDir === 'desc' ? 'asc' : 'desc';
        } else {
          sortKey = col.key;
          sortDir = col.key === 'title' ? 'asc' : 'desc';
        }
        render();
      });
      th.appendChild(btn);
      headRow.appendChild(th);
      thButtons.push({ key: col.key, label: col.label, btn: btn });
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    table.appendChild(tbody);
    tableWrap.appendChild(table);

    const statusBar = document.createElement('div');
    statusBar.className = 'stats-statusbar mono';
    const statusLeft = document.createElement('span');
    const statusRight = document.createElement('span');
    statusRight.textContent = 'Stored locally in browser (.db)';
    statusBar.appendChild(statusLeft);
    statusBar.appendChild(statusRight);

    usagePanel.appendChild(kpiGrid);
    usagePanel.appendChild(toolbar);
    usagePanel.appendChild(tableWrap);
    usagePanel.appendChild(statusBar);

    // --- Activity Monitor Database Tab ---
    const actKpiGrid = document.createElement('div');
    actKpiGrid.className = 'stats-kpis';
    const actKpiAppsEl = makeKpi(actKpiGrid, 'Recorded Apps');
    const actKpiSamplesEl = makeKpi(actKpiGrid, 'Total Samples');
    const actKpiMemEl = makeKpi(actKpiGrid, 'Peak Memory');
    const actKpiCpuEl = makeKpi(actKpiGrid, 'Peak CPU');

    const actToolbar = document.createElement('div');
    actToolbar.className = 'stats-toolbar';

    const actFilterInput = document.createElement('input');
    actFilterInput.type = 'search';
    actFilterInput.className = 'retro-input stats-filter-input';
    actFilterInput.placeholder = 'Filter recorded apps...';
    actFilterInput.autocomplete = 'off';
    actFilterInput.spellcheck = false;
    actFilterInput.setAttribute('aria-label', 'Filter recorded activity monitor statistics');

    const actBtnGroup = document.createElement('div');
    actBtnGroup.className = 'stats-toolbar-btns';

    const actRefreshBtn = document.createElement('button');
    actRefreshBtn.type = 'button';
    actRefreshBtn.className = 'retro-btn retro-btn-sm';
    actRefreshBtn.textContent = 'Refresh';

    const actExportBtn = document.createElement('button');
    actExportBtn.type = 'button';
    actExportBtn.className = 'retro-btn retro-btn-sm';
    actExportBtn.textContent = 'Export JSON';

    const actResetBtn = document.createElement('button');
    actResetBtn.type = 'button';
    actResetBtn.className = 'retro-btn retro-btn-sm';
    actResetBtn.textContent = 'Reset';

    actBtnGroup.appendChild(actRefreshBtn);
    actBtnGroup.appendChild(actExportBtn);
    actBtnGroup.appendChild(actResetBtn);
    actToolbar.appendChild(actFilterInput);
    actToolbar.appendChild(actBtnGroup);

    const actTableWrap = document.createElement('div');
    actTableWrap.className = 'stats-table-wrap';
    const actTable = document.createElement('table');
    actTable.className = 'stats-table';
    actTable.setAttribute('aria-label', 'Activity Monitor recorded database statistics');

    const actThead = document.createElement('thead');
    const actHeadRow = document.createElement('tr');
    const actCols = [
      { key: 'title', label: 'Application' },
      { key: 'samples', label: 'Samples' },
      { key: 'avgMemoryMb', label: 'Avg RAM' },
      { key: 'peakMemoryMb', label: 'Peak RAM' },
      { key: 'avgCpuPct', label: 'Avg CPU' },
      { key: 'peakCpuPct', label: 'Peak CPU' },
      { key: 'totalUptimeMs', label: 'Uptime' },
      { key: 'lastStatus', label: 'Status' }
    ];
    const actThButtons = [];
    actCols.forEach(function (col) {
      const th = document.createElement('th');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stats-sort-btn';
      btn.addEventListener('click', function () {
        if (actSortKey === col.key) {
          actSortDir = actSortDir === 'desc' ? 'asc' : 'desc';
        } else {
          actSortKey = col.key;
          actSortDir = (col.key === 'title' || col.key === 'lastStatus') ? 'asc' : 'desc';
        }
        renderActivityTab();
      });
      th.appendChild(btn);
      actHeadRow.appendChild(th);
      actThButtons.push({ key: col.key, label: col.label, btn: btn });
    });
    actThead.appendChild(actHeadRow);
    actTable.appendChild(actThead);

    const actTbody = document.createElement('tbody');
    actTable.appendChild(actTbody);
    actTableWrap.appendChild(actTable);

    const actCtxMenu = document.createElement('div');
    actCtxMenu.className = 'menu-dropdown context-menu act-row-context-menu';
    actCtxMenu.setAttribute('role', 'menu');
    actCtxMenu.setAttribute('aria-label', 'Application Actions');
    actCtxMenu.hidden = true;

    const actBombBtn = document.createElement('button');
    actBombBtn.type = 'button';
    actBombBtn.className = 'menu-action act-bomb-action';
    actBombBtn.setAttribute('role', 'menuitem');
    actBombBtn.appendChild(createBombIconSvg(14));
    const actBombLabel = document.createElement('span');
    actBombLabel.textContent = 'Stop';
    actBombBtn.appendChild(actBombLabel);
    actCtxMenu.appendChild(actBombBtn);
    document.body.appendChild(actCtxMenu);

    let actCtxTargetSlug = null;

    actBombBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      const targetSlug = actCtxTargetSlug;
      actCtxMenu.hidden = true;
      actCtxTargetSlug = null;
      if (!targetSlug) return;
      const targets = getClosableProcsBySlug(targetSlug);
      if (targets.length === 0) return;
      targets.forEach(function (t) {
        t.closeFn();
      });
      sampleActivityMetrics(true);
      if (document.body.contains(root)) {
        renderActivityTab();
      }
    });

    const actStatusBar = document.createElement('div');
    actStatusBar.className = 'stats-statusbar mono';
    const actStatusLeft = document.createElement('span');
    const actStatusRight = document.createElement('span');
    actStatusRight.textContent = 'Stored locally in browser (.db)';
    actStatusBar.appendChild(actStatusLeft);
    actStatusBar.appendChild(actStatusRight);

    actPanel.appendChild(actKpiGrid);
    actPanel.appendChild(actToolbar);
    actPanel.appendChild(actTableWrap);
    actPanel.appendChild(actStatusBar);

    root.appendChild(tabBar);
    root.appendChild(usagePanel);
    root.appendChild(actPanel);
    root.appendChild(achPanel);
    root.appendChild(appPanel);

    const ACH_ICON_GRIDS = {
      opens: [
        '....xxxx....',
        '...xoooxx...',
        '..xooxxoxx..',
        '..xoooooo...',
        '.xx..xx..xx.',
        '.xo..oo..ox.',
        '.xo.oooo.ox.',
        '.xx.o..o.xx.',
        '....o..o....',
        '...oo..oo...',
        '............',
        '............'
      ],
      timeMs: [
        '.xxxxxxxxxx.',
        '.xoooooooox.',
        '..xooxxoox..',
        '...xooxox...',
        '....xoxx....',
        '....xoxx....',
        '...xooxox...',
        '..xo.oo.ox..',
        '.xo.oooo.ox.',
        '.xoooooooox.',
        '.xxxxxxxxxx.',
        '............'
      ],
      clicks: [
        '..xx........',
        '..xox.......',
        '..xoox......',
        '..xooox.....',
        '..xoooox....',
        '..xooooox...',
        '..xoooooox..',
        '..xoooxxxx..',
        '..xo.ox.....',
        '..xx..ox....',
        '......ox....',
        '......xx....'
      ],
      action: [
        '.....xxx....',
        '....xxox....',
        '...xxoxx....',
        '..xxooxxxxxx',
        '.xxoooooooox',
        '.xxxxxxxxox.',
        '.....xxoxx..',
        '....xxoxx...',
        '...xxoxx....',
        '...xoox.....',
        '...xxx......',
        '............'
      ],
      hidden: [
        '...xxxxxx...',
        '..xoooooox..',
        '.xooxxxxoox.',
        '.xox...xoox.',
        '......xxox..',
        '.....xxox...',
        '....xxox....',
        '....xox.....',
        '............',
        '....xxx.....',
        '....xox.....',
        '....xxx.....'
      ]
    };

    const createAchievementBadgeSvg = function (key, px) {
      const grid = ACH_ICON_GRIDS[key] || ACH_ICON_GRIDS.action;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 12 12');
      svg.setAttribute('width', String(px));
      svg.setAttribute('height', String(px));
      svg.setAttribute('shape-rendering', 'crispEdges');
      svg.setAttribute('aria-hidden', 'true');
      svg.classList.add('ach-pixel-svg');
      for (let r = 0; r < grid.length; r++) {
        const row = grid[r];
        for (let c = 0; c < row.length; c++) {
          const ch = row.charAt(c);
          if (ch === '.') continue;
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', String(c));
          rect.setAttribute('y', String(r));
          rect.setAttribute('width', '1');
          rect.setAttribute('height', '1');
          rect.setAttribute('class', ch === 'x' ? 'ach-px-outline' : 'ach-px-fill');
          svg.appendChild(rect);
        }
      }
      return svg;
    };

    const createAchievementIcon = function (item, size) {
      const px = size || 28;
      if (item.hidden || !item.app || item.app === 'general') {
        return createAchievementBadgeSvg('hidden', px);
      }
      if (item.app === 'ri') {
        return createAchievementBadgeSvg('action', px);
      }
      const iconSlug = item.app === 'shell' ? 'linux-shell' : item.app;
      const wrap = document.createElement('span');
      wrap.className = 'ach-app-icon-wrap';
      wrap.appendChild(createAppIconVisual(iconSlug, Math.round(px * 0.92), 'ach-app-icon-img'));

      const badgeKey = item.kind === 'action' ? 'action' : (item.track || 'action');
      const badge = document.createElement('span');
      badge.className = 'ach-track-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.appendChild(createAchievementBadgeSvg(badgeKey, Math.max(10, Math.round(px * 0.42))));
      wrap.appendChild(badge);
      return wrap;
    };

    const getAchievementDifficulty = function (item) {
      if (item.hidden) return { key: 'hidden', label: 'Hidden' };
      if (item.tier) return { key: item.tier, label: item.tierLabel || item.tier };
      if (item.kind === 'action') return { key: 'action', label: 'Action' };
      return { key: 'beginner', label: 'Standard' };
    };

    const openAchievementPopup = function (item, prog) {
      const existing = document.getElementById('ach-detail-backdrop');
      if (existing) existing.remove();

      const diff = getAchievementDifficulty(item);
      const isSecret = Boolean(item.hidden && !prog.unlocked);

      const backdrop = document.createElement('div');
      backdrop.id = 'ach-detail-backdrop';
      backdrop.className = 'ach-detail-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');

      const modal = document.createElement('div');
      modal.className = 'ach-detail-modal diff-' + diff.key + (prog.unlocked ? ' is-unlocked' : ' is-locked');

      const head = document.createElement('div');
      head.className = 'ach-detail-head';
      const chip = document.createElement('span');
      chip.className = 'ach-chip chip-' + diff.key;
      chip.textContent = isSecret ? 'Hidden' : (item.hidden ? 'Secret' : diff.label);
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ach-detail-close';
      closeBtn.setAttribute('aria-label', 'Close achievement details');
      closeBtn.textContent = 'X';
      head.appendChild(chip);
      head.appendChild(closeBtn);

      const body = document.createElement('div');
      body.className = 'ach-detail-body';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'ach-detail-icon diff-' + diff.key + (prog.unlocked ? ' is-unlocked' : ' is-locked');
      iconWrap.appendChild(createAchievementIcon(item, 44));

      const title = document.createElement('h3');
      title.className = 'ach-detail-title';
      title.textContent = isSecret ? '???' : item.name;

      const desc = document.createElement('p');
      desc.className = 'ach-detail-desc';
      desc.textContent = isSecret ? 'Hidden achievement — keep exploring!' : item.desc;

      body.appendChild(iconWrap);
      body.appendChild(title);
      body.appendChild(desc);

      if (prog.unlocked) {
        const status = document.createElement('div');
        status.className = 'ach-detail-status is-unlocked mono';
        status.textContent = 'Unlocked!';
        body.appendChild(status);
      } else if (!item.hidden) {
        const pRow = document.createElement('div');
        pRow.className = 'ach-card-progress mono';
        const curLabel = item.track === 'timeMs'
          ? Math.floor(prog.current / 60000) + 'm'
          : (item.unit ? Math.round(prog.current) + ' ' + item.unit : String(prog.current));
        const tgtLabel = item.track === 'timeMs'
          ? Math.round(prog.target / 60000) + 'm'
          : (item.unit ? prog.target + ' ' + item.unit : String(prog.target));
        pRow.textContent = curLabel + ' / ' + tgtLabel + ' (' + prog.pct + '%)';
        const mini = document.createElement('div');
        mini.className = 'ach-mini-track';
        const miniFill = document.createElement('div');
        miniFill.className = 'ach-mini-fill';
        miniFill.style.width = prog.pct + '%';
        mini.appendChild(miniFill);
        body.appendChild(pRow);
        body.appendChild(mini);
      } else {
        const status = document.createElement('div');
        status.className = 'ach-detail-status mono';
        status.textContent = 'Locked';
        body.appendChild(status);
      }

      modal.appendChild(head);
      modal.appendChild(body);
      backdrop.appendChild(modal);

      const closeModal = function () {
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
      };
      const onKey = function (ev) {
        if (ev.key === 'Escape') closeModal();
      };
      closeBtn.addEventListener('click', closeModal);
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) closeModal();
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(backdrop);
      closeBtn.focus();
    };

    const renderAchievementsTab = function () {
      const ach = window.CarnsiAchievements;
      achPanel.textContent = '';
      if (!ach) {
        const msg = document.createElement('div');
        msg.className = 'ach-empty';
        msg.textContent = 'Achievements module not loaded.';
        achPanel.appendChild(msg);
        return;
      }
      const profileId = getAchievementProfileId();
      const state = ach.loadState(profileId);
      const total = ach.CATALOG.length;
      const unlockedCount = ach.CATALOG.reduce(function (n, item) {
        return n + (state.unlocked[item.id] ? 1 : 0);
      }, 0);
      const pct = total > 0 ? Math.round((unlockedCount / total) * 100) : 0;

      const header = document.createElement('div');
      header.className = 'ach-header';
      const titleRow = document.createElement('div');
      titleRow.className = 'ach-header-row';
      const groupTitle = document.createElement('div');
      groupTitle.className = 'ach-group-title';
      groupTitle.textContent = ach.GROUP;
      const countLbl = document.createElement('div');
      countLbl.className = 'ach-count mono';
      countLbl.textContent = unlockedCount + ' / ' + total + ' unlocked (' + pct + '%)';
      titleRow.appendChild(groupTitle);
      titleRow.appendChild(countLbl);

      const barTrack = document.createElement('div');
      barTrack.className = 'ach-progress-track';
      const barFill = document.createElement('div');
      barFill.className = 'ach-progress-fill';
      barFill.style.width = pct + '%';
      barTrack.appendChild(barFill);

      header.appendChild(titleRow);
      header.appendChild(barTrack);
      achPanel.appendChild(header);

      const sections = ['general', 'ri'].concat(ach.APP_SLUGS);
      sections.forEach(function (secKey) {
        const items = ach.CATALOG.filter(function (c) { return c.app === secKey; });
        if (items.length === 0) return;

        const sec = document.createElement('section');
        sec.className = 'ach-section';

        const secHead = document.createElement('div');
        secHead.className = 'ach-section-head';
        const secTitle = document.createElement('span');
        secTitle.textContent = secKey === 'general' ? 'Hidden' : (secKey === 'ri' ? 'Ri' : (ach.APP_TITLES[secKey] || secKey));
        const secDone = items.filter(function (c) { return Boolean(state.unlocked[c.id]); }).length;
        const secCount = document.createElement('span');
        secCount.className = 'mono';
        secCount.textContent = secDone + ' / ' + items.length;
        secHead.appendChild(secTitle);
        secHead.appendChild(secCount);
        sec.appendChild(secHead);

        const grid = document.createElement('div');
        grid.className = 'ach-grid ach-icon-grid';
        items.forEach(function (item) {
          const prog = ach.getProgress(item, appStats, state);
          const diff = getAchievementDifficulty(item);
          const labelName = (item.hidden && !prog.unlocked) ? 'Hidden achievement' : item.name;

          const tile = document.createElement('button');
          tile.type = 'button';
          tile.className = 'ach-icon-tile diff-' + diff.key + (prog.unlocked ? ' is-unlocked' : ' is-locked');
          tile.title = labelName;
          tile.setAttribute('aria-label', labelName + (prog.unlocked ? ' (unlocked)' : ' (locked)'));
          tile.appendChild(createAchievementIcon(item, 30));
          tile.addEventListener('click', function () {
            openAchievementPopup(item, prog);
          });
          grid.appendChild(tile);
        });

        sec.appendChild(grid);
        achPanel.appendChild(sec);
      });
    };

    const setActiveTab = function (tab) {
      const showActivity = tab === 'activity';
      const showAch = tab === 'achievements';
      const showApp = tab === 'application';
      const showUsage = !showActivity && !showAch && !showApp;
      usagePanel.hidden = !showUsage;
      actPanel.hidden = !showActivity;
      achPanel.hidden = !showAch;
      appPanel.hidden = !showApp;
      usageTabBtn.classList.toggle('is-active', showUsage);
      usageTabBtn.setAttribute('aria-selected', String(showUsage));
      actTabBtn.classList.toggle('is-active', showActivity);
      actTabBtn.setAttribute('aria-selected', String(showActivity));
      achTabBtn.classList.toggle('is-active', showAch);
      achTabBtn.setAttribute('aria-selected', String(showAch));
      appTabBtn.classList.toggle('is-active', showApp);
      appTabBtn.setAttribute('aria-selected', String(showApp));
      if (showActivity) {
        sampleActivityMetrics(false);
        renderActivityTab();
      } else if (showAch) {
        evaluateAchievements(true, true);
        renderAchievementsTab();
      } else if (showApp) {
        renderApplicationTab();
      } else {
        render();
      }
    };

    usageTabBtn.addEventListener('click', function () { setActiveTab('usage'); });
    actTabBtn.addEventListener('click', function () { setActiveTab('activity'); });
    achTabBtn.addEventListener('click', function () { setActiveTab('achievements'); });
    appTabBtn.addEventListener('click', function () { setActiveTab('application'); });

    const renderActivityTab = function () {
      const rows = getActivityDbRows();
      const totalSamples = rows.reduce(function (s, r) { return s + (r.samples || 0); }, 0);
      const peakMem = rows.reduce(function (m, r) { return Math.max(m, r.peakMemoryMb || 0); }, 0);
      const peakCpu = rows.reduce(function (m, r) { return Math.max(m, r.peakCpuPct || 0); }, 0);

      actKpiAppsEl.textContent = rows.length.toLocaleString();
      actKpiSamplesEl.textContent = totalSamples.toLocaleString();
      actKpiMemEl.textContent = peakMem.toFixed(1) + ' MB';
      actKpiCpuEl.textContent = peakCpu.toFixed(1) + '%';

      actThButtons.forEach(function (item) {
        const active = item.key === actSortKey;
        const arrow = active ? (actSortDir === 'desc' ? ' ▼' : ' ▲') : '';
        item.btn.textContent = item.label + arrow;
        item.btn.classList.toggle('is-active', active);
      });

      const q = actFilterText.trim().toLowerCase();
      const filtered = rows.filter(function (r) {
        if (!q) return true;
        return r.title.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) || (r.lastStatus || '').toLowerCase().includes(q);
      });

      const dir = actSortDir === 'desc' ? -1 : 1;
      filtered.sort(function (a, b) {
        if (actSortKey === 'title' || actSortKey === 'lastStatus') {
          return String(a[actSortKey] || '').localeCompare(String(b[actSortKey] || '')) * dir;
        }
        return ((Number(a[actSortKey]) || 0) - (Number(b[actSortKey]) || 0)) * dir;
      });

      actTbody.textContent = '';
      if (filtered.length === 0) {
        const emptyRow = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 8;
        td.className = 'stats-empty mono';
        td.textContent = q ? 'No matching recorded apps.' : 'No activity monitor samples recorded yet.';
        emptyRow.appendChild(td);
        actTbody.appendChild(emptyRow);
      } else {
        filtered.forEach(function (r) {
          const tr = document.createElement('tr');

          const tdApp = document.createElement('td');
          tdApp.className = 'stats-cell-app';
          const appWrap = document.createElement('div');
          appWrap.className = 'stats-app-cell-inner';
          appWrap.appendChild(createAppIconSvg(r.slug, 14));
          const name = document.createElement('span');
          name.className = 'stats-app-name';
          name.textContent = r.title;
          appWrap.appendChild(name);
          tdApp.appendChild(appWrap);

          const tdSamples = document.createElement('td');
          tdSamples.className = 'stats-cell-num mono';
          tdSamples.textContent = (r.samples || 0).toLocaleString();

          const tdAvgMem = document.createElement('td');
          tdAvgMem.className = 'stats-cell-num mono';
          tdAvgMem.textContent = (r.avgMemoryMb || 0).toFixed(1) + ' MB';

          const tdPeakMem = document.createElement('td');
          tdPeakMem.className = 'stats-cell-num mono';
          tdPeakMem.textContent = (r.peakMemoryMb || 0).toFixed(1) + ' MB';

          const tdAvgCpu = document.createElement('td');
          tdAvgCpu.className = 'stats-cell-num mono';
          tdAvgCpu.textContent = (r.avgCpuPct || 0).toFixed(1) + '%';

          const tdPeakCpu = document.createElement('td');
          tdPeakCpu.className = 'stats-cell-num mono';
          tdPeakCpu.textContent = (r.peakCpuPct || 0).toFixed(1) + '%';

          const tdUp = document.createElement('td');
          tdUp.className = 'stats-cell-num mono';
          tdUp.textContent = formatStatDuration(r.totalUptimeMs || 0);

          const tdStatus = document.createElement('td');
          const badge = document.createElement('span');
          badge.className = 'act-status-badge' + (r.lastStatus === 'Active' ? ' is-active' : '');
          badge.textContent = r.lastStatus || 'Closed';
          tdStatus.appendChild(badge);

          tr.appendChild(tdApp);
          tr.appendChild(tdSamples);
          tr.appendChild(tdAvgMem);
          tr.appendChild(tdPeakMem);
          tr.appendChild(tdAvgCpu);
          tr.appendChild(tdPeakCpu);
          tr.appendChild(tdUp);
          tr.appendChild(tdStatus);
          tr.classList.add('act-row-clickable');
          tr.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            e.stopPropagation();
            closeAllMenus();
            actCtxTargetSlug = r.slug;
            const closable = getClosableProcsBySlug(r.slug);
            const canStop = closable.length > 0;
            actBombBtn.disabled = !canStop;
            actBombLabel.textContent = closable.length > 1 ? 'Stop (' + closable.length + ')' : 'Stop';
            const label = canStop
              ? 'Stop ' + r.title
              : (r.slug === 'apps' || r.slug === 'activity-monitor'
                ? r.title + ' cannot be stopped'
                : r.title + ' is not running');
            actBombBtn.title = label;
            actBombBtn.setAttribute('aria-label', label);

            actCtxMenu.hidden = false;
            const menuRect = actCtxMenu.getBoundingClientRect();
            const pad = 4;
            const maxX = Math.max(pad, window.innerWidth - menuRect.width - pad);
            const maxY = Math.max(pad, window.innerHeight - menuRect.height - pad);
            actCtxMenu.style.left = Math.min(Math.max(e.clientX, pad), maxX) + 'px';
            actCtxMenu.style.top = Math.min(Math.max(e.clientY, pad), maxY) + 'px';
          });
          actTbody.appendChild(tr);
        });
      }

      const d = new Date();
      const stamp =
        String(d.getHours()).padStart(2, '0') + ':' +
        String(d.getMinutes()).padStart(2, '0') + ':' +
        String(d.getSeconds()).padStart(2, '0');
      actStatusLeft.textContent = filtered.length + ' apps | Updated ' + stamp;
    };

    actFilterInput.addEventListener('input', function () {
      actFilterText = actFilterInput.value || '';
      renderActivityTab();
    });

    actRefreshBtn.addEventListener('click', function () {
      sampleActivityMetrics(true);
      renderActivityTab();
    });

    actExportBtn.addEventListener('click', function () {
      exportActivityDbJson();
    });

    actResetBtn.addEventListener('click', async function () {
      if (await window.RCDialog.confirm('Reset all recorded Activity Monitor statistics?', { title: 'Reset Statistics', okText: 'Reset', danger: true })) {
        resetActivityDb();
        renderActivityTab();
      }
    });

    const render = function () {
      const rows = getStatsReportRows();
      const totalOpens = rows.reduce(function (s, r) { return s + r.opens; }, 0);
      const totalTimeMs = rows.reduce(function (s, r) { return s + r.timeMs; }, 0);
      const totalClicks = rows.reduce(function (s, r) { return s + r.clicks; }, 0);
      const totalKeys = rows.reduce(function (s, r) { return s + r.keystrokes; }, 0);
      const maxTime = rows.reduce(function (m, r) { return Math.max(m, r.timeMs); }, 0);

      kpiOpensEl.textContent = totalOpens.toLocaleString();
      kpiTimeEl.textContent = formatStatDuration(totalTimeMs);
      kpiClicksEl.textContent = totalClicks.toLocaleString();
      kpiKeysEl.textContent = totalKeys.toLocaleString();

      thButtons.forEach(function (item) {
        const active = item.key === sortKey;
        const arrow = active ? (sortDir === 'desc' ? ' ▼' : ' ▲') : '';
        item.btn.textContent = item.label + arrow;
        item.btn.classList.toggle('is-active', active);
      });

      const q = filterText.trim().toLowerCase();
      const filtered = rows.filter(function (r) {
        if (!q) return true;
        return r.title.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q);
      });

      const dir = sortDir === 'desc' ? -1 : 1;
      filtered.sort(function (a, b) {
        if (sortKey === 'title') {
          return a.title.localeCompare(b.title) * dir;
        }
        if (a[sortKey] !== b[sortKey]) return (a[sortKey] - b[sortKey]) * dir;
        if (b.opens !== a.opens) return b.opens - a.opens;
        return a.title.localeCompare(b.title);
      });

      tbody.textContent = '';
      if (filtered.length === 0) {
        const emptyRow = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'stats-empty mono';
        td.textContent = q ? 'No matching applications.' : 'No application activity recorded yet.';
        emptyRow.appendChild(td);
        tbody.appendChild(emptyRow);
      } else {
        filtered.forEach(function (r) {
          const tr = document.createElement('tr');

          const tdApp = document.createElement('td');
          tdApp.className = 'stats-cell-app';
          const appWrap = document.createElement('div');
          appWrap.className = 'stats-app-cell-inner';
          const icon = createAppIconSvg(r.slug, 14);
          const name = document.createElement('span');
          name.className = 'stats-app-name';
          name.textContent = r.title;
          appWrap.appendChild(icon);
          appWrap.appendChild(name);
          tdApp.appendChild(appWrap);

          const tdOpens = document.createElement('td');
          tdOpens.className = 'stats-cell-num mono';
          tdOpens.textContent = r.opens.toLocaleString();

          const tdTime = document.createElement('td');
          tdTime.className = 'stats-cell-time mono';
          const timeText = document.createElement('span');
          timeText.textContent = formatStatDuration(r.timeMs);
          tdTime.appendChild(timeText);
          if (maxTime > 0 && r.timeMs > 0) {
            const barTrack = document.createElement('span');
            barTrack.className = 'stats-bar-track';
            barTrack.setAttribute('aria-hidden', 'true');
            const barFill = document.createElement('span');
            barFill.className = 'stats-bar-fill';
            const pct = Math.max(4, Math.round((r.timeMs / maxTime) * 100));
            barFill.style.width = pct + '%';
            barTrack.appendChild(barFill);
            tdTime.appendChild(barTrack);
          }

          const tdClicks = document.createElement('td');
          tdClicks.className = 'stats-cell-num mono';
          tdClicks.textContent = r.clicks.toLocaleString();

          const tdKeys = document.createElement('td');
          tdKeys.className = 'stats-cell-num mono';
          tdKeys.textContent = r.keystrokes.toLocaleString();

          tr.appendChild(tdApp);
          tr.appendChild(tdOpens);
          tr.appendChild(tdTime);
          tr.appendChild(tdClicks);
          tr.appendChild(tdKeys);
          tbody.appendChild(tr);
        });
      }

      const d = new Date();
      const stamp =
        String(d.getHours()).padStart(2, '0') + ':' +
        String(d.getMinutes()).padStart(2, '0') + ':' +
        String(d.getSeconds()).padStart(2, '0');
      statusLeft.textContent = filtered.length + ' apps | Updated ' + stamp;
    };

    filterInput.addEventListener('input', function () {
      filterText = filterInput.value || '';
      render();
    });

    refreshBtn.addEventListener('click', function () {
      flushActiveAppTime(false);
      render();
    });

    exportBtn.addEventListener('click', function () {
      exportAppStatsJson();
    });

    resetBtn.addEventListener('click', async function () {
      if (await window.RCDialog.confirm('Reset all recorded application statistics?', { title: 'Reset Statistics', okText: 'Reset', danger: true })) {
        resetAppStats();
        render();
      }
    });

    statsListeners.add(render);
    activityListeners.add(renderActivityTab);
    achievementListeners.add(renderAchievementsTab);
    telemetryListeners.add(renderApplicationTab);
    startEventLoopProbe();
    sampleActivityMetrics(false);
    render();
    renderActivityTab();
    renderApplicationTab();

    return {
      el: root,
      refresh: function () {
        render();
        renderActivityTab();
        renderAchievementsTab();
        renderApplicationTab();
      },
      destroy: function () {
        statsListeners.delete(render);
        activityListeners.delete(renderActivityTab);
        achievementListeners.delete(renderAchievementsTab);
        telemetryListeners.delete(renderApplicationTab);
        if (actCtxMenu.parentNode) {
          actCtxMenu.parentNode.removeChild(actCtxMenu);
        }
      }
    };
  }

  async function uninstallInstalledApp(slug) {
    if (!slug) return;
    if (isProtectedSystemApp(slug)) {
      throw new Error('System management apps cannot be uninstalled.');
    }
    if (openAppWindows.has(slug)) {
      const win = openAppWindows.get(slug);
      if (win && typeof win.closeWindow === 'function') {
        win.closeWindow();
      }
    }
    if (state.mountedSlug === slug) {
      unmountApp();
    }
    const cardEntry = cardRegistry.get(slug);
    if (cardEntry) {
      revokeSessionHolder(cardEntry.sessionHolder);
    }
    if (window.AppLoader) {
      window.AppLoader.revokeInstalledIconUrl(slug);
    }
    if (window.AppStore) {
      await window.AppStore.uninstall(slug);
    }
    if (hiddenAppsSet.delete(slug)) {
      saveHiddenApps();
    }
    removeAppStats(slug);
    addLog('Uninstalled app: ' + slug);
    window.dispatchEvent(new CustomEvent('rc-apps-changed'));
  }

  async function uninstallAllInstalledApps() {
    const installed = state.apps.filter(function (app) {
      return isInstalledApp(app) && !isProtectedSystemApp(app.slug);
    });
    installed.forEach(function (app) {
      if (openAppWindows.has(app.slug)) {
        const win = openAppWindows.get(app.slug);
        if (win && typeof win.closeWindow === 'function') {
          win.closeWindow();
        }
      }
      if (state.mountedSlug === app.slug) {
        unmountApp();
      }
      const cardEntry = cardRegistry.get(app.slug);
      if (cardEntry) {
        revokeSessionHolder(cardEntry.sessionHolder);
      }
      hiddenAppsSet.delete(app.slug);
      removeAppStats(app.slug);
    });
    saveHiddenApps();
    if (window.AppLoader) {
      window.AppLoader.revokeAllIconUrls();
    }
    if (window.AppStore) {
      await window.AppStore.uninstallAll();
    }
    addLog('Uninstalled all user-installed apps');
    window.dispatchEvent(new CustomEvent('rc-apps-changed'));
  }

  let activeAppManagerCtrl = null;
  let mainMobileSwitcher = null;
  let mobileAppOverlayEl = null;
  let mobileAppOverlaySession = null;
  let mobileAppOverlayApp = null;

  function ensureMainMobileSwitcher() {
    if (mainMobileSwitcher) return mainMobileSwitcher;
    if (!window.RCMobileSwitcher || typeof window.RCMobileSwitcher.create !== 'function') return null;
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return null;
    mainMobileSwitcher = window.RCMobileSwitcher.create({
      screenEl: screen,
      isSimulator: false,
      autoCloseMs: 5000,
      createIconEl: function (descriptor) {
        if (descriptor && descriptor.iconKind) {
          return createAppIconSvg(descriptor.iconKind, 16);
        }
        if (descriptor && descriptor.app) {
          return createAppIconVisual(descriptor.app, 16, 'mobile-app-icon-img');
        }
        return null;
      },
      createHeader: function (descriptor, api) {
        const header = document.createElement('header');
        header.className = 'mobile-status-bar mobile-stats-header';

        const left = document.createElement('div');
        left.className = 'mobile-status-left';
        if (descriptor && descriptor.iconKind) {
          left.appendChild(createAppIconSvg(descriptor.iconKind, 14));
        }
        const title = document.createElement('span');
        title.className = 'mobile-status-title';
        title.textContent = (descriptor && descriptor.title) || (descriptor && descriptor.slug) || '';
        left.appendChild(title);

        const right = document.createElement('div');
        right.className = 'mobile-status-left';

        if (descriptor && descriptor.app && !isInstalledApp(descriptor.app) && descriptor.app.url) {
          const openTabBtn = document.createElement('button');
          openTabBtn.type = 'button';
          openTabBtn.className = 'mobile-dock-btn mobile-open-tab-btn';
          openTabBtn.title = 'Open App Page';
          openTabBtn.setAttribute('aria-label', 'Open App Page');
          openTabBtn.appendChild(createOpenPageIconSvg(14));
          openTabBtn.addEventListener('click', function () {
            openAppInNewWindow(descriptor.app);
          });
          right.appendChild(openTabBtn);
        }

        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
        backBtn.title = 'Home';
        backBtn.setAttribute('aria-label', 'Home');
        backBtn.appendChild(createMobileHomeIconSvg(14));
        backBtn.addEventListener('click', function () {
          api.goHome();
        });
        right.appendChild(backBtn);

        header.appendChild(left);
        header.appendChild(right);
        return header;
      },
      onActiveChange: function (slug, descriptor) {
        mobileStatsOpen = slug === 'statistics';
        mobileAppOverlayApp = (descriptor && descriptor.app) ? descriptor.app : null;
      },
      onHome: function () {
        mobileStatsOpen = false;
        mobileAppOverlayApp = null;
      }
    });
    return mainMobileSwitcher;
  }

  function closeMobileAppOverlay() {
    if (mainMobileSwitcher) {
      mainMobileSwitcher.goHome();
      return;
    }
    if (mobileAppOverlaySession && typeof mobileAppOverlaySession.revoke === 'function') {
      mobileAppOverlaySession.revoke();
    }
    mobileAppOverlaySession = null;
    if (mobileAppOverlayApp && mobileAppOverlayApp.slug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
      window.RCSecureStore.closeAppScope(mobileAppOverlayApp.slug);
    }
    mobileAppOverlayApp = null;
    if (mobileAppOverlayEl) {
      mobileAppOverlayEl.hidden = true;
      const body = mobileAppOverlayEl.querySelector('.mobile-stats-body');
      if (body) body.textContent = '';
      const openBtn = mobileAppOverlayEl.querySelector('.mobile-open-tab-btn');
      if (openBtn) openBtn.hidden = true;
    }
  }

  function openMobileAppOverlay(app) {
    if (!app) return;
    promptAuthThen(app.slug, app.title || app.slug, function () {
      const switcher = ensureMainMobileSwitcher();
      if (switcher) {
        recordAppUse(app.slug);
        switcher.openApp({
          slug: app.slug,
          title: app.title || app.slug,
          app: app,
          mount: async function (body) {
            if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug) {
              window.RCSecureStore.openAppScope(app.slug);
            }
            const iframe = document.createElement('iframe');
            iframe.title = app.title || app.slug;
            iframe.style.width = '100%';
            iframe.style.height = '100%';
            iframe.style.border = '0';
            iframe.style.display = 'block';
            let localSession = null;
            let closed = false;

            const cleanup = function () {
              closed = true;
              if (localSession && typeof localSession.revoke === 'function') {
                localSession.revoke();
                localSession = null;
              }
              if (window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function' && app.slug) {
                window.RCSecureStore.closeAppScope(app.slug);
              }
            };

            if (isInstalledApp(app)) {
              if (!window.AppLoader || typeof window.AppLoader.mountInstalledApp !== 'function') {
                const msg = document.createElement('div');
                msg.className = 'apps-empty mono';
                msg.textContent = 'App loader unavailable.';
                body.appendChild(msg);
                return { destroy: cleanup };
              }
              try {
                const session = await window.AppLoader.mountInstalledApp(app.slug);
                if (closed) {
                  if (session && typeof session.revoke === 'function') session.revoke();
                  return { destroy: cleanup };
                }
                localSession = session;
                const sandboxAttr = (app.allowStorage && window.AppLoader.SANDBOX_STORAGE_ATTR)
                  ? window.AppLoader.SANDBOX_STORAGE_ATTR
                  : window.AppLoader.SANDBOX_ATTR;
                iframe.setAttribute('sandbox', sandboxAttr);
                iframe.src = session.entryUrl;
                body.appendChild(iframe);
                return { iframe: iframe, destroy: cleanup };
              } catch (err) {
                const msg = document.createElement('div');
                msg.className = 'apps-empty mono';
                msg.textContent = 'Failed to launch app: ' + (err && err.message ? err.message : String(err));
                body.appendChild(msg);
                return { destroy: cleanup };
              }
            } else {
              iframe.src = app.url;
              body.appendChild(iframe);
              return { iframe: iframe, destroy: cleanup };
            }
          }
        });
        return;
      }
      mountMobileAppOverlay(app);
    });
  }

  async function mountMobileAppOverlay(app) {
    if (!app) return;
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return;
    recordAppUse(app.slug);

    if (!mobileAppOverlayEl) {
      mobileAppOverlayEl = document.createElement('div');
      mobileAppOverlayEl.id = 'mobile-app-overlay';
      mobileAppOverlayEl.className = 'mobile-stats-overlay';
      mobileAppOverlayEl.setAttribute('role', 'dialog');

      const header = document.createElement('header');
      header.className = 'mobile-status-bar mobile-stats-header';

      const left = document.createElement('div');
      left.className = 'mobile-status-left';
      const title = document.createElement('span');
      title.className = 'mobile-status-title';
      left.appendChild(title);

      const right = document.createElement('div');
      right.className = 'mobile-status-left';

      const openTabBtn = document.createElement('button');
      openTabBtn.type = 'button';
      openTabBtn.className = 'mobile-dock-btn mobile-open-tab-btn';
      openTabBtn.title = 'Open App Page';
      openTabBtn.setAttribute('aria-label', 'Open App Page');
      openTabBtn.appendChild(createOpenPageIconSvg(14));
      openTabBtn.addEventListener('click', function () {
        if (mobileAppOverlayApp && !isInstalledApp(mobileAppOverlayApp) && mobileAppOverlayApp.url) {
          openAppInNewWindow(mobileAppOverlayApp);
        }
      });

      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
      backBtn.title = 'Home';
      backBtn.setAttribute('aria-label', 'Home');
      backBtn.appendChild(createMobileHomeIconSvg(14));
      backBtn.addEventListener('click', closeMobileAppOverlay);

      right.appendChild(openTabBtn);
      right.appendChild(backBtn);

      header.appendChild(left);
      header.appendChild(right);

      const body = document.createElement('div');
      body.className = 'mobile-stats-body';
      body.style.padding = '0';
      body.style.overflow = 'hidden';

      mobileAppOverlayEl.appendChild(header);
      mobileAppOverlayEl.appendChild(body);
      screen.appendChild(mobileAppOverlayEl);
    }

    if (mobileAppOverlaySession && typeof mobileAppOverlaySession.revoke === 'function') {
      mobileAppOverlaySession.revoke();
      mobileAppOverlaySession = null;
    }
    if (mobileAppOverlayApp && mobileAppOverlayApp.slug && mobileAppOverlayApp.slug !== app.slug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
      window.RCSecureStore.closeAppScope(mobileAppOverlayApp.slug);
    }
    if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function' && app.slug && (!mobileAppOverlayApp || mobileAppOverlayApp.slug !== app.slug)) {
      window.RCSecureStore.openAppScope(app.slug);
    }
    mobileAppOverlayApp = app;
    mobileAppOverlayEl.setAttribute('aria-label', app.title || app.slug);
    const titleEl = mobileAppOverlayEl.querySelector('.mobile-status-title');
    if (titleEl) titleEl.textContent = app.title || app.slug;
    const openBtn = mobileAppOverlayEl.querySelector('.mobile-open-tab-btn');
    if (openBtn) openBtn.hidden = isInstalledApp(app) || !app.url;

    const body = mobileAppOverlayEl.querySelector('.mobile-stats-body');
    if (!body) return;
    body.textContent = '';
    mobileAppOverlayEl.hidden = false;

    const iframe = document.createElement('iframe');
    iframe.title = app.title || app.slug;
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';
    iframe.style.display = 'block';

    if (isInstalledApp(app)) {
      if (!window.AppLoader || typeof window.AppLoader.mountInstalledApp !== 'function') {
        const msg = document.createElement('div');
        msg.className = 'apps-empty mono';
        msg.textContent = 'App loader unavailable.';
        body.appendChild(msg);
        return;
      }
      try {
        const session = await window.AppLoader.mountInstalledApp(app.slug);
        if (mobileAppOverlayApp !== app || mobileAppOverlayEl.hidden) {
          if (session && typeof session.revoke === 'function') session.revoke();
          return;
        }
        mobileAppOverlaySession = session;
        const sandboxAttr = (app.allowStorage && window.AppLoader.SANDBOX_STORAGE_ATTR)
          ? window.AppLoader.SANDBOX_STORAGE_ATTR
          : window.AppLoader.SANDBOX_ATTR;
        iframe.setAttribute('sandbox', sandboxAttr);
        iframe.src = session.entryUrl;
        body.appendChild(iframe);
      } catch (err) {
        const msg = document.createElement('div');
        msg.className = 'apps-empty mono';
        msg.textContent = 'Failed to launch app: ' + (err && err.message ? err.message : String(err));
        body.appendChild(msg);
      }
    } else {
      iframe.src = app.url;
      body.appendChild(iframe);
    }
  }

  let mobileAppManagerOverlayEl = null;
  let mobileAppManagerViewCtrl = null;

  function buildAppManagerView() {
    if (!window.AppManagerUI) return null;
    return window.AppManagerUI.buildView({
      getApps: function () { return state.apps.slice(); },
      getBuiltinSlugs: getBuiltinSlugs,
      isDefaultUnhiddenApp: isDefaultUnhiddenApp,
      isProtectedSystemApp: isProtectedSystemApp,
      isAppHidden: isAppHidden,
      onToggleHidden: setAppHidden,
      launchApp: function (slug) {
        if (isMobileViewport()) {
          const app = state.apps.find(function (a) { return a.slug === slug; });
          if (app) {
            closeMobileAppManagerOverlay();
            openMobileAppOverlay(app);
            return;
          }
        }
        openAppWindow(slug);
      },
      onUninstallApp: uninstallInstalledApp,
      onUninstallAll: uninstallAllInstalledApps,
      notifyAppsChanged: function () {
        window.dispatchEvent(new CustomEvent('rc-apps-changed'));
      },
      formatBytes: formatBytes,
      styles: {
        getActiveKey: function () {
          return normalizeStyleKey(activeAppStyle);
        },
        getBuiltinStyles: function () {
          const ptrApi = window.RCPointerStyles;
          return VALID_APP_STYLES.map(function (key) {
            const meta = BUILTIN_STYLE_META[key] || { name: key };
            const builtinPtr = ptrApi && ptrApi.BUILTIN_POINTER_STYLES && ptrApi.BUILTIN_POINTER_STYLES[key]
              ? Object.assign({}, ptrApi.BUILTIN_POINTER_STYLES[key])
              : null;
            return {
              key: key,
              name: meta.name,
              source: 'builtin',
              palette: PALETTE_PRESETS[key] || DEFAULT_PALETTE,
              pointer: builtinPtr
            };
          });
        },
        applyStyle: function (entry) {
          if (!entry || !entry.key) return;
          if (VALID_APP_STYLES.indexOf(entry.key) !== -1 && PALETTE_PRESETS[entry.key]) {
            applyPalette(PALETTE_PRESETS[entry.key], true, entry.key);
          }
        },
        getActivePointerPref: function () {
          return activePointerStylePref;
        },
        getActiveResolvedPointer: function () {
          return activeResolvedPointer ? Object.assign({}, activeResolvedPointer) : null;
        },
        getPointerStyleGroups: function () {
          return window.RCPointerStyles && typeof window.RCPointerStyles.getPointerStyleGroups === 'function'
            ? window.RCPointerStyles.getPointerStyleGroups()
            : [];
        },
        applyPointerStyle: function (prefKey) {
          applyPointerStyle(prefKey, true);
        },
        openPointerCustomization: function () {
          openAppManagerWindow(null, 'styles');
        },
        resetDefault: function () {
          resetPalette();
        }
      }
    });
  }

  function closeMobileAppManagerOverlay() {
    if (mainMobileSwitcher) {
      mainMobileSwitcher.goHome();
      return;
    }
    if (mobileAppManagerViewCtrl) {
      mobileAppManagerViewCtrl.destroy();
      if (activeAppManagerCtrl === mobileAppManagerViewCtrl) {
        activeAppManagerCtrl = null;
      }
      mobileAppManagerViewCtrl = null;
    }
    if (mobileAppManagerOverlayEl) {
      mobileAppManagerOverlayEl.hidden = true;
      const body = mobileAppManagerOverlayEl.querySelector('.mobile-stats-body');
      if (body) body.textContent = '';
    }
  }

  function openMobileAppManagerOverlay(initialTab) {
    if (isAppAuthRequired('manager')) {
      promptAuthThen('manager', 'Manager', function () {
        openMobileAppManagerOverlay(initialTab);
      });
      return;
    }
    const switcher = ensureMainMobileSwitcher();
    if (switcher) {
      recordAppUse('manager');
      switcher.openApp({
        slug: 'manager',
        title: 'Manager',
        iconKind: 'manager',
        mount: function (body) {
          body.classList.add('app-manager-win-body');
          const viewCtrl = buildAppManagerView();
          if (!viewCtrl) {
            const msg = document.createElement('div');
            msg.className = 'apps-empty mono';
            msg.textContent = 'Manager UI module failed to load.';
            body.appendChild(msg);
            return { destroy: function () {} };
          }
          activeAppManagerCtrl = viewCtrl;
          if (initialTab && typeof viewCtrl.setTab === 'function') {
            viewCtrl.setTab(initialTab);
          }
          body.appendChild(viewCtrl.el);
          return {
            destroy: function () {
              viewCtrl.destroy();
              if (activeAppManagerCtrl === viewCtrl) {
                activeAppManagerCtrl = null;
              }
            }
          };
        }
      });
      return;
    }
    recordAppUse('manager');
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return;

    if (!mobileAppManagerOverlayEl) {
      mobileAppManagerOverlayEl = document.createElement('div');
      mobileAppManagerOverlayEl.id = 'mobile-app-manager-overlay';
      mobileAppManagerOverlayEl.className = 'mobile-stats-overlay';
      mobileAppManagerOverlayEl.setAttribute('role', 'dialog');
      mobileAppManagerOverlayEl.setAttribute('aria-label', 'Manager');

      const header = document.createElement('header');
      header.className = 'mobile-status-bar mobile-stats-header';

      const left = document.createElement('div');
      left.className = 'mobile-status-left';
      left.appendChild(createAppIconSvg('manager', 14));
      const title = document.createElement('span');
      title.className = 'mobile-status-title';
      title.textContent = 'Manager';
      left.appendChild(title);

      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
      backBtn.title = 'Home';
      backBtn.setAttribute('aria-label', 'Home');
      backBtn.appendChild(createMobileHomeIconSvg(14));
      backBtn.addEventListener('click', closeMobileAppManagerOverlay);

      header.appendChild(left);
      header.appendChild(backBtn);

      const body = document.createElement('div');
      body.className = 'mobile-stats-body app-manager-win-body';

      mobileAppManagerOverlayEl.appendChild(header);
      mobileAppManagerOverlayEl.appendChild(body);
      screen.appendChild(mobileAppManagerOverlayEl);
    }

    const body = mobileAppManagerOverlayEl.querySelector('.mobile-stats-body');
    if (body) {
      body.textContent = '';
      if (mobileAppManagerViewCtrl) mobileAppManagerViewCtrl.destroy();
      const viewCtrl = buildAppManagerView();
      if (!viewCtrl) {
        const msg = document.createElement('div');
        msg.className = 'apps-empty mono';
        msg.textContent = 'Manager UI module failed to load.';
        body.appendChild(msg);
      } else {
        mobileAppManagerViewCtrl = viewCtrl;
        activeAppManagerCtrl = viewCtrl;
        if (initialTab && typeof viewCtrl.setTab === 'function') {
          viewCtrl.setTab(initialTab);
        }
        body.appendChild(viewCtrl.el);
      }
    }
    mobileAppManagerOverlayEl.hidden = false;
  }

  function isMobileViewport() {
    return Boolean(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
  }

  function openAppManagerWindow(pushUpFrom, initialTab) {
    promptAuthThen('manager', 'Manager', function () {
      if (isMobileViewport()) {
        openMobileAppManagerOverlay(initialTab);
        return;
      }
      recordAppUse('manager');
      let viewCtrl = null;

      openDesktopWindow(
        {
          slug: 'manager',
          title: 'Manager'
        },
        'manager',
        {
          width: 780,
          height: 560,
          hideOpenTab: true,
          initialTab: initialTab || null,
          pushUpFrom: pushUpFrom || null,
          onForceRefresh: function () {
            if (viewCtrl) viewCtrl.refresh();
          },
          onReopen: function (nextOpts) {
            const tab = nextOpts && nextOpts.initialTab;
            if (viewCtrl) {
              if (tab && typeof viewCtrl.setTab === 'function') {
                viewCtrl.setTab(tab);
              }
              viewCtrl.refresh();
            }
          },
          onClose: function () {
            if (viewCtrl) {
              viewCtrl.destroy();
              if (activeAppManagerCtrl === viewCtrl) {
                activeAppManagerCtrl = null;
              }
              viewCtrl = null;
            } else {
              activeAppManagerCtrl = null;
            }
          },
          buildBody: function (body) {
            body.classList.add('app-manager-win-body');
            viewCtrl = buildAppManagerView();
            if (!viewCtrl) {
              const msg = document.createElement('div');
              msg.className = 'apps-empty mono';
              msg.textContent = 'Manager UI module failed to load.';
              body.appendChild(msg);
              return;
            }
            activeAppManagerCtrl = viewCtrl;
            if (initialTab && typeof viewCtrl.setTab === 'function') {
              viewCtrl.setTab(initialTab);
            }
            body.appendChild(viewCtrl.el);
          }
        }
      );
    });
  }

  let activeMarketplaceCtrl = null;
  let mobileMarketplaceOverlayEl = null;
  let mobileMarketplaceViewCtrl = null;

  function buildMarketplaceView() {
    if (!window.MarketplaceUI) return null;
    return window.MarketplaceUI.buildView({
      getApps: function () {
        if (isMobileViewport()) {
          return state.apps.filter(function (a) {
            return a && !isAppHiddenOnMobile(a.slug);
          });
        }
        return state.apps.slice();
      },
      getBuiltinSlugs: getBuiltinSlugs,
      isDefaultUnhiddenApp: isDefaultUnhiddenApp,
      isProtectedSystemApp: isProtectedSystemApp,
      isAppHidden: isAppHidden,
      onToggleHidden: setAppHidden,
      onUninstallCustom: uninstallInstalledApp,
      launchApp: function (slug) {
        if (isMobileViewport()) {
          const app = state.apps.find(function (a) { return a.slug === slug; });
          if (app) {
            closeMobileMarketplaceOverlay();
            openMobileAppOverlay(app);
            return;
          }
        }
        openAppWindow(slug);
      },
      createIcon: function (app, size) {
        return createAppIconVisual(app, size || 28, 'mp-app-icon-img');
      },
      notifyAppsChanged: function () {
        window.dispatchEvent(new CustomEvent('rc-apps-changed'));
      },
      openIamSettings: function () {
        window.dispatchEvent(new CustomEvent('carnsi:open-settings', { detail: { section: 'org' } }));
      },
      formatBytes: formatBytes
    });
  }

  function closeMobileMarketplaceOverlay() {
    if (mainMobileSwitcher) {
      mainMobileSwitcher.goHome();
      return;
    }
    if (mobileMarketplaceViewCtrl) {
      mobileMarketplaceViewCtrl.destroy();
      if (activeMarketplaceCtrl === mobileMarketplaceViewCtrl) {
        activeMarketplaceCtrl = null;
      }
      mobileMarketplaceViewCtrl = null;
    }
    if (mobileMarketplaceOverlayEl) {
      mobileMarketplaceOverlayEl.hidden = true;
      const body = mobileMarketplaceOverlayEl.querySelector('.mobile-stats-body');
      if (body) body.textContent = '';
    }
  }

  function openMobileMarketplaceOverlay() {
    if (isAppAuthRequired('marketplace')) {
      promptAuthThen('marketplace', 'Marketplace', function () {
        openMobileMarketplaceOverlay();
      });
      return;
    }
    const switcher = ensureMainMobileSwitcher();
    if (switcher) {
      recordAppUse('marketplace');
      switcher.openApp({
        slug: 'marketplace',
        title: 'Marketplace',
        iconKind: 'marketplace',
        mount: function (body) {
          body.classList.add('app-manager-win-body');
          const viewCtrl = buildMarketplaceView();
          if (!viewCtrl) {
            const msg = document.createElement('div');
            msg.className = 'apps-empty mono';
            msg.textContent = 'Marketplace UI module failed to load.';
            body.appendChild(msg);
            return { destroy: function () {} };
          }
          activeMarketplaceCtrl = viewCtrl;
          body.appendChild(viewCtrl.el);
          return {
            destroy: function () {
              viewCtrl.destroy();
              if (activeMarketplaceCtrl === viewCtrl) {
                activeMarketplaceCtrl = null;
              }
            }
          };
        }
      });
      return;
    }
    recordAppUse('marketplace');
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return;

    if (!mobileMarketplaceOverlayEl) {
      mobileMarketplaceOverlayEl = document.createElement('div');
      mobileMarketplaceOverlayEl.id = 'mobile-marketplace-overlay';
      mobileMarketplaceOverlayEl.className = 'mobile-stats-overlay';
      mobileMarketplaceOverlayEl.setAttribute('role', 'dialog');
      mobileMarketplaceOverlayEl.setAttribute('aria-label', 'Marketplace');

      const header = document.createElement('header');
      header.className = 'mobile-status-bar mobile-stats-header';

      const left = document.createElement('div');
      left.className = 'mobile-status-left';
      left.appendChild(createAppIconSvg('marketplace', 14));
      const title = document.createElement('span');
      title.className = 'mobile-status-title';
      title.textContent = 'Marketplace';
      left.appendChild(title);

      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
      backBtn.title = 'Home';
      backBtn.setAttribute('aria-label', 'Home');
      backBtn.appendChild(createMobileHomeIconSvg(14));
      backBtn.addEventListener('click', closeMobileMarketplaceOverlay);

      header.appendChild(left);
      header.appendChild(backBtn);

      const body = document.createElement('div');
      body.className = 'mobile-stats-body app-manager-win-body';

      mobileMarketplaceOverlayEl.appendChild(header);
      mobileMarketplaceOverlayEl.appendChild(body);
      screen.appendChild(mobileMarketplaceOverlayEl);
    }

    const body = mobileMarketplaceOverlayEl.querySelector('.mobile-stats-body');
    if (body) {
      body.textContent = '';
      if (mobileMarketplaceViewCtrl) mobileMarketplaceViewCtrl.destroy();
      const viewCtrl = buildMarketplaceView();
      if (!viewCtrl) {
        const msg = document.createElement('div');
        msg.className = 'apps-empty mono';
        msg.textContent = 'Marketplace UI module failed to load.';
        body.appendChild(msg);
      } else {
        mobileMarketplaceViewCtrl = viewCtrl;
        activeMarketplaceCtrl = viewCtrl;
        body.appendChild(viewCtrl.el);
      }
    }
    mobileMarketplaceOverlayEl.hidden = false;
  }

  function openMarketplaceWindow(pushUpFrom) {
    promptAuthThen('marketplace', 'Marketplace', function () {
      if (isMobileViewport()) {
        openMobileMarketplaceOverlay();
        return;
      }
      recordAppUse('marketplace');
      let viewCtrl = null;

      openDesktopWindow(
        {
          slug: 'marketplace',
          title: 'Marketplace'
        },
        'marketplace',
        {
          width: 820,
          height: 580,
          hideOpenTab: true,
          pushUpFrom: pushUpFrom || null,
          onForceRefresh: function () {
            if (viewCtrl) viewCtrl.refresh();
          },
          onReopen: function () {
            if (viewCtrl) viewCtrl.refresh();
          },
          onClose: function () {
            if (viewCtrl) {
              viewCtrl.destroy();
              if (activeMarketplaceCtrl === viewCtrl) {
                activeMarketplaceCtrl = null;
              }
              viewCtrl = null;
            } else {
              activeMarketplaceCtrl = null;
            }
          },
          buildBody: function (body) {
            body.classList.add('app-manager-win-body');
            viewCtrl = buildMarketplaceView();
            if (!viewCtrl) {
              const msg = document.createElement('div');
              msg.className = 'apps-empty mono';
              msg.textContent = 'Marketplace UI module failed to load.';
              body.appendChild(msg);
              return;
            }
            activeMarketplaceCtrl = viewCtrl;
            body.appendChild(viewCtrl.el);
          }
        }
      );
    });
  }

  function openStatisticsWindow(pushUpFrom) {
    recordAppUse('statistics');
    let viewCtrl = null;
    let bodyEl = null;
    let statsUrl = '?app=statistics';
    try {
      const resolved = new URL(window.location.href);
      resolved.searchParams.set('app', 'statistics');
      statsUrl = resolved.toString();
    } catch (_err) {
      // Keep relative ?app=statistics
    }

    openDesktopWindow(
      {
        slug: 'statistics',
        title: 'Statistics',
        url: statsUrl
      },
      'statistics',
      {
        width: 760,
        height: 500,
        allowMobileView: true,
        pushUpFrom: pushUpFrom || null,
        onForceRefresh: function () {
          flushActiveAppTime(false);
          if (viewCtrl) viewCtrl.refresh();
        },
        onMobileViewChange: function (enabled) {
          if (viewCtrl && viewCtrl.el) {
            viewCtrl.el.classList.toggle('is-compact', Boolean(enabled));
          }
          if (bodyEl) {
            bodyEl.style.overflowY = enabled ? 'auto' : 'hidden';
          }
        },
        onReopen: function () {
          flushActiveAppTime(false);
          if (viewCtrl) viewCtrl.refresh();
        },
        onClose: function () {
          if (viewCtrl) {
            viewCtrl.destroy();
            viewCtrl = null;
          }
          bodyEl = null;
        },
        buildBody: function (body) {
          bodyEl = body;
          viewCtrl = buildStatisticsView({ compact: false });
          body.classList.add('stats-win-body');
          body.appendChild(viewCtrl.el);
        }
      }
    );
  }

  let mobileStatsOverlayEl = null;
  let mobileStatsViewCtrl = null;

  function closeMobileStatisticsOverlay() {
    if (mainMobileSwitcher) {
      mainMobileSwitcher.goHome();
      return;
    }
    mobileStatsOpen = false;
    if (mobileStatsViewCtrl) {
      mobileStatsViewCtrl.destroy();
      mobileStatsViewCtrl = null;
    }
    if (mobileStatsOverlayEl) {
      mobileStatsOverlayEl.hidden = true;
      const body = mobileStatsOverlayEl.querySelector('.mobile-stats-body');
      if (body) body.textContent = '';
    }
  }

  function openMobileStatisticsOverlay() {
    const switcher = ensureMainMobileSwitcher();
    if (switcher) {
      recordAppUse('statistics');
      switcher.openApp({
        slug: 'statistics',
        title: 'Statistics',
        iconKind: 'statistics',
        mount: function (body) {
          body.style.padding = '6px';
          const viewCtrl = buildStatisticsView({ compact: true });
          body.appendChild(viewCtrl.el);
          return {
            destroy: function () {
              viewCtrl.destroy();
            }
          };
        }
      });
      return;
    }
    recordAppUse('statistics');
    mobileStatsOpen = true;
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return;

    if (!mobileStatsOverlayEl) {
      mobileStatsOverlayEl = document.createElement('div');
      mobileStatsOverlayEl.id = 'mobile-stats-overlay';
      mobileStatsOverlayEl.className = 'mobile-stats-overlay';
      mobileStatsOverlayEl.setAttribute('role', 'dialog');
      mobileStatsOverlayEl.setAttribute('aria-label', 'Statistics');

      const header = document.createElement('header');
      header.className = 'mobile-status-bar mobile-stats-header';

      const left = document.createElement('div');
      left.className = 'mobile-status-left';
      left.appendChild(createAppIconSvg('statistics', 14));
      const title = document.createElement('span');
      title.className = 'mobile-status-title';
      title.textContent = 'Statistics';
      left.appendChild(title);

      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
      backBtn.title = 'Home';
      backBtn.setAttribute('aria-label', 'Home');
      backBtn.appendChild(createMobileHomeIconSvg(14));
      backBtn.addEventListener('click', closeMobileStatisticsOverlay);

      header.appendChild(left);
      header.appendChild(backBtn);

      const body = document.createElement('div');
      body.className = 'mobile-stats-body';

      mobileStatsOverlayEl.appendChild(header);
      mobileStatsOverlayEl.appendChild(body);
      screen.appendChild(mobileStatsOverlayEl);
    }

    const body = mobileStatsOverlayEl.querySelector('.mobile-stats-body');
    if (body) {
      body.textContent = '';
      if (mobileStatsViewCtrl) mobileStatsViewCtrl.destroy();
      mobileStatsViewCtrl = buildStatisticsView({ compact: true });
      body.appendChild(mobileStatsViewCtrl.el);
    }
    mobileStatsOverlayEl.hidden = false;
  }

  function buildLogView(options) {
    const isCompact = Boolean(options && options.compact);
    const root = document.createElement('div');
    root.className = 'log-view' + (isCompact ? ' is-compact' : '');

    let selectedArchivePath = '';
    let selectedArchiveText = '';
    let selectedArchiveError = '';
    let destroyed = false;
    let unsubscribeVirtual = null;

    const toolbar = document.createElement('div');
    toolbar.className = 'log-view-toolbar';
    toolbar.setAttribute('data-log-tour', 'toolbar');

    const left = document.createElement('div');
    left.className = 'log-view-meta';
    left.setAttribute('data-log-tour', 'meta');

    const heading = document.createElement('strong');
    heading.textContent = 'System Log';

    const countEl = document.createElement('span');
    countEl.className = 'mono muted-note';
    countEl.setAttribute('data-log-tour', 'count');

    const saveStatusEl = document.createElement('span');
    saveStatusEl.className = 'log-save-status mono';
    saveStatusEl.setAttribute('data-log-tour', 'save-status');

    left.appendChild(heading);
    left.appendChild(countEl);
    left.appendChild(saveStatusEl);

    const actions = document.createElement('div');
    actions.className = 'log-view-actions';
    actions.setAttribute('data-log-tour', 'actions');

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'retro-btn retro-btn-sm';
    saveBtn.textContent = 'Save';
    saveBtn.title = 'Save current log snapshot to Files';
    saveBtn.setAttribute('aria-label', 'Save current log snapshot to Files');
    saveBtn.setAttribute('data-log-tour', 'save-btn');

    const filesBtn = document.createElement('button');
    filesBtn.type = 'button';
    filesBtn.className = 'retro-btn retro-btn-sm';
    filesBtn.textContent = 'Files';
    filesBtn.title = 'Open saved logs folder in Files';
    filesBtn.setAttribute('aria-label', 'Open saved logs folder in Files');
    filesBtn.setAttribute('data-log-tour', 'files-btn');

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'retro-btn retro-btn-sm';
    copyBtn.textContent = 'Copy';
    copyBtn.title = 'Copy log to clipboard';
    copyBtn.setAttribute('aria-label', 'Copy log to clipboard');
    copyBtn.setAttribute('data-log-tour', 'copy-btn');

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'retro-btn retro-btn-sm';
    clearBtn.textContent = 'Clear';
    clearBtn.title = 'Archive current session and clear live log entries';
    clearBtn.setAttribute('aria-label', 'Archive current session and clear live log entries');
    clearBtn.setAttribute('data-log-tour', 'clear-btn');

    actions.appendChild(saveBtn);
    actions.appendChild(filesBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(clearBtn);

    toolbar.appendChild(left);
    toolbar.appendChild(actions);

    const savedBar = document.createElement('div');
    savedBar.className = 'log-saved-bar';
    savedBar.setAttribute('data-log-tour', 'saved-logs');

    const savedLabel = document.createElement('label');
    savedLabel.className = 'log-saved-label mono';
    savedLabel.textContent = 'Saved logs:';

    const savedSelect = document.createElement('select');
    savedSelect.className = 'log-saved-select mono';
    savedSelect.setAttribute('aria-label', 'Select log file');
    savedSelect.setAttribute('data-log-tour', 'saved-select');

    const liveOpt = document.createElement('option');
    liveOpt.value = '';
    liveOpt.textContent = 'Live Session (auto-saved)';
    savedSelect.appendChild(liveOpt);

    savedBar.appendChild(savedLabel);
    savedBar.appendChild(savedSelect);

    const output = document.createElement('pre');
    output.className = 'discovery-log mono log-app-output';
    output.setAttribute('aria-live', 'polite');
    output.setAttribute('data-log-tour', 'output');

    const aiSection = document.createElement('div');
    aiSection.className = 'log-ai-conversations-section';
    aiSection.style.borderTop = '1px solid #808080';
    aiSection.style.padding = '6px';
    aiSection.style.display = 'flex';
    aiSection.style.flexDirection = 'column';
    aiSection.style.gap = '4px';

    const aiHeader = document.createElement('div');
    aiHeader.style.display = 'flex';
    aiHeader.style.flexWrap = 'wrap';
    aiHeader.style.alignItems = 'center';
    aiHeader.style.gap = '6px';
    const aiTitle = document.createElement('strong');
    aiTitle.textContent = 'AI Conversations';
    const aiSelect = document.createElement('select');
    aiSelect.setAttribute('aria-label', 'AI Conversation transcripts');
    const aiOpenBtn = document.createElement('button');
    aiOpenBtn.type = 'button';
    aiOpenBtn.className = 'retro-btn retro-btn-sm';
    aiOpenBtn.textContent = 'Open';
    const aiExportBtn = document.createElement('button');
    aiExportBtn.type = 'button';
    aiExportBtn.className = 'retro-btn retro-btn-sm';
    aiExportBtn.textContent = 'Export';
    const aiDelBtn = document.createElement('button');
    aiDelBtn.type = 'button';
    aiDelBtn.className = 'retro-btn retro-btn-sm';
    aiDelBtn.textContent = 'Delete';
    const aiAdminBtn = document.createElement('button');
    aiAdminBtn.type = 'button';
    aiAdminBtn.className = 'retro-btn retro-btn-sm';
    aiAdminBtn.textContent = 'Organization AI Log';
    aiAdminBtn.hidden = true;

    aiHeader.appendChild(aiTitle);
    aiHeader.appendChild(aiSelect);
    aiHeader.appendChild(aiOpenBtn);
    aiHeader.appendChild(aiExportBtn);
    aiHeader.appendChild(aiDelBtn);
    aiHeader.appendChild(aiAdminBtn);
    aiSection.appendChild(aiHeader);

    const getAiCtx = function () {
      const s = window.RCSession;
      const iam = window.RCIAM;
      if (!s || !iam || !s.isAuthenticated || !s.isAuthenticated()) return { user: null, orgId: null, isAdmin: false };
      const u = s.getCurrentUser ? s.getCurrentUser() : null;
      if (!u || !u.username) return { user: null, orgId: null, isAdmin: false };
      const eff = iam.getEffectiveContext(u.username);
      return {
        user: u.username,
        orgId: eff && eff.org ? eff.org.id : null,
        isAdmin: Boolean(eff && eff.permissions && eff.permissions.manageOrg)
      };
    };

    const refreshAiSection = async function () {
      if (destroyed) return;
      const logMod = window.CarnSiAiConversationLog;
      if (!logMod) return;
      const ctx = getAiCtx();
      aiAdminBtn.hidden = !ctx.isAdmin;
      aiSelect.textContent = '';
      const list = await logMod.listProfileTranscripts();
      list.forEach(function (f) {
        const opt = document.createElement('option');
        opt.value = String(f.name || '').replace(/\.log$/i, '');
        opt.textContent = f.name;
        aiSelect.appendChild(opt);
      });
    };

    aiOpenBtn.addEventListener('click', async function () {
      const id = aiSelect.value;
      const logMod = window.CarnSiAiConversationLog;
      if (!id || !logMod) return;
      try {
        const data = await logMod.readProfileTranscript(id);
        output.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        output.textContent = 'Failed to open transcript: ' + err.message;
      }
    });

    aiExportBtn.addEventListener('click', async function () {
      const id = aiSelect.value;
      const logMod = window.CarnSiAiConversationLog;
      if (!id || !logMod) return;
      try {
        const data = await logMod.readProfileTranscript(id);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = id + '.json';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      } catch (_e) { /* ignore */ }
    });

    aiDelBtn.addEventListener('click', async function () {
      const id = aiSelect.value;
      const logMod = window.CarnSiAiConversationLog;
      if (!id || !logMod) return;
      const ctx = getAiCtx();
      try {
        await logMod.deleteProfileTranscript(id, { orgId: ctx.orgId, user: ctx.user });
        await refreshAiSection();
        output.textContent = 'Deleted profile transcript "' + id + '". Central audit log retained.';
      } catch (err) {
        output.textContent = 'Delete failed: ' + err.message;
      }
    });

    aiAdminBtn.addEventListener('click', async function () {
      const logMod = window.CarnSiAiConversationLog;
      const ctx = getAiCtx();
      if (!logMod || !ctx.isAdmin || !ctx.orgId) return;
      try {
        const months = await logMod.listCentralLogs(ctx.orgId, ctx.user);
        const archives = await logMod.listArchives(ctx.orgId, ctx.user);
        const notices = await logMod.listAdminNotifications(ctx.orgId, ctx.user);
        output.textContent = JSON.stringify({
          orgId: ctx.orgId,
          months: months.map(function (m) { return m.month; }),
          archives: archives,
          pendingNotifications: notices.filter(function (n) { return !n.acknowledged; })
        }, null, 2);
      } catch (err) {
        output.textContent = 'Admin log error: ' + err.message;
      }
    });

    root.appendChild(toolbar);
    root.appendChild(savedBar);
    root.appendChild(output);
    root.appendChild(aiSection);
    refreshAiSection();

    function updateSaveStatusUi() {
      saveStatusEl.textContent = selectedArchivePath ? 'Archive' : logSaveStatus;
      saveStatusEl.classList.toggle('is-saving', !selectedArchivePath && logSaveStatus === 'Saving...');
      saveStatusEl.classList.toggle('is-error', !selectedArchivePath && logSaveStatus === 'Local only');
      saveStatusEl.classList.toggle('is-archive', Boolean(selectedArchivePath));
      saveStatusEl.title = selectedArchivePath || currentLogFilePath || getActiveLogsDir();
    }

    function render(lines) {
      updateSaveStatusUi();
      if (selectedArchivePath) {
        clearBtn.disabled = true;
        saveBtn.disabled = true;
        if (selectedArchiveError) {
          output.textContent = selectedArchiveError;
          countEl.textContent = 'Error';
        } else {
          const text = selectedArchiveText || '';
          const archiveLines = text ? text.replace(/\r?\n$/, '').split(/\r?\n/) : [];
          output.textContent = text || '(Empty log file)';
          countEl.textContent = archiveLines.length + (archiveLines.length === 1 ? ' entry' : ' entries');
        }
        return;
      }

      clearBtn.disabled = false;
      saveBtn.disabled = false;
      const list = Array.isArray(lines) ? lines : state.logLines;
      const nearBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 28;
      output.textContent = list.length > 0 ? list.join('\n') : '(No log entries yet)';
      countEl.textContent = list.length + (list.length === 1 ? ' entry' : ' entries');
      if (nearBottom) {
        output.scrollTop = output.scrollHeight;
      }
    }

    async function refreshSavedLogsList() {
      const files = await listSavedLogFiles();
      if (destroyed) return;
      const prevVal = selectedArchivePath;
      savedSelect.textContent = '';
      const freshLive = document.createElement('option');
      freshLive.value = '';
      freshLive.textContent = 'Live Session (auto-saved)';
      savedSelect.appendChild(freshLive);

      let foundPrev = false;
      files.forEach(function (entry) {
        const opt = document.createElement('option');
        opt.value = entry.path;
        opt.textContent = entry.name + (entry.size ? ' (' + formatBytes(entry.size) + ')' : '');
        if (entry.path === prevVal) foundPrev = true;
        savedSelect.appendChild(opt);
      });

      if (prevVal && foundPrev) {
        savedSelect.value = prevVal;
      } else if (prevVal && !foundPrev) {
        selectedArchivePath = '';
        selectedArchiveText = '';
        selectedArchiveError = '';
        savedSelect.value = '';
        render(state.logLines);
      } else {
        savedSelect.value = '';
      }
    }

    async function loadSelectedLog(path) {
      selectedArchivePath = path || '';
      selectedArchiveText = '';
      selectedArchiveError = '';
      if (!selectedArchivePath) {
        render(state.logLines);
        output.scrollTop = output.scrollHeight;
        return;
      }
      output.textContent = 'Loading ' + selectedArchivePath + '...';
      updateSaveStatusUi();
      if (!window.RCVirtualFiles || typeof window.RCVirtualFiles.readFile !== 'function') {
        selectedArchiveError = 'Virtual filesystem unavailable.';
        render(state.logLines);
        return;
      }
      try {
        const res = await window.RCVirtualFiles.readFile(selectedArchivePath);
        if (destroyed || selectedArchivePath !== path) return;
        selectedArchiveText = typeof res.text === 'string' ? res.text : '';
      } catch (err) {
        if (destroyed || selectedArchivePath !== path) return;
        selectedArchiveError = 'Failed to read log: ' + (err && err.message ? err.message : String(err));
      }
      render(state.logLines);
      output.scrollTop = 0;
    }

    savedSelect.addEventListener('change', function () {
      loadSelectedLog(savedSelect.value);
    });

    saveBtn.addEventListener('click', function () {
      flushLogToVirtualFiles({ force: true }).then(function () {
        if (!destroyed) refreshSavedLogsList();
      });
    });

    filesBtn.addEventListener('click', function () {
      const targetDir = getActiveLogsDir();
      flushLogToVirtualFiles();
      if (isCompact) {
        closeMobileLogOverlay();
      }
      openFilesWindow(null, targetDir);
    });

    copyBtn.addEventListener('click', function () {
      const text = selectedArchivePath ? selectedArchiveText : state.logLines.join('\n');
      if (!text) return;
      copyTextToClipboard(text, copyBtn);
    });

    clearBtn.addEventListener('click', function () {
      if (selectedArchivePath) return;
      clearLogLines();
      refreshSavedLogsList();
    });

    const onUpdate = function (lines) {
      render(lines);
    };
    logListeners.add(onUpdate);

    if (window.RCVirtualFiles && typeof window.RCVirtualFiles.subscribe === 'function') {
      unsubscribeVirtual = window.RCVirtualFiles.subscribe(function (detail) {
        if (destroyed) return;
        const p = detail && detail.path ? String(detail.path) : '';
        if (!p || p.indexOf('/logs') !== -1 || p === '/data') {
          refreshSavedLogsList();
        }
      });
    }

    render(state.logLines);
    refreshSavedLogsList();
    output.scrollTop = output.scrollHeight;

    return {
      el: root,
      refresh: function () {
        render(state.logLines);
        refreshSavedLogsList();
      },
      destroy: function () {
        destroyed = true;
        logListeners.delete(onUpdate);
        if (typeof unsubscribeVirtual === 'function') {
          unsubscribeVirtual();
          unsubscribeVirtual = null;
        }
      }
    };
  }

  function openLogWindow(pushUpFrom) {
    recordAppUse('log');
    let viewCtrl = null;
    let logUrl = '?app=log';
    try {
      const resolved = new URL(window.location.href);
      resolved.searchParams.set('app', 'log');
      logUrl = resolved.toString();
    } catch (_err) {
      // Keep relative ?app=log
    }

    openDesktopWindow(
      {
        slug: 'log',
        title: 'Log',
        url: logUrl
      },
      'log',
      {
        width: 640,
        height: 400,
        allowMobileView: true,
        pushUpFrom: pushUpFrom || null,
        onForceRefresh: function () {
          if (viewCtrl) viewCtrl.refresh();
        },
        onMobileViewChange: function (enabled) {
          if (viewCtrl && viewCtrl.el) {
            viewCtrl.el.classList.toggle('is-compact', Boolean(enabled));
          }
        },
        onReopen: function () {
          if (viewCtrl) viewCtrl.refresh();
        },
        onClose: function () {
          persistLogToLocalStorage();
          flushLogToVirtualFiles();
          if (viewCtrl) {
            viewCtrl.destroy();
            viewCtrl = null;
          }
        },
        buildBody: function (body) {
          viewCtrl = buildLogView({ compact: false });
          body.classList.add('log-win-body');
          body.appendChild(viewCtrl.el);
        }
      }
    );
  }

  let mobileLogOverlayEl = null;
  let mobileLogViewCtrl = null;

  function closeMobileLogOverlay() {
    persistLogToLocalStorage();
    flushLogToVirtualFiles();
    if (mainMobileSwitcher) {
      mainMobileSwitcher.goHome();
      return;
    }
    if (mobileLogViewCtrl) {
      mobileLogViewCtrl.destroy();
      mobileLogViewCtrl = null;
    }
    if (mobileLogOverlayEl) {
      mobileLogOverlayEl.hidden = true;
      const body = mobileLogOverlayEl.querySelector('.mobile-stats-body');
      if (body) body.textContent = '';
    }
  }

  function openMobileLogOverlay() {
    const switcher = ensureMainMobileSwitcher();
    if (switcher) {
      recordAppUse('log');
      switcher.openApp({
        slug: 'log',
        title: 'Log',
        iconKind: 'log',
        mount: function (body) {
          body.style.padding = '6px';
          const viewCtrl = buildLogView({ compact: true });
          body.appendChild(viewCtrl.el);
          return {
            destroy: function () {
              persistLogToLocalStorage();
              flushLogToVirtualFiles();
              viewCtrl.destroy();
            }
          };
        }
      });
      return;
    }
    recordAppUse('log');
    const screen = document.getElementById('mobile-app-screen');
    if (!screen) return;

    if (!mobileLogOverlayEl) {
      mobileLogOverlayEl = document.createElement('div');
      mobileLogOverlayEl.id = 'mobile-log-overlay';
      mobileLogOverlayEl.className = 'mobile-stats-overlay';
      mobileLogOverlayEl.setAttribute('role', 'dialog');
      mobileLogOverlayEl.setAttribute('aria-label', 'Log');

      const header = document.createElement('header');
      header.className = 'mobile-status-bar mobile-stats-header';

      const left = document.createElement('div');
      left.className = 'mobile-status-left';
      left.appendChild(createAppIconSvg('log', 14));
      const title = document.createElement('span');
      title.className = 'mobile-status-title';
      title.textContent = 'Log';
      left.appendChild(title);

      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'mobile-dock-btn mobile-stats-back-btn';
      backBtn.title = 'Home';
      backBtn.setAttribute('aria-label', 'Home');
      backBtn.appendChild(createMobileHomeIconSvg(14));
      backBtn.addEventListener('click', closeMobileLogOverlay);

      header.appendChild(left);
      header.appendChild(backBtn);

      const body = document.createElement('div');
      body.className = 'mobile-stats-body';

      mobileLogOverlayEl.appendChild(header);
      mobileLogOverlayEl.appendChild(body);
      screen.appendChild(mobileLogOverlayEl);
    }

    const body = mobileLogOverlayEl.querySelector('.mobile-stats-body');
    if (body) {
      body.textContent = '';
      if (mobileLogViewCtrl) mobileLogViewCtrl.destroy();
      mobileLogViewCtrl = buildLogView({ compact: true });
      body.appendChild(mobileLogViewCtrl.el);
    }
    mobileLogOverlayEl.hidden = false;
  }

  function createMobileInfoButton() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mobile-info-btn';
    b.title = 'About mobile view';
    b.setAttribute('aria-label', 'About mobile view');
    b.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-5M12 8h.01"/></svg>';
    return b;
  }

  function showMobileInfoPopup() {
    if (document.getElementById('mobile-info-popup')) return;
    const ov = document.createElement('div');
    ov.id = 'mobile-info-popup';
    ov.className = 'mobile-info-popup';
    ov.innerHTML = '<div class="mobile-info-popup-box" role="dialog" aria-modal="true" aria-label="Desktop version"><p>"The desktop application contains more customization and features."<br>- Ri</p><button type="button" class="mobile-info-popup-ok">OK</button></div>';
    ov.addEventListener('click', function (e) {
      if (e.target === ov || e.target.classList.contains('mobile-info-popup-ok')) ov.remove();
    });
    document.body.appendChild(ov);
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.mobile-info-btn')) showMobileInfoPopup();
  });

  function initTaskbarClock() {
    const updateClock = function () {
      const d = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const label = hh + ':' + mm;
      if (dom.taskbarClock) dom.taskbarClock.textContent = label;
      if (dom.mobileClock) dom.mobileClock.textContent = label;
      document.querySelectorAll('.phone-sim-screen .mobile-clock').forEach(function (el) {
        el.textContent = label;
      });
    };
    updateClock();
    window.setInterval(updateClock, 15000);
  }

  function renderInspectorInto(slugEl, tbodyEl) {
    const app = state.apps.find(function (a) { return a.slug === state.selectedSlug; });
    if (!app) {
      if (slugEl) slugEl.textContent = 'none';
      if (tbodyEl) {
        tbodyEl.textContent = '';
        ['Name', 'Tags', 'File', 'Payload', 'Files', 'Size', 'Uses', 'Security', 'Status', 'Discovery'].forEach(function (label) {
          const tr = document.createElement('tr');
          const th = document.createElement('th');
          th.textContent = label;
          const td = document.createElement('td');
          td.className = 'mono';
          td.textContent = '--';
          tr.appendChild(th);
          tr.appendChild(td);
          tbodyEl.appendChild(tr);
        });
      }
      return;
    }

    if (slugEl) slugEl.textContent = './' + app.slug + '/';
    if (!tbodyEl) return;

    const rows = [
      ['Name', app.title],
      ['Tags', (app.tags || []).join(', ') || '--'],
      ['File', './' + app.slug + '/' + app.entry],
      ['Payload', app.entryBytes != null ? formatBytes(app.entryBytes) : '--'],
      [
        'Files',
        app.fileCount != null
          ? String(app.fileCount)
          : (app.scriptCount != null ? app.scriptCount + ' script tag(s)' : '--')
      ],
      ['Size', app.folderBytes != null ? formatBytes(app.folderBytes) : '--'],
      ['Uses', String(getAppUses(app.slug))],
      ['Security', app.cspNote],
      [
        'Status',
        (app.httpStatus != null ? 'HTTP ' + app.httpStatus : '--') +
          (app.latencyMs != null ? ' (' + formatMs(app.latencyMs) + ')' : '')
      ],
      ['Discovery', app.sourceDetail]
    ];

    tbodyEl.textContent = '';
    rows.forEach(function (pair) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = pair[0];
      const td = document.createElement('td');
      td.className = 'mono';
      td.textContent = pair[1];
      tr.appendChild(th);
      tr.appendChild(td);
      tbodyEl.appendChild(tr);
    });
  }

  function renderInspector() {
    if (dom.inspectorSlug || dom.inspectorTbody) {
      renderInspectorInto(dom.inspectorSlug, dom.inspectorTbody);
    }
    notifyTelemetryListeners();
  }

  /* --------------------------------------------------------------------------
     Stepped Bitmap-Style Telemetry Chart (SVG, Crisp Edges)
     Primary: --d-accent (#0000ee) Payload KB
     Secondary: --d-accent2 (#800080) Probe Latency ms
     Baseline: --d-muted (#555555) Mean Payload KB
     Axes/Grid: --d-border (#808080) and --d-text (#000000)
     -------------------------------------------------------------------------- */

  function createSvgEl(tag, attrs, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function renderSteppedTelemetryChart(targetWrap, targetCaption) {
    const wrapEl = targetWrap || dom.chartWrap;
    const captionEl = targetCaption || dom.chartCaption;
    const isGlobalCall = !targetWrap && !targetCaption;
    if (!wrapEl || !captionEl) {
      if (isGlobalCall) notifyTelemetryListeners();
      return;
    }
    const apps = getVisibleApps();
    const W = 640;
    const H = 204;
    const padL = 52;
    const padR = 48;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (apps.length === 0) {
      const emptySvg = createSvgEl('svg', {
        viewBox: '0 0 ' + W + ' ' + H,
        width: W,
        height: H,
        'shape-rendering': 'crispEdges'
      });
      emptySvg.appendChild(createSvgEl('text', {
        x: W / 2,
        y: H / 2,
        'text-anchor': 'middle',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 12,
        fill: '#555555'
      }, 'No application telemetry to plot.'));
      wrapEl.textContent = '';
      wrapEl.appendChild(emptySvg);
      captionEl.textContent = 'No rows available.';
      if (isGlobalCall) notifyTelemetryListeners();
      return;
    }

    const kbValues = apps.map(function (a) {
      return a.entryBytes != null ? a.entryBytes / 1024 : 0;
    });
    const msValues = apps.map(function (a) {
      return a.latencyMs != null ? a.latencyMs : 0;
    });

    const maxKb = Math.max(10, Math.ceil(Math.max.apply(null, kbValues) * 1.15));
    const maxMs = Math.max(10, Math.ceil(Math.max.apply(null, msValues) * 1.2));
    const meanKb = kbValues.reduce(function (s, v) { return s + v; }, 0) / kbValues.length;

    const stepW = plotW / apps.length;

    function yForKb(v) {
      return Math.round(padT + plotH - (v / maxKb) * plotH);
    }

    function yForMs(v) {
      return Math.round(padT + plotH - (v / maxMs) * plotH);
    }

    const svg = createSvgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      width: W,
      height: H,
      'shape-rendering': 'crispEdges',
      'aria-hidden': 'true'
    });
    svg.appendChild(createSvgEl('rect', {
      x: 0,
      y: 0,
      width: W,
      height: H,
      fill: '#ffffff'
    }));

    // Build stepped paths & child nodes
    let kbPath = '';
    let msPath = '';
    const markerNodes = [];
    const xLabelNodes = [];

    apps.forEach(function (app, idx) {
      const x0 = Math.round(padL + idx * stepW);
      const x1 = Math.round(padL + (idx + 1) * stepW);
      const xm = Math.round((x0 + x1) / 2);
      const yKb = yForKb(kbValues[idx]);
      const yMs = yForMs(msValues[idx]);
      const isSelected = app.slug === state.selectedSlug;

      if (idx === 0) {
        kbPath += 'M ' + x0 + ' ' + yKb + ' H ' + x1;
        msPath += 'M ' + x0 + ' ' + yMs + ' H ' + x1;
      } else {
        kbPath += ' V ' + yKb + ' H ' + x1;
        msPath += ' V ' + yMs + ' H ' + x1;
      }

      if (isSelected) {
        svg.appendChild(createSvgEl('rect', {
          x: x0,
          y: padT,
          width: Math.max(1, x1 - x0),
          height: plotH,
          fill: '#f0f0f0'
        }));
      }

      // Crisp square bitmap nodes at midpoint
      markerNodes.push(
        createSvgEl('rect', { x: xm - 3, y: yKb - 3, width: 6, height: 6, fill: '#0000ee' }),
        createSvgEl('rect', { x: xm - 2, y: yMs - 2, width: 4, height: 4, fill: '#800080' })
      );

      // X-axis labels (truncate cleanly for high density)
      const shortSlug = app.slug.length > 17 ? app.slug.slice(0, 15) + '..' : app.slug;
      xLabelNodes.push(
        createSvgEl('line', {
          x1: xm,
          y1: padT + plotH,
          x2: xm,
          y2: padT + plotH + 4,
          stroke: '#000000',
          'stroke-width': 1
        }),
        createSvgEl('text', {
          x: xm,
          y: padT + plotH + 16,
          'text-anchor': 'middle',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': 10,
          'font-weight': isSelected ? '700' : '400',
          fill: isSelected ? '#0000ee' : '#000000'
        }, shortSlug)
      );
    });

    // Horizontal gridlines & dual-axis ticks (4 steps)
    const ticks = 4;
    for (let t = 0; t <= ticks; t++) {
      const frac = t / ticks;
      const y = Math.round(padT + plotH - frac * plotH);
      const kbTick = Math.round(frac * maxKb);
      const msTick = Math.round(frac * maxMs);

      svg.appendChild(createSvgEl('line', {
        x1: padL,
        y1: y,
        x2: padL + plotW,
        y2: y,
        stroke: '#808080',
        'stroke-width': 1,
        'stroke-dasharray': t === 0 ? 'none' : '2,2',
        opacity: t === 0 ? '1' : '0.45'
      }));
      svg.appendChild(createSvgEl('text', {
        x: padL - 6,
        y: y + 3,
        'text-anchor': 'end',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10,
        fill: '#555555'
      }, kbTick + 'K'));
      svg.appendChild(createSvgEl('text', {
        x: padL + plotW + 6,
        y: y + 3,
        'text-anchor': 'start',
        'font-family': 'JetBrains Mono, monospace',
        'font-size': 10,
        fill: '#800080'
      }, msTick + 'ms'));
    }

    const yMean = yForKb(meanKb);
    svg.appendChild(createSvgEl('line', {
      x1: padL,
      y1: yMean,
      x2: padL + plotW,
      y2: yMean,
      stroke: '#555555',
      'stroke-width': 1.5,
      'stroke-dasharray': '4,3'
    }));

    svg.appendChild(createSvgEl('path', {
      d: kbPath,
      fill: 'none',
      stroke: '#0000ee',
      'stroke-width': 2
    }));
    svg.appendChild(createSvgEl('path', {
      d: msPath,
      fill: 'none',
      stroke: '#800080',
      'stroke-width': 1.5
    }));

    markerNodes.forEach(function (node) { svg.appendChild(node); });

    svg.appendChild(createSvgEl('line', {
      x1: padL,
      y1: padT,
      x2: padL,
      y2: padT + plotH,
      stroke: '#000000',
      'stroke-width': 1.5
    }));
    svg.appendChild(createSvgEl('line', {
      x1: padL,
      y1: padT + plotH,
      x2: padL + plotW,
      y2: padT + plotH,
      stroke: '#000000',
      'stroke-width': 1.5
    }));
    svg.appendChild(createSvgEl('line', {
      x1: padL + plotW,
      y1: padT,
      x2: padL + plotW,
      y2: padT + plotH,
      stroke: '#808080',
      'stroke-width': 1
    }));

    xLabelNodes.forEach(function (node) { svg.appendChild(node); });

    wrapEl.textContent = '';
    wrapEl.appendChild(svg);
    captionEl.textContent =
      'Mean Entry Payload: ' +
      meanKb.toFixed(1) +
      ' KB | Peak: ' +
      Math.max.apply(null, kbValues).toFixed(1) +
      ' KB | Plotted Apps: ' +
      apps.length;
    if (isGlobalCall) notifyTelemetryListeners();
  }

  /* --------------------------------------------------------------------------
     Embedded Application Runner
     -------------------------------------------------------------------------- */

  function mountApp(slug, scrollToRunner) {
    const app = state.apps.find(function (a) { return a.slug === slug; });
    if (!app) return;

    if (state.mountedSlug && state.mountedSlug !== app.slug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
      window.RCSecureStore.closeAppScope(state.mountedSlug);
    }
    state.selectedSlug = app.slug;
    state.mountedSlug = app.slug;
    if (window.RCSecureStore && typeof window.RCSecureStore.openAppScope === 'function') {
      window.RCSecureStore.openAppScope(app.slug);
    }
    recordAppUse(app.slug);

    dom.runnerTitle.textContent = app.title;
    dom.runnerUrl.textContent = isInstalledApp(app) ? ('installed://' + app.slug) : app.url;
    dom.runnerOpenTab.href = isInstalledApp(app) ? '#' : app.url;
    dom.runnerOpenTab.hidden = isInstalledApp(app);
    dom.runnerIframe.title = app.title + ' — Embedded Application';
    mountIframeForApp(dom.runnerIframe, app, runnerSessionHolder);
    dom.runnerSection.hidden = false;

    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('app', app.slug);
      window.history.replaceState(null, '', nextUrl.toString());
    } catch (_err) {
      // Ignore on file://
    }

    addLog('Mounted ' + app.title + ' (' + app.url + ') in embedded viewport');
    setStatus('Running: ' + app.title);
    renderTable();
    renderInspector();
    renderSteppedTelemetryChart();

    if (scrollToRunner !== false) {
      dom.runnerSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function unmountApp() {
    const prevSlug = state.mountedSlug;
    state.mountedSlug = null;
    if (prevSlug && window.RCSecureStore && typeof window.RCSecureStore.closeAppScope === 'function') {
      window.RCSecureStore.closeAppScope(prevSlug);
    }
    revokeSessionHolder(runnerSessionHolder);
    dom.runnerIframe.removeAttribute('srcdoc');
    dom.runnerIframe.src = 'about:blank';
    dom.runnerSection.hidden = true;

    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('app');
      window.history.replaceState(null, '', nextUrl.toString());
    } catch (_err) {
      // Ignore
    }

    addLog('Unloaded embedded application viewport');
    setStatus('Ready');
    renderTable();
  }

  /* --------------------------------------------------------------------------
     Export Helpers (delegated to apps/system/hub-export.js)
     -------------------------------------------------------------------------- */

  const {
    flashCopyButton,
    copyTextToClipboard,
    downloadFile,
    sanitizeCsvCell,
    escapeMdCell,
    buildSqliteCatalogDb
  } = window.RCHubExport;

  function getSelectedAppConfig() {
    const app = state.apps.find(function (a) { return a.slug === state.selectedSlug; });
    if (!app) return null;
    return {
      slug: app.slug,
      name: app.title,
      tags: app.tags || [],
      file: './' + app.slug + '/' + app.entry,
      payload: app.entryBytes != null ? formatBytes(app.entryBytes) : null,
      payloadBytes: app.entryBytes != null ? app.entryBytes : null,
      files: app.fileCount != null
        ? app.fileCount
        : (app.scriptCount != null ? app.scriptCount + ' script tag(s)' : null),
      size: app.folderBytes != null ? formatBytes(app.folderBytes) : null,
      folderBytes: app.folderBytes != null ? app.folderBytes : null,
      security: app.cspNote,
      status: app.httpStatus != null ? 'HTTP ' + app.httpStatus : null,
      httpStatus: app.httpStatus != null ? app.httpStatus : null,
      latencyMs: app.latencyMs != null ? app.latencyMs : null,
      discovery: app.sourceDetail
    };
  }

  function getTelemetryStats() {
    const total = state.apps.length;
    const okApps = state.apps.filter(function (a) { return a.ok; });
    const latencies = state.apps
      .map(function (a) { return a.latencyMs; })
      .filter(function (v) { return typeof v === 'number' && isFinite(v); });
    const payloadBytes = state.apps.reduce(function (sum, a) {
      return sum + (typeof a.entryBytes === 'number' ? a.entryBytes : 0);
    }, 0);
    const totalFiles = state.apps.reduce(function (sum, a) {
      return sum + (typeof a.fileCount === 'number' ? a.fileCount : 0);
    }, 0);
    const meanLatencyMs = latencies.length > 0
      ? Math.round((latencies.reduce(function (s, v) { return s + v; }, 0) / latencies.length) * 100) / 100
      : null;

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        mountedApplications: total,
        healthyApplications: okApps.length,
        reachablePct: total > 0 ? Math.round((okApps.length / total) * 100) : 0,
        discoverySources: state.discoverySources.slice(),
        meanLatencyMs: meanLatencyMs,
        minLatencyMs: latencies.length > 0 ? Math.round(Math.min.apply(null, latencies) * 100) / 100 : null,
        maxLatencyMs: latencies.length > 0 ? Math.round(Math.max.apply(null, latencies) * 100) / 100 : null,
        totalPayloadBytes: payloadBytes,
        meanPayloadBytes: total > 0 ? Math.round(payloadBytes / total) : 0,
        totalFiles: totalFiles
      },
      applications: state.apps.map(function (a) {
        return {
          slug: a.slug,
          name: a.title,
          ok: Boolean(a.ok),
          httpStatus: a.httpStatus != null ? a.httpStatus : null,
          payloadBytes: typeof a.entryBytes === 'number' ? a.entryBytes : null,
          payloadKB: typeof a.entryBytes === 'number' ? Math.round((a.entryBytes / 1024) * 100) / 100 : null,
          folderBytes: typeof a.folderBytes === 'number' ? a.folderBytes : null,
          fileCount: typeof a.fileCount === 'number' ? a.fileCount : null,
          latencyMs: typeof a.latencyMs === 'number' ? Math.round(a.latencyMs * 100) / 100 : null
        };
      })
    };
  }

  function exportJson() {
    const payload = {
      generatedAt: new Date().toISOString(),
      sources: state.discoverySources,
      count: state.apps.length,
      applications: state.apps
    };
    downloadFile('carnsi-apps-catalog.json', JSON.stringify(payload, null, 2), 'application/json');
    addLog('Exported carnsi-apps-catalog.json');
  }

  function exportCsv() {
    const headers = ['slug', 'title', 'entry', 'entryBytes', 'latencyMs', 'httpStatus', 'cspNote', 'source', 'description'];
    const lines = [headers.join(',')];
    state.apps.forEach(function (app) {
      const row = headers.map(function (key) {
        const val = sanitizeCsvCell(app[key]);
        return '"' + val.replace(/"/g, '""') + '"';
      });
      lines.push(row.join(','));
    });
    downloadFile('carnsi-apps-catalog.csv', lines.join('\r\n'), 'text/csv');
    addLog('Exported carnsi-apps-catalog.csv');
  }

  function exportMd() {
    const generatedAt = new Date().toISOString();
    const headers = ['slug', 'title', 'entry', 'entryBytes', 'latencyMs', 'httpStatus', 'cspNote', 'source', 'description'];
    const lines = [
      '# carn.si/apps Catalog',
      '',
      '- **Generated:** ' + generatedAt,
      '- **Sources:** ' + (state.discoverySources.length ? state.discoverySources.join(', ') : 'none'),
      '- **Applications:** ' + state.apps.length,
      '',
      '| ' + headers.join(' | ') + ' |',
      '| ' + headers.map(function () { return '---'; }).join(' | ') + ' |'
    ];
    state.apps.forEach(function (app) {
      const row = headers.map(function (key) {
        return escapeMdCell(app[key]);
      });
      lines.push('| ' + row.join(' | ') + ' |');
    });
    lines.push('');
    downloadFile('carnsi-apps-catalog.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    addLog('Exported carnsi-apps-catalog.md');
  }

  function exportDb() {
    const dbBytes = buildSqliteCatalogDb(state.apps);
    downloadFile('carnsi-apps-catalog.db', dbBytes, 'application/x-sqlite3');
    addLog('Exported carnsi-apps-catalog.db');
  }

  /* --------------------------------------------------------------------------
     Custom Palette Controller
     -------------------------------------------------------------------------- */

  const PALETTE_STORAGE_KEY = 'carnsi_apps_custom_palette_v1';
  const MOBILE_PALETTE_STORAGE_KEY = 'carnsi_apps_mobile_palette_v1';
  const CUSTOM_STYLES_STORAGE_KEY = 'carnsi_apps_custom_styles_v1';
  const POINTER_STYLE_STORAGE_KEY = 'carnsi_apps_pointer_style_v1';
  let activePointerStylePref = 'default';
  let activeResolvedPointer = null;
  const ALL_APP_STYLES = ['classic', 'classic-dark', 'blueprint', 'minimalism', 'editorial'];
  const VALID_APP_STYLES = (BLANK_SITE_CFG && Array.isArray(BLANK_SITE_CFG.allowedStyles) && BLANK_SITE_CFG.allowedStyles.length > 0)
    ? ALL_APP_STYLES.filter(function (k) { return BLANK_SITE_CFG.allowedStyles.indexOf(k) !== -1; })
    : ALL_APP_STYLES.slice();
  if (VALID_APP_STYLES.length === 0) {
    VALID_APP_STYLES.push('classic', 'classic-dark');
  }
  const ALL_BUILTIN_STYLE_META = {
    classic: { name: '1996 Classic', aliases: ['1996-classic', 'classic', '1996 raw html directory'] },
    'classic-dark': { name: '1996 Classic Dark', aliases: ['1996-classic-dark', 'classic-dark', 'dark-classic'] },
    blueprint: { name: 'Architectural Cyan Blueprint', aliases: ['architectural-cyan-blueprint', 'blueprint'] },
    minimalism: { name: 'Minimalism', aliases: ['minimalism'] },
    editorial: { name: 'Warm Editorial', aliases: ['warm-editorial', 'editorial'] }
  };
  const BUILTIN_STYLE_META = {};
  VALID_APP_STYLES.forEach(function (k) {
    if (ALL_BUILTIN_STYLE_META[k]) BUILTIN_STYLE_META[k] = ALL_BUILTIN_STYLE_META[k];
  });
  const CUSTOM_STYLE_TOKEN_VARS = [
    '--d-font-head',
    '--d-font-body',
    '--d-font-mono',
    '--d-radius',
    '--d-shadow',
    '--d-border-w'
  ];
  let activeAppStyle = 'classic';
  let activeMobileStyle = 'classic';
  let paletteTarget = 'desktop';
  const DEFAULT_PALETTE = {
    '--d-bg': '#ffffff',
    '--d-surface': '#ffffff',
    '--d-surface2': '#f0f0f0',
    '--d-text': '#000000',
    '--d-muted': '#555555',
    '--d-accent': '#0000ee',
    '--d-accent2': '#800080',
    '--d-border': '#808080'
  };
  let activeDesktopPalette = Object.assign({}, DEFAULT_PALETTE);
  let activeMobilePalette = Object.assign({}, DEFAULT_PALETTE);
  const ALL_PALETTE_PRESETS = {
    classic: DEFAULT_PALETTE,
    'classic-dark': {
      '--d-bg': '#1b1d21',
      '--d-surface': '#24272c',
      '--d-surface2': '#2e3239',
      '--d-text': '#e4e6eb',
      '--d-muted': '#a3a8b2',
      '--d-accent': '#6ea8fe',
      '--d-accent2': '#b794f4',
      '--d-border': '#525866'
    },
    blueprint: {
      '--d-bg': '#0b3d6b',
      '--d-surface': '#0e497e',
      '--d-surface2': '#083259',
      '--d-text': '#ffffff',
      '--d-muted': '#b8d8f8',
      '--d-accent': '#38bdf8',
      '--d-accent2': '#fde047',
      '--d-border': '#7395b4'
    },
    minimalism: {
      '--d-bg': '#0a0a0a',
      '--d-surface': '#151515',
      '--d-surface2': '#1e1e1e',
      '--d-text': '#f5f5f5',
      '--d-muted': '#9e9e9e',
      '--d-accent': '#c251ec',
      '--d-accent2': '#7a31c4',
      '--d-border': '#3a3a3a'
    },
    editorial: {
      '--d-bg': '#faf6f0',
      '--d-surface': '#fffdf9',
      '--d-surface2': '#f2ebe0',
      '--d-text': '#1f1b18',
      '--d-muted': '#6e645b',
      '--d-accent': '#b45309',
      '--d-accent2': '#0f766e',
      '--d-border': '#ddd3c5'
    }
  };
  const PALETTE_PRESETS = {};
  VALID_APP_STYLES.forEach(function (k) {
    if (ALL_PALETTE_PRESETS[k]) PALETTE_PRESETS[k] = ALL_PALETTE_PRESETS[k];
  });

  function syncPaletteInputs(palette) {
    document.querySelectorAll('.palette-color-input[data-palette-var]').forEach(function (inp) {
      const cssVar = inp.getAttribute('data-palette-var');
      const val = palette[cssVar] || DEFAULT_PALETTE[cssVar];
      if (!val) return;
      inp.value = val;
      const field = inp.closest('.palette-field');
      const hexEl = field ? field.querySelector('.palette-hex') : null;
      if (hexEl) hexEl.textContent = val;
    });
  }

  function slugifyStyleName(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function isValidStyleKey(styleKey) {
    return VALID_APP_STYLES.indexOf(styleKey) !== -1;
  }

  function getStylePalette(styleKey) {
    return PALETTE_PRESETS[styleKey] || null;
  }

  function normalizeStyleKey(styleKey) {
    return isValidStyleKey(styleKey) ? styleKey : 'classic';
  }

  function clearCustomStyleTokens() {
    const rootStyle = document.documentElement.style;
    CUSTOM_STYLE_TOKEN_VARS.forEach(function (cssVar) {
      rootStyle.removeProperty(cssVar);
    });
    document.documentElement.removeAttribute('data-app-fx');
  }

  function inferStyleFromColors(palette) {
    if (!palette || typeof palette !== 'object') return 'classic';
    const vars = Object.keys(DEFAULT_PALETTE);
    for (let i = 0; i < VALID_APP_STYLES.length; i++) {
      const key = VALID_APP_STYLES[i];
      const preset = getStylePalette(key);
      if (!preset) continue;
      let matches = true;
      for (let j = 0; j < vars.length; j++) {
        const cssVar = vars[j];
        const savedVal = typeof palette[cssVar] === 'string' ? palette[cssVar].toLowerCase() : '';
        if (savedVal !== preset[cssVar].toLowerCase()) {
          matches = false;
          break;
        }
      }
      if (matches) return key;
    }
    return 'classic';
  }

  function syncPalettePresetButtons(styleKey) {
    document.querySelectorAll('[data-palette-preset]').forEach(function (btn) {
      const isMatch = btn.getAttribute('data-palette-preset') === styleKey;
      btn.setAttribute('aria-pressed', String(isMatch));
    });
  }

  function applyAppStyle(styleKey) {
    activeAppStyle = normalizeStyleKey(styleKey);
    const root = document.documentElement;
    clearCustomStyleTokens();
    root.setAttribute('data-app-style', activeAppStyle);
    if (paletteTarget === 'desktop') {
      syncPalettePresetButtons(activeAppStyle);
    }
  }

  function getMobileStyleContainers() {
    return document.querySelectorAll('#mobile-app-screen, .phone-sim-screen');
  }

  function applyMobileStyleToElement(el, styleKey, palette) {
    if (!el) return;
    const nextStyle = normalizeStyleKey(styleKey);
    const merged = Object.assign({}, DEFAULT_PALETTE, palette || {});
    const elStyle = el.style;

    CUSTOM_STYLE_TOKEN_VARS.forEach(function (cssVar) {
      elStyle.removeProperty(cssVar);
    });
    el.removeAttribute('data-mobile-fx');
    el.setAttribute('data-mobile-style', nextStyle);

    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      const val = merged[cssVar];
      if (/^#[0-9a-f]{6}$/i.test(val)) {
        elStyle.setProperty(cssVar, val);
      }
    });
    syncBackgroundImageColors(merged, nextStyle, elStyle);
  }

  function applyMobilePalette(palette, persist, styleKey) {
    const merged = Object.assign({}, DEFAULT_PALETTE, palette || {});
    activeMobileStyle = normalizeStyleKey(styleKey || (palette && palette.style) || activeMobileStyle);
    activeMobilePalette = Object.assign({}, DEFAULT_PALETTE);
    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      if (/^#[0-9a-f]{6}$/i.test(merged[cssVar])) {
        activeMobilePalette[cssVar] = merged[cssVar];
      }
    });
    getMobileStyleContainers().forEach(function (el) {
      applyMobileStyleToElement(el, activeMobileStyle, activeMobilePalette);
    });
    if (paletteTarget === 'mobile') {
      syncPalettePresetButtons(activeMobileStyle);
      syncPaletteInputs(activeMobilePalette);
    }
    if (persist) {
      try {
        const payload = { style: activeMobileStyle };
        Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
          payload[cssVar] = activeMobilePalette[cssVar];
        });
        localStorage.setItem(MOBILE_PALETTE_STORAGE_KEY, JSON.stringify(payload));
      } catch (_err) {
        // Ignore storage errors
      }
    }
  }

  function resetMobilePalette() {
    activeMobileStyle = 'classic';
    activeMobilePalette = Object.assign({}, DEFAULT_PALETTE);
    getMobileStyleContainers().forEach(function (el) {
      applyMobileStyleToElement(el, 'classic', DEFAULT_PALETTE);
    });
    if (paletteTarget === 'mobile') {
      syncPalettePresetButtons('classic');
      syncPaletteInputs(DEFAULT_PALETTE);
    }
    try {
      localStorage.removeItem(MOBILE_PALETTE_STORAGE_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function loadSavedMobilePalette() {
    try {
      const raw = localStorage.getItem(MOBILE_PALETTE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const savedStyle = parsed.style
            ? normalizeStyleKey(parsed.style)
            : inferStyleFromColors(parsed);
          applyMobilePalette(parsed, false, savedStyle);
          return;
        }
      }
    } catch (_err) {
      // Ignore storage/parse errors
    }
    applyMobilePalette(DEFAULT_PALETTE, false, 'classic');
  }

  function resolveColorToHex(cssColor, bgHex) {
    if (!cssColor) return '#000000';
    const s = String(cssColor).trim();
    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (hexMatch) {
      let h = hexMatch[1].toLowerCase();
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return '#' + h;
    }
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(s);
    if (rgbMatch) {
      const r = Number(rgbMatch[1]);
      const g = Number(rgbMatch[2]);
      const b = Number(rgbMatch[3]);
      const a = rgbMatch[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(rgbMatch[4])));
      const bgRgb = parseHexRgb(bgHex) || [0, 0, 0];
      const toHexByte = function (n) {
        return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
      };
      return (
        '#' +
        toHexByte(r * a + bgRgb[0] * (1 - a)) +
        toHexByte(g * a + bgRgb[1] * (1 - a)) +
        toHexByte(b * a + bgRgb[2] * (1 - a))
      );
    }
    return '#000000';
  }

  function clearLegacyCustomStyles() {
    const container = document.querySelector('.palette-presets');
    if (container) {
      container.querySelectorAll('[data-custom-style="true"]').forEach(function (el) {
        el.remove();
      });
    }
    try {
      localStorage.removeItem(CUSTOM_STYLES_STORAGE_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
    populatePointerStyleSelect();
  }

  function normalizePointerPref(prefKey) {
    const raw = typeof prefKey === 'string' ? prefKey.trim() : '';
    if (!raw || raw === 'default') return 'default';
    if (raw === 'match') return 'match';
    if (VALID_APP_STYLES.indexOf(raw) !== -1) return raw;
    const ptrApi = window.RCPointerStyles;
    if (ptrApi && typeof ptrApi.isValidPointerKey === 'function' && ptrApi.isValidPointerKey(raw)) {
      return raw;
    }
    return 'default';
  }

  function populatePointerStyleSelect() {
    const select = document.getElementById('settings-pointer-style-select');
    if (!select) return;
    select.textContent = '';

    const specialOpts = [
      { value: 'default', label: 'System Default' },
      { value: 'match', label: 'Match Active Style' }
    ];
    specialOpts.forEach(function (def) {
      const opt = document.createElement('option');
      opt.value = def.value;
      opt.textContent = def.label;
      select.appendChild(opt);
    });

    const ptrApi = window.RCPointerStyles;
    const groups = ptrApi && typeof ptrApi.getPointerStyleGroups === 'function'
      ? ptrApi.getPointerStyleGroups()
      : [];
    if (groups.length > 0) {
      groups.forEach(function (group) {
        const og = document.createElement('optgroup');
        og.label = group.label;
        (group.items || []).forEach(function (item) {
          if (!item || !item.key) return;
          const opt = document.createElement('option');
          opt.value = item.key;
          opt.textContent = item.label || item.key;
          og.appendChild(opt);
        });
        select.appendChild(og);
      });
    } else {
      const classicGroup = document.createElement('optgroup');
      classicGroup.label = 'Classic Styles';
      VALID_APP_STYLES.forEach(function (key) {
        const meta = BUILTIN_STYLE_META[key] || { name: key };
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = meta.name;
        classicGroup.appendChild(opt);
      });
      select.appendChild(classicGroup);
    }

    select.value = normalizePointerPref(activePointerStylePref);
  }

  function updatePointerPreviewUI() {
    const defaultImg = document.getElementById('settings-pointer-preview-default');
    const handImg = document.getElementById('settings-pointer-preview-hand');
    const metaEl = document.getElementById('settings-pointer-meta');
    const ptrApi = window.RCPointerStyles;

    if (!activeResolvedPointer || !ptrApi || typeof ptrApi.buildPointerDataUri !== 'function') {
      if (defaultImg) {
        defaultImg.removeAttribute('src');
        defaultImg.hidden = true;
      }
      if (handImg) {
        handImg.removeAttribute('src');
        handImg.hidden = true;
      }
      if (metaEl) {
        metaEl.textContent = 'System Default — native OS cursor';
      }
      return;
    }

    if (defaultImg) {
      defaultImg.src = ptrApi.buildPointerDataUri(activeResolvedPointer, 'default');
      defaultImg.hidden = false;
    }
    if (handImg) {
      handImg.src = ptrApi.buildPointerDataUri(activeResolvedPointer, 'pointer');
      handImg.hidden = false;
    }
    if (metaEl) {
      const modePrefix = activePointerStylePref === 'match' ? 'Match Active: ' : '';
      metaEl.textContent =
        modePrefix +
        activeResolvedPointer.label +
        ' · ' +
        activeResolvedPointer.shape +
        ' · ' +
        activeResolvedPointer.source;
    }
  }

  function buildPaletteStoragePayload(styleKey, palette) {
    const payload = { style: styleKey };
    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      payload[cssVar] = palette[cssVar];
    });
    payload.pointerStyle = activePointerStylePref;
    if (activeResolvedPointer) {
      payload.pointer = Object.assign({}, activeResolvedPointer);
      const ptrApi = window.RCPointerStyles;
      if (ptrApi && typeof ptrApi.buildCursorCssValues === 'function') {
        const cursors = ptrApi.buildCursorCssValues(activeResolvedPointer);
        if (cursors) {
          payload['--d-cursor-default'] = cursors.default;
          payload['--d-cursor-pointer'] = cursors.pointer;
          payload['--d-cursor-text'] = cursors.text;
        }
      }
    }
    return payload;
  }

  function persistWebsiteStylePayload() {
    try {
      const payload = buildPaletteStoragePayload(activeAppStyle, activeDesktopPalette);
      localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(payload));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function applyPointerStyle(prefKey, persist) {
    const ptrApi = window.RCPointerStyles;
    activePointerStylePref = normalizePointerPref(prefKey);
    activeResolvedPointer = ptrApi && typeof ptrApi.resolvePointerSpec === 'function'
      ? ptrApi.resolvePointerSpec(activePointerStylePref, activeAppStyle, null)
      : null;

    const root = document.documentElement;
    const rootStyle = root.style;
    if (activeResolvedPointer && ptrApi && typeof ptrApi.buildCursorCssValues === 'function') {
      const cursors = ptrApi.buildCursorCssValues(activeResolvedPointer);
      if (cursors) {
        root.setAttribute('data-pointer-style', activeResolvedPointer.key);
        rootStyle.setProperty('--d-cursor-default', cursors.default);
        rootStyle.setProperty('--d-cursor-pointer', cursors.pointer);
        rootStyle.setProperty('--d-cursor-text', cursors.text);
      }
    } else {
      activeResolvedPointer = null;
      root.removeAttribute('data-pointer-style');
      rootStyle.removeProperty('--d-cursor-default');
      rootStyle.removeProperty('--d-cursor-pointer');
      rootStyle.removeProperty('--d-cursor-text');
    }

    populatePointerStyleSelect();
    updatePointerPreviewUI();

    if (persist) {
      try {
        localStorage.setItem(POINTER_STYLE_STORAGE_KEY, activePointerStylePref);
      } catch (_err) {
        // Ignore storage errors
      }
      persistWebsiteStylePayload();
    }
  }

  function loadSavedPointerStyle() {
    let saved = '';
    try {
      const direct = localStorage.getItem(POINTER_STYLE_STORAGE_KEY);
      if (typeof direct === 'string' && direct.trim()) {
        saved = direct.trim();
      } else {
        const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.pointerStyle === 'string' && parsed.pointerStyle.trim()) {
            saved = parsed.pointerStyle.trim();
          }
        }
      }
    } catch (_err) {
      // Ignore storage/parse errors
    }
    applyPointerStyle(saved || 'default', false);
  }

  function findBuiltinKeyByQuery(query) {
    const q = String(query || '').trim().toLowerCase();
    const qSlug = slugifyStyleName(q);
    for (let i = 0; i < VALID_APP_STYLES.length; i++) {
      const key = VALID_APP_STYLES[i];
      const meta = BUILTIN_STYLE_META[key];
      if (key === q || key === qSlug) return key;
      if (meta && meta.name.toLowerCase() === q) return key;
      if (meta && meta.aliases.some(function (a) { return a === q || a === qSlug; })) return key;
    }
    return null;
  }

  function findAvailableStyleKey(query) {
    return findBuiltinKeyByQuery(query);
  }

  async function handleStyleCommand(subcmdRaw, args) {
    const subcmd = (subcmdRaw || 'list').toLowerCase();
    const listArgs = Array.isArray(args) ? args : [];

    switch (subcmd) {
      case 'list':
      case 'ls': {
        const lines = [
          '  STYLE KEY                       NAME                              SOURCE',
          '  ------------------------------  --------------------------------  --------------'
        ];
        VALID_APP_STYLES.forEach(function (key) {
          const mark = activeAppStyle === key ? '* ' : '  ';
          const meta = BUILTIN_STYLE_META[key];
          lines.push(
            mark +
            key.padEnd(32, ' ') +
            (meta ? meta.name : key).padEnd(34, ' ') +
            'builtin'
          );
        });
        lines.push('');
        lines.push('Active style: ' + activeAppStyle);
        lines.push('Use "style use <style_definition>" or "style pointer <default|match|style>".');
        return { ok: true, lines: lines };
      }

      case 'use':
      case 'set':
      case 'apply': {
        const query = listArgs.join(' ').trim();
        if (!query) {
          return {
            ok: false,
            lines: [
              'usage: style use <style_definition>',
              'Run "style list" to see available styles.'
            ]
          };
        }
        const matchedKey = findAvailableStyleKey(query);
        if (!matchedKey) {
          return {
            ok: false,
            lines: [
              'style use: "' + query + '" is not in the available styles list.',
              'Run "style list" to see available styles.'
            ]
          };
        }
        const palette = getStylePalette(matchedKey);
        if (!palette) {
          return { ok: false, lines: ['style use: palette missing for "' + matchedKey + '".'] };
        }
        applyPalette(palette, true, matchedKey);
        const label = BUILTIN_STYLE_META[matchedKey]
          ? BUILTIN_STYLE_META[matchedKey].name
          : matchedKey;
        addLog('Applied style "' + label + '" (' + matchedKey + ')');
        return {
          ok: true,
          lines: ['Applied style "' + label + '" (' + matchedKey + ').']
        };
      }

      case 'pointer': {
        const target = listArgs.join(' ').trim();
        const ptrApi = window.RCPointerStyles;
        if (!target) {
          const activeDesc = activeResolvedPointer
            ? activeResolvedPointer.label + ' (' + activeResolvedPointer.shape + ', ' + activeResolvedPointer.source + ')'
            : 'System Default';
          return {
            ok: true,
            lines: [
              'Active pointer preference: ' + activePointerStylePref,
              'Resolved pointer         : ' + activeDesc,
              'Usage: style pointer <default|match|classic|classic-dark|blueprint|minimalism|editorial|<pointer_key>>'
            ]
          };
        }
        const rawLower = target.toLowerCase();
        let nextPref = null;
        if (rawLower === 'default' || rawLower === 'system' || rawLower === 'none') {
          nextPref = 'default';
        } else if (rawLower === 'match' || rawLower === 'auto' || rawLower === 'active') {
          nextPref = 'match';
        } else {
          nextPref = findAvailableStyleKey(target);
          if (!nextPref && ptrApi && ptrApi.POINTER_STYLES) {
            const pKeys = Object.keys(ptrApi.POINTER_STYLES);
            for (let i = 0; i < pKeys.length; i++) {
              const pSpec = ptrApi.POINTER_STYLES[pKeys[i]];
              if (pKeys[i].toLowerCase() === rawLower || (pSpec && pSpec.label && pSpec.label.toLowerCase() === rawLower)) {
                nextPref = pKeys[i];
                break;
              }
            }
          }
        }
        if (!nextPref) {
          return {
            ok: false,
            lines: [
              'style pointer: "' + target + '" is not a valid pointer style.',
              'Use default, match, one of the 5 default styles, or a pointer style key (e.g. ptr-arcade-neon, ptr-radar-green).'
            ]
          };
        }
        applyPointerStyle(nextPref, true);
        const appliedDesc = activeResolvedPointer
          ? activeResolvedPointer.label + ' (' + activeResolvedPointer.shape + ')'
          : 'System Default';
        addLog('Applied pointer style "' + appliedDesc + '"');
        return {
          ok: true,
          lines: ['Applied pointer style: ' + appliedDesc + ' [' + activePointerStylePref + '].']
        };
      }

      case 'help':
      case '-h':
      case '--help':
      default:
        return {
          ok: subcmd === 'help' || subcmd === '-h' || subcmd === '--help',
          lines: [
            'usage: style <command> [args]',
            '  style | style list                  list all available styles',
            '  style use <style_definition>        select and apply an available style',
            '  style pointer [default|match|<key>] show or set the website pointer style'
          ]
        };
    }
  }

  function parseHexRgb(hex) {
    if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
  }

  function rgbToHsl(rgb) {
    const r = rgb[0] / 255;
    const g = rgb[1] / 255;
    const b = rgb[2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l: l };
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: s, l: l };
  }

  function palettesMatch(a, b) {
    const vars = Object.keys(DEFAULT_PALETTE);
    for (let i = 0; i < vars.length; i++) {
      const cssVar = vars[i];
      const av = typeof a[cssVar] === 'string' ? a[cssVar].toLowerCase() : '';
      const bv = typeof b[cssVar] === 'string' ? b[cssVar].toLowerCase() : '';
      if (av !== bv) return false;
    }
    return true;
  }

  function syncBackgroundImageColors(palette, styleKey, targetStyle) {
    const rootStyle = targetStyle || document.documentElement.style;
    const preset = PALETTE_PRESETS[styleKey];
    if (preset && palettesMatch(palette, preset)) {
      rootStyle.removeProperty('--d-bg-filter');
      rootStyle.removeProperty('--d-bg-blend');
      rootStyle.removeProperty('--d-bg-opacity');
      return;
    }

    const bgRgb = parseHexRgb(palette['--d-bg']) || [255, 255, 255];
    const accentRgb = parseHexRgb(palette['--d-accent']) || [0, 0, 238];
    const bgL = (0.2126 * bgRgb[0] + 0.7152 * bgRgb[1] + 0.0722 * bgRgb[2]) / 255;
    const accentHsl = rgbToHsl(accentRgb);
    const hueShift = Math.round(accentHsl.h - 39);

    if (bgL < 0.45) {
      const sat = accentHsl.s < 0.08 ? 0 : Math.min(4.5, Math.max(1.5, accentHsl.s * 4.5));
      rootStyle.setProperty(
        '--d-bg-filter',
        'grayscale(1) invert(1) sepia(1) saturate(' + sat.toFixed(2) + ') hue-rotate(' + hueShift + 'deg) brightness(2.2) contrast(1.35)'
      );
      rootStyle.setProperty('--d-bg-blend', 'screen');
      rootStyle.setProperty('--d-bg-opacity', '0.42');
    } else {
      const sat = accentHsl.s < 0.08 ? 0 : Math.min(3.0, Math.max(1.2, accentHsl.s * 3.0));
      rootStyle.setProperty(
        '--d-bg-filter',
        'grayscale(1) sepia(0.9) hue-rotate(' + hueShift + 'deg) saturate(' + sat.toFixed(2) + ') brightness(0.94)'
      );
      rootStyle.setProperty('--d-bg-blend', 'multiply');
      rootStyle.setProperty('--d-bg-opacity', '0.45');
    }
  }

  function applyPalette(palette, persist, styleKey) {
    const merged = Object.assign({}, DEFAULT_PALETTE, palette || {});
    const nextStyle = normalizeStyleKey(styleKey || (palette && palette.style) || activeAppStyle);
    activeDesktopPalette = Object.assign({}, DEFAULT_PALETTE);
    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      if (/^#[0-9a-f]{6}$/i.test(merged[cssVar])) {
        activeDesktopPalette[cssVar] = merged[cssVar];
      }
    });
    applyAppStyle(nextStyle);
    const rootStyle = document.documentElement.style;
    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      const val = activeDesktopPalette[cssVar];
      rootStyle.setProperty(cssVar, val);
    });
    syncBackgroundImageColors(activeDesktopPalette, nextStyle);
    if (activePointerStylePref === 'match') {
      applyPointerStyle('match', false);
    }
    if (paletteTarget === 'desktop') {
      syncPaletteInputs(activeDesktopPalette);
    }
    if (persist) {
      persistWebsiteStylePayload();
    }
  }

  function resetPalette() {
    const rootStyle = document.documentElement.style;
    Object.keys(DEFAULT_PALETTE).forEach(function (cssVar) {
      rootStyle.removeProperty(cssVar);
    });
    rootStyle.removeProperty('--d-bg-filter');
    rootStyle.removeProperty('--d-bg-blend');
    rootStyle.removeProperty('--d-bg-opacity');
    clearCustomStyleTokens();
    activeDesktopPalette = Object.assign({}, DEFAULT_PALETTE);
    applyAppStyle('classic');
    if (activePointerStylePref === 'match') {
      applyPointerStyle('match', false);
    }
    if (paletteTarget === 'desktop') {
      syncPaletteInputs(DEFAULT_PALETTE);
    }
    try {
      if (activePointerStylePref && activePointerStylePref !== 'default') {
        persistWebsiteStylePayload();
      } else {
        localStorage.removeItem(PALETTE_STORAGE_KEY);
      }
    } catch (_err) {
      // Ignore storage errors
    }
  }

  function loadSavedPalette() {
    try {
      const raw = localStorage.getItem(PALETTE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const savedStyle = parsed.style
            ? normalizeStyleKey(parsed.style)
            : inferStyleFromColors(parsed);
          applyPalette(parsed, false, savedStyle);
          return;
        }
      }
    } catch (_err) {
      // Ignore storage/parse errors
    }
    activeDesktopPalette = Object.assign({}, DEFAULT_PALETTE);
    applyAppStyle('classic');
    if (paletteTarget === 'desktop') {
      syncPaletteInputs(DEFAULT_PALETTE);
    }
  }

  function getActivePalette() {
    const out = {};
    document.querySelectorAll('.palette-color-input[data-palette-var]').forEach(function (inp) {
      out[inp.getAttribute('data-palette-var')] = inp.value;
    });
    return Object.assign({}, DEFAULT_PALETTE, out);
  }

  function setPaletteOpen(isOpen, target) {
    if (!dom.palettePanel) return;
    if (isOpen) {
      if (target === 'mobile' || target === 'desktop') {
        paletteTarget = target;
      }
      const titleEl = document.getElementById('palette-dialog-title');
      if (titleEl) {
        titleEl.textContent = paletteTarget === 'mobile' ? 'Mobile Styles' : 'Styles';
      }
      if (paletteTarget === 'mobile') {
        syncPalettePresetButtons(activeMobileStyle);
        syncPaletteInputs(activeMobilePalette);
      } else {
        syncPalettePresetButtons(activeAppStyle);
        syncPaletteInputs(activeDesktopPalette);
      }
    }
    dom.palettePanel.hidden = !isOpen;
    if (isOpen && dom.closePaletteBtn) {
      dom.closePaletteBtn.focus();
    }
    syncTaskbarWindows();
  }

  function initPaletteWindowDrag() {
    if (!dom.paletteWinFrame || !dom.paletteTitlebar) return;
    const frame = dom.paletteWinFrame;
    const titlebar = dom.paletteTitlebar;
    titlebar.classList.add('is-draggable-titlebar');

    let dragState = null;

    function clampPosition() {
      if (!frame.classList.contains('is-floating')) return;
      const rect = frame.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - 40);
      const nextX = Math.min(Math.max(8, rect.left), maxX);
      const nextY = Math.min(Math.max(8, rect.top), maxY);
      frame.style.left = nextX + 'px';
      frame.style.top = nextY + 'px';
    }

    titlebar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.win-ctrl-btn, button, a')) return;
      const rect = frame.getBoundingClientRect();
      frame.classList.add('is-floating');
      frame.style.left = rect.left + 'px';
      frame.style.top = rect.top + 'px';
      frame.style.width = rect.width + 'px';
      document.body.classList.add('is-window-interacting');
      titlebar.classList.add('is-dragging');
      titlebar.setPointerCapture(e.pointerId);
      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width
      };
    });

    titlebar.addEventListener('pointermove', function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
      const maxY = Math.max(8, window.innerHeight - 40);
      const nextX = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX);
      const nextY = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY);
      frame.style.left = nextX + 'px';
      frame.style.top = nextY + 'px';
    });

    const endDrag = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      document.body.classList.remove('is-window-interacting');
      titlebar.classList.remove('is-dragging');
      if (titlebar.hasPointerCapture(e.pointerId)) {
        titlebar.releasePointerCapture(e.pointerId);
      }
      dragState = null;
    };

    titlebar.addEventListener('pointerup', endDrag);
    titlebar.addEventListener('pointercancel', endDrag);

    titlebar.addEventListener('dblclick', function (e) {
      if (e.target.closest('.win-ctrl-btn, button, a')) return;
      frame.classList.remove('is-floating');
      frame.style.removeProperty('left');
      frame.style.removeProperty('top');
      frame.style.removeProperty('width');
    });

    window.addEventListener('resize', clampPosition);
  }

  function initMainWindowDragAndResize() {
    if (!dom.winFrame || !dom.mainTitlebar) return;
    const frame = dom.winFrame;
    const titlebar = dom.mainTitlebar;
    titlebar.classList.add('is-draggable-titlebar');

    let dragState = null;
    let resizeState = null;

    function floatAtCurrentRect() {
      if (frame.classList.contains('is-floating')) return;
      const rect = frame.getBoundingClientRect();
      frame.classList.add('is-floating');
      frame.style.left = rect.left + 'px';
      frame.style.top = rect.top + 'px';
      frame.style.width = rect.width + 'px';
    }

    function resetGeometry() {
      frame.classList.remove('is-floating', 'is-resized');
      frame.style.removeProperty('left');
      frame.style.removeProperty('top');
      frame.style.removeProperty('width');
      frame.style.removeProperty('height');
      requestAnimationFrame(updateAllPreviewScales);
    }

    titlebar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('.win-ctrl-btn, button, a')) return;
      if (dom.stage.classList.contains('is-maximized')) return;
      floatAtCurrentRect();
      const rect = frame.getBoundingClientRect();
      document.body.classList.add('is-window-interacting');
      titlebar.classList.add('is-dragging');
      titlebar.setPointerCapture(e.pointerId);
      dragState = {
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        width: rect.width
      };
    });

    titlebar.addEventListener('pointermove', function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const minLeft = Math.min(8, -(dragState.width - 120));
      const maxLeft = Math.max(8, window.innerWidth - 120);
      const nextLeft = Math.min(Math.max(minLeft, e.clientX - dragState.offsetX), maxLeft);
      const maxTop = Math.max(4, window.innerHeight - 64);
      const nextTop = Math.min(Math.max(4, e.clientY - dragState.offsetY), maxTop);
      frame.style.left = nextLeft + 'px';
      frame.style.top = nextTop + 'px';
    });

    const endDrag = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      document.body.classList.remove('is-window-interacting');
      titlebar.classList.remove('is-dragging');
      if (titlebar.hasPointerCapture(e.pointerId)) {
        titlebar.releasePointerCapture(e.pointerId);
      }
      dragState = null;
    };

    titlebar.addEventListener('pointerup', endDrag);
    titlebar.addEventListener('pointercancel', endDrag);

    frame.querySelectorAll('.win-resize-handle[data-resize]').forEach(function (handle) {
      handle.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (dom.stage.classList.contains('is-maximized')) return;
        if (dom.winBody.hidden) return;
        e.preventDefault();
        e.stopPropagation();
        floatAtCurrentRect();
        const rect = frame.getBoundingClientRect();
        document.body.classList.add('is-window-interacting');
        handle.setPointerCapture(e.pointerId);
        resizeState = {
          pointerId: e.pointerId,
          handle: handle,
          dir: handle.getAttribute('data-resize') || '',
          startX: e.clientX,
          startY: e.clientY,
          startLeft: rect.left,
          startTop: rect.top,
          startWidth: rect.width,
          startHeight: rect.height
        };
      });

      handle.addEventListener('pointermove', function (e) {
        if (!resizeState || e.pointerId !== resizeState.pointerId) return;
        const MIN_W = 360;
        const MIN_H = 260;
        const dx = e.clientX - resizeState.startX;
        const dy = e.clientY - resizeState.startY;
        const dir = resizeState.dir;

        if (dir.indexOf('e') !== -1) {
          const nextW = Math.max(MIN_W, resizeState.startWidth + dx);
          frame.style.width = nextW + 'px';
        }
        if (dir.indexOf('w') !== -1) {
          const nextW = Math.max(MIN_W, resizeState.startWidth - dx);
          const nextLeft = resizeState.startLeft + (resizeState.startWidth - nextW);
          frame.style.width = nextW + 'px';
          frame.style.left = nextLeft + 'px';
        }
        if (dir.indexOf('s') !== -1) {
          const nextH = Math.max(MIN_H, resizeState.startHeight + dy);
          frame.classList.add('is-resized');
          frame.style.height = nextH + 'px';
        }
        if (dir.indexOf('n') !== -1) {
          const maxGrowUp = Math.max(0, resizeState.startTop - 4);
          const nextH = Math.min(resizeState.startHeight + maxGrowUp, Math.max(MIN_H, resizeState.startHeight - dy));
          const nextTop = resizeState.startTop + (resizeState.startHeight - nextH);
          frame.classList.add('is-resized');
          frame.style.height = nextH + 'px';
          frame.style.top = nextTop + 'px';
        }
        updateAllPreviewScales();
      });

      const endResize = function (e) {
        if (!resizeState || e.pointerId !== resizeState.pointerId) return;
        document.body.classList.remove('is-window-interacting');
        if (handle.hasPointerCapture(e.pointerId)) {
          handle.releasePointerCapture(e.pointerId);
        }
        resizeState = null;
        requestAnimationFrame(updateAllPreviewScales);
      };

      handle.addEventListener('pointerup', endResize);
      handle.addEventListener('pointercancel', endResize);
    });

    return {
      onMinimizeToggle: function (collapsed) {
        frame.classList.toggle('is-minimized', collapsed);
      },
      onMaximizeToggle: function (maximized) {
        if (maximized) {
          resetGeometry();
        }
        requestAnimationFrame(updateAllPreviewScales);
      }
    };
  }

  /* --------------------------------------------------------------------------
     Menu Bar & Event Wiring
     -------------------------------------------------------------------------- */

  function closeContextMenus() {
    document.querySelectorAll('.context-menu').forEach(function (menu) {
      menu.hidden = true;
    });
    if (window.RCRiHelper && typeof window.RCRiHelper.close === 'function') {
      window.RCRiHelper.close();
    }
  }

  let metaShellTimer = null;
  function cancelMetaShellTimer() {
    if (metaShellTimer !== null) {
      window.clearTimeout(metaShellTimer);
      metaShellTimer = null;
    }
  }

  function closeAllMenus() {
    document.querySelectorAll('.menu-trigger, .app-file-menu-btn').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.menu-submenu-trigger').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.menu-dropdown').forEach(function (menu) {
      menu.hidden = true;
    });
    if (dom.appSortBtn) {
      dom.appSortBtn.setAttribute('aria-expanded', 'false');
    }
    if (dom.appActionsBtn) {
      dom.appActionsBtn.setAttribute('aria-expanded', 'false');
    }
    if (dom.taskbarShellBtn) {
      dom.taskbarShellBtn.setAttribute('aria-expanded', 'false');
    }
    if (dom.taskbarShellMenu) {
      dom.taskbarShellMenu.hidden = true;
    }
    if (dom.mobileSettingsBtn) {
      dom.mobileSettingsBtn.setAttribute('aria-expanded', 'false');
    }
    if (dom.mobileSettingsMenu) {
      dom.mobileSettingsMenu.hidden = true;
    }
    if (dom.leftAppsToggle) {
      dom.leftAppsToggle.setAttribute('aria-expanded', 'false');
    }
    if (window.RCRiHelper && typeof window.RCRiHelper.close === 'function') {
      window.RCRiHelper.close();
    }
  }

  function setAboutOpen(isOpen) {
    dom.aboutPanel.hidden = !isOpen;
    if (isOpen && dom.closeAboutBtn) {
      dom.closeAboutBtn.focus();
    }
  }

  let bindDesktopIconDrag = null;
  let clearDesktopAppIconPositions = null;
  let desktopIconsSortedByContext = false;
  let openAppsHubWindowFn = null;
  const selectedDesktopIcons = new Set();
  let suppressDesktopDeselectClickUntil = 0;

  function getDesktopIcons() {
    return Array.from(document.querySelectorAll('.desktop-icon[id]'));
  }

  function syncDesktopIconSelectionDom() {
    getDesktopIcons().forEach(function (icon) {
      icon.classList.toggle('is-selected', selectedDesktopIcons.has(icon.id));
    });
  }

  function clearDesktopSelection() {
    if (selectedDesktopIcons.size === 0) return;
    selectedDesktopIcons.clear();
    syncDesktopIconSelectionDom();
  }

  function setDesktopSelection(ids) {
    selectedDesktopIcons.clear();
    ids.forEach(function (id) {
      selectedDesktopIcons.add(id);
    });
    syncDesktopIconSelectionDom();
  }

  function openSelectedDesktopIcons() {
    const iconsToOpen = getDesktopIcons().filter(function (icon) {
      return selectedDesktopIcons.has(icon.id);
    });
    if (iconsToOpen.length === 0) return;

    const useSingleLayout = iconsToOpen.length === 1;
    const externalLinks = [];
    iconsToOpen.forEach(function (icon) {
      const liveIcon = document.getElementById(icon.id) || icon;
      if (liveIcon === dom.desktopIconApps) {
        if (typeof openAppsHubWindowFn === 'function') {
          openAppsHubWindowFn(liveIcon);
        }
      } else if (liveIcon === dom.desktopIconMobile) {
        openMobileWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconFiles) {
        openFilesWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconStatistics) {
        openStatisticsWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconLog) {
        openLogWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconAppManager) {
        openAppManagerWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconMarketplace) {
        openMarketplaceWindow(liveIcon);
      } else if (liveIcon === dom.desktopIconShell) {
        spawnShellWindow();
      } else if (liveIcon.hasAttribute('data-app-slug')) {
        const slug = liveIcon.getAttribute('data-app-slug');
        openAppWindow(slug, { pushUpFrom: liveIcon, use10PctPadding: useSingleLayout });
      } else if (liveIcon.tagName === 'A' && liveIcon.href) {
        externalLinks.push(liveIcon.href);
      }
    });
    externalLinks.forEach(function (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
    });
  }

  function isDesktopBackgroundTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return !target.closest(
      '.desktop-icon, .left-apps-launcher, #retro-win-frame, .app-win-frame, .retro-taskbar, ' +
      '.menu-dropdown, .about-modal-backdrop, .cal-popup, .cal-day-popup, .cal-win, ' +
      '.ri-tour-overlay, .ri-tour-bubble, .ri-tour-controls, .ri-tour-list-popover, .ri-tour-ext-backdrop, ' +
      'button, a, input, textarea, select, label'
    );
  }

  function findSpatialNeighborIndex(items, idx, key) {
    if (!items.length || idx < 0 || idx >= items.length) return idx;
    const curRect = items[idx].getBoundingClientRect();
    const curCx = curRect.left + curRect.width / 2;
    const curCy = curRect.top + curRect.height / 2;
    let bestIdx = idx;
    let bestScore = Infinity;
    for (let i = 0; i < items.length; i++) {
      if (i === idx) continue;
      const r = items[i].getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const dx = (r.left + r.width / 2) - curCx;
      const dy = (r.top + r.height / 2) - curCy;
      let primary = 0;
      let perp = 0;
      if (key === 'ArrowLeft') {
        if (dx >= -8) continue;
        primary = -dx;
        perp = Math.abs(dy);
      } else if (key === 'ArrowRight') {
        if (dx <= 8) continue;
        primary = dx;
        perp = Math.abs(dy);
      } else if (key === 'ArrowUp') {
        if (dy >= -8) continue;
        primary = -dy;
        perp = Math.abs(dx);
      } else if (key === 'ArrowDown') {
        if (dy <= 8) continue;
        primary = dy;
        perp = Math.abs(dx);
      } else {
        continue;
      }
      const score = primary + perp * 1.5;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function initDesktopMarqueeSelection() {
    const marqueeEl = document.createElement('div');
    marqueeEl.className = 'desktop-marquee';
    marqueeEl.setAttribute('aria-hidden', 'true');
    marqueeEl.hidden = true;
    document.body.appendChild(marqueeEl);

    let dragState = null;

    const updateMarquee = function (clientX, clientY) {
      if (!dragState) return;
      const left = Math.min(dragState.startX, clientX);
      const top = Math.min(dragState.startY, clientY);
      const right = Math.max(dragState.startX, clientX);
      const bottom = Math.max(dragState.startY, clientY);

      marqueeEl.style.left = left + 'px';
      marqueeEl.style.top = top + 'px';
      marqueeEl.style.width = (right - left) + 'px';
      marqueeEl.style.height = (bottom - top) + 'px';

      const nextSelection = new Set(dragState.baseSelection);
      getDesktopIcons().forEach(function (icon) {
        const rect = icon.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const intersects = !(
          rect.right < left ||
          rect.left > right ||
          rect.bottom < top ||
          rect.top > bottom
        );
        if (intersects) {
          nextSelection.add(icon.id);
        }
      });
      setDesktopSelection(nextSelection);
    };

    const onPointerMove = function (e) {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (!dragState.active && Math.hypot(dx, dy) < 4) return;

      if (!dragState.active) {
        dragState.active = true;
        marqueeEl.hidden = false;
        document.body.classList.add('is-window-interacting');
      }
      updateMarquee(e.clientX, e.clientY);
    };

    const endMarquee = function (e) {
      if (!dragState) return;
      if (e && typeof e.pointerId === 'number' && e.pointerId !== dragState.pointerId) return;
      const wasActive = dragState.active;
      dragState = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endMarquee);
      window.removeEventListener('pointercancel', endMarquee);
      marqueeEl.hidden = true;
      if (wasActive) {
        document.body.classList.remove('is-window-interacting');
        suppressDesktopDeselectClickUntil = Date.now() + 250;
      }
    };

    document.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (document.body.classList.contains('is-apps-loading')) return;
      if (window.matchMedia && window.matchMedia('(max-width: 640px)').matches) return;
      if (!isDesktopBackgroundTarget(e.target)) return;

      if (activeWindowKey !== null) {
        focusWindow(null);
      }

      const additive = Boolean(e.shiftKey || e.ctrlKey || e.metaKey);
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        baseSelection: additive ? new Set(selectedDesktopIcons) : new Set()
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', endMarquee);
      window.addEventListener('pointercancel', endMarquee);
    });

    window.addEventListener('blur', function () {
      if (dragState) endMarquee();
    });

    // Clicking anywhere on the screen not on a desktop object deselects every object
    document.addEventListener('click', function (e) {
      if (Date.now() < suppressDesktopDeselectClickUntil) {
        suppressDesktopDeselectClickUntil = 0;
        return;
      }
      if (e.target && e.target.closest && e.target.closest('.desktop-icon, #context-menu')) {
        return;
      }
      clearDesktopSelection();
    }, true);
  }

  function initDesktopIconDrag() {
    const STORAGE_KEY = 'carnsi_desktop_icon_pos_v2';
    try {
      localStorage.removeItem('carnsi_desktop_icon_pos_v1');
    } catch (_err) {
      // Ignore storage errors
    }

    let savedPositions = {};
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') savedPositions = parsed;
      }
    } catch (_err) {
      savedPositions = {};
    }

    const persistPositions = function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPositions));
      } catch (_err) {
        // Ignore storage errors
      }
    };

    const getDesktopBounds = function () {
      const taskbarEl = document.getElementById('retro-taskbar');
      const taskbarRect = taskbarEl ? taskbarEl.getBoundingClientRect() : null;
      const bottom = taskbarRect && taskbarRect.height > 0 && taskbarRect.top > 0
        ? taskbarRect.top
        : Math.max(0, window.innerHeight - 36);
      return {
        left: 0,
        top: 0,
        right: window.innerWidth,
        bottom: bottom
      };
    };

    const clampToBounds = function (left, top, width, height, bounds) {
      const maxX = Math.max(bounds.left, bounds.right - width);
      const maxY = Math.max(bounds.top, bounds.bottom - height);
      return {
        left: Math.min(Math.max(bounds.left, left), maxX),
        top: Math.min(Math.max(bounds.top, top), maxY)
      };
    };

    const clampIconPos = function (icon, left, top, size) {
      const rect = size || icon.getBoundingClientRect();
      const w = rect.width || 74;
      const h = rect.height || 66;
      return clampToBounds(left, top, w, h, getDesktopBounds());
    };

    document.addEventListener('click', function (e) {
      const icon = e.target && e.target.closest ? e.target.closest('.desktop-icon[id]') : null;
      if (!icon) return;
      if (Date.now() < Number(icon.dataset.suppressClickUntil || 0)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        icon.dataset.suppressClickUntil = '0';
      }
    }, true);

    const attachIcon = function (icon) {
      if (!icon || icon.dataset.dragBound === '1') return;
      icon.dataset.dragBound = '1';

      icon.setAttribute('draggable', 'false');
      icon.querySelectorAll('img').forEach(function (img) {
        img.setAttribute('draggable', 'false');
      });
      icon.addEventListener('dragstart', function (e) {
        e.preventDefault();
      });

      const saved = savedPositions[icon.id];
      if (saved && typeof saved.left === 'number' && typeof saved.top === 'number') {
        icon.classList.add('is-positioned');
        const clamped = clampIconPos(icon, saved.left, saved.top);
        icon.style.left = clamped.left + 'px';
        icon.style.top = clamped.top + 'px';
      }

      let dragState = null;

      icon.addEventListener('click', function (e) {
        if (Date.now() < Number(icon.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          icon.dataset.suppressClickUntil = '0';
        }
      }, true);

      const onPointerMove = function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        if (!dragState.moved && Math.hypot(dx, dy) < 3) return;

        if (!dragState.moved) {
          dragState.moved = true;
          const suppressUntil = String(Date.now() + 800);
          dragState.items.forEach(function (item) {
            item.el.dataset.suppressClickUntil = suppressUntil;
            item.el.classList.add('is-positioned', 'is-dragging');
          });
          document.body.classList.add('is-window-interacting');
        }

        const bounds = getDesktopBounds();
        dragState.items.forEach(function (item) {
          const clamped = clampToBounds(
            item.originLeft + dx,
            item.originTop + dy,
            item.width,
            item.height,
            bounds
          );
          item.el.style.left = clamped.left + 'px';
          item.el.style.top = clamped.top + 'px';
        });
      };

      const endDrag = function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const finished = dragState;
        dragState = null;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', endDrag);
        window.removeEventListener('pointercancel', endDrag);
        document.body.classList.remove('is-window-interacting');
        const suppressUntil = String(Date.now() + 800);
        finished.items.forEach(function (item) {
          item.el.classList.remove('is-dragging');
          if (finished.moved) {
            item.el.dataset.suppressClickUntil = suppressUntil;
            const rect = item.el.getBoundingClientRect();
            savedPositions[item.el.id] = { left: rect.left, top: rect.top };
          }
        });
        try {
          if (icon.hasPointerCapture && icon.hasPointerCapture(e.pointerId)) {
            icon.releasePointerCapture(e.pointerId);
          }
        } catch (_err) {
          // Ignore pointer capture release errors
        }
        if (finished.moved) {
          if (finished.items.some(function (item) { return item.el.id.indexOf('desktop-icon-app-') === 0; })) {
            desktopIconsSortedByContext = false;
          }
          suppressDesktopDeselectClickUntil = Date.now() + 250;
          persistPositions();
        }
      };

      icon.addEventListener('lostpointercapture', function () {
        if (dragState && dragState.moved) {
          const suppressUntil = String(Date.now() + 800);
          dragState.items.forEach(function (item) {
            item.el.dataset.suppressClickUntil = suppressUntil;
          });
        }
      });

      icon.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (activeWindowKey !== null) {
          focusWindow(null);
        }
        const isMultiSelected = selectedDesktopIcons.has(icon.id) && selectedDesktopIcons.size > 1;
        const targets = isMultiSelected
          ? getDesktopIcons().filter(function (el) { return selectedDesktopIcons.has(el.id); })
          : [icon];
        const items = targets.map(function (el) {
          const r = el.getBoundingClientRect();
          return {
            el: el,
            originLeft: r.left,
            originTop: r.top,
            width: r.width || 74,
            height: r.height || 66
          };
        });
        icon.dataset.suppressClickUntil = '0';
        try {
          icon.setPointerCapture(e.pointerId);
        } catch (_err) {
          // Fallback to window pointer tracking when pointer capture is unavailable
        }
        dragState = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          items: items,
          moved: false
        };
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
      });
    };

    bindDesktopIconDrag = attachIcon;
    clearDesktopAppIconPositions = function () {
      let changed = false;
      Object.keys(savedPositions).forEach(function (id) {
        if (id.indexOf('desktop-icon-') === 0) {
          delete savedPositions[id];
          changed = true;
        }
      });
      if (changed) {
        persistPositions();
      }
      getDesktopIcons().forEach(function (icon) {
        icon.classList.remove('is-positioned');
        icon.style.left = '';
        icon.style.top = '';
      });
    };
    document.querySelectorAll('.desktop-icon[id]').forEach(attachIcon);

    window.addEventListener('resize', function () {
      document.querySelectorAll('.desktop-icon[id]').forEach(function (icon) {
        if (!icon.classList.contains('is-positioned')) return;
        const rect = icon.getBoundingClientRect();
        if (rect.width <= 0) return;
        const clamped = clampIconPos(icon, rect.left, rect.top);
        icon.style.left = clamped.left + 'px';
        icon.style.top = clamped.top + 'px';
      });
    });
  }

  function wireEvents() {
    initDesktopIconDrag();
    initDesktopMarqueeSelection();
    initPaletteWindowDrag();
    const mainWinCtrl = initMainWindowDragAndResize();

    // Window controls
    let cancelMinimizeAnim = null;
    let cancelMaximizeAnim = null;
    const appsTitleGlyph = dom.mainTitlebar ? dom.mainTitlebar.querySelector('.titlebar-glyph') : null;

    if (dom.winFrame) {
      dom.winFrame.addEventListener('pointerdown', function () {
        focusWindow('apps');
      });
    }

    window.addEventListener('blur', function () {
      const active = document.activeElement;
      if (active && active.classList && active.classList.contains('app-win-iframe')) {
        const frame = active.closest('.app-win-frame[data-app-window]');
        const slug = frame ? frame.getAttribute('data-app-window') : null;
        if (slug && openAppWindows.has(slug)) {
          focusWindow(slug);
        }
      }
    });

    const setMainMinimized = function (collapsed) {
      if (!dom.winFrame) return;

      if (cancelMinimizeAnim) {
        cancelMinimizeAnim();
        cancelMinimizeAnim = null;
      }

      if (collapsed) {
        cancelScheduledPreviewLoad();
        dom.winMinimize.setAttribute('aria-pressed', 'true');
        closeAllMenus();
        animateWindowMinimize({
          frame: dom.winFrame,
          targetBtn: dom.taskbarWinApps,
          titleText: 'carn.si/apps',
          iconNode: appsTitleGlyph,
          setCancel: function (fn) { cancelMinimizeAnim = fn; },
          clearCancel: function (fn) { if (cancelMinimizeAnim === fn) cancelMinimizeAnim = null; },
          onHidden: function () {
            if (activeWindowKey === 'apps') {
              activeWindowKey = null;
            }
            syncTaskbarWindows();
          }
        });
        return;
      }

      dom.winMinimize.setAttribute('aria-pressed', 'false');
      animateWindowRestore({
        frame: dom.winFrame,
        targetBtn: dom.taskbarWinApps,
        titleText: 'carn.si/apps',
        iconNode: appsTitleGlyph,
        setCancel: function (fn) { cancelMinimizeAnim = fn; },
        clearCancel: function (fn) { if (cancelMinimizeAnim === fn) cancelMinimizeAnim = null; },
        onPrepare: function () { focusWindow('apps'); },
        onRevealed: function () {
          focusWindow('apps');
          schedulePendingPreviewsAfterPaint();
          requestAnimationFrame(updateAllPreviewScales);
        }
      });
    };

    dom.winMinimize.addEventListener('click', function () {
      setMainMinimized(true);
    });

    if (dom.winClose) {
      dom.winClose.addEventListener('click', function () {
        if (!dom.winFrame) return;
        if (cancelMinimizeAnim) {
          cancelMinimizeAnim();
          cancelMinimizeAnim = null;
        }
        if (cancelMaximizeAnim) {
          cancelMaximizeAnim();
          cancelMaximizeAnim = null;
        }
        closeAllMenus();
        unloadAllPreviews();
        dom.winFrame.classList.remove('is-minimized', 'is-restoring-hidden');
        dom.winFrame.classList.add('is-closed');
        dom.winMinimize.setAttribute('aria-pressed', 'false');
        if (activeWindowKey === 'apps') {
          activeWindowKey = null;
        }
        syncTaskbarWindows();
      });
    }

    const centerMainWindowWithPadding = function () {
      if (!dom.winFrame || !dom.stage) return;
      dom.stage.classList.remove('is-maximized');
      if (dom.winMaximize) {
        dom.winMaximize.setAttribute('aria-pressed', 'false');
      }
      const paddedRect = getCenteredPaddedWindowRect();

      dom.winFrame.classList.add('is-floating', 'is-resized');
      dom.winFrame.style.left = paddedRect.left + 'px';
      dom.winFrame.style.top = paddedRect.top + 'px';
      dom.winFrame.style.width = paddedRect.width + 'px';
      dom.winFrame.style.height = paddedRect.height + 'px';
    };

    const openAppsHubWindow = function (sourceEl) {
      if (!dom.winFrame) return;
      if (dom.palettePanel && !dom.palettePanel.hidden) {
        setPaletteOpen(false);
      }
      if (dom.winFrame.classList.contains('is-closed')) {
        if (cancelMinimizeAnim) {
          cancelMinimizeAnim();
          cancelMinimizeAnim = null;
        }
        dom.winFrame.classList.remove('is-closed', 'is-minimized', 'is-restoring-hidden');
        dom.winMinimize.setAttribute('aria-pressed', 'false');
        centerMainWindowWithPadding();
        animateWindowRestore({
          frame: dom.winFrame,
          targetBtn: sourceEl || dom.desktopIconApps,
          titleText: 'carn.si/apps',
          iconNode: appsTitleGlyph,
          setCancel: function (fn) { cancelMinimizeAnim = fn; },
          clearCancel: function (fn) { if (cancelMinimizeAnim === fn) cancelMinimizeAnim = null; },
          onPrepare: function () {
            focusWindow('apps');
            syncTaskbarWindows();
          },
          onRevealed: function () {
            focusWindow('apps');
            syncTaskbarWindows();
            schedulePendingPreviewsAfterPaint();
            requestAnimationFrame(updateAllPreviewScales);
          }
        });
        return;
      }
      if (dom.winFrame.classList.contains('is-minimized')) {
        centerMainWindowWithPadding();
        setMainMinimized(false);
        return;
      }
      centerMainWindowWithPadding();
      focusWindow('apps');
      requestAnimationFrame(updateAllPreviewScales);
    };
    openAppsHubWindowFn = openAppsHubWindow;

    if (dom.desktopIconApps) {
      dom.desktopIconApps.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconApps.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openAppsHubWindow(dom.desktopIconApps);
      });
    }

    if (dom.desktopIconMobile) {
      dom.desktopIconMobile.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconMobile.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openMobileWindow(dom.desktopIconMobile);
      });
    }

    if (dom.desktopIconFiles) {
      dom.desktopIconFiles.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconFiles.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openFilesWindow(dom.desktopIconFiles);
      });
    }

    if (dom.desktopIconStatistics) {
      dom.desktopIconStatistics.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconStatistics.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openStatisticsWindow(dom.desktopIconStatistics);
      });
    }

    if (dom.desktopIconLog) {
      dom.desktopIconLog.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconLog.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openLogWindow(dom.desktopIconLog);
      });
    }

    if (dom.desktopIconAppManager) {
      dom.desktopIconAppManager.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconAppManager.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openAppManagerWindow(dom.desktopIconAppManager);
      });
    }

    if (dom.desktopIconMarketplace) {
      dom.desktopIconMarketplace.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconMarketplace.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        openMarketplaceWindow(dom.desktopIconMarketplace);
      });
    }

    if (dom.desktopIconShell) {
      dom.desktopIconShell.addEventListener('click', function (e) {
        if (e.defaultPrevented || Date.now() < Number(dom.desktopIconShell.dataset.suppressClickUntil || 0)) {
          e.preventDefault();
          return;
        }
        spawnShellWindow();
      });
    }

    if (dom.taskbarShellBtn && dom.taskbarShellMenu) {
      dom.taskbarShellBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const wasOpen = !dom.taskbarShellMenu.hidden;
        closeAllMenus();
        if (!wasOpen) {
          renderLeftAppsLauncher();
          dom.taskbarShellMenu.hidden = false;
          dom.taskbarShellBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (dom.taskbarOpenShell) {
      dom.taskbarOpenShell.addEventListener('click', function () {
        closeAllMenus();
        spawnShellWindow();
      });
    }

    if (dom.taskbarOpenAppManager) {
      dom.taskbarOpenAppManager.addEventListener('click', function () {
        closeAllMenus();
        openAppManagerWindow(dom.taskbarShellBtn);
      });
    }

    const isOpaqueOrigin = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
    const trustedOrigin = isOpaqueOrigin ? '*' : window.location.origin;

    window.addEventListener('message', function (e) {
      const data = e && e.data;
      if (!data) return;

      if (data.type === 'carnsi:external-telemetry') {
        handleExternalTelemetryMessage(e);
        return;
      }

      if (data.type === 'carnsi:installed-app-unload') {
        const token = typeof data.sessionToken === 'string' ? data.sessionToken : '';
        if (!token) return;
        const sourceDetached = e.source == null;
        if (
          dom.runnerIframe &&
          (dom.runnerIframe.contentWindow === e.source || sourceDetached) &&
          runnerSessionHolder.session &&
          runnerSessionHolder.session.token === token
        ) {
          unmountApp();
          return;
        }
        let installedWin = null;
        openAppWindows.forEach(function (win) {
          if (
            win.iframe &&
            (win.iframe.contentWindow === e.source || sourceDetached) &&
            win.sessionHolder &&
            win.sessionHolder.session &&
            win.sessionHolder.session.token === token
          ) {
            installedWin = win;
          }
        });
        if (
          installedWin &&
          isInstalledApp(installedWin.app) &&
          typeof installedWin.closeWindow === 'function'
        ) {
          installedWin.closeWindow();
        }
        return;
      }

      if (!isOpaqueOrigin && e.origin !== window.location.origin) return;

      let sourceWin = null;
      openAppWindows.forEach(function (win) {
        if (win.iframe && win.iframe.contentWindow === e.source) {
          sourceWin = win;
        }
      });

      if (data.type === 'carnsi:achievement-event') {
        let senderApp = sourceWin && sourceWin.app ? sourceWin.app : null;
        if (!senderApp && typeof externalAppWindows !== 'undefined') {
          externalAppWindows.forEach(function (extEntry) {
            if (extEntry && extEntry.win === e.source) {
              senderApp = { slug: extEntry.slug };
            }
          });
        }
        if (!senderApp || isInstalledApp(senderApp)) return;
        const claimedApp = typeof data.app === 'string' ? data.app.trim() : '';
        if (!claimedApp || (senderApp.slug && senderApp.slug !== claimedApp)) return;
        handleAchievementEventMessage(e);
        return;
      }

      if (!sourceWin) return;

      if (data.type === 'carnsi:ri-capabilities' && window.RCRiBridge) {
        const capSlug = (sourceWin.app && sourceWin.app.slug) || '';
        if (capSlug && Array.isArray(data.capabilities)) {
          window.RCRiBridge.registerCapabilities(capSlug, data.capabilities);
        }
        return;
      }

      if (data.type === 'carnsi:ri-result' && window.RCRiBridge) {
        const riResSlug = (sourceWin.app && sourceWin.app.slug) || '';
        window.RCRiBridge.handleAppResult(data, riResSlug);
        return;
      }

      if (data.type === 'carnsi:ri-app-event' && window.RCRiBridge && typeof window.RCRiBridge.emitShellEvent === 'function') {
        const evSlug = (sourceWin.app && sourceWin.app.slug) || '';
        if (evSlug && typeof data.name === 'string' && data.name.trim()) {
          window.RCRiBridge.emitShellEvent('app:event', { slug: evSlug, name: data.name.trim().slice(0, 48), data: data.data });
        }
        return;
      }

      if (data.type === 'carnsi:npc-studio-open-request') {
        openNpcStudioApp(typeof data.npcId === 'string' ? data.npcId : '');
        return;
      }

      if (data.type === 'carnsi:npc-studio-preview') {
        window.dispatchEvent(new CustomEvent('carnsi:npc-studio-preview', { detail: data.detail || {} }));
        return;
      }

      if (data.type === 'carnsi:ai-ready' && window.CarnSiHubAI) {
        const aiSlug = (sourceWin.app && sourceWin.app.slug) || data.slug || '';
        if (aiSlug) {
          window.CarnSiHubAI.handleAppReady(aiSlug, data);
        }
        return;
      }

      if (data.type === 'carnsi:ai-result' && window.CarnSiHubAI) {
        const aiResSlug = (sourceWin.app && sourceWin.app.slug) || '';
        window.CarnSiHubAI.handleAppResult(data, aiResSlug);
        return;
      }

      const isVmWin =
        typeof sourceWin.windowKey === 'string' &&
        (sourceWin.windowKey.indexOf('vm:') === 0 || sourceWin.windowKey.indexOf('linux-vm-') === 0);
      const isShellWin = Boolean(sourceWin.isShell === true);

      if (data.type === 'carnsi-vm-saved' && data.vmId) {
        if (sourceWin.windowKey !== 'vm:' + data.vmId) return;
        const resolver = pendingVmStops.get(data.vmId);
        if (resolver) {
          resolver(data.stateBytes);
        }
        return;
      }

      if (data.type === 'carnsi-vm-exit') {
        if (!isVmWin) return;
        if (typeof sourceWin.closeWindow === 'function') {
          sourceWin.closeWindow();
        }
        return;
      }

      if (data.type === 'carnsi-shell-output-reply' && data.reqId) {
        if (!isShellWin) return;
        const resolver = pendingShellOutputRequests.get(data.reqId);
        if (resolver) {
          pendingShellOutputRequests.delete(data.reqId);
          resolver({
            ok: true,
            cwd: typeof data.cwd === 'string' ? data.cwd : '/',
            command: typeof data.command === 'string' ? data.command : null,
            lines: Array.isArray(data.lines) ? data.lines : []
          });
        }
        return;
      }

      if (data.type !== 'carnsi-shell-action' || !isShellWin) return;

      switch (data.action) {
        case 'get-user':
          if (e.source && typeof e.source.postMessage === 'function') {
            e.source.postMessage(
              { type: 'carnsi-shell-reply', reqId: data.reqId, ok: true, lines: [getCurrentShellUsername()] },
              trustedOrigin
            );
          }
          break;
        case 'code':
          openCodeWindow(data.path, data.content);
          break;
        case 'preview':
          openPreviewWindow(data.path);
          break;
        case 'vm':
          spawnLinuxVmWindow();
          break;
        case 'app-cmd':
          handleAppCommand(data.subcmd, data.args)
            .then(function (res) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  { type: 'carnsi-shell-reply', reqId: data.reqId, ok: res.ok, lines: res.lines },
                  trustedOrigin
                );
              }
            })
            .catch(function (err) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  {
                    type: 'carnsi-shell-reply',
                    reqId: data.reqId,
                    ok: false,
                    lines: [err && err.message ? err.message : String(err)]
                  },
                  trustedOrigin
                );
              }
            });
          break;
        case 'style-cmd':
          handleStyleCommand(data.subcmd, data.args)
            .then(function (res) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  { type: 'carnsi-shell-reply', reqId: data.reqId, ok: res.ok, lines: res.lines },
                  trustedOrigin
                );
              }
            })
            .catch(function (err) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  {
                    type: 'carnsi-shell-reply',
                    reqId: data.reqId,
                    ok: false,
                    lines: [err && err.message ? err.message : String(err)]
                  },
                  trustedOrigin
                );
              }
            });
          break;
        case 'vm-cmd':
          handleVmCommand(data.subcmd, data.args)
            .then(function (res) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  { type: 'carnsi-shell-reply', reqId: data.reqId, ok: res.ok, lines: res.lines },
                  trustedOrigin
                );
              }
            })
            .catch(function (err) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  {
                    type: 'carnsi-shell-reply',
                    reqId: data.reqId,
                    ok: false,
                    lines: [err && err.message ? err.message : String(err)]
                  },
                  trustedOrigin
                );
              }
            });
          break;
        case 'manager-cmd':
          handleShellManagerCommand(data.subcmd, data.args, sourceWin)
            .then(function (res) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  { type: 'carnsi-shell-reply', reqId: data.reqId, ok: res.ok, lines: res.lines },
                  trustedOrigin
                );
              }
            })
            .catch(function (err) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  {
                    type: 'carnsi-shell-reply',
                    reqId: data.reqId,
                    ok: false,
                    lines: [err && err.message ? err.message : String(err)]
                  },
                  trustedOrigin
                );
              }
            });
          break;
        case 'title':
          if (typeof sourceWin.setTitle === 'function' && typeof data.title === 'string') {
            sourceWin.setTitle(data.title);
          }
          break;
        case 'task-cmd':
          handleTaskCommand(data.subcmd, data.args)
            .then(function (res) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  { type: 'carnsi-shell-reply', reqId: data.reqId, ok: res.ok, lines: res.lines },
                  trustedOrigin
                );
              }
            })
            .catch(function (err) {
              if (e.source && typeof e.source.postMessage === 'function') {
                e.source.postMessage(
                  {
                    type: 'carnsi-shell-reply',
                    reqId: data.reqId,
                    ok: false,
                    lines: [err && err.message ? err.message : String(err)]
                  },
                  trustedOrigin
                );
              }
            });
          break;
        case 'shutdown':
          if (data.mode === 'restart') {
            window.location.reload();
          } else if (data.mode === 'shutdown') {
            Array.from(openAppWindows.values()).forEach(function (win) {
              if (win && typeof win.closeWindow === 'function') win.closeWindow();
            });
          } else if (typeof sourceWin.closeWindow === 'function') {
            sourceWin.closeWindow();
          }
          break;
        case 'exit':
          if (typeof sourceWin.closeWindow === 'function') {
            sourceWin.closeWindow();
          }
          break;
        default:
          break;
      }
    });

    if (dom.taskbarWinApps) {
      dom.taskbarWinApps.addEventListener('click', function () {
        const isMinimized = Boolean(dom.winFrame && dom.winFrame.classList.contains('is-minimized'));
        if (isMinimized) {
          if (dom.palettePanel && !dom.palettePanel.hidden) setPaletteOpen(false);
          setMainMinimized(false);
          return;
        }
        if (dom.palettePanel && !dom.palettePanel.hidden) {
          setPaletteOpen(false);
          focusWindow('apps');
          return;
        }
        if (activeWindowKey !== 'apps') {
          focusWindow('apps');
          return;
        }
        setMainMinimized(true);
      });
    }

    if (dom.taskbarWinPalette) {
      dom.taskbarWinPalette.addEventListener('click', function () {
        if (dom.palettePanel && dom.palettePanel.hidden) {
          setPaletteOpen(true);
        } else if (dom.closePaletteBtn) {
          dom.closePaletteBtn.focus();
        }
      });
    }

    if (dom.mobileSettingsBtn && dom.mobileSettingsMenu) {
      dom.mobileSettingsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const wasOpen = !dom.mobileSettingsMenu.hidden;
        closeAllMenus();
        if (!wasOpen) {
          dom.mobileSettingsMenu.hidden = false;
          dom.mobileSettingsBtn.setAttribute('aria-expanded', 'true');
        }
      });

      dom.mobileSettingsMenu.addEventListener('click', function (e) {
        const actionBtn = e.target.closest('[data-action]');
        if (actionBtn) {
          const action = actionBtn.getAttribute('data-action');
          closeAllMenus();
          handleMenuAction(action, 'mobile');
        }
      });
    }

    dom.winMaximize.addEventListener('click', function () {
      focusWindow('apps');
      animateWindowMaximizeFlip(
        dom.winFrame,
        function () {
          const maximized = dom.stage.classList.toggle('is-maximized');
          dom.winMaximize.setAttribute('aria-pressed', String(maximized));
          if (mainWinCtrl) mainWinCtrl.onMaximizeToggle(maximized);
        },
        function () { return cancelMaximizeAnim; },
        function (fn) { cancelMaximizeAnim = fn; },
        function () {
          schedulePendingPreviewsAfterPaint();
          requestAnimationFrame(updateAllPreviewScales);
        }
      );
    });

    if (dom.mainTitlebar) {
      dom.mainTitlebar.addEventListener('dblclick', function (e) {
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        if (!dom.winFrame || !dom.stage) return;
        focusWindow('apps');
        animateWindowMaximizeFlip(
          dom.winFrame,
          function () {
            const rect = getAvailableFreeSpaceRect(dom.winFrame);
            if (rect.isFullWorkspace) {
              dom.stage.classList.add('is-maximized');
              dom.winMaximize.setAttribute('aria-pressed', 'true');
              if (mainWinCtrl) mainWinCtrl.onMaximizeToggle(true);
            } else {
              dom.stage.classList.remove('is-maximized');
              dom.winMaximize.setAttribute('aria-pressed', 'false');
              dom.winFrame.classList.add('is-floating', 'is-resized');
              dom.winFrame.style.left = rect.left + 'px';
              dom.winFrame.style.top = rect.top + 'px';
              dom.winFrame.style.width = rect.width + 'px';
              dom.winFrame.style.height = rect.height + 'px';
            }
          },
          function () { return cancelMaximizeAnim; },
          function (fn) { cancelMaximizeAnim = fn; },
          function () {
            schedulePendingPreviewsAfterPaint();
            requestAnimationFrame(updateAllPreviewScales);
          }
        );
      });
    }

    initAppGridTitleLinks();

    // Menu bar triggers
    document.querySelectorAll('.menu-trigger').forEach(function (trigger) {
      trigger.addEventListener('click', function (e) {
        e.stopPropagation();
        const name = trigger.getAttribute('data-menu');
        const panel = document.getElementById('menu-' + name);
        const wasOpen = panel && !panel.hidden;
        closeAllMenus();
        if (panel && !wasOpen) {
          panel.hidden = false;
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.menu-item-wrap, .toolbar-menu-wrap, .taskbar-start-wrap, .mobile-dock-settings-wrap')) {
        closeAllMenus();
      }
    });

    window.addEventListener('blur', closeAllMenus);

    // Menu actions & submenu behavior
    document.querySelectorAll('.menu-submenu-wrap').forEach(function (wrap) {
      if (wrap.id === 'left-apps-launcher') return;
      const subTrigger = wrap.querySelector('.menu-submenu-trigger');
      const subMenu = wrap.querySelector('.menu-submenu');
      if (!subTrigger || !subMenu) return;

      const setSubOpen = function (isOpen) {
        subMenu.hidden = !isOpen;
        subTrigger.setAttribute('aria-expanded', String(isOpen));
      };

      wrap.addEventListener('mouseenter', function () {
        if (wrap.hidden) return;
        setSubOpen(true);
      });
      wrap.addEventListener('mouseleave', function () {
        setSubOpen(false);
      });
      subTrigger.addEventListener('click', function (e) {
        e.stopPropagation();
        if (wrap.hidden) return;
        setSubOpen(subMenu.hidden);
      });
    });

    document.querySelector('.retro-menubar').addEventListener('click', function (e) {
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        const action = actionBtn.getAttribute('data-action');
        closeAllMenus();
        handleMenuAction(action);
      }
    });

    dom.closeAboutBtn.addEventListener('click', function () {
      setAboutOpen(false);
    });

    dom.aboutPanel.addEventListener('click', function (e) {
      if (e.target === dom.aboutPanel) {
        setAboutOpen(false);
      }
    });

    if (dom.closePaletteBtn && dom.palettePanel) {
      dom.closePaletteBtn.addEventListener('click', function () {
        setPaletteOpen(false);
      });
      dom.palettePanel.addEventListener('click', function (e) {
        if (e.target === dom.palettePanel) {
          setPaletteOpen(false);
        }
      });
    }

    document.querySelectorAll('.palette-color-input[data-palette-var]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        if (paletteTarget === 'mobile') {
          applyMobilePalette(getActivePalette(), true, activeMobileStyle);
        } else {
          applyPalette(getActivePalette(), true, activeAppStyle);
        }
      });
    });

    const palettePresetsEl = document.querySelector('.palette-presets');
    if (palettePresetsEl) {
      palettePresetsEl.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-palette-preset]');
        if (!btn) return;
        const presetKey = btn.getAttribute('data-palette-preset');
        const preset = getStylePalette(presetKey);
        if (preset) {
          if (paletteTarget === 'mobile') {
            applyMobilePalette(preset, true, presetKey);
          } else {
            applyPalette(preset, true, presetKey);
          }
        }
      });
    }

    if (dom.paletteResetBtn) {
      dom.paletteResetBtn.addEventListener('click', function () {
        if (paletteTarget === 'mobile') {
          resetMobilePalette();
        } else {
          resetPalette();
        }
      });
    }

    // Filter & sort controls
    dom.filterInput.addEventListener('input', function () {
      state.filterText = dom.filterInput.value;
      renderTable();
      renderSteppedTelemetryChart();
    });

    if (dom.appSortBtn && dom.appSortMenu) {
      dom.appSortBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const wasOpen = !dom.appSortMenu.hidden;
        closeAllMenus();
        if (!wasOpen) {
          dom.appSortMenu.hidden = false;
          dom.appSortBtn.setAttribute('aria-expanded', 'true');
        }
      });

      dom.appSortMenu.addEventListener('click', function (e) {
        const keyBtn = e.target.closest('[data-sort-key]');
        if (keyBtn) {
          state.sortKey = keyBtn.getAttribute('data-sort-key') || 'name';
          closeAllMenus();
          renderTable();
          renderSteppedTelemetryChart();
          renderDesktopAppIcons();
          return;
        }
        const dirBtn = e.target.closest('[data-sort-dir]');
        if (dirBtn) {
          state.sortDir = dirBtn.getAttribute('data-sort-dir') === 'desc' ? 'desc' : 'asc';
          closeAllMenus();
          renderTable();
          renderSteppedTelemetryChart();
          renderDesktopAppIcons();
        }
      });
    }

    dom.rescanBtn.addEventListener('click', function () {
      scanApplications(true);
    });

    // Single toolbar Actions menu for selected application
    if (dom.appActionsBtn && dom.appActionsMenu) {
      dom.appActionsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (dom.appActionsBtn.disabled) return;
        const wasOpen = !dom.appActionsMenu.hidden;
        closeAllMenus();
        if (!wasOpen) {
          dom.appActionsMenu.hidden = false;
          dom.appActionsBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (dom.actionLoadHere) {
      dom.actionLoadHere.addEventListener('click', function () {
        closeAllMenus();
        if (state.selectedSlug) {
          openAppWindow(state.selectedSlug);
        }
      });
    }

    if (dom.actionOpenTab) {
      dom.actionOpenTab.addEventListener('click', function (e) {
        if (state.selectedSlug) {
          const app = state.apps.find(function (a) { return a.slug === state.selectedSlug; });
          if (app && !isInstalledApp(app)) {
            e.preventDefault();
            closeAllMenus();
            openAppInNewWindow(app);
            return;
          }
        }
        closeAllMenus();
      });
    }

    if (dom.runnerOpenTab) {
      dom.runnerOpenTab.addEventListener('click', function (e) {
        if (state.mountedSlug) {
          const app = state.apps.find(function (a) { return a.slug === state.mountedSlug; });
          if (app && !isInstalledApp(app)) {
            e.preventDefault();
            openAppInNewWindow(app);
          }
        }
      });
    }

    if (dom.actionOpenGit) {
      dom.actionOpenGit.addEventListener('click', function () {
        closeAllMenus();
      });
    }

    // Card selection, tag filter & double-click / keyboard mount
    dom.appsGrid.addEventListener('click', function (e) {
      const tagBtn = e.target.closest('[data-filter-tag]');
      if (tagBtn) {
        e.stopPropagation();
        const clickedTag = tagBtn.getAttribute('data-filter-tag') || '';
        const isSame = state.filterText.trim().toLowerCase() === clickedTag.toLowerCase();
        state.filterText = isSame ? '' : clickedTag;
        if (dom.filterInput) {
          dom.filterInput.value = state.filterText;
        }
        renderTable();
        renderSteppedTelemetryChart();
        return;
      }

      // Let direct anchor clicks navigate normally (and track app opens)
      const directLink = e.target.closest('a');
      if (directLink) {
        if (directLink.classList.contains('app-title-link')) {
          const linkCard = directLink.closest('.app-card[data-slug]');
          if (linkCard) {
            recordAppUse(linkCard.getAttribute('data-slug'));
            renderTable();
            renderInspector();
          }
        }
        return;
      }

      const card = e.target.closest('.app-card[data-slug]');
      if (!card) return;

      state.selectedSlug = card.getAttribute('data-slug');
      renderTable();
      renderInspector();
      renderSteppedTelemetryChart();
    });

    dom.appsGrid.addEventListener('dblclick', function (e) {
      if (e.target.closest('a, button')) return;
      const card = e.target.closest('.app-card[data-slug]');
      if (!card) return;
      openAppWindow(card.getAttribute('data-slug'));
    });

    dom.appsGrid.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('a, button')) return;
      const card = e.target.closest('.app-card[data-slug]');
      if (!card) return;
      e.preventDefault();
      const slug = card.getAttribute('data-slug');
      state.selectedSlug = slug;
      renderTable();
      renderInspector();
      renderSteppedTelemetryChart();
      if (e.key === 'Enter' && slug) {
        e.stopPropagation();
        openAppWindow(slug);
      }
    });

    // Runner bar buttons
    dom.runnerReload.addEventListener('click', function () {
      if (state.mountedSlug) {
        const app = state.apps.find(function (a) { return a.slug === state.mountedSlug; });
        if (app) {
          mountIframeForApp(dom.runnerIframe, app, runnerSessionHolder);
        }
        addLog('Reloaded embedded viewport: ' + state.mountedSlug);
      }
    });

    dom.runnerHeight.addEventListener('click', function () {
      const isTall = dom.runnerSection.classList.toggle('is-tall');
      dom.runnerHeight.setAttribute('aria-pressed', String(isTall));
      dom.runnerHeight.textContent = isTall ? 'Standard Height' : 'Expand Height';
    });

    dom.runnerClose.addEventListener('click', unmountApp);

    // Copy buttons for LOG and Application Configuration
    if (dom.copyLogBtn) {
      dom.copyLogBtn.addEventListener('click', function () {
        const text = dom.discoveryLog ? dom.discoveryLog.textContent : '';
        if (!text) return;
        copyTextToClipboard(text, dom.copyLogBtn);
      });
    }

    if (dom.copyTelemetryBtn) {
      dom.copyTelemetryBtn.addEventListener('click', function () {
        const stats = getTelemetryStats();
        copyTextToClipboard(JSON.stringify(stats, null, 2), dom.copyTelemetryBtn);
      });
    }

    if (dom.copyConfigBtn) {
      dom.copyConfigBtn.addEventListener('click', function () {
        const config = getSelectedAppConfig();
        if (!config) return;
        copyTextToClipboard(JSON.stringify(config, null, 2), dom.copyConfigBtn);
      });
    }

    if (dom.copyClientBtn) {
      dom.copyClientBtn.addEventListener('click', function () {
        copyTextToClipboard(JSON.stringify(getClientInfoPayload(), null, 2), dom.copyClientBtn);
      });
    }

    let lastIsMobileViewport = isMobileViewport();
    window.addEventListener('resize', function () {
      const nowMobile = isMobileViewport();
      if (nowMobile !== lastIsMobileViewport) {
        lastIsMobileViewport = nowMobile;
        if (activeMarketplaceCtrl && typeof activeMarketplaceCtrl.refresh === 'function') {
          activeMarketplaceCtrl.refresh();
        }
      }
      updateAllPreviewScales();
      renderClientBrowserInfo();
      updateTaskbarCompaction();
      openAppWindows.forEach(function (winRecord) {
        if (!winRecord || !winRecord.isMobileView || winRecord.isMinimized || !winRecord.frame) return;
        const cur = winRecord.frame.getBoundingClientRect();
        const mobileRect = getMobileWindowRect(cur.left + cur.width / 2, cur.top + cur.height / 2);
        winRecord.frame.style.left = mobileRect.left + 'px';
        winRecord.frame.style.top = mobileRect.top + 'px';
        winRecord.frame.style.width = mobileRect.width + 'px';
        winRecord.frame.style.height = mobileRect.height + 'px';
      });
      if (mainMobilePager) {
        mainMobilePager.fit();
      } else {
        fitMobileAppGrid(dom.mobileAppsGrid, dom.mobileAppsGrid);
      }
    });
    if (typeof ResizeObserver === 'function' && dom.taskbarWindows) {
      new ResizeObserver(updateTaskbarCompaction).observe(dom.taskbarWindows);
    }
    if (typeof ResizeObserver === 'function' && dom.mobileAppsGrid) {
      new ResizeObserver(function () {
        if (mainMobilePager) {
          mainMobilePager.fit();
        } else {
          fitMobileAppGrid(dom.mobileAppsGrid, dom.mobileAppsGrid);
        }
      }).observe(dom.mobileAppsGrid);
    }
    window.addEventListener('online', renderClientBrowserInfo);
    window.addEventListener('offline', renderClientBrowserInfo);

    if (dom.toggleIpBtn) {
      dom.toggleIpBtn.addEventListener('click', function () {
        const nextRevealed = !state.clientIpRevealed;
        if (nextRevealed && !state.clientIp) {
          state.clientIpRevealed = true;
          fetchClientIp();
        } else {
          state.clientIpRevealed = nextRevealed;
          renderClientIp();
        }
      });
    }

    const getTaskbarWindowKeys = function () {
      if (!dom.taskbarWindows) return [];
      const keys = [];
      dom.taskbarWindows.querySelectorAll('.taskbar-win-btn').forEach(function (btn) {
        if (btn.hidden) return;
        if (btn === dom.taskbarWinApps) {
          keys.push('apps');
        } else if (btn === dom.taskbarWinPalette) {
          keys.push('palette');
        } else {
          const key = btn.getAttribute('data-win-key');
          if (key) keys.push(key);
        }
      });
      return keys;
    };

    const activateTaskbarWindow = function (key) {
      closeAllMenus();
      if (key === 'palette') {
        setPaletteOpen(true);
        return;
      }
      if (dom.palettePanel && !dom.palettePanel.hidden) {
        setPaletteOpen(false);
      }
      if (key === 'apps') {
        const isMin = Boolean(dom.winFrame && dom.winFrame.classList.contains('is-minimized'));
        if (isMin) {
          setMainMinimized(false);
        } else {
          focusWindow('apps');
        }
        return;
      }
      const win = openAppWindows.get(key);
      if (!win) return;
      if (win.isMinimized) {
        win.setMinimized(false);
      } else {
        focusWindow(key);
      }
    };

    const isGlobalSearchOpen = function () {
      if (window.RCGlobalSearch && typeof window.RCGlobalSearch.isOpen === 'function') {
        if (window.RCGlobalSearch.isOpen()) return true;
      }
      const overlay = document.getElementById('rc-global-search-overlay');
      return Boolean(overlay && !overlay.hidden);
    };

    const openTaskbarShellMenu = function () {
      if (!dom.taskbarShellMenu || !dom.taskbarShellBtn) return;
      if (isGlobalSearchOpen()) return;
      closeAllMenus();
      dom.taskbarShellMenu.hidden = false;
      dom.taskbarShellBtn.setAttribute('aria-expanded', 'true');
      const focusTarget = (dom.leftAppsGroups && dom.leftAppsGroups.querySelector('.left-apps-group-btn')) || dom.taskbarShellBtn;
      if (focusTarget && typeof focusTarget.focus === 'function') {
        focusTarget.focus();
      }
    };

    const isMacPlatform = /Mac|iPhone|iPad|iPod/i.test(
      (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''
    );
    // Mac: Command key. Everything else (Windows/Linux): Alt key.
    const isMetaKeyEvent = function (e) {
      if (isMacPlatform) {
        return (
          e.key === 'Meta' ||
          e.key === 'OS' ||
          e.code === 'MetaLeft' ||
          e.code === 'MetaRight' ||
          e.code === 'OSLeft' ||
          e.code === 'OSRight'
        );
      }
      return e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight';
    };
    const isShellModifierHeld = function (e) {
      return isMacPlatform
        ? e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
        : e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
    };

    window.addEventListener('blur', cancelMetaShellTimer);
    document.addEventListener('pointerdown', cancelMetaShellTimer);
    window.addEventListener('keyup', function (e) {
      if (isMetaKeyEvent(e)) cancelMetaShellTimer();
    }, true);
    window.addEventListener('keydown', function (e) {
      if (!isMetaKeyEvent(e)) {
        cancelMetaShellTimer();
      }
      if (
        (e.metaKey || e.altKey) &&
        !e.ctrlKey &&
        !e.shiftKey &&
        (e.code === 'KeyS' || String(e.key || '').toLowerCase() === 's' || String(e.key || '').toLowerCase() === 'ß')
      ) {
        cancelMetaShellTimer();
        closeAllMenus();
      }
    }, true);

    // Keyboard shortcuts: "Cmd" on Mac / "Alt" elsewhere (alone for 0.33s) toggles Shell menu, "Cmd+R" / "Alt+R" opens Shell, "Ctrl+R" force refreshes all apps, "Ctrl/Cmd+A" selects all desktop icons, "Tab" cycles taskbar windows / shell menu, "Enter" opens selected desktop objects, "/" focuses filter, "Escape" closes menus and modals
    document.addEventListener('keydown', function (e) {
      if (isMetaKeyEvent(e)) {
        if (!isMacPlatform) e.preventDefault();
        if (isGlobalSearchOpen()) {
          cancelMetaShellTimer();
          return;
        }
        if (!e.repeat && !e.ctrlKey && !e.shiftKey && (isMacPlatform ? !e.altKey : !e.metaKey)) {
          const isMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
          if (!isMobile) {
            const shouldClose = Boolean(dom.taskbarShellMenu && !dom.taskbarShellMenu.hidden);
            cancelMetaShellTimer();
            metaShellTimer = window.setTimeout(function () {
              metaShellTimer = null;
              const stillMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
              if (!stillMobile && !isGlobalSearchOpen()) {
                if (shouldClose) {
                  closeAllMenus();
                } else {
                  openTaskbarShellMenu();
                }
              }
            }, 330);
          }
        }
        return;
      }

      cancelMetaShellTimer();
      if (
        !isMacPlatform &&
        isShellModifierHeld(e) &&
        (e.code === 'KeyR' || String(e.key || '').toLowerCase() === 'r')
      ) {
        e.preventDefault();
        closeAllMenus();
        spawnShellWindow();
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        String(e.key || '').toLowerCase() === 'a'
      ) {
        const isMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
        const activeEl = document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName : '';
        const isTypingField =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(activeEl && activeEl.isContentEditable);
        const modalOpen =
          (dom.aboutPanel && !dom.aboutPanel.hidden) ||
          (dom.palettePanel && !dom.palettePanel.hidden);
        const hasOpenMenu = Boolean(
          (dom.taskbarShellMenu && !dom.taskbarShellMenu.hidden) ||
          document.querySelector('.menu-dropdown:not([hidden])')
        );

        if (!isMobile && !isTypingField && !modalOpen && !hasOpenMenu) {
          if (e.defaultPrevented) return;
          if (activeWindowKey === 'files') {
            const filesWin = openAppWindows.get('files');
            if (filesWin && !filesWin.isMinimized && typeof filesWin.selectAll === 'function') {
              e.preventDefault();
              filesWin.selectAll();
              return;
            }
          }
          e.preventDefault();
          const ids = getDesktopIcons().map(function (icon) { return icon.id; });
          setDesktopSelection(ids);
          return;
        }
      }

      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.defaultPrevented &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        dom.taskbarShellMenu &&
        !dom.taskbarShellMenu.hidden
      ) {
        const items = Array.from(
          dom.taskbarShellMenu.querySelectorAll(
            '[role="menuitem"]:not([hidden]):not([disabled]), .menu-action:not([hidden]):not([disabled])'
          )
        ).filter(function (el) {
          if (el.closest('[role="menu"]') !== dom.taskbarShellMenu) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        if (items.length > 0) {
          e.preventDefault();
          const currentIdx = items.indexOf(document.activeElement);
          let nextIdx = currentIdx;
          if (currentIdx < 0) {
            nextIdx = (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? items.length - 1 : 0;
          } else if (e.key === 'ArrowRight') {
            nextIdx = (currentIdx + 1) % items.length;
          } else if (e.key === 'ArrowLeft') {
            nextIdx = (currentIdx - 1 + items.length) % items.length;
          } else {
            nextIdx = findSpatialNeighborIndex(items, currentIdx, e.key);
            if (nextIdx === currentIdx && items.length > 1) {
              const curRect = items[currentIdx].getBoundingClientRect();
              const curCx = curRect.left + curRect.width / 2;
              const goingDown = e.key === 'ArrowDown';
              let targetRowY = goingDown ? Infinity : -Infinity;
              for (let i = 0; i < items.length; i++) {
                const r = items[i].getBoundingClientRect();
                const cy = r.top + r.height / 2;
                if (goingDown ? cy < targetRowY : cy > targetRowY) {
                  targetRowY = cy;
                }
              }
              let bestDist = Infinity;
              for (let i = 0; i < items.length; i++) {
                const r = items[i].getBoundingClientRect();
                const cy = r.top + r.height / 2;
                if (Math.abs(cy - targetRowY) <= 8) {
                  const dist = Math.abs((r.left + r.width / 2) - curCx);
                  if (dist < bestDist) {
                    bestDist = dist;
                    nextIdx = i;
                  }
                }
              }
            }
          }
          items[nextIdx].focus({ preventScroll: true });
          return;
        }
      }

      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        selectedDesktopIcons.size > 0
      ) {
        const isMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
        const activeEl = document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName : '';
        const isTypingField =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(activeEl && activeEl.isContentEditable);
        const insideWin = Boolean(activeEl && activeEl.closest && activeEl.closest('.retro-win-frame:not(.is-closed)'));
        const modalOpen =
          (dom.aboutPanel && !dom.aboutPanel.hidden) ||
          (dom.palettePanel && !dom.palettePanel.hidden);
        const hasOpenMenu = Boolean(
          (dom.taskbarShellMenu && !dom.taskbarShellMenu.hidden) ||
          document.querySelector('.menu-dropdown:not([hidden])')
        );

        if (!isMobile && !isTypingField && !insideWin && !modalOpen && !hasOpenMenu && !e.defaultPrevented) {
          const icons = getDesktopIcons().filter(function (el) {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          if (icons.length > 0) {
            let idx = icons.indexOf(activeEl && activeEl.closest ? activeEl.closest('.desktop-icon') : null);
            if (idx < 0) {
              idx = icons.findIndex(function (el) { return selectedDesktopIcons.has(el.id); });
            }
            if (idx >= 0) {
              e.preventDefault();
              const nextEl = icons[findSpatialNeighborIndex(icons, idx, e.key)];
              if (nextEl && nextEl.id) {
                setDesktopSelection([nextEl.id]);
                nextEl.focus({ preventScroll: true });
              }
              return;
            }
          }
        }
      }

      if (
        e.key === 'Enter' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        selectedDesktopIcons.size > 0
      ) {
        const isMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
        const activeEl = document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName : '';
        const isTypingField =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(activeEl && activeEl.isContentEditable);
        const insideWin = Boolean(activeEl && activeEl.closest && activeEl.closest('.retro-win-frame:not(.is-closed)'));
        const modalOpen =
          (dom.aboutPanel && !dom.aboutPanel.hidden) ||
          (dom.palettePanel && !dom.palettePanel.hidden);
        const hasOpenMenu = Boolean(
          (dom.taskbarShellMenu && !dom.taskbarShellMenu.hidden) ||
          document.querySelector('.menu-dropdown:not([hidden])')
        );

        if (!isMobile && !isTypingField && !insideWin && !modalOpen && !hasOpenMenu && !e.defaultPrevented) {
          e.preventDefault();
          openSelectedDesktopIcons();
          return;
        }
      }

      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const isMobile = window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
        const activeEl = document.activeElement;
        const tag = activeEl && activeEl.tagName ? activeEl.tagName : '';
        const isTypingField =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          Boolean(activeEl && activeEl.isContentEditable);
        const inDialog = Boolean(
          activeEl &&
          activeEl.closest &&
          activeEl.closest('[role="dialog"], .settings-modal, .rc-auth-overlay, .rc-boot-overlay, .bg-modal')
        );
        const anyModalOpen = Boolean(
          (dom.aboutPanel && !dom.aboutPanel.hidden) ||
          (dom.palettePanel && !dom.palettePanel.hidden) ||
          document.querySelector('[role="dialog"]:not([hidden]), .settings-modal:not([hidden]), .rc-auth-overlay')
        );

        if (isMobile || anyModalOpen || inDialog || isTypingField) {
          return;
        }

        e.preventDefault();
        const keys = getTaskbarWindowKeys();
        if (keys.length === 0) {
          openTaskbarShellMenu();
          return;
        }

        const shellOpen = Boolean(dom.taskbarShellMenu && !dom.taskbarShellMenu.hidden);
        const paletteOpen = Boolean(dom.palettePanel && !dom.palettePanel.hidden);
        let currentKey = null;
        if (paletteOpen && keys.indexOf('palette') !== -1) {
          currentKey = 'palette';
        } else if (activeWindowKey && keys.indexOf(activeWindowKey) !== -1) {
          if (activeWindowKey === 'apps') {
            if (!dom.winFrame || !dom.winFrame.classList.contains('is-minimized')) {
              currentKey = 'apps';
            }
          } else {
            const win = openAppWindows.get(activeWindowKey);
            if (win && !win.isMinimized) {
              currentKey = activeWindowKey;
            }
          }
        }

        const idx = currentKey !== null ? keys.indexOf(currentKey) : -1;

        if (!e.shiftKey) {
          if (shellOpen) {
            activateTaskbarWindow(keys[0]);
          } else if (idx >= 0 && idx === keys.length - 1) {
            openTaskbarShellMenu();
          } else {
            activateTaskbarWindow(keys[idx + 1]);
          }
        } else {
          if (shellOpen) {
            activateTaskbarWindow(keys[keys.length - 1]);
          } else if (idx === 0) {
            openTaskbarShellMenu();
          } else {
            activateTaskbarWindow(keys[idx > 0 ? idx - 1 : keys.length - 1]);
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        closeAllMenus();
        if (!dom.aboutPanel.hidden) {
          setAboutOpen(false);
        }
        if (dom.palettePanel && !dom.palettePanel.hidden) {
          setPaletteOpen(false);
        }
      } else if (
        e.key === '/' &&
        dom.aboutPanel.hidden &&
        (!dom.palettePanel || dom.palettePanel.hidden) &&
        dom.winFrame &&
        !dom.winFrame.classList.contains('is-closed') &&
        document.activeElement !== dom.filterInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const activeElSlash = document.activeElement;
        const tagSlash = activeElSlash && activeElSlash.tagName ? activeElSlash.tagName : '';
        const isTypingSlash =
          tagSlash === 'INPUT' ||
          tagSlash === 'TEXTAREA' ||
          tagSlash === 'SELECT' ||
          Boolean(activeElSlash && activeElSlash.isContentEditable);
        if (!isTypingSlash) {
          e.preventDefault();
          dom.filterInput.focus();
          dom.filterInput.select();
        }
      }
    });
  }

  function handleMenuAction(action, source) {
    switch (action) {
      case 'rescan':
        scanApplications(false);
        break;
      case 'rescan-fresh':
        try {
          sessionStorage.removeItem(REPO_CONFIG.cacheKey);
        } catch (_err) {
          // Ignore
        }
        scanApplications(true);
        break;
      case 'open-app-manager':
        openAppManagerWindow(source === 'mobile' ? null : dom.winFrame);
        break;
      case 'open-marketplace':
        openMarketplaceWindow(source === 'mobile' ? null : dom.winFrame);
        break;
      case 'export-json':
        exportJson();
        break;
      case 'export-csv':
        exportCsv();
        break;
      case 'export-db':
        exportDb();
        break;
      case 'export-md':
        exportMd();
        break;
      case 'toggle-about':
        setAboutOpen(dom.aboutPanel.hidden);
        break;
      case 'toggle-palette': {
        openAppManagerWindow(null, 'styles');
        break;
      }
      default:
        break;
    }
  }

  /* --------------------------------------------------------------------------
     Bootstrap
     -------------------------------------------------------------------------- */

  function initAppGridTitleLinks() {
    if (!dom.appsGrid) return;
    dom.appsGrid.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const link = e.target.closest('a.app-title-link[href]');
      if (!link || link.target === '_blank') return;
      const card = link.closest('.app-card[data-slug]');
      const slug = card ? card.getAttribute('data-slug') : null;
      if (!slug) return;
      e.preventDefault();
      openAppWindow(slug);
    });
  }

  /* --------------------------------------------------------------------------
     Client Connection & Browser Telemetry
     -------------------------------------------------------------------------- */

  function parseBrowserName(ua) {
    if (navigator.userAgentData && Array.isArray(navigator.userAgentData.brands)) {
      const meaningful = navigator.userAgentData.brands.find(function (b) {
        return b && b.brand && !/Not[ _-]?A/i.test(b.brand) && b.brand !== 'Chromium';
      }) || navigator.userAgentData.brands.find(function (b) {
        return b && b.brand && !/Not[ _-]?A/i.test(b.brand);
      });
      if (meaningful) {
        return meaningful.brand + (meaningful.version ? ' ' + meaningful.version : '');
      }
    }
    const rules = [
      { name: 'Edge', re: /Edg(?:A|iOS)?\/([\d.]+)/ },
      { name: 'Opera', re: /(?:OPR|Opera)\/([\d.]+)/ },
      { name: 'Firefox', re: /Firefox\/([\d.]+)/ },
      { name: 'Chrome', re: /(?:Chrome|CriOS)\/([\d.]+)/ },
      { name: 'Safari', re: /Version\/([\d.]+).*Safari\// }
    ];
    for (let i = 0; i < rules.length; i++) {
      const m = ua.match(rules[i].re);
      if (m) return rules[i].name + ' ' + m[1];
    }
    return 'Unknown';
  }

  function parseOsName(ua) {
    if (navigator.userAgentData && navigator.userAgentData.platform) {
      const arch = navigator.platform ? ' (' + navigator.platform + ')' : '';
      return navigator.userAgentData.platform + arch;
    }
    if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11';
    if (/Windows NT/i.test(ua)) return 'Windows';
    if (/Android ([\d.]+)/i.test(ua)) return 'Android ' + ua.match(/Android ([\d.]+)/i)[1];
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Mac OS X ([\d_]+)/i.test(ua)) return 'macOS ' + ua.match(/Mac OS X ([\d_]+)/i)[1].replace(/_/g, '.');
    if (/Linux/i.test(ua)) return 'Linux';
    return navigator.platform || 'Unknown';
  }

  function computeClientInfoFields() {
    const ua = navigator.userAgent || '';
    const dpr = window.devicePixelRatio ? '@' + Number(window.devicePixelRatio.toFixed(2)) + 'x' : '';
    const vp = window.innerWidth + 'x' + window.innerHeight;
    const scr = window.screen ? window.screen.width + 'x' + window.screen.height : '--';
    let tz = '';
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (_err) {
      tz = '';
    }
    const lang = navigator.language || '--';
    const parts = [navigator.onLine ? 'Online' : 'Offline'];
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.effectiveType) {
      parts.push(String(conn.effectiveType).toUpperCase());
    }
    if (typeof navigator.hardwareConcurrency === 'number') {
      parts.push(navigator.hardwareConcurrency + ' cores');
    }
    return {
      browser: parseBrowserName(ua),
      platform: parseOsName(ua),
      display: vp + ' (screen ' + scr + (dpr ? ' ' + dpr : '') + ')',
      locale: tz ? lang + ' / ' + tz : lang,
      network: parts.join(' | '),
      userAgent: ua || '--'
    };
  }

  function applyClientIpToButton(btn) {
    if (!btn) return;
    if (!state.clientIpRevealed) {
      btn.textContent = '***.***.***.***';
      btn.setAttribute('aria-pressed', 'false');
      btn.title = 'Click to reveal IP address';
      return;
    }
    btn.setAttribute('aria-pressed', 'true');
    btn.title = 'Click to hide IP address';
    if (state.clientIp) {
      btn.textContent = state.clientIp;
    } else if (state.clientIpError) {
      btn.textContent = 'Unavailable';
    } else {
      btn.textContent = 'Fetching...';
    }
  }

  function renderClientBrowserInfo() {
    const fields = computeClientInfoFields();
    if (dom.clientBrowser) dom.clientBrowser.textContent = fields.browser;
    if (dom.clientPlatform) dom.clientPlatform.textContent = fields.platform;
    if (dom.clientDisplay) dom.clientDisplay.textContent = fields.display;
    if (dom.clientLocale) dom.clientLocale.textContent = fields.locale;
    if (dom.clientNetwork) dom.clientNetwork.textContent = fields.network;
    if (dom.clientUa) dom.clientUa.textContent = fields.userAgent;
    notifyTelemetryListeners();
  }

  function getClientInfoPayload() {
    const fields = computeClientInfoFields();
    const ipText = state.clientIpRevealed
      ? (state.clientIp || (state.clientIpError ? 'Unavailable' : 'Fetching...'))
      : '***.***.***.***';
    return {
      ipAddress: ipText,
      ipRevealed: Boolean(state.clientIpRevealed),
      browser: fields.browser,
      platform: fields.platform,
      display: fields.display,
      locale: fields.locale,
      network: fields.network,
      userAgent: fields.userAgent
    };
  }

  function renderClientIp() {
    applyClientIpToButton(dom.toggleIpBtn);
    const popupIpBtn = document.querySelector('#client-info-popup .ip-reveal-btn');
    if (popupIpBtn) applyClientIpToButton(popupIpBtn);
    notifyTelemetryListeners();
  }

  async function fetchClientIp() {
    const notice =
      'Privacy notice: Looking up your public IP address will connect to external providers (api.ipify.org / api64.ipify.org).\n\n' +
      'Your computer/network information (such as your IP address and standard browser request headers) will be sent to these providers.\n\n' +
      'Continue?';
    if (typeof window.confirm === 'function' && !window.confirm(notice)) {
      state.clientIpRevealed = false;
      state.clientIpError = false;
      renderClientIp();
      return;
    }
    state.clientIpError = false;
    const endpoints = [
      'https://api.ipify.org?format=json',
      'https://api64.ipify.org?format=json'
    ];
    for (let i = 0; i < endpoints.length; i++) {
      try {
        const resp = await fetch(endpoints[i], {
          cache: 'no-store',
          referrerPolicy: 'no-referrer'
        });
        if (!resp.ok) continue;
        const data = await resp.json();
        if (data && typeof data.ip === 'string' && data.ip.trim()) {
          state.clientIp = data.ip.trim();
          state.clientIpError = false;
          renderClientIp();
          return;
        }
      } catch (_err) {
        // Try fallback endpoint
      }
    }
    state.clientIpError = true;
    renderClientIp();
  }

  function initTopScrollGuard() {
    if (window.location.hash) return;

    try {
      window.scrollTo(0, 0);
    } catch (_err) {
      // Ignore
    }

    let guardActive = true;
    let userInteracted = false;
    let guardTimer = null;
    const interactionEvents = ['touchstart', 'touchmove', 'wheel', 'pointerdown', 'keydown'];

    function disengageGuard() {
      if (!guardActive && guardTimer === null) return;
      guardActive = false;
      userInteracted = true;
      if (guardTimer !== null) {
        clearTimeout(guardTimer);
        guardTimer = null;
      }
      window.removeEventListener('scroll', onGuardScroll);
      interactionEvents.forEach(function (evt) {
        window.removeEventListener(evt, disengageGuard, true);
      });
    }

    function onGuardScroll() {
      if (!guardActive || window.location.hash) return;
      if (window.scrollY > 0 || window.scrollX > 0) {
        if (
          document.activeElement &&
          document.activeElement.classList &&
          document.activeElement.classList.contains('app-preview-iframe')
        ) {
          document.activeElement.blur();
        }
        window.scrollTo(0, 0);
      }
    }

    window.addEventListener('scroll', onGuardScroll, { passive: true });
    interactionEvents.forEach(function (evt) {
      window.addEventListener(evt, disengageGuard, { passive: true, capture: true });
    });

    guardTimer = window.setTimeout(disengageGuard, 5000);

    window.addEventListener('pageshow', function () {
      if (window.location.hash) return;
      userInteracted = false;
      window.scrollTo(0, 0);
      requestAnimationFrame(function () {
        if (!userInteracted) {
          window.scrollTo(0, 0);
        }
      });
    });
  }

  const APP_CUSTOM_TITLES_KEY = 'carnsi_app_titles_v1';

  function loadAppCustomTitles() {
    try {
      const raw = localStorage.getItem(APP_CUSTOM_TITLES_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_e) {
      return {};
    }
  }

  function saveAppCustomTitles(map) {
    try {
      localStorage.setItem(APP_CUSTOM_TITLES_KEY, JSON.stringify(map));
    } catch (_e) {
      // Ignore blocked/full localStorage
    }
  }

  function applyAppCustomTitles(apps) {
    const customTitles = loadAppCustomTitles();
    apps.forEach(function (app) {
      if (!app || !app.slug) return;
      if (!app.defaultTitle) {
        app.defaultTitle = app.title;
      }
      const custom = customTitles[app.slug];
      if (typeof custom === 'string' && custom.trim()) {
        app.title = custom.trim();
      } else {
        app.title = app.defaultTitle;
      }
    });
  }

  function renameApp(slug, rawTitle) {
    const app = state.apps.find(function (a) { return a.slug === slug; });
    if (!app) return;
    const trimmed = typeof rawTitle === 'string' ? rawTitle.trim() : '';
    const customTitles = loadAppCustomTitles();
    const prevTitle = app.title;

    if (!trimmed) {
      delete customTitles[slug];
      app.title = app.defaultTitle || app.title;
    } else {
      customTitles[slug] = trimmed;
      app.title = trimmed;
    }
    saveAppCustomTitles(customTitles);

    const openWin = openAppWindows.get(slug);
    if (openWin) {
      if (openWin.frame) {
        const titleEl = openWin.frame.querySelector('.retro-titlebar-title');
        if (titleEl) titleEl.textContent = app.title;
      }
      if (openWin.taskbarBtn) {
        openWin.taskbarBtn.title = app.title;
        openWin.taskbarBtn.setAttribute('aria-label', app.title);
        const labelEl = openWin.taskbarBtn.querySelector('.taskbar-win-label');
        if (labelEl) labelEl.textContent = app.title;
      }
    }
    if (state.mountedSlug === slug && dom.runnerTitle) {
      dom.runnerTitle.textContent = app.title;
    }

    renderAll(false);
    addLog('Renamed "' + prevTitle + '" to "' + app.title + '"');
  }

  const APP_MENU_GROUPS = [
    { key: 'games', name: 'Games', tags: ['game', 'games', 'gaming', 'arcade', 'puzzle', 'entertainment'] },
    { key: 'design-media', name: 'Design & Media', tags: ['design', 'ui', 'ux', 'media', 'graphics', 'art', 'creative', 'audio', 'video', 'image', 'photo'] },
    { key: 'learning', name: 'Learning & Reference', tags: ['reference', 'reading', 'education', 'learning', 'docs', 'documentation', 'study', 'typing'] },
    { key: 'productivity', name: 'Productivity', tags: ['organization', 'productivity', 'calendar', 'tasks', 'notes', 'planning', 'travel', 'finance', 'shopping', 'utility', 'utilities'] },
    { key: 'dev-security', name: 'Developer & Security', tags: ['security', 'privacy', 'developer', 'dev', 'it', 'it support', 'data science', 'data', 'ai', 'network', 'crypto', 'code', 'programming', 'engineering', 'tools'] },
    { key: 'system', name: 'System', tags: ['management', 'system', 'admin'] }
  ];

  const APP_MENU_GROUP_BY_KEY = APP_MENU_GROUPS.reduce(function (acc, group) {
    acc[group.key] = { key: group.key, name: group.name };
    return acc;
  }, {
    installed: { key: 'installed', name: 'Installed' },
    utilities: { key: 'utilities', name: 'Utilities' }
  });

  // Ensures consistent primary group assignment across file:// APP_TAGS and HTTP meta[name="app-tags"].
  const APP_MENU_GROUP_OVERRIDES = {
    'c2pa-verifier': 'dev-security',
    'education': 'learning',
    'password-manager': 'dev-security',
    'rc-typing': 'learning'
  };

  function resolveAppMenuGroup(app) {
    const slug = app && app.slug ? String(app.slug).toLowerCase() : '';
    const overrideKey = slug && APP_MENU_GROUP_OVERRIDES[slug];
    if (overrideKey && APP_MENU_GROUP_BY_KEY[overrideKey]) {
      return APP_MENU_GROUP_BY_KEY[overrideKey];
    }

    const tagSet = new Set();
    if (app && Array.isArray(app.tags)) {
      app.tags.forEach(function (rawTag) {
        const normalized = String(rawTag || '').trim().toLowerCase();
        if (normalized) tagSet.add(normalized);
      });
    }

    for (let i = 0; i < APP_MENU_GROUPS.length; i += 1) {
      const group = APP_MENU_GROUPS[i];
      for (let j = 0; j < group.tags.length; j += 1) {
        if (tagSet.has(group.tags[j])) {
          return { key: group.key, name: group.name };
        }
      }
    }

    if (app && app.source === 'INSTALLED') {
      return APP_MENU_GROUP_BY_KEY.installed;
    }
    return APP_MENU_GROUP_BY_KEY.utilities;
  }

  function getAppGroupings() {
    const groupMap = new Map();
    function addToGroup(key, name, app) {
      if (!groupMap.has(key)) {
        groupMap.set(key, { key: key, name: name, apps: [] });
      }
      groupMap.get(key).apps.push(app);
    }

    // Assign each visible desktop app to one broad primary menu group.
    getUnhiddenApps().forEach(function (app) {
      const target = resolveAppMenuGroup(app);
      addToGroup(target.key, target.name, app);
    });

    // Include built-in management apps (never uninstallable or hideable).
    SYSTEM_MANAGEMENT_APPS.forEach(function (sysApp) {
      addToGroup('system', 'System', sysApp);
    });

    const groups = Array.from(groupMap.values());
    groups.sort(function (a, b) {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    groups.forEach(function (group) {
      group.apps.sort(function (a, b) {
        return String(a.title || a.slug).localeCompare(String(b.title || b.slug), undefined, { sensitivity: 'base' });
      });
    });
    return groups;
  }

  const APP_CATEGORY_SHORT_LABELS = {
    games: 'Games',
    'design-media': 'Media',
    learning: 'Learn',
    productivity: 'Work',
    'dev-security': 'Dev',
    system: 'System',
    installed: 'Installed',
    utilities: 'Tools'
  };

  function createAppCategoryIconSvg(groupKey) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');

    function rect(x, y, w, h, fill) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      r.setAttribute('fill', fill);
      svg.appendChild(r);
    }

    if (groupKey === 'games') {
      rect(2, 5, 12, 6, 'var(--d-text)');
      rect(3, 4, 10, 8, 'var(--d-surface2)');
      rect(4, 6, 1, 3, 'var(--d-text)');
      rect(3, 7, 3, 1, 'var(--d-text)');
      rect(10, 6, 2, 2, '#e05252');
      rect(12, 7, 1, 2, '#3b82f6');
      rect(6, 10, 4, 1, 'var(--d-text)');
    } else if (groupKey === 'design-media') {
      rect(2, 3, 12, 10, 'var(--d-text)');
      rect(3, 4, 10, 8, '#3b82f6');
      rect(3, 8, 10, 4, '#22c55e');
      rect(5, 5, 2, 2, '#f2cf66');
      rect(6, 7, 3, 3, '#166534');
      rect(9, 6, 3, 4, '#15803d');
    } else if (groupKey === 'learning') {
      rect(1, 3, 14, 10, 'var(--d-text)');
      rect(2, 4, 5, 8, '#f9fafb');
      rect(9, 4, 5, 8, '#f9fafb');
      rect(7, 4, 2, 8, 'var(--d-accent)');
      rect(3, 6, 3, 1, 'var(--d-accent2)');
      rect(3, 8, 3, 1, '#9ca3af');
      rect(10, 6, 3, 1, 'var(--d-accent2)');
      rect(10, 8, 3, 1, '#9ca3af');
    } else if (groupKey === 'productivity') {
      rect(3, 2, 10, 12, 'var(--d-text)');
      rect(4, 3, 8, 10, '#f9fafb');
      rect(6, 1, 4, 2, '#d9a066');
      rect(5, 5, 2, 2, '#22c55e');
      rect(8, 5, 3, 1, '#6b7280');
      rect(5, 8, 2, 2, '#22c55e');
      rect(8, 8, 3, 1, '#6b7280');
      rect(5, 11, 6, 1, '#9ca3af');
    } else if (groupKey === 'dev-security') {
      rect(2, 3, 12, 10, 'var(--d-text)');
      rect(3, 4, 10, 8, '#1e293b');
      rect(4, 6, 1, 1, '#22c55e');
      rect(5, 7, 1, 1, '#22c55e');
      rect(4, 8, 1, 1, '#22c55e');
      rect(7, 8, 4, 1, '#38bdf8');
    } else if (groupKey === 'system') {
      rect(2, 2, 12, 13, 'var(--d-text)');
      rect(3, 3, 10, 3, 'var(--d-surface2)');
      rect(4, 4, 5, 1, 'var(--d-text)');
      rect(11, 4, 1, 1, '#22c55e');
      rect(3, 7, 10, 3, 'var(--d-surface2)');
      rect(4, 8, 5, 1, 'var(--d-text)');
      rect(11, 8, 1, 1, '#22c55e');
      rect(3, 11, 10, 3, 'var(--d-surface2)');
      rect(4, 12, 5, 1, 'var(--d-text)');
      rect(11, 12, 1, 1, 'var(--d-accent)');
    } else if (groupKey === 'installed') {
      rect(3, 4, 10, 9, 'var(--d-text)');
      rect(4, 5, 8, 7, '#d9a066');
      rect(2, 4, 12, 2, '#f0c99a');
      rect(7, 4, 2, 8, '#8b5a2b');
    } else {
      rect(2, 5, 12, 8, 'var(--d-text)');
      rect(3, 6, 10, 6, '#e05252');
      rect(6, 3, 4, 2, 'var(--d-text)');
      rect(7, 8, 2, 2, '#f2cf66');
    }
    return svg;
  }

  function closeAppCategoryModal() {
    const panel = document.getElementById('app-category-panel');
    if (panel) panel.hidden = true;
  }

  function openAppCategoryModal(group) {
    const panel = document.getElementById('app-category-panel');
    const winFrame = document.getElementById('app-category-win-frame');
    const titleEl = document.getElementById('app-category-dialog-title');
    const gridEl = document.getElementById('app-category-grid');
    const closeBtn = document.getElementById('close-app-category-btn');
    if (!panel || !gridEl || !group) return;

    if (titleEl) titleEl.textContent = group.name;
    gridEl.setAttribute('aria-label', group.name + ' applications');
    gridEl.textContent = '';

    group.apps.forEach(function (app) {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = 'app-category-icon-btn left-apps-item-btn';
      itemBtn.setAttribute('role', 'listitem');
      itemBtn.setAttribute('data-app-slug', app.slug);
      itemBtn.title = app.title;

      const iconWrap = document.createElement('span');
      iconWrap.className = 'app-category-icon-art';
      iconWrap.setAttribute('aria-hidden', 'true');
      if (app.isSystemApp && app.iconId) {
        const srcIcon = document.getElementById(app.iconId);
        const svg = srcIcon ? srcIcon.querySelector('svg') : null;
        if (svg) {
          const clone = svg.cloneNode(true);
          clone.setAttribute('width', '32');
          clone.setAttribute('height', '32');
          iconWrap.appendChild(clone);
        }
      } else {
        iconWrap.appendChild(createAppIconVisual(app, 32, 'app-category-icon-img'));
      }

      const labelEl = document.createElement('span');
      labelEl.className = 'app-category-icon-label';
      labelEl.textContent = app.title;

      itemBtn.appendChild(iconWrap);
      itemBtn.appendChild(labelEl);
      itemBtn.addEventListener('click', function () {
        const slug = app.slug;
        closeAppCategoryModal();
        if (slug && !openSystemAppFromMenu(slug)) {
          openAppWindow(slug, { pushUpFrom: dom.taskbarShellBtn, use10PctPadding: true });
        }
      });
      gridEl.appendChild(itemBtn);
    });

    if (winFrame) {
      winFrame.classList.remove('is-floating');
      winFrame.style.left = '';
      winFrame.style.top = '';
      winFrame.style.width = '';
    }
    panel.hidden = false;
    if (closeBtn) closeBtn.focus();
  }

  function closeLeftAppsSubmenus(_exceptWrap) {}

  function closeLeftAppsMenu() {}

  function openLeftAppsGroup(_wrap, _focusFirstItem) {}

  function renderLeftAppsLauncher() {
    if (!dom.leftAppsGroups) return;
    const groups = getAppGroupings();
    const sig = groups.map(function (g) {
      return g.key + ':' + g.name + '[' + g.apps.map(function (a) {
        const iconTag = (window.AppLoader && window.AppLoader.getInstalledIconUrl(a.slug)) ? 'i' : '';
        return a.slug + ':' + a.title + ':' + iconTag;
      }).join(',') + ']';
    }).join('|');
    if (dom.leftAppsGroups.dataset.renderedSig === sig) return;
    dom.leftAppsGroups.dataset.renderedSig = sig;

    dom.leftAppsGroups.textContent = '';

    if (groups.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'menu-empty mono';
      emptyEl.textContent = 'No apps loaded yet';
      dom.leftAppsGroups.appendChild(emptyEl);
      return;
    }

    groups.forEach(function (group) {
      const groupBtn = document.createElement('button');
      groupBtn.type = 'button';
      groupBtn.className = 'taskbar-settings-icon-btn left-apps-group-btn';
      groupBtn.setAttribute('role', 'menuitem');
      groupBtn.setAttribute('data-group-key', group.key);
      groupBtn.title = group.name + ' (' + group.apps.length + ')';
      groupBtn.setAttribute('aria-label', group.name + ' (' + group.apps.length + ' apps)');

      groupBtn.appendChild(createAppCategoryIconSvg(group.key));

      const labelEl = document.createElement('span');
      labelEl.className = 'taskbar-settings-icon-label';
      labelEl.textContent = APP_CATEGORY_SHORT_LABELS[group.key] || group.name;
      groupBtn.appendChild(labelEl);

      dom.leftAppsGroups.appendChild(groupBtn);
    });
  }

  function wireLeftAppsLauncher() {
    if (!dom.leftAppsGroups) return;

    dom.leftAppsGroups.addEventListener('click', function (e) {
      const groupBtn = e.target.closest('.left-apps-group-btn');
      if (!groupBtn) return;
      e.stopPropagation();
      const key = groupBtn.getAttribute('data-group-key');
      const groups = getAppGroupings();
      const group = groups.find(function (g) { return g.key === key; });
      if (!group) return;
      closeAllMenus();
      openAppCategoryModal(group);
    });

    const panel = document.getElementById('app-category-panel');
    const winFrame = document.getElementById('app-category-win-frame');
    const titlebar = document.getElementById('app-category-titlebar');
    const closeBtn = document.getElementById('close-app-category-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeAppCategoryModal);
    if (panel) {
      panel.addEventListener('click', function (e) {
        if (e.target === panel) closeAppCategoryModal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !panel.hidden) closeAppCategoryModal();
      });
    }
    if (titlebar && winFrame) {
      let dragState = null;
      titlebar.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        const rect = winFrame.getBoundingClientRect();
        winFrame.classList.add('is-floating');
        winFrame.style.left = rect.left + 'px';
        winFrame.style.top = rect.top + 'px';
        winFrame.style.width = rect.width + 'px';
        document.body.classList.add('is-window-interacting');
        titlebar.classList.add('is-dragging');
        titlebar.setPointerCapture(e.pointerId);
        dragState = {
          pointerId: e.pointerId,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
          width: rect.width
        };
      });
      titlebar.addEventListener('pointermove', function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
        const maxY = Math.max(8, window.innerHeight - 40);
        winFrame.style.left = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX) + 'px';
        winFrame.style.top = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY) + 'px';
      });
      const endDrag = function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        document.body.classList.remove('is-window-interacting');
        titlebar.classList.remove('is-dragging');
        if (titlebar.hasPointerCapture(e.pointerId)) {
          titlebar.releasePointerCapture(e.pointerId);
        }
        dragState = null;
      };
      titlebar.addEventListener('pointerup', endDrag);
      titlebar.addEventListener('pointercancel', endDrag);
      titlebar.addEventListener('dblclick', function (e) {
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        winFrame.classList.remove('is-floating');
        winFrame.style.left = '';
        winFrame.style.top = '';
        winFrame.style.width = '';
      });
    }
  }

  function bootDesktopHub() {
    if (dom.contextMenu) {
      let contextTargetSlug = null;
      let contextTargetEl = null;

      document.addEventListener('contextmenu', function (e) {
        if (e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) {
          closeContextMenus();
          return;
        }
        const riHitbox = document.getElementById('ri-hitbox');
        if (riHitbox && !riHitbox.hidden) {
          if (e.target === riHitbox || (e.target && e.target.closest && e.target.closest('#ri-hitbox'))) {
            return;
          }
          if (!(e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, .retro-win, .retro-win-frame, .desktop-icon, .ri-helper, .retro-taskbar'))) {
            const rr = riHitbox.getBoundingClientRect();
            const rpad = 10;
            if (e.clientX >= rr.left - rpad && e.clientX <= rr.right + rpad && e.clientY >= rr.top - rpad && e.clientY <= rr.bottom + rpad) {
              return;
            }
          }
        }
        const riMemoryHitbox = document.getElementById('ri-memory-hitbox');
        if (riMemoryHitbox && !riMemoryHitbox.hidden) {
          if (e.target === riMemoryHitbox || (e.target && e.target.closest && e.target.closest('#ri-memory-hitbox'))) {
            e.preventDefault();
            return;
          }
          if (!(e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, .retro-win, .retro-win-frame, .desktop-icon, .ri-helper, .ri-memory-bubble, .retro-taskbar'))) {
            const mr = riMemoryHitbox.getBoundingClientRect();
            const mpad = 10;
            if (e.clientX >= mr.left - mpad && e.clientX <= mr.right + mpad && e.clientY >= mr.top - mpad && e.clientY <= mr.bottom + mpad) {
              e.preventDefault();
              return;
            }
          }
        }
        e.preventDefault();

        const leftAppsItemBtn = e.target && e.target.closest
          ? e.target.closest('.left-apps-item-btn[data-app-slug]')
          : null;
        const onTaskbar = !leftAppsItemBtn && Boolean(e.target && e.target.closest && e.target.closest('#retro-taskbar'));

        // Only close open taskbar/dropdown menus when right-clicking outside the taskbar (on the desktop)
        if (!leftAppsItemBtn && !onTaskbar) {
          closeAllMenus();
        } else {
          closeContextMenus();
        }
        renderSortMenu();
        if (leftAppsItemBtn) {
          const candidateSlug = leftAppsItemBtn.getAttribute('data-app-slug');
          const hasApp = Boolean(
            candidateSlug && state.apps.some(function (a) { return a.slug === candidateSlug; })
          );
          contextTargetSlug = hasApp ? candidateSlug : null;
          contextTargetEl = hasApp ? leftAppsItemBtn : null;
          const iconHidden = hasApp && isDesktopIconHidden(candidateSlug);

          if (dom.contextActionActivity) dom.contextActionActivity.hidden = true;
          if (dom.contextActionTidy) dom.contextActionTidy.hidden = true;
          if (dom.contextActionCloseAll) dom.contextActionCloseAll.hidden = true;
          if (dom.contextActionOpen) dom.contextActionOpen.hidden = !hasApp;
          if (dom.contextActionRename) dom.contextActionRename.hidden = true;
          if (dom.contextActionAddIcon) {
            dom.contextActionAddIcon.hidden = !hasApp;
            dom.contextActionAddIcon.disabled = !iconHidden;
          }
          if (dom.contextActionRemoveIcon) dom.contextActionRemoveIcon.hidden = true;
          if (dom.contextAppSep) dom.contextAppSep.hidden = true;
          if (dom.contextSortWrap) dom.contextSortWrap.hidden = true;
          if (dom.contextSubmenuSort) dom.contextSubmenuSort.hidden = true;
          if (dom.contextActionChangeBg) dom.contextActionChangeBg.hidden = true;
          const sortTrigger = dom.contextSortWrap ? dom.contextSortWrap.querySelector('.menu-submenu-trigger') : null;
          if (sortTrigger) sortTrigger.setAttribute('aria-expanded', 'false');
        } else if (onTaskbar) {
          contextTargetSlug = null;
          contextTargetEl = null;
          if (dom.contextActionActivity) dom.contextActionActivity.hidden = false;
          const hasOpenWindows = openAppWindows.size > 0 ||
            Boolean(dom.winFrame && !dom.winFrame.classList.contains('is-closed')) ||
            Boolean(dom.palettePanel && !dom.palettePanel.hidden);
          if (dom.contextActionTidy) {
            dom.contextActionTidy.hidden = false;
            dom.contextActionTidy.disabled = !hasOpenWindows;
          }
          if (dom.contextActionCloseAll) {
            dom.contextActionCloseAll.hidden = false;
            dom.contextActionCloseAll.disabled = !hasOpenWindows;
          }
          if (dom.contextActionOpen) dom.contextActionOpen.hidden = true;
          if (dom.contextActionRename) dom.contextActionRename.hidden = true;
          if (dom.contextActionAddIcon) {
            dom.contextActionAddIcon.hidden = true;
            dom.contextActionAddIcon.disabled = false;
          }
          if (dom.contextActionRemoveIcon) dom.contextActionRemoveIcon.hidden = true;
          if (dom.contextAppSep) dom.contextAppSep.hidden = true;
          if (dom.contextSortWrap) dom.contextSortWrap.hidden = true;
          if (dom.contextSubmenuSort) dom.contextSubmenuSort.hidden = true;
          if (dom.contextActionChangeBg) dom.contextActionChangeBg.hidden = true;
          const sortTrigger = dom.contextSortWrap ? dom.contextSortWrap.querySelector('.menu-submenu-trigger') : null;
          if (sortTrigger) sortTrigger.setAttribute('aria-expanded', 'false');
        } else {
          const onAppWindow = Boolean(
            e.target && e.target.closest && e.target.closest('.retro-win, .retro-win-frame, .about-modal-backdrop')
          );
          const appEl = e.target && e.target.closest
            ? e.target.closest('[data-app-slug], .app-card[data-slug]')
            : null;
          const candidateSlug = appEl
            ? (appEl.getAttribute('data-app-slug') || appEl.getAttribute('data-slug'))
            : null;
          const hasApp = Boolean(
            candidateSlug && state.apps.some(function (a) { return a.slug === candidateSlug; })
          );
          contextTargetSlug = hasApp ? candidateSlug : null;
          contextTargetEl = hasApp ? appEl : null;

          const hasSelection = !onAppWindow && selectedDesktopIcons.size > 0;
          const canOpen = hasApp || hasSelection;
          const iconHidden = hasApp && isDesktopIconHidden(candidateSlug);

          if (onAppWindow && !canOpen) {
            dom.contextMenu.hidden = true;
            return;
          }

          if (dom.contextActionActivity) dom.contextActionActivity.hidden = true;
          if (dom.contextActionTidy) dom.contextActionTidy.hidden = true;
          if (dom.contextActionCloseAll) dom.contextActionCloseAll.hidden = true;
          if (dom.contextSortWrap) dom.contextSortWrap.hidden = onAppWindow;
          if (onAppWindow && dom.contextSubmenuSort) dom.contextSubmenuSort.hidden = true;
          if (dom.contextActionChangeBg) dom.contextActionChangeBg.hidden = onAppWindow;
          if (onAppWindow) {
            const sortTrigger = dom.contextSortWrap ? dom.contextSortWrap.querySelector('.menu-submenu-trigger') : null;
            if (sortTrigger) sortTrigger.setAttribute('aria-expanded', 'false');
          }

          if (dom.contextActionOpen) dom.contextActionOpen.hidden = !canOpen;
          if (dom.contextActionRename) dom.contextActionRename.hidden = !hasApp;
          if (dom.contextActionAddIcon) {
            dom.contextActionAddIcon.hidden = !(hasApp && iconHidden);
            dom.contextActionAddIcon.disabled = false;
          }
          if (dom.contextActionRemoveIcon) dom.contextActionRemoveIcon.hidden = !(hasApp && !iconHidden);
          if (dom.contextAppSep) dom.contextAppSep.hidden = !canOpen || onAppWindow;
        }

        dom.contextMenu.classList.remove('is-flip-x', 'is-flip-y');
        dom.contextMenu.hidden = false;

        const menuRect = dom.contextMenu.getBoundingClientRect();
        const pad = 4;
        const maxX = Math.max(pad, window.innerWidth - menuRect.width - pad);
        const maxY = Math.max(pad, window.innerHeight - menuRect.height - pad);
        const x = Math.min(Math.max(e.clientX, pad), maxX);
        const y = Math.min(Math.max(e.clientY, pad), maxY);
        dom.contextMenu.style.left = x + 'px';
        dom.contextMenu.style.top = y + 'px';

        // Flip submenu if it would overflow the right/bottom viewport edges
        if (x + menuRect.width + 135 > window.innerWidth) {
          dom.contextMenu.classList.add('is-flip-x');
        }
        if (y + 110 > window.innerHeight) {
          dom.contextMenu.classList.add('is-flip-y');
        }
      });

      dom.contextMenu.addEventListener('click', function (e) {
        const actBtn = e.target.closest('#context-action-activity');
        if (actBtn) {
          e.stopPropagation();
          closeAllMenus();
          openActivityMonitorWindow(dom.taskbarWindows);
          return;
        }

        const tidyBtn = e.target.closest('#context-action-tidy');
        if (tidyBtn && !tidyBtn.disabled) {
          e.stopPropagation();
          closeAllMenus();
          if (window.RCRiBridge && typeof window.RCRiBridge.tileWindows === 'function') {
            window.RCRiBridge.tileWindows();
          }
          return;
        }

        const closeAllBtn = e.target.closest('#context-action-close-all');
        if (closeAllBtn && !closeAllBtn.disabled) {
          e.stopPropagation();
          closeAllMenus();
          Array.from(openAppWindows.values()).forEach(function (win) {
            if (win && typeof win.closeWindow === 'function') {
              win.closeWindow();
            }
          });
          if (dom.winFrame && !dom.winFrame.classList.contains('is-closed') && dom.winClose) {
            dom.winClose.click();
          }
          if (dom.palettePanel && !dom.palettePanel.hidden) {
            setPaletteOpen(false);
          }
          return;
        }

        const openBtn = e.target.closest('#context-action-open');
        if (openBtn) {
          e.stopPropagation();
          const slug = contextTargetSlug;
          const targetEl = contextTargetEl;
          const shouldOpenSelection = selectedDesktopIcons.size > 1 || (
            selectedDesktopIcons.size === 1 && (
              !targetEl ||
              (targetEl.classList.contains('desktop-icon') && selectedDesktopIcons.has(targetEl.id))
            )
          );
          closeAllMenus();
          if (shouldOpenSelection) {
            openSelectedDesktopIcons();
            clearDesktopSelection();
          } else if (slug) {
            const opts = targetEl && targetEl.classList.contains('desktop-icon')
              ? { pushUpFrom: targetEl, use10PctPadding: true }
              : undefined;
            openAppWindow(slug, opts);
          }
          return;
        }

        const renameBtn = e.target.closest('#context-action-rename');
        if (renameBtn) {
          e.stopPropagation();
          const slug = contextTargetSlug;
          closeAllMenus();
          if (!slug) return;
          const app = state.apps.find(function (a) { return a.slug === slug; });
          if (!app) return;
          window.RCDialog.prompt('Rename application:', app.title, { title: 'Rename Application', okText: 'Rename' }).then(function (nextTitle) {
            if (nextTitle !== null) {
              renameApp(slug, nextTitle);
            }
          });
          return;
        }

        const addIconBtn = e.target.closest('#context-action-add-icon');
        if (addIconBtn && !addIconBtn.disabled) {
          e.stopPropagation();
          const slug = contextTargetSlug;
          closeAllMenus();
          if (slug) {
            setDesktopIconHidden(slug, false);
          }
          return;
        }

        const removeIconBtn = e.target.closest('#context-action-remove-icon');
        if (removeIconBtn) {
          e.stopPropagation();
          const slug = contextTargetSlug;
          closeAllMenus();
          if (slug) {
            setDesktopIconHidden(slug, true);
          }
          return;
        }

        const changeBgBtn = e.target.closest('#context-action-change-bg');
        if (changeBgBtn) {
          e.stopPropagation();
          closeAllMenus();
          if (window.RCBgController && typeof window.RCBgController.openModal === 'function') {
            window.RCBgController.openModal();
          }
          return;
        }

        const keyBtn = e.target.closest('[data-context-sort-key]');
        if (!keyBtn) return;
        e.stopPropagation();
        const nextKey = keyBtn.getAttribute('data-context-sort-key') || 'name';
        const isFreshApply = !desktopIconsSortedByContext || state.sortKey !== nextKey;
        if (isFreshApply) {
          state.sortKey = nextKey;
          state.sortDir = (nextKey === 'uses' || nextKey === 'size') ? 'desc' : 'asc';
          desktopIconsSortedByContext = true;
        } else {
          state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
        }
        closeAllMenus();
        renderTable();
        renderSteppedTelemetryChart();
        arrangeDesktopAppIcons();
        addLog('Sorted apps by ' + state.sortKey + ' (' + state.sortDir + ')');
      });
    }

    initTopScrollGuard();
    clearLegacyCustomStyles();
    loadSavedPalette();
    loadSavedPointerStyle();
    loadSavedMobilePalette();
    loadAppStats();
    loadActivityDb();
    loadAppUses();
    loadHiddenApps();
    loadHiddenDesktopIcons();
    wireEvents();
    wireLeftAppsLauncher();
    renderLeftAppsLauncher();
    window.addEventListener('carnsi:open-calendar', function (ev) {
      const detail = ev && ev.detail && typeof ev.detail === 'object' ? ev.detail : null;
      openCalendarApp(detail ? detail.date : '');
      if (detail) {
        detail.handled = true;
      }
    });
    window.addEventListener('carnsi:open-site-exporter', function (ev) {
      const detail = ev && ev.detail && typeof ev.detail === 'object' ? ev.detail : null;
      openSiteExporterApp(detail ? detail.versionId : '');
      if (detail) {
        detail.handled = true;
      }
    });
    window.addEventListener('carnsi:open-programming', function (ev) {
      const detail = ev && ev.detail && typeof ev.detail === 'object' ? ev.detail : null;
      openProgrammingApp(detail ? detail.path : '');
      if (detail) {
        detail.handled = true;
      }
    });
    window.addEventListener('rc-apps-changed', function () {
      scanApplications(false).then(function () {
        if (activeAppManagerCtrl) activeAppManagerCtrl.refresh();
        if (activeMarketplaceCtrl) activeMarketplaceCtrl.refresh();
      });
    });

    function isUserInOrganization(user) {
      if (!user || !window.RCIAM || typeof window.RCIAM.getEffectiveContext !== 'function') return false;
      const ctx = window.RCIAM.getEffectiveContext(user.username);
      return Boolean(ctx && ctx.org);
    }

    function syncSettingsOrgButton(btn, inOrg) {
      if (!btn) return;
      const title = inOrg ? 'Organization Settings' : 'Account Settings';
      btn.title = title;
      btn.setAttribute('aria-label', title);
      const labelEl = btn.querySelector('.taskbar-settings-icon-label');
      if (labelEl) labelEl.textContent = inOrg ? 'Org' : 'Account';
      const useEl = btn.querySelector('use');
      if (useEl) useEl.setAttribute('href', inOrg ? '#icon-settings-org' : '#icon-settings-account');
    }

    function syncAuthMenuUI() {
      const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
      const inOrg = isUserInOrganization(user);
      const statusEl = document.getElementById('taskbar-auth-status');
      const tbSignIn = document.getElementById('taskbar-auth-signin');
      const tbSettingsOrg = document.getElementById('taskbar-settings-org');
      const tbLogout = document.getElementById('taskbar-auth-logout');
      const mbStatusEl = document.getElementById('mobile-auth-status');
      const mbSettingsOrg = document.getElementById('mobile-settings-org');
      const mbSettings = document.getElementById('mobile-auth-settings');
      const mbSignIn = document.getElementById('mobile-auth-signin');
      const mbLock = document.getElementById('mobile-auth-lock');
      const mbLogout = document.getElementById('mobile-auth-logout');
      if (statusEl) statusEl.textContent = user ? ('Signed in: ' + user.username) : 'Guest';
      syncSettingsOrgButton(tbSettingsOrg, inOrg);
      if (tbSignIn) tbSignIn.hidden = Boolean(user);
      if (tbLogout) tbLogout.hidden = !user;
      if (mbStatusEl) mbStatusEl.textContent = user ? ('Signed in: ' + user.username) : 'Guest';
      syncSettingsOrgButton(mbSettingsOrg, inOrg);
      if (mbSettings) mbSettings.hidden = false;
      if (mbSignIn) mbSignIn.hidden = Boolean(user);
      if (mbLock) mbLock.hidden = !user;
      if (mbLogout) mbLogout.hidden = !user;
      const settingsAccountSection = document.getElementById('settings-account-section');
      if (settingsAccountSection) settingsAccountSection.hidden = !user;
      const settingsUserLabel = document.getElementById('settings-user-label');
      if (settingsUserLabel) settingsUserLabel.textContent = user ? ('Signed in: ' + user.username) : 'Guest';
      if (typeof mobileSimSyncAuth === 'function') mobileSimSyncAuth();
    }

    function wireAuthButton(id, handler) {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', function () {
          closeAllMenus();
          handler();
        });
      }
    }
    const settingsPanel = document.getElementById('settings-panel');
    const settingsWinFrame = document.getElementById('settings-win-frame');
    const settingsTitlebar = document.getElementById('settings-titlebar');
    const closeSettingsBtn = document.getElementById('close-settings-btn');
    const settingsChpwBtn = document.getElementById('settings-change-password-btn');
    const settingsAutolockToggle = document.getElementById('settings-autolock-toggle');
    const settingsAutolockMinutes = document.getElementById('settings-autolock-minutes');
    const settingsMascotToggle = document.getElementById('settings-mascot-toggle');
    const settingsMemoryToggle = document.getElementById('settings-memory-toggle');
    const settingsAchAnimToggle = document.getElementById('settings-ach-anim-toggle');
    const AUTOLOCK_PREF_KEY = 'carnsi_apps_autolock_v1';
    const AUTOLOCK_DEFAULT_INPUT_MINUTES = 15;
    let lastActiveMascotMode = 'occasional';

    function clampAutolockMinutes(raw) {
      const n = Math.floor(Number(raw));
      if (!Number.isFinite(n) || n < 1) return AUTOLOCK_DEFAULT_INPUT_MINUTES;
      return Math.min(1440, n);
    }

    function readAutolockPref() {
      try {
        const raw = localStorage.getItem(AUTOLOCK_PREF_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            return {
              enabled: parsed.enabled === true,
              minutes: clampAutolockMinutes(parsed.minutes)
            };
          }
        }
      } catch (_err) { /* ignore */ }
      return { enabled: false, minutes: AUTOLOCK_DEFAULT_INPUT_MINUTES };
    }

    function applyAutolockPref() {
      const pref = readAutolockPref();
      if (window.RCSession && typeof window.RCSession.setIdleMinutes === 'function') {
        window.RCSession.setIdleMinutes(pref.enabled ? pref.minutes : 0);
      }
      if (settingsAutolockToggle) settingsAutolockToggle.checked = pref.enabled;
      if (settingsAutolockMinutes) {
        settingsAutolockMinutes.value = String(pref.minutes);
        settingsAutolockMinutes.disabled = !pref.enabled;
      }
    }

    function saveAutolockPref(enabled, minutes) {
      const clamped = clampAutolockMinutes(minutes);
      try {
        localStorage.setItem(AUTOLOCK_PREF_KEY, JSON.stringify({ enabled: Boolean(enabled), minutes: clamped }));
      } catch (_err) { /* ignore */ }
      if (settingsAutolockMinutes) {
        settingsAutolockMinutes.value = String(clamped);
        settingsAutolockMinutes.disabled = !enabled;
      }
      if (window.RCSession && typeof window.RCSession.setIdleMinutes === 'function') {
        window.RCSession.setIdleMinutes(enabled ? clamped : 0);
      }
    }

    function syncSettingsMascotUI() {
      const dir = window.RCRiDirector;
      if (settingsMascotToggle) {
        const mode = dir && typeof dir.getShowMode === 'function' ? dir.getShowMode() : 'occasional';
        if (mode && mode !== 'off') lastActiveMascotMode = mode;
        settingsMascotToggle.checked = mode !== 'off';
      }
      if (settingsMemoryToggle) {
        const visible = dir && typeof dir.getMemoryVisible === 'function' ? dir.getMemoryVisible() : true;
        settingsMemoryToggle.checked = visible;
      }
      if (settingsAchAnimToggle) {
        settingsAchAnimToggle.checked = getShowAchievementAnimation();
      }
      applyAutolockPref();
    }

    const SETTINGS_TITLES = {
      account: 'Account Settings',
      org: 'Organization Settings',
      npc: 'NPC Settings',
      version: 'Website Version & Cache'
    };

    let activeSettingsKey = '';

    function syncSettingsTitleLockIcon(sectionKey) {
      const lockEl = document.getElementById('settings-dialog-lock-icon');
      if (!lockEl) return;
      if (sectionKey !== 'org') {
        lockEl.hidden = true;
        lockEl.textContent = '';
        lockEl.removeAttribute('title');
        lockEl.removeAttribute('aria-label');
        lockEl.classList.remove('is-locked');
        return;
      }
      const lock = window.RCIAM && typeof window.RCIAM.getDeviceLock === 'function'
        ? window.RCIAM.getDeviceLock()
        : null;
      const label = lock ? ('Locked to ' + lock.orgName) : 'Device Unlocked';
      lockEl.textContent = '';
      const iamUi = window.RCIAMUI;
      const icon = lock
        ? (iamUi && typeof iamUi.createDeviceOrgLockIconSvg === 'function' ? iamUi.createDeviceOrgLockIconSvg() : null)
        : (iamUi && typeof iamUi.createDeviceOrgUnlockedIconSvg === 'function' ? iamUi.createDeviceOrgUnlockedIconSvg() : null);
      if (icon) lockEl.appendChild(icon);
      lockEl.title = label;
      lockEl.setAttribute('aria-label', label);
      lockEl.classList.toggle('is-locked', Boolean(lock));
      lockEl.hidden = false;
    }

    let iamUiLoadPromise = null;
    function ensureIamUiLoaded() {
      if (window.RCIAMUI) return Promise.resolve(window.RCIAMUI);
      if (iamUiLoadPromise) return iamUiLoadPromise;
      if (typeof window.__carnsiLoadScript !== 'function') return Promise.resolve(null);
      iamUiLoadPromise = window.__carnsiLoadScript('system/auth/iam-ui.js')
        .then(function () { return window.RCIAMUI || null; })
        .catch(function () {
          iamUiLoadPromise = null;
          return null;
        });
      return iamUiLoadPromise;
    }

    function syncIamSettingsUI() {
      const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
      const iamMount = document.getElementById('settings-iam-section');
      if (iamMount && window.RCIAMUI && typeof window.RCIAMUI.renderAccountIamPanel === 'function') {
        window.RCIAMUI.renderAccountIamPanel(iamMount);
      } else if (iamMount && !window.RCIAMUI) {
        ensureIamUiLoaded().then(function (api) {
          if (api && typeof api.renderAccountIamPanel === 'function') {
            api.renderAccountIamPanel(iamMount);
            syncSettingsTitleLockIcon(activeSettingsKey);
            syncSettingsOrgModalState();
          }
        });
      }
      syncSettingsTitleLockIcon(activeSettingsKey);
      if (!settingsPanel) return;
      const ctx = (user && window.RCIAM && typeof window.RCIAM.getEffectiveContext === 'function')
        ? window.RCIAM.getEffectiveContext(user.username)
        : null;
      const canManageSettings = !ctx || !ctx.permissions || ctx.permissions.manageSettings !== false;
      const sections = settingsPanel.querySelectorAll('[data-settings-section]');
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const secKey = sec.getAttribute('data-settings-section');
        if (secKey === 'account' || secKey === 'org') continue;
        const existingNote = sec.querySelector('.settings-iam-lock-note');
        if (!canManageSettings) {
          if (!existingNote) {
            const note = document.createElement('div');
            note.className = 'muted-note settings-iam-lock-note';
            note.textContent = 'Managed by your organization administrator.';
            sec.insertBefore(note, sec.firstChild);
          }
        } else if (existingNote) {
          existingNote.remove();
        }
        const ctrls = sec.querySelectorAll('input, select, button');
        for (let j = 0; j < ctrls.length; j++) {
          if (!canManageSettings) {
            ctrls[j].setAttribute('data-iam-disabled', '1');
            ctrls[j].disabled = true;
          } else if (ctrls[j].getAttribute('data-iam-disabled') === '1') {
            ctrls[j].removeAttribute('data-iam-disabled');
            ctrls[j].disabled = false;
          }
        }
      }
    }

    function syncSettingsOrgModalState(sectionKey) {
      if (!settingsPanel) return;
      const key = typeof sectionKey === 'string' ? sectionKey : activeSettingsKey;
      const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
      const inOrg = isUserInOrganization(user);
      const isAccountOrOrg = key === 'org' || key === 'account';
      const titleEl = document.getElementById('settings-dialog-title');
      if (titleEl) {
        if (isAccountOrOrg) {
          titleEl.textContent = inOrg ? SETTINGS_TITLES.org : SETTINGS_TITLES.account;
        } else {
          titleEl.textContent = key ? SETTINGS_TITLES[key] : 'Settings';
        }
      }
      syncSettingsTitleLockIcon(key);
      const sections = settingsPanel.querySelectorAll('[data-settings-section]');
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const secKey = sec.getAttribute('data-settings-section');
        if (isAccountOrOrg) {
          if (inOrg) {
            sec.hidden = secKey !== 'org';
          } else if (user) {
            sec.hidden = secKey !== 'account';
          } else {
            sec.hidden = secKey !== 'org';
          }
          sec.style.order = '';
        } else if (key) {
          sec.hidden = secKey !== key;
          sec.style.order = '';
        } else {
          sec.hidden = (secKey === 'account' && !user) || (secKey === 'org' && user && !inOrg);
          sec.style.order = '';
        }
      }
      const accountSecEl = document.getElementById('settings-account-section');
      if (accountSecEl) {
        accountSecEl.classList.toggle('is-org-compact', isAccountOrOrg && Boolean(user && !inOrg));
      }
    }

    function openSettingsModal(sectionKey, opts) {
      if (sectionKey === 'appearance') {
        closeSettingsModal();
        openAppManagerWindow(null, 'styles');
        return;
      }
      if (!settingsPanel) return;
      const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
      const inOrg = isUserInOrganization(user);
      let key = typeof sectionKey === 'string' && SETTINGS_TITLES[sectionKey] ? sectionKey : '';
      if (key === 'account' && !user) return;
      if (key === 'account' && inOrg) key = 'org';
      activeSettingsKey = key;
      syncAuthMenuUI();
      syncSettingsMascotUI();
      syncIamSettingsUI();
      populatePointerStyleSelect();
      updatePointerPreviewUI();
      syncSettingsOrgModalState(key);
      if (settingsWinFrame) {
        settingsWinFrame.classList.toggle('is-single-setting', Boolean(key));
        settingsWinFrame.classList.toggle('is-wide-settings', !key || key === 'version' || key === 'account' || key === 'org');
        settingsWinFrame.classList.remove('is-floating');
        settingsWinFrame.style.left = '';
        settingsWinFrame.style.top = '';
        settingsWinFrame.style.width = '';
        if (key === 'org') {
          settingsWinFrame.setAttribute('data-app-slug', 'organization-settings');
        } else {
          settingsWinFrame.removeAttribute('data-app-slug');
          if (window.RCRiTutorial && typeof window.RCRiTutorial.isOpen === 'function' && window.RCRiTutorial.isOpen() &&
            typeof window.RCRiTutorial.getActiveSlug === 'function' && window.RCRiTutorial.getActiveSlug() === 'organization-settings' &&
            typeof window.RCRiTutorial.close === 'function') {
            window.RCRiTutorial.close();
          }
        }
      }
      settingsPanel.hidden = false;
      if (key === 'org' && settingsWinFrame) {
        try {
          window.dispatchEvent(new CustomEvent('carnsi:window-focus-changed', {
            detail: { slug: 'organization-settings', frame: settingsWinFrame }
          }));
        } catch (_err) { /* ignore */ }
      }
      try {
        window.dispatchEvent(new CustomEvent('carnsi:settings-opened', { detail: { section: key || 'all' } }));
      } catch (_err) { /* ignore */ }
      const pointerSelectEl = opts && opts.focusPointer
        ? document.getElementById('settings-pointer-style-select')
        : null;
      if (pointerSelectEl) pointerSelectEl.focus();
      else if (closeSettingsBtn) closeSettingsBtn.focus();
    }

    window.addEventListener('carnsi:open-settings', function (ev) {
      const sec = ev && ev.detail && typeof ev.detail.section === 'string' ? ev.detail.section : '';
      const focusPointer = Boolean(ev && ev.detail && ev.detail.focusPointer);
      openSettingsModal(sec, { focusPointer: focusPointer });
    });

    function closeSettingsModal() {
      if (!settingsPanel) return;
      if (settingsWinFrame) settingsWinFrame.removeAttribute('data-app-slug');
      if (window.RCRiTutorial && typeof window.RCRiTutorial.isOpen === 'function' && window.RCRiTutorial.isOpen() &&
        typeof window.RCRiTutorial.getActiveSlug === 'function' && window.RCRiTutorial.getActiveSlug() === 'organization-settings' &&
        typeof window.RCRiTutorial.close === 'function') {
        window.RCRiTutorial.close();
      }
      settingsPanel.hidden = true;
    }

    if (closeSettingsBtn) {
      closeSettingsBtn.addEventListener('click', closeSettingsModal);
    }
    if (settingsPanel) {
      settingsPanel.addEventListener('click', function (e) {
        if (e.target === settingsPanel) closeSettingsModal();
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && !settingsPanel.hidden) closeSettingsModal();
      });
    }
    if (settingsChpwBtn) {
      settingsChpwBtn.addEventListener('click', function () {
        closeSettingsModal();
        if (window.RCLoginUI) window.RCLoginUI.showChangePasswordModal();
      });
    }
    const settingsPwForm = document.getElementById('settings-pw-form');
    if (settingsPwForm) {
      settingsPwForm.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const curEl = document.getElementById('settings-pw-current');
        const newEl = document.getElementById('settings-pw-new');
        const cfEl = document.getElementById('settings-pw-confirm');
        const submitBtn = document.getElementById('settings-pw-submit');
        const statusEl = document.getElementById('settings-pw-status');
        if (!curEl || !newEl || !cfEl || !statusEl) return;
        if (newEl.value !== cfEl.value) {
          statusEl.className = 'settings-iam-status is-error';
          statusEl.textContent = 'New passwords do not match.';
          return;
        }
        const user = window.RCSession ? window.RCSession.getCurrentUser() : null;
        if (!user) return;
        if (submitBtn) submitBtn.disabled = true;
        statusEl.className = 'settings-iam-status';
        statusEl.textContent = 'Re-wrapping vault key...';
        try {
          if (window.RCSession && typeof window.RCSession.changePassword === 'function') {
            await window.RCSession.changePassword(curEl.value, newEl.value);
          } else if (window.RCProfiles && typeof window.RCProfiles.changePassword === 'function') {
            await window.RCProfiles.changePassword(user.username, curEl.value, newEl.value);
            if (window.RCSession && typeof window.RCSession.refreshProfileMetadata === 'function') {
              window.RCSession.refreshProfileMetadata();
            }
          }
          curEl.value = '';
          newEl.value = '';
          cfEl.value = '';
          statusEl.className = 'settings-iam-status is-success';
          statusEl.textContent = 'Password changed.';
        } catch (err) {
          statusEl.className = 'settings-iam-status is-error';
          statusEl.textContent = err && err.message ? err.message : String(err);
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
    const settingsPointerSelect = document.getElementById('settings-pointer-style-select');
    if (settingsPointerSelect) {
      settingsPointerSelect.addEventListener('change', function () {
        applyPointerStyle(settingsPointerSelect.value, true);
        const label = activeResolvedPointer
          ? activeResolvedPointer.label + ' (' + activeResolvedPointer.shape + ')'
          : 'System Default';
        addLog('Set pointer style to ' + label);
      });
    }
    if (settingsMascotToggle) {
      settingsMascotToggle.addEventListener('change', function () {
        const dir = window.RCRiDirector;
        if (dir && typeof dir.setShowMode === 'function') {
          dir.setShowMode(settingsMascotToggle.checked ? lastActiveMascotMode : 'off');
        }
      });
    }
    if (settingsMemoryToggle) {
      settingsMemoryToggle.addEventListener('change', function () {
        const dir = window.RCRiDirector;
        if (dir && typeof dir.setMemoryVisible === 'function') {
          dir.setMemoryVisible(settingsMemoryToggle.checked);
        }
      });
    }
    if (settingsAchAnimToggle) {
      settingsAchAnimToggle.addEventListener('change', function () {
        setShowAchievementAnimation(settingsAchAnimToggle.checked);
      });
    }

    const npcExportSearch = document.getElementById('settings-npc-export-search');
    const npcExportMenu = document.getElementById('settings-npc-export-menu');
    const npcExportBtn = document.getElementById('settings-npc-export-btn');
    const npcImportQty = document.getElementById('settings-npc-import-qty');
    const npcImportBtn = document.getElementById('settings-npc-import-btn');
    const npcImportInput = document.getElementById('settings-npc-import-input');
    const npcIoStatus = document.getElementById('settings-npc-io-status');
    const npcCountLabel = document.getElementById('settings-npc-count-label');
    const npcOpenSheetBtn = document.getElementById('settings-npc-open-sheet-btn');
    const npcOpenStudioBtn = document.getElementById('settings-npc-open-studio-btn');
    const npcScriptStatus = document.getElementById('settings-npc-script-status');

    let selectedNpcExportValue = 'ri';
    let selectedNpcExportLabel = 'Ri (Mascot)';
    let filteredExportItems = [];
    let highlightedExportIdx = 0;

    function getAllExportableNpcItems() {
      const mod = window.RCRiCustomNpcs;
      if (!mod || typeof mod.buildExportableNpcItems !== 'function') return [];
      return mod.buildExportableNpcItems(typeof mod.loadCustomNpcs === 'function' ? mod.loadCustomNpcs() : []);
    }

    function closeNpcExportMenu() {
      if (!npcExportMenu || !npcExportSearch) return;
      npcExportMenu.hidden = true;
      npcExportSearch.setAttribute('aria-expanded', 'false');
    }

    function selectNpcExportItem(item) {
      if (!item) return;
      selectedNpcExportValue = item.value;
      selectedNpcExportLabel = item.label;
      if (npcExportSearch) {
        npcExportSearch.value = item.label;
      }
      closeNpcExportMenu();
    }

    function renderNpcExportMenu(query) {
      if (!npcExportMenu || !npcExportSearch) return;
      const mod = window.RCRiCustomNpcs;
      const allItems = getAllExportableNpcItems();
      filteredExportItems = (mod && typeof mod.filterExportableNpcItems === 'function')
        ? mod.filterExportableNpcItems(allItems, query)
        : allItems;
      if (highlightedExportIdx >= filteredExportItems.length) {
        highlightedExportIdx = 0;
      }
      npcExportMenu.textContent = '';
      if (!filteredExportItems.length) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'settings-npc-export-empty mono';
        emptyEl.textContent = 'No matching NPCs';
        npcExportMenu.appendChild(emptyEl);
        return;
      }
      filteredExportItems.forEach(function (item, idx) {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'settings-npc-export-option' + (idx === highlightedExportIdx ? ' is-active' : '');
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', item.value === selectedNpcExportValue ? 'true' : 'false');
        opt.textContent = item.label;
        opt.addEventListener('mousedown', function (ev) {
          ev.preventDefault();
          selectNpcExportItem(item);
        });
        opt.addEventListener('mouseenter', function () {
          highlightedExportIdx = idx;
          const opts = npcExportMenu.querySelectorAll('.settings-npc-export-option');
          for (let i = 0; i < opts.length; i++) {
            opts[i].classList.toggle('is-active', i === idx);
          }
        });
        npcExportMenu.appendChild(opt);
      });
    }

    function openNpcExportMenu(showAll) {
      if (!npcExportMenu || !npcExportSearch) return;
      highlightedExportIdx = 0;
      renderNpcExportMenu(showAll ? '' : npcExportSearch.value);
      npcExportMenu.hidden = false;
      npcExportSearch.setAttribute('aria-expanded', 'true');
    }

    if (npcExportSearch && npcExportMenu) {
      npcExportSearch.addEventListener('focus', function () {
        if (typeof npcExportSearch.select === 'function') npcExportSearch.select();
        openNpcExportMenu(true);
      });
      npcExportSearch.addEventListener('click', function () {
        if (npcExportMenu.hidden) {
          openNpcExportMenu(true);
        }
      });
      npcExportSearch.addEventListener('input', function () {
        highlightedExportIdx = 0;
        renderNpcExportMenu(npcExportSearch.value);
        npcExportMenu.hidden = false;
        npcExportSearch.setAttribute('aria-expanded', 'true');
      });
      npcExportSearch.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          if (npcExportMenu.hidden) {
            openNpcExportMenu(false);
          } else if (filteredExportItems.length) {
            highlightedExportIdx = (highlightedExportIdx + 1) % filteredExportItems.length;
            renderNpcExportMenu(npcExportSearch.value);
          }
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (npcExportMenu.hidden) {
            openNpcExportMenu(false);
          } else if (filteredExportItems.length) {
            highlightedExportIdx = (highlightedExportIdx - 1 + filteredExportItems.length) % filteredExportItems.length;
            renderNpcExportMenu(npcExportSearch.value);
          }
        } else if (ev.key === 'Enter') {
          if (!npcExportMenu.hidden && filteredExportItems.length) {
            ev.preventDefault();
            selectNpcExportItem(filteredExportItems[highlightedExportIdx] || filteredExportItems[0]);
          }
        } else if (ev.key === 'Escape') {
          if (!npcExportMenu.hidden) {
            ev.preventDefault();
            ev.stopPropagation();
            npcExportSearch.value = selectedNpcExportLabel;
            closeNpcExportMenu();
          }
        }
      });
      npcExportSearch.addEventListener('blur', function () {
        window.setTimeout(function () {
          closeNpcExportMenu();
        }, 120);
      });
      document.addEventListener('click', function (ev) {
        if (!ev.target || !ev.target.closest || !ev.target.closest('.settings-npc-combobox')) {
          closeNpcExportMenu();
        }
      });
    }

    function setNpcIoStatus(msg, isError) {
      if (!npcIoStatus) return;
      if (!msg) {
        npcIoStatus.hidden = true;
        npcIoStatus.textContent = '';
        npcIoStatus.classList.remove('is-error');
        return;
      }
      npcIoStatus.hidden = false;
      npcIoStatus.textContent = String(msg);
      npcIoStatus.classList.toggle('is-error', Boolean(isError));
    }

    function renderCustomNpcSettingsList() {
      if (!npcCountLabel) return;
      const mod = window.RCRiCustomNpcs;
      const list = (mod && typeof mod.loadCustomNpcs === 'function')
        ? mod.loadCustomNpcs()
        : [];
      const count = list.length;
      npcCountLabel.textContent = count + (count === 1 ? ' custom NPC' : ' custom NPCs');
      if (npcScriptStatus && mod && typeof mod.hasScript === 'function') {
        const scripted = list.filter(function (n) { return mod.hasScript(n); });
        const enabledScripts = scripted.filter(function (n) { return n.script && n.script.enabled; });
        if (scripted.length > 0) {
          npcScriptStatus.hidden = false;
          npcScriptStatus.textContent = enabledScripts.length + '/' + scripted.length + ' NPC script(s) enabled';
        } else {
          npcScriptStatus.hidden = true;
          npcScriptStatus.textContent = '';
        }
      }
    }

    if (npcOpenStudioBtn) {
      npcOpenStudioBtn.addEventListener('click', function () {
        closeSettingsModal();
        openNpcStudioApp();
      });
    }

    if (npcOpenSheetBtn) {
      npcOpenSheetBtn.addEventListener('click', function () {
        closeSettingsModal();
        openSheetApp('npcs');
      });
    }

    if (npcExportBtn && npcExportSearch) {
      npcExportBtn.addEventListener('click', function () {
        const mod = window.RCRiCustomNpcs;
        if (!mod) {
          setNpcIoStatus('Custom NPC module is unavailable.', true);
          return;
        }
        try {
          const allItems = getAllExportableNpcItems();
          const typedQuery = (npcExportSearch.value || '').trim();
          let kind = selectedNpcExportValue;
          if (typedQuery && typedQuery !== selectedNpcExportLabel) {
            const matches = mod.filterExportableNpcItems(allItems, typedQuery);
            if (matches.length > 0) {
              kind = matches[0].value;
              selectNpcExportItem(matches[0]);
            }
          }
          if (kind === 'all-custom') {
            const list = mod.loadCustomNpcs();
            if (!list.length) {
              setNpcIoStatus('No custom NPCs to export.', true);
              return;
            }
            downloadFile('carnsi-custom-npcs.json', mod.serializeNpcBundleJson(list), 'application/json');
            setNpcIoStatus('Exported ' + list.length + ' custom NPC(s).', false);
          } else if (kind.indexOf('custom:') === 0) {
            const targetId = kind.slice('custom:'.length);
            const found = mod.loadCustomNpcs().find(function (n) { return n.id === targetId; });
            if (!found) {
              setNpcIoStatus('Selected custom NPC was not found.', true);
              return;
            }
            downloadFile(found.id + '.npc.json', mod.serializeNpcJson(found), 'application/json');
            setNpcIoStatus('Exported ' + found.name + ' (' + found.id + '.npc.json).', false);
          } else {
            const def = mod.exportBuiltinNpc(kind);
            downloadFile(def.id + '.npc.json', mod.serializeNpcJson(def), 'application/json');
            setNpcIoStatus('Exported ' + def.name + ' (' + def.id + '.npc.json).', false);
          }
        } catch (err) {
          setNpcIoStatus((err && err.message) || 'Could not export NPC.', true);
        }
      });
    }

    if (npcImportQty) {
      npcImportQty.addEventListener('change', function () {
        const mod = window.RCRiCustomNpcs;
        const clamped = mod && typeof mod.clampImportQuantity === 'function'
          ? mod.clampImportQuantity(npcImportQty.value)
          : Math.max(1, Math.min(100, Math.floor(Number(npcImportQty.value) || 1)));
        npcImportQty.value = String(clamped);
      });
    }

    if (npcImportBtn && npcImportInput) {
      npcImportBtn.addEventListener('click', function () {
        npcImportInput.click();
      });
      npcImportInput.addEventListener('change', function () {
        const file = npcImportInput.files && npcImportInput.files[0];
        if (!file) return;
        const mod = window.RCRiCustomNpcs;
        if (!mod) {
          setNpcIoStatus('Custom NPC module is unavailable.', true);
          npcImportInput.value = '';
          return;
        }
        const qty = npcImportQty ? mod.clampImportQuantity(npcImportQty.value) : 1;
        if (npcImportQty) npcImportQty.value = String(qty);
        file.text()
          .then(function (txt) {
            const imported = mod.parseNpcImportJson(txt);
            const result = mod.importCustomNpcsBatch(imported, qty);
            const savedList = result.imported;
            let statusMsg = savedList.length <= 3
              ? 'Imported ' + savedList.length + ' NPC(s): ' + savedList.map(function (n) { return n.name; }).join(', ')
              : 'Imported ' + savedList.length + ' NPC(s) (' + result.total + '/' + mod.MAX_NPCS + ' total).';
            if (result.skipped > 0) {
              statusMsg += ' Skipped ' + result.skipped + ' (max ' + mod.MAX_NPCS + ').';
            }
            if (result.scriptsDisabledCount > 0) {
              statusMsg += ' ' + result.scriptsDisabledCount + ' script(s) imported disabled — review & enable in NPC Studio.';
            }
            setNpcIoStatus(statusMsg, false);
            renderCustomNpcSettingsList();
          })
          .catch(function (err) {
            setNpcIoStatus((err && err.message) || 'Invalid NPC JSON file.', true);
          })
          .finally(function () {
            npcImportInput.value = '';
          });
      });
    }

    window.addEventListener('carnsi:custom-npcs-changed', function () {
      renderCustomNpcSettingsList();
      if (npcExportMenu && !npcExportMenu.hidden) {
        renderNpcExportMenu(npcExportSearch ? npcExportSearch.value : '');
      }
    });
    window.addEventListener('carnsi:settings-opened', renderCustomNpcSettingsList);
    renderCustomNpcSettingsList();
    if (settingsAutolockToggle) {
      settingsAutolockToggle.addEventListener('change', function () {
        const mins = settingsAutolockMinutes ? settingsAutolockMinutes.value : AUTOLOCK_DEFAULT_INPUT_MINUTES;
        saveAutolockPref(settingsAutolockToggle.checked, mins);
      });
    }
    if (settingsAutolockMinutes) {
      settingsAutolockMinutes.addEventListener('change', function () {
        const enabled = settingsAutolockToggle ? settingsAutolockToggle.checked : false;
        saveAutolockPref(enabled, settingsAutolockMinutes.value);
      });
    }
    applyAutolockPref();
    window.addEventListener('carnsi:ri-mode-changed', function () {
      syncSettingsMascotUI();
    });
    window.addEventListener('carnsi:ri-memory-visibility-changed', function () {
      syncSettingsMascotUI();
    });
    if (settingsWinFrame && settingsTitlebar) {
      settingsTitlebar.classList.add('is-draggable-titlebar');
      let dragState = null;
      settingsTitlebar.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        const rect = settingsWinFrame.getBoundingClientRect();
        settingsWinFrame.classList.add('is-floating');
        settingsWinFrame.style.left = rect.left + 'px';
        settingsWinFrame.style.top = rect.top + 'px';
        settingsWinFrame.style.width = rect.width + 'px';
        document.body.classList.add('is-window-interacting');
        settingsTitlebar.classList.add('is-dragging');
        settingsTitlebar.setPointerCapture(e.pointerId);
        dragState = {
          pointerId: e.pointerId,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
          width: rect.width
        };
      });
      settingsTitlebar.addEventListener('pointermove', function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
        const maxY = Math.max(8, window.innerHeight - 40);
        settingsWinFrame.style.left = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX) + 'px';
        settingsWinFrame.style.top = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY) + 'px';
      });
      const endSettingsDrag = function (e) {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        document.body.classList.remove('is-window-interacting');
        settingsTitlebar.classList.remove('is-dragging');
        if (settingsTitlebar.hasPointerCapture(e.pointerId)) {
          settingsTitlebar.releasePointerCapture(e.pointerId);
        }
        dragState = null;
      };
      settingsTitlebar.addEventListener('pointerup', endSettingsDrag);
      settingsTitlebar.addEventListener('pointercancel', endSettingsDrag);
      settingsTitlebar.addEventListener('dblclick', function (e) {
        if (e.target.closest('.win-ctrl-btn, button, a')) return;
        settingsWinFrame.classList.remove('is-floating');
        settingsWinFrame.style.left = '';
        settingsWinFrame.style.top = '';
        settingsWinFrame.style.width = '';
      });
    }

    function lockSession() {
      if (!window.RCSession || !window.RCSession.getCurrentUser()) return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      closeAllMenus();
      closeSettingsModal();
      window.RCSession.lock('manual');
      if (window.RCLoginUI) window.RCLoginUI.showStartupLogin();
    }

    document.addEventListener('keydown', function (e) {
      if (!e || e.shiftKey || e.ctrlKey) return;
      const isAltL = e.altKey && !e.metaKey;
      if (!isAltL) return;
      if (String(e.key || '').toLowerCase() !== 'l') return;
      if (!window.RCSession || !window.RCSession.getCurrentUser()) return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      e.preventDefault();
      lockSession();
    });

    const settingsGridButtons = document.querySelectorAll('#taskbar-settings-grid [data-open-settings], #mobile-settings-grid [data-open-settings]');
    for (let i = 0; i < settingsGridButtons.length; i++) {
      const btn = settingsGridButtons[i];
      btn.addEventListener('click', function () {
        closeAllMenus();
        const sectionKey = btn.getAttribute('data-open-settings');
        if (sectionKey === 'appearance') {
          openAppManagerWindow(null, 'styles');
        } else {
          openSettingsModal(sectionKey);
        }
      });
    }
    wireAuthButton('mobile-auth-settings', function () {
      openSettingsModal();
    });
    wireAuthButton('taskbar-auth-signin', function () {
      if (window.RCLoginUI) window.RCLoginUI.requireAuthModal({ appTitle: 'carn.si/apps' });
    });
    wireAuthButton('taskbar-auth-logout', function () {
      if (window.RCSession) window.RCSession.logout();
      if (window.RCLoginUI) window.RCLoginUI.showStartupLogin();
    });
    wireAuthButton('mobile-auth-signin', function () {
      if (window.RCLoginUI) window.RCLoginUI.requireAuthModal({ appTitle: 'carn.si/apps' });
    });
    wireAuthButton('mobile-auth-logout', function () {
      if (window.RCSession) window.RCSession.logout();
      if (window.RCLoginUI) window.RCLoginUI.showStartupLogin();
    });

    function clearProfileStateMaps() {
      appStatsEpoch += 1;
      activityDbEpoch += 1;
      Object.keys(appStats).forEach(function (k) { delete appStats[k]; });
      Object.keys(activityDb).forEach(function (k) { delete activityDb[k]; });
      state.appUses = Object.create(null);
      hiddenAppsSet.clear();
      hasSavedHiddenApps = false;
      hiddenDesktopIconsSet.clear();
    }

    window.addEventListener('carnsi:auth-changed', function (ev) {
      const detail = ev && ev.detail;
      syncAuthMenuUI();
      syncOpenShellUsers();
      clearProfileStateMaps();
      if (detail && detail.authenticated) {
        carryOverGuestIntroAchievement(getAchievementProfileId());
        applyAutolockPref();
        clearLegacyCustomStyles();
        loadSavedPalette();
        loadSavedPointerStyle();
        loadSavedMobilePalette();
        loadAppStats();
        loadAppStatsFromDb();
        loadActivityDb();
        loadAppUses();
        loadHiddenApps();
        loadHiddenDesktopIcons();
        applyAppCustomTitles(state.apps);
        renderTable();
        renderDesktopAppIcons();
        renderLeftAppsLauncher();
        renderMobileAppScreen();
        scanApplications(false);
        if (activeAppManagerCtrl) activeAppManagerCtrl.refresh();
        if (activeMarketplaceCtrl) activeMarketplaceCtrl.refresh();
      } else {
        if (detail && detail.reason === 'idle') {
          closeAllMenus();
          closeSettingsModal();
          if (window.RCLoginUI && !document.body.classList.contains('rc-auth-screen-open')) {
            window.RCLoginUI.showStartupLogin();
          }
        }
        const simActiveWasInstalled = Boolean(
          simActiveAppSlug &&
          state.apps &&
          state.apps.some(function (a) { return a.slug === simActiveAppSlug && a.source === 'INSTALLED'; })
        );
        state.apps = (state.apps || []).filter(function (a) { return a.source !== 'INSTALLED'; });
        if (window.AppLoader && typeof window.AppLoader.revokeAllIconUrls === 'function') {
          window.AppLoader.revokeAllIconUrls();
        }
        applyPalette(DEFAULT_PALETTE, false, 'classic');
        applyMobilePalette(DEFAULT_PALETTE, false, 'classic');
        applyAppCustomTitles(state.apps);
        // Close open protected app windows when locked or signed out
        const toClose = [];
        openAppWindows.forEach(function (win, key) {
          const slug = (win && win.app && win.app.slug) || key;
          if (
            window.RCProtectedApps &&
            (window.RCProtectedApps.isProtectedApp(slug) || window.RCProtectedApps.isProtectedApp(key))
          ) {
            toClose.push(win);
          }
        });
        toClose.forEach(function (win) {
          if (win && typeof win.closeWindow === 'function') win.closeWindow();
        });
        const extToClose = [];
        externalAppWindows.forEach(function (entry) {
          if (
            entry &&
            window.RCProtectedApps &&
            window.RCProtectedApps.isProtectedApp(entry.slug)
          ) {
            extToClose.push(entry);
          }
        });
        extToClose.forEach(function (entry) {
          closeExternalAppWindow(entry);
        });
        if (
          state.mountedSlug &&
          window.RCProtectedApps &&
          window.RCProtectedApps.isProtectedApp(state.mountedSlug)
        ) {
          unmountApp();
        }
        if (mainMobileSwitcher) {
          mainMobileSwitcher.closeAll({
            clearScreenshots: true,
            predicate: function (desc) {
              const a = desc && desc.app;
              const s = desc && desc.slug;
              return Boolean(
                s === 'manager' ||
                s === 'marketplace' ||
                (a && isInstalledApp(a)) ||
                (s && window.RCProtectedApps && window.RCProtectedApps.isProtectedApp(s))
              );
            }
          });
        }
        if (typeof mobileSimCloseProtected === 'function') {
          mobileSimCloseProtected();
        }
        if (
          mobileAppOverlayApp &&
          (isInstalledApp(mobileAppOverlayApp) ||
            (window.RCProtectedApps && window.RCProtectedApps.isProtectedApp(mobileAppOverlayApp.slug)))
        ) {
          closeMobileAppOverlay();
        }
        if (
          simActiveAppSlug &&
          typeof mobileSimShowHome === 'function' &&
          (simActiveWasInstalled ||
            (window.RCProtectedApps && window.RCProtectedApps.isProtectedApp(simActiveAppSlug)))
        ) {
          mobileSimShowHome();
        }
        closeMobileAppManagerOverlay();
        closeMobileMarketplaceOverlay();
        loadHiddenApps();
        loadHiddenDesktopIcons();
        renderTable();
        renderDesktopAppIcons();
        renderLeftAppsLauncher();
        renderMobileAppScreen();
      }
    });
    window.addEventListener('carnsi:iam-changed', function () {
      syncAuthMenuUI();
      if (settingsPanel && !settingsPanel.hidden) {
        syncIamSettingsUI();
        syncSettingsOrgModalState();
      }
    });
    syncAuthMenuUI();

    if (window.RCRiBridge && typeof window.RCRiBridge.registerShell === 'function') {
      window.RCRiBridge.registerShell({
        listApps: function () {
          return (state.apps || []).map(function (a) {
            return {
              slug: a.slug,
              title: a.customTitle || a.title || a.name || a.slug,
              tags: Array.isArray(a.tags) ? a.tags.slice() : [],
              hidden: isAppHidden(a.slug)
            };
          });
        },
        listOpenApps: function () {
          return Array.from(openAppWindows.keys());
        },
        openApp: function (slug) { openAppWindow(slug); },
        focusApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win) {
            if (win.isMinimized && typeof win.setMinimized === 'function') win.setMinimized(false);
            focusWindow(slug);
          } else {
            openAppWindow(slug);
          }
        },
        closeApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win && typeof win.closeWindow === 'function') win.closeWindow();
        },
        minimizeApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win && typeof win.setMinimized === 'function') win.setMinimized(true);
        },
        maximizeApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win && typeof win.toggleMaximize === 'function') win.toggleMaximize();
        },
        closeAllApps: function () {
          Array.from(openAppWindows.values()).forEach(function (win) {
            if (win && typeof win.closeWindow === 'function') win.closeWindow();
          });
        },
        tileWindows: function () {
          const wins = Array.from(openAppWindows.values()).filter(function (w) { return w && !w.isMinimized && w.frame; });
          if (!wins.length) return;
          const taskbarEl = document.getElementById('retro-taskbar');
          const taskbarRect = taskbarEl ? taskbarEl.getBoundingClientRect() : null;
          const taskbarH = taskbarRect && taskbarRect.height > 0 ? Math.round(taskbarRect.height) : 36;
          const vw = window.innerWidth || 1024;
          const vh = Math.max(120, (window.innerHeight || 768) - taskbarH);
          const minTileW = 140;
          const minTileH = 96;
          const cols = Math.max(1, Math.min(Math.ceil(Math.sqrt(wins.length)), Math.floor(vw / minTileW) || 1));
          const rows = Math.ceil(wins.length / cols);
          const cw = Math.max(Math.min(minTileW, vw), Math.floor(vw / cols));
          const ch = Math.max(Math.min(minTileH, vh), Math.floor(vh / rows));
          const needsVerticalCascade = (rows * ch) > vh;
          const maxTop = Math.max(0, vh - ch);
          const stepY = needsVerticalCascade && rows > 1 ? Math.max(0, Math.floor(maxTop / (rows - 1))) : ch;
          wins.forEach(function (w, i) {
            if (w.isMaximized || w.frame.classList.contains('is-maximized')) {
              w.isMaximized = false;
              w.prevRect = null;
              w.frame.classList.remove('is-maximized');
              const maxBtn = w.frame.querySelector('.win-ctrl-max');
              if (maxBtn) maxBtn.setAttribute('aria-pressed', 'false');
            }
            w.frame.classList.add('is-tiled');
            const c = i % cols;
            const r = Math.floor(i / cols);
            const left = Math.min(c * cw, Math.max(0, vw - cw));
            const top = Math.min(r * stepY, maxTop);
            w.frame.style.left = left + 'px';
            w.frame.style.top = top + 'px';
            w.frame.style.width = cw + 'px';
            w.frame.style.height = ch + 'px';
          });
        },
        openManager: function () { openAppManagerWindow(); },
        openMarketplace: function () { openMarketplaceWindow(); },
        openCalendar: function (date) {
          window.dispatchEvent(new CustomEvent('carnsi:open-calendar', { detail: date ? { date: date } : {} }));
        },
        openNugget: function (nuggetId) {
          openNuggetApp(nuggetId);
        },
        openSiteExporter: function (versionId) {
          openSiteExporterApp(versionId);
        },
        sendToApp: function (slug, message) {
          const win = openAppWindows.get(slug);
          if (!win || !win.iframe || !win.iframe.contentWindow) return false;
          win.iframe.contentWindow.postMessage(message, trustedOrigin);
          return true;
        }
      });
    }

    if (window.CarnSiHubAI && typeof window.CarnSiHubAI.registerShell === 'function') {
      window.CarnSiHubAI.registerShell({
        listApps: function () {
          return (state.apps || []).map(function (a) {
            return {
              slug: a.slug,
              title: a.customTitle || a.title || a.name || a.slug,
              description: a.description || '',
              tags: Array.isArray(a.tags) ? a.tags.slice() : [],
              installed: !isAppHidden(a.slug),
              isOpen: openAppWindows.has(a.slug)
            };
          });
        },
        isAppInstalled: function (slug) {
          const s = String(slug || '').trim().toLowerCase();
          if (!s) return false;
          if (isProtectedSystemApp(s)) return true;
          const found = (state.apps || []).some(function (a) { return a && a.slug === s; });
          return found && !isAppHidden(s);
        },
        installApp: function (slug) {
          const s = String(slug || '').trim().toLowerCase();
          const found = (state.apps || []).find(function (a) { return a && a.slug === s; });
          if (!found) {
            const err = new Error('Unknown app: ' + s);
            err.code = 'NOT_FOUND';
            throw err;
          }
          if (!isAppHidden(s)) {
            return {
              slug: s,
              installed: true,
              alreadyInstalled: true,
              kind: isInstalledApp(found) ? 'custom' : 'built-in'
            };
          }
          setAppHidden(s, false);
          return {
            slug: s,
            installed: true,
            alreadyInstalled: false,
            kind: 'built-in'
          };
        },
        uninstallApp: async function (slug) {
          const s = String(slug || '').trim().toLowerCase();
          if (isProtectedSystemApp(s)) {
            const err = new Error('System management apps cannot be uninstalled.');
            err.code = 'FORBIDDEN';
            throw err;
          }
          const found = (state.apps || []).find(function (a) { return a && a.slug === s; });
          if (!found) {
            const err = new Error('Unknown app: ' + s);
            err.code = 'NOT_FOUND';
            throw err;
          }
          if (isInstalledApp(found)) {
            await uninstallInstalledApp(s);
            return { slug: s, installed: false, kind: 'custom' };
          }
          setAppHidden(s, true);
          return { slug: s, installed: false, kind: 'built-in' };
        },
        openApp: function (slug) { openAppWindow(slug); },
        focusApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win) {
            if (win.isMinimized && typeof win.setMinimized === 'function') win.setMinimized(false);
            focusWindow(slug);
          } else {
            openAppWindow(slug);
          }
        },
        closeApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win && typeof win.closeWindow === 'function') win.closeWindow();
        },
        sendToApp: function (slug, message) {
          const win = openAppWindows.get(slug);
          if (!win || !win.iframe || !win.iframe.contentWindow) return false;
          win.iframe.contentWindow.postMessage(message, trustedOrigin);
          return true;
        }
      });
    }

    if (window.RCGlobalSearch && typeof window.RCGlobalSearch.registerShell === 'function') {
      window.RCGlobalSearch.registerShell({
        listApps: function () {
          return (state.apps || []).map(function (a) {
            return {
              slug: a.slug,
              title: a.customTitle || a.title || a.name || a.slug,
              description: a.description || '',
              tags: Array.isArray(a.tags) ? a.tags.slice() : [],
              entry: a.entry || 'index.html',
              fileCount: typeof a.fileCount === 'number' ? a.fileCount : null,
              installed: !isAppHidden(a.slug),
              isOpen: openAppWindows.has(a.slug)
            };
          });
        },
        openApp: function (slug) { openAppWindow(slug); },
        focusApp: function (slug) {
          const win = openAppWindows.get(slug);
          if (win) {
            if (win.isMinimized && typeof win.setMinimized === 'function') win.setMinimized(false);
            focusWindow(slug);
          } else {
            openAppWindow(slug);
          }
        },
        openCodeWindow: function (rawPath, content) { openCodeWindow(rawPath, content); },
        openPreviewWindow: function (rawPath, contentOverride) { openPreviewWindow(rawPath, contentOverride); },
        openFilesWindow: function (pushUpFrom, initialPath) { openFilesWindow(pushUpFrom || null, initialPath || null); },
        openAppManagerWindow: function (pushUpFrom, initialTab) { openAppManagerWindow(pushUpFrom || null, initialTab || null); },
        getRepoFiles: function (bypassCache) { return loadFilesRepoTree(Boolean(bypassCache)); },
        readRepoFile: function (relPath, branch) { return fetchRepoFileText(relPath, branch || 'main', new Map()); },
        isBinaryPath: function (name) { return FILES_BINARY_EXT_RE.test(String(name || '')); },
        closeMenus: function () {
          cancelMetaShellTimer();
          closeAllMenus();
        }
      });
    }

    startAppStatsTracking();
    startActivityMonitoring();
    syncTaskbarWindows();
    initTaskbarClock();
    renderClientBrowserInfo();
    renderClientIp();
    restorePersistedLogLines();
    window.addEventListener('pagehide', function () {
      persistLogToLocalStorage();
      flushLogToVirtualFiles();
    });
    window.addEventListener('beforeunload', function () {
      persistLogToLocalStorage();
      flushLogToVirtualFiles();
    });
    window.addEventListener('carnsi:auth-changed', function () {
      persistLogToLocalStorage();
      flushLogToVirtualFiles();
      currentLogFilePath = null;
      restorePersistedLogLines();
      notifyLogListeners();
    });
    addLog('APPS.EXE initialized on ' + (window.location.origin || 'local'));
    scanApplications(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootDesktopHub);
  } else {
    bootDesktopHub();
  }
})();
