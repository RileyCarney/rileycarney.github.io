/* ============================================================
   builtin-ai-adapter.js — Progressive adapter for Chrome Built-in AI
   (LanguageModel Prompt API & Summarizer API).
   Safely handles API drift across Chrome versions and falls back to
   100% deterministic rule-based critique, condensation, and drafting.
   UMD: window.BuiltinAiAdapter / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var sl = require('./schema-lint.js');
    var te = require('./token-estimate.js');
    var tmpl = require('./templates.js');
    module.exports = factory(sl, te, tmpl);
  } else {
    root.BuiltinAiAdapter = factory(root.SchemaLint, root.TokenEstimate, root.AgentStudioTemplates);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (SchemaLint, TokenEstimate, Templates) {
  'use strict';

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'string') return 'unavailable';
    var s = raw.toLowerCase();
    if (s === 'available' || s === 'readily') return 'available';
    if (s === 'downloadable' || s === 'after-download') return 'downloadable';
    if (s === 'downloading') return 'downloading';
    return 'unavailable';
  }

  function getLanguageModelApi(env) {
    var g = env || (typeof globalThis !== 'undefined' ? globalThis : {});
    try {
      if (g.LanguageModel && (typeof g.LanguageModel.availability === 'function' || typeof g.LanguageModel.capabilities === 'function')) {
        return g.LanguageModel;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (g.ai && g.ai.languageModel) {
        return g.ai.languageModel;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function getSummarizerApi(env) {
    var g = env || (typeof globalThis !== 'undefined' ? globalThis : {});
    try {
      if (g.Summarizer && (typeof g.Summarizer.availability === 'function' || typeof g.Summarizer.capabilities === 'function')) {
        return g.Summarizer;
      }
    } catch (_e) { /* ignore */ }
    try {
      if (g.ai && g.ai.summarizer) {
        return g.ai.summarizer;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  async function probeSingle(api) {
    if (!api) return 'unavailable';
    try {
      if (typeof api.availability === 'function') {
        var av = await api.availability();
        return normalizeState(av);
      }
      if (typeof api.capabilities === 'function') {
        var caps = await api.capabilities();
        return normalizeState(caps && caps.available);
      }
    } catch (_e) {
      return 'unavailable';
    }
    return 'unavailable';
  }

  async function probeStatus(env) {
    var lmApi = getLanguageModelApi(env);
    var sumApi = getSummarizerApi(env);
    var lmState = await probeSingle(lmApi);
    var sumState = await probeSingle(sumApi);

    var anyAvailable = lmState === 'available' || sumState === 'available';
    var anyDownloadable = lmState === 'downloadable' || sumState === 'downloadable' || lmState === 'downloading' || sumState === 'downloading';

    var badgeText = 'Unavailable — using rule-based tools';
    var detail = 'Chrome Built-in AI (LanguageModel / Summarizer) is not available in this browser. All deterministic linters, estimators, and templates remain active.';
    if (anyAvailable) {
      badgeText = 'Built-in AI available';
      detail = 'On-device Chrome AI detected (LanguageModel: ' + lmState + ', Summarizer: ' + sumState + '). Zero cloud calls.';
    } else if (anyDownloadable) {
      badgeText = 'Built-in AI downloadable';
      detail = 'Chrome Built-in AI model can be downloaded on demand (LanguageModel: ' + lmState + ', Summarizer: ' + sumState + ').';
    }

    return {
      languageModel: lmState,
      summarizer: sumState,
      available: anyAvailable,
      downloadable: anyDownloadable,
      badgeText: badgeText,
      detail: detail
    };
  }

  function deterministicCritique(text, format) {
    var lintRes = SchemaLint ? SchemaLint.lint(text, format) : { issues: [], summary: { errors: 0, warnings: 0, info: 0, score: 100 } };
    var budget = TokenEstimate ? TokenEstimate.analyzeBudget(text, { format: format }) : { totalTokens: 0, status: 'green', sections: [] };
    var bullets = [];

    bullets.push('Quality Score: ' + lintRes.summary.score + '/100 (' + lintRes.summary.errors + ' error(s), ' + lintRes.summary.warnings + ' warning(s), ' + lintRes.summary.info + ' info).');
    bullets.push('Token Budget: ~' + budget.totalTokens + ' tokens [' + budget.status.toUpperCase() + '].');

    if (lintRes.issues.length === 0) {
      bullets.push('No structural or security issues detected. Next check: verify instructions specify clear trigger conditions and expected outputs.');
    } else {
      lintRes.issues.slice(0, 6).forEach(function (iss) {
        bullets.push('- [' + iss.severity.toUpperCase() + ' L' + iss.line + '] ' + iss.message);
      });
    }

    // Check ambiguous wording
    var ambiguous = (text || '').match(/\b(appropriate|properly|etc\.?|various|stuff|things|as needed|maybe|sometimes)\b/gi);
    if (ambiguous && ambiguous.length > 0) {
      var uniq = Array.from(new Set(ambiguous.map(function (w) { return w.toLowerCase(); }))).slice(0, 5);
      bullets.push('Readability Tip: Replace vague phrasing (' + uniq.join(', ') + ') with concrete commands, thresholds, or examples.');
    }

    return {
      source: 'rule-based',
      text: bullets.join('\n')
    };
  }

  function deterministicCondense(text, format) {
    var normalized = (text || '').replace(/\r\n/g, '\n');
    var lines = normalized.split('\n');
    var kept = [];
    var prevBlank = false;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trimEnd();
      if (line.trim() === '') {
        if (!prevBlank && kept.length > 0) kept.push('');
        prevBlank = true;
      } else {
        kept.push(line);
        prevBlank = false;
      }
    }

    // Extract top-level summary lines if very long
    var summary = kept.join('\n').trim();
    var beforeTokens = TokenEstimate ? TokenEstimate.estimateTokens(normalized) : 0;
    var afterTokens = TokenEstimate ? TokenEstimate.estimateTokens(summary) : 0;
    var headings = lines.filter(function (l) { return /^#{1,3}\s+/.test(l); }).slice(0, 8);

    var report = [
      'Deterministic condensation (' + format + '): ' + beforeTokens + ' → ' + afterTokens + ' estimated tokens.',
      headings.length > 0 ? ('Structure: ' + headings.join(' | ')) : 'No Markdown headings detected.'
    ];

    if (beforeTokens > 2000) {
      report.push('Recommendation: Move verbose examples or checklists into linked reference files or separate SKILL.md modules.');
    }

    return {
      source: 'rule-based',
      text: report.join('\n'),
      condensed: summary
    };
  }

  function deterministicDraft(promptText, format) {
    var topic = (promptText || '').trim() || 'project-workflow';
    var slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'custom-skill';
    if (format === 'skill') {
      return {
        source: 'rule-based',
        text: [
          '---',
          'name: ' + slug,
          'description: ' + topic.replace(/[\r\n]+/g, ' ').slice(0, 200) + '. Use when working on ' + slug + ' tasks.',
          'version: 1.0.0',
          '---',
          '',
          '# ' + topic.replace(/[\r\n]+/g, ' ').slice(0, 80),
          '',
          '## Goal',
          '',
          topic.replace(/[\r\n]+/g, ' ').slice(0, 300),
          '',
          '## Steps',
          '',
          '1. Inspect relevant files before editing.',
          '2. Apply minimal, well-tested changes.',
          '3. Run automated verification and report results.',
          ''
        ].join('\n')
      };
    }
    if (format === 'agents') {
      return {
        source: 'rule-based',
        text: [
          '# AGENTS.md — ' + topic.replace(/[\r\n]+/g, ' ').slice(0, 60),
          '',
          '## Overview',
          '',
          topic.replace(/[\r\n]+/g, ' ').slice(0, 240),
          '',
          '## Commands',
          '',
          '- Test: `npm test`',
          '- Lint: `npm run lint`',
          '',
          '## Conventions & Constraints',
          '',
          '- Keep edits scoped to the requested directory.',
          '- Never commit secrets or credentials.',
          ''
        ].join('\n')
      };
    }
    if (format === 'llms') {
      return {
        source: 'rule-based',
        text: [
          '# ' + topic.replace(/[\r\n]+/g, ' ').slice(0, 60),
          '',
          '> ' + topic.replace(/[\r\n]+/g, ' ').slice(0, 200),
          '',
          '## Documentation',
          '',
          '- [README](README.md): Project overview and setup instructions.',
          ''
        ].join('\n')
      };
    }
    var base = Templates ? Templates.getTemplate(format) : { content: '{}' };
    return {
      source: 'rule-based',
      text: base.content
    };
  }

  async function runWithDownloadOption(api, createOpts, onDownloadProgress) {
    var opts = Object.assign({}, createOpts || {});
    if (typeof onDownloadProgress === 'function') {
      opts.monitor = function (m) {
        if (m && typeof m.addEventListener === 'function') {
          m.addEventListener('downloadprogress', function (ev) {
            onDownloadProgress(ev && typeof ev.loaded === 'number' ? ev.loaded : 0);
          });
        }
      };
    }
    return api.create(opts);
  }

  async function critique(text, format, options) {
    var opts = options || {};
    var api = getLanguageModelApi(opts.env);
    var state = await probeSingle(api);
    if (state === 'available' || (opts.allowDownload && state === 'downloadable')) {
      var session = null;
      try {
        session = await runWithDownloadOption(api, {
          systemPrompt: 'You are a concise technical reviewer auditing AI agent context files (SKILL.md, AGENTS.md, llms.txt, MCP JSON Schemas). Highlight ambiguity, bloat, and security risks in bullet points.'
        }, opts.onDownloadProgress);
        var reply = await session.prompt('Format: ' + format + '\n\nReview this document:\n\n' + (text || '').slice(0, 8000));
        return { source: 'builtin-ai', text: String(reply || '') };
      } catch (_e) {
        // Fall through to deterministic critique cleanly
      } finally {
        if (session && typeof session.destroy === 'function') {
          try { session.destroy(); } catch (_d) { /* ignore */ }
        }
      }
    }
    return deterministicCritique(text, format);
  }

  async function condense(text, format, options) {
    var opts = options || {};
    var api = getSummarizerApi(opts.env);
    var state = await probeSingle(api);
    if (state === 'available' || (opts.allowDownload && state === 'downloadable')) {
      var summarizer = null;
      try {
        summarizer = await runWithDownloadOption(api, { type: 'key-points', length: 'medium' }, opts.onDownloadProgress);
        var summary = await summarizer.summarize((text || '').slice(0, 12000));
        return { source: 'builtin-ai', text: String(summary || '') };
      } catch (_e) {
        // Fall through cleanly
      } finally {
        if (summarizer && typeof summarizer.destroy === 'function') {
          try { summarizer.destroy(); } catch (_d) { /* ignore */ }
        }
      }
    }
    return deterministicCondense(text, format);
  }

  async function draftStarter(promptText, format, options) {
    var opts = options || {};
    var api = getLanguageModelApi(opts.env);
    var state = await probeSingle(api);
    if (state === 'available' || (opts.allowDownload && state === 'downloadable')) {
      var session = null;
      try {
        session = await runWithDownloadOption(api, {
          systemPrompt: 'Generate a concise, valid ' + format + ' document with no extra commentary.'
        }, opts.onDownloadProgress);
        var draft = await session.prompt(String(promptText || '').slice(0, 1500));
        if (draft && String(draft).trim()) {
          return { source: 'builtin-ai', text: String(draft) };
        }
      } catch (_e) {
        // Fall through cleanly
      } finally {
        if (session && typeof session.destroy === 'function') {
          try { session.destroy(); } catch (_d) { /* ignore */ }
        }
      }
    }
    return deterministicDraft(promptText, format);
  }

  return {
    probeStatus: probeStatus,
    critique: critique,
    condense: condense,
    draftStarter: draftStarter,
    deterministicCritique: deterministicCritique,
    deterministicCondense: deterministicCondense,
    deterministicDraft: deterministicDraft
  };
}));
