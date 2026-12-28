/* Web Worker for off-thread .har parsing and analysis */
'use strict';

importScripts('har-parse.js', 'analyze.js', 'sanitize.js');

self.onmessage = function (ev) {
  var msg = ev && ev.data;
  if (!msg || msg.type !== 'parseAndAnalyze') return;
  try {
    var parsed = self.HarParse.parseHarText(String(msg.text || ''), String(msg.fileName || 'capture.har'));
    var analysis = self.HarAnalyze.analyzeHar(parsed);
    self.postMessage({ ok: true, id: msg.id, parsed: parsed, analysis: analysis });
  } catch (err) {
    self.postMessage({
      ok: false,
      id: msg.id,
      error: err && err.message ? err.message : String(err)
    });
  }
};
