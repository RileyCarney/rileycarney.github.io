(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StreamIngest = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const LEADING_ZERO_INT_RE = /^0\d+$/;
  const INT_RE = /^-?(?:0|[1-9]\d*)$/;
  const REAL_RE = /^-?(?:\d+\.\d+|\d+\.|\.\d+)(?:[eE][+-]?\d+)?$|^-?\d+[eE][+-]?\d+$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

  function stripBom(str) {
    return str && str.charCodeAt(0) === 0xFEFF ? str.slice(1) : str;
  }

  function sanitizeTableName(filename) {
    let base = String(filename || 'dataset').trim();
    base = base.replace(/\.gz$/i, '').replace(/\.(csv|tsv|jsonl|ndjson|json|txt)$/i, '');
    base = base.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!base) base = 'dataset';
    if (/^\d/.test(base)) base = 't_' + base;
    return base.toLowerCase();
  }

  function deduplicateHeaders(rawHeaders) {
    const seen = new Map();
    return rawHeaders.map((h, idx) => {
      let clean = stripBom(String(h == null ? '' : h)).trim();
      if (!clean) clean = 'col_' + (idx + 1);
      const low = clean.toLowerCase();
      const count = seen.get(low) || 0;
      seen.set(low, count + 1);
      return count === 0 ? clean : clean + '_' + (count + 1);
    });
  }

  function detectDelimiter(sampleText) {
    const text = stripBom(String(sampleText || '')).slice(0, 8192);
    const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim().length > 0).slice(0, 10);
    if (lines.length === 0) return ',';
    const candidates = [',', '\t', ';', '|'];
    let bestDelim = ',';
    let bestScore = -1;

    for (const d of candidates) {
      const counts = lines.map((line) => {
        let inQuotes = false;
        let c = 0;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') i++;
            else inQuotes = !inQuotes;
          } else if (ch === d && !inQuotes) {
            c++;
          }
        }
        return c;
      });
      const total = counts.reduce((a, b) => a + b, 0);
      if (total === 0) continue;
      const first = counts[0];
      const consistent = counts.every((c) => c === first);
      const score = total * (consistent ? 2 : 1);
      if (score > bestScore) {
        bestScore = score;
        bestDelim = d;
      }
    }
    return bestDelim;
  }

  // RFC 4180 streaming CSV/TSV parser state machine (chunk-boundary safe)
  function createCsvParser(options) {
    const opts = options || {};
    const delimiter = opts.delimiter || ',';
    const hasHeader = opts.hasHeader !== false;

    let sawFirstChar = false;
    let inQuotes = false;
    let pendingQuote = false;
    let pendingCR = false;
    let field = '';
    let row = [];
    let rowNumber = 0;
    let headers = null;
    const warnings = [];
    let rowCount = 0;

    function emitRow(completedRow, targetRows) {
      rowNumber++;
      if (hasHeader && headers === null) {
        headers = deduplicateHeaders(completedRow);
        return;
      }
      if (headers === null) {
        headers = deduplicateHeaders(completedRow.map((_v, i) => 'col_' + (i + 1)));
      }
      // Skip trailing completely empty line
      if (completedRow.length === 1 && completedRow[0] === '' && headers.length > 1) {
        return;
      }
      if (completedRow.length !== headers.length) {
        warnings.push({
          row: rowNumber,
          message: 'Expected ' + headers.length + ' columns, found ' + completedRow.length
        });
      }
      const normalized = new Array(headers.length);
      for (let i = 0; i < headers.length; i++) {
        normalized[i] = i < completedRow.length ? completedRow[i] : '';
      }
      rowCount++;
      targetRows.push(normalized);
    }

    function push(chunk) {
      const out = [];
      let text = String(chunk || '');
      if (text.length === 0) return out;
      if (!sawFirstChar) {
        text = stripBom(text);
        sawFirstChar = true;
      }

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (pendingCR) {
          pendingCR = false;
          if (ch === '\n') continue;
        }

        if (pendingQuote) {
          pendingQuote = false;
          if (ch === '"') {
            field += '"';
            continue;
          }
          inQuotes = false;
          // Fall through to process ch outside quotes
        }

        if (inQuotes) {
          if (ch === '"') {
            pendingQuote = true;
          } else if (ch === '\r') {
            field += '\n';
            pendingCR = true;
          } else {
            field += ch;
          }
          continue;
        }

        if (ch === '"') {
          if (field.length === 0) {
            inQuotes = true;
          } else {
            field += ch;
          }
          continue;
        }

        if (ch === delimiter) {
          row.push(field);
          field = '';
          continue;
        }

        if (ch === '\r') {
          row.push(field);
          field = '';
          emitRow(row, out);
          row = [];
          pendingCR = true;
          continue;
        }

        if (ch === '\n') {
          row.push(field);
          field = '';
          emitRow(row, out);
          row = [];
          continue;
        }

        field += ch;
      }

      return out;
    }

    function finish() {
      const out = [];
      if (pendingQuote) {
        pendingQuote = false;
        inQuotes = false;
      }
      if (inQuotes) {
        warnings.push({
          row: rowNumber + 1,
          message: 'Unterminated quoted field at end of file'
        });
        inQuotes = false;
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field);
        field = '';
        emitRow(row, out);
        row = [];
      }
      return {
        headers: headers || [],
        rows: out,
        warnings,
        rowCount
      };
    }

    return {
      push,
      finish,
      getHeaders: () => headers || [],
      getWarnings: () => warnings,
      getRowCount: () => rowCount
    };
  }

  function flattenObject(obj, opts) {
    const options = opts || {};
    const sep = options.separator || '.';
    const maxDepth = options.maxDepth != null ? options.maxDepth : 6;
    const out = Object.create(null);

    function walk(value, prefix, depth) {
      if (value === null || value === undefined) {
        if (prefix) out[prefix] = null;
        return;
      }
      if (Array.isArray(value)) {
        out[prefix] = JSON.stringify(value);
        return;
      }
      if (typeof value === 'object' && depth < maxDepth) {
        const keys = Object.keys(value);
        if (keys.length === 0 && prefix) {
          out[prefix] = '{}';
          return;
        }
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const nextKey = prefix ? prefix + sep + k : k;
          walk(value[k], nextKey, depth + 1);
        }
        return;
      }
      if (typeof value === 'object') {
        out[prefix] = JSON.stringify(value);
        return;
      }
      out[prefix] = value;
    }

    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      walk(obj, '', 0);
    } else {
      out.value = obj;
    }
    return out;
  }

  function createJsonlParser(options) {
    const opts = options || {};
    let sawFirst = false;
    let buffer = '';
    let lineNumber = 0;
    const warnings = [];
    const headerSet = [];
    const headerLookup = new Set();

    function registerKeys(flat) {
      for (const k of Object.keys(flat)) {
        if (!headerLookup.has(k)) {
          headerLookup.add(k);
          headerSet.push(k);
        }
      }
    }

    function parseLine(line, out) {
      lineNumber++;
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const parsed = JSON.parse(trimmed);
        const flat = flattenObject(parsed, opts);
        registerKeys(flat);
        out.push(flat);
      } catch (err) {
        warnings.push({
          row: lineNumber,
          message: 'Invalid JSON on line ' + lineNumber + ': ' + err.message
        });
      }
    }

    function push(chunk) {
      const out = [];
      let text = String(chunk || '');
      if (!sawFirst) {
        text = stripBom(text);
        sawFirst = true;
      }
      buffer += text;
      let nlIdx;
      while ((nlIdx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nlIdx);
        buffer = buffer.slice(nlIdx + 1);
        parseLine(line, out);
      }
      return out;
    }

    function finish() {
      const out = [];
      if (buffer.trim().length > 0) {
        parseLine(buffer, out);
      }
      buffer = '';
      return {
        headers: deduplicateHeaders(headerSet),
        rawHeaders: headerSet.slice(),
        objects: out,
        warnings
      };
    }

    return {
      push,
      finish,
      getHeaders: () => headerSet.slice(),
      getWarnings: () => warnings
    };
  }

  function inferColumnTypes(rows, headers, options) {
    const opts = options || {};
    if (opts.allText) {
      return headers.map((name) => ({ name, type: 'TEXT' }));
    }
    const sampleLimit = Math.min(rows.length, opts.sampleLimit || 1000);
    return headers.map((name, colIdx) => {
      let sawValue = false;
      let allInt = true;
      let allReal = true;
      let allBool = true;
      let allDate = true;
      let sawLeadingZero = false;

      for (let r = 0; r < sampleLimit; r++) {
        const row = rows[r];
        const raw = Array.isArray(row) ? row[colIdx] : (row ? row[name] : null);
        if (raw === null || raw === undefined || raw === '') continue;
        sawValue = true;

        if (typeof raw === 'boolean') {
          allInt = false;
          allReal = false;
          allDate = false;
          continue;
        }
        if (typeof raw === 'number') {
          allBool = false;
          allDate = false;
          if (!Number.isInteger(raw)) allInt = false;
          continue;
        }
        const s = String(raw).trim();
        if (s === '') continue;
        const lower = s.toLowerCase();

        if (LEADING_ZERO_INT_RE.test(s)) {
          sawLeadingZero = true;
          allInt = false;
          allReal = false;
          allBool = false;
          allDate = false;
          break;
        }

        if (allBool && !(lower === 'true' || lower === 'false')) {
          allBool = false;
        }
        if (allInt && !INT_RE.test(s)) {
          allInt = false;
        }
        if (allReal && !(INT_RE.test(s) || REAL_RE.test(s))) {
          allReal = false;
        }
        if (allDate && !ISO_DATE_RE.test(s)) {
          allDate = false;
        }
      }

      if (!sawValue || sawLeadingZero) return { name, type: 'TEXT' };
      if (allBool) return { name, type: 'BOOLEAN' };
      if (allInt) return { name, type: 'INTEGER' };
      if (allReal) return { name, type: 'REAL' };
      if (allDate) return { name, type: 'DATE' };
      return { name, type: 'TEXT' };
    });
  }

  function convertCellValue(raw, type, preserveLeadingZeros) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (type === 'TEXT') {
      return typeof raw === 'string' ? raw : String(raw);
    }
    if (preserveLeadingZeros && typeof raw === 'string' && LEADING_ZERO_INT_RE.test(raw.trim())) {
      return raw.trim();
    }
    if (type === 'INTEGER') {
      const n = Number(raw);
      return Number.isFinite(n) && Number.isInteger(n) ? n : raw;
    }
    if (type === 'REAL') {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw;
    }
    if (type === 'BOOLEAN') {
      if (typeof raw === 'boolean') return raw;
      const s = String(raw).trim().toLowerCase();
      if (s === 'true' || s === '1') return true;
      if (s === 'false' || s === '0') return false;
      return raw;
    }
    return String(raw);
  }

  function detectFormat(filename, forced) {
    if (forced) return String(forced).toLowerCase();
    const clean = String(filename || '').toLowerCase().replace(/\.gz$/, '');
    if (clean.endsWith('.tsv') || clean.endsWith('.tab')) return 'tsv';
    if (clean.endsWith('.jsonl') || clean.endsWith('.ndjson')) return 'jsonl';
    if (clean.endsWith('.json')) return 'json';
    return 'csv';
  }

  async function ingestStream(readableStream, options) {
    const opts = options || {};
    const filename = opts.filename || 'dataset.csv';
    const isGzip = Boolean(opts.gzip || /\.gz$/i.test(filename));
    const format = detectFormat(filename, opts.format);
    const allText = Boolean(opts.allText);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;

    let stream = readableStream;
    if (isGzip) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('DecompressionStream("gzip") is not available in this browser. Please upload an uncompressed file.');
      }
      stream = stream.pipeThrough(new DecompressionStream('gzip'));
    }

    const decoder = new TextDecoder('utf-8');
    const reader = stream.getReader();
    let bytesRead = 0;

    if (format === 'json') {
      let fullText = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (typeof value === 'string') {
          bytesRead += value.length;
          fullText += value;
        } else if (value) {
          bytesRead += value.byteLength || 0;
          fullText += decoder.decode(value, { stream: true });
        }
        if (onProgress) onProgress({ bytesRead, phase: 'reading' });
      }
      fullText += decoder.decode();
      const cleaned = stripBom(fullText).trim();
      if (!cleaned) {
        return { tableName: sanitizeTableName(filename), columns: [], rows: [], warnings: [], format: 'json', gzip: isGzip };
      }
      const parsed = JSON.parse(cleaned);
      const arr = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.data) ? parsed.data : (parsed && Array.isArray(parsed.rows) ? parsed.rows : [parsed]));
      const flatObjs = arr.map((item) => flattenObject(item, opts));
      const headerSet = [];
      const seen = new Set();
      for (const obj of flatObjs) {
        for (const k of Object.keys(obj)) {
          if (!seen.has(k)) {
            seen.add(k);
            headerSet.push(k);
          }
        }
      }
      const headers = deduplicateHeaders(headerSet);
      const rawRows = flatObjs.map((obj) => headerSet.map((k) => (Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null)));
      const columns = inferColumnTypes(rawRows, headers, { allText });
      const rows = rawRows.map((r) => r.map((v, i) => convertCellValue(v, columns[i].type, true)));
      return { tableName: sanitizeTableName(filename), columns, rows, warnings: [], format: 'json', gzip: isGzip };
    }

    if (format === 'jsonl') {
      const parser = createJsonlParser(opts);
      const objs = [];
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const text = typeof value === 'string'
          ? (bytesRead += value.length, value)
          : (bytesRead += value ? value.byteLength : 0, decoder.decode(value, { stream: true }));
        const chunkObjs = parser.push(text);
        for (let i = 0; i < chunkObjs.length; i++) objs.push(chunkObjs[i]);
        if (onProgress) onProgress({ bytesRead, rowsParsed: objs.length, phase: 'parsing' });
      }
      const tail = decoder.decode();
      if (tail) {
        const tailObjs = parser.push(tail);
        for (let i = 0; i < tailObjs.length; i++) objs.push(tailObjs[i]);
      }
      const end = parser.finish();
      for (let i = 0; i < end.objects.length; i++) objs.push(end.objects[i]);
      const rawHeaders = end.rawHeaders;
      const headers = end.headers;
      const rawRows = objs.map((obj) => rawHeaders.map((k) => (Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : null)));
      const columns = inferColumnTypes(rawRows, headers, { allText });
      const rows = rawRows.map((r) => r.map((v, i) => convertCellValue(v, columns[i].type, true)));
      return { tableName: sanitizeTableName(filename), columns, rows, warnings: end.warnings, format: 'jsonl', gzip: isGzip };
    }

    // CSV / TSV streaming
    let delimiter = opts.delimiter || (format === 'tsv' ? '\t' : null);
    let parser = null;
    const allRows = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = typeof value === 'string'
        ? (bytesRead += value.length, value)
        : (bytesRead += value ? value.byteLength : 0, decoder.decode(value, { stream: true }));
      if (!parser) {
        if (!delimiter) delimiter = detectDelimiter(text);
        parser = createCsvParser({ delimiter, hasHeader: opts.hasHeader !== false });
      }
      const parsed = parser.push(text);
      for (let i = 0; i < parsed.length; i++) allRows.push(parsed[i]);
      if (onProgress) onProgress({ bytesRead, rowsParsed: allRows.length, phase: 'parsing' });
    }
    const tail = decoder.decode();
    if (!parser) {
      if (!delimiter) delimiter = detectDelimiter(tail);
      parser = createCsvParser({ delimiter, hasHeader: opts.hasHeader !== false });
    }
    if (tail) {
      const tailRows = parser.push(tail);
      for (let i = 0; i < tailRows.length; i++) allRows.push(tailRows[i]);
    }
    const end = parser.finish();
    for (let i = 0; i < end.rows.length; i++) allRows.push(end.rows[i]);

    const columns = inferColumnTypes(allRows, end.headers, { allText });
    const rows = allRows.map((r) => r.map((v, i) => convertCellValue(v, columns[i].type, true)));
    return {
      tableName: sanitizeTableName(filename),
      columns,
      rows,
      warnings: end.warnings,
      format,
      delimiter,
      gzip: isGzip
    };
  }

  async function ingestFile(file, options) {
    const opts = Object.assign({}, options, { filename: (options && options.filename) || file.name });
    return ingestStream(file.stream(), opts);
  }

  function buildDemoDatasets() {
    const customers = {
      tableName: 'customers',
      columns: [
        { name: 'customer_id', type: 'INTEGER' },
        { name: 'company', type: 'TEXT' },
        { name: 'region', type: 'TEXT' },
        { name: 'tier', type: 'TEXT' },
        { name: 'zip_code', type: 'TEXT' },
        { name: 'signup_date', type: 'DATE' }
      ],
      rows: [
        [101, 'Northwind Cloud', 'NA-East', 'Enterprise', '02138', '2024-01-12'],
        [102, 'Boreal Data', 'NA-West', 'Growth', '94107', '2024-02-04'],
        [103, 'Kestrel Labs', 'EU-Central', 'Enterprise', '00118', '2024-03-19'],
        [104, 'Alder Logistics', 'NA-East', 'Starter', '07030', '2024-04-22'],
        [105, 'Meridian Health', 'NA-West', 'Enterprise', '98101', '2024-05-08'],
        [106, 'Solstice Retail', 'EU-West', 'Growth', 'SW1A1', '2024-06-14'],
        [107, 'Helios Energy', 'APAC', 'Enterprise', '10001', '2024-07-02'],
        [108, 'Fjord Systems', 'EU-Central', 'Starter', '01500', '2024-08-11'],
        [109, 'Vektor Media', 'NA-East', null, '02903', '2024-09-25'],
        [110, 'Cinder Analytics', 'NA-West', 'Growth', '97209', '2024-10-03']
      ]
    };

    const orders = {
      tableName: 'orders',
      columns: [
        { name: 'order_id', type: 'INTEGER' },
        { name: 'customer_id', type: 'INTEGER' },
        { name: 'product', type: 'TEXT' },
        { name: 'amount_usd', type: 'REAL' },
        { name: 'status', type: 'TEXT' },
        { name: 'order_date', type: 'DATE' }
      ],
      rows: [
        [5001, 101, 'Warehouse Compute', 4200.50, 'paid', '2025-01-03'],
        [5002, 102, 'Stream Ingest', 890.00, 'paid', '2025-01-05'],
        [5003, 103, 'Warehouse Compute', 6100.00, 'paid', '2025-01-09'],
        [5004, 104, 'Starter Seats', 240.00, 'refunded', '2025-01-12'],
        [5005, 101, 'Governance Pack', 1500.00, 'paid', '2025-01-15'],
        [5006, 105, 'Warehouse Compute', 5400.75, 'paid', '2025-01-18'],
        [5007, 106, 'Stream Ingest', 1200.00, 'pending', '2025-01-21'],
        [5008, 107, 'Governance Pack', 3100.00, 'paid', '2025-01-25'],
        [5009, 103, 'Stream Ingest', 2250.25, 'paid', '2025-02-02'],
        [5010, 108, 'Starter Seats', 180.00, 'paid', '2025-02-04'],
        [5011, 105, 'Governance Pack', 2900.00, 'paid', '2025-02-07'],
        [5012, 109, 'Starter Seats', null, 'pending', '2025-02-11'],
        [5013, 110, 'Stream Ingest', 1450.00, 'paid', '2025-02-14'],
        [5014, 101, 'Warehouse Compute', 4650.00, 'paid', '2025-02-18'],
        [5015, 102, 'Governance Pack', 1350.00, 'refunded', '2025-02-20'],
        [5016, 107, 'Warehouse Compute', 7200.00, 'paid', '2025-02-24'],
        [5017, 106, 'Starter Seats', 420.00, 'paid', '2025-03-01'],
        [5018, 104, 'Stream Ingest', 680.00, 'paid', '2025-03-05'],
        [5019, 105, 'Warehouse Compute', 5800.00, 'paid', '2025-03-09'],
        [5020, 110, 'Warehouse Compute', 2100.00, 'paid', '2025-03-14']
      ]
    };

    return [customers, orders];
  }

  return {
    stripBom,
    sanitizeTableName,
    deduplicateHeaders,
    detectDelimiter,
    detectFormat,
    createCsvParser,
    createJsonlParser,
    flattenObject,
    inferColumnTypes,
    convertCellValue,
    ingestStream,
    ingestFile,
    buildDemoDatasets
  };
});
