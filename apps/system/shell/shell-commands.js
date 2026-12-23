(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      require('./shell-fs.js'),
      require('./shell-parser.js'),
      require('./shell-batch.js'),
      require('./shell-bash.js')
    );
  } else {
    root.CarnsiShellCommands = factory(
      root.CarnsiShellFS,
      root.CarnsiShellParser,
      root.CarnsiShellBatch,
      root.CarnsiShellBash
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (FS, Parser, Batch, Bash) {
  'use strict';

  const BINARY_EXT_RE = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|eot|wasm|iso|img|bin|dsk|zip|pdf|db)$/i;
  const HTML_EXT_RE = /\.html?$/i;
  const CODE_EXT_RE = /\.(js|css|json|xml|md|txt|svg|py|sh|yml|yaml)$/i;
  const PREVIEWABLE_EXT_RE = /\.(html?|svg|png|jpe?g|gif|webp|ico|bmp|avif|pdf|mp3|wav|ogg|m4a|flac|mp4|webm|mov|txt|xml|json|md|markdown|csv|tsv|css|js|mjs|cjs|ts|tsx|jsx|py|sh|ya?ml|toml|ini|gitignore)$/i;

  const CMD_COLORS = {
    '0': '#000000', '1': '#000080', '2': '#008000', '3': '#008080',
    '4': '#800000', '5': '#800080', '6': '#808000', '7': '#c0c0c0',
    '8': '#808080', '9': '#0000ff', 'A': '#00ff00', 'B': '#00ffff',
    'C': '#ff0000', 'D': '#ff00ff', 'E': '#ffff00', 'F': '#ffffff'
  };

  function hashSerial(str) {
    let h = 2166136261;
    const s = String(str || 'rileycarney.github.io');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const hex = (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return hex.slice(0, 4) + '-' + hex.slice(4);
  }

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes)) return '     -';
    if (bytes < 1024) return String(bytes).padStart(5, ' ') + 'B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1).padStart(5, ' ') + 'K';
    return (bytes / (1024 * 1024)).toFixed(1).padStart(5, ' ') + 'M';
  }

  function formatDirTimestamp(ms) {
    const dt = ms ? new Date(ms) : new Date(2026, 0, 1, 0, 0);
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const yyyy = dt.getFullYear();
    let h = dt.getHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    const hh = String(h).padStart(2, '0');
    const min = String(dt.getMinutes()).padStart(2, '0');
    return mm + '/' + dd + '/' + yyyy + '  ' + hh + ':' + min + ' ' + ampm;
  }

  function classifyEntryClass(name, isDirectory) {
    if (isDirectory) return 'term-entry-dir';
    if (HTML_EXT_RE.test(name)) return 'term-entry-html';
    if (CODE_EXT_RE.test(name)) return 'term-entry-code';
    if (BINARY_EXT_RE.test(name)) return 'term-entry-asset';
    return 'term-entry-file';
  }

  function toWinPath(absPath) {
    if (!absPath || absPath === '/') return 'C:\\';
    return 'C:' + absPath.replace(/\//g, '\\');
  }

  function padRight(str, width) {
    const s = String(str || '');
    return s.length >= width ? s : s + ' '.repeat(width - s.length);
  }

  function splitTextLines(content) {
    const lines = String(content === undefined || content === null ? '' : content).split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  function seedAssocAndFtype() {
    const assoc = new Map([
      ['.html', 'carnsi.html'], ['.htm', 'carnsi.html'],
      ['.js', 'carnsi.code'], ['.mjs', 'carnsi.code'], ['.cjs', 'carnsi.code'],
      ['.css', 'carnsi.code'], ['.json', 'carnsi.code'], ['.xml', 'carnsi.code'],
      ['.md', 'carnsi.code'], ['.txt', 'carnsi.text'], ['.svg', 'carnsi.preview'],
      ['.py', 'carnsi.code'], ['.sh', 'carnsi.code'], ['.yml', 'carnsi.code'], ['.yaml', 'carnsi.code'],
      ['.png', 'carnsi.preview'], ['.jpg', 'carnsi.preview'], ['.jpeg', 'carnsi.preview'],
      ['.gif', 'carnsi.preview'], ['.webp', 'carnsi.preview'], ['.pdf', 'carnsi.preview'],
      ['.bat', 'carnsi.batch'], ['.cmd', 'carnsi.batch']
    ]);
    const ftype = new Map([
      ['carnsi.html', 'preview "%1"'],
      ['carnsi.preview', 'preview "%1"'],
      ['carnsi.code', 'code "%1"'],
      ['carnsi.text', 'cat "%1"'],
      ['carnsi.batch', 'call "%1" %*']
    ]);
    return { assoc: assoc, ftype: ftype };
  }

  function createShellRuntime(deps) {
    const d = deps || {};
    const fs = d.fs;
    const printLineFn = d.printLine || function () {};
    const printCustomFn = d.printCustom || null;
    const clearOutputFn = d.clearOutput || function () {};
    const promptInteractiveFn = d.promptInteractive || function () { return Promise.resolve(''); };
    const fetchFileTextFn = d.fetchFileText || function (absPath) {
      const ov = fs.getOverlayFile(absPath);
      if (ov) return Promise.resolve(ov.content);
      return Promise.reject(new Error('No such file: ' + absPath));
    };
    const requestParentActionFn = d.requestParentAction || function () {
      return Promise.resolve({ ok: false, lines: ['Desktop manager unavailable outside carn.si/apps.'] });
    };
    const sendParentActionFn = d.sendParentAction || function () { return false; };
    const setColorsFn = d.setColors || function () {};
    const setTitleFn = d.setTitle || function () {};
    const getViewportSizeFn = d.getViewportSize || function () { return { cols: 80, lines: 25 }; };
    const reloadPageFn = d.reloadPage || function () {};
    const printTextFn = d.printText || function () { return false; };
    const updatePromptFn = d.updatePrompt || function () {};
    const getSystemInfoFn = d.getSystemInfo || function () {
      return {
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Node.js',
        platform: typeof navigator !== 'undefined' ? navigator.platform : process.platform,
        cores: typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 'unknown',
        memoryGB: typeof navigator !== 'undefined' && navigator.deviceMemory ? navigator.deviceMemory : 'unknown',
        language: typeof navigator !== 'undefined' ? navigator.language : 'en-US',
        timezone: (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC',
        screen: typeof screen !== 'undefined' ? (screen.width + 'x' + screen.height) : 'unknown'
      };
    };

    const state = {
      cwd: '/',
      user: d.initialUser || 'guest',
      errorLevel: 0,
      echoOn: true,
      verifyOn: false,
      codePage: 65001,
      promptTemplate: null, // null = Unix default user@carn.si:cwd$
      dirStack: [],
      cmdHistory: [],
      doskeyMacros: new Map(),
      aborted: false,
      shutdownTimer: null,
      repoName: d.repoName || 'rileycarney.github.io',
      currentBg: '#000000',
      currentFg: '#e6edf3',
      modeCols: null,
      modeLines: null
    };

    const bash = Bash ? Bash.createBashState() : null;

    const env = new Map([
      ['COMPUTERNAME', 'CARN.SI'],
      ['OS', 'carn.si'],
      ['PATH', '/;/apps/system/shell'],
      ['USERPROFILE', '/'],
      ['HOMEDRIVE', 'C:'],
      ['HOMEPATH', '\\'],
      ['COMSPEC', 'C:\\apps\\system\\shell\\shell.js']
    ]);

    const assocState = seedAssocAndFtype();

    function getDynamicVars() {
      return {
        CD: function () { return state.cwd; },
        USERNAME: function () { return state.user; },
        ERRORLEVEL: function () { return String(state.errorLevel); },
        PROMPT: function () { return state.promptTemplate || '$U@carn.si:$P$'; },
        DATE: function () { return Parser.formatDateNow(); },
        TIME: function () { return Parser.formatTimeNow(); },
        RANDOM: function () { return String(Math.floor(Math.random() * 32768)); }
      };
    }

    function setErrorLevel(code) {
      state.errorLevel = code | 0;
    }

    function getErrorLevel() {
      return state.errorLevel | 0;
    }

    function getPromptString() {
      return Parser.formatPrompt(state.promptTemplate, {
        user: state.user,
        cwd: state.cwd
      });
    }

    function findPreviewTarget(rawArg) {
      const target = rawArg ? fs.resolvePath(rawArg, state.cwd) : state.cwd;
      if (fs.isFile(target)) {
        const meta = fs.getFileMeta(target);
        if (!meta || !PREVIEWABLE_EXT_RE.test(meta.name)) {
          return { error: 'Not directly previewable (' + target + '). Try "code ' + target + '".' };
        }
        return { path: meta.relPath, absPath: target };
      }
      if (fs.isDir(target)) {
        const indexCandidate = target === '/' ? '/index.html' : target + '/index.html';
        if (fs.isFile(indexCandidate)) {
          return { path: fs.getFileMeta(indexCandidate).relPath, absPath: indexCandidate };
        }
        const entries = fs.getDirEntries(target, false);
        const htmlEntry = entries.find(function (e) { return !e.endsWith('/') && HTML_EXT_RE.test(e); });
        if (htmlEntry) {
          const htmlAbs = fs.joinPath(target, htmlEntry);
          return { path: fs.getFileMeta(htmlAbs).relPath, absPath: htmlAbs };
        }
        return { error: 'No index.html or HTML entry found in ' + target };
      }
      return { error: 'preview: cannot access \'' + (rawArg || target) + '\': No such file or directory' };
    }

    function findExecutableInPath(name) {
      const candidates = [];
      const hasExt = /\.[a-z0-9]+$/i.test(name);
      const names = hasExt ? [name] : [name, name + '.bat', name + '.cmd', name + '.sh'];

      // Check cwd first
      for (let i = 0; i < names.length; i++) {
        const abs = fs.resolvePath(names[i], state.cwd);
        if (fs.isFile(abs) && /\.(bat|cmd|sh)$/i.test(abs)) return abs;
        candidates.push(abs);
      }

      // Check PATH entries
      const pathVal = Parser.getEnvValueCaseInsensitive(env, 'PATH') || '';
      const dirs = pathVal.split(/[;:]/).map(function (s) { return s.trim(); }).filter(Boolean);
      for (let d = 0; d < dirs.length; d++) {
        const dirAbs = fs.resolvePath(dirs[d], '/');
        if (!fs.isDir(dirAbs)) continue;
        for (let i = 0; i < names.length; i++) {
          const abs = fs.joinPath(dirAbs, names[i]);
          if (fs.isFile(abs) && /\.(bat|cmd|sh)$/i.test(abs)) return abs;
        }
      }
      return null;
    }

    async function readTextFromPath(absPath) {
      const ov = fs.getOverlayFile(absPath);
      if (ov) return ov.content;
      const resolved = fs.resolvePath(absPath, '/');
      const ovResolved = fs.getOverlayFile(resolved);
      if (ovResolved) return ovResolved.content;
      return fetchFileTextFn(resolved);
    }

    function getViewport() {
      const vp = getViewportSizeFn() || { cols: 80, lines: 25 };
      return {
        cols: state.modeCols || vp.cols || 80,
        lines: state.modeLines || vp.lines || 25
      };
    }

    function collectTargetFiles(pattern, recursive, showHidden) {
      const target = pattern ? fs.resolvePath(pattern, state.cwd) : state.cwd;
      if (pattern && fs.hasWildcard(pattern)) {
        if (!recursive) {
          return fs.expandWildcard(pattern, state.cwd, { filesOnly: true, showHidden: showHidden });
        }
        const baseName = pattern.replace(/\\/g, '/').split('/').pop();
        const dirPart = pattern.replace(/\\/g, '/').indexOf('/') >= 0
          ? pattern.replace(/\\/g, '/').slice(0, pattern.replace(/\\/g, '/').lastIndexOf('/')) || '/'
          : '';
        const rootDir = dirPart ? fs.resolvePath(dirPart, state.cwd) : state.cwd;
        const re = FS.globToRegExp(baseName || '*', true);
        const prefix = rootDir === '/' ? '/' : rootDir + '/';
        return fs.getAllFiles().filter(function (p) {
          if (rootDir !== '/' && p.indexOf(prefix) !== 0) return false;
          const meta = fs.getFileMeta(p);
          if (!showHidden && meta && (meta.attrs || '').indexOf('H') !== -1) return false;
          return re.test(fs.baseNameOf(p));
        });
      }
      if (fs.isFile(target)) return [target];
      if (fs.isDir(target)) {
        const prefix = target === '/' ? '/' : target + '/';
        if (!recursive) {
          return fs.getDirEntries(target, showHidden)
            .filter(function (e) { return !e.endsWith('/'); })
            .map(function (e) { return fs.joinPath(target, e); });
        }
        return fs.getAllFiles().filter(function (p) {
          return target === '/' || p.indexOf(prefix) === 0;
        });
      }
      return [];
    }

    async function printLinesPaged(lines, ctx) {
      if (ctx.isPiped || !promptInteractiveFn) {
        lines.forEach(function (l) { ctx.out(l); });
        return;
      }
      const pageSize = Math.max(5, getViewport().lines - 2);
      for (let i = 0; i < lines.length; i++) {
        ctx.out(lines[i]);
        if ((i + 1) % pageSize === 0 && i + 1 < lines.length) {
          const pct = Math.round(((i + 1) / lines.length) * 100);
          const ans = await promptInteractiveFn('-- More (' + pct + '%) -- (Enter=next, q=quit)', { singleKey: true });
          if (state.aborted || String(ans || '').toLowerCase() === 'q') {
            break;
          }
        }
      }
    }

    // ------------------------------------------------------------------
    // Command Registry
    // ------------------------------------------------------------------
    const registry = Object.create(null);
    const commandDefs = [];

    function register(def) {
      const lower = def.name.toLowerCase();
      const prevIdx = commandDefs.findIndex(function (c) { return c.name.toLowerCase() === lower; });
      if (prevIdx !== -1) commandDefs[prevIdx] = def;
      else commandDefs.push(def);
      registry[lower] = def;
      (def.aliases || []).forEach(function (a) {
        registry[a.toLowerCase()] = def;
      });
    }

    function stubRefusal(name, group, summary, usage, targetThing) {
      register({
        name: name,
        group: group || 'admin',
        summary: summary,
        usage: usage,
        run: function (_args, ctx) {
          ctx.err('Access is denied. carn.si Shell runs in a browser sandbox and cannot modify ' + targetThing + '.');
          setErrorLevel(1);
        }
      });
    }

    // --- Help ---
    register({
      name: 'help',
      aliases: ['?'],
      group: 'core',
      summary: 'Provides Help information for carn.si Shell, Windows CMD, and Bash commands.',
      usage: 'help [-dms] [pattern | command]',
      run: function (args, ctx) {
        let shortDesc = false;
        let manMode = false;
        let synopsisOnly = false;
        const rest = [];
        args.forEach(function (a) {
          if (/^-[dms]+$/.test(a)) {
            if (a.indexOf('d') !== -1) shortDesc = true;
            if (a.indexOf('m') !== -1) manMode = true;
            if (a.indexOf('s') !== -1) synopsisOnly = true;
          } else rest.push(a);
        });
        if (rest[0]) {
          const pat = rest[0].toLowerCase();
          if (/[*?]/.test(pat)) {
            const re = FS.globToRegExp(pat, true);
            const hits = commandDefs.filter(function (c) { return re.test(c.name); });
            if (hits.length === 0) { ctx.err('help: no help topics match `' + rest[0] + "'."); setErrorLevel(1); return; }
            hits.forEach(function (t) { ctx.out(t.name + ' - ' + t.summary); });
            return;
          }
          const target = registry[pat];
          if (!target) {
            ctx.err('This command is not supported by the help utility. Try "' + rest[0] + ' /?".');
            setErrorLevel(1);
            return;
          }
          if (shortDesc) { ctx.out(target.name + ' - ' + target.summary); return; }
          if (synopsisOnly) { ctx.out(target.name + ': ' + (target.usage || target.name)); return; }
          if (manMode) {
            ctx.out('NAME');
            ctx.out('    ' + target.name + ' - ' + target.summary);
            ctx.out('SYNOPSIS');
            ctx.out('    ' + (target.usage || target.name));
            return;
          }
          ctx.out(target.name.toUpperCase() + ' - ' + target.summary);
          if (target.aliases && target.aliases.length > 0) {
            ctx.out('Aliases: ' + target.aliases.join(', '));
          }
          if (target.usage) {
            ctx.out('');
            ctx.out('Usage: ' + target.usage);
          }
          return;
        }
        ctx.out('carn.si interactive website shell (Unix + Windows CMD + Batch + Bash)');
        ctx.out('');
        const groups = [
          ['Navigation & files (carn.si):', 'nav'],
          ['Code, preview & desktop:', 'desktop'],
          ['Bash built-in commands:', 'bash'],
          ['Windows CMD — Core & environment:', 'core'],
          ['Windows CMD — Files & directories:', 'files'],
          ['Windows CMD — Batch & scripting:', 'batch'],
          ['Windows CMD — System & sandboxed admin:', 'admin']
        ];
        groups.forEach(function (g) {
          const items = commandDefs.filter(function (c) { return c.group === g[1]; });
          if (items.length === 0) return;
          ctx.out(g[0]);
          items.sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (c) {
            ctx.out('  ' + padRight(c.name.toUpperCase(), 14) + c.summary);
          });
          ctx.out('');
        });
        ctx.out('Type "help <command>" or "<command> /?" for usage details.');
      }
    });

    // --- Navigation & carn.si core ---
    register({
      name: 'pwd',
      group: 'nav',
      summary: 'Print the current working directory.',
      usage: 'pwd',
      run: function (_args, ctx) { ctx.out(state.cwd); }
    });

    register({
      name: 'cd',
      aliases: ['chdir'],
      group: 'nav',
      summary: 'Displays or changes the current directory.',
      usage: 'cd [/d] [path]',
      run: function (args, ctx) {
        const filtered = args.filter(function (a) { return a.toLowerCase() !== '/d'; });
        const next = filtered[0] ? fs.resolvePath(filtered[0], state.cwd) : '/';
        if (!fs.isDir(next)) {
          ctx.err('cd: ' + (filtered[0] || next) + ': No such directory');
          setErrorLevel(1);
          return;
        }
        state.cwd = next;
        updatePromptFn();
      }
    });

    register({
      name: 'ls',
      aliases: ['ll', 'list'],
      group: 'nav',
      summary: 'List directory contents (Unix style).',
      usage: 'ls [-a] [-l] [path]',
      run: function (args, ctx) {
        let showHidden = false;
        let longFmt = false;
        let targetArg = null;
        args.forEach(function (arg) {
          if (arg.startsWith('-') && arg.length > 1) {
            if (arg.includes('a')) showHidden = true;
            if (arg.includes('l')) longFmt = true;
          } else if (!targetArg) {
            targetArg = arg;
          }
        });
        const target = targetArg ? fs.resolvePath(targetArg, state.cwd) : state.cwd;
        if (fs.isFile(target)) {
          const f = fs.getFileMeta(target);
          ctx.out(longFmt ? formatSize(f.size) + '  ' + f.name : f.name, classifyEntryClass(f.name, false));
          return;
        }
        if (!fs.isDir(target)) {
          ctx.err('ls: cannot access \'' + (targetArg || target) + '\': No such file or directory');
          setErrorLevel(1);
          return;
        }
        const entries = fs.getDirEntries(target, showHidden);
        if (entries.length === 0) return;

        if (longFmt) {
          entries.forEach(function (entry) {
            const dirFlag = entry.endsWith('/');
            const full = fs.joinPath(target, entry.replace(/\/$/, ''));
            const meta = dirFlag ? null : fs.getFileMeta(full);
            const sizeStr = dirFlag ? '  dir' : formatSize(meta ? meta.size : null);
            if (!ctx.isPiped && printCustomFn) {
              printCustomFn('ls-row', { sizeStr: sizeStr, entry: entry, cls: classifyEntryClass(entry, dirFlag) });
            } else {
              ctx.out(sizeStr + '  ' + entry);
            }
          });
          return;
        }
        if (!ctx.isPiped && printCustomFn) {
          printCustomFn('ls-grid', {
            entries: entries.map(function (entry) {
              return { entry: entry, cls: classifyEntryClass(entry, entry.endsWith('/')) };
            })
          });
        } else {
          ctx.out(entries.join('  '));
        }
      }
    });

    register({
      name: 'tree',
      group: 'nav',
      summary: 'Graphically displays the directory structure of a path.',
      usage: 'tree [-a] [/f] [/a] [path]',
      run: function (args, ctx) {
        let showHidden = false;
        let showFiles = true;
        let ascii = false;
        let targetArg = null;
        args.forEach(function (arg) {
          const lower = arg.toLowerCase();
          if (lower === '-a') showHidden = true;
          else if (lower === '/f') showFiles = true;
          else if (lower === '/a') ascii = true;
          else if (!targetArg) targetArg = arg;
        });
        const rootPath = targetArg ? fs.resolvePath(targetArg, state.cwd) : state.cwd;
        if (!fs.isDir(rootPath)) {
          ctx.err('tree: \'' + (targetArg || rootPath) + '\': Not a directory');
          setErrorLevel(1);
          return;
        }
        let dirCount = 0;
        let fileCount = 0;
        ctx.out(rootPath, 'term-entry-dir');

        function walk(dirPath, prefix) {
          const entries = fs.getDirEntries(dirPath, showHidden).filter(function (e) {
            return showFiles || e.endsWith('/');
          });
          entries.forEach(function (entry, idx) {
            const isLast = idx === entries.length - 1;
            const connector = ascii ? (isLast ? '\\---' : '+---') : (isLast ? '└── ' : '├── ');
            const childPrefix = prefix + (ascii ? (isLast ? '    ' : '|   ') : (isLast ? '    ' : '│   '));
            const isDirectory = entry.endsWith('/');
            const cleanName = entry.replace(/\/$/, '');
            const full = fs.joinPath(dirPath, cleanName);
            if (!ctx.isPiped && printCustomFn) {
              printCustomFn('tree-row', {
                branch: prefix + connector,
                entry: entry,
                cls: classifyEntryClass(entry, isDirectory)
              });
            } else {
              ctx.out(prefix + connector + entry);
            }
            if (isDirectory) {
              dirCount += 1;
              walk(full, childPrefix);
            } else {
              fileCount += 1;
            }
          });
        }

        walk(rootPath, '');
        ctx.out(dirCount + ' directories, ' + fileCount + ' files', 'is-muted');
      }
    });

    // FIND: STRICTLY filename & folder name search only (never searches file contents!)
    register({
      name: 'find',
      group: 'nav',
      summary: 'Search files and folders by name under current directory (does not search inside files; use grep/findstr for contents).',
      usage: 'find [pattern]',
      run: function (args, ctx) {
        const query = (args[0] || '').toLowerCase();
        const hasGlob = fs.hasWildcard(query);
        const globRe = hasGlob ? FS.globToRegExp(query, true) : null;
        const prefix = state.cwd === '/' ? '/' : state.cwd + '/';
        let matches = 0;

        const dirMatches = fs.getAllDirs().filter(function (d) {
          if (d === '/') return false;
          if (state.cwd !== '/' && d.indexOf(prefix) !== 0) return false;
          if (!query) return true;
          const name = fs.baseNameOf(d);
          return hasGlob ? globRe.test(name) : d.toLowerCase().indexOf(query) !== -1;
        });

        const fileMatches = fs.getAllFiles().filter(function (p) {
          if (state.cwd !== '/' && p.indexOf(prefix) !== 0) return false;
          if (!query) return true;
          const name = fs.baseNameOf(p);
          return hasGlob ? globRe.test(name) : p.toLowerCase().indexOf(query) !== -1;
        });

        dirMatches.forEach(function (d) {
          ctx.out(d + '/', 'term-entry-dir');
          matches += 1;
        });
        fileMatches.forEach(function (p) {
          ctx.out(p, classifyEntryClass(p, false));
          matches += 1;
        });
        if (matches === 0) {
          ctx.out('find: no matching files or folders under ' + state.cwd, 'is-muted');
        }
      }
    });

    register({
      name: 'where',
      group: 'files',
      summary: 'Displays the location of files matching a search pattern in cwd or PATH.',
      usage: 'where <pattern>',
      run: function (args, ctx) {
        if (!args[0]) {
          ctx.err('ERROR: Invalid syntax. Default option is not allowed.');
          setErrorLevel(1);
          return;
        }
        const pat = args[0];
        const searchDirs = [state.cwd];
        const pathVal = Parser.getEnvValueCaseInsensitive(env, 'PATH') || '';
        pathVal.split(';').forEach(function (p) {
          const t = p.trim();
          if (t) {
            const abs = fs.resolvePath(t, '/');
            if (fs.isDir(abs) && searchDirs.indexOf(abs) === -1) searchDirs.push(abs);
          }
        });
        const re = FS.globToRegExp(pat, true);
        const found = [];
        searchDirs.forEach(function (dir) {
          fs.getDirEntries(dir, false).forEach(function (e) {
            if (e.endsWith('/')) return;
            if (re.test(e) || e.toLowerCase() === pat.toLowerCase()) {
              const full = fs.joinPath(dir, e);
              if (found.indexOf(full) === -1) found.push(full);
            }
          });
        });
        if (found.length === 0) {
          ctx.err('INFO: Could not find files for the given pattern(s).');
          setErrorLevel(1);
          return;
        }
        found.forEach(function (f) { ctx.out(f); });
      }
    });

    async function runReadFile(cmdName, args, ctx) {
      let limit = null;
      let fileArg = null;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '-n' && i + 1 < args.length) {
          limit = Math.max(1, parseInt(args[i + 1], 10) || 10);
          i += 1;
        } else if (/^-\d+$/.test(args[i])) {
          limit = Math.max(1, parseInt(args[i].slice(1), 10) || 10);
        } else if (!fileArg) {
          fileArg = args[i];
        }
      }
      let content = null;
      if (!fileArg && ctx.stdin) {
        content = ctx.stdin.join('\n');
      } else if (!fileArg) {
        ctx.err('usage: ' + cmdName + ' <file>');
        setErrorLevel(1);
        return;
      } else {
        const target = fs.resolvePath(fileArg, state.cwd);
        if (fs.isDir(target)) {
          ctx.err(cmdName + ': ' + fileArg + ': Is a directory');
          setErrorLevel(1);
          return;
        }
        if (!fs.isFile(target)) {
          ctx.err(cmdName + ': ' + fileArg + ': No such file');
          setErrorLevel(1);
          return;
        }
        try {
          content = await readTextFromPath(target);
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
          return;
        }
      }
      let lines = content.split(/\r?\n/);
      if (ctx.isPiped && lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
      if (cmdName === 'head') lines = lines.slice(0, limit || 20);
      else if (cmdName === 'tail') lines = lines.slice(-(limit || 20));
      const maxDisplay = 400;
      if (cmdName === 'cat' && !ctx.isPiped && lines.length > maxDisplay) {
        ctx.out(lines.slice(0, maxDisplay).join('\n'));
        ctx.out('... (' + (lines.length - maxDisplay) + ' more lines — run "code ' + fileArg + '" to view full file)', 'is-warn');
      } else {
        lines.forEach(function (l) { ctx.out(l); });
      }
    }

    register({
      name: 'cat',
      group: 'nav',
      summary: 'Print file contents in terminal.',
      usage: 'cat <file>',
      run: function (args, ctx) { return runReadFile('cat', args, ctx); }
    });
    register({
      name: 'head',
      group: 'nav',
      summary: 'Print first N lines of a file.',
      usage: 'head [-n N] <file>',
      run: function (args, ctx) { return runReadFile('head', args, ctx); }
    });
    register({
      name: 'tail',
      group: 'nav',
      summary: 'Print last N lines of a file.',
      usage: 'tail [-n N] <file>',
      run: function (args, ctx) { return runReadFile('tail', args, ctx); }
    });

    register({
      name: 'type',
      group: 'files',
      summary: 'Displays the contents of one or more text files.',
      usage: 'type <file1> [file2 ...]',
      run: async function (args, ctx) {
        if (args.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        for (let i = 0; i < args.length; i++) {
          const target = fs.resolvePath(args[i], state.cwd);
          if (!fs.isFile(target)) {
            ctx.err('The system cannot find the file specified: ' + args[i]);
            setErrorLevel(1);
            continue;
          }
          if (args.length > 1) ctx.out(args[i] + '\n', 'is-muted');
          try {
            const content = await readTextFromPath(target);
            splitTextLines(content).forEach(function (l) { ctx.out(l); });
          } catch (err) {
            ctx.err(err && err.message ? err.message : String(err));
            setErrorLevel(1);
          }
        }
      }
    });

    register({
      name: 'grep',
      group: 'nav',
      summary: 'Search lines inside a file.',
      usage: 'grep <pattern> <file>',
      run: async function (args, ctx) {
        if (args.length < 1) {
          ctx.err('usage: grep <pattern> <file>');
          setErrorLevel(1);
          return;
        }
        const pattern = args[0];
        let lines = null;
        if (args.length < 2 && ctx.stdin) {
          lines = ctx.stdin;
        } else if (args.length < 2) {
          ctx.err('usage: grep <pattern> <file>');
          setErrorLevel(1);
          return;
        } else {
          const target = fs.resolvePath(args[1], state.cwd);
          if (!fs.isFile(target)) {
            ctx.err('grep: ' + args[1] + ': No such file');
            setErrorLevel(1);
            return;
          }
          try {
            lines = splitTextLines(await readTextFromPath(target));
          } catch (err) {
            ctx.err(err && err.message ? err.message : String(err));
            setErrorLevel(1);
            return;
          }
        }
        const needle = pattern.toLowerCase();
        let hits = 0;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().indexOf(needle) !== -1) {
            ctx.out(String(i + 1).padStart(4, ' ') + ': ' + lines[i]);
            hits += 1;
            if (hits >= 120) {
              ctx.out('... truncated after 120 matches', 'is-muted');
              break;
            }
          }
        }
        if (hits === 0) {
          ctx.out('(no matches)', 'is-muted');
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'findstr',
      group: 'files',
      summary: 'Searches for strings inside files or piped input.',
      usage: 'findstr [/i] [/n] [/s] [/r] [/v] [/c:string] <pattern> [files]',
      run: async function (args, ctx) {
        let ignoreCase = false;
        let showLines = false;
        let recursive = false;
        let useRegex = false;
        let invert = false;
        let literalStr = null;
        const pos = [];

        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          const lower = a.toLowerCase();
          if (lower === '/i') ignoreCase = true;
          else if (lower === '/n') showLines = true;
          else if (lower === '/s') recursive = true;
          else if (lower === '/r') useRegex = true;
          else if (lower === '/v') invert = true;
          else if (lower.startsWith('/c:')) literalStr = a.slice(3);
          else pos.push(a);
        }

        const pattern = literalStr !== null ? literalStr : pos.shift();
        if (pattern === undefined || pattern === '') {
          ctx.err('FINDSTR: Bad command line');
          setErrorLevel(1);
          return;
        }

        let matcher;
        if (useRegex) {
          try {
            const re = new RegExp(pattern, ignoreCase ? 'i' : '');
            matcher = function (line) { return re.test(line); };
          } catch (_err) {
            ctx.err('FINDSTR: Invalid regular expression');
            setErrorLevel(1);
            return;
          }
        } else {
          const needle = ignoreCase ? pattern.toLowerCase() : pattern;
          matcher = function (line) {
            return (ignoreCase ? line.toLowerCase() : line).indexOf(needle) !== -1;
          };
        }

        let totalHits = 0;
        if (pos.length === 0 && ctx.stdin) {
          ctx.stdin.forEach(function (line, idx) {
            const matched = matcher(line);
            if (invert ? !matched : matched) {
              ctx.out(showLines ? (idx + 1) + ':' + line : line);
              totalHits += 1;
            }
          });
          setErrorLevel(totalHits > 0 ? 0 : 1);
          return;
        }

        if (pos.length === 0) {
          ctx.err('FINDSTR: No input file specified.');
          setErrorLevel(1);
          return;
        }

        const files = [];
        pos.forEach(function (p) {
          collectTargetFiles(p, recursive, false).forEach(function (f) {
            if (files.indexOf(f) === -1) files.push(f);
          });
        });

        const showFilePrefix = files.length > 1;
        for (let f = 0; f < files.length; f++) {
          const filePath = files[f];
          if (BINARY_EXT_RE.test(filePath)) continue;
          try {
            const content = await readTextFromPath(filePath);
            const lines = content.split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) {
              const matched = matcher(lines[i]);
              if (invert ? !matched : matched) {
                let outLine = '';
                if (showFilePrefix) outLine += filePath + ':';
                if (showLines) outLine += (i + 1) + ':';
                outLine += lines[i];
                ctx.out(outLine);
                totalHits += 1;
              }
            }
          } catch (_err) {
            // Skip unreadable files
          }
        }
        setErrorLevel(totalHits > 0 ? 0 : 1);
      }
    });

    // --- Desktop integration commands ---
    register({
      name: 'code',
      aliases: ['view', 'edit'],
      group: 'desktop',
      summary: 'Open site source code in a Code Viewer window.',
      usage: 'code <file>',
      run: async function (args, ctx) {
        if (!args[0]) {
          ctx.err('usage: code <file>');
          setErrorLevel(1);
          return;
        }
        const target = fs.resolvePath(args[0], state.cwd);
        if (fs.isDir(target)) {
          ctx.err('code: ' + args[0] + ': Is a directory (try "ls ' + target + '" or "preview ' + target + '")');
          setErrorLevel(1);
          return;
        }
        if (!fs.isFile(target)) {
          ctx.err('code: ' + args[0] + ': No such file');
          setErrorLevel(1);
          return;
        }
        const meta = fs.getFileMeta(target);
        try {
          ctx.out('Opening ' + target + ' in Code Viewer...', 'is-muted');
          const content = await readTextFromPath(target);
          if (!sendParentActionFn({ action: 'code', path: meta.relPath, content: content })) {
            ctx.out(content);
          } else {
            ctx.out('Opened ' + target, 'is-ok');
          }
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'preview',
      aliases: ['open'],
      group: 'desktop',
      summary: 'Preview a page or folder in a desktop window.',
      usage: 'preview [path]',
      run: function (args, ctx) {
        // Respect assoc/ftype override if a file extension maps to code/cat/call
        if (args[0]) {
          const target = fs.resolvePath(args[0], state.cwd);
          if (fs.isFile(target)) {
            const dot = target.lastIndexOf('.');
            if (dot !== -1) {
              const ext = target.slice(dot).toLowerCase();
              const ftypeName = assocState.assoc.get(ext);
              const cmdTpl = ftypeName ? assocState.ftype.get(ftypeName) : null;
              if (cmdTpl && /^code\s/i.test(cmdTpl)) {
                return registry.code.run([target], ctx);
              }
            }
          }
        }
        const res = findPreviewTarget(args[0]);
        if (res.error) {
          ctx.err(res.error);
          setErrorLevel(1);
          return;
        }
        if (!sendParentActionFn({ action: 'preview', path: res.path })) {
          ctx.out('Preview URL: ../../../' + res.path);
          return;
        }
        ctx.out('Previewing /' + res.path + ' in desktop window', 'is-ok');
      }
    });

    function registerParentProxy(name, aliases, summary, usage, action, defaultSubcmd) {
      register({
        name: name,
        aliases: aliases,
        group: 'desktop',
        summary: summary,
        usage: usage,
        run: async function (args, ctx) {
          const subcmd = args[0] || defaultSubcmd;
          const res = await requestParentActionFn({
            action: action,
            subcmd: subcmd,
            args: args.slice(1)
          });
          (Array.isArray(res.lines) ? res.lines : []).forEach(function (line) {
            ctx.out(line, res.ok ? '' : 'is-err');
          });
          setErrorLevel(res.ok ? 0 : 1);
        }
      });
    }

    registerParentProxy('app', ['apps'], 'List, open, and uninstall carn.si apps.', 'app [list|open <name>|uninstall <name>]', 'app-cmd', 'list');
    registerParentProxy('style', ['styles'], 'List, apply, and add carn.si desktop styles.', 'style [list|use <style>|add <name>]', 'style-cmd', 'list');
    registerParentProxy('vm', ['linux'], 'Manage Linux VMs (list, add, delete, open, start, stop).', 'vm <list|add|delete|open|start|stop> [name]', 'vm-cmd', 'help');
    registerParentProxy('manager', ['manage', 'mgr'], 'Manage open shell windows.', 'manager [list|new [name]|remove <id>|get <id>]', 'manager-cmd', 'list');

    // --- Core Windows CMD & session commands ---
    register({
      name: 'clear',
      aliases: ['cls'],
      group: 'core',
      summary: 'Clears the screen.',
      usage: 'cls',
      run: function () { clearOutputFn(); }
    });

    register({
      name: 'history',
      group: 'core',
      summary: 'Displays command history.',
      usage: 'history',
      run: function (_args, ctx) {
        state.cmdHistory.forEach(function (entry, i) {
          ctx.out(String(i + 1).padStart(4, ' ') + '  ' + entry);
        });
      }
    });

    register({
      name: 'whoami',
      group: 'core',
      summary: 'Displays current user name.',
      usage: 'whoami',
      run: function (_args, ctx) { ctx.out(state.user); }
    });

    register({
      name: 'uname',
      group: 'nav',
      summary: 'Print system information.',
      usage: 'uname [-a]',
      run: function (args, ctx) {
        ctx.out(args.indexOf('-a') !== -1
          ? 'Linux carn.si 6.6-web #1 SMP browser wasm-x86_64 GNU/Linux'
          : 'Linux');
      }
    });

    register({
      name: 'echo',
      group: 'core',
      summary: 'Displays messages, or turns command echoing on or off.',
      usage: 'echo [on | off | message]',
      run: function (args, ctx) {
        const raw = String(ctx.rawArgs || '');
        if (raw === '.' || raw === '(') {
          ctx.out('');
          return;
        }
        if (args.length === 0) {
          if (ctx.inBatch) {
            ctx.out('ECHO is ' + (state.echoOn ? 'on' : 'off') + '.');
          } else {
            ctx.out('');
          }
          return;
        }
        if (args.length === 1) {
          const lower = args[0].toLowerCase();
          if (lower === 'on') { state.echoOn = true; return; }
          if (lower === 'off') { state.echoOn = false; return; }
        }
        ctx.out(args.join(' '));
      }
    });

    register({
      name: 'exit',
      aliases: ['logout'],
      group: 'core',
      summary: 'Quits the shell or the current batch script.',
      usage: 'exit [/b] [exitCode]',
      run: async function (args, ctx) {
        const hasB = args.some(function (a) { return a.toLowerCase() === '/b'; });
        const codeArg = args.find(function (a) { return /^-?\d+$/.test(a); });
        const code = codeArg ? parseInt(codeArg, 10) : state.errorLevel;
        setErrorLevel(code);
        if (bash && ctx.bashFrame) {
          ctx.bashFrame.exitCode = code;
          ctx.bashFrame.exitRequested = true;
          return;
        }
        if (hasB || ctx.inBatch) {
          if (ctx.batchState) {
            ctx.batchState.exitCode = code;
            ctx.batchState.exitRequested = true;
          }
          return;
        }
        if (bash && bash.fireTrap) await bash.fireTrap('EXIT', ctx);
        if (!sendParentActionFn({ action: 'exit' })) {
          ctx.out('Session closed.', 'is-muted');
        }
      }
    });

    register({
      name: 'ver',
      group: 'core',
      summary: 'Displays the carn.si Shell version.',
      usage: 'ver',
      run: function (_args, ctx) {
        ctx.out('');
        ctx.out('carn.si Shell [Version 1.0]');
      }
    });

    register({
      name: 'vol',
      group: 'core',
      summary: 'Displays the disk volume label and serial number.',
      usage: 'vol [drive:]',
      run: function (_args, ctx) {
        ctx.out(' Volume in drive C is ' + fs.getVolumeLabel());
        ctx.out(' Volume Serial Number is ' + hashSerial(state.repoName));
      }
    });

    register({
      name: 'label',
      group: 'core',
      summary: 'Creates, changes, or deletes the virtual volume label.',
      usage: 'label [new-label]',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.out('Volume in drive C: is ' + fs.getVolumeLabel());
          ctx.out('Volume Serial Number is ' + hashSerial(state.repoName));
          return;
        }
        const next = args.join(' ').replace(/^C:\s*/i, '').trim();
        fs.setVolumeLabel(next || 'carn.si');
        ctx.out('Volume label set to ' + fs.getVolumeLabel());
      }
    });

    register({
      name: 'date',
      group: 'core',
      summary: 'Displays the current date.',
      usage: 'date [/t | new-date]',
      run: function (args, ctx) {
        if (args.length === 0 || args[0].toLowerCase() === '/t') {
          ctx.out('The current date is: ' + Parser.formatDateNow());
          return;
        }
        ctx.err('A required privilege is not held by the client.');
        setErrorLevel(1);
      }
    });

    register({
      name: 'time',
      group: 'core',
      summary: 'Displays the current system time.',
      usage: 'time [/t | new-time]',
      run: function (args, ctx) {
        if (args.length === 0 || args[0].toLowerCase() === '/t') {
          ctx.out('The current time is: ' + Parser.formatTimeNow());
          return;
        }
        ctx.err('A required privilege is not held by the client.');
        setErrorLevel(1);
      }
    });

    register({
      name: 'rem',
      aliases: ['::'],
      group: 'batch',
      summary: 'Records comments (remarks) in batch files.',
      usage: 'rem [comment]',
      run: function () {}
    });

    register({
      name: 'break',
      group: 'core',
      summary: 'Sets or clears extended CTRL+C checking.',
      usage: 'break [on | off]',
      run: function (_args, ctx) {
        ctx.out('BREAK is off.');
      }
    });

    register({
      name: 'verify',
      group: 'core',
      summary: 'Tells the shell whether to verify files are written correctly.',
      usage: 'verify [on | off]',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.out('VERIFY is ' + (state.verifyOn ? 'on' : 'off') + '.');
          return;
        }
        const v = args[0].toLowerCase();
        if (v === 'on') state.verifyOn = true;
        else if (v === 'off') state.verifyOn = false;
        else {
          ctx.err('Must specify ON or OFF.');
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'chcp',
      group: 'core',
      summary: 'Displays or sets the active code page number.',
      usage: 'chcp [437|850|1252|65001]',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.out('Active code page: ' + state.codePage);
          return;
        }
        const n = parseInt(args[0], 10);
        if ([437, 850, 1252, 65001].indexOf(n) === -1) {
          ctx.err('Invalid code page');
          setErrorLevel(1);
          return;
        }
        state.codePage = n;
        ctx.out('Active code page: ' + state.codePage);
      }
    });

    register({
      name: 'title',
      group: 'core',
      summary: 'Sets the window title for the shell window.',
      usage: 'title <string>',
      run: function (args, ctx) {
        const next = args.join(' ').trim().slice(0, 80);
        if (!next) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        setTitleFn(next);
        sendParentActionFn({ action: 'title', title: next });
      }
    });

    register({
      name: 'color',
      group: 'core',
      summary: 'Sets the default console foreground and background colors.',
      usage: 'color [attr] (e.g. color 0A; omit to reset)',
      run: function (args, ctx) {
        if (args.length === 0) {
          state.currentBg = '#000000';
          state.currentFg = '#e6edf3';
          setColorsFn(state.currentBg, state.currentFg);
          return;
        }
        const attr = args[0].toUpperCase();
        if (!/^[0-9A-F]{1,2}$/.test(attr)) {
          ctx.err('Invalid color attribute. Use two hex digits (e.g. 0A).');
          setErrorLevel(1);
          return;
        }
        const bgCode = attr.length === 2 ? attr[0] : null;
        const fgCode = attr.length === 2 ? attr[1] : attr[0];
        const nextBg = bgCode ? CMD_COLORS[bgCode] : state.currentBg;
        const nextFg = CMD_COLORS[fgCode];
        if (nextBg === nextFg) {
          ctx.err('Foreground and background colors cannot be the same.');
          setErrorLevel(1);
          return;
        }
        state.currentBg = nextBg;
        state.currentFg = nextFg;
        setColorsFn(nextBg, nextFg);
      }
    });

    register({
      name: 'prompt',
      group: 'core',
      summary: 'Changes the command prompt (no args resets to Unix style).',
      usage: 'prompt [text] ($P=path $G=> $D=date $T=time $U=user $$=$ $_=newline)',
      run: function (args) {
        const raw = args.join(' ').trim();
        state.promptTemplate = raw || null;
        updatePromptFn();
      }
    });

    register({
      name: 'path',
      group: 'core',
      summary: 'Displays or sets a search path for scripts and executables.',
      usage: 'path [dir1;dir2;...]',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.out('PATH=' + (Parser.getEnvValueCaseInsensitive(env, 'PATH') || ''));
          return;
        }
        const next = args.join(' ').trim();
        if (next === ';') {
          Parser.setEnvValueCaseInsensitive(env, 'PATH', '');
        } else {
          Parser.setEnvValueCaseInsensitive(env, 'PATH', next);
        }
      }
    });

    register({
      name: 'set',
      group: 'core',
      summary: 'Displays, sets, or removes environment variables.',
      usage: 'set [var=[value]] | set /a expr | set /p var=prompt',
      run: async function (args, ctx) {
        const raw = String(ctx.rawArgs || '').trim();
        if (!raw) {
          const merged = new Map(env);
          const dyn = getDynamicVars();
          Object.keys(dyn).forEach(function (k) {
            merged.set(k, dyn[k]());
          });
          Array.from(merged.keys()).sort().forEach(function (k) {
            ctx.out(k + '=' + merged.get(k));
          });
          return;
        }
        if (bash && (raw[0] === '-' || raw[0] === '+')) {
          bash.handleBashSet(args, ctx);
          return;
        }
        if (/^\/a(\s|$)/i.test(raw)) {
          const expr = raw.slice(2).trim();
          if (!expr) {
            ctx.err('The syntax of the command is incorrect.');
            setErrorLevel(1);
            return;
          }
          try {
            const val = Parser.evalArithmetic(expr, env);
            if (!ctx.inBatch) ctx.out(String(val));
          } catch (err) {
            ctx.err(err && err.message ? err.message : String(err));
            setErrorLevel(1);
          }
          return;
        }
        if (/^\/p(\s|$)/i.test(raw)) {
          const rest = raw.slice(2).trim();
          const eq = rest.indexOf('=');
          if (eq <= 0) {
            ctx.err('The syntax of the command is incorrect.');
            setErrorLevel(1);
            return;
          }
          const name = rest.slice(0, eq).trim();
          const promptText = rest.slice(eq + 1);
          const answer = await promptInteractiveFn(promptText, { lineMode: true });
          if (state.aborted) {
            setErrorLevel(1);
            return;
          }
          if (!answer) {
            env.delete(name.toUpperCase());
          } else {
            Parser.setEnvValueCaseInsensitive(env, name, String(answer));
          }
          return;
        }
        const eq = raw.indexOf('=');
        if (eq === -1) {
          const prefix = raw.toUpperCase();
          let found = 0;
          Array.from(env.keys()).sort().forEach(function (k) {
            if (k.toUpperCase().indexOf(prefix) === 0) {
              ctx.out(k + '=' + env.get(k));
              found += 1;
            }
          });
          if (found === 0) {
            ctx.err('Environment variable ' + raw + ' not defined');
            setErrorLevel(1);
          }
          return;
        }
        const name = raw.slice(0, eq).trim();
        const value = raw.slice(eq + 1);
        if (!name) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        if (value === '') {
          for (const k of Array.from(env.keys())) {
            if (k.toUpperCase() === name.toUpperCase()) env.delete(k);
          }
        } else {
          Parser.setEnvValueCaseInsensitive(env, name, value);
        }
      }
    });

    register({
      name: 'pause',
      group: 'batch',
      summary: 'Suspends processing and displays a press-any-key message.',
      usage: 'pause',
      run: async function (_args, ctx) {
        if (ctx.isPiped) return;
        await promptInteractiveFn('Press any key to continue . . .', { singleKey: true });
      }
    });

    register({
      name: 'mode',
      group: 'core',
      summary: 'Configures or displays console device status.',
      usage: 'mode con [cols=N] [lines=M]',
      run: function (args, ctx) {
        const dev = (args[0] || 'con').toLowerCase();
        if (dev !== 'con' && dev !== 'con:') {
          ctx.err('Invalid device name - ' + args[0]);
          setErrorLevel(1);
          return;
        }
        let changed = false;
        args.slice(1).forEach(function (a) {
          const m = a.match(/^(cols|lines)=(\d+)$/i);
          if (!m) return;
          const n = Math.max(10, Math.min(300, parseInt(m[2], 10)));
          if (m[1].toLowerCase() === 'cols') state.modeCols = n;
          else state.modeLines = n;
          changed = true;
        });
        if (!changed) {
          const vp = getViewport();
          ctx.out('');
          ctx.out('Status for device CON:');
          ctx.out('----------------------');
          ctx.out('    Lines:          ' + vp.lines);
          ctx.out('    Columns:        ' + vp.cols);
          ctx.out('    Code page:      ' + state.codePage);
        }
      }
    });

    register({
      name: 'systeminfo',
      group: 'core',
      summary: 'Displays system configuration information from the browser.',
      usage: 'systeminfo',
      run: function (_args, ctx) {
        const info = getSystemInfoFn();
        ctx.out('Host Name:                 CARN.SI');
        ctx.out('OS Name:                   carn.si Shell (Browser Sandbox)');
        ctx.out('OS Version:                1.0');
        ctx.out('System Manufacturer:       Web Runtime');
        ctx.out('Platform:                  ' + info.platform);
        ctx.out('Processor(s):              ' + info.cores + ' logical core(s)');
        ctx.out('Total Physical Memory:     ' + info.memoryGB + (typeof info.memoryGB === 'number' ? ' GB' : ''));
        ctx.out('System Locale:             ' + info.language);
        ctx.out('Time Zone:                 ' + info.timezone);
        ctx.out('Display Resolution:        ' + info.screen);
        ctx.out('User Agent:                ' + info.userAgent);
      }
    });

    register({
      name: 'shutdown',
      group: 'core',
      summary: 'Shuts down, logs off, or restarts the carn.si desktop session.',
      usage: 'shutdown [/l | /s | /r | /a] [/t seconds]',
      run: function (args, ctx) {
        let mode = null;
        let delay = 0;
        for (let i = 0; i < args.length; i++) {
          const l = args[i].toLowerCase();
          if (l === '/l') mode = 'logoff';
          else if (l === '/s') mode = 'shutdown';
          else if (l === '/r') mode = 'restart';
          else if (l === '/a') mode = 'abort';
          else if (l === '/t' && i + 1 < args.length) {
            delay = Math.max(0, parseInt(args[i + 1], 10) || 0);
            i += 1;
          }
        }
        if (mode === 'abort') {
          if (state.shutdownTimer) {
            clearTimeout(state.shutdownTimer);
            state.shutdownTimer = null;
            ctx.out('Logoff/shutdown canceled.');
          } else {
            ctx.err('Unable to abort the system shutdown because no shutdown was in progress.');
            setErrorLevel(1);
          }
          return;
        }
        if (!mode) {
          ctx.err('usage: shutdown [/l | /s | /r | /a] [/t seconds]');
          setErrorLevel(1);
          return;
        }
        const execShutdown = function () {
          state.shutdownTimer = null;
          if (mode === 'restart') {
            if (!sendParentActionFn({ action: 'shutdown', mode: 'restart' })) {
              reloadPageFn();
            }
          } else {
            if (!sendParentActionFn({ action: 'shutdown', mode: mode })) {
              sendParentActionFn({ action: 'exit' });
            }
          }
        };
        if (delay > 0) {
          ctx.out('Scheduled ' + mode + ' in ' + delay + ' second(s). Use "shutdown /a" to cancel.');
          state.shutdownTimer = setTimeout(execShutdown, delay * 1000);
        } else {
          ctx.out('Initiating ' + mode + '...');
          execShutdown();
        }
      }
    });

    register({
      name: 'start',
      group: 'desktop',
      summary: 'Starts a separate desktop window to preview a path or launch an app.',
      usage: 'start <path | app>',
      run: async function (args, ctx) {
        if (!args[0]) {
          return registry.cmd.run([], ctx);
        }
        const target = fs.resolvePath(args[0], state.cwd);
        if (fs.isFile(target) || fs.isDir(target)) {
          return registry.preview.run([args[0]], ctx);
        }
        return registry.app.run(['open'].concat(args), ctx);
      }
    });

    register({
      name: 'cmd',
      group: 'core',
      summary: 'Starts a new shell instance or runs a single command.',
      usage: 'cmd [/c command | /k command]',
      run: async function (args, ctx) {
        if (args.length === 0) {
          return registry.manager.run(['new'], ctx);
        }
        const first = args[0].toLowerCase();
        if (first === '/c' || first === '/k') {
          const inner = args.slice(1).join(' ');
          if (!inner) return;
          await executeLine(inner, { out: ctx.out, err: ctx.err, suppressPromptEcho: true });
          return;
        }
        return registry.manager.run(['new', args.join(' ')], ctx);
      }
    });

    // --- Phase 2: Read-only file commands ---
    register({
      name: 'dir',
      group: 'files',
      summary: 'Displays a list of files and subdirectories in a directory.',
      usage: 'dir [/a] [/b] [/s] [/w] [/o[n|-n|s|-s|e|-e]] [path]',
      run: function (args, ctx) {
        let showHidden = false;
        let bare = false;
        let recursive = false;
        let wide = false;
        let sortKey = 'n';
        let targetArg = null;

        args.forEach(function (a) {
          const lower = a.toLowerCase();
          if (lower.startsWith('/a')) showHidden = true;
          else if (lower === '/b') bare = true;
          else if (lower === '/s') recursive = true;
          else if (lower === '/w') wide = true;
          else if (lower.startsWith('/o')) sortKey = lower.slice(2) || 'n';
          else if (!targetArg) targetArg = a;
        });

        let pattern = null;
        let baseDir = state.cwd;
        if (targetArg) {
          if (fs.hasWildcard(targetArg)) {
            const norm = fs.normalizeWinPath(targetArg);
            const slash = norm.lastIndexOf('/');
            if (slash >= 0) {
              baseDir = fs.resolvePath(norm.slice(0, slash) || '/', state.cwd);
              pattern = FS.globToRegExp(norm.slice(slash + 1), true);
            } else {
              pattern = FS.globToRegExp(norm, true);
            }
          } else {
            const resolved = fs.resolvePath(targetArg, state.cwd);
            if (fs.isFile(resolved)) {
              baseDir = fs.parentOf(resolved);
              pattern = FS.globToRegExp(fs.baseNameOf(resolved), true);
            } else if (fs.isDir(resolved)) {
              baseDir = resolved;
            } else {
              ctx.err('File Not Found');
              setErrorLevel(1);
              return;
            }
          }
        }

        function sortEntries(entries, dirPath) {
          const desc = sortKey.startsWith('-');
          const key = desc ? sortKey.slice(1) : sortKey;
          entries.sort(function (a, b) {
            const aDir = a.endsWith('/');
            const bDir = b.endsWith('/');
            let cmp = 0;
            if (key === 's') {
              const aSize = aDir ? -1 : ((fs.getFileMeta(fs.joinPath(dirPath, a)) || {}).size || 0);
              const bSize = bDir ? -1 : ((fs.getFileMeta(fs.joinPath(dirPath, b)) || {}).size || 0);
              cmp = aSize - bSize;
            } else if (key === 'e') {
              const aName = a.replace(/\/$/, '');
              const bName = b.replace(/\/$/, '');
              const aExt = aName.lastIndexOf('.') >= 0 ? aName.slice(aName.lastIndexOf('.')) : '';
              const bExt = bName.lastIndexOf('.') >= 0 ? bName.slice(bName.lastIndexOf('.')) : '';
              cmp = aExt.localeCompare(bExt) || aName.localeCompare(bName);
            } else {
              if (aDir !== bDir) cmp = aDir ? -1 : 1;
              else cmp = a.localeCompare(b);
            }
            return desc ? -cmp : cmp;
          });
          return entries;
        }

        if (!bare) {
          ctx.out(' Volume in drive C is ' + fs.getVolumeLabel());
          ctx.out(' Volume Serial Number is ' + hashSerial(state.repoName));
          ctx.out('');
        }

        let totalFiles = 0;
        let totalDirs = 0;
        let totalBytes = 0;

        function emitDir(dirPath) {
          let entries = fs.getDirEntries(dirPath, showHidden);
          if (pattern) {
            entries = entries.filter(function (e) {
              return pattern.test(e.replace(/\/$/, ''));
            });
          }
          entries = sortEntries(entries, dirPath);

          if (bare) {
            entries.forEach(function (e) {
              const clean = e.replace(/\/$/, '');
              ctx.out(recursive ? toWinPath(fs.joinPath(dirPath, clean)) : clean);
              if (e.endsWith('/')) totalDirs += 1;
              else totalFiles += 1;
            });
            return;
          }

          ctx.out(' Directory of ' + toWinPath(dirPath));
          ctx.out('');
          if (wide) {
            const labels = entries.map(function (e) {
              return e.endsWith('/') ? '[' + e.slice(0, -1) + ']' : e;
            });
            const rowSize = 4;
            for (let i = 0; i < labels.length; i += rowSize) {
              ctx.out(labels.slice(i, i + rowSize).map(function (s) { return padRight(s, 20); }).join(''));
            }
            entries.forEach(function (e) {
              if (e.endsWith('/')) totalDirs += 1;
              else {
                totalFiles += 1;
                const m = fs.getFileMeta(fs.joinPath(dirPath, e));
                totalBytes += (m && typeof m.size === 'number') ? m.size : 0;
              }
            });
            ctx.out('');
            return;
          }

          entries.forEach(function (e) {
            const isDirectory = e.endsWith('/');
            const clean = isDirectory ? e.slice(0, -1) : e;
            const full = fs.joinPath(dirPath, clean);
            const meta = isDirectory ? null : fs.getFileMeta(full);
            const ts = formatDirTimestamp(meta ? meta.mtime : null);
            if (isDirectory) {
              totalDirs += 1;
              ctx.out(ts + '    <DIR>          ' + clean, 'term-entry-dir');
            } else {
              totalFiles += 1;
              const sz = meta && typeof meta.size === 'number' ? meta.size : 0;
              totalBytes += sz;
              ctx.out(ts + '    ' + String(sz).padStart(14, ' ') + ' ' + clean, classifyEntryClass(clean, false));
            }
          });
          ctx.out('');
        }

        const dirsToVisit = [baseDir];
        if (recursive) {
          const prefix = baseDir === '/' ? '/' : baseDir + '/';
          fs.getAllDirs().forEach(function (d) {
            if (d !== baseDir && (baseDir === '/' || d.indexOf(prefix) === 0)) {
              dirsToVisit.push(d);
            }
          });
        }
        dirsToVisit.forEach(emitDir);

        if (!bare) {
          const stats = fs.getOverlayStats();
          ctx.out('     ' + String(totalFiles).padStart(3, ' ') + ' File(s) ' + String(totalBytes).padStart(14, ' ') + ' bytes');
          ctx.out('     ' + String(totalDirs).padStart(3, ' ') + ' Dir(s)  ' + String(stats.freeBytes).padStart(14, ' ') + ' bytes free');
        }
      }
    });

    register({
      name: 'comp',
      group: 'files',
      summary: 'Compares the contents of two files byte-by-byte.',
      usage: 'comp <file1> <file2>',
      run: async function (args, ctx) {
        if (args.length < 2) {
          ctx.err('usage: comp <file1> <file2>');
          setErrorLevel(1);
          return;
        }
        const p1 = fs.resolvePath(args[0], state.cwd);
        const p2 = fs.resolvePath(args[1], state.cwd);
        if (!fs.isFile(p1) || !fs.isFile(p2)) {
          ctx.err('Can\'t find/open file.');
          setErrorLevel(1);
          return;
        }
        try {
          const a = await readTextFromPath(p1);
          const b = await readTextFromPath(p2);
          ctx.out('Comparing ' + args[0] + ' and ' + args[1] + '...');
          if (a.length !== b.length) {
            ctx.out('Files are different sizes.');
            setErrorLevel(1);
            return;
          }
          let diffs = 0;
          for (let i = 0; i < a.length; i++) {
            if (a.charCodeAt(i) !== b.charCodeAt(i)) {
              ctx.out('Compare error at OFFSET ' + i.toString(16).toUpperCase());
              ctx.out('file1 = ' + a.charCodeAt(i).toString(16).toUpperCase());
              ctx.out('file2 = ' + b.charCodeAt(i).toString(16).toUpperCase());
              diffs += 1;
              if (diffs >= 10) {
                ctx.out('10 Mismatches - ending compare');
                break;
              }
            }
          }
          if (diffs === 0) ctx.out('Files compare OK');
          else setErrorLevel(1);
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'fc',
      group: 'files',
      summary: 'Compares two files and displays the differences between them.',
      usage: 'fc [/n] [/c] [/i] <file1> <file2>',
      run: async function (args, ctx) {
        const hasCmdFlag = args.some(function (a) { return /^\/[nciblu]$/i.test(a); });
        const nonFlags = args.filter(function (a) { return !a.startsWith('/') && !a.startsWith('-'); });
        const bothFilesExist = nonFlags.length >= 2 &&
          fs.isFile(fs.resolvePath(nonFlags[0], state.cwd)) &&
          fs.isFile(fs.resolvePath(nonFlags[1], state.cwd));
        if (bash && !hasCmdFlag && !bothFilesExist) {
          await bash.handleBashFc(args, ctx);
          return;
        }
        let showNums = false;
        let ignoreCase = false;
        const files = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/n') showNums = true;
          else if (l === '/c' || l === '/i') ignoreCase = true;
          else files.push(a);
        });
        if (files.length < 2) {
          ctx.err('FC: Insufficient number of file specifications');
          setErrorLevel(1);
          return;
        }
        const p1 = fs.resolvePath(files[0], state.cwd);
        const p2 = fs.resolvePath(files[1], state.cwd);
        if (!fs.isFile(p1) || !fs.isFile(p2)) {
          ctx.err('FC: cannot open file - No such file');
          setErrorLevel(1);
          return;
        }
        try {
          const aLines = (await readTextFromPath(p1)).split(/\r?\n/);
          const bLines = (await readTextFromPath(p2)).split(/\r?\n/);
          ctx.out('Comparing files ' + files[0] + ' and ' + files[1]);
          const maxLen = Math.max(aLines.length, bLines.length);
          let diffs = 0;
          for (let i = 0; i < maxLen; i++) {
            const al = aLines[i] !== undefined ? aLines[i] : '<EOF>';
            const bl = bLines[i] !== undefined ? bLines[i] : '<EOF>';
            const eq = ignoreCase ? al.toLowerCase() === bl.toLowerCase() : al === bl;
            if (!eq) {
              diffs += 1;
              ctx.out('***** ' + files[0]);
              ctx.out((showNums ? (i + 1) + ': ' : '') + al);
              ctx.out('***** ' + files[1]);
              ctx.out((showNums ? (i + 1) + ': ' : '') + bl);
              ctx.out('*****');
            }
          }
          if (diffs === 0) ctx.out('FC: no differences encountered');
          else setErrorLevel(1);
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'sort',
      group: 'files',
      summary: 'Sorts input from a file or pipe.',
      usage: 'sort [/r] [file]',
      run: async function (args, ctx) {
        let reverse = false;
        let fileArg = null;
        args.forEach(function (a) {
          if (a.toLowerCase() === '/r') reverse = true;
          else if (!fileArg) fileArg = a;
        });
        let lines = [];
        if (fileArg) {
          const target = fs.resolvePath(fileArg, state.cwd);
          if (!fs.isFile(target)) {
            ctx.err('The system cannot find the file specified.');
            setErrorLevel(1);
            return;
          }
          try {
            lines = splitTextLines(await readTextFromPath(target));
          } catch (err) {
            ctx.err(err && err.message ? err.message : String(err));
            setErrorLevel(1);
            return;
          }
        } else if (ctx.stdin) {
          lines = ctx.stdin.slice();
        } else {
          ctx.err('usage: sort [/r] <file> (or pipe input)');
          setErrorLevel(1);
          return;
        }
        lines.sort(function (a, b) {
          return reverse ? b.localeCompare(a) : a.localeCompare(b);
        });
        lines.forEach(function (l) { ctx.out(l); });
      }
    });

    register({
      name: 'more',
      group: 'files',
      summary: 'Displays output one screen at a time.',
      usage: 'more [file] (or pipe input)',
      run: async function (args, ctx) {
        let lines = [];
        if (args[0]) {
          const target = fs.resolvePath(args[0], state.cwd);
          if (!fs.isFile(target)) {
            ctx.err('Cannot access file ' + args[0]);
            setErrorLevel(1);
            return;
          }
          try {
            lines = splitTextLines(await readTextFromPath(target));
          } catch (err) {
            ctx.err(err && err.message ? err.message : String(err));
            setErrorLevel(1);
            return;
          }
        } else if (ctx.stdin) {
          lines = ctx.stdin.slice();
        } else {
          ctx.err('usage: more <file> (or pipe input)');
          setErrorLevel(1);
          return;
        }
        await printLinesPaged(lines, ctx);
      }
    });

    register({
      name: 'print',
      group: 'files',
      summary: 'Opens browser print dialog for a text file.',
      usage: 'print <file>',
      run: async function (args, ctx) {
        if (!args[0]) {
          ctx.err('usage: print <file>');
          setErrorLevel(1);
          return;
        }
        const target = fs.resolvePath(args[0], state.cwd);
        if (!fs.isFile(target)) {
          ctx.err('Can\'t find file ' + args[0]);
          setErrorLevel(1);
          return;
        }
        try {
          const text = await readTextFromPath(target);
          if (printTextFn(target, text)) {
            ctx.out(target + ' is currently being printed');
          } else {
            ctx.out('Print dialog unavailable in this environment.', 'is-warn');
          }
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'attrib',
      group: 'files',
      summary: 'Displays or changes file attributes (A, R, H).',
      usage: 'attrib [+r|-r|+h|-h|+a|-a] [file]',
      run: function (args, ctx) {
        const changes = [];
        let targetArg = null;
        args.forEach(function (a) {
          if (/^[+-][rha]$/i.test(a)) changes.push(a);
          else if (!targetArg) targetArg = a;
        });
        if (changes.length > 0) {
          if (!targetArg) {
            ctx.err('Parameter format not correct');
            setErrorLevel(1);
            return;
          }
          const targets = fs.hasWildcard(targetArg)
            ? fs.expandWildcard(targetArg, state.cwd, { filesOnly: true, showHidden: true })
            : [fs.resolvePath(targetArg, state.cwd)];
          if (targets.length === 0) {
            ctx.err('File not found - ' + targetArg);
            setErrorLevel(1);
            return;
          }
          targets.forEach(function (t) {
            const res = fs.setAttrib(t, changes);
            if (!res.ok) {
              ctx.err(res.error + ' - ' + t);
              setErrorLevel(1);
            }
          });
          return;
        }
        const files = targetArg
          ? collectTargetFiles(targetArg, false, true)
          : fs.getDirEntries(state.cwd, true).filter(function (e) { return !e.endsWith('/'); }).map(function (e) { return fs.joinPath(state.cwd, e); });
        if (files.length === 0) {
          ctx.err('File not found');
          setErrorLevel(1);
          return;
        }
        files.forEach(function (f) {
          const meta = fs.getFileMeta(f);
          const attrs = meta ? meta.attrs : '';
          const colA = attrs.indexOf('A') !== -1 ? 'A' : ' ';
          const colH = attrs.indexOf('H') !== -1 ? 'H' : ' ';
          const colR = attrs.indexOf('R') !== -1 ? 'R' : ' ';
          ctx.out(colA + '  ' + colH + '  ' + colR + '       ' + toWinPath(f));
        });
      }
    });

    register({
      name: 'assoc',
      group: 'files',
      summary: 'Displays or modifies file extension associations.',
      usage: 'assoc [.ext[=[fileType]]]',
      run: function (args, ctx) {
        const raw = String(ctx.rawArgs || '').trim();
        if (!raw) {
          Array.from(assocState.assoc.keys()).sort().forEach(function (ext) {
            ctx.out(ext + '=' + assocState.assoc.get(ext));
          });
          return;
        }
        const eq = raw.indexOf('=');
        if (eq === -1) {
          const ext = raw.toLowerCase();
          if (!assocState.assoc.has(ext)) {
            ctx.err('File association not found for extension ' + ext);
            setErrorLevel(1);
            return;
          }
          ctx.out(ext + '=' + assocState.assoc.get(ext));
          return;
        }
        const ext = raw.slice(0, eq).trim().toLowerCase();
        const ftype = raw.slice(eq + 1).trim();
        if (!ftype) assocState.assoc.delete(ext);
        else {
          assocState.assoc.set(ext, ftype);
          ctx.out(ext + '=' + ftype);
        }
      }
    });

    register({
      name: 'ftype',
      group: 'files',
      summary: 'Displays or modifies file types used in extension associations.',
      usage: 'ftype [fileType[=[openCommandString]]]',
      run: function (args, ctx) {
        const raw = String(ctx.rawArgs || '').trim();
        if (!raw) {
          Array.from(assocState.ftype.keys()).sort().forEach(function (ft) {
            ctx.out(ft + '=' + assocState.ftype.get(ft));
          });
          return;
        }
        const eq = raw.indexOf('=');
        if (eq === -1) {
          if (!assocState.ftype.has(raw)) {
            ctx.err('File type \'' + raw + '\' not found or no open command associated with it.');
            setErrorLevel(1);
            return;
          }
          ctx.out(raw + '=' + assocState.ftype.get(raw));
          return;
        }
        const ft = raw.slice(0, eq).trim();
        const cmd = raw.slice(eq + 1).trim();
        if (!cmd) assocState.ftype.delete(ft);
        else {
          assocState.ftype.set(ft, cmd);
          ctx.out(ft + '=' + cmd);
        }
      }
    });

    register({
      name: 'compact',
      group: 'files',
      summary: 'Displays compression status of files (read-only virtual FS).',
      usage: 'compact [file]',
      run: function (args, ctx) {
        const files = args[0]
          ? collectTargetFiles(args[0], false, false)
          : fs.getDirEntries(state.cwd, false).filter(function (e) { return !e.endsWith('/'); }).map(function (e) { return fs.joinPath(state.cwd, e); });
        ctx.out(' Listing ' + toWinPath(state.cwd));
        ctx.out(' New files added to this directory will not be compressed.');
        let total = 0;
        files.forEach(function (f) {
          const meta = fs.getFileMeta(f);
          const sz = meta && typeof meta.size === 'number' ? meta.size : 0;
          total += sz;
          ctx.out(String(sz).padStart(9, ' ') + ' : ' + String(sz).padStart(9, ' ') + ' = 1.0 to 1   ' + fs.baseNameOf(f));
        });
        ctx.out('');
        ctx.out('Of ' + files.length + ' files within 1 directories');
        ctx.out('0 are compressed and ' + files.length + ' are not compressed.');
        ctx.out(total + ' total bytes of data are stored in ' + total + ' bytes.');
      }
    });

    register({
      name: 'chkdsk',
      group: 'files',
      summary: 'Checks the virtual file system and displays a status report.',
      usage: 'chkdsk [drive:]',
      run: function (_args, ctx) {
        const allDirs = fs.getAllDirs();
        const allFiles = fs.getAllFiles();
        let totalBytes = 0;
        allFiles.forEach(function (p) {
          const m = fs.getFileMeta(p);
          if (m && typeof m.size === 'number') totalBytes += m.size;
        });
        const stats = fs.getOverlayStats();
        ctx.out('The type of the file system is VIRTUAL-FS.');
        ctx.out('Volume label is ' + fs.getVolumeLabel() + '.');
        ctx.out('');
        ctx.out('Windows has scanned the file system and found no problems.');
        ctx.out('No further action is required.');
        ctx.out('');
        ctx.out('  ' + String(stats.maxBytes).padStart(10, ' ') + ' bytes virtual overlay capacity.');
        ctx.out('  ' + String(stats.usedBytes).padStart(10, ' ') + ' bytes used in ' + stats.fileCount + ' overlay file(s).');
        ctx.out('  ' + String(stats.freeBytes).padStart(10, ' ') + ' bytes available in overlay.');
        ctx.out('  ' + String(allFiles.length).padStart(10, ' ') + ' total files in ' + allDirs.length + ' directories (' + totalBytes + ' indexed bytes).');
      }
    });

    register({
      name: 'fsutil',
      group: 'files',
      summary: 'Performs file system queries (supports: fsutil volume diskfree c:).',
      usage: 'fsutil volume diskfree c:',
      run: function (args, ctx) {
        if (args.length >= 2 && args[0].toLowerCase() === 'volume' && args[1].toLowerCase() === 'diskfree') {
          const stats = fs.getOverlayStats();
          ctx.out('Total # of free bytes        : ' + stats.freeBytes);
          ctx.out('Total # of bytes             : ' + stats.maxBytes);
          ctx.out('Total # of avail free bytes  : ' + stats.freeBytes);
          return;
        }
        ctx.err('Error: Invalid parameter.');
        setErrorLevel(1);
      }
    });

    // --- Phase 3: Writable overlay commands ---
    register({
      name: 'md',
      aliases: ['mkdir'],
      group: 'files',
      summary: 'Creates a directory in the persistent virtual overlay.',
      usage: 'md <path>',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        args.forEach(function (a) {
          const abs = fs.resolvePathNoFollow(a, state.cwd);
          const res = fs.mkdir(abs);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
          }
        });
      }
    });

    register({
      name: 'rd',
      aliases: ['rmdir'],
      group: 'files',
      summary: 'Removes a directory from the virtual overlay.',
      usage: 'rd [/s] [/q] <path>',
      run: function (args, ctx) {
        let recursive = false;
        const paths = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/s') recursive = true;
          else if (l === '/q') { /* quiet */ }
          else paths.push(a);
        });
        if (paths.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        paths.forEach(function (p) {
          const abs = fs.resolvePathNoFollow(p, state.cwd);
          const res = fs.rmdir(abs, recursive);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
          }
        });
      }
    });

    register({
      name: 'copy',
      group: 'files',
      summary: 'Copies one or more files into the persistent virtual overlay.',
      usage: 'copy <source> [destination] | copy con <file> | copy a+b dest',
      run: async function (args, ctx) {
        const cleanArgs = args.filter(function (a) { return !/^\/[yvbn]$/i.test(a); });
        if (cleanArgs.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        // copy con <file>
        if (cleanArgs[0].toLowerCase() === 'con' && cleanArgs[1]) {
          const dst = fs.resolvePath(cleanArgs[1], state.cwd);
          let content = '';
          if (ctx.stdin) {
            content = ctx.stdin.join('\n') + (ctx.stdin.length ? '\n' : '');
          } else {
            ctx.out('Enter text lines. Type ^Z or .eof on a line by itself to save.');
            const lines = [];
            while (!state.aborted) {
              const line = await promptInteractiveFn('', { lineMode: true });
              if (state.aborted) {
                ctx.err('^C');
                setErrorLevel(1);
                return;
              }
              if (line === null || line === '^Z' || line === '\x1a' || line.toLowerCase() === '.eof') break;
              lines.push(line);
            }
            content = lines.join('\n') + (lines.length ? '\n' : '');
          }
          const res = fs.writeFile(dst, content, false);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
            return;
          }
          ctx.out('        1 file(s) copied.');
          return;
        }

        const srcRaw = cleanArgs[0];
        const dstRaw = cleanArgs[1];

        // Concatenation: copy a+b dest
        if (srcRaw.indexOf('+') !== -1 && dstRaw) {
          const parts = srcRaw.split('+').filter(Boolean);
          let combined = '';
          for (let i = 0; i < parts.length; i++) {
            const p = fs.resolvePath(parts[i], state.cwd);
            if (!fs.isFile(p)) {
              ctx.err('The system cannot find the file specified: ' + parts[i]);
              setErrorLevel(1);
              return;
            }
            combined += await readTextFromPath(p);
          }
          const dst = fs.resolvePath(dstRaw, state.cwd);
          const res = fs.writeFile(dst, combined, false);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
            return;
          }
          ctx.out('        1 file(s) copied.');
          return;
        }

        // Wildcard copy
        if (fs.hasWildcard(srcRaw)) {
          const sources = fs.expandWildcard(srcRaw, state.cwd, { filesOnly: true, showHidden: false });
          if (sources.length === 0) {
            ctx.err('The system cannot find the file specified.');
            setErrorLevel(1);
            return;
          }
          const dstDir = dstRaw ? fs.resolvePath(dstRaw, state.cwd) : state.cwd;
          if (!fs.isDir(dstDir)) {
            ctx.err('The system cannot find the path specified.');
            setErrorLevel(1);
            return;
          }
          let copied = 0;
          for (let i = 0; i < sources.length; i++) {
            const s = sources[i];
            const text = await readTextFromPath(s);
            const res = fs.copyFile(s, fs.joinPath(dstDir, fs.baseNameOf(s)), text);
            if (!res.ok) {
              ctx.err(res.error);
              setErrorLevel(1);
            } else copied += 1;
          }
          ctx.out('        ' + copied + ' file(s) copied.');
          return;
        }

        const src = fs.resolvePath(srcRaw, state.cwd);
        if (!fs.isFile(src)) {
          ctx.err('The system cannot find the file specified.');
          setErrorLevel(1);
          return;
        }
        let dst = dstRaw ? fs.resolvePath(dstRaw, state.cwd) : fs.joinPath(state.cwd, fs.baseNameOf(src));
        if (fs.isDir(dst)) {
          dst = fs.joinPath(dst, fs.baseNameOf(src));
        }
        try {
          const content = await readTextFromPath(src);
          const res = fs.copyFile(src, dst, content);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
            return;
          }
          ctx.out('        1 file(s) copied.');
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    async function copyRecursive(srcRaw, dstRaw, includeEmpty, ctx) {
      const src = fs.resolvePath(srcRaw, state.cwd);
      const dst = fs.resolvePath(dstRaw, state.cwd);
      let filesCopied = 0;
      let dirsCreated = 0;
      let bytesCopied = 0;
      let failed = 0;

      if (fs.isFile(src)) {
        const finalDst = fs.isDir(dst) ? fs.joinPath(dst, fs.baseNameOf(src)) : dst;
        const text = await readTextFromPath(src);
        const res = fs.copyFile(src, finalDst, text, { createParents: true });
        if (res.ok) { filesCopied = 1; bytesCopied = res.size || 0; }
        else { failed = 1; ctx.err(res.error); }
        return { filesCopied: filesCopied, dirsCreated: dirsCreated, bytesCopied: bytesCopied, failed: failed };
      }
      if (!fs.isDir(src)) {
        ctx.err('File not found - ' + srcRaw);
        return { filesCopied: 0, dirsCreated: 0, bytesCopied: 0, failed: 1 };
      }

      if (!fs.isDir(dst)) {
        const mk = fs.mkdir(dst);
        if (mk.ok) dirsCreated += 1;
      }

      const prefix = src === '/' ? '/' : src + '/';
      if (includeEmpty) {
        fs.getAllDirs().forEach(function (d) {
          if (d.indexOf(prefix) === 0) {
            const rel = d.slice(prefix.length);
            const targetDir = fs.joinPath(dst, rel);
            if (!fs.isDir(targetDir)) {
              const mk = fs.mkdir(targetDir);
              if (mk.ok) dirsCreated += 1;
            }
          }
        });
      }

      const allFiles = fs.getAllFiles().filter(function (f) { return f.indexOf(prefix) === 0; });
      for (let i = 0; i < allFiles.length; i++) {
        const f = allFiles[i];
        const rel = f.slice(prefix.length);
        const targetFile = fs.joinPath(dst, rel);
        try {
          const text = await readTextFromPath(f);
          const res = fs.copyFile(f, targetFile, text, { createParents: true });
          if (res.ok) {
            filesCopied += 1;
            bytesCopied += res.size || 0;
          } else {
            failed += 1;
            ctx.err(res.error + ' - ' + targetFile);
          }
        } catch (err) {
          failed += 1;
          ctx.err((err && err.message ? err.message : String(err)) + ' - ' + f);
        }
      }
      return { filesCopied: filesCopied, dirsCreated: dirsCreated, bytesCopied: bytesCopied, failed: failed };
    }

    register({
      name: 'xcopy',
      group: 'files',
      summary: 'Copies files and directory trees into the virtual overlay.',
      usage: 'xcopy [/s] [/e] [/y] <source> <destination>',
      run: async function (args, ctx) {
        let includeEmpty = false;
        const pos = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/e') includeEmpty = true;
          else if (l === '/s' || l === '/y' || l === '/q') { /* accepted */ }
          else pos.push(a);
        });
        if (pos.length < 2) {
          ctx.err('Invalid number of parameters');
          setErrorLevel(1);
          return;
        }
        const res = await copyRecursive(pos[0], pos[1], includeEmpty, ctx);
        ctx.out(res.filesCopied + ' File(s) copied');
        if (res.failed > 0) setErrorLevel(1);
      }
    });

    register({
      name: 'robocopy',
      group: 'files',
      summary: 'Robust File Copy for the virtual overlay.',
      usage: 'robocopy <source> <destination> [/s] [/e]',
      run: async function (args, ctx) {
        let includeEmpty = false;
        const pos = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/e') includeEmpty = true;
          else if (l.startsWith('/')) { /* ignore flags */ }
          else pos.push(a);
        });
        if (pos.length < 2) {
          ctx.err('ERROR : Invalid Parameter');
          setErrorLevel(1);
          return;
        }
        ctx.out('-------------------------------------------------------------------------------');
        ctx.out('   ROBOCOPY     ::     carn.si Virtual File Copy');
        ctx.out('-------------------------------------------------------------------------------');
        const res = await copyRecursive(pos[0], pos[1], includeEmpty, ctx);
        ctx.out('               Total    Copied   Skipped    FAILED');
        ctx.out('    Dirs : ' + String(res.dirsCreated).padStart(9, ' ') + String(res.dirsCreated).padStart(10, ' ') + '         0         0');
        ctx.out('   Files : ' + String(res.filesCopied + res.failed).padStart(9, ' ') + String(res.filesCopied).padStart(10, ' ') + '         0' + String(res.failed).padStart(10, ' '));
        ctx.out('   Bytes : ' + String(res.bytesCopied).padStart(9, ' ') + String(res.bytesCopied).padStart(10, ' ') + '         0         0');
        setErrorLevel(res.failed > 0 ? 1 : 0);
      }
    });

    register({
      name: 'del',
      aliases: ['erase'],
      group: 'files',
      summary: 'Deletes one or more overlay files (repo files are protected).',
      usage: 'del [/f] [/q] [/s] <file>',
      run: function (args, ctx) {
        let force = false;
        let recursive = false;
        const paths = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/f') force = true;
          else if (l === '/s') recursive = true;
          else if (l === '/q') { /* quiet */ }
          else paths.push(a);
        });
        if (paths.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        paths.forEach(function (p) {
          const targets = fs.hasWildcard(p) || recursive
            ? collectTargetFiles(p, recursive, true)
            : [fs.resolvePathNoFollow(p, state.cwd)];
          if (targets.length === 0) {
            ctx.err('Could Not Find ' + p);
            setErrorLevel(1);
            return;
          }
          targets.forEach(function (t) {
            const res = fs.deleteFile(t, force);
            if (!res.ok) {
              ctx.err(res.error);
              setErrorLevel(1);
            }
          });
        });
      }
    });

    register({
      name: 'ren',
      aliases: ['rename'],
      group: 'files',
      summary: 'Renames an overlay file or directory.',
      usage: 'ren <old> <newname>',
      run: function (args, ctx) {
        if (args.length < 2) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        const src = fs.resolvePathNoFollow(args[0], state.cwd);
        const res = fs.renameEntry(src, args[1]);
        if (!res.ok) {
          ctx.err(res.error);
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'move',
      group: 'files',
      summary: 'Moves an overlay file or directory.',
      usage: 'move [/y] <source> <destination>',
      run: function (args, ctx) {
        const pos = args.filter(function (a) { return a.toLowerCase() !== '/y'; });
        if (pos.length < 2) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        const src = fs.resolvePathNoFollow(pos[0], state.cwd);
        let dst = fs.resolvePathNoFollow(pos[1], state.cwd);
        if (fs.isDir(dst) && fs.isOverlayFile(src)) {
          dst = fs.joinPath(dst, fs.baseNameOf(src));
        }
        const res = fs.moveEntry(src, dst);
        if (!res.ok) {
          ctx.err(res.error);
          setErrorLevel(1);
          return;
        }
        ctx.out('        1 file(s) moved.');
      }
    });

    register({
      name: 'replace',
      group: 'files',
      summary: 'Replaces overlay files with a source file.',
      usage: 'replace <source> <destDir>',
      run: async function (args, ctx) {
        if (args.length < 2) {
          ctx.err('Invalid number of parameters');
          setErrorLevel(1);
          return;
        }
        const src = fs.resolvePath(args[0], state.cwd);
        const dstDir = fs.resolvePath(args[1], state.cwd);
        if (!fs.isFile(src) || !fs.isDir(dstDir)) {
          ctx.err('Path not found');
          setErrorLevel(1);
          return;
        }
        const dstFile = fs.joinPath(dstDir, fs.baseNameOf(src));
        if (!fs.isFile(dstFile)) {
          ctx.out('No files replaced');
          return;
        }
        try {
          const text = await readTextFromPath(src);
          const res = fs.copyFile(src, dstFile, text);
          if (!res.ok) {
            ctx.err(res.error);
            setErrorLevel(1);
            return;
          }
          ctx.out('Replacing ' + toWinPath(dstFile));
          ctx.out('1 file(s) replaced');
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'mklink',
      group: 'files',
      summary: 'Creates a symbolic link, hard link, or directory junction in the overlay.',
      usage: 'mklink [/d | /h | /j] <link> <target>',
      run: function (args, ctx) {
        let type = 'file';
        const pos = [];
        args.forEach(function (a) {
          const l = a.toLowerCase();
          if (l === '/d') type = 'dir';
          else if (l === '/h') type = 'hard';
          else if (l === '/j') type = 'junction';
          else pos.push(a);
        });
        if (pos.length < 2) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        const linkPath = fs.resolvePathNoFollow(pos[0], state.cwd);
        const targetPath = fs.resolvePath(pos[1], state.cwd);
        const res = fs.mklink(linkPath, targetPath, type);
        if (!res.ok) {
          ctx.err(res.error);
          setErrorLevel(1);
          return;
        }
        ctx.out('symbolic link created for ' + toWinPath(linkPath) + ' <<===>> ' + toWinPath(targetPath));
      }
    });

    register({
      name: 'pushd',
      group: 'files',
      summary: 'Stores the current directory and changes to the specified directory.',
      usage: 'pushd [path]',
      run: function (args, ctx) {
        if (!args[0]) {
          ctx.out(state.cwd);
          return;
        }
        const next = fs.resolvePath(args[0], state.cwd);
        if (!fs.isDir(next)) {
          ctx.err('The system cannot find the path specified.');
          setErrorLevel(1);
          return;
        }
        state.dirStack.push(state.cwd);
        state.cwd = next;
        updatePromptFn();
      }
    });

    register({
      name: 'popd',
      group: 'files',
      summary: 'Changes to the directory stored by the PUSHD command.',
      usage: 'popd',
      run: function () {
        if (state.dirStack.length === 0) return;
        state.cwd = state.dirStack.pop();
        updatePromptFn();
      }
    });

    register({
      name: 'subst',
      group: 'files',
      summary: 'Associates a path with a virtual drive letter.',
      usage: 'subst [drive1: [path]] | subst drive1: /d',
      run: function (args, ctx) {
        if (args.length === 0) {
          fs.getSubstDrives().forEach(function (target, drive) {
            ctx.out(drive + ':\\: => ' + toWinPath(target));
          });
          return;
        }
        if (args.length >= 2 && args[1].toLowerCase() === '/d') {
          const res = fs.deleteSubst(args[0]);
          if (!res.ok) { ctx.err(res.error); setErrorLevel(1); }
          return;
        }
        if (args.length >= 2) {
          const abs = fs.resolvePath(args[1], state.cwd);
          const res = fs.setSubst(args[0], abs);
          if (!res.ok) { ctx.err(res.error); setErrorLevel(1); }
          return;
        }
        ctx.err('Invalid parameter - ' + args[0]);
        setErrorLevel(1);
      }
    });

    register({
      name: 'doskey',
      group: 'core',
      summary: 'Creates macros and recalls command history.',
      usage: 'doskey [name=command] | /history | /macros | /reinstall',
      run: function (args, ctx) {
        const raw = String(ctx.rawArgs || '').trim();
        if (!raw) {
          ctx.err('usage: doskey name=command | /history | /macros | /reinstall');
          setErrorLevel(1);
          return;
        }
        const lower = raw.toLowerCase();
        if (lower === '/history') {
          state.cmdHistory.forEach(function (h) { ctx.out(h); });
          return;
        }
        if (lower === '/macros') {
          state.doskeyMacros.forEach(function (val, key) {
            ctx.out(key + '=' + val);
          });
          return;
        }
        if (lower === '/reinstall') {
          state.doskeyMacros.clear();
          state.cmdHistory.length = 0;
          return;
        }
        const eq = raw.indexOf('=');
        if (eq > 0) {
          const name = raw.slice(0, eq).trim().toLowerCase();
          const body = raw.slice(eq + 1).trim();
          if (!body) state.doskeyMacros.delete(name);
          else state.doskeyMacros.set(name, body);
          return;
        }
        ctx.err('Invalid parameter - ' + raw);
        setErrorLevel(1);
      }
    });

    // --- Phase 4: Batch & control flow ---
    register({
      name: 'if',
      group: 'batch',
      summary: 'Performs conditional processing in batch programs or interactively.',
      usage: 'if [not] [/i] (exist file | defined var | errorlevel N | a==b | a EQU b) cmd [else cmd]',
      run: function (args, ctx) {
        return Batch.evalIfCommand(ctx.rawArgs, runtimeApi, ctx);
      }
    });

    register({
      name: 'for',
      group: 'batch',
      summary: 'Runs a specified command for each item in a set.',
      usage: 'for [/l|/d|/r|/f "opts"] %i in (set) do command',
      run: function (args, ctx) {
        return Batch.evalForCommand(ctx.rawArgs, runtimeApi, ctx);
      }
    });

    register({
      name: 'goto',
      group: 'batch',
      summary: 'Directs batch execution to a labeled line.',
      usage: 'goto <label | :EOF>',
      run: function (args, ctx) {
        if (!ctx.batchState) {
          ctx.err('The system cannot find the batch label specified.');
          setErrorLevel(1);
          return;
        }
        if (!args[0]) {
          ctx.err('No batch label specified to GOTO command.');
          setErrorLevel(1);
          return;
        }
        ctx.batchState.gotoLabel(args[0]);
      }
    });

    register({
      name: 'call',
      group: 'batch',
      summary: 'Calls one batch program or subroutine label from another.',
      usage: 'call <:label | script.bat> [args]',
      run: async function (args, ctx) {
        if (!args[0]) {
          ctx.err('usage: call <:label | script.bat> [args]');
          setErrorLevel(1);
          return;
        }
        if (args[0].startsWith(':')) {
          if (!ctx.batchState) {
            ctx.err('The system cannot find the batch label specified.');
            setErrorLevel(1);
            return;
          }
          ctx.batchState.callLabel(args[0], args.slice(1));
          return;
        }
        const scriptPath = findExecutableInPath(args[0]);
        if (!scriptPath) {
          ctx.err('The system cannot find the file specified: ' + args[0]);
          setErrorLevel(1);
          return;
        }
        try {
          const text = await readTextFromPath(scriptPath);
          await Batch.runBatchScript(text.split(/\r?\n/), [scriptPath].concat(args.slice(1)), runtimeApi, ctx);
        } catch (err) {
          ctx.err(err && err.message ? err.message : String(err));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'shift',
      group: 'batch',
      summary: 'Changes the position of replaceable parameters in a batch file.',
      usage: 'shift [/n]',
      run: function (args, ctx) {
        if (ctx.bashFrame && !(args[0] && /^\/[0-8]$/.test(args[0]))) {
          const n = args[0] !== undefined ? parseInt(args[0], 10) : 1;
          const avail = Math.max(0, ctx.bashFrame.args.length - 1);
          if (Number.isNaN(n) || n < 0 || n > avail) {
            ctx.err('shift: ' + (args[0] || '1') + ': shift count out of range');
            setErrorLevel(1);
            return;
          }
          ctx.bashFrame.args.splice(1, n);
          return;
        }
        if (!ctx.batchState) return;
        let idx = 0;
        if (args[0] && /^\/[0-8]$/.test(args[0])) {
          idx = parseInt(args[0].slice(1), 10);
        }
        ctx.batchState.shift(idx);
      }
    });

    register({
      name: 'setlocal',
      group: 'batch',
      summary: 'Begins localization of environment changes in a batch file.',
      usage: 'setlocal',
      run: function (_args, ctx) {
        if (ctx.batchState) ctx.batchState.pushLocal();
      }
    });

    register({
      name: 'endlocal',
      group: 'batch',
      summary: 'Ends localization of environment changes in a batch file.',
      usage: 'endlocal',
      run: function (_args, ctx) {
        if (ctx.batchState) ctx.batchState.popLocal();
      }
    });

    // --- Phase 5: Desktop process commands & Tier C stubs ---
    register({
      name: 'tasklist',
      group: 'admin',
      summary: 'Displays a list of currently open desktop windows/processes.',
      usage: 'tasklist',
      run: async function (_args, ctx) {
        const res = await requestParentActionFn({ action: 'task-cmd', subcmd: 'list', args: [] });
        (Array.isArray(res.lines) ? res.lines : []).forEach(function (l) {
          ctx.out(l, res.ok ? '' : 'is-err');
        });
        setErrorLevel(res.ok ? 0 : 1);
      }
    });

    register({
      name: 'taskkill',
      group: 'admin',
      summary: 'Terminates an open desktop window by PID or image name.',
      usage: 'taskkill [/pid <id> | /im <name>] [/f]',
      run: async function (args, ctx) {
        if (args.length === 0) {
          ctx.err('ERROR: Invalid syntax. Specify /pid <id> or /im <name>.');
          setErrorLevel(1);
          return;
        }
        const res = await requestParentActionFn({ action: 'task-cmd', subcmd: 'kill', args: args });
        (Array.isArray(res.lines) ? res.lines : []).forEach(function (l) {
          ctx.out(l, res.ok ? '' : 'is-err');
        });
        setErrorLevel(res.ok ? 0 : 1);
      }
    });

    register({
      name: 'openfiles',
      group: 'admin',
      summary: 'Lists currently open Code Viewer and Preview windows.',
      usage: 'openfiles [/query]',
      run: async function (args, ctx) {
        const res = await requestParentActionFn({ action: 'task-cmd', subcmd: 'openfiles', args: args });
        (Array.isArray(res.lines) ? res.lines : []).forEach(function (l) {
          ctx.out(l, res.ok ? '' : 'is-err');
        });
        setErrorLevel(res.ok ? 0 : 1);
      }
    });

    register({
      name: 'wmic',
      group: 'admin',
      summary: 'Displays read-only virtual system info (os, cpu, logicaldisk, process).',
      usage: 'wmic <os get caption,version | cpu get name | logicaldisk get name | process list brief>',
      run: async function (args, ctx) {
        const alias = (args[0] || '').toLowerCase();
        if (!alias) {
          ctx.out('Available aliases: os, cpu, logicaldisk, process');
          ctx.out('Usage: wmic <os get caption,version | cpu get name | logicaldisk get name | process list brief>');
          return;
        }
        if (alias === 'os') {
          ctx.out('Caption                          Version');
          ctx.out('carn.si Shell (Browser Sandbox)  1.0');
          return;
        }
        if (alias === 'cpu') {
          const info = getSystemInfoFn();
          ctx.out('Name                               NumberOfLogicalProcessors');
          ctx.out('Web Runtime Virtual CPU            ' + info.cores);
          return;
        }
        if (alias === 'logicaldisk') {
          const stats = fs.getOverlayStats();
          ctx.out('Name  FreeSpace  Size');
          ctx.out('C:    ' + padRight(stats.freeBytes, 11) + stats.maxBytes);
          return;
        }
        if (alias === 'process') {
          return registry.tasklist.run([], ctx);
        }
        ctx.err((args[0] || '') + ' - Alias not found.');
        setErrorLevel(1);
      }
    });

    register({
      name: 'driverquery',
      group: 'admin',
      summary: 'Displays list of virtual browser device drivers.',
      usage: 'driverquery',
      run: function (_args, ctx) {
        ctx.out('Module Name  Display Name           Driver Type   Status');
        ctx.out('===========  =====================  ============  =======');
        ctx.out('display      Browser Viewport       Virtual       Running');
        ctx.out('audio        Web Audio API          Virtual       Running');
        ctx.out('keyboard     DOM Input Events       Virtual       Running');
        ctx.out('storage      Web Storage Overlay    Virtual       Running');
        ctx.out('network      Fetch API / GitHub     Virtual       Running');
      }
    });

    register({
      name: 'sc',
      group: 'admin',
      summary: 'Communicates with simulated desktop services (read-only).',
      usage: 'sc query',
      run: function (args, ctx) {
        const verb = (args[0] || 'query').toLowerCase();
        if (verb === 'query' || verb === 'queryex') {
          const services = [
            ['Shell', 'carn.si Shell Host'],
            ['AppManager', 'carn.si App Manager'],
            ['Auth', 'carn.si Client Auth'],
            ['StyleManager', 'carn.si Desktop Themes'],
            ['VMHost', 'carn.si Linux VM Runtime']
          ];
          services.forEach(function (s) {
            ctx.out('SERVICE_NAME: ' + s[0]);
            ctx.out('DISPLAY_NAME: ' + s[1]);
            ctx.out('        STATE              : 4  RUNNING');
            ctx.out('');
          });
          return;
        }
        ctx.err('Access is denied. carn.si Shell cannot modify services.');
        setErrorLevel(1);
      }
    });

    register({
      name: 'schtasks',
      group: 'admin',
      summary: 'Displays scheduled tasks (read-only sandbox).',
      usage: 'schtasks /query',
      run: function (args, ctx) {
        const verb = (args[0] || '/query').toLowerCase();
        if (verb === '/query') {
          ctx.out('INFO: There are no scheduled tasks presently available at your access level.');
          return;
        }
        ctx.err('Access is denied. carn.si Shell cannot modify scheduled tasks.');
        setErrorLevel(1);
      }
    });

    function handleAclCommand(args, ctx) {
      if (!args[0]) {
        ctx.err('Invalid parameter - specify a file path.');
        setErrorLevel(1);
        return;
      }
      if (args.some(function (a) { return /^\/(grant|deny|remove|inheritance|e|p|g|r|d)$/i.test(a); })) {
        ctx.err('Access is denied. carn.si Shell cannot modify file permissions.');
        setErrorLevel(1);
        return;
      }
      const target = fs.resolvePath(args[0], state.cwd);
      if (!fs.isFile(target) && !fs.isDir(target)) {
        ctx.err(args[0] + ': The system cannot find the file specified.');
        setErrorLevel(1);
        return;
      }
      if (fs.isRepoFile(target) || fs.isRepoDir(target)) {
        ctx.out(toWinPath(target) + ' Everyone:(R)');
      } else {
        ctx.out(toWinPath(target) + ' ' + state.user + ':(F)');
      }
      ctx.out('Successfully processed 1 files; Failed processing 0 files');
    }

    register({
      name: 'icacls',
      group: 'admin',
      summary: 'Displays simulated file ACLs (read-only).',
      usage: 'icacls <file>',
      run: handleAclCommand
    });
    register({
      name: 'cacls',
      group: 'admin',
      summary: 'Displays simulated file ACLs (read-only).',
      usage: 'cacls <file>',
      run: handleAclCommand
    });

    register({
      name: 'gpresult',
      group: 'admin',
      summary: 'Displays Resultant Set of Policy information.',
      usage: 'gpresult',
      run: function (_args, ctx) {
        ctx.out('INFO: The user "' + state.user + '" does not have Group Policy data.');
      }
    });

    register({
      name: 'chkntfs',
      group: 'admin',
      summary: 'Displays the checking of the virtual disk at boot time.',
      usage: 'chkntfs [drive:]',
      run: function (_args, ctx) {
        ctx.out('The type of the file system is NTFS (virtual).');
        ctx.out('C: is not dirty.');
      }
    });

    stubRefusal('bcdedit', 'admin', 'Boot configuration editor (blocked in browser sandbox).', 'bcdedit', 'boot configuration');
    stubRefusal('convert', 'admin', 'Converts FAT volumes to NTFS (blocked in browser sandbox).', 'convert <drive:> /fs:ntfs', 'disk filesystems');
    stubRefusal('diskpart', 'admin', 'Disk partition utility (blocked in browser sandbox).', 'diskpart', 'disk partitions');
    stubRefusal('format', 'admin', 'Formats a disk volume (blocked in browser sandbox).', 'format <drive:>', 'disk volumes');
    stubRefusal('recover', 'admin', 'Recovers readable info from a bad disk (blocked in browser sandbox).', 'recover <file>', 'physical disk sectors');

    // ------------------------------------------------------------------
    // Pipeline / Redirection / Execution engine
    // ------------------------------------------------------------------
    async function executeStage(stage, stdinLines, opts) {
      const baseOut = opts.out || function (line, cls) { printLineFn(line, cls); };
      const baseErr = opts.err || function (line) { printLineFn(line, 'is-err'); };
      const redir = stage.redirections || {};

      // Expand variables unless already expanded (e.g. inside FOR loop iteration)
      let stageText = stage.text;
      if (!opts.alreadyExpanded) {
        stageText = Parser.expandVars(stageText, env, {
          dynamicVars: getDynamicVars(),
          batchMode: Boolean(opts.inBatch),
          batchArgs: opts.batchArgs || null,
          loopVars: opts.loopVars || null
        });
      }

      // Doskey macro expansion on first word (outside batch mode; before POSIX $* expansion)
      if (!opts.inBatch && state.doskeyMacros.size > 0) {
        const sp = stageText.search(/\s/);
        const firstWord = (sp === -1 ? stageText : stageText.slice(0, sp)).toLowerCase();
        if (state.doskeyMacros.has(firstWord)) {
          const restArgs = sp === -1 ? '' : stageText.slice(sp + 1);
          let macro = state.doskeyMacros.get(firstWord);
          macro = macro.replace(/\$\*/g, restArgs);
          const tokArgs = Parser.tokenizeCommand(restArgs);
          macro = macro.replace(/\$([1-9])/g, function (_m, n) {
            return tokArgs[Number(n) - 1] || '';
          });
          stageText = macro;
        }
      }

      const isDoskeyDef = /^doskey(\s|$)/i.test(stageText.trim());
      if (!opts.alreadyExpanded && !isDoskeyDef) {
        if (bash && bash.expandCommandSubstitutions) {
          try {
            stageText = await bash.expandCommandSubstitutions(stageText, { err: baseErr });
          } catch (err) {
            baseErr(err && err.message ? err.message : String(err));
            setErrorLevel(1);
            return [];
          }
        }
        if (bash && bash.expandPosixVars) {
          try {
            stageText = bash.expandPosixVars(stageText);
          } catch (err) {
            baseErr(err && err.message ? err.message : String(err));
            setErrorLevel(1);
            return [];
          }
        }
      }

      if (bash && bash.options.noexec) return [];
      if (bash && bash.options.xtrace) {
        baseErr('+ ' + stageText.trim());
      }

      // Bash alias expansion on first word (with cycle guard)
      if (bash && bash.shopts.expand_aliases && !opts.bypassAliases && bash.aliases.size > 0) {
        const seenAliases = new Set();
        for (let depth = 0; depth < 16; depth++) {
          const sp = stageText.search(/\s/);
          const firstWord = sp === -1 ? stageText : stageText.slice(0, sp);
          if (firstWord.startsWith('\\')) break;
          if (!bash.aliases.has(firstWord) || seenAliases.has(firstWord)) break;
          seenAliases.add(firstWord);
          const restArgs = sp === -1 ? '' : stageText.slice(sp + 1);
          stageText = bash.aliases.get(firstWord) + (restArgs ? ' ' + restArgs : '');
        }
      }

      // Handle <<< here-string and < stdin redirection
      let effectiveStdin = stdinLines;
      if (redir.herestring !== null && redir.herestring !== undefined) {
        let hs = redir.herestring;
        if (bash && bash.expandPosixVars) hs = bash.expandPosixVars(hs);
        effectiveStdin = [hs];
      } else if (redir.stdin) {
        const inPath = fs.resolvePath(redir.stdin, state.cwd);
        if (!fs.isFile(inPath)) {
          baseErr('The system cannot find the file specified.');
          setErrorLevel(1);
          return [];
        }
        try {
          effectiveStdin = splitTextLines(await readTextFromPath(inPath));
        } catch (err) {
          baseErr(err && err.message ? err.message : String(err));
          setErrorLevel(1);
          return [];
        }
      }

      // Extract command token & rawArgs
      const trimmedStage = stageText.trim();
      if (!trimmedStage) return [];

      // Comments starting with ::
      if (trimmedStage.startsWith('::')) return [];

      const wsIdx = trimmedStage.search(/\s/);
      let rawCmd = wsIdx === -1 ? trimmedStage : trimmedStage.slice(0, wsIdx);
      if (rawCmd.startsWith('\\') && rawCmd.length > 1) rawCmd = rawCmd.slice(1);
      const rawArgs = wsIdx === -1 ? '' : trimmedStage.slice(wsIdx + 1).trim();
      const cmdLower = rawCmd.toLowerCase();
      const tokens = rawArgs ? Parser.tokenizeCommand(rawArgs) : [];

      const capturing = Boolean(opts.capture || redir.stdout);
      const captured = [];
      const errTarget = redir.stderrToStdout
        ? function (line) { if (capturing) captured.push(String(line)); else baseOut(line); }
        : (redir.stderr === '/dev/null' ? function () {} : baseErr);
      const outFn = capturing ? function (line) { captured.push(String(line)); } : baseOut;

      const ctx = {
        out: outFn,
        err: errTarget,
        stdin: effectiveStdin,
        rawArgs: rawArgs,
        isPiped: Boolean(capturing || effectiveStdin),
        inBatch: Boolean(opts.inBatch),
        batchState: opts.batchState || null,
        batchArgs: opts.batchArgs || null,
        loopVars: opts.loopVars || null,
        bashFrame: opts.bashFrame || null,
        runtime: runtimeApi
      };

      const isDisabled = bash && bash.disabledBuiltins.has(cmdLower) && !opts.forceBuiltin;
      const def = !isDisabled ? registry[cmdLower] : null;
      const bashFn = bash && !opts.bypassFunctions && !opts.forceBuiltin && bash.functions.has(rawCmd)
        ? bash.functions.get(rawCmd)
        : null;

      if (bashFn) {
        setErrorLevel(0);
        await bash.runBashScript(bashFn.body, [rawCmd].concat(tokens), ctx, {
          createLocalScope: true,
          funcName: rawCmd,
          isFunction: true
        });
      } else if (def) {
        // Automatic /? help handling (except help itself and echo/rem)
        if (tokens.indexOf('/?') !== -1 && cmdLower !== 'help' && cmdLower !== '?' && cmdLower !== 'echo' && cmdLower !== 'rem' && cmdLower !== ':') {
          outFn(def.summary);
          if (def.usage) outFn('');
          if (def.usage) outFn('Usage: ' + def.usage);
          setErrorLevel(0);
        } else {
          setErrorLevel(0);
          await def.run(tokens, ctx);
        }
      } else {
        // Fallback: check hash cache, then .bat/.cmd/.sh script in cwd or PATH
        let scriptPath = null;
        if (bash && bash.commandHash.has(rawCmd)) {
          const cached = bash.commandHash.get(rawCmd);
          if (fs.isFile(cached.path)) {
            cached.hits += 1;
            scriptPath = cached.path;
          } else {
            bash.commandHash.delete(rawCmd);
          }
        }
        if (!scriptPath) {
          scriptPath = findExecutableInPath(rawCmd);
          if (scriptPath && bash) bash.commandHash.set(rawCmd, { path: scriptPath, hits: 1 });
        }
        if (scriptPath) {
          try {
            const text = await readTextFromPath(scriptPath);
            setErrorLevel(0);
            const isSh = /\.sh$/i.test(scriptPath) || /^#!\s*\/(?:usr\/)?bin\/(?:env\s+)?(?:ba)?sh\b/.test(text);
            if (isSh && bash) {
              await bash.runBashScript(text.split(/\r?\n/), [scriptPath].concat(tokens), ctx, {});
            } else {
              await Batch.runBatchScript(text.split(/\r?\n/), [scriptPath].concat(tokens), runtimeApi, ctx);
            }
          } catch (err) {
            errTarget(err && err.message ? err.message : String(err));
            setErrorLevel(1);
          }
        } else {
          errTarget(cmdLower + ': command not found (type "help" for commands)');
          setErrorLevel(1);
        }
      }

      if (redir.stdout) {
        if (redir.stdout === '/dev/null') return [];
        const outPath = fs.resolvePath(redir.stdout, state.cwd);
        if (bash && bash.options.noclobber && !redir.append && !redir.clobber && fs.isFile(outPath)) {
          errTarget('bash: ' + redir.stdout + ': cannot overwrite existing file');
          setErrorLevel(1);
          return [];
        }
        const body = captured.join('\n') + (captured.length > 0 ? '\n' : '');
        const res = fs.writeFile(outPath, body, redir.append);
        if (!res.ok) {
          errTarget(res.error);
          setErrorLevel(1);
        }
        return [];
      }

      return captured;
    }

    async function executeLine(rawLine, opts) {
      const options = opts || {};
      const lineStr = String(rawLine === undefined || rawLine === null ? '' : rawLine);
      const trimmed = lineStr.trim();

      if (!options.inBatch && !options.suppressPromptEcho) {
        state.aborted = false;
        if (trimmed) state.cmdHistory.push(trimmed);
      }
      if (!trimmed) return;

      const clauses = Parser.parseCommandLine(lineStr);
      for (let c = 0; c < clauses.length; c++) {
        if (state.aborted) break;
        const clause = clauses[c];
        if (clause.op === 'and' && state.errorLevel !== 0) continue;
        if (clause.op === 'or' && state.errorLevel === 0) continue;

        if (clause.background && bash && bash.startBackgroundJob && !options.backgroundJob) {
          const bgCmd = clause.stages.map(function (st) { return st.text; }).join(' | ');
          bash.startBackgroundJob(bgCmd, { out: options.out || printLineFn, err: options.err || function (l) { printLineFn(l, 'is-err'); } });
          continue;
        }

        let pipeData = null;
        let lastNonZero = 0;
        for (let s = 0; s < clause.stages.length; s++) {
          if (state.aborted) break;
          const stage = clause.stages[s];
          const isLast = s === clause.stages.length - 1;
          pipeData = await executeStage(stage, pipeData, {
            out: options.out,
            err: options.err,
            capture: !isLast,
            inBatch: options.inBatch,
            batchState: options.batchState,
            batchArgs: options.batchArgs,
            loopVars: options.loopVars,
            bashFrame: options.bashFrame,
            bypassFunctions: options.bypassFunctions,
            bypassAliases: options.bypassAliases,
            alreadyExpanded: options.alreadyExpanded
          });
          if (state.errorLevel !== 0) lastNonZero = state.errorLevel;
        }
        if (bash && bash.options.pipefail && clause.stages.length > 1 && lastNonZero !== 0) {
          setErrorLevel(lastNonZero);
        }
        if (bash && state.errorLevel !== 0 && bash.traps.has('ERR')) {
          await bash.fireTrap('ERR', { out: options.out, err: options.err });
        }
      }
    }

    function getCommandNames() {
      const names = new Set();
      commandDefs.forEach(function (def) {
        if (def.name && def.name !== '::') names.add(def.name.toLowerCase());
        (def.aliases || []).forEach(function (a) {
          if (a !== '?' && a !== '::') names.add(a.toLowerCase());
        });
      });
      return Array.from(names).sort();
    }

    const runtimeApi = {
      executeLine: executeLine,
      runScript: function (lines, scriptArgs, ctx) {
        state.aborted = false;
        return Batch.runBatchScript(lines, scriptArgs, runtimeApi, ctx);
      },
      registry: registry,
      env: env,
      fs: fs,
      state: state,
      bash: bash,
      getDynamicVars: getDynamicVars,
      getErrorLevel: getErrorLevel,
      setErrorLevel: setErrorLevel,
      getPromptString: getPromptString,
      getCommandNames: getCommandNames,
      fetchFileText: readTextFromPath,
      printLine: printLineFn,
      updatePrompt: updatePromptFn,
      abort: function () { state.aborted = true; },
      isAborted: function () { return state.aborted; },
      resetAbort: function () { state.aborted = false; }
    };

    if (Bash && bash) {
      Bash.registerBashCommands(runtimeApi, {
        register: register,
        promptInteractive: promptInteractiveFn,
        requestParentAction: requestParentActionFn,
        sendParentAction: sendParentActionFn,
        findExecutableInPath: findExecutableInPath
      });
    }

    return runtimeApi;
  }

  return {
    createShellRuntime: createShellRuntime,
    BINARY_EXT_RE: BINARY_EXT_RE,
    HTML_EXT_RE: HTML_EXT_RE,
    CODE_EXT_RE: CODE_EXT_RE,
    PREVIEWABLE_EXT_RE: PREVIEWABLE_EXT_RE
  };
});
