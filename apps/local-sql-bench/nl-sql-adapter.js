(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sql-engine.js'));
  } else {
    root.NlSqlAdapter = factory(root.LocalSqlEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (LocalSqlEngine) {
  'use strict';

  function quoteIdent(name) {
    return LocalSqlEngine && LocalSqlEngine.quoteIdent
      ? LocalSqlEngine.quoteIdent(name)
      : '"' + String(name || '').replace(/"/g, '""') + '"';
  }

  const SQL_KEYWORDS = [
    'SELECT', 'DISTINCT', 'FROM', 'WHERE', 'INNER JOIN', 'LEFT JOIN', 'ON',
    'GROUP BY', 'HAVING', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET',
    'WITH', 'AS', 'AND', 'OR', 'NOT', 'IN', 'BETWEEN', 'LIKE', 'ILIKE',
    'IS NULL', 'IS NOT NULL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
    'COUNT(*)', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'LOWER', 'UPPER', 'ROUND'
  ];

  // Strictly strip anything except table name, column name, and column type.
  // Never leaks sample rows or data values to any AI model.
  function sanitizeSchemaForPrompt(schema) {
    const tables = (schema && Array.isArray(schema.tables)) ? schema.tables : [];
    return {
      tables: tables.map((t) => ({
        name: String(t && t.name ? t.name : 'table'),
        columns: Array.isArray(t && t.columns)
          ? t.columns.map((c) => ({
              name: String(c && c.name ? c.name : 'col'),
              type: String(c && c.type ? c.type : 'TEXT').toUpperCase()
            }))
          : []
      }))
    };
  }

  function buildSchemaDdl(schema) {
    const clean = sanitizeSchemaForPrompt(schema);
    return clean.tables
      .map((t) => {
        const cols = t.columns.map((c) => '  ' + quoteIdent(c.name) + ' ' + c.type).join(',\n');
        return 'CREATE TABLE ' + quoteIdent(t.name) + ' (\n' + cols + '\n);';
      })
      .join('\n\n');
  }

  function buildSchemaPrompt(schema, question) {
    const ddl = buildSchemaDdl(schema);
    const q = String(question || '').trim();
    return [
      'You are a SQL query generator. Translate the user question into a single read-only SQL query.',
      'Use ONLY the table and column names declared in the DDL below. Double-quote identifiers.',
      'Return ONLY the SQL query (no markdown fences, no commentary).',
      'Only generate SELECT, WITH, or EXPLAIN statements. Never generate DROP, DELETE, INSERT, or UPDATE.',
      '',
      'SCHEMA (DDL ONLY — no row values included):',
      ddl || '-- (no tables loaded)',
      '',
      'QUESTION:',
      q
    ].join('\n');
  }

  function extractSqlFromResponse(raw) {
    let text = String(raw || '').trim();
    const fenceMatch = /```(?:sql)?\s*([\s\S]*?)```/i.exec(text);
    if (fenceMatch) text = fenceMatch[1].trim();
    return text;
  }

  function isMutatingSql(sql) {
    if (LocalSqlEngine && typeof LocalSqlEngine.isReadOnlyStatement === 'function') {
      return !LocalSqlEngine.isReadOnlyStatement(sql);
    }
    const stripped = String(sql || '').replace(/^\s*(--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*/, '');
    // Treat multi-statement SQL (semicolon followed by more tokens) as mutating in fallback mode.
    const withoutStrings = stripped.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"/g, '');
    if (/;\s*\S/.test(withoutStrings)) return true;
    return !/^(SELECT|WITH|EXPLAIN)\b/i.test(stripped);
  }

  async function checkBuiltInAi(opts) {
    const rootObj = (opts && opts.globalObj) || (typeof globalThis !== 'undefined' ? globalThis : null);
    const LM = rootObj && rootObj.LanguageModel;
    if (!LM) {
      return { available: false, status: 'unavailable', reason: 'Chrome Built-in AI (LanguageModel) not detected in this browser.' };
    }
    try {
      if (typeof LM.availability === 'function') {
        const status = await LM.availability();
        const available = status === 'available' || status === 'readily';
        return {
          available,
          status,
          reason: available ? null : 'LanguageModel status: ' + status
        };
      }
      if (typeof LM.create === 'function') {
        return { available: true, status: 'available', reason: null };
      }
      return { available: false, status: 'unavailable', reason: 'LanguageModel API missing create().' };
    } catch (err) {
      return { available: false, status: 'error', reason: err && err.message ? err.message : 'Unable to probe Built-in AI.' };
    }
  }

  async function generateSqlWithAi(question, schema, opts) {
    const options = opts || {};
    const q = String(question || '').trim();
    if (!q) throw new Error('Enter a question first.');
    const prompt = buildSchemaPrompt(schema, q);
    const rootObj = options.globalObj || (typeof globalThis !== 'undefined' ? globalThis : null);
    const LM = options.languageModel || (rootObj && rootObj.LanguageModel);
    if (!LM || typeof LM.create !== 'function') {
      throw new Error('Built-in AI is unavailable. Use Quick Templates or type SQL directly.');
    }

    const session = await LM.create({
      systemPrompt: 'Generate a single read-only SQL query matching the provided DDL schema only.'
    });
    try {
      const raw = await session.prompt(prompt);
      const sql = extractSqlFromResponse(raw);
      const readOnly = !isMutatingSql(sql);
      return {
        sql,
        prompt,
        readOnly,
        warning: readOnly ? null : 'Warning: Generated SQL appears to modify or drop data. Review carefully before executing.'
      };
    } finally {
      if (session && typeof session.destroy === 'function') {
        try { session.destroy(); } catch (_e) { /* ignore */ }
      }
    }
  }

  const SQL_TEMPLATES = [
    {
      id: 'preview_20',
      label: 'Top 20',
      build(table) {
        if (!table) return 'SELECT 1;';
        return 'SELECT *\nFROM ' + quoteIdent(table.name) + '\nLIMIT 20;';
      }
    },
    {
      id: 'null_audit',
      label: 'Null Audit',
      build(table) {
        if (!table || !table.columns.length) return 'SELECT 1;';
        const checks = table.columns.map((c) => {
          const qc = quoteIdent(c.name);
          return '  SUM(CASE WHEN ' + qc + ' IS NULL THEN 1 ELSE 0 END) AS ' + quoteIdent(c.name + '_nulls');
        });
        return 'SELECT\n  COUNT(*) AS total_rows,\n' + checks.join(',\n') + '\nFROM ' + quoteIdent(table.name) + ';';
      }
    },
    {
      id: 'find_duplicates',
      label: 'Find Duplicates',
      build(table) {
        if (!table || !table.columns.length) return 'SELECT 1;';
        const firstCol = quoteIdent(table.columns[0].name);
        return 'SELECT ' + firstCol + ', COUNT(*) AS dup_count\nFROM ' + quoteIdent(table.name) + '\nGROUP BY ' + firstCol + '\nHAVING COUNT(*) > 1\nORDER BY dup_count DESC;';
      }
    },
    {
      id: 'group_share',
      label: 'Group & Share %',
      build(table) {
        if (!table || !table.columns.length) return 'SELECT 1;';
        const catCol = table.columns.find((c) => c.type === 'TEXT') || table.columns[0];
        const qc = quoteIdent(catCol.name);
        const qt = quoteIdent(table.name);
        return 'WITH totals AS (\n  SELECT COUNT(*) AS grand_total FROM ' + qt + '\n)\nSELECT\n  ' + qc + ',\n  COUNT(*) AS row_count,\n  ROUND(100.0 * COUNT(*) / totals.grand_total, 2) AS share_pct\nFROM ' + qt + ', totals\nGROUP BY ' + qc + ', totals.grand_total\nORDER BY row_count DESC\nLIMIT 20;';
      }
    },
    {
      id: 'rolling_count',
      label: 'Date Rollup',
      build(table) {
        if (!table || !table.columns.length) return 'SELECT 1;';
        const dateCol = table.columns.find((c) => c.type === 'DATE') || table.columns[0];
        const qd = quoteIdent(dateCol.name);
        return 'SELECT ' + qd + ', COUNT(*) AS row_count\nFROM ' + quoteIdent(table.name) + '\nGROUP BY ' + qd + '\nORDER BY ' + qd + ' ASC\nLIMIT 100;';
      }
    },
    {
      id: 'summary_stats',
      label: 'Numeric Summary',
      build(table) {
        if (!table || !table.columns.length) return 'SELECT 1;';
        const numCol = table.columns.find((c) => c.type === 'INTEGER' || c.type === 'REAL') || table.columns[0];
        const qn = quoteIdent(numCol.name);
        return 'SELECT\n  COUNT(' + qn + ') AS non_null,\n  MIN(' + qn + ') AS min_val,\n  ROUND(AVG(' + qn + '), 2) AS avg_val,\n  MAX(' + qn + ') AS max_val,\n  SUM(' + qn + ') AS sum_val\nFROM ' + quoteIdent(table.name) + ';';
      }
    }
  ];

  function getAutocompleteSuggestions(sql, cursorPos, schema) {
    const pos = cursorPos != null ? cursorPos : String(sql || '').length;
    const before = String(sql || '').slice(0, pos);
    const match = /([A-Za-z0-9_."]+)$/.exec(before);
    const token = match ? match[1] : '';
    const dotIdx = token.lastIndexOf('.');
    const cleanSchema = sanitizeSchemaForPrompt(schema);

    const items = [];
    if (dotIdx !== -1) {
      const prefix = token.slice(0, dotIdx).replace(/"/g, '').toLowerCase();
      const colPrefix = token.slice(dotIdx + 1).replace(/"/g, '').toLowerCase();
      for (const t of cleanSchema.tables) {
        if (t.name.toLowerCase() === prefix) {
          for (const c of t.columns) {
            if (!colPrefix || c.name.toLowerCase().startsWith(colPrefix)) {
              items.push({ label: c.name, insertText: quoteIdent(c.name), kind: 'column', detail: t.name + ' · ' + c.type });
            }
          }
        }
      }
      return { token: token.slice(dotIdx + 1), start: pos - token.slice(dotIdx + 1).length, items: items.slice(0, 12) };
    }

    const low = token.replace(/"/g, '').toLowerCase();
    for (const t of cleanSchema.tables) {
      if (!low || t.name.toLowerCase().startsWith(low)) {
        items.push({ label: t.name, insertText: quoteIdent(t.name), kind: 'table', detail: 'TABLE' });
      }
      for (const c of t.columns) {
        if (low && c.name.toLowerCase().startsWith(low)) {
          items.push({ label: c.name, insertText: quoteIdent(c.name), kind: 'column', detail: t.name + ' · ' + c.type });
        }
      }
    }
    for (const kw of SQL_KEYWORDS) {
      if (!low || kw.toLowerCase().startsWith(low)) {
        items.push({ label: kw, insertText: kw, kind: 'keyword', detail: 'SQL' });
      }
    }

    const seen = new Set();
    const deduped = items.filter((it) => {
      const k = it.kind + ':' + it.label;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return { token, start: pos - token.length, items: deduped.slice(0, 12) };
  }

  return {
    sanitizeSchemaForPrompt,
    buildSchemaDdl,
    buildSchemaPrompt,
    extractSqlFromResponse,
    isMutatingSql,
    checkBuiltInAi,
    generateSqlWithAi,
    SQL_TEMPLATES,
    getAutocompleteSuggestions
  };
});
