# Tutorial Implementation Plan — Education

## Application Summary

Education (`apps/education/`) delivers 20 built-in dual-audience task playbooks (4 each across **IT**, **Programming**, **Mathematics**, **Design**, and **Social Media**) that teach both **humans** and **AI agents** how to perform practical technical workflows. It supports Human, AI, and Side-by-Side modes, interactive practice verification, custom task authoring, JSON import/export, and `SKILL.md` / WebMCP prompt exports locally with zero uploads.

## Mascot Presentation: Professor Ri

Whenever Education is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Dual-Audience Curriculum Schema

#### Summary

`curriculum-data.js` defines 20 structured playbooks spanning IT, Programming, Mathematics, Design, and Social Media, pairing human-readable mental models and worked steps with explicit AI agent execution protocols and verification criteria.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws two parallel columns in chalk: humans learn best from intuition, analogies, and worked examples, while AI agents execute best from explicit inputs, tool constraints, and acceptance checks. One curriculum schema serves both audiences!

```text
[Playbook Record]
   |-- Human Track: intuition, steps, pitfalls
   +-- AI Track:    constraints, tool calls, verification rubric
```

#### Software Company Infrastructure & Architecture Examples

- **Stripe**: Writes dual-purpose API documentation structured simultaneously for human developers reading guides and LLM agents ingesting OpenAPI/llms.txt specs.
- **Twilio**: Pairs interactive tutorial walkthroughs with strict machine-readable request/response contracts to minimize onboarding errors for both engineers and bots.
- **HashiCorp**: Documents Terraform workflows with paired human runbooks and deterministic provider schemas so automated pipelines execute identical logic.

#### Interactive Target

- **Selector**: `#edu-subject-cards, #edu-lesson-list`
- **Anchor**: `34%, 30%`
- **Tour Spot**: `Curriculum Subjects & Lessons`

### Piece 2: Pure Engine, Filtering & Practice Verification

#### Summary

`education-engine.js` is a zero-DOM UMD module handling subject/difficulty filtering, deterministic practice verification, custom draft validation, and local persistence (`rc_education_progress_v1`, `rc_education_custom_v1`), tested via `test/education.test.js`.

#### Professor Ri's Blackboard Lesson

Professor Ri underlines "Pure UMD Engine" on the chalkboard: keeping grading, filtering, and validation logic completely separate from the DOM means the exact same rules run identically inside the browser UI, Node.js tests, and AI tool calls.

```text
[UI / Tests / AI API] -> [education-engine.js] -> [Filter / Verify / Persist]
                          (pure UMD, zero DOM)
```

#### Software Company Infrastructure & Architecture Examples

- **Khan Academy**: Separates exercise grading and mastery calculation engines from frontend rendering so web, mobile, and offline test harnesses share one source of truth.
- **Duolingo**: Runs deterministic spaced-repetition and answer-evaluation modules behind clean interfaces independent of client animation layers.
- **LeetCode**: Isolates problem metadata, validation rules, and execution scoring engines from web UI components for reproducible evaluation.

#### Interactive Target

- **Selector**: `#edu-subcategory, #edu-difficulty, #edu-search`
- **Anchor**: `52%, 18%`
- **Tour Spot**: `Filter & Search Controls`

### Piece 3: Human / AI / Side-by-Side Workspace Controller

#### Summary

`education-app.js`, `index.html`, and `education.css` render subject cards, progress indicators, mode switching (Human, AI, Side-by-Side), and custom task authoring modals strictly with safe DOM calls (`textContent`) and `--d-*` design tokens.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk pointer between the two panes: Side-by-Side mode lets learners immediately contrast how a human diagnoses a problem against how an AI agent structures deterministic steps to solve the same task.

```text
[Subject Cards & Filters] -> [Mode Switch: Human | AI | Side-by-Side]
                                        |
              [Progress & Mastery Strip] <+
```

#### Software Company Infrastructure & Architecture Examples

- **GitHub Docs**: Uses tabbed multi-persona views (CLI, UI, API, Actions) so readers switch between manual and automated instructions without losing context.
- **MDN Web Docs**: Combines explanatory prose with interactive side-by-side live code and output sandboxes for immediate comprehension.
- **Codecademy**: Aligns instructional narrative, editor inputs, and automated verification feedback in a unified split-pane learning layout.

#### Interactive Target

- **Selector**: `#edu-mode-human, #edu-mode-ai, #edu-mode-split, #edu-detail`
- **Anchor**: `72%, 52%`
- **Tour Spot**: `Human / AI / Split Modes`

### Piece 4: Multi-Format Exporter & AI Adapter Integration

#### Summary

`education-engine.js` exports any lesson or custom playbook as `SKILL.md`, JSON, System Prompt, or WebMCP snippet, while `CarnSiAI` exposes `listSubjects`, `listLessons`, `getLesson`, `exportSkillMd`, `verifyPractice`, and `getProgress`.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the export arrows: authoring a playbook once unlocks multiple deployment targets — human study sheets, downloadable `SKILL.md` agent files, reusable system prompts, and live WebMCP tool queries.

```text
[Playbook] -> [SKILL.md] / [System Prompt] / [JSON] / [WebMCP Snippet]
           -> [CarnSiAI Read Actions]
```

#### Software Company Infrastructure & Architecture Examples

- **OpenAI**: Publishes reusable prompt packs and structured evaluation specs in portable formats shared across web playgrounds and API SDKs.
- **LangChain / Hugging Face**: Distribute agent workflows, datasets, and prompt templates as portable JSON/Markdown bundles usable across local and cloud runtimes.
- **Vercel**: Compiles documentation sources into both human web pages and agent-consumable Markdown/llms.txt endpoints automatically.

#### Interactive Target

- **Selector**: `#edu-btn-author, #edu-btn-backup, #edu-progress-track`
- **Anchor**: `84%, 12%`
- **Tour Spot**: `Authoring, Backup & Progress`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/education/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `education`.
- [x] Add optional highlights for Side-by-Side toggle, practice verifier, and `SKILL.md` export.
- [x] Verify all 4 pieces load cleanly inside Professor Ri's blackboard modal.
