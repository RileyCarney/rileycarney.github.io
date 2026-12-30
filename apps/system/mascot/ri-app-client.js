/* ==========================================================================
   apps/system/mascot/ri-app-client.js
   Tiny opt-in client included by embedded apps so "Ri" can query declared
   capabilities and invoke allowed actions over postMessage.
   ========================================================================== */
(function (root) {
  'use strict';

  var handlers = Object.create(null);
  var caps = [];
  var installed = false;
  var emitTimes = [];

  function emit(name, data) {
    var evName = String(name || '').trim().slice(0, 48);
    if (!evName) return false;
    var now = Date.now();
    while (emitTimes.length && now - emitTimes[0] >= 1000) emitTimes.shift();
    if (emitTimes.length >= 10) return false;
    emitTimes.push(now);
    var safeData = null;
    if (data !== undefined) {
      try {
        var json = JSON.stringify(data);
        if (json.length > 2048) return false;
        safeData = JSON.parse(json);
      } catch (_e) {
        return false;
      }
    }
    post({
      type: 'carnsi:ri-app-event',
      name: evName,
      data: safeData
    });
    return true;
  }

  function isOpaqueOrigin() {
    return root.location.protocol === 'file:' || !root.location.origin || root.location.origin === 'null';
  }

  function targetOrigin() {
    return isOpaqueOrigin() ? '*' : root.location.origin;
  }

  function post(msg) {
    if (!root.parent || root.parent === root) return;
    try {
      root.parent.postMessage(msg, targetOrigin());
    } catch (_e) { /* ignore */ }
  }

  function announce() {
    post({
      type: 'carnsi:ri-capabilities',
      capabilities: caps.slice()
    });
  }

  function installListener() {
    if (installed) return;
    installed = true;
    root.addEventListener('message', async function (ev) {
      if (ev.source !== root.parent) return;
      if (!isOpaqueOrigin() && ev.origin !== root.location.origin) return;
      var data = ev.data;
      if (!data || data.type !== 'carnsi:ri-action') return;
      var id = typeof data.id === 'string' ? data.id : '';
      var action = typeof data.action === 'string' ? data.action : '';
      var fn = handlers[action];
      if (!id || !fn) {
        post({ type: 'carnsi:ri-result', id: id, ok: false, error: 'Action not supported: ' + action });
        return;
      }
      try {
        var result = await fn(data.args && typeof data.args === 'object' ? data.args : {});
        post({ type: 'carnsi:ri-result', id: id, ok: true, data: result });
      } catch (err) {
        post({
          type: 'carnsi:ri-result',
          id: id,
          ok: false,
          error: err && err.message ? err.message : String(err)
        });
      }
    });
  }

  /**
   * Register actions for this app.
   * Each entry is { handler: fn, write?: boolean, description?: string }.
   */
  function register(map) {
    if (!map || typeof map !== 'object') return;
    Object.keys(map).forEach(function (name) {
      var spec = map[name];
      var fn = typeof spec === 'function' ? spec : (spec && spec.handler);
      if (typeof fn !== 'function') return;
      handlers[name] = fn;
      caps = caps.filter(function (c) { return c.action !== name; });
      caps.push({
        action: name,
        write: Boolean(spec && spec.write),
        description: (spec && spec.description) || ''
      });
    });
    installListener();
    announce();
  }

  root.RiApp = Object.freeze({
    register: register,
    announce: announce,
    emit: emit
  });
})(typeof window !== 'undefined' ? window : globalThis);
