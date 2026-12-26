/*!
 * worker.js — Dedicated Web Worker for off-thread C2PA container parsing,
 * chunked Blob.slice() hashing, verification, and lossless sanitization.
 */
/* global importScripts, C2PA_JUMBF, C2PA_CBOR, C2PA_VERIFY, C2PA_META, C2PA_SANITIZER */
'use strict';

importScripts('jumbf-parse.js', 'cbor-cose.js', 'verify-crypto.js', 'exif-xmp.js', 'sanitizer.js');

self.addEventListener('message', async function (event) {
  const msg = event.data || {};
  const id = msg.id;

  try {
    if (msg.type === 'probe') {
      const ed25519 = await C2PA_VERIFY.probeEd25519Support();
      const subtle = !!(self.crypto && self.crypto.subtle);
      self.postMessage({ type: 'probe-result', id, ed25519, subtle });
      return;
    }

    if (msg.type === 'analyze') {
      const trustRoots = msg.trustRoots || { snapshotDate: '2026-12-25', roots: [] };
      const streamThreshold = C2PA_JUMBF.DEFAULT_STREAM_THRESHOLD;

      let fileInput = msg.file || (msg.buffer ? new Uint8Array(msg.buffer) : new Uint8Array(0));
      const fileSize = msg.file ? msg.file.size : fileInput.length;
      const isLargeBlob = !!(msg.file && fileSize > streamThreshold);

      self.postMessage({ type: 'progress', id, phase: 'Scanning container', pct: 10 });

      let parseResult;
      let metadata;

      if (isLargeBlob) {
        const head = new Uint8Array(await msg.file.slice(0, 64).arrayBuffer());
        const fmt = C2PA_JUMBF.detectFormat(head);
        if (fmt === 'isobmff') {
          parseResult = await C2PA_JUMBF.scanIsobmffFromBlob(msg.file, {
            onProgress: function (p) {
              self.postMessage({ type: 'progress', id, phase: 'Scanning MP4 boxes', pct: 10 + Math.round(p * 35) });
            },
          });
          metadata = {
            ok: true,
            format: 'isobmff',
            hasExif: false,
            hasGps: false,
            hasThumbnail: false,
            hasXmp: false,
            hasIptc: false,
            hasC2pa: !!parseResult.jumbfBytes,
            hasComments: false,
            exif: {},
            gps: null,
            xmp: null,
            comments: [],
            digitalSourceTypes: [],
            rawSegments: parseResult.c2paRanges || [],
            warnings: ['Streaming offset-scan mode active (file exceeds 256 MB in-memory cap)'],
          };
        } else {
          const arr = new Uint8Array(await msg.file.arrayBuffer());
          fileInput = arr;
          parseResult = C2PA_JUMBF.extractC2paFromBuffer(arr);
          metadata = C2PA_META.extractMetadata(arr, parseResult.format);
        }
      } else {
        const arr = msg.file ? new Uint8Array(await msg.file.arrayBuffer()) : fileInput;
        fileInput = arr;
        parseResult = C2PA_JUMBF.extractC2paFromBuffer(arr);
        metadata = C2PA_META.extractMetadata(arr, parseResult.format);
      }

      self.postMessage({ type: 'progress', id, phase: 'Verifying signatures & hashes', pct: 55 });

      const report = await C2PA_VERIFY.verifyAsset(isLargeBlob ? msg.file : fileInput, parseResult, trustRoots, {
        onProgress: function (p) {
          self.postMessage({ type: 'progress', id, phase: 'Hashing asset slices', pct: 55 + Math.round(p * 40) });
        },
      });

      self.postMessage({ type: 'progress', id, phase: 'Complete', pct: 100 });
      self.postMessage({
        type: 'result',
        id,
        report,
        metadata,
        parseSummary: {
          format: parseResult.format,
          boxCount: parseResult.boxCount || 0,
          segmentCount: (parseResult.jumbfSegments || []).length,
          streamed: !!parseResult.streamed,
        },
      });
      return;
    }

    if (msg.type === 'sanitize') {
      const buf = new Uint8Array(msg.buffer || new ArrayBuffer(0));
      const res = C2PA_SANITIZER.sanitizeBuffer(buf, msg.options || {});
      const transfer = res.cleanBytes ? [res.cleanBytes.buffer] : [];
      self.postMessage({
        type: 'sanitize-result',
        id,
        result: {
          ok: res.ok,
          format: res.format,
          cleanBuffer: res.cleanBytes ? res.cleanBytes.buffer : null,
          originalSize: res.originalSize,
          sanitizedSize: res.sanitizedSize,
          bytesRemoved: res.bytesRemoved,
          removedItems: res.removedItems,
          remainingMetadata: res.remainingMetadata,
          containerValid: res.containerValid,
          validationErrors: res.validationErrors,
          warnings: res.warnings,
          error: res.error || null,
        },
      }, transfer);
      return;
    }

    self.postMessage({ type: 'error', id, error: 'Unknown worker command: ' + String(msg.type) });
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      error: err && err.message ? err.message : String(err),
    });
  }
});
