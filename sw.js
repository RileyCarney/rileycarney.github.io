/* carn.si root Service Worker: full-site offline cache, update prompting & Git time machine */
(function (globalScope) {
  'use strict';

  var REPO_OWNER = 'RileyCarney';
  var REPO_NAME = 'rileycarney.github.io';
  var REPO_SLUG = REPO_OWNER + '/' + REPO_NAME;
  var DEFAULT_BRANCH = 'main';
  var SHELL_CACHE_NAME = 'carnsi-shell-v3';
  var SITE_CACHE_PREFIX = 'carnsi-site-';
  var DB_NAME = 'carnsi-site-cache';
  var DB_VERSION = 1;
  var DB_STORE = 'kv';
  var VIRTUAL_JS_PATH = '/__site-cache/site-cache.js';
  var VIRTUAL_CSS_PATH = '/__site-cache/site-cache.css';
  var VIRTUAL_DB_RESTORE_PATH = '/__site-cache/site-db-restore.js';
  var VIRTUAL_BLANK_EXPORT_PATH = '/__site-cache/blank-site-export.js';
  var REAL_JS_PATH = '/js/site-cache.js';
  var REAL_CSS_PATH = '/css/site-cache.css';
  var REAL_DB_RESTORE_PATH = '/js/site-db-restore.js';
  var REAL_BLANK_EXPORT_PATH = '/js/blank-site-export.js';
  var MANIFEST_PATH = '/site-manifest.json';
  var DOWNLOAD_CONCURRENCY = 6;
  var TREE_CACHE_LIMIT = 20;

  var MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.wasm': 'application/wasm',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.pdf': 'application/pdf',
    '.iso': 'application/octet-stream',
    '.bin': 'application/octet-stream',
  };

  var EXCLUDED_PREFIXES = ['.git/', '.github/', 'plans/', 'scripts/', 'node_modules/'];
  var EXCLUDED_EXACT = {
    '.gitignore': true,
    'README.md': true,
    'LICENSE': true,
    'CNAME': true,
    'websiteAnimation.gif': true,
    'implementationplan.md': true,
    'site-manifest.json': true,
    'sw.js': true,
    'apps/system/browser/linux.iso': true,
  };

  function getMimeType(filePath) {
    if (!filePath || typeof filePath !== 'string') return 'application/octet-stream';
    var clean = filePath.split('?')[0].split('#')[0].toLowerCase();
    var dot = clean.lastIndexOf('.');
    if (dot === -1) return 'application/octet-stream';
    var ext = clean.slice(dot);
    return MIME_TYPES[ext] || 'application/octet-stream';
  }

  function shouldCacheRepoPath(repoPath) {
    if (!repoPath || typeof repoPath !== 'string') return false;
    var normalized = repoPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.endsWith('/')) return false;

    for (var i = 0; i < EXCLUDED_PREFIXES.length; i++) {
      if (normalized.indexOf(EXCLUDED_PREFIXES[i]) === 0) return false;
    }

    if (EXCLUDED_EXACT[normalized]) return false;

    if (
      /\.test\.js$/i.test(normalized) ||
      /\.pyc$/i.test(normalized) ||
      /(?:^|\/)(?:test|tests|__pycache__)\//.test(normalized)
    ) {
      return false;
    }

    var segments = normalized.split('/');
    for (var j = 0; j < segments.length; j++) {
      var seg = segments[j];
      if (!seg) return false;
      if (seg.charAt(0) === '.' && seg !== '.well-known') {
        return false;
      }
    }

    return true;
  }

  function normalizeRequestPath(urlOrPathname) {
    if (!urlOrPathname || typeof urlOrPathname !== 'string') return ['/index.html'];
    var pathname = urlOrPathname;
    try {
      if (/^https?:\/\//i.test(urlOrPathname)) {
        pathname = new URL(urlOrPathname).pathname;
      } else {
        pathname = urlOrPathname.split('?')[0].split('#')[0];
      }
    } catch (_err) {
      pathname = urlOrPathname.split('?')[0].split('#')[0];
    }

    if (!pathname || pathname === '/') {
      return ['/index.html', '/'];
    }
    if (pathname.charAt(0) !== '/') {
      pathname = '/' + pathname;
    }

    var candidates = [];
    if (pathname.endsWith('/')) {
      candidates.push(pathname + 'index.html');
      candidates.push(pathname);
    } else {
      candidates.push(pathname);
      var lastSeg = pathname.slice(pathname.lastIndexOf('/') + 1);
      if (lastSeg.indexOf('.') === -1) {
        candidates.push(pathname + '/index.html');
      }
    }
    return candidates;
  }

  function getTrailingSlashRedirectUrl(requestUrl, matchedCandidate, cachedResponse) {
    if (!requestUrl) return null;
    var parsed;
    try {
      parsed = typeof requestUrl === 'string' ? new URL(requestUrl) : requestUrl;
    } catch (_err) {
      return null;
    }
    var pathname = parsed.pathname || '';
    if (!pathname || pathname === '/' || pathname.endsWith('/')) {
      return null;
    }
    var expectedIndex = pathname + '/index.html';
    var matchedDirIndex = matchedCandidate === expectedIndex;
    var cachedDirRedirect = false;
    if (cachedResponse && cachedResponse.redirected && cachedResponse.url) {
      try {
        var cachedPathname = new URL(cachedResponse.url).pathname;
        cachedDirRedirect = cachedPathname === pathname + '/' || cachedPathname === expectedIndex;
      } catch (_err) {
        cachedDirRedirect = false;
      }
    }
    if (!matchedDirIndex && !cachedDirRedirect) {
      return null;
    }
    return parsed.origin + pathname + '/' + (parsed.search || '') + (parsed.hash || '');
  }

  function isRootPath(pathname) {
    return typeof pathname === 'string' && (pathname === '/' || pathname === '/index.html');
  }

  function stripVersionManagerFromHtml(html) {
    if (typeof html !== 'string' || !html) return html;
    return html
      .replace(/[ \t]*<link\b[^>]*href\s*=\s*["'][^"']*site-cache\.css[^"']*["'][^>]*\/?>[ \t]*\r?\n?/gi, '')
      .replace(/[ \t]*<script\b[^>]*src\s*=\s*["'][^"']*site-cache\.js[^"']*["'][^>]*>\s*<\/script>[ \t]*\r?\n?/gi, '');
  }

  function injectVersionManagerIntoHtml(html) {
    if (typeof html !== 'string' || !html) return html;
    if (/site-cache\.js/i.test(html)) return html;

    var cssTag = '<link rel="stylesheet" href="' + VIRTUAL_CSS_PATH + '" />';
    var jsTag = '<script src="' + VIRTUAL_JS_PATH + '" defer></script>';
    var out = html;

    if (/<\/head\s*>/i.test(out)) {
      out = out.replace(/<\/head\s*>/i, '  ' + cssTag + '\n</head>');
    } else {
      out = cssTag + '\n' + out;
    }

    if (/<\/body\s*>/i.test(out)) {
      out = out.replace(/<\/body\s*>/i, '  ' + jsTag + '\n</body>');
    } else {
      out = out + '\n' + jsTag;
    }

    return out;
  }

  function compareVersions(activeVersion, remoteLatest, dismissedCommit) {
    var currentCommit = (activeVersion && activeVersion.commit) || '';
    var latestCommit = (remoteLatest && remoteLatest.commit) || '';
    var currentLabel = (activeVersion && (activeVersion.label || activeVersion.version || activeVersion.shortCommit)) || '';
    var latestLabel = (remoteLatest && (remoteLatest.label || remoteLatest.version || remoteLatest.shortCommit)) || '';

    var isOutOfDate = Boolean(
      currentCommit &&
      latestCommit &&
      currentCommit !== latestCommit
    );

    var isDismissed = Boolean(
      isOutOfDate &&
      dismissedCommit &&
      dismissedCommit === latestCommit
    );

    return {
      isOutOfDate: isOutOfDate,
      isDismissed: isDismissed,
      currentCommit: currentCommit,
      latestCommit: latestCommit,
      currentLabel: currentLabel,
      latestLabel: latestLabel,
    };
  }

  function encodeRepoPath(repoPath) {
    return repoPath
      .split('/')
      .map(function (seg) {
        return encodeURIComponent(seg);
      })
      .join('/');
  }

  function shortSha(sha) {
    return sha ? String(sha).slice(0, 7) : '';
  }

  function escapeHtmlText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isSameOriginUrl(url) {
    return url.origin === globalScope.location.origin;
  }

  function isMajorVersionBranch(branchName) {
    return typeof branchName === 'string' && /^v([1-9]\d*)\.0\.0$/.test(branchName);
  }

  function isMinorVersionBranch(branchName) {
    return typeof branchName === 'string' && /^v(\d+)\.([1-9]\d*)\.0$/.test(branchName);
  }

  function parseReleaseVersion(branchName) {
    var match = typeof branchName === 'string' ? branchName.match(/^v(\d+)\.(\d+)\.0$/) : null;
    if (!match) return null;
    var major = parseInt(match[1], 10);
    var minor = parseInt(match[2], 10);
    if (major === 0 && minor === 0) return null;
    return { major: major, minor: minor };
  }

  function isReleaseVersionBranch(branchName) {
    return Boolean(parseReleaseVersion(branchName));
  }

  function isSelectableBranch(branchName) {
    return branchName === DEFAULT_BRANCH || branchName === 'latest' || isReleaseVersionBranch(branchName);
  }

  function parseMajorVersion(branchName) {
    var parsed = parseReleaseVersion(branchName);
    return parsed ? parsed.major : -1;
  }

  function getBranchId(branchName) {
    if (branchName === DEFAULT_BRANCH || branchName === 'latest') return 'latest';
    if (isReleaseVersionBranch(branchName)) return branchName;
    return null;
  }

  function getBranchCacheName(branchName) {
    var id = getBranchId(branchName);
    return id ? SITE_CACHE_PREFIX + id : null;
  }

  function resolveShellAsset(pathname) {
    if (!pathname || typeof pathname !== 'string') return null;
    var clean = pathname.split('?')[0].split('#')[0];
    if (clean === VIRTUAL_JS_PATH || clean === REAL_JS_PATH) {
      return { virtualPath: VIRTUAL_JS_PATH, realPath: REAL_JS_PATH };
    }
    if (clean === VIRTUAL_CSS_PATH || clean === REAL_CSS_PATH) {
      return { virtualPath: VIRTUAL_CSS_PATH, realPath: REAL_CSS_PATH };
    }
    if (clean === VIRTUAL_DB_RESTORE_PATH || clean === REAL_DB_RESTORE_PATH) {
      return { virtualPath: VIRTUAL_DB_RESTORE_PATH, realPath: REAL_DB_RESTORE_PATH };
    }
    if (clean === VIRTUAL_BLANK_EXPORT_PATH || clean === REAL_BLANK_EXPORT_PATH) {
      return { virtualPath: VIRTUAL_BLANK_EXPORT_PATH, realPath: REAL_BLANK_EXPORT_PATH };
    }
    return null;
  }

  function extractMajorVersionFromCommitMessage(message) {
    if (!message || typeof message !== 'string') return null;
    var firstLine = message.split(/\r?\n/)[0].trim();
    if (!firstLine) return null;
    var prMatch = firstLine.match(/Merge pull request #\d+ from [^/\s]+\/(v[1-9]\d*\.0\.0)\b/);
    if (prMatch) return prMatch[1];
    var directMatch = firstLine.match(/^(v[1-9]\d*\.0\.0)(?:\b|:|\s|$)/);
    if (directMatch) return directMatch[1];
    return null;
  }

  function extractMajorVersionsFromCommits(commits) {
    if (!Array.isArray(commits)) return [];
    var byId = Object.create(null);
    var out = [];
    for (var i = 0; i < commits.length; i++) {
      var item = commits[i];
      if (!item || typeof item !== 'object') continue;
      var sha = item.sha || item.commit || '';
      if (typeof sha !== 'string' || !sha) continue;
      var commitObj = item.commit && typeof item.commit === 'object' ? item.commit : null;
      var message = commitObj && commitObj.message ? String(commitObj.message) : String(item.subject || '');
      var subject = message.split(/\r?\n/)[0].trim();
      var version = extractMajorVersionFromCommitMessage(subject);
      if (!version || byId[version]) continue;
      var date = (commitObj && commitObj.committer && commitObj.committer.date) ||
        (commitObj && commitObj.author && commitObj.author.date) ||
        item.date || '';
      var entry = {
        id: version,
        name: version,
        gitBranch: version,
        isDefault: false,
        commit: sha,
        shortCommit: shortSha(sha),
        subject: subject || version,
        date: date,
      };
      byId[version] = entry;
      out.push(entry);
    }
    return sortSelectableBranches(out);
  }

  function mergeSelectableBranches(lists) {
    var byId = Object.create(null);
    var order = [];
    if (!Array.isArray(lists)) return [];

    for (var i = 0; i < lists.length; i++) {
      var list = lists[i];
      if (!Array.isArray(list)) continue;
      for (var j = 0; j < list.length; j++) {
        var item = list[j];
        if (!item || typeof item !== 'object') continue;
        var rawRef = item.gitBranch || item.name || item.id || '';
        var id = getBranchId(rawRef) || getBranchId(item.id || '') || getBranchId(item.name || '');
        if (!id || !isSelectableBranch(id)) continue;

        var isDefault = Boolean(item.isDefault || id === 'latest' || rawRef === DEFAULT_BRANCH);
        var gitBranch = item.gitBranch || (id === 'latest' ? DEFAULT_BRANCH : id);
        var commit = typeof item.commit === 'string' ? item.commit : '';
        var sc = item.shortCommit || shortSha(commit);
        var subject = typeof item.subject === 'string' ? item.subject : '';
        var date = typeof item.date === 'string' ? item.date : '';

        if (!byId[id]) {
          byId[id] = {
            id: id,
            name: id,
            gitBranch: gitBranch,
            isDefault: isDefault,
            commit: commit,
            shortCommit: sc,
            subject: subject,
            date: date,
          };
          order.push(byId[id]);
        } else {
          var existing = byId[id];
          if (isDefault && !existing.isDefault) {
            existing.isDefault = true;
          }
          if (!existing.commit && commit) {
            existing.commit = commit;
            existing.shortCommit = sc;
          }
          if (existing.gitBranch === 'latest' && gitBranch && gitBranch !== 'latest') {
            existing.gitBranch = gitBranch;
          }
          if (!existing.subject && subject) {
            existing.subject = subject;
          }
          if (!existing.date && date) {
            existing.date = date;
          }
        }
      }
    }

    return sortSelectableBranches(order);
  }

  function sortSelectableBranches(branches) {
    return branches.slice().sort(function (a, b) {
      var aDefault = Boolean(a.isDefault || a.id === 'latest' || a.name === 'latest' || a.name === DEFAULT_BRANCH);
      var bDefault = Boolean(b.isDefault || b.id === 'latest' || b.name === 'latest' || b.name === DEFAULT_BRANCH);
      if (aDefault && !bDefault) return -1;
      if (!aDefault && bDefault) return 1;
      var av = parseReleaseVersion(a.name || a.id);
      var bv = parseReleaseVersion(b.name || b.id);
      var aMajor = av ? av.major : -1;
      var bMajor = bv ? bv.major : -1;
      if (bMajor !== aMajor) return bMajor - aMajor;
      var aMinor = av ? av.minor : -1;
      var bMinor = bv ? bv.minor : -1;
      return bMinor - aMinor;
    });
  }

  function bytesToBase64(bytes) {
    var view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    if (view.length === 0) return '';
    var chunkSize = 0x8000;
    var binary = '';
    for (var i = 0; i < view.length; i += chunkSize) {
      var slice = view.subarray(i, Math.min(i + chunkSize, view.length));
      binary += String.fromCharCode.apply(null, slice);
    }
    if (typeof btoa === 'function') {
      return btoa(binary);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(view).toString('base64');
    }
    throw new Error('Base64 encoding is not available in this environment');
  }

  function sanitizeFilenamePart(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cache';
  }

  function buildCacheExportFilename(versionRecord, exportedAt) {
    var datePart = '';
    try {
      var d = exportedAt ? new Date(exportedAt) : new Date();
      if (!Number.isNaN(d.getTime())) {
        datePart = d.toISOString().slice(0, 10);
      }
    } catch (_err) {
      datePart = '';
    }
    if (versionRecord && (versionRecord.branch || versionRecord.id)) {
      var branchPart = sanitizeFilenamePart(versionRecord.branch || versionRecord.id);
      var shaPart = sanitizeFilenamePart(versionRecord.shortCommit || shortSha(versionRecord.commit) || datePart || 'snapshot');
      return 'carnsi-site-cache-' + branchPart + '-' + shaPart + '.json';
    }
    return 'carnsi-site-cache-export-' + (datePart || 'snapshot') + '.json';
  }

  function buildSiteExportFilename(versionRecord, exportedAt) {
    var datePart = '';
    try {
      var d = exportedAt ? new Date(exportedAt) : new Date();
      if (!Number.isNaN(d.getTime())) {
        datePart = d.toISOString().slice(0, 10);
      }
    } catch (_err) {
      datePart = '';
    }
    if (versionRecord && (versionRecord.branch || versionRecord.id)) {
      var branchPart = sanitizeFilenamePart(versionRecord.branch || versionRecord.id);
      var shaPart = sanitizeFilenamePart(versionRecord.shortCommit || shortSha(versionRecord.commit) || datePart || 'snapshot');
      return 'carnsi-site-' + branchPart + '-' + shaPart + '.zip';
    }
    return 'carnsi-site-export-' + (datePart || 'snapshot') + '.zip';
  }

  function buildBlankSiteExportFilename(versionRecord, exportedAt) {
    var datePart = '';
    try {
      var d = exportedAt ? new Date(exportedAt) : new Date();
      if (!Number.isNaN(d.getTime())) {
        datePart = d.toISOString().slice(0, 10);
      }
    } catch (_err) {
      datePart = '';
    }
    if (versionRecord && (versionRecord.branch || versionRecord.id)) {
      var branchPart = sanitizeFilenamePart(versionRecord.branch || versionRecord.id);
      var shaPart = sanitizeFilenamePart(versionRecord.shortCommit || shortSha(versionRecord.commit) || datePart || 'snapshot');
      return 'carnsi-site-blank-' + branchPart + '-' + shaPart + '.zip';
    }
    return 'carnsi-site-blank-export-' + (datePart || 'snapshot') + '.zip';
  }

  // Export pure helpers for Node unit tests
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      getMimeType: getMimeType,
      shouldCacheRepoPath: shouldCacheRepoPath,
      normalizeRequestPath: normalizeRequestPath,
      getTrailingSlashRedirectUrl: getTrailingSlashRedirectUrl,
      injectVersionManagerIntoHtml: injectVersionManagerIntoHtml,
      stripVersionManagerFromHtml: stripVersionManagerFromHtml,
      isRootPath: isRootPath,
      isAppsPath: isAppsPath,
      compareVersions: compareVersions,
      isMajorVersionBranch: isMajorVersionBranch,
      isMinorVersionBranch: isMinorVersionBranch,
      isReleaseVersionBranch: isReleaseVersionBranch,
      parseReleaseVersion: parseReleaseVersion,
      isSelectableBranch: isSelectableBranch,
      parseMajorVersion: parseMajorVersion,
      getBranchId: getBranchId,
      getBranchCacheName: getBranchCacheName,
      sortSelectableBranches: sortSelectableBranches,
      resolveShellAsset: resolveShellAsset,
      extractMajorVersionFromCommitMessage: extractMajorVersionFromCommitMessage,
      extractMajorVersionsFromCommits: extractMajorVersionsFromCommits,
      mergeSelectableBranches: mergeSelectableBranches,
      bytesToBase64: bytesToBase64,
      buildCacheExportFilename: buildCacheExportFilename,
      buildSiteExportFilename: buildSiteExportFilename,
      buildBlankSiteExportFilename: buildBlankSiteExportFilename,
    };
  }

  // Only register Service Worker listeners in a real SW environment
  if (typeof self === 'undefined' || typeof self.addEventListener !== 'function' || typeof caches === 'undefined') {
    return;
  }

  /* ----------------------------- IndexedDB ----------------------------- */

  var dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE);
        }
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('IndexedDB open failed'));
      };
    });
    return dbPromise;
  }

  function idbGet(key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readonly');
        var req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    });
  }

  function idbSet(key, value) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(value, key);
        tx.oncomplete = function () {
          resolve(value);
        };
        tx.onerror = function () {
          reject(tx.error);
        };
      });
    });
  }

  function getStoredState() {
    return Promise.all([
      idbGet('activeVersionId'),
      idbGet('versions'),
      idbGet('dismissedUpdateCommit'),
      idbGet('latestKnown'),
      idbGet('apiCache'),
    ]).then(function (results) {
      return {
        activeVersionId: results[0] || null,
        versions: Array.isArray(results[1]) ? results[1] : [],
        dismissedUpdateCommit: results[2] || null,
        latestKnown: results[3] || null,
        apiCache: results[4] && typeof results[4] === 'object' ? results[4] : {},
      };
    });
  }

  var cachedActiveVersion = undefined;

  function getActiveVersionFast() {
    if (cachedActiveVersion !== undefined) {
      return Promise.resolve(cachedActiveVersion);
    }
    return Promise.all([
      idbGet('activeVersionId'),
      idbGet('versions'),
    ]).then(function (results) {
      var activeId = results[0] || null;
      var versions = Array.isArray(results[1]) ? results[1] : [];
      var found = null;
      if (activeId) {
        for (var i = 0; i < versions.length; i++) {
          if (versions[i] && versions[i].id === activeId) {
            found = versions[i];
            break;
          }
        }
      }
      cachedActiveVersion = found;
      return found;
    });
  }

  function getActiveVersion(state) {
    if (!state || !state.activeVersionId) return null;
    for (var i = 0; i < state.versions.length; i++) {
      if (state.versions[i].id === state.activeVersionId) {
        return state.versions[i];
      }
    }
    return null;
  }

  /* --------------------------- Client Messaging --------------------------- */

  var activeDownload = null;
  var activeAbortController = null;

  function broadcast(payload) {
    return self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        clients[i].postMessage(payload);
      }
    }).catch(function () {
      // Ignore broadcast errors
    });
  }

  function buildPublicState(state) {
    var activeVersion = getActiveVersion(state);
    var updateInfo = state.latestKnown
      ? compareVersions(activeVersion, state.latestKnown, state.dismissedUpdateCommit)
      : {
          isOutOfDate: false,
          isDismissed: false,
          currentCommit: activeVersion ? activeVersion.commit : '',
          latestCommit: '',
          currentLabel: activeVersion ? activeVersion.label : '',
          latestLabel: '',
        };
    return {
      activeVersion: activeVersion,
      versions: state.versions,
      activeDownload: activeDownload,
      latestKnown: state.latestKnown,
      dismissedUpdateCommit: state.dismissedUpdateCommit,
      updateInfo: updateInfo,
    };
  }

  /* ---------------------------- Shell Assets ---------------------------- */

  function refreshShellAssets() {
    return caches.open(SHELL_CACHE_NAME).then(function (cache) {
      var pairs = [
        [REAL_JS_PATH, VIRTUAL_JS_PATH],
        [REAL_CSS_PATH, VIRTUAL_CSS_PATH],
        [REAL_DB_RESTORE_PATH, VIRTUAL_DB_RESTORE_PATH],
        [REAL_BLANK_EXPORT_PATH, VIRTUAL_BLANK_EXPORT_PATH],
      ];
      var tasks = pairs.map(function (pair) {
        var realUrl = new URL(pair[0], self.location.origin).href;
        var virtualUrl = new URL(pair[1], self.location.origin).href;
        return fetch(realUrl, { cache: 'no-cache' })
          .then(function (res) {
            if (!res.ok) return null;
            return res.arrayBuffer().then(function (buf) {
              var contentType = getMimeType(pair[0]);
              var wrapped = new Response(buf, {
                status: 200,
                headers: { 'Content-Type': contentType },
              });
              return cache.put(virtualUrl, wrapped);
            });
          })
          .catch(function () {
            return null;
          });
      });

      var manifestUrl = new URL(MANIFEST_PATH, self.location.origin).href;
      tasks.push(
        fetch(manifestUrl, { cache: 'no-store' })
          .then(function (res) {
            if (!res.ok) return null;
            return res.arrayBuffer().then(function (buf) {
              var wrapped = new Response(buf, {
                status: 200,
                headers: { 'Content-Type': getMimeType(MANIFEST_PATH) },
              });
              return cache.put(manifestUrl, wrapped);
            });
          })
          .catch(function () {
            return null;
          })
      );

      return Promise.all(tasks);
    });
  }

  function serveShellAsset(virtualPath, fallbackRealPath) {
    var virtualUrl = new URL(virtualPath, self.location.origin).href;
    return caches.open(SHELL_CACHE_NAME).then(function (cache) {
      return cache.match(virtualUrl).then(function (cached) {
        if (cached) return cached;
        var realUrl = new URL(fallbackRealPath, self.location.origin).href;
        return fetch(realUrl).then(function (res) {
          if (!res.ok) return res;
          return res.arrayBuffer().then(function (buf) {
            var contentType = getMimeType(fallbackRealPath);
            var out = new Response(buf, {
              status: 200,
              headers: { 'Content-Type': contentType },
            });
            cache.put(virtualUrl, out.clone()).catch(function () {});
            return out;
          });
        });
      });
    });
  }

  /* ---------------------------- GitHub API Cache ---------------------------- */

  function githubFetchJson(apiPath, state, options) {
    var opts = options || {};
    var url = 'https://api.github.com/repos/' + REPO_SLUG + apiPath;
    var apiCache = state.apiCache || {};
    var entry = apiCache[url] || null;
    var headers = { Accept: 'application/vnd.github+json' };
    if (entry && entry.etag && !opts.bypassEtag) {
      headers['If-None-Match'] = entry.etag;
    }

    return fetch(url, { headers: headers, cache: 'no-store' }).then(function (res) {
      if (res.status === 304 && entry && entry.data !== undefined) {
        return { ok: true, data: entry.data, fromCache: true };
      }
      if (!res.ok) {
        if (entry && entry.data !== undefined && (res.status === 403 || res.status === 429)) {
          return { ok: true, data: entry.data, fromCache: true, rateLimited: true };
        }
        return { ok: false, status: res.status, rateLimited: res.status === 403 || res.status === 429 };
      }
      var etag = res.headers.get('etag') || '';
      return res.json().then(function (data) {
        apiCache[url] = { etag: etag, data: data, savedAt: Date.now() };
        return idbSet('apiCache', apiCache).then(function () {
          return { ok: true, data: data, fromCache: false };
        });
      });
    }).catch(function () {
      if (entry && entry.data !== undefined) {
        return { ok: true, data: entry.data, fromCache: true, offline: true };
      }
      return { ok: false, offline: true };
    });
  }

  function fetchLocalManifest() {
    var url = new URL(MANIFEST_PATH, self.location.origin).href;
    return fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('Manifest fetch failed: ' + res.status);
        return res.text().then(function (text) {
          var parsed = JSON.parse(text);
          caches.open(SHELL_CACHE_NAME)
            .then(function (cache) {
              return cache.put(url, new Response(text, {
                status: 200,
                headers: { 'Content-Type': getMimeType(MANIFEST_PATH) },
              }));
            })
            .catch(function () {});
          return parsed;
        });
      })
      .catch(function (err) {
        return caches.open(SHELL_CACHE_NAME).then(function (cache) {
          return cache.match(url).then(function (cached) {
            if (!cached) throw err;
            return cached.json();
          });
        });
      });
  }

  function formatCommitSummary(item) {
    if (!item || typeof item !== 'object') return null;
    var sha = item.sha || item.commit || '';
    if (typeof sha !== 'string' || !sha) return null;
    var commitObj = item.commit && typeof item.commit === 'object' ? item.commit : null;
    var message = commitObj && commitObj.message ? String(commitObj.message) : String(item.subject || '');
    var subject = message.split('\n')[0];
    var date = (commitObj && commitObj.committer && commitObj.committer.date) ||
      (commitObj && commitObj.author && commitObj.author.date) ||
      item.date || '';
    var author = (commitObj && commitObj.author && commitObj.author.name) ||
      (item.author && item.author.login) || '';
    return {
      commit: sha,
      shortCommit: shortSha(sha),
      subject: subject || shortSha(sha),
      date: date,
      author: author,
    };
  }

  /* --------------------------- Version Persistence --------------------------- */

  function upsertVersion(state, versionRecord, activate) {
    var nextVersions = state.versions.filter(function (v) {
      return v.id !== versionRecord.id;
    });
    nextVersions.unshift(versionRecord);
    var nextActiveId = activate ? versionRecord.id : state.activeVersionId;

    return Promise.all([
      idbSet('versions', nextVersions),
      idbSet('activeVersionId', nextActiveId),
    ]).then(function () {
      state.versions = nextVersions;
      state.activeVersionId = nextActiveId;
      cachedActiveVersion = undefined;
      return versionRecord;
    });
  }

  /* ---------------------------- Download Engine ---------------------------- */

  function runWithConcurrency(items, concurrency, worker, signal) {
    var index = 0;
    var active = 0;
    return new Promise(function (resolve, reject) {
      var settled = false;
      function fail(err) {
        if (settled) return;
        settled = true;
        reject(err);
      }
      function next() {
        if (settled) return;
        if (signal && signal.aborted) {
          fail(new DOMException('Download cancelled', 'AbortError'));
          return;
        }
        if (index >= items.length && active === 0) {
          settled = true;
          resolve();
          return;
        }
        while (active < concurrency && index < items.length) {
          var item = items[index++];
          active++;
          Promise.resolve(worker(item))
            .then(function () {
              active--;
              next();
            })
            .catch(function (err) {
              active--;
              fail(err);
            });
        }
      }
      next();
    });
  }

  function fetchWithRetry(url, signal, retries) {
    return fetch(url, { signal: signal, cache: 'no-cache' }).then(function (res) {
      if (res.ok) return res;
      if (retries > 0 && res.status >= 500) {
        return fetchWithRetry(url, signal, retries - 1);
      }
      throw new Error('HTTP ' + res.status + ' for ' + url);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') throw err;
      if (retries > 0) {
        return fetchWithRetry(url, signal, retries - 1);
      }
      throw err;
    });
  }

  function downloadFileList(options) {
    var versionId = options.versionId;
    var cacheName = options.cacheName;
    var files = options.files;
    var buildUrl = options.buildUrl;
    var label = options.label;
    var branch = options.branch;
    var gitBranch = options.gitBranch || (branch === 'latest' ? DEFAULT_BRANCH : branch);
    var commit = options.commit;
    var source = options.source;
    var activate = Boolean(options.activate);

    if (activeAbortController) {
      return Promise.reject(new Error('Another download is already in progress'));
    }

    var controller = new AbortController();
    activeAbortController = controller;

    var totalFiles = files.length;
    var completedFiles = 0;
    var failedFiles = 0;
    var criticalFailed = 0;
    var bytesDownloaded = 0;
    var totalBytes = 0;
    for (var i = 0; i < files.length; i++) {
      totalBytes += files[i].size || 0;
    }

    activeDownload = {
      versionId: versionId,
      label: label,
      branch: branch,
      commit: commit,
      source: source,
      status: 'downloading',
      completedFiles: 0,
      totalFiles: totalFiles,
      failedFiles: 0,
      bytesDownloaded: 0,
      totalBytes: totalBytes,
      currentFile: '',
      startedAt: Date.now(),
    };

    var lastBroadcast = 0;
    function emitProgress(force) {
      var now = Date.now();
      if (!force && now - lastBroadcast < 120) return;
      lastBroadcast = now;
      broadcast({
        type: 'DOWNLOAD_PROGRESS',
        progress: Object.assign({}, activeDownload),
      });
    }

    var stagingCacheName = cacheName + '-staging-' + Date.now();
    var requiresIndexHtml = files.some(function (f) { return f.path === 'index.html'; });
    var indexHtmlCached = false;

    emitProgress(true);

    return caches.open(stagingCacheName)
      .then(function (cache) {
        return runWithConcurrency(
          files,
          DOWNLOAD_CONCURRENCY,
          function (file) {
            var repoPath = file.path;
            var remoteUrl = buildUrl(repoPath);
            var cacheKey = new URL('/' + repoPath, self.location.origin).href;
            activeDownload.currentFile = repoPath;

            return fetchWithRetry(remoteUrl, controller.signal, 1)
              .then(function (res) {
                return res.arrayBuffer();
              })
              .then(function (buf) {
                var contentType = getMimeType(repoPath);
                var cleanRes = new Response(buf, {
                  status: 200,
                  headers: {
                    'Content-Type': contentType,
                    'X-Carnsi-Cached-From': source,
                  },
                });
                bytesDownloaded += buf.byteLength;
                completedFiles++;
                if (repoPath === 'index.html') indexHtmlCached = true;
                activeDownload.bytesDownloaded = bytesDownloaded;
                activeDownload.completedFiles = completedFiles;
                emitProgress(false);
                return cache.put(cacheKey, cleanRes);
              })
              .catch(function (err) {
                if (err && err.name === 'AbortError') throw err;
                failedFiles++;
                if (/\.(?:html?|js|mjs|css)$/i.test(repoPath)) {
                  criticalFailed++;
                }
                completedFiles++;
                activeDownload.failedFiles = failedFiles;
                activeDownload.completedFiles = completedFiles;
                emitProgress(false);
              });
          },
          controller.signal
        );
      })
      .then(function () {
        var succeededFiles = completedFiles - failedFiles;
        if (
          succeededFiles <= 0 ||
          (requiresIndexHtml && !indexHtmlCached) ||
          criticalFailed > 0 ||
          (source === 'git' && failedFiles > 0)
        ) {
          throw new Error('Download failed: could not cache required site files.');
        }
        return getStoredState().then(function (state) {
          var prevRecord = state.versions.find(function (v) { return v.id === versionId; }) || null;
          var prevCacheName = prevRecord && prevRecord.cacheName && prevRecord.cacheName !== stagingCacheName
            ? prevRecord.cacheName
            : null;
          var shouldActivate = activate || (!state.activeVersionId && source === 'live');
          var record = {
            id: versionId,
            cacheName: stagingCacheName,
            source: source,
            branch: branch,
            gitBranch: gitBranch,
            commit: commit,
            shortCommit: shortSha(commit),
            label: label,
            fileCount: succeededFiles,
            failedFiles: failedFiles,
            totalBytes: bytesDownloaded,
            cachedAt: Date.now(),
          };
          return upsertVersion(state, record, shouldActivate).then(function () {
            var cleanup = prevCacheName ? caches.delete(prevCacheName).catch(function () {}) : Promise.resolve();
            return cleanup.then(function () {
              if (source === 'live' && shouldActivate) {
                return idbSet('dismissedUpdateCommit', null).then(function () {
                  state.dismissedUpdateCommit = null;
                  return state;
                });
              }
              return state;
            });
          }).then(function (updatedState) {
            activeDownload = null;
            activeAbortController = null;
            broadcast({
              type: 'DOWNLOAD_COMPLETE',
              version: record,
              activated: shouldActivate,
              state: buildPublicState(updatedState),
            });
            return { version: record, activated: shouldActivate, state: buildPublicState(updatedState) };
          });
        });
      })
      .catch(function (err) {
        activeDownload = null;
        activeAbortController = null;
        return caches.delete(stagingCacheName).catch(function () {}).then(function () {
          var isAbort = err && err.name === 'AbortError';
          broadcast({
            type: isAbort ? 'DOWNLOAD_CANCELLED' : 'DOWNLOAD_ERROR',
            versionId: versionId,
            error: isAbort ? 'Cancelled' : (err && err.message) || String(err),
          });
          throw err;
        });
      });
  }

  /* ------------------------------ Operations ------------------------------ */

  function downloadCurrentSite(options) {
    var opts = options || {};
    return fetchLocalManifest().then(function (manifest) {
      var commit = manifest.commit || 'live';
      var gitBranch = manifest.branch || DEFAULT_BRANCH;
      var label = manifest.version || shortSha(commit) || 'latest';
      var versionId = 'latest';
      var cacheName = SITE_CACHE_PREFIX + 'latest';
      var files = (Array.isArray(manifest.files) ? manifest.files : []).filter(function (f) {
        return f && shouldCacheRepoPath(f.path);
      });
      return downloadFileList({
        versionId: versionId,
        cacheName: cacheName,
        files: files,
        buildUrl: function (repoPath) {
          return new URL('/' + encodeRepoPath(repoPath), self.location.origin).href;
        },
        label: label,
        branch: 'latest',
        gitBranch: gitBranch,
        commit: commit,
        source: 'live',
        activate: opts.activate !== false,
      }).then(function (result) {
        var latestKnown = {
          commit: commit,
          shortCommit: shortSha(commit),
          label: label,
          branch: 'latest',
          gitBranch: gitBranch,
          checkedAt: Date.now(),
        };
        return idbSet('latestKnown', latestKnown).then(function () {
          return result;
        });
      });
    });
  }

  function checkForUpdates() {
    return getStoredState().then(function (state) {
      return fetchLocalManifest()
        .then(function (manifest) {
          if (manifest && manifest.commit) {
            return {
              commit: manifest.commit,
              shortCommit: manifest.shortCommit || shortSha(manifest.commit),
              label: manifest.version || manifest.shortCommit,
              branch: manifest.branch || DEFAULT_BRANCH,
              date: manifest.commitDate || '',
              checkedAt: Date.now(),
              source: 'manifest',
            };
          }
          throw new Error('Manifest missing commit');
        })
        .catch(function () {
          return githubFetchJson('/commits/' + encodeURIComponent(DEFAULT_BRANCH), state)
            .then(function (ghRes) {
              if (ghRes.ok && ghRes.data) {
                var info = formatCommitSummary(ghRes.data);
                if (info) {
                  return {
                    commit: info.commit,
                    shortCommit: info.shortCommit,
                    label: info.subject,
                    branch: DEFAULT_BRANCH,
                    date: info.date,
                    checkedAt: Date.now(),
                    source: 'github',
                  };
                }
              }
              return state.latestKnown || null;
            });
        })
        .then(function (latestKnown) {
          if (latestKnown) {
            state.latestKnown = latestKnown;
            return idbSet('latestKnown', latestKnown).then(function () {
              return state;
            });
          }
          return state;
        })
        .then(function (updatedState) {
          var pub = buildPublicState(updatedState);
          broadcast({
            type: 'UPDATE_STATUS',
            state: pub,
          });
          return pub;
        });
    });
  }

  function fetchMajorVersionsFromGitHubCommits(state) {
    var MAX_PAGES = 3;
    var collected = [];
    var rateLimited = false;
    var anyOk = false;
    var allFromCache = true;

    function fetchPage(page) {
      var apiPath = '/commits?sha=' + encodeURIComponent(DEFAULT_BRANCH) + '&per_page=100&page=' + page;
      return githubFetchJson(apiPath, state)
        .catch(function () { return { ok: false }; })
        .then(function (ghRes) {
          if (ghRes && ghRes.rateLimited) rateLimited = true;
          if (!ghRes || !ghRes.ok || !Array.isArray(ghRes.data)) {
            return;
          }
          anyOk = true;
          if (!ghRes.fromCache) allFromCache = false;
          for (var i = 0; i < ghRes.data.length; i++) {
            collected.push(ghRes.data[i]);
          }
          if (ghRes.data.length === 100 && page < MAX_PAGES) {
            return fetchPage(page + 1);
          }
        });
    }

    return fetchPage(1).then(function () {
      return {
        ok: anyOk,
        fromCache: anyOk && allFromCache,
        rateLimited: rateLimited,
        majorVersions: extractMajorVersionsFromCommits(collected),
      };
    });
  }

  function listBranches() {
    return getStoredState().then(function (state) {
      return Promise.all([
        githubFetchJson('/branches?per_page=100', state).catch(function () { return { ok: false }; }),
        githubFetchJson('/tags?per_page=100', state).catch(function () { return { ok: false }; }),
        fetchMajorVersionsFromGitHubCommits(state).catch(function () { return { ok: false, majorVersions: [] }; }),
        fetchLocalManifest().catch(function () { return null; }),
      ]).then(function (results) {
        var branchRes = results[0] || { ok: false };
        var tagRes = results[1] || { ok: false };
        var commitMajorRes = results[2] || { ok: false, majorVersions: [] };
        var manifest = results[3];

        var liveBranches = [];
        if (branchRes.ok && Array.isArray(branchRes.data)) {
          for (var i = 0; i < branchRes.data.length; i++) {
            var b = branchRes.data[i];
            if (!b || !isSelectableBranch(b.name)) continue;
            var sha = b.commit && b.commit.sha ? b.commit.sha : '';
            var isDefault = b.name === DEFAULT_BRANCH || b.name === 'latest';
            liveBranches.push({
              id: getBranchId(b.name),
              name: getBranchId(b.name),
              gitBranch: b.name,
              isDefault: isDefault,
              commit: sha,
              shortCommit: shortSha(sha),
              subject: '',
              date: '',
            });
          }
        }

        var liveTags = [];
        if (tagRes.ok && Array.isArray(tagRes.data)) {
          for (var t = 0; t < tagRes.data.length; t++) {
            var tag = tagRes.data[t];
            if (!tag || !isMajorVersionBranch(tag.name)) continue;
            var tsha = tag.commit && tag.commit.sha ? tag.commit.sha : '';
            liveTags.push({
              id: tag.name,
              name: tag.name,
              gitBranch: tag.name,
              isDefault: false,
              commit: tsha,
              shortCommit: shortSha(tsha),
              subject: '',
              date: '',
            });
          }
        }

        var liveCommitMajors = Array.isArray(commitMajorRes.majorVersions) ? commitMajorRes.majorVersions : [];
        var manifestMajor = manifest && Array.isArray(manifest.majorVersions) ? manifest.majorVersions : [];
        var manifestBranches = manifest && Array.isArray(manifest.branches) ? manifest.branches : [];
        var cachedVersions = Array.isArray(state.versions)
          ? state.versions.map(function (v) {
              return {
                id: v.id,
                name: v.id,
                gitBranch: v.gitBranch || v.branch || v.id,
                isDefault: v.id === 'latest',
                commit: v.commit || '',
                shortCommit: v.shortCommit || shortSha(v.commit),
                subject: v.label || '',
                date: '',
              };
            })
          : [];

        var merged = mergeSelectableBranches([
          liveBranches,
          liveTags,
          liveCommitMajors,
          manifestBranches,
          manifestMajor,
          cachedVersions,
        ]);
        var majorVersions = merged.filter(function (item) {
          return isMajorVersionBranch(item.id || item.name);
        });

        var source = 'manifest';
        if (branchRes.ok || tagRes.ok || commitMajorRes.ok) {
          var fromCacheOnly =
            (!branchRes.ok || branchRes.fromCache) &&
            (!tagRes.ok || tagRes.fromCache) &&
            (!commitMajorRes.ok || commitMajorRes.fromCache);
          source = fromCacheOnly ? 'cache' : 'github';
        }

        return {
          branches: merged,
          majorVersions: majorVersions,
          source: source,
          rateLimited: Boolean(branchRes.rateLimited || tagRes.rateLimited || commitMajorRes.rateLimited),
        };
      });
    });
  }

  function listCommits(branch, page) {
    var targetBranch = branch || DEFAULT_BRANCH;
    var pageNum = Math.max(1, Number(page) || 1);
    return getStoredState().then(function (state) {
      var apiPath = '/commits?sha=' + encodeURIComponent(targetBranch) + '&per_page=30&page=' + pageNum;
      return githubFetchJson(apiPath, state).then(function (ghRes) {
        if (ghRes.ok && Array.isArray(ghRes.data)) {
          var commits = ghRes.data.map(formatCommitSummary).filter(Boolean);
          return {
            branch: targetBranch,
            page: pageNum,
            commits: commits,
            hasMore: commits.length === 30,
            source: ghRes.fromCache ? 'cache' : 'github',
          };
        }

        if (targetBranch === DEFAULT_BRANCH && pageNum === 1) {
          return fetchLocalManifest().then(function (manifest) {
            return {
              branch: targetBranch,
              page: 1,
              commits: Array.isArray(manifest.recentCommits) ? manifest.recentCommits : [],
              hasMore: false,
              source: 'manifest',
              rateLimited: Boolean(ghRes.rateLimited),
            };
          });
        }

        return {
          branch: targetBranch,
          page: pageNum,
          commits: [],
          hasMore: false,
          source: 'error',
          rateLimited: Boolean(ghRes.rateLimited),
          error: ghRes.rateLimited ? 'GitHub API rate limit reached' : 'Could not load commits (offline or unavailable)',
        };
      });
    });
  }

  function pruneTreeCache(apiCache) {
    var keys = Object.keys(apiCache).filter(function (k) {
      return k.indexOf('/git/trees/') !== -1;
    });
    if (keys.length <= TREE_CACHE_LIMIT) return;
    keys.sort(function (a, b) {
      return (apiCache[a].savedAt || 0) - (apiCache[b].savedAt || 0);
    });
    var toDelete = keys.length - TREE_CACHE_LIMIT;
    for (var i = 0; i < toDelete; i++) {
      delete apiCache[keys[i]];
    }
  }

  function downloadGitVersion(options) {
    var commit = options.commit;
    var requestedBranch = options.gitBranch || options.branch || DEFAULT_BRANCH;
    var activate = options.activate !== false;
    if (!commit) return Promise.reject(new Error('Missing commit SHA'));
    if (!isSelectableBranch(requestedBranch)) {
      return Promise.reject(new Error('Only "latest" and release branches (vN.0.0, vN.M.0) can be cached'));
    }

    var branchId = getBranchId(requestedBranch);
    var gitBranch = branchId === 'latest' ? DEFAULT_BRANCH : requestedBranch;
    var label = options.label || (branchId === 'latest' ? 'latest' : branchId);
    var source = branchId === 'latest' ? 'live' : 'git';
    var versionId = branchId;
    var cacheName = getBranchCacheName(branchId);

    return getStoredState().then(function (state) {
      // Reuse if already cached at the same commit
      for (var i = 0; i < state.versions.length; i++) {
        if (state.versions[i].id === versionId && state.versions[i].commit === commit) {
          if (activate) {
            return activateVersion(versionId);
          }
          return Promise.resolve({
            version: state.versions[i],
            activated: false,
            state: buildPublicState(state),
          });
        }
      }

      var treePath = '/git/trees/' + encodeURIComponent(commit) + '?recursive=1';
      return githubFetchJson(treePath, state).then(function (ghRes) {
        if (!ghRes.ok || !ghRes.data || !Array.isArray(ghRes.data.tree)) {
          throw new Error(ghRes.rateLimited ? 'GitHub API rate limit reached while loading file tree' : 'Could not load Git file tree for ' + shortSha(commit));
        }
        pruneTreeCache(state.apiCache);
        idbSet('apiCache', state.apiCache).catch(function () {});

        var files = ghRes.data.tree
          .filter(function (entry) {
            return entry && entry.type === 'blob' && shouldCacheRepoPath(entry.path);
          })
          .map(function (entry) {
            return { path: entry.path, size: entry.size || 0 };
          });

        if (files.length === 0) {
          throw new Error('No website files found at commit ' + shortSha(commit));
        }

        return downloadFileList({
          versionId: versionId,
          cacheName: cacheName,
          files: files,
          buildUrl: function (repoPath) {
            return (
              'https://raw.githubusercontent.com/' +
              REPO_SLUG +
              '/' +
              encodeURIComponent(commit) +
              '/' +
              encodeRepoPath(repoPath)
            );
          },
          label: label,
          branch: branchId,
          gitBranch: gitBranch,
          commit: commit,
          source: source,
          activate: activate,
        });
      });
    });
  }

  function activateVersion(versionId) {
    return getStoredState().then(function (state) {
      var found = null;
      for (var i = 0; i < state.versions.length; i++) {
        if (state.versions[i].id === versionId) {
          found = state.versions[i];
          break;
        }
      }
      if (!found) {
        throw new Error('Version not found in cache: ' + versionId);
      }
      state.activeVersionId = versionId;
      cachedActiveVersion = found;
      return idbSet('activeVersionId', versionId).then(function () {
        var pub = buildPublicState(state);
        broadcast({
          type: 'VERSION_ACTIVATED',
          version: found,
          state: pub,
        });
        return { version: found, state: pub };
      });
    });
  }

  function deleteVersion(versionId) {
    return getStoredState().then(function (state) {
      if (state.activeVersionId === versionId) {
        throw new Error('Cannot delete the currently active version');
      }
      var target = null;
      var remaining = [];
      for (var i = 0; i < state.versions.length; i++) {
        if (state.versions[i].id === versionId) {
          target = state.versions[i];
        } else {
          remaining.push(state.versions[i]);
        }
      }
      if (!target) {
        return { state: buildPublicState(state) };
      }
      return caches.delete(target.cacheName).then(function () {
        state.versions = remaining;
        cachedActiveVersion = undefined;
        return idbSet('versions', remaining);
      }).then(function () {
        var pub = buildPublicState(state);
        broadcast({ type: 'STATE_UPDATED', state: pub });
        return { state: pub };
      });
    });
  }

  function cancelDownload() {
    if (activeAbortController) {
      activeAbortController.abort();
      return { cancelled: true };
    }
    return { cancelled: false };
  }

  function exportSiteData(options) {
    var opts = options || {};
    var requestedVersionId = opts.versionId || null;

    return getStoredState().then(function (state) {
      var target = null;
      if (requestedVersionId) {
        for (var i = 0; i < state.versions.length; i++) {
          if (state.versions[i] && state.versions[i].id === requestedVersionId) {
            target = state.versions[i];
            break;
          }
        }
        if (!target) {
          throw new Error('Version not found in cache: ' + requestedVersionId);
        }
      } else if (state.activeVersionId) {
        for (var j = 0; j < state.versions.length; j++) {
          if (state.versions[j] && state.versions[j].id === state.activeVersionId) {
            target = state.versions[j];
            break;
          }
        }
      }
      if (!target && state.versions.length > 0) {
        target = state.versions[0];
      }
      if (!target) {
        throw new Error('No cached website version available to export');
      }

      var exportedAt = new Date().toISOString();

      return caches.open(target.cacheName).then(function (cache) {
        return cache.keys().then(function (requests) {
          var seen = {};
          var files = [];
          var transferables = [];
          var chain = Promise.resolve();

          requests.forEach(function (req) {
            chain = chain.then(function () {
              var repoPath;
              try {
                repoPath = new URL(req.url).pathname.replace(/^\/+/, '');
              } catch (_err) {
                repoPath = String(req.url || '').replace(/^\/+/, '');
              }
              if (!repoPath || repoPath.endsWith('/')) return;
              if (repoPath.indexOf('__site-cache/') === 0) return;
              var segs = repoPath.split('/');
              for (var s = 0; s < segs.length; s++) {
                if (segs[s] === '..' || !segs[s]) return;
              }
              if (seen[repoPath]) return;
              seen[repoPath] = true;

              return cache.match(req).then(function (res) {
                if (!res) return;
                return res.arrayBuffer().then(function (buf) {
                  files.push({
                    path: repoPath,
                    buffer: buf,
                  });
                  transferables.push(buf);
                });
              });
            });
          });

          return chain.then(function () {
            files.sort(function (a, b) {
              return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
            });
            return {
              filename: buildSiteExportFilename(target, exportedAt),
              version: {
                id: target.id,
                source: target.source,
                branch: target.branch,
                gitBranch: target.gitBranch,
                commit: target.commit,
                shortCommit: target.shortCommit,
                label: target.label,
                cachedAt: target.cachedAt,
              },
              files: files,
              __transferables: transferables,
            };
          });
        });
      });
    });
  }

  /* ------------------------------ Lifecycle ------------------------------ */

  self.addEventListener('install', function (event) {
    event.waitUntil(
      refreshShellAssets().then(function () {
        return self.skipWaiting();
      })
    );
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      Promise.all([refreshShellAssets(), getStoredState()]).then(function (results) {
        var state = results[1];
        var keep = {};
        keep[SHELL_CACHE_NAME] = true;
        for (var i = 0; i < state.versions.length; i++) {
          if (state.versions[i] && state.versions[i].cacheName) {
            keep[state.versions[i].cacheName] = true;
          }
        }
        return caches.keys().then(function (keys) {
          return Promise.all(
            keys.map(function (key) {
              if ((key.indexOf(SITE_CACHE_PREFIX) === 0 || key.indexOf('carnsi-shell-') === 0) && !keep[key]) {
                return caches.delete(key);
              }
              return null;
            })
          );
        });
      }).then(function () {
        return self.clients.claim();
      })
    );
  });

  /* -------------------------------- Fetch -------------------------------- */

  function buildHistoricalNotFoundHtml(version, pathname) {
    var html =
      '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
      '<title>Not in cached version</title></head><body>' +
      '<main class="sc-notfound">' +
      '<h1>File not in cached version</h1>' +
      '<p>The path <code>' + escapeHtmlText(pathname) + '</code> did not exist in ' +
      '<strong>' + escapeHtmlText(version.label || version.shortCommit) + '</strong> ' +
      '(' + escapeHtmlText(version.branch) + ' @ ' + escapeHtmlText(version.shortCommit) + ').</p>' +
      '<p><a href="/">Return to version home</a></p>' +
      '</main></body></html>';
    return injectVersionManagerIntoHtml(html);
  }

  function isAppsPath(pathname) {
    return typeof pathname === 'string' && (pathname === '/apps' || pathname === '/apps/' || pathname === '/apps/index.html');
  }

  function maybeInjectHtml(response, pathname) {
    var contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.indexOf('text/html') === -1) {
      return Promise.resolve(response);
    }
    if (isRootPath(pathname)) {
      return response.text().then(function (text) {
        var stripped = stripVersionManagerFromHtml(text);
        var headers = new Headers(response.headers);
        headers.delete('content-length');
        headers.set('content-type', 'text/html; charset=utf-8');
        return new Response(stripped, {
          status: response.status,
          statusText: response.statusText,
          headers: headers,
        });
      });
    }
    if (!isAppsPath(pathname)) {
      return Promise.resolve(response);
    }
    return response.text().then(function (text) {
      var injected = injectVersionManagerIntoHtml(text);
      var headers = new Headers(response.headers);
      headers.delete('content-length');
      headers.set('content-type', 'text/html; charset=utf-8');
      return new Response(injected, {
        status: response.status,
        statusText: response.statusText,
        headers: headers,
      });
    });
  }

  function handleVersionedFetch(request, url) {
    return getActiveVersionFast().then(function (activeVersion) {
      if (!activeVersion) {
        return fetch(request);
      }

      var candidates = normalizeRequestPath(url.pathname);
      return caches.open(activeVersion.cacheName).then(function (cache) {
        var idx = 0;
        function tryNext() {
          if (idx >= candidates.length) {
            if (activeVersion.source === 'git') {
              if (request.mode === 'navigate') {
                return new Response(buildHistoricalNotFoundHtml(activeVersion, url.pathname), {
                  status: 404,
                  headers: { 'Content-Type': 'text/html; charset=utf-8' },
                });
              }
              return new Response('Not found in cached version', {
                status: 404,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              });
            }
            // Live version: fall back to network and cache on 200 OK
            return fetch(request).then(function (netRes) {
              if (netRes && netRes.ok && netRes.status === 200 && !netRes.redirected) {
                var cacheKey = new URL(url.pathname, self.location.origin).href;
                cache.put(cacheKey, netRes.clone()).catch(function () {});
              }
              if (request.mode === 'navigate') {
                var netRedirectUrl = getTrailingSlashRedirectUrl(url, null, netRes);
                if (netRedirectUrl) {
                  return Response.redirect(netRedirectUrl, 301);
                }
              }
              return maybeInjectHtml(netRes, url.pathname);
            });
          }
          var candidate = candidates[idx++];
          var key = new URL(candidate, self.location.origin).href;
          return cache.match(key, { ignoreSearch: true }).then(function (cached) {
            if (cached) {
              if (request.mode === 'navigate') {
                var redirectUrl = getTrailingSlashRedirectUrl(url, candidate, cached);
                if (redirectUrl) {
                  return Response.redirect(redirectUrl, 301);
                }
              }
              return maybeInjectHtml(cached, url.pathname);
            }
            return tryNext();
          });
        }
        return tryNext();
      });
    });
  }

  self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;

    var url;
    try {
      url = new URL(request.url);
    } catch (_err) {
      return;
    }

    if (!isSameOriginUrl(url)) return;

    var shellAsset = resolveShellAsset(url.pathname);
    if (shellAsset) {
      event.respondWith(serveShellAsset(shellAsset.virtualPath, shellAsset.realPath));
      return;
    }

    // Always bypass version cache for SW script and manifest
    if (url.pathname === '/sw.js' || url.pathname === MANIFEST_PATH) {
      return;
    }

    event.respondWith(handleVersionedFetch(request, url));
  });

  /* ------------------------------- Messages ------------------------------- */

  self.addEventListener('message', function (event) {
    var msg = event.data;
    if (!msg || typeof msg !== 'object' || !msg.type) return;

    var replyPort = event.ports && event.ports[0] ? event.ports[0] : null;
    function respond(payload, transferables) {
      if (replyPort) {
        if (transferables && transferables.length) {
          replyPort.postMessage(payload, transferables);
        } else {
          replyPort.postMessage(payload);
        }
      } else if (event.source && typeof event.source.postMessage === 'function') {
        if (transferables && transferables.length) {
          event.source.postMessage(payload, transferables);
        } else {
          event.source.postMessage(payload);
        }
      }
    }

    var promise;
    switch (msg.type) {
      case 'GET_STATE':
        promise = getStoredState().then(buildPublicState);
        break;
      case 'DOWNLOAD_CURRENT':
        promise = downloadCurrentSite({ activate: msg.activate !== false });
        break;
      case 'CHECK_UPDATE':
        promise = checkForUpdates();
        break;
      case 'DISMISS_UPDATE':
        promise = idbSet('dismissedUpdateCommit', msg.commit || null).then(function () {
          return getStoredState().then(buildPublicState);
        });
        break;
      case 'LIST_BRANCHES':
      case 'LIST_MAJOR_VERSIONS':
        promise = listBranches();
        break;
      case 'LIST_COMMITS':
        promise = listCommits(msg.branch, msg.page);
        break;
      case 'DOWNLOAD_GIT_VERSION':
        promise = downloadGitVersion({
          commit: msg.commit,
          branch: msg.branch,
          gitBranch: msg.gitBranch,
          label: msg.label,
          source: msg.source,
          activate: msg.activate !== false,
        });
        break;
      case 'ACTIVATE_VERSION':
        promise = activateVersion(msg.versionId);
        break;
      case 'DELETE_VERSION':
        promise = deleteVersion(msg.versionId);
        break;
      case 'EXPORT_SITE':
      case 'EXPORT_CACHE':
        promise = exportSiteData({ versionId: msg.versionId || null });
        break;
      case 'CANCEL_DOWNLOAD':
        promise = Promise.resolve(cancelDownload());
        break;
      default:
        promise = Promise.reject(new Error('Unknown message type: ' + msg.type));
    }

    event.waitUntil(
      promise
        .then(function (data) {
          var transferables = null;
          if (data && typeof data === 'object' && Array.isArray(data.__transferables)) {
            transferables = data.__transferables;
            delete data.__transferables;
          }
          respond({ ok: true, id: msg.id, type: msg.type, data: data }, transferables);
        })
        .catch(function (err) {
          respond({
            ok: false,
            id: msg.id,
            type: msg.type,
            error: (err && err.message) || String(err),
          });
        })
    );
  });
})(typeof self !== 'undefined' ? self : globalThis);
