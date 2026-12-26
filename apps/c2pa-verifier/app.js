/*!
 * app.js — Content Credentials & Provenance Inspector UI controller
 * Strictly ephemeral in-memory state. Zero persistent storage or network calls.
 * Strict safe DOM rendering: textContent / createElement / createElementNS only.
 */
(function () {
  'use strict';

  const JUMBF = window.C2PA_JUMBF;
  const CBOR = window.C2PA_CBOR;
  const VERIFY = window.C2PA_VERIFY;
  const META = window.C2PA_META;
  const SANITIZER = window.C2PA_SANITIZER;
  const EXPORT = window.C2PA_EXPORT;

  // Mirrors data/trust-roots.json locally (zero network calls under connect-src 'none')
  const OFFLINE_TRUST_ROOTS = {
    schemaVersion: '1.0',
    snapshotDate: '2026-12-25',
    offlineNotice: 'Offline mode — no live OCSP/CRL revocation checks or remote trust-list fetches are performed.',
    roots: [],
  };

  const state = {
    worker: null,
    workerFailed: false,
    reqSeq: 0,
    pending: new Map(),
    ed25519Supported: false,
    currentFile: null,
    currentBuffer: null,
    currentMeta: null,
    currentReport: null,
    currentLegacyMeta: null,
    previewObjectUrl: null,
    sanitizedBuffer: null,
    sanitizedExt: '',
  };

  function $(id) { return document.getElementById(id); }

  function clearEl(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = attrs[k];
        if (k === 'className') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.indexOf('data-') === 0 || k.indexOf('aria-') === 0 || k === 'role' || k === 'type' || k === 'colSpan' || k === 'scope') {
          el.setAttribute(k, String(v));
        } else {
          el[k] = v;
        }
      }
    }
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        if (ch === null || ch === undefined) continue;
        el.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
      }
    }
    return el;
  }

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        el.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    if (text !== undefined) el.textContent = String(text);
    return el;
  }

  function formatBytes(n) {
    const num = Number(n) || 0;
    if (num < 1024) return num + ' B';
    if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB';
    return (num / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function showAlert(msg, kind) {
    const banner = $('alert-banner');
    const txt = $('alert-banner-text');
    if (!banner || !txt) return;
    banner.className = 'alert-banner' + (kind === 'ok' ? ' alert-ok' : kind === 'warn' ? ' alert-warn' : '');
    txt.textContent = String(msg || '');
    banner.classList.remove('hidden');
  }

  function hideAlert() {
    const banner = $('alert-banner');
    if (banner) banner.classList.add('hidden');
  }

  function setProgress(visible, phase, pct) {
    const wrap = $('progress-bar-wrap');
    if (!wrap) return;
    if (!visible) { wrap.classList.add('hidden'); return; }
    wrap.classList.remove('hidden');
    if ($('progress-phase')) $('progress-phase').textContent = String(phase || 'Working…');
    const clamped = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if ($('progress-pct')) $('progress-pct').textContent = clamped + '%';
    if ($('progress-fill')) $('progress-fill').style.width = clamped + '%';
  }

  function yieldMainThread() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  function downloadBlob(bytesOrString, mimeType, fileName) {
    const blob = bytesOrString instanceof Blob
      ? bytesOrString
      : new Blob([bytesOrString], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------------------------------------------------
   * Web Worker with opaque-origin main-thread fallback
   * --------------------------------------------------------- */
  function initWorker() {
    if (state.workerFailed || typeof Worker === 'undefined') return null;
    if (state.worker) return state.worker;
    try {
      const w = new Worker('worker.js');
      w.addEventListener('message', function (ev) {
        const msg = ev.data || {};
        if (msg.type === 'progress') {
          setProgress(true, msg.phase, msg.pct);
          return;
        }
        const entry = state.pending.get(msg.id);
        if (!entry) return;
        state.pending.delete(msg.id);
        if (msg.type === 'error') entry.reject(new Error(msg.error || 'Worker error'));
        else entry.resolve(msg);
      });
      w.addEventListener('error', function () {
        state.workerFailed = true;
        try { w.terminate(); } catch (_) { /* ignore */ }
        state.worker = null;
        state.pending.forEach(function (entry) {
          entry.reject(new Error('WORKER_FALLBACK'));
        });
        state.pending.clear();
      });
      state.worker = w;
      return w;
    } catch (_) {
      state.workerFailed = true;
      return null;
    }
  }

  function callWorker(payload, transfer) {
    return new Promise(function (resolve, reject) {
      const w = initWorker();
      if (!w) { reject(new Error('WORKER_FALLBACK')); return; }
      const id = ++state.reqSeq;
      payload.id = id;
      state.pending.set(id, { resolve, reject });
      try {
        w.postMessage(payload, transfer || []);
      } catch (_) {
        state.pending.delete(id);
        state.workerFailed = true;
        reject(new Error('WORKER_FALLBACK'));
      }
    });
  }

  function resetWorker() {
    if (state.worker) {
      try { state.worker.terminate(); } catch (_) { /* ignore */ }
      state.worker = null;
    }
    state.pending.clear();
  }

  async function probeCapabilities() {
    const pill = $('runtime-cap-pill');
    const hasSubtle = !!(window.crypto && window.crypto.subtle);
    if (!hasSubtle) {
      if (pill) pill.textContent = 'Web Crypto Unavailable';
      showAlert('Web Crypto API is unavailable. Serve over HTTPS or localhost to verify signatures.', 'warn');
      return;
    }
    state.ed25519Supported = await VERIFY.probeEd25519Support();
    if (pill) {
      pill.textContent = state.ed25519Supported
        ? 'Web Crypto · Ed25519 Ready'
        : 'Web Crypto · No Ed25519';
    }
  }

  /* ---------------------------------------------------------
   * Analysis Orchestration (Worker -> fallback main thread)
   * --------------------------------------------------------- */
  async function analyzeInput(input, fileMeta, customTrustRoots) {
    hideAlert();
    setProgress(true, 'Scanning container…', 10);
    const trustRoots = customTrustRoots || OFFLINE_TRUST_ROOTS;
    const isFile = input instanceof Blob;
    let bufCopy = null;

    if (!isFile) {
      bufCopy = input instanceof Uint8Array ? input : new Uint8Array(input);
    } else if (input.size <= JUMBF.DEFAULT_STREAM_THRESHOLD) {
      bufCopy = new Uint8Array(await input.arrayBuffer());
    }

    state.currentFile = isFile ? input : null;
    state.currentBuffer = bufCopy;
    state.currentMeta = fileMeta;
    state.sanitizedBuffer = null;
    if ($('btn-download-sanitized')) $('btn-download-sanitized').disabled = true;

    let resultMsg = null;
    try {
      if (isFile && input.size > JUMBF.DEFAULT_STREAM_THRESHOLD) {
        resultMsg = await callWorker({ type: 'analyze', file: input, trustRoots });
      } else if (bufCopy) {
        const clone = bufCopy.slice().buffer;
        resultMsg = await callWorker({ type: 'analyze', buffer: clone, trustRoots }, [clone]);
      }
    } catch (_) {
      resultMsg = null;
    }

    if (!resultMsg) {
      // Main-thread chunked fallback (also runs cleanly in opaque-origin sandboxed iframes)
      await yieldMainThread();
      setProgress(true, 'Scanning container (main-thread fallback)…', 25);
      let parseRes;
      let metaRes;
      if (isFile && input.size > JUMBF.DEFAULT_STREAM_THRESHOLD) {
        const head = new Uint8Array(await input.slice(0, 64).arrayBuffer());
        const fmt = JUMBF.detectFormat(head);
        if (fmt === 'isobmff') {
          parseRes = await JUMBF.scanIsobmffFromBlob(input);
          metaRes = {
            ok: true, format: 'isobmff', hasExif: false, hasGps: false, hasThumbnail: false,
            hasXmp: false, hasIptc: false, hasC2pa: !!parseRes.jumbfBytes, hasComments: false,
            exif: {}, gps: null, xmp: null, comments: [], digitalSourceTypes: [],
            rawSegments: parseRes.c2paRanges || [], warnings: ['Streaming offset-scan mode active'],
          };
        } else {
          bufCopy = new Uint8Array(await input.arrayBuffer());
          state.currentBuffer = bufCopy;
          parseRes = JUMBF.extractC2paFromBuffer(bufCopy);
          metaRes = META.extractMetadata(bufCopy, parseRes.format);
        }
      } else {
        parseRes = JUMBF.extractC2paFromBuffer(bufCopy);
        metaRes = META.extractMetadata(bufCopy, parseRes.format);
      }

      await yieldMainThread();
      setProgress(true, 'Verifying signatures & hashes…', 65);
      const report = await VERIFY.verifyAsset(isFile && !bufCopy ? input : bufCopy, parseRes, trustRoots, {
        onProgress: function (p) { setProgress(true, 'Hashing asset slices…', 65 + Math.round(p * 30)); },
      });
      resultMsg = { report, metadata: metaRes };
    }

    state.currentReport = resultMsg.report;
    state.currentLegacyMeta = resultMsg.metadata;
    setProgress(false);
    renderWorkspace();
  }

  /* ---------------------------------------------------------
   * Safe DOM Rendering
   * --------------------------------------------------------- */
  function clearPreviewUrl() {
    if (state.previewObjectUrl) {
      try { URL.revokeObjectURL(state.previewObjectUrl); } catch (_) { /* ignore */ }
      state.previewObjectUrl = null;
    }
  }

  function renderPreview() {
    clearPreviewUrl();
    const img = $('media-preview-img');
    const ph = $('media-preview-placeholder');
    if (!img || !ph) return;
    img.classList.add('hidden');
    ph.classList.add('hidden');

    const fmt = (state.currentReport && state.currentReport.format) || 'unknown';
    if (fmt === 'jpeg' || fmt === 'png' || fmt === 'webp') {
      const mime = fmt === 'jpeg' ? 'image/jpeg' : fmt === 'png' ? 'image/png' : 'image/webp';
      if (state.currentBuffer) {
        state.previewObjectUrl = URL.createObjectURL(new Blob([state.currentBuffer], { type: mime }));
        img.src = state.previewObjectUrl;
        img.classList.remove('hidden');
        return;
      }
    }
    ph.textContent = fmt.toUpperCase() + ' FILE';
    ph.classList.remove('hidden');
  }

  function renderWorkspace() {
    const report = state.currentReport;
    const meta = state.currentLegacyMeta;
    const fm = state.currentMeta || { name: 'file', size: report.fileSize };

    $('upload-section').classList.add('hidden');
    $('workspace-section').classList.remove('hidden');
    $('file-status-bar').classList.remove('hidden');
    $('file-meta-text').textContent = fm.name + ' · ' + formatBytes(report.fileSize) + ' · ' + String(report.format || 'unknown').toUpperCase();

    renderPreview();

    // Verdict banner (distinct visual state per verdict)
    const vb = $('verdict-banner');
    let cls = 'verdict-neutral';
    if (report.verdict === VERIFY.VERDICT.VERIFIED_TRUSTED) cls = 'verdict-trusted';
    else if (report.verdict === VERIFY.VERDICT.CRYPTO_VALID_UNTRUSTED || report.verdict === VERIFY.VERDICT.UNSUPPORTED_ALG) cls = 'verdict-untrusted';
    else if (report.verdict === VERIFY.VERDICT.INVALID_TAMPERED) cls = 'verdict-invalid';
    vb.className = 'verdict-banner ' + cls;

    $('verdict-eyebrow').textContent = report.c2paPresent ? 'C2PA PROVENANCE VERDICT' : 'C2PA SCAN RESULT';
    $('verdict-title').textContent = report.verdictLabel || report.verdict;
    $('verdict-summary').textContent = report.verdictSummary || '';

    // KPI grid
    const kpi = $('kpi-grid');
    clearEl(kpi);
    const items = [
      ['Format', String(report.format || 'unknown').toUpperCase()],
      ['Signature', report.signatureValid === true ? 'Valid' : report.signatureValid === false ? 'Invalid' : (report.algSupported === false ? 'Unsupported Alg' : 'None')],
      ['Asset Hash', report.hashValid === true ? 'Match' : report.hashValid === false ? 'Mismatch' : 'N/A'],
      ['Trust Root', report.trust && report.trust.trusted ? (report.trust.matchedRoot.name || 'Trusted') : (report.c2paPresent ? 'Untrusted / Offline' : 'N/A')],
    ];
    for (let i = 0; i < items.length; i++) {
      kpi.appendChild(h('div', { className: 'kpi-card' }, [
        h('div', { className: 'kpi-label', text: items[i][0] }),
        h('div', { className: 'kpi-value', text: items[i][1] }),
      ]));
    }

    $('tab-count-certs').textContent = String((report.certificates || []).length);
    $('certs-snapshot-note').textContent =
      'Trust snapshot: ' + (report.trust ? report.trust.snapshotDate : 'unknown') +
      ' — ' + (report.trust ? report.trust.offlineNote : 'No live OCSP/CRL checks.');

    renderTimeline(report, meta);
    renderManifests(report);
    renderCerts(report);
    renderHashes(report);
    renderMetadata(meta);

    // Reset sanitizer output
    const sanOut = $('san-result-container');
    clearEl(sanOut);
    sanOut.appendChild(h('p', { className: 'muted-text', text: 'Click Preview Sanitized Copy to strip selected metadata losslessly and verify remaining bytes.' }));
  }

  function renderTimeline(report, meta) {
    const svgWrap = $('timeline-svg-wrap');
    const list = $('timeline-list');
    clearEl(svgWrap);
    clearEl(list);

    const nodes = [];
    const tl = report.timeline || {};
    if (Array.isArray(tl.ingredients)) {
      for (let i = 0; i < tl.ingredients.length; i++) {
        nodes.push({ kind: 'INGREDIENT', label: tl.ingredients[i].title || 'Ingredient', detail: tl.ingredients[i].relationship || '', style: 'default' });
      }
    }
    if (Array.isArray(tl.actions)) {
      for (let i = 0; i < tl.actions.length; i++) {
        const a = tl.actions[i];
        nodes.push({
          kind: a.isAiGenerated ? 'AI DISCLOSURE' : 'ACTION',
          label: a.action,
          detail: [a.softwareAgent, a.digitalSourceType].filter(Boolean).join(' · '),
          style: a.isAiGenerated ? 'ai' : 'default',
        });
      }
    }
    if (!report.c2paPresent && meta && meta.digitalSourceTypes && meta.digitalSourceTypes.length > 0) {
      for (let i = 0; i < meta.digitalSourceTypes.length; i++) {
        nodes.push({ kind: 'LEGACY XMP/IPTC', label: meta.digitalSourceTypes[i], detail: 'No C2PA signature binding this claim', style: 'ai' });
      }
    }
    if (report.activeManifest) {
      nodes.push({ kind: 'MANIFEST', label: report.activeManifest.label || 'Active Manifest', detail: tl.claimGenerator || '', style: 'default' });
    }
    if (tl.signer) {
      nodes.push({ kind: tl.signer.trusted ? 'TRUSTED SIGNER' : 'UNTRUSTED SIGNER', label: tl.signer.subjectCN || 'Signer', detail: tl.signer.selfSigned ? 'Self-signed' : ('Issuer: ' + (tl.signer.issuerCN || '?')), style: tl.signer.trusted ? 'signer' : 'default' });
    }

    if (nodes.length === 0) {
      svgWrap.appendChild(h('p', { className: 'muted-text', text: 'No provenance timeline nodes found in this file.' }));
      return;
    }

    // Build SVG timeline safely via createElementNS
    const boxW = 190;
    const gap = 36;
    const totalW = nodes.length * boxW + (nodes.length - 1) * gap + 24;
    const svg = svgEl('svg', { width: totalW, height: 108, viewBox: '0 0 ' + totalW + ' 108', role: 'img', 'aria-label': 'Provenance timeline diagram' });

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const x = 12 + i * (boxW + gap);
      const stroke = n.style === 'ai' ? '#e63946' : (n.style === 'signer' ? '#1b6e4a' : '#1d3557');
      const fill = n.style === 'ai' ? '#fbe9eb' : (n.style === 'signer' ? '#e7f4ee' : '#f5ebd9');

      svg.appendChild(svgEl('rect', { x, y: 14, width: boxW, height: 78, fill, stroke, 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: x + 10, y: 34, fill: stroke, 'font-size': 10, 'font-family': 'IBM Plex Mono, monospace', 'font-weight': 700 }, n.kind));
      const shortLabel = n.label.length > 24 ? n.label.slice(0, 23) + '…' : n.label;
      svg.appendChild(svgEl('text', { x: x + 10, y: 56, fill: '#1d3557', 'font-size': 12, 'font-family': 'Space Grotesk, sans-serif', 'font-weight': 700 }, shortLabel));
      const shortDetail = (n.detail || '').length > 28 ? n.detail.slice(0, 27) + '…' : (n.detail || '');
      svg.appendChild(svgEl('text', { x: x + 10, y: 76, fill: '#457b9d', 'font-size': 10, 'font-family': 'Inter, sans-serif' }, shortDetail));

      if (i < nodes.length - 1) {
        const ax1 = x + boxW;
        const ax2 = ax1 + gap;
        svg.appendChild(svgEl('line', { x1: ax1, y1: 53, x2: ax2 - 6, y2: 53, stroke: '#1d3557', 'stroke-width': 2 }));
        svg.appendChild(svgEl('polygon', { points: (ax2 - 8) + ',47 ' + ax2 + ',53 ' + (ax2 - 8) + ',59', fill: '#1d3557' }));
      }
    }
    svgWrap.appendChild(svg);

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      list.appendChild(h('div', { className: 'timeline-item' + (n.style === 'ai' ? ' is-ai' : n.style === 'signer' ? ' is-signer' : '') }, [
        h('div', { className: 'timeline-item-title', text: n.kind + ' — ' + n.label }),
        n.detail ? h('div', { className: 'timeline-item-meta', text: n.detail }) : null,
      ]));
    }

    // Warnings & errors
    const allDiag = (report.errors || []).concat(report.warnings || []);
    const wCard = $('warnings-card');
    const wList = $('warnings-list');
    clearEl(wList);
    if (allDiag.length > 0) {
      wCard.classList.remove('hidden');
      for (let i = 0; i < allDiag.length; i++) {
        wList.appendChild(h('li', { text: String(allDiag[i]) }));
      }
    } else {
      wCard.classList.add('hidden');
    }
  }

  function renderManifests(report) {
    const container = $('manifests-container');
    clearEl(container);
    if (!report.manifests || report.manifests.length === 0) {
      container.appendChild(h('p', { className: 'muted-text', text: 'No C2PA manifests present in this file.' }));
      return;
    }
    for (let i = 0; i < report.manifests.length; i++) {
      const m = report.manifests[i];
      const block = h('div', { className: 'manifest-block' }, [
        h('h3', { text: 'Manifest #' + (i + 1) + ': ' + m.label }),
      ]);
      if (m.claim) {
        block.appendChild(h('div', { className: 'assertion-box' }, [
          h('div', { className: 'kpi-label', text: 'c2pa.claim' }),
          h('pre', { className: 'json-pre', text: JSON.stringify(m.claim, null, 2) }),
        ]));
      }
      for (let a = 0; a < m.assertions.length; a++) {
        const asrt = m.assertions[a];
        block.appendChild(h('div', { className: 'assertion-box' }, [
          h('div', { className: 'kpi-label', text: asrt.label + (asrt.contentType ? ' (' + asrt.contentType + ')' : '') }),
          h('pre', { className: 'json-pre', text: JSON.stringify(asrt.data, null, 2) }),
        ]));
      }
      container.appendChild(block);
    }
  }

  function renderCerts(report) {
    const container = $('certs-container');
    clearEl(container);
    const certs = report.certificates || [];
    if (certs.length === 0) {
      container.appendChild(h('p', { className: 'muted-text', text: 'No X.509 signing certificates found.' }));
      return;
    }
    for (let i = 0; i < certs.length; i++) {
      const c = certs[i];
      const table = h('table', { className: 'kv-table' });
      const rows = [
        ['Subject', c.subjectString || c.subjectCN],
        ['Issuer', c.issuerString || c.issuerCN],
        ['Self-Signed', c.isSelfSigned ? 'Yes (not trusted unless explicitly pinned)' : 'No'],
        ['Valid From', c.notBefore || 'Unknown'],
        ['Valid To', (c.notAfter || 'Unknown') + (c.expired ? ' (EXPIRED)' : '')],
        ['Public Key', c.publicKeyAlg],
        ['Signature Alg', c.signatureAlgName],
        ['Serial (hex)', c.serialHex],
        ['SHA-256 Fingerprint', c.fingerprintSha256],
      ];
      const tbody = h('tbody');
      for (let r = 0; r < rows.length; r++) {
        tbody.appendChild(h('tr', null, [
          h('th', { scope: 'row', text: rows[r][0] }),
          h('td', { className: r >= 7 ? 'mono' : '', text: String(rows[r][1] || '') }),
        ]));
      }
      table.appendChild(tbody);
      container.appendChild(h('div', { className: 'cert-card' }, [
        h('h3', { text: 'Certificate #' + i + ': ' + c.subjectCN }),
        table,
      ]));
    }
  }

  function renderHashes(report) {
    const container = $('hash-container');
    clearEl(container);
    const hc = report.hashCheck;
    if (!hc) {
      container.appendChild(h('p', { className: 'muted-text', text: 'No c2pa.hash.data assertion available.' }));
      return;
    }
    const tbody = h('tbody');
    tbody.appendChild(h('tr', null, [h('th', { text: 'Algorithm' }), h('td', { className: 'mono', text: hc.alg })]));
    tbody.appendChild(h('tr', null, [
      h('th', { text: 'Result' }),
      h('td', { className: hc.match ? 'hash-match' : 'hash-mismatch', text: hc.match ? 'MATCH — asset bytes match signed hash' : 'MISMATCH — asset bytes differ from signed hash' }),
    ]));
    tbody.appendChild(h('tr', null, [h('th', { text: 'Expected Digest' }), h('td', { className: 'mono', text: hc.expectedHex })]));
    tbody.appendChild(h('tr', null, [h('th', { text: 'Computed Digest' }), h('td', { className: 'mono', text: hc.actualHex })]));
    container.appendChild(h('table', { className: 'kv-table' }, [tbody]));

    const excl = hc.mergedExclusions || [];
    container.appendChild(h('h3', { text: 'Excluded Byte Ranges (' + excl.length + ')', style: 'margin:1rem 0 0.5rem;font-size:0.9rem;' }));
    if (excl.length === 0) {
      container.appendChild(h('p', { className: 'muted-text', text: 'No exclusion ranges specified.' }));
      return;
    }
    const eBody = h('tbody');
    for (let i = 0; i < excl.length; i++) {
      eBody.appendChild(h('tr', null, [
        h('td', { className: 'mono', text: '#' + i }),
        h('td', { className: 'mono', text: String(excl[i].start) }),
        h('td', { className: 'mono', text: String(excl[i].length) }),
        h('td', { className: 'mono', text: String(excl[i].end) }),
      ]));
    }
    container.appendChild(h('table', { className: 'kv-table' }, [
      h('thead', null, [h('tr', null, [h('th', { text: 'Range' }), h('th', { text: 'Start Offset' }), h('th', { text: 'Length' }), h('th', { text: 'End Offset' })])]),
      eBody,
    ]));
  }

  function renderMetadata(meta) {
    const container = $('metadata-container');
    clearEl(container);
    if (!meta) {
      container.appendChild(h('p', { className: 'muted-text', text: 'No legacy metadata parsed.' }));
      return;
    }
    const tbody = h('tbody');
    const summaryRows = [
      ['EXIF', meta.hasExif ? 'Present' : 'None'],
      ['GPS Location', meta.hasGps && meta.gps ? (meta.gps.latitude + ', ' + meta.gps.longitude + (meta.gps.altitude !== null ? ' (alt ' + meta.gps.altitude + 'm)' : '')) : 'None'],
      ['Embedded EXIF Thumbnail', meta.hasThumbnail ? 'Present (IFD1 — stripped by sanitizer)' : 'None'],
      ['XMP', meta.hasXmp ? 'Present' : 'None'],
      ['IPTC / Photoshop', meta.hasIptc ? 'Present' : 'None'],
      ['Comments / Text Chunks', meta.hasComments ? String((meta.comments || []).length) + ' found' : 'None'],
      ['IPTC DigitalSourceType', (meta.digitalSourceTypes && meta.digitalSourceTypes.length > 0) ? meta.digitalSourceTypes.join(', ') : 'None'],
    ];
    for (let i = 0; i < summaryRows.length; i++) {
      tbody.appendChild(h('tr', null, [
        h('th', { scope: 'row', text: summaryRows[i][0] }),
        h('td', { text: summaryRows[i][1] }),
      ]));
    }
    container.appendChild(h('table', { className: 'kv-table' }, [tbody]));

    const exifKeys = Object.keys(meta.exif || {});
    if (exifKeys.length > 0) {
      container.appendChild(h('h3', { text: 'EXIF Tags', style: 'margin:1rem 0 0.5rem;font-size:0.9rem;' }));
      const eBody = h('tbody');
      for (let i = 0; i < exifKeys.length; i++) {
        eBody.appendChild(h('tr', null, [
          h('th', { text: exifKeys[i] }),
          h('td', { text: String(meta.exif[exifKeys[i]]) }),
        ]));
      }
      container.appendChild(h('table', { className: 'kv-table' }, [eBody]));
    }

    if (meta.xmp && meta.xmp.fields && Object.keys(meta.xmp.fields).length > 0) {
      container.appendChild(h('h3', { text: 'XMP Fields', style: 'margin:1rem 0 0.5rem;font-size:0.9rem;' }));
      container.appendChild(h('pre', { className: 'json-pre', text: JSON.stringify(meta.xmp.fields, null, 2) }));
    }

    if (Array.isArray(meta.comments) && meta.comments.length > 0) {
      container.appendChild(h('h3', { text: 'Comments / Text', style: 'margin:1rem 0 0.5rem;font-size:0.9rem;' }));
      container.appendChild(h('pre', { className: 'json-pre', text: meta.comments.join('\n---\n') }));
    }
  }

  function runSanitizePreview() {
    if (!state.currentBuffer) {
      showAlert('Lossless byte-level sanitization requires a file under 256 MB loaded in memory.', 'warn');
      return;
    }
    const opts = {
      stripC2pa: $('opt-strip-c2pa').checked,
      stripExif: $('opt-strip-exif').checked,
      stripXmp: $('opt-strip-xmp').checked,
      stripIptc: $('opt-strip-iptc').checked,
      stripComments: $('opt-strip-comments').checked,
    };
    const res = SANITIZER.sanitizeBuffer(state.currentBuffer, opts);
    const out = $('san-result-container');
    clearEl(out);

    if (!res.cleanBytes) {
      out.appendChild(h('p', { className: 'hash-mismatch', text: res.error || 'Sanitization failed.' }));
      $('btn-download-sanitized').disabled = true;
      return;
    }

    state.sanitizedBuffer = res.cleanBytes;
    const fmt = res.format;
    state.sanitizedExt = fmt === 'jpeg' ? '.jpg' : fmt === 'png' ? '.png' : fmt === 'webp' ? '.webp' : '.mp4';
    $('btn-download-sanitized').disabled = false;

    const tbody = h('tbody');
    tbody.appendChild(h('tr', null, [h('th', { text: 'Original Size' }), h('td', { className: 'mono', text: formatBytes(res.originalSize) + ' (' + res.originalSize + ' B)' })]));
    tbody.appendChild(h('tr', null, [h('th', { text: 'Sanitized Size' }), h('td', { className: 'mono', text: formatBytes(res.sanitizedSize) + ' (' + res.sanitizedSize + ' B)' })]));
    tbody.appendChild(h('tr', null, [h('th', { text: 'Bytes Removed' }), h('td', { className: 'mono', text: formatBytes(res.bytesRemoved) + ' (' + res.bytesRemoved + ' B)' })]));
    tbody.appendChild(h('tr', null, [h('th', { text: 'Post-Strip Validation' }), h('td', { className: res.containerValid ? 'hash-match' : 'hash-mismatch', text: res.containerValid ? 'PASS — container valid & targeted metadata removed' : 'CHECK WARNINGS' })]));
    out.appendChild(h('table', { className: 'kv-table' }, [tbody]));

    if (res.removedItems && res.removedItems.length > 0) {
      out.appendChild(h('h3', { text: 'Removed Segments (' + res.removedItems.length + ')', style: 'margin:0.85rem 0 0.4rem;font-size:0.86rem;' }));
      const ul = h('ul', { className: 'diag-list' });
      for (let i = 0; i < res.removedItems.length; i++) {
        ul.appendChild(h('li', { text: res.removedItems[i].label + ' (' + res.removedItems[i].bytes + ' B @ offset ' + res.removedItems[i].offset + ')' }));
      }
      out.appendChild(ul);
    } else {
      out.appendChild(h('p', { className: 'muted-text', style: 'margin-top:0.75rem;', text: 'No matching metadata segments found to remove.' }));
    }
  }

  function clearFile() {
    clearPreviewUrl();
    resetWorker();
    state.currentFile = null;
    state.currentBuffer = null;
    state.currentMeta = null;
    state.currentReport = null;
    state.currentLegacyMeta = null;
    state.sanitizedBuffer = null;
    $('media-file-input').value = '';
    $('btn-download-sanitized').disabled = true;
    $('file-status-bar').classList.add('hidden');
    $('workspace-section').classList.add('hidden');
    $('upload-section').classList.remove('hidden');
    hideAlert();
  }

  /* ---------------------------------------------------------
   * Live Synthetic Sample Builder (Real Web Crypto ECDSA P-256!)
   * --------------------------------------------------------- */
  function derLen(n) {
    if (n < 128) return new Uint8Array([n]);
    if (n < 256) return new Uint8Array([0x81, n]);
    return new Uint8Array([0x82, (n >> 8) & 0xff, n & 0xff]);
  }
  function derTlv(tag, body) {
    const l = derLen(body.length);
    const out = new Uint8Array(1 + l.length + body.length);
    out[0] = tag; out.set(l, 1); out.set(body, 1 + l.length);
    return out;
  }
  function derCat(list) { return JUMBF.concatBytes(list); }
  function derName(cn, org) {
    const te = new TextEncoder();
    const rdns = [
      derTlv(0x31, derTlv(0x30, derCat([derTlv(0x06, new Uint8Array([0x55, 0x04, 0x03])), derTlv(0x0c, te.encode(cn))]))),
      derTlv(0x31, derTlv(0x30, derCat([derTlv(0x06, new Uint8Array([0x55, 0x04, 0x0a])), derTlv(0x0c, te.encode(org))]))),
    ];
    return derTlv(0x30, derCat(rdns));
  }
  function rawSigToDer(raw) {
    function intPart(b) {
      let s = 0;
      while (s < b.length - 1 && b[s] === 0) s++;
      let sl = b.subarray(s);
      if (sl[0] & 0x80) {
        const p = new Uint8Array(sl.length + 1);
        p.set(sl, 1); sl = p;
      }
      return derTlv(0x02, sl);
    }
    const half = raw.length / 2;
    return derTlv(0x30, derCat([intPart(raw.subarray(0, half)), intPart(raw.subarray(half))]));
  }
  function utcTimeBytes(d) {
    const pad = function (x) { return String(x).padStart(2, '0'); };
    const s = String(d.getUTCFullYear()).slice(-2) + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) +
      pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z';
    return derTlv(0x17, new TextEncoder().encode(s));
  }

  async function buildSelfSignedEcCert(keyPair, cn, org) {
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
    const sigAlg = derTlv(0x30, derTlv(0x06, new Uint8Array([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02])));
    const now = new Date();
    const start = new Date(now.getTime() - 86400000);
    const end = new Date(now.getTime() + 365 * 86400000);
    const name = derName(cn, org);
    const tbs = derTlv(0x30, derCat([
      derTlv(0xa0, derTlv(0x02, new Uint8Array([2]))), // v3
      derTlv(0x02, new Uint8Array([0x01, 0x2a, 0x3f])),
      sigAlg, name,
      derTlv(0x30, derCat([utcTimeBytes(start), utcTimeBytes(end)])),
      name, spki,
    ]));
    const rawSig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, tbs));
    const derSig = rawSigToDer(rawSig);
    const bitStr = new Uint8Array(1 + derSig.length);
    bitStr.set(derSig, 1);
    return derTlv(0x30, derCat([tbs, sigAlg, derTlv(0x03, bitStr)]));
  }

  function makeBox(type, payload) {
    const out = new Uint8Array(8 + payload.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, out.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    return out;
  }
  function makeJumd(uuidHex, label) {
    const uuid = VERIFY.hexToBytes(uuidHex);
    const lbl = label ? new TextEncoder().encode(label) : null;
    const len = 17 + (lbl ? lbl.length + 1 : 0);
    const p = new Uint8Array(len);
    p.set(uuid, 0);
    p[16] = lbl ? 0x03 : 0x01;
    if (lbl) p.set(lbl, 17);
    return makeBox('jumd', p);
  }
  function makeExifApp1(make, model, software, lat, lon) {
    const te = new TextEncoder();
    const mk = te.encode(make + '\0');
    const md = te.encode(model + '\0');
    const sw = te.encode(software + '\0');
    const extraStart = 8 + 2 + 5 * 12 + 4;
    const gpsIfdOff = extraStart + mk.length + md.length + sw.length;
    const gpsDataOff = gpsIfdOff + 2 + 4 * 12 + 4;
    const tiff = new Uint8Array(gpsDataOff + 48);
    const dv = new DataView(tiff.buffer);
    tiff[0] = 0x49; tiff[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true);
    let p = 8;
    dv.setUint16(p, 5, true); p += 2;
    const wrEnt = function (tag, type, cnt, val) { dv.setUint16(p, tag, true); dv.setUint16(p + 2, type, true); dv.setUint32(p + 4, cnt, true); dv.setUint32(p + 8, val, true); p += 12; };
    wrEnt(0x010f, 2, mk.length, extraStart);
    wrEnt(0x0110, 2, md.length, extraStart + mk.length);
    wrEnt(0x0131, 2, sw.length, extraStart + mk.length + md.length);
    wrEnt(0x8825, 4, 1, gpsIfdOff);
    wrEnt(0x0112, 3, 1, 1);
    dv.setUint32(p, 0, true);
    tiff.set(mk, extraStart);
    tiff.set(md, extraStart + mk.length);
    tiff.set(sw, extraStart + mk.length + md.length);
    // GPS IFD
    let g = gpsIfdOff;
    dv.setUint16(g, 4, true); g += 2;
    const wrG = function (tag, type, cnt, val) { dv.setUint16(g, tag, true); dv.setUint16(g + 2, type, true); dv.setUint32(g + 4, cnt, true); dv.setUint32(g + 8, val, true); g += 12; };
    wrG(1, 2, 2, lat >= 0 ? 0x4e : 0x53);
    wrG(2, 5, 3, gpsDataOff);
    wrG(3, 2, 2, lon >= 0 ? 0x45 : 0x57);
    wrG(4, 5, 3, gpsDataOff + 24);
    const writeDms = function (off, val) {
      const a = Math.abs(val);
      const d = Math.floor(a);
      const m = Math.floor((a - d) * 60);
      const s = Math.round(((a - d) * 60 - m) * 60 * 100);
      dv.setUint32(off, d, true); dv.setUint32(off + 4, 1, true);
      dv.setUint32(off + 8, m, true); dv.setUint32(off + 12, 1, true);
      dv.setUint32(off + 16, s, true); dv.setUint32(off + 20, 100, true);
    };
    writeDms(gpsDataOff, lat);
    writeDms(gpsDataOff + 24, lon);
    const exifHdr = te.encode('Exif\0\0');
    const segLen = 2 + exifHdr.length + tiff.length;
    const out = new Uint8Array(2 + segLen);
    out[0] = 0xff; out[1] = 0xe1;
    out[2] = (segLen >> 8) & 0xff; out[3] = segLen & 0xff;
    out.set(exifHdr, 4); out.set(tiff, 4 + exifHdr.length);
    return out;
  }

  function makeApp11(jumbfBytes) {
    const segLen = 2 + 8 + jumbfBytes.length;
    const out = new Uint8Array(2 + segLen);
    const dv = new DataView(out.buffer);
    out[0] = 0xff; out[1] = 0xeb;
    dv.setUint16(2, segLen, false);
    out[4] = 0x4a; out[5] = 0x50; // "JP"
    dv.setUint16(6, 1, false); // En = 1
    dv.setUint32(8, 1, false); // Z = 1
    out.set(jumbfBytes, 12);
    return out;
  }

  function makePngChunk(type, payload) {
    const out = new Uint8Array(12 + payload.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, payload.length, false);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    dv.setUint32(8 + payload.length, JUMBF.crc32(out, 4, 4 + payload.length), false);
    return out;
  }

  async function buildMinimalRaster(format, bgHex, labelText) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 320, 200);
    ctx.strokeStyle = '#fdf8f0';
    ctx.lineWidth = 4;
    ctx.strokeRect(12, 12, 296, 176);
    ctx.fillStyle = '#fdf8f0';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(labelText, 28, 96);
    ctx.font = '12px monospace';
    ctx.fillText('SYNTHETIC C2PA SAMPLE · LOCAL', 28, 124);
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise(function (resolve) { canvas.toBlob(resolve, mime, 0.9); });
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function buildSignedManifestJumbf(keyPair, certDer, actions, generator, assetHashBytes, exclusions, claimLabel) {
    const hashMap = new Map([
      ['alg', 'sha256'],
      ['hash', assetHashBytes],
      ['exclusions', exclusions.map(function (e) { return new Map([['start', e.start], ['length', e.length]]); })],
    ]);
    const actMap = new Map([
      ['actions', actions.map(function (a) {
        const m = new Map([['action', a.action]]);
        if (a.softwareAgent) m.set('softwareAgent', a.softwareAgent);
        if (a.digitalSourceType) m.set('digitalSourceType', a.digitalSourceType);
        return m;
      })],
    ]);
    const hashAsrt = makeBox('jumb', derCat([makeJumd('63626f7200110010800000aa00389b71', 'c2pa.hash.data'), makeBox('cbor', CBOR.encode(hashMap))]));
    const actAsrt = makeBox('jumb', derCat([makeJumd('63626f7200110010800000aa00389b71', 'c2pa.actions'), makeBox('cbor', CBOR.encode(actMap))]));
    const asrtStore = makeBox('jumb', derCat([makeJumd('6332617300110010800000aa00389b71', 'c2pa.assertions'), hashAsrt, actAsrt]));

    const claimBytes = CBOR.encode(new Map([
      ['claim_generator', generator],
      ['dc:format', claimLabel],
      ['alg', 'sha256'],
    ]));
    const claimBox = makeBox('jumb', derCat([makeJumd('6332636c00110010800000aa00389b71', 'c2pa.claim'), makeBox('cbor', claimBytes)]));

    const prot = CBOR.encode(new Map([[1, -7]]));
    const sigInput = CBOR.buildSigStructure(prot, claimBytes, new Uint8Array(0));
    const sigRaw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, sigInput));
    const unprot = new Map([[33, [certDer]]]);
    const cose = CBOR.encode(new CBOR.CborTag(18, [prot, unprot, null, sigRaw]));
    const sigBox = makeBox('jumb', derCat([makeJumd('6332637300110010800000aa00389b71', 'c2pa.signature'), makeBox('cbor', cose)]));

    const manifest = makeBox('jumb', derCat([makeJumd('63326d6100110010800000aa00389b71', 'urn:uuid:carn-si-demo-manifest'), asrtStore, claimBox, sigBox]));
    return makeBox('jumb', derCat([makeJumd('6332706100110010800000aa00389b71', 'c2pa'), manifest]));
  }

  async function loadSyntheticSample(kind) {
    try {
      setProgress(true, 'Generating synthetic sample…', 20);
      if (kind === 'no-manifest') {
        const base = await buildMinimalRaster('jpeg', '#457b9d', 'Clean File + EXIF');
        const exif = makeExifApp1('DemoCam', 'Model X1', 'Firmware 2.1', 37.7749, -122.4194);
        const xmpStr = '<?xpacket?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description xmp:CreatorTool="DemoPhoto Studio" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture"/></rdf:RDF></x:xmpmeta>';
        const xmpHdr = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0' + xmpStr);
        const xmpSeg = new Uint8Array(4 + xmpHdr.length);
        xmpSeg[0] = 0xff; xmpSeg[1] = 0xe1;
        xmpSeg[2] = ((2 + xmpHdr.length) >> 8) & 0xff; xmpSeg[3] = (2 + xmpHdr.length) & 0xff;
        xmpSeg.set(xmpHdr, 4);
        const fileBytes = derCat([base.subarray(0, 2), exif, xmpSeg, base.subarray(2)]);
        await analyzeInput(fileBytes, { name: 'sample-no-manifest.jpg', size: fileBytes.length, type: 'image/jpeg' });
        return;
      }

      const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

      if (kind === 'ai-generated') {
        const certDer = await buildSelfSignedEcCert(keyPair, 'Demo AI Generator (Self-Signed)', 'Synthetic Lab');
        const base = await buildMinimalRaster('png', '#9a5b00', 'AI-Generated Sample');
        const ihdrEnd = 8 + 25; // signature + IHDR
        const hashBytes = (await VERIFY.computeExcludedDigest(base, [], 'sha256')).digestBytes;
        const placeholderJumbf = await buildSignedManifestJumbf(
          keyPair, certDer,
          [{ action: 'c2pa.created', softwareAgent: 'SynthDiffusion 4.0', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' }],
          'SynthDiffusion/4.0',
          hashBytes, [{ start: ihdrEnd, length: 0x1000 }], 'image/png'
        );
        let phLen = makePngChunk('caBX', placeholderJumbf).length;
        let realJumbf = await buildSignedManifestJumbf(
          keyPair, certDer,
          [{ action: 'c2pa.created', softwareAgent: 'SynthDiffusion 4.0', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' }],
          'SynthDiffusion/4.0',
          hashBytes, [{ start: ihdrEnd, length: phLen }], 'image/png'
        );
        let chunk = makePngChunk('caBX', realJumbf);
        if (chunk.length !== phLen) {
          phLen = chunk.length;
          realJumbf = await buildSignedManifestJumbf(
            keyPair, certDer,
            [{ action: 'c2pa.created', softwareAgent: 'SynthDiffusion 4.0', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia' }],
            'SynthDiffusion/4.0',
            hashBytes, [{ start: ihdrEnd, length: phLen }], 'image/png'
          );
          chunk = makePngChunk('caBX', realJumbf);
        }
        const fileBytes = derCat([base.subarray(0, ihdrEnd), chunk, base.subarray(ihdrEnd)]);
        await analyzeInput(fileBytes, { name: 'sample-ai-generated.png', size: fileBytes.length, type: 'image/png' });
        return;
      }

      const isTampered = kind === 'tampered';
      const cn = isTampered ? 'Demo Camera Signer' : 'Demo Camera (Synthetic Root)';
      const certDer = await buildSelfSignedEcCert(keyPair, cn, 'carn.si Synthetic Demo');
      const base = await buildMinimalRaster('jpeg', isTampered ? '#e63946' : '#1b6e4a', isTampered ? 'Tampered Sample' : 'Valid Camera Shot');
      const exif = makeExifApp1('DemoCam', 'M2026', 'DemoOS 1.0', 40.7128, -74.006);
      const insertAt = 2 + exif.length;
      const baseWithExif = derCat([base.subarray(0, 2), exif, base.subarray(2)]);

      const hashBytes = (await VERIFY.computeExcludedDigest(baseWithExif, [], 'sha256')).digestBytes;
      const phJumbf = await buildSignedManifestJumbf(
        keyPair, certDer,
        [{ action: 'c2pa.created', softwareAgent: 'DemoCam M2026', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture' }],
        'DemoCam/1.0',
        hashBytes, [{ start: insertAt, length: 0x1000 }], 'image/jpeg'
      );
      let phSegLen = makeApp11(phJumbf).length;
      let realJumbf = await buildSignedManifestJumbf(
        keyPair, certDer,
        [{ action: 'c2pa.created', softwareAgent: 'DemoCam M2026', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture' }],
        'DemoCam/1.0',
        hashBytes, [{ start: insertAt, length: phSegLen }], 'image/jpeg'
      );
      let app11 = makeApp11(realJumbf);
      if (app11.length !== phSegLen) {
        phSegLen = app11.length;
        realJumbf = await buildSignedManifestJumbf(
          keyPair, certDer,
          [{ action: 'c2pa.created', softwareAgent: 'DemoCam M2026', digitalSourceType: 'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture' }],
          'DemoCam/1.0',
          hashBytes, [{ start: insertAt, length: phSegLen }], 'image/jpeg'
        );
        app11 = makeApp11(realJumbf);
      }
      const fileBytes = derCat([baseWithExif.subarray(0, insertAt), app11, baseWithExif.subarray(insertAt)]);

      if (isTampered) {
        // Flip a byte inside the JPEG payload well after the APP11 segment
        fileBytes[fileBytes.length - 10] ^= 0xff;
        await analyzeInput(fileBytes, { name: 'sample-tampered.jpg', size: fileBytes.length, type: 'image/jpeg' });
      } else {
        const fp = await VERIFY.sha256Hex(certDer);
        const demoTrust = {
          schemaVersion: '1.0',
          snapshotDate: OFFLINE_TRUST_ROOTS.snapshotDate,
          offlineNotice: 'Synthetic demo root pinned in-memory only for this sample — not included in real-world trust-roots.json.',
          roots: [{ id: 'demo-cam', name: 'Demo Trust Anchor (Synthetic Sample Only)', organization: 'carn.si Demo', trustCategory: 'demo-synthetic', sha256: fp }],
        };
        await analyzeInput(fileBytes, { name: 'sample-valid-camera.jpg', size: fileBytes.length, type: 'image/jpeg' }, demoTrust);
      }
    } catch (err) {
      setProgress(false);
      showAlert('Failed to generate synthetic sample: ' + (err && err.message ? err.message : String(err)));
    }
  }

  /* ---------------------------------------------------------
   * Event Wiring
   * --------------------------------------------------------- */
  function bindEvents() {
    $('landing-snapshot-date').textContent = OFFLINE_TRUST_ROOTS.snapshotDate;
    $('alert-banner-close').addEventListener('click', hideAlert);

    const dropzone = $('dropzone');
    const fileInput = $('media-file-input');
    $('btn-browse-file').addEventListener('click', function (e) {
      e.stopPropagation();
      fileInput.click();
    });
    dropzone.addEventListener('click', function () { fileInput.click(); });
    dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });
    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', function () { dropzone.classList.remove('drag-over'); });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) analyzeInput(file, { name: file.name, size: file.size, type: file.type });
    });
    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (file) analyzeInput(file, { name: file.name, size: file.size, type: file.type });
    });

    const sampleBtns = document.querySelectorAll('.sample-btn');
    for (let i = 0; i < sampleBtns.length; i++) {
      sampleBtns[i].addEventListener('click', function () {
        loadSyntheticSample(this.getAttribute('data-sample'));
      });
    }

    $('btn-clear-file').addEventListener('click', clearFile);

    // Tabs
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () {
        const target = this.getAttribute('data-tab');
        for (let j = 0; j < tabBtns.length; j++) {
          const active = tabBtns[j].getAttribute('data-tab') === target;
          tabBtns[j].classList.toggle('active', active);
          tabBtns[j].setAttribute('aria-selected', active ? 'true' : 'false');
        }
        for (let k = 0; k < tabPanels.length; k++) {
          const match = tabPanels[k].id === 'panel-' + target;
          tabPanels[k].classList.toggle('active', match);
          tabPanels[k].hidden = !match;
        }
      });
    }

    // Sanitizer
    $('btn-run-sanitize').addEventListener('click', runSanitizePreview);
    $('btn-download-sanitized').addEventListener('click', function () {
      if (!state.sanitizedBuffer) return;
      const baseName = (state.currentMeta && state.currentMeta.name ? state.currentMeta.name : 'media').replace(/\.[^.]+$/, '');
      downloadBlob(state.sanitizedBuffer, 'application/octet-stream', baseName + '.sanitized' + state.sanitizedExt);
    });

    // Export
    $('btn-export-json').addEventListener('click', function () {
      if (!state.currentReport) return;
      const text = EXPORT.buildJsonReport(state.currentReport, state.currentLegacyMeta, state.currentMeta);
      const baseName = (state.currentMeta && state.currentMeta.name ? state.currentMeta.name : 'c2pa').replace(/\.[^.]+$/, '');
      downloadBlob(text, 'application/json', baseName + '.c2pa-report.json');
    });
    $('btn-export-md').addEventListener('click', function () {
      if (!state.currentReport) return;
      const text = EXPORT.buildMarkdownReport(state.currentReport, state.currentLegacyMeta, state.currentMeta);
      const baseName = (state.currentMeta && state.currentMeta.name ? state.currentMeta.name : 'c2pa').replace(/\.[^.]+$/, '');
      downloadBlob(text, 'text/markdown', baseName + '.c2pa-report.md');
    });

    probeCapabilities();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
})();
