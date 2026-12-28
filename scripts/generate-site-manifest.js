#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(REPO_ROOT, 'site-manifest.json');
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

function generateManifest() {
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
  return manifest;
}

if (require.main === module) {
  const manifest = generateManifest();
  console.log(
    `Generated site-manifest.json: ${manifest.version} (${manifest.shortCommit}) on ${manifest.branch} — ${manifest.fileCount} files, ${(manifest.totalBytes / 1024 / 1024).toFixed(2)} MB, ${manifest.branches.length} branches, ${manifest.majorVersions.length} major versions, ${manifest.recentCommits.length} recent commits`
  );
}

module.exports = {
  shouldCacheRepoPath,
  isMajorVersionBranch,
  isSelectableBranch,
  sortSelectableBranches,
  generateManifest,
};
