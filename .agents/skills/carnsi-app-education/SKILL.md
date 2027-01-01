---
name: carnsi-app-education
description: >-
  Develop, style, and extend the Education app (apps/education/) in carn.si. Dual-audience interactive task playbooks teaching both **humans** and **AI agents** how to complete practical technical tasks across **IT**, **Programming**, **Mathematics**, **Design**, and... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Education` (`apps/education/`)

Education (apps/education/) delivers 20 built-in dual-audience task playbooks (4 each across IT, Programming, Mathematics, Design, and Social Media) that teach both humans and AI agents how to perform practical technical workflows. It supports Human, AI, and Side-by-Side modes, interactive practice verification, custom task authoring, JSON import/export, and SKILL.md / WebMCP prompt exports locally with zero uploads.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/education/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/education/education.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/education/curriculum-data.js` | Bundled static dataset, scenarios, or templates |
| `apps/education/education-app.js` | Primary application controller & DOM wiring |
| `apps/education/education-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/education/llms.txt` | AI-readable capability overview for agents |
| `apps/education/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/education/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/education/test/education.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Dual-Audience Curriculum Schema**: curriculum-data.js defines 20 structured playbooks spanning IT, Programming, Mathematics, Design, and Social Media, pairing human-readable mental models and worked steps with explicit AI agent execution protocols and verification criteria.
- **Pure Engine, Filtering & Practice Verification**: education-engine.js is a zero-DOM UMD module handling subject/difficulty filtering, deterministic practice verification, custom draft validation, and local persistence (rc_education_progress_v1, rc_education_custom_v1), tested via test/education.test.js.
- **Human / AI / Side-by-Side Workspace Controller**: education-app.js, index.html, and education.css render subject cards, progress indicators, mode switching (Human, AI, Side-by-Side), and custom task authoring modals strictly with safe DOM calls (textContent) and --d-* design tokens.
- **Multi-Format Exporter & AI Adapter Integration**: education-engine.js exports any lesson or custom playbook as SKILL.md, JSON, System Prompt, or WebMCP snippet, while CarnSiAI exposes listSubjects, listLessons, getLesson, exportSkillMd, verifyPractice, and getProgress.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox, Sticky headers/bars; rendering surface: Semantic HTML DOM.
- **Typography**: `inherit`, `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 1120px)`, `(max-width: 820px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#edu-progress-label`, `#edu-progress-pct`, `#edu-progress-track`, `#edu-progress-fill`, `#edu-btn-author`, `#edu-btn-backup`, `#edu-btn-reset`, `#edu-subject-cards`, `#edu-subcategory`, `#edu-difficulty`, `#edu-search`, `#edu-mode-human`, `#edu-mode-ai`, `#edu-mode-split`, `#edu-list-count`, `#edu-lesson-list`, `#edu-list-empty`.

### Key CSS Custom Properties

- `--d-bg: #f6f7f9`
- `--d-surface: #ffffff`
- `--d-surface2: #eef1f5`
- `--d-text: #111827`
- `--d-muted: #525d6b`
- `--d-accent: #1d4ed8`
- `--d-accent2: #0f766e`
- `--d-accent-ink: #ffffff`
- `--d-border: #cfd6df`
- `--d-font-head: system-ui, -apple-system, "Segoe UI", sans-serif`
- `--d-font-body: system-ui, -apple-system, "Segoe UI", sans-serif`
- `--d-font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`
- `--d-radius: 6px`
- `--edu-it: #0f766e`

## Script Load Order & System Integrations

Load order in `apps/education/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `curriculum-data.js`
6. `education-engine.js`
7. `education-app.js`
8. `../../js/loader.js`
9. `../app-telemetry.js`
10. `../system/ai/api-keys.js?v=1`
11. `../system/ai/api-keys-ui.js?v=1`
12. `../system/ai/ai-bridge.js?v=1`
13. `../system/ai/app-adapters.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: `rc_education_custom_v1`, `rc_education_progress_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/education/listSubjects (educationListSubjects)`
- `GET /api/v1/apps/education/listLessons (educationListLessons)`
- `POST /api/v1/apps/education/getLesson (educationGetLesson)`
- `POST /api/v1/apps/education/exportSkillMd (educationExportSkillMd)`
- `POST /api/v1/apps/education/verifyPractice (educationVerifyPractice)`
- `GET /api/v1/apps/education/getProgress (educationGetProgress)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/education/test/education.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
