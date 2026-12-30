/* ==========================================================================
   apps/system/mascot/npc-script/npc-script-worker.js
   Dedicated Web Worker entry point AND reusable controller factory for
   running isolated Custom NPC ES5 scripts via interpreter.js.
   - Zero eval(), zero DOM access, zero network access
   - One isolated sandbox per NPC id
   - Supports both real Web Worker mode and inline fallback (file:// / tests)
   UMD: globalThis.RCNpcScriptWorker / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';

  var isDedicatedWorker = (
    typeof WorkerGlobalScope !== 'undefined' &&
    typeof self !== 'undefined' &&
    self instanceof WorkerGlobalScope
  );

  if (isDedicatedWorker) {
    if (!self.RCNpcScriptInterpreter && typeof importScripts === 'function') {
      importScripts('./interpreter.js');
    }
    var api = factory(self.RCNpcScriptInterpreter);
    var controller = api.createWorkerController(self.RCNpcScriptInterpreter, function (msg) {
      self.postMessage(msg);
    });
    self.addEventListener('message', function (ev) {
      if (ev && ev.data) controller.handleMessage(ev.data);
    });
    return;
  }

  var modApi = factory(root && root.RCNpcScriptInterpreter);
  if (typeof module === 'object' && module.exports) {
    module.exports = modApi;
  }
  if (root) {
    root.RCNpcScriptWorker = modApi;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function cloneSafe(val, depth) {
    if ((depth || 0) > 6) return null;
    if (val === null || val === undefined) return val;
    var t = typeof val;
    if (t === 'number' || t === 'string' || t === 'boolean') return val;
    if (Array.isArray(val)) {
      var arr = [];
      for (var i = 0; i < val.length && i < 64; i++) {
        arr.push(cloneSafe(val[i], (depth || 0) + 1));
      }
      return arr;
    }
    if (t === 'object') {
      var out = {};
      var keys = Object.keys(val);
      for (var k = 0; k < keys.length && k < 64; k++) {
        var key = keys[k];
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        out[key] = cloneSafe(val[key], (depth || 0) + 1);
      }
      return out;
    }
    return null;
  }

  function makeSeededRandom(seedInput) {
    var seed = 0;
    var str = String(seedInput || 'carnsi');
    for (var i = 0; i < str.length; i++) seed = (seed * 31 + str.charCodeAt(i)) | 0;
    var state = (seed ^ 0x6d2b79f5) >>> 0;
    function next() {
      state = (state + 0x6d2b79f5) >>> 0;
      var t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return Object.freeze({
      next: next,
      int: function (a, b) {
        var lo = Math.ceil(Number(a) || 0);
        var hi = Math.floor(Number(b) || lo);
        if (hi < lo) { var tmp = lo; lo = hi; hi = tmp; }
        return lo + Math.floor(next() * (hi - lo + 1));
      },
      pick: function (list) {
        if (!Array.isArray(list) || list.length === 0) return undefined;
        return list[Math.floor(next() * list.length)];
      }
    });
  }

  function createWorkerController(interpreter, emitFn) {
    var instances = Object.create(null);
    var emit = typeof emitFn === 'function' ? emitFn : function () {};

    function reportError(npcId, err) {
      emit({
        type: 'error',
        npcId: npcId,
        code: (err && err.code) || 'RUNTIME_ERROR',
        message: (err && err.message) ? err.message : String(err),
        line: (err && typeof err.line === 'number') ? err.line : null,
        col: (err && typeof err.col === 'number') ? err.col : null
      });
    }

    function createNpcInstance(msg) {
      var npcId = String(msg.npcId || '');
      var source = String(msg.source || '');
      var actorState = cloneSafe(msg.state || {}) || {};
      var vars = cloneSafe(msg.variables || {}) || {};
      var snapshot = cloneSafe(msg.snapshot || { apps: [], openApps: [], capabilities: {}, npcs: [] }) || {};
      var handlers = Object.create(null);
      var timers = [];
      var timerSeq = 1;
      var callSeq = 1;
      var pendingCalls = Object.create(null);
      var outbox = [];

      function pushCmd(cmd, args) {
        if (outbox.length >= 120) return;
        outbox.push({ cmd: cmd, args: cloneSafe(args || {}) });
      }

      function makeThenable(callId) {
        var entry = { cbs: [], resolved: false, value: undefined };
        pendingCalls[callId] = entry;
        return {
          then: function (cb) {
            if (!cb) return;
            if (entry.resolved) {
              try { inst.sandbox.invoke(cb, [entry.value]); } catch (err) { reportError(npcId, err); }
            } else {
              entry.cbs.push(cb);
            }
          }
        };
      }

      var hostGlobals = {
        on: function (eventName, fn) {
          var ev = String(eventName || '').trim();
          if (!ev || !fn) return;
          if (!handlers[ev]) handlers[ev] = [];
          if (handlers[ev].length < 16) handlers[ev].push(fn);
        },
        npc: Object.freeze({
          play: function (name, opts) {
            var o = opts && typeof opts === 'object' ? opts : {};
            pushCmd('play', { name: String(name || ''), loop: o.loop, then: o.then });
          },
          stop: function () { pushCmd('stop', {}); },
          moveTo: function (x, opts) {
            var o = opts && typeof opts === 'object' ? opts : {};
            pushCmd('moveTo', { x: Number(x), speed: o.speed });
          },
          face: function (target) {
            if (typeof target === 'number') pushCmd('face', { x: target });
            else pushCmd('face', { target: String(target || '') });
          },
          hop: function () { pushCmd('hop', {}); },
          sleep: function () { pushCmd('sleep', {}); },
          wake: function () { pushCmd('wake', {}); },
          setScale: function (sc) { pushCmd('setScale', { scale: Number(sc) }); },
          say: function (text, ms) { pushCmd('say', { text: String(text || ''), ms: Number(ms) || 3200 }); },
          getState: function () { return cloneSafe(actorState); },
          setFeature: function (key, value) { pushCmd('setFeature', { key: String(key || ''), value: Boolean(value) }); },
          vars: Object.freeze({
            get: function (k) {
              var key = String(k || '');
              return Object.prototype.hasOwnProperty.call(vars, key) ? cloneSafe(vars[key]) : undefined;
            },
            set: function (k, v) {
              var key = String(k || '');
              if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') return;
              vars[key] = cloneSafe(v);
              pushCmd('vars.set', { key: key, value: vars[key] });
            }
          })
        }),
        npcs: Object.freeze({
          list: function () {
            pushCmd('npcs.access', { op: 'list' });
            return cloneSafe(snapshot.npcs || []);
          },
          get: function (id) {
            pushCmd('npcs.access', { op: 'get', id: String(id || '') });
            var list = snapshot.npcs || [];
            var target = String(id || '');
            for (var i = 0; i < list.length; i++) {
              if (list[i] && list[i].id === target) return cloneSafe(list[i]);
            }
            return null;
          },
          send: function (toId, topic, data) {
            pushCmd('npcs.send', { toId: String(toId || ''), topic: String(topic || ''), data: cloneSafe(data) });
          },
          broadcast: function (topic, data) {
            pushCmd('npcs.broadcast', { topic: String(topic || ''), data: cloneSafe(data) });
          }
        }),
        apps: Object.freeze({
          list: function () {
            pushCmd('apps.access', { op: 'list' });
            return cloneSafe(snapshot.apps || []);
          },
          isOpen: function (slug) {
            var s = String(slug || '');
            pushCmd('apps.access', { op: 'isOpen', slug: s });
            return Array.isArray(snapshot.openApps) && snapshot.openApps.indexOf(s) !== -1;
          },
          capabilities: function (slug) {
            var s = String(slug || '');
            pushCmd('apps.access', { op: 'capabilities', slug: s });
            var caps = snapshot.capabilities && snapshot.capabilities[s];
            return cloneSafe(Array.isArray(caps) ? caps : []);
          },
          open: function (slug) {
            pushCmd('apps.open', { slug: String(slug || '') });
          },
          focus: function (slug) {
            pushCmd('apps.focus', { slug: String(slug || '') });
          },
          call: function (slug, action, args) {
            var callId = 'c_' + npcId + '_' + (callSeq++);
            pushCmd('apps.call', {
              callId: callId,
              slug: String(slug || ''),
              action: String(action || ''),
              args: cloneSafe(args || {})
            });
            return makeThenable(callId);
          }
        }),
        timer: Object.freeze({
          after: function (ms, name) {
            var nm = String(name || '');
            if (!nm || timers.length >= 24) return;
            var delay = Math.max(50, Math.min(3600000, Number(ms) || 1000));
            timers.push({ id: timerSeq++, name: nm, interval: delay, remaining: delay, repeat: false });
          },
          every: function (ms, name) {
            var nm = String(name || '');
            if (!nm || timers.length >= 24) return;
            var delay = Math.max(100, Math.min(3600000, Number(ms) || 1000));
            for (var i = timers.length - 1; i >= 0; i--) {
              if (timers[i].name === nm) timers.splice(i, 1);
            }
            timers.push({ id: timerSeq++, name: nm, interval: delay, remaining: delay, repeat: true });
          },
          clear: function (name) {
            var nm = String(name || '');
            for (var i = timers.length - 1; i >= 0; i--) {
              if (timers[i].name === nm) timers.splice(i, 1);
            }
          }
        }),
        random: makeSeededRandom(npcId + ':' + (msg.seed || 1)),
        clock: Object.freeze({
          now: function () { return Date.now(); }
        })
      };

      var sandbox = interpreter.createSandbox(hostGlobals, msg.budget);
      var inst = {
        npcId: npcId,
        sandbox: sandbox,
        handlers: handlers,
        timers: timers,
        pendingCalls: pendingCalls,
        outbox: outbox,
        setState: function (nextState) { actorState = cloneSafe(nextState || {}) || {}; },
        setSnapshot: function (nextSnap) { snapshot = cloneSafe(nextSnap || snapshot) || snapshot; },
        setVars: function (nextVars) { vars = cloneSafe(nextVars || {}) || {}; },
        flush: function () {
          if (outbox.length > 0) {
            var batch = outbox.splice(0, outbox.length);
            emit({
              type: 'commands',
              npcId: npcId,
              commands: batch,
              stats: sandbox.getStats()
            });
          }
        }
      };

      try {
        sandbox.run(source, msg.budget);
        instances[npcId] = inst;
        inst.flush();
        emit({ type: 'loaded', npcId: npcId, stats: sandbox.getStats() });
      } catch (err) {
        reportError(npcId, err);
      }
    }

    function dispatchToInstance(inst, eventName, args) {
      var list = inst.handlers[eventName];
      if (!list || !list.length) return;
      for (var i = 0; i < list.length; i++) {
        try {
          inst.sandbox.invoke(list[i], args);
        } catch (err) {
          reportError(inst.npcId, err);
          break;
        }
      }
    }

    function handleMessage(msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'load') {
        if (!interpreter) {
          reportError(String(msg.npcId || ''), new Error('NPC script interpreter is unavailable.'));
          return;
        }
        createNpcInstance(msg);
        return;
      }
      if (msg.type === 'unload') {
        delete instances[String(msg.npcId || '')];
        return;
      }
      if (msg.type === 'sync-state') {
        var sInst = instances[String(msg.npcId || '')];
        if (!sInst) return;
        if (msg.state) sInst.setState(msg.state);
        if (msg.snapshot) sInst.setSnapshot(msg.snapshot);
        if (msg.variables) sInst.setVars(msg.variables);
        return;
      }
      if (msg.type === 'app-call-result') {
        var cInst = instances[String(msg.npcId || '')];
        if (!cInst) return;
        var entry = cInst.pendingCalls[msg.callId];
        if (!entry) return;
        delete cInst.pendingCalls[msg.callId];
        entry.resolved = true;
        entry.value = cloneSafe(msg.result);
        for (var ci = 0; ci < entry.cbs.length; ci++) {
          try {
            cInst.sandbox.invoke(entry.cbs[ci], [entry.value]);
          } catch (err) {
            reportError(cInst.npcId, err);
          }
        }
        cInst.flush();
        return;
      }
      if (msg.type === 'dispatch') {
        var eventName = String(msg.event || '');
        var args = Array.isArray(msg.args) ? msg.args : [];
        var targetId = msg.npcId ? String(msg.npcId) : null;
        var ids = targetId ? [targetId] : Object.keys(instances);
        for (var i = 0; i < ids.length; i++) {
          var inst = instances[ids[i]];
          if (!inst) continue;
          if (msg.state && targetId) inst.setState(msg.state);
          if (msg.snapshot) inst.setSnapshot(msg.snapshot);
          if (eventName === 'tick') {
            var dtMs = Math.max(0, (Number(args[0]) || 0) * 1000);
            for (var ti = inst.timers.length - 1; ti >= 0; ti--) {
              var tm = inst.timers[ti];
              tm.remaining -= dtMs;
              if (tm.remaining <= 0) {
                var tmName = tm.name;
                if (tm.repeat) {
                  tm.remaining = tm.interval;
                } else {
                  inst.timers.splice(ti, 1);
                }
                dispatchToInstance(inst, 'timer', [tmName]);
              }
            }
          }
          dispatchToInstance(inst, eventName, args);
          inst.flush();
        }
      }
    }

    return {
      handleMessage: handleMessage,
      getLoadedIds: function () { return Object.keys(instances); }
    };
  }

  return {
    createWorkerController: createWorkerController
  };
});
