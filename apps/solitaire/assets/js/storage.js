(function (root, factory) {
  'use strict';
  const deckApi = root && root.Solitaire ? root.Solitaire.Deck : null;
  const api = factory(deckApi);
  if (root) {
    root.Solitaire = root.Solitaire || {};
    root.Solitaire.Storage = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Deck) {
  'use strict';

  const STORAGE_KEY = 'solitaire:v1';
  const STATS_KEY = 'solitaire:stats:v1';
  const MAX_SAVED_HISTORY = 50;

  function validatePile(pile, seen) {
    if (!Array.isArray(pile)) return false;
    for (let i = 0; i < pile.length; i += 1) {
      const card = pile[i];
      if (!Deck.isValidCard(card)) return false;
      if (seen) {
        if (seen.has(card.id)) return false;
        seen.add(card.id);
      }
    }
    return true;
  }

  function validateBoard(obj, requireFullDeck) {
    if (!obj || typeof obj !== 'object') return false;
    if (!Array.isArray(obj.foundations) || obj.foundations.length !== 4) return false;
    if (!Array.isArray(obj.tableau) || obj.tableau.length !== 7) return false;

    const seen = requireFullDeck ? new Set() : null;
    if (!validatePile(obj.stock, seen)) return false;
    if (!validatePile(obj.waste, seen)) return false;
    for (let i = 0; i < 4; i += 1) {
      if (!validatePile(obj.foundations[i], seen)) return false;
    }
    for (let i = 0; i < 7; i += 1) {
      if (!validatePile(obj.tableau[i], seen)) return false;
    }
    if (requireFullDeck && seen.size !== 52) return false;
    return true;
  }

  function validateState(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.version !== 1) return false;
    if (!validateBoard(data, true)) return false;
    if (data.drawCount !== 1 && data.drawCount !== 3) return false;
    if (typeof data.moves !== 'number' || !Number.isFinite(data.moves) || data.moves < 0) {
      return false;
    }
    if (typeof data.elapsedSec !== 'number' || !Number.isFinite(data.elapsedSec) || data.elapsedSec < 0) {
      return false;
    }
    return true;
  }

  function saveGame(state) {
    if (!state) return;
    try {
      if (typeof localStorage === 'undefined') return;
      const trimmedHistory = Array.isArray(state.history)
        ? state.history.slice(-MAX_SAVED_HISTORY)
        : [];
      const payload = {
        version: 1,
        stock: state.stock,
        waste: state.waste,
        foundations: state.foundations,
        tableau: state.tableau,
        drawCount: state.drawCount === 3 ? 3 : 1,
        moves: Math.max(0, Math.floor(state.moves || 0)),
        elapsedSec: Math.max(0, Math.floor(state.elapsedSec || 0)),
        history: trimmedHistory
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (_err) {
      // Ignore quota or private-browsing storage errors.
    }
  }

  function loadGame() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!validateState(parsed)) {
        clearGame();
        return null;
      }
      const validHistory = [];
      if (Array.isArray(parsed.history)) {
        for (let i = 0; i < parsed.history.length; i += 1) {
          const snap = parsed.history[i];
          if (
            validateBoard(snap, true) &&
            (snap.drawCount === 1 || snap.drawCount === 3) &&
            typeof snap.moves === 'number' &&
            Number.isFinite(snap.moves) &&
            snap.moves >= 0
          ) {
            validHistory.push(snap);
          }
        }
      }
      return {
        stock: parsed.stock,
        waste: parsed.waste,
        foundations: parsed.foundations,
        tableau: parsed.tableau,
        drawCount: parsed.drawCount,
        moves: Math.floor(parsed.moves),
        elapsedSec: Math.floor(parsed.elapsedSec),
        history: validHistory
      };
    } catch (_err) {
      return null;
    }
  }

  function clearGame() {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.removeItem(STORAGE_KEY);
    } catch (_err) {
      // Ignore storage errors.
    }
  }

  function loadStats() {
    const empty = {
      draw1: { bestMoves: null, bestTime: null, wins: 0 },
      draw3: { bestMoves: null, bestTime: null, wins: 0 }
    };
    try {
      if (typeof localStorage === 'undefined') return empty;
      const raw = localStorage.getItem(STATS_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty;
      ['draw1', 'draw3'].forEach(function (key) {
        const entry = parsed[key];
        if (!entry || typeof entry !== 'object') return;
        empty[key] = {
          bestMoves: typeof entry.bestMoves === 'number' && entry.bestMoves >= 0 ? entry.bestMoves : null,
          bestTime: typeof entry.bestTime === 'number' && entry.bestTime >= 0 ? entry.bestTime : null,
          wins: typeof entry.wins === 'number' && entry.wins >= 0 ? entry.wins : 0
        };
      });
      return empty;
    } catch (_err) {
      return empty;
    }
  }

  function recordWin(drawCount, moves, elapsedSec) {
    const stats = loadStats();
    const key = drawCount === 3 ? 'draw3' : 'draw1';
    const entry = stats[key];
    const isNewBestMoves = entry.bestMoves === null || moves < entry.bestMoves;
    const isNewBestTime = entry.bestTime === null || elapsedSec < entry.bestTime;
    if (isNewBestMoves) entry.bestMoves = moves;
    if (isNewBestTime) entry.bestTime = elapsedSec;
    entry.wins += 1;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STATS_KEY, JSON.stringify(stats));
      }
    } catch (_err) {
      // Ignore storage errors.
    }
    return {
      entry: entry,
      isNewBestMoves: isNewBestMoves,
      isNewBestTime: isNewBestTime
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    saveGame: saveGame,
    loadGame: loadGame,
    clearGame: clearGame,
    loadStats: loadStats,
    recordWin: recordWin
  };
});
