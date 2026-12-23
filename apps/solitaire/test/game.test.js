'use strict';

const assert = require('node:assert/strict');
const Deck = require('../assets/js/deck.js');
const Game = require('../assets/js/game.js');

function card(suit, rank, faceUp) {
  return {
    id: suit + String(rank),
    suit: suit,
    rank: rank,
    faceUp: faceUp !== false
  };
}

function makeEmptyState(drawCount) {
  return {
    stock: [],
    waste: [],
    foundations: [[], [], [], []],
    tableau: [[], [], [], [], [], [], []],
    drawCount: drawCount || 1,
    moves: 0,
    elapsedSec: 0,
    history: []
  };
}

function test(name, fn) {
  fn();
  console.log('PASS:', name);
}

test('deal invariants: 52 unique cards, 28 tableau, 24 stock', function () {
  const state = Game.createGame(1);
  assert.equal(Game.countCards(state), 52);
  assert.equal(state.stock.length, 24);
  assert.equal(state.waste.length, 0);

  const seen = new Set();
  for (let i = 0; i < state.stock.length; i += 1) {
    assert.equal(state.stock[i].faceUp, false);
    assert.equal(seen.has(state.stock[i].id), false);
    seen.add(state.stock[i].id);
  }

  let tableauCount = 0;
  for (let p = 0; p < 7; p += 1) {
    const pile = state.tableau[p];
    assert.equal(pile.length, p + 1);
    tableauCount += pile.length;
    for (let i = 0; i < pile.length; i += 1) {
      assert.equal(pile[i].faceUp, i === pile.length - 1);
      assert.equal(seen.has(pile[i].id), false);
      seen.add(pile[i].id);
    }
  }
  assert.equal(tableauCount, 28);
  assert.equal(seen.size, 52);
});

test('shuffleDeck preserves all cards and supports deterministic rng', function () {
  const deck = Deck.createDeck();
  const s1 = Deck.shuffleDeck(deck, function () { return 0.25; });
  const s2 = Deck.shuffleDeck(deck, function () { return 0.25; });
  assert.deepEqual(s1, s2);
  assert.equal(s1.length, 52);
  assert.equal(new Set(s1.map(function (c) { return c.id; })).size, 52);
});

test('tableau move legality: alternating color, descending rank, Kings on empty', function () {
  assert.equal(Game.canMoveToTableau(card('S', 13, true), []), true);
  assert.equal(Game.canMoveToTableau(card('H', 12, true), []), false);
  assert.equal(Game.canMoveToTableau(card('H', 6, true), [card('S', 7, true)]), true);
  assert.equal(Game.canMoveToTableau(card('D', 6, true), [card('H', 7, true)]), false);
  assert.equal(Game.canMoveToTableau(card('S', 6, true), [card('C', 7, true)]), false);
  assert.equal(Game.canMoveToTableau(card('H', 5, true), [card('S', 7, true)]), false);
  assert.equal(Game.canMoveToTableau(card('H', 6, true), [card('S', 7, false)]), false);
});

test('foundation move legality: Ace on empty, ascending same suit', function () {
  assert.equal(Game.canMoveToFoundation(card('S', 1, true), []), true);
  assert.equal(Game.canMoveToFoundation(card('S', 2, true), []), false);
  assert.equal(Game.canMoveToFoundation(card('S', 2, true), [card('S', 1, true)]), true);
  assert.equal(Game.canMoveToFoundation(card('C', 2, true), [card('S', 1, true)]), false);
  assert.equal(Game.canMoveToFoundation(card('S', 3, true), [card('S', 1, true)]), false);
});

test('run validation and multi-card move rejects foundation target', function () {
  const pile = [
    card('C', 10, false),
    card('S', 7, true),
    card('H', 6, true),
    card('C', 5, true)
  ];
  assert.equal(Game.isMovableRun(pile, 0), false);
  assert.equal(Game.isMovableRun(pile, 1), true);
  assert.equal(Game.isMovableRun(pile, 2), true);
  assert.equal(Game.isMovableRun(pile, 3), true);

  const badPile = [card('S', 7, true), card('C', 6, true)];
  assert.equal(Game.isMovableRun(badPile, 0), false);

  const state = makeEmptyState(1);
  state.tableau[0] = [card('C', 10, false), card('H', 6, true), card('S', 5, true)];
  state.tableau[1] = [card('C', 7, true)];

  // Multi-card run cannot move to foundation
  assert.equal(
    Game.moveCards(state, { zone: 'tableau', pileIndex: 0, cardIndex: 1 }, { zone: 'foundation', pileIndex: 0 }),
    null
  );

  // Move run to tableau[1] and auto-flip exposed face-down card
  const next = Game.moveCards(
    state,
    { zone: 'tableau', pileIndex: 0, cardIndex: 1 },
    { zone: 'tableau', pileIndex: 1 }
  );
  assert.ok(next);
  assert.equal(next.tableau[0].length, 1);
  assert.equal(next.tableau[0][0].faceUp, true);
  assert.equal(next.tableau[1].length, 3);
  assert.equal(next.moves, 1);
});

test('draw 1, draw 3 (including partial stock), and waste recycling order', function () {
  let state = makeEmptyState(1);
  state.stock = [card('S', 1, false), card('S', 2, false), card('S', 3, false)];

  state = Game.draw(state);
  assert.equal(state.stock.length, 2);
  assert.equal(state.waste.length, 1);
  assert.equal(state.waste[0].id, 'S3');
  assert.equal(state.waste[0].faceUp, true);

  // Draw 3 with only 2 cards remaining in stock
  state = Game.setDrawCount(state, 3);
  state = Game.draw(state);
  assert.equal(state.stock.length, 0);
  assert.equal(state.waste.length, 3);
  assert.deepEqual(
    state.waste.map(function (c) { return c.id; }),
    ['S3', 'S2', 'S1']
  );

  // Recycle waste back to stock reversed and face-down
  state = Game.draw(state);
  assert.equal(state.waste.length, 0);
  assert.equal(state.stock.length, 3);
  assert.deepEqual(
    state.stock.map(function (c) { return c.id; }),
    ['S1', 'S2', 'S3']
  );
  assert.equal(state.stock.every(function (c) { return !c.faceUp; }), true);

  // Drawing with both empty returns null
  const empty = makeEmptyState(1);
  assert.equal(Game.draw(empty), null);
});

test('auto-move prefers foundation over tableau and avoids pointless King loop', function () {
  const state = makeEmptyState(1);
  state.foundations[0] = [card('S', 1, true)];
  state.tableau[0] = [card('S', 2, true)];
  state.tableau[1] = [card('H', 3, true)];
  state.tableau[2] = [card('D', 13, true)];

  assert.deepEqual(
    Game.findAutoMove(state, { zone: 'tableau', pileIndex: 0, cardIndex: 0 }),
    { zone: 'foundation', pileIndex: 0 }
  );

  // King already at index 0 of an empty-backed column should not auto-move to another empty column
  assert.equal(
    Game.findAutoMove(state, { zone: 'tableau', pileIndex: 2, cardIndex: 0 }),
    null
  );
});

test('undo restores exact board and moves', function () {
  const initial = Game.createGame(1);
  const afterDraw = Game.draw(initial);
  assert.ok(afterDraw);
  assert.equal(afterDraw.moves, 1);

  const undone = Game.undo(afterDraw);
  assert.ok(undone);
  assert.equal(undone.moves, 0);
  assert.deepEqual(undone.stock, initial.stock);
  assert.deepEqual(undone.waste, initial.waste);
  assert.deepEqual(undone.tableau, initial.tableau);
  assert.deepEqual(undone.foundations, initial.foundations);
  assert.equal(Game.undo(undone), null);
});

test('canAutoComplete, stepAutoComplete, and isWon', function () {
  let state = makeEmptyState(1);
  for (let r = 13; r >= 1; r -= 1) {
    state.tableau[0].push(card('S', r, true));
    state.tableau[1].push(card('H', r, true));
    state.tableau[2].push(card('D', r, true));
    state.tableau[3].push(card('C', r, true));
  }

  assert.equal(Game.canAutoComplete(state), true);
  assert.equal(Game.isWon(state), false);

  let steps = 0;
  while (!Game.isWon(state) && steps < 60) {
    state = Game.stepAutoComplete(state);
    assert.ok(state);
    steps += 1;
  }

  assert.equal(steps, 52);
  assert.equal(Game.isWon(state), true);
  assert.equal(Game.canAutoComplete(state), false);
});

console.log('All Solitaire unit tests passed.');
