---
name: rebuild-main-from-branches
description: Discover or fetch GitHub vN.M.0 release branches (excluding 0.0.N patch branches), rebuild main as clean pull-request merge commits with per-PR change summaries, regenerate site-manifest.json, verify zero file loss, and safely publish.
---

# Rebuild `main` from Release Branches (`vN.M.0`)

Use this workflow when you want to collapse a noisy `main` commit history (including `0.0.N` patch commits) into a clean sequence of pull-request merge commits built from the `vN.M.0` release branches (`v1.1.0`, ..., `v8.9.0`, `v9.0.0`, plus the latest snapshot).

## Rules

- Include **all** `vN.0.0` (major) and `vN.M.0` (minor) release branches where `major > 0 || minor > 0`.
- Exclude `v0.0.0` and all `vN.M.P` patch branches (`P > 0`).
- Always create a local safety backup branch **before** resetting `main`.
- Verify `git diff backup-main-pre-rebuild main` is **completely empty** before committing follow-up files or force-pushing.
- Never force-push blindly — use `git push --force-with-lease origin main`.

## Step 1 — Fetch Branches & Back Up `main`

```bash
git fetch origin --prune
git branch -f backup-main-pre-rebuild main
```

If `vN.M.0` branches do not yet exist locally or on `origin`, create them from commit history first (deduplicating repeated version tags to the newest commit):

```bash
node -e '
const { execFileSync } = require("node:child_process");
const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trimEnd();

const log = git(["log", "--format=%H%x1f%ad%x1f%s", "--date=short", "main"]);
const seen = new Map();
for (const line of log.split("\n")) {
  if (!line) continue;
  const [sha, date, subject] = line.split("\x1f");
  const m = subject.match(/^v(\d+)\.(\d+)\.0(?:\b|$)/);
  if (!m) continue;
  const major = Number(m[1]), minor = Number(m[2]);
  if (major === 0 && minor === 0) continue;
  const name = `v${major}.${minor}.0`;
  if (!seen.has(name)) seen.set(name, sha);
}

const existing = new Set(git(["branch", "--list", "v*", "--format=%(refname:short)"]).split("\n").filter(Boolean));
for (const [name, sha] of seen.entries()) {
  if (!existing.has(name)) git(["branch", name, sha]);
}
console.log("Release branches ready:", git(["branch", "--list", "v*", "--format=%(refname:short)"]).split("\n").filter(Boolean).length);
'
```

Optionally publish the release branches to GitHub:

```bash
git push origin $(git branch --list 'v*' --format='%(refname:short)')
```

If rebuilding on a fresh clone from GitHub branches instead of local commit history, check out local tracking refs for every remote `origin/vN.M.0` branch:

```bash
git branch -r --format='%(refname:short)' | grep -E '^origin/v[0-9]+\.[0-9]+\.0$' | grep -v '^origin/v0\.0\.0$' | while read ref; do
  name="${ref#origin/}"
  git show-ref --verify --quiet "refs/heads/$name" || git branch "$name" "$ref"
done
```

## Step 2 — Rebuild `main` as PR Merge Commits with Summaries

This script uses `git commit-tree` (so the working tree is untouched during construction) to build:
1. An orphan root PR merge commit (`#1`) for the earliest `vN.M.0` branch.
2. For each subsequent `vN.M.0` branch:
   - One squashed snapshot commit (`C_k`) preserving the branch's original author and timestamp.
   - One 2-parent merge commit (`M_k`) formatted as `Merge pull request #<N> from <owner>/<branch>` with an automated summary of file counts, new apps, updated areas, apps touched, and key files.
3. One final PR merge commit for `latest` if `backup-main-pre-rebuild^{tree}` contains changes newer than the last `vN.M.0` branch, guaranteeing zero file loss.

```bash
node -e '
const { execFileSync } = require("node:child_process");

function git(args, envExtra, input) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: envExtra ? Object.assign({}, process.env, envExtra) : process.env,
    input
  }).trimEnd();
}

function parseVer(name) {
  const m = name.match(/^v(\d+)\.(\d+)\.0$/);
  return m ? [Number(m[1]), Number(m[2])] : [-1, -1];
}

function bucketOf(f) {
  if (f.startsWith("apps/system/auth/")) return "Auth & IAM";
  if (f.startsWith("apps/system/crypto/")) return "Crypto & Vault";
  if (f.startsWith("apps/system/mascot/")) return "Ri Mascot & Memory";
  if (f.startsWith("apps/system/shell/")) return "Shell";
  if (f.startsWith("apps/system/ai/")) return "AI & OpenAPI";
  if (f.startsWith("apps/system/marketplace/")) return "Marketplace";
  if (f.startsWith("apps/system/achievements/")) return "Achievements";
  if (f.startsWith("apps/system/browser/")) return "Browser/VM";
  if (f.startsWith("apps/system/virtual-files")) return "Virtual /data/ Files";
  if (f.startsWith("apps/system/encrypted-drives")) return "Encrypted Drives";
  if (f === "sw.js" || f.includes("site-cache") || f === "scripts/generate-site-manifest.js") return "Site Cache & Versioning";
  if (f.startsWith("portfolio/")) return "Portfolio";
  if (f.startsWith("start-up/")) return "Start-up";
  const appMatch = f.match(/^apps\/([^/]+)\//);
  if (appMatch && !["system", "test", "previews", ".Archive"].includes(appMatch[1])) return "app:" + appMatch[1];
  if (f.startsWith("apps/apps.") || f === "apps/index.html" || f === "apps/bg.js" || f === "apps/bg.css" || f === "apps/ui-extras.js") return "Desktop Hub";
  if (f === "index.html" || f.startsWith("css/") || f.startsWith("js/")) return "Landing Site";
  return null;
}

function summarize(prevRef, currRef) {
  const out = prevRef
    ? git(["diff", "--name-status", `${prevRef}..${currRef}`])
    : git(["ls-tree", "-r", "--name-only", currRef]).split("\n").filter(Boolean).map((p) => "A\t" + p).join("\n");
  const rows = out ? out.split("\n").filter(Boolean) : [];
  const added = [], modified = [], deleted = [];
  for (const row of rows) {
    const parts = row.split("\t");
    const status = parts[0], file = parts[parts.length - 1];
    if (!file) continue;
    if (status.startsWith("A")) added.push(file);
    else if (status.startsWith("D")) deleted.push(file);
    else modified.push(file);
  }
  const newApps = new Set(), areas = new Set();
  for (const f of added) {
    const m = f.match(/^apps\/([^/]+)\/index\.html$/);
    if (m && !["system", ".Archive", "test"].includes(m[1])) newApps.add(m[1]);
  }
  for (const f of [...added, ...modified, ...deleted]) {
    const b = bucketOf(f);
    if (b) areas.add(b);
  }
  const sysAreas = Array.from(areas).filter((a) => !a.startsWith("app:")).sort();
  const appAreas = Array.from(areas).filter((a) => a.startsWith("app:")).map((a) => a.slice(4)).sort();
  const keyFiles = [...new Set([...added, ...modified, ...deleted])]
    .filter((f) => !f.endsWith("/openapi.json") && !f.includes("node_modules"))
    .slice(0, 8);
  const headline = !prevRef
    ? "Initial release snapshot"
    : (newApps.size > 0
      ? "Add " + Array.from(newApps).sort().join(", ")
      : (sysAreas.length > 0 ? "Update " + sysAreas.slice(0, 3).join(", ") : "Release snapshot"));
  const lines = [`- Range: ${prevRef ? prevRef + ".." + currRef : "initial.." + currRef} (+${added.length} added, ~${modified.length} modified, -${deleted.length} deleted)`];
  if (newApps.size > 0) lines.push("- New Apps: " + Array.from(newApps).sort().map((a) => `apps/${a}/`).join(", "));
  if (sysAreas.length > 0) lines.push("- Areas Updated: " + sysAreas.join(", "));
  if (appAreas.length > 0) lines.push("- Apps Touched: " + appAreas.slice(0, 12).join(", ") + (appAreas.length > 12 ? ` (+${appAreas.length - 12} more)` : ""));
  if (keyFiles.length > 0) lines.push("- Key Files: " + keyFiles.join(", "));
  return { headline, body: lines.join("\n") };
}

function getCommitMeta(ref) {
  const [an, ae, ad, cn, ce, cd] = git(["show", "-s", "--format=%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI", ref]).split("\x1f");
  return { GIT_AUTHOR_NAME: an, GIT_AUTHOR_EMAIL: ae, GIT_AUTHOR_DATE: ad, GIT_COMMITTER_NAME: cn, GIT_COMMITTER_EMAIL: ce, GIT_COMMITTER_DATE: cd };
}

const owner = "RileyCarney";
const branches = git(["branch", "--list", "v*", "--format=%(refname:short)"])
  .split("\n")
  .filter((b) => /^v(\d+)\.(\d+)\.0$/.test(b))
  .filter((b) => { const [maj, min] = parseVer(b); return maj > 0 || min > 0; })
  .sort((a, b) => { const [am, an] = parseVer(a); const [bm, bn] = parseVer(b); return am !== bm ? am - bm : an - bn; });

let prevBranch = null, prevMergeSha = null, prNum = 0;
for (const branch of branches) {
  prNum++;
  const tree = git(["rev-parse", `${branch}^{tree}`]);
  const meta = getCommitMeta(branch);
  const { headline, body } = summarize(prevBranch, branch);
  if (!prevMergeSha) {
    prevMergeSha = git(["commit-tree", tree], meta, `Merge pull request #${prNum} from ${owner}/${branch}\n\n${branch} — ${headline}\n\n${body}\n`);
  } else {
    const branchCommit = git(["commit-tree", tree, "-p", prevMergeSha], meta, `${branch}: ${headline}\n\n${body}\n`);
    prevMergeSha = git(["commit-tree", tree, "-p", prevMergeSha, "-p", branchCommit], meta, `Merge pull request #${prNum} from ${owner}/${branch}\n\n${branch} — ${headline}\n\n${body}\n`);
  }
  prevBranch = branch;
}

const backupTree = git(["rev-parse", "backup-main-pre-rebuild^{tree}"]);
if (backupTree !== git(["rev-parse", `${prevBranch}^{tree}`])) {
  prNum++;
  const meta = getCommitMeta("backup-main-pre-rebuild");
  const { headline, body } = summarize(prevBranch, "backup-main-pre-rebuild");
  const branchCommit = git(["commit-tree", backupTree, "-p", prevMergeSha], meta, `latest: ${headline}\n\n${body}\n`);
  prevMergeSha = git(["commit-tree", backupTree, "-p", prevMergeSha, "-p", branchCommit], meta, `Merge pull request #${prNum} from ${owner}/latest\n\nlatest — ${headline}\n\n${body}\n`);
}

git(["reset", "--hard", prevMergeSha]);
console.log("Rebuilt main HEAD:", prevMergeSha, "with", prNum, "PR merges.");
'
```

## Step 3 — Verify Zero File Loss, Rebuild Application Metadata & Test

```bash
# 1. Confirm byte-for-byte identical working tree vs backup
git diff --stat backup-main-pre-rebuild main

# 2. Confirm only clean PR merge commits sit on main's first-parent history
git log --first-parent --oneline main | head -n 20

# 3. Regenerate site manifest and run verification tests
node scripts/generate-site-manifest.js
node apps/system/ai/build-specs.js
node apps/system/auth/inventory.js
node --test apps/test/site-cache.test.js apps/test/security-policy.test.js apps/test/virtual-files.test.js
```

If rebuilding the app cleanly from the GitHub branches onto a fresh machine:
1. Ensure all `vN.M.0` branches are fetched (`git fetch origin`).
2. Run `node scripts/generate-site-manifest.js` so the Website Version & Cache switcher lists every `vN.M.0` branch alongside `latest`.
3. Run `node --test apps/test/*.test.js` to validate all modules.

## Step 4 — Publish `main` (Only When Explicitly Approved)

```bash
git push --force-with-lease origin main
```

Once everything is verified on GitHub, you may remove the local backup branch if desired:

```bash
git branch -D backup-main-pre-rebuild
```
