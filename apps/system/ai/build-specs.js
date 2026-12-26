'use strict';
/* ==========================================================================
   apps/system/ai/build-specs.js
   Validates /openapi.json against actual directories in /apps/, generates
   per-app sliced apps/<slug>/openapi.json specs, and builds /llms-full.txt.
   Zero external dependencies.
   ========================================================================== */

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const APPS_DIR = path.join(REPO_ROOT, 'apps');
const OPENAPI_PATH = path.join(REPO_ROOT, 'openapi.json');
const LLMS_FULL_PATH = path.join(REPO_ROOT, 'llms-full.txt');

const DESIGN_EXPLORERS = new Set([
  'dashboard-design',
  'website-design',
  'general-design',
  'icon-design'
]);

const SKIP_DIRS = new Set(['system', 'test', 'previews', '.Archive']);

function getActualAppSlugs() {
  return fs.readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
}

function buildAppSlice(master, slug) {
  const tagFilter = DESIGN_EXPLORERS.has(slug) ? 'design-explorers' : slug;
  const slicedPaths = {};

  for (const [p, def] of Object.entries(master.paths || {})) {
    const isThisAppDirect = p.startsWith('/api/v1/apps/' + slug + '/');
    const isDesignTemplate = DESIGN_EXPLORERS.has(slug) && p.startsWith('/api/v1/apps/{designApp}/');
    const isApiKeyAuth = p.startsWith('/api/v1/auth/api-keys');
    if (isThisAppDirect || isDesignTemplate || isApiKeyAuth) {
      slicedPaths[p] = def;
    }
  }

  return {
    openapi: master.openapi || '3.1.0',
    info: {
      title: 'carn.si — ' + slug + ' Client API',
      version: (master.info && master.info.version) || '1.0.0',
      summary: 'Scoped OpenAPI 3.1.0 specification for /apps/' + slug + '/.',
      description: 'Generated from /openapi.json by apps/system/ai/build-specs.js. Actions run 100% client-side in the browser.'
    },
    servers: master.servers || [{ url: 'https://carn.si' }],
    tags: (master.tags || []).filter((t) => t.name === tagFilter || t.name === 'Auth'),
    paths: slicedPaths,
    components: master.components || {}
  };
}

function run() {
  const masterRaw = fs.readFileSync(OPENAPI_PATH, 'utf8');
  const master = JSON.parse(masterRaw);

  if (!master.openapi || !master.openapi.startsWith('3.1.')) {
    throw new Error('Expected OpenAPI 3.1.x in openapi.json (got ' + master.openapi + ')');
  }

  const actualSlugs = getActualAppSlugs();
  const enumSlugs = (
    master.components &&
    master.components.schemas &&
    master.components.schemas.AppSlug &&
    Array.isArray(master.components.schemas.AppSlug.enum)
  ) ? master.components.schemas.AppSlug.enum.slice().sort() : [];

  const missingInSpec = actualSlugs.filter((s) => !enumSlugs.includes(s));
  const extraInSpec = enumSlugs.filter((s) => !actualSlugs.includes(s));

  if (missingInSpec.length || extraInSpec.length) {
    throw new Error(
      'AppSlug enum mismatch. Missing in spec: [' + missingInSpec.join(', ') +
      '] Extra in spec: [' + extraInSpec.join(', ') + ']'
    );
  }

  let slicedCount = 0;
  for (const slug of actualSlugs) {
    const outPath = path.join(APPS_DIR, slug, 'openapi.json');
    const slice = buildAppSlice(master, slug);
    fs.writeFileSync(outPath, JSON.stringify(slice, null, 2) + '\n', 'utf8');
    slicedCount++;
  }

  const sections = [];
  const rootLlms = path.join(REPO_ROOT, 'llms.txt');
  const appsLlms = path.join(APPS_DIR, 'llms.txt');
  if (fs.existsSync(rootLlms)) {
    sections.push(fs.readFileSync(rootLlms, 'utf8').trim());
  }
  if (fs.existsSync(appsLlms)) {
    sections.push(fs.readFileSync(appsLlms, 'utf8').trim());
  }

  const missingLlms = [];
  for (const slug of actualSlugs) {
    const appLlms = path.join(APPS_DIR, slug, 'llms.txt');
    if (fs.existsSync(appLlms)) {
      sections.push(fs.readFileSync(appLlms, 'utf8').trim());
    } else {
      missingLlms.push(slug);
    }
  }

  fs.writeFileSync(LLMS_FULL_PATH, sections.join('\n\n---\n\n') + '\n', 'utf8');

  console.log('Generated ' + slicedCount + ' per-app openapi.json files.');
  console.log('Generated llms-full.txt (' + sections.length + ' sections).');
  if (missingLlms.length) {
    console.warn('Warning: missing llms.txt for: ' + missingLlms.join(', '));
  }
}

if (require.main === module) {
  run();
}

module.exports = { run, getActualAppSlugs, buildAppSlice };
