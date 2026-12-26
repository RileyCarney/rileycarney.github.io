/* ============================================================
   token-estimate.js — Fast deterministic token-budget estimator
   Heuristic approximation of modern BPE tokenizers (char/word/code/CJK)
   with per-section breakdown and green/amber/red budget thresholds.
   UMD: window.TokenEstimate / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TokenEstimate = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_GREEN_MAX = 2000;
  var DEFAULT_AMBER_MAX = 6000;

  function estimateTokens(text) {
    if (!text || typeof text !== 'string') return 0;
    var trimmed = text.trim();
    if (!trimmed) return 0;

    // Split roughly into CJK characters, word runs, numbers, and punctuation/symbols
    var tokens = 0;
    var cjkRe = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/g;
    var cjkMatches = trimmed.match(cjkRe);
    var cjkCount = cjkMatches ? cjkMatches.length : 0;
    tokens += Math.ceil(cjkCount * 1.15);

    var nonCjk = cjkCount > 0 ? trimmed.replace(cjkRe, ' ') : trimmed;
    var parts = nonCjk.match(/[A-Za-z]+|[0-9]+|[^\sA-Za-z0-9]/g);
    if (!parts) return tokens;

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (/^[A-Za-z]+$/.test(p)) {
        if (p.length <= 4) {
          tokens += 1;
        } else if (p.length <= 8) {
          tokens += 1.3;
        } else {
          tokens += Math.ceil(p.length / 4);
        }
      } else if (/^[0-9]+$/.test(p)) {
        tokens += Math.max(1, Math.ceil(p.length / 3));
      } else {
        tokens += 0.6;
      }
    }

    return Math.max(1, Math.round(tokens));
  }

  function splitMarkdownSections(text) {
    var normalized = (text || '').replace(/\r\n/g, '\n');
    var lines = normalized.split('\n');
    var sections = [];
    var current = { heading: '(Preamble / Frontmatter)', level: 0, startLine: 1, lines: [] };
    var inFence = false;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fenceMatch = /^(`{3,}|~{3,})/.exec(line.trim());
      if (fenceMatch) {
        inFence = !inFence;
        current.lines.push(line);
        continue;
      }
      if (!inFence) {
        var hMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
        if (hMatch) {
          if (current.lines.length > 0) {
            sections.push({
              heading: current.heading,
              level: current.level,
              startLine: current.startLine,
              endLine: i,
              text: current.lines.join('\n')
            });
          }
          current = {
            heading: hMatch[2].replace(/\s+#+$/, ''),
            level: hMatch[1].length,
            startLine: i + 1,
            lines: [line]
          };
          continue;
        }
      }
      current.lines.push(line);
    }

    if (current.lines.length > 0) {
      sections.push({
        heading: current.heading,
        level: current.level,
        startLine: current.startLine,
        endLine: lines.length,
        text: current.lines.join('\n')
      });
    }

    return sections;
  }

  function splitJsonSections(text) {
    var normalized = (text || '').replace(/\r\n/g, '\n');
    try {
      var parsed = JSON.parse(normalized);
      if (Array.isArray(parsed)) {
        return parsed.map(function (item, idx) {
          var name = (item && typeof item === 'object' && item.name) ? String(item.name) : ('Item ' + (idx + 1));
          return {
            heading: name,
            level: 1,
            startLine: 1,
            endLine: normalized.split('\n').length,
            text: JSON.stringify(item, null, 2)
          };
        });
      }
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.tools)) {
          return parsed.tools.map(function (t, idx) {
            var tName = (t && typeof t === 'object' && t.name) ? String(t.name) : ('Tool ' + (idx + 1));
            return {
              heading: 'tool: ' + tName,
              level: 1,
              startLine: 1,
              endLine: normalized.split('\n').length,
              text: JSON.stringify(t, null, 2)
            };
          });
        }
        return Object.keys(parsed).map(function (k) {
          var entry = {};
          entry[k] = parsed[k];
          return {
            heading: k,
            level: 1,
            startLine: 1,
            endLine: normalized.split('\n').length,
            text: JSON.stringify(entry, null, 2)
          };
        });
      }
    } catch (_e) {
      // Fallback to single block when JSON is incomplete
    }
    return [{
      heading: '(JSON Document)',
      level: 0,
      startLine: 1,
      endLine: normalized.split('\n').length,
      text: normalized
    }];
  }

  function analyzeBudget(text, options) {
    var opts = options || {};
    var greenMax = typeof opts.greenMax === 'number' ? opts.greenMax : DEFAULT_GREEN_MAX;
    var amberMax = typeof opts.amberMax === 'number' ? opts.amberMax : DEFAULT_AMBER_MAX;
    var input = typeof text === 'string' ? text : '';
    var normalized = input.replace(/\r\n/g, '\n');
    var totalTokens = estimateTokens(normalized);
    var chars = normalized.length;
    var lines = normalized ? normalized.split('\n').length : 0;
    var words = normalized.trim() ? normalized.trim().split(/\s+/).length : 0;

    var status = 'green';
    var budgetLabel = 'Optimal (<' + greenMax + ' tokens)';
    if (totalTokens > amberMax) {
      status = 'red';
      budgetLabel = 'Oversized (>' + amberMax + ' tokens)';
    } else if (totalTokens >= greenMax) {
      status = 'amber';
      budgetLabel = 'Watch budget (' + greenMax + '–' + amberMax + ' tokens)';
    }

    var rawSections = opts.format === 'mcp-json'
      ? splitJsonSections(normalized)
      : splitMarkdownSections(normalized);

    var sections = rawSections.map(function (sec) {
      var tok = estimateTokens(sec.text);
      return {
        heading: sec.heading,
        level: sec.level,
        startLine: sec.startLine,
        endLine: sec.endLine,
        chars: sec.text.length,
        tokens: tok,
        pct: totalTokens > 0 ? Math.round((tok / totalTokens) * 100) : 0
      };
    }).filter(function (sec) {
      return sec.chars > 0;
    });

    return {
      totalTokens: totalTokens,
      chars: chars,
      lines: lines,
      words: words,
      status: status,
      budgetLabel: budgetLabel,
      thresholds: { greenMax: greenMax, amberMax: amberMax },
      sections: sections
    };
  }

  return {
    DEFAULT_GREEN_MAX: DEFAULT_GREEN_MAX,
    DEFAULT_AMBER_MAX: DEFAULT_AMBER_MAX,
    estimateTokens: estimateTokens,
    analyzeBudget: analyzeBudget
  };
}));
