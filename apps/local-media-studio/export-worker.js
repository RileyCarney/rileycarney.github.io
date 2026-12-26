/* ==========================================================================
   apps/local-media-studio/export-worker.js
   Dedicated Web Worker for local Decode -> Filter -> Encode -> Mux export.
   Enforces strict try/finally frame.close() lifecycle, frame leak tracking,
   encoder encodeQueueSize backpressure, and OPFS scratch cleanup.
   ========================================================================== */
'use strict';

if (typeof importScripts === 'function') {
  importScripts('demux-mux.js', 'audio-engine.js', 'canvas-fallback.js', 'opfs-scratch.js');
}

const MAX_ENCODE_QUEUE = 8;
let cancelled = false;
let activeScratch = null;

function post(msg, transfer) {
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
    self.postMessage(msg, transfer || []);
  }
}

function waitForDequeue(encoder, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      if (encoder && typeof encoder.removeEventListener === 'function') {
        try { encoder.removeEventListener('dequeue', done); } catch (_) { /* ignore */ }
      }
      resolve();
    };
    if (encoder && typeof encoder.addEventListener === 'function') {
      encoder.addEventListener('dequeue', done, { once: true });
    }
    setTimeout(done, timeoutMs || 40);
  });
}

async function respectBackpressure(encoder) {
  let spins = 0;
  while (encoder && encoder.encodeQueueSize > MAX_ENCODE_QUEUE && !cancelled && spins < 250) {
    spins++;
    await waitForDequeue(encoder, 30);
  }
}

function closeCodecSafe(codec) {
  if (!codec) return;
  try {
    if (codec.state !== 'closed' && typeof codec.close === 'function') {
      codec.close();
    }
  } catch (_) {
    // ignore close errors during teardown
  }
}

function processAudioChannels(pcmChannels, sampleRate, projectState) {
  const AudioEng = self.MediaAudioEngine;
  const trimStart = Math.max(0, Number(projectState.trimStartSec) || 0);
  const trimEnd = projectState.trimEndSec != null ? Number(projectState.trimEndSec) : undefined;
  let channels = AudioEng.sliceChannels(pcmChannels, sampleRate, trimStart, trimEnd);
  if (Array.isArray(projectState.audioRanges) && projectState.audioRanges.length > 0) {
    channels = AudioEng.applyAudioRanges(channels, sampleRate, projectState.audioRanges, {
      timeOffsetSec: trimStart,
      inPlace: true
    });
  }
  const volume = Number.isFinite(Number(projectState.volume)) ? Number(projectState.volume) : 1;
  if (volume !== 1) {
    channels = AudioEng.applyVolume(channels, volume, { inPlace: true }).channels;
  }
  if (projectState.normalizeAudio) {
    channels = AudioEng.normalizeGain(channels, { targetPeakDb: -1.0, inPlace: true }).channels;
  }
  return channels;
}

async function handleWavExport(jobId, payload) {
  const Demux = self.MediaDemuxMux;
  const Scratch = self.MediaOpfsScratch;
  const projectState = payload.projectState || {};
  const audioData = payload.audioPcm;

  if (!audioData || !Array.isArray(audioData.channels) || audioData.channels.length === 0) {
    throw new Error('No decoded audio samples available for WAV export.');
  }

  post({ type: 'progress', jobId, pct: 25, stage: 'Processing audio ranges…', openFrames: 0 });
  const channels = processAudioChannels(audioData.channels, audioData.sampleRate, projectState);

  if (cancelled) return;
  post({ type: 'progress', jobId, pct: 70, stage: 'Encoding 16-bit WAV PCM…', openFrames: 0 });
  const wavBytes = Demux.encodeWav(channels, audioData.sampleRate, { bitsPerSample: 16 });

  activeScratch = Scratch.createScratchSession({ sessionId: 'wav-' + jobId });
  await activeScratch.init();
  await activeScratch.writeChunk(wavBytes);
  const finalized = await activeScratch.finalize('audio/wav');
  activeScratch = null;

  post(
    {
      type: 'complete',
      jobId,
      buffer: finalized.bytes.buffer,
      mimeType: 'audio/wav',
      extension: 'wav',
      totalBytes: finalized.totalBytes,
      scratchMode: finalized.mode,
      openFrames: 0,
      frameStats: { openFrames: 0, totalCreated: 0, totalClosed: 0 }
    },
    [finalized.bytes.buffer]
  );
}

async function handleGifExport(jobId, payload) {
  const Demux = self.MediaDemuxMux;
  const Fallback = self.MediaCanvasFallback;
  const Scratch = self.MediaOpfsScratch;
  const tracker = Fallback.createFrameTracker();
  const projectState = payload.projectState || {};
  const exportConfig = payload.exportConfig || {};
  const rawFrames = payload.rawFrames || [];

  if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
    throw new Error('No frames supplied for Animated GIF export.');
  }

  const outW = Math.max(2, Math.round(exportConfig.width || 480));
  const outH = Math.max(2, Math.round(exportConfig.height || 270));
  const backend = Fallback.createCanvasFilterBackend({ willReadFrequently: true });
  await backend.init();

  const gifFrames = [];
  try {
    for (let i = 0; i < rawFrames.length; i++) {
      if (cancelled) break;
      const item = rawFrames[i];
      const bitmap = item.bitmap ? tracker.track(item.bitmap) : null;
      try {
        if (bitmap) {
          const res = backend.renderFrame(bitmap, outW, outH, {
            timeSec: item.timeSec || 0,
            redactions: projectState.redactions || [],
            crop: projectState.crop || null,
            brightness: projectState.brightness,
            contrast: projectState.contrast
          });
          const ctx = res.canvas.getContext('2d', { willReadFrequently: true });
          const imgData = ctx.getImageData(0, 0, outW, outH);
          gifFrames.push({
            rgba: new Uint8ClampedArray(imgData.data),
            delayMs: item.delayMs || exportConfig.frameDelayMs || 100
          });
        } else if (item.rgba) {
          gifFrames.push({
            rgba: item.rgba,
            delayMs: item.delayMs || exportConfig.frameDelayMs || 100
          });
        }
      } finally {
        if (bitmap) tracker.close(bitmap);
      }
      if (i % 4 === 0 || i === rawFrames.length - 1) {
        post({
          type: 'progress',
          jobId,
          pct: Math.round(10 + (i / rawFrames.length) * 65),
          stage: 'Applying redactions & capturing GIF frame ' + (i + 1) + '/' + rawFrames.length,
          openFrames: tracker.openCount
        });
      }
    }

    if (cancelled) return;
    post({ type: 'progress', jobId, pct: 80, stage: 'Quantizing palette & LZW encoding GIF…', openFrames: tracker.openCount });
    const gifBytes = Demux.encodeGif(gifFrames, outW, outH, { loop: 0 });

    activeScratch = Scratch.createScratchSession({ sessionId: 'gif-' + jobId });
    await activeScratch.init();
    await activeScratch.writeChunk(gifBytes);
    const finalized = await activeScratch.finalize('image/gif');
    activeScratch = null;

    tracker.assertClean();
    post(
      {
        type: 'complete',
        jobId,
        buffer: finalized.bytes.buffer,
        mimeType: 'image/gif',
        extension: 'gif',
        totalBytes: finalized.totalBytes,
        scratchMode: finalized.mode,
        openFrames: tracker.openCount,
        frameStats: tracker.stats
      },
      [finalized.bytes.buffer]
    );
  } finally {
    // Ensure any unvisited transferred bitmaps are closed on cancel/error
    for (let i = 0; i < rawFrames.length; i++) {
      if (rawFrames[i] && rawFrames[i].bitmap) {
        tracker.close(rawFrames[i].bitmap);
      }
    }
    backend.dispose();
  }
}

async function handleWebCodecsEncodeFrames(jobId, payload) {
  const Demux = self.MediaDemuxMux;
  const Fallback = self.MediaCanvasFallback;
  const Scratch = self.MediaOpfsScratch;
  const tracker = Fallback.createFrameTracker();
  const projectState = payload.projectState || {};
  const exportConfig = payload.exportConfig || {};
  const rawFrames = payload.rawFrames || [];
  const audioDataPayload = payload.audioPcm || null;

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('WebCodecs VideoEncoder is unavailable in this Worker context.');
  }

  const container = exportConfig.container === 'mp4' ? 'mp4' : 'webm';
  const outW = Math.max(2, Math.floor((exportConfig.width || 1280) / 2) * 2);
  const outH = Math.max(2, Math.floor((exportConfig.height || 720) / 2) * 2);
  const fps = Math.max(1, Math.min(60, Number(exportConfig.fps) || 30));
  const bitrate = Math.max(150000, Number(exportConfig.videoBitrateBps) || 2500000);
  const codec = exportConfig.videoCodec === 'h264'
    ? 'avc1.42001f'
    : (exportConfig.videoCodec === 'vp8' ? 'vp8' : 'vp09.00.10.08');

  const isMp4 = container === 'mp4';
  const muxChunks = [];
  let videoDesc = null;
  let encodeError = null;

  const videoEncoder = new VideoEncoder({
    output(chunk, meta) {
      if (meta && meta.decoderConfig && meta.decoderConfig.description && !videoDesc) {
        videoDesc = new Uint8Array(meta.decoderConfig.description);
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      muxChunks.push({
        track: 'video',
        data,
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration || Math.round(1e6 / fps),
        isKeyframe: chunk.type === 'key'
      });
    },
    error(err) {
      encodeError = err || new Error('VideoEncoder error');
    }
  });

  let audioEncoder = null;
  let hasAudio = false;
  const backend = Fallback.createCanvasFilterBackend({ willReadFrequently: false });

  try {
    await backend.init();
    const encCfg = {
      codec,
      width: outW,
      height: outH,
      bitrate,
      framerate: fps
    };
    if (isMp4) encCfg.avc = { format: 'avc' };
    videoEncoder.configure(encCfg);

    for (let i = 0; i < rawFrames.length; i++) {
      if (cancelled || encodeError) break;
      await respectBackpressure(videoEncoder);

      const item = rawFrames[i];
      const sourceFrame = item.bitmap ? tracker.track(item.bitmap) : null;
      let outFrame = null;
      try {
        if (!sourceFrame) continue;
        const rendered = backend.renderFrame(sourceFrame, outW, outH, {
          timeSec: item.timeSec || 0,
          redactions: projectState.redactions || [],
          crop: projectState.crop || null,
          brightness: projectState.brightness,
          contrast: projectState.contrast
        });
        const tsUs = Math.max(0, Math.round(item.timestampUs != null ? item.timestampUs : ((i / fps) * 1e6)));
        const durUs = Math.max(1, Math.round(item.durationUs != null ? item.durationUs : (1e6 / fps)));
        outFrame = tracker.track(new VideoFrame(rendered.canvas, { timestamp: tsUs, duration: durUs }));
        videoEncoder.encode(outFrame, { keyFrame: i === 0 || i % Math.round(fps * 2) === 0 });
      } finally {
        if (outFrame) tracker.close(outFrame);
        if (sourceFrame) tracker.close(sourceFrame);
      }

      if (i % 3 === 0 || i === rawFrames.length - 1) {
        post({
          type: 'progress',
          jobId,
          pct: Math.round(5 + (i / rawFrames.length) * 65),
          stage: 'Encoding frame ' + (i + 1) + '/' + rawFrames.length + '…',
          openFrames: tracker.openCount
        });
      }
    }

    if (encodeError) throw encodeError;
    if (!cancelled) {
      await videoEncoder.flush();
    }

    // Optional audio encode (Opus for WebM / AAC for MP4)
    if (!cancelled && audioDataPayload && audioDataPayload.channels && audioDataPayload.channels.length > 0 &&
        typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
      const aCodec = isMp4 ? 'mp4a.40.2' : 'opus';
      const aSupport = await AudioEncoder.isConfigSupported({
        codec: aCodec,
        sampleRate: audioDataPayload.sampleRate || 48000,
        numberOfChannels: audioDataPayload.channels.length,
        bitrate: 96000
      }).catch(() => ({ supported: false }));

      if (aSupport && aSupport.supported) {
        hasAudio = true;
        const processed = processAudioChannels(audioDataPayload.channels, audioDataPayload.sampleRate, projectState);
        const sr = audioDataPayload.sampleRate || 48000;
        const numCh = processed.length;
        const totalFrames = processed[0].length;

        audioEncoder = new AudioEncoder({
          output(chunk) {
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            muxChunks.push({
              track: 'audio',
              data,
              timestampUs: chunk.timestamp,
              durationUs: chunk.duration || 20000,
              isKeyframe: true
            });
          },
          error(err) {
            encodeError = err || new Error('AudioEncoder error');
          }
        });
        audioEncoder.configure({
          codec: aCodec,
          sampleRate: sr,
          numberOfChannels: numCh,
          bitrate: 96000
        });

        const blockFrames = 1024;
        for (let off = 0; off < totalFrames && !cancelled && !encodeError; off += blockFrames) {
          await respectBackpressure(audioEncoder);
          const count = Math.min(blockFrames, totalFrames - off);
          const planar = new Float32Array(count * numCh);
          for (let c = 0; c < numCh; c++) {
            planar.set(processed[c].subarray(off, off + count), c * count);
          }
          const ad = tracker.track(new AudioData({
            format: 'f32-planar',
            sampleRate: sr,
            numberOfFrames: count,
            numberOfChannels: numCh,
            timestamp: Math.round((off / sr) * 1e6),
            data: planar
          }));
          try {
            audioEncoder.encode(ad);
          } finally {
            tracker.close(ad);
          }
        }
        if (!cancelled) await audioEncoder.flush();
      }
    }

    if (cancelled) return;
    post({ type: 'progress', jobId, pct: 85, stage: 'Muxing ' + container.toUpperCase() + ' container…', openFrames: tracker.openCount });

    const outBytes = isMp4
      ? Demux.muxMp4({
          video: { codec: 'avc1', width: outW, height: outH, description: videoDesc },
          audio: hasAudio ? { codec: 'mp4a', sampleRate: audioDataPayload.sampleRate, channels: audioDataPayload.channels.length } : null,
          chunks: muxChunks
        })
      : Demux.muxWebm({
          video: { codecId: exportConfig.videoCodec === 'vp8' ? 'V_VP8' : 'V_VP9', width: outW, height: outH },
          audio: hasAudio ? { codecId: 'A_OPUS', sampleRate: audioDataPayload.sampleRate, channels: audioDataPayload.channels.length } : null,
          chunks: muxChunks
        });

    activeScratch = Scratch.createScratchSession({ sessionId: container + '-' + jobId });
    await activeScratch.init();
    await activeScratch.writeChunk(outBytes);
    const mimeType = isMp4 ? 'video/mp4' : 'video/webm';
    const finalized = await activeScratch.finalize(mimeType);
    activeScratch = null;

    tracker.assertClean();
    post(
      {
        type: 'complete',
        jobId,
        buffer: finalized.bytes.buffer,
        mimeType,
        extension: container,
        totalBytes: finalized.totalBytes,
        scratchMode: finalized.mode,
        openFrames: tracker.openCount,
        frameStats: tracker.stats
      },
      [finalized.bytes.buffer]
    );
  } finally {
    // Guarantee every raw bitmap is closed even if encode threw early
    for (let i = 0; i < rawFrames.length; i++) {
      if (rawFrames[i] && rawFrames[i].bitmap) {
        tracker.close(rawFrames[i].bitmap);
      }
    }
    closeCodecSafe(videoEncoder);
    closeCodecSafe(audioEncoder);
    backend.dispose();
    if (activeScratch) {
      try { await activeScratch.purge(); } catch (_) { /* ignore */ }
      activeScratch = null;
    }
  }
}

async function handleAudioOpusExport(jobId, payload) {
  const Demux = self.MediaDemuxMux;
  const Scratch = self.MediaOpfsScratch;
  const Fallback = self.MediaCanvasFallback;
  const tracker = Fallback.createFrameTracker();
  const projectState = payload.projectState || {};
  const audioDataPayload = payload.audioPcm;

  if (!audioDataPayload || !audioDataPayload.channels || !audioDataPayload.channels.length) {
    throw new Error('No decoded audio samples available for Opus export.');
  }
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    throw new Error('WebCodecs AudioEncoder unavailable — export WAV instead.');
  }

  const sr = audioDataPayload.sampleRate || 48000;
  const processed = processAudioChannels(audioDataPayload.channels, sr, projectState);
  const numCh = processed.length;
  const totalFrames = processed[0].length;
  const muxChunks = [];
  let encodeErr = null;

  const encoder = new AudioEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      muxChunks.push({
        track: 'audio',
        data,
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration || 20000,
        isKeyframe: true
      });
    },
    error(err) { encodeErr = err || new Error('AudioEncoder error'); }
  });

  try {
    encoder.configure({ codec: 'opus', sampleRate: sr, numberOfChannels: numCh, bitrate: 96000 });
    const block = 1024;
    for (let off = 0; off < totalFrames && !cancelled && !encodeErr; off += block) {
      await respectBackpressure(encoder);
      const count = Math.min(block, totalFrames - off);
      const planar = new Float32Array(count * numCh);
      for (let c = 0; c < numCh; c++) planar.set(processed[c].subarray(off, off + count), c * count);
      const ad = tracker.track(new AudioData({
        format: 'f32-planar',
        sampleRate: sr,
        numberOfFrames: count,
        numberOfChannels: numCh,
        timestamp: Math.round((off / sr) * 1e6),
        data: planar
      }));
      try {
        encoder.encode(ad);
      } finally {
        tracker.close(ad);
      }
      if (off % (block * 20) === 0) {
        post({ type: 'progress', jobId, pct: Math.round((off / totalFrames) * 80), stage: 'Encoding Opus audio…', openFrames: tracker.openCount });
      }
    }
    if (encodeErr) throw encodeErr;
    if (!cancelled) await encoder.flush();
    if (cancelled) return;

    const webmBytes = Demux.muxWebm({
      audio: { codecId: 'A_OPUS', sampleRate: sr, channels: numCh },
      chunks: muxChunks
    });
    activeScratch = Scratch.createScratchSession({ sessionId: 'opus-' + jobId });
    await activeScratch.init();
    await activeScratch.writeChunk(webmBytes);
    const finalized = await activeScratch.finalize('audio/webm');
    activeScratch = null;

    tracker.assertClean();
    post(
      {
        type: 'complete',
        jobId,
        buffer: finalized.bytes.buffer,
        mimeType: 'audio/webm',
        extension: 'webm',
        totalBytes: finalized.totalBytes,
        scratchMode: finalized.mode,
        openFrames: tracker.openCount,
        frameStats: tracker.stats
      },
      [finalized.bytes.buffer]
    );
  } finally {
    closeCodecSafe(encoder);
    if (activeScratch) {
      try { await activeScratch.purge(); } catch (_) { /* ignore */ }
      activeScratch = null;
    }
  }
}

if (typeof self !== 'undefined') {
  self.addEventListener('message', async (ev) => {
    const msg = ev && ev.data;
    if (!msg || !msg.type) return;

    if (msg.type === 'cancel') {
      cancelled = true;
      if (activeScratch) {
        try { await activeScratch.purge(); } catch (_) { /* ignore */ }
        activeScratch = null;
      }
      post({ type: 'cancelled', jobId: msg.jobId || null, openFrames: 0 });
      return;
    }

    if (msg.type === 'export') {
      cancelled = false;
      const jobId = msg.jobId || String(Date.now());
      const presetId = (msg.exportConfig && msg.exportConfig.presetId) || 'webm-vp9';
      try {
        if (presetId === 'audio-wav') {
          await handleWavExport(jobId, msg);
        } else if (presetId === 'audio-opus') {
          await handleAudioOpusExport(jobId, msg);
        } else if (presetId === 'gif') {
          await handleGifExport(jobId, msg);
        } else {
          await handleWebCodecsEncodeFrames(jobId, msg);
        }
        if (cancelled) {
          post({ type: 'cancelled', jobId, openFrames: 0 });
        }
      } catch (err) {
        if (activeScratch) {
          try { await activeScratch.purge(); } catch (_) { /* ignore */ }
          activeScratch = null;
        }
        post({
          type: 'error',
          jobId,
          message: (err && err.message) || String(err),
          openFrames: 0
        });
      }
    }
  });
}
