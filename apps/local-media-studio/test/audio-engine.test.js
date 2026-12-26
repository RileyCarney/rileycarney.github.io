'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const AudioEng = require('../audio-engine.js');

test('buildPeaks handles empty input, mono, and stereo bucketing', () => {
  const empty = AudioEng.buildPeaks(new Float32Array(0), 10);
  assert.equal(empty.length, 10);
  assert.equal(empty[0].max, 0);

  const signal = new Float32Array(100);
  for (let i = 0; i < 100; i++) signal[i] = i < 50 ? 0.5 : -0.8;
  const peaks = AudioEng.buildPeaks([signal, signal], 2);
  assert.equal(peaks.length, 2);
  assert.ok(Math.abs(peaks[0].max - 0.5) < 0.001);
  assert.ok(Math.abs(peaks[1].min - (-0.8)) < 0.001);
  assert.ok(peaks[1].rms > peaks[0].rms);
});

test('applyAudioRanges mute zeroes interior samples and applies de-click envelope', () => {
  const sr = 10000;
  const len = sr; // 1 second
  const ch = new Float32Array(len).fill(0.7);
  const out = AudioEng.applyAudioRanges([ch], sr, [{ startSec: 0.2, endSec: 0.6, mode: 'mute' }], { fadeMs: 5 });

  // Input untouched (non-mutating default)
  assert.ok(Math.abs(ch[4000] - 0.7) < 1e-6);
  // Outside range untouched
  assert.ok(Math.abs(out[0][1000] - 0.7) < 1e-6);
  assert.ok(Math.abs(out[0][8000] - 0.7) < 1e-6);
  // Middle of muted range is zeroed
  assert.equal(out[0][4000], 0);
  // De-click edge is between 0 and 0.7
  assert.ok(out[0][2020] > 0 && out[0][2020] < 0.7);
});

test('applyAudioRanges bleep synthesizes 1 kHz sine tone within safe amplitude', () => {
  const sr = 48000;
  const len = sr; // 1 second
  const ch = new Float32Array(len).fill(0);
  const out = AudioEng.applyAudioRanges([ch], sr, [
    { startSec: 0.2, endSec: 0.5, mode: 'bleep', freqHz: 1000, amplitude: 0.35 }
  ]);

  // Extract steady-state slice in the middle (0.3s..0.4s = 100 ms = 100 cycles of 1 kHz)
  const slice = out[0].subarray(Math.floor(0.3 * sr), Math.floor(0.4 * sr));
  const peak = AudioEng.measurePeak([slice]);
  assert.ok(peak > 0.34 && peak <= 0.351, `unexpected bleep peak: ${peak}`);

  // Count positive zero crossings to verify ~1000 Hz frequency
  let crossings = 0;
  for (let i = 1; i < slice.length; i++) {
    if (slice[i - 1] <= 0 && slice[i] > 0) crossings++;
  }
  assert.ok(crossings >= 99 && crossings <= 101, `expected ~100 zero crossings, got ${crossings}`);
});

test('normalizeGain brings quiet audio to -1 dBFS headroom without clipping', () => {
  const ch = new Float32Array([0, 0.2, -0.2, 0.1]);
  const res = AudioEng.normalizeGain([ch], { targetPeakDb: -1.0, maxGainDb: 18 });
  assert.equal(res.clipped, false);
  const expectedPeak = AudioEng.dbToLinear(-1.0);
  assert.ok(Math.abs(res.peakAfter - expectedPeak) < 0.005);
  assert.ok(res.peakAfter < 1.0);

  // Silent audio remains silent without NaN/Infinity
  const silent = AudioEng.normalizeGain([new Float32Array(16)]);
  assert.equal(silent.peakAfter, 0);
  assert.equal(silent.gainLinear, 1);
});

test('normalizeGain respects maxGainDb cap and applyVolume clamps safely', () => {
  const tiny = new Float32Array([0.001, -0.001]);
  const res = AudioEng.normalizeGain([tiny], { targetPeakDb: -1.0, maxGainDb: 12 });
  assert.ok(res.gainDb <= 12.01);

  const vol = AudioEng.applyVolume([new Float32Array([0.8, -0.8])], 2.0);
  assert.equal(vol.clipped, true);
  assert.equal(vol.channels[0][0], 1);
  assert.equal(vol.channels[0][1], -1);
});
