# Implementation Plan: AI Cost Calculator (`apps/ai-cost-calculator/`)

Status: proposal · Slug: `ai-cost-calculator` · Specialist skills: `carnsi-apps-security-data`, `carnsi-desktop-hub`, `carnsi-release-and-qa`

## 1. Goal

A 100% client-side calculator that estimates what an AI workload costs across providers (OpenAI, Anthropic, Google Gemini, Mistral, xAI, DeepSeek, Meta/Llama hosts, etc.). The user picks **what they are doing** (chat, coding agent, RAG, summarising documents, image generation, transcription, embeddings, batch jobs), supplies or pastes **text for a token estimate**, and sees a side-by-side cost comparison per request, per day and per month.

Non-goals: live API calls, API keys, fetching live prices at runtime (static CSP), exact tokenisation (estimates only, clearly labelled), billing or account integration.

## 2. Repo Invariants (must hold)

- Vanilla HTML/CSS/JS, no frameworks, no backend, works on GitHub Pages and `file://`.
- Every `index.html` has the CSP meta and `<meta name="referrer" content="no-referrer">` (copy from [har-analyzer/index.html](../har-analyzer/index.html)). `script-src 'self'`, no `eval`, no `innerHTML` with user data, no external scripts.
- Must not touch `AppLoader.SANDBOX_ATTR` (never `allow-popups`).
- Persist via the existing storage bridge (`../system/auth/storage-bridge.js`) and honour theme sync (`../system/theme-sync.js`).

## 3. File Layout

```
apps/ai-cost-calculator/
  index.html          # shell, CSP, loader, skip-link, meta carnsi-app-slug
  style.css           # vanilla CSS, reuse tokens from har-analyzer/style.css
  app.js              # UI wiring, state, URL-hash share, localStorage
  estimate.js         # token estimators (pure, UMD, unit-testable)
  pricing.js          # cost math (pure, UMD)
  pricing-data.js     # window.AI_PRICING = {...}  (data only, see 5)
  scenarios.js        # preset workload profiles (see 6)
  export.js           # CSV / JSON / Markdown export
  tutorial.json       # same shape as other apps
  llms.txt  openapi.json  sitemap.xml   # per-app AI manifests
  test/ai-cost-calculator.test.js
```

Pure modules (`estimate.js`, `pricing.js`, `scenarios.js`) use the UMD pattern already used in `apps/system/mascot/ri-custom-npcs.js` so Node tests can `require` them.

## 4. Token Estimation (`estimate.js`)

Exact tokenisers (tiktoken, Claude, Gemini) are large and provider-specific, so ship heuristics with a visible error band:

| Content | Heuristic | Notes |
|---|---|---|
| English prose | `chars / 4` or `words * 1.33` (take the mean) | per-provider multiplier in data (e.g. 0.95-1.1) |
| Code | `chars / 3.2` | denser tokens |
| CJK text | `chars * 1.0` | roughly 1 token per char |
| JSON/markup | `chars / 3` | |
| Images | per-provider formula (tiles or `w*h/750`) with a fixed default per image | user enters count and size class |
| Audio | per-minute price, or per-second token rate where the provider bills by tokens | |
| Files (txt, md, json, csv, code) | read locally with `FileReader`, run through the text heuristic | PDFs: v2 only |

API: `estimateTokens(text, {kind, provider}) -> {low, expected, high}`. Always return a band (about -15% / +20%), and show "approx." in the UI. Cap pasted input at about 5 MB and run counting in a Worker (`estimate-worker.js`) above 200 KB so the UI never freezes.

## 5. Pricing Data (`pricing-data.js`)

Prices change often, so they are **data, not code**:

```js
{
  "asOf": "YYYY-MM-DD",            // shown prominently in the UI
  "currency": "USD",
  "models": [{
    "id": "provider/model", "provider": "...", "name": "...",
    "contextWindow": 200000,
    "inPerM": 0, "outPerM": 0,            // USD per 1M tokens
    "cachedInPerM": null,                 // prompt-cache read price
    "cacheWritePerM": null,
    "batchDiscount": 0.5,                 // fraction of price, or null
    "tiers": [{ "overTokens": 200000, "inPerM": 0, "outPerM": 0 }],
    "modalities": ["text","image","audio"],
    "perImage": null, "perAudioMin": null, "perEmbeddingM": null,
    "source": "https://provider/pricing"  // link, citation only
  }],
  "subscriptions": [{ "id": "...", "name": "...", "monthly": 0, "notes": "..." }]
}
```

- **Implementation step 1 is to populate real numbers from each provider's official pricing page.** Do not invent figures. Fill `asOf` and `source` for every row.
- The user can **override any price** in a "Custom model" row (stored locally) for new models, negotiated rates or self-hosted GPU cost (`$/GPU-hr / tokens-per-sec` helper).
- A `scripts/` check (or test) fails if `asOf` is older than 90 days, to nudge updates.

## 6. Scenarios (what the user is doing)

`scenarios.js` exports presets, each a pure function `(params) -> {inputTokens, outputTokens, calls, cachedFraction, images, audioMin}` per run:

| Scenario | Inputs the user adjusts | Model |
|---|---|---|
| Chat / assistant | turns per session, avg user msg, avg reply, sessions/day | history grows each turn (input is cumulative unless cached) |
| Coding agent | tasks/day, files read, tool-call loops, avg context | large cached prefix, many output-light calls |
| RAG Q&A | queries/day, chunks retrieved, chunk size, answer length | fixed retrieved context per query |
| Summarise documents | docs/day, doc size (paste or upload), summary ratio | big input, small output |
| Batch / ETL classification | items, tokens per item, batch API on/off | batch discount |
| Embeddings | corpus size, re-index frequency | embedding price only |
| Image generation / vision | images/day, resolution class | per-image or tile pricing |
| Transcription / voice | audio minutes/day | per-minute price |
| Custom | raw in/out tokens and call count | |

Each scenario shows its formula in a "How this was calculated" disclosure so numbers are auditable.

## 7. Cost Math (`pricing.js`)

```
cost = (uncachedIn * inPerM + cachedIn * cachedInPerM + cacheWrite * cacheWritePerM
        + out * outPerM) / 1e6
cost *= batchOn ? batchDiscount : 1
```

- Apply `tiers` when a single request exceeds a threshold (long-context pricing).
- Roll up: per call, per run, per day (`* runsPerDay`), per month (`* workingDaysPerMonth`, default 22, editable), per year.
- Use integer micro-dollars internally and format only at the edge, to avoid float drift.
- Return `{low, expected, high}` by feeding the token band through the same math.
- Flag models where `inputTokens > contextWindow` ("won't fit"); never silently drop them.

## 8. UI

1. **Left panel:** scenario picker, parameter sliders and number inputs, a paste/upload box with a live token counter, toggles (prompt caching %, batch API, output:input ratio override), and a model multi-select grouped by provider with "select cheapest N".
2. **Results:** sortable table (model, provider, per-run, per-day, per-month, context fit, vs. cheapest in %), plus a canvas bar chart (reuse the approach in `local-sql-bench/chart-canvas.js`; no chart library). Subscription plans appear as a "flat plan vs. pay-as-you-go" break-even line.
3. **Footer strip:** price `asOf` date, "estimates only" disclaimer, links to each provider's pricing source.
4. Retro-hub look consistent with the other apps; keyboard-accessible, labelled inputs, `aria-live` on totals, mobile layout first (the hub is used on phones).
5. **Share / persist:** state serialised to the URL hash (no server) and to local storage; "Reset", "Copy as Markdown", "Download CSV/JSON".

## 9. Integration Steps (hub, manifests, offline)

1. Create the folder per section 3 and copy the head/boilerplate from `har-analyzer/index.html`; set `carnsi-app-slug` to `ai-cost-calculator` and `app-tags` to `AI, Finance, IT`.
2. Register in [apps/apps.js](../apps.js): add to the title map (about line 46), description map (about line 78), tag map (about line 110), the `FALLBACK` list (about line 145), and the offline-cache file list (about line 8245) with every new file. Use targeted line reads, since the file is a hotspot.
3. Add an icon in the same style as the existing marketplace icons (pixel art, light frame).
4. Optional: register Ri capabilities via `ri-app-client.js` (e.g. `estimate_cost` read-only) so the mascot can answer "how much would this cost on X?".
5. Regenerate generated artifacts: `py -3 .agent/scripts/dev_cycle.py sync-specs` (updates `apps-index.json`, `openapi.json`, `llms*.txt`, `site-manifest.json`, sitemaps).
6. Add a `CHANGELOG.md` entry; bump the `sw.js` cache version if the repo convention requires it.

## 10. Testing (`test/ai-cost-calculator.test.js`)

Follow the layout in `apps/har-analyzer/test/`.

- `estimate`: empty string -> 0; prose, code and CJK fixtures land inside the expected band; band ordering `low <= expected <= high`.
- `pricing`: golden cases with hand-computed costs (plain, cached, batch, tiered, over-context); micro-dollar rounding; monthly roll-up.
- `scenarios`: chat history grows per turn; RAG scales with chunk count; zero-value params don't produce `NaN`.
- Data: every model has `inPerM`, `outPerM`, `source`; `asOf` is a valid date; ids are unique.
- Security: `npm`/`py` audit passes `apps/test/security-policy.test.js` (CSP, referrer, no external script without SRI). Run `py -3 .agent/scripts/dev_cycle.py test-app changed` and `audit-html`.
- Manual: 360 px wide viewport, offline reload, 5 MB paste doesn't freeze the page, URL-hash share round-trips.

## 11. Milestones

| # | Deliverable | Done when |
|---|---|---|
| M1 | `estimate.js`, `pricing.js`, `pricing-data.js` plus unit tests | tests green, real prices with sources |
| M2 | UI shell, scenarios, results table, persistence | usable end to end on desktop and mobile |
| M3 | Chart, exports, URL-hash share, custom model rows, file upload | feature complete |
| M4 | Hub registration, manifests, tutorial, icon, CHANGELOG, QA audit | appears in Marketplace, offline works, `audit-html` clean |
| v2 | PDF text extraction, per-provider real tokenisers (opt-in lazy load), price-history snapshots | optional |

## 12. Risks and Open Questions

- **Stale prices:** mitigated by the `asOf` banner, user overrides and the staleness test. Decide whether to automate refreshes via a maintainer script (needs network, so run offline-by-hand, not in the app).
- **Estimate accuracy:** heuristics can be off by 10-25%. The UI shows ranges instead of single numbers.
- **Scope:** confirm launch provider list, whether subscriptions (ChatGPT Plus, Claude Pro, etc.) are in v1, and whether currency conversion is wanted (default USD only).
