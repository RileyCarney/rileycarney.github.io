    (() => {
    /* ========================================================================
       1. SHARED FICTIONAL WEBSITE BRAND & CONTENT (VERIDIAN STUDIO)
       ======================================================================== */
    const SITE_DATA = {
      brand: "Veridian",
      domain: "veridian.studio",
      edition: "Issue 14 · Autumn 2026",
      tagline: "Spatial web & architectural design systems for teams building enduring digital places.",
      nav: ["Platform", "Selected Work", "Docs", "Journal", "Pricing"],
      hero: {
        badge: "Release 4.2 · Parametric Grid Engine",
        headline: "Build websites with architectural clarity and calm precision.",
        subhead: "Veridian unifies responsive typographic grids, live surface materials, and versioned CSS design tokens inside one fast browser-native studio.",
        primaryCta: "Start Building Free",
        secondaryCta: "View Selected Work"
      },
      partners: [
        "Nordic Studio",
        "Atelier Kengo",
        "Helios Press",
        "Monolith Architecture",
        "Vektor Foundry",
        "Sora Collective"
      ],
      features: [
        {
          id: "01",
          icon: "grid",
          title: "Parametric Grid Systems",
          short: "Fluid typographic & spatial grids",
          body: "Compose editorial spreads, modular landing pages, and rigid Swiss columns that scale cleanly across every viewport."
        },
        {
          id: "02",
          icon: "layers",
          title: "Surface & Material Preview",
          short: "Live grain, depth, and contrast",
          body: "Inspect paper texture, optical hierarchy, and daylight contrast in real time before publishing a single line of CSS."
        },
        {
          id: "03",
          icon: "tokens",
          title: "Versioned Design Tokens",
          short: "One-click CSS & theme sync",
          body: "Export color palettes, type scales, radii, and elevation tokens straight into production repositories with zero drift."
        },
        {
          id: "04",
          icon: "critique",
          title: "Live Studio Critique",
          short: "Contextual review on real pages",
          body: "Pin art-direction notes directly onto live prototypes, interactive specimens, and client staging builds."
        }
      ],
      works: [
        {
          num: "01",
          title: "Oslo Maritime Pavilion",
          client: "Nordic Studio",
          category: "Exhibition · Web",
          year: "2026",
          summary: "Interactive architectural monograph and digital ticketing flagship for the waterfront pavilion."
        },
        {
          num: "02",
          title: "Kanso Acoustic Objects",
          client: "Kanso Audio",
          category: "Industrial · Storefront",
          year: "2026",
          summary: "Tactile product showcase pairing material close-ups with calm, high-conversion specification pages."
        },
        {
          num: "03",
          title: "Meridian Type Foundry",
          client: "Vektor Foundry",
          category: "Typography · Retail",
          year: "2025",
          summary: "Variable font specimen playground and instant studio licensing portal built on pure CSS tokens."
        },
        {
          num: "04",
          title: "Kyoto Timber Archive",
          client: "Atelier Kengo",
          category: "Culture · Editorial",
          year: "2025",
          summary: "Longform cultural index documenting 120 contemporary joinery works in bilingual print-web harmony."
        }
      ],
      testimonial: {
        quote: "Veridian replaced four disconnected tools in our studio. Every flagship site, exhibition catalog, and client prototype now ships from one coherent visual language.",
        author: "Elena Lindqvist",
        role: "Principal Creative Director, Nordic Studio"
      },
      pricing: [
        {
          name: "Studio",
          price: "$0",
          unit: "/ month",
          desc: "For independent designers and personal portfolios.",
          featured: false,
          perks: ["3 published web projects", "Core CSS token export", "Community templates"]
        },
        {
          name: "Practice",
          price: "$29",
          unit: "/ seat",
          desc: "For agencies and product teams shipping weekly.",
          featured: true,
          perks: ["Unlimited live sites", "Custom domains & Git sync", "Live critique rooms"]
        },
        {
          name: "Enterprise",
          price: "$95",
          unit: "/ seat",
          desc: "For multi-brand organizations and design systems.",
          featured: false,
          perks: ["Multi-brand token governance", "SSO & release approvals", "Dedicated design partner"]
        }
      ],
      docs: {
        version: "v4.2",
        sections: [
          { group: "Getting Started", items: ["Introduction", "Quickstart CLI", "Grid Primitives", "Theme Tokens"] },
          { group: "Architecture", items: ["Surface Effects", "Typography Scale", "Responsive Rules"] }
        ],
        code: `$ npx create-veridian@latest my-site --template=editorial\n$ cd my-site && veridian tokens pull --format=css\n✓ Synced 14 design tokens -> styles/tokens.css\n✓ Ready on http://localhost:4321 (118ms)`,
        toc: ["Overview", "Install via CLI", "Bind CSS Tokens", "Deploy Static Build"]
      },
      ctaBand: {
        title: "Ready to publish your next flagship website?",
        sub: "Join 18,000+ studios, founders, and creative engineers crafting the web with Veridian.",
        button: "Create Free Workspace"
      },
      footerCols: [
        { heading: "Platform", links: ["Grid Engine", "Material Preview", "Token Sync", "Changelog"] },
        { heading: "Resources", links: ["Documentation", "Design Essays", "Starter Kits", "Press Archive"] },
        { heading: "Studio", links: ["About Veridian", "Selected Work", "Careers", "Contact"] }
      ]
    };

    function escapeHtml(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function contrastOn(color, fallback = '#ffffff') {
      if (typeof color !== 'string') return fallback;
      const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (!m) return fallback;
      let hex = m[1];
      if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum > 0.58 ? '#0a0a0a' : '#ffffff';
    }

    let svgVisualCounter = 0;

    /* ========================================================================
       2. ADAPTIVE INLINE SVG VISUAL ENGINE (CSP-SAFE, ZERO EXTERNAL IMAGES)
       ======================================================================== */
    const Visuals = {
      brandMark(fg = '#ffffff') {
        return `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" aria-hidden="true">
          <path d="M3 4L10 16L17 4" stroke="${fg}" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter"/>
          <circle cx="10" cy="6" r="1.8" fill="${fg}"/>
        </svg>`;
      },

      icon(name, color = 'var(--w-accent)') {
        const paths = {
          grid: '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>',
          layers: '<polygon points="10 2 18 6.5 10 11 2 6.5 10 2"/><polyline points="2 10.5 10 15 18 10.5"/><polyline points="2 14.5 10 19 18 14.5"/>',
          tokens: '<circle cx="6.5" cy="6.5" r="3"/><circle cx="13.5" cy="13.5" r="3"/><line x1="9" y1="8" x2="11" y2="11"/><rect x="12" y="3.5" width="5" height="5" rx="1"/>',
          critique: '<path d="M4 4h12v8H8l-4 4V4z"/><line x1="7" y1="8" x2="13" y2="8"/>',
          arrow: '<line x1="4" y1="10" x2="16" y2="10"/><polyline points="11 5 16 10 11 15"/>',
          check: '<polyline points="4 10.5 8 14.5 16 6"/>',
          code: '<polyline points="7 6 3 10 7 14"/><polyline points="13 6 17 10 13 14"/><line x1="11" y1="4" x2="9" y2="16"/>',
          globe: '<circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3.4" ry="7.5"/><line x1="2.5" y1="10" x2="17.5" y2="10"/>'
        };
        return `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="${color}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
      },

      // 1. Browser / Product Mockup (SaaS Landing, Docs)
      browserMockup() {
        const uid = 'bm' + (++svgVisualCounter);
        return `<svg viewBox="0 0 560 320" role="img" aria-label="Veridian browser workspace preview">
          <defs>
            <linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="var(--w-accent)" stop-opacity="0.28"/>
              <stop offset="100%" stop-color="var(--w-accent2)" stop-opacity="0.06"/>
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="556" height="316" rx="8" fill="var(--w-surface)" stroke="var(--w-border)" stroke-width="1.5"/>
          <rect x="2" y="2" width="556" height="34" rx="8" fill="var(--w-surface2)"/>
          <line x1="2" y1="36" x2="558" y2="36" stroke="var(--w-border)" stroke-width="1"/>
          <circle cx="20" cy="19" r="4" fill="var(--w-border)"/>
          <circle cx="34" cy="19" r="4" fill="var(--w-border)"/>
          <circle cx="48" cy="19" r="4" fill="var(--w-accent)"/>
          <rect x="140" y="10" width="280" height="18" rx="4" fill="var(--w-bg)" stroke="var(--w-border)" stroke-width="1"/>
          <text x="280" y="22.5" text-anchor="middle" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-muted)">https://veridian.studio/canvas</text>

          <!-- Left sidebar wireframe -->
          <rect x="14" y="48" width="104" height="256" rx="4" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1"/>
          <rect x="24" y="60" width="56" height="7" rx="2" fill="var(--w-text)" opacity="0.8"/>
          <rect x="24" y="78" width="82" height="20" rx="3" fill="var(--w-accent)" opacity="0.22"/>
          <rect x="30" y="85" width="48" height="6" rx="2" fill="var(--w-accent)"/>
          <rect x="24" y="108" width="70" height="6" rx="2" fill="var(--w-muted)" opacity="0.5"/>
          <rect x="24" y="124" width="60" height="6" rx="2" fill="var(--w-muted)" opacity="0.4"/>
          <rect x="24" y="140" width="76" height="6" rx="2" fill="var(--w-muted)" opacity="0.4"/>
          <line x1="24" y1="164" x2="106" y2="164" stroke="var(--w-border)" stroke-width="1"/>
          <rect x="24" y="178" width="34" height="34" rx="4" fill="var(--w-accent)"/>
          <rect x="66" y="178" width="34" height="34" rx="4" fill="var(--w-accent2)"/>
          <rect x="24" y="222" width="80" height="6" rx="2" fill="var(--w-muted)" opacity="0.45"/>
          <rect x="24" y="236" width="54" height="6" rx="2" fill="var(--w-muted)" opacity="0.35"/>

          <!-- Main canvas preview -->
          <rect x="132" y="48" width="412" height="162" rx="6" fill="url(#${uid})" stroke="var(--w-border)" stroke-width="1"/>
          <!-- Parametric grid guides -->
          <line x1="235" y1="48" x2="235" y2="210" stroke="var(--w-border)" stroke-dasharray="3,3" stroke-width="1"/>
          <line x1="338" y1="48" x2="338" y2="210" stroke="var(--w-border)" stroke-dasharray="3,3" stroke-width="1"/>
          <line x1="441" y1="48" x2="441" y2="210" stroke="var(--w-border)" stroke-dasharray="3,3" stroke-width="1"/>
          <!-- Hero wireframe inside browser -->
          <rect x="152" y="68" width="64" height="14" rx="7" fill="var(--w-accent)" opacity="0.22"/>
          <rect x="160" y="73" width="48" height="4" rx="2" fill="var(--w-accent)"/>
          <rect x="152" y="94" width="184" height="14" rx="2" fill="var(--w-text)" opacity="0.9"/>
          <rect x="152" y="114" width="144" height="14" rx="2" fill="var(--w-text)" opacity="0.72"/>
          <rect x="152" y="140" width="166" height="6" rx="2" fill="var(--w-muted)" opacity="0.65"/>
          <rect x="152" y="152" width="128" height="6" rx="2" fill="var(--w-muted)" opacity="0.45"/>
          <rect x="152" y="170" width="82" height="22" rx="4" fill="var(--w-accent)"/>
          <rect x="242" y="170" width="70" height="22" rx="4" fill="none" stroke="var(--w-border)" stroke-width="1.2"/>
          <!-- Right geometric sculpture inside browser -->
          <circle cx="448" cy="128" r="52" fill="none" stroke="var(--w-accent)" stroke-width="1.5"/>
          <circle cx="448" cy="128" r="34" fill="var(--w-accent2)" opacity="0.24"/>
          <path d="M396 164 Q448 84 500 164" fill="none" stroke="var(--w-text)" stroke-width="1.5"/>
          <circle cx="448" cy="128" r="5" fill="var(--w-accent)"/>

          <!-- Lower feature cards row inside browser -->
          <rect x="132" y="222" width="129" height="82" rx="5" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1"/>
          <rect x="144" y="236" width="24" height="24" rx="4" fill="var(--w-accent)" opacity="0.2"/>
          <rect x="144" y="268" width="84" height="7" rx="2" fill="var(--w-text)" opacity="0.8"/>
          <rect x="144" y="282" width="100" height="5" rx="2" fill="var(--w-muted)" opacity="0.5"/>

          <rect x="273" y="222" width="129" height="82" rx="5" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1"/>
          <rect x="285" y="236" width="24" height="24" rx="4" fill="var(--w-accent2)" opacity="0.25"/>
          <rect x="285" y="268" width="88" height="7" rx="2" fill="var(--w-text)" opacity="0.8"/>
          <rect x="285" y="282" width="96" height="5" rx="2" fill="var(--w-muted)" opacity="0.5"/>

          <rect x="415" y="222" width="129" height="82" rx="5" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1"/>
          <rect x="427" y="236" width="24" height="24" rx="4" fill="var(--w-accent)" opacity="0.2"/>
          <rect x="427" y="268" width="76" height="7" rx="2" fill="var(--w-text)" opacity="0.8"/>
          <rect x="427" y="282" width="92" height="5" rx="2" fill="var(--w-muted)" opacity="0.5"/>
        </svg>`;
      },

      // 2. Editorial / Architectural Abstract Artwork
      editorialArtwork(label = 'PLATE I · PAVILION STUDY') {
        const uid = 'ed' + (++svgVisualCounter);
        return `<svg viewBox="0 0 460 280" role="img" aria-label="Editorial architectural composition">
          <defs>
            <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--w-accent)" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="var(--w-accent2)" stop-opacity="0.04"/>
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="458" height="278" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1.2"/>
          <!-- Sun / geometric orb -->
          <circle cx="316" cy="94" r="56" fill="var(--w-accent)" opacity="0.24"/>
          <circle cx="316" cy="94" r="36" fill="none" stroke="var(--w-accent)" stroke-width="1.4"/>
          <!-- Architectural arches -->
          <path d="M52 248 L52 124 A72 72 0 0 1 196 124 L196 248 Z" fill="url(#${uid})" stroke="var(--w-text)" stroke-width="1.4"/>
          <path d="M164 248 L164 152 A56 56 0 0 1 276 152 L276 248 Z" fill="var(--w-surface)" stroke="var(--w-text)" stroke-width="1.2"/>
          <rect x="276" y="136" width="128" height="112" fill="var(--w-bg)" stroke="var(--w-border)" stroke-width="1.2"/>
          <!-- Hairline perspective rules -->
          <line x1="24" y1="248" x2="436" y2="248" stroke="var(--w-text)" stroke-width="1.4"/>
          <line x1="124" y1="36" x2="124" y2="248" stroke="var(--w-border)" stroke-dasharray="3,4" stroke-width="1"/>
          <line x1="24" y1="124" x2="436" y2="124" stroke="var(--w-border)" stroke-dasharray="3,4" stroke-width="1"/>
          <!-- Window louvers -->
          <line x1="296" y1="158" x2="384" y2="158" stroke="var(--w-accent)" stroke-width="2"/>
          <line x1="296" y1="176" x2="384" y2="176" stroke="var(--w-border)" stroke-width="1.2"/>
          <line x1="296" y1="194" x2="384" y2="194" stroke="var(--w-border)" stroke-width="1.2"/>
          <line x1="296" y1="212" x2="360" y2="212" stroke="var(--w-accent2)" stroke-width="2"/>
          <text x="24" y="26" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-muted)" letter-spacing="1.4">${escapeHtml(label)}</text>
          <text x="436" y="26" text-anchor="end" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-accent)">16 : 10</text>
        </svg>`;
      },

      // 3. Architectural CAD / Blueprint Schematic
      architecturalSchematic() {
        return `<svg viewBox="0 0 560 260" role="img" aria-label="Architectural spatial elevation schematic">
          <!-- Outer datum frame -->
          <rect x="14" y="14" width="532" height="232" fill="none" stroke="var(--w-border)" stroke-width="1"/>
          <!-- Dimension lines -->
          <line x1="56" y1="34" x2="504" y2="34" stroke="var(--w-accent)" stroke-width="1"/>
          <line x1="56" y1="28" x2="56" y2="40" stroke="var(--w-accent)" stroke-width="1.2"/>
          <line x1="504" y1="28" x2="504" y2="40" stroke="var(--w-accent)" stroke-width="1.2"/>
          <text x="280" y="29" text-anchor="middle" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-accent)">1280 PX · 12-COL MODULAR GRID</text>

          <!-- Elevation wireframe structure -->
          <rect x="56" y="56" width="212" height="156" fill="none" stroke="var(--w-text)" stroke-width="1.6"/>
          <line x1="56" y1="96" x2="268" y2="96" stroke="var(--w-border)" stroke-width="1"/>
          <line x1="162" y1="56" x2="162" y2="212" stroke="var(--w-border)" stroke-dasharray="4,3" stroke-width="1"/>
          <path d="M84 212 L84 134 A40 40 0 0 1 164 134 L164 212" fill="none" stroke="var(--w-accent)" stroke-width="1.6"/>
          <circle cx="216" cy="154" r="28" fill="none" stroke="var(--w-accent2)" stroke-width="1.4"/>
          <line x1="184" y1="154" x2="248" y2="154" stroke="var(--w-accent2)" stroke-width="0.9"/>
          <line x1="216" y1="122" x2="216" y2="186" stroke="var(--w-accent2)" stroke-width="0.9"/>

          <!-- Right section elevation -->
          <rect x="292" y="56" width="212" height="156" fill="none" stroke="var(--w-text)" stroke-width="1.6"/>
          <polygon points="316,192 398,86 480,192" fill="none" stroke="var(--w-accent)" stroke-width="1.6"/>
          <line x1="398" y1="70" x2="398" y2="204" stroke="var(--w-muted)" stroke-dasharray="3,3" stroke-width="1"/>
          <circle cx="398" cy="148" r="18" fill="none" stroke="var(--w-text)" stroke-width="1.2"/>
          <circle cx="398" cy="148" r="4" fill="var(--w-accent)"/>

          <!-- Crosshair markers & callouts -->
          <text x="64" y="232" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-muted)">SEC A-A · HERO VIEWPORT</text>
          <text x="298" y="232" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-muted)">SEC B-B · OPTICAL BALANCE</text>
          <text x="504" y="232" text-anchor="end" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-accent)">TOL ±0.5PX</text>
        </svg>`;
      },

      // 4. Layered Isometric Showcase (AI Slop, Bento)
      isometricShowcase() {
        const uid = 'iso' + (++svgVisualCounter);
        return `<svg viewBox="0 0 520 260" role="img" aria-label="Layered spatial interface cards">
          <defs>
            <linearGradient id="${uid}" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="var(--w-accent)" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="var(--w-accent2)" stop-opacity="0.18"/>
            </linearGradient>
          </defs>
          <!-- Ambient ring -->
          <ellipse cx="260" cy="138" rx="205" ry="92" fill="none" stroke="var(--w-border)" stroke-dasharray="4,5" stroke-width="1.2"/>
          <!-- Back card -->
          <rect x="44" y="34" width="210" height="148" rx="12" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1.2"/>
          <rect x="62" y="54" width="76" height="8" rx="4" fill="var(--w-accent2)"/>
          <rect x="62" y="74" width="150" height="6" rx="3" fill="var(--w-muted)" opacity="0.5"/>
          <rect x="62" y="88" width="124" height="6" rx="3" fill="var(--w-muted)" opacity="0.35"/>
          <rect x="62" y="114" width="164" height="48" rx="6" fill="url(#${uid})"/>

          <!-- Front hero card -->
          <rect x="196" y="64" width="276" height="168" rx="14" fill="var(--w-surface)" stroke="var(--w-accent)" stroke-width="1.8"/>
          <circle cx="222" cy="88" r="10" fill="var(--w-accent)"/>
          <rect x="242" y="82" width="112" height="10" rx="4" fill="var(--w-text)"/>
          <rect x="214" y="112" width="238" height="72" rx="8" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1"/>
          <path d="M228 168 C264 118, 304 172, 344 134 C378 102, 412 146, 438 124" fill="none" stroke="var(--w-accent)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="344" cy="134" r="5" fill="var(--w-accent2)"/>
          <circle cx="438" cy="124" r="5" fill="var(--w-accent)"/>
          <rect x="214" y="196" width="78" height="20" rx="10" fill="var(--w-accent)"/>
          <rect x="302" y="196" width="72" height="20" rx="10" fill="none" stroke="var(--w-border)" stroke-width="1.2"/>
        </svg>`;
      },

      // 5. Retro 1990s Vector Globe & Window Illustration
      retroWindowArt() {
        return `<svg viewBox="0 0 210 150" role="img" aria-label="Retro desktop wireframe globe">
          <rect x="2" y="2" width="206" height="146" fill="var(--w-bg)" stroke="var(--w-border)" stroke-width="1.5"/>
          <circle cx="105" cy="72" r="46" fill="none" stroke="var(--w-accent)" stroke-width="2"/>
          <ellipse cx="105" cy="72" rx="24" ry="46" fill="none" stroke="var(--w-text)" stroke-width="1.2"/>
          <ellipse cx="105" cy="72" rx="46" ry="18" fill="none" stroke="var(--w-text)" stroke-width="1.2"/>
          <line x1="59" y1="72" x2="151" y2="72" stroke="var(--w-accent2)" stroke-width="1.4"/>
          <line x1="105" y1="26" x2="105" y2="118" stroke="var(--w-accent2)" stroke-width="1.4"/>
          <text x="105" y="136" text-anchor="middle" font-size="10" font-family="var(--w-font-mono)" fill="var(--w-text)">WORLD WIDE STUDIO · 1996</text>
        </svg>`;
      },

      // 6. Terminal Web Topology Diagram
      terminalDiagram() {
        return `<svg viewBox="0 0 460 150" role="img" aria-label="Veridian CLI pipeline diagram">
          <rect x="8" y="42" width="96" height="58" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1.4"/>
          <text x="56" y="67" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--w-font-mono)" fill="var(--w-accent)">01 GRID</text>
          <text x="56" y="84" text-anchor="middle" font-size="9" font-family="var(--w-font-mono)" fill="var(--w-muted)">layout.json</text>

          <line x1="104" y1="71" x2="132" y2="71" stroke="var(--w-accent)" stroke-width="1.6"/>
          <polygon points="132,67 140,71 132,75" fill="var(--w-accent)"/>

          <rect x="142" y="42" width="106" height="58" fill="var(--w-surface2)" stroke="var(--w-accent)" stroke-width="1.6"/>
          <text x="195" y="67" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--w-font-mono)" fill="var(--w-text)">02 TOKENS</text>
          <text x="195" y="84" text-anchor="middle" font-size="9" font-family="var(--w-font-mono)" fill="var(--w-muted)">--w-* vars</text>

          <line x1="248" y1="71" x2="276" y2="71" stroke="var(--w-accent)" stroke-width="1.6"/>
          <polygon points="276,67 284,71 276,75" fill="var(--w-accent)"/>

          <rect x="286" y="42" width="166" height="58" fill="var(--w-surface2)" stroke="var(--w-border)" stroke-width="1.4"/>
          <text x="369" y="67" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--w-font-mono)" fill="var(--w-accent2)">03 STATIC EDGE</text>
          <text x="369" y="84" text-anchor="middle" font-size="9" font-family="var(--w-font-mono)" fill="var(--w-muted)">veridian.studio · 14ms</text>

          <text x="8" y="128" font-size="9.5" font-family="var(--w-font-mono)" fill="var(--w-muted)">STATUS: ZERO RUNTIME BLOAT · PURE HTML + CSS TOKENS</text>
        </svg>`;
      },

      // 7. Distinct Project Thumbnails for Portfolio & Agency Grids
      projectThumb(idx = 0) {
        const variants = [
          `<svg viewBox="0 0 280 150" role="img" aria-label="Oslo Maritime Pavilion preview">
            <rect x="1" y="1" width="278" height="148" fill="var(--w-surface2)" stroke="var(--w-border)"/>
            <path d="M36 124 L36 66 A54 54 0 0 1 144 66 L144 124 Z" fill="var(--w-accent)" opacity="0.24" stroke="var(--w-text)" stroke-width="1.3"/>
            <line x1="20" y1="124" x2="260" y2="124" stroke="var(--w-text)" stroke-width="1.4"/>
            <circle cx="212" cy="54" r="24" fill="none" stroke="var(--w-accent)" stroke-width="1.6"/>
            <rect x="172" y="92" width="76" height="32" fill="var(--w-surface)" stroke="var(--w-border)"/>
          </svg>`,
          `<svg viewBox="0 0 280 150" role="img" aria-label="Kanso Acoustic Objects preview">
            <rect x="1" y="1" width="278" height="148" fill="var(--w-surface2)" stroke="var(--w-border)"/>
            <circle cx="102" cy="75" r="44" fill="var(--w-surface)" stroke="var(--w-text)" stroke-width="1.4"/>
            <circle cx="102" cy="75" r="24" fill="var(--w-accent)" opacity="0.28"/>
            <circle cx="102" cy="75" r="7" fill="var(--w-accent)"/>
            <rect x="168" y="36" width="84" height="78" rx="4" fill="none" stroke="var(--w-border)" stroke-width="1.4"/>
            <line x1="180" y1="56" x2="240" y2="56" stroke="var(--w-accent2)" stroke-width="2"/>
            <line x1="180" y1="74" x2="240" y2="74" stroke="var(--w-border)" stroke-width="1.4"/>
            <line x1="180" y1="92" x2="224" y2="92" stroke="var(--w-border)" stroke-width="1.4"/>
          </svg>`,
          `<svg viewBox="0 0 280 150" role="img" aria-label="Meridian Type Foundry preview">
            <rect x="1" y="1" width="278" height="148" fill="var(--w-surface2)" stroke="var(--w-border)"/>
            <text x="28" y="102" font-size="76" font-weight="800" font-family="var(--w-font-head)" fill="var(--w-text)">Aa</text>
            <line x1="20" y1="104" x2="260" y2="104" stroke="var(--w-accent)" stroke-dasharray="3,3" stroke-width="1.2"/>
            <rect x="168" y="34" width="84" height="12" fill="var(--w-accent)" opacity="0.28"/>
            <rect x="168" y="56" width="64" height="6" fill="var(--w-muted)"/>
            <rect x="168" y="70" width="76" height="6" fill="var(--w-muted)" opacity="0.6"/>
          </svg>`,
          `<svg viewBox="0 0 280 150" role="img" aria-label="Kyoto Timber Archive preview">
            <rect x="1" y="1" width="278" height="148" fill="var(--w-surface2)" stroke="var(--w-border)"/>
            <rect x="34" y="26" width="212" height="98" fill="none" stroke="var(--w-text)" stroke-width="1.3"/>
            <line x1="104" y1="26" x2="104" y2="124" stroke="var(--w-border)" stroke-width="1.2"/>
            <line x1="176" y1="26" x2="176" y2="124" stroke="var(--w-border)" stroke-width="1.2"/>
            <line x1="34" y1="75" x2="246" y2="75" stroke="var(--w-accent)" stroke-width="1.6"/>
            <rect x="114" y="36" width="52" height="30" fill="var(--w-accent)" opacity="0.26"/>
          </svg>`
        ];
        return variants[idx % variants.length];
      }
    };

    /* ========================================================================
       3. SHARED WEBSITE FRAGMENT BUILDERS
       ======================================================================== */
    function renderStandardNav(p, extraRight = '') {
      const t = p.theme;
      const onAccent = contrastOn(t.accent, '#ffffff');
      return `
        <nav class="w-nav" aria-label="Primary website navigation">
          <span class="w-brand">
            <span class="w-brand-mark">${Visuals.brandMark(onAccent)}</span>
            <span>${SITE_DATA.brand}</span>
          </span>
          <div class="w-nav-links">
            ${SITE_DATA.nav.map(item => `<span>${escapeHtml(item)}</span>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${extraRight}
            <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.hero.primaryCta}</span>
          </div>
        </nav>`;
    }

    function renderStandardFooter() {
      return `
        <footer class="w-footer">
          <div>
            <div class="w-brand" style="margin-bottom:6px;">${SITE_DATA.brand}</div>
            <div style="max-width:260px;line-height:1.5;">${SITE_DATA.tagline}</div>
            <div class="mono" style="margin-top:8px;font-size:11px;">© 2026 ${SITE_DATA.brand} Studio · ${SITE_DATA.domain}</div>
          </div>
          ${SITE_DATA.footerCols.map(col => `
            <div class="w-footer-col">
              <strong>${col.heading}</strong>
              ${col.links.map(l => `<div>${l}</div>`).join('')}
            </div>`).join('')}
        </footer>`;
    }

    /* ========================================================================
       4. ALL 14 DISTINCT WEBSITE LAYOUT ARCHETYPES
       ======================================================================== */
    const Layouts = {
      /* 1. SAAS LANDING */
      'saas-landing'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-saas-landing">
          ${renderStandardNav(p, `<span class="w-btn w-btn-ghost">Sign In</span>`)}

          <section class="saas-hero">
            <div>
              <span class="w-pill">${SITE_DATA.hero.badge}</span>
              <h1 class="saas-headline head-font">${SITE_DATA.hero.headline}</h1>
              <p style="font-size:15px;line-height:1.6;color:${t.muted};margin:0 0 18px;max-width:520px;">${SITE_DATA.hero.subhead}</p>
              <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
                <span class="w-btn w-btn-primary" style="color:${onAccent};padding:11px 18px;">${SITE_DATA.hero.primaryCta} →</span>
                <span class="w-btn w-btn-ghost" style="padding:11px 18px;">${SITE_DATA.hero.secondaryCta}</span>
              </div>
              <div class="mono" style="font-size:11px;color:${t.muted};margin-top:12px;">No credit card required · Static CSS export · 18,000+ studios</div>
            </div>
            <div class="svg-wrap">${Visuals.browserMockup()}</div>
          </section>

          <div class="w-trust-bar">
            <span style="font-size:11px;">Trusted by independent studios</span>
            ${SITE_DATA.partners.map(name => `<span>${name}</span>`).join('')}
          </div>

          <section class="saas-feature-grid">
            ${SITE_DATA.features.map(f => `
              <div class="saas-card">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
                  <span>${Visuals.icon(f.icon, t.accent)}</span>
                  <span class="mono" style="font-size:11px;color:${t.muted};">${f.id}</span>
                </div>
                <div class="head-font" style="font-size:15px;font-weight:700;margin-bottom:5px;">${f.title}</div>
                <div style="font-size:12.5px;line-height:1.5;color:${t.muted};">${f.body}</div>
              </div>`).join('')}
          </section>

          <section class="saas-bottom-grid">
            <div class="saas-card" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div>
                <div class="mono" style="font-size:11px;color:${t.accent};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px;">Customer Story</div>
                <blockquote class="w-quote" style="font-size:14.5px;line-height:1.55;margin-bottom:14px;">“${SITE_DATA.testimonial.quote}”</blockquote>
              </div>
              <div>
                <div style="font-weight:700;font-size:13px;">${SITE_DATA.testimonial.author}</div>
                <div style="font-size:12px;color:${t.muted};">${SITE_DATA.testimonial.role}</div>
              </div>
            </div>

            <div class="saas-pricing-row">
              ${SITE_DATA.pricing.map(plan => `
                <div class="saas-plan ${plan.featured ? 'featured' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong class="head-font" style="font-size:14px;">${plan.name}</strong>
                    ${plan.featured ? `<span class="mono" style="font-size:10px;color:${t.accent};font-weight:700;">POPULAR</span>` : ''}
                  </div>
                  <div class="tabular" style="font-size:24px;font-weight:800;margin:2px 0;">${plan.price} <span style="font-size:11.5px;font-weight:400;color:${t.muted};">${plan.unit}</span></div>
                  <div style="font-size:12px;color:${t.muted};line-height:1.4;margin-bottom:6px;">${plan.desc}</div>
                  <div style="font-size:11.5px;display:flex;flex-direction:column;gap:4px;margin-top:auto;">
                    ${plan.perks.map(pk => `<div style="display:flex;align-items:center;gap:5px;">${Visuals.icon('check', t.accent)}<span>${pk}</span></div>`).join('')}
                  </div>
                </div>`).join('')}
            </div>
          </section>

          ${renderStandardFooter()}
        </div>`;
      },

      /* 2. EDITORIAL */
      'editorial'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-editorial">
          <nav class="w-nav">
            <span class="w-brand" style="font-size:18px;letter-spacing:0.04em;text-transform:uppercase;">${SITE_DATA.brand} Journal</span>
            <div class="w-nav-links">
              <span>Essays</span><span>Architecture</span><span>Monographs</span><span>Practice</span>
            </div>
            <span class="mono" style="font-size:11px;color:${t.muted};">${SITE_DATA.edition}</span>
          </nav>

          <section class="ed-hero">
            <div>
              <div class="mono" style="font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:${t.accent};margin-bottom:10px;">Feature Essay · Web Architecture</div>
              <h1 class="head-font" style="font-size:clamp(32px,4vw,48px);font-weight:600;line-height:1.08;margin:0 0 14px;">${SITE_DATA.hero.headline}</h1>
              <p style="font-size:16.5px;color:${t.muted};margin:0 0 18px;max-width:560px;">${SITE_DATA.hero.subhead}</p>
              <div style="display:flex;gap:12px;align-items:center;">
                <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.hero.primaryCta}</span>
                <span style="font-size:13px;color:${t.muted};text-decoration:underline;">Read the 4.2 Manifesto</span>
              </div>
            </div>
            <div>
              <div class="svg-wrap">${Visuals.editorialArtwork('FIG. 01 · SPATIAL PROPORTION')}</div>
              <div style="font-size:12px;color:${t.muted};margin-top:8px;">Plate I — Daylight grid proportions rendered natively with pure CSS tokens.</div>
            </div>
          </section>

          <section class="ed-body-grid">
            <div>
              <div class="ed-essay-grid">
                ${SITE_DATA.features.map(f => `
                  <div>
                    <div class="mono" style="font-size:11px;color:${t.accent};margin-bottom:4px;">SECTION ${f.id}</div>
                    <h2 class="head-font" style="font-size:18px;font-weight:600;margin:0 0 6px;">${f.title}</h2>
                    <p style="font-size:13.5px;color:${t.muted};margin:0;">${f.body}</p>
                  </div>`).join('')}
              </div>

              <div style="border-top:1px solid ${t.border};padding-top:14px;">
                <div class="mono" style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:${t.muted};margin-bottom:6px;">Recent Publications & Sites</div>
                ${SITE_DATA.works.map(w => `
                  <div class="ed-story-row">
                    <div>
                      <strong class="head-font" style="font-size:15px;">${w.title}</strong>
                      <span style="font-size:13px;color:${t.muted};margin-left:8px;">${w.summary}</span>
                    </div>
                    <span class="mono" style="font-size:11px;color:${t.muted};white-space:nowrap;">${w.year}</span>
                  </div>`).join('')}
              </div>
            </div>

            <aside>
              <div class="mono" style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${t.muted};margin-bottom:10px;">Marginalia & Endorsement</div>
              <div class="ed-margin-note">
                <strong style="color:${t.text};">On Restraint.</strong> “${SITE_DATA.testimonial.quote}” — <em>${SITE_DATA.testimonial.author}</em>, ${SITE_DATA.testimonial.role}.
              </div>
              <div class="ed-margin-note">
                <strong style="color:${t.text};">Edition Access.</strong> Independent studios start free on the Studio tier; full studio practices run at $29/seat.
              </div>
              <div style="border:1px solid ${t.border};background:${t.surface};padding:14px;border-radius:${t.radius};">
                <div class="head-font" style="font-size:15px;font-weight:600;margin-bottom:4px;">${SITE_DATA.ctaBand.title}</div>
                <div style="font-size:12.5px;color:${t.muted};margin-bottom:10px;">${SITE_DATA.ctaBand.sub}</div>
                <span class="w-btn w-btn-primary" style="color:${onAccent};width:100%;">${SITE_DATA.ctaBand.button}</span>
              </div>
            </aside>
          </section>

          ${renderStandardFooter()}
        </div>`;
      },

      /* 3. AGENCY SPLIT */
      'agency-split'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-agency-split">
          ${renderStandardNav(p, `<span class="mono" style="font-size:11px;color:${t.muted};">OSLO · TOKYO · NYC</span>`)}

          <section class="ag-split-hero">
            <div class="ag-hero-left">
              <div>
                <div class="mono" style="font-size:11px;color:${t.accent};text-transform:uppercase;letter-spacing:0.1em;margin-bottom:12px;">Digital Architecture & Brand Practice</div>
                <h1 class="head-font" style="font-size:clamp(32px,3.8vw,46px);line-height:1.04;letter-spacing:-0.03em;margin:0 0 14px;">${SITE_DATA.hero.headline}</h1>
                <p style="font-size:14.5px;line-height:1.6;color:${t.muted};margin:0 0 20px;">${SITE_DATA.hero.subhead}</p>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding-top:16px;border-top:1px solid ${t.border};">
                <div style="display:flex;gap:10px;">
                  <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.hero.primaryCta} →</span>
                  <span class="w-btn w-btn-ghost">${SITE_DATA.hero.secondaryCta}</span>
                </div>
                <span class="mono" style="font-size:11px;color:${t.muted};">AVAILABLE Q4 2026</span>
              </div>
            </div>

            <div class="ag-hero-right">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <span class="mono" style="font-size:11px;color:${t.accent};">FEATURED FLAGSHIP · 01</span>
                <span class="mono" style="font-size:11px;color:${t.muted};">OSLO MARITIME PAVILION</span>
              </div>
              <div class="svg-wrap">${Visuals.editorialArtwork('CASE STUDY 01 · OSLO')}</div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:12.5px;">
                <strong>${SITE_DATA.works[0].title}</strong>
                <span style="color:${t.muted};">${SITE_DATA.works[0].category} · ${SITE_DATA.works[0].year}</span>
              </div>
            </div>
          </section>

          <div class="w-trust-bar">
            <span>Selected Partners</span>
            ${SITE_DATA.partners.map(name => `<span>${name}</span>`).join('')}
          </div>

          <section class="ag-works-grid">
            ${SITE_DATA.works.map((w, i) => `
              <div class="ag-work-card">
                <div class="svg-wrap">${Visuals.projectThumb(i)}</div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;">
                  <strong class="head-font" style="font-size:14px;">${w.title}</strong>
                  <span class="mono" style="font-size:11px;color:${t.accent};">${w.year}</span>
                </div>
                <div style="font-size:12px;color:${t.muted};line-height:1.45;">${w.summary}</div>
              </div>`).join('')}
          </section>

          <section style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;padding:18px 20px;background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};">
            <div style="max-width:680px;">
              <div style="font-size:14.5px;font-style:italic;margin-bottom:4px;">“${SITE_DATA.testimonial.quote}”</div>
              <div class="mono" style="font-size:11px;color:${t.muted};">${SITE_DATA.testimonial.author} — ${SITE_DATA.testimonial.role}</div>
            </div>
            <span class="w-btn w-btn-primary" style="color:${onAccent};">Start a Commission →</span>
          </section>

          ${renderStandardFooter()}
        </div>`;
      },

      /* 4. BENTO */
      'bento'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-bento">
          ${renderStandardNav(p)}

          <div class="bento-grid">
            <div class="bento-tile bento-span-2">
              <div>
                <span class="w-pill">${SITE_DATA.hero.badge}</span>
                <h1 class="head-font" style="font-size:clamp(28px,3.2vw,38px);line-height:1.08;letter-spacing:-0.03em;margin:12px 0 10px;">${SITE_DATA.hero.headline}</h1>
                <p style="font-size:14px;color:${t.muted};line-height:1.55;margin:0 0 16px;">${SITE_DATA.hero.subhead}</p>
              </div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.hero.primaryCta}</span>
                <span class="w-btn w-btn-ghost">${SITE_DATA.hero.secondaryCta}</span>
              </div>
            </div>

            <div class="bento-tile bento-tile-alt bento-span-2">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span class="mono" style="font-size:11px;color:${t.accent};font-weight:700;">LIVE SPATIAL CANVAS</span>
                <span class="mono" style="font-size:11px;color:${t.muted};">veridian.studio</span>
              </div>
              <div class="svg-wrap">${Visuals.isometricShowcase()}</div>
            </div>

            ${SITE_DATA.features.map(f => `
              <div class="bento-tile">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                  <span>${Visuals.icon(f.icon, t.accent)}</span>
                  <span class="mono" style="font-size:11px;color:${t.muted};">${f.id}</span>
                </div>
                <div>
                  <div class="head-font" style="font-size:14.5px;font-weight:700;margin-bottom:4px;">${f.title}</div>
                  <div style="font-size:12.5px;color:${t.muted};line-height:1.45;">${f.body}</div>
                </div>
              </div>`).join('')}

            <div class="bento-tile bento-span-2">
              <div class="mono" style="font-size:11px;color:${t.accent};margin-bottom:8px;">STUDIO ENDORSEMENT</div>
              <div style="font-size:14.5px;line-height:1.55;margin-bottom:10px;">“${SITE_DATA.testimonial.quote}”</div>
              <div style="font-size:12px;color:${t.muted};"><strong style="color:${t.text};">${SITE_DATA.testimonial.author}</strong> · ${SITE_DATA.testimonial.role}</div>
            </div>

            <div class="bento-tile bento-tile-alt bento-span-2" style="flex-direction:row;align-items:center;gap:16px;">
              <div>
                <div class="mono" style="font-size:11px;color:${t.muted};margin-bottom:4px;">SIMPLE PRICING</div>
                <div class="head-font" style="font-size:18px;font-weight:800;margin-bottom:4px;">Free for studios. $29/seat for teams.</div>
                <div style="font-size:12.5px;color:${t.muted};">Publish unlimited static sites with full CSS token ownership.</div>
              </div>
              <span class="w-btn w-btn-primary" style="color:${onAccent};flex-shrink:0;">${SITE_DATA.ctaBand.button} →</span>
            </div>
          </div>

          ${renderStandardFooter()}
        </div>`;
      },

      /* 5. BRUTALIST */
      'brutalist'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-brutalist">
          <div class="brut-bar" style="color:${onAccent};">
            <span>■ ${SITE_DATA.brand.toUpperCase()} — WEB ARCHITECTURE PLATFORM</span>
            <span class="mono" style="font-size:12px;">[ ${SITE_DATA.nav.slice(0, 4).join(' / ').toUpperCase()} ]</span>
          </div>

          <div class="brut-grid-2">
            <div class="brut-box">
              <span class="brut-tag" style="color:${onAccent};">01 / RELEASE 4.2</span>
              <h1 class="head-font" style="font-size:clamp(32px,4.2vw,50px);font-weight:900;line-height:0.96;text-transform:uppercase;margin:12px 0;">${SITE_DATA.hero.headline}</h1>
              <p style="font-size:14.5px;line-height:1.5;margin:0 0 18px;">${SITE_DATA.hero.subhead}</p>
              <div style="display:flex;gap:12px;flex-wrap:wrap;">
                <span class="w-btn w-btn-primary" style="color:${onAccent};border:3px solid ${t.border};box-shadow:4px 4px 0 ${t.border};text-transform:uppercase;font-weight:900;">${SITE_DATA.hero.primaryCta} ↗</span>
                <span class="w-btn" style="border:3px solid ${t.border};box-shadow:4px 4px 0 ${t.border};text-transform:uppercase;font-weight:800;">${SITE_DATA.hero.secondaryCta}</span>
              </div>
            </div>

            <div class="brut-box" style="display:flex;flex-direction:column;justify-content:space-between;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <span class="brut-tag" style="color:${onAccent};">02 / LIVE SPECIMEN</span>
                <span class="mono" style="font-size:11px;font-weight:700;">RAW GRID MODE</span>
              </div>
              <div class="svg-wrap">${Visuals.browserMockup()}</div>
            </div>
          </div>

          <div class="brut-grid-3">
            ${SITE_DATA.features.slice(0, 3).map(f => `
              <div class="brut-box" style="margin-bottom:16px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <span class="brut-tag" style="color:${onAccent};">${f.id}</span>
                  <span>${Visuals.icon(f.icon, t.text)}</span>
                </div>
                <div class="head-font" style="font-size:16px;font-weight:900;text-transform:uppercase;margin-bottom:6px;">${f.title}</div>
                <div style="font-size:13px;line-height:1.45;">${f.body}</div>
              </div>`).join('')}
          </div>

          <div class="brut-box" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;margin-bottom:0;">
            <div style="max-width:740px;">
              <span class="brut-tag" style="color:${onAccent};margin-bottom:6px;">QUOTE</span>
              <div style="font-size:15px;font-weight:700;margin-top:4px;">“${SITE_DATA.testimonial.quote}”</div>
              <div class="mono" style="font-size:11.5px;margin-top:4px;">— ${SITE_DATA.testimonial.author.toUpperCase()}, ${SITE_DATA.testimonial.role.toUpperCase()}</div>
            </div>
            <div class="mono" style="font-size:12px;font-weight:800;text-align:right;">
              STUDIO: $0 · PRACTICE: $29<br/>
              © 2026 ${SITE_DATA.brand.toUpperCase()}
            </div>
          </div>
        </div>`;
      },

      /* 6. DOCS PORTAL */
      'docs-portal'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-docs-portal">
          <div class="docs-topbar">
            <div style="display:flex;align-items:center;gap:12px;">
              <span class="w-brand">
                <span class="w-brand-mark">${Visuals.brandMark(onAccent)}</span>
                <span>${SITE_DATA.brand} Docs</span>
              </span>
              <span class="w-pill mono">${SITE_DATA.docs.version}</span>
              <div class="w-nav-links" style="margin-left:8px;">
                <span>Guides</span><span>Tokens</span><span>Components</span><span>CLI</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="docs-search-pill"><span>Search documentation…</span><span>⌘K</span></span>
              <span class="w-btn w-btn-primary" style="color:${onAccent};padding:6px 12px;">Get Started</span>
            </div>
          </div>

          <div class="docs-shell">
            <aside class="docs-sidebar">
              ${SITE_DATA.docs.sections.map((sec, sIdx) => `
                <div style="margin-bottom:14px;">
                  <div class="mono" style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:${t.muted};margin-bottom:6px;font-weight:700;">${sec.group}</div>
                  ${sec.items.map((item, iIdx) => `<div class="docs-nav-item ${sIdx === 0 && iIdx === 1 ? 'active' : ''}">${item}</div>`).join('')}
                </div>`).join('')}
            </aside>

            <article style="min-width:0;">
              <div class="mono" style="font-size:11px;color:${t.accent};margin-bottom:6px;">Getting Started / Quickstart CLI</div>
              <h1 class="head-font" style="font-size:30px;font-weight:800;letter-spacing:-0.02em;margin:0 0 8px;">Build with Veridian Design Systems</h1>
              <p style="font-size:14.5px;color:${t.muted};line-height:1.6;margin:0 0 12px;">${SITE_DATA.hero.subhead}</p>

              <div class="docs-callout">
                <strong style="color:${t.accent};">Zero-runtime CSS architecture:</strong> Every Veridian site compiles down to semantic HTML and standard <code>--w-*</code> custom properties.
              </div>

              <pre class="docs-code"><code>${escapeHtml(SITE_DATA.docs.code)}</code></pre>

              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0;">
                ${SITE_DATA.features.slice(0, 4).map(f => `
                  <div style="background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:12px 14px;">
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                      ${Visuals.icon(f.icon, t.accent)}
                      <strong class="head-font" style="font-size:13.5px;">${f.title}</strong>
                    </div>
                    <div style="font-size:12px;color:${t.muted};line-height:1.45;">${f.body}</div>
                  </div>`).join('')}
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;border-top:1px solid ${t.border};font-size:12px;color:${t.muted};">
                <span>← Introduction</span>
                <span style="color:${t.accent};font-weight:600;">Next: Grid Primitives →</span>
              </div>
            </article>

            <aside class="docs-toc">
              <div class="mono" style="font-size:10.5px;text-transform:uppercase;letter-spacing:0.08em;color:${t.text};font-weight:700;margin-bottom:8px;">On This Page</div>
              ${SITE_DATA.docs.toc.map((h, i) => `<div style="padding:4px 0;color:${i === 1 ? t.accent : t.muted};font-weight:${i === 1 ? '600' : '400'};">${h}</div>`).join('')}
              <div style="margin-top:16px;padding-top:12px;border-top:1px solid ${t.border};">
                <div style="font-size:11.5px;color:${t.text};font-weight:600;margin-bottom:4px;">Need help?</div>
                <div style="font-size:11.5px;line-height:1.45;">Explore starter kits or join the studio forum.</div>
              </div>
            </aside>
          </div>
        </div>`;
      },

      /* 7. MINIMAL PORTFOLIO */
      'minimal-portfolio'(p) {
        const t = p.theme;
        return `
        <div class="arch-minimal-portfolio">
          <nav class="w-nav" style="border-bottom-color:${t.border};">
            <span class="w-brand" style="font-weight:600;letter-spacing:0.01em;">${SITE_DATA.brand} — Studio</span>
            <div class="w-nav-links">
              <span>Work</span><span>Index</span><span>Info</span>
            </div>
            <span class="mono" style="font-size:11px;color:${t.accent};">● Open for Commissions</span>
          </nav>

          <section class="mp-intro">
            <h1 class="head-font" style="font-size:clamp(30px,3.8vw,46px);font-weight:500;line-height:1.14;letter-spacing:-0.025em;margin:0 0 12px;">${SITE_DATA.hero.headline}</h1>
            <p style="font-size:15.5px;color:${t.muted};line-height:1.6;margin:0;">${SITE_DATA.hero.subhead}</p>
          </section>

          <section class="mp-gallery">
            ${SITE_DATA.works.slice(0, 3).map((w, i) => `
              <article class="mp-piece">
                <div class="mp-frame">
                  <div class="svg-wrap">${Visuals.projectThumb(i)}</div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:baseline;">
                  <strong class="head-font" style="font-size:15px;font-weight:600;">${w.title}</strong>
                  <span class="mono" style="font-size:11px;color:${t.muted};">${w.year}</span>
                </div>
                <div style="font-size:12.5px;color:${t.muted};line-height:1.45;">${w.summary}</div>
              </article>`).join('')}
          </section>

          <section class="mp-bottom">
            <div>
              <div class="mono" style="font-size:11px;color:${t.muted};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Practice Note</div>
              <p style="font-size:14.5px;line-height:1.6;margin:0 0 10px;">“${SITE_DATA.testimonial.quote}”</p>
              <div style="font-size:12.5px;color:${t.muted};">${SITE_DATA.testimonial.author}, ${SITE_DATA.testimonial.role}</div>
            </div>
            <div>
              <div class="mono" style="font-size:11px;color:${t.muted};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Selected Clients</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;font-size:13px;">
                ${SITE_DATA.partners.map(name => `<div>${name}</div>`).join('')}
              </div>
              <div style="margin-top:14px;font-size:12.5px;color:${t.accent};">hello@${SITE_DATA.domain} →</div>
            </div>
          </section>
        </div>`;
      },

      /* 8. SWISS GRID */
      'swiss-grid'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-swiss-grid">
          <div style="display:flex;justify-content:space-between;align-items:baseline;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;">
            <span>01 / ${SITE_DATA.brand}</span>
            <span>${SITE_DATA.nav.join(' · ')}</span>
            <span class="mono">ZÜRICH / 2026</span>
          </div>
          <div class="swiss-rule-heavy"></div>

          <section class="swiss-hero">
            <h1 class="swiss-giant head-font">${SITE_DATA.brand.toUpperCase()}<br/><span style="color:${t.accent};">SYSTEM 04</span></h1>
            <div>
              <p style="font-size:15px;line-height:1.5;margin:0 0 14px;font-weight:500;">${SITE_DATA.hero.subhead}</p>
              <div style="display:flex;gap:10px;align-items:center;">
                <span class="w-btn w-btn-primary" style="color:${onAccent};text-transform:uppercase;letter-spacing:0.04em;">${SITE_DATA.hero.primaryCta}</span>
                <span class="w-btn w-btn-ghost" style="text-transform:uppercase;letter-spacing:0.04em;">Index ↗</span>
              </div>
            </div>
          </section>

          <div class="swiss-rule-thin"></div>

          <section class="swiss-cols">
            ${SITE_DATA.features.slice(0, 3).map(f => `
              <div>
                <div class="head-font" style="font-size:34px;font-weight:900;line-height:1;color:${t.accent};margin-bottom:6px;">${f.id}</div>
                <div class="head-font" style="font-size:16px;font-weight:800;text-transform:uppercase;margin-bottom:5px;">${f.title}</div>
                <div style="font-size:13px;color:${t.muted};line-height:1.5;">${f.body}</div>
              </div>`).join('')}
          </section>

          <div class="swiss-rule-thin"></div>

          <section class="swiss-lower">
            <div class="svg-wrap">${Visuals.architecturalSchematic()}</div>
            <div style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
              <div>
                <div class="mono" style="font-size:11px;font-weight:700;text-transform:uppercase;color:${t.accent};margin-bottom:6px;">VERIFIED PRACTICE</div>
                <div style="font-size:15px;font-weight:600;line-height:1.45;margin-bottom:8px;">“${SITE_DATA.testimonial.quote}”</div>
                <div class="mono" style="font-size:11px;color:${t.muted};">${SITE_DATA.testimonial.author} · ${SITE_DATA.testimonial.role}</div>
              </div>
              <div style="border-top:2px solid ${t.text};padding-top:10px;display:flex;justify-content:space-between;font-size:12px;font-weight:700;">
                <span>STUDIO $0 / MO</span>
                <span>PRACTICE $29 / SEAT</span>
                <span>${SITE_DATA.domain.toUpperCase()}</span>
              </div>
            </div>
          </section>
        </div>`;
      },

      /* 9. AI SLOP */
      'ai-slop'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-ai-slop">
          <div class="slop-orb" style="width:380px;height:380px;background:${t.accent};top:-80px;left:-60px;"></div>
          <div class="slop-orb" style="width:360px;height:360px;background:${t.accent2};bottom:-80px;right:-50px;"></div>

          <div class="slop-content">
            ${renderStandardNav(p, `<span class="slop-badge" style="color:${onAccent};">✨ AI-Native 4.2</span>`)}

            <section class="slop-hero-grid">
              <div>
                <span class="slop-badge" style="color:${onAccent};margin-bottom:12px;">✨ Next-Gen Spatial Web Studio</span>
                <h1 class="head-font" style="font-size:clamp(30px,3.8vw,46px);font-weight:900;line-height:1.05;letter-spacing:-0.03em;margin:0 0 12px;">
                  ${SITE_DATA.hero.headline}
                </h1>
                <p style="font-size:14.5px;color:${t.muted};line-height:1.6;margin:0 0 18px;">${SITE_DATA.hero.subhead}</p>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <span class="w-btn w-btn-primary" style="color:${onAccent};box-shadow:0 0 22px color-mix(in srgb, ${t.accent} 45%, transparent);">✨ ${SITE_DATA.hero.primaryCta}</span>
                  <span class="w-btn w-btn-ghost">${SITE_DATA.hero.secondaryCta}</span>
                </div>
              </div>
              <div class="slop-card">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <span class="mono" style="font-size:11px;color:${t.accent2};">⚡ AUTONOMOUS LAYOUT SYNTHESIS</span>
                  <span class="mono" style="font-size:11px;color:${t.muted};">100% TOKENS</span>
                </div>
                <div class="svg-wrap">${Visuals.isometricShowcase()}</div>
              </div>
            </section>

            <section class="slop-feat-grid">
              ${SITE_DATA.features.slice(0, 3).map(f => `
                <div class="slop-card" style="border-top:3px solid ${t.accent};">
                  <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
                    ${Visuals.icon(f.icon, t.accent2)}
                    <strong class="head-font" style="font-size:15px;">${f.title}</strong>
                  </div>
                  <div style="font-size:12.5px;color:${t.muted};line-height:1.5;">${f.body}</div>
                </div>`).join('')}
            </section>

            <div class="slop-card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:16px;">
              <div style="max-width:680px;">
                <div style="font-size:14px;line-height:1.5;margin-bottom:4px;">“${SITE_DATA.testimonial.quote}”</div>
                <div style="font-size:12px;color:${t.muted};"><strong style="color:${t.accent2};">${SITE_DATA.testimonial.author}</strong> · ${SITE_DATA.testimonial.role}</div>
              </div>
              <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.ctaBand.button} →</span>
            </div>
          </div>
        </div>`;
      },

      /* 10. BROADSHEET */
      'broadsheet'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-broadsheet">
          <header class="bs-masthead">
            <span class="mono" style="font-size:11px;color:${t.muted};">${SITE_DATA.edition.toUpperCase()}</span>
            <span class="head-font" style="font-size:32px;font-weight:800;letter-spacing:-0.02em;">THE VERIDIAN GAZETTE</span>
            <span class="mono" style="font-size:11px;color:${t.accent};font-weight:700;">WEB & ARCHITECTURE</span>
          </header>

          <div class="bs-grid">
            <article>
              <div class="mono" style="font-size:10.5px;text-transform:uppercase;color:${t.accent};font-weight:700;margin-bottom:6px;">Lead Dispatch</div>
              <h1 class="head-font" style="font-size:26px;line-height:1.12;margin:0 0 10px;">${SITE_DATA.hero.headline}</h1>
              <p class="bs-dropcap" style="font-size:13.5px;line-height:1.58;margin:0 0 12px;">${SITE_DATA.hero.subhead} Built for studios that treat every web page as an enduring architectural publication rather than disposable marketing collateral.</p>
              <div style="border-top:1px solid ${t.border};padding-top:10px;font-size:12.5px;font-style:italic;color:${t.muted};">
                “${SITE_DATA.testimonial.quote}” — ${SITE_DATA.testimonial.author}
              </div>
            </article>

            <section class="bs-col-rule">
              <div class="svg-wrap" style="margin-bottom:10px;">${Visuals.editorialArtwork('FRONT PAGE · EDITION 14')}</div>
              <div style="font-size:11.5px;color:${t.muted};margin-bottom:14px;">Above: Parametric web elevation showing live typographic columns and optical balance.</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;border-top:1px solid ${t.border};padding-top:12px;">
                ${SITE_DATA.features.slice(0, 2).map(f => `
                  <div>
                    <strong class="head-font" style="font-size:14px;display:block;margin-bottom:4px;">${f.title}</strong>
                    <div style="font-size:12.5px;color:${t.muted};line-height:1.48;">${f.body}</div>
                  </div>`).join('')}
              </div>
            </section>

            <aside class="bs-col-rule">
              <div class="mono" style="font-size:10.5px;text-transform:uppercase;color:${t.accent};font-weight:700;margin-bottom:8px;">In This Edition</div>
              ${SITE_DATA.works.map(w => `
                <div style="padding:7px 0;border-bottom:1px solid ${t.border};">
                  <div class="head-font" style="font-size:13.5px;font-weight:700;">${w.title}</div>
                  <div style="font-size:11.5px;color:${t.muted};">${w.client} · ${w.category}</div>
                </div>`).join('')}
              <div style="margin-top:14px;background:${t.surface};border:1px solid ${t.border};padding:12px;">
                <div class="head-font" style="font-size:14px;font-weight:700;margin-bottom:4px;">Subscribe & Build</div>
                <div style="font-size:12px;color:${t.muted};margin-bottom:10px;">Studio tier free · Practice $29/seat.</div>
                <span class="w-btn w-btn-primary" style="color:${onAccent};width:100%;">${SITE_DATA.hero.primaryCta}</span>
              </div>
            </aside>
          </div>
        </div>`;
      },

      /* 11. LUXURY ATELIER */
      'luxury-atelier'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-luxury-atelier">
          <nav class="lux-nav">
            <div style="display:flex;gap:18px;color:${t.muted};">
              <span>Maison</span><span>Objects</span><span>Journal</span>
            </div>
            <div class="head-font" style="font-size:22px;letter-spacing:0.22em;text-align:center;font-weight:600;">${SITE_DATA.brand.toUpperCase()}</div>
            <div style="display:flex;gap:18px;justify-content:flex-end;color:${t.muted};">
              <span>Atelier</span><span>Private Client</span>
            </div>
          </nav>

          <section class="lux-hero">
            <div style="font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:${t.accent};margin-bottom:10px;">Collection IV · Digital Craft</div>
            <h1 class="head-font" style="font-size:clamp(30px,4vw,46px);font-weight:500;line-height:1.12;margin:0 0 12px;">${SITE_DATA.hero.headline}</h1>
            <div style="width:52px;height:1px;background:${t.accent};margin:0 auto 14px;"></div>
            <p style="font-size:14.5px;color:${t.muted};line-height:1.65;margin:0 0 18px;">${SITE_DATA.hero.subhead}</p>
            <span class="w-btn w-btn-primary" style="color:${onAccent};letter-spacing:0.12em;text-transform:uppercase;font-size:11px;padding:11px 24px;">Enter the Atelier</span>
          </section>

          <section class="lux-showcase">
            <div style="font-size:12.5px;color:${t.muted};line-height:1.65;">
              <div style="font-size:10.5px;letter-spacing:0.16em;text-transform:uppercase;color:${t.accent};margin-bottom:6px;">Provenance</div>
              Crafted for cultural houses, architectural practices, and independent design maisons across Europe and Japan.
            </div>
            <div style="border:1px solid ${t.border};padding:12px;background:${t.surface};">
              <div class="svg-wrap">${Visuals.editorialArtwork('ATELIER EDITION · NO. 04')}</div>
            </div>
            <div style="font-size:12.5px;color:${t.muted};line-height:1.65;text-align:right;">
              <div style="font-size:10.5px;letter-spacing:0.16em;text-transform:uppercase;color:${t.accent};margin-bottom:6px;">Private Critique</div>
              “${SITE_DATA.testimonial.quote}”
              <div style="margin-top:6px;color:${t.text};">— ${SITE_DATA.testimonial.author}</div>
            </div>
          </section>

          <section class="lux-pillars">
            ${SITE_DATA.features.slice(0, 3).map(f => `
              <div style="text-align:center;">
                <div style="font-size:10.5px;letter-spacing:0.16em;text-transform:uppercase;color:${t.accent};margin-bottom:6px;">${f.id} · ${f.short}</div>
                <div class="head-font" style="font-size:17px;margin-bottom:5px;">${f.title}</div>
                <div style="font-size:12.5px;color:${t.muted};line-height:1.55;">${f.body}</div>
              </div>`).join('')}
          </section>

          <footer style="margin-top:18px;display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${t.muted};">
            <span>${SITE_DATA.brand} Maison · Paris / Oslo / Kyoto</span>
            <span>${SITE_DATA.domain}</span>
          </footer>
        </div>`;
      },

      /* 12. RETRO OS */
      'retro-os'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-retro-os">
          <div class="retro-win">
            <div class="retro-titlebar" style="color:${onAccent};">
              <span>▣ Veridian Navigator 4.2 — [http://${SITE_DATA.domain}/index.html]</span>
              <span class="mono" style="font-size:11px;">[ _ ] [ □ ] [ × ]</span>
            </div>
            <div class="retro-menubar">
              <span><u>F</u>ile</span><span><u>E</u>dit</span><span><u>V</u>iew</span><span><u>B</u>ookmarks</span><span><u>H</u>elp</span>
            </div>
            <div class="retro-urlbar">
              <strong style="font-size:11.5px;">Location:</strong>
              <div class="retro-inset mono" style="flex:1;padding:3px 8px;font-size:11.5px;">http://www.${SITE_DATA.domain}/studio/welcome.html</div>
              <span class="w-btn" style="padding:3px 10px;font-size:11.5px;">Go</span>
            </div>

            <div class="retro-body-grid">
              <aside style="display:flex;flex-direction:column;gap:10px;">
                <div class="retro-inset">
                  <div class="mono" style="font-size:11px;font-weight:700;margin-bottom:6px;text-transform:uppercase;">Site Directory</div>
                  ${SITE_DATA.nav.map((item, idx) => `<div style="padding:3px 4px;font-size:12.5px;color:${idx === 0 ? t.accent : t.text};font-weight:${idx === 0 ? '700' : '400'};">▸ ${item}</div>`).join('')}
                </div>
                <div class="retro-inset">
                  <div class="svg-wrap">${Visuals.retroWindowArt()}</div>
                </div>
                <div class="retro-inset" style="font-size:11.5px;color:${t.muted};line-height:1.45;">
                  <strong style="color:${t.text};">Guestbook:</strong><br/>“${SITE_DATA.testimonial.author} — Nordic Studio”
                </div>
              </aside>

              <section style="display:flex;flex-direction:column;gap:12px;">
                <div class="retro-inset">
                  <div class="mono" style="font-size:11px;color:${t.accent};font-weight:700;margin-bottom:4px;">WELCOME TO ${SITE_DATA.brand.toUpperCase()} STUDIO</div>
                  <h1 class="head-font" style="font-size:26px;line-height:1.15;margin:0 0 8px;">${SITE_DATA.hero.headline}</h1>
                  <p style="font-size:13.5px;color:${t.muted};line-height:1.5;margin:0 0 12px;">${SITE_DATA.hero.subhead}</p>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <span class="w-btn w-btn-primary" style="color:${onAccent};">${SITE_DATA.hero.primaryCta}</span>
                    <span class="w-btn">${SITE_DATA.hero.secondaryCta}</span>
                  </div>
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                  ${SITE_DATA.features.map(f => `
                    <div class="retro-inset">
                      <div style="font-weight:700;font-size:13px;margin-bottom:3px;">[${f.id}] ${f.title}</div>
                      <div style="font-size:12px;color:${t.muted};line-height:1.4;">${f.body}</div>
                    </div>`).join('')}
                </div>

                <div class="retro-inset" style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                  <span><strong>Plans:</strong> Studio ($0) · Practice ($29/seat) · Enterprise ($95/seat)</span>
                  <span class="mono" style="color:${t.accent};font-weight:700;">BEST VIEWED AT 1024×768</span>
                </div>
              </section>
            </div>

            <div class="retro-statusbar mono">
              <span>Document: Done (0.14 sec)</span>
              <span>© 2026 ${SITE_DATA.brand} · Pure HTML/CSS</span>
            </div>
          </div>
        </div>`;
      },

      /* 13. TERMINAL WEB */
      'terminal-web'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-terminal-web">
          <div class="term-chrome">
            <div class="term-header">
              <span><strong style="color:${t.accent};">${SITE_DATA.brand.toLowerCase()}@${SITE_DATA.domain}</strong> : ~/web-studio (tty01)</span>
              <span style="color:${t.muted};">[ ${SITE_DATA.nav.join(' | ')} ]</span>
            </div>

            <div class="term-grid">
              <section class="term-pane">
                <div style="color:${t.accent};margin-bottom:6px;">$ veridian describe --platform</div>
                <h1 class="head-font" style="font-size:28px;line-height:1.12;margin:0 0 10px;">${SITE_DATA.hero.headline}</h1>
                <p style="color:${t.muted};line-height:1.55;margin:0 0 16px;">${SITE_DATA.hero.subhead}</p>
                <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
                  <span class="w-btn w-btn-primary mono" style="color:${onAccent};">$ ${SITE_DATA.hero.primaryCta.toLowerCase()}</span>
                  <span class="w-btn w-btn-ghost mono">--explore-works</span>
                </div>

                <div style="border-top:1px dashed ${t.border};padding-top:12px;">
                  <div style="color:${t.accent2};margin-bottom:8px;"># CORE CAPABILITIES</div>
                  ${SITE_DATA.features.map(f => `
                    <div style="margin-bottom:8px;">
                      <span style="color:${t.accent};">[${f.id}]</span> <strong>${f.title}</strong> — <span style="color:${t.muted};">${f.short}</span>
                    </div>`).join('')}
                </div>
              </section>

              <section class="term-pane" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
                <div>
                  <div style="color:${t.accent};margin-bottom:6px;">$ veridian build --target=edge</div>
                  <pre style="margin:0;padding:10px;background:${t.surface2};border:1px solid ${t.border};overflow-x:auto;font-size:11.5px;line-height:1.55;">${escapeHtml(SITE_DATA.docs.code)}</pre>
                </div>
                <div class="svg-wrap">${Visuals.terminalDiagram()}</div>
                <div style="border-top:1px dashed ${t.border};padding-top:10px;font-size:12px;color:${t.muted};">
                  &gt; “${SITE_DATA.testimonial.quote}”<br/>
                  <span style="color:${t.text};">-- ${SITE_DATA.testimonial.author}, ${SITE_DATA.testimonial.role}</span>
                </div>
              </section>
            </div>

            <div class="term-pricing">
              ${SITE_DATA.pricing.map(plan => `
                <div class="term-pane" style="padding:12px 16px;">
                  <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
                    <strong style="color:${plan.featured ? t.accent : t.text};">${plan.name.toUpperCase()}</strong>
                    <span class="tabular" style="font-weight:700;">${plan.price}${plan.unit}</span>
                  </div>
                  <div style="font-size:11.5px;color:${t.muted};">${plan.desc}</div>
                </div>`).join('')}
            </div>
          </div>
        </div>`;
      },

      /* 14. BLUEPRINT SPEC */
      'blueprint-spec'(p) {
        const t = p.theme;
        const onAccent = contrastOn(t.accent, '#ffffff');
        return `
        <div class="arch-blueprint-spec">
          <div class="bp-sheet">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid ${t.border};padding-bottom:10px;font-size:11.5px;">
              <span><strong>SHEET A-01</strong> · ${SITE_DATA.brand.toUpperCase()} WEB ARCHITECTURE SPECIFICATION</span>
              <span style="color:${t.accent};font-weight:700;">NAV: ${SITE_DATA.nav.join(' / ').toUpperCase()}</span>
            </div>

            <div class="bp-main-grid">
              <div class="bp-cell" style="background:${t.bg};">
                <div style="font-size:10.5px;color:${t.accent};margin-bottom:6px;">FIG 1.0 · ORTHOGRAPHIC SITE ELEVATION</div>
                <div class="svg-wrap">${Visuals.architecturalSchematic()}</div>
              </div>

              <div class="bp-cell" style="display:flex;flex-direction:column;justify-content:space-between;">
                <div>
                  <div style="font-size:10.5px;color:${t.accent};margin-bottom:6px;">SPEC 01 · DESIGN STATEMENT</div>
                  <h1 class="head-font" style="font-size:26px;line-height:1.12;margin:0 0 10px;">${SITE_DATA.hero.headline}</h1>
                  <p style="font-size:12.5px;color:${t.muted};line-height:1.55;margin:0 0 14px;">${SITE_DATA.hero.subhead}</p>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <span class="w-btn w-btn-primary mono" style="color:${onAccent};">${SITE_DATA.hero.primaryCta.toUpperCase()}</span>
                  <span class="w-btn w-btn-ghost mono">DOWNLOAD SPEC</span>
                </div>
              </div>
            </div>

            <div class="bp-cap-grid">
              ${SITE_DATA.features.map(f => `
                <div class="bp-cell">
                  <div style="display:flex;justify-content:space-between;margin-bottom:6px;font-size:10.5px;color:${t.accent};">
                    <span>MOD-${f.id}</span>
                    <span>[ACTIVE]</span>
                  </div>
                  <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${f.title}</div>
                  <div style="font-size:11.5px;color:${t.muted};line-height:1.45;">${f.body}</div>
                </div>`).join('')}
            </div>

            <div class="bp-titleblock">
              <div class="bp-tb-cell">
                <div style="color:${t.muted};font-size:9.5px;">PROJECT / FLAGSHIP BRAND</div>
                <div style="font-weight:700;font-size:12.5px;margin-top:2px;">${SITE_DATA.brand.toUpperCase()} STUDIO (${SITE_DATA.domain})</div>
              </div>
              <div class="bp-tb-cell">
                <div style="color:${t.muted};font-size:9.5px;">ENDORSEMENT</div>
                <div style="font-weight:700;margin-top:2px;">${SITE_DATA.testimonial.author}</div>
              </div>
              <div class="bp-tb-cell">
                <div style="color:${t.muted};font-size:9.5px;">EDITION</div>
                <div style="font-weight:700;margin-top:2px;">REV 4.2 · 2026</div>
              </div>
              <div class="bp-tb-cell">
                <div style="color:${t.muted};font-size:9.5px;">SHEET</div>
                <div style="font-weight:700;color:${t.accent};margin-top:2px;">A-01 OF 14</div>
              </div>
            </div>
          </div>
        </div>`;
      }
    };

/* ========================================================================
   4. ALL 100 NAMED WEBSITE DESIGN PRESETS (10 CATEGORIES x 10 VERSIONS)
   ======================================================================== */
const ARCH_META = {
  'saas-landing':      { label: 'SaaS Product Landing Page', rule: 'Sticky top navigation, centered high-impact hero with dual CTAs, social proof bar, 3-column feature showcase, pricing tiers, and structured footer.', visual: 'Crisp product mockups, luminous gradient badges, and clean vector feature icons.' },
  'editorial':         { label: 'Long-Form Editorial & Essay', rule: 'Generous reading measure (62–68ch), refined masthead, full-bleed essay header, pull quotes, inline margin notes, and calm chapter cadence.', visual: 'Authoritative serif typography, editorial photography frames, and subtle hairline dividers.' },
  'agency-split':      { label: 'Creative Agency Split-Hero', rule: 'Asymmetric 50/50 split hero, oversized studio statement, staggered case-study grid, client roster, and bold contact footer.', visual: 'Full-bleed art-directed media blocks paired with high-contrast grotesque headlines.' },
  'bento':             { label: 'Asymmetric Modular Bento Showcase', rule: 'Multi-span 4-column modular grid mixing 2x2 hero tiles, 1x1 highlight blocks, hairline borders, and balanced negative space.', visual: 'Unified rounded surface cards with focused single-concept micro-illustrations.' },
  'brutalist':         { label: 'Neo-Brutalist Raw Web', rule: 'Thick 3px solid borders, hard 6px offset shadows, oversized uppercase headers, exposed grid blocks, and unapologetic raw hierarchy.', visual: 'Stark high-contrast color blocks, sharp 0px corners, and loud index badges.' },
  'docs-portal':       { label: 'Technical Documentation Portal', rule: 'Persistent left navigation sidebar, central prose & code-block column, right on-this-page TOC, callout admonitions, and versioned top bar.', visual: 'Syntax-highlighted code frames, clear breadcrumb trails, and crisp copyable command snippets.' },
  'minimal-portfolio': { label: 'Ultra-Minimal Creative Portfolio', rule: 'Quiet header with name and two links, expansive negative space, curated index of works with hover previews, and restrained colophon.', visual: 'Gallery-grade framing, disciplined typographic scale, and zero decorative chrome.' },
  'swiss-grid':        { label: 'Swiss International Typographic Grid', rule: 'Strict mathematical column grid, heavy horizontal structural rules, massive flush-left grotesque display type, and asymmetric negative space.', visual: 'Bold typographic scale contrast with a single disciplined signal accent color.' },
  'ai-slop':           { label: 'Vibe-Coded Glassmorphic Hype Landing', rule: 'Blurred neon radial orbs, frosted glass cards, glowing gradient borders, sparkle AI pills, and waitlist capture hero.', visual: 'Translucent layered surfaces, saturated mesh glows, and luminous pill buttons.' },
  'broadsheet':        { label: 'Classic Print Broadsheet Magazine', rule: 'Formal publication masthead, date/edition rule, drop-cap lead story, vertical column dividers, and structured multi-column index.', visual: 'Ink-on-paper newsprint hierarchy with crisp horizontal and vertical rules.' },
  'luxury-atelier':    { label: 'Haute Couture & Luxury Atelier', rule: 'Airy centered serif wordmark, dramatic editorial lookbook hero, slow-paced asymmetric collection spreads, and bespoke concierge footer.', visual: 'High-fashion serif display headings, warm tactile palettes, and restrained hairline framing.' },
  'retro-os':          { label: '1990s Desktop Window Web', rule: 'Classic application title bar, menu strip, 3D beveled outset/inset panels, pixelated window controls, and bottom status bar.', visual: 'Directional 2px bevel borders, solid classic system fills, and sharp 0px corners.' },
  'terminal-web':      { label: 'Monospace CLI & Hacker Web', rule: 'Command-prompt header, ASCII box borders, keyboard-first directory navigation, monospace prose, and raw status footer.', visual: 'High-contrast phosphor or ANSI palette with crisp monospace alignment.' },
  'blueprint-spec':    { label: 'Architectural Blueprint & Spec Sheet', rule: 'Drafting coordinate grid, formal sheet border, numbered specification sections, dimension callouts, and bottom-right Title Block.', visual: 'Technical linework, crosshair registration marks, and monospace engineering labels.' }
};

const FONT_SANS      = "'Inter', -apple-system, sans-serif";
const FONT_GROT      = "'Space Grotesk', 'Inter', sans-serif";
const FONT_SERIF     = "'EB Garamond', 'Georgia', serif";
const FONT_PLAY      = "'Playfair Display', 'Georgia', serif";
const FONT_BASK      = "'Libre Baskerville', 'Georgia', serif";
const FONT_CORM      = "'Cormorant Garamond', 'Georgia', serif";
const FONT_IBMSANS   = "'IBM Plex Sans', -apple-system, sans-serif";
const FONT_IBM       = "'IBM Plex Mono', monospace";
const FONT_MONO      = "'JetBrains Mono', monospace";
const FONT_SPACEMONO = "'Space Mono', monospace";
const FONT_VT        = "'VT323', monospace";

// Compact builder for all 100 website design presets:
// [name, category, archetype, density, bg, surface, surface2, text, muted, accent, accent2, border, fontHead, fontBody, fontMono, radius, shadow, extra, philosophy, bestFor]
const RAW_PRESETS = [
  // CAT 1: SaaS & Developer Marketing (001–010)
  ["Linear Precision Dark","SaaS & Developer Marketing","saas-landing","Med","#0b0c10","#12141a","#1a1d26","#f3f4f6","#9ca3af","#818cf8","#34d399","#242836",FONT_SANS,FONT_SANS,FONT_MONO,"12px","0 8px 30px rgba(0,0,0,0.45)","","Sub-pixel 1px borders, obsidian surfaces, and razor-sharp typographic restraint.","Developer tools, issue trackers, and flagship B2B product launches."],
  ["Stripe Gradient Clarity","SaaS & Developer Marketing","saas-landing","Med","#f6f9fc","#ffffff","#eef2f6","#0a2540","#425466","#635bff","#00d4ff","#e3e8ee",FONT_SANS,FONT_SANS,FONT_MONO,"10px","0 6px 24px rgba(10,37,64,0.08)","","Immaculate slate typography paired with signature blurple accents and crisp elevation.","Fintech platforms, API products, and global commerce homepages."],
  ["Vercel Geist Monochrome","SaaS & Developer Marketing","bento","Med","#000000","#0a0a0a","#141414","#ffffff","#a1a1aa","#ffffff","#0070f3","#262626",FONT_SANS,FONT_SANS,FONT_MONO,"8px","none","fx-grid-bg","Stark black-and-white developer minimalism punctuated by razor-sharp hairlines.","Cloud platforms, frontend frameworks, and engineering product sites."],
  ["Raycast Command Bento","SaaS & Developer Marketing","bento","Med","#0d0d0f","#16161a","#1f1f25","#fafafa","#a1a1aa","#ff6363","#f59e0b","#2a2a32",FONT_SANS,FONT_SANS,FONT_MONO,"14px","0 10px 30px rgba(0,0,0,0.35)","","Modular dark bento tiles highlighting keyboard shortcuts and crisp coral energy.","Desktop productivity apps, macOS utilities, and power-user launchers."],
  ["Supabase Emerald Dev","SaaS & Developer Marketing","saas-landing","Med","#0f1110","#171a18","#1f2421","#f4f6f5","#9ca8a0","#3ecf8e","#38bdf8","#2a322d",FONT_SANS,FONT_SANS,FONT_MONO,"8px","none","fx-dot-bg","Open-source dark charcoal paired with unmistakable emerald green developer accents.","Database platforms, backend-as-a-service sites, and open-source tools."],
  ["Resend Obsidian Mail","SaaS & Developer Marketing","saas-landing","Low","#050506","#0e0e11","#18181d","#ffffff","#a1a1aa","#e5e7eb","#38bdf8","#27272a",FONT_SANS,FONT_SANS,FONT_MONO,"10px","0 12px 36px rgba(0,0,0,0.5)","","Cinematic pure-black canvas with silver-white type and code-first hero clarity.","API-first infrastructure startups and modern communication SDKs."],
  ["Tailwind Utility Clean","SaaS & Developer Marketing","saas-landing","Med","#f8fafc","#ffffff","#f1f5f9","#0f172a","#475569","#0ea5e9","#6366f1","#e2e8f0",FONT_SANS,FONT_SANS,FONT_MONO,"12px","0 2px 10px rgba(15,23,42,0.06)","","Airy utility-first light canvas with crisp sky-blue accents and effortless scannability.","CSS frameworks, component libraries, and rapid SaaS marketing sites."],
  ["Framer Interactive Canvas","SaaS & Developer Marketing","bento","Med","#0a0a0c","#141419","#1e1e26","#ffffff","#a1a1aa","#0099ff","#a855f7","#2a2a35",FONT_GROT,FONT_SANS,FONT_MONO,"16px","0 12px 32px rgba(0,0,0,0.35)","","Playful high-contrast bento showcase built to spotlight interactive design craft.","No-code site builders, design tools, and interactive web showcases."],
  ["PlanetScale Crisp Slate","SaaS & Developer Marketing","saas-landing","Med","#ffffff","#f8fafc","#f1f5f9","#111827","#4b5563","#f35815","#2563eb","#e5e7eb",FONT_IBMSANS,FONT_IBMSANS,FONT_IBM,"8px","none","","Engineering-grade crisp white pages energized by sharp burnt-orange calls to action.","High-reliability infrastructure sites and enterprise developer landing pages."],
  ["Cloudflare Edge Orange","SaaS & Developer Marketing","saas-landing","Med","#fbfbfa","#ffffff","#f3f4f6","#1f2937","#4b5563","#f38020","#0051c3","#e5e7eb",FONT_SANS,FONT_SANS,FONT_IBM,"6px","0 2px 8px rgba(0,0,0,0.04)","","Approachable enterprise clarity balancing warm signal orange with deep network blue.","Edge networks, security platforms, and global web infrastructure sites."],

  // CAT 2: AI Hype & Trend Parodies (011–020)
  ["VibeCode Purple Slop","AI Hype & Trend Parodies","ai-slop","Low","#0b0718","rgba(30,20,58,0.74)","#1a1033","#f8fafc","#c4b5fd","#a855f7","#22d3ee","rgba(168,85,247,0.4)",FONT_GROT,FONT_SANS,FONT_MONO,"16px","0 12px 36px rgba(139,92,246,0.28)","fx-glass-orbs","Maximum visual hype with blurred purple orbs, frosted cards, and sparkle badges.","Seed-stage AI landing pages built to impress investors in five seconds."],
  ["Glassmorphic Startup Pitch","AI Hype & Trend Parodies","ai-slop","Low","#0f172a","rgba(255,255,255,0.1)","rgba(255,255,255,0.06)","#ffffff","#cbd5e1","#38bdf8","#f472b6","rgba(255,255,255,0.24)",FONT_SANS,FONT_SANS,FONT_MONO,"20px","0 14px 40px rgba(0,0,0,0.32)","fx-glass-orbs","Translucent frosted glass panes floating over luminous cyan and magenta glows.","Consumer AI waitlists and interactive startup pitch microsites."],
  ["Neon Bento Waitlist","AI Hype & Trend Parodies","bento","Med","#09090b","#141418","#1c1c22","#fafafa","#a1a1aa","#22c55e","#a855f7","#27272a",FONT_GROT,FONT_SANS,FONT_MONO,"16px","0 0 26px rgba(34,197,94,0.14)","","Dark-mode modular bento tiles lit with electric neon green and violet highlights.","Product Hunt launch pages and viral waitlist landing pages."],
  ["Web3 Tokenomics Glow","AI Hype & Trend Parodies","ai-slop","Med","#050814","rgba(14,23,46,0.82)","#0c152e","#e2e8f0","#94a3b8","#06b6d4","#ec4899","rgba(6,182,212,0.4)",FONT_GROT,FONT_SANS,FONT_MONO,"14px","0 0 30px rgba(6,182,212,0.22)","fx-glass-orbs","Cyber-futuristic glowing aesthetic with cyan-to-magenta neon highlights.","Crypto protocol homepages, token launches, and speculative web3 sites."],
  ["VisionOS Spatial Frosted","AI Hype & Trend Parodies","ai-slop","Low","#1e293b","rgba(255,255,255,0.16)","rgba(255,255,255,0.1)","#ffffff","#e2e8f0","#60a5fa","#34d399","rgba(255,255,255,0.36)",FONT_SANS,FONT_SANS,FONT_MONO,"24px","0 16px 42px rgba(0,0,0,0.28)","fx-glass-orbs","Spatial computing glass sheets with generous pill radii and soft specular edges.","Spatial computing showcases, AR/VR product pages, and ambient web apps."],
  ["Dribbble Shot Overkill","AI Hype & Trend Parodies","ai-slop","Low","#120d26","rgba(39,28,74,0.8)","#231942","#ffffff","#ddd6fe","#fb7185","#fbbf24","rgba(251,113,133,0.4)",FONT_GROT,FONT_SANS,FONT_MONO,"22px","0 20px 48px rgba(251,113,133,0.22)","fx-glass-orbs","Aesthetic-first showcase prioritizing lush gradients and oversized radii over restraint.","Concept landing pages, design-system moodboards, and visual explorations."],
  ["Mesh Gradient Overload","AI Hype & Trend Parodies","ai-slop","Low","#170b2b","rgba(255,255,255,0.12)","rgba(255,255,255,0.06)","#ffffff","#f5d0fe","#f43f5e","#8b5cf6","rgba(244,63,94,0.42)",FONT_GROT,FONT_SANS,FONT_MONO,"18px","0 14px 36px rgba(139,92,246,0.28)","fx-glass-orbs","Saturated multi-point mesh gradients energizing every hero and call-to-action.","Annual year-in-review microsites and high-energy campaign landers."],
  ["AI Wrapper Sparkle SaaS","AI Hype & Trend Parodies","ai-slop","Med","#0f1117","rgba(24,28,38,0.9)","#1e2433","#f1f5f9","#94a3b8","#6366f1","#10b981","rgba(99,102,241,0.38)",FONT_SANS,FONT_SANS,FONT_MONO,"14px","0 8px 26px rgba(0,0,0,0.38)","fx-glass-orbs","Standard SaaS marketing wrapped in 'Powered by AI' sparkle pills and glowing borders.","B2B SaaS products launching generative AI copilot landing pages."],
  ["Gradient Border Dark Mode","AI Hype & Trend Parodies","bento","Med","#090b12","#111522","#192033","#f8fafc","#94a3b8","#38bdf8","#c084fc","#2c3652",FONT_GROT,FONT_SANS,FONT_MONO,"14px","0 8px 28px rgba(56,189,248,0.12)","","Polished dark-mode bento grid where glowing gradient rims frame every feature tile.","Modern indie SaaS homepages and AI developer tool launches."],
  ["Founder Launch Countdown","AI Hype & Trend Parodies","saas-landing","Low","#0c0a09","#171412","#24201d","#fafaf9","#a8a29e","#f97316","#facc15","#2e2925",FONT_GROT,FONT_SANS,FONT_MONO,"12px","0 10px 30px rgba(249,115,22,0.12)","fx-dot-bg","High-urgency dark launch page with bold amber CTAs and email waitlist focus.","Pre-launch startup teasers, beta access pages, and founder manifestos."],

  // CAT 3: Editorial, Magazines & Publishing (021–030)
  ["New Yorker Literary Serif","Editorial, Magazines & Publishing","editorial","Low","#fdfbf7","#fdfbf7","#f4efe6","#1a1a1a","#5c5955","#b91c1c","#1f2937","#dcd6cb",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Timeless literary magazine typography with generous margins and dignified red accents.","Cultural magazines, long-form essays, and literary web publications."],
  ["Financial Times Salmon Print","Editorial, Magazines & Publishing","broadsheet","Med","#fff1e5","#fff1e5","#f2dfce","#262422","#5c5652","#990f3d","#0d7680","#ccc1b7",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Iconic salmon newsprint palette paired with claret and teal editorial hierarchy.","Business journalism, global affairs sites, and executive newsletters."],
  ["The Economist Red Masthead","Editorial, Magazines & Publishing","broadsheet","Med","#ffffff","#ffffff","#f3f4f6","#121212","#525252","#e3120b","#006ba2","#d4d4d8",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Signature crimson masthead rule, authoritative serif headlines, and crisp column cadence.","Weekly analysis publications, policy digests, and global news portals."],
  ["Monocle Warm Print","Editorial, Magazines & Publishing","broadsheet","Med","#f7f5f0","#f7f5f0","#edeae2","#1c1b18","#5e5b52","#b8860b","#2f4f4f","#d5d0c3",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","fx-paper-grain","Refined warm off-white stock with disciplined Swiss-print metadata and gold accents.","Design magazines, travel journalism, and boutique lifestyle publications."],
  ["Kinfolk Slow Living","Editorial, Magazines & Publishing","editorial","Low","#f8f6f2","#f8f6f2","#efeae1","#24221f","#6b665e","#6b4f3b","#3d4f44","#ddd7cc",FONT_CORM,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Unhurried whitespace, whisper-quiet serifs, and organic earth-toned tranquility.","Slow-living journals, architectural monographs, and culinary essays."],
  ["Substack Essay Reader","Editorial, Magazines & Publishing","editorial","Low","#ffffff","#ffffff","#f7f7f7","#1a1a1a","#666666","#ff6719","#1a1a1a","#e5e5e5",FONT_BASK,FONT_SERIF,FONT_IBM,"4px","none","","Distraction-free single-column reading flow built for independent writers and subscribers.","Independent newsletters, personal essay blogs, and thought-leadership sites."],
  ["Aeon Longform Ideas","Editorial, Magazines & Publishing","editorial","Low","#fcfcfa","#ffffff","#f3f2ec","#1c1b19","#5c5952","#c8102e","#1d4ed8","#e2dfd7",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","","Philosophical magazine elegance balancing expansive display serifs with calm body copy.","Science and philosophy journals, think-tank essays, and digital quarterlies."],
  ["Wired 90s Acid Zine","Editorial, Magazines & Publishing","brutalist","Med","#111111","#18181b","#27272a","#f4f4f5","#a1a1aa","#ccff00","#ff00aa","#ccff00",FONT_GROT,FONT_MONO,FONT_MONO,"0px","none","","Fluorescent acid-lime and magenta cyber-magazine energy rejecting corporate politeness.","Culture zines, experimental tech magazines, and festival microsites."],
  ["Bloomberg Businessweek Bold","Editorial, Magazines & Publishing","broadsheet","Med","#ffffff","#ffffff","#f4f4f5","#000000","#3f3f46","#ff4d00","#0000ff","#000000",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Oversized grotesque headlines and high-contrast editorial urgency on stark white.","Annual trend reports, investigative features, and bold media homepages."],
  ["Criterion Film Journal","Editorial, Magazines & Publishing","editorial","Low","#0e0e10","#17171b","#202026","#f5f5f4","#a1a1aa","#e11d48","#d4af37","#2c2c34",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","","Cinema-dark screening room ambiance with crisp editorial typography and gold accents.","Film criticism sites, cinema archives, and curated streaming journals."],

  // CAT 4: Creative Agencies & Studios (031–040)
  ["Pentagram Studio Split","Creative Agencies & Studios","agency-split","Low","#ffffff","#ffffff","#f5f5f5","#111111","#555555","#e60000","#111111","#e5e5e5",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Iconic multidisciplinary design studio poise: stark white space and red punctuation.","Branding agencies, graphic design studios, and partner-led consultancies."],
  ["Instrument Portland Clean","Creative Agencies & Studios","agency-split","Low","#f7f6f2","#ffffff","#eceae2","#141414","#5c5c5c","#ff4f00","#141414","#dedbd2",FONT_GROT,FONT_SANS,FONT_IBM,"2px","none","","Warm editorial studio grid pairing crisp grotesque type with confident case-study rhythm.","Digital product agencies, brand consultancies, and interactive studios."],
  ["Locomotive Kinetic Dark","Creative Agencies & Studios","agency-split","Low","#0d0d0d","#161616","#212121","#f5f5f5","#9e9e9e","#d9ff00","#ffffff","#2b2b2b",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Cinematic obsidian canvas energized by electric chartreuse accents and bold typography.","Creative development studios, WebGL agencies, and motion design houses."],
  ["Bakken & Baeck Editorial","Creative Agencies & Studios","agency-split","Low","#f5f4ef","#ffffff","#eae8df","#191918","#615f59","#2563eb","#d97706","#dcd9ce",FONT_GROT,FONT_IBMSANS,FONT_IBM,"4px","none","","Scandinavian digital studio warmth uniting editorial storytelling with technical rigor.","AI-era product studios, European design agencies, and R&D collectives."],
  ["Studio Dumbar Bold Type","Creative Agencies & Studios","swiss-grid","Med","#ffffff","#ffffff","#f4f4f5","#09090b","#52525b","#0047ff","#ff2a00","#09090b",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Kinetic Dutch graphic design energy driven by monumental type and primary cobalt.","Identity design studios, cultural institutions, and motion branding showcases."],
  ["Area 17 Structured Web","Creative Agencies & Studios","agency-split","Med","#fafafa","#ffffff","#f0f0f0","#18181b","#52525b","#18181b","#0d9488","#e4e4e7",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Disciplined editorial web architecture with immaculate alignment and understated confidence.","Publishing agencies, museum web partners, and brand-systems studios."],
  ["Metalab Product Studio","Creative Agencies & Studios","bento","Low","#f9f8f6","#ffffff","#f0eee9","#18181b","#57534e","#ea580c","#18181b","#e7e5e4",FONT_GROT,FONT_SANS,FONT_IBM,"14px","0 4px 18px rgba(0,0,0,0.04)","","Friendly modular bento showcase emphasizing shipped product craft and human warmth.","Product design agencies, startup design partners, and app studios."],
  ["Fantasy Cinematic Dark","Creative Agencies & Studios","agency-split","Low","#07080a","#101217","#191c24","#ffffff","#9ca3af","#38bdf8","#f43f5e","#232834",FONT_GROT,FONT_SANS,FONT_MONO,"4px","none","","High-drama widescreen studio showcase built around futuristic UI vision work.","Automotive HMI agencies, flagship product studios, and entertainment labs."],
  ["Teenage Engineering Play","Creative Agencies & Studios","bento","Med","#e6e6e6","#f2f2f2","#d9d9d9","#111111","#555555","#ff4f00","#0088ff","#c4c4c4",FONT_GROT,FONT_MONO,FONT_MONO,"6px","none","fx-dot-bg","Playful industrial minimalism with tactile matte-gray surfaces and primary hardware accents.","Industrial design studios, hardware startups, and creative audio brands."],
  ["Ueno Friendly Editorial","Creative Agencies & Studios","agency-split","Low","#ffffff","#ffffff","#f6f5f2","#1a1a1a","#666666","#ff3366","#2563eb","#e8e6e1",FONT_GROT,FONT_SANS,FONT_IBM,"6px","none","","Approachable, witty agency voice expressed through generous whitespace and punchy rose accents.","Full-service digital agencies, creative collectives, and brand launch sites."],

  // CAT 5: Luxury, Fashion & Atelier (041–050)
  ["Maison Paris Haute Couture","Luxury, Fashion & Atelier","luxury-atelier","Low","#faf8f5","#ffffff","#f2ede6","#1c1917","#6b635b","#8c6d46","#1c1917","#e5ded3",FONT_CORM,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Haute couture restraint: warm ivory linen, whisper-thin rules, and elongated serif poise.","Fashion houses, couture lookbooks, and Parisian luxury flagships."],
  ["Aesop Apothecary Warmth","Luxury, Fashion & Atelier","luxury-atelier","Low","#f6f2ea","#f6f2ea","#ebe4d6","#2b2620","#6e655a","#5c4033","#3b4d3b","#d6ccb8",FONT_BASK,FONT_IBMSANS,FONT_IBM,"0px","none","fx-paper-grain","Intellectual apothecary warmth combining parchment tones with literary calm.","Skincare brands, architectural retail sites, and botanical ateliers."],
  ["Bottega Veneta Obsidian","Luxury, Fashion & Atelier","luxury-atelier","Low","#0b0c0b","#141614","#1d201d","#f4f3ef","#9ca39c","#2e7d32","#c5a880","#2a2f2a",FONT_CORM,FONT_SANS,FONT_IBM,"0px","none","","Silent luxury in deep obsidian and signature leather-craft green with zero clutter.","High-fashion leather goods, private client lookbooks, and luxury e-commerce."],
  ["Celine Minimal Lookbook","Luxury, Fashion & Atelier","luxury-atelier","Low","#ffffff","#ffffff","#f7f7f7","#0a0a0a","#666666","#0a0a0a","#737373","#e5e5e5",FONT_CORM,FONT_SANS,FONT_IBM,"0px","none","","Pure monochrome Parisian gallery framing where photography and typography breathe.","Seasonal fashion collections, editorial campaigns, and luxury monographs."],
  ["Art Deco Gold & Noir","Luxury, Fashion & Atelier","luxury-atelier","Med","#0c0e12","#13161d","#1b202b","#f3e5ab","#a8a29e","#d4af37","#e5c158","#4a3f22",FONT_PLAY,FONT_SANS,FONT_IBM,"0px","none","","Opulent obsidian and burnished metallic gold symmetry inspired by 1920s grandeur.","Fine jewelry maisons, private clubs, and luxury hospitality websites."],
  ["Kyoto Ryokan Sanctuary","Luxury, Fashion & Atelier","luxury-atelier","Low","#f4f1ea","#f8f6f0","#ebe6dc","#292524","#78716c","#8c4a32","#4a5d4e","#d6cfc2",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Serene Japanese hospitality aesthetic grounded in tatami warmth and quiet negative space.","Boutique hotels, wellness retreats, and architectural hospitality sites."],
  ["Milanese Furniture Showroom","Luxury, Fashion & Atelier","luxury-atelier","Low","#f5f3ef","#ffffff","#ece8e0","#1f1d1a","#66615b","#9a3412","#3f4e4f","#ded8cc",FONT_PLAY,FONT_IBMSANS,FONT_IBM,"0px","none","","Warm travertine and terracotta modernism celebrating Italian industrial craftsmanship.","Interior architecture studios, furniture showrooms, and lighting collections."],
  ["Swiss Horology Heritage","Luxury, Fashion & Atelier","luxury-atelier","Med","#0f1419","#161d24","#1e2730","#f1f5f9","#94a3b8","#c8a96a","#64748b","#2a3542",FONT_CORM,FONT_IBMSANS,FONT_IBM,"0px","none","","Midnight navy and champagne gold precision honoring mechanical watchmaking craft.","Fine watchmakers, heritage luxury goods, and collector showcases."],
  ["Nordic Ceramic Gallery","Luxury, Fashion & Atelier","minimal-portfolio","Low","#f7f6f4","#ffffff","#eeece8","#232220","#706d68","#7c5e48","#4d606e","#e2dfd9",FONT_CORM,FONT_SANS,FONT_IBM,"2px","none","fx-paper-grain","Tactile stoneware neutrals and sunlit Scandinavian restraint for artisanal objects.","Ceramicists, gallery shops, and independent craft studios."],
  ["Champagne Wine Estate","Luxury, Fashion & Atelier","luxury-atelier","Low","#fbf8f3","#ffffff","#f3ede2","#241e18","#6e6357","#722f37","#b08d57","#e2d8c8",FONT_PLAY,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Heritage vineyard elegance pairing parchment stock with burgundy and antique gold.","Wineries, fine dining restaurants, and heritage culinary estates."],

  // CAT 6: Portfolios & Minimalist Showcases (051–060)
  ["Dieter Rams Less-But-Better","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#eceae4","#f5f3ee","#e2dfd8","#1a1a1a","#615e57","#e65300","#2e7d32","#cfcbc2",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Honest functional minimalism: matte warm gray, disciplined grid, and one orange accent.","Industrial designers, hardware engineers, and principled product portfolios."],
  ["Swiss Architect Monograph","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#ffffff","#ffffff","#f4f4f2","#111111","#666666","#111111","#525252","#e0e0dc",FONT_IBMSANS,FONT_IBMSANS,FONT_IBM,"0px","none","","Museum-grade architectural index with crisp elevation metadata and generous margins.","Architecture practices, spatial designers, and urban planning monographs."],
  ["White Cube Art Gallery","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#ffffff","#ffffff","#fafafa","#121212","#6e6e6e","#121212","#404040","#ebebeb",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Pure gallery white space that steps completely back so visual work commands attention.","Contemporary artists, exhibition websites, and photography portfolios."],
  ["Photographic Contact Sheet","Portfolios & Minimalist Showcases","minimal-portfolio","Med","#121212","#1b1b1b","#242424","#f5f5f5","#9ca3af","#ef4444","#f59e0b","#2e2e2e",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","","Darkroom contact-sheet index with frame numbers and subtle safelight red accents.","Editorial photographers, cinematographers, and visual archives."],
  ["Industrial Designer Index","Portfolios & Minimalist Showcases","minimal-portfolio","Med","#f4f5f6","#ffffff","#e9ecef","#18181b","#52525b","#2563eb","#ea580c","#d4d4d8",FONT_GROT,FONT_IBMSANS,FONT_IBM,"2px","none","fx-dot-bg","Catalog-style project index with dot-matrix backdrop and crisp technical spec tags.","Product designers, prototyping labs, and design-engineering portfolios."],
  ["Wabi-Sabi Quiet Studio","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#f5f2eb","#f5f2eb","#ebe6dc","#2b2824","#78716c","#7c4d3a","#4a5d4e","#d6cfc2",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","fx-paper-grain","Quiet asymmetry, natural earth tones, and unhurried typographic breathing room.","Independent writers, illustrators, and mindful creative studios."],
  ["Scandinavian Paper Folio","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#f7f8f9","#ffffff","#eff1f3","#1e242b","#64748b","#3b6e8c","#5c8a72","#e2e6ea",FONT_SANS,FONT_SANS,FONT_IBM,"6px","0 2px 10px rgba(0,0,0,0.03)","","Airy Nordic minimalism with muted fjord-blue accents and calm visual balance.","UX designers, Nordic consultants, and calm personal websites."],
  ["Monochrome Type Foundry","Portfolios & Minimalist Showcases","minimal-portfolio","Med","#f9f9f7","#ffffff","#efefe9","#0a0a0a","#525252","#0a0a0a","#e11d48","#d4d4d0",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","","Specimen-driven minimalism where oversized letterforms serve as the primary artwork.","Type foundries, graphic designers, and editorial art directors."],
  ["Film Director Reel Dark","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#09090b","#121216","#1b1b21","#fafafa","#9ca3af","#f59e0b","#ffffff","#27272f",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Widescreen theater-dark index showcasing reels, stills, and festival laurels.","Film directors, colorists, sound designers, and production houses."],
  ["Ultra-Minimal Single-Column","Portfolios & Minimalist Showcases","minimal-portfolio","Low","#ffffff","#ffffff","#f8f8f8","#111111","#737373","#111111","#525252","#e5e5e5",FONT_SANS,FONT_SANS,FONT_MONO,"0px","none","","Strips away every ornament until only clear prose, dates, and hyperlinks remain.","Software engineers, researchers, and minimalist personal homepages."],

  // CAT 7: Swiss Modernist & Brutalist Web (061–070)
  ["Swiss International Grid","Swiss Modernist & Brutalist Web","swiss-grid","Med","#f5f5f3","#f5f5f3","#e8e8e4","#111111","#555555","#e60000","#111111","#111111",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Mathematical column grid, heavy horizontal rules, and iconic Swiss signal red.","Cultural festivals, architectural websites, and modernist brand systems."],
  ["Bauhaus Dessau Primary","Swiss Modernist & Brutalist Web","swiss-grid","Med","#f4efe6","#f4efe6","#e8e0d2","#111111","#4a4a4a","#d62828","#003049","#111111",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","","Form follows function with primary crimson, Prussian blue, and bold geometric rules.","Design schools, exhibition microsites, and modernist manifestos."],
  ["De Stijl Orthogonal Grid","Swiss Modernist & Brutalist Web","brutalist","Med","#ffffff","#ffffff","#f5f5f5","#000000","#333333","#d90429","#f59e0b","#000000",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","","Strict orthogonal black grid dividing pure primary color planes with zero curves.","Museum websites, art collectives, and avant-garde creative portals."],
  ["Constructivist Poster Web","Swiss Modernist & Brutalist Web","swiss-grid","Med","#f2e9dc","#f2e9dc","#e5d8c5","#1a1412","#5c4d44","#cc1100","#1a1412","#1a1412",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Poster-scale display typography in stark crimson, ink black, and aged cream.","Campaign manifestos, conference homepages, and bold editorial launches."],
  ["Concrete Raw Brutalism","Swiss Modernist & Brutalist Web","brutalist","High","#d4d4d4","#e5e5e5","#c4c4c4","#000000","#333333","#000000","#ff3300","#000000",FONT_SPACEMONO,FONT_SPACEMONO,FONT_SPACEMONO,"0px","none","","Unpainted concrete gray with heavy black frames and zero corporate polish.","Indie developer tools, underground music labels, and raw web collectives."],
  ["Neo-Brutalist Acid Pop","Swiss Modernist & Brutalist Web","brutalist","Med","#fffbeb","#ffffff","#fef3c7","#000000","#3f3f46","#84cc16","#ec4899","#000000",FONT_GROT,FONT_SANS,FONT_MONO,"0px","none","","Playful high-contrast neo-brutalism with thick borders, acid lime, and hard shadows.","Creator economy tools, hackathons, and Gen-Z consumer brands."],
  ["Gumroad Gumdrop Bold","Swiss Modernist & Brutalist Web","brutalist","Med","#f4f4f0","#ffffff","#ff90e8","#000000","#3f3f46","#ff90e8","#ffc900","#000000",FONT_GROT,FONT_SANS,FONT_MONO,"4px","none","","Loud, friendly creator-commerce brutalism with bubblegum pink and canary yellow blocks.","Creator marketplaces, digital product storefronts, and indie launches."],
  ["Risograph 2-Color Indie","Swiss Modernist & Brutalist Web","swiss-grid","Med","#fdf8f0","#fdf8f0","#f5ebd9","#1d3557","#457b9d","#e63946","#1d3557","#1d3557",FONT_GROT,FONT_SANS,FONT_IBM,"0px","none","fx-paper-grain","Overprinted fluorescent coral and soy-blue ink aesthetic inspired by indie print shops.","Design zines, independent bookshops, and conference schedules."],
  ["Zurich Kunsthalle Poster","Swiss Modernist & Brutalist Web","swiss-grid","Low","#f0f0ec","#f0f0ec","#e3e3dd","#0a0a0a","#525252","#0055ff","#0a0a0a","#0a0a0a",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Museum exhibition poster translated to the web with rigid grids and cobalt accents.","Art museums, biennales, and Swiss graphic design archives."],
  ["Anti-Design Raw Markup","Swiss Modernist & Brutalist Web","brutalist","High","#ffff00","#ffffff","#f4f4f5","#000000","#27272a","#0000ff","#ff0000","#000000",FONT_SPACEMONO,FONT_SPACEMONO,FONT_SPACEMONO,"0px","none","","Confrontational safety-yellow canvas and default-blue links celebrating raw web HTML.","Art-school thesis sites, experimental studios, and cultural provocations."],

  // CAT 8: Developer Docs & Knowledge Portals (071–080)
  ["Stripe API Reference","Developer Docs & Knowledge Portals","docs-portal","Med","#f7f9fc","#ffffff","#eef2f6","#0a2540","#425466","#635bff","#00a6fb","#e3e8ee",FONT_SANS,FONT_SANS,FONT_MONO,"8px","0 2px 10px rgba(10,37,64,0.05)","","Gold-standard API documentation with crisp three-column hierarchy and blurple highlights.","Payment APIs, developer SDK references, and enterprise platform docs."],
  ["MDN Web Docs Clean","Developer Docs & Knowledge Portals","docs-portal","High","#ffffff","#ffffff","#f5f5f5","#1b1b1b","#4e4e4e","#0069c2","#00853e","#dcdcdc",FONT_SANS,FONT_SANS,FONT_MONO,"4px","none","","Neutral, authoritative web-standards reference built for rapid lookup and clarity.","Web standards guides, language manuals, and open technical wikis."],
  ["Tailwind CSS Documentation","Developer Docs & Knowledge Portals","docs-portal","Med","#0f172a","#1e293b","#0b1120","#f8fafc","#94a3b8","#38bdf8","#818cf8","#334155",FONT_SANS,FONT_SANS,FONT_MONO,"8px","none","","Refined slate-dark documentation with luminous sky-blue active states and clean code blocks.","Frontend libraries, UI kits, and modern JavaScript framework docs."],
  ["Next.js Dark Docs","Developer Docs & Knowledge Portals","docs-portal","Med","#000000","#0a0a0a","#141414","#ededed","#a1a1aa","#0070f3","#50e3c2","#242424",FONT_SANS,FONT_SANS,FONT_MONO,"6px","none","","Ultra-crisp monochrome black documentation with surgical blue active navigation.","Full-stack frameworks, CLI references, and cloud runtime guides."],
  ["Rust Book Warm Paper","Developer Docs & Knowledge Portals","docs-portal","Med","#f6f3ec","#fcfbf8","#ebe5d8","#2c2520","#665c54","#c84b18","#2d6a4f","#d9d0c1",FONT_IBMSANS,FONT_IBMSANS,FONT_IBM,"4px","none","","Eye-friendly warm paper documentation built for deep multi-hour technical reading.","Systems programming books, compiler guides, and language specifications."],
  ["Notion Public Handbook","Developer Docs & Knowledge Portals","docs-portal","Low","#ffffff","#ffffff","#f7f6f3","#37352f","#6b6a66","#2383e2","#d9730d","#e9e9e7",FONT_SANS,FONT_SANS,FONT_IBM,"4px","none","","Approachable collaborative handbook blending clean prose, callouts, and calm structure.","Company public handbooks, open roadmaps, and team knowledge bases."],
  ["GitHub Primer Knowledge","Developer Docs & Knowledge Portals","docs-portal","Med","#ffffff","#f6f8fa","#eaeef2","#1f2328","#59636e","#0969da","#1a7f37","#d0d7de",FONT_SANS,FONT_SANS,FONT_MONO,"6px","none","","Familiar, battle-tested open-source documentation aesthetic with crisp Primer blues.","Open-source project wikis, developer guides, and governance portals."],
  ["Astro Starlight Midnight","Developer Docs & Knowledge Portals","docs-portal","Med","#11131c","#181b28","#212536","#f1f5f9","#94a3b8","#c084fc","#38bdf8","#2d3348",FONT_SANS,FONT_SANS,FONT_MONO,"8px","none","","Deep midnight-indigo docs theme with soft violet accents and balanced sidebar rhythm.","Static site generators, content frameworks, and modern developer portals."],
  ["Wikipedia Neutral Encyclopedia","Developer Docs & Knowledge Portals","docs-portal","High","#ffffff","#ffffff","#f8f9fa","#202122","#54595d","#3366cc","#0b0080","#a2a9b1",FONT_BASK,FONT_SANS,FONT_IBM,"0px","none","","Maximum neutrality and zero marketing bias: classic blue links, clean rules, and dense TOCs.","Public encyclopedias, research glossaries, and community archives."],
  ["Academic LaTeX Monograph","Developer Docs & Knowledge Portals","editorial","High","#fdfdfd","#fdfdfd","#f4f4f4","#111111","#525252","#b31b1b","#1d4ed8","#cccccc",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Scholarly preprint clarity with crisp serif body copy and formal section numbering.","University lab websites, open textbooks, and research group publications."],

  // CAT 9: Retro Web, OS Nostalgia & Terminals (081–090)
  ["Macintosh System 7 Web","Retro Web, OS Nostalgia & Terminals","retro-os","Med","#cccccc","#ffffff","#eeeeee","#000000","#444444","#000000","#333333","#000000",FONT_SANS,FONT_SANS,FONT_MONO,"0px","none","","Crisp 1-bit monochrome desktop window chrome evoking classic 1991 Macintosh charm.","Nostalgic indie homepages, creative portfolios, and retro web toys."],
  ["Windows 95 Classic Portal","Retro Web, OS Nostalgia & Terminals","retro-os","Med","#008080","#c0c0c0","#ffffff","#000000","#404040","#000080","#008000","#808080",FONT_SANS,FONT_SANS,FONT_MONO,"0px","none","","Iconic teal desktop, battleship-gray 3D bevels, and unmistakable navy titlebars.","Retro-themed product launches, indie games, and nostalgic personal sites."],
  ["NeXTSTEP Workstation Web","Retro Web, OS Nostalgia & Terminals","retro-os","High","#555555","#cccccc","#e5e5e5","#000000","#333333","#000000","#444444","#333333",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Disciplined 4-shade grayscale workstation precision with crisp architectural bevels.","UNIX enthusiast sites, classic computing archives, and minimalist dev sites."],
  ["Amiga Workbench Pixel","Retro Web, OS Nostalgia & Terminals","retro-os","Med","#0055aa","#0055aa","#003d7a","#ffffff","#cce0ff","#ff8800","#ffffff","#ffffff",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Unmistakable royal blue, bright orange, and stark white retro workstation chrome.","Demoscene websites, chiptune labels, and retro hardware communities."],
  ["Poolsuite Summer Vapor","Retro Web, OS Nostalgia & Terminals","retro-os","Low","#f5d6c6","#fdf3eb","#f4e4d7","#261c1a","#6e554e","#e85d75","#2a9d8f","#261c1a",FONT_PLAY,FONT_SANS,FONT_MONO,"2px","none","","Sun-drenched 1980s Palm Springs resort nostalgia framed in playful retro OS windows.","Lifestyle brands, summer campaigns, and nostalgic internet radio sites."],
  ["1996 Raw HTML Directory","Retro Web, OS Nostalgia & Terminals","retro-os","High","#ffffff","#ffffff","#f0f0f0","#000000","#4a4a4a","#0000ee","#551a8b","#808080",FONT_SERIF,FONT_SERIF,FONT_MONO,"0px","none","","Unstyled Times-style serif, default cobalt links, and zero-overhead instant loading.","Ultra-fast personal directories, web rings, and minimalist hacker homepages."],
  ["Green Phosphor VT100 Site","Retro Web, OS Nostalgia & Terminals","terminal-web","High","#020a04","#041408","#07220e","#4dff7a","#22a846","#4dff7a","#a3ffbe","#145224",FONT_VT,FONT_MONO,FONT_MONO,"0px","none","fx-scanlines","Monochrome P31 green phosphor CRT terminal with crisp scanline texture.","Hacker homepages, interactive CLI portfolios, and retro sci-fi sites."],
  ["Amber CRT Hacker Home","Retro Web, OS Nostalgia & Terminals","terminal-web","High","#0a0702","#140e04","#1f1606","#ffb347","#b87a24","#ffb347","#ffe0a3","#4d3310",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","fx-scanlines","Warm P3 amber phosphor glow delivering effortless late-night monospace legibility.","Security researcher blogs, UNIX dotfiles sites, and indie CLI tools."],
  ["Arch Linux Minimal TUI","Retro Web, OS Nostalgia & Terminals","terminal-web","High","#0c0e12","#13171f","#1b212c","#e2e8f0","#8b98ab","#38bdf8","#22c55e","#2b3444",FONT_MONO,FONT_MONO,FONT_MONO,"0px","none","","Clean text-user-interface web aesthetic with crisp ANSI cyan and green accents.","Open-source CLI docs, Linux communities, and keyboard-first dev blogs."],
  ["Cyberdeck Neon Terminal","Retro Web, OS Nostalgia & Terminals","terminal-web","High","#07060d","#100d1c","#18142b","#f1f5f9","#94a3b8","#00f5d4","#ff2a85","#2c244d",FONT_SPACEMONO,FONT_MONO,FONT_MONO,"0px","none","fx-scanlines","High-voltage cyan and magenta terminal framing inspired by cyberpunk hardware decks.","CTF competitions, indie synth sites, and cyberpunk worldbuilding portals."],

  // CAT 10: Architectural, Technical & Spec Web (091–100)
  ["Architectural Cyan Blueprint","Architectural, Technical & Spec Web","blueprint-spec","High","#0b3d6b","#0e497e","#083259","#ffffff","#b8d8f8","#38bdf8","#fde047","rgba(255,255,255,0.42)",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-blueprint","Classic cyanotype architectural drafting sheet with formal title block and grid.","Architecture firms, engineering product specs, and hardware launch sheets."],
  ["Vellum Drafting Spec","Architectural, Technical & Spec Web","blueprint-spec","High","#f7f5ee","#fbfaf5","#efece2","#1e293b","#526075","#0369a1","#b91c1c","#94a3b8",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Translucent drafting vellum aesthetic with crisp technical ink and coordinate rules.","Printable technical specifications, industrial catalogs, and studio specs."],
  ["Aerospace Flight Manual","Architectural, Technical & Spec Web","blueprint-spec","High","#0a0f14","#111921","#192430","#e6f1ff","#8ca3ba","#00e5a0","#ffaa00","#243447",FONT_IBM,FONT_IBM,FONT_IBM,"0px","none","fx-grid-bg","Precision aerospace manual with numbered callouts, crisp gridlines, and signal green.","Aerospace startups, robotics companies, and deep-tech engineering sites."],
  ["Braun Hardware Datasheet","Architectural, Technical & Spec Web","blueprint-spec","Med","#eceae4","#f5f3ee","#e2dfd8","#1a1a1a","#5c5952","#e65300","#1f2937","#c7c3ba",FONT_IBMSANS,FONT_IBMSANS,FONT_IBM,"2px","none","fx-dot-bg","Clean German hardware specification sheet uniting warm aluminum tones with precision tables.","Consumer hardware product pages, audio gear specs, and lab equipment sites."],
  ["Figma Canvas Spec Site","Architectural, Technical & Spec Web","blueprint-spec","Med","#f5f5f5","#ffffff","#ebebeb","#1e1e1e","#5c5c5c","#0d99ff","#9747ff","#d4d4d4",FONT_SANS,FONT_SANS,FONT_MONO,"4px","none","fx-grid-bg","Design-canvas aesthetic with redline measurement guides and crisp blue/purple annotations.","Design system documentation, component showcases, and plugin landing pages."],
  ["Topographic Field Guide","Architectural, Technical & Spec Web","blueprint-spec","Med","#f4efe6","#f8f4ec","#ebe4d6","#2c3531","#55635d","#2d6a4f","#b5651d","#c2b8a3",FONT_SERIF,FONT_IBM,FONT_IBM,"0px","none","fx-paper-grain","USGS cartographic earth tones, neatline borders, and expedition-ready clarity.","Outdoor gear brands, climate research portals, and field expedition guides."],
  ["E-Ink Matte Reader","Architectural, Technical & Spec Web","editorial","Low","#ecece6","#ecece6","#e2e2da","#1a1a1a","#4f4f4a","#1a1a1a","#404040","#c8c8be",FONT_BASK,FONT_SERIF,FONT_IBM,"0px","none","","Zero-glare matte e-paper contrast engineered for calm, eye-strain-free reading.","Digital books, offline-first essays, and calm reader-mode websites."],
  ["Chalkboard Seminar Site","Architectural, Technical & Spec Web","editorial","Med","#1e2d24","#1e2d24","#17231c","#f0f4f1","#b5c9bd","#fde047","#93c5fd","rgba(255,255,255,0.24)",FONT_SERIF,FONT_SERIF,FONT_IBM,"0px","none","","Slate-green classroom chalkboard with chalk-white prose and warm yellow highlights.","University course sites, math/physics blogs, and interactive lecture notes."],
  ["High-Contrast WCAG AAA","Architectural, Technical & Spec Web","docs-portal","Med","#ffffff","#ffffff","#f0f0f0","#000000","#1f1f1f","#0000aa","#006600","#000000",FONT_SANS,FONT_SANS,FONT_IBM,"2px","none","","Uncompromising 21:1 text contrast, explicit focus rings, and zero visual ambiguity.","Government services, public utilities, and accessibility-first web standards."],
  ["Zen Typographic Manifesto","Architectural, Technical & Spec Web","swiss-grid","Low","#ffffff","#ffffff","#fafafa","#111111","#666666","#111111","#525252","#e5e5e5",FONT_SANS,FONT_SANS,FONT_IBM,"0px","none","","Reduces a website to pure typographic proportion, generous whitespace, and quiet intent.","Company manifestos, open-letter microsites, and timeless brand statements."]
];

const PRESETS = RAW_PRESETS.map((r, idx) => {
  const num = String(idx + 1).padStart(3, '0');
  return {
    id: idx + 1,
    num,
    code: num,
    name: r[0],
    category: r[1],
    archetype: r[2],
    density: r[3],
    theme: {
      bg: r[4],
      surface: r[5],
      surface2: r[6],
      text: r[7],
      muted: r[8],
      accent: r[9],
      accent2: r[10],
      border: r[11],
      fontHead: r[12],
      fontBody: r[13],
      fontMono: r[14],
      radius: r[15],
      shadow: r[16],
      extra: r[17]
    },
    philosophy: r[18],
    bestFor: r[19]
  };
});

function toHexColor(cssColor) {
  if (!cssColor) return '#000000';
  const s = String(cssColor).trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hexMatch) {
    let h = hexMatch[1].toLowerCase();
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return '#' + h;
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (rgbMatch) {
    const toByte = n => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
    return '#' + toByte(rgbMatch[1]) + toByte(rgbMatch[2]) + toByte(rgbMatch[3]);
  }
  const hslMatch = /^hsla?\(\s*([-\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(s);
  if (hslMatch) {
    const h = (((Number(hslMatch[1]) % 360) + 360) % 360) / 360;
    const sat = Math.max(0, Math.min(1, Number(hslMatch[2]) / 100));
    const lit = Math.max(0, Math.min(1, Number(hslMatch[3]) / 100));
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    let r, g, b;
    if (sat === 0) {
      r = g = b = lit;
    } else {
      const q = lit < 0.5 ? lit * (1 + sat) : lit + sat - lit * sat;
      const p = 2 * lit - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    const toByte = v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
    return '#' + toByte(r) + toByte(g) + toByte(b);
  }
  return '#000000';
}

const COLOR_TOKENS = [
  { key: 'bg', short: 'BG', label: 'Background', cssVar: '--w-bg' },
  { key: 'surface', short: 'Srf', label: 'Surface', cssVar: '--w-surface' },
  { key: 'surface2', short: 'Srf2', label: 'Surface 2', cssVar: '--w-surface2' },
  { key: 'text', short: 'Txt', label: 'Text', cssVar: '--w-text' },
  { key: 'muted', short: 'Mut', label: 'Muted', cssVar: '--w-muted' },
  { key: 'accent', short: 'Acc', label: 'Accent', cssVar: '--w-accent' },
  { key: 'accent2', short: 'Acc2', label: 'Accent 2', cssVar: '--w-accent2' },
  { key: 'border', short: 'Bdr', label: 'Border', cssVar: '--w-border' }
];

const COLOR_STYLES = [
  { id: 'architectural-cyan-blueprint', label: 'Architectural Cyan Blueprint (Dark)', colors: { bg: '#0b3d6b', surface: '#0e497e', surface2: '#083259', text: '#ffffff', muted: '#b8d8f8', accent: '#38bdf8', accent2: '#fde047', border: '#7395b4' } },
  { id: 'minimalism', label: 'Minimalism (Dark)', colors: { bg: '#0a0a0a', surface: '#151515', surface2: '#1e1e1e', text: '#f5f5f5', muted: '#9e9e9e', accent: '#c251ec', accent2: '#7a31c4', border: '#3a3a3a' } },
  { id: 'crisp-paper', label: 'Crisp Paper (Light)', colors: { bg: '#f8fafc', surface: '#ffffff', surface2: '#f1f5f9', text: '#0f172a', muted: '#64748b', accent: '#2563eb', accent2: '#0ea5e9', border: '#cbd5e1' } },
  { id: 'warm-editorial', label: 'Warm Editorial (Light)', colors: { bg: '#faf6f0', surface: '#fffdf9', surface2: '#f2ebe0', text: '#1f1b18', muted: '#6e645b', accent: '#b45309', accent2: '#0f766e', border: '#ddd3c5' } }
];

const ORIGINAL_COLORS = PRESETS.map(p => Object.fromEntries(COLOR_TOKENS.map(tok => [tok.key, p.theme[tok.key]])));

function isPresetCustomized(idx) {
  const orig = ORIGINAL_COLORS[idx], t = PRESETS[idx].theme;
  return COLOR_TOKENS.some(tok => t[tok.key] !== orig[tok.key]);
}

function resetPresetColors(idx) {
  const orig = ORIGINAL_COLORS[idx], t = PRESETS[idx].theme;
  COLOR_TOKENS.forEach(tok => { t[tok.key] = orig[tok.key]; });
}

function resetAllPresetColors() {
  PRESETS.forEach((_, idx) => resetPresetColors(idx));
}


    /* ========================================================================
       5. CONTROLLER, PICKER, GALLERY & KEYBOARD NAVIGATION
       ======================================================================== */
    let currentIndex = 0;
    let hasRenderedInitial = false;
    const viewHistory = [];
    const MAX_VIEW_HISTORY = 100;
    let activeGalleryCat = "All";
    let galleryPage = 0;
    const GALLERY_PAGE_SIZE = 9;
    let autoFit = true;

    const ARCH_DESIGN_WIDTH = {
      'saas-landing': 1320,
      'editorial': 1120,
      'agency-split': 1360,
      'bento': 1340,
      'brutalist': 1320,
      'docs-portal': 1360,
      'minimal-portfolio': 1180,
      'swiss-grid': 1360,
      'ai-slop': 1360,
      'broadsheet': 1220,
      'luxury-atelier': 1280,
      'retro-os': 1240,
      'terminal-web': 1160,
      'blueprint-spec': 1360
    };

    const stage = document.getElementById('website-stage');
    const scaleFrame = document.getElementById('website-scale-frame');
    const contentEl = document.getElementById('website-content');
    const selectEl = document.getElementById('style-select');
    const fitBtn = document.getElementById('btn-fit');
    const undoBtn = document.getElementById('btn-undo');
    const mobileUndoBtn = document.getElementById('btn-mobile-undo');
    const mobileExportBtn = document.getElementById('btn-mobile-export');
    const mobilePaletteBtn = document.getElementById('btn-mobile-palette');
    const mobileMediaQuery = window.matchMedia('(max-width: 640px)');
    function isMobileViewport() {
      return mobileMediaQuery.matches;
    }
    const galleryModal = document.getElementById('gallery-modal');
    const galleryGrid = document.getElementById('gallery-grid');
    const galleryCats = document.getElementById('gallery-cats');
    const gallerySearch = document.getElementById('gallery-search');
    const galleryPagerInfo = document.getElementById('gallery-pager-info');
    const galleryPrevBtn = document.getElementById('btn-gallery-prev');
    const galleryNextBtn = document.getElementById('btn-gallery-next');
    const explorerChrome = document.getElementById('explorer-chrome');
    const floatingConsole = document.getElementById('floating-console');
    const consoleHandle = document.getElementById('console-handle');
    const restoreBtn = document.getElementById('restore-chrome-btn');
    const chromePaletteEl = document.getElementById('chrome-palette');
    const paletteModal = document.getElementById('palette-modal');
    const paletteListEl = document.getElementById('palette-list');
    const paletteResetBtn = document.getElementById('btn-palette-reset');
    const paletteConfirmBtn = document.getElementById('btn-palette-confirm');
    const paletteCancelBtn = document.getElementById('btn-palette-cancel');
    const galleryColorStyleEl = document.getElementById('gallery-color-style');
    const galleryColorSwatchesEl = document.getElementById('gallery-color-swatches');

    const paletteDraftControls = {};
    let draftColors = {};
    let chromePaletteBtn = null;
    let colorRenderRaf = null;

    function initChromePalette() {
      chromePaletteEl.innerHTML = '';
      chromePaletteBtn = document.createElement('button');
      chromePaletteBtn.type = 'button';
      chromePaletteBtn.id = 'btn-open-palette';
      chromePaletteBtn.className = 'chrome-btn chrome-palette-btn';
      chromePaletteBtn.title = 'Customize Website Colors';
      chromePaletteBtn.setAttribute('aria-label', 'Customize Website Colors');
      chromePaletteBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"></path></svg>';
      chromePaletteBtn.addEventListener('click', openPaletteModal);
      chromePaletteEl.appendChild(chromePaletteBtn);

      paletteListEl.innerHTML = '';
      COLOR_TOKENS.forEach(tok => {
        const li = document.createElement('li');
        const label = document.createElement('label');
        label.className = 'palette-row';
        label.title = `Click to customize ${tok.label} color`;

        const name = document.createElement('span');
        name.className = 'palette-row-name';
        name.textContent = tok.label;

        const control = document.createElement('span');
        control.className = 'palette-row-control';

        const hexEl = document.createElement('span');
        hexEl.className = 'palette-row-hex';

        const dot = document.createElement('span');
        dot.className = 'palette-row-dot';

        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'color-chip-input';
        input.setAttribute('aria-label', `${tok.label} color`);
        input.addEventListener('input', e => {
          draftColors[tok.key] = e.target.value;
          syncPaletteDraft();
        });

        control.append(hexEl, dot);
        label.append(name, control, input);
        li.appendChild(label);
        paletteListEl.appendChild(li);
        paletteDraftControls[tok.key] = { label, dot, hexEl, input, tok };
      });

      paletteResetBtn.addEventListener('click', () => {
        const orig = ORIGINAL_COLORS[currentIndex];
        COLOR_TOKENS.forEach(tok => { draftColors[tok.key] = orig[tok.key]; });
        syncPaletteDraft();
      });

      paletteConfirmBtn.addEventListener('click', confirmPaletteModal);
      paletteCancelBtn.addEventListener('click', closePaletteModal);
      paletteModal.addEventListener('click', e => {
        if (e.target === paletteModal) closePaletteModal();
      });
    }

    function openPaletteModal() {
      const t = PRESETS[currentIndex].theme;
      draftColors = {};
      COLOR_TOKENS.forEach(tok => { draftColors[tok.key] = t[tok.key]; });
      syncPaletteDraft();
      paletteModal.classList.add('open');
    }

    function closePaletteModal() {
      paletteModal.classList.remove('open');
    }

    function confirmPaletteModal() {
      const p = PRESETS[currentIndex], t = p.theme;
      COLOR_TOKENS.forEach(tok => {
        if (draftColors[tok.key] !== undefined) {
          t[tok.key] = draftColors[tok.key];
          stage.style.setProperty(tok.cssVar, t[tok.key]);
          if (tok.key === 'border') stage.style.setProperty('--w-grid-line', t[tok.key]);
        }
      });
      closePaletteModal();
      syncChromePalette();

      if (colorRenderRaf) cancelAnimationFrame(colorRenderRaf);
      colorRenderRaf = requestAnimationFrame(() => {
        colorRenderRaf = null;
        const activeP = PRESETS[currentIndex];
        const renderer = Layouts[activeP.archetype] || Layouts['saas-landing'];
        contentEl.innerHTML = renderer(activeP);
        contentEl.querySelectorAll('table').forEach(tbl => {
          if (!tbl.parentElement || !tbl.parentElement.classList.contains('table-scroll')) {
            const wrap = document.createElement('div');
            wrap.className = 'table-scroll';
            tbl.parentNode.insertBefore(wrap, tbl);
            wrap.appendChild(tbl);
          }
        });
        scheduleFit();
      });
      showExportToast(`Updated colors for ${p.name}`);
    }

    function syncPaletteDraft() {
      const orig = ORIGINAL_COLORS[currentIndex];
      let hasDiff = false;
      COLOR_TOKENS.forEach(tok => {
        const ctrl = paletteDraftControls[tok.key];
        if (!ctrl) return;
        const val = draftColors[tok.key];
        const hex = toHexColor(val);
        if (val !== orig[tok.key]) hasDiff = true;
        ctrl.dot.style.background = val;
        ctrl.hexEl.textContent = hex;
        if (ctrl.input.value !== hex) ctrl.input.value = hex;
        ctrl.label.title = `${tok.label}: ${val} (click to edit)`;
      });
      if (paletteResetBtn) paletteResetBtn.disabled = !hasDiff;
    }

    function syncChromePalette() {
      const customized = isPresetCustomized(currentIndex);
      const titleText = customized
        ? 'Customize Website Colors (modified)'
        : 'Customize Website Colors';
      if (chromePaletteBtn) {
        chromePaletteBtn.classList.toggle('active', customized);
        chromePaletteBtn.title = titleText;
      }
      if (mobilePaletteBtn) {
        mobilePaletteBtn.classList.toggle('active', customized);
        mobilePaletteBtn.title = titleText;
      }
    }

    let fitRaf = null;
    function scheduleFit() {
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => {
        fitRaf = null;
        fitWebsite();
      });
    }

    function fitWebsite() {
      const chromeH = explorerChrome.classList.contains('hidden-bar') ? 0 : Math.ceil(explorerChrome.getBoundingClientRect().height);

      if (!autoFit || isMobileViewport()) {
        document.body.classList.remove('auto-fit-active');
        stage.classList.remove('auto-fit');
        stage.style.minHeight = `${Math.max(200, window.innerHeight - chromeH)}px`;
        scaleFrame.style.height = '';
        contentEl.style.position = '';
        contentEl.style.left = '';
        contentEl.style.top = '';
        contentEl.style.width = '100%';
        contentEl.style.transform = '';
        if (!isMobileViewport()) {
          fitBtn.classList.remove('active');
          fitBtn.innerHTML = '⛶ 100% <span class="chrome-kbd">F</span>';
        }
        return;
      }

      document.body.classList.add('auto-fit-active');
      stage.classList.add('auto-fit');
      stage.style.minHeight = '';
      scaleFrame.style.height = '';
      fitBtn.classList.add('active');

      const stageRect = stage.getBoundingClientRect();
      const availW = Math.max(240, stageRect.width > 0 ? Math.floor(stageRect.width) : document.documentElement.clientWidth);
      const availH = Math.max(200, stageRect.height > 0 ? Math.floor(stageRect.height) : (window.innerHeight - chromeH));

      const p = PRESETS[currentIndex];
      const designW = ARCH_DESIGN_WIDTH[p.archetype] || 1320;
      const maxAdaptiveW = Math.max(availW, Math.round(designW * 1.45));

      contentEl.style.position = 'absolute';
      contentEl.style.top = '0';
      contentEl.style.left = '50%';
      contentEl.style.transform = 'translateX(-50%) scale(1)';

      // Pass 1: measure at full viewport width (or archetype minimum width)
      let targetW = Math.max(designW, availW);
      contentEl.style.width = `${targetW}px`;
      let naturalW = Math.max(targetW, contentEl.scrollWidth);
      let naturalH = Math.max(1, contentEl.scrollHeight);

      // Pass 2: if height-constrained, widen the canvas toward the viewport aspect ratio
      // so the website fills the screen cleanly without shrinking into a narrow column
      if (naturalH > availH) {
        const provisionalScaleH = availH / naturalH;
        const idealW = Math.min(maxAdaptiveW, Math.max(targetW, Math.floor(availW / provisionalScaleH)));
        if (idealW > targetW + 24) {
          targetW = idealW;
          contentEl.style.width = `${targetW}px`;
          naturalW = Math.max(targetW, contentEl.scrollWidth);
          naturalH = Math.max(1, contentEl.scrollHeight);
        }
      }

      const scaleW = availW / naturalW;
      const scaleH = availH / naturalH;
      const scale = Math.min(scaleW, scaleH, 1.15);

      const renderedH = naturalH * scale;
      const offsetY = Math.max(0, Math.floor((availH - renderedH) / 2));

      contentEl.style.top = `${offsetY}px`;
      contentEl.style.transform = `translateX(-50%) scale(${scale.toFixed(4)})`;
      scaleFrame.style.height = `${availH}px`;

      const pct = Math.round(scale * 100);
      fitBtn.innerHTML = `⛶ ${escapeHtml(pct)}% <span class="chrome-kbd">F</span>`;
    }

    // Populate grouped <select>
    function initDropdown() {
      const categories = [...new Set(PRESETS.map(p => p.category))];
      categories.forEach(cat => {
        const grp = document.createElement('optgroup');
        grp.label = cat;
        PRESETS.filter(p => p.category === cat).forEach(p => {
          const opt = document.createElement('option');
          opt.value = p.id - 1;
          opt.textContent = `${p.code} — ${p.name}`;
          grp.appendChild(opt);
        });
        selectEl.appendChild(grp);
      });
    }

    function updateUndoButton() {
      const isEmpty = viewHistory.length === 0;
      const title = isEmpty
        ? 'Undo to Previous Viewed Style (Z)'
        : `Undo to ${PRESETS[viewHistory[viewHistory.length - 1]].code} — ${PRESETS[viewHistory[viewHistory.length - 1]].name} (Z)`;
      if (undoBtn) {
        undoBtn.disabled = isEmpty;
        undoBtn.title = title;
      }
      if (mobileUndoBtn) {
        mobileUndoBtn.disabled = isEmpty;
        mobileUndoBtn.title = title;
      }
    }

    function undoLastView() {
      if (viewHistory.length === 0) return;
      const prevIndex = viewHistory.pop();
      renderPreset(prevIndex, false);
    }

    // Apply active preset to DOM stage
    function renderPreset(index, recordHistory = true) {
      const nextIndex = (index + PRESETS.length) % PRESETS.length;
      if (hasRenderedInitial && recordHistory && nextIndex !== currentIndex) {
        viewHistory.push(currentIndex);
        if (viewHistory.length > MAX_VIEW_HISTORY) {
          viewHistory.shift();
        }
      }
      hasRenderedInitial = true;
      currentIndex = nextIndex;
      const p = PRESETS[currentIndex];
      const t = p.theme;

      // Update CSS variables on #website-stage
      stage.className = [t.extra || '', autoFit ? 'auto-fit' : ''].filter(Boolean).join(' ');
      stage.style.setProperty('--w-bg', t.bg);
      stage.style.setProperty('--w-surface', t.surface);
      stage.style.setProperty('--w-surface2', t.surface2);
      stage.style.setProperty('--w-text', t.text);
      stage.style.setProperty('--w-muted', t.muted);
      stage.style.setProperty('--w-accent', t.accent);
      stage.style.setProperty('--w-accent2', t.accent2);
      stage.style.setProperty('--w-border', t.border);
      stage.style.setProperty('--w-font-head', t.fontHead);
      stage.style.setProperty('--w-font-body', t.fontBody);
      stage.style.setProperty('--w-font-mono', t.fontMono);
      stage.style.setProperty('--w-radius', t.radius);
      stage.style.setProperty('--w-shadow', t.shadow);
      stage.style.setProperty('--w-grid-line', t.border);

      // Render structural layout HTML
      const renderer = Layouts[p.archetype] || Layouts['saas-landing'];
      contentEl.innerHTML = renderer(p);

      // Ensure any tables can scroll cleanly when not in Auto-Fit mode
      contentEl.querySelectorAll('table').forEach(tbl => {
        if (!tbl.parentElement || !tbl.parentElement.classList.contains('table-scroll')) {
          const wrap = document.createElement('div');
          wrap.className = 'table-scroll';
          tbl.parentNode.insertBefore(wrap, tbl);
          wrap.appendChild(tbl);
        }
      });

      // Sync toolbar
      selectEl.value = currentIndex;
      document.getElementById('badge-arch').textContent = p.archetype.toUpperCase();
      document.getElementById('badge-density').textContent = p.density.toUpperCase();
      const styleCell = document.getElementById('cell-style');
      if (styleCell && ARCH_META[p.archetype]) {
        styleCell.title = `Layout Archetype: ${ARCH_META[p.archetype].label} — ${p.philosophy}`;
      }
      const exportBtn = document.getElementById('btn-export-skill');
      if (exportBtn) {
        exportBtn.title = `Download ${getSkillFilename(p)} (E)`;
      }
      if (mobileExportBtn) {
        mobileExportBtn.title = `Download ${getSkillFilename(p)}`;
      }
      syncChromePalette();
      updateUndoButton();

      scheduleFit();
    }


/* ========================================================================
   6. WEBSITE DESIGN SKILL TEMPLATE ENGINE & MARKDOWN EXPORTER
   ======================================================================== */
const GOOGLE_FONT_FAMILIES = {
  'Inter': 'Inter:wght@400;500;600;700;800;900',
  'Space Grotesk': 'Space+Grotesk:wght@400;500;600;700',
  'EB Garamond': 'EB+Garamond:ital,wght@0,400;0,600;1,400',
  'Playfair Display': 'Playfair+Display:ital,wght@0,500;0,700;0,800;1,500',
  'Libre Baskerville': 'Libre+Baskerville:ital,wght@0,400;0,700;1,400',
  'Cormorant Garamond': 'Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400',
  'IBM Plex Sans': 'IBM+Plex+Sans:wght@400;500;600;700',
  'IBM Plex Mono': 'IBM+Plex+Mono:wght@400;500;600;700',
  'JetBrains Mono': 'JetBrains+Mono:wght@400;500;600;700',
  'Space Mono': 'Space+Mono:wght@400;700',
  'VT323': 'VT323'
};

const SKILL_ARCH_WIDTH = {
  'saas-landing': 1320,
  'editorial': 1120,
  'agency-split': 1360,
  'bento': 1340,
  'brutalist': 1320,
  'docs-portal': 1360,
  'minimal-portfolio': 1180,
  'swiss-grid': 1360,
  'ai-slop': 1360,
  'broadsheet': 1220,
  'luxury-atelier': 1280,
  'retro-os': 1240,
  'terminal-web': 1160,
  'blueprint-spec': 1360
};

const FX_CSS_SNIPPETS = {
  'fx-scanlines': `/* Subtle CRT scanline overlay */
.website-stage::after {
  content: "";
  position: fixed;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    0deg,
    rgba(0, 0, 0, 0.14) 0px,
    rgba(0, 0, 0, 0.14) 1px,
    transparent 1px,
    transparent 3px
  );
  z-index: 50;
}`,
  'fx-grid-bg': `/* Precision architectural coordinate grid */
.website-stage {
  background-image:
    linear-gradient(to right, var(--w-border) 1px, transparent 1px),
    linear-gradient(to bottom, var(--w-border) 1px, transparent 1px);
  background-size: 28px 28px;
}`,
  'fx-paper-grain': `/* Tactile editorial paper dot grain */
.website-stage {
  background-image: radial-gradient(rgba(0, 0, 0, 0.035) 1px, transparent 0);
  background-size: 16px 16px;
}`,
  'fx-dot-bg': `/* Subtle dot-matrix canvas backdrop */
.website-stage {
  background-image: radial-gradient(var(--w-border) 1.25px, transparent 1.25px);
  background-size: 20px 20px;
}`,
  'fx-blueprint': `/* Dual-scale cyanotype drafting grid */
.website-stage {
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.12) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.12) 1px, transparent 1px),
    linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
  background-size: 100px 100px, 100px 100px, 20px 20px, 20px 20px;
}`,
  'fx-glass-orbs': `/* Ambient blurred radial glow orbs behind frosted surfaces */
.website-stage {
  background-image:
    radial-gradient(circle at 18% 15%, color-mix(in srgb, var(--w-accent) 26%, transparent), transparent 42%),
    radial-gradient(circle at 82% 22%, color-mix(in srgb, var(--w-accent2) 22%, transparent), transparent 44%);
}`
};

const DENSITY_GUIDE = {
  Low: 'Expansive negative space (48–96px section rhythm, 24–32px component gaps), monumental headlines, and unhurried single-focus visual breathing room.',
  Med: 'Balanced web cadence (40–64px section rhythm, 16–24px grid gaps), clear primary-vs-secondary hierarchy, and crisp multi-column scannability.',
  High: 'Compact editorial or reference density (20–32px section rhythm, 10–16px gaps), tight metadata rows, and high information throughput per viewport.'
};

const ARCH_SKILL_SPECS = {
  'saas-landing': {
    navigation: 'Sticky top navigation bar (`height: 64px`) with brand wordmark left, 4–5 concise section links centered, and sign-in + primary CTA button right.',
    hero: 'Centered or split high-impact hero featuring an eyebrow announcement pill, bold display H1 (`clamp(2.5rem, 5vw, 4.25rem)`), 2-line value proposition, dual CTA buttons, and crisp product showcase frame.',
    cadence: 'Alternating conversion rhythm: logo trust strip -> 3-column core feature grid -> deep-dive alternating feature spotlight -> 3-tier pricing cards -> testimonial band.',
    footer: '4-column structured sitemap footer with brand summary, product/resource/company link columns, newsletter input, and legal colophon.',
    structure: 'Full-width section bands constrained to `max-width: 1240px` inner containers with consistent vertical rhythm and subtle 1px horizontal dividers.',
    gridCss: `.arch-saas { max-width: 1240px; margin: 0 auto; padding: 0 28px 72px; }
.saas-nav { display: flex; align-items: center; justify-content: space-between; height: 64px; border-bottom: 1px solid var(--w-border); }
.saas-features { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.saas-pricing { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; align-items: stretch; }`,
    components: 'Sticky header nav, eyebrow release badge, dual primary/secondary CTAs, feature cards, highlighted recommended pricing tier, and structured multi-column footer.',
    dos: [
      'Keep the primary value proposition and main call-to-action clearly visible above the fold.',
      'Pair every major feature claim with a concrete visual preview, code snippet, or crisp product diagram.',
      'Highlight exactly one recommended pricing tier using `var(--w-accent)` so comparison stays effortless.'
    ],
    donts: [
      'Do not crowd the hero with more than two competing buttons or walls of marketing jargon.',
      'Do not mix inconsistent border radii or unrelated accent hues across feature and pricing sections.',
      'Do not hide navigation links or pricing clarity behind ambiguous hover-only menus.'
    ]
  },
  'editorial': {
    navigation: 'Restrained single-row masthead with publication title, issue/date label, and 3–4 quiet section links separated by a crisp bottom hairline.',
    hero: 'Full-width editorial opener with category kicker, generous serif display title, deck subtitle, author byline, reading time, and optional captioned lead figure.',
    cadence: 'Single-column prose body constrained to `62–68ch` measure paired with optional right-margin sidenotes, ruled pull quotes, section subheads, and full-bleed chapter dividers.',
    footer: 'Quiet colophon footer with newsletter subscription form, issue archive links, and publication masthead credits.',
    structure: 'Asymmetric reading grid (`minmax(0, 68ch) 240px`) centered in a calm canvas (`max-width: 1120px`) with generous line-height (`1.7`) and vertical whitespace.',
    gridCss: `.arch-editorial { max-width: 1120px; margin: 0 auto; padding: 36px 28px 84px; line-height: 1.7; }
.ed-body-grid { display: grid; grid-template-columns: minmax(0, 68ch) 240px; gap: 48px; align-items: start; }
.ed-pullquote { border-left: 3px solid var(--w-accent); padding: 8px 0 8px 20px; font-family: var(--w-font-head); font-size: 1.4rem; }`,
    components: 'Editorial masthead, drop-cap opening paragraph, ruled pull quotes, right-margin sidenotes, captioned media frames, and issue archive footer.',
    dos: [
      'Constrain body text width to `62–68ch` with `1.65–1.75` line-height for effortless long-form reading.',
      'Establish clear typographic hierarchy using scale, weight, and italics rather than boxed containers.',
      'Place contextual annotations in margin sidenotes or clean inline callouts without breaking reading flow.'
    ],
    donts: [
      'Do not wrap paragraphs in drop-shadowed cards or heavy tinted UI boxes.',
      'Do not stretch body copy across full 1400px desktop widths.',
      'Do not interrupt essays with aggressive pop-up banners or noisy decorative icons.'
    ]
  },
  'agency-split': {
    navigation: 'Minimal edge-to-edge header with studio wordmark left, current city/time or availability dot centered, and Work / Studio / Contact links right.',
    hero: 'Asymmetric 50/50 split hero pairing an oversized grotesque studio statement and CTA on one side with a bold art-directed case-study frame on the other.',
    cadence: 'Staggered 2-column case-study showcase (alternating aspect ratios), concise capabilities matrix, client logo/name index, and studio ethos band.',
    footer: 'Monumental full-width contact invitation ("Start a project") with direct email link, studio office addresses, and social links.',
    structure: 'Widescreen studio canvas (`max-width: 1360px`) balancing asymmetric split columns (`1.15fr / 1fr`) with disciplined horizontal hairlines and generous vertical pacing.',
    gridCss: `.arch-agency { max-width: 1360px; margin: 0 auto; padding: 0 32px 72px; }
.agency-hero { display: grid; grid-template-columns: 1.15fr 1fr; gap: 36px; align-items: end; padding: 56px 0; }
.agency-work { display: grid; grid-template-columns: repeat(2, 1fr); gap: 28px; }`,
    components: 'Split-screen hero, numbered case-study cards with discipline tags, expandable or ruled capability rows, and oversized typographic contact footer.',
    dos: [
      'Let bold typographic scale contrast and strong visual framing carry the studio personality.',
      'Tag every case study clearly with client name, year, and concise discipline scope.',
      'Make contacting the studio effortless with a prominent closing invitation and direct email.'
    ],
    donts: [
      'Do not clutter project showcases with dense paragraphs over imagery.',
      'Do not use generic stock-SaaS gradients or clichéd 3-column icon grids.',
      'Do not break alignment across the split-hero and staggered case-study columns.'
    ]
  },
  'bento': {
    navigation: 'Clean floating or hairline-ruled top bar with brand mark, concise pill navigation links, and a single crisp action button.',
    hero: 'Compact, punchy headline intro leading directly into a multi-span 4-column asymmetric bento grid above the fold.',
    cadence: 'Modular 4-column tile showcase combining `2x2` hero feature blocks, `1x1` highlight cards, `2x1` wide narrative/media tiles, and a crisp closing CTA tile.',
    footer: 'Compact single-row or 3-column bento footer aligned cleanly to the outer grid margins.',
    structure: 'Asymmetric 4-column CSS Grid (`repeat(4, 1fr)`, `16px` gap) inside `max-width: 1340px` where every tile shares unified padding, border, and corner radius.',
    gridCss: `.arch-bento { max-width: 1340px; margin: 0 auto; padding: 24px 28px 64px; }
.bento-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
.bento-tile { background: var(--w-surface); border: 1px solid var(--w-border); border-radius: var(--w-radius); padding: 22px; }
.bento-span-2 { grid-column: span 2; }`,
    components: 'Unified bento surface cards, 2-column hero showcase tile, 1-column spotlight tiles, micro-badge headers, and full-width closing callout tile.',
    dos: [
      'Give each bento tile exactly one clear concept (one feature, one quote, one visual, or one CTA).',
      'Vary tile spans (`span 1`, `span 2`, `span 4`) intentionally to create clear focal hierarchy.',
      'Keep outer grid gaps, internal padding, and corner radii strictly consistent across all tiles.'
    ],
    donts: [
      'Do not cram multiple competing lists, forms, or buttons into a single small tile.',
      'Do not leave awkward orphan gaps at the end of a grid row on desktop.',
      'Do not mix sharp 0px tiles with deeply rounded tiles on the same grid.'
    ]
  },
  'brutalist': {
    navigation: 'Thick 3px-bordered top bar divided into raw clickable cells with uppercase labels and an inverted high-contrast CTA block.',
    hero: 'Loud full-width or asymmetric manifesto banner with massive uppercase display typography, index tags (`01`, `02`), and hard `6px 6px 0` offset shadow frames.',
    cadence: 'Exposed blocky sections with stark color fills, bold numbered feature/project boxes, high-contrast marquee or ticker strip, and raw bordered FAQ or manifesto list.',
    footer: 'Heavy 3px-bordered footer grid with oversized brand stamp, stark link columns, and unapologetic copyright block.',
    structure: 'Raw structural block layout (`max-width: 1320px`) driven by `3px solid var(--w-border)` outlines, hard unblurred offset shadows, and strictly `0px` (or crisp minimal) corners.',
    gridCss: `.arch-brutalist { max-width: 1320px; margin: 0 auto; padding: 24px 24px 64px; }
.brut-card { background: var(--w-surface); border: 3px solid var(--w-border); box-shadow: 6px 6px 0 var(--w-border); padding: 20px; }
.brut-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 20px; }`,
    components: 'Inverted uppercase header banner, 3px-bordered block cards with hard offset shadows, numbered index badges, and tactile press-shift buttons.',
    dos: [
      'Use crisp 2–3px solid borders and hard unblurred offset shadows (`6px 6px 0`).',
      'Maintain unapologetic high contrast between text, borders, and saturated accent blocks.',
      'Pair oversized uppercase display headings with stark monospace metadata.'
    ],
    donts: [
      'Do not soften the layout with blurred drop shadows, frosted glass, or subtle gradients.',
      'Do not use low-contrast muted gray text on bright colored surfaces.',
      'Do not dilute heavy structural frames with delicate hairline accents.'
    ]
  },
  'docs-portal': {
    navigation: 'Sticky utility top bar (`height: 56px`) containing product docs title, version badge, search input trigger (`⌘K`), and top-level section tabs (Guides, Reference, Changelog).',
    hero: 'Crisp breadcrumb trail, clear H1 page title, concise lead summary, and quickstart callout or install command right at the top of the central column.',
    cadence: '3-pane documentation layout: scrollable left sidebar tree -> central prose, tabbed code blocks, parameter tables, and callout admonitions -> right "On This Page" sticky TOC + Prev/Next page links.',
    footer: 'Compact documentation footer inside the central column with "Edit this page" link, last-updated timestamp, and community/license links.',
    structure: 'Three-column documentation shell (`250px / minmax(0, 1fr) / 210px`) constrained to `max-width: 1360px` for fast scanning and zero-friction code copying.',
    gridCss: `.arch-docs { max-width: 1360px; margin: 0 auto; display: grid; grid-template-columns: 250px minmax(0, 1fr) 210px; gap: 32px; padding: 24px 24px 64px; }
.docs-sidebar { border-right: 1px solid var(--w-border); padding-right: 18px; }
.docs-code { background: var(--w-surface2); border: 1px solid var(--w-border); border-radius: var(--w-radius); font-family: var(--w-font-mono); padding: 14px 16px; }`,
    components: 'Search trigger bar, collapsible sidebar tree, breadcrumb header, copyable syntax-highlighted code frames, Info/Warning admonitions, and sticky right TOC.',
    dos: [
      'Keep navigation predictable with persistent left sidebar hierarchy and active-page highlighting.',
      'Format all CLI commands, file paths, and code snippets in `var(--w-font-mono)` with clear copy affordances.',
      'Use semantic callout blocks (Note, Tip, Warning) sparingly to highlight breaking behavior.'
    ],
    donts: [
      'Do not bury essential quickstart steps beneath marketing hero banners.',
      'Do not hide the table of contents or force horizontal overflow on wide code blocks.',
      'Do not use decorative display fonts for technical body copy or API parameter tables.'
    ]
  },
  'minimal-portfolio': {
    navigation: 'Whisper-quiet top bar with designer/studio name left and 2–3 plain-text links (Work, About, Contact) right—zero buttons or clutter.',
    hero: 'Expansive negative space introducing a concise 2–3 sentence biography or thesis statement set in refined typography.',
    cadence: 'Curated index of selected works (ruled tabular list or airy 2-column gallery frames) with year, role, and client metadata, followed by a brief About / Experience ledger.',
    footer: 'Minimal single-line colophon with email address, selected social links, and year.',
    structure: 'Calm single- or two-column showcase (`max-width: 1180px`) where generous margins and hairline dividers let the work speak without UI competition.',
    gridCss: `.arch-portfolio { max-width: 1180px; margin: 0 auto; padding: 40px 32px 84px; }
.port-index-row { display: grid; grid-template-columns: 72px 1.4fr 1fr auto; gap: 16px; padding: 16px 0; border-bottom: 1px solid var(--w-border); align-items: baseline; }
.port-gallery { display: grid; grid-template-columns: repeat(2, 1fr); gap: 32px; }`,
    components: 'Quiet text-only header, concise positioning statement, hairline-ruled project index, clean uncropped media frames, and restrained colophon.',
    dos: [
      'Use generous whitespace and disciplined alignment as the primary visual luxury.',
      'Keep chrome nearly invisible so portfolio pieces remain the unmistakable focal point.',
      'Present dates, roles, and clients with crisp tabular precision.'
    ],
    donts: [
      'Do not add loud floating badges, animated gradient blobs, or unnecessary skill-bar meters.',
      'Do not crowd more than 3–4 links into the top navigation.',
      'Do not wrap every portfolio item in heavy drop shadows or busy borders.'
    ]
  },
  'swiss-grid': {
    navigation: 'Flush-left grid-aligned header anchored beneath a heavy 6px structural rule, displaying title, issue/index code, and disciplined uppercase links.',
    hero: 'Asymmetric `1.4fr / 1fr` typographic hero pairing massive flush-left grotesque display type with small, rigidly aligned metadata and a single signal accent.',
    cadence: 'Strict 3-column or 4-column modular grid separated by solid horizontal rules, numbered section indices (`01`, `02`, `03`), and bold geometric visual blocks.',
    footer: 'Grid-locked structural footer with heavy top rule, aligned address/index columns, and stark typographic colophon.',
    structure: 'International Typographic Style layout (`max-width: 1360px`) built on explicit column tracks, heavy `4–6px` horizontal rules, and sharp `0px` geometry.',
    gridCss: `.arch-swiss { max-width: 1360px; margin: 0 auto; padding: 28px 28px 64px; }
.swiss-rule-heavy { height: 6px; background: var(--w-text); margin: 16px 0; }
.swiss-hero { display: grid; grid-template-columns: 1.4fr 1fr; gap: 28px; align-items: end; }
.swiss-cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }`,
    components: 'Heavy structural divider bars, oversized flush-left grotesque headlines, uppercase section indices, stark monochrome lists, and single-accent callout blocks.',
    dos: [
      'Use dramatic scale contrast—pair monumental grotesque headlines with crisp small metadata.',
      'Align every headline, paragraph, and rule strictly to the underlying column grid.',
      'Restrict color to stark monochrome plus one disciplined signal accent (`var(--w-accent)`).'
    ],
    donts: [
      'Do not center-align body blocks; prefer crisp flush-left asymmetric balance.',
      'Do not soften geometry with rounded corners, pastel gradients, or drop shadows.',
      'Do not introduce decorative illustrations that fight the typographic grid.'
    ]
  },
  'ai-slop': {
    navigation: 'Translucent floating pill or glassmorphic top bar (`backdrop-filter: blur(18px)`) with glowing logo mark, nav links, and luminous gradient CTA pill.',
    hero: 'Centered hype hero over blurred radial glow orbs featuring a sparkle eyebrow pill ("Introducing v2.0 AI"), gradient-clipped H1, email waitlist capture, and glowing preview card.',
    cadence: 'Frosted glass feature cards with luminous borders, glowing 3-column benefits row, social-proof avatar stack, and high-energy waitlist CTA box.',
    footer: 'Dark translucent footer with glowing brand badge, compact link columns, and status pill.',
    structure: 'Ambient dark canvas (`max-width: 1360px`, `position: relative; overflow: hidden`) layering frosted glass cards over radial color orbs with generous rounded corners.',
    gridCss: `.arch-aislop { position: relative; max-width: 1360px; margin: 0 auto; padding: 24px 24px 68px; overflow: hidden; }
.slop-card { background: var(--w-surface); backdrop-filter: blur(18px); border: 1px solid var(--w-border); border-radius: var(--w-radius); box-shadow: var(--w-shadow); padding: 22px; }
.slop-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }`,
    components: 'Blurred radial background orbs, sparkle gradient pill badges, frosted glass cards, glowing waitlist input bar, and luminous primary CTA buttons.',
    dos: [
      'Layer translucent `rgba` surfaces with `backdrop-filter: blur(18px)` over ambient radial orbs.',
      'Use generous rounded corners (`14px–24px`), luminous shadows, and high-contrast crisp white typography.',
      'Keep text contrast high above blurred glows so legibility never degrades.'
    ],
    donts: [
      'Do not collapse into flat unstyled monochrome tables without luminous contrast accents.',
      'Do not let saturated background orbs wash out body copy or form labels.',
      'Do not use sharp 0px square corners unless explicitly specified by the preset tokens.'
    ]
  },
  'broadsheet': {
    navigation: 'Formal publication masthead topped with a 4px accent bar, flanked by edition/date metadata, and underlined by a double rule above a compact section bar.',
    hero: 'Lead front-page story with bold serif headline, deck subhead, byline, and crisp drop-cap opening paragraph alongside a featured editorial visual.',
    cadence: '3-column newspaper grid (`1.1fr / 1.4fr / 0.9fr`) separated by vertical 1px column rules: lead analysis left, feature story & visual center, concise briefs rail right.',
    footer: 'Classic print-style footer with double top rule, section directory columns, and publication imprint.',
    structure: 'Multi-column editorial broadsheet (`max-width: 1220px`) using vertical and horizontal hairline rules instead of boxed cards.',
    gridCss: `.arch-broadsheet { max-width: 1220px; margin: 0 auto; padding: 24px 28px 64px; }
.bs-masthead { border-top: 4px solid var(--w-accent); border-bottom: 2px solid var(--w-text); padding: 14px 0; text-align: center; }
.bs-grid { display: grid; grid-template-columns: 1.1fr 1.4fr 0.9fr; gap: 26px; }`,
    components: 'Double-ruled publication masthead, drop-cap lead story, vertical column dividers, ruled pull-quote callout, and "In Brief" right-rail index.',
    dos: [
      'Pair authoritative serif headlines with structured multi-column newsprint hierarchy.',
      'Separate columns with crisp 1px vertical rules rather than rounded card boxes.',
      'Include authentic editorial metadata (section kickers, datelines, bylines, and source captions).'
    ],
    donts: [
      'Do not use rounded pill cards, neon glows, or heavy drop shadows.',
      'Do not crowd columns without clear gutter padding and vertical rule separation.',
      'Do not omit headline hierarchy between lead stories and secondary briefs.'
    ]
  },
  'luxury-atelier': {
    navigation: 'Centered elongated serif brand wordmark with whisper-thin spaced-uppercase links (Collection, Maison, Journal, Atelier) and zero loud buttons.',
    hero: 'Dramatic editorial lookbook opener combining generous ivory or obsidian negative space, refined high-contrast serif display type, and a tall portrait-framed campaign visual.',
    cadence: 'Unhurried asymmetric collection spreads, numbered lookbook plates, craftsmanship manifesto quote, and bespoke private-appointment invitation.',
    footer: 'Refined maison footer with boutique cities, private concierge inquiry link, and understated hairline colophon.',
    structure: 'Haute-couture editorial showcase (`max-width: 1280px`) driven by tall media framing, wide letter-spaced small caps (`letter-spacing: 0.16em`), and tranquil pacing.',
    gridCss: `.arch-luxury { max-width: 1280px; margin: 0 auto; padding: 36px 36px 88px; }
.lux-spread { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 56px; align-items: center; }
.lux-kicker { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--w-muted); }`,
    components: 'Centered serif wordmark, tracked-out uppercase kickers, asymmetric lookbook spreads, hairline-framed collection plates, and concierge appointment footer.',
    dos: [
      'Use generous vertical padding and calm asymmetric proportions to convey exclusivity.',
      'Pair elongated display serifs with whisper-quiet tracked-out uppercase labels.',
      'Keep borders strictly `1px` hairlines and corners sharp (`0px`) for museum-grade poise.'
    ],
    donts: [
      'Do not use discount badges, bright neon CTAs, or crowded e-commerce pop-ups.',
      'Do not compress sections tightly together; luxury requires deliberate negative space.',
      'Do not mix casual rounded pill buttons with haute-couture serif typography.'
    ]
  },
  'retro-os': {
    navigation: 'Classic desktop application title bar in `var(--w-accent)` with window controls (`_`, `□`, `×`), followed by an underlined mnemonic menu bar (`File Edit View Go Help`).',
    hero: 'Inset 3D-beveled welcome pane introducing the site identity, pixelated icon badges, and tactile raised bevel buttons.',
    cadence: 'Multi-pane desktop workspace combining a recessed directory/bookmark list, main inset document viewer, and classic dialog-box callout modules.',
    footer: 'Authentic bottom application status bar divided into recessed status cells (page state, item count, connection indicator).',
    structure: '1990s desktop window frame (`max-width: 1240px`) built with directional 2px outset/inset bevel borders and sharp `0px` corners.',
    gridCss: `.arch-retro { max-width: 1240px; margin: 0 auto; padding: 24px 18px 56px; }
.retro-win { background: var(--w-surface); border-top: 2px solid #fff; border-left: 2px solid #fff; border-right: 2px solid var(--w-border); border-bottom: 2px solid var(--w-border); }
.retro-inset { background: var(--w-surface2); border-top: 2px solid var(--w-border); border-left: 2px solid var(--w-border); border-right: 2px solid #fff; border-bottom: 2px solid #fff; padding: 14px; }`,
    components: 'Solid accent title bar with window buttons, mnemonic menu strip, 3D raised buttons, recessed inset content wells, and segmented status bar.',
    dos: [
      'Use authentic 2px directional bevels (light top/left for raised chrome, dark top/left for inset panels).',
      'Maintain crisp `0px–2px` corners and solid classic system fills.',
      'Include recognizable OS landmarks: title bar, menu strip, inset panels, and status bar.'
    ],
    donts: [
      'Do not blend frosted glassmorphism or soft blurred shadows into 1990s window chrome.',
      'Do not use modern pill-shaped buttons where raised rectangular bevels belong.',
      'Do not flatten the visual distinction between raised chrome and recessed wells.'
    ]
  },
  'terminal-web': {
    navigation: 'Command-prompt header (`user@host:~$ ls -la /sections`) with bracketed keyboard-navigable links (`[01 home] [02 projects] [03 log] [04 contact]`).',
    hero: 'ASCII-framed banner or clean monospace MOTD introducing the site, version stamp, and primary command call-to-action.',
    cadence: 'Structured monospace directory listing, boxed ASCII or 1px-ruled content panes, inline code/log entries, and raw tabular index rows.',
    footer: 'Vim/tmux-inspired bottom status bar displaying mode indicator, current path, encoding (`UTF-8`), and shortcut hints.',
    structure: 'Monospace CLI-inspired web canvas (`max-width: 1160px`) using `1px` solid or dashed rules, zero border radius, and strict character alignment.',
    gridCss: `.arch-terminal { max-width: 1160px; margin: 0 auto; padding: 24px 20px 56px; font-family: var(--w-font-mono); }
.term-box { background: var(--w-surface); border: 1px solid var(--w-border); padding: 16px 18px; }
.term-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; }`,
    components: 'Shell prompt navigation bar, bracketed text links, 1px-ruled terminal boxes, monospace directory tables, and tmux-style status footer.',
    dos: [
      'Set all UI chrome, headings, and body copy in crisp monospace with tabular alignment.',
      'Keep every corner strictly `0px` and emphasize active elements with inverted highlight fills.',
      'Preserve high phosphor or ANSI foreground contrast against dark terminal backgrounds.'
    ],
    donts: [
      'Do not mix decorative marketing serifs or soft drop-shadowed cards into a CLI aesthetic.',
      'Do not sacrifice text readability for excessive CRT blur or heavy scanline opacity.',
      'Do not break keyboard navigation or hide links behind non-obvious interactions.'
    ]
  },
  'blueprint-spec': {
    navigation: 'Technical sheet header strip displaying drawing ID, revision number, scale metadata, and crisp uppercase section jump links.',
    hero: 'Formal framed specification overview pairing an architectural title banner with crosshair-marked schematic visual and key dimension callouts.',
    cadence: 'Numbered specification sections (`01. OVERVIEW`, `02. ARCHITECTURE`, `03. TOLERANCES`), 1.5fr / 1fr diagram-and-schedule split, and indexed specification table.',
    footer: 'Formal 4-cell CAD Title Block anchored at the bottom of the sheet (Project Title, Drawing No., Revision, Approved By).',
    structure: 'Drafting sheet container (`max-width: 1360px`) enclosed in a 2px outer sheet border over a coordinate grid, structured in crisp monospace.',
    gridCss: `.arch-blueprint { max-width: 1360px; margin: 0 auto; padding: 20px 20px 48px; font-family: var(--w-font-mono); }
.bp-sheet { background: var(--w-surface); border: 2px solid var(--w-border); padding: 20px; }
.bp-titleblock { border: 2px solid var(--w-border); margin-top: 20px; display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; }`,
    components: '2px outer sheet frame, crosshair registration markers, dashed-rule specification schedules, numbered section headers, and 4-cell bottom CAD Title Block.',
    dos: [
      'Frame the entire page inside a crisp 2px drafting sheet border terminating in a formal Title Block.',
      'Use uppercase monospace labels, figure callouts (`FIG 1.0`), and explicit dimension/revision tags.',
      'Keep all linework, borders, and corners razor-sharp (`0px–2px`).'
    ],
    donts: [
      'Do not apply soft blurred drop shadows, glossy gradients, or casual marketing slogans.',
      'Do not omit drawing metadata (project title, sheet number, revision) from the Title Block.',
      'Do not break the coordinate grid alignment with unaligned floating widgets.'
    ]
  }
};

function slugifyDesignName(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getSkillFilename(preset) {
  return `${slugifyDesignName(preset.name)}-SKILL.md`;
}

function yamlQuote(str) {
  return `"${String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function buildGoogleFontsSnippet(theme) {
  const combined = `${theme.fontHead} ${theme.fontBody} ${theme.fontMono}`;
  const families = [];
  Object.entries(GOOGLE_FONT_FAMILIES).forEach(([name, query]) => {
    if (combined.includes(name)) families.push(`family=${query}`);
  });
  if (!families.length) return '<!-- Uses system fonts only; no external font import required. -->';
  const names = Object.keys(GOOGLE_FONT_FAMILIES).filter(name => combined.includes(name));
  return `<!-- Self-hosted fonts (${names.join(', ')}): served locally from assets/fonts/google-fonts.css -->\n<link rel="stylesheet" href="../../assets/fonts/google-fonts.css" />`;
}

function getPresetPhilosophyText(p) {
  if (typeof p.philosophy === 'string') return p.philosophy;
  if (p.philosophy && typeof p.philosophy.core === 'string') return p.philosophy.core;
  return '';
}

function getPresetBestForText(p) {
  if (typeof p.bestFor === 'string') return p.bestFor;
  if (p.philosophy && typeof p.philosophy.when === 'string') return p.philosophy.when;
  return '';
}

/**
 * Reusable Website Design Skill Template:
 * Generates a complete, self-contained SKILL.md specification covering
 * philosophy, CSS tokens, typography scale, archetype layout rules,
 * responsive breakpoints, accessibility/contrast, and anti-patterns.
 */
function generateSkillMarkdown(p) {
  const t = p.theme;
  const arch = ARCH_META[p.archetype] || ARCH_META['saas-landing'];
  const spec = ARCH_SKILL_SPECS[p.archetype] || ARCH_SKILL_SPECS['saas-landing'];
  const slug = slugifyDesignName(p.name);
  const code = p.num || p.code || String(p.id || 1).padStart(3, '0');
  const designWidth = (typeof ARCH_DESIGN_WIDTH !== 'undefined' && ARCH_DESIGN_WIDTH[p.archetype])
    || SKILL_ARCH_WIDTH[p.archetype]
    || 1320;
  const densityNote = DENSITY_GUIDE[p.density] || DENSITY_GUIDE.Med;
  const philosophyText = getPresetPhilosophyText(p);
  const bestForText = getPresetBestForText(p);
  const fxBlock = t.extra && FX_CSS_SNIPPETS[t.extra]
    ? `This preset enables the \`${t.extra}\` surface effect:\n\n\`\`\`css\n${FX_CSS_SNIPPETS[t.extra]}\n\`\`\``
    : 'No background texture or overlay effect is used; keep surfaces clean and crisp.';

  const description = `Apply the "${p.name}" (${p.category}) website design philosophy: ${philosophyText} Best for: ${bestForText}`;

  return `---
name: ${slug}-website-design
description: ${yamlQuote(description)}
---

# ${p.name} — Website Design Skill

> **Preset #${code}** · **Category:** ${p.category} · **Archetype:** ${arch.label} (\`${p.archetype}\`) · **Density:** ${p.density}

Use this website design skill whenever the user asks to design, build, or restyle a website, landing page, portfolio, editorial site, or documentation portal in the **${p.name}** visual philosophy.

---

## 1. Website Design Philosophy & Intent

- **Core Philosophy:** ${philosophyText}
- **Best For:** ${bestForText}
- **Visual Treatment:** ${arch.visual}
- **Density Profile (${p.density}):** ${densityNote}
- **Target Desktop Canvas Width:** \`${designWidth}px\` (scale and stack cleanly across tablet and mobile viewports).

---

## 2. Design Tokens (CSS Custom Properties)

Bind these exact tokens to the site root (\`:root\` or \`.website-stage\`):

\`\`\`css
:root {
  --w-bg: ${t.bg};
  --w-surface: ${t.surface};
  --w-surface2: ${t.surface2};
  --w-text: ${t.text};
  --w-muted: ${t.muted};
  --w-accent: ${t.accent};
  --w-accent2: ${t.accent2};
  --w-border: ${t.border};
  --w-font-head: ${t.fontHead};
  --w-font-body: ${t.fontBody};
  --w-font-mono: ${t.fontMono};
  --w-radius: ${t.radius};
  --w-shadow: ${t.shadow};
}
\`\`\`

| Token | Value | Semantic Role |
| :--- | :--- | :--- |
| \`--w-bg\` | \`${t.bg}\` | Primary page canvas background |
| \`--w-surface\` | \`${t.surface}\` | Primary card, section panel, or window surface |
| \`--w-surface2\` | \`${t.surface2}\` | Secondary surface, code frame, or recessed container |
| \`--w-text\` | \`${t.text}\` | Primary foreground copy and headings |
| \`--w-muted\` | \`${t.muted}\` | Secondary descriptions, captions, and metadata |
| \`--w-accent\` | \`${t.accent}\` | Primary CTA, focal highlight, and active navigation |
| \`--w-accent2\` | \`${t.accent2}\` | Secondary accent, badge highlight, or supporting link |
| \`--w-border\` | \`${t.border}\` | Hairline rules, structural dividers, and outlines |
| \`--w-radius\` | \`${t.radius}\` | Global corner radius for containers and controls |
| \`--w-shadow\` | \`${t.shadow}\` | Elevation or hard-offset shadow treatment |

---

## 3. Typography Scale & Font Loading

- **Display / Headings:** \`${t.fontHead}\`
- **Body / Prose / UI:** \`${t.fontBody}\`
- **Code / Metadata / Labels:** \`${t.fontMono}\`

| Role | Font Family | Size | Line Height | Tracking |
| :--- | :--- | :--- | :--- | :--- |
| **Hero Display (H1)** | \`var(--w-font-head)\` | \`clamp(2.25rem, 5vw, 4rem)\` | \`1.06\` | \`-0.025em\` |
| **Section Heading (H2)** | \`var(--w-font-head)\` | \`clamp(1.6rem, 3vw, 2.35rem)\` | \`1.15\` | \`-0.015em\` |
| **Card / Subhead (H3)** | \`var(--w-font-head)\` | \`1.2rem–1.35rem\` | \`1.3\` | \`0\` |
| **Body Copy** | \`var(--w-font-body)\` | \`1rem (16px)\` | \`1.6–1.7\` | \`0\` |
| **Meta / Eyebrow / Code** | \`var(--w-font-mono)\` | \`0.75rem–0.85rem\` | \`1.45\` | \`0.04em\` |

### Font Import

\`\`\`html
${buildGoogleFontsSnippet(t)}
\`\`\`

---

## 4. Archetype Layout Rules — ${arch.label}

- **Layout Rule:** ${arch.rule}
- **Navigation:** ${spec.navigation}
- **Hero Section:** ${spec.hero}
- **Content Cadence:** ${spec.cadence}
- **Visual Treatment:** ${arch.visual}
- **Footer:** ${spec.footer}
- **Structural Skeleton:** ${spec.structure}
- **Signature Components:** ${spec.components}

### Reference Layout CSS

\`\`\`css
${spec.gridCss}
\`\`\`

---

## 5. Responsive Breakpoints

- **Desktop (\`>= 1280px\`):** Full multi-column architecture up to \`${designWidth}px\` max width with complete navigation and side-by-side split sections.
- **Tablet (\`768px – 1279px\`):** Collapse 3–4 column grids to 2 columns, tighten outer padding to \`20px–24px\`, and fold auxiliary sidebars or right-rail TOCs above or below primary content.
- **Mobile (\`< 768px\`):** Stack all hero splits, bento tiles, pricing tiers, and footer columns to a single column; ensure interactive tap targets are at least \`44px x 44px\` and prevent horizontal overflow on tables and code blocks (\`overflow-x: auto\`).

---

## 6. Surface Styling & Special Effects

- **Corner Radius:** \`${t.radius}\`
- **Elevation / Shadow:** \`${t.shadow}\`
- **Special Surface Effect:** ${t.extra ? `\`${t.extra}\`` : 'None'}

${fxBlock}

---

## 7. Accessibility & Contrast Rules

- **Text Contrast:** Maintain at least **4.5:1** contrast for body copy (\`--w-text\` and \`--w-muted\` against \`--w-bg\` / \`--w-surface\`) and **3:1** for large display headings and UI controls.
- **Keyboard & Focus States:** Provide visible \`:focus-visible\` outlines (\`2px solid var(--w-accent); outline-offset: 2px;\`) on all links, buttons, and form controls.
- **Semantic Landmarks:** Structure every page with proper \`<header>\`, \`<nav>\`, \`<main>\`, \`<section>\`, \`<article>\`, and \`<footer>\` landmarks plus a single \`<h1>\` per page.
- **Motion & Media:** Respect \`@media (prefers-reduced-motion: reduce)\` by disabling non-essential animations, and include descriptive \`alt\` text for all meaningful visuals.

---

## 8. Implementation Guidelines & Anti-Patterns

### Do
${spec.dos.map(item => `- ${item}`).join('\n')}

### Anti-Patterns (Don't)
${spec.donts.map(item => `- ${item}`).join('\n')}

### Pre-Delivery Verification Checklist
- [ ] All \`--w-*\` CSS custom properties in Section 2 are applied verbatim without drifting to generic defaults.
- [ ] Typography (\`${t.fontHead}\` / \`${t.fontBody}\` / \`${t.fontMono}\`) and the Section 3 scale are active across headings, prose, and metadata.
- [ ] Navigation, hero, content cadence, and footer follow the **${arch.label}** (\`${p.archetype}\`) architecture and **${p.density}** density profile.
- [ ] Contrast, keyboard focus states, and responsive stacking (\`>= 1280px\`, \`768px–1279px\`, \`< 768px\`) are verified with zero horizontal overflow.
`;
}

// Alias for controller parity
function buildDesignSkillMarkdown(p) {
  return generateSkillMarkdown(p);
}

/**
 * Master Website Design Skill Generator for "Download All as Skill".
 * Bundles the reusable token template, all 14 website layout archetypes,
 * and the complete specification catalog for all 100 website design presets.
 */
function buildAllDesignsSkillMarkdown() {
  const categories = [...new Set(PRESETS.map(p => p.category))];
  const archSections = Object.entries(ARCH_META).map(([key, meta]) => {
    const spec = ARCH_SKILL_SPECS[key];
    const width = (typeof ARCH_DESIGN_WIDTH !== 'undefined' && ARCH_DESIGN_WIDTH[key]) || SKILL_ARCH_WIDTH[key] || 1320;
    return `### \`${key}\` — ${meta.label}
- **Target Width:** \`${width}px\`
- **Layout Rule:** ${meta.rule}
- **Visual Treatment:** ${meta.visual}
- **Navigation:** ${spec.navigation}
- **Hero:** ${spec.hero}
- **Content Cadence:** ${spec.cadence}
- **Footer:** ${spec.footer}
- **Do:** ${spec.dos.join(' ')}
- **Don't:** ${spec.donts.join(' ')}`;
  }).join('\n\n');

  const categorySections = categories.map((cat, catIdx) => {
    const items = PRESETS.filter(p => p.category === cat);
    const rows = items.map(p => {
      const t = p.theme;
      const slug = slugifyDesignName(p.name);
      const code = p.num || p.code || String(p.id).padStart(3, '0');
      const fx = t.extra ? ` · **FX:** \`${t.extra}\`` : '';
      return `#### ${code}. ${p.name} (\`${slug}\`)
- **Archetype:** \`${p.archetype}\` · **Density:** ${p.density}${fx}
- **Philosophy:** ${getPresetPhilosophyText(p)}
- **Best For:** ${getPresetBestForText(p)}
- **Palette:** \`bg: ${t.bg}\` | \`surface: ${t.surface}\` | \`surface2: ${t.surface2}\` | \`text: ${t.text}\` | \`muted: ${t.muted}\` | \`accent: ${t.accent}\` | \`accent2: ${t.accent2}\` | \`border: ${t.border}\`
- **Typography & Chrome:** \`head: ${t.fontHead}\` | \`body: ${t.fontBody}\` | \`mono: ${t.fontMono}\` | \`radius: ${t.radius}\` | \`shadow: ${t.shadow}\``;
    }).join('\n\n');
    return `### Category ${catIdx + 1}: ${cat}\n\n${rows}`;
  }).join('\n\n---\n\n');

  return `---
name: 100-website-designs-ui
description: "Master website design skill containing the reusable CSS token template, all 14 structural website layout archetypes, and all 100 named website design philosophies (palettes, typography, radii, shadows, densities, and surface effects). Use when designing, theming, comparing, or switching between website design styles."
---

# 100 Website Design Philosophies — Master Design Skill

This master skill packages all **100 website design philosophies** across **10 categories** and **14 structural website archetypes** into a single reusable specification.

---

## 1. How to Use This Skill

1. **Select a Preset (001–100):** Match the user's brand, audience, and site type (landing page, editorial site, portfolio, docs portal, atelier, etc.) to one of the 100 presets below.
2. **Apply Its Layout Archetype:** Build the page skeleton (navigation, hero, content cadence, footer) using the preset's \`archetype\` from Section 3.
3. **Bind the Preset's CSS Custom Properties:** Inject the preset's exact \`--w-*\` tokens into \`:root\` using the template in Section 2.
4. **Enforce Density, Typography & Accessibility:** Apply the typography scale, any special surface effect (\`fx-grid-bg\`, \`fx-scanlines\`, \`fx-paper-grain\`, \`fx-dot-bg\`, \`fx-blueprint\`, \`fx-glass-orbs\`), responsive breakpoints, and WCAG contrast standards.

---

## 2. Reusable Website Design Token Template

\`\`\`css
:root {
  --w-bg: /* preset bg */;
  --w-surface: /* preset surface */;
  --w-surface2: /* preset surface2 */;
  --w-text: /* preset text */;
  --w-muted: /* preset muted */;
  --w-accent: /* preset accent */;
  --w-accent2: /* preset accent2 */;
  --w-border: /* preset border */;
  --w-font-head: /* preset fontHead */;
  --w-font-body: /* preset fontBody */;
  --w-font-mono: /* preset fontMono */;
  --w-radius: /* preset radius */;
  --w-shadow: /* preset shadow */;
}
\`\`\`

### Special Surface Effects (Apply When Preset Specifies \`FX\`)

\`\`\`css
${Object.values(FX_CSS_SNIPPETS).join('\n\n')}
\`\`\`

### Density Profiles
- **Low:** ${DENSITY_GUIDE.Low}
- **Med:** ${DENSITY_GUIDE.Med}
- **High:** ${DENSITY_GUIDE.High}

---

## 3. The 14 Structural Website Archetypes

${archSections}

---

## 4. All 100 Website Design Presets

${categorySections}
`;
}

let toastTimer = null;
function showExportToast(message) {
  const toast = document.getElementById('export-toast');
  if (!toast) return;
  toast.textContent = `✓ ${message}`;
  toast.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('visible');
  }, 2600);
}

function downloadBlobFile(filename, blob, toastMessage) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'website-design', event: 'export' }, (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin); } catch (_err) {}
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showExportToast(toastMessage || `Downloaded ${filename}`);
}

function downloadMarkdownFile(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  downloadBlobFile(filename, blob);
}

function downloadSkillMarkdown(preset) {
  if (!preset) return;
  downloadMarkdownFile(getSkillFilename(preset), generateSkillMarkdown(preset));
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Minimal zero-dependency ZIP builder (STORE method, UTF-8 filenames)
 * so "Download All as Skill" works offline and on file:// URLs.
 */
function buildZipBlob(entries) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
}

function exportPresetSkill(index) {
  const preset = PRESETS[(index + PRESETS.length) % PRESETS.length];
  if (!preset) return;
  downloadSkillMarkdown(preset);
}

function exportAllPresetsSkill() {
  const entries = PRESETS.map(preset => ({
    path: `${slugifyDesignName(preset.name)}/SKILL.md`,
    content: generateSkillMarkdown(preset)
  }));
  const zipBlob = buildZipBlob(entries);
  const filename = '100-website-designs-skills.zip';
  downloadBlobFile(filename, zipBlob, `Downloaded ${filename} (${entries.length} folders)`);
}


    // Render 100-Style Gallery Modal (3x3 Phone-App Pages)
    function getFilteredGalleryPresets() {
      const q = gallerySearch.value.trim().toLowerCase();
      return PRESETS.filter(p => {
        const matchCat = activeGalleryCat === "All" || p.category === activeGalleryCat;
        const philStr = typeof p.philosophy === 'string' ? p.philosophy : (p.philosophy && p.philosophy.core) || '';
        const bestStr = typeof p.bestFor === 'string' ? p.bestFor : (p.philosophy && p.philosophy.when) || '';
        const matchQ = !q ||
          p.name.toLowerCase().includes(q) ||
          p.code.includes(q) ||
          p.archetype.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          philStr.toLowerCase().includes(q) ||
          bestStr.toLowerCase().includes(q);
        return matchCat && matchQ;
      });
    }

    function renderGallery() {
      const filtered = getFilteredGalleryPresets();
      const totalPages = Math.max(1, Math.ceil(filtered.length / GALLERY_PAGE_SIZE));
      if (galleryPage >= totalPages) galleryPage = totalPages - 1;
      if (galleryPage < 0) galleryPage = 0;

      const start = galleryPage * GALLERY_PAGE_SIZE;
      const pageItems = filtered.slice(start, start + GALLERY_PAGE_SIZE);

      if (galleryPagerInfo) {
        galleryPagerInfo.textContent = filtered.length ? `${galleryPage + 1} / ${totalPages}` : '0 / 0';
      }
      if (galleryPrevBtn) galleryPrevBtn.disabled = galleryPage <= 0 || filtered.length === 0;
      if (galleryNextBtn) galleryNextBtn.disabled = galleryPage >= totalPages - 1 || filtered.length === 0;

      if (!pageItems.length) {
        galleryGrid.innerHTML = `<div class="gallery-empty">No matching styles found.</div>`;
        return;
      }

      galleryGrid.innerHTML = pageItems.map(p => {
        const t = p.theme;
        const isCurr = (p.id - 1) === currentIndex;
        return `
        <div class="swatch-card ${isCurr ? 'current' : ''}" data-idx="${p.id - 1}">
          <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
            <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:16px;">Aa</span>
            <div class="swatch-bars">
              <div class="swatch-bar" style="height:10px;background:${escapeHtml(t.muted)};"></div>
              <div class="swatch-bar" style="height:16px;background:${escapeHtml(t.accent2)};"></div>
              <div class="swatch-bar" style="height:24px;background:${escapeHtml(t.accent)};"></div>
            </div>
          </div>
          <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
          <div class="swatch-footer">
            <div class="swatch-meta">
              <span>${escapeHtml(p.archetype)}</span>
              <span>·</span>
              <span>${escapeHtml(p.density)}</span>
            </div>
            <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
          </div>
        </div>`;
      }).join('');

      galleryGrid.scrollTop = 0;

      galleryGrid.querySelectorAll('.swatch-card').forEach(card => {
        card.addEventListener('click', () => {
          renderPreset(Number(card.dataset.idx));
          galleryModal.classList.remove('open');
        });
      });

      galleryGrid.querySelectorAll('.swatch-export-btn').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          exportPresetSkill(Number(btn.dataset.exportIdx));
        });
      });
    }

    function openCategoryPopup(cat) {
      const catModal = document.getElementById('gallery-cat-modal');
      const catTitle = document.getElementById('gallery-cat-title');
      const catGrid = document.getElementById('gallery-cat-grid');
      if (!catModal || !catTitle || !catGrid) return;
      const items = cat === "All" ? PRESETS : PRESETS.filter(p => p.category === cat);
      catTitle.textContent = `${cat} (${items.length})`;
      if (!items.length) {
        catGrid.innerHTML = `<div class="gallery-empty">No matching styles found.</div>`;
      } else {
        catGrid.innerHTML = items.map(p => {
          const t = p.theme;
          const isCurr = (p.id - 1) === currentIndex;
          return `
          <div class="swatch-card ${isCurr ? 'current' : ''}" data-idx="${p.id - 1}">
            <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
              <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:16px;">Aa</span>
              <div class="swatch-bars">
                <div class="swatch-bar" style="height:10px;background:${escapeHtml(t.muted)};"></div>
                <div class="swatch-bar" style="height:16px;background:${escapeHtml(t.accent2)};"></div>
                <div class="swatch-bar" style="height:24px;background:${escapeHtml(t.accent)};"></div>
              </div>
            </div>
            <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
            <div class="swatch-footer">
              <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
            </div>
          </div>`;
        }).join('');
        catGrid.scrollTop = 0;
        catGrid.querySelectorAll('.swatch-card').forEach(card => {
          card.addEventListener('click', () => {
            renderPreset(Number(card.dataset.idx));
            closeCategoryPopup();
            galleryModal.classList.remove('open');
          });
        });
        catGrid.querySelectorAll('.swatch-export-btn').forEach(btn => {
          btn.addEventListener('click', e => {
            e.stopPropagation();
            exportPresetSkill(Number(btn.dataset.exportIdx));
          });
        });
      }
      catModal.classList.add('open');
    }

    function closeCategoryPopup() {
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal) catModal.classList.remove('open');
      const catSel = document.getElementById('gallery-cat-select');
      if (catSel) catSel.value = '';
    }

    function initGalleryCats() {
      const cats = ["All", ...new Set(PRESETS.map(p => p.category))];
      galleryCats.innerHTML = cats.map(c =>
        `<button class="cat-pill ${c==='All'?'active':''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      ).join('') +
      `<select id="gallery-cat-select" class="chrome-select gallery-cat-select" aria-label="Select category to browse designs">` +
      `<option value="" selected disabled>Select Category...</option>` +
      cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
      `</select>`;
      galleryCats.querySelectorAll('.cat-pill').forEach(btn => {
        btn.addEventListener('click', () => {
          activeGalleryCat = btn.dataset.cat;
          galleryPage = 0;
          galleryCats.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          renderGallery();
        });
      });
      const catSel = document.getElementById('gallery-cat-select');
      if (catSel) {
        catSel.addEventListener('change', () => {
          if (catSel.value) openCategoryPopup(catSel.value);
        });
      }
      const closeCatBtn = document.getElementById('btn-close-cat-modal');
      if (closeCatBtn) closeCatBtn.addEventListener('click', closeCategoryPopup);
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal) catModal.addEventListener('click', e => { if (e.target === catModal) closeCategoryPopup(); });
    }

    let draftGlobalColors = { ...COLOR_STYLES[0].colors };
    const galleryColorInputs = {};

    function syncGalleryColorSwatches() {
      COLOR_TOKENS.forEach(tok => {
        const ctrl = galleryColorInputs[tok.key];
        if (!ctrl) return;
        const val = draftGlobalColors[tok.key] || '#000000';
        const hex = toHexColor(val);
        ctrl.dot.style.background = val;
        if (ctrl.input.value !== hex) ctrl.input.value = hex;
        ctrl.label.title = `${tok.label}: ${val} (click to edit)`;
      });
    }

    function applyColorStyleToAll(colors, labelText) {
      PRESETS.forEach(p => {
        COLOR_TOKENS.forEach(tok => {
          if (colors[tok.key]) p.theme[tok.key] = colors[tok.key];
        });
      });
      renderPreset(currentIndex, false);
      renderGallery();
      showExportToast(`Applied "${labelText}" color style to all ${PRESETS.length} websites`);
    }

    function initGalleryColorBar() {
      const removeStyleBtn = document.getElementById('btn-remove-style');
      function refreshColorStyleSelect(selectedId) {
        galleryColorStyleEl.innerHTML = '';
        COLOR_STYLES.forEach(st => {
          const opt = document.createElement('option');
          opt.value = st.id;
          opt.textContent = st.label;
          galleryColorStyleEl.appendChild(opt);
        });
        const customOpt = document.createElement('option');
        customOpt.value = 'custom';
        customOpt.textContent = 'Custom Palette';
        galleryColorStyleEl.appendChild(customOpt);
        galleryColorStyleEl.value = selectedId || (COLOR_STYLES[0] ? COLOR_STYLES[0].id : 'custom');
        if (removeStyleBtn) {
          removeStyleBtn.disabled = galleryColorStyleEl.value === 'custom' || COLOR_STYLES.length <= 1;
        }
      }

      refreshColorStyleSelect(COLOR_STYLES[0].id);

      galleryColorSwatchesEl.innerHTML = '';
      COLOR_TOKENS.forEach(tok => {
        const label = document.createElement('label');
        label.className = 'color-chip';

        const dot = document.createElement('span');
        dot.className = 'color-chip-dot';

        const text = document.createElement('span');
        text.className = 'color-chip-label label-desktop';
        text.textContent = tok.short;

        const fullText = document.createElement('span');
        fullText.className = 'color-chip-label label-mobile';
        fullText.textContent = tok.label;

        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'color-chip-input';
        input.setAttribute('aria-label', `Global ${tok.label} color`);
        input.addEventListener('input', e => {
          draftGlobalColors[tok.key] = e.target.value;
          galleryColorStyleEl.value = 'custom';
          if (removeStyleBtn) removeStyleBtn.disabled = true;
          syncGalleryColorSwatches();
        });

        label.append(dot, text, fullText, input);
        galleryColorSwatchesEl.appendChild(label);
        galleryColorInputs[tok.key] = { label, dot, input };
      });

      galleryColorStyleEl.addEventListener('change', () => {
        const found = COLOR_STYLES.find(s => s.id === galleryColorStyleEl.value);
        if (found) {
          draftGlobalColors = { ...found.colors };
          syncGalleryColorSwatches();
        }
        if (removeStyleBtn) {
          removeStyleBtn.disabled = !found || COLOR_STYLES.length <= 1;
        }
      });

      document.getElementById('btn-apply-all-colors').addEventListener('click', () => {
        const selOpt = galleryColorStyleEl.options[galleryColorStyleEl.selectedIndex];
        applyColorStyleToAll(draftGlobalColors, selOpt ? selOpt.textContent : 'Custom');
      });

      document.getElementById('btn-copy-current-all').addEventListener('click', () => {
        const t = PRESETS[currentIndex].theme;
        COLOR_TOKENS.forEach(tok => { draftGlobalColors[tok.key] = toHexColor(t[tok.key]); });
        galleryColorStyleEl.value = 'custom';
        if (removeStyleBtn) removeStyleBtn.disabled = true;
        syncGalleryColorSwatches();
      });

      document.getElementById('btn-add-style').addEventListener('click', async () => {
        const rawName = await window.RCDialog.prompt('Name for the new color style:', '', { title: 'New Color Style', okText: 'Add' });
        if (rawName === null) return;
        const name = rawName.trim();
        if (!name) return;
        const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'style';
        const id = COLOR_STYLES.some(s => s.id === baseId) ? `${baseId}-${Date.now()}` : baseId;
        COLOR_STYLES.push({ id, label: name, colors: { ...draftGlobalColors } });
        refreshColorStyleSelect(id);
        showExportToast(`Added style "${name}"`);
      });

      removeStyleBtn.addEventListener('click', () => {
        const idx = COLOR_STYLES.findIndex(s => s.id === galleryColorStyleEl.value);
        if (idx === -1 || COLOR_STYLES.length <= 1) return;
        const removed = COLOR_STYLES.splice(idx, 1)[0];
        const next = COLOR_STYLES[Math.min(idx, COLOR_STYLES.length - 1)];
        draftGlobalColors = { ...next.colors };
        refreshColorStyleSelect(next.id);
        syncGalleryColorSwatches();
        showExportToast(`Removed style "${removed.label}"`);
      });

      document.getElementById('btn-reset-all-colors').addEventListener('click', () => {
        resetAllPresetColors();
        renderPreset(currentIndex, false);
        renderGallery();
        showExportToast(`Restored original colors for all ${PRESETS.length} websites`);
      });

      syncGalleryColorSwatches();
    }

    // Event Listeners
    selectEl.addEventListener('change', e => renderPreset(Number(e.target.value)));
    document.getElementById('btn-prev').addEventListener('click', () => renderPreset(currentIndex - 1));
    document.getElementById('btn-next').addEventListener('click', () => renderPreset(currentIndex + 1));
    document.getElementById('btn-random').addEventListener('click', () => {
      let r = Math.floor(Math.random() * PRESETS.length);
      if (r === currentIndex) r = (r + 1) % PRESETS.length;
      renderPreset(r);
      stage.scrollTop = 0;
      window.scrollTo(0, 0);
    });
    undoBtn.addEventListener('click', undoLastView);
    fitBtn.addEventListener('click', () => {
      autoFit = !autoFit;
      scheduleFit();
    });
    document.getElementById('btn-gallery').addEventListener('click', () => {
      const filtered = getFilteredGalleryPresets();
      const currPos = filtered.findIndex(p => (p.id - 1) === currentIndex);
      galleryPage = currPos >= 0 ? Math.floor(currPos / GALLERY_PAGE_SIZE) : 0;
      galleryModal.classList.add('open');
      renderGallery();
      if (!isMobileViewport()) gallerySearch.focus();
    });
    if (galleryPrevBtn) galleryPrevBtn.addEventListener('click', () => {
      if (galleryPage > 0) {
        galleryPage -= 1;
        renderGallery();
      }
    });
    if (galleryNextBtn) galleryNextBtn.addEventListener('click', () => {
      galleryPage += 1;
      renderGallery();
    });
    document.getElementById('btn-export-skill').addEventListener('click', () => exportPresetSkill(currentIndex));
    document.getElementById('btn-mobile-random').addEventListener('click', () => document.getElementById('btn-random').click());
    if (mobileUndoBtn) mobileUndoBtn.addEventListener('click', undoLastView);
    document.getElementById('btn-mobile-gallery').addEventListener('click', () => document.getElementById('btn-gallery').click());
    if (mobileExportBtn) mobileExportBtn.addEventListener('click', () => exportPresetSkill(currentIndex));
    if (mobilePaletteBtn) mobilePaletteBtn.addEventListener('click', openPaletteModal);
    document.getElementById('btn-download-all-skill').addEventListener('click', exportAllPresetsSkill);
    document.getElementById('btn-close-gallery').addEventListener('click', () => galleryModal.classList.remove('open'));
    galleryModal.addEventListener('click', e => { if (e.target === galleryModal) galleryModal.classList.remove('open'); });
    gallerySearch.addEventListener('input', () => {
      galleryPage = 0;
      renderGallery();
    });

    document.getElementById('btn-hide').addEventListener('click', () => {
      explorerChrome.classList.add('hidden-bar');
      floatingConsole.classList.add('hidden-bar');
      restoreBtn.classList.add('visible');
      scheduleFit();
    });
    restoreBtn.addEventListener('click', () => {
      explorerChrome.classList.remove('hidden-bar');
      floatingConsole.classList.remove('hidden-bar');
      restoreBtn.classList.remove('visible');
      scheduleFit();
    });

    // Draggable Floating Console
    let consoleCustomPos = false;
    function clampFloatingConsole() {
      if (!consoleCustomPos || floatingConsole.classList.contains('hidden-bar')) return;
      const rect = floatingConsole.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      const nextX = Math.min(Math.max(8, rect.left), maxX);
      const nextY = Math.min(Math.max(8, rect.top), maxY);
      floatingConsole.style.left = `${nextX}px`;
      floatingConsole.style.top = `${nextY}px`;
    }

    if (consoleHandle) {
      let dragState = null;

      consoleHandle.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        const rect = floatingConsole.getBoundingClientRect();
        consoleCustomPos = true;
        floatingConsole.style.left = `${rect.left}px`;
        floatingConsole.style.top = `${rect.top}px`;
        floatingConsole.style.bottom = 'auto';
        floatingConsole.style.transform = 'none';
        floatingConsole.classList.add('dragging');
        consoleHandle.setPointerCapture(e.pointerId);
        dragState = {
          pointerId: e.pointerId,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
          width: rect.width,
          height: rect.height
        };
      });

      consoleHandle.addEventListener('pointermove', e => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        const maxX = Math.max(8, window.innerWidth - dragState.width - 8);
        const maxY = Math.max(8, window.innerHeight - dragState.height - 8);
        const nextX = Math.min(Math.max(8, e.clientX - dragState.offsetX), maxX);
        const nextY = Math.min(Math.max(8, e.clientY - dragState.offsetY), maxY);
        floatingConsole.style.left = `${nextX}px`;
        floatingConsole.style.top = `${nextY}px`;
      });

      const endDrag = e => {
        if (!dragState || e.pointerId !== dragState.pointerId) return;
        floatingConsole.classList.remove('dragging');
        if (consoleHandle.hasPointerCapture(e.pointerId)) {
          consoleHandle.releasePointerCapture(e.pointerId);
        }
        dragState = null;
      };

      consoleHandle.addEventListener('pointerup', endDrag);
      consoleHandle.addEventListener('pointercancel', endDrag);

      consoleHandle.addEventListener('dblclick', () => {
        consoleCustomPos = false;
        floatingConsole.style.left = '';
        floatingConsole.style.top = '';
        floatingConsole.style.bottom = '';
        floatingConsole.style.transform = '';
      });
    }

    window.addEventListener('resize', () => {
      clampFloatingConsole();
      scheduleFit();
    });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(scheduleFit).observe(explorerChrome);
    }

    // Keyboard Shortcuts
    document.addEventListener('keydown', e => {
      if (paletteModal.classList.contains('open')) {
        if (e.key === 'Escape') closePaletteModal();
        return;
      }
      const catModal = document.getElementById('gallery-cat-modal');
      if (catModal && catModal.classList.contains('open')) {
        if (e.key === 'Escape') closeCategoryPopup();
        return;
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
        if (e.key === 'Escape') { closeCategoryPopup(); galleryModal.classList.remove('open'); }
        return;
      }
      if (galleryModal.classList.contains('open')) {
        if (e.key === 'Escape') galleryModal.classList.remove('open');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight') renderPreset(currentIndex + 1);
      else if (e.key === 'ArrowLeft') renderPreset(currentIndex - 1);
      else if (e.key.toLowerCase() === 'r') document.getElementById('btn-random').click();
      else if (e.key.toLowerCase() === 'z') undoLastView();
      else if (e.key.toLowerCase() === 'a') document.getElementById('btn-gallery').click();
      else if (e.key.toLowerCase() === 'e') exportPresetSkill(currentIndex);
      else if (e.key.toLowerCase() === 'f') fitBtn.click();
      else if (e.key === 'Escape') galleryModal.classList.remove('open');
    });

    // Expose read-only inspection hooks for programmatic verification
    window.generateSkillMarkdown = generateSkillMarkdown;
    window.PRESETS = PRESETS;
    window.renderPreset = renderPreset;

    // Boot
    window.addEventListener('DOMContentLoaded', () => {
      initDropdown();
      initChromePalette();
      initGalleryCats();
      initGalleryColorBar();
      renderPreset(0);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(scheduleFit);
      }
    });

    })();
  
