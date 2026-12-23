(function (root, factory) {
  'use strict';
  const deckApi = root && root.Solitaire ? root.Solitaire.Deck : null;
  const gameApi = root && root.Solitaire ? root.Solitaire.Game : null;
  const api = factory(deckApi, gameApi);
  if (root) {
    root.Solitaire = root.Solitaire || {};
    root.Solitaire.Render = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Deck, Game) {
  'use strict';

  const FOUNDATION_SUIT_ORDER = ['S', 'H', 'D', 'C'];
  const DRAW_ANIM_DURATION_MS = 280;
  const DRAW_ANIM_STAGGER_MS = 55;
  let drawAnimTimerId = 0;

  function formatTime(totalSeconds) {
    const sec = Math.max(0, Math.floor(totalSeconds || 0));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const rem = sec % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(rem).padStart(2, '0');
    if (hrs > 0) {
      return String(hrs) + ':' + mm + ':' + ss;
    }
    return mm + ':' + ss;
  }

  function createCardElement(card, zone, pileIndex, cardIndex, interactive) {
    const el = document.createElement('div');
    el.dataset.cardId = card.id;
    el.dataset.zone = zone;
    el.dataset.pileIndex = String(pileIndex);
    el.dataset.cardIndex = String(cardIndex);

    if (!card.faceUp) {
      el.className = 'card card-back';
      el.setAttribute('aria-hidden', 'true');
      return el;
    }

    const color = Deck.getSuitColor(card.suit);
    const rankLabel = Deck.getRankLabel(card.rank);
    const suitSymbol = Deck.getSuitSymbol(card.suit);

    el.className = 'card card-face is-' + color + (interactive ? ' card-interactive' : '');
    if (interactive) {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', Deck.formatCardAriaLabel(card));
    } else {
      el.setAttribute('aria-hidden', 'true');
    }

    const topCorner = document.createElement('div');
    topCorner.className = 'card-corner';
    const topRank = document.createElement('span');
    topRank.textContent = rankLabel;
    const topSuit = document.createElement('span');
    topSuit.className = 'card-corner-suit';
    topSuit.textContent = suitSymbol;
    topCorner.appendChild(topRank);
    topCorner.appendChild(topSuit);

    const center = document.createElement('div');
    center.className = 'card-center';
    if (card.rank >= 11) {
      const court = document.createElement('span');
      court.className = 'card-center-court';
      court.textContent = rankLabel;
      const courtSuit = document.createElement('span');
      courtSuit.className = 'court-suit';
      courtSuit.textContent = suitSymbol;
      court.appendChild(courtSuit);
      center.appendChild(court);
    } else {
      const centerSuit = document.createElement('span');
      centerSuit.className = 'card-center-suit';
      centerSuit.textContent = suitSymbol;
      center.appendChild(centerSuit);
    }

    const bottomCorner = document.createElement('div');
    bottomCorner.className = 'card-corner card-corner-bottom';
    const botRank = document.createElement('span');
    botRank.textContent = rankLabel;
    const botSuit = document.createElement('span');
    botSuit.className = 'card-corner-suit';
    botSuit.textContent = suitSymbol;
    bottomCorner.appendChild(botRank);
    bottomCorner.appendChild(botSuit);

    el.appendChild(topCorner);
    el.appendChild(center);
    el.appendChild(bottomCorner);

    return el;
  }

  function computePileOffsets(pile, cardHeight, availableHeight) {
    const offsets = [];
    if (pile.length === 0) return offsets;

    const baseDown = Math.max(8, Math.round(cardHeight * 0.12));
    const baseUp = Math.max(18, Math.round(cardHeight * 0.28));

    let naturalSpan = 0;
    for (let i = 0; i < pile.length - 1; i += 1) {
      naturalSpan += pile[i].faceUp ? baseUp : baseDown;
    }

    const maxSpan = Math.max(0, availableHeight - cardHeight);
    let scale = 1;
    if (naturalSpan > 0 && naturalSpan > maxSpan && maxSpan > 0) {
      scale = maxSpan / naturalSpan;
    }

    const downStep = Math.max(4, Math.round(baseDown * scale));
    const upStep = Math.max(13, Math.round(baseUp * scale));

    let y = 0;
    for (let i = 0; i < pile.length; i += 1) {
      offsets.push(y);
      y += pile[i].faceUp ? upStep : downStep;
    }
    return offsets;
  }

  function getRefs() {
    return {
      stock: document.getElementById('stock-pile'),
      waste: document.getElementById('waste-pile'),
      foundations: Array.prototype.slice.call(document.querySelectorAll('.foundation-pile')),
      tableaus: Array.prototype.slice.call(document.querySelectorAll('.tableau-pile')),
      moves: document.getElementById('stat-moves'),
      timer: document.getElementById('stat-timer'),
      btnSettings: document.getElementById('btn-settings'),
      settingsModal: document.getElementById('settings-modal'),
      btnSettingsClose: document.getElementById('btn-settings-close'),
      btnDraw1: document.getElementById('btn-draw-1'),
      btnDraw3: document.getElementById('btn-draw-3'),
      btnUndo: document.getElementById('btn-undo'),
      btnAutoComplete: document.getElementById('btn-auto-complete'),
      srStatus: document.getElementById('sr-status'),
      winModal: document.getElementById('win-modal'),
      winMoves: document.getElementById('win-moves'),
      winTime: document.getElementById('win-time'),
      winMode: document.getElementById('win-mode'),
      winBest: document.getElementById('win-best'),
      animLayer: document.getElementById('anim-layer')
    };
  }

  function renderStock(stockEl, stock, waste) {
    stockEl.textContent = '';
    stockEl.classList.toggle('is-empty-both', stock.length === 0 && waste.length === 0);

    if (stock.length > 0) {
      const back = document.createElement('div');
      back.className = 'card card-back';
      back.setAttribute('aria-hidden', 'true');
      stockEl.appendChild(back);

      const count = document.createElement('span');
      count.className = 'stock-count';
      count.textContent = String(stock.length);
      stockEl.appendChild(count);

      stockEl.setAttribute(
        'aria-label',
        'Stock pile, ' + stock.length + (stock.length === 1 ? ' card' : ' cards') + ' remaining. Activate to draw.'
      );
    } else if (waste.length > 0) {
      const recycle = document.createElement('span');
      recycle.className = 'stock-recycle';
      recycle.setAttribute('aria-hidden', 'true');
      recycle.textContent = '\u21BB';
      stockEl.appendChild(recycle);
      stockEl.setAttribute('aria-label', 'Stock empty. Activate to recycle waste pile.');
    } else {
      stockEl.setAttribute('aria-label', 'Stock and waste piles are empty.');
    }
  }

  function renderWaste(wasteEl, waste, drawCount) {
    wasteEl.textContent = '';
    if (waste.length === 0) return;

    const visibleCount = drawCount === 3 ? Math.min(3, waste.length) : Math.min(2, waste.length);
    const startIdx = waste.length - visibleCount;

    for (let i = startIdx; i < waste.length; i += 1) {
      const isTop = i === waste.length - 1;
      const el = createCardElement(waste[i], 'waste', 0, i, isTop);
      el.dataset.fan = drawCount === 3 ? String(i - startIdx) : '0';
      wasteEl.appendChild(el);
    }
  }

  function renderFoundations(foundationEls, foundations) {
    for (let f = 0; f < foundationEls.length; f += 1) {
      const el = foundationEls[f];
      const pile = foundations[f];
      el.textContent = '';

      if (pile.length === 0) {
        const placeholder = document.createElement('span');
        placeholder.className = 'foundation-placeholder';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.textContent = Deck.getSuitSymbol(FOUNDATION_SUIT_ORDER[f]);
        el.appendChild(placeholder);
      } else {
        const topIdx = pile.length - 1;
        const cardEl = createCardElement(pile[topIdx], 'foundation', f, topIdx, true);
        el.appendChild(cardEl);
      }
    }
  }

  function renderTableaus(tableauEls, tableau) {
    const viewportH = window.innerHeight || 720;
    const firstPile = tableauEls[0];
    const pileRect = firstPile ? firstPile.getBoundingClientRect() : { top: 180, width: 72 };
    const cardH = Math.round((pileRect.width || 72) * 1.4);
    const availableH = Math.max(cardH + 40, viewportH - Math.max(0, pileRect.top) - 48);

    for (let t = 0; t < tableauEls.length; t += 1) {
      const pileEl = tableauEls[t];
      const pile = tableau[t];
      pileEl.textContent = '';
      pileEl.classList.toggle('has-cards', pile.length > 0);

      if (pile.length === 0) {
        pileEl.style.height = String(cardH) + 'px';
        continue;
      }

      const offsets = computePileOffsets(pile, cardH, availableH);
      for (let i = 0; i < pile.length; i += 1) {
        const interactive = pile[i].faceUp && Game.isMovableRun(pile, i);
        const cardEl = createCardElement(pile[i], 'tableau', t, i, interactive);
        cardEl.style.transform = 'translate3d(0, ' + offsets[i] + 'px, 0)';
        pileEl.appendChild(cardEl);
      }

      const totalH = offsets[offsets.length - 1] + cardH;
      pileEl.style.height = String(totalH) + 'px';
    }
  }

  function updateTableauLayout(refs, state) {
    const viewportH = window.innerHeight || 720;
    const firstPile = refs.tableaus[0];
    const pileRect = firstPile ? firstPile.getBoundingClientRect() : { top: 180, width: 72 };
    const cardH = Math.round((pileRect.width || 72) * 1.4);
    const availableH = Math.max(cardH + 40, viewportH - Math.max(0, pileRect.top) - 48);

    for (let t = 0; t < refs.tableaus.length; t += 1) {
      const pileEl = refs.tableaus[t];
      const pile = state.tableau[t];
      if (pile.length === 0) {
        pileEl.style.height = String(cardH) + 'px';
        continue;
      }
      const offsets = computePileOffsets(pile, cardH, availableH);
      const cards = pileEl.querySelectorAll('.card');
      for (let i = 0; i < cards.length && i < offsets.length; i += 1) {
        cards[i].style.transform = 'translate3d(0, ' + offsets[i] + 'px, 0)';
      }
      pileEl.style.height = String(offsets[offsets.length - 1] + cardH) + 'px';
    }
  }

  function updateHud(refs, state) {
    if (refs.moves) {
      refs.moves.textContent = String(state.moves);
    }
    if (refs.timer) {
      refs.timer.textContent = formatTime(state.elapsedSec);
    }
    if (refs.btnDraw1) {
      refs.btnDraw1.setAttribute('aria-pressed', state.drawCount === 1 ? 'true' : 'false');
    }
    if (refs.btnDraw3) {
      refs.btnDraw3.setAttribute('aria-pressed', state.drawCount === 3 ? 'true' : 'false');
    }
    if (refs.btnUndo) {
      refs.btnUndo.disabled = !state.history || state.history.length === 0;
    }
    if (refs.btnAutoComplete) {
      refs.btnAutoComplete.hidden = !Game.canAutoComplete(state);
    }
  }

  function renderBoard(refs, state) {
    renderStock(refs.stock, state.stock, state.waste);
    renderWaste(refs.waste, state.waste, state.drawCount);
    renderFoundations(refs.foundations, state.foundations);
    renderTableaus(refs.tableaus, state.tableau);
    updateHud(refs, state);
  }

  function announce(refs, message) {
    if (!refs.srStatus) return;
    refs.srStatus.textContent = '';
    setTimeout(function () {
      refs.srStatus.textContent = message;
    }, 10);
  }

  function showWinModal(refs, state, winResult) {
    if (!refs.winModal) return;
    if (refs.winMoves) refs.winMoves.textContent = String(state.moves);
    if (refs.winTime) refs.winTime.textContent = formatTime(state.elapsedSec);
    if (refs.winMode) refs.winMode.textContent = 'Draw ' + state.drawCount;
    if (refs.winBest) {
      const notes = [];
      if (winResult && winResult.isNewBestMoves) notes.push('New best moves');
      if (winResult && winResult.isNewBestTime) notes.push('New best time');
      if (notes.length > 0) {
        refs.winBest.textContent = notes.join(' \u00B7 ');
        refs.winBest.hidden = false;
      } else if (winResult && winResult.entry && winResult.entry.bestMoves !== null) {
        refs.winBest.textContent =
          'Best: ' + winResult.entry.bestMoves + ' moves \u00B7 ' + formatTime(winResult.entry.bestTime);
        refs.winBest.hidden = false;
      } else {
        refs.winBest.hidden = true;
      }
    }
    refs.winModal.hidden = false;
  }

  function hideWinModal(refs) {
    if (refs.winModal) refs.winModal.hidden = true;
  }

  function openSettingsModal(refs) {
    if (!refs.settingsModal) return;
    refs.settingsModal.hidden = false;
    if (refs.btnSettings) refs.btnSettings.setAttribute('aria-expanded', 'true');
  }

  function closeSettingsModal(refs) {
    if (!refs.settingsModal) return;
    refs.settingsModal.hidden = true;
    if (refs.btnSettings) refs.btnSettings.setAttribute('aria-expanded', 'false');
  }

  function clearDrawAnimations(refs) {
    if (drawAnimTimerId) {
      clearTimeout(drawAnimTimerId);
      drawAnimTimerId = 0;
    }
    if (refs && refs.animLayer) {
      refs.animLayer.textContent = '';
    }
    const pending = document.querySelectorAll('.card.is-draw-pending');
    for (let i = 0; i < pending.length; i += 1) {
      pending[i].classList.remove('is-draw-pending');
    }
  }

  function captureWasteSnapshot(refs) {
    if (!refs || !refs.waste) return [];
    const cards = refs.waste.querySelectorAll('.card');
    const snapshots = [];
    for (let i = 0; i < cards.length; i += 1) {
      const cardEl = cards[i];
      const rect = cardEl.getBoundingClientRect();
      const clone = cardEl.cloneNode(true);
      clone.removeAttribute('tabindex');
      clone.removeAttribute('role');
      clone.removeAttribute('data-card-id');
      clone.removeAttribute('data-zone');
      clone.removeAttribute('data-pile-index');
      clone.removeAttribute('data-card-index');
      clone.removeAttribute('data-fan');
      clone.classList.remove('card-interactive', 'shake', 'is-draw-pending');
      clone.classList.add('draw-underlay-card');
      clone.style.transform = 'none';
      clone.style.left = rect.left + 'px';
      clone.style.top = rect.top + 'px';
      clone.style.width = rect.width + 'px';
      clone.style.height = rect.height + 'px';
      snapshots.push(clone);
    }
    return snapshots;
  }

  function animateDrawCards(refs, drawnCardIds, previousWasteSnapshots) {
    clearDrawAnimations(refs);
    if (!refs || !refs.animLayer || !refs.stock || !refs.waste) return;
    if (!Array.isArray(drawnCardIds) || drawnCardIds.length === 0) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const stockRect = refs.stock.getBoundingClientRect();
    const hasUnderlay = Array.isArray(previousWasteSnapshots) && previousWasteSnapshots.length > 0;
    const pendingEls = [];
    let lastFlight = null;
    let maxDelay = 0;

    if (hasUnderlay) {
      for (let u = 0; u < previousWasteSnapshots.length; u += 1) {
        refs.animLayer.appendChild(previousWasteSnapshots[u]);
      }
      const wasteCards = refs.waste.querySelectorAll('.card');
      for (let w = 0; w < wasteCards.length; w += 1) {
        wasteCards[w].classList.add('is-draw-pending');
        pendingEls.push(wasteCards[w]);
      }
    }

    let flightCount = 0;
    for (let i = 0; i < drawnCardIds.length; i += 1) {
      const cardId = drawnCardIds[i];
      const targetEl = refs.waste.querySelector('.card[data-card-id="' + cardId + '"]');
      if (!targetEl) continue;

      const targetRect = targetEl.getBoundingClientRect();
      const delay = flightCount * DRAW_ANIM_STAGGER_MS;
      maxDelay = delay;
      flightCount += 1;

      const flight = document.createElement('div');
      flight.className = 'draw-flight';
      flight.style.width = targetRect.width + 'px';
      flight.style.height = targetRect.height + 'px';
      flight.style.zIndex = String(flightCount);
      flight.style.setProperty('--from-x', stockRect.left + 'px');
      flight.style.setProperty('--from-y', stockRect.top + 'px');
      flight.style.setProperty('--to-x', targetRect.left + 'px');
      flight.style.setProperty('--to-y', targetRect.top + 'px');
      flight.style.setProperty('--draw-duration', DRAW_ANIM_DURATION_MS + 'ms');
      flight.style.setProperty('--draw-delay', delay + 'ms');

      const flipper = document.createElement('div');
      flipper.className = 'draw-flipper';

      const back = document.createElement('div');
      back.className = 'card card-back draw-face-back';

      const front = targetEl.cloneNode(true);
      front.removeAttribute('tabindex');
      front.removeAttribute('role');
      front.removeAttribute('data-card-id');
      front.removeAttribute('data-zone');
      front.removeAttribute('data-pile-index');
      front.removeAttribute('data-card-index');
      front.removeAttribute('data-fan');
      front.classList.remove('card-interactive', 'shake', 'is-draw-pending');
      front.classList.add('draw-face-front');

      flipper.appendChild(back);
      flipper.appendChild(front);
      flight.appendChild(flipper);
      refs.animLayer.appendChild(flight);

      if (!hasUnderlay) {
        targetEl.classList.add('is-draw-pending');
        pendingEls.push(targetEl);
      }
      lastFlight = flight;
    }

    if (flightCount === 0) {
      clearDrawAnimations(refs);
      return;
    }

    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      clearDrawAnimations(refs);
    }

    if (lastFlight) {
      lastFlight.addEventListener('animationend', function (event) {
        if (event.target === lastFlight) finish();
      });
    }
    drawAnimTimerId = setTimeout(finish, maxDelay + DRAW_ANIM_DURATION_MS + 40);
  }

  return {
    getRefs: getRefs,
    formatTime: formatTime,
    renderBoard: renderBoard,
    updateTableauLayout: updateTableauLayout,
    updateHud: updateHud,
    captureWasteSnapshot: captureWasteSnapshot,
    animateDrawCards: animateDrawCards,
    clearDrawAnimations: clearDrawAnimations,
    announce: announce,
    showWinModal: showWinModal,
    hideWinModal: hideWinModal,
    openSettingsModal: openSettingsModal,
    closeSettingsModal: closeSettingsModal
  };
});
