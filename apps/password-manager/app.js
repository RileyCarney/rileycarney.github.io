(function () {
  'use strict';

  const MASK = '••••••••••••';
  const engine = new window.RCPasswordEngine();
  window.__rcPasswordEngine = engine;

  const state = {
    selectedGroupId: 'all',
    searchQuery: '',
    editingEntryId: null,
    revealedIds: new Set(),
    busy: false
  };

  const els = {
    statusBadge: document.getElementById('vault-status-badge'),
    btnExportBackup: document.getElementById('btn-export-backup'),
    btnImportBackup: document.getElementById('btn-import-backup'),
    inputImportBackup: document.getElementById('input-import-backup'),
    btnNewEntry: document.getElementById('btn-new-entry'),
    btnLockVault: document.getElementById('btn-lock-vault'),
    alertBanner: document.getElementById('alert-banner'),
    alertText: document.getElementById('alert-banner-text'),
    alertClose: document.getElementById('alert-banner-close'),

    vaultGate: document.getElementById('vault-gate'),
    gateTitle: document.getElementById('gate-title'),
    createForm: document.getElementById('vault-create-form'),
    createPass: document.getElementById('create-passphrase'),
    createConfirm: document.getElementById('create-passphrase-confirm'),
    btnCreateSubmit: document.getElementById('btn-create-submit'),
    unlockForm: document.getElementById('vault-unlock-form'),
    unlockPass: document.getElementById('unlock-passphrase'),
    btnUnlockSubmit: document.getElementById('btn-unlock-submit'),
    btnResetVault: document.getElementById('btn-reset-vault'),

    vaultApp: document.getElementById('vault-app'),
    groupList: document.getElementById('group-list'),
    newGroupForm: document.getElementById('new-group-form'),
    newGroupInput: document.getElementById('new-group-input'),
    searchInput: document.getElementById('search-input'),

    entryFormCard: document.getElementById('entry-form-card'),
    entryFormTitle: document.getElementById('entry-form-title'),
    entryForm: document.getElementById('entry-form'),
    entryTitle: document.getElementById('entry-title'),
    entryGroup: document.getElementById('entry-group'),
    entryUsername: document.getElementById('entry-username'),
    entryUrl: document.getElementById('entry-url'),
    entryPassword: document.getElementById('entry-password'),
    entryNotes: document.getElementById('entry-notes'),
    btnToggleFormPw: document.getElementById('btn-toggle-form-pw'),
    btnGeneratePw: document.getElementById('btn-generate-pw'),
    btnCancelEntry: document.getElementById('btn-cancel-entry'),
    btnResetForm: document.getElementById('btn-reset-form'),

    listHeading: document.getElementById('list-heading'),
    entryCountBadge: document.getElementById('entry-count-badge'),
    entryList: document.getElementById('entry-list'),
    emptyState: document.getElementById('empty-state')
  };

  function showAlert(message, isError) {
    els.alertText.textContent = String(message || '');
    els.alertBanner.classList.toggle('is-error', Boolean(isError));
    els.alertBanner.classList.remove('hidden');
  }

  function clearAlert() {
    els.alertText.textContent = '';
    els.alertBanner.classList.remove('is-error');
    els.alertBanner.classList.add('hidden');
  }

  function setBusy(flag) {
    state.busy = Boolean(flag);
    els.btnCreateSubmit.disabled = state.busy;
    els.btnUnlockSubmit.disabled = state.busy;
    els.btnResetVault.disabled = state.busy;
  }

  function clearSensitiveInputs() {
    els.createPass.value = '';
    els.createConfirm.value = '';
    els.unlockPass.value = '';
    els.entryTitle.value = '';
    els.entryUsername.value = '';
    els.entryUrl.value = '';
    els.entryPassword.value = '';
    els.entryPassword.type = 'password';
    els.btnToggleFormPw.textContent = 'Show';
    els.entryNotes.value = '';
    state.editingEntryId = null;
    state.revealedIds.clear();
  }

  let clipboardClearTimer = null;

  function copyText(text, btn) {
    const orig = btn.textContent;
    const markCopied = function () {
      btn.textContent = 'Copied';
      setTimeout(function () { btn.textContent = orig; }, 1400);
      if (clipboardClearTimer) clearTimeout(clipboardClearTimer);
      clipboardClearTimer = setTimeout(function () {
        clipboardClearTimer = null;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText('').catch(function () {});
        }
      }, 30000);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(markCopied).catch(function () {
        showAlert('Clipboard access was denied by the browser.', true);
      });
      return;
    }
    showAlert('Clipboard API unavailable in this browser context.', true);
  }

  function openEntryForm(entry) {
    renderGroupSelect();
    if (entry) {
      state.editingEntryId = entry.id;
      els.entryFormTitle.textContent = 'Edit Password';
      els.entryTitle.value = entry.title;
      els.entryUsername.value = entry.username;
      els.entryUrl.value = entry.url;
      els.entryPassword.value = entry.password;
      els.entryNotes.value = entry.notes;
      els.entryGroup.value = entry.groupId || 'ungrouped';
    } else {
      state.editingEntryId = null;
      els.entryFormTitle.textContent = 'New Password';
      els.entryForm.reset();
      els.entryGroup.value = (state.selectedGroupId !== 'all' && state.selectedGroupId !== 'ungrouped')
        ? state.selectedGroupId
        : 'ungrouped';
    }
    els.entryPassword.type = 'password';
    els.btnToggleFormPw.textContent = 'Show';
    els.entryFormCard.classList.remove('hidden');
    els.entryTitle.focus();
  }

  function closeEntryForm() {
    els.entryFormCard.classList.add('hidden');
    els.entryForm.reset();
    els.entryPassword.type = 'password';
    els.btnToggleFormPw.textContent = 'Show';
    state.editingEntryId = null;
  }

  function renderGroupSelect() {
    const prev = els.entryGroup.value;
    els.entryGroup.textContent = '';

    const noneOpt = document.createElement('option');
    noneOpt.value = 'ungrouped';
    noneOpt.textContent = 'Ungrouped';
    els.entryGroup.appendChild(noneOpt);

    const groups = engine.listGroups();
    groups.forEach(function (g) {
      const opt = document.createElement('option');
      opt.value = g.id;
      opt.textContent = g.name;
      els.entryGroup.appendChild(opt);
    });

    if (prev && Array.from(els.entryGroup.options).some(function (o) { return o.value === prev; })) {
      els.entryGroup.value = prev;
    }
  }

  function renderGroups(groups, allEntries) {
    els.groupList.textContent = '';

    const counts = Object.create(null);
    let ungroupedCount = 0;
    allEntries.forEach(function (e) {
      if (e.groupId) counts[e.groupId] = (counts[e.groupId] || 0) + 1;
      else ungroupedCount++;
    });

    if (state.selectedGroupId !== 'all' && state.selectedGroupId !== 'ungrouped') {
      if (!groups.some(function (g) { return g.id === state.selectedGroupId; })) {
        state.selectedGroupId = 'all';
      }
    }

    function appendStaticGroup(id, label, count) {
      const li = document.createElement('li');
      li.className = 'group-item';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'group-select-btn' + (state.selectedGroupId === id ? ' active' : '');
      btn.addEventListener('click', function () {
        state.selectedGroupId = id;
        renderWorkspace();
      });
      const nameSpan = document.createElement('span');
      nameSpan.className = 'group-name';
      nameSpan.textContent = label;
      const countSpan = document.createElement('span');
      countSpan.className = 'badge';
      countSpan.textContent = String(count);
      btn.appendChild(nameSpan);
      btn.appendChild(countSpan);
      li.appendChild(btn);
      els.groupList.appendChild(li);
    }

    appendStaticGroup('all', 'All Passwords', allEntries.length);
    appendStaticGroup('ungrouped', 'Ungrouped', ungroupedCount);

    groups.forEach(function (g) {
      const li = document.createElement('li');
      li.className = 'group-item';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'group-select-btn' + (state.selectedGroupId === g.id ? ' active' : '');
      btn.addEventListener('click', function () {
        state.selectedGroupId = g.id;
        renderWorkspace();
      });
      const nameSpan = document.createElement('span');
      nameSpan.className = 'group-name';
      nameSpan.textContent = g.name;
      const countSpan = document.createElement('span');
      countSpan.className = 'badge';
      countSpan.textContent = String(counts[g.id] || 0);
      btn.appendChild(nameSpan);
      btn.appendChild(countSpan);

      const actions = document.createElement('div');
      actions.className = 'group-actions';

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'group-mini-btn';
      renameBtn.textContent = 'Rename';
      renameBtn.setAttribute('aria-label', 'Rename group ' + g.name);
      renameBtn.addEventListener('click', async function () {
        const nextName = await window.RCDialog.prompt('Rename group:', g.name, { title: 'Rename Group', okText: 'Rename' });
        if (nextName === null) return;
        try {
          engine.renameGroup(g.id, nextName);
          clearAlert();
          renderWorkspace();
        } catch (err) {
          showAlert(err.message, true);
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'group-mini-btn';
      delBtn.textContent = '×';
      delBtn.setAttribute('aria-label', 'Delete group ' + g.name);
      delBtn.addEventListener('click', async function () {
        if (!await window.RCDialog.confirm('Delete group "' + g.name + '"? Passwords inside will move to Ungrouped.', { title: 'Delete Group', okText: 'Delete', danger: true })) return;
        try {
          engine.deleteGroup(g.id);
          if (state.selectedGroupId === g.id) state.selectedGroupId = 'all';
          clearAlert();
          renderWorkspace();
        } catch (err) {
          showAlert(err.message, true);
        }
      });

      actions.appendChild(renameBtn);
      actions.appendChild(delBtn);
      li.appendChild(btn);
      li.appendChild(actions);
      els.groupList.appendChild(li);
    });
  }

  function renderEntries(groups) {
    const groupMap = Object.create(null);
    groups.forEach(function (g) { groupMap[g.id] = g.name; });

    let heading = 'All Passwords';
    if (state.selectedGroupId === 'ungrouped') heading = 'Ungrouped';
    else if (groupMap[state.selectedGroupId]) heading = groupMap[state.selectedGroupId];
    els.listHeading.textContent = heading;

    const entries = engine.listEntries({
      groupId: state.selectedGroupId,
      query: state.searchQuery
    });
    els.entryCountBadge.textContent = String(entries.length);
    els.entryList.textContent = '';

    if (entries.length === 0) {
      els.emptyState.classList.remove('hidden');
      return;
    }
    els.emptyState.classList.add('hidden');

    entries.forEach(function (entry) {
      const card = document.createElement('article');
      card.className = 'entry-card';

      const header = document.createElement('div');
      header.className = 'entry-header';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'entry-title-wrap';
      const titleEl = document.createElement('span');
      titleEl.className = 'entry-title';
      titleEl.textContent = entry.title;
      titleWrap.appendChild(titleEl);

      if (entry.groupId && groupMap[entry.groupId]) {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = groupMap[entry.groupId];
        titleWrap.appendChild(badge);
      }

      const actions = document.createElement('div');
      actions.className = 'inline-actions';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-sm';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', function () { openEntryForm(entry); });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-sm btn-danger';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', async function () {
        if (!await window.RCDialog.confirm('Delete password "' + entry.title + '"?', { title: 'Delete Password', okText: 'Delete', danger: true })) return;
        try {
          engine.deleteEntry(entry.id);
          state.revealedIds.delete(entry.id);
          if (state.editingEntryId === entry.id) closeEntryForm();
          clearAlert();
          renderWorkspace();
        } catch (err) {
          showAlert(err.message, true);
        }
      });

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);
      header.appendChild(titleWrap);
      header.appendChild(actions);
      card.appendChild(header);

      const meta = document.createElement('div');
      meta.className = 'entry-meta';

      if (entry.username) {
        const lbl = document.createElement('span');
        lbl.className = 'entry-meta-label';
        lbl.textContent = 'Username';
        const valRow = document.createElement('div');
        valRow.className = 'entry-value-row';
        const val = document.createElement('span');
        val.className = 'mono';
        val.textContent = entry.username;
        const cp = document.createElement('button');
        cp.type = 'button';
        cp.className = 'btn btn-sm';
        cp.textContent = 'Copy';
        cp.addEventListener('click', function () { copyText(entry.username, cp); });
        valRow.appendChild(val);
        valRow.appendChild(cp);
        meta.appendChild(lbl);
        meta.appendChild(valRow);
      }

      const pwLbl = document.createElement('span');
      pwLbl.className = 'entry-meta-label';
      pwLbl.textContent = 'Password';
      const pwRow = document.createElement('div');
      pwRow.className = 'entry-value-row';
      const pwVal = document.createElement('span');
      pwVal.className = 'mono';
      const isRevealed = state.revealedIds.has(entry.id);
      pwVal.textContent = isRevealed ? entry.password : MASK;

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn btn-sm';
      toggleBtn.textContent = isRevealed ? 'Hide' : 'Show';
      toggleBtn.addEventListener('click', function () {
        if (state.revealedIds.has(entry.id)) state.revealedIds.delete(entry.id);
        else state.revealedIds.add(entry.id);
        renderEntries(groups);
      });

      const copyPwBtn = document.createElement('button');
      copyPwBtn.type = 'button';
      copyPwBtn.className = 'btn btn-sm';
      copyPwBtn.textContent = 'Copy';
      copyPwBtn.addEventListener('click', function () { copyText(entry.password, copyPwBtn); });

      pwRow.appendChild(pwVal);
      pwRow.appendChild(toggleBtn);
      pwRow.appendChild(copyPwBtn);
      meta.appendChild(pwLbl);
      meta.appendChild(pwRow);

      if (entry.url) {
        const urlLbl = document.createElement('span');
        urlLbl.className = 'entry-meta-label';
        urlLbl.textContent = 'URL';
        const urlVal = document.createElement('span');
        urlVal.className = 'entry-value-row';
        urlVal.textContent = entry.url;
        meta.appendChild(urlLbl);
        meta.appendChild(urlVal);
      }

      card.appendChild(meta);

      if (entry.notes) {
        const notesEl = document.createElement('div');
        notesEl.className = 'entry-notes';
        notesEl.textContent = entry.notes;
        card.appendChild(notesEl);
      }

      els.entryList.appendChild(card);
    });
  }

  function renderWorkspace() {
    if (!engine.isUnlocked()) return;
    const groups = engine.listGroups();
    const allEntries = engine.listEntries();
    renderGroups(groups, allEntries);
    renderGroupSelect();
    renderEntries(groups);
  }

  function render() {
    const unlocked = engine.isUnlocked();
    const hasVault = engine.hasVault();

    if (unlocked) {
      els.statusBadge.textContent = 'Unlocked';
      if (els.btnExportBackup) els.btnExportBackup.classList.remove('hidden');
      els.btnNewEntry.classList.remove('hidden');
      els.btnLockVault.classList.remove('hidden');
      els.vaultGate.classList.add('hidden');
      els.vaultApp.classList.remove('hidden');
      resetIdleLockTimer();
      renderWorkspace();
      return;
    }

    els.statusBadge.textContent = 'Locked';
    clearIdleLockTimer();
    if (els.btnExportBackup) els.btnExportBackup.classList.add('hidden');
    els.btnNewEntry.classList.add('hidden');
    els.btnLockVault.classList.add('hidden');
    els.vaultApp.classList.add('hidden');
    els.entryList.textContent = '';
    els.groupList.textContent = '';
    closeEntryForm();
    els.vaultGate.classList.remove('hidden');

    if (hasVault) {
      els.gateTitle.textContent = 'Unlock Password Vault';
      els.createForm.classList.add('hidden');
      els.unlockForm.classList.remove('hidden');
    } else {
      els.gateTitle.textContent = 'Create Password Vault';
      els.createForm.classList.remove('hidden');
      els.unlockForm.classList.add('hidden');
    }
  }

  function lockVault() {
    engine.lock();
    clearSensitiveInputs();
    state.searchQuery = '';
    els.searchInput.value = '';
    render();
  }

  els.alertClose.addEventListener('click', clearAlert);

  els.createForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (state.busy) return;
    const pw = els.createPass.value;
    const confirmPw = els.createConfirm.value;
    if (pw !== confirmPw) {
      showAlert('Passphrases do not match.', true);
      return;
    }
    clearAlert();
    setBusy(true);
    try {
      await engine.createVaultAsync(pw);
      clearSensitiveInputs();
      render();
    } catch (err) {
      showAlert(err.message, true);
    } finally {
      setBusy(false);
    }
  });

  els.unlockForm.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (state.busy) return;
    const pw = els.unlockPass.value;
    clearAlert();
    setBusy(true);
    try {
      await engine.unlockAsync(pw);
      clearSensitiveInputs();
      render();
    } catch (err) {
      showAlert(err.message, true);
    } finally {
      setBusy(false);
    }
  });

  const IDLE_LOCK_MS = 5 * 60 * 1000;
  let idleLockTimer = null;

  function clearIdleLockTimer() {
    if (idleLockTimer !== null) {
      clearTimeout(idleLockTimer);
      idleLockTimer = null;
    }
  }

  function resetIdleLockTimer() {
    clearIdleLockTimer();
    if (!engine.isUnlocked()) return;
    idleLockTimer = setTimeout(function () {
      idleLockTimer = null;
      if (engine.isUnlocked()) {
        lockVault();
        showAlert('Vault automatically locked after 5 minutes of inactivity.', false);
      }
    }, IDLE_LOCK_MS);
  }

  ['pointerdown', 'keydown'].forEach(function (evtName) {
    document.addEventListener(evtName, function () {
      if (engine.isUnlocked()) resetIdleLockTimer();
    }, { passive: true });
  });

  if (els.btnExportBackup) {
    els.btnExportBackup.addEventListener('click', function () {
      try {
        const json = engine.exportEncryptedVaultJson();
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'password-vault-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showAlert('Encrypted backup downloaded.', false);
      } catch (err) {
        showAlert(err.message, true);
      }
    });
  }

  if (els.btnImportBackup && els.inputImportBackup) {
    els.btnImportBackup.addEventListener('click', function () {
      els.inputImportBackup.value = '';
      els.inputImportBackup.click();
    });
    els.inputImportBackup.addEventListener('change', function () {
      const file = els.inputImportBackup.files && els.inputImportBackup.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async function () {
        try {
          if (engine.hasVault() && !(await window.RCDialog.confirm('Replace the current encrypted vault on this device with this backup?', { title: 'Replace Vault', okText: 'Replace', danger: true }))) {
            return;
          }
          engine.importEncryptedVaultJson(String(reader.result || ''));
          clearSensitiveInputs();
          showAlert('Encrypted backup imported. Enter its master passphrase to unlock.', false);
          render();
        } catch (err) {
          showAlert(err.message, true);
        }
      };
      reader.onerror = function () {
        showAlert('Failed to read backup file.', true);
      };
      reader.readAsText(file);
    });
  }

  els.btnResetVault.addEventListener('click', async function () {
    const confirmText = await window.RCDialog.prompt('Resetting permanently deletes the encrypted vault on this device.\nType RESET to confirm:', '', { title: 'Reset Vault', okText: 'Reset' });
    if (confirmText !== 'RESET') return;
    engine.resetVault();
    clearSensitiveInputs();
    clearAlert();
    render();
  });

  els.btnLockVault.addEventListener('click', function () {
    lockVault();
    showAlert('Vault locked and keys cleared from memory.', false);
  });

  els.btnNewEntry.addEventListener('click', function () {
    openEntryForm(null);
  });

  els.btnCancelEntry.addEventListener('click', closeEntryForm);

  els.btnResetForm.addEventListener('click', function () {
    if (state.editingEntryId) {
      const existing = window.RCPasswordEngine.getEntry(state.editingEntryId);
      if (existing) {
        openEntryForm(existing);
        return;
      }
    }
    els.entryForm.reset();
    els.entryPassword.type = 'password';
    els.btnToggleFormPw.textContent = 'Show';
  });

  els.btnToggleFormPw.addEventListener('click', function () {
    const showing = els.entryPassword.type === 'text';
    els.entryPassword.type = showing ? 'password' : 'text';
    els.btnToggleFormPw.textContent = showing ? 'Show' : 'Hide';
  });

  els.btnGeneratePw.addEventListener('click', function () {
    els.entryPassword.value = window.RCPasswordEngine.generatePassword(20);
    els.entryPassword.type = 'text';
    els.btnToggleFormPw.textContent = 'Hide';
  });

  els.entryForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    const payload = {
      title: els.entryTitle.value,
      groupId: els.entryGroup.value === 'ungrouped' ? null : els.entryGroup.value,
      username: els.entryUsername.value,
      url: els.entryUrl.value,
      password: els.entryPassword.value,
      notes: els.entryNotes.value
    };
    try {
      if (state.editingEntryId) {
        engine.updateEntry(state.editingEntryId, payload);
      } else {
        engine.createEntry(payload);
      }
      clearAlert();
      closeEntryForm();
      renderWorkspace();
    } catch (err) {
      showAlert(err.message, true);
    }
  });

  els.newGroupForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    try {
      const created = engine.createGroup(els.newGroupInput.value);
      els.newGroupInput.value = '';
      state.selectedGroupId = created.id;
      clearAlert();
      renderWorkspace();
    } catch (err) {
      showAlert(err.message, true);
    }
  });

  els.searchInput.addEventListener('input', function () {
    state.searchQuery = els.searchInput.value;
    if (engine.isUnlocked()) renderEntries(engine.listGroups());
  });

  window.addEventListener('pagehide', lockVault);
  window.addEventListener('unload', lockVault);
  window.addEventListener('carnsi:auth-changed', function (ev) {
    if (!ev || !ev.detail || !ev.detail.authenticated) {
      lockVault();
    } else if (!engine.isUnlocked()) {
      render();
    }
  });

  render();
})();
