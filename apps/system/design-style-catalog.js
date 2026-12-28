/* ==========================================================================
   apps/system/design-style-catalog.js
   CSP-safe catalog parser and lookup across all 4 carn.si design apps:
   - website-design (100 styles)
   - dashboard-design (100 styles)
   - general-design (design disciplines)
   - icon-design (200 styles)
   Zero dependencies, zero eval / new Function.
   UMD: window.RCDesignStyleCatalog / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RCDesignStyleCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function getPointerStylesApi() {
    if (root && root.RCPointerStyles && typeof root.RCPointerStyles.derivePointerFromStyle === 'function') {
      return root.RCPointerStyles;
    }
    if (typeof require === 'function') {
      try {
        const mod = require('./pointer-styles.js');
        if (mod && typeof mod.derivePointerFromStyle === 'function') return mod;
      } catch (_err) {
        // Fallback below
      }
    }
    return null;
  }

  function derivePointerFallback(entry) {
    const pal = (entry && entry.palette) || {};
    const bgHex = toHexColor(pal['--d-bg'], '#ffffff');
    const dark = isDarkColor(bgHex);
    const combined = [
      (entry && entry.archetype) || '',
      (entry && entry.category) || '',
      (entry && entry.extra) || '',
      (entry && entry.name) || ''
    ].join(' ');
    let shape = 'geometric';
    if (/blueprint|terminal|grid|scanline|technical|cyber|hud|telemetry|industrial|wireframe|cad/i.test(combined)) {
      shape = 'crosshair';
    } else if (/editorial|magazine|serif|paper|luxury|literary|print|manuscript|calligraph|organic|art/i.test(combined)) {
      shape = 'nib';
    } else if (/brutalist|swiss|bauhaus|poster|comic|pop/i.test(combined)) {
      shape = 'brutalist';
    } else if (/pixel|retro|8-bit|arcade|classic|90s|vaporwave|y2k|nostalg/i.test(combined)) {
      shape = 'pixel';
    }
    const accent = toHexColor(pal['--d-accent'], '#0000ee');
    return {
      key: (entry && entry.key) || 'custom-style',
      label: (entry && entry.name) || (entry && entry.key) || 'Custom Pointer',
      shape: shape,
      fill: dark ? toHexColor(pal['--d-surface2'] || pal['--d-bg'], '#1b1d21') : toHexColor(pal['--d-surface'], '#ffffff'),
      stroke: toHexColor(pal['--d-text'], dark ? '#f5f5f5' : '#000000'),
      accent: accent,
      accent2: toHexColor(pal['--d-accent2'], accent),
      source: (entry && entry.source) || 'website-design'
    };
  }

  function attachPointerToEntry(entry) {
    if (!entry || typeof entry !== 'object') return entry;
    const ptrApi = getPointerStylesApi();
    entry.pointer = ptrApi
      ? ptrApi.derivePointerFromStyle(entry)
      : derivePointerFallback(entry);
    return entry;
  }

  const DESIGN_STYLE_SOURCES = Object.freeze([
    Object.freeze({
      id: 'website-design',
      label: 'Website Design',
      suffix: 'website',
      localPath: './website-design/app.js',
      fallbackLocalPath: './website-design/index.html',
      repoPath: 'apps/website-design/app.js'
    }),
    Object.freeze({
      id: 'dashboard-design',
      label: 'Dashboard Design',
      suffix: 'dashboard',
      localPath: './dashboard-design/app.js',
      repoPath: 'apps/dashboard-design/app.js'
    }),
    Object.freeze({
      id: 'general-design',
      label: 'General Design',
      suffix: 'general',
      localPath: './general-design/app.js',
      repoPath: 'apps/general-design/app.js'
    }),
    Object.freeze({
      id: 'icon-design',
      label: 'Icon Design',
      suffix: 'icon',
      localPath: './icon-design/app.js',
      repoPath: 'apps/icon-design/app.js'
    })
  ]);

  const SOURCE_ALIAS_MAP = Object.freeze({
    'website-design': 'website-design',
    'website': 'website-design',
    'web': 'website-design',
    'dashboard-design': 'dashboard-design',
    'dashboard': 'dashboard-design',
    'dash': 'dashboard-design',
    'general-design': 'general-design',
    'general': 'general-design',
    'icon-design': 'icon-design',
    'icon': 'icon-design',
    'icons': 'icon-design'
  });

  function slugifyStyleName(name) {
    return String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-style';
  }

  function toHexColor(cssColor, fallback) {
    const fb = fallback || '#000000';
    if (!cssColor) return fb;
    const s = String(cssColor).trim();
    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (hexMatch) {
      let h = hexMatch[1].toLowerCase();
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return '#' + h;
    }
    const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(s);
    if (rgbMatch) {
      const r = Number(rgbMatch[1]);
      const g = Number(rgbMatch[2]);
      const b = Number(rgbMatch[3]);
      const a = rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbMatch[4]))) : 1;
      if (a < 1 && fallback && /^#[0-9a-f]{6}$/i.test(fallback)) {
        const br = parseInt(fallback.slice(1, 3), 16);
        const bg = parseInt(fallback.slice(3, 5), 16);
        const bb = parseInt(fallback.slice(5, 7), 16);
        const toB = function (v) { return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'); };
        return '#' + toB(r * a + br * (1 - a)) + toB(g * a + bg * (1 - a)) + toB(b * a + bb * (1 - a));
      }
      const toByte = function (n) { return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'); };
      return '#' + toByte(r) + toByte(g) + toByte(b);
    }
    const hslMatch = /^hsla?\(\s*([-\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i.exec(s);
    if (hslMatch) {
      const h = (((Number(hslMatch[1]) % 360) + 360) % 360) / 360;
      const sat = Math.max(0, Math.min(1, Number(hslMatch[2]) / 100));
      const lit = Math.max(0, Math.min(1, Number(hslMatch[3]) / 100));
      const hue2rgb = function (p, q, t) {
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
      const toByte = function (v) { return Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0'); };
      return '#' + toByte(r) + toByte(g) + toByte(b);
    }
    return fb;
  }

  function shiftHex(hex, amount) {
    const h = toHexColor(hex, '#000000');
    const clamp = function (n) { return Math.max(0, Math.min(255, Math.round(n))); };
    const r = clamp(parseInt(h.slice(1, 3), 16) + amount);
    const g = clamp(parseInt(h.slice(3, 5), 16) + amount);
    const b = clamp(parseInt(h.slice(5, 7), 16) + amount);
    return '#' + [r, g, b].map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }

  function isDarkColor(cssColor) {
    const hex = toHexColor(cssColor, '#000000');
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
  }

  // Extract the balanced JS literal expression immediately following `marker`
  function extractLiteral(text, marker, openChar, closeChar) {
    const idx = text.indexOf(marker);
    if (idx === -1) return null;
    let i = text.indexOf(openChar, idx + marker.length);
    if (i === -1) return null;
    const start = i;
    let depth = 0;
    let inStr = null;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (ch === '\\') {
          i++;
        } else if (ch === inStr) {
          inStr = null;
        }
        continue;
      }
      if (ch === '/' && text[i + 1] === '/') {
        const nl = text.indexOf('\n', i + 2);
        if (nl === -1) break;
        i = nl;
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        const end = text.indexOf('*/', i + 2);
        if (end === -1) break;
        i = end + 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
    return null;
  }

  // Convert a JS object/array literal (single-quoted strings, unquoted keys,
  // line/block comments, trailing commas, optional identifier map) into JSON data.
  function parseJsLiteral(src, identMap) {
    const map = identMap || {};
    let i = 0;
    const len = src.length;

    function skipWsAndComments() {
      while (i < len) {
        const ch = src[i];
        if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
          i++;
        } else if (ch === '/' && src[i + 1] === '/') {
          const nl = src.indexOf('\n', i + 2);
          i = nl === -1 ? len : nl + 1;
        } else if (ch === '/' && src[i + 1] === '*') {
          const end = src.indexOf('*/', i + 2);
          i = end === -1 ? len : end + 2;
        } else {
          break;
        }
      }
    }

    function readString(quote) {
      i++; // skip opening quote
      let out = '';
      while (i < len) {
        const ch = src[i++];
        if (ch === '\\') {
          const esc = src[i++];
          if (esc === 'n') out += '\n';
          else if (esc === 'r') out += '\r';
          else if (esc === 't') out += '\t';
          else if (esc === 'u' && /^[0-9a-fA-F]{4}/.test(src.slice(i, i + 4))) {
            out += String.fromCharCode(parseInt(src.slice(i, i + 4), 16));
            i += 4;
          } else {
            out += esc;
          }
        } else if (ch === quote) {
          return out;
        } else {
          out += ch;
        }
      }
      throw new Error('Unterminated string literal');
    }

    function readIdent() {
      const start = i;
      while (i < len && /[a-zA-Z0-9_$]/.test(src[i])) i++;
      return src.slice(start, i);
    }

    function readValue() {
      skipWsAndComments();
      const ch = src[i];
      if (ch === '"' || ch === "'") return readString(ch);
      if (ch === '[') {
        i++;
        const arr = [];
        skipWsAndComments();
        while (i < len && src[i] !== ']') {
          arr.push(readValue());
          skipWsAndComments();
          if (src[i] === ',') {
            i++;
            skipWsAndComments();
          } else {
            break;
          }
        }
        if (src[i] === ']') i++;
        return arr;
      }
      if (ch === '{') {
        i++;
        const obj = {};
        skipWsAndComments();
        while (i < len && src[i] !== '}') {
          let key;
          if (src[i] === '"' || src[i] === "'") {
            key = readString(src[i]);
          } else {
            key = readIdent();
          }
          skipWsAndComments();
          if (src[i] !== ':') throw new Error('Expected ":" in object literal near ' + src.slice(i, i + 20));
          i++;
          obj[key] = readValue();
          skipWsAndComments();
          if (src[i] === ',') {
            i++;
            skipWsAndComments();
          } else {
            break;
          }
        }
        if (src[i] === '}') i++;
        return obj;
      }
      if (ch === '-' || (ch >= '0' && ch <= '9') || ch === '.') {
        const numMatch = /^-?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(src.slice(i));
        if (numMatch && numMatch[0]) {
          i += numMatch[0].length;
          return Number(numMatch[0]);
        }
      }
      const ident = readIdent();
      if (ident === 'true') return true;
      if (ident === 'false') return false;
      if (ident === 'null') return null;
      if (Object.prototype.hasOwnProperty.call(map, ident)) return map[ident];
      throw new Error('Unexpected token in literal: ' + (ident || src.slice(i, i + 16)));
    }

    return readValue();
  }

  function parseFontConsts(text) {
    const fonts = {};
    const fontRe = /const\s+(FONT_[A-Z0-9_]+)\s*=\s*(?:"([^"]+)"|'([^']+)');/g;
    let m;
    while ((m = fontRe.exec(text)) !== null) {
      fonts[m[1]] = m[2] !== undefined ? m[2] : m[3];
    }
    return fonts;
  }

  function parseRawPresetsCatalog(sourceId, text) {
    const fonts = parseFontConsts(text);
    const literal = extractLiteral(text, 'const RAW_PRESETS =', '[', ']');
    if (!literal) {
      throw new Error('Could not find RAW_PRESETS in ' + sourceId + '.');
    }
    const rows = parseJsLiteral(literal, fonts);
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('No styles found in ' + sourceId + '.');
    }
    const catalog = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || row.length < 20) continue;
      const bgHex = toHexColor(row[4], '#000000');
      const archetype = String(row[2] || '');
      const heavyBorder =
        archetype === 'brutalist' ||
        archetype === 'swiss-grid' ||
        archetype === 'swiss' ||
        archetype === 'blueprint-spec' ||
        archetype === 'blueprint';

      catalog.push(attachPointerToEntry({
        key: slugifyStyleName(row[0]),
        num: String(catalog.length + 1).padStart(3, '0'),
        name: String(row[0]),
        category: String(row[1] || ''),
        archetype: archetype,
        density: String(row[3] || ''),
        source: sourceId,
        palette: {
          '--d-bg': bgHex,
          '--d-surface': toHexColor(row[5], bgHex),
          '--d-surface2': toHexColor(row[6], bgHex),
          '--d-text': toHexColor(row[7], bgHex),
          '--d-muted': toHexColor(row[8], bgHex),
          '--d-accent': toHexColor(row[9], bgHex),
          '--d-accent2': toHexColor(row[10], bgHex),
          '--d-border': toHexColor(row[11], bgHex)
        },
        tokens: {
          '--d-font-head': String(row[12] || ''),
          '--d-font-body': String(row[13] || ''),
          '--d-font-mono': String(row[14] || ''),
          '--d-radius': String(row[15] || '0px'),
          '--d-shadow': String(row[16] || 'none'),
          '--d-border-w': heavyBorder ? '2px' : '1px'
        },
        extra: String(row[17] || ''),
        philosophy: String(row[18] || ''),
        bestFor: String(row[19] || '')
      }));
    }
    if (catalog.length === 0) {
      throw new Error('No styles found in ' + sourceId + '.');
    }
    return catalog;
  }

  function parseGeneralDesignCatalog(text) {
    const dataLit = extractLiteral(text, 'const DATA =', '{', '}');
    const baseLit = extractLiteral(text, 'const BASE =', '{', '}');
    if (!dataLit || !baseLit) {
      throw new Error('Could not find DATA or BASE in general-design.');
    }
    const data = parseJsLiteral(dataLit);
    const base = parseJsLiteral(baseLit);
    const catalog = [];

    Object.keys(data).forEach(function (category) {
      const items = data[category];
      const b = base[category];
      if (!Array.isArray(items) || !Array.isArray(b)) return;
      const bgHex = toHexColor(b[0], '#000000');
      const surfaceHex = toHexColor(b[1], bgHex);
      const dark = isDarkColor(bgHex);
      const surface2Hex = shiftHex(surfaceHex, dark ? 10 : -8);

      items.forEach(function (row) {
        if (!Array.isArray(row) || row.length < 3) return;
        const idx = catalog.length;
        const h = (idx * 47) % 360;
        const accent = toHexColor('hsl(' + h + ', ' + (dark ? 80 : 65) + '%, ' + (dark ? 62 : 42) + '%)', '#3b82f6');
        const accent2 = toHexColor('hsl(' + ((h + 40) % 360) + ', ' + (dark ? 60 : 50) + '%, ' + (dark ? 48 : 58) + '%)', '#0ea5e9');
        catalog.push(attachPointerToEntry({
          key: slugifyStyleName(row[0]),
          num: String(idx + 1).padStart(3, '0'),
          name: String(row[0]),
          category: category,
          archetype: slugifyStyleName(category),
          density: 'Med',
          source: 'general-design',
          palette: {
            '--d-bg': bgHex,
            '--d-surface': surfaceHex,
            '--d-surface2': surface2Hex,
            '--d-text': toHexColor(b[2], dark ? '#f5f5f5' : '#111111'),
            '--d-muted': toHexColor(b[3], dark ? '#9e9e9e' : '#646464'),
            '--d-accent': accent,
            '--d-accent2': accent2,
            '--d-border': toHexColor(b[4], bgHex)
          },
          tokens: {
            '--d-font-head': String(b[5] || ''),
            '--d-font-body': String(b[6] || ''),
            '--d-font-mono': "'IBM Plex Mono', monospace",
            '--d-radius': String(b[7] || '0px'),
            '--d-shadow': String(b[8] || 'none'),
            '--d-border-w': '1px'
          },
          extra: String(row[1] || ''),
          philosophy: String(row[2] || ''),
          bestFor: category
        }));
      });
    });

    if (catalog.length === 0) {
      throw new Error('No styles found in general-design.');
    }
    return catalog;
  }

  function parseIconDesignCatalog(text) {
    const baseLit = extractLiteral(text, 'const CATEGORY_BASE =', '{', '}');
    const stylesLit = extractLiteral(text, 'const RAW_STYLES =', '{', '}');
    if (!baseLit || !stylesLit) {
      throw new Error('Could not find CATEGORY_BASE or RAW_STYLES in icon-design.');
    }
    const categoryBase = parseJsLiteral(baseLit);
    const rawStyles = parseJsLiteral(stylesLit);
    const catalog = [];

    Object.keys(rawStyles).forEach(function (category) {
      const items = rawStyles[category];
      const base = categoryBase[category];
      if (!Array.isArray(items) || !base || typeof base !== 'object') return;

      items.forEach(function (row) {
        if (!Array.isArray(row) || row.length < 8) return;
        const override = (row[8] && typeof row[8] === 'object') ? row[8] : {};
        const bgRaw = override.bg || base.bg;
        const bgHex = toHexColor(bgRaw, '#000000');
        const dark = isDarkColor(bgHex);
        const surfaceRaw = override.surface || (override.bg
          ? (dark ? shiftHex(bgHex, 14) : '#ffffff')
          : base.surface);
        const surfaceHex = toHexColor(surfaceRaw, bgHex);
        const textRaw = override.text || (override.bg
          ? (dark ? '#f5f7fa' : '#111318')
          : base.text);
        const mutedRaw = override.muted || (override.bg
          ? (dark ? '#9aa5b8' : '#646b78')
          : base.muted);
        const idx = catalog.length;

        catalog.push(attachPointerToEntry({
          key: slugifyStyleName(row[0]),
          num: String(idx + 1).padStart(3, '0'),
          name: String(row[0]),
          category: category,
          archetype: String(row[4] || ''),
          density: 'Med',
          source: 'icon-design',
          palette: {
            '--d-bg': bgHex,
            '--d-surface': surfaceHex,
            '--d-surface2': shiftHex(surfaceHex, dark ? 10 : -8),
            '--d-text': toHexColor(textRaw, dark ? '#f5f7fa' : '#111318'),
            '--d-muted': toHexColor(mutedRaw, dark ? '#9aa5b8' : '#646b78'),
            '--d-accent': toHexColor(override.accent || '#3b82f6', '#3b82f6'),
            '--d-accent2': toHexColor(override.accent2 || '#0ea5e9', '#0ea5e9'),
            '--d-border': toHexColor(override.border || base.border, bgHex)
          },
          tokens: {
            '--d-font-head': String(override.fontHead || base.fontHead || ''),
            '--d-font-body': String(override.fontBody || base.fontBody || ''),
            '--d-font-mono': "'IBM Plex Mono', monospace",
            '--d-radius': String(override.radius || base.radius || '4px'),
            '--d-shadow': String(override.shadow || base.shadow || 'none'),
            '--d-border-w': '1px'
          },
          extra: String(row[6] || ''),
          philosophy: String(row[7] || ''),
          bestFor: 'Icon style (' + String(row[1] || category) + ')'
        }));
      });
    });

    if (catalog.length === 0) {
      throw new Error('No styles found in icon-design.');
    }
    return catalog;
  }

  function parseDesignCatalog(sourceId, text) {
    if (sourceId === 'website-design' || sourceId === 'dashboard-design') {
      return parseRawPresetsCatalog(sourceId, text);
    }
    if (sourceId === 'general-design') {
      return parseGeneralDesignCatalog(text);
    }
    if (sourceId === 'icon-design') {
      return parseIconDesignCatalog(text);
    }
    throw new Error('Unknown design style source: ' + sourceId);
  }

  function sourceSuffix(sourceId) {
    const found = DESIGN_STYLE_SOURCES.find(function (s) { return s.id === sourceId; });
    return found ? found.suffix : slugifyStyleName(sourceId);
  }

  function dedupeCatalogKeys(entries) {
    const used = new Set();
    return entries.map(function (entry) {
      const copy = Object.assign({}, entry);
      const baseKey = copy.key || slugifyStyleName(copy.name);
      if (!used.has(baseKey)) {
        used.add(baseKey);
        copy.key = baseKey;
        return copy;
      }
      const suf = sourceSuffix(copy.source);
      let candidate = baseKey + '-' + suf;
      let n = 2;
      while (used.has(candidate)) {
        candidate = baseKey + '-' + suf + '-' + (n++);
      }
      used.add(candidate);
      copy.key = candidate;
      if (copy.pointer && typeof copy.pointer === 'object') {
        copy.pointer = Object.assign({}, copy.pointer, { key: copy.key });
      }
      return copy;
    });
  }

  function findCatalogMatches(catalog, rawQuery) {
    const list = Array.isArray(catalog) ? catalog : [];
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) return [];

    let sourceFilter = null;
    let query = trimmed;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx > 0) {
      const prefix = trimmed.slice(0, colonIdx).trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(SOURCE_ALIAS_MAP, prefix)) {
        sourceFilter = SOURCE_ALIAS_MAP[prefix];
        query = trimmed.slice(colonIdx + 1).trim();
      }
    }

    const pool = sourceFilter
      ? list.filter(function (item) { return item && item.source === sourceFilter; })
      : list;

    if (!query) return pool.slice();

    const q = query.toLowerCase();
    const qSlug = slugifyStyleName(query);
    const numRaw = q.startsWith('#') ? q.slice(1) : q;
    const qNum = /^\d+$/.test(numRaw) ? String(parseInt(numRaw, 10)).padStart(3, '0') : null;

    // 1. Exact key or exact name match
    const exact = pool.filter(function (item) {
      if (!item) return false;
      return item.key === q || item.key === qSlug || item.name.toLowerCase() === q;
    });
    if (exact.length > 0) return exact;

    // 2. Number match (exact within source or across pool)
    if (qNum) {
      const byNum = pool.filter(function (item) { return item && item.num === qNum; });
      if (byNum.length > 0) return byNum;
    }

    // 3. Partial substring match
    return pool.filter(function (item) {
      if (!item) return false;
      return (
        item.name.toLowerCase().indexOf(q) !== -1 ||
        item.key.indexOf(qSlug) !== -1
      );
    });
  }

  return Object.freeze({
    DESIGN_STYLE_SOURCES,
    slugifyStyleName,
    toHexColor,
    shiftHex,
    isDarkColor,
    parseRawPresetsCatalog,
    parseGeneralDesignCatalog,
    parseIconDesignCatalog,
    parseDesignCatalog,
    dedupeCatalogKeys,
    findCatalogMatches
  });
});
