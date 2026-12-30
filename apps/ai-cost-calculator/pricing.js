/* Cost math. Pure UMD module. Money is integer micro-USD internally. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AiPricing = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function num(v, d) { v = Number(v); return isFinite(v) && v >= 0 ? v : (d || 0); }

  function tierRates(model, inPerCall) {
    var r = { inPerM: model.inPerM, outPerM: model.outPerM, cachedInPerM: model.cachedInPerM };
    var tiers = model.tiers || [];
    for (var i = 0; i < tiers.length; i++) {
      if (inPerCall > tiers[i].overTokens) {
        r.inPerM = tiers[i].inPerM;
        r.outPerM = tiers[i].outPerM;
        if (tiers[i].cachedInPerM != null) r.cachedInPerM = tiers[i].cachedInPerM;
      }
    }
    return r;
  }

  /* usage: {input, output, calls, cachedFraction (0-1), batch (bool)} for ONE run. Returns micro-USD. */
  function runCostMicro(model, usage) {
    var input = num(usage.input), output = num(usage.output);
    var calls = Math.max(1, num(usage.calls, 1));
    var cf = Math.min(1, Math.max(0, num(usage.cachedFraction)));
    var rates = tierRates(model, input / calls);
    var cachedPrice = rates.cachedInPerM == null ? rates.inPerM : rates.cachedInPerM;
    var usd = ((input * (1 - cf)) * rates.inPerM + (input * cf) * cachedPrice + output * rates.outPerM) / 1e6;
    if (usage.batch && model.batch) usd *= model.batch;
    return Math.round(usd * 1e6);
  }

  function fits(model, usage) {
    if (!model.contextWindow) return true;
    return num(usage.input) / Math.max(1, num(usage.calls, 1)) <= model.contextWindow;
  }

  /* Roll up per run -> day -> month -> year, with low/expected/high from a token band. */
  function rollup(model, band, shape, plan) {
    var out = {};
    ['low', 'expected', 'high'].forEach(function (k) {
      var f = band[k] / Math.max(1, band.expected);
      var micro = runCostMicro(model, {
        input: shape.input * f, output: shape.output * f, calls: shape.calls,
        cachedFraction: plan.cachedFraction, batch: plan.batch
      });
      var perDay = micro * num(plan.runsPerDay, 1);
      var perMonth = perDay * num(plan.daysPerMonth, 22);
      out[k] = { run: micro / 1e6, day: perDay / 1e6, month: perMonth / 1e6, year: perMonth * 12 / 1e6 };
    });
    out.fits = fits(model, shape);
    return out;
  }

  return { runCostMicro: runCostMicro, rollup: rollup, fits: fits, tierRates: tierRates };
}));
