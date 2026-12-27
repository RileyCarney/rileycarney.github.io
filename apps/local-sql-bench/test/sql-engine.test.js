'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { LocalSqlEngine, SqlSyntaxError, quoteIdent, isReadOnlyStatement } = require('../sql-engine.js');
const { createAdapter } = require('../engine-adapter.js');

function seedEngine() {
  const db = new LocalSqlEngine();
  db.exec('CREATE TABLE customers (id INTEGER, name TEXT, region TEXT, tier TEXT);');
  db.exec('INSERT INTO customers (id, name, region, tier) VALUES (?, ?, ?, ?);', [1, 'Northwind', 'East', 'Enterprise']);
  db.exec('INSERT INTO customers (id, name, region, tier) VALUES (?, ?, ?, ?);', [2, 'Boreal', 'West', 'Growth']);
  db.exec('INSERT INTO customers (id, name, region, tier) VALUES (?, ?, ?, ?);', [3, 'Kestrel', 'East', null]);
  db.exec('INSERT INTO customers (id, name, region, tier) VALUES (?, ?, ?, ?);', [4, 'Alder', 'EU', 'Starter']);

  db.exec('CREATE TABLE orders (order_id INTEGER, customer_id INTEGER, amount REAL, status TEXT);');
  db.insertRows('orders', ['order_id', 'customer_id', 'amount', 'status'], [
    [101, 1, 200, 'paid'],
    [102, 1, 300, 'paid'],
    [103, 2, 150, 'pending'],
    [104, 2, 50, 'refunded'],
    [105, 3, null, 'paid'],
    [106, 1, 100, 'paid']
  ]);
  return db;
}

test('SELECT, DISTINCT, aliases, WHERE predicates (LIKE, IN, BETWEEN, IS NULL)', () => {
  const db = seedEngine();

  const distinctRes = db.exec('SELECT DISTINCT region FROM customers ORDER BY region ASC;');
  assert.deepEqual(distinctRes.rows, [['EU'], ['East'], ['West']]);

  const likeRes = db.exec("SELECT name FROM customers WHERE name LIKE '%or%' ORDER BY name;");
  assert.deepEqual(likeRes.rows, [['Boreal'], ['Northwind']]);

  const inRes = db.exec("SELECT order_id FROM orders WHERE status IN ('pending', 'refunded') ORDER BY order_id;");
  assert.deepEqual(inRes.rows, [[103], [104]]);

  const betweenRes = db.exec('SELECT order_id FROM orders WHERE amount BETWEEN 100 AND 200 ORDER BY order_id;');
  assert.deepEqual(betweenRes.rows, [[101], [103], [106]]);

  const nullRes = db.exec('SELECT name FROM customers WHERE tier IS NULL;');
  assert.deepEqual(nullRes.rows, [['Kestrel']]);

  const notNullRes = db.exec('SELECT COUNT(*) AS cnt FROM orders WHERE amount IS NOT NULL;');
  assert.equal(notNullRes.rows[0][0], 5);
});

test('INNER JOIN, LEFT JOIN, GROUP BY, HAVING, aggregates, ORDER BY, LIMIT/OFFSET', () => {
  const db = seedEngine();

  const innerRes = db.exec(`
    SELECT c.region, COUNT(*) AS cnt, SUM(o.amount) AS total, AVG(o.amount) AS avg_amt, MIN(o.amount) AS min_amt, MAX(o.amount) AS max_amt
    FROM orders o
    INNER JOIN customers c ON o.customer_id = c.id
    WHERE o.status = 'paid'
    GROUP BY c.region
    HAVING SUM(o.amount) >= 100
    ORDER BY total DESC
  `);
  assert.deepEqual(innerRes.columns, ['region', 'cnt', 'total', 'avg_amt', 'min_amt', 'max_amt']);
  assert.equal(innerRes.rows.length, 1);
  assert.deepEqual(innerRes.rows[0], ['East', 4, 600, 200, 100, 300]);

  const leftRes = db.exec(`
    SELECT c.name, COUNT(o.order_id) AS order_cnt
    FROM customers c
    LEFT JOIN orders o ON c.id = o.customer_id
    GROUP BY c.name
    ORDER BY order_cnt DESC, c.name ASC
    LIMIT 2 OFFSET 1
  `);
  assert.deepEqual(leftRes.rows, [['Boreal', 2], ['Kestrel', 1]]);
});

test('WITH CTEs and CASE expressions', () => {
  const db = seedEngine();
  const res = db.exec(`
    WITH paid AS (
      SELECT customer_id, SUM(amount) AS total_paid
      FROM orders
      WHERE status = 'paid'
      GROUP BY customer_id
    )
    SELECT
      c.name,
      COALESCE(p.total_paid, 0) AS spend,
      CASE
        WHEN COALESCE(p.total_paid, 0) >= 500 THEN 'VIP'
        WHEN COALESCE(p.total_paid, 0) > 0 THEN 'Active'
        ELSE 'None'
      END AS segment
    FROM customers c
    LEFT JOIN paid p ON c.id = p.customer_id
    ORDER BY spend DESC, c.name ASC;
  `);
  assert.deepEqual(res.rows, [
    ['Northwind', 600, 'VIP'],
    ['Alder', 0, 'None'],
    ['Boreal', 0, 'None'],
    ['Kestrel', 0, 'None']
  ]);
});

test('quoted hostile identifiers round-trip safely', () => {
  const db = new LocalSqlEngine();
  const col = 'drop table; -- "x"';
  db.createTable('my table', [{ name: col, type: 'TEXT' }]);
  db.insertRows('my table', [col], [["O'Reilly"]]);
  const res = db.exec('SELECT ' + quoteIdent(col) + ' AS val FROM ' + quoteIdent('my table') + ';');
  assert.equal(res.rows[0][0], "O'Reilly");
});

test('syntax errors report line and column numbers', () => {
  const db = new LocalSqlEngine();
  assert.throws(
    () => db.exec('SELECT *\nFROM orders\nWHERE 1 = ;'),
    (err) => err instanceof SqlSyntaxError && err.line === 3 && err.column >= 10
  );
});

test('read-only classification and snapshot export/import + adapter paging', async () => {
  assert.equal(isReadOnlyStatement('SELECT 1'), true);
  assert.equal(isReadOnlyStatement('/* c */ WITH a AS (SELECT 1) SELECT * FROM a'), true);
  assert.equal(isReadOnlyStatement('EXPLAIN SELECT 1'), true);
  assert.equal(isReadOnlyStatement('DROP TABLE orders'), false);
  assert.equal(isReadOnlyStatement('DELETE FROM orders'), false);
  assert.equal(isReadOnlyStatement('SELECT 1; DROP TABLE orders;'), false);

  const db = seedEngine();
  const snap = db.exportState();
  const adapter = await createAdapter({ preferWorker: false });
  await adapter.importSnapshot(snap);
  const page = await adapter.execPaged('SELECT order_id FROM orders ORDER BY order_id;', { offset: 2, limit: 2 });
  assert.equal(page.totalRows, 6);
  assert.deepEqual(page.rows, [[103], [104]]);
});

test('LIKE avoids catastrophic backtracking (ReDoS) on repeated wildcards', () => {
  const db = new LocalSqlEngine();
  db.exec('CREATE TABLE items (val TEXT);');
  db.exec('INSERT INTO items (val) VALUES (?);', ['a'.repeat(39) + 'c']);
  const pattern = '%a'.repeat(20) + '%b';
  const start = Date.now();
  const res = db.exec('SELECT val FROM items WHERE val LIKE ?;', [pattern]);
  const elapsed = Date.now() - start;
  assert.equal(res.rows.length, 0);
  assert.ok(elapsed < 100, `LIKE took too long (${elapsed}ms)`);
});
