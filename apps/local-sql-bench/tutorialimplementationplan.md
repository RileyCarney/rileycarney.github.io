# Tutorial Implementation Plan — Local SQL Bench

## Application Summary

Local SQL Bench (`apps/local-sql-bench/`) is a 100% client-side, zero-upload SQL analytics and data profiling workbench for CSV, TSV, JSON, JSONL, and gzip-compressed `.gz` files. It pairs a streaming ingest pipeline with a pure-JS relational SQL engine running inside a Dedicated Worker, OPFS scratch storage, statistical column profiling, Canvas/SVG charting, formula-safe exporters, and optional schema-only Chrome Built-in AI NL→SQL drafting.

## Mascot Presentation: Professor Ri

Whenever Local SQL Bench is focused on the desktop, Ri leaps onto the top windowpane with both gloved arms draped over the frame. Clicking Ri launches Professor Ri directly inside the application window wearing glasses and a mortarboard teacher cap with a swaying gold tassel. Professor Ri walks to each part of the app, points at it with a chalk pointer and highlight ring, explains what it does alongside optional blackboard diagrams and software company architecture examples, and provides `<` (previous), a numbered list icon button (full `1..N` app breakdown), and `>` (next) icon buttons right beneath the mascot.

## Application Pieces

### Piece 1: Streaming Ingest & Type Inference

#### Summary

`stream-ingest.js` parses RFC 4180 CSV/TSV files (BOM, CRLF/LF, chunk-boundary quote safe), flattens nested JSON/JSONL records, decompresses `.gz` inputs via `DecompressionStream('gzip')`, and infers column types locally without uploading rows.

#### Professor Ri's Blackboard Lesson

Professor Ri adjusts his glasses and draws a streaming pipe on the blackboard: splitting a CSV naively on `\n` breaks quoted multi-line fields! A stateful chunk-boundary parser plus native `DecompressionStream` handles large messy datasets cleanly in the browser.

```text
[File / .gz] -> [DecompressionStream] -> [Chunk-Safe RFC 4180 Parser]
                                                |
                   [Typed Columns + Rows] <-----+
```

#### Software Company Infrastructure & Architecture Examples

- **Snowflake**: Performs schema inference and staged streaming ingestion across compressed CSV/JSON payloads while validating quote/escape rules before committing tables.
- **Databricks**: Flattens semi-structured JSON/JSONL streams into typed columnar schemas for fast downstream SQL analytics.
- **DuckDB**: Streams compressed datasets directly in-process using chunked vectorized readers to analyze large files without staging servers.

#### Interactive Target

- **Selector**: `#dropzone, #btn-load-demo, #schema-tree`
- **Anchor**: `20%, 36%`
- **Tour Spot**: `Streaming Ingest & Schema`

### Piece 2: Worker-Isolated Pure-JS SQL Engine & Adapter

#### Summary

`sql-engine.js`, `engine-adapter.js`, `sql-worker.js`, and `opfs-store.js` execute relational SQL (`WITH` CTEs, `DISTINCT`, `INNER`/`LEFT JOIN`, `GROUP BY`, `HAVING`, `ORDER BY`, `LIMIT/OFFSET`, aggregates, `CASE`, `LIKE`, `IN`, `BETWEEN`) inside a Dedicated Worker behind a WASM-ready adapter, wiping OPFS scratch storage on lock/sign-out.

#### Professor Ri's Blackboard Lesson

Professor Ri writes `UI -> Adapter -> Worker` in yellow chalk: decoupling the UI from the execution engine via an adapter interface means you can swap a pure-JS engine for a WebAssembly engine later without rewriting a single chart or table component!

```text
[SQL Editor] -> [engine-adapter.js] -> [sql-worker.js] -> [sql-engine.js]
                                              |
                     [OPFS Scratch Store] <---+ (wiped on lock/sign-out)
```

#### Software Company Infrastructure & Architecture Examples

- **DuckDB / MotherDuck**: Run analytical SQL engines inside Web Workers backed by OPFS so client-side queries stay responsive and zero-copy on large datasets.
- **SQLite (WASM)**: Uses OPFS synchronous access handles inside Dedicated Workers to achieve near-native local relational persistence inside the browser.
- **Observable**: Isolates data transformations and query execution behind pluggable local adapters for instant interactive exploration.

#### Interactive Target

- **Selector**: `#sql-editor, #btn-run-sql`
- **Anchor**: `62%, 34%`
- **Tour Spot**: `SQL Editor & Worker Engine`

### Piece 3: Column Profiler & Canvas/SVG Chart Renderer

#### Summary

`profiler.js` computes null percentages, cardinality, min/max, mean/median/stddev, top-5 values, and histograms, while `chart-canvas.js` draws bar, line, scatter, and histogram visuals in Canvas 2D / escaped SVG alongside accessible HTML data tables.

#### Professor Ri's Blackboard Lesson

Professor Ri taps his chalk stick beside the histogram: before writing complex joins, profiling each column catches surprises immediately — like 40% nulls, mixed string numbers, or skewed outliers hiding in the tail.

```text
[Result Table] -> [profiler.js]     -> Null%, Cardinality, Mean/Median, Top-5
               -> [chart-canvas.js] -> Bar / Line / Scatter / Histogram + Table
```

#### Software Company Infrastructure & Architecture Examples

- **Datadog / Grafana**: Compute rolling histograms, quantiles, and summary stats directly alongside interactive Canvas/SVG charts for fast anomaly triage.
- **Hex / Mode**: Combine automatic column-profiling strips with SQL result grids and instant chart builders in unified analyst notebooks.
- **BigQuery**: Surfaces column cardinality and null distributions alongside query previews to guide efficient filtering and aggregation.

#### Interactive Target

- **Selector**: `#tab-profiler, #tab-chart, #panel-grid`
- **Anchor**: `58%, 72%`
- **Tour Spot**: `Profiler, Grid & Charts`

### Piece 4: Schema-Only NL→SQL & Formula-Safe Exporters

#### Summary

`nl-sql-adapter.js` builds optional Chrome Built-in AI prompts containing **only table schemas** (never raw row data), while `exporters.js` writes formula-injection-safe CSV/TSV plus JSON, JSONL, Markdown, and SQL `INSERT` statements.

#### Professor Ri's Blackboard Lesson

Professor Ri circles two locks on the blackboard: (1) sending only column names/types to an AI model protects private dataset rows, and (2) neutralizing cells starting with `=`, `+`, `-`, or `@` stops exported CSVs from executing spreadsheet formulas!

```text
[Schema Only] -> [nl-sql-adapter.js] -> Draft SQL (zero rows sent)
[Query Output]-> [exporters.js]      -> Safe CSV/TSV/JSON/MD/SQL
```

#### Software Company Infrastructure & Architecture Examples

- **GitHub / Google Sheets**: Sanitize exported CSV cells against formula-injection prefixes so downloaded reports remain safe to open in desktop spreadsheets.
- **Snowflake Cortex / Databricks Genie**: Ground natural-language-to-SQL copilots on table schemas and column metadata without leaking raw row contents unnecessarily.
- **Supabase**: Pairs schema-aware SQL drafting helpers with local snippet libraries so developers iterate on read-only queries safely.

#### Interactive Target

- **Selector**: `#nl-input, #btn-nl-generate, #tab-export`
- **Anchor**: `78%, 52%`
- **Tour Spot**: `NL-to-SQL & Safe Export`

## Interactive Tutorial Implementation Checklist

- [x] Create `apps/local-sql-bench/tutorialimplementationplan.md`.
- [x] Connect Professor Ri perch & click-to-tutorial modal for `local-sql-bench`.
- [x] Add optional highlights on the drag-drop ingest bar, SQL editor, profiler strip, and export menu.
- [x] Verify all 4 pieces display cleanly in Professor Ri's blackboard modal.
