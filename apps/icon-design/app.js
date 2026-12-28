    (() => {
    'use strict';

    /* ========================================================================
       COLOR UTILITIES
       ======================================================================== */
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

    function shiftHex(hex, amount) {
      const h = toHexColor(hex);
      const clamp = n => Math.max(0, Math.min(255, Math.round(n)));
      const r = clamp(parseInt(h.slice(1, 3), 16) + amount);
      const g = clamp(parseInt(h.slice(3, 5), 16) + amount);
      const b = clamp(parseInt(h.slice(5, 7), 16) + amount);
      return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    }

    function getContrastText(cssColor) {
      const hex = toHexColor(cssColor);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum > 0.58 ? '#111111' : '#ffffff';
    }

    function isDarkColor(cssColor) {
      const hex = toHexColor(cssColor);
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
    }

    function escapeHtml(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
      { id: 'architectural-cyan-blueprint', label: 'Architectural Cyan Blueprint (Dark)', colors: { bg: '#0b3d6b', surface: '#0e497e', text: '#ffffff', muted: '#b8d8f8', accent: '#38bdf8', accent2: '#fde047', border: '#7395b4' } },
      { id: 'minimalism', label: 'Minimalism (Dark)', colors: { bg: '#0a0a0a', surface: '#151515', text: '#f5f5f5', muted: '#9e9e9e', accent: '#c251ec', accent2: '#7a31c4', border: '#3a3a3a' } },
      { id: 'crisp-paper', label: 'Crisp Paper (Light)', colors: { bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#64748b', accent: '#2563eb', accent2: '#0ea5e9', border: '#cbd5e1' } },
      { id: 'warm-editorial', label: 'Warm Editorial (Light)', colors: { bg: '#faf6f0', surface: '#fffdf9', text: '#1f1b18', muted: '#6e645b', accent: '#b45309', accent2: '#0f766e', border: '#ddd3c5' } }
    ];

    /* ========================================================================
       16 VECTOR ICON SUBJECTS / TOPICS (0 0 64 64 VIEWBOX)
       Each subject defines { label, topic, primary, secondary, accent } arrays
       of SVG shape tuples: [tag, attrs].
       ======================================================================== */
    const SUBJECTS = {
      camera: {
        label: 'Camera', topic: 'Photography',
        primary: [
          ['path', { d: 'M16 24 L21 17 L43 17 L48 24 L52 24 A4 4 0 0 1 56 28 L56 47 A4 4 0 0 1 52 51 L12 51 A4 4 0 0 1 8 47 L8 28 A4 4 0 0 1 12 24 Z' }]
        ],
        secondary: [
          ['circle', { cx: '32', cy: '36', r: '10' }]
        ],
        accent: [
          ['circle', { cx: '32', cy: '36', r: '4.5' }],
          ['circle', { cx: '47', cy: '29', r: '2.4' }]
        ]
      },
      rocket: {
        label: 'Rocket', topic: 'Space',
        primary: [
          ['path', { d: 'M32 9 C40 16 43 27 42 39 L22 39 C21 27 24 16 32 9 Z' }]
        ],
        secondary: [
          ['path', { d: 'M22 32 L13 41 L21 44 L23 39 Z' }],
          ['path', { d: 'M42 32 L51 41 L43 44 L41 39 Z' }],
          ['circle', { cx: '32', cy: '25', r: '4.8' }]
        ],
        accent: [
          ['path', { d: 'M26 42 L32 55 L38 42 Z' }]
        ]
      },
      leaf: {
        label: 'Leaf', topic: 'Nature',
        primary: [
          ['path', { d: 'M50 14 C30 13 15 24 15 44 C15 47 17 49 20 49 C40 49 51 34 50 14 Z' }]
        ],
        secondary: [
          ['path', { d: 'M14 50 C23 41 34 30 45 19', 'fill-rule': 'nonzero', mode: 'line' }]
        ],
        accent: [
          ['circle', { cx: '38', cy: '25', r: '3' }],
          ['path', { d: 'M26 36 L26 28 M31 31 L39 31', mode: 'line' }]
        ]
      },
      music: {
        label: 'Music', topic: 'Audio',
        primary: [
          ['path', { d: 'M24 44 L24 19 L50 14 L50 39 L44 39 L44 21 L30 24 L30 44 Z' }]
        ],
        secondary: [
          ['ellipse', { cx: '19', cy: '45', rx: '7.5', ry: '5.5' }],
          ['ellipse', { cx: '45', cy: '40', rx: '7.5', ry: '5.5' }]
        ],
        accent: [
          ['path', { d: 'M24 19 L50 14 L50 20 L24 25 Z' }]
        ]
      },
      weather: {
        label: 'Weather', topic: 'Weather',
        primary: [
          ['path', { d: 'M20 47 L46 47 A9 9 0 0 0 47 29.5 A13 13 0 0 0 22 27.5 A10 10 0 0 0 20 47 Z' }]
        ],
        secondary: [
          ['circle', { cx: '21', cy: '22', r: '8.5' }]
        ],
        accent: [
          ['path', { d: 'M21 9 L21 12 M10 13 L12.5 15.5 M8 22 L11 22 M31 12 L29 14', mode: 'line' }],
          ['path', { d: 'M28 50 L25 56 M36 50 L33 56 M44 50 L41 56', mode: 'line' }]
        ]
      },
      shield: {
        label: 'Shield', topic: 'Security',
        primary: [
          ['path', { d: 'M32 9 L51 16 L51 31 C51 43 42 51 32 56 C22 51 13 43 13 31 L13 16 Z' }]
        ],
        secondary: [
          ['path', { d: 'M32 16 L45 21 L45 31 C45 39 39 45 32 49 C25 45 19 39 19 31 L19 21 Z' }]
        ],
        accent: [
          ['path', { d: 'M24 32 L30 38 L41 26', mode: 'line' }]
        ]
      },
      compass: {
        label: 'Compass', topic: 'Travel',
        primary: [
          ['circle', { cx: '32', cy: '32', r: '21' }]
        ],
        secondary: [
          ['circle', { cx: '32', cy: '32', r: '15' }],
          ['path', { d: 'M32 14 L32 17 M32 47 L32 50 M14 32 L17 32 M47 32 L50 32', mode: 'line' }]
        ],
        accent: [
          ['path', { d: 'M40 20 L35 35 L20 44 L29 29 Z' }],
          ['circle', { cx: '32', cy: '32', r: '2.6' }]
        ]
      },
      coffee: {
        label: 'Coffee', topic: 'Food & Drink',
        primary: [
          ['path', { d: 'M14 25 L44 25 L44 41 A10 10 0 0 1 34 51 L24 51 A10 10 0 0 1 14 41 Z' }]
        ],
        secondary: [
          ['path', { d: 'M44 28 L49 28 A6 6 0 0 1 49 40 L44 40 Z' }],
          ['rect', { x: '11', y: '51', width: '36', height: '4', rx: '2' }]
        ],
        accent: [
          ['path', { d: 'M22 19 C20 15 24 14 22 10 M30 19 C28 15 32 14 30 10 M38 19 C36 15 40 14 38 10', mode: 'line' }]
        ]
      },
      heart: {
        label: 'Heart', topic: 'Health',
        primary: [
          ['path', { d: 'M32 52 C14 41 9 31 9 23 C9 15.5 15 11 21.5 11 C26 11 29.8 13.4 32 17.2 C34.2 13.4 38 11 42.5 11 C49 11 55 15.5 55 23 C55 31 50 41 32 52 Z' }]
        ],
        secondary: [
          ['path', { d: 'M16 32 L24 32 L28 24 L33 40 L37 29 L41 32 L48 32', mode: 'line' }]
        ],
        accent: [
          ['circle', { cx: '21', cy: '20', r: '3' }]
        ]
      },
      terminal: {
        label: 'Terminal', topic: 'Developer',
        primary: [
          ['rect', { x: '9', y: '13', width: '46', height: '38', rx: '6' }]
        ],
        secondary: [
          ['path', { d: 'M9 22 L55 22', mode: 'line' }],
          ['circle', { cx: '16', cy: '17.5', r: '1.8' }],
          ['circle', { cx: '22', cy: '17.5', r: '1.8' }]
        ],
        accent: [
          ['path', { d: 'M18 30 L27 36 L18 42 M32 42 L44 42', mode: 'line' }]
        ]
      },
      gamepad: {
        label: 'Gamepad', topic: 'Gaming',
        primary: [
          ['path', { d: 'M18 22 L46 22 C52 22 56 28 56 36 L55 43 C54 47 49 49 46 46 L40 40 L24 40 L18 46 C15 49 10 47 9 43 L8 36 C8 28 12 22 18 22 Z' }]
        ],
        secondary: [
          ['path', { d: 'M20 28 L20 36 M16 32 L24 32', mode: 'line' }]
        ],
        accent: [
          ['circle', { cx: '41', cy: '30', r: '2.6' }],
          ['circle', { cx: '46', cy: '34.5', r: '2.6' }]
        ]
      },
      chat: {
        label: 'Chat', topic: 'Social',
        primary: [
          ['path', { d: 'M13 15 L51 15 A5 5 0 0 1 56 20 L56 40 A5 5 0 0 1 51 45 L28 45 L17 54 L17 45 L13 45 A5 5 0 0 1 8 40 L8 20 A5 5 0 0 1 13 15 Z' }]
        ],
        secondary: [
          ['circle', { cx: '22', cy: '30', r: '3.2' }],
          ['circle', { cx: '32', cy: '30', r: '3.2' }],
          ['circle', { cx: '42', cy: '30', r: '3.2' }]
        ],
        accent: [
          ['path', { d: 'M15 21 L49 21', mode: 'line' }]
        ]
      },
      wallet: {
        label: 'Wallet', topic: 'Finance',
        primary: [
          ['rect', { x: '9', y: '18', width: '46', height: '32', rx: '6' }]
        ],
        secondary: [
          ['path', { d: 'M14 18 L43 11 L47 18 Z' }],
          ['rect', { x: '37', y: '29', width: '19', height: '10', rx: '4' }]
        ],
        accent: [
          ['circle', { cx: '43', cy: '34', r: '2.5' }],
          ['path', { d: 'M15 42 L31 42', mode: 'line' }]
        ]
      },
      atom: {
        label: 'Atom', topic: 'Science',
        primary: [
          ['ellipse', { cx: '32', cy: '32', rx: '22', ry: '9', transform: 'rotate(0 32 32)', mode: 'orbit' }],
          ['ellipse', { cx: '32', cy: '32', rx: '22', ry: '9', transform: 'rotate(60 32 32)', mode: 'orbit' }],
          ['ellipse', { cx: '32', cy: '32', rx: '22', ry: '9', transform: 'rotate(-60 32 32)', mode: 'orbit' }]
        ],
        secondary: [
          ['circle', { cx: '14', cy: '32', r: '2.8' }],
          ['circle', { cx: '43', cy: '15', r: '2.8' }]
        ],
        accent: [
          ['circle', { cx: '32', cy: '32', r: '6' }]
        ]
      },
      home: {
        label: 'Home', topic: 'Smart Home',
        primary: [
          ['path', { d: 'M32 10 L54 29 L48 29 L48 51 L16 51 L16 29 L10 29 Z' }]
        ],
        secondary: [
          ['rect', { x: '26', y: '35', width: '12', height: '16', rx: '2' }]
        ],
        accent: [
          ['circle', { cx: '32', cy: '24', r: '3.6' }]
        ]
      },
      palette: {
        label: 'Palette', topic: 'Creative',
        primary: [
          ['path', { d: 'M32 10 C18 10 9 19 9 32 C9 44 19 54 32 54 C36 54 38 51 38 48 C38 45 36 43 36 40 C36 37 38 35 42 35 L46 35 C52 35 55 31 55 26 C55 17 45 10 32 10 Z' }]
        ],
        secondary: [
          ['circle', { cx: '20', cy: '28', r: '3.5' }],
          ['circle', { cx: '26', cy: '19', r: '3.5' }],
          ['circle', { cx: '37', cy: '19', r: '3.5' }]
        ],
        accent: [
          ['circle', { cx: '45', cy: '25', r: '3.8' }],
          ['circle', { cx: '23', cy: '41', r: '4.2' }]
        ]
      }
    };

    const SUBJECT_KEYS = Object.keys(SUBJECTS);

    /* ========================================================================
       200 ICON DESIGN STYLES ACROSS 20 CATEGORIES (10 STYLES EACH)
       Tuple format:
       [name, look, subject, shape, treatment, strokeWidth, finish, desc, themeOverride?]
       ======================================================================== */
    const CATEGORY_BASE = {
      'Flat & Minimalist': {
        bg: '#f7f7f5', surface: '#ffffff', text: '#111111', muted: '#646460', border: '#d4d4cf',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'Inter', sans-serif", radius: '4px', shadow: 'none'
      },
      'Line, Stroke & Technical': {
        bg: '#0c233a', surface: '#102e4b', text: '#f0f7ff', muted: '#94b8d8', border: '#356087',
        fontHead: "'IBM Plex Mono', monospace", fontBody: "'IBM Plex Sans', sans-serif", radius: '2px', shadow: 'none'
      },
      '3D, Tactile & Material': {
        bg: '#e9ecf2', surface: '#f5f7fb', text: '#1b2230', muted: '#626f86', border: '#c4ccda',
        fontHead: "'Inter', sans-serif", fontBody: "'Inter', sans-serif", radius: '16px', shadow: '0 12px 28px rgba(17,24,39,.12)'
      },
      'Retro, Pixel & Arcade': {
        bg: '#11111d', surface: '#1b1b2e', text: '#f3f1ff', muted: '#9894c2', border: '#464470',
        fontHead: "'VT323', monospace", fontBody: "'IBM Plex Mono', monospace", radius: '0px', shadow: '4px 4px 0 rgba(0,0,0,.45)'
      },
      'Artistic & Handcrafted': {
        bg: '#f6efe4', surface: '#fffbf4', text: '#241d17', muted: '#756657', border: '#d5c7b4',
        fontHead: "'Playfair Display', serif", fontBody: "'EB Garamond', serif", radius: '6px', shadow: '0 4px 12px rgba(40,25,10,.08)'
      },
      'Bold, Pop & Editorial': {
        bg: '#fff8e8', surface: '#ffffff', text: '#0d0d0d', muted: '#57534e', border: '#0d0d0d',
        fontHead: "'Inter', sans-serif", fontBody: "'Space Grotesk', sans-serif", radius: '0px', shadow: '5px 5px 0 #0d0d0d'
      },
      'Futuristic, Sci-Fi & Glow': {
        bg: '#060812', surface: '#0e1324', text: '#ecf4ff', muted: '#8094b8', border: '#26365e',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'JetBrains Mono', monospace", radius: '6px', shadow: '0 0 24px rgba(56,189,248,.16)'
      },
      'Nature, Organic & Craft': {
        bg: '#f1eee6', surface: '#faf8f2', text: '#242921', muted: '#6b7264', border: '#c9c2b2',
        fontHead: "'Libre Baskerville', serif", fontBody: "'Inter', sans-serif", radius: '10px', shadow: '0 4px 14px rgba(36,41,33,.07)'
      },
      'Brand, App & OS Systems': {
        bg: '#0f1218', surface: '#171c25', text: '#f4f7fb', muted: '#8f9bb0', border: '#2d3748',
        fontHead: "'Inter', sans-serif", fontBody: "'Inter', sans-serif", radius: '12px', shadow: '0 10px 24px rgba(0,0,0,.28)'
      },
      'Playful, Kawaii & Experimental': {
        bg: '#fdf4f8', surface: '#ffffff', text: '#261425', muted: '#7d5a79', border: '#e9c8df',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'Inter', sans-serif", radius: '18px', shadow: '0 8px 20px rgba(120,40,90,.1)'
      },
      'Luxury, Foil & Heraldry': {
        bg: '#100d0a', surface: '#1a1510', text: '#f8f0df', muted: '#b8a581', border: '#6e5834',
        fontHead: "'Cormorant Garamond', serif", fontBody: "'EB Garamond', serif", radius: '8px', shadow: '0 10px 26px rgba(0,0,0,.42)'
      },
      'Medical, Science & Telemetry': {
        bg: '#07131d', surface: '#0d2030', text: '#e6f6ff', muted: '#7fb0cc', border: '#1e4e6e',
        fontHead: "'IBM Plex Mono', monospace", fontBody: "'IBM Plex Sans', sans-serif", radius: '4px', shadow: '0 0 20px rgba(34,211,238,.12)'
      },
      'Architecture, Stone & Industrial': {
        bg: '#e5e2dc', surface: '#f0ede7', text: '#1e1f22', muted: '#60636a', border: '#9c9ea4',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'IBM Plex Sans', sans-serif", radius: '2px', shadow: '0 6px 16px rgba(24,25,28,.1)'
      },
      'Print, Postal & Archival': {
        bg: '#f4ecde', surface: '#fcf8ef', text: '#231f1a', muted: '#6f6557', border: '#b8a992',
        fontHead: "'Libre Baskerville', serif", fontBody: "'EB Garamond', serif", radius: '3px', shadow: '0 4px 12px rgba(42,31,16,.08)'
      },
      'Signage, Transit & Wayfinding': {
        bg: '#12161c', surface: '#1b222c', text: '#f4f7fb', muted: '#98a6b8', border: '#3c4859',
        fontHead: "'Inter', sans-serif", fontBody: "'IBM Plex Mono', monospace", radius: '6px', shadow: '0 6px 18px rgba(0,0,0,.28)'
      },
      'Gradient, Aurora & Fluid': {
        bg: '#0b0c18', surface: '#14162a', text: '#f4f6ff', muted: '#9da5d1', border: '#353a66',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'Inter', sans-serif", radius: '16px', shadow: '0 10px 28px rgba(99,102,241,.2)'
      },
      'Gaming, RPG & Tabletop': {
        bg: '#14111b', surface: '#201b2c', text: '#f6effd', muted: '#a396bc', border: '#4e4268',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'IBM Plex Mono', monospace", radius: '6px', shadow: '0 8px 22px rgba(0,0,0,.38)'
      },
      'Cultural, Folk & Heritage': {
        bg: '#f5efe4', surface: '#fffbf4', text: '#241c15', muted: '#756454', border: '#c4ae92',
        fontHead: "'Playfair Display', serif", fontBody: "'EB Garamond', serif", radius: '10px', shadow: '0 5px 14px rgba(36,28,21,.08)'
      },
      'Typography, Swiss & Micro-UI': {
        bg: '#f8f8f6', surface: '#ffffff', text: '#111111', muted: '#63635f', border: '#111111',
        fontHead: "'Space Grotesk', sans-serif", fontBody: "'IBM Plex Mono', monospace", radius: '2px', shadow: 'none'
      },
      'Experimental, Glitch & Optical': {
        bg: '#090910', surface: '#12121f', text: '#f2f3ff', muted: '#9295bd', border: '#3b3d63',
        fontHead: "'Space Mono', monospace", fontBody: "'IBM Plex Mono', monospace", radius: '4px', shadow: '0 0 24px rgba(236,72,153,.14)'
      }
    };

    const RAW_STYLES = {
      'Flat & Minimalist': [
        ['Swiss Grid Flat', 'Grid Flat', 'compass', 'square', 'flat', 2, 'Matte', 'Objective Swiss-style icon locked to a strict 8×8 unit grid with sharp corners, flush geometry, and zero ornament.', { accent: '#e11d48', accent2: '#111111' }],
        ['Pure Monochrome Glyph', 'Mono Glyph', 'camera', 'none', 'mono', 2, 'Ink', 'High-contrast single-color symbol carved for universal legibility from 16px toolbars to large signage.', { accent: '#111111', accent2: '#525252' }],
        ['Bauhaus Primary Cut', 'Bauhaus', 'palette', 'square', 'bauhaus', 2, 'Matte', 'Primary geometric color planes slicing the icon silhouette into bold red, yellow, and blue modernist harmony.', { accent: '#dc2626', accent2: '#eab308', bg: '#f4f1ea', border: '#1c1917' }],
        ['Scandinavian Pastel Flat', 'Soft Pastel', 'coffee', 'rounded', 'flat', 1.8, 'Satin', 'Calm Nordic softness pairing muted dusty hues with spacious inner padding and unhurried curves.', { accent: '#5f8d7f', accent2: '#d99b82', bg: '#f5f2ed', border: '#dad4ca' }],
        ['Duotone Split', 'Duotone', 'music', 'squircle', 'duotone', 2, 'Layered', 'Layered foreground fill paired with a translucent secondary plane to create immediate depth without shadows.', { accent: '#2563eb', accent2: '#60a5fa', bg: '#f0f5ff', border: '#bfd3f7' }],
        ['Negative Space Cutout', 'Cutout', 'shield', 'circle', 'cutout', 2, 'Inverted', 'Figure-ground reversal where the crisp subject is knocked directly out of a solid bold badge silhouette.', { accent: '#0f172a', accent2: '#f8fafc', bg: '#f8fafc', border: '#0f172a' }],
        ['Micro-Line Hairline', 'Hairline', 'leaf', 'rounded', 'outline', 1.1, 'Razor', 'Ultra-fine single-pixel editorial stroke floating on generous whitespace for luxury web and print systems.', { accent: '#1f2937', accent2: '#9ca3af', bg: '#ffffff', border: '#e5e7eb' }],
        ['Geometric Silhouette', 'Silhouette', 'rocket', 'hexagon', 'solid-badge', 2, 'Bold', 'Simplified polygonal outline reduced to iconic basic forms inside a disciplined hexagonal container.', { accent: '#0d9488', accent2: '#115e59', bg: '#f0fdfa', border: '#99f6e4' }],
        ['Paper-Cut Layered Flat', 'Paper-Cut', 'weather', 'rounded', 'papercut', 1.6, 'Layered', 'Stacked flat paper planes separated by razor-thin offset edges suggesting gentle directional daylight.', { accent: '#ea580c', accent2: '#f59e0b', bg: '#fdf6ee', border: '#ead5be' }],
        ['Ultra-Bold Block Glyph', 'Chunky Glyph', 'home', 'square', 'bold-block', 3.5, 'Heavy', 'Heavyweight solid massing engineered for instant glance recognition across signage, favicons, and compact docks.', { accent: '#111827', accent2: '#f97316', bg: '#f9fafb', border: '#111827' }]
      ],
      'Line, Stroke & Technical': [
        ['Precision 2px Outline', '2px Stroke', 'shield', 'rounded', 'outline', 2.2, 'Crisp', 'Uniform optical stroke icon with balanced terminals and clean intersections for UI toolbars and navigation.', { accent: '#38bdf8', accent2: '#7dd3fc', bg: '#0f172a', surface: '#172238', border: '#334155' }],
        ['Blueprint CAD Schematic', 'CAD Grid', 'rocket', 'square', 'blueprint', 1.8, 'Technical', 'Technical drafting white-line overlay on a cyan coordinate grid with crosshair ticks and registration corners.', { accent: '#ffffff', accent2: '#fde047', bg: '#0b3d6b', surface: '#0e497e', border: '#7395b4' }],
        ['Dual-Tone Line & Fill', 'Line + Fill', 'camera', 'squircle', 'duotone-line', 2.1, 'Balanced', 'Crisp outer vector stroke enclosing a soft 28% tinted secondary wash for friendly SaaS product icons.', { accent: '#22d3ee', accent2: '#818cf8', bg: '#101829', surface: '#17233b', border: '#2f456e' }],
        ['Architectural Drafting Pen', 'Drafting', 'home', 'square', 'drafting', 1.6, 'Ruled', 'Fine technical ink linework with subtle extension ticks and crisp mitered corners evocative of Rapidograph plans.', { accent: '#1e293b', accent2: '#0284c7', bg: '#f4f1ea', surface: '#fdfcf8', text: '#1e293b', muted: '#64748b', border: '#94a3b8' }],
        ['Dashed Stitch Wireframe', 'Dashed Wire', 'wallet', 'rounded', 'dashed', 2, 'Stitched', 'Evenly spaced dashed vector strokes communicating placeholders, drafts, modular slots, and sewing patterns.', { accent: '#f59e0b', accent2: '#fcd34d', bg: '#111827', surface: '#1f2937', border: '#4b5563' }],
        ['Broken-Line Offset', 'Broken Line', 'chat', 'squircle', 'broken-offset', 2.2, 'Kinetic', 'Deliberately shifted accent shadow line behind a crisp interrupted outline for editorial SaaS energy.', { accent: '#f472b6', accent2: '#38bdf8', bg: '#131124', surface: '#1d1936', border: '#3e3570' }],
        ['Monoline Rounded Friendly', 'Monoline', 'heart', 'circle', 'outline-round', 2.8, 'Warm', 'Generous rounded linecaps and joins soften every corner into approachable consumer-app iconography.', { accent: '#10b981', accent2: '#34d399', bg: '#0c1d18', surface: '#132b24', border: '#255245' }],
        ['Circuit Board Trace', 'PCB Trace', 'terminal', 'hexagon', 'circuit', 2, 'Solder', 'Geometric PCB pads and trace endpoints integrated around the central symbol on a dark solder-mask tile.', { accent: '#4ade80', accent2: '#facc15', bg: '#061a12', surface: '#0b291d', border: '#1f5e43' }],
        ['Isometric Technical Wire', 'Iso Wire', 'atom', 'diamond', 'iso-wire', 1.7, 'Vector', 'Angled axonometric wireframe framing with subtle construction axes suggesting precision 3D engineering.', { accent: '#60a5fa', accent2: '#c084fc', bg: '#0b1020', surface: '#141c36', border: '#2e3e70' }],
        ['Engraved Crosshatch', 'Crosshatch', 'compass', 'badge', 'crosshatch', 1.8, 'Etched', 'Diagonal burin hatching texture layered inside a double-ruled frame echoing vintage scientific plates.', { accent: '#1f1b16', accent2: '#8b5e34', bg: '#f2ece1', surface: '#faf6ee', text: '#1f1b16', muted: '#6b6052', border: '#a89a84' }]
      ],
      '3D, Tactile & Material': [
        ['Soft Claymorphism 3D', 'Clay 3D', 'gamepad', 'squircle', 'clay', 2.4, 'Soft Puff', 'Pillow-soft matte 3D form with warm overhead highlight and diffused tinted underside drop shadow.', { accent: '#ff6b6b', accent2: '#ffd166', bg: '#f4eef7', border: '#dfd3e6' }],
        ['Glossy Skeuomorphic Aqua', 'Aqua Gloss', 'weather', 'squircle', 'aqua', 2, 'Mirror', 'Classic gel-cap specular reflection arc spanning the upper dome with saturated jewel depth below.', { accent: '#0ea5e9', accent2: '#7dd3fc', bg: '#e3eff9', border: '#9dc4e6' }],
        ['Frosted Glassmorphism', 'Glass', 'music', 'squircle', 'glass', 1.8, 'Frosted', 'Translucent frosted tile with bright top-left specular rim, diagonal sheen, and layered background glow.', { accent: '#a78bfa', accent2: '#38bdf8', bg: '#0f172a', surface: '#1c2642', text: '#f8fafc', muted: '#a5b4cf', border: '#475569' }],
        ['Extruded Neumorphism', 'Soft UI', 'heart', 'rounded', 'neumorphic', 2, 'Embossed', 'Single-tone soft surface sculpted purely by opposing bright highlight and muted shadow bevels.', { accent: '#6366f1', accent2: '#818cf8', bg: '#e2e6ee', surface: '#e6eaf2', text: '#2c3547', muted: '#68748a', border: '#cdd4e2' }],
        ['Brushed Aluminum Metallic', 'Metal', 'camera', 'rounded', 'metallic', 1.9, 'Brushed', 'Multi-stop satin metal gradient with crisp hairline machining streaks and chamfered dark-chrome rim.', { accent: '#64748b', accent2: '#e2e8f0', bg: '#d8dde5', surface: '#eef1f5', border: '#94a3b8' }],
        ['Anodized Matte Hardware', 'Anodized', 'terminal', 'squircle', 'anodized', 2, 'Bead-Blast', 'Precision bead-blasted chassis finish with subtle inner bezel and crisp laser-etched contrast markings.', { accent: '#f97316', accent2: '#cbd5e1', bg: '#1b1d21', surface: '#262930', text: '#f4f5f7', muted: '#98a0ad', border: '#434854' }],
        ['Translucent Acrylic Block', 'Acrylic', 'palette', 'rounded', 'acrylic', 2, 'Refractive', 'Thick clear resin block trapping floating color layers with bright refracted edge highlights.', { accent: '#ec4899', accent2: '#06b6d4', bg: '#eef2f6', surface: '#ffffff', border: '#c7d2df' }],
        ['Ceramic Glaze Porcelain', 'Porcelain', 'coffee', 'circle', 'ceramic', 2, 'Glazed', 'Smooth kiln-fired sheen with soft spherical curvature and subtle pool-shadow warmth along the rim.', { accent: '#1d4ed8', accent2: '#93c5fd', bg: '#f6f3ee', surface: '#fdfbf8', border: '#d8d0c4' }],
        ['Isometric Voxel Block', 'Voxel 3D', 'home', 'square', 'voxel', 1.8, 'Blocky', 'Stepped three-plane lighting simulating crisp cubic voxel shading with top, left, and right faces.', { accent: '#22c55e', accent2: '#facc15', bg: '#131722', surface: '#1e2436', text: '#f4f7ff', muted: '#8d99b8', border: '#384463' }],
        ['Folded Origami Facet', 'Origami', 'rocket', 'diamond', 'origami', 1.6, 'Faceted', 'Creased geometric diagonal split casting alternating sunlit and shaded planes across the icon face.', { accent: '#ef4444', accent2: '#fb923c', bg: '#f7f3ed', surface: '#ffffff', border: '#d6ccc0' }]
      ],
      'Retro, Pixel & Arcade': [
        ['8-Bit NES Pixel Sprite', '8-Bit Pixel', 'gamepad', 'square', 'pixel', 2, 'Crisp', 'Hard-edged stepped pixel grid rendering with quantized sprite contrast and zero anti-aliasing blur.', { accent: '#ef4444', accent2: '#facc15', bg: '#0c0c14', surface: '#171728', border: '#5c5c8a' }],
        ['16-Bit SNES Shaded Pixel', '16-Bit', 'rocket', 'rounded', 'pixel-shaded', 2, 'Dithered', 'Rich arcade pixel tile combining stepped highlights, deeper shadow ramp, and classic bevel border.', { accent: '#38bdf8', accent2: '#f472b6', bg: '#121024', surface: '#1f1b3d', border: '#5b52a3' }],
        ['Classic Mac 1-Bit Bitmap', '1-Bit Mac', 'chat', 'square', 'mac1bit', 2.4, 'Monochrome', 'Strict black-and-white 1-bit pixel framing with crisp checkerboard dither reminiscent of System 7.', { accent: '#000000', accent2: '#555555', bg: '#e5e5e5', surface: '#ffffff', text: '#000000', muted: '#444444', border: '#000000' }],
        ['Windows 95 Beveled Icon', 'Win95 Bevel', 'wallet', 'bevel', 'win95', 2, '3D Bevel', 'Authentic 2px raised grey chisel border pairing bright top-left light edges with dark shadow walls.', { accent: '#000080', accent2: '#008080', bg: '#c0c0c0', surface: '#dfdfdf', text: '#000000', muted: '#4a4a4a', border: '#808080' }],
        ['Game Boy DMG 4-Shade', 'DMG 4-Shade', 'heart', 'square', 'gameboy', 2.2, 'Olive LCD', 'Iconic four-value olive-green dot matrix palette inside a crisp recessed handheld screen frame.', { accent: '#0f380f', accent2: '#306230', bg: '#9bbc0f', surface: '#8bac0f', text: '#0f380f', muted: '#306230', border: '#0f380f' }],
        ['CRT Phosphor Terminal', 'CRT Glow', 'terminal', 'rounded', 'crt', 2, 'Scanline', 'Glowing green phosphor vector trace layered behind crisp horizontal CRT scanlines and vignette edge.', { accent: '#4ade80', accent2: '#bbf7d0', bg: '#030d06', surface: '#071a0c', text: '#86efac', muted: '#3d8f57', border: '#1c5e32' }],
        ['Synthwave Neon Grid', 'Synthwave', 'music', 'square', 'synthwave', 2, 'Outrun', 'Hot magenta and electric cyan chrome contours floating over a receding retro horizon perspective grid.', { accent: '#ff2a85', accent2: '#00f0ff', bg: '#140529', surface: '#220940', text: '#ffe6f3', muted: '#b584d6', border: '#ff2a85' }],
        ['Vaporwave Chrome Sunset', 'Vaporwave', 'camera', 'circle', 'vaporwave', 2, 'Horizon', 'Horizontal striped sunset gradient cutting through pastel pink-to-teal metallic chrome reflections.', { accent: '#ff71ce', accent2: '#01cdfe', bg: '#1b1033', surface: '#28194a', text: '#fffb96', muted: '#b967ff', border: '#05ffa1' }],
        ['1980s Memphis Squiggle', 'Memphis', 'palette', 'rounded', 'memphis', 2.4, 'Confetti', 'Playful clashing shapes, bold offset shadows, and geometric confetti ticks celebrating 1980s irreverence.', { accent: '#ff4d6d', accent2: '#00bbf9', bg: '#fff4a3', surface: '#ffffff', text: '#111111', muted: '#595035', border: '#111111' }],
        ['Mid-Century Atomic Badge', 'Atomic 50s', 'atom', 'badge', 'atomic', 2.2, 'Enamel', 'Space-age boomerang optimism framing clean atomic silhouettes inside a crisp mid-century badge.', { accent: '#f97316', accent2: '#0d9488', bg: '#f4ece1', surface: '#fffdf7', text: '#1f2933', muted: '#6b655c', border: '#1f2933' }]
      ],
      'Artistic & Handcrafted': [
        ['Risograph Halftone Print', 'Risograph', 'leaf', 'rounded', 'halftone', 2, 'Soy Ink', 'Misregistered fluorescent soy-ink overprint layered with crisp rhythmic dot-screen halftone texture.', { accent: '#ff4874', accent2: '#0078bf', bg: '#f7f1e3', border: '#2e2a25' }],
        ['Woodblock Linocut Stamp', 'Linocut', 'home', 'square', 'woodcut', 2.4, 'Carved', 'Bold hand-carved relief lines and diagonal gouge hatching pressed in dense ink on warm cotton paper.', { accent: '#1f1a17', accent2: '#b45309', bg: '#f2e8d5', border: '#1f1a17' }],
        ['Watercolor Wash Ink', 'Watercolor', 'weather', 'circle', 'watercolor', 1.8, 'Wash', 'Soft bleeding radial pigment washes pooled behind a delicate organic ink contour.', { accent: '#2563eb', accent2: '#14b8a6', bg: '#faf6ef', border: '#cbbca6' }],
        ['Chalkboard Hand-Drawn', 'Chalk', 'coffee', 'rounded', 'chalk', 2.2, 'Dusty', 'Matte slate surface carrying soft grainy chalk outlines and dashed sketch shading strokes.', { accent: '#f8fafc', accent2: '#fde047', bg: '#1e2824', surface: '#26332e', text: '#f4f6f4', muted: '#9fb0a7', border: '#5c7065' }],
        ['Gouache Painterly Dab', 'Gouache', 'palette', 'squircle', 'gouache', 2.2, 'Opaque', 'Rich opaque matte pigment pools layered with rounded brushwork edges and warm under-color contrast.', { accent: '#d97706', accent2: '#0284c7', bg: '#f5ede0', border: '#c4b199' }],
        ['Stained Glass Mosaic', 'Stained Glass', 'heart', 'hexagon', 'stained', 2.8, 'Leaded', 'Jewel-toned translucent panes compartmentalized inside bold dark lead came outlines.', { accent: '#dc2626', accent2: '#eab308', bg: '#18141c', surface: '#231d29', text: '#faf5f0', muted: '#b8a9c4', border: '#0a080c' }],
        ['Japanese Sumi-e Brush', 'Sumi-e', 'leaf', 'circle', 'sumie', 2.6, 'Ink Wash', 'Expressive sweeping ink mass balanced by tranquil rice-paper whitespace and a vermilion seal accent.', { accent: '#1c1917', accent2: '#dc2626', bg: '#f4efe6', border: '#b8ad9c' }],
        ['Art Deco Gold Filigree', 'Art Deco', 'compass', 'diamond', 'artdeco', 1.8, 'Gilded', 'Geometric sunburst symmetry and twin hairline metallic gold borders rooted in 1920s luxury posters.', { accent: '#d4af37', accent2: '#f5e1a4', bg: '#111111', surface: '#1a1814', text: '#f7efd7', muted: '#b3a172', border: '#d4af37' }],
        ['Art Nouveau Botanical Curve', 'Nouveau', 'music', 'badge', 'nouveau', 1.9, 'Organic', 'Whiplash curved double borders embracing muted sage and amber ornamental balance.', { accent: '#4d7c0f', accent2: '#ca8a04', bg: '#f3f0e4', border: '#7c765a' }],
        ['Collage Torn Paper', 'Collage', 'camera', 'sticker', 'collage', 2.2, 'Cut-Paste', 'Off-angle layered paper backing strips behind a stark cut-out symbol with tactile tape energy.', { accent: '#0f766e', accent2: '#e11d48', bg: '#f4ece2', border: '#292524' }]
      ],
      'Bold, Pop & Editorial': [
        ['Neo-Brutalist Thick Offset', 'Neo-Brutal', 'terminal', 'square', 'neobrutal', 3, 'Hard Ink', 'Unapologetic heavy black outlines paired with razor-sharp offset shadows and electric flat color.', { accent: '#facc15', accent2: '#ff4d6d', bg: '#fff8e1', border: '#000000' }],
        ['Pop Art Ben-Day Dots', 'Pop Art', 'chat', 'rounded', 'halftone', 3, 'Comic Dot', 'High-chroma comic cyan and magenta dot fields locked inside crisp heavy inked keylines.', { accent: '#ec4899', accent2: '#06b6d4', bg: '#fef08a', border: '#000000' }],
        ['Comic Book Halftone Ink', 'Comic Ink', 'rocket', 'sticker', 'comic', 3, 'Action', 'Dramatic ink-black drop shadow, starburst dot texture, and bold energetic primary highlights.', { accent: '#ef4444', accent2: '#3b82f6', bg: '#fffbeb', border: '#111111' }],
        ['Sticker Die-Cut Border', 'Die-Cut', 'gamepad', 'sticker', 'sticker', 2.4, 'Vinyl', 'Chunky glossy white vinyl contour hugging the badge edge over a subtle peeled lift shadow.', { accent: '#7c3aed', accent2: '#f43f5e', bg: '#e9eef5', border: '#ffffff' }],
        ['Graffiti Stencil Spray', 'Stencil', 'shield', 'square', 'stencil', 2.8, 'Matte Spray', 'High-contrast cut stencil bridges paired with crisp urban overspray edge texture.', { accent: '#f97316', accent2: '#facc15', bg: '#1c1c1c', surface: '#282828', text: '#fafafa', muted: '#a1a1aa', border: '#f97316' }],
        ['Swiss Poster Duotone', 'Poster Cut', 'compass', 'square', 'bauhaus', 2.6, 'Flat Ink', 'Monumental typographic poster contrast pairing stark crimson ink against crisp alabaster paper.', { accent: '#dc2626', accent2: '#0f172a', bg: '#ffffff', border: '#0f172a' }],
        ['Punk Zine Xerox Grain', 'Xerox Zine', 'music', 'square', 'xerox', 2.8, 'Photocopy', 'Gritty high-contrast photocopy speckle and aggressive tilted framing straight from a DIY flyer.', { accent: '#000000', accent2: '#e11d48', bg: '#f4f4f0', border: '#000000' }],
        ['Bauhaus Diagonal Stamp', 'Diagonal', 'wallet', 'diamond', 'origami', 2.6, 'Stamped', 'Bold 45-degree color partition bisecting the geometric emblem with uncompromising modernist rigor.', { accent: '#2563eb', accent2: '#f59e0b', bg: '#fafaf9', border: '#111111' }],
        ['Editorial Magazine Emblem', 'Editorial', 'coffee', 'circle', 'double-ring', 1.8, 'Masthead', 'Refined serif-adjacent concentric ring emblem balanced for print magazines and cultural journals.', { accent: '#9f1239', accent2: '#1c1917', bg: '#fcfaf5', border: '#1c1917' }],
        ['Brutalist Raw Terminal', 'Raw Web', 'atom', 'square', 'neobrutal', 2.8, 'Exposed', 'Default-grid raw borders, stark monospace contrast, and unsmoothed geometry celebrating web honesty.', { accent: '#22c55e', accent2: '#ffffff', bg: '#050505', surface: '#111111', text: '#ffffff', muted: '#a3a3a3', border: '#ffffff' }]
      ],
      'Futuristic, Sci-Fi & Glow': [
        ['Cyberpunk Neon Sign', 'Neon Tube', 'gamepad', 'rounded', 'neon', 2.2, 'Luminous', 'Electrified magenta-and-cyan glowing vector tubes emitting radiant multi-pass bloom against obsidian.', { accent: '#ff2a85', accent2: '#00f5ff', border: '#ff2a85' }],
        ['Holographic Iridescent Foil', 'Holo Foil', 'palette', 'squircle', 'holo', 1.9, 'Prismatic', 'Shifting rainbow prism gradient sweeping diagonally across a crisp dark metallic bevel frame.', { accent: '#38bdf8', accent2: '#f472b6', border: '#a78bfa' }],
        ['Bioluminescent Deep Glow', 'Biolum', 'leaf', 'circle', 'neon', 2, 'Abyssal', 'Deep ocean teal core radiating soft biological luminance across a serene abyssal midnight disc.', { accent: '#2dd4bf', accent2: '#38bdf8', bg: '#021318', surface: '#062029', border: '#0f4c5c' }],
        ['Wireframe Laser Grid', 'Laser Grid', 'rocket', 'hexagon', 'blueprint', 1.7, 'Vector Grid', 'Precision glowing laser-etched coordinate lattice framing hollow futuristic CAD geometry.', { accent: '#38bdf8', accent2: '#c084fc', bg: '#050914', surface: '#0b1224', border: '#1d4ed8' }],
        ['HUD Tactical Reticle', 'HUD Target', 'compass', 'square', 'hud', 1.9, 'Telemetry', 'Bracketed targeting corners, micro degree ticks, and crisp high-contrast amber-cyan readout accents.', { accent: '#22d3ee', accent2: '#f59e0b', bg: '#07111a', surface: '#0d1c29', border: '#155e75' }],
        ['Liquid Mercury Chrome', 'Chrome', 'heart', 'circle', 'metallic', 2, 'Liquid', 'High-contrast sky-to-horizon specular reflection band simulating molten mirror-polished chrome.', { accent: '#94a3b8', accent2: '#e2e8f0', bg: '#0b0f18', surface: '#161e2e', border: '#64748b' }],
        ['Quantum Plasma Orb', 'Plasma', 'atom', 'circle', 'plasma', 2, 'Radiant', 'Concentric high-energy radial core pulsing from incandescent white center to violet field perimeter.', { accent: '#a855f7', accent2: '#22d3ee', bg: '#090314', surface: '#15082e', border: '#6d28d9' }],
        ['Dark Glass Prism', 'Dark Prism', 'shield', 'squircle', 'glass', 1.8, 'Refractive', 'Smoked obsidian frosted glass panel pierced by crisp diagonal specular refraction streaks.', { accent: '#818cf8', accent2: '#f472b6', bg: '#090b12', surface: '#121726', border: '#334155' }],
        ['Matrix Digital Rain', 'Code Rain', 'terminal', 'square', 'crt', 1.9, 'Phosphor', 'Monospace emerald vector glow backed by dense horizontal scanlines and subtle terminal phosphor falloff.', { accent: '#22c55e', accent2: '#86efac', bg: '#020a04', surface: '#051408', border: '#15803d' }],
        ['Orbital Telemetry Badge', 'Orbital', 'weather', 'badge', 'hud', 1.8, 'Flight', 'Mission-patch style telemetry frame with crisp cardinal ticks and luminous instrument cyan.', { accent: '#60a5fa', accent2: '#fde047', bg: '#060c1a', surface: '#0e1830', border: '#3b82f6' }]
      ],
      'Nature, Organic & Craft': [
        ['Botanical Field Guide', 'Field Plate', 'leaf', 'badge', 'double-ring', 1.8, 'Archival', 'Fine archival sage linework seated inside a ruled herbarium plate ready for natural history atlases.', { accent: '#2f5d42', accent2: '#8c6d46', bg: '#f4f0e4', border: '#8c836f' }],
        ['Terracotta Earth Stamp', 'Terracotta', 'home', 'circle', 'solid-badge', 2, 'Kiln Matte', 'Sun-baked clay warmth pressed into an unglazed earthenware disc with soft cream knockout geometry.', { accent: '#c25e3e', accent2: '#f5e6d3', bg: '#f5ebe0', border: '#b07b62' }],
        ['Woven Textile Patch', 'Patch', 'compass', 'rounded', 'stitched', 2.2, 'Fabric', 'Tactile stitched border thread wrapping warm heritage fabric tones like a trail merit badge.', { accent: '#2b5944', accent2: '#d97706', bg: '#ede6d6', border: '#5c5346' }],
        ['Pressed Wax Seal', 'Wax Seal', 'shield', 'circle', 'wax', 2, 'Embossed', 'Deep crimson scalloped rim with concentric embossed relief ring echoing archival correspondence seals.', { accent: '#8f1d2c', accent2: '#d4af37', bg: '#f3ece0', border: '#6e1622' }],
        ['Carved Cedar Woodgrain', 'Woodgrain', 'coffee', 'rounded', 'woodcut', 2.1, 'Timber', 'Warm horizontal timber striations layered behind dark pyrography-inspired emblem strokes.', { accent: '#5c3a21', accent2: '#b07d4f', bg: '#efe4d4', border: '#8a6240' }],
        ['Recycled Kraft Paper', 'Kraft', 'wallet', 'square', 'collage', 2.1, 'Fibrous', 'Earthy unbleached cardboard tones stamped with crisp charcoal soy ink and utility honesty.', { accent: '#2c241b', accent2: '#9a3412', bg: '#dfd0b8', surface: '#e9dcc7', border: '#8c765a' }],
        ['Sea Glass Frosted Pebble', 'Sea Glass', 'weather', 'squircle', 'glass', 1.8, 'Tumbled', 'Soft ocean-tumbled translucent aqua frosted finish with calm coastal light diffusion.', { accent: '#0d9488', accent2: '#67e8f9', bg: '#e6f2f1', surface: '#f2f9f8', border: '#8cc4be' }],
        ['Japanese Wabi-Sabi Ink', 'Wabi-Sabi', 'heart', 'circle', 'sumie', 2.1, 'Asymmetric', 'Quiet imperfection celebrating muted stone washes, breathable margin, and gentle hand-drawn restraint.', { accent: '#3d3a33', accent2: '#7a8466', bg: '#efece4', border: '#a8a296' }],
        ['Mineral Geode Facet', 'Geode', 'atom', 'hexagon', 'origami', 2, 'Crystal', 'Sharp crystalline facet bands mirroring sliced amethyst and quartz planes inside a hexagonal bezel.', { accent: '#7c3aed', accent2: '#06b6d4', bg: '#f2eef8', border: '#6d28d9' }],
        ['Topographic Contour Map', 'Topo Map', 'rocket', 'rounded', 'topo', 1.7, 'Elevation', 'Fine concentric elevation contour lines coursing underneath a high-contrast trail waypoint emblem.', { accent: '#15803d', accent2: '#b45309', bg: '#eef2ea', border: '#6b7a63' }]
      ],
      'Brand, App & OS Systems': [
        ['iOS Squircle Gloss', 'iOS App', 'camera', 'squircle', 'aqua', 2, 'App Icon', 'Super-elliptical app tile with saturated gradient core, subtle inner top light, and crisp glass highlight.', { accent: '#007aff', accent2: '#5ac8fa', bg: '#0c1017', border: '#2c3545' }],
        ['macOS Big Sur Depth', 'macOS 3D', 'terminal', 'squircle', 'clay', 2, 'Elevated', 'Layered realistic desktop icon resting on a crisp squircle stage with grounded ambient drop shadow.', { accent: '#3b82f6', accent2: '#60a5fa', bg: '#111622', border: '#334155' }],
        ['Material You Tonal Pill', 'Material 3', 'chat', 'rounded', 'duotone', 2.2, 'Tonal', 'Expressive dynamic-color tonal container pairing soft pastel surface wash with crisp high-contrast glyph.', { accent: '#7c3aed', accent2: '#c4b5fd', bg: '#161224', border: '#4c3a7a' }],
        ['Fluent Design Acrylic', 'Fluent OS', 'wallet', 'rounded', 'glass', 1.8, 'Acrylic', 'Cool translucent acrylic sheet with fine luminous edge border and balanced depth layering.', { accent: '#0ea5e9', accent2: '#a855f7', bg: '#0e141f', border: '#3b4a66' }],
        ['Monochrome System Tray', 'Sys Tray', 'weather', 'none', 'mono', 2, '16px Sharp', 'Optical menu-bar icon stripped of containers and color to sit quietly alongside OS status indicators.', { accent: '#f5f5f5', accent2: '#a3a3a3', bg: '#0f1218', border: '#374151' }],
        ['Adaptive Android Dynamic', 'Adaptive', 'music', 'circle', 'duotone-line', 2.2, 'Themed', 'Circular masked system glyph balancing foreground stroke and tonal background for launcher theming.', { accent: '#34d399', accent2: '#10b981', bg: '#0b1915', border: '#225949' }],
        ['WatchOS Circular Complication', 'WatchOS', 'heart', 'circle', 'hud', 2, 'Dial', 'Compact circular gauge bezel with calibrated outer ticks engineered for glanceable wrist readouts.', { accent: '#fb7185', accent2: '#fde047', bg: '#08090c', border: '#334155' }],
        ['VisionOS Spatial Glass', 'Spatial', 'compass', 'circle', 'glass', 1.9, 'Volumetric', 'Circular floating glass lens with bright specular crown and serene volumetric depth contrast.', { accent: '#e2e8f0', accent2: '#38bdf8', bg: '#111622', border: '#64748b' }],
        ['Enterprise SaaS Gradient', 'SaaS Grad', 'shield', 'squircle', 'holo', 2, 'Polished', 'Trustworthy blue-to-indigo linear gradient tile carrying crisp white vector symmetry for B2B products.', { accent: '#2563eb', accent2: '#7c3aed', bg: '#0c1220', border: '#3b82f6' }],
        ['Developer CLI Monochrome', 'CLI Mono', 'terminal', 'square', 'outline', 2, 'Console', 'Strict crisp-edged vector framing aligned for developer docs, README badges, and package registries.', { accent: '#f8fafc', accent2: '#64748b', bg: '#09090b', border: '#3f3f46' }]
      ],
      'Playful, Kawaii & Experimental': [
        ['Kawaii Pastel Mascot', 'Kawaii', 'coffee', 'squircle', 'kawaii', 2.4, 'Cute Gloss', 'Candy-soft rounded proportions punctuated by twin sparkle highlights and warm blush accent dots.', { accent: '#ff7eb6', accent2: '#7bdff2', bg: '#fff5fa', border: '#f4bdd8' }],
        ['Inflatable Balloon Gloss', 'Balloon', 'heart', 'circle', 'aqua', 2.2, 'Puffy', 'Hyper-rounded inflated volume glowing with oversized curved specular reflections and buoyant color.', { accent: '#ff4d6d', accent2: '#ff99ac', bg: '#fff0f3', border: '#ffb3c1' }],
        ['Candy Enamel Pin', 'Enamel Pin', 'rocket', 'sticker', 'enamel', 2.6, 'Cloisonné', 'Glossy hard-enamel color pools bordered by raised polished metallic edge wire like collectible pins.', { accent: '#f59e0b', accent2: '#ec4899', bg: '#fdf6ee', border: '#d97706' }],
        ['Rubber Hose Cartoon', '1930s Ink', 'gamepad', 'circle', 'comic', 3, 'Ink Bounce', 'Plump vintage animation contours, high-contrast pie-cut cheer, and bold ink drop shadows.', { accent: '#111111', accent2: '#ef4444', bg: '#fff9e6', border: '#111111' }],
        ['Kinetic Motion Trail', 'Motion Trail', 'music', 'rounded', 'broken-offset', 2.2, 'Echo', 'Staggered translucent echo outlines trailing diagonally behind the crisp primary silhouette.', { accent: '#8b5cf6', accent2: '#06b6d4', bg: '#f5f2ff', border: '#c4b5fd' }],
        ['Optical Illusion Op-Art', 'Op-Art', 'atom', 'square', 'opart', 2.1, 'Kinetic', 'Rhythmic alternating black-and-white concentric geometry activating subtle optical depth vibration.', { accent: '#000000', accent2: '#737373', bg: '#f5f5f5', border: '#000000' }],
        ['Glitch Chromatic Split', 'RGB Glitch', 'terminal', 'square', 'glitch', 2.2, 'Chromatic', 'Offset cyan and magenta ghost channels slicing horizontally across the primary vector icon.', { accent: '#ff2a6d', accent2: '#05d9e8', bg: '#0c0a14', surface: '#171226', text: '#ffffff', muted: '#a79ac2', border: '#05d9e8' }],
        ['Isometric Candy Toy', 'Candy Toy', 'home', 'squircle', 'clay', 2.3, 'Vinyl Toy', 'Saturated rounded vinyl-toy proportions bathed in cheerful sunlit highlights and soft bouncy depth.', { accent: '#00bbf9', accent2: '#fee440', bg: '#f0f9ff', border: '#bae6fd' }],
        ['Patchwork Embroidered Crest', 'Embroidery', 'palette', 'badge', 'stitched', 2.2, 'Thread', 'Woven crest frame bordered by crisp contrasting running stitches evoking varsity and maker patches.', { accent: '#dc2626', accent2: '#facc15', bg: '#faf4eb', border: '#1e3a8a' }],
        ['Bauhaus Kinetic Spinner', 'Spinner', 'compass', 'circle', 'bauhaus', 2.2, 'Geometric', 'Dynamic rotating radial arc divisions echoing kinetic modernist exhibition posters.', { accent: '#2563eb', accent2: '#f43f5e', bg: '#fdfbf7', border: '#111111' }]
      ],
      'Luxury, Foil & Heraldry': [
        ['Gold Foil Hot-Stamp', 'Gold Foil', 'shield', 'arch', 'embossed-foil', 1.8, 'Hot-Stamp', 'Burnished gold foil stamped onto deep espresso board with twin hairline heraldic borders.', { accent: '#d4af37', accent2: '#f5e1a4', bg: '#120e0a', border: '#a68128' }],
        ['Sovereign Mint Coin', 'Mint Coin', 'compass', 'circle', 'engraved-coin', 2, 'Milled', 'Struck bullion medallion edged with a milled rim and concentric engraved relief rings.', { accent: '#d97706', accent2: '#fde68a', bg: '#1a140c', border: '#b45309' }],
        ['Velvet Monogram Crest', 'Monogram', 'home', 'badge', 'embossed-foil', 1.9, 'Velvet', 'Plush burgundy heraldic shield accented by fine champagne foil linework and calm symmetry.', { accent: '#e7c98f', accent2: '#881337', bg: '#1f0b12', border: '#a47e3c' }],
        ['Champagne Satin Brass', 'Satin Brass', 'camera', 'squircle', 'brass', 1.8, 'Brushed', 'Warm satin-brushed brass gradient framed by patinated bronze keylines for boutique hardware.', { accent: '#b45309', accent2: '#fef3c7', bg: '#17120c', border: '#78350f' }],
        ['Obsidian Platinum Etch', 'Platinum', 'atom', 'octagon', 'embossed-foil', 1.6, 'Etched', 'Smoked obsidian octagon etched with crisp cool platinum geometry for haute horology.', { accent: '#cbd5e1', accent2: '#f8fafc', bg: '#090a0d', border: '#64748b' }],
        ['Royal Signet Intaglio', 'Signet', 'heart', 'circle', 'wax', 2.2, 'Pressed', 'Deep imperial sapphire signet impression carrying a luminous crest rim and recessed center.', { accent: '#1e3a8a', accent2: '#fbbf24', bg: '#0d1326', border: '#d97706' }],
        ['Guilloche Watch Dial', 'Guilloche', 'weather', 'circle', 'engraved-coin', 1.5, 'Engine-Turned', 'Fine concentric dial rings and precision milled edge inspired by Swiss dress chronographs.', { accent: '#94a3b8', accent2: '#e2e8f0', bg: '#11151d', border: '#64748b' }],
        ['Emerald Cloisonne Jewel', 'Cloisonne', 'leaf', 'diamond', 'enamel', 2.4, 'Jewel', 'Deep emerald enamel pool bound in glistening gold wire evoking heirloom jewelry craft.', { accent: '#059669', accent2: '#fbbf24', bg: '#061a14', border: '#d97706' }],
        ['Ivory Letterpress Deboss', 'Deboss', 'coffee', 'arch', 'letterpress', 1.8, 'Blind Press', 'Heavy cotton ivory card bearing a quiet recessed deboss and subtle shadow catch-light.', { accent: '#5c4b3b', accent2: '#a89279', bg: '#f3ede2', surface: '#faf6ee', text: '#261f18', muted: '#7a6c5d', border: '#c7b8a3' }],
        ['Baroque Gilded Cartouche', 'Gilded', 'palette', 'badge', 'brass', 2, 'Ornamental', 'Warm museum-grade bronze plate echoing gilded picture frames and historic cartouches.', { accent: '#78350f', accent2: '#fde68a', bg: '#18100a', border: '#d97706' }]
      ],
      'Medical, Science & Telemetry': [
        ['Clinical X-Ray Radiograph', 'X-Ray', 'heart', 'rounded', 'xray', 2, 'Radiograph', 'Translucent cyan radiographic silhouette emerging from a diagnostic slate-navy film sheet.', { accent: '#38bdf8', accent2: '#bae6fd', bg: '#05101c', border: '#0ea5e9' }],
        ['Thermal Infrared Camera', 'Thermal', 'weather', 'squircle', 'thermal', 2, 'Infrared', 'False-color infrared spectrum mapping cool violet edges into incandescent white-hot cores.', { accent: '#facc15', accent2: '#ef4444', bg: '#140c24', border: '#9333ea' }],
        ['Marine Sonar Radar', 'Sonar', 'compass', 'circle', 'radar', 1.9, 'Sweep', 'Circular navigation screen combining concentric distance rings, crosshairs, and glowing sweep.', { accent: '#22c55e', accent2: '#86efac', bg: '#03140b', border: '#15803d' }],
        ['Oscilloscope Phosphor Trace', 'Oscilloscope', 'music', 'square', 'radar', 1.8, 'Waveform', 'Amber-gold laboratory CRT bezel measuring crisp harmonic vectors on calibrated reticles.', { accent: '#f59e0b', accent2: '#fde047', bg: '#140e04', border: '#b45309' }],
        ['Molecular Lab Cleanroom', 'Cleanroom', 'atom', 'hexagon', 'xray', 1.7, 'Sterile', 'Cool clinical glass-blue wireframe calibrated for biotech interfaces and assay dashboards.', { accent: '#06b6d4', accent2: '#a5f3fc', bg: '#061820', border: '#0891b2' }],
        ['Biohazard Safety Placard', 'Safety', 'shield', 'octagon', 'neobrutal', 2.6, 'Placard', 'High-visibility laboratory yellow and black warning framing engineered for instant triage.', { accent: '#facc15', accent2: '#ef4444', bg: '#141414', text: '#0a0a0a', border: '#000000' }],
        ['MRI Cross-Section Slice', 'MRI Slice', 'camera', 'circle', 'xray', 1.6, 'Tomography', 'Diagnostic monochrome-cyan cross-section slice balancing high-contrast bone and soft edges.', { accent: '#67e8f9', accent2: '#818cf8', bg: '#040c16', border: '#334155' }],
        ['Telemetry ECG Waveform', 'ECG Trace', 'rocket', 'pill', 'led-matrix', 2, 'Monitor', 'Bedside telemetry pill readout displaying luminous pulse-aligned icons on a dark dot grid.', { accent: '#34d399', accent2: '#22d3ee', bg: '#04120e', border: '#10b981' }],
        ['Seismograph Needle Ink', 'Seismograph', 'chat', 'square', 'drafting', 1.6, 'Chart Paper', 'Archival graph-paper strip inked with fine scientific pen linework and calibration ticks.', { accent: '#1f2937', accent2: '#dc2626', bg: '#f5f1e8', surface: '#fffdf8', text: '#1f2937', muted: '#6b7280', border: '#9ca3af' }],
        ['Cryogenic Frost Lab', 'Cryogenic', 'coffee', 'hexagon', 'glass', 1.8, 'Sub-Zero', 'Icy translucent frosted hex pane shimmering with pale cobalt refraction and clinical clarity.', { accent: '#38bdf8', accent2: '#e0f2fe', bg: '#0b1826', border: '#7dd3fc' }]
      ],
      'Architecture, Stone & Industrial': [
        ['Brutalist Cast Concrete', 'Concrete', 'home', 'square', 'letterpress', 2.2, 'Board-Form', 'Raw matte concrete slab recessed with stark architectural shadows and honest brutalist mass.', { accent: '#3f3f46', accent2: '#71717a', bg: '#d6d3cd', surface: '#e2dfd9', text: '#18181b', muted: '#52525b', border: '#78716c' }],
        ['Venetian Terrazzo Slab', 'Terrazzo', 'palette', 'rounded', 'terrazzo', 2, 'Aggregate', 'Cream polished stone speckled with colorful mineral aggregate chips under bold geometric ink.', { accent: '#0f766e', accent2: '#d97706', bg: '#f0ebe1', surface: '#f7f3eb', text: '#1f2937', muted: '#6b7280', border: '#b8b0a2' }],
        ['Carbon Fiber Twill', 'Carbon', 'terminal', 'squircle', 'carbon', 2, 'Woven', 'Dark diagonal carbon-fiber weave bordered by a machined bevel and motorsport accent highlight.', { accent: '#ef4444', accent2: '#e5e7eb', bg: '#101114', border: '#3f3f46' }],
        ['Oxidized Copper Patina', 'Patina', 'leaf', 'arch', 'mosaic-tile', 2, 'Verdigris', 'Aged architectural verdigris green tile framed with warm oxidized copper keylines.', { accent: '#0d9488', accent2: '#b45309', bg: '#12211e', border: '#5eead4' }],
        ['Subway Ceramic Tile', 'Subway Tile', 'wallet', 'square', 'mosaic-tile', 2.1, 'Glazed', 'Crisp glossy ceramic masonry grid supporting high-contrast municipal emblem silhouettes.', { accent: '#1d4ed8', accent2: '#38bdf8', bg: '#eef2f6', surface: '#f8fafc', text: '#0f172a', muted: '#64748b', border: '#64748b' }],
        ['Corrugated Corten Steel', 'Corten', 'rocket', 'square', 'brass', 2, 'Weathered', 'Warm rust-oxide weathering steel patina calibrated for contemporary civic monuments.', { accent: '#9a3412', accent2: '#fdba74', bg: '#26140d', border: '#7c2d12' }],
        ['Carrara Marble Vein', 'Marble', 'heart', 'arch', 'terrazzo', 1.7, 'Honed', 'Luminous honed alabaster slab flecked with cool graphite specks and understated gilt trim.', { accent: '#334155', accent2: '#94a3b8', bg: '#f4f4f5', surface: '#fafafa', text: '#18181b', muted: '#71717a', border: '#a1a1aa' }],
        ['Knurled Titanium Dial', 'Titanium', 'gamepad', 'octagon', 'carbon', 2, 'Machined', 'Industrial machined titanium bezel blending dark twill texture with crisp amber telemetry.', { accent: '#f59e0b', accent2: '#cbd5e1', bg: '#17191e', border: '#52525b' }],
        ['Bauhaus Concrete Relief', 'Relief', 'compass', 'square', 'stacked-3d', 2.1, 'Cast', 'Stepped cast-plaster planes layering crisp orthogonal elevation shadows in muted architectural gray.', { accent: '#111827', accent2: '#ea580c', bg: '#e5e7eb', surface: '#f3f4f6', text: '#111827', muted: '#6b7280', border: '#374151' }],
        ['Industrial Stencil Crate', 'Crate', 'music', 'square', 'stencil', 2.5, 'Freight', 'Weathered raw timber utility contrast stamped with crisp safety-orange shipping stencil ink.', { accent: '#ea580c', accent2: '#1f2937', bg: '#d6c3a5', surface: '#e5d5bc', text: '#1c1917', muted: '#57534e', border: '#57534e' }]
      ],
      'Print, Postal & Archival': [
        ['Vintage Airmail Postmark', 'Postmark', 'rocket', 'circle', 'postmark', 2, 'Cancelled', 'Archival cream stamp edged with wavy postal cancellation ink lines and double ring marks.', { accent: '#b91c1c', accent2: '#1d4ed8', bg: '#f6efe2', surface: '#fdfaf3', text: '#1f2937', muted: '#6b655c', border: '#8c7a65' }],
        ['Banknote Intaglio Line', 'Intaglio', 'wallet', 'pill', 'crosshatch', 1.6, 'Currency', 'Fine engraved federal green hatching across crisp banknote cream with symmetrical framing.', { accent: '#166534', accent2: '#4d7c0f', bg: '#eff2e6', surface: '#fafcf5', text: '#14532d', muted: '#5c6b54', border: '#3f6212' }],
        ['Rubber Library Stamp', 'Ink Stamp', 'chat', 'rounded', 'postmark', 2.2, 'Stamped', 'Slightly distressed archival blue rubber-stamp ink framed for catalog cards and loan slips.', { accent: '#1e40af', accent2: '#dc2626', bg: '#f4eee2', surface: '#fcf8ef', text: '#1e293b', muted: '#6b655c', border: '#1e40af' }],
        ['Misregistered CMYK Riso', 'CMYK Riso', 'palette', 'square', 'riso-misreg', 2.3, 'Overprint', 'Playfully offset cyan and fluorescent pink ink plates colliding on warm uncoated paper stock.', { accent: '#ff3b7f', accent2: '#00a6fb', bg: '#f7f2e7', surface: '#fffdf8', text: '#18181b', muted: '#71717a', border: '#27272a' }],
        ['Letterpress Cotton Card', 'Letterpress', 'heart', 'rounded', 'letterpress', 1.9, 'Cotton', 'Thick blush cotton stationery carrying a calm deep-pressed monochrome charcoal emblem.', { accent: '#334155', accent2: '#be123c', bg: '#f8f0ee', surface: '#fffafa', text: '#1e293b', muted: '#7a6c6c', border: '#cbb5b2' }],
        ['Broadsheet Newsprint Dot', 'Newsprint', 'camera', 'square', 'dither', 2.2, 'Press Dot', 'High-contrast vintage press dither on warm gray newsprint evoking classic morning broadsheets.', { accent: '#18181b', accent2: '#71717a', bg: '#e6e2d8', surface: '#f0ece2', text: '#18181b', muted: '#52525b', border: '#18181b' }],
        ['Passport Visa Ink', 'Visa Stamp', 'compass', 'octagon', 'postmark', 2, 'Customs', 'Travel-worn magenta and slate octagonal entry stamp ready for customs ledgers and atlases.', { accent: '#9d174d', accent2: '#0f766e', bg: '#f5efe6', surface: '#fcf8f2', text: '#261b20', muted: '#73656c', border: '#9d174d' }],
        ['Botanical Herbarium Label', 'Herbarium', 'leaf', 'arch', 'letterpress', 1.7, 'Specimen', 'Quiet pressed archival specimen tag framed in warm linen tones with hairline serif poise.', { accent: '#365314', accent2: '#854d0e', bg: '#f2efe4', surface: '#faf8f1', text: '#1f291c', muted: '#6b705c', border: '#8c9178' }],
        ['Ex-Libris Bookplate', 'Bookplate', 'coffee', 'arch', 'engraved-coin', 1.9, 'Folio', 'Classic embossed library ownership plaque ringed in fine ornamental brass-brown lines.', { accent: '#7c2d12', accent2: '#d97706', bg: '#f3e9d8', surface: '#fbf5ea', text: '#2e1d12', muted: '#7a6250', border: '#9a6b3c' }],
        ['Vinyl Record Sleeve', 'Vinyl', 'music', 'circle', 'stacked-3d', 2.2, 'LP Gatefold', 'Layered cardboard jacket shadow peeking behind a bold graphic disc emblem and center label.', { accent: '#18181b', accent2: '#e11d48', bg: '#f4ede1', surface: '#fffdf7', text: '#18181b', muted: '#6b655c', border: '#18181b' }]
      ],
      'Signage, Transit & Wayfinding': [
        ['Airport Terminal Pictogram', 'Airport', 'rocket', 'square', 'solid-badge', 2.2, 'Signage', 'High-visibility international yellow-and-charcoal pictogram engineered for instant terminal clarity.', { accent: '#facc15', accent2: '#111827', bg: '#111827', text: '#0a0a0a', border: '#facc15' }],
        ['Tokyo Metro Line Disc', 'Metro Disc', 'compass', 'circle', 'double-ring', 2.4, 'Transit', 'Saturated ring-framed circular station marker built for rapid map scanning and route badges.', { accent: '#0ea5e9', accent2: '#111827', bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#0ea5e9' }],
        ['Highway Interstate Shield', 'Interstate', 'shield', 'badge', 'solid-badge', 2.3, 'Reflective', 'Bold reflective highway blue badge topped with crimson route contrast for clear road legibility.', { accent: '#1d4ed8', accent2: '#dc2626', bg: '#0c162b', border: '#ffffff' }],
        ['Swiss Railway Enamel', 'SBB Enamel', 'home', 'square', 'enamel', 2.4, 'Porcelain', 'High-contrast scarlet and ivory station plaque gleaming with durable vitreous enamel shine.', { accent: '#dc2626', accent2: '#0f172a', bg: '#f1f5f9', surface: '#ffffff', text: '#0f172a', muted: '#475569', border: '#dc2626' }],
        ['LED Departure Matrix', 'LED Board', 'terminal', 'pill', 'led-matrix', 2, 'Dot Matrix', 'Luminous amber dot-matrix split board evoking historic rail terminals and airport concourses.', { accent: '#fbbf24', accent2: '#f97316', bg: '#0a0a0c', border: '#78350f' }],
        ['Caution Hazard Chevron', 'Hazard', 'atom', 'octagon', 'neobrutal', 2.8, 'Warning', 'Unmissable industrial black-and-amber octagonal sign built for critical alerts and stops.', { accent: '#f59e0b', accent2: '#000000', bg: '#111111', text: '#000000', border: '#000000' }],
        ['National Park Trail Sign', 'Trail Sign', 'leaf', 'rounded', 'woodcut', 2.2, 'Routed', 'Forest-brown routed timber plaque stamped with crisp ivory outdoor recreation iconography.', { accent: '#f5efe6', accent2: '#84cc16', bg: '#2e2218', surface: '#453223', text: '#faf6ef', muted: '#c7b8a3', border: '#8c6d46' }],
        ['Subway Mosaic Medallion', 'Mosaic', 'music', 'circle', 'mosaic-tile', 2.2, 'Ceramic', 'Grout-lined civic tilework medallion honoring historic underground transit station murals.', { accent: '#0284c7', accent2: '#eab308', bg: '#f3efe6', surface: '#faf8f2', text: '#0f172a', muted: '#64748b', border: '#334155' }],
        ['Maritime Signal Flag', 'Maritime', 'weather', 'diamond', 'bauhaus', 2.4, 'Nautical', 'Crisp international nautical color blocking built for high-contrast visibility across open water.', { accent: '#dc2626', accent2: '#1d4ed8', bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#475569', border: '#0f172a' }],
        ['Boarding Pass Barcode', 'Ticket', 'wallet', 'pill', 'dashed', 2, 'Perforated', 'Crisp perforated pill ticket stub blending high-contrast airline blue with clean dashed cuts.', { accent: '#2563eb', accent2: '#f97316', bg: '#f8fafc', surface: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#94a3b8' }]
      ],
      'Gradient, Aurora & Fluid': [
        ['Aurora Borealis Mesh', 'Aurora', 'weather', 'squircle', 'mesh', 1.8, 'Luminous', 'Soft polar emerald and violet light curtains drifting behind a crisp frosted white glyph.', { accent: '#10b981', accent2: '#8b5cf6', bg: '#07111a', border: '#34d399' }],
        ['Sunset Peach Sorbet', 'Sorbet', 'coffee', 'circle', 'mesh', 1.9, 'Silky', 'Warm apricot-to-coral radial gradient clouds melting together in effortless summer softness.', { accent: '#fb7185', accent2: '#fbbf24', bg: '#1e1014', border: '#fda4af' }],
        ['Liquid Oil Slick', 'Iridescent', 'atom', 'squircle', 'holo', 1.8, 'Oil Sheen', 'Dark petroleum base illuminated by shifting cyan, magenta, and gold thin-film interference.', { accent: '#06b6d4', accent2: '#ec4899', bg: '#09090b', border: '#22d3ee' }],
        ['Biolume Coral Reef', 'Coral Glow', 'leaf', 'rounded', 'mesh', 1.9, 'Marine', 'Deep lagoon aqua and bright anemone pink blooms radiating softly beneath crisp vector forms.', { accent: '#06b6d4', accent2: '#f43f5e', bg: '#041720', border: '#22d3ee' }],
        ['Lavender Cloud Silk', 'Cloud Silk', 'heart', 'pill', 'mesh', 1.8, 'Airy', 'Weightless lilac and periwinkle mesh gradients tuned for calm wellness and journaling apps.', { accent: '#a78bfa', accent2: '#f472b6', bg: '#151026', border: '#c4b5fd' }],
        ['Solar Flare Corona', 'Solar Flare', 'rocket', 'circle', 'thermal', 2, 'Plasma', 'Radiant amber-gold core burning out into molten crimson atmospheric rims with bold energy.', { accent: '#f97316', accent2: '#fef08a', bg: '#140806', border: '#ea580c' }],
        ['Frosted Opal Sheen', 'Opal', 'palette', 'arch', 'mesh', 1.8, 'Opalescent', 'Pearly seafoam, rose, and pale sky light orbs diffused gently under an arched milky bezel.', { accent: '#5eead4', accent2: '#f9a8d4', bg: '#121821', border: '#99f6e4' }],
        ['Electric Cobalt Wave', 'Cobalt', 'music', 'squircle', 'mesh', 1.9, 'Fluid', 'Saturated ultramarine and electric sky blooms energizing audio apps and streaming docks.', { accent: '#2563eb', accent2: '#38bdf8', bg: '#070e24', border: '#60a5fa' }],
        ['Tropical Mango Glass', 'Mango', 'camera', 'squircle', 'aqua', 2, 'Juicy', 'Sun-drenched citrus-to-berry gel gloss floating with crisp specular dome highlights.', { accent: '#f59e0b', accent2: '#ec4899', bg: '#1e1010', border: '#fbbf24' }],
        ['Nebula Stardust Glow', 'Nebula', 'compass', 'circle', 'mesh', 1.9, 'Cosmic', 'Deep indigo cosmic dust swept with radiant magenta and turquoise stellar cloud gradients.', { accent: '#7c3aed', accent2: '#22d3ee', bg: '#090616', border: '#a78bfa' }]
      ],
      'Gaming, RPG & Tabletop': [
        ['Fantasy RPG Inventory Slot', 'RPG Slot', 'shield', 'bevel', 'embossed-foil', 2.2, 'Beveled', 'Dark dungeon inventory frame rimmed in warm antique bronze for swords, shields, and loot.', { accent: '#d97706', accent2: '#fde68a', bg: '#16110d', border: '#92400e' }],
        ['Isometric Dungeon Tile', 'Dungeon', 'home', 'diamond', 'stacked-3d', 2, 'Stone', 'Elevated slate-stone board tile casting stepped floor shadows suited for tactics campaigns.', { accent: '#64748b', accent2: '#38bdf8', bg: '#0f1218', border: '#475569' }],
        ['Tabletop Wooden Meeple', 'Meeple', 'compass', 'rounded', 'clay', 2.3, 'Painted', 'Tactile satin-painted board-game token with warm rounded bevels and friendly shelf appeal.', { accent: '#e11d48', accent2: '#fde047', bg: '#f5efe6', surface: '#ffffff', text: '#1f2937', muted: '#6b7280', border: '#d6ccc0' }],
        ['Arcade LED Marquee', 'Arcade LED', 'gamepad', 'pill', 'led-matrix', 2.1, 'Marquee', 'High-score cabinet pill marquee glowing with electric magenta pixels over a dark grid.', { accent: '#f43f5e', accent2: '#22d3ee', bg: '#0d0614', border: '#e11d48' }],
        ['Sci-Fi Mech HUD Module', 'Mech HUD', 'rocket', 'octagon', 'carbon', 2, 'Armor', 'Tactical armored carbon module accented by hazard amber targeting strokes for cockpit UIs.', { accent: '#f59e0b', accent2: '#38bdf8', bg: '#0d1016', border: '#f59e0b' }],
        ['Mana Potion Crystal', 'Potion', 'atom', 'diamond', 'aqua', 2, 'Alchemical', 'Luminous arcane sapphire flask sheen crowned with glossy glass highlight arcs.', { accent: '#3b82f6', accent2: '#c084fc', bg: '#0d0a1f', border: '#818cf8' }],
        ['Dungeon D20 Facet', 'D20 Dice', 'heart', 'hexagon', 'origami', 2, 'Polyhedral', 'Crisp faceted tabletop die planes splitting sunlit crimson highlights from deep shadow sides.', { accent: '#dc2626', accent2: '#f97316', bg: '#160d0e', border: '#fca5a5' }],
        ['Pixel Quest Health Relic', 'Relic', 'coffee', 'square', 'dither', 2.2, 'Retro Dither', 'Quantized checkerboard dithering celebrating 8-bit dungeon crawlers and handheld RPGs.', { accent: '#22c55e', accent2: '#facc15', bg: '#0e1410', border: '#4ade80' }],
        ['Guild Banner Tapestry', 'Banner', 'palette', 'arch', 'stitched', 2.2, 'Woven', 'Royal cobalt stitched guild crest ringed in bright gold thread ready for faction rosters.', { accent: '#1e3a8a', accent2: '#facc15', bg: '#0e1320', border: '#d97706' }],
        ['Cyber Deck Cartridge', 'Cartridge', 'terminal', 'square', 'stacked-3d', 2.2, 'Modular', 'Stepped matte-black console cartridge casting bold neon-green offset layers for cyberpunk play.', { accent: '#22c55e', accent2: '#a855f7', bg: '#080b0e', border: '#22c55e' }]
      ],
      'Cultural, Folk & Heritage': [
        ['Portuguese Azulejo Tile', 'Azulejo', 'home', 'square', 'mosaic-tile', 2, 'Cobalt Glaze', 'Classic Lisbon cobalt-and-white glazed ceramic tilework echoing sunlit historic facades.', { accent: '#1e40af', accent2: '#60a5fa', bg: '#f4f7fb', surface: '#ffffff', text: '#0f172a', muted: '#475569', border: '#1e40af' }],
        ['Japanese Hanko Seal', 'Hanko', 'heart', 'circle', 'postmark', 2.3, 'Vermilion', 'Crisp vermilion personal stamp pressed firmly onto warm translucent washi paper.', { accent: '#dc2626', accent2: '#991b1b', bg: '#f7f1e6', surface: '#fffdf7', text: '#1c1917', muted: '#78716c', border: '#dc2626' }],
        ['Nordic Knit Fair Isle', 'Fair Isle', 'weather', 'rounded', 'dither', 2.2, 'Knitwear', 'Geometric winter sweater pixel weave pairing crisp cranberry wool with cream snow patterns.', { accent: '#991b1b', accent2: '#0f766e', bg: '#f4efe6', surface: '#fcf8f2', text: '#1f2937', muted: '#6b7280', border: '#991b1b' }],
        ['Moroccan Zellige Star', 'Zellige', 'compass', 'octagon', 'mosaic-tile', 2, 'Terra Tile', 'Hand-cut jewel-teal and saffron geometric tiles assembled in rhythmic courtyard harmony.', { accent: '#0f766e', accent2: '#d97706', bg: '#f2ece1', surface: '#fbf8f2', text: '#1e293b', muted: '#64748b', border: '#0f766e' }],
        ['Mexican Talavera Glaze', 'Talavera', 'coffee', 'arch', 'enamel', 2.4, 'Maiolica', 'Vibrant Puebla cobalt, marigold, and terracotta enamels shining inside dark ceramic rims.', { accent: '#1d4ed8', accent2: '#f59e0b', bg: '#fbf6ec', surface: '#ffffff', text: '#1e293b', muted: '#64748b', border: '#1d4ed8' }],
        ['Celtic Knotwork Bronze', 'Celtic', 'shield', 'arch', 'brass', 2, 'Cast Bronze', 'Weathered antique bronze shield echoing hammered insular metalwork and carved stone crosses.', { accent: '#166534', accent2: '#fcd34d', bg: '#111610', border: '#b45309' }],
        ['Indigo Shibori Dye', 'Shibori', 'leaf', 'circle', 'watercolor', 1.9, 'Resist Dye', 'Deep fermented indigo pigment blooms rippling organically across bleached cotton linen.', { accent: '#1e3a8a', accent2: '#60a5fa', bg: '#f2f4f8', surface: '#fafbfe', text: '#0f172a', muted: '#64748b', border: '#3b82f6' }],
        ['Bauhaus Weaver Loom', 'Weaver', 'palette', 'square', 'terrazzo', 2.1, 'Tapestry', 'Earthy woven mineral tones inspired by Anni Albers textile studies and loom grids.', { accent: '#b45309', accent2: '#0f766e', bg: '#f1ebe0', surface: '#faf6ee', text: '#1f1b16', muted: '#6b6052', border: '#8c7a65' }],
        ['Folk Art Cut-Paper', 'Cut-Paper', 'music', 'sticker', 'papercut', 2, 'Papel', 'Cheerful layered folk silhouettes celebrating vibrant paper-cutting traditions and festive shadow.', { accent: '#e11d48', accent2: '#f59e0b', bg: '#fff7ed', surface: '#ffffff', text: '#1c1917', muted: '#78716c', border: '#e11d48' }],
        ['Persian Miniature Gold', 'Miniature', 'atom', 'arch', 'embossed-foil', 1.7, 'Illuminated', 'Lapis lazuli jewel ground elevated with radiant gold leaf framing and fine manuscript poise.', { accent: '#f59e0b', accent2: '#93c5fd', bg: '#0e1738', border: '#d97706' }]
      ],
      'Typography, Swiss & Micro-UI': [
        ['Swiss Grid Index Pill', 'Index Pill', 'terminal', 'pill', 'flat', 2, 'Modular', 'Sharp horizontal pill badge built for numbered table rows, version tags, and UI indexes.', { accent: '#e11d48', accent2: '#111111', bg: '#f7f7f5', border: '#111111' }],
        ['Dotted Matrix Micro-Glyph', 'Dot Matrix', 'chat', 'square', 'led-matrix', 1.8, 'Micro', 'Crisp dot-array indicator legible inside compact developer status bars and hardware readouts.', { accent: '#111827', accent2: '#6b7280', bg: '#0f172a', border: '#475569' }],
        ['Stacked Card Layer UI', 'Card Stack', 'wallet', 'rounded', 'stacked-3d', 2, 'Layered', 'Stepped crisp card sheets communicating folders, collections, decks, and multi-tab depth.', { accent: '#2563eb', accent2: '#60a5fa', bg: '#f1f5f9', surface: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#0f172a' }],
        ['Hairline Bracket Badge', 'Bracket', 'compass', 'square', 'hud', 1.5, 'Editorial', 'Ultra-clean corner brackets framing a razor-thin minimalist symbol without heavy borders.', { accent: '#111111', accent2: '#e11d48', bg: '#ffffff', surface: '#fafafa', text: '#111111', muted: '#666666', border: '#d4d4d4' }],
        ['Inverted Pill Tag', 'Inverted Pill', 'heart', 'pill', 'cutout', 2, 'Knockout', 'High-contrast solid capsule with crisp figure-ground symbol knockout for active nav states.', { accent: '#111111', accent2: '#ffffff', bg: '#f8fafc', border: '#111111' }],
        ['Monospace Keycap Tactile', 'Keycap', 'gamepad', 'bevel', 'letterpress', 2, 'PBT Key', 'Concave mechanical keycap surface carrying a clean centered legend and tactile rim shade.', { accent: '#1f2937', accent2: '#ea580c', bg: '#e5e7eb', surface: '#f4f4f5', text: '#111827', muted: '#6b7280', border: '#9ca3af' }],
        ['Swiss Red Crosshair', 'Crosshair', 'camera', 'circle', 'drafting', 1.6, 'Registered', 'Precision Swiss registration reticle balancing stark alabaster paper with vermilion ticks.', { accent: '#111111', accent2: '#dc2626', bg: '#fafafa', surface: '#ffffff', text: '#111111', muted: '#666666', border: '#d4d4d4' }],
        ['Dual-Weight Editorial Line', 'Dual Weight', 'leaf', 'arch', 'duotone-line', 2, 'Paired', 'Fine arched frame enclosing a balanced mix of crisp outer ink and muted tonal inner fill.', { accent: '#18181b', accent2: '#a1a1aa', bg: '#fafaf9', surface: '#ffffff', text: '#18181b', muted: '#71717a', border: '#27272a' }],
        ['Micro-Badge Status Dot', 'Status', 'weather', 'circle', 'stacked-3d', 2, 'Signal', 'Elevated emerald status disc layered above soft offset rings for live presence indicators.', { accent: '#10b981', accent2: '#059669', bg: '#f0fdf4', surface: '#ffffff', text: '#064e3b', muted: '#047857', border: '#10b981' }],
        ['Minimal Arch Frame', 'Arch Frame', 'home', 'arch', 'outline', 1.6, 'Architectural', 'Serene rounded-top doorway frame lending gallery restraint to cultural and editorial UIs.', { accent: '#1c1917', accent2: '#b45309', bg: '#f8f6f1', surface: '#ffffff', text: '#1c1917', muted: '#78716c', border: '#292524' }]
      ],
      'Experimental, Glitch & Optical': [
        ['Anaglyph 3D Red-Cyan', 'Anaglyph', 'camera', 'square', 'riso-misreg', 2.2, 'Stereo', 'Classic red-and-cyan stereoscopic offset channels leaping visually off an obsidian plate.', { accent: '#ef4444', accent2: '#06b6d4', bg: '#09090d', surface: '#12121a', text: '#ffffff', muted: '#a1a1aa', border: '#ef4444' }],
        ['Bayer 2x2 Ordered Dither', 'Bayer Dither', 'gamepad', 'square', 'dither', 2, 'Quantized', 'Strict binary checkerboard halftone celebrating early workstation dithering algorithms.', { accent: '#22c55e', accent2: '#15803d', bg: '#040d07', border: '#4ade80' }],
        ['Chromatic Aberration Lens', 'Chromatic', 'atom', 'circle', 'riso-misreg', 2, 'Fringe', 'Optically shifted magenta and aqua edge fringes framing a razor-sharp white lens glyph.', { accent: '#f472b6', accent2: '#38bdf8', bg: '#0b0a14', surface: '#141226', text: '#ffffff', muted: '#a5a3c2', border: '#38bdf8' }],
        ['Thermal Night Vision', 'Night Vision', 'compass', 'octagon', 'thermal', 2, 'Heat Map', 'Electric infrared heat-spectrum badge built for experimental synth and sci-fi HUD art.', { accent: '#a3e635', accent2: '#22d3ee', bg: '#08100a', border: '#4ade80' }],
        ['Moire Interference Wave', 'Moire', 'music', 'circle', 'opart', 1.9, 'Interference', 'High-contrast concentric optical grids sparking kinetic vibration across digital canvases.', { accent: '#000000', accent2: '#525252', bg: '#f4f4f5', border: '#000000' }],
        ['Stacked Echo Isometric', 'Echo Stack', 'rocket', 'diamond', 'stacked-3d', 2, 'Echo', 'Cascading neon violet and cyan diamond ghosts projecting dynamic forward motion.', { accent: '#a855f7', accent2: '#22d3ee', bg: '#090714', border: '#a855f7' }],
        ['Negative Radiograph Pulse', 'Neg Pulse', 'heart', 'squircle', 'xray', 2.1, 'Inverted', 'Inverted glowing crimson-and-ice pulse film echoing experimental medical poster typography.', { accent: '#fb7185', accent2: '#bae6fd', bg: '#160812', border: '#fb7185' }],
        ['Radar Sweep Telemetry', 'Radar Pulse', 'weather', 'circle', 'radar', 1.9, 'Tracking', 'High-contrast cyan tracking sweep orbiting clean minimalist telemetry rings and ticks.', { accent: '#22d3ee', accent2: '#f472b6', bg: '#040e16', border: '#06b6d4' }],
        ['Carbon Neon Circuit', 'Carbon Neon', 'terminal', 'hexagon', 'carbon', 2, 'Cyber', 'Matte dark carbon weave electrified by razor-thin neon lime circuitry and beveled corners.', { accent: '#a3e635', accent2: '#22d3ee', bg: '#0a0d0b', border: '#84cc16' }],
        ['Prismatic Terrazzo Pop', 'Terrazzo Pop', 'palette', 'pill', 'terrazzo', 2.2, 'Confetti', 'Electric acid-pink and cobalt terrazzo flecks energized inside a bold playful capsule frame.', { accent: '#ec4899', accent2: '#2563eb', bg: '#fef08a', surface: '#ffffff', text: '#111111', muted: '#525252', border: '#111111' }]
      ]
    };

    const PRESETS = [];
    Object.entries(RAW_STYLES).forEach(([category, items]) => {
      const base = CATEGORY_BASE[category];
      items.forEach(([name, look, subject, shape, treatment, strokeWidth, finish, desc, override]) => {
        const idx = PRESETS.length;
        const theme = {
          bg: base.bg,
          surface: base.surface,
          text: base.text,
          muted: base.muted,
          border: base.border,
          fontHead: base.fontHead,
          fontBody: base.fontBody,
          fontMono: "'IBM Plex Mono', monospace",
          radius: base.radius,
          shadow: base.shadow,
          accent: '#3b82f6',
          accent2: '#0ea5e9',
          ...(override || {})
        };
        if (override && override.bg && !override.surface) {
          theme.surface = isDarkColor(override.bg) ? shiftHex(override.bg, 14) : '#ffffff';
        }
        if (override && override.bg && !override.text) {
          theme.text = isDarkColor(override.bg) ? '#f5f7fa' : '#111318';
        }
        if (override && override.bg && !override.muted) {
          theme.muted = isDarkColor(override.bg) ? '#9aa5b8' : '#646b78';
        }
        PRESETS.push({
          id: idx + 1,
          code: String(idx + 1).padStart(3, '0'),
          name,
          category,
          look,
          subject,
          desc,
          theme,
          iconSpec: {
            shape,
            treatment,
            strokeWidth,
            strokeDash: treatment === 'dashed' ? '4 3' : (treatment === 'stitched' ? '3 2.5' : 'none'),
            gloss: ['aqua', 'glass', 'ceramic', 'kawaii', 'holo', 'enamel', 'embossed-foil', 'brass', 'mesh'].includes(treatment),
            grid: ['blueprint', 'circuit', 'iso-wire', 'topo', 'radar', 'led-matrix', 'carbon', 'mosaic-tile'].includes(treatment),
            shadowStyle: ['clay', 'neumorphic', 'neobrutal', 'comic', 'sticker', 'neon', 'stacked-3d', 'letterpress', 'engraved-coin'].includes(treatment) ? treatment : 'subtle',
            badgeRadius: shape === 'circle' ? '50%' : shape === 'squircle' ? '26%' : shape === 'rounded' ? '18%' : shape === 'square' ? '4%' : shape === 'pill' ? '999px' : shape,
            finish
          }
        });
      });
    });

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
       MULTI-LAYER SVG ICON RENDERER (UNIQUE DEFS IDS PER INSTANCE)
       ======================================================================== */
    let svgUidCounter = 0;

    function attrsToString(obj) {
      return Object.entries(obj).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');
    }

    function renderShapeTuple(tuple, styleAttrs) {
      const [tag, raw] = tuple;
      const attrs = { ...raw };
      delete attrs.mode;
      return `<${tag} ${attrsToString({ ...attrs, ...styleAttrs })} />`;
    }

    function renderSubjectLayer(tuples, fillVal, strokeVal, strokeW, extraAttrs = {}) {
      return tuples.map(tuple => {
        const mode = tuple[1].mode;
        if (mode === 'line' || mode === 'orbit') {
          return renderShapeTuple(tuple, {
            fill: 'none',
            stroke: strokeVal,
            'stroke-width': Math.max(1.2, strokeW),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            ...extraAttrs
          });
        }
        return renderShapeTuple(tuple, {
          fill: fillVal,
          stroke: strokeVal,
          'stroke-width': strokeW,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          ...extraAttrs
        });
      }).join('');
    }

    function containerGeometry(shape, pad = 4) {
      const s = 64 - pad * 2;
      switch (shape) {
        case 'circle':
          return `<circle cx="32" cy="32" r="${32 - pad}"`;
        case 'squircle':
          return `<path d="M32 ${pad} C${64 - pad - 4} ${pad} ${64 - pad} ${pad + 4} ${64 - pad} 32 C${64 - pad} ${64 - pad - 4} ${64 - pad - 4} ${64 - pad} 32 ${64 - pad} C${pad + 4} ${64 - pad} ${pad} ${64 - pad - 4} ${pad} 32 C${pad} ${pad + 4} ${pad + 4} ${pad} 32 ${pad} Z"`;
        case 'rounded':
          return `<rect x="${pad}" y="${pad}" width="${s}" height="${s}" rx="12"`;
        case 'square':
        case 'bevel':
          return `<rect x="${pad}" y="${pad}" width="${s}" height="${s}" rx="3"`;
        case 'hexagon':
          return `<polygon points="32,${pad} ${64 - pad - 3},18 ${64 - pad - 3},46 32,${64 - pad} ${pad + 3},46 ${pad + 3},18"`;
        case 'diamond':
          return `<polygon points="32,${pad} ${64 - pad},32 32,${64 - pad} ${pad},32"`;
        case 'badge':
          return `<path d="M32 ${pad} L52 ${pad + 7} L57 28 L52 49 L32 ${64 - pad} L12 49 L7 28 L12 ${pad + 7} Z"`;
        case 'sticker':
          return `<rect x="${pad + 1}" y="${pad + 1}" width="${s - 2}" height="${s - 2}" rx="14"`;
        case 'octagon':
          return `<polygon points="20,${pad} 44,${pad} ${64 - pad},20 ${64 - pad},44 44,${64 - pad} 20,${64 - pad} ${pad},44 ${pad},20"`;
        case 'arch':
          return `<path d="M${pad} 30 A${32 - pad} ${32 - pad} 0 0 1 ${64 - pad} 30 L${64 - pad} ${64 - pad - 4} Q${64 - pad} ${64 - pad} ${64 - pad - 4} ${64 - pad} L${pad + 4} ${64 - pad} Q${pad} ${64 - pad} ${pad} ${64 - pad - 4} Z"`;
        case 'pill':
          return `<rect x="${pad}" y="${pad + 4}" width="${s}" height="${s - 8}" rx="${(s - 8) / 2}"`;
        default:
          return null;
      }
    }

    function renderWireframeIconSvg(subjectKey, size = 20, strokeColor = 'currentColor') {
      const sub = SUBJECTS[subjectKey] || SUBJECTS.camera;
      const body = renderSubjectLayer(sub.primary, 'none', strokeColor, 2.2)
        + renderSubjectLayer(sub.secondary, 'none', strokeColor, 1.8)
        + renderSubjectLayer(sub.accent, 'none', strokeColor, 1.8);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
    }

    function renderIconSvg(preset, subjectKey, size = 64, uniqueSuffix = '') {
      const sub = SUBJECTS[subjectKey] || SUBJECTS[preset.subject] || SUBJECTS.camera;
      const t = preset.theme;
      const spec = preset.iconSpec;
      const tr = spec.treatment;
      const uid = `ic${preset.id}_${uniqueSuffix || (++svgUidCounter)}`;
      const acc = toHexColor(t.accent);
      const acc2 = toHexColor(t.accent2);
      const bg = toHexColor(t.bg);
      const srf = toHexColor(t.surface);
      const txt = toHexColor(t.text);
      const bdr = toHexColor(t.border);
      const dark = isDarkColor(srf);
      const accContrast = getContrastText(acc);
      const sw = spec.strokeWidth || 2;
      const hasContainer = spec.shape && spec.shape !== 'none';
      const geom = hasContainer ? containerGeometry(spec.shape, tr === 'sticker' || tr === 'comic' ? 5 : 4) : null;
      const shapeTagEnd = (attrs) => geom ? `${geom} ${attrs} />` : '';

      const defs = [];
      let backLayer = '';
      let patternOverlay = '';
      let frameExtra = '';
      let filterAttr = '';
      let shapeRendering = '';
      let transformWrapOpen = '';
      let transformWrapClose = '';

      // Gradients & filters
      defs.push(`<linearGradient id="${uid}_g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${shiftHex(acc, 38)}"/><stop offset="100%" stop-color="${shiftHex(acc, -32)}"/></linearGradient>`);
      defs.push(`<linearGradient id="${uid}_g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${acc}"/><stop offset="100%" stop-color="${acc2}"/></linearGradient>`);
      defs.push(`<linearGradient id="${uid}_metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f8fafc"/><stop offset="28%" stop-color="#94a3b8"/><stop offset="52%" stop-color="#ffffff"/><stop offset="76%" stop-color="#475569"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient>`);
      defs.push(`<linearGradient id="${uid}_brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef3c7"/><stop offset="28%" stop-color="#b45309"/><stop offset="52%" stop-color="#fde68a"/><stop offset="76%" stop-color="#78350f"/><stop offset="100%" stop-color="#d97706"/></linearGradient>`);
      defs.push(`<linearGradient id="${uid}_thermal" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="28%" stop-color="#9333ea"/><stop offset="55%" stop-color="#ef4444"/><stop offset="80%" stop-color="#facc15"/><stop offset="100%" stop-color="#fef9c3"/></linearGradient>`);
      defs.push(`<linearGradient id="${uid}_holo" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${acc}"/><stop offset="35%" stop-color="#f472b6"/><stop offset="68%" stop-color="#facc15"/><stop offset="100%" stop-color="${acc2}"/></linearGradient>`);
      defs.push(`<radialGradient id="${uid}_rad" cx="35%" cy="28%" r="72%"><stop offset="0%" stop-color="${shiftHex(acc, 55)}"/><stop offset="55%" stop-color="${acc}"/><stop offset="100%" stop-color="${shiftHex(acc2, -40)}"/></radialGradient>`);
      defs.push(`<linearGradient id="${uid}_gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.72"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0.02"/></linearGradient>`);

      if (geom) {
        defs.push(`<clipPath id="${uid}_clip">${geom} /></clipPath>`);
      }

      if (tr === 'neon' || tr === 'crt' || tr === 'synthwave' || tr === 'plasma' || tr === 'xray' || tr === 'radar' || tr === 'led-matrix') {
        defs.push(`<filter id="${uid}_glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`);
      }
      if (tr === 'clay' || tr === 'acrylic') {
        defs.push(`<filter id="${uid}_soft" x="-20%" y="-20%" width="140%" height="145%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="${acc}" flood-opacity="0.34"/></filter>`);
      }
      if (tr === 'blueprint' || tr === 'circuit') {
        defs.push(`<pattern id="${uid}_pat" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M 8 0 L 0 0 0 8" fill="none" stroke="${acc}" stroke-opacity="0.26" stroke-width="0.6"/></pattern>`);
      } else if (tr === 'halftone' || tr === 'xerox') {
        defs.push(`<pattern id="${uid}_pat" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="${tr === 'xerox' ? 1 : 1.35}" fill="${acc2}" fill-opacity="${tr === 'xerox' ? 0.34 : 0.45}"/></pattern>`);
      } else if (tr === 'crosshatch' || tr === 'woodcut') {
        defs.push(`<pattern id="${uid}_pat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="6" stroke="${acc2}" stroke-opacity="0.28" stroke-width="1.1"/></pattern>`);
      } else if (tr === 'crt' || tr === 'synthwave') {
        defs.push(`<pattern id="${uid}_pat" width="4" height="4" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="4" y2="0" stroke="#000000" stroke-opacity="0.32" stroke-width="1.2"/></pattern>`);
      } else if (tr === 'topo' || tr === 'opart') {
        defs.push(`<pattern id="${uid}_pat" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="5" fill="none" stroke="${acc}" stroke-opacity="0.22" stroke-width="0.9"/><circle cx="6" cy="6" r="2.2" fill="none" stroke="${acc}" stroke-opacity="0.22" stroke-width="0.9"/></pattern>`);
      } else if (tr === 'mosaic-tile') {
        defs.push(`<pattern id="${uid}_pat" width="10" height="10" patternUnits="userSpaceOnUse"><rect x="0.6" y="0.6" width="8.8" height="8.8" rx="1" fill="${acc2}" fill-opacity="0.16" stroke="${bdr}" stroke-opacity="0.45" stroke-width="0.8"/></pattern>`);
      } else if (tr === 'carbon') {
        defs.push(`<pattern id="${uid}_pat" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#14161a"/><path d="M0 3 L3 0 L6 3 L3 6 Z" fill="#2b2f38" fill-opacity="0.72"/><line x1="0" y1="0" x2="6" y2="6" stroke="#ffffff" stroke-opacity="0.06" stroke-width="0.7"/></pattern>`);
      } else if (tr === 'led-matrix') {
        defs.push(`<pattern id="${uid}_pat" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.25" fill="${acc}" fill-opacity="0.28"/></pattern>`);
      } else if (tr === 'dither') {
        defs.push(`<pattern id="${uid}_pat" width="4" height="4" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="2" height="2" fill="${acc2}" fill-opacity="0.32"/><rect x="2" y="2" width="2" height="2" fill="${acc2}" fill-opacity="0.32"/></pattern>`);
      } else if (tr === 'terrazzo') {
        defs.push(`<pattern id="${uid}_pat" width="16" height="16" patternUnits="userSpaceOnUse"><polygon points="2,3 6,1 5,6" fill="${acc}" fill-opacity="0.28"/><polygon points="10,4 14,5 12,9" fill="${acc2}" fill-opacity="0.32"/><circle cx="7" cy="12" r="1.6" fill="${txt}" fill-opacity="0.22"/><polygon points="1,13 4,11 5,15" fill="${acc2}" fill-opacity="0.22"/></pattern>`);
      }

      // Container styling per treatment
      let containerFill = srf;
      let containerStroke = bdr;
      let containerStrokeW = 1.6;
      let containerDash = '';

      let pFill = acc;
      let pStroke = 'none';
      let pStrokeW = 0;
      let sFill = acc2;
      let sStroke = 'none';
      let sStrokeW = 0;
      let aFill = accContrast;
      let aStroke = accContrast;
      let aStrokeW = 2;

      switch (tr) {
        case 'flat':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.4;
          pFill = acc; pStroke = 'none';
          sFill = acc2; sStroke = 'none';
          aFill = accContrast; aStroke = accContrast;
          break;
        case 'mono':
          containerFill = 'none'; containerStroke = 'none';
          pFill = acc; sFill = srf; sStroke = acc; sStrokeW = 1.8; aFill = acc; aStroke = acc;
          break;
        case 'bauhaus':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2.2;
          patternOverlay = `<path d="M4 32 L60 32 L60 60 L4 60 Z" fill="${acc2}" fill-opacity="0.35" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`
            + `<circle cx="48" cy="16" r="10" fill="${acc}" fill-opacity="0.22" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = acc; sFill = txt; aFill = acc2; aStroke = acc2;
          break;
        case 'duotone':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.5;
          pFill = acc; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          pStroke = 'none';
          break;
        case 'cutout':
          containerFill = acc; containerStroke = acc; containerStrokeW = 1;
          pFill = bg; sFill = acc; sStroke = bg; sStrokeW = 1.6; aFill = bg; aStroke = acc;
          break;
        case 'outline':
        case 'outline-round':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.3;
          pFill = 'none'; pStroke = acc; pStrokeW = sw;
          sFill = 'none'; sStroke = acc2; sStrokeW = Math.max(1.2, sw - 0.3);
          aFill = 'none'; aStroke = acc; aStrokeW = Math.max(1.2, sw - 0.2);
          break;
        case 'duotone-line':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.6;
          pFill = acc; pStroke = acc; pStrokeW = sw;
          sFill = acc2; sStroke = acc; sStrokeW = 1.8;
          aFill = accContrast; aStroke = accContrast; aStrokeW = 2;
          break;
        case 'solid-badge':
          containerFill = acc; containerStroke = acc2; containerStrokeW = 2;
          pFill = accContrast; sFill = acc2; sStroke = accContrast; sStrokeW = 1.2; aFill = acc; aStroke = acc;
          break;
        case 'papercut':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.2;
          backLayer = `<g transform="translate(2.5 3.5)" opacity="0.22">${renderSubjectLayer(sub.primary, txt, 'none', 0)}</g>`;
          pFill = acc; sFill = acc2; aFill = '#fff8ee'; aStroke = '#fff8ee';
          break;
        case 'bold-block':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 3;
          pFill = acc; pStroke = acc; pStrokeW = 2.6; sFill = acc2; sStroke = acc; sStrokeW = 1.4; aFill = bg; aStroke = bg; aStrokeW = 2.6;
          break;
        case 'blueprint':
          containerFill = bg; containerStroke = acc; containerStrokeW = 1.8;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          frameExtra = `<path d="M9 13 L9 9 L13 9 M51 9 L55 9 L55 13 M9 51 L9 55 L13 55 M51 55 L55 55 L55 51" fill="none" stroke="${acc2}" stroke-width="1.3"/>`;
          pFill = acc; pStroke = acc; pStrokeW = 1.8; sFill = 'none'; sStroke = acc2; sStrokeW = 1.6; aFill = acc2; aStroke = acc2; aStrokeW = 1.8;
          break;
        case 'drafting':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.4;
          frameExtra = `<path d="M2 14 L62 14 M2 50 L62 50 M14 2 L14 62 M50 2 L50 62" stroke="${acc2}" stroke-opacity="0.32" stroke-width="0.7" stroke-dasharray="2 2"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 1.8; sFill = 'none'; sStroke = acc2; sStrokeW = 1.4; aFill = acc2; aStroke = acc2; aStrokeW = 1.6;
          break;
        case 'dashed':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.4; containerDash = '4 3';
          pFill = 'none'; pStroke = acc; pStrokeW = 2; sFill = 'none'; sStroke = acc2; sStrokeW = 1.8; aFill = 'none'; aStroke = acc; aStrokeW = 2;
          break;
        case 'broken-offset':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.5;
          backLayer = `<g transform="translate(3 2.5)">${renderSubjectLayer(sub.primary, 'none', acc2, 2.2)}</g>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2.3; sFill = 'none'; sStroke = txt; sStrokeW = 1.8; aFill = acc2; aStroke = acc2; aStrokeW = 2;
          break;
        case 'circuit':
          containerFill = bg; containerStroke = acc; containerStrokeW = 1.8;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          frameExtra = `<circle cx="15" cy="15" r="2" fill="${acc2}"/><circle cx="49" cy="49" r="2" fill="${acc2}"/><path d="M15 15 L22 15 M49 49 L42 49" stroke="${acc2}" stroke-width="1.2"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2.1; sFill = 'none'; sStroke = acc2; sStrokeW = 1.6; aFill = acc; aStroke = acc; aStrokeW = 2;
          break;
        case 'iso-wire':
          containerFill = srf; containerStroke = acc; containerStrokeW = 1.6;
          frameExtra = `<path d="M32 4 L32 60 M4 32 L60 32" stroke="${acc2}" stroke-opacity="0.28" stroke-width="0.9" stroke-dasharray="2 3"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 1.9; sFill = 'none'; sStroke = acc2; sStrokeW = 1.6; aFill = acc2; aStroke = acc; aStrokeW = 1.6;
          break;
        case 'crosshatch':
        case 'woodcut':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = acc; pStrokeW = 1.5; sFill = srf; sStroke = acc; sStrokeW = 1.6; aFill = acc2; aStroke = acc2; aStrokeW = 1.8;
          break;
        case 'clay':
          containerFill = `url(#${uid}_g1)`; containerStroke = shiftHex(acc, 35); containerStrokeW = 1.8;
          filterAttr = `filter="url(#${uid}_soft)"`;
          pFill = '#ffffff'; pStroke = shiftHex(acc, 42); pStrokeW = 0.8;
          sFill = acc2; sStroke = 'none'; aFill = acc; aStroke = acc;
          break;
        case 'aqua':
          containerFill = `url(#${uid}_g2)`; containerStroke = shiftHex(acc, -30); containerStrokeW = 1.8;
          frameExtra = `<ellipse cx="32" cy="18" rx="22" ry="11" fill="url(#${uid}_gloss)" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = '#ffffff'; pStroke = shiftHex(acc, -22); pStrokeW = 0.9; sFill = 'rgba(255,255,255,0.72)'; aFill = acc; aStroke = acc;
          break;
        case 'glass':
          containerFill = dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.58)';
          containerStroke = dark ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.9)';
          containerStrokeW = 1.8;
          backLayer = `<circle cx="18" cy="18" r="14" fill="${acc}" fill-opacity="0.45"/><circle cx="48" cy="46" r="13" fill="${acc2}" fill-opacity="0.42"/>`;
          frameExtra = `<path d="M6 26 L38 4 L52 4 L12 36 Z" fill="#ffffff" fill-opacity="0.18" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = dark ? 'rgba(255,255,255,0.88)' : acc; pStroke = dark ? acc : '#ffffff'; pStrokeW = 1.2;
          sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'neumorphic':
          containerFill = srf; containerStroke = shiftHex(srf, -26); containerStrokeW = 1.4;
          backLayer = geom ? `<g transform="translate(-2 -2)" opacity="0.7">${shapeTagEnd(`fill="${shiftHex(srf, 24)}"`)}</g><g transform="translate(2.5 3)" opacity="0.55">${shapeTagEnd(`fill="${shiftHex(srf, -42)}"`)}</g>` : '';
          pFill = acc; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'metallic':
          containerFill = `url(#${uid}_metal)`; containerStroke = '#475569'; containerStrokeW = 2;
          pFill = '#1e293b'; pStroke = '#e2e8f0'; pStrokeW = 1; sFill = acc; aFill = '#ffffff'; aStroke = '#0f172a';
          break;
        case 'anodized':
          containerFill = srf; containerStroke = '#555c6b'; containerStrokeW = 2;
          frameExtra = `<rect x="8" y="8" width="48" height="48" rx="10" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1"/>`;
          pFill = acc2; sFill = acc; aFill = acc; aStroke = acc;
          break;
        case 'acrylic':
          containerFill = srf; containerStroke = acc2; containerStrokeW = 2.2;
          filterAttr = `filter="url(#${uid}_soft)"`;
          backLayer = `<g transform="translate(-2 -2)" opacity="0.45">${renderSubjectLayer(sub.primary, acc2, 'none', 0)}</g>`;
          pFill = acc; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'ceramic':
          containerFill = `url(#${uid}_rad)`; containerStroke = '#ffffff'; containerStrokeW = 2.4;
          frameExtra = `<ellipse cx="24" cy="17" rx="12" ry="6" fill="url(#${uid}_gloss)" transform="rotate(-18 24 17)"/>`;
          pFill = '#ffffff'; sFill = 'rgba(255,255,255,0.75)'; aFill = acc2; aStroke = acc2;
          break;
        case 'voxel':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.8;
          backLayer = `<polygon points="8,16 32,4 56,16 56,48 32,60 8,48" fill="${shiftHex(acc, -30)}" fill-opacity="0.24"/>`
            + `<polygon points="8,16 32,4 56,16 32,28" fill="${acc}" fill-opacity="0.32"/>`;
          pFill = acc; pStroke = '#0b1020'; pStrokeW = 1.5; sFill = acc2; sStroke = '#0b1020'; sStrokeW = 1.2; aFill = '#ffffff'; aStroke = '#0b1020';
          break;
        case 'origami':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.6;
          patternOverlay = `<polygon points="0,0 64,64 0,64" fill="${acc2}" fill-opacity="0.2" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = acc; sFill = acc2; aFill = accContrast; aStroke = accContrast;
          break;
        case 'pixel':
        case 'pixel-shaded':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = bg; containerStroke = acc; containerStrokeW = 3;
          patternOverlay = tr === 'pixel-shaded'
            ? `<rect x="7" y="7" width="50" height="50" fill="none" stroke="${acc2}" stroke-opacity="0.45" stroke-width="2"/>`
            : '';
          pFill = acc; pStroke = bg; pStrokeW = 1; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'mac1bit':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = '#ffffff'; containerStroke = '#000000'; containerStrokeW = 3;
          backLayer = geom ? `<g transform="translate(3 3)">${shapeTagEnd('fill="#000000"')}</g>` : '';
          pFill = '#000000'; sFill = '#ffffff'; sStroke = '#000000'; sStrokeW = 2; aFill = '#000000'; aStroke = '#000000';
          break;
        case 'win95':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = '#c0c0c0'; containerStroke = '#808080'; containerStrokeW = 1;
          frameExtra = `<path d="M5 59 L5 5 L59 5" fill="none" stroke="#ffffff" stroke-width="2.5"/><path d="M59 5 L59 59 L5 59" fill="none" stroke="#404040" stroke-width="2.5"/>`;
          pFill = acc; pStroke = '#000000'; pStrokeW = 1.4; sFill = acc2; sStroke = '#000000'; sStrokeW = 1; aFill = '#ffff00'; aStroke = '#000000';
          break;
        case 'gameboy':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = '#9bbc0f'; containerStroke = '#0f380f'; containerStrokeW = 3.2;
          pFill = '#0f380f'; sFill = '#306230'; aFill = '#8bac0f'; aStroke = '#0f380f';
          break;
        case 'crt':
          containerFill = '#041208'; containerStroke = acc; containerStrokeW = 2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          filterAttr = `filter="url(#${uid}_glow)"`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2.2; sFill = 'none'; sStroke = acc2; sStrokeW = 1.7; aFill = acc; aStroke = acc2;
          break;
        case 'synthwave':
          containerFill = bg; containerStroke = acc; containerStrokeW = 2.2;
          patternOverlay = geom ? `<g clip-path="url(#${uid}_clip)"><rect x="0" y="34" width="64" height="30" fill="${acc}" fill-opacity="0.18"/><path d="M0 40 L64 40 M0 48 L64 48 M0 56 L64 56 M16 34 L2 64 M32 34 L32 64 M48 34 L62 64" stroke="${acc2}" stroke-opacity="0.45" stroke-width="0.9"/><rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)"/></g>` : '';
          filterAttr = `filter="url(#${uid}_glow)"`;
          pFill = `url(#${uid}_g2)`; pStroke = '#ffffff'; pStrokeW = 1; sFill = acc2; aFill = '#fffb96'; aStroke = '#fffb96';
          break;
        case 'vaporwave':
          containerFill = `url(#${uid}_holo)`; containerStroke = acc2; containerStrokeW = 2;
          patternOverlay = geom ? `<g clip-path="url(#${uid}_clip)"><path d="M0 38 L64 38 M0 44 L64 44 M0 50 L64 50" stroke="${bg}" stroke-width="2"/></g>` : '';
          pFill = bg; pStroke = '#ffffff'; pStrokeW = 1.2; sFill = '#05ffa1'; aFill = '#fffb96'; aStroke = '#fffb96';
          break;
        case 'memphis':
          containerFill = srf; containerStroke = '#000000'; containerStrokeW = 2.6;
          backLayer = geom ? `<g transform="translate(3 3)">${shapeTagEnd(`fill="${acc2}"`)}</g>` : '';
          frameExtra = `<circle cx="14" cy="14" r="3" fill="${acc2}"/><path d="M46 13 L50 17 L54 13" fill="none" stroke="${acc}" stroke-width="2"/>`;
          pFill = acc; pStroke = '#000000'; pStrokeW = 1.6; sFill = acc2; sStroke = '#000000'; sStrokeW = 1.4; aFill = '#fff4a3'; aStroke = '#000000';
          break;
        case 'atomic':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2.4;
          frameExtra = `<ellipse cx="32" cy="32" rx="22" ry="9" fill="none" stroke="${acc2}" stroke-opacity="0.4" stroke-width="1.2" transform="rotate(-24 32 32)"/>`;
          pFill = acc; pStroke = bdr; pStrokeW = 1.3; sFill = acc2; aFill = srf; aStroke = bdr;
          break;
        case 'halftone':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2.4;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = bdr; pStrokeW = 1.5; sFill = acc2; sStroke = bdr; sStrokeW = 1.3; aFill = '#ffffff'; aStroke = bdr;
          break;
        case 'watercolor':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.2;
          backLayer = `<circle cx="24" cy="24" r="18" fill="${acc}" fill-opacity="0.22"/><circle cx="42" cy="40" r="16" fill="${acc2}" fill-opacity="0.24"/>`;
          pFill = acc; pStroke = shiftHex(acc, -40); pStrokeW = 1.4; sFill = acc2; sStroke = shiftHex(acc2, -30); sStrokeW = 1.2; aFill = '#ffffff'; aStroke = shiftHex(acc, -30);
          break;
        case 'chalk':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.8; containerDash = '5 2';
          pFill = 'none'; pStroke = acc; pStrokeW = 2.4; sFill = 'none'; sStroke = acc2; sStrokeW = 2; aFill = acc2; aStroke = acc;
          break;
        case 'gouache':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.6;
          patternOverlay = `<circle cx="18" cy="48" r="14" fill="${acc2}" fill-opacity="0.22" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = acc; pStroke = shiftHex(acc, -20); pStrokeW = 2; sFill = acc2; aFill = '#fff8ee'; aStroke = '#fff8ee';
          break;
        case 'stained':
          containerFill = srf; containerStroke = '#0a080c'; containerStrokeW = 3;
          frameExtra = `<path d="M4 32 L60 32 M32 4 L32 60" stroke="#0a080c" stroke-width="1.4" opacity="0.55" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = acc; pStroke = '#0a080c'; pStrokeW = 2.2; sFill = acc2; sStroke = '#0a080c'; sStrokeW = 2; aFill = '#fef08a'; aStroke = '#0a080c';
          break;
        case 'sumie':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.3;
          frameExtra = `<rect x="44" y="44" width="8" height="8" rx="1" fill="${acc2}"/>`;
          pFill = acc; pStroke = acc; pStrokeW = 1.6; sFill = 'none'; sStroke = acc; sStrokeW = 2.4; aFill = acc2; aStroke = acc2;
          break;
        case 'artdeco':
          containerFill = srf; containerStroke = acc; containerStrokeW = 2;
          frameExtra = `<polygon points="32,9 55,32 32,55 9,32" fill="none" stroke="${acc2}" stroke-width="0.9" opacity="0.8"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2; sFill = acc2; sStroke = acc; sStrokeW = 1; aFill = acc; aStroke = acc2;
          break;
        case 'nouveau':
        case 'double-ring':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.8;
          frameExtra = hasContainer && spec.shape === 'circle'
            ? `<circle cx="32" cy="32" r="24" fill="none" stroke="${acc}" stroke-width="1.1"/>`
            : `<rect x="9" y="9" width="46" height="46" rx="10" fill="none" stroke="${acc}" stroke-width="1.1"/>`;
          pFill = acc; pStroke = bdr; pStrokeW = 1.2; sFill = acc2; aFill = srf; aStroke = acc;
          break;
        case 'collage':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          backLayer = `<rect x="10" y="6" width="44" height="52" rx="3" fill="${acc2}" fill-opacity="0.28" transform="rotate(-5 32 32)"/>`;
          pFill = acc; pStroke = bdr; pStrokeW = 1.6; sFill = acc2; aFill = '#ffffff'; aStroke = bdr;
          break;
        case 'neobrutal':
          containerFill = acc; containerStroke = '#000000'; containerStrokeW = 3;
          backLayer = geom ? `<g transform="translate(3.5 3.5)">${shapeTagEnd('fill="#000000"')}</g>` : '';
          pFill = '#ffffff'; pStroke = '#000000'; pStrokeW = 2.4; sFill = acc2; sStroke = '#000000'; sStrokeW = 2; aFill = '#000000'; aStroke = '#000000';
          break;
        case 'comic':
          containerFill = acc2; containerStroke = '#111111'; containerStrokeW = 3;
          backLayer = geom ? `<g transform="translate(3 3)">${shapeTagEnd('fill="#111111"')}</g>` : '';
          pFill = acc; pStroke = '#111111'; pStrokeW = 2.4; sFill = '#ffffff'; sStroke = '#111111'; sStrokeW = 2; aFill = '#fde047'; aStroke = '#111111';
          break;
        case 'sticker':
          containerFill = acc; containerStroke = '#ffffff'; containerStrokeW = 4;
          backLayer = geom ? `<g transform="translate(0 2.5)" opacity="0.22">${shapeTagEnd('fill="#000000"')}</g>` : '';
          pFill = '#ffffff'; pStroke = shiftHex(acc, -30); pStrokeW = 1; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'stencil':
          containerFill = srf; containerStroke = acc; containerStrokeW = 2.6;
          pFill = acc; pStroke = 'none'; sFill = srf; sStroke = acc; sStrokeW = 1.6; aFill = acc2; aStroke = acc2;
          frameExtra = `<line x1="12" y1="32" x2="52" y2="32" stroke="${srf}" stroke-width="1.8" opacity="0.65"/>`;
          break;
        case 'xerox':
          containerFill = srf; containerStroke = '#000000'; containerStrokeW = 2.8;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          transformWrapOpen = `<g transform="rotate(-4 32 32)">`; transformWrapClose = `</g>`;
          pFill = '#000000'; sFill = acc2; aFill = '#ffffff'; aStroke = '#000000';
          break;
        case 'neon':
          containerFill = bg; containerStroke = acc; containerStrokeW = 2;
          filterAttr = `filter="url(#${uid}_glow)"`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2.3; sFill = 'none'; sStroke = acc2; sStrokeW = 2; aFill = '#ffffff'; aStroke = acc2; aStrokeW = 1.8;
          break;
        case 'holo':
          containerFill = `url(#${uid}_holo)`; containerStroke = '#ffffff'; containerStrokeW = 1.6;
          frameExtra = `<path d="M8 22 L40 4 L52 4 L10 34 Z" fill="#ffffff" fill-opacity="0.28" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = '#ffffff'; pStroke = 'rgba(0,0,0,0.22)'; pStrokeW = 1; sFill = 'rgba(255,255,255,0.82)'; aFill = bg; aStroke = '#ffffff';
          break;
        case 'hud':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.3;
          frameExtra = `<path d="M8 17 L8 8 L17 8 M47 8 L56 8 L56 17 M8 47 L8 56 L17 56 M47 56 L56 56 L56 47" fill="none" stroke="${acc}" stroke-width="2.2"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2; sFill = 'none'; sStroke = acc2; sStrokeW = 1.8; aFill = acc2; aStroke = acc2;
          break;
        case 'plasma':
          containerFill = `url(#${uid}_rad)`; containerStroke = acc2; containerStrokeW = 1.8;
          filterAttr = `filter="url(#${uid}_glow)"`;
          pFill = '#ffffff'; pStroke = acc2; pStrokeW = 1.2; sFill = acc; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'stitched':
          containerFill = acc; containerStroke = bdr; containerStrokeW = 2;
          frameExtra = geom ? `${containerGeometry(spec.shape, 8)} fill="none" stroke="${acc2}" stroke-width="1.6" stroke-dasharray="3 2.5"/>` : '';
          pFill = '#fffdf7'; sFill = acc2; aFill = '#fffdf7'; aStroke = '#fffdf7';
          break;
        case 'wax':
          containerFill = acc; containerStroke = shiftHex(acc, -30); containerStrokeW = 2.6;
          frameExtra = `<circle cx="32" cy="32" r="22" fill="none" stroke="${shiftHex(acc, 38)}" stroke-width="1.5"/>`;
          pFill = shiftHex(acc, 42); pStroke = shiftHex(acc, -25); pStrokeW = 1; sFill = acc2; aFill = '#fff7e6'; aStroke = acc2;
          break;
        case 'topo':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.8;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = srf; pStrokeW = 1.2; sFill = acc2; aFill = '#ffffff'; aStroke = '#ffffff';
          break;
        case 'kawaii':
          containerFill = srf; containerStroke = acc; containerStrokeW = 2.6;
          frameExtra = `<circle cx="15" cy="40" r="3.4" fill="${acc}" fill-opacity="0.38"/><circle cx="49" cy="40" r="3.4" fill="${acc}" fill-opacity="0.38"/><circle cx="16" cy="16" r="2.2" fill="#ffffff"/>`;
          pFill = acc; pStroke = txt; pStrokeW = 1.6; sFill = acc2; sStroke = txt; sStrokeW = 1.2; aFill = '#ffffff'; aStroke = txt;
          break;
        case 'enamel':
          containerFill = srf; containerStroke = acc; containerStrokeW = 3;
          pFill = acc; pStroke = '#1f1f1f'; pStrokeW = 1.5; sFill = acc2; sStroke = '#1f1f1f'; sStrokeW = 1.3; aFill = '#ffffff'; aStroke = '#1f1f1f';
          frameExtra = `<path d="M10 18 L24 8" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.7"/>`;
          break;
        case 'opart':
          containerFill = '#ffffff'; containerStroke = '#000000'; containerStrokeW = 2.6;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = '#000000'; sFill = '#ffffff'; sStroke = '#000000'; sStrokeW = 2; aFill = '#000000'; aStroke = '#000000';
          break;
        case 'glitch':
          containerFill = bg; containerStroke = acc2; containerStrokeW = 1.8;
          backLayer = `<g transform="translate(-2.4 0)" opacity="0.82">${renderSubjectLayer(sub.primary, 'none', acc2, 2.2)}</g>`
            + `<g transform="translate(2.4 0)" opacity="0.82">${renderSubjectLayer(sub.primary, 'none', acc, 2.2)}</g>`;
          pFill = 'none'; pStroke = '#ffffff'; pStrokeW = 2.1; sFill = 'none'; sStroke = acc2; sStrokeW = 1.8; aFill = '#ffffff'; aStroke = acc;
          break;
        case 'embossed-foil':
          containerFill = srf; containerStroke = acc; containerStrokeW = 2;
          frameExtra = geom ? `${containerGeometry(spec.shape, 8)} fill="none" stroke="${acc2}" stroke-width="0.9" opacity="0.85"/>` : '';
          patternOverlay = `<path d="M8 22 L40 4 L50 4 L12 34 Z" fill="${acc2}" fill-opacity="0.16" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = `url(#${uid}_brass)`; pStroke = acc2; pStrokeW = 1.1; sFill = acc; sStroke = acc2; sStrokeW = 0.8; aFill = acc2; aStroke = acc;
          break;
        case 'letterpress':
          containerFill = srf; containerStroke = shiftHex(srf, -28); containerStrokeW = 1.8;
          frameExtra = geom ? `<g transform="translate(-1 -1)" opacity="0.45">${shapeTagEnd(`fill="none" stroke="${shiftHex(srf, -52)}" stroke-width="1.4"`)}</g><g transform="translate(1 1)" opacity="0.65">${shapeTagEnd('fill="none" stroke="#ffffff" stroke-width="1.2"')}</g>` : '';
          pFill = shiftHex(acc, -18); pStroke = shiftHex(srf, -44); pStrokeW = 1; sFill = acc2; sStroke = 'none'; aFill = bg; aStroke = shiftHex(acc, -30);
          break;
        case 'mosaic-tile':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2.2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = '#111827'; pStrokeW = 1.8; sFill = acc2; sStroke = '#111827'; sStrokeW = 1.4; aFill = '#ffffff'; aStroke = '#111827';
          break;
        case 'engraved-coin':
          containerFill = `url(#${uid}_brass)`; containerStroke = bdr; containerStrokeW = 2.2;
          frameExtra = `<circle cx="32" cy="32" r="24" fill="none" stroke="${shiftHex(acc, -35)}" stroke-width="1.8" stroke-dasharray="2 2"/><circle cx="32" cy="32" r="20.5" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="0.9"/>`;
          pFill = shiftHex(acc, -28); pStroke = '#fef3c7'; pStrokeW = 1.1; sFill = acc2; sStroke = shiftHex(acc, -36); sStrokeW = 0.8; aFill = '#fef3c7'; aStroke = shiftHex(acc, -32);
          break;
        case 'radar':
          containerFill = bg; containerStroke = acc; containerStrokeW = 2;
          filterAttr = `filter="url(#${uid}_glow)"`;
          frameExtra = `<g ${geom ? `clip-path="url(#${uid}_clip)"` : ''}><circle cx="32" cy="32" r="20" fill="none" stroke="${acc}" stroke-opacity="0.32" stroke-width="0.9"/><circle cx="32" cy="32" r="11" fill="none" stroke="${acc}" stroke-opacity="0.32" stroke-width="0.9"/><path d="M32 6 L32 58 M6 32 L58 32" stroke="${acc}" stroke-opacity="0.25" stroke-width="0.8"/><path d="M32 32 L56 16 A28 28 0 0 1 58 32 Z" fill="${acc}" fill-opacity="0.22"/></g>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2; sFill = 'none'; sStroke = acc2; sStrokeW = 1.6; aFill = acc2; aStroke = acc2;
          break;
        case 'xray':
          containerFill = bg; containerStroke = acc; containerStrokeW = 1.8;
          filterAttr = `filter="url(#${uid}_glow)"`;
          patternOverlay = geom ? `<g clip-path="url(#${uid}_clip)"><path d="M0 16 L64 16 M0 32 L64 32 M0 48 L64 48" stroke="${acc}" stroke-opacity="0.16" stroke-width="0.8"/></g>` : '';
          pFill = 'rgba(186,230,253,0.22)'; pStroke = acc; pStrokeW = 1.9; sFill = 'rgba(255,255,255,0.18)'; sStroke = acc2; sStrokeW = 1.5; aFill = '#e0f2fe'; aStroke = acc;
          break;
        case 'thermal':
          containerFill = `url(#${uid}_thermal)`; containerStroke = bdr; containerStrokeW = 2;
          pFill = '#fef9c3'; pStroke = '#7c2d12'; pStrokeW = 1.4; sFill = '#facc15'; sStroke = '#9333ea'; sStrokeW = 1; aFill = '#ffffff'; aStroke = '#ef4444';
          break;
        case 'terrazzo':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = txt; pStrokeW = 1.3; sFill = acc2; sStroke = txt; sStrokeW = 1; aFill = '#ffffff'; aStroke = txt;
          break;
        case 'riso-misreg':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          backLayer = `<g transform="translate(-2.4 -1.4)" opacity="0.58">${renderSubjectLayer(sub.primary, acc2, 'none', 0)}</g>`
            + `<g transform="translate(2.4 1.4)" opacity="0.58">${renderSubjectLayer(sub.primary, acc, 'none', 0)}</g>`;
          pFill = 'none'; pStroke = txt; pStrokeW = 2.2; sFill = acc2; sStroke = txt; sStrokeW = 1.2; aFill = acc; aStroke = txt;
          break;
        case 'led-matrix':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = bg; containerStroke = bdr; containerStrokeW = 2.2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          filterAttr = `filter="url(#${uid}_glow)"`;
          pFill = acc; pStroke = acc2; pStrokeW = 1; sFill = acc2; aFill = '#ffffff'; aStroke = acc;
          break;
        case 'carbon':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          frameExtra = geom ? `${containerGeometry(spec.shape, 8)} fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="0.9"/>` : '';
          pFill = acc; pStroke = '#09090b'; pStrokeW = 1.3; sFill = acc2; aFill = '#ffffff'; aStroke = '#09090b';
          break;
        case 'brass':
          containerFill = `url(#${uid}_brass)`; containerStroke = bdr; containerStrokeW = 2.2;
          frameExtra = `<path d="M8 20 L38 4 L48 4 L12 32 Z" fill="#ffffff" fill-opacity="0.22" ${geom ? `clip-path="url(#${uid}_clip)"` : ''}/>`;
          pFill = bg; pStroke = '#fef3c7'; pStrokeW = 1.1; sFill = acc; sStroke = bg; sStrokeW = 0.8; aFill = '#fef3c7'; aStroke = bg;
          break;
        case 'mesh':
          containerFill = bg; containerStroke = bdr; containerStrokeW = 1.6;
          patternOverlay = geom ? `<g clip-path="url(#${uid}_clip)"><circle cx="16" cy="18" r="24" fill="${acc}" fill-opacity="0.78"/><circle cx="48" cy="46" r="24" fill="${acc2}" fill-opacity="0.76"/><circle cx="46" cy="16" r="18" fill="${shiftHex(acc, 45)}" fill-opacity="0.5"/></g>` : '';
          pFill = '#ffffff'; pStroke = 'rgba(0,0,0,0.14)'; pStrokeW = 1; sFill = 'rgba(255,255,255,0.82)'; aFill = bg; aStroke = '#ffffff';
          break;
        case 'postmark':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 1.8; containerDash = '3 2';
          frameExtra = `<circle cx="32" cy="32" r="23" fill="none" stroke="${acc}" stroke-width="1.3" stroke-opacity="0.75"/><path d="M36 22 Q44 19 52 22 M36 28 Q44 25 52 28 M36 34 Q44 31 52 34" fill="none" stroke="${acc2}" stroke-opacity="0.55" stroke-width="1.1"/>`;
          pFill = 'none'; pStroke = acc; pStrokeW = 2.1; sFill = acc2; sStroke = acc; sStrokeW = 1; aFill = acc; aStroke = acc;
          break;
        case 'stacked-3d':
          containerFill = srf; containerStroke = bdr; containerStrokeW = 2;
          backLayer = geom ? `<g transform="translate(4 4)" opacity="0.5">${shapeTagEnd(`fill="${acc2}" stroke="${bdr}" stroke-width="1.2"`)}</g><g transform="translate(2 2)" opacity="0.82">${shapeTagEnd(`fill="${acc}" stroke="${bdr}" stroke-width="1.2"`)}</g>` : '';
          pFill = acc; pStroke = txt; pStrokeW = 1.1; sFill = acc2; aFill = '#ffffff'; aStroke = txt;
          break;
        case 'dither':
          shapeRendering = 'shape-rendering="crispEdges"';
          containerFill = bg; containerStroke = acc; containerStrokeW = 2.4;
          patternOverlay = geom ? `<rect x="0" y="0" width="64" height="64" fill="url(#${uid}_pat)" clip-path="url(#${uid}_clip)"/>` : '';
          pFill = acc; pStroke = bg; pStrokeW = 1.4; sFill = acc2; sStroke = bg; sStrokeW = 1; aFill = '#ffffff'; aStroke = bg;
          break;
      }

      const containerMarkup = geom
        ? shapeTagEnd(`fill="${containerFill}" stroke="${containerStroke}" stroke-width="${containerStrokeW}"${containerDash ? ` stroke-dasharray="${containerDash}"` : ''}`)
        : '';

      const iconScale = hasContainer ? 'transform="translate(32 32) scale(0.72) translate(-32 -32)"' : '';
      const subjectMarkup = `<g ${iconScale} ${filterAttr}>`
        + renderSubjectLayer(sub.primary, pFill, pStroke, pStrokeW)
        + renderSubjectLayer(sub.secondary, sFill, sStroke, sStrokeW)
        + renderSubjectLayer(sub.accent, aFill, aStroke, aStrokeW)
        + `</g>`;

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" ${shapeRendering} role="img" aria-label="${escapeHtml(preset.name)} ${escapeHtml(sub.label)} icon">`
        + `<defs>${defs.join('')}</defs>`
        + `${transformWrapOpen}${backLayer}${containerMarkup}${patternOverlay}${subjectMarkup}${frameExtra}${transformWrapClose}`
        + `</svg>`;
    }

    /* ========================================================================
       STATE & DOM REFS
       ======================================================================== */
    let currentIndex = 0;
    let activeSubject = PRESETS[0].subject;
    let hasRenderedInitial = false;
    let activeGalleryCat = 'All';
    let galleryPage = 0;
    let autoFit = true;
    let platformView = 'both';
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
    const isMobileViewport = () => mobileMediaQuery.matches;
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

    /* ========================================================================
       SHEET RENDERING (HERO, OPTICAL SIZES, SUBJECTS, DESKTOP & MOBILE)
       ======================================================================== */
    function getContextSubjects(primaryKey) {
      const rest = SUBJECT_KEYS.filter(k => k !== primaryKey);
      return [primaryKey, ...rest];
    }

    function renderPlatformShowcase(p, subjectKey) {
      const pool = getContextSubjects(subjectKey);
      const desktopLauncher = pool.slice(0, 4);
      const desktopDock = pool.slice(0, 5);
      const desktopRail = pool.slice(0, 4);
      const mobileGrid = pool.slice(0, 8);
      const mobileDock = pool.slice(0, 4);

      return `<div class="gd-panel gd-platforms">
        <div class="gd-platforms-head">
          <h2>Desktop &amp; Mobile Icon Context</h2>
          <div class="gd-view-toggle" role="group" aria-label="Platform preview mode">
            <button type="button" class="gd-view-btn ${platformView === 'both' ? 'active' : ''}" data-view="both">Both</button>
            <button type="button" class="gd-view-btn ${platformView === 'desktop' ? 'active' : ''}" data-view="desktop">Desktop</button>
            <button type="button" class="gd-view-btn ${platformView === 'mobile' ? 'active' : ''}" data-view="mobile">Mobile</button>
          </div>
        </div>
        <div class="gd-platform-grid mode-${escapeHtml(platformView)}">
          <div class="gd-plat-card is-desktop">
            <div class="gd-plat-meta"><strong>Desktop App · Toolbar, Rail &amp; Dock</strong><span>1280px</span></div>
            <div class="ic-desk-frame">
              <div class="ic-desk-bar">
                <span class="ic-desk-dots"><i></i><i></i><i></i></span>
                <span class="ic-desk-title">${escapeHtml(p.name)} — Icon Suite</span>
                <span>${escapeHtml(p.code)}</span>
              </div>
              <div class="ic-desk-toolbar">
                <div class="ic-desk-tools">
                  ${pool.slice(0, 3).map((sk, i) => `<span class="ic-tool-btn">${renderIconSvg(p, sk, 18, `dtool${i}`)}<span>${escapeHtml(SUBJECTS[sk].label)}</span></span>`).join('')}
                </div>
                <span style="font-family:var(--d-font-mono);font-size:9px;color:var(--d-muted);">20px TOOLBAR</span>
              </div>
              <div class="ic-desk-body">
                <aside class="ic-desk-rail">
                  ${desktopRail.map((sk, i) => `<div class="ic-rail-item ${i === 0 ? 'on' : ''}">${renderIconSvg(p, sk, 16, `drail${i}`)}<span>${escapeHtml(SUBJECTS[sk].label)}</span></div>`).join('')}
                </aside>
                <div class="ic-desk-canvas">
                  <div class="ic-desk-launcher">
                    ${desktopLauncher.map((sk, i) => `<div class="ic-desk-app ${i === 0 ? 'is-featured' : ''}">${renderIconSvg(p, sk, 44, `dgrid${i}`)}<span>${escapeHtml(SUBJECTS[sk].label)}</span></div>`).join('')}
                  </div>
                  <div class="ic-desk-dock-wrap">
                    <div class="ic-desk-dock">
                      ${desktopDock.map((sk, i) => `<div class="ic-dock-item">${renderIconSvg(p, sk, 30, `ddock${i}`)}<span class="ic-dock-dot ${i === 0 || i === 2 ? '' : 'off'}"></span></div>`).join('')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="gd-plat-note">Desktop shell showing 16px rail icons, 18–20px toolbar buttons, 44px launcher tiles, and a 30–32px bottom dock.</div>
          </div>

          <div class="gd-plat-card is-mobile">
            <div class="gd-plat-meta"><strong>Mobile App · Home Screen &amp; Dock</strong><span>390px</span></div>
            <div class="ic-mob-frame">
              <div class="ic-mob-status"><span>9:41</span><span class="ic-mob-notch"></span><span>5G</span></div>
              <div class="ic-mob-screen">
                <div class="ic-mob-grid">
                  ${mobileGrid.map((sk, i) => `<div class="ic-mob-tile"><span class="ic-mob-icon-wrap">${renderIconSvg(p, sk, 42, `mgrid${i}`)}${i === 0 ? '<span class="ic-mob-badge">3</span>' : ''}</span><span class="ic-mob-label">${escapeHtml(SUBJECTS[sk].label)}</span></div>`).join('')}
                </div>
                <div class="ic-mob-dots"><i class="on"></i><i></i><i></i></div>
              </div>
              <div class="ic-mob-dock">
                ${mobileDock.map((sk, i) => renderIconSvg(p, sk, 34, `mdock${i}`)).join('')}
              </div>
            </div>
            <div class="gd-plat-note">Handheld launcher with 4×2 app icon grid, notification badge on the featured subject, and 4-icon bottom dock.</div>
          </div>
        </div>
      </div>`;
    }

    function renderHeroSection(p, subjectKey) {
      const sub = SUBJECTS[subjectKey] || SUBJECTS.camera;
      const sizes = [64, 48, 32, 24, 16];
      return `<div class="gd-panel ic-hero-panel">
        <div class="ic-hero-left">
          <div class="ic-hero-stage" id="ic-hero-stage">
            ${renderIconSvg(p, subjectKey, 164, 'hero')}
          </div>
          <div class="ic-hero-actions">
            <span class="ic-compare-pill" title="Raw base wireframe vs styled icon">${renderWireframeIconSvg(subjectKey, 16, 'currentColor')}<span>Base → Styled</span></span>
            <button type="button" class="ic-svg-dl" id="btn-download-svg" title="Download styled icon as SVG">⬇ SVG</button>
          </div>
        </div>
        <div class="ic-hero-right">
          <div>
            <div class="ic-sub-head"><span>Optical Size Scale</span><strong>${escapeHtml(sub.label)} · ${escapeHtml(sub.topic)}</strong></div>
            <div class="ic-sizes-row">
              ${sizes.map(sz => `<div class="ic-size-item">${renderIconSvg(p, subjectKey, sz, `sz${sz}`)}<span>${sz}px</span></div>`).join('')}
            </div>
          </div>
          <div>
            <div class="ic-sub-head"><span>Switch Subject / Topic (${SUBJECT_KEYS.length})</span><span>Default: ${escapeHtml(SUBJECTS[p.subject].label)}</span></div>
            <div class="ic-subjects-grid">
              ${SUBJECT_KEYS.map(sk => `<button type="button" class="ic-subj-btn ${sk === subjectKey ? 'active' : ''} ${sk === p.subject ? 'is-default' : ''}" data-subj="${escapeHtml(sk)}" title="${escapeHtml(SUBJECTS[sk].topic)}">${escapeHtml(SUBJECTS[sk].label)}</button>`).join('')}
            </div>
          </div>
          <div class="ic-specs-strip">
            <div class="ic-spec-box"><span>Container</span><strong>${escapeHtml(p.iconSpec.shape)}</strong></div>
            <div class="ic-spec-box"><span>Treatment</span><strong>${escapeHtml(p.iconSpec.treatment)}</strong></div>
            <div class="ic-spec-box"><span>Stroke</span><strong>${escapeHtml(p.iconSpec.strokeWidth)}px</strong></div>
            <div class="ic-spec-box"><span>Finish</span><strong>${escapeHtml(p.iconSpec.finish)}</strong></div>
          </div>
        </div>
      </div>`;
    }

    function renderSheet(p, subjectKey = activeSubject) {
      const t = p.theme;
      const siblings = PRESETS.filter(x => x.category === p.category);
      return `<div class="gd-sheet">
        <div class="gd-kicker">${escapeHtml(p.code)} · ${escapeHtml(p.category)} · ${escapeHtml(p.look)}</div>
        <h1 class="gd-title">${escapeHtml(p.name)}</h1>
        <p class="gd-desc">${escapeHtml(p.desc)}</p>
        ${renderHeroSection(p, subjectKey)}
        ${renderPlatformShowcase(p, subjectKey)}
        <div class="gd-grid">
          <div class="gd-panel"><h2>Color Palette</h2><div class="gd-swatches">${COLOR_TOKENS.map(tok => {
            const val = t[tok.key];
            const hex = toHexColor(val);
            const fg = getContrastText(val);
            return `<label class="gd-sw" data-token="${escapeHtml(tok.key)}" style="background:${escapeHtml(val)};color:${fg}" title="Click to pick ${escapeHtml(tok.label)} color (${escapeHtml(val)})"><input type="color" class="gd-sw-input" data-token="${escapeHtml(tok.key)}" value="${escapeHtml(hex)}" aria-label="Edit ${escapeHtml(tok.label)} color" /><span class="gd-sw-name">${escapeHtml(tok.label)}</span><span class="gd-sw-hex">${escapeHtml(val)}</span></label>`;
          }).join('')}</div></div>
          <div class="gd-panel"><h2>Typography &amp; Icon Geometry</h2>
            <div class="gd-type-head">${escapeHtml(p.name.split(' ')[0])} Aa</div>
            <div class="gd-type-body">Paired with labels under mobile launcher grids, desktop toolbars, and dock tooltips.</div>
            <div class="ic-geom-notes">
              <div class="ic-geom-row"><span>ViewBox</span><b>0 0 64 64</b></div>
              <div class="ic-geom-row"><span>Radius</span><b>${escapeHtml(p.iconSpec.badgeRadius)}</b></div>
              <div class="ic-geom-row"><span>Dash</span><b>${escapeHtml(p.iconSpec.strokeDash)}</b></div>
              <div class="ic-geom-row"><span>Gloss</span><b>${p.iconSpec.gloss ? 'On' : 'Off'}</b></div>
            </div>
          </div>
        </div>
        <div class="gd-related gd-panel"><h2>More in ${escapeHtml(p.category)}</h2><div class="gd-pills">${siblings.map(s =>
          `<button type="button" class="gd-pill ${s.id === p.id ? 'cur' : ''}" data-idx="${s.id - 1}">${escapeHtml(s.name)}</button>`).join('')}</div></div>
      </div>`;
    }

    function bindSheetEvents(p) {
      contentEl.querySelectorAll('.gd-sw-input').forEach(inp => inp.addEventListener('input', e => updateActivePresetColor(inp.dataset.token, e.target.value)));
      contentEl.querySelectorAll('.gd-pill').forEach(b => b.addEventListener('click', () => renderPreset(Number(b.dataset.idx))));
      contentEl.querySelectorAll('.ic-subj-btn').forEach(b => b.addEventListener('click', () => {
        activeSubject = b.dataset.subj;
        renderCurrentSheetContent();
      }));
      contentEl.querySelectorAll('.gd-view-btn').forEach(b => b.addEventListener('click', () => {
        platformView = b.dataset.view || 'both';
        const grid = contentEl.querySelector('.gd-platform-grid');
        if (grid) grid.className = `gd-platform-grid mode-${platformView}`;
        contentEl.querySelectorAll('.gd-view-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.view === platformView));
        scheduleFit();
      }));
      const dlSvgBtn = document.getElementById('btn-download-svg');
      if (dlSvgBtn) {
        dlSvgBtn.addEventListener('click', () => {
          const svgCode = renderIconSvg(p, activeSubject, 256, 'export');
          const fname = `${slugify(p.name)}-${activeSubject}.svg`;
          downloadBlobFile(fname, new Blob([svgCode], { type: 'image/svg+xml;charset=utf-8' }), `Downloaded ${fname}`);
        });
      }
    }

    function renderCurrentSheetContent() {
      const p = PRESETS[currentIndex];
      contentEl.innerHTML = renderSheet(p, activeSubject);
      bindSheetEvents(p);
      scheduleFit();
    }

    /* ========================================================================
       AUTO-FIT ENGINE & NAVIGATION
       ======================================================================== */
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
      const designW = Math.max(availW, 1120);
      Object.assign(contentEl.style, { position: 'absolute', top: '0', left: '50%', width: `${designW}px`, transform: 'translateX(-50%) scale(1)' });
      const naturalH = Math.max(1, contentEl.scrollHeight);
      const scale = Math.min(availW / designW, availH / naturalH, 1.35);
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
      if (undoBtn) { undoBtn.disabled = isEmpty; undoBtn.title = title; }
      if (mobileUndoBtn) { mobileUndoBtn.disabled = isEmpty; mobileUndoBtn.title = title; }
    }
    function undoLastView() { if (viewHistory.length) renderPreset(viewHistory.pop(), false); }

    function renderPreset(index, recordHistory = true, keepSubject = false) {
      const nextIndex = (index + PRESETS.length) % PRESETS.length;
      if (hasRenderedInitial && recordHistory && nextIndex !== currentIndex) {
        viewHistory.push(currentIndex);
        if (viewHistory.length > MAX_VIEW_HISTORY) viewHistory.shift();
      }
      hasRenderedInitial = true;
      currentIndex = nextIndex;
      const p = PRESETS[currentIndex], t = p.theme;
      if (!keepSubject) activeSubject = p.subject;
      stage.className = autoFit ? 'auto-fit' : '';
      const vars = {
        bg: t.bg, surface: t.surface, surface2: t.surface, text: t.text, muted: t.muted,
        accent: t.accent, accent2: t.accent2, border: t.border,
        'font-head': t.fontHead, 'font-body': t.fontBody, 'font-mono': t.fontMono,
        radius: t.radius, shadow: t.shadow
      };
      Object.entries(vars).forEach(([k, v]) => stage.style.setProperty(`--d-${k}`, v));
      renderCurrentSheetContent();
      selectEl.value = currentIndex;
      document.getElementById('badge-arch').textContent = p.category.toUpperCase();
      document.getElementById('badge-density').textContent = p.look.toUpperCase();
      document.getElementById('btn-export-skill').title = `Download ${getSkillFilename(p)} (E)`;
      if (mobileExportBtn) mobileExportBtn.title = `Download ${getSkillFilename(p)}`;
      syncChromePalette();
      updateUndoButton();
    }

    /* ========================================================================
       COLOR PALETTE CONTROLS (LIVE SVG RE-RENDER)
       ======================================================================== */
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
      paletteModal.addEventListener('click', e => { if (e.target === paletteModal) closePaletteModal(); });
    }

    function openPaletteModal() {
      const t = PRESETS[currentIndex].theme;
      draftColors = {};
      COLOR_TOKENS.forEach(tok => { draftColors[tok.key] = t[tok.key]; });
      syncPaletteDraft();
      paletteModal.classList.add('open');
    }
    function closePaletteModal() { paletteModal.classList.remove('open'); }
    function confirmPaletteModal() {
      const p = PRESETS[currentIndex];
      COLOR_TOKENS.forEach(tok => {
        if (draftColors[tok.key] !== undefined) {
          p.theme[tok.key] = draftColors[tok.key];
          stage.style.setProperty(`--d-${tok.key}`, draftColors[tok.key]);
          if (tok.key === 'surface') stage.style.setProperty('--d-surface2', draftColors[tok.key]);
        }
      });
      renderCurrentSheetContent();
      syncChromePalette();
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
      const titleText = customized ? 'Customize Design Colors (modified)' : 'Customize Design Colors';
      if (chromePaletteBtn) { chromePaletteBtn.classList.toggle('active', customized); chromePaletteBtn.title = titleText; }
      if (mobilePaletteBtn) { mobilePaletteBtn.classList.toggle('active', customized); mobilePaletteBtn.title = titleText; }
    }

    function updateActivePresetColor(key, value) {
      const p = PRESETS[currentIndex];
      p.theme[key] = value;
      stage.style.setProperty(`--d-${key}`, value);
      if (key === 'surface') stage.style.setProperty('--d-surface2', value);
      renderCurrentSheetContent();
      syncChromePalette();
    }

    /* ========================================================================
       SKILL.MD EXPORTER & ZERO-DEP ZIP BUILDER
       ======================================================================== */
    function slugify(name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
    function getSkillFilename(p) { return `${slugify(p.name)}-SKILL.md`; }
    function yamlQuote(s) { return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`; }

    function buildSkillMarkdown(p) {
      const t = p.theme;
      const spec = p.iconSpec;
      return `---
name: ${slugify(p.name)}-icon-design
description: ${yamlQuote(`Apply the "${p.name}" (${p.category}) icon design style across desktop and mobile UI components. ${p.desc}`)}
---

# ${p.name}

- **Category:** ${p.category}
- **Look:** ${p.look}
- **Signature Subject:** ${SUBJECTS[p.subject].label} (${SUBJECTS[p.subject].topic})
- **Finish:** ${spec.finish}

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
| Container shape | \`${spec.shape}\` |
| Treatment | \`${spec.treatment}\` |
| Stroke width | \`${spec.strokeWidth}px\` |
| Dash pattern | \`${spec.strokeDash}\` |
| Border radius | \`${spec.badgeRadius}\` |
| Gloss highlight | \`${spec.gloss ? 'enabled' : 'disabled'}\` |

## Desktop & Mobile Component Guidelines

| Context | Recommended Size | Placement & Pattern |
| --- | --- | --- |
| Desktop Nav Rail | \`16px\`–\`18px\` | Paired with single-line text label in left rail |
| Desktop Toolbar | \`20px\`–\`24px\` | Balanced optical padding inside bordered action buttons |
| Desktop Dock | \`30px\`–\`32px\` | Centered horizontal dock with active indicator dot |
| Desktop Launcher | \`44px\`–\`48px\` | Grid tile with concise centered app caption |
| Mobile Home Grid | \`42px\`–\`60px\` | 4-column launcher grid with optional notification badge |
| Mobile Bottom Dock | \`24px\`–\`36px\` | Thumb-zone 4-item navigation dock with safe-area padding |

## SVG & CSS Recipe

\`\`\`css
.icon-tile {
  width: 48px;
  height: 48px;
  border-radius: ${spec.badgeRadius};
  background: ${t.surface};
  border: ${spec.strokeWidth}px solid ${t.border};
  color: ${t.accent};
  box-shadow: ${t.shadow};
}
\`\`\`

- **ViewBox:** Keep all icons aligned on a \`0 0 64 64\` grid with optical margins matching the \`${spec.shape}\` container.
- **Unique IDs:** Whenever rendering multiple SVGs using gradients, patterns, clipPaths, or filters, suffix every \`<defs>\` ID per icon instance.
- **Consistency:** Apply the exact \`${spec.treatment}\` rendering treatment and palette tokens across every subject in your icon family.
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
      try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'carnsi:achievement-event', app: 'icon-design', event: 'export' }, (!window.location.origin || window.location.origin === 'null') ? '*' : window.location.origin); } catch (_err) {}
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
      const entries = PRESETS.map(p => ({ path: `${slugify(p.name)}/SKILL.md`, content: buildSkillMarkdown(p) }));
      const filename = '200-icon-designs-skills.zip';
      downloadBlobFile(filename, buildZipBlob(entries), `Downloaded ${filename} (${entries.length} folders)`);
    }

    /* ========================================================================
       GALLERY & GLOBAL COLOR STYLE BAR
       ======================================================================== */
    function getFilteredGalleryPresets() {
      const q = gallerySearch.value.trim().toLowerCase();
      return PRESETS.filter(p =>
        (activeGalleryCat === 'All' || p.category === activeGalleryCat) &&
        (!q || [p.name, p.code, p.category, p.look, p.desc, p.subject, SUBJECTS[p.subject].topic].some(s => String(s).toLowerCase().includes(q))));
    }

    function renderGalleryCardHtml(p, suffix) {
      const t = p.theme;
      return `<div class="swatch-card ${(p.id - 1) === currentIndex ? 'current' : ''}" data-idx="${p.id - 1}">
        <div class="swatch-preview" style="background:${escapeHtml(t.bg)};border-color:${escapeHtml(t.border)};">
          ${renderIconSvg(p, p.subject, 44, suffix)}
          <div class="swatch-bars">
            <div class="swatch-bar" style="background:${escapeHtml(t.accent)};"></div>
            <div class="swatch-bar" style="background:${escapeHtml(t.accent2)};"></div>
            <div class="swatch-bar" style="background:${escapeHtml(t.muted)};"></div>
          </div>
        </div>
        <div class="swatch-title">${escapeHtml(p.code)} · ${escapeHtml(p.name)}</div>
        <div class="swatch-footer">
          <button type="button" class="swatch-export-btn" data-export-idx="${p.id - 1}" title="Download ${escapeHtml(getSkillFilename(p))}" aria-label="Download ${escapeHtml(getSkillFilename(p))}">⬇ SKILL</button>
        </div>
      </div>`;
    }

    function renderGallery() {
      const filtered = getFilteredGalleryPresets();
      const totalPages = Math.max(1, Math.ceil(filtered.length / GALLERY_PAGE_SIZE));
      if (galleryPage >= totalPages) galleryPage = totalPages - 1;
      if (galleryPage < 0) galleryPage = 0;

      const start = galleryPage * GALLERY_PAGE_SIZE;
      const pageItems = filtered.slice(start, start + GALLERY_PAGE_SIZE);

      if (galleryPagerInfo) galleryPagerInfo.textContent = filtered.length ? `${galleryPage + 1} / ${totalPages}` : '0 / 0';
      if (galleryPrevBtn) galleryPrevBtn.disabled = galleryPage <= 0 || filtered.length === 0;
      if (galleryNextBtn) galleryNextBtn.disabled = galleryPage >= totalPages - 1 || filtered.length === 0;

      if (!pageItems.length) {
        galleryGrid.innerHTML = `<div class="gallery-empty">No matching icon styles found.</div>`;
        return;
      }

      galleryGrid.innerHTML = pageItems.map((p, i) => renderGalleryCardHtml(p, `gal${i}`)).join('');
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
        catGrid.innerHTML = `<div class="gallery-empty">No matching icon styles found.</div>`;
      } else {
        catGrid.innerHTML = items.map((p, i) => renderGalleryCardHtml(p, `cat${i}`)).join('');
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
      if (catSel) catSel.addEventListener('change', () => { if (catSel.value) openCategoryPopup(catSel.value); });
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
        COLOR_TOKENS.forEach(tok => { if (colors[tok.key]) p.theme[tok.key] = colors[tok.key]; });
      });
      renderPreset(currentIndex, false, true);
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
        const dot = document.createElement('span'); dot.className = 'color-chip-dot';
        const text = document.createElement('span'); text.className = 'color-chip-label label-desktop'; text.textContent = tok.short;
        const fullText = document.createElement('span'); fullText.className = 'color-chip-label label-mobile'; fullText.textContent = tok.label;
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
        if (found) { draftGlobalColors = { ...found.colors }; syncGalleryColorSwatches(); }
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
        renderPreset(currentIndex, false, true);
        renderGallery();
        showExportToast(`Restored original colors for all ${PRESETS.length} designs`);
      });

      syncGalleryColorSwatches();
    }

    /* ========================================================================
       EVENTS, CONSOLE DRAG & KEYBOARD SHORTCUTS
       ======================================================================== */
    selectEl.addEventListener('change', e => renderPreset(Number(e.target.value)));
    document.getElementById('btn-prev').addEventListener('click', () => renderPreset(currentIndex - 1));
    document.getElementById('btn-next').addEventListener('click', () => renderPreset(currentIndex + 1));
    document.getElementById('btn-random').addEventListener('click', () => {
      let r = Math.floor(Math.random() * PRESETS.length);
      if (r === currentIndex) r = (r + 1) % PRESETS.length;
      renderPreset(r);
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
    if (galleryPrevBtn) galleryPrevBtn.addEventListener('click', () => { if (galleryPage > 0) { galleryPage -= 1; renderGallery(); } });
    if (galleryNextBtn) galleryNextBtn.addEventListener('click', () => { galleryPage += 1; renderGallery(); });
    document.getElementById('btn-export-skill').addEventListener('click', () => exportPresetSkill(currentIndex));
    document.getElementById('btn-mobile-random').addEventListener('click', () => document.getElementById('btn-random').click());
    if (mobileUndoBtn) mobileUndoBtn.addEventListener('click', undoLastView);
    document.getElementById('btn-mobile-gallery').addEventListener('click', () => document.getElementById('btn-gallery').click());
    if (mobileExportBtn) mobileExportBtn.addEventListener('click', () => exportPresetSkill(currentIndex));
    if (mobilePaletteBtn) mobilePaletteBtn.addEventListener('click', openPaletteModal);
    document.getElementById('btn-download-all-skill').addEventListener('click', exportAllPresetsSkill);
    document.getElementById('btn-close-gallery').addEventListener('click', () => galleryModal.classList.remove('open'));
    galleryModal.addEventListener('click', e => { if (e.target === galleryModal) galleryModal.classList.remove('open'); });
    gallerySearch.addEventListener('input', () => { galleryPage = 0; renderGallery(); });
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
  
