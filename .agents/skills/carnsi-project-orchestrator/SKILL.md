---
name: carnsi-project-orchestrator
description: >-
  Master architecture router and subagent delegation guide for carn.si
  (rileycarney.github.io). Use this skill to understand repo-wide invariants,
  locate the right specialist skill for any directory or app, and spawn scoped
  subagents for parallel or specialized project work.
---

# `carn.si` Project Orchestrator

`rileycarney.github.io` (`carn.si`) is a 100% static, client-side web platform and application hub built with **semantic HTML, vanilla CSS, and vanilla JavaScript** (no frontend frameworks, no backend server).

## Repo-Wide Invariants

- **Zero backend / client-side only**: Every app runs directly in the browser (works on GitHub Pages and `file://` where supported).
- **Security Policy (enforced by `apps/test/security-policy.test.js` & `dc_guard.py`)**:
  - Every non-archived `.html` file must include `<meta http-equiv="Content-Security-Policy" ...>`.
  - Every non-archived `.html` file must include `<meta name="referrer" content="no-referrer">`.
  - Any external `https://` `<script>` must carry an SRI `integrity="sha256|sha384|sha512-..."` attribute.
  - `AppLoader.SANDBOX_ATTR` in `apps/app-loader.js` must **never** include `allow-popups`.
- **Archive Exclusion**: `apps/.Archive/` (e.g., `is-it-true`) is excluded from hub discovery, security scans, and OpenAPI slicing.
- **Hotspot Discipline**: Use targeted `StartLine`/`EndLine` reads on `apps/apps.js`, `apps/rc-travel/index.html`, `apps/apps.css`, and `apps/index.html`.
- **Generated Artifacts**: After adding/removing apps or changing APIs/cached assets, regenerate specs and manifest via `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Skill Routing Table

| Area / Paths | Specialist Skill |
| :--- | :--- |
| `agy-history/`, `*-COT.md`, `.index.jsonl`, `.hook-errors.log` | `agy-history-index` |
| `/`, `js/`, `css/`, `sw.js`, `start-up/`, `portfolio/`, `apps/index.html`, `apps/apps.{js,css}`, `apps/app-*.js`, `apps/ui-extras.js`, `apps/bg.{js,css}` | `carnsi-desktop-hub` |
| `apps/system/{auth,crypto,shell,browser,app-manager,marketplace,achievements}/`, `apps/system/*.js` | `carnsi-system-core` |
| `apps/system/ai/`, `apps/system/mascot/`, `openapi.json`, `llms*.txt`, `.well-known/ai-manifest.json` | `carnsi-ai-and-mascot` |
| `apps/{agent-context-studio,c2pa-verifier,har-analyzer,local-sql-bench,local-media-studio,passkey-lab,password-manager}/` | `carnsi-apps-security-data` |
| `apps/{rc-travel,to-do-list,calendar,amazon-returns,rc-typing,education,nugget,testing}/` | `carnsi-apps-productivity-travel` |
| `apps/{dashboard-design,website-design,general-design,icon-design,paint,music-player,pinball,solitaire}/` | `carnsi-apps-creative-games-design` |
| Releases, `CHANGELOG.md`, `site-manifest.json`, `scripts/`, full QA & HTML security audit | `carnsi-release-and-qa` |

## Subagent Delegation

When a task spans multiple subsystems or apps, define and invoke specialized subagents using the ready-to-use templates in [subagent-profiles.md](./references/subagent-profiles.md):

- `hub-specialist`
- `system-core-specialist`
- `ai-mascot-specialist`
- `security-data-apps-specialist`
- `productivity-travel-specialist`
- `creative-games-design-specialist`
- `release-qa-specialist`

## Validation

Run scoped tests after any change:

```powershell
py -3 .agent/scripts/dev_cycle.py test-app changed
py -3 .agent/scripts/dev_cycle.py audit-html
```
