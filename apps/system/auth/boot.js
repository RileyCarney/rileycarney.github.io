/* ==========================================================================
   apps/system/auth/boot.js
   Startup POST sequence:
     1. Show BIOS-style splash log.
     2. Check localStorage, IndexedDB, WebCrypto.
     3. Run ML-KEM-512 + Argon2id + AES-256-GCM self-test (halts on failure).
     4. Install RCSecureStore guest-mode shim BEFORE desktop scripts run.
     5. Dynamically load desktop scripts sequentially.
     6. Present scrollable profile-tile login screen (dismissible -> guest mode).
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

  const DESKTOP_SCRIPTS = [
    '../js/loader.js',
    'app-store.js',
    'app-loader.js',
    'system/app-manager/app-manager.js',
    'apps.js',
    'calendar/calendar-data.js',
    'ui-extras.js'
  ];

  function createBootOverlay() {
    const overlay = document.createElement('div');
    overlay.id = 'rc-boot-overlay';
    overlay.className = 'rc-boot-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-label', 'System startup checks');

    const card = document.createElement('div');
    card.className = 'rc-boot-card';

    const titlebar = document.createElement('div');
    titlebar.className = 'retro-titlebar';
    const left = document.createElement('div');
    left.className = 'retro-titlebar-left';
    const title = document.createElement('span');
    title.className = 'retro-titlebar-title';
    title.textContent = 'CARN.SI BIOS — POST';
    left.appendChild(title);
    titlebar.appendChild(left);

    const body = document.createElement('div');
    body.className = 'rc-boot-body';
    const log = document.createElement('pre');
    log.className = 'rc-boot-log';
    body.appendChild(log);

    card.appendChild(titlebar);
    card.appendChild(body);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    return {
      overlay: overlay,
      body: body,
      append: function (line) {
        log.textContent += (log.textContent ? '\n' : '') + line;
        log.scrollTop = log.scrollHeight;
      },
      showError: function (msg) {
        const err = document.createElement('div');
        err.className = 'rc-boot-error';
        err.textContent = 'BOOT HALTED: ' + msg;
        body.appendChild(err);
      },
      hide: function () {
        overlay.hidden = true;
        overlay.remove();
      }
    };
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('Failed to load ' + src)); };
      document.body.appendChild(s);
    });
  }

  function nextFrame() {
    return new Promise(function (resolve) { setTimeout(resolve, 25); });
  }

  async function boot() {
    const splash = createBootOverlay();
    try {
      splash.append('APPS.EXE Boot Manager v2.0');
      splash.append('Checking browser storage...');
      await nextFrame();

      const hasLs = typeof window.localStorage !== 'undefined';
      const hasIdb = typeof window.indexedDB !== 'undefined';
      const hasSubtle = Boolean(window.crypto && window.crypto.subtle);
      splash.append('  localStorage : ' + (hasLs ? 'OK' : 'UNAVAILABLE'));
      splash.append('  IndexedDB    : ' + (hasIdb ? 'OK' : 'UNAVAILABLE'));
      splash.append('  WebCrypto    : ' + (hasSubtle ? 'OK (AES-GCM / legacy PBKDF2)' : 'FALLBACK (pure JS)'));
      splash.append('  KDF          : Argon2id (64 MiB, t=3, p=1, in-repo JS)');

      if (!window.RCVaultCore || !window.RCCrypto || !window.MLKEM512 || !window.Argon2id) {
        throw new Error('Crypto modules failed to load.');
      }

      splash.append('Running ML-KEM-512 (FIPS 203) + Argon2id + AES-256-GCM self-test...');
      await nextFrame();
      const kat = window.RCVaultCore.runCryptoSelfTest();
      splash.append('  Self-test    : OK (' + kat.scheme + ')');

      // Install guest-mode storage shim BEFORE desktop scripts run so no guest writes leak.
      if (window.RCSecureStore && typeof window.RCSecureStore.installShims === 'function') {
        window.RCSecureStore.installShims();
        splash.append('  Storage guard: ACTIVE (guest in-memory isolation)');
      }

      // Check existing profile count
      const profiles = window.RCProfiles ? window.RCProfiles.listProfiles() : [];
      splash.append('  Profiles     : ' + profiles.length + ' registered');

      splash.append('Loading desktop runtime...');
      for (let i = 0; i < DESKTOP_SCRIPTS.length; i++) {
        await loadScript(DESKTOP_SCRIPTS[i]);
      }
      splash.append('  Desktop      : READY');
      await nextFrame();

      splash.hide();

      // Offer scrollable tile login screen at startup (dismissible -> guest mode)
      if (window.RCLoginUI && typeof window.RCLoginUI.showStartupLogin === 'function') {
        await window.RCLoginUI.showStartupLogin();
      }
    } catch (err) {
      splash.showError(err && err.message ? err.message : String(err));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
