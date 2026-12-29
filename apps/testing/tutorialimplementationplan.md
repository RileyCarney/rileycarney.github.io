# Tutorial Implementation Plan — Testing

## Application Summary

Testing (`apps/testing/`) is a client-side self-assessment suite covering 30 built-in tests across **Mathematics (6)**, **Artificial Intelligence (6)**, **IT Concepts (6)**, **Psychological Screeners (6)**, and **Memory Tests (6)**. It randomizes question, item, and option orders on every attempt, includes collapsible Study Guides, grades completion and average scores with detailed per-option/worked explanations, and runs 100% locally in the browser.

## Mascot Presentation: Professor Ri

Whenever Testing is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Modular Multi-Domain Test Banks

#### Summary

`tests-data-knowledge.js` (18 knowledge tests with 8-question banks, per-option explanations, and study guides), `tests-data-mind.js` (6 non-diagnostic psychological screeners with `988` support info + 6 randomized memory tests), and `tests-data.js` expose the unified 30-test catalog.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and writes `Data != Engine` on the blackboard: keeping all 30 question banks, worked derivations, and study guides in structured data modules lets you expand content or audit explanations without ever touching scoring or UI logic!

```text
[tests-data-knowledge.js (18)] --+
                                  +--> [tests-data.js (30 tests)]
[tests-data-mind.js (12)]      --+
```

#### Software Company Infrastructure & Architecture Examples

- **Khan Academy / Coursera**: Store versioned question banks, hints, and per-distractor rationales as declarative content schemas separate from grading code.
- **AWS / Google Cloud Certification Platforms**: Maintain large categorized item pools from which randomized subsets are sampled per exam attempt.
- **Anki**: Decouples card deck content packages from review scheduling and UI rendering modules.

#### Interactive Target

- **Selector**: `#tst-area-cards, #tst-test-list`
- **Anchor**: `28%, 38%`
- **Tour Spot**: `Domain Test Banks`

### Piece 2: Randomization & Attempt-Preparation Engine

#### Summary

`testing-engine.js` is a pure UMD engine implementing `prepareKnowledgeAttempt`, `preparePsychologyAttempt`, and `prepareMemoryAttempt`, sampling questions from larger banks, shuffling options fairly, and generating randomized memory pools (32-word verbal, 16-symbol pairs, 20-item serial recall).

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on the shuffle arrow: memorizing "the answer to Q1 is always C" isn't learning! Generating a fresh randomized attempt object per run ensures learners master the concept rather than the option position.

```text
[8-Question Bank] -> [Sample 6] -> [Shuffle Options + Track Key Map] -> Attempt
[Memory Pools]    -> [Seed / Sample] -> Unique Digits / Matrix / Words / Pairs
```

#### Software Company Infrastructure & Architecture Examples

- **Duolingo**: Dynamically shuffles prompt distractors and samples targeted exercises per attempt to prevent position memorization.
- **Pearson VUE / ETS**: Use item-bank sampling and option permutation engines to produce fair, non-repeating exam forms.
- **Hugging Face (LLM Evals)**: Randomizes multiple-choice option order during benchmarks to measure true reasoning rather than positional bias.

#### Interactive Target

- **Selector**: `#tst-search, #tst-difficulty, #tst-status`
- **Anchor**: `52%, 22%`
- **Tour Spot**: `Filter & Randomization Bar`

### Piece 3: Grading, Explanations & Study Guides

#### Summary

`testing-engine.js` calculates overall completion percentage (`completed / total`), letter grades (`A`–`F`), mean scored percentages across Math/AI/IT/Memory tests, and descriptive severity bands for screeners, paired with `optionExplanations`, worked numeric derivations, and collapsible Study Guides.

#### Professor Ri's Blackboard Lesson

Professor Ri draws a bright yellow checkmark on the blackboard: telling someone only "Wrong" wastes a learning moment. Returning why every single distractor is right or wrong — plus worked numeric steps — turns every quiz into a tutor!

```text
[Submitted Answers] -> [Grade vs Shuffled Key] -> Score % + Letter Grade
                                                      |
                     [Per-Option & Worked Rationales] <+
```

#### Software Company Infrastructure & Architecture Examples

- **Brilliant / Khan Academy**: Return step-by-step worked derivations and targeted misconception feedback immediately upon grading each problem.
- **Codecademy**: Evaluates submissions with specific diagnostic explanations pointing directly to the missed concept.
- **Canvas LMS**: Separates objective numeric grading from non-scored survey/screener rubrics inside unified gradebooks.

#### Interactive Target

- **Selector**: `#tst-detail, #tst-btn-report`
- **Anchor**: `70%, 54%`
- **Tour Spot**: `Grading & Study Guide`

### Piece 4: Safe UI Controller, Persistence & Hub AI Actions

#### Summary

`testing-app.js`, `index.html`, and `testing.css` render grade strips, area cards, runner views, Grade Report modals, and JSON import/export strictly with safe DOM APIs (`textContent`), persisting results under `rc_testing_results_v1` and exposing `listAreas`, `listTests`, `getTest`, `gradeTest`, and `getGradeSummary` via `CarnSiAI`.

#### Professor Ri's Blackboard Lesson

Professor Ri circles the JSON export and API box: portable local progress snapshots let learners back up scores across browsers, while read-only AI actions let study assistants inspect weak areas and recommend which test to review next!

```text
[UI Runner] <-> [testing-engine.js] <-> [localStorage: rc_testing_results_v1]
[CarnSiAI]  --> listAreas / listTests / getTest / gradeTest / getGradeSummary
```

#### Software Company Infrastructure & Architecture Examples

- **Anki / Quizlet**: Support portable JSON/deck export so learner progress and histories remain under user control.
- **Google Classroom**: Exposes structured read APIs for assignments, scores, and summary distributions consumed by analytics widgets.
- **Stripe / GitHub**: Enforce safe DOM rendering (`textContent`) and strict CSP rules across user-facing report modals and imported JSON payloads.

#### Interactive Target

- **Selector**: `#tst-btn-backup, #tst-progress-track`
- **Anchor**: `84%, 12%`
- **Tour Spot**: `Backup & Progress Track`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/testing/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `testing`.
- [x] Add optional highlights on the grade strip, Study Guide toggle, and per-option explanation cards.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
