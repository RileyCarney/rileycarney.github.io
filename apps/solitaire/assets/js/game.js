(function (root, factory) {
  'use strict';
  let deckApi;
  if (typeof module !== 'undefined' && module.exports) {
    deckApi = require('./deck.js');
  } else if (root && root.Solitaire && root.Solitaire.Deck) {
    deckApi = root.Solitaire.Deck;
  }
  const api = factory(deckApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Solitaire = root.Solitaire || {};
    root.Solitaire.Game = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Deck) {
  'use strict';

  const MAX_HISTORY = 200;
  const FOUNDATION_COUNT = 4;
  const TABLEAU_COUNT = 7;

  function clonePile(pile) {
    return pile.map(Deck.cloneCard);
  }

  function cloneBoard(state) {
    return {
      stock: clonePile(state.stock),
      waste: clonePile(state.waste),
      foundations: state.foundations.map(clonePile),
      tableau: state.tableau.map(clonePile)
    };
  }

  function cloneStateForHistory(state) {
    const board = cloneBoard(state);
    return {
      stock: board.stock,
      waste: board.waste,
      foundations: board.foundations,
      tableau: board.tableau,
      drawCount: state.drawCount,
      moves: state.moves
    };
  }

  function normalizeDrawCount(drawCount) {
    return drawCount === 3 ? 3 : 1;
  }

  function createGame(drawCount, customDeck) {
    const mode = normalizeDrawCount(drawCount);
    const deck = customDeck
      ? customDeck.map(function (c) {
          const copy = Deck.cloneCard(c);
          copy.faceUp = false;
          return copy;
        })
      : Deck.shuffleDeck(Deck.createDeck());

    const tableau = [];
    let cursor = 0;
    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      const pile = [];
      for (let j = 0; j <= i; j += 1) {
        const card = Deck.cloneCard(deck[cursor]);
        cursor += 1;
        card.faceUp = j === i;
        pile.push(card);
      }
      tableau.push(pile);
    }

    const stock = [];
    while (cursor < deck.length) {
      const card = Deck.cloneCard(deck[cursor]);
      cursor += 1;
      card.faceUp = false;
      stock.push(card);
    }

    return {
      stock: stock,
      waste: [],
      foundations: [[], [], [], []],
      tableau: tableau,
      drawCount: mode,
      moves: 0,
      elapsedSec: 0,
      history: []
    };
  }

  function isAlternatingPair(upperCard, lowerCard) {
    if (!upperCard || !lowerCard) return false;
    const upperColor = Deck.getSuitColor(upperCard.suit);
    const lowerColor = Deck.getSuitColor(lowerCard.suit);
    return upperColor !== lowerColor && lowerCard.rank === upperCard.rank - 1;
  }

  function canMoveToTableau(card, pile) {
    if (!card || !Array.isArray(pile)) return false;
    if (!card.faceUp) return false;
    if (pile.length === 0) {
      return card.rank === 13;
    }
    const top = pile[pile.length - 1];
    if (!top.faceUp) return false;
    return isAlternatingPair(top, card);
  }

  function canMoveToFoundation(card, foundation) {
    if (!card || !Array.isArray(foundation)) return false;
    if (!card.faceUp) return false;
    if (foundation.length === 0) {
      return card.rank === 1;
    }
    const top = foundation[foundation.length - 1];
    return card.suit === top.suit && card.rank === top.rank + 1;
  }

  function isMovableRun(pile, startIndex) {
    if (!Array.isArray(pile)) return false;
    if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= pile.length) {
      return false;
    }
    for (let i = startIndex; i < pile.length; i += 1) {
      if (!pile[i].faceUp) return false;
      if (i > startIndex && !isAlternatingPair(pile[i - 1], pile[i])) {
        return false;
      }
    }
    return true;
  }

  function extractSourceCards(state, source) {
    if (!state || !source || typeof source !== 'object') return null;

    if (source.zone === 'waste') {
      if (state.waste.length === 0) return null;
      const idx = state.waste.length - 1;
      if (source.cardIndex !== undefined && source.cardIndex !== idx) return null;
      const card = state.waste[idx];
      if (!card.faceUp) return null;
      return { cards: [card], startIndex: idx };
    }

    if (source.zone === 'foundation') {
      const pIdx = source.pileIndex;
      if (!Number.isInteger(pIdx) || pIdx < 0 || pIdx >= FOUNDATION_COUNT) return null;
      const pile = state.foundations[pIdx];
      if (pile.length === 0) return null;
      const idx = pile.length - 1;
      if (source.cardIndex !== undefined && source.cardIndex !== idx) return null;
      return { cards: [pile[idx]], startIndex: idx };
    }

    if (source.zone === 'tableau') {
      const pIdx = source.pileIndex;
      if (!Number.isInteger(pIdx) || pIdx < 0 || pIdx >= TABLEAU_COUNT) return null;
      const pile = state.tableau[pIdx];
      const idx = source.cardIndex;
      if (!isMovableRun(pile, idx)) return null;
      return { cards: pile.slice(idx), startIndex: idx };
    }

    return null;
  }

  function isLegalMove(state, source, target) {
    if (!state || !source || !target) return false;
    const extracted = extractSourceCards(state, source);
    if (!extracted || extracted.cards.length === 0) return false;

    const leadCard = extracted.cards[0];

    if (target.zone === 'foundation') {
      if (extracted.cards.length !== 1) return false;
      const tIdx = target.pileIndex;
      if (!Number.isInteger(tIdx) || tIdx < 0 || tIdx >= FOUNDATION_COUNT) return false;
      if (source.zone === 'foundation' && source.pileIndex === tIdx) return false;
      return canMoveToFoundation(leadCard, state.foundations[tIdx]);
    }

    if (target.zone === 'tableau') {
      const tIdx = target.pileIndex;
      if (!Number.isInteger(tIdx) || tIdx < 0 || tIdx >= TABLEAU_COUNT) return false;
      if (source.zone === 'tableau' && source.pileIndex === tIdx) return false;
      return canMoveToTableau(leadCard, state.tableau[tIdx]);
    }

    return false;
  }

  function getValidTargets(state, source) {
    const targets = [];
    for (let i = 0; i < FOUNDATION_COUNT; i += 1) {
      const t = { zone: 'foundation', pileIndex: i };
      if (isLegalMove(state, source, t)) targets.push(t);
    }
    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      const t = { zone: 'tableau', pileIndex: i };
      if (isLegalMove(state, source, t)) targets.push(t);
    }
    return targets;
  }

  function pushHistory(state) {
    const nextHistory = state.history.slice();
    nextHistory.push(cloneStateForHistory(state));
    if (nextHistory.length > MAX_HISTORY) {
      nextHistory.shift();
    }
    return nextHistory;
  }

  function draw(state) {
    if (!state) return null;
    if (state.stock.length === 0 && state.waste.length === 0) {
      return null;
    }

    const board = cloneBoard(state);
    const history = pushHistory(state);

    if (board.stock.length > 0) {
      const count = Math.min(normalizeDrawCount(state.drawCount), board.stock.length);
      for (let i = 0; i < count; i += 1) {
        const card = board.stock.pop();
        card.faceUp = true;
        board.waste.push(card);
      }
    } else {
      while (board.waste.length > 0) {
        const card = board.waste.pop();
        card.faceUp = false;
        board.stock.push(card);
      }
    }

    return {
      stock: board.stock,
      waste: board.waste,
      foundations: board.foundations,
      tableau: board.tableau,
      drawCount: state.drawCount,
      moves: state.moves + 1,
      elapsedSec: state.elapsedSec,
      history: history
    };
  }

  function moveCards(state, source, target) {
    if (!isLegalMove(state, source, target)) return null;

    const extracted = extractSourceCards(state, source);
    const board = cloneBoard(state);
    const history = pushHistory(state);

    let moved;
    if (source.zone === 'waste') {
      moved = [board.waste.pop()];
    } else if (source.zone === 'foundation') {
      moved = [board.foundations[source.pileIndex].pop()];
    } else {
      const sourcePile = board.tableau[source.pileIndex];
      moved = sourcePile.splice(extracted.startIndex);
      if (sourcePile.length > 0 && !sourcePile[sourcePile.length - 1].faceUp) {
        sourcePile[sourcePile.length - 1].faceUp = true;
      }
    }

    if (target.zone === 'foundation') {
      board.foundations[target.pileIndex].push(moved[0]);
    } else {
      for (let i = 0; i < moved.length; i += 1) {
        board.tableau[target.pileIndex].push(moved[i]);
      }
    }

    return {
      stock: board.stock,
      waste: board.waste,
      foundations: board.foundations,
      tableau: board.tableau,
      drawCount: state.drawCount,
      moves: state.moves + 1,
      elapsedSec: state.elapsedSec,
      history: history
    };
  }

  function findAutoMove(state, source) {
    const extracted = extractSourceCards(state, source);
    if (!extracted || extracted.cards.length === 0) return null;

    const leadCard = extracted.cards[0];

    // Prefer moving a single card to a foundation first (unless already on a foundation).
    if (extracted.cards.length === 1 && source.zone !== 'foundation') {
      for (let i = 0; i < FOUNDATION_COUNT; i += 1) {
        const target = { zone: 'foundation', pileIndex: i };
        if (isLegalMove(state, source, target)) return target;
      }
    }

    // Prefer non-empty tableau piles first.
    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      if (state.tableau[i].length === 0) continue;
      const target = { zone: 'tableau', pileIndex: i };
      if (isLegalMove(state, source, target)) return target;
    }

    // Move a King to an empty tableau pile only if it frees something (not already base of an empty-backed column).
    if (leadCard.rank === 13) {
      if (source.zone === 'tableau' && extracted.startIndex === 0) {
        return null;
      }
      for (let i = 0; i < TABLEAU_COUNT; i += 1) {
        if (state.tableau[i].length === 0) {
          const target = { zone: 'tableau', pileIndex: i };
          if (isLegalMove(state, source, target)) return target;
        }
      }
    }

    return null;
  }

  function isWon(state) {
    if (!state || !Array.isArray(state.foundations)) return false;
    if (state.foundations.length !== FOUNDATION_COUNT) return false;
    for (let i = 0; i < FOUNDATION_COUNT; i += 1) {
      if (!Array.isArray(state.foundations[i]) || state.foundations[i].length !== 13) {
        return false;
      }
    }
    return true;
  }

  function canAutoComplete(state) {
    if (!state || isWon(state)) return false;
    if (state.stock.length > 0 || state.waste.length > 0) return false;
    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      const pile = state.tableau[i];
      for (let j = 0; j < pile.length; j += 1) {
        if (!pile[j].faceUp) return false;
      }
    }
    return true;
  }

  function stepAutoComplete(state) {
    if (!state || isWon(state)) return null;
    let bestSource = null;
    let bestTarget = null;
    let bestRank = Infinity;

    for (let i = 0; i < TABLEAU_COUNT; i += 1) {
      const pile = state.tableau[i];
      if (pile.length === 0) continue;
      const topIdx = pile.length - 1;
      const topCard = pile[topIdx];
      if (!topCard.faceUp) continue;
      for (let f = 0; f < FOUNDATION_COUNT; f += 1) {
        if (canMoveToFoundation(topCard, state.foundations[f])) {
          if (topCard.rank < bestRank) {
            bestRank = topCard.rank;
            bestSource = { zone: 'tableau', pileIndex: i, cardIndex: topIdx };
            bestTarget = { zone: 'foundation', pileIndex: f };
          }
          break;
        }
      }
    }

    if (!bestSource || !bestTarget) return null;
    return moveCards(state, bestSource, bestTarget);
  }

  function undo(state) {
    if (!state || !Array.isArray(state.history) || state.history.length === 0) {
      return null;
    }
    const nextHistory = state.history.slice();
    const snap = nextHistory.pop();
    const board = cloneBoard(snap);
    return {
      stock: board.stock,
      waste: board.waste,
      foundations: board.foundations,
      tableau: board.tableau,
      drawCount: snap.drawCount,
      moves: snap.moves,
      elapsedSec: state.elapsedSec,
      history: nextHistory
    };
  }

  function setDrawCount(state, drawCount) {
    const mode = normalizeDrawCount(drawCount);
    return {
      stock: clonePile(state.stock),
      waste: clonePile(state.waste),
      foundations: state.foundations.map(clonePile),
      tableau: state.tableau.map(clonePile),
      drawCount: mode,
      moves: state.moves,
      elapsedSec: state.elapsedSec,
      history: state.history.slice()
    };
  }

  function countCards(state) {
    let total = state.stock.length + state.waste.length;
    for (let i = 0; i < FOUNDATION_COUNT; i += 1) total += state.foundations[i].length;
    for (let i = 0; i < TABLEAU_COUNT; i += 1) total += state.tableau[i].length;
    return total;
  }

  return {
    MAX_HISTORY: MAX_HISTORY,
    FOUNDATION_COUNT: FOUNDATION_COUNT,
    TABLEAU_COUNT: TABLEAU_COUNT,
    createGame: createGame,
    canMoveToTableau: canMoveToTableau,
    canMoveToFoundation: canMoveToFoundation,
    isMovableRun: isMovableRun,
    extractSourceCards: extractSourceCards,
    isLegalMove: isLegalMove,
    getValidTargets: getValidTargets,
    cloneStateForHistory: cloneStateForHistory,
    draw: draw,
    moveCards: moveCards,
    findAutoMove: findAutoMove,
    canAutoComplete: canAutoComplete,
    stepAutoComplete: stepAutoComplete,
    undo: undo,
    isWon: isWon,
    setDrawCount: setDrawCount,
    countCards: countCards
  };
});
