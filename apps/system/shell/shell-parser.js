(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.CarnsiShellParser = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function formatDateNow(d) {
    const dt = d || new Date();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const yyyy = dt.getFullYear();
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[dt.getDay()] + ' ' + mm + '/' + dd + '/' + yyyy;
  }

  function formatTimeNow(d) {
    const dt = d || new Date();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    const ss = String(dt.getSeconds()).padStart(2, '0');
    const cs = String(Math.floor(dt.getMilliseconds() / 10)).padStart(2, '0');
    return hh + ':' + mm + ':' + ss + '.' + cs;
  }

  function getEnvValueCaseInsensitive(env, name) {
    if (!env) return undefined;
    const upper = String(name || '').toUpperCase();
    if (env.has(upper)) return env.get(upper);
    for (const [k, v] of env.entries()) {
      if (String(k).toUpperCase() === upper) return v;
    }
    return undefined;
  }

  function setEnvValueCaseInsensitive(env, name, value) {
    if (!env) return;
    const upper = String(name || '').toUpperCase();
    for (const k of Array.from(env.keys())) {
      if (String(k).toUpperCase() === upper && k !== upper) {
        env.delete(k);
      }
    }
    env.set(upper, String(value));
  }

  function resolveVar(name, env, dynamicVars) {
    const upper = String(name || '').toUpperCase();
    if (dynamicVars && Object.prototype.hasOwnProperty.call(dynamicVars, upper)) {
      const fn = dynamicVars[upper];
      return typeof fn === 'function' ? String(fn()) : String(fn);
    }
    if (upper === 'DATE') return formatDateNow();
    if (upper === 'TIME') return formatTimeNow();
    if (upper === 'RANDOM') return String(Math.floor(Math.random() * 32768));
    const val = getEnvValueCaseInsensitive(env, upper);
    if (val !== undefined) return String(val);
    return undefined;
  }

  function expandVars(line, env, opts) {
    const src = String(line === undefined || line === null ? '' : line);
    const options = opts || {};
    const dynamicVars = options.dynamicVars || null;
    const batchMode = Boolean(options.batchMode);
    const batchArgs = Array.isArray(options.batchArgs) ? options.batchArgs : null;
    const loopVars = options.loopVars || null;

    let out = '';
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch !== '%') {
        out += ch;
        i += 1;
        continue;
      }

      // Handle %% (escaped percent or batch loop variable %%i)
      if (src[i + 1] === '%') {
        const nextChar = src[i + 2];
        if (loopVars && nextChar && Object.prototype.hasOwnProperty.call(loopVars, nextChar)) {
          out += String(loopVars[nextChar]);
          i += 3;
          continue;
        }
        if (batchMode) {
          out += '%';
          i += 2;
          continue;
        }
      }

      // Handle single-char loop variable %i (interactive FOR)
      if (loopVars && src[i + 1] && Object.prototype.hasOwnProperty.call(loopVars, src[i + 1])) {
        out += String(loopVars[src[i + 1]]);
        i += 2;
        continue;
      }

      // Handle batch positional args %0..%9 and %*
      if (batchArgs) {
        const next = src[i + 1];
        if (next === '*') {
          out += batchArgs.slice(1).join(' ');
          i += 2;
          continue;
        }
        if (next >= '0' && next <= '9') {
          const idx = Number(next);
          out += idx < batchArgs.length && batchArgs[idx] !== undefined ? String(batchArgs[idx]) : '';
          i += 2;
          continue;
        }
      }

      // Handle %VAR%
      const closeIdx = src.indexOf('%', i + 1);
      if (closeIdx > i + 1) {
        const candidate = src.slice(i + 1, closeIdx);
        // Only treat simple variable names (no spaces except valid env names)
        if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(candidate)) {
          const val = resolveVar(candidate, env, dynamicVars);
          if (val !== undefined) {
            out += val;
          } else if (batchMode) {
            out += '';
          } else {
            out += src.slice(i, closeIdx + 1);
          }
          i = closeIdx + 1;
          continue;
        }
      }

      out += ch;
      i += 1;
    }
    return out;
  }

  // Handwritten recursive-descent integer expression parser (no eval / Function)
  function tokenizeArithmetic(expr) {
    const tokens = [];
    let i = 0;
    const s = String(expr || '');
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      // Numbers: hex, octal, decimal
      if (ch >= '0' && ch <= '9') {
        let j = i;
        if (ch === '0' && (s[i + 1] === 'x' || s[i + 1] === 'X')) {
          j += 2;
          while (j < s.length && /[0-9a-fA-F]/.test(s[j])) j += 1;
          tokens.push({ type: 'num', value: parseInt(s.slice(i, j), 16) | 0 });
        } else if (ch === '0' && i + 1 < s.length && /[0-7]/.test(s[i + 1])) {
          j += 1;
          while (j < s.length && /[0-7]/.test(s[j])) j += 1;
          tokens.push({ type: 'num', value: parseInt(s.slice(i, j), 8) | 0 });
        } else {
          while (j < s.length && /[0-9]/.test(s[j])) j += 1;
          tokens.push({ type: 'num', value: parseInt(s.slice(i, j), 10) | 0 });
        }
        i = j;
        continue;
      }
      // Identifiers
      if (/[A-Za-z_]/.test(ch)) {
        let j = i + 1;
        while (j < s.length && /[A-Za-z0-9_.]/.test(s[j])) j += 1;
        tokens.push({ type: 'id', name: s.slice(i, j) });
        i = j;
        continue;
      }
      // 3-char operators
      const three = s.slice(i, i + 3);
      if (three === '<<=' || three === '>>=') {
        tokens.push({ type: 'op', value: three });
        i += 3;
        continue;
      }
      // 2-char operators
      const two = s.slice(i, i + 2);
      if (['+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '++', '--', '**', '<=', '>=', '==', '!=', '&&', '||'].indexOf(two) !== -1) {
        tokens.push({ type: 'op', value: two });
        i += 2;
        continue;
      }
      // 1-char operators / punctuation
      if ('+-*/%&|^~!=(),?:<>'.indexOf(ch) !== -1) {
        tokens.push({ type: 'op', value: ch });
        i += 1;
        continue;
      }
      throw new Error('Missing operator.');
    }
    return tokens;
  }

  function evalArithmetic(expr, env, hooks) {
    const tokens = tokenizeArithmetic(expr);
    if (tokens.length === 0) {
      throw new Error('Missing operand.');
    }
    let pos = 0;

    function peek() { return tokens[pos] || null; }
    function consume() { return tokens[pos++]; }

    function readVar(name) {
      if (hooks && typeof hooks.readVar === 'function') {
        const raw = hooks.readVar(name);
        if (raw === undefined || raw === null || raw === '') return 0;
        const parsed = parseInt(String(raw).trim(), 0);
        return Number.isNaN(parsed) ? 0 : (parsed | 0);
      }
      const raw = getEnvValueCaseInsensitive(env, name);
      if (raw === undefined || raw === '') return 0;
      const parsed = parseInt(String(raw).trim(), 0);
      return Number.isNaN(parsed) ? 0 : (parsed | 0);
    }

    let skipEval = 0;

    function writeVar(name, val) {
      const intVal = val | 0;
      if (skipEval > 0) return intVal;
      if (hooks && typeof hooks.writeVar === 'function') {
        hooks.writeVar(name, String(intVal));
        return intVal;
      }
      setEnvValueCaseInsensitive(env, name, String(intVal));
      return intVal;
    }

    function parseComma() {
      let val = parseAssign();
      while (peek() && peek().type === 'op' && peek().value === ',') {
        consume();
        val = parseAssign();
      }
      return val;
    }

    function parseAssign() {
      const t = peek();
      if (t && t.type === 'id' && tokens[pos + 1] && tokens[pos + 1].type === 'op') {
        const op = tokens[pos + 1].value;
        if (['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].indexOf(op) !== -1) {
          const varName = consume().name;
          consume();
          const rhs = parseAssign();
          if (op === '=') return writeVar(varName, rhs);
          const lhs = readVar(varName);
          if (op === '+=') return writeVar(varName, (lhs + rhs) | 0);
          if (op === '-=') return writeVar(varName, (lhs - rhs) | 0);
          if (op === '*=') return writeVar(varName, Math.imul(lhs, rhs));
          if (op === '/=') {
            if (skipEval > 0) return 0;
            if (rhs === 0) throw new Error('Divide by zero error.');
            return writeVar(varName, (lhs / rhs) | 0);
          }
          if (op === '%=') {
            if (skipEval > 0) return 0;
            if (rhs === 0) throw new Error('Divide by zero error.');
            return writeVar(varName, (lhs % rhs) | 0);
          }
          if (op === '&=') return writeVar(varName, lhs & rhs);
          if (op === '|=') return writeVar(varName, lhs | rhs);
          if (op === '^=') return writeVar(varName, lhs ^ rhs);
          if (op === '<<=') return writeVar(varName, lhs << (rhs & 31));
          if (op === '>>=') return writeVar(varName, lhs >> (rhs & 31));
        }
      }
      return parseTernary();
    }

    function parseTernary() {
      const cond = parseLogOr();
      if (peek() && peek().type === 'op' && peek().value === '?') {
        consume();
        if (cond === 0) skipEval += 1;
        let thenVal;
        try { thenVal = parseAssign(); } finally { if (cond === 0) skipEval -= 1; }
        const colon = peek();
        if (!colon || colon.type !== 'op' || colon.value !== ':') {
          throw new Error('Missing operator.');
        }
        consume();
        if (cond !== 0) skipEval += 1;
        let elseVal;
        try { elseVal = parseTernary(); } finally { if (cond !== 0) skipEval -= 1; }
        return (cond !== 0 ? thenVal : elseVal) | 0;
      }
      return cond;
    }

    function parseLogOr() {
      let val = parseLogAnd();
      while (peek() && peek().type === 'op' && peek().value === '||') {
        consume();
        const shortCircuit = val !== 0;
        if (shortCircuit) skipEval += 1;
        let rhs;
        try { rhs = parseLogAnd(); } finally { if (shortCircuit) skipEval -= 1; }
        val = (val !== 0 || rhs !== 0) ? 1 : 0;
      }
      return val;
    }

    function parseLogAnd() {
      let val = parseBitOr();
      while (peek() && peek().type === 'op' && peek().value === '&&') {
        consume();
        const shortCircuit = val === 0;
        if (shortCircuit) skipEval += 1;
        let rhs;
        try { rhs = parseBitOr(); } finally { if (shortCircuit) skipEval -= 1; }
        val = (val !== 0 && rhs !== 0) ? 1 : 0;
      }
      return val;
    }

    function parseBitOr() {
      let val = parseBitXor();
      while (peek() && peek().type === 'op' && peek().value === '|') {
        consume();
        val = (val | parseBitXor()) | 0;
      }
      return val;
    }

    function parseBitXor() {
      let val = parseBitAnd();
      while (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        val = (val ^ parseBitAnd()) | 0;
      }
      return val;
    }

    function parseBitAnd() {
      let val = parseEquality();
      while (peek() && peek().type === 'op' && peek().value === '&') {
        consume();
        val = (val & parseEquality()) | 0;
      }
      return val;
    }

    function parseEquality() {
      let val = parseRel();
      while (peek() && peek().type === 'op' && (peek().value === '==' || peek().value === '!=')) {
        const op = consume().value;
        const rhs = parseRel();
        val = op === '==' ? (val === rhs ? 1 : 0) : (val !== rhs ? 1 : 0);
      }
      return val;
    }

    function parseRel() {
      let val = parseShift();
      while (peek() && peek().type === 'op' && ['<', '<=', '>', '>='].indexOf(peek().value) !== -1) {
        const op = consume().value;
        const rhs = parseShift();
        if (op === '<') val = val < rhs ? 1 : 0;
        else if (op === '<=') val = val <= rhs ? 1 : 0;
        else if (op === '>') val = val > rhs ? 1 : 0;
        else val = val >= rhs ? 1 : 0;
      }
      return val;
    }

    function parseShift() {
      let val = parseAdd();
      while (peek() && peek().type === 'op' && (peek().value === '<<' || peek().value === '>>')) {
        const op = consume().value;
        const rhs = parseAdd();
        val = op === '<<' ? (val << (rhs & 31)) : (val >> (rhs & 31));
      }
      return val;
    }

    function parseAdd() {
      let val = parseMul();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const rhs = parseMul();
        val = op === '+' ? ((val + rhs) | 0) : ((val - rhs) | 0);
      }
      return val;
    }

    function parseMul() {
      let val = parsePow();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
        const op = consume().value;
        const rhs = parsePow();
        if (op === '*') {
          val = Math.imul(val, rhs);
        } else if (op === '/') {
          if (skipEval > 0) val = 0;
          else {
            if (rhs === 0) throw new Error('Divide by zero error.');
            val = (val / rhs) | 0;
          }
        } else {
          if (skipEval > 0) val = 0;
          else {
            if (rhs === 0) throw new Error('Divide by zero error.');
            val = (val % rhs) | 0;
          }
        }
      }
      return val;
    }

    function parsePow() {
      const base = parseUnary();
      if (peek() && peek().type === 'op' && peek().value === '**') {
        consume();
        const exp = parsePow();
        if (exp < 0) return 0;
        return Math.pow(base, exp) | 0;
      }
      return base;
    }

    function parseUnary() {
      const t = peek();
      if (!t) throw new Error('Missing operand.');
      if (t.type === 'op') {
        if (t.value === '+') { consume(); return parseUnary() | 0; }
        if (t.value === '-') { consume(); return (-parseUnary()) | 0; }
        if (t.value === '!') { consume(); return parseUnary() === 0 ? 1 : 0; }
        if (t.value === '~') { consume(); return (~parseUnary()) | 0; }
        if (t.value === '++' || t.value === '--') {
          const op = consume().value;
          const next = peek();
          if (!next || next.type !== 'id') throw new Error('Missing operand.');
          const varName = consume().name;
          const cur = readVar(varName);
          return writeVar(varName, op === '++' ? cur + 1 : cur - 1);
        }
      }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('Missing operand.');
      if (t.type === 'num') {
        consume();
        return t.value | 0;
      }
      if (t.type === 'id') {
        consume();
        const next = peek();
        if (next && next.type === 'op' && (next.value === '++' || next.value === '--')) {
          const op = consume().value;
          const cur = readVar(t.name);
          writeVar(t.name, op === '++' ? cur + 1 : cur - 1);
          return cur;
        }
        return readVar(t.name);
      }
      if (t.type === 'op' && t.value === '(') {
        consume();
        const val = parseComma();
        const closing = peek();
        if (!closing || closing.type !== 'op' || closing.value !== ')') {
          throw new Error('Missing operator.');
        }
        consume();
        return val | 0;
      }
      throw new Error('Missing operand.');
    }

    const result = parseComma();
    if (pos < tokens.length) {
      throw new Error('Missing operator.');
    }
    return result | 0;
  }

  function tokenizeCommand(line) {
    const src = String(line || '');
    const args = [];
    let current = '';
    let quote = null;
    let inToken = false;

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\' && quote === '"' && i + 1 < src.length && (src[i + 1] === '"' || src[i + 1] === '\\')) {
          i += 1;
          current += src[i];
        } else if (ch === quote) {
          quote = null;
        } else {
          current += ch;
        }
      } else if (ch === '^' && i + 1 < src.length) {
        i += 1;
        current += src[i];
        inToken = true;
      } else if (ch === '\\' && i + 1 < src.length && ' "$`\\'.indexOf(src[i + 1]) !== -1) {
        i += 1;
        current += src[i];
        inToken = true;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        inToken = true;
      } else if (/\s/.test(ch)) {
        if (inToken) {
          args.push(current);
          current = '';
          inToken = false;
        }
      } else {
        current += ch;
        inToken = true;
      }
    }
    if (inToken) args.push(current);
    return args;
  }

  function parseRedirections(stageRaw) {
    const src = String(stageRaw || '');
    let cmdText = '';
    const redirections = { stdout: null, append: false, clobber: false, stdin: null, herestring: null, stderr: null, stderrToStdout: false };
    let quote = null;
    let i = 0;

    function readTarget(startIdx) {
      let j = startIdx;
      while (j < src.length && /\s/.test(src[j])) j += 1;
      let target = '';
      let q = null;
      while (j < src.length) {
        const c = src[j];
        if (q) {
          if (c === q) q = null;
          else target += c;
        } else if (c === '"' || c === "'") {
          q = c;
        } else if (/\s/.test(c) || c === '>' || c === '<') {
          break;
        } else {
          target += c;
        }
        j += 1;
      }
      return { target: target, nextIdx: j };
    }

    while (i < src.length) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\' && quote === '"' && i + 1 < src.length && (src[i + 1] === '"' || src[i + 1] === '\\')) {
          cmdText += ch + src[i + 1];
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        cmdText += ch;
        i += 1;
        continue;
      }
      if (ch === '^' && i + 1 < src.length) {
        cmdText += ch + src[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cmdText += ch;
        i += 1;
        continue;
      }
      if (ch === '2' && src[i + 1] === '>' && (i === 0 || /\s/.test(src[i - 1]))) {
        if (src.slice(i, i + 4) === '2>&1') {
          redirections.stderrToStdout = true;
          i += 4;
          continue;
        }
        const isAppend = src[i + 2] === '>';
        const res = readTarget(i + (isAppend ? 3 : 2));
        redirections.stderr = res.target;
        i = res.nextIdx;
        continue;
      }
      if (ch === '>') {
        const isAppend = src[i + 1] === '>';
        const isClobber = !isAppend && src[i + 1] === '|';
        const res = readTarget(i + (isAppend || isClobber ? 2 : 1));
        redirections.stdout = res.target;
        redirections.append = isAppend;
        redirections.clobber = isClobber;
        i = res.nextIdx;
        continue;
      }
      if (ch === '<') {
        if (src.slice(i, i + 3) === '<<<') {
          const res = readTarget(i + 3);
          redirections.herestring = res.target;
          i = res.nextIdx;
          continue;
        }
        const res = readTarget(i + 1);
        redirections.stdin = res.target;
        i = res.nextIdx;
        continue;
      }
      cmdText += ch;
      i += 1;
    }

    return {
      text: cmdText.trim(),
      redirections: redirections
    };
  }

  function splitByOperators(src, handlers) {
    const parts = [];
    let current = '';
    let quote = null;
    let parenDepth = 0;

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === '\\' && quote === '"' && i + 1 < src.length && (src[i + 1] === '"' || src[i + 1] === '\\')) {
          current += ch + src[i + 1];
          i += 1;
          continue;
        }
        if (ch === quote) quote = null;
        current += ch;
        continue;
      }
      if (ch === '^' && i + 1 < src.length) {
        current += ch + src[i + 1];
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
        continue;
      }
      if (ch === '(') {
        parenDepth += 1;
        current += ch;
        continue;
      }
      if (ch === ')' && parenDepth > 0) {
        parenDepth -= 1;
        current += ch;
        continue;
      }
      if (parenDepth === 0) {
        const match = handlers(src, i);
        if (match) {
          parts.push({ text: current, nextOp: match.op });
          current = '';
          i += match.len - 1;
          continue;
        }
      }
      current += ch;
    }
    parts.push({ text: current, nextOp: null });
    return parts;
  }

  function parseCommandLine(line) {
    const raw = String(line || '').trim();
    if (!raw) return [];

    // Do not split REM or :: comments on | & >
    const leadStripped = raw.replace(/^@+/, '').trimStart();
    if (/^rem(\s|$)/i.test(leadStripped) || /^::/.test(leadStripped)) {
      return [{
        op: 'start',
        suppressEcho: raw.startsWith('@'),
        stages: [{
          text: leadStripped,
          suppressEcho: raw.startsWith('@'),
          redirections: { stdout: null, append: false, stdin: null }
        }]
      }];
    }

    // Do not split IF, FOR, or SET /A top-level command lines — they manage their own operators
    if (/^(if|for)\s/i.test(leadStripped) || /^set\s+\/a(\s|$)/i.test(leadStripped)) {
      return [{
        op: 'start',
        suppressEcho: raw.startsWith('@'),
        stages: [{
          text: leadStripped,
          suppressEcho: raw.startsWith('@'),
          redirections: { stdout: null, append: false, stdin: null }
        }]
      }];
    }

    const rawClauses = splitByOperators(raw, function (s, i) {
      if (s[i] === '&' && s[i + 1] === '&') return { op: 'and', len: 2 };
      if (s[i] === '|' && s[i + 1] === '|') return { op: 'or', len: 2 };
      if (s[i] === '&') {
        if (i > 0 && (s[i - 1] === '>' || s[i - 1] === '<')) return null;
        return { op: 'seq', len: 1 };
      }
      return null;
    });

    const clauses = [];
    let pendingOp = 'start';
    for (let i = 0; i < rawClauses.length; i++) {
      const clauseText = rawClauses[i].text.trim();
      const nextOp = rawClauses[i].nextOp;
      const isTrailingBg = nextOp === 'seq' && i === rawClauses.length - 2 && rawClauses[i + 1].text.trim() === '';
      if (clauseText) {
        const suppressClause = clauseText.startsWith('@');
        const cleanedClause = suppressClause ? clauseText.slice(1).trimStart() : clauseText;
        const rawStages = splitByOperators(cleanedClause, function (s, idx) {
          if (s[idx] === '|') {
            if (idx > 0 && s[idx - 1] === '>') return null;
            return { op: 'pipe', len: 1 };
          }
          return null;
        });
        const stages = rawStages.map(function (st, idx) {
          const stRaw = st.text.trim();
          const stSuppress = (idx === 0 && suppressClause) || stRaw.startsWith('@');
          const stClean = stRaw.startsWith('@') ? stRaw.slice(1).trimStart() : stRaw;
          const parsed = parseRedirections(stClean);
          return {
            text: parsed.text,
            suppressEcho: stSuppress,
            redirections: parsed.redirections
          };
        }).filter(function (st) {
          return st.text.length > 0;
        });
        if (stages.length > 0) {
          clauses.push({
            op: pendingOp,
            suppressEcho: suppressClause,
            background: isTrailingBg,
            stages: stages
          });
        }
      }
      if (nextOp) pendingOp = nextOp;
    }

    return clauses;
  }

  function formatPrompt(template, ctx) {
    const user = (ctx && ctx.user) || 'guest';
    const cwd = (ctx && ctx.cwd) || '/';
    if (!template) {
      return user + '@carn.si:' + cwd + '$';
    }
    const winPath = cwd === '/' ? 'C:\\' : 'C:' + cwd.replace(/\//g, '\\');
    const tokens = {
      P: winPath,
      G: '>',
      L: '<',
      B: '|',
      Q: '=',
      S: ' ',
      $: '$',
      _: '\n',
      D: formatDateNow(),
      T: formatTimeNow(),
      U: user,
      N: 'C',
      V: 'carn.si Shell [Version 1.0]'
    };
    let out = '';
    for (let i = 0; i < template.length; i++) {
      if (template[i] === '$' && i + 1 < template.length) {
        const key = template[i + 1].toUpperCase();
        if (Object.prototype.hasOwnProperty.call(tokens, key)) {
          out += tokens[key];
          i += 1;
          continue;
        }
      }
      out += template[i];
    }
    return out;
  }

  return {
    expandVars: expandVars,
    evalArithmetic: evalArithmetic,
    tokenizeCommand: tokenizeCommand,
    parseRedirections: parseRedirections,
    parseCommandLine: parseCommandLine,
    formatPrompt: formatPrompt,
    formatDateNow: formatDateNow,
    formatTimeNow: formatTimeNow,
    getEnvValueCaseInsensitive: getEnvValueCaseInsensitive,
    setEnvValueCaseInsensitive: setEnvValueCaseInsensitive
  };
});
