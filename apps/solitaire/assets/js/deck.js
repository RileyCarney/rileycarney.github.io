(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Solitaire = root.Solitaire || {};
    root.Solitaire.Deck = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SUITS = Object.freeze(['S', 'H', 'D', 'C']);
  const RANKS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

  const SUIT_META = Object.freeze({
    S: Object.freeze({ name: 'Spades', symbol: '\u2660', color: 'black' }),
    H: Object.freeze({ name: 'Hearts', symbol: '\u2665', color: 'red' }),
    D: Object.freeze({ name: 'Diamonds', symbol: '\u2666', color: 'red' }),
    C: Object.freeze({ name: 'Clubs', symbol: '\u2663', color: 'black' })
  });

  const RANK_LABELS = Object.freeze({
    1: 'A',
    2: '2',
    3: '3',
    4: '4',
    5: '5',
    6: '6',
    7: '7',
    8: '8',
    9: '9',
    10: '10',
    11: 'J',
    12: 'Q',
    13: 'K'
  });

  const RANK_NAMES = Object.freeze({
    1: 'Ace',
    2: 'Two',
    3: 'Three',
    4: 'Four',
    5: 'Five',
    6: 'Six',
    7: 'Seven',
    8: 'Eight',
    9: 'Nine',
    10: 'Ten',
    11: 'Jack',
    12: 'Queen',
    13: 'King'
  });

  function getSuitColor(suit) {
    const meta = SUIT_META[suit];
    return meta ? meta.color : '';
  }

  function getSuitSymbol(suit) {
    const meta = SUIT_META[suit];
    return meta ? meta.symbol : '';
  }

  function getSuitName(suit) {
    const meta = SUIT_META[suit];
    return meta ? meta.name : '';
  }

  function getRankLabel(rank) {
    return RANK_LABELS[rank] || String(rank);
  }

  function getRankName(rank) {
    return RANK_NAMES[rank] || String(rank);
  }

  function formatCardAriaLabel(card) {
    if (!card) return '';
    if (!card.faceUp) return 'Face-down card';
    return getRankName(card.rank) + ' of ' + getSuitName(card.suit) + ', face up';
  }

  function isValidCard(card) {
    if (!card || typeof card !== 'object') return false;
    if (typeof card.id !== 'string' || !card.id) return false;
    if (!SUIT_META[card.suit]) return false;
    if (!Number.isInteger(card.rank) || card.rank < 1 || card.rank > 13) return false;
    if (typeof card.faceUp !== 'boolean') return false;
    return true;
  }

  function cloneCard(card) {
    return {
      id: card.id,
      suit: card.suit,
      rank: card.rank,
      faceUp: Boolean(card.faceUp)
    };
  }

  function createDeck() {
    const deck = [];
    for (let s = 0; s < SUITS.length; s += 1) {
      const suit = SUITS[s];
      for (let r = 0; r < RANKS.length; r += 1) {
        const rank = RANKS[r];
        deck.push({
          id: suit + String(rank),
          suit: suit,
          rank: rank,
          faceUp: false
        });
      }
    }
    return deck;
  }

  function defaultRandomIndex(maxExclusive) {
    const g = typeof globalThis !== 'undefined' ? globalThis : null;
    if (g && g.crypto && typeof g.crypto.getRandomValues === 'function') {
      // Rejection sampling avoids modulo bias.
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      const buf = new Uint32Array(1);
      let val;
      do {
        g.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  }

  function shuffleDeck(cards, rng) {
    const result = cards.map(cloneCard);
    for (let i = result.length - 1; i > 0; i -= 1) {
      let j;
      if (typeof rng === 'function') {
        j = Math.floor(rng() * (i + 1));
      } else {
        j = defaultRandomIndex(i + 1);
      }
      if (j < 0) j = 0;
      if (j > i) j = i;
      const tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  return {
    SUITS: SUITS,
    RANKS: RANKS,
    SUIT_META: SUIT_META,
    RANK_LABELS: RANK_LABELS,
    RANK_NAMES: RANK_NAMES,
    getSuitColor: getSuitColor,
    getSuitSymbol: getSuitSymbol,
    getSuitName: getSuitName,
    getRankLabel: getRankLabel,
    getRankName: getRankName,
    formatCardAriaLabel: formatCardAriaLabel,
    isValidCard: isValidCard,
    cloneCard: cloneCard,
    createDeck: createDeck,
    shuffleDeck: shuffleDeck
  };
});
