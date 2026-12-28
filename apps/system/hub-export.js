/* ==========================================================================
   apps/system/hub-export.js
   Clipboard, CSV/Markdown sanitization, file download, and SQLite v3 catalog
   export helpers extracted from apps/apps.js.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCHubExport = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function flashCopyButton(btn, success) {
    if (!btn) return;
    if (!btn.dataset.defaultTitle) {
      btn.dataset.defaultTitle = btn.getAttribute('title') || '';
    }
    if (!btn.dataset.defaultLabel) {
      btn.dataset.defaultLabel = btn.getAttribute('aria-label') || '';
    }
    if (btn._copyTimer) {
      clearTimeout(btn._copyTimer);
    }
    if (success) {
      btn.classList.add('is-copied');
      btn.setAttribute('title', 'Copied!');
      btn.setAttribute('aria-label', 'Copied!');
    }
    btn._copyTimer = setTimeout(function () {
      btn.classList.remove('is-copied');
      btn.setAttribute('title', btn.dataset.defaultTitle);
      btn.setAttribute('aria-label', btn.dataset.defaultLabel);
      btn._copyTimer = null;
    }, 1500);
  }

  function copyTextToClipboard(text, btn, onDone) {
    const fallbackCopy = function () {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (_err) {
        ok = false;
      }
      document.body.removeChild(ta);
      return ok;
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        flashCopyButton(btn, true);
        if (onDone) onDone(true);
      }).catch(function () {
        const ok = fallbackCopy();
        flashCopyButton(btn, ok);
        if (onDone) onDone(ok);
      });
    } else {
      const ok = fallbackCopy();
      flashCopyButton(btn, ok);
      if (onDone) onDone(ok);
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  function sanitizeCsvCell(val) {
    const str = val != null ? String(val) : '';
    return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
  }

  function escapeMdCell(val) {
    return (val != null ? String(val) : '')
      .replace(/\r?\n/g, ' ')
      .replace(/\|/g, '\\|');
  }

  function encodeSqliteVarint(value) {
    const bytes = [];
    let v = Math.floor(Number(value));
    if (v < 0 || !isFinite(v)) v = 0;
    bytes.unshift(v & 0x7f);
    v = Math.floor(v / 128);
    while (v > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    return bytes;
  }

  function encodeSqliteRecord(values, textEncoder) {
    const serialTypes = [];
    const bodyParts = [];
    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      if (val === null || val === undefined) {
        serialTypes.push(encodeSqliteVarint(0));
      } else if (typeof val === 'number' && isFinite(val) && Math.floor(val) === val) {
        const n = val;
        if (n >= -128 && n <= 127) {
          serialTypes.push(encodeSqliteVarint(1));
          bodyParts.push(new Uint8Array([n & 0xff]));
        } else if (n >= -32768 && n <= 32767) {
          serialTypes.push(encodeSqliteVarint(2));
          const b = new Uint8Array(2);
          new DataView(b.buffer).setInt16(0, n, false);
          bodyParts.push(b);
        } else if (n >= -2147483648 && n <= 2147483647) {
          serialTypes.push(encodeSqliteVarint(4));
          const b = new Uint8Array(4);
          new DataView(b.buffer).setInt32(0, n, false);
          bodyParts.push(b);
        } else {
          const encoded = textEncoder.encode(String(n));
          serialTypes.push(encodeSqliteVarint(encoded.length * 2 + 13));
          bodyParts.push(encoded);
        }
      } else {
        const encoded = textEncoder.encode(String(val));
        serialTypes.push(encodeSqliteVarint(encoded.length * 2 + 13));
        bodyParts.push(encoded);
      }
    }

    let typesLen = 0;
    for (let i = 0; i < serialTypes.length; i++) typesLen += serialTypes[i].length;
    let headerSize = typesLen + 1;
    let headerSizeVarint = encodeSqliteVarint(headerSize);
    while (typesLen + headerSizeVarint.length !== headerSize) {
      headerSize = typesLen + headerSizeVarint.length;
      headerSizeVarint = encodeSqliteVarint(headerSize);
    }

    let bodyLen = 0;
    for (let i = 0; i < bodyParts.length; i++) bodyLen += bodyParts[i].length;
    const record = new Uint8Array(headerSize + bodyLen);
    let offset = 0;
    record.set(headerSizeVarint, offset);
    offset += headerSizeVarint.length;
    for (let i = 0; i < serialTypes.length; i++) {
      record.set(serialTypes[i], offset);
      offset += serialTypes[i].length;
    }
    for (let i = 0; i < bodyParts.length; i++) {
      record.set(bodyParts[i], offset);
      offset += bodyParts[i].length;
    }
    return record;
  }

  function buildSqliteCatalogDb(apps) {
    const PAGE_SIZE = 4096;
    const textEncoder = new TextEncoder();
    const pages = [];
    const allocPage = function () {
      const p = new Uint8Array(PAGE_SIZE);
      pages.push(p);
      return pages.length;
    };

    const page1No = allocPage();
    void page1No;

    const createSql =
      'CREATE TABLE applications (' +
      'slug TEXT, title TEXT, entry TEXT, entryBytes INTEGER, ' +
      'latencyMs INTEGER, httpStatus INTEGER, cspNote TEXT, source TEXT, description TEXT' +
      ')';

    const maxLocalLeaf = PAGE_SIZE - 35;
    const minLocalLeaf = Math.floor(((PAGE_SIZE - 12) * 32) / 255) - 23;

    const writeOverflow = function (bytes) {
      const chunkSize = PAGE_SIZE - 4;
      let nextPage = 0;
      for (let start = Math.floor((bytes.length - 1) / chunkSize) * chunkSize; start >= 0; start -= chunkSize) {
        const pageNo = allocPage();
        const page = pages[pageNo - 1];
        new DataView(page.buffer).setUint32(0, nextPage, false);
        page.set(bytes.subarray(start, Math.min(start + chunkSize, bytes.length)), 4);
        nextPage = pageNo;
      }
      return nextPage;
    };

    const makeLeafCell = function (rowid, payload) {
      const pLenVar = encodeSqliteVarint(payload.length);
      const rowidVar = encodeSqliteVarint(rowid);
      let localPayload = payload;
      let overflowPtr = null;
      if (payload.length > maxLocalLeaf) {
        const k = minLocalLeaf + ((payload.length - minLocalLeaf) % (PAGE_SIZE - 4));
        const localLen = k <= maxLocalLeaf ? k : minLocalLeaf;
        localPayload = payload.subarray(0, localLen);
        const overflowNo = writeOverflow(payload.subarray(localLen));
        overflowPtr = new Uint8Array(4);
        new DataView(overflowPtr.buffer).setUint32(0, overflowNo, false);
      }
      const total = pLenVar.length + rowidVar.length + localPayload.length + (overflowPtr ? 4 : 0);
      const cell = new Uint8Array(total);
      let off = 0;
      cell.set(pLenVar, off); off += pLenVar.length;
      cell.set(rowidVar, off); off += rowidVar.length;
      cell.set(localPayload, off); off += localPayload.length;
      if (overflowPtr) cell.set(overflowPtr, off);
      return cell;
    };

    const buildLeafPages = function (cellsWithRowid, existingPageNo) {
      const result = [];
      let currentCells = [];
      let contentUsed = 0;
      const headerOffset = 0;

      const flush = function (pageNo) {
        const pNo = pageNo || allocPage();
        const page = pages[pNo - 1];
        const dv = new DataView(page.buffer);
        let cellTop = PAGE_SIZE;
        page[headerOffset] = 0x0d;
        dv.setUint16(headerOffset + 1, 0, false);
        dv.setUint16(headerOffset + 3, currentCells.length, false);
        let maxRowid = 0;
        for (let i = 0; i < currentCells.length; i++) {
          const item = currentCells[i];
          cellTop -= item.cell.length;
          page.set(item.cell, cellTop);
          dv.setUint16(headerOffset + 8 + i * 2, cellTop, false);
          if (item.rowid > maxRowid) maxRowid = item.rowid;
        }
        dv.setUint16(headerOffset + 5, currentCells.length ? cellTop : PAGE_SIZE, false);
        page[headerOffset + 7] = 0;
        result.push({ pageNo: pNo, maxRowid: maxRowid });
        currentCells = [];
        contentUsed = 0;
      };

      for (let i = 0; i < cellsWithRowid.length; i++) {
        const item = cellsWithRowid[i];
        const needed = 8 + (currentCells.length + 1) * 2 + contentUsed + item.cell.length;
        if (currentCells.length > 0 && needed > PAGE_SIZE) {
          flush(result.length === 0 ? existingPageNo : 0);
        }
        currentCells.push(item);
        contentUsed += item.cell.length;
      }
      flush(result.length === 0 ? existingPageNo : 0);
      return result;
    };

    const appCells = apps.map(function (app, idx) {
      const rowid = idx + 1;
      const values = [
        app.slug != null ? String(app.slug) : null,
        app.title != null ? String(app.title) : null,
        app.entry != null ? String(app.entry) : null,
        typeof app.entryBytes === 'number' && isFinite(app.entryBytes) ? Math.round(app.entryBytes) : null,
        typeof app.latencyMs === 'number' && isFinite(app.latencyMs) ? Math.round(app.latencyMs) : null,
        typeof app.httpStatus === 'number' && isFinite(app.httpStatus) ? Math.round(app.httpStatus) : null,
        app.cspNote != null ? String(app.cspNote) : null,
        app.source != null ? String(app.source) : null,
        app.description != null ? String(app.description) : null
      ];
      return { rowid: rowid, cell: makeLeafCell(rowid, encodeSqliteRecord(values, textEncoder)) };
    });

    const leafPages = buildLeafPages(appCells, 0);
    let tableRootPageNo = leafPages[0].pageNo;

    let level = leafPages;
    while (level.length > 1) {
      const nextLevel = [];
      let idx = 0;
      while (idx < level.length) {
        const pNo = allocPage();
        const page = pages[pNo - 1];
        const dv = new DataView(page.buffer);
        const cells = [];
        let contentUsed = 0;
        while (idx < level.length - 1) {
          const child = level[idx];
          const keyVar = encodeSqliteVarint(child.maxRowid);
          const cellLen = 4 + keyVar.length;
          if (12 + (cells.length + 1) * 2 + contentUsed + cellLen > PAGE_SIZE) {
            break;
          }
          const cell = new Uint8Array(cellLen);
          new DataView(cell.buffer).setUint32(0, child.pageNo, false);
          cell.set(keyVar, 4);
          cells.push({ cell: cell, maxRowid: child.maxRowid });
          contentUsed += cellLen;
          idx++;
        }
        const rightChild = level[idx];
        idx++;
        page[0] = 0x05;
        dv.setUint16(1, 0, false);
        dv.setUint16(3, cells.length, false);
        let cellTop = PAGE_SIZE;
        for (let i = 0; i < cells.length; i++) {
          cellTop -= cells[i].cell.length;
          page.set(cells[i].cell, cellTop);
          dv.setUint16(12 + i * 2, cellTop, false);
        }
        dv.setUint16(5, cells.length ? cellTop : PAGE_SIZE, false);
        page[7] = 0;
        dv.setUint32(8, rightChild.pageNo, false);
        nextLevel.push({ pageNo: pNo, maxRowid: rightChild.maxRowid });
      }
      level = nextLevel;
    }
    tableRootPageNo = level[0].pageNo;

    const masterRecord = encodeSqliteRecord(
      ['table', 'applications', 'applications', tableRootPageNo, createSql],
      textEncoder
    );
    const masterCell = makeLeafCell(1, masterRecord);
    const p1 = pages[0];
    const p1View = new DataView(p1.buffer);
    const magic = textEncoder.encode('SQLite format 3\0');
    p1.set(magic, 0);
    p1View.setUint16(16, PAGE_SIZE, false);
    p1[18] = 1;
    p1[19] = 1;
    p1[20] = 0;
    p1[21] = 64;
    p1[22] = 32;
    p1[23] = 32;
    p1View.setUint32(24, 1, false);
    p1View.setUint32(28, pages.length, false);
    p1View.setUint32(32, 0, false);
    p1View.setUint32(36, 0, false);
    p1View.setUint32(40, 1, false);
    p1View.setUint32(44, 4, false);
    p1View.setUint32(48, 0, false);
    p1View.setUint32(52, 0, false);
    p1View.setUint32(56, 1, false);
    p1View.setUint32(60, 0, false);
    p1View.setUint32(64, 0, false);
    p1View.setUint32(68, 0, false);
    p1View.setUint32(92, 1, false);
    p1View.setUint32(96, 3045000, false);

    const masterHdr = 100;
    const masterCellTop = PAGE_SIZE - masterCell.length;
    p1[masterHdr] = 0x0d;
    p1View.setUint16(masterHdr + 1, 0, false);
    p1View.setUint16(masterHdr + 3, 1, false);
    p1View.setUint16(masterHdr + 5, masterCellTop, false);
    p1[masterHdr + 7] = 0;
    p1View.setUint16(masterHdr + 8, masterCellTop, false);
    p1.set(masterCell, masterCellTop);

    const out = new Uint8Array(pages.length * PAGE_SIZE);
    for (let i = 0; i < pages.length; i++) {
      out.set(pages[i], i * PAGE_SIZE);
    }
    return out;
  }

  return {
    flashCopyButton,
    copyTextToClipboard,
    downloadFile,
    sanitizeCsvCell,
    escapeMdCell,
    encodeSqliteVarint,
    encodeSqliteRecord,
    buildSqliteCatalogDb
  };
});
