/* Export helpers. Pure UMD module. rows: [{name, provider, run, day, month, verified}] in USD. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AiExport = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* neutralise spreadsheet formulas */
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows) {
    var out = ['model,provider,usd_per_run,usd_per_day,usd_per_month,verified'];
    rows.forEach(function (r) {
      out.push([r.name, r.provider, r.run, r.day, r.month, r.verified].map(csvCell).join(','));
    });
    return out.join('\n') + '\n';
  }
  function toMarkdown(rows, fmt) {
    var out = ['| Model | Provider | Per run | Per day | Per month |', '| --- | --- | ---: | ---: | ---: |'];
    rows.forEach(function (r) {
      out.push('| ' + String(r.name).replace(/\|/g, '\\|') + ' | ' + r.provider + ' | ' + fmt(r.run) + ' | ' + fmt(r.day) + ' | ' + fmt(r.month) + ' |');
    });
    return out.join('\n') + '\n';
  }
  function toJson(meta, rows) { return JSON.stringify({ meta: meta, rows: rows }, null, 2); }
  return { toCsv: toCsv, toMarkdown: toMarkdown, toJson: toJson, csvCell: csvCell };
}));
