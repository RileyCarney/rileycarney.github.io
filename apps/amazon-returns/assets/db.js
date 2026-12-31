/* Amazon Returns — IndexedDB storage layer (window.AmazonReturnsDB). */
(function (root) {
  'use strict';

  const IO = root.AmazonReturnsIO;
  const DB_NAME = 'amazon-returns';
  const DB_VERSION = 2;

  let dbPromise = null;

  function formatStorageError(err, fallback) {
    if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
      return new Error('Browser storage is full. Export a backup and remove old QR images or items.');
    }
    return err || new Error(fallback);
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(formatStorageError(req.error, 'IndexedDB request failed.'));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(formatStorageError(tx.error, 'IndexedDB transaction aborted.'));
      tx.onerror = () => reject(formatStorageError(tx.error, 'IndexedDB transaction failed.'));
    });
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        dbPromise = null;
        reject(new Error('IndexedDB is not supported in this browser.'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('items')) {
          const items = db.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
          items.createIndex('orderId', 'orderId', { unique: false });
          items.createIndex('uid', 'uid', { unique: true });
        }
        if (!db.objectStoreNames.contains('orders')) {
          db.createObjectStore('orders', { keyPath: 'orderId' });
        }
        if (!db.objectStoreNames.contains('returnTypes')) {
          db.createObjectStore('returnTypes', { keyPath: 'id', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('orderGroups')) {
          db.createObjectStore('orderGroups', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onblocked = () => {
        dbPromise = null;
        reject(new Error('Database upgrade blocked by another open tab. Please close other tabs and retry.'));
      };
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Failed to open IndexedDB.'));
      };
    });
    return dbPromise;
  }

  async function init() {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      navigator.storage.persist().catch(() => {});
    }
    const db = await openDb();
    const tx = db.transaction(['meta', 'returnTypes'], 'readwrite');
    const metaStore = tx.objectStore('meta');
    const typesStore = tx.objectStore('returnTypes');
    const seededRec = await reqToPromise(metaStore.get('seeded'));
    if (!seededRec || seededRec.value !== true) {
      const existingTypes = await reqToPromise(typesStore.getAll());
      if (existingTypes.length === 0) {
        IO.DEFAULT_RETURN_TYPES.forEach((name, idx) => {
          typesStore.add({ name, sort: idx });
        });
      }
      metaStore.put({ key: 'seeded', value: true });
    }
    await txDone(tx);
    return getAllState();
  }

  async function getAllState() {
    const db = await openDb();
    const tx = db.transaction(['items', 'orders', 'orderGroups', 'returnTypes', 'meta'], 'readonly');
    const [items, orders, orderGroups, returnTypes, lastIdRec] = await Promise.all([
      reqToPromise(tx.objectStore('items').getAll()),
      reqToPromise(tx.objectStore('orders').getAll()),
      reqToPromise(tx.objectStore('orderGroups').getAll()),
      reqToPromise(tx.objectStore('returnTypes').getAll()),
      reqToPromise(tx.objectStore('meta').get('lastAllocatedId'))
    ]);
    await txDone(tx);

    returnTypes.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
    orderGroups.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.name.localeCompare(b.name));
    orders.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || a.orderId.localeCompare(b.orderId));
    items.sort((a, b) => (b.id ?? 0) - (a.id ?? 0));

    const maxItemId = items.reduce((m, it) => (typeof it.id === 'number' && it.id > m ? it.id : m), 0);
    const lastAllocatedId = Math.max(
      maxItemId,
      lastIdRec && typeof lastIdRec.value === 'number' ? lastIdRec.value : 0
    );

    return {
      items,
      orders,
      orderGroups,
      returnTypes,
      nextItemId: lastAllocatedId + 1
    };
  }

  async function getNextItemId() {
    const state = await getAllState();
    return state.nextItemId;
  }

  async function addItem(input) {
    const db = await openDb();
    const tx = db.transaction(['items', 'meta'], 'readwrite');
    const itemsStore = tx.objectStore('items');
    const metaStore = tx.objectStore('meta');

    const record = {
      uid: input.uid || IO.generateUid(),
      image: input.image instanceof Blob ? input.image : null,
      imageType: input.image instanceof Blob ? (input.image.type || input.imageType || null) : null,
      returnTypeId: input.returnTypeId,
      needsLabel: Boolean(input.needsLabel),
      orderId: IO.normalizeName(input.orderId) || null,
      createdAt: Date.now()
    };

    const newId = await reqToPromise(itemsStore.add(record));
    const prevRec = await reqToPromise(metaStore.get('lastAllocatedId'));
    const nextMax = Math.max(newId, prevRec && typeof prevRec.value === 'number' ? prevRec.value : 0);
    metaStore.put({ key: 'lastAllocatedId', value: nextMax });
    await txDone(tx);
    try {
      if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        const targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
        window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'amazon-returns', event: 'return-logged' }, targetOrigin);
      }
    } catch (_err) { /* ignore */ }
    return { ...record, id: newId };
  }

  async function updateItem(input) {
    const db = await openDb();
    const tx = db.transaction(['items'], 'readwrite');
    const store = tx.objectStore('items');
    const existing = await reqToPromise(store.get(input.id));
    if (!existing) {
      throw new Error('Item not found.');
    }
    const updated = {
      ...existing,
      returnTypeId: input.returnTypeId,
      needsLabel: Boolean(input.needsLabel),
      orderId: IO.normalizeName(input.orderId) || null
    };
    delete updated.name;
    if (input.imageChanged) {
      updated.image = input.image instanceof Blob ? input.image : null;
      updated.imageType = input.image instanceof Blob ? (input.image.type || input.imageType || null) : null;
    }
    await reqToPromise(store.put(updated));
    await txDone(tx);
    return updated;
  }

  async function deleteItems(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const db = await openDb();
    const tx = db.transaction(['items'], 'readwrite');
    const store = tx.objectStore('items');
    for (const id of ids) {
      store.delete(id);
    }
    await txDone(tx);
  }

  async function addOrder(orderId) {
    const check = IO.validateOrderId(orderId);
    if (!check.ok) throw new Error(check.error);
    const db = await openDb();
    const tx = db.transaction(['orders'], 'readwrite');
    const store = tx.objectStore('orders');
    const existing = await reqToPromise(store.get(check.value));
    if (existing) {
      throw new Error(`Order "${check.value}" already exists.`);
    }
    const record = { orderId: check.value, createdAt: Date.now() };
    await reqToPromise(store.add(record));
    await txDone(tx);
    return record;
  }

  async function deleteOrder(orderId) {
    const db = await openDb();
    const tx = db.transaction(['orders', 'items'], 'readwrite');
    const ordersStore = tx.objectStore('orders');
    const itemsStore = tx.objectStore('items');
    const orderIndex = itemsStore.index('orderId');

    const affected = await reqToPromise(orderIndex.getAll(orderId));
    for (const it of affected) {
      itemsStore.put({ ...it, orderId: null });
    }
    ordersStore.delete(orderId);
    await txDone(tx);
    return affected.length;
  }

  async function addOrderGroup(name, orderIds) {
    const check = IO.validateOrderGroupName(name);
    if (!check.ok) throw new Error(check.error);
    const db = await openDb();
    const tx = db.transaction(['orderGroups', 'orders'], 'readwrite');
    const groupsStore = tx.objectStore('orderGroups');
    const ordersStore = tx.objectStore('orders');
    const existingGroups = await reqToPromise(groupsStore.getAll());
    const key = IO.nameKey(check.value);
    if (existingGroups.some((g) => IO.nameKey(g.name) === key)) {
      throw new Error(`Order group "${check.value}" already exists.`);
    }
    const record = {
      id: IO.generateUid(),
      name: check.value,
      createdAt: Date.now()
    };
    await reqToPromise(groupsStore.add(record));
    const selected = new Set(Array.isArray(orderIds) ? orderIds : []);
    if (selected.size > 0) {
      const allOrders = await reqToPromise(ordersStore.getAll());
      for (const o of allOrders) {
        if (selected.has(o.orderId)) {
          ordersStore.put({ ...o, groupId: record.id });
        }
      }
    }
    await txDone(tx);
    return record;
  }

  async function updateOrderGroup(id, name, orderIds) {
    const check = IO.validateOrderGroupName(name);
    if (!check.ok) throw new Error(check.error);
    const db = await openDb();
    const tx = db.transaction(['orderGroups', 'orders'], 'readwrite');
    const groupsStore = tx.objectStore('orderGroups');
    const ordersStore = tx.objectStore('orders');
    const existingGroups = await reqToPromise(groupsStore.getAll());
    const target = existingGroups.find((g) => g.id === id);
    if (!target) throw new Error('Order group not found.');
    const key = IO.nameKey(check.value);
    if (existingGroups.some((g) => g.id !== id && IO.nameKey(g.name) === key)) {
      throw new Error(`Order group "${check.value}" already exists.`);
    }
    const updated = { ...target, name: check.value };
    await reqToPromise(groupsStore.put(updated));
    const selected = new Set(Array.isArray(orderIds) ? orderIds : []);
    const allOrders = await reqToPromise(ordersStore.getAll());
    for (const o of allOrders) {
      if (selected.has(o.orderId) && o.groupId !== id) {
        ordersStore.put({ ...o, groupId: id });
      } else if (!selected.has(o.orderId) && o.groupId === id) {
        ordersStore.put({ ...o, groupId: null });
      }
    }
    await txDone(tx);
    return updated;
  }

  async function deleteOrderGroup(id) {
    const db = await openDb();
    const tx = db.transaction(['orderGroups', 'orders'], 'readwrite');
    const groupsStore = tx.objectStore('orderGroups');
    const ordersStore = tx.objectStore('orders');
    const allOrders = await reqToPromise(ordersStore.getAll());
    let moved = 0;
    for (const o of allOrders) {
      if (o.groupId === id) {
        ordersStore.put({ ...o, groupId: null });
        moved++;
      }
    }
    groupsStore.delete(id);
    await txDone(tx);
    return moved;
  }

  async function addReturnType(name) {
    const trimmed = IO.normalizeName(name);
    if (!trimmed) throw new Error('Return type name is required.');
    const db = await openDb();
    const tx = db.transaction(['returnTypes'], 'readwrite');
    const store = tx.objectStore('returnTypes');
    const all = await reqToPromise(store.getAll());
    if (IO.isDuplicateTypeName(all, trimmed)) {
      throw new Error(`Return type "${trimmed}" already exists.`);
    }
    const maxSort = all.reduce((m, t) => (typeof t.sort === 'number' && t.sort > m ? t.sort : m), -1);
    const record = { name: trimmed, sort: maxSort + 1 };
    const id = await reqToPromise(store.add(record));
    await txDone(tx);
    return { ...record, id };
  }

  async function renameReturnType(id, name) {
    const trimmed = IO.normalizeName(name);
    if (!trimmed) throw new Error('Return type name is required.');
    const db = await openDb();
    const tx = db.transaction(['returnTypes'], 'readwrite');
    const store = tx.objectStore('returnTypes');
    const all = await reqToPromise(store.getAll());
    const target = all.find((t) => t.id === id);
    if (!target) throw new Error('Return type not found.');
    if (IO.isDuplicateTypeName(all, trimmed, id)) {
      throw new Error(`Return type "${trimmed}" already exists.`);
    }
    const updated = { ...target, name: trimmed };
    await reqToPromise(store.put(updated));
    await txDone(tx);
    return updated;
  }

  async function reorderReturnTypes(orderedIds) {
    const db = await openDb();
    const tx = db.transaction(['returnTypes'], 'readwrite');
    const store = tx.objectStore('returnTypes');
    const all = await reqToPromise(store.getAll());
    const byId = new Map(all.map((t) => [t.id, t]));
    orderedIds.forEach((id, idx) => {
      const rec = byId.get(id);
      if (rec) {
        store.put({ ...rec, sort: idx });
      }
    });
    await txDone(tx);
  }

  async function deleteReturnType(id, reassignToId) {
    const db = await openDb();
    const tx = db.transaction(['returnTypes', 'items'], 'readwrite');
    const typesStore = tx.objectStore('returnTypes');
    const itemsStore = tx.objectStore('items');
    const allTypes = await reqToPromise(typesStore.getAll());
    if (allTypes.length <= 1) {
      throw new Error('At least one return type must remain.');
    }
    if (!allTypes.some((t) => t.id === id)) {
      throw new Error('Return type not found.');
    }
    const allItems = await reqToPromise(itemsStore.getAll());
    const affected = allItems.filter((it) => it.returnTypeId === id);
    if (affected.length > 0) {
      if (!allTypes.some((t) => t.id === reassignToId)) {
        throw new Error('Target return type not found.');
      }
      const updatedItems = IO.planReassignOnTypeDelete(affected, id, reassignToId);
      for (const it of updatedItems) {
        itemsStore.put(it);
      }
    }
    typesStore.delete(id);
    await txDone(tx);
    return affected.length;
  }

  async function resetDefaultReturnTypes() {
    const db = await openDb();
    const tx = db.transaction(['returnTypes'], 'readwrite');
    const store = tx.objectStore('returnTypes');
    const all = await reqToPromise(store.getAll());
    const byKey = new Map(all.map((t) => [IO.nameKey(t.name), t]));
    let maxSort = all.reduce((m, t) => (typeof t.sort === 'number' && t.sort > m ? t.sort : m), -1);
    let added = 0;

    IO.DEFAULT_RETURN_TYPES.forEach((name) => {
      const k = IO.nameKey(name);
      if (!byKey.has(k)) {
        maxSort += 1;
        store.add({ name, sort: maxSort });
        added++;
      }
    });
    await txDone(tx);
    return added;
  }

  async function importMerge(incoming) {
    const db = await openDb();
    const tx = db.transaction(['items', 'orders', 'orderGroups', 'returnTypes', 'meta'], 'readwrite');
    const itemsStore = tx.objectStore('items');
    const ordersStore = tx.objectStore('orders');
    const groupsStore = tx.objectStore('orderGroups');
    const typesStore = tx.objectStore('returnTypes');
    const metaStore = tx.objectStore('meta');

    const [existingItems, existingOrders, existingGroups, existingTypes, lastIdRec] = await Promise.all([
      reqToPromise(itemsStore.getAll()),
      reqToPromise(ordersStore.getAll()),
      reqToPromise(groupsStore.getAll()),
      reqToPromise(typesStore.getAll()),
      reqToPromise(metaStore.get('lastAllocatedId'))
    ]);

    const plan = IO.planMerge({
      existing: { items: existingItems, orders: existingOrders, orderGroups: existingGroups, returnTypes: existingTypes },
      incoming
    });

    // Add missing return types and record their newly allocated IDs.
    const addedTypeIds = [];
    for (const t of plan.newReturnTypes) {
      const newTypeId = await reqToPromise(typesStore.add({ name: t.name, sort: t.sort }));
      addedTypeIds.push(newTypeId);
    }

    // Add missing order groups.
    for (const g of plan.newOrderGroups) {
      await reqToPromise(groupsStore.add({ id: g.id, name: g.name, createdAt: g.createdAt }));
    }

    // Add missing orders.
    for (const o of plan.newOrders) {
      const orderRecord = { orderId: o.orderId, createdAt: o.createdAt };
      if (o.placedDate) orderRecord.placedDate = o.placedDate;
      if (o.groupId) orderRecord.groupId = o.groupId;
      await reqToPromise(ordersStore.add(orderRecord));
    }

    // Ensure at least one return type exists if importing items into an empty DB with no types.
    let fallbackTypeId = existingTypes[0]?.id ?? addedTypeIds[0] ?? null;
    if (plan.newItems.length > 0 && fallbackTypeId === null) {
      fallbackTypeId = await reqToPromise(typesStore.add({ name: IO.DEFAULT_RETURN_TYPES[0], sort: 0 }));
    }

    let maxAllocated = lastIdRec && typeof lastIdRec.value === 'number' ? lastIdRec.value : 0;
    for (const ex of existingItems) {
      if (typeof ex.id === 'number' && ex.id > maxAllocated) maxAllocated = ex.id;
    }

    for (const it of plan.newItems) {
      let resolvedTypeId = fallbackTypeId;
      if (it.returnTypeTarget) {
        if (it.returnTypeTarget.existing) {
          resolvedTypeId = it.returnTypeTarget.id;
        } else if (typeof it.returnTypeTarget.tempIndex === 'number' && addedTypeIds[it.returnTypeTarget.tempIndex] !== undefined) {
          resolvedTypeId = addedTypeIds[it.returnTypeTarget.tempIndex];
        }
      }
      const blob = it.imageDataUrl ? IO.dataUrlToBlob(it.imageDataUrl, it.imageType) : null;
      const newRecord = {
        uid: it.uid,
        image: blob,
        imageType: blob ? (blob.type || it.imageType || null) : null,
        returnTypeId: resolvedTypeId,
        needsLabel: Boolean(it.needsLabel),
        orderId: it.orderId,
        createdAt: it.createdAt
      };
      if (it.title) newRecord.title = it.title;
      if (it.asin) newRecord.asin = it.asin;
      if (it.quantity) newRecord.quantity = it.quantity;
      if (it.productUrl) newRecord.productUrl = it.productUrl;
      if (it.imageUrl) newRecord.imageUrl = it.imageUrl;
      const newId = await reqToPromise(itemsStore.add(newRecord));
      if (newId > maxAllocated) maxAllocated = newId;
    }

    const prevRec = await reqToPromise(metaStore.get('lastAllocatedId'));
    metaStore.put({ key: 'lastAllocatedId', value: Math.max(maxAllocated, (prevRec && prevRec.value) || 0) });
    metaStore.put({ key: 'seeded', value: true });

    await txDone(tx);
    return plan.stats;
  }

  async function importReplace(incoming) {
    const db = await openDb();
    const tx = db.transaction(['items', 'orders', 'orderGroups', 'returnTypes', 'meta'], 'readwrite');
    const itemsStore = tx.objectStore('items');
    const ordersStore = tx.objectStore('orders');
    const groupsStore = tx.objectStore('orderGroups');
    const typesStore = tx.objectStore('returnTypes');
    const metaStore = tx.objectStore('meta');

    await Promise.all([
      reqToPromise(itemsStore.clear()),
      reqToPromise(ordersStore.clear()),
      reqToPromise(groupsStore.clear()),
      reqToPromise(typesStore.clear())
    ]);

    const incomingTypes = incoming.returnTypes && incoming.returnTypes.length > 0
      ? incoming.returnTypes
      : IO.DEFAULT_RETURN_TYPES.map((name, idx) => ({ id: idx + 1, name, sort: idx }));

    const typeIdMap = new Map();
    const typeNameMap = new Map();
    let firstTypeId = null;
    for (let i = 0; i < incomingTypes.length; i++) {
      const t = incomingTypes[i];
      const newId = await reqToPromise(typesStore.add({
        name: IO.normalizeName(t.name),
        sort: typeof t.sort === 'number' ? t.sort : i
      }));
      if (firstTypeId === null) firstTypeId = newId;
      if (t.id !== undefined && t.id !== null) {
        typeIdMap.set(t.id, newId);
      }
      typeNameMap.set(IO.nameKey(t.name), newId);
    }

    const validGroupIds = new Set();
    for (const g of (incoming.orderGroups || [])) {
      const gName = IO.normalizeName(g.name);
      if (!gName) continue;
      const gid = typeof g.id === 'string' && g.id.trim() && !validGroupIds.has(g.id.trim())
        ? g.id.trim()
        : IO.generateUid();
      validGroupIds.add(gid);
      await reqToPromise(groupsStore.add({
        id: gid,
        name: gName,
        createdAt: typeof g.createdAt === 'number' ? g.createdAt : Date.now()
      }));
    }

    const validOrderIds = new Set();
    let ordersAdded = 0;
    for (const o of (incoming.orders || [])) {
      const oid = IO.normalizeName(o.orderId);
      if (!oid || validOrderIds.has(oid)) continue;
      validOrderIds.add(oid);
      const orderRecord = {
        orderId: oid,
        createdAt: typeof o.createdAt === 'number' ? o.createdAt : Date.now()
      };
      if (typeof o.placedDate === 'string' && IO.normalizeName(o.placedDate)) {
        orderRecord.placedDate = IO.normalizeName(o.placedDate);
      }
      if (typeof o.groupId === 'string' && validGroupIds.has(o.groupId.trim())) {
        orderRecord.groupId = o.groupId.trim();
      }
      await reqToPromise(ordersStore.add(orderRecord));
      ordersAdded++;
    }

    let maxAllocated = 0;
    let itemsAdded = 0;
    const seenUids = new Set();
    const seenIds = new Set();
    const pendingItems = [];
    for (const it of (incoming.items || [])) {
      const uid = typeof it.uid === 'string' && it.uid.trim() ? it.uid.trim() : IO.generateUid();
      if (seenUids.has(uid)) continue;
      seenUids.add(uid);

      let resolvedTypeId = typeIdMap.get(it.returnTypeId) ?? null;
      if (resolvedTypeId === null && it.returnTypeName) {
        resolvedTypeId = typeNameMap.get(IO.nameKey(it.returnTypeName)) ?? null;
      }
      if (resolvedTypeId === null) resolvedTypeId = firstTypeId;

      const blob = it.imageDataUrl ? IO.dataUrlToBlob(it.imageDataUrl, it.imageType) : null;
      const oid = IO.normalizeName(it.orderId) || null;
      const record = {
        uid,
        image: blob,
        imageType: blob ? (blob.type || it.imageType || null) : null,
        returnTypeId: resolvedTypeId,
        needsLabel: Boolean(it.needsLabel),
        orderId: oid && validOrderIds.has(oid) ? oid : null,
        createdAt: typeof it.createdAt === 'number' ? it.createdAt : Date.now()
      };
      if (it.title) record.title = it.title;
      if (it.asin) record.asin = it.asin;
      if (it.quantity) record.quantity = it.quantity;
      if (it.productUrl) record.productUrl = it.productUrl;
      if (it.imageUrl) record.imageUrl = it.imageUrl;
      if (typeof it.id === 'number' && Number.isInteger(it.id) && it.id > 0 && !seenIds.has(it.id)) {
        record.id = it.id;
        seenIds.add(it.id);
      }
      pendingItems.push(record);
    }
    // Insert records with explicit IDs first so auto-increment IDs never collide with them
    pendingItems.sort((a, b) => (a.id !== undefined ? 0 : 1) - (b.id !== undefined ? 0 : 1));
    for (const record of pendingItems) {
      if (record.id !== undefined) {
        maxAllocated = Math.max(maxAllocated, record.id);
      }
      const assignedId = await reqToPromise(itemsStore.add(record));
      if (assignedId > maxAllocated) maxAllocated = assignedId;
      itemsAdded++;
    }

    const prevRec = await reqToPromise(metaStore.get('lastAllocatedId'));
    metaStore.put({ key: 'lastAllocatedId', value: Math.max(maxAllocated, (prevRec && prevRec.value) || 0) });
    metaStore.put({ key: 'seeded', value: true });

    await txDone(tx);
    return {
      typesAdded: incomingTypes.length,
      typesSkipped: 0,
      ordersAdded,
      ordersSkipped: 0,
      itemsAdded,
      itemsSkipped: 0
    };
  }

  root.AmazonReturnsDB = {
    init,
    getAllState,
    getNextItemId,
    addItem,
    updateItem,
    deleteItems,
    addOrder,
    deleteOrder,
    addOrderGroup,
    updateOrderGroup,
    deleteOrderGroup,
    addReturnType,
    renameReturnType,
    reorderReturnTypes,
    deleteReturnType,
    resetDefaultReturnTypes,
    importMerge,
    importReplace
  };
})(window);
