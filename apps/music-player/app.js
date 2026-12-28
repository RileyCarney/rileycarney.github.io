/* ==========================================================================
   apps/music-player/app.js
   Music Player app backed by the shared virtual /data/ store (RCVirtualFiles).
   - Import audio files via file picker or drag-and-drop into /data/music/...
   - Create/delete folders and tracks under /data/ respecting always-locked
     default items and org-admin locks.
   - Full HTML5 audio playback with queue, shuffle, repeat, seek, and volume.
   ========================================================================== */
(function () {
  'use strict';

  const ALL_AUDIO_VIEW = '__ALL__';
  const CHANNEL_NAME = 'carnsi_music_player_v1';

  function getVFS() {
    try {
      if (window.parent && window.parent !== window && window.parent.RCVirtualFiles) {
        return window.parent.RCVirtualFiles;
      }
    } catch (_e) { /* cross-origin */ }
    return window.RCVirtualFiles || null;
  }

  function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const whole = Math.floor(sec);
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function isLocked(meta) {
    return Boolean(meta && (meta.defaultLocked || meta.adminLock));
  }

  function lockTitle(meta) {
    if (!meta) return '';
    if (meta.defaultLocked) return 'Always locked (default system item)';
    if (meta.adminLock) {
      const by = meta.adminLock.lockedBy || 'an admin';
      const org = meta.adminLock.orgName ? ' (' + meta.adminLock.orgName + ')' : '';
      return 'Locked by ' + by + org;
    }
    return '';
  }

  const state = {
    entries: [],
    folders: [],
    audioFiles: [],
    selectedFolder: '/data/music',
    search: '',
    currentTrackPath: null,
    currentObjectUrl: null,
    queue: [],
    shuffle: false,
    repeat: 'off', // 'off' | 'all' | 'one'
    seeking: false,
    statusTimer: null
  };

  const els = {
    pathBadge: document.getElementById('mp-path-badge'),
    searchInput: document.getElementById('mp-search-input'),
    newFolderBtn: document.getElementById('mp-new-folder-btn'),
    sidebarAddFolder: document.getElementById('mp-sidebar-add-folder'),
    importBtn: document.getElementById('mp-import-btn'),
    fileInput: document.getElementById('mp-file-input'),
    folderTree: document.getElementById('mp-folder-tree'),
    adminIndicator: document.getElementById('mp-admin-indicator'),
    folderLockBtn: document.getElementById('mp-folder-lock-btn'),
    folderDeleteBtn: document.getElementById('mp-folder-delete-btn'),
    dropzone: document.getElementById('mp-dropzone'),
    dropBanner: document.getElementById('mp-drop-banner'),
    dropTarget: document.getElementById('mp-drop-target'),
    currentTitle: document.getElementById('mp-current-title'),
    currentMeta: document.getElementById('mp-current-meta'),
    playAllBtn: document.getElementById('mp-play-all-btn'),
    refreshBtn: document.getElementById('mp-refresh-btn'),
    trackList: document.getElementById('mp-track-list'),
    nowTitle: document.getElementById('mp-now-title'),
    nowPath: document.getElementById('mp-now-path'),
    shuffleBtn: document.getElementById('mp-shuffle-btn'),
    prevBtn: document.getElementById('mp-prev-btn'),
    playBtn: document.getElementById('mp-play-btn'),
    nextBtn: document.getElementById('mp-next-btn'),
    repeatBtn: document.getElementById('mp-repeat-btn'),
    timeCurrent: document.getElementById('mp-time-current'),
    timeDuration: document.getElementById('mp-time-duration'),
    seekSlider: document.getElementById('mp-seek-slider'),
    muteBtn: document.getElementById('mp-mute-btn'),
    volumeSlider: document.getElementById('mp-volume-slider'),
    status: document.getElementById('mp-status'),
    audio: document.getElementById('mp-audio')
  };

  function showStatus(msg, isError) {
    if (!els.status) return;
    els.status.textContent = msg;
    els.status.classList.toggle('is-error', Boolean(isError));
    els.status.hidden = false;
    if (state.statusTimer) clearTimeout(state.statusTimer);
    state.statusTimer = setTimeout(function () {
      els.status.hidden = true;
    }, 4500);
  }

  function getDefaultMusicRoot() {
    const vfs = getVFS();
    if (vfs && typeof vfs.getUserMusicRoot === 'function') {
      return vfs.getUserMusicRoot();
    }
    return '/data/music';
  }

  function getImportTargetFolder() {
    if (state.selectedFolder === ALL_AUDIO_VIEW) return getDefaultMusicRoot();
    return state.selectedFolder || getDefaultMusicRoot();
  }

  function getEntryByPath(p) {
    return state.entries.find(function (e) { return e.path === p; }) || null;
  }

  function getVisibleTracks() {
    const q = state.search.trim().toLowerCase();
    return state.audioFiles.filter(function (f) {
      if (state.selectedFolder !== ALL_AUDIO_VIEW && f.parent !== state.selectedFolder) {
        return false;
      }
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
    });
  }

  function getAdminStatus() {
    const vfs = getVFS();
    if (!vfs || typeof vfs.getAdminStatus !== 'function') {
      return { isOrgAdmin: false, username: null, orgId: null, orgName: null };
    }
    return vfs.getAdminStatus();
  }

  async function refreshLibrary() {
    const vfs = getVFS();
    if (!vfs) {
      showStatus('Virtual /data/ storage module is unavailable.', true);
      return;
    }
    try {
      const all = await vfs.listAll();
      state.entries = all;
      state.folders = all.filter(function (e) { return e.type === 'dir'; });
      state.audioFiles = all.filter(function (e) {
        return e.type === 'file' && vfs.isAudioFile(e.name, e.mimeType);
      });
      if (state.selectedFolder !== ALL_AUDIO_VIEW && !getEntryByPath(state.selectedFolder)) {
        state.selectedFolder = getDefaultMusicRoot();
      }
      render();
    } catch (err) {
      showStatus('Failed to load /data/: ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  function renderAdminFooter() {
    const admin = getAdminStatus();
    if (els.adminIndicator) {
      if (admin.isOrgAdmin) {
        els.adminIndicator.textContent = 'Org Admin: ' + admin.username + (admin.orgName ? ' (' + admin.orgName + ')' : '');
        els.adminIndicator.hidden = false;
      } else {
        els.adminIndicator.hidden = true;
      }
    }

    const folderMeta = state.selectedFolder === ALL_AUDIO_VIEW ? null : getEntryByPath(state.selectedFolder);
    if (els.folderDeleteBtn) {
      els.folderDeleteBtn.disabled = !folderMeta || isLocked(folderMeta);
      els.folderDeleteBtn.title = folderMeta && isLocked(folderMeta)
        ? lockTitle(folderMeta)
        : 'Delete selected folder';
    }
    if (els.folderLockBtn) {
      if (admin.isOrgAdmin && folderMeta && !folderMeta.defaultLocked) {
        els.folderLockBtn.hidden = false;
        els.folderLockBtn.textContent = folderMeta.adminLock ? 'Unlock Folder' : 'Lock Folder';
      } else {
        els.folderLockBtn.hidden = true;
      }
    }
  }

  function renderFolders() {
    if (!els.folderTree) return;
    els.folderTree.textContent = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'mp-folder-row' + (state.selectedFolder === ALL_AUDIO_VIEW ? ' is-active' : '');
    const allName = document.createElement('span');
    allName.className = 'mp-folder-name';
    allName.textContent = 'All Audio (/data)';
    const allCount = document.createElement('span');
    allCount.className = 'mono';
    allCount.textContent = String(state.audioFiles.length);
    allBtn.appendChild(allName);
    allBtn.appendChild(allCount);
    allBtn.addEventListener('click', function () {
      state.selectedFolder = ALL_AUDIO_VIEW;
      render();
    });
    els.folderTree.appendChild(allBtn);

    state.folders.forEach(function (dir) {
      const depth = Math.max(0, dir.path.split('/').filter(Boolean).length - 1);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'mp-folder-row' + (state.selectedFolder === dir.path ? ' is-active' : '');
      row.style.paddingLeft = (8 + depth * 12) + 'px';
      row.title = dir.path + (isLocked(dir) ? ' — ' + lockTitle(dir) : '');

      const nameSpan = document.createElement('span');
      nameSpan.className = 'mp-folder-name';
      nameSpan.textContent = (dir.path === '/data' ? '/data' : dir.name) +
        (dir.defaultLocked ? ' [Locked]' : (dir.adminLock ? ' [Org Lock]' : ''));

      const countSpan = document.createElement('span');
      countSpan.className = 'mono';
      const count = state.audioFiles.filter(function (f) { return f.parent === dir.path; }).length;
      countSpan.textContent = String(count);

      row.appendChild(nameSpan);
      row.appendChild(countSpan);
      row.addEventListener('click', function () {
        state.selectedFolder = dir.path;
        render();
      });
      els.folderTree.appendChild(row);
    });
  }

  function renderTracks() {
    if (!els.trackList) return;
    els.trackList.textContent = '';

    const tracks = getVisibleTracks();
    const targetFolder = getImportTargetFolder();
    if (els.pathBadge) els.pathBadge.textContent = targetFolder;
    if (els.dropTarget) els.dropTarget.textContent = targetFolder;
    if (els.currentTitle) {
      els.currentTitle.textContent = state.selectedFolder === ALL_AUDIO_VIEW ? 'All Audio in /data' : state.selectedFolder;
    }
    if (els.currentMeta) {
      els.currentMeta.textContent = tracks.length + ' track' + (tracks.length === 1 ? '' : 's');
    }
    if (els.playAllBtn) {
      els.playAllBtn.disabled = tracks.length === 0;
    }

    if (tracks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mp-empty';
      const p = document.createElement('p');
      p.textContent = state.search
        ? ('No audio files match "' + state.search + '".')
        : ('No audio files in ' + (state.selectedFolder === ALL_AUDIO_VIEW ? '/data/' : state.selectedFolder) + ' yet.');
      const hint = document.createElement('p');
      hint.textContent = 'Import MP3, WAV, OGG, M4A, FLAC, AAC, or Opus files — or drag & drop them here.';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mp-btn mp-btn-primary';
      btn.textContent = 'Import Audio Files';
      btn.addEventListener('click', function () {
        if (els.fileInput) els.fileInput.click();
      });
      empty.appendChild(p);
      empty.appendChild(hint);
      empty.appendChild(btn);
      els.trackList.appendChild(empty);
      return;
    }

    const admin = getAdminStatus();
    const frag = document.createDocumentFragment();

    tracks.forEach(function (track) {
      const row = document.createElement('div');
      row.className = 'mp-track-row' + (state.currentTrackPath === track.path ? ' is-playing' : '');
      row.setAttribute('role', 'listitem');

      const main = document.createElement('div');
      main.className = 'mp-track-main';

      const title = document.createElement('div');
      title.className = 'mp-track-title';
      title.textContent = track.name;
      title.title = track.path;

      const sub = document.createElement('div');
      sub.className = 'mp-track-sub mono';
      const loc = document.createElement('span');
      loc.textContent = track.parent;
      const sz = document.createElement('span');
      sz.textContent = formatBytes(track.size);
      sub.appendChild(loc);
      sub.appendChild(sz);

      if (track.defaultLocked) {
        const b = document.createElement('span');
        b.className = 'mp-badge mp-badge-default';
        b.textContent = 'Always Locked';
        b.title = lockTitle(track);
        sub.appendChild(b);
      } else if (track.adminLock) {
        const b = document.createElement('span');
        b.className = 'mp-badge mp-badge-admin';
        b.textContent = 'Org Locked';
        b.title = lockTitle(track);
        sub.appendChild(b);
      }

      main.appendChild(title);
      main.appendChild(sub);

      const actions = document.createElement('div');
      actions.className = 'mp-track-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'mp-btn mp-btn-sm';
      const isCurrentPlaying = state.currentTrackPath === track.path && !els.audio.paused;
      playBtn.textContent = isCurrentPlaying ? 'Pause' : 'Play';
      playBtn.addEventListener('click', function () {
        if (state.currentTrackPath === track.path) {
          togglePlayPause();
        } else {
          state.queue = tracks.map(function (t) { return t.path; });
          playTrack(track.path);
        }
      });
      actions.appendChild(playBtn);

      if (!isLocked(track) && state.folders.length > 1) {
        const moveSel = document.createElement('select');
        moveSel.className = 'mp-input mp-move-select';
        moveSel.setAttribute('aria-label', 'Move ' + track.name + ' to folder');
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Move...';
        moveSel.appendChild(placeholder);
        state.folders.forEach(function (dir) {
          if (dir.path === track.parent) return;
          const opt = document.createElement('option');
          opt.value = dir.path;
          opt.textContent = dir.path;
          moveSel.appendChild(opt);
        });
        moveSel.addEventListener('change', async function () {
          const destDir = moveSel.value;
          moveSel.value = '';
          if (!destDir) return;
          const destPath = destDir + '/' + track.name;
          try {
            await getVFS().moveEntry(track.path, destPath);
            if (state.currentTrackPath === track.path) {
              state.currentTrackPath = destPath;
              if (els.nowPath) els.nowPath.textContent = destDir;
            }
            showStatus('Moved ' + track.name + ' to ' + destDir, false);
            await refreshLibrary();
          } catch (err) {
            showStatus(err && err.message ? err.message : String(err), true);
          }
        });
        actions.appendChild(moveSel);
      }

      if (admin.isOrgAdmin && !track.defaultLocked) {
        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'mp-btn mp-btn-sm';
        lockBtn.textContent = track.adminLock ? 'Unlock' : 'Lock';
        lockBtn.addEventListener('click', async function () {
          try {
            await getVFS().setAdminLock(track.path, !track.adminLock);
            showStatus((track.adminLock ? 'Unlocked ' : 'Locked ') + track.name, false);
            await refreshLibrary();
          } catch (err) {
            showStatus(err && err.message ? err.message : String(err), true);
          }
        });
        actions.appendChild(lockBtn);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mp-btn mp-btn-sm mp-btn-danger';
      delBtn.textContent = 'Delete';
      if (isLocked(track)) {
        delBtn.disabled = true;
        delBtn.title = lockTitle(track);
      }
      delBtn.addEventListener('click', async function () {
        if (!await window.RCDialog.confirm('Delete "' + track.name + '" from ' + track.parent + '?', { title: 'Delete Track', okText: 'Delete', danger: true })) return;
        try {
          await getVFS().deleteEntry(track.path);
          if (state.currentTrackPath === track.path) {
            stopPlayback();
          }
          showStatus('Deleted ' + track.name, false);
          await refreshLibrary();
        } catch (err) {
          showStatus(err && err.message ? err.message : String(err), true);
        }
      });
      actions.appendChild(delBtn);

      row.appendChild(main);
      row.appendChild(actions);
      frag.appendChild(row);
    });

    els.trackList.appendChild(frag);
  }

  function renderTransport() {
    if (els.playBtn) {
      const playing = Boolean(state.currentTrackPath && !els.audio.paused);
      els.playBtn.innerHTML = playing ? '&#10074;&#10074;' : '&#9654;';
      els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
    if (els.shuffleBtn) {
      els.shuffleBtn.classList.toggle('is-active', state.shuffle);
      els.shuffleBtn.setAttribute('aria-pressed', String(state.shuffle));
    }
    if (els.repeatBtn) {
      els.repeatBtn.classList.toggle('is-active', state.repeat !== 'off');
      els.repeatBtn.textContent = state.repeat === 'one' ? 'RPT1' : 'RPT';
      els.repeatBtn.title = 'Repeat mode: ' + state.repeat;
      els.repeatBtn.setAttribute('aria-pressed', String(state.repeat !== 'off'));
    }
    if (els.muteBtn) {
      els.muteBtn.classList.toggle('is-active', els.audio.muted);
      els.muteBtn.setAttribute('aria-pressed', String(els.audio.muted));
    }
  }

  function render() {
    renderFolders();
    renderAdminFooter();
    renderTracks();
    renderTransport();
  }

  function revokeCurrentUrl() {
    if (state.currentObjectUrl) {
      try { URL.revokeObjectURL(state.currentObjectUrl); } catch (_e) { /* ignore */ }
      state.currentObjectUrl = null;
    }
  }

  function stopPlayback() {
    els.audio.pause();
    els.audio.removeAttribute('src');
    els.audio.load();
    revokeCurrentUrl();
    state.currentTrackPath = null;
    if (els.nowTitle) els.nowTitle.textContent = 'No track selected';
    if (els.nowPath) els.nowPath.textContent = getImportTargetFolder();
    if (els.timeCurrent) els.timeCurrent.textContent = '0:00';
    if (els.timeDuration) els.timeDuration.textContent = '0:00';
    if (els.seekSlider) els.seekSlider.value = '0';
    renderTransport();
  }

  async function playTrack(trackPath) {
    const vfs = getVFS();
    if (!vfs) return;
    try {
      const file = await vfs.readFile(trackPath);
      revokeCurrentUrl();
      const blob = new Blob([file.bytes], { type: file.mimeType || 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      state.currentObjectUrl = url;
      state.currentTrackPath = file.path;
      els.audio.src = url;
      if (els.nowTitle) els.nowTitle.textContent = file.name;
      if (els.nowPath) els.nowPath.textContent = file.parent;
      await els.audio.play();
      render();
    } catch (err) {
      showStatus('Could not play ' + trackPath + ': ' + (err && err.message ? err.message : String(err)), true);
    }
  }

  function togglePlayPause() {
    if (!state.currentTrackPath) {
      const visible = getVisibleTracks();
      if (visible.length === 0) {
        showStatus('Import an audio file first.', true);
        return;
      }
      state.queue = visible.map(function (t) { return t.path; });
      playTrack(visible[0].path);
      return;
    }
    if (els.audio.paused) {
      els.audio.play().catch(function (err) {
        showStatus('Playback failed: ' + (err && err.message ? err.message : String(err)), true);
      });
    } else {
      els.audio.pause();
    }
  }

  function stepTrack(direction) {
    const pool = state.queue.length > 0
      ? state.queue.filter(function (p) { return state.audioFiles.some(function (f) { return f.path === p; }); })
      : getVisibleTracks().map(function (t) { return t.path; });
    if (pool.length === 0) return;

    if (state.shuffle && pool.length > 1) {
      const candidates = pool.filter(function (p) { return p !== state.currentTrackPath; });
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      playTrack(pick);
      return;
    }

    const idx = pool.indexOf(state.currentTrackPath);
    let nextIdx = idx + direction;
    if (nextIdx >= pool.length) {
      if (state.repeat === 'all' || direction < 0) nextIdx = 0;
      else return;
    }
    if (nextIdx < 0) nextIdx = pool.length - 1;
    playTrack(pool[nextIdx]);
  }

  async function importFiles(fileList) {
    const vfs = getVFS();
    if (!vfs) return;
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const targetDir = getImportTargetFolder();
    let imported = 0;
    let lastErr = '';
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const mime = vfs.guessMimeType(f.name, f.type);
      if (!vfs.isAudioFile(f.name, mime)) {
        lastErr = 'Skipped non-audio file "' + f.name + '".';
        continue;
      }
      const destPath = targetDir + '/' + f.name;
      try {
        const buf = await f.arrayBuffer();
        await vfs.putFile(destPath, new Uint8Array(buf), mime);
        imported++;
      } catch (err) {
        lastErr = err && err.message ? err.message : String(err);
      }
    }

    if (imported > 0) {
      showStatus(
        'Imported ' + imported + ' audio file' + (imported === 1 ? '' : 's') + ' into ' + targetDir +
        (lastErr ? (' (' + lastErr + ')') : ''),
        false
      );
    } else if (lastErr) {
      showStatus(lastErr, true);
    }
    await refreshLibrary();
  }

  async function createNewFolder(parentOverride) {
    const vfs = getVFS();
    if (!vfs) return null;
    const rawName = (await window.RCDialog.prompt('New folder name:', '', { title: 'New Folder', okText: 'Create' }) || '').trim();
    if (!rawName) return null;
    const parentDir = parentOverride || getImportTargetFolder();
    const targetPath = parentDir + '/' + rawName;
    try {
      const created = await vfs.createFolder(targetPath);
      state.selectedFolder = created.path;
      showStatus('Created folder ' + created.path, false);
      await refreshLibrary();
      return created;
    } catch (err) {
      showStatus(err && err.message ? err.message : String(err), true);
      return null;
    }
  }

  function bindEvents() {
    if (els.searchInput) {
      els.searchInput.addEventListener('input', function () {
        state.search = els.searchInput.value || '';
        renderTracks();
      });
    }
    if (els.newFolderBtn) {
      els.newFolderBtn.addEventListener('click', function () { createNewFolder(); });
    }
    if (els.sidebarAddFolder) {
      els.sidebarAddFolder.addEventListener('click', function () { createNewFolder(); });
    }
    if (els.importBtn && els.fileInput) {
      els.importBtn.addEventListener('click', function () { els.fileInput.click(); });
      els.fileInput.addEventListener('change', function () {
        importFiles(els.fileInput.files);
        els.fileInput.value = '';
      });
    }
    if (els.refreshBtn) {
      els.refreshBtn.addEventListener('click', refreshLibrary);
    }
    if (els.playAllBtn) {
      els.playAllBtn.addEventListener('click', function () {
        const tracks = getVisibleTracks();
        if (tracks.length === 0) return;
        state.queue = tracks.map(function (t) { return t.path; });
        playTrack(tracks[0].path);
      });
    }
    if (els.folderLockBtn) {
      els.folderLockBtn.addEventListener('click', async function () {
        const meta = getEntryByPath(state.selectedFolder);
        if (!meta) return;
        try {
          await getVFS().setAdminLock(meta.path, !meta.adminLock);
          showStatus((meta.adminLock ? 'Unlocked ' : 'Locked ') + meta.path, false);
          await refreshLibrary();
        } catch (err) {
          showStatus(err && err.message ? err.message : String(err), true);
        }
      });
    }
    if (els.folderDeleteBtn) {
      els.folderDeleteBtn.addEventListener('click', async function () {
        const meta = getEntryByPath(state.selectedFolder);
        if (!meta) return;
        if (!await window.RCDialog.confirm('Delete folder "' + meta.path + '" and all unlocked files inside?', { title: 'Delete Folder', okText: 'Delete', danger: true })) return;
        try {
          await getVFS().deleteEntry(meta.path);
          if (state.currentTrackPath && state.currentTrackPath.startsWith(meta.path + '/')) {
            stopPlayback();
          }
          state.selectedFolder = getDefaultMusicRoot();
          showStatus('Deleted folder ' + meta.path, false);
          await refreshLibrary();
        } catch (err) {
          showStatus(err && err.message ? err.message : String(err), true);
        }
      });
    }

    if (els.dropzone) {
      let dragDepth = 0;
      els.dropzone.addEventListener('dragenter', function (e) {
        e.preventDefault();
        dragDepth++;
        els.dropzone.classList.add('is-dragover');
        if (els.dropBanner) els.dropBanner.hidden = false;
      });
      els.dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
      });
      els.dropzone.addEventListener('dragleave', function () {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          els.dropzone.classList.remove('is-dragover');
          if (els.dropBanner) els.dropBanner.hidden = true;
        }
      });
      els.dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dragDepth = 0;
        els.dropzone.classList.remove('is-dragover');
        if (els.dropBanner) els.dropBanner.hidden = true;
        if (e.dataTransfer && e.dataTransfer.files) {
          importFiles(e.dataTransfer.files);
        }
      });
    }

    if (els.playBtn) els.playBtn.addEventListener('click', togglePlayPause);
    if (els.prevBtn) els.prevBtn.addEventListener('click', function () { stepTrack(-1); });
    if (els.nextBtn) els.nextBtn.addEventListener('click', function () { stepTrack(1); });
    if (els.shuffleBtn) {
      els.shuffleBtn.addEventListener('click', function () {
        state.shuffle = !state.shuffle;
        renderTransport();
      });
    }
    if (els.repeatBtn) {
      els.repeatBtn.addEventListener('click', function () {
        state.repeat = state.repeat === 'off' ? 'all' : (state.repeat === 'all' ? 'one' : 'off');
        renderTransport();
      });
    }
    if (els.muteBtn) {
      els.muteBtn.addEventListener('click', function () {
        els.audio.muted = !els.audio.muted;
        renderTransport();
      });
    }
    if (els.volumeSlider) {
      els.audio.volume = Number(els.volumeSlider.value);
      els.volumeSlider.addEventListener('input', function () {
        els.audio.volume = Number(els.volumeSlider.value);
        if (els.audio.volume > 0 && els.audio.muted) els.audio.muted = false;
        renderTransport();
      });
    }
    if (els.seekSlider) {
      els.seekSlider.addEventListener('pointerdown', function () { state.seeking = true; });
      els.seekSlider.addEventListener('pointerup', function () { state.seeking = false; });
      els.seekSlider.addEventListener('input', function () {
        if (Number.isFinite(els.audio.duration) && els.audio.duration > 0) {
          els.audio.currentTime = (Number(els.seekSlider.value) / 1000) * els.audio.duration;
        }
      });
    }

    els.audio.addEventListener('play', render);
    els.audio.addEventListener('pause', render);
    els.audio.addEventListener('loadedmetadata', function () {
      if (els.timeDuration) els.timeDuration.textContent = formatTime(els.audio.duration);
    });
    els.audio.addEventListener('timeupdate', function () {
      if (els.timeCurrent) els.timeCurrent.textContent = formatTime(els.audio.currentTime);
      if (!state.seeking && els.seekSlider && Number.isFinite(els.audio.duration) && els.audio.duration > 0) {
        els.seekSlider.value = String(Math.round((els.audio.currentTime / els.audio.duration) * 1000));
      }
    });
    els.audio.addEventListener('ended', function () {
      if (state.repeat === 'one' && state.currentTrackPath) {
        els.audio.currentTime = 0;
        els.audio.play().catch(function () {});
        return;
      }
      stepTrack(1);
    });

    document.addEventListener('keydown', function (e) {
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      }
    });

    window.addEventListener('pagehide', revokeCurrentUrl);
    window.addEventListener('carnsi:auth-changed', function () {
      state.selectedFolder = getDefaultMusicRoot();
      refreshLibrary();
    });
    window.addEventListener('carnsi:iam-changed', refreshLibrary);
  }

  function consumePendingTrackFromParent() {
    try {
      const win = (window.parent && window.parent !== window) ? window.parent : window;
      const pending = win.__rcMusicPlayerPendingTrack;
      if (pending) {
        win.__rcMusicPlayerPendingTrack = null;
        playTrack(pending);
      }
    } catch (_e) { /* ignore */ }
  }

  function bindCrossWindowSync() {
    const vfs = getVFS();
    if (vfs && typeof vfs.subscribe === 'function') {
      vfs.subscribe(function () { refreshLibrary(); });
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(CHANNEL_NAME);
        ch.addEventListener('message', function (ev) {
          const msg = ev && ev.data;
          if (msg && msg.type === 'play-track' && typeof msg.path === 'string') {
            playTrack(msg.path);
          }
        });
      } catch (_e) { /* ignore */ }
    }
  }

  window.RCMusicPlayer = {
    getLibrarySummary: function () {
      return {
        selectedFolder: state.selectedFolder,
        folderCount: state.folders.length,
        trackCount: state.audioFiles.length,
        folders: state.folders.map(function (d) {
          return { path: d.path, defaultLocked: d.defaultLocked, adminLocked: Boolean(d.adminLock) };
        }),
        tracks: state.audioFiles.map(function (t) {
          return { path: t.path, name: t.name, size: t.size, defaultLocked: t.defaultLocked, adminLocked: Boolean(t.adminLock) };
        })
      };
    },
    getNowPlaying: function () {
      return {
        path: state.currentTrackPath,
        paused: Boolean(els.audio.paused),
        currentTime: Number(els.audio.currentTime || 0),
        duration: Number.isFinite(els.audio.duration) ? els.audio.duration : 0
      };
    },
    createFolder: async function (folderPath) {
      const vfs = getVFS();
      if (!vfs) throw new Error('Virtual /data/ storage unavailable.');
      const res = await vfs.createFolder(folderPath);
      await refreshLibrary();
      return res;
    }
  };

  bindEvents();
  bindCrossWindowSync();
  state.selectedFolder = getDefaultMusicRoot();
  refreshLibrary().then(consumePendingTrackFromParent);
})();
