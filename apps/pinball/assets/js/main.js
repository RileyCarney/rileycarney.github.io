import { FIXED_DT, GAME_STATES } from './config.js';
import { PinballAudio } from './audio.js';
import { PinballGame } from './game.js';
import { PinballRenderer } from './render.js';
import { attachInput } from './input.js';
import { PinballUI } from './ui.js';
import { TABLES } from './tables/index.js';

const canvas = document.getElementById('pinball-canvas');
const renderer = new PinballRenderer(canvas);
const audio = new PinballAudio();

if (new URLSearchParams(window.location.search).get('debug') === '1') {
  renderer.debug = true;
}

let ui = null;
const game = new PinballGame({
  onSound: (name) => audio.play(name),
  onAnnounce: (msg) => ui?.announce(msg)
});
audio.setPalette(game.table.audioPalette);

ui = new PinballUI(renderer, game);
ui.syncMute(audio.muted);
ui.sync();

function selectTable(id) {
  if (game.selectTable(id)) {
    audio.setPalette(game.table.audioPalette);
    audio.play('rollover');
    ui.sync();
  }
}

function startGame() {
  audio.unlock();
  audio.setPalette(game.table.audioPalette);
  game.startGame();
  canvas.focus({ preventScroll: true });
  ui.sync();
}

function returnToTitle() {
  inputCtrl.reset();
  game.returnToTitle();
  audio.setPalette(game.table.audioPalette);
  ui.sync();
}

const inputCtrl = attachInput({
  canvas,
  touchLeft: document.getElementById('touch-left'),
  touchRight: document.getElementById('touch-right'),
  touchPlunger: document.getElementById('touch-plunger'),
  onUnlockAudio: () => audio.unlock(),
  onSelectTableIndex: (idx) => {
    if (game.mode === GAME_STATES.ATTRACT && TABLES[idx]) {
      selectTable(TABLES[idx].id);
    }
  },
  onStart: () => {
    if (game.mode === GAME_STATES.ATTRACT || game.mode === GAME_STATES.GAME_OVER) {
      startGame();
      return true;
    }
    return false;
  },
  onPauseToggle: () => {
    game.togglePause();
    ui.sync();
  },
  onNewGame: () => {
    returnToTitle();
  },
  onMuteToggle: () => {
    audio.unlock();
    const muted = audio.toggleMute();
    ui.syncMute(muted);
  },
  onDebugToggle: () => {
    renderer.debug = !renderer.debug;
  },
  onNudge: (dx, dy) => game.nudge(dx, dy)
});

// Wire title-screen table cards
for (const [id, ref] of ui.tableCards.entries()) {
  ref.btn.addEventListener('click', () => {
    audio.unlock();
    selectTable(id);
  });
}

// Wire buttons
ui.el.btnStart.addEventListener('click', startGame);
ui.el.btnPlayAgain.addEventListener('click', startGame);
ui.el.btnChooseTable.addEventListener('click', returnToTitle);
ui.el.btnNewGame.addEventListener('click', () => {
  audio.unlock();
  returnToTitle();
});
ui.el.btnPause.addEventListener('click', () => {
  audio.unlock();
  game.togglePause();
  ui.sync();
});
ui.el.btnResume.addEventListener('click', () => {
  audio.unlock();
  game.setPaused(false);
  ui.sync();
});
ui.el.btnPauseTitle.addEventListener('click', () => {
  audio.unlock();
  returnToTitle();
});
ui.el.btnMute.addEventListener('click', () => {
  audio.unlock();
  ui.syncMute(audio.toggleMute());
});

// Auto-pause on tab blur / visibility change
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (game.mode === GAME_STATES.PLAYING || game.mode === GAME_STATES.READY)) {
    game.setPaused(true);
    inputCtrl.reset();
    ui.sync();
  }
});

// Fixed-timestep 120 Hz simulation loop
let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!game.paused && game.mode !== GAME_STATES.ATTRACT && game.mode !== GAME_STATES.GAME_OVER) {
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      game.step(FIXED_DT, inputCtrl.input);
      accumulator -= FIXED_DT;
    }
  } else {
    accumulator = 0;
  }

  renderer.render(game);
  ui.sync();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
