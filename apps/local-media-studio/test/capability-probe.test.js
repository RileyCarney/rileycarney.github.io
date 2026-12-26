'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Probe = require('../capability-probe.js');

function mockEnv(overrides) {
  return Object.assign({
    VideoEncoder: null,
    VideoDecoder: null,
    AudioEncoder: null,
    AudioDecoder: null,
    MediaRecorder: function MockMR() {},
    AudioWorkletNode: null,
    navigator: {},
    document: {},
    window: { self: null, top: null }
  }, overrides);
}

test('full HW WebCodecs + WebGPU + OPFS matrix enables H.264/VP9 HW presets', async () => {
  const win = {};
  win.self = win;
  win.top = win;
  const env = mockEnv({
    window: win,
    VideoEncoder: {
      isConfigSupported: async () => ({ supported: true })
    },
    VideoDecoder: function () {},
    AudioEncoder: {
      isConfigSupported: async () => ({ supported: true })
    },
    AudioDecoder: function () {},
    AudioWorkletNode: function () {},
    navigator: {
      gpu: {
        requestAdapter: async () => ({ info: { description: 'Mock GPU' } })
      },
      storage: {
        getDirectory: async () => ({})
      },
      mediaDevices: {
        getDisplayMedia: async () => ({})
      }
    }
  });

  const matrix = await Probe.probeAll(env);
  assert.equal(matrix.webgpu.available, true);
  assert.equal(matrix.opfs.available, true);
  assert.equal(matrix.screenCapture.available, true);
  assert.equal(matrix.encoderSummary, 'WebCodecs HW');

  const mp4 = matrix.presets.find((p) => p.id === 'mp4-h264');
  assert.equal(mp4.enabled, true);
  assert.equal(mp4.mode, 'webcodecs-hw');
  assert.equal(matrix.recommendedPreset, 'webm-vp9');
});

test('VP9-only SW matrix disables H.264 and selectPreset falls back cleanly', async () => {
  const env = mockEnv({
    VideoEncoder: {
      isConfigSupported: async (cfg) => ({
        supported: cfg.codec.startsWith('vp09') && cfg.hardwareAcceleration !== 'prefer-hardware'
      })
    },
    VideoDecoder: function () {},
    AudioEncoder: {
      isConfigSupported: async (cfg) => ({ supported: cfg.codec === 'opus' })
    },
    MediaRecorder: null
  });

  const matrix = await Probe.probeAll(env);
  assert.equal(matrix.webgpu.available, false);
  assert.equal(matrix.encoderSummary, 'WebCodecs SW');

  const h264 = matrix.presets.find((p) => p.id === 'mp4-h264');
  assert.equal(h264.enabled, false);
  assert.match(h264.reason, /H\.264 encoder unavailable/);

  const pick = Probe.selectPreset(matrix, 'mp4-h264');
  assert.equal(pick.fellBack, true);
  assert.equal(pick.preset.id, 'webm-vp9');
});

test('no WebCodecs enables MediaRecorder fallback for WebM and disables MP4', async () => {
  const env = mockEnv({
    MediaRecorder: function () {}
  });
  const matrix = await Probe.probeAll(env);
  assert.equal(matrix.webcodecs, false);
  assert.equal(matrix.encoderSummary, 'MediaRecorder fallback');
  assert.equal(matrix.presets.find((p) => p.id === 'webm-vp9').mode, 'mediarecorder-fallback');
  assert.equal(matrix.presets.find((p) => p.id === 'mp4-h264').enabled, false);
  assert.equal(matrix.presets.find((p) => p.id === 'audio-wav').enabled, true);
  assert.equal(matrix.presets.find((p) => p.id === 'gif').enabled, true);
});

test('iframe context cleanly blocks screen capture with standalone hint reason', () => {
  const env = mockEnv({
    window: { self: {}, top: {} },
    navigator: { mediaDevices: { getDisplayMedia: async () => ({}) } }
  });
  const sc = Probe.probeScreenCapture(env);
  assert.equal(sc.available, false);
  assert.equal(sc.inIframe, true);
  assert.match(sc.reason, /iframe/i);
});
