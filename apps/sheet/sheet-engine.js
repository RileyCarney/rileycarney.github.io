/* ==========================================================================
   apps/sheet/sheet-engine.js
   Zero-dependency UMD engine for the carn.si Sheet app:
   - Range selection math & bulk fill (text, numbers, booleans)
   - Custom NPC table adapter (Enabled + all 11 boolean feature flags)
   - Blank spreadsheet generator & column letter helpers
   - Live table-graph series aggregation
   - Formula-injection-safe CSV export
   UMD: window.RCSheetEngine / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCSheetEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_FEATURE_KEYS = Object.freeze([
    'roam',
    'float',
    'hop',
    'followRi',
    'followCursor',
    'reactToClicks',
    'chatBubbles',
    'sleepWhenIdle',
    'mirrorOnTurn',
    'showShadow',
    'stayBehindWindows'
  ]);

  var DEFAULT_FEATURE_LABELS = Object.freeze({
    roam: 'Roam',
    float: 'Float',
    hop: 'Hop',
    followRi: 'Follow Ri',
    followCursor: 'Cursor',
    reactToClicks: 'Click React',
    chatBubbles: 'Bubbles',
    sleepWhenIdle: 'Sleep',
    mirrorOnTurn: 'Flip Turn',
    showShadow: 'Shadow',
    stayBehindWindows: 'Behind Win'
  });

  function colIndexToLetter(idx) {
    var n = Math.max(0, Math.floor(Number(idx) || 0));
    var out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  }

  function normalizeRange(r1, c1, r2, c2) {
    var a = Number(r1);
    var b = Number(r2);
    var x = Number(c1);
    var y = Number(c2);
    if (!isFinite(a) || !isFinite(x)) return null;
    if (!isFinite(b)) b = a;
    if (!isFinite(y)) y = x;
    return {
      rMin: Math.min(a, b),
      rMax: Math.max(a, b),
      cMin: Math.min(x, y),
      cMax: Math.max(x, y)
    };
  }

  function isCellInRange(r, c, range) {
    if (!range) return false;
    return r >= range.rMin && r <= range.rMax && c >= range.cMin && c <= range.cMax;
  }

  function hasCellData(val) {
    if (val === null || val === undefined) return false;
    if (typeof val === 'boolean') return true;
    return String(val).trim() !== '';
  }

  function getDataRange(rows, colDefs) {
    var list = Array.isArray(rows) ? rows : [];
    var cols = Array.isArray(colDefs) ? colDefs : [];
    var rMin = Infinity;
    var rMax = -1;
    var cMin = Infinity;
    var cMax = -1;

    for (var r = 0; r < list.length; r++) {
      var row = list[r];
      if (!row) continue;
      for (var c = 0; c < cols.length; c++) {
        var col = cols[c];
        if (!col) continue;
        if (hasCellData(row[col.key])) {
          if (r < rMin) rMin = r;
          if (r > rMax) rMax = r;
          if (c < cMin) cMin = c;
          if (c > cMax) cMax = c;
        }
      }
    }

    if (rMax < 0 || cMax < 0) return null;
    return { rMin: rMin, rMax: rMax, cMin: cMin, cMax: cMax };
  }

  function parseBooleanInput(val, fallback) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    var s = String(val === null || val === undefined ? '' : val).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes' || s === 'on' || s === 'y') return true;
    if (s === 'false' || s === '0' || s === 'no' || s === 'off' || s === 'n') return false;
    return Boolean(fallback);
  }

  function buildNpcColumns(customNpcsMod) {
    var keys = (customNpcsMod && Array.isArray(customNpcsMod.FEATURE_KEYS) && customNpcsMod.FEATURE_KEYS.length)
      ? customNpcsMod.FEATURE_KEYS
      : DEFAULT_FEATURE_KEYS;
    var labels = (customNpcsMod && customNpcsMod.FEATURE_LABELS) || DEFAULT_FEATURE_LABELS;
    var cols = [
      { key: 'name', label: 'Name', type: 'text', readonly: false },
      { key: 'id', label: 'ID', type: 'text', readonly: true },
      { key: 'size', label: 'Size', type: 'text', readonly: true },
      { key: 'enabled', label: 'Enabled', type: 'boolean', readonly: false }
    ];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      cols.push({
        key: k,
        label: DEFAULT_FEATURE_LABELS[k] || labels[k] || k,
        fullLabel: labels[k] || k,
        type: 'boolean',
        readonly: false,
        isFeature: true
      });
    }
    cols.push({ key: 'scriptStatus', label: 'Script', type: 'text', readonly: true });
    cols.push({ key: 'scriptPerms', label: 'Permissions', type: 'text', readonly: true });
    return cols;
  }

  function npcsToSheetRows(npcs, customNpcsMod) {
    var list = Array.isArray(npcs) ? npcs : [];
    var keys = (customNpcsMod && Array.isArray(customNpcsMod.FEATURE_KEYS) && customNpcsMod.FEATURE_KEYS.length)
      ? customNpcsMod.FEATURE_KEYS
      : DEFAULT_FEATURE_KEYS;
    return list.map(function (npc) {
      var feats = (npc && npc.features) || {};
      var hasSrc = Boolean(npc && npc.script && typeof npc.script.source === 'string' && npc.script.source.trim());
      var scriptStatus = hasSrc ? (npc.script.enabled ? 'on' : 'off') : 'none';
      var scriptPerms = (hasSrc && Array.isArray(npc.script.permissions) && npc.script.permissions.length)
        ? npc.script.permissions.join(', ')
        : 'none';
      var row = {
        id: String((npc && npc.id) || ''),
        name: String((npc && npc.name) || ''),
        size: npc && npc.sprite ? (npc.sprite.width + '×' + npc.sprite.height) : '',
        enabled: Boolean(npc && npc.enabled),
        scriptStatus: scriptStatus,
        scriptPerms: scriptPerms
      };
      for (var i = 0; i < keys.length; i++) {
        row[keys[i]] = Boolean(feats[keys[i]]);
      }
      return row;
    });
  }

  function applySheetRowsToNpcs(rows, existingNpcs, customNpcsMod) {
    var byId = Object.create(null);
    var src = Array.isArray(existingNpcs) ? existingNpcs : [];
    for (var i = 0; i < src.length; i++) {
      if (src[i] && src[i].id) {
        byId[src[i].id] = src[i];
      }
    }
    var keys = (customNpcsMod && Array.isArray(customNpcsMod.FEATURE_KEYS) && customNpcsMod.FEATURE_KEYS.length)
      ? customNpcsMod.FEATURE_KEYS
      : DEFAULT_FEATURE_KEYS;
    var out = [];
    var list = Array.isArray(rows) ? rows : [];
    for (var r = 0; r < list.length; r++) {
      var row = list[r];
      if (!row || !row.id || !byId[row.id]) continue;
      var orig = byId[row.id];
      var nextFeats = Object.assign({}, orig.features);
      for (var k = 0; k < keys.length; k++) {
        var fk = keys[k];
        if (Object.prototype.hasOwnProperty.call(row, fk)) {
          nextFeats[fk] = Boolean(row[fk]);
        }
      }
      var nextName = String(row.name || '').trim().slice(0, 48) || orig.name;
      out.push(Object.assign({}, orig, {
        name: nextName,
        enabled: Boolean(row.enabled),
        features: nextFeats
      }));
    }
    return out;
  }

  function createBlankColumns(colCount) {
    var count = Math.max(1, Math.min(26, Math.floor(Number(colCount) || 8)));
    var cols = [];
    for (var i = 0; i < count; i++) {
      var letter = colIndexToLetter(i);
      cols.push({ key: letter, label: letter, type: 'text', readonly: false });
    }
    return cols;
  }

  function createBlankSheet(rowCount, colCount) {
    var rCount = Math.max(1, Math.min(200, Math.floor(Number(rowCount) || 20)));
    var cols = createBlankColumns(colCount || 8);
    var rows = [];
    for (var r = 0; r < rCount; r++) {
      var row = {};
      for (var c = 0; c < cols.length; c++) {
        row[cols[c].key] = '';
      }
      rows.push(row);
    }
    return { columns: cols, rows: rows };
  }

  function fillRange(rows, range, value, colDefs) {
    var list = Array.isArray(rows) ? rows : [];
    var cols = Array.isArray(colDefs) ? colDefs : [];
    if (!range) return { rows: list, changedCount: 0 };
    var changed = 0;
    var rStart = Math.max(0, range.rMin);
    var rEnd = Math.min(list.length - 1, range.rMax);
    var cStart = Math.max(0, range.cMin);
    var cEnd = Math.min(cols.length - 1, range.cMax);

    for (var r = rStart; r <= rEnd; r++) {
      var row = list[r];
      if (!row) continue;
      for (var c = cStart; c <= cEnd; c++) {
        var col = cols[c];
        if (!col || col.readonly) continue;
        var nextVal;
        if (col.type === 'boolean') {
          nextVal = parseBooleanInput(value, row[col.key]);
        } else {
          nextVal = value === null || value === undefined ? '' : String(value);
        }
        if (row[col.key] !== nextVal) {
          row[col.key] = nextVal;
          changed += 1;
        }
      }
    }
    return { rows: list, changedCount: changed };
  }

  function clearRange(rows, range, colDefs) {
    var list = Array.isArray(rows) ? rows : [];
    var cols = Array.isArray(colDefs) ? colDefs : [];
    if (!range) return { rows: list, changedCount: 0 };
    var changed = 0;
    var rStart = Math.max(0, range.rMin);
    var rEnd = Math.min(list.length - 1, range.rMax);
    var cStart = Math.max(0, range.cMin);
    var cEnd = Math.min(cols.length - 1, range.cMax);

    for (var r = rStart; r <= rEnd; r++) {
      var row = list[r];
      if (!row) continue;
      for (var c = cStart; c <= cEnd; c++) {
        var col = cols[c];
        if (!col || col.readonly) continue;
        if (row[col.key] !== '') {
          row[col.key] = '';
          changed += 1;
        }
      }
    }
    return { rows: list, changedCount: changed };
  }

  function isRowBlank(row, colDefs, opts) {
    if (!row) return true;
    var cols = Array.isArray(colDefs) ? colDefs : [];
    var editableOnly = Boolean(opts && opts.editableOnly);
    for (var c = 0; c < cols.length; c++) {
      var col = cols[c];
      if (!col) continue;
      if (editableOnly && col.readonly) continue;
      if (hasCellData(row[col.key])) return false;
    }
    return true;
  }

  function deleteColumnsAt(columns, rows, colIndices, opts) {
    var cols = Array.isArray(columns) ? columns : [];
    var list = Array.isArray(rows) ? rows : [];
    var stripRowKeys = Boolean(opts && opts.stripRowKeys);
    var toDelete = new Set();
    var raw = Array.isArray(colIndices) ? colIndices : [colIndices];
    for (var i = 0; i < raw.length; i++) {
      var idx = Number(raw[i]);
      if (isFinite(idx) && idx >= 0 && idx < cols.length) {
        toDelete.add(idx);
      }
    }
    if (toDelete.size === 0 || cols.length - toDelete.size < 1) {
      return { columns: cols.slice(), deletedCount: 0, deletedKeys: [] };
    }
    var deletedKeys = [];
    var remaining = [];
    for (var c = 0; c < cols.length; c++) {
      if (toDelete.has(c)) {
        deletedKeys.push(cols[c].key);
      } else {
        remaining.push(cols[c]);
      }
    }
    if (stripRowKeys && deletedKeys.length > 0) {
      for (var r = 0; r < list.length; r++) {
        var row = list[r];
        if (!row) continue;
        for (var k = 0; k < deletedKeys.length; k++) {
          delete row[deletedKeys[k]];
        }
      }
    }
    return {
      columns: remaining,
      deletedCount: deletedKeys.length,
      deletedKeys: deletedKeys
    };
  }

  function toggleBooleanRange(rows, range, colDefs) {
    var list = Array.isArray(rows) ? rows : [];
    var cols = Array.isArray(colDefs) ? colDefs : [];
    if (!range) return { rows: list, changedCount: 0 };
    var changed = 0;
    var rStart = Math.max(0, range.rMin);
    var rEnd = Math.min(list.length - 1, range.rMax);
    var cStart = Math.max(0, range.cMin);
    var cEnd = Math.min(cols.length - 1, range.cMax);

    for (var r = rStart; r <= rEnd; r++) {
      var row = list[r];
      if (!row) continue;
      for (var c = cStart; c <= cEnd; c++) {
        var col = cols[c];
        if (!col || col.readonly || col.type !== 'boolean') continue;
        row[col.key] = !Boolean(row[col.key]);
        changed += 1;
      }
    }
    return { rows: list, changedCount: changed };
  }

  function computeGraphSeries(rows, colDefs) {
    var list = Array.isArray(rows) ? rows : [];
    var cols = Array.isArray(colDefs) ? colDefs : [];
    var totalRows = list.length;
    var boolCols = cols.filter(function (c) { return c && c.type === 'boolean'; });

    if (boolCols.length > 0) {
      return boolCols.map(function (col) {
        var count = 0;
        for (var r = 0; r < totalRows; r++) {
          if (list[r] && Boolean(list[r][col.key])) count += 1;
        }
        return {
          key: col.key,
          label: col.label || col.key,
          value: count,
          total: totalRows,
          pct: totalRows > 0 ? Math.round((count / totalRows) * 100) : 0,
          mode: 'boolean'
        };
      });
    }

    var rawSeries = cols.map(function (col) {
      var numSum = 0;
      var numCount = 0;
      var nonEmpty = 0;
      for (var r = 0; r < totalRows; r++) {
        var raw = list[r] ? list[r][col.key] : '';
        var str = raw === null || raw === undefined ? '' : String(raw).trim();
        if (!str) continue;
        nonEmpty += 1;
        var n = Number(str);
        if (isFinite(n)) {
          numSum += n;
          numCount += 1;
        }
      }
      var hasNums = numCount > 0;
      return {
        key: col.key,
        label: col.label || col.key,
        value: hasNums ? Math.round(numSum * 100) / 100 : nonEmpty,
        total: totalRows,
        count: nonEmpty,
        mode: hasNums ? 'sum' : 'count'
      };
    });

    var maxVal = 0;
    for (var i = 0; i < rawSeries.length; i++) {
      if (rawSeries[i].value > maxVal) maxVal = rawSeries[i].value;
    }
    return rawSeries.map(function (item) {
      return Object.assign({}, item, {
        pct: maxVal > 0 ? Math.max(0, Math.round((item.value / maxVal) * 100)) : 0
      });
    });
  }

  function sanitizeCsvCell(val) {
    var str = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return '"' + str.replace(/"/g, '""') + '"';
  }

  function rowsToCsv(rows, colDefs) {
    var cols = Array.isArray(colDefs) ? colDefs : [];
    var list = Array.isArray(rows) ? rows : [];
    var lines = [cols.map(function (c) { return sanitizeCsvCell(c.label || c.key); }).join(',')];
    for (var r = 0; r < list.length; r++) {
      var row = list[r] || {};
      lines.push(cols.map(function (c) { return sanitizeCsvCell(row[c.key]); }).join(','));
    }
    return lines.join('\r\n');
  }

  return {
    DEFAULT_FEATURE_KEYS: DEFAULT_FEATURE_KEYS,
    DEFAULT_FEATURE_LABELS: DEFAULT_FEATURE_LABELS,
    colIndexToLetter: colIndexToLetter,
    normalizeRange: normalizeRange,
    isCellInRange: isCellInRange,
    getDataRange: getDataRange,
    parseBooleanInput: parseBooleanInput,
    buildNpcColumns: buildNpcColumns,
    npcsToSheetRows: npcsToSheetRows,
    applySheetRowsToNpcs: applySheetRowsToNpcs,
    createBlankColumns: createBlankColumns,
    createBlankSheet: createBlankSheet,
    fillRange: fillRange,
    clearRange: clearRange,
    isRowBlank: isRowBlank,
    deleteColumnsAt: deleteColumnsAt,
    toggleBooleanRange: toggleBooleanRange,
    computeGraphSeries: computeGraphSeries,
    rowsToCsv: rowsToCsv
  };
});
