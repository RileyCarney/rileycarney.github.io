/* ==========================================================================
   apps/system/marketplace/marketplace.js — Built-in Marketplace UI
   Browse, install, and uninstall non-default built-in apps under the user's
   profile, and install custom .zip / .html applications into IndexedDB.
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
    const isDefaultUnhiddenApp = typeof options.isDefaultUnhiddenApp === 'function' ? options.isDefaultUnhiddenApp : function () { return false; };
    const isProtectedSystemApp = typeof options.isProtectedSystemApp === 'function' ? options.isProtectedSystemApp : function () { return false; };
    const isAppHidden = typeof options.isAppHidden === 'function' ? options.isAppHidden : function () { return false; };
    const onToggleHidden = typeof options.onToggleHidden === 'function' ? options.onToggleHidden : async function () {};
    const onUninstallCustom = typeof options.onUninstallCustom === 'function' ? options.onUninstallCustom : async function () {};
    const launchApp = typeof options.launchApp === 'function' ? options.launchApp : function () {};
    const createIcon = typeof options.createIcon === 'function' ? options.createIcon : null;
    const notifyAppsChanged = typeof options.notifyAppsChanged === 'function' ? options.notifyAppsChanged : function () {};
    const stylesApi = options.styles && typeof options.styles === 'object' ? options.styles : null;

    let activeTab = 'apps'; // 'apps' | 'styles'
    let filterText = '';
    let filterMode = 'all'; // 'all' | 'available' | 'installed'
    let styleFilterText = '';
    let styleFilterMode = 'all'; // 'all' | 'builtin' | 'website' | 'active'
    let styleCatalog = [];
    let styleCatalogLoaded = false;
    let styleCatalogLoading = false;
    let styleCatalogError = '';
    let currentInspection = null;
    let destroyed = false;
    let inspecting = false;

    const rootEl = el('div', 'app-manager-view marketplace-view');

    const banner = el('div', 'am-banner');
    banner.hidden = true;
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');

    const bodyWrap = el('div', 'am-panels');
    const browsePanel = el('div', 'am-panel');
    bodyWrap.appendChild(browsePanel);

    let tabsBar = null;
    let tabAppsBtn = null;
    let tabStylesBtn = null;
    let stylesPanel = null;
    let styleCountLabel = null;
    let stylesGridEl = null;

    if (stylesApi) {
      tabsBar = el('div', 'am-tabs');
      tabsBar.setAttribute('role', 'tablist');
      tabsBar.setAttribute('aria-label', 'Marketplace sections');

      tabAppsBtn = el('button', 'am-tab is-active', 'Apps');
      tabAppsBtn.type = 'button';
      tabAppsBtn.setAttribute('role', 'tab');
      tabAppsBtn.setAttribute('aria-selected', 'true');
      tabAppsBtn.addEventListener('click', function () { setTab('apps'); });

      tabStylesBtn = el('button', 'am-tab', 'Styles');
      tabStylesBtn.type = 'button';
      tabStylesBtn.setAttribute('role', 'tab');
      tabStylesBtn.setAttribute('aria-selected', 'false');
      tabStylesBtn.addEventListener('click', function () { setTab('styles'); });

      tabsBar.appendChild(tabAppsBtn);
      tabsBar.appendChild(tabStylesBtn);
      rootEl.appendChild(tabsBar);

      stylesPanel = el('div', 'am-panel');
      stylesPanel.hidden = true;

      const sToolbar = el('div', 'mp-toolbar');
      const sSearchInput = document.createElement('input');
      sSearchInput.type = 'search';
      sSearchInput.className = 'mp-search';
      sSearchInput.placeholder = 'Filter styles by name, category, or #...';
      sSearchInput.setAttribute('aria-label', 'Filter marketplace styles');

      const sFilterSelect = document.createElement('select');
      sFilterSelect.className = 'mp-filter-select';
      sFilterSelect.setAttribute('aria-label', 'Filter styles by source');
      [
        { value: 'all', label: 'All' },
        { value: 'builtin', label: 'Built-in' },
        { value: 'website', label: 'Website Design' },
        { value: 'active', label: 'Active' }
      ].forEach(function (optDef) {
        const opt = document.createElement('option');
        opt.value = optDef.value;
        opt.textContent = optDef.label;
        sFilterSelect.appendChild(opt);
      });

      styleCountLabel = el('span', 'mp-count mono', '');

      const resetStyleBtn = el('button', 'retro-btn retro-btn-sm mp-install-custom-btn', 'Reset Default');
      resetStyleBtn.type = 'button';
      resetStyleBtn.addEventListener('click', function () {
        if (typeof stylesApi.resetDefault === 'function') {
          stylesApi.resetDefault();
          setBanner('Reset style to 1996 Classic.', 'info');
          renderStyles();
        }
      });

      sToolbar.appendChild(sSearchInput);
      sToolbar.appendChild(sFilterSelect);
      sToolbar.appendChild(styleCountLabel);
      sToolbar.appendChild(resetStyleBtn);

      stylesGridEl = el('div', 'mp-grid');
      stylesGridEl.setAttribute('role', 'list');
      stylesGridEl.setAttribute('aria-label', 'Marketplace Styles');

      stylesPanel.appendChild(sToolbar);
      stylesPanel.appendChild(stylesGridEl);
      bodyWrap.appendChild(stylesPanel);

      sSearchInput.addEventListener('input', function () {
        styleFilterText = sSearchInput.value.trim().toLowerCase();
        renderStyles();
      });

      sFilterSelect.addEventListener('change', function () {
        styleFilterMode = sFilterSelect.value || 'all';
        renderStyles();
      });
    }

    rootEl.appendChild(banner);
    rootEl.appendChild(bodyWrap);

    function ensureStyleCatalogLoaded() {
      if (!stylesApi || styleCatalogLoaded || styleCatalogLoading) return;
      if (typeof stylesApi.loadCatalog !== 'function') {
        styleCatalogLoaded = true;
        renderStyles();
        return;
      }
      styleCatalogLoading = true;
      styleCatalogError = '';
      renderStyles();
      Promise.resolve(stylesApi.loadCatalog()).then(function (list) {
        if (destroyed) return;
        styleCatalog = Array.isArray(list) ? list : [];
        styleCatalogLoaded = true;
        styleCatalogLoading = false;
        renderStyles();
      }).catch(function (err) {
        if (destroyed) return;
        styleCatalogError = err && err.message ? err.message : 'Failed to load website-design styles.';
        styleCatalogLoaded = true;
        styleCatalogLoading = false;
        renderStyles();
      });
    }

    function renderStyles() {
      if (!stylesApi || !stylesGridEl || !styleCountLabel) return;
      const activeKey = typeof stylesApi.getActiveKey === 'function' ? stylesApi.getActiveKey() : 'classic';
      const builtins = typeof stylesApi.getBuiltinStyles === 'function' ? stylesApi.getBuiltinStyles() : [];
      const builtinKeys = new Set(builtins.map(function (b) { return b.key; }));

      const all = [];
      builtins.forEach(function (b) {
        all.push(Object.assign({ isBuiltin: true }, b));
      });
      styleCatalog.forEach(function (entry) {
        if (!entry || !entry.key || builtinKeys.has(entry.key)) return;
        all.push(Object.assign({ isBuiltin: false }, entry));
      });

      const visible = all.filter(function (entry) {
        const isActive = entry.key === activeKey;
        if (styleFilterMode === 'builtin' && !entry.isBuiltin) return false;
        if (styleFilterMode === 'website' && entry.isBuiltin) return false;
        if (styleFilterMode === 'active' && !isActive) return false;
        if (!styleFilterText) return true;
        const hay = [
          entry.name || '',
          entry.key || '',
          entry.num ? ('#' + entry.num + ' ' + entry.num) : '',
          entry.category || '',
          entry.archetype || ''
        ].join(' ').toLowerCase();
        return hay.indexOf(styleFilterText) !== -1;
      });

      styleCountLabel.textContent = visible.length + ' / ' + all.length + (styleCatalogLoading ? ' (loading...)' : '');
      stylesGridEl.textContent = '';

      if (styleCatalogLoading && all.length === 0) {
        stylesGridEl.appendChild(el('div', 'apps-empty mono', 'Loading styles catalog...'));
        return;
      }

      if (visible.length === 0) {
        stylesGridEl.appendChild(el('div', 'apps-empty mono', styleCatalogError || 'No styles match your filter.'));
        return;
      }

      const swatchVars = ['--d-bg', '--d-surface', '--d-surface2', '--d-accent', '--d-accent2', '--d-text'];
      visible.forEach(function (entry) {
        const isActive = entry.key === activeKey;
        const card = el('article', 'retro-inset mp-card' + (isActive ? ' is-installed' : ''));
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-mp-style', entry.key);

        const swatches = el('div', 'mp-style-swatches');
        swatches.setAttribute('aria-hidden', 'true');
        const pal = entry.palette || {};
        swatchVars.forEach(function (cssVar) {
          const sw = el('span', 'mp-style-swatch');
          sw.style.backgroundColor = pal[cssVar] || '#ffffff';
          swatches.appendChild(sw);
        });
        card.appendChild(swatches);

        const titleRow = el('div', 'mp-card-title-row');
        titleRow.appendChild(el('strong', 'mp-card-title', entry.name || entry.key));
        if (isActive) {
          titleRow.appendChild(el('span', 'retro-tag am-badge-installed', 'Active'));
        }
        if (entry.isBuiltin) {
          titleRow.appendChild(el('span', 'retro-tag', 'Built-in'));
        } else if (entry.num) {
          titleRow.appendChild(el('span', 'mono mp-card-ver', '#' + entry.num));
        }
        card.appendChild(titleRow);

        const subParts = [];
        if (entry.category) subParts.push(entry.category);
        if (entry.archetype) subParts.push(entry.archetype);
        if (subParts.length > 0) {
          card.appendChild(el('p', 'mp-card-desc mp-style-sub', subParts.join(' · ')));
        }

        const actions = el('div', 'mp-card-actions');
        const applyBtn = el('button', 'retro-btn retro-btn-sm' + (isActive ? '' : ' am-primary-btn'), isActive ? 'Active' : 'Apply');
        applyBtn.type = 'button';
        applyBtn.disabled = isActive;
        applyBtn.addEventListener('click', function () {
          if (typeof stylesApi.applyStyle === 'function') {
            stylesApi.applyStyle(entry);
            setBanner('Applied style "' + (entry.name || entry.key) + '".', 'success');
            renderStyles();
          }
        });
        actions.appendChild(applyBtn);
        card.appendChild(actions);

        stylesGridEl.appendChild(card);
      });

      if (styleCatalogError && all.length > 0) {
        stylesGridEl.appendChild(el('div', 'apps-empty mono', styleCatalogError));
      }
    }

    function setTab(nextTab) {
      if (!stylesApi || !stylesPanel) return;
      activeTab = nextTab === 'styles' ? 'styles' : 'apps';
      const showStyles = activeTab === 'styles';
      browsePanel.hidden = showStyles;
      stylesPanel.hidden = !showStyles;
      if (tabAppsBtn) {
        tabAppsBtn.classList.toggle('is-active', !showStyles);
        tabAppsBtn.setAttribute('aria-selected', String(!showStyles));
      }
      if (tabStylesBtn) {
        tabStylesBtn.classList.toggle('is-active', showStyles);
        tabStylesBtn.setAttribute('aria-selected', String(showStyles));
      }
      if (showStyles) {
        ensureStyleCatalogLoaded();
        renderStyles();
      }
    }

    function setBanner(text, kind) {
      if (!text) {
        banner.hidden = true;
        banner.textContent = '';
        banner.className = 'am-banner';
        return;
      }
      banner.hidden = false;
      banner.className = 'am-banner am-banner-' + (kind || 'info');
      banner.textContent = text;
    }

    /* ------------------------------------------------------------------------
       Marketplace Catalog
       ------------------------------------------------------------------------ */

    const toolbar = el('div', 'mp-toolbar');
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'mp-search';
    searchInput.placeholder = 'Filter marketplace apps...';
    searchInput.setAttribute('aria-label', 'Filter marketplace applications');

    const filterSelect = document.createElement('select');
    filterSelect.className = 'mp-filter-select';
    filterSelect.setAttribute('aria-label', 'Filter by install status');
    [
      { value: 'all', label: 'All' },
      { value: 'available', label: 'Available' },
      { value: 'installed', label: 'Installed' }
    ].forEach(function (optDef) {
      const opt = document.createElement('option');
      opt.value = optDef.value;
      opt.textContent = optDef.label;
      filterSelect.appendChild(opt);
    });

    const countLabel = el('span', 'mp-count mono', '');

    const installCustomBtn = el('button', 'retro-btn retro-btn-sm mp-install-custom-btn', 'Install Custom App');
    installCustomBtn.type = 'button';
    installCustomBtn.addEventListener('click', function () {
      openInstallModal();
    });

    toolbar.appendChild(searchInput);
    toolbar.appendChild(filterSelect);
    toolbar.appendChild(countLabel);
    toolbar.appendChild(installCustomBtn);

    const gridEl = el('div', 'mp-grid');
    gridEl.setAttribute('role', 'list');
    gridEl.setAttribute('aria-label', 'Marketplace Applications');

    browsePanel.appendChild(toolbar);
    browsePanel.appendChild(gridEl);

    searchInput.addEventListener('input', function () {
      filterText = searchInput.value.trim().toLowerCase();
      renderCatalog();
    });

    filterSelect.addEventListener('change', function () {
      filterMode = filterSelect.value || 'all';
      renderCatalog();
    });

    function getCatalogApps() {
      return getApps()
        .filter(function (app) {
          if (!app || !app.slug) return false;
          if (app.source === 'INSTALLED') return true;
          return !isProtectedSystemApp(app.slug) && !isDefaultUnhiddenApp(app.slug);
        })
        .sort(function (a, b) {
          return String(a.title || a.slug).localeCompare(String(b.title || b.slug));
        });
    }

    function renderCatalog() {
      const catalog = getCatalogApps();
      const installedCount = catalog.filter(function (app) {
        return app.source === 'INSTALLED' || !isAppHidden(app.slug);
      }).length;

      const visible = catalog.filter(function (app) {
        const isCustom = app.source === 'INSTALLED';
        const installed = isCustom || !isAppHidden(app.slug);
        if (filterMode === 'available' && installed) return false;
        if (filterMode === 'installed' && !installed) return false;
        if (!filterText) return true;
        const hay = [
          app.title || '',
          app.slug || '',
          app.description || '',
          Array.isArray(app.tags) ? app.tags.join(' ') : ''
        ].join(' ').toLowerCase();
        return hay.indexOf(filterText) !== -1;
      });

      countLabel.textContent = visible.length + ' / ' + catalog.length + ' (' + installedCount + ' installed)';
      gridEl.textContent = '';

      if (catalog.length === 0) {
        gridEl.appendChild(el('div', 'apps-empty mono', 'No marketplace applications discovered.'));
        return;
      }

      if (visible.length === 0) {
        gridEl.appendChild(el('div', 'apps-empty mono', 'No apps match your filter.'));
        return;
      }

      visible.forEach(function (app) {
        const isCustom = app.source === 'INSTALLED';
        const isInstalled = isCustom || !isAppHidden(app.slug);

        const card = el('article', 'retro-inset mp-card' + (isInstalled ? ' is-installed' : ''));
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-mp-slug', app.slug);

        const header = el('div', 'mp-card-head');
        const iconBox = el('div', 'mp-card-icon');
        if (createIcon) {
          iconBox.appendChild(createIcon(app, 28));
        }
        const meta = el('div', 'mp-card-meta');
        const titleRow = el('div', 'mp-card-title-row');
        titleRow.appendChild(el('strong', 'mp-card-title', app.title || app.slug));
        if (isCustom) {
          titleRow.appendChild(el('span', 'retro-tag am-badge-installed', 'Custom'));
          if (app.version) {
            titleRow.appendChild(el('span', 'mono mp-card-ver', 'v' + app.version));
          }
        } else if (isInstalled) {
          titleRow.appendChild(el('span', 'retro-tag am-badge-installed', 'Installed'));
        }
        meta.appendChild(titleRow);

        const actions = el('div', 'mp-card-actions');

        if (!isInstalled) {
          const installBtn = el('button', 'retro-btn retro-btn-sm am-primary-btn', 'Install');
          installBtn.type = 'button';
          installBtn.addEventListener('click', async function () {
            installBtn.disabled = true;
            try {
              await onToggleHidden(app.slug, false);
              if (!destroyed) {
                setBanner('Installed "' + (app.title || app.slug) + '" to your profile.', 'success');
                renderCatalog();
              }
            } catch (err) {
              if (!destroyed) {
                setBanner('Could not install: ' + (err && err.message ? err.message : String(err)), 'error');
                installBtn.disabled = false;
              }
            }
          });
          actions.appendChild(installBtn);
        } else {
          const openBtn = el('button', 'retro-btn retro-btn-sm', 'Open');
          openBtn.type = 'button';
          openBtn.addEventListener('click', function () {
            launchApp(app.slug);
          });
          actions.appendChild(openBtn);

          const uninstallBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Uninstall');
          uninstallBtn.type = 'button';
          uninstallBtn.addEventListener('click', async function () {
            if (isCustom) {
              const confirmed = window.confirm(
                'Uninstall custom app "' + (app.title || app.slug) + '" (' + app.slug + ')?\n' +
                'This removes its stored files, closes its window, and clears its usage statistics.'
              );
              if (!confirmed) return;
              uninstallBtn.disabled = true;
              try {
                await onUninstallCustom(app.slug);
                if (!destroyed) {
                  setBanner('Uninstalled "' + (app.title || app.slug) + '".', 'info');
                  renderCatalog();
                }
              } catch (err) {
                if (!destroyed) {
                  setBanner('Uninstall failed: ' + (err && err.message ? err.message : String(err)), 'error');
                  uninstallBtn.disabled = false;
                }
              }
            } else {
              uninstallBtn.disabled = true;
              try {
                await onToggleHidden(app.slug, true);
                if (!destroyed) {
                  setBanner('Uninstalled "' + (app.title || app.slug) + '" from your profile.', 'info');
                  renderCatalog();
                }
              } catch (err) {
                if (!destroyed) {
                  setBanner('Could not uninstall: ' + (err && err.message ? err.message : String(err)), 'error');
                  uninstallBtn.disabled = false;
                }
              }
            }
          });
          actions.appendChild(uninstallBtn);
        }

        meta.appendChild(actions);

        header.appendChild(iconBox);
        header.appendChild(meta);
        card.appendChild(header);

        const desc = el('p', 'mp-card-desc', app.description || 'No description available.');
        card.appendChild(desc);

        gridEl.appendChild(card);
      });
    }

    /* ------------------------------------------------------------------------
       Install Custom App Popup Modal (.zip / .html)
       ------------------------------------------------------------------------ */

    const modalBackdrop = el('div', 'mp-modal-backdrop');
    modalBackdrop.hidden = true;

    const modalDialog = el('div', 'mp-modal-dialog');
    modalDialog.setAttribute('role', 'dialog');
    modalDialog.setAttribute('aria-modal', 'true');
    modalDialog.setAttribute('aria-label', 'Install Custom App');

    const modalTitlebar = el('div', 'retro-titlebar mp-modal-titlebar');
    const modalTitleLeft = el('div', 'retro-titlebar-left');
    modalTitleLeft.appendChild(el('span', 'retro-titlebar-title', 'Install Custom App (.zip / .html)'));
    const modalCloseBtn = el('button', 'win-ctrl-btn mp-modal-close', '×');
    modalCloseBtn.type = 'button';
    modalCloseBtn.setAttribute('aria-label', 'Close Install Custom App dialog');
    modalTitlebar.appendChild(modalTitleLeft);
    modalTitlebar.appendChild(modalCloseBtn);

    const modalBody = el('div', 'mp-modal-body');

    const modalBanner = el('div', 'am-banner');
    modalBanner.hidden = true;
    modalBanner.setAttribute('role', 'status');
    modalBanner.setAttribute('aria-live', 'polite');

    function setModalBanner(text, kind) {
      if (!text) {
        modalBanner.hidden = true;
        modalBanner.textContent = '';
        modalBanner.className = 'am-banner';
        return;
      }
      modalBanner.hidden = false;
      modalBanner.className = 'am-banner am-banner-' + (kind || 'info');
      modalBanner.textContent = text;
    }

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

    const chooseBtn = el('button', 'retro-btn', 'Browse (.zip / .html)...');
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

    modalBody.appendChild(modalBanner);
    modalBody.appendChild(dropzone);
    modalBody.appendChild(reportContainer);
    modalDialog.appendChild(modalTitlebar);
    modalDialog.appendChild(modalBody);
    modalBackdrop.appendChild(modalDialog);
    rootEl.appendChild(modalBackdrop);

    function openInstallModal() {
      setModalBanner('', 'info');
      modalBackdrop.hidden = false;
      chooseBtn.focus();
    }

    function closeInstallModal() {
      modalBackdrop.hidden = true;
      setModalBanner('', 'info');
      clearReport();
      installCustomBtn.focus();
    }

    modalCloseBtn.addEventListener('click', closeInstallModal);
    modalBackdrop.addEventListener('click', function (e) {
      if (e.target === modalBackdrop) closeInstallModal();
    });
    modalDialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeInstallModal();
      }
    });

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
          closeInstallModal();
          notifyAppsChanged();
          setBanner('Installed "' + (rec.name || rec.slug) + '" (' + rec.fileCount + ' files, ' + formatBytes(rec.sizeBytes) + ').', 'success');
          renderCatalog();
        } catch (err) {
          if (destroyed) return;
          setModalBanner('Install failed: ' + (err && err.message ? err.message : String(err)), 'error');
          installBtn.disabled = false;
          cancelBtn.disabled = false;
          installBtn.textContent = report.alreadyInstalled ? 'Replace Installed App' : 'Install App';
        }
      });

      const cancelBtn = el('button', 'retro-btn', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () {
        clearReport();
        setModalBanner('', 'info');
      });

      actions.appendChild(installBtn);
      actions.appendChild(cancelBtn);
      reportContainer.appendChild(actions);
    }

    async function handleImportFile(file) {
      if (!file || inspecting) return;
      if (!root.AppStore) {
        setModalBanner('AppStore module is not loaded.', 'error');
        return;
      }
      const fileName = file.name || '';
      const isZip = /\.zip$/i.test(fileName);
      const isHtml = /\.html$/i.test(fileName);
      if (!isZip && !isHtml) {
        clearReport();
        setModalBanner('Please select a .zip archive or .html file.', 'error');
        return;
      }

      inspecting = true;
      setModalBanner('Inspecting "' + fileName + '"...', 'info');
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
        setModalBanner('', 'info');
        renderInspectionReport(report, fileName);
      } catch (err) {
        if (destroyed) return;
        currentInspection = null;
        setModalBanner(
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

    // Initial render
    renderCatalog();

    return {
      el: rootEl,
      setTab: setTab,
      refresh: function () {
        if (destroyed) return;
        renderCatalog();
        if (stylesApi && (styleCatalogLoaded || activeTab === 'styles')) {
          renderStyles();
        }
      },
      destroy: function () {
        destroyed = true;
      }
    };
  }

  root.MarketplaceUI = {
    buildView: buildView
  };
})(typeof window !== 'undefined' ? window : globalThis);
