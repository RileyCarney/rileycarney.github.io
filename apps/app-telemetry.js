/* ==========================================================================
   apps/app-telemetry.js — Separate-window telemetry reporter for carn.si/apps
   Reports clicks, keystrokes, and process/activity metrics to window.opener
   via postMessage (works on both http(s):// and file:// origins).
   Zero external dependencies. CSP-safe (script-src 'self').
   ========================================================================== */
(function () {
  'use strict';

  if (window.__carnsiTelemetryLoaded) return;
  window.__carnsiTelemetryLoaded = true;

  // Only report when opened as a standalone window/tab from carn.si/apps.
  // Embedded iframes are tracked directly by the parent window.
  if (window.top !== window.self) return;
  if (!window.opener || window.opener === window) return;

  const HEARTBEAT_MS = 1500;
  const startTime = Date.now();
  let lastFrameTs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
  let eventLoopLagMs = 0;
  let rafActive = false;
  let cachedGpu = null;

  function detectSlug() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromParam = (params.get('carnsi_app') || '').trim();
      if (fromParam) return fromParam;
    } catch (_err) {
      // Ignore invalid URL
    }
    try {
      const parts = String(window.location.pathname || '')
        .replace(/\\/g, '/')
        .split('/')
        .filter(Boolean);
      if (parts.length > 0) {
        const last = parts[parts.length - 1];
        if (/\.html?$/i.test(last) && parts.length >= 2) {
          return parts[parts.length - 2];
        }
        return last;
      }
    } catch (_err) {
      // Ignore
    }
    return 'unknown';
  }

  const slug = detectSlug();
  const targetOrigin = (window.location.origin && window.location.origin !== 'null')
    ? window.location.origin
    : '*';

  function getGpuLabel() {
    if (cachedGpu !== null) return cachedGpu;
    cachedGpu = 'WebGL N/A';
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const raw = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        if (raw) {
          cachedGpu = String(raw)
            .replace(/^ANGLE\s*\([^,]*,\s*/i, '')
            .replace(/,\s*OpenGL.*$/i, '')
            .replace(/\)$/, '')
            .trim()
            .slice(0, 32);
        } else {
          cachedGpu = 'WebGL';
        }
      }
    } catch (_err) {
      cachedGpu = 'WebGL';
    }
    return cachedGpu;
  }

  function startLagProbe() {
    if (rafActive || typeof requestAnimationFrame !== 'function') return;
    rafActive = true;
    lastFrameTs = performance.now();
    const tick = function (now) {
      const delta = now - lastFrameTs;
      lastFrameTs = now;
      const lag = Math.max(0, delta - 16.67);
      eventLoopLagMs = eventLoopLagMs * 0.7 + lag * 0.3;
      if (document.visibilityState !== 'hidden') {
        requestAnimationFrame(tick);
      } else {
        rafActive = false;
      }
    };
    requestAnimationFrame(tick);
  }

  function send(payload) {
    try {
      if (!window.opener || window.opener.closed) return;
      payload.type = 'carnsi:external-telemetry';
      payload.slug = slug;
      payload.title = document.title ? document.title.replace(/\s*[—–-]\s*carn\.si.*$/i, '').trim() : slug;
      payload.timestamp = Date.now();
      window.opener.postMessage(payload, targetOrigin);
    } catch (_err) {
      // Opener unavailable
    }
  }

  function getStatus() {
    if (document.visibilityState === 'hidden') return 'Background';
    try {
      if (document.hasFocus()) return 'Active';
    } catch (_err) {
      // Ignore
    }
    return 'Running';
  }

  function sendHeartbeat() {
    let domNodes = 0;
    try {
      if (document.getElementsByTagName) {
        domNodes = document.getElementsByTagName('*').length;
      }
    } catch (_err) {
      domNodes = 0;
    }

    const memMeasured = Boolean(
      typeof performance !== 'undefined' &&
      performance.memory &&
      performance.memory.usedJSHeapSize > 0
    );
    const memoryMb = memMeasured
      ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1))
      : null;

    const cores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
      ? navigator.hardwareConcurrency
      : null;
    const deviceMemGb = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0
      ? navigator.deviceMemory
      : null;
    const gpu = getGpuLabel();

    const parts = ['DOM ' + domNodes];
    if (cores) parts.push(cores + 'C');
    else if (gpu && gpu !== 'WebGL N/A') parts.push(gpu);

    const cpuPct = Number(Math.min(96, Math.max(0.4, 1.1 + eventLoopLagMs * 1.4)).toFixed(1));

    send({
      event: 'heartbeat',
      status: getStatus(),
      domNodes: domNodes,
      memoryMb: memoryMb,
      memoryEstimated: !memMeasured,
      cpuPct: cpuPct,
      eventLoopLagMs: Number(eventLoopLagMs.toFixed(2)),
      cores: cores,
      deviceMemGb: deviceMemGb,
      gpu: gpu,
      hwDetail: parts.join(' / '),
      uptimeMs: Math.max(0, Date.now() - startTime)
    });
  }

  document.addEventListener('click', function () {
    // Avoid double-counting if parent already attached a direct same-origin listener
    if (document.__carnsiStatsBound) return;
    send({ event: 'click' });
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e && e.repeat) return;
    if (document.__carnsiStatsBound) return;
    send({ event: 'keydown' });
  }, true);

  window.addEventListener('focus', sendHeartbeat);
  window.addEventListener('blur', sendHeartbeat);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      startLagProbe();
    }
    sendHeartbeat();
  });

  window.addEventListener('load', function () {
    startLagProbe();
    sendHeartbeat();
  });

  window.addEventListener('pagehide', function () {
    send({
      event: 'unload',
      uptimeMs: Math.max(0, Date.now() - startTime)
    });
  });

  window.addEventListener('message', function (e) {
    const data = e && e.data;
    if (!data || data.type !== 'carnsi:external-close') return;
    if (e.source !== window.opener) return;
    const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
    if (!isOpaque && e.origin !== window.location.origin) return;
    try {
      window.close();
    } catch (_err) {
      // Ignore if browser blocks programmatic close
    }
  });

  startLagProbe();
  sendHeartbeat();
  window.setInterval(function () {
    if (!window.opener || window.opener.closed) return;
    sendHeartbeat();
  }, HEARTBEAT_MS);
})();
