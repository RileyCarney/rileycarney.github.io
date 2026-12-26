/* ==========================================================================
   apps/local-media-studio/timeline-ui.js
   Multi-track interactive timeline: Trim In/Out track, Redaction time-range
   blocks, Audio waveform + mute/bleep ranges, keyframe snapping & scrubber.
   Zero innerHTML. UMD: window.MediaTimelineUI / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaTimelineUI = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function snapTimeToKeyframes(timeSec, keyframesSec, thresholdSec) {
    const t = Number(timeSec) || 0;
    const thr = Number(thresholdSec) || 0.25;
    if (!Array.isArray(keyframesSec) || keyframesSec.length === 0) return t;
    let best = t;
    let bestDist = thr + 1e-9;
    for (let i = 0; i < keyframesSec.length; i++) {
      const kf = Number(keyframesSec[i]);
      const dist = Math.abs(kf - t);
      if (dist < bestDist) {
        bestDist = dist;
        best = kf;
      }
    }
    return best;
  }

  function createTimelineUI(container, callbacks) {
    const cb = callbacks || {};
    let durationSec = 10;
    let currentTimeSec = 0;
    let state = { trimStartSec: 0, trimEndSec: 10, redactions: [], audioRanges: [] };
    let selectedRedactionId = null;
    let selectedAudioRangeId = null;
    let peaks = [];
    let keyframesSec = [];
    let snapEnabled = true;

    // Build DOM structure safely without innerHTML
    const wrap = document.createElement('div');
    wrap.className = 'tl-wrap';

    const ruler = document.createElement('div');
    ruler.className = 'tl-ruler';
    ruler.setAttribute('aria-label', 'Timeline scrubber');

    const tracks = document.createElement('div');
    tracks.className = 'tl-tracks';

    function makeTrackRow(labelText, cls) {
      const row = document.createElement('div');
      row.className = 'tl-row';
      const label = document.createElement('div');
      label.className = 'tl-label';
      label.textContent = labelText;
      const lane = document.createElement('div');
      lane.className = 'tl-lane ' + cls;
      row.appendChild(label);
      row.appendChild(lane);
      tracks.appendChild(row);
      return lane;
    }

    const trimLane = makeTrackRow('Trim', 'tl-lane-trim');
    const redactionLane = makeTrackRow('Redact', 'tl-lane-redact');
    const audioLane = makeTrackRow('Audio', 'tl-lane-audio');

    const waveCanvas = document.createElement('canvas');
    waveCanvas.className = 'tl-wave-canvas';
    waveCanvas.width = 800;
    waveCanvas.height = 44;
    audioLane.appendChild(waveCanvas);

    const audioRangesLayer = document.createElement('div');
    audioRangesLayer.className = 'tl-ranges-layer';
    audioLane.appendChild(audioRangesLayer);

    const playhead = document.createElement('div');
    playhead.className = 'tl-playhead';
    playhead.setAttribute('aria-hidden', 'true');

    wrap.appendChild(ruler);
    wrap.appendChild(tracks);
    wrap.appendChild(playhead);

    while (container.firstChild) container.removeChild(container.firstChild);
    container.appendChild(wrap);

    function pct(t) {
      if (durationSec <= 0) return 0;
      return Math.max(0, Math.min(100, (t / durationSec) * 100));
    }

    function clientXToTime(laneEl, clientX) {
      const rect = laneEl.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      let t = frac * durationSec;
      if (snapEnabled && keyframesSec.length > 0) {
        t = snapTimeToKeyframes(t, keyframesSec, 0.2);
      }
      return t;
    }

    function attachDrag(el, laneEl, onMove, onEnd) {
      el.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        el.setPointerCapture(ev.pointerId);
        const startX = ev.clientX;
        const moveFn = (me) => onMove(me, startX, laneEl);
        const upFn = (ue) => {
          el.removeEventListener('pointermove', moveFn);
          el.removeEventListener('pointerup', upFn);
          el.removeEventListener('pointercancel', upFn);
          try { el.releasePointerCapture(ue.pointerId); } catch (_) { /* ignore */ }
          if (onEnd) onEnd();
        };
        el.addEventListener('pointermove', moveFn);
        el.addEventListener('pointerup', upFn);
        el.addEventListener('pointercancel', upFn);
      });
    }

    // Ruler scrub
    ruler.addEventListener('pointerdown', (ev) => {
      ruler.setPointerCapture(ev.pointerId);
      const seekAt = (e) => {
        const t = clientXToTime(ruler, e.clientX);
        if (cb.onSeek) cb.onSeek(t);
      };
      seekAt(ev);
      const moveFn = (me) => seekAt(me);
      const upFn = (ue) => {
        ruler.removeEventListener('pointermove', moveFn);
        ruler.removeEventListener('pointerup', upFn);
        try { ruler.releasePointerCapture(ue.pointerId); } catch (_) { /* ignore */ }
      };
      ruler.addEventListener('pointermove', moveFn);
      ruler.addEventListener('pointerup', upFn);
    });

    function renderRuler() {
      while (ruler.firstChild) ruler.removeChild(ruler.firstChild);
      const ticks = durationSec <= 10 ? 10 : Math.min(12, Math.max(5, Math.floor(durationSec / 2)));
      for (let i = 0; i <= ticks; i++) {
        const t = (durationSec * i) / ticks;
        const mark = document.createElement('span');
        mark.className = 'tl-tick';
        mark.style.left = pct(t) + '%';
        mark.textContent = t.toFixed(durationSec < 10 ? 1 : 0) + 's';
        ruler.appendChild(mark);
      }
      // Keyframe dots
      for (let i = 0; i < keyframesSec.length; i++) {
        const dot = document.createElement('span');
        dot.className = 'tl-kf-dot';
        dot.style.left = pct(keyframesSec[i]) + '%';
        ruler.appendChild(dot);
      }
    }

    function renderTrim() {
      while (trimLane.firstChild) trimLane.removeChild(trimLane.firstChild);
      const tStart = Math.max(0, state.trimStartSec || 0);
      const tEnd = Math.min(durationSec, state.trimEndSec != null ? state.trimEndSec : durationSec);

      const bar = document.createElement('div');
      bar.className = 'tl-trim-bar';
      bar.style.left = pct(tStart) + '%';
      bar.style.width = Math.max(0.5, pct(tEnd - tStart)) + '%';

      const handleIn = document.createElement('button');
      handleIn.type = 'button';
      handleIn.className = 'tl-handle tl-handle-l';
      handleIn.setAttribute('aria-label', 'Trim in handle');
      handleIn.title = 'Drag to trim start (I)';

      const handleOut = document.createElement('button');
      handleOut.type = 'button';
      handleOut.className = 'tl-handle tl-handle-r';
      handleOut.setAttribute('aria-label', 'Trim out handle');
      handleOut.title = 'Drag to trim end (O)';

      bar.appendChild(handleIn);
      bar.appendChild(handleOut);
      trimLane.appendChild(bar);

      let origStart = tStart;
      let origEnd = tEnd;
      attachDrag(handleIn, trimLane, (me) => {
        const nt = Math.max(0, Math.min(origEnd - 0.1, clientXToTime(trimLane, me.clientX)));
        bar.style.left = pct(nt) + '%';
        bar.style.width = Math.max(0.5, pct(origEnd - nt)) + '%';
        if (cb.onTrimChange) cb.onTrimChange(nt, origEnd, false);
      }, () => {
        if (cb.onTrimChange) cb.onTrimChange(state.trimStartSec, state.trimEndSec, true);
      });
      attachDrag(handleOut, trimLane, (me) => {
        const nt = Math.max(origStart + 0.1, Math.min(durationSec, clientXToTime(trimLane, me.clientX)));
        bar.style.width = Math.max(0.5, pct(nt - origStart)) + '%';
        if (cb.onTrimChange) cb.onTrimChange(origStart, nt, false);
      }, () => {
        if (cb.onTrimChange) cb.onTrimChange(state.trimStartSec, state.trimEndSec, true);
      });
    }

    function renderRedactions() {
      while (redactionLane.firstChild) redactionLane.removeChild(redactionLane.firstChild);
      const list = state.redactions || [];
      for (let i = 0; i < list.length; i++) {
        const box = list[i];
        const seg = document.createElement('div');
        seg.className = 'tl-seg tl-seg-redact tl-mode-' + box.mode + (box.id === selectedRedactionId ? ' is-selected' : '');
        seg.style.left = pct(box.startSec) + '%';
        seg.style.width = Math.max(1.2, pct(box.endSec - box.startSec)) + '%';
        seg.title = box.label + ' (' + box.mode + ': ' + box.startSec.toFixed(1) + 's–' + box.endSec.toFixed(1) + 's)';

        const text = document.createElement('span');
        text.className = 'tl-seg-label';
        text.textContent = box.label || box.mode;

        const hl = document.createElement('button');
        hl.type = 'button';
        hl.className = 'tl-handle tl-handle-l';
        hl.setAttribute('aria-label', 'Redaction start handle');

        const hr = document.createElement('button');
        hr.type = 'button';
        hr.className = 'tl-handle tl-handle-r';
        hr.setAttribute('aria-label', 'Redaction end handle');

        seg.appendChild(hl);
        seg.appendChild(text);
        seg.appendChild(hr);
        redactionLane.appendChild(seg);

        seg.addEventListener('pointerdown', (ev) => {
          if (ev.target === hl || ev.target === hr) return;
          if (cb.onSelectRedaction) cb.onSelectRedaction(box.id);
        });

        attachDrag(hl, redactionLane, (me) => {
          const nt = Math.max(0, Math.min(box.endSec - 0.1, clientXToTime(redactionLane, me.clientX)));
          if (cb.onUpdateRedaction) cb.onUpdateRedaction(box.id, { startSec: nt }, false);
        }, () => {
          if (cb.onUpdateRedaction) cb.onUpdateRedaction(box.id, {}, true);
        });

        attachDrag(hr, redactionLane, (me) => {
          const nt = Math.max(box.startSec + 0.1, Math.min(durationSec, clientXToTime(redactionLane, me.clientX)));
          if (cb.onUpdateRedaction) cb.onUpdateRedaction(box.id, { endSec: nt }, false);
        }, () => {
          if (cb.onUpdateRedaction) cb.onUpdateRedaction(box.id, {}, true);
        });
      }
    }

    function renderWaveform() {
      const w = Math.max(300, audioLane.clientWidth || 800);
      const h = 44;
      if (waveCanvas.width !== w) waveCanvas.width = w;
      waveCanvas.height = h;
      const ctx = waveCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(137, 180, 250, 0.45)';
      const mid = h / 2;
      if (!peaks || peaks.length === 0) {
        ctx.fillRect(0, mid - 1, w, 2);
        return;
      }
      const step = w / peaks.length;
      for (let i = 0; i < peaks.length; i++) {
        const p = peaks[i];
        const amp = Math.max(0.02, Math.max(Math.abs(p.min), Math.abs(p.max)));
        const bh = Math.max(2, amp * (h - 6));
        ctx.fillRect(i * step, mid - bh / 2, Math.max(1, step - 0.6), bh);
      }
    }

    function renderAudioRanges() {
      while (audioRangesLayer.firstChild) audioRangesLayer.removeChild(audioRangesLayer.firstChild);
      const list = state.audioRanges || [];
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const seg = document.createElement('div');
        seg.className = 'tl-seg tl-seg-audio tl-audio-' + r.mode + (r.id === selectedAudioRangeId ? ' is-selected' : '');
        seg.style.left = pct(r.startSec) + '%';
        seg.style.width = Math.max(1.2, pct(r.endSec - r.startSec)) + '%';

        const text = document.createElement('span');
        text.className = 'tl-seg-label';
        text.textContent = r.mode === 'bleep' ? '1kHz Bleep' : 'Mute';

        const hl = document.createElement('button');
        hl.type = 'button';
        hl.className = 'tl-handle tl-handle-l';
        hl.setAttribute('aria-label', 'Audio range start handle');

        const hr = document.createElement('button');
        hr.type = 'button';
        hr.className = 'tl-handle tl-handle-r';
        hr.setAttribute('aria-label', 'Audio range end handle');

        seg.appendChild(hl);
        seg.appendChild(text);
        seg.appendChild(hr);
        audioRangesLayer.appendChild(seg);

        seg.addEventListener('pointerdown', (ev) => {
          if (ev.target === hl || ev.target === hr) return;
          if (cb.onSelectAudioRange) cb.onSelectAudioRange(r.id);
        });

        attachDrag(hl, audioLane, (me) => {
          const nt = Math.max(0, Math.min(r.endSec - 0.1, clientXToTime(audioLane, me.clientX)));
          if (cb.onUpdateAudioRange) cb.onUpdateAudioRange(r.id, { startSec: nt }, false);
        }, () => {
          if (cb.onUpdateAudioRange) cb.onUpdateAudioRange(r.id, {}, true);
        });

        attachDrag(hr, audioLane, (me) => {
          const nt = Math.max(r.startSec + 0.1, Math.min(durationSec, clientXToTime(audioLane, me.clientX)));
          if (cb.onUpdateAudioRange) cb.onUpdateAudioRange(r.id, { endSec: nt }, false);
        }, () => {
          if (cb.onUpdateAudioRange) cb.onUpdateAudioRange(r.id, {}, true);
        });
      }
    }

    function updatePlayhead() {
      const laneLeft = trimLane.offsetLeft || 64;
      const laneWidth = trimLane.offsetWidth || (wrap.clientWidth - laneLeft);
      const frac = durationSec > 0 ? Math.max(0, Math.min(1, currentTimeSec / durationSec)) : 0;
      playhead.style.left = (laneLeft + frac * laneWidth) + 'px';
    }

    function renderAll() {
      renderRuler();
      renderTrim();
      renderRedactions();
      renderWaveform();
      renderAudioRanges();
      updatePlayhead();
    }

    renderAll();

    return {
      update(next) {
        if (next.durationSec != null) durationSec = Math.max(0.5, Number(next.durationSec) || 10);
        if (next.currentTimeSec != null) currentTimeSec = Math.max(0, Math.min(durationSec, Number(next.currentTimeSec) || 0));
        if (next.state) state = next.state;
        if ('selectedRedactionId' in next) selectedRedactionId = next.selectedRedactionId;
        if ('selectedAudioRangeId' in next) selectedAudioRangeId = next.selectedAudioRangeId;
        if (next.peaks) peaks = next.peaks;
        if (next.keyframesSec) keyframesSec = next.keyframesSec;
        if (next.snapEnabled != null) snapEnabled = Boolean(next.snapEnabled);
        renderAll();
      },
      setPlayhead(t) {
        currentTimeSec = Math.max(0, Math.min(durationSec, Number(t) || 0));
        updatePlayhead();
      },
      resize() {
        renderWaveform();
        updatePlayhead();
      }
    };
  }

  return {
    snapTimeToKeyframes,
    createTimelineUI
  };
});
