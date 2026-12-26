/* ==========================================================================
   apps/local-media-studio/app.js
   Controller, undo/redo stack, WebGPU -> Canvas2D device.lost recovery,
   demo clip synthesizer, interactive redaction drawing, keyboard shortcuts,
   and Worker export / MediaRecorder fallback.
   Zero innerHTML. Zero persistent browser storage.
   ========================================================================== */
(function () {
  'use strict';

  const Demux = window.MediaDemuxMux;
  const Probe = window.MediaCapabilityProbe;
  const CanvasFB = window.MediaCanvasFallback;
  const WebGpu = window.MediaWebGpuFilters;
  const AudioEng = window.MediaAudioEngine;
  const Opfs = window.MediaOpfsScratch;
  const TimelineMod = window.MediaTimelineUI;

  const MAX_HISTORY = 50;

  // ---- DOM Helper (strictly safe, no innerHTML) ----
  function $(id) { return document.getElementById(id); }

  function clearEl(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function makeEl(tag, attrs, text) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        if (k === 'className') el.className = attrs[k];
        else el.setAttribute(k, attrs[k]);
      }
    }
    if (text != null) el.textContent = text;
    return el;
  }

  // ---- Application State ----
  let capabilityMatrix = null;
  let filterBackend = null;
  let activeBackendName = 'canvas2d';
  let rendererLostBannerShown = false;

  let mediaMeta = null; // { name, container, width, height, durationSec, isVfr, sizeBytes, keyframesSec }
  let sourceVideoEl = null;
  let sourceObjectUrl = null;
  let sourceBytes = null;
  let audioPcm = null; // { sampleRate, channels }
  let audioPeaks = [];
  let demoMode = false;
  let demoCanvas = null;

  let projectState = createDefaultState(10);
  let undoStack = [];
  let redoStack = [];
  let selectedRedactionId = null;
  let selectedAudioRangeId = null;

  let isPlaying = false;
  let currentTimeSec = 0;
  let rafId = null;
  let lastTickMs = 0;
  let previewAudioCtx = null;
  let previewAudioSrc = null;

  let timelineUI = null;
  let activeWorker = null;
  let activeJobId = null;
  let exportCancelled = false;
  let recordingStream = null;
  let mediaRecorderInst = null;

  // Drawing interaction state
  let drawState = null;

  function createDefaultState(durationSec) {
    return {
      trimStartSec: 0,
      trimEndSec: Math.max(0.5, durationSec || 10),
      redactions: [],
      audioRanges: [],
      crop: { x: 0, y: 0, w: 1, h: 1 },
      brightness: 1,
      contrast: 1,
      volume: 1,
      normalizeAudio: false
    };
  }

  function cloneState(s) {
    return JSON.parse(JSON.stringify(s));
  }

  function pushUndo() {
    undoStack.push(cloneState(projectState));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(cloneState(projectState));
    projectState = undoStack.pop();
    syncAfterStateChange();
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(cloneState(projectState));
    projectState = redoStack.pop();
    syncAfterStateChange();
  }

  function updateHistoryButtons() {
    $('btn-undo').disabled = undoStack.length === 0;
    $('btn-redo').disabled = redoStack.length === 0;
  }

  // ---- Banner / Notifications ----
  function showAlert(msg, kind) {
    const banner = $('alert-banner');
    banner.className = 'alert-banner alert-' + (kind || 'info');
    $('alert-banner-text').textContent = msg;
    banner.hidden = false;
  }

  function hideAlert() {
    $('alert-banner').hidden = true;
  }

  // ---- Renderer Setup (WebGPU -> Canvas 2D fallback with device.lost recovery) ----
  async function initFilterBackend() {
    const wantGpu = capabilityMatrix && capabilityMatrix.webgpu && capabilityMatrix.webgpu.available;
    if (wantGpu && WebGpu) {
      try {
        const gpuBackend = WebGpu.createWebGpuFilterBackend({
          canvas: document.createElement('canvas'),
          width: 1280,
          height: 720
        });
        gpuBackend.onDeviceLost((info) => {
          swapToCanvasFallback('GPU device lost (' + ((info && info.reason) || 'reset') + ') — seamlessly switched to Canvas 2D. All edits preserved.');
        });
        await gpuBackend.init();
        filterBackend = gpuBackend;
        activeBackendName = 'webgpu';
        updateStatusPills();
        return;
      } catch (_) {
        // transparent fallback below
      }
    }
    swapToCanvasFallback(null);
  }

  function swapToCanvasFallback(noticeMsg) {
    if (filterBackend && filterBackend.name === 'webgpu') {
      try { filterBackend.dispose(); } catch (_) { /* ignore */ }
    }
    filterBackend = CanvasFB.createCanvasFilterBackend({
      canvas: $('preview-canvas'),
      willReadFrequently: false
    });
    activeBackendName = 'canvas2d';
    updateStatusPills();
    if (noticeMsg && !rendererLostBannerShown) {
      rendererLostBannerShown = true;
      showAlert(noticeMsg, 'warn');
    }
    if (mediaMeta) renderCurrentFrame();
  }

  function updateStatusPills() {
    const pillRender = $('pill-renderer');
    if (pillRender) {
      pillRender.textContent = activeBackendName === 'webgpu' ? 'WebGPU' : 'Canvas 2D';
      pillRender.className = 'status-pill ' + (activeBackendName === 'webgpu' ? 'pill-gpu' : 'pill-cpu');
    }
    const pillEnc = $('pill-encoder');
    if (pillEnc && capabilityMatrix) {
      pillEnc.textContent = capabilityMatrix.encoderSummary || 'GIF / WAV';
    }
    const pillPriv = $('pill-privacy');
    if (pillPriv) {
      const storageLabel = capabilityMatrix && capabilityMatrix.opfs && capabilityMatrix.opfs.available
        ? 'OPFS scratch purged on close'
        : 'In-memory only — purged on close';
      pillPriv.textContent = '100% Local — ' + storageLabel;
    }
  }

  // ---- Demo Clip Generator (Zero Upload, Instant Interactive Test) ----
  function generateDemoClip() {
    demoMode = true;
    stopPlayback();
    cleanupSource();

    const width = 1280;
    const height = 720;
    const durationSec = 8;
    const sr = 48000;
    const totalSamples = durationSec * sr;
    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      // Gentle speech-like ambient tone + louder beep window at 3.5-5.0s
      const env = Math.sin(t * 2.2) * 0.5 + 0.5;
      const base = Math.sin(2 * Math.PI * 220 * t) * 0.08 * env + Math.sin(2 * Math.PI * 330 * t) * 0.04 * env;
      const loud = (t >= 3.5 && t < 5.0) ? Math.sin(2 * Math.PI * 520 * t) * 0.25 : 0;
      left[i] = base + loud;
      right[i] = base * 0.92 + loud;
    }

    audioPcm = { sampleRate: sr, channels: [left, right] };
    audioPeaks = AudioEng.buildPeaks(audioPcm.channels, 240);

    demoCanvas = document.createElement('canvas');
    demoCanvas.width = width;
    demoCanvas.height = height;

    mediaMeta = {
      name: 'demo-repro-clip.webm',
      container: 'demo',
      width,
      height,
      durationSec,
      isVfr: true,
      sizeBytes: 0,
      keyframesSec: [0, 2, 4, 6, 8]
    };

    projectState = createDefaultState(durationSec);
    // Seed one example Solid Black redaction box covering the fake secret banner
    projectState.redactions.push(CanvasFB.normalizeBox({
      id: 'demo-secret-box',
      label: 'API Key (demo)',
      x: 0.24,
      y: 0.44,
      w: 0.52,
      h: 0.14,
      startSec: 1.5,
      endSec: 6.0,
      mode: 'solid',
      strength: 18
    }));
    projectState.audioRanges.push(AudioEng.normalizeRange({
      id: 'demo-bleep-1',
      startSec: 3.5,
      endSec: 5.0,
      mode: 'mute'
    }));

    undoStack = [];
    redoStack = [];
    selectedRedactionId = 'demo-secret-box';
    selectedAudioRangeId = 'demo-bleep-1';
    currentTimeSec = 2.0;

    enterWorkspace();
    showAlert('Loaded synthetic demo recording (VFR) with a sample secret API key & audio segment. Scrub, redraw, or export immediately.', 'info');
  }

  function paintDemoFrame(tSec) {
    if (!demoCanvas) return null;
    const ctx = demoCanvas.getContext('2d');
    const w = demoCanvas.width;
    const h = demoCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#141721');
    grad.addColorStop(1, '#1d2233');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fake app window card
    ctx.fillStyle = '#222634';
    ctx.fillRect(140, 110, 1000, 500);
    ctx.fillStyle = '#2e3447';
    ctx.fillRect(140, 110, 1000, 48);

    // Window dots
    ['#f38ba8', '#f9e2af', '#a6e3a1'].forEach((c, idx) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(176 + idx * 24, 134, 7, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#cdd6f4';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('Bug Repro — Account Settings (Demo Screen Capture)', 260, 142);

    ctx.fillStyle = '#9399b2';
    ctx.font = '500 20px Inter, sans-serif';
    ctx.fillText('User email: demo.user@example.invalid', 190, 230);
    ctx.fillText('Production Token (visible 0:01.5 – 0:06.0):', 190, 290);

    // Secret box content
    ctx.fillStyle = '#11131b';
    ctx.fillRect(306, 316, 666, 100);
    ctx.strokeStyle = '#f38ba8';
    ctx.lineWidth = 2;
    ctx.strokeRect(306, 316, 666, 100);
    ctx.fillStyle = '#f9e2af';
    ctx.font = '700 32px JetBrains Mono, monospace';
    ctx.fillText('sk_demo_9f8a7b6c5d4e3f2a1b0c', 340, 378);

    // Animated timeline progress bar inside demo
    const frac = Math.max(0, Math.min(1, tSec / 8));
    ctx.fillStyle = '#313244';
    ctx.fillRect(190, 500, 900, 18);
    ctx.fillStyle = '#89b4fa';
    ctx.fillRect(190, 500, 900 * frac, 18);

    // Moving frame marker
    const mx = 190 + Math.abs(Math.sin(tSec * 1.4)) * 860;
    ctx.fillStyle = '#a6e3a1';
    ctx.fillRect(mx, 466, 24, 24);

    ctx.fillStyle = '#bac2de';
    ctx.font = '600 20px JetBrains Mono, monospace';
    ctx.fillText('t = ' + Demux.formatTimecode(tSec) + '  •  1280×720  •  VFR synthetic', 190, 560);

    return demoCanvas;
  }

  // ---- File Loading & Container Inspection ----
  async function loadMediaFile(file) {
    if (!file) return;
    stopPlayback();
    cleanupSource();
    demoMode = false;

    showAlert('Inspecting "' + file.name + '" locally…', 'info');
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      sourceBytes = bytes;
      const container = Demux.detectContainer(bytes);

      let parsedInfo = null;
      let isVfrFlag = false;
      let kfSec = [];
      let containerNote = '';

      if (container === 'webm') {
        try {
          parsedInfo = Demux.parseWebmHeader(bytes);
          isVfrFlag = parsedInfo.isVfr;
          const vt = parsedInfo.tracks.find((t) => t.type === 'video');
          if (vt) {
            kfSec = parsedInfo.samples
              .filter((s) => s.trackNumber === vt.number && s.isKeyframe)
              .map((s) => s.timestampUs / 1e6);
          }
        } catch (err) {
          containerNote = 'WebM header partial parse: ' + err.message;
        }
      } else if (container === 'mp4' || container === 'mov') {
        try {
          parsedInfo = Demux.parseMp4Header(bytes);
          isVfrFlag = parsedInfo.isVfr;
          const vt = parsedInfo.tracks.find((t) => t.type === 'video');
          if (vt) {
            kfSec = vt.samples.filter((s) => s.isKeyframe).map((s) => s.timestampUs / 1e6);
          }
        } catch (err) {
          containerNote = 'MP4 header partial parse: ' + err.message;
        }
      } else if (container === 'wav') {
        const wav = Demux.parseWav(bytes);
        audioPcm = { sampleRate: wav.sampleRate, channels: wav.channels };
        audioPeaks = AudioEng.buildPeaks(audioPcm.channels, 240);
        mediaMeta = {
          name: file.name,
          container: 'wav',
          width: 1280,
          height: 360,
          durationSec: Math.max(0.5, wav.durationSec),
          isVfr: false,
          sizeBytes: file.size,
          keyframesSec: []
        };
        projectState = createDefaultState(mediaMeta.durationSec);
        undoStack = [];
        redoStack = [];
        currentTimeSec = 0;
        enterWorkspace();
        showAlert('Loaded WAV audio (' + wav.sampleRate + ' Hz, ' + wav.numChannels + ' ch). Export trimmed WAV/Opus.', 'info');
        return;
      } else if (container === 'avi') {
        showAlert('Unsupported container: AVI is outside v1 scope. Convert to WebM (VP8/VP9) or MP4 (H.264).', 'error');
        return;
      }

      // Load into hidden HTMLVideoElement for universal frame preview & fallback capture
      const blob = new Blob([bytes], { type: file.type || (container === 'webm' ? 'video/webm' : 'video/mp4') });
      sourceObjectUrl = URL.createObjectURL(blob);
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.src = sourceObjectUrl;

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out decoding media metadata')), 12000);
        vid.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, { once: true });
        vid.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Browser cannot play this container/codec (' + container + ')')); }, { once: true });
      });

      sourceVideoEl = vid;
      const width = vid.videoWidth || (parsedInfo && parsedInfo.tracks[0] && parsedInfo.tracks[0].width) || 1280;
      const height = vid.videoHeight || (parsedInfo && parsedInfo.tracks[0] && parsedInfo.tracks[0].height) || 720;
      const durationSec = Number.isFinite(vid.duration) && vid.duration > 0
        ? vid.duration
        : (parsedInfo && parsedInfo.durationMs ? parsedInfo.durationMs / 1000 : 10);

      // Decode audio waveform asynchronously in background
      audioPcm = null;
      audioPeaks = [];
      AudioEng.decodeAudioBuffer(ab).then((decoded) => {
        if (decoded && decoded.channels.length) {
          audioPcm = { sampleRate: decoded.sampleRate, channels: decoded.channels };
          audioPeaks = AudioEng.buildPeaks(decoded.channels, 240);
          if (timelineUI) timelineUI.update({ peaks: audioPeaks });
        }
      });

      mediaMeta = {
        name: file.name,
        container: container === 'unknown' ? (file.type || 'video') : container,
        width,
        height,
        durationSec,
        isVfr: isVfrFlag,
        sizeBytes: file.size,
        keyframesSec: kfSec.slice(0, 80)
      };

      projectState = createDefaultState(durationSec);
      undoStack = [];
      redoStack = [];
      selectedRedactionId = null;
      selectedAudioRangeId = null;
      currentTimeSec = 0;

      enterWorkspace();
      const vfrMsg = isVfrFlag ? ' (VFR detected — sample timestamps preserved)' : '';
      showAlert(
        'Loaded ' + file.name + ' (' + width + '×' + height + ', ' + Demux.formatTimecode(durationSec) + ')' + vfrMsg + (containerNote ? ' · ' + containerNote : ''),
        containerNote ? 'warn' : 'info'
      );
    } catch (err) {
      showAlert('Failed to open media: ' + ((err && err.message) || String(err)), 'error');
    }
  }

  function cleanupSource() {
    stopAudioPreview();
    if (sourceVideoEl) {
      sourceVideoEl.pause();
      sourceVideoEl.removeAttribute('src');
      sourceVideoEl.load();
      sourceVideoEl = null;
    }
    if (sourceObjectUrl) {
      URL.revokeObjectURL(sourceObjectUrl);
      sourceObjectUrl = null;
    }
    sourceBytes = null;
    audioPcm = null;
    audioPeaks = [];
    demoCanvas = null;
  }

  function enterWorkspace() {
    $('drop-section').hidden = true;
    $('workspace-section').hidden = false;
    $('btn-reset-session').disabled = false;
    $('btn-export-open').disabled = false;

    const metaBadge = $('media-meta-text');
    metaBadge.textContent = mediaMeta.name + ' · ' + mediaMeta.width + '×' + mediaMeta.height
      + (mediaMeta.isVfr ? ' · VFR' : '')
      + ' · ' + Demux.formatTimecode(mediaMeta.durationSec);

    if (!timelineUI) {
      timelineUI = TimelineMod.createTimelineUI($('timeline-container'), {
        onSeek: (t) => seekTo(t),
        onTrimChange: (inSec, outSec, commit) => {
          if (commit) pushUndo();
          projectState.trimStartSec = Math.max(0, Math.min(mediaMeta.durationSec - 0.1, inSec));
          projectState.trimEndSec = Math.max(projectState.trimStartSec + 0.1, Math.min(mediaMeta.durationSec, outSec));
          syncAfterStateChange(false);
        },
        onSelectRedaction: (id) => {
          selectedRedactionId = id;
          selectedAudioRangeId = null;
          renderInspector();
          updateTimeline();
          renderOverlay();
        },
        onUpdateRedaction: (id, patch, commit) => {
          if (commit) {
            pushUndo();
            return;
          }
          const idx = projectState.redactions.findIndex((b) => b.id === id);
          if (idx >= 0) {
            projectState.redactions[idx] = CanvasFB.normalizeBox(Object.assign({}, projectState.redactions[idx], patch));
            syncAfterStateChange(false);
          }
        },
        onSelectAudioRange: (id) => {
          selectedAudioRangeId = id;
          selectedRedactionId = null;
          renderInspector();
          updateTimeline();
        },
        onUpdateAudioRange: (id, patch, commit) => {
          if (commit) {
            pushUndo();
            return;
          }
          const idx = projectState.audioRanges.findIndex((r) => r.id === id);
          if (idx >= 0) {
            projectState.audioRanges[idx] = AudioEng.normalizeRange(Object.assign({}, projectState.audioRanges[idx], patch));
            syncAfterStateChange(false);
          }
        }
      });
    }

    syncAfterStateChange();
    renderExportPresets();
    updateTargetBitratePreview();
  }

  function resetSession() {
    stopPlayback();
    if (activeWorker) {
      activeWorker.postMessage({ type: 'cancel', jobId: activeJobId });
      activeWorker.terminate();
      activeWorker = null;
    }
    cleanupSource();
    Opfs.purgeStaleScratch().catch(() => {});
    mediaMeta = null;
    projectState = createDefaultState(10);
    undoStack = [];
    redoStack = [];
    selectedRedactionId = null;
    selectedAudioRangeId = null;
    rendererLostBannerShown = false;
    $('workspace-section').hidden = true;
    $('drop-section').hidden = false;
    $('btn-reset-session').disabled = true;
    $('btn-export-open').disabled = true;
    $('media-meta-text').textContent = '';
    $('export-drawer').hidden = true;
    updateHistoryButtons();
    showAlert('Session reset and ephemeral scratch storage purged.', 'info');
  }

  // ---- Rendering Preview + Redaction Overlay ----
  function getPreviewDimensions() {
    if (!mediaMeta) return { w: 1280, h: 720 };
    return {
      w: Math.max(2, Math.floor(mediaMeta.width / 2) * 2),
      h: Math.max(2, Math.floor(mediaMeta.height / 2) * 2)
    };
  }

  function renderCurrentFrame() {
    if (!mediaMeta || !filterBackend) return;
    const preview = $('preview-canvas');
    const overlay = $('overlay-canvas');
    const dims = getPreviewDimensions();
    if (preview.width !== dims.w) preview.width = dims.w;
    if (preview.height !== dims.h) preview.height = dims.h;
    if (overlay.width !== dims.w) overlay.width = dims.w;
    if (overlay.height !== dims.h) overlay.height = dims.h;

    let src = null;
    if (demoMode) {
      src = paintDemoFrame(currentTimeSec);
    } else if (sourceVideoEl && sourceVideoEl.readyState >= 2) {
      src = sourceVideoEl;
    } else if (mediaMeta.container === 'wav') {
      const ctx = preview.getContext('2d');
      ctx.fillStyle = '#11131a';
      ctx.fillRect(0, 0, dims.w, dims.h);
      ctx.fillStyle = '#cdd6f4';
      ctx.font = '600 26px Inter, sans-serif';
      ctx.fillText('Audio Only — ' + mediaMeta.name, 48, 80);
      ctx.fillStyle = '#9399b2';
      ctx.font = '500 18px JetBrains Mono, monospace';
      ctx.fillText('Playhead: ' + Demux.formatTimecode(currentTimeSec), 48, 120);
      renderOverlay();
      return;
    }

    if (src) {
      const res = filterBackend.renderFrame(src, dims.w, dims.h, {
        timeSec: currentTimeSec,
        redactions: projectState.redactions,
        crop: projectState.crop,
        brightness: projectState.brightness,
        contrast: projectState.contrast
      });
      if (res.lost) {
        swapToCanvasFallback('WebGPU device lost — switched transparently to Canvas 2D fallback.');
        filterBackend.renderFrame(src, dims.w, dims.h, {
          timeSec: currentTimeSec,
          redactions: projectState.redactions,
          crop: projectState.crop,
          brightness: projectState.brightness,
          contrast: projectState.contrast
        });
      } else if (res.backend === 'webgpu' && res.canvas && res.canvas !== preview) {
        const ctx = preview.getContext('2d');
        if (ctx) ctx.drawImage(res.canvas, 0, 0, dims.w, dims.h);
      }
    }

    $('transport-time').textContent = Demux.formatTimecode(currentTimeSec) + ' / ' + Demux.formatTimecode(mediaMeta.durationSec);
    renderOverlay();
  }

  function renderOverlay() {
    const overlay = $('overlay-canvas');
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    const w = overlay.width;
    const h = overlay.height;
    ctx.clearRect(0, 0, w, h);

    // Outline active redaction boxes so user can select/inspect them
    const active = CanvasFB.getActiveBoxes(projectState.redactions, currentTimeSec);
    for (let i = 0; i < active.length; i++) {
      const b = active[i];
      const rx = b.x * w;
      const ry = b.y * h;
      const rw = b.w * w;
      const rh = b.h * h;
      const isSel = b.id === selectedRedactionId;
      ctx.save();
      ctx.strokeStyle = isSel ? '#89b4fa' : 'rgba(249, 226, 175, 0.75)';
      ctx.lineWidth = isSel ? 3 : 2;
      ctx.setLineDash(isSel ? [] : [6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.fillStyle = isSel ? '#89b4fa' : 'rgba(17, 19, 27, 0.85)';
      const tag = (b.mode === 'solid' ? 'SOLID' : b.mode.toUpperCase()) + ' · ' + b.label;
      ctx.font = '600 13px Inter, sans-serif';
      const tw = Math.min(rw, ctx.measureText(tag).width + 12);
      const ly = Math.max(0, ry - 22);
      ctx.fillRect(rx, ly, Math.max(60, tw), 20);
      ctx.fillStyle = isSel ? '#0d0d10' : '#f9e2af';
      ctx.fillText(tag, rx + 6, ly + 14);
      ctx.restore();
    }

    // Active drag rubberband
    if (drawState) {
      const x = Math.min(drawState.x0, drawState.x1) * w;
      const y = Math.min(drawState.y0, drawState.y1) * h;
      const rw = Math.abs(drawState.x1 - drawState.x0) * w;
      const rh = Math.abs(drawState.y1 - drawState.y0) * h;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(x, y, rw, rh);
      ctx.strokeStyle = '#89b4fa';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(x, y, rw, rh);
      ctx.restore();
    }
  }

  // ---- Click-Drag Redaction Box Drawing ----
  function setupOverlayDrawing() {
    const overlay = $('overlay-canvas');

    function eventToNorm(ev) {
      const r = overlay.getBoundingClientRect();
      return {
        x: CanvasFB.clamp01((ev.clientX - r.left) / Math.max(1, r.width)),
        y: CanvasFB.clamp01((ev.clientY - r.top) / Math.max(1, r.height))
      };
    }

    overlay.addEventListener('pointerdown', (ev) => {
      if (!mediaMeta) return;
      const pt = eventToNorm(ev);
      // Hit-test existing active box first
      const active = CanvasFB.getActiveBoxes(projectState.redactions, currentTimeSec);
      for (let i = active.length - 1; i >= 0; i--) {
        const b = active[i];
        if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
          selectedRedactionId = b.id;
          selectedAudioRangeId = null;
          renderInspector();
          updateTimeline();
          renderOverlay();
          return;
        }
      }
      overlay.setPointerCapture(ev.pointerId);
      drawState = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
      renderOverlay();
    });

    overlay.addEventListener('pointermove', (ev) => {
      if (!drawState) return;
      const pt = eventToNorm(ev);
      drawState.x1 = pt.x;
      drawState.y1 = pt.y;
      renderOverlay();
    });

    function finishDraw(ev) {
      if (!drawState) return;
      const x = Math.min(drawState.x0, drawState.x1);
      const y = Math.min(drawState.y0, drawState.y1);
      const w = Math.abs(drawState.x1 - drawState.x0);
      const h = Math.abs(drawState.y1 - drawState.y0);
      drawState = null;
      try { overlay.releasePointerCapture(ev.pointerId); } catch (_) { /* ignore */ }

      if (w >= 0.02 && h >= 0.02) {
        pushUndo();
        const modeSelect = $('default-redact-mode').value || CanvasFB.DEFAULT_REDACTION_MODE;
        const box = CanvasFB.normalizeBox({
          label: 'Region ' + (projectState.redactions.length + 1),
          x,
          y,
          w,
          h,
          startSec: currentTimeSec,
          endSec: Math.min(mediaMeta.durationSec, currentTimeSec + 3),
          mode: modeSelect,
          strength: modeSelect === 'pixelate' ? 18 : 16
        });
        projectState.redactions.push(box);
        selectedRedactionId = box.id;
        selectedAudioRangeId = null;
        syncAfterStateChange();
      } else {
        renderOverlay();
      }
    }

    overlay.addEventListener('pointerup', finishDraw);
    overlay.addEventListener('pointercancel', finishDraw);
  }

  // ---- Playback & Audio Preview ----
  function stopAudioPreview() {
    if (previewAudioSrc) {
      try { previewAudioSrc.stop(); } catch (_) { /* ignore */ }
      previewAudioSrc = null;
    }
    if (previewAudioCtx) {
      try { previewAudioCtx.close(); } catch (_) { /* ignore */ }
      previewAudioCtx = null;
    }
  }

  function startAudioPreview() {
    stopAudioPreview();
    if (!audioPcm || !audioPcm.channels.length) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      const ctx = new Ctx();
      previewAudioCtx = ctx;
      const sr = audioPcm.sampleRate;
      const sliced = AudioEng.sliceChannels(audioPcm.channels, sr, currentTimeSec, projectState.trimEndSec);
      if (!sliced.length || !sliced[0].length) return;
      const processed = AudioEng.applyAudioRanges(sliced, sr, projectState.audioRanges, {
        timeOffsetSec: currentTimeSec,
        inPlace: true
      });
      let finalCh = AudioEng.applyVolume(processed, projectState.volume, { inPlace: true }).channels;
      if (projectState.normalizeAudio) {
        finalCh = AudioEng.normalizeGain(finalCh, { targetPeakDb: -1.0, inPlace: true }).channels;
      }
      const buf = ctx.createBuffer(finalCh.length, finalCh[0].length, sr);
      for (let c = 0; c < finalCh.length; c++) buf.copyToChannel(finalCh[c], c);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
      previewAudioSrc = src;
    } catch (_) {
      // Audio preview is optional
    }
  }

  function togglePlayback() {
    if (!mediaMeta) return;
    if (isPlaying) stopPlayback();
    else startPlayback();
  }

  function startPlayback() {
    if (!mediaMeta) return;
    if (currentTimeSec >= projectState.trimEndSec - 0.05) {
      currentTimeSec = projectState.trimStartSec;
    }
    isPlaying = true;
    $('btn-play').textContent = 'Pause';
    lastTickMs = performance.now();

    if (sourceVideoEl) {
      sourceVideoEl.currentTime = currentTimeSec;
      sourceVideoEl.muted = Boolean(audioPcm); // use WebAudio preview when processed PCM exists
      sourceVideoEl.play().catch(() => {});
    }
    startAudioPreview();

    const tick = (now) => {
      if (!isPlaying) return;
      const dt = (now - lastTickMs) / 1000;
      lastTickMs = now;
      if (sourceVideoEl && !sourceVideoEl.paused) {
        currentTimeSec = sourceVideoEl.currentTime;
      } else {
        currentTimeSec += dt;
      }
      if (currentTimeSec >= projectState.trimEndSec) {
        currentTimeSec = projectState.trimEndSec;
        renderCurrentFrame();
        if (timelineUI) timelineUI.setPlayhead(currentTimeSec);
        stopPlayback();
        return;
      }
      renderCurrentFrame();
      if (timelineUI) timelineUI.setPlayhead(currentTimeSec);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopPlayback() {
    isPlaying = false;
    $('btn-play').textContent = 'Play';
    if (rafId != null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sourceVideoEl) sourceVideoEl.pause();
    stopAudioPreview();
  }

  function seekTo(t) {
    if (!mediaMeta) return;
    const clamped = Math.max(0, Math.min(mediaMeta.durationSec, Number(t) || 0));
    currentTimeSec = clamped;
    if (sourceVideoEl) {
      sourceVideoEl.currentTime = clamped;
      sourceVideoEl.addEventListener('seeked', () => renderCurrentFrame(), { once: true });
    }
    renderCurrentFrame();
    if (timelineUI) timelineUI.setPlayhead(currentTimeSec);
    if (isPlaying) startAudioPreview();
  }

  // ---- Inspector Rendering (Safe DOM, zero innerHTML) ----
  function renderInspector() {
    // Redaction list
    const rList = $('redaction-list');
    clearEl(rList);
    if (projectState.redactions.length === 0) {
      rList.appendChild(makeEl('li', { className: 'empty-hint' }, 'Drag directly on the preview frame to draw a redaction box.'));
    } else {
      projectState.redactions.forEach((b) => {
        const li = makeEl('li', { className: 'list-item' + (b.id === selectedRedactionId ? ' is-selected' : '') });
        const head = makeEl('div', { className: 'list-item-head' });
        const titleBtn = makeEl('button', { type: 'button', className: 'list-item-btn' }, b.label + ' [' + b.mode + ']');
        titleBtn.addEventListener('click', () => {
          selectedRedactionId = b.id;
          selectedAudioRangeId = null;
          seekTo(b.startSec + 0.05);
          renderInspector();
          updateTimeline();
        });
        const delBtn = makeEl('button', { type: 'button', className: 'icon-del', 'aria-label': 'Delete redaction' }, '×');
        delBtn.addEventListener('click', () => {
          pushUndo();
          projectState.redactions = projectState.redactions.filter((x) => x.id !== b.id);
          if (selectedRedactionId === b.id) selectedRedactionId = null;
          syncAfterStateChange();
        });
        head.appendChild(titleBtn);
        head.appendChild(delBtn);

        const meta = makeEl('div', { className: 'list-item-meta mono' }, b.startSec.toFixed(1) + 's – ' + b.endSec.toFixed(1) + 's');
        li.appendChild(head);
        li.appendChild(meta);
        rList.appendChild(li);
      });
    }

    // Selected Redaction editor
    const rEditor = $('redaction-editor');
    const selBox = projectState.redactions.find((b) => b.id === selectedRedactionId);
    if (!selBox) {
      rEditor.hidden = true;
    } else {
      rEditor.hidden = false;
      $('edit-redact-label').value = selBox.label;
      $('edit-redact-mode').value = selBox.mode;
      $('edit-redact-strength').value = String(selBox.strength);
      $('edit-redact-strength-val').textContent = selBox.strength + 'px';
      $('edit-redact-start').value = selBox.startSec.toFixed(2);
      $('edit-redact-end').value = selBox.endSec.toFixed(2);
      const blurWarn = $('blur-pii-warning');
      blurWarn.hidden = selBox.mode === 'solid';
    }

    // Audio ranges list
    const aList = $('audio-range-list');
    clearEl(aList);
    if (projectState.audioRanges.length === 0) {
      aList.appendChild(makeEl('li', { className: 'empty-hint' }, 'No mute/bleep ranges yet.'));
    } else {
      projectState.audioRanges.forEach((r) => {
        const li = makeEl('li', { className: 'list-item' + (r.id === selectedAudioRangeId ? ' is-selected' : '') });
        const head = makeEl('div', { className: 'list-item-head' });
        const btn = makeEl('button', { type: 'button', className: 'list-item-btn' }, r.mode === 'bleep' ? '1 kHz Bleep' : 'Mute');
        btn.addEventListener('click', () => {
          selectedAudioRangeId = r.id;
          selectedRedactionId = null;
          renderInspector();
          updateTimeline();
        });
        const del = makeEl('button', { type: 'button', className: 'icon-del', 'aria-label': 'Delete audio range' }, '×');
        del.addEventListener('click', () => {
          pushUndo();
          projectState.audioRanges = projectState.audioRanges.filter((x) => x.id !== r.id);
          if (selectedAudioRangeId === r.id) selectedAudioRangeId = null;
          syncAfterStateChange();
        });
        head.appendChild(btn);
        head.appendChild(del);
        li.appendChild(head);
        li.appendChild(makeEl('div', { className: 'list-item-meta mono' }, r.startSec.toFixed(1) + 's – ' + r.endSec.toFixed(1) + 's'));
        aList.appendChild(li);
      });
    }

    $('trim-readout').textContent = 'Trim: ' + Demux.formatTimecode(projectState.trimStartSec)
      + ' → ' + Demux.formatTimecode(projectState.trimEndSec)
      + ' (' + (projectState.trimEndSec - projectState.trimStartSec).toFixed(1) + 's)';
    $('opt-volume').value = String(Math.round(projectState.volume * 100));
    $('opt-volume-val').textContent = Math.round(projectState.volume * 100) + '%';
    $('opt-normalize').checked = Boolean(projectState.normalizeAudio);
    $('opt-brightness').value = String(Math.round(projectState.brightness * 100));
    $('opt-contrast').value = String(Math.round(projectState.contrast * 100));
  }

  function updateTimeline() {
    if (!timelineUI || !mediaMeta) return;
    timelineUI.update({
      durationSec: mediaMeta.durationSec,
      currentTimeSec,
      state: projectState,
      selectedRedactionId,
      selectedAudioRangeId,
      peaks: audioPeaks,
      keyframesSec: mediaMeta.keyframesSec
    });
  }

  function syncAfterStateChange(alsoRenderFrame) {
    updateHistoryButtons();
    renderInspector();
    updateTimeline();
    updateTargetBitratePreview();
    if (alsoRenderFrame !== false) renderCurrentFrame();
  }

  // ---- Export Drawer & Pipeline ----
  function renderExportPresets() {
    const sel = $('export-preset');
    const note = $('export-preset-status');
    clearEl(sel);
    if (!capabilityMatrix) return;
    capabilityMatrix.presets.forEach((p) => {
      const opt = makeEl('option', { value: p.id }, p.label + ' [' + p.badge + ']');
      if (!p.enabled) opt.disabled = true;
      sel.appendChild(opt);
    });
    sel.value = capabilityMatrix.recommendedPreset;
    const chosen = capabilityMatrix.presets.find((p) => p.id === sel.value);
    if (chosen) note.textContent = chosen.reason;
  }

  function updateTargetBitratePreview() {
    if (!mediaMeta) return;
    const mb = Number($('export-target-mb').value) || 10;
    $('export-target-mb-val').textContent = mb + ' MB';
    const dur = Math.max(0.5, projectState.trimEndSec - projectState.trimStartSec);
    const calc = Demux.calculateTargetBitrate(mb * 1024 * 1024, dur, 96000);
    $('export-bitrate-preview').textContent =
      'Target video bitrate: ' + (calc.videoBitrateBps / 1e6).toFixed(2) + ' Mbps · est. ' + Demux.formatBytes(calc.estimatedBytes);
  }

  async function captureFramesForExport(width, height, fps, maxFrames) {
    const start = projectState.trimStartSec;
    const end = projectState.trimEndSec;
    const dur = Math.max(0.2, end - start);
    const count = Math.min(maxFrames, Math.max(1, Math.round(dur * fps)));
    const frames = [];

    for (let i = 0; i < count; i++) {
      if (exportCancelled) break;
      const t = start + (i / Math.max(1, count - 1)) * Math.max(0, dur - 1 / fps);
      let srcCanvas = null;
      if (demoMode) {
        srcCanvas = paintDemoFrame(t);
      } else if (sourceVideoEl) {
        sourceVideoEl.currentTime = t;
        await new Promise((res) => {
          const timer = setTimeout(res, 150);
          sourceVideoEl.addEventListener('seeked', () => { clearTimeout(timer); res(); }, { once: true });
        });
        srcCanvas = sourceVideoEl;
      }
      if (!srcCanvas) continue;
      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(srcCanvas, { resizeWidth: width, resizeHeight: height });
        frames.push({
          bitmap,
          timeSec: t,
          timestampUs: Math.round((t - start) * 1e6),
          durationUs: Math.round(1e6 / fps),
          delayMs: Math.round(1000 / fps)
        });
      }
      setExportProgress(Math.round((i / count) * 35), 'Sampling frame ' + (i + 1) + '/' + count + '…');
    }
    return frames;
  }

  function setExportProgress(pct, label) {
    $('export-progress-wrap').hidden = false;
    $('export-progress-bar').value = Math.max(0, Math.min(100, pct));
    $('export-progress-label').textContent = label;
  }

  function triggerDownload(bytesOrBlob, filename, mimeType) {
    const blob = bytesOrBlob instanceof Blob ? bytesOrBlob : new Blob([bytesOrBlob], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function runExport() {
    if (!mediaMeta || !capabilityMatrix) return;
    exportCancelled = false;
    const requestedId = $('export-preset').value;
    const selection = Probe.selectPreset(capabilityMatrix, requestedId);
    if (!selection.preset) {
      showAlert(selection.message, 'error');
      return;
    }
    const preset = selection.preset;
    const baseName = (mediaMeta.name || 'clip').replace(/\.[^.]+$/, '') + '-redacted';
    const dur = Math.max(0.2, projectState.trimEndSec - projectState.trimStartSec);
    const mb = Number($('export-target-mb').value) || 10;
    const calc = Demux.calculateTargetBitrate(mb * 1024 * 1024, dur, 96000);

    $('btn-start-export').disabled = true;
    $('btn-cancel-export').disabled = false;

    try {
      // GIF cap warning
      if (preset.id === 'gif' && dur > 15) {
        showAlert('Animated GIF export is capped at 15 s — exporting first 15 s from Trim In.', 'warn');
      }

      // Fallback path when browser lacks WebCodecs encoder -> MediaRecorder canvas capture
      if (preset.mode === 'mediarecorder-fallback' && typeof MediaRecorder === 'function') {
        await runMediaRecorderFallback(baseName, calc.videoBitrateBps);
        return;
      }

      const jobId = String(Date.now());
      activeJobId = jobId;
      if (activeWorker) activeWorker.terminate();
      activeWorker = new Worker('export-worker.js');

      const outSize = CanvasFB.computeOutputDimensions(
        mediaMeta.width,
        mediaMeta.height,
        {
          crop: projectState.crop,
          maxWidth: preset.id === 'gif' ? 480 : 1280,
          maxHeight: preset.id === 'gif' ? 360 : 720
        }
      );

      let rawFrames = [];
      const transfer = [];
      if (preset.id === 'gif') {
        rawFrames = await captureFramesForExport(outSize.width, outSize.height, 8, Math.min(120, Math.round(Math.min(15, dur) * 8)));
        rawFrames.forEach((f) => { if (f.bitmap) transfer.push(f.bitmap); });
      } else if (preset.container === 'webm' || preset.container === 'mp4') {
        if (preset.videoCodec) {
          const fps = 24;
          rawFrames = await captureFramesForExport(outSize.width, outSize.height, fps, Math.min(720, Math.round(dur * fps)));
          rawFrames.forEach((f) => { if (f.bitmap) transfer.push(f.bitmap); });
        }
      }

      if (exportCancelled) {
        rawFrames.forEach((f) => { if (f.bitmap && f.bitmap.close) f.bitmap.close(); });
        setExportProgress(0, 'Cancelled');
        return;
      }

      let audioPayload = null;
      if (audioPcm && audioPcm.channels.length) {
        const cloned = audioPcm.channels.map((ch) => ch.slice());
        cloned.forEach((ch) => transfer.push(ch.buffer));
        audioPayload = { sampleRate: audioPcm.sampleRate, channels: cloned };
      }

      activeWorker.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'progress') {
          setExportProgress(msg.pct, msg.stage + ' (openFrames: ' + msg.openFrames + ')');
        } else if (msg.type === 'complete') {
          const bytes = new Uint8Array(msg.buffer);
          triggerDownload(bytes, baseName + '.' + msg.extension, msg.mimeType);
          setExportProgress(100, 'Complete — ' + Demux.formatBytes(msg.totalBytes) + ' · scratch: ' + msg.scratchMode + ' · openFrames: ' + msg.openFrames);
          showAlert('Exported ' + baseName + '.' + msg.extension + ' (' + Demux.formatBytes(msg.totalBytes) + '). Temporary scratch purged.', 'info');
          cleanupExportWorker();
        } else if (msg.type === 'cancelled') {
          setExportProgress(0, 'Export cancelled — scratch purged.');
          cleanupExportWorker();
        } else if (msg.type === 'error') {
          showAlert('Export error: ' + msg.message, 'error');
          setExportProgress(0, 'Failed: ' + msg.message);
          cleanupExportWorker();
        }
      });

      activeWorker.postMessage(
        {
          type: 'export',
          jobId,
          projectState: cloneState(projectState),
          exportConfig: {
            presetId: preset.id,
            container: preset.container,
            videoCodec: preset.videoCodec,
            width: outSize.width,
            height: outSize.height,
            fps: preset.id === 'gif' ? 8 : 24,
            videoBitrateBps: calc.videoBitrateBps
          },
          rawFrames,
          audioPcm: audioPayload
        },
        transfer
      );
    } catch (err) {
      showAlert('Export failed: ' + ((err && err.message) || String(err)), 'error');
      cleanupExportWorker();
    }
  }

  async function runMediaRecorderFallback(baseName, bitrate) {
    setExportProgress(10, 'Recording via MediaRecorder fallback…');
    const canvas = $('preview-canvas');
    const stream = canvas.captureStream(24);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const done = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    });

    const prevTime = currentTimeSec;
    currentTimeSec = projectState.trimStartSec;
    recorder.start();
    const dur = Math.min(30, projectState.trimEndSec - projectState.trimStartSec);
    const startMs = performance.now();
    while (performance.now() - startMs < dur * 1000 && !exportCancelled) {
      currentTimeSec = projectState.trimStartSec + (performance.now() - startMs) / 1000;
      renderCurrentFrame();
      setExportProgress(10 + Math.round(((currentTimeSec - projectState.trimStartSec) / dur) * 80), 'MediaRecorder fallback…');
      await new Promise((r) => setTimeout(r, 40));
    }
    recorder.stop();
    const blob = await done;
    currentTimeSec = prevTime;
    renderCurrentFrame();
    if (!exportCancelled) {
      triggerDownload(blob, baseName + '.webm', 'video/webm');
      setExportProgress(100, 'Complete (MediaRecorder fallback) — ' + Demux.formatBytes(blob.size));
    }
    cleanupExportWorker();
  }

  function cleanupExportWorker() {
    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }
    activeJobId = null;
    $('btn-start-export').disabled = false;
    $('btn-cancel-export').disabled = true;
  }

  // ---- Screen Capture (Disabled Gracefully Inside Iframe) ----
  async function startScreenCapture() {
    if (!capabilityMatrix || !capabilityMatrix.screenCapture.available) {
      showAlert((capabilityMatrix && capabilityMatrix.screenCapture.reason) || 'Screen capture unavailable.', 'warn');
      return;
    }
    const btn = $('btn-record-screen');
    if (mediaRecorderInst && mediaRecorderInst.state === 'recording') {
      mediaRecorderInst.stop();
      btn.textContent = 'Record Screen';
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      recordingStream = stream;
      const chunks = [];
      mediaRecorderInst = new MediaRecorder(stream);
      mediaRecorderInst.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      mediaRecorderInst.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        recordingStream = null;
        const blob = new Blob(chunks, { type: 'video/webm' });
        const file = new File([blob], 'screen-capture-' + Date.now() + '.webm', { type: 'video/webm' });
        await loadMediaFile(file);
      };
      mediaRecorderInst.start();
      btn.textContent = 'Stop Recording';
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (mediaRecorderInst && mediaRecorderInst.state === 'recording') {
          mediaRecorderInst.stop();
          btn.textContent = 'Record Screen';
        }
      });
    } catch (err) {
      showAlert('Screen capture cancelled or blocked: ' + ((err && err.message) || String(err)), 'warn');
    }
  }

  // ---- Event Wiring ----
  function wireControls() {
    $('alert-banner-close').addEventListener('click', hideAlert);

    const fileInput = $('media-file-input');
    $('btn-browse-file').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) loadMediaFile(f);
      fileInput.value = '';
    });

    $('btn-load-demo').addEventListener('click', generateDemoClip);
    $('btn-record-screen').addEventListener('click', startScreenCapture);
    $('btn-reset-session').addEventListener('click', resetSession);

    // Dropzone drag & drop
    const dz = $('dropzone');
    ['dragenter', 'dragover'].forEach((ev) => {
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('is-dragover'); });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('is-dragover'); });
    });
    dz.addEventListener('drop', (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadMediaFile(f);
    });
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
    });

    // Transport & Undo/Redo
    $('btn-play').addEventListener('click', togglePlayback);
    $('btn-set-in').addEventListener('click', () => {
      if (!mediaMeta) return;
      pushUndo();
      projectState.trimStartSec = Math.min(projectState.trimEndSec - 0.1, currentTimeSec);
      syncAfterStateChange();
    });
    $('btn-set-out').addEventListener('click', () => {
      if (!mediaMeta) return;
      pushUndo();
      projectState.trimEndSec = Math.max(projectState.trimStartSec + 0.1, currentTimeSec);
      syncAfterStateChange();
    });
    $('btn-undo').addEventListener('click', undo);
    $('btn-redo').addEventListener('click', redo);

    // Snap keyframes toggle
    $('chk-snap-kf').addEventListener('change', (e) => {
      if (timelineUI) timelineUI.update({ snapEnabled: e.target.checked });
    });

    // Audio actions
    $('btn-add-mute').addEventListener('click', () => {
      if (!mediaMeta) return;
      pushUndo();
      const range = AudioEng.normalizeRange({
        startSec: currentTimeSec,
        endSec: Math.min(mediaMeta.durationSec, currentTimeSec + 1.5),
        mode: 'mute'
      });
      projectState.audioRanges.push(range);
      selectedAudioRangeId = range.id;
      syncAfterStateChange();
    });
    $('btn-add-bleep').addEventListener('click', () => {
      if (!mediaMeta) return;
      pushUndo();
      const range = AudioEng.normalizeRange({
        startSec: currentTimeSec,
        endSec: Math.min(mediaMeta.durationSec, currentTimeSec + 1.0),
        mode: 'bleep',
        freqHz: 1000
      });
      projectState.audioRanges.push(range);
      selectedAudioRangeId = range.id;
      syncAfterStateChange();
    });
    $('opt-volume').addEventListener('input', (e) => {
      projectState.volume = Number(e.target.value) / 100;
      $('opt-volume-val').textContent = e.target.value + '%';
    });
    $('opt-normalize').addEventListener('change', (e) => {
      pushUndo();
      projectState.normalizeAudio = e.target.checked;
    });
    $('opt-brightness').addEventListener('input', (e) => {
      projectState.brightness = Number(e.target.value) / 100;
      renderCurrentFrame();
    });
    $('opt-contrast').addEventListener('input', (e) => {
      projectState.contrast = Number(e.target.value) / 100;
      renderCurrentFrame();
    });

    // Redaction inspector fields
    const updateSelBox = (patch) => {
      const idx = projectState.redactions.findIndex((b) => b.id === selectedRedactionId);
      if (idx < 0) return;
      projectState.redactions[idx] = CanvasFB.normalizeBox(Object.assign({}, projectState.redactions[idx], patch));
      syncAfterStateChange();
    };
    $('edit-redact-label').addEventListener('change', (e) => { pushUndo(); updateSelBox({ label: e.target.value }); });
    $('edit-redact-mode').addEventListener('change', (e) => { pushUndo(); updateSelBox({ mode: e.target.value }); });
    $('edit-redact-strength').addEventListener('input', (e) => {
      updateSelBox({ strength: Number(e.target.value) });
    });
    $('edit-redact-start').addEventListener('change', (e) => { pushUndo(); updateSelBox({ startSec: Number(e.target.value) }); });
    $('edit-redact-end').addEventListener('change', (e) => { pushUndo(); updateSelBox({ endSec: Number(e.target.value) }); });

    // Export Drawer
    $('btn-export-open').addEventListener('click', () => {
      const drawer = $('export-drawer');
      drawer.hidden = !drawer.hidden;
      updateTargetBitratePreview();
    });
    $('btn-export-close').addEventListener('click', () => { $('export-drawer').hidden = true; });
    $('export-preset').addEventListener('change', (e) => {
      const p = capabilityMatrix && capabilityMatrix.presets.find((x) => x.id === e.target.value);
      if (p) $('export-preset-status').textContent = p.reason;
    });
    $('export-target-mb').addEventListener('input', updateTargetBitratePreview);
    document.querySelectorAll('[data-size-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('export-target-mb').value = btn.getAttribute('data-size-preset');
        updateTargetBitratePreview();
      });
    });
    $('btn-start-export').addEventListener('click', runExport);
    $('btn-cancel-export').addEventListener('click', () => {
      exportCancelled = true;
      if (activeWorker) activeWorker.postMessage({ type: 'cancel', jobId: activeJobId });
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (!mediaMeta) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if (e.key === 'i' || e.key === 'I') {
        pushUndo();
        projectState.trimStartSec = Math.min(projectState.trimEndSec - 0.1, currentTimeSec);
        syncAfterStateChange();
      } else if (e.key === 'o' || e.key === 'O') {
        pushUndo();
        projectState.trimEndSec = Math.max(projectState.trimStartSec + 0.1, currentTimeSec);
        syncAfterStateChange();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedRedactionId) {
          e.preventDefault();
          pushUndo();
          projectState.redactions = projectState.redactions.filter((b) => b.id !== selectedRedactionId);
          selectedRedactionId = null;
          syncAfterStateChange();
        } else if (selectedAudioRangeId) {
          e.preventDefault();
          pushUndo();
          projectState.audioRanges = projectState.audioRanges.filter((r) => r.id !== selectedAudioRangeId);
          selectedAudioRangeId = null;
          syncAfterStateChange();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTimeSec - (e.shiftKey ? 1 : 0.1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTimeSec + (e.shiftKey ? 1 : 0.1));
      }
    });

    window.addEventListener('resize', () => {
      if (timelineUI) timelineUI.resize();
    });

    // Strict ephemeral cleanup on unload
    window.addEventListener('pagehide', () => {
      if (recordingStream) {
        recordingStream.getTracks().forEach((t) => t.stop());
      }
      if (activeWorker) activeWorker.terminate();
      cleanupSource();
      Opfs.purgeStaleScratch();
    });
  }

  async function boot() {
    wireControls();
    setupOverlayDrawing();

    // Purge any stale OPFS scratch from previous sessions
    await Opfs.purgeStaleScratch().catch(() => {});

    // Probe browser codecs, WebGPU, OPFS & iframe screen-capture status
    capabilityMatrix = await Probe.probeAll();
    await initFilterBackend();
    updateStatusPills();

    // Configure iframe screen capture guard cleanly
    const recBtn = $('btn-record-screen');
    const iframeHint = $('iframe-capture-hint');
    if (!capabilityMatrix.screenCapture.available) {
      recBtn.disabled = true;
      recBtn.title = capabilityMatrix.screenCapture.reason;
      if (capabilityMatrix.screenCapture.inIframe) {
        iframeHint.hidden = false;
      }
    }

    // Populate landing capability summary chips
    const capsBar = $('caps-summary');
    if (capsBar) {
      clearEl(capsBar);
      capsBar.appendChild(makeEl('span', { className: 'cap-chip' }, 'Renderer: ' + (activeBackendName === 'webgpu' ? 'WebGPU' : 'Canvas 2D')));
      capsBar.appendChild(makeEl('span', { className: 'cap-chip' }, 'Encoder: ' + capabilityMatrix.encoderSummary));
      capsBar.appendChild(makeEl('span', { className: 'cap-chip' }, 'OPFS: ' + (capabilityMatrix.opfs.available ? 'Active' : 'RAM Fallback')));
    }
  }

  window.MediaStudioApp = {
    boot,
    getState: () => cloneState(projectState),
    getCapabilityMatrix: () => capabilityMatrix,
    getActiveBackend: () => activeBackendName
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
