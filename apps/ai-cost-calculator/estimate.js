/* Token estimators (heuristic, not real tokenizers). Pure UMD module. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AiEstimate = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
  var CODE_CHARS = /[{}();=<>\/\[\]\\|&$#_]/g;
  var BAND_LOW = 0.85, BAND_HIGH = 1.2;
  var MAX_CHARS = 5 * 1024 * 1024;

  function count(re, s) { var m = s.match(re); return m ? m.length : 0; }

  function detectKind(text) {
    if (!text) return 'prose';
    var n = text.length;
    if (count(CJK, text) / n > 0.3) return 'cjk';
    if (count(CODE_CHARS, text) / n > 0.06) return 'code';
    return 'prose';
  }

  /* kind: 'auto' | 'prose' | 'code' | 'cjk' | 'json' */
  function estimateTokens(text, opts) {
    text = String(text == null ? '' : text);
    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS);
    var kind = (opts && opts.kind) || 'auto';
    if (kind === 'auto') kind = detectKind(text);
    var cjk = count(CJK, text);
    var rest = text.length - cjk;
    var words = (text.replace(CJK, ' ').match(/\S+/g) || []).length;
    var expected;
    if (kind === 'code') expected = rest / 3.2;
    else if (kind === 'json') expected = rest / 3;
    else expected = (rest / 4 + words * 1.33) / 2;
    expected = Math.round(expected + cjk);
    return {
      kind: kind,
      low: Math.round(expected * BAND_LOW),
      expected: expected,
      high: Math.round(expected * BAND_HIGH)
    };
  }

  return { estimateTokens: estimateTokens, detectKind: detectKind, BAND_LOW: BAND_LOW, BAND_HIGH: BAND_HIGH, MAX_CHARS: MAX_CHARS };
}));
