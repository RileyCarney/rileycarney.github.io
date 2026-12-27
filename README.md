# carn.si

> Source code for [carn.si](https://carn.si) (`rileycarney.github.io`)

Personal website designed by **Riley Carney**, an IT engineer based out of Seattle, WA.

## Site Architecture

### `/` — Interactive Landing Page

Entry stage (`index.html`, `css/landing.css`, `js/landing.js`, `js/loader.js`) serving as the front door to `carn.si`:

- **Visual Animation**: Renders a 1D to 2D Hilbert curve transformation spelling out `carn.si`.
- **Interactive Controls**: Provides `1D` and `2D` endpoint controls alongside a progress slider to inspect/control the curve transformation.
- **Navigation**: Reveals an enter button to navigate into `/apps/` along with a public Discord link.

---

### `/apps/`: Application Hub

Dynamic launcher (`apps/index.html`, `apps/apps.css`, `apps/apps.js`, `apps/ui-extras.js`) hosted at `https://carn.si/apps/`:

- Auto-discovers application folders under `/apps/` via the GitHub Git Trees API (with a same-origin fallback), excluding `apps/.Archive/`.
- Displays each application's title, description, tags, payload size, and latency, and launches directly into each standalone tool.

#### Applications

All applications run 100% client-side in the browser with no backend server:

- **Agent Context & WebMCP Studio** ([`apps/agent-context-studio/`](https://carn.si/apps/agent-context-studio/)) — Client-side authoring, linting, prompt-injection scanning, token-budget estimation, WebMCP tool testing, and read-only repo-auditing workbench for `AGENTS.md`, `SKILL.md`, `llms.txt`, and MCP JSON Schemas (includes unit tests in `apps/agent-context-studio/test/`).
- **Amazon Returns** ([`apps/amazon-returns/`](https://carn.si/apps/amazon-returns/)) — Client-side Amazon return tracker storing items, QR codes, drop-off return types, and order groupings locally in IndexedDB with JSON export/import.
- **C2PA Content Credentials Verifier** ([`apps/c2pa-verifier/`](https://carn.si/apps/c2pa-verifier/)) — Client-side C2PA Content Credentials verifier, EXIF/XMP/GPS inspector, and lossless metadata sanitizer for JPEG, PNG, WebP, and MP4/MOV files with pure-JS JUMBF/CBOR/COSE parsers and Web Crypto verification (includes unit tests in `apps/c2pa-verifier/test/`).
- **Calendar** ([`apps/calendar/`](https://carn.si/apps/calendar/)) — Daily schedule and event breakdown calendar synced with your apps and Travel Planner.
- **Dashboard Design Explorer** ([`apps/dashboard-design/`](https://carn.si/apps/dashboard-design/)) — Single-file explorer rendering one unified sample dataset across 100 distinct dashboard design philosophies, each paired with its own `SKILL.md` specification for AI agents.
- **Education** ([`apps/education/`](https://carn.si/apps/education/)) — Dual-audience interactive task playbooks teaching both humans and AI agents across IT, Programming, Mathematics, Design, and Social Media, with practice verification, custom task authoring, and `SKILL.md` / JSON / System Prompt / WebMCP exports (includes unit tests in `apps/education/test/`).
- **General Design Explorer** ([`apps/general-design/`](https://carn.si/apps/general-design/)) — Single-file explorer of design styles across many disciplines, each exportable as a `SKILL.md` specification for AI agents.
- **Icon Design Explorer** ([`apps/icon-design/`](https://carn.si/apps/icon-design/)) — Single-file explorer of 200 distinct icon design styles across 20 categories and 16 interactive subjects/topics, with live SVG rendering, Desktop & Mobile showcases, and per-style `SKILL.md` export.
- **Local Media & Redaction Studio** ([`apps/local-media-studio/`](https://carn.si/apps/local-media-studio/)) — Client-side video/audio trimmer, PII redaction studio (WebGPU with Canvas 2D fallback), and WebM/MP4/WAV/GIF converter with pure-JS demux/mux and ephemeral OPFS scratch storage (includes unit tests in `apps/local-media-studio/test/`).
- **Local SQL Data Workbench** ([`apps/local-sql-bench/`](https://carn.si/apps/local-sql-bench/)) — Zero-upload local SQL analytics and data profiling workbench for CSV, TSV, JSON, JSONL, and `.gz` files featuring a pure-JS relational SQL engine, Canvas/SVG charts, formula-safe exports, and OPFS scratch storage wiped on sign-out/lock (includes unit tests in `apps/local-sql-bench/test/`).
- **Nugget** ([`apps/nugget/`](https://carn.si/apps/nugget/)) — Bite-sized engineering and CS knowledge nuggets with illustrated SVG diagrams and tracking.
- **Paint** ([`apps/paint/`](https://carn.si/apps/paint/)) — Client-side layered paint and image editor with brush, eraser, shapes, fill, text, selection, and `.paint.json` project saving.
- **Passkey, WebAuthn & Identity Debugger** ([`apps/passkey-lab/`](https://carn.si/apps/passkey-lab/)) — Strictly ephemeral client-side debugger for WebAuthn Level 3 / Passkeys, JWT/JWK signature verification and security linting, and safe SAML/OIDC XML & HTTP-Redirect DEFLATE decoding (includes unit tests in `apps/passkey-lab/test/`).
- **Password Manager** ([`apps/password-manager/`](https://carn.si/apps/password-manager/)) — Encrypted client-side password manager with notes and groups (includes unit tests in `apps/password-manager/test/`).
- **Pinball** ([`apps/pinball/`](https://carn.si/apps/pinball/)) — Space Cadet-style pinball with flippers, bumpers, missions, synthesized audio, and three tables (includes unit tests in `apps/pinball/test/`).
- **Solitaire** ([`apps/solitaire/`](https://carn.si/apps/solitaire/)) — Classic Klondike Solitaire with drag-and-drop cards, Draw 1/3 modes, undo, and responsive desktop/mobile UI (includes unit tests in `apps/solitaire/test/`).
- **Testing** ([`apps/testing/`](https://carn.si/apps/testing/)) — Client-side testing suite covering Mathematics, AI, IT Concepts, educational psychological screeners, and interactive memory tests with a percentage completion grading system and Grade Report modal (includes unit tests in `apps/testing/test/`).
- **Website Design Explorer** ([`apps/website-design/`](https://carn.si/apps/website-design/)) — Single-file explorer rendering one unified sample brand website across 100 distinct website design philosophies and 14 layout archetypes, each paired with its own `SKILL.md` specification for AI agents.
- **.har Analyzer & Sanitizer** ([`apps/har-analyzer/`](https://carn.si/apps/har-analyzer/)) — Client-side HTTP Archive (`.har`) inspector, issue detector, summary exporter, and configurable secret/PII sanitizer with browser export guides (includes unit tests in `apps/har-analyzer/test/har-analyzer.test.js`).
- **Travel Planner (RC Travel)** ([`apps/rc-travel/`](https://carn.si/apps/rc-travel/)) — Offline-capable North America (US, Canada, Mexico) travel planner and map organizer bundling regional pixel/street maps and local manifests under `maps/`.
- **Typist (rc-typing)** ([`apps/rc-typing/`](https://carn.si/apps/rc-typing/)) — Typing practice and WPM benchmark across prose, code, and symbol categories, featuring local run history, password-protected encrypted file vaults, and verifiable cryptographic `.json` completion certificates.
- **To do** ([`apps/to-do-list/`](https://carn.si/apps/to-do-list/)) — Simple scrollable to-do list featuring folder organization, drag-and-drop File Explorer, Markdown ZIP export, and optional AES-256-GCM password-protected encryption.

---

### LLM & Agent Discovery (`llms.txt`)

Structured `llms.txt` manifests provide concise, machine-readable context for AI agents and crawlers across the site:

- Root index: [`llms.txt`](llms.txt)
- Section indexes: [`portfolio/llms.txt`](portfolio/llms.txt) and [`apps/llms.txt`](apps/llms.txt)
- Per-application manifests: `apps/agent-context-studio/llms.txt`, `apps/c2pa-verifier/llms.txt`, `apps/dashboard-design/llms.txt`, `apps/education/llms.txt`, `apps/general-design/llms.txt`, `apps/icon-design/llms.txt`, `apps/local-media-studio/llms.txt`, `apps/local-sql-bench/llms.txt`, `apps/passkey-lab/llms.txt`, `apps/testing/llms.txt`, `apps/website-design/llms.txt`, `apps/har-analyzer/llms.txt`, `apps/rc-travel/llms.txt`, `apps/rc-typing/llms.txt`, and `apps/to-do-list/llms.txt`

---

## Project Structure

```text
rileycarney.github.io/
├── CNAME                                    # Custom domain (carn.si)
├── LICENSE                                  # CC BY 4.0 license
├── README.md                                # Repository documentation
├── llms.txt                                 # Root LLM/agent discovery manifest
├── index.html                               # Interactive 1D -> 2D Hilbert curve landing page
├── websiteAnimation.gif                     # Site animation preview asset
├── css/
│   ├── landing.css                          # Landing stage styles
│   └── loader.css                           # Shared /apps/ back-navigation transition styles
├── js/
│   ├── landing.js                           # Logo processor, Hilbert curve renderer & controls
│   └── loader.js                            # Shared /apps/ back-transition & file:// link helper
├── assets/
│   ├── LogoReduced.jpg                      # Emblem rendered in monochrome on landing page
│   ├── apps-icon.png                        # Window transition icon for /apps/
│   ├── logo-pixel-art.png                   # Pixel art logo asset
│   └── profile.jpg                          # Portrait photograph
├── start-up/                                # BIOS POST bootup transition (/ -> /start-up/ -> /apps/)
├── portfolio/
│   ├── index.html                           # ArXiv preprint CV (Schema.org Person JSON-LD)
│   ├── llms.txt                             # Portfolio LLM/agent manifest
│   ├── assets/
│   │   ├── check-icon.svg                   # Copy confirmation glyph
│   │   ├── copy-icon.svg                    # JSON/clipboard copy glyph
│   │   └── pdf-icon.svg                     # PDF export button glyph
│   ├── css/
│   │   ├── print.css                        # Print / PDF export stylesheet
│   │   └── style.css                        # ArXiv preprint design system
│   └── js/
│       └── main.js                          # Scroll tracking, PDF export & JSON copy utilities
└── apps/
    ├── index.html                           # APPS.EXE dynamic application hub
    ├── llms.txt                             # Application hub LLM/agent manifest
    ├── apps.css                             # Application hub stylesheet
    ├── apps.js                              # GitHub Git Trees discovery & launcher engine
    ├── ui-extras.js                         # Logout overlay, taskbar reorder & calendar popup
    ├── .Archive/is-it-true/                 # Archived truthiness quiz (excluded from hub)
    ├── calendar/                            # Calendar app & shared event storage
    ├── system/                              # Embedded Unix/Windows CMD shell & browser/VM runtime
    ├── agent-context-studio/              # Agent Context & WebMCP Studio + tests
    ├── c2pa-verifier/                     # C2PA Content Credentials verifier + tests
    ├── dashboard-design/                    # 100 Dashboard Designs explorer + llms.txt
    ├── general-design/                      # General Design explorer + llms.txt
    ├── icon-design/                         # 200 Icon Designs explorer + llms.txt
    ├── local-media-studio/                  # Local Media & Redaction Studio + tests
    ├── local-sql-bench/                     # Local SQL Data Workbench + tests
    ├── passkey-lab/                         # Passkey, WebAuthn & Identity Debugger + tests
    ├── website-design/                      # 100 Website Designs explorer + llms.txt
    ├── har-analyzer/                        # Client-side .har Analyzer & Sanitizer + tests
    ├── rc-travel/                           # Offline-capable North America Travel Planner
    ├── rc-typing/                           # Typing benchmark, encrypted vaults & .json certs
    └── to-do-list/                          # Scrollable to-do list, folder explorer & encryption
```

---

## Local Development & Preview

No build step or package installation is required. Serve the repository root with any static HTTP server:

```powershell
# Using Python
python -m http.server 8000

# Using Node.js
npx serve .

# Or open directly in your default browser
Start-Process index.html
```

To run the client-side `.har` Analyzer & Sanitizer unit tests (requires Node.js):

```powershell
node --test apps/har-analyzer/test/har-analyzer.test.js
```

---

## Deployment

Configured for continuous deployment via **GitHub Pages**:

- **Branch**: `main`
- **Source Folder**: `/ (root)`
- **URLs**: `https://carn.si`, `https://carn.si/portfolio/`, `https://carn.si/apps/`

---

### `/portfolio/`: Portfolio

Official curriculum vitae (`portfolio/index.html`, `portfolio/css/style.css`, `portfolio/css/print.css`, `portfolio/js/main.js`) presented in a light-theme **ArXiv Preprint Monograph** style:

- **Typography & Metadata**: Typeset with `EB Garamond` and `IBM Plex Mono`, booktabs-style data tables, and embedded Schema.org `Person` JSON-LD metadata.
- **Data Export**: Contains print stylesheet (`portfolio/css/print.css`) and a one-click **PDF Export** button (`window.print()`).
- **Clipboard Utilities**: One-click **Copy as JSON** actions on Professional Experience, Engineering Skills Matrix, and Education & Professional Accreditations, plus **Copy to Clipboard** on Keywords.

#### Page Sections

1. **Running Header**: Sticky desktop and mobile section navigation (`§1 Experience` through `§5 Keywords`) with PDF export control.
2. **Overview**: Official title, affiliation (**Zoetis**, Seattle, WA), public links (LinkedIn, GitHub), portrait (`assets/profile.jpg`), and an abstract.
3. **§1 Professional Experience**: Roles at **Zoetis**, **Direct Technology**, **Providence Health & Services**, and **Soundpath Health**.
4. **§2 Technical Projects**: Project initiatives including **ZRL Infrastructure Project** (2026), **Internal Analytics Toolkit** (2023), and **IAM Automation System** (2019).
5. **§3 Engineering Skills Matrix** (*Table 1*): Categorized breakdown across Languages, Data Infrastructure, Tools, and DevOps.
6. **§4 Education & Professional Accreditations** (*Tables 2 & 3*): Academic degrees from the **University of Washington** (BS Mathematics) and **Bellevue College** (Mathematics DTA), plus 9 professional certifications from **Snowflake**, **Atlassian**, **Scrum Alliance** (CSPO), **Microsoft**, and **The Walt Disney Company**.
7. **§5 Keywords**: Indexed tags.
8. **Preprint Footer**: Public links, back-to-top navigation, and dynamic copyright year.

---

## License

Licensed under the **Creative Commons Attribution 4.0 International** license ([`LICENSE`](LICENSE)). &copy; Riley Carney.
