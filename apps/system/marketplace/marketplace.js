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

  function createPlusIconSvg(size) {
    const px = String(size || 14);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const v = document.createElementNS(ns, 'rect');
    v.setAttribute('x', '7');
    v.setAttribute('y', '2');
    v.setAttribute('width', '2');
    v.setAttribute('height', '12');
    v.setAttribute('fill', 'currentColor');
    const h = document.createElementNS(ns, 'rect');
    h.setAttribute('x', '2');
    h.setAttribute('y', '7');
    h.setAttribute('width', '12');
    h.setAttribute('height', '2');
    h.setAttribute('fill', 'currentColor');
    svg.appendChild(v);
    svg.appendChild(h);
    return svg;
  }

  function createMinusIconSvg(size) {
    const px = String(size || 14);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const h = document.createElementNS(ns, 'rect');
    h.setAttribute('x', '2');
    h.setAttribute('y', '7');
    h.setAttribute('width', '12');
    h.setAttribute('height', '2');
    h.setAttribute('fill', 'currentColor');
    svg.appendChild(h);
    return svg;
  }

  function createForAllIconSvg(size) {
    const px = String(size || 14);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const v = document.createElementNS(ns, 'path');
    v.setAttribute('d', 'M2.5 2.5L8 13.5L13.5 2.5');
    v.setAttribute('stroke', 'currentColor');
    v.setAttribute('stroke-width', '1.8');
    v.setAttribute('stroke-linecap', 'square');
    v.setAttribute('stroke-linejoin', 'miter');
    const bar = document.createElementNS(ns, 'line');
    bar.setAttribute('x1', '4.7');
    bar.setAttribute('y1', '7.2');
    bar.setAttribute('x2', '11.3');
    bar.setAttribute('y2', '7.2');
    bar.setAttribute('stroke', 'currentColor');
    bar.setAttribute('stroke-width', '1.6');
    svg.appendChild(v);
    svg.appendChild(bar);
    return svg;
  }

  function createDoorIconSvg(size) {
    const px = String(size || 14);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const frame = document.createElementNS(ns, 'rect');
    frame.setAttribute('x', '3');
    frame.setAttribute('y', '1.5');
    frame.setAttribute('width', '10');
    frame.setAttribute('height', '13');
    frame.setAttribute('stroke', 'currentColor');
    frame.setAttribute('stroke-width', '1.5');
    const knob = document.createElementNS(ns, 'rect');
    knob.setAttribute('x', '9.5');
    knob.setAttribute('y', '7.25');
    knob.setAttribute('width', '1.75');
    knob.setAttribute('height', '1.75');
    knob.setAttribute('fill', 'currentColor');
    const sill = document.createElementNS(ns, 'rect');
    sill.setAttribute('x', '1.5');
    sill.setAttribute('y', '13.5');
    sill.setAttribute('width', '13');
    sill.setAttribute('height', '1.5');
    sill.setAttribute('fill', 'currentColor');
    svg.appendChild(frame);
    svg.appendChild(knob);
    svg.appendChild(sill);
    return svg;
  }

  function createAppGridIconSvg(size) {
    const px = String(size || 14);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    [
      { x: '2', y: '2' },
      { x: '9', y: '2' },
      { x: '2', y: '9' },
      { x: '9', y: '9' }
    ].forEach(function (pos) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', pos.x);
      r.setAttribute('y', pos.y);
      r.setAttribute('width', '5');
      r.setAttribute('height', '5');
      r.setAttribute('fill', 'currentColor');
      svg.appendChild(r);
    });
    return svg;
  }

  function createGroupIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');

    const paths = [
      'M6 7.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z',
      'M1.5 13c0-2.07 2.01-3.5 4.5-3.5s4.5 1.43 4.5 3.5v.5h-9V13Z',
      'M11.25 7.25a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z',
      'M11.35 9.1c1.82.12 3.15 1.24 3.15 2.9v.5h-2.85c-.06-.99-.45-1.88-1.08-2.6.25-.27.51-.55.78-.8Z'
    ];
    paths.forEach(function (d) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  function getAdminOrgContext() {
    const iam = root.RCIAM;
    const session = root.RCSession;
    if (!iam || !session || typeof session.getCurrentUser !== 'function' || typeof iam.getEffectiveContext !== 'function') {
      return null;
    }
    const user = session.getCurrentUser();
    if (!user) return null;
    const ctx = iam.getEffectiveContext(user.username);
    if (!ctx || !ctx.org || !ctx.permissions || ctx.permissions.manageOrg !== true) {
      return null;
    }
    return { user: user, org: ctx.org, ctx: ctx };
  }

  function formatRole(role) {
    if (!role) return 'Personal';
    return role.charAt(0).toUpperCase() + role.slice(1);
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
    const openIamSettings = typeof options.openIamSettings === 'function' ? options.openIamSettings : null;

    let filterText = '';
    let filterMode = 'all'; // 'all' | 'available' | 'installed'
    let currentInspection = null;
    let activeIamApp = null;
    let iamReturnFocusEl = null;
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

    rootEl.appendChild(banner);
    rootEl.appendChild(bodyWrap);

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
    searchInput.setAttribute('data-mp-tour', 'search');

    const filterSelect = document.createElement('select');
    filterSelect.className = 'mp-filter-select';
    filterSelect.setAttribute('aria-label', 'Filter by install status');
    filterSelect.setAttribute('data-mp-tour', 'filter-select');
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
    countLabel.setAttribute('data-mp-tour', 'count');

    const uninstallAllBtn = el('button', 'retro-btn retro-btn-sm mp-uninstall-all-btn mp-iam-btn am-danger-btn');
    uninstallAllBtn.type = 'button';
    uninstallAllBtn.title = 'Uninstall All';
    uninstallAllBtn.setAttribute('aria-label', 'Uninstall all installed marketplace apps');
    uninstallAllBtn.setAttribute('data-mp-tour', 'uninstall-all-btn');
    uninstallAllBtn.style.gap = '3px';
    uninstallAllBtn.appendChild(createMinusIconSvg(12));
    uninstallAllBtn.appendChild(createForAllIconSvg(13));
    uninstallAllBtn.disabled = true;
    uninstallAllBtn.addEventListener('click', async function () {
      const installedApps = getCatalogApps().filter(function (app) {
        return app.source === 'INSTALLED' || !isAppHidden(app.slug);
      });
      if (installedApps.length === 0) return;

      const customCount = installedApps.filter(function (app) {
        return app.source === 'INSTALLED';
      }).length;
      let msg = 'Uninstall all ' + installedApps.length + ' installed marketplace app' +
        (installedApps.length === 1 ? '' : 's') + '?';
      if (customCount > 0) {
        msg += '\nThis includes ' + customCount + ' custom app' + (customCount === 1 ? '' : 's') +
          ' (their stored files and usage statistics will be removed).';
      }

      const confirmed = await window.RCDialog.confirm(msg, {
        title: 'Uninstall All Apps',
        okText: 'Uninstall All',
        danger: true
      });
      if (!confirmed) return;

      uninstallAllBtn.disabled = true;
      let removed = 0;
      const failed = [];
      for (let i = 0; i < installedApps.length; i += 1) {
        const app = installedApps[i];
        try {
          if (app.source === 'INSTALLED') {
            await onUninstallCustom(app.slug);
          } else {
            await onToggleHidden(app.slug, true);
          }
          removed += 1;
        } catch (err) {
          failed.push((app.title || app.slug) + ': ' + (err && err.message ? err.message : String(err)));
        }
      }
      if (!destroyed) {
        if (failed.length > 0) {
          setBanner(
            'Uninstalled ' + removed + ' app' + (removed === 1 ? '' : 's') +
            '; ' + failed.length + ' failed (' + failed[0] + ').',
            'error'
          );
        } else {
          setBanner(
            'Uninstalled ' + removed + ' app' + (removed === 1 ? '' : 's') + ' from your profile.',
            'info'
          );
        }
        renderCatalog();
      }
    });

    const installCustomBtn = el('button', 'retro-btn retro-btn-sm mp-install-custom-btn mp-iam-btn');
    installCustomBtn.type = 'button';
    installCustomBtn.title = 'Install Custom App';
    installCustomBtn.setAttribute('aria-label', 'Install Custom App');
    installCustomBtn.setAttribute('data-mp-tour', 'install-custom-btn');
    installCustomBtn.style.gap = '3px';
    installCustomBtn.appendChild(createPlusIconSvg(12));
    installCustomBtn.appendChild(createAppGridIconSvg(13));
    installCustomBtn.addEventListener('click', function () {
      openInstallModal();
    });

    toolbar.appendChild(searchInput);
    toolbar.appendChild(filterSelect);
    toolbar.appendChild(countLabel);
    toolbar.appendChild(uninstallAllBtn);
    toolbar.appendChild(installCustomBtn);

    const gridEl = el('div', 'mp-grid');
    gridEl.setAttribute('role', 'list');
    gridEl.setAttribute('aria-label', 'Marketplace Applications');
    gridEl.setAttribute('data-mp-tour', 'grid');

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

      countLabel.textContent = visible.length + ' / ' + catalog.length;
      uninstallAllBtn.disabled = installedCount === 0;
      gridEl.textContent = '';

      if (catalog.length === 0) {
        gridEl.appendChild(el('div', 'apps-empty mono', 'No marketplace applications discovered.'));
        return;
      }

      if (visible.length === 0) {
        gridEl.appendChild(el('div', 'apps-empty mono', 'No apps match your filter.'));
        return;
      }

      const adminCtx = getAdminOrgContext();

      visible.forEach(function (app) {
        const isCustom = app.source === 'INSTALLED';
        const isInstalled = isCustom || !isAppHidden(app.slug);

        const card = el('article', 'retro-inset mp-card' + (isInstalled ? ' is-installed' : ''));
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-mp-slug', app.slug);
        card.setAttribute('data-mp-tour', 'card');

        const header = el('div', 'mp-card-head');
        const iconBox = el('div', 'mp-card-icon');
        if (createIcon) {
          iconBox.appendChild(createIcon(app, 28));
        }
        const meta = el('div', 'mp-card-meta');
        const titleRow = el('div', 'mp-card-title-row');
        titleRow.appendChild(el('strong', 'mp-card-title', app.title || app.slug));
        if (isCustom) {
          titleRow.appendChild(el('span', 'retro-tag am-badge-external', 'External'));
          if (app.version) {
            titleRow.appendChild(el('span', 'mono mp-card-ver', 'v' + app.version));
          }
        } else if (isInstalled) {
          titleRow.appendChild(el('span', 'retro-tag am-badge-installed', 'Installed'));
        }
        meta.appendChild(titleRow);

        const actions = el('div', 'mp-card-actions');
        actions.setAttribute('data-mp-tour', 'card-actions');

        if (!isInstalled) {
          const installBtn = el('button', 'retro-btn retro-btn-sm am-primary-btn');
          installBtn.type = 'button';
          installBtn.title = 'Install ' + (app.title || app.slug);
          installBtn.setAttribute('aria-label', 'Install ' + (app.title || app.slug));
          installBtn.setAttribute('data-mp-tour', 'install-btn');
          installBtn.appendChild(createPlusIconSvg(14));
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
          const openBtn = el('button', 'retro-btn retro-btn-sm mp-iam-btn');
          openBtn.type = 'button';
          openBtn.title = 'Open ' + (app.title || app.slug);
          openBtn.setAttribute('aria-label', 'Open ' + (app.title || app.slug));
          openBtn.setAttribute('data-mp-tour', 'open-btn');
          openBtn.appendChild(createDoorIconSvg(14));
          openBtn.addEventListener('click', function () {
            launchApp(app.slug);
          });
          actions.appendChild(openBtn);

          const uninstallBtn = el('button', 'retro-btn retro-btn-sm mp-iam-btn am-danger-btn');
          uninstallBtn.type = 'button';
          uninstallBtn.title = 'Uninstall ' + (app.title || app.slug);
          uninstallBtn.setAttribute('aria-label', 'Uninstall ' + (app.title || app.slug));
          uninstallBtn.setAttribute('data-mp-tour', 'uninstall-btn');
          uninstallBtn.appendChild(createMinusIconSvg(14));
          uninstallBtn.addEventListener('click', async function () {
            if (isCustom) {
              const confirmed = await window.RCDialog.confirm(
                'Uninstall custom app "' + (app.title || app.slug) + '" (' + app.slug + ')?\n' +
                'This removes its stored files, closes its window, and clears its usage statistics.',
                { title: 'Uninstall App', okText: 'Uninstall', danger: true }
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

        if (adminCtx) {
          const slugKey = String(app.slug || '').trim().toLowerCase();
          const hasUserOverrides = Boolean(
            adminCtx.org.appPolicies &&
            adminCtx.org.appPolicies[slugKey] &&
            Object.keys(adminCtx.org.appPolicies[slugKey]).length > 0
          );
          const hasGroupOverrides = Boolean(
            adminCtx.org.groups &&
            Object.keys(adminCtx.org.groups).some(function (gid) {
              const g = adminCtx.org.groups[gid];
              return g && g.appPolicies && (g.appPolicies[slugKey] === 'allow' || g.appPolicies[slugKey] === 'deny');
            })
          );
          const hasOverrides = hasUserOverrides || hasGroupOverrides;
          const iamBtn = el('button', 'retro-btn retro-btn-sm mp-iam-btn' + (hasOverrides ? ' has-overrides' : ''));
          iamBtn.type = 'button';
          const iamLabel = 'Manage IAM settings for ' + (app.title || app.slug);
          iamBtn.title = iamLabel;
          iamBtn.setAttribute('aria-label', iamLabel);
          iamBtn.setAttribute('data-mp-tour', 'iam-btn');
          iamBtn.appendChild(createGroupIconSvg());
          iamBtn.addEventListener('click', function () {
            openIamModal(app, iamBtn);
          });
          actions.appendChild(iamBtn);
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

    const allowStorageLabel = document.createElement('label');
    allowStorageLabel.className = 'am-dropzone-hint mono';
    allowStorageLabel.style.display = 'inline-flex';
    allowStorageLabel.style.alignItems = 'center';
    allowStorageLabel.style.gap = '6px';
    allowStorageLabel.style.cursor = 'pointer';
    allowStorageLabel.addEventListener('click', function (e) {
      e.stopPropagation();
    });

    const allowStorageCheckbox = document.createElement('input');
    allowStorageCheckbox.type = 'checkbox';
    allowStorageCheckbox.addEventListener('click', function (e) {
      e.stopPropagation();
    });
    allowStorageLabel.appendChild(allowStorageCheckbox);
    allowStorageLabel.appendChild(document.createTextNode('Allow access to host storage'));

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.zip,.html,application/zip,text/html';
    fileInput.className = 'am-file-input';
    fileInput.hidden = true;

    const chooseBtn = el('button', 'retro-btn', 'Browse...');
    chooseBtn.type = 'button';
    chooseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      fileInput.value = '';
      fileInput.click();
    });

    dropzone.appendChild(dzTitle);
    dropzone.appendChild(chooseBtn);
    dropzone.appendChild(allowStorageLabel);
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
        const warn = el('div', 'am-security-note');
        warn.textContent = allowStorageCheckbox.checked
          ? 'Security notice: JavaScript inside this package will run with access to host storage ' +
            '(allow-scripts allow-forms allow-modals allow-same-origin, no allow-popups, no outbound network access).'
          : 'Security notice: JavaScript inside this package will run inside a sandboxed iframe ' +
            '(allow-scripts allow-forms allow-modals, no allow-same-origin, no allow-popups, no outbound network access).';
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
          currentInspection.allowStorage = Boolean(allowStorageCheckbox.checked);
          const rec = await root.AppStore.installFromInspection(currentInspection);
          if (destroyed) return;
          allowStorageCheckbox.checked = false;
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

    /* ------------------------------------------------------------------------
       App IAM Settings Popup Modal (Organization Administrators)
       ------------------------------------------------------------------------ */

    const iamModalBackdrop = el('div', 'mp-modal-backdrop');
    iamModalBackdrop.hidden = true;

    const iamModalDialog = el('div', 'mp-modal-dialog mp-iam-modal-dialog');
    iamModalDialog.setAttribute('role', 'dialog');
    iamModalDialog.setAttribute('aria-modal', 'true');
    iamModalDialog.setAttribute('aria-label', 'App IAM Settings');

    const iamModalTitlebar = el('div', 'retro-titlebar mp-modal-titlebar');
    const iamModalTitleLeft = el('div', 'retro-titlebar-left');
    const iamModalTitleText = el('span', 'retro-titlebar-title', 'IAM Settings');
    iamModalTitleLeft.appendChild(iamModalTitleText);
    const iamModalCloseBtn = el('button', 'win-ctrl-btn mp-modal-close', '×');
    iamModalCloseBtn.type = 'button';
    iamModalCloseBtn.setAttribute('aria-label', 'Close App IAM Settings dialog');
    iamModalTitlebar.appendChild(iamModalTitleLeft);
    iamModalTitlebar.appendChild(iamModalCloseBtn);

    const iamModalBody = el('div', 'mp-modal-body');

    const iamModalBanner = el('div', 'am-banner');
    iamModalBanner.hidden = true;
    iamModalBanner.setAttribute('role', 'status');
    iamModalBanner.setAttribute('aria-live', 'polite');

    const iamContentWrap = el('div', 'mp-iam-content');

    iamModalBody.appendChild(iamModalBanner);
    iamModalBody.appendChild(iamContentWrap);
    iamModalDialog.appendChild(iamModalTitlebar);
    iamModalDialog.appendChild(iamModalBody);
    iamModalBackdrop.appendChild(iamModalDialog);
    rootEl.appendChild(iamModalBackdrop);

    function setIamModalBanner(text, kind) {
      if (!text) {
        iamModalBanner.hidden = true;
        iamModalBanner.textContent = '';
        iamModalBanner.className = 'am-banner';
        return;
      }
      iamModalBanner.hidden = false;
      iamModalBanner.className = 'am-banner am-banner-' + (kind || 'info');
      iamModalBanner.textContent = text;
    }

    function closeIamModal() {
      const returnEl = iamReturnFocusEl;
      activeIamApp = null;
      iamReturnFocusEl = null;
      iamModalBackdrop.hidden = true;
      setIamModalBanner('', 'info');
      iamContentWrap.textContent = '';
      if (returnEl && returnEl.isConnected && typeof returnEl.focus === 'function') {
        returnEl.focus();
      }
    }

    function renderIamModalContent(preserveBanner) {
      if (!activeIamApp) return;
      const adminCtx = getAdminOrgContext();
      if (!adminCtx) {
        closeIamModal();
        return;
      }
      const iam = root.RCIAM;
      const app = activeIamApp;
      const org = adminCtx.org;
      const user = adminCtx.user;
      const slugKey = String(app.slug || '').trim().toLowerCase();
      const isProtected = Boolean(
        root.RCProtectedApps &&
        typeof root.RCProtectedApps.isProtectedApp === 'function' &&
        root.RCProtectedApps.isProtectedApp(slugKey)
      );

      const titleLabel = 'IAM Settings — ' + (app.title || app.slug);
      iamModalTitleText.textContent = titleLabel;
      iamModalDialog.setAttribute('aria-label', titleLabel);
      if (!preserveBanner) setIamModalBanner('', 'info');
      iamContentWrap.textContent = '';

      const summary = el('div', 'mp-iam-summary');
      const summaryTop = el('div', 'mp-iam-summary-top');
      summaryTop.appendChild(el('strong', null, org.name));
      summaryTop.appendChild(el(
        'span',
        'retro-tag ' + (isProtected ? 'am-badge-error' : 'am-badge-installed'),
        isProtected ? 'Protected App' : 'Standard App'
      ));
      summary.appendChild(summaryTop);
      summary.appendChild(el(
        'p',
        'muted-note settings-iam-note',
        'Override access for "' + (app.title || app.slug) + '" per member or update their organization role.'
      ));
      iamContentWrap.appendChild(summary);

      const groups = (typeof iam.listGroups === 'function') ? iam.listGroups(org.id) : [];
      if (groups.length > 0) {
        iamContentWrap.appendChild(el('div', 'mp-iam-section-label', 'Group Policies'));
        const groupList = el('div', 'mp-iam-member-list');
        groups.forEach(function (g) {
          const currentMode = (g.appPolicies && (g.appPolicies[slugKey] === 'allow' || g.appPolicies[slugKey] === 'deny'))
            ? g.appPolicies[slugKey]
            : 'inherit';
          const row = el('div', 'mp-iam-member-row');
          const info = el('div', 'mp-iam-member-info');
          info.appendChild(el('span', 'settings-iam-member-name', g.name));
          info.appendChild(el('span', 'muted-note', '(' + g.members.length + ')'));
          info.appendChild(el(
            'span',
            'mp-iam-access-pill ' + (currentMode === 'allow' ? 'is-allowed' : (currentMode === 'deny' ? 'is-denied' : 'is-inherit')),
            currentMode === 'allow' ? 'Allowed' : (currentMode === 'deny' ? 'Denied' : 'Inherit')
          ));
          row.appendChild(info);

          const ctrls = el('div', 'mp-iam-member-controls');
          const gSel = document.createElement('select');
          gSel.className = 'rc-auth-input settings-iam-select';
          gSel.setAttribute('aria-label', 'App access for group ' + g.name);
          [
            { value: 'inherit', label: 'Inherit' },
            { value: 'allow', label: 'Allow' },
            { value: 'deny', label: 'Deny' }
          ].forEach(function (o) {
            const opt = document.createElement('option');
            opt.value = o.value;
            opt.textContent = o.label;
            gSel.appendChild(opt);
          });
          gSel.value = currentMode;
          gSel.addEventListener('change', function () {
            try {
              iam.setGroupAppAccess(org.id, user.username, g.id, app.slug, gSel.value);
              setIamModalBanner('Saved group policy for "' + g.name + '".', 'success');
              renderIamModalContent(true);
              renderCatalog();
            } catch (err) {
              gSel.value = currentMode;
              setIamModalBanner(err && err.message ? err.message : String(err), 'error');
            }
          });
          ctrls.appendChild(gSel);
          row.appendChild(ctrls);
          groupList.appendChild(row);
        });
        iamContentWrap.appendChild(groupList);
        iamContentWrap.appendChild(el('div', 'mp-iam-section-label', 'Member Overrides'));
      }

      const memberList = el('div', 'mp-iam-member-list');
      const memberKeys = Object.keys(org.members);
      memberKeys.forEach(function (mKey) {
        const m = org.members[mKey];
        let access;
        try {
          access = iam.getMemberAppAccess(org.id, m.username, app.slug);
        } catch (_e) {
          access = { override: null, defaultAllowed: true, effectiveAllowed: true };
        }

        const row = el('div', 'mp-iam-member-row');
        const info = el('div', 'mp-iam-member-info');
        info.appendChild(el(
          'span',
          'mono settings-iam-member-name',
          m.username + (m.username_lc === user.username_lc ? ' (you)' : '')
        ));
        info.appendChild(el(
          'span',
          'mp-iam-access-pill ' + (access.effectiveAllowed ? 'is-allowed' : 'is-denied'),
          access.effectiveAllowed ? 'Allowed' : 'Denied'
        ));
        row.appendChild(info);

        const ctrls = el('div', 'mp-iam-member-controls');

        const roleSel = document.createElement('select');
        roleSel.className = 'rc-auth-input settings-iam-select';
        roleSel.setAttribute('aria-label', 'Role for ' + m.username);
        const orgRolesList = (typeof iam.listRoles === 'function')
          ? iam.listRoles(org.id)
          : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
        orgRolesList.forEach(function (r) {
          const opt = document.createElement('option');
          opt.value = r.name;
          opt.textContent = r.label;
          roleSel.appendChild(opt);
        });
        roleSel.value = m.role;
        roleSel.addEventListener('change', function () {
          try {
            iam.updateMemberRole(org.id, user.username, m.username, roleSel.value);
            setIamModalBanner('Updated role for ' + m.username + ' to ' + formatRole(roleSel.value) + '.', 'success');
            renderIamModalContent(true);
            renderCatalog();
          } catch (err) {
            roleSel.value = m.role;
            setIamModalBanner(err && err.message ? err.message : String(err), 'error');
          }
        });

        const accessSel = document.createElement('select');
        accessSel.className = 'rc-auth-input settings-iam-select';
        accessSel.setAttribute('aria-label', 'App access for ' + m.username);
        const defaultLabel = access.groupDecision
          ? ('Default (' + (access.defaultAllowed ? 'Allowed' : 'Denied') + ' — Group)')
          : ('Default (' + (access.defaultAllowed ? 'Allowed' : 'Denied') + ')');
        [
          { value: 'default', label: defaultLabel },
          { value: 'allow', label: 'Allow' },
          { value: 'deny', label: 'Deny' }
        ].forEach(function (o) {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          accessSel.appendChild(opt);
        });
        accessSel.value = access.override || 'default';
        accessSel.addEventListener('change', function () {
          try {
            iam.setMemberAppAccess(org.id, user.username, m.username, app.slug, accessSel.value);
            setIamModalBanner('Saved app access for ' + m.username + '.', 'success');
            renderIamModalContent(true);
            renderCatalog();
          } catch (err) {
            accessSel.value = access.override || 'default';
            setIamModalBanner(err && err.message ? err.message : String(err), 'error');
          }
        });

        ctrls.appendChild(roleSel);
        ctrls.appendChild(accessSel);
        row.appendChild(ctrls);
        memberList.appendChild(row);
      });
      iamContentWrap.appendChild(memberList);

      if (root.RCProfiles && typeof root.RCProfiles.listProfiles === 'function') {
        const available = root.RCProfiles.listProfiles().filter(function (p) {
          return !org.members[p.username_lc];
        });
        if (available.length > 0) {
          const addRow = el('div', 'settings-iam-inline-form settings-iam-add-row');
          const profSel = document.createElement('select');
          profSel.className = 'rc-auth-input settings-iam-select';
          profSel.setAttribute('aria-label', 'Device profile to add');
          available.forEach(function (p) {
            const opt = document.createElement('option');
            opt.value = p.username;
            opt.textContent = p.username;
            profSel.appendChild(opt);
          });
          const addRoleSel = document.createElement('select');
          addRoleSel.className = 'rc-auth-input settings-iam-select';
          addRoleSel.setAttribute('aria-label', 'Role for added member');
          const addRolesList = (typeof iam.listRoles === 'function')
            ? iam.listRoles(org.id)
            : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
          addRolesList.forEach(function (r) {
            const opt = document.createElement('option');
            opt.value = r.name;
            opt.textContent = r.label;
            addRoleSel.appendChild(opt);
          });
          addRoleSel.value = org.defaultRole;
          const addBtn = el('button', 'retro-btn retro-btn-sm', 'Add Profile');
          addBtn.type = 'button';
          addBtn.addEventListener('click', function () {
            try {
              iam.addMember(org.id, user.username, profSel.value, addRoleSel.value);
              setIamModalBanner('Added ' + profSel.value + ' to ' + org.name + '.', 'success');
              renderIamModalContent(true);
              renderCatalog();
            } catch (err) {
              setIamModalBanner(err && err.message ? err.message : String(err), 'error');
            }
          });
          addRow.appendChild(profSel);
          addRow.appendChild(addRoleSel);
          addRow.appendChild(addBtn);
          iamContentWrap.appendChild(addRow);
        }
      }

      const footer = el('div', 'mp-iam-modal-footer');
      if (openIamSettings) {
        const fullBtn = el('button', 'retro-btn retro-btn-sm', 'Open Full IAM Settings');
        fullBtn.type = 'button';
        fullBtn.addEventListener('click', function () {
          closeIamModal();
          openIamSettings();
        });
        footer.appendChild(fullBtn);
      }
      const closeBtn = el('button', 'retro-btn retro-btn-sm', 'Close');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', closeIamModal);
      footer.appendChild(closeBtn);
      iamContentWrap.appendChild(footer);
    }

    function openIamModal(app, triggerEl) {
      if (!getAdminOrgContext()) return;
      activeIamApp = app;
      iamReturnFocusEl = triggerEl || null;
      renderIamModalContent(false);
      iamModalBackdrop.hidden = false;
      iamModalCloseBtn.focus();
    }

    iamModalCloseBtn.addEventListener('click', closeIamModal);
    iamModalBackdrop.addEventListener('click', function (e) {
      if (e.target === iamModalBackdrop) closeIamModal();
    });
    iamModalDialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeIamModal();
      }
    });

    function onIamChanged() {
      if (destroyed) return;
      renderCatalog();
      if (activeIamApp && !iamModalBackdrop.hidden) {
        renderIamModalContent(true);
      }
    }

    if (root && typeof root.addEventListener === 'function') {
      root.addEventListener('carnsi:iam-changed', onIamChanged);
    }

    // Initial render
    renderCatalog();

    return {
      el: rootEl,
      refresh: function () {
        if (destroyed) return;
        renderCatalog();
      },
      destroy: function () {
        destroyed = true;
        if (root && typeof root.removeEventListener === 'function') {
          root.removeEventListener('carnsi:iam-changed', onIamChanged);
        }
      }
    };
  }

  root.MarketplaceUI = {
    buildView: buildView
  };
})(typeof window !== 'undefined' ? window : globalThis);
