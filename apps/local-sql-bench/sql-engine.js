(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LocalSqlEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  class SqlSyntaxError extends Error {
    constructor(message, line, column) {
      super(message);
      this.name = 'SqlSyntaxError';
      this.line = line || 1;
      this.column = column || 1;
    }
  }

  function quoteIdent(name) {
    return '"' + String(name == null ? '' : name).replace(/"/g, '""') + '"';
  }

  function sanitizeIdentifier(name, fallback) {
    const raw = String(name == null ? '' : name).trim();
    if (!raw) return fallback || 'col';
    const cleaned = raw
      .replace(/^\uFEFF/, '')
      .replace(/[\x00-\x1f\x7f]/g, '')
      .replace(/\s+/g, '_');
    return cleaned || fallback || 'col';
  }

  function sqlLiteral(value) {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
    return "'" + String(value).replace(/'/g, "''") + "'";
  }

  const KEYWORDS = new Set([
    'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'AS', 'AND', 'OR', 'NOT',
    'INNER', 'LEFT', 'OUTER', 'JOIN', 'ON', 'CROSS',
    'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'NULLS', 'FIRST', 'LAST',
    'LIMIT', 'OFFSET', 'WITH',
    'IN', 'IS', 'NULL', 'TRUE', 'FALSE', 'LIKE', 'ILIKE', 'BETWEEN',
    'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'CAST',
    'CREATE', 'TABLE', 'IF', 'EXISTS', 'DROP', 'INSERT', 'INTO', 'VALUES',
    'DELETE', 'UPDATE', 'SET', 'EXPLAIN', 'UNION'
  ]);

  const AGG_FUNCS = new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']);

  function tokenize(sql) {
    const src = String(sql || '');
    const tokens = [];
    let i = 0;
    let line = 1;
    let col = 1;

    function advance(n) {
      for (let k = 0; k < (n || 1); k++) {
        if (src[i] === '\n') {
          line++;
          col = 1;
        } else {
          col++;
        }
        i++;
      }
    }

    while (i < src.length) {
      const ch = src[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
        advance(1);
        continue;
      }
      // Line comment --
      if (ch === '-' && src[i + 1] === '-') {
        while (i < src.length && src[i] !== '\n') advance(1);
        continue;
      }
      // Block comment /* ... */
      if (ch === '/' && src[i + 1] === '*') {
        const sl = line;
        const sc = col;
        advance(2);
        let closed = false;
        while (i < src.length) {
          if (src[i] === '*' && src[i + 1] === '/') {
            advance(2);
            closed = true;
            break;
          }
          advance(1);
        }
        if (!closed) {
          throw new SqlSyntaxError('Unterminated block comment', sl, sc);
        }
        continue;
      }

      const startLine = line;
      const startCol = col;

      // Single-quoted string literal
      if (ch === "'") {
        advance(1);
        let val = '';
        let closed = false;
        while (i < src.length) {
          if (src[i] === "'") {
            if (src[i + 1] === "'") {
              val += "'";
              advance(2);
            } else {
              advance(1);
              closed = true;
              break;
            }
          } else {
            val += src[i];
            advance(1);
          }
        }
        if (!closed) {
          throw new SqlSyntaxError('Unterminated string literal', startLine, startCol);
        }
        tokens.push({ type: 'STRING', value: val, line: startLine, col: startCol });
        continue;
      }

      // Double-quoted or backtick identifier
      if (ch === '"' || ch === '`') {
        const quote = ch;
        advance(1);
        let val = '';
        let closed = false;
        while (i < src.length) {
          if (src[i] === quote) {
            if (src[i + 1] === quote) {
              val += quote;
              advance(2);
            } else {
              advance(1);
              closed = true;
              break;
            }
          } else {
            val += src[i];
            advance(1);
          }
        }
        if (!closed) {
          throw new SqlSyntaxError('Unterminated quoted identifier', startLine, startCol);
        }
        tokens.push({ type: 'IDENT', value: val, quoted: true, line: startLine, col: startCol });
        continue;
      }

      // Number literal
      if ((ch >= '0' && ch <= '9') || (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
        let numStr = '';
        while (i < src.length && src[i] >= '0' && src[i] <= '9') {
          numStr += src[i];
          advance(1);
        }
        if (src[i] === '.') {
          numStr += '.';
          advance(1);
          while (i < src.length && src[i] >= '0' && src[i] <= '9') {
            numStr += src[i];
            advance(1);
          }
        }
        if ((src[i] === 'e' || src[i] === 'E')) {
          numStr += src[i];
          advance(1);
          if (src[i] === '+' || src[i] === '-') {
            numStr += src[i];
            advance(1);
          }
          while (i < src.length && src[i] >= '0' && src[i] <= '9') {
            numStr += src[i];
            advance(1);
          }
        }
        tokens.push({ type: 'NUMBER', value: Number(numStr), raw: numStr, line: startLine, col: startCol });
        continue;
      }

      // Parameter placeholder
      if (ch === '?') {
        advance(1);
        tokens.push({ type: 'PARAM', value: '?', line: startLine, col: startCol });
        continue;
      }

      // Two-char operators
      const two = src.slice(i, i + 2);
      if (two === '!=' || two === '<>' || two === '<=' || two === '>=' || two === '||') {
        advance(2);
        tokens.push({ type: 'OP', value: two, line: startLine, col: startCol });
        continue;
      }

      // Single-char operators & punctuation
      if ('=<>+-*/%(),.;'.includes(ch)) {
        advance(1);
        tokens.push({ type: 'OP', value: ch, line: startLine, col: startCol });
        continue;
      }

      // Word (keyword or identifier)
      if (/[A-Za-z_]/.test(ch)) {
        let word = '';
        while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) {
          word += src[i];
          advance(1);
        }
        const upper = word.toUpperCase();
        if (KEYWORDS.has(upper)) {
          tokens.push({ type: 'KW', value: upper, raw: word, line: startLine, col: startCol });
        } else {
          tokens.push({ type: 'IDENT', value: word, quoted: false, line: startLine, col: startCol });
        }
        continue;
      }

      throw new SqlSyntaxError('Unexpected character "' + ch + '"', startLine, startCol);
    }

    tokens.push({ type: 'EOF', value: '', line, col });
    return tokens;
  }

  function stripLeadingComments(sql) {
    const tokens = tokenize(sql);
    return tokens.length > 0 ? tokens[0] : { type: 'EOF', value: '' };
  }

  function isReadOnlyStatement(sql) {
    try {
      const statements = splitStatements(sql);
      if (statements.length === 0) return true;
      for (let i = 0; i < statements.length; i++) {
        const first = statements[i][0];
        if (!first || first.type === 'EOF') continue;
        if (!(first.type === 'KW' && (first.value === 'SELECT' || first.value === 'WITH' || first.value === 'EXPLAIN'))) {
          return false;
        }
      }
      return true;
    } catch (_e) {
      return false;
    }
  }

  function splitStatements(sql) {
    const tokens = tokenize(sql);
    const statements = [];
    let current = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === 'EOF') {
        if (current.length > 0) {
          current.push(tok);
          statements.push(current);
        }
        break;
      }
      if (tok.type === 'OP' && tok.value === ';') {
        if (current.length > 0) {
          current.push({ type: 'EOF', value: '', line: tok.line, col: tok.col });
          statements.push(current);
          current = [];
        }
        continue;
      }
      current.push(tok);
    }
    return statements;
  }

  // Recursive descent SQL parser
  class Parser {
    constructor(tokens, paramState) {
      this.tokens = tokens;
      this.pos = 0;
      this.paramState = paramState || { index: 0 };
    }

    peek(offset) {
      const idx = this.pos + (offset || 0);
      if (idx >= this.tokens.length) return this.tokens[this.tokens.length - 1];
      return this.tokens[idx];
    }

    next() {
      const tok = this.peek(0);
      if (tok.type !== 'EOF') this.pos++;
      return tok;
    }

    isKw(word, offset) {
      const tok = this.peek(offset);
      return tok.type === 'KW' && tok.value === word;
    }

    isOp(op, offset) {
      const tok = this.peek(offset);
      return tok.type === 'OP' && tok.value === op;
    }

    matchKw(word) {
      if (this.isKw(word)) {
        this.pos++;
        return true;
      }
      return false;
    }

    matchOp(op) {
      if (this.isOp(op)) {
        this.pos++;
        return true;
      }
      return false;
    }

    expectKw(word) {
      const tok = this.peek();
      if (tok.type === 'KW' && tok.value === word) {
        this.pos++;
        return tok;
      }
      throw new SqlSyntaxError('Expected ' + word + ', got ' + (tok.value || tok.type), tok.line, tok.col);
    }

    expectOp(op) {
      const tok = this.peek();
      if (tok.type === 'OP' && tok.value === op) {
        this.pos++;
        return tok;
      }
      throw new SqlSyntaxError('Expected "' + op + '", got "' + (tok.value || tok.type) + '"', tok.line, tok.col);
    }

    parseIdent() {
      const tok = this.peek();
      if (tok.type === 'IDENT' || (tok.type === 'KW' && !['SELECT', 'FROM', 'WHERE', 'GROUP', 'HAVING', 'ORDER', 'LIMIT', 'OFFSET', 'JOIN', 'INNER', 'LEFT', 'OUTER', 'ON', 'UNION', 'WITH', 'VALUES', 'INTO', 'SET', 'WHEN', 'THEN', 'ELSE', 'END'].includes(tok.value))) {
        this.pos++;
        return tok.quoted ? tok.value : tok.raw || tok.value;
      }
      if (tok.type === 'KW' && tok.quoted) {
        this.pos++;
        return tok.value;
      }
      throw new SqlSyntaxError('Expected identifier, got "' + (tok.value || tok.type) + '"', tok.line, tok.col);
    }

    parseAnyIdentOrKeyword() {
      const tok = this.peek();
      if (tok.type === 'IDENT') {
        this.pos++;
        return tok.value;
      }
      if (tok.type === 'KW') {
        this.pos++;
        return tok.raw || tok.value;
      }
      throw new SqlSyntaxError('Expected identifier, got "' + (tok.value || tok.type) + '"', tok.line, tok.col);
    }

    parseStatement() {
      if (this.isKw('EXPLAIN')) {
        this.next();
        const inner = this.parseStatement();
        return { type: 'EXPLAIN', statement: inner };
      }
      if (this.isKw('WITH')) {
        return this.parseQuery();
      }
      if (this.isKw('SELECT')) {
        return this.parseQuery();
      }
      if (this.isKw('CREATE')) {
        return this.parseCreateTable();
      }
      if (this.isKw('DROP')) {
        return this.parseDropTable();
      }
      if (this.isKw('INSERT')) {
        return this.parseInsert();
      }
      if (this.isKw('DELETE')) {
        return this.parseDelete();
      }
      const tok = this.peek();
      throw new SqlSyntaxError('Unsupported statement starting with "' + (tok.raw || tok.value || tok.type) + '"', tok.line, tok.col);
    }

    parseCreateTable() {
      this.expectKw('CREATE');
      this.expectKw('TABLE');
      let ifNotExists = false;
      if (this.matchKw('IF')) {
        this.expectKw('NOT');
        this.expectKw('EXISTS');
        ifNotExists = true;
      }
      const tableName = this.parseAnyIdentOrKeyword();
      if (this.matchKw('AS')) {
        const query = this.parseQuery();
        return { type: 'CREATE_TABLE_AS', tableName, ifNotExists, query };
      }
      this.expectOp('(');
      const columns = [];
      if (!this.isOp(')')) {
        do {
          const colName = this.parseAnyIdentOrKeyword();
          let colType = 'TEXT';
          if (!this.isOp(',') && !this.isOp(')')) {
            const typeParts = [];
            while (!this.isOp(',') && !this.isOp(')') && this.peek().type !== 'EOF') {
              const t = this.next();
              if (t.type === 'OP' && t.value === '(') {
                while (!this.isOp(')') && this.peek().type !== 'EOF') this.next();
                this.matchOp(')');
              } else {
                typeParts.push(t.raw || t.value);
              }
            }
            if (typeParts.length > 0) {
              colType = typeParts[0].toUpperCase();
            }
          }
          columns.push({ name: colName, type: normalizeType(colType) });
        } while (this.matchOp(','));
      }
      this.expectOp(')');
      return { type: 'CREATE_TABLE', tableName, ifNotExists, columns };
    }

    parseDropTable() {
      this.expectKw('DROP');
      this.expectKw('TABLE');
      let ifExists = false;
      if (this.matchKw('IF')) {
        this.expectKw('EXISTS');
        ifExists = true;
      }
      const tableName = this.parseAnyIdentOrKeyword();
      return { type: 'DROP_TABLE', tableName, ifExists };
    }

    parseInsert() {
      this.expectKw('INSERT');
      this.expectKw('INTO');
      const tableName = this.parseAnyIdentOrKeyword();
      let columns = null;
      if (this.matchOp('(')) {
        columns = [];
        do {
          columns.push(this.parseAnyIdentOrKeyword());
        } while (this.matchOp(','));
        this.expectOp(')');
      }
      if (this.isKw('SELECT') || this.isKw('WITH')) {
        const query = this.parseQuery();
        return { type: 'INSERT_SELECT', tableName, columns, query };
      }
      this.expectKw('VALUES');
      const rows = [];
      do {
        this.expectOp('(');
        const vals = [];
        if (!this.isOp(')')) {
          do {
            vals.push(this.parseExpr());
          } while (this.matchOp(','));
        }
        this.expectOp(')');
        rows.push(vals);
      } while (this.matchOp(','));
      return { type: 'INSERT', tableName, columns, rows };
    }

    parseDelete() {
      this.expectKw('DELETE');
      this.expectKw('FROM');
      const tableName = this.parseAnyIdentOrKeyword();
      let where = null;
      if (this.matchKw('WHERE')) {
        where = this.parseExpr();
      }
      return { type: 'DELETE', tableName, where };
    }

    parseQuery() {
      let ctes = [];
      if (this.matchKw('WITH')) {
        do {
          const cteName = this.parseAnyIdentOrKeyword();
          let cteCols = null;
          if (this.matchOp('(')) {
            cteCols = [];
            do {
              cteCols.push(this.parseAnyIdentOrKeyword());
            } while (this.matchOp(','));
            this.expectOp(')');
          }
          this.expectKw('AS');
          this.expectOp('(');
          const cteQuery = this.parseQuery();
          this.expectOp(')');
          ctes.push({ name: cteName, columns: cteCols, query: cteQuery });
        } while (this.matchOp(','));
      }

      let left = this.parseSelectCore();
      while (this.matchKw('UNION')) {
        const all = this.matchKw('ALL');
        const right = this.parseSelectCore();
        left = { type: 'UNION', all, left, right };
      }

      // Attach trailing ORDER BY / LIMIT / OFFSET to query node if UNION
      let orderBy = null;
      let limit = null;
      let offset = null;
      if (left.type === 'UNION') {
        if (this.matchKw('ORDER')) {
          this.expectKw('BY');
          orderBy = this.parseOrderByList();
        }
        const lo = this.parseLimitOffset();
        limit = lo.limit;
        offset = lo.offset;
      }

      if (ctes.length > 0 || left.type === 'UNION') {
        return {
          type: left.type === 'UNION' ? 'UNION_QUERY' : 'WITH_QUERY',
          ctes,
          body: left,
          orderBy,
          limit,
          offset
        };
      }
      return left;
    }

    parseLimitOffset() {
      let limit = null;
      let offset = null;
      if (this.matchKw('LIMIT')) {
        limit = this.parseExpr();
        if (this.matchKw('OFFSET')) {
          offset = this.parseExpr();
        }
      } else if (this.matchKw('OFFSET')) {
        offset = this.parseExpr();
        if (this.matchKw('LIMIT')) {
          limit = this.parseExpr();
        }
      }
      return { limit, offset };
    }

    parseOrderByList() {
      const items = [];
      do {
        const expr = this.parseExpr();
        let dir = 'ASC';
        if (this.matchKw('ASC')) {
          dir = 'ASC';
        } else if (this.matchKw('DESC')) {
          dir = 'DESC';
        }
        let nulls = null;
        if (this.matchKw('NULLS')) {
          if (this.matchKw('FIRST')) nulls = 'FIRST';
          else if (this.matchKw('LAST')) nulls = 'LAST';
          else {
            const t = this.peek();
            throw new SqlSyntaxError('Expected FIRST or LAST after NULLS', t.line, t.col);
          }
        }
        items.push({ expr, dir, nulls });
      } while (this.matchOp(','));
      return items;
    }

    parseSelectCore() {
      this.expectKw('SELECT');
      let distinct = false;
      if (this.matchKw('DISTINCT')) distinct = true;
      else this.matchKw('ALL');

      const columns = [];
      do {
        if (this.isOp('*')) {
          this.next();
          columns.push({ type: 'STAR', table: null });
        } else if (
          (this.peek().type === 'IDENT' || this.peek().type === 'KW') &&
          this.isOp('.', 1) &&
          this.isOp('*', 2)
        ) {
          const tbl = this.next();
          this.next(); // '.'
          this.next(); // '*'
          columns.push({ type: 'STAR', table: tbl.quoted ? tbl.value : (tbl.raw || tbl.value) });
        } else {
          const expr = this.parseExpr();
          let alias = null;
          if (this.matchKw('AS')) {
            alias = this.parseAnyIdentOrKeyword();
          } else {
            const nextTok = this.peek();
            if (nextTok.type === 'IDENT') {
              alias = this.next().value;
            }
          }
          columns.push({ type: 'EXPR', expr, alias });
        }
      } while (this.matchOp(','));

      let from = null;
      const joins = [];
      if (this.matchKw('FROM')) {
        from = this.parseTableRef();
        while (true) {
          if (this.matchOp(',')) {
            joins.push({ joinType: 'CROSS', table: this.parseTableRef(), on: null });
          } else if (this.matchKw('CROSS')) {
            this.expectKw('JOIN');
            joins.push({ joinType: 'CROSS', table: this.parseTableRef(), on: null });
          } else if (this.matchKw('INNER')) {
            this.expectKw('JOIN');
            const tbl = this.parseTableRef();
            const on = this.matchKw('ON') ? this.parseExpr() : null;
            joins.push({ joinType: 'INNER', table: tbl, on });
          } else if (this.matchKw('LEFT')) {
            this.matchKw('OUTER');
            this.expectKw('JOIN');
            const tbl = this.parseTableRef();
            const on = this.matchKw('ON') ? this.parseExpr() : null;
            joins.push({ joinType: 'LEFT', table: tbl, on });
          } else if (this.matchKw('JOIN')) {
            const tbl = this.parseTableRef();
            const on = this.matchKw('ON') ? this.parseExpr() : null;
            joins.push({ joinType: 'INNER', table: tbl, on });
          } else {
            break;
          }
        }
      }

      let where = null;
      if (this.matchKw('WHERE')) {
        where = this.parseExpr();
      }

      let groupBy = null;
      if (this.matchKw('GROUP')) {
        this.expectKw('BY');
        groupBy = [];
        do {
          groupBy.push(this.parseExpr());
        } while (this.matchOp(','));
      }

      let having = null;
      if (this.matchKw('HAVING')) {
        having = this.parseExpr();
      }

      let orderBy = null;
      if (this.matchKw('ORDER')) {
        this.expectKw('BY');
        orderBy = this.parseOrderByList();
      }

      const lo = this.parseLimitOffset();

      return {
        type: 'SELECT',
        distinct,
        columns,
        from,
        joins,
        where,
        groupBy,
        having,
        orderBy,
        limit: lo.limit,
        offset: lo.offset
      };
    }

    parseTableRef() {
      let ref;
      if (this.matchOp('(')) {
        const subquery = this.parseQuery();
        this.expectOp(')');
        ref = { type: 'SUBQUERY', query: subquery, alias: null };
      } else {
        const name = this.parseAnyIdentOrKeyword();
        ref = { type: 'TABLE', name, alias: null };
      }
      if (this.matchKw('AS')) {
        ref.alias = this.parseAnyIdentOrKeyword();
      } else {
        const tok = this.peek();
        if (tok.type === 'IDENT') {
          ref.alias = this.next().value;
        }
      }
      return ref;
    }

    parseExpr() {
      return this.parseOr();
    }

    parseOr() {
      let left = this.parseAnd();
      while (this.matchKw('OR')) {
        const right = this.parseAnd();
        left = { type: 'BINARY', op: 'OR', left, right };
      }
      return left;
    }

    parseAnd() {
      let left = this.parseNot();
      while (this.matchKw('AND')) {
        const right = this.parseNot();
        left = { type: 'BINARY', op: 'AND', left, right };
      }
      return left;
    }

    parseNot() {
      if (this.matchKw('NOT')) {
        return { type: 'UNARY', op: 'NOT', operand: this.parseNot() };
      }
      return this.parseComparison();
    }

    parseComparison() {
      let left = this.parseConcat();

      // IS [NOT] NULL / TRUE / FALSE
      if (this.matchKw('IS')) {
        const negated = this.matchKw('NOT');
        if (this.matchKw('NULL')) {
          return { type: 'IS_NULL', expr: left, negated };
        }
        if (this.matchKw('TRUE')) {
          return { type: 'BINARY', op: negated ? '!=' : '=', left, right: { type: 'LITERAL', value: true } };
        }
        if (this.matchKw('FALSE')) {
          return { type: 'BINARY', op: negated ? '!=' : '=', left, right: { type: 'LITERAL', value: false } };
        }
        const t = this.peek();
        throw new SqlSyntaxError('Expected NULL, TRUE, or FALSE after IS', t.line, t.col);
      }

      // [NOT] IN / LIKE / ILIKE / BETWEEN
      let negated = false;
      if (this.isKw('NOT') && (this.isKw('IN', 1) || this.isKw('LIKE', 1) || this.isKw('ILIKE', 1) || this.isKw('BETWEEN', 1))) {
        this.next();
        negated = true;
      }

      if (this.matchKw('IN')) {
        this.expectOp('(');
        if (this.isKw('SELECT') || this.isKw('WITH')) {
          const query = this.parseQuery();
          this.expectOp(')');
          return { type: 'IN_QUERY', expr: left, query, negated };
        }
        const values = [];
        if (!this.isOp(')')) {
          do {
            values.push(this.parseExpr());
          } while (this.matchOp(','));
        }
        this.expectOp(')');
        return { type: 'IN', expr: left, values, negated };
      }

      if (this.matchKw('LIKE')) {
        const pattern = this.parseConcat();
        return { type: 'LIKE', expr: left, pattern, caseInsensitive: true, negated };
      }

      if (this.matchKw('ILIKE')) {
        const pattern = this.parseConcat();
        return { type: 'LIKE', expr: left, pattern, caseInsensitive: true, negated };
      }

      if (this.matchKw('BETWEEN')) {
        const low = this.parseConcat();
        this.expectKw('AND');
        const high = this.parseConcat();
        return { type: 'BETWEEN', expr: left, low, high, negated };
      }

      const tok = this.peek();
      if (tok.type === 'OP' && ['=', '!=', '<>', '<', '<=', '>', '>='].includes(tok.value)) {
        this.next();
        const right = this.parseConcat();
        return { type: 'BINARY', op: tok.value === '<>' ? '!=' : tok.value, left, right };
      }

      return left;
    }

    parseConcat() {
      let left = this.parseAdd();
      while (this.matchOp('||')) {
        left = { type: 'BINARY', op: '||', left, right: this.parseAdd() };
      }
      return left;
    }

    parseAdd() {
      let left = this.parseMul();
      while (this.isOp('+') || this.isOp('-')) {
        const op = this.next().value;
        left = { type: 'BINARY', op, left, right: this.parseMul() };
      }
      return left;
    }

    parseMul() {
      let left = this.parseUnary();
      while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
        const op = this.next().value;
        left = { type: 'BINARY', op, left, right: this.parseUnary() };
      }
      return left;
    }

    parseUnary() {
      if (this.matchOp('-')) {
        return { type: 'UNARY', op: '-', operand: this.parseUnary() };
      }
      if (this.matchOp('+')) {
        return this.parseUnary();
      }
      return this.parsePrimary();
    }

    parsePrimary() {
      const tok = this.peek();

      if (tok.type === 'NUMBER') {
        this.next();
        return { type: 'LITERAL', value: tok.value };
      }
      if (tok.type === 'STRING') {
        this.next();
        return { type: 'LITERAL', value: tok.value };
      }
      if (tok.type === 'PARAM') {
        this.next();
        const idx = this.paramState.index++;
        return { type: 'PARAM', index: idx, line: tok.line, col: tok.col };
      }
      if (this.matchKw('NULL')) return { type: 'LITERAL', value: null };
      if (this.matchKw('TRUE')) return { type: 'LITERAL', value: true };
      if (this.matchKw('FALSE')) return { type: 'LITERAL', value: false };

      if (this.matchKw('CASE')) {
        let baseExpr = null;
        if (!this.isKw('WHEN')) {
          baseExpr = this.parseExpr();
        }
        const whens = [];
        while (this.matchKw('WHEN')) {
          const cond = this.parseExpr();
          this.expectKw('THEN');
          const result = this.parseExpr();
          whens.push({ cond, result });
        }
        let elseExpr = null;
        if (this.matchKw('ELSE')) {
          elseExpr = this.parseExpr();
        }
        this.expectKw('END');
        return { type: 'CASE', baseExpr, whens, elseExpr };
      }

      if (this.matchKw('CAST')) {
        this.expectOp('(');
        const expr = this.parseExpr();
        this.expectKw('AS');
        const targetType = this.parseAnyIdentOrKeyword().toUpperCase();
        this.expectOp(')');
        return { type: 'CAST', expr, targetType: normalizeType(targetType) };
      }

      if (this.matchOp('(')) {
        if (this.isKw('SELECT') || this.isKw('WITH')) {
          const query = this.parseQuery();
          this.expectOp(')');
          return { type: 'SCALAR_SUBQUERY', query };
        }
        const expr = this.parseExpr();
        this.expectOp(')');
        return expr;
      }

      if (tok.type === 'IDENT' || tok.type === 'KW') {
        const name = tok.quoted ? tok.value : (tok.raw || tok.value);
        // Function call
        if (this.isOp('(', 1)) {
          this.next();
          this.next(); // '('
          const fnName = name.toUpperCase();
          let distinct = false;
          const args = [];
          if (!this.isOp(')')) {
            if (this.isOp('*')) {
              this.next();
              args.push({ type: 'STAR' });
            } else {
              if (this.matchKw('DISTINCT')) distinct = true;
              do {
                args.push(this.parseExpr());
              } while (this.matchOp(','));
            }
          }
          this.expectOp(')');
          return { type: 'CALL', name: fnName, args, distinct };
        }
        // Qualified column reference: table.col
        if (this.isOp('.', 1)) {
          this.next();
          this.next(); // '.'
          const colName = this.parseAnyIdentOrKeyword();
          return { type: 'COL', table: name, name: colName };
        }
        this.next();
        return { type: 'COL', table: null, name };
      }

      throw new SqlSyntaxError('Unexpected token "' + (tok.raw || tok.value || tok.type) + '"', tok.line, tok.col);
    }
  }

  function normalizeType(t) {
    const u = String(t || '').toUpperCase();
    if (u.includes('INT')) return 'INTEGER';
    if (u.includes('REAL') || u.includes('FLOAT') || u.includes('DOUBLE') || u.includes('NUM') || u.includes('DEC')) return 'REAL';
    if (u.includes('BOOL')) return 'BOOLEAN';
    if (u.includes('DATE') || u.includes('TIME')) return 'DATE';
    return 'TEXT';
  }

  function coerceForType(val, type) {
    if (val === null || val === undefined || val === '') {
      return val === '' && type === 'TEXT' ? '' : null;
    }
    if (type === 'INTEGER') {
      if (typeof val === 'boolean') return val ? 1 : 0;
      const n = Number(val);
      return Number.isFinite(n) ? Math.trunc(n) : val;
    }
    if (type === 'REAL') {
      const n = Number(val);
      return Number.isFinite(n) ? n : val;
    }
    if (type === 'BOOLEAN') {
      if (typeof val === 'boolean') return val;
      if (typeof val === 'number') return val !== 0;
      const s = String(val).toLowerCase();
      if (s === 'true' || s === '1' || s === 'yes') return true;
      if (s === 'false' || s === '0' || s === 'no') return false;
      return val;
    }
    return val;
  }

  function compareValues(a, b) {
    const aNull = a === null || a === undefined;
    const bNull = b === null || b === undefined;
    if (aNull && bNull) return 0;
    if (aNull) return -1;
    if (bNull) return 1;
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof b === 'boolean') b = b ? 1 : 0;
    if (typeof a === 'number' && typeof b === 'number') {
      return a < b ? -1 : a > b ? 1 : 0;
    }
    const na = Number(a);
    const nb = Number(b);
    if (typeof a !== 'string' && typeof b !== 'string' && Number.isFinite(na) && Number.isFinite(nb)) {
      return na < nb ? -1 : na > nb ? 1 : 0;
    }
    const sa = String(a);
    const sb = String(b);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }

  function equalsSql(a, b) {
    if (a === null || a === undefined || b === null || b === undefined) return false;
    if (typeof a === 'boolean') a = a ? 1 : 0;
    if (typeof b === 'boolean') b = b ? 1 : 0;
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (a === '' || b === '') return String(a) === String(b);
    const na = typeof a === 'number' ? a : (typeof a === 'string' && /^-?\d+(?:\.\d+)?$/.test(a) ? Number(a) : NaN);
    const nb = typeof b === 'number' ? b : (typeof b === 'string' && /^-?\d+(?:\.\d+)?$/.test(b) ? Number(b) : NaN);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
    return String(a) === String(b);
  }

  function matchLike(value, pattern, caseInsensitive) {
    let s = String(value);
    let p = String(pattern);
    if (caseInsensitive) {
      s = s.toLowerCase();
      p = p.toLowerCase();
    }
    let si = 0;
    let pi = 0;
    let starIdx = -1;
    let matchIdx = 0;
    while (si < s.length) {
      if (pi < p.length && (p[pi] === '_' || p[pi] === s[si])) {
        si++;
        pi++;
      } else if (pi < p.length && p[pi] === '%') {
        starIdx = pi;
        matchIdx = si;
        pi++;
      } else if (starIdx !== -1) {
        pi = starIdx + 1;
        matchIdx++;
        si = matchIdx;
      } else {
        return false;
      }
    }
    while (pi < p.length && p[pi] === '%') pi++;
    return pi === p.length;
  }

  function exprContainsAggregate(node) {
    if (!node || typeof node !== 'object') return false;
    if (node.type === 'CALL' && AGG_FUNCS.has(node.name)) return true;
    if (node.type === 'BINARY') return exprContainsAggregate(node.left) || exprContainsAggregate(node.right);
    if (node.type === 'UNARY') return exprContainsAggregate(node.operand);
    if (node.type === 'IS_NULL') return exprContainsAggregate(node.expr);
    if (node.type === 'LIKE') return exprContainsAggregate(node.expr) || exprContainsAggregate(node.pattern);
    if (node.type === 'BETWEEN') return exprContainsAggregate(node.expr) || exprContainsAggregate(node.low) || exprContainsAggregate(node.high);
    if (node.type === 'IN') return exprContainsAggregate(node.expr) || node.values.some(exprContainsAggregate);
    if (node.type === 'CASE') {
      return exprContainsAggregate(node.baseExpr) ||
        node.whens.some((w) => exprContainsAggregate(w.cond) || exprContainsAggregate(w.result)) ||
        exprContainsAggregate(node.elseExpr);
    }
    if (node.type === 'CAST') return exprContainsAggregate(node.expr);
    if (node.type === 'CALL') return node.args.some(exprContainsAggregate);
    return false;
  }

  function exprDefaultName(node, idx) {
    if (!node) return 'col_' + (idx + 1);
    if (node.type === 'COL') return node.name;
    if (node.type === 'CALL') {
      const argText = node.args.map((a) => (a.type === 'STAR' ? '*' : exprDefaultName(a, 0))).join(',');
      return node.name.toLowerCase() + '(' + (node.distinct ? 'distinct ' : '') + argText + ')';
    }
    if (node.type === 'LITERAL') return String(node.value);
    return 'expr_' + (idx + 1);
  }

  function toNumber(v) {
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }

  function isTruthy(v) {
    if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
    return true;
  }

  class LocalSqlEngine {
    constructor() {
      this.tables = new Map(); // lowerName -> { name, columns: [{ name, type }], colIndex: Map<lower, idx>, rows: Array<Array> }
    }

    listTables() {
      return Array.from(this.tables.values()).map((t) => t.name);
    }

    hasTable(name) {
      return this.tables.has(String(name || '').toLowerCase());
    }

    getTable(name) {
      return this.tables.get(String(name || '').toLowerCase()) || null;
    }

    getTableSchema(name) {
      const tbl = this.getTable(name);
      if (!tbl) return null;
      return {
        name: tbl.name,
        rowCount: tbl.rows.length,
        columns: tbl.columns.map((c) => ({ name: c.name, type: c.type }))
      };
    }

    getSchema() {
      const tables = [];
      for (const tbl of this.tables.values()) {
        tables.push({
          name: tbl.name,
          rowCount: tbl.rows.length,
          columns: tbl.columns.map((c) => ({ name: c.name, type: c.type }))
        });
      }
      return { tables };
    }

    createTable(name, columns, options) {
      const opts = options || {};
      const rawTableName = String(name == null ? '' : name).replace(/^\uFEFF/, '').replace(/[\x00-\x1f\x7f]/g, '').trim();
      const tableName = rawTableName || ('table_' + (this.tables.size + 1));
      const key = tableName.toLowerCase();
      if (this.tables.has(key)) {
        if (opts.ifNotExists) return this.getTableSchema(tableName);
        if (opts.replace) this.tables.delete(key);
        else throw new Error('Table already exists: ' + tableName);
      }
      const seen = new Map();
      const normCols = (columns || []).map((c, idx) => {
        const rawName = typeof c === 'string' ? c : c.name;
        let colName = String(rawName == null || rawName === '' ? 'col_' + (idx + 1) : rawName);
        const low = colName.toLowerCase();
        const count = seen.get(low) || 0;
        seen.set(low, count + 1);
        if (count > 0) colName = colName + '_' + (count + 1);
        return { name: colName, type: normalizeType(typeof c === 'string' ? 'TEXT' : c.type) };
      });
      const colIndex = new Map();
      normCols.forEach((c, idx) => colIndex.set(c.name.toLowerCase(), idx));
      this.tables.set(key, {
        name: tableName,
        columns: normCols,
        colIndex,
        rows: []
      });
      return this.getTableSchema(tableName);
    }

    dropTable(name, ifExists) {
      const key = String(name || '').toLowerCase();
      if (!this.tables.has(key)) {
        if (ifExists) return false;
        throw new Error('Table not found: ' + name);
      }
      this.tables.delete(key);
      return true;
    }

    insertRows(tableName, colNames, rows) {
      const tbl = this.getTable(tableName);
      if (!tbl) throw new Error('Table not found: ' + tableName);
      const mapIndices = colNames
        ? colNames.map((cn) => {
            const idx = tbl.colIndex.get(String(cn).toLowerCase());
            if (idx === undefined) throw new Error('Unknown column "' + cn + '" in table "' + tbl.name + '"');
            return idx;
          })
        : null;

      let inserted = 0;
      for (let r = 0; r < rows.length; r++) {
        const src = rows[r];
        const out = new Array(tbl.columns.length).fill(null);
        if (Array.isArray(src)) {
          if (mapIndices) {
            for (let j = 0; j < mapIndices.length; j++) {
              const target = mapIndices[j];
              out[target] = coerceForType(src[j], tbl.columns[target].type);
            }
          } else {
            for (let j = 0; j < Math.min(src.length, tbl.columns.length); j++) {
              out[j] = coerceForType(src[j], tbl.columns[j].type);
            }
          }
        } else if (src && typeof src === 'object') {
          for (let j = 0; j < tbl.columns.length; j++) {
            const cname = tbl.columns[j].name;
            if (Object.prototype.hasOwnProperty.call(src, cname)) {
              out[j] = coerceForType(src[cname], tbl.columns[j].type);
            }
          }
        }
        tbl.rows.push(out);
        inserted++;
      }
      return inserted;
    }

    clear() {
      this.tables.clear();
    }

    exportState() {
      const out = [];
      for (const tbl of this.tables.values()) {
        out.push({
          name: tbl.name,
          columns: tbl.columns.map((c) => ({ name: c.name, type: c.type })),
          rows: tbl.rows.map((r) => r.slice())
        });
      }
      return { version: 1, tables: out };
    }

    importState(state) {
      this.tables.clear();
      if (!state || !Array.isArray(state.tables)) return;
      for (const t of state.tables) {
        this.createTable(t.name, t.columns, { replace: true });
        if (Array.isArray(t.rows) && t.rows.length > 0) {
          const tbl = this.getTable(t.name);
          tbl.rows = t.rows.map((r) => r.slice());
        }
      }
    }

    exec(sql, params) {
      const start = Date.now();
      const paramList = Array.isArray(params) ? params : [];
      const paramState = { index: 0 };
      const stmts = splitStatements(sql);
      if (stmts.length === 0) {
        return { columns: [], rows: [], rowCount: 0, totalRows: 0, elapsedMs: Date.now() - start, statementType: 'EMPTY' };
      }

      let lastResult = null;
      for (let i = 0; i < stmts.length; i++) {
        const parser = new Parser(stmts[i], paramState);
        const ast = parser.parseStatement();
        if (parser.peek().type !== 'EOF') {
          const t = parser.peek();
          throw new SqlSyntaxError('Unexpected token "' + (t.raw || t.value || t.type) + '"', t.line, t.col);
        }
        lastResult = this._executeAst(ast, paramList, new Map());
      }
      lastResult.elapsedMs = Date.now() - start;
      return lastResult;
    }

    execPaged(sql, options) {
      const opts = options || {};
      const offset = Math.max(0, Number(opts.offset) || 0);
      const limit = Math.max(1, Number(opts.limit) || 200);
      const full = this.exec(sql, opts.params);
      const totalRows = full.rows.length;
      const sliced = full.rows.slice(offset, offset + limit);
      return {
        columns: full.columns,
        columnTypes: full.columnTypes || full.columns.map(() => 'TEXT'),
        rows: sliced,
        rowCount: sliced.length,
        totalRows,
        offset,
        limit,
        elapsedMs: full.elapsedMs,
        statementType: full.statementType
      };
    }

    _executeAst(ast, params, ctes) {
      if (ast.type === 'EXPLAIN') {
        const plan = this._describePlan(ast.statement);
        return {
          columns: ['step', 'detail'],
          columnTypes: ['INTEGER', 'TEXT'],
          rows: plan.map((detail, i) => [i + 1, detail]),
          rowCount: plan.length,
          totalRows: plan.length,
          statementType: 'EXPLAIN'
        };
      }
      if (ast.type === 'CREATE_TABLE') {
        this.createTable(ast.tableName, ast.columns, { ifNotExists: ast.ifNotExists });
        return { columns: [], rows: [], rowCount: 0, totalRows: 0, statementType: 'CREATE_TABLE' };
      }
      if (ast.type === 'CREATE_TABLE_AS') {
        const res = this._evalQuery(ast.query, params, ctes);
        const cols = res.columns.map((c, idx) => ({ name: c, type: (res.columnTypes && res.columnTypes[idx]) || 'TEXT' }));
        this.createTable(ast.tableName, cols, { ifNotExists: ast.ifNotExists, replace: !ast.ifNotExists });
        this.insertRows(ast.tableName, null, res.rows);
        return { columns: [], rows: [], rowCount: res.rows.length, totalRows: res.rows.length, statementType: 'CREATE_TABLE_AS' };
      }
      if (ast.type === 'DROP_TABLE') {
        this.dropTable(ast.tableName, ast.ifExists);
        return { columns: [], rows: [], rowCount: 0, totalRows: 0, statementType: 'DROP_TABLE' };
      }
      if (ast.type === 'INSERT') {
        const vals = ast.rows.map((rowExprs) => rowExprs.map((e) => this._evalExpr(e, null, params, ctes, null)));
        const count = this.insertRows(ast.tableName, ast.columns, vals);
        return { columns: [], rows: [], rowCount: count, totalRows: count, changes: count, statementType: 'INSERT' };
      }
      if (ast.type === 'INSERT_SELECT') {
        const res = this._evalQuery(ast.query, params, ctes);
        const count = this.insertRows(ast.tableName, ast.columns, res.rows);
        return { columns: [], rows: [], rowCount: count, totalRows: count, changes: count, statementType: 'INSERT_SELECT' };
      }
      if (ast.type === 'DELETE') {
        const tbl = this.getTable(ast.tableName);
        if (!tbl) throw new Error('Table not found: ' + ast.tableName);
        const before = tbl.rows.length;
        if (!ast.where) {
          tbl.rows = [];
        } else {
          const scope = this._makeSingleScope(tbl.name, tbl);
          tbl.rows = tbl.rows.filter((row) => !isTruthy(this._evalExpr(ast.where, { values: row, scope }, params, ctes, null)));
        }
        const deleted = before - tbl.rows.length;
        return { columns: [], rows: [], rowCount: deleted, totalRows: deleted, changes: deleted, statementType: 'DELETE' };
      }
      const res = this._evalQuery(ast, params, ctes);
      res.rowCount = res.rows.length;
      res.totalRows = res.rows.length;
      res.statementType = 'SELECT';
      return res;
    }

    _describePlan(ast) {
      const steps = [];
      if (ast.ctes && ast.ctes.length) {
        ast.ctes.forEach((c) => steps.push('MATERIALIZE CTE ' + quoteIdent(c.name)));
      }
      const body = ast.body || ast;
      if (body.from) {
        steps.push('SCAN ' + (body.from.type === 'TABLE' ? quoteIdent(body.from.name) : '(subquery)'));
      }
      if (body.joins && body.joins.length) {
        body.joins.forEach((j) => {
          steps.push(j.joinType + ' JOIN ' + (j.table.type === 'TABLE' ? quoteIdent(j.table.name) : '(subquery)'));
        });
      }
      if (body.where) steps.push('FILTER WHERE');
      if (body.groupBy) steps.push('GROUP BY (' + body.groupBy.length + ' key(s))');
      if (body.having) steps.push('FILTER HAVING');
      if (body.distinct) steps.push('DEDUPLICATE DISTINCT');
      if (body.orderBy) steps.push('SORT ORDER BY (' + body.orderBy.length + ' key(s))');
      if (body.limit || body.offset) steps.push('SLICE LIMIT/OFFSET');
      if (steps.length === 0) steps.push('PROJECT CONSTANT');
      return steps;
    }

    _makeSingleScope(alias, table) {
      const columns = table.columns.map((c) => ({ table: alias, lowerTable: alias.toLowerCase(), name: c.name, lowerName: c.name.toLowerCase(), type: c.type }));
      const byQualified = new Map();
      const byName = new Map();
      columns.forEach((c, idx) => {
        byQualified.set(c.lowerTable + '.' + c.lowerName, idx);
        if (!byName.has(c.lowerName)) byName.set(c.lowerName, idx);
      });
      return { columns, byQualified, byName };
    }

    _mergeScopes(leftScope, rightScope) {
      const columns = leftScope.columns.concat(rightScope.columns);
      const byQualified = new Map();
      const byName = new Map();
      columns.forEach((c, idx) => {
        byQualified.set(c.lowerTable + '.' + c.lowerName, idx);
        if (!byName.has(c.lowerName)) byName.set(c.lowerName, idx);
      });
      return { columns, byQualified, byName };
    }

    _evalQuery(query, params, parentCtes) {
      const ctes = new Map(parentCtes);
      if (query.type === 'WITH_QUERY' || query.type === 'UNION_QUERY') {
        for (const cte of (query.ctes || [])) {
          const cteRes = this._evalQuery(cte.query, params, ctes);
          const cols = cte.columns
            ? cte.columns.map((n, i) => ({ name: n, type: (cteRes.columnTypes && cteRes.columnTypes[i]) || 'TEXT' }))
            : cteRes.columns.map((n, i) => ({ name: n, type: (cteRes.columnTypes && cteRes.columnTypes[i]) || 'TEXT' }));
          const colIndex = new Map();
          cols.forEach((c, i) => colIndex.set(c.name.toLowerCase(), i));
          ctes.set(cte.name.toLowerCase(), { name: cte.name, columns: cols, colIndex, rows: cteRes.rows });
        }
        if (query.body.type === 'UNION') {
          let res = this._evalUnion(query.body, params, ctes);
          if (query.orderBy) res = this._applyOrderByResult(res, query.orderBy, params, ctes);
          res = this._applyLimitOffset(res, query.limit, query.offset, params, ctes);
          return res;
        }
        return this._evalSelect(query.body, params, ctes);
      }
      if (query.type === 'UNION') {
        return this._evalUnion(query, params, ctes);
      }
      return this._evalSelect(query, params, ctes);
    }

    _evalUnion(node, params, ctes) {
      const left = node.left.type === 'UNION' ? this._evalUnion(node.left, params, ctes) : this._evalSelect(node.left, params, ctes);
      const right = this._evalSelect(node.right, params, ctes);
      let rows = left.rows.concat(right.rows);
      if (!node.all) {
        const seen = new Set();
        rows = rows.filter((r) => {
          const k = JSON.stringify(r);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      return { columns: left.columns, columnTypes: left.columnTypes, rows };
    }

    _resolveTableRef(ref, params, ctes) {
      if (ref.type === 'SUBQUERY') {
        const sub = this._evalQuery(ref.query, params, ctes);
        const cols = sub.columns.map((n, i) => ({ name: n, type: (sub.columnTypes && sub.columnTypes[i]) || 'TEXT' }));
        const colIndex = new Map();
        cols.forEach((c, i) => colIndex.set(c.name.toLowerCase(), i));
        return { alias: ref.alias || 'subquery', table: { name: ref.alias || 'subquery', columns: cols, colIndex, rows: sub.rows } };
      }
      const key = ref.name.toLowerCase();
      if (ctes && ctes.has(key)) {
        const cte = ctes.get(key);
        return { alias: ref.alias || cte.name, table: cte };
      }
      const tbl = this.tables.get(key);
      if (!tbl) throw new Error('Table not found: ' + ref.name);
      return { alias: ref.alias || tbl.name, table: tbl };
    }

    _evalSelect(sel, params, ctes) {
      let scope;
      let workingRows;

      if (!sel.from) {
        scope = { columns: [], byQualified: new Map(), byName: new Map() };
        workingRows = [[]];
      } else {
        const base = this._resolveTableRef(sel.from, params, ctes);
        scope = this._makeSingleScope(base.alias, base.table);
        workingRows = base.table.rows.map((r) => r.slice());

        for (let j = 0; j < sel.joins.length; j++) {
          const join = sel.joins[j];
          const rhs = this._resolveTableRef(join.table, params, ctes);
          const rhsScope = this._makeSingleScope(rhs.alias, rhs.table);
          const mergedScope = this._mergeScopes(scope, rhsScope);
          const rhsWidth = rhs.table.columns.length;
          const nextRows = [];

          // Fast hash equi-join when ON is simple `a = b`
          const equi = join.on && join.on.type === 'BINARY' && join.on.op === '=' ? join.on : null;
          let usedHash = false;
          if (equi && join.joinType !== 'CROSS') {
            const leftSide = this._classifyEquiSide(equi.left, scope, rhsScope);
            const rightSide = this._classifyEquiSide(equi.right, scope, rhsScope);
            let lExpr = null;
            let rExpr = null;
            if (leftSide === 'L' && rightSide === 'R') {
              lExpr = equi.left;
              rExpr = equi.right;
            } else if (leftSide === 'R' && rightSide === 'L') {
              lExpr = equi.right;
              rExpr = equi.left;
            }
            if (lExpr && rExpr) {
              usedHash = true;
              const hash = new Map();
              for (let r = 0; r < rhs.table.rows.length; r++) {
                const rRow = rhs.table.rows[r];
                const rv = this._evalExpr(rExpr, { values: rRow, scope: rhsScope }, params, ctes, null);
                if (rv === null || rv === undefined) continue;
                const key = normHashKey(rv);
                let bucket = hash.get(key);
                if (!bucket) {
                  bucket = [];
                  hash.set(key, bucket);
                }
                bucket.push(rRow);
              }
              for (let l = 0; l < workingRows.length; l++) {
                const lRow = workingRows[l];
                const lv = this._evalExpr(lExpr, { values: lRow, scope }, params, ctes, null);
                const matches = lv !== null && lv !== undefined ? hash.get(normHashKey(lv)) : null;
                if (matches && matches.length > 0) {
                  for (let m = 0; m < matches.length; m++) {
                    nextRows.push(lRow.concat(matches[m]));
                  }
                } else if (join.joinType === 'LEFT') {
                  nextRows.push(lRow.concat(new Array(rhsWidth).fill(null)));
                }
              }
            }
          }

          if (!usedHash) {
            for (let l = 0; l < workingRows.length; l++) {
              const lRow = workingRows[l];
              let matched = false;
              for (let r = 0; r < rhs.table.rows.length; r++) {
                const combined = lRow.concat(rhs.table.rows[r]);
                if (!join.on || isTruthy(this._evalExpr(join.on, { values: combined, scope: mergedScope }, params, ctes, null))) {
                  nextRows.push(combined);
                  matched = true;
                }
              }
              if (!matched && join.joinType === 'LEFT') {
                nextRows.push(lRow.concat(new Array(rhsWidth).fill(null)));
              }
            }
          }

          workingRows = nextRows;
          scope = mergedScope;
        }
      }

      // WHERE
      if (sel.where) {
        workingRows = workingRows.filter((row) =>
          isTruthy(this._evalExpr(sel.where, { values: row, scope }, params, ctes, null))
        );
      }

      // Expand SELECT * and t.*
      const expandedCols = [];
      for (let i = 0; i < sel.columns.length; i++) {
        const c = sel.columns[i];
        if (c.type === 'STAR') {
          const targetTbl = c.table ? c.table.toLowerCase() : null;
          scope.columns.forEach((sc) => {
            if (!targetTbl || sc.lowerTable === targetTbl) {
              expandedCols.push({
                expr: { type: 'COL', table: sc.table, name: sc.name },
                alias: sc.name,
                type: sc.type
              });
            }
          });
        } else {
          expandedCols.push({
            expr: c.expr,
            alias: c.alias || exprDefaultName(c.expr, i),
            type: null
          });
        }
      }

      const aliasMap = new Map();
      expandedCols.forEach((ec) => {
        if (ec.alias) aliasMap.set(ec.alias.toLowerCase(), ec.expr);
      });

      const hasAgg = expandedCols.some((ec) => exprContainsAggregate(ec.expr)) || (sel.having && exprContainsAggregate(sel.having));
      const isGrouped = (sel.groupBy && sel.groupBy.length > 0) || hasAgg;

      let resultRows;
      let groupContexts = null;

      if (isGrouped) {
        const groups = new Map();
        if (!sel.groupBy || sel.groupBy.length === 0) {
          groups.set('__all__', workingRows);
        } else {
          const resolvedGroupExprs = sel.groupBy.map((g) => {
            if (g.type === 'LITERAL' && typeof g.value === 'number' && Number.isInteger(g.value) && g.value >= 1 && g.value <= expandedCols.length) {
              return expandedCols[g.value - 1].expr;
            }
            if (g.type === 'COL' && !g.table && !scope.byName.has(g.name.toLowerCase()) && aliasMap.has(g.name.toLowerCase())) {
              return aliasMap.get(g.name.toLowerCase());
            }
            return g;
          });
          for (let r = 0; r < workingRows.length; r++) {
            const row = workingRows[r];
            const keyParts = resolvedGroupExprs.map((g) => this._evalExpr(g, { values: row, scope }, params, ctes, null));
            const key = JSON.stringify(keyParts);
            let bucket = groups.get(key);
            if (!bucket) {
              bucket = [];
              groups.set(key, bucket);
            }
            bucket.push(row);
          }
        }

        const outEntries = [];
        for (const groupRows of groups.values()) {
          const repRow = groupRows[0] || [];
          const ctx = { values: repRow, scope };
          const aggCtx = { rows: groupRows, scope };
          if (sel.having) {
            const havingVal = this._evalExpr(sel.having, ctx, params, ctes, aggCtx, aliasMap);
            if (!isTruthy(havingVal)) continue;
          }
          const projected = expandedCols.map((ec) => this._evalExpr(ec.expr, ctx, params, ctes, aggCtx));
          outEntries.push({ projected, ctx, aggCtx });
        }

        // ORDER BY on grouped rows
        if (sel.orderBy && sel.orderBy.length > 0) {
          const colNamesLower = expandedCols.map((ec) => String(ec.alias).toLowerCase());
          outEntries.sort((a, b) => {
            for (const item of sel.orderBy) {
              const av = this._evalOrderExpr(item.expr, a.projected, a.ctx, a.aggCtx, colNamesLower, params, ctes, aliasMap);
              const bv = this._evalOrderExpr(item.expr, b.projected, b.ctx, b.aggCtx, colNamesLower, params, ctes, aliasMap);
              const cmp = compareWithNulls(av, bv, item.dir, item.nulls);
              if (cmp !== 0) return cmp;
            }
            return 0;
          });
        }
        resultRows = outEntries.map((e) => e.projected);
      } else {
        const outEntries = workingRows.map((row) => {
          const ctx = { values: row, scope };
          const projected = expandedCols.map((ec) => this._evalExpr(ec.expr, ctx, params, ctes, null));
          return { projected, ctx };
        });

        // ORDER BY on ungrouped rows (before LIMIT/OFFSET)
        if (sel.orderBy && sel.orderBy.length > 0) {
          const colNamesLower = expandedCols.map((ec) => String(ec.alias).toLowerCase());
          outEntries.sort((a, b) => {
            for (const item of sel.orderBy) {
              const av = this._evalOrderExpr(item.expr, a.projected, a.ctx, null, colNamesLower, params, ctes, aliasMap);
              const bv = this._evalOrderExpr(item.expr, b.projected, b.ctx, null, colNamesLower, params, ctes, aliasMap);
              const cmp = compareWithNulls(av, bv, item.dir, item.nulls);
              if (cmp !== 0) return cmp;
            }
            return 0;
          });
        }
        resultRows = outEntries.map((e) => e.projected);
      }

      // DISTINCT
      if (sel.distinct) {
        const seen = new Set();
        resultRows = resultRows.filter((row) => {
          const k = JSON.stringify(row);
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }

      const columns = expandedCols.map((ec) => ec.alias);
      const columnTypes = expandedCols.map((ec, idx) => {
        if (ec.type) return ec.type;
        for (let r = 0; r < Math.min(resultRows.length, 20); r++) {
          const v = resultRows[r][idx];
          if (v !== null && v !== undefined) {
            if (typeof v === 'number') return Number.isInteger(v) ? 'INTEGER' : 'REAL';
            if (typeof v === 'boolean') return 'BOOLEAN';
            return 'TEXT';
          }
        }
        return 'TEXT';
      });

      return this._applyLimitOffset({ columns, columnTypes, rows: resultRows }, sel.limit, sel.offset, params, ctes);
    }

    _classifyEquiSide(expr, leftScope, rightScope) {
      if (expr.type === 'COL') {
        if (expr.table) {
          const q = expr.table.toLowerCase() + '.' + expr.name.toLowerCase();
          if (leftScope.byQualified.has(q) && !rightScope.byQualified.has(q)) return 'L';
          if (rightScope.byQualified.has(q) && !leftScope.byQualified.has(q)) return 'R';
          return null;
        }
        const n = expr.name.toLowerCase();
        if (leftScope.byName.has(n) && !rightScope.byName.has(n)) return 'L';
        if (rightScope.byName.has(n) && !leftScope.byName.has(n)) return 'R';
      }
      return null;
    }

    _evalOrderExpr(expr, projected, ctx, aggCtx, colNamesLower, params, ctes, aliasMap) {
      if (expr.type === 'LITERAL' && typeof expr.value === 'number' && Number.isInteger(expr.value) && expr.value >= 1 && expr.value <= projected.length) {
        return projected[expr.value - 1];
      }
      if (expr.type === 'COL' && !expr.table) {
        const idx = colNamesLower.indexOf(expr.name.toLowerCase());
        if (idx !== -1) return projected[idx];
      }
      return this._evalExpr(expr, ctx, params, ctes, aggCtx, aliasMap);
    }

    _applyOrderByResult(res, orderBy, params, ctes) {
      const colNamesLower = res.columns.map((c) => c.toLowerCase());
      const scope = {
        columns: res.columns.map((name) => ({ table: '', lowerTable: '', name, lowerName: name.toLowerCase() })),
        byQualified: new Map(),
        byName: new Map(colNamesLower.map((n, i) => [n, i]))
      };
      const rows = res.rows.slice();
      rows.sort((a, b) => {
        for (const item of orderBy) {
          const av = this._evalOrderExpr(item.expr, a, { values: a, scope }, null, colNamesLower, params, ctes);
          const bv = this._evalOrderExpr(item.expr, b, { values: b, scope }, null, colNamesLower, params, ctes);
          const cmp = compareWithNulls(av, bv, item.dir, item.nulls);
          if (cmp !== 0) return cmp;
        }
        return 0;
      });
      return { columns: res.columns, columnTypes: res.columnTypes, rows };
    }

    _applyLimitOffset(res, limitExpr, offsetExpr, params, ctes) {
      if (!limitExpr && !offsetExpr) return res;
      const offset = offsetExpr ? Math.max(0, Number(this._evalExpr(offsetExpr, null, params, ctes, null)) || 0) : 0;
      const limit = limitExpr ? Math.max(0, Number(this._evalExpr(limitExpr, null, params, ctes, null)) || 0) : res.rows.length;
      return {
        columns: res.columns,
        columnTypes: res.columnTypes,
        rows: res.rows.slice(offset, offset + limit)
      };
    }

    _evalAggregate(node, params, ctes, aggCtx) {
      const rows = aggCtx.rows;
      const scope = aggCtx.scope;
      if (node.name === 'COUNT') {
        if (node.args.length === 1 && node.args[0].type === 'STAR') {
          return rows.length;
        }
        if (node.distinct) {
          const seen = new Set();
          for (let r = 0; r < rows.length; r++) {
            const v = this._evalExpr(node.args[0], { values: rows[r], scope }, params, ctes, null);
            if (v !== null && v !== undefined) seen.add(normHashKey(v));
          }
          return seen.size;
        }
        let count = 0;
        for (let r = 0; r < rows.length; r++) {
          const v = this._evalExpr(node.args[0], { values: rows[r], scope }, params, ctes, null);
          if (v !== null && v !== undefined) count++;
        }
        return count;
      }

      const vals = [];
      const seen = node.distinct ? new Set() : null;
      for (let r = 0; r < rows.length; r++) {
        const v = this._evalExpr(node.args[0], { values: rows[r], scope }, params, ctes, null);
        if (v === null || v === undefined) continue;
        if (seen) {
          const k = normHashKey(v);
          if (seen.has(k)) continue;
          seen.add(k);
        }
        vals.push(v);
      }

      if (vals.length === 0) return null;

      if (node.name === 'SUM') {
        let sum = 0;
        let any = false;
        for (const v of vals) {
          const n = toNumber(v);
          if (!Number.isNaN(n)) {
            sum += n;
            any = true;
          }
        }
        return any ? sum : null;
      }
      if (node.name === 'AVG') {
        let sum = 0;
        let count = 0;
        for (const v of vals) {
          const n = toNumber(v);
          if (!Number.isNaN(n)) {
            sum += n;
            count++;
          }
        }
        return count > 0 ? sum / count : null;
      }
      if (node.name === 'MIN') {
        let min = vals[0];
        for (let i = 1; i < vals.length; i++) {
          if (compareValues(vals[i], min) < 0) min = vals[i];
        }
        return min;
      }
      if (node.name === 'MAX') {
        let max = vals[0];
        for (let i = 1; i < vals.length; i++) {
          if (compareValues(vals[i], max) > 0) max = vals[i];
        }
        return max;
      }
      return null;
    }

    _evalExpr(node, ctx, params, ctes, aggCtx, aliasMap) {
      if (!node) return null;
      if (node.type === 'LITERAL') return node.value;
      if (node.type === 'PARAM') {
        return node.index < params.length ? params[node.index] : null;
      }
      if (node.type === 'COL') {
        if (!ctx || !ctx.scope) {
          if (aliasMap && aliasMap.has(node.name.toLowerCase())) {
            return this._evalExpr(aliasMap.get(node.name.toLowerCase()), ctx, params, ctes, aggCtx);
          }
          throw new Error('Column not found: ' + node.name);
        }
        let idx;
        if (node.table) {
          idx = ctx.scope.byQualified.get(node.table.toLowerCase() + '.' + node.name.toLowerCase());
        } else {
          idx = ctx.scope.byName.get(node.name.toLowerCase());
        }
        if (idx === undefined) {
          if (!node.table && aliasMap && aliasMap.has(node.name.toLowerCase())) {
            return this._evalExpr(aliasMap.get(node.name.toLowerCase()), ctx, params, ctes, aggCtx);
          }
          throw new Error('Unknown column: ' + (node.table ? node.table + '.' : '') + node.name);
        }
        return ctx.values[idx];
      }
      if (node.type === 'UNARY') {
        const v = this._evalExpr(node.operand, ctx, params, ctes, aggCtx, aliasMap);
        if (node.op === 'NOT') {
          if (v === null || v === undefined) return false;
          return !isTruthy(v);
        }
        if (node.op === '-') {
          const n = toNumber(v);
          return Number.isNaN(n) ? null : -n;
        }
      }
      if (node.type === 'BINARY') {
        if (node.op === 'AND') {
          return isTruthy(this._evalExpr(node.left, ctx, params, ctes, aggCtx, aliasMap)) &&
            isTruthy(this._evalExpr(node.right, ctx, params, ctes, aggCtx, aliasMap));
        }
        if (node.op === 'OR') {
          return isTruthy(this._evalExpr(node.left, ctx, params, ctes, aggCtx, aliasMap)) ||
            isTruthy(this._evalExpr(node.right, ctx, params, ctes, aggCtx, aliasMap));
        }
        const l = this._evalExpr(node.left, ctx, params, ctes, aggCtx, aliasMap);
        const r = this._evalExpr(node.right, ctx, params, ctes, aggCtx, aliasMap);
        if (node.op === '||') {
          if (l === null || r === null || l === undefined || r === undefined) return null;
          return String(l) + String(r);
        }
        if (node.op === '+' || node.op === '-' || node.op === '*' || node.op === '/' || node.op === '%') {
          const ln = toNumber(l);
          const rn = toNumber(r);
          if (Number.isNaN(ln) || Number.isNaN(rn)) return null;
          if (node.op === '+') return ln + rn;
          if (node.op === '-') return ln - rn;
          if (node.op === '*') return ln * rn;
          if (node.op === '/') return rn === 0 ? null : ln / rn;
          if (node.op === '%') return rn === 0 ? null : ln % rn;
        }
        if (node.op === '=') return equalsSql(l, r);
        if (node.op === '!=') return l !== null && r !== null && l !== undefined && r !== undefined && !equalsSql(l, r);
        if (l === null || r === null || l === undefined || r === undefined) return false;
        const cmp = compareValues(l, r);
        if (node.op === '<') return cmp < 0;
        if (node.op === '<=') return cmp <= 0;
        if (node.op === '>') return cmp > 0;
        if (node.op === '>=') return cmp >= 0;
      }
      if (node.type === 'IS_NULL') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        const isNull = v === null || v === undefined;
        return node.negated ? !isNull : isNull;
      }
      if (node.type === 'LIKE') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        const p = this._evalExpr(node.pattern, ctx, params, ctes, aggCtx, aliasMap);
        if (v === null || v === undefined || p === null || p === undefined) return false;
        const matched = matchLike(v, p, node.caseInsensitive);
        return node.negated ? !matched : matched;
      }
      if (node.type === 'BETWEEN') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        const lo = this._evalExpr(node.low, ctx, params, ctes, aggCtx, aliasMap);
        const hi = this._evalExpr(node.high, ctx, params, ctes, aggCtx, aliasMap);
        if (v === null || lo === null || hi === null || v === undefined || lo === undefined || hi === undefined) return false;
        const inside = compareValues(v, lo) >= 0 && compareValues(v, hi) <= 0;
        return node.negated ? !inside : inside;
      }
      if (node.type === 'IN') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        if (v === null || v === undefined) return false;
        let found = false;
        for (const item of node.values) {
          const iv = this._evalExpr(item, ctx, params, ctes, aggCtx, aliasMap);
          if (equalsSql(v, iv)) {
            found = true;
            break;
          }
        }
        return node.negated ? !found : found;
      }
      if (node.type === 'IN_QUERY') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        if (v === null || v === undefined) return false;
        const res = this._evalQuery(node.query, params, ctes);
        const found = res.rows.some((r) => equalsSql(v, r[0]));
        return node.negated ? !found : found;
      }
      if (node.type === 'SCALAR_SUBQUERY') {
        const res = this._evalQuery(node.query, params, ctes);
        return res.rows.length > 0 && res.rows[0].length > 0 ? res.rows[0][0] : null;
      }
      if (node.type === 'CASE') {
        if (node.baseExpr) {
          const baseVal = this._evalExpr(node.baseExpr, ctx, params, ctes, aggCtx, aliasMap);
          for (const w of node.whens) {
            const wv = this._evalExpr(w.cond, ctx, params, ctes, aggCtx, aliasMap);
            if (equalsSql(baseVal, wv)) {
              return this._evalExpr(w.result, ctx, params, ctes, aggCtx, aliasMap);
            }
          }
        } else {
          for (const w of node.whens) {
            if (isTruthy(this._evalExpr(w.cond, ctx, params, ctes, aggCtx, aliasMap))) {
              return this._evalExpr(w.result, ctx, params, ctes, aggCtx, aliasMap);
            }
          }
        }
        return node.elseExpr ? this._evalExpr(node.elseExpr, ctx, params, ctes, aggCtx, aliasMap) : null;
      }
      if (node.type === 'CAST') {
        const v = this._evalExpr(node.expr, ctx, params, ctes, aggCtx, aliasMap);
        if (v === null || v === undefined) return null;
        if (node.targetType === 'TEXT') return String(v);
        return coerceForType(v, node.targetType);
      }
      if (node.type === 'CALL') {
        if (AGG_FUNCS.has(node.name)) {
          if (!aggCtx) throw new Error('Aggregate function ' + node.name + ' requires GROUP BY or aggregate context');
          return this._evalAggregate(node, params, ctes, aggCtx);
        }
        const args = node.args.map((a) => this._evalExpr(a, ctx, params, ctes, aggCtx, aliasMap));
        return evalScalarFunc(node.name, args);
      }
      return null;
    }
  }

  function normHashKey(v) {
    if (typeof v === 'boolean') return 'n:' + (v ? 1 : 0);
    if (typeof v === 'number') return 'n:' + v;
    const s = String(v);
    if (/^-?\d+(?:\.\d+)?$/.test(s)) return 'n:' + Number(s);
    return 's:' + s;
  }

  function compareWithNulls(av, bv, dir, nulls) {
    const aNull = av === null || av === undefined;
    const bNull = bv === null || bv === undefined;
    if (aNull && bNull) return 0;
    if (aNull) return nulls === 'FIRST' ? -1 : nulls === 'LAST' ? 1 : (dir === 'DESC' ? 1 : -1);
    if (bNull) return nulls === 'FIRST' ? 1 : nulls === 'LAST' ? -1 : (dir === 'DESC' ? -1 : 1);
    const cmp = compareValues(av, bv);
    return dir === 'DESC' ? -cmp : cmp;
  }

  function evalScalarFunc(name, args) {
    switch (name) {
      case 'COALESCE':
      case 'IFNULL':
        for (const a of args) {
          if (a !== null && a !== undefined) return a;
        }
        return null;
      case 'LOWER':
        return args[0] == null ? null : String(args[0]).toLowerCase();
      case 'UPPER':
        return args[0] == null ? null : String(args[0]).toUpperCase();
      case 'LENGTH':
      case 'LEN':
        return args[0] == null ? null : String(args[0]).length;
      case 'TRIM':
        return args[0] == null ? null : String(args[0]).trim();
      case 'ROUND': {
        const n = toNumber(args[0]);
        const d = args[1] != null ? Number(args[1]) : 0;
        if (Number.isNaN(n)) return null;
        const p = Math.pow(10, d);
        return Math.round(n * p) / p;
      }
      case 'ABS': {
        const n = toNumber(args[0]);
        return Number.isNaN(n) ? null : Math.abs(n);
      }
      case 'SUBSTR':
      case 'SUBSTRING': {
        if (args[0] == null) return null;
        const s = String(args[0]);
        const start = Math.max(0, (Number(args[1]) || 1) - 1);
        return args[2] != null ? s.slice(start, start + Math.max(0, Number(args[2]) || 0)) : s.slice(start);
      }
      default:
        throw new Error('Unknown function: ' + name);
    }
  }

  return {
    LocalSqlEngine,
    SqlSyntaxError,
    quoteIdent,
    sanitizeIdentifier,
    sqlLiteral,
    tokenize,
    splitStatements,
    isReadOnlyStatement,
    normalizeType
  };
});
