/* ==========================================================================
   apps/local-media-studio/audio-engine.js
   Peak waveform bucketing, mute / 1 kHz bleep synthesis with de-click ramps,
   clipping-safe normalization, and AudioWorklet/OfflineAudioContext helpers.
   Zero external dependencies. UMD: window.MediaAudioEngine / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaAudioEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_BLEEP_HZ = 1000;
  const DEFAULT_BLEEP_AMP = 0.35;
  const DEFAULT_FADE_MS = 5;

  function clampSample(v) {
    if (!Number.isFinite(v)) return 0;
    if (v > 1) return 1;
    if (v < -1) return -1;
    return v;
  }

  function dbToLinear(db) {
    return Math.pow(10, Number(db) / 20);
  }

  function linearToDb(lin) {
    if (!lin || lin <= 0) return -Infinity;
    return 20 * Math.log10(lin);
  }

  function mixDownToMono(channelsInput) {
    const channels = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    if (channels.length === 0 || !channels[0]) return new Float32Array(0);
    const len = channels[0].length;
    if (channels.length === 1) return new Float32Array(channels[0]);
    const mono = new Float32Array(len);
    const inv = 1 / channels.length;
    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let c = 0; c < channels.length; c++) sum += channels[c][i] || 0;
      mono[i] = sum * inv;
    }
    return mono;
  }

  function buildPeaks(samplesInput, numBuckets) {
    const count = Math.max(1, Math.round(numBuckets || 200));
    const samples = Array.isArray(samplesInput) ? mixDownToMono(samplesInput) : (samplesInput || new Float32Array(0));
    const peaks = new Array(count);
    if (samples.length === 0) {
      for (let i = 0; i < count; i++) peaks[i] = { min: 0, max: 0, rms: 0 };
      return peaks;
    }

    const bucketSize = samples.length / count;
    for (let b = 0; b < count; b++) {
      const start = Math.floor(b * bucketSize);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((b + 1) * bucketSize)));
      let min = Infinity;
      let max = -Infinity;
      let sumSq = 0;
      let n = 0;
      for (let i = start; i < end; i++) {
        const s = clampSample(samples[i]);
        if (s < min) min = s;
        if (s > max) max = s;
        sumSq += s * s;
        n++;
      }
      peaks[b] = {
        min: n ? min : 0,
        max: n ? max : 0,
        rms: n ? Math.sqrt(sumSq / n) : 0
      };
    }
    return peaks;
  }

  function normalizeRange(range) {
    const r = range || {};
    const startSec = Math.max(0, Number.isFinite(Number(r.startSec)) ? Number(r.startSec) : 0);
    const rawEnd = Number.isFinite(Number(r.endSec)) ? Number(r.endSec) : startSec + 1;
    const endSec = Math.max(startSec, rawEnd);
    const mode = r.mode === 'bleep' ? 'bleep' : 'mute';
    const freqHz = Math.max(200, Math.min(4000, Number(r.freqHz) || DEFAULT_BLEEP_HZ));
    const amplitude = Math.max(0.05, Math.min(0.85, Number(r.amplitude) || DEFAULT_BLEEP_AMP));
    return {
      id: typeof r.id === 'string' && r.id ? r.id : 'audio-' + Math.random().toString(36).slice(2, 8),
      startSec,
      endSec,
      mode,
      freqHz,
      amplitude
    };
  }

  function isRangeActiveAt(range, timeSec) {
    if (!range) return false;
    return timeSec >= range.startSec && timeSec < range.endSec;
  }

  function applyAudioRanges(channelsInput, sampleRate, ranges, options) {
    const opts = options || {};
    const sr = Math.max(1, Number(sampleRate) || 48000);
    const inPlace = Boolean(opts.inPlace);
    const timeOffsetSec = Math.max(0, Number(opts.timeOffsetSec) || 0);
    const fadeSamples = Math.max(1, Math.round((sr * (opts.fadeMs != null ? opts.fadeMs : DEFAULT_FADE_MS)) / 1000));

    const srcChannels = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    const channels = inPlace ? srcChannels : srcChannels.map((ch) => new Float32Array(ch));
    const list = Array.isArray(ranges) ? ranges.map(normalizeRange) : [];
    if (list.length === 0 || channels.length === 0) return channels;

    const totalLen = channels[0].length;
    for (let r = 0; r < list.length; r++) {
      const range = list[r];
      const relStart = range.startSec - timeOffsetSec;
      const relEnd = range.endSec - timeOffsetSec;
      const sIdx = Math.max(0, Math.floor(relStart * sr));
      const eIdx = Math.min(totalLen, Math.ceil(relEnd * sr));
      if (eIdx <= sIdx) continue;

      const regionLen = eIdx - sIdx;
      const ramp = Math.min(fadeSamples, Math.floor(regionLen / 2));

      for (let i = sIdx; i < eIdx; i++) {
        const local = i - sIdx;
        let env = 1;
        if (ramp > 0) {
          if (local < ramp) env = local / ramp;
          else if (local >= regionLen - ramp) env = (regionLen - 1 - local) / ramp;
        }
        if (range.mode === 'mute') {
          const keep = 1 - env;
          for (let c = 0; c < channels.length; c++) {
            channels[c][i] = channels[c][i] * keep;
          }
        } else {
          // 1 kHz bleep tone with smooth fade envelope to avoid clicks
          const t = (i / sr) + timeOffsetSec;
          const tone = Math.sin(2 * Math.PI * range.freqHz * t) * range.amplitude * env;
          for (let c = 0; c < channels.length; c++) {
            channels[c][i] = clampSample(tone);
          }
        }
      }
    }
    return channels;
  }

  function measurePeak(channelsInput) {
    const channels = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    let peak = 0;
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      if (!ch) continue;
      for (let i = 0; i < ch.length; i++) {
        const abs = Math.abs(ch[i] || 0);
        if (abs > peak) peak = abs;
      }
    }
    return peak;
  }

  function measureRms(channelsInput) {
    const channels = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    let sumSq = 0;
    let total = 0;
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      if (!ch) continue;
      for (let i = 0; i < ch.length; i++) {
        const v = ch[i] || 0;
        sumSq += v * v;
        total++;
      }
    }
    return total > 0 ? Math.sqrt(sumSq / total) : 0;
  }

  function applyVolume(channelsInput, gainLinear, options) {
    const opts = options || {};
    const src = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    const channels = opts.inPlace ? src : src.map((ch) => new Float32Array(ch));
    const gain = Math.max(0, Math.min(8, Number.isFinite(Number(gainLinear)) ? Number(gainLinear) : 1));
    let clipped = false;
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      for (let i = 0; i < ch.length; i++) {
        const raw = ch[i] * gain;
        if (raw > 1 || raw < -1) clipped = true;
        ch[i] = clampSample(raw);
      }
    }
    return { channels, gainLinear: gain, clipped };
  }

  function normalizeGain(channelsInput, options) {
    const opts = options || {};
    const targetPeakDb = opts.targetPeakDb != null ? Number(opts.targetPeakDb) : -1.0;
    const maxGainDb = opts.maxGainDb != null ? Number(opts.maxGainDb) : 18.0;
    const targetLinear = Math.min(0.99, dbToLinear(targetPeakDb));
    const maxLinear = dbToLinear(maxGainDb);

    const src = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    const channels = opts.inPlace ? src : src.map((ch) => new Float32Array(ch));
    const peakBefore = measurePeak(channels);

    if (peakBefore <= 1e-6) {
      return {
        channels,
        peakBefore,
        peakAfter: peakBefore,
        gainLinear: 1,
        gainDb: 0,
        clipped: false
      };
    }

    const desired = targetLinear / peakBefore;
    const gainLinear = Math.min(maxLinear, desired);
    const applied = applyVolume(channels, gainLinear, { inPlace: true });
    const peakAfter = measurePeak(applied.channels);

    return {
      channels: applied.channels,
      peakBefore,
      peakAfter,
      gainLinear,
      gainDb: linearToDb(gainLinear),
      clipped: applied.clipped
    };
  }

  function sliceChannels(channelsInput, sampleRate, trimStartSec, trimEndSec) {
    const src = Array.isArray(channelsInput) ? channelsInput : [channelsInput];
    const sr = Math.max(1, Number(sampleRate) || 48000);
    if (src.length === 0 || !src[0]) return [];
    const total = src[0].length;
    const sIdx = Math.max(0, Math.min(total, Math.floor((trimStartSec || 0) * sr)));
    const eIdx = trimEndSec != null
      ? Math.max(sIdx, Math.min(total, Math.ceil(trimEndSec * sr)))
      : total;
    return src.map((ch) => ch.slice(sIdx, eIdx));
  }

  async function decodeAudioBuffer(arrayBuffer) {
    const Ctx = (typeof AudioContext !== 'undefined' && AudioContext)
      || (typeof webkitAudioContext !== 'undefined' && webkitAudioContext)
      || null;
    if (!Ctx) return null;
    const ctx = new Ctx();
    try {
      const copy = arrayBuffer.slice(0);
      const buffer = await ctx.decodeAudioData(copy);
      const channels = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        channels.push(new Float32Array(buffer.getChannelData(c)));
      }
      return {
        sampleRate: buffer.sampleRate,
        durationSec: buffer.duration,
        channels
      };
    } catch (_) {
      return null;
    } finally {
      if (typeof ctx.close === 'function') {
        try { await ctx.close(); } catch (_) { /* ignore */ }
      }
    }
  }

  function isWorkletAvailable() {
    return typeof AudioWorkletNode === 'function';
  }

  return {
    DEFAULT_BLEEP_HZ,
    DEFAULT_BLEEP_AMP,
    dbToLinear,
    linearToDb,
    mixDownToMono,
    buildPeaks,
    normalizeRange,
    isRangeActiveAt,
    applyAudioRanges,
    measurePeak,
    measureRms,
    applyVolume,
    normalizeGain,
    sliceChannels,
    decodeAudioBuffer,
    isWorkletAvailable
  };
});
