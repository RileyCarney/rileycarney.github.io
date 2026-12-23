(function () {
  'use strict';

  const Solitaire = window.Solitaire;
  if (!Solitaire) return;

  const Game = Solitaire.Game;
  const Storage = Solitaire.Storage;
  const Render = Solitaire.Render;
  const Input = Solitaire.Input;

  const AUTO_COMPLETE_INTERVAL_MS = 85;

  let state = null;
  let refs = null;
  let timerId = 0;
  let autoCompleteId = 0;
  let resizeTimer = 0;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  function startTimerIfNeeded() {
    if (timerId) return;
    if (!state || state.moves === 0 || Game.isWon(state) || document.hidden) return;
    timerId = setInterval(function () {
      if (!state || Game.isWon(state) || document.hidden) {
        stopTimer();
        return;
      }
      state.elapsedSec += 1;
      Render.updateHud(refs, state);
      if (state.elapsedSec % 5 === 0) {
        Storage.saveGame(state);
      }
    }, 1000);
  }

  function stopAutoComplete() {
    if (autoCompleteId) {
      clearInterval(autoCompleteId);
      autoCompleteId = 0;
    }
  }

  function commitState(nextState, announcement) {
    if (!nextState) return false;
    Render.clearDrawAnimations(refs);
    state = nextState;
    Render.renderBoard(refs, state);
    Storage.saveGame(state);

    if (announcement) {
      Render.announce(refs, announcement);
    }

    if (Game.isWon(state)) {
      stopAutoComplete();
      stopTimer();
      const winResult = Storage.recordWin(state.drawCount, state.moves, state.elapsedSec);
      Render.showWinModal(refs, state, winResult);
      Render.announce(refs, 'You won in ' + state.moves + ' moves.');
    } else {
      startTimerIfNeeded();
    }
    return true;
  }

  function handleDraw() {
    if (autoCompleteId || Game.isWon(state)) return;
    const wasEmpty = state.stock.length === 0;
    const drawLimit = state.drawCount === 3 ? 3 : 1;
    const drawnCount = wasEmpty ? 0 : Math.min(drawLimit, state.stock.length);
    const next = Game.draw(state);
    if (!next) return;
    const previousWaste = drawnCount > 0 ? Render.captureWasteSnapshot(refs) : [];
    const drawnIds = drawnCount > 0
      ? next.waste.slice(-drawnCount).map(function (c) { return c.id; })
      : [];
    commitState(next, wasEmpty ? 'Waste pile recycled to stock.' : 'Drew cards from stock.');
    if (drawnIds.length > 0) {
      Render.animateDrawCards(refs, drawnIds, previousWaste);
    }
  }

  function handleMove(source, target) {
    if (autoCompleteId || Game.isWon(state)) return false;
    const next = Game.moveCards(state, source, target);
    if (!next) return false;
    return commitState(next, 'Card moved.');
  }

  function handleAutoMove(source) {
    if (autoCompleteId || Game.isWon(state)) return false;
    const target = Game.findAutoMove(state, source);
    if (!target) return false;
    const next = Game.moveCards(state, source, target);
    if (!next) return false;
    return commitState(next, 'Card auto-moved.');
  }

  function handleUndo() {
    if (autoCompleteId) {
      stopAutoComplete();
    }
    if (!state || Game.isWon(state)) return;
    const next = Game.undo(state);
    if (!next) return;
    commitState(next, 'Move undone.');
  }

  function startNewGame(drawCount) {
    stopAutoComplete();
    stopTimer();
    Render.clearDrawAnimations(refs);
    Render.hideWinModal(refs);
    const mode = drawCount === 3 || drawCount === 1 ? drawCount : state.drawCount;
    state = Game.createGame(mode);
    Storage.saveGame(state);
    Render.renderBoard(refs, state);
    Render.announce(refs, 'Started new Draw ' + mode + ' game.');
  }

  function handleNewGameClick() {
    if (state && state.moves > 0 && !Game.isWon(state)) {
      if (!window.confirm('Start a new game? Current progress will be replaced.')) {
        return;
      }
    }
    startNewGame(state ? state.drawCount : 1);
  }

  function isSettingsOpen() {
    return Boolean(refs && refs.settingsModal && !refs.settingsModal.hidden);
  }

  function openSettings() {
    Render.openSettingsModal(refs);
    if (refs.btnSettingsClose) {
      refs.btnSettingsClose.focus();
    }
  }

  function closeSettings() {
    if (!isSettingsOpen()) return;
    Render.closeSettingsModal(refs);
    if (refs.btnSettings) {
      refs.btnSettings.focus();
    }
  }

  function handleSelectDrawMode(nextMode) {
    if (!state || nextMode === state.drawCount) return;
    if (state.moves === 0) {
      state = Game.setDrawCount(state, nextMode);
      Storage.saveGame(state);
      Render.renderBoard(refs, state);
      Render.announce(refs, 'Switched to Draw ' + nextMode + ' mode.');
      return;
    }
    if (Game.isWon(state)) {
      closeSettings();
      startNewGame(nextMode);
      return;
    }
    if (window.confirm('Switch to Draw ' + nextMode + ' and start a new game?')) {
      closeSettings();
      startNewGame(nextMode);
    }
  }

  function handleAutoComplete() {
    if (autoCompleteId || !Game.canAutoComplete(state)) return;
    if (refs.btnAutoComplete) refs.btnAutoComplete.hidden = true;
    autoCompleteId = setInterval(function () {
      const next = Game.stepAutoComplete(state);
      if (!next) {
        stopAutoComplete();
        Render.updateHud(refs, state);
        return;
      }
      commitState(next);
      if (Game.isWon(state)) {
        stopAutoComplete();
      }
    }, AUTO_COMPLETE_INTERVAL_MS);
  }

  function boot() {
    refs = Render.getRefs();
    const saved = Storage.loadGame();
    state = saved || Game.createGame(1);

    Render.renderBoard(refs, state);
    if (Game.isWon(state)) {
      Render.showWinModal(refs, state, { entry: Storage.loadStats()[state.drawCount === 3 ? 'draw3' : 'draw1'] });
    } else if (state.moves > 0) {
      startTimerIfNeeded();
    }

    const boardEl = document.getElementById('board');
    const dragLayerEl = document.getElementById('drag-layer');
    Input.attach({
      boardEl: boardEl,
      dragLayerEl: dragLayerEl,
      getState: function () {
        return state;
      },
      onDraw: handleDraw,
      onMove: handleMove,
      onAutoMove: handleAutoMove,
      onUndo: handleUndo,
      onNewGame: handleNewGameClick,
      isLocked: function () {
        return Boolean(autoCompleteId) || Game.isWon(state) || isSettingsOpen();
      },
      isModalOpen: function () {
        return isSettingsOpen();
      },
      onEscape: closeSettings
    });

    if (refs.btnSettings) {
      refs.btnSettings.addEventListener('click', openSettings);
    }
    if (refs.btnSettingsClose) {
      refs.btnSettingsClose.addEventListener('click', closeSettings);
    }
    if (refs.settingsModal) {
      refs.settingsModal.addEventListener('click', function (event) {
        if (event.target === refs.settingsModal) {
          closeSettings();
        }
      });
    }
    if (refs.btnDraw1) {
      refs.btnDraw1.addEventListener('click', function () {
        handleSelectDrawMode(1);
      });
    }
    if (refs.btnDraw3) {
      refs.btnDraw3.addEventListener('click', function () {
        handleSelectDrawMode(3);
      });
    }
    if (refs.btnUndo) {
      refs.btnUndo.addEventListener('click', handleUndo);
    }
    const btnNew = document.getElementById('btn-new-game');
    if (btnNew) {
      btnNew.addEventListener('click', handleNewGameClick);
    }
    if (refs.btnAutoComplete) {
      refs.btnAutoComplete.addEventListener('click', handleAutoComplete);
    }
    const btnPlayAgain = document.getElementById('btn-play-again');
    if (btnPlayAgain) {
      btnPlayAgain.addEventListener('click', function () {
        startNewGame(state ? state.drawCount : 1);
      });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopTimer();
        Storage.saveGame(state);
      } else {
        startTimerIfNeeded();
      }
    });

    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        resizeTimer = 0;
        Render.updateTableauLayout(refs, state);
      }, 60);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
