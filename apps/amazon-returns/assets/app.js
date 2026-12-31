/* Amazon Returns — UI Controller */
(function () {
  'use strict';

  const IO = window.AmazonReturnsIO;
  const DB = window.AmazonReturnsDB;

  const state = {
    items: [],
    orders: [],
    orderGroups: [],
    returnTypes: [],
    nextItemId: 1,
    removeMode: false,
    searchQuery: '',
    selectedItemIds: new Set(),
    selectedOrderIds: new Set(),
    collapsedGroups: new Set(),
    collapsedOrderGroups: new Set(),
    editingOrderGroupId: null,
    editingItemId: null,
    draftImageBlob: null,
    draftImageChanged: false,
    draftNeedsLabel: true,
    draftImageUrl: null,
    thumbUrls: [],
    lightboxUrl: null,
    wakeLock: null,
    confirmAction: null,
    zoom: 1,
    panX: 0,
    panY: 0,
    activePointers: new Map(),
    dragStart: null,
    pinchStart: null
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (Array.isArray(children)) {
      for (const c of children) {
        if (c !== null && c !== undefined && c !== false) node.appendChild(c);
      }
    }
    return node;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    return node;
  }

  function makeChevronSvg() {
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'square', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M6 9l6 6 6-6' }));
    return svg;
  }

  function makeTrashSvg() {
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'square', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13' }));
    return svg;
  }

  function makeEditSvg() {
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'square', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M4 20h4l10.5-10.5-4-4L4 16v4z' }));
    svg.appendChild(svgEl('path', { d: 'M13.5 6.5l4 4' }));
    return svg;
  }

  function makeQrPlaceholderSvg() {
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'square', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('rect', { x: 3, y: 3, width: 7, height: 7 }));
    svg.appendChild(svgEl('rect', { x: 14, y: 3, width: 7, height: 7 }));
    svg.appendChild(svgEl('rect', { x: 3, y: 14, width: 7, height: 7 }));
    svg.appendChild(svgEl('path', { d: 'M14 14h3v3h-3zM18 18h3v3h-3z' }));
    return svg;
  }

  function revokeThumbUrls() {
    for (const url of state.thumbUrls) {
      URL.revokeObjectURL(url);
    }
    state.thumbUrls = [];
  }

  function revokeDraftUrl() {
    if (state.draftImageUrl) {
      URL.revokeObjectURL(state.draftImageUrl);
      state.draftImageUrl = null;
    }
  }

  function showBanner(msg, kind) {
    const banner = $('status-banner');
    $('status-banner-text').textContent = msg;
    banner.className = 'status-banner' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    banner.hidden = false;
  }

  function hideBanner() {
    $('status-banner').hidden = true;
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getTypeName(typeId) {
    const found = state.returnTypes.find((t) => t.id === typeId);
    return found ? found.name : 'Unknown';
  }

  function tokenizeQuery(raw) {
    if (typeof raw !== 'string') return [];
    return raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
  }

  function orderGroupMatchesTokens(group, tokens) {
    if (tokens.length === 0) return true;
    const hay = String(group.name || '').toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  }

  function orderMatchesTokens(order, tokens) {
    if (tokens.length === 0) return true;
    const hay = [
      String(order.orderId || ''),
      String(order.placedDate || '')
    ].join(' ').toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  }

  function itemMatchesTokens(item, tokens, orderDate) {
    if (tokens.length === 0) return true;
    const parts = [
      String(item.id ?? ''),
      `#${item.id ?? ''}`,
      `return #${item.id ?? ''}`,
      item.title || '',
      item.asin || '',
      item.orderId || '',
      orderDate || '',
      item.productUrl || '',
      item.imageUrl || '',
      item.imageType || '',
      item.image instanceof Blob ? `qr ${item.image.type || ''}` : '',
      getTypeName(item.returnTypeId),
      item.needsLabel ? 'label needed' : 'no label',
      item.quantity ? `qty ${item.quantity}` : ''
    ];
    const hay = parts.join(' ').toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  }

  function getVisibleItems() {
    const tokens = tokenizeQuery(state.searchQuery);
    if (tokens.length === 0) return state.items;

    const orderSet = new Set(state.orders.map((o) => o.orderId));
    const grouped = new Map();
    for (const o of state.orders) {
      grouped.set(o.orderId, []);
    }
    const unassigned = [];
    for (const it of state.items) {
      if (it.orderId && orderSet.has(it.orderId)) {
        grouped.get(it.orderId).push(it);
      } else {
        unassigned.push(it);
      }
    }

    const visible = [];
    const groupById = new Map(state.orderGroups.map((g) => [g.id, g]));
    for (const o of state.orders) {
      const allGroupItems = grouped.get(o.orderId) || [];
      const parentGroup = o.groupId ? groupById.get(o.groupId) : null;
      const parentMatches = parentGroup ? orderGroupMatchesTokens(parentGroup, tokens) : false;
      if (parentMatches || orderMatchesTokens(o, tokens)) {
        visible.push(...allGroupItems);
      } else {
        for (const it of allGroupItems) {
          if (itemMatchesTokens(it, tokens, o.placedDate)) visible.push(it);
        }
      }
    }
    for (const it of unassigned) {
      if (itemMatchesTokens(it, tokens, '')) visible.push(it);
    }
    return visible;
  }

  function clearSearch(shouldFocus) {
    state.searchQuery = '';
    const input = $('search-input');
    if (input) input.value = '';
    const clearBtn = $('btn-search-clear');
    if (clearBtn) clearBtn.hidden = true;
    render();
    if (shouldFocus && input) input.focus();
  }

  function applyDbState(dbState) {
    state.items = dbState.items;
    state.orders = dbState.orders;
    state.orderGroups = Array.isArray(dbState.orderGroups) ? dbState.orderGroups : [];
    state.returnTypes = dbState.returnTypes;
    state.nextItemId = dbState.nextItemId;

    // Drop selections that no longer exist.
    const validIds = new Set(state.items.map((it) => it.id));
    for (const id of Array.from(state.selectedItemIds)) {
      if (!validIds.has(id)) state.selectedItemIds.delete(id);
    }
    const validOrderIds = new Set(state.orders.map((o) => o.orderId));
    for (const oid of Array.from(state.selectedOrderIds)) {
      if (!validOrderIds.has(oid)) state.selectedOrderIds.delete(oid);
    }

    render();
  }

  async function refresh() {
    const dbState = await DB.getAllState();
    applyDbState(dbState);
  }

  // Rendering main screen
  function render() {
    revokeThumbUrls();

    const total = state.items.length;
    const tokens = tokenizeQuery(state.searchQuery);
    const isSearching = tokens.length > 0;

    const clearBtn = $('btn-search-clear');
    if (clearBtn) clearBtn.hidden = !state.searchQuery;

    const removeBtn = $('btn-remove-mode');
    removeBtn.classList.toggle('btn-active', state.removeMode);
    removeBtn.setAttribute('aria-pressed', state.removeMode ? 'true' : 'false');

    const container = $('groups-container');
    container.textContent = '';

    if (state.items.length === 0 && state.orders.length === 0) {
      $('header-count').textContent = total === 1 ? '1 item' : `${total} items`;
      container.appendChild(el('div', { className: 'empty-state' }, [
        el('div', { className: 'empty-state-title', text: 'No return items yet' }),
        el('p', { text: 'Tap + Add Item to log an Amazon return with its QR code, return type, and order group.' }),
        el('button', { type: 'button', className: 'btn btn-primary', text: '+ Add First Item', onclick: () => openItemModal(null) })
      ]));
      updateRemoveFooter();
      return;
    }

    // Group items by orderId
    const orderSet = new Set(state.orders.map((o) => o.orderId));
    const grouped = new Map();
    for (const o of state.orders) {
      grouped.set(o.orderId, []);
    }
    const unassigned = [];
    for (const it of state.items) {
      if (it.orderId && orderSet.has(it.orderId)) {
        grouped.get(it.orderId).push(it);
      } else {
        unassigned.push(it);
      }
    }

    let renderedGroups = 0;
    let visibleItems = 0;

    // Partition orders into user-defined Order Groups and top-level ungrouped orders.
    const orderGroupMap = new Map(state.orderGroups.map((g) => [g.id, g]));
    const ordersByGroupId = new Map();
    for (const g of state.orderGroups) {
      ordersByGroupId.set(g.id, []);
    }
    const ungroupedOrders = [];
    for (const o of state.orders) {
      if (o.groupId && orderGroupMap.has(o.groupId)) {
        ordersByGroupId.get(o.groupId).push(o);
      } else {
        ungroupedOrders.push(o);
      }
    }

    for (const g of state.orderGroups) {
      const memberOrders = ordersByGroupId.get(g.id) || [];
      const groupEntries = [];
      let groupVisibleItemCount = 0;
      const groupNameMatches = isSearching && orderGroupMatchesTokens(g, tokens);

      for (const o of memberOrders) {
        const allGroupItems = grouped.get(o.orderId) || [];
        if (isSearching && !groupNameMatches) {
          const orderMatches = orderMatchesTokens(o, tokens);
          const matchingItems = allGroupItems.filter((it) => itemMatchesTokens(it, tokens, o.placedDate));
          if (!orderMatches && matchingItems.length === 0) continue;
          const displayItems = orderMatches ? allGroupItems : matchingItems;
          groupVisibleItemCount += displayItems.length;
          groupEntries.push({ order: o, displayItems, forceExpanded: true });
        } else {
          groupVisibleItemCount += allGroupItems.length;
          groupEntries.push({ order: o, displayItems: allGroupItems, forceExpanded: isSearching });
        }
      }

      if (isSearching && !groupNameMatches && groupEntries.length === 0) continue;
      visibleItems += groupVisibleItemCount;
      renderedGroups++;
      container.appendChild(renderOrderGroup(g, groupEntries, isSearching));
    }

    for (const o of ungroupedOrders) {
      const allGroupItems = grouped.get(o.orderId) || [];
      if (isSearching) {
        const orderMatches = orderMatchesTokens(o, tokens);
        const matchingItems = allGroupItems.filter((it) => itemMatchesTokens(it, tokens, o.placedDate));
        if (!orderMatches && matchingItems.length === 0) continue;
        const displayItems = orderMatches ? allGroupItems : matchingItems;
        visibleItems += displayItems.length;
        renderedGroups++;
        container.appendChild(renderGroup(o.orderId, o.orderId, displayItems, false, true, o.placedDate));
      } else {
        visibleItems += allGroupItems.length;
        renderedGroups++;
        container.appendChild(renderGroup(o.orderId, o.orderId, allGroupItems, false, false, o.placedDate));
      }
    }

    if (unassigned.length > 0) {
      const displayUnassigned = isSearching
        ? unassigned.filter((it) => itemMatchesTokens(it, tokens, ''))
        : unassigned;
      if (displayUnassigned.length > 0) {
        visibleItems += displayUnassigned.length;
        renderedGroups++;
        container.appendChild(renderGroup('__unassigned__', 'Unassigned', displayUnassigned, true, isSearching, ''));
      }
    }

    if (isSearching) {
      $('header-count').textContent = `${visibleItems} of ${total} items`;
      if (renderedGroups === 0) {
        container.appendChild(el('div', { className: 'empty-state' }, [
          el('div', { className: 'empty-state-title', text: 'No matching orders or items' }),
          el('p', { text: `No results found for "${state.searchQuery.trim()}". Try searching by order ID, item title, ASIN, return type, or label status.` }),
          el('button', { type: 'button', className: 'btn', text: 'Clear Search', onclick: () => clearSearch(true) })
        ]));
      }
    } else {
      $('header-count').textContent = total === 1 ? '1 item' : `${total} items`;
    }

    updateRemoveFooter();
  }

  function renderOrderGroup(group, orderEntries, forceExpanded) {
    const collapsed = !forceExpanded && state.collapsedOrderGroups.has(group.id);
    const superEl = el('section', { className: 'order-supergroup' + (collapsed ? ' is-collapsed' : '') });
    const allGroupItems = [];
    for (const entry of orderEntries) {
      allGroupItems.push(...entry.displayItems);
    }

    const headerLeftChildren = [];
    if (state.removeMode && allGroupItems.length > 0) {
      const allSelected = allGroupItems.every((it) => state.selectedItemIds.has(it.id));
      const someSelected = allGroupItems.some((it) => state.selectedItemIds.has(it.id));
      const selectAllCb = el('input', {
        type: 'checkbox',
        className: 'order-select-all',
        'aria-label': `Select all items in order group ${group.name}`,
        onchange: (e) => {
          if (e.target.checked) {
            allGroupItems.forEach((it) => state.selectedItemIds.add(it.id));
          } else {
            allGroupItems.forEach((it) => state.selectedItemIds.delete(it.id));
          }
          render();
        }
      });
      selectAllCb.checked = allSelected;
      selectAllCb.indeterminate = !allSelected && someSelected;
      headerLeftChildren.push(selectAllCb);
    }

    const orderCountLabel = orderEntries.length === 1 ? '1 order' : `${orderEntries.length} orders`;
    const toggleBtn = el('button', {
      type: 'button',
      className: 'order-toggle',
      'aria-expanded': collapsed ? 'false' : 'true',
      onclick: () => {
        if (state.collapsedOrderGroups.has(group.id)) state.collapsedOrderGroups.delete(group.id);
        else state.collapsedOrderGroups.add(group.id);
        render();
      }
    }, [
      el('span', { className: 'order-chevron' }, [makeChevronSvg()]),
      el('span', { className: 'order-supergroup-badge', text: 'Group' }),
      el('span', { className: 'order-supergroup-title', text: group.name }),
      el('span', { className: 'order-date', text: orderCountLabel }),
      el('span', { className: 'order-count', text: String(allGroupItems.length) })
    ]);
    headerLeftChildren.push(toggleBtn);

    const headerActions = [];
    if (!state.removeMode) {
      headerActions.push(el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon',
        title: `Edit order group ${group.name}`,
        'aria-label': `Edit order group ${group.name}`,
        onclick: () => openOrderGroupModal(group)
      }, [makeEditSvg()]));
      headerActions.push(el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon',
        title: `Ungroup and delete ${group.name}`,
        'aria-label': `Ungroup and delete ${group.name}`,
        onclick: () => promptDeleteOrderGroup(group, orderEntries.length)
      }, [makeTrashSvg()]));
    }

    superEl.appendChild(el('div', { className: 'order-supergroup-header' }, [
      el('div', { className: 'order-header-left' }, headerLeftChildren),
      headerActions.length > 0 ? el('div', { className: 'order-header-actions' }, headerActions) : null
    ]));

    if (!collapsed) {
      const childrenEl = el('div', { className: 'order-supergroup-children' });
      if (orderEntries.length === 0) {
        childrenEl.appendChild(el('div', { className: 'order-supergroup-empty', text: 'No orders in this group yet. Click the edit icon to assign orders.' }));
      } else {
        for (const entry of orderEntries) {
          childrenEl.appendChild(renderGroup(entry.order.orderId, entry.order.orderId, entry.displayItems, false, entry.forceExpanded, entry.order.placedDate));
        }
      }
      superEl.appendChild(childrenEl);
    }

    return superEl;
  }

  function updateOrderGroupButton() {
    const btn = $('btn-order-group');
    if (!btn) return;
    const span = btn.querySelector('span');
    const count = state.selectedOrderIds.size;
    if (span) {
      span.textContent = count > 0 ? `Order group (${count})` : 'Order group';
    }
    btn.classList.toggle('btn-order-selected', count > 0);
  }

  function renderGroup(groupKey, label, items, isUnassigned, forceExpanded, placedDate) {
    const collapsed = !forceExpanded && state.collapsedGroups.has(groupKey);
    const isOrderSelected = !isUnassigned && !state.removeMode && state.selectedOrderIds.has(groupKey);
    const groupEl = el('section', {
      className: 'order-group' + (collapsed ? ' is-collapsed' : '') + (isOrderSelected ? ' is-order-selected' : '')
    });

    const headerLeftChildren = [];
    if (state.removeMode && items.length > 0) {
      const allSelected = items.every((it) => state.selectedItemIds.has(it.id));
      const someSelected = items.some((it) => state.selectedItemIds.has(it.id));
      const selectAllCb = el('input', {
        type: 'checkbox',
        className: 'order-select-all',
        'aria-label': `Select all items in ${label}`,
        onchange: (e) => {
          if (e.target.checked) {
            items.forEach((it) => state.selectedItemIds.add(it.id));
          } else {
            items.forEach((it) => state.selectedItemIds.delete(it.id));
          }
          render();
        }
      });
      selectAllCb.checked = allSelected;
      selectAllCb.indeterminate = !allSelected && someSelected;
      headerLeftChildren.push(selectAllCb);
    } else if (!isUnassigned && !state.removeMode) {
      const orderCb = el('input', {
        type: 'checkbox',
        className: 'order-select-all',
        'aria-label': `Select order ${label}`,
        title: `Select order ${label}`,
        onchange: (e) => {
          if (e.target.checked) {
            state.selectedOrderIds.add(groupKey);
          } else {
            state.selectedOrderIds.delete(groupKey);
          }
          render();
        }
      });
      orderCb.checked = isOrderSelected;
      headerLeftChildren.push(orderCb);
    }

    const toggleBtn = el('button', {
      type: 'button',
      className: 'order-toggle',
      'aria-expanded': collapsed ? 'false' : 'true',
      onclick: () => {
        if (state.collapsedGroups.has(groupKey)) state.collapsedGroups.delete(groupKey);
        else state.collapsedGroups.add(groupKey);
        render();
      }
    }, [
      el('span', { className: 'order-chevron' }, [makeChevronSvg()]),
      el('span', { className: 'order-id-label' + (isUnassigned ? ' is-unassigned' : ''), text: label }),
      placedDate ? el('span', { className: 'order-date', text: placedDate }) : null,
      el('span', { className: 'order-count', text: String(items.length) })
    ]);
    headerLeftChildren.push(toggleBtn);

    const headerActions = [];
    if (!isUnassigned && !state.removeMode) {
      headerActions.push(el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon',
        title: `Delete order ${label}`,
        'aria-label': `Delete order ${label}`,
        onclick: () => promptDeleteOrder(label, items.length)
      }, [makeTrashSvg()]));
    }

    groupEl.appendChild(el('div', { className: 'order-header' }, [
      el('div', { className: 'order-header-left' }, headerLeftChildren),
      headerActions.length > 0 ? el('div', { className: 'order-header-actions' }, headerActions) : null
    ]));

    if (!collapsed) {
      const listEl = el('div', { className: 'order-items' });
      if (items.length === 0) {
        listEl.appendChild(el('div', { className: 'order-empty-note', text: 'No items in this order yet.' }));
      } else {
        for (const it of items) {
          listEl.appendChild(renderItemRow(it));
        }
      }
      groupEl.appendChild(listEl);
    }

    return groupEl;
  }

  function renderItemRow(item) {
    const selected = state.selectedItemIds.has(item.id);
    const row = el('div', { className: 'item-row' + (selected ? ' is-selected' : '') });

    if (state.removeMode) {
      const cb = el('input', {
        type: 'checkbox',
        className: 'item-checkbox',
        'aria-label': `Select return #${item.id}`,
        onchange: (e) => {
          if (e.target.checked) state.selectedItemIds.add(item.id);
          else state.selectedItemIds.delete(item.id);
          render();
        }
      });
      cb.checked = selected;
      row.appendChild(cb);
    }

    if (item.image instanceof Blob) {
      const url = URL.createObjectURL(item.image);
      state.thumbUrls.push(url);
      const img = el('img', { className: 'item-thumb-img', src: url, alt: `QR or photo for return #${item.id}` });
      row.appendChild(el('button', {
        type: 'button',
        className: 'item-thumb-btn',
        title: 'Open full-screen QR viewer',
        'aria-label': `Open picture for return #${item.id}`,
        onclick: () => openLightbox(item.image, `Return #${item.id}`)
      }, [img]));
    } else {
      row.appendChild(el('div', { className: 'item-thumb-btn is-empty', 'aria-hidden': 'true' }, [makeQrPlaceholderSvg()]));
    }

    const body = el('button', {
      type: 'button',
      className: 'item-body',
      onclick: () => {
        if (state.removeMode) {
          if (state.selectedItemIds.has(item.id)) state.selectedItemIds.delete(item.id);
          else state.selectedItemIds.add(item.id);
          render();
        } else {
          openItemModal(item);
        }
      }
    }, [
      el('div', { className: 'item-title-line' }, [
        el('span', { className: 'item-id', text: `Return #${item.id}` }),
        item.title ? el('span', { className: 'item-name', text: item.title, title: item.title }) : null
      ]),
      el('div', { className: 'item-tags' }, [
        el('span', { className: 'tag tag-type', text: getTypeName(item.returnTypeId) }),
        el('span', {
          className: 'tag ' + (item.needsLabel ? 'tag-label-yes' : 'tag-label-no'),
          text: item.needsLabel ? 'Label needed' : 'No label'
        }),
        item.quantity && item.quantity > 1 ? el('span', { className: 'tag', text: `Qty ${item.quantity}` }) : null,
        item.asin ? el('span', { className: 'tag', text: item.asin }) : null,
        item.image instanceof Blob ? el('span', { className: 'tag tag-qr', text: 'QR' }) : null
      ])
    ]);

    row.appendChild(body);
    return row;
  }

  function syncSelectAllCheckbox() {
    const cb = $('cb-select-all');
    const label = $('select-all-label');
    if (!cb) return;
    const isSearching = tokenizeQuery(state.searchQuery).length > 0;
    const tooltip = isSearching ? 'Select all filtered return items' : 'Select all return items';
    cb.setAttribute('aria-label', tooltip);
    if (label) label.title = tooltip;
    const visibleItems = getVisibleItems();
    if (visibleItems.length === 0) {
      cb.checked = false;
      cb.indeterminate = false;
      cb.disabled = true;
      if (label) label.classList.add('is-disabled');
      return;
    }
    cb.disabled = false;
    if (label) label.classList.remove('is-disabled');
    const allSelected = visibleItems.every((it) => state.selectedItemIds.has(it.id));
    const someSelected = visibleItems.some((it) => state.selectedItemIds.has(it.id));
    cb.checked = allSelected;
    cb.indeterminate = !allSelected && someSelected;
  }

  function updateRemoveFooter() {
    syncSelectAllCheckbox();
    updateOrderGroupButton();
    const footer = $('remove-footer');
    footer.hidden = !state.removeMode;
    if (!state.removeMode) return;
    const count = state.selectedItemIds.size;
    $('remove-selected-count').textContent = `${count} selected`;
    const confirmBtn = $('btn-remove-confirm');
    confirmBtn.textContent = `Delete ${count} selected`;
    confirmBtn.disabled = count === 0;
  }

  // Add / Edit Item Modal
  function populateTypeSelect(selectedId) {
    const sel = $('item-type-select');
    sel.textContent = '';
    for (const t of state.returnTypes) {
      const opt = el('option', { value: String(t.id), text: t.name });
      sel.appendChild(opt);
    }
    if (selectedId !== null && selectedId !== undefined && state.returnTypes.some((t) => t.id === selectedId)) {
      sel.value = String(selectedId);
    } else if (state.returnTypes.length > 0) {
      sel.value = String(state.returnTypes[0].id);
    }
  }

  function populateOrderSelect(selectedOrderId) {
    const sel = $('item-order-select');
    sel.textContent = '';
    sel.appendChild(el('option', { value: '', text: 'None (Unassigned)' }));
    for (const o of state.orders) {
      sel.appendChild(el('option', { value: o.orderId, text: o.orderId }));
    }
    sel.appendChild(el('option', { value: '__new__', text: '+ Create new order…' }));
    if (selectedOrderId && state.orders.some((o) => o.orderId === selectedOrderId)) {
      sel.value = selectedOrderId;
    } else {
      sel.value = '';
    }
    $('inline-order-field').hidden = sel.value !== '__new__';
  }

  function setNeedsLabelToggle(val) {
    state.draftNeedsLabel = Boolean(val);
    $('btn-label-yes').setAttribute('aria-pressed', state.draftNeedsLabel ? 'true' : 'false');
    $('btn-label-no').setAttribute('aria-pressed', state.draftNeedsLabel ? 'false' : 'true');
  }

  function updateDraftPreview() {
    revokeDraftUrl();
    const container = $('item-preview-container');
    if (state.draftImageBlob instanceof Blob) {
      const url = URL.createObjectURL(state.draftImageBlob);
      state.draftImageUrl = url;
      $('item-preview-img').src = url;
      const mime = state.draftImageBlob.type || 'image';
      $('item-preview-meta').textContent = `${mime} · ${formatBytes(state.draftImageBlob.size)}`;
      container.hidden = false;
    } else {
      $('item-preview-img').removeAttribute('src');
      $('item-preview-meta').textContent = '';
      container.hidden = true;
    }
    updateSaveButtonState();
  }

  function updateSaveButtonState() {
    const hasImage = state.draftImageBlob instanceof Blob;
    const hasType = state.returnTypes.length > 0;
    $('btn-item-save').disabled = !hasImage || !hasType;
  }

  function setItemFormError(msg) {
    const box = $('item-form-error');
    if (msg) {
      box.textContent = msg;
      box.hidden = false;
    } else {
      box.textContent = '';
      box.hidden = true;
    }
  }

  async function openItemModal(item) {
    setItemFormError('');
    $('inline-order-input').value = '';
    if (item) {
      state.editingItemId = item.id;
      $('item-modal-title').textContent = `Edit Return Item #${item.id}`;
      $('item-id-input').value = String(item.id);
      state.draftImageBlob = item.image instanceof Blob ? item.image : null;
      state.draftImageChanged = false;
      setNeedsLabelToggle(Boolean(item.needsLabel));
      populateTypeSelect(item.returnTypeId);
      populateOrderSelect(item.orderId);
      $('btn-item-save').textContent = 'Save Changes';
    } else {
      state.editingItemId = null;
      const nextId = await DB.getNextItemId();
      state.nextItemId = nextId;
      $('item-modal-title').textContent = 'Add Return Item';
      $('item-id-input').value = String(nextId);
      state.draftImageBlob = null;
      state.draftImageChanged = false;
      setNeedsLabelToggle(true);
      populateTypeSelect(state.returnTypes[0]?.id ?? null);
      populateOrderSelect('');
      $('btn-item-save').textContent = 'Save Item';
    }
    updateDraftPreview();
    $('item-modal').hidden = false;
    $('image-drop-zone').focus();
  }

  function closeItemModal() {
    $('item-modal').hidden = true;
    revokeDraftUrl();
    state.draftImageBlob = null;
    state.draftImageChanged = false;
    state.editingItemId = null;
    $('item-image-input').value = '';
    setItemFormError('');
  }

  function handleDraftImageFile(file) {
    const check = IO.validateImageFile(file);
    if (!check.ok) {
      setItemFormError(check.error);
      return;
    }
    setItemFormError('');
    // Preserve the exact original File/Blob bytes (no resizing or re-encoding).
    state.draftImageBlob = file;
    state.draftImageChanged = true;
    updateDraftPreview();
  }

  async function onItemFormSubmit(e) {
    e.preventDefault();
    setItemFormError('');
    if (!(state.draftImageBlob instanceof Blob)) {
      setItemFormError('Please add a picture / QR code.');
      return;
    }
    const returnTypeId = Number($('item-type-select').value);
    if (!Number.isFinite(returnTypeId) || !state.returnTypes.some((t) => t.id === returnTypeId)) {
      setItemFormError('Please select a valid return type.');
      return;
    }

    let orderId = $('item-order-select').value;
    try {
      if (orderId === '__new__') {
        const newOrderRaw = $('inline-order-input').value;
        const createdOrder = await DB.addOrder(newOrderRaw);
        orderId = createdOrder.orderId;
      } else if (!orderId) {
        orderId = null;
      }

      if (state.editingItemId !== null) {
        await DB.updateItem({
          id: state.editingItemId,
          returnTypeId,
          needsLabel: state.draftNeedsLabel,
          orderId,
          image: state.draftImageBlob,
          imageChanged: state.draftImageChanged
        });
        showBanner(`Updated return #${state.editingItemId}.`, 'ok');
      } else {
        const added = await DB.addItem({
          returnTypeId,
          needsLabel: state.draftNeedsLabel,
          orderId,
          image: state.draftImageBlob
        });
        showBanner(`Added return #${added.id}.`, 'ok');
      }

      closeItemModal();
      await refresh();
    } catch (err) {
      setItemFormError(err.message || 'Could not save item.');
    }
  }

  function populateOrderGroupTargetSelect(selectedGroupId) {
    const field = $('order-group-target-field');
    const sel = $('order-group-target-select');
    if (!field || !sel) return;
    if (state.orderGroups.length === 0) {
      field.hidden = true;
      sel.textContent = '';
      return;
    }
    const orderCounts = new Map();
    for (const o of state.orders) {
      if (o.groupId) orderCounts.set(o.groupId, (orderCounts.get(o.groupId) || 0) + 1);
    }
    sel.textContent = '';
    sel.appendChild(el('option', { value: '', text: '+ Create new order group…' }));
    for (const g of state.orderGroups) {
      const count = orderCounts.get(g.id) || 0;
      const suffix = count === 1 ? '1 order' : `${count} orders`;
      sel.appendChild(el('option', { value: g.id, text: `${g.name} (${suffix})` }));
    }
    sel.value = selectedGroupId && state.orderGroups.some((g) => g.id === selectedGroupId) ? selectedGroupId : '';
    field.hidden = false;
  }

  function renderOrderGroupChecklist(group, includePreselectedOrders) {
    const list = $('order-group-orders-list');
    list.textContent = '';
    const isEditing = Boolean(group);

    const itemCounts = new Map();
    for (const it of state.items) {
      if (it.orderId) itemCounts.set(it.orderId, (itemCounts.get(it.orderId) || 0) + 1);
    }
    const groupNames = new Map(state.orderGroups.map((g) => [g.id, g.name]));

    if (state.orders.length === 0) {
      list.appendChild(el('div', { className: 'order-empty-note', text: 'No orders yet. You can create an empty group or add orders first.' }));
      return;
    }

    for (const o of state.orders) {
      const cb = el('input', {
        type: 'checkbox',
        value: o.orderId
      });
      const inCurrentGroup = isEditing && o.groupId === group.id;
      const preselected = includePreselectedOrders && state.selectedOrderIds.has(o.orderId);
      cb.checked = inCurrentGroup || preselected;

      const count = itemCounts.get(o.orderId) || 0;
      const subChildren = [
        el('span', { text: count === 1 ? '1 item' : `${count} items` })
      ];
      if (o.placedDate) subChildren.push(el('span', { text: o.placedDate }));
      if (o.groupId && (!isEditing || o.groupId !== group.id) && groupNames.has(o.groupId)) {
        subChildren.push(el('span', { className: 'order-group-check-tag', text: `in ${groupNames.get(o.groupId)}` }));
      }
      if (preselected && !inCurrentGroup && isEditing) {
        subChildren.push(el('span', { className: 'order-group-check-tag', text: 'selected to add' }));
      }
      list.appendChild(el('label', { className: 'order-group-check-row' }, [
        cb,
        el('div', { className: 'order-group-check-meta' }, [
          el('span', { className: 'order-group-check-id', text: o.orderId }),
          el('div', { className: 'order-group-check-sub' }, subChildren)
        ])
      ]));
    }
  }

  function applyOrderGroupSelection(group, includePreselectedOrders) {
    const isEditing = Boolean(group);
    state.editingOrderGroupId = isEditing ? group.id : null;
    $('order-group-modal-title').textContent = isEditing ? 'Edit Order Group' : 'Order Group';
    $('order-group-name-input').value = isEditing ? group.name : '';
    $('btn-order-group-delete').hidden = !isEditing;
    $('btn-order-group-save').textContent = isEditing ? 'Save Changes' : 'Create Group';
    renderOrderGroupChecklist(group, includePreselectedOrders);
  }

  // Order Group Modal (group multiple orders under a parent section)
  function openOrderGroupModal(group) {
    $('order-group-form-error').hidden = true;
    populateOrderGroupTargetSelect(group ? group.id : null);
    applyOrderGroupSelection(group || null, !group);
    $('order-group-modal').hidden = false;
    $('order-group-name-input').focus();
  }

  function closeOrderGroupModal() {
    $('order-group-modal').hidden = true;
    state.editingOrderGroupId = null;
  }

  async function onOrderGroupFormSubmit(e) {
    e.preventDefault();
    const errBox = $('order-group-form-error');
    errBox.hidden = true;
    const name = $('order-group-name-input').value;
    const checkedBoxes = $('order-group-orders-list').querySelectorAll('input[type="checkbox"]:checked');
    const orderIds = Array.from(checkedBoxes, (cb) => cb.value);
    try {
      if (state.editingOrderGroupId) {
        const updated = await DB.updateOrderGroup(state.editingOrderGroupId, name, orderIds);
        state.selectedOrderIds.clear();
        closeOrderGroupModal();
        await refresh();
        showBanner(`Updated order group "${updated.name}".`, 'ok');
      } else {
        const created = await DB.addOrderGroup(name, orderIds);
        state.selectedOrderIds.clear();
        closeOrderGroupModal();
        await refresh();
        showBanner(`Created order group "${created.name}".`, 'ok');
      }
    } catch (err) {
      errBox.textContent = err.message || 'Could not save order group.';
      errBox.hidden = false;
    }
  }

  function promptDeleteOrderGroup(group, orderCount) {
    const msg = orderCount > 0
      ? `Delete order group "${group.name}"? Its ${orderCount} order(s) will NOT be deleted — they will return to the top level.`
      : `Delete empty order group "${group.name}"?`;
    openConfirm({
      title: 'Delete Order Group',
      message: msg,
      okLabel: 'Ungroup & Delete',
      okDanger: true,
      onConfirm: async () => {
        const moved = await DB.deleteOrderGroup(group.id);
        state.collapsedOrderGroups.delete(group.id);
        closeOrderGroupModal();
        await refresh();
        showBanner(
          moved > 0
            ? `Deleted order group "${group.name}"; ungrouped ${moved} order(s).`
            : `Deleted order group "${group.name}".`,
          'ok'
        );
      }
    });
  }

  // New Order Modal
  function openOrderModal() {
    $('order-form-error').hidden = true;
    $('order-id-input').value = '';
    $('order-modal').hidden = false;
    $('order-id-input').focus();
  }

  function closeOrderModal() {
    $('order-modal').hidden = true;
  }

  async function onOrderFormSubmit(e) {
    e.preventDefault();
    const errBox = $('order-form-error');
    errBox.hidden = true;
    try {
      const created = await DB.addOrder($('order-id-input').value);
      closeOrderModal();
      await refresh();
      showBanner(`Created order group ${created.orderId}.`, 'ok');
    } catch (err) {
      errBox.textContent = err.message || 'Could not create order.';
      errBox.hidden = false;
    }
  }

  // Confirm / Reassign Modal
  function openConfirm({ title, message, okLabel, okDanger, reassignOptions, onConfirm }) {
    $('confirm-modal-title').textContent = title || 'Confirm';
    $('confirm-message').textContent = message || '';
    const okBtn = $('btn-confirm-ok');
    okBtn.textContent = okLabel || 'Confirm';
    okBtn.className = 'btn ' + (okDanger === false ? 'btn-primary' : 'btn-danger');

    const reassignField = $('confirm-reassign-field');
    const reassignSelect = $('confirm-reassign-select');
    reassignSelect.textContent = '';
    if (Array.isArray(reassignOptions) && reassignOptions.length > 0) {
      for (const opt of reassignOptions) {
        reassignSelect.appendChild(el('option', { value: String(opt.id), text: opt.name }));
      }
      reassignField.hidden = false;
    } else {
      reassignField.hidden = true;
    }

    state.confirmAction = onConfirm;
    $('confirm-modal').hidden = false;
    okBtn.focus();
  }

  function closeConfirm() {
    $('confirm-modal').hidden = true;
    state.confirmAction = null;
  }

  function promptDeleteOrder(orderId, itemCount) {
    const msg = itemCount > 0
      ? `Delete order "${orderId}"? Its ${itemCount} item(s) will NOT be deleted — they will move to Unassigned.`
      : `Delete empty order "${orderId}"?`;
    openConfirm({
      title: 'Delete Order',
      message: msg,
      okLabel: 'Delete Order',
      okDanger: true,
      onConfirm: async () => {
        const moved = await DB.deleteOrder(orderId);
        await refresh();
        showBanner(
          moved > 0
            ? `Deleted order ${orderId}; moved ${moved} item(s) to Unassigned.`
            : `Deleted empty order ${orderId}.`,
          'ok'
        );
      }
    });
  }

  function promptDeleteSelectedItems() {
    const ids = Array.from(state.selectedItemIds);
    if (ids.length === 0) return;
    openConfirm({
      title: 'Delete Selected Items',
      message: `Permanently delete ${ids.length} selected return item(s)? This cannot be undone.`,
      okLabel: `Delete ${ids.length}`,
      okDanger: true,
      onConfirm: async () => {
        await DB.deleteItems(ids);
        state.selectedItemIds.clear();
        state.removeMode = false;
        await refresh();
        showBanner(`Deleted ${ids.length} item(s).`, 'ok');
      }
    });
  }

  // Return Types Editor Modal
  function setTypesError(msg) {
    const box = $('types-error');
    if (msg) {
      box.textContent = msg;
      box.hidden = false;
    } else {
      box.textContent = '';
      box.hidden = true;
    }
  }

  function openTypesModal() {
    setTypesError('');
    $('type-add-input').value = '';
    renderTypesList();
    $('types-modal').hidden = false;
    $('type-add-input').focus();
  }

  function closeTypesModal() {
    $('types-modal').hidden = true;
    // Keep Add/Edit dialog dropdown synced if open.
    if (!$('item-modal').hidden) {
      const currentVal = Number($('item-type-select').value);
      populateTypeSelect(currentVal);
      updateSaveButtonState();
    }
  }

  function renderTypesList() {
    const list = $('type-list');
    list.textContent = '';
    const counts = new Map();
    for (const it of state.items) {
      counts.set(it.returnTypeId, (counts.get(it.returnTypeId) || 0) + 1);
    }

    state.returnTypes.forEach((t, idx) => {
      const usage = counts.get(t.id) || 0;
      const input = el('input', {
        type: 'text',
        className: 'type-name-input',
        value: t.name,
        'aria-label': `Rename return type ${t.name}`
      });

      const commitRename = async () => {
        const nextName = IO.normalizeName(input.value);
        if (!nextName || nextName === t.name) {
          input.value = t.name;
          return;
        }
        try {
          setTypesError('');
          await DB.renameReturnType(t.id, nextName);
          await refresh();
          renderTypesList();
        } catch (err) {
          setTypesError(err.message || 'Rename failed.');
          input.value = t.name;
        }
      };

      input.addEventListener('blur', commitRename);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
        } else if (e.key === 'Escape') {
          input.value = t.name;
          input.blur();
        }
      });

      const upBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon',
        title: 'Move up',
        'aria-label': `Move ${t.name} up`,
        disabled: idx === 0,
        text: '↑',
        onclick: async () => {
          const ids = state.returnTypes.map((x) => x.id);
          [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
          await DB.reorderReturnTypes(ids);
          await refresh();
          renderTypesList();
        }
      });

      const downBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon',
        title: 'Move down',
        'aria-label': `Move ${t.name} down`,
        disabled: idx === state.returnTypes.length - 1,
        text: '↓',
        onclick: async () => {
          const ids = state.returnTypes.map((x) => x.id);
          [ids[idx + 1], ids[idx]] = [ids[idx], ids[idx + 1]];
          await DB.reorderReturnTypes(ids);
          await refresh();
          renderTypesList();
        }
      });

      const delBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm btn-icon btn-danger',
        title: `Delete ${t.name}`,
        'aria-label': `Delete ${t.name}`,
        disabled: state.returnTypes.length <= 1,
        onclick: () => promptDeleteReturnType(t, usage)
      }, [makeTrashSvg()]);

      list.appendChild(el('div', { className: 'type-row' }, [
        input,
        el('span', { className: 'type-count', text: `${usage}` }),
        upBtn,
        downBtn,
        delBtn
      ]));
    });
  }

  function promptDeleteReturnType(typeRec, usageCount) {
    const others = state.returnTypes.filter((t) => t.id !== typeRec.id);
    if (others.length === 0) {
      setTypesError('At least one return type must remain.');
      return;
    }
    if (usageCount > 0) {
      openConfirm({
        title: 'Delete Return Type',
        message: `"${typeRec.name}" is used by ${usageCount} item(s). Choose another type to reassign them to before deleting.`,
        okLabel: 'Reassign & Delete',
        okDanger: true,
        reassignOptions: others,
        onConfirm: async () => {
          const targetId = Number($('confirm-reassign-select').value);
          await DB.deleteReturnType(typeRec.id, targetId);
          await refresh();
          renderTypesList();
        }
      });
    } else {
      openConfirm({
        title: 'Delete Return Type',
        message: `Delete unused return type "${typeRec.name}"?`,
        okLabel: 'Delete',
        okDanger: true,
        onConfirm: async () => {
          await DB.deleteReturnType(typeRec.id, null);
          await refresh();
          renderTypesList();
        }
      });
    }
  }

  // Settings Modal (Export / Import)
  function setSettingsFeedback(msg, kind) {
    const box = $('settings-feedback');
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.textContent = msg;
    box.className = 'settings-feedback' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    box.hidden = false;
  }

  function openSettingsModal() {
    setSettingsFeedback('');
    resetImportProgress();
    // Reset radio default to Merge each time Settings opens.
    const mergeRadio = document.querySelector('input[name="import-mode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    $('settings-modal').hidden = false;
  }

  function closeSettingsModal() {
    $('settings-modal').hidden = true;
  }

  async function handleExport() {
    try {
      setSettingsFeedback('Preparing export…', '');
      const dbState = await DB.getAllState();
      const itemsWithUrls = [];
      for (const it of dbState.items) {
        const dataUrl = it.image instanceof Blob ? await IO.blobToDataUrl(it.image) : null;
        itemsWithUrls.push({
          ...it,
          imageDataUrl: dataUrl,
          imageType: it.image instanceof Blob ? (it.image.type || it.imageType || null) : null
        });
      }
      const payload = IO.buildExportPayload({
        returnTypes: dbState.returnTypes,
        orderGroups: dbState.orderGroups,
        orders: dbState.orders,
        items: itemsWithUrls
      });
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = IO.formatExportFilename(new Date());
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSettingsFeedback(
        `Exported ${payload.items.length} item(s), ${payload.orders.length} order(s), and ${payload.returnTypes.length} type(s).`,
        'ok'
      );
    } catch (err) {
      setSettingsFeedback(`Export failed: ${err.message || err}`, 'error');
    }
  }

  function getSelectedImportMode() {
    const checked = document.querySelector('input[name="import-mode"]:checked');
    return checked ? checked.value : 'merge';
  }

  function yieldToPaint() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => setTimeout(resolve, 0));
      } else {
        setTimeout(resolve, 0);
      }
    });
  }

  function formatProgressItemLabel(item, index) {
    if (item && typeof item.title === 'string' && item.title.trim()) {
      return item.title.trim();
    }
    if (item && typeof item.asin === 'string' && item.asin.trim()) {
      return `ASIN ${item.asin.trim()}`;
    }
    if (item && typeof item.orderId === 'string' && item.orderId.trim()) {
      return `Order ${item.orderId.trim()} item #${index + 1}`;
    }
    return `Return item #${index + 1}`;
  }

  function resetImportProgress() {
    const wrap = $('import-progress');
    if (wrap) wrap.hidden = true;
    const list = $('import-progress-list');
    if (list) list.textContent = '';
    const fill = $('import-progress-fill');
    if (fill) fill.style.width = '0%';
    const bar = $('import-progress-bar');
    if (bar) bar.setAttribute('aria-valuenow', '0');
    const pct = $('import-progress-pct');
    if (pct) pct.textContent = '0%';
    const title = $('import-progress-title');
    if (title) title.textContent = '';
    const current = $('import-progress-current');
    if (current) current.textContent = '';
  }

  function showImportProgress(files) {
    const wrap = $('import-progress');
    const list = $('import-progress-list');
    if (!wrap || !list) return [];
    list.textContent = '';
    const rows = files.map((f) => {
      const statusEl = el('span', { className: 'import-file-status', text: 'Pending' });
      const itemsEl = el('ul', { className: 'import-item-log', hidden: true });
      const li = el('li', { className: 'import-file-item' }, [
        el('div', { className: 'import-file-head' }, [
          el('span', { className: 'import-file-name', text: f.name || 'file', title: f.name || 'file' }),
          statusEl
        ]),
        itemsEl
      ]);
      list.appendChild(li);
      return { li, statusEl, itemsEl };
    });
    wrap.hidden = false;
    return rows;
  }

  function updateImportProgress({ completedSteps, totalSteps, title, currentText }) {
    const safeTotal = Math.max(1, totalSteps || 1);
    const pct = Math.max(0, Math.min(100, Math.round((completedSteps / safeTotal) * 100)));
    const fill = $('import-progress-fill');
    if (fill) fill.style.width = `${pct}%`;
    const bar = $('import-progress-bar');
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    const pctEl = $('import-progress-pct');
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (title !== undefined) {
      const titleEl = $('import-progress-title');
      if (titleEl) titleEl.textContent = title;
    }
    if (currentText !== undefined) {
      const currentEl = $('import-progress-current');
      if (currentEl) currentEl.textContent = currentText;
    }
  }

  function setRowStatus(row, label, kind) {
    if (!row || !row.statusEl) return;
    row.statusEl.textContent = label;
    row.statusEl.className = 'import-file-status' + (kind === 'active' ? ' is-active' : kind === 'done' ? ' is-done' : kind === 'error' ? ' is-error' : '');
  }

  function appendRowItem(row, text) {
    if (!row || !row.itemsEl) return;
    row.itemsEl.hidden = false;
    row.itemsEl.appendChild(el('li', { text, title: text }));
    const list = $('import-progress-list');
    if (list) list.scrollTop = list.scrollHeight;
  }

  function mergePayloadsForReplace(payloads) {
    const mergedReturnTypes = [];
    const seenTypes = new Set();
    const mergedOrderGroups = [];
    const seenGroups = new Set();
    const mergedOrders = [];
    const seenOrders = new Set();
    const mergedItems = [];
    const seenUids = new Set();

    for (const p of payloads) {
      for (const t of (p.returnTypes || [])) {
        const key = IO.nameKey(t.name);
        if (!key || seenTypes.has(key)) continue;
        seenTypes.add(key);
        mergedReturnTypes.push({
          id: mergedReturnTypes.length + 1,
          name: t.name,
          sort: mergedReturnTypes.length
        });
      }
      for (const g of (p.orderGroups || [])) {
        const key = g.id || IO.nameKey(g.name);
        if (!key || seenGroups.has(key)) continue;
        seenGroups.add(key);
        mergedOrderGroups.push(g);
      }
      for (const o of (p.orders || [])) {
        if (!o.orderId || seenOrders.has(o.orderId)) continue;
        seenOrders.add(o.orderId);
        mergedOrders.push(o);
      }
      for (const it of (p.items || [])) {
        if (it.uid && seenUids.has(it.uid)) continue;
        if (it.uid) seenUids.add(it.uid);
        mergedItems.push(it);
      }
    }

    return {
      app: IO.APP_ID,
      version: IO.SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      returnTypes: mergedReturnTypes,
      orderGroups: mergedOrderGroups,
      orders: mergedOrders,
      items: mergedItems
    };
  }

  async function handleImportFiles(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;

    const triggerBtn = $('btn-import-trigger');
    if (triggerBtn) triggerBtn.disabled = true;
    setSettingsFeedback('', '');

    const rows = showImportProgress(files);
    const totalFiles = files.length;
    const validEntries = [];
    const errors = [];
    let completedUnits = 0;
    let totalUnits = totalFiles;

    updateImportProgress({
      completedSteps: 0,
      totalSteps: totalUnits,
      title: `Parsing 0 / ${totalFiles} file(s)…`,
      currentText: `Preparing ${totalFiles} file(s)…`
    });
    await yieldToPaint();

    try {
      const AmazonParser = window.AmazonOrdersParser;

      for (let i = 0; i < totalFiles; i++) {
        const file = files[i];
        const row = rows[i];
        setRowStatus(row, 'Reading…', 'active');
        updateImportProgress({
          completedSteps: completedUnits,
          totalSteps: totalUnits,
          title: `Processing ${i + 1} / ${totalFiles}: ${file.name}`,
          currentText: `Reading ${file.name}…`
        });
        await yieldToPaint();

        try {
          const text = await file.text();
          let parsed;
          let sourceLabel = '';
          const isAmazonText = AmazonParser && AmazonParser.looksLikeAmazonOrdersText(text);

          if (isAmazonText) {
            const amazonOrders = AmazonParser.parseOrdersText(text);
            if (amazonOrders.length === 0) {
              throw new Error('no Amazon orders found in file.');
            }
            const summary = AmazonParser.summarizeOrders(amazonOrders);
            parsed = AmazonParser.toBackupPayload(amazonOrders, {
              createItems: true,
              defaultReturnTypes: IO.DEFAULT_RETURN_TYPES
            });
            sourceLabel = `${summary.orderCount} order(s), ${summary.productCount} item(s)`;
          } else {
            try {
              parsed = JSON.parse(text);
            } catch (_parseErr) {
              throw new Error('file is not valid JSON or recognized Amazon orders text.');
            }
          }

          const check = IO.validatePayload(parsed);
          if (!check.ok) {
            throw new Error(check.error);
          }

          const items = check.data.items || [];
          totalUnits += items.length;
          setRowStatus(row, items.length > 0 ? `Parsing ${items.length} item(s)…` : 'Validated', 'active');

          for (let j = 0; j < items.length; j++) {
            const label = formatProgressItemLabel(items[j], j);
            appendRowItem(row, label);
            completedUnits++;
            updateImportProgress({
              completedSteps: completedUnits,
              totalSteps: totalUnits,
              title: `Processing ${i + 1} / ${totalFiles}: ${file.name}`,
              currentText: `Item ${j + 1}/${items.length}: ${label}`
            });
            if (j === 0 || j === items.length - 1 || (j + 1) % 3 === 0 || items.length <= 20) {
              await yieldToPaint();
            }
          }

          if (items.length === 0) {
            const orders = check.data.orders || [];
            if (orders.length > 0) {
              appendRowItem(row, `${orders.length} order group(s) (no items)`);
            }
          }

          completedUnits++;
          setRowStatus(row, sourceLabel || `${items.length} item(s) ready`, 'done');
          validEntries.push({ file, data: check.data, sourceLabel });
        } catch (fileErr) {
          completedUnits++;
          const msg = fileErr && fileErr.message ? fileErr.message : String(fileErr);
          setRowStatus(row, 'Error', 'error');
          appendRowItem(row, msg);
          errors.push(`${file.name}: ${msg}`);
        }

        updateImportProgress({
          completedSteps: completedUnits,
          totalSteps: totalUnits,
          title: `Processed ${i + 1} / ${totalFiles} file(s)`,
          currentText: ''
        });
        await yieldToPaint();
      }

      if (validEntries.length === 0) {
        updateImportProgress({
          completedSteps: totalUnits,
          totalSteps: totalUnits,
          title: `Import failed (${errors.length} error(s))`,
          currentText: errors[0] || ''
        });
        setSettingsFeedback(`Import failed: ${errors.join(' · ')}`, 'error');
        return;
      }

      const mode = getSelectedImportMode();
      if (mode === 'replace') {
        const combined = validEntries.length === 1
          ? validEntries[0].data
          : mergePayloadsForReplace(validEntries.map((e) => e.data));

        updateImportProgress({
          completedSteps: totalUnits,
          totalSteps: totalUnits,
          title: 'Ready to replace',
          currentText: `Waiting for confirmation (${combined.items.length} item(s), ${combined.orders.length} order(s))`
        });

        openConfirm({
          title: 'Replace All Data',
          message: `Replace all local data with ${validEntries.length} file(s) (${combined.items.length} items, ${combined.orders.length} orders, ${combined.returnTypes.length} types)? Existing items will be removed.`,
          okLabel: 'Replace All',
          okDanger: true,
          onConfirm: async () => {
            try {
              const stats = await DB.importReplace(combined);
              await refresh();
              updateImportProgress({
                completedSteps: totalUnits,
                totalSteps: totalUnits,
                title: `Complete (${validEntries.length} file(s))`,
                currentText: `Loaded ${stats.itemsAdded} item(s), ${stats.ordersAdded} order(s).`
              });
              const errNote = errors.length > 0 ? ` (${errors.length} file error(s))` : '';
              setSettingsFeedback(
                `Replaced data from ${validEntries.length} file(s): ${stats.itemsAdded} item(s), ${stats.ordersAdded} order(s), ${stats.typesAdded} type(s) loaded.${errNote}`,
                errors.length > 0 ? 'error' : 'ok'
              );
            } catch (err) {
              setSettingsFeedback(`Replace failed (no changes applied): ${err.message || err}`, 'error');
            }
          }
        });
      } else {
        const totals = { itemsAdded: 0, itemsSkipped: 0, ordersAdded: 0, ordersSkipped: 0, typesAdded: 0, typesSkipped: 0 };
        for (let k = 0; k < validEntries.length; k++) {
          const entry = validEntries[k];
          updateImportProgress({
            completedSteps: totalUnits,
            totalSteps: totalUnits,
            title: `Saving ${k + 1} / ${validEntries.length}: ${entry.file.name}`,
            currentText: `Merging ${entry.data.items.length} item(s) into local storage…`
          });
          await yieldToPaint();
          const stats = await DB.importMerge(entry.data);
          totals.itemsAdded += stats.itemsAdded;
          totals.itemsSkipped += stats.itemsSkipped;
          totals.ordersAdded += stats.ordersAdded;
          totals.ordersSkipped += stats.ordersSkipped;
          totals.typesAdded += stats.typesAdded;
          totals.typesSkipped += stats.typesSkipped;
        }
        await refresh();
        updateImportProgress({
          completedSteps: totalUnits,
          totalSteps: totalUnits,
          title: `Complete (${validEntries.length} / ${totalFiles} file(s))`,
          currentText: `Added ${totals.itemsAdded} item(s), ${totals.ordersAdded} order(s).`
        });
        const errNote = errors.length > 0 ? ` (${errors.length} failed: ${errors.join('; ')})` : '';
        setSettingsFeedback(
          `Merge complete (${validEntries.length} file(s)): +${totals.itemsAdded} item(s) (${totals.itemsSkipped} skipped), +${totals.ordersAdded} order(s) (${totals.ordersSkipped} skipped), +${totals.typesAdded} type(s) (${totals.typesSkipped} skipped).${errNote}`,
          errors.length > 0 ? 'error' : 'ok'
        );
      }
    } catch (err) {
      setSettingsFeedback(`Import failed (no changes applied): ${err.message || err}`, 'error');
    } finally {
      if (triggerBtn) triggerBtn.disabled = false;
      $('import-file-input').value = '';
    }
  }

  // Lightbox (Full-screen QR viewer with zoom, pan, wake lock)
  function applyLightboxTransform() {
    $('lightbox-paper').style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    $('lightbox-zoom-readout').textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function setZoom(next) {
    state.zoom = Math.max(0.5, Math.min(6, next));
    applyLightboxTransform();
  }

  async function requestWakeLock() {
    if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
      try {
        state.wakeLock = await navigator.wakeLock.request('screen');
      } catch (_err) {
        state.wakeLock = null;
      }
    }
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
    }
  }

  function openLightbox(blob, title) {
    if (!(blob instanceof Blob)) return;
    if (state.lightboxUrl) URL.revokeObjectURL(state.lightboxUrl);
    state.lightboxUrl = URL.createObjectURL(blob);
    $('lightbox-img').src = state.lightboxUrl;
    $('lightbox-title').textContent = title || 'QR Code';
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.activePointers.clear();
    applyLightboxTransform();
    $('lightbox').hidden = false;
    requestWakeLock();
    $('btn-lightbox-close').focus();
  }

  function closeLightbox() {
    $('lightbox').hidden = true;
    $('lightbox-img').removeAttribute('src');
    if (state.lightboxUrl) {
      URL.revokeObjectURL(state.lightboxUrl);
      state.lightboxUrl = null;
    }
    state.activePointers.clear();
    state.dragStart = null;
    state.pinchStart = null;
    releaseWakeLock();
  }

  function pointerDistance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function bindLightboxEvents() {
    const stage = $('lightbox-stage');
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      setZoom(state.zoom * factor);
    }, { passive: false });

    let tapCloseCandidate = null;
    let pinchOccurred = false;

    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture(e.pointerId);
      state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (state.activePointers.size === 1) {
        pinchOccurred = false;
        tapCloseCandidate = (e.target === stage && state.zoom === 1)
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : null;
        state.dragStart = { x: e.clientX, y: e.clientY, panX: state.panX, panY: state.panY };
        stage.classList.add('is-dragging');
      } else if (state.activePointers.size === 2) {
        pinchOccurred = true;
        tapCloseCandidate = null;
        const pts = Array.from(state.activePointers.values());
        state.pinchStart = { dist: pointerDistance(pts[0], pts[1]), zoom: state.zoom };
        state.dragStart = null;
      }
    });

    stage.addEventListener('pointermove', (e) => {
      if (!state.activePointers.has(e.pointerId)) return;
      state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (state.activePointers.size === 2 && state.pinchStart && state.pinchStart.dist > 0) {
        const pts = Array.from(state.activePointers.values());
        const d = pointerDistance(pts[0], pts[1]);
        setZoom(state.pinchStart.zoom * (d / state.pinchStart.dist));
      } else if (state.activePointers.size === 1 && state.dragStart) {
        state.panX = state.dragStart.panX + (e.clientX - state.dragStart.x);
        state.panY = state.dragStart.panY + (e.clientY - state.dragStart.y);
        applyLightboxTransform();
      }
    });

    const endPointer = (e) => {
      const wasCandidate = tapCloseCandidate && tapCloseCandidate.id === e.pointerId && !pinchOccurred;
      const moved = wasCandidate ? Math.hypot(e.clientX - tapCloseCandidate.x, e.clientY - tapCloseCandidate.y) : 999;
      if (e.type === 'pointerup' && wasCandidate && moved < 8 && state.zoom === 1) {
        state.activePointers.delete(e.pointerId);
        tapCloseCandidate = null;
        state.dragStart = null;
        stage.classList.remove('is-dragging');
        closeLightbox();
        return;
      }
      state.activePointers.delete(e.pointerId);
      if (state.activePointers.size < 2) state.pinchStart = null;
      if (state.activePointers.size === 1) {
        const rem = state.activePointers.values().next().value;
        state.dragStart = { x: rem.x, y: rem.y, panX: state.panX, panY: state.panY };
      } else if (state.activePointers.size === 0) {
        tapCloseCandidate = null;
        pinchOccurred = false;
        state.dragStart = null;
        stage.classList.remove('is-dragging');
      }
    };
    stage.addEventListener('pointerup', endPointer);
    stage.addEventListener('pointercancel', endPointer);

    $('btn-zoom-in').addEventListener('click', () => setZoom(state.zoom * 1.25));
    $('btn-zoom-out').addEventListener('click', () => setZoom(state.zoom / 1.25));
    $('btn-zoom-reset').addEventListener('click', () => {
      state.zoom = 1;
      state.panX = 0;
      state.panY = 0;
      applyLightboxTransform();
    });
    $('btn-lightbox-close').addEventListener('click', closeLightbox);
  }

  function bindEvents() {
    $('status-banner-close').addEventListener('click', hideBanner);
    const searchInput = $('search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        render();
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && state.searchQuery) {
          e.preventDefault();
          clearSearch(true);
        }
      });
    }
    const searchClearBtn = $('btn-search-clear');
    if (searchClearBtn) {
      searchClearBtn.addEventListener('click', () => clearSearch(true));
    }
    $('btn-add-item').addEventListener('click', () => openItemModal(null));
    $('cb-select-all').addEventListener('change', (e) => {
      const visibleItems = getVisibleItems();
      if (visibleItems.length === 0) {
        e.target.checked = false;
        return;
      }
      if (e.target.checked) {
        state.removeMode = true;
        visibleItems.forEach((it) => state.selectedItemIds.add(it.id));
      } else {
        visibleItems.forEach((it) => state.selectedItemIds.delete(it.id));
      }
      render();
    });
    $('btn-remove-mode').addEventListener('click', () => {
      state.removeMode = !state.removeMode;
      if (!state.removeMode) state.selectedItemIds.clear();
      render();
    });
    $('btn-remove-cancel').addEventListener('click', () => {
      state.removeMode = false;
      state.selectedItemIds.clear();
      render();
    });
    $('btn-remove-confirm').addEventListener('click', promptDeleteSelectedItems);
    $('btn-order-group').addEventListener('click', () => openOrderGroupModal(null));
    $('btn-new-order').addEventListener('click', openOrderModal);
    $('btn-settings').addEventListener('click', openSettingsModal);

    // Item modal
    $('item-form').addEventListener('submit', onItemFormSubmit);
    $('btn-item-close').addEventListener('click', closeItemModal);
    $('btn-item-cancel').addEventListener('click', closeItemModal);
    $('btn-label-yes').addEventListener('click', () => setNeedsLabelToggle(true));
    $('btn-label-no').addEventListener('click', () => setNeedsLabelToggle(false));
    $('item-order-select').addEventListener('change', (e) => {
      $('inline-order-field').hidden = e.target.value !== '__new__';
      if (e.target.value === '__new__') $('inline-order-input').focus();
    });
    $('btn-open-types-from-item').addEventListener('click', openTypesModal);

    // Drop zone & image file input
    const dropZone = $('image-drop-zone');
    const fileInput = $('item-image-input');
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        handleDraftImageFile(fileInput.files[0]);
      }
    });
    ['dragenter', 'dragover'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.remove('is-dragover');
      });
    });
    dropZone.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleDraftImageFile(f);
    });

    // Paste image support while Add/Edit modal is open
    document.addEventListener('paste', (e) => {
      if ($('item-modal').hidden) return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const ci of items) {
        if (ci.kind === 'file' && ci.type.startsWith('image/')) {
          const blob = ci.getAsFile();
          if (blob) {
            handleDraftImageFile(blob);
            e.preventDefault();
            break;
          }
        }
      }
    });

    const openDraftLightbox = () => {
      if (state.draftImageBlob instanceof Blob) {
        openLightbox(state.draftImageBlob, `Return #${$('item-id-input').value}`);
      }
    };
    $('item-preview-wrap').addEventListener('click', openDraftLightbox);
    $('item-preview-wrap').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDraftLightbox();
      }
    });
    $('btn-preview-expand').addEventListener('click', openDraftLightbox);
    $('btn-preview-remove').addEventListener('click', () => {
      state.draftImageBlob = null;
      state.draftImageChanged = true;
      fileInput.value = '';
      updateDraftPreview();
    });

    // Order group modal
    $('order-group-form').addEventListener('submit', onOrderGroupFormSubmit);
    $('order-group-target-select').addEventListener('change', (e) => {
      $('order-group-form-error').hidden = true;
      const targetId = e.target.value;
      const targetGroup = targetId ? state.orderGroups.find((g) => g.id === targetId) || null : null;
      applyOrderGroupSelection(targetGroup, true);
    });
    $('btn-order-group-close').addEventListener('click', closeOrderGroupModal);
    $('btn-order-group-cancel').addEventListener('click', closeOrderGroupModal);
    $('btn-order-group-delete').addEventListener('click', () => {
      if (!state.editingOrderGroupId) return;
      const g = state.orderGroups.find((x) => x.id === state.editingOrderGroupId);
      if (!g) return;
      const count = state.orders.filter((o) => o.groupId === g.id).length;
      promptDeleteOrderGroup(g, count);
    });

    // Order modal
    $('order-form').addEventListener('submit', onOrderFormSubmit);
    $('btn-order-close').addEventListener('click', closeOrderModal);
    $('btn-order-cancel').addEventListener('click', closeOrderModal);

    // Return types modal
    $('type-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      setTypesError('');
      try {
        await DB.addReturnType($('type-add-input').value);
        $('type-add-input').value = '';
        await refresh();
        renderTypesList();
      } catch (err) {
        setTypesError(err.message || 'Could not add return type.');
      }
    });
    $('btn-types-reset').addEventListener('click', async () => {
      setTypesError('');
      const added = await DB.resetDefaultReturnTypes();
      await refresh();
      renderTypesList();
      if (added === 0) setTypesError('All default return types are already present.');
    });
    $('btn-types-close').addEventListener('click', closeTypesModal);
    $('btn-types-done').addEventListener('click', closeTypesModal);

    // Settings modal
    $('btn-settings-close').addEventListener('click', closeSettingsModal);
    $('btn-settings-done').addEventListener('click', closeSettingsModal);
    $('btn-settings-types').addEventListener('click', openTypesModal);
    $('btn-export').addEventListener('click', handleExport);
    $('btn-import-trigger').addEventListener('click', () => $('import-file-input').click());
    $('import-file-input').addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        handleImportFiles(e.target.files);
      }
    });

    // Confirm modal
    $('btn-confirm-close').addEventListener('click', closeConfirm);
    $('btn-confirm-cancel').addEventListener('click', closeConfirm);
    $('btn-confirm-ok').addEventListener('click', async () => {
      const fn = state.confirmAction;
      closeConfirm();
      if (typeof fn === 'function') {
        try {
          await fn();
        } catch (err) {
          showBanner(err.message || 'Action failed.', 'error');
        }
      }
    });

    // Backdrop clicks close modals
    [
      ['item-modal', closeItemModal],
      ['order-group-modal', closeOrderGroupModal],
      ['order-modal', closeOrderModal],
      ['types-modal', closeTypesModal],
      ['settings-modal', closeSettingsModal],
      ['confirm-modal', closeConfirm]
    ].forEach(([id, closeFn]) => {
      $(id).addEventListener('click', (e) => {
        if (e.target === $(id)) closeFn();
      });
    });

    // Global Escape closes topmost overlay
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('lightbox').hidden) closeLightbox();
      else if (!$('confirm-modal').hidden) closeConfirm();
      else if (!$('types-modal').hidden) closeTypesModal();
      else if (!$('order-group-modal').hidden) closeOrderGroupModal();
      else if (!$('order-modal').hidden) closeOrderModal();
      else if (!$('settings-modal').hidden) closeSettingsModal();
      else if (!$('item-modal').hidden) closeItemModal();
    });

    // Re-acquire wake lock when returning to tab while lightbox is open
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !$('lightbox').hidden) {
        requestWakeLock();
      }
    });

    bindLightboxEvents();
  }

  async function boot() {
    bindEvents();
    try {
      const dbState = await DB.init();
      applyDbState(dbState);
    } catch (err) {
      showBanner(`Storage error: ${err.message || err}`, 'error');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.addEventListener('carnsi:auth-changed', function (ev) {
    const authed = Boolean(ev && ev.detail && ev.detail.authenticated);
    if (!authed) {
      try { applyDbState({ items: [], orders: [], orderGroups: [], returnTypes: [], lastAllocatedId: 0 }); } catch (_e) { /* ignore */ }
      return;
    }
    boot();
  });
})();
