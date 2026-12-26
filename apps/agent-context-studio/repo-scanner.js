/* ============================================================
   repo-scanner.js — Read-only local directory tree analyzer
   Supports File System Access API (showDirectoryPicker) with hard
   ignores and caps, webkitdirectory / drag-and-drop fallback, and
   deterministic RepoAuditResult + draft llms.txt / AGENTS.md output.
   UMD: window.RepoScanner / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var sl = require('./schema-lint.js');
    module.exports = factory(sl);
  } else {
    root.RepoScanner = factory(root.SchemaLint);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (SchemaLint) {
  'use strict';

  var MAX_FILES = 5000;
  var MAX_FILE_BYTES = 256 * 1024;

  var IGNORED_DIRS = new Set([
    '.git', 'node_modules', 'dist', 'build', '.venv', 'venv',
    '__pycache__', '.next', '.nuxt', '.cache', 'coverage', '.Archive', 'out'
  ]);

  var BINARY_EXTS = new Set([
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.bmp', '.tiff',
    '.woff', '.woff2', '.ttf', '.otf', '.eot',
    '.zip', '.tar', '.gz', '.bz2', '.xz', '.7z', '.rar',
    '.mp3', '.wav', '.ogg', '.flac', '.m4a', '.mp4', '.webm', '.mov', '.avi',
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
    '.wasm', '.exe', '.dll', '.so', '.dylib', '.bin', '.sqlite', '.db'
  ]);

  function normalizePath(p) {
    return String(p || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/^\.\//, '');
  }

  function getExt(relPath) {
    var base = relPath.split('/').pop() || '';
    var idx = base.lastIndexOf('.');
    return idx === -1 ? '' : base.slice(idx).toLowerCase();
  }

  function shouldIgnoreDir(dirName) {
    return IGNORED_DIRS.has(dirName);
  }

  function shouldIgnorePath(relPath) {
    var norm = normalizePath(relPath);
    if (!norm) return true;
    var parts = norm.split('/');
    for (var i = 0; i < parts.length - 1; i++) {
      if (IGNORED_DIRS.has(parts[i])) return true;
    }
    var last = parts[parts.length - 1];
    if (IGNORED_DIRS.has(last)) return true;
    var ext = getExt(last);
    if (ext && BINARY_EXTS.has(ext)) return true;
    return false;
  }

  function isAgentDocFile(relPath) {
    var lower = relPath.toLowerCase();
    var base = lower.split('/').pop();
    return base === 'llms.txt' || base === 'llms-full.txt' || base === 'agents.md' || base === 'skill.md' || base === 'readme.md' || base === 'package.json' || base === 'sitemap.xml';
  }

  function canUseDirectoryPicker(env) {
    var win = env && env.window !== undefined ? env.window : (typeof window !== 'undefined' ? window : null);
    if (!win) return { available: false, inIframe: false, reason: 'No browser window available.' };
    var inIframe = false;
    try {
      inIframe = win.self !== win.top;
    } catch (_e) {
      inIframe = true;
    }
    if (inIframe) {
      return {
        available: false,
        inIframe: true,
        reason: 'Directory picker is restricted inside an embedded iframe. Use folder input or drag-and-drop instead.'
      };
    }
    if (typeof win.showDirectoryPicker !== 'function') {
      return {
        available: false,
        inIframe: false,
        reason: 'File System Access API (showDirectoryPicker) is not supported in this browser. Use folder input or drag-and-drop instead.'
      };
    }
    return { available: true, inIframe: false, reason: '' };
  }

  function analyzeEntries(entries, options) {
    var opts = options || {};
    var rootName = opts.rootName || 'repository';
    var maxFiles = typeof opts.maxFiles === 'number' ? opts.maxFiles : MAX_FILES;
    var rawList = Array.isArray(entries) ? entries : [];

    var scanned = [];
    var ignoredFiles = 0;
    var truncated = false;
    var knownPathSet = new Set();

    for (var i = 0; i < rawList.length; i++) {
      var entry = rawList[i];
      if (!entry || !entry.path) continue;
      var norm = normalizePath(entry.path);
      if (shouldIgnorePath(norm)) {
        ignoredFiles++;
        continue;
      }
      if (scanned.length >= maxFiles) {
        truncated = true;
        break;
      }
      scanned.push({
        path: norm,
        size: typeof entry.size === 'number' ? entry.size : (typeof entry.content === 'string' ? entry.content.length : 0),
        content: typeof entry.content === 'string' ? entry.content.slice(0, MAX_FILE_BYTES) : null
      });
      knownPathSet.add(norm);
    }

    var allKnownPaths = Array.from(knownPathSet);
    var topDirs = new Map();
    var agentFiles = {
      llmsTxt: [],
      agentsMd: [],
      skillMd: [],
      readmeMd: [],
      packageJson: [],
      sitemapXml: []
    };
    var packageInfo = null;
    var issues = [];
    var brokenLinks = [];

    for (var s = 0; s < scanned.length; s++) {
      var f = scanned[s];
      var parts = f.path.split('/');
      if (parts.length > 1) {
        var top = parts[0];
        topDirs.set(top, (topDirs.get(top) || 0) + 1);
      }

      var baseLower = parts[parts.length - 1].toLowerCase();
      if (baseLower === 'llms.txt' || baseLower === 'llms-full.txt') {
        agentFiles.llmsTxt.push(f.path);
        if (f.content !== null && SchemaLint) {
          var dirPrefix = parts.length > 1 ? parts.slice(0, -1).join('/') + '/' : '';
          var scopedPaths = allKnownPaths.map(function (kp) {
            if (dirPrefix && kp.indexOf(dirPrefix) === 0) return kp.slice(dirPrefix.length);
            return kp;
          });
          var llmsRes = SchemaLint.lintLlmsTxt(f.content, { knownPaths: scopedPaths });
          llmsRes.issues.forEach(function (iss) {
            var entryIssue = Object.assign({}, iss, { file: f.path });
            issues.push(entryIssue);
            if (iss.rule === 'llms-broken-link') {
              brokenLinks.push({ file: f.path, line: iss.line, message: iss.message });
            }
          });
        }
      } else if (baseLower === 'agents.md') {
        agentFiles.agentsMd.push(f.path);
        if (f.content !== null && SchemaLint) {
          SchemaLint.lintAgentsMd(f.content).issues.forEach(function (iss) {
            issues.push(Object.assign({}, iss, { file: f.path }));
          });
        }
      } else if (baseLower === 'skill.md') {
        agentFiles.skillMd.push(f.path);
        if (f.content !== null && SchemaLint) {
          SchemaLint.lintSkillMd(f.content).issues.forEach(function (iss) {
            issues.push(Object.assign({}, iss, { file: f.path }));
          });
        }
      } else if (baseLower === 'readme.md') {
        agentFiles.readmeMd.push(f.path);
      } else if (baseLower === 'package.json') {
        agentFiles.packageJson.push(f.path);
        if (f.path === 'package.json' && f.content !== null) {
          try {
            var pkg = JSON.parse(f.content);
            if (pkg && typeof pkg === 'object') {
              packageInfo = {
                name: pkg.name || rootName,
                description: pkg.description || '',
                scripts: (pkg.scripts && typeof pkg.scripts === 'object') ? pkg.scripts : {}
              };
            }
          } catch (_e) { /* ignore invalid package.json */ }
        }
      } else if (baseLower === 'sitemap.xml') {
        agentFiles.sitemapXml.push(f.path);
      }
    }

    var missingFiles = [];
    if (!knownPathSet.has('llms.txt') && agentFiles.llmsTxt.indexOf('llms.txt') === -1) {
      missingFiles.push('llms.txt');
    }
    if (!knownPathSet.has('AGENTS.md') && agentFiles.agentsMd.indexOf('AGENTS.md') === -1) {
      missingFiles.push('AGENTS.md');
    }
    if (agentFiles.readmeMd.indexOf('README.md') === -1 && agentFiles.readmeMd.indexOf('readme.md') === -1) {
      missingFiles.push('README.md');
    }

    var treeSummary = Array.from(topDirs.entries())
      .sort(function (a, b) { return b[1] - a[1]; })
      .slice(0, 15)
      .map(function (pair) { return { dir: pair[0], fileCount: pair[1] }; });

    var audit = {
      rootName: rootName,
      totalFiles: rawList.length,
      scannedFiles: scanned.length,
      ignoredFiles: ignoredFiles,
      truncated: truncated,
      maxFiles: maxFiles,
      agentFiles: agentFiles,
      missingFiles: missingFiles,
      brokenLinks: brokenLinks,
      issues: issues,
      treeSummary: treeSummary,
      packageInfo: packageInfo,
      samplePaths: allKnownPaths.slice(0, 40)
    };

    audit.draftLlmsTxt = generateDraftLlmsTxt(audit);
    audit.draftAgentsMd = generateDraftAgentsMd(audit);
    return audit;
  }

  function generateDraftLlmsTxt(audit) {
    var title = (audit.packageInfo && audit.packageInfo.name) ? audit.packageInfo.name : (audit.rootName || 'Project');
    var summary = (audit.packageInfo && audit.packageInfo.description)
      ? audit.packageInfo.description
      : ('Repository index generated locally from ' + audit.scannedFiles + ' scanned files.');

    var lines = [
      '# ' + title,
      '',
      '> ' + summary,
      ''
    ];

    if (audit.agentFiles.readmeMd.length > 0 || audit.agentFiles.agentsMd.length > 0 || audit.agentFiles.skillMd.length > 0) {
      lines.push('## Agent & Project Docs');
      lines.push('');
      audit.agentFiles.readmeMd.slice(0, 5).forEach(function (p) {
        lines.push('- [' + p + '](' + p + '): Project documentation.');
      });
      audit.agentFiles.agentsMd.slice(0, 5).forEach(function (p) {
        lines.push('- [' + p + '](' + p + '): Coding agent guidelines and commands.');
      });
      audit.agentFiles.skillMd.slice(0, 10).forEach(function (p) {
        lines.push('- [' + p + '](' + p + '): Agent Skill definition.');
      });
      lines.push('');
    }

    if (audit.treeSummary.length > 0) {
      lines.push('## Key Directories');
      lines.push('');
      audit.treeSummary.slice(0, 10).forEach(function (entry) {
        lines.push('- [' + entry.dir + '/](' + entry.dir + '/): ' + entry.fileCount + ' scanned file(s).');
      });
      lines.push('');
    } else if (audit.samplePaths.length > 0) {
      lines.push('## Files');
      lines.push('');
      audit.samplePaths.slice(0, 12).forEach(function (p) {
        lines.push('- [' + p + '](' + p + ')');
      });
      lines.push('');
    }

    return lines.join('\n');
  }

  function generateDraftAgentsMd(audit) {
    var title = (audit.packageInfo && audit.packageInfo.name) ? audit.packageInfo.name : (audit.rootName || 'Project');
    var lines = [
      '# AGENTS.md',
      '',
      'Guidelines for coding agents working in **' + title + '**.',
      '',
      '## Repository Layout',
      ''
    ];

    if (audit.treeSummary.length > 0) {
      audit.treeSummary.slice(0, 10).forEach(function (entry) {
        lines.push('- `' + entry.dir + '/` (' + entry.fileCount + ' file(s))');
      });
    } else {
      lines.push('- Flat repository with ' + audit.scannedFiles + ' scanned file(s).');
    }

    lines.push('');
    lines.push('## Commands');
    lines.push('');
    if (audit.packageInfo && audit.packageInfo.scripts && Object.keys(audit.packageInfo.scripts).length > 0) {
      Object.keys(audit.packageInfo.scripts).slice(0, 8).forEach(function (name) {
        lines.push('- `' + name + '`: `npm run ' + name + '`');
      });
    } else {
      lines.push('- Verify changes with the repository test runner before committing.');
    }

    lines.push('');
    lines.push('## Conventions & Constraints');
    lines.push('');
    lines.push('- Keep edits minimal and strictly scoped to the task.');
    lines.push('- Never commit secrets, API keys, or `.env` files.');
    lines.push('- Update documentation (`llms.txt`, `README.md`) when adding public modules.');
    lines.push('');

    return lines.join('\n');
  }

  async function scanFromFileList(fileList) {
    var files = Array.from(fileList || []);
    var rootName = 'repository';
    var entries = [];
    var count = 0;

    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var rel = file.webkitRelativePath || file.name;
      if (i === 0 && rel.indexOf('/') !== -1) {
        rootName = rel.split('/')[0];
      }
      var stripped = (rootName !== 'repository' && rel.indexOf(rootName + '/') === 0)
        ? rel.slice(rootName.length + 1)
        : rel;

      if (shouldIgnorePath(stripped)) {
        entries.push({ path: stripped, size: file.size || 0, content: null });
        continue;
      }
      if (count >= MAX_FILES) {
        entries.push({ path: stripped, size: file.size || 0, content: null });
        continue;
      }
      count++;
      var content = null;
      if (isAgentDocFile(stripped) && (file.size || 0) <= MAX_FILE_BYTES && typeof file.text === 'function') {
        try {
          content = await file.text();
        } catch (_e) {
          content = null;
        }
      }
      entries.push({ path: stripped, size: file.size || 0, content: content });
    }

    return analyzeEntries(entries, { rootName: rootName, maxFiles: MAX_FILES });
  }

  async function scanFromDirectoryHandle(dirHandle, onProgress) {
    var entries = [];
    var scannedCount = 0;
    var rootName = (dirHandle && dirHandle.name) ? dirHandle.name : 'repository';

    async function walk(handle, prefix) {
      if (scannedCount >= MAX_FILES) return;
      for await (var pair of handle.entries()) {
        var name = pair[0];
        var child = pair[1];
        if (child.kind === 'directory') {
          if (shouldIgnoreDir(name)) {
            entries.push({ path: (prefix ? prefix + '/' : '') + name + '/__ignored__', size: 0, content: null });
            continue;
          }
          await walk(child, prefix ? prefix + '/' + name : name);
        } else if (child.kind === 'file') {
          var rel = prefix ? prefix + '/' + name : name;
          if (shouldIgnorePath(rel)) {
            entries.push({ path: rel, size: 0, content: null });
            continue;
          }
          scannedCount++;
          if (scannedCount > MAX_FILES) {
            entries.push({ path: rel, size: 0, content: null });
            return;
          }
          var size = 0;
          var content = null;
          if (isAgentDocFile(rel)) {
            try {
              var fileObj = await child.getFile();
              size = fileObj.size || 0;
              if (size <= MAX_FILE_BYTES) {
                content = await fileObj.text();
              }
            } catch (_e) {
              content = null;
            }
          }
          entries.push({ path: rel, size: size, content: content });
          if (typeof onProgress === 'function' && scannedCount % 50 === 0) {
            onProgress(scannedCount);
          }
        }
      }
    }

    await walk(dirHandle, '');
    return analyzeEntries(entries, { rootName: rootName, maxFiles: MAX_FILES });
  }

  return {
    MAX_FILES: MAX_FILES,
    MAX_FILE_BYTES: MAX_FILE_BYTES,
    IGNORED_DIRS: IGNORED_DIRS,
    shouldIgnorePath: shouldIgnorePath,
    shouldIgnoreDir: shouldIgnoreDir,
    canUseDirectoryPicker: canUseDirectoryPicker,
    analyzeEntries: analyzeEntries,
    generateDraftLlmsTxt: generateDraftLlmsTxt,
    generateDraftAgentsMd: generateDraftAgentsMd,
    scanFromFileList: scanFromFileList,
    scanFromDirectoryHandle: scanFromDirectoryHandle
  };
}));
