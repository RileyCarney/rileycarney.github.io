/* Currency conversion helpers. USD base. Pure UMD module. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AiConvert = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CODES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'INR', 'BRL', 'MXN', 'KRW', 'SEK'];

  function convert(usd, code, rates) {
    if (code === 'USD' || !rates) return usd;
    var r = rates[code];
    return (typeof r === 'number' && isFinite(r) && r > 0) ? usd * r : usd;
  }

  function currencyUsed(code, rates) {
    return (code === 'USD' || (rates && typeof rates[code] === 'number' && rates[code] > 0)) ? code : 'USD';
  }

  function formatMoney(usd, code, rates) {
    var cur = currencyUsed(code, rates);
    var v = convert(usd, cur, rates);
    var zero = cur === 'JPY' || cur === 'KRW';
    var small = Math.abs(v) > 0 && Math.abs(v) < 0.01;
    var digits = zero ? 0 : (small ? 4 : 2);
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
    } catch (e) { return cur + ' ' + v.toFixed(digits); }
  }

  /* Validate a Frankfurter payload. Returns {asOf, rates} or null. */
  function validateRates(p) {
    if (!p || typeof p !== 'object' || p.base !== 'USD' || !p.rates || typeof p.rates !== 'object') return null;
    var rates = {};
    for (var i = 0; i < CODES.length; i++) {
      var c = CODES[i];
      if (c === 'USD') continue;
      var r = p.rates[c];
      if (typeof r !== 'number' || !isFinite(r) || r <= 0) return null;
      rates[c] = r;
    }
    var d = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : null;
    if (!d) return null;
    return { asOf: d, rates: rates };
  }

  return { CODES: CODES, convert: convert, formatMoney: formatMoney, validateRates: validateRates };
}));
