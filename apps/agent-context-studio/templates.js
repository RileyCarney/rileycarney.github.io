/* ============================================================
   templates.js — Starter templates & WebMCP toolpack presets
   UMD: window.AgentStudioTemplates / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AgentStudioTemplates = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TEMPLATES = {
    skill: {
      filename: 'SKILL.md',
      label: 'SKILL.md',
      content: [
        '---',
        'name: code-review-checklist',
        'description: Review pull requests for correctness, security, accessibility, and test coverage. Use when asked to review code changes or audit a diff before merging.',
        'version: 1.0.0',
        'allowed-tools:',
        '  - read_file',
        '  - search_files',
        '  - run_tests',
        '---',
        '',
        '# Code Review Checklist',
        '',
        '## Scope',
        '',
        'Focus on behavior changes introduced by the diff. Prioritize real bugs, security flaws, and missing edge-case tests over minor style preferences.',
        '',
        '## Checklist',
        '',
        '1. **Correctness**: Verify boundary conditions, null/empty inputs, and async error handling.',
        '2. **Security**: Confirm user input is escaped via safe DOM APIs (`textContent`), URLs are validated, and no secrets are hardcoded.',
        '3. **Performance**: Avoid unbounded loops, unnecessary re-renders, or missing directory-ignore guards.',
        '4. **Tests**: Check that new logic has deterministic unit tests covering both happy and failure paths.',
        '',
        '## Output Format',
        '',
        '- Group findings by severity (`High`, `Medium`, `Low`).',
        '- Cite exact file paths and line ranges.',
        '- Include a concise remediation suggestion for each finding.',
        ''
      ].join('\n')
    },

    agents: {
      filename: 'AGENTS.md',
      label: 'AGENTS.md',
      content: [
        '# AGENTS.md',
        '',
        'Guidelines for coding agents working inside this repository.',
        '',
        '## Project Overview',
        '',
        'A static, zero-build client-side web application suite. Modules use UMD wrappers so they run identically in browsers (`window.*`) and Node.js tests (`module.exports`).',
        '',
        '## Commands',
        '',
        '- Run unit tests: `node --test apps/agent-context-studio/test/`',
        '- Run security policy check: `node --test apps/test/security-policy.test.js`',
        '- Check git status before committing: `git status && git diff --stat`',
        '',
        '## Conventions',
        '',
        '- Keep all code 100% client-side with zero external runtime script dependencies.',
        '- Use strict Content Security Policy `<meta>` tags on every HTML page.',
        '- Render untrusted strings exclusively with `document.createElement` and `textContent`.',
        '- Keep functions small, deterministic, and easy to unit-test in Node.',
        '',
        '## Constraints',
        '',
        '- Do not modify files outside the assigned app directory.',
        '- Do not persist private user drafts directly in raw `localStorage`; route through `RCSecureStore`.',
        '- Never commit API keys, credentials, or `.env` files.',
        ''
      ].join('\n')
    },

    llms: {
      filename: 'llms.txt',
      label: 'llms.txt',
      content: [
        '# Agent Context Studio',
        '',
        '> 100% client-side workbench for authoring, linting, testing, and auditing AGENTS.md, SKILL.md, llms.txt, MCP tool JSON Schemas, and WebMCP declarations.',
        '',
        '## Core Documentation',
        '',
        '- [App Entry](index.html): Interactive split-pane editor, WebMCP playground, and read-only repo auditor.',
        '- [Stylesheet](style.css): Swiss International Grid / Risograph styling.',
        '',
        '## Modules',
        '',
        '- [Frontmatter Parser](frontmatter-parse.js): Safe strict YAML frontmatter parser and serializer.',
        '- [Schema & Security Linter](schema-lint.js): Deterministic rules for AGENTS.md, SKILL.md, llms.txt, MCP schemas, and prompt-injection hazards.',
        '- [Token Estimator](token-estimate.js): Fast local token-budget breakdown.',
        '- [WebMCP Simulator](webmcp-sim.js): Live registration bridge and mock agent invocation harness.',
        '- [Built-in AI Adapter](builtin-ai-adapter.js): Progressive enhancement wrapper for Chrome LanguageModel and Summarizer APIs.',
        '- [Repo Scanner](repo-scanner.js): Read-only local directory auditor generating draft llms.txt and AGENTS.md.',
        '- [Exporters](exporters.js): Single-file download, snippet generators, and pure-JS STORE ZIP bundler.',
        ''
      ].join('\n')
    },

    'mcp-json': {
      filename: 'webmcp-tools.json',
      label: 'WebMCP / MCP JSON',
      content: JSON.stringify({
        tools: [
          {
            name: 'search_docs',
            description: 'Search local documentation pages by keyword and return top matching titles, URLs, and short excerpts.',
            inputSchema: {
              type: 'object',
              properties: {
                query: {
                  type: 'string',
                  minLength: 2,
                  maxLength: 120,
                  description: 'Search keywords to match against document titles and body text.'
                },
                limit: {
                  type: 'integer',
                  minimum: 1,
                  maximum: 20,
                  description: 'Maximum number of results to return (default 5).'
                }
              },
              required: ['query'],
              additionalProperties: false
            }
          },
          {
            name: 'create_note',
            description: 'Create a structured draft note in the current session workspace with a title, body, and optional tags.',
            inputSchema: {
              type: 'object',
              properties: {
                title: {
                  type: 'string',
                  minLength: 1,
                  maxLength: 80,
                  description: 'Short title for the note.'
                },
                body: {
                  type: 'string',
                  minLength: 1,
                  maxLength: 2000,
                  description: 'Plain-text or Markdown note contents.'
                },
                tags: {
                  type: 'array',
                  items: { type: 'string' },
                  maxItems: 8,
                  description: 'Optional lowercase category tags.'
                }
              },
              required: ['title', 'body'],
              additionalProperties: false
            }
          }
        ]
      }, null, 2) + '\n'
    }
  };

  var DEFAULT_WEBMCP_TOOLS = [
    {
      name: 'search_docs',
      description: 'Search local documentation pages by keyword and return top matching titles, URLs, and short excerpts.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            minLength: 2,
            maxLength: 120,
            description: 'Search keywords to match against document titles and body text.'
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 20,
            description: 'Maximum number of results to return.'
          }
        },
        required: ['query'],
        additionalProperties: false
      },
      preset: 'search-docs',
      sampleArgs: { query: 'webmcp', limit: 3 }
    },
    {
      name: 'check_budget',
      description: 'Return simulated token-budget status and remaining headroom for a target context window.',
      inputSchema: {
        type: 'object',
        properties: {
          tokens: {
            type: 'integer',
            minimum: 0,
            maximum: 200000,
            description: 'Estimated token count to evaluate.'
          },
          limit: {
            type: 'integer',
            minimum: 500,
            maximum: 200000,
            description: 'Target context budget cap.'
          }
        },
        required: ['tokens'],
        additionalProperties: false
      },
      preset: 'status-check',
      sampleArgs: { tokens: 1450, limit: 6000 }
    }
  ];

  var PRESET_LABELS = [
    { id: 'echo', label: 'Echo validated input' },
    { id: 'search-docs', label: 'Mock doc search results' },
    { id: 'todo-list', label: 'Mock created task item' },
    { id: 'status-check', label: 'Budget status check' },
    { id: 'calculator', label: 'Add/sum numeric fields' }
  ];

  function getTemplate(format) {
    return TEMPLATES[format] || TEMPLATES.skill;
  }

  function listTemplates() {
    return Object.keys(TEMPLATES).map(function (key) {
      return {
        format: key,
        filename: TEMPLATES[key].filename,
        label: TEMPLATES[key].label,
        content: TEMPLATES[key].content
      };
    });
  }

  return {
    TEMPLATES: TEMPLATES,
    DEFAULT_WEBMCP_TOOLS: DEFAULT_WEBMCP_TOOLS,
    PRESET_LABELS: PRESET_LABELS,
    getTemplate: getTemplate,
    listTemplates: listTemplates
  };
}));
