#!/usr/bin/env node
'use strict';

/*
 * Amazon Returns — CLI importer for copied Amazon "Your Orders" markdown/text files.
 *
 * Usage:
 *   node apps/amazon-returns/scripts/import-amazon-orders.js <input-file> [options]
 *
 * Options:
 *   -o, --output <file>         Output JSON path (default: amazon-returns-import-YYYYMMDD.json)
 *   --merge-with <backup.json>  Merge parsed orders into an existing Amazon Returns backup JSON
 *   --include-items             Also create placeholder return items for each parsed product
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
    '  --include-items             Create placeholder return items for each parsed product',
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

function main() {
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
    `Parsed ${summary.orderCount} order(s), ${summary.productCount} product line(s), ${summary.unitCount} total unit(s):`
  );
  for (const order of parsedOrders) {
    const meta = [order.placedDate, order.total, order.shipTo ? `to ${order.shipTo}` : null]
      .filter(Boolean)
      .join(' | ');
    console.log(`  - Order ${order.orderId}${meta ? ` (${meta})` : ''} — ${order.items.length} item(s)`);
    for (const item of order.items) {
      const qty = item.quantity > 1 ? ` x${item.quantity}` : '';
      const asin = item.asin ? ` [${item.asin}]` : '';
      console.log(`      • ${item.title}${qty}${asin}`);
    }
  }

  if (opts.parsedOut) {
    const parsedPath = path.resolve(opts.parsedOut);
    fs.writeFileSync(parsedPath, JSON.stringify({ orders: parsedOrders, summary }, null, 2) + '\n', 'utf8');
    console.log(`Wrote parsed order details to ${parsedPath}`);
  }

  if (opts.summaryOnly) {
    return;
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

main();
