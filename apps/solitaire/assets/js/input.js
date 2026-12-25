(function (root, factory) {
  'use strict';
  const gameApi = root && root.Solitaire ? root.Solitaire.Game : null;
  const api = factory(gameApi);
  if (root) {
    root.Solitaire = root.Solitaire || {};
    root.Solitaire.Input = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Game) {
  'use strict';

  const DRAG_THRESHOLD_PX = 6;

  function parseSource(cardEl) {
    if (!cardEl || !cardEl.dataset) return null;
    const zone = cardEl.dataset.zone;
    if (zone !== 'waste' && zone !== 'tableau' && zone !== 'foundation') return null;
    const pileIndex = Number(cardEl.dataset.pileIndex);
    const cardIndex = Number(cardEl.dataset.cardIndex);
    if (!Number.isInteger(pileIndex) || !Number.isInteger(cardIndex)) return null;
    return { zone: zone, pileIndex: pileIndex, cardIndex: cardIndex };
  }

  function getIntersectionArea(a, b) {
    const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return xOverlap * yOverlap;
  }

  function getDropRect(pileEl) {
    const rect = pileEl.getBoundingClientRect();
    if (pileEl.dataset.zone === 'tableau') {
      const topCard = pileEl.querySelector('.card:last-child');
      if (topCard) {
        const cardRect = topCard.getBoundingClientRect();
        return {
          left: Math.min(rect.left, cardRect.left),
          top: rect.top,
          right: Math.max(rect.right, cardRect.right),
          bottom: Math.max(rect.bottom, cardRect.bottom)
        };
      }
    }
    return rect;
  }

  function triggerShake(cardEl) {
    if (!cardEl) return;
    cardEl.classList.remove('shake');
    // Force reflow so rapid taps restart the animation.
    void cardEl.offsetWidth;
    cardEl.classList.add('shake');
    setTimeout(function () {
      cardEl.classList.remove('shake');
    }, 240);
  }

  function attach(options) {
    const boardEl = options.boardEl;
    const dragLayerEl = options.dragLayerEl;
    const getState = options.getState;
    const onDraw = options.onDraw;
    const onMove = options.onMove;
    const onAutoMove = options.onAutoMove;
    const onUndo = options.onUndo;
    const onNewGame = options.onNewGame;
    const isLocked = options.isLocked;
    const isModalOpen = options.isModalOpen;
    const onEscape = options.onEscape;

    let active = null;
    let rafId = 0;

    function clearDropHighlights() {
      const highlighted = boardEl.querySelectorAll('.drop-valid');
      for (let i = 0; i < highlighted.length; i += 1) {
        highlighted[i].classList.remove('drop-valid');
      }
    }

    function cleanupDragImmediate() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearDropHighlights();
      if (active && active.sourceEls) {
        for (let i = 0; i < active.sourceEls.length; i += 1) {
          active.sourceEls[i].classList.remove('is-dragging-source');
        }
      }
      if (dragLayerEl) dragLayerEl.textContent = '';
      active = null;
    }

    function findBestTarget(leadRect, pointerX, pointerY, validTargets) {
      let bestTarget = null;
      let bestEl = null;
      let bestArea = 0;

      for (let i = 0; i < validTargets.length; i += 1) {
        const target = validTargets[i];
        const selector =
          '.pile[data-zone="' + target.zone + '"][data-pile-index="' + target.pileIndex + '"]';
        const el = boardEl.querySelector(selector);
        if (!el) continue;
        const rect = getDropRect(el);
        const area = getIntersectionArea(leadRect, rect);
        if (area > bestArea) {
          bestArea = area;
          bestTarget = target;
          bestEl = el;
        }
      }

      if (bestTarget && bestArea > 0) {
        return { target: bestTarget, el: bestEl };
      }

      // Pointer fallback for quick flicks over small mobile targets.
      for (let i = 0; i < validTargets.length; i += 1) {
        const target = validTargets[i];
        const selector =
          '.pile[data-zone="' + target.zone + '"][data-pile-index="' + target.pileIndex + '"]';
        const el = boardEl.querySelector(selector);
        if (!el) continue;
        const rect = getDropRect(el);
        if (
          pointerX >= rect.left &&
          pointerX <= rect.right &&
          pointerY >= rect.top &&
          pointerY <= rect.bottom
        ) {
          return { target: target, el: el };
        }
      }

      return null;
    }

    function startDrag() {
      if (!active || active.dragging) return;
      const state = getState();
      const source = active.source;
      const validTargets = Game.getValidTargets(state, source);

      const sourceEls = [];
      if (source.zone === 'tableau') {
        const pileEl = boardEl.querySelector(
          '.tableau-pile[data-pile-index="' + source.pileIndex + '"]'
        );
        if (pileEl) {
          const allCards = pileEl.querySelectorAll('.card');
          for (let i = source.cardIndex; i < allCards.length; i += 1) {
            sourceEls.push(allCards[i]);
          }
        }
      } else {
        sourceEls.push(active.cardEl);
      }

      const originRect = active.originRect;
      const stack = document.createElement('div');
      stack.className = 'drag-stack';
      stack.style.transform = 'translate3d(' + originRect.left + 'px, ' + originRect.top + 'px, 0)';

      for (let i = 0; i < sourceEls.length; i += 1) {
        const el = sourceEls[i];
        const r = el.getBoundingClientRect();
        const clone = el.cloneNode(true);
        clone.removeAttribute('tabindex');
        clone.removeAttribute('role');
        clone.classList.remove('card-interactive', 'shake', 'is-draw-pending');
        el.classList.remove('is-draw-pending');
        clone.style.transform = 'translate3d(0, ' + (r.top - originRect.top) + 'px, 0)';
        stack.appendChild(clone);
        el.classList.add('is-dragging-source');
      }

      dragLayerEl.textContent = '';
      dragLayerEl.appendChild(stack);

      active.dragging = true;
      active.sourceEls = sourceEls;
      active.stackEl = stack;
      active.validTargets = validTargets;
      active.currentTarget = null;
      active.currentTargetEl = null;
    }

    function updateDragFrame() {
      rafId = 0;
      if (!active || !active.dragging || !active.stackEl) return;

      const x = active.pointerX - active.offsetX;
      const y = active.pointerY - active.offsetY;
      active.stackEl.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0)';

      const leadRect = {
        left: x,
        top: y,
        right: x + active.originRect.width,
        bottom: y + active.originRect.height
      };

      const best = findBestTarget(leadRect, active.pointerX, active.pointerY, active.validTargets);
      const nextEl = best ? best.el : null;
      if (nextEl !== active.currentTargetEl) {
        clearDropHighlights();
        if (nextEl) nextEl.classList.add('drop-valid');
        active.currentTargetEl = nextEl;
        active.currentTarget = best ? best.target : null;
      }
    }

    function animateReturnAndClear() {
      if (!active || !active.stackEl) {
        cleanupDragImmediate();
        return;
      }
      const stackEl = active.stackEl;
      const sourceEls = active.sourceEls;
      const originRect = active.originRect;
      active = null;
      clearDropHighlights();

      stackEl.classList.add('is-returning');
      stackEl.style.transform =
        'translate3d(' + originRect.left + 'px, ' + originRect.top + 'px, 0)';

      let finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        for (let i = 0; i < sourceEls.length; i += 1) {
          sourceEls[i].classList.remove('is-dragging-source');
        }
        if (stackEl.parentNode === dragLayerEl) {
          dragLayerEl.removeChild(stackEl);
        }
      }

      stackEl.addEventListener('transitionend', finish, { once: true });
      setTimeout(finish, 180);
    }

    function onPointerDown(event) {
      if (isLocked && isLocked()) return;
      if (event.button !== undefined && event.button !== 0) return;

      const stockEl = event.target.closest('.stock-pile');
      if (stockEl) {
        event.preventDefault();
        onDraw();
        return;
      }

      const cardEl = event.target.closest('.card-interactive');
      if (!cardEl) return;

      const source = parseSource(cardEl);
      if (!source) return;

      const rect = cardEl.getBoundingClientRect();
      event.preventDefault();

      cleanupDragImmediate();

      active = {
        pointerId: event.pointerId,
        cardEl: cardEl,
        source: source,
        originRect: rect,
        startX: event.clientX,
        startY: event.clientY,
        pointerX: event.clientX,
        pointerY: event.clientY,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top,
        dragging: false,
        sourceEls: null,
        stackEl: null,
        validTargets: [],
        currentTarget: null,
        currentTargetEl: null
      };

      if (cardEl.setPointerCapture) {
        try {
          cardEl.setPointerCapture(event.pointerId);
        } catch (_err) {
          // Ignore capture errors on synthetic events.
        }
      }
    }

    function onPointerMove(event) {
      if (!active || event.pointerId !== active.pointerId) return;
      active.pointerX = event.clientX;
      active.pointerY = event.clientY;

      if (!active.dragging) {
        const dx = event.clientX - active.startX;
        const dy = event.clientY - active.startY;
        if (Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          startDrag();
        }
      }

      if (active.dragging && !rafId) {
        rafId = requestAnimationFrame(updateDragFrame);
      }
    }

    function onPointerUp(event) {
      if (!active || event.pointerId !== active.pointerId) return;

      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }

      if (!active.dragging) {
        const tappedCard = active.cardEl;
        const tappedSource = active.source;
        cleanupDragImmediate();
        const moved = onAutoMove(tappedSource);
        if (!moved) {
          triggerShake(tappedCard);
        }
        return;
      }

      // Compute final drop target at release point in case pointer jumped since last rAF.
      const x = active.pointerX - active.offsetX;
      const y = active.pointerY - active.offsetY;
      const leadRect = {
        left: x,
        top: y,
        right: x + active.originRect.width,
        bottom: y + active.originRect.height
      };
      const best = findBestTarget(leadRect, active.pointerX, active.pointerY, active.validTargets);
      const source = active.source;

      if (best && best.target) {
        const target = best.target;
        cleanupDragImmediate();
        onMove(source, target);
      } else {
        animateReturnAndClear();
      }
    }

    function onPointerCancel(event) {
      if (!active || event.pointerId !== active.pointerId) return;
      cleanupDragImmediate();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        if (onEscape) onEscape();
        return;
      }

      if (isModalOpen && isModalOpen()) return;

      const target = event.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((event.key === 'Enter' || event.key === ' ') && target) {
        if (target.classList && target.classList.contains('stock-pile')) {
          if (isLocked && isLocked()) return;
          event.preventDefault();
          onDraw();
          return;
        }
        if (target.classList && target.classList.contains('card-interactive')) {
          if (isLocked && isLocked()) return;
          const source = parseSource(target);
          if (source) {
            event.preventDefault();
            const moved = onAutoMove(source);
            if (!moved) triggerShake(target);
          }
          return;
        }
      }

      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault();
        onUndo();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (key === 'u') {
        event.preventDefault();
        onUndo();
      } else if (key === 'd') {
        if (isLocked && isLocked()) return;
        event.preventDefault();
        onDraw();
      } else if (key === 'n') {
        event.preventDefault();
        onNewGame();
      }
    }

    boardEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);

    return {
      cancel: cleanupDragImmediate,
      destroy: function () {
        cleanupDragImmediate();
        boardEl.removeEventListener('pointerdown', onPointerDown);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('keydown', onKeyDown);
      }
    };
  }

  return {
    attach: attach
  };
});
