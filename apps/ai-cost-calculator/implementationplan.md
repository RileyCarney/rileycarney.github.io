# Implementation Plan: AI Cost Calculator (`apps/ai-cost-calculator/`)

Status: proposal · Slug: `ai-cost-calculator` · Specialist skills: `carnsi-apps-security-data`, `carnsi-desktop-hub`, `carnsi-release-and-qa`

## 1. Goal

A 100% client-side calculator that estimates what an AI workload costs across **all major providers** (v1 scope, decided): first-party APIs (OpenAI, Anthropic, Google Gemini, xAI, Mistral, DeepSeek, Cohere), open-model hosts (Together, Groq, Fireworks, OpenRouter) and clouds (AWS Bedrock, Azure AI Foundry, Google Vertex AI), **plus consumer/dev subscription plans** (ChatGPT, Claude, Google AI, X/Grok, Perplexity, Microsoft 365 Copilot, Cursor). Costs display in **USD or a converted currency** (see 7a). Provider list and price research are in Appendix A. The user picks **what they are doing** (chat, coding agent, RAG, summarising documents, image generation, transcription, embeddings, batch jobs), supplies or pastes **text for a token estimate**, and sees a side-by-side cost comparison per request, per day and per month.

Non-goals: calling any AI API, API keys, fetching live *model* prices at runtime (prices are a static, dated data file), exact tokenisation (estimates only, clearly labelled), billing or account integration. The only runtime network call is the optional, user-triggered FX-rate refresh (7a).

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
  convert.js          # currency conversion (pure, UMD)
  fx-data.js          # bundled USD-base FX snapshot (offline default)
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
  "subscriptions": [{ "id": "...", "provider": "...", "name": "...", "monthlyUsd": 0, "annualUsd": null,
                       "includesModels": ["..."], "usageNotes": "limits are soft/opaque", "source": "https://..." }]
}
```

- **Implementation step 1 is to populate real numbers from each provider's official pricing page** (Appendix A lists the page to use per provider). Appendix B holds a *draft snapshot* gathered from secondary aggregator sites on 2026-12-30; treat it as **unverified** and replace it with official figures. Fill `asOf` and `source` for every row.
- **Subscriptions vs API:** plan usage limits are opaque, so the UI compares them with a break-even ("at your estimated volume, API cost is $X/mo vs. plan $Y/mo") and labels it indicative, not a guarantee of fit.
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

## 7a. Currency Conversion (USD base, convertible)

- All stored prices are **USD**. A currency selector (default USD; at least EUR, GBP, JPY, CAD, AUD, CHF, CNY, INR, BRL, MXN, KRW, SEK) converts every displayed total: `shown = usd * rate[USD->X]`. Tokens and per-million prices can also be shown converted.
- **Rates source:** [Frankfurter](https://frankfurter.dev) (ECB data, free, no key, CORS-enabled), e.g. `https://api.frankfurter.dev/v1/latest?base=USD`. Daily, working days only.
- **Offline-first:** ship `fx-data.js` (`{asOf, base:"USD", rates:{...}}`) as a bundled snapshot so the app works offline and on `file://`. A **"Refresh rates"** button (opt-in, never automatic) fetches live rates, validates them (finite, `> 0`, expected symbols present), caches them in local storage with a timestamp, and falls back to the snapshot on any failure.
- **CSP:** this is the single exception to `connect-src 'self'`; set `connect-src 'self' https://api.frankfurter.dev` on this app only, document it, and confirm `apps/test/security-policy.test.js` still passes.
- Subscription plans billed in other currencies (e.g. regional pricing) are shown as USD list price with a note; no tax or VAT modelling in v1.
- Show the rate date next to every converted figure ("1 USD = 0.85 EUR, 2026-12-29"). Format with `Intl.NumberFormat` (currency style) so symbols and decimals are locale-correct; JPY/KRW use 0 decimals.
- Add `convert.js` (pure, UMD) plus tests: round-trip, zero/negative guard, missing-rate fallback, bad API payload rejected.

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

- **Stale/incorrect prices:** the draft snapshot came from third-party aggregators, several with conflicting or unusual model names and prices (e.g. promotional rates ending 2026-12-31, peak/off-peak DeepSeek pricing, tiered Haiku pricing). Mitigations: official-source verification in M1, the `asOf` banner, user overrides, and the staleness test. Consider a maintainer-run (not in-app) script to refresh `pricing-data.js`.
- **Breadth cost:** "all providers" is a large data-maintenance surface. Keep the schema uniform, and mark rows `verified: true|false` so unverified rows show a badge.
- **FX exception to CSP:** one extra `connect-src` host; opt-in only. If the security audit objects, drop live refresh and ship snapshot-only.
- **Estimate accuracy:** heuristics can be off by 10-25%. The UI shows ranges instead of single numbers.
- **Resolved scope:** all providers, subscriptions included, USD with currency conversion.

## Appendix A: Provider Coverage and Official Pricing Sources

| Group | Provider | Pricing page to verify against |
|---|---|---|
| First-party | OpenAI | openai.com/api/pricing |
| | Anthropic | claude.com/pricing (API tab) |
| | Google Gemini API | ai.google.dev/gemini-api/docs/pricing |
| | xAI | docs.x.ai (models and pricing) |
| | Mistral | mistral.ai/pricing |
| | DeepSeek | api-docs.deepseek.com (pricing) |
| | Cohere | cohere.com/pricing |
| Open-model hosts | Together AI | together.ai/pricing |
| | Groq | groq.com/pricing |
| | Fireworks AI | fireworks.ai/pricing |
| | OpenRouter | openrouter.ai/models (per-model; no markup on token price, fee on credits) |
| Clouds | AWS Bedrock | aws.amazon.com/bedrock/pricing |
| | Azure AI Foundry / Azure OpenAI | azure.microsoft.com pricing pages |
| | Google Vertex AI | cloud.google.com/vertex-ai/pricing |
| Subscriptions | ChatGPT, Claude, Google AI, X/Grok, Perplexity, Microsoft 365 Copilot, Cursor | each vendor's plans page |

Price dimensions to model per provider: input, output, cache read, cache write (5 min / 1 h on Anthropic), batch discount (about 50% at OpenAI, Anthropic, Google, Together), long-context tiers (OpenAI above 272K input tokens, xAI above 200K, Anthropic Haiku above 100K in the snapshot), peak/off-peak (DeepSeek), regional/data-residency multiplier (Anthropic 1.1x, OpenAI about 10%), priority tier surcharge (Google), thinking tokens billed as output (Google, reasoning models generally).

## Appendix B: Draft Price Snapshot (UNVERIFIED, 2026-12-30)

Collected from secondary aggregator sites via web search, not official pages. Model names are as reported and must be reconciled with each provider's catalogue. USD per 1M tokens.

| Provider / model | Input | Cached in | Output | Notes |
|---|---|---|---|---|
| OpenAI flagship ("GPT-6.x Astra") | 8.00 | 0.40 | 40.00 | batch 4 / 20; long-context above 272K |
| OpenAI mid ("GPT-6.x Sol") | 2.00 | 0.10 | 10.00 | batch 1 / 5 |
| OpenAI balanced ("GPT-6.1 Terra") | 1.00 | 0.05 | 5.00 | batch 0.5 / 2.5 |
| OpenAI light ("GPT-6 Luna") | 0.10 | 0.01 | 0.50 | batch 0.05 / 0.25 |
| Anthropic Opus (5.5/5.6) | 4.00 | 0.20 | 20.00 | batch 50%; cache write 1.25x (5m) / 2x (1h) |
| Anthropic Sonnet (5.5/5.6) | 2.00 | 0.10 | 10.00 | same modifiers |
| Anthropic Haiku 5.5, up to 100K | 0.10 | 0.01 | 0.50 | |
| Anthropic Haiku 5.5, above 100K | 0.50 | 0.05 | 2.50 | |
| Google Gemini 4 Carbon | 4.00 | 0.20 | 20.00 | batch 50%; priority about +80% |
| Google Gemini 4 Neon | 3.00 | 0.15 | 15.00 | |
| Google Gemini 4 Hydrogen / Helium | 1.50 | 0.075 | 7.50 | |
| Google Gemini 3.6/3.8 Flash | 1.50 | n/a | 7.50 | promo 0.75 / 3.75 until 2026-12-31 |
| Google Gemini 2.5 Flash-Lite | 0.10 | n/a | 0.40 | free tier exists |
| xAI Grok 4.7 | 2.00 | 0.50 | 6.00 | above 200K: 4.00 / 1.00 / 12.00 |
| xAI Grok 4.3 / 4.20 | 1.25 | 0.20 | 2.50 | |
| xAI Grok Build 0.1 | 1.00 | n/a | 2.00 | coding |
| Mistral Large 3/4 | 0.70-1.36 | 0.07 | 2.10-4.18 | range reported, verify |
| Mistral Medium 3.5 | 1.50 | n/a | 7.50 | |
| Mistral Small 4 | 0.15 | n/a | 0.60 | |
| Mistral Codestral | 0.30 | 0.03 | 0.90 | |
| DeepSeek V4 Pro | 1.32-1.74 | about 10% of input | 3.48-3.96 | range reported, verify |
| DeepSeek V4.1 Flash | 0.30 peak / 0.15 off-peak | 0.006 / 0.003 | 1.20 / 0.60 | peak/off-peak model |
| Cohere Command A / R+ | 2.50 | n/a | 10.00 | |
| Cohere Command R | 0.15 | n/a | 0.60 | |
| Cohere Command R7B | 0.0375 | n/a | 0.15 | embed/rerank billed separately |
| Together Llama 3.3 70B | about 0.88 | n/a | about 0.88 | batch up to 50% off |
| Together Llama 3.1 8B Turbo | 0.18 | n/a | 0.18 | |
| Fireworks Llama 3.1 8B / 70B / 405B | 0.20 / 0.90 / 3.00 | n/a | same as input | symmetric pricing |
| Groq Llama (varies) | 0.05-0.59 | discount | 0.08-0.79 | page may redirect to sales; verify |
| AWS Bedrock Llama 3.1 8B / 70B / 405B | 0.08 / 0.55 / 2.50 | n/a | 0.32 / 2.20 / 10.00 | Llama 4 Maverick about 0.24 / 0.97 |
| Azure Llama 3.3 70B (global) | about 0.71 | n/a | about 0.71 | regional about 0.78 |
| OpenRouter | host price | n/a | host price | no token markup |

| Subscription | USD / month | Notes |
|---|---|---|
| ChatGPT Plus | 20 | |
| ChatGPT Pro tiers | 100 / 200 / 500 | reported, verify |
| Claude Pro | 20 (or 200 / yr) | |
| Claude Max | 100 / 200 | |
| Google AI Pro | 19.99 (or 199.99 / yr) | bundles storage |
| Google AI Ultra | 99.99 / 199.99 | reported, verify |
| X / Grok: Plus, Premium, Super, Ultra | 8 / 30 / 100 / 200 | reported, verify |
| Perplexity Pro / Max | 20 (200 / yr) / 200 | |
| Microsoft 365 Premium (consumer Copilot) | 19.99 | |
| Microsoft 365 Copilot (business) | 30 per user | annual commitment |
| Cursor: Hobby / Plus / Premium / Super / Ultra | 0 / 8 / 30 / 100 / 200 | reported, verify |

FX: Frankfurter API `https://api.frankfurter.dev/v1/latest?base=USD` (ECB daily rates, no key, CORS).

## Implementation Status (2026-12-30)

Built per this plan. Deviations: no `estimate-worker.js` (input capped at 5 MB, counting is synchronous and fast); OpenRouter and Vertex AI are covered by the custom-model row; image generation and embeddings are not modelled; scenarios pricing images and audio as tokens; added `estimateTokens` and `estimateCost` AI actions (OpenAPI slice, adapter, `llms.txt`); Ri tutorial in `tutorial.json`. All prices remain `verified: false` (M1 verification against official pages is still open).
