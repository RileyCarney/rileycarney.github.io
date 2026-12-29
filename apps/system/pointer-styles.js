/* ==========================================================================
   apps/system/pointer-styles.js
   CSP-safe pointer (cursor) style definitions, design-app derivation,
   and SVG data-URI cursor builder for carn.si.
   Zero dependencies, zero eval / new Function.
   UMD: window.RCPointerStyles / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCPointerStyles = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var ALL_CLASSIC_POINTER_KEYS = Object.freeze([
    'classic',
    'classic-dark',
    'blueprint',
    'minimalism',
    'editorial'
  ]);

  var blankSiteCfg = (root && root.__CARNSI_BLANK_SITE__) || null;
  var blankAllowedStyles = (blankSiteCfg && Array.isArray(blankSiteCfg.allowedStyles) && blankSiteCfg.allowedStyles.length > 0)
    ? blankSiteCfg.allowedStyles
    : null;

  var CLASSIC_POINTER_KEYS = blankAllowedStyles
    ? Object.freeze(ALL_CLASSIC_POINTER_KEYS.filter(function (k) { return blankAllowedStyles.indexOf(k) !== -1; }))
    : ALL_CLASSIC_POINTER_KEYS;

  var SPECIAL_POINTER_KEYS = Object.freeze(['default', 'match']);

  var ALL_BUILTIN_POINTER_STYLES = Object.freeze({
    classic: Object.freeze({
      key: 'classic',
      label: '1996 Classic',
      shape: 'pixel',
      fill: '#ffffff',
      stroke: '#000000',
      accent: '#0000ee',
      accent2: '#800080',
      source: 'builtin',
      group: 'Theme-Matched'
    }),
    'classic-dark': Object.freeze({
      key: 'classic-dark',
      label: '1996 Classic Dark',
      shape: 'pixel',
      fill: '#1b1d21',
      stroke: '#e4e6eb',
      accent: '#6ea8fe',
      accent2: '#b794f4',
      source: 'builtin',
      group: 'Theme-Matched'
    }),
    blueprint: Object.freeze({
      key: 'blueprint',
      label: 'Architectural Cyan Blueprint',
      shape: 'crosshair',
      fill: '#0b3d6b',
      stroke: '#38bdf8',
      accent: '#fde047',
      accent2: '#ffffff',
      source: 'builtin',
      group: 'Theme-Matched'
    }),
    minimalism: Object.freeze({
      key: 'minimalism',
      label: 'Minimalism',
      shape: 'geometric',
      fill: '#0a0a0a',
      stroke: '#f5f5f5',
      accent: '#c251ec',
      accent2: '#7a31c4',
      source: 'builtin',
      group: 'Theme-Matched'
    }),
    editorial: Object.freeze({
      key: 'editorial',
      label: 'Warm Editorial',
      shape: 'nib',
      fill: '#faf6f0',
      stroke: '#1f1b18',
      accent: '#b45309',
      accent2: '#0f766e',
      source: 'builtin',
      group: 'Theme-Matched'
    })
  });

  var BUILTIN_POINTER_STYLES = (function () {
    if (!blankAllowedStyles) return ALL_BUILTIN_POINTER_STYLES;
    var filtered = {};
    CLASSIC_POINTER_KEYS.forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(ALL_BUILTIN_POINTER_STYLES, k)) {
        filtered[k] = ALL_BUILTIN_POINTER_STYLES[k];
      }
    });
    return Object.freeze(filtered);
  })();

  var STANDALONE_POINTER_STYLES = Object.freeze({
    'ptr-arcade-neon': Object.freeze({
      key: 'ptr-arcade-neon',
      label: 'Arcade Neon',
      shape: 'pixel',
      fill: '#0b0b18',
      stroke: '#00f5d4',
      accent: '#ff2a85',
      accent2: '#fee440',
      source: 'pointer-pack',
      group: 'Retro & Pixel'
    }),
    'ptr-amber-crt': Object.freeze({
      key: 'ptr-amber-crt',
      label: 'Amber CRT',
      shape: 'pixel',
      fill: '#1a1100',
      stroke: '#ffb000',
      accent: '#ffe066',
      accent2: '#ff6b00',
      source: 'pointer-pack',
      group: 'Retro & Pixel'
    }),
    'ptr-gameboy': Object.freeze({
      key: 'ptr-gameboy',
      label: 'Pocket Monochrome',
      shape: 'pixel',
      fill: '#9bbc0f',
      stroke: '#0f380f',
      accent: '#306230',
      accent2: '#8bac0f',
      source: 'pointer-pack',
      group: 'Retro & Pixel'
    }),
    'ptr-radar-green': Object.freeze({
      key: 'ptr-radar-green',
      label: 'Radar Scope',
      shape: 'crosshair',
      fill: '#041f14',
      stroke: '#22c55e',
      accent: '#86efac',
      accent2: '#facc15',
      source: 'pointer-pack',
      group: 'Technical & Precision'
    }),
    'ptr-cad-crimson': Object.freeze({
      key: 'ptr-cad-crimson',
      label: 'CAD Crimson',
      shape: 'crosshair',
      fill: '#1c1917',
      stroke: '#f43f5e',
      accent: '#fbbf24',
      accent2: '#ffffff',
      source: 'pointer-pack',
      group: 'Technical & Precision'
    }),
    'ptr-ice-hud': Object.freeze({
      key: 'ptr-ice-hud',
      label: 'Ice Telemetry',
      shape: 'crosshair',
      fill: '#0f172a',
      stroke: '#7dd3fc',
      accent: '#38bdf8',
      accent2: '#f8fafc',
      source: 'pointer-pack',
      group: 'Technical & Precision'
    }),
    'ptr-fountain-gold': Object.freeze({
      key: 'ptr-fountain-gold',
      label: 'Fountain Gold',
      shape: 'nib',
      fill: '#1c1917',
      stroke: '#f5d08a',
      accent: '#d97706',
      accent2: '#fef3c7',
      source: 'pointer-pack',
      group: 'Editorial & Ink'
    }),
    'ptr-ivory-ink': Object.freeze({
      key: 'ptr-ivory-ink',
      label: 'Ivory Calligraphy',
      shape: 'nib',
      fill: '#fffef7',
      stroke: '#1e293b',
      accent: '#dc2626',
      accent2: '#2563eb',
      source: 'pointer-pack',
      group: 'Editorial & Ink'
    }),
    'ptr-swiss-brutalist': Object.freeze({
      key: 'ptr-swiss-brutalist',
      label: 'Swiss Poster',
      shape: 'brutalist',
      fill: '#ffffff',
      stroke: '#000000',
      accent: '#ef4444',
      accent2: '#facc15',
      source: 'pointer-pack',
      group: 'Modern & Bold'
    }),
    'ptr-cobalt-brutalist': Object.freeze({
      key: 'ptr-cobalt-brutalist',
      label: 'Cobalt Block',
      shape: 'brutalist',
      fill: '#0f172a',
      stroke: '#f8fafc',
      accent: '#3b82f6',
      accent2: '#22d3ee',
      source: 'pointer-pack',
      group: 'Modern & Bold'
    }),
    'ptr-obsidian-gem': Object.freeze({
      key: 'ptr-obsidian-gem',
      label: 'Obsidian Prism',
      shape: 'geometric',
      fill: '#111827',
      stroke: '#f9fafb',
      accent: '#a855f7',
      accent2: '#ec4899',
      source: 'pointer-pack',
      group: 'Modern & Bold'
    }),
    'ptr-mint-minimal': Object.freeze({
      key: 'ptr-mint-minimal',
      label: 'Mint Arrow',
      shape: 'geometric',
      fill: '#f0fdf4',
      stroke: '#14532d',
      accent: '#10b981',
      accent2: '#06b6d4',
      source: 'pointer-pack',
      group: 'Modern & Bold'
    })
  });

  var POINTER_STYLES = Object.freeze(Object.assign({}, STANDALONE_POINTER_STYLES, BUILTIN_POINTER_STYLES));

  var POINTER_STYLE_GROUPS = Object.freeze([
    Object.freeze({
      id: 'retro-pixel',
      label: 'Retro & Pixel',
      items: Object.freeze([
        STANDALONE_POINTER_STYLES['ptr-arcade-neon'],
        STANDALONE_POINTER_STYLES['ptr-amber-crt'],
        STANDALONE_POINTER_STYLES['ptr-gameboy']
      ])
    }),
    Object.freeze({
      id: 'technical-precision',
      label: 'Technical & Precision',
      items: Object.freeze([
        STANDALONE_POINTER_STYLES['ptr-radar-green'],
        STANDALONE_POINTER_STYLES['ptr-cad-crimson'],
        STANDALONE_POINTER_STYLES['ptr-ice-hud']
      ])
    }),
    Object.freeze({
      id: 'editorial-ink',
      label: 'Editorial & Ink',
      items: Object.freeze([
        STANDALONE_POINTER_STYLES['ptr-fountain-gold'],
        STANDALONE_POINTER_STYLES['ptr-ivory-ink']
      ])
    }),
    Object.freeze({
      id: 'modern-bold',
      label: 'Modern & Bold',
      items: Object.freeze([
        STANDALONE_POINTER_STYLES['ptr-swiss-brutalist'],
        STANDALONE_POINTER_STYLES['ptr-cobalt-brutalist'],
        STANDALONE_POINTER_STYLES['ptr-obsidian-gem'],
        STANDALONE_POINTER_STYLES['ptr-mint-minimal']
      ])
    }),
    Object.freeze({
      id: 'theme-matched',
      label: 'Theme-Matched',
      items: Object.freeze(CLASSIC_POINTER_KEYS.map(function (k) { return BUILTIN_POINTER_STYLES[k]; }))
    })
  ]);

  function getPointerStyleGroups() {
    return POINTER_STYLE_GROUPS.map(function (g) {
      return {
        id: g.id,
        label: g.label,
        items: g.items.map(function (item) { return Object.assign({}, item); })
      };
    });
  }

  function isValidPointerKey(key) {
    var s = typeof key === 'string' ? key.trim() : '';
    if (!s) return false;
    if (SPECIAL_POINTER_KEYS.indexOf(s) !== -1) return true;
    return Object.prototype.hasOwnProperty.call(POINTER_STYLES, s);
  }

  var VALID_SHAPES = Object.freeze(['pixel', 'crosshair', 'geometric', 'nib', 'brutalist']);

  function sanitizeHex(color, fallback) {
    var s = typeof color === 'string' ? color.trim() : '';
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      var h = s.slice(1).toLowerCase();
      return '#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    return fallback;
  }

  function colorLuminance(hex) {
    var h = sanitizeHex(hex, '#000000');
    var r = parseInt(h.slice(1, 3), 16);
    var g = parseInt(h.slice(3, 5), 16);
    var b = parseInt(h.slice(5, 7), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  function isDarkHex(hex) {
    return colorLuminance(hex) < 0.5;
  }

  function contrastRatio(hexA, hexB) {
    var la = colorLuminance(hexA);
    var lb = colorLuminance(hexB);
    var hi = Math.max(la, lb) + 0.05;
    var lo = Math.min(la, lb) + 0.05;
    return hi / lo;
  }

  function normalizeShape(shape) {
    var s = typeof shape === 'string' ? shape.trim().toLowerCase() : '';
    return VALID_SHAPES.indexOf(s) !== -1 ? s : 'geometric';
  }

  function deriveShapeFromStyle(styleEntry) {
    var combined = [
      styleEntry && styleEntry.archetype || '',
      styleEntry && styleEntry.category || '',
      styleEntry && styleEntry.extra || '',
      styleEntry && styleEntry.name || ''
    ].join(' ');

    if (/blueprint|terminal|grid|scanline|technical|cyber|hud|telemetry|industrial|wireframe|cad/i.test(combined)) {
      return 'crosshair';
    }
    if (/editorial|magazine|serif|paper|luxury|literary|print|manuscript|calligraph|organic|art/i.test(combined)) {
      return 'nib';
    }
    if (/brutalist|swiss|bauhaus|poster|comic|pop/i.test(combined)) {
      return 'brutalist';
    }
    if (/pixel|retro|8-bit|arcade|classic|90s|vaporwave|y2k|nostalg/i.test(combined)) {
      return 'pixel';
    }
    return 'geometric';
  }

  function derivePointerFromStyle(styleEntry) {
    if (!styleEntry || typeof styleEntry !== 'object') {
      return Object.assign({}, BUILTIN_POINTER_STYLES.classic);
    }
    var key = typeof styleEntry.key === 'string' && styleEntry.key.trim()
      ? styleEntry.key.trim()
      : 'custom-style';
    var source = typeof styleEntry.source === 'string' && styleEntry.source.trim()
      ? styleEntry.source.trim()
      : 'website-design';

    if (
      CLASSIC_POINTER_KEYS.indexOf(key) !== -1 &&
      (source === 'builtin' || !styleEntry.palette || typeof styleEntry.palette !== 'object')
    ) {
      return Object.assign({}, BUILTIN_POINTER_STYLES[key]);
    }

    var pal = styleEntry.palette && typeof styleEntry.palette === 'object' ? styleEntry.palette : {};
    var bgHex = sanitizeHex(pal['--d-bg'], '#ffffff');
    var dark = isDarkHex(bgHex);
    var fill = dark
      ? sanitizeHex(pal['--d-surface2'] || pal['--d-bg'], '#1b1d21')
      : sanitizeHex(pal['--d-surface'], '#ffffff');
    var strokeCandidate = sanitizeHex(pal['--d-text'], dark ? '#f5f5f5' : '#000000');
    var stroke = contrastRatio(fill, strokeCandidate) >= 2.2
      ? strokeCandidate
      : (isDarkHex(fill) ? '#f5f5f5' : '#111111');
    var accent = sanitizeHex(pal['--d-accent'], '#0000ee');
    var accent2 = sanitizeHex(pal['--d-accent2'], accent);

    return {
      key: key,
      label: typeof styleEntry.name === 'string' && styleEntry.name.trim()
        ? styleEntry.name.trim()
        : (typeof styleEntry.label === 'string' && styleEntry.label.trim() ? styleEntry.label.trim() : key),
      shape: styleEntry.pointer && styleEntry.pointer.shape
        ? normalizeShape(styleEntry.pointer.shape)
        : deriveShapeFromStyle(styleEntry),
      fill: fill,
      stroke: stroke,
      accent: accent,
      accent2: accent2,
      source: source
    };
  }

  function normalizePointerSpec(spec) {
    if (!spec || typeof spec !== 'object') return null;
    var fill = sanitizeHex(spec.fill, '#ffffff');
    var stroke = sanitizeHex(spec.stroke, '#000000');
    var accent = sanitizeHex(spec.accent, '#0000ee');
    var accent2 = sanitizeHex(spec.accent2, accent);
    return {
      key: typeof spec.key === 'string' && spec.key.trim() ? spec.key.trim() : 'classic',
      label: typeof spec.label === 'string' && spec.label.trim() ? spec.label.trim() : 'Custom Pointer',
      shape: normalizeShape(spec.shape),
      fill: fill,
      stroke: stroke,
      accent: accent,
      accent2: accent2,
      source: typeof spec.source === 'string' && spec.source.trim() ? spec.source.trim() : 'builtin'
    };
  }

  var POINTER_CURSOR_SIZE = 32;

  function getHotspot(shape, variant) {
    if (variant === 'text') return [16, 16];
    if (variant === 'pointer') {
      if (shape === 'crosshair') return [16, 16];
      return [10, 3];
    }
    if (shape === 'crosshair') return [16, 16];
    if (shape === 'nib') return [4, 3];
    return [3, 3];
  }

  function buildDefaultShapeBody(spec) {
    var f = spec.fill;
    var s = spec.stroke;
    var a = spec.accent;
    var a2 = spec.accent2;

    switch (spec.shape) {
      case 'pixel':
        return (
          '<path d="M2 2h2v2h2v2h2v2h2v2h2v2h-4v2h2v4h-2v2h-2v-4H8v2H6v-2H4v-2H2V2z" fill="' + s + '"/>' +
          '<path d="M4 4h2v2h2v2h2v2h2v2H9v3h1v3H8v-4H6v2H4V4z" fill="' + f + '"/>' +
          '<rect x="4" y="4" width="2" height="2" fill="' + a + '"/>' +
          '<rect x="10" y="12" width="2" height="2" fill="' + a2 + '"/>'
        );

      case 'crosshair':
        return (
          '<circle cx="12" cy="12" r="7" fill="none" stroke="' + f + '" stroke-width="3.6"/>' +
          '<path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="' + f + '" stroke-width="3.6" stroke-linecap="square"/>' +
          '<circle cx="12" cy="12" r="7" fill="none" stroke="' + s + '" stroke-width="1.7"/>' +
          '<path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="' + s + '" stroke-width="1.7" stroke-linecap="square"/>' +
          '<rect x="11" y="11" width="2" height="2" fill="' + a + '"/>' +
          '<path d="M5 5l1.5 1.5M19 5l-1.5 1.5M5 19l1.5-1.5M19 19l-1.5-1.5" stroke="' + a2 + '" stroke-width="1.2" stroke-linecap="square"/>'
        );

      case 'nib':
        return (
          '<path d="M3 2l13 5.5-2.5 5.5L21 20.5 19.5 22 12 14.5 6.5 17 3 2z" fill="' + f + '" stroke="' + s + '" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M3.5 2.5L10.5 9.5" stroke="' + s + '" stroke-width="1.5" stroke-linecap="round"/>' +
          '<circle cx="11.2" cy="10.2" r="1.9" fill="' + a + '" stroke="' + s + '" stroke-width="0.9"/>' +
          '<path d="M14.2 12.2l5.2 5.2" stroke="' + a2 + '" stroke-width="1" stroke-linecap="round"/>'
        );

      case 'brutalist':
        return (
          '<path d="M4 4l16 8.5-7 1.8L10 21.5 4 4z" fill="' + s + '"/>' +
          '<path d="M2 2l16 8.5-7 1.8L8 19.5 2 2z" fill="' + f + '" stroke="' + s + '" stroke-width="2.2" stroke-linejoin="miter"/>' +
          '<path d="M11 12.3l3.2 7.2 2.4-1-3.2-6.8" fill="' + a + '" stroke="' + s + '" stroke-width="1.7" stroke-linejoin="miter"/>' +
          '<rect x="3" y="3" width="3" height="3" fill="' + a2 + '"/>'
        );

      case 'geometric':
      default:
        return (
          '<path d="M3 2l15 9.2-6.6 1.5L14.5 19l-2.4 1.2-3.1-6.2L3 18.8V2z" fill="' + f + '" stroke="' + s + '" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<circle cx="17.5" cy="4.5" r="2.1" fill="' + a + '" stroke="' + s + '" stroke-width="0.9"/>' +
          '<path d="M6.2 6.8l4.5 3.1" stroke="' + a2 + '" stroke-width="1.3" stroke-linecap="round"/>'
        );
    }
  }

  function buildPointerVariantBody(spec) {
    var f = spec.fill;
    var s = spec.stroke;
    var a = spec.accent;
    var a2 = spec.accent2;

    if (spec.shape === 'crosshair') {
      return (
        '<rect x="5" y="5" width="14" height="14" fill="none" stroke="' + f + '" stroke-width="3.4"/>' +
        '<rect x="5" y="5" width="14" height="14" fill="none" stroke="' + a + '" stroke-width="1.8"/>' +
        '<path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="' + s + '" stroke-width="1.8" stroke-linecap="square"/>' +
        '<circle cx="12" cy="12" r="2.5" fill="' + a2 + '" stroke="' + s + '" stroke-width="1"/>'
      );
    }

    if (spec.shape === 'pixel') {
      return (
        '<path d="M6 2h4v6h2V6h4v2h2v2h2v6h-2v4h-2v2H8v-2H6v-4H4v-4h2v2h2V2z" fill="' + s + '"/>' +
        '<path d="M8 4h2v8h2V8h2v2h2v2h2v4h-2v4H8v-4H6v-2h2V4z" fill="' + f + '"/>' +
        '<rect x="8" y="4" width="2" height="2" fill="' + a + '"/>' +
        '<rect x="10" y="16" width="4" height="2" fill="' + a2 + '"/>'
      );
    }

    if (spec.shape === 'brutalist') {
      return (
        '<path d="M8 3h4v7h7v9l-2 3H8l-4-6 1-2 3 1V3z" fill="' + s + '"/>' +
        '<path d="M6.5 2h4v7.5h7v7.5l-2 3h-8l-3.8-5.5 1.3-1.8L6.5 14V2z" fill="' + f + '" stroke="' + s + '" stroke-width="2" stroke-linejoin="miter"/>' +
        '<rect x="6.5" y="2" width="4" height="3.2" fill="' + a + '" stroke="' + s + '" stroke-width="1"/>' +
        '<rect x="8" y="16.2" width="6" height="2" fill="' + a2 + '"/>'
      );
    }

    if (spec.shape === 'nib') {
      return (
        '<path d="M7 2.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V10h1.2c.7 0 1.3.5 1.3 1.1h1.2c.7 0 1.3.5 1.3 1.1h1c.8 0 1.5.7 1.5 1.5v2.6c0 2.9-2 5.2-4.8 5.2h-2.5c-1.8 0-3.3-.9-4.2-2.4l-2.6-4.2c-.4-.7-.2-1.6.5-2 .6-.4 1.5-.2 1.9.4L7 15V2.5z" fill="' + f + '" stroke="' + s + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<circle cx="8.5" cy="3.2" r="1.4" fill="' + a + '"/>' +
        '<path d="M10.5 14.5v3.5M13 14.5v3.5" stroke="' + a2 + '" stroke-width="1" stroke-linecap="round"/>'
      );
    }

    // geometric default interactive hand
    return (
      '<path d="M7 2.5c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V9h1.3c.7 0 1.2.5 1.2 1.1h1.3c.7 0 1.2.5 1.2 1.1h1.1c.8 0 1.4.6 1.4 1.4v2.9c0 3-2 5.5-5 5.5h-2.4c-1.8 0-3.4-1-4.3-2.5l-2.3-4c-.4-.7-.1-1.5.5-1.9.6-.4 1.5-.2 1.9.5L7 14.2V2.5z" fill="' + f + '" stroke="' + s + '" stroke-width="1.7" stroke-linejoin="round"/>' +
      '<circle cx="8.5" cy="2.8" r="1.6" fill="' + a + '" stroke="' + s + '" stroke-width="0.7"/>' +
      '<circle cx="15.5" cy="5" r="1.6" fill="' + a2 + '"/>'
    );
  }

  function buildTextVariantBody(spec) {
    var f = spec.fill;
    var s = spec.stroke;
    var a = spec.accent;
    return (
      '<path d="M8 3h8M8 21h8M12 3v18" stroke="' + f + '" stroke-width="4.4" stroke-linecap="square"/>' +
      '<path d="M8 3h8M8 21h8M12 3v18" stroke="' + s + '" stroke-width="2.1" stroke-linecap="square"/>' +
      '<rect x="10.5" y="10.5" width="3" height="3" fill="' + a + '"/>'
    );
  }

  function buildPointerSvg(pointerSpec, variant) {
    var spec = normalizePointerSpec(pointerSpec) || BUILTIN_POINTER_STYLES.classic;
    var v = variant === 'pointer' || variant === 'text' ? variant : 'default';
    var body;
    if (v === 'pointer') body = buildPointerVariantBody(spec);
    else if (v === 'text') body = buildTextVariantBody(spec);
    else body = buildDefaultShapeBody(spec);

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + POINTER_CURSOR_SIZE + '" height="' + POINTER_CURSOR_SIZE + '" viewBox="0 0 24 24" shape-rendering="' +
      (spec.shape === 'pixel' ? 'crispEdges' : 'geometricPrecision') +
      '">' +
      body +
      '</svg>'
    );
  }

  function buildPointerDataUri(pointerSpec, variant) {
    return 'data:image/svg+xml,' + encodeURIComponent(buildPointerSvg(pointerSpec, variant));
  }

  function buildCursorCssValue(pointerSpec, variant, fallbackKeyword) {
    var spec = normalizePointerSpec(pointerSpec) || BUILTIN_POINTER_STYLES.classic;
    var v = variant === 'pointer' || variant === 'text' ? variant : 'default';
    var hs = getHotspot(spec.shape, v);
    var fb = fallbackKeyword || (v === 'pointer' ? 'pointer' : (v === 'text' ? 'text' : 'auto'));
    return 'url("' + buildPointerDataUri(spec, v) + '") ' + hs[0] + ' ' + hs[1] + ', ' + fb;
  }

  function buildCursorCssValues(pointerSpec) {
    var spec = normalizePointerSpec(pointerSpec);
    if (!spec) return null;
    return {
      default: buildCursorCssValue(spec, 'default', 'auto'),
      pointer: buildCursorCssValue(spec, 'pointer', 'pointer'),
      text: buildCursorCssValue(spec, 'text', 'text')
    };
  }

  function lookupCustomStyle(customStylesMap, key) {
    if (!customStylesMap || !key) return null;
    if (typeof customStylesMap.get === 'function') {
      return customStylesMap.get(key) || null;
    }
    if (Array.isArray(customStylesMap)) {
      for (var i = 0; i < customStylesMap.length; i++) {
        if (customStylesMap[i] && customStylesMap[i].key === key) {
          return customStylesMap[i];
        }
      }
      return null;
    }
    if (typeof customStylesMap === 'object' && Object.prototype.hasOwnProperty.call(customStylesMap, key)) {
      return customStylesMap[key] || null;
    }
    return null;
  }

  function resolvePointerSpec(pointerPref, activeStyleKey, customStylesMap) {
    var pref = typeof pointerPref === 'string' ? pointerPref.trim() : '';
    if (!pref || pref === 'default') return null;

    var targetKey = pref === 'match'
      ? (typeof activeStyleKey === 'string' && activeStyleKey.trim() ? activeStyleKey.trim() : 'classic')
      : pref;

    if (Object.prototype.hasOwnProperty.call(POINTER_STYLES, targetKey)) {
      return Object.assign({}, POINTER_STYLES[targetKey]);
    }

    var customEntry = lookupCustomStyle(customStylesMap, targetKey);
    if (customEntry) {
      if (customEntry.pointer && typeof customEntry.pointer === 'object') {
        var norm = normalizePointerSpec(Object.assign({ key: customEntry.key, label: customEntry.name, source: customEntry.source }, customEntry.pointer));
        if (norm) return norm;
      }
      return derivePointerFromStyle(customEntry);
    }

    if (pref === 'match') {
      return Object.assign({}, BUILTIN_POINTER_STYLES.classic);
    }
    return null;
  }

  return Object.freeze({
    CLASSIC_POINTER_KEYS: CLASSIC_POINTER_KEYS,
    SPECIAL_POINTER_KEYS: SPECIAL_POINTER_KEYS,
    BUILTIN_POINTER_STYLES: BUILTIN_POINTER_STYLES,
    STANDALONE_POINTER_STYLES: STANDALONE_POINTER_STYLES,
    POINTER_STYLES: POINTER_STYLES,
    POINTER_STYLE_GROUPS: POINTER_STYLE_GROUPS,
    getPointerStyleGroups: getPointerStyleGroups,
    isValidPointerKey: isValidPointerKey,
    deriveShapeFromStyle: deriveShapeFromStyle,
    derivePointerFromStyle: derivePointerFromStyle,
    normalizePointerSpec: normalizePointerSpec,
    POINTER_CURSOR_SIZE: POINTER_CURSOR_SIZE,
    getHotspot: getHotspot,
    buildPointerSvg: buildPointerSvg,
    buildPointerDataUri: buildPointerDataUri,
    buildCursorCssValues: buildCursorCssValues,
    resolvePointerSpec: resolvePointerSpec
  });
});
