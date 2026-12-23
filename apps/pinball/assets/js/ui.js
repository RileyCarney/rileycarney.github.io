import { GAME_STATES } from './config.js';
import { TABLES } from './tables/index.js';

export class PinballUI {
  constructor(renderer, game) {
    this.renderer = renderer;
    this.game = game;

    this.el = {
      barTableName: document.getElementById('bar-table-name'),
      panelTitleArt: document.getElementById('panel-title-art'),
      panelTableTitle: document.getElementById('panel-table-title'),
      hudBall: document.getElementById('hud-ball'),
      hudScore: document.getElementById('hud-score'),
      hudHigh: document.getElementById('hud-high'),
      hudMult: document.getElementById('hud-mult'),
      hudSave: document.getElementById('hud-save'),
      hudPlungerFill: document.getElementById('hud-plunger-fill'),
      hudDifficulty: document.getElementById('hud-difficulty'),
      hudSpecial: document.getElementById('hud-special'),
      hudTicker: document.getElementById('hud-ticker'),
      btnMute: document.getElementById('btn-mute'),
      btnPause: document.getElementById('btn-pause'),
      btnNewGame: document.getElementById('btn-new-game'),
      attractOverlay: document.getElementById('attract-overlay'),
      tableSelector: document.getElementById('table-selector'),
      btnStart: document.getElementById('btn-start'),
      pauseOverlay: document.getElementById('pause-overlay'),
      btnResume: document.getElementById('btn-resume'),
      btnPauseTitle: document.getElementById('btn-pause-title'),
      gameoverOverlay: document.getElementById('gameover-overlay'),
      gameoverTableLabel: document.getElementById('gameover-table-label'),
      gameoverScore: document.getElementById('gameover-score'),
      gameoverHigh: document.getElementById('gameover-high'),
      gameoverRecord: document.getElementById('gameover-record'),
      btnPlayAgain: document.getElementById('btn-play-again'),
      btnChooseTable: document.getElementById('btn-choose-table'),
      srStatus: document.getElementById('sr-status')
    };

    this.tableCards = new Map();
    this._lastTickerKey = '';
    this._lastTableId = '';
    this._buildTableSelector();
  }

  _buildTableSelector() {
    const container = this.el.tableSelector;
    container.textContent = '';

    TABLES.forEach((table, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'table-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(table.id === this.game.table.id));
      btn.dataset.tableId = table.id;

      const thumb = document.createElement('canvas');
      thumb.className = 'table-thumb';
      thumb.width = 92;
      thumb.height = 160;
      this.renderer.renderThumbnail(thumb, table);

      const keyHint = document.createElement('span');
      keyHint.className = 'table-card-key';
      keyHint.textContent = `[${idx + 1}]`;

      const name = document.createElement('span');
      name.className = 'table-card-name';
      name.textContent = table.shortName;

      const meta = document.createElement('span');
      meta.className = 'table-card-meta';
      meta.textContent = table.difficulty;

      const high = document.createElement('span');
      high.className = 'table-card-high';
      high.textContent = `HI ${this.game.getHighScore(table.id).toLocaleString()}`;

      btn.append(thumb, keyHint, name, meta, high);
      container.appendChild(btn);
      this.tableCards.set(table.id, { btn, high });
    });
  }

  syncMute(muted) {
    this.el.btnMute.textContent = muted ? 'SFX Off' : 'SFX On';
    this.el.btnMute.setAttribute('aria-pressed', String(muted));
  }

  announce(text) {
    this.el.srStatus.textContent = '';
    requestAnimationFrame(() => {
      this.el.srStatus.textContent = text;
    });
  }

  sync() {
    const g = this.game;
    const t = g.table;

    // Update table-specific header/art when table changes
    if (this._lastTableId !== t.id) {
      this._lastTableId = t.id;
      this.el.barTableName.textContent = t.name;
      this.el.panelTableTitle.textContent = t.name;
      this.el.panelTableTitle.style.color = t.theme.panelTitle;
      this.el.hudDifficulty.textContent = t.difficulty;
      this.renderer.renderPanelArt(this.el.panelTitleArt, t);
    }

    // Update selected state and high scores on title cards
    for (const [id, ref] of this.tableCards.entries()) {
      ref.btn.setAttribute('aria-checked', String(id === t.id));
      ref.high.textContent = `HI ${g.getHighScore(id).toLocaleString()}`;
    }

    // Score and stats
    const paddedScore = String(g.score).padStart(6, '0');
    this.el.hudScore.textContent = paddedScore;
    this.el.hudBall.textContent = String(g.ballNumber);
    this.el.hudHigh.textContent = g.getHighScore().toLocaleString();
    this.el.hudMult.textContent = `${g.multiplier}x`;

    if (g.ballSaveTimer > 0) {
      this.el.hudSave.textContent = `${Math.ceil(g.ballSaveTimer)}s`;
      this.el.hudSave.className = 'meta-value meta-on';
    } else {
      this.el.hudSave.textContent = 'OFF';
      this.el.hudSave.className = 'meta-value meta-off';
    }

    this.el.hudPlungerFill.style.width = `${Math.round(g.plungerCharge * 100)}%`;
    this.el.hudSpecial.textContent = g.tableState.specialText || t.name.toUpperCase();

    // Ticker lines
    const tickerKey = `${g.tickerAlert ? '!' : ''}${g.ticker.join('|')}`;
    if (tickerKey !== this._lastTickerKey) {
      this._lastTickerKey = tickerKey;
      const lines = this.el.hudTicker.children;
      for (let i = 0; i < 3; i += 1) {
        if (lines[i]) {
          lines[i].textContent = g.ticker[i] || '';
          lines[i].classList.toggle('is-alert', !!g.tickerAlert);
        }
      }
    }

    // Overlays
    const isAttract = g.mode === GAME_STATES.ATTRACT;
    const isGameOver = g.mode === GAME_STATES.GAME_OVER;
    this.el.attractOverlay.hidden = !isAttract;
    this.el.pauseOverlay.hidden = !g.paused;
    this.el.gameoverOverlay.hidden = !isGameOver;

    this.el.btnPause.disabled = isAttract || isGameOver;
    this.el.btnPause.textContent = g.paused ? 'Resume' : 'Pause';

    if (isGameOver) {
      this.el.gameoverTableLabel.textContent = t.name;
      this.el.gameoverScore.textContent = g.score.toLocaleString();
      this.el.gameoverHigh.textContent = g.getHighScore().toLocaleString();
      this.el.gameoverRecord.hidden = !g.isNewHigh;
    }
  }
}
