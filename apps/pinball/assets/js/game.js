import {
  BALLS_PER_GAME,
  GAME_STATES,
  MAX_MULTIPLIER,
  PLUNGER_CHARGE_RATE,
  PLUNGER_MAX_SPEED,
  PLUNGER_MIN_SPEED,
  STORAGE_KEYS,
  TILT_LIMIT,
  TILT_WINDOW_MS
} from './config.js';
import {
  applyNudge,
  createBall,
  createFlipperStates,
  isBallOnPlunger,
  stepPhysics,
  updateFlippers
} from './physics.js';
import { getTableById } from './tables/index.js';

function safeGet(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // ignore quota / privacy errors
  }
}

export class PinballGame {
  constructor({ onSound = () => {}, onAnnounce = () => {} } = {}) {
    this.onSound = onSound;
    this.onAnnounce = onAnnounce;

    const savedTableId = safeGet(STORAGE_KEYS.TABLE, 'cosmic');
    this.table = getTableById(savedTableId);
    this.highScores = this._loadAllHighScores();

    this.mode = GAME_STATES.ATTRACT;
    this.paused = false;
    this.score = 0;
    this.ballNumber = 1;
    this.extraBallAwarded = false;
    this.multiplier = 1;
    this.bonusPoints = 0;
    this.ballSaveTimer = 0;
    this.stateTimer = 0;
    this.isNewHigh = false;

    this.plungerCharge = 0;
    this.plungerCharging = false;

    this.nudgeTimes = [];
    this.tilted = false;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;

    this.nextBallId = 1;
    this.balls = [];
    this.flippers = createFlipperStates(this.table.flippers);
    this.tableState = this.table.initState();

    this.flashes = {}; // entity id -> remaining sec
    this.spinnerAngle = 0;
    this.spinnerVel = 0;
    this.popups = [];
    this.ticker = [
      'Select a table',
      'Cosmic, Saloon, or Manor',
      'Press Space to launch'
    ];
    this.tickerTimer = 0;
    this.tickerAlert = false;
    this.prevInput = { left: false, right: false };
  }

  _loadAllHighScores() {
    const map = {};
    for (const id of ['cosmic', 'saloon', 'manor']) {
      const raw = Number.parseInt(safeGet(STORAGE_KEYS.HIGH_PREFIX + id, '0'), 10);
      map[id] = Number.isFinite(raw) && raw > 0 ? raw : 0;
    }
    return map;
  }

  getHighScore(tableId = this.table.id) {
    return this.highScores[tableId] || 0;
  }

  selectTable(tableId) {
    if (this.mode !== GAME_STATES.ATTRACT) return false;
    this.table = getTableById(tableId);
    safeSet(STORAGE_KEYS.TABLE, this.table.id);
    this.tableState = this.table.initState();
    this.flippers = createFlipperStates(this.table.flippers);
    this.flashes = {};
    this.popups = [];
    this.setTicker([
      this.table.name,
      `Difficulty: ${this.table.difficulty}`,
      'Press Start to play'
    ]);
    return true;
  }

  returnToTitle() {
    this.mode = GAME_STATES.ATTRACT;
    this.paused = false;
    this.balls = [];
    this.plungerCharge = 0;
    this.plungerCharging = false;
    this.tilted = false;
    this.nudgeTimes = [];
    this.popups = [];
    this.flashes = {};
    this.tableState = this.table.initState();
    this.flippers = createFlipperStates(this.table.flippers);
    this.setTicker([
      this.table.name,
      `Difficulty: ${this.table.difficulty}`,
      'Press Start to play'
    ]);
  }

  startGame() {
    this.mode = GAME_STATES.READY;
    this.paused = false;
    this.score = 0;
    this.ballNumber = 1;
    this.extraBallAwarded = false;
    this.multiplier = 1;
    this.bonusPoints = 0;
    this.isNewHigh = false;
    this.tilted = false;
    this.nudgeTimes = [];
    this.plungerCharge = 0;
    this.plungerCharging = false;
    this.flashes = {};
    this.popups = [];
    this.tableState = this.table.initState();
    this.flippers = createFlipperStates(this.table.flippers);
    this.balls = [];
    this._spawnBallInPlunger();
    this.setTicker([
      this.table.name,
      this.tableState.specialText || 'Good luck!',
      'Hold Space to launch'
    ]);
    this.onAnnounce(`Started ${this.table.name}. Ball 1 ready.`);
  }

  togglePause() {
    if (this.mode === GAME_STATES.ATTRACT || this.mode === GAME_STATES.GAME_OVER) return false;
    this.paused = !this.paused;
    return this.paused;
  }

  setPaused(flag) {
    if (this.mode === GAME_STATES.ATTRACT || this.mode === GAME_STATES.GAME_OVER) return;
    this.paused = !!flag;
  }

  _spawnBallInPlunger() {
    const p = this.table.plunger;
    const b = createBall(p.ballX, p.restY - 10, 0, 0, this.nextBallId);
    this.nextBallId += 1;
    b.inPlunger = true;
    this.balls.push(b);
    return b;
  }

  setTicker(lines, duration = 0, alert = false) {
    const padded = [lines[0] || '', lines[1] || '', lines[2] || ''];
    this.ticker = padded;
    this.tickerTimer = duration;
    this.tickerAlert = alert;
  }

  addScore(points) {
    if (points <= 0) return;
    this.score += points;
    if (this.score >= 1000 && !this._achScoreSent) {
      this._achScoreSent = true;
      try {
        if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
          const targetOrigin = (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin;
          window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'pinball', event: 'score', value: this.score }, targetOrigin);
        }
      } catch (_err) { /* ignore */ }
    }
    if (!this.extraBallAwarded && this.score >= this.table.extraBallScore) {
      this.extraBallAwarded = true;
      this.setTicker(['EXTRA BALL!', 'Score threshold reached', `${this.score.toLocaleString()} PTS`], 3.0);
      this.onSound('mission');
      this.onAnnounce('Extra ball awarded!');
      this._pushPopup(182, 340, 'EXTRA BALL!', '#ffdf73');
    }
    if (this.score > this.getHighScore()) {
      this.highScores[this.table.id] = this.score;
      this.isNewHigh = true;
      safeSet(STORAGE_KEYS.HIGH_PREFIX + this.table.id, this.score);
    }
  }

  _pushPopup(x, y, text, color = '#ffdf73') {
    this.popups.push({ x, y, text, color, age: 0, life: 1.05 });
    if (this.popups.length > 14) this.popups.shift();
  }

  nudge(dx, dy) {
    if (this.paused || this.tilted) return;
    if (this.mode !== GAME_STATES.PLAYING) return;
    const now = performance.now();
    this.nudgeTimes = this.nudgeTimes.filter((t) => now - t < TILT_WINDOW_MS);
    this.nudgeTimes.push(now);
    if (this.nudgeTimes.length >= TILT_LIMIT) {
      this.tilted = true;
      this.setTicker(['TILT!', 'Flippers disabled', 'Wait for drain'], 5.0, true);
      this.onSound('tilt');
      this.onAnnounce('Tilt! Flippers disabled until drain.');
      this.shakeTimer = 0.45;
      this.shakeIntensity = 7;
      return;
    }
    applyNudge(this.balls, dx, dy);
    this.shakeTimer = 0.16;
    this.shakeIntensity = 4;
    this.onSound('nudge');
    const left = TILT_LIMIT - this.nudgeTimes.length;
    if (left === 1) {
      this.setTicker(['WARNING!', '1 nudge left to TILT', this.tableState.specialText || ''], 2.0, true);
    }
  }

  releasePlunger() {
    if (this.paused) return;
    if (!this.plungerCharging) return;
    const power = Math.max(0.28, this.plungerCharge);
    this.plungerCharging = false;
    this.plungerCharge = 0;

    let launched = false;
    for (const b of this.balls) {
      if (isBallOnPlunger(b, this.table.plunger)) {
        const speed = PLUNGER_MIN_SPEED + power * (PLUNGER_MAX_SPEED - PLUNGER_MIN_SPEED);
        // Tiny jitter so every launch doesn't follow the exact same pixel
        b.vy = -speed - (Math.random() - 0.5) * 28;
        b.vx = 0;
        launched = true;
      }
    }

    if (launched) {
      this.onSound('plunger');
      if (this.mode === GAME_STATES.READY) {
        this.mode = GAME_STATES.PLAYING;
        this.ballSaveTimer = this.table.ballSaveSec;
        this.setTicker([
          this.tableState.specialText || this.table.name,
          `Ball ${this.ballNumber} in play`,
          `Save active: ${this.table.ballSaveSec}s`
        ]);
      }
    }
  }

  step(dt, input) {
    if (this.paused || this.mode === GAME_STATES.ATTRACT || this.mode === GAME_STATES.GAME_OVER) {
      return;
    }

    // Update flashes, popups, spinner, shake
    for (const k in this.flashes) {
      this.flashes[k] -= dt;
      if (this.flashes[k] <= 0) delete this.flashes[k];
    }
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      this.popups[i].age += dt;
      this.popups[i].y -= 30 * dt;
      if (this.popups[i].age >= this.popups[i].life) this.popups.splice(i, 1);
    }
    if (this.spinnerVel > 0) {
      this.spinnerAngle += this.spinnerVel * dt;
      this.spinnerVel = Math.max(0, this.spinnerVel - 16 * dt);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.tickerTimer > 0) {
      this.tickerTimer -= dt;
      if (this.tickerTimer <= 0) {
        this.tickerAlert = false;
        this.ticker = [
          this.tableState.specialText || this.table.name,
          `Multiplier: ${this.multiplier}x`,
          `Ball ${this.ballNumber} of ${BALLS_PER_GAME + (this.extraBallAwarded ? 1 : 0)}`
        ];
      }
    }

    // Handle drain / bonus timers
    if (this.mode === GAME_STATES.DRAIN) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        const bonus = this.bonusPoints * this.multiplier;
        if (bonus > 0) {
          this.addScore(bonus);
          this.setTicker(['BALL BONUS', `${this.bonusPoints.toLocaleString()} x ${this.multiplier}`, `+${bonus.toLocaleString()} PTS`]);
          this.bonusPoints = 0;
          this.mode = GAME_STATES.BONUS;
          this.stateTimer = 1.2;
        } else {
          this._advanceBall();
        }
      }
      return;
    }

    if (this.mode === GAME_STATES.BONUS) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this._advanceBall();
      }
      return;
    }

    // Flipper audio on fresh press
    if (!this.tilted) {
      if (input.left && !this.prevInput.left) this.onSound('flipper');
      if (input.right && !this.prevInput.right) this.onSound('flipper');
    }
    this.prevInput.left = !!input.left;
    this.prevInput.right = !!input.right;

    updateFlippers(this.flippers, input, dt, this.tilted);

    // Plunger charging
    const hasBallInPlunger = this.balls.some((b) => isBallOnPlunger(b, this.table.plunger));
    if (input.plunger && hasBallInPlunger) {
      this.plungerCharging = true;
      this.plungerCharge = Math.min(1, this.plungerCharge + PLUNGER_CHARGE_RATE * dt);
    } else if (this.plungerCharging) {
      this.releasePlunger();
    }

    // Ball save countdown
    if (this.mode === GAME_STATES.PLAYING && this.ballSaveTimer > 0) {
      this.ballSaveTimer = Math.max(0, this.ballSaveTimer - dt);
    }

    // Captured ball timers (planet kicker, vault, crypt)
    for (let i = this.balls.length - 1; i >= 0; i -= 1) {
      const b = this.balls[i];
      if (!b.inPlay || !b.captured) continue;
      b.captured.timer -= dt;
      if (b.captured.timer <= 0) {
        const cap = b.captured;
        b.captured = null;
        if (cap.lockRemove) {
          b.inPlay = false;
          this._spawnBallInPlunger();
          this.setTicker([this.tableState.specialText, 'Launch next ball!', 'Hold Space to shoot'], 2.5);
        } else {
          b.vx = cap.ejectVx;
          b.vy = cap.ejectVy;
          this.onSound('kicker');
          if (cap.startMultiball > 0) {
            this._spawnMultiball(cap.startMultiball);
          }
        }
      }
    }

    // Step physics
    const events = [];
    stepPhysics(this.balls, this.table, this.flippers, dt, events, {
      targetsDown: this.tableState.targetsDown || {}
    });

    // Process physics events via table.rules()
    for (const ev of events) {
      if (ev.type === 'ballDrained') {
        this._handleDrain(ev.ball);
        continue;
      }

      if (ev.type === 'bumperHit') {
        this.flashes[ev.id] = 0.14;
        this.bonusPoints += 150;
      } else if (ev.type === 'slingHit') {
        this.flashes[ev.id] = 0.12;
        this.shakeTimer = Math.max(this.shakeTimer, 0.05);
        this.shakeIntensity = Math.max(this.shakeIntensity, 1.5);
      } else if (ev.type === 'targetHit') {
        this.flashes[ev.id] = 0.2;
        this.bonusPoints += 500;
      } else if (ev.type === 'spinnerHit') {
        this.spinnerVel = Math.min(34, this.spinnerVel + Math.max(8, ev.speed * 0.03));
        this.bonusPoints += 50;
      } else if (ev.type === 'rolloverHit') {
        this.flashes[ev.id] = 0.22;
        this.bonusPoints += 200;
      } else if (ev.type === 'rampHit') {
        this.flashes[ev.id] = 0.35;
        this.bonusPoints += 1000;
      } else if (ev.type === 'kickerEnter') {
        this.flashes[ev.id] = 0.4;
        this.bonusPoints += 1200;
      }

      const res = this.table.rules(this, ev);
      if (res.scoreDelta) this.addScore(res.scoreDelta);
      if (res.multDelta) {
        this.multiplier = Math.min(MAX_MULTIPLIER, this.multiplier + res.multDelta);
      }
      if (res.sound) this.onSound(res.sound);
      if (res.popup) this._pushPopup(ev.x, ev.y - 12, res.popup);
      if (res.messages && res.messages.length) {
        const last = res.messages[res.messages.length - 1];
        this.setTicker(last, 2.6);
      }
      if (res.lockBall) {
        ev.ball.captured = {
          timer: 0.9,
          lockRemove: true,
          ejectVx: 0,
          ejectVy: 0,
          startMultiball: 0
        };
        ev.ball.x = ev.x;
        ev.ball.y = ev.y;
        ev.ball.vx = 0;
        ev.ball.vy = 0;
      } else if (res.hold) {
        ev.ball.captured = {
          timer: res.hold.duration,
          lockRemove: false,
          ejectVx: res.hold.ejectVx,
          ejectVy: res.hold.ejectVy,
          startMultiball: res.startMultiball || 0
        };
        ev.ball.x = ev.x;
        ev.ball.y = ev.y;
        ev.ball.vx = 0;
        ev.ball.vy = 0;
      }
    }

    // Remove dead balls
    this.balls = this.balls.filter((b) => b.inPlay);

    // Check if Manor multiball dropped down to 1 active ball (wait for pending multiball spawns)
    const pendingMulti = this.balls.some((b) => b.captured && b.captured.startMultiball > 0);
    if (this.tableState.multiballActive && !pendingMulti && this.balls.length <= 1) {
      const endRes = this.table.rules(this, { type: 'multiballEnded' });
      if (endRes.messages && endRes.messages.length) {
        this.setTicker(endRes.messages[0], 2.5);
      }
    }
  }

  _spawnMultiball(extraCount) {
    this.ballSaveTimer = 30;
    const crypt = this.table.kickers[0];
    for (let i = 0; i < extraCount; i += 1) {
      const angle = (i === 0 ? -0.45 : 0.45);
      const b = createBall(
        crypt.x + (i === 0 ? -14 : 14),
        crypt.y - 16,
        Math.sin(angle) * 520,
        -Math.cos(angle) * 520,
        this.nextBallId
      );
      this.nextBallId += 1;
      b.kickerCooldowns[crypt.id] = 2.0;
      this.balls.push(b);
    }
    this.onAnnounce('Multiball started! 3 balls in play with 30 second ball save.');
  }

  _handleDrain(ball) {
    ball.inPlay = false;
    const remaining = this.balls.filter((b) => b.inPlay).length;

    // If ball save is active and this wasn't a tilt, return ball immediately
    if (this.ballSaveTimer > 0 && !this.tilted) {
      this._spawnBallInPlunger();
      this.setTicker(['BALL SAVED!', 'Shoot again!', 'Hold Space to launch'], 2.2);
      this.onSound('save');
      this.onAnnounce('Ball saved!');
      this._pushPopup(182, 660, 'BALL SAVED!', '#6dff9b');
      return;
    }

    if (remaining > 0) {
      this.onSound('drain');
      return;
    }

    this.onSound('drain');
    this.tilted = false;
    this.nudgeTimes = [];
    this.plungerCharge = 0;
    this.plungerCharging = false;
    this.ballSaveTimer = 0;
    this.mode = GAME_STATES.DRAIN;
    this.stateTimer = 0.7;
    this.setTicker(['BALL DRAINED', `Ball ${this.ballNumber} complete`, 'Calculating bonus...']);
  }

  _advanceBall() {
    const totalBalls = BALLS_PER_GAME + (this.extraBallAwarded ? 1 : 0);
    if (this.ballNumber >= totalBalls) {
      this.mode = GAME_STATES.GAME_OVER;
      this.setTicker(['GAME OVER', `Score: ${this.score.toLocaleString()}`, `High: ${this.getHighScore().toLocaleString()}`]);
      this.onAnnounce(`Game over. Final score ${this.score.toLocaleString()}.`);
      return;
    }

    this.ballNumber += 1;
    this.multiplier = 1;
    this.bonusPoints = 0;
    this.balls = [];
    this._spawnBallInPlunger();
    this.mode = GAME_STATES.READY;
    this.setTicker([`BALL ${this.ballNumber}`, this.tableState.specialText || this.table.name, 'Hold Space to launch']);
    this.onAnnounce(`Ball ${this.ballNumber} ready.`);
  }
}
