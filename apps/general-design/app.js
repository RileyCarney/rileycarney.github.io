    (() => {
    const DATA = {
"Graphic Design": [
 ["Swiss / International Style","1950s","Grid-based layouts, sans-serif type, flush-left ragged-right text and objective photography for maximum clarity."],
 ["Art Deco","1920s","Geometric symmetry, gold and black palettes, sunbursts and luxurious ornamentation."],
 ["Bauhaus","1919–1933","Form follows function; primary colors, basic shapes and unified art-and-industry thinking."],
 ["Art Nouveau","1890–1910","Flowing organic lines, floral motifs and hand-lettered type inspired by nature."],
 ["Brutalist Graphic","2010s","Raw, deliberately unpolished layouts with default fonts, harsh contrast and exposed structure."],
 ["Memphis","1980s","Playful clashing patterns, squiggles and bright pastels that rebel against minimalism."],
 ["Psychedelic","1960s","Swirling saturated colors, distorted lettering and optical vibration."],
 ["Constructivism","1910s–1930s","Diagonal compositions, bold red/black palette, photomontage and heavy sans type."],
 ["Vaporwave","2010s","Pink/cyan gradients, Greek busts, glitches and nostalgic 80s–90s digital artifacts."],
 ["Flat Design","2010s","Two-dimensional shapes, bright solid colors and no gradients or shadows."],
 ["Minimalism","1960s–present","Reduction to essentials with generous whitespace and restrained palettes."],
 ["Maximalism","Present","Dense layering of pattern, color and type; more is more."]
],
"Web & UI Design": [
 ["Skeuomorphism","2000s","Interfaces that imitate real-world textures, materials and shadows."],
 ["Neumorphism","2020","Soft extruded surfaces using paired light and dark shadows on a single-tone background."],
 ["Glassmorphism","2020s","Frosted translucent panels with background blur and subtle borders."],
 ["Material Design","2014","Google's system of layered surfaces, elevation, bold color and purposeful motion."],
 ["Dark Mode","2018–present","Light text on dark surfaces for reduced glare and an immersive feel."],
 ["Neo-Brutalist UI","2020s","Thick outlines, hard offset shadows and saturated flat color blocks."],
 ["Bento Grid","2020s","Modular rounded tiles of varied sizes, like a bento box, presenting features at a glance."],
 ["Responsive Design","2010","Fluid grids and breakpoints so a single layout adapts to any screen."],
 ["Single-Page / Scrollytelling","2010s","A long scroll narrative with animations triggered by scroll position."],
 ["Command-Line / Terminal UI","Present","Monospace, text-first interfaces with keyboard-driven interaction."],
 ["Card-Based Layout","2010s","Self-contained content cards arranged in grids or feeds."],
 ["Accessible / Inclusive Design","Ongoing","High contrast, clear focus states, semantic structure and flexible input to serve all users."]
],
"Product & Industrial Design": [
 ["Dieter Rams / Functionalist","1960s","'Less, but better': unobtrusive, honest, long-lasting products."],
 ["Mid-Century Modern","1945–1969","Organic curves, tapered legs, plywood and plastic mass-production."],
 ["Streamline Moderne","1930s","Aerodynamic curves and horizontal lines suggesting speed and progress."],
 ["Scandinavian Design","1950s–present","Light woods, simple forms, warmth and everyday practicality."],
 ["Japanese Wabi-Sabi","Traditional","Beauty in imperfection, age and natural, handmade materials."],
 ["Biomimicry","Present","Forms and structures borrowed from nature to solve engineering problems."],
 ["Modular Design","Present","Interchangeable components that can be repaired, upgraded or reconfigured."],
 ["Sustainable / Circular Design","Present","Products designed for reuse, recycling and low environmental impact."],
 ["Retro-Futurism","1950s–present","Past visions of the future: chrome, rounded edges and space-age optimism."],
 ["Universal Design","1970s–present","Products usable by the widest range of people without adaptation."]
],
"Architecture": [
 ["Gothic","12th–16th c.","Pointed arches, ribbed vaults and flying buttresses allowing tall, light-filled structures."],
 ["Baroque","17th c.","Dramatic curves, rich ornament and theatrical use of light."],
 ["Modernism","1920s–1960s","Steel, glass and concrete with unadorned, functional geometry."],
 ["Brutalism","1950s–1970s","Monumental raw concrete (béton brut) and massive blocky forms."],
 ["Postmodernism","1970s–1990s","Playful, ironic references to historic styles and bold color."],
 ["Deconstructivism","1980s–present","Fragmented, skewed shapes that appear unstable and non-rectilinear."],
 ["Parametric Design","2000s–present","Algorithmically generated, flowing forms driven by computational rules."],
 ["Prairie Style","1900s","Horizontal lines, low roofs and integration with the landscape (Frank Lloyd Wright)."],
 ["Passive House / Green","Present","Super-insulated, energy-efficient buildings with minimal operational carbon."],
 ["Vernacular","Traditional","Local materials and methods shaped by climate and culture."]
],
"Interior Design": [
 ["Industrial","Present","Exposed brick, ductwork, metal and reclaimed wood in loft-like spaces."],
 ["Japandi","2010s–present","Fusion of Japanese minimalism and Scandinavian warmth."],
 ["Bohemian","Present","Layered textiles, plants, global patterns and eclectic collected objects."],
 ["Farmhouse","Present","Rustic wood, shiplap, neutral palettes and cozy practicality."],
 ["Hollywood Regency","1930s–1940s","Glamorous mirrored surfaces, lacquer and bold contrast."],
 ["Coastal","Present","Airy whites and blues, natural fibers and relaxed seaside feeling."],
 ["Traditional","Classic","Symmetry, rich woods, carved details and muted formal palettes."],
 ["Maximalist Eclectic","Present","Bold color, layered collections and mixed eras in one room."],
 ["Biophilic","Present","Plants, daylight and natural materials to connect occupants with nature."]
],
"Typography": [
 ["Serif (Old Style)","15th c.","Bracketed serifs and moderate contrast, highly readable in long text."],
 ["Transitional / Didone","18th c.","High stroke contrast and thin hairline serifs for elegance."],
 ["Slab Serif","19th c.","Heavy, blocky serifs with a sturdy, attention-grabbing voice."],
 ["Grotesque Sans","19th c.","Early sans-serifs with slight stroke contrast and a utilitarian tone."],
 ["Geometric Sans","1920s","Circles, squares and triangles as letter foundations (e.g. Futura)."],
 ["Humanist Sans","Present","Calligraphic proportions that feel friendly and legible."],
 ["Monospace","Present","Fixed-width characters for code and a technical aesthetic."],
 ["Blackletter","Medieval","Dense, angular calligraphic forms with a historic or gritty feel."],
 ["Script / Handwritten","Present","Flowing or casual letterforms evoking personal touch."],
 ["Variable Fonts","2016","Single font files with continuous axes of weight, width and slant."],
 ["Kinetic Typography","Present","Animated text that conveys rhythm, emotion and emphasis."]
],
"Fashion Design": [
 ["Haute Couture","1850s","Made-to-measure, handcrafted garments of the highest craftsmanship."],
 ["Streetwear","1980s–present","Casual, graphic, hype-driven clothing rooted in skate and hip-hop culture."],
 ["Minimalist","1990s","Clean cuts, neutral colors and an emphasis on quality fabric and fit."],
 ["Avant-Garde","Ongoing","Experimental silhouettes and concepts that challenge convention."],
 ["Bohemian","1960s–present","Flowing fabrics, earthy prints and artisanal details."],
 ["Preppy","1950s","Tailored classics: blazers, oxfords and collegiate stripes."],
 ["Punk","1970s","DIY aesthetics, leather, safety pins and deliberate rebellion."],
 ["Athleisure","2010s","Performance fabrics merged with everyday wear."],
 ["Sustainable / Slow Fashion","Present","Ethical sourcing, durable garments and low waste."]
],
"Motion & Film Design": [
 ["Motion Graphics","Present","Animated graphic elements for titles, explainers and branding."],
 ["Stop Motion","Traditional","Physical objects photographed frame by frame for tactile charm."],
 ["Cel / Hand-drawn Animation","Traditional","Frame-by-frame drawings with expressive, organic movement."],
 ["3D / CGI","1990s–present","Digitally modeled and rendered scenes and characters."],
 ["Isometric Illustration","Present","Angled, depth-free 3D view popular in explainers and games."],
 ["Film Noir","1940s","High-contrast lighting, deep shadows and moral ambiguity."],
 ["Saul Bass Title Design","1950s–60s","Bold cut-paper shapes and kinetic type in film title sequences."],
 ["Microinteractions","Present","Small animated responses to user actions that add feedback and delight."]
],
"Game & Illustration": [
 ["Pixel Art","1980s–present","Low-resolution sprites with hand-placed pixels and limited palettes."],
 ["Low Poly","Present","3D models of few polygons giving a faceted, stylized look."],
 ["Cel Shading","2000s","3D rendering that mimics flat cartoon shading with hard outlines."],
 ["Voxel Art","Present","3D worlds built from cubic volumetric pixels."],
 ["Vector Illustration","Present","Clean scalable shapes defined by paths rather than pixels."],
 ["Watercolor / Painterly","Traditional","Soft washes and visible brushwork evoking handmade art."],
 ["Cyberpunk","1980s–present","Neon-drenched dystopian cities, high tech and low life."],
 ["Solarpunk","Present","Optimistic eco-futurism with greenery woven into technology."],
 ["Isometric Game Art","Present","Angled top-down perspective for strategy and simulation games."]
],
"Landscape & Urban Design": [
 ["Japanese Garden","Traditional","Carefully composed stone, water and plants symbolizing natural landscapes."],
 ["English Landscape Garden","18th c.","Naturalistic rolling lawns and picturesque vistas."],
 ["French Formal Garden","17th c.","Strict geometry, axial symmetry and clipped hedges."],
 ["New Urbanism","1980s","Walkable, mixed-use, human-scale neighborhoods."],
 ["Xeriscaping","Present","Drought-tolerant planting that minimizes irrigation."],
 ["Complete Streets","Present","Roads designed for pedestrians, cyclists, transit and cars alike."],
 ["Tactical Urbanism","Present","Low-cost, temporary interventions to test urban improvements."]
],
"Experience & Service Design": [
 ["Human-Centered Design","1980s–present","Iterating on solutions based on direct research with real users."],
 ["Design Thinking","1990s–present","Empathize, define, ideate, prototype, test — a repeatable problem-solving loop."],
 ["Service Blueprinting","1980s","Mapping customer actions and the backstage processes supporting them."],
 ["Journey Mapping","Present","Visualizing a user's steps, emotions and pain points over time."],
 ["Inclusive Design","Present","Designing with, not for, people of diverse abilities and backgrounds."],
 ["Speculative Design","Present","Provocative futures artifacts that spark debate on what could be."],
 ["Lean / Rapid Prototyping","Present","Fast, cheap prototypes to validate ideas before committing resources."]
]
};

    // Discipline base themes: [bg, surface, text, muted, border, fontHead, fontBody, radius, shadow]
    const BASE = {
      'Graphic Design': ['#0a0a0a','#151515','#f5f5f5','#9e9e9e','#3a3a3a',"'Space Grotesk', sans-serif","'Inter', sans-serif",'0px','none'],
      'Web & UI Design': ['#0f1117','#171a23','#eef1f7','#8b93a7','#2b3040',"'Inter', sans-serif","'Inter', sans-serif",'12px','0 8px 24px rgba(0,0,0,.35)'],
      'Product & Industrial Design': ['#f3f1ec','#ffffff','#1c1c1c','#6b6b66','#d4d0c6',"'Space Grotesk', sans-serif","'Inter', sans-serif",'4px','none'],
      'Architecture': ['#e9e7e2','#f7f6f3','#1b1b1b','#65625b','#bdb9ae',"'Libre Baskerville', serif","'Inter', sans-serif",'0px','none'],
      'Interior Design': ['#f6efe6','#fffaf3','#2e2620','#7b6d5f','#dccfbf',"'Playfair Display', serif","'Inter', sans-serif",'6px','0 4px 14px rgba(60,40,20,.08)'],
      'Typography': ['#ffffff','#f5f5f5','#111111','#6a6a6a','#cfcfcf',"'EB Garamond', serif","'EB Garamond', serif",'0px','none'],
      'Fashion Design': ['#111010','#1b1919','#f4efe9','#a39a90','#3a3532',"'Cormorant Garamond', serif","'Inter', sans-serif",'0px','none'],
      'Motion & Film Design': ['#050505','#121212','#f0f0f0','#8a8a8a','#2a2a2a',"'Space Grotesk', sans-serif","'Inter', sans-serif",'2px','none'],
      'Game & Illustration': ['#10131f','#1a1f33','#e8ecff','#8b94c4','#2f3658',"'VT323', monospace","'IBM Plex Mono', monospace",'0px','4px 4px 0 rgba(0,0,0,.4)'],
      'Landscape & Urban Design': ['#eef3ea','#fafcf7','#1f2a1c','#667561','#c9d4c3',"'Playfair Display', serif","'Inter', sans-serif",'8px','none'],
      'Experience & Service Design': ['#fbfbfd','#ffffff','#14161f','#666b7d','#dcdfea',"'Inter', sans-serif","'Inter', sans-serif",'10px','0 6px 20px rgba(20,22,31,.06)']
    };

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

    function getContrastText(cssColor) {
      const hex = toHexColor(cssColor);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum > 0.58 ? '#111111' : '#ffffff';
    }

    const COLOR_TOKENS = [
      { key: 'bg', short: 'BG', label: 'Background', cssVar: '--d-bg' },
      { key: 'surface', short: 'Srf', label: 'Surface', cssVar: '--d-surface' },
      { key: 'text', short: 'Txt', label: 'Text', cssVar: '--d-text' },
      { key: 'muted', short: 'Mut', label: 'Muted', cssVar: '--d-muted' },
      { key: 'accent', short: 'Acc', label: 'Accent', cssVar: '--d-accent' },
      { key: 'accent2', short: 'Acc2', label: 'Accent 2', cssVar: '--d-accent2' },
      { key: 'border', short: 'Bdr', label: 'Border', cssVar: '--d-border' }
    ];

    const COLOR_STYLES = [
      { id: 'architectural-cyan-blueprint', label: 'Architectural Cyan Blueprint (Dark)', colors: { bg: '#0b3d6b', surface: '#0e497e', surface2: '#083259', text: '#ffffff', muted: '#b8d8f8', accent: '#38bdf8', accent2: '#fde047', border: '#7395b4' } },
      { id: 'minimalism', label: 'Minimalism (Dark)', colors: { bg: '#0a0a0a', surface: '#151515', surface2: '#1e1e1e', text: '#f5f5f5', muted: '#9e9e9e', accent: '#c251ec', accent2: '#7a31c4', border: '#3a3a3a' } },
      { id: 'crisp-paper', label: 'Crisp Paper (Light)', colors: { bg: '#f8fafc', surface: '#ffffff', surface2: '#f1f5f9', text: '#0f172a', muted: '#64748b', accent: '#2563eb', accent2: '#0ea5e9', border: '#cbd5e1' } },
      { id: 'warm-editorial', label: 'Warm Editorial (Light)', colors: { bg: '#faf6f0', surface: '#fffdf9', surface2: '#f2ebe0', text: '#1f1b18', muted: '#6e645b', accent: '#b45309', accent2: '#0f766e', border: '#ddd3c5' } }
    ];

    const PRESETS = [];
    Object.entries(DATA).forEach(([category, items]) => items.forEach(([name, era, desc]) => {
      const idx = PRESETS.length;
      const b = BASE[category];
      const dark = parseInt(b[0].slice(1, 3), 16) < 128;
      const h = (idx * 47) % 360;
      PRESETS.push({
        id: idx + 1, code: String(idx + 1).padStart(3, '0'), name, category, era, desc,
        theme: {
          bg: b[0], surface: b[1], text: b[2], muted: b[3], border: b[4],
          fontHead: b[5], fontBody: b[6], fontMono: "'IBM Plex Mono', monospace", radius: b[7], shadow: b[8],
          accent: toHexColor(`hsl(${h}, ${dark ? 80 : 65}%, ${dark ? 62 : 42}%)`),
          accent2: toHexColor(`hsl(${(h + 40) % 360}, ${dark ? 60 : 50}%, ${dark ? 48 : 58}%)`)
        }
      });
    }));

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

    function escapeHtml(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    let currentIndex = 0, hasRenderedInitial = false, activeGalleryCat = 'All', galleryPage = 0, autoFit = true, platformView = 'both';

    const DISCIPLINE_PLATFORMS = {
      'Graphic Design': {
        desktop: { variant: 'split', width: '1280px', shell: 'Artboard Studio Window', nav: ['Poster', 'Grid', 'Type', 'Export'], kpis: [['Grid', '12 col'], ['Ratio', '1:1.41'], ['Ink', '2-Spot']], inspector: [['Scale', '100%'], ['Bleed', '3 mm'], ['Proof', 'CMYK']], status: 'PRINT READY · 300 DPI', cta: 'Export PDF', note: 'Dual-pane composition canvas with live typographic grid overlay and right-side print inspector.' },
        mobile: { variant: 'cards', width: '390px', shell: 'Poster Deck Companion', hero: 'Active Specimen', chips: ['All', 'Poster', 'Grid', 'Color'], rows: [['Grid Spec', '12c'], ['Type Scale', '1.41'], ['Swatches', '7 tok'], ['Bleed', '3mm']], tabs: ['Deck', 'Grid', 'Type', 'Share'], pill: 'Spec', note: 'Card-deck specimen viewer with swipeable grid/type filter chips and 4-tab thumb dock.' }
      },
      'Web & UI Design': {
        desktop: { variant: 'topbar', width: '1280px', shell: 'Web App Workspace', nav: ['Overview', 'Components', 'Tokens', 'Flows'], kpis: [['Latency', '42 ms'], ['Tasks', '18 open'], ['Score', '98/100']], inspector: [['Breakpoint', '1280px'], ['State', 'Active'], ['A11y', 'AA']], status: 'SYNCED · COMPONENT LIBRARY V4', cta: 'Publish', note: 'Persistent top navigation bar, wide multi-column workspace, and pinned properties inspector.' },
        mobile: { variant: 'fab', width: '390px', shell: 'Native Mobile App Shell', hero: 'Today Queue', chips: ['All', 'Active', 'Review', 'Done'], rows: [['Nav Bar', 'Ready'], ['Auth Flow', 'QA'], ['Tokens', 'Synced'], ['Sheet', 'Draft']], tabs: ['Home', 'Flows', 'Tokens', 'More'], pill: 'App', note: 'Compact app header, filter chips, vertical task feed, bottom tab bar, and primary floating action button.' }
      },
      'Product & Industrial Design': {
        desktop: { variant: 'rail', width: '1320px', shell: 'CAD & BOM Workbench', nav: ['Assembly', 'Materials', 'Tolerances', 'Spec'], kpis: [['Mass', '412 g'], ['Tol', '±0.05'], ['Parts', '14']], inspector: [['Finish', 'Anodized'], ['Grade', '6061-T6'], ['Rev', 'R3']], status: 'ASSEMBLY VALID · 0 INTERFERENCES', cta: 'Release CAD', note: 'Left assembly tree, center metric/chart viewport, and right material & tolerance schedule.' },
        mobile: { variant: 'sheet', width: '390px', shell: 'Field Inspection Handheld', hero: 'Unit #04 Check', chips: ['Specs', 'Parts', 'QA', 'Notes'], rows: [['Mass', '412g'], ['Clearance', '0.05'], ['Anodize', 'Pass'], ['Torque', '1.8Nm']], tabs: ['Scan', 'Parts', 'QA', 'Log'], pill: 'Field', note: 'Bottom-sheet checklist rising over the active unit summary for one-handed bench inspections.' }
      },
      'Architecture': {
        desktop: { variant: 'split', width: '1360px', shell: 'Drafting Sheet Console', nav: ['Plan', 'Section', 'Elevations', 'Schedule'], kpis: [['Area', '1,840 m²'], ['Span', '24 m'], ['Level', '+04.2']], inspector: [['Scale', '1:100'], ['North', '↑ 12°'], ['Sheet', 'A-204']], status: 'DRAWING SET · ISSUED FOR REVIEW', cta: 'Plot Set', note: 'Widescreen plan-and-schedule split with crisp title strip, sheet index, and revision metadata.' },
        mobile: { variant: 'sheet', width: '390px', shell: 'Site Walk Sheet Viewer', hero: 'Sheet A-204', chips: ['Plan', 'Sec', 'Det', 'RFI'], rows: [['Grid B4', '+4.2m'], ['Glazing', 'Low-E'], ['Column', 'C-12'], ['RFI #19', 'Open']], tabs: ['Plan', 'Pins', 'RFI', 'Docs'], pill: 'Site', note: 'Touch-friendly site pin sheet docked at the bottom over quick plan/section toggles.' }
      },
      'Interior Design': {
        desktop: { variant: 'topbar', width: '1280px', shell: 'Room Board & FF&E Suite', nav: ['Concept', 'Rooms', 'Materials', 'Budget'], kpis: [['Rooms', '6 zones'], ['Finish', '18 SKUs'], ['Budget', '84%']], inspector: [['Daylight', 'East'], ['Wood', 'White Oak'], ['Lead', '6 wks']], status: 'CLIENT PRESENTATION · REV 2', cta: 'Share Board', note: 'Horizontal room-phase navigation paired with material tiles and live finish schedule.' },
        mobile: { variant: 'cards', width: '390px', shell: 'Lookbook & Swatch App', hero: 'Living Zone', chips: ['Oak', 'Linen', 'Stone', 'Brass'], rows: [['Sofa', '84 in'], ['Pendant', 'Brass'], ['Rug', '9×12'], ['Paint', 'Chalk']], tabs: ['Rooms', 'Swatches', 'Shop', 'Client'], pill: 'Look', note: 'Visual 2-up material card grid with horizontal room/finish chips for showroom walks.' }
      },
      'Typography': {
        desktop: { variant: 'split', width: '1240px', shell: 'Specimen & OpenType Lab', nav: ['Glyphs', 'Waterfall', 'Optical', 'Kerning'], kpis: [['Glyphs', '842'], ['Axes', '3 var'], ['Pairs', '1,240']], inspector: [['Weight', '400–800'], ['Track', '-0.02em'], ['Size', '64 px']], status: 'OPENTYPE READY · WOFF2 SUBSET', cta: 'Export Font', note: 'Left live specimen waterfall beside a right OpenType feature and metric tuning column.' },
        mobile: { variant: 'cards', width: '390px', shell: 'Pocket Type Tester', hero: 'Aa · Specimen', chips: ['400', '500', '700', 'Italic'], rows: [['Body', '16px'], ['Lead', '1.55'], ['Measure', '38ch'], ['Track', '0em']], tabs: ['Test', 'Glyphs', 'Pairs', 'Info'], pill: 'Aa', note: 'Thumb-reachable weight pills above compact reading-scale cards for phone legibility checks.' }
      },
      'Fashion Design': {
        desktop: { variant: 'topbar', width: '1320px', shell: 'Atelier Line Sheet Studio', nav: ['Collection', 'Looks', 'Fabrics', 'Orders'], kpis: [['Looks', '28 pcs'], ['Fabric', '9 mills'], ['Season', 'AW 27']], inspector: [['Cut', 'Tailored'], ['Fiber', 'Wool'], ['Lead', '10 wks']], status: 'MAISON ARCHIVE · LOOKBOOK LIVE', cta: 'Book Buyer', note: 'Editorial top-bar workspace pairing lookbook grid overview with garment specification rail.' },
        mobile: { variant: 'cards', width: '390px', shell: 'Clienteling Lookbook App', hero: 'Look 04 · Coat', chips: ['All', 'Outer', 'Knit', 'Trim'], rows: [['Fabric', 'Wool'], ['Size', '36–44'], ['Stock', '14 pcs'], ['Drop', 'Oct']], tabs: ['Looks', 'Bag', 'VIP', 'Notes'], pill: 'AW27', note: '2-up portrait look tiles with quick size/stock badges and concierge tab navigation.' }
      },
      'Motion & Film Design': {
        desktop: { variant: 'timeline', width: '1360px', shell: 'NLE Timeline & Comms Deck', nav: ['Shots', 'Tracks', 'FX', 'Render'], kpis: [['FPS', '24.00'], ['Shots', '46 cuts'], ['Time', '02:14']], inspector: [['Codec', 'ProRes'], ['Color', 'ACES'], ['Audio', '48 kHz']], status: 'RENDER QUEUE · 3/4 COMPLETE', cta: 'Render', note: 'Wide horizontal frame/track timeline dominating the lower canvas with compact shot bin rail.' },
        mobile: { variant: 'fab', width: '390px', shell: 'Dailies Review App', hero: 'Reel 02 · 00:48', chips: ['All', 'Note', 'Appr', 'VFX'], rows: [['Shot 12', 'Pass'], ['Shot 15', 'Note'], ['Shot 19', 'Fix'], ['Shot 22', 'Pass']], tabs: ['Reel', 'Notes', 'Cuts', 'Sync'], pill: '24fps', note: 'Vertical shot-approval feed with quick comment FAB and compact playback status header.' }
      },
      'Game & Illustration': {
        desktop: { variant: 'rail', width: '1320px', shell: 'Sprite & Scene Editor', nav: ['Layers', 'Palette', 'Frames', 'Atlas'], kpis: [['Grid', '32×32'], ['Colors', '16 idx'], ['FPS', '12 anim']], inspector: [['Layer', 'FG-02'], ['Blend', 'Normal'], ['Scale', '4×']], status: 'ATLAS PACKED · 60 FPS TARGET', cta: 'Build Atlas', note: 'Tool rail, central canvas viewport with bar preview, and right layer/palette inspector.' },
        mobile: { variant: 'fab', width: '390px', shell: 'Playtest HUD Companion', hero: 'Stage 04 · Live', chips: ['HUD', 'Map', 'Inv', 'Log'], rows: [['HP', '84/100'], ['Energy', '62%'], ['Items', '6/12'], ['FPS', '60']], tabs: ['Play', 'Pack', 'Map', 'Menu'], pill: 'HUD', note: 'Thumb-zone action dock with compact stat tiles and floating quick-action trigger.' }
      },
      'Landscape & Urban Design': {
        desktop: { variant: 'topbar', width: '1320px', shell: 'GIS & Canopy Masterplan', nav: ['Map', 'Canopy', 'Transit', 'Stormwater'], kpis: [['Canopy', '42%'], ['Walk', '88 idx'], ['Runoff', '-36%']], inspector: [['Zone', 'Mixed'], ['Slope', '3.2%'], ['Native', '91%']], status: 'PARCEL AUDIT · LAYER ACTIVE', cta: 'Export GIS', note: 'Top layer switcher spanning full-width map KPIs and right parcel telemetry panel.' },
        mobile: { variant: 'sheet', width: '390px', shell: 'Field Survey App', hero: 'Corridor B · Park', chips: ['Tree', 'Path', 'Drain', 'Note'], rows: [['Canopy', '42%'], ['Bench', '8 ok'], ['Drain', 'Clear'], ['Slope', '3.2%']], tabs: ['Map', 'Log', 'Photo', 'Sync'], pill: 'GPS', note: 'Slide-up field-log sheet anchoring site observations below compact corridor filter chips.' }
      },
      'Experience & Service Design': {
        desktop: { variant: 'timeline', width: '1320px', shell: 'Service Blueprint Board', nav: ['Stages', 'Front', 'Back', 'Pain'], kpis: [['CSAT', '4.7/5'], ['Steps', '9 touch'], ['Drop', '-18%']], inspector: [['Persona', 'Lead'], ['SLA', '4 min'], ['Owner', 'Ops']], status: 'BLUEPRINT V3 · 12 EVIDENCE LINKS', cta: 'Share Map', note: 'Horizontal journey-stage swimlane matrix linking frontstage actions to backstage ops.' },
        mobile: { variant: 'sheet', width: '390px', shell: 'Research Capture App', hero: 'Session #08', chips: ['Quote', 'Pain', 'Win', 'Tag'], rows: [['Step 2', 'Delay'], ['Step 4', 'Clear'], ['Step 6', 'Confuse'], ['Step 7', 'Delight']], tabs: ['Notes', 'Map', 'Clips', 'Sync'], pill: 'Live', note: 'Fast single-thumb tagging chips and bottom insight sheet for live user interviews.' }
      }
    };
    const GALLERY_PAGE_SIZE = 9;
    const viewHistory = [], MAX_VIEW_HISTORY = 100;

    const stage = document.getElementById('dashboard-stage');
    const scaleFrame = document.getElementById('dashboard-scale-frame');
    const contentEl = document.getElementById('dashboard-content');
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

    function initChromePalette() {
      chromePaletteEl.innerHTML = '';
      chromePaletteBtn = document.createElement('button');
      chromePaletteBtn.type = 'button';
      chromePaletteBtn.id = 'btn-open-palette';
      chromePaletteBtn.className = 'chrome-btn chrome-palette-btn';
      chromePaletteBtn.title = 'Customize Design Colors';
      chromePaletteBtn.setAttribute('aria-label', 'Customize Design Colors');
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
      const p = PRESETS[currentIndex];
      COLOR_TOKENS.forEach(tok => {
        if (draftColors[tok.key] !== undefined) {
          updateActivePresetColor(tok.key, draftColors[tok.key]);
        }
      });
      closePaletteModal();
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
        ? 'Customize Design Colors (modified)'
        : 'Customize Design Colors';
      if (chromePaletteBtn) {
        chromePaletteBtn.classList.toggle('active', customized);
        chromePaletteBtn.title = titleText;
      }
      if (mobilePaletteBtn) {
        mobilePaletteBtn.classList.toggle('active', customized);
        mobilePaletteBtn.title = titleText;
      }
    }

    function updateActivePresetColor(key, value) {
      const p = PRESETS[currentIndex], t = p.theme;
      t[key] = value;
      stage.style.setProperty(`--d-${key}`, value);
      if (key === 'surface') stage.style.setProperty('--d-surface2', value);

      const sw = contentEl.querySelector(`.gd-sw[data-token="${key}"]`);
      if (sw) {
        sw.style.background = value;
        sw.style.color = getContrastText(value);
        const hexEl = sw.querySelector('.gd-sw-hex');
        if (hexEl) hexEl.textContent = value;
        const swInput = sw.querySelector('.gd-sw-input');
        const hex = toHexColor(value);
        if (swInput && swInput.value !== hex) swInput.value = hex;
      }
      syncChromePalette();
    }

    function renderPlatformShowcase(p) {
      const spec = DISCIPLINE_PLATFORMS[p.category] || DISCIPLINE_PLATFORMS['Web & UI Design'];
      const d = spec.desktop;
      const m = spec.mobile;
      const barHeights = [36, 58, 46, 78, 62, 92, 72, 84];
      return `<div class="gd-panel gd-platforms">
        <div class="gd-platforms-head">
          <h2>Distinct Platform Apps — Desktop &amp; Mobile</h2>
          <div class="gd-view-toggle" role="group" aria-label="Platform preview mode">
            <button type="button" class="gd-view-btn ${platformView === 'both' ? 'active' : ''}" data-view="both">Both</button>
            <button type="button" class="gd-view-btn ${platformView === 'desktop' ? 'active' : ''}" data-view="desktop">Desktop</button>
            <button type="button" class="gd-view-btn ${platformView === 'mobile' ? 'active' : ''}" data-view="mobile">Mobile</button>
          </div>
        </div>
        <div class="gd-platform-grid mode-${escapeHtml(platformView)}">
          <div class="gd-plat-card is-desktop">
            <div class="gd-plat-meta"><strong>Desktop App · ${escapeHtml(d.shell)}</strong><span>${escapeHtml(d.width)}</span></div>
            <div class="gd-desk-frame var-${escapeHtml(d.variant)}">
              <div class="gd-desk-bar">
                <span class="gd-desk-dots"><i></i><i></i><i></i></span>
                <span class="gd-desk-title">${escapeHtml(p.name)} — ${escapeHtml(d.shell)}</span>
                <span>${escapeHtml(p.code)}</span>
              </div>
              <div class="gd-desk-topnav">${d.nav.map((n, i) => `<span class="${i === 0 ? 'on' : ''}">${escapeHtml(n)}</span>`).join('')}</div>
              <div class="gd-desk-body">
                <aside class="gd-desk-rail">${d.nav.map((n, i) => `<div class="gd-desk-nav-item ${i === 0 ? 'on' : ''}">${escapeHtml(n)}</div>`).join('')}</aside>
                <div class="gd-desk-canvas">
                  <div class="gd-desk-canvas-head">
                    <span class="gd-desk-h">${escapeHtml(p.name.split('/')[0].trim())}</span>
                    <span class="gd-desk-cta">${escapeHtml(d.cta)}</span>
                  </div>
                  <div class="gd-desk-tiles">${d.kpis.map(([k, v]) => `<div class="gd-desk-tile"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`).join('')}</div>
                  <div class="gd-desk-bars">${barHeights.map((h, i) => `<i class="${i === 5 ? 'hi' : ''}" style="height:${h}%"></i>`).join('')}</div>
                </div>
                <aside class="gd-desk-insp">${d.inspector.map(([k, v]) => `<div class="gd-desk-insp-row"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('')}</aside>
              </div>
              <div class="gd-desk-status"><span>${escapeHtml(d.status)}</span><span>${escapeHtml(p.category)}</span></div>
            </div>
            <div class="gd-plat-note">${escapeHtml(d.note)}</div>
          </div>
          <div class="gd-plat-card is-mobile">
            <div class="gd-plat-meta"><strong>Mobile App · ${escapeHtml(m.shell)}</strong><span>${escapeHtml(m.width)}</span></div>
            <div class="gd-mob-frame var-${escapeHtml(m.variant)}">
              <div class="gd-mob-status"><span>9:41</span><span class="gd-mob-notch"></span><span>5G</span></div>
              <div class="gd-mob-header">
                <span class="gd-mob-title">${escapeHtml(p.name.split('/')[0].trim())}</span>
                <span class="gd-mob-pill">${escapeHtml(m.pill)}</span>
              </div>
              <div class="gd-mob-content">
                <div class="gd-mob-hero"><span>${escapeHtml(p.category)}</span><strong>${escapeHtml(m.hero)}</strong></div>
                <div class="gd-mob-chips">${m.chips.map((c, i) => `<span class="gd-mob-chip ${i === 0 ? 'on' : ''}">${escapeHtml(c)}</span>`).join('')}</div>
                <div class="gd-mob-list">
                  ${m.variant === 'sheet' ? '<div class="gd-mob-sheet-handle"></div>' : ''}
                  ${m.rows.map(([k, v]) => `<div class="gd-mob-row"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('')}
                </div>
                <span class="gd-mob-fab" aria-hidden="true">+</span>
              </div>
              <div class="gd-mob-tabbar">${m.tabs.map((tb, i) => `<span class="gd-mob-tab ${i === 0 ? 'on' : ''}">${escapeHtml(tb)}</span>`).join('')}</div>
            </div>
            <div class="gd-plat-note">${escapeHtml(m.note)}</div>
          </div>
        </div>
      </div>`;
    }

    function renderSheet(p) {
      const t = p.theme;
      const siblings = PRESETS.filter(x => x.category === p.category);
      return `<div class="gd-sheet">
        <div class="gd-kicker">${escapeHtml(p.code)} · ${escapeHtml(p.category)} · ${escapeHtml(p.era)}</div>
        <h1 class="gd-title">${escapeHtml(p.name)}</h1>
        <p class="gd-desc">${escapeHtml(p.desc)}</p>
        ${renderPlatformShowcase(p)}
        <div class="gd-grid" style="margin-top:24px;">
          <div class="gd-panel"><h2>Color Palette</h2><div class="gd-swatches">${COLOR_TOKENS.map(tok => {
            const val = t[tok.key];
            const hex = toHexColor(val);
            const fg = getContrastText(val);
            return `<label class="gd-sw" data-token="${escapeHtml(tok.key)}" style="background:${escapeHtml(val)};color:${fg}" title="Click to pick ${escapeHtml(tok.label)} color (${escapeHtml(val)})"><input type="color" class="gd-sw-input" data-token="${escapeHtml(tok.key)}" value="${escapeHtml(hex)}" aria-label="Edit ${escapeHtml(tok.label)} color" /><span class="gd-sw-name">${escapeHtml(tok.label)}</span><span class="gd-sw-hex">${escapeHtml(val)}</span></label>`;
          }).join('')}</div></div>
          <div class="gd-panel"><h2>Font Type</h2><div class="gd-type-head">${escapeHtml(p.name.split(' ')[0])} Aa</div><div class="gd-type-body">Body copy sample — the quick brown fox jumps over the lazy dog.</div></div>
        </div>
        <div class="gd-related gd-panel"><h2>More in ${escapeHtml(p.category)}</h2><div class="gd-pills">${siblings.map(s =>
          `<button type="button" class="gd-pill ${s.id === p.id ? 'cur' : ''}" data-idx="${s.id - 1}">${escapeHtml(s.name)}</button>`).join('')}</div></div>
      </div>`;
    }

    let fitRaf = null;
    function scheduleFit() {
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => { fitRaf = null; fitDashboard(); });
    }

    function fitDashboard() {
      const chromeH = explorerChrome.classList.contains('hidden-bar') ? 0 : Math.ceil(explorerChrome.getBoundingClientRect().height);
      if (!autoFit || isMobileViewport()) {
        document.body.classList.remove('auto-fit-active');
        stage.classList.remove('auto-fit');
        stage.style.minHeight = `${Math.max(200, window.innerHeight - chromeH)}px`;
        scaleFrame.style.height = '';
        Object.assign(contentEl.style, { position: '', left: '', top: '', width: '100%', transform: '' });
        if (!isMobileViewport()) {
          fitBtn.classList.remove('active');
          fitBtn.innerHTML = '⛶ 100% <span class="chrome-kbd">F</span>';
        }
        return;
      }
      document.body.classList.add('auto-fit-active');
      stage.classList.add('auto-fit');
      stage.style.minHeight = '';
      fitBtn.classList.add('active');
      const r = stage.getBoundingClientRect();
      const availW = Math.max(240, Math.floor(r.width) || document.documentElement.clientWidth);
      const availH = Math.max(200, Math.floor(r.height) || (window.innerHeight - chromeH));
      const designW = Math.max(availW, 1100);
      Object.assign(contentEl.style, { position: 'absolute', top: '0', left: '50%', width: `${designW}px`, transform: 'translateX(-50%) scale(1)' });
      const naturalH = Math.max(1, contentEl.scrollHeight);
      const scale = Math.min(availW / designW, availH / naturalH, 1.5);
      const offsetY = Math.max(0, Math.floor((availH - naturalH * scale) / 2));
      contentEl.style.top = `${offsetY}px`;
      contentEl.style.transform = `translateX(-50%) scale(${scale.toFixed(4)})`;
      scaleFrame.style.height = `${availH}px`;
      fitBtn.innerHTML = `⛶ ${Math.round(scale * 100)}% <span class="chrome-kbd">F</span>`;
    }

    function initDropdown() {
      [...new Set(PRESETS.map(p => p.category))].forEach(cat => {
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
      const isEmpty = !viewHistory.length;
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
    function undoLastView() { if (viewHistory.length) renderPreset(viewHistory.pop(), false); }

    function renderPreset(index, recordHistory = true) {
      const nextIndex = (index + PRESETS.length) % PRESETS.length;
      if (hasRenderedInitial && recordHistory && nextIndex !== currentIndex) {
        viewHistory.push(currentIndex);
        if (viewHistory.length > MAX_VIEW_HISTORY) viewHistory.shift();
      }
      hasRenderedInitial = true;
      currentIndex = nextIndex;
      const p = PRESETS[currentIndex], t = p.theme;
      stage.className = autoFit ? 'auto-fit' : '';
      const vars = { bg: t.bg, surface: t.surface, surface2: t.surface, text: t.text, muted: t.muted, accent: t.accent, accent2: t.accent2, border: t.border, 'font-head': t.fontHead, 'font-body': t.fontBody, 'font-mono': t.fontMono, radius: t.radius, shadow: t.shadow };
      Object.entries(vars).forEach(([k, v]) => stage.style.setProperty(`--d-${k}`, v));
      contentEl.innerHTML = renderSheet(p);
      contentEl.querySelectorAll('.gd-sw-input').forEach(inp => inp.addEventListener('input', e => updateActivePresetColor(inp.dataset.token, e.target.value)));
      contentEl.querySelectorAll('.gd-pill').forEach(b => b.addEventListener('click', () => renderPreset(Number(b.dataset.idx))));
      contentEl.querySelectorAll('.gd-view-btn').forEach(b => b.addEventListener('click', () => {
        platformView = b.dataset.view || 'both';
        const grid = contentEl.querySelector('.gd-platform-grid');
        if (grid) grid.className = `gd-platform-grid mode-${platformView}`;
        contentEl.querySelectorAll('.gd-view-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === platformView));
        scheduleFit();
      }));
      selectEl.value = currentIndex;
      document.getElementById('badge-arch').textContent = p.category.toUpperCase();
      document.getElementById('badge-density').textContent = p.era.toUpperCase();
      document.getElementById('btn-export-skill').title = `Download ${getSkillFilename(p)} (E)`;
      if (mobileExportBtn) mobileExportBtn.title = `Download ${getSkillFilename(p)}`;
      syncChromePalette();
      updateUndoButton();
      scheduleFit();
    }

    /* SKILL.md exporter */
    function slugify(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
    function getSkillFilename(p) { return `${slugify(p.name)}-SKILL.md`; }
    function yamlQuote(s) { return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`; }
    function buildSkillMarkdown(p) {
      const t = p.theme;
      const spec = DISCIPLINE_PLATFORMS[p.category] || DISCIPLINE_PLATFORMS['Web & UI Design'];
      const d = spec.desktop;
      const m = spec.mobile;
      return `---
name: ${slugify(p.name)}-design
description: ${yamlQuote(`Apply the "${p.name}" (${p.category}) design style across both distinct Desktop App and Mobile App layouts. ${p.desc}`)}
---

# ${p.name}

- **Discipline:** ${p.category}
- **Era / Origin:** ${p.era}

## Description

${p.desc}

## Representative Tokens

| Token | Value |
| --- | --- |
| Background | \`${t.bg}\` |
| Surface | \`${t.surface}\` |
| Text | \`${t.text}\` |
| Muted | \`${t.muted}\` |
| Accent | \`${t.accent}\` |
| Accent 2 | \`${t.accent2}\` |
| Border | \`${t.border}\` |
| Heading font | \`${t.fontHead}\` |
| Body font | \`${t.fontBody}\` |
| Radius | \`${t.radius}\` |
| Shadow | \`${t.shadow}\` |

## Desktop App Design — ${d.shell}

- **Target Canvas:** \`${d.width}\`+ (widescreen desktop application shell)
- **Layout Archetype:** \`${d.variant}\` — ${d.note}
- **Navigation Pattern:** Persistent desktop navigation (${d.nav.join(' · ')}) with window titlebar and bottom status bar (\`${d.status}\`).
- **Primary Modules:** KPI summary strip (${d.kpis.map(([k, v]) => `${k}: ${v}`).join(', ')}), main canvas with \`${d.cta}\` action, and pinned right inspector (${d.inspector.map(([k]) => k).join(', ')}).
- **Interaction Model:** Pointer + keyboard shortcuts, multi-pane simultaneous visibility, hover affordances, and dense comparative scanning.

\`\`\`css
.desktop-app { display: grid; grid-template-rows: auto 1fr auto; min-height: 100vh; background: ${t.bg}; color: ${t.text}; }
.desktop-body { display: grid; grid-template-columns: ${d.variant === 'topbar' ? 'minmax(0, 1fr) 260px' : d.variant === 'split' ? 'minmax(0, 1.1fr) minmax(0, 1fr)' : d.variant === 'timeline' ? '200px minmax(0, 1fr)' : '220px minmax(0, 1fr) 260px'}; gap: 0; }
\`\`\`

## Mobile App Design — ${m.shell}

- **Target Canvas:** \`${m.width}\` (portrait handheld native app shell with safe-area insets)
- **Layout Archetype:** \`${m.variant}\` — ${m.note}
- **Navigation Pattern:** Compact top app header (\`${m.pill}\` badge) + thumb-zone 4-tab bottom navigation bar (${m.tabs.join(' · ')}).
- **Primary Modules:** Single focused hero card (\`${m.hero}\`), horizontal filter chips (${m.chips.join(', ')}), and concise stacked rows (${m.rows.map(([k]) => k).join(', ')})${m.variant === 'fab' ? ' with a primary floating action button (+).' : m.variant === 'sheet' ? ' inside a draggable bottom sheet.' : m.variant === 'cards' ? ' arranged in a compact 2-column card deck.' : '.'}
- **Interaction Model:** One-handed thumb reachability, \`>= 44px × 44px\` tap targets, swipe/scroll disclosure instead of hover tooltips, and zero horizontal page overflow.

\`\`\`css
.mobile-app { max-width: ${m.width}; margin: 0 auto; display: flex; flex-direction: column; min-height: 100dvh; background: ${t.bg}; color: ${t.text}; }
.mobile-content { flex: 1; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
.mobile-tabbar { position: sticky; bottom: 0; display: grid; grid-template-columns: repeat(4, 1fr); min-height: 56px; border-top: 1px solid ${t.border}; background: ${t.surface}; }
\`\`\`

## Desktop vs. Mobile Distinctions (Same Style, Distinct Structure)

| Dimension | Desktop App (\`${d.width}\`) | Mobile App (\`${m.width}\`) |
| --- | --- | --- |
| **Shell** | ${d.shell} | ${m.shell} |
| **Navigation** | ${d.nav.join(' / ')} (${d.variant} chrome) | Bottom tab bar: ${m.tabs.join(' / ')} |
| **Composition** | Multi-pane canvas + right inspector | Single-column focus + ${m.variant} pattern |
| **Primary Control** | \`${d.cta}\` toolbar button | ${m.variant === 'fab' ? 'Thumb-zone FAB (+)' : m.variant === 'sheet' ? 'Bottom sheet + chips' : 'Header pill + filter chips'} |
| **Status Chrome** | Persistent bottom status bar | Top OS status bar + safe-area bottom bar |

## Guidance

- Keep **both** the Desktop App and Mobile App unmistakably faithful to **${p.name}** by sharing the exact color tokens, typography, border radius (\`${t.radius}\`), and shadow (\`${t.shadow}\`).
- Do **not** merely shrink the desktop multi-pane layout onto a phone; adapt navigation, hierarchy, and disclosure to each platform's distinct pattern above.
- Keep the whole piece consistent with this one style rather than mixing in others.
`;
    }

    let toastTimer = null;
    function showExportToast(msg) {
      const toast = document.getElementById('export-toast');
      toast.textContent = `✓ ${msg}`;
      toast.classList.add('visible');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
    }
    function downloadBlobFile(filename, blob, msg) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showExportToast(msg || `Downloaded ${filename}`);
      try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'general-design', event: 'export' }, (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin); } catch (_err) {}
    }
    const CRC_TABLE = (() => {
      const t = new Uint32Array(256);
      for (let i = 0; i < 256; i++) { let c = i; for (let j = 0; j < 8; j++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
      return t;
    })();
    function crc32(bytes) {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    }
    // Minimal zero-dependency ZIP builder (STORE method, UTF-8 names)
    function buildZipBlob(entries) {
      const enc = new TextEncoder(), now = new Date();
      const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
      const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);
      const local = [], central = [];
      let offset = 0;
      for (const e of entries) {
        const name = enc.encode(e.path), data = enc.encode(e.content), crc = crc32(data);
        const lh = new Uint8Array(30 + name.length), lv = new DataView(lh.buffer);
        lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
        lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true); lv.setUint32(14, crc, true);
        lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true);
        lh.set(name, 30);
        const ch = new Uint8Array(46 + name.length), cv = new DataView(ch.buffer);
        cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
        cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
        cv.setUint32(42, offset, true);
        ch.set(name, 46);
        local.push(lh, data); central.push(ch);
        offset += lh.length + data.length;
      }
      const size = central.reduce((n, p) => n + p.length, 0);
      const eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
      ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
      return new Blob([...local, ...central, eocd], { type: 'application/zip' });
    }
    function exportPresetSkill(i) {
      const p = PRESETS[(i + PRESETS.length) % PRESETS.length];
      downloadBlobFile(getSkillFilename(p), new Blob([buildSkillMarkdown(p)], { type: 'text/markdown;charset=utf-8' }));
    }
    function exportAllPresetsSkill() {
      const entries = PRESETS.map(p => ({ path: `${slugify(p.code)}-${slugify(p.name)}/SKILL.md`, content: buildSkillMarkdown(p) }));
      const filename = 'general-designs-skills.zip';
      downloadBlobFile(filename, buildZipBlob(entries), `Downloaded ${filename} (${entries.length} folders)`);
    }

    function getFilteredGalleryPresets() {
      const q = gallerySearch.value.trim().toLowerCase();
      return PRESETS.filter(p =>
        (activeGalleryCat === 'All' || p.category === activeGalleryCat) &&
        (!q || [p.name, p.code, p.category, p.era, p.desc].some(s => s.toLowerCase().includes(q))));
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
        return `<div class="swatch-card ${(p.id - 1) === currentIndex ? 'current' : ''}" data-idx="${p.id - 1}">
          <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
            <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:15px;">Aa</span>
            <div class="swatch-bars">
              <div class="swatch-bar" style="height:10px;background:${escapeHtml(t.muted)};"></div>
              <div class="swatch-bar" style="height:16px;background:${escapeHtml(t.accent2)};"></div>
              <div class="swatch-bar" style="height:24px;background:${escapeHtml(t.accent)};"></div>
            </div>
          </div>
          <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
          <div class="swatch-footer">
            <div class="swatch-meta"><span>${escapeHtml(p.category)}</span><span>·</span><span>${escapeHtml(p.era)}</span></div>
            <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
          </div>
        </div>`;
      }).join('');
      galleryGrid.scrollTop = 0;
      galleryGrid.querySelectorAll('.swatch-card').forEach(c => c.addEventListener('click', () => {
        renderPreset(Number(c.dataset.idx));
        galleryModal.classList.remove('open');
      }));
      galleryGrid.querySelectorAll('.swatch-export-btn').forEach(b => b.addEventListener('click', e => {
        e.stopPropagation();
        exportPresetSkill(Number(b.dataset.exportIdx));
      }));
    }
    function openCategoryPopup(cat) {
      const catModal = document.getElementById('gallery-cat-modal');
      const catTitle = document.getElementById('gallery-cat-title');
      const catGrid = document.getElementById('gallery-cat-grid');
      if (!catModal || !catTitle || !catGrid) return;
      const items = cat === 'All' ? PRESETS : PRESETS.filter(p => p.category === cat);
      catTitle.textContent = `${cat} (${items.length})`;
      if (!items.length) {
        catGrid.innerHTML = `<div class="gallery-empty">No matching styles found.</div>`;
      } else {
        catGrid.innerHTML = items.map(p => {
          const t = p.theme;
          return `<div class="swatch-card ${(p.id - 1) === currentIndex ? 'current' : ''}" data-idx="${p.id - 1}">
            <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
              <span style="font-family:${escapeHtml(t.fontHead)};color:${escapeHtml(t.text)};font-weight:800;font-size:15px;">Aa</span>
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
        catGrid.querySelectorAll('.swatch-card').forEach(c => c.addEventListener('click', () => {
          renderPreset(Number(c.dataset.idx));
          closeCategoryPopup();
          galleryModal.classList.remove('open');
        }));
        catGrid.querySelectorAll('.swatch-export-btn').forEach(b => b.addEventListener('click', e => {
          e.stopPropagation();
          exportPresetSkill(Number(b.dataset.exportIdx));
        }));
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
      const cats = ['All', ...new Set(PRESETS.map(p => p.category))];
      galleryCats.innerHTML = cats.map(c => `<button class="cat-pill ${c === 'All' ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('') +
        `<select id="gallery-cat-select" class="chrome-select gallery-cat-select" aria-label="Select category to browse designs">` +
        `<option value="" selected disabled>Select Category...</option>` +
        cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
        `</select>`;
      galleryCats.querySelectorAll('.cat-pill').forEach(btn => btn.addEventListener('click', () => {
        activeGalleryCat = btn.dataset.cat;
        galleryPage = 0;
        galleryCats.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderGallery();
      }));
      const catSel = document.getElementById('gallery-cat-select');
      if (catSel) catSel.addEventListener('change', () => {
        if (catSel.value) openCategoryPopup(catSel.value);
      });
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
      showExportToast(`Applied "${labelText}" color style to all ${PRESETS.length} designs`);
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
        showExportToast(`Restored original colors for all ${PRESETS.length} designs`);
      });

      syncGalleryColorSwatches();
    }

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
    fitBtn.addEventListener('click', () => { autoFit = !autoFit; scheduleFit(); });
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
      explorerChrome.classList.add('hidden-bar'); floatingConsole.classList.add('hidden-bar'); restoreBtn.classList.add('visible'); scheduleFit();
    });
    restoreBtn.addEventListener('click', () => {
      explorerChrome.classList.remove('hidden-bar'); floatingConsole.classList.remove('hidden-bar'); restoreBtn.classList.remove('visible'); scheduleFit();
    });

    // Draggable floating console
    let consoleCustomPos = false;
    function clampFloatingConsole() {
      if (!consoleCustomPos || floatingConsole.classList.contains('hidden-bar')) return;
      const r = floatingConsole.getBoundingClientRect();
      floatingConsole.style.left = `${Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - r.width - 8))}px`;
      floatingConsole.style.top = `${Math.min(Math.max(8, r.top), Math.max(8, window.innerHeight - r.height - 8))}px`;
    }
    let dragState = null;
    consoleHandle.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const r = floatingConsole.getBoundingClientRect();
      consoleCustomPos = true;
      Object.assign(floatingConsole.style, { left: `${r.left}px`, top: `${r.top}px`, bottom: 'auto', transform: 'none' });
      floatingConsole.classList.add('dragging');
      consoleHandle.setPointerCapture(e.pointerId);
      dragState = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height };
    });
    consoleHandle.addEventListener('pointermove', e => {
      if (!dragState || e.pointerId !== dragState.id) return;
      floatingConsole.style.left = `${Math.min(Math.max(8, e.clientX - dragState.ox), Math.max(8, window.innerWidth - dragState.w - 8))}px`;
      floatingConsole.style.top = `${Math.min(Math.max(8, e.clientY - dragState.oy), Math.max(8, window.innerHeight - dragState.h - 8))}px`;
    });
    const endDrag = e => {
      if (!dragState || e.pointerId !== dragState.id) return;
      floatingConsole.classList.remove('dragging');
      if (consoleHandle.hasPointerCapture(e.pointerId)) consoleHandle.releasePointerCapture(e.pointerId);
      dragState = null;
    };
    consoleHandle.addEventListener('pointerup', endDrag);
    consoleHandle.addEventListener('pointercancel', endDrag);
    consoleHandle.addEventListener('dblclick', () => {
      consoleCustomPos = false;
      Object.assign(floatingConsole.style, { left: '', top: '', bottom: '', transform: '' });
    });

    window.addEventListener('resize', () => { clampFloatingConsole(); scheduleFit(); });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleFit).observe(explorerChrome);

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
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowRight') renderPreset(currentIndex + 1);
      else if (e.key === 'ArrowLeft') renderPreset(currentIndex - 1);
      else if (k === 'r') document.getElementById('btn-random').click();
      else if (k === 'z') undoLastView();
      else if (k === 'a') document.getElementById('btn-gallery').click();
      else if (k === 'e') exportPresetSkill(currentIndex);
      else if (k === 'f') fitBtn.click();
      else if (e.key === 'Escape') galleryModal.classList.remove('open');
    });

    window.addEventListener('DOMContentLoaded', () => {
      initDropdown();
      initChromePalette();
      initGalleryCats();
      initGalleryColorBar();
      renderPreset(0);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit);
    });
    })();
  
