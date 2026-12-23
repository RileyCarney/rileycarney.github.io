(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./shell-parser.js'));
  } else {
    root.CarnsiShellBatch = factory(root.CarnsiShellParser);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Parser) {
  'use strict';

  const MAX_SCRIPT_LINES = 10000;
  const MAX_FOR_ITERS = 10000;
  const MAX_CALL_DEPTH = 32;

  function findMatchingParen(src, openIdx) {
    let depth = 0;
    let quote = null;
    for (let i = openIdx; i < src.length; i++) {
      const ch = src[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '^' && i + 1 < src.length) {
        i += 1;
        continue;
      }
      if (ch === '"') {
        quote = ch;
        continue;
      }
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function skipWs(src, idx) {
    let i = idx;
    while (i < src.length && /\s/.test(src[i])) i += 1;
    return i;
  }

  function readWord(src, idx) {
    let i = skipWs(src, idx);
    let out = '';
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"') {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (/\s/.test(ch)) break;
      out += ch;
      i += 1;
    }
    return { word: out, next: i };
  }

  function stripOuterQuotes(s) {
    const str = String(s || '');
    if (str.length >= 2 && str.startsWith('"') && str.endsWith('"')) {
      return str.slice(1, -1);
    }
    return str;
  }

  function isIntString(s) {
    return /^[+-]?(?:0x[0-9a-fA-F]+|\d+)$/.test(String(s || '').trim());
  }

  function splitBodyAndElse(rest) {
    let i = skipWs(rest, 0);
    let trueBody = '';
    let falseBody = null;

    if (rest[i] === '(') {
      const close = findMatchingParen(rest, i);
      if (close === -1) {
        trueBody = rest.slice(i + 1).trim();
        return { trueBody: trueBody, falseBody: null, syntaxError: 'The syntax of the command is incorrect.' };
      }
      trueBody = rest.slice(i + 1, close).trim();
      let j = skipWs(rest, close + 1);
      const maybeElse = rest.slice(j, j + 4);
      if (/^else$/i.test(maybeElse) && (j + 4 === rest.length || /[\s(]/.test(rest[j + 4]))) {
        j = skipWs(rest, j + 4);
        if (rest[j] === '(') {
          const elseClose = findMatchingParen(rest, j);
          if (elseClose === -1) {
            falseBody = rest.slice(j + 1).trim();
          } else {
            falseBody = rest.slice(j + 1, elseClose).trim();
          }
        } else {
          falseBody = rest.slice(j).trim();
        }
      }
      return { trueBody: trueBody, falseBody: falseBody };
    }

    // No parens — scan for unquoted "else" keyword
    let quote = null;
    for (let k = i; k < rest.length; k++) {
      const ch = rest[k];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"') {
        quote = ch;
        continue;
      }
      if ((k === i || /\s/.test(rest[k - 1])) && /^else(\s|$|\()/i.test(rest.slice(k))) {
        trueBody = rest.slice(i, k).trim();
        let j = skipWs(rest, k + 4);
        if (rest[j] === '(') {
          const elseClose = findMatchingParen(rest, j);
          falseBody = elseClose === -1 ? rest.slice(j + 1).trim() : rest.slice(j + 1, elseClose).trim();
        } else {
          falseBody = rest.slice(j).trim();
        }
        return { trueBody: trueBody, falseBody: falseBody };
      }
    }

    trueBody = rest.slice(i).trim();
    return { trueBody: trueBody, falseBody: null };
  }

  function splitStatementsInBlock(body) {
    // Blocks captured from multi-line parens use \n as separator; single-line uses commands as-is.
    const rawLines = String(body || '').split(/\r?\n/);
    const out = [];
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim();
      if (line) out.push(line);
    }
    return out;
  }

  async function execBody(body, runtime, ctx, batchState) {
    const stmts = splitStatementsInBlock(body);
    for (let i = 0; i < stmts.length; i++) {
      if (runtime.isAborted && runtime.isAborted()) return;
      if (batchState && (batchState.exitRequested || batchState.jumped)) return;
      await runtime.executeLine(stmts[i], {
        inBatch: Boolean(ctx && ctx.inBatch),
        batchState: batchState || (ctx && ctx.batchState) || null,
        loopVars: ctx && ctx.loopVars ? ctx.loopVars : null,
        batchArgs: ctx && ctx.batchArgs ? ctx.batchArgs : null,
        out: ctx && ctx.out ? ctx.out : null,
        err: ctx && ctx.err ? ctx.err : null,
        suppressPromptEcho: true,
        alreadyExpanded: Boolean(ctx && ctx.alreadyExpanded)
      });
    }
  }

  function parseCompareOperand(src, idx) {
    let i = skipWs(src, idx);
    let out = '';
    let quote = null;
    while (i < src.length) {
      const ch = src[i];
      if (quote) {
        out += ch;
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"') {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '=' && src[i + 1] === '=') break;
      if (/\s/.test(ch)) break;
      out += ch;
      i += 1;
    }
    return { value: out, next: i };
  }

  async function evalIfCommand(rawRest, runtime, ctx) {
    const errOut = ctx && ctx.err ? ctx.err : function (m) { runtime.printLine(m, 'is-err'); };
    let rest = String(rawRest || '').trim();
    if (!rest) {
      errOut('The syntax of the command is incorrect.');
      runtime.setErrorLevel(1);
      return;
    }

    let caseInsensitive = false;
    let negate = false;

    for (let pass = 0; pass < 2; pass++) {
      const first = readWord(rest, 0);
      const upper = first.word.toUpperCase();
      if (upper === '/I') {
        caseInsensitive = true;
        rest = rest.slice(first.next).trim();
      } else if (upper === 'NOT') {
        negate = !negate;
        rest = rest.slice(first.next).trim();
      } else {
        break;
      }
    }

    let cond = false;
    let bodyStart = '';

    const head = readWord(rest, 0);
    const headUpper = head.word.toUpperCase();

    if (headUpper === 'EXIST') {
      const targetTok = readWord(rest, head.next);
      const rawTarget = stripOuterQuotes(targetTok.word);
      if (!rawTarget) {
        errOut('The syntax of the command is incorrect.');
        runtime.setErrorLevel(1);
        return;
      }
      if (runtime.fs.hasWildcard(rawTarget)) {
        cond = runtime.fs.expandWildcard(rawTarget, runtime.state.cwd, { showHidden: true }).length > 0;
      } else {
        const resolved = runtime.fs.resolvePath(rawTarget, runtime.state.cwd);
        cond = runtime.fs.isFile(resolved) || runtime.fs.isDir(resolved);
      }
      bodyStart = rest.slice(targetTok.next);
    } else if (headUpper === 'DEFINED') {
      const varTok = readWord(rest, head.next);
      const varName = varTok.word;
      if (!varName) {
        errOut('The syntax of the command is incorrect.');
        runtime.setErrorLevel(1);
        return;
      }
      const val = Parser.getEnvValueCaseInsensitive(runtime.env, varName);
      cond = val !== undefined && val !== '';
      bodyStart = rest.slice(varTok.next);
    } else if (headUpper === 'ERRORLEVEL') {
      const numTok = readWord(rest, head.next);
      const threshold = parseInt(numTok.word, 10);
      if (Number.isNaN(threshold)) {
        errOut('The syntax of the command is incorrect.');
        runtime.setErrorLevel(1);
        return;
      }
      cond = runtime.getErrorLevel() >= threshold;
      bodyStart = rest.slice(numTok.next);
    } else if (headUpper === 'CMDEXTVERSION') {
      const numTok = readWord(rest, head.next);
      const threshold = parseInt(numTok.word, 10);
      cond = !Number.isNaN(threshold) && 2 >= threshold;
      bodyStart = rest.slice(numTok.next);
    } else {
      const lhsTok = parseCompareOperand(rest, 0);
      let j = skipWs(rest, lhsTok.next);
      let op = null;
      let rhsTok = null;

      if (rest[j] === '=' && rest[j + 1] === '=') {
        op = '==';
        rhsTok = readWord(rest, j + 2);
      } else {
        const opTok = readWord(rest, j);
        const opUpper = opTok.word.toUpperCase();
        if (['EQU', 'NEQ', 'LSS', 'LEQ', 'GTR', 'GEQ'].indexOf(opUpper) !== -1) {
          op = opUpper;
          rhsTok = readWord(rest, opTok.next);
        }
      }

      if (!op || !rhsTok) {
        errOut('The syntax of the command is incorrect.');
        runtime.setErrorLevel(1);
        return;
      }

      const lhsRaw = lhsTok.value;
      const rhsRaw = rhsTok.value;
      if (op === '==') {
        const a = caseInsensitive ? lhsRaw.toLowerCase() : lhsRaw;
        const b = caseInsensitive ? rhsRaw.toLowerCase() : rhsRaw;
        cond = a === b;
      } else {
        const aClean = stripOuterQuotes(lhsRaw);
        const bClean = stripOuterQuotes(rhsRaw);
        if (isIntString(aClean) && isIntString(bClean)) {
          const an = parseInt(aClean, 0);
          const bn = parseInt(bClean, 0);
          if (op === 'EQU') cond = an === bn;
          else if (op === 'NEQ') cond = an !== bn;
          else if (op === 'LSS') cond = an < bn;
          else if (op === 'LEQ') cond = an <= bn;
          else if (op === 'GTR') cond = an > bn;
          else if (op === 'GEQ') cond = an >= bn;
        } else {
          const aStr = caseInsensitive ? aClean.toLowerCase() : aClean;
          const bStr = caseInsensitive ? bClean.toLowerCase() : bClean;
          const cmp = aStr < bStr ? -1 : (aStr > bStr ? 1 : 0);
          if (op === 'EQU') cond = cmp === 0;
          else if (op === 'NEQ') cond = cmp !== 0;
          else if (op === 'LSS') cond = cmp < 0;
          else if (op === 'LEQ') cond = cmp <= 0;
          else if (op === 'GTR') cond = cmp > 0;
          else if (op === 'GEQ') cond = cmp >= 0;
        }
      }
      bodyStart = rest.slice(rhsTok.next);
    }

    if (negate) cond = !cond;
    const split = splitBodyAndElse(bodyStart);
    if (split.syntaxError) {
      errOut(split.syntaxError);
      runtime.setErrorLevel(1);
      return;
    }

    if (cond) {
      if (split.trueBody) await execBody(split.trueBody, runtime, ctx, ctx && ctx.batchState);
    } else if (split.falseBody) {
      await execBody(split.falseBody, runtime, ctx, ctx && ctx.batchState);
    }
  }

  function parseForFOptions(optStr) {
    const opts = {
      delims: ' \t',
      tokens: [1],
      tokenRestIndex: null,
      skip: 0,
      eol: ';',
      usebackq: false
    };
    const raw = stripOuterQuotes(optStr || '');
    const tokens = [];
    let cur = '';
    let q = null;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '"' && !q) { q = ch; continue; }
      if (ch === q) { q = null; continue; }
      if (/\s/.test(ch) && !q) {
        if (cur) { tokens.push(cur); cur = ''; }
      } else {
        cur += ch;
      }
    }
    if (cur) tokens.push(cur);

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const lower = t.toLowerCase();
      if (lower.startsWith('delims=')) {
        opts.delims = t.slice(7);
      } else if (lower.startsWith('skip=')) {
        const n = parseInt(t.slice(5), 10);
        if (!Number.isNaN(n) && n >= 0) opts.skip = n;
      } else if (lower.startsWith('eol=')) {
        opts.eol = t.slice(4);
      } else if (lower === 'usebackq') {
        opts.usebackq = true;
      } else if (lower.startsWith('tokens=')) {
        const spec = t.slice(7);
        const parts = spec.split(',');
        const parsed = [];
        for (let p = 0; p < parts.length; p++) {
          const item = parts[p].trim();
          if (item === '*') {
            opts.tokenRestIndex = parsed.length > 0 ? Math.max.apply(null, parsed) + 1 : 1;
            break;
          }
          if (item.endsWith('*')) {
            const num = parseInt(item.slice(0, -1), 10);
            if (!Number.isNaN(num) && num >= 1) {
              opts.tokenRestIndex = num;
            }
            break;
          }
          const range = item.split('-');
          if (range.length === 2) {
            const a = parseInt(range[0], 10);
            const b = parseInt(range[1], 10);
            if (!Number.isNaN(a) && !Number.isNaN(b) && a <= b) {
              for (let k = a; k <= b && k <= 26; k++) parsed.push(k);
            }
          } else {
            const num = parseInt(item, 10);
            if (!Number.isNaN(num) && num >= 1) parsed.push(num);
          }
        }
        if (parsed.length > 0 || opts.tokenRestIndex !== null) {
          opts.tokens = parsed;
        }
      }
    }
    return opts;
  }

  function splitForFLine(line, delims) {
    if (!delims) return [line];
    const escaped = delims.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('[' + escaped + ']+');
    const trimmed = line.replace(new RegExp('^[' + escaped + ']+'), '');
    return trimmed.split(re);
  }

  function splitForFRest(line, delims, tokenIndex) {
    if (!delims) return tokenIndex === 1 ? line : '';
    const escaped = delims.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sepRe = new RegExp('[' + escaped + ']+', 'g');
    let idx = 0;
    const startTrim = line.match(new RegExp('^[' + escaped + ']+'));
    if (startTrim) idx = startTrim[0].length;
    if (tokenIndex <= 1) return line.slice(idx);
    let count = 1;
    sepRe.lastIndex = idx;
    let m;
    while ((m = sepRe.exec(line)) !== null) {
      count += 1;
      if (count === tokenIndex) {
        return line.slice(m.index + m[0].length);
      }
    }
    return '';
  }

  function parseSetItems(setText) {
    const items = [];
    let i = 0;
    const s = String(setText || '');
    while (i < s.length) {
      while (i < s.length && /[\s,;]/.test(s[i])) i += 1;
      if (i >= s.length) break;
      let tok = '';
      let q = null;
      while (i < s.length) {
        const ch = s[i];
        if (q) {
          if (ch === q) q = null;
          else tok += ch;
          i += 1;
          continue;
        }
        if (ch === '"') {
          q = ch;
          i += 1;
          continue;
        }
        if (/[\s,;]/.test(ch)) break;
        tok += ch;
        i += 1;
      }
      if (tok) items.push(tok);
    }
    return items;
  }

  async function evalForCommand(rawRest, runtime, ctx) {
    const errOut = ctx && ctx.err ? ctx.err : function (m) { runtime.printLine(m, 'is-err'); };
    let rest = String(rawRest || '').trim();
    if (!rest) {
      errOut('The syntax of the command is incorrect.');
      runtime.setErrorLevel(1);
      return;
    }

    let mode = 'default';
    let forFOpts = null;
    let recursiveRoot = null;

    const first = readWord(rest, 0);
    const firstUpper = first.word.toUpperCase();
    if (firstUpper === '/L' || firstUpper === '/D' || firstUpper === '/R' || firstUpper === '/F') {
      mode = firstUpper.slice(1);
      rest = rest.slice(first.next).trim();
      if (mode === 'F') {
        const maybeOpt = readWord(rest, 0);
        if (maybeOpt.word.startsWith('"')) {
          forFOpts = parseForFOptions(maybeOpt.word);
          rest = rest.slice(maybeOpt.next).trim();
        } else {
          forFOpts = parseForFOptions('');
        }
      } else if (mode === 'R') {
        const maybeRoot = readWord(rest, 0);
        if (!/^%%?[A-Za-z]$/.test(maybeRoot.word)) {
          recursiveRoot = stripOuterQuotes(maybeRoot.word);
          rest = rest.slice(maybeRoot.next).trim();
        }
      }
    }

    // Parse loop variable (%i or %%i)
    const varTok = readWord(rest, 0);
    const varMatch = varTok.word.match(/^%%?([A-Za-z])$/);
    if (!varMatch) {
      errOut(varTok.word + ' was unexpected at this time.');
      runtime.setErrorLevel(1);
      return;
    }
    const loopVar = varMatch[1];
    rest = rest.slice(varTok.next).trim();

    // Expect IN
    const inTok = readWord(rest, 0);
    if (inTok.word.toUpperCase() !== 'IN') {
      errOut('IN was unexpected at this time.');
      runtime.setErrorLevel(1);
      return;
    }
    rest = rest.slice(inTok.next).trim();

    if (!rest.startsWith('(')) {
      errOut('The syntax of the command is incorrect.');
      runtime.setErrorLevel(1);
      return;
    }
    const closeSet = findMatchingParen(rest, 0);
    if (closeSet === -1) {
      errOut('The syntax of the command is incorrect.');
      runtime.setErrorLevel(1);
      return;
    }
    const setText = rest.slice(1, closeSet).trim();
    rest = rest.slice(closeSet + 1).trim();

    // Expect DO
    const doTok = readWord(rest, 0);
    if (doTok.word.toUpperCase() !== 'DO') {
      errOut('DO was unexpected at this time.');
      runtime.setErrorLevel(1);
      return;
    }
    let body = rest.slice(doTok.next).trim();
    if (body.startsWith('(')) {
      const closeBody = findMatchingParen(body, 0);
      if (closeBody !== -1) {
        body = body.slice(1, closeBody).trim();
      }
    }
    if (!body) {
      errOut('The syntax of the command is incorrect.');
      runtime.setErrorLevel(1);
      return;
    }

    const baseLoopVars = Object.assign({}, ctx && ctx.loopVars ? ctx.loopVars : {});
    const batchState = ctx && ctx.batchState ? ctx.batchState : null;

    async function runIteration(iterLoopVars) {
      if (runtime.isAborted && runtime.isAborted()) return false;
      if (batchState && (batchState.exitRequested || batchState.jumped)) return false;
      const expandedBody = Parser.expandVars(body, runtime.env, {
        dynamicVars: runtime.getDynamicVars(),
        batchMode: Boolean(ctx && ctx.inBatch),
        batchArgs: ctx && ctx.batchArgs ? ctx.batchArgs : null,
        loopVars: iterLoopVars
      });
      await execBody(expandedBody, runtime, Object.assign({}, ctx, {
        loopVars: iterLoopVars,
        alreadyExpanded: true
      }), batchState);
      return true;
    }

    if (mode === 'L') {
      const nums = setText.split(/[\s,]+/).filter(Boolean).map(function (n) { return parseInt(n, 0); });
      if (nums.length !== 3 || nums.some(Number.isNaN)) {
        errOut('The syntax of the command is incorrect.');
        runtime.setErrorLevel(1);
        return;
      }
      const start = nums[0];
      const step = nums[1];
      const end = nums[2];
      if (step === 0) {
        errOut('FOR /L step cannot be zero.');
        runtime.setErrorLevel(1);
        return;
      }
      let iters = 0;
      for (let v = start; step > 0 ? v <= end : v >= end; v += step) {
        iters += 1;
        if (iters > MAX_FOR_ITERS) {
          errOut('FOR /L iteration limit (' + MAX_FOR_ITERS + ') exceeded.');
          runtime.setErrorLevel(1);
          return;
        }
        const nextVars = Object.assign({}, baseLoopVars);
        nextVars[loopVar] = String(v);
        const cont = await runIteration(nextVars);
        if (!cont) break;
      }
      return;
    }

    if (mode === 'D') {
      const patterns = parseSetItems(setText);
      for (let p = 0; p < patterns.length; p++) {
        const matches = runtime.fs.expandWildcard(patterns[p], runtime.state.cwd, { dirsOnly: true, showHidden: false });
        for (let m = 0; m < matches.length; m++) {
          const nextVars = Object.assign({}, baseLoopVars);
          nextVars[loopVar] = matches[m];
          const cont = await runIteration(nextVars);
          if (!cont) return;
        }
      }
      return;
    }

    if (mode === 'R') {
      const rootDir = recursiveRoot ? runtime.fs.resolvePath(recursiveRoot, runtime.state.cwd) : runtime.state.cwd;
      if (!runtime.fs.isDir(rootDir)) {
        errOut('The system cannot find the path specified.');
        runtime.setErrorLevel(1);
        return;
      }
      const patterns = parseSetItems(setText);
      const dirsToWalk = [rootDir];
      const allDirs = runtime.fs.getAllDirs();
      const rootPrefix = rootDir === '/' ? '/' : rootDir + '/';
      allDirs.forEach(function (d) {
        if (d.indexOf(rootPrefix) === 0) dirsToWalk.push(d);
      });
      for (let d = 0; d < dirsToWalk.length; d++) {
        const curDir = dirsToWalk[d];
        for (let p = 0; p < patterns.length; p++) {
          const pat = patterns[p];
          if (runtime.fs.hasWildcard(pat)) {
            const matches = runtime.fs.expandWildcard(
              runtime.fs.joinPath(curDir, pat),
              curDir,
              { filesOnly: true, showHidden: false }
            );
            for (let m = 0; m < matches.length; m++) {
              const nextVars = Object.assign({}, baseLoopVars);
              nextVars[loopVar] = matches[m];
              const cont = await runIteration(nextVars);
              if (!cont) return;
            }
          } else {
            const nextVars = Object.assign({}, baseLoopVars);
            nextVars[loopVar] = runtime.fs.joinPath(curDir, pat);
            const cont = await runIteration(nextVars);
            if (!cont) return;
          }
        }
      }
      return;
    }

    if (mode === 'F') {
      let sourceText = '';
      if (setText.startsWith('"') && setText.endsWith('"') && !forFOpts.usebackq) {
        sourceText = setText.slice(1, -1);
      } else if ((setText.startsWith("'") && setText.endsWith("'")) ||
        (forFOpts.usebackq && setText.startsWith('`') && setText.endsWith('`'))) {
        const innerCmd = setText.slice(1, -1);
        const captured = [];
        await runtime.executeLine(innerCmd, {
          inBatch: Boolean(ctx && ctx.inBatch),
          loopVars: baseLoopVars,
          batchArgs: ctx && ctx.batchArgs ? ctx.batchArgs : null,
          out: function (line) { captured.push(String(line)); },
          err: errOut,
          suppressPromptEcho: true
        });
        sourceText = captured.join('\n');
      } else {
        const fileItems = parseSetItems(setText);
        const parts = [];
        for (let f = 0; f < fileItems.length; f++) {
          const target = runtime.fs.resolvePath(fileItems[f], runtime.state.cwd);
          if (!runtime.fs.isFile(target)) {
            errOut('The system cannot find the file ' + fileItems[f] + '.');
            runtime.setErrorLevel(1);
            return;
          }
          try {
            parts.push(await runtime.fetchFileText(target));
          } catch (err) {
            errOut(err && err.message ? err.message : String(err));
            runtime.setErrorLevel(1);
            return;
          }
        }
        sourceText = parts.join('\n');
      }

      const lines = sourceText.split(/\r?\n/);
      let iters = 0;
      for (let i = forFOpts.skip; i < lines.length; i++) {
        const line = lines[i];
        if (!line) continue;
        if (forFOpts.eol && line.startsWith(forFOpts.eol[0])) continue;
        iters += 1;
        if (iters > MAX_FOR_ITERS) {
          errOut('FOR /F iteration limit (' + MAX_FOR_ITERS + ') exceeded.');
          runtime.setErrorLevel(1);
          return;
        }
        const parts = splitForFLine(line, forFOpts.delims);
        const nextVars = Object.assign({}, baseLoopVars);
        let varCode = loopVar.charCodeAt(0);
        for (let t = 0; t < forFOpts.tokens.length; t++) {
          const tokIdx = forFOpts.tokens[t];
          const ch = String.fromCharCode(varCode);
          nextVars[ch] = parts[tokIdx - 1] !== undefined ? parts[tokIdx - 1] : '';
          varCode += 1;
        }
        if (forFOpts.tokenRestIndex !== null) {
          const ch = String.fromCharCode(varCode);
          nextVars[ch] = splitForFRest(line, forFOpts.delims, forFOpts.tokenRestIndex);
        }
        const cont = await runIteration(nextVars);
        if (!cont) break;
      }
      return;
    }

    // Default FOR %i IN (a b c) DO ...
    const items = parseSetItems(setText);
    let iters = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const expanded = runtime.fs.hasWildcard(item)
        ? runtime.fs.expandWildcard(item, runtime.state.cwd, { filesOnly: true, showHidden: false })
        : [item];
      for (let j = 0; j < expanded.length; j++) {
        iters += 1;
        if (iters > MAX_FOR_ITERS) {
          errOut('FOR iteration limit (' + MAX_FOR_ITERS + ') exceeded.');
          runtime.setErrorLevel(1);
          return;
        }
        const nextVars = Object.assign({}, baseLoopVars);
        nextVars[loopVar] = expanded[j];
        const cont = await runIteration(nextVars);
        if (!cont) return;
      }
    }
  }

  function joinMultilineBlocks(rawLines) {
    // Returns array of { text, rawLines } logical statements keeping paren blocks intact
    const result = [];
    let i = 0;
    while (i < rawLines.length) {
      let line = rawLines[i];
      const trimmed = line.trim();
      if (!trimmed || /^::/.test(trimmed) || /^rem(\s|$)/i.test(trimmed)) {
        result.push(trimmed);
        i += 1;
        continue;
      }
      // Track paren depth only for lines starting with IF / FOR / @IF / @FOR or ending with '('
      const startsControl = /^@?(if|for)\s/i.test(trimmed);
      if (startsControl) {
        let buf = trimmed;
        let depth = 0;
        let quote = null;
        function updateDepth(str) {
          for (let k = 0; k < str.length; k++) {
            const ch = str[k];
            if (quote) { if (ch === quote) quote = null; continue; }
            if (ch === '^' && k + 1 < str.length) { k += 1; continue; }
            if (ch === '"') { quote = ch; continue; }
            if (ch === '(') depth += 1;
            else if (ch === ')' && depth > 0) depth -= 1;
          }
        }
        updateDepth(buf);
        while (depth > 0 && i + 1 < rawLines.length) {
          i += 1;
          const nextLine = rawLines[i].trim();
          buf += '\n' + nextLine;
          updateDepth(nextLine);
        }
        // Check if next line starts with ELSE
        while (depth === 0 && i + 1 < rawLines.length && /^else(\s|$|\()/i.test(rawLines[i + 1].trim())) {
          i += 1;
          const elseLine = rawLines[i].trim();
          buf += '\n' + elseLine;
          updateDepth(elseLine);
          while (depth > 0 && i + 1 < rawLines.length) {
            i += 1;
            const nextLine = rawLines[i].trim();
            buf += '\n' + nextLine;
            updateDepth(nextLine);
          }
        }
        result.push(buf);
      } else {
        result.push(trimmed);
      }
      i += 1;
    }
    return result;
  }

  async function runBatchScript(lines, scriptArgs, runtime, ctx) {
    const out = ctx && ctx.out ? ctx.out : function (m, cls) { runtime.printLine(m, cls); };
    const errOut = ctx && ctx.err ? ctx.err : function (m) { runtime.printLine(m, 'is-err'); };
    const logicalLines = joinMultilineBlocks(Array.isArray(lines) ? lines : String(lines || '').split(/\r?\n/));

    const labels = new Map();
    for (let i = 0; i < logicalLines.length; i++) {
      const l = logicalLines[i];
      if (l.startsWith(':') && !l.startsWith('::')) {
        const name = l.slice(1).trim().split(/\s+/)[0].toLowerCase();
        if (name && !labels.has(name)) {
          labels.set(name, i);
        }
      }
    }

    const batchState = {
      ip: 0,
      executed: 0,
      labels: labels,
      args: Array.isArray(scriptArgs) ? scriptArgs.slice() : ['script.bat'],
      localStack: [],
      callStack: [],
      exitRequested: false,
      exitCode: 0,
      jumped: false,
      shift: function (startIdx) {
        const n = typeof startIdx === 'number' && startIdx >= 0 ? startIdx : 0;
        if (n < batchState.args.length) {
          batchState.args.splice(n, 1);
        }
      },
      pushLocal: function () {
        batchState.localStack.push({
          env: new Map(runtime.env),
          cwd: runtime.state.cwd,
          echoOn: runtime.state.echoOn
        });
      },
      popLocal: function () {
        if (batchState.localStack.length === 0) return;
        const snap = batchState.localStack.pop();
        runtime.env.clear();
        snap.env.forEach(function (v, k) { runtime.env.set(k, v); });
        runtime.state.cwd = snap.cwd;
        runtime.state.echoOn = snap.echoOn;
        if (runtime.updatePrompt) runtime.updatePrompt();
      },
      gotoLabel: function (labelRaw) {
        const target = String(labelRaw || '').replace(/^:/, '').trim().toLowerCase();
        if (target === 'eof') {
          if (batchState.callStack.length > 0) {
            const frame = batchState.callStack.pop();
            batchState.ip = frame.returnIp;
            batchState.args = frame.args;
          } else {
            batchState.ip = logicalLines.length;
          }
          batchState.jumped = true;
          return true;
        }
        if (!labels.has(target)) {
          errOut('The system cannot find the batch label specified - ' + labelRaw);
          runtime.setErrorLevel(1);
          batchState.exitRequested = true;
          return false;
        }
        batchState.ip = labels.get(target) + 1;
        batchState.jumped = true;
        return true;
      },
      callLabel: function (labelRaw, callArgs) {
        const target = String(labelRaw || '').replace(/^:/, '').trim().toLowerCase();
        if (!labels.has(target)) {
          errOut('The system cannot find the batch label specified - ' + labelRaw);
          runtime.setErrorLevel(1);
          return false;
        }
        if (batchState.callStack.length >= MAX_CALL_DEPTH) {
          errOut('Call recursion limit exceeded.');
          runtime.setErrorLevel(1);
          return false;
        }
        batchState.callStack.push({
          returnIp: batchState.ip,
          args: batchState.args.slice()
        });
        batchState.args = [batchState.args[0]].concat(callArgs || []);
        batchState.ip = labels.get(target) + 1;
        batchState.jumped = true;
        return true;
      }
    };

    const prevEcho = runtime.state.echoOn;
    while (batchState.ip < logicalLines.length) {
      if (runtime.isAborted && runtime.isAborted()) {
        errOut('^C');
        runtime.setErrorLevel(1);
        break;
      }
      if (batchState.exitRequested) break;

      batchState.executed += 1;
      if (batchState.executed > MAX_SCRIPT_LINES) {
        errOut('Batch execution limit (' + MAX_SCRIPT_LINES + ' lines) exceeded.');
        runtime.setErrorLevel(1);
        break;
      }

      const rawLine = logicalLines[batchState.ip];
      batchState.ip += 1;
      batchState.jumped = false;

      if (!rawLine) continue;
      if (rawLine.startsWith(':')) continue; // Label or :: comment

      const suppress = rawLine.startsWith('@');
      const displayLine = suppress ? rawLine.slice(1).trimStart() : rawLine;
      if (runtime.state.echoOn && !suppress) {
        out(displayLine);
      }

      await runtime.executeLine(rawLine, {
        inBatch: true,
        batchState: batchState,
        batchArgs: batchState.args,
        out: out,
        err: errOut,
        suppressPromptEcho: true
      });

      if (!batchState.jumped && batchState.ip >= logicalLines.length && batchState.callStack.length > 0) {
        const frame = batchState.callStack.pop();
        batchState.ip = frame.returnIp;
        batchState.args = frame.args;
      }
    }

    // Restore any unclosed SETLOCAL frames
    while (batchState.localStack.length > 0) {
      batchState.popLocal();
    }
    runtime.state.echoOn = prevEcho;
    return batchState.exitCode;
  }

  return {
    runBatchScript: runBatchScript,
    evalIfCommand: evalIfCommand,
    evalForCommand: evalForCommand,
    MAX_SCRIPT_LINES: MAX_SCRIPT_LINES,
    MAX_FOR_ITERS: MAX_FOR_ITERS
  };
});
