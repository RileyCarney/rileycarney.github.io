(function () {
  'use strict';
  var P = window.AI_PRICING, FX = window.AI_FX;
  var Est = window.AiEstimate, Price = window.AiPricing, Conv = window.AiConvert, Sc = window.AiScenarios, Exp = window.AiExport;
  var KEY = 'carnsi_ai_cost_calc_v1', FXKEY = 'carnsi_ai_cost_fx_v1';
  var $ = function (id) { return document.getElementById(id); };

  var state, rates = FX.rates, ratesAsOf = FX.asOf, lastRows = [], lastCheapestMonth = 0;

  function defaults() {
    var providers = {};
    P.models.forEach(function (m) { providers[m.provider] = true; });
    return { scenario: 'chat', params: Sc.defaults(Sc.get('chat')), cachedPct: 0, batch: false, days: 22, currency: 'USD', providers: providers, custom: [] };
  }
  function clampNum(v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }
  function sanitize(s) {
    var d = defaults(), o = {};
    if (!s || typeof s !== 'object') return d;
    o.scenario = Sc.LIST.some(function (x) { return x.id === s.scenario; }) ? s.scenario : d.scenario;
    var sc = Sc.get(o.scenario), base = Sc.defaults(sc);
    o.params = {};
    Object.keys(base).forEach(function (k) { o.params[k] = clampNum(s.params && s.params[k], 0, 1e9, base[k]); });
    o.cachedPct = clampNum(s.cachedPct, 0, 100, 0);
    o.batch = !!s.batch;
    o.days = clampNum(s.days, 1, 31, 22);
    o.currency = Conv.CODES.indexOf(s.currency) >= 0 ? s.currency : 'USD';
    o.providers = Object.assign({}, d.providers);
    if (s.providers && typeof s.providers === 'object') Object.keys(d.providers).forEach(function (k) { if (k in s.providers) o.providers[k] = !!s.providers[k]; });
    o.custom = Array.isArray(s.custom) ? s.custom.slice(0, 20).map(function (c) {
      return c && typeof c.name === 'string' ? { name: c.name.slice(0, 40), inPerM: clampNum(c.inPerM, 0, 1e6, 0), outPerM: clampNum(c.outPerM, 0, 1e6, 0), cachedInPerM: c.cachedInPerM == null ? null : clampNum(c.cachedInPerM, 0, 1e6, 0) } : null;
    }).filter(Boolean) : [];
    return o;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } }
  function load() {
    var raw = null;
    try {
      var h = location.hash.replace(/^#s=/, '');
      if (location.hash.indexOf('#s=') === 0 && h) raw = JSON.parse(decodeURIComponent(h));
      else raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch (e) { raw = null; }
    state = sanitize(raw);
    try {
      var f = Conv.validateRates(JSON.parse(localStorage.getItem(FXKEY) || 'null'));
      if (f) { rates = f.rates; ratesAsOf = f.asOf; }
    } catch (e) { /* ignore bad cache */ }
  }

  function fmt(usd) { return Conv.formatMoney(usd, state.currency, rates); }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function status(msg) { $('status').textContent = msg; }

  function allModels() {
    var custom = state.custom.map(function (c, i) {
      return { id: 'custom/' + i, provider: 'custom', name: c.name + ' (custom)', inPerM: c.inPerM, outPerM: c.outPerM, cachedInPerM: c.cachedInPerM, batch: null, tiers: [], contextWindow: null, verified: true };
    });
    return P.models.filter(function (m) { return state.providers[m.provider]; }).concat(custom);
  }

  function compute() {
    var sc = Sc.get(state.scenario);
    var shape = sc.shape(state.params);
    var runs = state.params.runs || 1;
    var plan = { cachedFraction: state.cachedPct / 100, batch: state.batch, runsPerDay: runs, daysPerMonth: state.days };
    var band = { low: Est.BAND_LOW, expected: 1, high: Est.BAND_HIGH };
    var rows = allModels().map(function (m) {
      var r = Price.rollup(m, band, shape, plan);
      return { id: m.id, name: m.name, provider: m.provider, run: r.expected.run, day: r.expected.day, month: r.expected.month,
        monthLow: r.low.month, monthHigh: r.high.month, fits: r.fits, verified: !!m.verified };
    });
    rows.sort(function (a, b) { return a.month - b.month; });
    return { rows: rows, shape: shape, sc: sc };
  }

  function renderFields() {
    var sc = Sc.get(state.scenario), box = $('fields');
    box.textContent = '';
    sc.fields.forEach(function (f) {
      var row = el('div', null, 'row');
      var lab = el('label', f.label); lab.htmlFor = 'f-' + f.id;
      var inp = document.createElement('input');
      inp.type = 'number'; inp.id = 'f-' + f.id; inp.min = '0'; inp.step = 'any'; inp.value = state.params[f.id];
      inp.addEventListener('input', function () { state.params[f.id] = clampNum(inp.value, 0, 1e9, 0); render(); });
      row.appendChild(lab); row.appendChild(inp); box.appendChild(row);
    });
    $('formula').textContent = sc.formula;
  }

  function render() {
    var out = compute(), rows = out.rows;
    lastRows = rows;
    var s = out.shape;
    $('shape-note').textContent = 'Per ' + out.sc.run + ': ~' + Math.round(s.input).toLocaleString() + ' input and ~' + Math.round(s.output).toLocaleString() + ' output tokens over ' + s.calls + ' call(s). ' + (state.params.runs || 1) + ' run(s)/day, ' + state.days + ' days/month.';
    var cheapest = rows.length ? rows[0].month : 0;
    lastCheapestMonth = cheapest;
    var body = $('results-body'); body.textContent = '';
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      var nameTd = el('td', r.name);
      if (!r.verified) nameTd.appendChild(el('span', 'unverified', 'badge'));
      if (!r.fits) nameTd.appendChild(el('span', 'context too small', 'badge nofit'));
      tr.appendChild(nameTd);
      tr.appendChild(el('td', r.provider));
      tr.appendChild(el('td', fmt(r.run), 'num'));
      tr.appendChild(el('td', fmt(r.day), 'num'));
      var m = el('td', fmt(r.month), 'num'); m.title = 'Range ' + fmt(r.monthLow) + ' to ' + fmt(r.monthHigh); tr.appendChild(m);
      tr.appendChild(el('td', cheapest > 0 ? (r.month === cheapest ? 'cheapest' : '+' + Math.round((r.month / cheapest - 1) * 100) + '%') : '-', 'num'));
      body.appendChild(tr);
    });
    if (!rows.length) { var tr0 = document.createElement('tr'); var td0 = el('td', 'No providers selected.'); td0.colSpan = 6; tr0.appendChild(td0); body.appendChild(tr0); }
    renderSubs(cheapest);
    drawChart(rows.slice(0, 12));
    $('fx-note').textContent = state.currency === 'USD' ? 'Prices are stored in USD. Rates snapshot: ' + ratesAsOf + '.' : '1 USD = ' + rates[state.currency] + ' ' + state.currency + ' (' + ratesAsOf + ').';
    save();
  }

  function renderSubs(cheapest) {
    $('subs-note').textContent = cheapest > 0 ? 'Cheapest selected API at your volume: ' + fmt(cheapest) + '/month. Plans below are flat prices; limits are not token-based.' : 'Select providers to compare against flat plans.';
    var body = $('subs-body'); body.textContent = '';
    P.subscriptions.forEach(function (p) {
      var tr = document.createElement('tr');
      var n = el('td', p.name); if (!p.verified) n.appendChild(el('span', 'unverified', 'badge'));
      tr.appendChild(n); tr.appendChild(el('td', p.provider));
      tr.appendChild(el('td', fmt(p.monthlyUsd), 'num'));
      var d = p.monthlyUsd - cheapest;
      tr.appendChild(el('td', cheapest > 0 ? (d <= 0 ? 'plan cheaper by ' + fmt(-d) : 'API cheaper by ' + fmt(d)) : '-', 'num'));
      body.appendChild(tr);
    });
  }

  function drawChart(rows) {
    var c = $('chart'), g = c.getContext('2d'), W = c.width, H = c.height;
    var cs = getComputedStyle(document.documentElement);
    var col = function (v, d) { return (cs.getPropertyValue(v) || '').trim() || d; };
    g.clearRect(0, 0, W, H);
    g.fillStyle = col('--d-bg', '#fff'); g.fillRect(0, 0, W, H);
    if (!rows.length) return;
    var max = Math.max.apply(null, rows.map(function (r) { return r.month; })) || 1;
    var rowH = Math.floor((H - 10) / rows.length), labelW = 190;
    g.font = '11px sans-serif'; g.textBaseline = 'middle';
    rows.forEach(function (r, i) {
      var y = 5 + i * rowH, w = Math.max(1, (W - labelW - 90) * r.month / max);
      g.fillStyle = col('--d-text', '#000');
      g.fillText(r.name.length > 30 ? r.name.slice(0, 29) + '…' : r.name, 4, y + rowH / 2);
      g.fillStyle = col('--d-accent', '#1f6feb');
      g.fillRect(labelW, y + 2, w, rowH - 4);
      g.fillStyle = col('--d-text', '#000');
      g.fillText(fmt(r.month), labelW + w + 4, y + rowH / 2);
    });
  }

  function renderProviders() {
    var box = $('providers'); box.textContent = '';
    Object.keys(state.providers).forEach(function (k) {
      var lab = el('label'); var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = state.providers[k];
      cb.addEventListener('change', function () { state.providers[k] = cb.checked; render(); });
      lab.appendChild(cb); lab.appendChild(document.createTextNode(k)); box.appendChild(lab);
    });
  }

  function renderCurrency() {
    var sel = $('currency'); sel.textContent = '';
    Conv.CODES.forEach(function (c) { var o = el('option', c); o.value = c; if (c === state.currency) o.selected = true; sel.appendChild(o); });
  }

  function updateEstimate() {
    var r = Est.estimateTokens($('est-text').value, { kind: $('est-kind').value });
    $('est-out').textContent = r.expected.toLocaleString() + ' tokens (approx., range ' + r.low.toLocaleString() + ' to ' + r.high.toLocaleString() + ', ' + r.kind + ')';
    return r;
  }

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function copy(text, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { status(ok); }, function () { status('Copy blocked by the browser.'); });
    else status('Clipboard not available.');
  }
  function meta() { return { priceAsOf: P.asOf, pricesVerified: false, fxAsOf: ratesAsOf, scenario: state.scenario, params: state.params, cachedPct: state.cachedPct, batch: state.batch, days: state.days, note: 'Estimates only. USD values.' }; }

  function refreshRates() {
    var msg =
      'Privacy notice: Refreshing live exchange rates will connect to an external provider (api.frankfurter.dev).\n\n' +
      'Your computer/network information (such as your IP address and standard browser request headers) will be sent to api.frankfurter.dev.\n\n' +
      'Continue?';
    if (typeof window.confirm === 'function' && !window.confirm(msg)) {
      status('Rate refresh cancelled. No external connection was made.');
      return;
    }
    status('Fetching rates…');
    fetch('https://api.frankfurter.dev/v1/latest?base=USD', { cache: 'no-store', referrerPolicy: 'no-referrer' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var v = Conv.validateRates(j);
        if (!v) throw new Error('unexpected response');
        rates = v.rates; ratesAsOf = v.asOf;
        try { localStorage.setItem(FXKEY, JSON.stringify({ base: 'USD', date: v.asOf, rates: v.rates })); } catch (e) { /* ignore */ }
        status('Rates updated (' + v.asOf + ').'); render();
      })
      .catch(function (e) { status('Could not refresh rates (' + e.message + '). Using the saved snapshot.'); });
  }

  function init() {
    load();
    $('price-banner').textContent = 'Prices as of ' + P.asOf + '. DRAFT data from third-party sources, not yet verified against official pricing pages. Check each provider before relying on a number.';
    var sel = $('scenario');
    Sc.LIST.forEach(function (s) { var o = el('option', s.name); o.value = s.id; sel.appendChild(o); });
    sel.value = state.scenario;
    sel.addEventListener('change', function () {
      state.scenario = sel.value; state.params = Sc.defaults(Sc.get(sel.value));
      if (Sc.get(sel.value).batch) { state.batch = true; $('batch').checked = true; }
      renderFields(); render();
    });
    $('cached').value = state.cachedPct; $('days').value = state.days; $('batch').checked = state.batch;
    $('cached').addEventListener('input', function () { state.cachedPct = clampNum($('cached').value, 0, 100, 0); render(); });
    $('days').addEventListener('input', function () { state.days = clampNum($('days').value, 1, 31, 22); render(); });
    $('batch').addEventListener('change', function () { state.batch = $('batch').checked; render(); });
    $('est-text').addEventListener('input', updateEstimate);
    $('est-kind').addEventListener('change', updateEstimate);
    $('est-file').addEventListener('change', function () {
      var f = this.files && this.files[0]; if (!f) return;
      if (f.size > Est.MAX_CHARS) { status('File is larger than 5 MB; only the first 5 MB is counted.'); }
      f.slice(0, Est.MAX_CHARS).text().then(function (t) { $('est-text').value = t; updateEstimate(); });
    });
    $('est-apply').addEventListener('click', function () {
      var r = updateEstimate();
      state.scenario = 'custom'; state.params = Sc.defaults(Sc.get('custom')); state.params.inTok = r.expected;
      sel.value = 'custom'; renderFields(); render(); status('Input tokens set to ' + r.expected.toLocaleString() + '.');
    });
    $('cm-add').addEventListener('click', function () {
      var name = $('cm-name').value.trim(), i = Number($('cm-in').value), o = Number($('cm-out').value), c = $('cm-cached').value;
      if (!name || !isFinite(i) || !isFinite(o) || i < 0 || o < 0) { status('Enter a name and non-negative input/output prices.'); return; }
      if (state.custom.length >= 20) { status('Custom model limit (20) reached.'); return; }
      state.custom.push({ name: name.slice(0, 40), inPerM: i, outPerM: o, cachedInPerM: c === '' ? null : clampNum(c, 0, 1e6, 0) });
      $('cm-name').value = ''; status('Added ' + name + '.'); render();
    });
    $('currency').addEventListener('change', function () { state.currency = $('currency').value; render(); });
    $('fx-refresh').addEventListener('click', refreshRates);
    $('btn-csv').addEventListener('click', function () { download('ai-cost.csv', Exp.toCsv(lastRows), 'text/csv'); });
    $('btn-json').addEventListener('click', function () { download('ai-cost.json', Exp.toJson(meta(), lastRows), 'application/json'); });
    $('btn-md').addEventListener('click', function () { copy(Exp.toMarkdown(lastRows, fmt), 'Markdown copied.'); });
    $('btn-share').addEventListener('click', function () {
      var url = location.href.split('#')[0] + '#s=' + encodeURIComponent(JSON.stringify(state));
      copy(url, 'Share link copied.');
    });
    $('btn-reset').addEventListener('click', function () {
      state = defaults(); sel.value = state.scenario; $('cached').value = 0; $('days').value = 22; $('batch').checked = false;
      $('currency').value = 'USD'; renderFields(); renderProviders(); render(); status('Reset.');
    });
    renderFields(); renderProviders(); renderCurrency(); updateEstimate(); render();
    window.addEventListener('resize', function () { drawChart(lastRows.slice(0, 12)); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}());
