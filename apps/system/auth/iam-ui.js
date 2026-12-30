/* ==========================================================================
   apps/system/auth/iam-ui.js
   Account Settings UI for Identity and Access Permissions: device
   organizations, roles (administrator, member, guest), admin-controlled
   per-user permissions, device org lock, and instance reset trigger.
   ========================================================================== */
(function (root) {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createFloppyIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const body = document.createElementNS(ns, 'path');
    body.setAttribute('d', 'M2.5 2h8.5L13.5 4.5v9h-11v-11.5Z');
    body.setAttribute('stroke', 'currentColor');
    body.setAttribute('stroke-width', '1.4');
    body.setAttribute('stroke-linejoin', 'miter');
    const shutter = document.createElementNS(ns, 'rect');
    shutter.setAttribute('x', '5');
    shutter.setAttribute('y', '2.5');
    shutter.setAttribute('width', '5');
    shutter.setAttribute('height', '3.5');
    shutter.setAttribute('stroke', 'currentColor');
    shutter.setAttribute('stroke-width', '1.1');
    const label = document.createElementNS(ns, 'rect');
    label.setAttribute('x', '4.5');
    label.setAttribute('y', '8.5');
    label.setAttribute('width', '7');
    label.setAttribute('height', '4.5');
    label.setAttribute('stroke', 'currentColor');
    label.setAttribute('stroke-width', '1.1');
    svg.appendChild(body);
    svg.appendChild(shutter);
    svg.appendChild(label);
    return svg;
  }

  function createRolesListIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    [
      'M2 3.2h1.8V5H2V3.2Z',
      'M5.4 3.4H14v1.4H5.4V3.4Z',
      'M2 7.1h1.8v1.8H2V7.1Z',
      'M5.4 7.3H14v1.4H5.4V7.3Z',
      'M2 11h1.8v1.8H2V11Z',
      'M5.4 11.2H14v1.4H5.4v-1.4Z'
    ].forEach(function (d) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  const ROLE_ICON_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;

  function createDefaultRoleIconBadgeSvg(roleKey, label) {
    const ns = 'http://www.w3.org/2000/svg';
    const key = String(roleKey || '').toLowerCase();
    const textLabel = String(label || formatRole(roleKey) || 'Role');
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', textLabel);
    svg.setAttribute('class', 'settings-iam-role-icon-svg role-' + (key || 'custom'));
    const titleEl = document.createElementNS(ns, 'title');
    titleEl.textContent = textLabel;
    svg.appendChild(titleEl);

    if (key === 'administrator') {
      const shield = document.createElementNS(ns, 'path');
      shield.setAttribute('d', 'M8 1.5l5.5 2v4.3c0 3.2-2.2 5.6-5.5 6.7-3.3-1.1-5.5-3.5-5.5-6.7V3.5L8 1.5Z');
      shield.setAttribute('fill', '#1d4ed8');
      shield.setAttribute('stroke', '#1e3a8a');
      shield.setAttribute('stroke-width', '0.9');
      const check = document.createElementNS(ns, 'path');
      check.setAttribute('d', 'M5.5 8.1l1.7 1.7 3.4-3.6');
      check.setAttribute('stroke', '#ffffff');
      check.setAttribute('stroke-width', '1.6');
      check.setAttribute('stroke-linecap', 'round');
      check.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(shield);
      svg.appendChild(check);
    } else if (key === 'guest') {
      const head = document.createElementNS(ns, 'circle');
      head.setAttribute('cx', '8');
      head.setAttribute('cy', '5.5');
      head.setAttribute('r', '2.5');
      head.setAttribute('stroke', 'currentColor');
      head.setAttribute('stroke-width', '1.3');
      const body = document.createElementNS(ns, 'path');
      body.setAttribute('d', 'M3.2 13.4c.5-2.6 2.3-4 4.8-4s4.3 1.4 4.8 4');
      body.setAttribute('stroke', 'currentColor');
      body.setAttribute('stroke-width', '1.3');
      body.setAttribute('stroke-linecap', 'round');
      svg.appendChild(head);
      svg.appendChild(body);
    } else {
      const head = document.createElementNS(ns, 'circle');
      head.setAttribute('cx', '8');
      head.setAttribute('cy', '5.4');
      head.setAttribute('r', '2.6');
      head.setAttribute('fill', 'currentColor');
      const body = document.createElementNS(ns, 'path');
      body.setAttribute('d', 'M2.9 13.6c.4-2.8 2.2-4.3 5.1-4.3s4.7 1.5 5.1 4.3H2.9Z');
      body.setAttribute('fill', 'currentColor');
      svg.appendChild(head);
      svg.appendChild(body);
    }
    return svg;
  }

  function createRoleIconNode(org, roleKey) {
    const key = String(roleKey || '').trim().toLowerCase();
    const roleObj = (org && org.roles && org.roles[key]) ? org.roles[key] : null;
    const label = (roleObj && roleObj.label) ? roleObj.label : formatRole(key);
    const rawIcon = (roleObj && typeof roleObj.icon === 'string') ? roleObj.icon.trim().replace(/\s+/g, '') : '';
    if (rawIcon && ROLE_ICON_DATA_URL_RE.test(rawIcon)) {
      const img = document.createElement('img');
      img.className = 'settings-iam-role-icon';
      img.src = rawIcon;
      img.alt = label;
      img.title = label;
      return img;
    }
    const svg = createDefaultRoleIconBadgeSvg(key, label);
    svg.setAttribute('title', label);
    return svg;
  }

  function createSecurityDocIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const doc = document.createElementNS(ns, 'path');
    doc.setAttribute('d', 'M3 1.75h6.5L13 5.25v9H3v-12.5Z');
    doc.setAttribute('stroke', 'currentColor');
    doc.setAttribute('stroke-width', '1.3');
    const fold = document.createElementNS(ns, 'path');
    fold.setAttribute('d', 'M9.5 1.75v3.5H13');
    fold.setAttribute('stroke', 'currentColor');
    fold.setAttribute('stroke-width', '1.1');
    const shield = document.createElementNS(ns, 'path');
    shield.setAttribute('d', 'M8 7l2.6 1v2.1c0 1.5-1.1 2.5-2.6 3.1-1.5-.6-2.6-1.6-2.6-3.1V8L8 7Z');
    shield.setAttribute('fill', 'currentColor');
    svg.appendChild(doc);
    svg.appendChild(fold);
    svg.appendChild(shield);
    return svg;
  }

  function createApiIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 22 14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const box = document.createElementNS(ns, 'rect');
    box.setAttribute('x', '0.75');
    box.setAttribute('y', '0.75');
    box.setAttribute('width', '20.5');
    box.setAttribute('height', '12.5');
    box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '1.25');
    const txt = document.createElementNS(ns, 'text');
    txt.setAttribute('x', '11');
    txt.setAttribute('y', '10');
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', 'currentColor');
    txt.setAttribute('font-size', '7.5');
    txt.setAttribute('font-weight', '700');
    txt.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    txt.textContent = 'API';
    svg.appendChild(box);
    svg.appendChild(txt);
    return svg;
  }

  function createVersionIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '26');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 26 14');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const box = document.createElementNS(ns, 'rect');
    box.setAttribute('x', '0.75');
    box.setAttribute('y', '0.75');
    box.setAttribute('width', '24.5');
    box.setAttribute('height', '12.5');
    box.setAttribute('stroke', 'currentColor');
    box.setAttribute('stroke-width', '1.25');
    const txt = document.createElementNS(ns, 'text');
    txt.setAttribute('x', '13');
    txt.setAttribute('y', '10');
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', 'currentColor');
    txt.setAttribute('font-size', '7.5');
    txt.setAttribute('font-weight', '700');
    txt.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    txt.textContent = 'v1.0';
    svg.appendChild(box);
    svg.appendChild(txt);
    return svg;
  }

  function createDefaultRoleIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    const rects = [
      // User head
      { x: 4, y: 2, w: 3, h: 1 },
      { x: 3, y: 3, w: 5, h: 3 },
      { x: 4, y: 6, w: 3, h: 1 },
      // User shoulders/body
      { x: 2, y: 8, w: 7, h: 1 },
      { x: 1, y: 9, w: 9, h: 4 },
      { x: 2, y: 13, w: 7, h: 1 },
      // Plus sign (new accounts/joins)
      { x: 12, y: 4, w: 1, h: 5 },
      { x: 10, y: 6, w: 5, h: 1 }
    ];
    rects.forEach(function (r) {
      const node = document.createElementNS(ns, 'rect');
      node.setAttribute('x', String(r.x));
      node.setAttribute('y', String(r.y));
      node.setAttribute('width', String(r.w));
      node.setAttribute('height', String(r.h));
      node.setAttribute('fill', 'currentColor');
      svg.appendChild(node);
    });
    return svg;
  }

  function renderDefaultRoleCard(container, iam, org, user, setStatus, onRefresh) {
    const card = el('div', 'settings-iam-card');
    const defRow = el('div', 'settings-row settings-iam-subrow');
    defRow.appendChild(el('span', 'muted-note', 'Default role for new accounts/joins:'));
    const defSel = document.createElement('select');
    defSel.className = 'rc-auth-input settings-iam-select';
    defSel.setAttribute('aria-label', 'Default role for new members');
    const orgRolesList = (typeof iam.listRoles === 'function') ? iam.listRoles(org.id) : [];
    const nonAdminRoles = orgRolesList.filter(function (r) { return !(r.permissions && r.permissions.manageOrg); });
    (nonAdminRoles.length > 0 ? nonAdminRoles : [{ name: 'member', label: 'Member' }]).forEach(function (r) {
      const opt = document.createElement('option');
      opt.value = r.name;
      opt.textContent = r.label;
      defSel.appendChild(opt);
    });
    defSel.value = org.defaultRole;
    defSel.addEventListener('change', function () {
      try {
        iam.updateOrgSettings(org.id, user.username, { defaultRole: defSel.value });
        setStatus('Updated default role to ' + formatRoleLabel(org, defSel.value) + '.', false);
        if (typeof onRefresh === 'function') onRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
        defSel.value = org.defaultRole;
      }
    });
    defRow.appendChild(defSel);
    card.appendChild(defRow);
    container.appendChild(card);
  }

  function openDefaultRoleModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Default role for new accounts/joins');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(520px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Default role for new accounts/joins'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Default role window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    function refreshAll() {
      cardMount.textContent = '';
      const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
      renderDefaultRoleCard(cardMount, iam, latestOrg, user, setModalStatus, refreshAll);
      if (typeof onRefresh === 'function') onRefresh();
    }

    renderDefaultRoleCard(cardMount, iam, org, user, setModalStatus, refreshAll);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function createDeviceOrgLockIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const shackle = document.createElementNS(ns, 'path');
    shackle.setAttribute('d', 'M5 7V5a3 3 0 0 1 6 0v2');
    shackle.setAttribute('stroke', 'currentColor');
    shackle.setAttribute('stroke-width', '1.5');
    shackle.setAttribute('stroke-linecap', 'round');
    const body = document.createElementNS(ns, 'rect');
    body.setAttribute('x', '3');
    body.setAttribute('y', '7');
    body.setAttribute('width', '10');
    body.setAttribute('height', '7');
    body.setAttribute('rx', '1');
    body.setAttribute('stroke', 'currentColor');
    body.setAttribute('stroke-width', '1.4');
    const keyhole = document.createElementNS(ns, 'circle');
    keyhole.setAttribute('cx', '8');
    keyhole.setAttribute('cy', '10.5');
    keyhole.setAttribute('r', '1.1');
    keyhole.setAttribute('fill', 'currentColor');
    svg.appendChild(shackle);
    svg.appendChild(body);
    svg.appendChild(keyhole);
    return svg;
  }

  function createDeviceOrgUnlockedIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const shackle = document.createElementNS(ns, 'path');
    shackle.setAttribute('d', 'M5 7V5a3 3 0 0 1 5.6-1.5');
    shackle.setAttribute('stroke', 'currentColor');
    shackle.setAttribute('stroke-width', '1.5');
    shackle.setAttribute('stroke-linecap', 'round');
    const body = document.createElementNS(ns, 'rect');
    body.setAttribute('x', '3');
    body.setAttribute('y', '7');
    body.setAttribute('width', '10');
    body.setAttribute('height', '7');
    body.setAttribute('rx', '1');
    body.setAttribute('stroke', 'currentColor');
    body.setAttribute('stroke-width', '1.4');
    const keyhole = document.createElementNS(ns, 'circle');
    keyhole.setAttribute('cx', '8');
    keyhole.setAttribute('cy', '10.5');
    keyhole.setAttribute('r', '1.1');
    keyhole.setAttribute('fill', 'currentColor');
    svg.appendChild(shackle);
    svg.appendChild(body);
    svg.appendChild(keyhole);
    return svg;
  }

  function renderDeviceOrgLockCard(container, iam, org, user, setStatus, onRefresh, onCancel) {
    const lock = iam.getDeviceLock();
    const isThisOrgLocked = Boolean(lock && lock.orgId === org.id);
    const lockCard = el('div', 'settings-iam-card');
    if (isThisOrgLocked) {
      lockCard.appendChild(el('div', 'rc-auth-warning',
        'This computer is locked to "' + org.name + '". It cannot be unlocked without resetting the entire carn.si website instance.'
      ));
    } else if (lock) {
      lockCard.appendChild(el('p', 'muted-note settings-iam-note',
        'This computer is already locked to "' + lock.orgName + '".'
      ));
    } else {
      lockCard.appendChild(el('p', 'muted-note settings-iam-note',
        'Locking this computer restricts sign-in to members of "' + org.name + '". This can only be undone by resetting the whole carn.si instance.'
      ));
      const lockStartBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Lock Computer to ' + org.name + '...');
      lockStartBtn.type = 'button';
      const confirmWrap = el('div', 'settings-iam-confirm');
      confirmWrap.hidden = true;
      const ackLabel = el('label', 'rc-auth-checkbox-row');
      const ackCb = document.createElement('input');
      ackCb.type = 'checkbox';
      ackLabel.appendChild(ackCb);
      ackLabel.appendChild(el('span', null, 'I understand only a full carn.si instance reset unlocks this computer.'));
      const confirmBtns = el('div', 'settings-iam-inline-form');
      const doLockBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Confirm Device Lock');
      doLockBtn.type = 'button';
      doLockBtn.disabled = true;
      const cancelLockBtn = el('button', 'retro-btn retro-btn-sm', 'Cancel');
      cancelLockBtn.type = 'button';
      ackCb.addEventListener('change', function () {
        doLockBtn.disabled = !ackCb.checked;
      });
      lockStartBtn.addEventListener('click', function () {
        lockStartBtn.hidden = true;
        confirmWrap.hidden = false;
      });
      cancelLockBtn.addEventListener('click', function () {
        if (typeof onCancel === 'function') {
          onCancel();
          return;
        }
        ackCb.checked = false;
        doLockBtn.disabled = true;
        confirmWrap.hidden = true;
        lockStartBtn.hidden = false;
      });
      doLockBtn.addEventListener('click', function () {
        if (!ackCb.checked) return;
        try {
          iam.lockDeviceToOrg(org.id, user.username);
          if (typeof onRefresh === 'function') onRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      confirmBtns.appendChild(doLockBtn);
      confirmBtns.appendChild(cancelLockBtn);
      confirmWrap.appendChild(ackLabel);
      confirmWrap.appendChild(confirmBtns);
      lockCard.appendChild(lockStartBtn);
      lockCard.appendChild(confirmWrap);
    }
    container.appendChild(lockCard);
  }

  function openDeviceOrgLockModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Device Organization Lock');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(520px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Device Organization Lock'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Device Organization Lock window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    function refreshAll() {
      cardMount.textContent = '';
      const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
      renderDeviceOrgLockCard(cardMount, iam, latestOrg, user, setModalStatus, refreshAll, close);
      if (typeof onRefresh === 'function') onRefresh();
    }

    renderDeviceOrgLockCard(cardMount, iam, org, user, setModalStatus, refreshAll, close);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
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
      // Bomb body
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

  function makeResetBombButton(loginUI) {
    const resetBtn = el('button', 'retro-btn retro-btn-sm');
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
      if (loginUI && typeof loginUI.showResetInstanceModal === 'function') {
        loginUI.showResetInstanceModal();
      }
    });
    return resetBtn;
  }

  function createDeleteOrgIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const l1 = document.createElementNS(ns, 'path');
    l1.setAttribute('d', 'M3.5 3.5l9 9');
    l1.setAttribute('stroke', '#c92a2a');
    l1.setAttribute('stroke-width', '2.1');
    l1.setAttribute('stroke-linecap', 'round');
    const l2 = document.createElementNS(ns, 'path');
    l2.setAttribute('d', 'M12.5 3.5l-9 9');
    l2.setAttribute('stroke', '#c92a2a');
    l2.setAttribute('stroke-width', '2.1');
    l2.setAttribute('stroke-linecap', 'round');
    svg.appendChild(l1);
    svg.appendChild(l2);
    return svg;
  }

  function openDeleteOrgModal(iam, org, user, onStatus, onDeleted) {
    const prevFocus = document.activeElement;
    const expectedName = String((org && org.name) || '');
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Delete Organization');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(460px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Delete Organization'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Delete Organization window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '10px';

    body.appendChild(el('div', 'rc-auth-warning',
      'Are you sure you want to delete "' + expectedName + '"? This removes organization membership rules from this device.'
    ));

    const form = document.createElement('form');
    form.style.display = 'flex';
    form.style.flexDirection = 'column';
    form.style.gap = '8px';

    const promptLabel = el('label', 'muted-note',
      'Type "' + expectedName + '" to confirm deletion:'
    );
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input';
    nameInput.autocomplete = 'off';
    nameInput.spellcheck = false;
    nameInput.placeholder = expectedName;
    nameInput.setAttribute('aria-label', 'Confirm organization name');
    promptLabel.appendChild(nameInput);
    form.appendChild(promptLabel);

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    const btnRow = el('div', 'settings-iam-inline-form');
    const confirmBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete Organization');
    confirmBtn.type = 'submit';
    confirmBtn.disabled = true;
    const cancelBtn = el('button', 'retro-btn retro-btn-sm', 'Cancel');
    cancelBtn.type = 'button';
    btnRow.appendChild(confirmBtn);
    btnRow.appendChild(cancelBtn);
    form.appendChild(btnRow);

    body.appendChild(form);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function syncConfirmEnabled() {
      confirmBtn.disabled = nameInput.value.trim() !== expectedName.trim();
    }

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    nameInput.addEventListener('input', function () {
      syncConfirmEnabled();
      modalStatus.textContent = '';
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (nameInput.value.trim() !== expectedName.trim()) {
        syncConfirmEnabled();
        modalStatus.className = 'settings-iam-status is-error';
        modalStatus.textContent = 'Please type "' + expectedName + '" exactly to confirm.';
        return;
      }
      try {
        iam.deleteOrg(org.id, user.username);
        close();
        if (typeof onStatus === 'function') {
          onStatus('Deleted organization "' + expectedName + '".', false);
        }
        if (typeof onDeleted === 'function') onDeleted();
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        modalStatus.className = 'settings-iam-status is-error';
        modalStatus.textContent = msg;
        if (typeof onStatus === 'function') onStatus(msg, true);
      }
    });

    closeBtn.addEventListener('click', close);
    cancelBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    nameInput.focus();
  }

  function openSiteVersionsModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Website Versions');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(560px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Website Versions'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Website Versions window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    function refreshAll() {
      cardMount.textContent = '';
      const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
      renderSiteVersionsCard(cardMount, iam, latestOrg, user, setModalStatus, refreshAll);
      if (typeof onRefresh === 'function') onRefresh();
    }

    renderSiteVersionsCard(cardMount, iam, org, user, setModalStatus, refreshAll);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openAppApiPoliciesModal(iam, org, user, onStatus) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'App API Access & Permissions');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(640px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'App API Access & Permissions'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close App API Access & Permissions window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
    renderAppApiPoliciesCard(body, iam, latestOrg, user, setModalStatus);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openGroupsModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Group Policies');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(640px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Group Policies'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Group Policies window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    function refreshAll() {
      cardMount.textContent = '';
      const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
      renderGroupsCard(cardMount, iam, latestOrg, user, setModalStatus, refreshAll);
      if (typeof onRefresh === 'function') onRefresh();
    }

    renderGroupsCard(cardMount, iam, org, user, setModalStatus, refreshAll);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openRolesModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Roles');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(620px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Roles'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Roles window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    function refreshAll() {
      cardMount.textContent = '';
      const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
      renderRolesCard(cardMount, iam, latestOrg, user, setModalStatus, refreshAll);
      if (typeof onRefresh === 'function') onRefresh();
    }

    renderRolesCard(cardMount, iam, org, user, setModalStatus, refreshAll);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function createServiceAccountsIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const ant = document.createElementNS(ns, 'path');
    ant.setAttribute('d', 'M8 1.5v2');
    ant.setAttribute('stroke', 'currentColor');
    ant.setAttribute('stroke-width', '1.3');
    ant.setAttribute('stroke-linecap', 'round');
    const head = document.createElementNS(ns, 'rect');
    head.setAttribute('x', '2.5');
    head.setAttribute('y', '3.5');
    head.setAttribute('width', '11');
    head.setAttribute('height', '8.5');
    head.setAttribute('rx', '1.5');
    head.setAttribute('stroke', 'currentColor');
    head.setAttribute('stroke-width', '1.3');
    const e1 = document.createElementNS(ns, 'circle');
    e1.setAttribute('cx', '6');
    e1.setAttribute('cy', '7.5');
    e1.setAttribute('r', '1.1');
    e1.setAttribute('fill', 'currentColor');
    const e2 = document.createElementNS(ns, 'circle');
    e2.setAttribute('cx', '10');
    e2.setAttribute('cy', '7.5');
    e2.setAttribute('r', '1.1');
    e2.setAttribute('fill', 'currentColor');
    const mouth = document.createElementNS(ns, 'path');
    mouth.setAttribute('d', 'M5.5 10h5');
    mouth.setAttribute('stroke', 'currentColor');
    mouth.setAttribute('stroke-width', '1.2');
    mouth.setAttribute('stroke-linecap', 'round');
    const base = document.createElementNS(ns, 'path');
    base.setAttribute('d', 'M5.5 14h5');
    base.setAttribute('stroke', 'currentColor');
    base.setAttribute('stroke-width', '1.3');
    base.setAttribute('stroke-linecap', 'round');
    svg.appendChild(ant);
    svg.appendChild(head);
    svg.appendChild(e1);
    svg.appendChild(e2);
    svg.appendChild(mouth);
    svg.appendChild(base);
    return svg;
  }

  function renderServiceAccountsCard(target, iam, org, user, setStatus, onRefresh) {
    target.textContent = '';
    const card = el('div', 'settings-iam-card');
    card.appendChild(el('div', 'settings-iam-subtitle', 'Service Accounts'));
    card.appendChild(el('p', 'muted-note settings-iam-note',
      'Create non-interactive service accounts with scoped app permissions. Service accounts can be added to group policies and never receive Manage Organization privileges.'
    ));

    const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
    const doRefresh = function () {
      const refreshedOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || latestOrg;
      renderServiceAccountsCard(target, iam, refreshedOrg, user, setStatus, onRefresh);
      if (typeof onRefresh === 'function') onRefresh();
    };

    const createForm = el('form', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'Service account name (e.g., Export Bot)';
    nameInput.setAttribute('aria-label', 'New service account name');
    const descInput = document.createElement('input');
    descInput.type = 'text';
    descInput.className = 'rc-auth-input settings-iam-input';
    descInput.placeholder = 'Description (optional)';
    descInput.setAttribute('aria-label', 'New service account description');
    const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Service Account');
    createBtn.type = 'submit';
    createForm.appendChild(nameInput);
    createForm.appendChild(descInput);
    createForm.appendChild(createBtn);
    createForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      try {
        iam.createServiceAccount(latestOrg.id, user.username, {
          name: nameInput.value,
          description: descInput.value
        });
        setStatus('Created service account "' + nameInput.value.trim() + '".', false);
        doRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    card.appendChild(createForm);

    const accounts = typeof iam.listServiceAccounts === 'function' ? iam.listServiceAccounts(latestOrg.id) : [];
    const permKeys = iam.GROUP_PERMISSION_KEYS || ['manageSettings', 'accessProtectedApps', 'installApps', 'exportProfiles', 'exportSite'];
    const availableSlugs = collectAvailableAppSlugs(latestOrg, root);

    if (accounts.length === 0) {
      card.appendChild(el('p', 'muted-note settings-iam-note', 'No service accounts created yet.'));
    }

    accounts.forEach(function (sa) {
      const saWrap = el('div', 'settings-iam-group');
      const saHead = el('div', 'settings-iam-member-head');
      const titleWrap = el('div', 'settings-iam-org-meta');
      titleWrap.appendChild(el('strong', 'settings-iam-member-name', sa.name));
      titleWrap.appendChild(el('span', 'settings-iam-role-pill role-service', 'Service'));
      titleWrap.appendChild(el('span', 'settings-iam-badge' + (sa.enabled ? '' : ' is-locked'), sa.enabled ? 'Enabled' : 'Disabled'));
      saHead.appendChild(titleWrap);

      const ctrls = el('div', 'settings-iam-member-ctrls');
      const toggleBtn = el('button', 'retro-btn retro-btn-sm', sa.enabled ? 'Disable' : 'Enable');
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', function () {
        try {
          iam.updateServiceAccount(latestOrg.id, user.username, sa.id, { enabled: !sa.enabled });
          setStatus((sa.enabled ? 'Disabled' : 'Enabled') + ' service account "' + sa.name + '".', false);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        try {
          iam.deleteServiceAccount(latestOrg.id, user.username, sa.id);
          setStatus('Deleted service account "' + sa.name + '".', false);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      ctrls.appendChild(toggleBtn);
      ctrls.appendChild(delBtn);
      saHead.appendChild(ctrls);
      saWrap.appendChild(saHead);

      if (sa.description) {
        saWrap.appendChild(el('p', 'muted-note settings-iam-note', sa.description));
      }
      const saGroups = typeof iam.getServiceAccountGroups === 'function' ? iam.getServiceAccountGroups(latestOrg.id, sa.id) : [];
      if (saGroups.length > 0) {
        saWrap.appendChild(el('p', 'muted-note settings-iam-note',
          'Groups: ' + saGroups.map(function (g) { return g.name; }).join(', ')
        ));
      }

      const permGrid = el('div', 'settings-iam-perms');
      permKeys.forEach(function (pk) {
        const lbl = el('label', 'settings-iam-perm-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(sa.permissions && sa.permissions[pk]);
        cb.setAttribute('aria-label', sa.name + ' permission ' + (iam.PERMISSION_LABELS[pk] || pk));
        cb.addEventListener('change', function () {
          const patch = {};
          patch[pk] = cb.checked;
          try {
            iam.updateServiceAccountPermissions(latestOrg.id, user.username, sa.id, patch);
            setStatus('Updated permissions for "' + sa.name + '".', false);
            doRefresh();
          } catch (err) {
            cb.checked = !cb.checked;
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        lbl.appendChild(cb);
        lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk] || pk));
        permGrid.appendChild(lbl);
      });
      saWrap.appendChild(permGrid);

      const ruleSlugs = Object.keys(sa.appPolicies || {}).sort();
      if (ruleSlugs.length > 0) {
        const rulesList = el('div', 'settings-iam-app-rule-list');
        ruleSlugs.forEach(function (slugKey) {
          const mode = sa.appPolicies[slugKey];
          const chip = el('span', 'settings-iam-app-rule-chip ' + (mode === 'deny' ? 'is-denied' : 'is-allowed'));
          chip.appendChild(el('span', 'mono', slugKey + ': ' + (mode === 'deny' ? 'Deny' : 'Allow')));
          const rm = el('button', 'settings-iam-rule-rm', '×');
          rm.type = 'button';
          rm.title = 'Remove rule for ' + slugKey;
          rm.setAttribute('aria-label', 'Remove rule for ' + slugKey);
          rm.addEventListener('click', function () {
            try {
              iam.setServiceAccountAppAccess(latestOrg.id, user.username, sa.id, slugKey, 'inherit');
              doRefresh();
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          chip.appendChild(rm);
          rulesList.appendChild(chip);

          if (mode === 'allow' && typeof iam.getServiceAccountAppApiPolicy === 'function' && typeof iam.setServiceAccountAppApiPolicy === 'function') {
            const apiPol = iam.getServiceAccountAppApiPolicy(latestOrg.id, sa.id, slugKey);
            const apiRow = el('div', 'settings-iam-api-row');
            apiRow.appendChild(el('span', 'mono settings-iam-api-slug', slugKey + ' API'));
            const toggles = el('div', 'settings-iam-api-toggles');

            const enLbl = el('label', 'settings-iam-perm-item');
            const enCb = document.createElement('input');
            enCb.type = 'checkbox';
            enCb.checked = Boolean(apiPol.enabled);
            enCb.setAttribute('aria-label', 'Enable API for ' + slugKey + ' (' + sa.name + ')');
            enLbl.appendChild(enCb);
            enLbl.appendChild(el('span', null, 'API'));

            const readLbl = el('label', 'settings-iam-perm-item');
            const readCb = document.createElement('input');
            readCb.type = 'checkbox';
            readCb.checked = Boolean(apiPol.read);
            readCb.disabled = !apiPol.enabled;
            readCb.setAttribute('aria-label', 'Allow Read API for ' + slugKey + ' (' + sa.name + ')');
            readLbl.appendChild(readCb);
            readLbl.appendChild(el('span', null, 'Read'));

            const writeLbl = el('label', 'settings-iam-perm-item');
            const writeCb = document.createElement('input');
            writeCb.type = 'checkbox';
            writeCb.checked = Boolean(apiPol.write);
            writeCb.disabled = !apiPol.enabled;
            writeCb.setAttribute('aria-label', 'Allow Write API for ' + slugKey + ' (' + sa.name + ')');
            writeLbl.appendChild(writeCb);
            writeLbl.appendChild(el('span', null, 'Write'));

            const applyApiPatch = function (patch, desc) {
              try {
                const next = iam.setServiceAccountAppApiPolicy(latestOrg.id, user.username, sa.id, slugKey, patch);
                enCb.checked = Boolean(next.enabled);
                readCb.checked = Boolean(next.read);
                readCb.disabled = !next.enabled;
                writeCb.checked = Boolean(next.write);
                writeCb.disabled = !next.enabled;
                setStatus('Updated ' + desc + ' for "' + slugKey + '" (' + sa.name + ').', false);
              } catch (err) {
                setStatus(err && err.message ? err.message : String(err), true);
                doRefresh();
              }
            };
            enCb.addEventListener('change', function () { applyApiPatch({ enabled: enCb.checked }, enCb.checked ? 'API enabled' : 'API disabled'); });
            readCb.addEventListener('change', function () { applyApiPatch({ read: readCb.checked }, 'Read permission'); });
            writeCb.addEventListener('change', function () { applyApiPatch({ write: writeCb.checked }, 'Write permission'); });

            toggles.appendChild(enLbl);
            toggles.appendChild(readLbl);
            toggles.appendChild(writeLbl);
            apiRow.appendChild(toggles);
            saWrap.appendChild(apiRow);
          }
        });
        saWrap.appendChild(rulesList);
      }

      const ruleForm = el('form', 'settings-iam-inline-form');
      const slugCombo = createAppSlugCombobox(availableSlugs, sa.appPolicies, sa.name);
      const slugInput = slugCombo.input;
      const modeSel = document.createElement('select');
      modeSel.className = 'rc-auth-input settings-iam-select';
      modeSel.setAttribute('aria-label', 'Access mode for service account app rule');
      [
        { value: 'allow', label: 'Allow' },
        { value: 'deny', label: 'Deny' }
      ].forEach(function (o) {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        modeSel.appendChild(opt);
      });
      const addRuleBtn = el('button', 'retro-btn retro-btn-sm', 'Add App Rule');
      addRuleBtn.type = 'submit';
      ruleForm.appendChild(slugCombo.wrap);
      ruleForm.appendChild(modeSel);
      ruleForm.appendChild(addRuleBtn);
      ruleForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        try {
          iam.setServiceAccountAppAccess(latestOrg.id, user.username, sa.id, slugInput.value, modeSel.value);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      saWrap.appendChild(ruleForm);

      card.appendChild(saWrap);
    });

    target.appendChild(card);
  }

  function openAiConnectorsModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'AI Connectors');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(640px, 100%)';
    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'AI Connectors'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close AI Connectors window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '10px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    const cur = typeof iam.getAiPolicy === 'function' ? iam.getAiPolicy(org.id) : {
      allowedProviders: ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot'],
      allowUserOwnedKeys: true,
      allowedTools: [],
      requireApproval: 'writes',
      allowedApps: [],
      archivePlainOptOut: false
    };

    body.appendChild(el('p', 'settings-iam-muted', 'Configure allowed third-party agent connectors (Antigravity/Gemini, Claude Code/Anthropic, Codex/OpenAI, OpenRouter, GitHub Copilot), browser tools, approval mode, and monthly audit archive encryption.'));

    // Providers
    const provWrap = el('div', 'settings-iam-group');
    provWrap.appendChild(el('strong', '', 'Allowed Providers'));
    const provRow = el('div', '');
    provRow.style.display = 'flex';
    provRow.style.flexWrap = 'wrap';
    provRow.style.gap = '10px';
    provRow.style.marginTop = '4px';
    const provCheckboxes = [];
    (iam.AI_PROVIDERS || ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot']).forEach(function (pid) {
      const lbl = el('label', '');
      lbl.style.display = 'inline-flex';
      lbl.style.alignItems = 'center';
      lbl.style.gap = '4px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = pid;
      cb.checked = cur.allowedProviders.indexOf(pid) !== -1;
      cb.setAttribute('aria-label', 'Allow provider ' + pid);
      provCheckboxes.push(cb);
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(pid));
      provRow.appendChild(lbl);
    });
    provWrap.appendChild(provRow);
    body.appendChild(provWrap);

    // User-owned keys
    const keyLbl = el('label', '');
    keyLbl.style.display = 'inline-flex';
    keyLbl.style.alignItems = 'center';
    keyLbl.style.gap = '6px';
    const keyCb = document.createElement('input');
    keyCb.type = 'checkbox';
    keyCb.checked = cur.allowUserOwnedKeys !== false;
    keyCb.setAttribute('aria-label', 'Allow members to bring their own provider API keys');
    keyLbl.appendChild(keyCb);
    keyLbl.appendChild(document.createTextNode('Allow members to use their own provider API keys'));
    body.appendChild(keyLbl);

    // Tools
    const toolsWrap = el('div', 'settings-iam-group');
    toolsWrap.appendChild(el('strong', '', 'Allowed Browser Tools'));
    const toolsRow = el('div', '');
    toolsRow.style.display = 'flex';
    toolsRow.style.flexWrap = 'wrap';
    toolsRow.style.gap = '8px';
    toolsRow.style.marginTop = '4px';
    const toolCheckboxes = [];
    (iam.AI_TOOLS || []).forEach(function (tid) {
      const lbl = el('label', '');
      lbl.style.display = 'inline-flex';
      lbl.style.alignItems = 'center';
      lbl.style.gap = '4px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = tid;
      cb.checked = cur.allowedTools.indexOf(tid) !== -1;
      cb.setAttribute('aria-label', 'Allow tool ' + tid);
      toolCheckboxes.push(cb);
      lbl.appendChild(cb);
      lbl.appendChild(document.createTextNode(tid));
      toolsRow.appendChild(lbl);
    });
    toolsWrap.appendChild(toolsRow);
    body.appendChild(toolsWrap);

    // Approval mode
    const approvalWrap = el('div', '');
    approvalWrap.style.display = 'flex';
    approvalWrap.style.alignItems = 'center';
    approvalWrap.style.gap = '8px';
    approvalWrap.appendChild(el('strong', '', 'Tool Approval Mode:'));
    const approvalSel = document.createElement('select');
    approvalSel.className = 'rc-auth-input settings-iam-select';
    approvalSel.setAttribute('aria-label', 'Tool approval mode');
    (iam.AI_APPROVAL_MODES || ['always', 'writes', 'never']).forEach(function (m) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      opt.selected = cur.requireApproval === m;
      approvalSel.appendChild(opt);
    });
    approvalWrap.appendChild(approvalSel);
    body.appendChild(approvalWrap);

    // Allowed apps list
    const appsWrap = el('div', '');
    appsWrap.style.display = 'flex';
    appsWrap.style.flexDirection = 'column';
    appsWrap.style.gap = '4px';
    appsWrap.appendChild(el('strong', '', 'Allowed Apps (comma-separated slugs; blank = all permitted)'));
    const appsInput = document.createElement('input');
    appsInput.type = 'text';
    appsInput.className = 'rc-auth-input';
    appsInput.value = (cur.allowedApps || []).join(', ');
    appsInput.setAttribute('aria-label', 'Allowed app slugs for AI tools');
    appsWrap.appendChild(appsInput);
    body.appendChild(appsWrap);

    // Monthly archive encryption passphrase
    const archWrap = el('div', 'settings-iam-group');
    archWrap.appendChild(el('strong', '', 'Monthly Audit Archive Encryption'));
    const passInput = document.createElement('input');
    passInput.type = 'password';
    passInput.className = 'rc-auth-input';
    passInput.placeholder = 'Set/rotate archive zip passphrase (min 8 chars)';
    passInput.setAttribute('aria-label', 'Monthly audit archive passphrase');
    archWrap.appendChild(passInput);
    const plainOptLbl = el('label', '');
    plainOptLbl.style.display = 'inline-flex';
    plainOptLbl.style.alignItems = 'center';
    plainOptLbl.style.gap = '6px';
    plainOptLbl.style.marginTop = '4px';
    const plainOptCb = document.createElement('input');
    plainOptCb.type = 'checkbox';
    plainOptCb.checked = Boolean(cur.archivePlainOptOut);
    plainOptCb.setAttribute('aria-label', 'Opt out to plain unencrypted monthly zip archives');
    plainOptLbl.appendChild(plainOptCb);
    plainOptLbl.appendChild(document.createTextNode('Opt out to plain (unencrypted) zip archives'));
    archWrap.appendChild(plainOptLbl);
    body.appendChild(archWrap);

    const saveRow = el('div', '');
    saveRow.style.display = 'flex';
    saveRow.style.justifyContent = 'flex-end';
    saveRow.style.gap = '6px';
    const saveBtn = el('button', 'retro-btn retro-btn-sm', 'Save AI Policy');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', async function () {
      try {
        const patch = {
          allowedProviders: provCheckboxes.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }),
          allowUserOwnedKeys: keyCb.checked,
          allowedTools: toolCheckboxes.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }),
          requireApproval: approvalSel.value,
          allowedApps: appsInput.value.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean),
          archivePlainOptOut: plainOptCb.checked
        };
        iam.setAiPolicy(org.id, user.username, patch);
        if (passInput.value.trim()) {
          const convLog = root && root.CarnSiAiConversationLog;
          if (convLog && typeof convLog.setArchivePassphrase === 'function') {
            await convLog.setArchivePassphrase(org.id, user.username, passInput.value.trim());
            passInput.value = '';
          }
        }
        setModalStatus('AI Connectors policy saved.', false);
        if (typeof onRefresh === 'function') onRefresh();
      } catch (err) {
        setModalStatus(err && err.message ? err.message : String(err), true);
      }
    });
    saveRow.appendChild(saveBtn);
    body.appendChild(saveRow);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try { if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus(); } catch (_e) { /* ignore */ }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }
    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
    document.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);
    closeBtn.focus();
  }

  function openServiceAccountsModal(iam, org, user, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Service Accounts');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(640px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Service Accounts'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Service Accounts window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    renderServiceAccountsCard(cardMount, iam, org, user, setModalStatus, onRefresh);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function createMembersListIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    const paths = [
      'M4.5 6.5a1.85 1.85 0 1 0 0-3.7 1.85 1.85 0 0 0 0 3.7Z',
      'M1.2 12.2c0-1.7 1.48-2.9 3.3-2.9s3.3 1.2 3.3 2.9v.5H1.2v-.5Z',
      'M9.5 4.2h5.3v1.4H9.5V4.2Z',
      'M9.5 7.4h5.3v1.4H9.5V7.4Z',
      'M9.5 10.6h5.3V12H9.5v-1.4Z'
    ];
    paths.forEach(function (d) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  function renderMembersCard(target, iam, org, user, profilesApi, setStatus, onRefresh) {
    target.textContent = '';
    const membersCard = el('div', 'settings-iam-card');
    membersCard.appendChild(el('div', 'settings-iam-subtitle', 'Members & Permissions'));

    const latestOrg = (typeof iam.getOrg === 'function' ? iam.getOrg(org.id) : null) || org;
    const memberKeys = Object.keys(latestOrg.members);
    const managerCount = memberKeys.filter(function (k) {
      return latestOrg.members[k].permissions && latestOrg.members[k].permissions.manageOrg;
    }).length;

    function refreshAll() {
      renderMembersCard(target, iam, latestOrg, user, profilesApi, setStatus, onRefresh);
      if (typeof onRefresh === 'function') onRefresh();
    }

    memberKeys.forEach(function (mKey) {
      const m = latestOrg.members[mKey];
      const mRow = el('div', 'settings-iam-member');
      const mHead = el('div', 'settings-iam-member-head');
      mHead.appendChild(el('span', 'mono settings-iam-member-name', m.username + (m.username_lc === user.username_lc ? ' (you)' : '')));

      const mCtrls = el('div', 'settings-iam-member-ctrls');
      const roleSel = document.createElement('select');
      roleSel.className = 'rc-auth-input settings-iam-select';
      roleSel.setAttribute('aria-label', 'Role for ' + m.username);
      const availRoles = (typeof iam.listRoles === 'function') ? iam.listRoles(latestOrg.id) : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
      availRoles.forEach(function (r) {
        const opt = document.createElement('option');
        opt.value = r.name;
        opt.textContent = r.label;
        roleSel.appendChild(opt);
      });
      roleSel.value = m.role;
      roleSel.addEventListener('change', function () {
        try {
          iam.updateMemberRole(latestOrg.id, user.username, m.username, roleSel.value);
          refreshAll();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
          roleSel.value = m.role;
        }
      });

      const rmBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Remove');
      rmBtn.type = 'button';
      const isLastMgr = m.permissions.manageOrg && managerCount <= 1;
      rmBtn.disabled = isLastMgr;
      if (isLastMgr) rmBtn.title = 'Cannot remove the last administrator';
      rmBtn.addEventListener('click', function () {
        try {
          iam.removeMember(latestOrg.id, user.username, m.username);
          refreshAll();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });

      mCtrls.appendChild(roleSel);
      mCtrls.appendChild(rmBtn);
      mHead.appendChild(mCtrls);
      mRow.appendChild(mHead);

      const permGrid = el('div', 'settings-iam-perms');
      iam.PERMISSION_KEYS.forEach(function (pk) {
        const lbl = el('label', 'settings-iam-perm-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(m.permissions[pk]);
        if (pk === 'manageOrg' && isLastMgr) {
          cb.disabled = true;
          lbl.title = 'Cannot revoke from the last administrator';
        }
        cb.addEventListener('change', function () {
          const patch = {};
          patch[pk] = cb.checked;
          try {
            iam.updateMemberPermissions(latestOrg.id, user.username, m.username, patch);
            refreshAll();
          } catch (err) {
            cb.checked = !cb.checked;
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        lbl.appendChild(cb);
        lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
        permGrid.appendChild(lbl);
      });
      mRow.appendChild(permGrid);
      membersCard.appendChild(mRow);
    });

    // Add device profile to org
    if (profilesApi && typeof profilesApi.listProfiles === 'function') {
      const available = profilesApi.listProfiles().filter(function (p) {
        return !latestOrg.members[p.username_lc];
      });
      if (available.length > 0) {
        const addRow = el('div', 'settings-iam-inline-form settings-iam-add-row');
        const profSel = document.createElement('select');
        profSel.className = 'rc-auth-input settings-iam-select';
        profSel.setAttribute('aria-label', 'Device profile to add');
        available.forEach(function (p) {
          const opt = document.createElement('option');
          opt.value = p.username;
          opt.textContent = p.username;
          profSel.appendChild(opt);
        });
        const addRoleSel = document.createElement('select');
        addRoleSel.className = 'rc-auth-input settings-iam-select';
        addRoleSel.setAttribute('aria-label', 'Role for added member');
        const availAddRoles = (typeof iam.listRoles === 'function') ? iam.listRoles(latestOrg.id) : iam.ROLES.map(function (r) { return { name: r, label: formatRole(r) }; });
        availAddRoles.forEach(function (r) {
          const opt = document.createElement('option');
          opt.value = r.name;
          opt.textContent = r.label;
          addRoleSel.appendChild(opt);
        });
        addRoleSel.value = latestOrg.defaultRole;
        const addBtn = el('button', 'retro-btn retro-btn-sm', 'Add Profile');
        addBtn.type = 'button';
        addBtn.addEventListener('click', function () {
          try {
            iam.addMember(latestOrg.id, user.username, profSel.value, addRoleSel.value);
            refreshAll();
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        addRow.appendChild(profSel);
        addRow.appendChild(addRoleSel);
        addRow.appendChild(addBtn);
        membersCard.appendChild(addRow);
      }
    }
    target.appendChild(membersCard);
  }

  function openMembersModal(iam, org, user, profilesApi, onStatus, onRefresh) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Members & Permissions');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(620px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Members & Permissions'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Members & Permissions window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const cardMount = el('div', '');
    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    renderMembersCard(cardMount, iam, org, user, profilesApi, setModalStatus, onRefresh);
    body.appendChild(cardMount);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openExportOrgModal(iam, org, user, profilesApi, loginUI, onStatus) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Export Organization');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(520px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Export Organization'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Export Organization window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    renderExportOrgCard(body, iam, org, user, profilesApi, loginUI, setModalStatus, close);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openImportOrgModal(iam, loginUI, onStatus) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Import Org');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(520px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Import Org'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Import Org window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    renderImportOrgCard(body, iam, loginUI, setModalStatus);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function openCreateOrgModal(iam, user, onCreated, onStatus) {
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Create Organization on This Device');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(480px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Create Organization on This Device'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Create Organization on This Device window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '8px';

    const createForm = el('form', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'Organization name';
    nameInput.setAttribute('aria-label', 'Organization name');
    const defRole = document.createElement('select');
    defRole.className = 'rc-auth-input settings-iam-select';
    defRole.setAttribute('aria-label', 'Default role for new members');
    [
      { value: 'member', label: 'Default: Member' },
      { value: 'guest', label: 'Default: Guest' }
    ].forEach(function (o) {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      defRole.appendChild(opt);
    });
    const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Org');
    createBtn.type = 'submit';
    createForm.appendChild(nameInput);
    createForm.appendChild(defRole);
    createForm.appendChild(createBtn);

    const modalStatus = el('div', 'settings-iam-status');
    modalStatus.setAttribute('aria-live', 'polite');

    function setModalStatus(msg, isErr) {
      modalStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      modalStatus.textContent = msg || '';
      if (typeof onStatus === 'function') onStatus(msg, isErr);
    }

    body.appendChild(createForm);
    body.appendChild(modalStatus);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      try {
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch (_e) { /* ignore */ }
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }

    createForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      try {
        iam.createOrg(nameInput.value, user.username, { defaultRole: defRole.value });
        close();
        if (typeof onCreated === 'function') onCreated();
      } catch (err) {
        setModalStatus(err && err.message ? err.message : String(err), true);
      }
    });

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('mousedown', function (e) {
      if (e.target === backdrop) close();
    });
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeyDown, true);
    nameInput.focus();
  }

  function formatRole(role) {
    if (!role) return 'Personal';
    return role.charAt(0).toUpperCase() + role.slice(1);
  }

  function formatRoleLabel(org, roleKey) {
    if (org && org.roles && org.roles[roleKey] && org.roles[roleKey].label) {
      return org.roles[roleKey].label;
    }
    return formatRole(roleKey);
  }

  const selectedApiMemberByOrg = Object.create(null);

  function renderAppApiPoliciesCard(container, iam, org, user, setStatus) {
    if (typeof iam.getMemberAppApiPolicy !== 'function' || typeof iam.setMemberAppApiPolicy !== 'function') return;
    const memberKeys = Object.keys(org.members || {});
    if (memberKeys.length === 0) return;

    const card = el('div', 'settings-iam-card');
    card.appendChild(el('div', 'settings-iam-subtitle', 'App API Access & Permissions'));
    card.appendChild(el('p', 'muted-note settings-iam-note',
      'Control whether each app has its API enabled for a user profile, and which API permissions (Read / Write) that user can use.'
    ));

    let selectedKey = selectedApiMemberByOrg[org.id];
    if (!selectedKey || !org.members[selectedKey]) {
      selectedKey = org.members[user.username_lc] ? user.username_lc : memberKeys[0];
      selectedApiMemberByOrg[org.id] = selectedKey;
    }

    const controlsRow = el('div', 'settings-iam-inline-form');
    const userLbl = el('label', 'muted-note', 'User profile:');
    const userSel = document.createElement('select');
    userSel.className = 'rc-auth-input settings-iam-select';
    userSel.setAttribute('aria-label', 'User profile for app API policies');
    memberKeys.forEach(function (mk) {
      const m = org.members[mk];
      const opt = document.createElement('option');
      opt.value = mk;
      opt.textContent = m.username + (m.username_lc === user.username_lc ? ' (you)' : '') + ' — ' + formatRoleLabel(org, m.role);
      userSel.appendChild(opt);
    });
    userSel.value = selectedKey;
    controlsRow.appendChild(userLbl);
    controlsRow.appendChild(userSel);

    const filterInput = document.createElement('input');
    filterInput.type = 'text';
    filterInput.className = 'rc-auth-input settings-iam-input';
    filterInput.placeholder = 'Filter apps...';
    filterInput.setAttribute('aria-label', 'Filter apps for API permissions');
    controlsRow.appendChild(filterInput);
    card.appendChild(controlsRow);

    const listWrap = el('div', 'settings-iam-api-list');
    card.appendChild(listWrap);

    const availableApps = collectAvailableAppSlugs(org, root);

    function renderRows() {
      listWrap.textContent = '';
      const targetMember = org.members[selectedKey];
      if (!targetMember) return;
      const filtered = filterAppSlugOptions(availableApps, filterInput.value);
      if (filtered.length === 0) {
        listWrap.appendChild(el('p', 'muted-note settings-iam-note', 'No matching apps found.'));
        return;
      }

      filtered.forEach(function (app) {
        const policy = iam.getMemberAppApiPolicy(org.id, targetMember.username, app.slug);
        const row = el('div', 'settings-iam-api-row');

        const nameWrap = el('div', 'settings-iam-api-app');
        nameWrap.appendChild(el('span', 'mono settings-iam-api-slug', app.slug));
        if (app.title && app.title.toLowerCase() !== app.slug) {
          nameWrap.appendChild(el('span', 'muted-note settings-iam-api-title', app.title));
        }
        row.appendChild(nameWrap);

        const toggles = el('div', 'settings-iam-api-toggles');

        const enLbl = el('label', 'settings-iam-perm-item');
        const enCb = document.createElement('input');
        enCb.type = 'checkbox';
        enCb.checked = Boolean(policy.enabled);
        enCb.setAttribute('aria-label', 'Enable API for ' + app.slug + ' (' + targetMember.username + ')');
        enLbl.appendChild(enCb);
        enLbl.appendChild(el('span', null, 'API Enabled'));

        const readLbl = el('label', 'settings-iam-perm-item');
        const readCb = document.createElement('input');
        readCb.type = 'checkbox';
        readCb.checked = Boolean(policy.read);
        readCb.disabled = !policy.enabled;
        readCb.setAttribute('aria-label', 'Allow Read API for ' + app.slug + ' (' + targetMember.username + ')');
        readLbl.appendChild(readCb);
        readLbl.appendChild(el('span', null, 'Read'));

        const writeLbl = el('label', 'settings-iam-perm-item');
        const writeCb = document.createElement('input');
        writeCb.type = 'checkbox';
        writeCb.checked = Boolean(policy.write);
        writeCb.disabled = !policy.enabled;
        writeCb.setAttribute('aria-label', 'Allow Write API for ' + app.slug + ' (' + targetMember.username + ')');
        writeLbl.appendChild(writeCb);
        writeLbl.appendChild(el('span', null, 'Write'));

        function applyPatch(patch, desc) {
          try {
            const next = iam.setMemberAppApiPolicy(org.id, user.username, targetMember.username, app.slug, patch);
            enCb.checked = Boolean(next.enabled);
            readCb.checked = Boolean(next.read);
            readCb.disabled = !next.enabled;
            writeCb.checked = Boolean(next.write);
            writeCb.disabled = !next.enabled;
            setStatus('Updated ' + desc + ' for "' + app.slug + '" (' + targetMember.username + ').', false);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
            renderRows();
          }
        }

        enCb.addEventListener('change', function () {
          applyPatch({ enabled: enCb.checked }, enCb.checked ? 'API enabled' : 'API disabled');
        });
        readCb.addEventListener('change', function () {
          applyPatch({ read: readCb.checked }, 'Read permission');
        });
        writeCb.addEventListener('change', function () {
          applyPatch({ write: writeCb.checked }, 'Write permission');
        });

        toggles.appendChild(enLbl);
        toggles.appendChild(readLbl);
        toggles.appendChild(writeLbl);
        row.appendChild(toggles);
        listWrap.appendChild(row);
      });
    }

    userSel.addEventListener('change', function () {
      selectedKey = userSel.value;
      selectedApiMemberByOrg[org.id] = selectedKey;
      renderRows();
    });
    filterInput.addEventListener('input', renderRows);
    renderRows();

    container.appendChild(card);
  }

  function renderSiteVersionsCard(container, iam, org, user, setStatus, onRefresh) {
    if (typeof iam.getSiteVersionPolicy !== 'function' || typeof iam.setSiteVersionPolicy !== 'function') return;
    const doRefresh = typeof onRefresh === 'function'
      ? onRefresh
      : function () { renderAccountIamPanel(container); };
    const card = el('div', 'settings-iam-card');
    card.appendChild(el('div', 'settings-iam-subtitle', 'Website Versions'));
    card.appendChild(el('p', 'muted-note settings-iam-note',
      'Control which website release branches members can pull and activate under Website Version & Cache (latest, vN.M.0, and vN.0.0; patch branches vN.M.P are never allowed).'
    ));

    const policy = iam.getSiteVersionPolicy(org.id);

    const modeRow = el('div', 'settings-iam-inline-form');
    const modeLbl = el('label', 'muted-note', 'Policy mode:');
    const modeSel = document.createElement('select');
    modeSel.className = 'rc-auth-input settings-iam-select';
    modeSel.setAttribute('aria-label', 'Website version policy mode');
    const optAll = document.createElement('option');
    optAll.value = 'all';
    optAll.textContent = 'All eligible versions (latest, vN.M.0, vN.0.0)';
    const optAllow = document.createElement('option');
    optAllow.value = 'allowlist';
    optAllow.textContent = 'Only selected versions (allowlist)';
    modeSel.appendChild(optAll);
    modeSel.appendChild(optAllow);
    modeSel.value = policy.mode;
    modeSel.addEventListener('change', function () {
      try {
        const patch = { mode: modeSel.value };
        if (modeSel.value === 'allowlist' && policy.allowedVersions.length === 0) {
          patch.allowedVersions = ['latest'];
        }
        iam.setSiteVersionPolicy(org.id, user.username, patch);
        setStatus('Updated website version policy mode.', false);
        doRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    modeRow.appendChild(modeLbl);
    modeRow.appendChild(modeSel);
    card.appendChild(modeRow);

    if (policy.mode === 'all') {
      const minorLbl = el('label', 'settings-iam-perm-item');
      const minorCb = document.createElement('input');
      minorCb.type = 'checkbox';
      minorCb.checked = policy.allowMinor !== false;
      minorCb.addEventListener('change', function () {
        try {
          iam.setSiteVersionPolicy(org.id, user.username, { allowMinor: minorCb.checked });
          setStatus(minorCb.checked ? 'Enabled minor release branches (vN.M.0).' : 'Disabled minor release branches (vN.M.0).', false);
          doRefresh();
        } catch (err) {
          minorCb.checked = !minorCb.checked;
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      minorLbl.appendChild(minorCb);
      minorLbl.appendChild(el('span', null, 'Allow minor release branches (vN.M.0)'));
      card.appendChild(minorLbl);
    }

    const knownSet = new Set(['latest']);
    if (root.RCSiteCache && typeof root.RCSiteCache.getKnownBranches === 'function') {
      root.RCSiteCache.getKnownBranches().forEach(function (b) {
        const norm = iam.normalizeSiteVersionId(b);
        if (norm) knownSet.add(norm);
      });
    }
    policy.allowedVersions.forEach(function (b) { knownSet.add(b); });
    policy.deniedVersions.forEach(function (b) { knownSet.add(b); });

    const versionsGrid = el('div', 'settings-iam-perms');
    Array.from(knownSet).forEach(function (ver) {
      const lbl = el('label', 'settings-iam-perm-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      const isChecked = policy.mode === 'allowlist'
        ? policy.allowedVersions.indexOf(ver) !== -1
        : policy.deniedVersions.indexOf(ver) === -1;
      cb.checked = isChecked;
      cb.addEventListener('change', function () {
        try {
          if (policy.mode === 'allowlist') {
            const next = new Set(policy.allowedVersions);
            if (cb.checked) next.add(ver);
            else next.delete(ver);
            iam.setSiteVersionPolicy(org.id, user.username, { allowedVersions: Array.from(next) });
          } else {
            const next = new Set(policy.deniedVersions);
            if (cb.checked) next.delete(ver);
            else next.add(ver);
            iam.setSiteVersionPolicy(org.id, user.username, { deniedVersions: Array.from(next) });
          }
          setStatus('Updated access for version "' + ver + '".', false);
          doRefresh();
        } catch (err) {
          cb.checked = !cb.checked;
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      lbl.appendChild(cb);
      lbl.appendChild(el('span', null, ver));
      versionsGrid.appendChild(lbl);
    });
    card.appendChild(versionsGrid);

    const addForm = el('form', 'settings-iam-inline-form');
    const verInput = document.createElement('input');
    verInput.type = 'text';
    verInput.className = 'rc-auth-input settings-iam-input';
    verInput.placeholder = policy.mode === 'allowlist'
      ? 'Allow version (e.g., v6.2.0 or v5.0.0)'
      : 'Block version (e.g., v6.2.0 or v5.0.0)';
    verInput.setAttribute('aria-label', 'Website branch version');
    const addBtn = el('button', 'retro-btn retro-btn-sm', policy.mode === 'allowlist' ? 'Allow Version' : 'Block Version');
    addBtn.type = 'submit';
    addForm.appendChild(verInput);
    addForm.appendChild(addBtn);
    addForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      const raw = verInput.value.trim();
      if (!raw) return;
      try {
        if (policy.mode === 'allowlist') {
          const next = new Set(policy.allowedVersions);
          next.add(raw);
          iam.setSiteVersionPolicy(org.id, user.username, { allowedVersions: Array.from(next) });
          setStatus('Added "' + raw + '" to allowed versions.', false);
        } else {
          const next = new Set(policy.deniedVersions);
          next.add(raw);
          iam.setSiteVersionPolicy(org.id, user.username, { deniedVersions: Array.from(next) });
          setStatus('Added "' + raw + '" to blocked versions.', false);
        }
        verInput.value = '';
        doRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    card.appendChild(addForm);
    container.appendChild(card);
  }

  const SYSTEM_APP_SLUGS = Object.freeze([
    'files',
    'manager',
    'marketplace',
    'mobile',
    'shell',
    'statistics',
    'messaging',
    'browser',
    'ai'
  ]);

  function collectAvailableAppSlugs(org, rootRef) {
    const r = rootRef || root;
    const bySlug = new Map();

    const addSlug = function (rawSlug, title) {
      if (!rawSlug || typeof rawSlug !== 'string') return;
      const slug = rawSlug.trim().toLowerCase();
      if (!slug || /\.js$/i.test(slug)) return;
      const cleanTitle = (typeof title === 'string' && title.trim()) ? title.trim() : '';
      const existing = bySlug.get(slug);
      if (!existing) {
        bySlug.set(slug, { slug: slug, title: cleanTitle });
      } else if (!existing.title && cleanTitle) {
        existing.title = cleanTitle;
      }
    };

    if (r && r.CarnSiHubAI && typeof r.CarnSiHubAI.listApps === 'function') {
      try {
        const listed = r.CarnSiHubAI.listApps();
        if (Array.isArray(listed)) {
          listed.forEach(function (a) {
            if (a && a.slug) addSlug(a.slug, a.title);
          });
        }
      } catch (_e) { /* ignore */ }
    }

    if (r && r.CarnSiApiKeys && Array.isArray(r.CarnSiApiKeys.DEFAULT_APP_SLUGS)) {
      r.CarnSiApiKeys.DEFAULT_APP_SLUGS.forEach(function (s) { addSlug(s, ''); });
    }

    if (r && r.RCProtectedApps) {
      if (Array.isArray(r.RCProtectedApps.PROTECTED_APP_SLUGS)) {
        r.RCProtectedApps.PROTECTED_APP_SLUGS.forEach(function (s) { addSlug(s, ''); });
      }
      if (Array.isArray(r.RCProtectedApps.PUBLIC_APP_SLUGS)) {
        r.RCProtectedApps.PUBLIC_APP_SLUGS.forEach(function (s) { addSlug(s, ''); });
      }
    }

    SYSTEM_APP_SLUGS.forEach(function (s) { addSlug(s, ''); });

    if (org && typeof org === 'object') {
      if (org.appPolicies && typeof org.appPolicies === 'object') {
        Object.keys(org.appPolicies).forEach(function (s) { addSlug(s, ''); });
      }
      if (org.groups && typeof org.groups === 'object') {
        Object.keys(org.groups).forEach(function (gid) {
          const g = org.groups[gid];
          if (g && g.appPolicies && typeof g.appPolicies === 'object') {
            Object.keys(g.appPolicies).forEach(function (s) { addSlug(s, ''); });
          }
        });
      }
    }

    return Array.from(bySlug.values()).sort(function (a, b) {
      return a.slug.localeCompare(b.slug);
    });
  }

  function filterAppSlugOptions(options, query) {
    if (!Array.isArray(options)) return [];
    const q = String(query || '').trim().toLowerCase();
    if (!q) {
      return options.slice().sort(function (a, b) {
        return a.slug.localeCompare(b.slug);
      });
    }
    const matches = [];
    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      if (!opt || typeof opt.slug !== 'string') continue;
      const slugLc = opt.slug.toLowerCase();
      const titleLc = String(opt.title || '').toLowerCase();
      let rank = -1;
      if (slugLc === q) rank = 0;
      else if (slugLc.startsWith(q)) rank = 1;
      else if (titleLc && titleLc.startsWith(q)) rank = 2;
      else if (slugLc.includes(q)) rank = 3;
      else if (titleLc && titleLc.includes(q)) rank = 4;
      if (rank >= 0) {
        matches.push({ opt: opt, rank: rank });
      }
    }
    matches.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.opt.slug.localeCompare(b.opt.slug);
    });
    return matches.map(function (m) { return m.opt; });
  }

  function createAppSlugCombobox(options, existingPolicies, groupName) {
    const wrap = el('div', 'settings-iam-combobox');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'rc-auth-input settings-iam-input settings-iam-combobox-input';
    input.placeholder = 'Search app slug (e.g., pinball, marketplace)...';
    input.setAttribute('aria-label', 'App slug for ' + groupName);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.autocomplete = 'off';

    const listbox = el('div', 'settings-iam-combobox-list');
    listbox.setAttribute('role', 'listbox');
    listbox.hidden = true;

    let currentMatches = [];
    let activeIdx = -1;

    const closeList = function () {
      listbox.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      activeIdx = -1;
    };

    const selectOption = function (slug) {
      input.value = slug;
      closeList();
    };

    const updateActiveHighlight = function () {
      const items = listbox.querySelectorAll('.settings-iam-combobox-opt');
      for (let i = 0; i < items.length; i++) {
        const isActive = i === activeIdx;
        items[i].classList.toggle('is-active', isActive);
        items[i].setAttribute('aria-selected', isActive ? 'true' : 'false');
        if (isActive && typeof items[i].scrollIntoView === 'function') {
          items[i].scrollIntoView({ block: 'nearest' });
        }
      }
    };

    const renderOptions = function () {
      currentMatches = filterAppSlugOptions(options, input.value);
      activeIdx = -1;
      listbox.textContent = '';

      if (currentMatches.length === 0) {
        listbox.appendChild(el('div', 'settings-iam-combobox-empty', 'No matching app slugs'));
      } else {
        currentMatches.forEach(function (opt, idx) {
          const btn = el('button', 'settings-iam-combobox-opt');
          btn.type = 'button';
          btn.setAttribute('role', 'option');
          btn.setAttribute('aria-selected', 'false');
          const left = el('span', 'settings-iam-combobox-opt-main');
          left.appendChild(el('span', 'mono', opt.slug));
          if (opt.title && opt.title.toLowerCase() !== opt.slug) {
            left.appendChild(el('span', 'settings-iam-combobox-opt-title', opt.title));
          }
          btn.appendChild(left);

          const ruleMode = existingPolicies && existingPolicies[opt.slug];
          if (ruleMode === 'allow' || ruleMode === 'deny') {
            btn.appendChild(el(
              'span',
              'settings-iam-combobox-opt-rule ' + (ruleMode === 'deny' ? 'is-denied' : 'is-allowed'),
              ruleMode === 'deny' ? 'Deny' : 'Allow'
            ));
          }

          btn.addEventListener('mousedown', function (ev) {
            ev.preventDefault();
            selectOption(opt.slug);
          });
          btn.addEventListener('mouseenter', function () {
            activeIdx = idx;
            updateActiveHighlight();
          });
          listbox.appendChild(btn);
        });
      }

      listbox.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    };

    input.addEventListener('focus', renderOptions);
    input.addEventListener('input', renderOptions);
    input.addEventListener('blur', function () {
      closeList();
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (listbox.hidden) {
          renderOptions();
        }
        if (currentMatches.length > 0) {
          activeIdx = activeIdx < currentMatches.length - 1 ? activeIdx + 1 : 0;
          updateActiveHighlight();
        }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (listbox.hidden) {
          renderOptions();
        }
        if (currentMatches.length > 0) {
          activeIdx = activeIdx > 0 ? activeIdx - 1 : currentMatches.length - 1;
          updateActiveHighlight();
        }
      } else if (ev.key === 'Enter') {
        if (!listbox.hidden && activeIdx >= 0 && currentMatches[activeIdx]) {
          ev.preventDefault();
          selectOption(currentMatches[activeIdx].slug);
        }
      } else if (ev.key === 'Escape') {
        if (!listbox.hidden) {
          ev.preventDefault();
          closeList();
        }
      }
    });

    wrap.appendChild(input);
    wrap.appendChild(listbox);
    return { wrap: wrap, input: input };
  }

  function renderRolesCard(container, iam, org, user, setStatus, onRefresh) {
    if (typeof iam.listRoles !== 'function') return;
    const doRefresh = typeof onRefresh === 'function'
      ? onRefresh
      : function () { renderAccountIamPanel(container); };
    const rolesCard = el('div', 'settings-iam-card');
    rolesCard.appendChild(el('div', 'settings-iam-subtitle', 'Roles'));
    rolesCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Add, edit, or delete organization roles (including Guest). At least one non-administrator role is kept for new accounts.'
    ));

    const roles = iam.listRoles(org.id);
    const nonAdminCount = roles.filter(function (r) {
      return !(r.permissions && r.permissions.manageOrg);
    }).length;

    roles.forEach(function (r) {
      const rWrap = el('div', 'settings-iam-group');
      const rHead = el('div', 'settings-iam-member-head');
      const titleWrap = el('div', 'settings-iam-org-meta');
      titleWrap.appendChild(createRoleIconNode(org, r.name));
      titleWrap.appendChild(el('strong', 'settings-iam-member-name', r.label));
      if (r.name === org.defaultRole) {
        titleWrap.appendChild(el('span', 'settings-iam-badge', 'Default'));
      }
      rHead.appendChild(titleWrap);

      const isAdminRole = r.name === 'administrator';
      const isLastNonAdmin = !(r.permissions && r.permissions.manageOrg) && nonAdminCount <= 1;
      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.disabled = isAdminRole || isLastNonAdmin;
      if (isAdminRole) delBtn.title = 'Administrator role cannot be deleted';
      else if (isLastNonAdmin) delBtn.title = 'Keep at least one non-administrator role';
      delBtn.addEventListener('click', function () {
        try {
          iam.deleteRole(org.id, user.username, r.name);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      rHead.appendChild(delBtn);
      rWrap.appendChild(rHead);

      if (typeof iam.updateRoleIcon === 'function') {
        const iconRow = el('div', 'settings-iam-role-icon-row');
        const iconInput = document.createElement('input');
        iconInput.type = 'text';
        iconInput.className = 'rc-auth-input settings-iam-input mono';
        iconInput.placeholder = 'Role icon base64 (data:image/png;base64,...)';
        iconInput.setAttribute('aria-label', r.label + ' icon base64 image');
        iconInput.value = r.icon || '';

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/*';
        fileInput.hidden = true;
        fileInput.addEventListener('change', function () {
          const file = fileInput.files && fileInput.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = function () {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            try {
              iam.updateRoleIcon(org.id, user.username, r.name, dataUrl);
              setStatus('Updated icon for role "' + r.label + '".', false);
              doRefresh();
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          };
          reader.onerror = function () {
            setStatus('Failed to read selected image file.', true);
          };
          reader.readAsDataURL(file);
        });

        const uploadBtn = el('button', 'retro-btn retro-btn-sm', 'Upload');
        uploadBtn.type = 'button';
        uploadBtn.addEventListener('click', function () {
          fileInput.click();
        });

        const saveIconBtn = el('button', 'retro-btn retro-btn-sm', 'Save Icon');
        saveIconBtn.type = 'button';
        saveIconBtn.addEventListener('click', function () {
          try {
            iam.updateRoleIcon(org.id, user.username, r.name, iconInput.value);
            setStatus('Updated icon for role "' + r.label + '".', false);
            doRefresh();
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });

        const clearIconBtn = el('button', 'retro-btn retro-btn-sm', 'Clear');
        clearIconBtn.type = 'button';
        clearIconBtn.disabled = !r.icon;
        clearIconBtn.addEventListener('click', function () {
          try {
            iam.updateRoleIcon(org.id, user.username, r.name, '');
            setStatus('Cleared custom icon for role "' + r.label + '".', false);
            doRefresh();
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });

        iconInput.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            saveIconBtn.click();
          }
        });

        iconRow.appendChild(iconInput);
        iconRow.appendChild(fileInput);
        iconRow.appendChild(uploadBtn);
        iconRow.appendChild(saveIconBtn);
        iconRow.appendChild(clearIconBtn);
        rWrap.appendChild(iconRow);
      }

      const permGrid = el('div', 'settings-iam-perms');
      iam.PERMISSION_KEYS.forEach(function (pk) {
        const lbl = el('label', 'settings-iam-perm-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(r.permissions && r.permissions[pk]);
        if (isAdminRole && pk === 'manageOrg') {
          cb.disabled = true;
          lbl.title = 'Administrator must retain Manage Organization';
        }
        cb.addEventListener('change', function () {
          const patch = {};
          patch[pk] = cb.checked;
          try {
            iam.updateRolePermissions(org.id, user.username, r.name, patch);
            setStatus('Updated permissions for role "' + r.label + '".', false);
            doRefresh();
          } catch (err) {
            cb.checked = !cb.checked;
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        lbl.appendChild(cb);
        lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
        permGrid.appendChild(lbl);
      });
      rWrap.appendChild(permGrid);
      rolesCard.appendChild(rWrap);
    });

    // Add Role form
    const addForm = el('form', 'settings-iam-group');
    const topRow = el('div', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'New role name (e.g., Student, Editor)';
    nameInput.setAttribute('aria-label', 'New role name');
    const addBtn = el('button', 'retro-btn retro-btn-sm', 'Add Role');
    addBtn.type = 'submit';
    topRow.appendChild(nameInput);
    topRow.appendChild(addBtn);
    addForm.appendChild(topRow);

    const newIconRow = el('div', 'settings-iam-role-icon-row');
    const newIconInput = document.createElement('input');
    newIconInput.type = 'text';
    newIconInput.className = 'rc-auth-input settings-iam-input mono';
    newIconInput.placeholder = 'Optional icon base64 (data:image/png;base64,...)';
    newIconInput.setAttribute('aria-label', 'New role icon base64 image');
    const newIconFile = document.createElement('input');
    newIconFile.type = 'file';
    newIconFile.accept = 'image/*';
    newIconFile.hidden = true;
    newIconFile.addEventListener('change', function () {
      const file = newIconFile.files && newIconFile.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        newIconInput.value = typeof reader.result === 'string' ? reader.result : '';
      };
      reader.onerror = function () {
        setStatus('Failed to read selected image file.', true);
      };
      reader.readAsDataURL(file);
    });
    const newUploadBtn = el('button', 'retro-btn retro-btn-sm', 'Upload');
    newUploadBtn.type = 'button';
    newUploadBtn.addEventListener('click', function () {
      newIconFile.click();
    });
    newIconRow.appendChild(newIconInput);
    newIconRow.appendChild(newIconFile);
    newIconRow.appendChild(newUploadBtn);
    addForm.appendChild(newIconRow);

    const newPermGrid = el('div', 'settings-iam-perms');
    const newPermBoxes = {};
    iam.PERMISSION_KEYS.forEach(function (pk) {
      const lbl = el('label', 'settings-iam-perm-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = pk === 'manageSettings';
      newPermBoxes[pk] = cb;
      lbl.appendChild(cb);
      lbl.appendChild(el('span', null, iam.PERMISSION_LABELS[pk]));
      newPermGrid.appendChild(lbl);
    });
    addForm.appendChild(newPermGrid);

    addForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      const perms = {};
      iam.PERMISSION_KEYS.forEach(function (pk) {
        perms[pk] = Boolean(newPermBoxes[pk].checked);
      });
      try {
        iam.createRole(org.id, user.username, nameInput.value, perms, { icon: newIconInput.value });
        doRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    rolesCard.appendChild(addForm);
    container.appendChild(rolesCard);
  }

  function triggerDownload(filename, text, loginUI) {
    if (loginUI && typeof loginUI.triggerDownload === 'function') {
      loginUI.triggerDownload(filename, text);
      return;
    }
    const mime = /\.org$/i.test(String(filename || '')) ? 'text/plain;charset=utf-8' : 'application/json';
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderImportOrgCard(container, iam, loginUI, setStatus) {
    const secureStore = root.RCSecureStore;
    const importCard = el('div', 'settings-iam-card');
    importCard.appendChild(el('div', 'settings-iam-subtitle', 'Import Locked Organization'));
    importCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Import an Org-mode (.org) organization file to load organization info, policies, and selected user accounts. Importing locks this computer to that organization.'
    ));

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.org,.carnsi-org,.json,text/plain,application/json';
    fileInput.className = 'rc-auth-input settings-iam-input';
    fileInput.setAttribute('aria-label', 'Select organization bundle file');
    importCard.appendChild(fileInput);

    const previewBox = el('div', 'settings-iam-import-preview');
    previewBox.hidden = true;
    importCard.appendChild(previewBox);

    let pendingText = '';
    let pendingSummary = null;

    fileInput.addEventListener('change', async function () {
      pendingText = '';
      pendingSummary = null;
      previewBox.textContent = '';
      previewBox.hidden = true;
      setStatus('', false);

      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const summary = iam.inspectOrgBundle(text);
        pendingText = text;
        pendingSummary = summary;

        previewBox.hidden = false;
        const top = el('div', 'settings-row');
        top.appendChild(el('strong', null, summary.orgName));
        top.appendChild(el('span', 'settings-iam-badge is-locked', 'Will Lock Device'));
        previewBox.appendChild(top);

        const metaParts = [];
        if (summary.exportedAt) metaParts.push('Exported ' + summary.exportedAt.slice(0, 10));
        if (summary.exportedBy) metaParts.push('by ' + summary.exportedBy);
        if (summary.serviceAccountCount > 0) metaParts.push(summary.serviceAccountCount + ' service account(s)');
        if (summary.groupCount > 0) metaParts.push(summary.groupCount + ' group(s)');
        metaParts.push(summary.policyCount + ' app override(s)');
        previewBox.appendChild(el('p', 'muted-note settings-iam-note', metaParts.join(' · ')));

        if (Array.isArray(summary.groups) && summary.groups.length > 0) {
          const gNames = summary.groups.map(function (g) {
            return g.name + ' (' + g.memberCount + ' member' + (g.memberCount === 1 ? '' : 's') + ', ' + g.appPolicyCount + ' app rule' + (g.appPolicyCount === 1 ? '' : 's') + ')';
          }).join(', ');
          previewBox.appendChild(el('p', 'muted-note settings-iam-note', 'Groups: ' + gNames));
        }

        if (summary.withoutAdmin) {
          previewBox.appendChild(el('div', 'rc-auth-warning',
            'No administrator accounts included. Users can create accounts on this computer using default role "' +
            (summary.defaultRoleLabel || summary.defaultRole) + '".'
          ));
        }

        if (summary.accounts.length === 0) {
          previewBox.appendChild(el('p', 'muted-note settings-iam-note',
            'No pre-created accounts bundled. New accounts created on this computer receive the organization\'s configured default role and permissions.'
          ));
        } else {
          const accList = el('div', 'settings-iam-export-list');
          summary.accounts.forEach(function (acc) {
            const item = el('div', 'settings-iam-export-item');
            item.appendChild(el('span', 'mono settings-iam-member-name', acc.username));
            item.appendChild(el('span', 'settings-iam-role-pill role-' + acc.role, formatRole(acc.role)));
            if (acc.hasData) {
              item.appendChild(el('span', 'muted-note', '(includes app data)'));
            }
            accList.appendChild(item);
          });
          previewBox.appendChild(accList);
        }

        previewBox.appendChild(el('div', 'rc-auth-warning',
          'Importing locks this computer to "' + summary.orgName + '". Only a full carn.si instance reset can unlock it.'
        ));

        const ackLabel = el('label', 'rc-auth-checkbox-row');
        const ackCb = document.createElement('input');
        ackCb.type = 'checkbox';
        ackLabel.appendChild(ackCb);
        ackLabel.appendChild(el('span', null, 'I understand importing this organization locks this computer to it.'));
        previewBox.appendChild(ackLabel);

        const actionRow = el('div', 'settings-iam-inline-form');
        const impBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Import & Lock Computer');
        impBtn.type = 'button';
        impBtn.disabled = true;
        ackCb.addEventListener('change', function () {
          impBtn.disabled = !ackCb.checked;
        });

        async function runImport(replaceExisting) {
          impBtn.disabled = true;
          try {
            const res = await iam.importOrgBundle({
              bundleText: pendingText,
              replaceExistingProfiles: Boolean(replaceExisting),
              writeUserDataFn: function (uid, data) {
                return (secureStore && typeof secureStore.writeEncryptedUserData === 'function')
                  ? secureStore.writeEncryptedUserData(uid, data)
                  : Promise.resolve({ importedKeys: 0, importedDbs: 0 });
              }
            });
            pendingText = '';
            pendingSummary = null;
            fileInput.value = '';
            renderAccountIamPanel(container);
            const nextStatus = container.querySelector('.settings-iam-status');
            if (nextStatus) {
              nextStatus.className = 'settings-iam-status is-success';
              nextStatus.textContent = 'Imported "' + res.org.name + '" (' + res.importedAccounts + ' account(s)) and locked this computer.';
            }
          } catch (err) {
            if (err && err.code === 'PROFILE_CONFLICT' && !replaceExisting) {
              const names = Array.isArray(err.conflicts) ? err.conflicts.join(', ') : '';
              const ok = await window.RCDialog.confirm(
                'Existing local profile(s) conflict with this organization bundle: ' + names + '.\n\n' +
                'Replace those local profile(s) with the versions in the bundle?',
                { title: 'Profile Conflict', okText: 'Replace', danger: true }
              );
              if (ok) {
                await runImport(true);
                return;
              }
            }
            setStatus(err && err.message ? err.message : String(err), true);
            impBtn.disabled = !ackCb.checked;
          }
        }

        impBtn.addEventListener('click', function () {
          if (!pendingText || !ackCb.checked) return;
          runImport(false);
        });
        actionRow.appendChild(impBtn);
        previewBox.appendChild(actionRow);
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });

    container.appendChild(importCard);
  }

  function renderGroupsCard(container, iam, org, user, setStatus, onRefresh) {
    const doRefresh = typeof onRefresh === 'function'
      ? onRefresh
      : function () { renderAccountIamPanel(container); };
    const groupsCard = el('div', 'settings-iam-card');
    groupsCard.appendChild(el('div', 'settings-iam-subtitle', 'Group Policies'));
    groupsCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Define groups with permission and per-app overrides. Explicit Deny overrides Allow across groups; individual user overrides take highest priority.'
    ));

    const createForm = el('form', 'settings-iam-inline-form');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'rc-auth-input settings-iam-input';
    nameInput.placeholder = 'New group name (e.g., Students, Staff)';
    nameInput.setAttribute('aria-label', 'New group name');
    const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Group');
    createBtn.type = 'submit';
    createForm.appendChild(nameInput);
    createForm.appendChild(createBtn);
    createForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      try {
        iam.createGroup(org.id, user.username, nameInput.value);
        doRefresh();
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      }
    });
    groupsCard.appendChild(createForm);

    const groups = (typeof iam.listGroups === 'function') ? iam.listGroups(org.id) : [];
    const memberKeys = Object.keys(org.members);
    const serviceAccounts = (typeof iam.listServiceAccounts === 'function') ? iam.listServiceAccounts(org.id) : [];
    const groupPermKeys = iam.GROUP_PERMISSION_KEYS || ['manageSettings', 'accessProtectedApps', 'installApps', 'exportProfiles', 'exportSite'];

    groups.forEach(function (g) {
      const gWrap = el('div', 'settings-iam-group');
      const gHead = el('div', 'settings-iam-member-head');
      const gTitleWrap = el('div', 'settings-iam-org-meta');
      gTitleWrap.appendChild(el('strong', 'settings-iam-member-name', g.name));
      const gSaIds = Array.isArray(g.serviceAccounts) ? g.serviceAccounts : [];
      const countText = g.members.length + ' member' + (g.members.length === 1 ? '' : 's') +
        (gSaIds.length > 0 ? (', ' + gSaIds.length + ' service') : '');
      gTitleWrap.appendChild(el('span', 'settings-iam-badge', countText));
      gHead.appendChild(gTitleWrap);

      const delBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn', 'Delete');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function () {
        try {
          iam.deleteGroup(org.id, user.username, g.id);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      gHead.appendChild(delBtn);
      gWrap.appendChild(gHead);

      // Members assignment checkboxes
      if (memberKeys.length > 0) {
        const memRow = el('div', 'settings-iam-perms');
        memberKeys.forEach(function (mKey) {
          const m = org.members[mKey];
          const lbl = el('label', 'settings-iam-perm-item');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = g.members.indexOf(mKey) !== -1;
          cb.addEventListener('change', function () {
            try {
              if (cb.checked) {
                iam.addGroupMember(org.id, user.username, g.id, m.username);
              } else {
                iam.removeGroupMember(org.id, user.username, g.id, m.username);
              }
              doRefresh();
            } catch (err) {
              cb.checked = !cb.checked;
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          lbl.appendChild(cb);
          lbl.appendChild(el('span', 'mono', m.username));
          memRow.appendChild(lbl);
        });
        gWrap.appendChild(memRow);
      }

      // Service accounts assignment checkboxes
      if (serviceAccounts.length > 0) {
        const gSaIds = Array.isArray(g.serviceAccounts) ? g.serviceAccounts : [];
        const saLabel = el('div', 'muted-note settings-iam-note', 'Service Accounts:');
        gWrap.appendChild(saLabel);
        const saRow = el('div', 'settings-iam-perms');
        serviceAccounts.forEach(function (sa) {
          const lbl = el('label', 'settings-iam-perm-item');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = gSaIds.indexOf(sa.id) !== -1;
          cb.setAttribute('aria-label', 'Assign service account ' + sa.name + ' to ' + g.name);
          cb.addEventListener('change', function () {
            try {
              if (cb.checked) {
                iam.addGroupServiceAccount(org.id, user.username, g.id, sa.id);
              } else {
                iam.removeGroupServiceAccount(org.id, user.username, g.id, sa.id);
              }
              doRefresh();
            } catch (err) {
              cb.checked = !cb.checked;
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          lbl.appendChild(cb);
          lbl.appendChild(el('span', null, sa.name));
          lbl.appendChild(el('span', 'settings-iam-role-pill role-service', 'Service'));
          saRow.appendChild(lbl);
        });
        gWrap.appendChild(saRow);
      }

      // Permission overrides (Inherit / Allow / Deny)
      const permGrid = el('div', 'settings-iam-group-perms');
      groupPermKeys.forEach(function (pk) {
        const pRow = el('div', 'settings-iam-group-perm-row');
        pRow.appendChild(el('span', 'muted-note', iam.PERMISSION_LABELS[pk] || pk));
        const sel = document.createElement('select');
        sel.className = 'rc-auth-input settings-iam-select';
        sel.setAttribute('aria-label', g.name + ' permission ' + (iam.PERMISSION_LABELS[pk] || pk));
        [
          { value: 'inherit', label: 'Inherit' },
          { value: 'allow', label: 'Allow' },
          { value: 'deny', label: 'Deny' }
        ].forEach(function (o) {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          sel.appendChild(opt);
        });
        if (g.permissions && g.permissions[pk] === true) sel.value = 'allow';
        else if (g.permissions && g.permissions[pk] === false) sel.value = 'deny';
        else sel.value = 'inherit';
        sel.addEventListener('change', function () {
          const patch = {};
          if (sel.value === 'allow') patch[pk] = true;
          else if (sel.value === 'deny') patch[pk] = false;
          else patch[pk] = null;
          try {
            iam.updateGroupPermissions(org.id, user.username, g.id, patch);
            setStatus('Updated permission override for "' + g.name + '".', false);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
            doRefresh();
          }
        });
        pRow.appendChild(sel);
        permGrid.appendChild(pRow);
      });
      gWrap.appendChild(permGrid);

      // App policy rules
      const ruleSlugs = Object.keys(g.appPolicies || {}).sort();
      if (ruleSlugs.length > 0) {
        const rulesList = el('div', 'settings-iam-app-rule-list');
        ruleSlugs.forEach(function (slugKey) {
          const mode = g.appPolicies[slugKey];
          const chip = el('span', 'settings-iam-app-rule-chip ' + (mode === 'deny' ? 'is-denied' : 'is-allowed'));
          chip.appendChild(el('span', 'mono', slugKey + ': ' + (mode === 'deny' ? 'Deny' : 'Allow')));
          const rm = el('button', 'settings-iam-rule-rm', '×');
          rm.type = 'button';
          rm.title = 'Remove rule for ' + slugKey;
          rm.setAttribute('aria-label', 'Remove rule for ' + slugKey);
          rm.addEventListener('click', function () {
            try {
              iam.setGroupAppAccess(org.id, user.username, g.id, slugKey, 'inherit');
              doRefresh();
            } catch (err) {
              setStatus(err && err.message ? err.message : String(err), true);
            }
          });
          chip.appendChild(rm);
          rulesList.appendChild(chip);
        });
        gWrap.appendChild(rulesList);
      }

      const ruleForm = el('form', 'settings-iam-inline-form');
      const availableSlugs = collectAvailableAppSlugs(org, root);
      const slugCombo = createAppSlugCombobox(availableSlugs, g.appPolicies, g.name);
      const slugInput = slugCombo.input;
      const modeSel = document.createElement('select');
      modeSel.className = 'rc-auth-input settings-iam-select';
      modeSel.setAttribute('aria-label', 'Access mode for app rule');
      [
        { value: 'deny', label: 'Deny' },
        { value: 'allow', label: 'Allow' }
      ].forEach(function (o) {
        const opt = document.createElement('option');
        opt.value = o.value;
        opt.textContent = o.label;
        modeSel.appendChild(opt);
      });
      const addRuleBtn = el('button', 'retro-btn retro-btn-sm', 'Add App Rule');
      addRuleBtn.type = 'submit';
      ruleForm.appendChild(slugCombo.wrap);
      ruleForm.appendChild(modeSel);
      ruleForm.appendChild(addRuleBtn);
      ruleForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        try {
          iam.setGroupAppAccess(org.id, user.username, g.id, slugInput.value, modeSel.value);
          doRefresh();
        } catch (err) {
          setStatus(err && err.message ? err.message : String(err), true);
        }
      });
      gWrap.appendChild(ruleForm);

      // AI Connectors override section
      if (typeof iam.getGroupAiPolicy === 'function' && typeof iam.setGroupAiPolicy === 'function') {
        const aiWrap = el('div', 'settings-iam-ai-override');
        aiWrap.style.marginTop = '8px';
        aiWrap.style.paddingTop = '8px';
        aiWrap.style.borderTop = '1px dashed #808080';
        aiWrap.appendChild(el('strong', '', 'AI Connectors override'));

        const orgAiPolicy = typeof iam.getAiPolicy === 'function' ? iam.getAiPolicy(org.id) : {
          allowedProviders: ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot'],
          allowUserOwnedKeys: true,
          allowedTools: [],
          requireApproval: 'writes',
          allowedApps: []
        };
        const grpAiPolicy = iam.getGroupAiPolicy(org.id, g.id) || {};
        const providerChoices = iam.AI_PROVIDERS || ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot'];
        const toolChoices = iam.AI_TOOLS || [];
        const approvalChoices = iam.AI_APPROVAL_MODES || ['always', 'writes', 'never'];

        const updateGroupAiField = function (field, value) {
          try {
            const patch = {};
            patch[field] = value;
            iam.setGroupAiPolicy(org.id, user.username, g.id, patch);
            setStatus('Updated AI override (' + field + ') for "' + g.name + '".', false);
            doRefresh();
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        };

        // Inherit toggle helper for list fields
        const buildListOverride = function (field, labelText, choices, baseVal) {
          const row = el('div', 'settings-iam-ai-field');
          row.style.marginTop = '4px';
          const inherits = !Array.isArray(grpAiPolicy[field]);
          const hdr = el('label', '');
          hdr.style.display = 'inline-flex';
          hdr.style.alignItems = 'center';
          hdr.style.gap = '6px';
          const inhCb = document.createElement('input');
          inhCb.type = 'checkbox';
          inhCb.checked = inherits;
          inhCb.setAttribute('aria-label', labelText + ' inherit from organization for ' + g.name);
          hdr.appendChild(inhCb);
          hdr.appendChild(el('span', '', labelText + ' (Inherit from org)'));
          row.appendChild(hdr);

          const activeArr = inherits ? (baseVal || []) : grpAiPolicy[field];
          const checks = el('div', '');
          checks.style.display = 'flex';
          checks.style.flexWrap = 'wrap';
          checks.style.gap = '6px';
          checks.style.marginLeft = '18px';
          choices.forEach(function (item) {
            const cl = el('label', '');
            cl.style.display = 'inline-flex';
            cl.style.alignItems = 'center';
            cl.style.gap = '3px';
            cl.style.fontSize = '11px';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = item;
            cb.checked = activeArr.indexOf(item) !== -1;
            cb.disabled = inherits;
            cb.addEventListener('change', function () {
              const selected = Array.from(checks.querySelectorAll('input:checked')).map(function (n) { return n.value; });
              updateGroupAiField(field, selected);
            });
            cl.appendChild(cb);
            cl.appendChild(document.createTextNode(item));
            checks.appendChild(cl);
          });
          inhCb.addEventListener('change', function () {
            if (inhCb.checked) updateGroupAiField(field, null);
            else updateGroupAiField(field, (baseVal || []).slice());
          });
          row.appendChild(checks);
          aiWrap.appendChild(row);
        };

        buildListOverride('allowedProviders', 'Providers', providerChoices, orgAiPolicy.allowedProviders);
        buildListOverride('allowedTools', 'Tools', toolChoices, orgAiPolicy.allowedTools);

        // requireApproval override
        const appRow = el('div', 'settings-iam-ai-field');
        appRow.style.marginTop = '4px';
        appRow.style.display = 'flex';
        appRow.style.alignItems = 'center';
        appRow.style.gap = '6px';
        const appInh = grpAiPolicy.requireApproval === undefined;
        const appInhCb = document.createElement('input');
        appInhCb.type = 'checkbox';
        appInhCb.checked = appInh;
        appInhCb.setAttribute('aria-label', 'Approval mode inherit from organization for ' + g.name);
        const appSel = document.createElement('select');
        appSel.className = 'rc-auth-input settings-iam-select';
        appSel.disabled = appInh;
        appSel.setAttribute('aria-label', 'AI approval mode override for ' + g.name);
        approvalChoices.forEach(function (mode) {
          const opt = document.createElement('option');
          opt.value = mode;
          opt.textContent = mode;
          opt.selected = (appInh ? orgAiPolicy.requireApproval : grpAiPolicy.requireApproval) === mode;
          appSel.appendChild(opt);
        });
        appInhCb.addEventListener('change', function () {
          updateGroupAiField('requireApproval', appInhCb.checked ? null : orgAiPolicy.requireApproval);
        });
        appSel.addEventListener('change', function () {
          updateGroupAiField('requireApproval', appSel.value);
        });
        appRow.appendChild(el('span', '', 'Approval:'));
        appRow.appendChild(appInhCb);
        appRow.appendChild(el('span', '', 'Inherit'));
        appRow.appendChild(appSel);
        aiWrap.appendChild(appRow);

        // Effective policy preview
        const preview = el('div', 'settings-iam-muted mono');
        preview.style.fontSize = '11px';
        preview.style.marginTop = '4px';
        const effProviders = Array.isArray(grpAiPolicy.allowedProviders) ? grpAiPolicy.allowedProviders : orgAiPolicy.allowedProviders;
        const effTools = Array.isArray(grpAiPolicy.allowedTools) ? grpAiPolicy.allowedTools : orgAiPolicy.allowedTools;
        const effApproval = grpAiPolicy.requireApproval || orgAiPolicy.requireApproval;
        preview.textContent = 'Effective policy preview — providers: [' + effProviders.join(', ') + '], tools: ' + effTools.length + ', approval: ' + effApproval;
        aiWrap.appendChild(preview);

        gWrap.appendChild(aiWrap);
      }

      groupsCard.appendChild(gWrap);
    });

    container.appendChild(groupsCard);
  }

  function renderExportOrgCard(container, iam, org, user, profilesApi, loginUI, setStatus, onCancel) {
    const secureStore = root.RCSecureStore;
    const localMap = Object.create(null);
    if (profilesApi && typeof profilesApi.listProfiles === 'function') {
      profilesApi.listProfiles().forEach(function (p) {
        if (p && p.username_lc) localMap[p.username_lc] = p;
      });
    }

    const exportCard = el('div', 'settings-iam-card');
    exportCard.appendChild(el('div', 'settings-iam-subtitle', 'Export Organization'));
    exportCard.appendChild(el('p', 'muted-note settings-iam-note',
      'Download an Org-mode (.org) document containing organization info, policies, selected groups, and selected user accounts for another computer.'
    ));

    const listWrap = el('div', 'settings-iam-export-list');
    const checkboxes = [];
    Object.keys(org.members).forEach(function (mKey) {
      const m = org.members[mKey];
      const hasLocal = Boolean(localMap[mKey]);
      const row = el('label', 'settings-iam-export-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = m.username;
      cb.checked = hasLocal;
      cb.disabled = !hasLocal;
      checkboxes.push(cb);
      row.appendChild(cb);
      row.appendChild(el('span', 'mono settings-iam-member-name', m.username + (m.username_lc === user.username_lc ? ' (you)' : '')));
      row.appendChild(el('span', 'settings-iam-role-pill role-' + m.role, formatRole(m.role)));
      if (!hasLocal) {
        row.appendChild(el('span', 'muted-note', '(no local profile)'));
      }
      listWrap.appendChild(row);
    });
    exportCard.appendChild(listWrap);

    const serviceAccounts = (typeof iam.listServiceAccounts === 'function') ? iam.listServiceAccounts(org.id) : [];
    const saCheckboxes = [];
    if (serviceAccounts.length > 0) {
      exportCard.appendChild(el('div', 'muted-note settings-iam-note', 'Service accounts to include in this locked instance:'));
      const saListWrap = el('div', 'settings-iam-export-list');
      serviceAccounts.forEach(function (sa) {
        const row = el('label', 'settings-iam-export-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = sa.id;
        cb.checked = true;
        saCheckboxes.push(cb);
        row.appendChild(cb);
        row.appendChild(el('span', 'settings-iam-member-name', sa.name));
        row.appendChild(el('span', 'settings-iam-role-pill role-service', 'Service'));
        const appRuleCount = Object.keys(sa.appPolicies || {}).length;
        row.appendChild(el('span', 'muted-note', '(' + appRuleCount + ' app rule(s))'));
        saListWrap.appendChild(row);
      });
      exportCard.appendChild(saListWrap);
    }

    const groups = (typeof iam.listGroups === 'function') ? iam.listGroups(org.id) : [];
    const groupCheckboxes = [];
    if (groups.length > 0) {
      exportCard.appendChild(el('div', 'muted-note settings-iam-note', 'Groups to include in this locked instance:'));
      const gListWrap = el('div', 'settings-iam-export-list');
      groups.forEach(function (g) {
        const row = el('label', 'settings-iam-export-item');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = g.id;
        cb.checked = true;
        groupCheckboxes.push(cb);
        row.appendChild(cb);
        row.appendChild(el('span', 'settings-iam-member-name', g.name));
        const appRuleCount = Object.keys(g.appPolicies || {}).length;
        row.appendChild(el('span', 'muted-note', '(' + g.members.length + ' member(s), ' + appRuleCount + ' app rule(s))'));
        gListWrap.appendChild(row);
      });
      exportCard.appendChild(gListWrap);
    }

    const dataRow = el('label', 'rc-auth-checkbox-row');
    const includeDataCb = document.createElement('input');
    includeDataCb.type = 'checkbox';
    dataRow.appendChild(includeDataCb);
    dataRow.appendChild(el('span', null, 'Include encrypted app data for selected accounts'));
    exportCard.appendChild(dataRow);

    const expBtns = el('div', 'settings-iam-inline-form');
    const expBtn = el('button', 'retro-btn retro-btn-sm am-primary-btn', 'Export Org (.org)');
    expBtn.type = 'button';
    const expNoAdminBtn = el('button', 'retro-btn retro-btn-sm', 'Export Locked .org Without Admin');
    expNoAdminBtn.type = 'button';

    async function runOrgExport(withoutAdmin, btnEl) {
      const selected = checkboxes
        .filter(function (cb) {
          if (!cb.checked || cb.disabled) return false;
          if (withoutAdmin) {
            const uKey = String(cb.value || '').trim().toLowerCase();
            const m = org.members[uKey];
            if (m && m.permissions && m.permissions.manageOrg) return false;
          }
          return true;
        })
        .map(function (cb) { return cb.value; });
      if (!withoutAdmin && selected.length === 0) {
        setStatus('Select at least one local account to export.', true);
        return;
      }
      const selectedGroups = groupCheckboxes
        .filter(function (cb) { return cb.checked; })
        .map(function (cb) { return cb.value; });
      const selectedServiceAccounts = saCheckboxes
        .filter(function (cb) { return cb.checked; })
        .map(function (cb) { return cb.value; });
      btnEl.disabled = true;
      try {
        const res = await iam.exportOrgBundle({
          orgId: org.id,
          actorUsername: user.username,
          usernames: selected,
          serviceAccountIds: serviceAccounts.length > 0 ? selectedServiceAccounts : undefined,
          groupIds: groups.length > 0 ? selectedGroups : undefined,
          withoutAdmin: withoutAdmin,
          includeData: includeDataCb.checked,
          collectUserDataFn: function (uid) {
            return (secureStore && typeof secureStore.collectEncryptedUserData === 'function')
              ? secureStore.collectEncryptedUserData(uid)
              : Promise.resolve({ localStorage: {}, indexedDB: {} });
          }
        });
        triggerDownload(res.filename, res.text, loginUI);
        setStatus(
          withoutAdmin
            ? ('Exported locked no-admin "' + res.filename + '" (' + res.accountCount + ' account(s), ' +
               (res.groupCount || 0) + ' group(s)). New accounts use default role "' +
               formatRoleLabel(org, org.defaultRole) + '".')
            : ('Exported "' + res.filename + '" (' + res.accountCount + ' account(s), ' +
               (res.groupCount || 0) + ' group(s), ' + res.policyCount + ' app override(s)).'),
          false
        );
      } catch (err) {
        setStatus(err && err.message ? err.message : String(err), true);
      } finally {
        btnEl.disabled = false;
      }
    }

    expBtn.addEventListener('click', function () { runOrgExport(false, expBtn); });
    expNoAdminBtn.addEventListener('click', function () { runOrgExport(true, expNoAdminBtn); });
    expBtns.appendChild(expBtn);
    expBtns.appendChild(expNoAdminBtn);
    if (typeof onCancel === 'function') {
      const cancelExpBtn = el('button', 'retro-btn retro-btn-sm', 'Cancel');
      cancelExpBtn.type = 'button';
      cancelExpBtn.addEventListener('click', onCancel);
      expBtns.appendChild(cancelExpBtn);
    }
    exportCard.appendChild(expBtns);
    container.appendChild(exportCard);
  }

  function createGearIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const gear = document.createElementNS(ns, 'path');
    gear.setAttribute('d', 'M6.8 2h2.4l.4 1.6c.4.1.8.3 1.2.5l1.4-.9 1.7 1.7-.9 1.4c.2.4.4.8.5 1.2l1.5.4v2.4l-1.5.4c-.1.4-.3.8-.5 1.2l.9 1.4-1.7 1.7-1.4-.9c-.4.2-.8.4-1.2.5L9.2 15H6.8l-.4-1.6c-.4-.1-.8-.3-1.2-.5l-1.4.9-1.7-1.7.9-1.4c-.2-.4-.4-.8-.5-1.2L1 9.1V6.7l1.5-.4c.1-.4.3-.8.5-1.2l-.9-1.4 1.7-1.7 1.4.9c.4-.2.8-.4 1.2-.5L6.8 2Z');
    gear.setAttribute('stroke', 'currentColor');
    gear.setAttribute('stroke-width', '1.25');
    gear.setAttribute('stroke-linejoin', 'miter');
    const hole = document.createElementNS(ns, 'circle');
    hole.setAttribute('cx', '8');
    hole.setAttribute('cy', '8.5');
    hole.setAttribute('r', '2.1');
    hole.setAttribute('stroke', 'currentColor');
    hole.setAttribute('stroke-width', '1.25');
    svg.appendChild(gear);
    svg.appendChild(hole);
    return svg;
  }

  function createCheckIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const check = document.createElementNS(ns, 'path');
    check.setAttribute('d', 'M3 8.5l3.2 3.2L13 4.8');
    check.setAttribute('stroke', 'currentColor');
    check.setAttribute('stroke-width', '1.8');
    check.setAttribute('stroke-linecap', 'square');
    check.setAttribute('stroke-linejoin', 'miter');
    svg.appendChild(check);
    return svg;
  }

  function openAccountSettingsModal(user) {
    if (!user) return;
    const prevFocus = document.activeElement;
    const backdrop = el('div', 'about-modal-backdrop');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Account Settings');
    backdrop.style.zIndex = '1200';

    const frame = el('div', 'retro-win-frame');
    frame.style.width = 'min(480px, 100%)';

    const win = el('div', 'retro-win');

    const titlebar = el('header', 'retro-titlebar');
    const left = el('div', 'retro-titlebar-left');
    left.appendChild(el('h2', 'retro-titlebar-title', 'Account Settings'));
    const ctrls = el('div', 'retro-win-controls');
    const closeBtn = el('button', 'win-ctrl-btn', 'X');
    closeBtn.type = 'button';
    closeBtn.title = 'Close window';
    closeBtn.setAttribute('aria-label', 'Close Account Settings window');
    ctrls.appendChild(closeBtn);
    titlebar.appendChild(left);
    titlebar.appendChild(ctrls);

    const body = el('div', 'retro-body');
    body.style.display = 'flex';
    body.style.flexDirection = 'column';
    body.style.gap = '10px';
    body.style.maxHeight = '80vh';
    body.style.overflow = 'auto';

    const userRow = el('div', 'settings-row settings-account-row');
    userRow.appendChild(el('span', 'mono muted-note', 'Signed in: ' + user.username));
    body.appendChild(userRow);

    // Inline Change Password row: current password, new password, confirm password, checkmark button
    const pwForm = el('form', 'settings-account-pw-form');
    pwForm.setAttribute('aria-label', 'Change Password');
    const pwCur = document.createElement('input');
    pwCur.type = 'password';
    pwCur.className = 'retro-input settings-account-pw-input';
    pwCur.placeholder = 'Current password';
    pwCur.setAttribute('aria-label', 'Current password');
    pwCur.autocomplete = 'current-password';

    const pwNew = document.createElement('input');
    pwNew.type = 'password';
    pwNew.className = 'retro-input settings-account-pw-input';
    pwNew.placeholder = 'New password';
    pwNew.setAttribute('aria-label', 'New password');
    pwNew.autocomplete = 'new-password';

    const pwConfirm = document.createElement('input');
    pwConfirm.type = 'password';
    pwConfirm.className = 'retro-input settings-account-pw-input';
    pwConfirm.placeholder = 'Confirm password';
    pwConfirm.setAttribute('aria-label', 'Confirm password');
    pwConfirm.autocomplete = 'new-password';

    const pwSubmitBtn = el('button', 'retro-btn retro-btn-sm settings-account-pw-submit');
    pwSubmitBtn.type = 'submit';
    pwSubmitBtn.title = 'Change Password';
    pwSubmitBtn.setAttribute('aria-label', 'Change Password');
    pwSubmitBtn.appendChild(createCheckIconSvg());

    pwForm.appendChild(pwCur);
    pwForm.appendChild(pwNew);
    pwForm.appendChild(pwConfirm);
    pwForm.appendChild(pwSubmitBtn);
    body.appendChild(pwForm);

    const pwStatus = el('div', 'settings-iam-status');
    pwStatus.setAttribute('aria-live', 'polite');
    body.appendChild(pwStatus);

    pwForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (pwNew.value !== pwConfirm.value) {
        pwStatus.className = 'settings-iam-status is-error';
        pwStatus.textContent = 'New passwords do not match.';
        return;
      }
      pwSubmitBtn.disabled = true;
      pwStatus.className = 'settings-iam-status';
      pwStatus.textContent = 'Re-wrapping vault key...';
      try {
        if (root.RCSession && typeof root.RCSession.changePassword === 'function') {
          await root.RCSession.changePassword(pwCur.value, pwNew.value);
        } else if (root.RCProfiles && typeof root.RCProfiles.changePassword === 'function') {
          await root.RCProfiles.changePassword(user.username, pwCur.value, pwNew.value);
          if (root.RCSession && typeof root.RCSession.refreshProfileMetadata === 'function') {
            root.RCSession.refreshProfileMetadata();
          }
        }
        pwCur.value = '';
        pwNew.value = '';
        pwConfirm.value = '';
        pwStatus.className = 'settings-iam-status is-success';
        pwStatus.textContent = 'Password changed.';
      } catch (err) {
        pwStatus.className = 'settings-iam-status is-error';
        pwStatus.textContent = err && err.message ? err.message : String(err);
      } finally {
        pwSubmitBtn.disabled = false;
      }
    });

    // Auto sign-out after inactivity (synced with carnsi_apps_autolock_v1)
    const AUTOLOCK_PREF_KEY = 'carnsi_apps_autolock_v1';
    const DEFAULT_MINUTES = 15;
    function clampMinutes(raw) {
      const n = Math.floor(Number(raw));
      if (!Number.isFinite(n) || n < 1) return DEFAULT_MINUTES;
      return Math.min(1440, n);
    }
    let autolockPref = { enabled: false, minutes: DEFAULT_MINUTES };
    try {
      const raw = localStorage.getItem(AUTOLOCK_PREF_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          autolockPref = {
            enabled: parsed.enabled === true,
            minutes: clampMinutes(parsed.minutes)
          };
        }
      }
    } catch (_err) { /* ignore */ }

    const autolockRow = el('div', 'settings-row');
    const toggleLabel = el('label', 'settings-toggle-row');
    const autolockToggle = document.createElement('input');
    autolockToggle.type = 'checkbox';
    autolockToggle.checked = autolockPref.enabled;
    toggleLabel.appendChild(autolockToggle);
    toggleLabel.appendChild(el('span', null, 'Auto sign-out after inactivity'));

    const minLabel = el('label', 'settings-autolock-minutes');
    const autolockMinutes = document.createElement('input');
    autolockMinutes.type = 'number';
    autolockMinutes.min = '1';
    autolockMinutes.max = '1440';
    autolockMinutes.step = '1';
    autolockMinutes.value = String(autolockPref.minutes);
    autolockMinutes.setAttribute('aria-label', 'Inactivity timeout in minutes');
    autolockMinutes.disabled = !autolockPref.enabled;
    minLabel.appendChild(autolockMinutes);
    minLabel.appendChild(el('span', null, 'min'));

    function persistAutolock() {
      const enabled = autolockToggle.checked;
      const clamped = clampMinutes(autolockMinutes.value);
      autolockMinutes.value = String(clamped);
      autolockMinutes.disabled = !enabled;
      try {
        localStorage.setItem(AUTOLOCK_PREF_KEY, JSON.stringify({ enabled: Boolean(enabled), minutes: clamped }));
      } catch (_err) { /* ignore */ }
      if (root.RCSession && typeof root.RCSession.setIdleMinutes === 'function') {
        root.RCSession.setIdleMinutes(enabled ? clamped : 0);
      }
      const mainToggle = document.getElementById('settings-autolock-toggle');
      const mainMins = document.getElementById('settings-autolock-minutes');
      if (mainToggle) mainToggle.checked = enabled;
      if (mainMins) {
        mainMins.value = String(clamped);
        mainMins.disabled = !enabled;
      }
    }

    autolockToggle.addEventListener('change', persistAutolock);
    autolockMinutes.addEventListener('change', persistAutolock);

    autolockRow.appendChild(toggleLabel);
    autolockRow.appendChild(minLabel);
    body.appendChild(autolockRow);

    win.appendChild(titlebar);
    win.appendChild(body);
    frame.appendChild(win);
    backdrop.appendChild(frame);
    document.body.appendChild(backdrop);

    function close() {
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (_err) { /* ignore */ }
      }
    }

    function onKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        ev.preventDefault();
        close();
      }
    }

    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) close();
    });
    document.addEventListener('keydown', onKeyDown, true);
    closeBtn.focus();
  }

  function renderAccountIamPanel(container) {
    if (!container) return;
    container.textContent = '';

    const iam = root.RCIAM;
    const session = root.RCSession;
    const profilesApi = root.RCProfiles;
    const loginUI = root.RCLoginUI;

    if (!iam || !session) {
      container.appendChild(el('span', 'muted-note', 'Identity and Access Permissions module unavailable.'));
      return;
    }

    const user = session.getCurrentUser();
    const lock = iam.getDeviceLock();
    const allOrgs = iam.listOrgs();
    const isUnlinkedDevice = allOrgs.length === 0 && !lock;

    const status = el('div', 'settings-iam-status');
    status.setAttribute('aria-live', 'polite');

    function setStatus(msg, isErr) {
      status.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
      status.textContent = msg || '';
      if (accountOrgStatus && accountOrgActions && !accountOrgActions.hidden) {
        accountOrgStatus.className = 'settings-iam-status' + (isErr ? ' is-error' : ' is-success');
        accountOrgStatus.textContent = msg || '';
        accountOrgStatus.hidden = !msg;
      }
    }

    const accountOrgActions = document.getElementById('settings-account-org-actions');
    const accountOrgStatus = document.getElementById('settings-account-org-status');
    const orgSection = document.getElementById('settings-org-section');
    const accountSection = document.getElementById('settings-account-section');
    if (accountOrgActions) {
      accountOrgActions.textContent = '';
      accountOrgActions.hidden = true;
    }
    if (accountOrgStatus) {
      accountOrgStatus.textContent = '';
      accountOrgStatus.className = 'settings-iam-status';
      accountOrgStatus.hidden = true;
    }
    if (orgSection) {
      orgSection.hidden = false;
    }
    if (accountSection && user && iam.getEffectiveContext(user.username).org) {
      accountSection.classList.remove('is-org-compact');
      accountSection.hidden = true;
    }

    const activeCtx = user ? iam.getEffectiveContext(user.username) : null;
    const isInOrg = Boolean(user && activeCtx && activeCtx.org);

    // Header + admin actions (device lock status icon is shown in the title bar)
    const header = el('div', 'settings-iam-header');
    header.appendChild(el('strong', 'settings-section-title', 'Organization & Access Permissions'));
    const headerRight = document.createElement('div');
    headerRight.className = 'settings-iam-header-right';
    if (isInOrg && activeCtx.permissions && activeCtx.permissions.manageOrg) {
      const adminActions = document.createElement('div');
      adminActions.className = 'settings-iam-admin-actions';

      const defaultRoleIconBtn = el('button', 'retro-btn retro-btn-sm');
      defaultRoleIconBtn.type = 'button';
      defaultRoleIconBtn.title = 'Default role for new accounts/joins';
      defaultRoleIconBtn.setAttribute('aria-label', 'Default role for new accounts/joins');
      defaultRoleIconBtn.setAttribute('data-iam-tour', 'default-role');
      defaultRoleIconBtn.style.display = 'inline-flex';
      defaultRoleIconBtn.style.alignItems = 'center';
      defaultRoleIconBtn.style.justifyContent = 'center';
      defaultRoleIconBtn.style.padding = '2px 6px';
      defaultRoleIconBtn.style.lineHeight = '1';
      defaultRoleIconBtn.appendChild(createDefaultRoleIconSvg());
      defaultRoleIconBtn.addEventListener('click', function () {
        openDefaultRoleModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(defaultRoleIconBtn);

      const membersIconBtn = el('button', 'retro-btn retro-btn-sm');
      membersIconBtn.type = 'button';
      membersIconBtn.title = 'Members & Permissions';
      membersIconBtn.setAttribute('aria-label', 'Members & Permissions');
      membersIconBtn.setAttribute('data-iam-tour', 'members');
      membersIconBtn.style.display = 'inline-flex';
      membersIconBtn.style.alignItems = 'center';
      membersIconBtn.style.justifyContent = 'center';
      membersIconBtn.style.padding = '2px 6px';
      membersIconBtn.style.lineHeight = '1';
      membersIconBtn.appendChild(createMembersListIconSvg());
      membersIconBtn.addEventListener('click', function () {
        openMembersModal(iam, activeCtx.org, user, profilesApi, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(membersIconBtn);

      const serviceAccountsIconBtn = el('button', 'retro-btn retro-btn-sm');
      serviceAccountsIconBtn.type = 'button';
      serviceAccountsIconBtn.title = 'Service Accounts';
      serviceAccountsIconBtn.setAttribute('aria-label', 'Service Accounts');
      serviceAccountsIconBtn.setAttribute('data-iam-tour', 'service-accounts');
      serviceAccountsIconBtn.style.display = 'inline-flex';
      serviceAccountsIconBtn.style.alignItems = 'center';
      serviceAccountsIconBtn.style.justifyContent = 'center';
      serviceAccountsIconBtn.style.padding = '2px 6px';
      serviceAccountsIconBtn.style.lineHeight = '1';
      serviceAccountsIconBtn.appendChild(createServiceAccountsIconSvg());
      serviceAccountsIconBtn.addEventListener('click', function () {
        openServiceAccountsModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(serviceAccountsIconBtn);

      const rolesIconBtn = el('button', 'retro-btn retro-btn-sm');
      rolesIconBtn.type = 'button';
      rolesIconBtn.title = 'Roles';
      rolesIconBtn.setAttribute('aria-label', 'Roles');
      rolesIconBtn.setAttribute('data-iam-tour', 'roles');
      rolesIconBtn.style.display = 'inline-flex';
      rolesIconBtn.style.alignItems = 'center';
      rolesIconBtn.style.justifyContent = 'center';
      rolesIconBtn.style.padding = '2px 6px';
      rolesIconBtn.style.lineHeight = '1';
      rolesIconBtn.appendChild(createRolesListIconSvg());
      rolesIconBtn.addEventListener('click', function () {
        openRolesModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(rolesIconBtn);

      const groupsIconBtn = el('button', 'retro-btn retro-btn-sm');
      groupsIconBtn.type = 'button';
      groupsIconBtn.title = 'Group Policies';
      groupsIconBtn.setAttribute('aria-label', 'Group Policies');
      groupsIconBtn.setAttribute('data-iam-tour', 'groups');
      groupsIconBtn.style.display = 'inline-flex';
      groupsIconBtn.style.alignItems = 'center';
      groupsIconBtn.style.justifyContent = 'center';
      groupsIconBtn.style.padding = '2px 6px';
      groupsIconBtn.style.lineHeight = '1';
      groupsIconBtn.appendChild(createSecurityDocIconSvg());
      groupsIconBtn.addEventListener('click', function () {
        openGroupsModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(groupsIconBtn);

      const apiIconBtn = el('button', 'retro-btn retro-btn-sm');
      apiIconBtn.type = 'button';
      apiIconBtn.title = 'App API Access & Permissions';
      apiIconBtn.setAttribute('aria-label', 'App API Access & Permissions');
      apiIconBtn.setAttribute('data-iam-tour', 'api-policies');
      apiIconBtn.style.display = 'inline-flex';
      apiIconBtn.style.alignItems = 'center';
      apiIconBtn.style.justifyContent = 'center';
      apiIconBtn.style.padding = '2px 5px';
      apiIconBtn.style.lineHeight = '1';
      apiIconBtn.appendChild(createApiIconSvg());
      apiIconBtn.addEventListener('click', function () {
        openAppApiPoliciesModal(iam, activeCtx.org, user, setStatus);
      });
      adminActions.appendChild(apiIconBtn);

      const aiIconBtn = el('button', 'retro-btn retro-btn-sm', 'AI');
      aiIconBtn.type = 'button';
      aiIconBtn.title = 'AI Connectors';
      aiIconBtn.setAttribute('aria-label', 'AI Connectors');
      aiIconBtn.setAttribute('data-iam-tour', 'ai-connectors');
      aiIconBtn.style.display = 'inline-flex';
      aiIconBtn.style.alignItems = 'center';
      aiIconBtn.style.justifyContent = 'center';
      aiIconBtn.style.padding = '2px 6px';
      aiIconBtn.style.lineHeight = '1';
      aiIconBtn.addEventListener('click', function () {
        openAiConnectorsModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(aiIconBtn);

      const versionIconBtn = el('button', 'retro-btn retro-btn-sm');
      versionIconBtn.type = 'button';
      versionIconBtn.title = 'Website Versions';
      versionIconBtn.setAttribute('aria-label', 'Website Versions');
      versionIconBtn.setAttribute('data-iam-tour', 'site-versions');
      versionIconBtn.style.display = 'inline-flex';
      versionIconBtn.style.alignItems = 'center';
      versionIconBtn.style.justifyContent = 'center';
      versionIconBtn.style.padding = '2px 5px';
      versionIconBtn.style.lineHeight = '1';
      versionIconBtn.appendChild(createVersionIconSvg());
      versionIconBtn.addEventListener('click', function () {
        openSiteVersionsModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(versionIconBtn);

      const deviceLockIconBtn = el('button', 'retro-btn retro-btn-sm');
      deviceLockIconBtn.type = 'button';
      deviceLockIconBtn.title = 'Device Organization Lock';
      deviceLockIconBtn.setAttribute('aria-label', 'Device Organization Lock');
      deviceLockIconBtn.setAttribute('data-iam-tour', 'device-lock');
      deviceLockIconBtn.style.display = 'inline-flex';
      deviceLockIconBtn.style.alignItems = 'center';
      deviceLockIconBtn.style.justifyContent = 'center';
      deviceLockIconBtn.style.padding = '2px 6px';
      deviceLockIconBtn.style.lineHeight = '1';
      deviceLockIconBtn.appendChild(createDeviceOrgLockIconSvg());
      deviceLockIconBtn.addEventListener('click', function () {
        openDeviceOrgLockModal(iam, activeCtx.org, user, setStatus, function () {
          renderAccountIamPanel(container);
        });
      });
      adminActions.appendChild(deviceLockIconBtn);

      const exportIconBtn = el('button', 'retro-btn retro-btn-sm');
      exportIconBtn.type = 'button';
      exportIconBtn.title = 'Export Organization';
      exportIconBtn.setAttribute('aria-label', 'Export Organization');
      exportIconBtn.setAttribute('data-iam-tour', 'export-org');
      exportIconBtn.style.display = 'inline-flex';
      exportIconBtn.style.alignItems = 'center';
      exportIconBtn.style.justifyContent = 'center';
      exportIconBtn.style.padding = '2px 6px';
      exportIconBtn.style.lineHeight = '1';
      exportIconBtn.appendChild(createFloppyIconSvg());
      exportIconBtn.addEventListener('click', function () {
        openExportOrgModal(iam, activeCtx.org, user, profilesApi, loginUI, setStatus);
      });
      adminActions.appendChild(exportIconBtn);

      const isActiveOrgLocked = Boolean(lock && lock.orgId === activeCtx.org.id);
      if (!isActiveOrgLocked) {
        const deleteOrgIconBtn = el('button', 'retro-btn retro-btn-sm am-danger-btn');
        deleteOrgIconBtn.type = 'button';
        deleteOrgIconBtn.title = 'Delete Organization';
        deleteOrgIconBtn.setAttribute('aria-label', 'Delete Organization');
        deleteOrgIconBtn.setAttribute('data-iam-tour', 'delete-org');
        deleteOrgIconBtn.style.display = 'inline-flex';
        deleteOrgIconBtn.style.alignItems = 'center';
        deleteOrgIconBtn.style.justifyContent = 'center';
        deleteOrgIconBtn.style.padding = '2px 6px';
        deleteOrgIconBtn.style.lineHeight = '1';
        deleteOrgIconBtn.appendChild(createDeleteOrgIconSvg());
        deleteOrgIconBtn.addEventListener('click', function () {
          openDeleteOrgModal(iam, activeCtx.org, user, setStatus, function () {
            renderAccountIamPanel(container);
          });
        });
        adminActions.appendChild(deleteOrgIconBtn);
      }
      headerRight.appendChild(adminActions);
    }
    function buildAccountSettingsIconBtn(currentUser) {
      const accountSettingsIconBtn = el('button', 'retro-btn retro-btn-sm settings-iam-gear-btn');
      accountSettingsIconBtn.type = 'button';
      accountSettingsIconBtn.title = 'Account Settings';
      accountSettingsIconBtn.setAttribute('aria-label', 'Account Settings');
      accountSettingsIconBtn.setAttribute('data-iam-tour', 'account-settings');
      accountSettingsIconBtn.style.display = 'inline-flex';
      accountSettingsIconBtn.style.alignItems = 'center';
      accountSettingsIconBtn.style.justifyContent = 'center';
      accountSettingsIconBtn.style.padding = '2px 6px';
      accountSettingsIconBtn.style.lineHeight = '1';
      accountSettingsIconBtn.appendChild(createGearIconSvg());
      accountSettingsIconBtn.addEventListener('click', function () {
        openAccountSettingsModal(currentUser);
      });
      return accountSettingsIconBtn;
    }

    if (user && isInOrg) {
      headerRight.appendChild(buildAccountSettingsIconBtn(user));
    }
    header.appendChild(headerRight);
    container.appendChild(header);

    if (!user) {
      if (isUnlinkedDevice) {
        const actionsRow = el('div', 'settings-iam-inline-form');
        const importBtn = el('button', 'retro-btn retro-btn-sm', 'Import Org');
        importBtn.type = 'button';
        importBtn.addEventListener('click', function () {
          openImportOrgModal(iam, loginUI, setStatus);
        });
        const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Organization on Device');
        createBtn.type = 'button';
        createBtn.addEventListener('click', function () {
          if (loginUI && typeof loginUI.requireAuthModal === 'function') {
            loginUI.requireAuthModal({ appTitle: 'Create Organization on This Device' }).then(function (ok) {
              if (!ok) return;
              const signedInUser = session.getCurrentUser();
              if (!signedInUser) return;
              renderAccountIamPanel(container);
              const signedInCtx = iam.getEffectiveContext(signedInUser.username);
              if (!signedInCtx.org) {
                openCreateOrgModal(iam, signedInUser, function () {
                  renderAccountIamPanel(container);
                }, setStatus);
              }
            });
          }
        });
        actionsRow.appendChild(importBtn);
        actionsRow.appendChild(createBtn);
        container.appendChild(actionsRow);
        container.appendChild(status);
        return;
      }
      container.appendChild(el('p', 'muted-note settings-iam-note',
        lock
          ? ('This computer is locked to "' + lock.orgName + '". Sign in as a member to view or manage organization settings.')
          : 'Sign in to manage organization settings and access permissions.'
      ));
      if (loginUI && typeof loginUI.requireAuthModal === 'function') {
        const signInRow = el('div', 'settings-iam-inline-form');
        const signInBtn = el('button', 'retro-btn retro-btn-sm', 'Sign In...');
        signInBtn.type = 'button';
        signInBtn.addEventListener('click', function () {
          loginUI.requireAuthModal({ appTitle: 'Organization Settings' }).then(function (ok) {
            if (ok) renderAccountIamPanel(container);
          });
        });
        signInRow.appendChild(signInBtn);
        container.appendChild(signInRow);
      }
      container.appendChild(status);

      const resetRow = el('div', 'settings-row settings-iam-reset-row');
      resetRow.appendChild(el('span', 'muted-note', 'Wipe all accounts, orgs, lock & caches:'));
      resetRow.appendChild(makeResetBombButton(loginUI));
      container.appendChild(resetRow);
      return;
    }

    const ctx = iam.getEffectiveContext(user.username);
    const userOrgs = iam.getUserOrgs(user.username);

    // Not in an organization yet — show Import Org, Create Organization on Device, and settings icon on one line
    // inside the Signed in account window above everything, hiding the separate org window.
    if (!ctx.org) {
      const importBtn = el('button', 'retro-btn retro-btn-sm', 'Import Org');
      importBtn.type = 'button';
      importBtn.addEventListener('click', function () {
        openImportOrgModal(iam, loginUI, setStatus);
      });
      const createBtn = el('button', 'retro-btn retro-btn-sm', 'Create Organization on Device');
      createBtn.type = 'button';
      createBtn.addEventListener('click', function () {
        openCreateOrgModal(iam, user, function () {
          renderAccountIamPanel(container);
        }, setStatus);
      });
      const gearBtn = buildAccountSettingsIconBtn(user);
      if (accountOrgActions) {
        accountOrgActions.appendChild(importBtn);
        accountOrgActions.appendChild(createBtn);
        accountOrgActions.appendChild(gearBtn);
        accountOrgActions.hidden = false;
        if (orgSection) {
          orgSection.hidden = true;
        }
      } else {
        const actionsRow = el('div', 'settings-iam-inline-form settings-iam-unlinked-actions');
        actionsRow.appendChild(importBtn);
        actionsRow.appendChild(createBtn);
        actionsRow.appendChild(gearBtn);
        container.appendChild(actionsRow);
        container.appendChild(status);
      }
      return;
    } else {
      const org = ctx.org;
      const isAdmin = Boolean(ctx.permissions && ctx.permissions.manageOrg);
      const isThisOrgLocked = Boolean(lock && lock.orgId === org.id);

      // Active org bar
      const orgBar = el('div', 'settings-iam-card');
      const orgTop = el('div', 'settings-row settings-iam-org-top');
      const orgTitleWrap = el('div', 'settings-iam-org-meta settings-iam-org-summary');
      const orgLine = el('div', 'settings-iam-org-line');
      orgLine.appendChild(el('span', 'settings-iam-meta-label', 'Organization:'));
      orgLine.appendChild(el('strong', null, org.name));
      const roleLine = el('div', 'settings-iam-org-line');
      roleLine.appendChild(el('span', 'settings-iam-meta-label', 'Role:'));
      roleLine.appendChild(createRoleIconNode(org, ctx.role));
      orgTitleWrap.appendChild(orgLine);
      orgTitleWrap.appendChild(roleLine);
      orgTop.appendChild(orgTitleWrap);

      const orgRight = el('div', 'settings-iam-org-right');
      const resetInline = el('div', 'settings-iam-reset-inline');
      resetInline.appendChild(el('span', 'muted-note', 'Wipe all accounts, orgs, lock & caches:'));
      resetInline.appendChild(makeResetBombButton(loginUI));
      orgRight.appendChild(resetInline);

      if (!lock && userOrgs.length > 1) {
        const switcher = document.createElement('select');
        switcher.className = 'rc-auth-input settings-iam-select';
        switcher.setAttribute('aria-label', 'Active organization');
        userOrgs.forEach(function (entry) {
          const opt = document.createElement('option');
          opt.value = entry.org.id;
          opt.textContent = entry.org.name + ' (' + formatRole(entry.membership.role) + ')';
          switcher.appendChild(opt);
        });
        switcher.value = org.id;
        switcher.addEventListener('change', function () {
          try {
            iam.setActiveOrgForUser(user.username, switcher.value);
            renderAccountIamPanel(container);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        orgRight.appendChild(switcher);
      }
      orgTop.appendChild(orgRight);
      orgBar.appendChild(orgTop);

      container.appendChild(orgBar);

      if (!isAdmin) {
        // Non-admin read-only permissions view
        const roCard = el('div', 'settings-iam-card');
        roCard.appendChild(el('div', 'settings-iam-subtitle', 'Your Permissions'));
        roCard.appendChild(el('p', 'muted-note settings-iam-note',
          'Controlled by organization administrators and group policies.'
        ));
        if (Array.isArray(ctx.groups) && ctx.groups.length > 0) {
          roCard.appendChild(el('p', 'muted-note settings-iam-note',
            'Groups: ' + ctx.groups.map(function (g) { return g.name; }).join(', ')
          ));
        }
        const list = el('div', 'settings-iam-perms');
        iam.PERMISSION_KEYS.forEach(function (pk) {
          const allowed = Boolean(ctx.permissions[pk]);
          list.appendChild(el('span', 'settings-iam-ro-perm' + (allowed ? ' is-on' : ''),
            (allowed ? '✓ ' : '✗ ') + iam.PERMISSION_LABELS[pk]
          ));
        });
        roCard.appendChild(list);

        const leaveRow = el('div', 'settings-row settings-iam-subrow');
        const leaveBtn = el('button', 'retro-btn retro-btn-sm', 'Leave Organization');
        leaveBtn.type = 'button';
        leaveBtn.disabled = Boolean(lock);
        if (lock) leaveBtn.title = 'Cannot leave while device is locked to this organization';
        leaveBtn.addEventListener('click', function () {
          try {
            iam.removeMember(org.id, user.username, user.username);
            renderAccountIamPanel(container);
          } catch (err) {
            setStatus(err && err.message ? err.message : String(err), true);
          }
        });
        leaveRow.appendChild(el('span', 'muted-note', lock ? 'Locked on this computer.' : ''));
        leaveRow.appendChild(leaveBtn);
        roCard.appendChild(leaveRow);
        container.appendChild(roCard);
      }
    }

    container.appendChild(status);
  }

  const api = {
    renderAccountIamPanel: renderAccountIamPanel,
    createDeviceOrgLockIconSvg: createDeviceOrgLockIconSvg,
    createDeviceOrgUnlockedIconSvg: createDeviceOrgUnlockedIconSvg,
    collectAvailableAppSlugs: collectAvailableAppSlugs,
    filterAppSlugOptions: filterAppSlugOptions
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.RCIAMUI = api;
})(typeof window !== 'undefined' ? window : globalThis);
