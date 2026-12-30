/* ==========================================================================
   apps/site-exporter/app.js
   Interactive UI controller for the carn.si Site Exporter application.
   Strictly uses DOM APIs (no innerHTML, no inline style attributes).
   ========================================================================== */
(function () {
  'use strict';

  var Engine = window.RCSiteExporterEngine;
  var BlankExport = window.RCBlankSiteExport;
  var DbTransfer = window.RCSiteDbTransfer;

  var dom = {};
  var state = {
    swAvailable: false,
    versions: [],
    latestKnown: null,
    updateInfo: null,
    selectedVersionId: '',
    sourceMode: 'manifest', // 'sw' | 'manifest'
    versionMeta: null,
    files: [], // [{ path, size, buffer? }]
    catalog: null,
    selectedPaths: new Set(),
    expandedSections: new Set(['site-core', 'desktop-hub', 'system', 'applications']),
    expandedGroups: new Set(),
    searchQuery: '',
    preset: 'full',
    includeDbSnapshot: true,
    includeNpcs: true,
    injectSiteConfig: false,
    allowedStyles: new Set(Engine.ALL_STYLES),
    filename: '',
    filenameTouched: false,
    busy: false
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setStatus(message, opts) {
    var o = opts || {};
    if (!dom.statusBar) return;
    if (!message) {
      dom.statusBar.hidden = true;
      dom.statusBar.classList.remove('is-error', 'is-ok');
      return;
    }
    dom.statusBar.hidden = false;
    dom.statusBar.classList.toggle('is-error', Boolean(o.error));
    dom.statusBar.classList.toggle('is-ok', Boolean(o.ok));
    dom.statusText.textContent = message;

    if (typeof o.progress === 'number' && isFinite(o.progress)) {
      var pct = Math.max(0, Math.min(100, Math.round(o.progress)));
      dom.progressTrack.hidden = false;
      dom.progressTrack.setAttribute('aria-valuenow', String(pct));
      dom.progressFill.style.width = pct + '%';
      dom.progressPct.textContent = pct + '%';
    } else {
      dom.progressTrack.hidden = true;
      dom.progressPct.textContent = '';
    }
  }

  function setBusy(isBusy) {
    state.busy = Boolean(isBusy);
    var controls = [
      dom.exportZipBtn,
      dom.exportRepoBtn,
      dom.saveProfileBtn,
      dom.loadProfileBtn,
      dom.versionSelect
    ];
    for (var i = 0; i < controls.length; i++) {
      if (controls[i]) controls[i].disabled = state.busy;
    }
  }

  function sendSwMessage(type, payload) {
    return new Promise(function (resolve, reject) {
      if (!('serviceWorker' in navigator)) {
        reject(new Error('Service Worker unavailable'));
        return;
      }
      navigator.serviceWorker.ready.then(function (reg) {
        var worker = navigator.serviceWorker.controller || reg.active || reg.waiting;
        if (!worker) {
          reject(new Error('No active Service Worker'));
          return;
        }
        var ch = new MessageChannel();
        var timer = window.setTimeout(function () {
          reject(new Error('Service Worker request timed out: ' + type));
        }, 60000);
        ch.port1.onmessage = function (ev) {
          window.clearTimeout(timer);
          var data = ev && ev.data;
          if (data && data.ok === false) {
            reject(new Error(data.error || 'Service Worker error'));
          } else {
            resolve(data && data.data !== undefined ? data.data : data);
          }
        };
        var msg = Object.assign({ type: type }, payload || {});
        worker.postMessage(msg, [ch.port2]);
      }).catch(reject);
    });
  }

  function getQueryVersionId() {
    try {
      var params = new URLSearchParams(window.location.search || '');
      return (params.get('version') || '').trim();
    } catch (_err) {
      return '';
    }
  }

  function triggerBlobDownload(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename || 'carnsi-site-export.zip';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function updateFilenameDefault() {
    if (state.filenameTouched) return;
    state.filename = Engine.buildExportFilename(state.versionMeta, state.preset, new Date().toISOString());
    if (dom.filenameInput) {
      dom.filenameInput.value = state.filename;
    }
  }

  function syncOptionsUI() {
    dom.optDb.checked = state.includeDbSnapshot;
    dom.optNpcs.checked = state.includeNpcs;
    dom.optConfig.checked = state.injectSiteConfig;

    var styleInputs = dom.themeList.querySelectorAll('input[data-style]');
    for (var i = 0; i < styleInputs.length; i++) {
      var inp = styleInputs[i];
      var styleId = inp.getAttribute('data-style');
      inp.checked = styleId === 'classic' ? true : state.allowedStyles.has(styleId);
    }

    var presetBtns = document.querySelectorAll('.se-preset-btn');
    for (var j = 0; j < presetBtns.length; j++) {
      var btn = presetBtns[j];
      var pId = btn.getAttribute('data-preset');
      btn.setAttribute('aria-checked', pId === state.preset ? 'true' : 'false');
    }

    updateFilenameDefault();
  }

  function updateStats() {
    var totalFiles = state.catalog ? state.catalog.totalFiles : 0;
    var selectedCount = 0;
    var selectedBytes = 0;
    if (state.catalog) {
      for (var i = 0; i < state.catalog.files.length; i++) {
        var f = state.catalog.files[i];
        if (state.selectedPaths.has(f.path)) {
          selectedCount += 1;
          selectedBytes += f.size;
        }
      }
    }
    dom.statFiles.textContent = selectedCount + ' / ' + totalFiles + ' files';
    dom.statBytes.textContent = Engine.formatBytes(selectedBytes);
  }

  function getFilteredGroups() {
    if (!state.catalog) return [];
    var q = state.searchQuery.trim().toLowerCase();
    var out = [];
    for (var s = 0; s < state.catalog.sections.length; s++) {
      var sec = state.catalog.sections[s];
      var visibleGroups = [];
      for (var g = 0; g < sec.groups.length; g++) {
        var grp = sec.groups[g];
        var matchedFiles = q
          ? grp.files.filter(function (f) {
              return (
                f.path.toLowerCase().indexOf(q) !== -1 ||
                grp.title.toLowerCase().indexOf(q) !== -1 ||
                grp.id.toLowerCase().indexOf(q) !== -1
              );
            })
          : grp.files;
        if (matchedFiles.length > 0) {
          visibleGroups.push({
            group: grp,
            files: matchedFiles
          });
        }
      }
      if (visibleGroups.length > 0) {
        out.push({ section: sec, groups: visibleGroups });
      }
    }
    return out;
  }

  function countSelection(files) {
    var sel = 0;
    var bytes = 0;
    var totalBytes = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      totalBytes += f.size;
      if (state.selectedPaths.has(f.path)) {
        sel += 1;
        bytes += f.size;
      }
    }
    return { selected: sel, total: files.length, selectedBytes: bytes, totalBytes: totalBytes };
  }

  function setCheckboxTriState(cb, selected, total) {
    if (total === 0 || selected === 0) {
      cb.checked = false;
      cb.indeterminate = false;
    } else if (selected === total) {
      cb.checked = true;
      cb.indeterminate = false;
    } else {
      cb.checked = false;
      cb.indeterminate = true;
    }
  }

  function markCustomPreset() {
    if (state.preset !== 'custom') {
      state.preset = 'custom';
      syncOptionsUI();
    }
  }

  function renderTree() {
    dom.treeRoot.textContent = '';
    if (!state.catalog) {
      dom.treeRoot.appendChild(el('p', 'se-empty', 'Loading site file tree…'));
      dom.emptyMsg.hidden = true;
      updateStats();
      return;
    }

    var filtered = getFilteredGroups();
    if (filtered.length === 0) {
      dom.emptyMsg.hidden = false;
      updateStats();
      return;
    }
    dom.emptyMsg.hidden = true;

    var hasQuery = state.searchQuery.trim().length > 0;

    for (var s = 0; s < filtered.length; s++) {
      var secItem = filtered[s];
      var sec = secItem.section;
      var secOpen = hasQuery || state.expandedSections.has(sec.id);

      var secFiles = [];
      for (var gi = 0; gi < secItem.groups.length; gi++) {
        var gf = secItem.groups[gi].files;
        for (var fi = 0; fi < gf.length; fi++) secFiles.push(gf[fi]);
      }
      var secCounts = countSelection(secFiles);

      var secEl = el('div', 'se-section');
      var secHdr = el('div', secOpen ? 'se-section-header' : 'se-section-header is-collapsed');
      var secLeft = el('div', 'se-section-left');

      var secToggle = el('button', 'se-toggle-btn', secOpen ? '▾' : '▸');
      secToggle.type = 'button';
      secToggle.setAttribute('aria-expanded', secOpen ? 'true' : 'false');
      secToggle.setAttribute('aria-label', (secOpen ? 'Collapse ' : 'Expand ') + sec.title);

      var secCheck = el('input');
      secCheck.type = 'checkbox';
      secCheck.setAttribute('aria-label', 'Toggle all files in ' + sec.title);
      setCheckboxTriState(secCheck, secCounts.selected, secCounts.total);

      var secTitleBtn = el('button', 'se-section-title-btn', sec.title);
      secTitleBtn.type = 'button';

      var secDesc = el('span', 'se-section-desc', sec.description);
      var secMeta = el(
        'span',
        'se-meta-pill',
        secCounts.selected + '/' + secCounts.total + ' · ' + Engine.formatBytes(secCounts.selectedBytes)
      );

      (function (sectionId, filesRef) {
        function toggleSection() {
          if (state.expandedSections.has(sectionId)) {
            state.expandedSections.delete(sectionId);
          } else {
            state.expandedSections.add(sectionId);
          }
          renderTree();
        }
        secToggle.addEventListener('click', toggleSection);
        secTitleBtn.addEventListener('click', toggleSection);
        secCheck.addEventListener('change', function () {
          var enable = secCheck.checked;
          for (var i = 0; i < filesRef.length; i++) {
            if (enable) state.selectedPaths.add(filesRef[i].path);
            else state.selectedPaths.delete(filesRef[i].path);
          }
          markCustomPreset();
          renderTree();
        });
      })(sec.id, secFiles);

      secLeft.appendChild(secToggle);
      secLeft.appendChild(secCheck);
      secLeft.appendChild(secTitleBtn);
      secLeft.appendChild(secDesc);
      secHdr.appendChild(secLeft);
      secHdr.appendChild(secMeta);
      secEl.appendChild(secHdr);

      if (secOpen) {
        var secBody = el('div', 'se-section-body');
        for (var g = 0; g < secItem.groups.length; g++) {
          var grpItem = secItem.groups[g];
          var grp = grpItem.group;
          var grpFiles = grpItem.files;
          var grpOpen = hasQuery || state.expandedGroups.has(grp.id);
          var grpCounts = countSelection(grpFiles);

          var grpEl = el('div', 'se-group');
          var grpHdr = el('div', grpOpen ? 'se-group-header has-open-files' : 'se-group-header');
          var grpLeft = el('div', 'se-group-left');

          var grpToggle = el('button', 'se-toggle-btn', grpOpen ? '▾' : '▸');
          grpToggle.type = 'button';
          grpToggle.setAttribute('aria-expanded', grpOpen ? 'true' : 'false');
          grpToggle.setAttribute('aria-label', (grpOpen ? 'Collapse ' : 'Expand ') + grp.title);

          var grpCheck = el('input');
          grpCheck.type = 'checkbox';
          grpCheck.setAttribute('aria-label', 'Toggle all files in ' + grp.title);
          setCheckboxTriState(grpCheck, grpCounts.selected, grpCounts.total);

          var grpTitleBtn = el('button', 'se-group-title-btn', grp.title);
          grpTitleBtn.type = 'button';
          grpTitleBtn.title = grp.description || grp.title;

          var grpMeta = el(
            'span',
            'se-meta-pill',
            grpCounts.selected + '/' + grpCounts.total + ' · ' + Engine.formatBytes(grpCounts.selectedBytes)
          );

          (function (groupId, filesRef) {
            function toggleGroup() {
              if (state.expandedGroups.has(groupId)) {
                state.expandedGroups.delete(groupId);
              } else {
                state.expandedGroups.add(groupId);
              }
              renderTree();
            }
            grpToggle.addEventListener('click', toggleGroup);
            grpTitleBtn.addEventListener('click', toggleGroup);
            grpCheck.addEventListener('change', function () {
              var enable = grpCheck.checked;
              for (var i = 0; i < filesRef.length; i++) {
                if (enable) state.selectedPaths.add(filesRef[i].path);
                else state.selectedPaths.delete(filesRef[i].path);
              }
              if (groupId === 'system/mascot') {
                state.includeNpcs = enable;
                syncOptionsUI();
              }
              markCustomPreset();
              renderTree();
            });
          })(grp.id, grpFiles);

          grpLeft.appendChild(grpToggle);
          grpLeft.appendChild(grpCheck);
          grpLeft.appendChild(grpTitleBtn);
          grpHdr.appendChild(grpLeft);
          grpHdr.appendChild(grpMeta);
          grpEl.appendChild(grpHdr);

          if (grpOpen) {
            var fileList = el('div', 'se-file-list');
            for (var fi2 = 0; fi2 < grpFiles.length; fi2++) {
              var fileObj = grpFiles[fi2];
              var row = el('label', 'se-file-row');
              var left = el('div', 'se-file-left');
              var fCheck = el('input');
              fCheck.type = 'checkbox';
              fCheck.checked = state.selectedPaths.has(fileObj.path);

              var fPath = el('span', 'se-file-path', fileObj.path);
              fPath.title = fileObj.path;
              var fSize = el('span', 'se-file-size', Engine.formatBytes(fileObj.size));

              (function (fp) {
                fCheck.addEventListener('change', function () {
                  if (this.checked) state.selectedPaths.add(fp);
                  else state.selectedPaths.delete(fp);
                  markCustomPreset();
                  renderTree();
                });
              })(fileObj.path);

              left.appendChild(fCheck);
              left.appendChild(fPath);
              row.appendChild(left);
              row.appendChild(fSize);
              fileList.appendChild(row);
            }
            grpEl.appendChild(fileList);
          }

          secBody.appendChild(grpEl);
        }
        secEl.appendChild(secBody);
      }

      dom.treeRoot.appendChild(secEl);
    }

    updateStats();
  }

  function applyPresetChoice(presetId) {
    if (presetId === 'custom') {
      state.preset = 'custom';
      syncOptionsUI();
      return;
    }
    var result = Engine.applyPreset(state.files, presetId, BlankExport);
    state.preset = result.preset;
    state.selectedPaths = result.selectedPaths;
    state.includeDbSnapshot = result.includeDbSnapshot;
    state.includeNpcs = result.includeNpcs;
    state.injectSiteConfig = result.injectSiteConfig;
    state.allowedStyles = new Set(result.allowedStyles);
    syncOptionsUI();
    renderTree();
    setStatus('Applied preset: ' + presetId, { ok: true });
  }

  function populateVersionSelect() {
    dom.versionSelect.textContent = '';
    if (state.swAvailable && state.versions.length > 0) {
      for (var i = 0; i < state.versions.length; i++) {
        var v = state.versions[i];
        var label = (v.branch || v.id) + (v.shortCommit ? ' (' + v.shortCommit + ')' : '') +
          (v.fileCount ? ' · ' + v.fileCount + ' files' : '');
        var opt = el('option', '', label);
        opt.value = v.id;
        dom.versionSelect.appendChild(opt);
      }
      dom.versionSelect.value = state.selectedVersionId || state.versions[0].id;
    } else {
      var fallbackOpt = el('option', '', 'Live Site Files (site-manifest.json)');
      fallbackOpt.value = '__manifest__';
      dom.versionSelect.appendChild(fallbackOpt);
      dom.versionSelect.value = '__manifest__';
    }
  }

  function loadFilesForVersion(versionId) {
    setBusy(true);
    setStatus('Loading file catalog…', { progress: 10 });

    var useSw = state.swAvailable && versionId && versionId !== '__manifest__';
    var loaderPromise;

    if (useSw) {
      loaderPromise = sendSwMessage('EXPORT_SITE', { versionId: versionId })
        .then(function (res) {
          if (!res || !Array.isArray(res.files)) {
            throw new Error('Could not read cached version files.');
          }
          state.sourceMode = 'sw';
          state.selectedVersionId = versionId;
          state.versionMeta = res.version || null;
          state.files = res.files.map(function (f) {
            return {
              path: f.path,
              size: f.buffer ? f.buffer.byteLength : 0,
              buffer: f.buffer
            };
          });
        });
    } else {
      loaderPromise = fetch('../../site-manifest.json', { cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load site-manifest.json (HTTP ' + r.status + ')');
          return r.json();
        })
        .then(function (manifest) {
          state.sourceMode = 'manifest';
          state.selectedVersionId = '__manifest__';
          state.versionMeta = {
            id: manifest.branch || 'latest',
            branch: manifest.branch || 'latest',
            commit: manifest.commit || '',
            shortCommit: manifest.shortCommit || ''
          };
          state.files = (Array.isArray(manifest.files) ? manifest.files : []).map(function (f) {
            return { path: f.path, size: f.size || 0 };
          });
        });
    }

    return loaderPromise
      .then(function () {
        state.catalog = Engine.categorizeSiteFiles(state.files);
        var initial = Engine.applyPreset(state.files, state.preset === 'custom' ? 'full' : state.preset, BlankExport);
        state.selectedPaths = initial.selectedPaths;
        state.includeDbSnapshot = initial.includeDbSnapshot;
        state.includeNpcs = initial.includeNpcs;
        state.injectSiteConfig = initial.injectSiteConfig;
        state.allowedStyles = new Set(initial.allowedStyles);
        syncOptionsUI();
        renderTree();
        setStatus(
          'Loaded ' + state.catalog.totalFiles + ' files (' + Engine.formatBytes(state.catalog.totalBytes) + ')' +
          (state.sourceMode === 'sw' ? ' from cached version.' : ' from site-manifest.json.'),
          { ok: true }
        );
      })
      .catch(function (err) {
        setStatus((err && err.message) || 'Failed to load site files.', { error: true });
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function ensureSelectedFileBuffers(targetFiles) {
    var missing = targetFiles.filter(function (f) {
      return state.selectedPaths.has(f.path) && !f.buffer;
    });
    if (missing.length === 0) {
      return Promise.resolve();
    }
    var done = 0;
    var total = missing.length;
    var concurrency = 6;
    var idx = 0;

    function worker() {
      if (idx >= total) return Promise.resolve();
      var item = missing[idx++];
      return fetch('../../' + item.path)
        .then(function (r) {
          if (!r.ok) {
            throw new Error('Failed to fetch ' + item.path + ' (HTTP ' + r.status + ')');
          }
          return r.arrayBuffer();
        })
        .then(function (buf) {
          item.buffer = buf;
          done += 1;
          var pct = 10 + (done / total) * 65;
          setStatus('Fetching files (' + done + '/' + total + '): ' + item.path, { progress: pct });
        })
        .then(worker);
    }

    var pool = [];
    for (var i = 0; i < Math.min(concurrency, total); i++) {
      pool.push(worker());
    }
    return Promise.all(pool);
  }

  function handleExportZip() {
    if (state.busy) return;
    if (state.selectedPaths.size === 0) {
      setStatus('Select at least one file to export.', { error: true });
      return;
    }

    setBusy(true);
    setStatus('Preparing export…', { progress: 5 });

    var snapshotPromise = state.includeDbSnapshot
      ? DbTransfer.captureBrowserDatabases().catch(function () {
          return { version: 1, localStorage: {}, indexedDB: {} };
        })
      : Promise.resolve(null);

    var restoreScriptPromise = (state.includeDbSnapshot && !state.files.some(function (f) { return f.path === 'js/site-db-restore.js' && f.buffer; }))
      ? fetch('../../js/site-db-restore.js')
          .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
          .catch(function () { return null; })
      : Promise.resolve(null);

    ensureSelectedFileBuffers(state.files)
      .then(function () {
        setStatus('Capturing snapshot and building archive…', { progress: 80 });
        return Promise.all([snapshotPromise, restoreScriptPromise]);
      })
      .then(function (results) {
        var snapshot = results[0];
        var restoreBuf = results[1];
        var entries = Engine.buildCustomExportEntries(
          state.files,
          {
            selectedPaths: state.selectedPaths,
            includeDbSnapshot: state.includeDbSnapshot,
            includeNpcs: state.includeNpcs,
            allowedStyles: Array.from(state.allowedStyles),
            injectSiteConfig: state.injectSiteConfig,
            preset: state.preset,
            snapshot: snapshot
          },
          {
            blankExport: BlankExport,
            dbTransfer: DbTransfer,
            restoreScriptBuffer: restoreBuf
          }
        );

        var parts = DbTransfer.buildZipParts(entries);
        var blob = new Blob(parts, { type: 'application/zip' });
        var outName = (dom.filenameInput.value || '').trim() ||
          Engine.buildExportFilename(state.versionMeta, state.preset, new Date().toISOString());
        if (!/\.zip$/i.test(outName)) outName += '.zip';

        setStatus('Downloading ' + outName + ' (' + entries.length + ' files, ' + Engine.formatBytes(blob.size) + ')…', {
          progress: 100,
          ok: true
        });
        triggerBlobDownload(outName, blob);
      })
      .catch(function (err) {
        setStatus((err && err.message) || 'Export failed.', { error: true });
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function handleExportRepoZip() {
    var ref = Engine.resolveRepoZipRef(state.versionMeta, state.latestKnown);
    var url = Engine.buildRepoZipUrl(ref);
    var a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.download = Engine.buildRepoZipFilename(ref);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setStatus('Opened GitHub archive download for ref: ' + ref, { ok: true });
  }

  function handleSaveProfile() {
    var json = Engine.serializeSelectionProfile({
      preset: state.preset,
      includeDbSnapshot: state.includeDbSnapshot,
      includeNpcs: state.includeNpcs,
      injectSiteConfig: state.injectSiteConfig,
      allowedStyles: Array.from(state.allowedStyles),
      filename: dom.filenameInput.value || '',
      selectedPaths: state.selectedPaths
    });
    var blob = new Blob([json], { type: 'application/json' });
    triggerBlobDownload('carnsi-export-profile.json', blob);
    setStatus('Saved export profile (carnsi-export-profile.json).', { ok: true });
  }

  function handleLoadProfileFile(file) {
    if (!file) return;
    file.text()
      .then(function (txt) {
        var profile = Engine.parseSelectionProfile(txt);
        var available = new Set(state.files.map(function (f) { return f.path; }));
        var nextSelected = new Set();
        profile.selectedPaths.forEach(function (p) {
          if (available.has(p)) nextSelected.add(p);
        });
        state.selectedPaths = nextSelected;
        state.preset = profile.preset || 'custom';
        state.includeDbSnapshot = profile.includeDbSnapshot;
        state.includeNpcs = profile.includeNpcs;
        state.injectSiteConfig = profile.injectSiteConfig;
        state.allowedStyles = new Set(profile.allowedStyles);
        if (profile.filename) {
          state.filename = profile.filename;
          state.filenameTouched = true;
          dom.filenameInput.value = profile.filename;
        }
        syncOptionsUI();
        renderTree();
        setStatus('Loaded export profile (' + nextSelected.size + ' matching files selected).', { ok: true });
      })
      .catch(function (err) {
        setStatus((err && err.message) || 'Could not load export profile.', { error: true });
      })
      .finally(function () {
        dom.profileFileInput.value = '';
      });
  }

  function syncUpdateButtonsUI() {
    if (!dom.checkUpdateBtn || !dom.updateNowBtn) return;
    if (!state.swAvailable) {
      dom.checkUpdateBtn.hidden = true;
      dom.updateNowBtn.hidden = true;
      return;
    }
    dom.checkUpdateBtn.hidden = false;
    var hasUpdate = Boolean(state.updateInfo && state.updateInfo.isOutOfDate);
    dom.updateNowBtn.hidden = !hasUpdate;
  }

  function handleCheckForUpdates() {
    if (!state.swAvailable || state.busy) return;
    dom.checkUpdateBtn.disabled = true;
    dom.checkUpdateBtn.textContent = 'Checking…';
    setStatus('Checking for website updates…', {});
    sendSwMessage('CHECK_UPDATE')
      .then(function (nextState) {
        if (nextState && nextState.updateInfo !== undefined) {
          state.updateInfo = nextState.updateInfo;
        }
        if (nextState && nextState.latestKnown) {
          state.latestKnown = nextState.latestKnown;
        }
        syncUpdateButtonsUI();
        if (state.updateInfo && state.updateInfo.isOutOfDate) {
          var label = state.updateInfo.latestLabel || (state.updateInfo.latestCommit || '').slice(0, 7) || 'latest';
          setStatus('Update available: ' + label + '. Click Update Now to install.', { ok: true });
        } else {
          setStatus('Your cached site is up to date.', { ok: true });
        }
      })
      .catch(function (err) {
        setStatus((err && err.message) || 'Could not check for updates (offline or unavailable).', { error: true });
      })
      .finally(function () {
        dom.checkUpdateBtn.disabled = false;
        dom.checkUpdateBtn.textContent = 'Check for Updates';
      });
  }

  function handleUpdateNow() {
    if (!state.swAvailable || state.busy) return;
    setBusy(true);
    setStatus('Downloading latest site update…', { progress: 0 });
    sendSwMessage('DOWNLOAD_CURRENT', { activate: true })
      .then(function (res) {
        if (res && res.activated) {
          setStatus('Update installed. Reloading…', { progress: 100, ok: true });
          window.location.reload();
        } else {
          setStatus('Update downloaded.', { progress: 100, ok: true });
        }
      })
      .catch(function (err) {
        setStatus((err && err.message) || 'Could not install update.', { error: true });
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function wireEvents() {
    dom.versionSelect.addEventListener('change', function () {
      state.filenameTouched = false;
      loadFilesForVersion(this.value);
    });

    if (dom.checkUpdateBtn) {
      dom.checkUpdateBtn.addEventListener('click', handleCheckForUpdates);
    }
    if (dom.updateNowBtn) {
      dom.updateNowBtn.addEventListener('click', handleUpdateNow);
    }
    dom.exportZipBtn.addEventListener('click', handleExportZip);
    dom.exportRepoBtn.addEventListener('click', handleExportRepoZip);
    dom.saveProfileBtn.addEventListener('click', handleSaveProfile);
    dom.loadProfileBtn.addEventListener('click', function () {
      dom.profileFileInput.click();
    });
    dom.profileFileInput.addEventListener('change', function () {
      var f = this.files && this.files[0];
      handleLoadProfileFile(f);
    });

    var presetBtns = document.querySelectorAll('.se-preset-btn');
    for (var i = 0; i < presetBtns.length; i++) {
      presetBtns[i].addEventListener('click', function () {
        state.filenameTouched = false;
        applyPresetChoice(this.getAttribute('data-preset'));
      });
    }

    dom.optDb.addEventListener('change', function () {
      state.includeDbSnapshot = this.checked;
      markCustomPreset();
    });
    dom.optNpcs.addEventListener('change', function () {
      state.includeNpcs = this.checked;
      for (var j = 0; j < state.files.length; j++) {
        var fp = state.files[j].path;
        if (fp.indexOf('apps/system/mascot/') === 0) {
          if (this.checked) state.selectedPaths.add(fp);
          else state.selectedPaths.delete(fp);
        }
      }
      markCustomPreset();
      renderTree();
    });
    dom.optConfig.addEventListener('change', function () {
      state.injectSiteConfig = this.checked;
      markCustomPreset();
    });

    var styleInputs = dom.themeList.querySelectorAll('input[data-style]');
    for (var k = 0; k < styleInputs.length; k++) {
      styleInputs[k].addEventListener('change', function () {
        var styleId = this.getAttribute('data-style');
        if (styleId === 'classic') return;
        if (this.checked) state.allowedStyles.add(styleId);
        else state.allowedStyles.delete(styleId);
        markCustomPreset();
      });
    }

    dom.filenameInput.addEventListener('input', function () {
      state.filename = this.value;
      state.filenameTouched = this.value.trim().length > 0;
    });

    dom.searchInput.addEventListener('input', function () {
      state.searchQuery = this.value || '';
      renderTree();
    });

    dom.btnSelectAll.addEventListener('click', function () {
      for (var idx = 0; idx < state.files.length; idx++) {
        state.selectedPaths.add(state.files[idx].path);
      }
      markCustomPreset();
      renderTree();
    });
    dom.btnDeselectAll.addEventListener('click', function () {
      state.selectedPaths.clear();
      markCustomPreset();
      renderTree();
    });
    dom.btnSelectVisible.addEventListener('click', function () {
      var vis = getFilteredGroups();
      for (var s = 0; s < vis.length; s++) {
        for (var g = 0; g < vis[s].groups.length; g++) {
          var files = vis[s].groups[g].files;
          for (var f = 0; f < files.length; f++) state.selectedPaths.add(files[f].path);
        }
      }
      markCustomPreset();
      renderTree();
    });
    dom.btnDeselectVisible.addEventListener('click', function () {
      var vis = getFilteredGroups();
      for (var s = 0; s < vis.length; s++) {
        for (var g = 0; g < vis[s].groups.length; g++) {
          var files = vis[s].groups[g].files;
          for (var f = 0; f < files.length; f++) state.selectedPaths.delete(files[f].path);
        }
      }
      markCustomPreset();
      renderTree();
    });
    dom.btnExcludeLarge.addEventListener('click', function () {
      var limit = 1024 * 1024;
      var removed = 0;
      for (var idx = 0; idx < state.files.length; idx++) {
        var f = state.files[idx];
        if (f.size > limit && state.selectedPaths.delete(f.path)) {
          removed += 1;
        }
      }
      markCustomPreset();
      renderTree();
      setStatus('Excluded ' + removed + ' file(s) larger than 1 MB.', { ok: true });
    });
    dom.btnExcludeDocs.addEventListener('click', function () {
      var removed = 0;
      for (var idx = 0; idx < state.files.length; idx++) {
        var p = state.files[idx].path;
        if (
          /^(llms.*\.txt|openapi\.json|sitemap.*\.xml|CHANGELOG\.md|\.well-known\/)/i.test(p) ||
          /\/(llms\.txt|openapi\.json|sitemap\.xml|SKILL\.md)$/i.test(p)
        ) {
          if (state.selectedPaths.delete(p)) removed += 1;
        }
      }
      markCustomPreset();
      renderTree();
      setStatus('Excluded ' + removed + ' doc/spec file(s).', { ok: true });
    });
    dom.btnExpandAll.addEventListener('click', function () {
      if (!state.catalog) return;
      for (var s = 0; s < state.catalog.sections.length; s++) {
        var sec = state.catalog.sections[s];
        state.expandedSections.add(sec.id);
        for (var g = 0; g < sec.groups.length; g++) {
          state.expandedGroups.add(sec.groups[g].id);
        }
      }
      renderTree();
    });
    dom.btnCollapseAll.addEventListener('click', function () {
      state.expandedGroups.clear();
      renderTree();
    });

    window.addEventListener('message', function (ev) {
      if (ev.source !== window.parent) return;
      var isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
      if (!isOpaque && ev.origin !== window.location.origin) return;
      if (!ev || !ev.data || typeof ev.data !== 'object') return;
      if (ev.data.type !== 'carnsi:site-exporter-select-version') return;
      var targetId = typeof ev.data.versionId === 'string' ? ev.data.versionId.trim() : '';
      if (!targetId) return;
      if (state.swAvailable && state.versions.some(function (v) { return v.id === targetId; })) {
        dom.versionSelect.value = targetId;
        state.filenameTouched = false;
        loadFilesForVersion(targetId);
      }
    });
  }

  function cacheDom() {
    dom.statFiles = document.getElementById('se-stat-files');
    dom.statBytes = document.getElementById('se-stat-bytes');
    dom.versionSelect = document.getElementById('se-version-select');
    dom.checkUpdateBtn = document.getElementById('se-check-update-btn');
    dom.updateNowBtn = document.getElementById('se-update-now-btn');
    dom.exportZipBtn = document.getElementById('se-export-zip-btn');
    dom.exportRepoBtn = document.getElementById('se-export-repo-btn');
    dom.saveProfileBtn = document.getElementById('se-save-profile-btn');
    dom.loadProfileBtn = document.getElementById('se-load-profile-btn');
    dom.profileFileInput = document.getElementById('se-profile-file-input');
    dom.optDb = document.getElementById('se-opt-db');
    dom.optNpcs = document.getElementById('se-opt-npcs');
    dom.optConfig = document.getElementById('se-opt-config');
    dom.themeList = document.getElementById('se-theme-list');
    dom.filenameInput = document.getElementById('se-filename-input');
    dom.statusBar = document.getElementById('se-status-bar');
    dom.statusText = document.getElementById('se-status-text');
    dom.progressPct = document.getElementById('se-progress-pct');
    dom.progressTrack = document.getElementById('se-progress-track');
    dom.progressFill = document.getElementById('se-progress-fill');
    dom.searchInput = document.getElementById('se-search-input');
    dom.btnSelectAll = document.getElementById('se-btn-select-all');
    dom.btnDeselectAll = document.getElementById('se-btn-deselect-all');
    dom.btnSelectVisible = document.getElementById('se-btn-select-visible');
    dom.btnDeselectVisible = document.getElementById('se-btn-deselect-visible');
    dom.btnExcludeLarge = document.getElementById('se-btn-exclude-large');
    dom.btnExcludeDocs = document.getElementById('se-btn-exclude-docs');
    dom.btnExpandAll = document.getElementById('se-btn-expand-all');
    dom.btnCollapseAll = document.getElementById('se-btn-collapse-all');
    dom.treeRoot = document.getElementById('se-tree-root');
    dom.emptyMsg = document.getElementById('se-empty-msg');
  }

  function init() {
    cacheDom();
    wireEvents();

    var requestedVersion = getQueryVersionId();
    var canUseSw = (
      window.location.protocol !== 'file:' &&
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' || window.location.protocol === 'http:')
    );

    if (!canUseSw) {
      state.swAvailable = false;
      syncUpdateButtonsUI();
      populateVersionSelect();
      loadFilesForVersion('__manifest__');
      return;
    }

    navigator.serviceWorker.addEventListener('message', function (ev) {
      var msg = ev && ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'DOWNLOAD_PROGRESS' && msg.progress) {
        var dl = msg.progress;
        var pct = dl.totalFiles > 0 ? Math.round((dl.completedFiles / dl.totalFiles) * 100) : 0;
        setStatus(
          'Updating (' + dl.completedFiles + '/' + dl.totalFiles + ' files, ' + Engine.formatBytes(dl.bytesDownloaded) + ')…',
          { progress: pct }
        );
      } else if (msg.type === 'DOWNLOAD_COMPLETE' && msg.state) {
        state.updateInfo = msg.state.updateInfo || null;
        if (Array.isArray(msg.state.versions)) state.versions = msg.state.versions;
        syncUpdateButtonsUI();
        setStatus('Site update downloaded.', { progress: 100, ok: true });
      }
    });

    sendSwMessage('GET_STATE')
      .then(function (swState) {
        if (swState && Array.isArray(swState.versions) && swState.versions.length > 0) {
          state.swAvailable = true;
          state.versions = swState.versions;
          state.latestKnown = swState.latestKnown || null;
          state.updateInfo = swState.updateInfo || null;
          syncUpdateButtonsUI();
          var match = requestedVersion && state.versions.some(function (v) { return v.id === requestedVersion; });
          state.selectedVersionId = match
            ? requestedVersion
            : (swState.activeVersion && swState.activeVersion.id) || state.versions[0].id;
          populateVersionSelect();
          return loadFilesForVersion(state.selectedVersionId);
        }
        state.swAvailable = false;
        syncUpdateButtonsUI();
        populateVersionSelect();
        return loadFilesForVersion('__manifest__');
      })
      .catch(function () {
        state.swAvailable = false;
        syncUpdateButtonsUI();
        populateVersionSelect();
        return loadFilesForVersion('__manifest__');
      });
  }

  function getSelectionSummary() {
    var totalFiles = state.catalog ? state.catalog.totalFiles : 0;
    var totalBytes = state.catalog ? state.catalog.totalBytes : 0;
    var selectedCount = 0;
    var selectedBytes = 0;
    var sections = [];
    if (state.catalog) {
      for (var s = 0; s < state.catalog.sections.length; s++) {
        var sec = state.catalog.sections[s];
        var secSelected = 0;
        var secSelectedBytes = 0;
        for (var g = 0; g < sec.groups.length; g++) {
          var grp = sec.groups[g];
          for (var f = 0; f < grp.files.length; f++) {
            var file = grp.files[f];
            if (state.selectedPaths.has(file.path)) {
              secSelected += 1;
              secSelectedBytes += file.size;
              selectedCount += 1;
              selectedBytes += file.size;
            }
          }
        }
        sections.push({
          id: sec.id,
          title: sec.title,
          totalFiles: sec.totalFiles,
          totalBytes: sec.totalBytes,
          selectedCount: secSelected,
          selectedBytes: secSelectedBytes
        });
      }
    }
    return {
      totalFiles: totalFiles,
      totalBytes: totalBytes,
      selectedCount: selectedCount,
      selectedBytes: selectedBytes,
      sections: sections
    };
  }

  function getApiState() {
    var summary = getSelectionSummary();
    return {
      swAvailable: state.swAvailable,
      sourceMode: state.sourceMode,
      selectedVersionId: state.selectedVersionId,
      versionMeta: state.versionMeta ? Object.assign({}, state.versionMeta) : null,
      versions: state.versions.map(function (v) { return Object.assign({}, v); }),
      preset: state.preset,
      includeDbSnapshot: state.includeDbSnapshot,
      includeNpcs: state.includeNpcs,
      injectSiteConfig: state.injectSiteConfig,
      allowedStyles: Array.from(state.allowedStyles),
      filename: (dom.filenameInput && dom.filenameInput.value) || state.filename || '',
      busy: state.busy,
      totalFiles: summary.totalFiles,
      selectedCount: summary.selectedCount,
      selectedBytes: summary.selectedBytes,
      totalBytes: summary.totalBytes,
      sections: summary.sections
    };
  }

  function listCatalog(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var q = typeof o.query === 'string' ? o.query.trim().toLowerCase() : '';
    var sectionFilter = typeof o.sectionId === 'string' ? o.sectionId.trim() : '';
    var appFilter = typeof o.appSlug === 'string' ? o.appSlug.trim().toLowerCase() : '';
    var selectedOnly = Boolean(o.selectedOnly);
    if (!state.catalog) {
      return { totalFiles: 0, totalBytes: 0, sections: [] };
    }
    var outSections = [];
    var totalFiles = 0;
    var totalBytes = 0;
    for (var s = 0; s < state.catalog.sections.length; s++) {
      var sec = state.catalog.sections[s];
      if (sectionFilter && sec.id !== sectionFilter) continue;
      var outGroups = [];
      for (var g = 0; g < sec.groups.length; g++) {
        var grp = sec.groups[g];
        if (appFilter && String(grp.appSlug || '').toLowerCase() !== appFilter) continue;
        var outFiles = [];
        for (var f = 0; f < grp.files.length; f++) {
          var file = grp.files[f];
          var isSelected = state.selectedPaths.has(file.path);
          if (selectedOnly && !isSelected) continue;
          if (q &&
              file.path.toLowerCase().indexOf(q) === -1 &&
              grp.title.toLowerCase().indexOf(q) === -1 &&
              grp.id.toLowerCase().indexOf(q) === -1) {
            continue;
          }
          outFiles.push({ path: file.path, size: file.size, selected: isSelected });
          totalFiles += 1;
          totalBytes += file.size;
        }
        if (outFiles.length > 0) {
          outGroups.push({
            id: grp.id,
            title: grp.title,
            appSlug: grp.appSlug || null,
            files: outFiles
          });
        }
      }
      if (outGroups.length > 0) {
        outSections.push({ id: sec.id, title: sec.title, groups: outGroups });
      }
    }
    return { totalFiles: totalFiles, totalBytes: totalBytes, sections: outSections };
  }

  function setPresetApi(presetId) {
    var allowed = ['full', 'blank', 'minimal-hub', 'custom'];
    var id = String(presetId || '').trim().toLowerCase();
    if (allowed.indexOf(id) === -1) {
      throw new Error('Invalid preset "' + presetId + '". Expected one of: ' + allowed.join(', '));
    }
    state.filenameTouched = false;
    applyPresetChoice(id);
    return getApiState();
  }

  function configureOptionsApi(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var available = new Set(state.files.map(function (f) { return f.path; }));

    if (typeof o.includeDbSnapshot === 'boolean') {
      state.includeDbSnapshot = o.includeDbSnapshot;
    }
    if (typeof o.injectSiteConfig === 'boolean') {
      state.injectSiteConfig = o.injectSiteConfig;
    }
    if (typeof o.includeNpcs === 'boolean') {
      state.includeNpcs = o.includeNpcs;
      if (!Array.isArray(o.selectedPaths)) {
        for (var j = 0; j < state.files.length; j++) {
          var fp = state.files[j].path;
          if (fp.indexOf('apps/system/mascot/') === 0) {
            if (o.includeNpcs) state.selectedPaths.add(fp);
            else state.selectedPaths.delete(fp);
          }
        }
      }
    }
    if (Array.isArray(o.allowedStyles)) {
      var nextStyles = new Set(['classic']);
      for (var si = 0; si < o.allowedStyles.length; si++) {
        var st = String(o.allowedStyles[si] || '').trim().toLowerCase();
        if (Engine.ALL_STYLES.indexOf(st) !== -1) nextStyles.add(st);
      }
      state.allowedStyles = nextStyles;
    }
    if (typeof o.filename === 'string') {
      state.filename = o.filename;
      state.filenameTouched = o.filename.trim().length > 0;
      if (dom.filenameInput) dom.filenameInput.value = o.filename;
    }
    if (Array.isArray(o.selectedPaths)) {
      var nextSelected = new Set();
      for (var pi = 0; pi < o.selectedPaths.length; pi++) {
        var p = String(o.selectedPaths[pi] || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (available.has(p)) nextSelected.add(p);
      }
      state.selectedPaths = nextSelected;
    }
    if (Array.isArray(o.includeApps) && o.includeApps.length > 0) {
      var incSet = new Set(o.includeApps.map(function (s) { return String(s || '').trim().toLowerCase(); }));
      for (var ii = 0; ii < state.files.length; ii++) {
        var ip = state.files[ii].path;
        var ipParts = ip.split('/');
        if (ipParts[0] === 'apps' && ipParts.length >= 3 && incSet.has(ipParts[1].toLowerCase())) {
          state.selectedPaths.add(ip);
        }
      }
    }
    if (Array.isArray(o.excludeApps) && o.excludeApps.length > 0) {
      var excSet = new Set(o.excludeApps.map(function (s) { return String(s || '').trim().toLowerCase(); }));
      for (var ei = 0; ei < state.files.length; ei++) {
        var ep = state.files[ei].path;
        var epParts = ep.split('/');
        if (epParts[0] === 'apps' && epParts.length >= 3 && excSet.has(epParts[1].toLowerCase())) {
          state.selectedPaths.delete(ep);
        }
      }
    }

    markCustomPreset();
    syncOptionsUI();
    renderTree();
    return getApiState();
  }

  function getRepoZipInfo() {
    var ref = Engine.resolveRepoZipRef(state.versionMeta, state.latestKnown);
    return {
      ref: ref,
      url: Engine.buildRepoZipUrl(ref),
      filename: Engine.buildRepoZipFilename(ref)
    };
  }

  function exportProfileApi() {
    var json = Engine.serializeSelectionProfile({
      preset: state.preset,
      includeDbSnapshot: state.includeDbSnapshot,
      includeNpcs: state.includeNpcs,
      injectSiteConfig: state.injectSiteConfig,
      allowedStyles: Array.from(state.allowedStyles),
      filename: (dom.filenameInput && dom.filenameInput.value) || state.filename || '',
      selectedPaths: state.selectedPaths
    });
    return {
      profileJson: json,
      profile: JSON.parse(json)
    };
  }

  function loadProfileApi(profileJson) {
    var profile = Engine.parseSelectionProfile(profileJson);
    var available = new Set(state.files.map(function (f) { return f.path; }));
    var nextSelected = new Set();
    profile.selectedPaths.forEach(function (p) {
      if (available.has(p)) nextSelected.add(p);
    });
    state.selectedPaths = nextSelected;
    state.preset = profile.preset || 'custom';
    state.includeDbSnapshot = profile.includeDbSnapshot;
    state.includeNpcs = profile.includeNpcs;
    state.injectSiteConfig = profile.injectSiteConfig;
    state.allowedStyles = new Set(profile.allowedStyles);
    if (profile.filename) {
      state.filename = profile.filename;
      state.filenameTouched = true;
      if (dom.filenameInput) dom.filenameInput.value = profile.filename;
    }
    syncOptionsUI();
    renderTree();
    setStatus('Loaded export profile (' + nextSelected.size + ' matching files selected).', { ok: true });
    return getApiState();
  }

  function triggerExportZipApi() {
    if (state.busy) {
      var busyErr = new Error('An export or catalog load is already in progress.');
      busyErr.code = 'BUSY';
      throw busyErr;
    }
    if (state.selectedPaths.size === 0) {
      var emptyErr = new Error('Select at least one file to export.');
      emptyErr.code = 'INVALID_PARAMS';
      throw emptyErr;
    }
    var summary = getSelectionSummary();
    var outName = ((dom.filenameInput && dom.filenameInput.value) || '').trim() ||
      Engine.buildExportFilename(state.versionMeta, state.preset, new Date().toISOString());
    if (!/\.zip$/i.test(outName)) outName += '.zip';
    handleExportZip();
    return {
      started: true,
      filename: outName,
      selectedCount: summary.selectedCount,
      selectedBytes: summary.selectedBytes
    };
  }

  function triggerExportRepoZipApi() {
    var info = getRepoZipInfo();
    handleExportRepoZip();
    return {
      started: true,
      ref: info.ref,
      url: info.url,
      filename: info.filename
    };
  }

  window.RCSiteExporterApp = Object.freeze({
    getState: getApiState,
    listCatalog: listCatalog,
    setPreset: setPresetApi,
    configureOptions: configureOptionsApi,
    getRepoZipInfo: getRepoZipInfo,
    exportProfile: exportProfileApi,
    loadProfile: loadProfileApi,
    triggerExportZip: triggerExportZipApi,
    triggerExportRepoZip: triggerExportRepoZipApi
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
