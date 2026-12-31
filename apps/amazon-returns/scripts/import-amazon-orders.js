#!/usr/bin/env node
'use strict';

/*
 * Amazon Returns — CLI importer for copied Amazon "Your Orders" markdown/text files.
 *
 * Usage:
 *   node apps/amazon-returns/scripts/import-amazon-orders.js <input-file> [options]
 *
 * Options:
 *   -o, --output <file>         Output JSON path (default: amazon-returns-YYYYMMDD.json)
 *   --merge-with <backup.json>  Merge parsed orders into an existing Amazon Returns backup JSON
 *   --include-items             Also create return items for each parsed product
 *   --download-images           Download item pictures as offline data URLs (implies --include-items)
 *   --no-images                 Skip downloading item pictures even with --include-items
 *   --concurrency <n>           Concurrent image downloads (default: 8)
 *   --return-type <name>        Return type for created items (default: UPS)
 *   --needs-label <true|false>  Whether created items need a label (default: true)
 *   --parsed-out <file>         Also write full parsed order details (titles, ASINs, qty, URLs)
 *   --summary                   Print summary only (do not write output file)
 *   -h, --help                  Show help
 */

const fs = require('node:fs');
const path = require('node:path');
const IO = require('../assets/io.js');
const Parser = require('../assets/amazon-parser.js');

function printUsage() {
  console.log([
    'Usage: node apps/amazon-returns/scripts/import-amazon-orders.js <input-file> [options]',
    '',
    'Options:',
    '  -o, --output <file>         Output backup JSON path (default: amazon-returns-YYYYMMDD.json)',
    '  --merge-with <backup.json>  Merge into an existing Amazon Returns backup JSON',
    '  --include-items             Create return items for each parsed product',
    '  --download-images           Download item pictures into offline data URLs (implies --include-items)',
    '  --no-images                 Skip downloading item pictures',
    '  --concurrency <n>           Max concurrent image downloads (default: 8)',
    '  --return-type <name>        Return type for created items (default: UPS)',
    '  --needs-label <true|false>  Whether created items need a label (default: true)',
    '  --parsed-out <file>         Write rich parsed order details (titles, ASINs, qty, URLs)',
    '  --summary                   Print summary only without writing files',
    '  -h, --help                  Show this help message'
  ].join('\n'));
}

function parseArgs(argv) {
  const opts = {
    input: null,
    output: null,
    mergeWith: null,
    includeItems: false,
    downloadImages: false,
    noImages: false,
    concurrency: 8,
    returnType: 'UPS',
    needsLabel: true,
    parsedOut: null,
    summaryOnly: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '-o' || arg === '--output') {
      opts.output = argv[++i];
    } else if (arg === '--merge-with') {
      opts.mergeWith = argv[++i];
    } else if (arg === '--include-items') {
      opts.includeItems = true;
    } else if (arg === '--download-images') {
      opts.downloadImages = true;
      opts.includeItems = true;
    } else if (arg === '--no-images') {
      opts.noImages = true;
    } else if (arg === '--concurrency') {
      const n = parseInt(argv[++i], 10);
      opts.concurrency = Number.isFinite(n) && n >= 1 ? Math.min(24, n) : 8;
    } else if (arg === '--return-type') {
      opts.returnType = argv[++i] || 'UPS';
    } else if (arg === '--needs-label') {
      const val = String(argv[++i] || '').toLowerCase();
      opts.needsLabel = !(val === 'false' || val === '0' || val === 'no');
    } else if (arg === '--parsed-out') {
      opts.parsedOut = argv[++i];
    } else if (arg === '--summary') {
      opts.summaryOnly = true;
    } else if (!arg.startsWith('-') && !opts.input) {
      opts.input = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function inferImageMime(contentType, url) {
  const ct = typeof contentType === 'string' ? contentType.split(';')[0].trim().toLowerCase() : '';
  if (ct === 'image/svg+xml') return null;
  if (ct.startsWith('image/')) return ct;
  if (/\.png(?:\?|$)/i.test(url)) return 'image/png';
  if (/\.webp(?:\?|$)/i.test(url)) return 'image/webp';
  if (/\.gif(?:\?|$)/i.test(url)) return 'image/gif';
  if (/\.jpe?g(?:\?|$)/i.test(url)) return 'image/jpeg';
  return null;
}

async function fetchImageAsDataUrl(url, timeoutMs) {
  if (!url || !/^https?:\/\//i.test(url) || Parser.isPlaceholderImageUrl(url)) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 10000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AmazonReturnsImporter/1.0)'
      }
    });
    if (!res.ok) return null;
    const mime = inferImageMime(res.headers.get('content-type'), url);
    if (!mime) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > IO.MAX_IMAGE_BYTES) return null;
    return {
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      mime,
      bytes: buf.length
    };
  } finally {
    clearTimeout(timer);
  }
}

async function downloadOrderImages(orders, concurrency) {
  const uniqueUrls = [];
  const seen = new Set();
  for (const order of orders) {
    for (const item of order.items || []) {
      if (item.imageUrl && !Parser.isPlaceholderImageUrl(item.imageUrl) && !seen.has(item.imageUrl)) {
        seen.add(item.imageUrl);
        uniqueUrls.push(item.imageUrl);
      }
    }
  }

  const cache = new Map();
  let nextIdx = 0;
  let downloaded = 0;
  let failed = 0;
  let totalBytes = 0;

  async function worker() {
    while (nextIdx < uniqueUrls.length) {
      const idx = nextIdx++;
      const url = uniqueUrls[idx];
      let result = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          result = await fetchImageAsDataUrl(url, 10000);
          if (result) break;
        } catch (_err) {
          // retry once
        }
      }
      if (result) {
        cache.set(url, result);
        downloaded++;
        totalBytes += result.bytes;
      } else {
        failed++;
      }
    }
  }

  const workerCount = Math.min(Math.max(1, concurrency || 8), Math.max(1, uniqueUrls.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  let attached = 0;
  for (const order of orders) {
    for (const item of order.items || []) {
      const hit = item.imageUrl ? cache.get(item.imageUrl) : null;
      if (hit) {
        item.imageDataUrl = hit.dataUrl;
        item.imageType = hit.mime;
        attached++;
      }
    }
  }

  return {
    uniqueUrls: uniqueUrls.length,
    downloaded,
    failed,
    attached,
    totalBytes
  };
}

function applyMerge(existing, incoming) {
  const plan = IO.planMerge({ existing, incoming });
  const mergedTypes = existing.returnTypes.map((t) => ({ ...t }));
  let maxTypeId = mergedTypes.reduce((m, t) => (typeof t.id === 'number' && t.id > m ? t.id : m), 0);
  const addedTypeIds = plan.newReturnTypes.map((t) => {
    maxTypeId += 1;
    const rec = { id: maxTypeId, name: t.name, sort: t.sort };
    mergedTypes.push(rec);
    return rec.id;
  });

  const mergedOrders = [
    ...existing.orders.map((o) => ({ ...o })),
    ...plan.newOrders.map((o) => ({ ...o }))
  ];

  const mergedItems = existing.items.map((it) => ({ ...it }));
  let maxItemId = mergedItems.reduce((m, it) => (typeof it.id === 'number' && it.id > m ? it.id : m), 0);
  const fallbackTypeId = mergedTypes[0] ? mergedTypes[0].id : null;

  for (const it of plan.newItems) {
    maxItemId += 1;
    let resolvedTypeId = fallbackTypeId;
    if (it.returnTypeTarget) {
      if (it.returnTypeTarget.existing) {
        resolvedTypeId = it.returnTypeTarget.id;
      } else if (
        typeof it.returnTypeTarget.tempIndex === 'number' &&
        addedTypeIds[it.returnTypeTarget.tempIndex] !== undefined
      ) {
        resolvedTypeId = addedTypeIds[it.returnTypeTarget.tempIndex];
      }
    }
    const mergedItem = {
      id: maxItemId,
      uid: it.uid,
      imageDataUrl: it.imageDataUrl,
      imageType: it.imageType,
      returnTypeId: resolvedTypeId,
      returnTypeName: it.returnTypeTarget ? it.returnTypeTarget.name : null,
      needsLabel: it.needsLabel,
      orderId: it.orderId,
      createdAt: it.createdAt
    };
    if (it.title) mergedItem.title = it.title;
    if (it.asin) mergedItem.asin = it.asin;
    if (it.quantity) mergedItem.quantity = it.quantity;
    if (it.productUrl) mergedItem.productUrl = it.productUrl;
    if (it.imageUrl) mergedItem.imageUrl = it.imageUrl;
    mergedItems.push(mergedItem);
  }

  return {
    payload: IO.buildExportPayload({
      returnTypes: mergedTypes,
      orders: mergedOrders,
      items: mergedItems
    }),
    stats: plan.stats
  };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    printUsage();
    process.exit(1);
  }

  if (opts.help || !opts.input) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  const inputPath = path.resolve(opts.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`Error: Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const rawText = fs.readFileSync(inputPath, 'utf8');
  const parsedOrders = Parser.parseOrdersText(rawText);
  if (parsedOrders.length === 0) {
    console.error('No Amazon orders found in input file.');
    process.exit(1);
  }

  const summary = Parser.summarizeOrders(parsedOrders);
  console.log(
    `Parsed ${summary.orderCount} order(s), ${summary.productCount} product line(s), ${summary.unitCount} total unit(s).`
  );
  const previewLimit = parsedOrders.length > 15 ? 10 : parsedOrders.length;
  for (let i = 0; i < previewLimit; i++) {
    const order = parsedOrders[i];
    const meta = [order.placedDate, order.total, order.shipTo ? `to ${order.shipTo}` : null]
      .filter(Boolean)
      .join(' | ');
    console.log(`  - Order ${order.orderId}${meta ? ` (${meta})` : ''} — ${order.items.length} item(s)`);
    for (const item of order.items) {
      const qty = item.quantity > 1 ? ` x${item.quantity}` : '';
      const asin = item.asin ? ` [${item.asin}]` : '';
      const img = item.imageUrl ? ' [img]' : '';
      console.log(`      • ${item.title}${qty}${asin}${img}`);
    }
  }
  if (parsedOrders.length > previewLimit) {
    console.log(`  ... and ${parsedOrders.length - previewLimit} more order(s)`);
  }

  if (opts.parsedOut) {
    const parsedPath = path.resolve(opts.parsedOut);
    fs.writeFileSync(parsedPath, JSON.stringify({ orders: parsedOrders, summary }, null, 2) + '\n', 'utf8');
    console.log(`Wrote parsed order details to ${parsedPath}`);
  }

  if (opts.summaryOnly) {
    return;
  }

  const shouldDownloadImages = (opts.downloadImages || opts.includeItems) && !opts.noImages;
  if (shouldDownloadImages) {
    console.log(`Downloading item pictures (concurrency: ${opts.concurrency})...`);
    const imgStats = await downloadOrderImages(parsedOrders, opts.concurrency);
    const mb = (imgStats.totalBytes / (1024 * 1024)).toFixed(2);
    console.log(
      `Images: ${imgStats.downloaded}/${imgStats.uniqueUrls} downloaded (${mb} MB), ${imgStats.attached} item(s) attached, ${imgStats.failed} failed.`
    );
  }

  const incomingPayload = Parser.toBackupPayload(parsedOrders, {
    createItems: opts.includeItems,
    returnTypeName: opts.returnType,
    needsLabel: opts.needsLabel,
    defaultReturnTypes: IO.DEFAULT_RETURN_TYPES
  });

  const incomingCheck = IO.validatePayload(incomingPayload);
  if (!incomingCheck.ok) {
    console.error(`Error: Generated payload failed validation: ${incomingCheck.error}`);
    process.exit(1);
  }

  let finalPayload = incomingCheck.data;
  if (opts.mergeWith) {
    const mergePath = path.resolve(opts.mergeWith);
    if (!fs.existsSync(mergePath)) {
      console.error(`Error: Existing backup file not found: ${mergePath}`);
      process.exit(1);
    }
    const existingRaw = JSON.parse(fs.readFileSync(mergePath, 'utf8'));
    const existingCheck = IO.validatePayload(existingRaw);
    if (!existingCheck.ok) {
      console.error(`Error: Existing backup file is invalid: ${existingCheck.error}`);
      process.exit(1);
    }
    const merged = applyMerge(existingCheck.data, incomingCheck.data);
    finalPayload = merged.payload;
    console.log(
      `Merged with existing backup: +${merged.stats.ordersAdded} order(s) (${merged.stats.ordersSkipped} skipped), +${merged.stats.itemsAdded} item(s) (${merged.stats.itemsSkipped} skipped), +${merged.stats.typesAdded} type(s).`
    );
  }

  const outputPath = path.resolve(opts.output || IO.formatExportFilename(new Date()));
  fs.writeFileSync(outputPath, JSON.stringify(finalPayload, null, 2) + '\n', 'utf8');
  console.log(`Wrote Amazon Returns backup JSON to ${outputPath}`);
}

main().catch((err) => {
  console.error(`Fatal error: ${err.message || err}`);
  process.exit(1);
});
