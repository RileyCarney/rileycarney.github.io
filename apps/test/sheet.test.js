'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../..');
const Engine = require(path.join(REPO_ROOT, 'apps/sheet/sheet-engine.js'));
const CustomNpcs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-custom-npcs.js'));
const RiSprites = require(path.join(REPO_ROOT, 'apps/system/mascot/sprites.js'));
const RiDogs = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-dogs.js'));
const RiMemory = require(path.join(REPO_ROOT, 'apps/system/mascot/ri-memory.js'));

test('normalizeRange, isCellInRange, fillRange, and toggleBooleanRange handle cell selections', () => {
  const range = Engine.normalizeRange(3, 4, 1, 2);
  assert.deepEqual(range, { rMin: 1, rMax: 3, cMin: 2, cMax: 4 });
  assert.equal(Engine.isCellInRange(2, 3, range), true);
  assert.equal(Engine.isCellInRange(0, 3, range), false);

  const cols = [
    { key: 'id', label: 'ID', type: 'text', readonly: true },
    { key: 'name', label: 'Name', type: 'text', readonly: false },
    { key: 'enabled', label: 'Enabled', type: 'boolean', readonly: false }
  ];
  const rows = [
    { id: 'a', name: 'One', enabled: false },
    { id: 'b', name: 'Two', enabled: false },
    { id: 'c', name: 'Three', enabled: true }
  ];

  // Range covers all cols rows 0..1; readonly id must stay untouched
  const filled = Engine.fillRange(rows, Engine.normalizeRange(0, 0, 1, 2), 'true', cols);
  assert.equal(rows[0].id, 'a');
  assert.equal(rows[1].id, 'b');
  assert.equal(rows[0].name, 'true');
  assert.equal(rows[0].enabled, true);
  assert.equal(rows[1].enabled, true);
  assert.equal(rows[2].enabled, true);
  assert.equal(filled.changedCount, 4);

  const toggled = Engine.toggleBooleanRange(rows, Engine.normalizeRange(0, 2, 2, 2), cols);
  assert.equal(toggled.changedCount, 3);
  assert.equal(rows[0].enabled, false);
  assert.equal(rows[1].enabled, false);
  assert.equal(rows[2].enabled, false);
});

test('npcsToSheetRows and applySheetRowsToNpcs round-trip custom NPC edits cleanly', () => {
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });
  const rows = Engine.npcsToSheetRows([baseDog], CustomNpcs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Black Labradoodle');
  assert.equal(rows[0].enabled, true);
  assert.equal(rows[0].roam, true);

  rows[0].name = 'Renamed Dog';
  rows[0].enabled = false;
  rows[0].float = true;
  const updated = Engine.applySheetRowsToNpcs(rows, [baseDog], CustomNpcs);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].name, 'Renamed Dog');
  assert.equal(updated[0].enabled, false);
  assert.equal(updated[0].features.float, true);
});

test('computeGraphSeries summarizes boolean NPC columns and numeric blank sheet columns', () => {
  const cols = Engine.buildNpcColumns(CustomNpcs);
  const rows = [
    { id: '1', name: 'A', enabled: true, roam: true, float: false },
    { id: '2', name: 'B', enabled: true, roam: false, float: true }
  ];
  const npcSeries = Engine.computeGraphSeries(rows, cols);
  const enabledBar = npcSeries.find((s) => s.key === 'enabled');
  const roamBar = npcSeries.find((s) => s.key === 'roam');
  assert.equal(enabledBar.value, 2);
  assert.equal(enabledBar.pct, 100);
  assert.equal(roamBar.value, 1);
  assert.equal(roamBar.pct, 50);

  const blank = Engine.createBlankSheet(3, 2);
  blank.rows[0].A = '10';
  blank.rows[1].A = '20';
  blank.rows[0].B = 'hello';
  const blankSeries = Engine.computeGraphSeries(blank.rows, blank.columns);
  assert.equal(blankSeries[0].value, 30);
  assert.equal(blankSeries[0].mode, 'sum');
  assert.equal(blankSeries[1].value, 1);
  assert.equal(blankSeries[1].mode, 'count');
});

test('rowsToCsv escapes quotes and neutralizes formula injection', () => {
  const csv = Engine.rowsToCsv(
    [{ name: '=SUM(A1)', note: 'hi "there"' }],
    [{ key: 'name', label: 'Name' }, { key: 'note', label: 'Note' }]
  );
  assert.ok(csv.includes('"\'=SUM(A1)"'));
  assert.ok(csv.includes('"hi ""there"""'));
});

test('NPC Settings replaces card list with Custom NPC List button and Sheet JS avoids innerHTML', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/index.html'), 'utf8');
  assert.equal(html.includes('id="settings-npc-custom-list"'), false, 'inline custom NPC list should be replaced');
  assert.ok(html.includes('id="settings-npc-open-sheet-btn"'), 'missing Custom NPC List button');
  assert.ok(html.includes('Custom NPC List'), 'button must read Custom NPC List');

  for (const rel of ['apps/sheet/app.js', 'apps/sheet/sheet-engine.js']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(src), false, `${rel} must not assign innerHTML`);
    assert.equal(/\bstyle\s*=\s*["']/.test(src), false, `${rel} must not emit inline style attributes`);
  }
});

test('getDataRange bounds cells with data and Ctrl+A handler wires it in app.js', () => {
  const blank = Engine.createBlankSheet(6, 5);
  assert.equal(Engine.getDataRange(blank.rows, blank.columns), null, 'empty sheet has null data range');

  blank.rows[1].B = 'hello';
  blank.rows[4].D = '42';
  blank.rows[2].C = '   ';
  assert.deepEqual(
    Engine.getDataRange(blank.rows, blank.columns),
    { rMin: 1, rMax: 4, cMin: 1, cMax: 3 }
  );

  const npcCols = Engine.buildNpcColumns(CustomNpcs);
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });
  const npcRows = Engine.npcsToSheetRows([baseDog, baseDog], CustomNpcs);
  assert.deepEqual(
    Engine.getDataRange(npcRows, npcCols),
    { rMin: 0, rMax: 1, cMin: 0, cMax: npcCols.length - 1 }
  );

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/sheet/app.js'), 'utf8');
  assert.ok(appSrc.includes('Engine.getDataRange(visibleRows, state.columns)'), 'Ctrl+A must call Engine.getDataRange');
  assert.match(appSrc, /\(ev\.ctrlKey \|\| ev\.metaKey\).*=== 'a'/, 'must handle Ctrl+A / Cmd+A');
  assert.ok(
    appSrc.includes("if (state.mode === 'blank')") &&
      appSrc.includes('state.selEnd = { r: state.filteredIndices.length - 1, c: state.columns.length - 1 };'),
    'Ctrl+A in blank sheet mode must select all cells in the sheet'
  );
});

test('clearRange and isRowBlank clear cells and detect blank rows respecting readonly columns', () => {
  const blank = Engine.createBlankSheet(2, 3);
  blank.rows[0].A = 'alpha';
  blank.rows[0].B = 'beta';
  blank.rows[1].A = 'keep';

  const clearedBlank = Engine.clearRange(blank.rows, Engine.normalizeRange(0, 0, 0, 2), blank.columns);
  assert.equal(clearedBlank.changedCount, 2);
  assert.equal(blank.rows[0].A, '');
  assert.equal(blank.rows[0].B, '');
  assert.equal(blank.rows[1].A, 'keep');
  assert.equal(Engine.isRowBlank(blank.rows[0], blank.columns), true);
  assert.equal(Engine.isRowBlank(blank.rows[1], blank.columns), false);

  const npcCols = Engine.buildNpcColumns(CustomNpcs);
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });
  const npcRows = Engine.npcsToSheetRows([baseDog], CustomNpcs);
  const clearedNpc = Engine.clearRange(
    npcRows,
    Engine.normalizeRange(0, 0, 0, npcCols.length - 1),
    npcCols
  );
  assert.ok(clearedNpc.changedCount > 0);
  assert.equal(npcRows[0].id, baseDog.id, 'readonly id stays intact');
  assert.equal(npcRows[0].name, '');
  assert.equal(npcRows[0].enabled, '');
  assert.equal(Engine.isRowBlank(npcRows[0], npcCols, { editableOnly: false }), false);
  assert.equal(Engine.isRowBlank(npcRows[0], npcCols, { editableOnly: true }), true);
});

test('deleteColumnsAt removes columns safely and refuses to delete the last column', () => {
  const blank = Engine.createBlankSheet(2, 3);
  blank.rows[0].A = '1';
  blank.rows[0].B = '2';
  blank.rows[0].C = '3';
  const blankDel = Engine.deleteColumnsAt(blank.columns, blank.rows, [1], { stripRowKeys: true });
  assert.equal(blankDel.deletedCount, 1);
  assert.deepEqual(blankDel.columns.map((c) => c.key), ['A', 'C']);
  assert.equal('B' in blank.rows[0], false);

  const lastDel = Engine.deleteColumnsAt([blankDel.columns[0]], blank.rows, [0], { stripRowKeys: true });
  assert.equal(lastDel.deletedCount, 0);
  assert.equal(lastDel.columns.length, 1);

  const npcCols = Engine.buildNpcColumns(CustomNpcs);
  const baseDog = CustomNpcs.exportBuiltinNpc('dog-black', {
    sprites: RiSprites,
    dogs: RiDogs,
    memory: RiMemory
  });
  const npcRows = Engine.npcsToSheetRows([baseDog], CustomNpcs);
  const npcDel = Engine.deleteColumnsAt(npcCols, npcRows, [1], { stripRowKeys: false });
  assert.equal(npcDel.deletedCount, 1);
  assert.equal(npcRows[0].id, baseDog.id, 'npc row id preserved when stripRowKeys is false');
});

test('Sheet UI wires Delete key and right-click Delete row / Delete column context menu', () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, 'apps/sheet/index.html'), 'utf8');
  assert.ok(html.includes('id="sheet-context-menu"'), 'missing context menu container');

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps/sheet/app.js'), 'utf8');
  assert.ok(appSrc.includes("ev.key === 'Delete'"), 'must handle Delete key');
  assert.ok(appSrc.includes('Engine.clearRange'), 'must clear range via Engine.clearRange');
  assert.ok(appSrc.includes('Engine.isRowBlank'), 'must detect blank rows via Engine.isRowBlank');
  assert.ok(appSrc.includes('Delete row'), 'context menu must include Delete row');
  assert.ok(appSrc.includes('Delete column'), 'context menu must include Delete column');
  assert.ok(appSrc.includes("addEventListener('contextmenu'"), 'must listen for contextmenu events');
});
