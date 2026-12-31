'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const swHelpers = require(path.join(REPO_ROOT, 'sw.js'));
const manifestGenerator = require(path.join(REPO_ROOT, 'scripts/generate-site-manifest.js'));

test('getMimeType maps common web extensions accurately', () => {
  assert.equal(swHelpers.getMimeType('index.html'), 'text/html; charset=utf-8');
  assert.equal(swHelpers.getMimeType('apps/apps.js?v=ctx4'), 'text/javascript; charset=utf-8');
  assert.equal(swHelpers.getMimeType('css/site-cache.css#hash'), 'text/css; charset=utf-8');
  assert.equal(swHelpers.getMimeType('site-manifest.json'), 'application/json; charset=utf-8');
  assert.equal(swHelpers.getMimeType('assets/logo.svg'), 'image/svg+xml');
  assert.equal(swHelpers.getMimeType('assets/photo.JPG'), 'image/jpeg');
  assert.equal(swHelpers.getMimeType('apps/system/crypto/argon2id.wasm'), 'application/wasm');
  assert.equal(swHelpers.getMimeType('assets/font.woff2'), 'font/woff2');
  assert.equal(swHelpers.getMimeType('unknown.ext'), 'application/octet-stream');
});

test('shouldCacheRepoPath excludes metadata and keeps website files', () => {
  assert.equal(swHelpers.shouldCacheRepoPath('index.html'), true);
  assert.equal(swHelpers.shouldCacheRepoPath('apps/index.html'), true);
  assert.equal(swHelpers.shouldCacheRepoPath('portfolio/index.html'), true);
  assert.equal(swHelpers.shouldCacheRepoPath('.well-known/ai-manifest.json'), true);

  assert.equal(swHelpers.shouldCacheRepoPath('.git/config'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('.github/workflows/ci.yml'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('.gitignore'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('README.md'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('LICENSE'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('CNAME'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('websiteAnimation.gif'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('implementationplan.md'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('plans/draft.md'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('scripts/generate-site-manifest.js'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('apps/.Archive/is-it-true/index.html'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('sw.js'), false);
  assert.equal(swHelpers.shouldCacheRepoPath('site-manifest.json'), false);

  assert.equal(manifestGenerator.shouldCacheRepoPath('index.html'), true);
  assert.equal(manifestGenerator.shouldCacheRepoPath('apps/.Archive/is-it-true/index.html'), false);
  assert.equal(manifestGenerator.shouldCacheRepoPath('websiteAnimation.gif'), false);
});

test('branch filtering accepts latest/main, major vN.0.0, and minor vN.M.0 branches (no vN.M.P patches)', () => {
  for (const fn of [swHelpers.isMajorVersionBranch, manifestGenerator.isMajorVersionBranch]) {
    assert.equal(fn('v1.0.0'), true);
    assert.equal(fn('v2.0.0'), true);
    assert.equal(fn('v6.0.0'), true);
    assert.equal(fn('v12.0.0'), true);

    assert.equal(fn('main'), false);
    assert.equal(fn('latest'), false);
    assert.equal(fn('mascot'), false);
    assert.equal(fn('v0.0.0'), false);
    assert.equal(fn('v0.1.0'), false);
    assert.equal(fn('v6.0.1'), false);
    assert.equal(fn('v6.1.0'), false);
    assert.equal(fn('v6'), false);
    assert.equal(fn('6.0.0'), false);
  }

  assert.equal(swHelpers.isMinorVersionBranch('v0.1.0'), true);
  assert.equal(swHelpers.isMinorVersionBranch('v0.9.0'), true);
  assert.equal(swHelpers.isMinorVersionBranch('v6.1.0'), true);
  assert.equal(swHelpers.isMinorVersionBranch('v6.2.0'), true);
  assert.equal(swHelpers.isMinorVersionBranch('v6.0.0'), false);
  assert.equal(swHelpers.isMinorVersionBranch('v6.0.1'), false);
  assert.equal(swHelpers.isMinorVersionBranch('v0.0.1'), false);
  assert.equal(swHelpers.isMinorVersionBranch('v6.1.2'), false);
  assert.equal(swHelpers.isMinorVersionBranch('v0.0.0'), false);

  for (const fn of [swHelpers.isSelectableBranch, manifestGenerator.isSelectableBranch]) {
    assert.equal(fn('main'), true);
    assert.equal(fn('latest'), true);
    assert.equal(fn('v1.0.0'), true);
    assert.equal(fn('v6.0.0'), true);
    assert.equal(fn('v6.1.0'), true);
    assert.equal(fn('v0.5.0'), true);

    assert.equal(fn('mascot'), false);
    assert.equal(fn('feature/x'), false);
    assert.equal(fn('v6.0.1'), false);
    assert.equal(fn('v0.0.1'), false);
    assert.equal(fn('v6.1.2'), false);
    assert.equal(fn('v0.0.0'), false);
  }

  assert.equal(swHelpers.getBranchCacheName('main'), 'carnsi-site-latest');
  assert.equal(swHelpers.getBranchCacheName('latest'), 'carnsi-site-latest');
  assert.equal(swHelpers.getBranchCacheName('v6.0.0'), 'carnsi-site-v6.0.0');
  assert.equal(swHelpers.getBranchCacheName('v6.1.0'), 'carnsi-site-v6.1.0');
  assert.equal(swHelpers.getBranchCacheName('v0.5.0'), 'carnsi-site-v0.5.0');
  assert.equal(swHelpers.getBranchCacheName('v12.0.0'), 'carnsi-site-v12.0.0');
  assert.equal(swHelpers.getBranchCacheName('mascot'), null);
  assert.equal(swHelpers.getBranchCacheName('v6.0.1'), null);
  assert.equal(swHelpers.getBranchCacheName('v0.0.2'), null);

  const sorted = swHelpers.sortSelectableBranches([
    { name: 'v2.0.0' },
    { name: 'v0.2.0' },
    { name: 'v10.0.0' },
    { name: 'v6.1.0' },
    { name: 'latest', isDefault: true },
    { name: 'v1.0.0' },
    { name: 'v0.9.0' },
    { name: 'v6.3.0' },
    { name: 'v6.0.0' },
  ]);
  assert.deepEqual(
    sorted.map((b) => b.name),
    ['latest', 'v10.0.0', 'v6.3.0', 'v6.1.0', 'v6.0.0', 'v2.0.0', 'v1.0.0', 'v0.9.0', 'v0.2.0']
  );
});

test('normalizeRequestPath strips query/hash and resolves directory indexes', () => {
  assert.deepEqual(swHelpers.normalizeRequestPath('/'), ['/index.html', '/']);
  assert.deepEqual(swHelpers.normalizeRequestPath('https://carn.si/apps/?foo=1#bar'), ['/apps/index.html', '/apps/']);
  assert.deepEqual(swHelpers.normalizeRequestPath('/apps/apps.css?v=ctx4'), ['/apps/apps.css']);
  assert.deepEqual(swHelpers.normalizeRequestPath('/portfolio'), ['/portfolio', '/portfolio/index.html']);
});

test('getTrailingSlashRedirectUrl redirects extensionless directory index matches', () => {
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio', '/portfolio/index.html'),
    'https://carn.si/portfolio/'
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio?view=cv#experience', '/portfolio/index.html'),
    'https://carn.si/portfolio/?view=cv#experience'
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/apps/rc-travel', '/apps/rc-travel/index.html'),
    'https://carn.si/apps/rc-travel/'
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio/', '/portfolio/index.html'),
    null
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio/index.html', '/portfolio/index.html'),
    null
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/', '/index.html'),
    null
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/apps/apps.css', '/apps/apps.css'),
    null
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio', '/portfolio', {
      redirected: true,
      url: 'https://carn.si/portfolio/',
    }),
    'https://carn.si/portfolio/'
  );
  assert.equal(
    swHelpers.getTrailingSlashRedirectUrl('https://carn.si/portfolio', '/portfolio', {
      redirected: false,
      url: 'https://carn.si/portfolio',
    }),
    null
  );
});

test('injectVersionManagerIntoHtml injects virtual CSS/JS without duplicating', () => {
  const rawHtml = '<!DOCTYPE html><html><head><title>Old</title></head><body><h1>Hi</h1></body></html>';
  const injected = swHelpers.injectVersionManagerIntoHtml(rawHtml);

  assert.ok(injected.includes('href="/__site-cache/site-cache.css"'));
  assert.ok(injected.includes('src="/__site-cache/site-cache.js"'));
  assert.ok(injected.indexOf('site-cache.css') < injected.indexOf('</head>'));
  assert.ok(injected.indexOf('site-cache.js') < injected.indexOf('</body>'));

  const alreadyInjected = swHelpers.injectVersionManagerIntoHtml(injected);
  assert.equal(alreadyInjected, injected);

  const modernHtml = '<html><head></head><body><script src="js/site-cache.js" defer></script></body></html>';
  assert.equal(swHelpers.injectVersionManagerIntoHtml(modernHtml), modernHtml);
});

test('compareVersions detects out-of-date and dismissed states', () => {
  const active = { commit: 'aaa1111', label: 'v8.5.0', shortCommit: 'aaa1111' };
  const same = { commit: 'aaa1111', label: 'v8.5.0', shortCommit: 'aaa1111' };
  const newer = { commit: 'bbb2222', label: 'v8.5.1', shortCommit: 'bbb2222' };

  const upToDate = swHelpers.compareVersions(active, same, null);
  assert.equal(upToDate.isOutOfDate, false);
  assert.equal(upToDate.isDismissed, false);

  const outdated = swHelpers.compareVersions(active, newer, null);
  assert.equal(outdated.isOutOfDate, true);
  assert.equal(outdated.isDismissed, false);
  assert.equal(outdated.currentLabel, 'v8.5.0');
  assert.equal(outdated.latestLabel, 'v8.5.1');

  const dismissed = swHelpers.compareVersions(active, newer, 'bbb2222');
  assert.equal(dismissed.isOutOfDate, true);
  assert.equal(dismissed.isDismissed, true);

  const differentNewer = swHelpers.compareVersions(active, { commit: 'ccc3333', label: 'v8.5.2' }, 'bbb2222');
  assert.equal(differentNewer.isOutOfDate, true);
  assert.equal(differentNewer.isDismissed, false);
});

test('site-manifest.json contains latest (default) and major branches only', () => {
  const manifestPath = path.join(REPO_ROOT, 'site-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.repo, 'RileyCarney/rileycarney.github.io');
  assert.ok(manifest.commit && manifest.commit.length >= 7);
  assert.ok(manifest.version);
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0);
  assert.equal(manifest.fileCount, manifest.files.length);

  const paths = new Set(manifest.files.map((f) => f.path));
  assert.equal(paths.has('index.html'), true);
  assert.equal(paths.has('apps/index.html'), true);
  assert.equal(paths.has('portfolio/index.html'), true);
  assert.equal(paths.has('websiteAnimation.gif'), false);
  assert.equal(paths.has('README.md'), false);
  assert.equal(paths.has('apps/.Archive/is-it-true/index.html'), false);
  for (const p of paths) {
    assert.equal(p.startsWith('.git/'), false, `unexpected .git entry: ${p}`);
  }

  assert.ok(Array.isArray(manifest.branches) && manifest.branches.length >= 2);
  assert.equal(manifest.branches[0].name, 'latest');
  assert.equal(manifest.branches[0].gitBranch, 'main');
  assert.equal(manifest.branches[0].isDefault, true);

  const branchNames = new Set(manifest.branches.map((b) => b.name));
  assert.equal(branchNames.has('latest'), true);
  assert.equal(branchNames.has('v6.0.0'), true);
  assert.equal(branchNames.has('mascot'), false);

  assert.ok(Array.isArray(manifest.recentCommits) && manifest.recentCommits.length > 0);
});

test('apps/index.html exposes pixel-icon settings grid directly in bottom-left taskbar menu and focused sections', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  assert.ok(html.includes('id="settings-site-versions-body"'));
  assert.ok(html.includes('id="settings-account-section"'));
  assert.ok(!html.includes('id="taskbar-settings-toggle"'));
  assert.ok(!html.includes('id="taskbar-settings-submenu"'));
  assert.ok(!html.includes('id="left-apps-toggle"'));
  assert.ok(html.includes('id="left-apps-groups"'));
  assert.ok(html.includes('id="app-category-panel"'));
  assert.ok(html.includes('id="app-category-grid"'));
  assert.ok(html.includes('id="taskbar-settings-grid"'));
  assert.ok(html.includes('id="mobile-settings-grid"'));

  const tbMenuMatch = html.match(/<div id="taskbar-shell-menu"[\s\S]*?<div class="taskbar-settings-group"[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(tbMenuMatch, 'taskbar-shell-menu must contain taskbar-settings-group directly');
  const tbSettingsGroupMatch = html.match(/<div class="taskbar-settings-group"[^>]*>\s*<div class="taskbar-settings-heading">Settings<\/div>\s*<div id="taskbar-settings-grid"[\s\S]*?id="taskbar-auth-signin"[\s\S]*?<\/div>/);
  assert.ok(tbSettingsGroupMatch, 'taskbar-auth-signin must be inside the taskbar settings group');
  const mbSettingsGroupMatch = html.match(/<div class="taskbar-settings-group"[^>]*>\s*<div class="taskbar-settings-heading">Settings<\/div>\s*<div id="mobile-settings-grid"[\s\S]*?id="mobile-auth-signin"[\s\S]*?<\/div>/);
  assert.ok(mbSettingsGroupMatch, 'mobile-auth-signin must be inside the mobile settings group');

  const iconIds = [
    'taskbar-settings-account',
    'taskbar-settings-org',
    'taskbar-settings-npc',
    'taskbar-settings-appearance',
    'taskbar-settings-version',
    'taskbar-auth-signin',
    'taskbar-auth-logout',
    'mobile-settings-account',
    'mobile-settings-org',
    'mobile-settings-npc',
    'mobile-settings-appearance',
    'mobile-settings-version',
    'mobile-auth-signin',
    'mobile-auth-logout',
  ];
  for (const id of iconIds) {
    const btnRe = new RegExp(`<button[^>]*id="${id}"[\\s\\S]*?<\\/button>`);
    const match = html.match(btnRe);
    assert.ok(match, `missing settings icon button: ${id}`);
    assert.ok(
      match[0].includes('shape-rendering="crispEdges"'),
      `settings icon button ${id} must contain a crisp pixel-art SVG`
    );
  }

  for (const key of ['account', 'org', 'npc', 'version']) {
    assert.ok(
      html.includes(`data-settings-section="${key}"`),
      `missing settings section: ${key}`
    );
  }
  assert.equal(
    html.includes('data-settings-section="appearance"'),
    false,
    'appearance popup section should be removed (Style icon opens Manager on styles tab)'
  );

  const css = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.css'), 'utf8');
  assert.ok(
    /\.settings-section\[hidden\]\s*\{[^}]*display\s*:\s*none/i.test(css),
    'apps.css must hide .settings-section[hidden] so single-setting popups show only the selected section'
  );
});

test('new site-cache files contain no inline styles or unsafe innerHTML', () => {
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');

  assert.equal(/\bstyle\s*=\s*["']/.test(swSrc), false, 'sw.js must not emit inline style attributes');
  assert.equal(/\bstyle\s*=\s*["']/.test(jsSrc), false, 'js/site-cache.js must not emit inline style attributes');
  assert.equal(/\.innerHTML\s*=/.test(jsSrc), false, 'js/site-cache.js must not assign innerHTML');
  assert.equal(/<style\b/i.test(swSrc), false, 'sw.js must not inject inline <style> tags');
  assert.equal(/<style\b/i.test(jsSrc), false, 'js/site-cache.js must not inject inline <style> tags');
});

test('site-cache.css matches the current --d-* sharp design style', () => {
  const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'css/site-cache.css'), 'utf8');

  assert.ok(cssSrc.includes('var(--d-surface'), 'site-cache.css must use --d-surface');
  assert.ok(cssSrc.includes('var(--d-text'), 'site-cache.css must use --d-text');
  assert.ok(cssSrc.includes('var(--d-accent'), 'site-cache.css must use --d-accent');
  assert.ok(cssSrc.includes('var(--d-border'), 'site-cache.css must use --d-border');
  assert.ok(cssSrc.includes('var(--d-radius, 0px)'), 'site-cache.css must use --d-radius defaulting to 0px');
  assert.equal(/backdrop-filter\s*:/i.test(cssSrc), false, 'site-cache.css must not use backdrop-filter blur');
  assert.equal(/#2563eb|#0f1219|#141923/i.test(cssSrc), false, 'site-cache.css must not contain legacy dark glass colors');
});

test('cache export helpers encode bytes and build safe filenames', () => {
  assert.equal(swHelpers.bytesToBase64(new Uint8Array(0)), '');
  assert.equal(
    swHelpers.bytesToBase64(new TextEncoder().encode('carn.si cache')),
    Buffer.from('carn.si cache').toString('base64')
  );

  // Larger than chunk size (0x8000 = 32768)
  const big = new Uint8Array(40000);
  for (let i = 0; i < big.length; i++) big[i] = i % 251;
  assert.equal(swHelpers.bytesToBase64(big), Buffer.from(big).toString('base64'));

  assert.equal(
    swHelpers.buildCacheExportFilename({ branch: 'latest', shortCommit: 'cfd6c76' }, '2026-12-27T00:00:00.000Z'),
    'carnsi-site-cache-latest-cfd6c76.json'
  );
  assert.equal(
    swHelpers.buildCacheExportFilename({ branch: 'v6.0.0', commit: 'abcdef1234567890' }, '2026-12-27T00:00:00.000Z'),
    'carnsi-site-cache-v6.0.0-abcdef1.json'
  );
  assert.equal(
    swHelpers.buildCacheExportFilename(null, '2026-12-27T12:00:00.000Z'),
    'carnsi-site-cache-export-2026-12-27.json'
  );

  assert.equal(
    swHelpers.buildSiteExportFilename({ branch: 'latest', shortCommit: 'cfd6c76' }, '2026-12-27T00:00:00.000Z'),
    'carnsi-site-latest-cfd6c76.zip'
  );
  assert.equal(
    swHelpers.buildSiteExportFilename({ branch: 'v6.0.0', commit: 'abcdef1234567890' }, '2026-12-27T00:00:00.000Z'),
    'carnsi-site-v6.0.0-abcdef1.zip'
  );
  assert.equal(
    swHelpers.buildSiteExportFilename(null, '2026-12-27T12:00:00.000Z'),
    'carnsi-site-export-2026-12-27.zip'
  );
});

test('site-cache removes export buttons and Site Exporter owns export and updater actions', () => {
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
  const cacheJsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  const exporterJsSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/app.js'), 'utf8');

  assert.ok(swSrc.includes("case 'EXPORT_SITE':"), 'sw.js must handle EXPORT_SITE');
  assert.ok(swSrc.includes('function exportSiteData('), 'sw.js must define exportSiteData');
  assert.equal(cacheJsSrc.includes("'Export Site'"), false, 'js/site-cache.js must not render Export Site button');
  assert.equal(cacheJsSrc.includes("'Export Blank Site'"), false, 'js/site-cache.js must not render Export Blank Site button');
  assert.equal(cacheJsSrc.includes("'Export Repo (.zip)'"), false, 'js/site-cache.js must not render Export Repo (.zip) button');
  assert.equal(cacheJsSrc.includes("'Site Exporter'"), false, 'js/site-cache.js must not render Site Exporter button');
  assert.ok(exporterJsSrc.includes("sendSwMessage('EXPORT_SITE'"), 'apps/site-exporter/app.js must send EXPORT_SITE');
  assert.ok(exporterJsSrc.includes("sendSwMessage('CHECK_UPDATE')"), 'apps/site-exporter/app.js must send CHECK_UPDATE');
  assert.ok(exporterJsSrc.includes("sendSwMessage('DOWNLOAD_CURRENT'"), 'apps/site-exporter/app.js must send DOWNLOAD_CURRENT');
});

test('site-cache falls back to Active status, refresh icon, and Storage used after 3s timeout or offline', () => {
  const cacheJsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  assert.ok(cacheJsSrc.includes('var LOAD_TIMEOUT_MS = 3000;'), 'must define 3s LOAD_TIMEOUT_MS');
  assert.ok(cacheJsSrc.includes('function scheduleInitLoadTimeout()'), 'must schedule init load timeout');
  assert.ok(cacheJsSrc.includes('function isSiteCacheOffline()'), 'js/site-cache.js must define isSiteCacheOffline');
  assert.ok(cacheJsSrc.includes("window.addEventListener('offline'"), 'must listen for offline event');
  assert.ok(cacheJsSrc.includes("window.addEventListener('online'"), 'must listen for online event');
  assert.ok(cacheJsSrc.includes('if (isSiteCacheOffline())'), 'renderBranchListInto must short-circuit when offline');
  assert.ok(cacheJsSrc.includes('function createRefreshIconSvg()'), 'must render recycle/refresh SVG icon');
  assert.ok(cacheJsSrc.includes('function retryConnection()'), 'must define retryConnection');
  assert.ok(cacheJsSrc.includes('sc-refresh-conn-btn'), 'must render refresh connection button');
  assert.ok(cacheJsSrc.includes("'Refresh connection'"), 'refresh connection button must have accessible label');
  assert.ok(cacheJsSrc.includes('storageEstimateText'), 'offline fallback must render Storage used when available');
});

test('update prompt toast and version pill are scoped to /apps/ hub without built-in version menu', () => {
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');

  assert.ok(jsSrc.includes('function isAppsHubPath()'), 'js/site-cache.js must define isAppsHubPath');
  assert.ok(jsSrc.includes('function canShowUpdateToast()'), 'js/site-cache.js must define canShowUpdateToast');
  assert.ok(jsSrc.includes('if (!isAppsHubPath()) return false;'), 'update toast must scope to /apps/ hub only');
  assert.ok(jsSrc.includes('if (ensureSettingsMount()) return false;'), 'update toast must stay hidden when built-in version menu exists');
  assert.ok(jsSrc.includes('isAppsHubPath() && active && active.source === \'git\' && !hasSettingsMount'), 'version pill must stay hidden on standalone apps opened in a new window');
  assert.ok(jsSrc.includes('window.RCIAM.getEffectiveContext('), 'update toast must verify IAM context when present');
  assert.ok(jsSrc.includes('canShowUpdateToast() &&'), 'renderUpdateToast must gate visibility with canShowUpdateToast()');
  assert.ok(jsSrc.includes('function getVersionReloadTarget()'), 'site-cache.js must reload /apps/ when switching versions inside /apps/');
  assert.ok(swSrc.includes('function isAppsPath('), 'sw.js must scope version-manager HTML injection to /apps/ hub');

  assert.equal(swHelpers.isAppsPath('/apps'), true);
  assert.equal(swHelpers.isAppsPath('/apps/'), true);
  assert.equal(swHelpers.isAppsPath('/apps/index.html'), true);
  assert.equal(swHelpers.isAppsPath('/apps/rc-travel/'), false);
  assert.equal(swHelpers.isAppsPath('/apps/rc-travel/index.html'), false);
  assert.equal(swHelpers.isAppsPath('/apps/to-do-list/index.html'), false);
  assert.equal(swHelpers.isAppsPath('/portfolio/index.html'), false);
  assert.equal(swHelpers.isAppsPath('/'), false);
});

test('RCIAM website version policies control allowed latest, vN.M.0, and vN.0.0 branches', () => {
  const RCIAM = require(path.join(REPO_ROOT, 'apps/system/auth/iam.js'));
  const map = new Map();
  const rawStorage = {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); }
  };
  const opts = { rawStorage };

  const org = RCIAM.createOrg('Version Lab', 'adminUser', opts);
  RCIAM.addMember(org.id, 'adminUser', 'memberUser', 'member', opts);

  // Default allows latest, v6.0.0, v6.2.0, v0.5.0; rejects patch branches
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'latest', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.0.0', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.2.0', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v0.5.0', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.0.1', opts).allowed, false);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v0.0.1', opts).allowed, false);

  // Non-admin cannot change policy
  assert.throws(() => RCIAM.setSiteVersionPolicy(org.id, 'memberUser', { allowMinor: false }, opts));

  // Disable minor branches
  RCIAM.setSiteVersionPolicy(org.id, 'adminUser', { mode: 'all', allowMinor: false }, opts);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'latest', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.0.0', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.2.0', opts).allowed, false);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v0.5.0', opts).allowed, false);

  // Block a specific version via deniedVersions
  RCIAM.setSiteVersionPolicy(org.id, 'adminUser', { allowMinor: true, deniedVersions: ['v6.0.0'] }, opts);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.0.0', opts).allowed, false);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.2.0', opts).allowed, true);

  // Reject patch branch in setSiteVersionPolicy
  assert.throws(() => RCIAM.setSiteVersionPolicy(org.id, 'adminUser', { deniedVersions: ['v6.0.1'] }, opts));

  // Allowlist mode permits only listed versions
  RCIAM.setSiteVersionPolicy(org.id, 'adminUser', { mode: 'allowlist', allowedVersions: ['latest', 'v6.1.0'] }, opts);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'latest', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.1.0', opts).allowed, true);
  assert.equal(RCIAM.isSiteVersionAllowed('memberUser', 'v6.0.0', opts).allowed, false);

  // Policy persists on reload
  const reloaded = RCIAM.getSiteVersionPolicy(org.id, opts);
  assert.equal(reloaded.mode, 'allowlist');
  assert.deepEqual(reloaded.allowedVersions, ['latest', 'v6.1.0']);

  const filtered = RCIAM.filterAllowedSiteVersions('memberUser', [
    { id: 'latest', name: 'latest' },
    { id: 'v6.1.0', name: 'v6.1.0' },
    { id: 'v6.0.0', name: 'v6.0.0' },
    { id: 'v6.0.1', name: 'v6.0.1' },
  ], opts);
  assert.deepEqual(filtered.map((b) => b.id), ['latest', 'v6.1.0']);
});

test('Site Exporter exposes GitHub repository .zip export for active version', () => {
  const engineSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/exporter-engine.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/index.html'), 'utf8');
  assert.ok(engineSrc.includes("var REPO_SLUG = REPO_OWNER + '/' + REPO_NAME;"));
  assert.ok(engineSrc.includes('function resolveRepoZipRef('));
  assert.ok(engineSrc.includes('function buildRepoZipUrl('));
  assert.ok(appSrc.includes('function handleExportRepoZip('));
  assert.ok(htmlSrc.includes('Export Repo (.zip)'));
  assert.ok(engineSrc.includes("'/archive/' + encodeURIComponent(safeRef) + '.zip'"));
});

test('site-db-restore.js builds valid ZIP archives verifiable with Python zipfile', async () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const dbTransfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));
  const AppStore = require(path.join(REPO_ROOT, 'apps/app-store.js'));

  assert.equal(dbTransfer.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  const binary = new Uint8Array([0, 1, 2, 250, 254, 255, 42]);
  const entries = [
    { path: 'index.html', data: '<!DOCTYPE html><html><body>héllo</body></html>' },
    { path: 'apps/bin/sample.bin', data: binary },
    { path: 'empty.txt', data: '' },
    { path: 'apps/dir/', data: 'ignored' },
  ];

  const parts = dbTransfer.buildZipParts(entries);
  assert.ok(Array.isArray(parts) && parts.length > 0);
  const zipBytes = dbTransfer.buildZip(entries);
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  // Cross-platform verification via AppStore's pure-JS ZIP parser (validates EOCD, CD, LFH, sizes, CRC-32)
  const parsedEntries = await AppStore.parseZipBuffer(zipBytes);
  const decoder = new TextDecoder('utf-8');
  assert.deepEqual(
    parsedEntries.map((e) => e.name),
    ['index.html', 'apps/bin/sample.bin', 'empty.txt']
  );
  assert.equal(decoder.decode(parsedEntries[0].bytes), '<!DOCTYPE html><html><body>héllo</body></html>');
  assert.deepEqual(Array.from(parsedEntries[1].bytes), Array.from(binary));
  assert.equal(decoder.decode(parsedEntries[2].bytes), '');

  // Optional Python zipfile cross-check when a working Python 3 interpreter is available
  const tmpZip = path.join(os.tmpdir(), `carnsi-site-test-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, zipBytes);
  try {
    const pyScript = `import sys, zipfile, json
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    bad = z.testzip()
    assert bad is None, f'bad crc: {bad}'
    names = z.namelist()
    print(json.dumps({
        'names': names,
        'index': z.read('index.html').decode('utf-8'),
        'bin': list(z.read('apps/bin/sample.bin')),
        'empty': z.read('empty.txt').decode('utf-8')
    }))`;
    let out = '';
    for (const pyBin of ['python3', 'python']) {
      try {
        const candidate = execFileSync(pyBin, ['-c', pyScript, tmpZip], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (candidate) {
          out = candidate;
          break;
        }
      } catch {
        // Interpreter not installed or Windows Store stub
      }
    }
    if (out) {
      const parsed = JSON.parse(out);
      assert.deepEqual(parsed.names, ['index.html', 'apps/bin/sample.bin', 'empty.txt']);
      assert.equal(parsed.index, '<!DOCTYPE html><html><body>héllo</body></html>');
      assert.deepEqual(parsed.bin, Array.from(binary));
      assert.equal(parsed.empty, '');
    }
  } finally {
    try { fs.unlinkSync(tmpZip); } catch {}
  }
});

test('site-db-restore.js serializes and deserializes complex values safely', async () => {
  const dbTransfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));
  const u8 = new Uint8Array([1, 2, 3, 255]);
  const ab = new Uint8Array([9, 8, 7]).buffer;
  const date = new Date('2026-12-27T18:00:00.000Z');
  const map = new Map([['k', { nested: true }]]);
  const set = new Set(['a', 2]);

  const input = { u8, ab, date, map, set, arr: [1, 'two', null], plain: { ok: true } };
  const serialized = await dbTransfer.serializeValue(input);
  const jsonRoundTrip = JSON.parse(JSON.stringify(serialized));
  const restored = dbTransfer.deserializeValue(jsonRoundTrip);

  assert.ok(restored.u8 instanceof Uint8Array);
  assert.deepEqual(Array.from(restored.u8), [1, 2, 3, 255]);
  assert.ok(restored.ab instanceof ArrayBuffer);
  assert.deepEqual(Array.from(new Uint8Array(restored.ab)), [9, 8, 7]);
  assert.ok(restored.date instanceof Date);
  assert.equal(restored.date.toISOString(), '2026-12-27T18:00:00.000Z');
  assert.ok(restored.map instanceof Map);
  assert.deepEqual(restored.map.get('k'), { nested: true });
  assert.ok(restored.set instanceof Set);
  assert.equal(restored.set.has('a'), true);
  assert.equal(restored.set.has(2), true);
  assert.deepEqual(restored.arr, [1, 'two', null]);
  assert.deepEqual(restored.plain, { ok: true });

  // Prototype pollution guard
  const poisoned = JSON.parse('{"__proto__":{"polluted":true},"safe":1}');
  const cleaned = dbTransfer.deserializeValue(poisoned);
  assert.equal(cleaned.safe, 1);
  assert.equal(({}).polluted, undefined);
});

test('site-db-restore.js captures and restores localStorage and IndexedDB snapshots', async () => {
  const dbTransfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));

  function makeStorage(initial) {
    const map = new Map(Object.entries(initial || {}));
    return {
      getItem(k) { return map.has(k) ? map.get(k) : null; },
      setItem(k, v) { map.set(k, String(v)); },
      removeItem(k) { map.delete(k); },
      key(i) { return Array.from(map.keys())[i] ?? null; },
      get length() { return map.size; },
      keys() { return Array.from(map.keys()); },
      dump() { return Object.fromEntries(map.entries()); },
    };
  }

  function makeFakeIdb(initialDbs) {
    const dbs = new Map();
    for (const [name, def] of Object.entries(initialDbs || {})) {
      dbs.set(name, {
        version: def.version || 1,
        stores: new Map(
          Object.entries(def.stores || {}).map(([sn, st]) => [
            sn,
            {
              keyPath: st.keyPath ?? null,
              autoIncrement: Boolean(st.autoIncrement),
              indexes: (st.indexes || []).slice(),
              records: (st.records || []).map((r) => ({ key: r.key, value: r.value })),
            },
          ])
        ),
      });
    }

    function asyncReq(fn) {
      const req = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: null, error: null };
      queueMicrotask(() => fn(req));
      return req;
    }

    function makeDbHandle(name, data) {
      return {
        name,
        version: data.version,
        get objectStoreNames() {
          const names = Array.from(data.stores.keys());
          names.contains = (n) => data.stores.has(n);
          return names;
        },
        close() {},
        createObjectStore(sn, opts) {
          const st = {
            keyPath: opts && opts.keyPath !== undefined ? opts.keyPath : null,
            autoIncrement: Boolean(opts && opts.autoIncrement),
            indexes: [],
            records: [],
          };
          data.stores.set(sn, st);
          return {
            createIndex(ixn, kp, ixOpts) {
              st.indexes.push({ name: ixn, keyPath: kp, unique: Boolean(ixOpts && ixOpts.unique), multiEntry: Boolean(ixOpts && ixOpts.multiEntry) });
            },
          };
        },
        transaction(sn) {
          const st = data.stores.get(sn);
          const tx = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore() {
              return {
                name: sn,
                keyPath: st.keyPath,
                autoIncrement: st.autoIncrement,
                get indexNames() {
                  return st.indexes.map((ix) => ix.name);
                },
                index(ixn) {
                  return st.indexes.find((ix) => ix.name === ixn);
                },
                openCursor() {
                  const cr = { onsuccess: null, onerror: null, result: null };
                  let idx = 0;
                  const step = () => {
                    queueMicrotask(() => {
                      if (idx >= st.records.length) {
                        cr.result = null;
                        if (cr.onsuccess) cr.onsuccess();
                        queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                        return;
                      }
                      const rec = st.records[idx++];
                      cr.result = {
                        key: rec.key,
                        value: rec.value,
                        continue: step,
                      };
                      if (cr.onsuccess) cr.onsuccess();
                    });
                  };
                  step();
                  return cr;
                },
                put(val, key) {
                  const effectiveKey = st.keyPath != null ? val[st.keyPath] : key;
                  const existing = st.records.findIndex((r) => (st.keyPath != null ? r.value[st.keyPath] : r.key) === effectiveKey);
                  const entry = { key: st.keyPath != null ? undefined : key, value: val };
                  if (existing >= 0) st.records[existing] = entry;
                  else st.records.push(entry);
                  queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                },
              };
            },
          };
          return tx;
        },
      };
    }

    return {
      dbs,
      async databases() {
        return Array.from(dbs.entries()).map(([name, d]) => ({ name, version: d.version }));
      },
      open(name, version) {
        return asyncReq((req) => {
          let data = dbs.get(name);
          const needsUpgrade = !data || (version !== undefined && version > data.version);
          if (!data) {
            data = { version: version || 1, stores: new Map() };
            dbs.set(name, data);
          } else if (version !== undefined && version > data.version) {
            data.version = version;
          }
          const handle = makeDbHandle(name, data);
          req.result = handle;
          if (needsUpgrade && req.onupgradeneeded) req.onupgradeneeded();
          if (req.onsuccess) req.onsuccess();
        });
      },
      deleteDatabase(name) {
        return asyncReq((req) => {
          dbs.delete(name);
          if (req.onsuccess) req.onsuccess();
        });
      },
    };
  }

  const srcStorage = makeStorage({
    rc_calendar_events_v1: '[{"title":"Demo"}]',
    [dbTransfer.RESTORED_MARKER_KEY]: 'old-marker',
  });
  const srcIdb = makeFakeIdb({
    'carnsi-site-cache': {
      version: 1,
      stores: { kv: { keyPath: null, records: [{ key: 'k', value: 'skip-me' }] } },
    },
    'amazon-returns': {
      version: 2,
      stores: {
        items: {
          keyPath: 'id',
          indexes: [{ name: 'byName', keyPath: 'name', unique: false, multiEntry: false }],
          records: [{ value: { id: 'r1', name: 'Widget', raw: new Uint8Array([7, 8]) } }],
        },
      },
    },
    'kv-store': {
      version: 1,
      stores: {
        kv: {
          keyPath: null,
          records: [{ key: 'alpha', value: { count: 3 } }],
        },
      },
    },
  });

  const snapshot = await dbTransfer.captureBrowserDatabases({
    rawStorage: srcStorage,
    rawIdb: srcIdb,
    snapshotId: 'snap-1',
  });

  assert.equal(snapshot.format, 'carnsi-site-db-snapshot');
  assert.equal(snapshot.snapshotId, 'snap-1');
  assert.equal(snapshot.localStorage.rc_calendar_events_v1, '[{"title":"Demo"}]');
  assert.equal(dbTransfer.RESTORED_MARKER_KEY in snapshot.localStorage, false);
  assert.equal('carnsi-site-cache' in snapshot.indexedDB, false);
  assert.ok('amazon-returns' in snapshot.indexedDB);
  assert.ok('kv-store' in snapshot.indexedDB);

  // Restore into clean browser storage
  const dstStorage = makeStorage({});
  const dstIdb = makeFakeIdb({});
  const first = dbTransfer.restoreBrowserDatabases(JSON.parse(JSON.stringify(snapshot)), {
    rawStorage: dstStorage,
    rawIdb: dstIdb,
  });
  assert.equal(first.skipped, false);
  // localStorage is restored synchronously
  assert.equal(dstStorage.getItem('rc_calendar_events_v1'), '[{"title":"Demo"}]');
  const firstSummary = await first.promise;
  assert.equal(firstSummary.skipped, false);
  assert.equal(dstStorage.getItem(dbTransfer.RESTORED_MARKER_KEY), 'snap-1');
  assert.equal(dstIdb.dbs.get('amazon-returns').version, 2);
  assert.deepEqual(
    Array.from(dstIdb.dbs.get('amazon-returns').stores.get('items').records[0].value.raw),
    [7, 8]
  );
  assert.equal(dstIdb.dbs.get('kv-store').stores.get('kv').records[0].key, 'alpha');
  assert.deepEqual(dstIdb.dbs.get('kv-store').stores.get('kv').records[0].value, { count: 3 });

  // Same snapshotId must skip and preserve local edits
  dstStorage.setItem('rc_calendar_events_v1', '[{"title":"Edited"}]');
  const second = dbTransfer.restoreBrowserDatabases(snapshot, {
    rawStorage: dstStorage,
    rawIdb: dstIdb,
  });
  assert.equal(second.skipped, true);
  await second.promise;
  assert.equal(dstStorage.getItem('rc_calendar_events_v1'), '[{"title":"Edited"}]');

  // New snapshotId must restore again
  const nextSnapshot = Object.assign({}, snapshot, {
    snapshotId: 'snap-2',
    localStorage: { rc_calendar_events_v1: '[{"title":"Updated"}]' },
  });
  const third = dbTransfer.restoreBrowserDatabases(nextSnapshot, {
    rawStorage: dstStorage,
    rawIdb: dstIdb,
  });
  assert.equal(third.skipped, false);
  await third.promise;
  assert.equal(dstStorage.getItem('rc_calendar_events_v1'), '[{"title":"Updated"}]');
  assert.equal(dstStorage.getItem(dbTransfer.RESTORED_MARKER_KEY), 'snap-2');
});

test('site-db-restore.js injects restore scripts idempotently and has no unsafe DOM code', () => {
  const dbTransfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));
  const src = fs.readFileSync(path.join(REPO_ROOT, 'js/site-db-restore.js'), 'utf8');

  assert.equal(/\bstyle\s*=\s*["']/.test(src), false, 'js/site-db-restore.js must not emit inline style attributes');
  assert.equal(/\.innerHTML\s*=/.test(src), false, 'js/site-db-restore.js must not assign innerHTML');

  const rootHtml = '<html><body><script src="js/loader.js" defer></script></body></html>';
  const patchedRoot = dbTransfer.injectDbRestoreIntoHtml(rootHtml, '');
  assert.ok(patchedRoot.includes('src="site-db-snapshot.js"'));
  assert.ok(patchedRoot.includes('src="js/site-db-restore.js"'));
  assert.ok(patchedRoot.indexOf('site-db-snapshot.js') < patchedRoot.indexOf('js/loader.js'));
  assert.equal(dbTransfer.injectDbRestoreIntoHtml(patchedRoot, ''), patchedRoot);

  const appsHtml = '<html><body><script src="../js/site-db-restore.js" defer></script><script src="system/crypto/rccrypto.js" defer></script></body></html>';
  const patchedApps = dbTransfer.injectDbRestoreIntoHtml(appsHtml, '../');
  assert.ok(patchedApps.includes('src="../site-db-snapshot.js"'));
  assert.equal((patchedApps.match(/site-db-restore\.js/g) || []).length, 1);
  assert.ok(patchedApps.indexOf('../site-db-snapshot.js') < patchedApps.indexOf('../js/site-db-restore.js'));
  assert.equal(dbTransfer.injectDbRestoreIntoHtml(patchedApps, '../'), patchedApps);

  const snapJs = dbTransfer.buildSnapshotScript({ ok: true, sep: '\u2028\u2029' });
  assert.ok(snapJs.startsWith('window.__CARNSI_SITE_DB_SNAPSHOT__ = '));
  assert.equal(snapJs.includes('\u2028'), false);
  assert.equal(snapJs.includes('\u2029'), false);
});

test('extractMajorVersionFromCommitMessage parses PR merge and direct major release subjects', () => {
  assert.equal(
    swHelpers.extractMajorVersionFromCommitMessage('Merge pull request #58 from RileyCarney/v9.0.0\n\nbody'),
    'v9.0.0'
  );
  assert.equal(
    swHelpers.extractMajorVersionFromCommitMessage('Merge pull request #6 from RileyCarney/v2.0.0'),
    'v2.0.0'
  );
  assert.equal(
    swHelpers.extractMajorVersionFromCommitMessage('v10.0.0: Major release'),
    'v10.0.0'
  );
  assert.equal(
    swHelpers.extractMajorVersionFromCommitMessage('v1.0.0'),
    'v1.0.0'
  );

  assert.equal(
    swHelpers.extractMajorVersionFromCommitMessage('Merge pull request #57 from RileyCarney/v8.9.0'),
    null
  );
  assert.equal(swHelpers.extractMajorVersionFromCommitMessage('v9.5.5'), null);
  assert.equal(swHelpers.extractMajorVersionFromCommitMessage('v0.0.0'), null);
  assert.equal(swHelpers.extractMajorVersionFromCommitMessage('v0.1.0'), null);
  assert.equal(swHelpers.extractMajorVersionFromCommitMessage('Update README.md'), null);
  assert.equal(swHelpers.extractMajorVersionFromCommitMessage(''), null);
});

test('resolveShellAsset wraps all surrounding shell engine paths', () => {
  const expectedJs = { virtualPath: '/__site-cache/site-cache.js', realPath: '/js/site-cache.js' };
  const expectedCss = { virtualPath: '/__site-cache/site-cache.css', realPath: '/css/site-cache.css' };
  const expectedDb = { virtualPath: '/__site-cache/site-db-restore.js', realPath: '/js/site-db-restore.js' };
  const expectedBlank = { virtualPath: '/__site-cache/blank-site-export.js', realPath: '/js/blank-site-export.js' };

  assert.deepEqual(swHelpers.resolveShellAsset('/__site-cache/site-cache.js'), expectedJs);
  assert.deepEqual(swHelpers.resolveShellAsset('/js/site-cache.js?v=1'), expectedJs);
  assert.deepEqual(swHelpers.resolveShellAsset('/__site-cache/site-cache.css'), expectedCss);
  assert.deepEqual(swHelpers.resolveShellAsset('/css/site-cache.css?v=2'), expectedCss);
  assert.deepEqual(swHelpers.resolveShellAsset('/__site-cache/site-db-restore.js'), expectedDb);
  assert.deepEqual(swHelpers.resolveShellAsset('/js/site-db-restore.js#x'), expectedDb);
  assert.deepEqual(swHelpers.resolveShellAsset('/__site-cache/blank-site-export.js'), expectedBlank);
  assert.deepEqual(swHelpers.resolveShellAsset('/js/blank-site-export.js?v=1'), expectedBlank);

  assert.equal(swHelpers.resolveShellAsset('/index.html'), null);
  assert.equal(swHelpers.resolveShellAsset('/apps/index.html'), null);
  assert.equal(swHelpers.resolveShellAsset('/js/landing.js'), null);
  assert.equal(swHelpers.resolveShellAsset('/sw.js'), null);
  assert.equal(swHelpers.resolveShellAsset(''), null);
});

test('mergeSelectableBranches deduplicates, preserves metadata, and sorts descending', () => {
  const merged = swHelpers.mergeSelectableBranches([
    [
      { id: 'latest', name: 'latest', gitBranch: 'main', isDefault: true, commit: 'live1111', shortCommit: 'live111' },
      { id: 'v9.0.0', name: 'v9.0.0', gitBranch: 'v9.0.0', commit: 'live9999', shortCommit: 'live999', subject: '', date: '' },
    ],
    [
      { id: 'v9.0.0', name: 'v9.0.0', gitBranch: 'v9.0.0', commit: 'old99999', shortCommit: 'old9999', subject: 'Merge PR #58 v9.0.0', date: '2026-12-27T00:00:00Z' },
      { id: 'v2.0.0', name: 'v2.0.0', gitBranch: 'v2.0.0', commit: 'old22222', shortCommit: 'old2222', subject: 'Merge PR #6 v2.0.0', date: '2026-12-09T00:00:00Z' },
      { id: 'v10.0.0', name: 'v10.0.0', gitBranch: 'v10.0.0', commit: 'old10101', shortCommit: 'old1010', subject: 'v10.0.0', date: '2026-12-28T00:00:00Z' },
      { id: 'mascot', name: 'mascot', gitBranch: 'mascot', commit: 'ignored1' },
      { id: 'v9.0.1', name: 'v9.0.1', gitBranch: 'v9.0.1', commit: 'ignored2' },
    ],
  ]);

  assert.deepEqual(
    merged.map((b) => b.id),
    ['latest', 'v10.0.0', 'v9.0.0', 'v2.0.0']
  );

  const v9 = merged.find((b) => b.id === 'v9.0.0');
  assert.equal(v9.commit, 'live9999', 'must prefer earlier list commit SHA');
  assert.equal(v9.shortCommit, 'live999');
  assert.equal(v9.subject, 'Merge PR #58 v9.0.0', 'must fill missing subject from later list');
  assert.equal(v9.date, '2026-12-27T00:00:00Z', 'must fill missing date from later list');
});

test('site-manifest.json includes historical majorVersions', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'site-manifest.json'), 'utf8'));
  assert.ok(Array.isArray(manifest.majorVersions), 'manifest must include majorVersions array');

  const majorIds = manifest.majorVersions.map((v) => v.id);
  for (const expected of ['v9.0.0', 'v8.0.0', 'v7.0.0', 'v6.0.0', 'v4.0.0', 'v3.0.0', 'v2.0.0']) {
    assert.ok(majorIds.includes(expected), `majorVersions missing ${expected}`);
  }
  for (const id of majorIds) {
    assert.equal(swHelpers.isMajorVersionBranch(id), true, `non-major entry in majorVersions: ${id}`);
  }
});

test('site-cache UI exposes major version selector, download-without-switch, Open, Return to Latest, and Site Exporter DB restore', () => {
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  const exporterHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/index.html'), 'utf8');

  assert.ok(exporterHtml.includes('../../js/site-db-restore.js'), 'Site Exporter must load DB restore helper');
  assert.ok(jsSrc.includes("Select major git version to download"), 'must render major version select dropdown');
  assert.ok(jsSrc.includes("downloadMajorVersion(target, false)"), 'must download major version without activating');
  assert.ok(jsSrc.includes("el('button', btnBase, 'Open')") || jsSrc.includes("el('button', btnPrimary, 'Open')"), 'must render Open button for cached versions');
  assert.ok(jsSrc.includes("'Return to Latest'"), 'must render Return to Latest button on historical versions');
  assert.ok(jsSrc.includes('function returnToLatest()'), 'must define returnToLatest helper');
});

test('extractMajorVersionsFromCommits pulls deduplicated major releases from GitHub commit payloads', () => {
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('function fetchMajorVersionsFromGitHubCommits('), 'sw.js must fetch major versions from GitHub commits');

  const extracted = swHelpers.extractMajorVersionsFromCommits([
    {
      sha: 'aaa111122223333',
      commit: { message: 'v9.7.1', committer: { date: '2026-12-28T00:00:00Z' } },
    },
    {
      sha: 'bbb111122223333',
      commit: { message: 'Merge pull request #58 from RileyCarney/v9.0.0\n\nRelease 9', committer: { date: '2026-12-27T00:00:00Z' } },
    },
    {
      sha: 'ccc111122223333',
      commit: { message: 'Merge pull request #57 from RileyCarney/v8.9.0', committer: { date: '2026-12-26T00:00:00Z' } },
    },
    {
      sha: 'ddd111122223333',
      commit: { message: 'v9.0.0: older duplicate', committer: { date: '2026-12-25T00:00:00Z' } },
    },
    {
      sha: 'eee111122223333',
      commit: { message: 'Merge pull request #6 from RileyCarney/v2.0.0', committer: { date: '2026-12-09T00:00:00Z' } },
    },
  ]);

  assert.deepEqual(
    extracted.map((v) => v.id),
    ['v9.0.0', 'v2.0.0']
  );
  assert.equal(extracted[0].commit, 'bbb111122223333', 'must keep newest commit for duplicate major version');
  assert.equal(extracted[0].shortCommit, 'bbb1111');
  assert.equal(extracted[0].gitBranch, 'v9.0.0');
  assert.equal(extracted[1].commit, 'eee111122223333');
});

test('blank-site-export.js has no inline styles or unsafe innerHTML', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'js/blank-site-export.js'), 'utf8');
  assert.equal(/(?<!-)\bstyle\s*=\s*["']/.test(src), false, 'must not emit inline style attributes');
  assert.equal(/\.innerHTML\s*=/.test(src), false, 'must not assign innerHTML');
  assert.equal(/<style\b/i.test(src), false, 'must not inject inline <style> tags');
});

test('blank-site-export.js filters to system apps only with no NPCs or design catalog', () => {
  const blank = require(path.join(REPO_ROOT, 'js/blank-site-export.js'));

  assert.equal(blank.shouldIncludeInBlankSite('index.html'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/index.html'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/apps.js'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/apps.css'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/shell/index.html'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/app-manager/app-manager.js'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/marketplace/marketplace.js'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/auth/boot.js'), true);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/crypto/rccrypto.js'), true);
  assert.equal(blank.shouldIncludeInBlankSite('portfolio/index.html'), true);

  assert.equal(blank.shouldIncludeInBlankSite('site-db-snapshot.js'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/design-style-catalog.js'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/mascot/ri-director.js'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/system/mascot/ri.css'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/calendar/index.html'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/paint/index.html'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/website-design/index.html'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/previews/default.svg'), false);
  assert.equal(blank.shouldIncludeInBlankSite('apps/../secret.txt'), false);

  assert.equal(
    swHelpers.buildBlankSiteExportFilename({ branch: 'latest', shortCommit: 'cfd6c76' }, '2026-12-27T00:00:00.000Z'),
    'carnsi-site-blank-latest-cfd6c76.zip'
  );
  assert.equal(
    swHelpers.buildBlankSiteExportFilename(null, '2026-12-27T12:00:00.000Z'),
    'carnsi-site-blank-export-2026-12-27.zip'
  );
});

test('blank-site-export.js patches apps/index.html, apps/apps.css, and builds valid blank ZIP', () => {
  const blank = require(path.join(REPO_ROOT, 'js/blank-site-export.js'));
  const transfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));

  const rawAppsHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  const patchedHtml = blank.patchBlankAppsHtml(rawAppsHtml);

  assert.equal(patchedHtml.includes('calendar/calendar.css'), false, 'must remove calendar.css');
  assert.equal(patchedHtml.includes('system/mascot/'), false, 'must remove all mascot assets');
  assert.equal(patchedHtml.includes('id="icon-settings-npc"'), false, 'must remove NPC icon symbol');
  assert.equal(patchedHtml.includes('id="taskbar-settings-npc"'), false, 'must remove taskbar NPC button');
  assert.equal(patchedHtml.includes('id="mobile-settings-npc"'), false, 'must remove mobile NPC button');
  assert.equal(patchedHtml.includes('data-settings-section="npc"'), false, 'must remove NPC settings section');
  assert.ok(patchedHtml.includes('blank-site-config.js'), 'must inject blank-site-config.js');
  assert.equal(blank.patchBlankAppsHtml(patchedHtml), patchedHtml, 'HTML patch must be idempotent');

  const rawShellHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/system/shell/index.html'), 'utf8');
  const patchedShell = blank.patchBlankShellHtml(rawShellHtml);
  assert.ok(patchedShell.includes('../../blank-site-config.js'), 'must inject blank-site-config.js into shell');
  assert.equal(blank.patchBlankShellHtml(patchedShell), patchedShell, 'shell HTML patch must be idempotent');

  const rawCss = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.css'), 'utf8');
  const patchedCss = blank.patchBlankAppsCss(rawCss);
  assert.ok(patchedCss.includes(':root {'), 'must preserve default :root plain style');
  assert.ok(patchedCss.includes('html[data-app-style="classic-dark"]'), 'must preserve desktop classic-dark');
  assert.ok(patchedCss.includes('[data-mobile-style="classic-dark"]'), 'must preserve mobile classic-dark');
  assert.equal(patchedCss.includes('data-app-style="blueprint"'), false, 'must strip desktop blueprint');
  assert.equal(patchedCss.includes('data-app-style="minimalism"'), false, 'must strip desktop minimalism');
  assert.equal(patchedCss.includes('data-app-style="editorial"'), false, 'must strip desktop editorial');
  assert.equal(patchedCss.includes('data-app-style="custom"'), false, 'must strip desktop custom');
  assert.equal(patchedCss.includes('data-app-fx='), false, 'must strip desktop fx rules');
  assert.equal(patchedCss.includes('data-mobile-style="blueprint"'), false, 'must strip mobile blueprint');
  assert.equal(patchedCss.includes('data-mobile-style="minimalism"'), false, 'must strip mobile minimalism');
  assert.equal(patchedCss.includes('data-mobile-style="editorial"'), false, 'must strip mobile editorial');
  assert.equal(patchedCss.includes('data-mobile-style="custom"'), false, 'must strip mobile custom');
  assert.equal(patchedCss.includes('data-mobile-fx='), false, 'must strip mobile fx rules');

  const sampleFiles = [
    'index.html',
    'apps/index.html',
    'apps/apps.js',
    'apps/apps.css',
    'apps/system/shell/index.html',
    'apps/system/app-manager/app-manager.js',
    'apps/system/marketplace/marketplace.js',
    'apps/system/mascot/ri-director.js',
    'apps/system/design-style-catalog.js',
    'apps/calendar/index.html',
    'apps/paint/index.html',
    'site-db-snapshot.js',
  ].map((p) => ({
    path: p,
    buffer: fs.existsSync(path.join(REPO_ROOT, p))
      ? fs.readFileSync(path.join(REPO_ROOT, p))
      : Buffer.from('stub'),
  }));

  const entries = blank.buildBlankSiteEntries(sampleFiles);
  const entryPaths = new Set(entries.map((e) => e.path));
  assert.ok(entryPaths.has('apps/blank-site-config.js'), 'must include apps/blank-site-config.js');
  assert.equal(entryPaths.has('site-db-snapshot.js'), false, 'must not include site-db-snapshot.js');
  assert.equal(entryPaths.has('apps/system/mascot/ri-director.js'), false, 'must not include mascot files');
  assert.equal(entryPaths.has('apps/system/design-style-catalog.js'), false, 'must not include design catalog');
  assert.equal(entryPaths.has('apps/calendar/index.html'), false, 'must not include calendar');
  assert.equal(entryPaths.has('apps/paint/index.html'), false, 'must not include paint');

  const cfgEntry = entries.find((e) => e.path === 'apps/blank-site-config.js');
  const cfgText = new TextDecoder().decode(cfgEntry.data);
  assert.ok(cfgText.includes('window.__CARNSI_BLANK_SITE__'), 'config must set window.__CARNSI_BLANK_SITE__');
  assert.ok(cfgText.includes('"classic-dark"'), 'config must allow classic-dark');
  assert.equal(cfgText.includes('"blueprint"'), false, 'config must not allow blueprint');

  const zipBytes = transfer.buildZip(entries);
  assert.ok(zipBytes.length > 0 && zipBytes[0] === 0x50 && zipBytes[1] === 0x4b, 'must produce valid PK zip header');

  const cacheJsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  const exporterHtml = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/index.html'), 'utf8');
  assert.equal(cacheJsSrc.includes("'Export Blank Site'"), false, 'site-cache.js must not render Export Blank Site button');
  assert.ok(exporterHtml.includes('../../js/blank-site-export.js'), 'site-exporter must load blank-site-export.js');
});

test('site-cache settings/version menu never appears on the root landing page', () => {
  const rootHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'css/site-cache.css'), 'utf8');

  assert.equal(/site-cache\.js/i.test(rootHtml), false, 'root index.html must not reference site-cache.js');
  assert.equal(/site-cache\.css/i.test(rootHtml), false, 'root index.html must not reference site-cache.css');

  assert.ok(jsSrc.includes('function isRootPagePath(pathname)'), 'site-cache.js must define isRootPagePath');
  assert.ok(jsSrc.includes('isRootPagePath(window.location && window.location.pathname)'), 'site-cache.js must exit early on root page');

  assert.ok(cssSrc.includes('body:has(.landing-nav) #sc-root'), 'site-cache.css must hide #sc-root on landing page');
  assert.ok(cssSrc.includes('body:has(.landing-nav) .sc-pill'), 'site-cache.css must hide .sc-pill on landing page');
  assert.ok(cssSrc.includes('display: none !important;'), 'site-cache.css must force-hide landing page overlay');

  assert.equal(swHelpers.isRootPath('/'), true);
  assert.equal(swHelpers.isRootPath('/index.html'), true);
  assert.equal(swHelpers.isRootPath('/apps/'), false);
  assert.equal(swHelpers.isRootPath('/server/'), false);

  const legacyRootHtml =
    '<!DOCTYPE html><html><head><title>carn.si</title>' +
    '  <link rel="stylesheet" href="css/site-cache.css" />\n' +
    '  <link rel="stylesheet" href="/__site-cache/site-cache.css" />\n' +
    '  <link rel="stylesheet" href="css/landing.css" />\n' +
    '</head><body>' +
    '  <script src="js/landing.js" defer></script>\n' +
    '  <script src="js/site-cache.js" defer></script>\n' +
    '  <script src="/__site-cache/site-cache.js" defer></script>\n' +
    '</body></html>';
  const stripped = swHelpers.stripVersionManagerFromHtml(legacyRootHtml);
  assert.equal(/site-cache\.css/i.test(stripped), false, 'must strip site-cache.css links');
  assert.equal(/site-cache\.js/i.test(stripped), false, 'must strip site-cache.js scripts');
  assert.ok(stripped.includes('css/landing.css'), 'must preserve css/landing.css');
  assert.ok(stripped.includes('js/landing.js'), 'must preserve js/landing.js');
});
