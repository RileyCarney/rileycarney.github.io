/* ==========================================================================
   apps/system/mascot/ri-bridge.js
   Frozen, allowlisted shell API that lets "Ri" operate desktop windows and
   relay opt-in actions to embedded app iframes.
   ========================================================================== */
(function (root) {
  'use strict';

  var _impl = null;
  var _appCaps = new Map(); // slug -> Map(action -> { action, write, description })
  var _pending = new Map(); // reqId -> { resolve, timer }
  var _shellListeners = new Set();
  var _seq = 1;

  function onShellEvent(cb) {
    if (typeof cb !== 'function') return function () {};
    _shellListeners.add(cb);
    return function () { _shellListeners.delete(cb); };
  }

  function emitShellEvent(eventName, payload) {
    var name = String(eventName || '');
    if (!name) return;
    _shellListeners.forEach(function (fn) {
      try { fn(name, payload); } catch (_e) { /* ignore */ }
    });
  }

  function listOpenApps() {
    return _impl && typeof _impl.listOpenApps === 'function' ? _impl.listOpenApps() : [];
  }

  function registerShell(impl) {
    if (!impl || typeof impl !== 'object') return;
    _impl = impl;
  }

  function assertImpl() {
    if (!_impl) throw new Error('Ri shell bridge is not ready.');
    return _impl;
  }

  function listApps() {
    return _impl && typeof _impl.listApps === 'function' ? _impl.listApps() : [];
  }

  function findApp(slug) {
    var s = String(slug || '').trim().toLowerCase();
    if (!s) return null;
    var apps = listApps();
    for (var i = 0; i < apps.length; i++) {
      if (String(apps[i].slug || '').toLowerCase() === s) return apps[i];
    }
    return null;
  }

  function validateSlug(slug) {
    var app = findApp(slug);
    if (!app) throw new Error('Unknown app: ' + slug);
    return app.slug;
  }

  function openApp(slug) {
    var s = validateSlug(slug);
    return assertImpl().openApp(s);
  }

  function focusApp(slug) {
    var s = validateSlug(slug);
    return assertImpl().focusApp(s);
  }

  function closeApp(slug) {
    var s = validateSlug(slug);
    return assertImpl().closeApp(s);
  }

  function minimizeApp(slug) {
    var s = validateSlug(slug);
    return assertImpl().minimizeApp(s);
  }

  function maximizeApp(slug) {
    var s = validateSlug(slug);
    return assertImpl().maximizeApp(s);
  }

  function closeAllApps() {
    return assertImpl().closeAllApps();
  }

  function tileWindows() {
    return assertImpl().tileWindows();
  }

  function openManager() {
    return assertImpl().openManager();
  }

  function openCalendar(date) {
    return assertImpl().openCalendar(date);
  }

  function openNugget(nuggetId) {
    var impl = assertImpl();
    if (typeof impl.openNugget === 'function') {
      return impl.openNugget(nuggetId);
    }
    return openApp('nugget');
  }

  function registerCapabilities(slug, list) {
    if (!slug || !Array.isArray(list)) return;
    var map = new Map();
    list.forEach(function (c) {
      if (!c || typeof c.action !== 'string' || !c.action) return;
      map.set(c.action, {
        action: c.action,
        write: Boolean(c.write),
        description: String(c.description || '')
      });
    });
    _appCaps.set(String(slug), map);
  }

  function unregisterCapabilities(slug) {
    _appCaps.delete(String(slug));
  }

  function getCapabilities(slug) {
    var map = _appCaps.get(String(slug));
    return map ? Array.from(map.values()) : [];
  }

  function hasCapability(slug, action) {
    var map = _appCaps.get(String(slug));
    return Boolean(map && map.has(action));
  }

  function handleAppResult(msg, sourceSlug) {
    if (!msg || typeof msg.id !== 'string') return;
    var entry = _pending.get(msg.id);
    if (!entry) return;
    if (sourceSlug !== undefined && sourceSlug !== null && sourceSlug !== '' &&
        String(sourceSlug).trim().toLowerCase() !== String(entry.slug || '').toLowerCase()) {
      return;
    }
    _pending.delete(msg.id);
    if (entry.timer) clearTimeout(entry.timer);
    entry.resolve({
      ok: Boolean(msg.ok),
      data: msg.data,
      error: msg.error
    });
  }

  function sendToApp(slug, action, args) {
    var s = validateSlug(slug);
    if (!hasCapability(s, action)) {
      return Promise.resolve({ ok: false, error: 'Action not supported by ' + s + ': ' + action });
    }
    var impl = assertImpl();
    var id = 'ri_' + (_seq++);
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        if (_pending.has(id)) {
          _pending.delete(id);
          resolve({ ok: false, error: 'Timed out waiting for ' + s });
        }
      }, 4000);
      _pending.set(id, { slug: s, resolve: resolve, timer: timer });
      var sent = impl.sendToApp(s, {
        type: 'carnsi:ri-action',
        id: id,
        action: action,
        args: args && typeof args === 'object' ? args : {}
      });
      if (!sent) {
        clearTimeout(timer);
        _pending.delete(id);
        resolve({ ok: false, error: s + ' is not open.' });
      }
    });
  }

  function waitForCapability(slug, action, timeoutMs) {
    var limit = Math.max(200, Number(timeoutMs) || 3500);
    if (hasCapability(slug, action)) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var elapsed = 0;
      var step = 100;
      var iv = setInterval(function () {
        elapsed += step;
        if (hasCapability(slug, action)) {
          clearInterval(iv);
          resolve(true);
        } else if (elapsed >= limit) {
          clearInterval(iv);
          resolve(false);
        }
      }, step);
    });
  }

  var RiBridge = Object.freeze({
    registerShell: registerShell,
    listApps: listApps,
    findApp: findApp,
    openApp: openApp,
    focusApp: focusApp,
    closeApp: closeApp,
    minimizeApp: minimizeApp,
    maximizeApp: maximizeApp,
    closeAllApps: closeAllApps,
    tileWindows: tileWindows,
    openManager: openManager,
    openCalendar: openCalendar,
    openNugget: openNugget,
    registerCapabilities: registerCapabilities,
    unregisterCapabilities: unregisterCapabilities,
    getCapabilities: getCapabilities,
    hasCapability: hasCapability,
    handleAppResult: handleAppResult,
    sendToApp: sendToApp,
    waitForCapability: waitForCapability,
    onShellEvent: onShellEvent,
    emitShellEvent: emitShellEvent,
    listOpenApps: listOpenApps
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiBridge;
  }
  if (root) {
    root.RCRiBridge = RiBridge;
  }
})(typeof window !== 'undefined' ? window : globalThis);
