'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PointerStyles = require('../system/pointer-styles.js');
const Catalog = require('../system/design-style-catalog.js');

const APPS_DIR = path.resolve(__dirname, '..');

test('pointer-styles defines the classic five styles with valid SVG data URIs and cursor values', () => {
  const expectedKeys = ['classic', 'classic-dark', 'blueprint', 'minimalism', 'editorial'];
  assert.deepEqual(Array.from(PointerStyles.CLASSIC_POINTER_KEYS), expectedKeys);
  assert.deepEqual(Array.from(PointerStyles.SPECIAL_POINTER_KEYS), ['default', 'match']);

  for (const key of expectedKeys) {
    const spec = PointerStyles.BUILTIN_POINTER_STYLES[key];
    assert.ok(spec, `Missing builtin pointer style: ${key}`);
    assert.equal(spec.key, key);
    assert.equal(spec.source, 'builtin');
    assert.ok(spec.label && spec.shape);

    for (const colorField of ['fill', 'stroke', 'accent', 'accent2']) {
      assert.match(spec[colorField], /^#[0-9a-f]{6}$/i, `${key}.${colorField} invalid hex: ${spec[colorField]}`);
    }

    const cursors = PointerStyles.buildCursorCssValues(spec);
    assert.ok(cursors);
    for (const [variant, fallback] of [['default', 'auto'], ['pointer', 'pointer'], ['text', 'text']]) {
      const svg = PointerStyles.buildPointerSvg(spec, variant);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="32" height="32" viewBox="0 0 24 24"/);
      assert.match(svg, /<\/svg>$/);

      const uri = PointerStyles.buildPointerDataUri(spec, variant);
      assert.ok(uri.startsWith('data:image/svg+xml,'));

      const re = new RegExp(`^url\\("data:image/svg\\+xml,[^"]+"\\) (\\d+) (\\d+), ${fallback}$`);
      const m = re.exec(cursors[variant]);
      assert.ok(m, `Invalid cursor CSS value for ${key}/${variant}: ${cursors[variant]}`);
      const hx = Number(m[1]);
      const hy = Number(m[2]);
      assert.ok(Number.isInteger(hx) && hx >= 0 && hx <= 31, `Hotspot x out of range for ${key}/${variant}: ${hx}`);
      assert.ok(Number.isInteger(hy) && hy >= 0 && hy <= 31, `Hotspot y out of range for ${key}/${variant}: ${hy}`);
    }
  }
});

test('design-style-catalog attaches valid pointer metadata to every style across all 4 design apps', () => {
  const all = [];
  const validShapes = new Set(['pixel', 'crosshair', 'geometric', 'nib', 'brutalist']);

  for (const src of Catalog.DESIGN_STYLE_SOURCES) {
    const filePath = path.join(APPS_DIR, src.id, 'app.js');
    const text = fs.readFileSync(filePath, 'utf8');
    const parsed = Catalog.parseDesignCatalog(src.id, text);
    assert.ok(parsed.length > 0, `Expected styles for ${src.id}`);

    for (const entry of parsed) {
      assert.ok(entry.pointer && typeof entry.pointer === 'object', `Missing pointer for ${src.id}/${entry.name}`);
      assert.equal(entry.pointer.key, entry.key);
      assert.equal(entry.pointer.source, src.id);
      assert.ok(validShapes.has(entry.pointer.shape), `Invalid pointer shape "${entry.pointer.shape}" for ${src.id}/${entry.name}`);
      for (const colorField of ['fill', 'stroke', 'accent', 'accent2']) {
        assert.match(entry.pointer[colorField], /^#[0-9a-f]{6}$/i, `${src.id}/${entry.name} pointer.${colorField} invalid hex`);
      }
      all.push(entry);
    }
  }

  const deduped = Catalog.dedupeCatalogKeys(all);
  for (const entry of deduped) {
    assert.equal(entry.pointer.key, entry.key, `Expected deduped pointer.key to match entry.key for ${entry.name}`);
  }
});

test('resolvePointerSpec handles default, match, classic 5, and custom styles (with or without .pointer)', () => {
  assert.equal(PointerStyles.resolvePointerSpec('default', 'blueprint', new Map()), null);
  assert.equal(PointerStyles.resolvePointerSpec('', 'blueprint', new Map()), null);

  const matchBuiltin = PointerStyles.resolvePointerSpec('match', 'editorial', new Map());
  assert.equal(matchBuiltin.key, 'editorial');
  assert.equal(matchBuiltin.shape, 'nib');

  const explicitClassic = PointerStyles.resolvePointerSpec('blueprint', 'classic', new Map());
  assert.equal(explicitClassic.key, 'blueprint');
  assert.equal(explicitClassic.shape, 'crosshair');

  const customWithPointer = {
    key: 'linear-precision-dark',
    name: 'Linear Precision Dark',
    source: 'website-design',
    palette: { '--d-bg': '#08090a', '--d-surface': '#121316', '--d-surface2': '#181a1f', '--d-text': '#f4f4f5', '--d-accent': '#5e6ad2', '--d-accent2': '#8b5cf6' },
    pointer: { key: 'linear-precision-dark', label: 'Linear Precision Dark', shape: 'geometric', fill: '#181a1f', stroke: '#f4f4f5', accent: '#5e6ad2', accent2: '#8b5cf6', source: 'website-design' }
  };
  const customLegacy = {
    key: 'legacy-retro',
    name: 'Legacy Retro Terminal',
    category: 'Retro',
    archetype: 'terminal',
    source: 'dashboard-design',
    palette: { '--d-bg': '#001100', '--d-surface': '#002200', '--d-surface2': '#003300', '--d-text': '#33ff33', '--d-accent': '#00ff66', '--d-accent2': '#66ff99' }
  };

  const map = new Map([
    [customWithPointer.key, customWithPointer],
    [customLegacy.key, customLegacy]
  ]);

  const resolvedCustom = PointerStyles.resolvePointerSpec('linear-precision-dark', 'classic', map);
  assert.equal(resolvedCustom.key, 'linear-precision-dark');
  assert.equal(resolvedCustom.source, 'website-design');

  const resolvedMatchCustom = PointerStyles.resolvePointerSpec('match', 'linear-precision-dark', map);
  assert.equal(resolvedMatchCustom.key, 'linear-precision-dark');

  const resolvedLegacy = PointerStyles.resolvePointerSpec('legacy-retro', 'classic', map);
  assert.equal(resolvedLegacy.key, 'legacy-retro');
  assert.equal(resolvedLegacy.shape, 'crosshair');
  assert.equal(resolvedLegacy.source, 'dashboard-design');

  assert.equal(PointerStyles.resolvePointerSpec('deleted-style', 'classic', map), null);
  assert.equal(PointerStyles.resolvePointerSpec('match', 'deleted-style', map).key, 'classic');
});

test('apps/index.html, apps/system/auth/protected-apps.js, apps/system/app-manager/app-manager.js, and apps/apps.js wire pointer styles and default-only styles properly', () => {
  const indexHtml = fs.readFileSync(path.join(APPS_DIR, 'index.html'), 'utf8');
  const protectedApps = fs.readFileSync(path.join(APPS_DIR, 'system', 'auth', 'protected-apps.js'), 'utf8');
  const appsJs = fs.readFileSync(path.join(APPS_DIR, 'apps.js'), 'utf8');
  const appManagerJs = fs.readFileSync(path.join(APPS_DIR, 'system', 'app-manager', 'app-manager.js'), 'utf8');
  const themeSyncJs = fs.readFileSync(path.join(APPS_DIR, 'system', 'theme-sync.js'), 'utf8');

  // Script loading: pointer-styles.js loaded, design-style-catalog.js removed
  assert.ok(indexHtml.includes('system/pointer-styles.js'), 'Expected pointer-styles.js in apps/index.html');
  assert.equal(indexHtml.includes('system/design-style-catalog.js'), false, 'apps/index.html should not load design-style-catalog.js');

  // Selector inside data-settings-section="appearance"
  const appearanceMatch = indexHtml.match(/<section[^>]*data-settings-section="appearance"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(appearanceMatch, 'Expected appearance settings section in apps/index.html');
  assert.match(appearanceMatch[1], /id="settings-pointer-style-select"/);
  assert.match(appearanceMatch[1], /id="settings-pointer-preview-default"/);
  assert.match(appearanceMatch[1], /id="settings-pointer-preview-hand"/);
  assert.match(appearanceMatch[1], /id="settings-pointer-meta"/);

  // Storage key registered as protected
  assert.match(protectedApps, /'carnsi_apps_pointer_style_v1'/);

  // apps.js does not load external design catalogs and wires pointer groups + popup callbacks
  assert.equal(appsJs.includes('loadWebsiteDesignCatalog'), false, 'apps.js should not reference nonexistent loadWebsiteDesignCatalog');
  assert.equal(appsJs.includes('loadAllDesignCatalogs'), false, 'apps.js should not reference loadAllDesignCatalogs');
  assert.match(appsJs, /getActivePointerPref\s*:/);
  assert.match(appsJs, /getPointerStyleGroups\s*:/);
  assert.match(appsJs, /applyPointerStyle\s*:/);
  assert.match(appsJs, /isValidPointerKey/);

  // app-manager.js has no design-app source filter options, no loadCatalog call, and renders pointer customization popup window
  for (const removedFilter of ['website-design', 'dashboard-design', 'general-design', 'icon-design']) {
    assert.equal(appManagerJs.includes(removedFilter), false, `app-manager.js should not reference ${removedFilter}`);
  }
  assert.equal(appManagerJs.includes('loadCatalog'), false, 'app-manager.js should not call loadCatalog');
  assert.match(appManagerJs, /data-am-pointer-customize/);
  assert.match(appManagerJs, /mp-pointer-custom-btn/);
  assert.match(appManagerJs, /createPointerCustomizeIconSvg/);
  assert.match(appManagerJs, /createStyleWindowIconSvg/);
  assert.match(appManagerJs, /mp-style-win-preview/);
  assert.match(appManagerJs, /data-mp-style-window-icon/);
  assert.match(appManagerJs, /mp-pointer-modal-dialog/);
  assert.match(appManagerJs, /mp-modal-backdrop/);
  assert.match(appManagerJs, /getPointerStyleGroups/);
  assert.match(appManagerJs, /applyPointerStyle/);
  assert.equal(appManagerJs.includes('ensureStyleCatalogLoaded'), false, 'app-manager.js should not call removed ensureStyleCatalogLoaded');

  // theme-sync propagates pointer CSS vars and attribute
  assert.match(themeSyncJs, /'--d-cursor-default'/);
  assert.match(themeSyncJs, /'data-pointer-style'/);
});

test('pointer-styles defines dedicated standalone pointer groups separate from the 5 theme styles', () => {
  const expectedGroupIds = ['retro-pixel', 'technical-precision', 'editorial-ink', 'modern-bold', 'theme-matched'];
  const groups = PointerStyles.getPointerStyleGroups();
  assert.deepEqual(groups.map((g) => g.id), expectedGroupIds);

  const validShapes = new Set(['pixel', 'crosshair', 'geometric', 'nib', 'brutalist']);
  for (const group of groups) {
    assert.ok(group.label && Array.isArray(group.items) && group.items.length >= 2, `Group ${group.id} should have items`);
    for (const spec of group.items) {
      assert.equal(PointerStyles.isValidPointerKey(spec.key), true, `Expected valid pointer key: ${spec.key}`);
      assert.ok(validShapes.has(spec.shape), `Invalid shape for ${spec.key}: ${spec.shape}`);
      for (const colorField of ['fill', 'stroke', 'accent', 'accent2']) {
        assert.match(spec[colorField], /^#[0-9a-f]{6}$/i, `${spec.key}.${colorField} invalid hex`);
      }
      const resolved = PointerStyles.resolvePointerSpec(spec.key, 'classic', new Map());
      assert.ok(resolved && resolved.key === spec.key, `Expected ${spec.key} to resolve cleanly`);
      const cursors = PointerStyles.buildCursorCssValues(resolved);
      assert.ok(cursors && cursors.default && cursors.pointer && cursors.text);
    }
  }

  assert.equal(PointerStyles.isValidPointerKey('default'), true);
  assert.equal(PointerStyles.isValidPointerKey('match'), true);
  assert.equal(PointerStyles.isValidPointerKey('nonexistent-pointer'), false);
});
