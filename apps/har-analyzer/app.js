/* ============================================================
   app.js — HAR Analyzer UI Controller
   100% client-side, strict textContent rendering (no innerHTML for HAR data)
   ============================================================ */
(function () {
  'use strict';

  var HarParse = window.HarParse;
  var HarAnalyze = window.HarAnalyze;
  var HarSanitize = window.HarSanitize;
  var HarExport = window.HarExport;

  var LARGE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
  var MAX_FILE_BYTES = 250 * 1024 * 1024; // 250 MB hard cap
  var ROW_HEIGHT = 36;
  var OVERSCAN = 12;
  var BODY_PREVIEW_LIMIT = 50000;

  var state = {
    fileName: '',
    fileSizeBytes: 0,
    originalRaw: null,
    originalParsed: null,
    originalAnalysis: null,
    viewingSanitized: false,

    // Active dataset (points to original or sanitized copy)
    parsed: null,
    analysis: null,

    // Sanitizer preview result (always computed from originalRaw)
    sanitizeResult: null,

    // UI state
    activeTab: 'overview',
    sortKeys: [{ key: 'index', dir: 'asc' }],
    filters: {
      search: '',
      method: '',
      status: '',
      type: '',
      host: '',
      issuesOnly: false,
      findingId: null,
      findingLabel: '',
      findingIndices: null
    },
    filteredEntries: [],
    selectedEntryIndex: null,
    drawerSubtab: 'headers',

    // Findings tab filters
    findingSeverities: new Set(),
    findingCategories: new Set(),

    // Export format
    exportFormat: 'markdown',
    exportSanitize: true,

    // Virtual scroll rAF handle
    scrollRaf: null
  };

  // ============================================================
  // DOM HELPERS (SAFE — NO innerHTML)
  // ============================================================
  function $(id) {
    return document.getElementById(id);
  }

  function clearEl(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showAlert(message, type) {
    var banner = $('alert-banner');
    var text = $('alert-banner-text');
    banner.className = 'alert-banner' + (type === 'warn' ? ' alert-warn' : type === 'ok' ? ' alert-ok' : '');
    text.textContent = message;
  }

  function hideAlert() {
    $('alert-banner').classList.add('hidden');
  }

  function statusPillClass(statusClass) {
    if (statusClass === '2xx') return 'status-pill status-2xx';
    if (statusClass === '3xx') return 'status-pill status-3xx';
    if (statusClass === '4xx') return 'status-pill status-4xx';
    if (statusClass === '5xx') return 'status-pill status-5xx';
    if (statusClass === 'failed') return 'status-pill status-failed';
    return 'status-pill status-other';
  }

  function severityLabel(sev) {
    if (sev === 'high') return 'HIGH';
    if (sev === 'medium') return 'MEDIUM';
    if (sev === 'low') return 'LOW';
    return 'INFO';
  }

  // ============================================================
  // FILE LOADING
  // ============================================================
  function handleFile(file) {
    if (!file) return;
    hideAlert();

    if (file.size > MAX_FILE_BYTES) {
      showAlert(
        'File too large: ' + file.name + ' is ' + HarParse.formatBytes(file.size) + '. Maximum supported HAR size is ' + HarParse.formatBytes(MAX_FILE_BYTES) + '.',
        'error'
      );
      return;
    }

    if (file.size > LARGE_FILE_BYTES) {
      showAlert(
        'Large file warning: ' + file.name + ' is ' + HarParse.formatBytes(file.size) + '. Parsing may take several seconds and use significant browser memory.',
        'warn'
      );
    }

    var reader = new FileReader();
    reader.onload = function (ev) {
      var text = String(ev.target.result || '');
      var finishLoaded = function (parsed, precomputedAnalysis) {
        loadParsedOriginal(parsed, file.size, precomputedAnalysis);
        try {
          if (window.parent && window.parent !== window) {
            var targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
            window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'har-analyzer', event: 'har-loaded' }, targetOrigin);
          }
        } catch (_err) { /* ignore */ }
      };
      var parseSync = function () {
        try {
          var parsed = HarParse.parseHarText(text, file.name);
          finishLoaded(parsed, null);
        } catch (err) {
          showAlert('Could not parse HAR file: ' + (err && err.message ? err.message : String(err)), 'error');
        }
      };

      if (typeof Worker === 'function' && window.location.protocol !== 'file:') {
        var worker = null;
        try {
          worker = new Worker('worker.js');
          var reqId = Date.now();
          worker.onmessage = function (wEv) {
            var data = wEv && wEv.data;
            if (!data || data.id !== reqId) return;
            worker.terminate();
            if (!data.ok) {
              showAlert('Could not parse HAR file: ' + (data.error || 'Unknown error'), 'error');
              return;
            }
            finishLoaded(data.parsed, data.analysis || null);
          };
          worker.onerror = function () {
            try { worker.terminate(); } catch (_e) { /* ignore */ }
            parseSync();
          };
          worker.postMessage({ type: 'parseAndAnalyze', id: reqId, text: text, fileName: file.name });
          return;
        } catch (_e) {
          if (worker) { try { worker.terminate(); } catch (_t) { /* ignore */ } }
        }
      }
      parseSync();
    };
    reader.onerror = function () {
      showAlert('Failed to read the selected file from disk.', 'error');
    };
    reader.readAsText(file);
  }

  function loadParsedOriginal(parsed, fileSizeBytes, precomputedAnalysis) {
    var analysis = precomputedAnalysis || HarAnalyze.analyzeHar(parsed);
    state.fileName = parsed.fileName;
    state.fileSizeBytes = fileSizeBytes || 0;
    state.originalRaw = parsed.raw;
    state.originalParsed = parsed;
    state.originalAnalysis = analysis;
    state.viewingSanitized = false;
    state.parsed = parsed;
    state.analysis = analysis;
    state.sanitizeResult = null;

    resetViewFilters();
    $('upload-section').classList.add('hidden');
    $('workspace-section').classList.remove('hidden');
    $('file-status-bar').classList.remove('hidden');

    var backLink = document.querySelector('.brand-link');
    if (backLink) {
      backLink.setAttribute('href', window.location.protocol === 'file:' ? './index.html' : './');
      backLink.setAttribute('aria-label', 'Back to HAR Analyzer');
    }

    updateTopbarStatus();
    populateFilterDropdowns();
    refreshAllViews();
    switchTab('overview');
  }

  function switchToSanitizedView() {
    if (!state.sanitizeResult) computeSanitizePreview();
    if (!state.sanitizeResult) return;
    var sanName = HarSanitize.makeSanitizedFileName(state.fileName);
    var parsed = HarParse.parseHarObject(state.sanitizeResult.sanitizedHar, sanName);
    var analysis = HarAnalyze.analyzeHar(parsed);

    state.viewingSanitized = true;
    state.parsed = parsed;
    state.analysis = analysis;
    resetViewFilters();
    updateTopbarStatus();
    populateFilterDropdowns();
    refreshAllViews();
    showAlert('Now inspecting the sanitized copy (' + sanName + '). Original capture remains intact in memory.', 'ok');
    switchTab('overview');
  }

  function switchToOriginalView() {
    if (!state.originalParsed) return;
    state.viewingSanitized = false;
    state.parsed = state.originalParsed;
    state.analysis = state.originalAnalysis;
    resetViewFilters();
    updateTopbarStatus();
    populateFilterDropdowns();
    refreshAllViews();
    hideAlert();
  }

  function updateTopbarStatus() {
    var badge = $('active-mode-badge');
    var btnOrig = $('btn-switch-original');
    var metaText = $('file-meta-text');
    var count = state.parsed ? state.parsed.entries.length : 0;
    var sizeStr = state.fileSizeBytes ? ' · ' + HarParse.formatBytes(state.fileSizeBytes) : '';
    metaText.textContent = (state.parsed ? state.parsed.fileName : '') + ' (' + count.toLocaleString() + ' reqs' + sizeStr + ')';

    if (state.viewingSanitized) {
      badge.classList.remove('hidden');
      btnOrig.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
      btnOrig.classList.add('hidden');
    }
  }

  function resetViewFilters() {
    state.sortKeys = [{ key: 'index', dir: 'asc' }];
    state.filters = {
      search: '',
      method: '',
      status: '',
      type: '',
      host: '',
      issuesOnly: false,
      findingId: null,
      findingLabel: '',
      findingIndices: null
    };
    state.selectedEntryIndex = null;
    state.findingSeverities = new Set();
    state.findingCategories = new Set();
    if (typeof renderFindings === 'function' && state.har) renderFindings();

    $('filter-search').value = '';
    $('filter-method').value = '';
    $('filter-status').value = '';
    $('filter-type').value = '';
    $('filter-host').value = '';
    $('filter-issues-only').checked = false;
    var drawerEl = $('request-drawer');
    var drawerBackdrop = $('request-drawer-backdrop');
    if (drawerEl) {
      drawerEl.classList.add('hidden');
      drawerEl.classList.remove('is-popout');
      drawerEl.removeAttribute('role');
      drawerEl.removeAttribute('aria-modal');
    }
    if (drawerBackdrop) drawerBackdrop.classList.add('hidden');
    $('active-finding-chip').classList.add('hidden');
  }

  function refreshAllViews() {
    if (!state.parsed || !state.analysis) return;
    $('tab-count-requests').textContent = state.parsed.entries.length.toLocaleString();
    $('tab-count-findings').textContent = state.analysis.findings.length.toLocaleString();

    renderOverview();
    applyRequestFiltersAndSort();
    renderFindings();
    if (state.activeTab === 'sanitize') {
      computeSanitizePreview();
    }
    renderExportPreview();
  }

  // ============================================================
  // TAB NAVIGATION
  // ============================================================
  function syncTabNavArrows() {
    var prevBtn = $('tab-nav-prev');
    var nextBtn = $('tab-nav-next');
    var progressEl = $('tab-nav-progress');
    var buttons = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
    var idx = buttons.findIndex(function (b) { return b.dataset.tab === state.activeTab; });
    if (prevBtn && nextBtn) {
      prevBtn.disabled = idx <= 0;
      nextBtn.disabled = idx < 0 || idx >= buttons.length - 1;
    }
    if (progressEl) {
      if (progressEl.children.length !== buttons.length) {
        progressEl.innerHTML = '';
        for (var i = 0; i < buttons.length; i++) {
          var slot = document.createElement('span');
          slot.className = 'tab-nav-slot';
          progressEl.appendChild(slot);
        }
      }
      for (var j = 0; j < progressEl.children.length; j++) {
        progressEl.children[j].classList.toggle('active', j === idx);
      }
    }
  }

  var overviewModalBackdrop = null;
  var mobileOverviewMedia = window.matchMedia('(max-width: 640px)');
  var mobileTabsMedia = window.matchMedia('(max-width: 760px)');
  var isEmbeddedDesktopApp = (function () {
    try {
      return !!(window.parent && window.parent !== window);
    } catch (_e) {
      return true;
    }
  })();

  function shouldPopoutDrawer() {
    return isEmbeddedDesktopApp || mobileOverviewMedia.matches;
  }

  function syncDrawerPopoutMode() {
    var drawer = $('request-drawer');
    var backdrop = $('request-drawer-backdrop');
    if (!drawer) return;
    var isOpen = !drawer.classList.contains('hidden');
    var popout = isOpen && shouldPopoutDrawer();
    drawer.classList.toggle('is-popout', popout);
    if (popout) {
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
    } else {
      drawer.removeAttribute('role');
      drawer.removeAttribute('aria-modal');
    }
    if (backdrop) {
      backdrop.classList.toggle('hidden', !popout);
    }
  }

  function closeRequestDrawer() {
    state.selectedEntryIndex = null;
    var drawer = $('request-drawer');
    var backdrop = $('request-drawer-backdrop');
    if (drawer) {
      drawer.classList.add('hidden');
      drawer.classList.remove('is-popout');
      drawer.removeAttribute('role');
      drawer.removeAttribute('aria-modal');
    }
    if (backdrop) backdrop.classList.add('hidden');
    renderVirtualRows();
  }

  function closeOverviewModal() {
    var openPanels = document.querySelectorAll('[data-compact-panel].is-modal-open');
    for (var i = 0; i < openPanels.length; i++) {
      openPanels[i].classList.remove('is-modal-open');
    }
    var activeBtns = document.querySelectorAll('.compact-panel-btn.is-modal-active');
    for (var j = 0; j < activeBtns.length; j++) {
      activeBtns[j].classList.remove('is-modal-active');
    }
    if (overviewModalBackdrop) {
      overviewModalBackdrop.classList.add('hidden');
    }
  }

  function openFiltersModal() {
    var modal = $('requests-filter-modal');
    var backdrop = $('requests-filter-backdrop');
    var trigger = $('btn-open-filters');
    if (modal) modal.classList.remove('hidden');
    if (backdrop) backdrop.classList.remove('hidden');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
  }

  function closeFiltersModal() {
    var modal = $('requests-filter-modal');
    var backdrop = $('requests-filter-backdrop');
    var trigger = $('btn-open-filters');
    if (modal) modal.classList.add('hidden');
    if (backdrop) backdrop.classList.add('hidden');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function updateFilterBadge() {
    var f = state.filters;
    var count = 0;
    if (f.method) count++;
    if (f.status) count++;
    if (f.type) count++;
    if (f.host) count++;
    if (f.issuesOnly) count++;
    var badge = $('active-filter-count');
    var btn = $('btn-open-filters');
    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle('hidden', count === 0);
    }
    if (btn) {
      btn.classList.toggle('has-active-filters', count > 0);
    }
  }

  function closeFindingsFilterMenu() {
    var menu = $('findings-filter-menu');
    var trigger = $('findings-filter-trigger');
    if (menu) menu.classList.add('hidden');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function switchTab(tabName, swipeDirection) {
    closeOverviewModal();
    closeFiltersModal();
    closeFindingsFilterMenu();
    state.activeTab = tabName;
    var buttons = document.querySelectorAll('.tab-btn');
    var panels = document.querySelectorAll('.tab-panel');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i];
      var isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    var slideClass = swipeDirection === 'next' ? 'slide-in-right' : (swipeDirection === 'prev' ? 'slide-in-left' : '');
    for (var j = 0; j < panels.length; j++) {
      var panel = panels[j];
      var show = panel.id === 'panel-' + tabName;
      panel.classList.remove('slide-in-left', 'slide-in-right');
      panel.classList.toggle('active', show);
      panel.hidden = !show;
      if (show && slideClass) {
        void panel.offsetWidth;
        panel.classList.add(slideClass);
        panel.addEventListener('animationend', function (ev) {
          ev.currentTarget.classList.remove('slide-in-left', 'slide-in-right');
        }, { once: true });
      }
    }
    syncTabNavArrows();
    if (tabName === 'requests') {
      renderVirtualRows();
    } else if (tabName === 'sanitize' && !state.sanitizeResult) {
      computeSanitizePreview();
    } else if (tabName === 'export') {
      renderExportPreview();
    }
  }

  // ============================================================
  // PANEL 1: OVERVIEW
  // ============================================================
  function renderOverview() {
    var m = state.analysis.metrics;
    var sev = m.severityCounts;

    // 1. KPI Cards
    var kpiGrid = $('kpi-grid');
    clearEl(kpiGrid);

    var kpis = [
      {
        label: 'Total Requests',
        value: m.totalRequests.toLocaleString(),
        sub: m.hostCount + ' distinct host' + (m.hostCount === 1 ? '' : 's')
      },
      {
        label: 'Total Transfer',
        value: HarParse.formatBytes(m.totalTransferBytes),
        sub: 'Content: ' + HarParse.formatBytes(m.totalContentBytes)
      },
      {
        label: 'Error Rate',
        value: m.errorRate.toFixed(1) + '%',
        sub: m.errorCount + ' error' + (m.errorCount === 1 ? '' : 's') + ' (4xx/5xx/fail)'
      },
      {
        label: 'Latency (p50 / p95)',
        value: HarParse.formatMs(m.p50Ms) + ' / ' + HarParse.formatMs(m.p95Ms),
        sub: 'Max: ' + HarParse.formatMs(m.maxMs)
      },
      {
        label: 'Page Timings',
        value: m.onLoadMs != null ? HarParse.formatMs(m.onLoadMs) : HarParse.formatMs(m.durationMs),
        sub: m.onContentLoadMs != null
          ? 'DCL: ' + HarParse.formatMs(m.onContentLoadMs) + ' · onLoad'
          : 'Total capture span'
      },
      {
        label: 'Findings',
        value: state.analysis.findings.length.toString(),
        sub: 'H:' + sev.high + ' · M:' + sev.medium + ' · L:' + sev.low + ' · I:' + sev.info
      }
    ];

    kpis.forEach(function (k) {
      var card = el('div', 'kpi-card');
      card.appendChild(el('div', 'kpi-label', k.label));
      card.appendChild(el('div', 'kpi-value', k.value));
      card.appendChild(el('div', 'kpi-sub', k.sub));
      kpiGrid.appendChild(card);
    });

    // 2. Status Distribution Chart
    var statusChart = $('status-dist-chart');
    clearEl(statusChart);
    var dist = m.statusDistribution;
    var statusRows = [
      { key: '2xx', label: '2xx Success', count: dist['2xx'] || 0, cls: 'bar-fill-2xx' },
      { key: '3xx', label: '3xx Redirect', count: dist['3xx'] || 0, cls: 'bar-fill-3xx' },
      { key: '4xx', label: '4xx Client Err', count: dist['4xx'] || 0, cls: 'bar-fill-4xx' },
      { key: '5xx', label: '5xx Server Err', count: dist['5xx'] || 0, cls: 'bar-fill-5xx' },
      { key: 'failed', label: 'Failed / 0', count: dist.failed || 0, cls: 'bar-fill-failed' }
    ];
    var totalReqs = Math.max(m.totalRequests, 1);
    statusRows.forEach(function (row) {
      var pct = Math.round((row.count / totalReqs) * 100);
      var rEl = el('div', 'bar-row');
      rEl.appendChild(el('span', 'bar-label', row.label));
      var track = el('div', 'bar-track');
      var fill = el('div', 'bar-fill ' + row.cls);
      fill.style.width = (row.count > 0 ? Math.max(pct, 2) : 0) + '%';
      track.appendChild(fill);
      rEl.appendChild(track);
      rEl.appendChild(el('span', 'bar-val', row.count + ' (' + pct + '%)'));
      statusChart.appendChild(rEl);
    });

    // 3. Resource Types Chart
    var typeChart = $('type-breakdown-chart');
    clearEl(typeChart);
    var types = m.typeBreakdown.slice(0, 8);
    var maxTypeBytes = types.reduce(function (mx, t) { return Math.max(mx, t.transferBytes); }, 1);
    if (!types.length) {
      typeChart.appendChild(el('div', 'empty-state', 'No requests in capture.'));
    } else {
      types.forEach(function (t) {
        var pct = Math.round((t.transferBytes / maxTypeBytes) * 100);
        var rEl = el('div', 'bar-row');
        rEl.appendChild(el('span', 'bar-label', t.type));
        var track = el('div', 'bar-track');
        var fill = el('div', 'bar-fill');
        fill.style.width = Math.max(pct, 2) + '%';
        track.appendChild(fill);
        rEl.appendChild(track);
        rEl.appendChild(el('span', 'bar-val', t.count + ' · ' + HarParse.formatBytes(t.transferBytes)));
        typeChart.appendChild(rEl);
      });
    }

    // 4. Top Hosts Table
    var hostsTbody = $('top-hosts-tbody');
    clearEl(hostsTbody);
    var topHosts = m.topHosts.slice(0, 15);
    if (!topHosts.length) {
      var emptyRow = el('tr');
      var emptyTd = el('td', 'empty-state', 'No hosts found.');
      emptyTd.colSpan = 5;
      emptyRow.appendChild(emptyTd);
      hostsTbody.appendChild(emptyRow);
    } else {
      topHosts.forEach(function (h) {
        var tr = el('tr', 'clickable-row');
        tr.tabIndex = 0;
        var tdHost = el('td', 'mono truncate', h.host);
        tdHost.title = h.host;
        tr.appendChild(tdHost);

        var tdScope = el('td');
        if (h.isTracker) {
          tdScope.appendChild(el('span', 'badge badge-tracker', 'Tracker'));
        } else if (h.isThirdParty) {
          tdScope.appendChild(el('span', 'badge badge-3p', '3rd-Party'));
        } else {
          tdScope.appendChild(el('span', 'badge badge-1p', '1st-Party'));
        }
        tr.appendChild(tdScope);
        tr.appendChild(el('td', 'num', h.count));
        tr.appendChild(el('td', 'num', HarParse.formatBytes(h.transferBytes)));
        tr.appendChild(el('td', 'num', h.errorCount > 0 ? String(h.errorCount) : '-'));

        function jumpToHost() {
          resetViewFilters();
          state.filters.host = h.host;
          $('filter-host').value = h.host;
          applyRequestFiltersAndSort();
          switchTab('requests');
        }
        tr.addEventListener('click', jumpToHost);
        tr.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); jumpToHost(); }
        });
        hostsTbody.appendChild(tr);
      });
    }

    // 5. Slowest 10 Table
    var slowTbody = $('slowest-tbody');
    clearEl(slowTbody);
    var slowest = m.slowestRequests;
    if (!slowest.length) {
      var er = el('tr');
      var et = el('td', 'empty-state', 'No requests recorded.');
      et.colSpan = 5;
      er.appendChild(et);
      slowTbody.appendChild(er);
    } else {
      slowest.forEach(function (entry) {
        var tr = el('tr', 'clickable-row');
        tr.tabIndex = 0;
        tr.appendChild(el('td', 'num', entry.index));
        var tdStatus = el('td');
        tdStatus.appendChild(el('span', statusPillClass(entry.statusClass), entry.status || 'ERR'));
        tr.appendChild(tdStatus);
        var tdUrl = el('td', 'mono truncate', entry.method + ' ' + (entry.host + entry.pathname));
        tdUrl.title = entry.urlNoQuery;
        tr.appendChild(tdUrl);
        tr.appendChild(el('td', 'num', HarParse.formatMs(entry.timings.wait)));
        tr.appendChild(el('td', 'num', HarParse.formatMs(entry.time)));

        function jumpToEntry() {
          resetViewFilters();
          applyRequestFiltersAndSort();
          switchTab('requests');
          openDrawerForEntry(entry);
        }
        tr.addEventListener('click', jumpToEntry);
        tr.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); jumpToEntry(); }
        });
        slowTbody.appendChild(tr);
      });
    }
  }

  // ============================================================
  // PANEL 2: REQUESTS EXPLORER (FILTER, MULTI-SORT, VIRTUAL SCROLL)
  // ============================================================
  function populateFilterDropdowns() {
    var entries = state.parsed ? state.parsed.entries : [];
    var methods = new Set();
    var types = new Set();
    var hosts = new Set();
    entries.forEach(function (e) {
      if (e.method) methods.add(e.method);
      if (e.resourceType) types.add(e.resourceType);
      if (e.host) hosts.add(e.host);
    });

    function fillSelect(selectId, defaultLabel, values) {
      var sel = $(selectId);
      clearEl(sel);
      sel.appendChild(el('option', '', defaultLabel)).value = '';
      Array.from(values).sort().forEach(function (v) {
        var opt = el('option', '', v);
        opt.value = v;
        sel.appendChild(opt);
      });
    }

    fillSelect('filter-method', 'All Methods', methods);
    fillSelect('filter-type', 'All Types', types);
    fillSelect('filter-host', 'All Hosts', hosts);

    // Categories for Findings tab
    var cats = Array.from(new Set((state.analysis.findings || []).map(function (f) { return f.category; }))).sort();
    var catsContainer = $('findings-filter-cats');
    if (catsContainer) {
      clearEl(catsContainer);
      var allCatBtn = el('button', 'findings-filter-item');
      allCatBtn.type = 'button';
      allCatBtn.setAttribute('role', 'menuitemcheckbox');
      allCatBtn.setAttribute('aria-checked', state.findingCategories.size === 0 ? 'true' : 'false');
      allCatBtn.dataset.cat = '';
      var allCheck = el('span', 'filter-check');
      allCheck.setAttribute('aria-hidden', 'true');
      allCatBtn.appendChild(allCheck);
      allCatBtn.appendChild(el('span', 'filter-item-label', 'All Categories'));
      catsContainer.appendChild(allCatBtn);

      cats.forEach(function (cat) {
        var btn = el('button', 'findings-filter-item');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitemcheckbox');
        btn.setAttribute('aria-checked', state.findingCategories.has(cat) ? 'true' : 'false');
        btn.dataset.cat = cat;
        var chk = el('span', 'filter-check');
        chk.setAttribute('aria-hidden', 'true');
        btn.appendChild(chk);
        btn.appendChild(el('span', 'filter-item-label', cat));
        catsContainer.appendChild(btn);
      });
    }
  }

  function entryMatchesSearch(e, term) {
    if (e.url.toLowerCase().indexOf(term) !== -1) return true;
    if (e.method.toLowerCase().indexOf(term) !== -1) return true;
    if (String(e.status).indexOf(term) !== -1) return true;
    if (e.mimeType.indexOf(term) !== -1) return true;
    for (var i = 0; i < e.reqHeaders.length; i++) {
      if (e.reqHeaders[i].name.toLowerCase().indexOf(term) !== -1 ||
          e.reqHeaders[i].value.toLowerCase().indexOf(term) !== -1) return true;
    }
    for (var j = 0; j < e.resHeaders.length; j++) {
      if (e.resHeaders[j].name.toLowerCase().indexOf(term) !== -1 ||
          e.resHeaders[j].value.toLowerCase().indexOf(term) !== -1) return true;
    }
    if (e.postData && e.postData.text && e.postData.text.toLowerCase().indexOf(term) !== -1) return true;
    if (e.responseText && e.responseText.length < 250000 && e.responseText.toLowerCase().indexOf(term) !== -1) return true;
    return false;
  }

  function getSortValue(entry, key) {
    switch (key) {
      case 'index': return entry.index;
      case 'relStartMs': return entry.relStartMs;
      case 'method': return entry.method;
      case 'status': return entry.status;
      case 'host': return entry.host;
      case 'pathname': return entry.pathname;
      case 'resourceType': return entry.resourceType;
      case 'transferSize': return entry.transferSize;
      case 'time': return entry.time;
      case 'wait': return entry.timings.wait;
      case 'httpVersion': return entry.httpVersion;
      case 'flagCount': return entry.flags.length;
      default: return entry.index;
    }
  }

  function applyRequestFiltersAndSort() {
    updateFilterBadge();
    var all = state.parsed ? state.parsed.entries : [];
    var f = state.filters;
    var searchTerm = f.search.trim().toLowerCase();

    var filtered = all.filter(function (e) {
      if (f.method && e.method !== f.method) return false;
      if (f.status && e.statusClass !== f.status) return false;
      if (f.type && e.resourceType !== f.type) return false;
      if (f.host && e.host !== f.host) return false;
      if (f.issuesOnly && e.flags.length === 0) return false;
      if (f.findingIndices && !f.findingIndices.has(e.index)) return false;
      if (searchTerm && !entryMatchesSearch(e, searchTerm)) return false;
      return true;
    });

    // Multi-key stable sort (fallback to original index)
    var sortKeys = state.sortKeys;
    filtered.sort(function (a, b) {
      for (var i = 0; i < sortKeys.length; i++) {
        var sk = sortKeys[i];
        var va = getSortValue(a, sk.key);
        var vb = getSortValue(b, sk.key);
        var cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') {
          cmp = va - vb;
        } else {
          cmp = String(va).localeCompare(String(vb));
        }
        if (cmp !== 0) return sk.dir === 'asc' ? cmp : -cmp;
      }
      return a.index - b.index;
    });

    state.filteredEntries = filtered;
    $('requests-match-count').textContent = 'Showing ' + filtered.length.toLocaleString() + ' of ' + all.length.toLocaleString() + ' requests';

    // Active finding chip
    var chip = $('active-finding-chip');
    if (f.findingId) {
      $('active-finding-chip-text').textContent = 'Finding: ' + f.findingLabel;
      chip.classList.remove('hidden');
    } else {
      chip.classList.add('hidden');
    }

    updateSortHeaderIndicators();
    $('requests-scroll-container').scrollTop = 0;
    renderVirtualRows();
  }

  function updateSortHeaderIndicators() {
    var ths = document.querySelectorAll('#requests-table thead th');
    var keyMap = {};
    state.sortKeys.forEach(function (sk, idx) {
      keyMap[sk.key] = { dir: sk.dir, rank: idx + 1 };
    });

    for (var i = 0; i < ths.length; i++) {
      var th = ths[i];
      var btn = th.querySelector('.sort-btn');
      if (!btn) continue;
      var k = btn.dataset.sort;
      var ind = btn.querySelector('.sort-ind');
      var info = keyMap[k];
      if (info) {
        th.setAttribute('aria-sort', info.dir === 'asc' ? 'ascending' : 'descending');
        var arrow = info.dir === 'asc' ? '▲' : '▼';
        ind.textContent = state.sortKeys.length > 1 ? arrow + info.rank : arrow;
      } else {
        th.setAttribute('aria-sort', 'none');
        ind.textContent = '';
      }
    }
  }

  function handleSortClick(key, isShift) {
    var defaultDesc = new Set(['status', 'transferSize', 'time', 'wait', 'flagCount']);
    var existingIdx = -1;
    for (var i = 0; i < state.sortKeys.length; i++) {
      if (state.sortKeys[i].key === key) { existingIdx = i; break; }
    }

    if (!isShift) {
      if (existingIdx === 0) {
        state.sortKeys = [{ key: key, dir: state.sortKeys[0].dir === 'asc' ? 'desc' : 'asc' }];
      } else {
        state.sortKeys = [{ key: key, dir: defaultDesc.has(key) ? 'desc' : 'asc' }];
      }
    } else {
      if (existingIdx !== -1) {
        state.sortKeys[existingIdx].dir = state.sortKeys[existingIdx].dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortKeys.push({ key: key, dir: defaultDesc.has(key) ? 'desc' : 'asc' });
      }
    }
    applyRequestFiltersAndSort();
  }

  function renderVirtualRows() {
    var container = $('requests-scroll-container');
    var tbody = $('requests-tbody');
    var rows = state.filteredEntries;
    clearEl(tbody);

    if (!rows.length) {
      var trEmpty = el('tr');
      var tdEmpty = el('td', 'empty-state', 'No requests match the current filters.');
      tdEmpty.colSpan = 12;
      trEmpty.appendChild(tdEmpty);
      tbody.appendChild(trEmpty);
      return;
    }

    var scrollTop = container.scrollTop || 0;
    var viewHeight = container.clientHeight || 540;
    var startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    var visibleCount = Math.ceil(viewHeight / ROW_HEIGHT) + OVERSCAN * 2;
    var endIdx = Math.min(rows.length, startIdx + visibleCount);

    var frag = document.createDocumentFragment();

    // Top spacer
    if (startIdx > 0) {
      var topTr = el('tr', 'spacer-row');
      var topTd = el('td');
      topTd.colSpan = 12;
      topTd.style.height = (startIdx * ROW_HEIGHT) + 'px';
      topTr.appendChild(topTd);
      frag.appendChild(topTr);
    }

    for (var i = startIdx; i < endIdx; i++) {
      var e = rows[i];
      var tr = el('tr', 'req-row clickable-row' + (state.selectedEntryIndex === e.index ? ' selected-row' : ''));
      tr.tabIndex = 0;
      tr.dataset.entryIndex = String(e.index);

      tr.appendChild(el('td', 'num', e.index));
      tr.appendChild(el('td', 'num', HarParse.formatMs(e.relStartMs)));
      var tdMethod = el('td');
      tdMethod.appendChild(el('span', 'method-pill', e.method));
      tr.appendChild(tdMethod);

      var tdStatus = el('td', 'num');
      tdStatus.appendChild(el('span', statusPillClass(e.statusClass), e.status || 'ERR'));
      tr.appendChild(tdStatus);

      var tdHost = el('td', 'mono', e.host || '-');
      tdHost.title = e.host;
      tr.appendChild(tdHost);

      var tdPath = el('td', 'mono', e.pathname || '/');
      tdPath.title = e.urlNoQuery;
      tr.appendChild(tdPath);

      tr.appendChild(el('td', '', e.resourceType));
      tr.appendChild(el('td', 'num', HarParse.formatBytes(e.transferSize)));
      tr.appendChild(el('td', 'num', HarParse.formatMs(e.time)));
      tr.appendChild(el('td', 'num', HarParse.formatMs(e.timings.wait)));
      tr.appendChild(el('td', 'mono', e.httpVersion));

      var tdFlags = el('td', 'num');
      if (e.flags.length > 0) {
        var topSev = e.flags.reduce(function (best, fl) {
          var order = { high: 0, medium: 1, low: 2, info: 3 };
          return (order[fl.severity] < order[best]) ? fl.severity : best;
        }, 'info');
        tdFlags.appendChild(el('span', 'sev-badge sev-' + topSev, e.flags.length));
      } else {
        tdFlags.textContent = '-';
      }
      tr.appendChild(tdFlags);

      frag.appendChild(tr);
    }

    // Bottom spacer
    var remaining = rows.length - endIdx;
    if (remaining > 0) {
      var botTr = el('tr', 'spacer-row');
      var botTd = el('td');
      botTd.colSpan = 12;
      botTd.style.height = (remaining * ROW_HEIGHT) + 'px';
      botTr.appendChild(botTd);
      frag.appendChild(botTr);
    }

    tbody.appendChild(frag);
  }

  // ============================================================
  // REQUEST DETAIL DRAWER
  // ============================================================
  function findEntryByIndex(idx) {
    if (!state.parsed) return null;
    return state.parsed.entries[idx - 1] || null;
  }

  function openDrawerForEntry(entry) {
    if (!entry) return;
    state.selectedEntryIndex = entry.index;
    $('request-drawer').classList.remove('hidden');
    syncDrawerPopoutMode();

    var stBadge = $('drawer-status-badge');
    stBadge.className = statusPillClass(entry.statusClass);
    stBadge.textContent = entry.status ? (entry.status + (entry.statusText ? ' ' + entry.statusText : '')) : 'FAILED (0)';
    $('drawer-method-badge').textContent = entry.method;
    $('drawer-index-label').textContent = '#' + entry.index;
    $('drawer-url').textContent = entry.url;

    var flagsBox = $('drawer-flags');
    clearEl(flagsBox);
    entry.flags.forEach(function (fl) {
      flagsBox.appendChild(el('span', 'sev-badge sev-' + fl.severity, severityLabel(fl.severity) + ' · ' + fl.title));
    });

    renderDrawerSubtab(entry);
    renderVirtualRows();
  }

  function renderDrawerSubtab(entry) {
    var box = $('drawer-content');
    clearEl(box);

    if (state.drawerSubtab === 'headers') {
      box.appendChild(el('div', 'kv-section-title', 'General'));
      var genList = el('div', 'kv-list');
      [
        ['Protocol', entry.httpVersion],
        ['Resource Type', entry.resourceType],
        ['MIME Type', entry.mimeType || '(none)'],
        ['Transfer Size', HarParse.formatBytes(entry.transferSize) + ' (Content: ' + HarParse.formatBytes(entry.contentSize) + ')'],
        ['Duration', HarParse.formatMs(entry.time) + ' (Started +' + HarParse.formatMs(entry.relStartMs) + ')'],
        ['Server IP', entry.serverIPAddress || '(none)'],
        ['From Cache', entry.fromCache ? 'Yes' : 'No']
      ].forEach(function (pair) {
        var row = el('div', 'kv-row');
        row.appendChild(el('span', 'kv-key', pair[0]));
        row.appendChild(el('span', 'kv-val', pair[1]));
        genList.appendChild(row);
      });
      box.appendChild(genList);

      renderKvSection(box, 'Response Headers (' + entry.resHeaders.length + ')', entry.resHeaders);
      renderKvSection(box, 'Request Headers (' + entry.reqHeaders.length + ')', entry.reqHeaders);
      return;
    }

    if (state.drawerSubtab === 'params') {
      renderKvSection(box, 'Query Parameters (' + entry.queryParams.length + ')', entry.queryParams);
      renderKvSection(box, 'Request Cookies (' + entry.reqCookies.length + ')', entry.reqCookies.map(function (c) {
        return { name: c.name || '', value: c.value || '' };
      }));
      renderKvSection(box, 'Response Cookies (' + entry.resCookies.length + ')', entry.resCookies.map(function (c) {
        return { name: c.name || '', value: c.value || '' };
      }));
      return;
    }

    if (state.drawerSubtab === 'timings') {
      box.appendChild(el('div', 'kv-section-title', 'Timing Breakdown (Total: ' + HarParse.formatMs(entry.time) + ')'));
      var t = entry.timings;
      var phases = [
        { key: 'blocked', label: 'Blocked', ms: t.blocked },
        { key: 'dns', label: 'DNS', ms: t.dns },
        { key: 'connect', label: 'Connect', ms: t.connect },
        { key: 'ssl', label: 'TLS/SSL', ms: t.ssl },
        { key: 'send', label: 'Send', ms: t.send },
        { key: 'wait', label: 'Wait/TTFB', ms: t.wait },
        { key: 'receive', label: 'Receive', ms: t.receive }
      ];
      var total = Math.max(
        t.blocked + t.dns + t.connect + t.send + t.wait + t.receive,
        entry.time,
        1
      );
      var wfList = el('div', 'waterfall-list');
      var cursor = 0;
      phases.forEach(function (ph) {
        var row = el('div', 'wf-row');
        row.appendChild(el('span', 'muted-text', ph.label));
        var track = el('div', 'wf-track');
        if (ph.ms > 0) {
          var bar = el('div', 'wf-bar wf-' + ph.key);
          var leftPct = ph.key === 'ssl'
            ? Math.max(0, ((cursor - Math.min(ph.ms, t.connect)) / total) * 100)
            : (cursor / total) * 100;
          var widthPct = Math.max((ph.ms / total) * 100, 1.5);
          bar.style.left = Math.min(leftPct, 98) + '%';
          bar.style.width = Math.min(widthPct, 100 - Math.min(leftPct, 98)) + '%';
          track.appendChild(bar);
          if (ph.key !== 'ssl') cursor += ph.ms;
        }
        row.appendChild(track);
        row.appendChild(el('span', 'num', HarParse.formatMs(ph.ms)));
        wfList.appendChild(row);
      });
      box.appendChild(wfList);
      return;
    }

    if (state.drawerSubtab === 'body') {
      box.appendChild(el('div', 'kv-section-title', 'Request Payload'));
      if (entry.postData && entry.postData.text) {
        var reqTxt = entry.postData.text;
        var truncReq = reqTxt.length > BODY_PREVIEW_LIMIT
          ? reqTxt.slice(0, BODY_PREVIEW_LIMIT) + '\n\n... [truncated at 50 KB]'
          : reqTxt;
        box.appendChild(el('pre', 'body-preview', truncReq));
      } else {
        box.appendChild(el('p', 'muted-text', 'No request body captured.'));
      }

      box.appendChild(el('div', 'kv-section-title', 'Response Body Preview'));
      var isTextLike = !entry.mimeType || /^(text\/|application\/(json|.*\+json|xml|.*\+xml|javascript|ecmascript|x-www-form-urlencoded)|image\/svg\+xml)/i.test(entry.mimeType);
      if (!entry.responseText) {
        box.appendChild(el('p', 'muted-text', 'No response body text captured in HAR.'));
      } else if (entry.responseEncoding === 'base64' && !isTextLike) {
        box.appendChild(el('p', 'muted-text', 'Binary response (' + entry.mimeType + ', ' + HarParse.formatBytes(entry.contentSize) + ') — preview skipped.'));
      } else {
        var respTxt = entry.responseText;
        if (entry.responseEncoding === 'base64' && isTextLike) {
          try {
            var bin = atob(respTxt.replace(/\s+/g, ''));
            var bytes = new Uint8Array(bin.length);
            for (var bi = 0; bi < bin.length; bi++) bytes[bi] = bin.charCodeAt(bi);
            respTxt = new TextDecoder('utf-8').decode(bytes);
          } catch (_decErr) {
            // Fall back to raw text if base64 payload is malformed
          }
        }
        if (respTxt.length > BODY_PREVIEW_LIMIT) {
          respTxt = respTxt.slice(0, BODY_PREVIEW_LIMIT) + '\n\n... [truncated at 50 KB]';
        }
        box.appendChild(el('pre', 'body-preview', respTxt));
      }
    }
  }

  function renderKvSection(parent, title, pairs) {
    parent.appendChild(el('div', 'kv-section-title', title));
    if (!pairs || !pairs.length) {
      parent.appendChild(el('p', 'muted-text', 'None'));
      return;
    }
    var list = el('div', 'kv-list');
    pairs.forEach(function (p) {
      var row = el('div', 'kv-row');
      row.appendChild(el('span', 'kv-key', p.name));
      row.appendChild(el('span', 'kv-val', p.value));
      list.appendChild(row);
    });
    parent.appendChild(list);
  }

  // ============================================================
  // PANEL 3: FINDINGS
  // ============================================================
  function renderFindings() {
    var findings = state.analysis.findings || [];
    var sevCounts = state.analysis.metrics.severityCounts;
    var activeSevs = state.findingSeverities;
    var activeCats = state.findingCategories;

    // Update severity checkmark items with live counts
    var sevBtns = document.querySelectorAll('#severity-filter-list .findings-filter-item');
    for (var i = 0; i < sevBtns.length; i++) {
      var b = sevBtns[i];
      var s = b.dataset.sev;
      var checked = s === 'all' ? activeSevs.size === 0 : activeSevs.has(s);
      b.setAttribute('aria-checked', checked ? 'true' : 'false');
      var lbl = b.querySelector('.filter-item-label');
      if (lbl) {
        if (s === 'all') lbl.textContent = 'All (' + findings.length + ')';
        else lbl.textContent = severityLabel(s).toUpperCase() + ' (' + (sevCounts[s] || 0) + ')';
      }
    }

    // Update category checkmark items
    var catBtns = document.querySelectorAll('#findings-filter-cats .findings-filter-item');
    for (var k = 0; k < catBtns.length; k++) {
      var cb = catBtns[k];
      var c = cb.dataset.cat;
      var catChecked = c === '' ? activeCats.size === 0 : activeCats.has(c);
      cb.setAttribute('aria-checked', catChecked ? 'true' : 'false');
    }

    // Update trigger label
    var triggerLabel = $('findings-filter-label');
    if (triggerLabel) {
      var parts = [];
      if (activeSevs.size === 0) {
        parts.push('All (' + findings.length + ')');
      } else if (activeSevs.size === 1) {
        var onlySev = Array.from(activeSevs)[0];
        parts.push(severityLabel(onlySev).toUpperCase() + ' (' + (sevCounts[onlySev] || 0) + ')');
      } else {
        parts.push(Array.from(activeSevs).map(function (sev) { return severityLabel(sev).toUpperCase(); }).join(', '));
      }
      if (activeCats.size === 1) {
        parts.push(Array.from(activeCats)[0]);
      } else if (activeCats.size > 1) {
        parts.push(activeCats.size + ' categories');
      }
      triggerLabel.textContent = parts.join(' \u00b7 ');
    }

    var filtered = findings.filter(function (f) {
      if (activeSevs.size > 0 && !activeSevs.has(f.severity)) return false;
      if (activeCats.size > 0 && !activeCats.has(f.category)) return false;
      return true;
    });

    var container = $('findings-list');
    clearEl(container);

    if (!filtered.length) {
      container.appendChild(el('div', 'panel-card empty-state', 'No findings match the current filter.'));
      return;
    }

    filtered.forEach(function (f) {
      var card = el('article', 'finding-card finding-' + f.severity);
      var head = el('div', 'finding-head');
      var left = el('div');

      var badges = el('div', 'finding-badges');
      badges.appendChild(el('span', 'sev-badge sev-' + f.severity, severityLabel(f.severity)));
      badges.appendChild(el('span', 'cat-pill', f.category));
      if (f.count) {
        badges.appendChild(el('span', 'muted-text mono', f.count + ' affected'));
      }
      left.appendChild(badges);
      left.appendChild(el('h3', 'finding-title', f.title));
      head.appendChild(left);

      if (f.entryIndices && f.entryIndices.length) {
        var btnJump = el('button', 'btn btn-secondary btn-sm', 'View ' + f.entryIndices.length + ' affected request' + (f.entryIndices.length === 1 ? '' : 's'));
        btnJump.type = 'button';
        btnJump.addEventListener('click', function () {
          resetViewFilters();
          state.filters.findingId = f.id;
          state.filters.findingLabel = f.title;
          state.filters.findingIndices = new Set(f.entryIndices);
          applyRequestFiltersAndSort();
          switchTab('requests');
        });
        head.appendChild(btnJump);
      }

      card.appendChild(head);
      card.appendChild(el('p', 'finding-desc', f.explanation));

      if (f.recommendation) {
        var rec = el('p', 'finding-rec');
        rec.appendChild(el('strong', '', 'Recommendation: '));
        rec.appendChild(document.createTextNode(f.recommendation));
        card.appendChild(rec);
      }

      if (f.examples && f.examples.length) {
        var ul = el('ul', 'finding-examples');
        f.examples.forEach(function (ex) {
          ul.appendChild(el('li', '', ex));
        });
        card.appendChild(ul);
      }

      container.appendChild(card);
    });
  }

  // ============================================================
  // PANEL 4: SANITIZE HAR
  // ============================================================
  function readSanitizeOptions() {
    return {
      redactAuthHeaders: $('opt-auth-headers').checked,
      redactCookies: $('opt-cookies').checked,
      redactSensitiveQueryParams: $('opt-query-params').checked,
      redactRequestBodies: $('opt-req-bodies').checked,
      dropRequestBodies: $('opt-drop-req-bodies').checked,
      scrubResponseBodies: $('opt-resp-bodies').checked,
      dropResponseBodies: $('opt-drop-resp-bodies').checked,
      scrubPiiPatterns: $('opt-pii-patterns').checked,
      scrubIpAddresses: $('opt-ip-addresses').checked,
      stripServerIp: $('opt-server-ip').checked,
      stripUserAgent: $('opt-user-agent').checked,
      stripVendorFields: $('opt-vendor-fields').checked,
      typedTokens: $('opt-typed-tokens').checked,
      customHeaders: $('opt-custom-headers').value,
      customParams: $('opt-custom-params').value,
      customPatterns: $('opt-custom-patterns').value
    };
  }

  function computeSanitizePreview() {
    if (!state.originalRaw) return;
    var opts = readSanitizeOptions();
    var res = HarSanitize.sanitizeHar(state.originalRaw, opts);
    state.sanitizeResult = res;
    var rpt = res.report;

    // Summary KPIs
    var sumGrid = $('san-summary-grid');
    clearEl(sumGrid);
    var totalEntries = state.originalRaw.log.entries.length;
    [
      { label: 'Total Redactions', value: rpt.totalRedactions.toLocaleString(), sub: 'Individual values scrubbed' },
      { label: 'Entries Modified', value: rpt.entriesModified.toLocaleString() + ' / ' + totalEntries.toLocaleString(), sub: 'Original file untouched' }
    ].forEach(function (k) {
      var c = el('div', 'kpi-card');
      c.appendChild(el('div', 'kpi-label', k.label));
      c.appendChild(el('div', 'kpi-value', k.value));
      c.appendChild(el('div', 'kpi-sub', k.sub));
      sumGrid.appendChild(c);
    });

    // Category breakdown
    var catBox = $('san-category-breakdown');
    clearEl(catBox);
    var catLabels = [
      ['headers', 'Headers'],
      ['cookies', 'Cookies'],
      ['queryParams', 'URL / Params'],
      ['requestBodies', 'Req Bodies'],
      ['responseBodies', 'Resp Bodies'],
      ['piiPatterns', 'PII / Tokens'],
      ['metadata', 'Metadata']
    ];
    catLabels.forEach(function (pair) {
      var item = el('div', 'san-cat-item');
      item.appendChild(el('span', 'muted-text', pair[1]));
      item.appendChild(el('strong', '', rpt.countsByCategory[pair[0]] || 0));
      catBox.appendChild(item);
    });

    // Samples table
    var tbody = $('san-samples-tbody');
    clearEl(tbody);
    if (!rpt.samples.length) {
      var trE = el('tr');
      var tdE = el('td', 'empty-state', 'No matching sensitive values found with current options.');
      tdE.colSpan = 5;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
    } else {
      rpt.samples.forEach(function (s) {
        var tr = el('tr');
        tr.appendChild(el('td', 'num', s.entryIndex || '-'));
        tr.appendChild(el('td', '', s.category));
        var tdField = el('td', 'mono truncate', s.field);
        tdField.title = s.field + ' (' + s.url + ')';
        tr.appendChild(tdField);
        tr.appendChild(el('td', 'mono truncate', s.beforeMasked));
        tr.appendChild(el('td', 'mono truncate', s.after));
        tbody.appendChild(tr);
      });
    }
  }

  // ============================================================
  // PANEL 5: EXPORT SUMMARY
  // ============================================================
  function renderExportPreview() {
    if (!state.parsed || !state.analysis) return;
    var text = HarExport.buildSummary(state.parsed, state.analysis, state.exportFormat, {
      sanitize: state.exportSanitize
    });
    $('export-preview').textContent = text;
  }

  // ============================================================
  // SYNTHETIC DEMO HAR GENERATOR (100% FAKE DATA)
  // ============================================================
  function createDemoHar() {
    var baseMs = Date.UTC(2026, 5, 1, 16, 0, 0);
    function iso(offsetMs) {
      return new Date(baseMs + offsetMs).toISOString();
    }
    function entry(opts) {
      return {
        pageref: 'page_1',
        startedDateTime: iso(opts.start || 0),
        time: opts.time || 80,
        serverIPAddress: opts.ip || '203.0.113.42',
        connection: '44301',
        _resourceType: opts.type || 'xhr',
        request: {
          method: opts.method || 'GET',
          url: opts.url,
          httpVersion: opts.httpVersion || 'HTTP/2',
          headers: opts.reqHeaders || [],
          queryString: opts.queryString || [],
          cookies: opts.reqCookies || [],
          headersSize: 320,
          bodySize: opts.postData ? opts.postData.text.length : 0,
          postData: opts.postData
        },
        response: {
          status: opts.status !== undefined ? opts.status : 200,
          statusText: opts.statusText || 'OK',
          httpVersion: opts.httpVersion || 'HTTP/2',
          headers: opts.resHeaders || [{ name: 'Content-Type', value: opts.mime || 'application/json' }],
          cookies: opts.resCookies || [],
          content: {
            size: opts.size || 2048,
            mimeType: opts.mime || 'application/json',
            text: opts.respText || ''
          },
          redirectURL: opts.redirectURL || '',
          headersSize: 280,
          bodySize: opts.transferSize !== undefined ? opts.transferSize : (opts.size || 2048)
        },
        cache: {},
        timings: Object.assign({ blocked: 4, dns: 0, connect: 0, ssl: 0, send: 2, wait: 40, receive: 20 }, opts.timings || {})
      };
    }

    var fakeJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJkZW1vX3VzZXJfMTIzIiwiZW1haWwiOiJkZW1vQGV4YW1wbGUuY29tIn0.demoSig9876543210';

    var entries = [
      // HTTP -> HTTPS redirect chain (3 hops)
      entry({ start: 0, time: 95, type: 'document', status: 301, statusText: 'Moved Permanently', url: 'http://shop.example.com/', redirectURL: 'https://shop.example.com/', mime: 'text/html', size: 0, transferSize: 0, resHeaders: [{ name: 'Location', value: 'https://shop.example.com/' }], timings: { blocked: 5, dns: 25, connect: 30, ssl: 0, send: 2, wait: 33, receive: 0 } }),
      entry({ start: 96, time: 110, type: 'document', status: 302, statusText: 'Found', url: 'https://shop.example.com/', redirectURL: 'https://www.shop.example.com/', mime: 'text/html', size: 0, transferSize: 0, resHeaders: [{ name: 'Location', value: 'https://www.shop.example.com/' }], timings: { blocked: 2, dns: 20, connect: 25, ssl: 35, send: 2, wait: 26, receive: 0 } }),
      entry({ start: 208, time: 90, type: 'document', status: 302, statusText: 'Found', url: 'https://www.shop.example.com/', redirectURL: 'https://www.shop.example.com/dashboard', mime: 'text/html', size: 0, transferSize: 0, resHeaders: [{ name: 'Location', value: 'https://www.shop.example.com/dashboard' }], timings: { blocked: 2, dns: 0, connect: 0, ssl: 0, send: 2, wait: 86, receive: 0 } }),

      // Main HTML document missing security headers + weak Set-Cookie
      entry({
        start: 300, time: 380, type: 'document', status: 200, url: 'https://www.shop.example.com/dashboard',
        mime: 'text/html', size: 48000, transferSize: 16200,
        reqHeaders: [{ name: 'Cookie', value: 'session_id=DEMO_SESSION_987654321' }, { name: 'User-Agent', value: 'Mozilla/5.0 DemoBrowser/1.0' }],
        reqCookies: [{ name: 'session_id', value: 'DEMO_SESSION_987654321' }],
        resHeaders: [
          { name: 'Content-Type', value: 'text/html; charset=utf-8' },
          { name: 'Content-Encoding', value: 'gzip' },
          { name: 'Set-Cookie', value: 'prefs=dark; Path=/' }
        ],
        resCookies: [{ name: 'prefs', value: 'dark' }],
        respText: '<!doctype html><html><title>Demo Shop Dashboard</title><body>Loaded</body></html>',
        timings: { blocked: 4, dns: 0, connect: 0, ssl: 0, send: 3, wait: 310, receive: 63 }
      }),

      // Large uncompressed JS bundle without Cache-Control
      entry({
        start: 690, time: 1450, type: 'script', status: 200, url: 'https://www.shop.example.com/static/app.bundle.js',
        mime: 'application/javascript', size: 1280000, transferSize: 1280000,
        resHeaders: [{ name: 'Content-Type', value: 'application/javascript' }],
        respText: '/* synthetic demo bundle */ console.log("demo");',
        timings: { blocked: 12, dns: 0, connect: 0, ssl: 0, send: 2, wait: 180, receive: 1256 }
      }),

      // Oversized hero image
      entry({
        start: 710, time: 620, type: 'image', status: 200, url: 'https://cdn.shop.example.com/images/hero-banner.png',
        mime: 'image/png', size: 540000, transferSize: 540000,
        resHeaders: [{ name: 'Content-Type', value: 'image/png' }, { name: 'Cache-Control', value: 'public, max-age=300' }],
        timings: { blocked: 8, dns: 45, connect: 40, ssl: 55, send: 2, wait: 110, receive: 360 }
      }),

      // API call with secret in URL + Authorization header + JSON response with email
      entry({
        start: 850, time: 1850, type: 'xhr', status: 200,
        url: 'https://api.shop.example.com/v1/account?api_key=DEMO_APIKEY_ABC123456&include=profile',
        queryString: [{ name: 'api_key', value: 'DEMO_APIKEY_ABC123456' }, { name: 'include', value: 'profile' }],
        reqHeaders: [
          { name: 'Authorization', value: 'Bearer ' + fakeJwt },
          { name: 'X-CSRF-Token', value: 'demo-csrf-token-555' }
        ],
        resHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        respText: JSON.stringify({ id: 42, email: 'demo.analyst@example.com', token: fakeJwt, role: 'admin' }),
        size: 1800, transferSize: 1800,
        timings: { blocked: 6, dns: 18, connect: 30, ssl: 45, send: 4, wait: 1690, receive: 57 }
      }),

      // POST login payload with password in JSON
      entry({
        start: 920, time: 290, method: 'POST', type: 'xhr', status: 200,
        url: 'https://api.shop.example.com/v1/session/refresh',
        reqHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Authorization', value: 'Bearer ' + fakeJwt }],
        postData: { mimeType: 'application/json', text: JSON.stringify({ username: 'demo.analyst@example.com', password: 'DemoPassword!999', refresh_token: 'rt_demo_secret_777' }) },
        resHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        respText: JSON.stringify({ ok: true }),
        timings: { blocked: 5, dns: 0, connect: 0, ssl: 0, send: 8, wait: 255, receive: 22 }
      }),

      // 404 missing asset
      entry({
        start: 980, time: 140, type: 'stylesheet', status: 404, statusText: 'Not Found',
        url: 'https://www.shop.example.com/static/legacy-theme.css',
        mime: 'text/html', size: 1200, transferSize: 1200,
        resHeaders: [{ name: 'Content-Type', value: 'text/html' }]
      }),

      // Retry storm (3x 502 Bad Gateway)
      entry({ start: 1100, time: 920, type: 'xhr', status: 502, statusText: 'Bad Gateway', url: 'https://api.shop.example.com/v1/inventory/sync', mime: 'application/json', respText: '{"error":"upstream timeout"}', timings: { wait: 900, receive: 10 } }),
      entry({ start: 2100, time: 880, type: 'xhr', status: 502, statusText: 'Bad Gateway', url: 'https://api.shop.example.com/v1/inventory/sync', mime: 'application/json', respText: '{"error":"upstream timeout"}', timings: { wait: 860, receive: 10 } }),
      entry({ start: 3050, time: 910, type: 'xhr', status: 502, statusText: 'Bad Gateway', url: 'https://api.shop.example.com/v1/inventory/sync', mime: 'application/json', respText: '{"error":"upstream timeout"}', timings: { wait: 890, receive: 10 } }),

      // Third-party tracker + HTTP/1.1 queueing
      entry({ start: 1150, time: 420, type: 'script', status: 200, httpVersion: 'HTTP/1.1', url: 'https://www.google-analytics.com/analytics.js', mime: 'application/javascript', size: 52000, transferSize: 21000, resHeaders: [{ name: 'Content-Type', value: 'application/javascript' }, { name: 'Content-Encoding', value: 'gzip' }], timings: { blocked: 310, dns: 15, connect: 20, ssl: 25, send: 2, wait: 35, receive: 13 } }),
      entry({ start: 1200, time: 180, type: 'xhr', status: 200, url: 'https://www.googletagmanager.com/gtm.js', mime: 'application/javascript', size: 88000, transferSize: 34000, resHeaders: [{ name: 'Content-Type', value: 'application/javascript' }, { name: 'Content-Encoding', value: 'gzip' }] })
    ];

    // N+1 API fan-out: 7 individual item fetches
    for (var id = 101; id <= 107; id++) {
      entries.push(entry({
        start: 1300 + (id - 101) * 90,
        time: 120 + (id % 3) * 25,
        type: 'xhr',
        status: 200,
        url: 'https://api.shop.example.com/v1/products/' + id,
        mime: 'application/json',
        size: 2400,
        transferSize: 950,
        resHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Content-Encoding', value: 'br' }],
        respText: JSON.stringify({ id: id, sku: 'DEMO-' + id, inStock: true })
      }));
    }

    return {
      log: {
        version: '1.2',
        creator: { name: 'HAR Analyzer Demo Generator', version: '1.0' },
        browser: { name: 'Chrome', version: '126.0' },
        pages: [{
          startedDateTime: iso(0),
          id: 'page_1',
          title: 'https://www.shop.example.com/dashboard',
          pageTimings: { onContentLoad: 920, onLoad: 2350 }
        }],
        entries: entries
      }
    };
  }

  // ============================================================
  // BROWSER HAR EXPORT GUIDE
  // ============================================================
  var BROWSER_HAR_GUIDES = {
    chrome: [
      'Open the page where you want to capture network activity.',
      'Open DevTools by pressing F12 (or Ctrl+Shift+I on Windows/Linux, Cmd+Option+I on macOS), or right-click the page and choose Inspect.',
      'Select the Network tab.',
      'Check Preserve log if you want to keep requests across page reloads or redirects.',
      'Reload the page or reproduce the action you want to capture.',
      'Click the Export HAR (download arrow) button in the Network toolbar, or right-click any request and choose Save all as HAR with content.',
      'Save the .har file to your computer, then drop it into the box above.'
    ],
    edge: [
      'Open the page where you want to capture network activity.',
      'Open DevTools by pressing F12 (or Ctrl+Shift+I on Windows/Linux, Cmd+Option+I on macOS), or right-click the page and choose Inspect.',
      'Select the Network tab.',
      'Check Preserve log so requests stay visible across page reloads.',
      'Reload the page or reproduce the issue.',
      'Click the Export HAR (download arrow) button in the Network toolbar, or right-click a request and select Save all as HAR with content.',
      'Save the .har file to your computer, then drop it into the box above.'
    ],
    firefox: [
      'Open the page where you want to capture network activity.',
      'Open Developer Tools by pressing F12 (or Ctrl+Shift+I on Windows/Linux, Cmd+Option+I on macOS), or right-click the page and choose Inspect.',
      'Select the Network tab.',
      'Click the gear icon in the top-right of the Network panel and enable Persist Logs if you need to capture across redirects or reloads.',
      'Reload the page or perform the action you want to record.',
      'Click the gear icon (or right-click any row in the request list) and choose Save All As HAR.',
      'Save the .har file to your computer, then drop it into the box above.'
    ],
    safari: [
      'Enable the Develop menu (one-time setup): open Safari Settings (Cmd+,), go to Advanced, and check Show features for web developers.',
      'Open the page you want to capture, then open Web Inspector via Develop > Show Web Inspector (Cmd+Option+I).',
      'Select the Network tab.',
      'Check Preserve Log in the Network toolbar if you want to keep requests across page reloads.',
      'Reload the page or reproduce the issue.',
      'Click Export in the top-right of the Network tab (or right-click a request and choose Export HAR).',
      'Save the .har file to your computer, then drop it into the box above.'
    ]
  };

  function renderBrowserGuide(browserKey) {
    var list = $('browser-guide-steps');
    if (!list) return;
    var steps = BROWSER_HAR_GUIDES[browserKey] || BROWSER_HAR_GUIDES.chrome;
    clearEl(list);
    steps.forEach(function (step) {
      list.appendChild(el('li', '', step));
    });
  }

  // ============================================================
  // EVENT WIRING
  // ============================================================
  function init() {
    var fileInput = $('har-file-input');
    var dropzone = $('dropzone');
    var browserGuideSelect = $('browser-guide-select');

    if (browserGuideSelect) {
      renderBrowserGuide(browserGuideSelect.value);
      browserGuideSelect.addEventListener('change', function () {
        renderBrowserGuide(browserGuideSelect.value);
      });
    }

    $('alert-banner-close').addEventListener('click', hideAlert);

    $('btn-browse-file').addEventListener('click', function (ev) {
      ev.stopPropagation();
      fileInput.value = '';
      fileInput.click();
    });

    $('btn-load-another').addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });

    $('btn-switch-original').addEventListener('click', switchToOriginalView);

    $('btn-load-demo').addEventListener('click', function (ev) {
      ev.stopPropagation();
      hideAlert();
      var demoObj = createDemoHar();
      var demoSize = JSON.stringify(demoObj).length;
      var parsed = HarParse.parseHarObject(demoObj, 'demo-capture.har');
      loadParsedOriginal(parsed, demoSize);
      showAlert('.har containing intentional issues and fake secrets to demo the application', 'ok');
    });

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) {
        handleFile(fileInput.files[0]);
      }
    });

    dropzone.addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });
    dropzone.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        fileInput.value = '';
        fileInput.click();
      }
    });

    ['dragenter', 'dragover'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (ev) {
        ev.preventDefault();
        dropzone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (ev) {
        ev.preventDefault();
        dropzone.classList.remove('drag-over');
      });
    });
    dropzone.addEventListener('drop', function (ev) {
      ev.stopPropagation();
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
        handleFile(ev.dataTransfer.files[0]);
      }
    });

    // Allow dropping a file anywhere on the page once loaded
    document.body.addEventListener('dragover', function (ev) { ev.preventDefault(); });
    document.body.addEventListener('drop', function (ev) {
      ev.preventDefault();
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
        handleFile(ev.dataTransfer.files[0]);
      }
    });

    // Compact stacked-window buttons (<= 960px; overview opens as modal on <= 640px)
    overviewModalBackdrop = $('overview-modal-backdrop');
    if (overviewModalBackdrop) {
      overviewModalBackdrop.addEventListener('click', closeOverviewModal);
    }
    document.querySelectorAll('.overview-modal-close').forEach(function (closeBtn) {
      closeBtn.addEventListener('click', closeOverviewModal);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        closeOverviewModal();
        closeFiltersModal();
      }
    });
    if (mobileOverviewMedia && mobileOverviewMedia.addEventListener) {
      mobileOverviewMedia.addEventListener('change', function (ev) {
        if (!ev.matches) closeOverviewModal();
        syncDrawerPopoutMode();
      });
    }

    document.querySelectorAll('.compact-panel-bar').forEach(function (bar) {
      var group = bar.getAttribute('data-compact-group');
      var isModalGroup = group === 'overview' || group === 'sanitize';
      var btns = Array.prototype.slice.call(bar.querySelectorAll('.compact-panel-btn'));
      var section = bar.closest('section, .tab-panel');
      var targets = btns.map(function (b) { return b.getAttribute('data-compact-target'); });
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetId = btn.getAttribute('data-compact-target');
          btns.forEach(function (b) {
            var active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          if (section) {
            targets.forEach(function (tid) {
              var panel = section.querySelector('[data-compact-panel="' + tid + '"]');
              if (panel) panel.classList.toggle('is-compact-active', tid === targetId);
            });
          }
          if (isModalGroup && mobileOverviewMedia.matches && section) {
            var targetPanel = section.querySelector('[data-compact-panel="' + targetId + '"]');
            var wasOpen = targetPanel && targetPanel.classList.contains('is-modal-open');
            closeOverviewModal();
            if (targetPanel && !wasOpen) {
              targetPanel.classList.add('is-modal-open');
              btn.classList.add('is-modal-active');
              if (overviewModalBackdrop) overviewModalBackdrop.classList.remove('hidden');
            }
          }
        });
      });
    });

    // Primary tabs (click + ArrowLeft/ArrowRight + compact < / > buttons + mobile swipe)
    var workspaceSection = $('workspace-section');
    var tabButtons = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
    function stepTab(delta) {
      var idx = tabButtons.findIndex(function (b) { return b.dataset.tab === state.activeTab; });
      var nextIdx = idx + delta;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < tabButtons.length) {
        switchTab(tabButtons[nextIdx].dataset.tab, delta > 0 ? 'next' : 'prev');
        return true;
      }
      return false;
    }
    var tabPrevBtn = $('tab-nav-prev');
    var tabNextBtn = $('tab-nav-next');
    if (tabPrevBtn) {
      tabPrevBtn.addEventListener('click', function () {
        stepTab(-1);
      });
    }
    if (tabNextBtn) {
      tabNextBtn.addEventListener('click', function () {
        stepTab(1);
      });
    }
    syncTabNavArrows();
    tabButtons.forEach(function (btn, idx) {
      btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
      btn.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          var next = tabButtons[(idx + 1) % tabButtons.length];
          next.focus();
          switchTab(next.dataset.tab);
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          var prev = tabButtons[(idx - 1 + tabButtons.length) % tabButtons.length];
          prev.focus();
          switchTab(prev.dataset.tab);
        }
      });
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
      if (!workspaceSection || workspaceSection.classList.contains('hidden')) return;
      var target = ev.target && ev.target.nodeType === 1 ? ev.target : null;
      if (target && (target.isContentEditable || (target.closest && target.closest('input, textarea, select, [contenteditable]')))) return;
      var filterModal = $('requests-filter-modal');
      if (filterModal && !filterModal.classList.contains('hidden')) return;
      var findingsMenu = $('findings-filter-menu');
      if (findingsMenu && !findingsMenu.classList.contains('hidden')) return;
      if (document.querySelector('[data-compact-panel].is-modal-open')) return;
      var drawer = $('request-drawer');
      if (drawer && !drawer.classList.contains('hidden') && drawer.classList.contains('is-popout')) return;
      if (stepTab(ev.key === 'ArrowRight' ? 1 : -1)) ev.preventDefault();
    });

    // Mobile horizontal swipe between primary tabs (touch + pointer/mouse drag)
    if (workspaceSection) {
      var swipeState = null;
      var supportsPointer = typeof window.PointerEvent === 'function';

      function isOverlayOpenForSwipe() {
        var drawer = $('request-drawer');
        if (drawer && !drawer.classList.contains('hidden')) return true;
        var filterModal = $('requests-filter-modal');
        if (filterModal && !filterModal.classList.contains('hidden')) return true;
        var findingsMenu = $('findings-filter-menu');
        if (findingsMenu && !findingsMenu.classList.contains('hidden')) return true;
        if (document.querySelector('[data-compact-panel].is-modal-open')) return true;
        return false;
      }

      function findHorizontalScrollAncestor(target) {
        var el = target && target.nodeType === 1 ? target : (target ? target.parentElement : null);
        while (el && el !== workspaceSection) {
          if (el.scrollWidth > el.clientWidth + 2) {
            var ox = window.getComputedStyle(el).overflowX;
            if (ox === 'auto' || ox === 'scroll') return el;
          }
          el = el.parentElement;
        }
        return null;
      }

      function startSwipe(clientX, clientY, target, pointerId) {
        swipeState = null;
        if (!mobileTabsMedia.matches) return;
        if (workspaceSection.classList.contains('hidden')) return;
        if (isOverlayOpenForSwipe()) return;
        if (target && target.closest && target.closest('input, textarea, select, option')) return;
        var scrollEl = findHorizontalScrollAncestor(target);
        swipeState = {
          pointerId: pointerId,
          startX: clientX,
          startY: clientY,
          startTime: Date.now(),
          scrollEl: scrollEl,
          startScrollLeft: scrollEl ? scrollEl.scrollLeft : 0,
          aborted: false
        };
      }

      function moveSwipe(clientX, clientY, pointerId) {
        if (!swipeState || swipeState.aborted) return;
        if (pointerId !== null && swipeState.pointerId !== pointerId) return;
        var dx = clientX - swipeState.startX;
        var dy = clientY - swipeState.startY;
        if (Math.abs(dy) > 15 && Math.abs(dy) > Math.abs(dx)) {
          swipeState.aborted = true;
        }
      }

      function endSwipe(clientX, clientY, pointerId) {
        var st = swipeState;
        if (st && pointerId !== null && st.pointerId !== pointerId) return;
        swipeState = null;
        if (!st || st.aborted) return;
        var dx = clientX - st.startX;
        var dy = clientY - st.startY;
        var elapsed = Date.now() - st.startTime;
        if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.4 || elapsed > 800) return;
        if (window.getSelection && window.getSelection().toString()) return;
        if (st.scrollEl) {
          if (Math.abs(st.scrollEl.scrollLeft - st.startScrollLeft) > 2) return;
          if (dx < 0 && st.startScrollLeft < st.scrollEl.scrollWidth - st.scrollEl.clientWidth - 2) return;
          if (dx > 0 && st.startScrollLeft > 2) return;
        }
        if (dx < 0) {
          stepTab(1);
        } else {
          stepTab(-1);
        }
      }

      if (supportsPointer) {
        workspaceSection.addEventListener('pointerdown', function (ev) {
          if (!ev.isPrimary) return;
          if (ev.pointerType === 'mouse' && ev.button !== 0) return;
          startSwipe(ev.clientX, ev.clientY, ev.target, ev.pointerId);
        }, { passive: true });
        workspaceSection.addEventListener('pointermove', function (ev) {
          moveSwipe(ev.clientX, ev.clientY, ev.pointerId);
        }, { passive: true });
        workspaceSection.addEventListener('pointerup', function (ev) {
          endSwipe(ev.clientX, ev.clientY, ev.pointerId);
        }, { passive: true });
        workspaceSection.addEventListener('pointercancel', function (ev) {
          if (swipeState && swipeState.pointerId === ev.pointerId) swipeState = null;
        }, { passive: true });
      } else {
        workspaceSection.addEventListener('touchstart', function (ev) {
          if (!ev.touches || ev.touches.length !== 1) { swipeState = null; return; }
          startSwipe(ev.touches[0].clientX, ev.touches[0].clientY, ev.target, null);
        }, { passive: true });
        workspaceSection.addEventListener('touchmove', function (ev) {
          if (!ev.touches || ev.touches.length !== 1) { swipeState = null; return; }
          moveSwipe(ev.touches[0].clientX, ev.touches[0].clientY, null);
        }, { passive: true });
        workspaceSection.addEventListener('touchend', function (ev) {
          if (!ev.changedTouches || ev.changedTouches.length !== 1) { swipeState = null; return; }
          endSwipe(ev.changedTouches[0].clientX, ev.changedTouches[0].clientY, null);
        }, { passive: true });
        workspaceSection.addEventListener('touchcancel', function () {
          swipeState = null;
        }, { passive: true });
      }
    }

    // Request filters modal
    $('btn-open-filters').addEventListener('click', openFiltersModal);
    $('btn-close-filters').addEventListener('click', closeFiltersModal);
    $('btn-done-filters').addEventListener('click', closeFiltersModal);
    $('requests-filter-backdrop').addEventListener('click', closeFiltersModal);

    // Request filters
    var searchTimer = null;
    $('filter-search').addEventListener('input', function (ev) {
      state.filters.search = ev.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(applyRequestFiltersAndSort, 120);
    });
    $('filter-method').addEventListener('change', function (ev) {
      state.filters.method = ev.target.value;
      applyRequestFiltersAndSort();
    });
    $('filter-status').addEventListener('change', function (ev) {
      state.filters.status = ev.target.value;
      applyRequestFiltersAndSort();
    });
    $('filter-type').addEventListener('change', function (ev) {
      state.filters.type = ev.target.value;
      applyRequestFiltersAndSort();
    });
    $('filter-host').addEventListener('change', function (ev) {
      state.filters.host = ev.target.value;
      applyRequestFiltersAndSort();
    });
    $('filter-issues-only').addEventListener('change', function (ev) {
      state.filters.issuesOnly = ev.target.checked;
      applyRequestFiltersAndSort();
    });
    $('btn-clear-filters').addEventListener('click', function () {
      resetViewFilters();
      applyRequestFiltersAndSort();
    });
    $('btn-clear-finding-chip').addEventListener('click', function () {
      state.filters.findingId = null;
      state.filters.findingLabel = '';
      state.filters.findingIndices = null;
      applyRequestFiltersAndSort();
    });

    // Sort buttons
    document.querySelectorAll('#requests-table .sort-btn').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        handleSortClick(btn.dataset.sort, ev.shiftKey);
      });
    });

    // Virtual table scroll & row delegation
    var scrollContainer = $('requests-scroll-container');
    scrollContainer.addEventListener('scroll', function () {
      if (state.scrollRaf) return;
      state.scrollRaf = window.requestAnimationFrame(function () {
        state.scrollRaf = null;
        renderVirtualRows();
      });
    });

    $('requests-tbody').addEventListener('click', function (ev) {
      var tr = ev.target.closest('tr.req-row');
      if (!tr) return;
      var entry = findEntryByIndex(parseInt(tr.dataset.entryIndex, 10));
      openDrawerForEntry(entry);
    });
    $('requests-tbody').addEventListener('keydown', function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var tr = ev.target.closest('tr.req-row');
      if (!tr) return;
      ev.preventDefault();
      var entry = findEntryByIndex(parseInt(tr.dataset.entryIndex, 10));
      openDrawerForEntry(entry);
    });

    // Drawer controls
    $('btn-close-drawer').addEventListener('click', closeRequestDrawer);
    if ($('request-drawer-backdrop')) {
      $('request-drawer-backdrop').addEventListener('click', closeRequestDrawer);
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.selectedEntryIndex !== null) {
        closeRequestDrawer();
      }
    });

    document.querySelectorAll('.subtab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.drawerSubtab = btn.dataset.subtab;
        document.querySelectorAll('.subtab-btn').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        if (state.selectedEntryIndex !== null) {
          renderDrawerSubtab(findEntryByIndex(state.selectedEntryIndex));
        }
      });
    });

    // Findings filter dropdown
    var findingsTrigger = $('findings-filter-trigger');
    var findingsMenu = $('findings-filter-menu');
    var findingsDropdown = $('findings-filter-dropdown');
    if (findingsTrigger && findingsMenu) {
      findingsTrigger.addEventListener('click', function () {
        var open = findingsMenu.classList.contains('hidden');
        findingsMenu.classList.toggle('hidden', !open);
        findingsTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', function (ev) {
        if (findingsDropdown && !findingsDropdown.contains(ev.target)) {
          closeFindingsFilterMenu();
        }
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !findingsMenu.classList.contains('hidden')) {
          closeFindingsFilterMenu();
          findingsTrigger.focus();
        }
      });
    }
    document.querySelectorAll('#severity-filter-list .findings-filter-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sev = btn.dataset.sev;
        if (sev === 'all') {
          state.findingSeverities.clear();
        } else {
          if (state.findingSeverities.has(sev)) {
            state.findingSeverities.delete(sev);
          } else {
            state.findingSeverities.add(sev);
          }
          if (state.findingSeverities.size === 4) {
            state.findingSeverities.clear();
          }
        }
        renderFindings();
      });
    });
    var findingsCatsEl = $('findings-filter-cats');
    if (findingsCatsEl) {
      findingsCatsEl.addEventListener('click', function (ev) {
        var btn = ev.target.closest('.findings-filter-item');
        if (!btn) return;
        var cat = btn.dataset.cat;
        if (!cat) {
          state.findingCategories.clear();
        } else if (state.findingCategories.has(cat)) {
          state.findingCategories.delete(cat);
        } else {
          state.findingCategories.add(cat);
        }
        renderFindings();
      });
    }

    // Sanitizer option listeners
    var sanOptIds = [
      'opt-auth-headers', 'opt-cookies', 'opt-query-params', 'opt-req-bodies',
      'opt-drop-req-bodies', 'opt-resp-bodies', 'opt-drop-resp-bodies',
      'opt-pii-patterns', 'opt-ip-addresses', 'opt-server-ip', 'opt-user-agent',
      'opt-vendor-fields', 'opt-typed-tokens'
    ];
    sanOptIds.forEach(function (id) {
      $(id).addEventListener('change', computeSanitizePreview);
    });

    var customTimer = null;
    ['opt-custom-headers', 'opt-custom-params', 'opt-custom-patterns'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        clearTimeout(customTimer);
        state.sanitizeResult = null;
        customTimer = setTimeout(computeSanitizePreview, 200);
      });
    });

    $('btn-download-sanitized').addEventListener('click', function () {
      if (!state.originalRaw) return;
      if (!state.sanitizeResult) computeSanitizePreview();
      var filename = HarSanitize.makeSanitizedFileName(state.fileName);
      var json = JSON.stringify(state.sanitizeResult.sanitizedHar, null, 2);
      HarExport.downloadTextFile(json, filename, 'application/json;charset=utf-8');
      showAlert('Downloaded ' + filename + ' (' + state.sanitizeResult.report.totalRedactions + ' redactions applied).', 'ok');
    });

    $('btn-inspect-sanitized').addEventListener('click', switchToSanitizedView);

    // Export controls
    document.querySelectorAll('[data-export-fmt]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.exportFormat = btn.dataset.exportFmt;
        document.querySelectorAll('[data-export-fmt]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderExportPreview();
      });
    });

    $('chk-export-sanitize').addEventListener('change', function (e) {
      state.exportSanitize = Boolean(e.target.checked);
      renderExportPreview();
    });

    function copyExportSummary(onSuccess) {
      if (!state.parsed) return;
      var text = HarExport.buildSummary(state.parsed, state.analysis, state.exportFormat, {
        sanitize: state.exportSanitize
      });
      HarExport.copyToClipboard(text).then(onSuccess).catch(function () {
        showAlert('Could not access clipboard. You can select and copy the preview text manually.', 'warn');
      });
    }

    $('btn-copy-summary').addEventListener('click', function () {
      copyExportSummary(function () {
        var btn = $('btn-copy-summary');
        btn.textContent = 'Copied!';
        setTimeout(function () { btn.textContent = 'Copy to Clipboard'; }, 1800);
      });
    });

    var copyIconBtn = $('btn-copy-summary-icon');
    var copyIconTimer = null;
    if (copyIconBtn) {
      copyIconBtn.addEventListener('click', function () {
        copyExportSummary(function () {
          var paper = copyIconBtn.querySelector('.icon-copy-paper');
          var check = copyIconBtn.querySelector('.icon-copy-check');
          copyIconBtn.classList.add('is-copied');
          copyIconBtn.setAttribute('aria-label', 'Copied!');
          copyIconBtn.setAttribute('title', 'Copied!');
          if (paper) paper.classList.add('hidden');
          if (check) check.classList.remove('hidden');
          clearTimeout(copyIconTimer);
          copyIconTimer = setTimeout(function () {
            copyIconBtn.classList.remove('is-copied');
            copyIconBtn.setAttribute('aria-label', 'Copy summary to clipboard');
            copyIconBtn.setAttribute('title', 'Copy summary to clipboard');
            if (paper) paper.classList.remove('hidden');
            if (check) check.classList.add('hidden');
          }, 1800);
        });
      });
    }

    $('btn-download-summary').addEventListener('click', function () {
      if (!state.parsed) return;
      var text = HarExport.buildSummary(state.parsed, state.analysis, state.exportFormat, {
        sanitize: state.exportSanitize
      });
      var filename = HarExport.makeSummaryFileName(state.parsed.fileName, state.exportFormat);
      var mime = state.exportFormat === 'json'
        ? 'application/json;charset=utf-8'
        : (state.exportFormat === 'markdown' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8');
      HarExport.downloadTextFile(text, filename, mime);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
