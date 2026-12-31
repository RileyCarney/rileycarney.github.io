/* ==========================================================================
   apps/system/auth/login-ui.js
   Scrollable profile-tile login screen, blank "+" empty state, create-profile
   form, protected-app login modal, migration prompt, change-password modal,
   and delete-profile modal.
   ========================================================================== */
(function (root) {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function triggerDownload(filename, content) {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function getFocusable(container) {
    return Array.from(container.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
    )).filter(function (n) { return !n.hidden && n.offsetParent !== null; });
  }

  function attachFocusTrap(backdrop, winEl, onEscape) {
    function handler(ev) {
      if (ev.key === 'Escape' && typeof onEscape === 'function') {
        ev.preventDefault();
        onEscape();
        return;
      }
      if (ev.key !== 'Tab') return;
      const items = getFocusable(winEl);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
    backdrop.addEventListener('keydown', handler);
    return function () { backdrop.removeEventListener('keydown', handler); };
  }

  function buildAuthShell(titleText, dismissible, onCancel, opts) {
    const o = opts || {};
    const backdrop = el('div', 'rc-auth-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    const titleId = 'rc-auth-title-' + Math.random().toString(36).slice(2, 8);
    backdrop.setAttribute('aria-labelledby', titleId);

    const win = el('div', 'rc-auth-window');
    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    const title = el('h2', 'retro-titlebar-title', titleText);
    title.id = titleId;
    left.appendChild(title);
    titlebar.appendChild(left);

    const ctrls = el('div', 'retro-win-controls');
    if (o.showReplayIntro) {
      const replayBtn = el('button', 'win-ctrl-btn rc-replay-intro-btn');
      replayBtn.type = 'button';
      replayBtn.title = 'Replay intro';
      replayBtn.setAttribute('aria-label', 'Replay intro animation');
      const svgNs = 'http://www.w3.org/2000/svg';
      const icon = document.createElementNS(svgNs, 'svg');
      icon.setAttribute('viewBox', '0 0 16 16');
      icon.setAttribute('width', '12');
      icon.setAttribute('height', '12');
      icon.setAttribute('fill', 'none');
      icon.setAttribute('stroke', 'currentColor');
      icon.setAttribute('stroke-width', '1.5');
      icon.setAttribute('aria-hidden', 'true');
      const frame = document.createElementNS(svgNs, 'rect');
      frame.setAttribute('x', '1.5');
      frame.setAttribute('y', '3');
      frame.setAttribute('width', '13');
      frame.setAttribute('height', '10');
      icon.appendChild(frame);
      const tri = document.createElementNS(svgNs, 'polygon');
      tri.setAttribute('points', '6.5,5.5 11,8 6.5,10.5');
      tri.setAttribute('fill', 'currentColor');
      tri.setAttribute('stroke', 'none');
      icon.appendChild(tri);
      replayBtn.appendChild(icon);
      replayBtn.addEventListener('pointerdown', function (ev) {
        ev.stopPropagation();
      });
      replayBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (root.RCRiIntro && typeof root.RCRiIntro.play === 'function') {
          root.RCRiIntro.play({
            onComplete: function () {
              if (typeof onCancel === 'function') {
                onCancel();
              }
            }
          });
        } else if (typeof onCancel === 'function') {
          onCancel();
        }
      });
      ctrls.appendChild(replayBtn);
    }
    if (dismissible) {
      const closeBtn = el('button', 'win-ctrl-btn', 'X');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Close login window');
      closeBtn.addEventListener('click', onCancel);
      ctrls.appendChild(closeBtn);
    }
    titlebar.appendChild(ctrls);

    const body = el('div', 'rc-auth-body');
    win.appendChild(titlebar);
    win.appendChild(body);
    backdrop.appendChild(win);

    return { backdrop: backdrop, win: win, body: body, title: title };
  }

  function renderMigrationPrompt(body, titleEl, user, legacy, onDone) {
    titleEl.textContent = 'Import Existing Data';
    body.textContent = '';

    body.appendChild(el('p', 'rc-auth-subtitle',
      'Unencrypted legacy data was found in this browser (' +
      legacy.keys.length + ' localStorage item(s), ' + legacy.dbs.length + ' database(s)). ' +
      'Import and encrypt it into profile "' + user.username + '"? Original plaintext copies are deleted only after verified decryption.'
    ));

    const status = el('div', 'rc-auth-status');
    status.setAttribute('aria-live', 'polite');
    body.appendChild(status);

    const actions = el('div', 'rc-auth-actions');
    const skipBtn = el('button', 'retro-btn', 'Skip for Now');
    skipBtn.type = 'button';
    const importBtn = el('button', 'retro-btn', 'Import & Encrypt');
    importBtn.type = 'button';

    skipBtn.addEventListener('click', function () {
      root.RCProfiles.markMigrated(user.username);
      onDone();
    });

    importBtn.addEventListener('click', async function () {
      importBtn.disabled = true;
      skipBtn.disabled = true;
      status.className = 'rc-auth-status';
      status.textContent = 'Encrypting and verifying legacy data...';
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
      try {
        const handle = root.RCSession.getCryptoHandle();
        const res = await root.RCSecureStore.migrateLegacyData(handle, user.userId, function (msg) {
          status.textContent = msg;
        });
        root.RCProfiles.markMigrated(user.username);
        root.RCSession.refreshProfileMetadata();
        status.className = 'rc-auth-status is-success';
        status.textContent = 'Migrated ' + res.migratedKeys + ' key(s) and ' + res.migratedDbs + ' database(s).';
        setTimeout(onDone, 450);
      } catch (err) {
        status.className = 'rc-auth-status is-error';
        status.textContent = 'Migration failed: ' + (err && err.message ? err.message : String(err));
        importBtn.disabled = false;
        skipBtn.disabled = false;
      }
    });

    const right = el('div', 'rc-auth-actions-right');
    right.appendChild(skipBtn);
    right.appendChild(importBtn);
    actions.appendChild(el('span', 'rc-auth-selected-scheme', 'ML-KEM-768 + AES-256-GCM'));
    actions.appendChild(right);
    body.appendChild(actions);
    importBtn.focus();
  }

  function renderRecoveryStep(body, titleEl, user, password, onDone) {
    titleEl.textContent = 'Profile Created';
    body.textContent = '';

    const kemLabel = user && user.kem ? user.kem : 'ML-KEM-768';
    const argonLabel = (user && user.argon2)
      ? ('Argon2id (' + Math.round(user.argon2.m / 1024) + ' MiB, t=' + user.argon2.t + ')')
      : 'Argon2id (128 MiB, t=3)';
    body.appendChild(el('p', 'rc-auth-subtitle',
      'Profile "' + user.username + '" is ready and encrypted with ' + kemLabel + ' + ' + argonLabel + ' + AES-256-GCM. ' +
      'Download an encrypted recovery file now in case you move devices or clear browser data.'
    ));
    const warn = el('div', 'rc-auth-warning rc-auth-warning-icons');
    const warnIconL = el('span', 'rc-auth-warning-icon', '!');
    warnIconL.setAttribute('aria-hidden', 'true');
    const warnText = el('span', null,
      'There is no password reset. Without your password, even the recovery file cannot be decrypted.'
    );
    const warnIconR = el('span', 'rc-auth-warning-icon', '!');
    warnIconR.setAttribute('aria-hidden', 'true');
    warn.appendChild(warnIconL);
    warn.appendChild(warnText);
    warn.appendChild(warnIconR);
    body.appendChild(warn);

    const status = el('div', 'rc-auth-status');
    status.setAttribute('aria-live', 'polite');
    body.appendChild(status);

    const actions = el('div', 'rc-auth-actions');
    const dlBtn = el('button', 'retro-btn', 'Download Recovery File');
    dlBtn.type = 'button';
    const contBtn = el('button', 'retro-btn', 'Continue');
    contBtn.type = 'button';

    dlBtn.addEventListener('click', async function () {
      dlBtn.disabled = true;
      status.className = 'rc-auth-status';
      status.textContent = 'Building encrypted recovery bundle...';
      try {
        const res = await root.RCProfiles.exportProfileBundle({
          username: user.username,
          password: password,
          collectUserDataFn: function (uid) { return root.RCSecureStore.collectEncryptedUserData(uid); }
        });
        triggerDownload(res.filename, res.text);
        root.RCSession.refreshProfileMetadata();
        status.className = 'rc-auth-status is-success';
        status.textContent = 'Downloaded ' + res.filename;
      } catch (err) {
        status.className = 'rc-auth-status is-error';
        status.textContent = err && err.message ? err.message : String(err);
      } finally {
        dlBtn.disabled = false;
      }
    });

    contBtn.addEventListener('click', onDone);
    actions.appendChild(dlBtn);
    const right = el('div', 'rc-auth-actions-right');
    right.appendChild(contBtn);
    actions.appendChild(right);
    body.appendChild(actions);
    contBtn.focus();
  }

  function openLoginDialog(opts) {
    const options = opts || {};
    const isStartup = Boolean(options.startup);
    const appTitle = options.appTitle || '';
    const iam = root.RCIAM;
    const deviceLock = (iam && typeof iam.getDeviceLock === 'function') ? iam.getDeviceLock() : null;
    const dismissible = (isStartup && deviceLock) ? false : (options.dismissible !== false);
    const prevFocus = document.activeElement;

    return new Promise(function (resolve) {
      let finished = false;
      let countdownTimer = null;
      let removeDragListeners = null;

      function cleanup(result) {
        if (finished) return;
        finished = true;
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        if (removeDragListeners) { removeDragListeners(); removeDragListeners = null; }
        if (untrap) untrap();
        if (root.RCRiDirector && typeof root.RCRiDirector.unmountLoginCameo === 'function') {
          root.RCRiDirector.unmountLoginCameo();
        }
        shell.backdrop.remove();
        if (isStartup && !document.querySelector('.rc-auth-backdrop.is-fullscreen')) {
          document.body.classList.remove('rc-auth-screen-open');
        }
        if (prevFocus && typeof prevFocus.focus === 'function') {
          try { prevFocus.focus(); } catch (_e) { /* ignore */ }
        }
        resolve(result);
      }

      const defaultTitle = (isStartup || !appTitle || appTitle === 'carn.si/apps')
        ? 'Sign In'
        : ('Sign In Required — ' + appTitle);
      const shell = buildAuthShell(
        defaultTitle,
        dismissible,
        function () { cleanup(false); },
        { showReplayIntro: Boolean(isStartup) }
      );
      if (isStartup) {
        shell.backdrop.classList.add('is-fullscreen');
        document.body.classList.add('rc-auth-screen-open');
      }
      const untrap = attachFocusTrap(shell.backdrop, shell.win, dismissible ? function () { cleanup(false); } : null);

      async function afterAuth(user, createdPassword) {
        if (createdPassword) {
          renderRecoveryStep(shell.body, shell.title, user, createdPassword, async function () {
            await checkMigrationThenFinish(user);
          });
          return;
        }
        await checkMigrationThenFinish(user);
      }

      async function checkMigrationThenFinish(user) {
        if (!user.migrated_v1 && root.RCSecureStore && typeof root.RCSecureStore.detectLegacyPlaintext === 'function') {
          try {
            const legacy = await root.RCSecureStore.detectLegacyPlaintext();
            if (legacy.hasLegacy) {
              renderMigrationPrompt(shell.body, shell.title, user, legacy, function () {
                cleanup(true);
              });
              return;
            } else {
              root.RCProfiles.markMigrated(user.username);
            }
          } catch (_e) { /* proceed */ }
        }
        cleanup(true);
      }

      function renderTilePicker() {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        shell.title.textContent = defaultTitle;
        shell.body.textContent = '';

        const profiles = root.RCProfiles.listProfiles();
        const curLock = (iam && typeof iam.getDeviceLock === 'function') ? iam.getDeviceLock() : null;
        if (curLock) {
          shell.body.appendChild(el('div', 'rc-auth-warning',
            'Device locked to organization "' + curLock.orgName + '". Only members of this organization can sign in.'
          ));
        }
        const subText = profiles.length === 0
          ? 'No profiles exist yet. Click the + tile below to create your encrypted local profile.'
          : (isStartup
            ? (curLock
              ? 'Select an organization member profile to unlock this computer.'
              : 'Select a profile to unlock your encrypted apps and settings, or continue as a guest.')
            : 'Select a profile to unlock ' + (appTitle || 'this application') + '.');
        shell.body.appendChild(el('p', 'rc-auth-subtitle', subText));

        const strip = el('div', 'rc-profile-tiles' + (profiles.length === 0 ? ' is-empty' : ''));
        strip.setAttribute('role', 'list');
        strip.setAttribute('aria-label', 'User profiles');

        const tileButtons = [];

        profiles.forEach(function (prof) {
          const wrap = el('div', 'rc-profile-tile-wrap');
          wrap.setAttribute('role', 'listitem');

          const ctx = (curLock && iam && typeof iam.getEffectiveContext === 'function')
            ? iam.getEffectiveContext(prof.username)
            : null;
          const blockedByLock = Boolean(curLock && ctx && !ctx.allowedOnDevice);

          const btn = el('button', 'rc-profile-tile' + (blockedByLock ? ' is-locked-out' : ''));
          btn.type = 'button';
          btn.disabled = blockedByLock;
          btn.setAttribute('aria-label', blockedByLock
            ? (prof.username + ' (not in organization ' + curLock.orgName + ')')
            : ('Sign in as ' + prof.username));

          const avatar = el('span', 'rc-profile-avatar', prof.username.charAt(0).toUpperCase());
          avatar.setAttribute('aria-hidden', 'true');
          const name = el('span', 'rc-profile-name', prof.username);

          btn.appendChild(avatar);
          btn.appendChild(name);
          if (blockedByLock) {
            btn.appendChild(el('span', 'rc-iam-tile-badge', 'Not in org'));
          }
          if (!blockedByLock) {
            btn.addEventListener('click', function () {
              renderPasswordStep(prof);
            });
          }

          const removeBtn = el('button', 'rc-profile-tile-remove', '×');
          removeBtn.type = 'button';
          removeBtn.setAttribute('aria-label', 'Remove profile ' + prof.username);
          removeBtn.title = 'Remove profile';
          removeBtn.addEventListener('click', function () {
            renderRemoveProfileStep(prof, 'tiles');
          });

          wrap.appendChild(btn);
          wrap.appendChild(removeBtn);
          if (!blockedByLock) tileButtons.push(btn);
          strip.appendChild(wrap);
        });

        // "+" tile — sole blank tile when empty, last tile when profiles exist
        const addBtn = el('button', 'rc-profile-tile rc-profile-tile-add');
        addBtn.type = 'button';
        addBtn.setAttribute('role', 'listitem');
        addBtn.setAttribute('aria-label', 'Create a new profile');
        addBtn.title = 'Create a new profile';
        const plus = el('span', 'rc-profile-tile-add-plus', '+');
        plus.setAttribute('aria-hidden', 'true');
        addBtn.appendChild(plus);
        if (profiles.length > 0) {
          addBtn.appendChild(el('span', 'rc-profile-name', 'New Profile'));
        }
        addBtn.addEventListener('click', function () {
          renderCreateProfile();
        });
        tileButtons.push(addBtn);
        strip.appendChild(addBtn);

        // Arrow-key navigation across scrollable tiles
        strip.addEventListener('keydown', function (ev) {
          const idx = tileButtons.indexOf(document.activeElement);
          if (idx === -1) return;
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
            ev.preventDefault();
            const next = tileButtons[(idx + 1) % tileButtons.length];
            next.focus();
            next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
            ev.preventDefault();
            const prev = tileButtons[(idx - 1 + tileButtons.length) % tileButtons.length];
            prev.focus();
            prev.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        });

        shell.body.appendChild(strip);

        if (dismissible || curLock) {
          const actions = el('div', 'rc-auth-actions');
          if (curLock) {
            const resetBtn = el('button', 'retro-btn');
            resetBtn.type = 'button';
            resetBtn.title = 'Reset carn.si Instance';
            resetBtn.setAttribute('aria-label', 'Reset carn.si Instance');
            resetBtn.style.background = '#111111';
            resetBtn.style.color = '#f8f9fa';
            resetBtn.style.borderColor = '#3a3a3a';
            resetBtn.style.display = 'inline-flex';
            resetBtn.style.alignItems = 'center';
            resetBtn.style.justifyContent = 'center';
            resetBtn.style.padding = '3px 7px';
            resetBtn.style.lineHeight = '1';
            resetBtn.appendChild(createPixelBombIconSvg());
            resetBtn.addEventListener('click', function () {
              showResetInstanceModal();
            });
            actions.appendChild(resetBtn);
          }
          if (dismissible) {
            const right = el('div', 'rc-auth-actions-right');
            const guestBtn = el('button', 'retro-btn', isStartup ? 'Continue as Guest' : 'Cancel');
            guestBtn.type = 'button';
            guestBtn.addEventListener('click', function () { cleanup(false); });
            right.appendChild(guestBtn);
            actions.appendChild(right);
          }
          shell.body.appendChild(actions);
        }

        if (tileButtons.length > 0) tileButtons[0].focus();
      }

      function renderPasswordStep(prof) {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        shell.title.textContent = 'Sign In';
        shell.body.textContent = '';

        const form = el('form', 'rc-auth-form');
        form.noValidate = true;

        const userCard = el('div', 'rc-auth-selected-user is-plain');
        const avatar = el('span', 'rc-profile-avatar', prof.username.charAt(0).toUpperCase());
        avatar.setAttribute('aria-hidden', 'true');
        const meta = el('div', 'rc-auth-selected-meta');
        meta.appendChild(el('div', 'rc-auth-selected-name', prof.username));
        userCard.appendChild(avatar);
        userCard.appendChild(meta);
        form.appendChild(userCard);

        // Hidden username input for password managers
        const hiddenUser = document.createElement('input');
        hiddenUser.type = 'text';
        hiddenUser.value = prof.username;
        hiddenUser.autocomplete = 'username';
        hiddenUser.hidden = true;
        form.appendChild(hiddenUser);

        const field = el('div', 'rc-auth-field');
        const label = el('label', null, 'Password');
        const pwInput = document.createElement('input');
        pwInput.type = 'password';
        pwInput.id = 'rc-login-password';
        pwInput.className = 'rc-auth-input';
        pwInput.autocomplete = 'current-password';
        pwInput.placeholder = 'Password';
        pwInput.required = true;
        label.htmlFor = pwInput.id;
        pwInput.addEventListener('focus', function () {
          root.dispatchEvent(new CustomEvent('carnsi:login-field-focus', { detail: { focused: true } }));
        });
        pwInput.addEventListener('blur', function () {
          root.dispatchEvent(new CustomEvent('carnsi:login-field-focus', { detail: { focused: false } }));
        });
        field.appendChild(label);
        field.appendChild(pwInput);
        userCard.appendChild(field);

        const status = el('div', 'rc-auth-status');
        status.setAttribute('aria-live', 'polite');
        form.appendChild(status);

        const actions = el('div', 'rc-auth-actions');
        const backBtn = el('button', 'retro-btn', '← Back');
        backBtn.type = 'button';
        backBtn.addEventListener('click', renderTilePicker);

        const right = el('div', 'rc-auth-actions-right');
        const submitBtn = el('button', 'retro-btn', 'Unlock');
        submitBtn.type = 'submit';
        right.appendChild(submitBtn);
        actions.appendChild(backBtn);
        actions.appendChild(right);
        form.appendChild(actions);

        function updateBackoffCountdown() {
          const bo = root.RCProfiles.getBackoffStatus(prof.username);
          if (bo.remainingMs > 0) {
            const sec = Math.ceil(bo.remainingMs / 1000);
            submitBtn.disabled = true;
            status.className = 'rc-auth-status is-error';
            status.textContent = 'Too many failed attempts. Try again in ' + sec + 's.';
            if (!countdownTimer) {
              countdownTimer = setInterval(updateBackoffCountdown, 500);
            }
            return true;
          }
          if (countdownTimer) {
            clearInterval(countdownTimer);
            countdownTimer = null;
            submitBtn.disabled = false;
            status.className = 'rc-auth-status';
            status.textContent = '';
          }
          return false;
        }

        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          if (updateBackoffCountdown()) return;
          const pw = pwInput.value;
          if (!pw) {
            status.className = 'rc-auth-status is-error';
            status.textContent = 'Please enter your password.';
            pwInput.focus();
            return;
          }
          submitBtn.disabled = true;
          backBtn.disabled = true;
          status.className = 'rc-auth-status';
          status.textContent = 'Logging in...';
          try {
            const user = await root.RCSession.login(prof.username, pw);
            pwInput.value = '';
            root.dispatchEvent(new CustomEvent('carnsi:login-success'));
            await afterAuth(user, null);
          } catch (err) {
            pwInput.value = '';
            submitBtn.disabled = false;
            backBtn.disabled = false;
            status.className = 'rc-auth-status is-error';
            status.textContent = (err && err.message) ? err.message : 'Invalid username or password.';
            root.dispatchEvent(new CustomEvent('carnsi:login-failed'));
            updateBackoffCountdown();
            pwInput.focus();
          }
        });

        shell.body.appendChild(form);
        updateBackoffCountdown();
        pwInput.focus();
      }

      function renderRemoveProfileStep(prof, returnTo) {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        shell.title.textContent = 'Remove Profile';
        shell.body.textContent = '';

        const form = el('form', 'rc-auth-form');
        form.noValidate = true;

        const userCard = el('div', 'rc-auth-selected-user');
        const avatar = el('span', 'rc-profile-avatar', prof.username.charAt(0).toUpperCase());
        avatar.setAttribute('aria-hidden', 'true');
        const meta = el('div', 'rc-auth-selected-meta');
        meta.appendChild(el('div', 'rc-auth-selected-name', prof.username));
        userCard.appendChild(avatar);
        userCard.appendChild(meta);
        userCard.appendChild(el('div', 'rc-auth-warning',
          'Permanent action: this removes profile "' + prof.username + '" and wipes all encrypted data stored under its namespace without decrypting it.'
        ));
        form.appendChild(userCard);

        const removeCheck = (iam && typeof iam.canRemoveProfile === 'function')
          ? iam.canRemoveProfile(prof.username)
          : { allowed: true, reason: '' };
        if (!removeCheck.allowed) {
          form.appendChild(el('div', 'rc-auth-warning', removeCheck.reason));
        }

        const confirmField = el('div', 'rc-auth-field');
        const confirmLabel = el('label', 'rc-auth-label', 'Type "' + prof.username + '" to confirm removal');
        confirmLabel.setAttribute('for', 'rc-remove-confirm-input');
        const confirmInput = el('input', 'rc-auth-input');
        confirmInput.id = 'rc-remove-confirm-input';
        confirmInput.type = 'text';
        confirmInput.autocomplete = 'off';
        confirmInput.spellcheck = false;
        confirmInput.placeholder = prof.username;
        confirmInput.disabled = !removeCheck.allowed;
        confirmField.appendChild(confirmLabel);
        confirmField.appendChild(confirmInput);
        form.appendChild(confirmField);

        const status = el('div', 'rc-auth-status');
        status.setAttribute('aria-live', 'polite');
        form.appendChild(status);

        const actions = el('div', 'rc-auth-actions');
        const backBtn = el('button', 'retro-btn', '← Back');
        backBtn.type = 'button';
        backBtn.addEventListener('click', function () {
          if (returnTo === 'password') {
            renderPasswordStep(prof);
          } else {
            renderTilePicker();
          }
        });

        const right = el('div', 'rc-auth-actions-right');
        const removeBtn = el('button', 'retro-btn am-danger-btn', 'Remove Profile');
        removeBtn.type = 'submit';
        removeBtn.disabled = true;
        confirmInput.addEventListener('input', function () {
          removeBtn.disabled = !removeCheck.allowed || confirmInput.value.trim() !== prof.username;
        });
        right.appendChild(removeBtn);
        actions.appendChild(backBtn);
        actions.appendChild(right);
        form.appendChild(actions);

        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          if (!removeCheck.allowed) return;
          if (confirmInput.value.trim() !== prof.username) {
            status.className = 'rc-auth-status is-error';
            status.textContent = 'Type the exact username to confirm removal.';
            return;
          }
          removeBtn.disabled = true;
          backBtn.disabled = true;
          status.className = 'rc-auth-status';
          status.textContent = 'Removing profile and wiping encrypted data...';
          try {
            await root.RCProfiles.removeProfile(
              prof.username,
              function (uid) { return root.RCSecureStore.wipeUserData(uid); }
            );
            if (iam && typeof iam.pruneRemovedUser === 'function') {
              iam.pruneRemovedUser(prof.username);
            }
            const currentUser = root.RCSession && typeof root.RCSession.getCurrentUser === 'function'
              ? root.RCSession.getCurrentUser()
              : null;
            if (currentUser && currentUser.username_lc === prof.username_lc) {
              root.RCSession.logout();
            }
            renderTilePicker();
          } catch (err) {
            removeBtn.disabled = false;
            backBtn.disabled = false;
            status.className = 'rc-auth-status is-error';
            status.textContent = (err && err.message) ? err.message : String(err);
          }
        });

        shell.body.appendChild(form);
        backBtn.focus();
      }

      function renderCreateProfile() {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        shell.title.textContent = 'Create Profile';
        shell.body.textContent = '';
        root.dispatchEvent(new CustomEvent('carnsi:login-create'));

        const form = el('form', 'rc-auth-form');
        form.noValidate = true;

        // Username
        const uField = el('div', 'rc-auth-field');
        const uLabel = el('label', null, 'Username');
        const uInput = document.createElement('input');
        uInput.type = 'text';
        uInput.id = 'rc-create-username';
        uInput.className = 'rc-auth-input';
        uInput.autocomplete = 'username';
        uInput.placeholder = '3-32 chars: letters, numbers, . _ -';
        uInput.required = true;
        uLabel.htmlFor = uInput.id;
        uField.appendChild(uLabel);
        uField.appendChild(uInput);
        form.appendChild(uField);

        // Password
        const pField = el('div', 'rc-auth-field');
        const pLabel = el('label', null, 'Password (min 8 chars; 4+ random words or 16+ chars recommended)');
        const pInput = document.createElement('input');
        pInput.type = 'password';
        pInput.id = 'rc-create-password';
        pInput.className = 'rc-auth-input';
        pInput.autocomplete = 'new-password';
        pInput.required = true;
        pLabel.htmlFor = pInput.id;
        pField.appendChild(pLabel);
        pField.appendChild(pInput);
        form.appendChild(pField);

        // Confirm password
        const cField = el('div', 'rc-auth-field');
        const cLabel = el('label', null, 'Confirm Password');
        const cInput = document.createElement('input');
        cInput.type = 'password';
        cInput.id = 'rc-create-confirm';
        cInput.className = 'rc-auth-input';
        cInput.autocomplete = 'new-password';
        cInput.required = true;
        cLabel.htmlFor = cInput.id;
        cField.appendChild(cLabel);
        cField.appendChild(cInput);
        form.appendChild(cField);

        // Identity & Access Permissions
        const curLock = (iam && typeof iam.getDeviceLock === 'function') ? iam.getDeviceLock() : null;
        const existingOrgs = (iam && typeof iam.listOrgs === 'function') ? iam.listOrgs() : [];
        let iamModeSelect = null;
        let orgNameInput = null;
        let defaultRoleSelect = null;
        let lockDeviceBox = null;
        let joinOrgSelect = null;
        let joinRoleSelect = null;

        if (iam) {
          const iamBox = el('fieldset', 'rc-iam-create-box');
          iamBox.appendChild(el('legend', 'rc-iam-create-legend', 'Identity & Access Permissions'));

          if (curLock) {
            const lockedOrg = iam.getOrg(curLock.orgId);
            const assignedRole = (lockedOrg && lockedOrg.defaultRole) || 'member';
            const roleLabel = (lockedOrg && lockedOrg.roles && lockedOrg.roles[assignedRole] && lockedOrg.roles[assignedRole].label)
              ? lockedOrg.roles[assignedRole].label
              : assignedRole;
            iamBox.appendChild(el('div', 'rc-auth-warning',
              'This computer is locked to "' + curLock.orgName + '". New accounts join as ' + roleLabel + '.'
            ));
            const perms = (typeof iam.getOrgRolePermissions === 'function')
              ? iam.getOrgRolePermissions(curLock.orgId, assignedRole)
              : (iam.ROLE_DEFAULTS[assignedRole] || iam.ROLE_DEFAULTS.guest);
            const permSummary = iam.PERMISSION_KEYS
              .filter(function (k) { return perms[k]; })
              .map(function (k) { return iam.PERMISSION_LABELS[k]; })
              .join(', ');
            iamBox.appendChild(el('p', 'rc-auth-subtitle',
              'Permissions: ' + (permSummary || 'None (read-only access)') + '. Organization administrators can adjust these later.'
            ));
          } else {
            const modeField = el('div', 'rc-auth-field');
            const modeLabel = el('label', null, 'Account / Organization Mode');
            iamModeSelect = document.createElement('select');
            iamModeSelect.id = 'rc-create-iam-mode';
            iamModeSelect.className = 'rc-auth-input';
            modeLabel.htmlFor = iamModeSelect.id;
            [
              { value: 'none', label: 'Personal account (no organization)' },
              { value: 'create', label: 'Create an organization on this device (Administrator)' }
            ].concat(existingOrgs.length > 0
              ? [{ value: 'join', label: 'Join an existing organization on this device' }]
              : []
            ).forEach(function (o) {
              const opt = document.createElement('option');
              opt.value = o.value;
              opt.textContent = o.label;
              iamModeSelect.appendChild(opt);
            });
            modeField.appendChild(modeLabel);
            modeField.appendChild(iamModeSelect);
            iamBox.appendChild(modeField);

            const createWrap = el('div', 'rc-iam-subfields');
            createWrap.hidden = true;
            const oNameField = el('div', 'rc-auth-field');
            const oNameLabel = el('label', null, 'Organization Name');
            orgNameInput = document.createElement('input');
            orgNameInput.type = 'text';
            orgNameInput.id = 'rc-create-org-name';
            orgNameInput.className = 'rc-auth-input';
            orgNameInput.placeholder = '2-48 characters';
            oNameLabel.htmlFor = orgNameInput.id;
            oNameField.appendChild(oNameLabel);
            oNameField.appendChild(orgNameInput);
            createWrap.appendChild(oNameField);

            const dRoleField = el('div', 'rc-auth-field');
            const dRoleLabel = el('label', null, 'Default Role for New Members');
            defaultRoleSelect = document.createElement('select');
            defaultRoleSelect.id = 'rc-create-org-default-role';
            defaultRoleSelect.className = 'rc-auth-input';
            dRoleLabel.htmlFor = defaultRoleSelect.id;
            [
              { value: 'member', label: 'Member' },
              { value: 'guest', label: 'Guest' }
            ].forEach(function (o) {
              const opt = document.createElement('option');
              opt.value = o.value;
              opt.textContent = o.label;
              defaultRoleSelect.appendChild(opt);
            });
            dRoleField.appendChild(dRoleLabel);
            dRoleField.appendChild(defaultRoleSelect);
            createWrap.appendChild(dRoleField);

            const lockRow = el('label', 'rc-auth-checkbox-row');
            lockDeviceBox = document.createElement('input');
            lockDeviceBox.type = 'checkbox';
            lockRow.appendChild(lockDeviceBox);
            lockRow.appendChild(el('span', null,
              'Lock this computer to this organization (only removable by resetting the carn.si instance).'
            ));
            createWrap.appendChild(lockRow);
            iamBox.appendChild(createWrap);

            const joinWrap = el('div', 'rc-iam-subfields');
            joinWrap.hidden = true;
            if (existingOrgs.length > 0) {
              const jOrgField = el('div', 'rc-auth-field');
              const jOrgLabel = el('label', null, 'Organization');
              joinOrgSelect = document.createElement('select');
              joinOrgSelect.id = 'rc-create-join-org';
              joinOrgSelect.className = 'rc-auth-input';
              jOrgLabel.htmlFor = joinOrgSelect.id;
              existingOrgs.forEach(function (o) {
                const opt = document.createElement('option');
                opt.value = o.id;
                opt.textContent = o.name;
                joinOrgSelect.appendChild(opt);
              });
              jOrgField.appendChild(jOrgLabel);
              jOrgField.appendChild(joinOrgSelect);
              joinWrap.appendChild(jOrgField);

              const jRoleField = el('div', 'rc-auth-field');
              const jRoleLabel = el('label', null, 'Role');
              joinRoleSelect = document.createElement('select');
              joinRoleSelect.id = 'rc-create-join-role';
              joinRoleSelect.className = 'rc-auth-input';
              jRoleLabel.htmlFor = joinRoleSelect.id;
              jRoleField.appendChild(jRoleLabel);
              jRoleField.appendChild(joinRoleSelect);
              joinWrap.appendChild(jRoleField);

              function syncJoinRoles() {
                if (!joinOrgSelect || !joinRoleSelect) return;
                const selOrg = existingOrgs.find(function (o) { return o.id === joinOrgSelect.value; });
                const prev = joinRoleSelect.value;
                joinRoleSelect.textContent = '';
                let opts = [];
                if (selOrg && selOrg.roles && typeof selOrg.roles === 'object') {
                  Object.keys(selOrg.roles).forEach(function (rk) {
                    const r = selOrg.roles[rk];
                    if (r && !(r.permissions && r.permissions.manageOrg)) {
                      opts.push({ value: r.name || rk, label: r.label || rk });
                    }
                  });
                }
                if (opts.length === 0) {
                  opts = (selOrg && selOrg.defaultRole === 'guest')
                    ? [{ value: 'guest', label: 'Guest' }]
                    : [{ value: 'member', label: 'Member' }, { value: 'guest', label: 'Guest' }];
                }
                opts.forEach(function (o) {
                  const opt = document.createElement('option');
                  opt.value = o.value;
                  opt.textContent = o.label;
                  joinRoleSelect.appendChild(opt);
                });
                if (opts.some(function (o) { return o.value === prev; })) {
                  joinRoleSelect.value = prev;
                }
              }
              joinOrgSelect.addEventListener('change', syncJoinRoles);
              syncJoinRoles();

              joinWrap.appendChild(el('p', 'rc-auth-subtitle',
                'Organization administrators control your permissions after joining.'
              ));
            }
            iamBox.appendChild(joinWrap);

            iamModeSelect.addEventListener('change', function () {
              createWrap.hidden = iamModeSelect.value !== 'create';
              joinWrap.hidden = iamModeSelect.value !== 'join';
            });
          }
          form.appendChild(iamBox);
        }

        // Explicit no-recovery checkbox
        const ackRow = el('label', 'rc-auth-checkbox-row');
        const ackBox = document.createElement('input');
        ackBox.type = 'checkbox';
        ackBox.required = true;
        ackRow.appendChild(ackBox);
        ackRow.appendChild(el('span', null, 'I understand there is no password recovery if I lose this password.'));
        form.appendChild(ackRow);

        const status = el('div', 'rc-auth-status');
        status.setAttribute('aria-live', 'polite');
        form.appendChild(status);

        const actions = el('div', 'rc-auth-actions');
        const backBtn = el('button', 'retro-btn', '← Back');
        backBtn.type = 'button';
        backBtn.addEventListener('click', renderTilePicker);

        const right = el('div', 'rc-auth-actions-right');
        const createBtn = el('button', 'retro-btn', 'Create Profile');
        createBtn.type = 'submit';
        right.appendChild(createBtn);
        actions.appendChild(backBtn);
        actions.appendChild(right);
        form.appendChild(actions);

        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          const uname = uInput.value;
          const pw1 = pInput.value;
          const pw2 = cInput.value;

          const uVal = root.RCProfiles.validateUsername(uname);
          if (!uVal.ok) {
            status.className = 'rc-auth-status is-error';
            status.textContent = uVal.error;
            uInput.focus();
            return;
          }
          const pVal = root.RCProfiles.validatePassword(pw1);
          if (!pVal.ok) {
            status.className = 'rc-auth-status is-error';
            status.textContent = pVal.error;
            pInput.focus();
            return;
          }
          if (pw1 !== pw2) {
            status.className = 'rc-auth-status is-error';
            status.textContent = 'Passwords do not match.';
            cInput.focus();
            return;
          }
          const iamMode = iamModeSelect ? iamModeSelect.value : 'none';
          if (iam && !curLock && iamMode === 'create') {
            const oVal = iam.validateOrgName(orgNameInput ? orgNameInput.value : '');
            if (!oVal.ok) {
              status.className = 'rc-auth-status is-error';
              status.textContent = oVal.error;
              if (orgNameInput) orgNameInput.focus();
              return;
            }
          }
          if (!ackBox.checked) {
            status.className = 'rc-auth-status is-error';
            status.textContent = 'Please confirm you understand there is no password recovery.';
            ackBox.focus();
            return;
          }

          createBtn.disabled = true;
          backBtn.disabled = true;
          status.className = 'rc-auth-status';
          status.textContent = 'Logging in...';
          try {
            const user = await root.RCSession.createAndLogin(uname, pw1);
            if (iam) {
              try {
                if (curLock) {
                  iam.joinOrg(curLock.orgId, user.username);
                } else if (iamMode === 'create') {
                  iam.createOrg(orgNameInput.value, user.username, {
                    defaultRole: defaultRoleSelect ? defaultRoleSelect.value : 'member',
                    lockDevice: Boolean(lockDeviceBox && lockDeviceBox.checked)
                  });
                } else if (iamMode === 'join' && joinOrgSelect && joinOrgSelect.value) {
                  iam.joinOrg(joinOrgSelect.value, user.username, {
                    requestedRole: joinRoleSelect ? joinRoleSelect.value : 'member'
                  });
                }
              } catch (iamErr) {
                console.warn('IAM setup warning:', iamErr);
              }
            }
            pInput.value = '';
            cInput.value = '';
            await afterAuth(user, pw1);
          } catch (err) {
            createBtn.disabled = false;
            backBtn.disabled = false;
            status.className = 'rc-auth-status is-error';
            status.textContent = err && err.message ? err.message : String(err);
          }
        });

        shell.body.appendChild(form);
        uInput.focus();
      }

      document.body.appendChild(shell.backdrop);
      renderTilePicker();

      // Make Sign In window draggable by its titlebar (clamped to viewport)
      const titlebar = shell.win.querySelector('.retro-titlebar');
      if (titlebar) {
        titlebar.style.cursor = 'grab';
        titlebar.style.userSelect = 'none';
        titlebar.style.touchAction = 'none';
        let wDrag = null;
        titlebar.addEventListener('pointerdown', function (ev) {
          if (ev.button !== 0 && ev.pointerType === 'mouse') return;
          if (ev.target && ev.target.closest && ev.target.closest('button, input, select, a')) return;
          const r = shell.win.getBoundingClientRect();
          shell.win.style.position = 'fixed';
          shell.win.style.margin = '0';
          shell.win.style.left = r.left + 'px';
          shell.win.style.top = r.top + 'px';
          wDrag = { id: ev.pointerId, offX: ev.clientX - r.left, offY: ev.clientY - r.top, lastX: r.left, lastY: r.top, lastT: performance.now() };
          titlebar.style.cursor = 'grabbing';
          ev.preventDefault();
        });
        const moveWinDrag = function (ev) {
          if (!wDrag || ev.pointerId !== wDrag.id) return;
          const r = shell.win.getBoundingClientRect();
          const vw = root.innerWidth || 1024;
          const vh = root.innerHeight || 768;
          const nx = Math.max(4, Math.min(vw - r.width - 4, ev.clientX - wDrag.offX));
          const ny = Math.max(24, Math.min(vh - r.height - 4, ev.clientY - wDrag.offY));
          const now = performance.now();
          const dt = Math.max(0.008, (now - wDrag.lastT) / 1000);
          const vx = (nx - wDrag.lastX) / dt;
          const vy = (ny - wDrag.lastY) / dt;
          wDrag.lastX = nx;
          wDrag.lastY = ny;
          wDrag.lastT = now;
          shell.win.style.left = Math.round(nx) + 'px';
          shell.win.style.top = Math.round(ny) + 'px';
          root.dispatchEvent(new CustomEvent('carnsi:login-window-move', { detail: { dragging: true, vx: vx, vy: vy } }));
        };
        const endWinDrag = function (ev) {
          if (!wDrag || (ev && ev.pointerId !== wDrag.id)) return;
          wDrag = null;
          titlebar.style.cursor = 'grab';
          root.dispatchEvent(new CustomEvent('carnsi:login-window-move', { detail: { dragging: false, vx: 0, vy: 0 } }));
        };
        root.addEventListener('pointermove', moveWinDrag);
        root.addEventListener('pointerup', endWinDrag);
        root.addEventListener('pointercancel', endWinDrag);
        removeDragListeners = function () {
          root.removeEventListener('pointermove', moveWinDrag);
          root.removeEventListener('pointerup', endWinDrag);
          root.removeEventListener('pointercancel', endWinDrag);
        };
      }

      if (isStartup && root.RCRiDirector && typeof root.RCRiDirector.mountLoginCameo === 'function') {
        root.RCRiDirector.mountLoginCameo();
      }
    });
  }

  function showStartupLogin() {
    if (root.RCSession && root.RCSession.isAuthenticated()) {
      return Promise.resolve(true);
    }
    return openLoginDialog({ startup: true, dismissible: true });
  }

  function requireAuthModal(opts) {
    if (root.RCSession && root.RCSession.isAuthenticated()) {
      return Promise.resolve(true);
    }
    return openLoginDialog({
      startup: false,
      dismissible: true,
      appTitle: (opts && opts.appTitle) || ''
    });
  }

  function showChangePasswordModal() {
    const user = root.RCSession && root.RCSession.getCurrentUser();
    if (!user) return requireAuthModal({ appTitle: 'Change Password' });

    return new Promise(function (resolve) {
      const shell = buildAuthShell('Change Password', true, function () {
        cleanup(false);
      });
      const untrap = attachFocusTrap(shell.backdrop, shell.win, function () { cleanup(false); });
      function cleanup(res) {
        untrap();
        shell.backdrop.remove();
        resolve(res);
      }

      const form = el('form', 'rc-auth-form');

      function makePwField(id, text, ac) {
        const f = el('div', 'rc-auth-field');
        const l = el('label', null, text);
        const i = document.createElement('input');
        i.type = 'password';
        i.id = id;
        i.className = 'rc-auth-input';
        i.autocomplete = ac;
        l.htmlFor = id;
        f.appendChild(l);
        f.appendChild(i);
        return { field: f, input: i };
      }

      const cur = makePwField('rc-cp-cur', 'Current Password', 'current-password');
      const nw = makePwField('rc-cp-new', 'New Password (min 8 characters)', 'new-password');
      const cf = makePwField('rc-cp-cf', 'Confirm New Password', 'new-password');
      form.appendChild(cur.field);
      form.appendChild(nw.field);
      form.appendChild(cf.field);

      const status = el('div', 'rc-auth-status');
      status.setAttribute('aria-live', 'polite');
      form.appendChild(status);

      const actions = el('div', 'rc-auth-actions');
      const cancelBtn = el('button', 'retro-btn', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () { cleanup(false); });
      const saveBtn = el('button', 'retro-btn', 'Change Password');
      saveBtn.type = 'submit';
      actions.appendChild(cancelBtn);
      const right = el('div', 'rc-auth-actions-right');
      right.appendChild(saveBtn);
      actions.appendChild(right);
      form.appendChild(actions);

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        if (nw.input.value !== cf.input.value) {
          status.className = 'rc-auth-status is-error';
          status.textContent = 'New passwords do not match.';
          return;
        }
        saveBtn.disabled = true;
        status.className = 'rc-auth-status';
        status.textContent = 'Re-wrapping vault key...';
        try {
          if (root.RCSession && typeof root.RCSession.changePassword === 'function') {
            await root.RCSession.changePassword(cur.input.value, nw.input.value);
          } else {
            await root.RCProfiles.changePassword(user.username, cur.input.value, nw.input.value);
            root.RCSession.refreshProfileMetadata();
          }
          status.className = 'rc-auth-status is-success';
          status.textContent = 'Password changed.';
          setTimeout(function () { cleanup(true); }, 500);
        } catch (err) {
          status.className = 'rc-auth-status is-error';
          status.textContent = err && err.message ? err.message : String(err);
          saveBtn.disabled = false;
        }
      });

      shell.body.appendChild(form);
      document.body.appendChild(shell.backdrop);
      cur.input.focus();
    });
  }

  function showDeleteProfileModal() {
    const user = root.RCSession && root.RCSession.getCurrentUser();
    if (!user) return Promise.resolve(false);

    return new Promise(function (resolve) {
      const shell = buildAuthShell('Delete Profile — ' + user.username, true, function () {
        cleanup(false);
      });
      const untrap = attachFocusTrap(shell.backdrop, shell.win, function () { cleanup(false); });
      function cleanup(res) {
        untrap();
        shell.backdrop.remove();
        resolve(res);
      }

      const form = el('form', 'rc-auth-form');
      form.appendChild(el('div', 'rc-auth-warning',
        'Permanent action: this deletes profile "' + user.username + '" and wipes every encrypted record and database under its namespace.'
      ));

      const f = el('div', 'rc-auth-field');
      const l = el('label', null, 'Enter Password to Confirm');
      const pwInput = document.createElement('input');
      pwInput.type = 'password';
      pwInput.id = 'rc-del-pw';
      pwInput.className = 'rc-auth-input';
      pwInput.autocomplete = 'current-password';
      l.htmlFor = pwInput.id;
      f.appendChild(l);
      f.appendChild(pwInput);
      form.appendChild(f);

      const status = el('div', 'rc-auth-status');
      status.setAttribute('aria-live', 'polite');
      form.appendChild(status);

      const actions = el('div', 'rc-auth-actions');
      const cancelBtn = el('button', 'retro-btn', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () { cleanup(false); });
      const delBtn = el('button', 'retro-btn am-danger-btn', 'Delete Profile');
      delBtn.type = 'submit';
      actions.appendChild(cancelBtn);
      const right = el('div', 'rc-auth-actions-right');
      right.appendChild(delBtn);
      actions.appendChild(right);
      form.appendChild(actions);

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        delBtn.disabled = true;
        status.className = 'rc-auth-status';
        status.textContent = 'Verifying password and wiping encrypted data...';
        try {
          await root.RCProfiles.deleteProfile(
            user.username,
            pwInput.value,
            function (uid) { return root.RCSecureStore.wipeUserData(uid); }
          );
          root.RCSession.logout();
          cleanup(true);
        } catch (err) {
          status.className = 'rc-auth-status is-error';
          status.textContent = err && err.message ? err.message : String(err);
          delBtn.disabled = false;
        }
      });

      shell.body.appendChild(form);
      document.body.appendChild(shell.backdrop);
      pwInput.focus();
    });
  }

  function createPixelBombIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const rects = [
      // Spark
      { x: 12, y: 1, w: 2, h: 1, fill: '#ffd43b' },
      { x: 11, y: 2, w: 1, h: 1, fill: '#ff922b' },
      { x: 13, y: 2, w: 2, h: 1, fill: '#ff922b' },
      { x: 12, y: 3, w: 1, h: 1, fill: '#ffd43b' },
      // Fuse
      { x: 10, y: 2, w: 1, h: 1, fill: '#d9a066' },
      { x: 9, y: 3, w: 1, h: 1, fill: '#d9a066' },
      { x: 8, y: 4, w: 1, h: 1, fill: '#d9a066' },
      // Cap / neck
      { x: 6, y: 5, w: 4, h: 1, fill: '#adb5bd' },
      { x: 6, y: 6, w: 4, h: 1, fill: '#6c757d' },
      // Bomb body (pixel circle with highlight so it reads clearly on a black button)
      { x: 4, y: 7, w: 8, h: 1, fill: '#ced4da' },
      { x: 3, y: 8, w: 10, h: 6, fill: '#ced4da' },
      { x: 4, y: 14, w: 8, h: 1, fill: '#ced4da' },
      { x: 5, y: 8, w: 6, h: 1, fill: '#343a40' },
      { x: 4, y: 9, w: 8, h: 4, fill: '#212529' },
      { x: 5, y: 13, w: 6, h: 1, fill: '#343a40' },
      // Glint
      { x: 5, y: 9, w: 2, h: 1, fill: '#f8f9fa' },
      { x: 5, y: 10, w: 1, h: 1, fill: '#f8f9fa' }
    ];
    rects.forEach(function (r) {
      const node = document.createElementNS(ns, 'rect');
      node.setAttribute('x', String(r.x));
      node.setAttribute('y', String(r.y));
      node.setAttribute('width', String(r.w));
      node.setAttribute('height', String(r.h));
      node.setAttribute('fill', r.fill);
      svg.appendChild(node);
    });
    return svg;
  }

  function showResetInstanceModal() {
    const iam = root.RCIAM;
    const phrase = (iam && iam.RESET_CONFIRM_PHRASE) || 'DELETE ALL MY DATA';

    return new Promise(function (resolve) {
      const shell = buildAuthShell('Reset carn.si Instance', true, function () {
        cleanup(false);
      });
      const untrap = attachFocusTrap(shell.backdrop, shell.win, function () { cleanup(false); });
      function cleanup(res) {
        untrap();
        shell.backdrop.remove();
        resolve(res);
      }

      const form = el('form', 'rc-auth-form');
      form.appendChild(el('div', 'rc-auth-warning',
        'Are you sure you want to reset this website? Permanent action: this resets the entire carn.si instance in this browser. All profiles, encrypted data, organizations, device organization lock, and cached site data will be wiped.'
      ));

      const f = el('div', 'rc-auth-field');
      const l = el('label', null, 'Type "' + phrase + '" to confirm');
      const confirmInput = document.createElement('input');
      confirmInput.type = 'text';
      confirmInput.id = 'rc-reset-confirm';
      confirmInput.className = 'rc-auth-input';
      confirmInput.autocomplete = 'off';
      confirmInput.spellcheck = false;
      confirmInput.placeholder = phrase;
      l.htmlFor = confirmInput.id;
      f.appendChild(l);
      f.appendChild(confirmInput);
      form.appendChild(f);

      const status = el('div', 'rc-auth-status');
      status.setAttribute('aria-live', 'polite');
      form.appendChild(status);

      const actions = el('div', 'rc-auth-actions');
      const cancelBtn = el('button', 'retro-btn', 'Cancel');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', function () { cleanup(false); });
      const resetBtn = el('button', 'retro-btn am-danger-btn', 'Reset carn.si Instance');
      resetBtn.type = 'submit';
      resetBtn.disabled = true;
      confirmInput.addEventListener('input', function () {
        resetBtn.disabled = confirmInput.value.trim() !== phrase;
      });
      actions.appendChild(cancelBtn);
      const right = el('div', 'rc-auth-actions-right');
      right.appendChild(resetBtn);
      actions.appendChild(right);
      form.appendChild(actions);

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        if (confirmInput.value.trim() !== phrase) return;
        resetBtn.disabled = true;
        cancelBtn.disabled = true;
        status.className = 'rc-auth-status';
        status.textContent = 'Resetting carn.si instance...';
        try {
          if (iam && typeof iam.resetInstance === 'function') {
            await iam.resetInstance({ confirmation: confirmInput.value.trim() });
          } else {
            throw new Error('IAM module unavailable.');
          }
          cleanup(true);
        } catch (err) {
          status.className = 'rc-auth-status is-error';
          status.textContent = err && err.message ? err.message : String(err);
          resetBtn.disabled = false;
          cancelBtn.disabled = false;
        }
      });

      shell.body.appendChild(form);
      document.body.appendChild(shell.backdrop);
      confirmInput.focus();
    });
  }

  root.RCLoginUI = {
    showStartupLogin: showStartupLogin,
    requireAuthModal: requireAuthModal,
    showChangePasswordModal: showChangePasswordModal,
    showDeleteProfileModal: showDeleteProfileModal,
    showResetInstanceModal: showResetInstanceModal,
    triggerDownload: triggerDownload
  };
})(typeof window !== 'undefined' ? window : globalThis);
