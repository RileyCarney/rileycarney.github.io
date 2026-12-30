#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(REPO_ROOT, 'site-manifest.json');
const APPS_INDEX_PATH = path.join(REPO_ROOT, 'apps', 'apps-index.json');
const APPS_DIR = path.join(REPO_ROOT, 'apps');
const APPS_INDEX_EXCLUDED = new Set(['system', 'test', 'tests', 'previews', '.archive']);
const ROOT_PLUGIN_EXCLUDED = new Set(['.git', 'apps', 'node_modules', 'scripts', 'plans', 'css', 'js', 'assets']);
const REPO_SLUG = 'RileyCarney/rileycarney.github.io';
const {
  shouldCacheRepoPath,
  isMajorVersionBranch,
  isSelectableBranch,
  sortSelectableBranches,
  extractMajorVersionFromCommitMessage,
  mergeSelectableBranches,
} = require(path.join(REPO_ROOT, 'sw.js'));

function git(args) {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  }).trimEnd();
}

function getHeadInfo() {
  const line = git(['log', '-1', '--format=%H%x1f%h%x1f%s%x1f%aI']);
  const [commit, shortCommit, subject, date] = line.split('\x1f');
  let branch = 'main';
  try {
    const ref = git(['rev-parse', '--abbrev-ref', 'HEAD']);
    if (ref && ref !== 'HEAD') {
      branch = ref;
    }
  } catch {
    // Detached HEAD fallback
  }
  return { commit, shortCommit, subject, date, branch };
}

function getTrackedFiles() {
  const raw = git(['ls-tree', '-r', '--long', 'HEAD']);
  const files = [];
  let totalBytes = 0;
  for (const line of raw.split('\n')) {
    if (!line) continue;
    const tabIdx = line.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = line.slice(0, tabIdx).trim().split(/\s+/);
    const repoPath = line.slice(tabIdx + 1);
    const type = meta[1];
    const sizeStr = meta[3];
    if (type !== 'blob') continue;
    if (!shouldCacheRepoPath(repoPath)) continue;
    const size = Number.parseInt(sizeStr, 10);
    const safeSize = Number.isFinite(size) && size >= 0 ? size : 0;
    files.push({ path: repoPath, size: safeSize });
    totalBytes += safeSize;
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, totalBytes };
}

function getHistoricalMajorVersions() {
  const byVersion = new Map();

  for (const args of [
    ['log', '--first-parent', '--format=%H%x1f%h%x1f%s%x1f%cI'],
    ['log', '--format=%H%x1f%h%x1f%s%x1f%cI'],
  ]) {
    let raw = '';
    try {
      raw = git(args);
    } catch {
      continue;
    }
    for (const line of raw.split('\n')) {
      if (!line) continue;
      const [commit, shortCommit, subject, date] = line.split('\x1f');
      const version = extractMajorVersionFromCommitMessage(subject);
      if (!version || byVersion.has(version)) continue;
      byVersion.set(version, {
        id: version,
        name: version,
        gitBranch: version,
        isDefault: false,
        commit: commit || '',
        shortCommit: shortCommit || (commit ? commit.slice(0, 7) : ''),
        subject: subject || version,
        date: date || '',
      });
    }
  }

  return sortSelectableBranches(Array.from(byVersion.values()));
}

function getBranches() {
  const format = '%(refname:short)\x1f%(objectname)\x1f%(objectname:short)\x1f%(subject)\x1f%(committerdate:iso-strict)';
  const refEntries = [];

  for (const refNamespace of ['refs/heads', 'refs/remotes/origin', 'refs/tags']) {
    let raw = '';
    try {
      raw = git(['for-each-ref', `--format=${format}`, refNamespace]);
    } catch {
      continue;
    }
    for (const line of raw.split('\n')) {
      if (!line) continue;
      const [rawName, commit, shortCommit, subject, date] = line.split('\x1f');
      if (!rawName || rawName === 'origin/HEAD' || rawName === 'HEAD') continue;
      const gitBranch = rawName.startsWith('origin/') ? rawName.slice('origin/'.length) : rawName;
      if (!gitBranch || gitBranch === 'HEAD' || !isSelectableBranch(gitBranch)) continue;
      const isDefault = gitBranch === 'main' || gitBranch === 'latest';
      const id = isDefault ? 'latest' : gitBranch;
      refEntries.push({
        id,
        name: id,
        gitBranch,
        isDefault,
        commit: commit || '',
        shortCommit: shortCommit || (commit ? commit.slice(0, 7) : ''),
        subject: subject || '',
        date: date || '',
      });
    }
  }

  const historyMajors = getHistoricalMajorVersions();
  return mergeSelectableBranches([refEntries, historyMajors]);
}

function getRecentCommits(limit = 30) {
  const raw = git([
    'log',
    `-n`,
    String(limit),
    '--format=%H%x1f%h%x1f%s%x1f%aI',
  ]);
  const commits = [];
  for (const line of raw.split('\n')) {
    if (!line) continue;
    const [commit, shortCommit, subject, date] = line.split('\x1f');
    commits.push({
      commit: commit || '',
      shortCommit: shortCommit || (commit ? commit.slice(0, 7) : ''),
      subject: subject || '',
      date: date || '',
    });
  }
  return commits;
}

function walkAppFiles(rootDir, curDir = rootDir, out = []) {
  for (const entry of fs.readdirSync(curDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(curDir, entry.name);
    if (entry.isDirectory()) {
      walkAppFiles(rootDir, fullPath, out);
    } else if (entry.isFile()) {
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const stat = fs.statSync(fullPath);
      out.push({
        relPath,
        size: stat.size,
        depth: relPath.split('/').length - 1,
      });
    }
  }
  return out;
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function generateAppsIndex() {
  const apps = [];
  if (!fs.existsSync(APPS_DIR)) {
    const empty = { generatedAt: new Date().toISOString(), apps };
    fs.writeFileSync(APPS_INDEX_PATH, JSON.stringify(empty, null, 2) + '\n', 'utf8');
    return empty;
  }

  for (const entry of fs.readdirSync(APPS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const slug = entry.name;
    if (slug.startsWith('.') || APPS_INDEX_EXCLUDED.has(slug.toLowerCase())) continue;
    const appDir = path.join(APPS_DIR, slug);
    const files = walkAppFiles(appDir);
    const htmlFiles = files.filter((f) => /\.html?$/i.test(f.relPath) && !/(?:^|\/)(?:test|tests)\//i.test(f.relPath));
    if (htmlFiles.length === 0) continue;

    htmlFiles.sort((a, b) => {
      const aRootIndex = a.relPath.toLowerCase() === 'index.html' ? 0 : 1;
      const bRootIndex = b.relPath.toLowerCase() === 'index.html' ? 0 : 1;
      if (aRootIndex !== bRootIndex) return aRootIndex - bRootIndex;
      if (a.depth !== b.depth) return a.depth - b.depth;
      const aIsIndex = /(^|\/)index\.html?$/i.test(a.relPath) ? 0 : 1;
      const bIsIndex = /(^|\/)index\.html?$/i.test(b.relPath) ? 0 : 1;
      if (aIsIndex !== bIsIndex) return aIsIndex - bIsIndex;
      if (b.size !== a.size) return b.size - a.size;
      return a.relPath.localeCompare(b.relPath);
    });

    const chosen = htmlFiles[0];
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const hasManifest = files.some((f) => f.relPath.toLowerCase() === 'app.json');
    const htmlPath = path.join(appDir, chosen.relPath);
    const html = fs.readFileSync(htmlPath, 'utf8');

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    let title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';

    let description = '';
    const descMatch = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i)
      || html.match(/<meta\b[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
    if (descMatch && descMatch[1]) {
      description = decodeHtmlEntities(descMatch[1]);
    } else {
      const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (h1Match) {
        const plainH1 = decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, ' '));
        if (plainH1 && plainH1.length >= 16) description = plainH1;
      }
    }

    let tags = [];
    if (hasManifest) {
      try {
        const appManifest = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8'));
        if (appManifest && typeof appManifest === 'object') {
          if (appManifest.name && !title) title = String(appManifest.name);
          if (appManifest.description && !description) description = String(appManifest.description);
          if (Array.isArray(appManifest.tags) && appManifest.tags.length > 0) {
            tags = appManifest.tags.map(String);
          } else if (appManifest.tag) {
            tags = [String(appManifest.tag)];
          }
        }
      } catch {
        // Ignore malformed app.json
      }
    }

    apps.push({
      slug,
      entry: chosen.relPath,
      fileCount: files.length,
      folderBytes: totalBytes,
      entryBytes: chosen.size,
      hasManifest,
      title,
      description,
      tags,
    });
  }

  // Scan top-level root directories (outside /apps/) for plugin apps with app.json { "plugin": true }
  for (const entry of fs.readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dirName = entry.name;
    if (dirName.startsWith('.') || ROOT_PLUGIN_EXCLUDED.has(dirName.toLowerCase())) continue;
    const pluginDir = path.join(REPO_ROOT, dirName);
    const manifestPath = path.join(pluginDir, 'app.json');
    if (!fs.existsSync(manifestPath)) continue;

    let appManifest;
    try {
      appManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      continue;
    }
    if (!appManifest || typeof appManifest !== 'object' || appManifest.plugin !== true) continue;

    const files = walkAppFiles(pluginDir);
    const chosenEntry = (typeof appManifest.entry === 'string' && appManifest.entry.trim())
      ? appManifest.entry.trim()
      : 'index.html';
    const entryFile = files.find((f) => f.relPath === chosenEntry);
    const entryPath = path.join(pluginDir, chosenEntry);
    if (!entryFile || !fs.existsSync(entryPath)) continue;

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const html = fs.readFileSync(entryPath, 'utf8');
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    let title = (typeof appManifest.name === 'string' && appManifest.name.trim())
      ? appManifest.name.trim()
      : (titleMatch ? decodeHtmlEntities(titleMatch[1]) : dirName);
    let description = (typeof appManifest.description === 'string' && appManifest.description.trim())
      ? appManifest.description.trim()
      : '';
    if (!description) {
      const descMatch = html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i)
        || html.match(/<meta\b[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
      if (descMatch && descMatch[1]) description = decodeHtmlEntities(descMatch[1]);
    }
    const tags = Array.isArray(appManifest.tags) && appManifest.tags.length > 0
      ? appManifest.tags.map(String)
      : (appManifest.tag ? [String(appManifest.tag)] : ['Plugin']);
    const slug = (typeof appManifest.slug === 'string' && appManifest.slug.trim())
      ? appManifest.slug.trim()
      : dirName;
    const url = (typeof appManifest.url === 'string' && appManifest.url.trim())
      ? appManifest.url.trim()
      : `../${dirName}/${chosenEntry}`;

    apps.push({
      slug,
      entry: chosenEntry,
      url,
      plugin: true,
      rootPath: dirName,
      fileCount: files.length,
      folderBytes: totalBytes,
      entryBytes: entryFile.size,
      hasManifest: true,
      title,
      description,
      tags,
    });
  }

  apps.sort((a, b) => a.slug.localeCompare(b.slug));
  const index = {
    generatedAt: new Date().toISOString(),
    apps,
  };
  fs.writeFileSync(APPS_INDEX_PATH, JSON.stringify(index, null, 2) + '\n', 'utf8');
  return index;
}

function generateManifest() {
  const appsIndex = generateAppsIndex();
  const head = getHeadInfo();
  const { files, totalBytes } = getTrackedFiles();
  const branches = getBranches();
  const majorVersions = branches.filter((b) => isMajorVersionBranch(b.id || b.name));
  const recentCommits = getRecentCommits(30);

  const manifest = {
    repo: REPO_SLUG,
    version: head.subject || head.shortCommit,
    commit: head.commit,
    shortCommit: head.shortCommit,
    branch: head.branch,
    commitDate: head.date,
    generatedAt: new Date().toISOString(),
    fileCount: files.length,
    totalBytes,
    files,
    branches,
    majorVersions,
    recentCommits,
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { ...manifest, appsIndexCount: appsIndex.apps.length };
}

if (require.main === module) {
  const manifest = generateManifest();
  console.log(
    `Generated apps/apps-index.json (${manifest.appsIndexCount} apps) and site-manifest.json: ${manifest.version} (${manifest.shortCommit}) on ${manifest.branch} — ${manifest.fileCount} files, ${(manifest.totalBytes / 1024 / 1024).toFixed(2)} MB, ${manifest.branches.length} branches, ${manifest.majorVersions.length} major versions, ${manifest.recentCommits.length} recent commits`
  );
}

module.exports = {
  shouldCacheRepoPath,
  isMajorVersionBranch,
  isSelectableBranch,
  sortSelectableBranches,
  generateAppsIndex,
  generateManifest,
};
