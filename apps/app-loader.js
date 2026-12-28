/* ==========================================================================
   apps/app-loader.js — Blob-URL Rewrite Loader for Installed ZIP Apps
   Zero external dependencies. Works in browser (window.AppLoader) and Node.js.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AppLoader = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SANDBOX_CSP =
    "default-src blob: data:; script-src blob: data: 'unsafe-inline'; style-src blob: data: 'unsafe-inline'; img-src blob: data:; connect-src blob: data:; font-src blob: data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none';";

  const SANDBOX_ATTR = 'allow-scripts allow-forms allow-modals';
  const SANDBOX_STORAGE_ATTR = 'allow-scripts allow-forms allow-modals allow-same-origin';

  const iconUrlCache = new Map();

  /* --------------------------------------------------------------------------
     Path Resolution
     -------------------------------------------------------------------------- */

  function isExternalOrSpecialRef(ref) {
    const trimmed = String(ref || '').trim();
    if (!trimmed) return true;
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) return true;
    return /^(?:https?|mailto|tel|data|blob|javascript|about):/i.test(trimmed);
  }

  function resolveRelativePath(baseFilePath, ref) {
    if (typeof ref !== 'string') return null;
    const trimmed = ref.trim();
    if (isExternalOrSpecialRef(trimmed)) return null;

    let pathPart = trimmed;
    let suffix = '';
    const qIdx = pathPart.indexOf('?');
    const hIdx = pathPart.indexOf('#');
    let splitIdx = -1;
    if (qIdx >= 0 && hIdx >= 0) splitIdx = Math.min(qIdx, hIdx);
    else if (qIdx >= 0) splitIdx = qIdx;
    else if (hIdx >= 0) splitIdx = hIdx;
    if (splitIdx >= 0) {
      suffix = pathPart.slice(splitIdx);
      pathPart = pathPart.slice(0, splitIdx);
    }

    if (!pathPart) return null;

    try {
      pathPart = decodeURIComponent(pathPart);
    } catch (_ignore) {
      // Keep original pathPart
    }

    const normalizedBase = String(baseFilePath || '').replace(/^\/+/, '');
    const baseSlash = normalizedBase.lastIndexOf('/');
    const baseDir = baseSlash >= 0 ? normalizedBase.slice(0, baseSlash) : '';

    const rawSegments = pathPart.startsWith('/')
      ? pathPart.slice(1).split('/')
      : (baseDir ? baseDir.split('/') : []).concat(pathPart.split('/'));

    const stack = [];
    for (let i = 0; i < rawSegments.length; i++) {
      const seg = rawSegments[i];
      if (!seg || seg === '.') continue;
      if (seg === '..') {
        if (stack.length === 0) return null;
        stack.pop();
      } else {
        stack.push(seg);
      }
    }

    if (stack.length === 0) return null;
    return { path: stack.join('/'), suffix: suffix };
  }

  function lookupUrl(urlMap, basePath, ref) {
    const resolved = resolveRelativePath(basePath, ref);
    if (!resolved) return null;
    if (Object.prototype.hasOwnProperty.call(urlMap, resolved.path)) {
      return urlMap[resolved.path] + resolved.suffix;
    }
    return null;
  }

  function getFileExt(path) {
    const base = path.slice(path.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');
    return dot >= 0 ? base.slice(dot).toLowerCase() : '';
  }

  /* --------------------------------------------------------------------------
     CSS, JS, HTML Rewriters
     -------------------------------------------------------------------------- */

  function rewriteCssUrls(cssText, cssPath, urlMap) {
    if (!cssText) return '';
    let out = cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (match, quote, rawUrl) {
      const mapped = lookupUrl(urlMap, cssPath, rawUrl);
      if (!mapped) return match;
      const q = quote || '"';
      return 'url(' + q + mapped + q + ')';
    });

    out = out.replace(/@import\s+(['"])([^'"]+)\1/gi, function (match, quote, rawUrl) {
      const mapped = lookupUrl(urlMap, cssPath, rawUrl);
      if (!mapped) return match;
      return '@import ' + quote + mapped + quote;
    });

    return out;
  }

  function rewriteJsImports(jsText, jsPath, urlMap) {
    if (!jsText) return '';
    // Static import/export ... from 'specifier' (bounded to avoid crossing statements/strings or ReDoS)
    let out = jsText.replace(
      /(\b(?:import|export)\s+(?:[^{};'"\r\n]{0,200}\s+from\s+|\{[^};'"\r\n]{0,500}\}\s+from\s+)?)(['"])([^'"]+)\2/g,
      function (match, prefix, quote, spec) {
        // Avoid rewriting bare words or statements where prefix doesn't actually end in from/import
        const trimmedPrefix = prefix.trimEnd();
        if (!/\bfrom$/.test(trimmedPrefix) && !/\bimport$/.test(trimmedPrefix)) {
          return match;
        }
        const mapped = lookupUrl(urlMap, jsPath, spec);
        if (!mapped) return match;
        return prefix + quote + mapped + quote;
      }
    );

    // Dynamic import('specifier')
    out = out.replace(/(\bimport\s*\(\s*)(['"])([^'"]+)\2(\s*\))/g, function (match, open, quote, spec, close) {
      const mapped = lookupUrl(urlMap, jsPath, spec);
      if (!mapped) return match;
      return open + quote + mapped + quote + close;
    });

    return out;
  }

  function createSessionToken() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    return Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
  }

  function buildRuntimeShim(urlMap, basePath, sessionToken) {
    const serializedMap = JSON.stringify(urlMap || {});
    const serializedBase = JSON.stringify(basePath || 'index.html');
    const serializedToken = JSON.stringify(typeof sessionToken === 'string' ? sessionToken : '');
    return [
      '(function () {',
      '  "use strict";',
      '  var MAP = ' + serializedMap + ';',
      '  var BASE = ' + serializedBase + ';',
      '  var SESSION_TOKEN = ' + serializedToken + ';',
      '  function resolveLocal(ref) {',
      '    if (typeof ref !== "string") return null;',
      '    var trimmed = ref.trim();',
      '    if (!trimmed || trimmed.charAt(0) === "#" || trimmed.indexOf("//") === 0) return null;',
      '    if (/^(?:https?|mailto|tel|data|blob|javascript|about):/i.test(trimmed)) return null;',
      '    var pathPart = trimmed;',
      '    var suffix = "";',
      '    var qi = pathPart.indexOf("?");',
      '    var hi = pathPart.indexOf("#");',
      '    var si = (qi >= 0 && hi >= 0) ? Math.min(qi, hi) : (qi >= 0 ? qi : hi);',
      '    if (si >= 0) { suffix = pathPart.slice(si); pathPart = pathPart.slice(0, si); }',
      '    try { pathPart = decodeURIComponent(pathPart); } catch (_e) {}',
      '    var bs = BASE.lastIndexOf("/");',
      '    var bdir = bs >= 0 ? BASE.slice(0, bs) : "";',
      '    var parts = pathPart.charAt(0) === "/" ? pathPart.slice(1).split("/") : (bdir ? bdir.split("/") : []).concat(pathPart.split("/"));',
      '    var stack = [];',
      '    for (var i = 0; i < parts.length; i++) {',
      '      var s = parts[i];',
      '      if (!s || s === ".") continue;',
      '      if (s === "..") { if (!stack.length) return null; stack.pop(); }',
      '      else stack.push(s);',
      '    }',
      '    var key = stack.join("/");',
      '    return Object.prototype.hasOwnProperty.call(MAP, key) ? MAP[key] + suffix : null;',
      '  }',
      '  if (typeof window.fetch === "function") {',
      '    var origFetch = window.fetch.bind(window);',
      '    window.fetch = function (input, init) {',
      '      if (typeof input === "string") {',
      '        var mapped = resolveLocal(input);',
      '        if (mapped) return origFetch(mapped, init);',
      '      } else if (typeof URL !== "undefined" && input instanceof URL) {',
      '        var mappedUrl = resolveLocal(input.pathname + input.search + input.hash);',
      '        if (mappedUrl) return origFetch(mappedUrl, init);',
      '      } else if (input && typeof input.url === "string") {',
      '        var mappedReq = resolveLocal(input.url);',
      '        if (mappedReq) return origFetch(mappedReq, init);',
      '      }',
      '      return origFetch(input, init);',
      '    };',
      '  }',
      '  if (typeof XMLHttpRequest !== "undefined" && XMLHttpRequest.prototype && XMLHttpRequest.prototype.open) {',
      '    var origOpen = XMLHttpRequest.prototype.open;',
      '    XMLHttpRequest.prototype.open = function (method, url) {',
      '      var mapped = typeof url === "string" ? resolveLocal(url) : null;',
      '      var args = Array.prototype.slice.call(arguments);',
      '      if (mapped) args[1] = mapped;',
      '      return origOpen.apply(this, args);',
      '    };',
      '  }',
      '  if (window !== window.top) {',
      '    var closeNotified = false;',
      '    var internalNavPending = false;',
      '    var internalNavTimer = null;',
      '    function notifyHostClose(reason) {',
      '      if (closeNotified) return;',
      '      closeNotified = true;',
      '      try {',
      '        window.parent.postMessage({',
      '          type: "carnsi:installed-app-unload",',
      '          reason: reason,',
      '          sessionToken: SESSION_TOKEN',
      '        }, "*");',
      '      } catch (_e) {}',
      '    }',
      '    document.addEventListener("click", function (e) {',
      '      var el = e.target;',
      '      while (el && (!el.tagName || el.tagName.toUpperCase() !== "A")) el = el.parentElement || el.parentNode;',
      '      if (!el || el.hasAttribute("download") || !el.hasAttribute("href")) return;',
      '      var target = (el.getAttribute("target") || "").toLowerCase();',
      '      if (target && target !== "_self") return;',
      '      var href = (el.getAttribute("href") || "").trim();',
      '      if (/^blob:/i.test(href) || resolveLocal(href)) {',
      '        internalNavPending = true;',
      '        if (internalNavTimer) clearTimeout(internalNavTimer);',
      '        internalNavTimer = setTimeout(function () { internalNavPending = false; }, 1500);',
      '      }',
      '    }, true);',
      '    document.addEventListener("click", function (e) {',
      '      if (e.defaultPrevented) return;',
      '      if (typeof e.button === "number" && e.button !== 0) return;',
      '      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;',
      '      var el = e.target;',
      '      while (el && (!el.tagName || el.tagName.toUpperCase() !== "A")) el = el.parentElement || el.parentNode;',
      '      if (!el || el.hasAttribute("download") || !el.hasAttribute("href")) return;',
      '      var target = (el.getAttribute("target") || "").toLowerCase();',
      '      if (target && target !== "_self") return;',
      '      var href = (el.getAttribute("href") || "").trim();',
      '      if (!href || href.charAt(0) === "#" || href.indexOf("//") === 0) return;',
      '      if (/^(?:https?|mailto|tel|data|blob|javascript|about):/i.test(href)) return;',
      '      if (resolveLocal(href)) return;',
      '      e.preventDefault();',
      '      notifyHostClose("link");',
      '    }, false);',
      '    window.close = function () {',
      '      notifyHostClose("close");',
      '    };',
      '    window.addEventListener("beforeunload", function () {',
      '      if (internalNavPending) return;',
      '      notifyHostClose("beforeunload");',
      '    });',
      '    window.addEventListener("pagehide", function () {',
      '      if (internalNavPending) return;',
      '      notifyHostClose("pagehide");',
      '    });',
      '  }',
      '  (function () {',
      '    if (window.__carnsiNoZoomInstalled) return;',
      '    window.__carnsiNoZoomInstalled = true;',
      '    var meta = document.querySelector && document.querySelector(\'meta[name="viewport"]\');',
      '    if (meta) {',
      '      var cur = meta.getAttribute("content") || "width=device-width, initial-scale=1.0";',
      '      var parts = cur.split(",").map(function (p) { return p.trim(); }).filter(Boolean);',
      '      var hasMax = false, hasUser = false;',
      '      parts = parts.map(function (p) {',
      '        if (/^maximum-scale\\s*=/i.test(p)) { hasMax = true; return "maximum-scale=1.0"; }',
      '        if (/^user-scalable\\s*=/i.test(p)) { hasUser = true; return "user-scalable=no"; }',
      '        return p;',
      '      });',
      '      if (!hasMax) parts.push("maximum-scale=1.0");',
      '      if (!hasUser) parts.push("user-scalable=no");',
      '      var upd = parts.join(", ");',
      '      if (upd !== cur) meta.setAttribute("content", upd);',
      '    }',
      '    function setTA(el) {',
      '      if (el && el.style && el.style.touchAction !== "none") el.style.touchAction = "pan-x pan-y";',
      '    }',
      '    setTA(document.documentElement);',
      '    if (document.body) setTA(document.body);',
      '    else document.addEventListener("DOMContentLoaded", function () { setTA(document.body); });',
      '    var stopG = function (e) { if (e && e.preventDefault) e.preventDefault(); };',
      '    document.addEventListener("gesturestart", stopG, { passive: false });',
      '    document.addEventListener("gesturechange", stopG, { passive: false });',
      '    document.addEventListener("gestureend", stopG, { passive: false });',
      '    document.addEventListener("touchmove", function (e) {',
      '      if (e && ((e.touches && e.touches.length > 1) || (typeof e.scale === "number" && e.scale !== 1))) {',
      '        if (e.preventDefault) e.preventDefault();',
      '      }',
      '    }, { passive: false });',
      '    window.addEventListener("wheel", function (e) {',
      '      if (e && (e.ctrlKey || e.metaKey) && e.preventDefault) e.preventDefault();',
      '    }, { passive: false });',
      '    var zKeys = { "+": true, "=": true, "-": true, "_": true, "0": true };',
      '    var zCodes = { Equal: true, Minus: true, NumpadAdd: true, NumpadSubtract: true, Digit0: true, Numpad0: true };',
      '    window.addEventListener("keydown", function (e) {',
      '      if (e && (e.ctrlKey || e.metaKey) && !e.altKey && (zKeys[e.key] || zCodes[e.code]) && e.preventDefault) {',
      '        e.preventDefault();',
      '      }',
      '    });',
      '  })();',
      '})();'
    ].join('\n');
  }

  function rewriteSrcset(srcsetValue, htmlPath, urlMap) {
    if (!srcsetValue) return srcsetValue;
    return srcsetValue.split(',').map(function (part) {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const match = trimmed.match(/^(\S+)([\s\S]*)$/);
      if (!match) return part;
      const mapped = lookupUrl(urlMap, htmlPath, match[1]);
      return mapped ? mapped + match[2] : trimmed;
    }).join(', ');
  }

  function escapeAttr(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;');
  }

  function rewriteHtmlDocumentRegex(htmlText, htmlPath, urlMap, shimBlobUrl, csp) {
    let out = htmlText.replace(
      /\b(src|href|poster)\s*=\s*(["'])([^"']*)\2/gi,
      function (match, attr, quote, val) {
        const mapped = lookupUrl(urlMap, htmlPath, val);
        if (!mapped) return match;
        return attr + '=' + quote + mapped + quote;
      }
    );

    out = out.replace(/\bsrcset\s*=\s*(["'])([^"']*)\1/gi, function (match, quote, val) {
      return 'srcset=' + quote + rewriteSrcset(val, htmlPath, urlMap) + quote;
    });

    out = out.replace(/<meta\b[^>]*http-equiv\s*=\s*(["']?)content-security-policy\1[^>]*>/gi, '');

    const inject =
      '\n<meta http-equiv="Content-Security-Policy" content="' + escapeAttr(csp) + '">' +
      (shimBlobUrl ? '\n<script src="' + escapeAttr(shimBlobUrl) + '"></script>' : '');

    if (/<head[^>]*>/i.test(out)) {
      out = out.replace(/<head[^>]*>/i, function (tag) {
        return tag + inject;
      });
    } else if (/<html[^>]*>/i.test(out)) {
      out = out.replace(/<html[^>]*>/i, function (tag) {
        return tag + '<head>' + inject + '</head>';
      });
    } else {
      out = inject + '\n' + out;
    }

    return out;
  }

  function shouldUseDataUrls() {
    return (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'file:'
    );
  }

  function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function textToDataUrl(text, mimeType) {
    const mime = mimeType || 'text/plain; charset=utf-8';
    if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(String(text || ''));
      return 'data:' + mime + ';base64,' + bytesToBase64(bytes);
    }
    return 'data:' + mime + ',' + encodeURIComponent(String(text || ''));
  }

  async function blobToDataUrl(blob) {
    if (blob && typeof blob.arrayBuffer === 'function' && typeof btoa === 'function') {
      const buf = await blob.arrayBuffer();
      const mime = (blob && blob.type) || 'application/octet-stream';
      return 'data:' + mime + ';base64,' + bytesToBase64(new Uint8Array(buf));
    }
    const text = await readBlobText(blob);
    return textToDataUrl(text, (blob && blob.type) || 'text/plain; charset=utf-8');
  }

  function isExecutableScriptType(typeAttr) {
    const t = String(typeAttr || '').trim().toLowerCase();
    if (!t) return true;
    const base = t.split(';')[0].trim();
    return (
      base === 'text/javascript' ||
      base === 'application/javascript' ||
      base === 'text/ecmascript' ||
      base === 'application/ecmascript' ||
      base === 'module'
    );
  }

  function rewriteHtmlDocument(htmlText, htmlPath, urlMap, shimBlobUrl, cspContent, makeTextResourceUrl) {
    const csp = cspContent || DEFAULT_SANDBOX_CSP;
    if (typeof DOMParser === 'undefined') {
      return rewriteHtmlDocumentRegex(htmlText, htmlPath, urlMap, shimBlobUrl, csp);
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');

    // Strip any author CSP meta tags so our strict sandbox CSP is authoritative
    const oldCsps = doc.querySelectorAll('meta[http-equiv="Content-Security-Policy" i]');
    oldCsps.forEach(function (el) { el.remove(); });

    ['src', 'href', 'poster'].forEach(function (attr) {
      const nodes = doc.querySelectorAll('[' + attr + ']');
      nodes.forEach(function (el) {
        const raw = el.getAttribute(attr);
        const mapped = lookupUrl(urlMap, htmlPath, raw);
        if (mapped) {
          el.setAttribute(attr, mapped);
        } else if (
          raw &&
          !isExternalOrSpecialRef(raw) &&
          (
            (attr === 'src' && el.tagName === 'SCRIPT') ||
            (attr === 'href' && el.tagName === 'LINK' && /\bstylesheet\b/i.test(el.getAttribute('rel') || ''))
          )
        ) {
          // Drop unresolvable local script/stylesheet references (e.g. ../../js/loader.js)
          // so missing parent-site resources do not stall DOMContentLoaded in blob: iframes.
          if (el.parentNode) el.parentNode.removeChild(el);
        }
      });
    });

    doc.querySelectorAll('[srcset]').forEach(function (el) {
      const raw = el.getAttribute('srcset');
      if (raw) {
        el.setAttribute('srcset', rewriteSrcset(raw, htmlPath, urlMap));
      }
    });

    doc.querySelectorAll('style').forEach(function (styleEl) {
      if (styleEl.textContent) {
        const rewrittenCss = rewriteCssUrls(styleEl.textContent, htmlPath, urlMap);
        if (typeof makeTextResourceUrl === 'function') {
          const cssUrl = makeTextResourceUrl(rewrittenCss, 'text/css; charset=utf-8');
          const linkEl = doc.createElement('link');
          linkEl.setAttribute('rel', 'stylesheet');
          linkEl.setAttribute('href', cssUrl);
          if (styleEl.hasAttribute('media')) {
            linkEl.setAttribute('media', styleEl.getAttribute('media'));
          }
          styleEl.parentNode.replaceChild(linkEl, styleEl);
        } else {
          styleEl.textContent = rewrittenCss;
        }
      }
    });

    if (typeof makeTextResourceUrl === 'function') {
      // Externalize inline executable <script> blocks into blob:/data: URLs so they run
      // under the host page's strict script-src 'self' blob: data: CSP (no 'unsafe-inline').
      doc.querySelectorAll('script').forEach(function (scriptEl) {
        if (scriptEl.hasAttribute('src')) return;
        const typeAttr = scriptEl.getAttribute('type');
        if (!isExecutableScriptType(typeAttr)) return;
        const code = scriptEl.textContent;
        if (!code || !code.trim()) return;
        const rewrittenJs = rewriteJsImports(code, htmlPath, urlMap);
        const jsUrl = makeTextResourceUrl(rewrittenJs, 'text/javascript; charset=utf-8');
        const replacement = doc.createElement('script');
        Array.prototype.forEach.call(scriptEl.attributes, function (attr) {
          if (attr.name.toLowerCase() !== 'integrity' && attr.name.toLowerCase() !== 'nonce') {
            replacement.setAttribute(attr.name, attr.value);
          }
        });
        replacement.setAttribute('src', jsUrl);
        scriptEl.parentNode.replaceChild(replacement, scriptEl);
      });
    }

    doc.querySelectorAll('[style]').forEach(function (el) {
      const inlineStyle = el.getAttribute('style');
      if (inlineStyle && inlineStyle.indexOf('url(') !== -1) {
        el.setAttribute('style', rewriteCssUrls(inlineStyle, htmlPath, urlMap));
      }
    });

    let head = doc.head;
    if (!head) {
      head = doc.createElement('head');
      if (doc.documentElement.firstChild) {
        doc.documentElement.insertBefore(head, doc.documentElement.firstChild);
      } else {
        doc.documentElement.appendChild(head);
      }
    }

    const cspMeta = doc.createElement('meta');
    cspMeta.setAttribute('http-equiv', 'Content-Security-Policy');
    cspMeta.setAttribute('content', csp);

    if (shimBlobUrl) {
      const shimScript = doc.createElement('script');
      shimScript.setAttribute('src', shimBlobUrl);
      head.insertBefore(shimScript, head.firstChild);
    }
    head.insertBefore(cspMeta, head.firstChild);

    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  /* --------------------------------------------------------------------------
     Session Lifecycle
     -------------------------------------------------------------------------- */

  async function readBlobText(blob) {
    if (blob && typeof blob.text === 'function') {
      return blob.text();
    }
    return String(blob || '');
  }

  async function createAppSession(slug, files) {
    const createdUrls = [];
    const urlMap = Object.create(null);

    const useDataUrls = shouldUseDataUrls();
    const trackBlob = function (blob) {
      const url = URL.createObjectURL(blob);
      createdUrls.push(url);
      return url;
    };
    const makeTextResourceUrl = function (text, mimeType) {
      if (useDataUrls) {
        return textToDataUrl(text, mimeType);
      }
      return trackBlob(new Blob([text], { type: mimeType }));
    };

    const assetFiles = [];
    const cssFiles = [];
    const jsFiles = [];
    const htmlFiles = [];

    (files || []).forEach(function (file) {
      const ext = getFileExt(file.path);
      if (ext === '.css') cssFiles.push(file);
      else if (ext === '.js') jsFiles.push(file);
      else if (ext === '.html') htmlFiles.push(file);
      else assetFiles.push(file);
    });

    // 1. Static assets (.png, .jpg, .svg, .json, .xml, .txt)
    for (let i = 0; i < assetFiles.length; i++) {
      const f = assetFiles[i];
      urlMap[f.path] = useDataUrls ? await blobToDataUrl(f.blob) : trackBlob(f.blob);
    }

    // 2. CSS files (rewrite url() and @import referencing assets and sibling stylesheets)
    const cssTexts = [];
    for (let i = 0; i < cssFiles.length; i++) {
      cssTexts.push(await readBlobText(cssFiles[i].blob));
    }
    const cssDone = new Array(cssFiles.length).fill(false);
    for (let pass = 0; pass < cssFiles.length; pass++) {
      let progress = false;
      for (let i = 0; i < cssFiles.length; i++) {
        if (cssDone[i]) continue;
        const f = cssFiles[i];
        const depsReady = cssFiles.every(function (other, j) {
          if (i === j || cssDone[j]) return true;
          return cssTexts[i].indexOf(other.path.slice(other.path.lastIndexOf('/') + 1)) === -1;
        });
        if (depsReady || pass === cssFiles.length - 1) {
          const rewritten = rewriteCssUrls(cssTexts[i], f.path, urlMap);
          urlMap[f.path] = makeTextResourceUrl(rewritten, 'text/css; charset=utf-8');
          cssDone[i] = true;
          progress = true;
        }
      }
      if (!progress) break;
    }

    // 3. JS files (rewrite local static/dynamic imports, leaves first)
    const jsTexts = [];
    for (let i = 0; i < jsFiles.length; i++) {
      jsTexts.push(await readBlobText(jsFiles[i].blob));
    }
    const jsDone = new Array(jsFiles.length).fill(false);
    for (let pass = 0; pass < jsFiles.length; pass++) {
      let progress = false;
      for (let i = 0; i < jsFiles.length; i++) {
        if (jsDone[i]) continue;
        const f = jsFiles[i];
        const depsReady = jsFiles.every(function (other, j) {
          if (i === j || jsDone[j]) return true;
          const base = other.path.slice(other.path.lastIndexOf('/') + 1);
          return jsTexts[i].indexOf(base) === -1;
        });
        if (depsReady || pass === jsFiles.length - 1) {
          const rewritten = rewriteJsImports(jsTexts[i], f.path, urlMap);
          urlMap[f.path] = makeTextResourceUrl(rewritten, 'text/javascript; charset=utf-8');
          jsDone[i] = true;
          progress = true;
        }
      }
      if (!progress) break;
    }

    // 4. Runtime shim (fetch / XHR interceptor + host close notification on unload)
    const sessionToken = createSessionToken();
    const indexHtmlFile = htmlFiles.find(function (hf) { return hf.path.toLowerCase() === 'index.html'; })
      || htmlFiles.slice().sort(function (a, b) {
        const aDepth = a.path.indexOf('/') === -1 ? 0 : 1;
        const bDepth = b.path.indexOf('/') === -1 ? 0 : 1;
        if (aDepth !== bDepth) return aDepth - bDepth;
        return a.path.toLowerCase().localeCompare(b.path.toLowerCase());
      })[0];
    const shimBasePath = indexHtmlFile ? indexHtmlFile.path : 'index.html';

    // 5. HTML files (non-entry first so links and runtime shim MAP resolve sibling HTML pages, then entry file)
    htmlFiles.sort(function (a, b) {
      const aIdx = a.path === shimBasePath ? 1 : 0;
      const bIdx = b.path === shimBasePath ? 1 : 0;
      return aIdx - bIdx;
    });

    const htmlTexts = [];
    for (let i = 0; i < htmlFiles.length; i++) {
      htmlTexts.push(await readBlobText(htmlFiles[i].blob));
    }

    let entryUrl = '';
    let entryHtml = '';
    for (let i = 0; i < htmlFiles.length; i++) {
      const f = htmlFiles[i];
      const htmlText = htmlTexts[i];
      const fileShimUrl = makeTextResourceUrl(buildRuntimeShim(urlMap, f.path, sessionToken), 'text/javascript; charset=utf-8');
      const rewritten = rewriteHtmlDocument(htmlText, f.path, urlMap, fileShimUrl, DEFAULT_SANDBOX_CSP, makeTextResourceUrl);
      const blobUrl = trackBlob(new Blob([rewritten], { type: 'text/html; charset=utf-8' }));
      urlMap[f.path] = blobUrl;
      if (f.path === shimBasePath) {
        entryUrl = blobUrl;
        entryHtml = rewritten;
      }
    }

    // Re-generate sibling HTML shims when multiple HTML pages exist so every page's MAP knows all HTML siblings.
    if (htmlFiles.length > 1) {
      for (let i = 0; i < htmlFiles.length; i++) {
        const f = htmlFiles[i];
        if (f.path === shimBasePath) continue;
        const fullShimUrl = makeTextResourceUrl(buildRuntimeShim(urlMap, f.path, sessionToken), 'text/javascript; charset=utf-8');
        const rewritten = rewriteHtmlDocument(htmlTexts[i], f.path, urlMap, fullShimUrl, DEFAULT_SANDBOX_CSP, makeTextResourceUrl);
        urlMap[f.path] = trackBlob(new Blob([rewritten], { type: 'text/html; charset=utf-8' }));
      }
      const entryIdx = htmlFiles.findIndex(function (hf) { return hf.path === shimBasePath; });
      if (entryIdx >= 0) {
        const entryShimUrl = makeTextResourceUrl(buildRuntimeShim(urlMap, shimBasePath, sessionToken), 'text/javascript; charset=utf-8');
        entryHtml = rewriteHtmlDocument(htmlTexts[entryIdx], shimBasePath, urlMap, entryShimUrl, DEFAULT_SANDBOX_CSP, makeTextResourceUrl);
        entryUrl = trackBlob(new Blob([entryHtml], { type: 'text/html; charset=utf-8' }));
        urlMap[shimBasePath] = entryUrl;
      }
    }

    if (!entryUrl && htmlFiles.length > 0) {
      entryUrl = urlMap[htmlFiles[0].path];
    }

    let revoked = false;
    return {
      slug: slug,
      token: sessionToken,
      entryUrl: entryUrl,
      entryHtml: entryHtml,
      revoke: function () {
        if (revoked) return;
        revoked = true;
        for (let i = 0; i < createdUrls.length; i++) {
          try { URL.revokeObjectURL(createdUrls[i]); } catch (_ignore) { /* ignore */ }
        }
        createdUrls.length = 0;
      }
    };
  }

  async function mountInstalledApp(slug) {
    if (typeof window === 'undefined' || !window.AppStore) {
      throw new Error('AppStore is not available.');
    }
    const files = await window.AppStore.getAppFiles(slug);
    if (!files || files.length === 0) {
      throw new Error('No files found for installed app "' + slug + '".');
    }
    return createAppSession(slug, files);
  }

  function cacheInstalledIcon(slug, iconBlob) {
    if (!slug || !iconBlob) return null;
    if (iconUrlCache.has(slug)) {
      return iconUrlCache.get(slug);
    }
    const url = URL.createObjectURL(iconBlob);
    iconUrlCache.set(slug, url);
    return url;
  }

  function getInstalledIconUrl(slug) {
    return iconUrlCache.get(slug) || null;
  }

  function revokeInstalledIconUrl(slug) {
    const existing = iconUrlCache.get(slug);
    if (existing) {
      try { URL.revokeObjectURL(existing); } catch (_ignore) { /* ignore */ }
      iconUrlCache.delete(slug);
    }
  }

  function revokeAllIconUrls() {
    iconUrlCache.forEach(function (url) {
      try { URL.revokeObjectURL(url); } catch (_ignore) { /* ignore */ }
    });
    iconUrlCache.clear();
  }

  return {
    DEFAULT_SANDBOX_CSP: DEFAULT_SANDBOX_CSP,
    SANDBOX_ATTR: SANDBOX_ATTR,
    SANDBOX_STORAGE_ATTR: SANDBOX_STORAGE_ATTR,
    resolveRelativePath: resolveRelativePath,
    rewriteCssUrls: rewriteCssUrls,
    rewriteJsImports: rewriteJsImports,
    buildRuntimeShim: buildRuntimeShim,
    rewriteHtmlDocument: rewriteHtmlDocument,
    createAppSession: createAppSession,
    mountInstalledApp: mountInstalledApp,
    cacheInstalledIcon: cacheInstalledIcon,
    getInstalledIconUrl: getInstalledIconUrl,
    revokeInstalledIconUrl: revokeInstalledIconUrl,
    revokeAllIconUrls: revokeAllIconUrls
  };
});
