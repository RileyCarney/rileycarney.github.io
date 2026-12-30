/* ==========================================================================
   apps/browser/app.js
   Interactive UI controller for the carn.si Browser app.
   ========================================================================== */
(function () {
  'use strict';

  const Core = window.BrowserCore;
  if (!Core) return;

  const STORAGE_BOOKMARKS = 'carnsi_browser_bookmarks_v1';
  const STORAGE_HISTORY = 'carnsi_browser_history_v1';
  const STORAGE_ENGINE = 'carnsi_browser_engine_v1';

  const el = {
    tabs: document.getElementById('br-tabs'),
    newTabBtn: document.getElementById('br-new-tab-btn'),
    backBtn: document.getElementById('br-back-btn'),
    forwardBtn: document.getElementById('br-forward-btn'),
    reloadBtn: document.getElementById('br-reload-btn'),
    homeBtn: document.getElementById('br-home-btn'),
    omniboxForm: document.getElementById('br-omnibox-form'),
    secBadge: document.getElementById('br-sec-badge'),
    urlInput: document.getElementById('br-url-input'),
    bookmarkBtn: document.getElementById('br-bookmark-btn'),
    openExtLink: document.getElementById('br-open-ext-link'),
    historyBtn: document.getElementById('br-history-btn'),
    bookmarksBar: document.getElementById('br-bookmarks-bar'),
    embedBanner: document.getElementById('br-embed-banner'),
    bannerExtLink: document.getElementById('br-banner-ext-link'),
    bannerDismiss: document.getElementById('br-banner-dismiss'),
    errorBar: document.getElementById('br-error-bar'),
    errorMsg: document.getElementById('br-error-msg'),
    errorDismiss: document.getElementById('br-error-dismiss'),
    homeView: document.getElementById('br-home-view'),
    homeForm: document.getElementById('br-home-form'),
    homeInput: document.getElementById('br-home-input'),
    engineSelect: document.getElementById('br-engine-select'),
    addBmBtn: document.getElementById('br-add-bm-btn'),
    speedDial: document.getElementById('br-speed-dial'),
    homeHistory: document.getElementById('br-home-history'),
    homeClearHistory: document.getElementById('br-home-clear-history'),
    frameWrap: document.getElementById('br-frame-wrap'),
    loadingBar: document.getElementById('br-loading-bar'),
    viewport: document.getElementById('br-viewport'),
    drawer: document.getElementById('br-drawer'),
    drawerClose: document.getElementById('br-drawer-close'),
    drawerTabHistory: document.getElementById('br-drawer-tab-history'),
    drawerTabBookmarks: document.getElementById('br-drawer-tab-bookmarks'),
    drawerHistoryPane: document.getElementById('br-drawer-history-pane'),
    drawerBookmarksPane: document.getElementById('br-drawer-bookmarks-pane'),
    historySearch: document.getElementById('br-history-search'),
    historyClearBtn: document.getElementById('br-history-clear-btn'),
    historyList: document.getElementById('br-history-list'),
    bmAddForm: document.getElementById('br-bm-add-form'),
    bmTitle: document.getElementById('br-bm-title'),
    bmUrl: document.getElementById('br-bm-url'),
    bmList: document.getElementById('br-bm-list'),
    bmResetBtn: document.getElementById('br-bm-reset-btn'),
    statusText: document.getElementById('br-status-text'),
    statusUrl: document.getElementById('br-status-url')
  };

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_err) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {
      // ignore storage quota errors
    }
  }

  const state = {
    tabs: [Core.createTabState({ url: Core.HOME_URL })],
    activeTabId: null,
    bookmarks: loadBookmarks(),
    history: loadHistory(),
    engine: loadEngine(),
    loadTimer: null,
    lastMountedUrl: null
  };
  state.activeTabId = state.tabs[0].id;

  function loadBookmarks() {
    const saved = readJson(STORAGE_BOOKMARKS, null);
    if (Array.isArray(saved) && saved.length > 0) {
      let migrated = false;
      const cleaned = saved
        .filter(function (b) {
          return b && typeof b.url === 'string' && b.url.trim();
        })
        .map(function (b) {
          if (b.url.trim() === 'https://info.cern.ch/hypertext/WWW/TheProject.html') {
            migrated = true;
            return Object.assign({}, b, { url: 'http://info.cern.ch/hypertext/WWW/TheProject.html' });
          }
          return b;
        });
      if (migrated) {
        writeJson(STORAGE_BOOKMARKS, cleaned);
      }
      return cleaned;
    }
    return Core.DEFAULT_BOOKMARKS.slice();
  }

  function loadHistory() {
    const saved = readJson(STORAGE_HISTORY, []);
    return Array.isArray(saved) ? saved : [];
  }

  function loadEngine() {
    try {
      const saved = localStorage.getItem(STORAGE_ENGINE);
      if (saved && Object.prototype.hasOwnProperty.call(Core.SEARCH_ENGINES, saved)) {
        return saved;
      }
    } catch (_err) {
      // ignore
    }
    return 'wikipedia';
  }

  function getActiveTab() {
    return state.tabs.find(function (t) { return t.id === state.activeTabId; }) || state.tabs[0];
  }

  function replaceTab(updated) {
    const idx = state.tabs.findIndex(function (t) { return t.id === updated.id; });
    if (idx >= 0) {
      state.tabs[idx] = updated;
    }
  }

  function clearLoadTimer() {
    if (state.loadTimer) {
      clearTimeout(state.loadTimer);
      state.loadTimer = null;
    }
  }

  function setError(message) {
    if (!message) {
      el.errorBar.hidden = true;
      el.errorMsg.textContent = '';
      return;
    }
    el.errorMsg.textContent = message;
    el.errorBar.hidden = false;
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      const d = new Date(ts);
      return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_err) {
      return '';
    }
  }

  function openExternalUrl(url) {
    return Core.isExternalHttpUrl(url) ? url : null;
  }

  function syncFrame(tab, forceReload) {
    if (Core.isHomeUrl(tab.url)) {
      clearLoadTimer();
      el.homeView.hidden = false;
      el.frameWrap.hidden = true;
      el.loadingBar.hidden = true;
      if (state.lastMountedUrl !== Core.HOME_URL) {
        el.viewport.src = 'about:blank';
        state.lastMountedUrl = Core.HOME_URL;
      }
      return;
    }

    el.homeView.hidden = true;
    el.frameWrap.hidden = false;

    if (forceReload || state.lastMountedUrl !== tab.url) {
      clearLoadTimer();
      el.loadingBar.hidden = false;
      el.statusText.textContent = 'Loading ' + Core.extractDisplayHost(tab.url) + '…';
      state.lastMountedUrl = tab.url;
      el.viewport.setAttribute('sandbox', 'allow-scripts allow-forms allow-downloads allow-pointer-lock allow-presentation');
      el.viewport.src = tab.url;
      // Clear spinner if iframe stalls (common when X-Frame-Options blocks it)
      state.loadTimer = setTimeout(function () {
        el.loadingBar.hidden = true;
        const active = getActiveTab();
        if (active && active.id === tab.id) {
          el.statusText.textContent = 'Loaded (if blank, try Open in New Tab)';
        }
      }, 6000);
    }
  }

  function renderTabs() {
    el.tabs.innerHTML = '';
    state.tabs.forEach(function (tab) {
      const node = document.createElement('div');
      node.className = 'br-tab' + (tab.id === state.activeTabId ? ' is-active' : '');
      node.setAttribute('role', 'tab');
      node.setAttribute('aria-selected', tab.id === state.activeTabId ? 'true' : 'false');
      node.tabIndex = 0;

      const title = document.createElement('span');
      title.className = 'br-tab-title';
      title.textContent = tab.title || 'New Tab';
      title.title = tab.url || 'New Tab';
      node.appendChild(title);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'br-tab-close';
      closeBtn.setAttribute('aria-label', 'Close tab ' + (tab.title || 'New Tab'));
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', function (evt) {
        evt.stopPropagation();
        closeTab(tab.id);
      });
      node.appendChild(closeBtn);

      node.addEventListener('click', function () {
        switchTab(tab.id);
      });
      node.addEventListener('keydown', function (evt) {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          switchTab(tab.id);
        }
      });

      el.tabs.appendChild(node);
    });
  }

  function renderBookmarksBar() {
    el.bookmarksBar.innerHTML = '';
    state.bookmarks.forEach(function (bm) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'br-bm-chip';
      btn.textContent = bm.title || Core.extractDisplayHost(bm.url);
      btn.title = bm.url;
      btn.addEventListener('click', function () {
        navigateCurrent(bm.url, bm.title);
      });
      el.bookmarksBar.appendChild(btn);
    });
  }

  function renderSpeedDial() {
    el.speedDial.innerHTML = '';
    state.bookmarks.forEach(function (bm) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'br-dial-tile';
      tile.title = bm.url;

      const title = document.createElement('span');
      title.className = 'br-dial-title';
      title.textContent = bm.title || Core.extractDisplayHost(bm.url);

      const url = document.createElement('span');
      url.className = 'br-dial-url';
      url.textContent = bm.url;

      tile.appendChild(title);
      tile.appendChild(url);

      if (bm.tag) {
        const tag = document.createElement('span');
        tag.className = 'br-dial-tag';
        tag.textContent = bm.tag;
        tile.appendChild(tag);
      }

      tile.addEventListener('click', function () {
        navigateCurrent(bm.url, bm.title);
      });

      el.speedDial.appendChild(tile);
    });
  }

  function renderHomeHistory() {
    el.homeHistory.innerHTML = '';
    const recent = state.history.slice(0, 6);
    if (recent.length === 0) {
      const p = document.createElement('p');
      p.className = 'br-empty';
      p.textContent = 'No browsing history yet.';
      el.homeHistory.appendChild(p);
      return;
    }
    recent.forEach(function (item) {
      el.homeHistory.appendChild(createHistoryRow(item, -1, false));
    });
  }

  function createHistoryRow(item, index, allowDelete) {
    const row = document.createElement('div');
    row.className = 'br-list-row';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'br-list-open';
    const title = document.createElement('span');
    title.className = 'br-list-title';
    title.textContent = item.title || Core.extractDisplayHost(item.url);
    const meta = document.createElement('span');
    meta.className = 'br-list-meta';
    meta.textContent = (formatTime(item.ts) ? formatTime(item.ts) + ' · ' : '') + item.url;
    openBtn.appendChild(title);
    openBtn.appendChild(meta);
    openBtn.addEventListener('click', function () {
      navigateCurrent(item.url, item.title);
      setDrawerOpen(false);
    });
    row.appendChild(openBtn);

    if (allowDelete && index >= 0) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'br-btn br-btn-sm';
      delBtn.setAttribute('aria-label', 'Remove history entry');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', function () {
        state.history.splice(index, 1);
        writeJson(STORAGE_HISTORY, state.history);
        renderHistoryList();
        renderHomeHistory();
      });
      row.appendChild(delBtn);
    }

    return row;
  }

  function renderHistoryList() {
    el.historyList.innerHTML = '';
    const q = el.historySearch.value.trim().toLowerCase();
    const filtered = state.history
      .map(function (item, idx) { return { item: item, idx: idx }; })
      .filter(function (pair) {
        if (!q) return true;
        return String(pair.item.title || '').toLowerCase().includes(q) ||
          String(pair.item.url || '').toLowerCase().includes(q);
      });

    if (filtered.length === 0) {
      const p = document.createElement('p');
      p.className = 'br-empty';
      p.textContent = q ? 'No matching history items.' : 'History is empty.';
      el.historyList.appendChild(p);
      return;
    }

    filtered.forEach(function (pair) {
      el.historyList.appendChild(createHistoryRow(pair.item, pair.idx, true));
    });
  }

  function renderBookmarksList() {
    el.bmList.innerHTML = '';
    if (state.bookmarks.length === 0) {
      const p = document.createElement('p');
      p.className = 'br-empty';
      p.textContent = 'No bookmarks saved.';
      el.bmList.appendChild(p);
      return;
    }

    state.bookmarks.forEach(function (bm, idx) {
      const row = document.createElement('div');
      row.className = 'br-list-row';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'br-list-open';
      const title = document.createElement('span');
      title.className = 'br-list-title';
      title.textContent = bm.title || Core.extractDisplayHost(bm.url);
      const meta = document.createElement('span');
      meta.className = 'br-list-meta';
      meta.textContent = bm.url;
      openBtn.appendChild(title);
      openBtn.appendChild(meta);
      openBtn.addEventListener('click', function () {
        navigateCurrent(bm.url, bm.title);
        setDrawerOpen(false);
      });
      row.appendChild(openBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'br-btn br-btn-sm br-btn-danger';
      delBtn.setAttribute('aria-label', 'Delete bookmark');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', function () {
        state.bookmarks.splice(idx, 1);
        writeJson(STORAGE_BOOKMARKS, state.bookmarks);
        renderBookmarksBar();
        renderSpeedDial();
        renderBookmarksList();
        renderChrome();
      });
      row.appendChild(delBtn);

      el.bmList.appendChild(row);
    });
  }

  function renderChrome() {
    const tab = getActiveTab();
    if (!tab) return;

    const isHome = Core.isHomeUrl(tab.url);
    const sec = Core.getSecurityState(tab.url);
    el.secBadge.dataset.level = sec.level;
    el.secBadge.textContent = sec.short;
    el.secBadge.title = sec.label;

    if (document.activeElement !== el.urlInput) {
      el.urlInput.value = isHome ? '' : tab.url;
    }

    el.backBtn.disabled = !Core.canGoBack(tab);
    el.forwardBtn.disabled = !Core.canGoForward(tab);

    el.bookmarkBtn.disabled = isHome;
    const saved = Core.isBookmarked(state.bookmarks, tab.url);
    el.bookmarkBtn.classList.toggle('is-bookmarked', saved);
    el.bookmarkBtn.innerHTML = saved ? '&#9733;' : '&#9734;';
    el.bookmarkBtn.title = saved ? 'Remove bookmark' : 'Bookmark this page';

    const extUrl = openExternalUrl(tab.url);
    if (extUrl) {
      el.openExtLink.href = extUrl;
      el.openExtLink.classList.remove('is-disabled');
      el.openExtLink.removeAttribute('aria-disabled');
      el.bannerExtLink.href = extUrl;
    } else {
      el.openExtLink.href = '#';
      el.openExtLink.classList.add('is-disabled');
      el.openExtLink.setAttribute('aria-disabled', 'true');
      el.bannerExtLink.href = '#';
    }

    el.embedBanner.hidden = !tab.showBanner || !extUrl;
    el.statusUrl.textContent = tab.url;
    if (isHome) {
      el.statusText.textContent = 'Ready';
    }
  }

  function renderAll(forceReload) {
    const tab = getActiveTab();
    renderTabs();
    renderChrome();
    renderBookmarksBar();
    renderSpeedDial();
    renderHomeHistory();
    if (tab) syncFrame(tab, Boolean(forceReload));
  }

  function navigateCurrent(rawInput, preferredTitle) {
    const res = Core.normalizeInput(rawInput, state.engine);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError('');
    const current = getActiveTab();
    const updated = Core.navigateTab(current, res.url, preferredTitle || (res.type === 'search' ? 'Search: ' + res.query : ''));
    replaceTab(updated);

    if (!Core.isHomeUrl(res.url)) {
      state.history = Core.addHistoryEntry(state.history, {
        title: updated.title,
        url: res.url,
        ts: Date.now()
      });
      writeJson(STORAGE_HISTORY, state.history);
    }

    el.urlInput.blur();
    renderAll(false);
    if (!el.drawer.hidden) {
      renderHistoryList();
    }
  }

  function createNewTab(initialUrl) {
    const tab = Core.createTabState({ url: initialUrl || Core.HOME_URL });
    state.tabs.push(tab);
    state.activeTabId = tab.id;
    setError('');
    renderAll(false);
    if (Core.isHomeUrl(tab.url)) {
      el.homeInput.focus();
    }
  }

  function switchTab(tabId) {
    if (tabId === state.activeTabId) return;
    if (!state.tabs.some(function (t) { return t.id === tabId; })) return;
    state.activeTabId = tabId;
    setError('');
    renderAll(false);
  }

  function closeTab(tabId) {
    if (state.tabs.length <= 1) {
      // Reset last tab to home instead of leaving zero tabs
      const reset = Core.createTabState({ url: Core.HOME_URL });
      state.tabs = [reset];
      state.activeTabId = reset.id;
      renderAll(false);
      return;
    }
    const idx = state.tabs.findIndex(function (t) { return t.id === tabId; });
    if (idx < 0) return;
    state.tabs.splice(idx, 1);
    if (state.activeTabId === tabId) {
      const nextIdx = Math.min(idx, state.tabs.length - 1);
      state.activeTabId = state.tabs[nextIdx].id;
    }
    renderAll(false);
  }

  function setDrawerOpen(open, pane) {
    el.drawer.hidden = !open;
    el.historyBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      switchDrawerPane(pane || 'history');
      renderHistoryList();
      renderBookmarksList();
    }
  }

  function switchDrawerPane(pane) {
    const isBookmarks = pane === 'bookmarks';
    el.drawerTabHistory.classList.toggle('is-active', !isBookmarks);
    el.drawerTabHistory.setAttribute('aria-selected', !isBookmarks ? 'true' : 'false');
    el.drawerTabBookmarks.classList.toggle('is-active', isBookmarks);
    el.drawerTabBookmarks.setAttribute('aria-selected', isBookmarks ? 'true' : 'false');
    el.drawerHistoryPane.hidden = isBookmarks;
    el.drawerBookmarksPane.hidden = !isBookmarks;
  }

  function clearAllHistory() {
    state.history = [];
    writeJson(STORAGE_HISTORY, state.history);
    renderHistoryList();
    renderHomeHistory();
    el.statusText.textContent = 'History cleared';
  }

  // Event listeners
  el.omniboxForm.addEventListener('submit', function (evt) {
    evt.preventDefault();
    navigateCurrent(el.urlInput.value);
  });

  el.homeForm.addEventListener('submit', function (evt) {
    evt.preventDefault();
    const val = el.homeInput.value;
    el.homeInput.value = '';
    navigateCurrent(val);
  });

  el.engineSelect.value = state.engine;
  el.engineSelect.addEventListener('change', function () {
    state.engine = el.engineSelect.value;
    try {
      localStorage.setItem(STORAGE_ENGINE, state.engine);
    } catch (_err) {
      // ignore
    }
  });

  el.newTabBtn.addEventListener('click', function () {
    createNewTab(Core.HOME_URL);
  });

  el.backBtn.addEventListener('click', function () {
    const next = Core.goBack(getActiveTab());
    replaceTab(next);
    renderAll(false);
  });

  el.forwardBtn.addEventListener('click', function () {
    const next = Core.goForward(getActiveTab());
    replaceTab(next);
    renderAll(false);
  });

  el.reloadBtn.addEventListener('click', function () {
    const tab = getActiveTab();
    if (Core.isHomeUrl(tab.url)) {
      renderAll(false);
      return;
    }
    syncFrame(tab, true);
  });

  el.homeBtn.addEventListener('click', function () {
    navigateCurrent(Core.HOME_URL);
  });

  el.bookmarkBtn.addEventListener('click', function () {
    const tab = getActiveTab();
    if (Core.isHomeUrl(tab.url)) return;
    const res = Core.toggleBookmark(state.bookmarks, { title: tab.title, url: tab.url });
    state.bookmarks = res.bookmarks;
    writeJson(STORAGE_BOOKMARKS, state.bookmarks);
    el.statusText.textContent = res.added ? 'Bookmarked' : 'Bookmark removed';
    renderBookmarksBar();
    renderSpeedDial();
    renderChrome();
    if (!el.drawer.hidden) renderBookmarksList();
  });

  el.bannerDismiss.addEventListener('click', function () {
    const tab = getActiveTab();
    replaceTab(Object.assign({}, tab, { showBanner: false }));
    el.embedBanner.hidden = true;
  });

  el.errorDismiss.addEventListener('click', function () {
    setError('');
  });

  el.viewport.addEventListener('load', function () {
    clearLoadTimer();
    el.loadingBar.hidden = true;
    const tab = getActiveTab();
    if (tab && !Core.isHomeUrl(tab.url)) {
      el.statusText.textContent = 'Loaded ' + Core.extractDisplayHost(tab.url);
    }
  });

  el.historyBtn.addEventListener('click', function () {
    setDrawerOpen(el.drawer.hidden, 'history');
  });

  el.drawerClose.addEventListener('click', function () {
    setDrawerOpen(false);
  });

  el.drawerTabHistory.addEventListener('click', function () {
    switchDrawerPane('history');
  });

  el.drawerTabBookmarks.addEventListener('click', function () {
    switchDrawerPane('bookmarks');
  });

  el.historySearch.addEventListener('input', renderHistoryList);
  el.historyClearBtn.addEventListener('click', clearAllHistory);
  el.homeClearHistory.addEventListener('click', clearAllHistory);

  el.addBmBtn.addEventListener('click', function () {
    setDrawerOpen(true, 'bookmarks');
    el.bmTitle.focus();
  });

  el.bmAddForm.addEventListener('submit', function (evt) {
    evt.preventDefault();
    const res = Core.normalizeInput(el.bmUrl.value, state.engine);
    if (!res.ok || Core.isHomeUrl(res.url)) {
      setError(res.error || 'Enter a valid http(s) URL or local path.');
      return;
    }
    setError('');
    state.bookmarks.push({
      title: el.bmTitle.value.trim() || Core.deriveTitle(res.url),
      url: res.url,
      tag: Core.extractDisplayHost(res.url)
    });
    writeJson(STORAGE_BOOKMARKS, state.bookmarks);
    el.bmTitle.value = '';
    el.bmUrl.value = '';
    renderBookmarksBar();
    renderSpeedDial();
    renderBookmarksList();
    renderChrome();
  });

  el.bmResetBtn.addEventListener('click', function () {
    state.bookmarks = Core.DEFAULT_BOOKMARKS.slice();
    writeJson(STORAGE_BOOKMARKS, state.bookmarks);
    renderBookmarksBar();
    renderSpeedDial();
    renderBookmarksList();
    renderChrome();
  });

  el.urlInput.addEventListener('focus', function () {
    el.urlInput.select();
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', function (evt) {
    const mod = evt.ctrlKey || evt.metaKey;
    if (mod && evt.key.toLowerCase() === 'l') {
      evt.preventDefault();
      el.urlInput.focus();
      el.urlInput.select();
    } else if (mod && evt.key.toLowerCase() === 't') {
      evt.preventDefault();
      createNewTab(Core.HOME_URL);
    } else if (mod && evt.key.toLowerCase() === 'w') {
      evt.preventDefault();
      closeTab(state.activeTabId);
    } else if (evt.altKey && evt.key === 'ArrowLeft') {
      evt.preventDefault();
      const next = Core.goBack(getActiveTab());
      replaceTab(next);
      renderAll(false);
    } else if (evt.altKey && evt.key === 'ArrowRight') {
      evt.preventDefault();
      const next = Core.goForward(getActiveTab());
      replaceTab(next);
      renderAll(false);
    } else if (evt.key === 'Escape' && !el.drawer.hidden) {
      setDrawerOpen(false);
    }
  });

  // Initial render
  renderAll(false);

  // Support deep link ?url=...
  try {
    const params = new URLSearchParams(window.location.search);
    const startUrl = params.get('url');
    if (startUrl) {
      navigateCurrent(startUrl);
    }
  } catch (_err) {
    // ignore
  }
})();
