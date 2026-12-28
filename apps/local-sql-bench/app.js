/* Local SQL Data Workbench — UI Orchestration (safe textContent DOM rendering) */
(function () {
  'use strict';

  const SNIPPETS_KEY = 'rc_sql_bench_v1';
  const VIRTUAL_ROW_HEIGHT = 26;
  const VIRTUAL_OVERSCAN = 10;

  const SqlEngine = window.LocalSqlEngine;
  const OpfsStore = window.OpfsScratchStore;
  const EngineAdapter = window.SqlEngineAdapter;
  const StreamIngest = window.StreamIngest;
  const Profiler = window.ColumnProfiler;
  const ChartCanvas = window.ChartCanvas;
  const NlSql = window.NlSqlAdapter;
  const Exporters = window.ResultExporters;

  const state = {
    adapter: null,
    opfs: null,
    schema: { tables: [] },
    activeSql: '',
    currentResult: { columns: [], columnTypes: [], rows: [], totalRows: 0, elapsedMs: 0 },
    pageOffset: 0,
    pageSize: 200,
    activeTab: 'grid',
    exportFmt: 'csv',
    running: false,
    snippets: [],
    memorySnippetJson: null,
    acMatches: [],
    acStart: 0,
    acActiveIdx: 0,
    unregisterLogout: null
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function $(id) {
    return document.getElementById(id);
  }

  function showAlert(msg, isError) {
    const banner = $('alert-banner');
    const txt = $('alert-banner-text');
    if (!banner || !txt) return;
    txt.textContent = msg;
    banner.classList.toggle('notice-warn', Boolean(isError));
    banner.classList.remove('hidden');
  }

  function hideAlert() {
    const banner = $('alert-banner');
    if (banner) banner.classList.add('hidden');
  }

  // ---- Snippet Persistence via window.RCSecureStore (in-memory in guest mode) ----
  function hasUnlockedSecureStore() {
    return Boolean(
      window.RCSecureStore &&
      window.RCSecureStore.localStorage &&
      typeof window.RCSecureStore.localStorage.getItem === 'function' &&
      (typeof window.RCSecureStore.isUnlocked !== 'function' || window.RCSecureStore.isUnlocked())
    );
  }

  function loadSnippets() {
    let raw = null;
    if (hasUnlockedSecureStore()) {
      try {
        raw = window.RCSecureStore.localStorage.getItem(SNIPPETS_KEY);
      } catch (_e) {
        raw = null;
      }
      $('snippet-mode-badge').textContent = 'Encrypted Snippets';
      $('snippet-mode-badge').className = 'badge badge-info';
    } else {
      raw = state.memorySnippetJson;
      $('snippet-mode-badge').textContent = 'Guest Snippets (Memory)';
      $('snippet-mode-badge').className = 'badge badge-muted';
    }
    if (!raw) {
      state.snippets = [
        {
          id: 'default-join',
          name: 'Revenue by Region',
          sql: 'SELECT c."region", COUNT(*) AS order_cnt, ROUND(SUM(o."amount_usd"), 2) AS revenue\nFROM "orders" o\nINNER JOIN "customers" c ON o."customer_id" = c."customer_id"\nWHERE o."status" = \'paid\'\nGROUP BY c."region"\nORDER BY revenue DESC;'
        }
      ];
    } else {
      try {
        const parsed = JSON.parse(raw);
        state.snippets = Array.isArray(parsed.snippets) ? parsed.snippets : [];
      } catch (_e) {
        state.snippets = [];
      }
    }
    renderSnippets();
  }

  function persistSnippets() {
    const payload = JSON.stringify({ version: 1, snippets: state.snippets });
    if (hasUnlockedSecureStore()) {
      try {
        window.RCSecureStore.localStorage.setItem(SNIPPETS_KEY, payload);
      } catch (_e) {
        state.memorySnippetJson = payload;
      }
    } else {
      state.memorySnippetJson = payload;
    }
  }

  function renderSnippets() {
    const list = $('snippet-list');
    clearChildren(list);
    if (state.snippets.length === 0) {
      list.appendChild(el('div', 'muted-mono', 'No saved snippets yet.'));
      return;
    }
    state.snippets.forEach((sn) => {
      const row = el('div', 'snippet-item');
      const loadBtn = el('button', 'snippet-load-btn', sn.name);
      loadBtn.type = 'button';
      loadBtn.title = sn.sql;
      loadBtn.addEventListener('click', () => {
        $('sql-editor').value = sn.sql;
        $('sql-editor').focus();
      });
      const delBtn = el('button', 'icon-btn', '×');
      delBtn.type = 'button';
      delBtn.setAttribute('aria-label', 'Delete snippet ' + sn.name);
      delBtn.addEventListener('click', () => {
        state.snippets = state.snippets.filter((item) => item.id !== sn.id);
        persistSnippets();
        renderSnippets();
      });
      row.appendChild(loadBtn);
      row.appendChild(delBtn);
      list.appendChild(row);
    });
  }

  // ---- Schema Tree & Templates ----
  function insertAtCursor(text) {
    const editor = $('sql-editor');
    const start = editor.selectionStart || 0;
    const end = editor.selectionEnd || 0;
    const val = editor.value;
    editor.value = val.slice(0, start) + text + val.slice(end);
    editor.selectionStart = editor.selectionEnd = start + text.length;
    editor.focus();
  }

  function renderSchemaTree() {
    const tree = $('schema-tree');
    clearChildren(tree);
    const tables = state.schema.tables || [];
    $('table-count-label').textContent = tables.length + (tables.length === 1 ? ' table' : ' tables');

    const profileSel = $('profile-table-select');
    const prevSel = profileSel.value;
    clearChildren(profileSel);

    tables.forEach((tbl) => {
      const opt = el('option', '', tbl.name + ' (' + tbl.rowCount + ')');
      opt.value = tbl.name;
      profileSel.appendChild(opt);

      const card = el('div', 'schema-table-card');
      const head = el('div', 'schema-table-head');
      const nameBtn = el('button', 'schema-table-name', tbl.name + ' (' + tbl.rowCount.toLocaleString('en-US') + ')');
      nameBtn.type = 'button';
      nameBtn.title = 'Click to insert ' + SqlEngine.quoteIdent(tbl.name);
      nameBtn.addEventListener('click', () => insertAtCursor(SqlEngine.quoteIdent(tbl.name)));

      const dropBtn = el('button', 'icon-btn', '×');
      dropBtn.type = 'button';
      dropBtn.setAttribute('aria-label', 'Drop table ' + tbl.name);
      dropBtn.addEventListener('click', async () => {
        try {
          await state.adapter.dropTable(tbl.name, true);
          await syncScratch();
          await refreshSchema();
          showAlert('Dropped table ' + tbl.name, false);
        } catch (err) {
          showAlert(err.message, true);
        }
      });

      head.appendChild(nameBtn);
      head.appendChild(dropBtn);
      card.appendChild(head);

      const ul = el('ul', 'schema-cols');
      tbl.columns.forEach((col) => {
        const li = document.createElement('li');
        const colBtn = el('button', 'schema-col-btn');
        colBtn.type = 'button';
        colBtn.appendChild(el('span', '', col.name));
        colBtn.appendChild(el('span', 'schema-col-type', col.type));
        colBtn.title = 'Insert ' + SqlEngine.quoteIdent(col.name);
        colBtn.addEventListener('click', () => insertAtCursor(SqlEngine.quoteIdent(col.name)));
        li.appendChild(colBtn);
        ul.appendChild(li);
      });
      card.appendChild(ul);
      tree.appendChild(card);
    });

    if (prevSel && tables.some((t) => t.name === prevSel)) {
      profileSel.value = prevSel;
    }
  }

  function renderTemplates() {
    const wrap = $('templates-list');
    clearChildren(wrap);
    NlSql.SQL_TEMPLATES.forEach((tpl) => {
      const btn = el('button', 'btn btn-secondary btn-xs', tpl.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        const activeTbl = (state.schema.tables || []).find((t) => t.name === $('profile-table-select').value) || state.schema.tables[0] || null;
        if (!activeTbl) {
          showAlert('Load a dataset or click DEMO first.', true);
          return;
        }
        $('sql-editor').value = tpl.build(activeTbl);
        $('sql-editor').focus();
      });
      wrap.appendChild(btn);
    });
  }

  async function refreshSchema() {
    state.schema = await state.adapter.getSchema();
    renderSchemaTree();
  }

  async function syncScratch() {
    if (state.adapter && typeof state.adapter.persistScratch === 'function') {
      try {
        await state.adapter.persistScratch();
      } catch (_e) { /* ignore */ }
    } else if (state.opfs && state.adapter) {
      try {
        const snap = await state.adapter.exportSnapshot();
        await state.opfs.writeSnapshot(OpfsStore.SNAPSHOT_FILE, snap);
      } catch (_e) { /* ignore */ }
    }
  }

  // ---- File Ingestion ----
  async function ingestDatasets(fileList) {
    if (!fileList || fileList.length === 0) return;
    const allText = $('chk-all-text').checked;
    const prog = $('ingest-progress');
    const progTxt = $('ingest-progress-text');
    prog.classList.remove('hidden');

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      try {
        progTxt.textContent = 'Reading ' + file.name + '…';
        const ds = await StreamIngest.ingestFile(file, {
          allText,
          onProgress: (info) => {
            progTxt.textContent = file.name + ': ' + (info.rowsParsed || 0).toLocaleString('en-US') + ' rows parsed…';
          }
        });
        await loadDatasetIntoEngine(ds);
        const warnCount = ds.warnings ? ds.warnings.length : 0;
        const msg = 'Loaded "' + ds.tableName + '" (' + ds.rows.length.toLocaleString('en-US') + ' rows, ' + ds.columns.length + ' cols' + (ds.gzip ? ', gzip' : '') + (warnCount ? ', ' + warnCount + ' warning(s)' : '') + ')';
        showAlert(msg, false);
        $('sql-editor').value = 'SELECT *\nFROM ' + SqlEngine.quoteIdent(ds.tableName) + '\nLIMIT 200;';
      } catch (err) {
        showAlert('Failed to import ' + file.name + ': ' + err.message, true);
      }
    }

    prog.classList.add('hidden');
    await syncScratch();
    await refreshSchema();
    if (state.schema.tables.length > 0 && $('sql-editor').value.trim()) {
      await runQuery(0);
    }
  }

  async function loadDatasetIntoEngine(ds) {
    const existing = state.schema.tables.some((t) => t.name.toLowerCase() === ds.tableName.toLowerCase());
    if (existing) await state.adapter.dropTable(ds.tableName, true);
    await state.adapter.createTable(ds.tableName, ds.columns, { replace: true });
    const BATCH = 2500;
    const colNames = ds.columns.map((c) => c.name);
    for (let i = 0; i < ds.rows.length; i += BATCH) {
      await state.adapter.insertRows(ds.tableName, colNames, ds.rows.slice(i, i + BATCH));
    }
  }

  async function loadDemo() {
    try {
      const demos = StreamIngest.buildDemoDatasets();
      for (const ds of demos) {
        await loadDatasetIntoEngine(ds);
      }
      await syncScratch();
      await refreshSchema();
      $('sql-editor').value =
        'WITH paid_orders AS (\n' +
        '  SELECT "customer_id", "product", "amount_usd", "order_date"\n' +
        '  FROM "orders"\n' +
        '  WHERE "status" = \'paid\'\n' +
        ')\n' +
        'SELECT\n' +
        '  c."region",\n' +
        '  COUNT(*) AS orders_count,\n' +
        '  ROUND(SUM(p."amount_usd"), 2) AS total_revenue,\n' +
        '  ROUND(AVG(p."amount_usd"), 2) AS avg_order\n' +
        'FROM paid_orders p\n' +
        'INNER JOIN "customers" c ON p."customer_id" = c."customer_id"\n' +
        'GROUP BY c."region"\n' +
        'ORDER BY total_revenue DESC;';
      showAlert('Loaded demo tables: customers (10 rows) and orders (20 rows).', false);
      await runQuery(0);
    } catch (err) {
      showAlert('Failed to load demo: ' + err.message, true);
    }
  }

  // ---- SQL Execution & Cancellation ----
  async function runQuery(offset) {
    const sql = $('sql-editor').value.trim();
    if (!sql) return;
    state.activeSql = sql;
    state.pageOffset = Math.max(0, offset || 0);
    state.pageSize = Number($('page-size-select').value) || 200;

    $('sql-error-bar').classList.add('hidden');
    $('btn-run-sql').disabled = true;
    $('btn-cancel-sql').classList.remove('hidden');
    $('query-status').textContent = 'Running…';
    state.running = true;

    const started = performance.now();
    try {
      const res = await state.adapter.execPaged(sql, {
        offset: state.pageOffset,
        limit: state.pageSize
      });
      const elapsed = Math.round(performance.now() - started);
      state.currentResult = res;
      $('query-status').textContent = (res.totalRows || 0).toLocaleString('en-US') + ' rows · ' + elapsed + ' ms';
      $('grid-row-badge').textContent = String(res.totalRows || 0);

      if (res.statementType && ['CREATE_TABLE', 'CREATE_TABLE_AS', 'DROP_TABLE', 'INSERT', 'INSERT_SELECT', 'DELETE'].includes(res.statementType)) {
        await syncScratch();
        await refreshSchema();
      }

      renderGrid();
      updateChartSelectors();
      if (state.activeTab === 'chart') renderChart();
      if (state.activeTab === 'export') renderExportPreview();
    } catch (err) {
      const errBar = $('sql-error-bar');
      const loc = err && err.line != null ? ' [line ' + err.line + ', col ' + err.column + ']' : '';
      errBar.textContent = (err && err.message ? err.message : String(err)) + loc;
      errBar.classList.remove('hidden');
      $('query-status').textContent = 'Error';
    } finally {
      state.running = false;
      $('btn-run-sql').disabled = false;
      $('btn-cancel-sql').classList.add('hidden');
    }
  }

  async function cancelQuery() {
    try {
      await state.adapter.cancel();
      await refreshSchema();
      $('query-status').textContent = 'Cancelled';
      showAlert('Query cancelled and worker restored cleanly.', false);
    } catch (err) {
      showAlert('Cancel failed: ' + err.message, true);
    }
  }

  // ---- Virtualized Grid Rendering ----
  function renderGrid() {
    const res = state.currentResult;
    const empty = $('grid-empty');
    const wrap = $('grid-virtual-wrap');
    const thead = $('grid-thead');
    const tbody = $('grid-tbody');
    const info = $('pager-info');

    clearChildren(thead);
    clearChildren(tbody);

    if (!res.columns || res.columns.length === 0) {
      wrap.classList.add('hidden');
      empty.classList.remove('hidden');
      empty.textContent = res.statementType && res.statementType !== 'SELECT'
        ? 'Statement complete (' + res.statementType + '). Affected rows: ' + (res.totalRows || 0)
        : 'No rows returned.';
      info.textContent = res.statementType || 'No results';
      $('btn-page-prev').disabled = true;
      $('btn-page-next').disabled = true;
      return;
    }

    empty.classList.add('hidden');
    wrap.classList.remove('hidden');

    const headRow = document.createElement('tr');
    const idxTh = el('th', 'num', '#');
    headRow.appendChild(idxTh);
    res.columns.forEach((col, i) => {
      const type = (res.columnTypes && res.columnTypes[i]) || 'TEXT';
      const th = el('th', type === 'INTEGER' || type === 'REAL' ? 'num' : '', col);
      th.title = col + ' (' + type + ')';
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    const startRow = state.pageOffset + 1;
    const endRow = Math.min(res.totalRows, state.pageOffset + res.rows.length);
    info.textContent = res.totalRows === 0
      ? '0 rows'
      : 'Rows ' + startRow.toLocaleString('en-US') + '–' + endRow.toLocaleString('en-US') + ' of ' + res.totalRows.toLocaleString('en-US');

    $('btn-page-prev').disabled = state.pageOffset <= 0;
    $('btn-page-next').disabled = state.pageOffset + state.pageSize >= res.totalRows;

    renderVirtualSlice();
  }

  function renderVirtualSlice() {
    const res = state.currentResult;
    const tbody = $('grid-tbody');
    const scroller = $('grid-scroll');
    if (!res.rows || !res.columns.length) return;
    clearChildren(tbody);

    const total = res.rows.length;
    const scrollTop = scroller.scrollTop || 0;
    const viewH = scroller.clientHeight || 360;
    const first = Math.max(0, Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
    const last = Math.min(total, Math.ceil((scrollTop + viewH) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN);

    if (first > 0) {
      const topSpacer = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = res.columns.length + 1;
      td.style.height = (first * VIRTUAL_ROW_HEIGHT) + 'px';
      td.style.padding = '0';
      td.style.border = 'none';
      topSpacer.appendChild(td);
      tbody.appendChild(topSpacer);
    }

    for (let r = first; r < last; r++) {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', 'num', String(state.pageOffset + r + 1)));
      const rowData = res.rows[r];
      for (let c = 0; c < res.columns.length; c++) {
        const val = rowData[c];
        const colType = (res.columnTypes && res.columnTypes[c]) || 'TEXT';
        const td = document.createElement('td');
        if (val === null || val === undefined) {
          td.className = 'is-null';
          td.textContent = 'NULL';
        } else {
          td.textContent = String(val);
          if (typeof val === 'number' || colType === 'INTEGER' || colType === 'REAL') {
            td.className = 'num';
          }
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }

    const remaining = total - last;
    if (remaining > 0) {
      const botSpacer = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = res.columns.length + 1;
      td.style.height = (remaining * VIRTUAL_ROW_HEIGHT) + 'px';
      td.style.padding = '0';
      td.style.border = 'none';
      botSpacer.appendChild(td);
      tbody.appendChild(botSpacer);
    }
  }

  // ---- Profiler ----
  async function runProfiler() {
    const tblName = $('profile-table-select').value;
    const out = $('profiler-output');
    if (!tblName) {
      showAlert('Load a table before profiling.', true);
      return;
    }
    clearChildren(out);
    out.appendChild(el('div', 'empty-state', 'Profiling ' + tblName + '…'));
    try {
      const profile = await Profiler.profileTable(state.adapter, tblName);
      clearChildren(out);
      profile.columns.forEach((col) => {
        const card = el('div', 'profile-card');
        const head = el('div', 'profile-card-head');
        head.appendChild(el('span', 'profile-col-name', col.name));
        head.appendChild(el('span', 'badge badge-muted', col.type));
        card.appendChild(head);

        const stats = el('div', 'profile-stats');
        stats.appendChild(el('div', '', 'Rows: ' + col.rowCount));
        stats.appendChild(el('div', '', 'Nulls: ' + col.nullCount + ' (' + col.nullPct + '%)'));
        stats.appendChild(el('div', '', 'Distinct: ' + col.distinctCount));
        stats.appendChild(el('div', '', 'Unique: ' + col.uniquePct + '%'));
        stats.appendChild(el('div', '', 'Min: ' + (col.min == null ? '—' : col.min)));
        stats.appendChild(el('div', '', 'Max: ' + (col.max == null ? '—' : col.max)));
        if (col.numericStats) {
          stats.appendChild(el('div', '', 'Mean: ' + col.numericStats.mean));
          stats.appendChild(el('div', '', 'Median: ' + col.numericStats.median));
        }
        card.appendChild(stats);

        const maxTop = col.topValues.length > 0 ? col.topValues[0].count : 1;
        col.topValues.forEach((tv) => {
          const row = el('div', 'profile-bar-row');
          row.appendChild(el('span', 'profile-bar-label', tv.value));
          const track = el('div', 'profile-bar-track');
          const fill = el('div', 'profile-bar-fill');
          fill.style.width = Math.max(2, Math.round((tv.count / maxTop) * 100)) + '%';
          track.appendChild(fill);
          row.appendChild(track);
          row.appendChild(el('span', '', String(tv.count)));
          card.appendChild(row);
        });

        if (col.histogram && col.histogram.length > 1) {
          const hist = el('div', 'profile-hist');
          const maxBin = Math.max(...col.histogram.map((b) => b.count), 1);
          col.histogram.forEach((b) => {
            const bar = el('div', 'profile-hist-bar');
            bar.style.height = Math.max(4, Math.round((b.count / maxBin) * 100)) + '%';
            bar.title = b.label + ': ' + b.count;
            hist.appendChild(bar);
          });
          card.appendChild(hist);
        }

        out.appendChild(card);
      });
    } catch (err) {
      clearChildren(out);
      out.appendChild(el('div', 'empty-state', 'Profiler error: ' + err.message));
    }
  }

  // ---- Chart ----
  function updateChartSelectors() {
    const xSel = $('chart-x');
    const ySel = $('chart-y');
    const cols = state.currentResult.columns || [];
    const types = state.currentResult.columnTypes || [];
    const prevX = xSel.value;
    const prevY = ySel.value;
    clearChildren(xSel);
    clearChildren(ySel);
    cols.forEach((c) => {
      const ox = el('option', '', c);
      ox.value = c;
      xSel.appendChild(ox);
      const oy = el('option', '', c);
      oy.value = c;
      ySel.appendChild(oy);
    });
    if (cols.length > 0) {
      xSel.value = cols.includes(prevX) ? prevX : cols[0];
      const firstNumIdx = types.findIndex((t) => t === 'INTEGER' || t === 'REAL');
      ySel.value = cols.includes(prevY) ? prevY : (firstNumIdx !== -1 ? cols[firstNumIdx] : cols[Math.min(1, cols.length - 1)]);
    }
  }

  function buildChartSpec() {
    return ChartCanvas.aggregateSeries(state.currentResult, {
      type: $('chart-type').value,
      xCol: $('chart-x').value,
      yCol: $('chart-y').value,
      agg: $('chart-agg').value
    });
  }

  function renderChart() {
    const spec = buildChartSpec();
    ChartCanvas.renderChartCanvas($('chart-canvas'), spec);
    const tbody = $('chart-data-tbody');
    clearChildren(tbody);
    spec.points.forEach((p) => {
      const tr = document.createElement('tr');
      tr.appendChild(el('td', '', spec.type === 'scatter' ? String(p.x) : (p.range || p.label)));
      tr.appendChild(el('td', 'num', spec.type === 'scatter' ? String(p.y) : String(p.value)));
      tbody.appendChild(tr);
    });
  }

  function downloadBlob(content, filename, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---- Export ----
  function buildExportText() {
    const fmt = state.exportFmt;
    const neutralize = $('chk-neutralize-formulas').checked;
    const res = state.currentResult;
    if (!res.columns || res.columns.length === 0) return '';
    if (fmt === 'csv') return Exporters.toCsv(res, { neutralizeFormulas: neutralize });
    if (fmt === 'tsv') return Exporters.toTsv(res, { neutralizeFormulas: neutralize });
    if (fmt === 'json') return Exporters.toJson(res, { pretty: true });
    if (fmt === 'jsonl') return Exporters.toJsonl(res);
    if (fmt === 'markdown') return Exporters.toMarkdown(res);
    if (fmt === 'sql') {
      const tbl = $('profile-table-select').value || 'export_table';
      return Exporters.toSqlInserts(res, { tableName: tbl });
    }
    return '';
  }

  function renderExportPreview() {
    const text = buildExportText();
    $('export-preview').textContent = text ? text.slice(0, 50000) : 'Run a query first to preview export output.';
  }

  // ---- Autocomplete ----
  function hideAutocomplete() {
    $('autocomplete-popup').classList.add('hidden');
    state.acMatches = [];
  }

  function showAutocomplete() {
    const editor = $('sql-editor');
    const res = NlSql.getAutocompleteSuggestions(editor.value, editor.selectionStart, state.schema);
    if (!res.items.length) {
      hideAutocomplete();
      return;
    }
    state.acMatches = res.items;
    state.acStart = res.start;
    state.acActiveIdx = 0;

    const popup = $('autocomplete-popup');
    clearChildren(popup);
    res.items.forEach((it, idx) => {
      const btn = el('button', 'ac-item' + (idx === 0 ? ' active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.appendChild(el('span', '', it.label));
      btn.appendChild(el('span', 'ac-detail', it.detail));
      btn.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        acceptAutocomplete(idx);
      });
      popup.appendChild(btn);
    });
    popup.classList.remove('hidden');
  }

  function acceptAutocomplete(idx) {
    const item = state.acMatches[idx];
    if (!item) return;
    const editor = $('sql-editor');
    const pos = editor.selectionStart || 0;
    const val = editor.value;
    editor.value = val.slice(0, state.acStart) + item.insertText + val.slice(pos);
    const nextPos = state.acStart + item.insertText.length;
    editor.selectionStart = editor.selectionEnd = nextPos;
    hideAutocomplete();
    editor.focus();
  }

  // ---- Clear / Logout Wipe ----
  async function clearAllData(reason) {
    try {
      if (state.adapter) await state.adapter.clearAll();
      if (state.opfs) await state.opfs.wipeAll();
      state.currentResult = { columns: [], columnTypes: [], rows: [], totalRows: 0, elapsedMs: 0 };
      state.pageOffset = 0;
      await refreshSchema();
      renderGrid();
      renderExportPreview();
      if (reason === 'logout' || reason === 'idle' || reason === 'lock') {
        state.memorySnippetJson = null;
        loadSnippets();
      } else {
        showAlert('Workspace cleared. All imported tables and OPFS scratch files wiped.', false);
      }
    } catch (err) {
      showAlert('Reset error: ' + err.message, true);
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.results-tab-bar .tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    ['grid', 'profiler', 'chart', 'export'].forEach((t) => {
      const p = $('panel-' + t);
      const active = t === tabName;
      p.classList.toggle('hidden', !active);
      p.hidden = !active;
    });
    if (tabName === 'chart') renderChart();
    if (tabName === 'export') renderExportPreview();
  }

  // ---- Boot ----
  async function init() {
    state.opfs = new OpfsStore.OpfsScratchStore();
    const opfsProbe = await state.opfs.probe();

    const inIframe = (function () {
      try { return window.self !== window.top; } catch (_e) { return true; }
    })();
    if (inIframe) $('standalone-link').classList.remove('hidden');

    state.adapter = await EngineAdapter.createAdapter({ preferWorker: true });
    const modeLabel = state.adapter.storageMode === 'opfs' || opfsProbe.available
      ? 'OPFS Scratch'
      : 'In-Memory Mode';
    const badge = $('storage-mode-badge');
    badge.textContent = modeLabel;
    badge.className = modeLabel === 'OPFS Scratch' ? 'badge badge-info' : 'badge badge-warn';

    const warnMsg = state.adapter.warning || opfsProbe.reason;
    if (warnMsg) {
      $('storage-warning-text').textContent = warnMsg;
      $('storage-warning-banner').classList.remove('hidden');
    }

    // Restore scratch workspace if available (non-logged-out reload)
    if (typeof state.adapter.restoreScratch === 'function') {
      try { await state.adapter.restoreScratch(); } catch (_e) { /* ignore */ }
    }
    await refreshSchema();
    renderTemplates();
    loadSnippets();

    state.unregisterLogout = OpfsStore.registerLogoutCleanup(window, (reason) => {
      clearAllData(reason);
    });

    // Probe Chrome Built-in AI (schema-only NL->SQL)
    const aiProbe = await NlSql.checkBuiltInAi();
    $('ai-status').textContent = aiProbe.available ? 'Local AI ready (schema-only)' : 'Local AI unavailable · use Templates';
    $('btn-nl-generate').disabled = !aiProbe.available;

    // Bind events
    $('alert-banner-close').addEventListener('click', hideAlert);
    $('btn-clear-all').addEventListener('click', () => clearAllData('manual'));
    $('btn-load-demo').addEventListener('click', loadDemo);
    $('btn-browse').addEventListener('click', () => $('file-input').click());
    $('file-input').addEventListener('change', (ev) => {
      ingestDatasets(ev.target.files);
      ev.target.value = '';
    });

    const dz = $('dropzone');
    dz.addEventListener('click', (ev) => {
      if (ev.target === dz || ev.target.classList.contains('dropzone-title') || ev.target.classList.contains('dropzone-hint')) {
        $('file-input').click();
      }
    });
    dz.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        $('file-input').click();
      }
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      dz.addEventListener(evt, (ev) => {
        ev.preventDefault();
        dz.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dz.addEventListener(evt, (ev) => {
        ev.preventDefault();
        dz.classList.remove('is-dragover');
      });
    });
    dz.addEventListener('drop', (ev) => {
      if (ev.dataTransfer && ev.dataTransfer.files) ingestDatasets(ev.dataTransfer.files);
    });

    $('btn-save-snippet').addEventListener('click', async () => {
      const sql = $('sql-editor').value.trim();
      if (!sql) return;
      const name = (await window.RCDialog.prompt('Snippet name:', 'Query ' + (state.snippets.length + 1), { title: 'Save Snippet', okText: 'Save' }) || '').trim();
      if (!name) return;
      state.snippets.unshift({ id: 'sn-' + Date.now(), name, sql });
      persistSnippets();
      renderSnippets();
    });

    $('btn-run-sql').addEventListener('click', () => runQuery(0));
    $('btn-cancel-sql').addEventListener('click', cancelQuery);

    $('sql-editor').addEventListener('keydown', (ev) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
        ev.preventDefault();
        hideAutocomplete();
        runQuery(0);
        return;
      }
      if (ev.key === 'Tab') {
        ev.preventDefault();
        if (state.acMatches.length > 0) acceptAutocomplete(state.acActiveIdx);
        else showAutocomplete();
        return;
      }
      if (ev.key === 'Escape') {
        hideAutocomplete();
      }
    });
    $('sql-editor').addEventListener('blur', () => setTimeout(hideAutocomplete, 120));

    $('btn-nl-generate').addEventListener('click', async () => {
      const q = $('nl-input').value.trim();
      const warnBar = $('ai-warning-bar');
      warnBar.classList.add('hidden');
      try {
        const res = await NlSql.generateSqlWithAi(q, state.schema);
        $('sql-editor').value = res.sql;
        if (!res.readOnly && res.warning) {
          warnBar.textContent = res.warning;
          warnBar.classList.remove('hidden');
        }
        showAlert('Drafted SQL using schema DDL only (no row values sent). Review before running.', false);
      } catch (err) {
        showAlert(err.message, true);
      }
    });

    document.querySelectorAll('.results-tab-bar .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('page-size-select').addEventListener('change', () => {
      if (state.activeSql) runQuery(0);
    });
    $('btn-page-prev').addEventListener('click', () => runQuery(Math.max(0, state.pageOffset - state.pageSize)));
    $('btn-page-next').addEventListener('click', () => runQuery(state.pageOffset + state.pageSize));
    $('grid-scroll').addEventListener('scroll', renderVirtualSlice);

    $('btn-run-profile').addEventListener('click', runProfiler);

    ['chart-type', 'chart-x', 'chart-y', 'chart-agg'].forEach((id) => {
      $(id).addEventListener('change', renderChart);
    });
    $('btn-export-png').addEventListener('click', () => {
      $('chart-canvas').toBlob((blob) => {
        if (blob) downloadBlob(blob, 'sql-chart.png', 'image/png');
      }, 'image/png');
    });
    $('btn-export-svg').addEventListener('click', () => {
      const svg = ChartCanvas.renderChartSvg(buildChartSpec());
      downloadBlob(svg, 'sql-chart.svg', 'image/svg+xml;charset=utf-8');
    });

    document.querySelectorAll('[data-export-fmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.exportFmt = btn.dataset.exportFmt;
        document.querySelectorAll('[data-export-fmt]').forEach((b) => b.classList.toggle('active', b === btn));
        renderExportPreview();
      });
    });
    $('chk-neutralize-formulas').addEventListener('change', renderExportPreview);
    $('btn-copy-export').addEventListener('click', async () => {
      const txt = buildExportText();
      if (!txt) return;
      try {
        await navigator.clipboard.writeText(txt);
        showAlert('Copied export to clipboard.', false);
      } catch (_e) {
        showAlert('Clipboard copy unavailable; use Download.', true);
      }
    });
    $('btn-download-export').addEventListener('click', () => {
      const txt = buildExportText();
      if (!txt) return;
      const extMap = { csv: 'csv', tsv: 'tsv', json: 'json', jsonl: 'jsonl', markdown: 'md', sql: 'sql' };
      const ext = extMap[state.exportFmt] || 'txt';
      downloadBlob(txt, 'query-result.' + ext, 'text/plain;charset=utf-8');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
