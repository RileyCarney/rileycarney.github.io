/* Amazon Returns — Parser for copied Amazon "Your Orders" markdown/text exports.
   UMD module: works in browser (window.AmazonOrdersParser) and Node.js (module.exports). */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AmazonOrdersParser = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ORDER_ID_RE = /\b(\d{3}-\d{7}-\d{7})\b/;
  const ORDER_HEADER_ID_RE = /Order\s*#\s*(\d{3}-\d{7}-\d{7})/i;
  const ORDER_URL_ID_RE = /(?:orderID|orderId|\/gr\/)(\d{3}-\d{7}-\d{7})/i;
  const LINKED_IMAGE_RE = /\[!\[((?:\[[^\]]*\]|[^\]])*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)(\d+)?/g;
  const RETURN_LINK_RE = /\[Return or Replace Items\]\(([^)\s]+)\)/i;
  const STATUS_LINE_RE = /^(?:Your package was left[^\n]*|Delivered[^\n]*|Arriving[^\n]*|Shipped[^\n]*|Out for delivery[^\n]*|Ordered[^\n]*|Cancelled[^\n]*|Refunded[^\n]*|The seller has approved your return[^\n]*|Your return is complete[^\n]*)/im;
  const HEADING_RE = /^(?:#{1,6}\s+)?([A-Za-z0-9][^\n]{2,80}Delivery[^\n]*|Amazon Now Delivery[^\n]*|Arriving[^\n]*|Delivered[^\n]*|Return request approved[^\n]*|Return complete[^\n]*|Return started[^\n]*)/i;
  const PLACEHOLDER_IMAGE_RE = /\/01RmK\+J4pJL\b/i;
  const ASIN_PATTERNS = [
    /[?&](?:ingressAsin|asin)=([A-Z0-9]{10})\b/i,
    /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})\b/i
  ];
  const IGNORED_TITLES = new Set([
    'image not found.',
    'image not found',
    'amazon',
    'more options'
  ]);

  function normalizeText(value) {
    return typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/\r/g, '\n') : '';
  }

  function extractAsin(url) {
    if (typeof url !== 'string') return null;
    for (const re of ASIN_PATTERNS) {
      const m = re.exec(url);
      if (m) return m[1].toUpperCase();
    }
    return null;
  }

  function parseBulletValue(lines, labelRe) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const m = labelRe.exec(line);
      if (!m) continue;
      if (m[1] && m[1].trim()) return m[1].trim();
      // Value is typically on the next indented line.
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim();
        if (!next) continue;
        if (/^[-*]\s+/.test(next)) break;
        return next;
      }
    }
    return null;
  }

  function parseOrderTimestamp(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const ms = Date.parse(dateStr.trim());
    return Number.isFinite(ms) ? ms : null;
  }

  function isPlaceholderImageUrl(url) {
    return typeof url === 'string' && PLACEHOLDER_IMAGE_RE.test(url);
  }

  function findFollowingLinkTitle(text, startIndex, productUrl) {
    const tail = text.slice(startIndex, startIndex + 600);
    const linkRe = /\[([^\]]+)\]\(([^)\s]+)\)/g;
    let m;
    while ((m = linkRe.exec(tail)) !== null) {
      const candidateTitle = (m[1] || '').trim();
      const candidateUrl = (m[2] || '').trim();
      if (!candidateTitle) continue;
      if (candidateUrl === productUrl) {
        return candidateTitle;
      }
      const targetAsin = extractAsin(productUrl);
      if (targetAsin && extractAsin(candidateUrl) === targetAsin) {
        return candidateTitle;
      }
    }
    return '';
  }

  function extractItemsFromSection(text) {
    const items = [];
    const seen = new Set();
    LINKED_IMAGE_RE.lastIndex = 0;
    let match;
    while ((match = LINKED_IMAGE_RE.exec(text)) !== null) {
      let rawTitle = (match[1] || '').trim();
      const imageUrl = (match[2] || '').trim();
      const productUrl = (match[3] || '').trim();
      const qtyRaw = match[4];

      if (!/^https?:\/\//i.test(productUrl)) continue;
      if (!rawTitle) {
        rawTitle = findFollowingLinkTitle(text, match.index + match[0].length, productUrl);
      }
      if (!rawTitle || IGNORED_TITLES.has(rawTitle.toLowerCase())) continue;
      if (/^the brand image for your\b/i.test(rawTitle)) continue;

      const asin = extractAsin(productUrl);
      const quantity = qtyRaw ? Math.max(1, parseInt(qtyRaw, 10) || 1) : 1;
      const dedupeKey = asin ? `${asin}::${rawTitle}` : productUrl;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const safeImageUrl = /^https?:\/\//i.test(imageUrl) && !isPlaceholderImageUrl(imageUrl)
        ? imageUrl
        : null;

      items.push({
        title: rawTitle,
        asin,
        quantity,
        imageUrl: safeImageUrl,
        productUrl
      });
    }
    return items;
  }

  function extractHeaderMetadata(text) {
    const lines = text.split('\n');
    const orderMatch = ORDER_HEADER_ID_RE.exec(text);
    if (!orderMatch) return null;

    const orderId = orderMatch[1];
    const placedDate = parseBulletValue(lines, /^[-*]\s+Order placed(?:\s*[:\-]?\s*(.*))?$/i);
    const total = parseBulletValue(lines, /^[-*]\s+Total(?:\s*[:\-]?\s*(.*))?$/i);
    const shipTo = parseBulletValue(lines, /^[-*]\s+Ship to(?:\s*[:\-]?\s*(.*))?$/i);
    const orderedBy = parseBulletValue(lines, /^[-*]\s+Ordered by(?:\s*[:\-]?\s*(.*))?$/i);

    return {
      orderId,
      placedDate: placedDate || null,
      placedTimestamp: parseOrderTimestamp(placedDate),
      total: total || null,
      shipTo: shipTo || null,
      orderedBy: orderedBy || null
    };
  }

  function extractOrderIdFromDelivery(text) {
    const returnMatch = RETURN_LINK_RE.exec(text);
    if (returnMatch) {
      const urlId = ORDER_URL_ID_RE.exec(returnMatch[1]);
      if (urlId) return urlId[1];
    }
    const urlMatch = ORDER_URL_ID_RE.exec(text);
    if (urlMatch) return urlMatch[1];
    const plainMatch = ORDER_ID_RE.exec(text);
    if (plainMatch) return plainMatch[1];
    return null;
  }

  function ensureOrder(map, orderList, orderId) {
    if (!map.has(orderId)) {
      const entry = {
        orderId,
        placedDate: null,
        placedTimestamp: null,
        total: null,
        shipTo: null,
        orderedBy: null,
        status: null,
        deliveryMessage: null,
        returnUrl: null,
        items: []
      };
      map.set(orderId, entry);
      orderList.push(entry);
    }
    return map.get(orderId);
  }

  function mergeMetadata(target, meta) {
    if (!meta) return;
    if (meta.placedDate && !target.placedDate) target.placedDate = meta.placedDate;
    if (meta.placedTimestamp && !target.placedTimestamp) target.placedTimestamp = meta.placedTimestamp;
    if (meta.total && !target.total) target.total = meta.total;
    if (meta.shipTo && !target.shipTo) target.shipTo = meta.shipTo;
    if (meta.orderedBy && !target.orderedBy) target.orderedBy = meta.orderedBy;
  }

  function mergeItems(target, items) {
    const seen = new Set(target.items.map((it) => (it.asin ? `${it.asin}::${it.title}` : it.productUrl)));
    for (const item of items) {
      const key = item.asin ? `${item.asin}::${item.title}` : item.productUrl;
      if (!seen.has(key)) {
        seen.add(key);
        target.items.push(item);
      }
    }
  }

  /**
   * Parse copied Amazon "Your Orders" markdown/text into structured order objects.
   * Handles Amazon's card layout where metadata (`Order # ...`) appears above `---`
   * and belongs to the delivery block(s) below it, as well as partial mid-card copies.
   */
  function parseOrdersText(rawText) {
    const text = normalizeText(rawText).trim();
    if (!text) return [];

    // Split by horizontal rules (`---`) separating metadata/delivery sections.
    const sections = text.split(/\n[ \t]*-{3,}[ \t]*\n/);
    const orderMap = new Map();
    const orderList = [];
    let pendingOrderId = null;

    for (const section of sections) {
      const chunk = section.trim();
      if (!chunk) continue;

      // A single chunk can contain a delivery block followed by the *next* order's header block.
      // Find where the trailing metadata header begins (if any).
      const headerIdx = chunk.search(/(?:^|\n)[ \t]*(?:#{1,6}[ \t]*\n+)?[-*][ \t]+Order placed\b/i);
      const deliveryPart = headerIdx >= 0 ? chunk.slice(0, headerIdx).trim() : chunk;
      const headerPart = headerIdx >= 0 ? chunk.slice(headerIdx).trim() : '';

      // Process delivery block first (belongs to its link orderId or the previous pending header).
      if (deliveryPart) {
        const items = extractItemsFromSection(deliveryPart);
        const returnMatch = RETURN_LINK_RE.exec(deliveryPart);
        const returnUrl = returnMatch ? returnMatch[1].trim() : null;
        const deliveryOrderId = extractOrderIdFromDelivery(deliveryPart) || pendingOrderId;
        const statusLineMatch = STATUS_LINE_RE.exec(deliveryPart);
        const headingMatch = HEADING_RE.exec(deliveryPart);

        if (deliveryOrderId && (items.length > 0 || returnUrl || statusLineMatch)) {
          const order = ensureOrder(orderMap, orderList, deliveryOrderId);
          if (headingMatch && !order.status) {
            order.status = headingMatch[1].trim();
          }
          if (statusLineMatch && !order.deliveryMessage) {
            order.deliveryMessage = statusLineMatch[0].trim();
          }
          if (returnUrl && !order.returnUrl) {
            order.returnUrl = returnUrl;
          }
          mergeItems(order, items);
        }
      }

      // Then process the metadata header block (if present); it sets pendingOrderId for the next chunk.
      if (headerPart) {
        const meta = extractHeaderMetadata(headerPart);
        if (meta && meta.orderId) {
          const order = ensureOrder(orderMap, orderList, meta.orderId);
          mergeMetadata(order, meta);
          pendingOrderId = meta.orderId;
        }
      } else if (deliveryPart) {
        // Standalone header-only chunk without `- Order placed` (e.g. just `Order # ...`).
        const meta = extractHeaderMetadata(deliveryPart);
        if (meta && meta.orderId && !extractItemsFromSection(deliveryPart).length) {
          const order = ensureOrder(orderMap, orderList, meta.orderId);
          mergeMetadata(order, meta);
          pendingOrderId = meta.orderId;
        }
      }
    }

    return orderList;
  }

  function looksLikeAmazonOrdersText(rawText) {
    if (typeof rawText !== 'string') return false;
    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return false;
    return (
      ORDER_ID_RE.test(trimmed) &&
      (
        /Order\s*#\s*\d{3}-\d{7}-\d{7}/i.test(trimmed) ||
        /Return or Replace Items/i.test(trimmed) ||
        /Track Package/i.test(trimmed) ||
        /amazon\.com\/your-orders/i.test(trimmed) ||
        /ingressAsin=/i.test(trimmed)
      )
    );
  }

  /**
   * Build an Amazon Returns v1 backup payload from parsed orders.
   * By default creates order groups only (createItems: false).
   * When createItems: true, creates one placeholder return item per parsed product.
   */
  function toBackupPayload(orders, options) {
    const opts = options || {};
    const createItems = Boolean(opts.createItems);
    const returnTypeName = (typeof opts.returnTypeName === 'string' && opts.returnTypeName.trim())
      ? opts.returnTypeName.trim()
      : 'UPS';
    const needsLabel = typeof opts.needsLabel === 'boolean' ? opts.needsLabel : true;
    const now = typeof opts.now === 'number' ? opts.now : Date.now();
    const defaultTypes = Array.isArray(opts.defaultReturnTypes) && opts.defaultReturnTypes.length > 0
      ? opts.defaultReturnTypes
      : ['UPS', 'Whole Foods', "Kohl's", 'Amazon Locker', 'USPS', 'FedEx'];

    const returnTypes = defaultTypes.map((name, idx) => ({ id: idx + 1, name, sort: idx }));
    let targetType = returnTypes.find((t) => t.name.toLowerCase() === returnTypeName.toLowerCase());
    if (!targetType) {
      targetType = { id: returnTypes.length + 1, name: returnTypeName, sort: returnTypes.length };
      returnTypes.push(targetType);
    }

    const orderEntries = [];
    const itemEntries = [];
    let itemSeq = 1;

    (Array.isArray(orders) ? orders : []).forEach((order, idx) => {
      if (!order || !order.orderId) return;
      const createdAt = typeof order.placedTimestamp === 'number' && Number.isFinite(order.placedTimestamp)
        ? order.placedTimestamp
        : now - idx;
      const orderEntry = {
        orderId: order.orderId,
        createdAt
      };
      if (typeof order.placedDate === 'string' && order.placedDate.trim()) {
        orderEntry.placedDate = order.placedDate.trim();
      }
      orderEntries.push(orderEntry);

      if (createItems && Array.isArray(order.items)) {
        for (const item of order.items) {
          const uidKey = item.asin
            ? `amz-${order.orderId}-${item.asin}`
            : `amz-${order.orderId}-item-${itemSeq}`;
          const itemEntry = {
            id: itemSeq,
            uid: uidKey,
            title: item.title || null,
            asin: item.asin || null,
            quantity: typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1,
            productUrl: item.productUrl || null,
            imageUrl: item.imageUrl || null,
            imageDataUrl: null,
            imageType: null,
            returnTypeId: targetType.id,
            returnTypeName: targetType.name,
            needsLabel,
            orderId: order.orderId,
            createdAt
          };
          if (typeof item.imageDataUrl === 'string' && item.imageDataUrl) {
            itemEntry.imageDataUrl = item.imageDataUrl;
            itemEntry.imageType = item.imageType || null;
          }
          itemEntries.push(itemEntry);
          itemSeq++;
        }
      }
    });

    return {
      app: 'amazon-returns',
      version: 1,
      exportedAt: new Date(now).toISOString(),
      returnTypes,
      orders: orderEntries,
      items: itemEntries
    };
  }

  function summarizeOrders(orders) {
    const list = Array.isArray(orders) ? orders : [];
    const totalProducts = list.reduce((sum, o) => sum + (Array.isArray(o.items) ? o.items.length : 0), 0);
    const totalUnits = list.reduce(
      (sum, o) => sum + (Array.isArray(o.items) ? o.items.reduce((s, it) => s + (it.quantity || 1), 0) : 0),
      0
    );
    return {
      orderCount: list.length,
      productCount: totalProducts,
      unitCount: totalUnits
    };
  }

  return {
    extractAsin,
    isPlaceholderImageUrl,
    parseOrdersText,
    looksLikeAmazonOrdersText,
    toBackupPayload,
    summarizeOrders
  };
});
