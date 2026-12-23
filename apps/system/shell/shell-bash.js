(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      require('./shell-fs.js'),
      require('./shell-parser.js')
    );
  } else {
    root.CarnsiShellBash = factory(
      root.CarnsiShellFS,
      root.CarnsiShellParser
    );
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (FS, Parser) {
  'use strict';

  const MAX_EVAL_DEPTH = 32;
  const MAX_ALIAS_DEPTH = 16;
  const MAX_PRINTF_LEN = 256 * 1024;
  const SHELL_PID = 1000;
  const BASH_VERSION = '5.2.0(1)-carn.si';

  const RESERVED_WORDS = new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until',
    'do', 'done', 'case', 'esac', 'in', 'select', 'function',
    'time', '[[', ']]', '!', '{', '}'
  ]);

  const SIGNALS = [
    [1, 'HUP'], [2, 'INT'], [3, 'QUIT'], [4, 'ILL'], [5, 'TRAP'], [6, 'ABRT'],
    [7, 'BUS'], [8, 'FPE'], [9, 'KILL'], [10, 'USR1'], [11, 'SEGV'], [12, 'USR2'],
    [13, 'PIPE'], [14, 'ALRM'], [15, 'TERM'], [17, 'CHLD'], [18, 'CONT'],
    [19, 'STOP'], [20, 'TSTP'], [21, 'TTIN'], [22, 'TTOU']
  ];
  const SIGNAL_BY_NUM = new Map(SIGNALS.map(function (s) { return [s[0], s[1]]; }));
  const SIGNAL_BY_NAME = new Map(SIGNALS.map(function (s) { return [s[1], s[0]]; }));
  SIGNAL_BY_NAME.set('EXIT', 0);
  SIGNAL_BY_NAME.set('ERR', -1);
  SIGNAL_BY_NAME.set('RETURN', -2);
  SIGNAL_BY_NAME.set('DEBUG', -3);

  const DEFAULT_BINDINGS = [
    ['C-l', 'clear-screen'],
    ['C-c', 'interrupt'],
    ['C-u', 'unix-line-discard'],
    ['C-w', 'unix-word-rubout'],
    ['C-a', 'beginning-of-line'],
    ['C-e', 'end-of-line'],
    ['C-k', 'kill-line']
  ];

  const READLINE_FUNCTIONS = [
    'beginning-of-line', 'end-of-line', 'clear-screen', 'interrupt',
    'unix-line-discard', 'unix-word-rubout', 'kill-line', 'complete',
    'previous-history', 'next-history', 'accept-line'
  ];

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function formatPosixTime(ms) {
    const totalSec = Math.max(0, ms) / 1000;
    const mins = Math.floor(totalSec / 60);
    const secs = (totalSec - mins * 60).toFixed(3);
    return mins + 'm' + secs + 's';
  }

  function normalizeSigName(spec) {
    const raw = String(spec || '').trim().toUpperCase();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) {
      const n = parseInt(raw, 10);
      if (n === 0) return 'EXIT';
      return SIGNAL_BY_NUM.get(n) || null;
    }
    const stripped = raw.indexOf('SIG') === 0 ? raw.slice(3) : raw;
    if (SIGNAL_BY_NAME.has(stripped)) return stripped;
    return null;
  }

  function decodeEscapes(str, stopOnC) {
    const s = String(str === undefined || str === null ? '' : str);
    let out = '';
    let stopped = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== '\\' || i + 1 >= s.length) {
        out += ch;
        continue;
      }
      const next = s[i + 1];
      i += 1;
      if (next === 'a') out += '\x07';
      else if (next === 'b') out += '\b';
      else if (next === 'c') {
        if (stopOnC) { stopped = true; break; }
      } else if (next === 'e' || next === 'E') out += '\x1b';
      else if (next === 'f') out += '\f';
      else if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else if (next === 'v') out += '\v';
      else if (next === '\\') out += '\\';
      else if (next === '0') {
        const oct = s.slice(i + 1, i + 4).match(/^[0-7]{1,3}/);
        if (oct) {
          out += String.fromCharCode(parseInt(oct[0], 8) & 0xff);
          i += oct[0].length;
        } else {
          out += '\0';
        }
      } else if (next === 'x') {
        const hex = s.slice(i + 1, i + 3).match(/^[0-9a-fA-F]{1,2}/);
        if (hex) {
          out += String.fromCharCode(parseInt(hex[0], 16));
          i += hex[0].length;
        } else {
          out += '\\x';
        }
      } else {
        out += '\\' + next;
      }
    }
    return { text: out, stopped: stopped };
  }

  function bashGlobMatch(value, pattern, nocase) {
    const src = String(pattern || '');
    let re = '^';
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '\\' && i + 1 < src.length) {
        i += 1;
        re += src[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      } else if (ch === '*') {
        re += '[\\s\\S]*';
      } else if (ch === '?') {
        re += '[\\s\\S]';
      } else if (ch === '[') {
        const close = src.indexOf(']', i + 1);
        if (close > i + 1) {
          let cls = src.slice(i + 1, close);
          if (cls[0] === '!') cls = '^' + cls.slice(1);
          re += '[' + cls + ']';
          i = close;
        } else {
          re += '\\[';
        }
      } else if (/[.+^${}()|[\]\\]/.test(ch)) {
        re += '\\' + ch;
      } else {
        re += ch;
      }
    }
    re += '$';
    try {
      return new RegExp(re, nocase ? 'i' : '').test(String(value || ''));
    } catch (_err) {
      return String(value || '') === src;
    }
  }

  function shellQuote(str) {
    const s = String(str === undefined || str === null ? '' : str);
    if (s === '') return "''";
    if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(s)) return s;
    return "'" + s.replace(/'/g, "'\\''") + "'";
  }

  function createBashState() {
    return {
      vars: new Map(),           // name -> descriptor
      functions: new Map(),      // name -> { name, body: string[], exported: bool }
      aliases: new Map(),        // name -> value
      traps: new Map(),          // sigName -> cmdString
      disabledBuiltins: new Set(),
      commandHash: new Map(),    // name -> { path, hits }
      callStack: [],             // { args, file, line, funcName, localVars, loopState, returned, returnCode }
      jobs: new Map(),           // jobId -> jobObj
      nextJobId: 1,
      nextPid: 2000,
      lastBgPid: null,
      currentJobId: null,
      prevJobId: null,
      startTimeMs: nowMs(),
      childTimeMs: 0,
      evalDepth: 0,
      oldPwd: '/',
      isLoginShell: true,
      persistentStdout: null,    // { path, append }
      optind: 1,
      optCharIdx: 0,
      optarg: '',
      opterr: 1,
      completions: new Map(),    // cmdName -> spec
      defaultCompletion: null,
      activeCompletionOptions: new Set(),
      keybindings: new Map(DEFAULT_BINDINGS),
      keyMacros: new Map(),
      options: {
        errexit: false,   // -e
        nounset: false,   // -u
        xtrace: false,    // -x
        noglob: false,    // -f
        noclobber: false, // -C
        allexport: false, // -a
        noexec: false,    // -n
        verbose: false,   // -v
        pipefail: false
      },
      shopts: {
        nullglob: false,
        dotglob: false,
        nocaseglob: false,
        extglob: false,
        globstar: false,
        expand_aliases: true,
        nocasematch: false,
        cmdhist: true,
        histappend: false,
        failglob: false,
        checkwinsize: true,
        bash_mode: false
      },
      limits: {
        fileKB: null,       // -f (in 1KB blocks for simplicity)
        openFiles: 1024,    // -n
        stackDepth: 64,     // -s
        maxJobs: 32,        // -u
        lineBudget: 10000,  // -t
        overlayKB: null     // -v (read-only derived from fs.maxOverlayBytes)
      }
    };
  }

  const SET_FLAG_MAP = {
    e: 'errexit', u: 'nounset', x: 'xtrace', f: 'noglob',
    C: 'noclobber', a: 'allexport', n: 'noexec', v: 'verbose'
  };

  function getFlagsString(bash) {
    let s = 'h';
    Object.keys(SET_FLAG_MAP).forEach(function (flag) {
      if (bash.options[SET_FLAG_MAP[flag]]) s += flag;
    });
    return s;
  }

  function makeDescriptor(value, attrs) {
    const a = attrs || {};
    return {
      value: value,
      exported: Boolean(a.exported),
      readonly: Boolean(a.readonly),
      integer: Boolean(a.integer),
      lowercase: Boolean(a.lowercase),
      uppercase: Boolean(a.uppercase),
      nameref: Boolean(a.nameref),
      arrayType: a.arrayType || null,
      trace: Boolean(a.trace)
    };
  }

  function findVarEntry(bash, name, opts) {
    const skipLocal = opts && opts.globalOnly;
    if (!skipLocal) {
      for (let i = bash.callStack.length - 1; i >= 0; i--) {
        const frame = bash.callStack[i];
        if (frame.localVars && frame.localVars.has(name)) {
          return { map: frame.localVars, desc: frame.localVars.get(name), isLocal: true };
        }
      }
    }
    if (bash.vars.has(name)) {
      return { map: bash.vars, desc: bash.vars.get(name), isLocal: false };
    }
    return null;
  }

  function resolveNameref(bash, name, depth) {
    if ((depth || 0) > 16) return name;
    const entry = findVarEntry(bash, name);
    if (entry && entry.desc.nameref && typeof entry.desc.value === 'string' && entry.desc.value) {
      return resolveNameref(bash, entry.desc.value, (depth || 0) + 1);
    }
    return name;
  }

  function getDynamicBashVar(bash, runtime, name) {
    const frame = bash.callStack.length > 0 ? bash.callStack[bash.callStack.length - 1] : null;
    if (name === '?') return String(runtime.state.errorLevel);
    if (name === '$') return String(SHELL_PID);
    if (name === '!') return bash.lastBgPid !== null ? String(bash.lastBgPid) : '';
    if (name === '-') return getFlagsString(bash);
    if (name === '#') return String(frame && frame.args ? Math.max(0, frame.args.length - 1) : 0);
    if (name === '@' || name === '*') {
      if (!frame || !frame.args || frame.args.length <= 1) return '';
      const ifs = getVarValue(bash, runtime, 'IFS');
      const sep = name === '*' ? ((ifs !== undefined ? ifs : ' ')[0] || '') : ' ';
      return frame.args.slice(1).join(sep);
    }
    if (/^\d+$/.test(name)) {
      const idx = parseInt(name, 10);
      if (frame && frame.args && idx < frame.args.length) return String(frame.args[idx]);
      return idx === 0 ? 'bash' : '';
    }
    if (name === 'PWD') return runtime.state.cwd;
    if (name === 'OLDPWD') return bash.oldPwd || '/';
    if (name === 'HOME') return '/';
    if (name === 'USER') return runtime.state.user;
    if (name === 'HOSTNAME') return 'carn.si';
    if (name === 'RANDOM') return String(Math.floor(Math.random() * 32768));
    if (name === 'LINENO') return String(frame && frame.line ? frame.line : 1);
    if (name === 'SECONDS') return String(Math.floor((nowMs() - bash.startTimeMs) / 1000));
    if (name === 'SHLVL') return '1';
    if (name === 'BASH_VERSION') return BASH_VERSION;
    if (name === 'FUNCNAME') return frame && frame.funcName ? frame.funcName : '';
    if (name === 'DIRSTACK') return [runtime.state.cwd].concat(runtime.state.dirStack).join(' ');
    if (name === 'OPTIND') return String(bash.optind);
    if (name === 'OPTARG') return bash.optarg;
    if (name === 'OPTERR') return String(bash.opterr);
    return undefined;
  }

  function getVarValue(bash, runtime, name, opts) {
    const rawName = String(name || '');
    const targetName = (opts && opts.noNameref) ? rawName : resolveNameref(bash, rawName);
    const entry = findVarEntry(bash, targetName);
    if (entry) {
      const v = entry.desc.value;
      if (Array.isArray(v)) return v[0] !== undefined ? String(v[0]) : '';
      if (v instanceof Map) return v.get('0') !== undefined ? String(v.get('0')) : '';
      return String(v);
    }
    const dyn = getDynamicBashVar(bash, runtime, targetName);
    if (dyn !== undefined) return dyn;
    if (runtime.env.has(targetName)) return runtime.env.get(targetName);
    const ci = Parser.getEnvValueCaseInsensitive(runtime.env, targetName);
    if (ci !== undefined) return ci;
    if (targetName === 'IFS') return ' \t\n';
    if (targetName === 'HISTFILE') return '~/.bash_history';
    if (targetName === 'HISTSIZE') return '500';
    return undefined;
  }

  function applyVarTransform(desc, rawVal, bash, runtime) {
    let val = String(rawVal === undefined || rawVal === null ? '' : rawVal);
    if (desc.integer) {
      val = String(Parser.evalArithmetic(val || '0', runtime.env, makeArithHooks(bash, runtime)));
    }
    if (desc.lowercase) val = val.toLowerCase();
    if (desc.uppercase) val = val.toUpperCase();
    return val;
  }

  function setVarValue(bash, runtime, rawName, rawVal, opts) {
    const options = opts || {};
    const name = options.noNameref ? String(rawName) : resolveNameref(bash, String(rawName));

    // Special writable vars
    if (name === 'OPTIND') {
      const n = parseInt(rawVal, 10);
      bash.optind = Number.isNaN(n) ? 1 : n;
      bash.optCharIdx = 0;
      return { ok: true };
    }
    if (name === 'OPTARG') { bash.optarg = String(rawVal); return { ok: true }; }
    if (name === 'OPTERR') { bash.opterr = parseInt(rawVal, 10) || 0; return { ok: true }; }
    if (name === 'OLDPWD') { bash.oldPwd = String(rawVal); return { ok: true }; }
    if (name === 'PWD') { runtime.env.set('PWD', String(rawVal)); return { ok: true }; }

    let entry = findVarEntry(bash, name, { globalOnly: options.globalOnly });
    if (entry && entry.desc.readonly && !options.ignoreReadonly) {
      return { ok: false, error: name + ': readonly variable' };
    }

    const useLocal = options.local && bash.callStack.length > 0 && bash.callStack[bash.callStack.length - 1].localVars;
    let map = entry ? entry.map : (useLocal ? bash.callStack[bash.callStack.length - 1].localVars : bash.vars);
    let desc = entry ? entry.desc : null;

    if (!desc) {
      desc = makeDescriptor('', {
        exported: bash.options.allexport || Boolean(options.exported),
        readonly: Boolean(options.readonly),
        integer: Boolean(options.integer),
        lowercase: Boolean(options.lowercase),
        uppercase: Boolean(options.uppercase),
        nameref: Boolean(options.nameref),
        arrayType: options.arrayType || null
      });
      map.set(name, desc);
    }

    if (options.attrs) {
      Object.keys(options.attrs).forEach(function (k) {
        if (options.attrs[k] !== undefined) desc[k] = options.attrs[k];
      });
    }

    if (rawVal !== undefined) {
      if (Array.isArray(rawVal)) {
        desc.value = rawVal.slice();
        desc.arrayType = 'indexed';
      } else if (rawVal instanceof Map) {
        desc.value = new Map(rawVal);
        desc.arrayType = 'assoc';
      } else {
        let nextVal;
        try {
          nextVal = applyVarTransform(desc, rawVal, bash, runtime);
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
        if (desc.arrayType === 'indexed') {
          if (!Array.isArray(desc.value)) desc.value = [];
          desc.value[0] = nextVal;
        } else if (desc.arrayType === 'assoc') {
          if (!(desc.value instanceof Map)) desc.value = new Map();
          desc.value.set('0', nextVal);
        } else {
          desc.value = nextVal;
        }
      }
    }

    if (desc.exported && typeof desc.value === 'string' && !desc.nameref) {
      Parser.setEnvValueCaseInsensitive(runtime.env, name, desc.value);
    }
    return { ok: true, desc: desc };
  }

  function makeArithHooks(bash, runtime) {
    return {
      readVar: function (name) {
        const v = getVarValue(bash, runtime, name);
        return v === undefined ? '0' : v;
      },
      writeVar: function (name, val) {
        const res = setVarValue(bash, runtime, name, val);
        if (!res.ok) throw new Error(res.error);
        return val;
      }
    };
  }

  function setArrayElement(bash, runtime, name, key, val) {
    const targetName = resolveNameref(bash, name);
    let entry = findVarEntry(bash, targetName);
    if (entry && entry.desc.readonly) {
      return { ok: false, error: targetName + ': readonly variable' };
    }
    if (!entry) {
      const desc = makeDescriptor(/^\d+$/.test(String(key)) ? [] : new Map(), {
        arrayType: /^\d+$/.test(String(key)) ? 'indexed' : 'assoc'
      });
      bash.vars.set(targetName, desc);
      entry = { map: bash.vars, desc: desc };
    }
    if (entry.desc.arrayType === 'assoc' || entry.desc.value instanceof Map) {
      if (!(entry.desc.value instanceof Map)) entry.desc.value = new Map();
      entry.desc.arrayType = 'assoc';
      entry.desc.value.set(String(key), String(val));
    } else {
      if (!Array.isArray(entry.desc.value)) entry.desc.value = entry.desc.value ? [String(entry.desc.value)] : [];
      entry.desc.arrayType = 'indexed';
      const idx = parseInt(key, 10);
      if (Number.isNaN(idx) || idx < 0) return { ok: false, error: key + ': invalid array subscript' };
      entry.desc.value[idx] = String(val);
    }
    return { ok: true };
  }

  function isVarSet(bash, runtime, name) {
    const arrMatch = String(name).match(/^([A-Za-z_][A-Za-z0-9_]*)\[([^\]]+)\]$/);
    if (arrMatch) {
      const entry = findVarEntry(bash, resolveNameref(bash, arrMatch[1]));
      if (!entry) return false;
      if (entry.desc.value instanceof Map) return entry.desc.value.has(arrMatch[2]);
      if (Array.isArray(entry.desc.value)) {
        const idx = parseInt(arrMatch[2], 10);
        return !Number.isNaN(idx) && entry.desc.value[idx] !== undefined;
      }
      return arrMatch[2] === '0';
    }
    const target = resolveNameref(bash, name);
    if (findVarEntry(bash, target)) return true;
    if (getDynamicBashVar(bash, runtime, target) !== undefined) return true;
    return runtime.env.has(target) || Parser.getEnvValueCaseInsensitive(runtime.env, target) !== undefined;
  }

  function splitByIfs(str, ifs) {
    const s = String(str || '');
    const sep = ifs === undefined ? ' \t\n' : String(ifs);
    if (!sep) return s ? [s] : [];
    const esc = sep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('[' + esc + ']+');
    const parts = s.trim().split(re).filter(function (p) { return p.length > 0; });
    return parts;
  }

  function formatParamValue(val, op, arg, name, bash, runtime) {
    const str = val === undefined || val === null ? '' : String(val);
    const isUnset = val === undefined || val === null;
    if (op === ':-') return (!isUnset && str !== '') ? str : arg;
    if (op === '-') return !isUnset ? str : arg;
    if (op === ':=') {
      if (!isUnset && str !== '') return str;
      setVarValue(bash, runtime, name, arg);
      return arg;
    }
    if (op === '=') {
      if (!isUnset) return str;
      setVarValue(bash, runtime, name, arg);
      return arg;
    }
    if (op === ':+') return (!isUnset && str !== '') ? arg : '';
    if (op === '+') return !isUnset ? arg : '';
    if (op === ':?') {
      if (!isUnset && str !== '') return str;
      throw new Error(name + ': ' + (arg || 'parameter null or not set'));
    }
    if (op === '?') {
      if (!isUnset) return str;
      throw new Error(name + ': ' + (arg || 'parameter not set'));
    }
    if (op === '##' || op === '#') {
      const greedy = op === '##';
      const reSrc = arg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[\\s\\S]*').replace(/\?/g, '[\\s\\S]');
      const re = new RegExp('^' + (greedy ? reSrc : reSrc.replace(/\*\]/g, '*]')));
      if (!greedy) {
        for (let len = 0; len <= str.length; len++) {
          if (bashGlobMatch(str.slice(0, len), arg, false)) return str.slice(len);
        }
        return str;
      }
      for (let len = str.length; len >= 0; len--) {
        if (bashGlobMatch(str.slice(0, len), arg, false)) return str.slice(len);
      }
      return str;
    }
    if (op === '%%' || op === '%') {
      const greedy = op === '%%';
      if (!greedy) {
        for (let i = str.length; i >= 0; i--) {
          if (bashGlobMatch(str.slice(i), arg, false)) return str.slice(0, i);
        }
        return str;
      }
      for (let i = 0; i <= str.length; i++) {
        if (bashGlobMatch(str.slice(i), arg, false)) return str.slice(0, i);
      }
      return str;
    }
    if (op === '//' || op === '/') {
      const slash = arg.indexOf('/');
      const pat = slash === -1 ? arg : arg.slice(0, slash);
      const rep = slash === -1 ? '' : arg.slice(slash + 1);
      if (!pat) return str;
      const reSrc = pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[\\s\\S]*').replace(/\?/g, '[\\s\\S]');
      const re = new RegExp(reSrc, op === '//' ? 'g' : '');
      return str.replace(re, rep);
    }
    if (op === '^^') return str.toUpperCase();
    if (op === '^') return str ? str[0].toUpperCase() + str.slice(1) : '';
    if (op === ',,') return str.toLowerCase();
    if (op === ',') return str ? str[0].toLowerCase() + str.slice(1) : '';
    if (op === ':') {
      const parts = arg.split(':');
      let off = parseInt(parts[0], 10) || 0;
      if (off < 0) off = Math.max(0, str.length + off);
      if (parts.length > 1) {
        let len = parseInt(parts[1], 10);
        if (Number.isNaN(len)) len = str.length;
        if (len < 0) return str.slice(off, Math.max(off, str.length + len));
        return str.slice(off, off + len);
      }
      return str.slice(off);
    }
    return str;
  }

  function findMatchingBrace(src, openIdx) {
    let depth = 0;
    let quote = null;
    for (let i = openIdx; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '\\' && i + 1 < src.length) { i += 1; continue; }
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function expandArrayExpr(bash, name, key, isLen, isKeys) {
    const entry = findVarEntry(bash, resolveNameref(bash, name));
    if (!entry) return isLen ? '0' : '';
    const v = entry.desc.value;
    if (key === '@' || key === '*') {
      if (v instanceof Map) {
        if (isKeys) return Array.from(v.keys()).join(' ');
        if (isLen) return String(v.size);
        return Array.from(v.values()).join(' ');
      }
      if (Array.isArray(v)) {
        if (isKeys) {
          const idxs = [];
          for (let i = 0; i < v.length; i++) {
            if (v[i] !== undefined) idxs.push(String(i));
          }
          return idxs.join(' ');
        }
        const defined = v.filter(function (x) { return x !== undefined; });
        if (isLen) return String(defined.length);
        return defined.join(' ');
      }
      if (isKeys) return '0';
      if (isLen) return String(v !== undefined && v !== null ? 1 : 0);
      return String(v || '');
    }
    if (v instanceof Map) {
      const item = v.get(key);
      if (isLen) return String(item !== undefined ? String(item).length : 0);
      return item !== undefined ? String(item) : '';
    }
    if (Array.isArray(v)) {
      const idx = parseInt(key, 10);
      const item = !Number.isNaN(idx) ? v[idx] : undefined;
      if (isLen) return String(item !== undefined ? String(item).length : 0);
      return item !== undefined ? String(item) : '';
    }
    const s = String(v || '');
    if (isLen) return key === '0' ? String(s.length) : '0';
    return key === '0' ? s : '';
  }

  function expandPosixVars(line, bash, runtime) {
    const src = String(line === undefined || line === null ? '' : line);
    let out = '';
    let quote = null;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quote === "'") {
        out += ch;
        if (ch === "'") quote = null;
        continue;
      }
      if (ch === '\\' && i + 1 < src.length) {
        if (src[i + 1] === '$') {
          out += '\\$';
          i += 1;
          continue;
        }
        out += ch;
        continue;
      }
      if (ch === '"' || ch === "'") {
        if (!quote) quote = ch;
        else if (quote === ch) quote = null;
        out += ch;
        continue;
      }
      if (ch !== '$') {
        out += ch;
        continue;
      }

      // $(( arithmetic ))
      if (src.slice(i, i + 3) === '$((') {
        let depth = 0;
        let end = -1;
        for (let j = i + 3; j < src.length - 1; j++) {
          if (src[j] === '(') depth += 1;
          else if (src[j] === ')') {
            if (depth === 0 && src[j + 1] === ')') { end = j; break; }
            if (depth > 0) depth -= 1;
          }
        }
        if (end !== -1) {
          const inner = expandPosixVars(src.slice(i + 3, end), bash, runtime);
          const val = Parser.evalArithmetic(inner, runtime.env, makeArithHooks(bash, runtime));
          out += String(val);
          i = end + 1;
          continue;
        }
      }

      // ${ ... }
      if (src[i + 1] === '{') {
        const close = findMatchingBrace(src, i + 1);
        if (close !== -1) {
          const body = src.slice(i + 2, close);
          // Length or keys
          let isLen = false;
          let isKeys = false;
          let inner = body;
          if (inner[0] === '#' && inner.length > 1) {
            isLen = true;
            inner = inner.slice(1);
          } else if (inner[0] === '!' && inner.indexOf('[') !== -1) {
            isKeys = true;
            inner = inner.slice(1);
          }

          const arrMatch = inner.match(/^([A-Za-z_][A-Za-z0-9_]*)\[([^\]]+)\]$/);
          if (arrMatch) {
            out += expandArrayExpr(bash, arrMatch[1], arrMatch[2], isLen, isKeys);
            i = close;
            continue;
          }

          if (isLen && /^[A-Za-z0-9_@*#?-]+$/.test(inner)) {
            if (inner === '@' || inner === '*') {
              const frame = bash.callStack.length > 0 ? bash.callStack[bash.callStack.length - 1] : null;
              out += String(frame && frame.args ? Math.max(0, frame.args.length - 1) : 0);
            } else {
              const v = getVarValue(bash, runtime, inner);
              out += String(v !== undefined ? String(v).length : 0);
            }
            i = close;
            continue;
          }

          const opMatch = inner.match(/^([A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*#?$!-])(:[-=+?]|##|%%|\/\/|\^\^|,,|[-=+?#%/:^,])([\s\S]*)$/);
          if (opMatch) {
            const name = opMatch[1];
            const op = opMatch[2];
            const arg = expandPosixVars(opMatch[3], bash, runtime);
            const cur = getVarValue(bash, runtime, name);
            out += formatParamValue(cur, op, arg, name, bash, runtime);
            i = close;
            continue;
          }

          const val = getVarValue(bash, runtime, inner);
          if (val === undefined && bash.options.nounset) {
            throw new Error(inner + ': unbound variable');
          }
          out += val !== undefined ? String(val) : '';
          i = close;
          continue;
        }
      }

      // Special 1-char vars: $?, $#, $@, $*, $$, $!, $-, $0..$9
      const next = src[i + 1];
      if (next && '?#@*$!-0123456789'.indexOf(next) !== -1) {
        const val = getDynamicBashVar(bash, runtime, next);
        out += val !== undefined ? String(val) : '';
        i += 1;
        continue;
      }

      // Simple $NAME
      if (next && /[A-Za-z_]/.test(next)) {
        let j = i + 2;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j += 1;
        const name = src.slice(i + 1, j);
        const val = getVarValue(bash, runtime, name);
        if (val === undefined && bash.options.nounset) {
          throw new Error(name + ': unbound variable');
        }
        out += val !== undefined ? String(val) : '';
        i = j - 1;
        continue;
      }

      out += ch;
    }
    return out;
  }

  async function expandCommandSubstitutions(line, bash, runtime, ctx) {
    const src = String(line === undefined || line === null ? '' : line);
    if (src.indexOf('$(') === -1 && src.indexOf('`') === -1) return src;
    let out = '';
    let quote = null;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quote === "'") {
        out += ch;
        if (ch === "'") quote = null;
        continue;
      }
      if (ch === '\\' && i + 1 < src.length) {
        out += ch + src[i + 1];
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        if (!quote) quote = ch;
        else if (quote === ch) quote = null;
        out += ch;
        continue;
      }
      // $(cmd) but not $((arith))
      if (ch === '$' && src[i + 1] === '(' && src[i + 2] !== '(') {
        let depth = 1;
        let q = null;
        let end = -1;
        for (let j = i + 2; j < src.length; j++) {
          const c = src[j];
          if (q) {
            if (c === q) q = null;
            continue;
          }
          if (c === '"' || c === "'") { q = c; continue; }
          if (c === '(') depth += 1;
          else if (c === ')') {
            depth -= 1;
            if (depth === 0) { end = j; break; }
          }
        }
        if (end !== -1) {
          if (bash.evalDepth >= MAX_EVAL_DEPTH) {
            throw new Error('command substitution: maximum recursion depth exceeded');
          }
          const innerCmd = src.slice(i + 2, end);
          const captured = [];
          bash.evalDepth += 1;
          try {
            await runtime.executeLine(innerCmd, {
              out: function (l) { captured.push(String(l)); },
              err: ctx && ctx.err ? ctx.err : function () {},
              inBatch: true,
              suppressPromptEcho: true
            });
          } finally {
            bash.evalDepth -= 1;
          }
          out += captured.join('\n').replace(/\n+$/, '');
          i = end;
          continue;
        }
      }
      // Backtick `cmd`
      if (ch === '`') {
        let end = -1;
        for (let j = i + 1; j < src.length; j++) {
          if (src[j] === '\\' && j + 1 < src.length) { j += 1; continue; }
          if (src[j] === '`') { end = j; break; }
        }
        if (end !== -1) {
          if (bash.evalDepth >= MAX_EVAL_DEPTH) {
            throw new Error('command substitution: maximum recursion depth exceeded');
          }
          const innerCmd = src.slice(i + 1, end);
          const captured = [];
          bash.evalDepth += 1;
          try {
            await runtime.executeLine(innerCmd, {
              out: function (l) { captured.push(String(l)); },
              err: ctx && ctx.err ? ctx.err : function () {},
              inBatch: true,
              suppressPromptEcho: true
            });
          } finally {
            bash.evalDepth -= 1;
          }
          out += captured.join('\n').replace(/\n+$/, '');
          i = end;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  // ------------------------------------------------------------------
  // test / [ / [[ evaluator
  // ------------------------------------------------------------------
  function evalTest(rawArgs, bash, runtime, opts) {
    const options = opts || {};
    let args = rawArgs.slice();
    if (options.requireBracket) {
      if (args.length === 0 || args[args.length - 1] !== ']') {
        return { ok: false, status: 2, error: '[: missing `]\'' };
      }
      args = args.slice(0, -1);
    }
    if (args.length === 0) return { ok: true, status: 1 };

    let pos = 0;
    function peek() { return pos < args.length ? args[pos] : undefined; }
    function next() { return args[pos++]; }

    function fileExists(p) {
      const abs = runtime.fs.resolvePath(p, runtime.state.cwd);
      return runtime.fs.isFile(abs) || runtime.fs.isDir(abs) || runtime.fs.isLink(abs);
    }
    function fileMtime(p) {
      const abs = runtime.fs.resolvePath(p, runtime.state.cwd);
      const ov = runtime.fs.getOverlayFile(abs);
      if (ov) return ov.mtime || 0;
      return 0;
    }
    function fileSize(p) {
      const abs = runtime.fs.resolvePath(p, runtime.state.cwd);
      const meta = runtime.fs.getFileMeta(abs);
      return meta && typeof meta.size === 'number' ? meta.size : 0;
    }
    function fileMode(p) {
      const abs = runtime.fs.resolvePath(p, runtime.state.cwd);
      return runtime.fs.getMode ? runtime.fs.getMode(abs) : 0o644;
    }

    function evalUnary(op, val) {
      const abs = runtime.fs.resolvePath(val, runtime.state.cwd);
      if (op === '-z') return String(val).length === 0;
      if (op === '-n') return String(val).length > 0;
      if (op === '-e') return fileExists(val);
      if (op === '-f') return runtime.fs.isFile(abs);
      if (op === '-d') return runtime.fs.isDir(abs);
      if (op === '-L' || op === '-h') return runtime.fs.isLink(runtime.fs.resolvePathNoFollow(val, runtime.state.cwd));
      if (op === '-r') return fileExists(val) && (fileMode(val) & 0o444) !== 0;
      if (op === '-w') return !runtime.fs.isRepoFile(abs) && !runtime.fs.isRepoDir(abs) && fileExists(val) && (fileMode(val) & 0o222) !== 0;
      if (op === '-x') return runtime.fs.isDir(abs) || (fileExists(val) && (fileMode(val) & 0o111) !== 0);
      if (op === '-s') return fileExists(val) && fileSize(val) > 0;
      if (op === '-o') return Boolean(bash.options[val] || bash.shopts[val]);
      if (op === '-v') return isVarSet(bash, runtime, val);
      if (op === '-R') {
        const entry = findVarEntry(bash, val);
        return Boolean(entry && entry.desc.nameref);
      }
      if (op === '-t') return val === '0' || val === '1' || val === '2';
      return false;
    }

    function parseOr() {
      let left = parseAnd();
      while (peek() === '-o' || (options.extended && peek() === '||')) {
        next();
        const right = parseAnd();
        left = left || right;
      }
      return left;
    }

    function parseAnd() {
      let left = parseNot();
      while (peek() === '-a' || (options.extended && peek() === '&&')) {
        next();
        const right = parseNot();
        left = left && right;
      }
      return left;
    }

    function parseNot() {
      if (peek() === '!') {
        next();
        return !parseNot();
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const a = peek();
      if (a === undefined) return false;
      if (a === '(') {
        next();
        const val = parseOr();
        if (peek() === ')') next();
        return val;
      }
      // Binary ops
      const op = pos + 1 < args.length ? args[pos + 1] : undefined;
      if (op !== undefined && pos + 2 < args.length) {
        const rhs = args[pos + 2];
        if (op === '=' || op === '==') {
          pos += 3;
          return options.extended
            ? bashGlobMatch(a, rhs, bash.shopts.nocasematch)
            : (bash.shopts.nocasematch ? a.toLowerCase() === rhs.toLowerCase() : a === rhs);
        }
        if (op === '!=') {
          pos += 3;
          return options.extended
            ? !bashGlobMatch(a, rhs, bash.shopts.nocasematch)
            : (bash.shopts.nocasematch ? a.toLowerCase() !== rhs.toLowerCase() : a !== rhs);
        }
        if (op === '=~' && options.extended) {
          pos += 3;
          try {
            return new RegExp(rhs, bash.shopts.nocasematch ? 'i' : '').test(a);
          } catch (_err) {
            throw new Error('invalid regular expression: ' + rhs);
          }
        }
        if (op === '<') { pos += 3; return a < rhs; }
        if (op === '>') { pos += 3; return a > rhs; }
        if (op === '-eq' || op === '-ne' || op === '-lt' || op === '-le' || op === '-gt' || op === '-ge') {
          pos += 3;
          const n1 = parseInt(a, 10);
          const n2 = parseInt(rhs, 10);
          if (Number.isNaN(n1) || Number.isNaN(n2)) throw new Error('integer expression expected');
          if (op === '-eq') return n1 === n2;
          if (op === '-ne') return n1 !== n2;
          if (op === '-lt') return n1 < n2;
          if (op === '-le') return n1 <= n2;
          if (op === '-gt') return n1 > n2;
          return n1 >= n2;
        }
        if (op === '-nt') { pos += 3; return fileMtime(a) > fileMtime(rhs); }
        if (op === '-ot') { pos += 3; return fileMtime(a) < fileMtime(rhs); }
        if (op === '-ef') {
          pos += 3;
          return runtime.fs.resolvePath(a, runtime.state.cwd) === runtime.fs.resolvePath(rhs, runtime.state.cwd);
        }
      }
      // Unary ops
      if (['-z', '-n', '-e', '-f', '-d', '-L', '-h', '-r', '-w', '-x', '-s', '-o', '-v', '-R', '-t'].indexOf(a) !== -1 && pos + 1 < args.length) {
        next();
        return evalUnary(a, next());
      }
      next();
      return String(a).length > 0;
    }

    try {
      const result = parseOr();
      return { ok: true, status: result ? 0 : 1 };
    } catch (err) {
      return { ok: false, status: 2, error: err && err.message ? err.message : String(err) };
    }
  }

  // ------------------------------------------------------------------
  // printf formatter (pure JS, no eval)
  // ------------------------------------------------------------------
  function formatPrintf(fmt, rawArgs) {
    const args = rawArgs.slice();
    let argIdx = 0;
    let out = '';
    const formatStr = String(fmt || '');

    do {
      const startIdx = argIdx;
      for (let i = 0; i < formatStr.length; i++) {
        if (out.length > MAX_PRINTF_LEN) break;
        const ch = formatStr[i];
        if (ch === '\\') {
          const slice = formatStr.slice(i);
          const m = slice.match(/^\\([abceEfnrtv\\]|0[0-7]{0,3}|x[0-9a-fA-F]{1,2})/);
          if (m) {
            const dec = decodeEscapes(m[0], true);
            out += dec.text;
            if (dec.stopped) return out;
            i += m[0].length - 1;
            continue;
          }
          out += ch;
          continue;
        }
        if (ch !== '%') {
          out += ch;
          continue;
        }
        const m = formatStr.slice(i).match(/^%([-+0 #]*)(\d*)(\.(\d*))?([sbqdiuoxXfegc%])/);
        if (!m) {
          out += ch;
          continue;
        }
        i += m[0].length - 1;
        const flags = m[1] || '';
        const width = m[2] ? Math.min(1024, parseInt(m[2], 10)) : 0;
        const hasPrec = m[3] !== undefined;
        const prec = hasPrec ? (m[4] ? Math.min(1024, parseInt(m[4], 10)) : 0) : null;
        const spec = m[5];

        if (spec === '%') { out += '%'; continue; }
        const raw = argIdx < args.length ? args[argIdx++] : '';
        let piece = '';

        if (spec === 's') {
          piece = String(raw);
          if (hasPrec) piece = piece.slice(0, prec);
        } else if (spec === 'b') {
          const dec = decodeEscapes(raw, true);
          piece = dec.text;
          if (hasPrec) piece = piece.slice(0, prec);
          if (dec.stopped) { out += piece; return out; }
        } else if (spec === 'q') {
          piece = shellQuote(raw);
        } else if (spec === 'c') {
          piece = String(raw)[0] || '';
        } else if (spec === 'd' || spec === 'i') {
          const n = parseInt(raw, 10) || 0;
          const sign = n < 0 ? '-' : (flags.indexOf('+') !== -1 ? '+' : (flags.indexOf(' ') !== -1 ? ' ' : ''));
          let digits = String(Math.abs(n));
          if (hasPrec) digits = digits.padStart(prec, '0');
          piece = sign + digits;
        } else if (spec === 'u') {
          let digits = String((parseInt(raw, 10) || 0) >>> 0);
          if (hasPrec) digits = digits.padStart(prec, '0');
          piece = digits;
        } else if (spec === 'o') {
          const n = (parseInt(raw, 10) || 0) >>> 0;
          let digits = n.toString(8);
          if (flags.indexOf('#') !== -1 && digits[0] !== '0') digits = '0' + digits;
          piece = digits;
        } else if (spec === 'x' || spec === 'X') {
          const n = (parseInt(raw, 10) || 0) >>> 0;
          let digits = n.toString(16);
          if (spec === 'X') digits = digits.toUpperCase();
          if (flags.indexOf('#') !== -1 && n !== 0) digits = (spec === 'X' ? '0X' : '0x') + digits;
          piece = digits;
        } else if (spec === 'f' || spec === 'e' || spec === 'g') {
          const n = parseFloat(raw) || 0;
          const p = hasPrec ? prec : 6;
          if (spec === 'f') piece = n.toFixed(Math.min(20, p));
          else if (spec === 'e') piece = n.toExponential(Math.min(20, p));
          else piece = Number(n.toPrecision(Math.max(1, Math.min(21, p)))).toString();
        }

        if (width > piece.length) {
          const padChar = (flags.indexOf('0') !== -1 && flags.indexOf('-') === -1 && 'diuoxXfeg'.indexOf(spec) !== -1) ? '0' : ' ';
          if (flags.indexOf('-') !== -1) {
            piece = piece + ' '.repeat(width - piece.length);
          } else if (padChar === '0' && (piece[0] === '-' || piece[0] === '+' || piece[0] === ' ')) {
            piece = piece[0] + '0'.repeat(width - piece.length) + piece.slice(1);
          } else {
            piece = padChar.repeat(width - piece.length) + piece;
          }
        }
        out += piece;
      }
      if (argIdx === startIdx) break;
    } while (argIdx < args.length && out.length <= MAX_PRINTF_LEN);

    return out;
  }

  // ------------------------------------------------------------------
  // Job table helpers
  // ------------------------------------------------------------------
  function setCurrentJob(bash, jobId) {
    if (bash.currentJobId && bash.currentJobId !== jobId && bash.jobs.has(bash.currentJobId)) {
      bash.prevJobId = bash.currentJobId;
    }
    bash.currentJobId = jobId;
  }

  function resolveJobSpec(bash, spec) {
    const s = String(spec || '').trim();
    if (!s || s === '%+' || s === '%%' || s === '%') {
      if (bash.currentJobId && bash.jobs.has(bash.currentJobId)) return bash.jobs.get(bash.currentJobId);
      const keys = Array.from(bash.jobs.keys());
      return keys.length ? bash.jobs.get(keys[keys.length - 1]) : null;
    }
    if (s === '%-') {
      return bash.prevJobId && bash.jobs.has(bash.prevJobId) ? bash.jobs.get(bash.prevJobId) : null;
    }
    if (/^%\d+$/.test(s)) {
      const id = parseInt(s.slice(1), 10);
      return bash.jobs.get(id) || null;
    }
    if (/^\d+$/.test(s)) {
      const pid = parseInt(s, 10);
      for (const j of bash.jobs.values()) {
        if (j.pid === pid) return j;
      }
    }
    return null;
  }

  function formatJobLine(bash, job, opts) {
    const o = opts || {};
    if (o.pidsOnly) return String(job.pid);
    const marker = job.id === bash.currentJobId ? '+' : (job.id === bash.prevJobId ? '-' : ' ');
    const pidPart = o.showPid ? (job.pid + ' ') : '';
    return '[' + job.id + ']' + marker + '  ' + pidPart + job.status.padEnd(10, ' ') + ' ' + job.command;
  }

  function startBackgroundJob(bash, runtime, cmdText, ctx) {
    if (bash.jobs.size >= bash.limits.maxJobs) {
      if (ctx && ctx.err) ctx.err('bash: cannot create background job: limit exceeded (' + bash.limits.maxJobs + ')');
      runtime.setErrorLevel(1);
      return null;
    }
    const id = bash.nextJobId++;
    const pid = bash.nextPid++;
    const job = {
      id: id,
      pid: pid,
      command: cmdText,
      status: 'Running',
      exitCode: 0,
      noHup: false,
      aborted: false,
      outputBuffer: [],
      resumeResolve: null,
      promise: null
    };
    bash.jobs.set(id, job);
    bash.lastBgPid = pid;
    setCurrentJob(bash, id);

    job.promise = (async function () {
      const t0 = nowMs();
      try {
        await runtime.executeLine(cmdText, {
          out: function (l) { job.outputBuffer.push(String(l)); },
          err: function (l) { job.outputBuffer.push(String(l)); },
          suppressPromptEcho: true,
          backgroundJob: job
        });
        job.exitCode = runtime.getErrorLevel();
      } catch (err) {
        job.exitCode = 1;
        job.outputBuffer.push(err && err.message ? err.message : String(err));
      } finally {
        bash.childTimeMs += (nowMs() - t0);
        if (job.status !== 'Stopped') job.status = 'Done';
      }
      return job.exitCode;
    })();

    if (ctx && ctx.out) {
      ctx.out('[' + id + '] ' + pid);
    }
    runtime.setErrorLevel(0);
    return job;
  }

  // ------------------------------------------------------------------
  // Trap helper
  // ------------------------------------------------------------------
  async function fireTrap(bash, runtime, sigName, ctx) {
    const sig = normalizeSigName(sigName);
    if (!sig || !bash.traps.has(sig)) return;
    const handler = bash.traps.get(sig);
    if (!handler || bash.inTrap) return;
    bash.inTrap = true;
    const prevCode = runtime.state.errorLevel;
    try {
      await runtime.executeLine(handler, {
        out: ctx && ctx.out ? ctx.out : runtime.printLine,
        err: ctx && ctx.err ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
        inBatch: true,
        suppressPromptEcho: true
      });
    } finally {
      bash.inTrap = false;
      runtime.state.errorLevel = prevCode;
    }
  }

  // ------------------------------------------------------------------
  // Minimal Bash .sh script runner (companion reserved words)
  // ------------------------------------------------------------------
  async function runBashScript(rawLines, scriptArgs, runtime, ctx, opts) {
    const bash = runtime.bash;
    const options = opts || {};
    const lines = Array.isArray(rawLines) ? rawLines : String(rawLines || '').split(/\r?\n/);
    const frame = {
      args: Array.isArray(scriptArgs) ? scriptArgs.slice() : ['bash'],
      file: (scriptArgs && scriptArgs[0]) || 'bash',
      line: 0,
      funcName: options.funcName || 'main',
      localVars: options.createLocalScope ? new Map() : null,
      loopState: null,
      returned: false,
      returnCode: 0,
      exitRequested: false,
      exitCode: 0
    };
    const isSource = Boolean(options.isSource);
    const parentFrame = bash.callStack.length > 0 ? bash.callStack[bash.callStack.length - 1] : null;
    if (isSource && (!scriptArgs || scriptArgs.length <= 1) && parentFrame) {
      frame.args = parentFrame.args.slice();
    }

    if (bash.callStack.length >= bash.limits.stackDepth) {
      if (ctx && ctx.err) ctx.err('bash: maximum call stack depth exceeded');
      runtime.setErrorLevel(1);
      return 1;
    }

    bash.callStack.push(frame);
    let executedCount = 0;
    const maxLines = bash.limits.lineBudget || 10000;

    function stripComment(line) {
      let quote = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
          if (ch === '\\' && quote === '"') { i += 1; continue; }
          if (ch === quote) quote = null;
          continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
      }
      return line;
    }

    function findMatchingBlockEnd(idx, openRe, closeRe, elseRe) {
      let depth = 0;
      for (let j = idx + 1; j < lines.length; j++) {
        const t = stripComment(lines[j]).trim();
        if (elseRe && depth === 0 && elseRe.test(t)) return j;
        if (openRe.test(t)) depth += 1;
        else if (closeRe.test(t)) {
          if (depth === 0) return j;
          depth -= 1;
        }
      }
      return -1;
    }

    function findMatchingBraceLine(idx) {
      let depth = 0;
      for (let j = idx; j < lines.length; j++) {
        const t = stripComment(lines[j]);
        for (let k = 0; k < t.length; k++) {
          if (t[k] === '{') depth += 1;
          else if (t[k] === '}') {
            depth -= 1;
            if (depth === 0) return j;
          }
        }
      }
      return -1;
    }

    async function evalCondition(condStr) {
      const c = condStr.trim();
      const bracketMatch = c.match(/^\[\[\s+([\s\S]+?)\s+\]\]$/);
      if (bracketMatch) {
        const expanded = expandPosixVars(bracketMatch[1], bash, runtime);
        const toks = Parser.tokenizeCommand(expanded);
        const res = evalTest(toks, bash, runtime, { extended: true });
        if (!res.ok) {
          if (ctx && ctx.err) ctx.err('bash: ' + res.error);
          return false;
        }
        return res.status === 0;
      }
      await runtime.executeLine(c, {
        out: ctx ? ctx.out : runtime.printLine,
        err: ctx ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
        inBatch: true,
        suppressPromptEcho: true,
        bashFrame: frame
      });
      return runtime.getErrorLevel() === 0;
    }

    async function execRange(startIdx, endIdx, loopCtx) {
      let i = startIdx;
      while (i <= endIdx) {
        if (runtime.isAborted()) break;
        if (frame.returned || frame.exitRequested) break;
        if (loopCtx && (loopCtx.breakLevels > 0 || loopCtx.continueLevels > 0)) break;
        executedCount += 1;
        if (executedCount > maxLines) {
          if (ctx && ctx.err) ctx.err('bash: script execution limit exceeded (' + maxLines + ' lines)');
          runtime.setErrorLevel(1);
          frame.exitRequested = true;
          frame.exitCode = 1;
          break;
        }

        frame.line = i + 1;
        const raw = stripComment(lines[i]).trim();
        if (!raw) { i += 1; continue; }

        // Function definition: function foo() { ... } or foo() { ... }
        const fnMatch = raw.match(/^(?:function\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(\s*\))?\s*\{$/);
        if (fnMatch && (raw.indexOf('function ') === 0 || raw.indexOf('()') !== -1)) {
          const fnEnd = findMatchingBraceLine(i);
          if (fnEnd === -1) {
            if (ctx && ctx.err) ctx.err('bash: syntax error: unexpected end of file');
            runtime.setErrorLevel(2);
            break;
          }
          bash.functions.set(fnMatch[1], {
            name: fnMatch[1],
            body: lines.slice(i + 1, fnEnd),
            exported: false
          });
          i = fnEnd + 1;
          continue;
        }

        // Single-line if ...; then ...; fi
        const ifSingle = raw.match(/^if\s+([\s\S]+?);\s*then\s+([\s\S]+?);\s*fi$/);
        if (ifSingle) {
          if (await evalCondition(ifSingle[1])) {
            await runtime.executeLine(ifSingle[2], {
              out: ctx ? ctx.out : runtime.printLine,
              err: ctx ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
              inBatch: true,
              suppressPromptEcho: true,
              bashFrame: frame
            });
          }
          i += 1;
          continue;
        }

        // Multi-line if / elif / else / fi
        if (/^if\s+/.test(raw)) {
          const fiIdx = findMatchingBlockEnd(i, /^if\s+/, /^fi$/);
          if (fiIdx === -1) {
            if (ctx && ctx.err) ctx.err('bash: syntax error: expected `fi\'');
            runtime.setErrorLevel(2);
            break;
          }
          // Collect branches
          const branches = [];
          let curCond = raw.replace(/^if\s+/, '').replace(/;\s*then$/, '').trim();
          let curStart = i + 1;
          if (/^then$/.test(stripComment(lines[curStart] || '').trim())) curStart += 1;
          let depth = 0;
          for (let j = curStart; j < fiIdx; j++) {
            const t = stripComment(lines[j]).trim();
            if (/^if\s+/.test(t)) depth += 1;
            else if (/^fi$/.test(t) && depth > 0) depth -= 1;
            else if (depth === 0 && /^elif\s+/.test(t)) {
              branches.push({ cond: curCond, start: curStart, end: j - 1 });
              curCond = t.replace(/^elif\s+/, '').replace(/;\s*then$/, '').trim();
              curStart = j + 1;
              if (/^then$/.test(stripComment(lines[curStart] || '').trim())) curStart += 1;
            } else if (depth === 0 && /^else$/.test(t)) {
              branches.push({ cond: curCond, start: curStart, end: j - 1 });
              curCond = null;
              curStart = j + 1;
            }
          }
          branches.push({ cond: curCond, start: curStart, end: fiIdx - 1 });

          for (let b = 0; b < branches.length; b++) {
            const br = branches[b];
            if (br.cond === null || await evalCondition(br.cond)) {
              await execRange(br.start, br.end, loopCtx);
              break;
            }
          }
          i = fiIdx + 1;
          continue;
        }

        // while / until loops
        if (/^(while|until)\s+/.test(raw)) {
          const isUntil = /^until\s+/.test(raw);
          const doneIdx = findMatchingBlockEnd(i, /^(while|until|for)\s+/, /^done$/);
          if (doneIdx === -1) {
            if (ctx && ctx.err) ctx.err('bash: syntax error: expected `done\'');
            runtime.setErrorLevel(2);
            break;
          }
          const condStr = raw.replace(/^(while|until)\s+/, '').replace(/;\s*do$/, '').trim();
          let bodyStart = i + 1;
          if (/^do$/.test(stripComment(lines[bodyStart] || '').trim())) bodyStart += 1;
          const myLoop = { breakLevels: 0, continueLevels: 0 };
          const prevLoop = frame.loopState;
          frame.loopState = myLoop;
          while (!runtime.isAborted() && !frame.returned && !frame.exitRequested) {
            const ok = await evalCondition(condStr);
            if (isUntil ? ok : !ok) break;
            await execRange(bodyStart, doneIdx - 1, myLoop);
            if (myLoop.breakLevels > 0) {
              myLoop.breakLevels -= 1;
              if (myLoop.breakLevels > 0 && prevLoop) prevLoop.breakLevels = myLoop.breakLevels;
              break;
            }
            if (myLoop.continueLevels > 0) {
              myLoop.continueLevels -= 1;
              if (myLoop.continueLevels > 0 && prevLoop) { prevLoop.continueLevels = myLoop.continueLevels; break; }
            }
          }
          frame.loopState = prevLoop;
          i = doneIdx + 1;
          continue;
        }

        // for x in ...; do ... done
        const forMatch = raw.match(/^for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+([\s\S]*)$/);
        if (forMatch) {
          const doneIdx = findMatchingBlockEnd(i, /^(while|until|for)\s+/, /^done$/);
          if (doneIdx === -1) {
            if (ctx && ctx.err) ctx.err('bash: syntax error: expected `done\'');
            runtime.setErrorLevel(2);
            break;
          }
          const varName = forMatch[1];
          const listRaw = forMatch[2].replace(/;\s*do$/, '').trim();
          const expandedList = expandPosixVars(listRaw, bash, runtime);
          const items = Parser.tokenizeCommand(expandedList);
          let bodyStart = i + 1;
          if (/^do$/.test(stripComment(lines[bodyStart] || '').trim())) bodyStart += 1;
          const myLoop = { breakLevels: 0, continueLevels: 0 };
          const prevLoop = frame.loopState;
          frame.loopState = myLoop;
          for (let k = 0; k < items.length; k++) {
            if (runtime.isAborted() || frame.returned || frame.exitRequested) break;
            setVarValue(bash, runtime, varName, items[k]);
            await execRange(bodyStart, doneIdx - 1, myLoop);
            if (myLoop.breakLevels > 0) {
              myLoop.breakLevels -= 1;
              if (myLoop.breakLevels > 0 && prevLoop) prevLoop.breakLevels = myLoop.breakLevels;
              break;
            }
            if (myLoop.continueLevels > 0) {
              myLoop.continueLevels -= 1;
              if (myLoop.continueLevels > 0 && prevLoop) { prevLoop.continueLevels = myLoop.continueLevels; break; }
            }
          }
          frame.loopState = prevLoop;
          i = doneIdx + 1;
          continue;
        }

        // case word in ... esac
        const caseMatch = raw.match(/^case\s+([\s\S]+?)\s+in$/);
        if (caseMatch) {
          const esacIdx = findMatchingBlockEnd(i, /^case\s+/, /^esac$/);
          if (esacIdx === -1) {
            if (ctx && ctx.err) ctx.err('bash: syntax error: expected `esac\'');
            runtime.setErrorLevel(2);
            break;
          }
          const word = Parser.tokenizeCommand(expandPosixVars(caseMatch[1], bash, runtime)).join(' ');
          let matched = false;
          for (let j = i + 1; j < esacIdx; j++) {
            const t = stripComment(lines[j]).trim();
            if (!t || t === ';;') continue;
            const patMatch = t.match(/^([^)]+)\)\s*([\s\S]*)$/);
            if (patMatch) {
              const pats = patMatch[1].split('|').map(function (p) { return p.trim(); });
              const hit = pats.some(function (p) { return bashGlobMatch(word, p, bash.shopts.nocasematch); });
              if (hit && !matched) {
                matched = true;
                const rest = patMatch[2].replace(/;;\s*$/, '').trim();
                if (rest) {
                  await runtime.executeLine(rest, {
                    out: ctx ? ctx.out : runtime.printLine,
                    err: ctx ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
                    inBatch: true,
                    suppressPromptEcho: true,
                    bashFrame: frame
                  });
                }
                if (patMatch[2].indexOf(';;') !== -1) break;
                for (let m = j + 1; m < esacIdx; m++) {
                  const mt = stripComment(lines[m]).trim();
                  if (mt === ';;') break;
                  const cleaned = mt.replace(/;;\s*$/, '').trim();
                  if (cleaned) {
                    await runtime.executeLine(cleaned, {
                      out: ctx ? ctx.out : runtime.printLine,
                      err: ctx ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
                      inBatch: true,
                      suppressPromptEcho: true,
                      bashFrame: frame
                    });
                  }
                  if (mt.indexOf(';;') !== -1) break;
                }
                break;
              }
            }
          }
          i = esacIdx + 1;
          continue;
        }

        // [[ ... ]] standalone
        const dblBracket = raw.match(/^\[\[\s+([\s\S]+?)\s+\]\]$/);
        if (dblBracket) {
          const ok = await evalCondition(raw);
          runtime.setErrorLevel(ok ? 0 : 1);
          i += 1;
          continue;
        }

        // Variable assignment: NAME=value
        const assignMatch = raw.match(/^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/);
        if (assignMatch && raw.indexOf(' ') === -1 || (assignMatch && /^["']/.test(assignMatch[2]))) {
          const expandedVal = expandPosixVars(assignMatch[2], bash, runtime);
          const unq = Parser.tokenizeCommand(expandedVal);
          const val = unq.length ? unq.join(' ') : '';
          const res = setVarValue(bash, runtime, assignMatch[1], val);
          if (!res.ok && ctx && ctx.err) {
            ctx.err('bash: ' + res.error);
            runtime.setErrorLevel(1);
          }
          i += 1;
          continue;
        }

        // ! pipeline negation
        let negate = false;
        let cmdLine = raw;
        if (/^!\s+/.test(cmdLine)) {
          negate = true;
          cmdLine = cmdLine.slice(2).trim();
        }

        // time prefix
        let timed = false;
        if (/^time\s+/.test(cmdLine)) {
          timed = true;
          cmdLine = cmdLine.slice(5).trim();
        }

        const t0 = timed ? nowMs() : 0;
        await runtime.executeLine(cmdLine, {
          out: ctx ? ctx.out : runtime.printLine,
          err: ctx ? ctx.err : function (l) { runtime.printLine(l, 'is-err'); },
          inBatch: true,
          suppressPromptEcho: true,
          bashFrame: frame
        });
        if (negate) runtime.setErrorLevel(runtime.getErrorLevel() === 0 ? 1 : 0);
        if (timed && ctx && ctx.out) {
          const elapsed = nowMs() - t0;
          ctx.out('real\t' + formatPosixTime(elapsed));
          ctx.out('user\t' + formatPosixTime(elapsed));
          ctx.out('sys\t0m0.000s');
        }
        if (bash.options.errexit && runtime.getErrorLevel() !== 0 && !frame.returned) {
          frame.exitRequested = true;
          frame.exitCode = runtime.getErrorLevel();
          break;
        }
        i += 1;
      }
    }

    try {
      await execRange(0, lines.length - 1, null);
    } finally {
      if (frame.returned) {
        runtime.setErrorLevel(frame.returnCode);
        await fireTrap(bash, runtime, 'RETURN', ctx);
      }
      bash.callStack.pop();
      if (!isSource && frame.exitRequested && !options.isFunction) {
        await fireTrap(bash, runtime, 'EXIT', ctx);
      }
    }
    return frame.returned ? frame.returnCode : (frame.exitRequested ? frame.exitCode : runtime.getErrorLevel());
  }

  // ------------------------------------------------------------------
  // Built-in Registration
  // ------------------------------------------------------------------
  function registerBashCommands(runtime, helpers) {
    const bash = runtime.bash;
    const fs = runtime.fs;
    const state = runtime.state;
    const env = runtime.env;
    const register = helpers.register;
    const setErrorLevel = runtime.setErrorLevel;
    const updatePromptFn = runtime.updatePrompt;
    const readTextFromPath = runtime.fetchFileText;
    const promptInteractiveFn = helpers.promptInteractive;
    const requestParentActionFn = helpers.requestParentAction;
    const sendParentActionFn = helpers.sendParentAction;
    const findExecutableInPath = helpers.findExecutableInPath;

    // --------------------------------------------------------------
    // Phase 1: Navigation, Aliases, Echo, :, History, Help, Type
    // --------------------------------------------------------------
    register({
      name: ':',
      group: 'bash',
      summary: 'Null command; expands arguments and returns exit status 0.',
      usage: ': [arguments]',
      run: function () { setErrorLevel(0); }
    });

    register({
      name: 'pwd',
      group: 'nav',
      summary: 'Print the current working directory (-L logical, -P physical).',
      usage: 'pwd [-L | -P]',
      run: function (args, ctx) {
        let physical = false;
        args.forEach(function (a) {
          if (a === '-P') physical = true;
          else if (a === '-L') physical = false;
        });
        if (physical) {
          ctx.out(fs.resolvePath(state.cwd, '/'));
        } else {
          ctx.out(state.cwd);
        }
      }
    });

    register({
      name: 'cd',
      aliases: ['chdir'],
      group: 'nav',
      summary: 'Change the shell working directory (-L, -P, -, CDPATH, /d).',
      usage: 'cd [-L | -P] [/d] [dir | -]',
      run: function (args, ctx) {
        let physical = false;
        const rest = [];
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (a === '/d' || a === '/D') continue;
          if (a === '-P') { physical = true; continue; }
          if (a === '-L') { physical = false; continue; }
          if (a === '--') { rest.push.apply(rest, args.slice(i + 1)); break; }
          rest.push(a);
        }
        let targetArg = rest[0];
        let printNew = false;
        if (!targetArg) {
          targetArg = '/';
        } else if (targetArg === '-') {
          targetArg = bash.oldPwd || '/';
          printNew = true;
        }
        let next = physical ? fs.resolvePath(targetArg, state.cwd) : fs.resolvePath(targetArg, state.cwd);
        if (!fs.isDir(next) && targetArg && !/^[\\/]/.test(targetArg) && targetArg.indexOf('.') !== 0) {
          const cdpath = getVarValue(bash, runtime, 'CDPATH') || '';
          const parts = cdpath.split(':').filter(Boolean);
          for (let i = 0; i < parts.length; i++) {
            const candidate = fs.resolvePath(fs.joinPath(fs.resolvePath(parts[i], '/'), targetArg), '/');
            if (fs.isDir(candidate)) {
              next = candidate;
              printNew = true;
              break;
            }
          }
        }
        if (!fs.isDir(next)) {
          ctx.err('cd: ' + targetArg + ': No such directory');
          setErrorLevel(1);
          return;
        }
        bash.oldPwd = state.cwd;
        state.cwd = next;
        env.set('PWD', next);
        env.set('OLDPWD', bash.oldPwd);
        if (printNew) ctx.out(next);
        updatePromptFn();
      }
    });

    function formatDirStack(opts) {
      const o = opts || {};
      const all = [state.cwd].concat(state.dirStack.slice().reverse());
      if (o.verbose) return all.map(function (d, i) { return ' ' + i + '  ' + d; });
      if (o.perLine) return all;
      return [all.join(' ')];
    }

    register({
      name: 'pushd',
      group: 'files',
      summary: 'Adds a directory to the directory stack and changes to it.',
      usage: 'pushd [-n] [+N | -N | dir]',
      run: function (args, ctx) {
        let noCd = false;
        const rest = [];
        args.forEach(function (a) {
          if (a === '-n') noCd = true;
          else rest.push(a);
        });
        if (rest.length === 0) {
          if (state.dirStack.length === 0) {
            ctx.err('pushd: no other directory');
            setErrorLevel(1);
            return;
          }
          const top = state.dirStack.pop();
          state.dirStack.push(state.cwd);
          if (!noCd) {
            bash.oldPwd = state.cwd;
            state.cwd = top;
            updatePromptFn();
          }
          ctx.out(formatDirStack()[0]);
          return;
        }
        if (/^[+-]\d+$/.test(rest[0])) {
          const all = [state.cwd].concat(state.dirStack.slice().reverse());
          const n = parseInt(rest[0].slice(1), 10);
          const idx = rest[0][0] === '+' ? n : (all.length - 1 - n);
          if (idx < 0 || idx >= all.length) {
            ctx.err('pushd: ' + rest[0] + ': directory stack index out of range');
            setErrorLevel(1);
            return;
          }
          const rotated = all.slice(idx).concat(all.slice(0, idx));
          state.dirStack = rotated.slice(1).reverse();
          if (!noCd) {
            bash.oldPwd = state.cwd;
            state.cwd = rotated[0];
            updatePromptFn();
          }
          ctx.out(formatDirStack()[0]);
          return;
        }
        const target = fs.resolvePath(rest[0], state.cwd);
        if (!fs.isDir(target)) {
          ctx.err('pushd: ' + rest[0] + ': No such file or directory');
          setErrorLevel(1);
          return;
        }
        if (noCd) {
          state.dirStack.push(target);
        } else {
          state.dirStack.push(state.cwd);
          bash.oldPwd = state.cwd;
          state.cwd = target;
          updatePromptFn();
        }
        ctx.out(formatDirStack()[0]);
      }
    });

    register({
      name: 'popd',
      group: 'files',
      summary: 'Removes a directory from the directory stack.',
      usage: 'popd [-n] [+N | -N]',
      run: function (args, ctx) {
        let noCd = false;
        const rest = [];
        args.forEach(function (a) {
          if (a === '-n') noCd = true;
          else rest.push(a);
        });
        if (state.dirStack.length === 0) {
          ctx.err('popd: directory stack empty');
          setErrorLevel(1);
          return;
        }
        if (rest[0] && /^[+-]\d+$/.test(rest[0])) {
          const all = [state.cwd].concat(state.dirStack.slice().reverse());
          const n = parseInt(rest[0].slice(1), 10);
          const idx = rest[0][0] === '+' ? n : (all.length - 1 - n);
          if (idx < 0 || idx >= all.length) {
            ctx.err('popd: ' + rest[0] + ': directory stack index out of range');
            setErrorLevel(1);
            return;
          }
          all.splice(idx, 1);
          if (!noCd && idx === 0) {
            bash.oldPwd = state.cwd;
            state.cwd = all[0] || '/';
            updatePromptFn();
          }
          state.dirStack = all.slice(1).reverse();
          ctx.out(formatDirStack()[0]);
          return;
        }
        const prev = state.dirStack.pop();
        if (!noCd && prev && fs.isDir(prev)) {
          bash.oldPwd = state.cwd;
          state.cwd = prev;
          updatePromptFn();
        }
        ctx.out(formatDirStack()[0]);
      }
    });

    register({
      name: 'dirs',
      group: 'bash',
      summary: 'Display the directory stack.',
      usage: 'dirs [-clpv] [+N | -N]',
      run: function (args, ctx) {
        let perLine = false;
        let verbose = false;
        let indexArg = null;
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (/^[+-]\d+$/.test(a)) { indexArg = a; continue; }
          if (a.startsWith('-') && a.length > 1) {
            for (let j = 1; j < a.length; j++) {
              const f = a[j];
              if (f === 'c') { state.dirStack = []; return; }
              else if (f === 'p') perLine = true;
              else if (f === 'v') { verbose = true; perLine = true; }
              else if (f === 'l') { /* paths are already long */ }
            }
          }
        }
        if (indexArg) {
          const all = [state.cwd].concat(state.dirStack.slice().reverse());
          const n = parseInt(indexArg.slice(1), 10);
          const idx = indexArg[0] === '+' ? n : (all.length - 1 - n);
          if (idx < 0 || idx >= all.length) {
            ctx.err('dirs: ' + indexArg + ': directory stack index out of range');
            setErrorLevel(1);
            return;
          }
          ctx.out(all[idx]);
          return;
        }
        formatDirStack({ perLine: perLine, verbose: verbose }).forEach(function (l) { ctx.out(l); });
      }
    });

    register({
      name: 'alias',
      group: 'bash',
      summary: 'Define or display Bash aliases.',
      usage: 'alias [-p] [name[=value] ...]',
      run: function (args, ctx) {
        const list = args.filter(function (a) { return a !== '-p'; });
        if (list.length === 0) {
          Array.from(bash.aliases.keys()).sort().forEach(function (k) {
            ctx.out('alias ' + k + '=' + shellQuote(bash.aliases.get(k)));
          });
          return;
        }
        let exitCode = 0;
        list.forEach(function (item) {
          const eq = item.indexOf('=');
          if (eq === -1) {
            if (bash.aliases.has(item)) {
              ctx.out('alias ' + item + '=' + shellQuote(bash.aliases.get(item)));
            } else {
              ctx.err('alias: ' + item + ': not found');
              exitCode = 1;
            }
          } else {
            const name = item.slice(0, eq);
            const val = item.slice(eq + 1);
            bash.aliases.set(name, val);
          }
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'unalias',
      group: 'bash',
      summary: 'Remove each name from the list of defined aliases.',
      usage: 'unalias [-a] name [name ...]',
      run: function (args, ctx) {
        if (args.indexOf('-a') !== -1) {
          bash.aliases.clear();
          return;
        }
        if (args.length === 0) {
          ctx.err('unalias: usage: unalias [-a] name [name ...]');
          setErrorLevel(2);
          return;
        }
        let exitCode = 0;
        args.forEach(function (name) {
          if (!bash.aliases.delete(name)) {
            ctx.err('unalias: ' + name + ': not found');
            exitCode = 1;
          }
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'echo',
      group: 'core',
      summary: 'Display a line of text (-n, -e, -E) or toggle CMD echoing (on/off).',
      usage: 'echo [-neE] [arg ...] | echo [on | off]',
      run: function (args, ctx) {
        const raw = String(ctx.rawArgs || '');
        if (raw === '.' || raw === '(') {
          ctx.out('');
          return;
        }
        let noNewline = false;
        let interpretEsc = false;
        let idx = 0;
        while (idx < args.length && /^-[neE]+$/.test(args[idx])) {
          for (let j = 1; j < args[idx].length; j++) {
            const f = args[idx][j];
            if (f === 'n') noNewline = true;
            else if (f === 'e') interpretEsc = true;
            else if (f === 'E') interpretEsc = false;
          }
          idx += 1;
        }
        const rest = args.slice(idx);
        if (idx === 0) {
          if (rest.length === 0) {
            ctx.out(ctx.inBatch ? ('ECHO is ' + (state.echoOn ? 'on' : 'off') + '.') : '');
            return;
          }
          if (rest.length === 1) {
            const lower = rest[0].toLowerCase();
            if (lower === 'on') { state.echoOn = true; return; }
            if (lower === 'off') { state.echoOn = false; return; }
          }
        }
        let text = rest.join(' ');
        if (interpretEsc) {
          text = decodeEscapes(text, true).text;
        }
        if (noNewline) {
          ctx.out(text, undefined, { noNewline: true });
        } else {
          ctx.out(text);
        }
      }
    });

    register({
      name: 'history',
      group: 'core',
      summary: 'Display or manipulate the command history list.',
      usage: 'history [-c] [-d offset] [-s arg...] [-p arg...] [-r|-w|-a|-n [file]] [n]',
      run: async function (args, ctx) {
        if (args.length === 0) {
          state.cmdHistory.forEach(function (entry, i) {
            ctx.out(String(i + 1).padStart(4, ' ') + '  ' + entry);
          });
          return;
        }
        const first = args[0];
        if (first === '-c') { state.cmdHistory = []; return; }
        if (first === '-d') {
          let offset = parseInt(args[1], 10);
          if (Number.isNaN(offset)) { ctx.err('history: -d: numeric argument required'); setErrorLevel(1); return; }
          if (offset < 0) offset = state.cmdHistory.length + offset + 1;
          if (offset < 1 || offset > state.cmdHistory.length) {
            ctx.err('history: ' + args[1] + ': history position out of range');
            setErrorLevel(1);
            return;
          }
          state.cmdHistory.splice(offset - 1, 1);
          return;
        }
        if (first === '-s') {
          const line = args.slice(1).join(' ');
          if (line) state.cmdHistory.push(line);
          return;
        }
        if (first === '-p') {
          args.slice(1).forEach(function (a) { ctx.out(a); });
          return;
        }
        if (first === '-w' || first === '-a') {
          const fileArg = args[1] || getVarValue(bash, runtime, 'HISTFILE') || '~/.bash_history';
          const abs = fs.resolvePath(fileArg, state.cwd);
          const content = state.cmdHistory.join('\n') + (state.cmdHistory.length ? '\n' : '');
          const res = fs.writeFile(abs, content, first === '-a' || bash.shopts.histappend);
          if (!res.ok) { ctx.err('history: ' + res.error); setErrorLevel(1); }
          return;
        }
        if (first === '-r' || first === '-n') {
          const fileArg = args[1] || getVarValue(bash, runtime, 'HISTFILE') || '~/.bash_history';
          const abs = fs.resolvePath(fileArg, state.cwd);
          if (!fs.isFile(abs)) { setErrorLevel(1); return; }
          try {
            const text = await readTextFromPath(abs);
            const lines = text.split(/\r?\n/).filter(Boolean);
            lines.forEach(function (l) { state.cmdHistory.push(l); });
          } catch (err) {
            ctx.err('history: ' + (err && err.message ? err.message : String(err)));
            setErrorLevel(1);
          }
          return;
        }
        if (/^\d+$/.test(first)) {
          const n = parseInt(first, 10);
          const start = Math.max(0, state.cmdHistory.length - n);
          for (let i = start; i < state.cmdHistory.length; i++) {
            ctx.out(String(i + 1).padStart(4, ' ') + '  ' + state.cmdHistory[i]);
          }
          return;
        }
        state.cmdHistory.forEach(function (entry, i) {
          ctx.out(String(i + 1).padStart(4, ' ') + '  ' + entry);
        });
      }
    });

    function describeCommand(name) {
      const lower = name.toLowerCase();
      if (bash.aliases.has(name)) return { kind: 'alias', text: name + ' is aliased to `' + bash.aliases.get(name) + "'", path: null };
      if (RESERVED_WORDS.has(name)) return { kind: 'keyword', text: name + ' is a shell keyword', path: null };
      if (bash.functions.has(name)) return { kind: 'function', text: name + ' is a function', path: null };
      if (runtime.registry[lower] && !bash.disabledBuiltins.has(lower)) {
        return { kind: 'builtin', text: name + ' is a shell builtin', path: null };
      }
      const p = findExecutableInPath(name);
      if (p) return { kind: 'file', text: name + ' is ' + p, path: p };
      return null;
    }

    register({
      name: 'type',
      group: 'files',
      summary: 'Displays file contents (CMD) or describes command type (Bash -aftpP).',
      usage: 'type <file> | type [-aftpP] name [name ...]',
      run: async function (args, ctx) {
        let modeAll = false;
        let modeType = false;
        let modePath = false;
        let modeForcePath = false;
        let noFunc = false;
        let hasBashFlag = false;
        const rest = [];
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (a === '--') { rest.push.apply(rest, args.slice(i + 1)); break; }
          if (/^-[aftpP]+$/.test(a)) {
            hasBashFlag = true;
            for (let j = 1; j < a.length; j++) {
              const f = a[j];
              if (f === 'a') modeAll = true;
              else if (f === 't') modeType = true;
              else if (f === 'p') modePath = true;
              else if (f === 'P') modeForcePath = true;
              else if (f === 'f') noFunc = true;
            }
          } else {
            rest.push(a);
          }
        }
        if (rest.length === 0) {
          ctx.err('The syntax of the command is incorrect.');
          setErrorLevel(1);
          return;
        }
        // Argument-aware CMD vs Bash conflict resolution
        if (!hasBashFlag && !bash.shopts.bash_mode && rest.length === 1) {
          const abs = fs.resolvePath(rest[0], state.cwd);
          if (fs.isFile(abs)) {
            try {
              const text = await readTextFromPath(abs);
              const lines = text.split(/\r?\n/);
              if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
              lines.forEach(function (l) { ctx.out(l); });
            } catch (err) {
              ctx.err(err && err.message ? err.message : String(err));
              setErrorLevel(1);
            }
            return;
          }
        }
        let exitCode = 0;
        rest.forEach(function (name) {
          const hits = [];
          const lower = name.toLowerCase();
          if (bash.aliases.has(name) && !modeForcePath) {
            hits.push({ kind: 'alias', text: name + ' is aliased to `' + bash.aliases.get(name) + "'", path: null });
          }
          if (RESERVED_WORDS.has(name) && !modeForcePath) {
            hits.push({ kind: 'keyword', text: name + ' is a shell keyword', path: null });
          }
          if (!noFunc && bash.functions.has(name) && !modeForcePath) {
            hits.push({ kind: 'function', text: name + ' is a function', path: null });
          }
          if (runtime.registry[lower] && !bash.disabledBuiltins.has(lower) && !modeForcePath) {
            hits.push({ kind: 'builtin', text: name + ' is a shell builtin', path: null });
          }
          const exePath = findExecutableInPath(name);
          if (exePath) hits.push({ kind: 'file', text: name + ' is ' + exePath, path: exePath });

          if (hits.length === 0) {
            if (!modeType && !modePath && !modeForcePath) ctx.err('type: ' + name + ': not found');
            exitCode = 1;
            return;
          }
          const list = modeAll ? hits : [hits[0]];
          list.forEach(function (h) {
            if (modeType) ctx.out(h.kind);
            else if (modePath || modeForcePath) { if (h.path) ctx.out(h.path); }
            else ctx.out(h.text);
          });
        });
        setErrorLevel(exitCode);
      }
    });

    // --------------------------------------------------------------
    // Phase 2: Variables, Environment & Options
    // --------------------------------------------------------------
    function handleDeclare(args, ctx, opts) {
      const o = opts || {};
      const isLocal = Boolean(o.isLocal);
      if (isLocal && bash.callStack.length === 0) {
        ctx.err('local: can only be used in a function');
        setErrorLevel(1);
        return;
      }
      const attrs = {};
      let printMode = false;
      let funcMode = false;
      let funcNamesOnly = false;
      let globalOnly = false;
      const items = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--') { items.push.apply(items, args.slice(i + 1)); break; }
        if (/^[+-][aAilurxnfpFg]+$/.test(a)) {
          const val = a[0] === '-';
          for (let j = 1; j < a.length; j++) {
            const f = a[j];
            if (f === 'a') attrs.arrayType = val ? 'indexed' : null;
            else if (f === 'A') attrs.arrayType = val ? 'assoc' : null;
            else if (f === 'i') attrs.integer = val;
            else if (f === 'l') attrs.lowercase = val;
            else if (f === 'u') attrs.uppercase = val;
            else if (f === 'r') attrs.readonly = val;
            else if (f === 'x') attrs.exported = val;
            else if (f === 'n') attrs.nameref = val;
            else if (f === 'p') printMode = true;
            else if (f === 'f') funcMode = true;
            else if (f === 'F') { funcMode = true; funcNamesOnly = true; }
            else if (f === 'g') globalOnly = true;
          }
        } else if (/^[A-Za-z_][A-Za-z0-9_]*=\(/.test(a) && a.slice(-1) !== ')') {
          let joined = a;
          while (i + 1 < args.length) {
            i += 1;
            joined += ' ' + args[i];
            if (args[i].slice(-1) === ')') break;
          }
          items.push(joined);
        } else {
          items.push(a);
        }
      }
      if (funcMode) {
        const names = items.length ? items : Array.from(bash.functions.keys()).sort();
        names.forEach(function (n) {
          const fn = bash.functions.get(n);
          if (!fn) { setErrorLevel(1); return; }
          if (funcNamesOnly) ctx.out('declare -f ' + n);
          else {
            ctx.out(n + ' ()');
            ctx.out('{');
            fn.body.forEach(function (l) { ctx.out('    ' + l); });
            ctx.out('}');
          }
        });
        return;
      }
      if (items.length === 0 || (printMode && items.every(function (it) { return it.indexOf('=') === -1; }))) {
        const keys = items.length ? items : Array.from(bash.vars.keys()).sort();
        keys.forEach(function (k) {
          const entry = findVarEntry(bash, k);
          if (!entry) {
            if (items.length) { ctx.err('declare: ' + k + ': not found'); setErrorLevel(1); }
            return;
          }
          const d = entry.desc;
          let fl = '';
          if (d.arrayType === 'indexed') fl += 'a';
          if (d.arrayType === 'assoc') fl += 'A';
          if (d.integer) fl += 'i';
          if (d.lowercase) fl += 'l';
          if (d.nameref) fl += 'n';
          if (d.readonly) fl += 'r';
          if (d.uppercase) fl += 'u';
          if (d.exported) fl += 'x';
          if (!fl) fl = '-';
          let valStr;
          if (Array.isArray(d.value)) {
            valStr = '(' + d.value.map(function (v, idx) { return v !== undefined ? '[' + idx + ']="' + v + '"' : ''; }).filter(Boolean).join(' ') + ')';
          } else if (d.value instanceof Map) {
            const pairs = [];
            d.value.forEach(function (v, key) { pairs.push('[' + key + ']="' + v + '"'); });
            valStr = '(' + pairs.join(' ') + ')';
          } else {
            valStr = '"' + String(d.value) + '"';
          }
          ctx.out('declare -' + fl + ' ' + k + '=' + valStr);
        });
        return;
      }
      let exitCode = 0;
      items.forEach(function (item) {
        const eq = item.indexOf('=');
        const name = eq === -1 ? item : item.slice(0, eq);
        const val = eq === -1 ? undefined : item.slice(eq + 1);
        let finalVal = val;
        if (attrs.arrayType === 'indexed' && val === undefined) finalVal = [];
        if (attrs.arrayType === 'assoc' && val === undefined) finalVal = new Map();
        const arrInitMatch = val !== undefined && val.match(/^\(([\s\S]*)\)$/);
        if (arrInitMatch) {
          const inner = arrInitMatch[1].trim();
          if (attrs.arrayType === 'assoc') {
            const m = new Map();
            Parser.tokenizeCommand(inner).forEach(function (tok) {
              const kv = tok.match(/^\[([^\]]+)\]=(.*)$/);
              if (kv) m.set(kv[1], kv[2]);
            });
            finalVal = m;
          } else {
            finalVal = inner ? Parser.tokenizeCommand(inner) : [];
            attrs.arrayType = 'indexed';
          }
        }
        const res = setVarValue(bash, runtime, name, finalVal, {
          local: isLocal && !globalOnly,
          globalOnly: globalOnly,
          attrs: attrs,
          noNameref: Boolean(attrs.nameref)
        });
        if (!res.ok) {
          ctx.err('declare: ' + res.error);
          exitCode = 1;
        }
      });
      setErrorLevel(exitCode);
    }

    register({
      name: 'declare',
      group: 'bash',
      summary: 'Set variable values and attributes.',
      usage: 'declare [-aAfFilnruxgp] [name[=value] ...]',
      run: function (args, ctx) { handleDeclare(args, ctx); }
    });
    register({
      name: 'typeset',
      group: 'bash',
      summary: 'Synonym for declare.',
      usage: 'typeset [-aAfFilnruxgp] [name[=value] ...]',
      run: function (args, ctx) { handleDeclare(args, ctx); }
    });
    register({
      name: 'local',
      group: 'bash',
      summary: 'Define local variables inside a function.',
      usage: 'local [option] name[=value] ...',
      run: function (args, ctx) { handleDeclare(args, ctx, { isLocal: true }); }
    });

    register({
      name: 'export',
      group: 'bash',
      summary: 'Set export attribute for shell variables.',
      usage: 'export [-fn] [name[=value] ...] | export -p',
      run: function (args, ctx) {
        let remove = false;
        let funcMode = false;
        let printMode = false;
        const items = [];
        args.forEach(function (a) {
          if (a === '-n') remove = true;
          else if (a === '-f') funcMode = true;
          else if (a === '-p') printMode = true;
          else items.push(a);
        });
        if (items.length === 0 || printMode) {
          const out = [];
          bash.vars.forEach(function (d, k) {
            if (d.exported) out.push('declare -x ' + k + '="' + String(d.value) + '"');
          });
          env.forEach(function (v, k) {
            if (!bash.vars.has(k)) out.push('declare -x ' + k + '="' + String(v) + '"');
          });
          out.sort().forEach(function (l) { ctx.out(l); });
          return;
        }
        if (funcMode) {
          items.forEach(function (n) {
            const fn = bash.functions.get(n);
            if (fn) fn.exported = !remove;
          });
          return;
        }
        let exitCode = 0;
        items.forEach(function (item) {
          const eq = item.indexOf('=');
          const name = eq === -1 ? item : item.slice(0, eq);
          const val = eq === -1 ? undefined : item.slice(eq + 1);
          const res = setVarValue(bash, runtime, name, val, { attrs: { exported: !remove } });
          if (!res.ok) { ctx.err('export: ' + res.error); exitCode = 1; }
          if (remove) env.delete(name.toUpperCase());
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'readonly',
      group: 'bash',
      summary: 'Mark shell variables as unchangeable.',
      usage: 'readonly [-aAf] [name[=value] ...] | readonly -p',
      run: function (args, ctx) {
        const items = args.filter(function (a) { return !/^-[aAfp]+$/.test(a); });
        if (items.length === 0 || args.indexOf('-p') !== -1) {
          Array.from(bash.vars.keys()).sort().forEach(function (k) {
            const d = bash.vars.get(k);
            if (d.readonly) ctx.out('declare -r ' + k + '="' + String(d.value) + '"');
          });
          return;
        }
        let exitCode = 0;
        items.forEach(function (item) {
          const eq = item.indexOf('=');
          const name = eq === -1 ? item : item.slice(0, eq);
          const val = eq === -1 ? undefined : item.slice(eq + 1);
          const res = setVarValue(bash, runtime, name, val, { attrs: { readonly: true } });
          if (!res.ok) { ctx.err('readonly: ' + res.error); exitCode = 1; }
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'unset',
      group: 'bash',
      summary: 'Unset values and attributes of shell variables and functions.',
      usage: 'unset [-fv] [-n] [name ...]',
      run: function (args, ctx) {
        let funcMode = false;
        let noNameref = false;
        const items = [];
        args.forEach(function (a) {
          if (a === '-f') funcMode = true;
          else if (a === '-v') funcMode = false;
          else if (a === '-n') noNameref = true;
          else items.push(a);
        });
        let exitCode = 0;
        items.forEach(function (name) {
          if (funcMode) {
            bash.functions.delete(name);
            return;
          }
          const arrMatch = name.match(/^([A-Za-z_][A-Za-z0-9_]*)\[([^\]]+)\]$/);
          if (arrMatch) {
            const entry = findVarEntry(bash, noNameref ? arrMatch[1] : resolveNameref(bash, arrMatch[1]));
            if (!entry) return;
            if (entry.desc.readonly) { ctx.err('unset: ' + name + ': cannot unset: readonly variable'); exitCode = 1; return; }
            if (entry.desc.value instanceof Map) entry.desc.value.delete(arrMatch[2]);
            else if (Array.isArray(entry.desc.value)) delete entry.desc.value[parseInt(arrMatch[2], 10)];
            return;
          }
          const target = noNameref ? name : resolveNameref(bash, name);
          const entry = findVarEntry(bash, target);
          if (entry && entry.desc.readonly) {
            ctx.err('unset: ' + target + ': cannot unset: readonly variable');
            exitCode = 1;
            return;
          }
          if (entry) entry.map.delete(target);
          env.delete(target);
          env.delete(target.toUpperCase());
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'let',
      group: 'bash',
      summary: 'Evaluate arithmetic expressions.',
      usage: 'let arg [arg ...]',
      run: function (args, ctx) {
        if (args.length === 0) {
          ctx.err('let: expression expected');
          setErrorLevel(1);
          return;
        }
        try {
          let last = 0;
          for (let i = 0; i < args.length; i++) {
            last = Parser.evalArithmetic(args[i], env, makeArithHooks(bash, runtime));
          }
          setErrorLevel(last === 0 ? 1 : 0);
        } catch (err) {
          ctx.err('let: ' + (err && err.message ? err.message : String(err)));
          setErrorLevel(1);
        }
      }
    });

    register({
      name: 'shopt',
      group: 'bash',
      summary: 'Set and unset shell options.',
      usage: 'shopt [-pqsu] [-o] [optname ...]',
      run: function (args, ctx) {
        let modeSet = false;
        let modeUnset = false;
        let quiet = false;
        let printMode = false;
        let optO = false;
        const names = [];
        args.forEach(function (a) {
          if (/^-[pqsuo]+$/.test(a)) {
            for (let j = 1; j < a.length; j++) {
              const f = a[j];
              if (f === 's') modeSet = true;
              else if (f === 'u') modeUnset = true;
              else if (f === 'q') quiet = true;
              else if (f === 'p') printMode = true;
              else if (f === 'o') optO = true;
            }
          } else {
            names.push(a);
          }
        });
        const store = optO ? bash.options : bash.shopts;
        if (modeSet || modeUnset) {
          let exitCode = 0;
          names.forEach(function (n) {
            if (!Object.prototype.hasOwnProperty.call(store, n)) {
              ctx.err('shopt: ' + n + ': invalid shell option name');
              exitCode = 1;
              return;
            }
            store[n] = modeSet;
          });
          setErrorLevel(exitCode);
          return;
        }
        const list = names.length ? names : Object.keys(store).sort();
        let allOn = true;
        list.forEach(function (n) {
          if (!Object.prototype.hasOwnProperty.call(store, n)) {
            if (!quiet) ctx.err('shopt: ' + n + ': invalid shell option name');
            allOn = false;
            return;
          }
          const on = Boolean(store[n]);
          if (!on) allOn = false;
          if (!quiet) {
            if (printMode) ctx.out((optO ? 'set ' + (on ? '-o ' : '+o ') : 'shopt ' + (on ? '-s ' : '-u ')) + n);
            else ctx.out(n.padEnd(20, ' ') + (on ? 'on' : 'off'));
          }
        });
        setErrorLevel(allOn ? 0 : 1);
      }
    });

    // --------------------------------------------------------------
    // Phase 3: printf, read, mapfile, readarray, test, [
    // --------------------------------------------------------------
    register({
      name: 'printf',
      group: 'bash',
      summary: 'Formats and prints arguments.',
      usage: 'printf [-v var] format [arguments]',
      run: function (args, ctx) {
        let targetVar = null;
        let idx = 0;
        if (args[0] === '-v' && args[1]) {
          targetVar = args[1];
          idx = 2;
        }
        const fmt = args[idx];
        if (fmt === undefined) {
          ctx.err('printf: usage: printf [-v var] format [arguments]');
          setErrorLevel(2);
          return;
        }
        const result = formatPrintf(fmt, args.slice(idx + 1));
        if (targetVar) {
          const res = setVarValue(bash, runtime, targetVar, result);
          if (!res.ok) { ctx.err('printf: ' + res.error); setErrorLevel(1); }
          return;
        }
        const lines = result.split('\n');
        if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
        lines.forEach(function (l) { ctx.out(l); });
      }
    });

    register({
      name: 'read',
      group: 'bash',
      summary: 'Read a line from standard input or interactive prompt.',
      usage: 'read [-ers] [-a array] [-d delim] [-n nchars] [-p prompt] [-t timeout] [name ...]',
      run: async function (args, ctx) {
        let raw = false;
        let promptText = '';
        let nchars = null;
        let delim = '\n';
        let timeoutMs = null;
        let arrayName = null;
        let silent = false;
        const names = [];
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (a === '-r') raw = true;
          else if (a === '-s') silent = true;
          else if (a === '-p' && i + 1 < args.length) promptText = args[++i];
          else if ((a === '-n' || a === '-N') && i + 1 < args.length) nchars = parseInt(args[++i], 10);
          else if (a === '-d' && i + 1 < args.length) delim = args[++i];
          else if (a === '-t' && i + 1 < args.length) timeoutMs = (parseFloat(args[++i]) || 0) * 1000;
          else if (a === '-a' && i + 1 < args.length) arrayName = args[++i];
          else if (a === '-u' && i + 1 < args.length) { i += 1; }
          else if (a === '--') { names.push.apply(names, args.slice(i + 1)); break; }
          else names.push(a);
        }

        let line = null;
        if (Array.isArray(ctx.stdin)) {
          if (ctx.stdin.length === 0) { setErrorLevel(1); return; }
          line = ctx.stdin.shift();
        } else if (promptInteractiveFn) {
          const p = promptInteractiveFn(promptText, { singleKey: nchars === 1, silent: silent });
          if (timeoutMs && timeoutMs > 0) {
            line = await Promise.race([
              p,
              new Promise(function (resolve) { setTimeout(function () { resolve(null); }, timeoutMs); })
            ]);
          } else {
            line = await p;
          }
        }
        if (line === null || line === undefined || state.aborted) {
          setErrorLevel(1);
          return;
        }
        let text = String(line);
        if (delim && delim !== '\n') {
          const dIdx = text.indexOf(delim[0]);
          if (dIdx !== -1) text = text.slice(0, dIdx);
        }
        if (nchars !== null && !Number.isNaN(nchars)) {
          text = text.slice(0, Math.max(0, nchars));
        }
        if (!raw) {
          text = text.replace(/\\(.)/g, '$1');
        }

        if (arrayName) {
          const ifs = getVarValue(bash, runtime, 'IFS');
          const parts = splitByIfs(text, ifs);
          setVarValue(bash, runtime, arrayName, parts, { attrs: { arrayType: 'indexed' } });
          return;
        }
        const targets = names.length ? names : ['REPLY'];
        if (targets.length === 1) {
          setVarValue(bash, runtime, targets[0], text);
          return;
        }
        const ifs = getVarValue(bash, runtime, 'IFS');
        const parts = splitByIfs(text, ifs);
        for (let i = 0; i < targets.length; i++) {
          if (i === targets.length - 1) {
            setVarValue(bash, runtime, targets[i], parts.slice(i).join(' '));
          } else {
            setVarValue(bash, runtime, targets[i], parts[i] !== undefined ? parts[i] : '');
          }
        }
      }
    });

    async function handleMapfile(args, ctx) {
      let stripDelim = false;
      let count = null;
      let origin = 0;
      let skip = 0;
      let delim = '\n';
      let callback = null;
      let quantum = 5000;
      const names = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-t') stripDelim = true;
        else if (a === '-n' && i + 1 < args.length) count = parseInt(args[++i], 10);
        else if (a === '-O' && i + 1 < args.length) origin = parseInt(args[++i], 10) || 0;
        else if (a === '-s' && i + 1 < args.length) skip = parseInt(args[++i], 10) || 0;
        else if (a === '-d' && i + 1 < args.length) delim = args[++i];
        else if (a === '-C' && i + 1 < args.length) callback = args[++i];
        else if (a === '-c' && i + 1 < args.length) quantum = parseInt(args[++i], 10) || 5000;
        else if (a === '--') { names.push.apply(names, args.slice(i + 1)); break; }
        else names.push(a);
      }
      const target = names[0] || 'MAPFILE';
      let lines = [];
      if (Array.isArray(ctx.stdin)) {
        lines = ctx.stdin.slice();
      } else if (promptInteractiveFn) {
        const ans = await promptInteractiveFn('', { lineMode: true });
        if (ans !== null && ans !== undefined && ans !== '') lines = [String(ans)];
      }
      if (delim && delim !== '\n') {
        lines = lines.join('\n').split(delim);
      }
      if (skip > 0) lines = lines.slice(skip);
      if (count !== null && count > 0) lines = lines.slice(0, count);

      const arr = [];
      for (let i = 0; i < lines.length; i++) {
        const val = stripDelim ? lines[i] : lines[i];
        arr[origin + i] = val;
        if (callback && quantum > 0 && i > 0 && i % quantum === 0) {
          await runtime.executeLine(callback + ' ' + (origin + i) + ' ' + shellQuote(val), {
            out: ctx.out, err: ctx.err, inBatch: true, suppressPromptEcho: true
          });
        }
      }
      const res = setVarValue(bash, runtime, target, arr, { attrs: { arrayType: 'indexed' } });
      if (!res.ok) { ctx.err('mapfile: ' + res.error); setErrorLevel(1); }
    }

    register({
      name: 'mapfile',
      group: 'bash',
      summary: 'Read lines from standard input into an indexed array variable.',
      usage: 'mapfile [-d delim] [-n count] [-O origin] [-s count] [-t] [-C callback] [-c quantum] [array]',
      run: handleMapfile
    });
    register({
      name: 'readarray',
      group: 'bash',
      summary: 'Synonym for mapfile.',
      usage: 'readarray [-d delim] [-n count] [-O origin] [-s count] [-t] [array]',
      run: handleMapfile
    });

    register({
      name: 'test',
      group: 'bash',
      summary: 'Evaluate conditional expression.',
      usage: 'test expr',
      run: function (args, ctx) {
        const res = evalTest(args, bash, runtime, { requireBracket: false });
        if (!res.ok && res.error) ctx.err('test: ' + res.error);
        setErrorLevel(res.status);
      }
    });

    register({
      name: '[',
      group: 'bash',
      summary: 'Evaluate conditional expression (requires closing ]).',
      usage: '[ expr ]',
      run: function (args, ctx) {
        const res = evalTest(args, bash, runtime, { requireBracket: true });
        if (!res.ok && res.error) ctx.err(res.error);
        setErrorLevel(res.status);
      }
    });

    // --------------------------------------------------------------
    // Phase 4: Scripting, Flow Control, Traps & Meta-builtins
    // --------------------------------------------------------------
    async function handleSource(args, ctx) {
      if (!args[0]) {
        ctx.err('source: filename argument required');
        setErrorLevel(2);
        return;
      }
      let target = fs.resolvePath(args[0], state.cwd);
      if (!fs.isFile(target) && args[0].indexOf('/') === -1) {
        const found = findExecutableInPath(args[0]);
        if (found) target = found;
      }
      if (!fs.isFile(target)) {
        ctx.err('source: ' + args[0] + ': No such file or directory');
        setErrorLevel(1);
        return;
      }
      try {
        const text = await readTextFromPath(target);
        await runBashScript(text.split(/\r?\n/), [target].concat(args.slice(1)), runtime, ctx, { isSource: true });
      } catch (err) {
        ctx.err('source: ' + (err && err.message ? err.message : String(err)));
        setErrorLevel(1);
      }
    }

    register({
      name: 'source',
      group: 'bash',
      summary: 'Execute commands from a file in the current shell.',
      usage: 'source filename [arguments]',
      run: handleSource
    });
    register({
      name: '.',
      group: 'bash',
      summary: 'Synonym for source.',
      usage: '. filename [arguments]',
      run: handleSource
    });

    register({
      name: 'eval',
      group: 'bash',
      summary: 'Construct and execute command line using the shell parser (no JS eval).',
      usage: 'eval [arg ...]',
      run: async function (args, ctx) {
        const cmd = args.join(' ').trim();
        if (!cmd) { setErrorLevel(0); return; }
        if (bash.evalDepth >= MAX_EVAL_DEPTH) {
          ctx.err('eval: maximum recursion depth exceeded (' + MAX_EVAL_DEPTH + ')');
          setErrorLevel(1);
          return;
        }
        bash.evalDepth += 1;
        try {
          await runtime.executeLine(cmd, {
            out: ctx.out,
            err: ctx.err,
            inBatch: true,
            suppressPromptEcho: true,
            bashFrame: ctx.bashFrame
          });
        } finally {
          bash.evalDepth -= 1;
        }
      }
    });

    register({
      name: 'exec',
      group: 'bash',
      summary: 'Execute command replacing current script, or set persistent stdout redirection.',
      usage: 'exec [-a name] [command [arguments]]',
      run: async function (args, ctx) {
        let idx = 0;
        if (args[0] === '-a' && args[1]) idx = 2;
        const rest = args.slice(idx);
        if (rest.length === 0) { setErrorLevel(0); return; }
        await runtime.executeLine(rest.join(' '), {
          out: ctx.out,
          err: ctx.err,
          inBatch: ctx.inBatch,
          suppressPromptEcho: true,
          bashFrame: ctx.bashFrame
        });
        if (ctx.bashFrame) {
          ctx.bashFrame.exitRequested = true;
          ctx.bashFrame.exitCode = runtime.getErrorLevel();
        }
      }
    });

    register({
      name: 'return',
      group: 'bash',
      summary: 'Return from a shell function or sourced script.',
      usage: 'return [n]',
      run: function (args, ctx) {
        const frame = ctx.bashFrame || (bash.callStack.length ? bash.callStack[bash.callStack.length - 1] : null);
        if (!frame) {
          ctx.err('return: can only `return\' from a function or sourced script');
          setErrorLevel(1);
          return;
        }
        const code = args[0] !== undefined ? (parseInt(args[0], 10) || 0) : state.errorLevel;
        frame.returned = true;
        frame.returnCode = code;
        setErrorLevel(code);
      }
    });

    register({
      name: 'break',
      group: 'core',
      summary: 'Exit enclosing Bash loop(s), or report CMD BREAK status outside loops.',
      usage: 'break [n]',
      run: function (args, ctx) {
        const frame = ctx.bashFrame || (bash.callStack.length ? bash.callStack[bash.callStack.length - 1] : null);
        if (frame && frame.loopState) {
          const n = args[0] ? Math.max(1, parseInt(args[0], 10) || 1) : 1;
          frame.loopState.breakLevels = n;
          return;
        }
        if (frame) {
          ctx.err('break: only meaningful in a `for\', `while\', or `until\' loop');
          setErrorLevel(1);
          return;
        }
        ctx.out('BREAK is off.');
      }
    });

    register({
      name: 'continue',
      group: 'bash',
      summary: 'Resume next iteration of enclosing loop.',
      usage: 'continue [n]',
      run: function (args, ctx) {
        const frame = ctx.bashFrame || (bash.callStack.length ? bash.callStack[bash.callStack.length - 1] : null);
        if (frame && frame.loopState) {
          const n = args[0] ? Math.max(1, parseInt(args[0], 10) || 1) : 1;
          frame.loopState.continueLevels = n;
          return;
        }
        ctx.err('continue: only meaningful in a `for\', `while\', or `until\' loop');
        setErrorLevel(1);
      }
    });

    register({
      name: 'getopts',
      group: 'bash',
      summary: 'Parse option arguments.',
      usage: 'getopts optstring name [arg ...]',
      run: function (args, ctx) {
        if (args.length < 2) {
          ctx.err('getopts: usage: getopts optstring name [arg ...]');
          setErrorLevel(2);
          return;
        }
        const optstring = args[0];
        const silent = optstring[0] === ':';
        const varName = args[1];
        const frame = ctx.bashFrame || (bash.callStack.length ? bash.callStack[bash.callStack.length - 1] : null);
        const optArgs = args.length > 2 ? args.slice(2) : (frame && frame.args ? frame.args.slice(1) : []);

        if (bash.optind < 1) bash.optind = 1;
        const idx = bash.optind - 1;
        if (idx >= optArgs.length) {
          setVarValue(bash, runtime, varName, '?');
          setErrorLevel(1);
          return;
        }
        const cur = optArgs[idx];
        if (!cur || cur[0] !== '-' || cur === '-') {
          setVarValue(bash, runtime, varName, '?');
          setErrorLevel(1);
          return;
        }
        if (cur === '--') {
          bash.optind += 1;
          bash.optCharIdx = 0;
          setVarValue(bash, runtime, varName, '?');
          setErrorLevel(1);
          return;
        }
        const cIdx = bash.optCharIdx || 1;
        const ch = cur[cIdx];
        const pos = optstring.indexOf(ch, silent ? 1 : 0);
        if (pos === -1 || ch === ':') {
          if (!silent && bash.opterr) ctx.err('illegal option -- ' + ch);
          setVarValue(bash, runtime, varName, '?');
          bash.optarg = silent ? ch : '';
          if (cIdx + 1 < cur.length) bash.optCharIdx = cIdx + 1;
          else { bash.optind += 1; bash.optCharIdx = 0; }
          setErrorLevel(0);
          return;
        }
        const needsArg = optstring[pos + 1] === ':';
        if (needsArg) {
          if (cIdx + 1 < cur.length) {
            bash.optarg = cur.slice(cIdx + 1);
            bash.optind += 1;
            bash.optCharIdx = 0;
          } else if (idx + 1 < optArgs.length) {
            bash.optarg = optArgs[idx + 1];
            bash.optind += 2;
            bash.optCharIdx = 0;
          } else {
            if (!silent && bash.opterr) ctx.err('option requires an argument -- ' + ch);
            setVarValue(bash, runtime, varName, silent ? ':' : '?');
            bash.optarg = silent ? ch : '';
            bash.optind += 1;
            bash.optCharIdx = 0;
            setErrorLevel(0);
            return;
          }
        } else {
          bash.optarg = '';
          if (cIdx + 1 < cur.length) bash.optCharIdx = cIdx + 1;
          else { bash.optind += 1; bash.optCharIdx = 0; }
        }
        setVarValue(bash, runtime, varName, ch);
        setErrorLevel(0);
      }
    });

    register({
      name: 'trap',
      group: 'bash',
      summary: 'Trap signals and other events.',
      usage: 'trap [-lp] [[arg] sigspec ...]',
      run: function (args, ctx) {
        if (args.length === 0 || (args[0] === '-p' && args.length === 1)) {
          Array.from(bash.traps.keys()).sort().forEach(function (sig) {
            ctx.out("trap -- " + shellQuote(bash.traps.get(sig)) + ' ' + sig);
          });
          return;
        }
        if (args[0] === '-l') {
          ctx.out(SIGNALS.map(function (s) { return s[0] + ') SIG' + s[1]; }).join('  '));
          return;
        }
        if (args[0] === '-p') {
          args.slice(1).forEach(function (spec) {
            const sig = normalizeSigName(spec);
            if (sig && bash.traps.has(sig)) {
              ctx.out("trap -- " + shellQuote(bash.traps.get(sig)) + ' ' + sig);
            }
          });
          return;
        }
        let action = args[0];
        let sigs = args.slice(1);
        if (sigs.length === 0) {
          sigs = [action];
          action = '-';
        }
        let exitCode = 0;
        sigs.forEach(function (spec) {
          const sig = normalizeSigName(spec);
          if (!sig) { ctx.err('trap: ' + spec + ': invalid signal specification'); exitCode = 1; return; }
          if (action === '-') bash.traps.delete(sig);
          else bash.traps.set(sig, action);
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'builtin',
      group: 'bash',
      summary: 'Execute a shell builtin, bypassing aliases and functions.',
      usage: 'builtin [shell-builtin [arg ...]]',
      run: async function (args, ctx) {
        if (!args[0]) { setErrorLevel(0); return; }
        const lower = args[0].toLowerCase();
        const def = runtime.registry[lower];
        if (!def) {
          ctx.err('builtin: ' + args[0] + ': not a shell builtin');
          setErrorLevel(1);
          return;
        }
        await def.run(args.slice(1), Object.assign({}, ctx, {
          rawArgs: args.slice(1).join(' '),
          forceBuiltin: true
        }));
      }
    });

    register({
      name: 'command',
      group: 'bash',
      summary: 'Execute a simple command or display information about commands.',
      usage: 'command [-pVv] command [arg ...]',
      run: async function (args, ctx) {
        let modeV = false;
        let modeVerbose = false;
        let idx = 0;
        while (idx < args.length && /^-[pVv]+$/.test(args[idx])) {
          for (let j = 1; j < args[idx].length; j++) {
            const f = args[idx][j];
            if (f === 'v') modeV = true;
            else if (f === 'V') modeVerbose = true;
          }
          idx += 1;
        }
        const rest = args.slice(idx);
        if (rest.length === 0) { setErrorLevel(0); return; }
        if (modeV || modeVerbose) {
          let exitCode = 0;
          rest.forEach(function (name) {
            const info = describeCommand(name);
            if (!info) {
              if (modeVerbose) ctx.err('command: ' + name + ': not found');
              exitCode = 1;
              return;
            }
            if (modeV) {
              if (info.kind === 'alias') ctx.out("alias " + name + "=" + shellQuote(bash.aliases.get(name)));
              else if (info.path) ctx.out(info.path);
              else ctx.out(name);
            } else {
              ctx.out(info.text);
            }
          });
          setErrorLevel(exitCode);
          return;
        }
        await runtime.executeLine(rest.join(' '), {
          out: ctx.out,
          err: ctx.err,
          inBatch: ctx.inBatch,
          suppressPromptEcho: true,
          bypassFunctions: true,
          bypassAliases: true,
          bashFrame: ctx.bashFrame
        });
      }
    });

    register({
      name: 'caller',
      group: 'bash',
      summary: 'Return the context of the current subroutine call.',
      usage: 'caller [expr]',
      run: function (args, ctx) {
        const depth = args[0] ? parseInt(args[0], 10) : 0;
        const idx = bash.callStack.length - 1 - depth;
        if (idx < 0 || idx >= bash.callStack.length) {
          setErrorLevel(1);
          return;
        }
        const frame = bash.callStack[idx];
        ctx.out((frame.line || 1) + ' ' + (frame.funcName || 'main') + ' ' + (frame.file || 'bash'));
        setErrorLevel(0);
      }
    });

    // --------------------------------------------------------------
    // Phase 5: Jobs, Processes, Limits, Umask & Times
    // --------------------------------------------------------------
    register({
      name: 'jobs',
      group: 'bash',
      summary: 'Display status of virtual background jobs.',
      usage: 'jobs [-lprs] [jobspec ...]',
      run: function (args, ctx) {
        let showPid = false;
        let pidsOnly = false;
        let runningOnly = false;
        let stoppedOnly = false;
        const specs = [];
        args.forEach(function (a) {
          if (/^-[lprs]+$/.test(a)) {
            for (let j = 1; j < a.length; j++) {
              const f = a[j];
              if (f === 'l') showPid = true;
              else if (f === 'p') pidsOnly = true;
              else if (f === 'r') runningOnly = true;
              else if (f === 's') stoppedOnly = true;
            }
          } else specs.push(a);
        });
        const list = specs.length
          ? specs.map(function (s) { return resolveJobSpec(bash, s); }).filter(Boolean)
          : Array.from(bash.jobs.values());
        list.forEach(function (job) {
          if (runningOnly && job.status !== 'Running') return;
          if (stoppedOnly && job.status !== 'Stopped') return;
          ctx.out(formatJobLine(bash, job, { showPid: showPid, pidsOnly: pidsOnly }));
          if (job.status === 'Done') bash.jobs.delete(job.id);
        });
      }
    });

    register({
      name: 'bg',
      group: 'bash',
      summary: 'Move virtual job to the background.',
      usage: 'bg [job_spec ...]',
      run: function (args, ctx) {
        const job = resolveJobSpec(bash, args[0]);
        if (!job) { ctx.err('bg: ' + (args[0] || 'current') + ': no such job'); setErrorLevel(1); return; }
        job.status = 'Running';
        if (job.resumeResolve) { const r = job.resumeResolve; job.resumeResolve = null; r(); }
        ctx.out(formatJobLine(bash, job));
      }
    });

    register({
      name: 'fg',
      group: 'bash',
      summary: 'Move virtual job to the foreground.',
      usage: 'fg [job_spec]',
      run: async function (args, ctx) {
        const job = resolveJobSpec(bash, args[0]);
        if (!job) { ctx.err('fg: ' + (args[0] || 'current') + ': no such job'); setErrorLevel(1); return; }
        ctx.out(job.command);
        job.status = 'Running';
        if (job.resumeResolve) { const r = job.resumeResolve; job.resumeResolve = null; r(); }
        if (job.promise) await job.promise;
        job.outputBuffer.forEach(function (l) { ctx.out(l); });
        bash.jobs.delete(job.id);
        setErrorLevel(job.exitCode);
      }
    });

    register({
      name: 'disown',
      group: 'bash',
      summary: 'Remove jobs from current shell job table.',
      usage: 'disown [-h] [-ar] [jobspec ...]',
      run: function (args, ctx) {
        const all = args.indexOf('-a') !== -1;
        const noHup = args.indexOf('-h') !== -1;
        const runOnly = args.indexOf('-r') !== -1;
        const specs = args.filter(function (a) { return a[0] !== '-'; });
        if (all) {
          Array.from(bash.jobs.values()).forEach(function (j) {
            if (runOnly && j.status !== 'Running') return;
            if (noHup) j.noHup = true;
            else bash.jobs.delete(j.id);
          });
          return;
        }
        const job = resolveJobSpec(bash, specs[0]);
        if (!job) { ctx.err('disown: ' + (specs[0] || 'current') + ': no such job'); setErrorLevel(1); return; }
        if (noHup) job.noHup = true;
        else bash.jobs.delete(job.id);
      }
    });

    register({
      name: 'wait',
      group: 'bash',
      summary: 'Wait for job completion and return exit status.',
      usage: 'wait [-fn] [id ...]',
      run: async function (args, ctx) {
        const firstOnly = args.indexOf('-n') !== -1;
        const specs = args.filter(function (a) { return a !== '-n' && a !== '-f'; });
        if (specs.length === 0) {
          const all = Array.from(bash.jobs.values());
          if (firstOnly && all.length > 0) {
            const code = await Promise.race(all.map(function (j) { return j.promise; }));
            setErrorLevel(code || 0);
            return;
          }
          let last = 0;
          for (let i = 0; i < all.length; i++) {
            last = await all[i].promise;
            bash.jobs.delete(all[i].id);
          }
          setErrorLevel(last || 0);
          return;
        }
        let lastCode = 0;
        for (let i = 0; i < specs.length; i++) {
          const job = resolveJobSpec(bash, specs[i]);
          if (!job) {
            ctx.err('wait: pid ' + specs[i] + ' is not a child of this shell');
            lastCode = 127;
            continue;
          }
          lastCode = await job.promise;
          bash.jobs.delete(job.id);
        }
        setErrorLevel(lastCode);
      }
    });

    register({
      name: 'kill',
      group: 'bash',
      summary: 'Send a signal to a virtual job or desktop window PID.',
      usage: 'kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... | kill -l [sigspec]',
      run: async function (args, ctx) {
        if (args.length === 0) {
          ctx.err('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]');
          setErrorLevel(2);
          return;
        }
        if (args[0] === '-l') {
          if (args[1]) {
            const sig = normalizeSigName(args[1]);
            if (!sig) { ctx.err('kill: ' + args[1] + ': invalid signal specification'); setErrorLevel(1); return; }
            ctx.out(/^\d+$/.test(args[1]) ? sig : String(SIGNAL_BY_NAME.get(sig)));
          } else {
            ctx.out(SIGNALS.map(function (s) { return s[0] + ') SIG' + s[1]; }).join('  '));
          }
          return;
        }
        let sig = 'TERM';
        let idx = 0;
        if (args[0] === '-s' && args[1]) { sig = normalizeSigName(args[1]) || 'TERM'; idx = 2; }
        else if (args[0] === '-n' && args[1]) { sig = normalizeSigName(args[1]) || 'TERM'; idx = 2; }
        else if (/^-[A-Za-z0-9]+$/.test(args[0])) { sig = normalizeSigName(args[0].slice(1)) || 'TERM'; idx = 1; }

        const targets = args.slice(idx);
        let exitCode = 0;
        for (let i = 0; i < targets.length; i++) {
          const t = targets[i];
          const job = resolveJobSpec(bash, t);
          if (job) {
            if (sig === 'STOP' || sig === 'TSTP') {
              job.status = 'Stopped';
            } else if (sig === 'CONT') {
              job.status = 'Running';
              if (job.resumeResolve) { const r = job.resumeResolve; job.resumeResolve = null; r(); }
            } else {
              job.aborted = true;
              job.status = 'Done';
              job.exitCode = 128 + (SIGNAL_BY_NAME.get(sig) || 15);
              await fireTrap(bash, runtime, sig, ctx);
            }
          } else if (/^\d+$/.test(t) && requestParentActionFn) {
            const res = await requestParentActionFn({ action: 'task-cmd', subcmd: 'kill', args: ['/pid', t] });
            if (res && Array.isArray(res.lines)) res.lines.forEach(function (l) { ctx.out(l); });
            if (!res || !res.ok) exitCode = 1;
          } else {
            ctx.err('kill: (' + t + ') - No such process');
            exitCode = 1;
          }
        }
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'suspend',
      group: 'bash',
      summary: 'Suspend shell execution (unsupported in browser sandbox).',
      usage: 'suspend [-f]',
      run: function (_args, ctx) {
        ctx.err('suspend: cannot suspend: no job control / browser sandbox');
        setErrorLevel(1);
      }
    });

    register({
      name: 'ulimit',
      group: 'bash',
      summary: 'Modify or display virtual shell resource limits.',
      usage: 'ulimit [-HSafnstuv] [limit]',
      run: function (args, ctx) {
        const showAll = args.indexOf('-a') !== -1 || args.length === 0;
        if (showAll) {
          const ovKB = Math.floor((fs.maxOverlayBytes || 524288) / 1024);
          ctx.out('file size               (KB, -f) ' + (bash.limits.fileKB === null ? 'unlimited' : bash.limits.fileKB));
          ctx.out('open files                  (-n) ' + bash.limits.openFiles);
          ctx.out('stack depth                 (-s) ' + bash.limits.stackDepth);
          ctx.out('max user jobs               (-u) ' + bash.limits.maxJobs);
          ctx.out('script line budget          (-t) ' + bash.limits.lineBudget);
          ctx.out('virtual overlay size    (KB, -v) ' + ovKB);
          return;
        }
        let flag = null;
        let valArg = null;
        args.forEach(function (a) {
          if (a === '-H' || a === '-S') return;
          if (/^-[fnstuv]$/.test(a)) flag = a;
          else valArg = a;
        });
        if (!flag) flag = '-f';
        if (valArg === null) {
          if (flag === '-f') ctx.out(bash.limits.fileKB === null ? 'unlimited' : String(bash.limits.fileKB));
          else if (flag === '-n') ctx.out(String(bash.limits.openFiles));
          else if (flag === '-s') ctx.out(String(bash.limits.stackDepth));
          else if (flag === '-u') ctx.out(String(bash.limits.maxJobs));
          else if (flag === '-t') ctx.out(String(bash.limits.lineBudget));
          else if (flag === '-v') ctx.out(String(Math.floor((fs.maxOverlayBytes || 524288) / 1024)));
          return;
        }
        const isUnlimited = valArg === 'unlimited';
        const num = parseInt(valArg, 10);
        if (!isUnlimited && (Number.isNaN(num) || num < 0)) {
          ctx.err('ulimit: ' + valArg + ': invalid number');
          setErrorLevel(1);
          return;
        }
        if (flag === '-f') {
          bash.limits.fileKB = isUnlimited ? null : num;
          if (fs.setMaxFileBytes) fs.setMaxFileBytes(isUnlimited ? null : num * 1024);
        } else if (flag === '-n') bash.limits.openFiles = isUnlimited ? 4096 : num;
        else if (flag === '-s') bash.limits.stackDepth = isUnlimited ? 256 : num;
        else if (flag === '-u') bash.limits.maxJobs = isUnlimited ? 128 : num;
        else if (flag === '-t') bash.limits.lineBudget = isUnlimited ? 100000 : num;
      }
    });

    register({
      name: 'umask',
      group: 'bash',
      summary: 'Display or set file creation mode mask.',
      usage: 'umask [-p] [-S] [mode]',
      run: function (args, ctx) {
        let symbolic = false;
        let printMode = false;
        const rest = [];
        args.forEach(function (a) {
          if (a === '-S') symbolic = true;
          else if (a === '-p') printMode = true;
          else rest.push(a);
        });
        if (rest.length === 0) {
          const m = fs.getUmask ? fs.getUmask() : 0o022;
          if (symbolic) {
            const p = 0o777 & ~m;
            const grp = function (bits) {
              return (bits & 4 ? 'r' : '') + (bits & 2 ? 'w' : '') + (bits & 1 ? 'x' : '');
            };
            const sym = 'u=' + grp((p >> 6) & 7) + ',g=' + grp((p >> 3) & 7) + ',o=' + grp(p & 7);
            ctx.out(printMode ? 'umask -S ' + sym : sym);
          } else {
            const oct = m.toString(8).padStart(4, '0');
            ctx.out(printMode ? 'umask ' + oct : oct);
          }
          return;
        }
        if (!/^[0-7]{1,4}$/.test(rest[0])) {
          ctx.err('umask: ' + rest[0] + ': octal number out of range');
          setErrorLevel(1);
          return;
        }
        const next = parseInt(rest[0], 8) & 0o777;
        if (fs.setUmask) fs.setUmask(next);
      }
    });

    register({
      name: 'times',
      group: 'bash',
      summary: 'Display cumulative shell and child times.',
      usage: 'times',
      run: function (_args, ctx) {
        const elapsed = nowMs() - bash.startTimeMs;
        ctx.out(formatPosixTime(elapsed) + ' 0m0.000s');
        ctx.out(formatPosixTime(bash.childTimeMs) + ' 0m0.000s');
      }
    });

    // --------------------------------------------------------------
    // Phase 6: Config, Completion, Enable, Hash, Bind & fc
    // --------------------------------------------------------------
    register({
      name: 'bind',
      group: 'bash',
      summary: 'Set Readline key bindings and variables.',
      usage: 'bind [-lpPs] [-q fn] [-r keyseq] [keyseq:fn]',
      run: function (args, ctx) {
        if (args.length === 0 || args[0] === '-p' || args[0] === '-P') {
          bash.keybindings.forEach(function (fn, key) {
            ctx.out('"' + key + '": ' + fn);
          });
          bash.keyMacros.forEach(function (macro, key) {
            ctx.out('"' + key + '": "' + macro + '"');
          });
          return;
        }
        if (args[0] === '-l') {
          READLINE_FUNCTIONS.forEach(function (fn) { ctx.out(fn); });
          return;
        }
        if (args[0] === '-q' && args[1]) {
          const hits = [];
          bash.keybindings.forEach(function (fn, key) { if (fn === args[1]) hits.push(key); });
          ctx.out(hits.length ? (args[1] + ' can be invoked via ' + hits.join(', ')) : (args[1] + ' is not bound to any keys.'));
          return;
        }
        if (args[0] === '-r' && args[1]) {
          bash.keybindings.delete(args[1]);
          bash.keyMacros.delete(args[1]);
          return;
        }
        if (args[0] === '-s' && args[1]) {
          const colon = args[1].indexOf(':');
          if (colon > 0) {
            bash.keyMacros.set(args[1].slice(0, colon), args[1].slice(colon + 1));
          }
          return;
        }
        args.forEach(function (spec) {
          const colon = spec.indexOf(':');
          if (colon > 0) {
            bash.keybindings.set(spec.slice(0, colon).trim(), spec.slice(colon + 1).trim());
          }
        });
      }
    });

    function generateCompletions(spec, word) {
      const results = new Set();
      const w = String(word || '');
      if (spec.wordlist) {
        spec.wordlist.split(/\s+/).filter(Boolean).forEach(function (item) {
          if (item.indexOf(w) === 0) results.add(item);
        });
      }
      const actions = spec.actions || [];
      actions.forEach(function (act) {
        if (act === 'builtin') {
          Object.keys(runtime.registry).forEach(function (k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'alias') {
          bash.aliases.forEach(function (_v, k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'function') {
          bash.functions.forEach(function (_v, k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'variable') {
          bash.vars.forEach(function (_v, k) { if (k.indexOf(w) === 0) results.add(k); });
          env.forEach(function (_v, k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'command') {
          runtime.getCommandNames().forEach(function (k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'keyword') {
          RESERVED_WORDS.forEach(function (k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'signal') {
          SIGNALS.forEach(function (s) { if (s[1].indexOf(w.toUpperCase()) === 0) results.add(s[1]); });
        } else if (act === 'shopt') {
          Object.keys(bash.shopts).forEach(function (k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'setopt') {
          Object.keys(bash.options).forEach(function (k) { if (k.indexOf(w) === 0) results.add(k); });
        } else if (act === 'job') {
          bash.jobs.forEach(function (j) { if (String(j.id).indexOf(w) === 0) results.add('%' + j.id); });
        } else if (act === 'file' || act === 'directory') {
          const entries = fs.getDirEntries(state.cwd, w.startsWith('.') || bash.shopts.dotglob);
          entries.forEach(function (e) {
            const isDir = e.endsWith('/');
            const clean = isDir ? e.slice(0, -1) : e;
            if (act === 'directory' && !isDir) return;
            if (clean.toLowerCase().indexOf(w.toLowerCase()) === 0) results.add(clean);
          });
        }
      });
      let arr = Array.from(results);
      if (spec.filter) {
        arr = arr.filter(function (item) { return !bashGlobMatch(item, spec.filter, false); });
      }
      if (spec.prefix || spec.suffix) {
        arr = arr.map(function (item) { return (spec.prefix || '') + item + (spec.suffix || ''); });
      }
      return arr.sort();
    }

    function parseCompSpec(args) {
      const spec = { actions: [], options: [], names: [] };
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-W' && i + 1 < args.length) spec.wordlist = args[++i];
        else if (a === '-A' && i + 1 < args.length) spec.actions.push(args[++i]);
        else if (a === '-F' && i + 1 < args.length) spec.func = args[++i];
        else if (a === '-P' && i + 1 < args.length) spec.prefix = args[++i];
        else if (a === '-S' && i + 1 < args.length) spec.suffix = args[++i];
        else if (a === '-X' && i + 1 < args.length) spec.filter = args[++i];
        else if (a === '-o' && i + 1 < args.length) spec.options.push(args[++i]);
        else if (a === '-f') spec.actions.push('file');
        else if (a === '-d') spec.actions.push('directory');
        else if (a === '-b') spec.actions.push('builtin');
        else if (a === '-a') spec.actions.push('alias');
        else if (a === '-c') spec.actions.push('command');
        else if (a === '-p') spec.printMode = true;
        else if (a === '-r') spec.removeMode = true;
        else if (a === '-D') spec.isDefault = true;
        else if (a === '--') { spec.names.push.apply(spec.names, args.slice(i + 1)); break; }
        else spec.names.push(a);
      }
      return spec;
    }

    register({
      name: 'compgen',
      group: 'bash',
      summary: 'Display possible completions depending on options.',
      usage: 'compgen [options] [-- word]',
      run: function (args, ctx) {
        const spec = parseCompSpec(args);
        const word = spec.names[0] || '';
        const matches = generateCompletions(spec, word);
        if (matches.length === 0) { setErrorLevel(1); return; }
        matches.forEach(function (m) { ctx.out(m); });
        setErrorLevel(0);
      }
    });

    register({
      name: 'complete',
      group: 'bash',
      summary: 'Specify how arguments are to be completed by Readline.',
      usage: 'complete [-abcdefprD] [-o opt] [-A action] [-W wordlist] [-F func] [name ...]',
      run: function (args, ctx) {
        const spec = parseCompSpec(args);
        if (args.length === 0 || spec.printMode) {
          bash.completions.forEach(function (s, cmd) {
            const parts = ['complete'];
            if (s.wordlist) parts.push('-W ' + shellQuote(s.wordlist));
            (s.actions || []).forEach(function (a) { parts.push('-A ' + a); });
            if (s.func) parts.push('-F ' + s.func);
            parts.push(cmd);
            ctx.out(parts.join(' '));
          });
          return;
        }
        if (spec.removeMode) {
          spec.names.forEach(function (n) { bash.completions.delete(n); });
          return;
        }
        if (spec.isDefault) {
          bash.defaultCompletion = spec;
          return;
        }
        spec.names.forEach(function (n) { bash.completions.set(n, spec); });
      }
    });

    register({
      name: 'compopt',
      group: 'bash',
      summary: 'Modify or display completion options.',
      usage: 'compopt [-o|+o option] [name ...]',
      run: function (args) {
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '-o' && args[i + 1]) bash.activeCompletionOptions.add(args[++i]);
          else if (args[i] === '+o' && args[i + 1]) bash.activeCompletionOptions.delete(args[++i]);
        }
      }
    });

    register({
      name: 'enable',
      group: 'bash',
      summary: 'Enable and disable shell builtins.',
      usage: 'enable [-anps] [name ...]',
      run: function (args, ctx) {
        let disable = false;
        let showAll = false;
        let printMode = false;
        const names = [];
        args.forEach(function (a) {
          if (/^-[anps]+$/.test(a)) {
            if (a.indexOf('n') !== -1) disable = true;
            if (a.indexOf('a') !== -1) showAll = true;
            if (a.indexOf('p') !== -1) printMode = true;
          } else {
            names.push(a);
          }
        });
        if (names.length === 0 || showAll || printMode) {
          runtime.getCommandNames().forEach(function (n) {
            const isDisabled = bash.disabledBuiltins.has(n);
            if (!showAll && !disable && isDisabled) return;
            if (disable && !isDisabled) return;
            ctx.out('enable ' + (isDisabled ? '-n ' : '') + n);
          });
          return;
        }
        let exitCode = 0;
        names.forEach(function (n) {
          const lower = n.toLowerCase();
          if (!runtime.registry[lower]) {
            ctx.err('enable: ' + n + ': not a shell builtin');
            exitCode = 1;
            return;
          }
          if (disable) bash.disabledBuiltins.add(lower);
          else bash.disabledBuiltins.delete(lower);
        });
        setErrorLevel(exitCode);
      }
    });

    register({
      name: 'hash',
      group: 'bash',
      summary: 'Remember or display program locations.',
      usage: 'hash [-lr] [-d name] [-t] [name ...]',
      run: function (args, ctx) {
        if (args.length === 0) {
          if (bash.commandHash.size === 0) { ctx.out('hash: hash table empty'); return; }
          ctx.out('hits\tcommand');
          bash.commandHash.forEach(function (entry) {
            ctx.out(String(entry.hits).padStart(4, ' ') + '\t' + entry.path);
          });
          return;
        }
        if (args[0] === '-r') { bash.commandHash.clear(); return; }
        if (args[0] === '-d' && args[1]) {
          if (!bash.commandHash.delete(args[1])) {
            ctx.err('hash: ' + args[1] + ': not found');
            setErrorLevel(1);
          }
          return;
        }
        if (args[0] === '-l') {
          bash.commandHash.forEach(function (entry, name) {
            ctx.out('builtin hash -p ' + entry.path + ' ' + name);
          });
          return;
        }
        if (args[0] === '-t') {
          let exitCode = 0;
          args.slice(1).forEach(function (n) {
            const entry = bash.commandHash.get(n);
            if (!entry) { ctx.err('hash: ' + n + ': not found'); exitCode = 1; }
            else ctx.out(entry.path);
          });
          setErrorLevel(exitCode);
          return;
        }
        let exitCode = 0;
        args.forEach(function (n) {
          const p = findExecutableInPath(n);
          if (!p) { ctx.err('hash: ' + n + ': not found'); exitCode = 1; }
          else bash.commandHash.set(n, { path: p, hits: 0 });
        });
        setErrorLevel(exitCode);
      }
    });

    // Helper for shell.js Tab completion
    bash.getCompletionsFor = function (cmdName, word) {
      const spec = bash.completions.get(cmdName) || bash.defaultCompletion;
      if (!spec) return null;
      return generateCompletions(spec, word);
    };

    // Helper for shell-commands.js set conflict dispatch
    bash.handleBashSet = function (args, ctx) {
      if (args.length === 1 && args[0] === '-o') {
        Object.keys(bash.options).sort().forEach(function (k) {
          ctx.out(k.padEnd(16, ' ') + (bash.options[k] ? 'on' : 'off'));
        });
        return;
      }
      if (args.length === 1 && args[0] === '+o') {
        Object.keys(bash.options).sort().forEach(function (k) {
          ctx.out('set ' + (bash.options[k] ? '-o ' : '+o ') + k);
        });
        return;
      }
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '--') {
          const frame = ctx.bashFrame || (bash.callStack.length ? bash.callStack[bash.callStack.length - 1] : null);
          const nextArgs = args.slice(i + 1);
          if (frame) frame.args = [frame.args[0] || 'bash'].concat(nextArgs);
          return;
        }
        if ((a === '-o' || a === '+o') && i + 1 < args.length) {
          const optName = args[++i];
          if (!Object.prototype.hasOwnProperty.call(bash.options, optName)) {
            ctx.err('set: ' + optName + ': invalid option name');
            setErrorLevel(1);
            return;
          }
          bash.options[optName] = a === '-o';
          continue;
        }
        if (/^[+-][euxfCanv]+$/.test(a)) {
          const val = a[0] === '-';
          for (let j = 1; j < a.length; j++) {
            const key = SET_FLAG_MAP[a[j]];
            if (key) bash.options[key] = val;
          }
        }
      }
    };

    // Helper for shell-commands.js fc conflict dispatch
    bash.handleBashFc = async function (args, ctx) {
      let listMode = false;
      let noNums = false;
      let reverse = false;
      let subMode = false;
      const rest = [];
      args.forEach(function (a) {
        if (a === '-l') listMode = true;
        else if (a === '-n') noNums = true;
        else if (a === '-r') reverse = true;
        else if (a === '-s') subMode = true;
        else if (/^-[lnrs]+$/.test(a)) {
          if (a.indexOf('l') !== -1) listMode = true;
          if (a.indexOf('n') !== -1) noNums = true;
          if (a.indexOf('r') !== -1) reverse = true;
          if (a.indexOf('s') !== -1) subMode = true;
        } else rest.push(a);
      });
      if (subMode) {
        let oldStr = null;
        let newStr = null;
        let pat = null;
        rest.forEach(function (r) {
          const eq = r.indexOf('=');
          if (eq > 0 && oldStr === null) { oldStr = r.slice(0, eq); newStr = r.slice(eq + 1); }
          else pat = r;
        });
        let targetCmd = null;
        for (let i = state.cmdHistory.length - 1; i >= 0; i--) {
          const entry = state.cmdHistory[i];
          if (/^fc(\s|$)/i.test(entry)) continue;
          if (!pat || entry.indexOf(pat) === 0) { targetCmd = entry; break; }
        }
        if (!targetCmd) { ctx.err('fc: no command found'); setErrorLevel(1); return; }
        if (oldStr !== null) targetCmd = targetCmd.replace(oldStr, newStr || '');
        ctx.out(targetCmd);
        await runtime.executeLine(targetCmd, { out: ctx.out, err: ctx.err, suppressPromptEcho: true });
        return;
      }
      // List mode (default for Bash fc in browser sandbox); omit current fc invocation
      const hist = state.cmdHistory.slice();
      if (hist.length > 0 && /^fc(\s|$)/i.test(hist[hist.length - 1])) hist.pop();
      const firstIdx = rest[0] && /^-?\d+$/.test(rest[0]) ? parseInt(rest[0], 10) : Math.max(1, hist.length - 15);
      const lastIdx = rest[1] && /^-?\d+$/.test(rest[1]) ? parseInt(rest[1], 10) : hist.length;
      const start = Math.max(0, firstIdx < 0 ? hist.length + firstIdx : firstIdx - 1);
      const end = Math.min(hist.length, lastIdx < 0 ? hist.length + lastIdx + 1 : lastIdx);
      const rows = [];
      for (let i = start; i < end; i++) {
        rows.push((noNums ? '\t ' : (String(i + 1).padEnd(4, ' ') + '\t ')) + hist[i]);
      }
      if (reverse) rows.reverse();
      rows.forEach(function (r) { ctx.out(r); });
      if (!listMode && rows.length === 0) setErrorLevel(0);
    };

    // Keep sendParentActionFn referenced cleanly for future login/logout use
    bash._sendParentAction = sendParentActionFn;
    bash.expandPosixVars = function (line) { return expandPosixVars(line, bash, runtime); };
    bash.expandCommandSubstitutions = function (line, ctx) { return expandCommandSubstitutions(line, bash, runtime, ctx); };
    bash.fireTrap = function (sig, ctx) { return fireTrap(bash, runtime, sig, ctx); };
    bash.startBackgroundJob = function (cmdText, ctx) { return startBackgroundJob(bash, runtime, cmdText, ctx); };
    bash.runBashScript = function (lines, scriptArgs, ctx, opts) { return runBashScript(lines, scriptArgs, runtime, ctx, opts); };
    bash.evalTest = function (args, opts) { return evalTest(args, bash, runtime, opts); };
  }

  return {
    createBashState: createBashState,
    registerBashCommands: registerBashCommands,
    runBashScript: runBashScript,
    expandPosixVars: expandPosixVars,
    evalTest: evalTest,
    formatPrintf: formatPrintf,
    decodeEscapes: decodeEscapes,
    BASH_VERSION: BASH_VERSION
  };
});
