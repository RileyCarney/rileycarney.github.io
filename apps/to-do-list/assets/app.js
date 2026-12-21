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

  let activeFolderId = null;
  let editingTodoId = null;
  let movingTodoId = null;
  let draggedTodoId = null;
  const selectedFolderIds = new Set();

  // --- SVG Icon Builders (CSP safe, no innerHTML) ---

  function createSvgIcon(viewBox, width, height, paths, extraClass = '') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-linecap', 'square');
    svg.setAttribute('stroke-linejoin', 'miter');
    svg.setAttribute('aria-hidden', 'true');
    if (extraClass) svg.setAttribute('class', extraClass);
    for (const def of paths) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', def.d);
      path.setAttribute('stroke-width', def.strokeWidth || '1.8');
      svg.appendChild(path);
    }
    return svg;
  }

  function createTrashSvg() {
    return createSvgIcon('0 0 24 24', 15, 15, [
      { d: 'M3 6h18' },
      { d: 'M8 6V4h8v2' },
      { d: 'M19 6l-1 14H6L5 6' },
      { d: 'M10 11v6M14 11v6' }
    ]);
  }

  function createCheckSvg() {
    return createSvgIcon(
      '0 0 24 24',
      16,
      16,
      [{ d: 'M5 13l4 4L19 7', strokeWidth: '2.6' }],
      'todo-check-icon'
    );
  }

  function createFolderSvg() {
    return createSvgIcon(
      '0 0 24 24',
      18,
      18,
      [{ d: 'M3 6h6l2 2h10v11H3V6z', strokeWidth: '1.8' }],
      'folder-icon'
    );
  }

  function createMoveSvg() {
    return createSvgIcon('0 0 24 24', 15, 15, [
      { d: 'M3 6h6l2 2h10v11H3V6z' },
      { d: 'M9 13h6M13 11l2 2-2 2' }
    ]);
  }

  function createCountFolderSvg() {
    return createSvgIcon(
      '0 0 24 24',
      13,
      13,
      [{ d: 'M3 6h6l2 2h10v11H3V6z', strokeWidth: '1.8' }],
      'count-icon'
    );
  }

  function createCountPageSvg() {
    return createSvgIcon(
      '0 0 24 24',
      13,
      13,
      [
        { d: 'M6 3h8l4 4v14H6V3z', strokeWidth: '1.8' },
        { d: 'M14 3v4h4', strokeWidth: '1.8' }
      ],
      'count-icon'
    );
  }

  function createCountCheckSvg() {
    return createSvgIcon(
      '0 0 24 24',
      13,
      13,
      [{ d: 'M5 13l4 4L19 7', strokeWidth: '2.4' }],
      'count-icon'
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

  // --- Folder Helpers ---

  function getFolderBreadcrumb(folderId) {
    if (!folderId) return [];
    const byId = new Map(appState.folders.map(f => [f.id, f]));
    const trail = [];
    const seen = new Set();
    let currId = folderId;
    while (currId && byId.has(currId) && !seen.has(currId)) {
      seen.add(currId);
      const folder = byId.get(currId);
      trail.push(folder);
      currId = folder.parent_id || null;
    }
    trail.reverse();
    return trail;
  }

  function openFolder(folderId, { pushHistory = true } = {}) {
    const nextFolderId = folderId || null;
    if (pushHistory && nextFolderId !== activeFolderId) {
      try {
        window.history.pushState({ rctodoFolderId: nextFolderId }, '');
      } catch {
        // Ignore history restrictions in constrained contexts
      }
    }
    activeFolderId = nextFolderId;
    editingTodoId = null;
    movingTodoId = null;
    selectedFolderIds.clear();
    setStatusLine('todo-status-line', '');
    renderTodoList();
  }

  function goUpOneFolder() {
    if (activeFolderId === null) return false;
    const currentFolder = appState.folders.find(f => f.id === activeFolderId);
    openFolder(currentFolder ? (currentFolder.parent_id || null) : null);
    return true;
  }

  function moveTodoToFolder(todoId, targetFolderId) {
    const normalizedTarget = targetFolderId && targetFolderId !== 'root' ? targetFolderId : 'root';
    try {
      const updated = engine.updateTodo(todoId, { folder_id: normalizedTarget });
      movingTodoId = null;
      const destLabel = updated.folder_path ? `/${updated.folder_path}` : '/';
      setStatusLine('todo-status-line', `Moved to ${destLabel}.`, 'success');
      refreshState();
    } catch (err) {
      movingTodoId = null;
      setStatusLine('todo-status-line', err.message, 'error');
      renderTodoList();
    }
  }

  function attachDropTarget(el, targetFolderId) {
    el.addEventListener('dragover', (e) => {
      if (!draggedTodoId) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', (e) => {
      if (el.contains(e.relatedTarget)) return;
      el.classList.remove('drag-over');
    });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      const todoId = (e.dataTransfer && e.dataTransfer.getData('text/plain')) || draggedTodoId;
      draggedTodoId = null;
      if (!todoId) return;
      const todo = appState.todos.find(t => t.id === todoId);
      const currentFolder = todo ? (todo.folder_id || null) : null;
      const nextFolder = targetFolderId || null;
      if (todo && currentFolder === nextFolder) return;
      moveTodoToFolder(todoId, nextFolder || 'root');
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

  function syncBoardHeaderVisibility() {
    const header = document.getElementById('todo-board-header');
    const heading = document.getElementById('active-folder-heading');
    if (!header) return;
    header.hidden = !(heading && !heading.hidden);
  }

  function syncVaultAndSettingsUI() {
    const status = appState.status;
    const isEncrypted = status.encryption_enabled;
    const isUnlocked = status.unlocked;

    // Unlock panel & main todo board
    const unlockPanel = document.getElementById('vault-unlock-panel');
    const todoBoard = document.getElementById('todo-board');
    const countsEl = document.getElementById('todo-counts');
    if (unlockPanel) unlockPanel.hidden = isUnlocked;
    if (todoBoard) todoBoard.hidden = !isUnlocked;
    if (countsEl) countsEl.hidden = !isUnlocked;

    // Lock control in header
    const lockBtn = document.getElementById('lock-vault-btn');
    if (lockBtn) lockBtn.hidden = !(isEncrypted && isUnlocked);

    // Header encryption toggle & inline password forms
    const toggle = document.getElementById('setting-encryption-toggle');
    const enableForm = document.getElementById('enable-encryption-form');
    const disableForm = document.getElementById('disable-encryption-form');

    if (toggle) {
      toggle.checked = isEncrypted;
      toggle.disabled = isEncrypted && !isUnlocked;
    }

    if (!isUnlocked) {
      if (enableForm) enableForm.hidden = true;
      if (disableForm) disableForm.hidden = true;
    } else if (!isEncrypted) {
      if (disableForm) disableForm.hidden = true;
    } else {
      if (enableForm) enableForm.hidden = true;
    }

    syncBoardHeaderVisibility();
  }

  // --- To-Do List & Folder Rendering ---

  function renderHeadingBreadcrumb() {
    const heading = document.getElementById('active-folder-heading');
    if (!heading) return;
    heading.textContent = '';

    if (activeFolderId === null) {
      heading.hidden = true;
      syncBoardHeaderVisibility();
      return;
    }

    const trail = getFolderBreadcrumb(activeFolderId);
    if (trail.length === 0) {
      activeFolderId = null;
      heading.hidden = true;
      syncBoardHeaderVisibility();
      return;
    }

    heading.hidden = false;

    const rootBtn = document.createElement('button');
    rootBtn.type = 'button';
    rootBtn.className = 'breadcrumb-link';
    rootBtn.textContent = '/';
    rootBtn.setAttribute('aria-label', 'Go to root folder');
    rootBtn.addEventListener('click', () => openFolder(null));
    attachDropTarget(rootBtn, null);
    heading.appendChild(rootBtn);

    trail.forEach((folder, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'breadcrumb-sep';
        sep.textContent = '/';
        sep.setAttribute('aria-hidden', 'true');
        heading.appendChild(sep);
      }

      const isLast = idx === trail.length - 1;
      if (isLast) {
        const current = document.createElement('span');
        current.className = 'breadcrumb-current';
        current.textContent = folder.name;
        heading.appendChild(current);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'breadcrumb-link';
        btn.textContent = folder.name;
        btn.addEventListener('click', () => openFolder(folder.id));
        attachDropTarget(btn, folder.id);
        heading.appendChild(btn);
      }
    });

    syncBoardHeaderVisibility();
  }

  function renderTodoList() {
    const countsEl = document.getElementById('todo-counts');
    const folderListEl = document.getElementById('folder-list');
    const listEl = document.getElementById('todo-list');
    const emptyEl = document.getElementById('todo-empty-state');
    const newInput = document.getElementById('new-todo-input');

    if (!listEl) return;
    listEl.textContent = '';
    if (folderListEl) folderListEl.textContent = '';

    if (!appState.status.unlocked) {
      const heading = document.getElementById('active-folder-heading');
      if (heading) {
        heading.textContent = '';
        heading.hidden = true;
      }
      syncBoardHeaderVisibility();
      if (emptyEl) emptyEl.hidden = true;
      if (folderListEl) folderListEl.hidden = true;
      return;
    }

    if (activeFolderId !== null && !appState.folders.some(f => f.id === activeFolderId)) {
      activeFolderId = null;
    }

    const validFolderIds = new Set(appState.folders.map(f => f.id));
    for (const id of selectedFolderIds) {
      if (!validFolderIds.has(id)) selectedFolderIds.delete(id);
    }

    renderHeadingBreadcrumb();

    const currentFolder = activeFolderId
      ? appState.folders.find(f => f.id === activeFolderId) || null
      : null;

    const backLink = document.querySelector('.app-back-link');
    if (backLink) {
      const backLabel = activeFolderId !== null ? 'Go up one folder' : 'Back to Apps';
      backLink.title = backLabel;
      backLink.setAttribute('aria-label', backLabel);
    }

    if (newInput) {
      newInput.setAttribute(
        'aria-label',
        currentFolder ? `Add a to-do in ${currentFolder.name}` : 'Add a new to-do'
      );
    }

    const visibleFolders = appState.folders.filter(f => (f.parent_id || null) === activeFolderId);
    const visibleTodos = appState.todos.filter(t => (t.folder_id || null) === activeFolderId);
    const doneCount = visibleTodos.filter(t => t.completed).length;

    if (countsEl) {
      countsEl.textContent = '';
      const folderLabel = `${visibleFolders.length} folder${visibleFolders.length === 1 ? '' : 's'}`;
      const itemLabel = `${visibleTodos.length} item${visibleTodos.length === 1 ? '' : 's'}`;
      const doneLabel = `${doneCount} done`;
      const summaryLabel = `${folderLabel}, ${itemLabel}, ${doneLabel}`;
      countsEl.setAttribute('aria-label', summaryLabel);
      countsEl.title = summaryLabel;

      const metrics = [
        { count: visibleFolders.length, icon: createCountFolderSvg() },
        { count: visibleTodos.length, icon: createCountPageSvg() },
        { count: doneCount, icon: createCountCheckSvg() }
      ];

      metrics.forEach((metric, idx) => {
        if (idx > 0) {
          const sep = document.createElement('span');
          sep.className = 'count-sep';
          sep.textContent = ',';
          sep.setAttribute('aria-hidden', 'true');
          countsEl.appendChild(sep);
        }
        const wrap = document.createElement('span');
        wrap.className = 'count-metric';
        const num = document.createElement('span');
        num.textContent = String(metric.count);
        wrap.appendChild(num);
        wrap.appendChild(metric.icon);
        countsEl.appendChild(wrap);
      });
    }

    if (folderListEl) {
      folderListEl.hidden = visibleFolders.length === 0;
      for (const folder of visibleFolders) {
        const directTodoCount = appState.todos.filter(t => t.folder_id === folder.id).length;
        const directSubfolderCount = appState.folders.filter(f => f.parent_id === folder.id).length;
        const isSelected = selectedFolderIds.has(folder.id);

        const li = document.createElement('li');
        li.className = `folder-item${isSelected ? ' selected' : ''}`;
        li.dataset.folderId = folder.id;

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'folder-open-btn';
        openBtn.appendChild(createFolderSvg());

        const nameSpan = document.createElement('span');
        nameSpan.className = 'folder-name';
        nameSpan.textContent = folder.name;
        openBtn.appendChild(nameSpan);

        const countSpan = document.createElement('span');
        countSpan.className = 'folder-count';
        countSpan.textContent = `${directTodoCount} item${directTodoCount === 1 ? '' : 's'}`;
        openBtn.appendChild(countSpan);

        openBtn.addEventListener('click', () => openFolder(folder.id));

        const folderActions = document.createElement('div');
        folderActions.className = 'folder-actions';

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'folder-delete-btn';
        deleteBtn.title = `Delete folder "${folder.name}"`;
        deleteBtn.setAttribute('aria-label', `Delete folder "${folder.name}"`);
        deleteBtn.appendChild(createTrashSvg());
        deleteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (directTodoCount > 0 || directSubfolderCount > 0) {
            const parentLabel = currentFolder ? `/${currentFolder.path}` : '/';
            const confirmed = window.confirm(
              `Delete folder "${folder.name}"? Its items and subfolders will be moved to ${parentLabel}.`
            );
            if (!confirmed) return;
          }
          try {
            engine.deleteFolder(folder.id);
            selectedFolderIds.delete(folder.id);
            setStatusLine('todo-status-line', `Deleted folder "${folder.name}".`);
            refreshState();
          } catch (err) {
            setStatusLine('todo-status-line', err.message, 'error');
          }
        });

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'todo-check-btn folder-check-btn';
        checkBtn.setAttribute('aria-pressed', String(isSelected));
        checkBtn.setAttribute(
          'aria-label',
          isSelected ? `Deselect folder "${folder.name}"` : `Select folder "${folder.name}"`
        );
        checkBtn.title = isSelected ? 'Selected' : 'Select folder';
        checkBtn.appendChild(createCheckSvg());
        checkBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (selectedFolderIds.has(folder.id)) {
            selectedFolderIds.delete(folder.id);
          } else {
            selectedFolderIds.add(folder.id);
          }
          setStatusLine('todo-status-line', '');
          renderTodoList();
        });

        folderActions.appendChild(deleteBtn);
        folderActions.appendChild(checkBtn);

        li.appendChild(openBtn);
        li.appendChild(folderActions);
        attachDropTarget(li, folder.id);
        folderListEl.appendChild(li);
      }
    }

    if (emptyEl) {
      emptyEl.hidden = visibleFolders.length > 0 || visibleTodos.length > 0;
      if (!emptyEl.hidden) {
        const isMobile = window.matchMedia('(max-width: 760px)').matches;
        emptyEl.textContent = currentFolder
          ? `No items in "${currentFolder.name}" yet. Add a to-do above or create a subfolder.`
          : isMobile
            ? 'No items yet, type and click + to add one'
            : 'No items yet, type above and click + to add one';
      }
    }

    for (const todo of visibleTodos) {
      const li = document.createElement('li');
      li.className = `todo-item${todo.completed ? ' completed' : ''}`;
      li.dataset.todoId = todo.id;

      if (editingTodoId !== todo.id) {
        li.draggable = true;
        li.addEventListener('dragstart', (e) => {
          draggedTodoId = todo.id;
          li.classList.add('dragging');
          if (e.dataTransfer) {
            e.dataTransfer.setData('text/plain', todo.id);
            e.dataTransfer.effectAllowed = 'move';
          }
        });
        li.addEventListener('dragend', () => {
          draggedTodoId = null;
          li.classList.remove('dragging');
          document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
        });
      }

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

      if (appState.folders.length > 0) {
        if (movingTodoId === todo.id) {
          const select = document.createElement('select');
          select.className = 'todo-move-select';
          select.setAttribute('aria-label', 'Move to folder');

          const rootOpt = document.createElement('option');
          rootOpt.value = 'root';
          rootOpt.textContent = '/';
          select.appendChild(rootOpt);

          for (const folder of appState.folders) {
            const opt = document.createElement('option');
            opt.value = folder.id;
            opt.textContent = `/${folder.path}`;
            select.appendChild(opt);
          }

          select.value = todo.folder_id || 'root';

          select.addEventListener('change', () => {
            moveTodoToFolder(todo.id, select.value);
          });
          select.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
              movingTodoId = null;
              renderTodoList();
            }
          });
          select.addEventListener('blur', () => {
            if (movingTodoId === todo.id) {
              movingTodoId = null;
              renderTodoList();
            }
          });

          actions.appendChild(select);
          setTimeout(() => select.focus(), 0);
        } else {
          const moveBtn = document.createElement('button');
          moveBtn.type = 'button';
          moveBtn.className = 'todo-move-btn';
          moveBtn.title = 'Move to folder';
          moveBtn.setAttribute('aria-label', `Move "${todo.text}" to folder`);
          moveBtn.appendChild(createMoveSvg());
          moveBtn.addEventListener('click', () => {
            movingTodoId = todo.id;
            renderTodoList();
          });
          actions.appendChild(moveBtn);
        }
      }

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
    const hotkeysBtn = document.getElementById('hotkeys-btn');
    const hotkeysModal = document.getElementById('hotkeys-modal');
    const closeHotkeysBtn = document.getElementById('close-hotkeys-modal-btn');

    const closeHotkeysModal = () => {
      if (!hotkeysModal || hotkeysModal.hidden) return;
      hotkeysModal.hidden = true;
      hotkeysBtn?.focus();
    };

    hotkeysBtn?.addEventListener('click', () => {
      if (!hotkeysModal) return;
      hotkeysModal.hidden = false;
      closeHotkeysBtn?.focus();
    });

    closeHotkeysBtn?.addEventListener('click', () => {
      closeHotkeysModal();
    });

    hotkeysModal?.addEventListener('click', (e) => {
      if (e.target === hotkeysModal) {
        closeHotkeysModal();
      }
    });

    const toggleFolderBtn = document.getElementById('toggle-folder-form-btn');
    const addFolderForm = document.getElementById('add-folder-form');
    const newFolderInput = document.getElementById('new-folder-input');
    const cancelFolderBtn = document.getElementById('cancel-folder-btn');

    const focusNewTodoInput = () => {
      if (!newInput) return;
      newInput.focus({ preventScroll: true });
      requestAnimationFrame(() => {
        if (document.activeElement !== newInput) {
          newInput.focus({ preventScroll: true });
        }
      });
    };

    const setFolderFormOpen = (open) => {
      if (!addFolderForm || !toggleFolderBtn) return;
      addFolderForm.hidden = !open;
      toggleFolderBtn.setAttribute('aria-expanded', String(open));
      if (open && newFolderInput) {
        newFolderInput.value = '';
        newFolderInput.focus();
      }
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
        engine.addTodo({ text, folder_id: activeFolderId });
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

    const toggleSelectFilesOnly = () => {
      const visibleTodos = appState.todos.filter(t => (t.folder_id || null) === activeFolderId);
      if (visibleTodos.length === 0) return;
      const allDone = visibleTodos.every(t => t.completed);
      try {
        const res = engine.setAllCompleted({
          folder_id: activeFolderId || 'root',
          completed: !allDone
        });
        const label = !allDone ? 'Selected' : 'Deselected';
        setStatusLine(
          'todo-status-line',
          `${label} ${res.updated_count} item${res.updated_count === 1 ? '' : 's'}.`,
          'success'
        );
        refreshState();
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
    };

    const toggleSelectAll = () => {
      const visibleFolders = appState.folders.filter(f => (f.parent_id || null) === activeFolderId);
      const visibleTodos = appState.todos.filter(t => (t.folder_id || null) === activeFolderId);
      if (visibleFolders.length === 0 && visibleTodos.length === 0) return;

      const allFoldersSelected = visibleFolders.every(f => selectedFolderIds.has(f.id));
      const allTodosDone = visibleTodos.every(t => t.completed);
      const nextSelected = !(allFoldersSelected && allTodosDone);

      try {
        let updatedFolders = 0;
        for (const folder of visibleFolders) {
          if (nextSelected && !selectedFolderIds.has(folder.id)) {
            selectedFolderIds.add(folder.id);
            updatedFolders += 1;
          } else if (!nextSelected && selectedFolderIds.has(folder.id)) {
            selectedFolderIds.delete(folder.id);
            updatedFolders += 1;
          }
        }

        const res = engine.setAllCompleted({
          folder_id: activeFolderId || 'root',
          completed: nextSelected
        });

        const parts = [];
        if (updatedFolders > 0) {
          parts.push(`${updatedFolders} folder${updatedFolders === 1 ? '' : 's'}`);
        }
        if (res.updated_count > 0) {
          parts.push(`${res.updated_count} item${res.updated_count === 1 ? '' : 's'}`);
        }
        const label = nextSelected ? 'Selected' : 'Deselected';
        setStatusLine(
          'todo-status-line',
          parts.length > 0 ? `${label} ${parts.join(' and ')}.` : '',
          parts.length > 0 ? 'success' : ''
        );
        refreshState();
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
    };

    toggleFolderBtn?.addEventListener('click', () => {
      setFolderFormOpen(Boolean(addFolderForm?.hidden));
    });

    cancelFolderBtn?.addEventListener('click', () => {
      setFolderFormOpen(false);
    });

    newFolderInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFolderFormOpen(false);
      }
    });

    addFolderForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = newFolderInput ? newFolderInput.value.trim() : '';
      if (!name) {
        setStatusLine('todo-status-line', 'Enter a folder name before creating.', 'error');
        newFolderInput?.focus();
        return;
      }
      try {
        const created = engine.createFolder({ name, parent_id: activeFolderId });
        setFolderFormOpen(false);
        setStatusLine('todo-status-line', `Created folder "${created.name}".`, 'success');
        refreshState();
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
    });

    trashBtn?.addEventListener('click', () => {
      const visibleFolders = appState.folders.filter(f => (f.parent_id || null) === activeFolderId);
      const selectedVisibleFolders = visibleFolders.filter(f => selectedFolderIds.has(f.id));
      const completedVisibleTodos = appState.todos.filter(
        t => (t.folder_id || null) === activeFolderId && t.completed
      );

      if (selectedVisibleFolders.length === 0 && completedVisibleTodos.length === 0) {
        setStatusLine('todo-status-line', 'No selected items to delete.');
        return;
      }

      if (selectedVisibleFolders.length > 0) {
        const nonEmptyFolders = selectedVisibleFolders.filter(folder =>
          appState.todos.some(t => t.folder_id === folder.id) ||
          appState.folders.some(f => f.parent_id === folder.id)
        );
        if (nonEmptyFolders.length > 0) {
          const currentFolder = activeFolderId
            ? appState.folders.find(f => f.id === activeFolderId) || null
            : null;
          const parentLabel = currentFolder ? `/${currentFolder.path}` : '/';
          const confirmed = window.confirm(
            `Delete ${selectedVisibleFolders.length} selected folder${selectedVisibleFolders.length === 1 ? '' : 's'}? Any items and subfolders inside will be moved to ${parentLabel}.`
          );
          if (!confirmed) return;
        }
      }

      try {
        // Delete completed todos first so promoted children from deleted folders aren't swept up
        const res = engine.deleteCompleted({ folder_id: activeFolderId || 'root' });
        let deletedFolders = 0;
        for (const folder of selectedVisibleFolders) {
          engine.deleteFolder(folder.id);
          selectedFolderIds.delete(folder.id);
          deletedFolders += 1;
        }

        const parts = [];
        if (deletedFolders > 0) {
          parts.push(`${deletedFolders} folder${deletedFolders === 1 ? '' : 's'}`);
        }
        if (res.deleted_count > 0) {
          parts.push(`${res.deleted_count} item${res.deleted_count === 1 ? '' : 's'}`);
        }
        setStatusLine(
          'todo-status-line',
          `Deleted ${parts.join(' and ')}.`,
          'success'
        );
        refreshState();
      } catch (err) {
        setStatusLine('todo-status-line', err.message, 'error');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!appState.status.unlocked) return;
      if (hotkeysModal && !hotkeysModal.hidden) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeHotkeysModal();
        }
        return;
      }
      const warningModal = document.getElementById('encryption-warning-modal');
      if (warningModal && !warningModal.hidden) return;

      const el = document.activeElement;
      const tag = el && el.tagName ? el.tagName.toUpperCase() : '';
      const isEditable =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(el && el.isContentEditable) ||
        (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit'].includes((el.type || '').toLowerCase()));
      if (isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        toggleSelectAll();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        toggleSelectFilesOnly();
        return;
      }

      if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        trashBtn?.click();
      }
    });
  }

  function initVaultAndEncryptionControls() {
    const unlockForm = document.getElementById('vault-unlock-form');
    const unlockInput = document.getElementById('unlock-passphrase');
    const resetBtn = document.getElementById('reset-vault-btn');
    const lockBtn = document.getElementById('lock-vault-btn');
    const toggle = document.getElementById('setting-encryption-toggle');
    const enableForm = document.getElementById('enable-encryption-form');
    const enablePass = document.getElementById('enable-passphrase');
    const enableConfirm = document.getElementById('enable-passphrase-confirm');
    const enableSubmitBtn = document.getElementById('enable-encryption-submit');
    const cancelEnableBtn = document.getElementById('cancel-enable-encryption-btn');
    const warningModal = document.getElementById('encryption-warning-modal');
    const confirmEnableBtn = document.getElementById('confirm-enable-encryption-btn');
    const cancelWarningBtn = document.getElementById('cancel-warning-modal-btn');
    const resetModal = document.getElementById('reset-vault-modal');
    const confirmResetBtn = document.getElementById('confirm-reset-vault-btn');
    const cancelResetBtn = document.getElementById('cancel-reset-vault-btn');
    const disableForm = document.getElementById('disable-encryption-form');
    const disablePass = document.getElementById('disable-current-pass');
    const cancelDisableBtn = document.getElementById('cancel-disable-encryption-btn');

    let pendingEncryptionPassphrase = null;

    const closeWarningModal = () => {
      pendingEncryptionPassphrase = null;
      if (warningModal) warningModal.hidden = true;
    };

    const closeResetModal = () => {
      if (resetModal) resetModal.hidden = true;
    };

    const closeEnableForm = () => {
      closeWarningModal();
      if (enableForm) enableForm.hidden = true;
      if (enablePass) enablePass.value = '';
      if (enableConfirm) enableConfirm.value = '';
    };

    const closeDisableForm = () => {
      if (disableForm) disableForm.hidden = true;
      if (disablePass) disablePass.value = '';
    };

    lockBtn?.addEventListener('click', () => {
      engine.lock();
      activeFolderId = null;
      editingTodoId = null;
      movingTodoId = null;
      selectedFolderIds.clear();
      const hotkeysModal = document.getElementById('hotkeys-modal');
      if (hotkeysModal) hotkeysModal.hidden = true;
      closeEnableForm();
      closeDisableForm();
      setStatusLine('unlock-status', '');
      setStatusLine('encryption-settings-status', '');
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
      if (resetModal) {
        resetModal.hidden = false;
        confirmResetBtn?.focus();
      }
    });

    confirmResetBtn?.addEventListener('click', () => {
      closeResetModal();
      engine.resetEncryptedVault();
      activeFolderId = null;
      editingTodoId = null;
      movingTodoId = null;
      selectedFolderIds.clear();
      closeEnableForm();
      closeDisableForm();
      if (unlockInput) unlockInput.value = '';
      setStatusLine('unlock-status', '');
      setStatusLine('encryption-settings-status', '');
      setStatusLine('todo-status-line', 'Vault reset. All encrypted data cleared.');
      refreshState();
    });

    cancelResetBtn?.addEventListener('click', () => {
      closeResetModal();
      resetBtn?.focus();
    });

    resetModal?.addEventListener('click', (e) => {
      if (e.target === resetModal) {
        closeResetModal();
        resetBtn?.focus();
      }
    });

    toggle?.addEventListener('change', () => {
      const status = engine.getStatus();
      setStatusLine('encryption-settings-status', '');

      if (!status.encryption_enabled) {
        closeDisableForm();
        if (enableForm) enableForm.hidden = !toggle.checked;
        if (toggle.checked) enablePass?.focus();
      } else {
        // Keep checkbox checked until user confirms current password to disable encryption
        toggle.checked = true;
        closeEnableForm();
        if (status.unlocked) {
          if (disableForm) disableForm.hidden = false;
          disablePass?.focus();
        }
      }
    });

    cancelEnableBtn?.addEventListener('click', () => {
      closeEnableForm();
      if (toggle) toggle.checked = false;
      setStatusLine('encryption-settings-status', '');
    });

    cancelDisableBtn?.addEventListener('click', () => {
      closeDisableForm();
      if (toggle) toggle.checked = true;
      setStatusLine('encryption-settings-status', '');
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
      setStatusLine('encryption-settings-status', '');
      pendingEncryptionPassphrase = p1;
      if (warningModal) {
        warningModal.hidden = false;
        confirmEnableBtn?.focus();
      }
    });

    confirmEnableBtn?.addEventListener('click', () => {
      if (!pendingEncryptionPassphrase) {
        closeWarningModal();
        return;
      }
      const passphrase = pendingEncryptionPassphrase;
      try {
        engine.enableEncryption(passphrase);
        closeEnableForm();
        setStatusLine('encryption-settings-status', '');
        refreshState();
      } catch (err) {
        closeWarningModal();
        setStatusLine('encryption-settings-status', err.message, 'error');
      }
    });

    cancelWarningBtn?.addEventListener('click', () => {
      closeWarningModal();
      enableSubmitBtn?.focus();
    });

    warningModal?.addEventListener('click', (e) => {
      if (e.target === warningModal) {
        closeWarningModal();
        enableSubmitBtn?.focus();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && warningModal && !warningModal.hidden) {
        e.preventDefault();
        closeWarningModal();
        enableSubmitBtn?.focus();
      } else if (e.key === 'Escape' && resetModal && !resetModal.hidden) {
        e.preventDefault();
        closeResetModal();
        resetBtn?.focus();
      }
    });

    disableForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const pass = disablePass?.value || '';
      try {
        engine.disableEncryption(pass);
        closeDisableForm();
        setStatusLine('encryption-settings-status', 'Encryption disabled. Data decrypted to local storage.', 'success');
        refreshState();
      } catch (err) {
        setStatusLine('encryption-settings-status', err.message, 'error');
        disablePass?.select();
      }
    });
  }

  function initMobileLayout() {
    const mq = window.matchMedia('(max-width: 760px)');
    const toolbar = document.getElementById('add-todo-form');
    const addBtn = document.getElementById('add-todo-btn');
    const footerRow = document.querySelector('.app-footer-row');
    const encryptLabel = document.querySelector('.encrypt-toggle-label');
    if (!toolbar || !addBtn || !footerRow || !encryptLabel) return;

    const syncPosition = () => {
      if (mq.matches) {
        if (encryptLabel.parentElement !== toolbar) {
          addBtn.after(encryptLabel);
        }
      } else if (encryptLabel.parentElement !== footerRow) {
        footerRow.appendChild(encryptLabel);
      }
      renderTodoList();
    };

    syncPosition();
    mq.addEventListener('change', syncPosition);
  }

  // --- Bootstrap ---

  document.addEventListener('DOMContentLoaded', () => {
    try {
      window.history.replaceState({ rctodoFolderId: null }, '');
    } catch {
      // Ignore history restrictions in constrained contexts
    }

    const backLink = document.querySelector('.app-back-link');
    backLink?.addEventListener('click', (e) => {
      if (appState.status.unlocked && activeFolderId !== null) {
        e.preventDefault();
        goUpOneFolder();
      }
    });

    window.addEventListener('popstate', (e) => {
      if (!appState.status.unlocked) return;
      if (e.state && Object.prototype.hasOwnProperty.call(e.state, 'rctodoFolderId')) {
        const targetId = e.state.rctodoFolderId;
        const exists = targetId && appState.folders.some(f => f.id === targetId);
        openFolder(exists ? targetId : null, { pushHistory: false });
      } else if (activeFolderId !== null) {
        const currentFolder = appState.folders.find(f => f.id === activeFolderId);
        openFolder(currentFolder ? (currentFolder.parent_id || null) : null, { pushHistory: false });
      }
    });

    initMobileLayout();
    initTodoControls();
    initVaultAndEncryptionControls();
    refreshState();
  });
})();
