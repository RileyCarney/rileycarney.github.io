(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sql-engine.js'));
  } else {
    root.ResultExporters = factory(root.LocalSqlEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (LocalSqlEngine) {
  'use strict';

  const FORMULA_START_RE = /^[=+\-@\t\r]/;

  function quoteIdent(name) {
    return LocalSqlEngine && LocalSqlEngine.quoteIdent
      ? LocalSqlEngine.quoteIdent(name)
      : '"' + String(name || '').replace(/"/g, '""') + '"';
  }

  function sqlLiteral(value) {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
    return "'" + String(value).replace(/'/g, "''") + "'";
  }

  function neutralizeFormula(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    const str = String(value);
    if (FORMULA_START_RE.test(str)) {
      return "'" + str;
    }
    return str;
  }

  function escapeCsvCell(value, delimiter, shouldNeutralize) {
    if (value === null || value === undefined) return '';
    const str = shouldNeutralize ? neutralizeFormula(value) : String(value);
    const needsQuotes =
      str.includes(delimiter) ||
      str.includes('"') ||
      str.includes('\n') ||
      str.includes('\r');
    if (needsQuotes) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function toCsv(result, options) {
    const opts = options || {};
    const delimiter = opts.delimiter || ',';
    const includeHeader = opts.includeHeader !== false;
    const shouldNeutralize = opts.neutralizeFormulas !== false; // Default ON for security
    const cols = (result && result.columns) || [];
    const rows = (result && result.rows) || [];

    const lines = [];
    if (includeHeader && cols.length > 0) {
      lines.push(cols.map((c) => escapeCsvCell(c, delimiter, shouldNeutralize)).join(delimiter));
    }
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      lines.push(cols.map((_c, i) => escapeCsvCell(row[i], delimiter, shouldNeutralize)).join(delimiter));
    }
    return lines.join('\r\n');
  }

  function toTsv(result, options) {
    return toCsv(result, Object.assign({}, options, { delimiter: '\t' }));
  }

  function rowsToObjects(result) {
    const cols = (result && result.columns) || [];
    const rows = (result && result.rows) || [];
    return rows.map((row) => {
      const obj = Object.create(null);
      for (let i = 0; i < cols.length; i++) {
        obj[cols[i]] = row[i] === undefined ? null : row[i];
      }
      return obj;
    });
  }

  function toJson(result, options) {
    const opts = options || {};
    const pretty = opts.pretty !== false;
    const objs = rowsToObjects(result);
    return pretty ? JSON.stringify(objs, null, 2) : JSON.stringify(objs);
  }

  function toJsonl(result) {
    return rowsToObjects(result).map((obj) => JSON.stringify(obj)).join('\n');
  }

  function escapeMarkdownCell(v) {
    if (v === null || v === undefined) return 'NULL';
    return String(v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  }

  function toMarkdown(result, options) {
    const opts = options || {};
    const cols = (result && result.columns) || [];
    const rows = (result && result.rows) || [];
    const maxRows = opts.maxRows || rows.length;
    if (cols.length === 0) return '';

    const lines = [];
    lines.push('| ' + cols.map(escapeMarkdownCell).join(' | ') + ' |');
    lines.push('| ' + cols.map(() => '---').join(' | ') + ' |');
    const limit = Math.min(rows.length, maxRows);
    for (let r = 0; r < limit; r++) {
      lines.push('| ' + cols.map((_c, i) => escapeMarkdownCell(rows[r][i])).join(' | ') + ' |');
    }
    return lines.join('\n');
  }

  function toSqlInserts(result, options) {
    const opts = options || {};
    const tableName = opts.tableName || 'export_table';
    const cols = (result && result.columns) || [];
    const rows = (result && result.rows) || [];
    if (cols.length === 0 || rows.length === 0) return '';

    const qt = quoteIdent(tableName);
    const colList = cols.map(quoteIdent).join(', ');
    const lines = [];
    for (let r = 0; r < rows.length; r++) {
      const vals = cols.map((_c, i) => sqlLiteral(rows[r][i])).join(', ');
      lines.push('INSERT INTO ' + qt + ' (' + colList + ') VALUES (' + vals + ');');
    }
    return lines.join('\n');
  }

  return {
    FORMULA_START_RE,
    neutralizeFormula,
    escapeCsvCell,
    toCsv,
    toTsv,
    toJson,
    toJsonl,
    toMarkdown,
    toSqlInserts
  };
});
