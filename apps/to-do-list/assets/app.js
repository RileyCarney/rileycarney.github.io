// to-do-list Standalone HTML Client Application Logic
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const engine = new window.RCTodoEngine.RCTodoEngine();

  let appState = {
    status: engine.getStatus(),
    folders: [],
    todos: []
  };

  let activeTab = 'todos';
  let editingTodoId = null;

  // --- SVG Icon Builders (CSP safe, no innerHTML) ---

  function createSvgIcon(viewBox, width, height, paths, extraClass = '') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (extraClass) svg.setAttribute('class', extraClass);
    for (const def of paths) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', def.d);
      path.setAttribute('stroke-width', def.strokeWidth || '2');
      svg.appendChild(path);
    }
    return svg;
  }

  function createTrashSvg() {
    return createSvgIcon('0 0 24 24', 16, 16, [
      { d: 'M3 6h18' },
      { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' },
      { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' },
      { d: 'M10 11v6M14 11v6' }
    ]);
  }

  function createCheckSvg() {
    return createSvgIcon(
      '0 0 24 24',
      18,
      18,
      [{ d: 'M5 13l4 4L19 7', strokeWidth: '2.6' }],
      'todo-check-icon'
    );
  }

  // --- Status Helpers ---

  function setStatusLine(id, message, type = '') {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = message || '';
    el.classList.remove('is-error', 'is-success');
    if (type === 'error') el.classList.add('is-error');
    if (type === 'success') el.classList.add('is-success');
  }

  // --- Navigation ---

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach(btn => {
      const isActive = btn.dataset.tab === tab;
      btn.classList.toggle('active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    document.querySelectorAll('.tab-content').forEach(sec => {
      sec.classList.toggle('active', sec.id === `tab-${tab}`);
    });

    document.body.classList.toggle('todos-tab-active', tab === 'todos');
    document.body.classList.toggle('settings-tab-active', tab === 'settings');
  }

  function initNavigation() {
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  // --- Refresh & Render ---

  function refreshState() {
    const status = engine.getStatus();
    appState.status = status;

    if (status.unlocked) {
      const loaded = engine.getState();
      appState.folders = loaded.folders;
      appState.todos = loaded.todos;
    } else {
      appState.folders = [];
      appState.todos = [];
    }

    syncVaultAndSettingsUI();
    renderTodoList();
  }

  function syncVaultAndSettingsUI() {
    const status = appState.status;
    const isEncrypted = status.encryption_enabled;
    const isUnlocked = status.unlocked;

    // Unlock panel & main todo board
    const unlockPanel = document.getElementById('vault-unlock-panel');
    const todoBoard = document.getElementById('todo-board');
    if (unlockPanel) unlockPanel.hidden = isUnlocked;
    if (todoBoard) todoBoard.hidden = !isUnlocked;

    // Lock control on board
    const lockBtn = document.getElementById('lock-vault-btn');
    if (lockBtn) lockBtn.hidden = !(isEncrypted && isUnlocked);

    // Encryption pill on board
    const encPill = document.getElementById('encryption-pill');
    if (encPill) encPill.hidden = !isEncrypted;

    // Settings tab controls
    const badge = document.getElementById('settings-encryption-badge');
    const toggle = document.getElementById('setting-encryption-toggle');
    const enableForm = document.getElementById('enable-encryption-form');
    const activeControls = document.getElementById('active-encryption-controls');
    const lockedNotice = document.getElementById('locked-settings-notice');

    if (badge) {
      badge.textContent = isEncrypted ? 'Encrypted (AES-256-GCM)' : 'Unencrypted';
      badge.className = `status-badge ${isEncrypted ? 'badge-clean' : 'badge-muted'}`;
    }

    if (toggle) {
      toggle.checked = isEncrypted;
      toggle.disabled = isEncrypted && !isUnlocked;
    }

    if (!isEncrypted) {
      if (activeControls) activeControls.hidden = true;
      if (lockedNotice) lockedNotice.hidden = true;
      if (enableForm && !toggle?.checked) enableForm.hidden = true;
    } else if (!isUnlocked) {
      if (enableForm) enableForm.hidden = true;
      if (activeControls) activeControls.hidden = true;
      if (lockedNotice) lockedNotice.hidden = false;
    } else {
      if (enableForm) enableForm.hidden = true;
      if (activeControls) activeControls.hidden = false;
      if (lockedNotice) lockedNotice.hidden = true;
    }
  }

  // --- To-Do List Rendering & Interactions ---

  function renderTodoList() {
    const heading = document.getElementById('active-folder-heading');
    const countsEl = document.getElementById('todo-counts');
    const listEl = document.getElementById('todo-list');
    const emptyEl = document.getElementById('todo-empty-state');

    if (!listEl) return;
    listEl.innerHTML = '';

    if (!appState.status.unlocked) {
      if (emptyEl) emptyEl.hidden = true;
      return;
    }

    if (heading) {
      heading.textContent = 'To do list';
    }

    const visibleTodos = appState.todos;
    const doneCount = visibleTodos.filter(t => t.completed).length;

    if (countsEl) {
      countsEl.textContent = `${visibleTodos.length} item${visibleTodos.length === 1 ? '' : 's'} \u00B7 ${doneCount} done`;
    }

    if (emptyEl) {
      emptyEl.hidden = visibleTodos.length > 0;
    }

    for (const todo of visibleTodos) {
      const li = document.createElement('li');
      li.className = `todo-item${todo.completed ? ' completed' : ''}`;
      li.dataset.todoId = todo.id;

      const textWrap = document.createElement('div');
      textWrap.className = 'todo-text-wrap';

      if (editingTodoId === todo.id) {
        const editInput = document.createElement('input');
        editInput.type = 'text';
        editInput.className = 'todo-edit-input';
        editInput.value = todo.text;
        editInput.setAttribute('aria-label', 'Edit to-do text');

        let committed = false;
        const commitEdit = () => {
          if (committed) return;
          committed = true;
          const nextText = editInput.value.trim();
          editingTodoId = null;
          if (nextText && nextText !== todo.text) {
            try {
              engine.updateTodo(todo.id, { text: nextText });
            } catch (err) {
              setStatusLine('todo-status-line', err.message, 'error');
            }
          }
          refreshState();
        };

        editInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitEdit();
          } else if (e.key === 'Escape') {
            committed = true;
            editingTodoId = null;
            renderTodoList();
          }
        });
        editInput.addEventListener('blur', commitEdit);
        textWrap.appendChild(editInput);
        setTimeout(() => {
          editInput.focus();
          editInput.select();
        }, 0);
      } else {
        const textSpan = document.createElement('span');
        textSpan.className = 'todo-text';
        textSpan.textContent = todo.text;
        textSpan.title = 'Double-click to edit';
        textSpan.addEventListener('dblclick', () => {
          editingTodoId = todo.id;
          renderTodoList();
        });
        textWrap.appendChild(textSpan);
      }

      const actions = document.createElement('div');
      actions.className = 'todo-actions';

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'todo-delete-btn';
      deleteBtn.title = 'Delete to-do';
      deleteBtn.setAttribute('aria-label', `Delete "${todo.text}"`);
      deleteBtn.appendChild(createTrashSvg());
      deleteBtn.addEventListener('click', () => {
        try {
          engine.deleteTodo(todo.id);
          setStatusLine('todo-status-line', '');
          refreshState();
        } catch (err) {
          setStatusLine('todo-status-line', err.message, 'error');
        }
      });

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'todo-check-btn';
      checkBtn.setAttribute('aria-pressed', String(todo.completed));
      checkBtn.setAttribute(
        'aria-label',
        todo.completed ? `Mark "${todo.text}" as incomplete` : `Mark "${todo.text}" as complete`
      );
      checkBtn.title = todo.completed ? 'Completed' : 'Mark complete';
      checkBtn.appendChild(createCheckSvg());
      checkBtn.addEventListener('click', () => {
        try {
          engine.toggleTodo(todo.id);
          setStatusLine('todo-status-line', '');
          refreshState();
        } catch (err) {
          setStatusLine('todo-status-line', err.message, 'error');
        }
      });

      actions.appendChild(deleteBtn);
      actions.appendChild(checkBtn);

      li.appendChild(textWrap);
      li.appendChild(actions);
      listEl.appendChild(li);
    }
  }

  // --- Event Bindings ---

  function initTodoControls() {
    const addForm = document.getElementById('add-todo-form');
    const newInput = document.getElementById('new-todo-input');
    const addBtn = document.getElementById('add-todo-btn');
    const trashBtn = document.getElementById('trash-todos-btn');

    const focusNewTodoInput = () => {
      if (!newInput) return;
      newInput.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (document.activeElement !== newInput) {
          newInput.focus({ preventScroll: true });
        }
      });
    };

    const submitNewTodo = () => {
      if (!newInput) return;
      const text = newInput.value.trim();
      if (!text) {
        setStatusLine('todo-status-line', 'Type a to-do item before adding.', 'error');
        focusNewTodoInput();
        return;
      }
      try {
        engine.addTodo({ text });
        newInput.value = '';
        setStatusLine('todo-status-line', '');
        refreshState();
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
      focusNewTodoInput();
    };

    addBtn?.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    newInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submitNewTodo();
      }
    });

    addForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      submitNewTodo();
    });

    trashBtn?.addEventListener('click', () => {
      try {
        const res = engine.deleteCompleted();
        if (res.deleted_count > 0) {
          setStatusLine(
            'todo-status-line',
            `Deleted ${res.deleted_count} completed item${res.deleted_count === 1 ? '' : 's'}.`,
            'success'
          );
          refreshState();
        } else {
          setStatusLine('todo-status-line', 'No completed items to delete.');
        }
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
    });
  }

  function initVaultAndEncryptionControls() {
    const unlockForm = document.getElementById('vault-unlock-form');
    const unlockInput = document.getElementById('unlock-passphrase');
    const resetBtn = document.getElementById('reset-vault-btn');
    const lockBtn = document.getElementById('lock-vault-btn');

    lockBtn?.addEventListener('click', () => {
      engine.lock();
      editingTodoId = null;
      setStatusLine('unlock-status', '');
      refreshState();
      document.getElementById('unlock-passphrase')?.focus();
    });

    unlockForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!unlockInput) return;
      const passphrase = unlockInput.value;
      try {
        engine.unlock(passphrase);
        unlockInput.value = '';
        setStatusLine('unlock-status', '');
        setStatusLine('encryption-settings-status', '');
        refreshState();
      } catch (err) {
        setStatusLine('unlock-status', err.message, 'error');
        unlockInput.select();
      }
    });

    resetBtn?.addEventListener('click', () => {
      const confirmed = window.confirm(
        'Resetting the encrypted vault will permanently delete all encrypted to-dos and folders and turn off encryption. Continue?'
      );
      if (!confirmed) return;
      engine.resetEncryptedVault();
      if (unlockInput) unlockInput.value = '';
      setStatusLine('unlock-status', '');
      setStatusLine('todo-status-line', 'Vault reset. All encrypted data cleared.');
      refreshState();
    });

    // Settings Encryption Toggle & Forms
    const toggle = document.getElementById('setting-encryption-toggle');
    const enableForm = document.getElementById('enable-encryption-form');
    const enablePass = document.getElementById('enable-passphrase');
    const enableConfirm = document.getElementById('enable-passphrase-confirm');
    const lockFromSettingsBtn = document.getElementById('settings-lock-btn');
    const changeForm = document.getElementById('change-password-form');
    const disableForm = document.getElementById('disable-encryption-form');

    toggle?.addEventListener('change', () => {
      const status = engine.getStatus();
      setStatusLine('encryption-settings-status', '');

      if (!status.encryption_enabled) {
        if (enableForm) enableForm.hidden = !toggle.checked;
        if (toggle.checked) enablePass?.focus();
      } else {
        // Keep checkbox checked until user confirms current password to disable encryption
        toggle.checked = true;
        if (status.unlocked) {
          setStatusLine('encryption-settings-status', 'Enter your current password below to disable encryption.');
          document.getElementById('disable-current-pass')?.focus();
        }
      }
    });

    enableForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const p1 = enablePass?.value || '';
      const p2 = enableConfirm?.value || '';
      if (p1.length < 8) {
        setStatusLine('encryption-settings-status', 'Password must be at least 8 characters long.', 'error');
        enablePass?.focus();
        return;
      }
      if (p1 !== p2) {
        setStatusLine('encryption-settings-status', 'Passwords do not match.', 'error');
        enableConfirm?.focus();
        return;
      }
      try {
        engine.enableEncryption(p1);
        if (enablePass) enablePass.value = '';
        if (enableConfirm) enableConfirm.value = '';
        setStatusLine('encryption-settings-status', 'Encryption enabled. Your to-do list is now encrypted with AES-256-GCM.', 'success');
        refreshState();
      } catch (err) {
        setStatusLine('encryption-settings-status', err.message, 'error');
      }
    });

    lockFromSettingsBtn?.addEventListener('click', () => {
      engine.lock();
      editingTodoId = null;
      setStatusLine('unlock-status', '');
      setStatusLine('encryption-settings-status', 'Vault locked.');
      refreshState();
      switchTab('todos');
      document.getElementById('unlock-passphrase')?.focus();
    });

    changeForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const curEl = document.getElementById('change-current-pass');
      const newEl = document.getElementById('change-new-pass');
      const confEl = document.getElementById('change-new-pass-confirm');
      const cur = curEl?.value || '';
      const next = newEl?.value || '';
      const conf = confEl?.value || '';

      if (next.length < 8) {
        setStatusLine('encryption-settings-status', 'New password must be at least 8 characters long.', 'error');
        newEl?.focus();
        return;
      }
      if (next !== conf) {
        setStatusLine('encryption-settings-status', 'New passwords do not match.', 'error');
        confEl?.focus();
        return;
      }
      try {
        engine.changePassword(cur, next);
        if (curEl) curEl.value = '';
        if (newEl) newEl.value = '';
        if (confEl) confEl.value = '';
        setStatusLine('encryption-settings-status', 'Encryption password updated and data re-encrypted.', 'success');
        refreshState();
      } catch (err) {
        setStatusLine('encryption-settings-status', err.message, 'error');
      }
    });

    disableForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const passEl = document.getElementById('disable-current-pass');
      const pass = passEl?.value || '';
      try {
        engine.disableEncryption(pass);
        if (passEl) passEl.value = '';
        setStatusLine('encryption-settings-status', 'Encryption disabled. Data decrypted to local storage.', 'success');
        refreshState();
      } catch (err) {
        setStatusLine('encryption-settings-status', err.message, 'error');
        passEl?.select();
      }
    });
  }

  // --- Bootstrap ---

  document.addEventListener('DOMContentLoaded', () => {
    initNavigation();
    initTodoControls();
    initVaultAndEncryptionControls();
    refreshState();
  });
})();
