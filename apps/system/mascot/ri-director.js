/* ==========================================================================
   apps/system/mascot/ri-director.js
   State machine and animation timelines for "Ri":
     - Login screen cameo (peek, wave, follow cursor, cover eyes on password,
       shake on fail, bow on success, clap on create profile, yawn when idle).
     - Desktop background rock-climbing (profile AND guest).
     - Pointing choreography when operating desktop icons.
     - Per-profile persistence of "Show Ri" via RCSecureStore; guest in-memory.
   ========================================================================== */
(function (root) {
  'use strict';

  var PREF_KEY = 'rc_ri_show_mode_v1';
  var MEMORY_PREF_KEY = 'rc_ri_memory_visible_v1';
  var THROW_BEST_KEY = 'rc_ri_throw_best_v1';
  var guestMode = 'occasional';
  var currentMode = 'occasional';
  var guestMemoryVisible = true;
  var memoryVisible = true;
  var guestThrowBest = 0;
  var bestThrowDistance = 0;

  var sprites = root.RCRiSprites;
  var render = root.RCRiRender;
  var climbMod = root.RCRiClimb;
  var dogsMod = root.RCRiDogs;
  var dogsState = dogsMod ? dogsMod.createState() : null;
  var memoryMod = root.RCRiMemory;
  var memoryState = memoryMod ? memoryMod.createState() : null;
  var customNpcsMod = root.RCRiCustomNpcs;
  var customNpcRuntime = customNpcsMod ? customNpcsMod.createRuntimeState() : null;
  var customNpcDefs = customNpcsMod ? customNpcsMod.loadCustomNpcs() : [];
  var npcStudioDraftDef = null;
  var lastPointerX = null;
  var lastPointerY = null;
  var lastTimeMinute = -1;
  var nearPairCooldown = Object.create(null);
  var lastRiStateKey = '';

  function getEffectiveCustomNpcDefs() {
    var base = Array.isArray(customNpcDefs) ? customNpcDefs.slice() : [];
    if (!npcStudioDraftDef || !npcStudioDraftDef.id) return base;
    var replaced = false;
    for (var i = 0; i < base.length; i++) {
      if (base[i] && base[i].id === npcStudioDraftDef.id) {
        base[i] = npcStudioDraftDef;
        replaced = true;
        break;
      }
    }
    if (!replaced) base.push(npcStudioDraftDef);
    return base;
  }

  var npcScriptHost = (root.RCRiNpcRuntime && typeof root.RCRiNpcRuntime.createNpcScriptHost === 'function')
    ? root.RCRiNpcRuntime.createNpcScriptHost({
      bridge: root.RCRiBridge || null,
      customNpcsMod: customNpcsMod,
      interpreter: root.RCNpcScriptInterpreter || null,
      workerMod: root.RCNpcScriptWorker || null,
      runtimeState: customNpcRuntime,
      workerUrl: 'system/mascot/npc-script/npc-script-worker.js',
      getEnv: function () {
        var scale = render ? render.getScale() : 3;
        var sh = sprites ? sprites.HEIGHT * scale : 32 * scale;
        return {
          scale: scale,
          vw: root.innerWidth || 1024,
          vh: root.innerHeight || 768,
          floorY: getFloorY() + sh,
          riX: typeof roamX === 'number' ? roamX : 0,
          riWidth: sprites ? sprites.WIDTH * scale : 72,
          reduced: Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches)
        };
      },
      onVarsChanged: function (npcId, nextVars) {
        if (npcStudioDraftDef && npcStudioDraftDef.id === npcId) {
          npcStudioDraftDef.variables = nextVars;
          return;
        }
        if (customNpcsMod && typeof customNpcsMod.updateCustomNpcVariables === 'function') {
          try { customNpcsMod.updateCustomNpcVariables(npcId, nextVars); } catch (_e) { /* ignore */ }
        }
      }
    })
    : null;
  if (npcScriptHost && typeof npcScriptHost.syncDefs === 'function') {
    npcScriptHost.syncDefs(getEffectiveCustomNpcDefs());
  }

  function hasEnabledCustomNpcs() {
    var defs = getEffectiveCustomNpcDefs();
    if (!customNpcsMod || !Array.isArray(defs)) return false;
    for (var i = 0; i < defs.length; i++) {
      if (defs[i] && defs[i].enabled) return true;
    }
    return false;
  }

  function stepAndDrawCustomNpcs(riX, riY, scale, sw, dt, reduced) {
    if (!customNpcsMod || !customNpcRuntime || !desktopCtx) return;
    if (!hasEnabledCustomNpcs()) return;
    var isLocked = Boolean(document.body && document.body.classList && document.body.classList.contains('rc-auth-screen-open'));
    if (npcScriptHost && typeof npcScriptHost.setLocked === 'function') {
      npcScriptHost.setLocked(isLocked);
    }
    if (isLocked) return;
    var defs = getEffectiveCustomNpcDefs();
    var sh = sprites ? sprites.HEIGHT * scale : 32 * scale;
    customNpcsMod.stepAndDrawAll(desktopCtx, customNpcRuntime, defs, {
      scale: scale,
      vw: root.innerWidth || 1024,
      vh: root.innerHeight || 768,
      floorY: getFloorY() + sh,
      riX: riX,
      riWidth: sw,
      cursorX: lastPointerX,
      cursorY: lastPointerY,
      reduced: Boolean(reduced)
    }, dt);

    if (npcScriptHost && typeof npcScriptHost.dispatchEvent === 'function') {
      npcScriptHost.dispatchEvent('tick', [Math.min(0.1, Math.max(0, Number(dt) || 0))]);

      var riStateKey = Math.round((riX || 0) / 48) + ':' + (typeof speaking !== 'undefined' && speaking ? '1' : '0');
      if (riStateKey !== lastRiStateKey) {
        lastRiStateKey = riStateKey;
        npcScriptHost.dispatchEvent('ri:state', [{ x: Math.round(riX || 0), y: Math.round(riY || 0) }]);
      }

      var nowDate = new Date();
      var minuteKey = nowDate.getHours() * 60 + nowDate.getMinutes();
      if (minuteKey !== lastTimeMinute) {
        lastTimeMinute = minuteKey;
        npcScriptHost.dispatchEvent('time', [nowDate.getHours(), nowDate.getMinutes()]);
      }

      var nowMs = Date.now();
      var actorIds = Object.keys(customNpcRuntime.actors);
      for (var i = 0; i < actorIds.length; i++) {
        var aId = actorIds[i];
        var aActor = customNpcRuntime.actors[aId];
        if (!aActor) continue;
        for (var j = i + 1; j < actorIds.length; j++) {
          var bId = actorIds[j];
          var bActor = customNpcRuntime.actors[bId];
          if (!bActor) continue;
          var dist = Math.hypot((aActor.x - bActor.x), (aActor.y - bActor.y));
          if (dist < 110) {
            var pairKey = aId < bId ? (aId + '|' + bId) : (bId + '|' + aId);
            if (!nearPairCooldown[pairKey] || nowMs - nearPairCooldown[pairKey] > 4000) {
              nearPairCooldown[pairKey] = nowMs;
              npcScriptHost.dispatchEvent('npc:near', [bId, Math.round(dist)], aId);
              npcScriptHost.dispatchEvent('npc:near', [aId, Math.round(dist)], bId);
            }
          }
        }
      }
    }
  }
  var memoryHitbox = null;
  var memoryDrag = null; // { mode: 'drag'|'float', pointerId, offX, offY, vx, vy, lastX, lastY, lastT, moved }
  var suppressNextMemoryClick = false;
  var memoryEncounterCooldown = 45;
  var memoryPetCooldown = 0;
  function isChristmasDate(date) {
    if (root.RCChristmasBg && typeof root.RCChristmasBg.isChristmasDate === 'function') {
      return root.RCChristmasBg.isChristmasDate(date);
    }
    var d = date === undefined ? new Date() : date;
    return Boolean(
      d instanceof Date &&
      !isNaN(d.getTime()) &&
      d.getMonth() === 11 &&
      d.getDate() === 25
    );
  }

  function nextPresentCooldown(date, rng, isInitial) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    if (isChristmasDate(date)) {
      return isInitial ? (14 + rand() * 14) : (24 + rand() * 26);
    }
    return isInitial ? (180 + rand() * 180) : (240 + rand() * 240);
  }

  var kissSession = null;
  var kissCooldown = 55 + Math.random() * 55;
  var presentSession = null;
  var presentCooldown = nextPresentCooldown(new Date(), Math.random, true);
  var treatSession = null;
  var treatCooldown = 48 + Math.random() * 52;
  var achievementQueue = [];
  var achievementSession = null;
  var achievementDoneCallbacks = [];

  var desktopCanvas = null;
  var desktopCtx = null;
  var perchCanvas = null;
  var perchCtx = null;
  var hitbox = null;
  var scheduler = null;
  var nuggetScheduler = null;
  var desktopActive = false;

  // Climb animation state
  var route = null;
  var holdIndex = 0;
  var holdProgress = 0;
  var climbEvent = 'none';
  var climbEventTimer = 0;
  var climbPhase = 'idle'; // 'idle' | 'turnIn' | 'climbing' | 'dyno' | 'swing' | 'waveTurn' | 'victory' | 'fallDown'
  var riX = 0;
  var riY = 0;
  var climbOriginX = 0;
  var climbFallVy = 0;
  var climbFallVx = 0;
  var climbBounces = 0;
  var riDepth = 0;         // 0 = close to wall, 1 = leaning/swinging away
  var swingAngle = 0;
  var swingVel = 0;
  var turnAngle = 0;       // 0 = front facing user, PI = back facing wall
  var dynoStart = null;
  var climbWavedOnce = false;
  var climbPoseHoldTimer = 0;
  var frameTimer = 0;
  var frameIdx = 0;
  var auraPhase = 0;

  // Pointing choreography state
  var pointState = null;

  // Focused-window jumping & perching state
  var windowPerchState = null;
  var windowPerchSuppressUntil = 0;
  var dismissedWindowPerch = null; // { frame, left, top }
  var DEFAULT_HITBOX_LABEL = 'Right-click for Ri menu or drag Ri';

  // Roaming state (keeps Ri visibly alive & clickable across the desktop)
  var roamX = 0;
  var roamY = 0;
  var roamTargetX = 0;
  var roamTargetY = 0;
  var roamPauseTimer = 0;
  var roamAnim = 'idle';
  var roamFacingLeft = false;
  var roamInitialized = false;

  // Ragdoll drag & toss physics state
  var ragdollState = null; // { mode: 'drag'|'fall', x, y, vx, vy, pointerId, grabOffX, grabOffY, bodyA, bodyV, limbs: [...] }
  var throwTracker = null;
  var throwFade = null; // { tracker, alpha, hold, duration }
  var suppressNextHitboxClick = false;
  var suppressNextBgClickUntil = 0;

  function isMobileViewport() {
    return Boolean(
      (root.matchMedia && root.matchMedia('(max-width: 640px)').matches) ||
      ((root.innerWidth || 1024) <= 640)
    );
  }

  function isBlockedByUiForMascot(target, selfHitboxSelector) {
    if (!target || !target.closest) return false;
    var notSelf = selfHitboxSelector ? ':not(' + selfHitboxSelector + ')' : '';
    return Boolean(target.closest(
      'button' + notSelf + ':not(.mobile-app-tile), a:not(.mobile-app-tile), input, select, textarea, ' +
      '.retro-win, .retro-win-frame, .desktop-icon, .ri-helper, .ri-nugget-bubble, .ri-memory-bubble, ' +
      '.cal-popup, .cal-day-popup, .cal-win, .cal-modal, ' +
      '.mobile-status-bar, .mobile-dock, .mobile-stats-overlay, .mobile-settings-menu, .mobile-page-dots, ' +
      '.mobile-app-icon, .mobile-app-label, .phone-sim-screen, .retro-taskbar'
    ));
  }

  // Karaoke session state
  var karaokeSession = null;
  var karaokeFadeOut = null; // { session, alpha, duration } when interrupted by another action
  // Queued mascot animation to run once Ri finishes falling & landing ('karaoke' | 'climb' | null)
  var pendingAction = null;

  function syncKaraokeLayerClass() {
    if (desktopCanvas && desktopCanvas.classList) {
      desktopCanvas.classList.toggle('is-karaoke', Boolean(karaokeSession || karaokeFadeOut));
    }
  }

  function syncAppInteractionLayer() {
    var active = Boolean(pointState || windowPerchState);
    var perched = Boolean(windowPerchState);
    if (desktopCanvas && desktopCanvas.classList) {
      desktopCanvas.classList.toggle('is-app-interacting', Boolean(pointState));
    }
    if (hitbox && hitbox.classList) {
      hitbox.classList.toggle('is-app-interacting', active);
      hitbox.classList.toggle('is-window-perched', perched);
    }
    if (hitbox) {
      if (perched) {
        var wTitle = windowPerchState.title || windowPerchState.slug || 'this app';
        hitbox.setAttribute('aria-label', 'Click Ri to open the interactive tutorial for ' + wTitle + ' or drag Ri');
      } else {
        hitbox.setAttribute('aria-label', DEFAULT_HITBOX_LABEL);
      }
      hitbox.removeAttribute('title');
    }
  }

  function dismissKaraoke() {
    if (!karaokeSession) return;
    var s = karaokeSession;
    var fadeIn = Math.min(1, s.elapsed / 0.4);
    var fadeOut = Math.min(1, (s.duration - s.elapsed) / 0.6);
    var curAlpha = Math.max(0, Math.min(fadeIn, fadeOut));
    if (curAlpha > 0.02) {
      karaokeFadeOut = {
        session: s,
        alpha: curAlpha,
        duration: 0.9
      };
    }
    karaokeSession = null;
    syncKaraokeLayerClass();
  }

  // Replace Ri's head with the loading spinner during the first desktop app load
  var initialAppsLoading = false;

  function hasSpinnerHead() {
    return false;
  }

  // Desktop marquee selection state
  var riSelected = false;
  var marqueeTrack = null; // { startX, startY }

  // Login cameo state
  var loginCanvas = null;
  var loginCtx = null;
  var loginDogsCanvas = null;
  var loginDogsCtx = null;
  var loginDogsState = null;
  var pendingDogsDrop = null;
  var loginBubble = null;
  var pendingEntryDrop = null;
  var loginAnim = 'peek';
  var loginAnimTimer = 0;
  var loginIdleTimer = 0;
  var loginCovering = false;
  var loginFrameIdx = 0;
  var loginFrameTimer = 0;
  var loginCleanupFns = [];
  var loginWinPhys = { dragging: false, vx: 0, vy: 0, armsUp: 0, bodyTilt: 0, bodyV: 0, legA: 0, legV: 0, armA: 0, armV: 0 };

  function readPrefMode() {
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (!auth) return guestMode;
      var raw = root.localStorage ? root.localStorage.getItem(PREF_KEY) : null;
      if (raw && climbMod && climbMod.SHOW_MODES[raw]) return raw;
    } catch (_e) { /* ignore */ }
    return 'occasional';
  }

  function setShowMode(mode) {
    var next = climbMod && climbMod.SHOW_MODES[mode] ? mode : 'occasional';
    currentMode = next;
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (auth && root.localStorage) {
        root.localStorage.setItem(PREF_KEY, next);
      } else {
        guestMode = next;
      }
    } catch (_e) {
      guestMode = next;
    }
    if (scheduler) scheduler.setMode(next);
    if (nuggetScheduler) nuggetScheduler.setMode(next);
    if (next === 'off') {
      if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.hide === 'function') {
        root.RCRiNuggetChat.hide();
      }
      pendingAction = null;
      throwTracker = null;
      throwFade = null;
      karaokeSession = null;
      karaokeFadeOut = null;
      syncKaraokeLayerClass();
      kissSession = null;
      presentSession = null;
      achievementSession = null;
      flushAchievementDoneCallbacks();
      pointState = null;
      windowPerchState = null;
      dismissedWindowPerch = null;
      syncAppInteractionLayer();
      if (climbPhase !== 'idle') endClimb();
      syncHitbox(0, 0, 1, false);
      if ((!memoryVisible || !memoryMod || !memoryState) && !hasEnabledCustomNpcs()) {
        clearDesktopCanvas();
        if (render) render.stopLoop(stepDesktop);
      } else if (desktopActive) {
        ensureDesktopLayer();
        if (render) render.startLoop(stepDesktop);
      }
    } else if (desktopActive) {
      ensureRoaming();
    }
    if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      root.dispatchEvent(new CustomEvent('carnsi:ri-mode-changed', { detail: { mode: next } }));
    }
  }

  function getShowMode() {
    return currentMode;
  }

  function readBestThrowDistance() {
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (!auth) return guestThrowBest;
      var raw = root.localStorage ? root.localStorage.getItem(THROW_BEST_KEY) : null;
      var num = Number(raw);
      return isFinite(num) && num > 0 ? num : 0;
    } catch (_e) { /* ignore */ }
    return 0;
  }

  function writeBestThrowDistance(dist) {
    var next = Math.max(0, Number(dist) || 0);
    if (!isFinite(next)) return;
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (auth && root.localStorage) {
        root.localStorage.setItem(THROW_BEST_KEY, String(Math.round(next * 100) / 100));
      } else {
        guestThrowBest = next;
      }
    } catch (_e) {
      guestThrowBest = next;
    }
  }

  function readPrefMemoryVisible() {
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (!auth) return guestMemoryVisible;
      var raw = root.localStorage ? root.localStorage.getItem(MEMORY_PREF_KEY) : null;
      if (raw === '0' || raw === 'false') return false;
      if (raw === '1' || raw === 'true') return true;
    } catch (_e) { /* ignore */ }
    return true;
  }

  function setMemoryVisible(visible) {
    var next = Boolean(visible);
    memoryVisible = next;
    try {
      var auth = root.RCSession && root.RCSession.isAuthenticated && root.RCSession.isAuthenticated();
      if (auth && root.localStorage) {
        root.localStorage.setItem(MEMORY_PREF_KEY, next ? '1' : '0');
      } else {
        guestMemoryVisible = next;
      }
    } catch (_e) {
      guestMemoryVisible = next;
    }
    if (!next) {
      memoryDrag = null;
      kissSession = null;
      presentSession = null;
      treatSession = null;
      if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.clearSession === 'function') {
        root.RCRiMemoryChat.clearSession();
      }
      syncMemoryHitbox(1, false);
      if (currentMode === 'off' && climbPhase === 'idle' && !pointState && !karaokeSession) {
        clearDesktopCanvas();
        if (render) render.stopLoop(stepDesktop);
      }
    } else if (desktopActive) {
      ensureDesktopLayer();
      if (render) render.startLoop(stepDesktop);
    }
    if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      root.dispatchEvent(new CustomEvent('carnsi:ri-memory-visibility-changed', { detail: { visible: next } }));
    }
  }

  function getMemoryVisible() {
    return memoryVisible;
  }

  function isUserTyping() {
    var el = document.activeElement;
    if (!el) return false;
    var tag = String(el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || el.isContentEditable;
  }

  function isOverlayOpen() {
    if (document.body.classList.contains('rc-auth-screen-open')) return true;
    if (document.querySelector('.rc-auth-backdrop')) return true;
    var helper = document.getElementById('ri-helper');
    if (helper && !helper.hidden) return true;
    return false;
  }

  function hasOpenAppWindow() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return false;
    var wins = document.querySelectorAll('.retro-win-frame:not(.is-closed):not(.is-minimized), .app-win-frame:not(.is-closed):not(.is-minimized), .mobile-stats-overlay:not([hidden])');
    for (var i = 0; i < wins.length; i++) {
      var w = wins[i];
      if (w.hidden || (w.classList && (w.classList.contains('is-closed') || w.classList.contains('is-minimized') || w.classList.contains('is-restoring-hidden')))) {
        continue;
      }
      var cs = (root && typeof root.getComputedStyle === 'function') ? root.getComputedStyle(w) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
      var wr = typeof w.getBoundingClientRect === 'function' ? w.getBoundingClientRect() : null;
      if (wr && wr.width <= 0 && wr.height <= 0) continue;
      return true;
    }
    return false;
  }

  function isNuggetAppInstalled() {
    var app = root.RCRiBridge && typeof root.RCRiBridge.findApp === 'function' ? root.RCRiBridge.findApp('nugget') : null;
    return Boolean(app) && !app.hidden;
  }

  function isNuggetOpen() {
    return Boolean(root.RCRiNuggetChat && typeof root.RCRiNuggetChat.isOpen === 'function' && root.RCRiNuggetChat.isOpen());
  }

  function getFocusedAppWindow() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return null;
    var wins = document.querySelectorAll('.app-win-frame[data-app-slug]:not(.is-closed):not(.is-minimized):not(.is-inactive), .settings-modal-frame[data-app-slug]');
    var best = null;
    var bestZ = -Infinity;
    for (var i = 0; i < wins.length; i++) {
      var w = wins[i];
      if (!w || w.hidden) continue;
      if (w.classList && (w.classList.contains('is-closed') || w.classList.contains('is-minimized') || w.classList.contains('is-inactive') || w.classList.contains('is-restoring-hidden'))) {
        continue;
      }
      var backdrop = (w.classList && w.classList.contains('settings-modal-frame') && typeof w.closest === 'function')
        ? w.closest('.about-modal-backdrop')
        : null;
      if (backdrop && backdrop.hidden) continue;
      var cs = (root && typeof root.getComputedStyle === 'function') ? root.getComputedStyle(w) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
      var rect = typeof w.getBoundingClientRect === 'function' ? w.getBoundingClientRect() : null;
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      var zRaw = cs && cs.zIndex && cs.zIndex !== 'auto' ? cs.zIndex : (w.style && w.style.zIndex);
      var z = Number(zRaw);
      if (!isFinite(z) || z === 0) {
        if (backdrop && root && typeof root.getComputedStyle === 'function') {
          var bcs = root.getComputedStyle(backdrop);
          var bz = Number(bcs && bcs.zIndex && bcs.zIndex !== 'auto' ? bcs.zIndex : (backdrop.style && backdrop.style.zIndex));
          if (isFinite(bz)) z = bz;
        }
      }
      if (!isFinite(z)) z = 0;
      if (!best || z >= bestZ) {
        bestZ = z;
        var slug = w.getAttribute ? (w.getAttribute('data-app-slug') || '') : '';
        var titleEl = w.querySelector ? w.querySelector('.retro-titlebar-title') : null;
        var title = titleEl && titleEl.textContent ? String(titleEl.textContent).trim() : slug;
        best = { frame: w, slug: slug, title: title, rect: rect };
      }
    }
    return best;
  }

  function computeWindowPerchTarget(rect, sw, sh, scale) {
    var vw = root.innerWidth || 1024;
    var s = Math.max(1, Number(scale) || 3);
    var spriteW = Number(sw) || (sprites ? sprites.WIDTH * s : 72);
    var r = rect || { left: 0, right: vw, top: 100, width: vw, height: 400 };
    var targetX = Math.max(r.left + 20, Math.min(r.right - spriteW - 120, r.right - spriteW - 140));
    targetX = Math.max(8, Math.min(vw - spriteW - 8, Math.round(targetX)));
    var targetY = Math.max(4, Math.round(r.top - 19 * s));
    return { x: targetX, y: targetY };
  }

  function createDismissedWindowPerch(perchState) {
    if (!perchState || !perchState.frame) return null;
    var rect = typeof perchState.frame.getBoundingClientRect === 'function'
      ? perchState.frame.getBoundingClientRect()
      : null;
    var left = (rect && typeof rect.left === 'number' && isFinite(rect.left))
      ? rect.left
      : ((typeof perchState.prevRectLeft === 'number' && isFinite(perchState.prevRectLeft)) ? perchState.prevRectLeft : 0);
    var top = (rect && typeof rect.top === 'number' && isFinite(rect.top))
      ? rect.top
      : ((typeof perchState.prevRectTop === 'number' && isFinite(perchState.prevRectTop)) ? perchState.prevRectTop : 0);
    return { frame: perchState.frame, left: left, top: top };
  }

  function shouldBlockWindowPerch(dismissed, focusedWin) {
    if (!dismissed || !focusedWin || focusedWin.frame !== dismissed.frame) return false;
    var rect = focusedWin.rect;
    if (rect && typeof rect.left === 'number' && isFinite(rect.left) && typeof rect.top === 'number' && isFinite(rect.top)) {
      if (Math.abs(rect.left - dismissed.left) > 1 || Math.abs(rect.top - dismissed.top) > 1) {
        return false;
      }
    }
    return true;
  }

  function shouldClearDismissedWindowOnFocus(dismissed, detail) {
    if (!dismissed || !detail) return false;
    if (!Boolean(detail.key || detail.slug || detail.frame)) return false;
    return detail.frame !== dismissed.frame;
  }

  function isInAnimation() {
    return Boolean(
      climbPhase !== 'idle' ||
      (scheduler && typeof scheduler.isClimbing === 'function' && scheduler.isClimbing()) ||
      karaokeSession ||
      kissSession ||
      presentSession ||
      achievementSession ||
      pointState ||
      windowPerchState ||
      ragdollState ||
      pendingAction
    );
  }

  function isFetchActive() {
    if (!dogsState) return false;
    if (dogsState.fetch) return true;
    if (dogsMod && typeof dogsMod.getFetchRiHint === 'function') {
      var hint = dogsMod.getFetchRiHint(dogsState);
      if (hint && hint.active) return true;
    }
    return false;
  }

  function isTutorialOpen() {
    return Boolean(
      root.RCRiTutorial &&
      typeof root.RCRiTutorial.isOpen === 'function' &&
      root.RCRiTutorial.isOpen()
    );
  }

  function canStartClimb() {
    if (document.hidden) return false;
    if (render && render.prefersReducedMotion()) return false;
    if (isOverlayOpen()) return false;
    if (isUserTyping()) return false;
    if (isNuggetOpen()) return false;
    if (isTutorialOpen()) return false;
    if (isInAnimation()) return false;
    if (isFetchActive()) return false;
    return true;
  }

  function ensureDesktopLayer() {
    if (desktopCanvas) return;
    desktopCanvas = document.createElement('canvas');
    desktopCanvas.id = 'ri-layer';
    desktopCanvas.className = 'ri-layer';
    desktopCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(desktopCanvas);
    desktopCtx = desktopCanvas.getContext('2d');

    perchCanvas = document.createElement('canvas');
    perchCanvas.id = 'ri-perch-layer';
    perchCanvas.className = 'ri-perch-layer';
    perchCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(perchCanvas);
    perchCtx = perchCanvas.getContext('2d');

    resizeDesktopCanvas();

    hitbox = document.createElement('button');
    hitbox.id = 'ri-hitbox';
    hitbox.className = 'ri-hitbox';
    hitbox.type = 'button';
    hitbox.hidden = true;
    hitbox.setAttribute('aria-label', 'Right-click for Ri menu or drag Ri');
    // Left-click opens the Professor Ri tutorial when perched on a focused window.
    // On mobile view (<= 640px) when not perched, tapping Ri opens/toggles the Ri menu.
    hitbox.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (suppressNextHitboxClick) {
        suppressNextHitboxClick = false;
        return;
      }
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      if (windowPerchState && windowPerchState.slug) {
        var perchSnap = {
          slug: windowPerchState.slug,
          title: windowPerchState.title,
          frame: windowPerchState.frame,
          x: windowPerchState.x,
          y: windowPerchState.y
        };
        if (root.RCRiTutorial && typeof root.RCRiTutorial.open === 'function') {
          root.RCRiTutorial.open(windowPerchState.slug, windowPerchState.title, {
            frame: windowPerchState.frame,
            perchX: windowPerchState.x,
            perchY: windowPerchState.y
          });
          return;
        }
        if (typeof root.__carnsiLoadScript === 'function') {
          root.__carnsiLoadScript('system/mascot/ri-tutorial.js?v=4').then(function () {
            if (root.RCRiTutorial && typeof root.RCRiTutorial.open === 'function') {
              root.RCRiTutorial.open(perchSnap.slug, perchSnap.title, {
                frame: perchSnap.frame,
                perchX: perchSnap.x,
                perchY: perchSnap.y
              });
            }
          }).catch(function () {});
          return;
        }
      }
      var isMobile = (root.matchMedia && root.matchMedia('(max-width: 640px)').matches) ||
        ((root.innerWidth || 1024) <= 640);
      if (isMobile && root.RCRiHelper && typeof root.RCRiHelper.toggle === 'function') {
        root.RCRiHelper.toggle(hitbox);
      }
    });
    // Right-click opens Ri options menu and prevents the desktop context menu (with Sort).
    hitbox.addEventListener('contextmenu', function (ev) {
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      document.querySelectorAll('.context-menu').forEach(function (menu) {
        menu.hidden = true;
      });
      if (root.RCRiHelper && typeof root.RCRiHelper.toggle === 'function') {
        root.RCRiHelper.toggle(hitbox);
      }
    });
    hitbox.addEventListener('pointerdown', startRagdollPointerDown);
    document.body.appendChild(hitbox);
    syncAppInteractionLayer();

    if (memoryMod && !memoryHitbox) {
      memoryHitbox = document.createElement('button');
      memoryHitbox.id = 'ri-memory-hitbox';
      memoryHitbox.className = 'ri-memory-hitbox';
      memoryHitbox.type = 'button';
      memoryHitbox.hidden = true;
      memoryHitbox.setAttribute('aria-label', 'Talk to Memory');
      memoryHitbox.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (suppressNextMemoryClick) {
          suppressNextMemoryClick = false;
          return;
        }
        if (document.body.classList.contains('rc-auth-screen-open')) return;
        if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.open === 'function') {
          if (root.RCRiMemoryChat.isOpen()) {
            root.RCRiMemoryChat.hide();
          } else {
            root.RCRiMemoryChat.open(memoryHitbox);
          }
        }
      });
      memoryHitbox.addEventListener('contextmenu', function (ev) {
        if (document.body.classList.contains('rc-auth-screen-open')) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        document.querySelectorAll('.context-menu').forEach(function (menu) {
          menu.hidden = true;
        });
        if (root.RCRiHelper && typeof root.RCRiHelper.close === 'function') {
          root.RCRiHelper.close();
        }
      });
      function beginMemoryDrag(ev) {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return false;
        if (document.body.classList.contains('rc-auth-screen-open')) return false;
        if (!memoryMod || !memoryState || !memoryVisible) return false;
        suppressNextMemoryClick = false;
        memoryMod.interrupt(memoryState);
        if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.hide === 'function') {
          root.RCRiMemoryChat.hide();
        }
        memoryDrag = {
          mode: 'drag',
          pointerId: ev.pointerId,
          offX: ev.clientX - memoryState.x,
          offY: ev.clientY - memoryState.y,
          vx: 0,
          vy: 0,
          lastX: ev.clientX,
          lastY: ev.clientY,
          lastT: Date.now(),
          moved: false
        };
        if (memoryHitbox) {
          memoryHitbox.classList.add('is-dragging');
          try { if (memoryHitbox.setPointerCapture) memoryHitbox.setPointerCapture(ev.pointerId); } catch (_e) {}
        }
        ev.stopPropagation();
        ev.preventDefault();
        return true;
      }
      memoryHitbox.addEventListener('pointerdown', beginMemoryDrag);
      // Capture-phase fallback so Memory can ALWAYS be regrabbed mid-air even if a desktop wrapper sits above the hitbox
      document.addEventListener('pointerdown', function (ev) {
        if (memoryDrag && memoryDrag.mode === 'drag') return;
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        if (ev.target === memoryHitbox) return;
        if (!memoryMod || !memoryState || !memoryVisible) return;
        if (ev.target && ev.target.closest && ev.target.closest('button, a, input, select, textarea, .retro-win, .retro-win-frame, .app-win-frame, .mobile-stats-overlay, .desktop-icon, .ri-helper, .ri-nugget-bubble, .ri-memory-bubble, .cal-popup, .cal-day-popup, .cal-win, .cal-modal, .phone-sim-screen, .mobile-dock, .retro-taskbar')) {
          return;
        }
        var scale = render ? render.getScale() : 3;
        var b = memoryMod.getBounds(memoryState, scale);
        var pad = 8;
        if (ev.clientX >= b.left - pad && ev.clientX <= b.left + b.width + pad &&
            ev.clientY >= b.top - pad && ev.clientY <= b.top + b.height + pad) {
          beginMemoryDrag(ev);
        }
      }, true);
      root.addEventListener('pointermove', function (ev) {
        if (!memoryDrag || memoryDrag.mode !== 'drag' || ev.pointerId !== memoryDrag.pointerId) return;
        if (!memoryState || !memoryMod) return;
        var now = Date.now();
        var dtMs = Math.max(8, now - memoryDrag.lastT);
        var scale = render ? render.getScale() : 3;
        var sw = memoryMod.WIDTH * scale;
        var sh = memoryMod.HEIGHT * scale;
        var vw = root.innerWidth || 1024;
        var floorY = getFloorY();
        var nx = Math.max(4, Math.min(vw - sw - 4, ev.clientX - memoryDrag.offX));
        var ny = Math.max(4, Math.min(floorY, ev.clientY - memoryDrag.offY));
        memoryDrag.vx = Math.max(-420, Math.min(420, ((ev.clientX - memoryDrag.lastX) / dtMs) * 1000));
        memoryDrag.vy = Math.max(-280, Math.min(180, ((ev.clientY - memoryDrag.lastY) / dtMs) * 1000));
        if (Math.abs(nx - memoryState.x) > 2 || Math.abs(ny - memoryState.y) > 2) {
          memoryDrag.moved = true;
        }
        memoryState.x = nx;
        memoryState.y = ny;
        memoryDrag.lastX = ev.clientX;
        memoryDrag.lastY = ev.clientY;
        memoryDrag.lastT = now;
      });
      var endMemoryDrag = function (ev) {
        if (!memoryDrag || memoryDrag.mode !== 'drag' || ev.pointerId !== memoryDrag.pointerId) return;
        if (memoryHitbox) {
          memoryHitbox.classList.remove('is-dragging');
          try { if (memoryHitbox.releasePointerCapture) memoryHitbox.releasePointerCapture(ev.pointerId); } catch (_e) {}
        }
        if (memoryDrag.moved) {
          suppressNextMemoryClick = true;
        }
        var floorY = getFloorY();
        if (memoryState && memoryState.y < floorY - 2) {
          memoryDrag.mode = 'float';
          // Gentle toss — cap upward/downward speed so she drifts softly
          memoryDrag.vx = Math.max(-220, Math.min(220, memoryDrag.vx * 0.55));
          memoryDrag.vy = Math.max(-140, Math.min(40, memoryDrag.vy * 0.35));
        } else {
          memoryDrag = null;
        }
      };
      root.addEventListener('pointerup', endMemoryDrag);
      root.addEventListener('pointercancel', endMemoryDrag);
      document.body.appendChild(memoryHitbox);

      if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.setStateListener === 'function') {
        root.RCRiMemoryChat.setStateListener(function (st) {
          if (!memoryMod || !memoryState || !st) return;
          memoryMod.setTalking(memoryState, Boolean(st.talking));
          memoryMod.setThinking(memoryState, Boolean(st.thinking));
          if (st.presenting) memoryMod.setPresenting(memoryState, 2200);
        });
      }

      root.addEventListener('pagehide', function () {
        if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.clearSession === 'function') {
          root.RCRiMemoryChat.clearSession();
        }
      });
    }

    // Fallback: start dragging or tapping Ri even when a transparent desktop/mobile wrapper sits above .ri-hitbox
    // Use capture phase so desktop marquee/selection or mobile tile containers never block Ri.
    document.addEventListener('pointerdown', function (ev) {
      if (!hitbox || hitbox.hidden || !ev) return;
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      if (isBlockedByUiForMascot(ev.target, '#ri-hitbox')) {
        return;
      }
      var r = hitbox.getBoundingClientRect();
      var pad = 10;
      if (ev.clientX >= r.left - pad && ev.clientX <= r.right + pad && ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        suppressNextBgClickUntil = Date.now() + 450;
        startRagdollPointerDown(ev, true);
      }
    }, true);

    // Block synthetic click on underlying mobile tile/background after tapping or dragging Ri via fallback
    document.addEventListener('click', function (ev) {
      if (Date.now() > suppressNextBgClickUntil) return;
      if (ev.target && ev.target.closest && ev.target.closest('#ri-hitbox, .ri-helper, .ri-memory-bubble, .ri-nugget-bubble')) return;
      suppressNextBgClickUntil = 0;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }, true);

    // Block legacy mousedown desktop marquee selection when grabbing Ri
    document.addEventListener('mousedown', function (ev) {
      if (!hitbox || hitbox.hidden || !ev || ev.button !== 0) return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      if (isBlockedByUiForMascot(ev.target, '#ri-hitbox')) {
        return;
      }
      var r = hitbox.getBoundingClientRect();
      var pad = 10;
      if (ev.clientX >= r.left - pad && ev.clientX <= r.right + pad && ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      }
    }, true);

    root.addEventListener('pointermove', moveRagdollPointer, true);
    root.addEventListener('pointerup', endRagdollPointer, true);
    root.addEventListener('pointercancel', endRagdollPointer, true);

    // Track desktop marquee selection boxes so Ri can be selected while moving
    document.addEventListener('pointerdown', function (ev) {
      if (!hitbox || hitbox.hidden || !ev || (ev.button !== 0 && ev.pointerType === 'mouse')) return;
      if (ragdollState) return;
      if (ev.target && ev.target.closest && ev.target.closest('button, a, input, select, textarea, .retro-win, .retro-win-frame, .desktop-icon, .ri-helper, .retro-taskbar')) {
        return;
      }
      marqueeTrack = { startX: ev.clientX, startY: ev.clientY, pointerId: ev.pointerId, moved: false };
    }, false);

    root.addEventListener('pointermove', function (ev) {
      if (!marqueeTrack || ev.pointerId !== marqueeTrack.pointerId || !hitbox || hitbox.hidden) return;
      if (Math.hypot(ev.clientX - marqueeTrack.startX, ev.clientY - marqueeTrack.startY) < 6) return;
      marqueeTrack.moved = true;
      var x0 = Math.min(marqueeTrack.startX, ev.clientX);
      var y0 = Math.min(marqueeTrack.startY, ev.clientY);
      var x1 = Math.max(marqueeTrack.startX, ev.clientX);
      var y1 = Math.max(marqueeTrack.startY, ev.clientY);
      var r = hitbox.getBoundingClientRect();
      var overlaps = !(r.right < x0 || r.left > x1 || r.bottom < y0 || r.top > y1);
      setSelected(overlaps);
    }, false);

    root.addEventListener('pointerup', function (ev) {
      if (!marqueeTrack || ev.pointerId !== marqueeTrack.pointerId) return;
      if (!marqueeTrack.moved) {
        // Plain click on empty desktop clears Ri selection
        setSelected(false);
      }
      marqueeTrack = null;
    }, false);

    root.addEventListener('keydown', function (ev) {
      if (!riSelected || ev.target !== document.body && ev.target !== hitbox) return;
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        if (root.RCRiHelper && typeof root.RCRiHelper.toggle === 'function') {
          root.RCRiHelper.toggle(hitbox);
        }
      } else if (ev.key === 'Escape') {
        setSelected(false);
      }
    });

    // Capture-phase fallback: open Ri menu on right-click even if a transparent wrapper sits above .ri-hitbox,
    // and suppress the desktop context menu (including "Sort").
    document.addEventListener('contextmenu', function (ev) {
      if (!hitbox || hitbox.hidden || !ev) return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      if (isBlockedByUiForMascot(ev.target, '#ri-hitbox')) {
        return;
      }
      var r = hitbox.getBoundingClientRect();
      var pad = 10;
      if (ev.clientX >= r.left - pad && ev.clientX <= r.right + pad && ev.clientY >= r.top - pad && ev.clientY <= r.bottom + pad) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        document.querySelectorAll('.context-menu').forEach(function (menu) {
          menu.hidden = true;
        });
        if (root.RCRiHelper && typeof root.RCRiHelper.toggle === 'function') {
          root.RCRiHelper.toggle(hitbox);
        }
        return;
      }
    }, true);

    // Capture-phase fallback: suppress the desktop context menu when right-clicking Memory (no popup menu).
    document.addEventListener('contextmenu', function (ev) {
      if (!memoryHitbox || memoryHitbox.hidden || !ev) return;
      if (document.body.classList.contains('rc-auth-screen-open')) return;
      if (isBlockedByUiForMascot(ev.target, '#ri-memory-hitbox')) {
        return;
      }
      var mr = memoryHitbox.getBoundingClientRect();
      var mpad = 10;
      if (ev.clientX >= mr.left - mpad && ev.clientX <= mr.right + mpad && ev.clientY >= mr.top - mpad && ev.clientY <= mr.bottom + mpad) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        document.querySelectorAll('.context-menu').forEach(function (menu) {
          menu.hidden = true;
        });
        if (root.RCRiHelper && typeof root.RCRiHelper.close === 'function') {
          root.RCRiHelper.close();
        }
      }
    }, true);

    root.addEventListener('resize', handleResize);
  }

  function resizeDesktopCanvas() {
    if (!desktopCanvas) return;
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    var w = root.innerWidth || 1024;
    var h = root.innerHeight || 768;
    desktopCanvas.width = Math.round(w * dpr);
    desktopCanvas.height = Math.round(h * dpr);
    desktopCanvas.style.width = w + 'px';
    desktopCanvas.style.height = h + 'px';
    if (desktopCtx) desktopCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (perchCanvas) {
      perchCanvas.width = Math.round(w * dpr);
      perchCanvas.height = Math.round(h * dpr);
      perchCanvas.style.width = w + 'px';
      perchCanvas.style.height = h + 'px';
      if (perchCtx) perchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function handleResize() {
    resizeDesktopCanvas();
    if (roamInitialized) {
      roamY = getFloorY();
      roamTargetY = roamY;
    }
    if (climbPhase === 'climbing' && route && climbMod) {
      var scale = render.getScale();
      var sw = sprites.WIDTH * scale;
      var sh = sprites.HEIGHT * scale;
      var vh = root.innerHeight || 768;
      route = climbMod.generateRoute({
        viewportWidth: root.innerWidth || 1024,
        viewportHeight: vh,
        spriteWidth: sw,
        spriteHeight: sh,
        side: route.side,
        startX: riX + sw / 2,
        startY: riY + sh * 0.43
      });
      buildClimbStepData(route, riX, riY, sw, sh, vh);
      holdIndex = 1;
      holdProgress = 0;
    }
    positionLoginCameo();
  }

  function setSelected(flag) {
    riSelected = Boolean(flag);
    if (hitbox) {
      hitbox.classList.toggle('is-selected', riSelected);
      hitbox.setAttribute('aria-pressed', riSelected ? 'true' : 'false');
    }
  }

  function isSelected() {
    return riSelected;
  }

  function stepWindowPerchPhysics(state, dx, dy, dt, isDragging) {
    if (!state) return state;
    var stepDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    if (stepDt > 0) {
      var instVx = Math.max(-2400, Math.min(2400, (Number(dx) || 0) / stepDt));
      var instVy = Math.max(-2400, Math.min(2400, (Number(dy) || 0) / stepDt));
      if (isDragging) {
        var blend = Math.min(1, stepDt * 14);
        state.winVx = (state.winVx || 0) + (instVx - (state.winVx || 0)) * blend;
        state.winVy = (state.winVy || 0) + (instVy - (state.winVy || 0)) * blend;
      } else {
        var decay = Math.max(0, 1 - stepDt * 9);
        state.winVx = (state.winVx || 0) * decay;
        state.winVy = (state.winVy || 0) * decay;
      }
    }
    state.dragging = Boolean(isDragging);

    // Allow arms to swing up to 30 degrees above horizontal (120 degrees from straight down)
    var MAX_ARM_ANGLE = (120 * Math.PI) / 180;
    // Dragging the window right gives a negative kick so arms trail left (and vice versa)
    var kick = Math.max(-MAX_ARM_ANGLE, Math.min(MAX_ARM_ANGLE, -(state.winVx || 0) * 0.0022));
    var vyInfluence = Math.max(-0.25, Math.min(0.25, (state.winVy || 0) * 0.0003));

    var bodyV = (state.bodyV || 0) + ((kick * 0.28 - (state.bodyTilt || 0)) * 22 - (state.bodyV || 0) * 5.0) * stepDt;
    var bodyTilt = Math.max(-0.28, Math.min(0.28, (state.bodyTilt || 0) + bodyV * stepDt));
    state.bodyV = bodyV;
    state.bodyTilt = bodyTilt;

    // Slight stiffness/damping asymmetry between left & right arms gives a natural loose shoulder swing
    var lTarget = kick + vyInfluence;
    var lArmV = (state.lArmV || 0) + ((lTarget - (state.lArmA || 0)) * 16 - (state.lArmV || 0) * 2.6) * stepDt;
    var lArmA = Math.max(-MAX_ARM_ANGLE, Math.min(MAX_ARM_ANGLE, (state.lArmA || 0) + lArmV * stepDt));
    state.lArmV = lArmV;
    state.lArmA = lArmA;

    var rTarget = kick * 1.08 - vyInfluence * 0.8;
    var rArmV = (state.rArmV || 0) + ((rTarget - (state.rArmA || 0)) * 14.5 - (state.rArmV || 0) * 2.4) * stepDt;
    var rArmA = Math.max(-MAX_ARM_ANGLE, Math.min(MAX_ARM_ANGLE, (state.rArmA || 0) + rArmV * stepDt));
    state.rArmV = rArmV;
    state.rArmA = rArmA;

    return state;
  }

  function syncHitbox(x, y, scale, visible, heightOverride) {
    if (!hitbox) return;
    if (!visible) {
      hitbox.hidden = true;
      setSelected(false);
      return;
    }
    hitbox.hidden = false;
    hitbox.style.left = Math.round(x) + 'px';
    hitbox.style.top = Math.round(y) + 'px';
    hitbox.style.width = Math.round(sprites.WIDTH * scale) + 'px';
    var h = typeof heightOverride === 'number' ? heightOverride : (sprites.HEIGHT * scale);
    hitbox.style.height = Math.round(h) + 'px';
  }

  function clearDesktopCanvas() {
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    if (desktopCtx && desktopCanvas) {
      desktopCtx.clearRect(0, 0, vw, vh);
    }
    if (perchCtx && perchCanvas) {
      perchCtx.clearRect(0, 0, vw, vh);
    }
  }

  // Normalized hand/foot contact points for BODY_CLIMB_BACK_A and BODY_CLIMB_BACK_B
  // (24x32 sprite: 13 head rows + 19 body rows).
  var CLIMB_LIMBS_A = [
    { x: 2.0 / 24, y: 13.8 / 32 },  // left hand (high)
    { x: 20.5 / 24, y: 17.8 / 32 }, // right hand (low)
    { x: 3.8 / 24, y: 30.0 / 32 },  // left foot
    { x: 16.8 / 24, y: 30.0 / 32 }  // right foot
  ];
  var CLIMB_LIMBS_B = [
    { x: 3.5 / 24, y: 17.8 / 32 },  // left hand (low)
    { x: 21.5 / 24, y: 13.8 / 32 }, // right hand (high)
    { x: 5.8 / 24, y: 30.0 / 32 },  // left foot
    { x: 18.8 / 24, y: 30.0 / 32 }  // right foot
  ];

  function buildClimbStepData(baseRoute, startX, startY, sw, sh, vh) {
    var flipX = baseRoute.side === 'left';
    var vw = root.innerWidth || 1024;
    var holdTypes = (climbMod && climbMod.HOLD_TYPES) || ['jug', 'crimp', 'sloper', 'pinch', 'pocket'];
    var holdColors = (climbMod && climbMod.HOLD_COLORS) || [{ base: '#e04f5f' }];
    var topY = Math.max(12, Math.round(sh * 0.2));
    var span = Math.max(80, startY - topY);
    var stepCount = Math.max(4, Math.min(8, Math.round(span / (sh * 0.62)) + 1));
    var stepDy = span / Math.max(1, stepCount - 1);
    var steps = [];
    var wallHolds = [];

    for (var s = 0; s < stepCount; s++) {
      var isB = s % 2 === 1;
      var limbs = isB ? CLIMB_LIMBS_B : CLIMB_LIMBS_A;
      var jitterX = s === 0 ? 0 : Math.round((Math.random() - 0.5) * sw * 0.22);
      var sx = Math.max(0, Math.min(vw - sw, startX + jitterX));
      var sy = Math.max(topY, Math.min(getFloorY(), Math.round(startY - s * stepDy)));
      var stepHoldIndices = [];

      for (var l = 0; l < limbs.length; l++) {
        var nx = flipX ? (1 - limbs[l].x) : limbs[l].x;
        var hx = Math.round(sx + nx * sw);
        var hy = Math.round(sy + limbs[l].y * sh);
        var hIdx = wallHolds.length;
        wallHolds.push({
          x: hx,
          y: hy,
          size: 2,
          type: holdTypes[(s * 4 + l) % holdTypes.length],
          colorIdx: (s + l) % holdColors.length,
          flip: flipX ? (l % 2 === 1) : (l % 2 === 0),
          alpha: s <= 1 ? 1 : 0,
          stepIndex: s
        });
        stepHoldIndices.push(hIdx);
      }

      steps.push({
        x: sx,
        y: sy,
        isB: isB,
        holdIndices: stepHoldIndices
      });
    }

    baseRoute.steps = steps;
    baseRoute.wallHolds = wallHolds;
  }

  function startClimb() {
    if (!desktopActive || !sprites || !render || !climbMod) return;
    ensureDesktopLayer();
    kissSession = null;
    presentSession = null;
    if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.hide === 'function') {
      root.RCRiNuggetChat.hide();
    }
    // Clear any stale watchdog timer before starting a fresh climb
    if (scheduler && typeof scheduler.finishClimb === 'function' && scheduler.isClimbing()) {
      scheduler.finishClimb();
    }
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var sh = sprites.HEIGHT * scale;
    var vh = root.innerHeight || 768;
    // Start climbing directly from Ri's exact current position (no jumping/teleporting!)
    var curX = roamInitialized ? roamX : Math.max(16, (root.innerWidth || 1024) - sw - 48);
    var curY = roamInitialized ? roamY : getFloorY();
    route = climbMod.generateRoute({
      viewportWidth: root.innerWidth || 1024,
      viewportHeight: vh,
      spriteWidth: sw,
      spriteHeight: sh,
      startX: curX + sw / 2,
      startY: curY + sh * 0.38
    });
    buildClimbStepData(route, curX, curY, sw, sh, vh);
    holdIndex = 0;
    holdProgress = 0;
    climbEvent = 'none';
    climbEventTimer = 0.45;
    climbPoseHoldTimer = 0.32;
    climbWavedOnce = false;
    climbPhase = 'turnIn';
    riX = curX;
    riY = curY;
    climbOriginX = curX;
    climbFallVy = 0;
    climbFallVx = 0;
    climbBounces = 0;
    riDepth = 0.06;
    swingAngle = 0;
    swingVel = 0;
    turnAngle = 0;
    dynoStart = null;
    render.startLoop(stepDesktop);
  }

  function getFloorY() {
    var scale = render ? render.getScale() : 3;
    var sh = sprites ? sprites.HEIGHT * scale : 96;
    var vh = root.innerHeight || 768;
    var bottomOffset = 38;
    var dock = document.querySelector('.mobile-dock:not(.phone-sim-dock)');
    var dr = dock ? dock.getBoundingClientRect() : null;
    if (dr && dr.height > 0 && dr.top > 0 && dr.top < vh) {
      bottomOffset = Math.ceil(vh - dr.top);
    } else {
      var taskbar = document.getElementById('retro-taskbar');
      var tr = taskbar ? taskbar.getBoundingClientRect() : null;
      if (tr && tr.height > 0 && tr.top > 0 && tr.top < vh) {
        bottomOffset = Math.ceil(vh - tr.top);
      }
    }
    // Offset by 1 sprite row to account for the transparent bottom row under Ri's/dogs' feet.
    return Math.max(48, vh - sh - bottomOffset + scale);
  }

  function pickRoamTarget() {
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var vw = root.innerWidth || 1024;
    var minX = 16;
    var maxX = Math.max(minX, vw - sw - 16);
    roamTargetX = Math.round(minX + Math.random() * (maxX - minX));
    roamTargetY = getFloorY();
  }

  function ensureRoaming() {
    if (!desktopActive || !sprites || !render || currentMode === 'off') return;
    ensureDesktopLayer();
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var vw = root.innerWidth || 1024;
    if (!roamInitialized) {
      roamInitialized = true;
      roamX = Math.max(16, vw - sw - 48);
      roamY = getFloorY();
      roamFacingLeft = true;
      pickRoamTarget();
      roamPauseTimer = 0.8;
      roamAnim = 'wave';
    } else {
      roamY = getFloorY();
    }
    if (render.prefersReducedMotion()) {
      // Static clickable pose in bottom-right corner
      clearDesktopCanvas();
      var rmSpin = hasSpinnerHead();
      stepAndDrawCustomNpcs(roamX, roamY, scale, sw, 0, true);
      if (dogsMod && dogsState) {
        dogsMod.step(dogsState, { x: roamX, y: roamY, floorY: roamY, sw: sw, vw: vw, scale: scale, isClimbing: false, npc: buildNpcContext(scale) }, 0);
        dogsMod.draw(desktopCtx, dogsState, scale, { isClimbing: false });
      }
      stepAndDrawMemory(roamX, roamY, scale, sw, false, 0, true);
      render.drawFrame(
        desktopCtx,
        sprites.ANIMATIONS.idle[0],
        roamX,
        roamY,
        scale,
        false,
        1,
        rmSpin ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
      );
      syncHitbox(roamX, roamY, scale, true);
      return;
    }
    render.startLoop(stepDesktop);
  }

  function endClimb() {
    climbPhase = 'idle';
    route = null;
    climbEvent = 'none';
    if (currentMode === 'off') {
      syncHitbox(0, 0, 1, false);
      if (!pointState) {
        clearDesktopCanvas();
        if (render) render.stopLoop(stepDesktop);
      }
    } else if (!pointState) {
      ensureRoaming();
    }
    if (scheduler) scheduler.finishClimb();
  }

  function resolveRagdollPickup(prev, pos, pointer, size) {
    var wasMidToss = Boolean(prev && (prev.mode === 'fall' || prev.mode === 'recover' || prev.mode === 'drag'));
    var startX;
    var startY;
    if (wasMidToss) {
      startX = prev.x;
      startY = prev.y;
    } else if (pos.isClimbing) {
      startX = pos.riX;
      startY = pos.riY;
    } else if (pos.karaoke) {
      startX = pos.karaoke.x;
      startY = pos.karaoke.y;
    } else if (pos.point) {
      startX = pos.point.x;
      startY = pos.point.y;
    } else if (pos.windowPerch) {
      startX = pos.windowPerch.x;
      startY = pos.windowPerch.y;
    } else {
      startX = pos.roamX;
      startY = pos.roamY;
    }
    var sw = Math.max(1, size.sw || 72);
    var sh = Math.max(1, size.sh || 96);
    var grabOffX = Math.max(0, Math.min(sw, pointer.clientX - startX));
    var grabOffY = Math.max(0, Math.min(sh, pointer.clientY - startY));
    var defaultLimbs = [
      { a: -0.9, v: 0, bias: -1.1 }, // left arm
      { a: 0.9, v: 0, bias: 1.1 },   // right arm
      { a: -0.35, v: 0, bias: -0.4 },// left leg
      { a: 0.35, v: 0, bias: 0.4 }   // right leg
    ];
    var limbs = defaultLimbs;
    if (wasMidToss && Array.isArray(prev.limbs) && prev.limbs.length === 4) {
      limbs = prev.limbs.map(function (l) {
        return { a: l.a, v: l.v, bias: l.bias };
      });
    }
    return {
      mode: wasMidToss ? 'drag' : 'pending',
      pointerId: pointer.pointerId,
      downX: pointer.clientX,
      downY: pointer.clientY,
      grabOffX: grabOffX,
      grabOffY: grabOffY,
      x: startX,
      y: startY,
      lastX: startX,
      lastY: startY,
      vx: 0,
      vy: 0,
      bodyA: wasMidToss ? (prev.bodyA || 0) : 0,
      bodyV: wasMidToss ? (prev.bodyV || 0) : 0,
      limbs: limbs,
      bounces: 0,
      recoverTimer: 0
    };
  }

  function getThrowPhysics(mobile) {
    if (mobile) {
      return { maxVx: 1200, maxVy: 600, vxGain: 0.9, vyGain: 0.5, wallBounce: 0.9 };
    }
    return { maxVx: 900, maxVy: 600, vxGain: 0.7, vyGain: 0.5, wallBounce: 0.6 };
  }

  function predictThrowDistance(opts) {
    if (!opts) return 0;
    var x = Number(opts.x) || 0;
    var y = Number(opts.y) || 0;
    var vx = Number(opts.vx) || 0;
    var vy = Number(opts.vy) || 0;
    var sw = Number(opts.sw) || 72;
    var vw = Number(opts.vw) || 1024;
    var floorY = Number(opts.floorY) || 0;
    var wallBounce = typeof opts.wallBounce === 'number' ? opts.wallBounce : 0.6;
    var dt = typeof opts.dt === 'number' && opts.dt > 0 ? opts.dt : (1 / 60);
    var maxFrames = typeof opts.maxFrames === 'number' && opts.maxFrames > 0 ? opts.maxFrames : 6000;
    var bounces = 0;
    var segmentStartX = x + sw / 2;
    var accumulatedDistance = 0;

    for (var frame = 0; frame < maxFrames; frame++) {
      var rdt = bounces > 0 ? dt * 1.4 : dt;
      vy += 1500 * rdt;
      x += vx * rdt;
      y += vy * rdt;
      if (x < 8) {
        x = 8;
        vx = Math.abs(vx) * wallBounce;
        var leftHitX = 8 + sw / 2;
        accumulatedDistance += Math.abs(leftHitX - segmentStartX);
        segmentStartX = leftHitX;
      }
      if (x > vw - sw - 8) {
        x = vw - sw - 8;
        vx = -Math.abs(vx) * wallBounce;
        var rightHitX = vw - sw - 8 + sw / 2;
        accumulatedDistance += Math.abs(rightHitX - segmentStartX);
        segmentStartX = rightHitX;
      }
      if (y >= floorY) {
        y = floorY;
        var impactVy = Math.abs(vy);
        if (bounces < 4 && impactVy > 95) {
          bounces += 1;
          vy = -impactVy * 0.54;
          vx *= 0.8;
        } else {
          accumulatedDistance += Math.abs((x + sw / 2) - segmentStartX);
          return accumulatedDistance;
        }
      }
    }
    return accumulatedDistance + Math.abs((x + sw / 2) - segmentStartX);
  }

  function createThrowTracker(startX, startY, bestBefore) {
    var recordToBeat = Math.max(0, Number(bestBefore) || 0);
    return {
      active: true,
      recordToBeat: recordToBeat,
      segmentStartX: startX,
      accumulatedDistance: 0,
      currentSegmentDistance: 0,
      totalDistance: 0,
      isBeatingRecord: false,
      predictedRecord: false,
      predictedDistance: 0,
      segments: [],
      currentPoints: [{ x: startX, y: startY }],
      x: startX,
      y: startY
    };
  }

  function appendThrowPoint(points, x, y, minDist) {
    var last = points.length > 0 ? points[points.length - 1] : null;
    if (last && Math.hypot(x - last.x, y - last.y) < minDist) return;
    points.push({ x: x, y: y });
  }

  function updateThrowTracker(tracker, x, y) {
    if (!tracker || !tracker.active) return tracker;
    tracker.x = x;
    tracker.y = y;
    tracker.currentSegmentDistance = Math.abs(x - tracker.segmentStartX);
    tracker.totalDistance = tracker.accumulatedDistance + tracker.currentSegmentDistance;
    tracker.isBeatingRecord = tracker.totalDistance > tracker.recordToBeat && tracker.totalDistance >= 1;
    appendThrowPoint(tracker.currentPoints, x, y, 4);
    return tracker;
  }

  function recordThrowWallHit(tracker, wallX, y, wallSide) {
    if (!tracker || !tracker.active) return tracker;
    var segDist = Math.abs(wallX - tracker.segmentStartX);
    appendThrowPoint(tracker.currentPoints, wallX, y, 0.01);
    if (segDist > 0) {
      tracker.segments.push({
        startX: tracker.segmentStartX,
        endX: wallX,
        distance: segDist,
        wall: wallSide || null,
        points: tracker.currentPoints
      });
      tracker.accumulatedDistance += segDist;
    }
    tracker.segmentStartX = wallX;
    tracker.currentSegmentDistance = 0;
    tracker.totalDistance = tracker.accumulatedDistance;
    tracker.currentPoints = [{ x: wallX, y: y }];
    tracker.x = wallX;
    tracker.y = y;
    tracker.isBeatingRecord = tracker.totalDistance > tracker.recordToBeat && tracker.totalDistance >= 1;
    return tracker;
  }

  function finalizeThrowTracker(tracker) {
    if (!tracker) return 0;
    appendThrowPoint(tracker.currentPoints, tracker.x, tracker.y, 0.01);
    tracker.active = false;
    return tracker.isBeatingRecord ? tracker.totalDistance : tracker.recordToBeat;
  }

  function emitThrowCompleted(distance) {
    var rounded = Math.round(Number(distance) || 0);
    if (rounded < 1) return;
    if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      root.dispatchEvent(new CustomEvent('carnsi:ri-throw', { detail: { distance: rounded } }));
    }
  }

  function commitAndClearActiveThrow() {
    if (throwTracker && throwTracker.active) {
      var finalDist = throwTracker.totalDistance;
      var newBest = finalizeThrowTracker(throwTracker);
      if (throwTracker.isBeatingRecord) {
        bestThrowDistance = newBest;
        writeBestThrowDistance(bestThrowDistance);
      }
      emitThrowCompleted(finalDist);
    }
    throwTracker = null;
  }

  function getThrowTheme() {
    var fallback = {
      surface: 'rgba(18, 12, 30, 0.90)',
      bg: '#120c1e',
      text: '#f8fafc',
      muted: '#cbd5e1',
      border: '#ffd166',
      accent: '#ffd166',
      accent2: '#5ce1e6',
      fontMono: 'monospace',
      radius: 0
    };
    try {
      if (typeof getComputedStyle === 'function' && typeof document !== 'undefined' && document.documentElement) {
        var cs = getComputedStyle(document.documentElement);
        var read = function (name, def) {
          var v = (cs.getPropertyValue(name) || '').trim();
          return v || def;
        };
        var rawRadius = (cs.getPropertyValue('--d-radius') || '').trim();
        var parsedRadius = rawRadius ? parseFloat(rawRadius) : 0;
        return {
          surface: read('--d-surface', fallback.surface),
          bg: read('--d-bg', fallback.bg),
          text: read('--d-text', fallback.text),
          muted: read('--d-muted', fallback.muted),
          border: read('--d-border', fallback.border),
          accent: read('--d-accent', fallback.accent),
          accent2: read('--d-accent2', fallback.accent2),
          fontMono: read('--d-font-mono', fallback.fontMono),
          radius: Number.isFinite(parsedRadius) && parsedRadius > 0 ? Math.min(12, parsedRadius) : 0
        };
      }
    } catch (_e) { /* ignore */ }
    return fallback;
  }

  function drawThrowPill(ctx, text, cx, cy, vw, vh, opts) {
    var o = opts || {};
    var theme = o.theme || getThrowTheme();
    var padX = o.padX || 6;
    var font = o.font || ('bold 11px ' + theme.fontMono);
    ctx.font = font;
    var tw = ctx.measureText(text).width;
    var bw = Math.ceil(tw + padX * 2);
    var bh = o.height || 18;
    var bx = Math.max(6, Math.min(vw - bw - 6, Math.round(cx - bw / 2)));
    var by = Math.max(6, Math.min(vh - bh - 34, Math.round(cy - bh / 2)));
    var radius = typeof o.radius === 'number' ? o.radius : theme.radius;
    ctx.fillStyle = o.bg || theme.surface;
    ctx.strokeStyle = o.border || theme.border;
    ctx.lineWidth = radius > 0 ? 1 : 1.5;
    ctx.beginPath();
    if (radius > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, bw, bh, Math.min(radius, 6));
    } else {
      ctx.rect(bx, by, bw, bh);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = o.color || theme.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + bh / 2 + 0.5);
  }

  function drawThrowPolyline(ctx, points, color, outlineColor) {
    if (!points || points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = outlineColor || 'rgba(18, 12, 30, 0.72)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function getPolylineMidpoint(points) {
    if (!points || points.length === 0) return null;
    if (points.length === 1) return points[0];
    return points[Math.floor(points.length / 2)];
  }

  function drawThrowMeasure(ctx, tracker, alpha, vw, vh) {
    if (!ctx || !tracker || (!tracker.isBeatingRecord && !tracker.predictedRecord) || alpha <= 0.01) return;
    var theme = getThrowTheme();
    var segColors = [theme.accent, theme.accent2, theme.text, theme.muted];
    var viewW = vw || (root.innerWidth || 1024);
    var viewH = vh || (root.innerHeight || 768);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    for (var i = 0; i < tracker.segments.length; i++) {
      var seg = tracker.segments[i];
      var sCol = segColors[i % segColors.length];
      drawThrowPolyline(ctx, seg.points, sCol, theme.surface);
      var mid = getPolylineMidpoint(seg.points);
      if (mid && seg.distance >= 1) {
        drawThrowPill(ctx, Math.round(seg.distance) + ' px', mid.x, mid.y - 16, viewW, viewH, {
          theme: theme,
          color: sCol,
          border: sCol,
          font: 'bold 10px ' + theme.fontMono,
          height: 16
        });
      }
      var endPt = seg.points && seg.points.length > 0 ? seg.points[seg.points.length - 1] : null;
      if (endPt) {
        ctx.save();
        ctx.translate(endPt.x, endPt.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = sCol;
        ctx.strokeStyle = theme.surface;
        ctx.lineWidth = 1.5;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeRect(-5, -5, 10, 10);
        ctx.restore();
      }
    }

    var curColor = segColors[tracker.segments.length % segColors.length];
    drawThrowPolyline(ctx, tracker.currentPoints, curColor, theme.surface);
    if (tracker.segments.length > 0 && tracker.currentSegmentDistance >= 1) {
      var curMid = getPolylineMidpoint(tracker.currentPoints);
      if (curMid) {
        drawThrowPill(ctx, Math.round(tracker.currentSegmentDistance) + ' px', curMid.x, curMid.y - 16, viewW, viewH, {
          theme: theme,
          color: curColor,
          border: curColor,
          font: 'bold 10px ' + theme.fontMono,
          height: 16
        });
      }
    }

    // Start dot at throw origin
    var origin = tracker.segments.length > 0 && tracker.segments[0].points.length > 0
      ? tracker.segments[0].points[0]
      : (tracker.currentPoints.length > 0 ? tracker.currentPoints[0] : null);
    if (origin) {
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = theme.accent;
      ctx.strokeStyle = theme.surface;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }

    // Floating badge near Ri with total and optional per-part breakdown
    var headerLabel = tracker.isBeatingRecord ? 'NEW BEST  ' : 'RECORD PACE  ';
    var headerText = headerLabel + Math.round(tracker.totalDistance) + ' px';
    var partsText = '';
    if (tracker.segments.length > 0) {
      var parts = [];
      for (var p = 0; p < tracker.segments.length; p++) {
        parts.push(Math.round(tracker.segments[p].distance));
      }
      if (Math.round(tracker.currentSegmentDistance) > 0) {
        parts.push(Math.round(tracker.currentSegmentDistance));
      }
      if (parts.length > 1) {
        partsText = parts.join(' + ') + ' px';
      }
    }
    var badgeX = tracker.x;
    var badgeY = tracker.y - 62;
    var headerFont = 'bold 12px ' + theme.fontMono;
    var partsFont = '10px ' + theme.fontMono;
    ctx.font = headerFont;
    var w1 = ctx.measureText(headerText).width;
    var w2 = 0;
    if (partsText) {
      ctx.font = partsFont;
      w2 = ctx.measureText(partsText).width;
    }
    var bw = Math.ceil(Math.max(w1, w2) + 18);
    var bh = partsText ? 34 : 22;
    var bx = Math.max(8, Math.min(viewW - bw - 8, Math.round(badgeX - bw / 2)));
    var by = Math.max(8, Math.min(viewH - bh - 34, Math.round(badgeY - bh / 2)));
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = theme.radius > 0 ? 1.5 : 2;
    ctx.beginPath();
    if (theme.radius > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, bw, bh, Math.min(theme.radius, 8));
    } else {
      ctx.rect(bx, by, bw, bh);
    }
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = headerFont;
    ctx.fillStyle = theme.accent;
    ctx.fillText(headerText, bx + bw / 2, by + (partsText ? 12 : bh / 2 + 0.5));
    if (partsText) {
      ctx.font = partsFont;
      ctx.fillStyle = theme.text;
      ctx.fillText(partsText, bx + bw / 2, by + 25);
    }

    ctx.restore();
  }

  function startRagdollPointerDown(ev, viaFallback) {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    if (!hitbox || hitbox.hidden) return;
    var scale = render ? render.getScale() : 3;
    var sw = sprites ? sprites.WIDTH * scale : 72;
    var sh = sprites ? sprites.HEIGHT * scale : 96;
    ragdollState = resolveRagdollPickup(
      ragdollState,
      {
        isClimbing: climbPhase !== 'idle' && Boolean(route),
        riX: riX,
        riY: riY,
        karaoke: karaokeSession,
        point: pointState,
        windowPerch: windowPerchState,
        roamX: roamX,
        roamY: roamY
      },
      { pointerId: ev.pointerId, clientX: ev.clientX, clientY: ev.clientY },
      { sw: sw, sh: sh }
    );
    if (viaFallback) {
      ragdollState.viaFallback = true;
    }
    if (ragdollState.mode === 'drag') {
      commitAndClearActiveThrow();
      throwFade = null;
      suppressNextHitboxClick = true;
      dismissKaraoke();
      kissSession = null;
      presentSession = null;
      pendingAction = null;
      pointState = null;
      if (windowPerchState) {
        dismissedWindowPerch = createDismissedWindowPerch(windowPerchState);
        windowPerchState = null;
        windowPerchSuppressUntil = 0;
      }
      syncAppInteractionLayer();
      document.body.classList.add('ri-dragging-mascot');
      if (hitbox) hitbox.classList.add('is-dragging');
      if (root.RCRiHelper && typeof root.RCRiHelper.close === 'function') {
        root.RCRiHelper.close();
      }
      roamX = ragdollState.x;
      roamInitialized = true;
      syncHitbox(ragdollState.x, ragdollState.y, scale, true);
      if (render) render.startLoop(stepDesktop);
    }
  }

  function moveRagdollPointer(ev) {
    if (!ragdollState || ev.pointerId !== ragdollState.pointerId) return;
    if (ragdollState.mode === 'pending') {
      if (Math.hypot(ev.clientX - ragdollState.downX, ev.clientY - ragdollState.downY) < 6) return;
      commitAndClearActiveThrow();
      throwFade = null;
      ragdollState.mode = 'drag';
      suppressNextHitboxClick = true;
      dismissKaraoke();
      kissSession = null;
      presentSession = null;
      pendingAction = null;
      pointState = null;
      if (windowPerchState) {
        dismissedWindowPerch = createDismissedWindowPerch(windowPerchState);
        windowPerchState = null;
        windowPerchSuppressUntil = 0;
      }
      syncAppInteractionLayer();
      document.body.classList.add('ri-dragging-mascot');
      if (climbPhase !== 'idle') {
        climbPhase = 'idle';
        route = null;
        if (scheduler) scheduler.finishClimb();
      }
      if (hitbox) hitbox.classList.add('is-dragging');
      if (root.RCRiHelper && typeof root.RCRiHelper.close === 'function') {
        root.RCRiHelper.close();
      }
      if (render) render.startLoop(stepDesktop);
    }
    if (ragdollState.mode !== 'drag') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    var scale = render ? render.getScale() : 3;
    var sw = sprites.WIDTH * scale;
    var sh = sprites.HEIGHT * scale;
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var nx = Math.max(0, Math.min(vw - sw, ev.clientX - ragdollState.grabOffX));
    var ny = Math.max(0, Math.min(vh - sh - 28, ev.clientY - ragdollState.grabOffY));
    ragdollState.x = nx;
    ragdollState.y = ny;
    roamX = nx;
    roamInitialized = true;
    syncHitbox(nx, ny, scale, true);
  }

  function endRagdollPointer(ev) {
    if (!ragdollState || (ev && ev.pointerId !== ragdollState.pointerId)) return;
    document.body.classList.remove('ri-dragging-mascot');
    if (hitbox) hitbox.classList.remove('is-dragging');
    if (ragdollState.mode === 'pending') {
      var wasFallback = Boolean(ragdollState.viaFallback);
      ragdollState = null;
      if (wasFallback && isMobileViewport() && !document.body.classList.contains('rc-auth-screen-open')) {
        if (root.RCRiHelper && typeof root.RCRiHelper.toggle === 'function') {
          root.RCRiHelper.toggle(hitbox);
        }
      }
      return;
    }
    if (ragdollState.mode === 'drag') {
      ragdollState.mode = 'fall';
      ragdollState.pointerId = null;
      // Keep velocity from drag for a fun toss!
      var throwPhys = getThrowPhysics(isMobileViewport());
      ragdollState.vx = Math.max(-throwPhys.maxVx, Math.min(throwPhys.maxVx, ragdollState.vx * throwPhys.vxGain));
      ragdollState.vy = Math.max(-throwPhys.maxVy, Math.min(throwPhys.maxVy, ragdollState.vy * throwPhys.vyGain));
      var throwScale = render ? render.getScale() : 3;
      var throwSw = sprites ? sprites.WIDTH * throwScale : 72;
      var throwSh = sprites ? sprites.HEIGHT * throwScale : 96;
      var predictedDist = predictThrowDistance({
        x: ragdollState.x,
        y: ragdollState.y,
        vx: ragdollState.vx,
        vy: ragdollState.vy,
        sw: throwSw,
        vw: root.innerWidth || 1024,
        floorY: getFloorY(),
        wallBounce: throwPhys.wallBounce
      });
      throwTracker = createThrowTracker(
        ragdollState.x + throwSw / 2,
        ragdollState.y + throwSh / 2,
        bestThrowDistance
      );
      if (predictedDist > throwTracker.recordToBeat && predictedDist >= 1) {
        throwTracker.predictedDistance = predictedDist;
        throwTracker.predictedRecord = true;
      }
      setTimeout(function () { suppressNextHitboxClick = false; }, 120);
    }
  }

  function stepRagdoll(dt) {
    // Speed up ground bounces by 140%, and final leg-settle recovery by 5x
    var rdt = dt;
    if (ragdollState && ragdollState.mode === 'recover') {
      rdt = dt * 5.0;
    } else if (ragdollState && ragdollState.mode === 'fall' && ragdollState.bounces > 0) {
      rdt = dt * 1.4;
    }
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var sh = sprites.HEIGHT * scale;
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var floorY = getFloorY();

    if (ragdollState.mode === 'drag') {
      var safeDt = Math.max(0.008, dt);
      var newVx = (ragdollState.x - ragdollState.lastX) / safeDt;
      var newVy = (ragdollState.y - ragdollState.lastY) / safeDt;
      ragdollState.vx = ragdollState.vx * 0.5 + newVx * 0.5;
      ragdollState.vy = ragdollState.vy * 0.5 + newVy * 0.5;
      ragdollState.lastX = ragdollState.x;
      ragdollState.lastY = ragdollState.y;
    } else if (ragdollState.mode === 'fall') {
      ragdollState.vy += 1500 * rdt; // gravity
      ragdollState.x += ragdollState.vx * rdt;
      ragdollState.y += ragdollState.vy * rdt;
      var wallBounce = getThrowPhysics(isMobileViewport()).wallBounce;
      if (ragdollState.x < 8) {
        ragdollState.x = 8;
        ragdollState.vx = Math.abs(ragdollState.vx) * wallBounce;
        ragdollState.bodyV += 4.2;
        if (throwTracker && throwTracker.active) {
          recordThrowWallHit(throwTracker, 8 + sw / 2, ragdollState.y + sh / 2, 'left');
        }
      }
      if (ragdollState.x > vw - sw - 8) {
        ragdollState.x = vw - sw - 8;
        ragdollState.vx = -Math.abs(ragdollState.vx) * wallBounce;
        ragdollState.bodyV -= 4.2;
        if (throwTracker && throwTracker.active) {
          recordThrowWallHit(throwTracker, vw - sw - 8 + sw / 2, ragdollState.y + sh / 2, 'right');
        }
      }
      var settledThisFrame = false;
      if (ragdollState.y >= floorY) {
        ragdollState.y = floorY;
        var impactVy = Math.abs(ragdollState.vy);
        if (ragdollState.bounces < 4 && impactVy > 95) {
          ragdollState.bounces += 1;
          ragdollState.vy = -impactVy * 0.54; // lively elastic ground bounce
          ragdollState.vx *= 0.8;
          // Kick limbs & spin torso on each bounce impact
          ragdollState.bodyV += (ragdollState.bounces % 2 === 1 ? 1 : -1) * Math.min(8, impactVy * 0.014);
          for (var bi = 0; bi < ragdollState.limbs.length; bi++) {
            ragdollState.limbs[bi].v += (bi % 2 === 0 ? -1 : 1) * (4 + impactVy * 0.008);
          }
        } else {
          // Settled on the ground — transition to a slower get-up recovery
          settledThisFrame = true;
          if (throwTracker && throwTracker.active) {
            updateThrowTracker(throwTracker, ragdollState.x + sw / 2, ragdollState.y + sh / 2);
            var finalDist = throwTracker.totalDistance;
            var finalBest = finalizeThrowTracker(throwTracker);
            if (throwTracker.isBeatingRecord) {
              bestThrowDistance = finalBest;
              writeBestThrowDistance(bestThrowDistance);
              throwFade = { tracker: throwTracker, alpha: 1, hold: 1.0, duration: 1.2 };
            }
            emitThrowCompleted(finalDist);
            throwTracker = null;
          }
          ragdollState.mode = 'recover';
          ragdollState.recoverTimer = 1.65;
          ragdollState.vx = 0;
          ragdollState.vy = 0;
        }
      }
      if (!settledThisFrame && throwTracker && throwTracker.active) {
        updateThrowTracker(throwTracker, ragdollState.x + sw / 2, ragdollState.y + sh / 2);
      }
    } else if (ragdollState.mode === 'recover') {
      // Slowly wobble/settle up from the ground (140% sped up via rdt)
      ragdollState.recoverTimer -= rdt;
      ragdollState.bodyA += (0 - ragdollState.bodyA) * Math.min(1, rdt * 2.4);
      ragdollState.bodyV *= Math.max(0, 1 - rdt * 5);
      for (var ri = 0; ri < ragdollState.limbs.length; ri++) {
        var rL = ragdollState.limbs[ri];
        var restA = ri < 2 ? (ri === 0 ? -0.25 : 0.25) : 0;
        rL.a += (restA - rL.a) * Math.min(1, rdt * 2.8);
        rL.v *= Math.max(0, 1 - rdt * 5);
      }
      if (ragdollState.recoverTimer <= 0) {
        roamX = ragdollState.x;
        roamY = floorY;
        roamInitialized = true;
        roamPauseTimer = 0.85;
        roamAnim = 'shake';
        ragdollState = null;
        var nextAction = pendingAction;
        pendingAction = null;
        if (nextAction === 'karaoke' && root.RCRiKaraoke) {
          beginKaraokeSession(roamX, roamY);
        } else if (nextAction === 'climb') {
          startClimb();
        }
        return;
      }
    }

    if (ragdollState.mode !== 'recover') {
      // Drive torso pendulum from horizontal acceleration/velocity
      var bodyTorque = -ragdollState.bodyA * 20 - ragdollState.bodyV * 4.2 + (ragdollState.vx * -0.008);
      ragdollState.bodyV += bodyTorque * rdt;
      ragdollState.bodyA = Math.max(-1.35, Math.min(1.35, ragdollState.bodyA + ragdollState.bodyV * rdt));

      // Flail all 4 limbs wildly under velocity + spring-damping + chaotic wiggle
      var speedMag = Math.hypot(ragdollState.vx, ragdollState.vy);
      for (var i = 0; i < ragdollState.limbs.length; i++) {
        var L = ragdollState.limbs[i];
        var wobble = Math.sin(auraPhase * (11 + i * 2.7)) * (0.6 + Math.min(1.4, speedMag * 0.003));
        var target = L.bias + wobble - (ragdollState.vx * 0.0018);
        var k = i < 2 ? 22 : 18;
        var damp = i < 2 ? 2.6 : 3.2;
        L.v += ((target - L.a) * k - L.v * damp - ragdollState.bodyV * 1.4) * rdt;
        L.a = Math.max(-2.6, Math.min(2.6, L.a + L.v * rdt));
      }
    }

    var spinHead = hasSpinnerHead();
    if (render.drawRagdoll) {
      render.drawRagdoll(desktopCtx, ragdollState.x, ragdollState.y, scale, {
        bodyAngle: ragdollState.bodyA,
        lArmAngle: ragdollState.limbs[0].a,
        rArmAngle: ragdollState.limbs[1].a,
        lLegAngle: ragdollState.limbs[2].a,
        rLegAngle: ragdollState.limbs[3].a,
        spinnerHead: spinHead,
        spinnerPhase: auraPhase
      });
    } else {
      render.drawFrame(
        desktopCtx,
        sprites.ANIMATIONS.slip[0],
        ragdollState.x,
        ragdollState.y,
        scale,
        false,
        1,
        spinHead ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
      );
    }
    syncHitbox(ragdollState.x, ragdollState.y, scale, true);
  }

  function syncMemoryHitbox(scale, visible) {
    if (!memoryHitbox || !memoryMod || !memoryState) return;
    if (!visible || !memoryVisible || document.body.classList.contains('rc-auth-screen-open')) {
      memoryHitbox.hidden = true;
      return;
    }
    var b = memoryMod.getBounds(memoryState, scale);
    memoryHitbox.hidden = false;
    memoryHitbox.style.left = b.left + 'px';
    memoryHitbox.style.top = b.top + 'px';
    memoryHitbox.style.width = b.width + 'px';
    memoryHitbox.style.height = b.height + 'px';
  }

  function buildNpcContext(scale) {
    if (!memoryMod || !memoryState || !memoryVisible || document.body.classList.contains('rc-auth-screen-open')) {
      return { active: false };
    }
    var b = memoryMod.getBounds(memoryState, scale);
    return {
      active: true,
      x: b.left + b.width / 2,
      floorY: getFloorY(),
      w: b.width,
      h: b.height,
      mode: memoryState.mode,
      talking: Boolean(memoryState.talking),
      thinking: Boolean(memoryState.thinking),
      atDesk: memoryState.mode === 'work'
    };
  }

  function stepAndDrawMemory(riX, riY, scale, sw, isClimbing, dt, reduced) {
    if (!memoryMod || !memoryState || !memoryVisible) {
      syncMemoryHitbox(scale, false);
      return;
    }
    if (document.body.classList.contains('rc-auth-screen-open')) {
      if (root.RCRiMemoryChat && root.RCRiMemoryChat.isOpen && root.RCRiMemoryChat.isOpen()) {
        root.RCRiMemoryChat.clearSession();
      }
      syncMemoryHitbox(scale, false);
      return;
    }
    var vw = root.innerWidth || 1024;
    var floorY = getFloorY();
    var isFloating = Boolean(memoryDrag);

    // Gentle float-down physics after tossing Memory (no heavy free fall)
    if (memoryDrag && memoryDrag.mode === 'float') {
      var safeDt = Math.max(0, Math.min(0.08, dt || 0.016));
      var swMem = memoryMod.WIDTH * scale;
      // Soft feather-like gravity + strong air drag + gentle side drift
      memoryDrag.vy = Math.min(82, memoryDrag.vy + 155 * safeDt);
      memoryDrag.vx *= Math.pow(0.28, safeDt);
      memoryState.x = Math.max(4, Math.min(vw - swMem - 4, memoryState.x + (memoryDrag.vx + Math.sin(memoryState.t * 3.5) * 18) * safeDt));
      memoryState.y = Math.max(4, memoryState.y + memoryDrag.vy * safeDt);
      if (memoryState.y <= 4 && memoryDrag.vy < 0) {
        memoryDrag.vy = 0;
      }
      if (memoryState.y >= floorY) {
        memoryState.y = floorY;
        memoryDrag = null;
        isFloating = false;
      }
    }

    var dogsSnap = (dogsState && Array.isArray(dogsState.dogs))
      ? dogsState.dogs.map(function (d) { return { x: d.x, w: (dogsMod ? dogsMod.WIDTH : 18) * scale, action: d.action }; })
      : [];

    memoryMod.step(memoryState, {
      floorY: floorY,
      vw: vw,
      scale: scale,
      reducedMotion: Boolean(reduced),
      ri: {
        x: riX,
        w: sw,
        active: true,
        climbing: Boolean(isClimbing),
        chatting: false
      },
      dogs: dogsSnap
    }, dt, { floating: isFloating });

    // Dog visit -> Memory pets the dog
    if (memoryPetCooldown > 0) memoryPetCooldown = Math.max(0, memoryPetCooldown - dt);
    if (dogsMod && dogsState && typeof dogsMod.getNpcVisit === 'function' && memoryPetCooldown <= 0) {
      var visit = dogsMod.getNpcVisit(dogsState);
      if (visit && visit.active && memoryState.mode !== 'work' && !memoryState.talking) {
        memoryMod.setPetted(memoryState, 1100);
        memoryPetCooldown = 6.0;
      }
    }

    // Ri tossed near Memory -> surprised face
    if (ragdollState && ragdollState.mode === 'fall' && Math.abs(ragdollState.x - memoryState.x) < sw * 1.4) {
      memoryMod.setSurprised(memoryState, 800);
    }

    // Occasional friendly wave encounter when near each other
    if (memoryEncounterCooldown > 0) memoryEncounterCooldown -= dt;
    if (!isClimbing && !ragdollState && !memoryState.talking && memoryState.mode !== 'work' && memoryEncounterCooldown <= 0) {
      if (Math.abs(riX - memoryState.x) < sw * 2.2) {
        memoryMod.setWaving(memoryState, 1800);
        memoryEncounterCooldown = 55;
      }
    }

    memoryMod.draw(desktopCtx, memoryState, scale, { skipShadow: true });
    stepTreatSession(scale, dt, reduced);
    syncMemoryHitbox(scale, true);
  }

  function drawDogs(x, y, scale, sw, isClimbing, dt, canFetch) {
    if (!dogsMod || !dogsState || currentMode === 'off') return;
    stepAndDrawCustomNpcs(x, y, scale, sw, dt, false);
    dogsMod.step(dogsState, {
      x: x,
      y: y,
      floorY: getFloorY(),
      sw: sw,
      vw: root.innerWidth || 1024,
      scale: scale,
      isClimbing: Boolean(isClimbing),
      canFetch: Boolean(canFetch),
      npc: buildNpcContext(scale),
      treats: treatSession ? treatSession.treats : null
    }, dt);
    dogsMod.draw(desktopCtx, dogsState, scale, { isClimbing: Boolean(isClimbing) });
    stepAndDrawMemory(x, y, scale, sw, isClimbing, dt, false);
  }

  function drawPixelHeart(ctx, cx, cy, scale, alpha) {
    if (!ctx || alpha <= 0.02) return;
    var s = Math.max(2, Math.round(scale * 0.9));
    var heart = [
      '.rr.rr.',
      'rprrrpr',
      'rrrrrrr',
      '.rrrrr.',
      '..rrr..',
      '...r...'
    ];
    var colors = { r: '#e04f5f', p: '#ff9eb1' };
    var ox = Math.round(cx - (heart[0].length * s) / 2);
    var oy = Math.round(cy - (heart.length * s) / 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    for (var row = 0; row < heart.length; row++) {
      var line = heart[row];
      for (var col = 0; col < line.length; col++) {
        var c = colors[line.charAt(col)];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(ox + col * s, oy + row * s, s, s);
      }
    }
    ctx.restore();
  }

  function stepKissSession(scale, sw, sh, dt) {
    if (!kissSession) return false;
    if (!memoryVisible || !memoryMod || !memoryState || memoryDrag || memoryState.mode === 'work' || currentMode === 'off') {
      kissSession = null;
      return false;
    }
    var ks = kissSession;
    var memSw = memoryMod.WIDTH * scale;
    var memCenterX = memoryState.x + memSw / 2;
    var side = ks.side; // -1: Ri stands on left facing right, +1: Ri stands on right facing left
    var targetX = memCenterX + side * (sw * 0.62) - sw / 2;
    var floorY = getFloorY();
    roamY = floorY;
    roamFacingLeft = side > 0;
    var leanDir = side > 0 ? -1 : 1; // rotate toward Memory
    var leanAngle = 0;
    var kissFrame = sprites.ANIMATIONS.idle[0];

    if (ks.phase === 'approach') {
      var dx = targetX - roamX;
      var speed = 78;
      if (Math.abs(dx) <= speed * dt + 3) {
        roamX = targetX;
        ks.phase = 'lean';
        ks.timer = 0;
        ks.heartSpawned = false;
      } else {
        roamX += (dx > 0 ? 1 : -1) * speed * dt;
        roamFacingLeft = dx < 0;
        var wSeq = sprites.ANIMATIONS.walk || sprites.ANIMATIONS.idle;
        kissFrame = wSeq[Math.floor(frameIdx / 1.5) % wSeq.length];
      }
    } else if (ks.phase === 'lean') {
      ks.timer += dt;
      var p = Math.min(1, ks.timer / 0.35);
      leanAngle = leanDir * 0.24 * Math.sin(p * Math.PI * 0.5);
      if (!ks.heartSpawned && ks.timer >= 0.32) {
        ks.heartSpawned = true;
        ks.heartX = memCenterX;
        ks.heartY = memoryState.y + 8 * scale;
        ks.heartAlpha = 1;
        if (typeof memoryMod.setPetted === 'function') {
          memoryMod.setPetted(memoryState, 1700);
        }
      }
      if (ks.timer >= 0.95) {
        ks.phase = 'float';
        ks.timer = 0;
      }
    } else if (ks.phase === 'float') {
      ks.timer += dt;
      var back = Math.max(0, 1 - ks.timer / 0.4);
      leanAngle = leanDir * 0.24 * back;
      if (ks.timer >= 1.5) {
        kissSession = null;
        return false;
      }
    }

    drawDogs(roamX, roamY, scale, sw, false, dt, false);

    // Draw Ri leaning forward from the feet pivot
    desktopCtx.save();
    desktopCtx.translate(roamX + sw / 2, roamY + sh);
    if (leanAngle) desktopCtx.rotate(leanAngle);
    render.drawFrame(
      desktopCtx,
      kissFrame,
      -sw / 2,
      -sh,
      scale,
      roamFacingLeft,
      1,
      hasSpinnerHead() ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
    );
    desktopCtx.restore();

    if (ks.heartSpawned) {
      ks.heartY -= 26 * dt;
      ks.heartAlpha = Math.max(0, ks.heartAlpha - dt * 0.62);
      var swayX = Math.sin(ks.timer * 5.2) * 3.5;
      drawPixelHeart(desktopCtx, ks.heartX + swayX, ks.heartY, scale, ks.heartAlpha);
    }

    syncHitbox(roamX, roamY, scale, true);
    return true;
  }

  function drawPixelPresent(ctx, cx, cy, scale, variant, openProgress) {
    if (!ctx) return;
    var s = Math.max(2, Math.round(scale * 0.8));
    var palettes = [
      { o: '#4a1218', b: '#c82d35', d: '#9c1f26', r: '#f2c94c', h: '#fff0a6' },
      { o: '#10331e', b: '#2b7a4b', d: '#1d5a36', r: '#d9383a', h: '#ff8a8c' },
      { o: '#152d4a', b: '#356aa3', d: '#254f7d', r: '#d9e6f2', h: '#ffffff' }
    ];
    var pal = palettes[(variant || 0) % palettes.length];
    var lidRows = [
      '..h.r.h..',
      '.ohrrrho.',
      'obbrrrbbo',
      'ooooooooo'
    ];
    var boxRows = [
      '.obbrbbo.',
      '.odbrbdo.',
      '.orrrrro.',
      '.obbrbbo.',
      '.ooooooo.'
    ];
    var totalRows = lidRows.length + boxRows.length;
    var ox = Math.round(cx - (boxRows[0].length * s) / 2);
    var oy = Math.round(cy - (totalRows * s) / 2);
    var lidLift = openProgress > 0 ? Math.round(s * (1 + openProgress * 0.6)) : 0;

    ctx.save();
    for (var r = 0; r < boxRows.length; r++) {
      var brow = boxRows[r];
      for (var c = 0; c < brow.length; c++) {
        var bcol = pal[brow.charAt(c)];
        if (!bcol) continue;
        ctx.fillStyle = bcol;
        ctx.fillRect(ox + c * s, oy + (lidRows.length + r) * s, s, s);
      }
    }
    for (var lr = 0; lr < lidRows.length; lr++) {
      var lrow = lidRows[lr];
      for (var lc = 0; lc < lrow.length; lc++) {
        var lcol = pal[lrow.charAt(lc)];
        if (!lcol) continue;
        ctx.fillStyle = lcol;
        ctx.fillRect(ox + lc * s, oy + lr * s - lidLift, s, s);
      }
    }
    if (openProgress > 0) {
      var spSize = Math.max(2, Math.round(scale * 0.65));
      var sparkColors = ['#f2c94c', '#ffffff', '#e04f5f', '#fff0a6'];
      for (var i = 0; i < 4; i++) {
        var spread = (i - 1.5) * 4.5 * scale;
        var rise = (4 + openProgress * 14 + (i % 2) * 3) * scale;
        ctx.globalAlpha = Math.max(0, 1 - openProgress * 0.7);
        ctx.fillStyle = sparkColors[i];
        ctx.fillRect(Math.round(cx + spread), Math.round(oy - rise), spSize, spSize);
      }
    }
    ctx.restore();
  }

  function stepPresentSession(scale, sw, sh, dt) {
    if (!presentSession) return false;
    if (!memoryVisible || !memoryMod || !memoryState || memoryDrag || memoryState.mode === 'work' || currentMode === 'off') {
      presentSession = null;
      return false;
    }
    var ps = presentSession;
    var memSw = memoryMod.WIDTH * scale;
    var memCenterX = memoryState.x + memSw / 2;
    var side = ps.side; // -1: Ri left facing right, +1: Ri right facing left
    var targetX = memCenterX + side * (sw * 0.68) - sw / 2;
    var floorY = getFloorY();
    roamY = floorY;
    roamFacingLeft = side > 0;
    var riFrame = sprites.ANIMATIONS.idle[0];
    var giftX = roamX + sw / 2 - side * (sw * 0.34);
    var giftY = roamY + sh * 0.56;
    var openProgress = 0;

    if (ps.phase === 'approach') {
      var dx = targetX - roamX;
      var speed = 78;
      if (Math.abs(dx) <= speed * dt + 3) {
        roamX = targetX;
        ps.phase = 'offer';
        ps.timer = 0;
        ps.given = false;
      } else {
        roamX += (dx > 0 ? 1 : -1) * speed * dt;
        roamFacingLeft = dx < 0;
        var wSeq = sprites.ANIMATIONS.walk || sprites.ANIMATIONS.idle;
        riFrame = wSeq[Math.floor(frameIdx / 1.5) % wSeq.length];
        giftX = roamX + sw / 2 + (dx < 0 ? -sw * 0.34 : sw * 0.34);
        giftY = roamY + sh * 0.56 + Math.sin(frameIdx * 0.6) * 1.5 * scale;
      }
    } else if (ps.phase === 'offer') {
      ps.timer += dt;
      memoryState.facingLeft = side < 0;
      riFrame = (sprites.ANIMATIONS.point || sprites.ANIMATIONS.wave || sprites.ANIMATIONS.idle)[0];
      var t = Math.min(1, ps.timer / 0.85);
      var fromX = roamX + sw / 2 - side * (sw * 0.34);
      var toX = memCenterX + side * (memSw * 0.24);
      giftX = fromX + (toX - fromX) * t;
      giftY = roamY + sh * 0.56 - Math.sin(t * Math.PI) * 6 * scale;
      if (ps.timer >= 0.85) {
        ps.phase = 'celebrate';
        ps.timer = 0;
        if (!ps.given) {
          ps.given = true;
          if (typeof memoryMod.setPetted === 'function') {
            memoryMod.setPetted(memoryState, 1600);
          }
        }
      }
    } else if (ps.phase === 'celebrate') {
      ps.timer += dt;
      memoryState.facingLeft = side < 0;
      var waveSeq = sprites.ANIMATIONS.wave || sprites.ANIMATIONS.idle;
      riFrame = waveSeq[Math.floor(ps.timer * 5) % waveSeq.length];
      giftX = memCenterX + side * (memSw * 0.2);
      giftY = memoryState.y + sh * 0.56;
      openProgress = Math.min(1, ps.timer / 0.9);
      if (ps.timer >= 1.45) {
        presentSession = null;
        return false;
      }
    }

    drawDogs(roamX, roamY, scale, sw, false, dt, false);

    render.drawFrame(
      desktopCtx,
      riFrame,
      roamX,
      roamY,
      scale,
      roamFacingLeft,
      1,
      hasSpinnerHead() ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
    );

    drawPixelPresent(desktopCtx, giftX, giftY, scale, ps.variant, openProgress);
    syncHitbox(roamX, roamY, scale, true);
    return true;
  }

  function drawPixelTreat(ctx, cx, cy, scale) {
    if (!ctx) return;
    var s = Math.max(2, Math.round(scale * 0.75));
    var bacon = [
      '.ooo..oo.',
      'ommmoommo',
      'offfmmffo',
      'ommpfffmo',
      '...oooo..'
    ];
    var pal = {
      o: '#6b1e17',
      m: '#c4362a',
      p: '#e89588',
      f: '#f8dfcc'
    };
    var ox = Math.round(cx - (bacon[0].length * s) / 2);
    var oy = Math.round(cy - (bacon.length * s) / 2);
    ctx.save();
    for (var r = 0; r < bacon.length; r++) {
      var row = bacon[r];
      for (var c = 0; c < row.length; c++) {
        var col = pal[row.charAt(c)];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(ox + c * s, oy + r * s, s, s);
      }
    }
    ctx.restore();
  }

  function drawTreatCrumbs(ctx, cx, cy, scale, t) {
    if (!ctx) return;
    var s = Math.max(2, Math.round(scale * 0.65));
    var colors = ['#c4362a', '#f8dfcc', '#6b1e17'];
    ctx.save();
    for (var i = 0; i < 3; i++) {
      var phase = (t * 6 + i * 2.1) % (Math.PI * 2);
      var ox = (i - 1) * 4 * scale + Math.sin(phase) * 2;
      var oy = -Math.abs(Math.sin(phase)) * 5 * scale;
      ctx.fillStyle = colors[i];
      ctx.fillRect(Math.round(cx + ox), Math.round(cy + oy), s, s);
    }
    ctx.restore();
  }

  function canStartTreatThrow(reduced) {
    if (reduced) return false;
    if (!memoryVisible || !memoryMod || !memoryState) return false;
    if (!dogsMod || !dogsState || !dogsState.dogs || !dogsState.dogs.length) return false;
    if (currentMode === 'off') return false;
    if (memoryDrag || memoryState.mode === 'work' || memoryState.talking || memoryState.thinking) return false;
    if (kissSession || presentSession || isInAnimation() || isFetchActive()) return false;
    if (dogsState.fetch || dogsState.play) return false;
    if (isOverlayOpen() || isUserTyping() || isNuggetOpen()) return false;
    if (document.body.classList.contains('rc-auth-screen-open')) return false;
    return true;
  }

  function stepTreatSession(scale, dt, reduced) {
    // Cancel cleanly if another animation interrupts Memory or the dogs
    if (treatSession && (reduced || !memoryVisible || memoryDrag || memoryState.mode === 'work' ||
        memoryState.talking || kissSession || presentSession || isInAnimation() || isFetchActive() ||
        dogsState.fetch || dogsState.play || currentMode === 'off' ||
        document.body.classList.contains('rc-auth-screen-open'))) {
      treatSession = null;
      return;
    }

    if (!treatSession) {
      if (!canStartTreatThrow(reduced)) return;
      treatCooldown -= dt;
      if (treatCooldown > 0) return;
      treatCooldown = 65 + Math.random() * 60;

      var vw = root.innerWidth || 1024;
      var minTreatX = Math.min(16, vw / 2);
      var maxTreatX = Math.max(minTreatX, vw - 16);
      var memSw = memoryMod.WIDTH * scale;
      var startX = memoryState.x + memSw / 2;
      var startY = memoryState.y + 14 * scale;
      var floorY = getFloorY() + 29 * scale;
      var treats = [];
      for (var i = 0; i < dogsState.dogs.length; i++) {
        var d = dogsState.dogs[i];
        var dScale = typeof dogsMod.getDogScale === 'function' ? dogsMod.getDogScale(d, scale) : scale;
        var dw = (dogsMod.WIDTH || 18) * dScale;
        var targetX = Math.max(minTreatX, Math.min(maxTreatX, d.x + dw / 2));
        var flightT = 0.65 + i * 0.14;
        var vx = (targetX - startX) / flightT;
        var vy = (floorY - startY - 0.5 * 520 * flightT * flightT) / flightT;
        treats.push({
          dogId: d.id,
          x: startX,
          y: startY,
          vx: vx,
          vy: vy,
          floorY: floorY,
          bounced: false,
          landed: false,
          eating: false,
          eatTimer: 0,
          done: false
        });
      }
      memoryState.facingLeft = (treats[0].x > (dogsState.dogs[0].x || 0));
      if (typeof memoryMod.setWaving === 'function') {
        memoryMod.setWaving(memoryState, 1100);
      }
      treatSession = { treats: treats, t: 0 };
    }

    treatSession.t += dt;
    var activeVw = root.innerWidth || 1024;
    var activeMinX = Math.min(16, activeVw / 2);
    var activeMaxX = Math.max(activeMinX, activeVw - 16);
    var activeCount = 0;
    for (var ti = 0; ti < treatSession.treats.length; ti++) {
      var tr = treatSession.treats[ti];
      if (tr.done) continue;
      activeCount += 1;

      if (!tr.landed) {
        tr.vy += 520 * dt;
        tr.x = Math.max(activeMinX, Math.min(activeMaxX, tr.x + tr.vx * dt));
        tr.y += tr.vy * dt;
        if (tr.y >= tr.floorY) {
          tr.y = tr.floorY;
          if (!tr.bounced && Math.abs(tr.vy) > 60) {
            tr.bounced = true;
            tr.vy = -Math.abs(tr.vy) * 0.35;
            tr.vx *= 0.4;
          } else {
            tr.landed = true;
            tr.vx = 0;
            tr.vy = 0;
          }
        }
        drawPixelTreat(desktopCtx, tr.x, tr.y, scale);
      } else {
        var eatDog = null;
        for (var di = 0; di < dogsState.dogs.length; di++) {
          if (dogsState.dogs[di].id === tr.dogId) {
            eatDog = dogsState.dogs[di];
            break;
          }
        }
        var crumbX = tr.x;
        var crumbY = tr.y - 2 * scale;
        var atTreat = !eatDog;
        if (eatDog) {
          var es = typeof dogsMod.getDogScale === 'function' ? dogsMod.getDogScale(eatDog, scale) : scale;
          var ew = (dogsMod.WIDTH || 18) * es;
          var snoutX = eatDog.facingLeft ? (eatDog.x + 2 * es) : (eatDog.x + ew - 2 * es);
          atTreat = Math.abs(snoutX - tr.x) <= Math.max(12, 6 * es) ||
            Math.abs((eatDog.x + ew / 2) - tr.x) <= ew * 0.75;
          crumbX = snoutX;
          crumbY = eatDog.y + 8 * es;
        }
        if (!tr.eating) {
          if (atTreat) {
            tr.eating = true;
          } else if (treatSession.t > 12) {
            tr.done = true;
            if (eatDog && eatDog.action === 'sniff') eatDog.action = 'follow';
            continue;
          } else {
            drawPixelTreat(desktopCtx, tr.x, tr.y, scale);
            continue;
          }
        }
        tr.eatTimer += dt;
        if (eatDog) {
          var eatScale = typeof dogsMod.getDogScale === 'function' ? dogsMod.getDogScale(eatDog, scale) : scale;
          var eatWidth = (dogsMod.WIDTH || 18) * eatScale;
          eatDog.facingLeft = (eatDog.x + eatWidth / 2) > tr.x;
          eatDog.action = 'sniff';
          eatDog.hopY = 0;
        }
        if (tr.eatTimer < 1.1) {
          drawPixelTreat(desktopCtx, tr.x, tr.y, scale);
        }
        drawTreatCrumbs(desktopCtx, crumbX, crumbY, scale, tr.eatTimer);
        if (tr.eatTimer >= 1.6) {
          tr.done = true;
          if (eatDog && eatDog.action === 'sniff') {
            eatDog.action = 'follow';
            eatDog.roamTargetX = null;
          }
        }
      }
    }
    if (activeCount === 0) {
      treatSession = null;
    }
  }

  var ACH_ICON_GRIDS = {
    opens: [
      '....xxxx....', '...xoooxx...', '..xooxxoxx..', '..xoooooo...',
      '.xx..xx..xx.', '.xo..oo..ox.', '.xo.oooo.ox.', '.xx.o..o.xx.',
      '....o..o....', '...oo..oo...', '............', '............'
    ],
    timeMs: [
      '.xxxxxxxxxx.', '.xoooooooox.', '..xooxxoox..', '...xooxox...',
      '....xoxx....', '....xoxx....', '...xooxox...', '..xo.oo.ox..',
      '.xo.oooo.ox.', '.xoooooooox.', '.xxxxxxxxxx.', '............'
    ],
    clicks: [
      '..xx........', '..xox.......', '..xoox......', '..xooox.....',
      '..xoooox....', '..xooooox...', '..xoooooox..', '..xoooxxxx..',
      '..xo.ox.....', '..xx..ox....', '......ox....', '......xx....'
    ],
    action: [
      '.....xxx....', '....xxox....', '...xxoxx....', '..xxooxxxxxx',
      '.xxoooooooox', '.xxxxxxxxox.', '.....xxoxx..', '....xxoxx...',
      '...xxoxx....', '...xoox.....', '...xxx......', '............'
    ],
    hidden: [
      '...xxxxxx...', '..xoooooox..', '.xooxxxxoox.', '.xox...xoox.',
      '......xxox..', '.....xxox...', '....xxox....', '....xox.....',
      '............', '....xxx.....', '....xox.....', '....xxx.....'
    ]
  };

  var ACH_COLORS = {
    beginner:     { border: '#2e8b57', bg: '#e6f5ec', fill: '#3cb371' },
    intermediate: { border: '#2b7cd3', bg: '#e6f0fc', fill: '#4ea1ff' },
    advanced:     { border: '#b57c00', bg: '#fdf4db', fill: '#f0c040' },
    action:       { border: '#c9562e', bg: '#fcece6', fill: '#f07d56' },
    hidden:       { border: '#7c52b3', bg: '#f1eafb', fill: '#a87be6' }
  };

  var ACH_FALLBACK_ICONS = ['opens', 'timeMs', 'clicks', 'action', 'hidden'];
  var ACH_FALLBACK_DIFFS = ['beginner', 'intermediate', 'advanced', 'action', 'hidden'];

  function toAchievementVisual(info) {
    var rawName = String(info.name || info.id);
    return {
      id: String(info.id),
      name: rawName.split(/\s*[·:]\s*/)[0],
      iconKey: info.hidden ? 'hidden' : (info.kind === 'action' ? 'action' : (info.track || 'action')),
      diffKey: info.hidden ? 'hidden' : (info.tier || (info.kind === 'action' ? 'action' : 'beginner'))
    };
  }

  function pickRandomAchievement(excludeId, prevId) {
    var catalog = root.CarnsiAchievements && Array.isArray(root.CarnsiAchievements.CATALOG)
      ? root.CarnsiAchievements.CATALOG
      : null;
    if (catalog && catalog.length > 0) {
      var pick = null;
      for (var tries = 0; tries < 6; tries++) {
        var cand = catalog[Math.floor(Math.random() * catalog.length)];
        if (cand && cand.id !== excludeId && cand.id !== prevId) {
          pick = cand;
          break;
        }
        if (!pick && cand) pick = cand;
      }
      if (pick) return toAchievementVisual(pick);
    }
    var iconKey = ACH_FALLBACK_ICONS[Math.floor(Math.random() * ACH_FALLBACK_ICONS.length)];
    var diffKey = ACH_FALLBACK_DIFFS[Math.floor(Math.random() * ACH_FALLBACK_DIFFS.length)];
    return { id: 'fallback:' + iconKey + ':' + diffKey, name: '???', iconKey: iconKey, diffKey: diffKey };
  }

  function queueAchievement(info) {
    if (!info || !info.id) return;
    achievementQueue.push(toAchievementVisual(info));
    if (desktopActive && render) {
      render.startLoop(stepDesktop);
    }
  }

  function drawAchievementIconCanvas(ctx, iconKey, diffKey, cx, cy, size, spinScaleX, glowAlpha) {
    var grid = ACH_ICON_GRIDS[iconKey] || ACH_ICON_GRIDS.action;
    var pal = ACH_COLORS[diffKey] || ACH_COLORS.beginner;
    var absX = Math.max(0.12, Math.abs(spinScaleX));

    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy));

    // Spinning golden Zelda-style light rays behind the held achievement
    if (glowAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = glowAlpha * 0.55;
      ctx.fillStyle = '#ffe066';
      ctx.rotate(auraPhase * 1.4);
      for (var ri = 0; ri < 8; ri++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-2, -size * 0.95, 4, size * 0.42);
      }
      ctx.restore();
    }

    ctx.scale(absX, 1);
    var half = Math.round(size / 2);
    // Crisp framed badge behind the pixel icon
    ctx.fillStyle = pal.bg;
    ctx.fillRect(-half - 3, -half - 3, size + 6, size + 6);
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(-half - 3, -half - 3, size + 6, size + 6);

    var px = size / 12;
    for (var r = 0; r < grid.length; r++) {
      var row = grid[r];
      for (var c = 0; c < row.length; c++) {
        var ch = row.charAt(c);
        if (ch === '.') continue;
        ctx.fillStyle = ch === 'x' ? '#1a1824' : pal.fill;
        ctx.fillRect(-half + c * px, -half + r * px, Math.ceil(px), Math.ceil(px));
      }
    }
    ctx.restore();
  }

  function isRiFullyVisibleOnDesktop(sw, sh) {
    if (!desktopActive || currentMode === 'off' || document.hidden) return false;
    if (document.body.classList.contains('rc-auth-screen-open')) return false;
    var vw = root.innerWidth || 1024;
    var vh = root.innerHeight || 768;
    var rLeft = roamX;
    var rTop = roamY;
    var rRight = roamX + sw;
    var rBottom = roamY + sh;
    if (rLeft < 0 || rTop < 0 || rRight > vw || rBottom > vh) return false;
    // Check that no visible open app window overlaps Ri's bounding box.
    var wins = document.querySelectorAll('.retro-win-frame:not(.is-closed), .app-win-frame:not(.is-closed), .mobile-stats-overlay:not([hidden])');
    for (var i = 0; i < wins.length; i++) {
      var w = wins[i];
      if (w.hidden || w.offsetParent === null) continue;
      var wr = w.getBoundingClientRect();
      if (wr.width <= 0 || wr.height <= 0) continue;
      var overlaps = rLeft < wr.right && rRight > wr.left && rTop < wr.bottom && rBottom > wr.top;
      if (overlaps) return false;
    }
    return true;
  }

  function flushAchievementDoneCallbacks() {
    if (achievementDoneCallbacks.length === 0) return;
    var cbs = achievementDoneCallbacks.splice(0, achievementDoneCallbacks.length);
    for (var i = 0; i < cbs.length; i++) {
      try { cbs[i](); } catch (_err) { /* ignore */ }
    }
  }

  function isAchievementBusy() {
    if (!desktopActive || currentMode === 'off' || document.hidden) return false;
    if (document.body.classList.contains('rc-auth-screen-open')) return false;
    if (achievementSession) return true;
    if (achievementQueue.length === 0) return false;
    if (!sprites || !render) return false;
    var scale = render.getScale();
    return isRiFullyVisibleOnDesktop(sprites.WIDTH * scale, sprites.HEIGHT * scale);
  }

  function runAfterAchievements(fn) {
    if (typeof fn !== 'function') return;
    if (!isAchievementBusy()) {
      fn();
      return;
    }
    achievementDoneCallbacks.push(fn);
    if (desktopActive && render) {
      render.startLoop(stepDesktop);
    }
  }

  function stepAchievementSession(scale, sw, sh, dt) {
    if (!achievementSession) return false;
    var as = achievementSession;
    as.timer += dt;
    var spinDur = 1.45;
    var totalDur = 3.5;

    if (as.timer >= totalDur) {
      achievementSession = null;
      if (achievementQueue.length === 0) {
        flushAchievementDoneCallbacks();
      }
      return false;
    }

    var floorY = getFloorY();
    roamY = floorY;
    var hop = as.timer < 0.25 ? -Math.sin((as.timer / 0.25) * Math.PI) * 8 : 0;
    var victorySeq = sprites.ANIMATIONS.victory || sprites.ANIMATIONS.wave || sprites.ANIMATIONS.idle;
    var riFrame = victorySeq[0];

    var item = as.item;
    var isSpinning = as.timer < spinDur;
    var riseP = Math.min(1, as.timer / 0.45);
    var iconSize = Math.round(12 * Math.max(2.5, scale));
    var iconCx = roamX + sw / 2;
    var iconCy = roamY + hop - Math.round(16 * riseP + iconSize * 0.42);
    var spinScaleX = isSpinning ? Math.cos(as.timer * 14) : 1;
    var glowAlpha = Math.min(1, as.timer / 0.4);

    // Cycle through random achievements like a roulette until landing on the actual one
    if (isSpinning) {
      if (!as.displayItem || as.timer >= (as.nextSwapAt || 0)) {
        var prevId = as.displayItem ? as.displayItem.id : null;
        as.displayItem = pickRandomAchievement(item.id, prevId);
        var p = as.timer / spinDur;
        as.nextSwapAt = as.timer + (0.07 + 0.22 * p * p);
      }
    } else {
      as.displayItem = item;
    }
    var shownItem = isSpinning ? (as.displayItem || item) : item;

    drawDogs(roamX, roamY, scale, sw, false, dt, false);

    // Draw Ri raising both arms overhead
    render.drawFrame(
      desktopCtx,
      riFrame,
      roamX,
      roamY + hop,
      scale,
      false,
      1,
      hasSpinnerHead() ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
    );

    // Draw both arms angled outward at 40° on either side of Ri
    var armW = Math.max(2, Math.round(1.0 * scale));
    var gloveW = Math.max(4, Math.round(1.6 * scale));
    var gloveH = Math.max(3, Math.round(1.5 * scale));
    var armLen = Math.max(gloveH, Math.round(11 * scale));
    var armAngle = (40 * Math.PI) / 180;
    var shoulderY = Math.round(roamY + hop + 15.5 * scale);
    var drawDiagonalArm = function (sx, sy, angle) {
      desktopCtx.save();
      desktopCtx.translate(sx, sy);
      desktopCtx.rotate(angle);
      desktopCtx.fillStyle = '#15151c';
      desktopCtx.fillRect(-armW / 2, -armLen, armW, armLen);
      desktopCtx.fillStyle = '#f4f4f8';
      desktopCtx.fillRect(-gloveW / 2, -armLen, gloveW, gloveH);
      desktopCtx.restore();
    };
    drawDiagonalArm(Math.round(roamX + 2.5 * scale), shoulderY, -armAngle);
    drawDiagonalArm(Math.round(roamX + sw - 2.5 * scale), shoulderY, armAngle);

    drawAchievementIconCanvas(desktopCtx, shownItem.iconKey, shownItem.diffKey, iconCx, iconCy, iconSize, spinScaleX, glowAlpha);

    // Show only the achievement name above the held icon
    var revealP = isSpinning ? Math.min(1, as.timer / 0.25) : 1;
    var pal = ACH_COLORS[shownItem.diffKey] || ACH_COLORS.beginner;
    var label = shownItem.name;
    desktopCtx.save();
    desktopCtx.globalAlpha = revealP;
    desktopCtx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    var tw = Math.ceil(desktopCtx.measureText(label).width);
    var bw = Math.max(80, tw + 20);
    var bh = 26;
    var bx = Math.round(Math.max(8, Math.min((root.innerWidth || 1024) - bw - 8, iconCx - bw / 2)));
    var by = Math.round(Math.max(8, iconCy - iconSize * 0.65 - bh - 10));
    desktopCtx.fillStyle = '#1f1b24';
    desktopCtx.fillRect(bx, by, bw, bh);
    desktopCtx.strokeStyle = pal.fill;
    desktopCtx.lineWidth = 2;
    desktopCtx.strokeRect(bx, by, bw, bh);
    desktopCtx.textAlign = 'center';
    desktopCtx.textBaseline = 'middle';
    desktopCtx.fillStyle = '#ffffff';
    desktopCtx.fillText(label, bx + bw / 2, by + bh / 2);
    desktopCtx.restore();

    syncHitbox(roamX, roamY + hop, scale, true);
    return true;
  }

  function stepDesktop(dt) {
    if (!desktopCtx || !sprites || !render) return;
    clearDesktopCanvas();
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var sh = sprites.HEIGHT * scale;

    auraPhase += dt;
    frameTimer += dt;
    if (frameTimer >= 0.14) {
      frameTimer = 0;
      frameIdx = (frameIdx + 1) % 60;
    }

    // Smoothly fade out the karaoke backdrop if Ri was pulled out of karaoke by another action
    if (karaokeFadeOut && root.RCRiKaraoke && typeof root.RCRiKaraoke.renderBackdrop === 'function') {
      karaokeFadeOut.alpha -= dt / (karaokeFadeOut.duration || 0.9);
      if (karaokeFadeOut.alpha <= 0) {
        karaokeFadeOut = null;
        syncKaraokeLayerClass();
      } else {
        root.RCRiKaraoke.renderBackdrop(desktopCtx, karaokeFadeOut.session, {
          viewportWidth: root.innerWidth || 1024,
          viewportHeight: root.innerHeight || 768,
          scale: scale,
          spriteWidth: sw,
          spriteHeight: sh
        }, karaokeFadeOut.alpha);
      }
    }

    if (throwFade) {
      if (throwFade.hold > 0) {
        throwFade.hold -= dt;
      } else {
        throwFade.alpha -= dt / (throwFade.duration || 1.2);
        if (throwFade.alpha <= 0) {
          throwFade = null;
        }
      }
    }

    if (isTutorialOpen()) {
      // Professor Ri is active in teaching mode (including entry/exit animations); keep the main Ri mascot hidden.
      var reducedTut = Boolean(render.prefersReducedMotion && render.prefersReducedMotion());
      if (dogsMod && dogsState) {
        drawDogs(roamX, roamY, scale, sw, false, dt, false);
      } else if (memoryVisible && memoryMod && memoryState) {
        stepAndDrawMemory(roamX, roamY, scale, sw, false, dt, reducedTut);
      }
      syncHitbox(0, 0, 1, false);
      return;
    }

    if (ragdollState && (ragdollState.mode === 'drag' || ragdollState.mode === 'fall' || ragdollState.mode === 'recover')) {
      drawDogs(ragdollState.x, ragdollState.y, scale, sw, false, dt);
      stepRagdoll(dt);
      var activeMeasure = throwTracker || (throwFade && throwFade.tracker);
      if (activeMeasure) {
        drawThrowMeasure(
          desktopCtx,
          activeMeasure,
          throwTracker ? 1 : throwFade.alpha,
          root.innerWidth || 1024,
          root.innerHeight || 768
        );
      }
      return;
    }

    if (karaokeSession && root.RCRiKaraoke) {
      kissSession = null;
      presentSession = null;
      var alive = root.RCRiKaraoke.step(karaokeSession, dt);
      if (!alive) {
        karaokeSession = null;
        syncKaraokeLayerClass();
        ensureRoaming();
        return;
      }
      drawDogs(karaokeSession.x, karaokeSession.y, scale, sw, false, dt);
      root.RCRiKaraoke.render(desktopCtx, karaokeSession, {
        viewportWidth: root.innerWidth || 1024,
        viewportHeight: root.innerHeight || 768,
        scale: scale,
        spriteWidth: sw,
        spriteHeight: sh
      });
      syncHitbox(karaokeSession.x, karaokeSession.y, scale, true);
      return;
    }

    if (pointState) {
      pointState.elapsed += dt;
      syncAppInteractionLayer();
      syncMemoryHitbox(scale, false);
      var pFrame = sprites.ANIMATIONS.point[0];
      render.drawFrame(desktopCtx, pFrame, pointState.x, pointState.y, scale, pointState.flipX, 1);
      syncHitbox(pointState.x, pointState.y, scale, true);
      if (pointState.elapsed >= pointState.duration) {
        var done = pointState.onDone;
        pointState = null;
        syncAppInteractionLayer();
        if (climbPhase === 'idle' && currentMode === 'off') {
          syncHitbox(0, 0, 1, false);
          if (!memoryVisible || !memoryMod || !memoryState) {
            clearDesktopCanvas();
            render.stopLoop(stepDesktop);
          }
        }
        if (typeof done === 'function') done();
      }
      return;
    }

    if (currentMode !== 'off' && Date.now() >= windowPerchSuppressUntil) {
      var focusedWin = getFocusedAppWindow();
      if (focusedWin && dismissedWindowPerch) {
        if (shouldBlockWindowPerch(dismissedWindowPerch, focusedWin)) {
          focusedWin = null;
        } else {
          dismissedWindowPerch = null;
        }
      }
      if (focusedWin) {
        var reducedPerch = Boolean(render.prefersReducedMotion && render.prefersReducedMotion());
        var target = computeWindowPerchTarget(focusedWin.rect, sw, sh, scale);
        if (!windowPerchState || windowPerchState.frame !== focusedWin.frame) {
          var fromX = windowPerchState ? windowPerchState.x : (climbPhase !== 'idle' ? riX : roamX);
          var fromY = windowPerchState ? windowPerchState.y : (climbPhase !== 'idle' ? riY : roamY);
          if (climbPhase !== 'idle') endClimb();
          kissSession = null;
          presentSession = null;
          treatSession = null;
          achievementSession = null;
          if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.hide === 'function') {
            root.RCRiNuggetChat.hide();
          }
          var dist = Math.hypot(target.x - fromX, target.y - fromY);
          windowPerchState = {
            phase: (reducedPerch || dist < 12) ? 'perch' : 'jump',
            frame: focusedWin.frame,
            slug: focusedWin.slug,
            title: focusedWin.title,
            startX: fromX,
            startY: fromY,
            x: (reducedPerch || dist < 12) ? target.x : fromX,
            y: (reducedPerch || dist < 12) ? target.y : fromY,
            targetX: target.x,
            targetY: target.y,
            t: 0,
            duration: 0.42,
            jumpArcH: Math.min(140, Math.max(48, dist * 0.28)),
            prevRectLeft: focusedWin.rect.left,
            prevRectTop: focusedWin.rect.top,
            winVx: 0,
            winVy: 0,
            dragging: false,
            bodyTilt: 0,
            bodyV: 0,
            lArmA: 0,
            lArmV: 0,
            rArmA: 0,
            rArmV: 0
          };
        } else {
          windowPerchState.slug = focusedWin.slug;
          windowPerchState.title = focusedWin.title;
          windowPerchState.targetX = target.x;
          windowPerchState.targetY = target.y;
        }

        var pCtx = perchCtx || desktopCtx;
        if (windowPerchState.phase === 'jump') {
          windowPerchState.t += dt;
          var jp = Math.min(1, windowPerchState.t / (windowPerchState.duration || 0.42));
          windowPerchState.x = windowPerchState.startX + (windowPerchState.targetX - windowPerchState.startX) * jp;
          windowPerchState.y = windowPerchState.startY + (windowPerchState.targetY - windowPerchState.startY) * jp - Math.sin(jp * Math.PI) * windowPerchState.jumpArcH;
          windowPerchState.prevRectLeft = focusedWin.rect.left;
          windowPerchState.prevRectTop = focusedWin.rect.top;
          var jumpFlip = windowPerchState.targetX < windowPerchState.startX;
          var jumpFrame = (sprites.ANIMATIONS.windowJump && sprites.ANIMATIONS.windowJump[0]) || sprites.ANIMATIONS.idle[0];
          syncAppInteractionLayer();
          if (dogsMod && dogsState) {
            drawDogs(windowPerchState.x, windowPerchState.y, scale, sw, false, dt, false);
          } else {
            stepAndDrawMemory(windowPerchState.x, windowPerchState.y, scale, sw, false, dt, reducedPerch);
          }
          render.drawFrame(pCtx, jumpFrame, windowPerchState.x, windowPerchState.y, scale, jumpFlip, 1);
          syncHitbox(windowPerchState.x, windowPerchState.y, scale, true);
          roamX = windowPerchState.x;
          roamY = windowPerchState.y;
          roamInitialized = true;
          if (jp >= 1) {
            windowPerchState.phase = 'perch';
            windowPerchState.x = windowPerchState.targetX;
            windowPerchState.y = windowPerchState.targetY;
          }
        } else {
          windowPerchState.x = windowPerchState.targetX;
          windowPerchState.y = windowPerchState.targetY;
          var tb = windowPerchState.frame && windowPerchState.frame.querySelector
            ? windowPerchState.frame.querySelector('.retro-titlebar')
            : null;
          var tbRect = tb && typeof tb.getBoundingClientRect === 'function' ? tb.getBoundingClientRect() : null;
          var titlebarTop = focusedWin.rect.top;
          var titlebarBottom = (tbRect && tbRect.height > 0) ? tbRect.bottom : (focusedWin.rect.top + 30);

          var dx = focusedWin.rect.left - (typeof windowPerchState.prevRectLeft === 'number' ? windowPerchState.prevRectLeft : focusedWin.rect.left);
          var dy = focusedWin.rect.top - (typeof windowPerchState.prevRectTop === 'number' ? windowPerchState.prevRectTop : focusedWin.rect.top);
          windowPerchState.prevRectLeft = focusedWin.rect.left;
          windowPerchState.prevRectTop = focusedWin.rect.top;
          var isWinDragging = Boolean((tb && tb.classList && tb.classList.contains('is-dragging')) || Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5);

          if (reducedPerch) {
            windowPerchState.winVx = 0;
            windowPerchState.winVy = 0;
            windowPerchState.dragging = false;
            windowPerchState.bodyTilt = 0;
            windowPerchState.bodyV = 0;
            windowPerchState.lArmA = 0;
            windowPerchState.lArmV = 0;
            windowPerchState.rArmA = 0;
            windowPerchState.rArmV = 0;
          } else {
            stepWindowPerchPhysics(windowPerchState, dx, dy, dt, isWinDragging);
          }

          var perchFrames = sprites.ANIMATIONS.windowPerch || sprites.ANIMATIONS.idle;
          var blinkNow = perchFrames.length > 1 && (frameIdx % 26 === 0);
          var perchFrame = blinkNow ? perchFrames[1] : perchFrames[0];
          syncAppInteractionLayer();
          if (dogsMod && dogsState) {
            drawDogs(windowPerchState.x, windowPerchState.y, scale, sw, false, dt, false);
          } else {
            stepAndDrawMemory(windowPerchState.x, windowPerchState.y, scale, sw, false, dt, reducedPerch);
          }
          if (typeof render.drawWindowPerchMascot === 'function') {
            render.drawWindowPerchMascot(pCtx, perchFrame, windowPerchState.x, windowPerchState.y, scale, {
              titlebarTop: titlebarTop,
              titlebarBottom: titlebarBottom,
              bodyTilt: windowPerchState.bodyTilt,
              lArmAngle: windowPerchState.lArmA,
              rArmAngle: windowPerchState.rArmA,
              dragging: windowPerchState.dragging
            });
          } else {
            render.drawFrame(pCtx, perchFrame, windowPerchState.x, windowPerchState.y, scale, false, 1);
          }
          // Size hitbox to upper body on top of the title bar so the title bar remains directly draggable underneath Ri
          syncHitbox(windowPerchState.x, windowPerchState.y, scale, true, 19 * scale);
          roamX = windowPerchState.x;
          roamY = windowPerchState.y;
          roamInitialized = true;
        }
        return;
      } else if (windowPerchState) {
        var dropX = windowPerchState.x;
        var dropY = windowPerchState.y;
        windowPerchState = null;
        syncAppInteractionLayer();
        if (render.prefersReducedMotion && render.prefersReducedMotion()) {
          roamX = Math.max(8, Math.min((root.innerWidth || 1024) - sw - 8, dropX));
          roamY = getFloorY();
          ensureRoaming();
        } else {
          launchRagdollFall(dropX, dropY, 0, -60);
          return;
        }
      }
    } else if (windowPerchState && currentMode === 'off') {
      windowPerchState = null;
      syncAppInteractionLayer();
    }

    if (climbPhase === 'idle' || !route) {
      if (currentMode === 'off') {
        syncHitbox(0, 0, 1, false);
        var reducedOff = Boolean(render && render.prefersReducedMotion());
        if (memoryVisible && memoryMod && memoryState) {
          stepAndDrawCustomNpcs(roamX, roamY, scale, sw, dt, reducedOff);
          stepAndDrawMemory(roamX, roamY, scale, sw, false, dt, reducedOff);
        } else if (hasEnabledCustomNpcs()) {
          stepAndDrawCustomNpcs(roamX, roamY, scale, sw, dt, reducedOff);
        } else {
          render.stopLoop(stepDesktop);
        }
        return;
      }
      var vw = root.innerWidth || 1024;
      var floorY = getFloorY();
      roamX = Math.max(8, Math.min(vw - sw - 8, roamX));
      roamY = floorY;

      if (achievementSession) {
        if (stepAchievementSession(scale, sw, sh, dt)) return;
      }

      // Only start a queued achievement animation after all other mascot animations finish
      // and Ri is fully visible on the desktop (inside viewport and not covered by an open window).
      if (achievementQueue.length > 0 && !kissSession && !presentSession && !treatSession && !isFetchActive() && !isNuggetOpen() && isRiFullyVisibleOnDesktop(sw, sh)) {
        achievementSession = { item: achievementQueue.shift(), timer: 0 };
        if (stepAchievementSession(scale, sw, sh, dt)) return;
      }

      if (achievementDoneCallbacks.length > 0 && !isAchievementBusy()) {
        flushAchievementDoneCallbacks();
      }

      if (presentSession) {
        if (stepPresentSession(scale, sw, sh, dt)) return;
      }

      if (kissSession) {
        if (stepKissSession(scale, sw, sh, dt)) return;
      }

      if (memoryVisible && memoryMod && memoryState && !memoryDrag && memoryState.mode !== 'work' &&
          !isOverlayOpen() && !isUserTyping() && !isNuggetOpen() && !isFetchActive() && !treatSession &&
          !(render && render.prefersReducedMotion && render.prefersReducedMotion())) {
        presentCooldown -= dt;
        if (presentCooldown <= 0) {
          presentCooldown = nextPresentCooldown(new Date(), Math.random, false);
          var pMemCenter = memoryState.x + (memoryMod.WIDTH * scale) / 2;
          presentSession = {
            phase: 'approach',
            side: (roamX + sw / 2) <= pMemCenter ? -1 : 1,
            timer: 0,
            given: false,
            variant: Math.floor(Math.random() * 3)
          };
          if (stepPresentSession(scale, sw, sh, dt)) return;
        }
      }

      if (memoryVisible && memoryMod && memoryState && !memoryDrag && memoryState.mode !== 'work' &&
          !isOverlayOpen() && !isUserTyping() && !isNuggetOpen() && !isFetchActive() && !presentSession &&
          !(render && render.prefersReducedMotion && render.prefersReducedMotion())) {
        kissCooldown -= dt;
        if (kissCooldown <= 0) {
          kissCooldown = 70 + Math.random() * 60;
          var memCenter = memoryState.x + (memoryMod.WIDTH * scale) / 2;
          kissSession = {
            phase: 'approach',
            side: (roamX + sw / 2) <= memCenter ? -1 : 1,
            timer: 0,
            heartSpawned: false,
            heartX: memCenter,
            heartY: memoryState.y + 8 * scale,
            heartAlpha: 0
          };
          if (stepKissSession(scale, sw, sh, dt)) return;
        }
      }

      var fetchHint = (dogsMod && dogsState && typeof dogsMod.getFetchRiHint === 'function')
        ? dogsMod.getFetchRiHint(dogsState)
        : null;
      var roamFrame;
      if (fetchHint && fetchHint.active) {
        if (fetchHint.phase === 'pickup' && typeof fetchHint.toyX === 'number') {
          var ballTargetX = Math.max(8, Math.min(vw - sw - 8, fetchHint.toyX - sw / 2));
          var dxBall = ballTargetX - roamX;
          var fetchWalkSpeed = 76;
          if (Math.abs(dxBall) > fetchWalkSpeed * dt + 2) {
            roamX += (dxBall > 0 ? 1 : -1) * fetchWalkSpeed * dt;
            roamFacingLeft = dxBall < 0;
            var fwSeq = sprites.ANIMATIONS.walk || sprites.ANIMATIONS.idle;
            roamFrame = fwSeq[Math.floor(frameIdx / 1.5) % fwSeq.length];
          } else {
            roamX = ballTargetX;
            roamFrame = (sprites.ANIMATIONS.point || sprites.ANIMATIONS.idle)[0];
          }
        } else {
          roamFacingLeft = fetchHint.facingLeft;
          var fSeq = fetchHint.phase === 'windup'
            ? (sprites.ANIMATIONS.wave || sprites.ANIMATIONS.idle)
            : (fetchHint.phase === 'thrown' ? (sprites.ANIMATIONS.point || sprites.ANIMATIONS.idle) : (sprites.ANIMATIONS.wave || sprites.ANIMATIONS.idle));
          var fStep = (fetchHint.phase === 'returning' || fetchHint.phase === 'celebrate')
            ? Math.floor(frameIdx / 4)
            : frameIdx;
          roamFrame = fSeq[fStep % fSeq.length];
        }
      } else if (roamPauseTimer > 0) {
        roamPauseTimer -= dt;
        var seq = sprites.ANIMATIONS[roamAnim] || sprites.ANIMATIONS.idle;
        if (roamAnim === 'idle') {
          roamFrame = (frameIdx % 26 === 0) ? seq[1] : seq[0];
        } else {
          roamFrame = seq[frameIdx % seq.length];
        }
        if (roamPauseTimer <= 0) {
          pickRoamTarget();
          roamAnim = 'walk';
        }
      } else {
        var dxR = roamTargetX - roamX;
        var walkSpeed = 62; // gentle px/s stroll along the bottom edge
        if (Math.abs(dxR) <= walkSpeed * dt + 2) {
          roamX = roamTargetX;
          roamPauseTimer = 2.0 + Math.random() * 3.0;
          var roll = Math.random();
          if (roll < 0.28) roamAnim = 'wave';
          else if (roll < 0.50) roamAnim = 'lookL';
          else if (roll < 0.72) roamAnim = 'lookR';
          else roamAnim = 'idle';
          roamFrame = sprites.ANIMATIONS.idle[0];
        } else {
          roamX += (dxR > 0 ? 1 : -1) * walkSpeed * dt;
          roamFacingLeft = dxR < -2;
          var wSeq = sprites.ANIMATIONS.walk || sprites.ANIMATIONS.idle;
          roamFrame = wSeq[Math.floor(frameIdx / 1.5) % wSeq.length];
        }
      }

      var bobY = (roamPauseTimer > 0 || (fetchHint && fetchHint.active))
        ? 0
        : Math.abs(Math.sin(auraPhase * 8.0)) * -3;
      drawDogs(roamX, roamY, scale, sw, false, dt, true);
      var roamSpin = hasSpinnerHead();
      render.drawFrame(
        desktopCtx,
        roamFrame,
        roamX,
        roamY + bobY,
        scale,
        roamFacingLeft,
        1,
        roamSpin ? { startRow: 12, spinnerHead: true, spinnerPhase: auraPhase } : undefined
      );
      syncHitbox(roamX, roamY + bobY, scale, true);
      if (throwFade && throwFade.tracker) {
        drawThrowMeasure(desktopCtx, throwFade.tracker, throwFade.alpha, vw, root.innerHeight || 768);
      }
      return;
    }

    var steps = route.steps || [];
    var wallHolds = route.wallHolds || route.holds;
    var flipX = route.side === 'left';

    // Fade holds in ahead of Ri and out behind him
    for (var i = 0; i < wallHolds.length; i++) {
      var wh = wallHolds[i];
      var sIdx = typeof wh.stepIndex === 'number' ? wh.stepIndex : i;
      var dist = sIdx - holdIndex;
      var targetAlpha = (dist >= -1 && dist <= 1) ? 1 : 0;
      wh.alpha += (targetAlpha - wh.alpha) * Math.min(1, dt * 8);
      render.drawHold(desktopCtx, wh, scale);
    }

    // Damped pendulum physics for body swing
    var springK = 22;
    var damping = 4.2;
    swingVel += (-springK * swingAngle - damping * swingVel) * dt;
    swingAngle += swingVel * dt;

    var curStep = steps[Math.max(0, Math.min(steps.length - 1, holdIndex))];
    var usePoseB = curStep ? curStep.isB : (holdIndex % 2 === 1);
    var activeFrame = usePoseB ? sprites.ANIMATIONS.climbBackB[0] : sprites.ANIMATIONS.climbBackA[0];
    var targetTurn = Math.PI; // default: back to camera (facing the wall)
    var targetDepth = 0.05;

    if (climbPhase === 'turnIn') {
      targetTurn = Math.PI;
      targetDepth = 0.05;
      climbEventTimer -= dt;
      activeFrame = (Math.cos(turnAngle) >= 0) ? sprites.ANIMATIONS.idle[0] : sprites.ANIMATIONS.climbBackA[0];
      if (climbEventTimer <= 0) {
        climbPhase = 'climbing';
        holdIndex = steps.length > 1 ? 1 : 0;
        climbPoseHoldTimer = 0;
        swingVel = (route.side === 'left' ? 1 : -1) * 0.8;
      }
    } else if (climbPhase === 'swing') {
      climbEventTimer -= dt;
      targetTurn = Math.PI;
      targetDepth = 0.35 + 0.12 * Math.sin(auraPhase * 6);
      activeFrame = sprites.ANIMATIONS.climbSwing[0];
      if (climbEventTimer <= 0) {
        climbPhase = 'climbing';
      }
    } else if (climbPhase === 'waveTurn') {
      climbEventTimer -= dt;
      targetTurn = 0; // rare brief turn to wave at the viewer
      targetDepth = 0.22;
      var wf = sprites.ANIMATIONS.waveFromWall;
      activeFrame = (Math.cos(turnAngle) >= 0) ? wf[frameIdx % wf.length] : sprites.ANIMATIONS.climbBackA[0];
      if (climbEventTimer <= 0) {
        climbPhase = 'climbing';
        swingVel = (route.side === 'left' ? -1 : 1) * 0.8;
      }
    } else if (climbPhase === 'dyno' && dynoStart) {
      climbEventTimer -= dt;
      var prog = Math.max(0, Math.min(1, 1 - climbEventTimer / dynoStart.duration));
      // Parabolic jump arc out from wall
      riX = dynoStart.x0 + (dynoStart.x1 - dynoStart.x0) * prog;
      riY = dynoStart.y0 + (dynoStart.y1 - dynoStart.y0) * prog - Math.sin(prog * Math.PI) * 28;
      targetDepth = Math.sin(prog * Math.PI) * 0.8; // pops toward viewer mid-air!
      activeFrame = sprites.ANIMATIONS.climbSwing[0];
      if (prog >= 1) {
        riX = dynoStart.x1;
        riY = dynoStart.y1;
        dynoStart = null;
        climbPoseHoldTimer = 0.32;
        climbPhase = 'climbing';
        swingVel = (route.side === 'left' ? 1 : -1) * 2.2;
      }
    } else if (climbPhase === 'climbing') {
      var targetStep = steps[holdIndex];
      if (!targetStep) {
        climbPhase = 'victory';
        climbEventTimer = 1.8;
        targetTurn = 0;
        targetDepth = 0.45;
        swingVel = 1.6;
      } else {
        // Keep back facing the wall and hug close so both hands & feet touch the holds
        targetTurn = Math.PI;
        targetDepth = 0.05;
        activeFrame = targetStep.isB ? sprites.ANIMATIONS.climbBackB[0] : sprites.ANIMATIONS.climbBackA[0];

        if (climbPoseHoldTimer > 0) {
          // Pause briefly gripped on all 4 holds so hands & feet visibly plant on the rocks
          climbPoseHoldTimer -= dt;
          riX = targetStep.x;
          riY = targetStep.y;
          swingAngle *= Math.max(0, 1 - dt * 10);
          swingVel *= Math.max(0, 1 - dt * 10);
          if (climbPoseHoldTimer <= 0) {
            holdIndex += 1;
            if (holdIndex < steps.length - 1) {
              var roll = Math.random();
              if (roll < 0.14) {
                // Occasional foot-cut swing
                climbPhase = 'swing';
                climbEventTimer = 0.85;
                swingVel = (Math.random() < 0.5 ? -1 : 1) * 2.8;
              } else if (roll < 0.30 && holdIndex < steps.length - 1) {
                // Dynamic dyno leap to the next 4-hold stance
                var nextStep = steps[holdIndex];
                dynoStart = {
                  x0: riX,
                  y0: riY,
                  x1: nextStep.x,
                  y1: nextStep.y,
                  duration: 0.46
                };
                climbPhase = 'dyno';
                climbEventTimer = 0.46;
              }
            }
          }
        } else {
          var dx = targetStep.x - riX;
          var dy = targetStep.y - riY;
          var d = Math.hypot(dx, dy);
          var speed = 130;
          if (d <= speed * dt + 2) {
            riX = targetStep.x;
            riY = targetStep.y;
            climbPoseHoldTimer = 0.42;
            swingVel += (dx >= 0 ? -1 : 1) * 1.1;
          } else {
            riX += (dx / d) * speed * dt;
            riY += (dy / d) * speed * dt;
          }
        }
      }
    } else if (climbPhase === 'victory') {
      targetTurn = 0; // spin to face the viewer at the top!
      targetDepth = 0.45;
      activeFrame = (Math.cos(turnAngle) >= 0) ? sprites.ANIMATIONS.victory[0] : sprites.ANIMATIONS.climbBackA[0];
      climbEventTimer -= dt;
      if (climbEventTimer <= 0) {
        // Drop into full ragdoll physics fall (limbs flailing, ground bounces, 5x recover)
        var driftVx = Math.max(-180, Math.min(180, (climbOriginX - riX) * 1.8));
        launchRagdollFall(riX, riY, driftVx, -150);
        return;
      }
    }

    // Keep Ri strictly inside current viewport bounds regardless of screen size
    var vwC = root.innerWidth || 1024;
    var vhC = root.innerHeight || 768;
    riX = Math.max(0, Math.min(vwC - sw, riX));
    riY = Math.max(0, Math.min(getFloorY(), riY));

    // Smoothly interpolate pseudo-3D turn angle and depth
    drawDogs(riX, riY, scale, sw, true, dt);
    turnAngle += (targetTurn - turnAngle) * Math.min(1, dt * 8);
    riDepth += (targetDepth - riDepth) * Math.min(1, dt * 6);
    var turnScaleX = Math.cos(turnAngle);

    if (render.drawFrame3D) {
      render.drawFrame3D(desktopCtx, activeFrame, riX, riY, scale, {
        depth: riDepth,
        turnScaleX: turnScaleX,
        swingAngle: swingAngle,
        flipX: flipX
      });
    } else {
      render.drawFrame(desktopCtx, activeFrame, riX, riY, scale, flipX, 1);
    }
    syncHitbox(riX, riY, scale, true);
  }

  function pointAtElement(el, durationMs, onDone) {
    if (!desktopActive || !el || !render || render.prefersReducedMotion()) {
      if (typeof onDone === 'function') onDone();
      return;
    }
    ensureDesktopLayer();
    var rect = el.getBoundingClientRect();
    var scale = render.getScale();
    var sw = sprites.WIDTH * scale;
    var sh = sprites.HEIGHT * scale;
    var placeLeft = rect.left > sw + 16;
    var x = placeLeft ? rect.left - sw + 4 : rect.right - 4;
    var y = Math.max(8, Math.min((root.innerHeight || 768) - sh - 36, rect.top + rect.height / 2 - sh / 2));
    pointState = {
      x: x,
      y: y,
      flipX: !placeLeft,
      elapsed: 0,
      duration: Math.max(0.2, (durationMs || 600) / 1000),
      onDone: onDone
    };
    syncAppInteractionLayer();
    render.startLoop(stepDesktop);
  }

  function launchRagdollFall(x, y, vx, vy) {
    throwTracker = null;
    climbPhase = 'idle';
    route = null;
    climbEvent = 'none';
    if (scheduler) scheduler.finishClimb();
    ragdollState = {
      mode: 'fall',
      pointerId: null,
      x: x,
      y: y,
      lastX: x,
      lastY: y,
      vx: vx || 0,
      vy: vy || -140,
      bodyA: swingAngle || 0,
      bodyV: (swingVel || 0) * 1.4,
      limbs: [
        { a: -1.1, v: -3.5, bias: -1.1 }, // left arm
        { a: 1.1, v: 3.5, bias: 1.1 },    // right arm
        { a: -0.45, v: -2.0, bias: -0.4 },// left leg
        { a: 0.45, v: 2.0, bias: 0.4 }    // right leg
      ],
      bounces: 0,
      recoverTimer: 0
    };
  }

  function startDesktop() {
    if (desktopActive) return;
    desktopActive = true;
    initialAppsLoading = Boolean(document.body && document.body.classList.contains('is-apps-loading'));
    currentMode = readPrefMode();
    memoryVisible = readPrefMemoryVisible();
    bestThrowDistance = readBestThrowDistance();
    ensureDesktopLayer();
    if (pendingEntryDrop && currentMode !== 'off' && render && !render.prefersReducedMotion()) {
      var drop = pendingEntryDrop;
      pendingEntryDrop = null;
      if (pendingDogsDrop && dogsMod && dogsState && typeof dogsMod.startEntryDrop === 'function') {
        dogsMod.startEntryDrop(dogsState, pendingDogsDrop, render.getScale());
      }
      pendingDogsDrop = null;
      if (memoryMod && memoryState) {
        var memScale = render.getScale();
        var memVw = root.innerWidth || 1024;
        var memSw = memoryMod.WIDTH * memScale;
        var memSh = memoryMod.HEIGHT * memScale;
        memoryState.initialized = true;
        memoryState.x = Math.max(12, Math.min(memVw - memSw - 12, Math.round(memVw * 0.78 - memSw / 2)));
        memoryState.y = -memSh - 16;
        memoryState.prevX = memoryState.x;
        memoryState.facingLeft = true;
        memoryDrag = {
          mode: 'float',
          pointerId: null,
          offX: 0,
          offY: 0,
          vx: -35,
          vy: 12,
          lastX: memoryState.x,
          lastY: memoryState.y,
          lastT: Date.now(),
          moved: false
        };
      }
      roamInitialized = true;
      roamX = drop.x;
      roamY = getFloorY();
      roamFacingLeft = true;
      pickRoamTarget();
      launchRagdollFall(drop.x, drop.y, -45, -110);
      render.startLoop(stepDesktop);
    } else {
      pendingEntryDrop = null;
      pendingDogsDrop = null;
      ensureRoaming();
    }

    if (climbMod) {
      scheduler = climbMod.createScheduler({
        mode: currentMode,
        canStart: canStartClimb,
        onStart: startClimb,
        onWatchdog: function () {
          // Smoothly drop into ragdoll fall from current height instead of teleporting!
          if (climbPhase !== 'idle') {
            launchRagdollFall(riX, riY, 0, -80);
          } else {
            endClimb();
          }
        }
      });
      scheduler.start();
    }

    if (root.RCRiNuggets && typeof root.RCRiNuggets.createNuggetScheduler === 'function' && root.RCRiNuggetChat) {
      nuggetScheduler = root.RCRiNuggets.createNuggetScheduler({
        mode: currentMode,
        canShow: function () {
          if (document.hidden) return false;
          if (!isNuggetAppInstalled()) return false;
          if (isOverlayOpen()) return false;
          if (isUserTyping()) return false;
          if (isInAnimation()) return false;
          if (isNuggetOpen()) return false;
          if (hasOpenAppWindow()) return false;
          return true;
        },
        hasMore: function () {
          return root.RCRiNuggets.getUnseen().length > 0;
        },
        onShow: function () {
          if (karaokeSession || climbPhase !== 'idle' || isInAnimation() || hasOpenAppWindow()) return;
          root.RCRiNuggetChat.showNextUnseen();
        }
      });
      nuggetScheduler.start();
    }

    root.addEventListener('carnsi:auth-changed', function () {
      currentMode = readPrefMode();
      memoryVisible = readPrefMemoryVisible();
      if (!memoryVisible) {
        memoryDrag = null;
        if (root.RCRiMemoryChat && typeof root.RCRiMemoryChat.clearSession === 'function') {
          root.RCRiMemoryChat.clearSession();
        }
        syncMemoryHitbox(1, false);
      }
      if (scheduler) scheduler.setMode(currentMode);
      if (nuggetScheduler) nuggetScheduler.setMode(currentMode);
    });

    root.addEventListener('carnsi:window-focus-changed', function (ev) {
      var detail = ev && ev.detail;
      if (shouldClearDismissedWindowOnFocus(dismissedWindowPerch, detail)) {
        dismissedWindowPerch = null;
      }
      if (detail && detail.slug && (!windowPerchState || windowPerchState.frame !== detail.frame)) {
        windowPerchSuppressUntil = 0;
      }
      if (currentMode !== 'off' && render) {
        render.startLoop(stepDesktop);
      }
    });

    root.addEventListener('pointermove', function (ev) {
      if (ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
        lastPointerX = ev.clientX;
        lastPointerY = ev.clientY;
      }
    }, { passive: true });

    root.addEventListener('click', function (ev) {
      if (!customNpcsMod || !customNpcRuntime || !hasEnabledCustomNpcs()) return;
      if (!ev || (ev.target && ev.target.closest && ev.target.closest('button, a, input, select, textarea, .retro-win, .retro-win-frame, .app-win-frame, .desktop-icon, .ri-helper, .mobile-dock, .retro-taskbar'))) {
        return;
      }
      var scale = render ? render.getScale() : 3;
      var clickedId = customNpcsMod.handleClick(customNpcRuntime, getEffectiveCustomNpcDefs(), ev.clientX, ev.clientY, { scale: scale });
      if (clickedId && npcScriptHost && typeof npcScriptHost.dispatchEvent === 'function') {
        npcScriptHost.dispatchEvent('click', [ev.clientX, ev.clientY], clickedId);
      }
    });

    root.addEventListener('carnsi:custom-npcs-changed', function () {
      if (!customNpcsMod) return;
      customNpcDefs = customNpcsMod.loadCustomNpcs();
      if (npcScriptHost && typeof npcScriptHost.syncDefs === 'function') {
        npcScriptHost.syncDefs(getEffectiveCustomNpcDefs());
      }
      if (hasEnabledCustomNpcs() && render) {
        ensureDesktopLayer();
        render.startLoop(stepDesktop);
      }
    });

    root.addEventListener('carnsi:npc-studio-preview', function (ev) {
      if (!customNpcsMod) return;
      var detail = ev && ev.detail;
      if (detail && detail.clear) {
        npcStudioDraftDef = null;
      } else if (detail && detail.def) {
        try {
          var validated = customNpcsMod.validateNpcDefinition(detail.def);
          validated.enabled = true;
          npcStudioDraftDef = validated;
        } catch (_e) {
          return;
        }
      }
      if (npcScriptHost && typeof npcScriptHost.syncDefs === 'function') {
        npcScriptHost.syncDefs(getEffectiveCustomNpcDefs());
      }
      if (hasEnabledCustomNpcs() && render) {
        ensureDesktopLayer();
        render.startLoop(stepDesktop);
      }
    });
  }

  /* ---- Login / boot screen cameo ---- */
  function positionLoginCameo() {
    if (!loginCanvas || !render) return;
    var win = document.querySelector('.rc-auth-window');
    var scale = render.getScale();
    var cw = sprites.WIDTH * scale;
    var ch = sprites.HEIGHT * scale;
    if (loginCanvas.width !== cw || loginCanvas.height !== ch) {
      loginCanvas.width = cw;
      loginCanvas.height = ch;
      loginCanvas.style.width = cw + 'px';
      loginCanvas.style.height = ch + 'px';
    }

    if (win) {
      var r = win.getBoundingClientRect();
      // Sit squarely on the top-right edge of the Sign In window so feet dangle over titlebar
      var leftPx = Math.round(Math.max(8, Math.min((root.innerWidth || 1024) - cw - 8, r.right - cw - 10))) + 'px';
      var topPx = Math.round(Math.max(2, r.top - Math.round(21.5 * scale))) + 'px';
      if (loginCanvas.style.left !== leftPx) loginCanvas.style.left = leftPx;
      if (loginCanvas.style.top !== topPx) loginCanvas.style.top = topPx;
      if (loginBubble) {
        var bLeftPx = Math.round(Math.max(8, parseInt(leftPx, 10) - 165)) + 'px';
        var bTopPx = Math.round(Math.max(8, parseInt(topPx, 10) + 6)) + 'px';
        if (loginBubble.style.left !== bLeftPx) loginBubble.style.left = bLeftPx;
        if (loginBubble.style.top !== bTopPx) loginBubble.style.top = bTopPx;
      }
      if (loginDogsCanvas) {
        // Stop right at Ri's left side so the dogs use him as their right boundary and turn around
        var riEdgeX = parseInt(leftPx, 10) + Math.round(5 * scale);
        var dw = Math.max(40, Math.round(riEdgeX - (r.left + 4)));
        var dh = 22;
        if (loginDogsCanvas.width !== dw || loginDogsCanvas.height !== dh) {
          loginDogsCanvas.width = dw;
          loginDogsCanvas.height = dh;
          loginDogsCanvas.style.width = dw + 'px';
          loginDogsCanvas.style.height = dh + 'px';
        }
        var dLeftPx = Math.round(r.left + 4) + 'px';
        var goldenMult = (dogsMod && dogsMod.SIZE_MULT && dogsMod.SIZE_MULT.golden) || 1;
        var dogFeetOffset = Math.round(((dogsMod && dogsMod.HEIGHT) ? dogsMod.HEIGHT : 14) * goldenMult) - 1;
        var dTopPx = Math.round(Math.max(0, r.top - dogFeetOffset + 1)) + 'px';
        if (loginDogsCanvas.style.left !== dLeftPx) loginDogsCanvas.style.left = dLeftPx;
        if (loginDogsCanvas.style.top !== dTopPx) loginDogsCanvas.style.top = dTopPx;
      }
    } else {
      loginCanvas.style.right = '24px';
      loginCanvas.style.bottom = '24px';
    }
  }

  function showLoginBubble(text, ms) {
    if (!loginBubble) return;
    loginBubble.textContent = text;
    loginBubble.hidden = false;
    setTimeout(function () {
      if (loginBubble && loginBubble.textContent === text) loginBubble.hidden = true;
    }, ms || 2200);
  }

  function stepLogin(dt) {
    if (!loginCtx || !loginCanvas || !sprites || !render) return;
    positionLoginCameo();
    loginCtx.clearRect(0, 0, loginCanvas.width, loginCanvas.height);

    var reduced = render.prefersReducedMotion();
    auraPhase += dt;
    loginIdleTimer += dt;
    loginFrameTimer += dt;
    if (!reduced && loginFrameTimer >= 0.16) {
      loginFrameTimer = 0;
      loginFrameIdx = (loginFrameIdx + 1) % 60;
    }

    if (loginAnimTimer > 0) {
      loginAnimTimer -= dt;
      if (loginAnimTimer <= 0) {
        loginAnim = loginCovering ? 'coverEyes' : 'idle';
      }
    } else if (!reduced && !loginCovering && loginIdleTimer > 8 && loginAnim === 'idle') {
      // Periodic expressive yawn / face animation while waiting on login screen
      loginAnim = 'yawn';
      loginAnimTimer = 2.0;
      loginIdleTimer = 0;
    }

    // Integrate spring-damped physics for Ri's raised arms, torso & legs during window drag
    var targetArms = loginWinPhys.dragging ? 1 : 0;
    loginWinPhys.armsUp += (targetArms - loginWinPhys.armsUp) * Math.min(1, dt * 10);
    var kick = Math.max(-0.9, Math.min(0.9, -loginWinPhys.vx * 0.0009));
    loginWinPhys.bodyV += ((kick * 0.45 - loginWinPhys.bodyTilt) * 20 - loginWinPhys.bodyV * 4.5) * dt;
    loginWinPhys.bodyTilt = Math.max(-0.45, Math.min(0.45, loginWinPhys.bodyTilt + loginWinPhys.bodyV * dt));
    loginWinPhys.legV += ((kick * 1.1 - loginWinPhys.legA) * 18 - loginWinPhys.legV * 3.5) * dt;
    loginWinPhys.legA = Math.max(-1.0, Math.min(1.0, loginWinPhys.legA + loginWinPhys.legV * dt));
    loginWinPhys.armV += ((kick * 1.2 + loginWinPhys.vy * 0.0006 - loginWinPhys.armA) * 22 - loginWinPhys.armV * 3.8) * dt;
    loginWinPhys.armA = Math.max(-1.1, Math.min(1.1, loginWinPhys.armA + loginWinPhys.armV * dt));
    if (!loginWinPhys.dragging) {
      loginWinPhys.vx *= Math.max(0, 1 - dt * 8);
      loginWinPhys.vy *= Math.max(0, 1 - dt * 8);
    }

    var seq = sprites.ANIMATIONS[loginWinPhys.dragging ? 'slip' : loginAnim] || sprites.ANIMATIONS.idle;
    var frame = reduced ? seq[0] : seq[loginFrameIdx % seq.length];
    if (!loginWinPhys.dragging && loginAnim === 'idle' && !reduced) {
      frame = (loginFrameIdx % 22 === 0) ? seq[1] : seq[0];
    }
    if (render.drawSittingMascot) {
      render.drawSittingMascot(loginCtx, frame, 0, 0, render.getScale(), reduced ? 0 : auraPhase, {
        armsUp: loginWinPhys.armsUp,
        bodyTilt: loginWinPhys.bodyTilt,
        lLegAngle: loginWinPhys.legA,
        rLegAngle: loginWinPhys.legA * 0.85,
        lArmAngle: loginWinPhys.armA,
        rArmAngle: loginWinPhys.armA
      });
    } else {
      render.drawFrame(loginCtx, frame, 0, 0, render.getScale(), false, 1);
    }

    if (loginDogsCanvas && loginDogsCtx && loginDogsState && dogsMod && typeof dogsMod.stepLogin === 'function') {
      loginDogsCtx.clearRect(0, 0, loginDogsCanvas.width, loginDogsCanvas.height);
      dogsMod.stepLogin(loginDogsState, loginDogsCanvas.width, 1, reduced ? 0 : dt);
      dogsMod.draw(loginDogsCtx, loginDogsState, 1, { isClimbing: false });
    }
  }

  function mountLoginCameo() {
    if (loginCanvas || !sprites || !render) return;
    loginCanvas = document.createElement('canvas');
    loginCanvas.id = 'ri-login-canvas';
    loginCanvas.className = 'ri-login-canvas';
    loginCanvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(loginCanvas);
    loginCtx = loginCanvas.getContext('2d');

    if (dogsMod && typeof dogsMod.createLoginState === 'function') {
      loginDogsCanvas = document.createElement('canvas');
      loginDogsCanvas.id = 'ri-login-dogs-canvas';
      loginDogsCanvas.className = 'ri-login-canvas';
      loginDogsCanvas.setAttribute('aria-hidden', 'true');
      // Place behind Ri so he sits cleanly in front on the top-right edge
      document.body.insertBefore(loginDogsCanvas, loginCanvas);
      loginDogsCtx = loginDogsCanvas.getContext('2d');
      loginDogsState = dogsMod.createLoginState();
    }

    loginBubble = document.createElement('div');
    loginBubble.id = 'ri-login-bubble';
    loginBubble.className = 'ri-login-bubble';
    loginBubble.setAttribute('aria-live', 'polite');
    loginBubble.hidden = true;
    document.body.appendChild(loginBubble);

    loginAnim = 'wave';
    loginAnimTimer = 1.6;
    loginIdleTimer = 0;
    loginCovering = false;
    positionLoginCameo();

    var onMove = function (ev) {
      if (loginCovering || !loginCanvas || render.prefersReducedMotion()) return;
      loginIdleTimer = 0;
      if (loginAnimTimer > 0) return;
      var r = loginCanvas.getBoundingClientRect();
      var dx = ev.clientX - (r.left + r.width / 2);
      var dy = ev.clientY - (r.top + r.height / 2);
      if (Math.abs(dx) > Math.abs(dy)) {
        loginAnim = dx < -24 ? 'lookL' : (dx > 24 ? 'lookR' : 'idle');
      } else {
        loginAnim = dy < -24 ? 'lookU' : (dy > 24 ? 'lookD' : 'idle');
      }
    };
    var onPwFocus = function (ev) {
      loginIdleTimer = 0;
      var focused = Boolean(ev && ev.detail && ev.detail.focused);
      loginCovering = focused;
      loginAnim = focused ? 'coverEyes' : 'idle';
      loginAnimTimer = 0;
    };
    var onFail = function () {
      loginIdleTimer = 0;
      loginAnim = 'shake';
      loginAnimTimer = 1.1;
      showLoginBubble("That didn't match.", 2200);
    };
    var onSuccess = function () {
      loginIdleTimer = 0;
      loginCovering = false;
      loginAnim = 'bow';
      loginAnimTimer = 1.2;
      showLoginBubble('Welcome back!', 1200);
    };
    var onCreate = function () {
      loginIdleTimer = 0;
      loginAnim = 'clap';
      loginAnimTimer = 1.0;
    };
    var onWinMove = function (ev) {
      var d = (ev && ev.detail) || {};
      loginWinPhys.dragging = Boolean(d.dragging);
      loginWinPhys.vx = Number(d.vx) || 0;
      loginWinPhys.vy = Number(d.vy) || 0;
      positionLoginCameo();
    };

    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('carnsi:login-field-focus', onPwFocus);
    root.addEventListener('carnsi:login-failed', onFail);
    root.addEventListener('carnsi:login-success', onSuccess);
    root.addEventListener('carnsi:login-create', onCreate);
    root.addEventListener('carnsi:login-window-move', onWinMove);
    root.addEventListener('resize', positionLoginCameo);

    loginCleanupFns = [
      function () { root.removeEventListener('pointermove', onMove); },
      function () { root.removeEventListener('carnsi:login-field-focus', onPwFocus); },
      function () { root.removeEventListener('carnsi:login-failed', onFail); },
      function () { root.removeEventListener('carnsi:login-success', onSuccess); },
      function () { root.removeEventListener('carnsi:login-create', onCreate); },
      function () { root.removeEventListener('carnsi:login-window-move', onWinMove); },
      function () { root.removeEventListener('resize', positionLoginCameo); }
    ];

    render.startLoop(stepLogin);
  }

  function unmountLoginCameo() {
    if (!loginCanvas) return;
    // Capture Ri's exact top-right window position so he falls to the ground on desktop entry
    try {
      var r = loginCanvas.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        pendingEntryDrop = { x: r.left, y: r.top };
      }
    } catch (_e) { /* ignore */ }
    render.stopLoop(stepLogin);
    loginCleanupFns.forEach(function (fn) { fn(); });
    loginCleanupFns = [];
    loginCanvas.remove();
    loginCanvas = null;
    loginCtx = null;
    if (loginDogsCanvas) {
      try {
        var dr = loginDogsCanvas.getBoundingClientRect();
        if (dr.width > 0 && dr.height > 0 && loginDogsState && loginDogsState.dogs) {
          pendingDogsDrop = loginDogsState.dogs.map(function (d) {
            return {
              id: d.id,
              x: dr.left + d.x,
              y: dr.top + d.y + (d.hopY || 0),
              facingLeft: Boolean(d.facingLeft)
            };
          });
        }
      } catch (_e) { /* ignore */ }
      loginDogsCanvas.remove();
      loginDogsCanvas = null;
      loginDogsCtx = null;
      loginDogsState = null;
    }
    if (loginBubble) {
      loginBubble.remove();
      loginBubble = null;
    }
  }

  function beginKaraokeSession(x, y) {
    if (!root.RCRiKaraoke) return false;
    if (root.RCRiNuggetChat && typeof root.RCRiNuggetChat.hide === 'function') {
      root.RCRiNuggetChat.hide();
    }
    karaokeFadeOut = null;
    var scale = render ? render.getScale() : 3;
    var sw = sprites ? sprites.WIDTH * scale : 72;
    var sh = sprites ? sprites.HEIGHT * scale : 96;
    karaokeSession = root.RCRiKaraoke.createSession({
      viewportWidth: root.innerWidth || 1024,
      viewportHeight: root.innerHeight || 768,
      spriteWidth: sw,
      spriteHeight: sh,
      floorBottom: getFloorY() + sh,
      x: x,
      y: y
    });
    syncKaraokeLayerClass();
    if (render) render.startLoop(stepDesktop);
    return true;
  }

  function scheduleAfterFall(action) {
    var floorY = getFloorY();
    var reduced = render && render.prefersReducedMotion && render.prefersReducedMotion();

    // If Ri is mid-air or recovering in ragdoll mode, let them fall and land first.
    if (ragdollState && (ragdollState.mode === 'drag' || ragdollState.mode === 'fall' || ragdollState.mode === 'recover')) {
      if (reduced) {
        ragdollState = null;
        return false;
      }
      if (ragdollState.mode === 'drag') {
        ragdollState.mode = 'fall';
        ragdollState.pointerId = null;
        document.body.classList.remove('ri-dragging-mascot');
        if (hitbox) hitbox.classList.remove('is-dragging');
      }
      pendingAction = action;
      if (render) render.startLoop(stepDesktop);
      return true;
    }

    // If Ri is climbing above the floor, stop the climb and drop them from where they are.
    if (climbPhase !== 'idle' && !reduced && riY < floorY - 2) {
      pendingAction = action;
      launchRagdollFall(riX, riY, 0, -80);
      if (render) render.startLoop(stepDesktop);
      return true;
    }

    return false;
  }

  function startKaraoke() {
    if (!desktopActive || !root.RCRiKaraoke) return false;
    if (isNuggetOpen()) return false;
    ensureDesktopLayer();
    dismissKaraoke();
    pointState = null;
    if (windowPerchState) {
      windowPerchState = null;
      windowPerchSuppressUntil = Date.now() + 8000;
    }
    syncAppInteractionLayer();
    if (scheduleAfterFall('karaoke')) return true;
    if (climbPhase !== 'idle') endClimb();
    if (ragdollState) ragdollState = null;
    pendingAction = null;
    var floorY = getFloorY();
    var scale = render ? render.getScale() : 3;
    var sw = sprites ? sprites.WIDTH * scale : 72;
    var curX = roamInitialized ? roamX : Math.max(16, (root.innerWidth || 1024) - sw - 48);
    var curY = roamInitialized ? roamY : floorY;
    return beginKaraokeSession(curX, curY);
  }

  function triggerClimbNow() {
    if (!desktopActive) return false;
    if (isNuggetOpen()) return false;
    ensureDesktopLayer();
    dismissKaraoke();
    pointState = null;
    if (windowPerchState) {
      windowPerchState = null;
      windowPerchSuppressUntil = Date.now() + 8000;
    }
    syncAppInteractionLayer();
    if (scheduleAfterFall('climb')) return true;
    if (ragdollState) ragdollState = null;
    pendingAction = null;
    if (climbPhase !== 'idle') {
      endClimb();
    }
    startClimb();
    return true;
  }

  function startFetch() {
    if (!desktopActive || !dogsMod || !dogsState || typeof dogsMod.startFetchSession !== 'function') return false;
    if (climbPhase !== 'idle' || ragdollState || karaokeSession || pointState) return false;
    ensureDesktopLayer();
    var scale = render ? render.getScale() : 3;
    var sw = sprites ? sprites.WIDTH * scale : 72;
    return dogsMod.startFetchSession(dogsState, {
      x: roamX,
      y: roamY,
      floorY: getFloorY(),
      sw: sw,
      vw: root.innerWidth || 1024,
      scale: scale
    });
  }

  function restoreWindowPerch(frame, slug, title) {
    if (!frame || currentMode === 'off') return false;
    if (frame.hidden) return false;
    if (frame.classList && (frame.classList.contains('is-closed') || frame.classList.contains('is-minimized') || frame.classList.contains('is-restoring-hidden'))) {
      return false;
    }
    var rect = typeof frame.getBoundingClientRect === 'function' ? frame.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    dismissedWindowPerch = null;
    windowPerchSuppressUntil = 0;
    ragdollState = null;
    pointState = null;
    pendingAction = null;
    if (climbPhase !== 'idle') endClimb();
    var scale = render ? render.getScale() : 3;
    var sw = sprites ? sprites.WIDTH * scale : 72;
    var sh = sprites ? sprites.HEIGHT * scale : 96;
    var target = computeWindowPerchTarget(rect, sw, sh, scale);
    var resolvedSlug = slug || (frame.getAttribute ? frame.getAttribute('data-app-slug') : '') || '';
    var resolvedTitle = title || resolvedSlug;
    windowPerchState = {
      phase: 'perch',
      frame: frame,
      slug: resolvedSlug,
      title: resolvedTitle,
      startX: target.x,
      startY: target.y,
      x: target.x,
      y: target.y,
      targetX: target.x,
      targetY: target.y,
      t: 0,
      duration: 0.42,
      jumpArcH: 48,
      prevRectLeft: rect.left,
      prevRectTop: rect.top,
      winVx: 0,
      winVy: 0,
      dragging: false,
      bodyTilt: 0,
      bodyV: 0,
      lArmA: 0,
      lArmV: 0,
      rArmA: 0,
      rArmV: 0
    };
    roamX = target.x;
    roamY = target.y;
    roamInitialized = true;
    if (desktopActive) {
      ensureDesktopLayer();
    }
    syncAppInteractionLayer();
    if (desktopActive && render) render.startLoop(stepDesktop);
    return true;
  }

  root.RCRiDirector = Object.freeze({
    startDesktop: startDesktop,
    mountLoginCameo: mountLoginCameo,
    unmountLoginCameo: unmountLoginCameo,
    pointAtElement: pointAtElement,
    setShowMode: setShowMode,
    getShowMode: getShowMode,
    setMemoryVisible: setMemoryVisible,
    getMemoryVisible: getMemoryVisible,
    triggerClimbNow: triggerClimbNow,
    startKaraoke: startKaraoke,
    startFetch: startFetch,
    queueAchievement: queueAchievement,
    isAchievementBusy: isAchievementBusy,
    runAfterAchievements: runAfterAchievements,
    setSelected: setSelected,
    isSelected: isSelected,
    hasOpenAppWindow: hasOpenAppWindow,
    getFocusedAppWindow: getFocusedAppWindow,
    computeWindowPerchTarget: computeWindowPerchTarget,
    restoreWindowPerch: restoreWindowPerch,
    createDismissedWindowPerch: createDismissedWindowPerch,
    shouldBlockWindowPerch: shouldBlockWindowPerch,
    shouldClearDismissedWindowOnFocus: shouldClearDismissedWindowOnFocus,
    stepWindowPerchPhysics: stepWindowPerchPhysics,
    getPresentCooldown: nextPresentCooldown,
    resolveRagdollPickup: resolveRagdollPickup,
    getThrowPhysics: getThrowPhysics,
    predictThrowDistance: predictThrowDistance,
    createThrowTracker: createThrowTracker,
    updateThrowTracker: updateThrowTracker,
    recordThrowWallHit: recordThrowWallHit,
    finalizeThrowTracker: finalizeThrowTracker
  });
})(typeof window !== 'undefined' ? window : globalThis);
