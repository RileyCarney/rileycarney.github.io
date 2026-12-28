/* ==========================================================================
   apps/system/dialog.js
   Styled in-app modal dialogs (confirm, alert, prompt) replacing native
   browser window.confirm / window.alert / window.prompt popups.

   - In the shell (apps/index.html), renders a native retro window modal
     (.about-modal-backdrop > .retro-win-frame > .retro-win) so it matches
     every app style (classic, blueprint, minimalism, editorial, custom).
   - In iframe sub-apps, delegates to window.parent.RCDialog when same-origin.
   - Standalone or cross-origin (e.g. file:// in Chromium), injects minimal
     matching styles and renders inside the current document.
   ========================================================================== */
(function (root) {
  'use strict';

  var fallbackStyleInjected = false;
  var dialogCounter = 0;

  function getParentDialog() {
    try {
      if (
        root.parent &&
        root.parent !== root &&
        root.parent.RCDialog &&
        typeof root.parent.RCDialog.confirm === 'function' &&
        typeof root.parent.RCDialog.alert === 'function' &&
        typeof root.parent.RCDialog.prompt === 'function'
      ) {
        return root.parent.RCDialog;
      }
    } catch (_e) {
      /* cross-origin (e.g. file://) */
    }
    return null;
  }

  function hasShellStyles() {
    try {
      if (root.document && root.document.getElementById('about-panel')) return true;
    } catch (_e) { /* ignore */ }
    return false;
  }

  function ensureFallbackStyles(doc) {
    if (fallbackStyleInjected || hasShellStyles()) return;
    if (doc.getElementById('rc-dialog-fallback-style')) {
      fallbackStyleInjected = true;
      return;
    }
    fallbackStyleInjected = true;
    var style = doc.createElement('style');
    style.id = 'rc-dialog-fallback-style';
    style.textContent = [
      '.rc-dialog-backdrop{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.38);display:flex;align-items:center;justify-content:center;padding:18px;font-family:var(--font-sans,ui-sans-serif,system-ui,-apple-system,sans-serif);}',
      '.rc-dialog-frame{width:min(420px,100%);border:2px solid var(--d-border,var(--border,#111));background:var(--d-surface,var(--surface,#fff));box-shadow:4px 4px 0 rgba(0,0,0,0.28);color:var(--d-text,var(--text,#111));}',
      '.rc-dialog-win{display:flex;flex-direction:column;}',
      '.rc-dialog-titlebar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;background:var(--d-titlebar,var(--d-surface2,var(--surface-2,#efefef)));border-bottom:2px solid var(--d-border,var(--border,#111));font-size:12px;font-weight:700;color:var(--d-titlebar-text,var(--d-text,var(--text,#111)));}',
      '.rc-dialog-title{margin:0;font-size:12px;font-weight:700;line-height:1.2;}',
      '.rc-dialog-close{appearance:none;border:1px solid var(--d-border,var(--border,#111));background:var(--d-surface,var(--surface,#fff));color:var(--d-text,var(--text,#111));font:700 11px/1 ui-monospace,monospace;width:20px;height:20px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;}',
      '.rc-dialog-close:hover{background:var(--d-surface2,var(--surface-2,#e5e5e5));}',
      '.rc-dialog-body{padding:14px;display:flex;flex-direction:column;gap:12px;background:var(--d-surface,var(--surface,#fff));}',
      '.rc-dialog-message{margin:0;font-size:13px;line-height:1.45;white-space:pre-wrap;word-break:break-word;color:var(--d-text,var(--text,#111));}',
      '.rc-dialog-input{width:100%;box-sizing:border-box;padding:7px 9px;border:1.5px solid var(--d-border,var(--border,#111));background:var(--d-surface,var(--surface,#fff));color:var(--d-text,var(--text,#111));font:inherit;font-size:13px;}',
      '.rc-dialog-input:focus{outline:2px solid var(--d-accent,var(--accent,#111));outline-offset:1px;}',
      'textarea.rc-dialog-input{min-height:92px;resize:vertical;font-family:var(--font-mono,ui-monospace,SFMono-Regular,Menlo,monospace);font-size:12px;}',
      '.rc-dialog-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;}',
      '.rc-dialog-btn{appearance:none;border:1.5px solid var(--d-border,var(--border,#111));background:var(--d-surface2,var(--surface-2,#f3f3f3));color:var(--d-text,var(--text,#111));padding:6px 12px;font:600 12px/1.2 inherit;cursor:pointer;}',
      '.rc-dialog-btn:hover{filter:brightness(0.95);}',
      '.rc-dialog-btn:focus-visible{outline:2px solid var(--d-accent,var(--accent,#111));outline-offset:1px;}',
      '.rc-dialog-btn-primary{background:var(--d-text,var(--text,#111));color:var(--d-surface,var(--surface,#fff));}',
      '.rc-dialog-btn-danger{background:#b91c1c;color:#fff;border-color:#7f1d1d;}',
      '.rc-dialog-btn-danger:hover{background:#991b1b;}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(style);
  }

  function inferDanger(message, opts) {
    if (opts && typeof opts.danger === 'boolean') return opts.danger;
    var s = String(message || '').toLowerCase();
    return /^(permanently delete|delete |uninstall |reset |replace )/.test(s);
  }

  function openDialog(kind, message, opts) {
    opts = opts || {};
    var doc = root.document;
    if (!doc || !doc.body) {
      if (kind === 'confirm') return Promise.resolve(false);
      if (kind === 'prompt') return Promise.resolve(null);
      return Promise.resolve();
    }

    var shell = hasShellStyles();
    ensureFallbackStyles(doc);

    return new Promise(function (resolve) {
      var id = 'rc-dialog-' + (++dialogCounter);
      var titleId = id + '-title';
      var msgId = id + '-msg';
      var prevFocus = doc.activeElement;
      var settled = false;
      var isDanger = kind === 'confirm' && inferDanger(message, opts);

      var titleText = opts.title || (
        kind === 'confirm' ? 'Confirm' :
        kind === 'prompt' ? 'Input' :
        'Notice'
      );
      var okText = opts.okText || opts.confirmText || (
        kind === 'confirm'
          ? (/^(permanently delete|delete )/i.test(String(message || '')) ? 'Delete' : 'Confirm')
          : 'OK'
      );
      var cancelText = opts.cancelText || 'Cancel';

      var backdrop = doc.createElement('div');
      backdrop.id = id;
      backdrop.className = shell ? 'about-modal-backdrop rc-dialog-backdrop' : 'rc-dialog-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-labelledby', titleId);
      backdrop.setAttribute('aria-describedby', msgId);

      var frame = doc.createElement('div');
      frame.className = shell ? 'retro-win-frame rc-dialog-frame' : 'rc-dialog-frame';

      var win = doc.createElement('div');
      win.className = shell ? 'retro-win rc-dialog-win' : 'rc-dialog-win';

      var header = doc.createElement('header');
      header.className = shell ? 'retro-titlebar rc-dialog-titlebar' : 'rc-dialog-titlebar';

      var left = doc.createElement('div');
      left.className = shell ? 'retro-titlebar-left' : '';
      var titleEl = doc.createElement('h2');
      titleEl.id = titleId;
      titleEl.className = shell ? 'retro-titlebar-title rc-dialog-title' : 'rc-dialog-title';
      titleEl.textContent = titleText;
      left.appendChild(titleEl);

      var ctrls = doc.createElement('div');
      ctrls.className = shell ? 'retro-win-controls' : '';
      var closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = shell ? 'win-ctrl-btn rc-dialog-close' : 'rc-dialog-close';
      closeBtn.title = 'Close dialog';
      closeBtn.setAttribute('aria-label', 'Close dialog');
      closeBtn.textContent = 'X';
      ctrls.appendChild(closeBtn);

      header.appendChild(left);
      header.appendChild(ctrls);

      var body = doc.createElement('div');
      body.className = shell ? 'retro-body rc-dialog-body' : 'rc-dialog-body';

      var msgEl = doc.createElement('p');
      msgEl.id = msgId;
      msgEl.className = 'rc-dialog-message';
      msgEl.textContent = String(message == null ? '' : message);
      body.appendChild(msgEl);

      var inputEl = null;
      if (kind === 'prompt') {
        inputEl = opts.multiline ? doc.createElement('textarea') : doc.createElement('input');
        if (!opts.multiline) inputEl.type = 'text';
        inputEl.className = shell ? 'retro-input rc-dialog-input' : 'rc-dialog-input';
        inputEl.value = opts.defaultValue == null ? '' : String(opts.defaultValue);
        if (opts.placeholder) inputEl.placeholder = String(opts.placeholder);
        body.appendChild(inputEl);
      }

      var actions = doc.createElement('div');
      actions.className = 'rc-dialog-actions';

      var cancelBtn = null;
      if (kind !== 'alert') {
        cancelBtn = doc.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = shell ? 'retro-btn retro-btn-sm rc-dialog-btn' : 'rc-dialog-btn';
        cancelBtn.textContent = cancelText;
        actions.appendChild(cancelBtn);
      }

      var okBtn = doc.createElement('button');
      okBtn.type = 'button';
      var okClass = shell
        ? 'retro-btn retro-btn-sm rc-dialog-btn ' + (isDanger ? 'rc-dialog-btn-danger' : 'rc-dialog-btn-primary')
        : 'rc-dialog-btn ' + (isDanger ? 'rc-dialog-btn-danger' : 'rc-dialog-btn-primary');
      okBtn.className = okClass;
      okBtn.textContent = okText;
      actions.appendChild(okBtn);

      body.appendChild(actions);
      win.appendChild(header);
      win.appendChild(body);
      frame.appendChild(win);
      backdrop.appendChild(frame);

      function cleanup(result) {
        if (settled) return;
        settled = true;
        doc.removeEventListener('keydown', onKeyDown, true);
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        try {
          if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
        } catch (_e) { /* ignore */ }
        resolve(result);
      }

      function onConfirm() {
        if (kind === 'confirm') cleanup(true);
        else if (kind === 'prompt') cleanup(inputEl ? inputEl.value : '');
        else cleanup();
      }

      function onCancel() {
        if (kind === 'confirm') cleanup(false);
        else if (kind === 'prompt') cleanup(null);
        else cleanup();
      }

      function onKeyDown(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
          return;
        }
        if (e.key === 'Enter') {
          if (inputEl && opts.multiline && !(e.ctrlKey || e.metaKey)) return;
          if (doc.activeElement === cancelBtn || doc.activeElement === closeBtn) return;
          e.preventDefault();
          e.stopPropagation();
          onConfirm();
        }
      }

      closeBtn.addEventListener('click', onCancel);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
      okBtn.addEventListener('click', onConfirm);
      backdrop.addEventListener('mousedown', function (e) {
        if (e.target === backdrop) onCancel();
      });

      doc.body.appendChild(backdrop);
      doc.addEventListener('keydown', onKeyDown, true);

      try {
        if (inputEl) {
          inputEl.focus();
          if (typeof inputEl.select === 'function') inputEl.select();
        } else {
          okBtn.focus();
        }
      } catch (_e) { /* ignore */ }
    });
  }

  var api = {
    confirm: function (message, options) {
      var p = getParentDialog();
      if (p) return p.confirm(message, options);
      return openDialog('confirm', message, options);
    },
    alert: function (message, options) {
      var p = getParentDialog();
      if (p) return p.alert(message, options);
      return openDialog('alert', message, options);
    },
    prompt: function (message, defaultValue, options) {
      var p = getParentDialog();
      if (p) return p.prompt(message, defaultValue, options);
      var opts = Object.assign({}, options || {});
      if (defaultValue !== undefined) opts.defaultValue = defaultValue;
      return openDialog('prompt', message, opts);
    }
  };

  root.RCDialog = api;
})(typeof window !== 'undefined' ? window : globalThis);
