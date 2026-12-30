/* ==========================================================================
   apps/system/mascot/ri-npc-runtime.js
   Host runtime, permission gate, rate limiter, cross-app bridge adapter,
   and cross-NPC message bus for scriptable Custom NPCs.
   - Uses dedicated Web Worker when available over http(s)
   - Falls back to in-process worker controller on file:// or Node tests
   - Auth/lock-aware (pauses/terminates worker when locked)
   - 3-strike auto-disable on repeated runtime/budget errors
   UMD: window.RCRiNpcRuntime / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCRiNpcRuntime = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var MAX_MSG_BYTES = 1024;
  var MAX_MSG_DEPTH = 4;
  var MAX_MSG_HOPS = 4;
  var MAX_NPC_MSGS_PER_SEC = 20;
  var MAX_APP_WRITES_PER_MIN = 5;
  var MAX_STRIKES = 3;
  var MAX_LOG_ENTRIES = 120;

  function jsonDepth(val, depth) {
    var d = depth || 0;
    if (d > MAX_MSG_DEPTH + 1) return d;
    if (!val || typeof val !== 'object') return d;
    var maxD = d;
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) {
        maxD = Math.max(maxD, jsonDepth(val[i], d + 1));
      }
      return maxD;
    }
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      maxD = Math.max(maxD, jsonDepth(val[keys[k]], d + 1));
    }
    return maxD;
  }

  function sanitizePayload(val, maxBytes) {
    if (val === undefined || val === null) return null;
    try {
      var json = JSON.stringify(val);
      if (json.length > (maxBytes || MAX_MSG_BYTES)) return null;
      var parsed = JSON.parse(json);
      if (jsonDepth(parsed, 0) > MAX_MSG_DEPTH) return null;
      return parsed;
    } catch (_e) {
      return null;
    }
  }

  function hasPermission(def, perm) {
    if (!def || !def.script || !Array.isArray(def.script.permissions)) return false;
    return def.script.permissions.indexOf(perm) !== -1;
  }

  function createNpcScriptHost(opts) {
    var o = opts || {};
    var bridge = o.bridge || (root && root.RCRiBridge) || null;
    var customNpcsMod = o.customNpcsMod || (root && root.RCRiCustomNpcs) || null;
    var interpreter = o.interpreter || (root && root.RCNpcScriptInterpreter) || null;
    var workerMod = o.workerMod || (root && root.RCNpcScriptWorker) || null;
    var workerUrl = o.workerUrl || 'system/mascot/npc-script/npc-script-worker.js';
    var forceInline = Boolean(o.useInlineWorker);
    var onError = typeof o.onError === 'function' ? o.onError : null;
    var onActivity = typeof o.onActivity === 'function' ? o.onActivity : null;
    var onVarsChanged = typeof o.onVarsChanged === 'function' ? o.onVarsChanged : null;
    var onCommandApplied = typeof o.onCommandApplied === 'function' ? o.onCommandApplied : null;
    var nowFn = typeof o.now === 'function' ? o.now : Date.now;

    var defsById = Object.create(null);
    var runtimeStateRef = o.runtimeState || null;
    var envProvider = typeof o.getEnv === 'function' ? o.getEnv : function () { return { scale: 3, vw: 1024, vh: 768, floorY: 720 }; };
    var strikes = Object.create(null);
    var sessionDisabled = Object.create(null);
    var errorsByNpc = Object.create(null);
    var msgTimes = Object.create(null);
    var writeTimes = Object.create(null);
    var activityLog = [];
    var statsByNpc = Object.create(null);
    var lastTickTime = 0;
    var currentHopDepth = 0;
    var locked = false;
    var disposed = false;

    var worker = null;
    var inlineCtrl = null;
    var unsubscribeShell = null;

    function pushActivity(entry) {
      var item = Object.assign({ time: nowFn() }, entry);
      activityLog.push(item);
      if (activityLog.length > MAX_LOG_ENTRIES) activityLog.shift();
      if (onActivity) {
        try { onActivity(item); } catch (_e) { /* ignore */ }
      }
    }

    function recordError(npcId, errInfo) {
      var id = String(npcId || '');
      if (!errorsByNpc[id]) errorsByNpc[id] = [];
      var entry = {
        time: nowFn(),
        npcId: id,
        code: errInfo.code || 'RUNTIME_ERROR',
        message: errInfo.message || 'Unknown script error',
        line: errInfo.line || null,
        col: errInfo.col || null
      };
      errorsByNpc[id].push(entry);
      if (errorsByNpc[id].length > 20) errorsByNpc[id].shift();

      strikes[id] = (strikes[id] || 0) + 1;
      if (strikes[id] >= MAX_STRIKES && !sessionDisabled[id]) {
        sessionDisabled[id] = true;
        sendToWorker({ type: 'unload', npcId: id });
        pushActivity({ npcId: id, kind: 'disabled', detail: 'Auto-disabled after ' + MAX_STRIKES + ' errors' });
      }
      if (onError) {
        try { onError(entry, Boolean(sessionDisabled[id])); } catch (_e) { /* ignore */ }
      }
    }

    function checkRate(map, npcId, limit, windowMs) {
      var now = nowFn();
      if (!map[npcId]) map[npcId] = [];
      var list = map[npcId];
      while (list.length && now - list[0] >= windowMs) list.shift();
      if (list.length >= limit) return false;
      list.push(now);
      return true;
    }

    function buildSnapshot(def) {
      var snap = { apps: [], openApps: [], capabilities: {}, npcs: [] };
      if (def && hasPermission(def, 'apps:read') && bridge) {
        if (typeof bridge.listApps === 'function') {
          snap.apps = bridge.listApps().map(function (a) {
            return { slug: a.slug, title: a.title || a.slug };
          });
        }
        if (typeof bridge.listOpenApps === 'function') {
          snap.openApps = bridge.listOpenApps();
        }
        if (typeof bridge.getCapabilities === 'function') {
          for (var i = 0; i < snap.apps.length; i++) {
            var sl = snap.apps[i].slug;
            snap.capabilities[sl] = bridge.getCapabilities(sl);
          }
        }
      }
      if (def && hasPermission(def, 'npcs:read')) {
        var ids = Object.keys(defsById);
        for (var j = 0; j < ids.length; j++) {
          var other = defsById[ids[j]];
          if (!other || !other.enabled) continue;
          var actor = runtimeStateRef && runtimeStateRef.actors ? runtimeStateRef.actors[other.id] : null;
          snap.npcs.push({
            id: other.id,
            name: other.name,
            role: other.role,
            x: actor ? Math.round(actor.x) : 0,
            y: actor ? Math.round(actor.y) : 0,
            moving: actor ? Boolean(actor.moving) : false
          });
        }
      }
      return snap;
    }

    function buildActorState(npcId) {
      var actor = runtimeStateRef && runtimeStateRef.actors ? runtimeStateRef.actors[npcId] : null;
      if (!actor) return { x: 0, y: 0, dir: 1, moving: false, sleeping: false, anim: 'idle' };
      return {
        x: Math.round(actor.x),
        y: Math.round(actor.y),
        dir: actor.dir,
        moving: Boolean(actor.moving),
        sleeping: Boolean(actor.sleeping),
        anim: (actor.scriptOverride && actor.scriptOverride.anim) || 'idle'
      };
    }

    function handleCommandBatch(npcId, commands, stats) {
      var def = defsById[npcId];
      if (!def || sessionDisabled[npcId]) return;
      if (stats) statsByNpc[npcId] = stats;
      var env = envProvider();
      var actor = null;
      if (runtimeStateRef && customNpcsMod && typeof customNpcsMod.ensureActor === 'function') {
        actor = customNpcsMod.ensureActor(runtimeStateRef, def, env);
      }

      for (var i = 0; i < commands.length; i++) {
        var item = commands[i];
        if (!item || typeof item !== 'object') continue;
        var cmd = item.cmd;
        var args = item.args && typeof item.args === 'object' ? item.args : {};

        if (cmd === 'vars.set') {
          var key = String(args.key || '');
          if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
          if (!def.variables) def.variables = {};
          def.variables[key] = args.value;
          if (customNpcsMod && typeof customNpcsMod.normalizeVariables === 'function') {
            try {
              def.variables = customNpcsMod.normalizeVariables(def.variables) || {};
            } catch (e) {
              recordError(npcId, { code: 'MEMORY_LIMIT_EXCEEDED', message: e.message });
              continue;
            }
          }
          if (onVarsChanged) {
            try { onVarsChanged(npcId, Object.assign({}, def.variables)); } catch (_e) { /* ignore */ }
          }
          continue;
        }

        if (cmd === 'apps.access') {
          if (!hasPermission(def, 'apps:read')) {
            recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: apps:read' });
          }
          continue;
        }

        if (cmd === 'npcs.access') {
          if (!hasPermission(def, 'npcs:read')) {
            recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: npcs:read' });
          }
          continue;
        }

        if (cmd === 'apps.open' || cmd === 'apps.focus') {
          if (!hasPermission(def, 'apps:control')) {
            recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: apps:control' });
            continue;
          }
          if (!bridge) continue;
          var targetSlug = String(args.slug || '').trim();
          try {
            if (cmd === 'apps.open' && typeof bridge.openApp === 'function') {
              bridge.openApp(targetSlug);
            } else if (cmd === 'apps.focus' && typeof bridge.focusApp === 'function') {
              bridge.focusApp(targetSlug);
            }
            pushActivity({ npcId: npcId, kind: cmd, target: targetSlug });
          } catch (e) {
            recordError(npcId, { code: 'BRIDGE_ERROR', message: e && e.message ? e.message : String(e) });
          }
          continue;
        }

        if (cmd === 'apps.call') {
          var slug = String(args.slug || '').trim();
          var action = String(args.action || '').trim();
          var callId = String(args.callId || '');
          if (!bridge || typeof bridge.sendToApp !== 'function') {
            sendToWorker({ type: 'app-call-result', npcId: npcId, callId: callId, result: { ok: false, error: 'Bridge unavailable' } });
            continue;
          }
          var caps = typeof bridge.getCapabilities === 'function' ? bridge.getCapabilities(slug) : [];
          var cap = null;
          for (var ci = 0; ci < caps.length; ci++) {
            if (caps[ci] && caps[ci].action === action) { cap = caps[ci]; break; }
          }
          if (!cap) {
            sendToWorker({ type: 'app-call-result', npcId: npcId, callId: callId, result: { ok: false, error: 'Unsupported action: ' + slug + '.' + action } });
            continue;
          }
          if (cap.write) {
            var writePerm = 'apps:write:' + slug;
            if (!hasPermission(def, writePerm)) {
              recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: ' + writePerm });
              sendToWorker({ type: 'app-call-result', npcId: npcId, callId: callId, result: { ok: false, error: 'Missing permission: ' + writePerm } });
              continue;
            }
            if (!checkRate(writeTimes, npcId, MAX_APP_WRITES_PER_MIN, 60000)) {
              recordError(npcId, { code: 'RATE_LIMITED', message: 'App write rate limit exceeded (5/min).' });
              sendToWorker({ type: 'app-call-result', npcId: npcId, callId: callId, result: { ok: false, error: 'Rate limit exceeded' } });
              continue;
            }
          } else if (!hasPermission(def, 'apps:read')) {
            recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: apps:read' });
            sendToWorker({ type: 'app-call-result', npcId: npcId, callId: callId, result: { ok: false, error: 'Missing permission: apps:read' } });
            continue;
          }
          pushActivity({ npcId: npcId, kind: cap.write ? 'apps.write' : 'apps.read', target: slug + '.' + action });
          Promise.resolve(bridge.sendToApp(slug, action, args.args || {})).then(
            (function (tNpcId, tCallId) {
              return function (res) {
                sendToWorker({ type: 'app-call-result', npcId: tNpcId, callId: tCallId, result: sanitizePayload(res, 2048) });
              };
            })(npcId, callId),
            (function (tNpcId, tCallId) {
              return function (err) {
                sendToWorker({ type: 'app-call-result', npcId: tNpcId, callId: tCallId, result: { ok: false, error: err && err.message ? err.message : String(err) } });
              };
            })(npcId, callId)
          );
          continue;
        }

        if (cmd === 'npcs.send' || cmd === 'npcs.broadcast') {
          if (!hasPermission(def, 'npcs:message')) {
            recordError(npcId, { code: 'PERMISSION_DENIED', message: 'Missing permission: npcs:message' });
            continue;
          }
          if (!checkRate(msgTimes, npcId, MAX_NPC_MSGS_PER_SEC, 1000)) {
            recordError(npcId, { code: 'RATE_LIMITED', message: 'NPC message rate limit exceeded (20/s).' });
            continue;
          }
          if (currentHopDepth >= MAX_MSG_HOPS) {
            recordError(npcId, { code: 'HOP_LIMIT', message: 'NPC message hop limit exceeded.' });
            continue;
          }
          var topic = String(args.topic || '').slice(0, 48);
          var payload = sanitizePayload(args.data, MAX_MSG_BYTES);
          currentHopDepth += 1;
          try {
            if (cmd === 'npcs.send') {
              var toId = String(args.toId || '');
              if (toId && toId !== npcId && defsById[toId]) {
                dispatchEvent('npc:message', [npcId, topic, payload], toId);
                pushActivity({ npcId: npcId, kind: 'npcs.send', target: toId + ':' + topic });
              }
            } else {
              var allIds = Object.keys(defsById);
              for (var bi = 0; bi < allIds.length; bi++) {
                if (allIds[bi] !== npcId) {
                  dispatchEvent('npc:message', [npcId, topic, payload], allIds[bi]);
                }
              }
              pushActivity({ npcId: npcId, kind: 'npcs.broadcast', target: topic });
            }
          } finally {
            currentHopDepth -= 1;
          }
          continue;
        }

        // Standard npc.* visual/motion commands
        if (actor && customNpcsMod && typeof customNpcsMod.applyScriptCommand === 'function') {
          var applied = customNpcsMod.applyScriptCommand(actor, def, item, env);
          if (applied && onCommandApplied) {
            try { onCommandApplied(npcId, item); } catch (_e) { /* ignore */ }
          }
        } else if (onCommandApplied) {
          try { onCommandApplied(npcId, item); } catch (_e) { /* ignore */ }
        }
      }
    }

    function handleWorkerMessage(msg) {
      if (!msg || typeof msg !== 'object' || disposed) return;
      if (msg.type === 'commands') {
        handleCommandBatch(msg.npcId, msg.commands || [], msg.stats);
      } else if (msg.type === 'error') {
        recordError(msg.npcId, msg);
      } else if (msg.type === 'loaded' && msg.stats) {
        statsByNpc[msg.npcId] = msg.stats;
      }
    }

    function ensureBackend() {
      if (disposed || locked) return false;
      if (worker || inlineCtrl) return true;
      var canUseRealWorker = (
        !forceInline &&
        typeof Worker === 'function' &&
        root &&
        root.location &&
        root.location.protocol !== 'file:'
      );
      if (canUseRealWorker) {
        try {
          worker = new Worker(workerUrl);
          worker.onmessage = function (ev) { if (ev && ev.data) handleWorkerMessage(ev.data); };
          worker.onerror = function (err) {
            pushActivity({ npcId: '*', kind: 'worker-error', detail: err && err.message ? err.message : 'Worker error' });
          };
          return true;
        } catch (_e) {
          worker = null;
        }
      }
      if (workerMod && typeof workerMod.createWorkerController === 'function' && interpreter) {
        inlineCtrl = workerMod.createWorkerController(interpreter, handleWorkerMessage);
        return true;
      }
      return false;
    }

    function sendToWorker(msg) {
      if (disposed || locked) return;
      if (worker) {
        try { worker.postMessage(msg); } catch (_e) { /* ignore */ }
      } else if (inlineCtrl) {
        inlineCtrl.handleMessage(msg);
      }
    }

    function terminateBackend() {
      if (worker) {
        try { worker.terminate(); } catch (_e) { /* ignore */ }
        worker = null;
      }
      inlineCtrl = null;
      lastTickTime = 0;
    }

    function loadNpcDef(def) {
      if (!def || !def.enabled || !def.script || !def.script.enabled || !def.script.source.trim()) return;
      if (sessionDisabled[def.id]) return;
      if (!ensureBackend()) return;
      sendToWorker({
        type: 'load',
        npcId: def.id,
        source: def.script.source,
        state: buildActorState(def.id),
        variables: def.variables || {},
        snapshot: buildSnapshot(def),
        seed: def.id
      });
      sendToWorker({
        type: 'dispatch',
        npcId: def.id,
        event: 'spawn',
        args: [],
        state: buildActorState(def.id),
        snapshot: buildSnapshot(def)
      });
    }

    function syncDefs(defs) {
      var list = Array.isArray(defs) ? defs : [];
      var nextIds = Object.create(null);
      for (var i = 0; i < list.length; i++) {
        var def = list[i];
        if (!def || !def.id) continue;
        nextIds[def.id] = true;
        var prev = defsById[def.id];
        defsById[def.id] = def;
        var shouldRun = Boolean(def.enabled && def.script && def.script.enabled && def.script.source && def.script.source.trim());
        var prevRan = Boolean(prev && prev.enabled && prev.script && prev.script.enabled && prev.script.source === (def.script && def.script.source));
        if (!shouldRun) {
          sendToWorker({ type: 'unload', npcId: def.id });
        } else if (!prevRan) {
          delete sessionDisabled[def.id];
          strikes[def.id] = 0;
          loadNpcDef(def);
        }
      }
      var oldKeys = Object.keys(defsById);
      for (var k = 0; k < oldKeys.length; k++) {
        if (!nextIds[oldKeys[k]]) {
          sendToWorker({ type: 'unload', npcId: oldKeys[k] });
          delete defsById[oldKeys[k]];
        }
      }
    }

    function setLocked(nextLocked) {
      var isLocked = Boolean(nextLocked);
      if (isLocked === locked) return;
      locked = isLocked;
      if (locked) {
        terminateBackend();
      } else {
        var ids = Object.keys(defsById);
        for (var i = 0; i < ids.length; i++) {
          loadNpcDef(defsById[ids[i]]);
        }
      }
    }

    function dispatchEvent(eventName, args, targetNpcId) {
      if (disposed || locked) return;
      var ev = String(eventName || '');
      var dispatchArgs = Array.isArray(args) ? args : [];
      if (ev === 'tick') {
        var env = envProvider();
        var minGapMs = (env && env.reduced) ? 500 : 100;
        var now = nowFn();
        if (now - lastTickTime < minGapMs) return;
        var prevTickTime = lastTickTime;
        lastTickTime = now;
        var rawDt = dispatchArgs.length > 0 ? (Number(dispatchArgs[0]) || 0) : 0;
        var effectiveDt = prevTickTime > 0
          ? Math.min(1, Math.max(rawDt, (now - prevTickTime) / 1000))
          : (rawDt || (minGapMs / 1000));
        dispatchArgs = [effectiveDt];
      }
      if (!worker && !inlineCtrl) return;
      var list = targetNpcId ? [targetNpcId] : Object.keys(defsById);
      for (var i = 0; i < list.length; i++) {
        var id = list[i];
        var def = defsById[id];
        if (!def || !def.enabled || !def.script || !def.script.enabled || sessionDisabled[id]) continue;
        sendToWorker({
          type: 'dispatch',
          npcId: id,
          event: ev,
          args: dispatchArgs,
          state: buildActorState(id),
          snapshot: buildSnapshot(def)
        });
      }
    }

    function attachRuntimeState(rt) {
      runtimeStateRef = rt;
    }

    function resetNpc(npcId) {
      delete sessionDisabled[npcId];
      strikes[npcId] = 0;
      errorsByNpc[npcId] = [];
      if (defsById[npcId]) loadNpcDef(defsById[npcId]);
    }

    if (bridge && typeof bridge.onShellEvent === 'function') {
      unsubscribeShell = bridge.onShellEvent(function (evName, payload) {
        if (evName === 'app:opened' || evName === 'app:closed' || evName === 'app:focused') {
          dispatchEvent(evName, [payload && payload.slug ? String(payload.slug) : '']);
        } else if (evName === 'app:event' && payload) {
          dispatchEvent('app:event', [String(payload.slug || ''), String(payload.name || ''), sanitizePayload(payload.data, 2048)]);
        }
      });
    }

    function dispose() {
      disposed = true;
      terminateBackend();
      if (unsubscribeShell) {
        try { unsubscribeShell(); } catch (_e) { /* ignore */ }
        unsubscribeShell = null;
      }
    }

    return {
      syncDefs: syncDefs,
      setLocked: setLocked,
      dispatchEvent: dispatchEvent,
      attachRuntimeState: attachRuntimeState,
      resetNpc: resetNpc,
      getErrors: function (npcId) { return npcId ? (errorsByNpc[npcId] || []).slice() : Object.assign({}, errorsByNpc); },
      getActivityLog: function () { return activityLog.slice(); },
      getStats: function (npcId) { return npcId ? (statsByNpc[npcId] || null) : Object.assign({}, statsByNpc); },
      isSessionDisabled: function (npcId) { return Boolean(sessionDisabled[npcId]); },
      isLocked: function () { return locked; },
      dispose: dispose
    };
  }

  return {
    MAX_MSG_BYTES: MAX_MSG_BYTES,
    MAX_MSG_DEPTH: MAX_MSG_DEPTH,
    MAX_MSG_HOPS: MAX_MSG_HOPS,
    MAX_NPC_MSGS_PER_SEC: MAX_NPC_MSGS_PER_SEC,
    MAX_APP_WRITES_PER_MIN: MAX_APP_WRITES_PER_MIN,
    MAX_STRIKES: MAX_STRIKES,
    hasPermission: hasPermission,
    createNpcScriptHost: createNpcScriptHost
  };
});
