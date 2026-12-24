/* ==========================================================================
   apps/system/app-manager/app-manager.js — Built-in Manager UI
   Install, inspect, launch, uninstall .zip / .html applications, and manage
   encrypted user profiles (Export / Recovery / Import).
   ========================================================================== */
(function (root) {
  'use strict';

  function defaultFormatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function buildView(ctx) {
    const options = ctx || {};
    const formatBytes = typeof options.formatBytes === 'function' ? options.formatBytes : defaultFormatBytes;
    const getApps = typeof options.getApps === 'function' ? options.getApps : function () { return []; };
    const getBuiltinSlugs = typeof options.getBuiltinSlugs === 'function' ? options.getBuiltinSlugs : function () { return []; };
    const launchApp = typeof options.launchApp === 'function' ? options.launchApp : function () {};
    const isAppHidden = typeof options.isAppHidden === 'function' ? options.isAppHidden : function () { return false; };
    const onToggleHidden = typeof options.onToggleHidden === 'function' ? options.onToggleHidden : async function () {};
    const onUninstallApp = typeof options.onUninstallApp === 'function' ? options.onUninstallApp : async function () {};
    const onUninstallAll = typeof options.onUninstallAll === 'function' ? options.onUninstallAll : async function () {};
    const notifyAppsChanged = typeof options.notifyAppsChanged === 'function' ? options.notifyAppsChanged : function () {};

    let activeTab = 'installed';
    let currentInspection = null;
    let statusBannerText = '';
    let statusBannerKind = 'info';
    let destroyed = false;
    let inspecting = false;

    const rootEl = el('div', 'app-manager-view');

    /* -- Tab Bar -- */
    const tabList = el('div', 'am-tabs');
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Manager Sections');

    const tabs = {};
    const panels = {};

    [
      { id: 'installed', label: 'Installed' },
      { id: 'install', label: 'Install (.zip / .html)' },
      { id: 'storage', label: 'Storage' },
      { id: 'profile', label: 'Profile' }
    ].forEach(function (def) {
      const btn = el('button', 'am-tab', def.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-am-tab', def.id);
      btn.setAttribute('aria-selected', def.id === activeTab ? 'true' : 'false');
      btn.addEventListener('click', function () {
        setTab(def.id);
      });
      tabs[def.id] = btn;
      tabList.appendChild(btn);

      const panel = el('div', 'am-panel');
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('data-am-panel', def.id);
      panel.hidden = def.id !== activeTab;
      panels[def.id] = panel;
    });

    const banner = el('div', 'am-banner');
    banner.hidden = true;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');

    const bodyWrap = el('div', 'am-panels');
    bodyWrap.appendChild(panels.installed);
    bodyWrap.appendChild(panels.install);
    bodyWrap.appendChild(panels.storage);
    bodyWrap.appendChild(panels.profile);

    rootEl.appendChild(tabList);
    rootEl.appendChild(banner);
    rootEl.appendChild(bodyWrap);

    function capturePanelScroll(panel) {
      const tableWrap = panel ? panel.querySelector('.am-table-wrap') : null;
      return {
        bodyTop: bodyWrap.scrollTop,
        bodyLeft: bodyWrap.scrollLeft,
        tableTop: tableWrap ? tableWrap.scrollTop : 0,
        tableLeft: tableWrap ? tableWrap.scrollLeft : 0
      };
    }

    function restorePanelScroll(panel, saved) {
      if (!saved) return;
      const tableWrap = panel ? panel.querySelector('.am-table-wrap') : null;
      if (tableWrap) {
        tableWrap.scrollTop = saved.tableTop;
        tableWrap.scrollLeft = saved.tableLeft;
      }
      bodyWrap.scrollTop = saved.bodyTop;
      bodyWrap.scrollLeft = saved.bodyLeft;
    }

    function setBanner(text, kind) {
      const activePanel = panels[activeTab];
      const savedScroll = capturePanelScroll(activePanel);
      statusBannerText = text || '';
      statusBannerKind = kind || 'info';
      if (!statusBannerText) {
        banner.hidden = true;
        banner.textContent = '';
        banner.className = 'am-banner';
        restorePanelScroll(activePanel, savedScroll);
        return;
      }
      banner.hidden = false;
      banner.className = 'am-banner am-banner-' + statusBannerKind;
      banner.textContent = statusBannerText;
      restorePanelScroll(activePanel, savedScroll);
    }

    function setTab(id) {
      if (!panels[id]) return;
      activeTab = id;
      Object.keys(tabs).forEach(function (k) {
        const selected = k === id;
        tabs[k].setAttribute('aria-selected', selected ? 'true' : 'false');
        tabs[k].classList.toggle('is-active', selected);
        panels[k].hidden = !selected;
      });
      if (id === 'storage') {
        renderStorage();
      } else if (id === 'installed') {
        renderInstalled();
      } else if (id === 'profile') {
        renderProfile();
      }
    }

    /* ------------------------------------------------------------------------
       Tab 1: Installed
       ------------------------------------------------------------------------ */

    function renderInstalled() {
      const panel = panels.installed;
      const savedScroll = capturePanelScroll(panel);
      panel.textContent = '';

      const apps = getApps().slice();
      const installedApps = apps.filter(function (a) { return a.source === 'INSTALLED'; });
      const builtinApps = apps.filter(function (a) { return a.source !== 'INSTALLED'; });

      const ordered = installedApps.sort(function (a, b) {
        return String(a.title || a.slug).localeCompare(String(b.title || b.slug));
      }).concat(builtinApps.sort(function (a, b) {
        return String(a.title || a.slug).localeCompare(String(b.title || b.slug));
      }));

      if (ordered.length === 0) {
        panel.appendChild(el('div', 'apps-empty mono', 'No applications registered.'));
        return;
      }

      const tableWrap = el('div', 'table-scroll am-table-wrap');
      const table = document.createElement('table');
      table.className = 'inspector-table am-table';
      table.setAttribute('border', '1');
      table.setAttribute('cellpadding', '4');
      table.setAttribute('cellspacing', '0');

      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['Application', 'Version', 'Size', 'Source', 'Actions'].forEach(function (label) {
        hr.appendChild(el('th', null, label));
      });
      thead.appendChild(hr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      ordered.forEach(function (app) {
        const isInstalled = app.source === 'INSTALLED';
        const hidden = Boolean(isAppHidden(app.slug));
        const tr = document.createElement('tr');
        if (hidden) tr.classList.add('is-hidden');

        const nameCell = document.createElement('td');
        nameCell.appendChild(el('strong', 'am-app-name', app.title || app.slug));
        nameCell.appendChild(document.createTextNode(' '));
        nameCell.appendChild(el('code', 'am-app-slug mono', app.slug));
        tr.appendChild(nameCell);

        const verCell = el('td', 'mono', isInstalled ? (app.version || '1.0.0') : 'Built-in');
        tr.appendChild(verCell);

        const sizeVal = typeof app.folderBytes === 'number'
          ? formatBytes(app.folderBytes)
          : (typeof app.entryBytes === 'number' ? formatBytes(app.entryBytes) : '--');
        tr.appendChild(el('td', 'mono', sizeVal));

        const srcCell = document.createElement('td');
        srcCell.appendChild(el(
          'span',
          'retro-tag ' + (isInstalled ? 'am-badge-installed' : 'am-badge-builtin'),
          isInstalled ? 'Installed' : 'Built-in'
        ));
        if (hidden) {
          srcCell.appendChild(document.createTextNode(' '));
          srcCell.appendChild(el('span', 'retro-tag am-badge-hidden', 'Hidden'));
        }
        tr.appendChild(srcCell);

        const actCell = el('td', 'am-actions-cell');
        const launchBtn = el('button', 'retro-btn retro-btn-sm', 'Launch');
        launchBtn.type = 'button';
        launchBtn.addEventListener('click', function () {
          const savedScroll = capturePanelScroll(panels.installed);
          launchApp(app.slug);
          restorePanelScroll(panels.installed, savedScroll);
          requestAnimationFrame(function () {
            if (!destroyed) restorePanelScroll(panels.installed, savedScroll);
          });
        });
        actCell.appendChild(launchBtn);

        const isProtectedSystem = (
          app.slug === 'shell' ||
          app.slug === 'manager' ||
          app.slug === 'app-manager' ||
          app.slug === 'statistics' ||
          app.slug === 'files' ||
          app.slug === 'mobile'
        );

        const hideBtn = el(
          'button',
          'retro-btn retro-btn-sm am-hide-btn' + (hidden ? ' is-hidden' : ''),
          hidden ? 'Unhide' : 'Hide'
        );
        hideBtn.type = 'button';
        hideBtn.setAttribute('aria-pressed', hidden ? 'true' : 'false');
        if (isProtectedSystem) {
          hideBtn.disabled = true;
          hideBtn.title = 'System management apps cannot be hidden';
        } else {
          hideBtn.title = hidden
            ? 'Show this app elsewhere on the system'
            : 'Hide this app everywhere except Manager and Statistics';
          hideBtn.addEventListener('click', async function () {
            const savedScroll = capturePanelScroll(panels.installed);
            hideBtn.disabled = true;
            try {
              const nextHidden = !Boolean(isAppHidden(app.slug));
              await onToggleHidden(app.slug, nextHidden);
              if (!destroyed) {
                setBanner(
                  nextHidden
                    ? 'Hidden "' + (app.title || app.slug) + '"'
                    : (app.title || app.slug) + ' made visible',
                  'info'
                );
                renderInstalled();
                restorePanelScroll(panels.installed, savedScroll);
                requestAnimationFrame(function () {
                  if (!destroyed) restorePanelScroll(panels.installed, savedScroll);
                });
              }
            } catch (err) {
              if (!destroyed) {
                setBanner('Could not update visibility: ' + (err && err.message ? err.message : String(err)), 'error');
                hideBtn.disabled = false;
                restorePanelScroll(panels.installed, savedScroll);
              }
            }
          });
        }
        actCell.appendChild(hideBtn);

        const removeBtn = el('button', 'retro-btn retro-btn-sm' + ((isInstalled && !isProtectedSystem) ? ' am-danger-btn' : ''), 'Uninstall');
        removeBtn.type = 'button';
        if (!isInstalled || isProtectedSystem) {
          removeBtn.disabled = true;
          removeBtn.title = isProtectedSystem
            ? 'System management apps cannot be uninstalled'
            : 'Built-in applications cannot be uninstalled';
        } else {
          removeBtn.addEventListener('click', async function () {
            const savedScroll = capturePanelScroll(panels.installed);
            const confirmed = window.confirm(
              'Uninstall "' + (app.title || app.slug) + '" (' + app.slug + ')?\n' +
              'This removes its stored files, closes its window, and clears its usage statistics.'
            );
            if (!confirmed) {
              restorePanelScroll(panels.installed, savedScroll);
              return;
            }
            removeBtn.disabled = true;
            try {
              await onUninstallApp(app.slug);
              if (!destroyed) {
                setBanner('Uninstalled "' + (app.title || app.slug) + '".', 'info');
                renderInstalled();
                restorePanelScroll(panels.installed, savedScroll);
                if (activeTab === 'storage') renderStorage();
                requestAnimationFrame(function () {
                  if (!destroyed) restorePanelScroll(panels.installed, savedScroll);
                });
              }
            } catch (err) {
              if (!destroyed) {
                setBanner('Uninstall failed: ' + (err && err.message ? err.message : String(err)), 'error');
                removeBtn.disabled = false;
                restorePanelScroll(panels.installed, savedScroll);
              }
            }
          });
        }
        actCell.appendChild(removeBtn);

        tr.appendChild(actCell);
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      panel.appendChild(tableWrap);
      restorePanelScroll(panel, savedScroll);
    }

    /* ------------------------------------------------------------------------
       Tab 2: Install (.zip / .html)
       ------------------------------------------------------------------------ */

    const dropzone = el('div', 'am-dropzone');
    dropzone.setAttribute('tabindex', '0');
    dropzone.setAttribute('role', 'button');
    dropzone.setAttribute('aria-label', 'Drop a .zip or .html application file here or click to choose one');

    const dzTitle = el('div', 'am-dropzone-title', 'Drop a .zip or .html application here');
    const dzHintLines = [
      'Required Layout (.zip): <app-name>/*.html (e.g. index.html), or a single .html file',
      'Allowed file extensions (.zip): .js, .html, .xml, .css, .txt, .svg, .png, .json, .jpg',
      'Max File Size: 25 MB .zip, or 50 MB uncompressed / .html',
      'Max Files: 1,000'
    ].map(function (line) {
      return el('div', 'am-dropzone-hint mono', line);
    });
    const dzSandbox = el('div', 'am-dropzone-hint mono');
    dzSandbox.appendChild(
      el('em', '', 'The app is sandboxed so it has no network or host storage.')
    );

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.zip,.html,application/zip,text/html';
    fileInput.className = 'am-file-input';
    fileInput.hidden = true;

    const chooseBtn = el('button', 'retro-btn', 'Choose File (.zip / .html)...');
    chooseBtn.type = 'button';
    chooseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      fileInput.value = '';
      fileInput.click();
    });

    dropzone.appendChild(dzTitle);
    dropzone.appendChild(chooseBtn);
    dzHintLines.forEach(function (node) {
      dropzone.appendChild(node);
    });
    dropzone.appendChild(dzSandbox);
    dropzone.appendChild(fileInput);

    const reportContainer = el('div', 'am-report');
    reportContainer.hidden = true;

    panels.install.appendChild(dropzone);
    panels.install.appendChild(reportContainer);

    function clearReport() {
      currentInspection = null;
      reportContainer.textContent = '';
      reportContainer.hidden = true;
      fileInput.value = '';
    }

    function renderFileList(title, items, fmtFn, cssClass) {
      if (!items || items.length === 0) return null;
      const box = el('div', 'am-report-section ' + (cssClass || ''));
      const hdr = el('div', 'am-report-section-title mono', title + ' (' + items.length + ')');
      box.appendChild(hdr);
      const ul = el('ul', 'am-file-list mono');
      const limit = 200;
      items.slice(0, limit).forEach(function (item) {
        ul.appendChild(el('li', null, fmtFn(item)));
      });
      if (items.length > limit) {
        ul.appendChild(el('li', 'am-muted', '... and ' + (items.length - limit) + ' more'));
      }
      box.appendChild(ul);
      return box;
    }

    function renderInspectionReport(report, fileName) {
      reportContainer.textContent = '';
      reportContainer.hidden = false;

      const header = el('div', 'am-report-header');
      header.appendChild(el('strong', null, 'Validation Report: ' + fileName));
      header.appendChild(el(
        'span',
        'retro-tag ' + (report.ok ? 'am-badge-installed' : 'am-badge-error'),
        report.ok ? (report.alreadyInstalled ? 'Ready (Replace)' : 'Valid Package') : 'Rejected'
      ));
      reportContainer.appendChild(header);

      if (report.errors && report.errors.length > 0) {
        const errBox = el('div', 'am-error-box');
        errBox.appendChild(el('strong', null, 'Cannot install this package:'));
        const errList = el('ul');
        report.errors.forEach(function (msg) {
          errList.appendChild(el('li', null, msg));
        });
        errBox.appendChild(errList);
        reportContainer.appendChild(errBox);
      }

      if (report.slug) {
        const metaTable = document.createElement('table');
        metaTable.className = 'inspector-table am-meta-table';
        metaTable.setAttribute('border', '1');
        metaTable.setAttribute('cellpadding', '3');
        metaTable.setAttribute('cellspacing', '0');
        const tbody = document.createElement('tbody');
        [
          ['Name', report.name || report.slug],
          ['Slug', report.slug],
          ['Version', report.version || '1.0.0'],
          ['Entry', report.entry || 'index.html'],
          ['Files', String(report.fileCount)],
          ['Size', formatBytes(report.totalBytes)],
          ['Icon', report.iconPath || 'Default'],
          ['Description', report.description || '--']
        ].forEach(function (pair) {
          const tr = document.createElement('tr');
          tr.appendChild(el('th', null, pair[0]));
          tr.appendChild(el('td', 'mono', pair[1]));
          tbody.appendChild(tr);
        });
        metaTable.appendChild(tbody);
        reportContainer.appendChild(metaTable);
      }

      if (report.ok) {
        const warn = el(
          'div',
          'am-security-note',
          'Security notice: JavaScript inside this package will run inside a sandboxed iframe ' +
          '(allow-scripts allow-forms allow-modals allow-popups, no allow-same-origin, no outbound network access).'
        );
        reportContainer.appendChild(warn);
      }

      const listsWrap = el('div', 'am-report-lists');
      const rejectedList = renderFileList(
        'Rejected Files',
        report.rejected,
        function (item) { return item.path + ' — ' + item.reason; },
        'is-rejected'
      );
      const skippedList = renderFileList(
        'Skipped Files',
        report.skipped,
        function (item) { return item.path + ' — ' + item.reason; },
        'is-skipped'
      );
      const acceptedList = renderFileList(
        'Accepted Files',
        report.accepted,
        function (item) { return item.path + ' (' + formatBytes(item.sizeBytes) + ')'; },
        'is-accepted'
      );
      if (rejectedList) listsWrap.appendChild(rejectedList);
      if (skippedList) listsWrap.appendChild(skippedList);
      if (acceptedList) listsWrap.appendChild(acceptedList);
      reportContainer.appendChild(listsWrap);

      const actions = el('div', 'am-report-actions');
      const installBtn = el(
        'button',
        'retro-btn am-primary-btn',
        report.alreadyInstalled ? 'Replace Installed App' : 'Install App'
      );
      installBtn.type = 'button';
      installBtn.disabled = !report.ok;
      installBtn.addEventListener('click', async function () {
        if (!currentInspection || !currentInspection.ok) return;
        installBtn.disabled = true;
        cancelBtn.disabled = true;
        installBtn.textContent = 'Installing...';
        try {
          const rec = await root.AppStore.installFromInspection(currentInspection);
          if (destroyed) return;
          clearReport();
          notifyAppsChanged();
          setBanner('Installed "' + (rec.name || rec.slug) + '" (' + rec.fileCount + ' files, ' + formatBytes(rec.sizeBytes) + ').', 'success');
          setTab('installed');
        } catch (err) {
          if (destroyed) return;
          setBanner('Install failed: ' + (err && err.message ? err.message : String(err)), 'error');
          installBtn.disabled = false;
          cancelBtn.disabled = false;
          installBtn.textContent = report.alreadyInstalled ? 'Replace Installed App' : 'Install App';
        }
      });

      const cancelBtn = el('button', 'retro-btn', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () {
        clearReport();
        setBanner('', 'info');
      });

      actions.appendChild(installBtn);
      actions.appendChild(cancelBtn);
      reportContainer.appendChild(actions);
    }

    async function handleImportFile(file) {
      if (!file || inspecting) return;
      if (!root.AppStore) {
        setBanner('AppStore module is not loaded.', 'error');
        return;
      }
      const fileName = file.name || '';
      const isZip = /\.zip$/i.test(fileName);
      const isHtml = /\.html$/i.test(fileName);
      if (!isZip && !isHtml) {
        clearReport();
        setBanner('Please select a .zip archive or .html file.', 'error');
        return;
      }

      inspecting = true;
      setBanner('Inspecting "' + fileName + '"...', 'info');
      reportContainer.hidden = true;
      reportContainer.textContent = '';

      try {
        const installedApps = getApps().filter(function (a) { return a.source === 'INSTALLED'; });
        const installedSlugs = installedApps.map(function (a) { return a.slug; });
        const inspectOpts = {
          builtinSlugs: getBuiltinSlugs(),
          installedSlugs: installedSlugs,
          fileName: fileName
        };
        const report = isHtml
          ? await root.AppStore.inspectHtml(file, inspectOpts)
          : await root.AppStore.inspectZip(file, inspectOpts);
        if (destroyed) return;
        currentInspection = report;
        setBanner('', 'info');
        renderInspectionReport(report, fileName);
      } catch (err) {
        if (destroyed) return;
        currentInspection = null;
        setBanner(
          (isHtml ? 'Could not read HTML file: ' : 'Could not read archive: ') +
          (err && err.message ? err.message : String(err)),
          'error'
        );
      } finally {
        inspecting = false;
      }
    }

    fileInput.addEventListener('change', function () {
      const f = fileInput.files && fileInput.files[0];
      if (f) handleImportFile(f);
    });

    dropzone.addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });

    dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.value = '';
        fileInput.click();
      }
    });

    ['dragenter', 'dragover'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach(function (evName) {
      dropzone.addEventListener(evName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('is-dragover');
      });
    });

    dropzone.addEventListener('drop', function (e) {
      const dt = e.dataTransfer;
      const f = dt && dt.files && dt.files[0];
      if (f) handleImportFile(f);
    });

    /* ------------------------------------------------------------------------
       Tab 3: Storage
       ------------------------------------------------------------------------ */

    async function renderStorage() {
      const panel = panels.storage;
      panel.textContent = '';
      panel.appendChild(el('div', 'apps-empty mono', 'Calculating IndexedDB usage...'));

      if (!root.AppStore) {
        panel.textContent = '';
        panel.appendChild(el('div', 'am-error-box', 'AppStore module is not loaded.'));
        return;
      }

      let summary;
      try {
        summary = await root.AppStore.getStorageSummary();
      } catch (err) {
        if (destroyed) return;
        panel.textContent = '';
        panel.appendChild(el('div', 'am-error-box', 'Storage error: ' + (err && err.message ? err.message : String(err))));
        return;
      }
      if (destroyed) return;

      panel.textContent = '';

      const statsRow = el('div', 'am-storage-stats');
      [
        { label: 'Installed Apps', value: String(summary.appCount) },
        { label: 'Stored Files', value: String(summary.totalFiles) },
        { label: 'Total Size', value: formatBytes(summary.totalBytes) }
      ].forEach(function (s) {
        const card = el('div', 'retro-inset am-stat-card');
        card.appendChild(el('div', 'kpi-label', s.label));
        card.appendChild(el('div', 'kpi-value mono', s.value));
        statsRow.appendChild(card);
      });
      panel.appendChild(statsRow);

      if (summary.items.length === 0) {
        panel.appendChild(el('div', 'apps-empty mono', 'No apps installed.'));
      } else {
        const tableWrap = el('div', 'table-scroll am-table-wrap');
        const table = document.createElement('table');
        table.className = 'inspector-table am-table';
        table.setAttribute('border', '1');
        table.setAttribute('cellpadding', '4');
        table.setAttribute('cellspacing', '0');

        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        ['Application', 'Files', 'Size', 'Share'].forEach(function (label) {
          hr.appendChild(el('th', null, label));
        });
        thead.appendChild(hr);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        summary.items
          .slice()
          .sort(function (a, b) { return b.sizeBytes - a.sizeBytes; })
          .forEach(function (item) {
            const pct = summary.totalBytes > 0 ? Math.round((item.sizeBytes / summary.totalBytes) * 100) : 0;
            const tr = document.createElement('tr');

            const nameCell = document.createElement('td');
            nameCell.appendChild(el('strong', null, item.name));
            nameCell.appendChild(document.createTextNode(' '));
            nameCell.appendChild(el('code', 'am-app-slug mono', item.slug));
            tr.appendChild(nameCell);

            tr.appendChild(el('td', 'mono', String(item.fileCount)));
            tr.appendChild(el('td', 'mono', formatBytes(item.sizeBytes)));

            const shareCell = document.createElement('td');
            const bar = el('div', 'am-storage-bar');
            const fill = el('div', 'am-storage-bar-fill');
            fill.style.width = Math.max(2, pct) + '%';
            bar.appendChild(fill);
            shareCell.appendChild(bar);
            shareCell.appendChild(el('span', 'mono am-storage-pct', pct + '%'));
            tr.appendChild(shareCell);

            tbody.appendChild(tr);
          });

        table.appendChild(tbody);
        tableWrap.appendChild(table);
        panel.appendChild(tableWrap);
      }

      const dangerRow = el('div', 'am-storage-actions');
      const clearAllBtn = el('button', 'retro-btn am-danger-btn', 'Remove All Installed Apps');
      clearAllBtn.type = 'button';
      clearAllBtn.disabled = summary.appCount === 0;
      clearAllBtn.addEventListener('click', async function () {
        const confirmed = window.confirm(
          'Remove ALL ' + summary.appCount + ' installed application(s) and their stored files?\n' +
          'Built-in applications will not be affected.'
        );
        if (!confirmed) return;
        clearAllBtn.disabled = true;
        try {
          await onUninstallAll();
          if (!destroyed) {
            setBanner('Removed all installed applications.', 'info');
            renderStorage();
            renderInstalled();
          }
        } catch (err) {
          if (!destroyed) {
            setBanner('Failed to clear storage: ' + (err && err.message ? err.message : String(err)), 'error');
            clearAllBtn.disabled = false;
          }
        }
      });
      dangerRow.appendChild(clearAllBtn);
      panel.appendChild(dangerRow);
    }

    /* ------------------------------------------------------------------------
       Tab 4: Profile (Export / Recovery / Import)
       ------------------------------------------------------------------------ */

    function renderProfile() {
      const panel = panels.profile;
      panel.textContent = '';

      const session = root.RCSession;
      const profilesApi = root.RCProfiles;
      const secureStore = root.RCSecureStore;
      const loginUI = root.RCLoginUI;

      if (!session || !profilesApi) {
        panel.appendChild(el('div', 'apps-empty mono', 'Profile module unavailable.'));
        return;
      }

      const user = session.getCurrentUser();
      if (!user) {
        const box = el('div', 'retro-inset am-profile-section');
        box.appendChild(el('h3', null, 'Profile'));
        box.appendChild(el('p', 'am-profile-note', 'Sign in to export, import, or manage an encrypted user profile.'));
        const row = el('div', 'am-profile-row');
        const signBtn = el('button', 'retro-btn', 'Sign In...');
        signBtn.type = 'button';
        signBtn.addEventListener('click', async function () {
          if (loginUI) {
            const ok = await loginUI.requireAuthModal({ appTitle: 'Manager — Profile' });
            if (ok && !destroyed) renderProfile();
          }
        });
        row.appendChild(signBtn);
        box.appendChild(row);
        panel.appendChild(box);
        return;
      }

      // Summary card
      const infoCard = el('div', 'retro-inset am-profile-section');
      infoCard.appendChild(el('h3', null, 'Active Profile'));
      const stats = el('div', 'am-profile-grid');
      [
        { label: 'Username', value: user.username },
        { label: 'Created', value: user.createdAt ? user.createdAt.slice(0, 10) : '--' },
        {
          label: 'Encryption',
          value: (user.kdf === 'Argon2id' && user.argon2)
            ? ('Argon2id (' + Math.round(user.argon2.m / 1024) + ' MiB, t=' + user.argon2.t + ') + ML-KEM-512')
            : (Number(user.iterations || 600000).toLocaleString() + ' PBKDF2 + ML-KEM-512')
        },
        { label: 'Last Export', value: user.lastExportAt ? user.lastExportAt.slice(0, 10) : 'Never' }
      ].forEach(function (s) {
        const c = el('div', 'retro-inset am-stat-card');
        c.appendChild(el('div', 'kpi-label', s.label));
        c.appendChild(el('div', 'kpi-value mono', s.value));
        stats.appendChild(c);
      });
      infoCard.appendChild(stats);

      const quickRow = el('div', 'am-profile-row');
      const chpwBtn = el('button', 'retro-btn retro-btn-sm', 'Change Password');
      chpwBtn.type = 'button';
      chpwBtn.addEventListener('click', function () {
        if (loginUI) loginUI.showChangePasswordModal();
      });
      const lockBtn = el('button', 'retro-btn retro-btn-sm', 'Lock');
      lockBtn.type = 'button';
      lockBtn.addEventListener('click', async function () {
        session.lock('manual');
        if (!destroyed) renderProfile();
        if (loginUI) {
          await loginUI.showStartupLogin();
          if (!destroyed) renderProfile();
        }
      });
      const logoutBtn = el('button', 'retro-btn retro-btn-sm', 'Sign Out');
      logoutBtn.type = 'button';
      logoutBtn.addEventListener('click', function () {
        session.logout();
        if (!destroyed) renderProfile();
      });
      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete Profile');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async function () {
        if (loginUI) {
          const deleted = await loginUI.showDeleteProfileModal();
          if (deleted && !destroyed) renderProfile();
        }
      });
      quickRow.appendChild(chpwBtn);
      quickRow.appendChild(lockBtn);
      quickRow.appendChild(logoutBtn);
      quickRow.appendChild(delBtn);
      infoCard.appendChild(quickRow);
      panel.appendChild(infoCard);

      // Export / Recovery File section
      const exportCard = el('div', 'retro-inset am-profile-section');
      exportCard.appendChild(el('h3', null, 'Export Profile / Download Recovery File'));
      exportCard.appendChild(el('p', 'am-profile-note',
        'Exports your encrypted vault and all encrypted records into a single .profile file. ' +
        'No plaintext leaves the browser. Re-enter your password to confirm identity.'
      ));
      const expRow = el('div', 'am-profile-row');
      const expPw = document.createElement('input');
      expPw.type = 'password';
      expPw.className = 'rc-auth-input';
      expPw.placeholder = 'Confirm password';
      expPw.autocomplete = 'current-password';
      expPw.setAttribute('aria-label', 'Confirm password for profile export');
      const expBtn = el('button', 'retro-btn', 'Export Profile (.profile)');
      expBtn.type = 'button';
      const expRecBtn = el('button', 'retro-btn', 'Download Recovery File');
      expRecBtn.type = 'button';

      async function runExport(btn) {
        if (!expPw.value) {
          setBanner('Enter your password to export your profile.', 'error');
          expPw.focus();
          return;
        }
        btn.disabled = true;
        try {
          const res = await profilesApi.exportProfileBundle({
            username: user.username,
            password: expPw.value,
            collectUserDataFn: function (uid) {
              return secureStore ? secureStore.collectEncryptedUserData(uid) : Promise.resolve({ localStorage: {}, indexedDB: {} });
            }
          });
          expPw.value = '';
          if (loginUI && typeof loginUI.triggerDownload === 'function') {
            loginUI.triggerDownload(res.filename, res.text);
          } else {
            const blob = new Blob([res.text], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = res.filename;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          }
          session.refreshProfileMetadata();
          setBanner('Exported ' + res.filename + ' (' + res.keyCount + ' key(s), ' + res.dbCount + ' DB(s)).', 'info');
          if (!destroyed) renderProfile();
        } catch (err) {
          expPw.value = '';
          setBanner('Export failed: ' + (err && err.message ? err.message : String(err)), 'error');
        } finally {
          btn.disabled = false;
        }
      }

      expBtn.addEventListener('click', function () { runExport(expBtn); });
      expRecBtn.addEventListener('click', function () { runExport(expRecBtn); });
      expRow.appendChild(expPw);
      expRow.appendChild(expBtn);
      expRow.appendChild(expRecBtn);
      exportCard.appendChild(expRow);
      panel.appendChild(exportCard);

      // Import section
      const importCard = el('div', 'retro-inset am-profile-section');
      importCard.appendChild(el('h3', null, 'Import Profile'));
      importCard.appendChild(el('p', 'am-profile-note',
        'Validates integrity and password before importing the profile.'
      ));

      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = '.profile,.json,application/json';
      fileInput.setAttribute('aria-label', 'Select .profile file to import');

      const impPw = document.createElement('input');
      impPw.type = 'password';
      impPw.className = 'rc-auth-input';
      impPw.placeholder = 'Profile file password';
      impPw.autocomplete = 'current-password';
      impPw.setAttribute('aria-label', 'Password for imported profile file');

      const modeSelect = document.createElement('select');
      modeSelect.className = 'rc-auth-input';
      modeSelect.setAttribute('aria-label', 'Conflict handling');
      [
        { value: 'create', label: 'Fail if username exists' },
        { value: 'rename', label: 'Import as new name' },
        { value: 'replace', label: 'Replace existing' }
      ].forEach(function (o) {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        modeSelect.appendChild(opt);
      });

      const newNameInput = document.createElement('input');
      newNameInput.type = 'text';
      newNameInput.className = 'rc-auth-input';
      newNameInput.placeholder = 'New username (if renaming)';
      newNameInput.hidden = true;
      modeSelect.addEventListener('change', function () {
        newNameInput.hidden = modeSelect.value !== 'rename';
      });

      const impBtn = el('button', 'retro-btn', 'Import Profile');
      impBtn.type = 'button';

      impBtn.addEventListener('click', async function () {
        const file = fileInput.files && fileInput.files[0];
        if (!file) {
          setBanner('Choose a .profile file first.', 'error');
          return;
        }
        if (!impPw.value) {
          setBanner('Enter the password for the profile file.', 'error');
          impPw.focus();
          return;
        }
        const mode = modeSelect.value;
        if (mode === 'replace' && !window.confirm('Replace the existing profile with data from this file?')) {
          return;
        }
        impBtn.disabled = true;
        try {
          const text = await file.text();
          const res = await profilesApi.importProfileBundle({
            bundleText: text,
            password: impPw.value,
            mode: mode,
            targetUsernameOverride: mode === 'rename' ? newNameInput.value : undefined,
            writeUserDataFn: function (uid, data) {
              return secureStore ? secureStore.writeEncryptedUserData(uid, data) : Promise.resolve({ importedKeys: 0, importedDbs: 0 });
            }
          });
          impPw.value = '';
          fileInput.value = '';
          setBanner(
            'Imported profile "' + res.profile.username + '" (' +
            res.importedKeys + ' key(s), ' + res.importedDbs + ' DB(s)).',
            'info'
          );
          if (!destroyed) renderProfile();
        } catch (err) {
          impPw.value = '';
          setBanner('Import failed: ' + (err && err.message ? err.message : String(err)), 'error');
        } finally {
          impBtn.disabled = false;
        }
      });

      const impRow1 = el('div', 'am-profile-row');
      impRow1.appendChild(fileInput);
      const impRow2 = el('div', 'am-profile-row');
      impRow2.appendChild(impPw);
      impRow2.appendChild(modeSelect);
      impRow2.appendChild(newNameInput);
      impRow2.appendChild(impBtn);
      importCard.appendChild(impRow1);
      importCard.appendChild(impRow2);
      panel.appendChild(importCard);
    }

    // Initial render
    setTab('installed');

    return {
      el: rootEl,
      refresh: function () {
        if (destroyed) return;
        if (activeTab === 'installed') renderInstalled();
        else if (activeTab === 'storage') renderStorage();
        else if (activeTab === 'profile') renderProfile();
      },
      destroy: function () {
        destroyed = true;
      }
    };
  }

  root.AppManagerUI = {
    buildView: buildView
  };
})(typeof window !== 'undefined' ? window : globalThis);
