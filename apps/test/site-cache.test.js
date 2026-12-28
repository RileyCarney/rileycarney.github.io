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

test('apps/index.html exposes pixel-icon settings grid under taskbar button and focused sections', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  assert.ok(html.includes('id="settings-site-versions-body"'));
  assert.ok(html.includes('id="settings-account-section"'));
  assert.ok(html.includes('id="taskbar-settings-toggle"'));
  assert.ok(html.includes('id="taskbar-settings-submenu"'));
  assert.ok(html.includes('id="taskbar-settings-grid"'));
  assert.equal(/<button[^>]*id="mobile-auth-settings"[^>]*\bhidden\b[^>]*>/.test(html), false);

  const iconIds = [
    'taskbar-settings-account',
    'taskbar-settings-org',
    'taskbar-settings-npc',
    'taskbar-settings-appearance',
    'taskbar-settings-version',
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

  for (const key of ['account', 'org', 'npc', 'appearance', 'version']) {
    assert.ok(
      html.includes(`data-settings-section="${key}"`),
      `missing settings section: ${key}`
    );
  }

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
});

test('site-cache service worker and UI wire up cache export', () => {
  const swSrc = fs.readFileSync(path.join(REPO_ROOT, 'sw.js'), 'utf8');
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');

  assert.ok(swSrc.includes("case 'EXPORT_CACHE':"), 'sw.js must handle EXPORT_CACHE');
  assert.ok(swSrc.includes('function exportCacheData('), 'sw.js must define exportCacheData');
  assert.ok(jsSrc.includes("sendSwMessage('EXPORT_CACHE'"), 'js/site-cache.js must send EXPORT_CACHE');
  assert.ok(jsSrc.includes("'Export Cache'"), 'js/site-cache.js must render Export Cache toolbar button');
  assert.ok(jsSrc.includes("'Export'"), 'js/site-cache.js must render per-version Export button');
});

test('update prompt toast is gated on authenticated org session', () => {
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');

  assert.ok(jsSrc.includes('function canShowUpdateToast()'), 'js/site-cache.js must define canShowUpdateToast');
  assert.ok(jsSrc.includes('window.RCSession.isAuthenticated()'), 'update toast must require RCSession.isAuthenticated()');
  assert.ok(jsSrc.includes('window.RCIAM.getEffectiveContext(user.username)'), 'update toast must verify active org context');
  assert.ok(jsSrc.includes('canShowUpdateToast() &&'), 'renderUpdateToast must gate visibility with canShowUpdateToast()');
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

test('site-cache UI exposes GitHub repository .zip export for active version', () => {
  const jsSrc = fs.readFileSync(path.join(REPO_ROOT, 'js/site-cache.js'), 'utf8');
  assert.ok(jsSrc.includes("var REPO_SLUG = REPO_OWNER + '/' + REPO_NAME;"));
  assert.ok(jsSrc.includes('function resolveRepoZipRef('));
  assert.ok(jsSrc.includes('function exportRepoZip('));
  assert.ok(jsSrc.includes('Export Repo (.zip)'));
  assert.ok(jsSrc.includes("'/archive/' + encodeURIComponent(ref) + '.zip'"));
});
