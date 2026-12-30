/* carn.si Site Cache & Major Branch Switcher UI (silent caching, Settings-integrated) */
(function () {
  'use strict';

  // Skip inside embedded iframes only
  if (window.self !== window.top) {
    return;
  }

  function isRootPagePath(pathname) {
    var p = String(pathname || '');
    return p === '/' || p === '/index.html';
  }

  if (isRootPagePath(window.location && window.location.pathname)) {
    return;
  }

  var canUseServiceWorker = Boolean(
    window.location.protocol !== 'file:' &&
    'serviceWorker' in navigator &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:')
  );

  var LOAD_TIMEOUT_MS = 3000;
  var currentScript = document.currentScript;
  var silentMode = Boolean(currentScript && currentScript.getAttribute('data-sc-silent') === 'true');
  var DEFAULT_BRANCH_ID = 'latest';
  var REPO_OWNER = 'RileyCarney';
  var REPO_NAME = 'rileycarney.github.io';
  var REPO_SLUG = REPO_OWNER + '/' + REPO_NAME;

  var state = {
    activeVersion: null,
    versions: [],
    activeDownload: null,
    latestKnown: null,
    updateInfo: null,
  };

  var branchesState = {
    loaded: false,
    loading: false,
    items: [],
    majorItems: [],
    source: '',
    error: '',
  };

  var selectedMajorId = '';

  var downloadError = '';
  var isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  var networkUnavailable = false;
  var initialStateLoaded = false;
  var initLoadTimer = null;
  var branchLoadTimer = null;
  var msgCounter = 0;

  function isSiteCacheOffline() {
    return Boolean(isOffline || networkUnavailable || (typeof navigator !== 'undefined' && navigator.onLine === false));
  }

  function clearInitLoadTimer() {
    if (initLoadTimer !== null) {
      window.clearTimeout(initLoadTimer);
      initLoadTimer = null;
    }
  }

  function clearBranchLoadTimer() {
    if (branchLoadTimer !== null) {
      window.clearTimeout(branchLoadTimer);
      branchLoadTimer = null;
    }
  }

  function scheduleInitLoadTimeout() {
    clearInitLoadTimer();
    initLoadTimer = window.setTimeout(function () {
      initLoadTimer = null;
      if (!initialStateLoaded) {
        networkUnavailable = true;
        refreshStorageEstimate();
        renderAll();
      }
    }, LOAD_TIMEOUT_MS);
  }

  function createRefreshIconSvg() {
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.6');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M13.5 8a5.5 5.5 0 0 1-9.4 3.9');
    var p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M2.5 8a5.5 5.5 0 0 1 9.4-3.9');
    var p3 = document.createElementNS(SVG_NS, 'polyline');
    p3.setAttribute('points', '11.9 1.5 11.9 4.2 9.2 4.2');
    var p4 = document.createElementNS(SVG_NS, 'polyline');
    p4.setAttribute('points', '4.1 14.5 4.1 11.8 6.8 11.8');
    svg.appendChild(p1);
    svg.appendChild(p2);
    svg.appendChild(p3);
    svg.appendChild(p4);
    return svg;
  }
  var swRegistration = null;
  var ui = null;
  var settingsMount = null;
  var modalOpen = false;
  var storageEstimateText = '';

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n <= 0) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
      return d.toISOString().slice(0, 10);
    } catch (_err) {
      return String(iso).slice(0, 10);
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function getActiveWorker() {
    if (navigator.serviceWorker.controller) {
      return navigator.serviceWorker.controller;
    }
    if (swRegistration) {
      return swRegistration.active || swRegistration.waiting || swRegistration.installing || null;
    }
    return null;
  }

  function waitForReadyWorker() {
    return navigator.serviceWorker.ready.then(function (reg) {
      swRegistration = reg;
      if (navigator.serviceWorker.controller) {
        return navigator.serviceWorker.controller;
      }
      if (reg.active) {
        return reg.active;
      }
      return new Promise(function (resolve) {
        var settled = false;
        function done() {
          if (settled) return;
          settled = true;
          resolve(getActiveWorker());
        }
        navigator.serviceWorker.addEventListener('controllerchange', done, { once: true });
        window.setTimeout(done, 2500);
      });
    });
  }

  function sendSwMessage(type, payload) {
    return waitForReadyWorker().then(function (worker) {
      if (!worker) {
        return Promise.reject(new Error('Service worker is not ready yet'));
      }
      return new Promise(function (resolve, reject) {
        var id = 'sc-' + (++msgCounter) + '-' + Date.now();
        var channel = new MessageChannel();
        var timer = window.setTimeout(function () {
          try { channel.port1.close(); } catch (_err) {}
          reject(new Error('Service worker request timed out: ' + type));
        }, 600000);

        channel.port1.onmessage = function (event) {
          window.clearTimeout(timer);
          try { channel.port1.close(); } catch (_err) {}
          var data = event.data;
          if (!data || data.ok === false) {
            reject(new Error((data && data.error) || 'Service worker error'));
          } else {
            resolve(data.data);
          }
        };

        var msg = Object.assign({}, payload || {}, { type: type, id: id });
        worker.postMessage(msg, [channel.port2]);
      });
    });
  }

  function applyState(nextState) {
    if (!nextState || typeof nextState !== 'object') return;
    initialStateLoaded = true;
    clearInitLoadTimer();
    state.activeVersion = nextState.activeVersion || null;
    state.versions = Array.isArray(nextState.versions) ? nextState.versions : [];
    state.activeDownload = nextState.activeDownload || null;
    state.latestKnown = nextState.latestKnown || null;
    state.updateInfo = nextState.updateInfo || null;
    renderAll();
  }

  function checkIamVersionAllowed(branchId) {
    if (!window.RCIAM || typeof window.RCIAM.isSiteVersionAllowed !== 'function') {
      return { allowed: true, reason: '' };
    }
    var user = null;
    if (window.RCSession && typeof window.RCSession.getCurrentUser === 'function') {
      try { user = window.RCSession.getCurrentUser(); } catch (_err) { user = null; }
    }
    return window.RCIAM.isSiteVersionAllowed(user ? user.username : null, branchId);
  }

  function findCachedByBranchId(branchId) {
    if (!branchId) return null;
    for (var i = 0; i < state.versions.length; i++) {
      var v = state.versions[i];
      if (v.id === branchId || v.branch === branchId) return v;
    }
    return null;
  }

  function refreshStorageEstimate() {
    if (!navigator.storage || typeof navigator.storage.estimate !== 'function') {
      storageEstimateText = '';
      return;
    }
    navigator.storage.estimate().then(function (est) {
      if (est && typeof est.usage === 'number') {
        var line = 'Storage used: ' + formatBytes(est.usage);
        if (typeof est.quota === 'number' && est.quota > 0) {
          line += ' / ' + formatBytes(est.quota);
        }
        storageEstimateText = line;
        renderAll();
      }
    }).catch(function () {
      // Ignore estimate failures
    });
  }

  /* ------------------------------ UI Building ------------------------------ */

  function ensureSettingsMount() {
    if (silentMode) return null;
    if (!settingsMount) {
      settingsMount = document.getElementById('settings-site-versions-body');
    }
    return settingsMount;
  }

  function ensureOverlayUi() {
    if (silentMode || ui) return ui;
    if (!document.body) return null;
    if (isRootPagePath(window.location && window.location.pathname)) return null;
    if (document.querySelector('.landing-nav')) return null;

    var root = el('div', 'sc-root');
    root.id = 'sc-root';

    // Escape-hatch pill shown ONLY on historical branches lacking the Settings section
    var pill = el('button', 'sc-pill');
    pill.type = 'button';
    pill.id = 'sc-version-pill';
    pill.hidden = true;
    pill.setAttribute('aria-haspopup', 'dialog');
    pill.setAttribute('aria-expanded', 'false');
    pill.title = 'Switch cached website branch';

    var pillDot = el('span', 'sc-pill-dot');
    pillDot.setAttribute('aria-hidden', 'true');
    var pillText = el('span', 'sc-pill-text', 'Settings');
    pill.appendChild(pillDot);
    pill.appendChild(pillText);

    // Update available prompt banner (never shown during initial silent caching)
    var updateToast = el('div', 'sc-toast');
    updateToast.setAttribute('role', 'alert');
    updateToast.hidden = true;
    var updHeader = el('div', 'sc-toast-header');
    var updTitle = el('span', 'sc-toast-title', 'Update available');
    updHeader.appendChild(updTitle);
    var updBody = el('div', 'sc-toast-body', '');
    var updActions = el('div', 'sc-toast-actions');
    var updNowBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Update Now');
    updNowBtn.type = 'button';
    var updKeepBtn = el('button', 'sc-btn sc-btn-sm', 'Keep Current Version');
    updKeepBtn.type = 'button';
    updActions.appendChild(updNowBtn);
    updActions.appendChild(updKeepBtn);
    updateToast.appendChild(updHeader);
    updateToast.appendChild(updBody);
    updateToast.appendChild(updActions);

    // Fallback modal for historical branches that do not contain #settings-site-versions-body
    var backdrop = el('div', 'sc-backdrop');
    backdrop.hidden = true;

    var modal = el('div', 'sc-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sc-modal-title');

    var modalHeader = el('div', 'sc-modal-header');
    var titleWrap = el('div');
    var modalTitle = el('h2', 'sc-modal-title', 'Website Version & Cache');
    modalTitle.id = 'sc-modal-title';
    var modalSubtitle = el('p', 'sc-modal-subtitle', '');
    titleWrap.appendChild(modalTitle);
    titleWrap.appendChild(modalSubtitle);

    var closeBtn = el('button', 'sc-icon-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close website versions dialog');
    modalHeader.appendChild(titleWrap);
    modalHeader.appendChild(closeBtn);

    var modalBody = el('div', 'sc-modal-body');
    modal.appendChild(modalHeader);
    modal.appendChild(modalBody);
    backdrop.appendChild(modal);

    root.appendChild(pill);
    root.appendChild(updateToast);
    document.body.appendChild(root);
    document.body.appendChild(backdrop);

    pill.addEventListener('click', function () {
      openModal();
    });

    closeBtn.addEventListener('click', function () {
      closeModal();
    });

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalOpen) closeModal();
    });

    updNowBtn.addEventListener('click', function () {
      handleUpdateNow();
    });

    updKeepBtn.addEventListener('click', function () {
      var targetCommit = (state.updateInfo && state.updateInfo.latestCommit) ||
        (state.latestKnown && state.latestKnown.commit) || '';
      sendSwMessage('DISMISS_UPDATE', { commit: targetCommit })
        .then(function (nextState) {
          applyState(nextState);
        })
        .catch(function () {});
    });

    ui = {
      root: root,
      pill: pill,
      pillText: pillText,
      updateToast: updateToast,
      updTitle: updTitle,
      updBody: updBody,
      backdrop: backdrop,
      modalSubtitle: modalSubtitle,
      modalBody: modalBody,
    };

    return ui;
  }

  function isMajorVersionId(id) {
    return typeof id === 'string' && /^v([1-9]\d*)\.0\.0$/.test(id);
  }

  function parseVersionTuple(id) {
    if (id === DEFAULT_BRANCH_ID || id === 'main') return [Number.MAX_SAFE_INTEGER, 0];
    var m = typeof id === 'string' ? id.match(/^v(\d+)\.(\d+)\.0$/) : null;
    if (!m) return [-1, -1];
    return [parseInt(m[1], 10), parseInt(m[2], 10)];
  }

  function sortByVersionDesc(items) {
    return items.slice().sort(function (a, b) {
      var ta = parseVersionTuple(a.id || a.name || a.branch);
      var tb = parseVersionTuple(b.id || b.name || b.branch);
      if (tb[0] !== ta[0]) return tb[0] - ta[0];
      return tb[1] - ta[1];
    });
  }

  function findMajorBranchById(id) {
    if (!id) return null;
    var list = branchesState.majorItems || [];
    for (var i = 0; i < list.length; i++) {
      if ((list[i].id || list[i].name) === id) return list[i];
    }
    return null;
  }

  function renderBranchListInto(container, isSettingsStyle) {
    var rowClass = isSettingsStyle ? 'sc-settings-row' : 'sc-row';
    var mainClass = isSettingsStyle ? 'sc-settings-row-main' : 'sc-row-main';
    var titleClass = isSettingsStyle ? 'sc-settings-row-title' : 'sc-row-title';
    var metaClass = isSettingsStyle ? 'sc-settings-row-meta' : 'sc-row-meta';
    var actionsClass = isSettingsStyle ? 'sc-settings-row-actions' : 'sc-row-actions';
    var btnBase = isSettingsStyle ? 'retro-btn retro-btn-sm' : 'sc-btn sc-btn-sm';
    var btnPrimary = isSettingsStyle ? 'retro-btn retro-btn-sm retro-btn-primary' : 'sc-btn sc-btn-primary sc-btn-sm';
    var btnDanger = isSettingsStyle ? 'retro-btn retro-btn-sm' : 'sc-btn sc-btn-danger sc-btn-sm';

    var active = state.activeVersion;
    var dl = state.activeDownload;
    var isDownloading = Boolean(dl && dl.status === 'downloading');

    // Current cache status & Return to Latest escape action when on an old version
    var statusRow = el('div', 'sc-status-row');
    var statusText = active
      ? ('Active: ' + active.branch + (active.label && active.label !== active.branch ? ' (' + active.label + ')' : '') + ' · ' + active.shortCommit + ' · ' + active.fileCount + ' files · ' + formatBytes(active.totalBytes))
      : 'Not cached yet';
    statusRow.appendChild(el('div', isSettingsStyle ? 'muted-note' : 'sc-storage-line', statusText));

    // Offline fallback: show only Active status, refresh button, and Storage used lines
    if (isSiteCacheOffline()) {
      var refreshConnBtn = el('button', btnBase + ' sc-refresh-conn-btn');
      refreshConnBtn.type = 'button';
      refreshConnBtn.title = 'Refresh connection';
      refreshConnBtn.setAttribute('aria-label', 'Refresh connection');
      refreshConnBtn.appendChild(createRefreshIconSvg());
      refreshConnBtn.addEventListener('click', function () {
        retryConnection();
      });
      statusRow.appendChild(refreshConnBtn);
      container.appendChild(statusRow);
      if (storageEstimateText) {
        container.appendChild(el('div', isSettingsStyle ? 'muted-note' : 'sc-storage-line', storageEstimateText));
      }
      return;
    }

    if (active && active.source === 'git') {
      var returnBtn = el('button', btnPrimary, 'Return to Latest');
      returnBtn.type = 'button';
      returnBtn.disabled = isDownloading;
      returnBtn.addEventListener('click', function () {
        returnToLatest();
      });
      statusRow.appendChild(returnBtn);
    }
    container.appendChild(statusRow);

    if (isDownloading) {
      var progBox = el('div', 'sc-settings-progress');
      var progHead = el('div', 'sc-settings-progress-head');
      var pct = dl.totalFiles > 0 ? Math.round((dl.completedFiles / dl.totalFiles) * 100) : 0;
      progHead.appendChild(el('span', '', 'Downloading ' + (dl.branch || DEFAULT_BRANCH_ID) + ' (' + pct + '%)'));
      var cancelBtn = el('button', btnBase, 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () {
        sendSwMessage('CANCEL_DOWNLOAD').catch(function () {});
      });
      progHead.appendChild(cancelBtn);
      var bar = document.createElement('progress');
      bar.className = 'sc-progress';
      bar.max = 100;
      bar.value = pct;
      var detail = el(
        'div',
        metaClass,
        dl.completedFiles + ' / ' + dl.totalFiles + ' files (' + formatBytes(dl.bytesDownloaded) + ')' +
          (dl.failedFiles ? ' · ' + dl.failedFiles + ' failed' : '')
      );
      progBox.appendChild(progHead);
      progBox.appendChild(bar);
      progBox.appendChild(detail);
      container.appendChild(progBox);
    } else if (downloadError) {
      container.appendChild(el('div', metaClass, 'Last cache error: ' + downloadError));
    }

    var upd = state.updateInfo;
    if (upd && upd.isOutOfDate && (!active || active.id === DEFAULT_BRANCH_ID)) {
      var notice = el('div', 'sc-settings-notice');
      notice.appendChild(
        el('span', '', 'Update available for latest: ' + (upd.latestLabel || upd.latestCommit.slice(0, 7)))
      );
      var updBtn = el('button', btnPrimary, 'Update Now');
      updBtn.type = 'button';
      updBtn.disabled = isDownloading;
      updBtn.addEventListener('click', function () {
        handleUpdateNow();
      });
      notice.appendChild(updBtn);
      container.appendChild(notice);
    }

    var toolbar = el('div', isSettingsStyle ? 'sc-settings-toolbar' : 'sc-toolbar');
    var actionsLeft = el('div', 'sc-toolbar-actions is-grid');
    var checkBtn = el('button', btnBase, 'Check for Updates');
    checkBtn.type = 'button';
    checkBtn.addEventListener('click', function () {
      checkBtn.disabled = true;
      checkBtn.textContent = 'Checking...';
      sendSwMessage('CHECK_UPDATE')
        .then(function (nextState) {
          networkUnavailable = false;
          applyState(nextState);
        })
        .catch(function () {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            networkUnavailable = true;
            renderAll();
          }
        })
        .finally(function () {
          checkBtn.disabled = false;
          checkBtn.textContent = 'Check for Updates';
        });
    });
    var refreshBtn = el('button', btnBase, 'Refresh Versions');
    refreshBtn.type = 'button';
    refreshBtn.disabled = branchesState.loading;
    refreshBtn.addEventListener('click', function () {
      loadBranches(true);
    });
    actionsLeft.appendChild(checkBtn);
    actionsLeft.appendChild(refreshBtn);
    toolbar.appendChild(actionsLeft);

    if (storageEstimateText) {
      var toolbarMeta = el('div', 'sc-toolbar-meta');
      toolbarMeta.appendChild(el('span', 'sc-storage-line', storageEstimateText));
      toolbar.appendChild(toolbarMeta);
    }
    container.appendChild(toolbar);

    // Major Git Version Selector (download without switching, then Open from below)
    var majorLabel = el('div', 'sc-section-label', 'Download Major Version');
    container.appendChild(majorLabel);

    var rawMajors = (branchesState.majorItems && branchesState.majorItems.length)
      ? branchesState.majorItems
      : branchesState.items.filter(function (b) { return isMajorVersionId(b.id || b.name); });

    var allowedMajors = rawMajors.filter(function (branch) {
      return checkIamVersionAllowed(branch.id || branch.name).allowed;
    });
    var hiddenMajorCount = rawMajors.length - allowedMajors.length;
    if (hiddenMajorCount > 0) {
      container.appendChild(
        el('div', isSettingsStyle ? 'muted-note' : 'sc-storage-line',
          hiddenMajorCount + ' major version' + (hiddenMajorCount === 1 ? '' : 's') + ' hidden by organization IAM policy.')
      );
    }

    if (branchesState.loading && !allowedMajors.length) {
      container.appendChild(el('div', isSettingsStyle ? 'muted-note' : 'sc-empty', 'Loading major versions...'));
    } else if (branchesState.error && !allowedMajors.length) {
      container.appendChild(el('div', isSettingsStyle ? 'muted-note' : 'sc-empty', branchesState.error));
    } else if (!allowedMajors.length) {
      container.appendChild(
        el('div', isSettingsStyle ? 'muted-note' : 'sc-empty',
          'No downloadable major versions are available.')
      );
    } else {
      // Ensure selectedMajorId points to a valid allowed major version
      var selectedMajor = null;
      for (var sm = 0; sm < allowedMajors.length; sm++) {
        if ((allowedMajors[sm].id || allowedMajors[sm].name) === selectedMajorId) {
          selectedMajor = allowedMajors[sm];
          break;
        }
      }
      if (!selectedMajor) {
        selectedMajor = allowedMajors[0];
        selectedMajorId = selectedMajor.id || selectedMajor.name;
      }

      var picker = el('div', 'sc-major-picker');
      var select = document.createElement('select');
      select.className = 'sc-select';
      select.setAttribute('aria-label', 'Select major git version to download');

      allowedMajors.forEach(function (branch) {
        var bid = branch.id || branch.name;
        var cachedInfo = findCachedByBranchId(bid);
        var isCurr = Boolean(active && (active.id === bid || active.branch === bid));
        var parts = [];
        if (branch.shortCommit) parts.push(branch.shortCommit);
        if (branch.date) parts.push(formatDate(branch.date));
        var labelText = bid + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
        if (isCurr) labelText += ' [Active]';
        else if (cachedInfo) labelText += ' [Downloaded]';
        var opt = document.createElement('option');
        opt.value = bid;
        opt.textContent = labelText;
        if (bid === selectedMajorId) opt.selected = true;
        select.appendChild(opt);
      });

      var selectedCached = findCachedByBranchId(selectedMajorId);
      var selectedIsCurrent = Boolean(active && (active.id === selectedMajorId || active.branch === selectedMajorId));
      var selectedUpToDate = Boolean(
        selectedCached &&
        selectedMajor.commit &&
        selectedCached.commit === selectedMajor.commit
      );

      var majorDownloadBtn = el('button', btnPrimary, selectedUpToDate ? 'Downloaded' : 'Download');
      majorDownloadBtn.type = 'button';
      majorDownloadBtn.disabled = isDownloading || selectedUpToDate || !selectedMajor.commit;
      majorDownloadBtn.addEventListener('click', function () {
        var target = findMajorBranchById(select.value) || selectedMajor;
        downloadMajorVersion(target, false);
      });

      picker.appendChild(select);
      picker.appendChild(majorDownloadBtn);

      if (selectedCached && !selectedIsCurrent) {
        var majorOpenBtn = el('button', btnBase, 'Open');
        majorOpenBtn.type = 'button';
        majorOpenBtn.disabled = isDownloading;
        majorOpenBtn.addEventListener('click', function () {
          activateVersion(selectedCached.id);
        });
        picker.appendChild(majorOpenBtn);
      }

      select.addEventListener('change', function () {
        selectedMajorId = select.value;
        renderAll();
      });

      container.appendChild(picker);

      var metaLineParts = [];
      if (selectedMajor.subject) metaLineParts.push(selectedMajor.subject);
      if (selectedMajor.date) metaLineParts.push(formatDate(selectedMajor.date));
      if (selectedMajor.shortCommit) metaLineParts.push(selectedMajor.shortCommit);
      if (metaLineParts.length) {
        container.appendChild(el('div', metaClass, metaLineParts.join(' · ')));
      }
    }

    // Downloaded Versions Section (latest + cached major versions)
    container.appendChild(el('div', 'sc-section-label', 'Downloaded Versions'));

    var downloadedEntries = [];
    var seenIds = Object.create(null);

    if (checkIamVersionAllowed(DEFAULT_BRANCH_ID).allowed) {
      var latestCached = findCachedByBranchId(DEFAULT_BRANCH_ID);
      var latestMeta = null;
      for (var li = 0; li < branchesState.items.length; li++) {
        if ((branchesState.items[li].id || branchesState.items[li].name) === DEFAULT_BRANCH_ID) {
          latestMeta = branchesState.items[li];
          break;
        }
      }
      seenIds[DEFAULT_BRANCH_ID] = true;
      downloadedEntries.push({
        id: DEFAULT_BRANCH_ID,
        isDefault: true,
        cached: latestCached,
        meta: latestMeta,
      });
    }

    var sortedCached = sortByVersionDesc(state.versions);
    sortedCached.forEach(function (v) {
      var vid = v.id || v.branch;
      if (!vid || seenIds[vid]) return;
      if (!checkIamVersionAllowed(vid).allowed) return;
      seenIds[vid] = true;
      downloadedEntries.push({
        id: vid,
        isDefault: vid === DEFAULT_BRANCH_ID,
        cached: v,
        meta: findMajorBranchById(vid),
      });
    });

    if (!downloadedEntries.length) {
      container.appendChild(
        el('div', isSettingsStyle ? 'muted-note' : 'sc-empty',
          'No website versions are permitted by your organization IAM policy.')
      );
      return;
    }

    var list = el('div', isSettingsStyle ? 'sc-settings-list' : 'sc-list');

    downloadedEntries.forEach(function (entry) {
      var branchId = entry.id;
      var cached = entry.cached;
      var meta = entry.meta;
      var isCurrent = Boolean(active && (active.id === branchId || active.branch === branchId));
      var row = el('div', rowClass + (isCurrent ? ' is-current' : ''));

      var main = el('div', mainClass);
      var title = el('div', titleClass);
      title.appendChild(el('span', '', branchId));
      if (entry.isDefault) {
        title.appendChild(el('span', 'sc-badge sc-badge-default', 'Default'));
      }
      if (isCurrent) {
        title.appendChild(el('span', 'sc-badge sc-badge-active', 'Active'));
      } else if (cached) {
        title.appendChild(el('span', 'sc-badge sc-badge-cached', 'Cached'));
      }

      var metaParts = [];
      if (cached && cached.shortCommit) metaParts.push(cached.shortCommit);
      else if (meta && meta.shortCommit) metaParts.push(meta.shortCommit);
      if (cached) metaParts.push(cached.fileCount + ' files, ' + formatBytes(cached.totalBytes));
      else if (meta && meta.subject) metaParts.push(meta.subject);
      main.appendChild(title);
      if (metaParts.length) {
        main.appendChild(el('div', metaClass, metaParts.join(' · ')));
      }

      var actions = el('div', actionsClass);
      if (isCurrent) {
        var inUseBtn = el('button', btnBase, 'In Use');
        inUseBtn.type = 'button';
        inUseBtn.disabled = true;
        actions.appendChild(inUseBtn);
      } else if (cached) {
        var openBtn = el('button', btnPrimary, 'Open');
        openBtn.type = 'button';
        openBtn.disabled = isDownloading;
        openBtn.addEventListener('click', function () {
          activateVersion(cached.id);
        });
        actions.appendChild(openBtn);

        var delBtn = el('button', btnDanger, 'Delete');
        delBtn.type = 'button';
        delBtn.disabled = isDownloading;
        delBtn.addEventListener('click', function () {
          downloadError = '';
          sendSwMessage('DELETE_VERSION', { versionId: cached.id })
            .then(function (res) {
              if (res && res.state) applyState(res.state);
              refreshStorageEstimate();
            })
            .catch(function (err) {
              downloadError = (err && err.message) || 'Could not delete cached version.';
              renderAll();
            });
        });
        actions.appendChild(delBtn);
      } else {
        var dlBtn = el('button', btnPrimary, 'Download');
        dlBtn.type = 'button';
        dlBtn.disabled = isDownloading;
        dlBtn.addEventListener('click', function () {
          downloadError = '';
          sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
            .then(function (res) {
              if (res && res.activated) window.location.href = '/';
            })
            .catch(function (err) {
              downloadError = (err && err.message) || 'Download failed';
              renderAll();
            });
        });
        actions.appendChild(dlBtn);
      }

      row.appendChild(main);
      row.appendChild(actions);
      list.appendChild(row);
    });

    container.appendChild(list);
  }

  function isAppsHubPath() {
    var pathname = (window.location && window.location.pathname) || '';
    return pathname === '/apps' || pathname === '/apps/' || pathname === '/apps/index.html';
  }

  function renderPill() {
    if (!ui) return;
    if (document.querySelector('.landing-nav')) {
      ui.pill.hidden = true;
      return;
    }
    var active = state.activeVersion;
    var hasSettingsMount = Boolean(ensureSettingsMount());

    // Never show caching status or pills on normal pages or standalone apps — only as
    // the surrounding version-engine control bar when viewing a historical /apps/ hub
    // version that does not contain the built-in Settings version menu.
    if (isAppsHubPath() && active && active.source === 'git' && !hasSettingsMount) {
      ui.pill.hidden = false;
      ui.pillText.textContent = active.branch + ' · Cache & Versions';
      ui.pill.title = 'Open cache settings and version switcher';
    } else {
      ui.pill.hidden = true;
    }
  }

  function getVersionReloadTarget() {
    var pathname = (window.location && window.location.pathname) || '';
    if (pathname === '/apps' || pathname.indexOf('/apps/') === 0) {
      return '/apps/';
    }
    return '/';
  }

  function canShowUpdateToast() {
    if (!isAppsHubPath()) return false;
    // Users control versions from the built-in menu when present; only show popup on older versions lacking it
    if (ensureSettingsMount()) return false;
    var user = null;
    if (window.RCSession && typeof window.RCSession.getCurrentUser === 'function') {
      try { user = window.RCSession.getCurrentUser(); } catch (_err) { user = null; }
    }
    if (window.RCIAM && typeof window.RCIAM.getEffectiveContext === 'function') {
      try {
        var ctx = window.RCIAM.getEffectiveContext(user ? user.username : null);
        if (ctx && ctx.allowedOnDevice === false) return false;
        if (window.RCIAM.isDeviceLocked && window.RCIAM.isDeviceLocked() && !(ctx && ctx.org)) {
          return false;
        }
      } catch (_err) {
        // Allow update prompt if IAM context cannot be evaluated
      }
    }
    return true;
  }

  function renderUpdateToast() {
    if (!ui) return;
    var active = state.activeVersion;
    var upd = state.updateInfo;
    var downloading = Boolean(state.activeDownload && state.activeDownload.status === 'downloading');

    if (
      canShowUpdateToast() &&
      !downloading &&
      active &&
      active.id === DEFAULT_BRANCH_ID &&
      upd &&
      upd.isOutOfDate &&
      !upd.isDismissed
    ) {
      ui.updateToast.hidden = false;
      ui.updTitle.textContent = 'New version available: ' + (upd.latestLabel || upd.latestCommit.slice(0, 7));
      ui.updBody.textContent =
        'You are viewing cached ' + (upd.currentLabel || active.shortCommit) +
        '. Would you like to update now or keep using the cached version?';
    } else {
      ui.updateToast.hidden = true;
    }
  }

  function renderSettingsPanel() {
    var mount = ensureSettingsMount();
    if (!mount) return;
    mount.textContent = '';
    renderBranchListInto(mount, true);
  }

  function renderFallbackModal() {
    if (!ui || !modalOpen) return;
    var active = state.activeVersion;
    ui.modalSubtitle.textContent = active
      ? ('Active: ' + active.branch + ' (' + active.shortCommit + ')')
      : 'Select a branch to cache and load';
    ui.modalBody.textContent = '';
    renderBranchListInto(ui.modalBody, false);
  }

  function renderAll() {
    if (silentMode) return;
    ensureOverlayUi();
    renderPill();
    renderUpdateToast();
    renderSettingsPanel();
    if (modalOpen) renderFallbackModal();
  }

  /* ------------------------------- Actions ------------------------------- */

  function openModal() {
    if (!ensureOverlayUi()) return;
    modalOpen = true;
    ui.backdrop.hidden = false;
    ui.pill.setAttribute('aria-expanded', 'true');
    refreshStorageEstimate();
    if (!branchesState.loaded && !branchesState.loading) {
      loadBranches(false);
    }
    renderFallbackModal();
  }

  function closeModal() {
    if (!ui) return;
    modalOpen = false;
    ui.backdrop.hidden = true;
    ui.pill.setAttribute('aria-expanded', 'false');
    if (!ui.pill.hidden) ui.pill.focus();
  }

  function loadBranches(force) {
    if (branchesState.loading) return;
    if (branchesState.loaded && !force) return;
    if (!canUseServiceWorker || isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      networkUnavailable = true;
      branchesState.loading = false;
      clearBranchLoadTimer();
      renderAll();
      return;
    }
    branchesState.loading = true;
    branchesState.error = '';
    clearBranchLoadTimer();
    branchLoadTimer = window.setTimeout(function () {
      branchLoadTimer = null;
      if (branchesState.loading) {
        networkUnavailable = true;
        branchesState.loading = false;
        renderAll();
      }
    }, LOAD_TIMEOUT_MS);
    renderAll();

    sendSwMessage('LIST_BRANCHES')
      .then(function (res) {
        clearBranchLoadTimer();
        if (res && (res.offline || res.source === 'offline')) {
          networkUnavailable = true;
        } else {
          networkUnavailable = false;
        }
        branchesState.loaded = true;
        branchesState.items = (res && Array.isArray(res.branches)) ? res.branches : [];
        branchesState.majorItems = (res && Array.isArray(res.majorVersions))
          ? res.majorVersions
          : branchesState.items.filter(function (b) { return isMajorVersionId(b.id || b.name); });
        branchesState.source = (res && res.source) || '';
      })
      .catch(function (err) {
        clearBranchLoadTimer();
        var msg = (err && err.message) || 'Could not load branches.';
        branchesState.error = msg;
        if ((typeof navigator !== 'undefined' && navigator.onLine === false) || /offline|network|failed to fetch|unavailable/i.test(msg)) {
          networkUnavailable = true;
        }
      })
      .finally(function () {
        clearBranchLoadTimer();
        branchesState.loading = false;
        renderAll();
      });
  }

  function retryConnection() {
    isOffline = false;
    networkUnavailable = false;
    branchesState.loaded = false;
    branchesState.error = '';
    refreshStorageEstimate();
    if (!canUseServiceWorker) {
      initialStateLoaded = false;
      scheduleInitLoadTimeout();
      renderAll();
      return;
    }
    scheduleInitLoadTimeout();
    sendSwMessage('GET_STATE')
      .then(function (nextState) {
        applyState(nextState);
        loadBranches(true);
        if (nextState && nextState.activeVersion) {
          sendSwMessage('CHECK_UPDATE').catch(function () {});
        }
      })
      .catch(function () {
        clearInitLoadTimer();
        networkUnavailable = true;
        renderAll();
      });
  }

  function activateVersion(versionId) {
    var iamCheck = checkIamVersionAllowed(versionId);
    if (!iamCheck.allowed) {
      downloadError = iamCheck.reason || 'This website version is blocked by organization IAM policy.';
      renderAll();
      return;
    }
    downloadError = '';
    sendSwMessage('ACTIVATE_VERSION', { versionId: versionId })
      .then(function () {
        window.location.href = getVersionReloadTarget();
      })
      .catch(function (err) {
        downloadError = (err && err.message) || 'Could not switch cached version.';
        renderAll();
      });
  }

  function downloadMajorVersion(branch, activate) {
    if (!branch) return;
    var branchId = branch.id || branch.name;
    var iamCheck = checkIamVersionAllowed(branchId);
    if (!iamCheck.allowed) {
      downloadError = iamCheck.reason || 'This website version is blocked by organization IAM policy.';
      renderAll();
      return;
    }
    var gitBranch = branch.gitBranch || branchId;
    var shouldActivate = Boolean(activate);
    downloadError = '';
    sendSwMessage('DOWNLOAD_GIT_VERSION', {
      commit: branch.commit,
      branch: branchId,
      gitBranch: gitBranch,
      label: branch.subject || branchId,
      source: branchId === DEFAULT_BRANCH_ID ? 'live' : 'git',
      activate: shouldActivate,
    })
      .then(function (res) {
        if (res && res.state) applyState(res.state);
        refreshStorageEstimate();
        if (shouldActivate && res && res.activated) {
          window.location.href = getVersionReloadTarget();
        }
      })
      .catch(function (err) {
        downloadError = (err && err.message) || 'Download failed';
        renderAll();
      });
  }

  function downloadAndLoadBranch(branch) {
    downloadMajorVersion(branch, true);
  }

  function returnToLatest() {
    var latestCached = findCachedByBranchId(DEFAULT_BRANCH_ID);
    if (latestCached) {
      activateVersion(latestCached.id);
      return;
    }
    downloadError = '';
    sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
      .then(function (res) {
        if (res && res.activated) {
          window.location.href = getVersionReloadTarget();
        }
      })
      .catch(function (err) {
        downloadError = (err && err.message) || 'Could not load latest version.';
        renderAll();
      });
  }

  function handleUpdateNow() {
    downloadError = '';
    sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
      .then(function (res) {
        if (res && res.activated) {
          window.location.reload();
        }
      })
      .catch(function () {
        if (state.latestKnown && state.latestKnown.commit) {
          downloadAndLoadBranch({
            id: DEFAULT_BRANCH_ID,
            name: DEFAULT_BRANCH_ID,
            gitBranch: 'main',
            commit: state.latestKnown.commit,
            subject: state.latestKnown.label || state.latestKnown.shortCommit,
          });
        }
      });
  }

  /* ----------------------------- SW Messaging ----------------------------- */

  function onSwMessage(event) {
    var msg = event.data;
    if (!msg || typeof msg !== 'object' || !msg.type) return;

    switch (msg.type) {
      case 'DOWNLOAD_PROGRESS':
        downloadError = '';
        state.activeDownload = msg.progress || null;
        renderAll();
        break;
      case 'DOWNLOAD_COMPLETE':
        state.activeDownload = null;
        downloadError = '';
        if (msg.state) applyState(msg.state);
        refreshStorageEstimate();
        break;
      case 'DOWNLOAD_CANCELLED':
        state.activeDownload = null;
        renderAll();
        break;
      case 'DOWNLOAD_ERROR':
        state.activeDownload = null;
        downloadError = msg.error || 'Could not download version.';
        renderAll();
        break;
      case 'UPDATE_STATUS':
      case 'STATE_UPDATED':
      case 'VERSION_ACTIVATED':
        if (msg.state) applyState(msg.state);
        break;
      default:
        break;
    }
  }

  /* -------------------------------- Boot -------------------------------- */

  function init() {
    if (!silentMode) {
      ensureOverlayUi();
      window.addEventListener('carnsi:settings-opened', function () {
        refreshStorageEstimate();
        loadBranches(false);
        renderSettingsPanel();
      });
      window.addEventListener('carnsi:iam-changed', function () {
        renderAll();
      });
      window.addEventListener('carnsi:auth-changed', function () {
        renderAll();
      });
      window.addEventListener('offline', function () {
        isOffline = true;
        renderAll();
      });
      window.addEventListener('online', function () {
        retryConnection();
      });
    }

    if (!canUseServiceWorker) {
      refreshStorageEstimate();
      scheduleInitLoadTimeout();
      return;
    }

    scheduleInitLoadTimeout();
    navigator.serviceWorker.addEventListener('message', onSwMessage);

    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then(function (reg) {
        swRegistration = reg;
        return sendSwMessage('GET_STATE');
      })
      .then(function (initialState) {
        applyState(initialState);
        if (silentMode) return;

        // First visit: silently cache the default `latest` branch in the background (skip on Data Saver / 2G)
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        var saveData = Boolean(conn && (conn.saveData || /2g/i.test(conn.effectiveType || '')));
        if (!initialState.activeVersion && !initialState.activeDownload && !saveData) {
          sendSwMessage('DOWNLOAD_CURRENT', { activate: true }).catch(function () {});
          return;
        }

        // Subsequent visits: check if cached version is up to date
        if (initialState.activeVersion) {
          sendSwMessage('CHECK_UPDATE').catch(function () {});
        }
      })
      .catch(function () {
        clearInitLoadTimer();
        networkUnavailable = true;
        refreshStorageEstimate();
        renderAll();
      });
  }

  window.RCSiteCache = {
    getKnownBranches: function () {
      return branchesState.items.map(function (b) { return b.id || b.name; });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
