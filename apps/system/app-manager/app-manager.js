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

  function createCheckIconSvg(size) {
    const svgNs = 'http://www.w3.org/2000/svg';
    const px = String(size || 12);
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'am-check-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'square');
    svg.setAttribute('stroke-linejoin', 'miter');
    const path = document.createElementNS(svgNs, 'path');
    path.setAttribute('d', 'M2.5 8.5l3.5 3.5 7.5-7.5');
    svg.appendChild(path);
    return svg;
  }

  function createPointerCustomizeIconSvg(size) {
    const svgNs = 'http://www.w3.org/2000/svg';
    const px = String(size || 14);
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'am-pointer-icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', px);
    svg.setAttribute('height', px);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const arrow = document.createElementNS(svgNs, 'path');
    arrow.setAttribute('d', 'M2.5 2L11 7.2l-3.7.9-1.8 3.6-3-9.7z');
    svg.appendChild(arrow);
    const customize = document.createElementNS(svgNs, 'path');
    customize.setAttribute('d', 'M12.5 1.8v2.8M11.1 3.2h2.8M11.5 11.5h3M13 10v3');
    svg.appendChild(customize);
    return svg;
  }

  function createStyleWindowIconSvg(entry) {
    const svgNs = 'http://www.w3.org/2000/svg';
    const pal = (entry && entry.palette) || {};
    const key = (entry && entry.key) || 'classic';
    const bg = pal['--d-bg'] || '#ffffff';
    const surface = pal['--d-surface'] || '#ffffff';
    const surface2 = pal['--d-surface2'] || '#e5e5e5';
    const text = pal['--d-text'] || '#000000';
    const muted = pal['--d-muted'] || '#666666';
    const accent = pal['--d-accent'] || '#0000ee';
    const accent2 = pal['--d-accent2'] || '#800080';
    const border = pal['--d-border'] || '#808080';

    function svgEl(tag, attrs) {
      const node = document.createElementNS(svgNs, tag);
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
      return node;
    }

    const svg = svgEl('svg', {
      'class': 'mp-style-win-svg',
      viewBox: '0 0 120 74',
      width: 120,
      height: 74,
      'aria-hidden': 'true'
    });

    // Miniature desktop background
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 120, height: 74, fill: bg }));

    if (key === 'blueprint') {
      // Subtle cyan blueprint grid lines across desktop
      for (let gx = 12; gx < 120; gx += 12) {
        svg.appendChild(svgEl('line', {
          x1: gx, y1: 0, x2: gx, y2: 74,
          stroke: border, 'stroke-width': 0.6, 'stroke-opacity': 0.45
        }));
      }
      for (let gy = 12; gy < 74; gy += 12) {
        svg.appendChild(svgEl('line', {
          x1: 0, y1: gy, x2: 120, y2: gy,
          stroke: border, 'stroke-width': 0.6, 'stroke-opacity': 0.45
        }));
      }
    }

    const rx = key === 'minimalism' ? 6 : (key === 'editorial' ? 3 : 0);
    const winStroke = key === 'blueprint' ? accent : (key === 'classic' || key === 'classic-dark' ? text : border);
    const winStrokeW = key === 'blueprint' ? 1.5 : 1;

    // Window frame shadow for depth
    if (key === 'classic' || key === 'classic-dark') {
      svg.appendChild(svgEl('rect', { x: 14, y: 12, width: 96, height: 54, rx: rx, fill: text, 'fill-opacity': 0.25 }));
    }

    // Window frame
    svg.appendChild(svgEl('rect', {
      x: 12, y: 10, width: 96, height: 54, rx: rx,
      fill: surface, stroke: winStroke, 'stroke-width': winStrokeW
    }));

    if (key === 'classic' || key === 'classic-dark') {
      // Retro 3D bevel inner highlight + titlebar + 3 square control buttons
      svg.appendChild(svgEl('path', {
        d: 'M13 63V11h94',
        fill: 'none', stroke: '#ffffff', 'stroke-width': 0.8, 'stroke-opacity': key === 'classic-dark' ? 0.25 : 0.85
      }));
      svg.appendChild(svgEl('rect', { x: 14, y: 12, width: 92, height: 11, fill: accent }));
      svg.appendChild(svgEl('rect', { x: 17, y: 16, width: 34, height: 3, fill: '#ffffff', 'fill-opacity': 0.9 }));
      [84, 91, 98].forEach(function (bx) {
        svg.appendChild(svgEl('rect', {
          x: bx, y: 14, width: 6, height: 7,
          fill: surface2, stroke: text, 'stroke-width': 0.7
        }));
      });
    } else if (key === 'blueprint') {
      // Technical header bar + indicator dot
      svg.appendChild(svgEl('rect', { x: 12, y: 10, width: 96, height: 13, fill: surface2 }));
      svg.appendChild(svgEl('line', { x1: 12, y1: 23, x2: 108, y2: 23, stroke: accent, 'stroke-width': 1 }));
      svg.appendChild(svgEl('circle', { cx: 19, cy: 16.5, r: 2.3, fill: accent2 }));
      svg.appendChild(svgEl('rect', { x: 25, y: 15, width: 36, height: 3, fill: accent, 'fill-opacity': 0.9 }));
      svg.appendChild(svgEl('rect', { x: 96, y: 13.5, width: 7, height: 6, fill: 'none', stroke: accent, 'stroke-width': 0.9 }));
    } else if (key === 'minimalism') {
      // Dark rounded window with 3 circular control dots
      svg.appendChild(svgEl('line', { x1: 12, y1: 24, x2: 108, y2: 24, stroke: border, 'stroke-width': 0.8 }));
      [
        { cx: 20, fill: muted },
        { cx: 27, fill: accent2 },
        { cx: 34, fill: accent }
      ].forEach(function (dot) {
        svg.appendChild(svgEl('circle', { cx: dot.cx, cy: 17, r: 2.3, fill: dot.fill }));
      });
      svg.appendChild(svgEl('rect', { x: 44, y: 15.5, width: 28, height: 3, rx: 1.5, fill: muted, 'fill-opacity': 0.6 }));
    } else {
      // Editorial warm paper header rule + subtle title line
      svg.appendChild(svgEl('rect', { x: 18, y: 15.5, width: 38, height: 3.5, rx: 1, fill: text, 'fill-opacity': 0.85 }));
      svg.appendChild(svgEl('line', { x1: 12, y1: 23, x2: 108, y2: 23, stroke: accent, 'stroke-width': 1.4 }));
      svg.appendChild(svgEl('circle', { cx: 99, cy: 17, r: 2.2, fill: accent2 }));
    }

    // Shared mini window body: sidebar/toolbar + text bars + accent button + secondary chip
    const bodyTop = key === 'minimalism' ? 28 : 27;
    svg.appendChild(svgEl('rect', {
      x: 16, y: bodyTop, width: 22, height: 60 - bodyTop,
      rx: rx > 2 ? 2 : 0, fill: surface2, stroke: border, 'stroke-width': 0.5
    }));
    svg.appendChild(svgEl('rect', { x: 20, y: bodyTop + 5, width: 14, height: 2.5, fill: muted, 'fill-opacity': 0.7 }));
    svg.appendChild(svgEl('rect', { x: 20, y: bodyTop + 11, width: 11, height: 2.5, fill: muted, 'fill-opacity': 0.5 }));
    svg.appendChild(svgEl('rect', { x: 20, y: bodyTop + 17, width: 13, height: 2.5, fill: accent2, 'fill-opacity': 0.85 }));

    // Content text lines
    svg.appendChild(svgEl('rect', { x: 44, y: bodyTop + 4, width: 42, height: 4, rx: rx > 2 ? 1.5 : 0, fill: text, 'fill-opacity': 0.9 }));
    svg.appendChild(svgEl('rect', { x: 44, y: bodyTop + 12, width: 54, height: 2.8, rx: rx > 2 ? 1 : 0, fill: muted, 'fill-opacity': 0.7 }));
    svg.appendChild(svgEl('rect', { x: 44, y: bodyTop + 18, width: 38, height: 2.8, rx: rx > 2 ? 1 : 0, fill: muted, 'fill-opacity': 0.55 }));

    // Accent button & secondary chip
    svg.appendChild(svgEl('rect', {
      x: 44, y: bodyTop + 25, width: 24, height: 7,
      rx: key === 'minimalism' ? 3.5 : (key === 'editorial' ? 2 : 0),
      fill: accent
    }));
    svg.appendChild(svgEl('rect', {
      x: 72, y: bodyTop + 25, width: 18, height: 7,
      rx: key === 'minimalism' ? 3.5 : (key === 'editorial' ? 2 : 0),
      fill: accent2, 'fill-opacity': 0.9
    }));

    return svg;
  }

  function buildView(ctx) {
    const options = ctx || {};
    const getApps = typeof options.getApps === 'function' ? options.getApps : function () { return []; };
    const isDefaultUnhiddenApp = typeof options.isDefaultUnhiddenApp === 'function' ? options.isDefaultUnhiddenApp : function () { return false; };
    const isProtectedSystemApp = typeof options.isProtectedSystemApp === 'function' ? options.isProtectedSystemApp : function () { return false; };
    const isAppHidden = typeof options.isAppHidden === 'function' ? options.isAppHidden : function () { return false; };
    const onToggleHidden = typeof options.onToggleHidden === 'function' ? options.onToggleHidden : async function () {};
    const onUninstallApp = typeof options.onUninstallApp === 'function' ? options.onUninstallApp : async function () {};
    const formatBytes = typeof options.formatBytes === 'function' ? options.formatBytes : defaultFormatBytes;
    const stylesApi = options.styles && typeof options.styles === 'object' ? options.styles : null;

    let activeTab = 'storage';
    let statusBannerText = '';
    let statusBannerKind = 'info';
    let destroyed = false;
    let styleFilterText = '';
    let styleFilterMode = 'all'; // 'all' | 'active'
    let styleCountLabel = null;
    let stylesGridEl = null;
    let stylesInitialized = false;
    let pointerCustomBtnEl = null;
    let pointerModalBackdrop = null;
    let pointerModalGroupSelect = null;
    let pointerModalPreviewBar = null;
    let pointerModalGroupsEl = null;
    let pointerModalCloseBtn = null;
    let pointerModalGroupFilter = 'all';
    let pointerModalKeyHandler = null;

    const rootEl = el('div', 'app-manager-view');

    /* -- Tab Bar -- */
    const tabList = el('div', 'am-tabs');
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Manager Sections');

    const tabs = {};
    const panels = {};

    const tabDefs = [
      { id: 'storage', label: 'Storage' },
      { id: 'profile', label: 'Profile' },
      { id: 'api-keys', label: 'API Keys' }
    ];
    if (stylesApi) {
      tabDefs.push({ id: 'styles', label: 'Styles' });
    }

    tabDefs.forEach(function (def) {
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
    bodyWrap.appendChild(panels.storage);
    bodyWrap.appendChild(panels.profile);
    bodyWrap.appendChild(panels['api-keys']);
    if (panels.styles) {
      bodyWrap.appendChild(panels.styles);
    }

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

    let apiKeysPanelCtrl = null;

    function renderApiKeys() {
      const panel = panels['api-keys'];
      if (apiKeysPanelCtrl) {
        apiKeysPanelCtrl.refresh();
        return;
      }
      if (!root.CarnSiApiKeysUI || typeof root.CarnSiApiKeysUI.renderPanel !== 'function') {
        panel.textContent = '';
        panel.appendChild(el('div', 'am-error-box', 'API Keys UI module is not loaded.'));
        return;
      }
      const slugs = getApps().map(function (a) { return a && a.slug; }).filter(Boolean);
      apiKeysPanelCtrl = root.CarnSiApiKeysUI.renderPanel(panel, {
        defaultScope: '*',
        appSlugs: slugs.length ? slugs : undefined
      });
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
      } else if (id === 'profile') {
        renderProfile();
      } else if (id === 'api-keys') {
        renderApiKeys();
      } else if (id === 'styles') {
        initStylesPanel();
        renderStyles();
      }
    }

    function initStylesPanel() {
      if (!stylesApi || !panels.styles || stylesInitialized) return;
      stylesInitialized = true;
      const stylesPanel = panels.styles;

      const sToolbar = el('div', 'mp-toolbar');
      const sSearchInput = document.createElement('input');
      sSearchInput.type = 'search';
      sSearchInput.className = 'mp-search';
      sSearchInput.placeholder = 'Filter styles by name...';
      sSearchInput.setAttribute('aria-label', 'Filter styles');

      const sFilterSelect = document.createElement('select');
      sFilterSelect.className = 'mp-filter-select';
      sFilterSelect.setAttribute('aria-label', 'Filter styles');
      [
        { value: 'all', label: 'All' },
        { value: 'active', label: 'Active' }
      ].forEach(function (optDef) {
        const opt = document.createElement('option');
        opt.value = optDef.value;
        opt.textContent = optDef.label;
        sFilterSelect.appendChild(opt);
      });

      styleCountLabel = el('span', 'mp-count mono', '');

      const pointerCustomBtn = el('button', 'retro-btn retro-btn-sm mp-pointer-custom-btn');
      pointerCustomBtn.type = 'button';
      pointerCustomBtn.setAttribute('data-am-pointer-customize', 'true');
      pointerCustomBtn.setAttribute('aria-label', 'Pointer Customization');
      pointerCustomBtn.title = 'Customize website pointer';
      pointerCustomBtn.appendChild(createPointerCustomizeIconSvg(14));
      pointerCustomBtn.appendChild(el('span', null, 'Pointer'));
      pointerCustomBtn.addEventListener('click', function () {
        openPointerModal();
      });
      pointerCustomBtnEl = pointerCustomBtn;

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
      sToolbar.appendChild(pointerCustomBtn);
      sToolbar.appendChild(resetStyleBtn);

      stylesGridEl = el('div', 'mp-grid');
      stylesGridEl.setAttribute('role', 'list');
      stylesGridEl.setAttribute('aria-label', 'Styles');

      stylesPanel.appendChild(sToolbar);
      stylesPanel.appendChild(stylesGridEl);

      sSearchInput.addEventListener('input', function () {
        styleFilterText = sSearchInput.value.trim().toLowerCase();
        renderStyles();
      });

      sFilterSelect.addEventListener('change', function () {
        styleFilterMode = sFilterSelect.value || 'all';
        renderStyles();
      });
    }

    function getPointerGroupsFromApi() {
      if (stylesApi && typeof stylesApi.getPointerStyleGroups === 'function') {
        const groups = stylesApi.getPointerStyleGroups();
        if (Array.isArray(groups) && groups.length > 0) return groups;
      }
      const ptrApi = typeof window !== 'undefined' ? window.RCPointerStyles : null;
      if (ptrApi && typeof ptrApi.getPointerStyleGroups === 'function') {
        return ptrApi.getPointerStyleGroups();
      }
      return [];
    }

    function getCurrentPointerPref() {
      if (stylesApi && typeof stylesApi.getActivePointerPref === 'function') {
        return stylesApi.getActivePointerPref() || 'default';
      }
      return 'default';
    }

    function getCurrentResolvedPointer() {
      if (stylesApi && typeof stylesApi.getActiveResolvedPointer === 'function') {
        return stylesApi.getActiveResolvedPointer();
      }
      const ptrApi = typeof window !== 'undefined' ? window.RCPointerStyles : null;
      const activeKey = stylesApi && typeof stylesApi.getActiveKey === 'function' ? stylesApi.getActiveKey() : 'classic';
      if (ptrApi && typeof ptrApi.resolvePointerSpec === 'function') {
        return ptrApi.resolvePointerSpec(getCurrentPointerPref(), activeKey, null);
      }
      return null;
    }

    function applyPointerChoice(prefKey, label) {
      if (stylesApi && typeof stylesApi.applyPointerStyle === 'function') {
        stylesApi.applyPointerStyle(prefKey);
      }
      setBanner('Applied pointer style "' + (label || prefKey) + '".', 'success');
      renderPointerModal();
      renderStyles();
    }

    function ensurePointerModal() {
      if (pointerModalBackdrop) return;
      pointerModalBackdrop = el('div', 'mp-modal-backdrop');
      pointerModalBackdrop.hidden = true;

      const dialog = el('div', 'mp-modal-dialog mp-pointer-modal-dialog');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', 'Pointer Customization');

      const titlebar = el('div', 'retro-titlebar mp-modal-titlebar');
      const titleLeft = el('div', 'retro-titlebar-left');
      titleLeft.appendChild(createPointerCustomizeIconSvg(13));
      titleLeft.appendChild(el('span', 'retro-titlebar-title', 'Pointer Customization'));
      pointerModalCloseBtn = el('button', 'win-ctrl-btn mp-modal-close', '×');
      pointerModalCloseBtn.type = 'button';
      pointerModalCloseBtn.setAttribute('aria-label', 'Close Pointer Customization dialog');
      pointerModalCloseBtn.addEventListener('click', closePointerModal);
      titlebar.appendChild(titleLeft);
      titlebar.appendChild(pointerModalCloseBtn);

      const body = el('div', 'mp-modal-body');

      pointerModalPreviewBar = el('div', 'retro-inset mp-pointer-preview-bar');

      const filterBar = el('div', 'mp-pointer-filter-bar');
      const filterLabel = el('label', 'mp-pointer-filter-label', 'Pointer Group');
      pointerModalGroupSelect = document.createElement('select');
      pointerModalGroupSelect.className = 'mp-filter-select mp-pointer-group-select';
      pointerModalGroupSelect.setAttribute('aria-label', 'Filter pointer styles by group');
      filterLabel.appendChild(pointerModalGroupSelect);
      filterBar.appendChild(filterLabel);

      pointerModalGroupSelect.addEventListener('change', function () {
        pointerModalGroupFilter = pointerModalGroupSelect.value || 'all';
        renderPointerModalGroups();
      });

      pointerModalGroupsEl = el('div', 'mp-pointer-groups');
      pointerModalGroupsEl.setAttribute('aria-label', 'Pointer style groups');

      body.appendChild(pointerModalPreviewBar);
      body.appendChild(filterBar);
      body.appendChild(pointerModalGroupsEl);

      dialog.appendChild(titlebar);
      dialog.appendChild(body);
      pointerModalBackdrop.appendChild(dialog);

      pointerModalBackdrop.addEventListener('click', function (ev) {
        if (ev.target === pointerModalBackdrop) closePointerModal();
      });

      pointerModalKeyHandler = function (ev) {
        if (ev.key === 'Escape' && pointerModalBackdrop && !pointerModalBackdrop.hidden) {
          ev.preventDefault();
          closePointerModal();
        }
      };
      document.addEventListener('keydown', pointerModalKeyHandler);

      rootEl.appendChild(pointerModalBackdrop);
    }

    function renderPointerModalPreview() {
      if (!pointerModalPreviewBar) return;
      pointerModalPreviewBar.textContent = '';

      const pref = getCurrentPointerPref();
      const resolved = getCurrentResolvedPointer();
      const ptrApi = typeof window !== 'undefined' ? window.RCPointerStyles : null;

      const previewRow = el('div', 'settings-pointer-preview mp-pointer-preview-row');
      if (resolved && ptrApi && typeof ptrApi.buildPointerDataUri === 'function') {
        [
          { label: 'Default', variant: 'default' },
          { label: 'Link', variant: 'pointer' }
        ].forEach(function (def) {
          const chip = el('span', 'settings-pointer-chip');
          const img = document.createElement('img');
          img.className = 'settings-pointer-img';
          img.width = 26;
          img.height = 26;
          img.alt = def.label + ' pointer preview';
          img.src = ptrApi.buildPointerDataUri(resolved, def.variant);
          chip.appendChild(img);
          chip.appendChild(el('span', 'settings-pointer-chip-label', def.label));
          previewRow.appendChild(chip);
        });
      } else {
        const chip = el('span', 'settings-pointer-chip');
        chip.appendChild(el('span', 'settings-pointer-chip-label', 'System Default'));
        previewRow.appendChild(chip);
      }

      const hoverBtn = el('button', 'retro-btn retro-btn-sm settings-pointer-test-btn', 'Hover Test');
      hoverBtn.type = 'button';
      previewRow.appendChild(hoverBtn);

      const metaText = resolved
        ? (pref === 'match' ? 'Match Active: ' : '') + resolved.label + ' · ' + resolved.shape + (resolved.group ? ' · ' + resolved.group : '')
        : 'System Default — native OS cursor';
      const metaEl = el('div', 'mono muted-note settings-pointer-meta', metaText);

      const modeRow = el('div', 'mp-pointer-mode-row');
      [
        { key: 'default', label: 'System Default' },
        { key: 'match', label: 'Match Active Style' }
      ].forEach(function (mode) {
        const isActive = pref === mode.key;
        const btn = el('button', 'retro-btn retro-btn-sm' + (isActive ? ' am-active-btn' : ''), mode.label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        btn.setAttribute('data-mp-pointer-mode', mode.key);
        if (isActive) {
          btn.insertBefore(createCheckIconSvg(11), btn.firstChild);
        }
        btn.addEventListener('click', function () {
          applyPointerChoice(mode.key, mode.label);
        });
        modeRow.appendChild(btn);
      });

      pointerModalPreviewBar.appendChild(previewRow);
      pointerModalPreviewBar.appendChild(metaEl);
      pointerModalPreviewBar.appendChild(modeRow);
    }

    function renderPointerModalGroupSelect(groups) {
      if (!pointerModalGroupSelect) return;
      const prev = pointerModalGroupFilter;
      pointerModalGroupSelect.textContent = '';

      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = 'All Pointer Groups';
      pointerModalGroupSelect.appendChild(allOpt);

      let hasPrev = prev === 'all';
      groups.forEach(function (group) {
        const opt = document.createElement('option');
        opt.value = group.id;
        opt.textContent = group.label + ' (' + (group.items ? group.items.length : 0) + ')';
        pointerModalGroupSelect.appendChild(opt);
        if (group.id === prev) hasPrev = true;
      });

      pointerModalGroupFilter = hasPrev ? prev : 'all';
      pointerModalGroupSelect.value = pointerModalGroupFilter;
    }

    function renderPointerModalGroups() {
      if (!pointerModalGroupsEl) return;
      const groups = getPointerGroupsFromApi();
      const pref = getCurrentPointerPref();
      const ptrApi = typeof window !== 'undefined' ? window.RCPointerStyles : null;

      pointerModalGroupsEl.textContent = '';
      const visibleGroups = groups.filter(function (g) {
        return pointerModalGroupFilter === 'all' || g.id === pointerModalGroupFilter;
      });

      if (visibleGroups.length === 0) {
        pointerModalGroupsEl.appendChild(el('div', 'apps-empty mono', 'No pointer styles available.'));
        return;
      }

      visibleGroups.forEach(function (group) {
        const section = el('section', 'mp-pointer-group-section');
        section.setAttribute('data-mp-pointer-group', group.id);
        section.appendChild(el('h3', 'mp-pointer-group-title', group.label));

        const grid = el('div', 'mp-pointer-grid');
        grid.setAttribute('role', 'list');
        grid.setAttribute('aria-label', group.label + ' pointers');

        (group.items || []).forEach(function (spec) {
          const isActive = pref === spec.key;
          const card = el('article', 'retro-inset mp-pointer-card' + (isActive ? ' is-installed' : ''));
          card.setAttribute('role', 'listitem');
          card.setAttribute('data-mp-pointer', spec.key);

          const previews = el('div', 'mp-pointer-card-previews');
          previews.setAttribute('aria-hidden', 'true');
          if (ptrApi && typeof ptrApi.buildPointerDataUri === 'function') {
            ['default', 'pointer'].forEach(function (variant) {
              const img = document.createElement('img');
              img.className = 'mp-pointer-card-img';
              img.width = 28;
              img.height = 28;
              img.alt = '';
              img.src = ptrApi.buildPointerDataUri(spec, variant);
              previews.appendChild(img);
            });
          }
          card.appendChild(previews);

          const titleRow = el('div', 'mp-card-title-row');
          titleRow.appendChild(el('strong', 'mp-card-title', spec.label || spec.key));
          if (isActive) {
            const badge = el('span', 'retro-tag am-badge-installed am-active-badge');
            badge.setAttribute('aria-label', 'Active');
            badge.title = 'Active';
            badge.appendChild(createCheckIconSvg(11));
            titleRow.appendChild(badge);
          }
          card.appendChild(titleRow);

          card.appendChild(el('p', 'mp-card-desc mp-style-sub', spec.shape || 'custom'));

          const actions = el('div', 'mp-card-actions');
          const applyBtn = el('button', 'retro-btn retro-btn-sm' + (isActive ? ' am-active-btn' : ' am-apply-check-btn'));
          applyBtn.type = 'button';
          applyBtn.disabled = isActive;
          if (isActive) {
            applyBtn.setAttribute('aria-label', 'Active');
            applyBtn.title = 'Active';
            applyBtn.appendChild(createCheckIconSvg(12));
          } else {
            applyBtn.setAttribute('aria-label', 'Apply');
            applyBtn.title = 'Apply';
            applyBtn.appendChild(createCheckIconSvg(13));
          }
          applyBtn.addEventListener('click', function () {
            applyPointerChoice(spec.key, spec.label || spec.key);
          });
          actions.appendChild(applyBtn);
          card.appendChild(actions);

          grid.appendChild(card);
        });

        section.appendChild(grid);
        pointerModalGroupsEl.appendChild(section);
      });
    }

    function renderPointerModal() {
      const groups = getPointerGroupsFromApi();
      renderPointerModalPreview();
      renderPointerModalGroupSelect(groups);
      renderPointerModalGroups();
    }

    function openPointerModal() {
      ensurePointerModal();
      renderPointerModal();
      pointerModalBackdrop.hidden = false;
      if (pointerModalCloseBtn) pointerModalCloseBtn.focus();
    }

    function closePointerModal() {
      if (!pointerModalBackdrop) return;
      pointerModalBackdrop.hidden = true;
      if (pointerCustomBtnEl && typeof pointerCustomBtnEl.focus === 'function') {
        pointerCustomBtnEl.focus();
      }
    }

    function renderStyles() {
      if (!stylesApi || !stylesGridEl || !styleCountLabel) return;
      const activeKey = typeof stylesApi.getActiveKey === 'function' ? stylesApi.getActiveKey() : 'classic';
      const builtins = typeof stylesApi.getBuiltinStyles === 'function' ? stylesApi.getBuiltinStyles() : [];

      const all = builtins.map(function (b) {
        return Object.assign({ isBuiltin: true }, b);
      });

      const visible = all.filter(function (entry) {
        const isActive = entry.key === activeKey;
        if (styleFilterMode === 'active' && !isActive) return false;
        if (!styleFilterText) return true;
        const hay = [
          entry.name || '',
          entry.key || '',
          entry.pointer && entry.pointer.shape ? entry.pointer.shape : ''
        ].join(' ').toLowerCase();
        return hay.indexOf(styleFilterText) !== -1;
      });

      styleCountLabel.textContent = visible.length + ' / ' + all.length;
      stylesGridEl.textContent = '';

      if (visible.length === 0) {
        stylesGridEl.appendChild(el('div', 'apps-empty mono', 'No styles match your filter.'));
        return;
      }

      const swatchVars = ['--d-bg', '--d-surface', '--d-surface2', '--d-accent', '--d-accent2', '--d-text'];
      visible.forEach(function (entry) {
        const isActive = entry.key === activeKey;
        const card = el('article', 'retro-inset mp-card' + (isActive ? ' is-installed' : ''));
        card.setAttribute('role', 'listitem');
        card.setAttribute('data-mp-style', entry.key);

        const winPreview = el('div', 'mp-style-win-preview');
        winPreview.setAttribute('data-mp-style-window-icon', 'true');
        winPreview.setAttribute('aria-hidden', 'true');
        winPreview.appendChild(createStyleWindowIconSvg(entry));
        card.appendChild(winPreview);

        const headerRow = el('div', 'mp-style-header-row');
        const swatches = el('div', 'mp-style-swatches');
        swatches.setAttribute('aria-hidden', 'true');
        const pal = entry.palette || {};
        swatchVars.forEach(function (cssVar) {
          const sw = el('span', 'mp-style-swatch');
          sw.style.backgroundColor = pal[cssVar] || '#ffffff';
          swatches.appendChild(sw);
        });
        headerRow.appendChild(swatches);
        const ptrApi = typeof window !== 'undefined' ? window.RCPointerStyles : null;
        if (entry.pointer && ptrApi && typeof ptrApi.buildPointerDataUri === 'function') {
          const ptrImg = document.createElement('img');
          ptrImg.className = 'mp-style-ptr-preview';
          ptrImg.width = 24;
          ptrImg.height = 24;
          ptrImg.alt = '';
          ptrImg.setAttribute('aria-hidden', 'true');
          ptrImg.title = 'Pointer: ' + (entry.pointer.shape || 'custom');
          ptrImg.src = ptrApi.buildPointerDataUri(entry.pointer, 'default');
          headerRow.appendChild(ptrImg);
        }
        card.appendChild(headerRow);

        const titleRow = el('div', 'mp-card-title-row');
        titleRow.appendChild(el('strong', 'mp-card-title', entry.name || entry.key));
        if (isActive) {
          const activeBadge = el('span', 'retro-tag am-badge-installed am-active-badge');
          activeBadge.setAttribute('aria-label', 'Active');
          activeBadge.title = 'Active';
          activeBadge.appendChild(createCheckIconSvg(11));
          titleRow.appendChild(activeBadge);
        }
        card.appendChild(titleRow);

        const subParts = [];
        if (entry.pointer && entry.pointer.shape) subParts.push('pointer: ' + entry.pointer.shape);
        if (subParts.length > 0) {
          card.appendChild(el('p', 'mp-card-desc mp-style-sub', subParts.join(' · ')));
        }

        const actions = el('div', 'mp-card-actions');
        const applyBtn = el('button', 'retro-btn retro-btn-sm' + (isActive ? ' am-active-btn' : ' am-apply-check-btn'));
        applyBtn.type = 'button';
        applyBtn.disabled = isActive;
        if (isActive) {
          applyBtn.setAttribute('aria-label', 'Active');
          applyBtn.title = 'Active';
          applyBtn.appendChild(createCheckIconSvg(12));
        } else {
          applyBtn.setAttribute('aria-label', 'Apply');
          applyBtn.title = 'Apply';
          applyBtn.appendChild(createCheckIconSvg(13));
        }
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
    }

    /* ------------------------------------------------------------------------
       Tab 1: Storage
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

      const marketplaceInstalled = getApps()
        .filter(function (app) {
          if (!app || !app.slug || app.source === 'INSTALLED') return false;
          if (isProtectedSystemApp(app.slug) || isDefaultUnhiddenApp(app.slug)) return false;
          return !isAppHidden(app.slug);
        })
        .sort(function (a, b) {
          return String(a.title || a.slug).localeCompare(String(b.title || b.slug));
        });
      const totalInstalledCount = summary.appCount + marketplaceInstalled.length;

      const statsRow = el('div', 'am-storage-stats');
      [
        { label: 'Installed Apps', value: String(totalInstalledCount) },
        { label: 'Stored Files', value: String(summary.totalFiles) },
        { label: 'Total Size', value: formatBytes(summary.totalBytes) }
      ].forEach(function (s) {
        const card = el('div', 'retro-inset am-stat-card');
        card.appendChild(el('div', 'kpi-label', s.label));
        card.appendChild(el('div', 'kpi-value mono', s.value));
        statsRow.appendChild(card);
      });
      panel.appendChild(statsRow);

      if (summary.items.length === 0 && marketplaceInstalled.length === 0) {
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
        ['Application', 'Files', 'Size', 'Share', 'Action'].forEach(function (label) {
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
            nameCell.appendChild(el('span', 'retro-tag am-badge-external', 'External'));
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

            const actionCell = document.createElement('td');
            const uninstallBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Uninstall');
            uninstallBtn.type = 'button';
            uninstallBtn.addEventListener('click', async function () {
              const confirmed = await window.RCDialog.confirm(
                'Uninstall custom app "' + (item.name || item.slug) + '" (' + item.slug + ')?\n' +
                'This removes its stored files, closes its window, and clears its usage statistics.',
                { title: 'Uninstall App', okText: 'Uninstall', danger: true }
              );
              if (!confirmed) return;
              uninstallBtn.disabled = true;
              try {
                await onUninstallApp(item.slug);
                if (!destroyed) {
                  setBanner('Uninstalled "' + (item.name || item.slug) + '".', 'info');
                  renderStorage();
                }
              } catch (err) {
                if (!destroyed) {
                  setBanner('Uninstall failed: ' + (err && err.message ? err.message : String(err)), 'error');
                  uninstallBtn.disabled = false;
                }
              }
            });
            actionCell.appendChild(uninstallBtn);
            tr.appendChild(actionCell);

            tbody.appendChild(tr);
          });

        marketplaceInstalled.forEach(function (app) {
          const tr = document.createElement('tr');

          const nameCell = document.createElement('td');
          nameCell.appendChild(el('strong', null, app.title || app.slug));
          tr.appendChild(nameCell);

          tr.appendChild(el('td', 'mono', '—'));
          tr.appendChild(el('td', 'mono', '—'));
          tr.appendChild(el('td', 'mono', '—'));

          const actionCell = document.createElement('td');
          const uninstallBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Uninstall');
          uninstallBtn.type = 'button';
          uninstallBtn.addEventListener('click', async function () {
            uninstallBtn.disabled = true;
            try {
              await onToggleHidden(app.slug, true);
              if (!destroyed) {
                setBanner('Uninstalled "' + (app.title || app.slug) + '" from your profile.', 'info');
                renderStorage();
              }
            } catch (err) {
              if (!destroyed) {
                setBanner('Could not uninstall: ' + (err && err.message ? err.message : String(err)), 'error');
                uninstallBtn.disabled = false;
              }
            }
          });
          actionCell.appendChild(uninstallBtn);
          tr.appendChild(actionCell);

          tbody.appendChild(tr);
        });

        table.appendChild(tbody);
        tableWrap.appendChild(table);
        panel.appendChild(tableWrap);
      }
    }

    /* ------------------------------------------------------------------------
       Tab 2: Profile (Export / Recovery / Import)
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
          value: (function () {
            const kem = user.kem || 'ML-KEM-512';
            return (user.kdf === 'Argon2id' && user.argon2)
              ? ('Argon2id (' + Math.round(user.argon2.m / 1024) + ' MiB, t=' + user.argon2.t + ') + ' + kem)
              : (Number(user.iterations || 600000).toLocaleString() + ' PBKDF2 + ' + kem);
          })()
        },
        { label: 'Last Export', value: user.lastExportAt ? user.lastExportAt.slice(0, 10) : 'Never' }
      ].forEach(function (s) {
        const c = el('div', 'retro-inset am-stat-card');
        c.appendChild(el('div', 'kpi-label', s.label));
        c.appendChild(el('div', 'kpi-value mono', s.value));
        stats.appendChild(c);
      });
      const summaryRow = el('div', 'am-profile-summary');
      summaryRow.appendChild(stats);

      const quickRow = el('div', 'am-profile-actions-col');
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
      const iamCtx = (root.RCIAM && typeof root.RCIAM.getEffectiveContext === 'function')
        ? root.RCIAM.getEffectiveContext(user.username)
        : null;
      const canExportOrDelete = !iamCtx || !iamCtx.permissions || iamCtx.permissions.exportProfiles !== false;
      if (!canExportOrDelete) {
        delBtn.disabled = true;
        delBtn.title = 'Disabled by organization permissions';
      }
      delBtn.addEventListener('click', async function () {
        if (!canExportOrDelete) return;
        if (loginUI) {
          const deleted = await loginUI.showDeleteProfileModal();
          if (deleted && root.RCIAM && typeof root.RCIAM.pruneRemovedUser === 'function') {
            root.RCIAM.pruneRemovedUser(user.username);
          }
          if (deleted && !destroyed) renderProfile();
        }
      });
      quickRow.appendChild(chpwBtn);
      quickRow.appendChild(lockBtn);
      quickRow.appendChild(logoutBtn);
      quickRow.appendChild(delBtn);
      summaryRow.appendChild(quickRow);
      infoCard.appendChild(summaryRow);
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
      if (!canExportOrDelete) {
        expPw.disabled = true;
        expBtn.disabled = true;
        expRecBtn.disabled = true;
        expBtn.title = 'Disabled by organization permissions';
        expRecBtn.title = 'Disabled by organization permissions';
        exportCard.appendChild(el('p', 'am-profile-note',
          'Exporting and deleting profiles is disabled by your organization administrator.'
        ));
      }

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
        if (mode === 'replace' && !(await window.RCDialog.confirm('Replace the existing profile with data from this file?', { title: 'Replace Profile', okText: 'Replace', danger: true }))) {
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

      const transferGrid = el('div', 'am-profile-transfer-grid');
      transferGrid.appendChild(exportCard);
      transferGrid.appendChild(importCard);
      panel.appendChild(transferGrid);
    }

    // Initial render
    setTab('storage');

    return {
      el: rootEl,
      setTab: setTab,
      refresh: function () {
        if (destroyed) return;
        if (activeTab === 'storage') renderStorage();
        else if (activeTab === 'profile') renderProfile();
        else if (activeTab === 'api-keys') renderApiKeys();
        else if (activeTab === 'styles') {
          initStylesPanel();
          renderStyles();
          if (pointerModalBackdrop && !pointerModalBackdrop.hidden) {
            renderPointerModal();
          }
        }
      },
      destroy: function () {
        destroyed = true;
        if (pointerModalKeyHandler) {
          document.removeEventListener('keydown', pointerModalKeyHandler);
          pointerModalKeyHandler = null;
        }
        if (apiKeysPanelCtrl && typeof apiKeysPanelCtrl.destroy === 'function') {
          apiKeysPanelCtrl.destroy();
          apiKeysPanelCtrl = null;
        }
      }
    };
  }

  root.AppManagerUI = {
    buildView: buildView
  };
})(typeof window !== 'undefined' ? window : globalThis);
