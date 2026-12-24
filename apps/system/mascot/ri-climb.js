/* ==========================================================================
   apps/system/mascot/ri-climb.js
   Pure route/hold generator and interval scheduler for Ri's background
   rock-climbing scenes (works for both profiles and guests).
   ========================================================================== */
(function (root) {
  'use strict';

  var MIN_DELAY_MS = 45000;
  var MAX_DELAY_MS = 360000;
  var COOLDOWN_MS = 45000;
  var WATCHDOG_MS = 30000;

  var SHOW_MODES = Object.freeze({
    off: { minMs: Infinity, maxMs: Infinity },
    occasional: { minMs: 120000, maxMs: 360000 },
    often: { minMs: 45000, maxMs: 120000 }
  });

  var HOLD_TYPES = Object.freeze(['jug', 'crimp', 'sloper', 'pinch', 'pocket', 'volume']);

  var HOLD_COLORS = Object.freeze([
    { base: '#e04f5f', hi: '#ff8a96', sh: '#9b2335' }, // coral red
    { base: '#2bb3a3', hi: '#6de0d2', sh: '#176e64' }, // teal
    { base: '#f0b429', hi: '#ffe07d', sh: '#a67408' }, // amber yellow
    { base: '#3b82f6', hi: '#8bb6ff', sh: '#1e4ea8' }, // gym blue
    { base: '#7cc43f', hi: '#b5ed7e', sh: '#467a1a' }, // lime green
    { base: '#d946a8', hi: '#f795d5', sh: '#8c1f67' }, // magenta
    { base: '#f2742c', hi: '#ffb07d', sh: '#a34008' }  // orange
  ]);

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * Generate a vertical route of 8-14 rock holds along the left or right edge
   * of the viewport so Ri avoids central open windows.
   */
  function generateRoute(opts) {
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var vw = Math.max(160, Number(o.viewportWidth) || 1024);
    var vh = Math.max(200, Number(o.viewportHeight) || 768);
    var spriteW = Number(o.spriteWidth) || 72;
    var spriteH = Number(o.spriteHeight) || 96;
    var hasStartX = typeof o.startX === 'number' && isFinite(o.startX);
    var side = o.side === 'left' || o.side === 'right'
      ? o.side
      : (hasStartX ? (o.startX < vw / 2 ? 'left' : 'right') : (rng() < 0.5 ? 'left' : 'right'));

    var edgeMargin = Math.max(16, Math.min(48, Math.floor(vw * 0.04)));
    var laneWidth = Math.max(24, Math.min(90, Math.floor(vw * 0.12)));
    var baseX = hasStartX
      ? o.startX
      : (side === 'left'
        ? edgeMargin + Math.floor(spriteW * 0.5)
        : vw - edgeMargin - Math.floor(spriteW * 0.5));

    var minX = Math.max(12, Math.floor(spriteW * 0.35));
    var maxX = Math.max(minX, vw - Math.floor(spriteW * 0.35));

    var count = 8 + Math.floor(rng() * 7); // 8..14 holds
    var startY = typeof o.startY === 'number' ? clamp(o.startY, 40, vh - 24) : vh - 24;
    var endY = Math.max(Math.floor(spriteH * 0.6), 36);
    var span = Math.max(80, startY - endY);
    var step = span / Math.max(1, count - 1);

    var holds = [];
    for (var i = 0; i < count; i++) {
      var jitter = i === 0 && hasStartX ? 0 : (rng() - 0.5) * laneWidth * 0.7;
      var x = clamp(Math.round(baseX + jitter), minX, maxX);
      var y = clamp(Math.round(startY - i * step), endY, vh - 16);
      holds.push({
        x: x,
        y: y,
        size: 2 + Math.floor(rng() * 2),
        type: HOLD_TYPES[Math.floor(rng() * HOLD_TYPES.length)],
        colorIdx: Math.floor(rng() * HOLD_COLORS.length),
        flip: rng() < 0.5,
        alpha: 0
      });
    }

    return {
      side: side,
      holds: holds,
      durationMs: 12000 + Math.floor(rng() * 13000),
      watchdogMs: WATCHDOG_MS
    };
  }

  /**
   * Pick a weighted climbing event between holds.
   */
  function pickClimbEvent(rng) {
    var r = (typeof rng === 'function' ? rng : Math.random)();
    if (r < 0.20) return 'wave';
    if (r < 0.35) return 'slip';
    if (r < 0.50) return 'look';
    return 'none';
  }

  /**
   * Compute next climb delay for the given mode ('off' | 'occasional' | 'often').
   */
  function nextDelayMs(mode, rng) {
    var spec = SHOW_MODES[mode] || SHOW_MODES.occasional;
    if (!isFinite(spec.minMs)) return Infinity;
    var r = (typeof rng === 'function' ? rng : Math.random)();
    return Math.round(spec.minMs + r * (spec.maxMs - spec.minMs));
  }

  /**
   * Injectable-clock scheduler so tests can verify cadence, cooldown,
   * reduced-motion, hidden-tab, and watchdog behaviour deterministically.
   */
  function createScheduler(opts) {
    var o = opts || {};
    var now = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    var setTimer = typeof o.setTimeout === 'function' ? o.setTimeout : function (fn, ms) { return setTimeout(fn, ms); };
    var clearTimer = typeof o.clearTimeout === 'function' ? o.clearTimeout : function (id) { clearTimeout(id); };
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var canStart = typeof o.canStart === 'function' ? o.canStart : function () { return true; };
    var onStart = typeof o.onStart === 'function' ? o.onStart : function () {};
    var onWatchdog = typeof o.onWatchdog === 'function' ? o.onWatchdog : function () {};
    var mode = o.mode && SHOW_MODES[o.mode] ? o.mode : 'occasional';

    var timerId = null;
    var watchdogId = null;
    var running = false;
    var climbing = false;
    var lastEventTs = -Infinity;

    function clearPending() {
      if (timerId !== null) { clearTimer(timerId); timerId = null; }
    }

    function clearWatchdog() {
      if (watchdogId !== null) { clearTimer(watchdogId); watchdogId = null; }
    }

    function scheduleNext(delayOverride) {
      clearPending();
      if (!running || mode === 'off') return;
      var delay = typeof delayOverride === 'number' ? delayOverride : nextDelayMs(mode, rng);
      if (!isFinite(delay)) return;
      var sinceEvent = now() - lastEventTs;
      if (sinceEvent < COOLDOWN_MS) {
        delay = Math.max(delay, COOLDOWN_MS - sinceEvent);
      }
      timerId = setTimer(function () {
        timerId = null;
        if (!running || mode === 'off') return;
        if (climbing || !canStart()) {
          scheduleNext(Math.max(COOLDOWN_MS, 20000));
          return;
        }
        climbing = true;
        lastEventTs = now();
        watchdogId = setTimer(function () {
          watchdogId = null;
          if (climbing) {
            climbing = false;
            lastEventTs = now();
            onWatchdog();
            scheduleNext();
          }
        }, WATCHDOG_MS);
        onStart();
      }, delay);
    }

    return {
      start: function () {
        if (running) return;
        running = true;
        scheduleNext();
      },
      stop: function () {
        running = false;
        clearPending();
        clearWatchdog();
      },
      finishClimb: function () {
        if (!climbing) return;
        climbing = false;
        clearWatchdog();
        lastEventTs = now();
        scheduleNext();
      },
      setMode: function (nextMode) {
        mode = SHOW_MODES[nextMode] ? nextMode : 'occasional';
        clearPending();
        if (mode === 'off') {
          if (climbing) {
            climbing = false;
            clearWatchdog();
            onWatchdog();
          }
          return;
        }
        if (running && !climbing) scheduleNext();
      },
      getMode: function () { return mode; },
      isClimbing: function () { return climbing; },
      triggerNow: function () {
        if (!running || climbing || mode === 'off' || !canStart()) return false;
        clearPending();
        climbing = true;
        lastEventTs = now();
        watchdogId = setTimer(function () {
          watchdogId = null;
          if (climbing) {
            climbing = false;
            lastEventTs = now();
            onWatchdog();
            scheduleNext();
          }
        }, WATCHDOG_MS);
        onStart();
        return true;
      }
    };
  }

  var RiClimb = Object.freeze({
    MIN_DELAY_MS: MIN_DELAY_MS,
    MAX_DELAY_MS: MAX_DELAY_MS,
    COOLDOWN_MS: COOLDOWN_MS,
    WATCHDOG_MS: WATCHDOG_MS,
    SHOW_MODES: SHOW_MODES,
    HOLD_TYPES: HOLD_TYPES,
    HOLD_COLORS: HOLD_COLORS,
    generateRoute: generateRoute,
    pickClimbEvent: pickClimbEvent,
    nextDelayMs: nextDelayMs,
    createScheduler: createScheduler
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiClimb;
  }
  if (root) {
    root.RCRiClimb = RiClimb;
  }
})(typeof window !== 'undefined' ? window : globalThis);
