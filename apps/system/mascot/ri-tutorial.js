/* ==========================================================================
   apps/system/mascot/ri-tutorial.js
   Interactive "Professor Ri" in-window walking tutorial.
   Reads apps/<slug>/tutorial.json, normalizes structured pieces
   and interactive DOM target selectors/anchors, and walks Professor Ri
   (glasses, mortarboard teacher cap, gold tassel, wooden chalk pointer)
   around inside the application window pointing at and explaining each part.
   Controls embedded right beneath the mascot:
     < (previous icon button) | list (numbered breakdown) | > (next icon button) | X (close)
   Pure DOM creation (document.createElement + createElementNS + textContent, zero innerHTML).
   ========================================================================== */
(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WALK_SPEED_PX_S = 260;
  var LAUNCH_SPEED_PX_S = 460;
  var BOULDER_LAUNCH_MIN_DIST_PX = 160;
  var CONTROL_BAR_H = 32;
  var CONTROL_BAR_W = 124;
  var TARGET_SYNC_INTERVAL_MS = 200;

  var SYSTEM_TUTORIAL_PATHS = Object.freeze({
    statistics: './system/statistics/tutorial.json',
    'activity-monitor': './system/statistics/tutorial.json',
    'organization-settings': './system/auth/tutorial.json',
    log: './system/log/tutorial.json',
    marketplace: './system/marketplace/tutorial.json',
    files: './system/files/tutorial.json',
    manager: './system/app-manager/tutorial.json',
    mobile: './system/mobile/tutorial.json',
    shell: './system/shell/tutorial.json',
    'linux-shell': './system/shell/tutorial.json',
    code: './system/code/tutorial.json',
    preview: './system/preview/tutorial.json'
  });

  function resolveTutorialUrl(slug) {
    var s = String(slug || '').trim();
    if (s && Object.prototype.hasOwnProperty.call(SYSTEM_TUTORIAL_PATHS, s)) {
      return SYSTEM_TUTORIAL_PATHS[s];
    }
    return './' + encodeURIComponent(s) + '/tutorial.json';
  }

  var overlayEl = null;
  var hostWellEl = null;
  var hostFrameEl = null;
  var canvasEl = null;
  var canvasCtx = null;
  var airCanvasEl = null;
  var airCanvasCtx = null;
  var highlightEl = null;
  var highlightBadgeEl = null;
  var mascotDockEl = null;
  var mascotHitEl = null;
  var controlsEl = null;
  var prevBtn = null;
  var listBtn = null;
  var nextBtn = null;
  var closeBtn = null;
  var bubbleEl = null;
  var listPopoverEl = null;
  var cursorEl = null;
  var cursorRippleEl = null;

  var UNSAFE_CLICK_RE = /(?:^|[-_\s])(delete|remove|clear|reset|wipe|lock|unlock|logout|signout|sign-out|drop|uninstall|new-game|mute|pause|record|browse|import|upload|play|autofix|random|undo|redo|prev|next|generate|run-sql|live-create|create-passphrase)(?:$|[-_\s])/i;
  var SAFE_OPENER_ID_RE = /^(?:btn-settings|btn-gallery|btn-data|btn-export-open|btn-toggle-inspector|day-new|btn-new-order|btn-add-item|edu-btn-author|edu-btn-backup|tst-btn-backup|tst-btn-report|category-dropdown-btn|new-passage-btn|toggle-folder-form-btn|hotkeys-btn|download-menu-btn)$/i;
  var SAFE_TOGGLE_ID_RE = /^(?:btn-toggle-inspector|download-menu-btn|category-dropdown-btn|toggle-folder-form-btn|btn-data)$/i;
  var CLOSE_BTN_SELECTOR = 'button[data-close-modal], [role="dialog"] button[data-close-modal], button[id*="close" i], button[aria-label*="close" i], button[class*="close" i], [role="dialog"] button[id*="cancel" i], [role="dialog"] button[class*="cancel" i]';
  var MODAL_CONTAINER_SELECTOR = 'dialog[open], [role="dialog"], .modal, .modal-backdrop, .overlay, [id*="modal" i], [class*="modal" i], [class*="dropdown" i], [role="menu"]';

  var activeState = {
    open: false,
    slug: null,
    appTitle: null,
    plan: null,
    pieceIndex: 0,
    loading: false,
    error: null,
    listOpen: false,
    mode: 'idle', // 'walk' | 'point' | 'idle'
    animPhase: 0,
    rafId: null,
    lastTime: 0,
    overlayW: 640,
    overlayH: 420,
    scale: 2,
    curX: 24,
    curY: 24,
    destX: 24,
    destY: 24,
    facingLeft: false,
    targetRect: null,
    spinAngle: 0,
    landSquash: 0,
    enterAnim: null,
    exitAnim: null,
    holdState: null,
    launchAnim: null,
    launchTilt: 0,
    launchShadowScale: 1,
    launchGroundY: null,
    launchAirborne: false,
    cursorX: 120,
    cursorY: 120,
    cursorAnim: null,
    cursorActionToken: 0,
    lastOpenedOpener: false,
    openedSubWindows: [],
    waitingForIframeLoad: false,
    pendingStep: null,
    pendingStepAfterTab: null,
    pendingMascotAnim: null,
    pendingClose: false,
    lastTargetSyncAt: 0,
    lastFrameCheckAt: 0,
    iframeEl: null,
    iframeLoadHandler: null,
    iframeScrollWin: null,
    iframeScrollHandler: null,
    keyHandlerInstalled: false,
    resizeHandlerInstalled: false
  };

  function fallbackAnchorForIndex(pieceNum, totalCount) {
    var presets = [
      { x: 26, y: 34 },
      { x: 70, y: 34 },
      { x: 28, y: 68 },
      { x: 72, y: 68 },
      { x: 50, y: 22 }
    ];
    if (pieceNum >= 1 && pieceNum <= presets.length) {
      return presets[pieceNum - 1];
    }
    var count = Math.max(1, totalCount || 4);
    var t = ((pieceNum - 1) % count) / count;
    return {
      x: Math.round(20 + t * 60),
      y: pieceNum % 2 === 0 ? 64 : 34
    };
  }

  function clampNum(v, minV, maxV) {
    return Math.max(minV, Math.min(maxV, v));
  }

  var ARCH_ICONS = Object.freeze({
    file: [['path', { d: 'M4 2h5.5L13 5.5V14H4z' }], ['path', { d: 'M9 2v4h4' }]],
    folder: [['path', { d: 'M2 4h4.5l1.5 1.5H14V13H2z' }]],
    code: [['polyline', { points: '5.5,4.5 2,8 5.5,11.5' }], ['polyline', { points: '10.5,4.5 14,8 10.5,11.5' }], ['line', { x1: '9', y1: '3', x2: '7', y2: '13' }]],
    worker: [['circle', { cx: '8', cy: '8', r: '2.5' }], ['path', { d: 'M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4' }]],
    cpu: [['rect', { x: '4', y: '4', width: '8', height: '8', rx: '1' }], ['path', { d: 'M6 1.5v2.5M10 1.5v2.5M6 12v2.5M10 12v2.5M1.5 6H4M1.5 10H4M12 6h2.5M12 10h2.5' }]],
    lock: [['rect', { x: '3.5', y: '7', width: '9', height: '7', rx: '1.2' }], ['path', { d: 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2' }]],
    shield: [['path', { d: 'M8 1.5L13 3.5v4c0 3.3-2.1 5.8-5 7-2.9-1.2-5-3.7-5-7v-4z' }], ['polyline', { points: '5.8,8.2 7.3,9.7 10.4,6.4' }]],
    key: [['circle', { cx: '5.5', cy: '8', r: '2.8' }], ['path', { d: 'M8.3 8H14.5M12 8v2.2M14 8v1.6' }]],
    database: [['ellipse', { cx: '8', cy: '3.5', rx: '5', ry: '1.8' }], ['path', { d: 'M3 3.5v9c0 1 2.2 1.8 5 1.8s5-.8 5-1.8v-9' }], ['path', { d: 'M3 8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8' }]],
    storage: [['rect', { x: '2', y: '3', width: '12', height: '4', rx: '1' }], ['rect', { x: '2', y: '9', width: '12', height: '4', rx: '1' }], ['circle', { cx: '4.5', cy: '5', r: '0.6' }], ['circle', { cx: '4.5', cy: '11', r: '0.6' }]],
    layers: [['polygon', { points: '8,2 14,5.5 8,9 2,5.5' }], ['polyline', { points: '2,8.5 8,12 14,8.5' }], ['polyline', { points: '2,11.5 8,14.5 14,11.5' }]],
    canvas: [['rect', { x: '2', y: '2.5', width: '12', height: '11', rx: '1' }], ['path', { d: 'M3 11.5l3.2-3.5 2.4 2.4 2-2.2 2.4 3.3' }], ['circle', { cx: '5.5', cy: '5.5', r: '1' }]],
    brush: [['path', { d: 'M12.8 2.2a1.6 1.6 0 0 1 1 2.5L8.2 10.3l-2.5-2.5z' }], ['path', { d: 'M5.7 7.8C3.5 8 2.5 9.6 2.5 11.5c0 1.2-.8 2-.8 2s2.8.8 4.6-.4c1-.7 1.6-1.8 1.9-2.8' }]],
    audio: [['polygon', { points: '2.5,6 5.5,6 8.8,3 8.8,13 5.5,10 2.5,10' }], ['path', { d: 'M11 5.6a3.4 3.4 0 0 1 0 4.8M12.8 3.6a6 6 0 0 1 0 8.8' }]],
    video: [['rect', { x: '1.8', y: '3.5', width: '9.2', height: '9', rx: '1.2' }], ['polygon', { points: '11,6.5 14.5,4.5 14.5,11.5 11,9.5' }]],
    network: [['circle', { cx: '8', cy: '8', r: '6' }], ['ellipse', { cx: '8', cy: '8', rx: '2.6', ry: '6' }], ['line', { x1: '2', y1: '8', x2: '14', y2: '8' }]],
    search: [['circle', { cx: '7', cy: '7', r: '4.3' }], ['line', { x1: '10.2', y1: '10.2', x2: '14', y2: '14' }]],
    tree: [['rect', { x: '6', y: '1.8', width: '4', height: '3', rx: '0.6' }], ['rect', { x: '1.8', y: '11', width: '4', height: '3', rx: '0.6' }], ['rect', { x: '10.2', y: '11', width: '4', height: '3', rx: '0.6' }], ['path', { d: 'M8 4.8V8M3.8 11V8h8.4v3' }]],
    chart: [['path', { d: 'M2.2 13.5h11.6' }], ['rect', { x: '3.2', y: '8', width: '2.2', height: '5.5' }], ['rect', { x: '6.9', y: '5', width: '2.2', height: '8.5' }], ['rect', { x: '10.6', y: '2.8', width: '2.2', height: '10.7' }]],
    table: [['rect', { x: '2', y: '2.5', width: '12', height: '11', rx: '1' }], ['path', { d: 'M2 6h12M2 9.8h12M6.2 6v7.5' }]],
    calendar: [['rect', { x: '2', y: '3.2', width: '12', height: '10.8', rx: '1.2' }], ['path', { d: 'M2 6.5h12M5 1.8v2.8M11 1.8v2.8' }]],
    map: [['polygon', { points: '2,3.5 6,2 10,3.5 14,2 14,12.5 10,14 6,12.5 2,14' }], ['path', { d: 'M6 2v10.5M10 3.5V14' }]],
    keyboard: [['rect', { x: '1.5', y: '4', width: '13', height: '8', rx: '1.2' }], ['path', { d: 'M4 6.5h1M7 6.5h1M10 6.5h2M4 9.5h8' }]],
    gamepad: [['rect', { x: '1.8', y: '4.8', width: '12.4', height: '6.8', rx: '3' }], ['path', { d: 'M4.8 8.2h2.8M6.2 6.8v2.8' }], ['circle', { cx: '10.6', cy: '7.5', r: '0.6' }], ['circle', { cx: '12', cy: '9', r: '0.6' }]],
    export: [['path', { d: 'M8 2.2v7.6' }], ['polyline', { points: '5,6.8 8,9.8 11,6.8' }], ['path', { d: 'M2.5 11v2.2h11V11' }]],
    zip: [['rect', { x: '3', y: '2', width: '10', height: '12', rx: '1' }], ['path', { d: 'M8 2v2M7 4h2M7 6h2M7 8h2M7 10h2v2.5H7z' }]],
    ai: [['path', { d: 'M8 1.8l1.6 3.9 3.9 1.6-3.9 1.6L8 12.8l-1.6-3.9-3.9-1.6 3.9-1.6z' }], ['circle', { cx: '12.8', cy: '12.6', r: '1.1' }]],
    check: [['circle', { cx: '8', cy: '8', r: '6' }], ['polyline', { points: '5.2,8.2 7.2,10.2 10.9,6.2' }]],
    filter: [['polygon', { points: '2,3 14,3 9.5,8.2 9.5,13 6.5,11.6 6.5,8.2' }]],
    ui: [['rect', { x: '1.8', y: '2.5', width: '12.4', height: '11', rx: '1.2' }], ['path', { d: 'M1.8 5.5h12.4M5.4 5.5v8' }]],
    clock: [['circle', { cx: '8', cy: '8', r: '6' }], ['polyline', { points: '8,4.2 8,8.2 10.8,9.8' }]],
    sync: [['path', { d: 'M13.2 7A5.4 5.4 0 0 0 3.6 4.8' }], ['polyline', { points: '3.2,2.4 3.4,5 6,4.8' }], ['path', { d: 'M2.8 9a5.4 5.4 0 0 0 9.6 2.2' }], ['polyline', { points: '12.8,13.6 12.6,11 10,11.2' }]],
    puzzle: [['path', { d: 'M6 2.5h4v2a1.4 1.4 0 1 0 0 2.8V9H8.2a1.4 1.4 0 1 1-2.8 0H4V6.8H2.8A1.3 1.3 0 0 1 2.8 4H4V2.5z' }], ['path', { d: 'M4 9v4.5h9.5V9H10' }]],
    book: [['path', { d: 'M2.5 3h4.5a1.5 1.5 0 0 1 1.5 1.5v9A1.2 1.2 0 0 0 7.3 12H2.5z' }], ['path', { d: 'M13.5 3H9a1.5 1.5 0 0 0-1.5 1.5v9A1.2 1.2 0 0 1 8.7 12h4.8z' }]],
    list: [['path', { d: 'M5.5 4h8M5.5 8h8M5.5 12h8' }], ['circle', { cx: '2.8', cy: '4', r: '0.7' }], ['circle', { cx: '2.8', cy: '8', r: '0.7' }], ['circle', { cx: '2.8', cy: '12', r: '0.7' }]],
    palette: [['path', { d: 'M8 2a6 6 0 1 0 0 12c.9 0 1.3-.6 1.3-1.2 0-.4-.2-.8-.2-1.1 0-.7.5-1.2 1.2-1.2H12A2 2 0 0 0 14 8.5 6 6 0 0 0 8 2z' }], ['circle', { cx: '5.5', cy: '6.5', r: '0.7' }], ['circle', { cx: '8.5', cy: '4.8', r: '0.7' }], ['circle', { cx: '11.2', cy: '6.8', r: '0.7' }]],
    sparkles: [['path', { d: 'M6 2l1.2 3.2L10.4 6.4 7.2 7.6 6 10.8 4.8 7.6 1.6 6.4 4.8 5.2z' }], ['path', { d: 'M11.8 9l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z' }]],
    architecture: [['rect', { x: '1.8', y: '2', width: '4.4', height: '4', rx: '0.7' }], ['rect', { x: '9.8', y: '2', width: '4.4', height: '4', rx: '0.7' }], ['rect', { x: '5.8', y: '10', width: '4.4', height: '4', rx: '0.7' }], ['path', { d: 'M6.2 4h3.6M4 6v2h8V6M8 8v2' }]],
    companies: [['rect', { x: '2.5', y: '2.5', width: '6.5', height: '11.5', rx: '0.6' }], ['rect', { x: '9', y: '6.5', width: '4.5', height: '7.5', rx: '0.6' }], ['path', { d: 'M4.5 5h2.5M4.5 7.5h2.5M4.5 10h2.5M10.8 9h1M10.8 11.2h1' }]],
    'arrow-right': [['line', { x1: '2', y1: '8', x2: '13', y2: '8' }], ['polyline', { points: '9.2,4.2 13,8 9.2,11.8' }]],
    'external-link': [['path', { d: 'M9.5 2.5h4v4' }], ['line', { x1: '7.5', y1: '8.5', x2: '13.5', y2: '2.5' }], ['path', { d: 'M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7' }]],
    warning: [['path', { d: 'M8 1.8L14.5 13.5h-13z' }], ['line', { x1: '8', y1: '6', x2: '8', y2: '9.6' }], ['circle', { cx: '8', cy: '11.6', r: '0.5' }]]
  });

  var urlConfirmEl = null;
  var urlConfirmKeyHandler = null;

  function isSafeExternalUrl(rawUrl) {
    var s = String(rawUrl || '').trim();
    if (!s) return false;
    try {
      var parsed = new URL(s);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      return Boolean(parsed.hostname && parsed.hostname.length > 0);
    } catch (_e) {
      return false;
    }
  }

  var MULTI_PART_TLDS = Object.freeze({
    'co.uk': true,
    'org.uk': true,
    'ac.uk': true,
    'gov.uk': true,
    'com.au': true,
    'net.au': true,
    'org.au': true,
    'co.jp': true,
    'co.nz': true,
    'com.br': true,
    'co.kr': true,
    'com.sg': true,
    'co.in': true
  });

  function extractRootDomain(rawUrl) {
    var s = String(rawUrl || '').trim();
    if (!isSafeExternalUrl(s)) return '';
    try {
      var u = new URL(s);
      var host = u.hostname.toLowerCase().replace(/\.+$/, '');
      if (!host) return '';
      if (/^\d+(?:\.\d+){3}$/.test(host)) return host;
      var parts = host.split('.').filter(Boolean);
      if (parts.length < 2) return host;
      var lastTwo = parts.slice(-2).join('.');
      if (parts.length >= 3 && Object.prototype.hasOwnProperty.call(MULTI_PART_TLDS, lastTwo)) {
        return parts.slice(-3).join('.');
      }
      return lastTwo;
    } catch (_e) {
      return '';
    }
  }

  function doesTypedUrlMatch(typed, expectedUrl) {
    var expectedDomain = extractRootDomain(expectedUrl);
    if (!expectedDomain) return false;
    var t = String(typed || '').trim().toLowerCase().replace(/\.+$/, '');
    return Boolean(t) && t === expectedDomain;
  }

  function closeExternalUrlConfirmModal() {
    if (urlConfirmKeyHandler && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', urlConfirmKeyHandler, true);
    }
    urlConfirmKeyHandler = null;
    if (urlConfirmEl && urlConfirmEl.parentNode) {
      urlConfirmEl.parentNode.removeChild(urlConfirmEl);
    }
    urlConfirmEl = null;
  }

  function openExternalUrlConfirmModal(targetUrl, companyName, appName) {
    var safeUrl = String(targetUrl || '').trim();
    var rootDomain = extractRootDomain(safeUrl);
    if (!isSafeExternalUrl(safeUrl) || !rootDomain) return false;
    if (typeof document === 'undefined' || !document.body) return false;

    closeExternalUrlConfirmModal();

    var titleId = 'ri-tour-url-modal-title';
    var backdrop = document.createElement('div');
    backdrop.className = 'about-modal-backdrop ri-tour-url-modal-backdrop';
    backdrop.setAttribute('role', 'presentation');

    var dialog = document.createElement('div');
    dialog.className = 'retro-win-frame rc-dialog-frame ri-tour-url-modal';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', titleId);

    var winEl = document.createElement('div');
    winEl.className = 'retro-window';

    var header = document.createElement('div');
    header.className = 'retro-titlebar ri-tour-url-modal-head';
    var headLeft = document.createElement('div');
    headLeft.className = 'retro-titlebar-left ri-tour-url-modal-head-title';
    headLeft.appendChild(makeArchIconSvg('warning', 13));
    var titleEl = document.createElement('h4');
    titleEl.id = titleId;
    titleEl.className = 'retro-titlebar-title';
    titleEl.textContent = 'External Website Warning';
    headLeft.appendChild(titleEl);
    header.appendChild(headLeft);

    var ctrlWrap = document.createElement('div');
    ctrlWrap.className = 'retro-win-controls';
    var closeX = document.createElement('button');
    closeX.type = 'button';
    closeX.className = 'win-ctrl-btn ri-tour-url-modal-close';
    closeX.setAttribute('aria-label', 'Close external website confirmation');
    closeX.textContent = '\u00D7';
    closeX.addEventListener('click', closeExternalUrlConfirmModal);
    ctrlWrap.appendChild(closeX);
    header.appendChild(ctrlWrap);
    winEl.appendChild(header);

    var bodyEl = document.createElement('div');
    bodyEl.className = 'retro-body rc-dialog-body ri-tour-url-modal-body';

    var warnBox = document.createElement('div');
    warnBox.className = 'ri-tour-url-warning';
    warnBox.textContent = 'Warning: External websites are outside carn.si and may be dangerous, untrusted, or change without notice. Only continue if you trust this destination.';
    bodyEl.appendChild(warnBox);

    var destWrap = document.createElement('div');
    destWrap.className = 'ri-tour-url-dest';
    if (companyName || appName) {
      var destLabel = document.createElement('div');
      destLabel.className = 'ri-tour-url-dest-name';
      destLabel.textContent = companyName && appName
        ? (companyName + ' — ' + appName)
        : (companyName || appName);
      destWrap.appendChild(destLabel);
    }
    var targetCode = document.createElement('code');
    targetCode.className = 'ri-tour-url-target';
    targetCode.textContent = safeUrl;
    destWrap.appendChild(targetCode);
    bodyEl.appendChild(destWrap);

    var fieldWrap = document.createElement('div');
    fieldWrap.className = 'ri-tour-url-field';
    var label = document.createElement('label');
    label.className = 'ri-tour-url-label';
    label.setAttribute('for', 'ri-tour-url-confirm-input');
    label.textContent = 'Type the root domain (' + rootDomain + ') to confirm:';
    fieldWrap.appendChild(label);

    var input = document.createElement('input');
    input.id = 'ri-tour-url-confirm-input';
    input.type = 'text';
    input.className = 'retro-input rc-dialog-input ri-tour-url-input';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.placeholder = rootDomain;
    fieldWrap.appendChild(input);

    var status = document.createElement('div');
    status.className = 'ri-tour-url-status';
    status.textContent = 'Root domain not yet confirmed.';
    fieldWrap.appendChild(status);
    bodyEl.appendChild(fieldWrap);

    var actions = document.createElement('div');
    actions.className = 'rc-dialog-actions ri-tour-url-actions';

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'retro-btn ri-tour-url-cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', closeExternalUrlConfirmModal);
    actions.appendChild(cancelBtn);

    var goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'retro-btn retro-btn-primary ri-tour-url-continue';
    goBtn.textContent = 'Continue to Website';
    goBtn.disabled = true;
    actions.appendChild(goBtn);
    bodyEl.appendChild(actions);

    winEl.appendChild(bodyEl);
    dialog.appendChild(winEl);

    function syncMatch() {
      var val = input.value;
      var matched = doesTypedUrlMatch(val, safeUrl);
      goBtn.disabled = !matched;
      if (!val.trim()) {
        status.textContent = 'Root domain not yet confirmed.';
        status.className = 'ri-tour-url-status';
      } else if (matched) {
        status.textContent = 'Root domain confirmed. You may continue.';
        status.className = 'ri-tour-url-status is-matched';
      } else {
        status.textContent = 'Typed domain does not match ' + rootDomain + '.';
        status.className = 'ri-tour-url-status is-mismatch';
      }
      return matched;
    }

    function proceed() {
      if (!syncMatch()) return;
      if (root && typeof root.open === 'function') {
        root.open(safeUrl, '_blank', 'noopener,noreferrer');
      }
      closeExternalUrlConfirmModal();
    }

    input.addEventListener('input', syncMatch);
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && syncMatch()) {
        ev.preventDefault();
        ev.stopPropagation();
        proceed();
      }
    });
    goBtn.addEventListener('click', proceed);

    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) {
        closeExternalUrlConfirmModal();
      }
    });
    dialog.addEventListener('click', function (ev) {
      ev.stopPropagation();
    });

    urlConfirmKeyHandler = function (ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closeExternalUrlConfirmModal();
      }
    };
    document.addEventListener('keydown', urlConfirmKeyHandler, true);

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    urlConfirmEl = backdrop;
    if (typeof input.focus === 'function') {
      input.focus();
    }
    return true;
  }

  var ARCH_ICON_KEYS = Object.freeze(Object.keys(ARCH_ICONS));

  function makeArchIconSvg(iconName, size) {
    var key = String(iconName || '').trim().toLowerCase();
    var shapes = Object.prototype.hasOwnProperty.call(ARCH_ICONS, key)
      ? ARCH_ICONS[key]
      : ARCH_ICONS.cpu;
    var px = Math.max(10, Number(size) || 14);
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(px));
    svg.setAttribute('height', String(px));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < shapes.length; i++) {
      var def = shapes[i];
      var el = document.createElementNS(SVG_NS, def[0]);
      var attrs = def[1];
      var keys = Object.keys(attrs);
      for (var k = 0; k < keys.length; k++) {
        el.setAttribute(keys[k], attrs[keys[k]]);
      }
      svg.appendChild(el);
    }
    return svg;
  }

  function inferArchIcon(label) {
    var text = String(label || '').toLowerCase();
    if (/worker|thread/.test(text)) return 'worker';
    if (/crypto|hash|encrypt|argon|aes|ml-kem|sign|lock|cose|vault/.test(text)) return 'lock';
    if (/guard|sanit|shield|audit|verify|policy|trust|security|check/.test(text)) return 'shield';
    if (/cert|key|passkey|jwt|saml|webauthn|token|oauth|x\.509/.test(text)) return 'key';
    if (/indexeddb|sql|duckdb|sqlite|db|database|query|schema/.test(text)) return 'database';
    if (/opfs|storage|cache|localstorage|snapshot|blob|memory|buffer/.test(text)) return 'storage';
    if (/layer|composite|stack|blend/.test(text)) return 'layers';
    if (/canvas|pixel|render|bitmap|svg|frame|sprite/.test(text)) return 'canvas';
    if (/brush|draw|stroke|fill|paint|tool/.test(text)) return 'brush';
    if (/audio|sound|music|mp3|wav|track|playback/.test(text)) return 'audio';
    if (/video|mp4|mov|webm|codec|mux|demux|timeline/.test(text)) return 'video';
    if (/zip|archive|bundle|pack/.test(text)) return 'zip';
    if (/export|download|report|markdown|skill\.md/.test(text)) return 'export';
    if (/ai|llm|model|mcp|prompt|agent|builtin/.test(text)) return 'ai';
    if (/tree|ast|jumbf|folder|box|hierarchy/.test(text)) return 'tree';
    if (/chart|metric|stat|graph|kpi|bar/.test(text)) return 'chart';
    if (/table|grid|sheet|cell|row|csv/.test(text)) return 'table';
    if (/calendar|date|schedule|event|day/.test(text)) return 'calendar';
    if (/map|route|trip|gps|geo|travel/.test(text)) return 'map';
    if (/keyboard|typing|keystroke|wpm|input/.test(text)) return 'keyboard';
    if (/game|physics|ball|card|deck|score|flipper/.test(text)) return 'gamepad';
    if (/search|scan|find|parse|lint|inspect/.test(text)) return 'search';
    if (/filter|exclude|preset|sort|toggle/.test(text)) return 'filter';
    if (/network|http|har|fetch|api|request|url|sync/.test(text)) return 'network';
    if (/palette|theme|style|color|css/.test(text)) return 'palette';
    if (/file|json|manifest|doc/.test(text)) return 'file';
    return 'cpu';
  }

  function buildDiagramNodesFromAscii(asciiText) {
    var raw = String(asciiText || '');
    var re = /\[([^\]]+)\]/g;
    var nodes = [];
    var seen = Object.create(null);
    var match;
    while ((match = re.exec(raw)) !== null) {
      var label = String(match[1] || '').replace(/\s+/g, ' ').trim();
      if (!label || seen[label]) continue;
      seen[label] = true;
      nodes.push({
        icon: inferArchIcon(label),
        label: label,
        sub: ''
      });
      if (nodes.length >= 6) break;
    }
    return nodes;
  }

  function parseTutorialJson(input) {
    var data = typeof input === 'string'
      ? JSON.parse(input.replace(/^\uFEFF/, ''))
      : input;
    if (!data || typeof data !== 'object') {
      return { appSummary: '', pieces: [] };
    }

    var appSummary = String(data.appSummary || '').trim();
    var rawPieces = Array.isArray(data.pieces) ? data.pieces : [];
    var pieces = rawPieces.map(function (p, i) {
      var item = (p && typeof p === 'object') ? p : {};
      var index = (typeof item.index === 'number' && Number.isFinite(item.index) && item.index >= 1)
        ? Math.floor(item.index)
        : (i + 1);
      var companyExamples = (Array.isArray(item.companyExamples) ? item.companyExamples : [])
        .filter(function (ex) { return ex && typeof ex === 'object'; })
        .map(function (ex) {
          return {
            company: String(ex.company || '').trim(),
            app: String(ex.app || '').trim(),
            detail: String(ex.detail || '').trim(),
            url: isSafeExternalUrl(ex.url) ? String(ex.url).trim() : ''
          };
        })
        .filter(function (ex) { return ex.company || ex.app || ex.detail; });

      var rawNodes = [];
      if (item.architectureDiagram && Array.isArray(item.architectureDiagram.nodes)) {
        rawNodes = item.architectureDiagram.nodes;
      } else if (Array.isArray(item.architectureDiagram)) {
        rawNodes = item.architectureDiagram;
      }
      var archNodes = rawNodes
        .filter(function (n) { return n && typeof n === 'object'; })
        .map(function (n) {
          return {
            icon: String(n.icon || 'cpu').trim() || 'cpu',
            label: String(n.label || '').trim(),
            sub: String(n.sub || '').trim()
          };
        })
        .filter(function (n) { return n.label.length > 0; });

      var codeExample = null;
      if (typeof item.codeExample === 'string') {
        var strCode = item.codeExample.replace(/\s+$/, '');
        if (strCode) codeExample = { file: '', code: strCode };
      } else if (item.codeExample && typeof item.codeExample === 'object') {
        var exCode = String(item.codeExample.code || '').replace(/\s+$/, '');
        if (exCode) {
          codeExample = {
            file: String(item.codeExample.file || '').trim(),
            code: exCode
          };
        }
      }

      var anchor = (item.anchor &&
        typeof item.anchor.x === 'number' &&
        typeof item.anchor.y === 'number' &&
        Number.isFinite(item.anchor.x) &&
        Number.isFinite(item.anchor.y))
        ? { x: clampNum(item.anchor.x, 0, 100), y: clampNum(item.anchor.y, 0, 100) }
        : fallbackAnchorForIndex(index, rawPieces.length);

      return {
        index: index,
        name: String(item.name || '').trim(),
        summary: String(item.summary || '').trim(),
        blackboardText: String(item.blackboardText || '').trim(),
        blackboardDiagram: String(item.blackboardDiagram || '').replace(/\s+$/, ''),
        architectureDiagram: { nodes: archNodes },
        codeExample: codeExample,
        companyExamples: companyExamples,
        selector: String(item.selector || '').trim(),
        clickSelector: String(item.clickSelector || '').trim(),
        tabSelector: String(item.tabSelector || '').trim(),
        anchor: anchor,
        tourSpot: String(item.tourSpot || '').trim()
      };
    });

    return {
      appSummary: appSummary,
      pieces: pieces
    };
  }

  function rectOverlapArea(a, b) {
    var x1 = Math.max(a.x, b.x);
    var y1 = Math.max(a.y, b.y);
    var x2 = Math.min(a.x + a.w, b.x + b.w);
    var y2 = Math.min(a.y + a.h, b.y + b.h);
    if (x2 <= x1 || y2 <= y1) return 0;
    return (x2 - x1) * (y2 - y1);
  }

  function computeEntryJumpPose(startX, startY, endX, endY, progress) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    var airEnd = 0.85;
    if (p < airEnd) {
      var t = p / airEnd;
      var arc = Math.sin(t * Math.PI) * 42;
      return {
        x: sx + (ex - sx) * t,
        y: sy + (ey - sy) * (t * t) - arc,
        facingLeft: ex < sx,
        shadowScale: 0.25 + 0.75 * t,
        squash: 0,
        landed: false
      };
    }
    var lt = (p - airEnd) / (1 - airEnd);
    return {
      x: ex,
      y: ey,
      facingLeft: ex < sx,
      shadowScale: 1,
      squash: p >= 1 ? 0 : Math.sin(lt * Math.PI),
      landed: true
    };
  }

  function computeSomersaultPose(startX, startY, endX, endY, progress, numFlips) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var flips = Math.max(1, Number(numFlips) || 1);
    var hopHeight = 36;
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    var spinDir = ex >= sx ? 1 : -1;
    var hop = (p <= 0 || p >= 1) ? 0 : Math.abs(Math.sin(p * Math.PI * flips)) * hopHeight;
    return {
      x: sx + (ex - sx) * p,
      y: sy + (ey - sy) * p - hop,
      spinAngle: spinDir * p * Math.PI * 2 * flips,
      facingLeft: ex < sx
    };
  }

  function computeHoldSwingPose(phase) {
    var p = Number(phase) || 0;
    return {
      bodyAngle: Math.sin(p * 4.6) * 0.22,
      leftLegAngle: Math.sin(p * 4.6 - 0.55) * 0.44
    };
  }

  function computeFlailingArmsAngles(phase) {
    var p = Number(phase) || 0;
    return {
      leftArmAngle: -0.95 + Math.sin(p * 22) * 0.72,
      rightArmAngle: 0.95 + Math.sin(p * 22 + 2.1) * 0.72
    };
  }

  function shouldUseBoulderLaunch(dist) {
    return Number(dist) >= BOULDER_LAUNCH_MIN_DIST_PX;
  }

  function computeLaunchDuration(dist) {
    var d = Math.max(0, Number(dist) || 0);
    return clampNum(d / LAUNCH_SPEED_PX_S, 0.42, 0.86);
  }

  function computeLaunchBouncePose(startX, startY, endX, endY, progress) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    var dx = ex - sx;
    var dy = ey - sy;
    var dist = Math.hypot(dx, dy);
    var facingLeft = dx < 0;
    var dir = facingLeft ? -1 : 1;

    var bounceX = sx + dx * 0.86;
    var bounceY = sy + dy * 0.86;
    var arcHeight1 = clampNum(28 + dist * 0.16, 30, 88);
    var arcHeight2 = clampNum(14 + dist * 0.05, 14, 28);

    if (p < 0.64) {
      var t1 = p / 0.64;
      var ease1 = 1 - Math.pow(1 - t1, 1.35);
      var x1 = sx + (bounceX - sx) * ease1;
      var g1 = sy + (bounceY - sy) * ease1;
      var arc1 = Math.sin(t1 * Math.PI) * arcHeight1;
      return {
        x: x1,
        y: g1 - arc1,
        facingLeft: facingLeft,
        squash: 0,
        tiltAngle: dir * (0.28 * (1 - 2 * t1)),
        shadowScale: 0.35 + 0.65 * Math.abs(2 * t1 - 1),
        groundY: g1,
        airborne: true,
        bouncePhase: 'launch'
      };
    }
    if (p < 0.72) {
      var tS1 = (p - 0.64) / 0.08;
      return {
        x: bounceX,
        y: bounceY,
        facingLeft: facingLeft,
        squash: Math.sin(tS1 * Math.PI) * 0.95,
        tiltAngle: 0,
        shadowScale: 1,
        groundY: bounceY,
        airborne: false,
        bouncePhase: 'impact'
      };
    }
    if (p < 0.90) {
      var t2 = (p - 0.72) / 0.18;
      var x2 = bounceX + (ex - bounceX) * t2;
      var g2 = bounceY + (ey - bounceY) * t2;
      var arc2 = Math.sin(t2 * Math.PI) * arcHeight2;
      return {
        x: x2,
        y: g2 - arc2,
        facingLeft: facingLeft,
        squash: 0,
        tiltAngle: dir * (0.14 * (1 - 2 * t2)),
        shadowScale: 0.6 + 0.4 * Math.abs(2 * t2 - 1),
        groundY: g2,
        airborne: true,
        bouncePhase: 'hop'
      };
    }
    var tS2 = (p - 0.90) / 0.10;
    return {
      x: ex,
      y: ey,
      facingLeft: facingLeft,
      squash: p >= 1 ? 0 : Math.sin(tS2 * Math.PI) * 0.65,
      tiltAngle: 0,
      shadowScale: 1,
      groundY: ey,
      airborne: false,
      bouncePhase: 'settle'
    };
  }

  function computeHoldAnchorForRi(rx, ry, flipX, scale) {
    var s = Math.max(2, Math.round(Number(scale) || 2));
    return {
      x: Math.round(rx + (flipX ? 20.5 : 3.5) * s),
      y: Math.round(ry + 13.5 * s)
    };
  }

  function computeTitleBarPerchOrigin(opts) {
    var ow = activeState.overlayW;
    var s = activeState.scale;
    var spriteW = 24 * s;
    var spriteH = 32 * s;
    var fallback = {
      x: clampNum(ow - spriteW - 140, 12, Math.max(12, ow - spriteW - 12)),
      y: -Math.round(19 * s)
    };
    if (!overlayEl || typeof overlayEl.getBoundingClientRect !== 'function') {
      return fallback;
    }
    var ovRect = overlayEl.getBoundingClientRect();
    if (!ovRect) return fallback;

    var hasExplicitPerch = opts &&
      typeof opts.perchX === 'number' && isFinite(opts.perchX) &&
      typeof opts.perchY === 'number' && isFinite(opts.perchY);
    if (hasExplicitPerch) {
      return {
        x: Math.round(opts.perchX - ovRect.left),
        y: Math.round(opts.perchY - ovRect.top)
      };
    }

    if (hostFrameEl && typeof hostFrameEl.getBoundingClientRect === 'function') {
      try {
        var fRect = hostFrameEl.getBoundingClientRect();
        var perchScale = (root.RCRiRender && typeof root.RCRiRender.getScale === 'function') ? root.RCRiRender.getScale() : s;
        var perchSw = 24 * perchScale;
        var perchSh = 32 * perchScale;
        var perch;
        if (root.RCRiDirector && typeof root.RCRiDirector.computeWindowPerchTarget === 'function') {
          perch = root.RCRiDirector.computeWindowPerchTarget(fRect, perchSw, perchSh, perchScale);
        } else {
          perch = {
            x: Math.max(fRect.left + 20, fRect.right - perchSw - 140),
            y: Math.max(4, Math.round(fRect.top - 19 * perchScale))
          };
        }
        return {
          x: Math.round(perch.x - ovRect.left),
          y: Math.round(perch.y - ovRect.top)
        };
      } catch (_e) { /* keep fallback */ }
    }
    return fallback;
  }

  function computeExitEdgeTarget() {
    return computeTitleBarPerchOrigin(null);
  }

  function computePointerTarget(handX, handY, targetRect) {
    if (!targetRect) return { x: handX, y: handY };
    var w = Math.max(1, Number(targetRect.w) || 0);
    var h = Math.max(1, Number(targetRect.h) || 0);
    var insetX = Math.min(8, w / 4);
    var insetY = Math.min(8, h / 4);
    var minX = Number(targetRect.x) + insetX;
    var maxX = Number(targetRect.x) + w - insetX;
    var minY = Number(targetRect.y) + insetY;
    var maxY = Number(targetRect.y) + h - insetY;
    return {
      x: Math.round(clampNum(Number(handX) || 0, minX, maxX)),
      y: Math.round(clampNum(Number(handY) || 0, minY, maxY))
    };
  }

  function shouldDeferMascotAnim(state) {
    return Boolean(state && state.cursorAnim);
  }

  function computeCursorPose(startX, startY, endX, endY, progress) {
    var p = clampNum(Number(progress) || 0, 0, 1);
    var sx = Number(startX) || 0;
    var sy = Number(startY) || 0;
    var ex = Number(endX) || 0;
    var ey = Number(endY) || 0;
    // Cubic ease-in-out for natural mouse glide
    var t = p < 0.5
      ? 4 * p * p * p
      : 1 - Math.pow(-2 * p + 2, 3) / 2;
    var dist = Math.hypot(ex - sx, ey - sy);
    var arc = dist > 40 ? Math.sin(t * Math.PI) * Math.min(22, dist * 0.08) : 0;
    return {
      x: Math.round(sx + (ex - sx) * t),
      y: Math.round(sy + (ey - sy) * t - arc)
    };
  }

  function isSafeAutoClickElement(meta) {
    if (!meta || meta.disabled) return false;
    var tag = String(meta.tagName || '').toLowerCase();
    var role = String(meta.role || '').toLowerCase();
    var type = String(meta.type || '').toLowerCase();
    var id = String(meta.id || '');
    var cls = String(meta.className || '');
    var label = (id + ' ' + cls + ' ' + String(meta.text || '')).toLowerCase();

    if (tag === 'input' && (type === 'file' || type === 'password')) return false;
    if (UNSAFE_CLICK_RE.test(id) || UNSAFE_CLICK_RE.test(cls)) return false;

    // Tabs and subtabs switch views safely inside the app
    if (role === 'tab' || meta.ariaSelected !== null && meta.ariaSelected !== undefined && meta.ariaSelected !== '') {
      return true;
    }
    if (/^(?:tab|subtab)-/i.test(id) || /^edu-mode-/i.test(id)) {
      return tag === 'button' || role === 'tab' || tag === 'a';
    }
    if ((tag === 'button' || role === 'button') && meta.dataTab) {
      return true;
    }
    // Safe explicit panel/modal/drawer/dropdown openers
    if (SAFE_OPENER_ID_RE.test(id)) {
      return true;
    }
    if ((tag === 'button' || role === 'button') &&
        (meta.hasPopup || meta.ariaControls || (meta.ariaExpanded !== null && meta.ariaExpanded !== undefined && meta.ariaExpanded !== ''))) {
      if (!UNSAFE_CLICK_RE.test(label)) return true;
    }
    return false;
  }

  function isPureTabElement(meta) {
    if (!meta) return false;
    var id = String(meta.id || '');
    var role = String(meta.role || '').toLowerCase();
    if (meta.ariaHasPopup || meta.hasPopup) return false;
    if (SAFE_OPENER_ID_RE.test(id) || SAFE_TOGGLE_ID_RE.test(id)) return false;
    if (role === 'tab') return true;
    if (meta.ariaSelected !== null && meta.ariaSelected !== undefined && meta.ariaSelected !== '') return true;
    if (/^edu-mode-/i.test(id)) return true;
    if (meta.dataTab && (meta.ariaPressed === null || meta.ariaPressed === undefined || meta.ariaPressed === '')) return true;
    return false;
  }

  function getElementMeta(el) {
    if (!el) return null;
    var getAttr = typeof el.getAttribute === 'function'
      ? function (name) { return el.getAttribute(name); }
      : function () { return null; };
    var ariaHasPopup = getAttr('aria-haspopup') || '';
    return {
      tagName: el.tagName || '',
      role: getAttr('role') || '',
      type: getAttr('type') || '',
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className : '',
      text: typeof el.textContent === 'string' ? el.textContent.slice(0, 60) : '',
      disabled: Boolean(el.disabled || getAttr('aria-disabled') === 'true'),
      ariaSelected: getAttr('aria-selected'),
      ariaExpanded: getAttr('aria-expanded'),
      ariaPressed: getAttr('aria-pressed'),
      ariaControls: getAttr('aria-controls') || '',
      ariaHasPopup: ariaHasPopup,
      hasPopup: Boolean(ariaHasPopup),
      dataTab: getAttr('data-tab') || ''
    };
  }

  function makeCursorSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M4 2 L4 20 L8.8 15.6 L12.4 22 L15 20.6 L11.5 14.3 L18.5 14.3 Z');
    path.setAttribute('fill', '#ffffff');
    path.setAttribute('stroke', '#1b1428');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    return svg;
  }

  function computeMascotSpot(overlayW, overlayH, targetRect, mascotW, mascotH) {
    var ow = Math.max(120, Number(overlayW) || 640);
    var oh = Math.max(120, Number(overlayH) || 420);
    var mw = Math.max(24, Number(mascotW) || 72);
    var mh = Math.max(32, Number(mascotH) || 96);
    var tr = targetRect || { x: ow * 0.4, y: oh * 0.4, w: 120, h: 60 };
    var margin = 14;
    // Reserve extra horizontal padding so the 4-button .ri-tour-controls bar beneath Ri never clips at window edges.
    var edgePadX = Math.max(8, Math.ceil((CONTROL_BAR_W - mw) / 2) + 6);
    var minX = Math.min(edgePadX, Math.max(4, Math.floor((ow - mw) / 2)));
    var maxX = Math.max(minX, ow - mw - edgePadX);
    var minY = 18; // leave headroom for mortarboard cap
    var maxY = Math.max(minY, oh - mh - CONTROL_BAR_H - 8);

    var targetCx = tr.x + tr.w / 2;
    var targetCy = tr.y + tr.h / 2;

    var candidates = [
      // right side (preferred, tie-break weight 0)
      {
        name: 'right',
        priority: 0,
        x: clampNum(Math.round(tr.x + tr.w + margin), minX, maxX),
        y: clampNum(Math.round(targetCy - mh / 2), minY, maxY)
      },
      // left side
      {
        name: 'left',
        priority: 1,
        x: clampNum(Math.round(tr.x - mw - margin), minX, maxX),
        y: clampNum(Math.round(targetCy - mh / 2), minY, maxY)
      },
      // below
      {
        name: 'below',
        priority: 2,
        x: clampNum(Math.round(targetCx - mw / 2), minX, maxX),
        y: clampNum(Math.round(tr.y + tr.h + margin), minY, maxY)
      },
      // above
      {
        name: 'above',
        priority: 3,
        x: clampNum(Math.round(targetCx - mw / 2), minX, maxX),
        y: clampNum(Math.round(tr.y - mh - margin - CONTROL_BAR_H * 0.6), minY, maxY)
      }
    ];

    var best = candidates[0];
    var bestOverlap = Infinity;
    var bestPriority = Infinity;

    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      var mRect = { x: c.x, y: c.y, w: mw, h: mh + CONTROL_BAR_H * 0.5 };
      var overlap = rectOverlapArea(mRect, tr);
      if (overlap < bestOverlap - 1 || (Math.abs(overlap - bestOverlap) <= 1 && c.priority < bestPriority)) {
        bestOverlap = overlap;
        bestPriority = c.priority;
        best = c;
      }
    }

    var mascotCx = best.x + mw / 2;
    return {
      x: best.x,
      y: best.y,
      facingLeft: targetCx < mascotCx
    };
  }

  function computeTrainingWindowPosition(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var viewportW = Math.max(240, Number(o.viewportW) || 640);
    var viewportH = Math.max(240, Number(o.viewportH) || 420);
    var popW = Math.max(120, Math.round(Number(o.popW) || 320));
    var minPopW = o.minPopW != null
      ? Math.max(120, Math.min(popW, Math.round(Number(o.minPopW))))
      : Math.min(popW, 220);
    var popH = Math.max(60, Math.round(Number(o.popH) || 180));
    var navReserve = o.navReserve != null ? Math.max(0, Math.round(Number(o.navReserve))) : (CONTROL_BAR_H + 6);
    var gap = o.gap != null ? Math.max(0, Math.round(Number(o.gap))) : 12;
    var pad = o.pad != null ? Math.max(0, Math.round(Number(o.pad))) : 8;

    var mr = o.mascotRect && typeof o.mascotRect === 'object' ? o.mascotRect : {};
    var mascotRect = {
      x: Number(mr.x) || 0,
      y: Number(mr.y) || 0,
      w: Math.max(24, Number(mr.w) || 72),
      h: Math.max(32, Number(mr.h) || 96)
    };
    var tr = o.targetRect && typeof o.targetRect === 'object' &&
      Number(o.targetRect.w) > 0 && Number(o.targetRect.h) > 0
      ? {
          x: Number(o.targetRect.x) || 0,
          y: Number(o.targetRect.y) || 0,
          w: Number(o.targetRect.w),
          h: Number(o.targetRect.h)
        }
      : null;

    var totalH = popH + navReserve;
    var mascotAvoidRect = {
      x: mascotRect.x,
      y: Math.max(0, mascotRect.y - 12),
      w: mascotRect.w,
      h: mascotRect.h + 12
    };
    var mascotCx = mascotRect.x + mascotRect.w / 2;
    var mascotCy = mascotRect.y + mascotRect.h / 2;
    var targetCx = tr ? (tr.x + tr.w / 2) : null;
    var maxY = Math.max(pad, viewportH - totalH - pad);

    function buildSide(side) {
      var w;
      var x;
      if (side === 'right') {
        var rawRightX = mascotRect.x + mascotRect.w + gap;
        var availRight = viewportW - pad - rawRightX;
        if (availRight >= popW) {
          w = popW;
          x = Math.round(rawRightX);
        } else if (availRight >= minPopW) {
          w = Math.floor(availRight);
          x = Math.round(rawRightX);
        } else {
          w = Math.min(popW, Math.max(180, viewportW - pad * 2));
          x = clampNum(Math.round(rawRightX), pad, Math.max(pad, viewportW - w - pad));
        }
      } else {
        var availLeft = (mascotRect.x - gap) - pad;
        if (availLeft >= popW) {
          w = popW;
          x = Math.round(mascotRect.x - gap - popW);
        } else if (availLeft >= minPopW) {
          w = Math.floor(availLeft);
          x = Math.round(mascotRect.x - gap - w);
        } else {
          w = Math.min(popW, Math.max(180, viewportW - pad * 2));
          x = clampNum(Math.round(mascotRect.x - gap - w), pad, Math.max(pad, viewportW - w - pad));
        }
      }
      return { side: side, x: x, w: w };
    }

    var sides = [buildSide('right'), buildSide('left')];

    var rawYs = [
      Math.round(mascotCy - totalH / 2),
      Math.round(mascotRect.y),
      Math.round(mascotRect.y + mascotRect.h - totalH)
    ];
    if (tr) {
      rawYs.push(Math.round(tr.y - totalH - gap));
      rawYs.push(Math.round(tr.y + tr.h + gap));
    }
    var seenYs = Object.create(null);
    var ys = [];
    for (var yi = 0; yi < rawYs.length; yi++) {
      var cy = clampNum(rawYs[yi], pad, maxY);
      if (!seenYs[cy]) {
        seenYs[cy] = true;
        ys.push(cy);
      }
    }

    var best = null;
    for (var si = 0; si < sides.length; si++) {
      var sc = sides[si];
      var sideTie = sc.side === 'right' ? 0 : 1;
      var sameSideAsTarget = Boolean(
        tr &&
        Math.abs(targetCx - mascotCx) > 4 &&
        sc.side === (targetCx < mascotCx ? 'left' : 'right')
      );
      var widthShrink = Math.max(0, popW - sc.w);

      for (var yj = 0; yj < ys.length; yj++) {
        var y = ys[yj];
        var pr = { x: sc.x, y: y, w: sc.w, h: totalH };
        var targetOv = tr ? rectOverlapArea(pr, tr) : 0;
        var mascotOv = rectOverlapArea(pr, mascotAvoidRect);
        var vertDist = Math.abs((y + totalH / 2) - mascotCy);
        var cand = {
          x: sc.x,
          y: y,
          w: sc.w,
          side: sc.side,
          targetOverlap: targetOv,
          mascotOverlap: mascotOv,
          sameSideAsTarget: sameSideAsTarget,
          widthShrink: widthShrink,
          vertDist: vertDist,
          sideTie: sideTie
        };

        if (!best) {
          best = cand;
          continue;
        }

        var isBetter = false;
        if (cand.targetOverlap < best.targetOverlap - 1) {
          isBetter = true;
        } else if (Math.abs(cand.targetOverlap - best.targetOverlap) <= 1) {
          if (cand.mascotOverlap < best.mascotOverlap - 1) {
            isBetter = true;
          } else if (Math.abs(cand.mascotOverlap - best.mascotOverlap) <= 1) {
            if (cand.sameSideAsTarget !== best.sameSideAsTarget) {
              isBetter = !cand.sameSideAsTarget;
            } else if (cand.widthShrink !== best.widthShrink) {
              isBetter = cand.widthShrink < best.widthShrink;
            } else if (cand.vertDist !== best.vertDist) {
              isBetter = cand.vertDist < best.vertDist;
            } else if (cand.sideTie !== best.sideTie) {
              isBetter = cand.sideTie < best.sideTie;
            }
          }
        }
        if (isBetter) {
          best = cand;
        }
      }
    }

    return {
      x: best.x,
      y: best.y,
      w: best.w,
      side: best.side,
      targetOverlap: best.targetOverlap,
      mascotOverlap: best.mascotOverlap
    };
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (!word) continue;
      var test = line ? (line + ' ' + word) : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
        if (maxLines && lines.length >= maxLines) {
          lines[lines.length - 1] = lines[lines.length - 1].replace(/[.,;:\s]*$/, '') + '...';
          return lines;
        }
      } else {
        line = test;
      }
    }
    if (line && (!maxLines || lines.length < maxLines)) {
      lines.push(line);
    }
    return lines;
  }

  function drawProfessorAccessories(ctx, rx, ry, s, phase, flipX) {
    var u = s / 4; // original accessories were authored at scale s=4

    ctx.save();
    if (flipX) {
      var spriteW = 24 * s;
      ctx.translate(rx + spriteW, 0);
      ctx.scale(-1, 1);
      rx = 0;
    }

    // Teacher mortarboard cap on top of Ri's purple hexagon head
    var capY = ry - Math.round(6 * u);
    // Skullcap base
    ctx.fillStyle = '#14141c';
    ctx.fillRect(rx + Math.round(30 * u), capY + Math.round(6 * u), Math.round(36 * u), Math.round(10 * u));
    ctx.fillStyle = '#282838';
    ctx.fillRect(rx + Math.round(34 * u), capY + Math.round(6 * u), Math.round(28 * u), Math.round(4 * u));
    // Flat mortarboard diamond / top plate
    ctx.fillStyle = '#0e0e15';
    ctx.beginPath();
    ctx.moveTo(rx + Math.round(48 * u), capY - Math.round(8 * u));
    ctx.lineTo(rx + Math.round(92 * u), capY + Math.round(4 * u));
    ctx.lineTo(rx + Math.round(48 * u), capY + Math.round(14 * u));
    ctx.lineTo(rx + Math.round(4 * u), capY + Math.round(4 * u));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3c3c52';
    ctx.lineWidth = Math.max(1, Math.round(2 * u));
    ctx.stroke();
    // Center button
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + Math.round(45 * u), capY + Math.round(1 * u), Math.max(2, Math.round(6 * u)), Math.max(2, Math.round(4 * u)));
    // Hanging gold tassel (with subtle sway)
    var tasselSway = Math.round(Math.sin(phase * 2.5) * 2 * u);
    ctx.fillStyle = '#f1c40f';
    ctx.fillRect(rx + Math.round(48 * u), capY + Math.round(3 * u), Math.round(28 * u), Math.max(1, Math.round(2 * u)));
    ctx.fillRect(rx + Math.round(74 * u), capY + Math.round(5 * u), Math.max(2, Math.round(3 * u)), Math.round(18 * u));
    ctx.fillRect(rx + Math.round(72 * u) + tasselSway, capY + Math.round(23 * u), Math.max(3, Math.round(7 * u)), Math.max(4, Math.round(8 * u)));

    // Pixel-art teacher glasses over Ri's eyes
    var gy = ry + Math.round(19 * u);
    ctx.fillStyle = '#121218';
    // Bridge
    ctx.fillRect(rx + Math.round(42 * u), gy + Math.round(3 * u), Math.round(12 * u), Math.max(1, Math.round(3 * u)));
    // Left lens frame + glint
    ctx.fillRect(rx + Math.round(24 * u), gy, Math.round(20 * u), Math.round(12 * u));
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + Math.round(27 * u), gy + Math.round(2 * u), Math.round(14 * u), Math.round(8 * u));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + Math.round(29 * u), gy + Math.round(3 * u), Math.max(2, Math.round(4 * u)), Math.max(1, Math.round(2 * u)));
    // Right lens frame + glint
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + Math.round(52 * u), gy, Math.round(20 * u), Math.round(12 * u));
    ctx.fillStyle = '#a6e3ff';
    ctx.fillRect(rx + Math.round(55 * u), gy + Math.round(2 * u), Math.round(14 * u), Math.round(8 * u));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx + Math.round(57 * u), gy + Math.round(3 * u), Math.max(2, Math.round(4 * u)), Math.max(1, Math.round(2 * u)));
    // Subtle dark pupils visible behind glasses
    ctx.fillStyle = '#1b1b26';
    ctx.fillRect(rx + Math.round(34 * u), gy + Math.round(5 * u), Math.max(2, Math.round(4 * u)), Math.max(2, Math.round(4 * u)));
    ctx.fillRect(rx + Math.round(60 * u), gy + Math.round(5 * u), Math.max(2, Math.round(4 * u)), Math.max(2, Math.round(4 * u)));
    // Side arms of glasses
    ctx.fillStyle = '#121218';
    ctx.fillRect(rx + Math.round(18 * u), gy + Math.round(2 * u), Math.max(2, Math.round(6 * u)), Math.max(1, Math.round(3 * u)));
    ctx.fillRect(rx + Math.round(72 * u), gy + Math.round(2 * u), Math.max(2, Math.round(6 * u)), Math.max(1, Math.round(3 * u)));

    ctx.restore();
  }

  function drawSpriteFrame(ctx, frame, rx, ry, s, flipX, skipRects) {
    var sprites = root.RCRiSprites;
    if (sprites && sprites.PALETTE && frame) {
      var pal = sprites.PALETTE;
      var w = (sprites.WIDTH || frame[0].length) * s;
      var rects = null;
      if (Array.isArray(skipRects)) {
        rects = skipRects;
      } else if (skipRects) {
        rects = [skipRects];
      }
      ctx.save();
      if (flipX) {
        ctx.translate(rx + w, 0);
        ctx.scale(-1, 1);
        rx = 0;
      }
      for (var row = 0; row < frame.length; row++) {
        var rline = frame[row];
        for (var col = 0; col < rline.length; col++) {
          if (rects) {
            var skip = false;
            for (var ri = 0; ri < rects.length; ri++) {
              var sr = rects[ri];
              if (row >= sr.r0 && row <= sr.r1 && col >= sr.c0 && col <= sr.c1) {
                skip = true;
                break;
              }
            }
            if (skip) continue;
          }
          var ch = rline.charAt(col);
          var color = pal[ch];
          if (!color) continue;
          ctx.fillStyle = color;
          ctx.fillRect(rx + col * s, ry + row * s, s, s);
        }
      }
      ctx.restore();
    } else {
      var u = s / 4;
      ctx.fillStyle = '#2a1745';
      ctx.fillRect(rx + Math.round(24 * u), ry + Math.round(4 * u), Math.round(48 * u), Math.round(44 * u));
      ctx.fillStyle = '#6b3fa0';
      ctx.fillRect(rx + Math.round(28 * u), ry + Math.round(8 * u), Math.round(40 * u), Math.round(36 * u));
      ctx.fillStyle = '#15151c';
      ctx.fillRect(rx + Math.round(28 * u), ry + Math.round(52 * u), Math.round(40 * u), Math.round(56 * u));
      ctx.fillStyle = '#c0392b';
      ctx.fillRect(rx + Math.round(42 * u), ry + Math.round(58 * u), Math.round(12 * u), Math.round(8 * u));
    }
  }

  function drawTutorialClimbingHold(ctx, hold, scale) {
    if (!ctx || !hold) return;
    var alpha = typeof hold.alpha === 'number' ? hold.alpha : 1;
    if (alpha <= 0.01) return;
    if (root.RCRiRender && typeof root.RCRiRender.drawHold === 'function') {
      root.RCRiRender.drawHold(ctx, hold, scale);
      return;
    }
    var s = Math.max(2, Math.round(Number(scale) || 2));
    var shape = [
      '...hhhhh...',
      '..hbbbbbh..',
      '.hbbobbbbs.',
      '.bbbbbbbbs.',
      '..ssbbsss..',
      '...sssss...'
    ];
    var w = shape[0].length;
    var h = shape.length;
    var ox = Math.round(hold.x - (w * s) / 2);
    var oy = Math.round(hold.y - (h * s) / 2);
    ctx.save();
    ctx.globalAlpha = alpha;
    for (var row = 0; row < h; row++) {
      var line = shape[row];
      for (var col = 0; col < w; col++) {
        var ch = line.charAt(col);
        if (ch === '.') continue;
        if (ch === 'h') ctx.fillStyle = '#ff8a96';
        else if (ch === 's') ctx.fillStyle = '#9b2335';
        else if (ch === 'o') ctx.fillStyle = '#1f1b29';
        else ctx.fillStyle = '#e04f5f';
        ctx.fillRect(ox + col * s, oy + row * s, s, s);
      }
    }
    ctx.restore();
  }

  function drawFlailingArms(ctx, rx, ry, s, phase) {
    var angles = computeFlailingArmsAngles(phase);
    var lShoulderX = rx + 7.5 * s;
    var rShoulderX = rx + 16.5 * s;
    var shoulderY = ry + 16.5 * s;

    // Left arm pivoting outward & flailing rapidly
    ctx.save();
    ctx.translate(lShoulderX, shoulderY);
    ctx.rotate(angles.leftArmAngle);
    ctx.fillStyle = '#15151c';
    ctx.fillRect(-5 * s, -s, 5 * s, 2 * s);
    ctx.fillStyle = '#2d2d3b';
    ctx.fillRect(-4 * s, -s, 3 * s, Math.max(1, Math.round(s * 0.6)));
    // White glove
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(-7 * s, -1.5 * s, 2.5 * s, 3 * s);
    ctx.restore();

    // Right arm pivoting outward & flailing rapidly out of phase
    ctx.save();
    ctx.translate(rShoulderX, shoulderY);
    ctx.rotate(angles.rightArmAngle);
    ctx.fillStyle = '#15151c';
    ctx.fillRect(0, -s, 5 * s, 2 * s);
    ctx.fillStyle = '#2d2d3b';
    ctx.fillRect(s, -s, 3 * s, Math.max(1, Math.round(s * 0.6)));
    // White glove
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(4.5 * s, -1.5 * s, 2.5 * s, 3 * s);
    ctx.restore();
  }

  function drawSwingingLeftLeg(ctx, rx, ry, s, flipX, leftLegAngle) {
    var hipX = flipX ? (rx + 14.5 * s) : (rx + 9.5 * s);
    var hipY = ry + 23 * s;
    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(flipX ? -leftLegAngle : leftLegAngle);
    // Tuxedo trouser leg
    ctx.fillStyle = '#15151c';
    ctx.fillRect(-s, 0, 2 * s, 6 * s);
    // Subtle sheen on trouser edge
    ctx.fillStyle = '#2d2d3b';
    ctx.fillRect(flipX ? 0 : -s, 0, Math.max(1, Math.round(s * 0.5)), 5 * s);
    // Dress shoe at bottom
    ctx.fillStyle = '#15151c';
    if (flipX) {
      ctx.fillRect(-s, 6 * s, 4 * s, 2 * s);
      ctx.fillRect(0, 6 * s, 3 * s, s);
    } else {
      ctx.fillRect(-3 * s, 6 * s, 4 * s, 2 * s);
      ctx.fillRect(-2 * s, 6 * s, 3 * s, s);
    }
    ctx.restore();
  }

  function drawWalkingProfessorRi(ctx, opts) {
    if (!ctx) return;
    var o = opts || {};
    var s = Math.max(2, Math.round(Number(o.scale) || 2));
    var rx = Math.round(Number(o.x) || 0);
    var baseRy = Math.round(Number(o.y) || 0);
    var phase = Number(o.phase) || 0;
    var mode = o.mode || 'idle';
    var flipX = Boolean(o.flipX);
    var spinAngle = Number(o.spinAngle) || 0;
    var tiltAngle = Number(o.tiltAngle) || 0;
    var airborne = Boolean(o.airborne);
    var squash = clampNum(Number(o.squash) || 0, 0, 1);
    var shadowScale = typeof o.shadowScale === 'number' ? clampNum(o.shadowScale, 0.15, 1) : 1;
    var pointerTarget = o.pointerTarget || null;

    var bob = mode === 'walk'
      ? Math.round(Math.abs(Math.sin(phase * 10.0)) * -s)
      : ((mode === 'somersault' || mode === 'enterJump' || mode === 'holdSwing' || mode === 'launchBounce')
          ? 0
          : Math.round(Math.sin(phase * 2.2) * 1.2));
    var ry = baseRy + bob;

    // Rock climbing hold rendered behind Ri while hanging/swinging or right after launching
    if (o.hold && o.hold.alpha > 0.01) {
      drawTutorialClimbingHold(ctx, o.hold, s);
    }

    // Soft ground shadow under Ri (skip when vaulting mid-somersault)
    var spriteW = 24 * s;
    var spriteH = 32 * s;
    if (mode !== 'somersault') {
      var shadowBaseY = (typeof o.groundY === 'number'
        ? Math.round(o.groundY)
        : (mode === 'enterJump' && typeof o.landY === 'number' ? Math.round(o.landY) : baseRy));
      var shadowY = shadowBaseY + spriteH - 2;
      var effShadow = mode === 'holdSwing' ? 0.6 : shadowScale;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 6, 20, ' + (0.16 + 0.17 * effShadow).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(rx + spriteW / 2, shadowY, spriteW * 0.34 * effShadow, Math.max(2, s * 1.4 * effShadow), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pick sprite frame
    var sprites = root.RCRiSprites;
    var frame = null;
    if (sprites && sprites.ANIMATIONS) {
      if (mode === 'holdSwing') {
        if (sprites.ANIMATIONS.hang && sprites.ANIMATIONS.hang.length > 0) {
          frame = sprites.ANIMATIONS.hang[0];
        } else if (sprites.ANIMATIONS.idle && sprites.ANIMATIONS.idle.length > 0) {
          frame = sprites.ANIMATIONS.idle[0];
        }
      } else if (mode === 'somersault' ||
                 (mode === 'enterJump' && squash === 0) ||
                 (mode === 'launchBounce' && airborne)) {
        if (sprites.ANIMATIONS.windowJump && sprites.ANIMATIONS.windowJump.length > 0) {
          frame = sprites.ANIMATIONS.windowJump[0];
        } else if (sprites.ANIMATIONS.walk && sprites.ANIMATIONS.walk.length > 0) {
          frame = sprites.ANIMATIONS.walk[0];
        } else if (sprites.ANIMATIONS.idle && sprites.ANIMATIONS.idle.length > 0) {
          frame = sprites.ANIMATIONS.idle[0];
        }
      } else if (mode === 'walk' && sprites.ANIMATIONS.walk && sprites.ANIMATIONS.walk.length > 0) {
        var wi = Math.floor(phase * 7) % sprites.ANIMATIONS.walk.length;
        frame = sprites.ANIMATIONS.walk[wi];
      } else if (mode === 'point' && sprites.ANIMATIONS.point && sprites.ANIMATIONS.point.length > 0) {
        frame = sprites.ANIMATIONS.point[0];
      } else if (sprites.ANIMATIONS.idle && sprites.ANIMATIONS.idle.length > 0) {
        frame = sprites.ANIMATIONS.idle[0];
      }
    }

    if (mode === 'holdSwing') {
      var swingPose = computeHoldSwingPose(phase);
      var holdAnchor = o.hold
        ? { x: o.hold.x, y: o.hold.y }
        : computeHoldAnchorForRi(rx, ry, flipX, s);
      var bodyRelX = rx - holdAnchor.x;
      var bodyRelY = ry - holdAnchor.y;
      ctx.save();
      ctx.translate(holdAnchor.x, holdAnchor.y);
      ctx.rotate(swingPose.bodyAngle);
      drawSpriteFrame(ctx, frame, bodyRelX, bodyRelY, s, flipX, { r0: 23, r1: 30, c0: 7, c1: 11 });
      drawSwingingLeftLeg(ctx, bodyRelX, bodyRelY, s, flipX, swingPose.leftLegAngle);
      drawProfessorAccessories(ctx, bodyRelX, bodyRelY, s, phase, flipX);
      ctx.restore();
    } else if (mode === 'somersault' && Math.abs(spinAngle) > 0.001) {
      var cx = rx + spriteW / 2;
      var cy = ry + spriteH / 2;
      // Subtle chalk speed-trail arcs around the spinning mascot
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 223, 140, 0.5)';
      ctx.lineWidth = Math.max(1.5, s * 0.7);
      ctx.beginPath();
      ctx.arc(cx, cy, spriteW * 0.62, spinAngle - 1.3, spinAngle - 0.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(166, 227, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, spriteW * 0.74, spinAngle + Math.PI - 1.1, spinAngle + Math.PI - 0.1);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(spinAngle);
      ctx.scale(0.94, 0.94);
      drawSpriteFrame(ctx, frame, -spriteW / 2, -spriteH / 2, s, flipX);
      drawProfessorAccessories(ctx, -spriteW / 2, -spriteH / 2, s, phase, flipX);
      ctx.restore();
    } else if (mode === 'launchBounce' && airborne) {
      var lcx = rx + spriteW / 2;
      var lcy = ry + spriteH / 2;
      // Chalk motion streaks trailing behind the fast launch
      var trailDir = flipX ? 1 : -1;
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 223, 140, 0.52)';
      ctx.lineWidth = Math.max(1.5, s * 0.65);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lcx + trailDir * spriteW * 0.42, lcy - spriteH * 0.18);
      ctx.lineTo(lcx + trailDir * spriteW * 0.82, lcy - spriteH * 0.06);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(166, 227, 255, 0.45)';
      ctx.beginPath();
      ctx.moveTo(lcx + trailDir * spriteW * 0.36, lcy + spriteH * 0.12);
      ctx.lineTo(lcx + trailDir * spriteW * 0.74, lcy + spriteH * 0.22);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(lcx, lcy);
      if (Math.abs(tiltAngle) > 0.001) {
        ctx.rotate(tiltAngle);
      }
      drawSpriteFrame(ctx, frame, -spriteW / 2, -spriteH / 2, s, flipX, [
        { r0: 13, r1: 17, c0: 0, c1: 6 },
        { r0: 13, r1: 17, c0: 17, c1: 23 }
      ]);
      drawFlailingArms(ctx, -spriteW / 2, -spriteH / 2, s, phase);
      drawProfessorAccessories(ctx, -spriteW / 2, -spriteH / 2, s, phase, flipX);
      ctx.restore();
    } else if (squash > 0.01) {
      var footX = rx + spriteW / 2;
      var footY = ry + spriteH;
      var sqAmt = mode === 'launchBounce' ? 0.16 : 0.12;
      ctx.save();
      ctx.translate(footX, footY);
      ctx.scale(1 + squash * sqAmt, 1 - squash * sqAmt);
      drawSpriteFrame(ctx, frame, -spriteW / 2, -spriteH, s, flipX);
      drawProfessorAccessories(ctx, -spriteW / 2, -spriteH, s, phase, flipX);
      ctx.restore();
    } else {
      drawSpriteFrame(ctx, frame, rx, ry, s, flipX);
      drawProfessorAccessories(ctx, rx, ry, s, phase, flipX);
    }

    // Chalk pointer stick + pulsing highlight ray when pointing at a target
    var targetRect = o.targetRect || null;
    if (mode === 'point' && (targetRect || (pointerTarget && typeof pointerTarget.x === 'number' && typeof pointerTarget.y === 'number'))) {
      // Anchor at BODY_POINT's outstretched white-gloved hand (sprites.js rows 16..17, cols 21..23).
      var handX = flipX ? (rx + Math.round(2 * s)) : (rx + Math.round(22 * s));
      var handY = ry + Math.round(16.5 * s);
      var aim = targetRect ? computePointerTarget(handX, handY, targetRect) : pointerTarget;
      var tx = aim.x;
      var ty = aim.y;
      var dx = tx - handX;
      var dy = ty - handY;
      var dist = Math.hypot(dx, dy) || 1;
      var ux = dx / dist;
      var uy = dy / dist;

      // Wooden chalk pointer (short stick extending from hand toward target)
      var stickLen = Math.min(Math.max(18, dist * 0.65), 42 * (s / 3));
      var tipLift = Math.sin(phase * 3.0) * 3;
      var stickEndX = handX + ux * stickLen;
      var stickEndY = handY + uy * stickLen + tipLift;

      // Pulsing dashed highlight ray from pointer tip to target center
      var pulse = 0.5 + 0.4 * Math.sin(phase * 3.2);
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 223, 140, ' + pulse.toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(stickEndX, stickEndY);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();

      // Solid wooden pointer rod + white chalk tip
      ctx.save();
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = Math.max(2, Math.round(s * 1.1));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(stickEndX, stickEndY);
      ctx.stroke();

      ctx.strokeStyle = '#f4f4f8';
      ctx.lineWidth = Math.max(2, Math.round(s * 0.9));
      ctx.beginPath();
      ctx.moveTo(stickEndX - ux * 5, stickEndY - uy * 5);
      ctx.lineTo(stickEndX, stickEndY);
      ctx.stroke();

      // Small pulsing target dot
      ctx.fillStyle = '#f9e79f';
      ctx.beginPath();
      ctx.arc(tx, ty, 3.5 + Math.sin(phase * 4.0) * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawProfessorScene(ctx, opts) {
    if (!ctx) return;
    var o = opts || {};
    var w = o.width || 560;
    var h = o.height || 220;
    var phase = Number(o.phase) || 0;
    var heading = String(o.heading || 'Professor Ri');
    var lines = Array.isArray(o.lines) ? o.lines : [];
    var diagramLines = Array.isArray(o.diagramLines) ? o.diagramLines : [];
    var sublabel = String(o.sublabel || '');

    // Classroom wall background
    ctx.fillStyle = '#181426';
    ctx.fillRect(0, 0, w, h);

    // Subtle pixel floor trim
    ctx.fillStyle = '#2a223f';
    ctx.fillRect(0, h - 22, w, 22);
    ctx.fillStyle = '#3b3058';
    ctx.fillRect(0, h - 22, w, 2);

    // --- Slate Blackboard (right side) ---
    var bx = 148;
    var by = 14;
    var bw = w - bx - 14;
    var bh = h - 38;

    ctx.fillStyle = '#5a351c';
    ctx.fillRect(bx - 6, by - 6, bw + 12, bh + 12);
    ctx.fillStyle = '#8b5732';
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
    ctx.fillStyle = '#3f2411';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);

    ctx.fillStyle = '#1b3b2b';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(bx + 10, by + 18, bw - 28, bh - 42);
    ctx.fillRect(bx + 30, by + 40, bw - 80, 14);

    ctx.fillStyle = '#6f4324';
    ctx.fillRect(bx - 8, by + bh + 4, bw + 16, 8);
    ctx.fillStyle = '#4c2c16';
    ctx.fillRect(bx - 8, by + bh + 10, bw + 16, 2);
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(bx + 18, by + bh + 1, 22, 4);
    ctx.fillStyle = '#f6df8c';
    ctx.fillRect(bx + 46, by + bh + 1, 14, 4);
    ctx.fillStyle = '#2d2d34';
    ctx.fillRect(bx + bw - 54, by + bh - 4, 28, 6);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(bx + bw - 54, by + bh + 2, 28, 3);

    var pulse = 0.55 + 0.35 * Math.sin(phase * 3.0);
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 223, 140, ' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    var rayOriginX = 114;
    var rayOriginY = 92;
    ctx.beginPath();
    ctx.moveTo(rayOriginX, rayOriginY - 12);
    ctx.lineTo(bx + 8, by + 26);
    ctx.moveTo(rayOriginX + 4, rayOriginY);
    ctx.lineTo(bx + 8, by + 62);
    ctx.moveTo(rayOriginX, rayOriginY + 12);
    ctx.lineTo(bx + 8, by + 98);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 6, by + 6, bw - 12, bh - 12);
    ctx.clip();

    if (sublabel) {
      ctx.fillStyle = '#9fe2bf';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(sublabel.toUpperCase(), bx + 14, by + 20);
    }

    ctx.fillStyle = '#f9e79f';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    var headingLines = wrapCanvasText(ctx, heading, bw - 28, 2);
    var cursorY = by + (sublabel ? 38 : 26);
    for (var hi = 0; hi < headingLines.length; hi++) {
      ctx.fillText(headingLines[hi], bx + 14, cursorY);
      cursorY += 16;
    }

    ctx.fillStyle = 'rgba(244, 244, 248, 0.45)';
    ctx.fillRect(bx + 14, cursorY - 10, Math.min(bw - 28, 220), 2);
    cursorY += 4;

    ctx.fillStyle = '#eef5f0';
    ctx.font = '11px "JetBrains Mono", monospace';
    for (var li = 0; li < lines.length && cursorY < by + bh - 18; li++) {
      var wrapped = wrapCanvasText(ctx, lines[li], bw - 30, 3);
      for (var wi = 0; wi < wrapped.length && cursorY < by + bh - 14; wi++) {
        ctx.fillText(wrapped[wi], bx + 14, cursorY);
        cursorY += 14;
      }
      cursorY += 2;
    }

    if (diagramLines.length > 0 && cursorY < by + bh - 18) {
      ctx.fillStyle = '#b9f6ca';
      ctx.font = '10px "JetBrains Mono", monospace';
      var diagStart = Math.max(cursorY + 2, by + bh - 14 - Math.min(4, diagramLines.length) * 12);
      for (var di = 0; di < diagramLines.length && di < 4; di++) {
        ctx.fillText(diagramLines[di].slice(0, 56), bx + 14, diagStart + di * 12);
      }
    }
    ctx.restore();

    var s = 4;
    var rx = 24;
    var ry = 60 + Math.round(Math.sin(phase * 2.2) * 1.5);
    var sprites = root.RCRiSprites;
    var idleFrame = (sprites && sprites.ANIMATIONS && sprites.ANIMATIONS.idle) ? sprites.ANIMATIONS.idle[0] : null;
    drawSpriteFrame(ctx, idleFrame, rx, ry, s, false);
    drawProfessorAccessories(ctx, rx, ry, s, phase, false);

    var tipLift = Math.round(Math.sin(phase * 3.0) * 6);
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(rx + 74, ry + 78);
    ctx.lineTo(bx + 10, by + 62 + tipLift);
    ctx.stroke();
    ctx.strokeStyle = '#f4f4f8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx + 5, by + 60 + tipLift);
    ctx.lineTo(bx + 12, by + 63 + tipLift);
    ctx.stroke();

    ctx.fillStyle = '#6b3fa0';
    ctx.fillRect(20, h - 19, 108, 15);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillText('PROFESSOR RI', 36, h - 8);
  }

  function prefersReducedMotion() {
    try {
      return Boolean(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function makeIconSvg(kind) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    if (kind === 'prev') {
      var p1 = document.createElementNS(SVG_NS, 'polyline');
      p1.setAttribute('points', '10 3 5 8 10 13');
      svg.appendChild(p1);
    } else if (kind === 'next') {
      var p2 = document.createElementNS(SVG_NS, 'polyline');
      p2.setAttribute('points', '6 3 11 8 6 13');
      svg.appendChild(p2);
    } else if (kind === 'list') {
      var lines = [
        { x1: 6, y1: 4, x2: 14, y2: 4 },
        { x1: 6, y1: 8, x2: 14, y2: 8 },
        { x1: 6, y1: 12, x2: 14, y2: 12 }
      ];
      lines.forEach(function (ln) {
        var el = document.createElementNS(SVG_NS, 'line');
        el.setAttribute('x1', String(ln.x1));
        el.setAttribute('y1', String(ln.y1));
        el.setAttribute('x2', String(ln.x2));
        el.setAttribute('y2', String(ln.y2));
        svg.appendChild(el);
      });
      [4, 8, 12].forEach(function (cy) {
        var dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', '2.5');
        dot.setAttribute('cy', String(cy));
        dot.setAttribute('r', '1');
        dot.setAttribute('fill', 'currentColor');
        dot.setAttribute('stroke', 'none');
        svg.appendChild(dot);
      });
    } else if (kind === 'close') {
      var x1 = document.createElementNS(SVG_NS, 'line');
      x1.setAttribute('x1', '4');
      x1.setAttribute('y1', '4');
      x1.setAttribute('x2', '12');
      x1.setAttribute('y2', '12');
      var x2 = document.createElementNS(SVG_NS, 'line');
      x2.setAttribute('x1', '12');
      x2.setAttribute('y1', '4');
      x2.setAttribute('x2', '4');
      x2.setAttribute('y2', '12');
      svg.appendChild(x1);
      svg.appendChild(x2);
    }
    return svg;
  }

  function findHostFrame(slug, opts) {
    if (opts && opts.frame && opts.frame.nodeType === 1) {
      var f = opts.frame;
      if (f.isConnected && !(f.classList && (f.classList.contains('is-closed') || f.classList.contains('is-minimized')))) {
        return f;
      }
    }
    if (typeof document === 'undefined' || !document.querySelector) return null;
    try {
      var appWin = document.querySelector('.app-win-frame[data-app-slug="' + slug + '"]:not(.is-closed):not(.is-minimized)');
      if (appWin) return appWin;
      var modalWin = document.querySelector('.settings-modal-frame[data-app-slug="' + slug + '"]');
      if (modalWin) {
        var modalBackdrop = typeof modalWin.closest === 'function' ? modalWin.closest('.about-modal-backdrop') : null;
        if (!modalBackdrop || !modalBackdrop.hidden) return modalWin;
      }
      return null;
    } catch (_e) {
      return null;
    }
  }

  function ensureAppWindowOpen(slug, opts) {
    var s = String(slug || '');
    var frame = findHostFrame(s, opts);
    if (frame) return frame;
    var bridge = root.RCRiBridge;
    if (bridge) {
      try {
        if (typeof bridge.focusApp === 'function') {
          bridge.focusApp(s);
        } else if (typeof bridge.openApp === 'function') {
          bridge.openApp(s);
        }
      } catch (_e) { /* bridge may not be ready or slug not registered */ }
    }
    return findHostFrame(s, opts);
  }

  function attachToHostFrame(frame) {
    if (hostFrameEl && hostFrameEl !== frame && hostFrameEl.classList) {
      hostFrameEl.classList.remove('has-ri-tutorial');
    }
    var well = null;
    if (frame && frame.querySelector) {
      well = frame.querySelector('.app-win-frame-well') || frame.querySelector('.retro-body');
    }
    hostFrameEl = frame || null;
    if (hostFrameEl && hostFrameEl.classList && hostFrameEl.classList.contains('settings-modal-frame')) {
      hostFrameEl.classList.add('has-ri-tutorial');
    }
    hostWellEl = well || document.body;
    if (well && well.style && root && typeof root.getComputedStyle === 'function') {
      try {
        var wcs = root.getComputedStyle(well);
        if (wcs && wcs.position === 'static') {
          well.style.position = 'relative';
        }
      } catch (_e) { /* ignore */ }
    }
    if (overlayEl && overlayEl.parentNode !== hostWellEl) {
      hostWellEl.appendChild(overlayEl);
    }
    if (overlayEl) {
      overlayEl.classList.toggle('is-viewport-fallback', !well);
    }
  }

  function getTargetQueryContext() {
    if (!hostFrameEl) return null;
    var iframe = hostFrameEl.querySelector ? hostFrameEl.querySelector('iframe.app-win-iframe') : null;
    if (iframe) {
      try {
        var iDoc = iframe.contentDocument;
        if (!iDoc || typeof iDoc.querySelector !== 'function') return null;
        return {
          isInline: false,
          root: iDoc,
          doc: iDoc,
          win: iframe.contentWindow || root,
          iframe: iframe
        };
      } catch (_e) {
        return null;
      }
    }
    var inlineRoot = hostWellEl || hostFrameEl;
    if (!inlineRoot || typeof inlineRoot.querySelector !== 'function') return null;
    return {
      isInline: true,
      root: inlineRoot,
      doc: (typeof document !== 'undefined' ? document : null),
      win: root,
      iframe: null
    };
  }

  function measureOverlay() {
    if (!overlayEl || !canvasEl) return;
    var r = overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : null;
    var w = Math.max(240, Math.round((r && r.width) || root.innerWidth || 640));
    var h = Math.max(200, Math.round((r && r.height) || root.innerHeight || 420));
    activeState.overlayW = w;
    activeState.overlayH = h;
    activeState.scale = (w < 500 || h < 340) ? 2 : 3;
    if (canvasEl.width !== w || canvasEl.height !== h) {
      canvasEl.width = w;
      canvasEl.height = h;
    }
  }

  function isElementVisibleInDoc(el, doc) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    var rect = el.getBoundingClientRect();
    if (!rect || rect.width <= 4 || rect.height <= 4) return false;
    try {
      var win = doc && doc.defaultView ? doc.defaultView : null;
      var cs = (win && typeof win.getComputedStyle === 'function') ? win.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)) {
        return false;
      }
      if ('offsetParent' in el && el.offsetParent === null && (!cs || cs.position !== 'fixed')) {
        return false;
      }
    } catch (_e) { /* ignore */ }
    return true;
  }

  function findElementRectInOverlay(el, shouldScroll) {
    var ctx = getTargetQueryContext();
    if (!ctx || !el) return null;
    try {
      var doc = ctx.doc;
      if (!doc || !isElementVisibleInDoc(el, doc)) return null;
      var ow = activeState.overlayW;
      var oh = activeState.overlayH;
      var er = el.getBoundingClientRect();
      if (ctx.isInline) {
        var ovRectIn = overlayEl && overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : null;
        if (!ovRectIn) return null;
        var containerRect = hostWellEl && hostWellEl.getBoundingClientRect ? hostWellEl.getBoundingClientRect() : ovRectIn;
        if (shouldScroll && typeof el.scrollIntoView === 'function' &&
            (er.bottom < containerRect.top + 8 || er.top > containerRect.bottom - 8 ||
             er.right < containerRect.left + 8 || er.left > containerRect.right - 8)) {
          try {
            el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
            er = el.getBoundingClientRect();
          } catch (_seIn) { /* ignore */ }
        }
        var ilx = er.left - ovRectIn.left;
        var ily = er.top - ovRectIn.top;
        var irx = Math.min(ow - 4, ilx + er.width);
        var iby = Math.min(oh - 4, ily + er.height);
        ilx = Math.max(4, ilx);
        ily = Math.max(4, ily);
        if (irx - ilx > 8 && iby - ily > 8) {
          return { x: Math.round(ilx), y: Math.round(ily), w: Math.round(irx - ilx), h: Math.round(iby - ily), resolved: true };
        }
        return null;
      }
      var iframe = ctx.iframe;
      if (!iframe || typeof iframe.getBoundingClientRect !== 'function') return null;
      var iframeRect = iframe.getBoundingClientRect();
      var ovRect = overlayEl && overlayEl.getBoundingClientRect ? overlayEl.getBoundingClientRect() : iframeRect;
      if (shouldScroll && typeof el.scrollIntoView === 'function' &&
          (er.bottom < 8 || er.top > iframeRect.height - 8 || er.right < 8 || er.left > iframeRect.width - 8)) {
        try {
          el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
          er = el.getBoundingClientRect();
        } catch (_se) { /* ignore */ }
      }
      var lx = (iframeRect.left - ovRect.left) + er.left;
      var ly = (iframeRect.top - ovRect.top) + er.top;
      var rx = Math.min(ow - 4, lx + er.width);
      var by = Math.min(oh - 4, ly + er.height);
      lx = Math.max(4, lx);
      ly = Math.max(4, ly);
      if (rx - lx > 8 && by - ly > 8) {
        return { x: Math.round(lx), y: Math.round(ly), w: Math.round(rx - lx), h: Math.round(by - ly), resolved: true };
      }
    } catch (_e) { /* cross-origin / opaque */ }
    return null;
  }

  function findActionableElement(piece) {
    if (!piece) return null;
    var ctx = getTargetQueryContext();
    if (!ctx || !ctx.root || typeof ctx.root.querySelector !== 'function') return null;
    var qRoot = ctx.root;
    var doc = ctx.doc;

    // 1. Explicit clickSelector takes top priority
    if (piece.clickSelector) {
      var explicitParts = piece.clickSelector.split(',');
      for (var ei = 0; ei < explicitParts.length; ei++) {
        var esel = explicitParts[ei].trim();
        if (!esel) continue;
        try {
          var eel = qRoot.querySelector(esel);
          if (eel && isElementVisibleInDoc(eel, doc)) {
            return { el: eel, safeClick: true, rect: findElementRectInOverlay(eel, true) };
          }
        } catch (_e) { /* ignore invalid selector */ }
      }
    }

    // 2. Otherwise inspect piece.selector: prefer safe clickable tabs/openers
    if (!piece.selector) return null;
    var parts = piece.selector.split(',');
    var firstVisible = null;
    for (var i = 0; i < parts.length; i++) {
      var sel = parts[i].trim();
      if (!sel) continue;
      var el = null;
      try {
        el = qRoot.querySelector(sel);
      } catch (_e) {
        continue;
      }
      if (!el || !isElementVisibleInDoc(el, doc)) continue;
      if (!firstVisible) firstVisible = el;
      var meta = getElementMeta(el);
      if (isSafeAutoClickElement(meta)) {
        return { el: el, safeClick: true, rect: findElementRectInOverlay(el, true) };
      }
    }
    if (firstVisible) {
      return { el: firstVisible, safeClick: false, rect: findElementRectInOverlay(firstVisible, true) };
    }
    return null;
  }

  function snapshotVisibleElements(doc, selector) {
    var set = typeof Set === 'function' ? new Set() : null;
    if (!doc || typeof doc.querySelectorAll !== 'function' || !set) return set;
    try {
      var list = doc.querySelectorAll(selector);
      for (var i = 0; i < list.length; i++) {
        if (isElementVisibleInDoc(list[i], doc)) {
          set.add(list[i]);
        }
      }
    } catch (_e) { /* ignore */ }
    return set;
  }

  function findCloseButtonInDoc(doc, beforeVisibleCloseBtns, openerEl) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return null;
    var bestBtn = null;
    var bestScore = -1;
    try {
      var btns = doc.querySelectorAll(CLOSE_BTN_SELECTOR);
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        if (!isElementVisibleInDoc(b, doc)) continue;
        if (beforeVisibleCloseBtns && typeof beforeVisibleCloseBtns.has === 'function' && beforeVisibleCloseBtns.has(b)) {
          continue;
        }
        var id = String(b.id || '');
        var aria = (typeof b.getAttribute === 'function' ? String(b.getAttribute('aria-label') || '') : '');
        var cls = String(b.className || '');
        var hasDataClose = typeof b.getAttribute === 'function' && b.getAttribute('data-close-modal') !== null;
        var isClose = hasDataClose || /close/i.test(id) || /close/i.test(aria) || /close/i.test(cls);
        var score = isClose ? 2 : 1;
        if (score > bestScore) {
          bestScore = score;
          bestBtn = b;
        }
      }
    } catch (_e) { /* ignore */ }
    if (bestBtn) {
      return { closeEl: bestBtn, isToggle: false };
    }
    if (openerEl && isElementVisibleInDoc(openerEl, doc)) {
      var exp = typeof openerEl.getAttribute === 'function' ? openerEl.getAttribute('aria-expanded') : null;
      var pressed = typeof openerEl.getAttribute === 'function' ? openerEl.getAttribute('aria-pressed') : null;
      var opId = String(openerEl.id || '');
      if (exp === 'true' || pressed === 'true' || SAFE_TOGGLE_ID_RE.test(opId)) {
        return { closeEl: openerEl, isToggle: true };
      }
    }
    return null;
  }

  function findNeededTabAction(piece, docOverride) {
    if (!piece || !piece.tabSelector) return null;
    var qRoot = docOverride || null;
    var doc = docOverride || null;
    if (!qRoot) {
      var ctx = getTargetQueryContext();
      if (!ctx) return null;
      qRoot = ctx.root;
      doc = ctx.doc;
    }
    if (!qRoot || typeof qRoot.querySelector !== 'function') return null;
    var parts = piece.tabSelector.split(',');
    for (var i = 0; i < parts.length; i++) {
      var sel = parts[i].trim();
      if (!sel) continue;
      var el = null;
      try {
        el = qRoot.querySelector(sel);
      } catch (_e) {
        continue;
      }
      if (!el || !isElementVisibleInDoc(el, doc)) continue;
      var getAttr = typeof el.getAttribute === 'function'
        ? function (name) { return el.getAttribute(name); }
        : function () { return null; };
      var ariaSel = getAttr('aria-selected');
      var ariaPres = getAttr('aria-pressed');
      var hasActiveCls = Boolean(el.classList && typeof el.classList.contains === 'function' && el.classList.contains('active'));
      var ctrlId = getAttr('aria-controls');
      if (ariaSel === 'true') return null;
      if (ariaPres === 'true') return null;
      if (hasActiveCls) {
        if (!ctrlId) return null;
        var ctrlEl = (doc && typeof doc.getElementById === 'function') ? doc.getElementById(ctrlId) : null;
        if (ctrlEl && isElementVisibleInDoc(ctrlEl, doc)) return null;
      }
      return {
        el: el,
        safeClick: true,
        rect: docOverride ? null : findElementRectInOverlay(el, true)
      };
    }
    return null;
  }

  function resolveActiveCloseTarget() {
    var stack = activeState.openedSubWindows;
    if (!stack || stack.length === 0 || !hostFrameEl) {
      activeState.lastOpenedOpener = Boolean(stack && stack.length > 0);
      return null;
    }
    try {
      var ctx = getTargetQueryContext();
      var doc = ctx && ctx.doc;
      if (!doc) return null;
      for (var i = stack.length - 1; i >= 0; i--) {
        var sw = stack[i];
        if (!sw) {
          stack.splice(i, 1);
          continue;
        }
        var openerVisible = Boolean(sw.openerEl && isElementVisibleInDoc(sw.openerEl, doc));
        var closeVisible = Boolean(sw.closeEl && isElementVisibleInDoc(sw.closeEl, doc));
        var modalVisible = Boolean(sw.modalEl && isElementVisibleInDoc(sw.modalEl, doc));
        var stillOpen = false;
        if (sw.isToggle) {
          var exp = openerVisible && typeof sw.openerEl.getAttribute === 'function'
            ? sw.openerEl.getAttribute('aria-expanded')
            : null;
          var pressed = openerVisible && typeof sw.openerEl.getAttribute === 'function'
            ? sw.openerEl.getAttribute('aria-pressed')
            : null;
          var opId = sw.openerEl ? String(sw.openerEl.id || '') : '';
          stillOpen = Boolean(
            modalVisible ||
            (openerVisible && (
              exp === 'true' ||
              pressed === 'true' ||
              (SAFE_TOGGLE_ID_RE.test(opId) && !sw.toggleClosed)
            ))
          );
        } else {
          stillOpen = Boolean(closeVisible || modalVisible);
        }
        if (!stillOpen) {
          stack.splice(i, 1);
          continue;
        }
        var closeEl = null;
        if (sw.isToggle && openerVisible) {
          closeEl = sw.openerEl;
        } else if (closeVisible) {
          closeEl = sw.closeEl;
        } else if (modalVisible) {
          var rescanned = findCloseButtonInDoc(sw.modalEl, null, null) || findCloseButtonInDoc(ctx.root, sw.beforeCloseBtns || null, null);
          if (rescanned && rescanned.closeEl && isElementVisibleInDoc(rescanned.closeEl, doc)) {
            closeEl = rescanned.closeEl;
            sw.closeEl = closeEl;
          }
        }
        var rect = closeEl ? findElementRectInOverlay(closeEl, false) : null;
        activeState.lastOpenedOpener = stack.length > 0;
        return {
          entry: sw,
          el: closeEl,
          modalEl: sw.modalEl || null,
          rect: rect,
          isToggle: Boolean(sw.isToggle && closeEl === sw.openerEl)
        };
      }
      activeState.lastOpenedOpener = stack.length > 0;
      return null;
    } catch (_e) {
      return null;
    }
  }

  function closeOpenedSubWindowNow(targetOverride, closeAll) {
    if (closeAll) {
      closeAllOpenedSubWindowsNow();
      return;
    }
    var stack = activeState.openedSubWindows;
    var hadOpened = Boolean((stack && stack.length > 0) || activeState.lastOpenedOpener);
    if (!hadOpened || !hostFrameEl) {
      if (stack) stack.length = 0;
      activeState.lastOpenedOpener = false;
      return;
    }
    var target = targetOverride || resolveActiveCloseTarget();
    var sw = (target && target.entry) || (stack && stack.length > 0 ? stack[stack.length - 1] : null);
    try {
      var ctx = getTargetQueryContext();
      var doc = ctx && ctx.doc;
      var targetWin = ctx && ctx.win;
      if (target && target.el && typeof target.el.click === 'function') {
        target.el.click();
      }
      if (sw && sw.isToggle) {
        sw.toggleClosed = true;
      }
      // Fallback HTML <dialog>.close() and Escape dispatch if modal container is still visible or no close button was found.
      var modalEl = (target && target.modalEl) || (sw && sw.modalEl) || null;
      var stillVisible = Boolean(modalEl && doc && isElementVisibleInDoc(modalEl, doc));
      if (!target || !target.el || stillVisible) {
        if (modalEl && stillVisible && typeof modalEl.close === 'function') {
          try { modalEl.close(); } catch (_ce) { /* ignore */ }
          stillVisible = Boolean(doc && isElementVisibleInDoc(modalEl, doc));
        }
        if ((!target || !target.el || stillVisible) && doc && typeof doc.dispatchEvent === 'function') {
          var KEvt = (targetWin && targetWin.KeyboardEvent) || root.KeyboardEvent;
          if (typeof KEvt === 'function') {
            if (modalEl && typeof modalEl.dispatchEvent === 'function') {
              modalEl.dispatchEvent(new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            }
            var ev = new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
            doc.dispatchEvent(ev);
            if (targetWin && typeof targetWin.dispatchEvent === 'function') {
              targetWin.dispatchEvent(new KEvt('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            }
          }
        }
      }
    } catch (_e) { /* cross-origin / ignore */ }
    if (stack && stack.length > 0) {
      if (sw) {
        var idx = stack.indexOf(sw);
        if (idx >= 0) {
          stack.splice(idx, 1);
        } else {
          stack.pop();
        }
      } else {
        stack.pop();
      }
    }
    activeState.lastOpenedOpener = Boolean(stack && stack.length > 0);
  }

  function closeAllOpenedSubWindowsNow() {
    var guard = 0;
    while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
      guard += 1;
      var beforeLen = activeState.openedSubWindows ? activeState.openedSubWindows.length : 0;
      closeOpenedSubWindowNow(null, false);
      var afterLen = activeState.openedSubWindows ? activeState.openedSubWindows.length : 0;
      if (afterLen >= beforeLen && !activeState.lastOpenedOpener) break;
      if (afterLen >= beforeLen && beforeLen > 0) {
        activeState.openedSubWindows.pop();
      }
    }
    if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
    activeState.lastOpenedOpener = false;
  }

  function dismissOpenIframeSubWindow() {
    closeOpenedSubWindowNow();
  }

  function hideCursor() {
    activeState.cursorAnim = null;
    if (cursorEl) {
      cursorEl.hidden = true;
      cursorEl.classList.remove('is-clicking');
    }
    if (cursorRippleEl) {
      cursorRippleEl.hidden = true;
      cursorRippleEl.classList.remove('is-active');
    }
  }

  function positionCursorEl(x, y, clicking) {
    if (!cursorEl) return;
    cursorEl.hidden = false;
    cursorEl.style.left = Math.round(x) + 'px';
    cursorEl.style.top = Math.round(y) + 'px';
    cursorEl.classList.toggle('is-clicking', Boolean(clicking));
  }

  function triggerCursorRipple(x, y) {
    if (!cursorRippleEl) return;
    cursorRippleEl.style.left = Math.round(x) + 'px';
    cursorRippleEl.style.top = Math.round(y) + 'px';
    cursorRippleEl.hidden = false;
    cursorRippleEl.classList.remove('is-active');
    // Force reflow so the CSS animation restarts cleanly on every step
    void cursorRippleEl.offsetWidth;
    cursorRippleEl.classList.add('is-active');
  }

  function performIframeClick(action) {
    if (!action || !action.el || !action.safeClick) return;
    var el = action.el;
    var meta = getElementMeta(el);
    var isPureTab = isPureTabElement(meta);
    var ctx = getTargetQueryContext();
    var qRoot = ctx ? ctx.root : null;
    var doc = ctx ? ctx.doc : null;
    var beforeCloseBtns = null;
    var beforeModals = null;
    try {
      doc = doc || el.ownerDocument || null;
      qRoot = qRoot || doc || null;
      if (!isPureTab && qRoot) {
        beforeCloseBtns = snapshotVisibleElements(qRoot, CLOSE_BTN_SELECTOR);
        beforeModals = snapshotVisibleElements(qRoot, MODAL_CONTAINER_SELECTOR);
      }
      if (typeof el.click === 'function') {
        el.click();
      }
    } catch (_e) { /* ignore cross-origin or detached element */ }

    var recordedEntry = null;
    var detectOpened = function () {
      if (isPureTab || !qRoot || !doc || !activeState.open) return;
      var found = findCloseButtonInDoc(qRoot, beforeCloseBtns, el);
      var newModal = null;
      try {
        var modals = qRoot.querySelectorAll(MODAL_CONTAINER_SELECTOR);
        for (var i = 0; i < modals.length; i++) {
          var m = modals[i];
          if (!isElementVisibleInDoc(m, doc)) continue;
          if (beforeModals && typeof beforeModals.has === 'function' && beforeModals.has(m)) continue;
          newModal = m;
          break;
        }
      } catch (_e) { /* ignore */ }
      if (found || newModal) {
        var stack = activeState.openedSubWindows;
        var dup = false;
        for (var si = 0; si < stack.length; si++) {
          var existing = stack[si];
          if (existing && (existing.openerEl === el || (newModal && existing.modalEl === newModal))) {
            dup = true;
            recordedEntry = existing;
            break;
          }
        }
        if (!dup) {
          recordedEntry = {
            openerEl: el,
            closeEl: found ? found.closeEl : null,
            modalEl: newModal,
            beforeCloseBtns: beforeCloseBtns,
            isToggle: Boolean(found && found.isToggle),
            toggleClosed: false
          };
          stack.push(recordedEntry);
        }
        activeState.lastOpenedOpener = true;
      }
    };

    if (!isPureTab) {
      detectOpened();
    }

    var token = activeState.cursorActionToken;
    var reSync = function () {
      if (!activeState.open || activeState.cursorActionToken !== token) return;
      if (!isPureTab && !recordedEntry) {
        detectOpened();
      }
      syncLiveTarget(false);
    };
    if (typeof root.setTimeout === 'function') {
      root.setTimeout(reSync, 60);
      root.setTimeout(reSync, 220);
    } else {
      reSync();
    }
  }

  function startCursorAction(piece, opts) {
    if (!piece || !activeState.open) {
      hideCursor();
      return;
    }
    var token = ++activeState.cursorActionToken;
    var isInstant = Boolean(opts && opts.instant);
    var action = findActionableElement(piece);
    var tr = (action && action.rect) ? action.rect : activeState.targetRect;
    if (!tr) {
      hideCursor();
      return;
    }
    var endX = clampNum(Math.round(tr.x + Math.min(tr.w * 0.5, 90)), 8, Math.max(8, activeState.overlayW - 12));
    var endY = clampNum(Math.round(tr.y + Math.min(tr.h * 0.5, 28)), 8, Math.max(8, activeState.overlayH - 12));

    if (isInstant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
      activeState.cursorX = endX;
      activeState.cursorY = endY;
      activeState.cursorAnim = null;
      positionCursorEl(endX, endY, false);
      if (action && action.safeClick && !(opts && opts.skipClick)) {
        performIframeClick(action);
        triggerCursorRipple(endX, endY);
      }
      return;
    }

    var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
      ? activeState.cursorX
      : Math.round(activeState.overlayW * 0.5);
    var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
      ? activeState.cursorY
      : Math.round(activeState.overlayH * 0.5);
    var dist = Math.hypot(endX - startX, endY - startY);
    var moveDuration = clampNum(0.32 + dist / 1400, 0.34, 0.62);

    positionCursorEl(startX, startY, false);
    activeState.cursorAnim = {
      token: token,
      phase: 'move', // 'move' -> 'click' -> 'hold'
      startX: startX,
      startY: startY,
      endX: endX,
      endY: endY,
      elapsed: 0,
      moveDuration: moveDuration,
      clickDuration: 0.22,
      holdDuration: 0.6,
      clicked: false,
      action: (opts && opts.skipClick) ? null : action
    };
  }

  function resolveTargetRect(piece, opts) {
    var ow = activeState.overlayW;
    var oh = activeState.overlayH;
    var shouldScroll = Boolean(opts && opts.scrollIntoView);
    var anchor = (piece && piece.anchor) || fallbackAnchorForIndex(piece ? piece.index : 1, activeState.plan ? activeState.plan.pieces.length : 4);

    if (hostFrameEl && piece && piece.selector) {
      var ctx = getTargetQueryContext();
      if (ctx && ctx.root && typeof ctx.root.querySelector === 'function') {
        try {
          var parts = piece.selector.split(',');
          for (var i = 0; i < parts.length; i++) {
            var sel = parts[i].trim();
            if (!sel) continue;
            var el = ctx.root.querySelector(sel);
            if (!isElementVisibleInDoc(el, ctx.doc)) continue;
            var resolvedRect = findElementRectInOverlay(el, shouldScroll);
            if (resolvedRect) {
              return resolvedRect;
            }
          }
        } catch (_e) {
          // Cross-origin / opaque file:// fallback uses anchor percentages below.
        }
      }
    }

    var fw = Math.min(180, Math.max(96, Math.round(ow * 0.24)));
    var fh = Math.min(92, Math.max(54, Math.round(oh * 0.16)));
    var fx = clampNum(Math.round((anchor.x / 100) * ow - fw / 2), 10, Math.max(10, ow - fw - 10));
    var fy = clampNum(Math.round((anchor.y / 100) * oh - fh / 2), 10, Math.max(10, oh - fh - 10));
    return { x: fx, y: fy, w: fw, h: fh, resolved: false };
  }

  function updateMascotDockPosition() {
    if (!mascotDockEl) return;
    var s = activeState.scale;
    var mw = 24 * s;
    var mh = 32 * s;
    mascotDockEl.style.left = Math.round(activeState.curX) + 'px';
    mascotDockEl.style.top = Math.round(activeState.curY) + 'px';
    mascotDockEl.style.width = mw + 'px';
    mascotDockEl.style.height = (mh + CONTROL_BAR_H) + 'px';
    if (mascotHitEl) {
      mascotHitEl.style.height = mh + 'px';
    }
  }

  function positionHighlightAndBubble() {
    var ow = activeState.overlayW;
    var oh = activeState.overlayH;
    var tr = activeState.targetRect;
    var s = activeState.scale;
    var mw = 24 * s;
    var mh = 32 * s;

    if (highlightEl) {
      if (tr && !activeState.loading && !activeState.error && activeState.plan &&
          activeState.mode !== 'enterJump' && activeState.mode !== 'preEnter') {
        highlightEl.hidden = false;
        highlightEl.style.left = tr.x + 'px';
        highlightEl.style.top = tr.y + 'px';
        highlightEl.style.width = tr.w + 'px';
        highlightEl.style.height = tr.h + 'px';
        if (highlightBadgeEl) {
          var curPiece = activeState.plan.pieces[activeState.pieceIndex];
          highlightBadgeEl.textContent = curPiece ? String(curPiece.index) : String(activeState.pieceIndex + 1);
        }
      } else {
        highlightEl.hidden = true;
      }
    }

    var vw = Math.max(240, Number(root.innerWidth) || (document.documentElement && document.documentElement.clientWidth) || ow);
    var vh = Math.max(240, Number(root.innerHeight) || (document.documentElement && document.documentElement.clientHeight) || oh);
    var ovRect = (overlayEl && typeof overlayEl.getBoundingClientRect === 'function')
      ? overlayEl.getBoundingClientRect()
      : { left: 0, top: 0, width: ow, height: oh };
    var trViewport = tr ? { x: ovRect.left + tr.x, y: ovRect.top + tr.y, w: tr.w, h: tr.h } : null;

    function placePopoverBesideMascot(popEl, preferredW, minW, maxH, anchorViewportX, anchorViewportY) {
      var navReserve = CONTROL_BAR_H + 6;
      var mascotViewportRect = { x: anchorViewportX, y: anchorViewportY, w: mw, h: mh };
      popEl.style.width = preferredW + 'px';
      popEl.style.maxHeight = maxH + 'px';
      // Unhide before measuring offsetHeight so placement uses the real popover height.
      popEl.hidden = false;
      var ph = Math.min(maxH, popEl.offsetHeight || 180);
      var pos = computeTrainingWindowPosition({
        viewportW: vw,
        viewportH: vh,
        popW: preferredW,
        minPopW: minW,
        popH: ph,
        navReserve: navReserve,
        mascotRect: mascotViewportRect,
        targetRect: trViewport,
        gap: 12,
        pad: 8
      });
      var finalH = ph;
      if (pos.w !== preferredW) {
        popEl.style.width = pos.w + 'px';
        var ph2 = Math.min(maxH, popEl.offsetHeight || ph);
        if (ph2 !== ph) {
          finalH = ph2;
          pos = computeTrainingWindowPosition({
            viewportW: vw,
            viewportH: vh,
            popW: pos.w,
            minPopW: pos.w,
            popH: ph2,
            navReserve: navReserve,
            mascotRect: mascotViewportRect,
            targetRect: trViewport,
            gap: 12,
            pad: 8
          });
        }
      }
      popEl.style.left = pos.x + 'px';
      popEl.style.top = pos.y + 'px';
      popEl.style.width = pos.w + 'px';
      if (typeof popEl.setAttribute === 'function') {
        popEl.setAttribute('data-side', pos.side);
      }
      return { x: pos.x, y: pos.y, w: pos.w, h: finalH, side: pos.side };
    }

    var activePopRect = null;
    var navMaxReserve = CONTROL_BAR_H + 14;
    if (bubbleEl) {
      var showBubble = activeState.mode !== 'walk' &&
        activeState.mode !== 'enterJump' &&
        activeState.mode !== 'preEnter' &&
        !activeState.cursorAnim &&
        !activeState.listOpen;
      if (!showBubble) {
        bubbleEl.hidden = true;
      } else {
        var bw = Math.min(320, Math.max(220, vw - 16));
        var bMinW = Math.min(bw, 220);
        var bMaxH = Math.max(120, vh - 24 - navMaxReserve);
        var anchorX = activeState.mode === 'point' ? activeState.curX : activeState.destX;
        var anchorY = activeState.mode === 'point' ? activeState.curY : activeState.destY;
        var avx = ovRect.left + anchorX;
        var avy = ovRect.top + anchorY;
        activePopRect = placePopoverBesideMascot(bubbleEl, bw, bMinW, bMaxH, avx, avy);
      }
    }

    if (listPopoverEl) {
      if (!activeState.listOpen) {
        listPopoverEl.hidden = true;
      } else {
        var lw = Math.min(320, Math.max(220, vw - 16));
        var lMinW = Math.min(lw, 220);
        var lh = Math.min(380, Math.max(120, vh - 24 - navMaxReserve));
        var mvx = ovRect.left + activeState.curX;
        var mvy = ovRect.top + activeState.curY;
        activePopRect = placePopoverBesideMascot(listPopoverEl, lw, lMinW, lh, mvx, mvy);
      }
    }

    if (controlsEl && !activeState.pendingClose && activeState.mode !== 'somersault') {
      controlsEl.hidden = false;
      var cw = controlsEl.offsetWidth || 124;
      var ch = controlsEl.offsetHeight || CONTROL_BAR_H;
      var ctrlX;
      var ctrlY;
      if (activePopRect) {
        ctrlX = Math.round(activePopRect.x + activePopRect.w / 2 - cw / 2);
        ctrlY = Math.round(activePopRect.y + activePopRect.h + 4);
      } else {
        ctrlX = Math.round(ovRect.left + activeState.curX + mw / 2 - cw / 2);
        ctrlY = Math.round(ovRect.top + activeState.curY + mh + 2);
      }
      ctrlX = clampNum(ctrlX, 8, Math.max(8, vw - cw - 8));
      ctrlY = clampNum(ctrlY, 8, Math.max(8, vh - ch - 8));
      controlsEl.style.left = ctrlX + 'px';
      controlsEl.style.top = ctrlY + 'px';
    }
  }

  function getEffectivePieceIndex() {
    return activeState.pendingStep ? activeState.pendingStep.idx : activeState.pieceIndex;
  }

  function renderControlsState() {
    var plan = activeState.plan;
    var total = plan && plan.pieces ? plan.pieces.length : 0;
    var effIdx = getEffectivePieceIndex();
    if (prevBtn) prevBtn.disabled = !plan || effIdx <= 0;
    if (nextBtn) nextBtn.disabled = !plan || effIdx >= total - 1;
    if (listBtn) {
      listBtn.disabled = !plan || total === 0;
      listBtn.setAttribute('aria-expanded', activeState.listOpen ? 'true' : 'false');
      listBtn.classList.toggle('is-active', activeState.listOpen);
    }
  }

  function renderBubbleContent() {
    if (!bubbleEl) return;
    clearEl(bubbleEl);
    bubbleEl.scrollTop = 0;

    var appLabel = activeState.appTitle || activeState.slug || 'Application';
    var planPath = 'apps/' + resolveTutorialUrl(activeState.slug).replace(/^\.\//, '');

    var head = document.createElement('div');
    head.className = 'ri-tour-bubble-head';

    var stepBadge = document.createElement('span');
    stepBadge.className = 'ri-tour-step-badge';

    var spotBadge = document.createElement('span');
    spotBadge.className = 'ri-tour-spot-badge';

    head.appendChild(stepBadge);
    head.appendChild(spotBadge);
    bubbleEl.appendChild(head);

    var title = document.createElement('h3');
    title.className = 'ri-tour-bubble-title';
    bubbleEl.appendChild(title);

    var body = document.createElement('p');
    body.className = 'ri-tour-bubble-body';
    bubbleEl.appendChild(body);

    if (activeState.loading) {
      stepBadge.textContent = 'Loading';
      title.textContent = 'Professor Ri — ' + appLabel;
      body.textContent = 'Opening ' + planPath + '...';
      return;
    }

    if (activeState.error || !activeState.plan || activeState.plan.pieces.length === 0) {
      stepBadge.textContent = 'Offline Note';
      title.textContent = appLabel + ' Tutorial';
      body.textContent = 'Could not load ' + planPath + ' (' + (activeState.error || 'unavailable') + '). Serve the site over HTTP or open the tutorial file directly.';
      return;
    }

    var total = activeState.plan.pieces.length;
    var piece = activeState.plan.pieces[activeState.pieceIndex];
    if (!piece) return;

    stepBadge.textContent = piece.index + ' / ' + total;
    spotBadge.textContent = piece.tourSpot || appLabel;
    title.textContent = piece.name;
    body.textContent = piece.summary + (piece.blackboardText ? ' ' + piece.blackboardText : '');

    var archNodes = (piece.architectureDiagram && Array.isArray(piece.architectureDiagram.nodes) && piece.architectureDiagram.nodes.length > 0)
      ? piece.architectureDiagram.nodes
      : buildDiagramNodesFromAscii(piece.blackboardDiagram);
    var hasArch = archNodes.length > 0 || Boolean(piece.blackboardDiagram) || Boolean(piece.codeExample && piece.codeExample.code);

    if (hasArch) {
      var archDetails = document.createElement('details');
      archDetails.className = 'ri-tour-details ri-tour-arch-section';
      var archSum = document.createElement('summary');
      archSum.className = 'ri-tour-section-summary';
      archSum.appendChild(makeArchIconSvg('architecture', 13));
      var archSumLabel = document.createElement('span');
      archSumLabel.textContent = 'Architecture';
      archSum.appendChild(archSumLabel);
      archDetails.appendChild(archSum);

      if (archNodes.length > 0) {
        var diagWrap = document.createElement('div');
        diagWrap.className = 'ri-tour-arch-diagram';
        for (var ni = 0; ni < archNodes.length; ni++) {
          var node = archNodes[ni];
          var nodeEl = document.createElement('div');
          nodeEl.className = 'ri-tour-arch-node';

          var iconWrap = document.createElement('span');
          iconWrap.className = 'ri-tour-arch-icon';
          iconWrap.appendChild(makeArchIconSvg(node.icon, 14));
          nodeEl.appendChild(iconWrap);

          var textWrap = document.createElement('span');
          textWrap.className = 'ri-tour-arch-text';
          var labelEl = document.createElement('span');
          labelEl.className = 'ri-tour-arch-label';
          labelEl.textContent = node.label;
          textWrap.appendChild(labelEl);
          if (node.sub) {
            var subEl = document.createElement('span');
            subEl.className = 'ri-tour-arch-sub';
            subEl.textContent = node.sub;
            textWrap.appendChild(subEl);
          }
          nodeEl.appendChild(textWrap);
          diagWrap.appendChild(nodeEl);

          if (ni < archNodes.length - 1) {
            var arrowEl = document.createElement('span');
            arrowEl.className = 'ri-tour-arch-arrow';
            arrowEl.setAttribute('aria-hidden', 'true');
            arrowEl.appendChild(makeArchIconSvg('arrow-right', 12));
            diagWrap.appendChild(arrowEl);
          }
        }
        archDetails.appendChild(diagWrap);
      } else if (piece.blackboardDiagram) {
        var pre = document.createElement('pre');
        pre.className = 'ri-tour-diagram';
        pre.textContent = piece.blackboardDiagram;
        archDetails.appendChild(pre);
      }

      if (piece.codeExample && piece.codeExample.code) {
        var codeBlock = document.createElement('div');
        codeBlock.className = 'ri-tour-code-block';

        var codeHead = document.createElement('div');
        codeHead.className = 'ri-tour-code-head';
        codeHead.appendChild(makeArchIconSvg('code', 12));
        var fileSpan = document.createElement('span');
        fileSpan.className = 'ri-tour-code-file';
        fileSpan.textContent = piece.codeExample.file || 'example.js';
        codeHead.appendChild(fileSpan);
        var langSpan = document.createElement('span');
        langSpan.className = 'ri-tour-code-lang';
        langSpan.textContent = 'JS';
        codeHead.appendChild(langSpan);
        codeBlock.appendChild(codeHead);

        var codePre = document.createElement('pre');
        codePre.className = 'ri-tour-code';
        var codeEl = document.createElement('code');
        codeEl.textContent = piece.codeExample.code;
        codePre.appendChild(codeEl);
        codeBlock.appendChild(codePre);
        archDetails.appendChild(codeBlock);
      }

      archDetails.addEventListener('toggle', function () {
        if (activeState.open) positionHighlightAndBubble();
      });
      bubbleEl.appendChild(archDetails);
    }

    if (piece.companyExamples && piece.companyExamples.length > 0) {
      var compDetails = document.createElement('details');
      compDetails.className = 'ri-tour-details ri-tour-company-section';
      var compSum = document.createElement('summary');
      compSum.className = 'ri-tour-section-summary';
      compSum.appendChild(makeArchIconSvg('companies', 13));
      var compSumLabel = document.createElement('span');
      compSumLabel.textContent = 'Company Examples';
      compSum.appendChild(compSumLabel);
      compDetails.appendChild(compSum);

      var ul = document.createElement('ul');
      ul.className = 'ri-tour-examples';
      piece.companyExamples.forEach(function (ex) {
        var li = document.createElement('li');
        if (ex.company) {
          var strong = document.createElement('strong');
          strong.textContent = ex.company;
          li.appendChild(strong);
        }
        if (ex.url && isSafeExternalUrl(ex.url)) {
          li.appendChild(document.createTextNode(' '));
          var extLink = document.createElement('a');
          extLink.className = 'ri-tour-company-link';
          extLink.href = ex.url;
          extLink.target = '_blank';
          extLink.rel = 'noopener noreferrer';
          extLink.title = 'Open external site: ' + ex.url;
          extLink.setAttribute('aria-label', 'Open ' + (ex.company || ex.app || 'external') + ' website (requires URL confirmation)');
          extLink.appendChild(makeArchIconSvg('external-link', 11));
          extLink.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            openExternalUrlConfirmModal(ex.url, ex.company, ex.app);
          });
          li.appendChild(extLink);
        }
        if (ex.company) {
          li.appendChild(document.createTextNode(': '));
        }
        li.appendChild(document.createTextNode(ex.detail));
        ul.appendChild(li);
      });
      compDetails.appendChild(ul);
      compDetails.addEventListener('toggle', function () {
        if (activeState.open) positionHighlightAndBubble();
      });
      bubbleEl.appendChild(compDetails);
    }
  }

  function renderListPopover() {
    if (!listPopoverEl) return;
    clearEl(listPopoverEl);
    listPopoverEl.scrollTop = 0;

    var plan = activeState.plan;
    var appLabel = activeState.appTitle || activeState.slug || 'Application';

    var header = document.createElement('div');
    header.className = 'ri-tour-list-head';
    var hTitle = document.createElement('strong');
    hTitle.textContent = appLabel + ' — App Parts';
    header.appendChild(hTitle);
    listPopoverEl.appendChild(header);

    if (plan && plan.appSummary) {
      var summary = document.createElement('p');
      summary.className = 'ri-tour-list-summary';
      summary.textContent = plan.appSummary;
      listPopoverEl.appendChild(summary);
    }

    if (!plan || !plan.pieces || plan.pieces.length === 0) return;

    var ol = document.createElement('ol');
    ol.className = 'ri-tour-breakdown';
    plan.pieces.forEach(function (piece, idx) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ri-tour-breakdown-item' + (idx === activeState.pieceIndex ? ' is-active' : '');

      var num = document.createElement('span');
      num.className = 'ri-tour-num-badge';
      num.textContent = String(piece.index);

      var textWrap = document.createElement('span');
      textWrap.className = 'ri-tour-breakdown-text';

      var nameEl = document.createElement('strong');
      nameEl.textContent = piece.name;
      textWrap.appendChild(nameEl);

      if (piece.summary) {
        var desc = document.createElement('span');
        desc.className = 'ri-tour-breakdown-desc';
        desc.textContent = piece.summary;
        textWrap.appendChild(desc);
      }

      btn.appendChild(num);
      btn.appendChild(textWrap);
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activeState.listOpen = false;
        goToPiece(idx);
      });
      li.appendChild(btn);
      ol.appendChild(li);
    });
    listPopoverEl.appendChild(ol);
  }

  function syncAirCanvasSize() {
    if (!airCanvasEl) return;
    var vw = Math.max(1, Math.round(root.innerWidth || 1024));
    var vh = Math.max(1, Math.round(root.innerHeight || 768));
    if (airCanvasEl.width !== vw || airCanvasEl.height !== vh) {
      airCanvasEl.width = vw;
      airCanvasEl.height = vh;
    }
  }

  function renderCanvasFrame() {
    if (!canvasCtx || !canvasEl) return;
    canvasCtx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    var isAirborne = activeState.mode === 'preEnter' || activeState.mode === 'enterJump' || activeState.mode === 'somersault';
    var pointerTarget = null;
    if (activeState.mode === 'point' && activeState.targetRect) {
      pointerTarget = {
        x: activeState.targetRect.x + activeState.targetRect.w / 2,
        y: activeState.targetRect.y + activeState.targetRect.h / 2
      };
    }

    var enterShadowScale = 1;
    var enterLandY = undefined;
    if (activeState.mode === 'enterJump' && activeState.enterAnim) {
      var ep = Math.min(1, activeState.enterAnim.elapsed / activeState.enterAnim.duration);
      var ePose = computeEntryJumpPose(
        activeState.enterAnim.startX,
        activeState.enterAnim.startY,
        activeState.enterAnim.endX,
        activeState.enterAnim.endY,
        ep
      );
      enterShadowScale = ePose.shadowScale;
      enterLandY = activeState.enterAnim.endY;
    }

    // Use the unclipped viewport transition canvas for enterJump and somersault so Ri
    // visibly hops off and flips back onto the top of the app window's title bar.
    if (isAirborne && airCanvasEl && airCanvasCtx) {
      syncAirCanvasSize();
      airCanvasEl.hidden = false;
      airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      var ovRect = (overlayEl && typeof overlayEl.getBoundingClientRect === 'function')
        ? overlayEl.getBoundingClientRect()
        : { left: 0, top: 0 };
      var offX = (ovRect && typeof ovRect.left === 'number') ? ovRect.left : 0;
      var offY = (ovRect && typeof ovRect.top === 'number') ? ovRect.top : 0;
      var isSomersault = activeState.mode === 'somersault';
      var drawScale = isSomersault && root.RCRiRender && typeof root.RCRiRender.getScale === 'function'
        ? root.RCRiRender.getScale()
        : activeState.scale;
      var airY = offY + activeState.curY;
      if (isSomersault) {
        airY = Math.max(4, airY);
      }
      drawWalkingProfessorRi(airCanvasCtx, {
        x: offX + activeState.curX,
        y: airY,
        scale: drawScale,
        mode: activeState.mode,
        flipX: activeState.facingLeft,
        phase: activeState.animPhase,
        spinAngle: isSomersault ? activeState.spinAngle : 0,
        squash: activeState.mode === 'enterJump' ? activeState.landSquash : 0,
        shadowScale: enterShadowScale,
        landY: typeof enterLandY === 'number' ? offY + enterLandY : undefined,
        targetRect: null,
        pointerTarget: null
      });
      return;
    }

    if (airCanvasEl && airCanvasCtx) {
      airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      airCanvasEl.hidden = true;
    }

    var holdToDraw = null;
    if (activeState.mode === 'holdSwing' && activeState.holdState) {
      holdToDraw = activeState.holdState;
    } else if (activeState.mode === 'launchBounce' && activeState.launchAnim && activeState.launchAnim.hold) {
      holdToDraw = activeState.launchAnim.hold;
    }

    drawWalkingProfessorRi(canvasCtx, {
      x: activeState.curX,
      y: activeState.curY,
      scale: activeState.scale,
      mode: activeState.mode,
      flipX: activeState.facingLeft,
      phase: activeState.animPhase,
      spinAngle: activeState.mode === 'somersault' ? activeState.spinAngle : 0,
      tiltAngle: activeState.mode === 'launchBounce' ? activeState.launchTilt : 0,
      airborne: activeState.mode === 'launchBounce' ? activeState.launchAirborne : false,
      squash: (activeState.mode === 'enterJump' || activeState.mode === 'launchBounce') ? activeState.landSquash : 0,
      shadowScale: activeState.mode === 'launchBounce' ? activeState.launchShadowScale : enterShadowScale,
      groundY: (activeState.mode === 'launchBounce' && typeof activeState.launchGroundY === 'number')
        ? activeState.launchGroundY
        : undefined,
      landY: enterLandY,
      hold: holdToDraw,
      targetRect: (activeState.mode === 'point' && activeState.targetRect) ? activeState.targetRect : null,
      pointerTarget: pointerTarget
    });
  }

  function detachIframeListeners() {
    if (activeState.iframeScrollWin && activeState.iframeScrollHandler) {
      try {
        activeState.iframeScrollWin.removeEventListener('scroll', activeState.iframeScrollHandler, true);
      } catch (_e) { /* ignore */ }
    }
    activeState.iframeScrollWin = null;
    activeState.iframeScrollHandler = null;
    if (activeState.iframeEl && activeState.iframeLoadHandler) {
      try {
        activeState.iframeEl.removeEventListener('load', activeState.iframeLoadHandler);
      } catch (_e) { /* ignore */ }
    }
    activeState.iframeEl = null;
    activeState.iframeLoadHandler = null;
  }

  function attachIframeScrollListener(iframe) {
    if (activeState.iframeScrollWin && activeState.iframeScrollHandler) {
      try {
        activeState.iframeScrollWin.removeEventListener('scroll', activeState.iframeScrollHandler, true);
      } catch (_e) { /* ignore */ }
      activeState.iframeScrollWin = null;
      activeState.iframeScrollHandler = null;
    }
    if (!iframe) return;
    try {
      var cw = iframe.contentWindow;
      if (cw && typeof cw.addEventListener === 'function') {
        var onScroll = function () {
          if (activeState.open) syncLiveTarget(false);
        };
        cw.addEventListener('scroll', onScroll, true);
        activeState.iframeScrollWin = cw;
        activeState.iframeScrollHandler = onScroll;
      }
    } catch (_e) { /* cross-origin / file:// */ }
  }

  function isHostIframeReady() {
    if (!hostFrameEl || !hostFrameEl.querySelector) return true;
    var iframe = hostFrameEl.querySelector('iframe.app-win-iframe');
    if (!iframe) return true;
    try {
      var doc = iframe.contentDocument;
      if (!doc) return true; // cross-origin/unavailable: don't block
      var href = String((doc.location && doc.location.href) || '');
      if (href === 'about:blank' && iframe.getAttribute('src')) return false;
      return doc.readyState === 'complete';
    } catch (_e) {
      return true;
    }
  }

  function beginInitialStepSequence(startEdge) {
    if (!activeState.open || !activeState.plan || activeState.plan.pieces.length === 0) return;
    var firstPiece = activeState.plan.pieces[0];
    activeState.pieceIndex = 0;
    activeState.waitingForIframeLoad = false;
    var entryEdge = startEdge || (activeState.pendingMascotAnim && activeState.pendingMascotAnim.startEdge) || computeTitleBarPerchOrigin(null);
    var tabAction = findNeededTabAction(firstPiece);
    if (tabAction && tabAction.rect && !prefersReducedMotion() && typeof root.requestAnimationFrame === 'function') {
      activeState.pendingStepAfterTab = { idx: 0, opts: { isInitial: true, startEdge: entryEdge } };
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
      startTabSetupCursorAnim(tabAction);
      renderControlsState();
      renderBubbleContent();
      renderListPopover();
      positionHighlightAndBubble();
      return;
    }
    if (tabAction) {
      performIframeClick(tabAction);
    }
    activeState.targetRect = resolveTargetRect(firstPiece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();
    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    positionHighlightAndBubble();
    // Process Piece 1 with the mouse cursor FIRST before leaping off the title bar.
    startCursorAction(firstPiece, { instant: false });
    if (shouldDeferMascotAnim(activeState)) {
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
    } else {
      activeState.pendingMascotAnim = null;
      startPendingMascotAnim({ type: 'enterJump', startEdge: entryEdge });
    }
  }

  function attachIframeListeners() {
    detachIframeListeners();
    if (!hostFrameEl || !hostFrameEl.querySelector) return;
    var iframe = hostFrameEl.querySelector('iframe.app-win-iframe');
    if (!iframe) return;
    var onLoad = function () {
      if (!activeState.open) return;
      attachIframeScrollListener(iframe);
      if (activeState.plan && activeState.plan.pieces.length > 0) {
        if (activeState.mode === 'preEnter' && activeState.waitingForIframeLoad) {
          beginInitialStepSequence();
        } else if (activeState.mode !== 'preEnter' && !activeState.cursorAnim) {
          goToPiece(activeState.pieceIndex, { instant: true, skipClick: true });
        }
      }
    };
    iframe.addEventListener('load', onLoad);
    activeState.iframeEl = iframe;
    activeState.iframeLoadHandler = onLoad;
    attachIframeScrollListener(iframe);
  }

  function rectsDiffer(a, b, threshold) {
    if (!a || !b) return a !== b;
    var t = typeof threshold === 'number' ? threshold : 2;
    return Math.abs(a.x - b.x) > t ||
      Math.abs(a.y - b.y) > t ||
      Math.abs(a.w - b.w) > t ||
      Math.abs(a.h - b.h) > t ||
      Boolean(a.resolved) !== Boolean(b.resolved);
  }

  function syncLiveTarget(repositionMascot) {
    var plan = activeState.plan;
    if (!activeState.open || !plan || !plan.pieces || plan.pieces.length === 0) return;
    var piece = plan.pieces[activeState.pieceIndex];
    if (!piece) return;

    var prevRect = activeState.targetRect;
    var nextRect = resolveTargetRect(piece, { scrollIntoView: false });
    var shifted = rectsDiffer(prevRect, nextRect, 2);
    var bigShift = rectsDiffer(prevRect, nextRect, 16);
    if (!shifted && !repositionMascot) return;

    activeState.targetRect = nextRect;
    if (repositionMascot || bigShift) {
      var s = activeState.scale;
      var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, nextRect, 24 * s, 32 * s);
      activeState.destX = spot.x;
      activeState.destY = spot.y;
      if (activeState.mode === 'point') {
        activeState.curX = spot.x;
        activeState.curY = spot.y;
        activeState.facingLeft = spot.facingLeft;
      }
    }
    updateMascotDockPosition();
    positionHighlightAndBubble();
    renderCanvasFrame();
  }

  function computePlannedTravelDist(targetRect) {
    if (!targetRect) return 0;
    var s = activeState.scale;
    var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, targetRect, 24 * s, 32 * s);
    return Math.hypot(spot.x - activeState.curX, spot.y - activeState.curY);
  }

  function enterHoldSwingMode() {
    if (activeState.mode === 'preEnter' || prefersReducedMotion()) return;
    var anchor = computeHoldAnchorForRi(activeState.curX, activeState.curY, activeState.facingLeft, activeState.scale);
    activeState.mode = 'holdSwing';
    activeState.launchAnim = null;
    activeState.landSquash = 0;
    activeState.launchTilt = 0;
    activeState.launchAirborne = false;
    activeState.launchGroundY = null;
    activeState.holdState = {
      x: anchor.x,
      y: anchor.y,
      type: 'jug',
      colorIdx: activeState.pieceIndex % 6,
      alpha: 1
    };
  }

  function startPendingMascotAnim(req) {
    if (!req || !activeState.open) return;
    if (req.type === 'somersault') {
      beginSomersaultExit();
      return;
    }
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) {
      activeState.mode = 'idle';
      if (mascotDockEl) mascotDockEl.hidden = false;
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }
    var piece = plan.pieces[activeState.pieceIndex];
    measureOverlay();
    // Re-resolve live bounds after the mouse cursor finishes clicking/switching UI.
    activeState.targetRect = resolveTargetRect(piece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();
    var s = activeState.scale;
    var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, activeState.targetRect, 24 * s, 32 * s);
    activeState.destX = spot.x;
    activeState.destY = spot.y;

    if (req.type === 'enterJump') {
      var startEdge = req.startEdge || computeTitleBarPerchOrigin(null);
      if (prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
        activeState.curX = spot.x;
        activeState.curY = spot.y;
        activeState.facingLeft = spot.facingLeft;
        activeState.mode = 'point';
        if (mascotDockEl) mascotDockEl.hidden = false;
      } else {
        activeState.curX = startEdge.x;
        activeState.curY = startEdge.y;
        activeState.facingLeft = spot.x < startEdge.x;
        activeState.mode = 'enterJump';
        activeState.enterAnim = {
          startX: startEdge.x,
          startY: startEdge.y,
          endX: spot.x,
          endY: spot.y,
          elapsed: 0,
          duration: 0.48,
          finalFacingLeft: spot.facingLeft
        };
        if (mascotDockEl) mascotDockEl.hidden = true;
      }
      renderControlsState();
      renderBubbleContent();
      renderListPopover();
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }

    // type === 'walk' -> walk for short distances, boulder launch & bounce for longer jumps
    var dist = Math.hypot(activeState.destX - activeState.curX, activeState.destY - activeState.curY);
    if (req.instant || prefersReducedMotion() || dist < 12) {
      activeState.curX = activeState.destX;
      activeState.curY = activeState.destY;
      activeState.facingLeft = spot.facingLeft;
      activeState.holdState = null;
      activeState.launchAnim = null;
      activeState.landSquash = 0;
      activeState.launchTilt = 0;
      activeState.launchAirborne = false;
      activeState.launchGroundY = null;
      activeState.mode = 'point';
    } else if (!shouldUseBoulderLaunch(dist)) {
      activeState.holdState = null;
      activeState.launchAnim = null;
      activeState.landSquash = 0;
      activeState.launchTilt = 0;
      activeState.launchAirborne = false;
      activeState.launchGroundY = null;
      activeState.facingLeft = activeState.destX < activeState.curX;
      activeState.mode = 'walk';
    } else {
      var holdSnap = activeState.holdState
        ? Object.assign({}, activeState.holdState)
        : Object.assign(
            computeHoldAnchorForRi(activeState.curX, activeState.curY, activeState.facingLeft, activeState.scale),
            { type: 'jug', colorIdx: activeState.pieceIndex % 6, alpha: 1 }
          );
      activeState.holdState = null;
      activeState.facingLeft = activeState.destX < activeState.curX;
      activeState.mode = 'launchBounce';
      activeState.landSquash = 0;
      activeState.launchTilt = 0;
      activeState.launchShadowScale = 1;
      activeState.launchGroundY = activeState.curY;
      activeState.launchAirborne = true;
      activeState.launchAnim = {
        startX: activeState.curX,
        startY: activeState.curY,
        endX: activeState.destX,
        endY: activeState.destY,
        elapsed: 0,
        duration: computeLaunchDuration(dist),
        finalFacingLeft: spot.facingLeft,
        hold: holdSnap
      };
    }
    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    updateMascotDockPosition();
    positionHighlightAndBubble();
    renderCanvasFrame();
  }

  function startTabSetupCursorAnim(tabAction) {
    var tr = tabAction.rect;
    var endX = clampNum(Math.round(tr.x + Math.min(tr.w * 0.5, 90)), 8, Math.max(8, activeState.overlayW - 12));
    var endY = clampNum(Math.round(tr.y + Math.min(tr.h * 0.5, 28)), 8, Math.max(8, activeState.overlayH - 12));
    var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
      ? activeState.cursorX
      : Math.round(activeState.overlayW * 0.5);
    var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
      ? activeState.cursorY
      : Math.round(activeState.overlayH * 0.5);
    var dist = Math.hypot(endX - startX, endY - startY);
    positionCursorEl(startX, startY, false);
    activeState.cursorAnim = {
      token: ++activeState.cursorActionToken,
      isTabSetupAction: true,
      phase: 'move',
      startX: startX,
      startY: startY,
      endX: endX,
      endY: endY,
      elapsed: 0,
      moveDuration: clampNum(0.22 + dist / 1600, 0.24, 0.42),
      clickDuration: 0.16,
      holdDuration: 0.14,
      clicked: false,
      action: tabAction
    };
  }

  function finishGoToPieceAfterTab(idx, opts) {
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) return;
    var o = (opts && typeof opts === 'object') ? opts : {};
    var instant = typeof opts === 'boolean' ? opts : Boolean(o.instant);
    var skipClick = Boolean(o.skipClick);
    var piece = plan.pieces[idx];
    if (!piece) return;

    measureOverlay();
    activeState.pieceIndex = idx;
    activeState.targetRect = resolveTargetRect(piece, { scrollIntoView: true });
    activeState.lastTargetSyncAt = Date.now();

    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    startCursorAction(piece, { instant: instant, skipClick: skipClick });

    if (o.isInitial) {
      var entryEdge = o.startEdge || computeTitleBarPerchOrigin(null);
      if (shouldDeferMascotAnim(activeState)) {
        activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
        positionHighlightAndBubble();
        renderCanvasFrame();
      } else {
        activeState.pendingMascotAnim = null;
        startPendingMascotAnim({ type: 'enterJump', startEdge: entryEdge });
      }
      return;
    }

    if (shouldDeferMascotAnim(activeState)) {
      if (shouldUseBoulderLaunch(computePlannedTravelDist(activeState.targetRect))) {
        enterHoldSwingMode();
      } else {
        activeState.mode = 'idle';
        activeState.holdState = null;
      }
      activeState.pendingMascotAnim = { type: 'walk', instant: instant };
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
      return;
    }

    startPendingMascotAnim({ type: 'walk', instant: instant });
  }

  function goToPiece(idx, opts) {
    var plan = activeState.plan;
    if (!plan || !plan.pieces || plan.pieces.length === 0) return;
    var instant = typeof opts === 'boolean' ? opts : Boolean(opts && opts.instant);
    var skipClick = Boolean(opts && typeof opts === 'object' && opts.skipClick);
    var fromPendingClose = Boolean(opts && typeof opts === 'object' && opts.fromPendingClose);
    var clamped = clampNum(idx, 0, plan.pieces.length - 1);

    if (activeState.cursorAnim && activeState.cursorAnim.isCloseAction) {
      activeState.pendingStep = { idx: clamped, opts: opts };
      renderControlsState();
      return;
    }
    if (activeState.cursorAnim && !activeState.cursorAnim.isCloseAction) {
      activeState.cursorActionToken += 1;
      activeState.pendingStepAfterTab = null;
      hideCursor();
    }

    var pieceChanged = clamped !== activeState.pieceIndex;
    if (pieceChanged || fromPendingClose) {
      var hasOpenWindows = Boolean((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener);
      if (hasOpenWindows) {
        if (instant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function') {
          closeAllOpenedSubWindowsNow();
        } else {
          var guard = 0;
          while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
            guard += 1;
            var closeTarget = resolveActiveCloseTarget();
            if (closeTarget && closeTarget.rect) {
              var endX = clampNum(Math.round(closeTarget.rect.x + closeTarget.rect.w / 2), 8, Math.max(8, activeState.overlayW - 8));
              var endY = clampNum(Math.round(closeTarget.rect.y + closeTarget.rect.h / 2), 8, Math.max(8, activeState.overlayH - 8));
              var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
                ? activeState.cursorX
                : Math.round(activeState.overlayW * 0.5);
              var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
                ? activeState.cursorY
                : Math.round(activeState.overlayH * 0.5);
              var cDist = Math.hypot(endX - startX, endY - startY);
              activeState.pendingStep = { idx: clamped, opts: opts };
              var nextPieceForClose = plan.pieces[clamped];
              if (nextPieceForClose && shouldUseBoulderLaunch(computePlannedTravelDist(resolveTargetRect(nextPieceForClose, { scrollIntoView: false })))) {
                enterHoldSwingMode();
              } else {
                activeState.mode = 'idle';
                activeState.holdState = null;
              }
              renderControlsState();
              positionCursorEl(startX, startY, false);
              activeState.cursorAnim = {
                token: ++activeState.cursorActionToken,
                isCloseAction: true,
                closeTarget: closeTarget,
                phase: 'move',
                startX: startX,
                startY: startY,
                endX: endX,
                endY: endY,
                elapsed: 0,
                moveDuration: clampNum(0.22 + cDist / 1600, 0.24, 0.38),
                clickDuration: 0.16,
                holdDuration: 0.10,
                clicked: false,
                action: null
              };
              return;
            }
            closeOpenedSubWindowNow(closeTarget, false);
          }
          if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
          activeState.lastOpenedOpener = false;
        }
      }
    }

    measureOverlay();
    activeState.pieceIndex = clamped;

    var piece = plan.pieces[clamped];
    if (!skipClick) {
      var tabAction = findNeededTabAction(piece);
      if (tabAction) {
        if (instant || prefersReducedMotion() || typeof root.requestAnimationFrame !== 'function' || !tabAction.rect) {
          performIframeClick(tabAction);
        } else {
          activeState.pendingStepAfterTab = { idx: clamped, opts: opts };
          if (shouldUseBoulderLaunch(computePlannedTravelDist(resolveTargetRect(piece, { scrollIntoView: false })))) {
            enterHoldSwingMode();
          } else {
            activeState.mode = 'idle';
            activeState.holdState = null;
          }
          activeState.pendingMascotAnim = { type: 'walk', instant: instant };
          startTabSetupCursorAnim(tabAction);
          renderControlsState();
          renderBubbleContent();
          renderListPopover();
          updateMascotDockPosition();
          positionHighlightAndBubble();
          renderCanvasFrame();
          return;
        }
      }
    }

    finishGoToPieceAfterTab(clamped, opts);
  }

  function isHostWindowGone() {
    if (!hostFrameEl) return false;
    if (!hostFrameEl.isConnected) return true;
    if (hostFrameEl.classList && (hostFrameEl.classList.contains('is-closed') || hostFrameEl.classList.contains('is-minimized'))) {
      return true;
    }
    return false;
  }

  function stepAnimation(ts) {
    if (!activeState.open) {
      activeState.rafId = null;
      return;
    }
    if (isHostWindowGone()) {
      finishClose();
      return;
    }

    if (!activeState.lastTime) activeState.lastTime = ts;
    var dt = Math.min(0.05, Math.max(0, (ts - activeState.lastTime) / 1000));
    activeState.lastTime = ts;
    if (!prefersReducedMotion()) {
      activeState.animPhase += dt;
    }

    // If the app window wasn't open yet (e.g. async/auth open), attach as soon as its frame appears.
    if (!hostFrameEl && activeState.slug) {
      var frameCheckNow = Date.now();
      if (frameCheckNow - activeState.lastFrameCheckAt >= TARGET_SYNC_INTERVAL_MS) {
        activeState.lastFrameCheckAt = frameCheckNow;
        var lateFrame = findHostFrame(activeState.slug);
        if (lateFrame) {
          attachToHostFrame(lateFrame);
          attachIframeListeners();
          measureOverlay();
          if (activeState.plan && activeState.plan.pieces.length > 0) {
            if (activeState.mode === 'preEnter') {
              if (isHostIframeReady()) {
                beginInitialStepSequence();
              } else {
                activeState.waitingForIframeLoad = true;
              }
            } else {
              goToPiece(activeState.pieceIndex, { instant: true });
            }
          } else {
            updateMascotDockPosition();
            positionHighlightAndBubble();
          }
        }
      }
    }

    // Step emulated mouse cursor glide + click + ripple animation
    if (activeState.cursorAnim) {
      var ca = activeState.cursorAnim;
      ca.elapsed += dt;
      if (ca.phase === 'move') {
        var mp = Math.min(1, ca.elapsed / Math.max(0.01, ca.moveDuration));
        var cPose = computeCursorPose(ca.startX, ca.startY, ca.endX, ca.endY, mp);
        activeState.cursorX = cPose.x;
        activeState.cursorY = cPose.y;
        positionCursorEl(cPose.x, cPose.y, false);
        if (mp >= 1) {
          ca.phase = 'click';
          ca.elapsed = 0;
          positionCursorEl(ca.endX, ca.endY, true);
          triggerCursorRipple(ca.endX, ca.endY);
          if (!ca.clicked) {
            ca.clicked = true;
            if (ca.isCloseAction) {
              closeOpenedSubWindowNow(ca.closeTarget, false);
            } else if (ca.action && ca.action.safeClick) {
              performIframeClick(ca.action);
            }
          }
        }
      } else if (ca.phase === 'click') {
        if (ca.elapsed >= ca.clickDuration) {
          ca.phase = 'hold';
          ca.elapsed = 0;
          positionCursorEl(ca.endX, ca.endY, false);
        }
      } else if (ca.phase === 'hold') {
        if (ca.elapsed >= ca.holdDuration) {
          var wasClose = Boolean(ca.isCloseAction);
          var wasTabSetup = Boolean(ca.isTabSetupAction);
          activeState.cursorAnim = null;
          if (wasClose && activeState.pendingClose) {
            activeState.pendingClose = false;
            activeState.rafId = null;
            if (activeState.openedSubWindows && activeState.openedSubWindows.length > 0) {
              close();
            } else {
              closeAllOpenedSubWindowsNow();
              beginSomersaultExit();
            }
            return;
          }
          if (wasClose && activeState.pendingStep) {
            var nextStep = activeState.pendingStep;
            activeState.pendingStep = null;
            var resumeOpts = Object.assign(
              {},
              (nextStep.opts && typeof nextStep.opts === 'object') ? nextStep.opts : {},
              { fromPendingClose: true }
            );
            goToPiece(nextStep.idx, resumeOpts);
          } else if (wasTabSetup && activeState.pendingStepAfterTab) {
            var tabStep = activeState.pendingStepAfterTab;
            activeState.pendingStepAfterTab = null;
            finishGoToPieceAfterTab(tabStep.idx, tabStep.opts);
          } else if (activeState.pendingMascotAnim) {
            var pendingAnim = activeState.pendingMascotAnim;
            activeState.pendingMascotAnim = null;
            startPendingMascotAnim(pendingAnim);
          }
        }
      }
      // Cursor-first gate: never advance Ri mascot animations while the mouse cursor is still processing.
      renderCanvasFrame();
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    if (activeState.mode === 'enterJump' && activeState.enterAnim) {
      var ea = activeState.enterAnim;
      ea.elapsed += dt;
      var ep = Math.min(1, ea.elapsed / ea.duration);
      var ePose = computeEntryJumpPose(ea.startX, ea.startY, ea.endX, ea.endY, ep);
      activeState.curX = ePose.x;
      activeState.curY = ePose.y;
      activeState.facingLeft = ePose.facingLeft;
      activeState.landSquash = ePose.squash;
      if (ep >= 1) {
        var finalFlip = ea.finalFacingLeft;
        activeState.enterAnim = null;
        activeState.landSquash = 0;
        if (mascotDockEl) mascotDockEl.hidden = false;
        if (activeState.plan && activeState.plan.pieces.length > 0) {
          activeState.mode = 'point';
          activeState.facingLeft = finalFlip !== null ? finalFlip : ePose.facingLeft;
        } else {
          activeState.mode = 'idle';
        }
        updateMascotDockPosition();
        positionHighlightAndBubble();
      }
      renderCanvasFrame();
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    if (activeState.mode === 'somersault' && activeState.exitAnim) {
      var anim = activeState.exitAnim;
      anim.elapsed += dt;
      var p = Math.min(1, anim.elapsed / anim.duration);
      var pose = computeSomersaultPose(anim.startX, anim.startY, anim.endX, anim.endY, p, anim.numFlips);
      activeState.curX = pose.x;
      activeState.curY = pose.y;
      activeState.facingLeft = pose.facingLeft;
      activeState.spinAngle = pose.spinAngle;
      renderCanvasFrame();
      if (p >= 1) {
        activeState.curX = anim.endX;
        activeState.curY = anim.endY;
        activeState.spinAngle = 0;
        finishClose();
        return;
      }
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    var prevW = activeState.overlayW;
    var prevH = activeState.overlayH;
    measureOverlay();
    if (prevW !== activeState.overlayW || prevH !== activeState.overlayH) {
      if (activeState.plan && activeState.plan.pieces.length > 0) {
        syncLiveTarget(true);
      } else {
        updateMascotDockPosition();
        positionHighlightAndBubble();
      }
    } else if (activeState.mode === 'point' && activeState.plan && activeState.plan.pieces.length > 0) {
      var nowMs = Date.now();
      if (nowMs - activeState.lastTargetSyncAt >= TARGET_SYNC_INTERVAL_MS) {
        activeState.lastTargetSyncAt = nowMs;
        syncLiveTarget(false);
      }
    }

    if (activeState.mode === 'launchBounce' && activeState.launchAnim) {
      var la = activeState.launchAnim;
      la.elapsed += dt;
      var lp = Math.min(1, la.elapsed / Math.max(0.01, la.duration));
      var lPose = computeLaunchBouncePose(la.startX, la.startY, la.endX, la.endY, lp);
      activeState.curX = lPose.x;
      activeState.curY = lPose.y;
      activeState.facingLeft = lPose.facingLeft;
      activeState.landSquash = lPose.squash;
      activeState.launchTilt = lPose.tiltAngle;
      activeState.launchShadowScale = lPose.shadowScale;
      activeState.launchGroundY = lPose.groundY;
      activeState.launchAirborne = lPose.airborne;
      if (la.hold) {
        la.hold.alpha = Math.max(0, 1 - lp * 2.2);
      }
      updateMascotDockPosition();
      if (lp >= 1) {
        var finalBounceFlip = la.finalFacingLeft;
        activeState.launchAnim = null;
        activeState.holdState = null;
        activeState.landSquash = 0;
        activeState.launchTilt = 0;
        activeState.launchShadowScale = 1;
        activeState.launchGroundY = null;
        activeState.launchAirborne = false;
        activeState.facingLeft = finalBounceFlip !== null ? finalBounceFlip : lPose.facingLeft;
        activeState.mode = 'point';
        updateMascotDockPosition();
        positionHighlightAndBubble();
      }
      renderCanvasFrame();
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
      return;
    }

    if (activeState.mode === 'walk') {
      var dx = activeState.destX - activeState.curX;
      var dy = activeState.destY - activeState.curY;
      var dist = Math.hypot(dx, dy);
      var step = WALK_SPEED_PX_S * dt;
      if (dist <= step || dist < 2) {
        activeState.curX = activeState.destX;
        activeState.curY = activeState.destY;
        var s = activeState.scale;
        var spot = computeMascotSpot(activeState.overlayW, activeState.overlayH, activeState.targetRect, 24 * s, 32 * s);
        activeState.facingLeft = spot.facingLeft;
        activeState.mode = 'point';
        updateMascotDockPosition();
        positionHighlightAndBubble();
      } else {
        activeState.curX += (dx / dist) * step;
        activeState.curY += (dy / dist) * step;
        activeState.facingLeft = dx < 0;
        updateMascotDockPosition();
      }
    }

    renderCanvasFrame();
    activeState.rafId = root.requestAnimationFrame(stepAnimation);
  }

  function startAnimation() {
    if (activeState.rafId !== null) return;
    activeState.lastTime = 0;
    renderCanvasFrame();
    if (typeof root.requestAnimationFrame === 'function') {
      activeState.rafId = root.requestAnimationFrame(stepAnimation);
    }
  }

  function stopAnimation() {
    if (activeState.rafId !== null && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(activeState.rafId);
    }
    activeState.rafId = null;
  }

  function onKeyDown(ev) {
    if (!activeState.open) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (activeState.listOpen) {
        activeState.listOpen = false;
        renderControlsState();
        positionHighlightAndBubble();
      } else {
        close();
      }
    } else if (ev.key === 'ArrowRight' && activeState.plan) {
      var curRightIdx = getEffectivePieceIndex();
      if (curRightIdx < activeState.plan.pieces.length - 1) {
        ev.preventDefault();
        activeState.listOpen = false;
        goToPiece(curRightIdx + 1);
      }
    } else if (ev.key === 'ArrowLeft' && activeState.plan) {
      var curLeftIdx = getEffectivePieceIndex();
      if (curLeftIdx > 0) {
        ev.preventDefault();
        activeState.listOpen = false;
        goToPiece(curLeftIdx - 1);
      }
    }
  }

  function onResize() {
    if (!activeState.open) return;
    measureOverlay();
    if (activeState.plan && activeState.plan.pieces.length > 0) {
      goToPiece(activeState.pieceIndex, { instant: true, skipClick: true });
    } else {
      updateMascotDockPosition();
      positionHighlightAndBubble();
      renderCanvasFrame();
    }
  }

  function ensureUI() {
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.id = 'ri-tour-overlay';
      overlayEl.className = 'ri-tour-overlay';
      overlayEl.setAttribute('role', 'region');
      overlayEl.setAttribute('aria-label', 'Professor Ri Interactive Tutorial');
      overlayEl.hidden = true;

      canvasEl = document.createElement('canvas');
      canvasEl.className = 'ri-tour-canvas';
      canvasEl.setAttribute('aria-hidden', 'true');
      canvasCtx = canvasEl.getContext ? canvasEl.getContext('2d') : null;

      highlightEl = document.createElement('div');
      highlightEl.className = 'ri-tour-highlight';
      highlightEl.hidden = true;
      highlightBadgeEl = document.createElement('span');
      highlightBadgeEl.className = 'ri-tour-highlight-badge';
      highlightBadgeEl.textContent = '1';
      highlightEl.appendChild(highlightBadgeEl);

      mascotDockEl = document.createElement('div');
      mascotDockEl.className = 'ri-tour-mascot-dock';

      mascotHitEl = document.createElement('div');
      mascotHitEl.className = 'ri-tour-mascot-hit';
      mascotHitEl.setAttribute('aria-hidden', 'true');

      controlsEl = document.createElement('div');
      controlsEl.className = 'ri-tour-controls';
      controlsEl.setAttribute('role', 'toolbar');
      controlsEl.setAttribute('aria-label', 'Professor Ri tutorial controls');

      prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'ri-tour-icon-btn ri-tour-prev';
      prevBtn.setAttribute('aria-label', 'Previous part');
      prevBtn.title = 'Previous part';
      prevBtn.appendChild(makeIconSvg('prev'));
      prevBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var curIdx = getEffectivePieceIndex();
        if (activeState.plan && curIdx > 0) {
          activeState.listOpen = false;
          goToPiece(curIdx - 1);
        }
      });

      listBtn = document.createElement('button');
      listBtn.type = 'button';
      listBtn.className = 'ri-tour-icon-btn ri-tour-list-btn';
      listBtn.setAttribute('aria-label', 'Show parts list');
      listBtn.setAttribute('aria-expanded', 'false');
      listBtn.title = 'Show numbered breakdown';
      listBtn.appendChild(makeIconSvg('list'));
      listBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        activeState.listOpen = !activeState.listOpen;
        renderControlsState();
        renderListPopover();
        positionHighlightAndBubble();
      });

      nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'ri-tour-icon-btn ri-tour-next';
      nextBtn.setAttribute('aria-label', 'Next part');
      nextBtn.title = 'Next part';
      nextBtn.appendChild(makeIconSvg('next'));
      nextBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var curIdx = getEffectivePieceIndex();
        if (activeState.plan && curIdx < activeState.plan.pieces.length - 1) {
          activeState.listOpen = false;
          goToPiece(curIdx + 1);
        }
      });

      closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ri-tour-icon-btn ri-tour-close';
      closeBtn.setAttribute('aria-label', 'Close tutorial');
      closeBtn.title = 'Close tutorial';
      closeBtn.appendChild(makeIconSvg('close'));
      closeBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        close();
      });

      controlsEl.appendChild(prevBtn);
      controlsEl.appendChild(listBtn);
      controlsEl.appendChild(nextBtn);
      controlsEl.appendChild(closeBtn);

      mascotDockEl.appendChild(mascotHitEl);

      bubbleEl = document.createElement('div');
      bubbleEl.className = 'ri-tour-bubble';
      bubbleEl.setAttribute('role', 'status');
      bubbleEl.setAttribute('aria-live', 'polite');
      bubbleEl.hidden = true;

      listPopoverEl = document.createElement('div');
      listPopoverEl.className = 'ri-tour-list-popover';
      listPopoverEl.setAttribute('role', 'dialog');
      listPopoverEl.setAttribute('aria-label', 'Numbered application breakdown');
      listPopoverEl.hidden = true;

      cursorRippleEl = document.createElement('div');
      cursorRippleEl.className = 'ri-tour-cursor-ripple';
      cursorRippleEl.setAttribute('aria-hidden', 'true');
      cursorRippleEl.hidden = true;

      cursorEl = document.createElement('div');
      cursorEl.className = 'ri-tour-cursor';
      cursorEl.setAttribute('aria-hidden', 'true');
      cursorEl.hidden = true;
      cursorEl.appendChild(makeCursorSvg());

      overlayEl.appendChild(canvasEl);
      overlayEl.appendChild(highlightEl);
      overlayEl.appendChild(cursorRippleEl);
      overlayEl.appendChild(cursorEl);
      overlayEl.appendChild(mascotDockEl);
    }

    if (typeof document !== 'undefined' && document.body) {
      if (bubbleEl && bubbleEl.parentNode !== document.body) {
        document.body.appendChild(bubbleEl);
      }
      if (listPopoverEl && listPopoverEl.parentNode !== document.body) {
        document.body.appendChild(listPopoverEl);
      }
      if (controlsEl && controlsEl.parentNode !== document.body) {
        document.body.appendChild(controlsEl);
      }
    }

    if (!airCanvasEl && typeof document !== 'undefined' && document.body) {
      airCanvasEl = document.createElement('canvas');
      airCanvasEl.id = 'ri-tour-air-canvas';
      airCanvasEl.className = 'ri-tour-air-canvas';
      airCanvasEl.setAttribute('aria-hidden', 'true');
      airCanvasEl.hidden = true;
      airCanvasCtx = airCanvasEl.getContext ? airCanvasEl.getContext('2d') : null;
      document.body.appendChild(airCanvasEl);
    }

    if (!activeState.keyHandlerInstalled) {
      activeState.keyHandlerInstalled = true;
      root.addEventListener('keydown', onKeyDown);
    }
    if (!activeState.resizeHandlerInstalled) {
      activeState.resizeHandlerInstalled = true;
      root.addEventListener('resize', onResize);
    }
  }

  function open(slug, appTitle, opts) {
    if (!slug || typeof document === 'undefined') return;
    ensureUI();

    if (activeState.open) {
      closeAllOpenedSubWindowsNow();
    }
    var frame = ensureAppWindowOpen(String(slug), opts);
    attachToHostFrame(frame);
    overlayEl.hidden = false;

    activeState.open = true;
    activeState.slug = String(slug);
    activeState.appTitle = appTitle ? String(appTitle) : String(slug);
    activeState.plan = null;
    activeState.pieceIndex = 0;
    activeState.loading = true;
    activeState.error = null;
    activeState.listOpen = false;
    activeState.mode = 'idle';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = null;
    activeState.holdState = null;
    activeState.launchAnim = null;
    activeState.launchTilt = 0;
    activeState.launchShadowScale = 1;
    activeState.launchGroundY = null;
    activeState.launchAirborne = false;
    activeState.targetRect = null;
    activeState.lastOpenedOpener = false;
    activeState.openedSubWindows = [];
    activeState.waitingForIframeLoad = false;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    activeState.pendingClose = false;
    activeState.lastFrameCheckAt = 0;
    hideCursor();

    measureOverlay();
    activeState.cursorX = Math.round(activeState.overlayW * 0.5);
    activeState.cursorY = Math.round(activeState.overlayH * 0.5);
    var startEdge = computeTitleBarPerchOrigin(opts);
    var landX = clampNum(startEdge.x, 48, Math.max(48, activeState.overlayW - 24 * activeState.scale - 48));
    var landY = clampNum(Math.round(activeState.overlayH * 0.28), 32, Math.max(32, activeState.overlayH - 32 * activeState.scale - CONTROL_BAR_H - 16));
    if (!prefersReducedMotion() && typeof root.requestAnimationFrame === 'function') {
      // Wait perched on the title bar until tutorial.json loads and the mouse cursor completes Piece 1.
      activeState.curX = startEdge.x;
      activeState.curY = startEdge.y;
      activeState.destX = startEdge.x;
      activeState.destY = startEdge.y;
      activeState.facingLeft = landX < startEdge.x;
      activeState.mode = 'preEnter';
      activeState.pendingMascotAnim = { type: 'enterJump', startEdge: startEdge };
      if (mascotDockEl) mascotDockEl.hidden = true;
    } else {
      activeState.curX = landX;
      activeState.curY = landY;
      activeState.destX = landX;
      activeState.destY = landY;
      if (mascotDockEl) mascotDockEl.hidden = false;
    }

    renderControlsState();
    renderBubbleContent();
    renderListPopover();
    updateMascotDockPosition();
    positionHighlightAndBubble();
    attachIframeListeners();
    startAnimation();

    var url = resolveTutorialUrl(activeState.slug);
    var reqSlug = activeState.slug;

    if (typeof root.fetch !== 'function') {
      activeState.loading = false;
      activeState.error = 'fetch unavailable';
      renderControlsState();
      renderBubbleContent();
      positionHighlightAndBubble();
      return;
    }

    root.fetch(url, { cache: 'no-store' })
      .then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      })
      .then(function (data) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.plan = parseTutorialJson(data);
        activeState.loading = false;
        activeState.error = null;
        if (activeState.plan.pieces.length > 0) {
          if (activeState.mode === 'preEnter') {
            var entryEdge = (activeState.pendingMascotAnim && activeState.pendingMascotAnim.startEdge) || startEdge;
            activeState.pendingMascotAnim = { type: 'enterJump', startEdge: entryEdge };
            if (isHostIframeReady()) {
              beginInitialStepSequence(entryEdge);
            } else {
              activeState.waitingForIframeLoad = true;
              renderControlsState();
              renderBubbleContent();
              renderListPopover();
              positionHighlightAndBubble();
            }
          } else {
            goToPiece(0, false);
          }
        } else {
          renderControlsState();
          renderBubbleContent();
          positionHighlightAndBubble();
        }
      })
      .catch(function (err) {
        if (!activeState.open || activeState.slug !== reqSlug) return;
        activeState.loading = false;
        activeState.error = err && err.message ? err.message : 'fetch failed';
        renderControlsState();
        renderBubbleContent();
        positionHighlightAndBubble();
      });
  }

  function finishClose() {
    var closingFrame = hostFrameEl;
    var closingSlug = activeState.slug;
    var closingTitle = activeState.appTitle;
    var shouldRestorePerch = Boolean(closingFrame && !isHostWindowGone());
    activeState.open = false;
    activeState.listOpen = false;
    activeState.slug = null;
    activeState.mode = 'idle';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = null;
    activeState.holdState = null;
    activeState.launchAnim = null;
    activeState.launchTilt = 0;
    activeState.launchShadowScale = 1;
    activeState.launchGroundY = null;
    activeState.launchAirborne = false;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    activeState.pendingClose = false;
    closeAllOpenedSubWindowsNow();
    closeExternalUrlConfirmModal();
    hideCursor();
    detachIframeListeners();
    if (hostFrameEl && hostFrameEl.classList) {
      hostFrameEl.classList.remove('has-ri-tutorial');
    }
    hostFrameEl = null;
    hostWellEl = null;
    stopAnimation();
    if (mascotDockEl) mascotDockEl.hidden = false;
    if (airCanvasEl) {
      if (airCanvasCtx) airCanvasCtx.clearRect(0, 0, airCanvasEl.width, airCanvasEl.height);
      airCanvasEl.hidden = true;
    }
    if (bubbleEl) {
      bubbleEl.hidden = true;
      if (bubbleEl.parentNode) {
        bubbleEl.parentNode.removeChild(bubbleEl);
      }
    }
    if (listPopoverEl) {
      listPopoverEl.hidden = true;
      if (listPopoverEl.parentNode) {
        listPopoverEl.parentNode.removeChild(listPopoverEl);
      }
    }
    if (controlsEl) {
      controlsEl.hidden = true;
      if (controlsEl.parentNode) {
        controlsEl.parentNode.removeChild(controlsEl);
      }
    }
    if (overlayEl) {
      overlayEl.hidden = true;
      if (overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
    }
    if (shouldRestorePerch) {
      if (closingFrame.classList && closingFrame.classList.contains('is-inactive') &&
          closingSlug && root.RCRiBridge && typeof root.RCRiBridge.focusApp === 'function') {
        try { root.RCRiBridge.focusApp(closingSlug); } catch (_e) { /* ignore unregistered modal slugs */ }
      }
      if (root.RCRiDirector && typeof root.RCRiDirector.restoreWindowPerch === 'function') {
        root.RCRiDirector.restoreWindowPerch(closingFrame, closingSlug, closingTitle);
      }
    }
  }

  function beginSomersaultExit() {
    hideCursor();
    detachIframeListeners();
    measureOverlay();
    var edge = computeExitEdgeTarget();
    var dist = Math.hypot(edge.x - activeState.curX, edge.y - activeState.curY);
    var numFlips = 1;
    var duration = clampNum(0.34 + dist / 1300, 0.38, 0.56);

    activeState.mode = 'somersault';
    activeState.spinAngle = 0;
    activeState.landSquash = 0;
    activeState.enterAnim = null;
    activeState.exitAnim = {
      startX: activeState.curX,
      startY: activeState.curY,
      endX: edge.x,
      endY: edge.y,
      elapsed: 0,
      duration: duration,
      numFlips: numFlips
    };
    startAnimation();
  }

  function close(opts) {
    closeExternalUrlConfirmModal();
    if (!activeState.open) {
      finishClose();
      return;
    }
    if ((opts && opts.immediate) ||
        prefersReducedMotion() ||
        isHostWindowGone() ||
        !overlayEl ||
        typeof root.requestAnimationFrame !== 'function') {
      finishClose();
      return;
    }
    if (activeState.mode === 'somersault' || activeState.pendingClose) {
      return;
    }
    // Immediately hide tutorial UI; if a sub-window is open, close it with the mouse cursor FIRST.
    activeState.listOpen = false;
    activeState.pendingStep = null;
    activeState.pendingStepAfterTab = null;
    activeState.pendingMascotAnim = null;
    if (highlightEl) highlightEl.hidden = true;
    if (bubbleEl) bubbleEl.hidden = true;
    if (listPopoverEl) listPopoverEl.hidden = true;
    if (controlsEl) controlsEl.hidden = true;
    if (mascotDockEl) mascotDockEl.hidden = true;

    if ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener) {
      var guard = 0;
      while (guard < 16 && ((activeState.openedSubWindows && activeState.openedSubWindows.length > 0) || activeState.lastOpenedOpener)) {
        guard += 1;
        var closeTarget = resolveActiveCloseTarget();
        if (closeTarget && closeTarget.rect) {
          var endX = clampNum(Math.round(closeTarget.rect.x + closeTarget.rect.w / 2), 8, Math.max(8, activeState.overlayW - 8));
          var endY = clampNum(Math.round(closeTarget.rect.y + closeTarget.rect.h / 2), 8, Math.max(8, activeState.overlayH - 8));
          var startX = (typeof activeState.cursorX === 'number' && Number.isFinite(activeState.cursorX))
            ? activeState.cursorX
            : Math.round(activeState.overlayW * 0.5);
          var startY = (typeof activeState.cursorY === 'number' && Number.isFinite(activeState.cursorY))
            ? activeState.cursorY
            : Math.round(activeState.overlayH * 0.5);
          var cDist = Math.hypot(endX - startX, endY - startY);
          activeState.mode = 'idle';
          activeState.pendingClose = true;
          positionCursorEl(startX, startY, false);
          activeState.cursorAnim = {
            token: ++activeState.cursorActionToken,
            isCloseAction: true,
            closeTarget: closeTarget,
            phase: 'move',
            startX: startX,
            startY: startY,
            endX: endX,
            endY: endY,
            elapsed: 0,
            moveDuration: clampNum(0.22 + cDist / 1600, 0.24, 0.38),
            clickDuration: 0.16,
            holdDuration: 0.10,
            clicked: false,
            action: null
          };
          startAnimation();
          return;
        }
        closeOpenedSubWindowNow(closeTarget, false);
      }
      if (activeState.openedSubWindows) activeState.openedSubWindows.length = 0;
      activeState.lastOpenedOpener = false;
    }

    beginSomersaultExit();
  }

  function isOpen() {
    return Boolean(activeState.open);
  }

  function getActiveSlug() {
    return activeState.open ? activeState.slug : null;
  }

  var RiTutorial = Object.freeze({
    ARCH_ICON_KEYS: ARCH_ICON_KEYS,
    buildDiagramNodesFromAscii: buildDiagramNodesFromAscii,
    isSafeExternalUrl: isSafeExternalUrl,
    extractRootDomain: extractRootDomain,
    doesTypedUrlMatch: doesTypedUrlMatch,
    openExternalUrlConfirmModal: openExternalUrlConfirmModal,
    closeExternalUrlConfirmModal: closeExternalUrlConfirmModal,
    parseTutorialJson: parseTutorialJson,
    resolveTutorialUrl: resolveTutorialUrl,
    computePointerTarget: computePointerTarget,
    computeCursorPose: computeCursorPose,
    shouldDeferMascotAnim: shouldDeferMascotAnim,
    isSafeAutoClickElement: isSafeAutoClickElement,
    isPureTabElement: isPureTabElement,
    findNeededTabAction: findNeededTabAction,
    findCloseButtonInDoc: findCloseButtonInDoc,
    computeMascotSpot: computeMascotSpot,
    computeTrainingWindowPosition: computeTrainingWindowPosition,
    computeEntryJumpPose: computeEntryJumpPose,
    computeSomersaultPose: computeSomersaultPose,
    BOULDER_LAUNCH_MIN_DIST_PX: BOULDER_LAUNCH_MIN_DIST_PX,
    shouldUseBoulderLaunch: shouldUseBoulderLaunch,
    computeHoldSwingPose: computeHoldSwingPose,
    computeFlailingArmsAngles: computeFlailingArmsAngles,
    computeLaunchDuration: computeLaunchDuration,
    computeLaunchBouncePose: computeLaunchBouncePose,
    ensureAppWindowOpen: ensureAppWindowOpen,
    drawWalkingProfessorRi: drawWalkingProfessorRi,
    drawProfessorScene: drawProfessorScene,
    open: open,
    close: close,
    isOpen: isOpen,
    getActiveSlug: getActiveSlug
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiTutorial;
  }
  if (root) {
    root.RCRiTutorial = RiTutorial;
  }
})(typeof window !== 'undefined' ? window : globalThis);
