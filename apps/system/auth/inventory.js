'use strict';
/* ==========================================================================
   apps/system/auth/inventory.js — Dev-only storage classification audit
   Scans apps/ (excluding .Archive, maps, test, tests, system/auth,
   system/crypto) for localStorage / indexedDB usage and verifies every
   app that persists data is registered in protected-apps.js.
   ========================================================================== */

const fs = require('node:fs');
const path = require('node:path');
const ProtectedApps = require('./protected-apps.js');

const APPS_ROOT = path.resolve(__dirname, '..', '..');
const IGNORE_SEGMENTS = new Set(['.Archive', 'maps', 'test', 'tests', 'node_modules']);
const SCAN_EXTS = new Set(['.js', '.html', '.htm']);

function walk(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_SEGMENTS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(APPS_ROOT, full).replace(/\\/g, '/');
    if (rel === 'system/auth' || rel === 'system/crypto') continue;
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile() && SCAN_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push({ full, rel });
    }
  }
  return out;
}

function classifyAppSlug(rel) {
  const parts = rel.split('/');
  if (parts.length === 1) return '(hub)';
  if (parts[0] === 'system') return parts[1] || 'system';
  return parts[0];
}

function runInventory() {
  const files = walk(APPS_ROOT);
  const findings = new Map(); // slug -> { ls: Set<string>, idb: Set<string>, files: Set<string> }

  const lsRegex = /\blocalStorage\.(?:getItem|setItem|removeItem)\b/g;
  const idbRegex = /\bindexedDB\.(?:open|deleteDatabase)\b/g;

  for (const f of files) {
    const content = fs.readFileSync(f.full, 'utf8');
    // Ignore comments-only mentions of localStorage/indexedDB by looking for actual method calls
    const lsHits = content.match(lsRegex) || [];
    const idbHits = content.match(idbRegex) || [];
    if (lsHits.length === 0 && idbHits.length === 0) continue;

    const slug = classifyAppSlug(f.rel);
    if (!findings.has(slug)) {
      findings.set(slug, { lsCount: 0, idbCount: 0, files: new Set() });
    }
    const rec = findings.get(slug);
    rec.lsCount += lsHits.length;
    rec.idbCount += idbHits.length;
    rec.files.add(f.rel);
  }

  const unclassified = [];
  const report = [];
  const publicSet = new Set(ProtectedApps.PUBLIC_APP_SLUGS || []);
  for (const [slug, rec] of findings.entries()) {
    const isHub = slug === '(hub)';
    const isProtected = isHub || ProtectedApps.isProtectedApp(slug);
    const isPublicAudited = publicSet.has(slug);
    const isClassified = isProtected || isPublicAudited;
    report.push({
      slug,
      lsCalls: rec.lsCount,
      idbCalls: rec.idbCount,
      status: isHub ? 'managed-by-hub' : (isProtected ? 'protected' : (isPublicAudited ? 'public-audited' : 'UNCLASSIFIED')),
      files: Array.from(rec.files).sort()
    });
    if (!isClassified) unclassified.push(slug);
  }

  return { report: report.sort((a, b) => a.slug.localeCompare(b.slug)), unclassified };
}

if (require.main === module) {
  const { report, unclassified } = runInventory();
  console.log('Storage Inventory Report (apps/):');
  for (const row of report) {
    console.log(
      `  - ${row.slug.padEnd(16)} [${row.status.padEnd(14)}] ls=${row.lsCalls} idb=${row.idbCalls} (${row.files.join(', ')})`
    );
  }
  if (unclassified.length > 0) {
    console.error('ERROR: Unclassified apps using persistent storage:', unclassified.join(', '));
    process.exit(1);
  }
  console.log('OK: All apps using localStorage/indexedDB are classified in protected-apps.js.');
}

module.exports = { runInventory };
