(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./sql-engine.js'));
  } else {
    root.ColumnProfiler = factory(root.LocalSqlEngine);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (LocalSqlEngine) {
  'use strict';

  function quoteIdent(name) {
    return LocalSqlEngine && LocalSqlEngine.quoteIdent
      ? LocalSqlEngine.quoteIdent(name)
      : '"' + String(name || '').replace(/"/g, '""') + '"';
  }

  function quantile(sorted, q) {
    if (sorted.length === 0) return null;
    if (sorted.length === 1) return sorted[0];
    const pos = (sorted.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;
    if (sorted[base + 1] !== undefined) {
      return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
    }
    return sorted[base];
  }

  function buildHistogram(nums, binCount) {
    if (!nums || nums.length === 0) return [];
    const bins = Math.max(1, Math.min(binCount || 10, 30));
    let min = nums[0];
    let max = nums[0];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] < min) min = nums[i];
      if (nums[i] > max) max = nums[i];
    }
    if (min === max) {
      return [{ label: String(round4(min)), x0: min, x1: max, count: nums.length }];
    }
    const width = (max - min) / bins;
    const counts = new Array(bins).fill(0);
    for (let i = 0; i < nums.length; i++) {
      let idx = Math.floor((nums[i] - min) / width);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx]++;
    }
    return counts.map((count, i) => {
      const x0 = min + i * width;
      const x1 = min + (i + 1) * width;
      return {
        label: formatShort(x0) + '–' + formatShort(x1),
        x0: round4(x0),
        x1: round4(x1),
        count
      };
    });
  }

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  function formatShort(n) {
    if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('en-US');
    if (Math.abs(n) >= 10) return String(Math.round(n * 10) / 10);
    return String(Math.round(n * 100) / 100);
  }

  function profileValues(values, colName, colType, opts) {
    const options = opts || {};
    const topK = options.topK || 5;
    const binCount = options.bins || 10;

    const total = values.length;
    let nullCount = 0;
    const freq = new Map();
    const nums = [];
    let minVal = null;
    let maxVal = null;
    const isNumericType = colType === 'INTEGER' || colType === 'REAL';

    for (let i = 0; i < total; i++) {
      const v = values[i];
      if (v === null || v === undefined || v === '') {
        nullCount++;
        continue;
      }
      const key = String(v);
      freq.set(key, (freq.get(key) || 0) + 1);

      const n = typeof v === 'number' ? v : (isNumericType ? Number(v) : NaN);
      if (Number.isFinite(n) && typeof v !== 'boolean') {
        nums.push(n);
      }

      if (minVal === null) {
        minVal = v;
        maxVal = v;
      } else if (isNumericType && Number.isFinite(Number(v)) && Number.isFinite(Number(minVal))) {
        if (Number(v) < Number(minVal)) minVal = v;
        if (Number(v) > Number(maxVal)) maxVal = v;
      } else {
        const sv = String(v);
        if (sv < String(minVal)) minVal = v;
        if (sv > String(maxVal)) maxVal = v;
      }
    }

    const nonNullCount = total - nullCount;
    const distinctCount = freq.size;
    const nullPct = total > 0 ? round4((nullCount / total) * 100) : 0;
    const uniquePct = nonNullCount > 0 ? round4((distinctCount / nonNullCount) * 100) : 0;
    const duplicateCount = Math.max(0, nonNullCount - distinctCount);

    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, topK)
      .map(([value, count]) => ({
        value,
        count,
        pct: nonNullCount > 0 ? round4((count / nonNullCount) * 100) : 0
      }));

    let numericStats = null;
    let histogram = [];
    if (nums.length > 0 && (isNumericType || nums.length / Math.max(1, nonNullCount) >= 0.9)) {
      nums.sort((a, b) => a - b);
      let sum = 0;
      for (let i = 0; i < nums.length; i++) sum += nums[i];
      const mean = sum / nums.length;
      let variance = 0;
      for (let i = 0; i < nums.length; i++) {
        const d = nums[i] - mean;
        variance += d * d;
      }
      variance = variance / nums.length;
      numericStats = {
        sum: round4(sum),
        mean: round4(mean),
        median: round4(quantile(nums, 0.5)),
        p25: round4(quantile(nums, 0.25)),
        p75: round4(quantile(nums, 0.75)),
        stddev: round4(Math.sqrt(variance)),
        min: nums[0],
        max: nums[nums.length - 1]
      };
      histogram = buildHistogram(nums, binCount);
    }

    return {
      name: colName,
      type: colType || 'TEXT',
      rowCount: total,
      nonNullCount,
      nullCount,
      nullPct,
      distinctCount,
      uniquePct,
      duplicateCount,
      isUnique: nonNullCount > 0 && distinctCount === nonNullCount,
      isConstant: distinctCount === 1,
      min: minVal,
      max: maxVal,
      topValues,
      numericStats,
      histogram
    };
  }

  async function profileTable(engine, tableName, opts) {
    const schema = await engine.getSchema();
    const tbl = (schema.tables || []).find((t) => t.name.toLowerCase() === String(tableName).toLowerCase());
    if (!tbl) throw new Error('Table not found: ' + tableName);

    const qTable = quoteIdent(tbl.name);
    const countRes = await engine.exec('SELECT COUNT(*) AS cnt FROM ' + qTable);
    const rowCount = countRes.rows[0] ? Number(countRes.rows[0][0]) : 0;

    const columnProfiles = [];
    for (let i = 0; i < tbl.columns.length; i++) {
      const col = tbl.columns[i];
      const qCol = quoteIdent(col.name);
      const colRes = await engine.exec('SELECT ' + qCol + ' FROM ' + qTable);
      const vals = colRes.rows.map((r) => r[0]);
      columnProfiles.push(profileValues(vals, col.name, col.type, opts));
    }

    return {
      tableName: tbl.name,
      rowCount,
      columnCount: tbl.columns.length,
      columns: columnProfiles
    };
  }

  function profileResultSet(result, opts) {
    const cols = result.columns || [];
    const types = result.columnTypes || cols.map(() => 'TEXT');
    const rows = result.rows || [];
    return {
      tableName: (opts && opts.tableName) || 'query_result',
      rowCount: rows.length,
      columnCount: cols.length,
      columns: cols.map((name, idx) => profileValues(rows.map((r) => r[idx]), name, types[idx], opts))
    };
  }

  return {
    profileValues,
    profileTable,
    profileResultSet,
    buildHistogram
  };
});
