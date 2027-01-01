---
name: carnsi-app-testing
description: >-
  Develop, style, and extend the Testing app (apps/testing/) in carn.si. Client-side testing and self-assessment suite covering **Mathematics**, **Artificial Intelligence**, **IT Concepts**, **Psychological Screeners**, and **Memory Tests** (30 tests, 6 per area).... Use this skill when editing its UI/CSS design tokens, JS modules, OpenAPI/WebMCP endpoints, tutorials, or unit tests.
---

# `Testing` (`apps/testing/`)

Testing (apps/testing/) is a client-side self-assessment suite covering 30 built-in tests across Mathematics (6), Artificial Intelligence (6), IT Concepts (6), Psychological Screeners (6), and Memory Tests (6). It randomizes question, item, and option orders on every attempt, includes collapsible Study Guides, grades completion and average scores with detailed per-option/worked explanations, and runs 100% locally in the browser.

## File Map

| Path | Responsibility |
| :--- | :--- |
| `apps/testing/index.html` | App entry shell, CSP/referrer headers, DOM landmarks, and script load order |
| `apps/testing/testing.css` | App stylesheet, layout grid/flex structure, and `--d-*` theme token bindings |
| `apps/testing/testing-app.js` | Primary application controller & DOM wiring |
| `apps/testing/testing-engine.js` | Pure-JS domain engine, parser, or logic module |
| `apps/testing/tests-data-knowledge.js` | Bundled static dataset, scenarios, or templates |
| `apps/testing/tests-data-mind.js` | Bundled static dataset, scenarios, or templates |
| `apps/testing/tests-data.js` | Bundled static dataset, scenarios, or templates |
| `apps/testing/llms.txt` | AI-readable capability overview for agents |
| `apps/testing/openapi.json` | App-scoped OpenAPI 3.1.0 spec (synced via `build-specs.js`) |
| `apps/testing/tutorial.json` | Professor Ri interactive tutorial (`appSummary` + `pieces[]`) |
| `apps/testing/test/testing.test.js` | Node test suite / test fixture (`node --test`) |

## Architectural Pieces (from `tutorial.json`)

- **Modular Multi-Domain Test Banks**: tests-data-knowledge.js (18 knowledge tests with 8-question banks, per-option explanations, and study guides), tests-data-mind.js (6 non-diagnostic psychological screeners with 988 support info + 6 randomized memory tests), and tests-data.js expose the unified 30-test catalog.
- **Randomization & Attempt-Preparation Engine**: testing-engine.js is a pure UMD engine implementing prepareKnowledgeAttempt, preparePsychologyAttempt, and prepareMemoryAttempt, sampling questions from larger banks, shuffling options fairly, and generating randomized memory pools (32-word verbal, 16-symbol pairs, 20-item serial recall).
- **Grading, Explanations & Study Guides**: testing-engine.js calculates overall completion percentage (completed / total), letter grades (A–F), mean scored percentages across Math/AI/IT/Memory tests, and descriptive severity bands for screeners, paired with optionExplanations, worked numeric derivations, and collapsible Study Guides.
- **Safe UI Controller, Persistence & Hub AI Actions**: testing-app.js, index.html, and testing.css render grade strips, area cards, runner views, Grade Report modals, and JSON import/export strictly with safe DOM APIs (textContent), persisting results under rc_testing_results_v1 and exposing listAreas, listTests, getTest, gradeTest, and getGradeSummary via CarnSiAI.

## Design System & Visual Architecture

- **Theme Sync (`theme-sync.js`)**: Mirrors parent desktop/mobile theme tokens (`--d-accent`, `--d-accent-ink`, `--d-bg`, `--d-border`, `--d-font-body`, `--d-font-head`, `--d-font-mono`, `--d-muted`, `--d-radius`, `--d-surface`, `--d-surface2`, `--d-text`) and computes `--d-accent-ink` for readable button contrast. Never hardcode non-token colors for primary surfaces or text unless intentionally semantic (e.g., error/success/canvas accents).
- **Layout & Rendering**: CSS Grid, Flexbox; rendering surface: Semantic HTML DOM.
- **Typography**: `inherit`, `var(--d-font-body)`, `var(--d-font-head)`, `var(--d-font-mono)`.
- **Responsive Breakpoints**: `(max-width: 1120px)`, `(max-width: 640px)`.
- **Key DOM Landmarks / IDs**: `#app-loader`, `#tst-completion-grade`, `#tst-avg-grade`, `#tst-avg-pct`, `#tst-progress-label`, `#tst-progress-pct`, `#tst-progress-track`, `#tst-progress-fill`, `#tst-btn-report`, `#tst-btn-backup`, `#tst-btn-reset`, `#tst-area-cards`, `#tst-difficulty`, `#tst-status`, `#tst-search`, `#tst-toolbar-meta`, `#tst-list-count`, `#tst-test-list`.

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
- `--test-mathematics: #7c3aed`

## Script Load Order & System Integrations

Load order in `apps/testing/index.html` (preserve `storage-bridge.js` and `theme-sync.js` before app scripts):

1. `../system/theme-sync.js?v=1`
2. `../system/no-zoom.js?v=1`
3. `../system/tooltips.js?v=1`
4. `../system/auth/storage-bridge.js`
5. `tests-data-knowledge.js`
6. `tests-data-mind.js`
7. `tests-data.js`
8. `testing-engine.js`
9. `testing-app.js`
10. `../../js/loader.js`
11. `../app-telemetry.js`
12. `../system/ai/api-keys.js?v=1`
13. `../system/ai/api-keys-ui.js?v=1`
14. `../system/ai/ai-bridge.js?v=1`
15. `../system/ai/app-adapters.js?v=1`
16. `../system/dialog.js?v=1`

### Platform Integrations

- `RCSecureStore` (`storage-bridge.js`)
- `theme-sync.js` (`--d-*` live theme mirroring)
- `ai-bridge.js` & `app-adapters.js` (Hub AI / WebMCP)
- `dialog.js` (Themed modal dialogs)
- `app-telemetry.js` (Local telemetry hooks)

- **Browser APIs**: Standard DOM / Browser APIs
- **Storage Keys / Persistence**: `rc_testing_results_v1`

### OpenAPI / WebMCP Endpoints

- `GET /api/v1/apps/testing/listAreas (testingListAreas)`
- `GET /api/v1/apps/testing/listTests (testingListTests)`
- `POST /api/v1/apps/testing/getTest (testingGetTest)`
- `POST /api/v1/apps/testing/gradeTest (testingGradeTest)`
- `GET /api/v1/apps/testing/getGradeSummary (testingGetGradeSummary)`

## Security & Editing Invariants

1. **Zero Backend**: Keep all execution 100% client-side; no telemetry or external network calls outside explicit user-configured connectors.
2. **CSP & Referrer**: Preserve `<meta http-equiv="Content-Security-Policy" ...>` (`default-src`) and `<meta name="referrer" content="no-referrer">` in `index.html`.
3. **Safe DOM Rendering**: Use `textContent` and `createElement` for user-supplied or parsed content; never inject untrusted strings via `innerHTML`.
4. **Module Architecture**: Keep pure domain logic (parsers, engines, crypto, math) decoupled from DOM wiring in `app.js` using UMD or ES module patterns so `node --test` can import and test them headless.
5. **Spec & Manifest Sync**: If you add/remove files, change OpenAPI operations, or update `tutorial.json`, run `py -3 .agent/scripts/dev_cycle.py sync-specs`.

## Verification

```powershell
node --test apps/testing/test/testing.test.js
py -3 .agent/scripts/dev_cycle.py audit-html
```
