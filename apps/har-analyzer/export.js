/* ============================================================
   export.js — Concise HAR summary generator & download helpers
   Privacy-safe: strips query strings; never emits headers, cookies, or bodies.
   Works in both browser (window.HarExport) and Node.js (module.exports)
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./har-parse.js'));
  } else {
    root.HarExport = factory(root.HarParse);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (HarParse) {
  'use strict';

  function safeUrl(entry, sanitize) {
    if (!sanitize) {
      return (entry && (entry.url || entry.urlNoQuery)) || '(unknown)';
    }
    return HarParse.stripQueryFromUrl(entry && (entry.urlNoQuery || entry.url) || '(unknown)');
  }

  function buildStructuredSummary(parsed, analysis, options) {
    var sanitize = !options || options.sanitize !== false;
    var meta = parsed.meta || {};
    var m = analysis.metrics || {};
    var findings = analysis.findings || [];

    var topFindings = findings.slice(0, 10).map(function (f) {
      return {
        severity: f.severity,
        category: f.category,
        title: f.title,
        count: f.count,
        explanation: f.explanation,
        recommendation: f.recommendation,
        examples: (f.examples || []).slice(0, 3).map(function (ex) {
          if (!sanitize) return ex;
          // Examples may be "METHOD https://..." — strip query strings safely
          var spaceIdx = ex.indexOf(' http');
          if (spaceIdx !== -1) {
            return ex.slice(0, spaceIdx + 1) + HarParse.stripQueryFromUrl(ex.slice(spaceIdx + 1));
          }
          return HarParse.stripQueryFromUrl(ex);
        })
      };
    });

    var topSlow = (m.slowestRequests || []).slice(0, 5).map(function (e) {
      return {
        index: e.index,
        method: e.method,
        status: e.status,
        url: safeUrl(e, sanitize),
        timeMs: Math.round(e.time),
        waitMs: Math.round(e.timings.wait),
        sizeBytes: e.transferSize
      };
    });

    var topLarge = (m.largestRequests || []).slice(0, 5).map(function (e) {
      return {
        index: e.index,
        method: e.method,
        status: e.status,
        url: safeUrl(e, sanitize),
        type: e.resourceType,
        transferBytes: e.transferSize,
        contentBytes: e.contentSize
      };
    });

    var topFailing = (m.failingRequests || []).slice(0, 5).map(function (e) {
      return {
        index: e.index,
        method: e.method,
        status: e.status,
        statusText: e.statusText || (e.status === 0 ? 'Failed/Blocked' : ''),
        url: safeUrl(e, sanitize),
        timeMs: Math.round(e.time)
      };
    });

    var topHosts = (m.topHosts || []).slice(0, 5).map(function (h) {
      return {
        host: h.host,
        classification: h.isTracker ? 'tracker' : (h.isThirdParty ? 'third-party' : 'first-party'),
        requests: h.count,
        transferBytes: h.transferBytes,
        errors: h.errorCount
      };
    });

    var nextSteps = [];
    var seenRecs = new Set();
    for (var i = 0; i < findings.length && nextSteps.length < 5; i++) {
      var rec = findings[i].recommendation;
      if (rec && !seenRecs.has(rec)) {
        seenRecs.add(rec);
        nextSteps.push('[' + findings[i].severity.toUpperCase() + ' / ' + findings[i].category + '] ' + rec);
      }
    }
    if (!nextSteps.length) {
      nextSteps.push('No high-priority anomalies detected. Review slowest requests and cache headers if optimizing further.');
    }

    return {
      generatedAt: new Date().toISOString(),
      privacyNote: sanitize
        ? 'Query strings stripped; request/response headers, cookies, and bodies excluded.'
        : 'Query strings included; request/response headers, cookies, and bodies excluded.',
      file: {
        name: parsed.fileName || 'capture.har',
        harVersion: meta.version || '1.2',
        creator: meta.creator ? (meta.creator.name + (meta.creator.version ? ' ' + meta.creator.version : '')).trim() : 'Unknown',
        browser: meta.browser ? (meta.browser.name + (meta.browser.version ? ' ' + meta.browser.version : '')).trim() : 'Unknown',
        captureStart: meta.captureStart || 'Unknown',
        primaryHost: meta.primaryHost || 'Unknown',
        pages: (parsed.pages || []).map(function (p) {
          return {
            id: p.id,
            title: sanitize ? HarParse.stripQueryFromUrl(p.title || '') : (p.title || ''),
            onContentLoadMs: p.onContentLoad,
            onLoadMs: p.onLoad
          };
        })
      },
      metrics: {
        totalRequests: m.totalRequests || 0,
        totalTransferBytes: m.totalTransferBytes || 0,
        totalContentBytes: m.totalContentBytes || 0,
        errorCount: m.errorCount || 0,
        errorRatePct: Number((m.errorRate || 0).toFixed(1)),
        durationMs: Math.round(m.durationMs || 0),
        p50Ms: Math.round(m.p50Ms || 0),
        p95Ms: Math.round(m.p95Ms || 0),
        maxMs: Math.round(m.maxMs || 0),
        onContentLoadMs: m.onContentLoadMs,
        onLoadMs: m.onLoadMs,
        hostCount: m.hostCount || 0,
        statusDistribution: m.statusDistribution || {},
        severityCounts: m.severityCounts || { high: 0, medium: 0, low: 0, info: 0 }
      },
      findings: topFindings,
      slowestRequests: topSlow,
      largestPayloads: topLarge,
      failingRequests: topFailing,
      topHosts: topHosts,
      recommendedNextSteps: nextSteps
    };
  }

  function sanitizeMarkdownInline(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/[\x00-\x1f\x7f]/g, ' ')
      .replace(/`/g, "'")
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sanitizeDownloadFileName(name, fallback) {
    var raw = String(name || '').trim();
    var slashIdx = Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\'));
    if (slashIdx !== -1) raw = raw.slice(slashIdx + 1);
    raw = raw.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
    if (!raw) return fallback || 'export.txt';
    return raw.length > 200 ? raw.slice(0, 200) : raw;
  }

  function formatMarkdown(summary) {
    var lines = [];
    var f = summary.file;
    var m = summary.metrics;
    var sev = m.severityCounts;

    lines.push('# HAR Analysis Summary — ' + sanitizeMarkdownInline(f.name));
    lines.push('');
    lines.push('> ' + sanitizeMarkdownInline(summary.privacyNote));
    lines.push('');
    lines.push('## Capture Metadata');
    lines.push('- **Primary Host:** `' + sanitizeMarkdownInline(f.primaryHost) + '`');
    lines.push('- **Capture Start:** ' + sanitizeMarkdownInline(f.captureStart) + ' | **HAR Version:** ' + sanitizeMarkdownInline(f.harVersion));
    lines.push('- **Creator / Browser:** ' + sanitizeMarkdownInline(f.creator) + (f.browser && f.browser !== 'Unknown' ? ' / ' + sanitizeMarkdownInline(f.browser) : ''));
    if (f.pages.length) {
      lines.push('- **Pages:** ' + f.pages.length + (m.onContentLoadMs != null ? ' (DCL: ' + HarParse.formatMs(m.onContentLoadMs) + ')' : '') + (m.onLoadMs != null ? ' (onLoad: ' + HarParse.formatMs(m.onLoadMs) + ')' : ''));
    }
    lines.push('');

    lines.push('## Headline Metrics');
    lines.push('| Metric | Value |');
    lines.push('| :--- | :--- |');
    lines.push('| Total Requests | ' + m.totalRequests + ' across ' + m.hostCount + ' host(s) |');
    lines.push('| Total Transfer / Content | ' + HarParse.formatBytes(m.totalTransferBytes) + ' / ' + HarParse.formatBytes(m.totalContentBytes) + ' |');
    lines.push('| Errors (4xx / 5xx / Failed) | ' + m.errorCount + ' (' + m.errorRatePct + '%) |');
    lines.push('| Latency (p50 / p95 / max) | ' + HarParse.formatMs(m.p50Ms) + ' / ' + HarParse.formatMs(m.p95Ms) + ' / ' + HarParse.formatMs(m.maxMs) + ' |');
    lines.push('| Capture Span | ' + HarParse.formatMs(m.durationMs) + ' |');
    lines.push('| Status Breakdown | 2xx: ' + (m.statusDistribution['2xx'] || 0) + ' · 3xx: ' + (m.statusDistribution['3xx'] || 0) + ' · 4xx: ' + (m.statusDistribution['4xx'] || 0) + ' · 5xx: ' + (m.statusDistribution['5xx'] || 0) + ' · Failed: ' + (m.statusDistribution.failed || 0) + ' |');
    lines.push('| Findings | High: ' + sev.high + ' · Medium: ' + sev.medium + ' · Low: ' + sev.low + ' · Info: ' + sev.info + ' |');
    lines.push('');

    lines.push('## Key Findings');
    if (!summary.findings.length) {
      lines.push('No issues flagged by the automated web-analysis rules.');
    } else {
      summary.findings.forEach(function (item, idx) {
        lines.push((idx + 1) + '. **\\[' + sanitizeMarkdownInline(item.severity.toUpperCase()) + ' · ' + sanitizeMarkdownInline(item.category) + '\\] ' + sanitizeMarkdownInline(item.title) + '**');
        lines.push('   - ' + sanitizeMarkdownInline(item.explanation));
        if (item.examples.length) {
          lines.push('   - Examples: ' + item.examples.map(function (u) { return '`' + sanitizeMarkdownInline(u) + '`'; }).join(', '));
        }
      });
    }
    lines.push('');

    if (summary.failingRequests.length) {
      lines.push('## Top Failing Requests');
      summary.failingRequests.forEach(function (r) {
        lines.push('- `#' + r.index + '` **' + sanitizeMarkdownInline(r.status || 'ERR') + '** ' + sanitizeMarkdownInline(r.method) + ' `' + sanitizeMarkdownInline(r.url) + '` (' + HarParse.formatMs(r.timeMs) + ')');
      });
      lines.push('');
    }

    if (summary.slowestRequests.length) {
      lines.push('## Slowest Requests');
      summary.slowestRequests.forEach(function (r) {
        lines.push('- `#' + r.index + '` **' + HarParse.formatMs(r.timeMs) + '** (TTFB ' + HarParse.formatMs(r.waitMs) + ') ' + sanitizeMarkdownInline(r.method) + ' `' + sanitizeMarkdownInline(r.url) + '` \\[' + sanitizeMarkdownInline(r.status) + '\\]');
      });
      lines.push('');
    }

    if (summary.largestPayloads.length) {
      lines.push('## Largest Payloads');
      summary.largestPayloads.forEach(function (r) {
        lines.push('- `#' + r.index + '` **' + HarParse.formatBytes(r.transferBytes) + '** (' + sanitizeMarkdownInline(r.type) + ') `' + sanitizeMarkdownInline(r.url) + '`');
      });
      lines.push('');
    }

    if (summary.topHosts.length) {
      lines.push('## Top Hosts');
      summary.topHosts.forEach(function (h) {
        lines.push('- `' + sanitizeMarkdownInline(h.host) + '` (' + sanitizeMarkdownInline(h.classification) + ') — ' + h.requests + ' reqs, ' + HarParse.formatBytes(h.transferBytes) + (h.errors ? ', ' + h.errors + ' err(s)' : ''));
      });
      lines.push('');
    }

    lines.push('## Recommended Next Steps');
    summary.recommendedNextSteps.forEach(function (step) {
      lines.push('- ' + sanitizeMarkdownInline(step));
    });

    return lines.join('\n') + '\n';
  }

  function formatPlainText(summary) {
    var lines = [];
    var f = summary.file;
    var m = summary.metrics;
    var sev = m.severityCounts;

    lines.push('HAR ANALYSIS SUMMARY — ' + f.name);
    lines.push('================================================================');
    lines.push('Privacy: ' + summary.privacyNote);
    lines.push('Primary Host: ' + f.primaryHost + ' | Capture Start: ' + f.captureStart);
    lines.push('Creator: ' + f.creator + (f.browser && f.browser !== 'Unknown' ? ' | Browser: ' + f.browser : ''));
    lines.push('');
    lines.push('HEADLINE METRICS');
    lines.push('  Requests:      ' + m.totalRequests + ' (' + m.hostCount + ' hosts)');
    lines.push('  Transfer:      ' + HarParse.formatBytes(m.totalTransferBytes) + ' (Content: ' + HarParse.formatBytes(m.totalContentBytes) + ')');
    lines.push('  Errors:        ' + m.errorCount + ' (' + m.errorRatePct + '%)');
    lines.push('  Latency:       p50 ' + HarParse.formatMs(m.p50Ms) + ' | p95 ' + HarParse.formatMs(m.p95Ms) + ' | max ' + HarParse.formatMs(m.maxMs));
    if (m.onContentLoadMs != null || m.onLoadMs != null) {
      lines.push('  Page Timings:  DCL ' + (m.onContentLoadMs != null ? HarParse.formatMs(m.onContentLoadMs) : 'N/A') + ' | onLoad ' + (m.onLoadMs != null ? HarParse.formatMs(m.onLoadMs) : 'N/A'));
    }
    lines.push('  Findings:      High ' + sev.high + ' | Medium ' + sev.medium + ' | Low ' + sev.low + ' | Info ' + sev.info);
    lines.push('');

    lines.push('KEY FINDINGS');
    if (!summary.findings.length) {
      lines.push('  None.');
    } else {
      summary.findings.forEach(function (item, idx) {
        lines.push('  ' + (idx + 1) + '. [' + item.severity.toUpperCase() + '/' + item.category + '] ' + item.title);
        lines.push('     ' + item.explanation);
        if (item.examples.length) {
          lines.push('     Examples: ' + item.examples.join(', '));
        }
      });
    }
    lines.push('');

    if (summary.failingRequests.length) {
      lines.push('TOP FAILING REQUESTS');
      summary.failingRequests.forEach(function (r) {
        lines.push('  #' + r.index + ' [' + (r.status || 'ERR') + '] ' + r.method + ' ' + r.url + ' (' + HarParse.formatMs(r.timeMs) + ')');
      });
      lines.push('');
    }

    if (summary.slowestRequests.length) {
      lines.push('SLOWEST REQUESTS');
      summary.slowestRequests.forEach(function (r) {
        lines.push('  #' + r.index + ' ' + HarParse.formatMs(r.timeMs) + ' (TTFB ' + HarParse.formatMs(r.waitMs) + ') ' + r.method + ' ' + r.url);
      });
      lines.push('');
    }

    lines.push('RECOMMENDED NEXT STEPS');
    summary.recommendedNextSteps.forEach(function (step) {
      lines.push('  - ' + step);
    });

    return lines.join('\n') + '\n';
  }

  function buildSummary(parsed, analysis, format, options) {
    var summary = buildStructuredSummary(parsed, analysis, options);
    var fmt = (format || 'markdown').toLowerCase();
    if (fmt === 'json') {
      return JSON.stringify(summary, null, 2) + '\n';
    }
    if (fmt === 'text' || fmt === 'txt') {
      return formatPlainText(summary);
    }
    return formatMarkdown(summary);
  }

  function makeSummaryFileName(originalName, format) {
    var clean = sanitizeDownloadFileName(originalName, 'capture.har');
    var base = clean.replace(/\.(sanitized\.)?(har|json)$/i, '') || 'capture';
    var ext = format === 'json' ? '.summary.json' : (format === 'text' || format === 'txt' ? '.summary.txt' : '.summary.md');
    return sanitizeDownloadFileName(base + ext, 'capture' + ext);
  }

  function downloadTextFile(content, filename, mimeType) {
    var safeName = sanitizeDownloadFileName(filename, 'export.txt');
    var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error('Clipboard copy failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  return {
    buildStructuredSummary: buildStructuredSummary,
    buildSummary: buildSummary,
    makeSummaryFileName: makeSummaryFileName,
    downloadTextFile: downloadTextFile,
    copyToClipboard: copyToClipboard
  };
}));
