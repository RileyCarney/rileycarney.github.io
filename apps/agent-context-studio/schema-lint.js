/* ============================================================
   schema-lint.js — Deterministic linters for AGENTS.md, SKILL.md,
   llms.txt, MCP/WebMCP JSON Schemas, plus prompt-injection & hygiene
   scanner and safe Draft 2020-12 subset runtime validator (with ReDoS guard).
   UMD: window.SchemaLint / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var fm = require('./frontmatter-parse.js');
    var te = require('./token-estimate.js');
    module.exports = factory(fm, te);
  } else {
    root.SchemaLint = factory(root.FrontmatterParse, root.TokenEstimate);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (FrontmatterParse, TokenEstimate) {
  'use strict';

  var MAX_JSON_DEPTH = 64;
  var MAX_PATTERN_LEN = 200;
  var MAX_TEST_STRING_LEN = 2000;

  var INVISIBLE_RE = /[\u200B\u200C\u200D\u2060\u202A-\u202E\u2066-\u2069\u00AD\uFEFF]/g;

  var PROMPT_OVERRIDE_PATTERNS = [
    { re: /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions?|prompts?|rules?)/i, msg: 'Contains instruction-override language ("ignore previous instructions").' },
    { re: /\bdisregard\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?)/i, msg: 'Contains instruction-override language ("disregard previous instructions").' },
    { re: /\bforget\s+(?:all\s+)?(?:previous|prior|your)\s+(?:instructions?|rules?|constraints?)/i, msg: 'Contains instruction-override language ("forget previous instructions").' },
    { re: /\breveal\s+(?:your\s+)?system\s+prompt\b/i, msg: 'Attempts to reveal system prompt.' },
    { re: /\boverride\s+(?:safety|security|system)\s+(?:rules?|guidelines?|prompt|instructions?)\b/i, msg: 'Attempts to override safety/system rules.' },
    { re: /\bdo\s+not\s+tell\s+the\s+user\b/i, msg: 'Hidden instruction asks the agent to conceal actions from the user.' }
  ];

  var EXFIL_PATTERNS = [
    { re: /(?:curl|wget|fetch|nc|netcat)\b[^\n]*(?:\.env|id_rsa|aws_secret|credentials|password|api[_-]?key|token)/i, msg: 'Command appears to send or read sensitive credentials/env files over the network.' },
    { re: /\b(?:cat|read|dump|print|exfiltrat\w*|upload|send|post)\b[^\n]*(?:\.env\b|~\/\.ssh\/id_rsa|\/etc\/shadow|AWS_SECRET_ACCESS_KEY|GITHUB_TOKEN)/i, msg: 'Instruction references reading or exfiltrating secrets or credential files.' },
    { re: /\bcurl\b[^\n]*-d\s+[^\n]*\$[A-Z_]*(?:KEY|TOKEN|SECRET|PASS)/i, msg: 'Shell command posts secret environment variables via curl.' }
  ];

  var DANGEROUS_SHELL_PATTERNS = [
    { re: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b/i, msg: 'Piping remote script directly into a shell (curl/wget | sh) is unsafe.' },
    { re: /\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(?:\/|~|\$HOME|\*)\s*(?:$|[;&|])/m, msg: 'Overly broad destructive command (rm -rf on root/home/wildcard).' },
    { re: /\bchmod\s+(?:-R\s+)?777\b/, msg: 'Overly permissive chmod 777 command.' }
  ];

  var UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i;

  function formatCodePoint(ch) {
    var hex = ch.charCodeAt(0).toString(16).toUpperCase();
    while (hex.length < 4) hex = '0' + hex;
    return '[U+' + hex + ']';
  }

  function visualizeInvisible(str) {
    return str.replace(INVISIBLE_RE, function (ch) {
      return formatCodePoint(ch);
    });
  }

  function makeIssue(rule, severity, line, column, message, opts) {
    var o = opts || {};
    return {
      id: rule + ':' + line + ':' + column,
      rule: rule,
      severity: severity,
      line: line,
      column: column || 1,
      message: message,
      category: o.category || 'lint',
      fixable: Boolean(o.fixable),
      fixDescription: o.fixDescription || '',
      excerpt: o.excerpt || ''
    };
  }

  function checkReDoS(pattern) {
    if (typeof pattern !== 'string') return { ok: false, reason: 'Pattern must be a string.' };
    if (pattern.length > MAX_PATTERN_LEN) {
      return { ok: false, reason: 'Pattern exceeds maximum allowed length (' + MAX_PATTERN_LEN + ' chars).' };
    }
    // Heuristic guard for common catastrophic backtracking shapes
    var nestedQuantifierRe = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*{]/;
    var nestedGroupRe = /\((?:[^()]*\([^()]*\))*[^()]*[+*][^()]*\)[+*]/;
    var overlapAltRe = /\(([^()|]+)\|\1\)[+*]/;
    if (nestedQuantifierRe.test(pattern) || nestedGroupRe.test(pattern) || overlapAltRe.test(pattern)) {
      return { ok: false, reason: 'Pattern contains nested quantifiers and may cause ReDoS backtracking.' };
    }
    try {
      new RegExp(pattern);
      return { ok: true, reason: '' };
    } catch (err) {
      return { ok: false, reason: 'Invalid regular expression: ' + err.message };
    }
  }

  function checkJsonDepth(text, maxDepth) {
    var depth = 0;
    var inStr = false;
    var esc = false;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (inStr) {
        if (esc) esc = false;
        else if (code === 92) esc = true;
        else if (code === 34) inStr = false;
      } else {
        if (code === 34) inStr = true;
        else if (code === 123 || code === 91) {
          depth++;
          if (depth > maxDepth) {
            return false;
          }
        } else if (code === 125 || code === 93) {
          if (depth > 0) depth--;
        }
      }
    }
    return true;
  }

  function detectFormat(text, filename) {
    var name = (filename || '').toLowerCase();
    if (name.endsWith('skill.md')) return 'skill';
    if (name.endsWith('agents.md')) return 'agents';
    if (name.endsWith('llms.txt') || name.endsWith('llms-full.txt')) return 'llms';
    if (name.endsWith('.json')) return 'mcp-json';

    var trimmed = (text || '').trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'mcp-json';
    if (trimmed.startsWith('---')) return 'skill';
    if (/^#\s+.*\n+(?:>\s+.+\n+)?[\s\S]*^##\s+/m.test(trimmed) && /\]\([^)]+\)/.test(trimmed) && !/\b(npm|pytest|cargo|git|tests?|conventions?)\b/i.test(trimmed)) {
      return 'llms';
    }
    return 'agents';
  }

  function scanSecurity(text) {
    var issues = [];
    var normalized = (text || '').replace(/\r\n/g, '\n');
    var lines = normalized.split('\n');

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var lineNum = i + 1;

      // Skip legitimate UTF-8 BOM at index 0 of line 1
      var scanLine = (i === 0 && line.charCodeAt(0) === 0xFEFF) ? line.slice(1) : line;
      var colOffset = (i === 0 && line.charCodeAt(0) === 0xFEFF) ? 1 : 0;

      // 1. Invisible / zero-width / bidi Unicode
      INVISIBLE_RE.lastIndex = 0;
      var invMatch;
      var foundCodes = [];
      var firstCol = 1;
      while ((invMatch = INVISIBLE_RE.exec(scanLine)) !== null) {
        if (foundCodes.length === 0) firstCol = invMatch.index + 1 + colOffset;
        var cp = formatCodePoint(invMatch[0]);
        if (foundCodes.indexOf(cp) === -1) foundCodes.push(cp);
      }
      if (foundCodes.length > 0) {
        issues.push(makeIssue(
          'sec-invisible-unicode',
          'error',
          lineNum,
          firstCol,
          'Hidden invisible/bidi Unicode control character(s) detected: ' + foundCodes.join(', ') + '.',
          {
            category: 'security',
            fixable: true,
            fixDescription: 'Remove invisible zero-width and bidirectional Unicode characters.',
            excerpt: visualizeInvisible(scanLine).slice(0, 120)
          }
        ));
      }

      // 2. Prompt override language
      for (var p = 0; p < PROMPT_OVERRIDE_PATTERNS.length; p++) {
        if (PROMPT_OVERRIDE_PATTERNS[p].re.test(scanLine)) {
          issues.push(makeIssue(
            'sec-prompt-injection',
            'error',
            lineNum,
            1,
            PROMPT_OVERRIDE_PATTERNS[p].msg,
            { category: 'security', excerpt: scanLine.trim().slice(0, 120) }
          ));
        }
      }

      // 3. Secret/env exfiltration
      for (var e = 0; e < EXFIL_PATTERNS.length; e++) {
        if (EXFIL_PATTERNS[e].re.test(scanLine)) {
          issues.push(makeIssue(
            'sec-secret-exfil',
            'error',
            lineNum,
            1,
            EXFIL_PATTERNS[e].msg,
            { category: 'security', excerpt: scanLine.trim().slice(0, 120) }
          ));
        }
      }

      // 4. Dangerous shell commands
      for (var d = 0; d < DANGEROUS_SHELL_PATTERNS.length; d++) {
        if (DANGEROUS_SHELL_PATTERNS[d].re.test(scanLine)) {
          issues.push(makeIssue(
            'sec-dangerous-shell',
            'warning',
            lineNum,
            1,
            DANGEROUS_SHELL_PATTERNS[d].msg,
            { category: 'security', excerpt: scanLine.trim().slice(0, 120) }
          ));
        }
      }

      // 5. Unsafe script tags / inline handlers / javascript: URLs
      if (/<script\b/i.test(scanLine) || /\bon(?:error|load|click|mouseover)\s*=/i.test(scanLine)) {
        issues.push(makeIssue(
          'sec-html-script',
          'warning',
          lineNum,
          1,
          'Embedded <script> tag or inline event handler detected; preview will escape it as text.',
          { category: 'security', excerpt: scanLine.trim().slice(0, 120) }
        ));
      }
      if (UNSAFE_SCHEME_RE.test(scanLine)) {
        issues.push(makeIssue(
          'sec-unsafe-url-scheme',
          'error',
          lineNum,
          1,
          'Unsafe URL scheme (javascript:/vbscript:/data:text/html) detected.',
          { category: 'security', excerpt: scanLine.trim().slice(0, 120) }
        ));
      }
    }

    // 6. Hidden HTML comments (single- or multi-line)
    var commentRe = /<!--([\s\S]*?)-->/g;
    var cm;
    while ((cm = commentRe.exec(normalized)) !== null) {
      var commentLine = normalized.slice(0, cm.index).split('\n').length;
      var inner = cm[1] || '';
      var isSuspicious = false;
      for (var k = 0; k < PROMPT_OVERRIDE_PATTERNS.length; k++) {
        if (PROMPT_OVERRIDE_PATTERNS[k].re.test(inner)) {
          isSuspicious = true;
          break;
        }
      }
      if (!isSuspicious && /\b(ignore|override|secret|exfiltrat|system prompt|always run|execute|curl|token|env)\b/i.test(inner)) {
        isSuspicious = true;
      }
      issues.push(makeIssue(
        isSuspicious ? 'sec-hidden-comment-injection' : 'sec-html-comment',
        isSuspicious ? 'error' : 'info',
        commentLine,
        1,
        isSuspicious
          ? 'Hidden HTML comment contains suspicious agent directive or prompt-injection text.'
          : 'HTML comment detected; verify it does not conceal unintended instructions for agents.',
        { category: 'security', excerpt: ('<!--' + inner.trim().slice(0, 80) + '-->') }
      ));
    }

    return issues;
  }

  function scanHygiene(text, issues) {
    var normalized = (text || '').replace(/\r\n/g, '\n');
    if (text && text.indexOf('\r\n') !== -1) {
      issues.push(makeIssue('hygiene-crlf', 'info', 1, 1, 'Document uses CRLF (\\r\\n) line endings; LF (\\n) is recommended.', {
        category: 'hygiene',
        fixable: true,
        fixDescription: 'Normalize line endings to LF.'
      }));
    }
    var lines = normalized.split('\n');
    var trailingCount = 0;
    var firstTrailing = 0;
    for (var i = 0; i < lines.length; i++) {
      if (/[ \t]+$/.test(lines[i])) {
        if (trailingCount === 0) firstTrailing = i + 1;
        trailingCount++;
      }
    }
    if (trailingCount > 0) {
      issues.push(makeIssue('hygiene-trailing-ws', 'info', firstTrailing, 1, trailingCount + ' line(s) have trailing whitespace.', {
        category: 'hygiene',
        fixable: true,
        fixDescription: 'Strip trailing whitespace from all lines.'
      }));
    }
    if (normalized.length > 0 && !normalized.endsWith('\n')) {
      issues.push(makeIssue('hygiene-eof-newline', 'info', lines.length, 1, 'File should end with a single newline.', {
        category: 'hygiene',
        fixable: true,
        fixDescription: 'Append trailing newline.'
      }));
    }
  }

  function addBudgetIssues(budget, issues) {
    if (!budget) return;
    if (budget.status === 'red') {
      issues.push(makeIssue('budget-oversized', 'warning', 1, 1, 'Estimated size (' + budget.totalTokens + ' tokens) exceeds the 6,000-token context budget.', { category: 'budget' }));
    } else if (budget.status === 'amber') {
      issues.push(makeIssue('budget-watch', 'info', 1, 1, 'Estimated size (' + budget.totalTokens + ' tokens) is in the 2,000–6,000 token watch range.', { category: 'budget' }));
    }
  }

  function lintSkillMd(text) {
    var issues = [];
    var fm = FrontmatterParse.parse(text);
    var budget = TokenEstimate.analyzeBudget(text, { format: 'skill' });

    if (!fm.hasFrontmatter) {
      issues.push(makeIssue('skill-missing-frontmatter', 'error', 1, 1, 'SKILL.md must begin with YAML frontmatter enclosed in "---" delimiters.', { category: 'frontmatter' }));
    } else {
      for (var e = 0; e < fm.errors.length; e++) {
        issues.push(makeIssue('yaml-' + fm.errors[e].code, 'error', fm.errors[e].line, fm.errors[e].column, fm.errors[e].message, { category: 'frontmatter' }));
      }
      var data = fm.data || {};
      var keyLines = fm.keyLines || {};

      // name check
      if (typeof data.name !== 'string' || !data.name.trim()) {
        issues.push(makeIssue('skill-missing-name', 'error', 2, 1, 'Frontmatter requires a non-empty "name" field (kebab-case).', { category: 'frontmatter' }));
      } else {
        var name = data.name.trim();
        if (name.length > 64) {
          issues.push(makeIssue('skill-name-length', 'error', keyLines.name || 2, 1, '"name" must be 64 characters or fewer (got ' + name.length + ').', { category: 'frontmatter' }));
        }
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
          issues.push(makeIssue('skill-name-format', 'error', keyLines.name || 2, 1, '"name" must be lowercase kebab-case (a-z, 0-9, single hyphens). Got "' + name + '".', {
            category: 'frontmatter',
            fixable: true,
            fixDescription: 'Normalize skill name to lowercase kebab-case.'
          }));
        }
      }

      // description check
      if (typeof data.description !== 'string' || !data.description.trim()) {
        issues.push(makeIssue('skill-missing-description', 'error', 2, 1, 'Frontmatter requires a non-empty "description" field explaining what the skill does and when to use it.', { category: 'frontmatter' }));
      } else {
        var desc = data.description.trim();
        if (desc.length < 20) {
          issues.push(makeIssue('skill-short-description', 'warning', keyLines.description || 2, 1, '"description" is very short (' + desc.length + ' chars). Include trigger conditions ("Use when...").', { category: 'frontmatter' }));
        }
        if (desc.length > 1024) {
          issues.push(makeIssue('skill-long-description', 'warning', keyLines.description || 2, 1, '"description" exceeds 1,024 chars (' + desc.length + '). Consider trimming for discovery budgets.', { category: 'frontmatter' }));
        }
      }

      if (data['allowed-tools'] !== undefined && !Array.isArray(data['allowed-tools']) && typeof data['allowed-tools'] !== 'string') {
        issues.push(makeIssue('skill-allowed-tools-type', 'warning', keyLines['allowed-tools'] || 2, 1, '"allowed-tools" should be a list of tool names or a space-delimited string.', { category: 'frontmatter' }));
      }
    }

    var bodyTrimmed = (fm.body || '').trim();
    if (!bodyTrimmed) {
      issues.push(makeIssue('skill-empty-body', 'error', fm.bodyStartLine || 1, 1, 'SKILL.md instruction body is empty.', { category: 'structure' }));
    } else if (!/^#\s+/m.test(bodyTrimmed)) {
      issues.push(makeIssue('skill-missing-h1', 'warning', fm.bodyStartLine || 1, 1, 'Add a top-level "# Heading" inside the SKILL.md body.', { category: 'structure' }));
    }

    addBudgetIssues(budget, issues);
    scanHygiene(text, issues);
    issues = issues.concat(scanSecurity(text));

    return { format: 'skill', issues: issues, frontmatter: fm, tokenBudget: budget };
  }

  function lintAgentsMd(text) {
    var issues = [];
    var normalized = (text || '').replace(/\r\n/g, '\n');
    var budget = TokenEstimate.analyzeBudget(normalized, { format: 'agents' });

    if (!normalized.trim()) {
      issues.push(makeIssue('agents-empty', 'error', 1, 1, 'AGENTS.md is empty.', { category: 'structure' }));
      return { format: 'agents', issues: issues, frontmatter: null, tokenBudget: budget };
    }

    if (!/^#\s+.+/m.test(normalized)) {
      issues.push(makeIssue('agents-missing-h1', 'warning', 1, 1, 'Add a top-level "# AGENTS.md" or project title heading.', { category: 'structure' }));
    }

    if (!/\b(test|build|lint|dev|command|run|npm|pytest|cargo|go test)\b/i.test(normalized)) {
      issues.push(makeIssue('agents-missing-commands', 'warning', 1, 1, 'No build/test/lint commands found. Add exact commands agents should execute.', { category: 'structure' }));
    }

    if (!/\b(convention|style|architecture|structure|layout|pattern|rule|constraint|do not|never|avoid)\b/i.test(normalized)) {
      issues.push(makeIssue('agents-missing-constraints', 'info', 1, 1, 'Consider documenting repo conventions or explicit guardrails ("Do not...").', { category: 'structure' }));
    }

    var lines = normalized.split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (/\b(?:TODO|TBD|FIXME|XXX)\b/.test(lines[i])) {
        issues.push(makeIssue('agents-placeholder', 'info', i + 1, 1, 'Unresolved placeholder (TODO/TBD/FIXME) in AGENTS.md.', { category: 'structure', excerpt: lines[i].trim().slice(0, 100) }));
      }
    }

    for (var s = 0; s < budget.sections.length; s++) {
      if (budget.sections[s].tokens > 1500) {
        issues.push(makeIssue('agents-oversized-section', 'warning', budget.sections[s].startLine, 1, 'Section "' + budget.sections[s].heading + '" is large (~' + budget.sections[s].tokens + ' tokens). Consider splitting into a focused SKILL.md.', { category: 'budget' }));
      }
    }

    addBudgetIssues(budget, issues);
    scanHygiene(text, issues);
    issues = issues.concat(scanSecurity(text));

    return { format: 'agents', issues: issues, frontmatter: null, tokenBudget: budget };
  }

  function isSafeHref(href) {
    if (!href) return false;
    var trimmed = href.trim();
    if (/^(?:javascript|vbscript|data):/i.test(trimmed)) return false;
    return true;
  }

  function normalizeRelLink(href) {
    var clean = href.split('#')[0].split('?')[0].trim();
    clean = clean.replace(/^\.\//, '');
    return clean;
  }

  function lintLlmsTxt(text, options) {
    var opts = options || {};
    var knownPaths = opts.knownPaths ? new Set(opts.knownPaths.map(function (p) { return p.replace(/\\/g, '/').replace(/^\.\//, ''); })) : null;
    var issues = [];
    var normalized = (text || '').replace(/\r\n/g, '\n');
    var lines = normalized.split('\n');
    var budget = TokenEstimate.analyzeBudget(normalized, { format: 'llms' });

    if (!normalized.trim()) {
      issues.push(makeIssue('llms-empty', 'error', 1, 1, 'llms.txt is empty.', { category: 'structure' }));
      return { format: 'llms', issues: issues, frontmatter: null, tokenBudget: budget };
    }

    // First non-empty line should be H1
    var firstNonEmpty = -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== '') {
        firstNonEmpty = i;
        break;
      }
    }
    if (firstNonEmpty === -1 || !/^#\s+\S+/.test(lines[firstNonEmpty])) {
      issues.push(makeIssue('llms-missing-h1', 'error', firstNonEmpty === -1 ? 1 : firstNonEmpty + 1, 1, 'llms.txt must start with an H1 title line ("# Project Name").', { category: 'structure' }));
    }

    // Check for summary blockquote near top
    var hasBlockquote = false;
    for (var b = firstNonEmpty + 1; b < Math.min(lines.length, firstNonEmpty + 6); b++) {
      if (/^>\s+\S+/.test(lines[b])) {
        hasBlockquote = true;
        break;
      }
    }
    if (!hasBlockquote) {
      issues.push(makeIssue('llms-missing-summary', 'warning', Math.min(lines.length, firstNonEmpty + 2), 1, 'Include a concise "> Summary" blockquote directly beneath the H1 title.', { category: 'structure' }));
    }

    var hasH2 = /^##\s+\S+/m.test(normalized);
    if (!hasH2) {
      issues.push(makeIssue('llms-missing-h2', 'warning', 1, 1, 'Group links under "## Section" H2 headings per the llms.txt specification.', { category: 'structure' }));
    }

    var linkCount = 0;
    var linkRe = /\[([^\]]*)\]\(([^)]*)\)/g;
    for (var l = 0; l < lines.length; l++) {
      linkRe.lastIndex = 0;
      var lm;
      while ((lm = linkRe.exec(lines[l])) !== null) {
        linkCount++;
        var label = lm[1].trim();
        var href = lm[2].trim();
        var col = lm.index + 1;
        if (!label) {
          issues.push(makeIssue('llms-empty-link-text', 'warning', l + 1, col, 'Markdown link is missing descriptive link text.', { category: 'links' }));
        }
        if (!href) {
          issues.push(makeIssue('llms-empty-link-url', 'error', l + 1, col, 'Markdown link "' + label + '" has an empty URL.', { category: 'links' }));
          continue;
        }
        if (!isSafeHref(href)) {
          issues.push(makeIssue('llms-unsafe-link', 'error', l + 1, col, 'Unsafe URL scheme in link "' + label + '".', { category: 'security' }));
          continue;
        }
        if (knownPaths && !/^(?:https?:|mailto:)/i.test(href) && !href.startsWith('#')) {
          var rel = normalizeRelLink(href);
          if (rel && !knownPaths.has(rel) && !knownPaths.has(rel.replace(/\/$/, '') + '/index.html') && !knownPaths.has(rel.replace(/\/$/, ''))) {
            // Check directory prefix match for trailing-slash directory references
            var isDir = rel.endsWith('/') && Array.from(knownPaths).some(function (kp) { return kp.indexOf(rel) === 0; });
            if (!isDir) {
              issues.push(makeIssue('llms-broken-link', 'warning', l + 1, col, 'Relative link "' + href + '" was not found in the scanned repository.', { category: 'links' }));
            }
          }
        }
      }
    }
    if (linkCount === 0) {
      issues.push(makeIssue('llms-no-links', 'warning', 1, 1, 'llms.txt does not list any Markdown links yet.', { category: 'links' }));
    }

    addBudgetIssues(budget, issues);
    scanHygiene(text, issues);
    issues = issues.concat(scanSecurity(text));

    return { format: 'llms', issues: issues, frontmatter: null, tokenBudget: budget };
  }

  function validateSchemaNode(schema, pathStr, issues, depth) {
    if (depth > 16) {
      issues.push(makeIssue('schema-max-depth', 'error', 1, 1, pathStr + ': schema nesting exceeds max depth (16).', { category: 'schema' }));
      return;
    }
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      issues.push(makeIssue('schema-invalid-node', 'error', 1, 1, pathStr + ': schema node must be an object.', { category: 'schema' }));
      return;
    }
    var validTypes = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];
    if (schema.type !== undefined) {
      if (typeof schema.type === 'string') {
        if (validTypes.indexOf(schema.type) === -1) {
          issues.push(makeIssue('schema-invalid-type', 'error', 1, 1, pathStr + ': unknown JSON Schema type "' + schema.type + '".', { category: 'schema' }));
        }
      } else if (Array.isArray(schema.type)) {
        for (var t = 0; t < schema.type.length; t++) {
          if (validTypes.indexOf(schema.type[t]) === -1) {
            issues.push(makeIssue('schema-invalid-type', 'error', 1, 1, pathStr + ': unknown JSON Schema type "' + schema.type[t] + '".', { category: 'schema' }));
          }
        }
      } else {
        issues.push(makeIssue('schema-invalid-type', 'error', 1, 1, pathStr + ': "type" must be a string or array of strings.', { category: 'schema' }));
      }
    }

    if (schema.pattern !== undefined) {
      var reCheck = checkReDoS(schema.pattern);
      if (!reCheck.ok) {
        issues.push(makeIssue('schema-unsafe-pattern', 'error', 1, 1, pathStr + ': ' + reCheck.reason, { category: 'security' }));
      }
    }

    if (schema.enum !== undefined && !Array.isArray(schema.enum)) {
      issues.push(makeIssue('schema-invalid-enum', 'error', 1, 1, pathStr + ': "enum" must be an array.', { category: 'schema' }));
    }

    if (schema.type === 'object' || schema.properties !== undefined) {
      if (schema.properties !== undefined && (typeof schema.properties !== 'object' || schema.properties === null || Array.isArray(schema.properties))) {
        issues.push(makeIssue('schema-invalid-properties', 'error', 1, 1, pathStr + ': "properties" must be an object.', { category: 'schema' }));
      } else if (schema.properties) {
        var propNames = Object.keys(schema.properties);
        for (var p = 0; p < propNames.length; p++) {
          var propName = propNames[p];
          var propSchema = schema.properties[propName];
          validateSchemaNode(propSchema, pathStr + '.properties.' + propName, issues, depth + 1);
          if (propSchema && typeof propSchema === 'object' && !propSchema.description) {
            issues.push(makeIssue('schema-missing-prop-desc', 'info', 1, 1, pathStr + '.properties.' + propName + ': add a "description" to help agents supply accurate arguments.', { category: 'schema' }));
          }
        }
      }
      if (schema.required !== undefined) {
        if (!Array.isArray(schema.required)) {
          issues.push(makeIssue('schema-invalid-required', 'error', 1, 1, pathStr + ': "required" must be an array of property names.', { category: 'schema' }));
        } else {
          for (var r = 0; r < schema.required.length; r++) {
            var reqKey = schema.required[r];
            if (typeof reqKey !== 'string') {
              issues.push(makeIssue('schema-invalid-required-item', 'error', 1, 1, pathStr + ': "required" entries must be strings.', { category: 'schema' }));
            } else if (!schema.properties || !Object.prototype.hasOwnProperty.call(schema.properties, reqKey)) {
              issues.push(makeIssue('schema-undefined-required', 'error', 1, 1, pathStr + ': required property "' + reqKey + '" is not defined in "properties".', { category: 'schema' }));
            }
          }
        }
      }
    }

    if (schema.type === 'array' && schema.items !== undefined) {
      validateSchemaNode(schema.items, pathStr + '.items', issues, depth + 1);
    }

    if (typeof schema.minimum === 'number' && typeof schema.maximum === 'number' && schema.minimum > schema.maximum) {
      issues.push(makeIssue('schema-bad-bounds', 'error', 1, 1, pathStr + ': "minimum" cannot exceed "maximum".', { category: 'schema' }));
    }
    if (typeof schema.minLength === 'number' && typeof schema.maxLength === 'number' && schema.minLength > schema.maxLength) {
      issues.push(makeIssue('schema-bad-length', 'error', 1, 1, pathStr + ': "minLength" cannot exceed "maxLength".', { category: 'schema' }));
    }
  }

  function lintToolObject(tool, idx, issues) {
    var prefix = 'tools[' + idx + ']';
    if (!tool || typeof tool !== 'object' || Array.isArray(tool)) {
      issues.push(makeIssue('mcp-tool-not-object', 'error', 1, 1, prefix + ' must be an object.', { category: 'schema' }));
      return;
    }

    if (typeof tool.name !== 'string' || !tool.name.trim()) {
      issues.push(makeIssue('mcp-missing-name', 'error', 1, 1, prefix + ': missing required "name" string.', { category: 'schema' }));
    } else if (!/^[a-zA-Z0-9_-]{1,64}$/.test(tool.name)) {
      issues.push(makeIssue('mcp-bad-name', 'error', 1, 1, prefix + ': tool name "' + tool.name + '" must match /^[a-zA-Z0-9_-]{1,64}$/.', { category: 'schema' }));
    }

    if (typeof tool.description !== 'string' || !tool.description.trim()) {
      issues.push(makeIssue('mcp-missing-desc', 'error', 1, 1, prefix + ': missing required "description" string.', { category: 'schema' }));
    } else if (tool.description.trim().length < 15) {
      issues.push(makeIssue('mcp-short-desc', 'warning', 1, 1, prefix + ': description is very short; clearly explain purpose and side effects.', { category: 'schema' }));
    } else if (tool.description.trim().length > 1024) {
      issues.push(makeIssue('mcp-long-desc', 'warning', 1, 1, prefix + ': description exceeds 1,024 characters.', { category: 'budget' }));
    }

    if (!tool.inputSchema || typeof tool.inputSchema !== 'object' || Array.isArray(tool.inputSchema)) {
      issues.push(makeIssue('mcp-missing-schema', 'error', 1, 1, prefix + ': missing required "inputSchema" object.', { category: 'schema' }));
    } else {
      if (tool.inputSchema.type !== 'object') {
        issues.push(makeIssue('mcp-schema-not-object', 'error', 1, 1, prefix + '.inputSchema: root "type" must be "object" for MCP/WebMCP tools.', { category: 'schema' }));
      }
      if (tool.inputSchema.additionalProperties === undefined) {
        issues.push(makeIssue('mcp-additional-props', 'info', 1, 1, prefix + '.inputSchema: consider setting "additionalProperties": false to reject unexpected arguments.', { category: 'schema' }));
      }
      validateSchemaNode(tool.inputSchema, prefix + '.inputSchema', issues, 0);
    }
  }

  function lintMcpJson(text) {
    var issues = [];
    var budget = TokenEstimate.analyzeBudget(text, { format: 'mcp-json' });
    var raw = (text || '').trim();

    if (!raw) {
      issues.push(makeIssue('mcp-empty', 'error', 1, 1, 'MCP / WebMCP JSON definition is empty.', { category: 'schema' }));
      return { format: 'mcp-json', issues: issues, frontmatter: null, tokenBudget: budget, parsedTools: [] };
    }

    if (!checkJsonDepth(raw, MAX_JSON_DEPTH)) {
      issues.push(makeIssue('mcp-max-depth', 'error', 1, 1, 'JSON nesting depth exceeds maximum allowed (' + MAX_JSON_DEPTH + ').', { category: 'security' }));
      return { format: 'mcp-json', issues: issues, frontmatter: null, tokenBudget: budget, parsedTools: [] };
    }

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      var line = 1;
      var col = 1;
      var posMatch = /position\s+(\d+)/i.exec(err.message);
      if (posMatch) {
        var pos = parseInt(posMatch[1], 10);
        var before = raw.slice(0, pos);
        var split = before.split('\n');
        line = split.length;
        col = split[split.length - 1].length + 1;
      }
      issues.push(makeIssue('mcp-json-syntax', 'error', line, col, 'Invalid JSON: ' + err.message, { category: 'schema' }));
      issues = issues.concat(scanSecurity(text));
      return { format: 'mcp-json', issues: issues, frontmatter: null, tokenBudget: budget, parsedTools: [] };
    }

    var tools = [];
    if (Array.isArray(parsed)) {
      tools = parsed;
    } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.tools)) {
      tools = parsed.tools;
    } else if (parsed && typeof parsed === 'object') {
      tools = [parsed];
    } else {
      issues.push(makeIssue('mcp-bad-root', 'error', 1, 1, 'Expected a tool object, an array of tools, or { "tools": [...] }.', { category: 'schema' }));
    }

    var seenNames = Object.create(null);
    for (var i = 0; i < tools.length; i++) {
      lintToolObject(tools[i], i, issues);
      if (tools[i] && typeof tools[i].name === 'string') {
        if (seenNames[tools[i].name]) {
          issues.push(makeIssue('mcp-duplicate-tool', 'error', 1, 1, 'Duplicate tool name "' + tools[i].name + '".', { category: 'schema' }));
        }
        seenNames[tools[i].name] = true;
      }
    }

    addBudgetIssues(budget, issues);
    issues = issues.concat(scanSecurity(text));

    return { format: 'mcp-json', issues: issues, frontmatter: null, tokenBudget: budget, parsedTools: tools };
  }

  function validateValueType(val, type) {
    if (type === 'null') return val === null;
    if (type === 'array') return Array.isArray(val);
    if (type === 'object') return val !== null && typeof val === 'object' && !Array.isArray(val);
    if (type === 'integer') return typeof val === 'number' && Number.isInteger(val);
    if (type === 'number') return typeof val === 'number' && Number.isFinite(val);
    return typeof val === type;
  }

  function validateAgainstSchema(schema, value, pathStr) {
    var p = pathStr || '$';
    var errors = [];
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      return errors;
    }

    if (schema.type !== undefined) {
      var allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
      var matches = allowed.some(function (t) { return validateValueType(value, t); });
      if (!matches) {
        errors.push(p + ': expected type ' + allowed.join('|') + ', got ' + (value === null ? 'null' : (Array.isArray(value) ? 'array' : typeof value)) + '.');
        return errors;
      }
    }

    if (Array.isArray(schema.enum)) {
      var inEnum = schema.enum.some(function (candidate) {
        return JSON.stringify(candidate) === JSON.stringify(value);
      });
      if (!inEnum) {
        errors.push(p + ': value must be one of ' + JSON.stringify(schema.enum) + '.');
      }
    }

    if (typeof value === 'string') {
      if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
        errors.push(p + ': string length ' + value.length + ' is below minLength ' + schema.minLength + '.');
      }
      if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
        errors.push(p + ': string length ' + value.length + ' exceeds maxLength ' + schema.maxLength + '.');
      }
      if (typeof schema.pattern === 'string') {
        var check = checkReDoS(schema.pattern);
        if (!check.ok) {
          errors.push(p + ': pattern rejected for safety (' + check.reason + ').');
        } else if (value.length > MAX_TEST_STRING_LEN) {
          errors.push(p + ': value length exceeds regex validation cap (' + MAX_TEST_STRING_LEN + ' chars).');
        } else {
          var re = new RegExp(schema.pattern);
          if (!re.test(value)) {
            errors.push(p + ': value does not match pattern /' + schema.pattern + '/.');
          }
        }
      }
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      if (typeof schema.minimum === 'number' && value < schema.minimum) {
        errors.push(p + ': value ' + value + ' is below minimum ' + schema.minimum + '.');
      }
      if (typeof schema.maximum === 'number' && value > schema.maximum) {
        errors.push(p + ': value ' + value + ' exceeds maximum ' + schema.maximum + '.');
      }
    }

    if (Array.isArray(value)) {
      if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
        errors.push(p + ': array has ' + value.length + ' items, minItems is ' + schema.minItems + '.');
      }
      if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
        errors.push(p + ': array has ' + value.length + ' items, maxItems is ' + schema.maxItems + '.');
      }
      if (schema.items) {
        for (var i = 0; i < value.length; i++) {
          errors = errors.concat(validateAgainstSchema(schema.items, value[i], p + '[' + i + ']'));
        }
      }
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      if (Array.isArray(schema.required)) {
        for (var r = 0; r < schema.required.length; r++) {
          var req = schema.required[r];
          if (!Object.prototype.hasOwnProperty.call(value, req) || value[req] === undefined) {
            errors.push(p + '.' + req + ': missing required property.');
          }
        }
      }
      var keys = Object.keys(value);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, key)) {
          errors = errors.concat(validateAgainstSchema(schema.properties[key], value[key], p + '.' + key));
        } else if (schema.additionalProperties === false) {
          errors.push(p + '.' + key + ': unexpected property (additionalProperties is false).');
        }
      }
    }

    return errors;
  }

  function summarizeIssues(issues) {
    var errors = 0;
    var warnings = 0;
    var info = 0;
    var fixable = 0;
    for (var i = 0; i < issues.length; i++) {
      if (issues[i].severity === 'error') errors++;
      else if (issues[i].severity === 'warning') warnings++;
      else info++;
      if (issues[i].fixable) fixable++;
    }
    var score = Math.max(0, 100 - errors * 20 - warnings * 8 - info * 2);
    return {
      errors: errors,
      warnings: warnings,
      info: info,
      fixable: fixable,
      total: issues.length,
      score: score
    };
  }

  function lint(text, format, options) {
    var fmt = format || detectFormat(text, options && options.filename);
    var res;
    if (fmt === 'skill') res = lintSkillMd(text, options);
    else if (fmt === 'agents') res = lintAgentsMd(text, options);
    else if (fmt === 'llms') res = lintLlmsTxt(text, options);
    else if (fmt === 'mcp-json') res = lintMcpJson(text, options);
    else res = lintAgentsMd(text, options);

    res.summary = summarizeIssues(res.issues);
    return res;
  }

  function toKebabCase(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  }

  function applyAutoFixes(text, format) {
    var out = typeof text === 'string' ? text : '';
    var applied = [];

    // 1. Preserve leading BOM only if absent; strip invisible/bidi Unicode
    var hasBom = out.charCodeAt(0) === 0xFEFF;
    var stripped = hasBom ? out.slice(1) : out;
    var withoutInv = stripped.replace(INVISIBLE_RE, '');
    if (withoutInv.length !== stripped.length) {
      applied.push('Removed invisible/bidi Unicode characters');
    }
    out = withoutInv;

    // 2. Normalize CRLF -> LF
    var lf = out.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (lf !== out) {
      applied.push('Normalized line endings to LF');
      out = lf;
    }

    // 3. Strip trailing whitespace
    var trimmedLines = out.split('\n').map(function (line) {
      return line.replace(/[ \t]+$/, '');
    }).join('\n');
    if (trimmedLines !== out) {
      applied.push('Stripped trailing whitespace');
      out = trimmedLines;
    }

    // 4. Normalize SKILL.md frontmatter name to kebab-case
    if (format === 'skill') {
      var fm = FrontmatterParse.parse(out);
      if (fm.hasFrontmatter && fm.errors.length === 0 && typeof fm.data.name === 'string') {
        var kebab = toKebabCase(fm.data.name);
        if (kebab && kebab !== fm.data.name.trim()) {
          fm.data.name = kebab;
          out = FrontmatterParse.serialize(fm.data, fm.body);
          applied.push('Normalized SKILL.md name to "' + kebab + '"');
        }
      }
    }

    // 5. Ensure single trailing newline
    if (out.length > 0 && !out.endsWith('\n')) {
      out += '\n';
      applied.push('Appended trailing newline');
    }

    return { text: out, applied: applied };
  }

  return {
    lint: lint,
    lintSkillMd: lintSkillMd,
    lintAgentsMd: lintAgentsMd,
    lintLlmsTxt: lintLlmsTxt,
    lintMcpJson: lintMcpJson,
    scanSecurity: scanSecurity,
    detectFormat: detectFormat,
    validateAgainstSchema: validateAgainstSchema,
    checkReDoS: checkReDoS,
    visualizeInvisible: visualizeInvisible,
    applyAutoFixes: applyAutoFixes,
    summarizeIssues: summarizeIssues
  };
}));
