/* Amazon Returns — Pure IO, validation, merge & reassignment logic.
   UMD module: works in browser (window.AmazonReturnsIO) and Node.js (module.exports). */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AmazonReturnsIO = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const APP_ID = 'amazon-returns';
  const SCHEMA_VERSION = 1;
  const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB
  const DEFAULT_RETURN_TYPES = Object.freeze([
    'UPS',
    'Whole Foods',
    "Kohl's",
    'Amazon Locker',
    'USPS',
    'FedEx'
  ]);
  const ORDER_ID_PATTERN = /^\d{3}-\d{7}-\d{7}$/;

  function generateUid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const b = new Uint8Array(16);
      crypto.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
    throw new Error('Cryptographically secure random generator is unavailable.');
  }

  function normalizeName(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function nameKey(value) {
    return normalizeName(value).toLowerCase();
  }

  function isDuplicateTypeName(types, name, excludeId) {
    const key = nameKey(name);
    if (!key) return false;
    return (types || []).some((t) => {
      if (excludeId !== undefined && excludeId !== null && t.id === excludeId) {
        return false;
      }
      return nameKey(t.name) === key;
    });
  }

  function validateOrderGroupName(name) {
    const trimmed = normalizeName(name);
    if (!trimmed) {
      return { ok: false, error: 'Order group name is required.' };
    }
    if (trimmed.length > 80) {
      return { ok: false, error: 'Order group name must be 80 characters or fewer.' };
    }
    return { ok: true, value: trimmed };
  }

  function validateOrderId(orderId) {
    const trimmed = normalizeName(orderId);
    if (!trimmed) {
      return { ok: false, error: 'Order ID is required.' };
    }
    if (trimmed.length > 80) {
      return { ok: false, error: 'Order ID must be 80 characters or fewer.' };
    }
    return { ok: true, value: trimmed, matchesAmazonFormat: ORDER_ID_PATTERN.test(trimmed) };
  }

  function validateImageFile(file) {
    if (!file) {
      return { ok: false, error: 'No file selected.' };
    }
    const type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
    const isImageMime = type.startsWith('image/');
    const name = typeof file.name === 'string' ? file.name : '';
    if (type === 'image/svg+xml' || /\.svgz?$/i.test(name)) {
      return { ok: false, error: 'SVG images are not allowed for security reasons.' };
    }
    const hasImageExt = /\.(png|jpe?g|gif|webp|bmp|avif|heic|heif)$/i.test(name);
    if (!isImageMime && !hasImageExt) {
      return { ok: false, error: 'Please select an image file (PNG, JPG, WebP, GIF, etc.).' };
    }
    if (typeof file.size === 'number' && file.size > MAX_IMAGE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      return { ok: false, error: `Image is ${mb} MB. Maximum allowed size is 10 MB.` };
    }
    return { ok: true };
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function isValidDataUrl(value) {
    if (value === null || value === undefined) return true;
    if (typeof value !== 'string') return false;
    if (value.length > Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 128) return false;
    if (/^data:image\/svg\+xml/i.test(value)) return false;
    return /^data:image\/[a-z0-9.+-]+;base64,/i.test(value);
  }

  function validatePayload(raw) {
    if (!isPlainObject(raw)) {
      return { ok: false, error: 'Backup file must contain a JSON object.' };
    }
    if (raw.app !== APP_ID) {
      return { ok: false, error: `Invalid app identifier (expected "${APP_ID}").` };
    }
    if (raw.version !== SCHEMA_VERSION) {
      return { ok: false, error: `Unsupported backup version (expected ${SCHEMA_VERSION}).` };
    }
    if (!Array.isArray(raw.returnTypes)) {
      return { ok: false, error: 'Invalid backup: "returnTypes" must be an array.' };
    }
    if (!Array.isArray(raw.orders)) {
      return { ok: false, error: 'Invalid backup: "orders" must be an array.' };
    }
    if (!Array.isArray(raw.items)) {
      return { ok: false, error: 'Invalid backup: "items" must be an array.' };
    }

    const returnTypes = [];
    for (let i = 0; i < raw.returnTypes.length; i++) {
      const t = raw.returnTypes[i];
      if (!isPlainObject(t)) {
        return { ok: false, error: `Invalid returnTypes[${i}]: expected an object.` };
      }
      const name = normalizeName(t.name);
      if (!name) {
        return { ok: false, error: `Invalid returnTypes[${i}]: missing name.` };
      }
      if (t.id !== undefined && t.id !== null && typeof t.id !== 'number') {
        return { ok: false, error: `Invalid returnTypes[${i}]: id must be a number.` };
      }
      returnTypes.push({
        id: typeof t.id === 'number' ? t.id : i + 1,
        name,
        sort: typeof t.sort === 'number' && Number.isFinite(t.sort) ? t.sort : i
      });
    }

    const orderGroups = [];
    if (raw.orderGroups !== undefined) {
      if (!Array.isArray(raw.orderGroups)) {
        return { ok: false, error: 'Invalid backup: "orderGroups" must be an array.' };
      }
      for (let i = 0; i < raw.orderGroups.length; i++) {
        const g = raw.orderGroups[i];
        if (!isPlainObject(g)) {
          return { ok: false, error: `Invalid orderGroups[${i}]: expected an object.` };
        }
        const nameCheck = validateOrderGroupName(g.name);
        if (!nameCheck.ok) {
          return { ok: false, error: `Invalid orderGroups[${i}]: ${nameCheck.error}` };
        }
        orderGroups.push({
          id: typeof g.id === 'string' && g.id.trim() ? g.id.trim() : generateUid(),
          name: nameCheck.value,
          createdAt: typeof g.createdAt === 'number' && Number.isFinite(g.createdAt) ? g.createdAt : Date.now()
        });
      }
    }

    const orders = [];
    for (let i = 0; i < raw.orders.length; i++) {
      const o = raw.orders[i];
      if (!isPlainObject(o)) {
        return { ok: false, error: `Invalid orders[${i}]: expected an object.` };
      }
      const orderIdCheck = validateOrderId(o.orderId);
      if (!orderIdCheck.ok) {
        return { ok: false, error: `Invalid orders[${i}]: ${orderIdCheck.error}` };
      }
      const sanitizedOrder = {
        orderId: orderIdCheck.value,
        createdAt: typeof o.createdAt === 'number' && Number.isFinite(o.createdAt) ? o.createdAt : Date.now()
      };
      if (typeof o.placedDate === 'string' && normalizeName(o.placedDate)) {
        sanitizedOrder.placedDate = normalizeName(o.placedDate);
      }
      if (typeof o.groupId === 'string' && o.groupId.trim()) {
        sanitizedOrder.groupId = o.groupId.trim();
      }
      orders.push(sanitizedOrder);
    }

    const items = [];
    for (let i = 0; i < raw.items.length; i++) {
      const it = raw.items[i];
      if (!isPlainObject(it)) {
        return { ok: false, error: `Invalid items[${i}]: expected an object.` };
      }
      if (typeof it.needsLabel !== 'boolean') {
        return { ok: false, error: `Invalid items[${i}]: "needsLabel" must be a boolean.` };
      }
      if (it.orderId !== null && it.orderId !== undefined && typeof it.orderId !== 'string') {
        return { ok: false, error: `Invalid items[${i}]: "orderId" must be a string or null.` };
      }
      if (!isValidDataUrl(it.imageDataUrl)) {
        return { ok: false, error: `Invalid items[${i}]: "imageDataUrl" must be an image data URL or null.` };
      }
      const sanitizedItem = {
        id: typeof it.id === 'number' && Number.isFinite(it.id) ? it.id : undefined,
        uid: typeof it.uid === 'string' && it.uid.trim() ? it.uid.trim() : generateUid(),
        imageDataUrl: typeof it.imageDataUrl === 'string' ? it.imageDataUrl : null,
        imageType: typeof it.imageType === 'string' ? it.imageType : null,
        returnTypeId: typeof it.returnTypeId === 'number' && Number.isFinite(it.returnTypeId) ? it.returnTypeId : null,
        returnTypeName: typeof it.returnTypeName === 'string' ? normalizeName(it.returnTypeName) : null,
        needsLabel: it.needsLabel,
        orderId: normalizeName(it.orderId) || null,
        createdAt: typeof it.createdAt === 'number' && Number.isFinite(it.createdAt) ? it.createdAt : Date.now()
      };
      if (typeof it.title === 'string' && normalizeName(it.title)) {
        sanitizedItem.title = normalizeName(it.title);
      }
      if (typeof it.asin === 'string' && normalizeName(it.asin)) {
        sanitizedItem.asin = normalizeName(it.asin).toUpperCase();
      }
      if (typeof it.quantity === 'number' && Number.isFinite(it.quantity) && it.quantity >= 1) {
        sanitizedItem.quantity = Math.floor(it.quantity);
      }
      if (typeof it.productUrl === 'string' && /^https?:\/\//i.test(it.productUrl.trim())) {
        sanitizedItem.productUrl = it.productUrl.trim();
      }
      if (typeof it.imageUrl === 'string' && /^https?:\/\//i.test(it.imageUrl.trim())) {
        sanitizedItem.imageUrl = it.imageUrl.trim();
      }
      items.push(sanitizedItem);
    }

    return {
      ok: true,
      data: {
        app: APP_ID,
        version: SCHEMA_VERSION,
        exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
        returnTypes,
        orderGroups,
        orders,
        items
      }
    };
  }

  function buildExportPayload({ returnTypes, orderGroups, orders, items }) {
    const typeList = (returnTypes || [])
      .slice()
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.id ?? 0) - (b.id ?? 0))
      .map((t, idx) => ({
        id: t.id,
        name: t.name,
        sort: typeof t.sort === 'number' ? t.sort : idx
      }));

    const typeById = new Map(typeList.map((t) => [t.id, t]));

    const groupList = (orderGroups || []).map((g) => ({
      id: g.id,
      name: g.name,
      createdAt: g.createdAt
    }));

    const orderList = (orders || []).map((o) => {
      const out = {
        orderId: o.orderId,
        createdAt: o.createdAt
      };
      if (typeof o.placedDate === 'string' && normalizeName(o.placedDate)) {
        out.placedDate = normalizeName(o.placedDate);
      }
      if (typeof o.groupId === 'string' && o.groupId.trim()) {
        out.groupId = o.groupId.trim();
      }
      return out;
    });

    const itemList = (items || []).map((it) => {
      const matchedType = typeById.get(it.returnTypeId);
      const out = {
        id: it.id,
        uid: it.uid || generateUid(),
        imageDataUrl: typeof it.imageDataUrl === 'string' ? it.imageDataUrl : null,
        imageType: it.imageType || null,
        returnTypeId: it.returnTypeId ?? null,
        returnTypeName: matchedType ? matchedType.name : (it.returnTypeName || null),
        needsLabel: Boolean(it.needsLabel),
        orderId: it.orderId || null,
        createdAt: it.createdAt
      };
      if (typeof it.title === 'string' && normalizeName(it.title)) out.title = normalizeName(it.title);
      if (typeof it.asin === 'string' && normalizeName(it.asin)) out.asin = normalizeName(it.asin).toUpperCase();
      if (typeof it.quantity === 'number' && Number.isFinite(it.quantity) && it.quantity >= 1) {
        out.quantity = Math.floor(it.quantity);
      }
      if (typeof it.productUrl === 'string' && /^https?:\/\//i.test(it.productUrl.trim())) {
        out.productUrl = it.productUrl.trim();
      }
      if (typeof it.imageUrl === 'string' && /^https?:\/\//i.test(it.imageUrl.trim())) {
        out.imageUrl = it.imageUrl.trim();
      }
      return out;
    });

    return {
      app: APP_ID,
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      returnTypes: typeList,
      orderGroups: groupList,
      orders: orderList,
      items: itemList
    };
  }

  function planMerge({ existing, incoming }) {
    const existingTypes = Array.isArray(existing?.returnTypes) ? existing.returnTypes : [];
    const existingGroups = Array.isArray(existing?.orderGroups) ? existing.orderGroups : [];
    const existingOrders = Array.isArray(existing?.orders) ? existing.orders : [];
    const existingItems = Array.isArray(existing?.items) ? existing.items : [];

    const incomingTypes = Array.isArray(incoming?.returnTypes) ? incoming.returnTypes : [];
    const incomingGroups = Array.isArray(incoming?.orderGroups) ? incoming.orderGroups : [];
    const incomingOrders = Array.isArray(incoming?.orders) ? incoming.orders : [];
    const incomingItems = Array.isArray(incoming?.items) ? incoming.items : [];

    // Return types matched by case-insensitive trimmed name.
    const existingTypeByKey = new Map();
    let maxSort = -1;
    let maxTypeId = 0;
    for (const t of existingTypes) {
      existingTypeByKey.set(nameKey(t.name), t);
      if (typeof t.sort === 'number' && t.sort > maxSort) maxSort = t.sort;
      if (typeof t.id === 'number' && t.id > maxTypeId) maxTypeId = t.id;
    }

    const newReturnTypes = [];
    const returnTypeIdMap = new Map(); // incomingId -> resolved target descriptor { existing: bool, id: number | null, tempIndex?: number, name: string }
    const addedTypeByKey = new Map();
    let typesSkipped = 0;

    for (const t of incomingTypes) {
      const k = nameKey(t.name);
      if (!k) continue;
      if (existingTypeByKey.has(k)) {
        const match = existingTypeByKey.get(k);
        returnTypeIdMap.set(t.id, { existing: true, id: match.id, name: match.name });
        typesSkipped++;
      } else if (addedTypeByKey.has(k)) {
        const added = addedTypeByKey.get(k);
        returnTypeIdMap.set(t.id, { existing: false, id: null, tempIndex: added.tempIndex, name: added.name });
        typesSkipped++;
      } else {
        maxSort += 1;
        const tempIndex = newReturnTypes.length;
        const entry = {
          name: normalizeName(t.name),
          sort: maxSort,
          tempIndex
        };
        newReturnTypes.push(entry);
        addedTypeByKey.set(k, entry);
        returnTypeIdMap.set(t.id, { existing: false, id: null, tempIndex, name: entry.name });
      }
    }

    // Order groups matched by case-insensitive trimmed name.
    const existingGroupByKey = new Map();
    const existingGroupIds = new Set();
    for (const g of existingGroups) {
      existingGroupByKey.set(nameKey(g.name), g);
      if (g.id) existingGroupIds.add(g.id);
    }
    const newOrderGroups = [];
    const groupIdMap = new Map();
    const addedGroupByKey = new Map();
    for (const g of incomingGroups) {
      const k = nameKey(g.name);
      if (!k) continue;
      if (existingGroupByKey.has(k)) {
        groupIdMap.set(g.id, existingGroupByKey.get(k).id);
      } else if (addedGroupByKey.has(k)) {
        groupIdMap.set(g.id, addedGroupByKey.get(k).id);
      } else {
        const nextId = (typeof g.id === 'string' && g.id.trim() && !existingGroupIds.has(g.id.trim()))
          ? g.id.trim()
          : generateUid();
        existingGroupIds.add(nextId);
        const entry = {
          id: nextId,
          name: normalizeName(g.name),
          createdAt: typeof g.createdAt === 'number' ? g.createdAt : Date.now()
        };
        newOrderGroups.push(entry);
        addedGroupByKey.set(k, entry);
        groupIdMap.set(g.id, nextId);
      }
    }

    // Orders matched by exact trimmed orderId.
    const validOrderIds = new Set(existingOrders.map((o) => o.orderId));
    const newOrders = [];
    let ordersSkipped = 0;
    for (const o of incomingOrders) {
      const oid = normalizeName(o.orderId);
      if (!oid) continue;
      if (validOrderIds.has(oid)) {
        ordersSkipped++;
      } else {
        validOrderIds.add(oid);
        const orderEntry = {
          orderId: oid,
          createdAt: typeof o.createdAt === 'number' ? o.createdAt : Date.now()
        };
        if (typeof o.placedDate === 'string' && normalizeName(o.placedDate)) {
          orderEntry.placedDate = normalizeName(o.placedDate);
        }
        if (typeof o.groupId === 'string' && o.groupId.trim()) {
          const mappedGroupId = groupIdMap.get(o.groupId.trim()) || (existingGroupIds.has(o.groupId.trim()) ? o.groupId.trim() : null);
          if (mappedGroupId) orderEntry.groupId = mappedGroupId;
        }
        newOrders.push(orderEntry);
      }
    }

    // Fallback type target if an item references an unmapped type.
    let fallbackTypeTarget = null;
    if (existingTypes.length > 0) {
      fallbackTypeTarget = { existing: true, id: existingTypes[0].id, name: existingTypes[0].name };
    } else if (newReturnTypes.length > 0) {
      fallbackTypeTarget = { existing: false, id: null, tempIndex: 0, name: newReturnTypes[0].name };
    }

    // Items matched by uid; existing uids are skipped to avoid duplicate imports.
    const seenUids = new Set(existingItems.map((it) => it.uid).filter(Boolean));
    const newItems = [];
    let itemsSkipped = 0;

    for (const it of incomingItems) {
      const uid = typeof it.uid === 'string' && it.uid.trim() ? it.uid.trim() : generateUid();
      if (seenUids.has(uid)) {
        itemsSkipped++;
        continue;
      }
      seenUids.add(uid);

      let typeTarget = returnTypeIdMap.get(it.returnTypeId) || null;
      if (!typeTarget && it.returnTypeName) {
        const k = nameKey(it.returnTypeName);
        if (existingTypeByKey.has(k)) {
          const m = existingTypeByKey.get(k);
          typeTarget = { existing: true, id: m.id, name: m.name };
        } else if (addedTypeByKey.has(k)) {
          const a = addedTypeByKey.get(k);
          typeTarget = { existing: false, id: null, tempIndex: a.tempIndex, name: a.name };
        }
      }
      if (!typeTarget) {
        typeTarget = fallbackTypeTarget;
      }

      const incomingOrderId = normalizeName(it.orderId) || null;
      const orderId = incomingOrderId && validOrderIds.has(incomingOrderId) ? incomingOrderId : null;

      const mergedItem = {
        uid,
        imageDataUrl: typeof it.imageDataUrl === 'string' ? it.imageDataUrl : null,
        imageType: it.imageType || null,
        returnTypeTarget: typeTarget,
        needsLabel: Boolean(it.needsLabel),
        orderId,
        createdAt: typeof it.createdAt === 'number' ? it.createdAt : Date.now()
      };
      if (typeof it.title === 'string' && normalizeName(it.title)) mergedItem.title = normalizeName(it.title);
      if (typeof it.asin === 'string' && normalizeName(it.asin)) mergedItem.asin = normalizeName(it.asin).toUpperCase();
      if (typeof it.quantity === 'number' && Number.isFinite(it.quantity) && it.quantity >= 1) {
        mergedItem.quantity = Math.floor(it.quantity);
      }
      if (typeof it.productUrl === 'string' && /^https?:\/\//i.test(it.productUrl.trim())) {
        mergedItem.productUrl = it.productUrl.trim();
      }
      if (typeof it.imageUrl === 'string' && /^https?:\/\//i.test(it.imageUrl.trim())) {
        mergedItem.imageUrl = it.imageUrl.trim();
      }
      newItems.push(mergedItem);
    }

    return {
      newReturnTypes: newReturnTypes.map(({ name, sort }) => ({ name, sort })),
      returnTypeIdMap,
      newOrderGroups,
      newOrders,
      newItems,
      stats: {
        typesAdded: newReturnTypes.length,
        typesSkipped,
        ordersAdded: newOrders.length,
        ordersSkipped,
        itemsAdded: newItems.length,
        itemsSkipped
      }
    };
  }

  function planReassignOnTypeDelete(items, deleteTypeId, targetTypeId) {
    if (deleteTypeId === targetTypeId) {
      throw new Error('Cannot reassign items to the return type being deleted.');
    }
    const list = Array.isArray(items) ? items : [];
    const affected = list.filter((it) => it.returnTypeId === deleteTypeId);
    if (affected.length > 0 && (targetTypeId === null || targetTypeId === undefined)) {
      throw new Error('A target return type is required to reassign affected items.');
    }
    return list.map((it) => (it.returnTypeId === deleteTypeId ? { ...it, returnTypeId: targetTypeId } : { ...it }));
  }

  function formatExportFilename(date) {
    const d = date instanceof Date ? date : new Date();
    const yyyy = String(d.getFullYear());
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `amazon-returns-${yyyy}${mm}${dd}.json`;
  }

  function blobToDataUrl(blob) {
    if (!blob) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      if (typeof FileReader !== 'function') {
        reject(new Error('FileReader is not available in this environment.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => reject(reader.error || new Error('Failed to read image blob.'));
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl, fallbackType) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
    if (!match) return null;
    const mime = match[1] || fallbackType || 'application/octet-stream';
    const isBase64 = Boolean(match[2]);
    const data = match[3] || '';
    if (isBase64) {
      if (typeof atob !== 'function') {
        throw new Error('Base64 decoding is not available in this environment.');
      }
      const binary = atob(data);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(data)], { type: mime });
  }

  return {
    APP_ID,
    SCHEMA_VERSION,
    MAX_IMAGE_BYTES,
    DEFAULT_RETURN_TYPES,
    ORDER_ID_PATTERN,
    generateUid,
    normalizeName,
    nameKey,
    isDuplicateTypeName,
    validateOrderGroupName,
    validateOrderId,
    validateImageFile,
    validatePayload,
    buildExportPayload,
    planMerge,
    planReassignOnTypeDelete,
    formatExportFilename,
    blobToDataUrl,
    dataUrlToBlob
  };
});
