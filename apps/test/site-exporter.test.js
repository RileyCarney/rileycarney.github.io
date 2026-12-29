'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const Engine = require(path.join(REPO_ROOT, 'apps/site-exporter/exporter-engine.js'));
const BlankExport = require(path.join(REPO_ROOT, 'js/blank-site-export.js'));
const DbTransfer = require(path.join(REPO_ROOT, 'js/site-db-restore.js'));

const SAMPLE_FILES = [
  { path: 'index.html', size: 5000 },
  { path: 'css/landing.css', size: 12000 },
  { path: 'css/loader.css', size: 2000 },
  { path: 'js/loader.js', size: 3000 },
  { path: 'assets/LogoReduced.jpg', size: 18000 },
  { path: 'start-up/index.html', size: 3000 },
  { path: 'portfolio/index.html', size: 24000 },
  { path: 'sw.js', size: 60000 },
  { path: 'site-manifest.json', size: 40000 },
  { path: 'js/site-db-restore.js', size: 25000 },
  { path: 'llms.txt', size: 9000 },
  { path: 'openapi.json', size: 62000 },
  { path: 'apps/index.html', size: 50000 },
  { path: 'apps/apps.js', size: 400000 },
  { path: 'apps/apps.css', size: 180000 },
  { path: 'apps/previews/paint.svg', size: 2500 },
  { path: 'apps/system/theme-sync.js', size: 4000 },
  { path: 'apps/system/design-style-catalog.js', size: 20000 },
  { path: 'apps/system/auth/iam.js', size: 30000 },
  { path: 'apps/system/crypto/vault.js', size: 20000 },
  { path: 'apps/system/app-manager/app-manager.js', size: 54000 },
  { path: 'apps/system/marketplace/marketplace.js', size: 49000 },
  { path: 'apps/system/shell/index.html', size: 12000 },
  { path: 'apps/system/mascot/ri-director.js', size: 32000 },
  { path: 'apps/paint/index.html', size: 10000 },
  { path: 'apps/paint/paint.js', size: 40000 },
  { path: 'apps/calendar/index.html', size: 8000 },
  { path: 'apps/calendar/calendar.js', size: 15000 },
  { path: 'apps/.Archive/old/index.html', size: 1000 },
  { path: 'apps/test/unit.test.js', size: 1000 },
];

test('categorizeSiteFiles groups site core, hub, system subsystems, and apps', () => {
  const catalog = Engine.categorizeSiteFiles(SAMPLE_FILES);
  const sectionIds = catalog.sections.map((s) => s.id);
  assert.deepEqual(sectionIds, ['site-core', 'desktop-hub', 'system', 'applications']);

  const byId = Object.fromEntries(catalog.sections.map((s) => [s.id, s]));
  assert.deepEqual(
    byId['site-core'].groups.map((g) => g.id),
    ['landing', 'start-up', 'portfolio', 'site-cache', 'docs-seo']
  );
  assert.deepEqual(
    byId['desktop-hub'].groups.map((g) => g.id),
    ['hub-core', 'hub-previews']
  );
  const sysGroupIds = byId.system.groups.map((g) => g.id);
  assert.ok(sysGroupIds.includes('system-core'));
  assert.ok(sysGroupIds.includes('system/mascot'));
  assert.ok(sysGroupIds.includes('system/shell'));

  const appGroupIds = byId.applications.groups.map((g) => g.id);
  assert.deepEqual(appGroupIds, ['app/calendar', 'app/paint']);

  // Archived & test files are excluded
  assert.equal(catalog.files.some((f) => f.path.includes('.Archive')), false);
  assert.equal(catalog.files.some((f) => f.path.startsWith('apps/test/')), false);
});

test('applyPreset produces expected selections for full, blank, and minimal-hub', () => {
  const full = Engine.applyPreset(SAMPLE_FILES, 'full', BlankExport);
  assert.equal(full.includeDbSnapshot, true);
  assert.equal(full.includeNpcs, true);
  assert.equal(full.injectSiteConfig, false);
  assert.equal(full.allowedStyles.length, 5);
  assert.ok(full.selectedPaths.has('apps/paint/index.html'));
  assert.ok(full.selectedPaths.has('apps/system/mascot/ri-director.js'));

  const blank = Engine.applyPreset(SAMPLE_FILES, 'blank', BlankExport);
  assert.equal(blank.includeDbSnapshot, false);
  assert.equal(blank.includeNpcs, false);
  assert.equal(blank.injectSiteConfig, true);
  assert.deepEqual(blank.allowedStyles, ['classic', 'classic-dark']);
  assert.equal(blank.selectedPaths.has('apps/paint/index.html'), false);
  assert.equal(blank.selectedPaths.has('apps/system/mascot/ri-director.js'), false);
  assert.equal(blank.selectedPaths.has('apps/system/design-style-catalog.js'), false);
  assert.ok(blank.selectedPaths.has('apps/system/shell/index.html'));
  assert.ok(blank.selectedPaths.has('index.html'));

  const minimal = Engine.applyPreset(SAMPLE_FILES, 'minimal-hub', BlankExport);
  assert.equal(minimal.includeDbSnapshot, false);
  assert.equal(minimal.includeNpcs, false);
  assert.equal(minimal.injectSiteConfig, true);
  assert.ok(minimal.selectedPaths.has('apps/index.html'));
  assert.ok(minimal.selectedPaths.has('apps/system/shell/index.html'));
  assert.ok(minimal.selectedPaths.has('apps/system/auth/iam.js'));
  assert.equal(minimal.selectedPaths.has('portfolio/index.html'), false);
  assert.equal(minimal.selectedPaths.has('apps/paint/index.html'), false);
  assert.equal(minimal.selectedPaths.has('apps/system/mascot/ri-director.js'), false);
});

test('patchAppsCssForStyles selectively strips unselected themes cleanly', () => {
  const rawCss = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.css'), 'utf8');

  // All styles -> exact original
  assert.equal(BlankExport.patchAppsCssForStyles(rawCss, Engine.ALL_STYLES), rawCss);

  // Only classic + editorial
  const classicEditorial = BlankExport.patchAppsCssForStyles(rawCss, ['classic', 'editorial']);
  assert.ok(classicEditorial.includes(':root {'), 'must preserve classic :root');
  assert.ok(classicEditorial.includes('html[data-app-style="editorial"]'), 'must keep desktop editorial');
  assert.ok(classicEditorial.includes('[data-mobile-style="editorial"]'), 'must keep mobile editorial');
  assert.equal(classicEditorial.includes('data-app-style="classic-dark"'), false, 'must strip desktop classic-dark');
  assert.equal(classicEditorial.includes('data-mobile-style="classic-dark"'), false, 'must strip mobile classic-dark');
  assert.equal(classicEditorial.includes('data-app-style="blueprint"'), false, 'must strip desktop blueprint');
  assert.equal(classicEditorial.includes('data-mobile-style="blueprint"'), false, 'must strip mobile blueprint');
  assert.equal(classicEditorial.includes('data-app-style="minimalism"'), false, 'must strip desktop minimalism');
  assert.equal(classicEditorial.includes('data-mobile-style="minimalism"'), false, 'must strip mobile minimalism');

  // Only classic
  const classicOnly = BlankExport.patchAppsCssForStyles(rawCss, ['classic']);
  assert.ok(classicOnly.includes(':root {'));
  assert.equal(classicOnly.includes('data-app-style="classic-dark"'), false);
  assert.equal(classicOnly.includes('data-app-style="blueprint"'), false);
  assert.equal(classicOnly.includes('data-app-style="minimalism"'), false);
  assert.equal(classicOnly.includes('data-app-style="editorial"'), false);
  assert.equal(classicOnly.includes('data-app-style="custom"'), false);
  assert.equal(classicOnly.includes('data-app-fx='), false);
  assert.equal(classicOnly.includes('data-mobile-fx='), false);
});

test('buildCustomExportEntries honors partial app selection, NPC strip, styles, DB snapshot, and config', () => {
  const realFiles = [
    'index.html',
    'apps/index.html',
    'apps/apps.css',
    'apps/system/shell/index.html',
    'apps/system/mascot/ri-director.js',
    'apps/system/design-style-catalog.js',
    'apps/paint/index.html',
    'apps/paint/paint.js',
    'apps/calendar/index.html',
    'js/site-db-restore.js',
  ].map((p) => ({
    path: p,
    buffer: fs.existsSync(path.join(REPO_ROOT, p))
      ? fs.readFileSync(path.join(REPO_ROOT, p))
      : Buffer.from('/* stub */'),
  }));

  // Partial app export (only apps/paint/index.html, without paint.js or calendar), no NPCs, blueprint+classic, WITH DB snapshot
  const entries = Engine.buildCustomExportEntries(
    realFiles,
    {
      selectedPaths: new Set([
        'index.html',
        'apps/index.html',
        'apps/apps.css',
        'apps/system/shell/index.html',
        'apps/system/mascot/ri-director.js',
        'apps/paint/index.html',
        'js/site-db-restore.js',
      ]),
      includeDbSnapshot: true,
      includeNpcs: false,
      allowedStyles: ['classic', 'blueprint'],
      injectSiteConfig: true,
      preset: 'custom',
      snapshot: { version: 1, localStorage: { demo: '1' }, indexedDB: {} },
    },
    { blankExport: BlankExport, dbTransfer: DbTransfer }
  );

  const byPath = new Map(entries.map((e) => [e.path, new TextDecoder().decode(e.data)]));
  assert.ok(byPath.has('apps/paint/index.html'), 'must include selected file');
  assert.equal(byPath.has('apps/paint/paint.js'), false, 'must exclude unselected sibling file');
  assert.equal(byPath.has('apps/calendar/index.html'), false, 'must exclude unselected app');
  assert.equal(byPath.has('apps/system/mascot/ri-director.js'), false, 'must strip mascot when includeNpcs=false');
  assert.ok(byPath.has('site-db-snapshot.js'), 'must include snapshot when includeDbSnapshot=true');
  assert.ok(byPath.has('apps/blank-site-config.js'), 'must include config when injectSiteConfig=true');

  const appsHtml = byPath.get('apps/index.html');
  assert.equal(appsHtml.includes('system/mascot/'), false, 'must remove mascot scripts from apps/index.html');
  assert.ok(appsHtml.includes('blank-site-config.js'), 'must inject blank-site-config.js');
  assert.ok(appsHtml.includes('site-db-snapshot.js'), 'must inject site-db-snapshot.js');

  const appsCss = byPath.get('apps/apps.css');
  assert.ok(appsCss.includes('data-app-style="blueprint"'), 'must keep blueprint');
  assert.equal(appsCss.includes('data-app-style="classic-dark"'), false, 'must strip classic-dark');

  const cfgText = byPath.get('apps/blank-site-config.js');
  assert.ok(cfgText.includes('"includedApps":["paint"]'), 'config must list only paint in includedApps');
  assert.ok(cfgText.includes('"systemAppsOnly":false'), 'systemAppsOnly must be false when paint is included');
  assert.ok(cfgText.includes('"noNpcs":true'));

  // Build valid ZIP
  const zipBytes = DbTransfer.buildZip(entries);
  assert.ok(zipBytes.length > 0 && zipBytes[0] === 0x50 && zipBytes[1] === 0x4b);

  // Without DB snapshot
  const noSnap = Engine.buildCustomExportEntries(
    realFiles,
    {
      selectedPaths: new Set(['index.html', 'apps/index.html']),
      includeDbSnapshot: false,
      includeNpcs: true,
      allowedStyles: Engine.ALL_STYLES,
      injectSiteConfig: false,
      preset: 'custom',
    },
    { blankExport: BlankExport, dbTransfer: DbTransfer }
  );
  assert.equal(noSnap.some((e) => e.path === 'site-db-snapshot.js'), false);
  assert.equal(noSnap.some((e) => e.path === 'apps/blank-site-config.js'), false);
});

test('selection profile serializes and parses cleanly', () => {
  const json = Engine.serializeSelectionProfile({
    preset: 'custom',
    includeDbSnapshot: false,
    includeNpcs: false,
    injectSiteConfig: true,
    allowedStyles: ['classic', 'editorial'],
    filename: 'my-export.zip',
    selectedPaths: new Set(['apps/paint/index.html', 'index.html', '../evil.txt']),
  });
  const parsed = Engine.parseSelectionProfile(json);
  assert.equal(parsed.preset, 'custom');
  assert.equal(parsed.includeDbSnapshot, false);
  assert.equal(parsed.includeNpcs, false);
  assert.equal(parsed.injectSiteConfig, true);
  assert.deepEqual(parsed.allowedStyles, ['classic', 'editorial']);
  assert.equal(parsed.filename, 'my-export.zip');
  assert.ok(parsed.selectedPaths.has('apps/paint/index.html'));
  assert.ok(parsed.selectedPaths.has('index.html'));
  assert.equal(parsed.selectedPaths.has('../evil.txt'), false, 'must drop unsafe paths');
});

test('site-exporter JS avoids innerHTML and inline style HTML attributes', () => {
  for (const rel of ['apps/site-exporter/app.js', 'apps/site-exporter/exporter-engine.js']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `${rel} must not assign innerHTML`);
    assert.equal(/\bstyle\s*=\s*["']/.test(src), false, `${rel} must not emit inline style attributes`);
  }
});

test('site-exporter includes updater controls wired to CHECK_UPDATE and DOWNLOAD_CURRENT', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(REPO_ROOT, 'apps/site-exporter/app.js'), 'utf8');
  const appsJs = fs.readFileSync(path.join(REPO_ROOT, 'apps/apps.js'), 'utf8');

  assert.ok(html.includes('id="se-check-update-btn"'), 'missing Check for Updates button');
  assert.ok(html.includes('id="se-update-now-btn"'), 'missing Update Now button');
  assert.ok(appJs.includes("sendSwMessage('CHECK_UPDATE')"), 'app.js must send CHECK_UPDATE');
  assert.ok(appJs.includes("sendSwMessage('DOWNLOAD_CURRENT'"), 'app.js must send DOWNLOAD_CURRENT');
  assert.ok(appsJs.includes("'site-exporter'"), 'apps.js must register site-exporter');
  assert.match(appsJs, /PROTECTED_SYSTEM_SLUGS\s*=\s*new Set\(\[[^\]]*'site-exporter'/, 'site-exporter must be a protected system app');
});
