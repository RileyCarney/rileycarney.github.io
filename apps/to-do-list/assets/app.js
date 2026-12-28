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
  let searchQuery = '';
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

  function createPlusIconSvg() {
    return createSvgIcon(
      '0 0 24 24',
      14,
      14,
      [{ d: 'M12 5v14M5 12h14', strokeWidth: '2.2' }],
      'inline-return-icon'
    );
  }

  function createReturnArrowSvg() {
    return createSvgIcon(
      '0 0 24 24',
      14,
      14,
      [
        { d: 'M9 10l-5 5 5 5', strokeWidth: '2' },
        { d: 'M20 4v7a4 4 0 0 1-4 4H4', strokeWidth: '2' }
      ],
      'inline-return-icon'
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

  function isFolderInSubtree(folderId, ancestorId) {
    if (ancestorId === null) return true;
    if (!folderId) return false;
    const byId = new Map(appState.folders.map(f => [f.id, f]));
    const seen = new Set();
    let currId = folderId;
    while (currId && byId.has(currId) && !seen.has(currId)) {
      if (currId === ancestorId) return true;
      seen.add(currId);
      currId = byId.get(currId).parent_id || null;
    }
    return false;
  }

  function syncSearchUI() {
    const input = document.getElementById('todo-search-input');
    const clearBtn = document.getElementById('todo-search-clear-btn');
    const modalInput = document.getElementById('search-modal-input');
    const modalClearBtn = document.getElementById('search-modal-clear-btn');
    const mobileSearchBtn = document.getElementById('mobile-search-btn');
    const hasText = searchQuery.length > 0;
    const hasActiveQuery = searchQuery.trim().length > 0;
    if (input && input.value !== searchQuery) input.value = searchQuery;
    if (modalInput && modalInput.value !== searchQuery) modalInput.value = searchQuery;
    if (clearBtn) clearBtn.hidden = !hasText;
    if (modalClearBtn) modalClearBtn.hidden = false;
    if (mobileSearchBtn) mobileSearchBtn.classList.toggle('has-query', hasActiveQuery);
  }

  function clearSearch() {
    searchQuery = '';
    syncSearchUI();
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
    const searchWrap = document.getElementById('todo-search-wrap');
    const mobileSearchBtn = document.getElementById('mobile-search-btn');
    const searchModal = document.getElementById('search-modal');
    const mobileLockActions = document.getElementById('mobile-lock-actions');
    if (unlockPanel) unlockPanel.hidden = isUnlocked;
    if (todoBoard) todoBoard.hidden = !isUnlocked;
    if (countsEl) countsEl.hidden = !isUnlocked;
    if (searchWrap) searchWrap.hidden = !isUnlocked;
    if (mobileSearchBtn) mobileSearchBtn.hidden = !isUnlocked;
    if (searchModal && !isUnlocked) searchModal.hidden = true;
    if (mobileLockActions) mobileLockActions.hidden = !isUnlocked;

    // Lock control in header
    const lockBtn = document.getElementById('lock-vault-btn');
    if (lockBtn) lockBtn.hidden = !(isEncrypted && isUnlocked);

    // Header encryption toggle & inline password forms
    const toggle = document.getElementById('setting-encryption-toggle');
    const enableModal = document.getElementById('enable-encryption-modal');
    const disableModal = document.getElementById('disable-encryption-modal');

    if (toggle) {
      toggle.checked = isEncrypted;
      toggle.disabled = isEncrypted && !isUnlocked;
      const toggleLabel = toggle.closest('.encrypt-toggle-label');
      if (toggleLabel) {
        toggleLabel.title = (isEncrypted && status.kem)
          ? ('Encrypted with ' + status.kem + (status.version >= 4 ? ' + HKDF-SHA256' : '') + ' + AES-256-GCM')
          : 'Encrypt my information';
      }
    }

    if (!isUnlocked) {
      if (enableModal) enableModal.hidden = true;
      if (disableModal) disableModal.hidden = true;
    } else if (!isEncrypted) {
      if (disableModal) disableModal.hidden = true;
    } else {
      if (enableModal) enableModal.hidden = true;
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

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const isSearching = normalizedQuery.length > 0;

    const visibleFolders = isSearching
      ? appState.folders.filter(f =>
          isFolderInSubtree(f.parent_id || null, activeFolderId) &&
          String(f.name || '').toLowerCase().includes(normalizedQuery)
        )
      : appState.folders.filter(f => (f.parent_id || null) === activeFolderId);

    const visibleTodos = isSearching
      ? appState.todos.filter(t =>
          isFolderInSubtree(t.folder_id || null, activeFolderId) &&
          String(t.text || '').toLowerCase().includes(normalizedQuery)
        )
      : appState.todos.filter(t => (t.folder_id || null) === activeFolderId);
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
        deleteBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (directTodoCount > 0 || directSubfolderCount > 0) {
            const parentLabel = currentFolder ? `/${currentFolder.path}` : '/';
            const confirmed = await window.RCDialog.confirm(
              `Delete folder "${folder.name}"? Its items and subfolders will be moved to ${parentLabel}.`,
              { title: 'Delete Folder', okText: 'Delete', danger: true }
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
        emptyEl.textContent = '';
        if (isSearching) {
          emptyEl.textContent = `No matches for "${searchQuery.trim()}".`;
        } else if (currentFolder) {
          emptyEl.textContent = `No items in "${currentFolder.name}" yet. Add a to-do above or create a subfolder.`;
        } else if (isMobile) {
          emptyEl.append('No items yet.');
          emptyEl.appendChild(document.createElement('br'));
          emptyEl.append('Type and click ');
          emptyEl.appendChild(createPlusIconSvg());
          emptyEl.append(', or press ');
          emptyEl.appendChild(createReturnArrowSvg());
          emptyEl.append(' to add one');
        } else {
          emptyEl.textContent = 'No items yet, type above and click + to add one';
        }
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
        if (isSearching && (todo.folder_id || null) !== activeFolderId && todo.folder_path) {
          const badge = document.createElement('span');
          badge.className = 'todo-folder-badge';
          badge.textContent = `/${todo.folder_path}`;
          badge.title = `/${todo.folder_path}`;
          textWrap.appendChild(badge);
        }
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
    const addFolderModal = document.getElementById('add-folder-modal');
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
      if (!addFolderModal || !toggleFolderBtn) return;
      addFolderModal.hidden = !open;
      toggleFolderBtn.setAttribute('aria-expanded', String(open));
      setStatusLine('add-folder-status', '');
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
      setFolderFormOpen(Boolean(addFolderModal?.hidden));
    });

    cancelFolderBtn?.addEventListener('click', () => {
      setFolderFormOpen(false);
    });

    addFolderModal?.addEventListener('click', (e) => {
      if (e.target === addFolderModal) {
        setFolderFormOpen(false);
      }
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
        setStatusLine('add-folder-status', 'Enter a folder name before creating.', 'error');
        newFolderInput?.focus();
        return;
      }
      try {
        const created = engine.createFolder({ name, parent_id: activeFolderId });
        setFolderFormOpen(false);
        setStatusLine('todo-status-line', `Created folder "${created.name}".`, 'success');
        refreshState();
      } catch (err) {
        setStatusLine('add-folder-status', err.message, 'error');
      }
    });

    trashBtn?.addEventListener('click', async () => {
      const normalizedQuery = searchQuery.trim().toLowerCase();
      const isSearching = normalizedQuery.length > 0;
      const visibleFolders = isSearching
        ? appState.folders.filter(f =>
            isFolderInSubtree(f.parent_id || null, activeFolderId) &&
            String(f.name || '').toLowerCase().includes(normalizedQuery)
          )
        : appState.folders.filter(f => (f.parent_id || null) === activeFolderId);
      const selectedVisibleFolders = visibleFolders.filter(f => selectedFolderIds.has(f.id));
      const completedVisibleTodos = isSearching
        ? appState.todos.filter(t =>
            t.completed &&
            isFolderInSubtree(t.folder_id || null, activeFolderId) &&
            String(t.text || '').toLowerCase().includes(normalizedQuery)
          )
        : appState.todos.filter(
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
          const confirmed = await window.RCDialog.confirm(
            `Delete ${selectedVisibleFolders.length} selected folder${selectedVisibleFolders.length === 1 ? '' : 's'}? Any items and subfolders inside will be moved to ${parentLabel}.`,
            { title: 'Delete Folders', okText: 'Delete', danger: true }
          );
          if (!confirmed) return;
        }
      }

      try {
        // Delete completed todos first so promoted children from deleted folders aren't swept up
        let deletedTodos = 0;
        if (isSearching) {
          for (const t of completedVisibleTodos) {
            engine.deleteTodo(t.id);
            deletedTodos += 1;
          }
        } else {
          const res = engine.deleteCompleted({ folder_id: activeFolderId || 'root' });
          deletedTodos = res.deleted_count;
        }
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
        if (deletedTodos > 0) {
          parts.push(`${deletedTodos} item${deletedTodos === 1 ? '' : 's'}`);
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
      if (document.querySelector('.modal-backdrop:not([hidden])')) return;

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
    const enableModal = document.getElementById('enable-encryption-modal');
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
    const disableModal = document.getElementById('disable-encryption-modal');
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

    const syncEnablePasswordValidation = () => {
      const p1 = enablePass?.value || '';
      const p2 = enableConfirm?.value || '';
      const hasConfirm = p2.length > 0;
      const isMismatch = hasConfirm && p1 !== p2;
      const isMatch = p1.length >= 8 && p1 === p2;

      if (enableConfirm) {
        enableConfirm.classList.toggle('is-invalid', isMismatch);
        enableConfirm.classList.toggle('is-valid', isMatch);
        if (isMismatch) {
          enableConfirm.setAttribute('aria-invalid', 'true');
        } else {
          enableConfirm.removeAttribute('aria-invalid');
        }
      }

      if (enableSubmitBtn) enableSubmitBtn.disabled = !isMatch;

      if (isMismatch) {
        setStatusLine('enable-encryption-status', 'Passwords do not match.', 'error');
      } else if (isMatch) {
        setStatusLine('enable-encryption-status', 'Passwords match.', 'success');
      } else if (hasConfirm && p1.length < 8) {
        setStatusLine('enable-encryption-status', 'Password must be at least 8 characters long.', 'error');
      } else {
        setStatusLine('enable-encryption-status', '');
      }
    };

    const reportEnablePasswordError = () => {
      const p1 = enablePass?.value || '';
      const p2 = enableConfirm?.value || '';
      if (p1.length < 8) {
        setStatusLine('enable-encryption-status', 'Password must be at least 8 characters long.', 'error');
        enablePass?.focus();
        return false;
      }
      if (p1 !== p2) {
        setStatusLine('enable-encryption-status', 'Passwords do not match.', 'error');
        enableConfirm?.focus();
        return false;
      }
      return true;
    };

    const closeEnableForm = () => {
      closeWarningModal();
      if (enableModal) enableModal.hidden = true;
      if (enablePass) enablePass.value = '';
      if (enableConfirm) enableConfirm.value = '';
      syncEnablePasswordValidation();
    };

    const closeDisableForm = () => {
      if (disableModal) disableModal.hidden = true;
      if (disablePass) disablePass.value = '';
      setStatusLine('disable-encryption-status', '');
    };

    lockBtn?.addEventListener('click', () => {
      engine.lock();
      activeFolderId = null;
      editingTodoId = null;
      movingTodoId = null;
      selectedFolderIds.clear();
      clearSearch();
      const hotkeysModal = document.getElementById('hotkeys-modal');
      if (hotkeysModal) hotkeysModal.hidden = true;
      const addFolderModal = document.getElementById('add-folder-modal');
      if (addFolderModal) addFolderModal.hidden = true;
      const toggleFolderBtn = document.getElementById('toggle-folder-form-btn');
      if (toggleFolderBtn) toggleFolderBtn.setAttribute('aria-expanded', 'false');
      const downloadMenu = document.getElementById('download-menu');
      const downloadBtn = document.getElementById('download-menu-btn');
      if (downloadMenu) downloadMenu.hidden = true;
      if (downloadBtn) downloadBtn.setAttribute('aria-expanded', 'false');
      closeEnableForm();
      closeDisableForm();
      setStatusLine('unlock-status', '');
      setStatusLine('encryption-settings-status', '');
      refreshState();
      document.getElementById('unlock-passphrase')?.focus();
    });

    unlockForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!unlockInput) return;
      const passphrase = unlockInput.value;
      const submitBtn = unlockForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      setStatusLine('unlock-status', 'Logging in...');
      try {
        await engine.unlockAsync(passphrase);
        unlockInput.value = '';
        setStatusLine('unlock-status', '');
        setStatusLine('encryption-settings-status', '');
        refreshState();
      } catch (err) {
        setStatusLine('unlock-status', err.message, 'error');
        unlockInput.select();
      } finally {
        if (submitBtn) submitBtn.disabled = false;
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
      clearSearch();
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
        if (enableModal) enableModal.hidden = !toggle.checked;
        syncEnablePasswordValidation();
        if (toggle.checked) enablePass?.focus();
      } else {
        // Keep checkbox checked until user confirms current password to disable encryption
        toggle.checked = true;
        closeEnableForm();
        if (status.unlocked) {
          if (disableModal) disableModal.hidden = false;
          setStatusLine('disable-encryption-status', '');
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

    enableModal?.addEventListener('click', (e) => {
      if (e.target === enableModal) {
        closeEnableForm();
        if (toggle) toggle.checked = false;
        setStatusLine('encryption-settings-status', '');
      }
    });

    syncEnablePasswordValidation();

    [enablePass, enableConfirm].forEach((input) => {
      input?.addEventListener('input', syncEnablePasswordValidation);
      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && enableSubmitBtn?.disabled) {
          e.preventDefault();
          reportEnablePasswordError();
        }
      });
    });

    enableForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!reportEnablePasswordError()) return;
      const p1 = enablePass?.value || '';
      setStatusLine('enable-encryption-status', '');
      pendingEncryptionPassphrase = p1;
      if (warningModal) {
        warningModal.hidden = false;
        confirmEnableBtn?.focus();
      }
    });

    confirmEnableBtn?.addEventListener('click', async () => {
      if (!pendingEncryptionPassphrase) {
        closeWarningModal();
        return;
      }
      const passphrase = pendingEncryptionPassphrase;
      confirmEnableBtn.disabled = true;
      setStatusLine('enable-encryption-status', 'Logging in...');
      try {
        await engine.enableEncryptionAsync(passphrase);
        closeEnableForm();
        setStatusLine('encryption-settings-status', '');
        refreshState();
      } catch (err) {
        closeWarningModal();
        setStatusLine('encryption-settings-status', err.message, 'error');
      } finally {
        confirmEnableBtn.disabled = false;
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
      } else if (e.key === 'Escape' && enableModal && !enableModal.hidden) {
        e.preventDefault();
        closeEnableForm();
        if (toggle) toggle.checked = false;
        setStatusLine('encryption-settings-status', '');
      } else if (e.key === 'Escape' && disableModal && !disableModal.hidden) {
        e.preventDefault();
        closeDisableForm();
        if (toggle) toggle.checked = true;
        setStatusLine('encryption-settings-status', '');
      } else if (e.key === 'Escape' && resetModal && !resetModal.hidden) {
        e.preventDefault();
        closeResetModal();
        resetBtn?.focus();
      }
    });

    disableModal?.addEventListener('click', (e) => {
      if (e.target === disableModal) {
        closeDisableForm();
        if (toggle) toggle.checked = true;
        setStatusLine('encryption-settings-status', '');
      }
    });

    disableForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pass = disablePass?.value || '';
      const submitBtn = disableForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      setStatusLine('disable-encryption-status', 'Logging in...');
      try {
        await engine.disableEncryptionAsync(pass);
        closeDisableForm();
        setStatusLine('encryption-settings-status', 'Encryption disabled. Data decrypted to local storage.', 'success');
        refreshState();
      } catch (err) {
        setStatusLine('disable-encryption-status', err.message, 'error');
        disablePass?.select();
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  function initDownloadControls() {
    const wrap = document.getElementById('download-menu-wrap');
    const btn = document.getElementById('download-menu-btn');
    const menu = document.getElementById('download-menu');
    if (!wrap || !btn || !menu) return;

    const closeMenu = () => {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    };

    const toggleMenu = () => {
      const nextOpen = menu.hidden;
      menu.hidden = !nextOpen;
      btn.setAttribute('aria-expanded', String(nextOpen));
    };

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMenu();
    });

    menu.addEventListener('click', (e) => {
      const item = e.target.closest('.download-menu-item');
      if (!item) return;
      const format = item.getAttribute('data-format');
      closeMenu();
      if (!appState.status.unlocked) return;
      try {
        exportTodos(format);
      } catch (err) {
        setStatusLine('todo-status-line', err.message || 'Export failed.', 'error');
      }
    });

    document.addEventListener('click', (e) => {
      if (!menu.hidden && !wrap.contains(e.target)) {
        closeMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        e.preventDefault();
        closeMenu();
        btn.focus();
      }
    });
  }

  function buildExportGroups() {
    const folderPathById = new Map();
    const getPath = (folderId) => {
      if (!folderId) return '';
      if (folderPathById.has(folderId)) return folderPathById.get(folderId);
      const folder = appState.folders.find(f => f.id === folderId);
      if (!folder) return '';
      const parentPath = folder.parent_id ? getPath(folder.parent_id) : '';
      const fullPath = parentPath ? `${parentPath} / ${folder.name}` : folder.name;
      folderPathById.set(folderId, fullPath);
      return fullPath;
    };

    const groups = new Map();
    groups.set('', []);

    for (const folder of appState.folders) {
      const path = getPath(folder.id);
      if (path && !groups.has(path)) {
        groups.set(path, []);
      }
    }

    for (const todo of appState.todos) {
      const path = todo.folder_id ? getPath(todo.folder_id) : '';
      if (!groups.has(path)) groups.set(path, []);
      groups.get(path).push(todo);
    }

    const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
      if (a === '') return -1;
      if (b === '') return 1;
      return a.localeCompare(b);
    });

    return sortedKeys
      .map(path => ({ path, items: groups.get(path) }))
      .filter(group => group.path === '' ? group.items.length > 0 : true);
  }

  function triggerBlobDownload(content, filename, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function escapeCsvCell(value) {
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function sanitizePdfText(text) {
    return String(text ?? '')
      .replace(/[^\x20-\x7E]/g, (ch) => {
        if (ch === '\u2013' || ch === '\u2014') return '-';
        if (ch === '\u2018' || ch === '\u2019') return "'";
        if (ch === '\u201C' || ch === '\u201D') return '"';
        if (ch === '\u2026') return '...';
        return '?';
      })
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function wrapLine(text, maxChars) {
    const str = String(text ?? '');
    if (str.length <= maxChars) return [str];
    const words = str.split(/\s+/);
    const lines = [];
    let current = '';
    for (const word of words) {
      if (!current) {
        if (word.length <= maxChars) {
          current = word;
        } else {
          let rest = word;
          while (rest.length > maxChars) {
            lines.push(rest.slice(0, maxChars));
            rest = rest.slice(maxChars);
          }
          current = rest;
        }
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        lines.push(current);
        if (word.length <= maxChars) {
          current = word;
        } else {
          let rest = word;
          while (rest.length > maxChars) {
            lines.push(rest.slice(0, maxChars));
            rest = rest.slice(maxChars);
          }
          current = rest;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function buildMinimalPdf(groups) {
    const lines = [];
    lines.push({ text: 'To Do', size: 18, bold: true, spaceAfter: 10 });

    if (groups.length === 0) {
      lines.push({ text: 'No to-do items.', size: 11, bold: false, spaceAfter: 6 });
    } else {
      for (const group of groups) {
        if (group.path) {
          lines.push({ text: '', size: 6, bold: false, spaceAfter: 4 });
          for (const wrapped of wrapLine(group.path, 72)) {
            lines.push({ text: wrapped, size: 13, bold: true, spaceAfter: 4 });
          }
        }
        if (group.items.length === 0) {
          lines.push({ text: '  (empty)', size: 10, bold: false, spaceAfter: 4 });
        } else {
          for (const item of group.items) {
            const prefix = item.completed ? '[x] ' : '[ ] ';
            const wrapped = wrapLine(prefix + item.text, 86);
            wrapped.forEach((w, idx) => {
              lines.push({
                text: idx === 0 ? w : `    ${w}`,
                size: 11,
                bold: false,
                spaceAfter: 4
              });
            });
          }
        }
      }
    }

    const pageWidth = 612;
    const pageHeight = 792;
    const marginX = 50;
    const marginTop = 56;
    const marginBottom = 50;
    const usableBottom = marginBottom;

    const pages = [];
    let currentOps = [];
    let y = pageHeight - marginTop;

    for (const line of lines) {
      const step = line.size + line.spaceAfter;
      if (y - line.size < usableBottom) {
        pages.push(currentOps.join('\n'));
        currentOps = [];
        y = pageHeight - marginTop;
      }
      if (line.text) {
        const fontRef = line.bold ? '/F2' : '/F1';
        currentOps.push(
          `BT ${fontRef} ${line.size} Tf 1 0 0 1 ${marginX} ${y.toFixed(1)} Tm (${sanitizePdfText(line.text)}) Tj ET`
        );
      }
      y -= step;
    }
    if (currentOps.length > 0 || pages.length === 0) {
      pages.push(currentOps.join('\n'));
    }

    // Object IDs: 1=Catalog, 2=Pages, 3=Helvetica, 4=Helvetica-Bold, then per page (content, page)
    const objects = [];
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');
    const pageObjIds = [];
    const firstDynamicId = 5;
    for (let i = 0; i < pages.length; i += 1) {
      pageObjIds.push(firstDynamicId + i * 2 + 1);
    }
    objects.push(`<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

    for (let i = 0; i < pages.length; i += 1) {
      const stream = pages[i];
      const contentObjId = firstDynamicId + i * 2;
      objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`
      );
    }

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return new Blob([pdf], { type: 'application/pdf' });
  }

  function exportTodos(format) {
    const groups = buildExportGroups();

    if (format === 'md') {
      const out = ['# To Do'];
      for (const group of groups) {
        if (group.path) {
          out.push('', `## ${group.path}`);
        } else {
          out.push('');
        }
        for (const item of group.items) {
          out.push(`- [${item.completed ? 'x' : ' '}] ${item.text}`);
        }
      }
      triggerBlobDownload(`${out.join('\n')}\n`, 'todo-list.md', 'text/markdown;charset=utf-8');
      setStatusLine('todo-status-line', 'Downloaded todo-list.md.', 'success');
      return;
    }

    if (format === 'csv') {
      const rows = ['folder,task,completed'];
      for (const group of groups) {
        for (const item of group.items) {
          rows.push([
            escapeCsvCell(group.path || '/'),
            escapeCsvCell(item.text),
            escapeCsvCell(item.completed ? 'true' : 'false')
          ].join(','));
        }
      }
      triggerBlobDownload(`${rows.join('\r\n')}\r\n`, 'todo-list.csv', 'text/csv;charset=utf-8');
      setStatusLine('todo-status-line', 'Downloaded todo-list.csv.', 'success');
      return;
    }

    if (format === 'pdf') {
      triggerBlobDownload(buildMinimalPdf(groups), 'todo-list.pdf', 'application/pdf');
      setStatusLine('todo-status-line', 'Downloaded todo-list.pdf.', 'success');
      return;
    }

    if (format === 'apple-notes') {
      const out = ['To Do'];
      for (const group of groups) {
        out.push('');
        if (group.path) {
          out.push(group.path);
        }
        for (const item of group.items) {
          out.push(`${item.completed ? '\u2611' : '\u2610'} ${item.text}`);
        }
      }
      triggerBlobDownload(`${out.join('\n')}\n`, 'todo-list-apple-notes.txt', 'text/plain;charset=utf-8');
      setStatusLine('todo-status-line', 'Downloaded todo-list-apple-notes.txt.', 'success');
    }
  }

  function initSearchControls() {
    const input = document.getElementById('todo-search-input');
    const clearBtn = document.getElementById('todo-search-clear-btn');
    const mobileBtn = document.getElementById('mobile-search-btn');
    const modal = document.getElementById('search-modal');
    const modalForm = document.getElementById('search-modal-form');
    const modalInput = document.getElementById('search-modal-input');
    const modalClearBtn = document.getElementById('search-modal-clear-btn');

    const closeModal = () => {
      if (!modal || modal.hidden) return;
      modal.hidden = true;
      mobileBtn?.focus();
    };

    const openModal = () => {
      if (!modal || !appState.status.unlocked) return;
      syncSearchUI();
      modal.hidden = false;
      modalInput?.focus();
      modalInput?.select();
    };

    if (input) {
      input.addEventListener('input', () => {
        searchQuery = input.value;
        syncSearchUI();
        renderTodoList();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (input.value.length > 0) {
            clearSearch();
            renderTodoList();
          } else {
            input.blur();
          }
        }
      });
    }

    clearBtn?.addEventListener('click', () => {
      clearSearch();
      renderTodoList();
      input?.focus();
    });

    mobileBtn?.addEventListener('click', openModal);

    modalInput?.addEventListener('input', () => {
      searchQuery = modalInput.value;
      syncSearchUI();
      renderTodoList();
    });

    modalInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal();
      }
    });

    modalClearBtn?.addEventListener('click', () => {
      clearSearch();
      renderTodoList();
      modalInput?.focus();
    });

    modalForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      closeModal();
    });

    modal?.addEventListener('click', (e) => {
      if (e.target === modal) {
        closeModal();
      }
    });
  }

  function initMobileLayout() {
    const mq = window.matchMedia('(max-width: 760px)');
    const mobileActions = document.getElementById('mobile-lock-actions');
    const metaRow = document.getElementById('todo-meta-row');
    const toolbar = document.getElementById('add-todo-form');
    const countsEl = document.getElementById('todo-counts');
    const searchWrap = document.getElementById('todo-search-wrap');
    const mobileSearchBtn = document.getElementById('mobile-search-btn');
    const searchModal = document.getElementById('search-modal');
    const toggleFolderBtn = document.getElementById('toggle-folder-form-btn');
    const lockBtn = document.getElementById('lock-vault-btn');
    const downloadWrap = document.getElementById('download-menu-wrap');
    const trashBtn = document.getElementById('trash-todos-btn');
    const footerRow = document.querySelector('.app-footer-row');
    const encryptLabel = document.querySelector('.encrypt-toggle-label');
    if (!mobileActions || !metaRow || !toolbar || !countsEl || !searchWrap || !mobileSearchBtn || !toggleFolderBtn || !lockBtn || !downloadWrap || !trashBtn || !footerRow || !encryptLabel) return;

    const syncPosition = () => {
      if (mq.matches) {
        if (countsEl.parentElement !== mobileActions) {
          mobileActions.prepend(countsEl);
        }
        if (mobileSearchBtn.parentElement !== mobileActions) {
          countsEl.after(mobileSearchBtn);
        }
        if (downloadWrap.parentElement !== mobileActions) {
          mobileActions.appendChild(downloadWrap);
        }
        if (lockBtn.parentElement !== mobileActions) {
          mobileActions.appendChild(lockBtn);
        }
        if (encryptLabel.parentElement !== mobileActions) {
          mobileActions.appendChild(encryptLabel);
        }
      } else {
        if (searchModal && !searchModal.hidden) {
          searchModal.hidden = true;
        }
        if (countsEl.parentElement !== metaRow) {
          metaRow.prepend(countsEl);
        }
        if (searchWrap.parentElement !== metaRow) {
          countsEl.after(searchWrap);
        }
        if (mobileSearchBtn.parentElement !== metaRow) {
          searchWrap.after(mobileSearchBtn);
        }
        if (lockBtn.parentElement !== toggleFolderBtn.parentElement) {
          toggleFolderBtn.after(lockBtn);
        }
        if (downloadWrap.parentElement !== trashBtn.parentElement) {
          trashBtn.before(downloadWrap);
        }
        if (encryptLabel.parentElement !== footerRow) {
          footerRow.appendChild(encryptLabel);
        }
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
    initSearchControls();
    initDownloadControls();
    initTodoControls();
    initVaultAndEncryptionControls();
    refreshState();

    window.addEventListener('carnsi:auth-changed', function (ev) {
      const authed = Boolean(ev && ev.detail && ev.detail.authenticated);
      if (!authed) {
        try { if (typeof engine !== 'undefined' && engine && typeof engine.lock === 'function') engine.lock(); } catch (_e) { /* ignore */ }
      }
      refreshState();
    });
  });
})();
