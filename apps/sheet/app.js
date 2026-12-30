/* ==========================================================================
   apps/sheet/app.js
   Interactive Sheet & Table Graph UI controller.
   Supports drag-to-highlight range selection, keyboard navigation,
   inline editing, bulk fill, live table graph, and Custom NPC syncing.
   Pure DOM creation (zero innerHTML).
   ========================================================================== */
(function () {
  'use strict';

  var Engine = window.RCSheetEngine;
  var CustomNpcs = window.RCRiCustomNpcs;

  var dom = {};
  var state = {
    mode: 'npcs', // 'npcs' | 'blank'
    npcRecords: [],
    columns: [],
    rows: [],
    filteredIndices: [],
    searchQuery: '',
    selStart: null, // { r, c } in filtered view coordinates
    selEnd: null,
    dragging: false,
    editingCell: null // { r, c }
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setStatus(msg, opts) {
    var o = opts || {};
    if (!dom.status) return;
    if (!msg) {
      dom.status.hidden = true;
      dom.status.textContent = '';
      dom.status.classList.remove('is-error', 'is-ok');
      return;
    }
    dom.status.hidden = false;
    dom.status.textContent = String(msg);
    dom.status.classList.toggle('is-error', Boolean(o.error));
    dom.status.classList.toggle('is-ok', Boolean(o.ok));
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function notifyParentNpcChange() {
    try {
      if (window.parent && window.parent !== window && typeof window.parent.dispatchEvent === 'function') {
        window.parent.dispatchEvent(new window.parent.CustomEvent('carnsi:custom-npcs-changed'));
      }
    } catch (_err) {
      // Cross-origin or sandboxed fallback ignored
    }
  }

  function persistNpcChanges() {
    if (state.mode !== 'npcs' || !CustomNpcs) return;
    var updated = Engine.applySheetRowsToNpcs(state.rows, state.npcRecords, CustomNpcs);
    state.npcRecords = updated;
    CustomNpcs.saveCustomNpcs(updated);
    notifyParentNpcChange();
  }

  function getActiveRange() {
    if (!state.selStart) return null;
    var end = state.selEnd || state.selStart;
    return Engine.normalizeRange(state.selStart.r, state.selStart.c, end.r, end.c);
  }

  function getUnderlyingRange(viewRange) {
    if (!viewRange) return null;
    var out = [];
    for (var r = viewRange.rMin; r <= viewRange.rMax; r++) {
      if (r >= 0 && r < state.filteredIndices.length) {
        out.push(state.filteredIndices[r]);
      }
    }
    return out;
  }

  function computeFilteredIndices() {
    var q = state.searchQuery.trim().toLowerCase();
    var out = [];
    for (var r = 0; r < state.rows.length; r++) {
      if (!q) {
        out.push(r);
        continue;
      }
      var row = state.rows[r];
      var hit = false;
      for (var c = 0; c < state.columns.length; c++) {
        var val = row[state.columns[c].key];
        if (val !== null && val !== undefined && String(val).toLowerCase().indexOf(q) !== -1) {
          hit = true;
          break;
        }
      }
      if (hit) out.push(r);
    }
    state.filteredIndices = out;
  }

  function loadMode(nextMode) {
    state.mode = nextMode === 'blank' ? 'blank' : 'npcs';
    state.editingCell = null;
    state.selStart = null;
    state.selEnd = null;
    state.searchQuery = '';
    if (dom.search) dom.search.value = '';

    dom.tabNpcs.classList.toggle('is-active', state.mode === 'npcs');
    dom.tabNpcs.setAttribute('aria-selected', state.mode === 'npcs' ? 'true' : 'false');
    dom.tabBlank.classList.toggle('is-active', state.mode === 'blank');
    dom.tabBlank.setAttribute('aria-selected', state.mode === 'blank' ? 'true' : 'false');

    var isNpc = state.mode === 'npcs';
    dom.addRowBtn.hidden = isNpc;
    dom.exportNpcsBtn.hidden = !isNpc;

    if (isNpc) {
      state.npcRecords = CustomNpcs ? CustomNpcs.loadCustomNpcs() : [];
      state.columns = Engine.buildNpcColumns(CustomNpcs);
      state.rows = Engine.npcsToSheetRows(state.npcRecords, CustomNpcs);
    } else {
      var blank = Engine.createBlankSheet(20, 8);
      state.columns = blank.columns;
      state.rows = blank.rows;
    }

    computeFilteredIndices();
    if (state.filteredIndices.length > 0 && state.columns.length > 0) {
      state.selStart = { r: 0, c: 0 };
      state.selEnd = { r: 0, c: 0 };
    }
    renderAll();
    setStatus(
      isNpc
        ? ('Loaded ' + state.rows.length + ' custom NPC(s). Drag cells to highlight and bulk edit.')
        : 'Blank Sheet ready. Highlight cells and use Fill Selected or type directly.',
      { ok: true }
    );
  }

  function updateSelectionInfo() {
    var range = getActiveRange();
    if (!range) {
      dom.selectionInfo.textContent = '0 cells';
      return;
    }
    var rCount = Math.max(0, range.rMax - range.rMin + 1);
    var cCount = Math.max(0, range.cMax - range.cMin + 1);
    var cells = rCount * cCount;
    var c1 = Engine.colIndexToLetter(range.cMin);
    var c2 = Engine.colIndexToLetter(range.cMax);
    var label = (range.rMin === range.rMax && range.cMin === range.cMax)
      ? (c1 + (range.rMin + 1))
      : (c1 + (range.rMin + 1) + ':' + c2 + (range.rMax + 1));
    dom.selectionInfo.textContent = label + ' (' + cells + (cells === 1 ? ' cell)' : ' cells)');
  }

  function renderGraph() {
    dom.graphBars.textContent = '';
    var visibleRows = state.filteredIndices.map(function (idx) { return state.rows[idx]; });
    var series = Engine.computeGraphSeries(visibleRows, state.columns);
    dom.graphMeta.textContent = state.mode === 'npcs'
      ? (visibleRows.length + ' NPC(s) · true counts')
      : (visibleRows.length + ' rows · column sums/counts');

    series.forEach(function (item) {
      var wrap = el('div', 'sh-graph-item');
      var lblRow = el('div', 'sh-graph-label-row');
      lblRow.appendChild(el('span', '', item.label));
      var valText = item.mode === 'boolean'
        ? (item.value + '/' + item.total)
        : String(item.value);
      lblRow.appendChild(el('span', '', valText));
      var track = el('div', 'sh-graph-track');
      var fill = el('div', 'sh-graph-fill');
      fill.style.width = Math.max(0, Math.min(100, item.pct)) + '%';
      track.appendChild(fill);
      wrap.appendChild(lblRow);
      wrap.appendChild(track);
      dom.graphBars.appendChild(wrap);
    });
  }

  function applySelectionClasses() {
    var range = getActiveRange();
    var cells = dom.tbody.querySelectorAll('td.sh-cell');
    for (var i = 0; i < cells.length; i++) {
      var td = cells[i];
      var r = Number(td.getAttribute('data-r'));
      var c = Number(td.getAttribute('data-c'));
      var selected = Engine.isCellInRange(r, c, range);
      var anchor = Boolean(state.selStart && state.selStart.r === r && state.selStart.c === c);
      td.classList.toggle('is-selected', selected);
      td.classList.toggle('is-anchor', anchor);
    }
    updateSelectionInfo();
  }

  function commitInlineEdit(rowIdx, colKey, newValue) {
    var row = state.rows[rowIdx];
    if (!row) return;
    row[colKey] = String(newValue);
    state.editingCell = null;
    if (state.mode === 'npcs') persistNpcChanges();
    renderAll();
  }

  function closeContextMenu() {
    if (!dom.contextMenu) return;
    dom.contextMenu.hidden = true;
    dom.contextMenu.textContent = '';
  }

  function openContextMenu(clientX, clientY, items) {
    if (!dom.contextMenu || !items || !items.length) return;
    dom.contextMenu.textContent = '';
    items.forEach(function (item) {
      var btn = el('button', 'sh-context-item', item.label);
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      if (item.disabled) btn.disabled = true;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        closeContextMenu();
        if (!item.disabled && typeof item.action === 'function') {
          item.action();
        }
      });
      dom.contextMenu.appendChild(btn);
    });
    dom.contextMenu.hidden = false;
    var rect = dom.contextMenu.getBoundingClientRect();
    var x = Math.min(clientX, Math.max(8, window.innerWidth - rect.width - 8));
    var y = Math.min(clientY, Math.max(8, window.innerHeight - rect.height - 8));
    dom.contextMenu.style.left = x + 'px';
    dom.contextMenu.style.top = y + 'px';
  }

  function renderTable() {
    closeContextMenu();
    dom.thead.textContent = '';
    dom.tbody.textContent = '';

    var htr = document.createElement('tr');
    var corner = el('th', 'sh-corner-cell', '#');
    htr.appendChild(corner);
    state.columns.forEach(function (col, cIdx) {
      var th = el('th', '', col.label);
      th.title = (col.fullLabel || col.label) + ' (click to select column, right-click for options)';
      th.addEventListener('click', function () {
        if (!state.filteredIndices.length) return;
        state.selStart = { r: 0, c: cIdx };
        state.selEnd = { r: state.filteredIndices.length - 1, c: cIdx };
        applySelectionClasses();
      });
      th.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        var range = getActiveRange();
        var colIndices = [];
        if (range && cIdx >= range.cMin && cIdx <= range.cMax) {
          for (var ci = range.cMin; ci <= range.cMax; ci++) colIndices.push(ci);
        } else {
          if (state.filteredIndices.length) {
            state.selStart = { r: 0, c: cIdx };
            state.selEnd = { r: state.filteredIndices.length - 1, c: cIdx };
            applySelectionClasses();
          }
          colIndices.push(cIdx);
        }
        var label = colIndices.length > 1 ? ('Delete ' + colIndices.length + ' columns') : 'Delete column';
        var canDelete = state.columns.length - colIndices.length >= 1;
        openContextMenu(ev.clientX, ev.clientY, [
          {
            label: label,
            disabled: !canDelete,
            action: function () { deleteColumnIndices(colIndices); }
          }
        ]);
      });
      htr.appendChild(th);
    });
    dom.thead.appendChild(htr);

    if (state.filteredIndices.length === 0) {
      dom.empty.hidden = false;
      updateSelectionInfo();
      return;
    }
    dom.empty.hidden = true;

    var range = getActiveRange();

    state.filteredIndices.forEach(function (actualIdx, viewR) {
      var row = state.rows[actualIdx];
      var tr = document.createElement('tr');

      var rh = el('td', 'sh-row-hdr', String(viewR + 1));
      rh.title = 'Click to select row ' + (viewR + 1) + ', right-click for options';
      rh.addEventListener('click', function (ev) {
        if (ev.shiftKey && state.selStart) {
          state.selEnd = { r: viewR, c: state.columns.length - 1 };
        } else {
          state.selStart = { r: viewR, c: 0 };
          state.selEnd = { r: viewR, c: state.columns.length - 1 };
        }
        applySelectionClasses();
      });
      rh.addEventListener('contextmenu', function (ev) {
        ev.preventDefault();
        var active = getActiveRange();
        var targetActualIndices = [];
        if (active && viewR >= active.rMin && viewR <= active.rMax) {
          targetActualIndices = getUnderlyingRange(active);
        } else {
          state.selStart = { r: viewR, c: 0 };
          state.selEnd = { r: viewR, c: state.columns.length - 1 };
          applySelectionClasses();
          targetActualIndices = [actualIdx];
        }
        var label = targetActualIndices.length > 1 ? ('Delete ' + targetActualIndices.length + ' rows') : 'Delete row';
        openContextMenu(ev.clientX, ev.clientY, [
          {
            label: label,
            action: function () { deleteRowIndices(targetActualIndices); }
          }
        ]);
      });
      tr.appendChild(rh);

      state.columns.forEach(function (col, cIdx) {
        var classes = ['sh-cell'];
        if (col.readonly) classes.push('is-readonly');
        if (col.type === 'boolean') classes.push('is-bool');
        if (Engine.isCellInRange(viewR, cIdx, range)) classes.push('is-selected');
        if (state.selStart && state.selStart.r === viewR && state.selStart.c === cIdx) {
          classes.push('is-anchor');
        }

        var td = el('td', classes.join(' '));
        td.setAttribute('data-r', String(viewR));
        td.setAttribute('data-c', String(cIdx));

        var isEditing = Boolean(
          state.editingCell &&
          state.editingCell.r === viewR &&
          state.editingCell.c === cIdx &&
          !col.readonly &&
          col.type !== 'boolean'
        );

        if (isEditing) {
          var inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'sh-inline-editor';
          inp.value = row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : '';
          inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              commitInlineEdit(actualIdx, col.key, inp.value);
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              state.editingCell = null;
              renderTable();
            }
          });
          inp.addEventListener('blur', function () {
            if (state.editingCell && state.editingCell.r === viewR && state.editingCell.c === cIdx) {
              commitInlineEdit(actualIdx, col.key, inp.value);
            }
          });
          td.appendChild(inp);
          window.setTimeout(function () { inp.focus(); inp.select(); }, 0);
        } else if (col.type === 'boolean') {
          var rawBool = row[col.key];
          if (rawBool !== '' && rawBool !== null && rawBool !== undefined) {
            var val = Boolean(rawBool);
            var badge = el('span', 'sh-bool-badge ' + (val ? 'is-true' : 'is-false'), val ? 'true' : 'false');
            td.appendChild(badge);
          }
          td.addEventListener('dblclick', function (ev) {
            ev.preventDefault();
            if (col.readonly) return;
            row[col.key] = !Boolean(row[col.key]);
            if (state.mode === 'npcs') persistNpcChanges();
            renderAll();
          });
        } else {
          td.textContent = row[col.key] !== undefined && row[col.key] !== null ? String(row[col.key]) : '';
          if (!col.readonly) {
            td.addEventListener('dblclick', function (ev) {
              ev.preventDefault();
              state.selStart = { r: viewR, c: cIdx };
              state.selEnd = { r: viewR, c: cIdx };
              state.editingCell = { r: viewR, c: cIdx };
              renderTable();
            });
          }
        }

        td.addEventListener('pointerdown', function (ev) {
          if (ev.button !== 0 || isEditing) return;
          closeContextMenu();
          if (ev.shiftKey && state.selStart) {
            state.selEnd = { r: viewR, c: cIdx };
          } else {
            state.selStart = { r: viewR, c: cIdx };
            state.selEnd = { r: viewR, c: cIdx };
            state.dragging = true;
          }
          applySelectionClasses();
        });

        td.addEventListener('pointerenter', function () {
          if (!state.dragging) return;
          state.selEnd = { r: viewR, c: cIdx };
          applySelectionClasses();
        });

        td.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          var active = getActiveRange();
          var rowIndices = [];
          var colIndices = [];
          if (active && Engine.isCellInRange(viewR, cIdx, active)) {
            rowIndices = getUnderlyingRange(active);
            for (var ci = active.cMin; ci <= active.cMax; ci++) colIndices.push(ci);
          } else {
            state.selStart = { r: viewR, c: cIdx };
            state.selEnd = { r: viewR, c: cIdx };
            applySelectionClasses();
            rowIndices = [actualIdx];
            colIndices = [cIdx];
          }
          var rowLabel = rowIndices.length > 1 ? ('Delete ' + rowIndices.length + ' rows') : 'Delete row';
          var colLabel = colIndices.length > 1 ? ('Delete ' + colIndices.length + ' columns') : 'Delete column';
          var canDeleteCol = state.columns.length - colIndices.length >= 1;
          openContextMenu(ev.clientX, ev.clientY, [
            {
              label: rowLabel,
              action: function () { deleteRowIndices(rowIndices); }
            },
            {
              label: colLabel,
              disabled: !canDeleteCol,
              action: function () { deleteColumnIndices(colIndices); }
            }
          ]);
        });

        tr.appendChild(td);
      });

      dom.tbody.appendChild(tr);
    });

    updateSelectionInfo();
  }

  function renderAll() {
    renderTable();
    renderGraph();
  }

  function applyBulkFill(rawValue) {
    var viewRange = getActiveRange();
    if (!viewRange) {
      setStatus('Select one or more cells first.', { error: true });
      return;
    }
    var actualIndices = getUnderlyingRange(viewRange);
    var tempRows = actualIndices.map(function (i) { return state.rows[i]; });
    var res = Engine.fillRange(tempRows, {
      rMin: 0,
      rMax: tempRows.length - 1,
      cMin: viewRange.cMin,
      cMax: viewRange.cMax
    }, rawValue, state.columns);
    if (state.mode === 'npcs' && res.changedCount > 0) {
      persistNpcChanges();
    }
    renderAll();
    setStatus('Filled ' + res.changedCount + ' cell(s).', { ok: true });
  }

  function applyBulkToggle() {
    var viewRange = getActiveRange();
    if (!viewRange) {
      setStatus('Select boolean cells to toggle.', { error: true });
      return;
    }
    var actualIndices = getUnderlyingRange(viewRange);
    var tempRows = actualIndices.map(function (i) { return state.rows[i]; });
    var res = Engine.toggleBooleanRange(tempRows, {
      rMin: 0,
      rMax: tempRows.length - 1,
      cMin: viewRange.cMin,
      cMax: viewRange.cMax
    }, state.columns);
    if (state.mode === 'npcs' && res.changedCount > 0) {
      persistNpcChanges();
    }
    renderAll();
    setStatus('Toggled ' + res.changedCount + ' boolean cell(s).', { ok: true });
  }

  function deleteRowIndices(actualIndices) {
    var actualSet = new Set(Array.isArray(actualIndices) ? actualIndices : [actualIndices]);
    if (!actualSet.size) return;

    state.rows = state.rows.filter(function (_r, idx) { return !actualSet.has(idx); });
    if (state.mode === 'npcs') {
      persistNpcChanges();
    }
    state.editingCell = null;
    state.selStart = null;
    state.selEnd = null;
    computeFilteredIndices();
    renderAll();
    setStatus(
      state.mode === 'npcs'
        ? ('Removed ' + actualSet.size + ' custom NPC(s).')
        : ('Deleted ' + actualSet.size + ' row(s).'),
      { ok: true }
    );
  }

  function deleteColumnIndices(colIndices) {
    var res = Engine.deleteColumnsAt(state.columns, state.rows, colIndices, {
      stripRowKeys: state.mode === 'blank'
    });
    if (!res.deletedCount) {
      setStatus('Cannot delete the last remaining column.', { error: true });
      return;
    }
    state.columns = res.columns;
    state.editingCell = null;
    state.selStart = null;
    state.selEnd = null;
    computeFilteredIndices();
    renderAll();
    setStatus('Deleted ' + res.deletedCount + ' column(s).', { ok: true });
  }

  function handleClearSelectedCells() {
    var viewRange = getActiveRange();
    if (!viewRange) return;
    var actualIndices = getUnderlyingRange(viewRange);
    var tempRows = actualIndices.map(function (i) { return state.rows[i]; });
    var res = Engine.clearRange(tempRows, {
      rMin: 0,
      rMax: tempRows.length - 1,
      cMin: viewRange.cMin,
      cMax: viewRange.cMax
    }, state.columns);

    if (state.mode === 'npcs') {
      var blankActual = new Set();
      actualIndices.forEach(function (actualIdx) {
        if (Engine.isRowBlank(state.rows[actualIdx], state.columns, { editableOnly: true })) {
          blankActual.add(actualIdx);
        }
      });
      if (blankActual.size > 0) {
        state.rows = state.rows.filter(function (_r, idx) { return !blankActual.has(idx); });
        state.selStart = null;
        state.selEnd = null;
        computeFilteredIndices();
      }
      if (res.changedCount > 0 || blankActual.size > 0) {
        persistNpcChanges();
      }
      renderAll();
      if (blankActual.size > 0) {
        setStatus(
          'Cleared ' + res.changedCount + ' cell(s) and deleted ' + blankActual.size + ' blank row(s).',
          { ok: true }
        );
      } else {
        setStatus('Cleared ' + res.changedCount + ' cell(s).', { ok: true });
      }
    } else {
      renderAll();
      setStatus('Cleared ' + res.changedCount + ' cell(s).', { ok: true });
    }
  }

  function handleDeleteSelectedRows() {
    var viewRange = getActiveRange();
    if (!viewRange) {
      setStatus('Select rows to delete.', { error: true });
      return;
    }
    deleteRowIndices(getUnderlyingRange(viewRange));
  }

  function wireEvents() {
    window.addEventListener('pointerup', function () {
      state.dragging = false;
    });

    document.addEventListener('pointerdown', function (ev) {
      if (dom.contextMenu && !dom.contextMenu.hidden && !dom.contextMenu.contains(ev.target)) {
        closeContextMenu();
      }
    });

    window.addEventListener('resize', closeContextMenu);
    window.addEventListener('scroll', closeContextMenu, true);

    dom.tabNpcs.addEventListener('click', function () { loadMode('npcs'); });
    dom.tabBlank.addEventListener('click', function () { loadMode('blank'); });

    dom.search.addEventListener('input', function () {
      state.searchQuery = dom.search.value || '';
      state.selStart = null;
      state.selEnd = null;
      computeFilteredIndices();
      renderAll();
    });

    dom.fillBtn.addEventListener('click', function () {
      applyBulkFill(dom.fillInput.value);
    });
    dom.fillInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        applyBulkFill(dom.fillInput.value);
      }
    });

    dom.setTrueBtn.addEventListener('click', function () { applyBulkFill('true'); });
    dom.setFalseBtn.addEventListener('click', function () { applyBulkFill('false'); });
    dom.toggleBtn.addEventListener('click', applyBulkToggle);

    dom.addRowBtn.addEventListener('click', function () {
      var row = {};
      state.columns.forEach(function (c) { row[c.key] = ''; });
      state.rows.push(row);
      computeFilteredIndices();
      renderAll();
    });

    dom.exportCsvBtn.addEventListener('click', function () {
      var csv = Engine.rowsToCsv(state.rows, state.columns);
      downloadFile(state.mode === 'npcs' ? 'custom-npcs-sheet.csv' : 'sheet.csv', csv, 'text/csv');
      setStatus('Exported CSV.', { ok: true });
    });

    dom.exportNpcsBtn.addEventListener('click', function () {
      if (state.mode !== 'npcs' || !CustomNpcs) return;
      var range = getActiveRange();
      var indices = range ? getUnderlyingRange(range) : state.filteredIndices;
      var selectedIds = new Set(indices.map(function (i) { return state.rows[i] && state.rows[i].id; }).filter(Boolean));
      var subset = state.npcRecords.filter(function (n) { return selectedIds.has(n.id); });
      if (!subset.length) {
        setStatus('No custom NPCs selected to export.', { error: true });
        return;
      }
      if (subset.length === 1) {
        downloadFile(subset[0].id + '.npc.json', CustomNpcs.serializeNpcJson(subset[0]), 'application/json');
      } else {
        downloadFile('carnsi-custom-npcs.json', CustomNpcs.serializeNpcBundleJson(subset), 'application/json');
      }
      setStatus('Exported ' + subset.length + ' custom NPC(s) as JSON.', { ok: true });
    });

    if (dom.openStudioBtn) {
      dom.openStudioBtn.addEventListener('click', function () {
        var range = getActiveRange();
        var indices = range ? getUnderlyingRange(range) : [];
        var selectedRow = (indices.length > 0 && state.rows[indices[0]]) ? state.rows[indices[0]] : null;
        var npcId = (state.mode === 'npcs' && selectedRow && selectedRow.id) ? String(selectedRow.id) : '';
        var targetOrigin = (window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
        if (window.parent && window.parent !== window) {
          try {
            window.parent.postMessage({ type: 'carnsi:npc-studio-open-request', npcId: npcId }, targetOrigin);
            return;
          } catch (_e) { /* fall through */ }
        }
        window.location.href = '../npc-studio/index.html' + (npcId ? ('?npc=' + encodeURIComponent(npcId)) : '');
      });
    }

    dom.deleteRowsBtn.addEventListener('click', handleDeleteSelectedRows);

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && dom.contextMenu && !dom.contextMenu.hidden) {
        ev.preventDefault();
        closeContextMenu();
        return;
      }
      if (state.editingCell) return;
      var tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (!state.selStart || !state.filteredIndices.length) return;

      if (ev.key === 'Delete') {
        ev.preventDefault();
        handleClearSelectedCells();
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && String(ev.key || '').toLowerCase() === 'a') {
        ev.preventDefault();
        if (state.mode === 'blank') {
          if (state.filteredIndices.length && state.columns.length) {
            state.selStart = { r: 0, c: 0 };
            state.selEnd = { r: state.filteredIndices.length - 1, c: state.columns.length - 1 };
            applySelectionClasses();
          }
          return;
        }
        var visibleRows = state.filteredIndices.map(function (idx) { return state.rows[idx]; });
        var dataRange = Engine.getDataRange(visibleRows, state.columns);
        if (dataRange) {
          state.selStart = { r: dataRange.rMin, c: dataRange.cMin };
          state.selEnd = { r: dataRange.rMax, c: dataRange.cMax };
          applySelectionClasses();
        }
        return;
      }

      var cur = ev.shiftKey && state.selEnd ? state.selEnd : state.selStart;
      var maxR = state.filteredIndices.length - 1;
      var maxC = state.columns.length - 1;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        var nr = Math.min(maxR, cur.r + 1);
        if (ev.shiftKey) state.selEnd = { r: nr, c: cur.c };
        else { state.selStart = { r: nr, c: cur.c }; state.selEnd = { r: nr, c: cur.c }; }
        applySelectionClasses();
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        var ur = Math.max(0, cur.r - 1);
        if (ev.shiftKey) state.selEnd = { r: ur, c: cur.c };
        else { state.selStart = { r: ur, c: cur.c }; state.selEnd = { r: ur, c: cur.c }; }
        applySelectionClasses();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        var rc = Math.min(maxC, cur.c + 1);
        if (ev.shiftKey) state.selEnd = { r: cur.r, c: rc };
        else { state.selStart = { r: cur.r, c: rc }; state.selEnd = { r: cur.r, c: rc }; }
        applySelectionClasses();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        var lc = Math.max(0, cur.c - 1);
        if (ev.shiftKey) state.selEnd = { r: cur.r, c: lc };
        else { state.selStart = { r: cur.r, c: lc }; state.selEnd = { r: cur.r, c: lc }; }
        applySelectionClasses();
      } else if (ev.key === ' ') {
        ev.preventDefault();
        applyBulkToggle();
      } else if (ev.key === 'Enter') {
        var col = state.columns[state.selStart.c];
        if (col && !col.readonly && col.type !== 'boolean') {
          ev.preventDefault();
          state.editingCell = { r: state.selStart.r, c: state.selStart.c };
          renderTable();
        }
      }
    });

    window.addEventListener('carnsi:custom-npcs-changed', function () {
      if (state.mode === 'npcs' && !state.editingCell) {
        state.npcRecords = CustomNpcs ? CustomNpcs.loadCustomNpcs() : [];
        state.rows = Engine.npcsToSheetRows(state.npcRecords, CustomNpcs);
        computeFilteredIndices();
        renderAll();
      }
    });

    window.addEventListener('message', function (ev) {
      if (ev.source !== window.parent) return;
      var isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
      if (!isOpaque && ev.origin !== window.location.origin) return;
      if (!ev || !ev.data || typeof ev.data !== 'object') return;
      if (ev.data.type === 'carnsi:sheet-set-mode') {
        loadMode(ev.data.mode === 'blank' ? 'blank' : 'npcs');
      }
    });
  }

  function cacheDom() {
    dom.tabNpcs = document.getElementById('sheet-tab-npcs');
    dom.tabBlank = document.getElementById('sheet-tab-blank');
    dom.selectionInfo = document.getElementById('sheet-selection-info');
    dom.search = document.getElementById('sheet-search');
    dom.fillInput = document.getElementById('sheet-fill-input');
    dom.fillBtn = document.getElementById('sheet-fill-btn');
    dom.setTrueBtn = document.getElementById('sheet-set-true-btn');
    dom.setFalseBtn = document.getElementById('sheet-set-false-btn');
    dom.toggleBtn = document.getElementById('sheet-toggle-btn');
    dom.addRowBtn = document.getElementById('sheet-add-row-btn');
    dom.exportCsvBtn = document.getElementById('sheet-export-csv-btn');
    dom.exportNpcsBtn = document.getElementById('sheet-export-npcs-btn');
    dom.openStudioBtn = document.getElementById('sheet-open-studio-btn');
    dom.deleteRowsBtn = document.getElementById('sheet-delete-rows-btn');
    dom.status = document.getElementById('sheet-status');
    dom.graphMeta = document.getElementById('sheet-graph-meta');
    dom.graphBars = document.getElementById('sheet-graph-bars');
    dom.thead = document.getElementById('sheet-thead');
    dom.tbody = document.getElementById('sheet-tbody');
    dom.empty = document.getElementById('sheet-empty');
    dom.contextMenu = document.getElementById('sheet-context-menu');
  }

  function init() {
    cacheDom();
    wireEvents();
    var mode = 'npcs';
    try {
      var params = new URLSearchParams(window.location.search || '');
      if (params.get('mode') === 'blank') mode = 'blank';
    } catch (_err) {
      mode = 'npcs';
    }
    loadMode(mode);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
