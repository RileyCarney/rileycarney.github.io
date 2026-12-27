/* carn.si Site Cache & Git Version Time Machine UI (CSP-safe vanilla JS) */
(function () {
  'use strict';

  // Skip inside embedded iframes, file:// protocol, or browsers without Service Workers
  if (
    window.self !== window.top ||
    window.location.protocol === 'file:' ||
    !('serviceWorker' in navigator) ||
    (window.location.protocol !== 'https:' && window.location.protocol !== 'http:')
  ) {
    return;
  }

  var currentScript = document.currentScript;
  var silentMode = Boolean(currentScript && currentScript.getAttribute('data-sc-silent') === 'true');
  var DEFAULT_BRANCH = 'main';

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
    source: '',
    error: '',
  };

  var commitsState = {
    branch: DEFAULT_BRANCH,
    page: 1,
    hasMore: false,
    loading: false,
    items: [],
    search: '',
    source: '',
    error: '',
  };

  var activeTab = 'branches';
  var msgCounter = 0;
  var swRegistration = null;
  var pendingRequests = {};
  var ui = null;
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
          delete pendingRequests[id];
          reject(new Error('Service worker request timed out: ' + type));
        }, 600000);

        pendingRequests[id] = true;
        channel.port1.onmessage = function (event) {
          window.clearTimeout(timer);
          delete pendingRequests[id];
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
    state.activeVersion = nextState.activeVersion || null;
    state.versions = Array.isArray(nextState.versions) ? nextState.versions : [];
    state.activeDownload = nextState.activeDownload || null;
    state.latestKnown = nextState.latestKnown || null;
    state.updateInfo = nextState.updateInfo || null;
    renderAll();
  }

  function findCachedByCommit(commitSha) {
    if (!commitSha) return null;
    for (var i = 0; i < state.versions.length; i++) {
      if (state.versions[i].commit === commitSha) return state.versions[i];
    }
    return null;
  }

  function findCachedLatestLive() {
    for (var i = 0; i < state.versions.length; i++) {
      if (state.versions[i].source === 'live' && state.versions[i].branch === DEFAULT_BRANCH) {
        return state.versions[i];
      }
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
        var line = 'Browser storage used: ' + formatBytes(est.usage);
        if (typeof est.quota === 'number' && est.quota > 0) {
          line += ' / ' + formatBytes(est.quota);
        }
        storageEstimateText = line;
        if (modalOpen && activeTab === 'cached') {
          renderModalBody();
        }
      }
    }).catch(function () {
      // Ignore estimate failures
    });
  }

  /* ------------------------------ UI Building ------------------------------ */

  function ensureUi() {
    if (silentMode || ui) return ui;
    if (!document.body) return null;

    var root = el('div', 'sc-root');
    root.id = 'sc-root';

    var pill = el('button', 'sc-pill');
    pill.type = 'button';
    pill.id = 'sc-version-pill';
    pill.setAttribute('aria-haspopup', 'dialog');
    pill.setAttribute('aria-expanded', 'false');
    pill.title = 'Manage cached site version and browse Git history';

    var pillDot = el('span', 'sc-pill-dot');
    pillDot.setAttribute('aria-hidden', 'true');
    var pillText = el('span', 'sc-pill-text', 'Caching...');
    var pillBadge = el('span', 'sc-pill-badge', '');
    pillBadge.hidden = true;
    pill.appendChild(pillDot);
    pill.appendChild(pillText);
    pill.appendChild(pillBadge);

    // Download progress toast
    var progressToast = el('div', 'sc-toast');
    progressToast.setAttribute('role', 'status');
    progressToast.setAttribute('aria-live', 'polite');
    progressToast.hidden = true;
    var progHeader = el('div', 'sc-toast-header');
    var progTitle = el('span', 'sc-toast-title', 'Downloading site...');
    var progCancelBtn = el('button', 'sc-btn sc-btn-sm', 'Cancel');
    progCancelBtn.type = 'button';
    progHeader.appendChild(progTitle);
    progHeader.appendChild(progCancelBtn);
    var progBar = document.createElement('progress');
    progBar.className = 'sc-progress';
    progBar.max = 100;
    progBar.value = 0;
    var progDetail = el('div', 'sc-toast-body', '');
    progressToast.appendChild(progHeader);
    progressToast.appendChild(progBar);
    progressToast.appendChild(progDetail);

    // Update available prompt toast
    var updateToast = el('div', 'sc-toast sc-toast-update');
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

    // Modal
    var backdrop = el('div', 'sc-backdrop');
    backdrop.hidden = true;

    var modal = el('div', 'sc-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sc-modal-title');

    var modalHeader = el('div', 'sc-modal-header');
    var titleWrap = el('div');
    var modalTitle = el('h2', 'sc-modal-title', 'Site Versions & Git History');
    modalTitle.id = 'sc-modal-title';
    var modalSubtitle = el('p', 'sc-modal-subtitle', '');
    titleWrap.appendChild(modalTitle);
    titleWrap.appendChild(modalSubtitle);

    var closeBtn = el('button', 'sc-icon-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close versions dialog');
    modalHeader.appendChild(titleWrap);
    modalHeader.appendChild(closeBtn);

    var tabsBar = el('div', 'sc-tabs');
    tabsBar.setAttribute('role', 'tablist');
    var tabDefs = [
      { id: 'branches', label: 'Branches' },
      { id: 'commits', label: 'Past Versions' },
      { id: 'cached', label: 'Cached' },
    ];
    var tabButtons = {};
    tabDefs.forEach(function (def) {
      var btn = el('button', 'sc-tab', def.label);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-sc-tab', def.id);
      btn.addEventListener('click', function () {
        switchTab(def.id);
      });
      tabsBar.appendChild(btn);
      tabButtons[def.id] = btn;
    });

    var modalBody = el('div', 'sc-modal-body');

    modal.appendChild(modalHeader);
    modal.appendChild(tabsBar);
    modal.appendChild(modalBody);
    backdrop.appendChild(modal);

    root.appendChild(pill);
    root.appendChild(progressToast);
    root.appendChild(updateToast);
    document.body.appendChild(root);
    document.body.appendChild(backdrop);

    // Events
    pill.addEventListener('click', function () {
      openModal();
    });

    closeBtn.addEventListener('click', function () {
      closeModal();
    });

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) {
        closeModal();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalOpen) {
        closeModal();
      }
    });

    progCancelBtn.addEventListener('click', function () {
      sendSwMessage('CANCEL_DOWNLOAD').catch(function () {});
    });

    updNowBtn.addEventListener('click', function () {
      handleUpdateNow();
    });

    updKeepBtn.addEventListener('click', function () {
      var targetCommit = (state.updateInfo && state.updateInfo.latestCommit) || (state.latestKnown && state.latestKnown.commit) || '';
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
      pillBadge: pillBadge,
      progressToast: progressToast,
      progTitle: progTitle,
      progBar: progBar,
      progDetail: progDetail,
      updateToast: updateToast,
      updTitle: updTitle,
      updBody: updBody,
      backdrop: backdrop,
      modalSubtitle: modalSubtitle,
      tabButtons: tabButtons,
      modalBody: modalBody,
    };

    return ui;
  }

  function renderPill() {
    if (!ui) return;
    var active = state.activeVersion;
    var dl = state.activeDownload;
    var upd = state.updateInfo;

    ui.pill.classList.remove('is-historical', 'is-update', 'is-downloading');
    ui.pillBadge.hidden = true;
    ui.pillBadge.className = 'sc-pill-badge';

    if (dl && dl.status === 'downloading') {
      ui.pill.classList.add('is-downloading');
      ui.pillText.textContent = 'Caching ' + dl.completedFiles + '/' + dl.totalFiles;
      return;
    }

    if (!active) {
      ui.pillText.textContent = 'Versions';
      return;
    }

    var shortLabel = active.label || active.shortCommit || 'Cached';
    if (shortLabel.length > 18) {
      shortLabel = shortLabel.slice(0, 17) + '…';
    }
    var text = active.branch + ' · ' + shortLabel;
    ui.pillText.textContent = text;

    if (active.source === 'git') {
      ui.pill.classList.add('is-historical');
      ui.pillBadge.textContent = 'Past';
      ui.pillBadge.hidden = false;
    } else if (upd && upd.isOutOfDate) {
      ui.pill.classList.add('is-update');
      ui.pillBadge.textContent = 'Update';
      ui.pillBadge.className = 'sc-pill-badge sc-pill-badge-update';
      ui.pillBadge.hidden = false;
    }
  }

  function renderProgressToast() {
    if (!ui) return;
    var dl = state.activeDownload;
    if (!dl || dl.status !== 'downloading') {
      ui.progressToast.hidden = true;
      return;
    }
    ui.progressToast.hidden = false;
    var pct = dl.totalFiles > 0 ? Math.round((dl.completedFiles / dl.totalFiles) * 100) : 0;
    ui.progBar.max = 100;
    ui.progBar.value = pct;
    ui.progTitle.textContent = 'Caching site ' + (dl.label || dl.branch || '');
    ui.progDetail.textContent =
      dl.completedFiles + ' / ' + dl.totalFiles + ' files (' + formatBytes(dl.bytesDownloaded) + ')' +
      (dl.failedFiles ? ' · ' + dl.failedFiles + ' failed' : '');
  }

  function renderUpdateToast() {
    if (!ui) return;
    var active = state.activeVersion;
    var upd = state.updateInfo;
    var downloading = Boolean(state.activeDownload && state.activeDownload.status === 'downloading');

    if (
      !downloading &&
      active &&
      active.source === 'live' &&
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

  function renderModalSubtitle() {
    if (!ui) return;
    var active = state.activeVersion;
    if (!active) {
      ui.modalSubtitle.textContent = 'No version cached yet';
      return;
    }
    ui.modalSubtitle.textContent =
      'Active: ' + active.branch + ' · ' + (active.label || active.shortCommit) +
      ' (' + active.shortCommit + ', ' + active.fileCount + ' files, ' + formatBytes(active.totalBytes) + ')';
  }

  function renderTabs() {
    if (!ui) return;
    Object.keys(ui.tabButtons).forEach(function (id) {
      var btn = ui.tabButtons[id];
      var isAct = id === activeTab;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
  }

  function renderHistoricalBanner() {
    var active = state.activeVersion;
    if (!active || active.source !== 'git') return null;

    var banner = el('div', 'sc-banner');
    var msg = el(
      'span',
      '',
      'Viewing past version: ' + active.branch + ' @ ' + active.shortCommit + ' (' + (active.label || '') + ').'
    );
    var btn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Return to Latest (' + DEFAULT_BRANCH + ')');
    btn.type = 'button';
    btn.addEventListener('click', function () {
      returnToLatestMain();
    });
    banner.appendChild(msg);
    banner.appendChild(btn);
    return banner;
  }

  function renderBranchesTab(container) {
    var histBanner = renderHistoricalBanner();
    if (histBanner) container.appendChild(histBanner);

    var toolbar = el('div', 'sc-toolbar');
    var refreshBtn = el('button', 'sc-btn sc-btn-sm', 'Refresh Branches');
    refreshBtn.type = 'button';
    refreshBtn.disabled = branchesState.loading;
    refreshBtn.addEventListener('click', function () {
      loadBranches(true);
    });
    toolbar.appendChild(refreshBtn);
    if (branchesState.source) {
      toolbar.appendChild(el('span', 'sc-storage-line', 'Source: ' + branchesState.source));
    }
    container.appendChild(toolbar);

    if (branchesState.loading) {
      container.appendChild(el('div', 'sc-empty', 'Loading Git branches...'));
      return;
    }

    if (branchesState.error) {
      container.appendChild(el('div', 'sc-empty', branchesState.error));
      return;
    }

    if (!branchesState.items.length) {
      container.appendChild(el('div', 'sc-empty', 'No branches found.'));
      return;
    }

    var list = el('div', 'sc-list');
    var active = state.activeVersion;

    branchesState.items.forEach(function (branch) {
      var cached = findCachedByCommit(branch.commit);
      var isCurrent = Boolean(active && active.commit === branch.commit);
      var row = el('div', 'sc-row' + (isCurrent ? ' is-current' : ''));

      var main = el('div', 'sc-row-main');
      var title = el('div', 'sc-row-title');
      title.appendChild(el('span', '', branch.name));
      if (isCurrent) {
        title.appendChild(el('span', 'sc-badge sc-badge-active', 'Active'));
      } else if (cached) {
        title.appendChild(el('span', 'sc-badge sc-badge-cached', 'Cached'));
      }
      var metaParts = [branch.shortCommit || (branch.commit ? branch.commit.slice(0, 7) : '')];
      if (branch.date) metaParts.push(formatDate(branch.date));
      if (branch.subject) metaParts.push(branch.subject);
      main.appendChild(title);
      main.appendChild(el('div', 'sc-row-meta', metaParts.filter(Boolean).join(' · ')));

      var actions = el('div', 'sc-row-actions');
      var commitsBtn = el('button', 'sc-btn sc-btn-sm', 'Commits');
      commitsBtn.type = 'button';
      commitsBtn.addEventListener('click', function () {
        commitsState.branch = branch.name;
        commitsState.page = 1;
        commitsState.items = [];
        commitsState.search = '';
        activeTab = 'commits';
        renderModal();
        loadCommits(branch.name, 1, false);
      });
      actions.appendChild(commitsBtn);

      if (isCurrent) {
        var curBtn = el('button', 'sc-btn sc-btn-sm', 'Active');
        curBtn.type = 'button';
        curBtn.disabled = true;
        actions.appendChild(curBtn);
      } else if (cached) {
        var loadBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Load');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', function () {
          activateVersion(cached.id);
        });
        actions.appendChild(loadBtn);
      } else {
        var dlBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Download & Load');
        dlBtn.type = 'button';
        dlBtn.disabled = Boolean(state.activeDownload && state.activeDownload.status === 'downloading');
        dlBtn.addEventListener('click', function () {
          downloadAndLoadGitVersion({
            commit: branch.commit,
            branch: branch.name,
            label: branch.subject || branch.name,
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

  function renderCommitsTab(container) {
    var histBanner = renderHistoricalBanner();
    if (histBanner) container.appendChild(histBanner);

    var toolbar = el('div', 'sc-toolbar');

    var branchSelect = el('select', 'sc-select');
    branchSelect.setAttribute('aria-label', 'Select branch');
    var branchNames = branchesState.items.length
      ? branchesState.items.map(function (b) { return b.name; })
      : [DEFAULT_BRANCH];
    if (branchNames.indexOf(commitsState.branch) === -1) {
      branchNames.unshift(commitsState.branch);
    }
    branchNames.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      if (name === commitsState.branch) opt.selected = true;
      branchSelect.appendChild(opt);
    });
    branchSelect.addEventListener('change', function () {
      commitsState.branch = branchSelect.value;
      commitsState.page = 1;
      commitsState.items = [];
      loadCommits(commitsState.branch, 1, false);
    });

    var searchInput = el('input', 'sc-input');
    searchInput.type = 'search';
    searchInput.placeholder = 'Filter commits by message or SHA...';
    searchInput.value = commitsState.search;
    searchInput.addEventListener('input', function () {
      commitsState.search = searchInput.value;
      renderCommitsListOnly(listWrap);
    });

    toolbar.appendChild(branchSelect);
    toolbar.appendChild(searchInput);
    container.appendChild(toolbar);

    var listWrap = el('div', 'sc-list');
    container.appendChild(listWrap);
    renderCommitsListOnly(listWrap);

    if (commitsState.hasMore && !commitsState.loading) {
      var moreWrap = el('div', 'sc-toolbar');
      var moreBtn = el('button', 'sc-btn sc-btn-sm', 'Load More Commits');
      moreBtn.type = 'button';
      moreBtn.addEventListener('click', function () {
        loadCommits(commitsState.branch, commitsState.page + 1, true);
      });
      moreWrap.appendChild(moreBtn);
      container.appendChild(moreWrap);
    }
  }

  function renderCommitsListOnly(listWrap) {
    listWrap.textContent = '';

    if (commitsState.loading && !commitsState.items.length) {
      listWrap.appendChild(el('div', 'sc-empty', 'Loading commits for ' + commitsState.branch + '...'));
      return;
    }

    if (commitsState.error && !commitsState.items.length) {
      listWrap.appendChild(el('div', 'sc-empty', commitsState.error));
      return;
    }

    var query = (commitsState.search || '').trim().toLowerCase();
    var filtered = commitsState.items.filter(function (c) {
      if (!query) return true;
      return (
        (c.subject || '').toLowerCase().indexOf(query) !== -1 ||
        (c.commit || '').toLowerCase().indexOf(query) !== -1 ||
        (c.shortCommit || '').toLowerCase().indexOf(query) !== -1
      );
    });

    if (!filtered.length) {
      listWrap.appendChild(el('div', 'sc-empty', 'No matching commits found.'));
      return;
    }

    var active = state.activeVersion;
    filtered.forEach(function (commit) {
      var cached = findCachedByCommit(commit.commit);
      var isCurrent = Boolean(active && active.commit === commit.commit);
      var row = el('div', 'sc-row' + (isCurrent ? ' is-current' : ''));

      var main = el('div', 'sc-row-main');
      var title = el('div', 'sc-row-title');
      title.appendChild(el('span', '', commit.subject || commit.shortCommit));
      if (isCurrent) {
        title.appendChild(el('span', 'sc-badge sc-badge-active', 'Active'));
      } else if (cached) {
        title.appendChild(el('span', 'sc-badge sc-badge-cached', 'Cached'));
      }
      var metaParts = [commit.shortCommit];
      if (commit.date) metaParts.push(formatDate(commit.date));
      if (commit.author) metaParts.push(commit.author);
      main.appendChild(title);
      main.appendChild(el('div', 'sc-row-meta', metaParts.filter(Boolean).join(' · ')));

      var actions = el('div', 'sc-row-actions');
      if (isCurrent) {
        var activeBtn = el('button', 'sc-btn sc-btn-sm', 'Active');
        activeBtn.type = 'button';
        activeBtn.disabled = true;
        actions.appendChild(activeBtn);
      } else if (cached) {
        var loadBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Load');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', function () {
          activateVersion(cached.id);
        });
        actions.appendChild(loadBtn);
      } else {
        var dlBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Download & Load');
        dlBtn.type = 'button';
        dlBtn.disabled = Boolean(state.activeDownload && state.activeDownload.status === 'downloading');
        dlBtn.addEventListener('click', function () {
          downloadAndLoadGitVersion({
            commit: commit.commit,
            branch: commitsState.branch,
            label: commit.subject || commit.shortCommit,
          });
        });
        actions.appendChild(dlBtn);
      }

      row.appendChild(main);
      row.appendChild(actions);
      listWrap.appendChild(row);
    });

    if (commitsState.loading) {
      listWrap.appendChild(el('div', 'sc-empty', 'Loading more commits...'));
    }
  }

  function renderCachedTab(container) {
    var histBanner = renderHistoricalBanner();
    if (histBanner) container.appendChild(histBanner);

    var upd = state.updateInfo;
    if (upd && upd.isOutOfDate) {
      var updBanner = el('div', 'sc-banner sc-banner-info');
      updBanner.appendChild(
        el('span', '', 'Update available: ' + (upd.latestLabel || upd.latestCommit.slice(0, 7)) + ' on ' + DEFAULT_BRANCH + '.')
      );
      var updBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Update Now');
      updBtn.type = 'button';
      updBtn.addEventListener('click', function () {
        handleUpdateNow();
      });
      updBanner.appendChild(updBtn);
      container.appendChild(updBanner);
    }

    var toolbar = el('div', 'sc-toolbar');
    var checkBtn = el('button', 'sc-btn sc-btn-sm', 'Check for Updates');
    checkBtn.type = 'button';
    checkBtn.addEventListener('click', function () {
      checkBtn.disabled = true;
      checkBtn.textContent = 'Checking...';
      sendSwMessage('CHECK_UPDATE')
        .then(function (nextState) {
          applyState(nextState);
        })
        .catch(function () {})
        .finally(function () {
          checkBtn.disabled = false;
          checkBtn.textContent = 'Check for Updates';
        });
    });
    toolbar.appendChild(checkBtn);

    if (storageEstimateText) {
      toolbar.appendChild(el('span', 'sc-storage-line', storageEstimateText));
    }
    container.appendChild(toolbar);

    if (!state.versions.length) {
      var emptyRow = el('div', 'sc-empty', 'No versions cached yet.');
      var dlCurBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Cache Current Website');
      dlCurBtn.type = 'button';
      dlCurBtn.addEventListener('click', function () {
        sendSwMessage('DOWNLOAD_CURRENT', { activate: true }).catch(function () {});
      });
      container.appendChild(emptyRow);
      container.appendChild(dlCurBtn);
      return;
    }

    var list = el('div', 'sc-list');
    var activeId = state.activeVersion ? state.activeVersion.id : null;

    state.versions.forEach(function (v) {
      var isCurrent = v.id === activeId;
      var row = el('div', 'sc-row' + (isCurrent ? ' is-current' : ''));

      var main = el('div', 'sc-row-main');
      var title = el('div', 'sc-row-title');
      title.appendChild(el('span', '', v.label || v.shortCommit));
      if (isCurrent) {
        title.appendChild(el('span', 'sc-badge sc-badge-active', 'Active'));
      }
      if (v.source === 'git') {
        title.appendChild(el('span', 'sc-badge sc-badge-historical', 'Historical'));
      }
      var metaParts = [
        v.branch,
        v.shortCommit,
        v.fileCount + ' files',
        formatBytes(v.totalBytes),
      ];
      if (v.cachedAt) metaParts.push('cached ' + formatDate(v.cachedAt));
      main.appendChild(title);
      main.appendChild(el('div', 'sc-row-meta', metaParts.filter(Boolean).join(' · ')));

      var actions = el('div', 'sc-row-actions');
      if (!isCurrent) {
        var switchBtn = el('button', 'sc-btn sc-btn-primary sc-btn-sm', 'Switch');
        switchBtn.type = 'button';
        switchBtn.addEventListener('click', function () {
          activateVersion(v.id);
        });
        actions.appendChild(switchBtn);

        var delBtn = el('button', 'sc-btn sc-btn-danger sc-btn-sm', 'Delete');
        delBtn.type = 'button';
        delBtn.addEventListener('click', function () {
          sendSwMessage('DELETE_VERSION', { versionId: v.id })
            .then(function (res) {
              if (res && res.state) applyState(res.state);
              refreshStorageEstimate();
            })
            .catch(function () {});
        });
        actions.appendChild(delBtn);
      } else {
        var curBtn = el('button', 'sc-btn sc-btn-sm', 'In Use');
        curBtn.type = 'button';
        curBtn.disabled = true;
        actions.appendChild(curBtn);
      }

      row.appendChild(main);
      row.appendChild(actions);
      list.appendChild(row);
    });

    container.appendChild(list);
  }

  function renderModalBody() {
    if (!ui) return;
    ui.modalBody.textContent = '';
    if (activeTab === 'branches') {
      renderBranchesTab(ui.modalBody);
    } else if (activeTab === 'commits') {
      renderCommitsTab(ui.modalBody);
    } else {
      renderCachedTab(ui.modalBody);
    }
  }

  function renderModal() {
    if (!ui || !modalOpen) return;
    renderModalSubtitle();
    renderTabs();
    renderModalBody();
  }

  function renderAll() {
    if (silentMode || !ensureUi()) return;
    renderPill();
    renderProgressToast();
    renderUpdateToast();
    if (modalOpen) {
      renderModal();
    }
  }

  /* ------------------------------- Actions ------------------------------- */

  function openModal() {
    if (!ensureUi()) return;
    modalOpen = true;
    ui.backdrop.hidden = false;
    ui.pill.setAttribute('aria-expanded', 'true');
    renderModal();
    refreshStorageEstimate();
    if (!branchesState.loaded && !branchesState.loading) {
      loadBranches(false);
    }
  }

  function closeModal() {
    if (!ui) return;
    modalOpen = false;
    ui.backdrop.hidden = true;
    ui.pill.setAttribute('aria-expanded', 'false');
    ui.pill.focus();
  }

  function switchTab(tabId) {
    activeTab = tabId;
    renderModal();
    if (tabId === 'branches' && !branchesState.loaded && !branchesState.loading) {
      loadBranches(false);
    } else if (tabId === 'commits' && !commitsState.items.length && !commitsState.loading) {
      loadCommits(commitsState.branch, 1, false);
    } else if (tabId === 'cached') {
      refreshStorageEstimate();
    }
  }

  function loadBranches(force) {
    if (branchesState.loading) return;
    if (branchesState.loaded && !force) return;
    branchesState.loading = true;
    branchesState.error = '';
    if (modalOpen && activeTab === 'branches') renderModalBody();

    sendSwMessage('LIST_BRANCHES')
      .then(function (res) {
        branchesState.loaded = true;
        branchesState.items = (res && Array.isArray(res.branches)) ? res.branches : [];
        branchesState.source = (res && res.source) || '';
      })
      .catch(function (err) {
        branchesState.error = (err && err.message) || 'Could not load branches.';
      })
      .finally(function () {
        branchesState.loading = false;
        if (modalOpen && activeTab === 'branches') renderModalBody();
      });
  }

  function loadCommits(branch, page, append) {
    if (commitsState.loading) return;
    commitsState.loading = true;
    commitsState.error = '';
    if (modalOpen && activeTab === 'commits') renderModalBody();

    sendSwMessage('LIST_COMMITS', { branch: branch, page: page })
      .then(function (res) {
        commitsState.branch = branch;
        commitsState.page = (res && res.page) || page;
        commitsState.hasMore = Boolean(res && res.hasMore);
        commitsState.source = (res && res.source) || '';
        var nextItems = (res && Array.isArray(res.commits)) ? res.commits : [];
        commitsState.items = append ? commitsState.items.concat(nextItems) : nextItems;
        if (res && res.error && !commitsState.items.length) {
          commitsState.error = res.error;
        }
      })
      .catch(function (err) {
        commitsState.error = (err && err.message) || 'Could not load commits.';
      })
      .finally(function () {
        commitsState.loading = false;
        if (modalOpen && activeTab === 'commits') renderModalBody();
      });
  }

  function activateVersion(versionId) {
    sendSwMessage('ACTIVATE_VERSION', { versionId: versionId })
      .then(function () {
        window.location.href = '/';
      })
      .catch(function () {});
  }

  function downloadAndLoadGitVersion(opts) {
    closeModal();
    sendSwMessage('DOWNLOAD_GIT_VERSION', {
      commit: opts.commit,
      branch: opts.branch,
      label: opts.label,
      source: opts.source || 'git',
      activate: true,
    })
      .then(function (res) {
        if (res && res.activated) {
          window.location.href = '/';
        }
      })
      .catch(function () {
        // Error broadcast updates UI
      });
  }

  function handleUpdateNow() {
    sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
      .then(function (res) {
        if (res && res.activated) {
          window.location.reload();
        }
      })
      .catch(function () {
        // Fallback: try downloading latest known commit from GitHub
        if (state.latestKnown && state.latestKnown.commit) {
          downloadAndLoadGitVersion({
            commit: state.latestKnown.commit,
            branch: DEFAULT_BRANCH,
            label: state.latestKnown.label || state.latestKnown.shortCommit,
            source: 'live',
          });
        }
      });
  }

  function returnToLatestMain() {
    var cachedLive = findCachedLatestLive();
    if (cachedLive) {
      activateVersion(cachedLive.id);
      return;
    }
    closeModal();
    sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
      .then(function (res) {
        if (res && res.activated) {
          window.location.href = '/';
        }
      })
      .catch(function () {});
  }

  /* ----------------------------- SW Messaging ----------------------------- */

  function onSwMessage(event) {
    var msg = event.data;
    if (!msg || typeof msg !== 'object' || !msg.type) return;

    switch (msg.type) {
      case 'DOWNLOAD_PROGRESS':
        state.activeDownload = msg.progress || null;
        renderAll();
        break;
      case 'DOWNLOAD_COMPLETE':
        state.activeDownload = null;
        if (msg.state) applyState(msg.state);
        refreshStorageEstimate();
        break;
      case 'DOWNLOAD_CANCELLED':
      case 'DOWNLOAD_ERROR':
        state.activeDownload = null;
        renderAll();
        if (!silentMode && ensureUi() && msg.type === 'DOWNLOAD_ERROR') {
          ui.progressToast.hidden = false;
          ui.progTitle.textContent = 'Download failed';
          ui.progDetail.textContent = msg.error || 'Could not download version.';
        }
        break;
      case 'UPDATE_STATUS':
      case 'STATE_UPDATED':
        if (msg.state) applyState(msg.state);
        break;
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
      ensureUi();
    }

    navigator.serviceWorker.addEventListener('message', onSwMessage);

    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then(function (reg) {
        swRegistration = reg;
        return sendSwMessage('GET_STATE');
      })
      .then(function (initialState) {
        applyState(initialState);
        if (silentMode) return;

        // First visit: automatically download entire website for offline caching
        if (!initialState.activeVersion && !initialState.activeDownload) {
          sendSwMessage('DOWNLOAD_CURRENT', { activate: true }).catch(function () {});
          return;
        }

        // Subsequent visits: check if cached version is up to date
        if (initialState.activeVersion) {
          sendSwMessage('CHECK_UPDATE').catch(function () {});
        }
      })
      .catch(function () {
        if (!silentMode && ui) {
          ui.pillText.textContent = 'Versions';
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
