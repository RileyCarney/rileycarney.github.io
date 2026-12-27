'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const AppLoader = require('../app-loader.js');

const REPO_ROOT = path.resolve(__dirname, '../..');
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.Archive']);

function collectHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      collectHtmlFiles(path.join(dir, entry.name), out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

test('every non-archived .html file defines a Content-Security-Policy meta tag', () => {
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  assert.ok(htmlFiles.length > 0, 'expected to find .html files in repo');

  const cspMetaRe = /<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/i;
  const missing = [];
  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    if (!cspMetaRe.test(html)) {
      missing.push(path.relative(REPO_ROOT, filePath));
    }
  }
  assert.deepEqual(missing, [], `Missing CSP <meta> tag in: ${missing.join(', ')}`);
});

test('no non-archived .html file loads an external https:// script without SRI integrity="sha..."', () => {
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  const scriptTagRe = /<script\b([^>]*)>/gi;
  const externalSrcRe = /\bsrc\s*=\s*["'](https?:\/\/[^"']+)["']/i;
  const integrityRe = /\bintegrity\s*=\s*["']sha(?:256|384|512)-[^"']+["']/i;

  const violations = [];
  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    let match;
    while ((match = scriptTagRe.exec(html)) !== null) {
      const attrs = match[1];
      const srcMatch = externalSrcRe.exec(attrs);
      if (srcMatch && !integrityRe.test(attrs)) {
        violations.push(`${path.relative(REPO_ROOT, filePath)}: ${srcMatch[1]}`);
      }
    }
  }
  assert.deepEqual(violations, [], `External <script> without SRI integrity attribute:\n${violations.join('\n')}`);
});

test('AppLoader.SANDBOX_ATTR does not include allow-popups', () => {
  const tokens = String(AppLoader.SANDBOX_ATTR || '').trim().split(/\s+/);
  assert.equal(
    tokens.includes('allow-popups'),
    false,
    `AppLoader.SANDBOX_ATTR must not include allow-popups (got: "${AppLoader.SANDBOX_ATTR}")`
  );
});

test('every non-archived .html file defines a no-referrer meta tag', () => {
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  const referrerRe = /<meta\b[^>]*name\s*=\s*["']referrer["'][^>]*content\s*=\s*["']no-referrer["'][^>]*>/i;
  const missing = [];
  for (const filePath of htmlFiles) {
    const html = fs.readFileSync(filePath, 'utf8');
    if (!referrerRe.test(html)) {
      missing.push(path.relative(REPO_ROOT, filePath));
    }
  }
  assert.deepEqual(missing, [], `Missing referrer="no-referrer" <meta> tag in: ${missing.join(', ')}`);
});
