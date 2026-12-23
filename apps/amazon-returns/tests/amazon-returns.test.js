'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../assets/io.js');

const SAMPLE_QR_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZAAAAAASUVORK5CYII=';

test('buildExportPayload produces valid v1 schema and round-trips through validatePayload', () => {
  const payload = IO.buildExportPayload({
    returnTypes: [
      { id: 2, name: 'Whole Foods', sort: 1 },
      { id: 1, name: 'UPS', sort: 0 }
    ],
    orders: [{ orderId: '113-1234567-1234567', createdAt: 1700000000000 }],
    items: [
      {
        id: 1,
        uid: 'item-uid-1',
        imageDataUrl: SAMPLE_QR_DATA_URL,
        imageType: 'image/png',
        returnTypeId: 1,
        needsLabel: true,
        orderId: '113-1234567-1234567',
        createdAt: 1700000001000
      }
    ]
  });

  assert.equal(payload.app, 'amazon-returns');
  assert.equal(payload.version, 1);
  assert.equal(payload.returnTypes[0].name, 'UPS');
  assert.equal(payload.returnTypes[1].name, 'Whole Foods');
  assert.equal(payload.items[0].returnTypeName, 'UPS');
  assert.equal(payload.items[0].imageDataUrl, SAMPLE_QR_DATA_URL);

  const check = IO.validatePayload(payload);
  assert.equal(check.ok, true);
  assert.equal(check.data.items.length, 1);
  assert.equal(check.data.items[0].uid, 'item-uid-1');
  assert.equal('name' in check.data.items[0], false);
  assert.equal(check.data.orders[0].orderId, '113-1234567-1234567');

  // Legacy payloads that still carry a "name" field remain valid and drop "name".
  const legacyCheck = IO.validatePayload({
    ...payload,
    items: [{ ...payload.items[0], name: 'Old Label' }]
  });
  assert.equal(legacyCheck.ok, true);
  assert.equal('name' in legacyCheck.data.items[0], false);
});

test('validatePayload rejects wrong app, wrong version, and malformed fields', () => {
  assert.equal(IO.validatePayload(null).ok, false);
  assert.equal(IO.validatePayload({ app: 'other', version: 1, returnTypes: [], orders: [], items: [] }).ok, false);
  assert.equal(IO.validatePayload({ app: 'amazon-returns', version: 99, returnTypes: [], orders: [], items: [] }).ok, false);
  assert.equal(IO.validatePayload({ app: 'amazon-returns', version: 1, returnTypes: 'bad', orders: [], items: [] }).ok, false);
  assert.equal(
    IO.validatePayload({
      app: 'amazon-returns',
      version: 1,
      returnTypes: [],
      orders: [],
      items: [{ name: 'Bad', needsLabel: 'yes', orderId: null, imageDataUrl: null }]
    }).ok,
    false
  );
  assert.equal(
    IO.validatePayload({
      app: 'amazon-returns',
      version: 1,
      returnTypes: [],
      orders: [],
      items: [{ name: 'BadImg', needsLabel: true, orderId: null, imageDataUrl: 'http://evil.example/x.png' }]
    }).ok,
    false
  );
});

test('planMerge matches return types case-insensitively, remaps IDs, preserves existing data, and skips duplicate UIDs', () => {
  const existing = {
    returnTypes: [
      { id: 10, name: 'UPS', sort: 0 },
      { id: 11, name: 'Whole Foods', sort: 1 }
    ],
    orders: [{ orderId: '111-1111111-1111111', createdAt: 100 }],
    items: [
      {
        id: 1,
        uid: 'uid-existing',
        imageDataUrl: null,
        returnTypeId: 10,
        needsLabel: true,
        orderId: '111-1111111-1111111',
        createdAt: 101
      }
    ]
  };

  const incoming = {
    returnTypes: [
      { id: 1, name: 'ups', sort: 0 }, // matches existing 'UPS'
      { id: 2, name: 'Staples', sort: 1 } // new type
    ],
    orders: [
      { orderId: '111-1111111-1111111', createdAt: 200 }, // duplicate order
      { orderId: '222-2222222-2222222', createdAt: 201 } // new order
    ],
    items: [
      {
        uid: 'uid-existing', // duplicate item -> skip
        imageDataUrl: null,
        returnTypeId: 2,
        needsLabel: false,
        orderId: '222-2222222-2222222',
        createdAt: 202
      },
      {
        uid: 'uid-new-1',
        imageDataUrl: SAMPLE_QR_DATA_URL,
        imageType: 'image/png',
        returnTypeId: 1, // maps to existing UPS (id: 10)
        needsLabel: false,
        orderId: '222-2222222-2222222',
        createdAt: 203
      },
      {
        uid: 'uid-new-2',
        imageDataUrl: null,
        returnTypeId: 2, // maps to new Staples (tempIndex: 0)
        needsLabel: true,
        orderId: '999-missing-order', // not in existing or incoming orders -> null
        createdAt: 204
      }
    ]
  };

  const plan = IO.planMerge({ existing, incoming });
  assert.deepEqual(plan.stats, {
    typesAdded: 1,
    typesSkipped: 1,
    ordersAdded: 1,
    ordersSkipped: 1,
    itemsAdded: 2,
    itemsSkipped: 1
  });
  assert.deepEqual(plan.newReturnTypes, [{ name: 'Staples', sort: 2 }]);
  assert.equal(plan.newOrders.length, 1);
  assert.equal(plan.newOrders[0].orderId, '222-2222222-2222222');

  const keyboard = plan.newItems.find((i) => i.uid === 'uid-new-1');
  assert.deepEqual(keyboard.returnTypeTarget, { existing: true, id: 10, name: 'UPS' });
  assert.equal(keyboard.orderId, '222-2222222-2222222');
  assert.equal(keyboard.imageDataUrl, SAMPLE_QR_DATA_URL);

  const mouse = plan.newItems.find((i) => i.uid === 'uid-new-2');
  assert.deepEqual(mouse.returnTypeTarget, { existing: false, id: null, tempIndex: 0, name: 'Staples' });
  assert.equal(mouse.orderId, null);

  // Simulate double-import: after applying incoming once, re-merging adds 0 of everything
  const afterMerge = {
    returnTypes: [...existing.returnTypes, { id: 12, name: 'Staples', sort: 2 }],
    orders: [...existing.orders, ...plan.newOrders],
    items: [
      ...existing.items,
      ...plan.newItems.map((it, idx) => ({ ...it, id: idx + 2, returnTypeId: idx === 0 ? 10 : 12 }))
    ]
  };
  const secondPass = IO.planMerge({ existing: afterMerge, incoming });
  assert.deepEqual(secondPass.stats, {
    typesAdded: 0,
    typesSkipped: 2,
    ordersAdded: 0,
    ordersSkipped: 2,
    itemsAdded: 0,
    itemsSkipped: 3
  });
});

test('isDuplicateTypeName enforces case-insensitive trimmed uniqueness', () => {
  const types = [
    { id: 1, name: 'UPS', sort: 0 },
    { id: 2, name: "Kohl's", sort: 1 }
  ];
  assert.equal(IO.isDuplicateTypeName(types, '  ups '), true);
  assert.equal(IO.isDuplicateTypeName(types, 'UPS', 1), false);
  assert.equal(IO.isDuplicateTypeName(types, "kohl's", 1), true);
  assert.equal(IO.isDuplicateTypeName(types, 'Staples'), false);
});

test('planReassignOnTypeDelete reassigns affected items and rejects deleting into self', () => {
  const items = [
    { id: 1, returnTypeId: 2 },
    { id: 2, returnTypeId: 1 },
    { id: 3, returnTypeId: 2 }
  ];
  const updated = IO.planReassignOnTypeDelete(items, 2, 1);
  assert.deepEqual(
    updated.map((it) => it.returnTypeId),
    [1, 1, 1]
  );
  // Original items array is not mutated
  assert.equal(items[0].returnTypeId, 2);

  assert.throws(() => IO.planReassignOnTypeDelete(items, 2, 2));
  assert.throws(() => IO.planReassignOnTypeDelete(items, 2, null));
});

test('validateOrderId and validateImageFile enforce constraints', () => {
  assert.equal(IO.validateOrderId('   ').ok, false);
  const amazon = IO.validateOrderId('113-1234567-1234567');
  assert.equal(amazon.ok, true);
  assert.equal(amazon.matchesAmazonFormat, true);
  const custom = IO.validateOrderId('Holiday Gifts');
  assert.equal(custom.ok, true);
  assert.equal(custom.matchesAmazonFormat, false);

  assert.equal(IO.validateImageFile({ name: 'qr.png', type: 'image/png', size: 1024 }).ok, true);
  assert.equal(IO.validateImageFile({ name: 'big.png', type: 'image/png', size: 11 * 1024 * 1024 }).ok, false);
  assert.equal(IO.validateImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 100 }).ok, false);
});
