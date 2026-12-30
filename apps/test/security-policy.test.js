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

test('every non-archived .html file enforces hardened CSP directives and avoids inline JS', () => {
  const SANDBOXED_PREVIEW = new Set(['apps/programming/preview.html']);
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  const cspMetaRe = /<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/i;
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const tagRe = /<[a-z][^>]*>/gi;
  const violations = [];

  for (const filePath of htmlFiles) {
    const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
    const html = fs.readFileSync(filePath, 'utf8');
    const cspMatch = html.match(cspMetaRe);
    if (!cspMatch) continue;
    const contentMatch = cspMatch[0].match(/\bcontent\s*=\s*"([^"]*)"/i) || cspMatch[0].match(/\bcontent\s*=\s*'([^']*)'/i);
    const csp = contentMatch ? contentMatch[1] : '';

    const directives = new Map();
    for (const part of csp.split(';')) {
      const t = part.trim();
      if (!t) continue;
      const [name, ...vals] = t.split(/\s+/);
      directives.set(name.toLowerCase(), vals.join(' '));
    }

    if (!directives.has('object-src')) violations.push(`${rel}: missing object-src`);
    if (!directives.has('base-uri')) violations.push(`${rel}: missing base-uri`);
    if (!directives.has('form-action')) violations.push(`${rel}: missing form-action`);

    if (!SANDBOXED_PREVIEW.has(rel)) {
      const scriptSrc = directives.get('script-src') || '';
      if (/'unsafe-inline'|'unsafe-eval'|\bdata:|(^|\s)\*(\s|$)/.test(scriptSrc)) {
        violations.push(`${rel}: weak script-src (${scriptSrc})`);
      }

      scriptRe.lastIndex = 0;
      let sm;
      while ((sm = scriptRe.exec(html)) !== null) {
        const attrs = sm[1];
        const body = sm[2].trim();
        const isDataBlock = /type\s*=\s*["'](?:application\/(?:ld\+)?json|text\/plain)["']/i.test(attrs);
        if (!/\bsrc\s*=/i.test(attrs) && body.length > 0 && !isDataBlock) {
          violations.push(`${rel}: executable inline <script>`);
        }
      }

      tagRe.lastIndex = 0;
      let tm;
      while ((tm = tagRe.exec(html)) !== null) {
        if (/\son[a-z]+\s*=/i.test(tm[0])) {
          violations.push(`${rel}: inline event handler (${tm[0].slice(0, 60)})`);
        }
      }
    }
  }

  assert.deepEqual(violations, [], `CSP / inline-JS violations:\n${violations.join('\n')}`);
});

test('no non-archived .html file has an iframe combining allow-scripts and allow-same-origin', () => {
  const htmlFiles = collectHtmlFiles(REPO_ROOT);
  const iframeRe = /<iframe\b[^>]*>/gi;
  const sandboxRe = /\bsandbox\s*=\s*["']([^"']*)["']/i;
  const violations = [];

  for (const filePath of htmlFiles) {
    const rel = path.relative(REPO_ROOT, filePath).replace(/\\/g, '/');
    const html = fs.readFileSync(filePath, 'utf8');
    let match;
    while ((match = iframeRe.exec(html)) !== null) {
      const sbMatch = sandboxRe.exec(match[0]);
      if (!sbMatch) {
        violations.push(`${rel}: iframe missing sandbox attribute`);
        continue;
      }
      const tokens = sbMatch[1].trim().split(/\s+/);
      if (tokens.includes('allow-scripts') && tokens.includes('allow-same-origin')) {
        violations.push(`${rel}: iframe combines allow-scripts and allow-same-origin (${sbMatch[1]})`);
      }
    }
  }

  assert.deepEqual(violations, [], `Unsafe iframe sandbox violations:\n${violations.join('\n')}`);
});
