/* ==========================================================================
   apps/system/mascot/npc-script/interpreter.js
   Zero-dependency sandboxed ES5-subset interpreter for carn.si Custom NPC
   scripts.
   - NO eval(), NO new Function(), NO host global access
   - Strict CSP-compatible (runs inside a Web Worker or in-process fallback)
   - Enforces step budget, wall-time budget, call-stack depth & allocation cap
   - Blocks __proto__, constructor, prototype & legacy accessor properties
   UMD: globalThis.RCNpcScriptInterpreter / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCNpcScriptInterpreter = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var FORBIDDEN_KEYS_MAP = Object.create(null);
  ['__proto__', 'constructor', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__'].forEach(function (k) {
    FORBIDDEN_KEYS_MAP[k] = true;
  });
  var FORBIDDEN_KEYS = Object.freeze(FORBIDDEN_KEYS_MAP);

  var BLOCKED_IDENTIFIERS = Object.freeze({
    window: true,
    self: true,
    globalThis: true,
    global: true,
    document: true,
    fetch: true,
    XMLHttpRequest: true,
    WebSocket: true,
    postMessage: true,
    importScripts: true,
    process: true,
    require: true,
    module: true,
    exports: true,
    Function: true,
    eval: true,
    localStorage: true,
    sessionStorage: true,
    indexedDB: true,
    Worker: true
  });

  var KEYWORDS = Object.freeze({
    var: true,
    function: true,
    return: true,
    if: true,
    else: true,
    while: true,
    for: true,
    break: true,
    continue: true,
    try: true,
    catch: true,
    typeof: true,
    true: true,
    false: true,
    null: true,
    undefined: true
  });

  var DEFAULT_BUDGET = Object.freeze({
    maxSteps: 20000,
    maxMs: 8,
    maxCallDepth: 64,
    maxAllocations: 2000
  });

  function makeError(code, message, line, col) {
    var err = new Error(message);
    err.code = code;
    if (typeof line === 'number') err.line = line;
    if (typeof col === 'number') err.col = col;
    return err;
  }

  /* ----------------------------- Tokenizer ------------------------------ */

  function isIdentStart(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
  }

  function isIdentPart(ch) {
    var c = ch.charCodeAt(0);
    return isIdentStart(ch) || (c >= 48 && c <= 57);
  }

  function isDigit(ch) {
    var c = ch.charCodeAt(0);
    return c >= 48 && c <= 57;
  }

  function tokenize(source) {
    var src = String(source || '');
    var tokens = [];
    var i = 0;
    var line = 1;
    var col = 1;
    var len = src.length;

    function advance() {
      var ch = src.charAt(i++);
      if (ch === '\n') {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      return ch;
    }

    while (i < len) {
      var ch = src.charAt(i);
      var startLine = line;
      var startCol = col;

      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance();
        continue;
      }

      // Single-line comment
      if (ch === '/' && src.charAt(i + 1) === '/') {
        while (i < len && src.charAt(i) !== '\n') advance();
        continue;
      }

      // Multi-line comment
      if (ch === '/' && src.charAt(i + 1) === '*') {
        advance(); advance();
        var closed = false;
        while (i < len) {
          if (src.charAt(i) === '*' && src.charAt(i + 1) === '/') {
            advance(); advance();
            closed = true;
            break;
          }
          advance();
        }
        if (!closed) {
          throw makeError('SYNTAX_ERROR', 'Unterminated block comment.', startLine, startCol);
        }
        continue;
      }

      // String literal
      if (ch === '"' || ch === '\'') {
        var quote = advance();
        var str = '';
        var ended = false;
        while (i < len) {
          var sCh = advance();
          if (sCh === quote) {
            ended = true;
            break;
          }
          if (sCh === '\n') {
            throw makeError('SYNTAX_ERROR', 'Unterminated string literal.', startLine, startCol);
          }
          if (sCh === '\\') {
            if (i >= len) break;
            var esc = advance();
            if (esc === 'n') str += '\n';
            else if (esc === 'r') str += '\r';
            else if (esc === 't') str += '\t';
            else if (esc === '\\') str += '\\';
            else if (esc === '"') str += '"';
            else if (esc === '\'') str += '\'';
            else if (esc === '0') str += '\0';
            else str += esc;
          } else {
            str += sCh;
          }
        }
        if (!ended) {
          throw makeError('SYNTAX_ERROR', 'Unterminated string literal.', startLine, startCol);
        }
        tokens.push({ type: 'string', value: str, line: startLine, col: startCol });
        continue;
      }

      // Number literal
      if (isDigit(ch) || (ch === '.' && i + 1 < len && isDigit(src.charAt(i + 1)))) {
        var numStr = '';
        var seenDot = false;
        while (i < len) {
          var nCh = src.charAt(i);
          if (isDigit(nCh)) {
            numStr += advance();
          } else if (nCh === '.' && !seenDot) {
            seenDot = true;
            numStr += advance();
          } else {
            break;
          }
        }
        tokens.push({ type: 'number', value: Number(numStr), line: startLine, col: startCol });
        continue;
      }

      // Identifier or keyword
      if (isIdentStart(ch)) {
        var id = '';
        while (i < len && isIdentPart(src.charAt(i))) {
          id += advance();
        }
        tokens.push({
          type: Object.prototype.hasOwnProperty.call(KEYWORDS, id) ? 'keyword' : 'ident',
          value: id,
          line: startLine,
          col: startCol
        });
        continue;
      }

      // Multi-char operators
      var three = src.slice(i, i + 3);
      if (three === '===' || three === '!==') {
        advance(); advance(); advance();
        tokens.push({ type: 'punct', value: three, line: startLine, col: startCol });
        continue;
      }
      var two = src.slice(i, i + 2);
      if (two === '==' || two === '!=' || two === '<=' || two === '>=' ||
          two === '&&' || two === '||' || two === '+=' || two === '-=' ||
          two === '*=' || two === '/=' || two === '++' || two === '--') {
        advance(); advance();
        tokens.push({ type: 'punct', value: two, line: startLine, col: startCol });
        continue;
      }

      // Single-char punctuation
      if ('(){}[];:,.?+-*/%<>=!'.indexOf(ch) !== -1) {
        advance();
        tokens.push({ type: 'punct', value: ch, line: startLine, col: startCol });
        continue;
      }

      throw makeError('SYNTAX_ERROR', 'Unexpected character "' + ch + '".', startLine, startCol);
    }

    tokens.push({ type: 'eof', value: '', line: line, col: col });
    return tokens;
  }

  /* ------------------------------- Parser ------------------------------- */

  function parse(source) {
    var tokens = tokenize(source);
    var pos = 0;

    function peek(offset) {
      return tokens[Math.min(tokens.length - 1, pos + (offset || 0))];
    }

    function next() {
      return tokens[pos++];
    }

    function match(type, value) {
      var t = peek();
      if (t.type === type && (value === undefined || t.value === value)) {
        pos += 1;
        return t;
      }
      return null;
    }

    function expect(type, value) {
      var t = peek();
      if (t.type === type && (value === undefined || t.value === value)) {
        pos += 1;
        return t;
      }
      var expected = value !== undefined ? '"' + value + '"' : type;
      throw makeError(
        'SYNTAX_ERROR',
        'Expected ' + expected + ' but got ' + (t.type === 'eof' ? 'end of script' : '"' + t.value + '"') + '.',
        t.line,
        t.col
      );
    }

    function optionalSemicolon() {
      if (peek().type === 'punct' && peek().value === ';') {
        pos += 1;
      }
    }

    function parseProgram() {
      var body = [];
      while (peek().type !== 'eof') {
        body.push(parseStatement());
      }
      return { type: 'Program', body: body, line: 1, col: 1 };
    }

    function parseStatement() {
      var t = peek();
      if (t.type === 'punct' && t.value === '{') return parseBlock();
      if (t.type === 'punct' && t.value === ';') { next(); return { type: 'Empty', line: t.line, col: t.col }; }
      if (t.type === 'keyword') {
        if (t.value === 'var') return parseVarDecl(true);
        if (t.value === 'function') return parseFunctionDecl();
        if (t.value === 'if') return parseIf();
        if (t.value === 'while') return parseWhile();
        if (t.value === 'for') return parseFor();
        if (t.value === 'return') return parseReturn();
        if (t.value === 'break') { next(); optionalSemicolon(); return { type: 'Break', line: t.line, col: t.col }; }
        if (t.value === 'continue') { next(); optionalSemicolon(); return { type: 'Continue', line: t.line, col: t.col }; }
        if (t.value === 'try') return parseTry();
      }
      var expr = parseExpression();
      optionalSemicolon();
      return { type: 'ExprStmt', expr: expr, line: t.line, col: t.col };
    }

    function parseBlock() {
      var open = expect('punct', '{');
      var body = [];
      while (!(peek().type === 'punct' && peek().value === '}')) {
        if (peek().type === 'eof') {
          throw makeError('SYNTAX_ERROR', 'Expected "}" before end of script.', peek().line, peek().col);
        }
        body.push(parseStatement());
      }
      expect('punct', '}');
      return { type: 'Block', body: body, line: open.line, col: open.col };
    }

    function parseVarDecl(eatSemi) {
      var kw = expect('keyword', 'var');
      var decls = [];
      do {
        var id = expect('ident');
        var init = null;
        if (match('punct', '=')) {
          init = parseAssignment();
        }
        decls.push({ name: id.value, init: init, line: id.line, col: id.col });
      } while (match('punct', ','));
      if (eatSemi) optionalSemicolon();
      return { type: 'VarDecl', decls: decls, line: kw.line, col: kw.col };
    }

    function parseParams() {
      expect('punct', '(');
      var params = [];
      if (!(peek().type === 'punct' && peek().value === ')')) {
        do {
          var p = expect('ident');
          params.push(p.value);
        } while (match('punct', ','));
      }
      expect('punct', ')');
      return params;
    }

    function parseFunctionDecl() {
      var kw = expect('keyword', 'function');
      var id = expect('ident');
      var params = parseParams();
      var body = parseBlock();
      return { type: 'FunctionDecl', name: id.value, params: params, body: body, line: kw.line, col: kw.col };
    }

    function parseIf() {
      var kw = expect('keyword', 'if');
      expect('punct', '(');
      var test = parseExpression();
      expect('punct', ')');
      var consequent = parseStatement();
      var alternate = null;
      if (match('keyword', 'else')) {
        alternate = parseStatement();
      }
      return { type: 'If', test: test, consequent: consequent, alternate: alternate, line: kw.line, col: kw.col };
    }

    function parseWhile() {
      var kw = expect('keyword', 'while');
      expect('punct', '(');
      var test = parseExpression();
      expect('punct', ')');
      var body = parseStatement();
      return { type: 'While', test: test, body: body, line: kw.line, col: kw.col };
    }

    function parseFor() {
      var kw = expect('keyword', 'for');
      expect('punct', '(');
      var init = null;
      if (!(peek().type === 'punct' && peek().value === ';')) {
        if (peek().type === 'keyword' && peek().value === 'var') {
          init = parseVarDecl(false);
        } else {
          init = { type: 'ExprStmt', expr: parseExpression(), line: peek().line, col: peek().col };
        }
      }
      expect('punct', ';');
      var test = null;
      if (!(peek().type === 'punct' && peek().value === ';')) {
        test = parseExpression();
      }
      expect('punct', ';');
      var update = null;
      if (!(peek().type === 'punct' && peek().value === ')')) {
        update = parseExpression();
      }
      expect('punct', ')');
      var body = parseStatement();
      return { type: 'For', init: init, test: test, update: update, body: body, line: kw.line, col: kw.col };
    }

    function parseReturn() {
      var kw = expect('keyword', 'return');
      var arg = null;
      var t = peek();
      if (t.type !== 'eof' && !(t.type === 'punct' && (t.value === ';' || t.value === '}')) && t.line === kw.line) {
        arg = parseExpression();
      }
      optionalSemicolon();
      return { type: 'Return', arg: arg, line: kw.line, col: kw.col };
    }

    function parseTry() {
      var kw = expect('keyword', 'try');
      var block = parseBlock();
      expect('keyword', 'catch');
      expect('punct', '(');
      var param = expect('ident');
      expect('punct', ')');
      var handler = parseBlock();
      return { type: 'Try', block: block, param: param.value, handler: handler, line: kw.line, col: kw.col };
    }

    function parseExpression() {
      return parseAssignment();
    }

    function parseAssignment() {
      var left = parseTernary();
      var t = peek();
      if (t.type === 'punct' && (t.value === '=' || t.value === '+=' || t.value === '-=' || t.value === '*=' || t.value === '/=')) {
        if (left.type !== 'Ident' && left.type !== 'Member') {
          throw makeError('SYNTAX_ERROR', 'Invalid assignment target.', t.line, t.col);
        }
        next();
        var right = parseAssignment();
        return { type: 'Assign', op: t.value, left: left, right: right, line: t.line, col: t.col };
      }
      return left;
    }

    function parseTernary() {
      var test = parseLogicalOr();
      if (match('punct', '?')) {
        var cons = parseAssignment();
        expect('punct', ':');
        var alt = parseAssignment();
        return { type: 'Conditional', test: test, consequent: cons, alternate: alt, line: test.line, col: test.col };
      }
      return test;
    }

    function makeBinaryParser(nextParser, ops) {
      return function () {
        var left = nextParser();
        while (peek().type === 'punct' && ops.indexOf(peek().value) !== -1) {
          var op = next();
          var right = nextParser();
          left = { type: 'Binary', op: op.value, left: left, right: right, line: op.line, col: op.col };
        }
        return left;
      };
    }

    var parseMultiplicative = makeBinaryParser(parseUnary, ['*', '/', '%']);
    var parseAdditive = makeBinaryParser(parseMultiplicative, ['+', '-']);
    var parseRelational = makeBinaryParser(parseAdditive, ['<', '<=', '>', '>=']);
    var parseEquality = makeBinaryParser(parseRelational, ['===', '!==', '==', '!=']);
    var parseLogicalAnd = makeBinaryParser(parseEquality, ['&&']);
    var parseLogicalOr = makeBinaryParser(parseLogicalAnd, ['||']);

    function parseUnary() {
      var t = peek();
      if (t.type === 'punct' && (t.value === '!' || t.value === '-' || t.value === '+')) {
        next();
        return { type: 'Unary', op: t.value, arg: parseUnary(), line: t.line, col: t.col };
      }
      if (t.type === 'keyword' && t.value === 'typeof') {
        next();
        return { type: 'Unary', op: 'typeof', arg: parseUnary(), line: t.line, col: t.col };
      }
      if (t.type === 'punct' && (t.value === '++' || t.value === '--')) {
        next();
        var arg = parsePostfix();
        if (arg.type !== 'Ident' && arg.type !== 'Member') {
          throw makeError('SYNTAX_ERROR', 'Invalid update target.', t.line, t.col);
        }
        return { type: 'Update', op: t.value, arg: arg, prefix: true, line: t.line, col: t.col };
      }
      return parsePostfix();
    }

    function parsePostfix() {
      var expr = parseCallMember();
      var t = peek();
      if (t.type === 'punct' && (t.value === '++' || t.value === '--')) {
        if (expr.type !== 'Ident' && expr.type !== 'Member') {
          throw makeError('SYNTAX_ERROR', 'Invalid update target.', t.line, t.col);
        }
        next();
        return { type: 'Update', op: t.value, arg: expr, prefix: false, line: t.line, col: t.col };
      }
      return expr;
    }

    function parseCallMember() {
      var expr = parsePrimary();
      while (true) {
        var t = peek();
        if (t.type === 'punct' && t.value === '.') {
          next();
          var prop = next();
          if (prop.type !== 'ident' && prop.type !== 'keyword') {
            throw makeError('SYNTAX_ERROR', 'Expected property name after ".".', prop.line, prop.col);
          }
          expr = { type: 'Member', obj: expr, prop: prop.value, computed: false, line: t.line, col: t.col };
        } else if (t.type === 'punct' && t.value === '[') {
          next();
          var idxExpr = parseExpression();
          expect('punct', ']');
          expr = { type: 'Member', obj: expr, prop: idxExpr, computed: true, line: t.line, col: t.col };
        } else if (t.type === 'punct' && t.value === '(') {
          next();
          var args = [];
          if (!(peek().type === 'punct' && peek().value === ')')) {
            do {
              args.push(parseAssignment());
            } while (match('punct', ','));
          }
          expect('punct', ')');
          expr = { type: 'Call', callee: expr, args: args, line: t.line, col: t.col };
        } else {
          break;
        }
      }
      return expr;
    }

    function parsePrimary() {
      var t = peek();
      if (t.type === 'number' || t.type === 'string') {
        next();
        return { type: 'Literal', value: t.value, line: t.line, col: t.col };
      }
      if (t.type === 'keyword') {
        if (t.value === 'true') { next(); return { type: 'Literal', value: true, line: t.line, col: t.col }; }
        if (t.value === 'false') { next(); return { type: 'Literal', value: false, line: t.line, col: t.col }; }
        if (t.value === 'null') { next(); return { type: 'Literal', value: null, line: t.line, col: t.col }; }
        if (t.value === 'undefined') { next(); return { type: 'Literal', value: undefined, line: t.line, col: t.col }; }
        if (t.value === 'function') {
          next();
          var fnName = peek().type === 'ident' ? next().value : null;
          var params = parseParams();
          var body = parseBlock();
          return { type: 'FunctionExpr', name: fnName, params: params, body: body, line: t.line, col: t.col };
        }
      }
      if (t.type === 'ident') {
        next();
        return { type: 'Ident', name: t.value, line: t.line, col: t.col };
      }
      if (t.type === 'punct' && t.value === '(') {
        next();
        var inner = parseExpression();
        expect('punct', ')');
        return inner;
      }
      if (t.type === 'punct' && t.value === '[') {
        next();
        var items = [];
        if (!(peek().type === 'punct' && peek().value === ']')) {
          do {
            if (peek().type === 'punct' && peek().value === ']') break;
            items.push(parseAssignment());
          } while (match('punct', ','));
        }
        expect('punct', ']');
        return { type: 'ArrayExpr', items: items, line: t.line, col: t.col };
      }
      if (t.type === 'punct' && t.value === '{') {
        next();
        var props = [];
        if (!(peek().type === 'punct' && peek().value === '}')) {
          do {
            if (peek().type === 'punct' && peek().value === '}') break;
            var keyTok = next();
            if (keyTok.type !== 'ident' && keyTok.type !== 'string' && keyTok.type !== 'keyword' && keyTok.type !== 'number') {
              throw makeError('SYNTAX_ERROR', 'Expected object property key.', keyTok.line, keyTok.col);
            }
            var keyName = String(keyTok.value);
            if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, keyName)) {
              throw makeError('SANDBOX_FORBIDDEN', 'Forbidden property key "' + keyName + '".', keyTok.line, keyTok.col);
            }
            expect('punct', ':');
            var valNode = parseAssignment();
            props.push({ key: keyName, value: valNode, line: keyTok.line, col: keyTok.col });
          } while (match('punct', ','));
        }
        expect('punct', '}');
        return { type: 'ObjectExpr', props: props, line: t.line, col: t.col };
      }
      throw makeError(
        'SYNTAX_ERROR',
        'Unexpected token ' + (t.type === 'eof' ? 'end of script' : '"' + t.value + '"') + '.',
        t.line,
        t.col
      );
    }

    return parseProgram();
  }

  function lint(source) {
    try {
      parse(source);
      return { ok: true, error: null, line: null, col: null };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : String(err),
        code: (err && err.code) || 'SYNTAX_ERROR',
        line: (err && typeof err.line === 'number') ? err.line : 1,
        col: (err && typeof err.col === 'number') ? err.col : 1
      };
    }
  }

  /* ----------------------------- Evaluator ------------------------------ */

  var BREAK_SIGNAL = { __signal: 'break' };
  var CONTINUE_SIGNAL = { __signal: 'continue' };

  function makeSafeBuiltins() {
    var safeMath = Object.freeze({
      abs: Math.abs,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      min: Math.min,
      max: Math.max,
      sin: Math.sin,
      cos: Math.cos,
      sqrt: Math.sqrt,
      random: Math.random,
      PI: Math.PI
    });
    var safeJSON = Object.freeze({
      parse: function (s) {
        var parsed = JSON.parse(String(s));
        return sanitizeValue(parsed, 0);
      },
      stringify: function (v) {
        return JSON.stringify(v);
      }
    });
    var safeArray = Object.freeze({
      isArray: Array.isArray
    });
    return {
      Math: safeMath,
      JSON: safeJSON,
      Array: safeArray,
      Number: Number,
      String: String,
      Boolean: Boolean,
      parseInt: parseInt,
      parseFloat: parseFloat,
      isNaN: isNaN,
      isFinite: isFinite
    };
  }

  function sanitizeValue(val, depth) {
    if (depth > 10) return null;
    if (!val || typeof val !== 'object') return val;
    if (Array.isArray(val)) {
      return val.map(function (v) { return sanitizeValue(v, depth + 1); });
    }
    var out = Object.create(null);
    var keys = Object.keys(val);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, k)) continue;
      out[k] = sanitizeValue(val[k], depth + 1);
    }
    return out;
  }

  var SAFE_STRING_METHODS = Object.freeze({
    indexOf: true, lastIndexOf: true, slice: true, substring: true,
    split: true, toLowerCase: true, toUpperCase: true, trim: true,
    charAt: true, startsWith: true, endsWith: true, includes: true, replace: true
  });

  var SAFE_ARRAY_METHODS = Object.freeze({
    indexOf: true, slice: true, join: true, push: true, pop: true,
    shift: true, unshift: true, concat: true, includes: true,
    reverse: true, sort: true, filter: true, map: true, forEach: true
  });

  function isSafeFn(fn) {
    return typeof fn === 'function' && !fn.__isClosure;
  }

  function createSandbox(hostGlobals, opts) {
    var baseBudget = Object.assign({}, DEFAULT_BUDGET, opts || {});
    var globalEnv = Object.create(null);
    var builtins = makeSafeBuiltins();
    var bKeys = Object.keys(builtins);
    for (var bi = 0; bi < bKeys.length; bi++) {
      globalEnv[bKeys[bi]] = builtins[bKeys[bi]];
    }
    if (hostGlobals && typeof hostGlobals === 'object') {
      var hKeys = Object.keys(hostGlobals);
      for (var hi = 0; hi < hKeys.length; hi++) {
        var hk = hKeys[hi];
        if (!Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, hk)) {
          globalEnv[hk] = hostGlobals[hk];
        }
      }
    }

    var state = {
      steps: 0,
      maxSteps: baseBudget.maxSteps,
      maxMs: baseBudget.maxMs,
      maxCallDepth: baseBudget.maxCallDepth,
      maxAllocations: baseBudget.maxAllocations,
      allocations: 0,
      callDepth: 0,
      startTime: 0,
      lastStats: { steps: 0, ms: 0, allocations: 0 }
    };

    function resetBudget(override) {
      var b = override ? Object.assign({}, baseBudget, override) : baseBudget;
      state.steps = 0;
      state.allocations = 0;
      state.callDepth = 0;
      state.maxSteps = b.maxSteps;
      state.maxMs = b.maxMs;
      state.maxCallDepth = b.maxCallDepth;
      state.maxAllocations = b.maxAllocations;
      state.startTime = Date.now();
    }

    function tickStep(node) {
      state.steps += 1;
      if (state.steps > state.maxSteps) {
        throw makeError(
          'STEP_BUDGET_EXCEEDED',
          'Script exceeded maximum step budget (' + state.maxSteps + ').',
          node && node.line,
          node && node.col
        );
      }
      if ((state.steps & 255) === 0) {
        var elapsed = Date.now() - state.startTime;
        if (elapsed > state.maxMs) {
          throw makeError(
            'TIME_BUDGET_EXCEEDED',
            'Script exceeded maximum execution time (' + state.maxMs + 'ms).',
            node && node.line,
            node && node.col
          );
        }
      }
    }

    function recordAlloc(node) {
      state.allocations += 1;
      if (state.allocations > state.maxAllocations) {
        throw makeError(
          'MEMORY_LIMIT_EXCEEDED',
          'Script exceeded maximum allocation limit (' + state.maxAllocations + ').',
          node && node.line,
          node && node.col
        );
      }
    }

    function createScope(parent) {
      return { vars: Object.create(null), parent: parent || null };
    }

    var rootScope = { vars: globalEnv, parent: null };

    function resolveVar(scope, name, node) {
      if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, name)) {
        throw makeError('SANDBOX_FORBIDDEN', 'Access to "' + name + '" is forbidden.', node && node.line, node && node.col);
      }
      if (Object.prototype.hasOwnProperty.call(BLOCKED_IDENTIFIERS, name)) {
        return undefined;
      }
      var cur = scope;
      while (cur) {
        if (Object.prototype.hasOwnProperty.call(cur.vars, name)) {
          return cur.vars[name];
        }
        cur = cur.parent;
      }
      return undefined;
    }

    function assignVar(scope, name, val, node) {
      if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, name) ||
          Object.prototype.hasOwnProperty.call(BLOCKED_IDENTIFIERS, name)) {
        throw makeError('SANDBOX_FORBIDDEN', 'Cannot assign to "' + name + '".', node && node.line, node && node.col);
      }
      var cur = scope;
      while (cur) {
        if (Object.prototype.hasOwnProperty.call(cur.vars, name)) {
          if (cur === rootScope && Object.prototype.hasOwnProperty.call(builtins, name)) {
            throw makeError('SANDBOX_FORBIDDEN', 'Cannot overwrite built-in "' + name + '".', node && node.line, node && node.col);
          }
          cur.vars[name] = val;
          return val;
        }
        cur = cur.parent;
      }
      rootScope.vars[name] = val;
      return val;
    }

    function assertSafeProp(prop, node) {
      var key = String(prop);
      if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, key)) {
        throw makeError('SANDBOX_FORBIDDEN', 'Access to property "' + key + '" is forbidden.', node && node.line, node && node.col);
      }
      return key;
    }

    function getMember(obj, prop, node) {
      var key = assertSafeProp(prop, node);
      if (obj === null || obj === undefined) {
        throw makeError('TYPE_ERROR', 'Cannot read property "' + key + '" of ' + String(obj) + '.', node && node.line, node && node.col);
      }
      if (typeof obj === 'string') {
        if (key === 'length') return obj.length;
        if (Object.prototype.hasOwnProperty.call(SAFE_STRING_METHODS, key)) {
          return function () { return String.prototype[key].apply(obj, arguments); };
        }
        return undefined;
      }
      if (Array.isArray(obj)) {
        if (key === 'length') return obj.length;
        if (Object.prototype.hasOwnProperty.call(SAFE_ARRAY_METHODS, key)) {
          if (key === 'filter' || key === 'map' || key === 'forEach') {
            return function (cb) {
              if (!cb || !cb.__isClosure) {
                throw makeError('TYPE_ERROR', 'Callback for Array.' + key + ' must be a function.', node && node.line, node && node.col);
              }
              var res = [];
              for (var i = 0; i < obj.length; i++) {
                var r = callClosure(cb, [obj[i], i, obj], node);
                if (key === 'map') res.push(r);
                else if (key === 'filter' && r) res.push(obj[i]);
              }
              return key === 'forEach' ? undefined : res;
            };
          }
          return function () { return Array.prototype[key].apply(obj, arguments); };
        }
        if (/^(0|[1-9]\d*)$/.test(key)) {
          return obj[Number(key)];
        }
        return undefined;
      }
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        return obj[key];
      }
      return undefined;
    }

    function setMember(obj, prop, val, node) {
      var key = assertSafeProp(prop, node);
      if (!obj || typeof obj !== 'object') {
        throw makeError('TYPE_ERROR', 'Cannot set property "' + key + '" on non-object.', node && node.line, node && node.col);
      }
      if (Object.isFrozen && Object.isFrozen(obj)) {
        throw makeError('SANDBOX_FORBIDDEN', 'Cannot modify frozen object.', node && node.line, node && node.col);
      }
      obj[key] = val;
      return val;
    }

    function makeClosure(node, scope) {
      var fn = {
        __isClosure: true,
        name: node.name || null,
        params: node.params.slice(),
        body: node.body,
        scope: scope
      };
      return fn;
    }

    function callClosure(fn, args, node) {
      state.callDepth += 1;
      if (state.callDepth > state.maxCallDepth) {
        throw makeError('STACK_OVERFLOW', 'Maximum call depth (' + state.maxCallDepth + ') exceeded.', node && node.line, node && node.col);
      }
      var fnScope = createScope(fn.scope);
      if (fn.name) fnScope.vars[fn.name] = fn;
      for (var i = 0; i < fn.params.length; i++) {
        fnScope.vars[fn.params[i]] = args[i];
      }
      try {
        var result = evalBlock(fn.body, fnScope, false);
        if (result && result.__signal === 'return') return result.value;
        return undefined;
      } finally {
        state.callDepth -= 1;
      }
    }

    function callValue(callee, args, node) {
      if (callee && callee.__isClosure) {
        return callClosure(callee, args, node);
      }
      if (typeof callee === 'function') {
        state.callDepth += 1;
        if (state.callDepth > state.maxCallDepth) {
          throw makeError('STACK_OVERFLOW', 'Maximum call depth (' + state.maxCallDepth + ') exceeded.', node && node.line, node && node.col);
        }
        try {
          return callee.apply(null, args);
        } finally {
          state.callDepth -= 1;
        }
      }
      throw makeError('TYPE_ERROR', 'Value is not callable.', node && node.line, node && node.col);
    }

    function evalBlock(block, scope, reuseScope) {
      var s = reuseScope ? scope : createScope(scope);
      // Hoist function declarations inside block
      for (var h = 0; h < block.body.length; h++) {
        var hNode = block.body[h];
        if (hNode.type === 'FunctionDecl') {
          s.vars[hNode.name] = makeClosure(hNode, s);
        }
      }
      var lastVal = undefined;
      for (var i = 0; i < block.body.length; i++) {
        var stmt = block.body[i];
        var res = evalStmt(stmt, s);
        if (res && res.__signal) return res;
        if (stmt.type === 'ExprStmt') lastVal = s.__lastExpr;
      }
      return lastVal;
    }

    function evalStmt(node, scope) {
      tickStep(node);
      switch (node.type) {
        case 'Empty':
          return undefined;
        case 'Block':
          return evalBlock(node, scope, true);
        case 'VarDecl':
          for (var i = 0; i < node.decls.length; i++) {
            var d = node.decls[i];
            if (Object.prototype.hasOwnProperty.call(FORBIDDEN_KEYS, d.name) ||
                Object.prototype.hasOwnProperty.call(BLOCKED_IDENTIFIERS, d.name)) {
              throw makeError('SANDBOX_FORBIDDEN', 'Cannot declare "' + d.name + '".', d.line, d.col);
            }
            scope.vars[d.name] = d.init ? evalExpr(d.init, scope) : undefined;
          }
          return undefined;
        case 'FunctionDecl':
          scope.vars[node.name] = makeClosure(node, scope);
          return undefined;
        case 'ExprStmt':
          scope.__lastExpr = evalExpr(node.expr, scope);
          return undefined;
        case 'If':
          if (evalExpr(node.test, scope)) {
            return evalStmt(node.consequent, scope);
          }
          if (node.alternate) {
            return evalStmt(node.alternate, scope);
          }
          return undefined;
        case 'While':
          while (evalExpr(node.test, scope)) {
            tickStep(node);
            var wRes = evalStmt(node.body, scope);
            if (wRes === BREAK_SIGNAL) break;
            if (wRes === CONTINUE_SIGNAL) continue;
            if (wRes && wRes.__signal === 'return') return wRes;
          }
          return undefined;
        case 'For':
          if (node.init) evalStmt(node.init, scope);
          while (!node.test || evalExpr(node.test, scope)) {
            tickStep(node);
            var fRes = evalStmt(node.body, scope);
            if (fRes === BREAK_SIGNAL) break;
            if (fRes && fRes.__signal === 'return') return fRes;
            if (node.update) evalExpr(node.update, scope);
          }
          return undefined;
        case 'Break':
          return BREAK_SIGNAL;
        case 'Continue':
          return CONTINUE_SIGNAL;
        case 'Return':
          return { __signal: 'return', value: node.arg ? evalExpr(node.arg, scope) : undefined };
        case 'Try':
          try {
            return evalBlock(node.block, scope, true);
          } catch (err) {
            // Do NOT let user try/catch swallow budget or sandbox security errors
            if (err && (
              err.code === 'STEP_BUDGET_EXCEEDED' ||
              err.code === 'TIME_BUDGET_EXCEEDED' ||
              err.code === 'STACK_OVERFLOW' ||
              err.code === 'MEMORY_LIMIT_EXCEEDED' ||
              err.code === 'SANDBOX_FORBIDDEN'
            )) {
              throw err;
            }
            var cScope = createScope(scope);
            cScope.vars[node.param] = { message: err && err.message ? err.message : String(err) };
            return evalBlock(node.handler, cScope, true);
          }
        default:
          throw makeError('SYNTAX_ERROR', 'Unsupported statement: ' + node.type, node.line, node.col);
      }
    }

    function applyAssignOp(op, cur, val) {
      if (op === '=') return val;
      if (op === '+=') return cur + val;
      if (op === '-=') return cur - val;
      if (op === '*=') return cur * val;
      if (op === '/=') return cur / val;
      return val;
    }

    function evalExpr(node, scope) {
      tickStep(node);
      switch (node.type) {
        case 'Literal':
          return node.value;
        case 'Ident':
          return resolveVar(scope, node.name, node);
        case 'ArrayExpr': {
          recordAlloc(node);
          var arr = [];
          for (var ai = 0; ai < node.items.length; ai++) {
            arr.push(evalExpr(node.items[ai], scope));
          }
          return arr;
        }
        case 'ObjectExpr': {
          recordAlloc(node);
          var obj = Object.create(null);
          for (var oi = 0; oi < node.props.length; oi++) {
            var p = node.props[oi];
            obj[p.key] = evalExpr(p.value, scope);
          }
          return obj;
        }
        case 'FunctionExpr':
          recordAlloc(node);
          return makeClosure(node, scope);
        case 'Member': {
          var target = evalExpr(node.obj, scope);
          var prop = node.computed ? evalExpr(node.prop, scope) : node.prop;
          return getMember(target, prop, node);
        }
        case 'Call': {
          var callee = evalExpr(node.callee, scope);
          var args = [];
          for (var ci = 0; ci < node.args.length; ci++) {
            args.push(evalExpr(node.args[ci], scope));
          }
          return callValue(callee, args, node);
        }
        case 'Unary': {
          var v = evalExpr(node.arg, scope);
          if (node.op === '!') return !v;
          if (node.op === '-') return -v;
          if (node.op === '+') return +v;
          if (node.op === 'typeof') return (v && v.__isClosure) ? 'function' : typeof v;
          return undefined;
        }
        case 'Update': {
          var delta = node.op === '++' ? 1 : -1;
          if (node.arg.type === 'Ident') {
            var oldV = Number(resolveVar(scope, node.arg.name, node));
            var newV = oldV + delta;
            assignVar(scope, node.arg.name, newV, node);
            return node.prefix ? newV : oldV;
          }
          var mObj = evalExpr(node.arg.obj, scope);
          var mProp = node.arg.computed ? evalExpr(node.arg.prop, scope) : node.arg.prop;
          var oldM = Number(getMember(mObj, mProp, node));
          var newM = oldM + delta;
          setMember(mObj, mProp, newM, node);
          return node.prefix ? newM : oldM;
        }
        case 'Assign': {
          var rhs = evalExpr(node.right, scope);
          if (node.left.type === 'Ident') {
            var nextVal = node.op === '=' ? rhs : applyAssignOp(node.op, resolveVar(scope, node.left.name, node), rhs);
            return assignVar(scope, node.left.name, nextVal, node);
          }
          var aObj = evalExpr(node.left.obj, scope);
          var aProp = node.left.computed ? evalExpr(node.left.prop, scope) : node.left.prop;
          var nextM = node.op === '=' ? rhs : applyAssignOp(node.op, getMember(aObj, aProp, node), rhs);
          return setMember(aObj, aProp, nextM, node);
        }
        case 'Binary': {
          if (node.op === '&&') {
            var lv = evalExpr(node.left, scope);
            return lv ? evalExpr(node.right, scope) : lv;
          }
          if (node.op === '||') {
            var lv2 = evalExpr(node.left, scope);
            return lv2 ? lv2 : evalExpr(node.right, scope);
          }
          var l = evalExpr(node.left, scope);
          var r = evalExpr(node.right, scope);
          switch (node.op) {
            case '+': return l + r;
            case '-': return l - r;
            case '*': return l * r;
            case '/': return l / r;
            case '%': return l % r;
            case '===': return l === r;
            case '!==': return l !== r;
            case '==': return l == r; // eslint-disable-line eqeqeq
            case '!=': return l != r; // eslint-disable-line eqeqeq
            case '<': return l < r;
            case '<=': return l <= r;
            case '>': return l > r;
            case '>=': return l >= r;
            default: return undefined;
          }
        }
        case 'Conditional':
          return evalExpr(node.test, scope)
            ? evalExpr(node.consequent, scope)
            : evalExpr(node.alternate, scope);
        default:
          throw makeError('SYNTAX_ERROR', 'Unsupported expression: ' + node.type, node.line, node.col);
      }
    }

    function finishStats() {
      state.lastStats = {
        steps: state.steps,
        ms: Date.now() - state.startTime,
        allocations: state.allocations
      };
    }

    function run(source, budgetOverride) {
      var ast = parse(source);
      resetBudget(budgetOverride);
      try {
        return evalBlock(ast, rootScope, true);
      } finally {
        finishStats();
      }
    }

    function invoke(fn, args, budgetOverride) {
      resetBudget(budgetOverride);
      try {
        return callValue(fn, Array.isArray(args) ? args : [], null);
      } finally {
        finishStats();
      }
    }

    function getStats() {
      return Object.assign({}, state.lastStats);
    }

    return {
      run: run,
      invoke: invoke,
      getStats: getStats,
      isClosure: function (v) { return Boolean(v && v.__isClosure); },
      isSafeFn: isSafeFn
    };
  }

  return {
    DEFAULT_BUDGET: DEFAULT_BUDGET,
    FORBIDDEN_KEYS: FORBIDDEN_KEYS,
    BLOCKED_IDENTIFIERS: BLOCKED_IDENTIFIERS,
    tokenize: tokenize,
    parse: parse,
    lint: lint,
    createSandbox: createSandbox
  };
});
