'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const IO = require('../assets/io.js');
const AmazonParser = require('../assets/amazon-parser.js');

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

const SAMPLE_AMAZON_ORDERS_MD = `azon Now Delivery

Your package was left near the front door or porch.

[![Organic Valley, Organic Cultured Buttermilk 1%, 32 oz](https://m.media-amazon.com/images/I/711Fd9227xL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B000WLW9TW&externalIngress=true)
[![ARM & HAMMER Fresh Effects Odor Neutralizing Baking Soda Pouches, 5 Count | Long-Lasting, Fragrance-Free, For Shoes, Cars, Small Spaces, Odor Absorber](https://m.media-amazon.com/images/I/81USGEFlnVL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B0FGHNL1FJ&externalIngress=true)
[![OREO Chocolate Sandwich Cookies, 13.29 oz | Always made with Real Cocoa, Certified Kosher](https://m.media-amazon.com/images/I/81sKDURDbPL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B0BMWKWMKK&externalIngress=true)3
[![Amazon Grocery, Plain Whipped Cream Cheese Spread, 8 Oz](https://m.media-amazon.com/images/I/71ZASQeidyL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B0883PBXGT&externalIngress=true)4
[![McCormick Pumpkin Pie Spice, 9 oz](https://m.media-amazon.com/images/I/81vqAztGVnL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B0916J4GYY&externalIngress=true)

- [Track Package](https://www.amazon.com/progress-tracker/package?ref=ppx_yo2ov_dt_b_fed_qcx_pt&packageIndex=0&orderId=113-9121266-3845001&_encoding=UTF8&shipmentId=NtH36G3pf)
- [Get product support](https://www.amazon.com/ps/product-support/order?orderId=113-9121266-3845001&ref=ppx_yo2ov_dt_b_fed_product_support)
- [Return or Replace Items](https://www.amazon.com/spr/returns/cart?ref=ppx_yo2ov_dt_b_fed_qcx_return_replace&orderID=113-9121266-3845001&_encoding=UTF8)

More options
![Image not found.](https://m.media-amazon.com/images/I/41V2Mca8CpL._SS84_.png)

##### 

- Order placed
    December 24, 2026
- Total
    $53.36
- Ship to
    Ananya
- Ordered by
    Ananya
- Order # 113-1332588-1829821
- [View order details](https://www.amazon.com/your-orders/order-details?orderID=113-1332588-1829821&ref=ppx_yo2ov_dt_b_fed_order_details) [View invoice](https://www.amazon.com/gp/css/summary/print.html?orderID=113-1332588-1829821&ref=ppx_yo2ov_dt_b_fed_invoice_pos)

Ask Alexa about this order

---

### Amazon Now Delivery

Your package was left near the front door or porch.

[![Rao's Homemade Vodka Sauce, 24 oz](https://m.media-amazon.com/images/I/71CS8nt1NsL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B00112W3D8&externalIngress=true)2
[![FLYBYJING Original Sichuan Chili Crisp](https://m.media-amazon.com/images/I/71p7+7NV3zL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B0849Q133Y&externalIngress=true)
[![FLYBYJING Sweet + Spicy Sichuan Chili Sauce](https://m.media-amazon.com/images/I/71IEKiMPg4L._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B08ZZMYHKB&externalIngress=true)
[![365 by Whole Foods Market, Organic Angel Hair Pasta, 16 Ounce](https://m.media-amazon.com/images/I/51bFRZQC3mL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B074H6X463&externalIngress=true)2
[![Cal Organic Organic Green Onions, 5.5 OZ](https://m.media-amazon.com/images/I/41vsi9D3KML._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B09HQGS1K8&externalIngress=true)

- [Track Package](https://www.amazon.com/progress-tracker/package?ref=ppx_yo2ov_dt_b_fed_qcx_pt&packageIndex=0&orderId=113-1332588-1829821&_encoding=UTF8&shipmentId=N4tv2f1Bf)
- [Return or Replace Items](https://www.amazon.com/spr/returns/cart?ref=ppx_yo2ov_dt_b_fed_qcx_return_replace&orderID=113-1332588-1829821&_encoding=UTF8)
- [Share gift receipt](https://www.amazon.com/gcx/-/ty/gr/113-1332588-1829821/shipment?ref=ppx_yo2ov_dt_b_fed_gcx_share_gift_receipt)

More options
![Image not found.](https://m.media-amazon.com/images/I/41V2Mca8CpL._SS84_.png)

##### 

- Order placed
    December 24, 2026
- Total
    $54.76
- Ship to
    Ananya
- Ordered by
    Ananya
- Order # 113-8297426-4151435
- [View order details](https://www.amazon.com/your-orders/order-details?orderID=113-8297426-4151435&ref=ppx_yo2ov_dt_b_fed_order_details) [View invoice](https://www.amazon.com/gp/css/summary/print.html?orderID=113-8297426-4151435&ref=ppx_yo2ov_dt_b_fed_invoice_pos)

Ask Alexa about this order

---

### Amazon Now Delivery

Your package was left near the front door or porch.

[![365 by Whole Foods Market Salted Butter, 16 OZ](https://m.media-amazon.com/images/I/71Hh8rIRf6L._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B08BQS7BRR&externalIngress=true)4
[![Benadryl Allergy Relief Ultratabs, 25 mg Diphenhydramine HCl, 24 ct](https://m.media-amazon.com/images/I/81Z43SiK01L._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B00NB41OMU&externalIngress=true)
[![Niman Ranch, All Natural, Ground Pork, 1 lb](https://m.media-amazon.com/images/I/81yQxM-CnPL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B074Z5JWD2&externalIngress=true)2
[![365 by Whole Foods Market, Organic Sugar, 32 Ounce](https://m.media-amazon.com/images/I/51+-++zG6mL._SS142_.jpg)](https://www.amazon.com/now/browse?ingressAction=asinClick&ref=ppx_yo2ov_dt_b_fed_qcx_asin_title&ingressAsin=B074VBL8FP&externalIngress=true)

- [Track Package](https://www.amazon.com/progress-tracker/package?ref=ppx_yo2ov_dt_b_fed_qcx_pt&packageIndex=0&orderId=113-8297426-4151435&_encoding=UTF8&shipmentId=Nv87d2jWf)
- [Get product support](https://www.amazon.com/ps/product-support/order?orderId=113-8297426-4151435&ref=ppx_yo2ov_dt_b_fed_product_support)
- [Return or Replace Items](https://www.amazon.com/spr/returns/cart?ref=ppx_yo2ov_dt_b_fed_qcx_return_replace&orderID=113-8297426-4151435&_encoding=UTF8)

More options
![Image not found.](https://m.media-amazon.com/images/I/41V2Mca8CpL._SS84_.png)

##### 

- Order placed
    December 24, 2026
- Total
    $100.00
- Order # 111-8918628-0448210
- [View order details](https://www.amazon.com/your-orders/order-details?orderID=111-8918628-0448210&ref=ppx_yo2ov_dt_b_fed_order_details)`;

test('AmazonOrdersParser parses copied Amazon order history with aligned headers, quantities, and ASINs', () => {
  assert.equal(AmazonParser.looksLikeAmazonOrdersText(SAMPLE_AMAZON_ORDERS_MD), true);
  assert.equal(AmazonParser.looksLikeAmazonOrdersText('{"app":"amazon-returns"}'), false);

  const orders = AmazonParser.parseOrdersText(SAMPLE_AMAZON_ORDERS_MD);
  assert.equal(orders.length, 4);

  // Order 1 (partial start without header)
  assert.equal(orders[0].orderId, '113-9121266-3845001');
  assert.equal(orders[0].total, null);
  assert.equal(orders[0].items.length, 5);
  assert.equal(orders[0].items[0].asin, 'B000WLW9TW');
  assert.equal(orders[0].items[0].quantity, 1);
  assert.equal(orders[0].items[2].asin, 'B0BMWKWMKK');
  assert.equal(orders[0].items[2].quantity, 3);
  assert.equal(orders[0].items[3].asin, 'B0883PBXGT');
  assert.equal(orders[0].items[3].quantity, 4);

  // Order 2 (header aligned with following delivery block)
  assert.equal(orders[1].orderId, '113-1332588-1829821');
  assert.equal(orders[1].placedDate, 'December 24, 2026');
  assert.equal(orders[1].total, '$53.36');
  assert.equal(orders[1].shipTo, 'Ananya');
  assert.equal(orders[1].items.length, 5);
  assert.equal(orders[1].items[0].asin, 'B00112W3D8');
  assert.equal(orders[1].items[0].quantity, 2);
  assert.equal(orders[1].items[3].quantity, 2);

  // Order 3
  assert.equal(orders[2].orderId, '113-8297426-4151435');
  assert.equal(orders[2].total, '$54.76');
  assert.equal(orders[2].items.length, 4);
  assert.equal(orders[2].items[0].quantity, 4);
  assert.equal(orders[2].items[2].quantity, 2);

  // Order 4 (trailing header-only card)
  assert.equal(orders[3].orderId, '111-8918628-0448210');
  assert.equal(orders[3].total, '$100.00');
  assert.equal(orders[3].items.length, 0);

  const summary = AmazonParser.summarizeOrders(orders);
  assert.deepEqual(summary, { orderCount: 4, productCount: 14, unitCount: 25 });

  // Default payload creates orders only and passes IO.validatePayload
  const ordersOnlyPayload = AmazonParser.toBackupPayload(orders);
  const check1 = IO.validatePayload(ordersOnlyPayload);
  assert.equal(check1.ok, true);
  assert.equal(check1.data.orders.length, 4);
  assert.equal(check1.data.items.length, 0);

  // With createItems: true creates placeholder items linked to order IDs
  const withItemsPayload = AmazonParser.toBackupPayload(orders, { createItems: true, returnTypeName: 'Whole Foods' });
  const check2 = IO.validatePayload(withItemsPayload);
  assert.equal(check2.ok, true);
  assert.equal(check2.data.orders.length, 4);
  assert.equal(check2.data.orders[0].placedDate, undefined); // partial start has no Order placed
  assert.equal(check2.data.orders[1].placedDate, 'December 24, 2026');
  assert.equal(check2.data.orders[2].placedDate, 'December 24, 2026');
  assert.equal(check2.data.orders[3].placedDate, 'December 24, 2026');
  assert.equal(check2.data.items.length, 14);
  assert.equal(check2.data.items[0].orderId, '113-9121266-3845001');
  assert.equal(check2.data.items[0].returnTypeName, 'Whole Foods');
  assert.equal(check2.data.items[0].title, 'Organic Valley, Organic Cultured Buttermilk 1%, 32 oz');
  assert.equal(check2.data.items[0].asin, 'B000WLW9TW');
  assert.equal(check2.data.items[0].quantity, 1);
  assert.equal(check2.data.items[2].quantity, 3);
  assert.equal(check2.data.items[3].quantity, 4);
  assert.match(check2.data.items[0].productUrl, /ingressAsin=B000WLW9TW/);

  // Merging preserves placedDate on orders and title, asin, quantity, productUrl, and imageUrl on items
  const mergePlan = IO.planMerge({ existing: { returnTypes: [], orders: [], items: [] }, incoming: check2.data });
  assert.equal(mergePlan.newOrders[0].placedDate, undefined);
  assert.equal(mergePlan.newOrders[1].placedDate, 'December 24, 2026');
  assert.equal(mergePlan.newItems.length, 14);
  assert.equal(mergePlan.newItems[0].title, 'Organic Valley, Organic Cultured Buttermilk 1%, 32 oz');
  assert.equal(mergePlan.newItems[0].imageUrl, 'https://m.media-amazon.com/images/I/711Fd9227xL._SS142_.jpg');
  assert.equal(mergePlan.newItems[2].quantity, 3);

  // buildExportPayload round-trips placedDate
  const exported = IO.buildExportPayload({
    returnTypes: check2.data.returnTypes,
    orders: mergePlan.newOrders,
    items: check2.data.items
  });
  assert.equal(exported.orders[1].placedDate, 'December 24, 2026');
});

test('AmazonOrdersParser handles nested brackets, empty alt text return cards, and placeholder GIFs', () => {
  const md = `
- Order placed
    November 19, 2026
- Total
    $6.62
- Order # 112-0324734-1077837

---

### Delivered November 21

Your package was left near the front door or porch.

- [![Prime Screen [10 Pack] Nicotine Tobacco Cotinine Urine Test Kit](https://m.media-amazon.com/images/I/81YjbEPvJnL._SS142_.jpg)](https://www.amazon.com/dp/B07CZRMQ6F?ref=ppx_yo2ov_dt_b_fed_asin_title)
- [Track package](https://www.amazon.com/progress-tracker/package?orderId=112-0324734-1077837)

- Order placed
    October 5, 2026
- Total
    $36.42
- Order # 113-4709038-6337868

---

### Return request approved

The seller has approved your return request.

- [![](https://m.media-amazon.com/images/I/01RmK+J4pJL._SS142_.gif)](https://www.amazon.com/dp/B0HFVV2XBB?ref=ppx_yo2ov_dt_b_fed_asin_title)
    [Dog Halloween Costumes Skeleton for Dogs, Small](https://www.amazon.com/dp/B0HFVV2XBB?ref=ppx_yo2ov_dt_b_fed_asin_title)
`;

  const orders = AmazonParser.parseOrdersText(md);
  assert.equal(orders.length, 2);
  assert.equal(orders[0].orderId, '112-0324734-1077837');
  assert.equal(orders[0].items.length, 1);
  assert.equal(orders[0].items[0].title, 'Prime Screen [10 Pack] Nicotine Tobacco Cotinine Urine Test Kit');
  assert.equal(orders[0].items[0].asin, 'B07CZRMQ6F');
  assert.equal(orders[0].items[0].imageUrl, 'https://m.media-amazon.com/images/I/81YjbEPvJnL._SS142_.jpg');

  assert.equal(orders[1].orderId, '113-4709038-6337868');
  assert.equal(orders[1].status, 'Return request approved');
  assert.equal(orders[1].items.length, 1);
  assert.equal(orders[1].items[0].title, 'Dog Halloween Costumes Skeleton for Dogs, Small');
  assert.equal(orders[1].items[0].asin, 'B0HFVV2XBB');
  assert.equal(orders[1].items[0].imageUrl, null); // placeholder GIF filtered out

  const payload = AmazonParser.toBackupPayload(orders, { createItems: true });
  const check = IO.validatePayload(payload);
  assert.equal(check.ok, true);
  assert.equal(check.data.items[0].imageUrl, 'https://m.media-amazon.com/images/I/81YjbEPvJnL._SS142_.jpg');
  assert.equal(check.data.items[1].imageUrl, undefined);

  // Reject non-http imageUrl silently during validation
  const badCheck = IO.validatePayload({
    ...payload,
    items: [{ ...payload.items[0], imageUrl: 'javascript:alert(1)' }]
  });
  assert.equal(badCheck.ok, true);
  assert.equal(badCheck.data.items[0].imageUrl, undefined);
});

test('orderGroups validate, round-trip through export/import, and merge with order groupId remapping', () => {
  assert.equal(IO.validateOrderGroupName('   ').ok, false);
  assert.equal(IO.validateOrderGroupName('December Returns').ok, true);

  const payload = IO.buildExportPayload({
    returnTypes: [{ id: 1, name: 'UPS', sort: 0 }],
    orderGroups: [{ id: 'grp-1', name: 'Holiday Batch', createdAt: 1700000000000 }],
    orders: [
      { orderId: '113-1111111-1111111', createdAt: 1700000000001, groupId: 'grp-1' },
      { orderId: '113-2222222-2222222', createdAt: 1700000000002 }
    ],
    items: []
  });

  const check = IO.validatePayload(payload);
  assert.equal(check.ok, true);
  assert.equal(check.data.orderGroups.length, 1);
  assert.equal(check.data.orderGroups[0].name, 'Holiday Batch');
  assert.equal(check.data.orders[0].groupId, 'grp-1');
  assert.equal(check.data.orders[1].groupId, undefined);

  // Merging into existing DB with same group name (different casing & id) remaps order.groupId
  const mergePlan = IO.planMerge({
    existing: {
      returnTypes: [],
      orderGroups: [{ id: 'existing-grp-id', name: 'holiday batch', createdAt: 1600000000000 }],
      orders: [],
      items: []
    },
    incoming: check.data
  });

  assert.equal(mergePlan.newOrderGroups.length, 0);
  assert.equal(mergePlan.newOrders.length, 2);
  assert.equal(mergePlan.newOrders[0].groupId, 'existing-grp-id');
  assert.equal(mergePlan.newOrders[1].groupId, undefined);

  // Merging a brand-new group preserves it and links orders to it
  const freshMerge = IO.planMerge({
    existing: { returnTypes: [], orderGroups: [], orders: [], items: [] },
    incoming: check.data
  });
  assert.equal(freshMerge.newOrderGroups.length, 1);
  assert.equal(freshMerge.newOrders[0].groupId, freshMerge.newOrderGroups[0].id);
});
