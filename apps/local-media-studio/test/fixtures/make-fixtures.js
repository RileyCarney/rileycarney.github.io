'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Demux = require('../../demux-mux.js');

const outDir = __dirname;

// 1. Minimal synthetic WebM with VFR video chunks + Opus audio chunk
const webmBytes = Demux.muxWebm({
  video: { codecId: 'V_VP9', width: 320, height: 180 },
  audio: { codecId: 'A_OPUS', sampleRate: 48000, channels: 2 },
  chunks: [
    { track: 'video', data: new Uint8Array([0x01, 0x02, 0x03, 0x04]), timestampUs: 0, durationUs: 33000, isKeyframe: true },
    { track: 'video', data: new Uint8Array([0x05, 0x06]), timestampUs: 33000, durationUs: 80000, isKeyframe: false },
    { track: 'video', data: new Uint8Array([0x07, 0x08]), timestampUs: 113000, durationUs: 33000, isKeyframe: false },
    { track: 'video', data: new Uint8Array([0x09, 0x0a, 0x0b]), timestampUs: 146000, durationUs: 33000, isKeyframe: true },
    { track: 'audio', data: new Uint8Array([0xaa, 0xbb, 0xcc]), timestampUs: 0, durationUs: 20000, isKeyframe: true }
  ]
});
fs.writeFileSync(path.join(outDir, 'sample-minimal.webm'), webmBytes);

// 2. Minimal synthetic MP4 with VFR video + AAC audio
const mp4Bytes = Demux.muxMp4({
  video: { codec: 'avc1', width: 320, height: 180 },
  audio: { codec: 'mp4a', sampleRate: 48000, channels: 2 },
  chunks: [
    { track: 'video', data: new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x65, 0x88]), timestampUs: 0, durationUs: 33000, isKeyframe: true },
    { track: 'video', data: new Uint8Array([0x00, 0x00, 0x00, 0x01, 0x41]), timestampUs: 33000, durationUs: 90000, isKeyframe: false },
    { track: 'video', data: new Uint8Array([0x00, 0x00, 0x00, 0x01, 0x41]), timestampUs: 123000, durationUs: 33000, isKeyframe: false },
    { track: 'audio', data: new Uint8Array([0x11, 0x22, 0x33, 0x44]), timestampUs: 0, durationUs: 21333, isKeyframe: true },
    { track: 'audio', data: new Uint8Array([0x55, 0x66, 0x77, 0x88]), timestampUs: 21333, durationUs: 21333, isKeyframe: true }
  ]
});
fs.writeFileSync(path.join(outDir, 'sample-minimal.mp4'), mp4Bytes);

// 3. Minimal synthetic WAV tone (0.25s, 440 Hz sine, 16 kHz mono)
const sr = 16000;
const len = Math.floor(sr * 0.25);
const tone = new Float32Array(len);
for (let i = 0; i < len; i++) {
  tone[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5;
}
const wavBytes = Demux.encodeWav([tone], sr, { bitsPerSample: 16 });
fs.writeFileSync(path.join(outDir, 'sample-tone.wav'), wavBytes);

// 4. Sample redaction timeline JSON
const sampleRedactions = {
  trimStartSec: 0.5,
  trimEndSec: 6.5,
  redactions: [
    { id: 'r1', label: 'Password Field', x: 0.2, y: 0.3, w: 0.4, h: 0.12, startSec: 1.0, endSec: 4.0, mode: 'solid', strength: 16 },
    { id: 'r2', label: 'Customer Email', x: 0.7, y: 0.8, w: 0.5, h: 0.4, startSec: 2.0, endSec: 5.0, mode: 'pixelate', strength: 20 }
  ],
  audioRanges: [
    { id: 'a1', startSec: 2.5, endSec: 3.5, mode: 'mute' },
    { id: 'a2', startSec: 4.0, endSec: 4.8, mode: 'bleep', freqHz: 1000 }
  ]
};
fs.writeFileSync(path.join(outDir, 'sample-redactions.json'), JSON.stringify(sampleRedactions, null, 2) + '\n');

console.log('Generated fixtures:', {
  webm: webmBytes.length,
  mp4: mp4Bytes.length,
  wav: wavBytes.length
});
