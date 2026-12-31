/* ==========================================================================
   apps/system/auth/boot.js
   Startup sequence:
     1. Run ML-KEM-512 + Argon2id + AES-256-GCM self-test (halts on failure).
     2. Install RCSecureStore guest-mode shim BEFORE desktop scripts run.
     3. Dynamically load desktop scripts sequentially.
     4. Present scrollable profile-tile login screen (dismissible -> guest mode).
   ========================================================================== */
(function () {
  'use strict';

  /* Back-to-hub links inside an embedded app window: close the window immediately
     instead of running the POST/login overlay or booting the hub inside an iframe. */
  if (window !== window.top) {
    document.documentElement.style.display = 'none';
    try {
      const isOpaque = window.location.protocol === 'file:' || !window.location.origin || window.location.origin === 'null';
      window.parent.postMessage({ type: 'carnsi:close-embedded-app' }, isOpaque ? '*' : window.location.origin);
    } catch (_e) { /* ignore */ }
    return;
  }

  const blankSiteCfg = (typeof window !== 'undefined' && window.__CARNSI_BLANK_SITE__) || null;
  const DESKTOP_SCRIPTS = [
    '../js/loader.js',
    'app-store.js',
    'app-loader.js',
    'system/hub-export.js',
    'system/app-manager/app-manager.js?v=2',
    'system/marketplace/marketplace.js',
    'system/global-search.js?v=1',
    'system/mobile/switcher.js?v=1',
    'apps.min.js?v=12',
    'calendar/calendar-data.js',
    'ui-extras.js'
  ].filter(function (src) {
    if (blankSiteCfg && blankSiteCfg.systemAppsOnly && src === 'calendar/calendar-data.js') {
      return false;
    }
    return true;
  });

  function showBootError(msg) {
    const overlay = document.createElement('div');
    overlay.id = 'rc-boot-overlay';
    overlay.className = 'rc-boot-overlay';
    overlay.setAttribute('role', 'alert');
    overlay.setAttribute('aria-label', 'System startup error');

    const card = document.createElement('div');
    card.className = 'rc-boot-card';

    const titlebar = document.createElement('div');
    titlebar.className = 'retro-titlebar';
    const left = document.createElement('div');
    left.className = 'retro-titlebar-left';
    const title = document.createElement('span');
    title.className = 'retro-titlebar-title';
    title.textContent = 'CARN.SI — Boot Error';
    left.appendChild(title);
    titlebar.appendChild(left);

    const body = document.createElement('div');
    body.className = 'rc-boot-body';
    const err = document.createElement('div');
    err.className = 'rc-boot-error';
    err.textContent = 'BOOT HALTED: ' + msg;
    body.appendChild(err);

    card.appendChild(titlebar);
    card.appendChild(body);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  const _scriptLoads = new Map();
  function loadScript(src) {
    if (_scriptLoads.has(src)) return _scriptLoads.get(src);
    const p = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () {
        _scriptLoads.delete(src);
        reject(new Error('Failed to load ' + src));
      };
      document.body.appendChild(s);
    });
    _scriptLoads.set(src, p);
    return p;
  }
  window.__carnsiLoadScript = loadScript;

  async function boot() {
    try {
      if (window.__CARNSI_DB_RESTORE_PROMISE__) {
        try { await window.__CARNSI_DB_RESTORE_PROMISE__; } catch (_e) { /* ignore */ }
      }

      if (!window.RCVaultCore || !window.RCCrypto || !window.MLKEM512 || !window.Argon2id) {
        throw new Error('Crypto modules failed to load.');
      }

      window.RCVaultCore.runCryptoSelfTest();

      // Install guest-mode storage shim BEFORE desktop scripts run so no guest writes leak.
      if (window.RCSecureStore && typeof window.RCSecureStore.installShims === 'function') {
        window.RCSecureStore.installShims();
      }

      // Restore tab-scoped session so returning from an app doesn't force re-login.
      if (window.RCSession && typeof window.RCSession.restore === 'function') {
        await window.RCSession.restore();
      }

      // Show Sign In window FIRST when at least one local profile exists or the device is locked to an org.
      // First-time visitors (0 profiles, unlocked device) enter Guest mode immediately without a login wall.
      const profileCount = (window.RCProfiles && typeof window.RCProfiles.listProfiles === 'function')
        ? window.RCProfiles.listProfiles().length
        : 0;
      const deviceLocked = Boolean(
        window.RCIAM &&
        typeof window.RCIAM.isDeviceLocked === 'function' &&
        window.RCIAM.isDeviceLocked()
      );
      if ((profileCount > 0 || deviceLocked) && window.RCLoginUI && typeof window.RCLoginUI.showStartupLogin === 'function') {
        await window.RCLoginUI.showStartupLogin();
      }

      await Promise.all(DESKTOP_SCRIPTS.map(loadScript));

      // Start Ri mascot (climbs for both profiles and guests) and bind helper.
      if (!(blankSiteCfg && blankSiteCfg.noNpcs)) {
        if (window.RCRiHelper && typeof window.RCRiHelper.initDesktopBindings === 'function') {
          window.RCRiHelper.initDesktopBindings();
        }
        if (window.RCRiDirector && typeof window.RCRiDirector.startDesktop === 'function') {
          window.RCRiDirector.startDesktop();
        }
      }
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      console.error('BOOT HALTED:', msg);
      showBootError(msg);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
