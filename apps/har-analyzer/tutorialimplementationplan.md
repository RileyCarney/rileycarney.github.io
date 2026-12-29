# Tutorial Implementation Plan — .har Analyzer & Sanitizer

## Application Summary

.har Analyzer & Sanitizer (`apps/har-analyzer/`) is a 100% client-side HTTP Archive (`.har`) inspection, diagnostics, and secret-redaction workbench for captures exported by Chrome, Edge, Firefox, or Safari. Everything executes locally in the browser (using a Web Worker for heavy files) with zero uploads and zero persistent storage.

## Mascot Presentation: Professor Ri

Whenever .har Analyzer & Sanitizer is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Worker-Backed `.har` Parser

#### Summary

`har-parse.js` and `worker.js` parse JSON HTTP Archive payloads off the main thread, extracting request/response metadata, headers, timings, MIME types, and status codes safely while keeping the UI responsive on large captures.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a main-thread vs worker split on the blackboard: a single page reload can produce tens of megabytes of `.har` JSON. Parsing inside a dedicated Web Worker keeps scrolling and clicks smooth even on huge traces.

```text
[.har File] -> [worker.js] -> [har-parse.js] -> Normalized Entries[]
                                                      |
                     [Main Thread UI Summary] <-------+
```

#### Software Company Infrastructure & Architecture Examples

- **Chrome DevTools**: Uses structured streaming/worker-friendly network log models to keep waterfall inspection responsive during large recordings.
- **Datadog**: Ingests HTTP trace records asynchronously, normalizing timing phases (DNS, TLS, TTFB, download) into uniform span objects before aggregation.
- **Cloudflare**: Parses edge request logs in isolated pipelines to summarize host traffic, latency percentiles, and error distributions cleanly.

#### Interactive Target

- **Selector**: `#dropzone, #btn-browse-file, #upload-section`
- **Anchor**: `44%, 36%`
- **Tour Spot**: `HAR File Dropzone`

### Piece 2: Metrics Aggregation & Issue Detector

#### Summary

`analyze.js` aggregates status code distributions, resource type breakdowns, top hosts, payload weights, and slowest requests, flagging common performance and reliability issues automatically.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick on the funnel diagram: raw trace entries are noisy. Grouping by status class (`2xx/3xx/4xx/5xx`), host, and MIME type quickly surfaces the single slow API or bloated image causing page lag.

```text
[Entries[]] -> [analyze.js] -> Status Buckets | Top Hosts | Slowest Calls
                            -> Automated Issue Flags (4xx/5xx, large assets)
```

#### Software Company Infrastructure & Architecture Examples

- **Sentry**: Aggregates raw transaction spans into latency rankings, failure clusters, and actionable performance issue alerts.
- **New Relic**: Computes endpoint response distributions and resource-type breakdowns to pinpoint frontend vs backend bottlenecks.
- **SpeedCurve / WebPageTest**: Analyzes HAR captures to flag oversized bundles, blocking requests, and slow third-party hosts automatically.

#### Interactive Target

- **Selector**: `#tab-overview, #kpi-grid, #btn-load-demo`
- **Anchor**: `32%, 22%`
- **Tour Spot**: `Metrics & Issue Findings`

### Piece 3: Configurable Secret & PII Sanitizer

#### Summary

`sanitize.js` applies configurable redaction rules to strip cookies, `Authorization` headers, API tokens, passwords, and sensitive query parameters before a `.har` capture is shared with support or engineering teams.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `SCRUB BEFORE SHARING` in bold yellow chalk: `.har` files routinely contain live session cookies and bearer tokens that grant full account access. Redacting them locally before uploading to a ticket prevents credential leaks.

```text
[Raw HAR Entry] -> [Header / Cookie / Query Rules] -> [REDACTED]
                -> [Body Pattern Scrubbers]        -> Safe Shareable HAR
```

#### Software Company Infrastructure & Architecture Examples

- **Okta / Auth0**: Explicitly warn customers to scrub session cookies and OAuth tokens before attaching HAR traces to support tickets, providing dedicated HAR sanitizer tooling.
- **Google Cloud / AWS Support**: Run automated secret-redaction passes in support intake pipelines to remove bearer tokens and IAM credentials from diagnostic bundles.
- **Sentry**: Uses configurable data-scrubbing pipelines to mask PII, cookies, and authorization headers before persisting error events.

#### Interactive Target

- **Selector**: `#tab-sanitize, #btn-load-demo, #dropzone`
- **Anchor**: `68%, 22%`
- **Tour Spot**: `Secret & PII Sanitizer`

### Piece 4: Summary Exporter & Browser Capture Guide

#### Summary

`export.js`, `app.js`, and `index.html` generate sanitized `.har` downloads and concise analysis summaries, paired with built-in capture instructions for Chrome, Edge, Firefox, and Safari, plus `CarnSiAI` actions (`analyzeHar`, `sanitizeHar`).

#### Professor Ri's Blackboard Lesson

Professor Ri points at the final chalk arrow: good security tooling closes the loop by helping users capture clean input, inspect metrics, verify redactions, and export only what is needed to diagnose the bug.

```text
[Browser Capture Guide] -> [Import] -> [Analyze + Sanitize] -> [Export Report]
```

#### Software Company Infrastructure & Architecture Examples

- **Cloudflare Support**: Combines browser-specific HAR recording docs with concise redacted summaries so engineers triage HTTP issues faster.
- **Postman**: Exports clean request collections and diagnostic summaries stripped of ephemeral runtime secrets for team collaboration.
- **GitHub Support**: Standardizes diagnostic archive formats so troubleshooting stays reproducible without exposing live user credentials.

#### Interactive Target

- **Selector**: `#tab-export, #browser-guide-select, section.panel-card`
- **Anchor**: `78%, 54%`
- **Tour Spot**: `Summary Export & Capture Guide`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/har-analyzer/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `har-analyzer`.
- [x] Add optional highlights on the status summary cards, redaction rule toggles, and sanitized export button.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
