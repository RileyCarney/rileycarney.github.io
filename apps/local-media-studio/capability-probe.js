/* ==========================================================================
   apps/local-media-studio/capability-probe.js
   Live codec matrix (isConfigSupported), WebGPU adapter check, OPFS &
   screen-capture / iframe detection with graceful fallback recommendations.
   Zero external dependencies. UMD: window.MediaCapabilityProbe / module.exports.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MediaCapabilityProbe = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_VIDEO_PROBES = [
    { key: 'vp9', label: 'VP9', codec: 'vp09.00.10.08', width: 1280, height: 720, bitrate: 2500000, framerate: 30 },
    { key: 'vp8', label: 'VP8', codec: 'vp8', width: 1280, height: 720, bitrate: 2500000, framerate: 30 },
    { key: 'h264', label: 'H.264 (AVC)', codec: 'avc1.42001f', width: 1280, height: 720, bitrate: 2500000, framerate: 30, avc: { format: 'avc' } }
  ];

  const DEFAULT_AUDIO_PROBES = [
    { key: 'opus', label: 'Opus', codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 96000 },
    { key: 'aac', label: 'AAC-LC', codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }
  ];

  function getEnv(customEnv) {
    if (customEnv) return customEnv;
    const g = typeof globalThis !== 'undefined' ? globalThis : {};
    return {
      VideoEncoder: g.VideoEncoder || null,
      VideoDecoder: g.VideoDecoder || null,
      AudioEncoder: g.AudioEncoder || null,
      AudioDecoder: g.AudioDecoder || null,
      MediaRecorder: g.MediaRecorder || null,
      AudioWorkletNode: g.AudioWorkletNode || null,
      navigator: g.navigator || null,
      document: g.document || null,
      window: g.window || null
    };
  }

  function isInIframe(env) {
    const win = env.window;
    if (!win) return false;
    try {
      return win.self !== win.top;
    } catch (_) {
      return true;
    }
  }

  async function probeVideoEncoder(spec, customEnv) {
    const env = getEnv(customEnv);
    if (!env.VideoEncoder || typeof env.VideoEncoder.isConfigSupported !== 'function') {
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        hardwareAccelerated: false,
        reason: 'WebCodecs VideoEncoder API unavailable'
      };
    }

    const baseConfig = {
      codec: spec.codec,
      width: spec.width || 1280,
      height: spec.height || 720,
      bitrate: spec.bitrate || 2500000,
      framerate: spec.framerate || 30
    };
    if (spec.avc) baseConfig.avc = spec.avc;

    try {
      const hw = await env.VideoEncoder.isConfigSupported(
        Object.assign({}, baseConfig, { hardwareAcceleration: 'prefer-hardware' })
      );
      if (hw && hw.supported) {
        return {
          key: spec.key,
          label: spec.label,
          codec: spec.codec,
          supported: true,
          hardwareAccelerated: true,
          reason: 'Supported (hardware preferred)'
        };
      }
    } catch (_) {
      // fall through to generic check
    }

    try {
      const res = await env.VideoEncoder.isConfigSupported(baseConfig);
      if (res && res.supported) {
        return {
          key: spec.key,
          label: spec.label,
          codec: spec.codec,
          supported: true,
          hardwareAccelerated: false,
          reason: 'Supported (software)'
        };
      }
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        hardwareAccelerated: false,
        reason: spec.label + ' encoder unavailable on this browser/OS'
      };
    } catch (err) {
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        hardwareAccelerated: false,
        reason: (err && err.message) || 'Encoder probe failed'
      };
    }
  }

  async function probeAudioEncoder(spec, customEnv) {
    const env = getEnv(customEnv);
    if (!env.AudioEncoder || typeof env.AudioEncoder.isConfigSupported !== 'function') {
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        reason: 'WebCodecs AudioEncoder API unavailable'
      };
    }

    try {
      const res = await env.AudioEncoder.isConfigSupported({
        codec: spec.codec,
        sampleRate: spec.sampleRate || 48000,
        numberOfChannels: spec.numberOfChannels || 2,
        bitrate: spec.bitrate || 96000
      });
      if (res && res.supported) {
        return {
          key: spec.key,
          label: spec.label,
          codec: spec.codec,
          supported: true,
          reason: 'Supported'
        };
      }
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        reason: spec.label + ' audio encoder unavailable'
      };
    } catch (err) {
      return {
        key: spec.key,
        label: spec.label,
        codec: spec.codec,
        supported: false,
        reason: (err && err.message) || 'Audio encoder probe failed'
      };
    }
  }

  async function probeWebGPU(customEnv) {
    const env = getEnv(customEnv);
    const nav = env.navigator;
    if (!nav || !nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return {
        available: false,
        adapterName: null,
        fallbackReason: 'WebGPU unavailable — using Canvas 2D fallback'
      };
    }
    try {
      const adapter = await nav.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) {
        return {
          available: false,
          adapterName: null,
          fallbackReason: 'No WebGPU adapter found — using Canvas 2D fallback'
        };
      }
      let adapterName = 'WebGPU Adapter';
      if (adapter.info && (adapter.info.device || adapter.info.description)) {
        adapterName = adapter.info.description || adapter.info.device;
      }
      return {
        available: true,
        adapterName,
        fallbackReason: null
      };
    } catch (err) {
      return {
        available: false,
        adapterName: null,
        fallbackReason: (err && err.message) || 'WebGPU initialization failed — using Canvas 2D fallback'
      };
    }
  }

  async function probeOpfs(customEnv) {
    const env = getEnv(customEnv);
    const nav = env.navigator;
    if (!nav || !nav.storage || typeof nav.storage.getDirectory !== 'function') {
      return {
        available: false,
        reason: 'OPFS unavailable — using bounded in-memory chunk buffer'
      };
    }
    try {
      await nav.storage.getDirectory();
      return { available: true, reason: 'OPFS scratch ready (purged on close)' };
    } catch (err) {
      return {
        available: false,
        reason: 'OPFS restricted (private mode/iframe) — using bounded in-memory buffer'
      };
    }
  }

  function probeScreenCapture(customEnv) {
    const env = getEnv(customEnv);
    const inIframe = isInIframe(env);
    if (inIframe) {
      return {
        available: false,
        inIframe: true,
        reason: 'Screen capture is disabled inside an embedded iframe. Open standalone to record.'
      };
    }
    const doc = env.document;
    const policy = doc && (doc.permissionsPolicy || doc.featurePolicy);
    if (policy && typeof policy.allowsFeature === 'function') {
      try {
        if (!policy.allowsFeature('display-capture')) {
          return {
            available: false,
            inIframe: false,
            reason: 'Permissions-Policy blocks display-capture in this context.'
          };
        }
      } catch (_) {
        // ignore
      }
    }
    const nav = env.navigator;
    if (!nav || !nav.mediaDevices || typeof nav.mediaDevices.getDisplayMedia !== 'function') {
      return {
        available: false,
        inIframe: false,
        reason: 'getDisplayMedia() is not supported in this browser.'
      };
    }
    return { available: true, inIframe: false, reason: 'Ready to record screen clip' };
  }

  function buildPresets(videoEncoders, audioEncoders, mediaRecorderAvailable) {
    const mr = mediaRecorderAvailable;
    const vp9 = videoEncoders.vp9 || { supported: false, hardwareAccelerated: false };
    const vp8 = videoEncoders.vp8 || { supported: false, hardwareAccelerated: false };
    const h264 = videoEncoders.h264 || { supported: false, hardwareAccelerated: false };
    const opus = audioEncoders.opus || { supported: false };
    const aac = audioEncoders.aac || { supported: false };

    const presets = [];

    presets.push({
      id: 'webm-vp9',
      label: 'WebM (VP9 + Opus)',
      container: 'webm',
      videoCodec: 'vp9',
      audioCodec: opus.supported ? 'opus' : null,
      enabled: vp9.supported || mr,
      mode: vp9.supported ? (vp9.hardwareAccelerated ? 'webcodecs-hw' : 'webcodecs-sw') : (mr ? 'mediarecorder-fallback' : 'unavailable'),
      badge: vp9.supported ? (vp9.hardwareAccelerated ? 'HW' : 'SW') : (mr ? 'MR Fallback' : 'Unavailable'),
      reason: vp9.supported
        ? (vp9.hardwareAccelerated ? 'WebCodecs VP9 (hardware preferred)' : 'WebCodecs VP9 (software)')
        : (mr ? 'VP9 WebCodecs unavailable — MediaRecorder fallback enabled' : 'VP9 encoder unavailable — try GIF or WAV')
    });

    presets.push({
      id: 'webm-vp8',
      label: 'WebM (VP8 + Opus)',
      container: 'webm',
      videoCodec: 'vp8',
      audioCodec: opus.supported ? 'opus' : null,
      enabled: vp8.supported || mr,
      mode: vp8.supported ? (vp8.hardwareAccelerated ? 'webcodecs-hw' : 'webcodecs-sw') : (mr ? 'mediarecorder-fallback' : 'unavailable'),
      badge: vp8.supported ? (vp8.hardwareAccelerated ? 'HW' : 'SW') : (mr ? 'MR Fallback' : 'Unavailable'),
      reason: vp8.supported
        ? 'WebCodecs VP8 ready'
        : (mr ? 'VP8 WebCodecs unavailable — MediaRecorder fallback enabled' : 'VP8 encoder unavailable')
    });

    presets.push({
      id: 'mp4-h264',
      label: 'MP4 (H.264 + AAC)',
      container: 'mp4',
      videoCodec: 'h264',
      audioCodec: aac.supported ? 'aac' : null,
      enabled: h264.supported,
      mode: h264.supported ? (h264.hardwareAccelerated ? 'webcodecs-hw' : 'webcodecs-sw') : 'unavailable',
      badge: h264.supported ? (h264.hardwareAccelerated ? 'HW' : 'SW') : 'Unavailable',
      reason: h264.supported
        ? (aac.supported ? 'WebCodecs H.264 + AAC ready' : 'WebCodecs H.264 ready (video only — AAC encoder unavailable)')
        : 'H.264 encoder unavailable — use WebM VP9'
    });

    presets.push({
      id: 'audio-wav',
      label: 'Audio Only (WAV PCM)',
      container: 'wav',
      videoCodec: null,
      audioCodec: 'pcm',
      enabled: true,
      mode: 'pure-js',
      badge: 'Instant',
      reason: 'Pure-JS lossless 16-bit PCM WAV export'
    });

    presets.push({
      id: 'audio-opus',
      label: 'Audio Only (Opus WebM)',
      container: 'webm',
      videoCodec: null,
      audioCodec: 'opus',
      enabled: opus.supported,
      mode: opus.supported ? 'webcodecs-sw' : 'unavailable',
      badge: opus.supported ? 'WebCodecs' : 'Unavailable',
      reason: opus.supported ? 'Compact WebM Opus audio extraction' : 'Opus encoder unavailable — use WAV PCM'
    });

    presets.push({
      id: 'gif',
      label: 'Animated GIF (≤15 s)',
      container: 'gif',
      videoCodec: null,
      audioCodec: null,
      enabled: true,
      mode: 'pure-js',
      badge: 'Pure JS',
      reason: 'Compact RGB332 LZW GIF for GitHub PRs/issues (max 15 s)'
    });

    return presets;
  }

  function selectPreset(matrix, requestedId) {
    const presets = (matrix && matrix.presets) || [];
    const req = presets.find((p) => p.id === requestedId);
    if (req && req.enabled) {
      return { preset: req, fellBack: false, message: req.reason };
    }
    const recommended = presets.find((p) => p.id === matrix.recommendedPreset && p.enabled)
      || presets.find((p) => p.enabled)
      || null;
    if (!recommended) {
      return { preset: null, fellBack: true, message: 'No supported export presets found.' };
    }
    return {
      preset: recommended,
      fellBack: true,
      message: (req ? req.reason : 'Requested preset unavailable') + ' — switched to ' + recommended.label
    };
  }

  async function probeAll(customEnv) {
    const env = getEnv(customEnv);
    const hasWebCodecs = Boolean(env.VideoEncoder && env.VideoDecoder);
    const hasMediaRecorder = typeof env.MediaRecorder === 'function';
    const hasAudioWorklet = typeof env.AudioWorkletNode === 'function';

    const videoResults = await Promise.all(DEFAULT_VIDEO_PROBES.map((s) => probeVideoEncoder(s, env)));
    const audioResults = await Promise.all(DEFAULT_AUDIO_PROBES.map((s) => probeAudioEncoder(s, env)));

    const videoEncoders = {};
    for (let i = 0; i < videoResults.length; i++) videoEncoders[videoResults[i].key] = videoResults[i];
    const audioEncoders = {};
    for (let i = 0; i < audioResults.length; i++) audioEncoders[audioResults[i].key] = audioResults[i];

    const [webgpu, opfs] = await Promise.all([probeWebGPU(env), probeOpfs(env)]);
    const screenCapture = probeScreenCapture(env);
    const presets = buildPresets(videoEncoders, audioEncoders, hasMediaRecorder);

    let recommendedPreset = 'audio-wav';
    if (presets.find((p) => p.id === 'webm-vp9' && p.enabled)) recommendedPreset = 'webm-vp9';
    else if (presets.find((p) => p.id === 'mp4-h264' && p.enabled)) recommendedPreset = 'mp4-h264';
    else if (presets.find((p) => p.id === 'webm-vp8' && p.enabled)) recommendedPreset = 'webm-vp8';

    let encoderSummary = 'GIF / WAV Only';
    if (videoEncoders.vp9.supported && videoEncoders.vp9.hardwareAccelerated) encoderSummary = 'WebCodecs HW';
    else if (videoEncoders.h264.supported && videoEncoders.h264.hardwareAccelerated) encoderSummary = 'WebCodecs HW';
    else if (videoEncoders.vp9.supported || videoEncoders.vp8.supported || videoEncoders.h264.supported) encoderSummary = 'WebCodecs SW';
    else if (hasMediaRecorder) encoderSummary = 'MediaRecorder fallback';

    return {
      webcodecs: hasWebCodecs,
      videoEncoders,
      audioEncoders,
      webgpu,
      opfs,
      audioWorklet: hasAudioWorklet,
      mediaRecorder: hasMediaRecorder,
      screenCapture,
      presets,
      recommendedPreset,
      encoderSummary
    };
  }

  return {
    DEFAULT_VIDEO_PROBES,
    DEFAULT_AUDIO_PROBES,
    isInIframe,
    probeVideoEncoder,
    probeAudioEncoder,
    probeWebGPU,
    probeOpfs,
    probeScreenCapture,
    selectPreset,
    probeAll
  };
});
