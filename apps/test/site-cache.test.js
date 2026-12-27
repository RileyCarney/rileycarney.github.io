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

test('site-manifest.json has valid structure, core entries, and branches', () => {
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

  assert.ok(Array.isArray(manifest.branches) && manifest.branches.length >= 3);
  const branchNames = new Set(manifest.branches.map((b) => b.name));
  assert.equal(branchNames.has('main'), true);
  assert.equal(branchNames.has('mascot'), true);
  assert.equal(branchNames.has('v6.0.0'), true);

  assert.ok(Array.isArray(manifest.recentCommits) && manifest.recentCommits.length > 0);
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
