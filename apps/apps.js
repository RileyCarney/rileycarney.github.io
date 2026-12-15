/* ==========================================================================
   carn.si/apps/ — Dynamic Application Hub Discovery & Runner Engine
   Zero external dependencies. Discovers any subdirectory under ./apps/ via:
     1. GitHub Git Trees API (live zero-config discovery on GitHub Pages)
     2. Same-origin site link crawler (../index.html for local / unpushed apps)
     3. Same-origin HTML introspection (live <title>, <meta>, payload, latency)
   ========================================================================== */

(function () {
  'use strict';

  const REPO_CONFIG = {
    owner: 'RileyCarney',
    repo: 'rileycarney.github.io',
    branches: ['HEAD', 'main', 'website'],
    appsDir: 'apps',
    excludedDirs: ['apps/.Archive'],
    cacheKey: 'carnsi_apps_hub_tree_v1',
    cacheTtlMs: 5 * 60 * 1000
  };

  // Optional display name overrides per application slug
  const APP_TITLES = {
    'dashboard-design': 'Dashboard Design',
    'website-design': 'Website Design',
    'general-design': 'General Design',
    'har-analyzer': '.har Analyzer',
    'rc-travel': 'Travel Planner',
    'rc-typing': 'Typist (WPM)'
  };

  // Optional display description overrides per application slug
  const APP_DESCRIPTIONS = {
    'dashboard-design': 'A .HTML displaying dashboards, with each having their own SKILL.md file.',
    'website-design': 'A .HTML displaying websites, with each having their own SKILL.md file.',
    'general-design': 'A .HTML displaying design styles across many disciplines, with each having their own SKILL.md file.',
    'har-analyzer': 'An application that takes an imported .har file and displays it neatly within an .HTML form.',
    'rc-travel': 'An organizational tool for travel planning.',
    'rc-typing': 'An application where users can practice their typing and encrypt documents.'
  };

  // Category tags per application slug
  const APP_TAGS = {
    'dashboard-design': ['AI', 'UI', 'skill.md'],
    'website-design': ['AI', 'UI', 'skill.md'],
    'general-design': ['AI', 'UI', 'skill.md'],
    'har-analyzer': ['Data Science', 'IT'],
    'rc-travel': ['Application', 'Organization'],
    'rc-typing': ['Application']
  };

  const PREVIEW_VIEWPORT_W = 1280;
  const PREVIEW_VIEWPORT_H = 800;

  // Used only if all live discovery mechanisms return zero apps (e.g. offline file://)
  const OFFLINE_FALLBACK_APPS = [
    { slug: 'dashboard-design', entry: '100_dashboard_designs.html', source: 'FALLBACK' },
    { slug: 'website-design', entry: '100_website_designs.html', source: 'FALLBACK' },
    { slug: 'general-design', entry: 'general_designs.html', source: 'FALLBACK' },
    { slug: 'har-analyzer', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'rc-travel', entry: 'index.html', source: 'FALLBACK' },
    { slug: 'rc-typing', entry: 'index.html', source: 'FALLBACK' }
  ];

  const state = {
    apps: [],
    selectedSlug: null,
    mountedSlug: null,
    filterText: '',
    sortKey: 'name',
    sortDir: 'asc',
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
    winBody: document.getElementById('retro-win-body'),
    winMinimize: document.getElementById('win-minimize'),
    winMaximize: document.getElementById('win-maximize'),
    aboutPanel: document.getElementById('about-panel'),
    closeAboutBtn: document.getElementById('close-about-btn'),
    kpiCount: document.getElementById('kpi-count'),
    kpiCountDelta: document.getElementById('kpi-count-delta'),
    kpiHealth: document.getElementById('kpi-health'),
    kpiHealthDelta: document.getElementById('kpi-health-delta'),
    kpiLatency: document.getElementById('kpi-latency'),
    kpiLatencyDelta: document.getElementById('kpi-latency-delta'),
    kpiPayload: document.getElementById('kpi-payload'),
    kpiPayloadDelta: document.getElementById('kpi-payload-delta'),
    filterInput: document.getElementById('app-filter'),
    sortSelect: document.getElementById('app-sort'),
    sortDirBtn: document.getElementById('app-sort-dir'),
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
    statusMem: document.getElementById('status-mem')
  };

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */

  function nowStamp() {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  }

  function addLog(message) {
    state.logLines.push('[' + nowStamp() + '] ' + message);
    if (state.logLines.length > 40) {
      state.logLines = state.logLines.slice(-40);
    }
    if (dom.discoveryLog) {
      dom.discoveryLog.textContent = state.logLines.join('\n');
      dom.discoveryLog.scrollTop = dom.discoveryLog.scrollHeight;
    }
  }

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

  function getAppGitHubUrl(app) {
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
        const resp = await fetch(url, {
          headers: { Accept: 'application/vnd.github+json' },
          cache: bypassCache ? 'no-store' : 'default',
          referrerPolicy: 'no-referrer'
        });

        if (resp.status === 403) {
          addLog('GitHub API rate limit reached (HTTP 403); falling back to local discovery');
          return { apps: [], label: null };
        }
        if (!resp.ok) {
          addLog('Branch ' + branch + ' returned HTTP ' + resp.status);
          continue;
        }

        const data = await resp.json();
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
      const resp = await fetch('../index.html', { cache: 'no-cache' });
      if (!resp.ok) {
        addLog('Site crawl skipped (../index.html HTTP ' + resp.status + ')');
        return { apps: [], label: null };
      }

      const html = await resp.text();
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

  async function introspectApp(seed) {
    const isFileProtocol = window.location.protocol === 'file:';
    const cleanEntry = !isFileProtocol && /(?:^|\/)index\.html$/i.test(seed.entry)
      ? seed.entry.replace(/index\.html$/i, '')
      : seed.entry;
    const relUrl = './' + seed.slug + '/' + cleanEntry;
    const record = {
      slug: seed.slug,
      entry: seed.entry,
      url: relUrl,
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
    try {
      const resp = await fetch(relUrl, { cache: 'no-cache' });
      const html = await resp.text();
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
        const mResp = await fetch('./' + seed.slug + '/app.json', { cache: 'no-cache' });
        if (mResp.ok) {
          const manifest = await mResp.json();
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

  async function scanApplications(bypassCache) {
    setStatus('Scanning ./apps/ directory...');
    dom.rescanBtn.disabled = true;

    const merged = new Map();
    const activeSources = [];

    // Run GitHub Tree API and local site-link crawler in parallel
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
    }

    const candidates = Array.from(merged.values());
    addLog('Introspecting ' + candidates.length + ' discovered application(s)...');

    const probed = await Promise.all(candidates.map(introspectApp));
    state.apps = probed;
    state.discoverySources = activeSources;
    state.lastScanDate = new Date();

    if (!state.selectedSlug || !state.apps.some(function (a) { return a.slug === state.selectedSlug; })) {
      const sorted = getVisibleApps();
      state.selectedSlug = sorted.length > 0 ? sorted[0].slug : null;
    }

    dom.rescanBtn.disabled = false;
    if (dom.statusScanTime) {
      dom.statusScanTime.textContent = 'SCAN: ' + nowStamp();
    }

    renderAll(Boolean(bypassCache));

    setStatus('Ready');
    addLog('Scan complete: ' + state.apps.length + ' apps ready.');

    // Auto-mount if ?app=<slug> is present in query string
    const params = new URLSearchParams(window.location.search);
    const requestedSlug = params.get('app');
    if (requestedSlug && !state.mountedSlug) {
      const target = state.apps.find(function (a) { return a.slug === requestedSlug; });
      if (target) {
        mountApp(target.slug, false);
      }
    }
  }

  /* --------------------------------------------------------------------------
     Filtering & Sorting
     -------------------------------------------------------------------------- */

  function getVisibleApps() {
    const q = state.filterText.trim().toLowerCase();
    let list = state.apps.slice();

    if (q) {
      list = list.filter(function (app) {
        const hay = [app.title, app.slug, app.entry, app.description, app.source, app.cspNote, (app.tags || []).join(' ')]
          .join(' ')
          .toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }

    const dir = state.sortDir === 'desc' ? -1 : 1;
    list.sort(function (a, b) {
      switch (state.sortKey) {
        case 'size': {
          const av = a.entryBytes != null ? a.entryBytes : -1;
          const bv = b.entryBytes != null ? b.entryBytes : -1;
          return (av - bv) * dir;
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

    return list;
  }

  /* --------------------------------------------------------------------------
     Rendering: KPI Strip, Raw HTML Table, Launch Menu, Inspector, Stepped SVG
     -------------------------------------------------------------------------- */

  function renderAll(forceReloadPreviews) {
    renderKpis();
    renderTable(forceReloadPreviews);
    renderInspector();
    renderSteppedTelemetryChart();
  }

  function renderKpis() {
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

    dom.kpiCount.textContent = String(total);
    dom.kpiCountDelta.textContent = state.discoverySources.join(' + ') || 'Idle';

    dom.kpiHealth.textContent = okApps.length + ' / ' + total + ' OK';
    const pct = total > 0 ? Math.round((okApps.length / total) * 100) : 0;
    dom.kpiHealthDelta.textContent = pct + '% reachable';

    if (latencies.length > 0) {
      const avg = latencies.reduce(function (s, v) { return s + v; }, 0) / latencies.length;
      const min = Math.min.apply(null, latencies);
      const max = Math.max.apply(null, latencies);
      dom.kpiLatency.textContent = Math.round(avg) + ' ms';
      dom.kpiLatencyDelta.textContent = 'Range: ' + Math.round(min) + '–' + Math.round(max) + ' ms';
    } else {
      dom.kpiLatency.textContent = 'N/A';
      dom.kpiLatencyDelta.textContent = window.location.protocol === 'file:' ? 'Local file mode' : 'No probes';
    }

    dom.kpiPayload.textContent = payloadBytes > 0 ? formatBytes(payloadBytes) : '-- KB';
    dom.kpiPayloadDelta.textContent =
      totalFiles > 0 ? totalFiles + ' files across ' + total + ' directories' : total + ' HTML entry docs';

    if (dom.statusMem) {
      const memBytes = state.apps.reduce(function (sum, a) {
        if (typeof a.folderBytes === 'number') return sum + a.folderBytes;
        if (typeof a.entryBytes === 'number') return sum + a.entryBytes;
        return sum;
      }, 0);
      const memState =
        total === 0 ? 'EMPTY' : okApps.length === total ? 'OK' : okApps.length + '/' + total + ' OK';
      dom.statusMem.textContent = 'MEM: ' + (memBytes > 0 ? formatBytes(memBytes) : '--') + ' ' + memState;
    }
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
    if (dom.actionOpenTab) dom.actionOpenTab.href = app.url;
    if (dom.actionOpenGit) dom.actionOpenGit.href = getAppGitHubUrl(app);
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

  function armPreviewLoad(entry, url) {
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
    entry.url = url;

    entry.safetyTimer = window.setTimeout(function () {
      if (entry.loadSeq !== seq) return;
      entry.safetyTimer = null;
      entry.media.classList.add('is-ready');
      updatePreviewScale(entry.media, entry.iframe);
    }, 4000);

    entry.iframe.src = url;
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
    iframe.setAttribute('loading', 'eager');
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
      iframe: iframe,
      titleLink: titleLink,
      descEl: descEl,
      flagsEl: flagsEl,
      url: null,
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
      armPreviewLoad(entry, app.url);
    }
  }

  function renderTable(forceReloadPreviews) {
    const emptyEl = ensureGridEmptyEl();
    const visible = getVisibleApps();
    dom.filterCount.textContent = visible.length + ' / ' + state.apps.length + ' apps';

    // Sync toolbar sort controls
    if (dom.sortSelect && ['name', 'size', 'slug', 'latency'].indexOf(state.sortKey) !== -1) {
      dom.sortSelect.value = state.sortKey;
    }
    if (dom.sortDirBtn) {
      const isAsc = state.sortDir !== 'desc';
      dom.sortDirBtn.textContent = isAsc ? '▲ Asc' : '▼ Desc';
      dom.sortDirBtn.setAttribute('aria-pressed', isAsc ? 'false' : 'true');
      dom.sortDirBtn.title = isAsc
        ? 'Sort direction: Ascending (click to toggle)'
        : 'Sort direction: Descending (click to toggle)';
    }

    const activeSlugs = new Set(state.apps.map(function (a) { return a.slug; }));
    Array.from(cardRegistry.keys()).forEach(function (slug) {
      if (!activeSlugs.has(slug)) {
        const old = cardRegistry.get(slug);
        if (previewResizeObserver) {
          previewResizeObserver.unobserve(old.media);
        }
        if (old.safetyTimer !== null) clearTimeout(old.safetyTimer);
        if (old.settleTimer !== null) clearTimeout(old.settleTimer);
        old.card.remove();
        cardRegistry.delete(slug);
      }
    });

    state.apps.forEach(function (app) {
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
      emptyEl.textContent = state.apps.length === 0
        ? 'No applications discovered under ./apps/.'
        : 'No applications match filter "' + state.filterText + '".';
      emptyEl.hidden = false;
    } else {
      emptyEl.hidden = true;
    }

    requestAnimationFrame(updateAllPreviewScales);
    renderActionsMenu();
  }

  function renderInspector() {
    const app = state.apps.find(function (a) { return a.slug === state.selectedSlug; });
    if (!app) {
      dom.inspectorSlug.textContent = 'none';
      return;
    }

    dom.inspectorSlug.textContent = './' + app.slug + '/';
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
      ['Security', app.cspNote],
      [
        'Status',
        (app.httpStatus != null ? 'HTTP ' + app.httpStatus : '--') +
          (app.latencyMs != null ? ' (' + formatMs(app.latencyMs) + ')' : '')
      ],
      ['Discovery', app.sourceDetail]
    ];

    dom.inspectorTbody.textContent = '';
    rows.forEach(function (pair) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = pair[0];
      const td = document.createElement('td');
      td.className = 'mono';
      td.textContent = pair[1];
      tr.appendChild(th);
      tr.appendChild(td);
      dom.inspectorTbody.appendChild(tr);
    });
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

  function renderSteppedTelemetryChart() {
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
      dom.chartWrap.textContent = '';
      dom.chartWrap.appendChild(emptySvg);
      dom.chartCaption.textContent = 'No rows available.';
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

    dom.chartWrap.textContent = '';
    dom.chartWrap.appendChild(svg);
    dom.chartCaption.textContent =
      'Mean Entry Payload: ' +
      meanKb.toFixed(1) +
      ' KB | Peak: ' +
      Math.max.apply(null, kbValues).toFixed(1) +
      ' KB | Plotted Apps: ' +
      apps.length;
  }

  /* --------------------------------------------------------------------------
     Embedded Application Runner
     -------------------------------------------------------------------------- */

  function mountApp(slug, scrollToRunner) {
    const app = state.apps.find(function (a) { return a.slug === slug; });
    if (!app) return;

    state.selectedSlug = app.slug;
    state.mountedSlug = app.slug;

    dom.runnerTitle.textContent = app.title;
    dom.runnerUrl.textContent = app.url;
    dom.runnerOpenTab.href = app.url;
    dom.runnerIframe.title = app.title + ' — Embedded Application';
    dom.runnerIframe.src = app.url;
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
    state.mountedSlug = null;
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
     Export Helpers (CSV / DB / JSON / MD)
     -------------------------------------------------------------------------- */

  function flashCopyButton(btn, success) {
    if (!btn) return;
    if (!btn.dataset.defaultTitle) {
      btn.dataset.defaultTitle = btn.getAttribute('title') || '';
    }
    if (!btn.dataset.defaultLabel) {
      btn.dataset.defaultLabel = btn.getAttribute('aria-label') || '';
    }
    if (btn._copyTimer) {
      clearTimeout(btn._copyTimer);
    }
    if (success) {
      btn.classList.add('is-copied');
      btn.setAttribute('title', 'Copied!');
      btn.setAttribute('aria-label', 'Copied!');
    }
    btn._copyTimer = setTimeout(function () {
      btn.classList.remove('is-copied');
      btn.setAttribute('title', btn.dataset.defaultTitle);
      btn.setAttribute('aria-label', btn.dataset.defaultLabel);
      btn._copyTimer = null;
    }, 1500);
  }

  function copyTextToClipboard(text, btn, onDone) {
    const fallbackCopy = function () {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (_err) {
        ok = false;
      }
      document.body.removeChild(ta);
      return ok;
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        flashCopyButton(btn, true);
        if (onDone) onDone(true);
      }).catch(function () {
        const ok = fallbackCopy();
        flashCopyButton(btn, ok);
        if (onDone) onDone(ok);
      });
    } else {
      const ok = fallbackCopy();
      flashCopyButton(btn, ok);
      if (onDone) onDone(ok);
    }
  }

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

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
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

  function sanitizeCsvCell(val) {
    const str = val != null ? String(val) : '';
    return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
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

  function escapeMdCell(val) {
    return (val != null ? String(val) : '')
      .replace(/\r?\n/g, ' ')
      .replace(/\|/g, '\\|');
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

  function encodeSqliteVarint(value) {
    const bytes = [];
    let v = Math.floor(Number(value));
    if (v < 0 || !isFinite(v)) v = 0;
    bytes.unshift(v & 0x7f);
    v = Math.floor(v / 128);
    while (v > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    return bytes;
  }

  function encodeSqliteRecord(values, textEncoder) {
    const serialTypes = [];
    const bodyParts = [];
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (val === null || val === undefined) {
        serialTypes.push(encodeSqliteVarint(0));
      } else if (typeof val === 'number' && isFinite(val) && Math.floor(val) === val) {
        const n = val;
        if (n >= -128 && n <= 127) {
          serialTypes.push(encodeSqliteVarint(1));
          bodyParts.push(new Uint8Array([n & 0xff]));
        } else if (n >= -32768 && n <= 32767) {
          serialTypes.push(encodeSqliteVarint(2));
          const b = new Uint8Array(2);
          new DataView(b.buffer).setInt16(0, n, false);
          bodyParts.push(b);
        } else if (n >= -2147483648 && n <= 2147483647) {
          serialTypes.push(encodeSqliteVarint(4));
          const b = new Uint8Array(4);
          new DataView(b.buffer).setInt32(0, n, false);
          bodyParts.push(b);
        } else {
          const encoded = textEncoder.encode(String(n));
          serialTypes.push(encodeSqliteVarint(encoded.length * 2 + 13));
          bodyParts.push(encoded);
        }
      } else {
        const encoded = textEncoder.encode(String(val));
        serialTypes.push(encodeSqliteVarint(encoded.length * 2 + 13));
        bodyParts.push(encoded);
      }
    }

    let typesLen = 0;
    for (let i = 0; i < serialTypes.length; i++) typesLen += serialTypes[i].length;
    let headerSize = typesLen + 1;
    let headerSizeVarint = encodeSqliteVarint(headerSize);
    while (typesLen + headerSizeVarint.length !== headerSize) {
      headerSize = typesLen + headerSizeVarint.length;
      headerSizeVarint = encodeSqliteVarint(headerSize);
    }

    let bodyLen = 0;
    for (let i = 0; i < bodyParts.length; i++) bodyLen += bodyParts[i].length;
    const record = new Uint8Array(headerSize + bodyLen);
    let offset = 0;
    record.set(headerSizeVarint, offset);
    offset += headerSizeVarint.length;
    for (let i = 0; i < serialTypes.length; i++) {
      record.set(serialTypes[i], offset);
      offset += serialTypes[i].length;
    }
    for (let i = 0; i < bodyParts.length; i++) {
      record.set(bodyParts[i], offset);
      offset += bodyParts[i].length;
    }
    return record;
  }

  function buildSqliteCatalogDb(apps) {
    const PAGE_SIZE = 4096;
    const textEncoder = new TextEncoder();
    const pages = [];
    const allocPage = function () {
      const p = new Uint8Array(PAGE_SIZE);
      pages.push(p);
      return pages.length; // 1-based page number
    };

    // Reserve page 1 (file header + sqlite_master) and page 2 (applications root placeholder)
    const page1No = allocPage();
    void page1No;

    const createSql =
      'CREATE TABLE applications (' +
      'slug TEXT, title TEXT, entry TEXT, entryBytes INTEGER, ' +
      'latencyMs INTEGER, httpStatus INTEGER, cspNote TEXT, source TEXT, description TEXT' +
      ')';

    const maxLocalLeaf = PAGE_SIZE - 35;
    const minLocalLeaf = Math.floor(((PAGE_SIZE - 12) * 32) / 255) - 23;

    const writeOverflow = function (bytes) {
      const chunkSize = PAGE_SIZE - 4;
      let nextPage = 0;
      for (let start = Math.floor((bytes.length - 1) / chunkSize) * chunkSize; start >= 0; start -= chunkSize) {
        const pageNo = allocPage();
        const page = pages[pageNo - 1];
        new DataView(page.buffer).setUint32(0, nextPage, false);
        page.set(bytes.subarray(start, Math.min(start + chunkSize, bytes.length)), 4);
        nextPage = pageNo;
      }
      return nextPage;
    };

    const makeLeafCell = function (rowid, payload) {
      const pLenVar = encodeSqliteVarint(payload.length);
      const rowidVar = encodeSqliteVarint(rowid);
      let localPayload = payload;
      let overflowPtr = null;
      if (payload.length > maxLocalLeaf) {
        const k = minLocalLeaf + ((payload.length - minLocalLeaf) % (PAGE_SIZE - 4));
        const localLen = k <= maxLocalLeaf ? k : minLocalLeaf;
        localPayload = payload.subarray(0, localLen);
        const overflowNo = writeOverflow(payload.subarray(localLen));
        overflowPtr = new Uint8Array(4);
        new DataView(overflowPtr.buffer).setUint32(0, overflowNo, false);
      }
      const total = pLenVar.length + rowidVar.length + localPayload.length + (overflowPtr ? 4 : 0);
      const cell = new Uint8Array(total);
      let off = 0;
      cell.set(pLenVar, off); off += pLenVar.length;
      cell.set(rowidVar, off); off += rowidVar.length;
      cell.set(localPayload, off); off += localPayload.length;
      if (overflowPtr) cell.set(overflowPtr, off);
      return cell;
    };

    const buildLeafPages = function (cellsWithRowid, existingPageNo) {
      const result = [];
      let currentCells = [];
      let contentUsed = 0;
      let headerOffset = 0;

      const flush = function (pageNo) {
        const pNo = pageNo || allocPage();
        const page = pages[pNo - 1];
        const dv = new DataView(page.buffer);
        let cellTop = PAGE_SIZE;
        page[headerOffset] = 0x0d; // leaf table b-tree
        dv.setUint16(headerOffset + 1, 0, false);
        dv.setUint16(headerOffset + 3, currentCells.length, false);
        let maxRowid = 0;
        for (let i = 0; i < currentCells.length; i++) {
          const item = currentCells[i];
          cellTop -= item.cell.length;
          page.set(item.cell, cellTop);
          dv.setUint16(headerOffset + 8 + i * 2, cellTop, false);
          if (item.rowid > maxRowid) maxRowid = item.rowid;
        }
        dv.setUint16(headerOffset + 5, currentCells.length ? cellTop : PAGE_SIZE, false);
        page[headerOffset + 7] = 0;
        result.push({ pageNo: pNo, maxRowid: maxRowid });
        currentCells = [];
        contentUsed = 0;
      };

      for (let i = 0; i < cellsWithRowid.length; i++) {
        const item = cellsWithRowid[i];
        const needed = 8 + (currentCells.length + 1) * 2 + contentUsed + item.cell.length;
        if (currentCells.length > 0 && needed > PAGE_SIZE) {
          flush(result.length === 0 ? existingPageNo : 0);
        }
        currentCells.push(item);
        contentUsed += item.cell.length;
      }
      flush(result.length === 0 ? existingPageNo : 0);
      return result;
    };

    const appCells = apps.map(function (app, idx) {
      const rowid = idx + 1;
      const values = [
        app.slug != null ? String(app.slug) : null,
        app.title != null ? String(app.title) : null,
        app.entry != null ? String(app.entry) : null,
        typeof app.entryBytes === 'number' && isFinite(app.entryBytes) ? Math.round(app.entryBytes) : null,
        typeof app.latencyMs === 'number' && isFinite(app.latencyMs) ? Math.round(app.latencyMs) : null,
        typeof app.httpStatus === 'number' && isFinite(app.httpStatus) ? Math.round(app.httpStatus) : null,
        app.cspNote != null ? String(app.cspNote) : null,
        app.source != null ? String(app.source) : null,
        app.description != null ? String(app.description) : null
      ];
      return { rowid: rowid, cell: makeLeafCell(rowid, encodeSqliteRecord(values, textEncoder)) };
    });

    const leafPages = buildLeafPages(appCells, 0);
    let tableRootPageNo = leafPages[0].pageNo;

    // Build interior b-tree page(s) if table spans multiple leaf pages
    let level = leafPages;
    while (level.length > 1) {
      const nextLevel = [];
      let idx = 0;
      while (idx < level.length) {
        const pNo = allocPage();
        const page = pages[pNo - 1];
        const dv = new DataView(page.buffer);
        const cells = [];
        let contentUsed = 0;
        while (idx < level.length - 1) {
          const child = level[idx];
          const keyVar = encodeSqliteVarint(child.maxRowid);
          const cellLen = 4 + keyVar.length;
          if (12 + (cells.length + 1) * 2 + contentUsed + cellLen > PAGE_SIZE) {
            break;
          }
          const cell = new Uint8Array(cellLen);
          new DataView(cell.buffer).setUint32(0, child.pageNo, false);
          cell.set(keyVar, 4);
          cells.push({ cell: cell, maxRowid: child.maxRowid });
          contentUsed += cellLen;
          idx++;
        }
        const rightChild = level[idx];
        idx++;
        page[0] = 0x05; // interior table b-tree
        dv.setUint16(1, 0, false);
        dv.setUint16(3, cells.length, false);
        let cellTop = PAGE_SIZE;
        for (let i = 0; i < cells.length; i++) {
          cellTop -= cells[i].cell.length;
          page.set(cells[i].cell, cellTop);
          dv.setUint16(12 + i * 2, cellTop, false);
        }
        dv.setUint16(5, cells.length ? cellTop : PAGE_SIZE, false);
        page[7] = 0;
        dv.setUint32(8, rightChild.pageNo, false);
        nextLevel.push({ pageNo: pNo, maxRowid: rightChild.maxRowid });
      }
      level = nextLevel;
    }
    tableRootPageNo = level[0].pageNo;

    // Write sqlite_master entry into page 1
    const masterRecord = encodeSqliteRecord(
      ['table', 'applications', 'applications', tableRootPageNo, createSql],
      textEncoder
    );
    const masterCell = makeLeafCell(1, masterRecord);
    const p1 = pages[0];
    const p1View = new DataView(p1.buffer);
    const magic = textEncoder.encode('SQLite format 3\0');
    p1.set(magic, 0);
    p1View.setUint16(16, PAGE_SIZE, false);
    p1[18] = 1; // write version
    p1[19] = 1; // read version
    p1[20] = 0; // reserved
    p1[21] = 64; // max embedded payload fraction
    p1[22] = 32; // min embedded payload fraction
    p1[23] = 32; // leaf payload fraction
    p1View.setUint32(24, 1, false); // file change counter
    p1View.setUint32(28, pages.length, false); // db size in pages
    p1View.setUint32(32, 0, false); // first freelist trunk
    p1View.setUint32(36, 0, false); // freelist count
    p1View.setUint32(40, 1, false); // schema cookie
    p1View.setUint32(44, 4, false); // schema format
    p1View.setUint32(48, 0, false); // default cache size
    p1View.setUint32(52, 0, false); // largest root b-tree page
    p1View.setUint32(56, 1, false); // UTF-8 encoding
    p1View.setUint32(60, 0, false); // user version
    p1View.setUint32(64, 0, false); // incremental vacuum
    p1View.setUint32(68, 0, false); // application id
    p1View.setUint32(92, 1, false); // version-valid-for
    p1View.setUint32(96, 3045000, false); // sqlite version number

    const masterHdr = 100;
    const masterCellTop = PAGE_SIZE - masterCell.length;
    p1[masterHdr] = 0x0d; // leaf table b-tree
    p1View.setUint16(masterHdr + 1, 0, false);
    p1View.setUint16(masterHdr + 3, 1, false); // 1 row
    p1View.setUint16(masterHdr + 5, masterCellTop, false);
    p1[masterHdr + 7] = 0;
    p1View.setUint16(masterHdr + 8, masterCellTop, false);
    p1.set(masterCell, masterCellTop);

    const out = new Uint8Array(pages.length * PAGE_SIZE);
    for (let i = 0; i < pages.length; i++) {
      out.set(pages[i], i * PAGE_SIZE);
    }
    return out;
  }

  function exportDb() {
    const dbBytes = buildSqliteCatalogDb(state.apps);
    downloadFile('carnsi-apps-catalog.db', dbBytes, 'application/x-sqlite3');
    addLog('Exported carnsi-apps-catalog.db');
  }

  /* --------------------------------------------------------------------------
     Menu Bar & Event Wiring
     -------------------------------------------------------------------------- */

  function closeAllMenus() {
    document.querySelectorAll('.menu-trigger').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.menu-submenu-trigger').forEach(function (btn) {
      btn.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.menu-dropdown').forEach(function (menu) {
      menu.hidden = true;
    });
    if (dom.appActionsBtn) {
      dom.appActionsBtn.setAttribute('aria-expanded', 'false');
    }
  }

  function setAboutOpen(isOpen) {
    dom.aboutPanel.hidden = !isOpen;
    if (isOpen && dom.closeAboutBtn) {
      dom.closeAboutBtn.focus();
    }
  }

  function wireEvents() {
    // Window controls
    dom.winMinimize.addEventListener('click', function () {
      const collapsed = !dom.winBody.hidden;
      dom.winBody.hidden = collapsed;
      dom.winMinimize.setAttribute('aria-pressed', String(collapsed));
    });

    dom.winMaximize.addEventListener('click', function () {
      const maximized = dom.stage.classList.toggle('is-maximized');
      dom.winMaximize.setAttribute('aria-pressed', String(maximized));
    });

    initCloseTransition();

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
      if (!e.target.closest('.menu-item-wrap, .toolbar-menu-wrap')) {
        closeAllMenus();
      }
    });

    // Menu actions & submenu behavior
    document.querySelectorAll('.menu-submenu-wrap').forEach(function (wrap) {
      const subTrigger = wrap.querySelector('.menu-submenu-trigger');
      const subMenu = wrap.querySelector('.menu-submenu');
      if (!subTrigger || !subMenu) return;

      const setSubOpen = function (isOpen) {
        subMenu.hidden = !isOpen;
        subTrigger.setAttribute('aria-expanded', String(isOpen));
      };

      wrap.addEventListener('mouseenter', function () {
        setSubOpen(true);
      });
      wrap.addEventListener('mouseleave', function () {
        setSubOpen(false);
      });
      subTrigger.addEventListener('click', function (e) {
        e.stopPropagation();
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

    // Filter & sort controls
    dom.filterInput.addEventListener('input', function () {
      state.filterText = dom.filterInput.value;
      renderTable();
      renderSteppedTelemetryChart();
    });

    dom.sortSelect.addEventListener('change', function () {
      state.sortKey = dom.sortSelect.value || 'name';
      renderTable();
      renderSteppedTelemetryChart();
    });

    if (dom.sortDirBtn) {
      dom.sortDirBtn.addEventListener('click', function () {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        renderTable();
        renderSteppedTelemetryChart();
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
          mountApp(state.selectedSlug, true);
        }
      });
    }

    if (dom.actionOpenTab) {
      dom.actionOpenTab.addEventListener('click', function () {
        closeAllMenus();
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

      // Let direct anchor clicks navigate normally
      if (e.target.closest('a')) return;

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
      mountApp(card.getAttribute('data-slug'), true);
    });

    dom.appsGrid.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('a, button')) return;
      const card = e.target.closest('.app-card[data-slug]');
      if (!card) return;
      e.preventDefault();
      state.selectedSlug = card.getAttribute('data-slug');
      renderTable();
      renderInspector();
      renderSteppedTelemetryChart();
    });

    // Runner bar buttons
    dom.runnerReload.addEventListener('click', function () {
      if (state.mountedSlug) {
        const current = dom.runnerIframe.src;
        dom.runnerIframe.src = current;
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

    window.addEventListener('resize', function () {
      updateAllPreviewScales();
      renderClientBrowserInfo();
    });
    window.addEventListener('online', renderClientBrowserInfo);
    window.addEventListener('offline', renderClientBrowserInfo);

    if (dom.toggleIpBtn) {
      dom.toggleIpBtn.addEventListener('click', function () {
        state.clientIpRevealed = !state.clientIpRevealed;
        if (state.clientIpRevealed && !state.clientIp && state.clientIpError) {
          fetchClientIp();
        }
        renderClientIp();
      });
    }

    // Keyboard shortcuts: "/" focuses filter, "Escape" closes menus and modal
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeAllMenus();
        if (!dom.aboutPanel.hidden) {
          setAboutOpen(false);
        }
      } else if (
        e.key === '/' &&
        dom.aboutPanel.hidden &&
        document.activeElement !== dom.filterInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        dom.filterInput.focus();
        dom.filterInput.select();
      }
    });
  }

  function handleMenuAction(action) {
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
      case 'toggle-telemetry': {
        const nextHidden = !dom.telemetrySection.hidden;
        if (dom.logClientSection) dom.logClientSection.hidden = nextHidden;
        dom.telemetrySection.hidden = nextHidden;
        if (dom.kpiSection) dom.kpiSection.hidden = nextHidden;
        break;
      }
      case 'toggle-about':
        setAboutOpen(dom.aboutPanel.hidden);
        break;
      default:
        break;
    }
  }

  /* --------------------------------------------------------------------------
     Bootstrap
     -------------------------------------------------------------------------- */

  function initCloseTransition() {
    const closeTransition = document.getElementById('close-transition');
    const winFrame = document.getElementById('retro-win-frame');
    if (!closeTransition || !winFrame) return;

    const aperture = closeTransition.querySelector('.close-transition-aperture');
    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let isClosing = false;
    let fallbackTimer = null;

    const markReturnTransition = function () {
      try {
        sessionStorage.setItem(
          'carnsi_return_transition',
          JSON.stringify({ ts: Date.now() })
        );
      } catch (_err) {
        // Ignore storage errors
      }
      try {
        window.name = 'carnsi_return_transition:' + Date.now();
      } catch (_err) {
        // Ignore window.name errors
      }
    };

    const startCloseTransition = function (e, targetHref, isReturnToLanding) {
      if (
        isClosing ||
        !targetHref ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      if (prefersReducedMotion) {
        if (isReturnToLanding) {
          markReturnTransition();
        }
        return;
      }

      e.preventDefault();
      isClosing = true;
      closeAllMenus();

      let didNavigate = false;

      const onTransitionEnd = function (te) {
        if (te.target !== aperture) return;
        if (te.propertyName === 'transform') {
          navigateNow();
        }
      };

      const navigateNow = function () {
        if (didNavigate) return;
        didNavigate = true;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        if (aperture) {
          aperture.removeEventListener('transitionend', onTransitionEnd);
        }
        if (isReturnToLanding) {
          markReturnTransition();
        }
        window.location.href =
          window.location.protocol === 'file:' && targetHref.endsWith('/')
            ? targetHref + 'index.html'
            : targetHref;
      };

      if (aperture) {
        const rect = winFrame.getBoundingClientRect();
        aperture.style.left = rect.left + rect.width / 2 + 'px';
        aperture.style.top = rect.top + 'px';
        aperture.style.width = rect.width + 'px';
        aperture.style.height = rect.height + 'px';
        void aperture.offsetWidth;
        aperture.addEventListener('transitionend', onTransitionEnd);
      }

      document.body.classList.add('is-closing-to-landing');
      closeTransition.classList.add('is-active');

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (aperture) {
            aperture.style.removeProperty('left');
            aperture.style.removeProperty('top');
            aperture.style.removeProperty('width');
            aperture.style.removeProperty('height');
          }
          closeTransition.classList.add('is-closing');
        });
      });

      fallbackTimer = window.setTimeout(navigateNow, 760);
    };

    document.querySelectorAll('a[href="../"], a[href="../index.html"]').forEach(function (link) {
      link.addEventListener('click', function (e) {
        startCloseTransition(e, link.getAttribute('href') || '../', true);
      });
    });

    if (dom.appsGrid) {
      dom.appsGrid.addEventListener('click', function (e) {
        const link = e.target.closest('a.app-title-link[href]');
        if (!link || link.target === '_blank') return;
        startCloseTransition(e, link.getAttribute('href'), false);
      });
    }

    window.addEventListener('pageshow', function () {
      isClosing = false;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      document.body.classList.remove('is-closing-to-landing');
      closeTransition.classList.remove('is-active', 'is-closing');
      if (aperture) {
        aperture.style.removeProperty('left');
        aperture.style.removeProperty('top');
        aperture.style.removeProperty('width');
        aperture.style.removeProperty('height');
      }
    });
  }

  function runLandingArrivalHandoff(scanPromise) {
    const root = document.documentElement;
    if (!root.classList.contains('is-arriving-from-landing')) return;

    const arrivalFrame = document.getElementById('arrival-frame');
    const winFrame = document.getElementById('retro-win-frame');

    try {
      sessionStorage.removeItem('carnsi_enter_transition');
    } catch (_err) {
      // Ignore storage errors
    }

    if (!arrivalFrame || !winFrame) {
      root.classList.remove('is-arriving-from-landing');
      return;
    }

    let cleanedUp = false;
    let resizeObserver = null;
    const syncToWinFrame = function () {
      const targetRect = winFrame.getBoundingClientRect();
      arrivalFrame.style.left = targetRect.left + 'px';
      arrivalFrame.style.top = targetRect.top + 'px';
      arrivalFrame.style.width = targetRect.width + 'px';
      arrivalFrame.style.height = targetRect.height + 'px';
    };

    const cleanup = function () {
      if (cleanedUp) return;
      cleanedUp = true;
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      root.classList.remove('is-arriving-from-landing');
      root.classList.remove('is-arriving-settling');
      root.style.removeProperty('--arrive-left');
      root.style.removeProperty('--arrive-top');
      root.style.removeProperty('--arrive-width');
      root.style.removeProperty('--arrive-height');
      arrivalFrame.style.removeProperty('left');
      arrivalFrame.style.removeProperty('top');
      arrivalFrame.style.removeProperty('width');
      arrivalFrame.style.removeProperty('height');
    };

    const maxWait = new Promise(function (resolve) {
      window.setTimeout(resolve, 180);
    });

    Promise.race([scanPromise.catch(function () {}), maxWait]).then(function () {
      if (cleanedUp) return;
      requestAnimationFrame(function () {
        if (cleanedUp) return;
        syncToWinFrame();
        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(syncToWinFrame);
          resizeObserver.observe(winFrame);
        }
        root.classList.add('is-arriving-settling');
        window.setTimeout(cleanup, 400);
      });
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

  function renderClientBrowserInfo() {
    const ua = navigator.userAgent || '';
    if (dom.clientBrowser) {
      dom.clientBrowser.textContent = parseBrowserName(ua);
    }
    if (dom.clientPlatform) {
      dom.clientPlatform.textContent = parseOsName(ua);
    }
    if (dom.clientDisplay) {
      const dpr = window.devicePixelRatio ? '@' + Number(window.devicePixelRatio.toFixed(2)) + 'x' : '';
      const vp = window.innerWidth + 'x' + window.innerHeight;
      const scr = window.screen ? window.screen.width + 'x' + window.screen.height : '--';
      dom.clientDisplay.textContent = vp + ' (screen ' + scr + (dpr ? ' ' + dpr : '') + ')';
    }
    if (dom.clientLocale) {
      let tz = '';
      try {
        tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch (_err) {
        tz = '';
      }
      const lang = navigator.language || '--';
      dom.clientLocale.textContent = tz ? lang + ' / ' + tz : lang;
    }
    if (dom.clientNetwork) {
      const parts = [navigator.onLine ? 'Online' : 'Offline'];
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (conn && conn.effectiveType) {
        parts.push(String(conn.effectiveType).toUpperCase());
      }
      if (typeof navigator.hardwareConcurrency === 'number') {
        parts.push(navigator.hardwareConcurrency + ' cores');
      }
      dom.clientNetwork.textContent = parts.join(' | ');
    }
    if (dom.clientUa) {
      dom.clientUa.textContent = ua || '--';
    }
  }

  function getClientInfoPayload() {
    return {
      ipAddress: dom.toggleIpBtn ? dom.toggleIpBtn.textContent : '***.***.***.***',
      ipRevealed: Boolean(state.clientIpRevealed),
      browser: dom.clientBrowser ? dom.clientBrowser.textContent : '--',
      platform: dom.clientPlatform ? dom.clientPlatform.textContent : '--',
      display: dom.clientDisplay ? dom.clientDisplay.textContent : '--',
      locale: dom.clientLocale ? dom.clientLocale.textContent : '--',
      network: dom.clientNetwork ? dom.clientNetwork.textContent : '--',
      userAgent: dom.clientUa ? dom.clientUa.textContent : '--'
    };
  }

  function renderClientIp() {
    if (!dom.toggleIpBtn) return;
    if (!state.clientIpRevealed) {
      dom.toggleIpBtn.textContent = '***.***.***.***';
      dom.toggleIpBtn.setAttribute('aria-pressed', 'false');
      dom.toggleIpBtn.title = 'Click to reveal IP address';
      return;
    }
    dom.toggleIpBtn.setAttribute('aria-pressed', 'true');
    dom.toggleIpBtn.title = 'Click to hide IP address';
    if (state.clientIp) {
      dom.toggleIpBtn.textContent = state.clientIp;
    } else if (state.clientIpError) {
      dom.toggleIpBtn.textContent = 'Unavailable';
    } else {
      dom.toggleIpBtn.textContent = 'Fetching...';
    }
  }

  async function fetchClientIp() {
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

  document.addEventListener('DOMContentLoaded', function () {
    wireEvents();
    renderClientBrowserInfo();
    renderClientIp();
    fetchClientIp();
    addLog('APPS.EXE initialized on ' + (window.location.origin || 'local'));
    const scanPromise = scanApplications(false);
    runLandingArrivalHandoff(scanPromise);
  });
})();
