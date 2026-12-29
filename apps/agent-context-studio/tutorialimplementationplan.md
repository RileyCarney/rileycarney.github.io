# Tutorial Implementation Plan — Agent Context Studio

## Application Summary

Agent Context Studio (`apps/agent-context-studio/`) is a 100% client-side authoring, linting, prompt-injection scanning, WebMCP testing, and read-only repository-auditing workbench for `AGENTS.md`, `SKILL.md`, `llms.txt`, MCP JSON Schemas, and WebMCP declarations. Every module uses UMD exports with zero uploads, keeping drafts either in memory or inside `window.RCSecureStore`.

## Mascot Presentation: Professor Ri

Whenever Agent Context Studio is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Split-Pane Editor & YAML Frontmatter Parser

#### Summary

`index.html`, `app.js`, and `frontmatter-parse.js` provide a split-pane editor with undo history, strict safe YAML frontmatter parsing/serialization, and safe DOM-only Markdown preview (`textContent`, never raw HTML).

#### Professor Ri's Blackboard Lesson

Professor Ri puts on his glasses, adjusts his teacher cap, and chalks out the editing pipeline: raw Markdown enters the parser, frontmatter metadata is separated cleanly from body prose, and the preview renders strictly through safe DOM nodes so untrusted text can never execute scripts.

```text
[Editor Textarea] -> [frontmatter-parse.js] -> { meta, body }
                                                    |
                             [Safe DOM Renderer] <--+ (textContent only)
```

#### Software Company Infrastructure & Architecture Examples

- **GitHub**: Parses YAML frontmatter in Markdown docs, Actions workflows, and repository metadata using strict schema-bounded parsers to prevent script injection and deserialization attacks across millions of repos.
- **Stripe**: Renders developer documentation from structured MDX/frontmatter pipelines where metadata drives navigation, API versioning, and safe sanitized rendering at edge CDNs.
- **Notion**: Separates document block metadata from rendered text trees so undo/redo stacks and cross-view previews stay deterministic and XSS-safe.

#### Interactive Target

- **Selector**: `#source-editor, #panel-editor`
- **Anchor**: `25%, 52%`
- **Tour Spot**: `Split-Pane Editor & Frontmatter`

### Piece 2: Deterministic Schema Linter & Token-Budget Estimator

#### Summary

`schema-lint.js` and `token-estimate.js` validate `SKILL.md`, `AGENTS.md`, `llms.txt`, and MCP/WebMCP JSON Schemas using ReDoS-guarded validators, offer one-click auto-fixes, and estimate token budgets by section.

#### Professor Ri's Blackboard Lesson

Standing by the blackboard with a chalk pointer, Professor Ri explains that context windows are finite budgets. Before any agent sees a document, deterministic static checks catch missing fields, runaway regexes, and bloated sections right on the client.

```text
[Draft + Schema] -> [schema-lint.js]    -> diagnostics + auto-fix
                 -> [token-estimate.js] -> section token bars
```

#### Software Company Infrastructure & Architecture Examples

- **Anthropic**: Designs compact tool schemas and prompt-caching strategies so repeated system instructions and skill definitions fit cleanly within token budgets and reduce latency.
- **Cloudflare**: Uses linear-time/bounded validation rules at its edge WAF and Workers configuration validators to guarantee malformed inputs cannot cause CPU stalls (ReDoS).
- **Shopify**: Runs automated GraphQL and JSON Schema linters in CI to enforce API contract hygiene and prevent breaking changes before deployment.

#### Interactive Target

- **Selector**: `#subtab-lint, #budget-progressbar`
- **Anchor**: `74%, 44%`
- **Tour Spot**: `Schema Linter & Token Budget`

### Piece 3: Prompt-Injection & Hygiene Scanner

#### Summary

The security pass inside `schema-lint.js` scans drafts for invisible zero-width or bidirectional Unicode characters, hidden HTML comment overrides, secret exfiltration language, unsafe URL schemes, and dangerous shell commands.

#### Professor Ri's Blackboard Lesson

Professor Ri taps the chalk warning box on the blackboard: LLM context files are executable instructions to agents. Invisible Unicode or buried HTML comments can hijack tool calls just like SQL injection hijacks queries, so static hygiene scans run before sharing.

```text
[Raw Context] -> [Unicode/Bidi Check] -> [Comment Override Scan]
              -> [Secret/Shell Rules] -> Risk Findings & Line Hits
```

#### Software Company Infrastructure & Architecture Examples

- **Microsoft**: Applies prompt-shielding and content-safety scanners across Copilot and Azure AI Foundry to separate trusted system prompts from untrusted repository or web text.
- **GitLab**: Runs static secret-detection and supply-chain scanners on merge requests before code or config enters production runners.
- **Google**: Defends Gemini agentic workflows with multi-layered prompt-injection filtering, provenance boundaries, and strict tool permission checks.

#### Interactive Target

- **Selector**: `#alert-banner, #subtab-lint, #source-editor`
- **Anchor**: `68%, 26%`
- **Tour Spot**: `Prompt-Injection Scanner`

### Piece 4: WebMCP Tool Playground & Mock Agent Simulator

#### Summary

`webmcp-sim.js` and `templates.js` detect browser WebMCP capabilities, bridge live `document.modelContext.registerTool` calls, execute schema-validated mock agent invocations, and export imperative JS or declarative HTML snippets.

#### Professor Ri's Blackboard Lesson

With chalk arrows radiating from the blackboard, Professor Ri shows how structured tool declarations turn passive web pages into typed APIs that agents can invoke safely through parameter validation and explicit response envelopes.

```text
[Tool Schema] -> [webmcp-sim.js] -> [Validate Args] -> [Mock / Live Call]
                                                            |
                       [JS / HTML Export Snippet] <---------+
```

#### Software Company Infrastructure & Architecture Examples

- **OpenAI**: Uses JSON Schema-backed function calling and MCP tool contracts to validate model-generated arguments deterministically before invoking external services.
- **Figma**: Exposes structured plugin and inspection APIs with typed contracts so automated tools and design agents can read and manipulate canvas nodes safely.
- **Datadog**: Standardizes operational runbook and query tools behind schema-validated interfaces so automation agents execute read-only diagnostics reliably.

#### Interactive Target

- **Selector**: `#tab-webmcp, #panel-webmcp`
- **Anchor**: `48%, 14%`
- **Tour Spot**: `WebMCP Tool Playground`

### Piece 5: Read-Only Repo Auditor, Built-in AI & ZIP Exporter

#### Summary

`repo-scanner.js`, `builtin-ai-adapter.js`, and `exporters.js` inspect local folders read-only (`showDirectoryPicker` with `webkitdirectory`/drag-drop fallback), optionally invoke Chrome Built-in AI with deterministic fallbacks, and build pure-JS STORE ZIP bundles.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the final box on the chalkboard: read-only directory handles keep user source code private in memory, progressive AI adapters gracefully fall back to deterministic rules when unavailable, and pure-JS ZIP framing exports ready-to-commit context bundles offline.

```text
[Local Folder (RO)] -> [repo-scanner.js] -> Draft llms.txt / AGENTS.md
                                                |
[builtin-ai-adapter.js] (optional) -------------+-> [exporters.js ZIP]
```

#### Software Company Infrastructure & Architecture Examples

- **Vercel**: Scans repository file trees and package manifests statically to infer framework conventions and generate deployment configurations without mutating user repos.
- **Cursor**: Indexes local repository structure and rule files client-side with incremental context ranking to tailor agent instructions per codebase.
- **Atlassian**: Bundles multi-artifact configuration exports in-browser with deterministic manifests so teams can audit changes before committing them to source control.

#### Interactive Target

- **Selector**: `#tab-repo, #btn-export-zip`
- **Anchor**: `82%, 14%`
- **Tour Spot**: `Repo Auditor & ZIP Export`

## Interactive Tutorial Implementation Checklist

- [x] Register `tutorialimplementationplan.md` at `apps/agent-context-studio/tutorialimplementationplan.md`.
- [x] Bind Professor Ri windowpane perch & click-to-open tutorial modal in `apps/system/mascot/ri-director.js` and `ri-tutorial.js`.
- [x] Add optional interactive DOM highlight selectors for editor, linter, WebMCP playground, and repo auditor tabs.
- [x] Verify offline and HTTP rendering of all 5 pieces inside the blackboard modal.
