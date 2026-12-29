/* ==========================================================================
   apps/site-exporter/exporter-engine.js
   Zero-dependency UMD engine for cataloging site files into collapsible
   sections/pieces, applying export presets, building custom ZIP entry sets,
   resolving GitHub repository archive URLs, and serializing selection profiles.
   UMD: window.RCSiteExporterEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSiteExporterEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var REPO_OWNER = 'RileyCarney';
  var REPO_NAME = 'rileycarney.github.io';
  var REPO_SLUG = REPO_OWNER + '/' + REPO_NAME;
  var CONFIG_FILE_PATH = 'apps/blank-site-config.js';
  var SNAPSHOT_FILE_PATH = 'site-db-snapshot.js';
  var DEFAULT_BRANCH_ID = 'latest';

  var ALL_STYLES = Object.freeze(['classic', 'classic-dark', 'blueprint', 'minimalism', 'editorial']);
  var BLANK_STYLES = Object.freeze(['classic', 'classic-dark']);

  var STYLE_LABELS = Object.freeze({
    'classic': '1996 Classic',
    'classic-dark': '1996 Classic Dark',
    'blueprint': 'Blueprint',
    'minimalism': 'Minimalism',
    'editorial': 'Editorial'
  });

  var APP_TITLES = Object.freeze({
    'agent-context-studio': 'Agent Context Studio',
    'amazon-returns': 'Amazon Returns',
    'c2pa-verifier': 'C2PA Verifier',
    'calendar': 'Calendar',
    'dashboard-design': 'Dashboard Design',
    'education': 'Education',
    'general-design': 'General Design',
    'har-analyzer': '.har Analyzer',
    'icon-design': 'Icon Design',
    'local-media-studio': 'Media Studio',
    'local-sql-bench': 'Local SQL Bench',
    'music-player': 'Music Player',
    'nugget': 'Nugget',
    'paint': 'Paint',
    'passkey-lab': 'Passkey Lab',
    'password-manager': 'Password Manager',
    'pinball': 'Pinball',
    'rc-travel': 'Travel Planner',
    'rc-typing': 'Typist (WPM)',
    'site-exporter': 'Site Exporter',
    'solitaire': 'Solitaire',
    'testing': 'Testing',
    'to-do-list': 'To do',
    'website-design': 'Website Design'
  });

  var SYSTEM_SUBDIR_TITLES = Object.freeze({
    'achievements': 'Achievements',
    'ai': 'AI Runtime & Adapters',
    'app-manager': 'App Manager',
    'auth': 'Auth & IAM',
    'browser': 'Browser Runtime',
    'crypto': 'Cryptography & Drives',
    'marketplace': 'Marketplace',
    'mascot': 'Ri Mascot / NPCs',
    'shell': 'Shell & Terminal'
  });

  var SITE_CORE_GROUPS = [
    { id: 'landing', title: 'Landing & Shared Assets', description: 'Root index, loader, landing page scripts/styles, and assets/' },
    { id: 'start-up', title: 'Start-Up Sequence', description: 'BIOS boot animation under start-up/' },
    { id: 'portfolio', title: 'Portfolio / CV', description: 'Resume and portfolio site under portfolio/' },
    { id: 'site-cache', title: 'Service Worker & Cache Engine', description: 'sw.js, site-manifest.json, and cache/restore helpers' },
    { id: 'docs-seo', title: 'Docs, Manifests & Specs', description: 'llms*.txt, openapi.json, sitemap*.xml, CHANGELOG.md, .well-known/' }
  ];

  var EXCLUDED_APP_DIRS = Object.freeze({
    'system': true,
    'previews': true,
    'test': true,
    '.archive': true
  });

  function normalizeRepoPath(rawPath) {
    return String(rawPath || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '');
  }

  function isSafeRepoPath(repoPath) {
    if (!repoPath || repoPath.endsWith('/')) return false;
    var parts = repoPath.split('/');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i] || parts[i] === '..' || parts[i] === '.') return false;
    }
    return true;
  }

  function slugToTitle(slug) {
    if (APP_TITLES[slug]) return APP_TITLES[slug];
    return String(slug || '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map(function (word) { return word.charAt(0).toUpperCase() + word.slice(1); })
      .join(' ');
  }

  function systemDirToTitle(sub) {
    if (SYSTEM_SUBDIR_TITLES[sub]) return SYSTEM_SUBDIR_TITLES[sub];
    return slugToTitle(sub);
  }

  function getFileSize(file) {
    if (!file) return 0;
    if (typeof file.size === 'number' && isFinite(file.size) && file.size >= 0) {
      return file.size;
    }
    var raw = file.buffer !== undefined ? file.buffer : file.data;
    if (raw && typeof raw.byteLength === 'number') return raw.byteLength;
    if (typeof raw === 'string') return raw.length;
    return 0;
  }

  function getFileBytes(file) {
    if (!file) return new Uint8Array(0);
    var raw = file.buffer !== undefined ? file.buffer : file.data;
    if (raw instanceof Uint8Array) return raw;
    if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
    if (ArrayBuffer.isView(raw)) {
      return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    }
    if (typeof raw === 'string') {
      return new TextEncoder().encode(raw);
    }
    return new Uint8Array(0);
  }

  function classifyFile(repoPath) {
    var parts = repoPath.split('/');
    var top = parts[0];

    if (top === 'apps') {
      if (parts.length === 2) {
        return { sectionId: 'desktop-hub', groupId: 'hub-core', groupTitle: 'Hub Core Files', groupDesc: 'Direct files under apps/ (index.html, apps.js, apps.css, loader, store, telemetry)' };
      }
      var second = parts[1];
      if (second === 'previews') {
        return { sectionId: 'desktop-hub', groupId: 'hub-previews', groupTitle: 'App Preview Cards', groupDesc: 'Preview SVG graphics under apps/previews/' };
      }
      if (second === 'system') {
        if (parts.length === 3) {
          return { sectionId: 'system', groupId: 'system-core', groupTitle: 'System Core Modules', groupDesc: 'Shared system scripts directly under apps/system/*.js' };
        }
        var sub = parts[2];
        return {
          sectionId: 'system',
          groupId: 'system/' + sub,
          groupTitle: systemDirToTitle(sub),
          groupDesc: 'apps/system/' + sub + '/'
        };
      }
      if (EXCLUDED_APP_DIRS[String(second).toLowerCase()]) {
        return null;
      }
      return {
        sectionId: 'applications',
        groupId: 'app/' + second,
        groupTitle: slugToTitle(second),
        groupDesc: 'apps/' + second + '/',
        appSlug: second
      };
    }

    if (top === 'start-up') {
      return { sectionId: 'site-core', groupId: 'start-up' };
    }
    if (top === 'portfolio') {
      return { sectionId: 'site-core', groupId: 'portfolio' };
    }
    if (top === 'assets') {
      return { sectionId: 'site-core', groupId: 'landing' };
    }
    if (
      repoPath === 'sw.js' ||
      repoPath === 'site-manifest.json' ||
      repoPath === 'css/site-cache.css' ||
      repoPath === 'js/site-cache.js' ||
      repoPath === 'js/site-db-restore.js' ||
      repoPath === 'js/blank-site-export.js'
    ) {
      return { sectionId: 'site-core', groupId: 'site-cache' };
    }
    if (
      repoPath === 'index.html' ||
      repoPath === 'css/landing.css' ||
      repoPath === 'css/loader.css' ||
      repoPath === 'js/landing.js' ||
      repoPath === 'js/loader.js'
    ) {
      return { sectionId: 'site-core', groupId: 'landing' };
    }
    if (
      top === '.well-known' ||
      repoPath === 'llms.txt' ||
      repoPath === 'llms-full.txt' ||
      repoPath === 'openapi.json' ||
      repoPath === 'CHANGELOG.md' ||
      /^sitemap.*\.xml$/i.test(repoPath)
    ) {
      return { sectionId: 'site-core', groupId: 'docs-seo' };
    }
    // Any other root/top-level file belongs under docs-seo
    return { sectionId: 'site-core', groupId: 'docs-seo' };
  }

  function categorizeSiteFiles(files) {
    var list = Array.isArray(files) ? files : [];
    var sectionOrder = [
      { id: 'site-core', title: 'Site Core', description: 'Landing page, start-up sequence, portfolio, caching engine, and manifests', groups: [], totalFiles: 0, totalBytes: 0 },
      { id: 'desktop-hub', title: 'Desktop Hub', description: 'Main /apps/ desktop shell and app preview thumbnails', groups: [], totalFiles: 0, totalBytes: 0 },
      { id: 'system', title: 'System Subsystems', description: 'Core OS-like modules under apps/system/', groups: [], totalFiles: 0, totalBytes: 0 },
      { id: 'applications', title: 'Applications', description: 'Individual apps under apps/<slug>/', groups: [], totalFiles: 0, totalBytes: 0 }
    ];
    var sectionMap = Object.create(null);
    var groupMaps = Object.create(null);
    for (var s = 0; s < sectionOrder.length; s++) {
      sectionMap[sectionOrder[s].id] = sectionOrder[s];
      groupMaps[sectionOrder[s].id] = Object.create(null);
    }

    // Seed site-core group metadata in stable order
    for (var cg = 0; cg < SITE_CORE_GROUPS.length; cg++) {
      var meta = SITE_CORE_GROUPS[cg];
      groupMaps['site-core'][meta.id] = {
        id: meta.id,
        sectionId: 'site-core',
        title: meta.title,
        description: meta.description,
        files: [],
        totalBytes: 0
      };
      sectionMap['site-core'].groups.push(groupMaps['site-core'][meta.id]);
    }

    var seen = Object.create(null);
    var allFiles = [];

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry || !entry.path) continue;
      var repoPath = normalizeRepoPath(entry.path);
      if (!isSafeRepoPath(repoPath)) continue;
      if (repoPath === CONFIG_FILE_PATH || repoPath === SNAPSHOT_FILE_PATH) continue;
      if (seen[repoPath]) continue;

      var info = classifyFile(repoPath);
      if (!info) continue;
      seen[repoPath] = true;

      var size = getFileSize(entry);
      var sec = sectionMap[info.sectionId];
      var gMap = groupMaps[info.sectionId];
      var group = gMap[info.groupId];
      if (!group) {
        group = {
          id: info.groupId,
          sectionId: info.sectionId,
          title: info.groupTitle || info.groupId,
          description: info.groupDesc || '',
          appSlug: info.appSlug || null,
          files: [],
          totalBytes: 0
        };
        gMap[info.groupId] = group;
        sec.groups.push(group);
      }

      var fileRecord = { path: repoPath, size: size, sectionId: info.sectionId, groupId: info.groupId };
      group.files.push(fileRecord);
      group.totalBytes += size;
      sec.totalFiles += 1;
      sec.totalBytes += size;
      allFiles.push(fileRecord);
    }

    // Remove empty seeded site-core groups
    sectionMap['site-core'].groups = sectionMap['site-core'].groups.filter(function (g) {
      return g.files.length > 0;
    });

    // Sort files in every group
    for (var si = 0; si < sectionOrder.length; si++) {
      var secObj = sectionOrder[si];
      for (var gi = 0; gi < secObj.groups.length; gi++) {
        secObj.groups[gi].files.sort(function (a, b) {
          return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
        });
      }
      if (secObj.id === 'desktop-hub') {
        secObj.groups.sort(function (a, b) {
          if (a.id === 'hub-core') return -1;
          if (b.id === 'hub-core') return 1;
          return a.title.localeCompare(b.title);
        });
      } else if (secObj.id === 'system') {
        secObj.groups.sort(function (a, b) {
          if (a.id === 'system-core') return -1;
          if (b.id === 'system-core') return 1;
          return a.title.localeCompare(b.title);
        });
      } else if (secObj.id === 'applications') {
        secObj.groups.sort(function (a, b) {
          return a.title.localeCompare(b.title);
        });
      }
    }

    return {
      sections: sectionOrder,
      files: allFiles,
      totalFiles: allFiles.length,
      totalBytes: allFiles.reduce(function (sum, f) { return sum + f.size; }, 0)
    };
  }

  function isMinimalHubPath(repoPath) {
    if (repoPath === 'assets/LogoReduced.jpg' || repoPath.indexOf('assets/') === 0) return true;
    if (repoPath === 'css/loader.css' || repoPath === 'js/loader.js') return true;
    var parts = repoPath.split('/');
    if (parts[0] !== 'apps') return false;
    // Direct hub files
    if (parts.length === 2) return true;
    if (parts[1] !== 'system') return false;
    // Direct system scripts (except design-style-catalog.js)
    if (parts.length === 3) {
      return repoPath !== 'apps/system/design-style-catalog.js';
    }
    var sub = parts[2];
    return (
      sub === 'auth' ||
      sub === 'crypto' ||
      sub === 'app-manager' ||
      sub === 'marketplace' ||
      sub === 'shell'
    );
  }

  function applyPreset(files, presetId, blankExport) {
    var list = Array.isArray(files) ? files : [];
    var preset = String(presetId || 'full').toLowerCase();
    var selected = new Set();

    var shouldIncludeBlank = (blankExport && typeof blankExport.shouldIncludeInBlankSite === 'function')
      ? blankExport.shouldIncludeInBlankSite
      : function (repoPath) {
          if (repoPath === SNAPSHOT_FILE_PATH) return false;
          if (repoPath === 'apps/system/design-style-catalog.js') return false;
          if (repoPath.indexOf('apps/system/mascot/') === 0) return false;
          var parts = repoPath.split('/');
          if (parts[0] === 'apps') {
            if (parts.length === 2) return true;
            if (parts[1] === 'system') return true;
            return false;
          }
          return true;
        };

    for (var i = 0; i < list.length; i++) {
      var entry = list[i];
      if (!entry || !entry.path) continue;
      var p = normalizeRepoPath(entry.path);
      if (!isSafeRepoPath(p)) continue;
      if (p === CONFIG_FILE_PATH || p === SNAPSHOT_FILE_PATH) continue;

      if (preset === 'blank') {
        if (shouldIncludeBlank(p)) selected.add(p);
      } else if (preset === 'minimal-hub') {
        if (isMinimalHubPath(p)) selected.add(p);
      } else {
        // 'full' or fallback
        selected.add(p);
      }
    }

    if (preset === 'blank') {
      return {
        preset: 'blank',
        selectedPaths: selected,
        includeDbSnapshot: false,
        includeNpcs: false,
        allowedStyles: BLANK_STYLES.slice(),
        injectSiteConfig: true
      };
    }

    if (preset === 'minimal-hub') {
      return {
        preset: 'minimal-hub',
        selectedPaths: selected,
        includeDbSnapshot: false,
        includeNpcs: false,
        allowedStyles: BLANK_STYLES.slice(),
        injectSiteConfig: true
      };
    }

    return {
      preset: 'full',
      selectedPaths: selected,
      includeDbSnapshot: true,
      includeNpcs: true,
      allowedStyles: ALL_STYLES.slice(),
      injectSiteConfig: false
    };
  }

  function normalizeStyles(styles) {
    var list = Array.isArray(styles) ? styles : [];
    var seen = Object.create(null);
    var out = ['classic'];
    seen.classic = true;
    for (var i = 0; i < list.length; i++) {
      var s = String(list[i] || '').trim().toLowerCase();
      if (!s || seen[s]) continue;
      if (ALL_STYLES.indexOf(s) !== -1) {
        seen[s] = true;
        out.push(s);
      }
    }
    return out;
  }

  function buildCustomExportEntries(files, options, deps) {
    var list = Array.isArray(files) ? files : [];
    var opts = options && typeof options === 'object' ? options : {};
    var dep = deps && typeof deps === 'object' ? deps : {};
    var blankExport = dep.blankExport || null;
    var dbTransfer = dep.dbTransfer || null;
    var restoreScriptBuffer = dep.restoreScriptBuffer || null;

    var selectedSet = new Set();
    if (opts.selectedPaths instanceof Set) {
      opts.selectedPaths.forEach(function (p) {
        var np = normalizeRepoPath(p);
        if (np) selectedSet.add(np);
      });
    } else if (Array.isArray(opts.selectedPaths)) {
      for (var s = 0; s < opts.selectedPaths.length; s++) {
        var np = normalizeRepoPath(opts.selectedPaths[s]);
        if (np) selectedSet.add(np);
      }
    } else {
      for (var k = 0; k < list.length; k++) {
        if (list[k] && list[k].path) selectedSet.add(normalizeRepoPath(list[k].path));
      }
    }

    var includeNpcs = opts.includeNpcs !== false;
    var includeDbSnapshot = Boolean(opts.includeDbSnapshot);
    var allowedStyles = normalizeStyles(
      Array.isArray(opts.allowedStyles) && opts.allowedStyles.length > 0
        ? opts.allowedStyles
        : ALL_STYLES
    );
    var allStylesSelected = allowedStyles.length === ALL_STYLES.length;
    var hasExtraDesignStyles = allowedStyles.some(function (st) {
      return st === 'blueprint' || st === 'minimalism' || st === 'editorial';
    });

    // Determine distinct non-system app slugs in the full input vs selected set
    var allAppSlugs = new Set();
    var includedAppSlugs = new Set();
    for (var a = 0; a < list.length; a++) {
      var rawP = list[a] && list[a].path ? normalizeRepoPath(list[a].path) : '';
      var parts = rawP.split('/');
      if (parts[0] === 'apps' && parts.length >= 3 && !EXCLUDED_APP_DIRS[parts[1].toLowerCase()]) {
        allAppSlugs.add(parts[1]);
        if (selectedSet.has(rawP)) {
          includedAppSlugs.add(parts[1]);
        }
      }
    }

    var isSubsetOfApps = includedAppSlugs.size < allAppSlugs.size;
    var isBlankPreset = opts.preset === 'blank';
    var injectSiteConfig = opts.injectSiteConfig !== undefined
      ? Boolean(opts.injectSiteConfig)
      : (isBlankPreset || !includeNpcs || !allStylesSelected || isSubsetOfApps);

    var includedAppsArray = Array.from(includedAppSlugs).sort();
    var systemAppsOnly = includedAppsArray.length === 0;

    var decoder = new TextDecoder('utf-8');
    var encoder = new TextEncoder();
    var seen = Object.create(null);
    var entries = [];
    var hasRestoreScript = false;

    for (var i = 0; i < list.length; i++) {
      var file = list[i];
      if (!file || !file.path) continue;
      var filePath = normalizeRepoPath(file.path);
      if (!isSafeRepoPath(filePath)) continue;
      if (filePath === CONFIG_FILE_PATH || filePath === SNAPSHOT_FILE_PATH) continue;
      if (!selectedSet.has(filePath)) continue;
      if (seen[filePath]) continue;

      if (!includeNpcs && filePath.indexOf('apps/system/mascot/') === 0) continue;
      if (!hasExtraDesignStyles && filePath === 'apps/system/design-style-catalog.js') continue;

      seen[filePath] = true;
      if (filePath === 'js/site-db-restore.js') hasRestoreScript = true;

      var bytes = getFileBytes(file);

      if (filePath === 'index.html') {
        var rootHtml = decoder.decode(bytes);
        if (includeDbSnapshot && dbTransfer && typeof dbTransfer.injectDbRestoreIntoHtml === 'function') {
          rootHtml = dbTransfer.injectDbRestoreIntoHtml(rootHtml, '');
        }
        entries.push({ path: filePath, data: encoder.encode(rootHtml) });
      } else if (filePath === 'apps/index.html') {
        var appsHtml = decoder.decode(bytes);
        if (!includeNpcs && blankExport && typeof blankExport.patchBlankAppsHtml === 'function') {
          appsHtml = blankExport.patchBlankAppsHtml(appsHtml);
        } else if (injectSiteConfig && !/blank-site-config\.js/i.test(appsHtml)) {
          var cfgTag = '<script src="blank-site-config.js"></script>';
          if (/<script\b[^>]*src=["']system\/no-zoom\.js[^"']*["'][^>]*><\/script>/i.test(appsHtml)) {
            appsHtml = appsHtml.replace(
              /([ \t]*)(<script\b[^>]*src=["']system\/no-zoom\.js[^"']*["'][^>]*><\/script>)/i,
              '$1' + cfgTag + '\n$1$2'
            );
          } else if (/<\/head\s*>/i.test(appsHtml)) {
            appsHtml = appsHtml.replace(/<\/head\s*>/i, '  ' + cfgTag + '\n</head>');
          } else {
            appsHtml = cfgTag + '\n' + appsHtml;
          }
        }
        if (includeDbSnapshot && dbTransfer && typeof dbTransfer.injectDbRestoreIntoHtml === 'function') {
          appsHtml = dbTransfer.injectDbRestoreIntoHtml(appsHtml, '../');
        }
        entries.push({ path: filePath, data: encoder.encode(appsHtml) });
      } else if (filePath === 'apps/system/shell/index.html') {
        var shellHtml = decoder.decode(bytes);
        if (injectSiteConfig && blankExport && typeof blankExport.patchBlankShellHtml === 'function') {
          shellHtml = blankExport.patchBlankShellHtml(shellHtml);
        }
        entries.push({ path: filePath, data: encoder.encode(shellHtml) });
      } else if (filePath === 'apps/apps.css') {
        if (!allStylesSelected && blankExport && typeof blankExport.patchAppsCssForStyles === 'function') {
          var patchedCss = blankExport.patchAppsCssForStyles(decoder.decode(bytes), allowedStyles);
          entries.push({ path: filePath, data: encoder.encode(patchedCss) });
        } else if (!allStylesSelected && blankExport && typeof blankExport.patchBlankAppsCss === 'function') {
          var fallbackCss = blankExport.patchBlankAppsCss(decoder.decode(bytes));
          entries.push({ path: filePath, data: encoder.encode(fallbackCss) });
        } else {
          entries.push({ path: filePath, data: bytes });
        }
      } else {
        entries.push({ path: filePath, data: bytes });
      }
    }

    if (includeDbSnapshot && dbTransfer && typeof dbTransfer.buildSnapshotScript === 'function') {
      var snapData = opts.snapshot || { version: 1, localStorage: {}, indexedDB: {} };
      var snapScript = dbTransfer.buildSnapshotScript(snapData);
      entries.push({ path: SNAPSHOT_FILE_PATH, data: encoder.encode(snapScript) });
      if (!hasRestoreScript && restoreScriptBuffer) {
        entries.push({ path: 'js/site-db-restore.js', data: getFileBytes({ buffer: restoreScriptBuffer }) });
      }
    }

    if (injectSiteConfig) {
      var allPaths = entries.map(function (e) { return e.path; });
      allPaths.push(CONFIG_FILE_PATH);
      allPaths.sort();

      var cfgScript = '';
      if (blankExport && typeof blankExport.buildSiteConfigScript === 'function') {
        cfgScript = blankExport.buildSiteConfigScript({
          blank: isBlankPreset,
          customExport: !isBlankPreset,
          noNpcs: !includeNpcs,
          systemAppsOnly: systemAppsOnly,
          allowedStyles: allowedStyles,
          includedApps: systemAppsOnly ? undefined : includedAppsArray,
          files: allPaths
        });
      } else if (blankExport && typeof blankExport.buildBlankSiteConfigScript === 'function') {
        cfgScript = blankExport.buildBlankSiteConfigScript(allPaths);
      }
      if (cfgScript) {
        entries.push({ path: CONFIG_FILE_PATH, data: encoder.encode(cfgScript) });
      }
    }

    entries.sort(function (a, b) {
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });

    return entries;
  }

  function sanitizeFilenamePart(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export';
  }

  function shortSha(sha) {
    return sha ? String(sha).slice(0, 7) : '';
  }

  function resolveRepoZipRef(version, latestKnown) {
    if (version && typeof version.commit === 'string' && /^[0-9a-f]{7,40}$/i.test(version.commit.trim())) {
      return version.commit.trim();
    }
    if (version && typeof version.gitBranch === 'string' && version.gitBranch.trim() && version.gitBranch.trim() !== DEFAULT_BRANCH_ID) {
      return version.gitBranch.trim();
    }
    if (version && typeof version.branch === 'string' && version.branch.trim() && version.branch.trim() !== DEFAULT_BRANCH_ID) {
      return version.branch.trim();
    }
    if (latestKnown && typeof latestKnown.commit === 'string' && /^[0-9a-f]{7,40}$/i.test(latestKnown.commit.trim())) {
      return latestKnown.commit.trim();
    }
    return 'main';
  }

  function buildRepoZipUrl(ref) {
    var safeRef = String(ref || 'main').trim() || 'main';
    return 'https://github.com/' + REPO_SLUG + '/archive/' + encodeURIComponent(safeRef) + '.zip';
  }

  function buildRepoZipFilename(ref) {
    var safeRef = String(ref || 'main').trim() || 'main';
    return REPO_NAME + '-' + safeRef.replace(/[^A-Za-z0-9._-]+/g, '-') + '.zip';
  }

  function buildExportFilename(version, preset, exportedAt) {
    var datePart = '';
    try {
      var d = exportedAt ? new Date(exportedAt) : new Date();
      if (!Number.isNaN(d.getTime())) {
        datePart = d.toISOString().slice(0, 10);
      }
    } catch (_err) {
      datePart = '';
    }
    var presetTag = sanitizeFilenamePart(preset || 'custom');
    if (presetTag === 'full') presetTag = 'export';
    if (version && (version.branch || version.id)) {
      var branchPart = sanitizeFilenamePart(version.branch || version.id);
      var shaPart = sanitizeFilenamePart(version.shortCommit || shortSha(version.commit) || datePart || 'snapshot');
      return 'carnsi-site-' + presetTag + '-' + branchPart + '-' + shaPart + '.zip';
    }
    return 'carnsi-site-' + presetTag + '-' + (datePart || 'snapshot') + '.zip';
  }

  function serializeSelectionProfile(state) {
    var s = state && typeof state === 'object' ? state : {};
    var selectedArr = s.selectedPaths instanceof Set
      ? Array.from(s.selectedPaths)
      : (Array.isArray(s.selectedPaths) ? s.selectedPaths.slice() : []);
    selectedArr = selectedArr.map(normalizeRepoPath).filter(Boolean).sort();

    var profile = {
      schema: 'carnsi-site-export-profile',
      version: 1,
      savedAt: new Date().toISOString(),
      preset: String(s.preset || 'custom'),
      includeDbSnapshot: Boolean(s.includeDbSnapshot),
      includeNpcs: s.includeNpcs !== false,
      injectSiteConfig: Boolean(s.injectSiteConfig),
      allowedStyles: normalizeStyles(s.allowedStyles || ALL_STYLES),
      filename: typeof s.filename === 'string' ? s.filename : '',
      selectedPaths: selectedArr
    };
    return JSON.stringify(profile, null, 2);
  }

  function parseSelectionProfile(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      throw new Error('Profile file is empty.');
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_err) {
      throw new Error('Invalid JSON in export profile.');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Export profile must be a JSON object.');
    }
    if (parsed.schema && parsed.schema !== 'carnsi-site-export-profile') {
      throw new Error('Unsupported export profile schema: ' + String(parsed.schema));
    }
    var paths = Array.isArray(parsed.selectedPaths)
      ? parsed.selectedPaths.map(normalizeRepoPath).filter(isSafeRepoPath)
      : [];
    return {
      preset: typeof parsed.preset === 'string' ? parsed.preset : 'custom',
      includeDbSnapshot: Boolean(parsed.includeDbSnapshot),
      includeNpcs: parsed.includeNpcs !== false,
      injectSiteConfig: Boolean(parsed.injectSiteConfig),
      allowedStyles: normalizeStyles(parsed.allowedStyles || ALL_STYLES),
      filename: typeof parsed.filename === 'string' ? parsed.filename : '',
      selectedPaths: new Set(paths)
    };
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  return {
    REPO_OWNER: REPO_OWNER,
    REPO_NAME: REPO_NAME,
    REPO_SLUG: REPO_SLUG,
    CONFIG_FILE_PATH: CONFIG_FILE_PATH,
    SNAPSHOT_FILE_PATH: SNAPSHOT_FILE_PATH,
    ALL_STYLES: ALL_STYLES,
    BLANK_STYLES: BLANK_STYLES,
    STYLE_LABELS: STYLE_LABELS,
    categorizeSiteFiles: categorizeSiteFiles,
    applyPreset: applyPreset,
    buildCustomExportEntries: buildCustomExportEntries,
    resolveRepoZipRef: resolveRepoZipRef,
    buildRepoZipUrl: buildRepoZipUrl,
    buildRepoZipFilename: buildRepoZipFilename,
    buildExportFilename: buildExportFilename,
    serializeSelectionProfile: serializeSelectionProfile,
    parseSelectionProfile: parseSelectionProfile,
    formatBytes: formatBytes
  };
});
