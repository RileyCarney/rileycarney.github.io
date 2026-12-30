/* ==========================================================================
   apps/browser/browser-core.js
   Pure URL normalization, tab history, bookmark, and history helpers.
   Zero external dependencies. Works in browser (window.BrowserCore) and Node.js.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BrowserCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const HOME_URL = 'about:home';
  const MAX_HISTORY = 200;

  const SEARCH_ENGINES = {
    wikipedia: {
      id: 'wikipedia',
      label: 'Wikipedia',
      note: 'Embed-friendly',
      urlTemplate: 'https://en.wikipedia.org/w/index.php?search={q}'
    },
    duckduckgo: {
      id: 'duckduckgo',
      label: 'DuckDuckGo (Lite)',
      note: 'May require new tab',
      urlTemplate: 'https://lite.duckduckgo.com/lite/?q={q}'
    },
    brave: {
      id: 'brave',
      label: 'Brave Search',
      note: 'May require new tab',
      urlTemplate: 'https://search.brave.com/search?q={q}'
    },
    google: {
      id: 'google',
      label: 'Google',
      note: 'Blocks iframe (open in tab)',
      urlTemplate: 'https://www.google.com/search?q={q}'
    },
    bing: {
      id: 'bing',
      label: 'Bing',
      note: 'May require new tab',
      urlTemplate: 'https://www.bing.com/search?q={q}'
    }
  };

  const DEFAULT_BOOKMARKS = [
    {
      title: 'Wikipedia',
      url: 'https://en.wikipedia.org/wiki/Main_Page',
      tag: 'Embeds well'
    },
    {
      title: 'CERN First Web',
      url: 'https://info.cern.ch/hypertext/WWW/TheProject.html',
      tag: 'Classic'
    },
    {
      title: 'OpenStreetMap',
      url: 'https://www.openstreetmap.org/export/embed.html',
      tag: 'Map'
    },
    {
      title: 'Archive.org',
      url: 'https://archive.org',
      tag: 'Web Archive'
    },
    {
      title: 'Example',
      url: 'https://example.com',
      tag: 'Test'
    },
    {
      title: 'MDN Docs',
      url: 'https://developer.mozilla.org/en-US/',
      tag: 'Docs'
    },
    {
      title: 'carn.si Home',
      url: '../../index.html',
      tag: 'Local'
    }
  ];

  const BLOCKED_SCHEMES = /^(?:javascript|vbscript|data|file|blob|chrome|edge|about):/i;
  const HTTP_SCHEME = /^https?:\/\//i;
  const INTERNAL_PATH = /^(?:\.\.?\/|\/(?!\/))/;
  const LIKELY_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\]|(?:\d{1,3}\.){3}\d{1,3}|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)(?::\d{1,5})?(?:[/?#].*)?$/i;

  function safeSearchEngine(engineId) {
    if (engineId && Object.prototype.hasOwnProperty.call(SEARCH_ENGINES, engineId)) {
      return SEARCH_ENGINES[engineId];
    }
    return SEARCH_ENGINES.wikipedia;
  }

  function isHomeUrl(url) {
    const trimmed = String(url || '').trim().toLowerCase();
    return !trimmed || trimmed === HOME_URL || trimmed === 'about:blank' || trimmed === 'about:newtab';
  }

  function normalizeInput(rawInput, searchEngineId) {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed || isHomeUrl(trimmed)) {
      return { ok: true, type: 'home', url: HOME_URL, display: '' };
    }

    if (BLOCKED_SCHEMES.test(trimmed)) {
      return {
        ok: false,
        error: 'Blocked unsupported or unsafe URL scheme.',
        raw: trimmed
      };
    }

    if (INTERNAL_PATH.test(trimmed)) {
      return {
        ok: true,
        type: 'internal',
        url: trimmed,
        display: trimmed
      };
    }

    if (HTTP_SCHEME.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          return { ok: false, error: 'Only http:// and https:// URLs are allowed.', raw: trimmed };
        }
        return {
          ok: true,
          type: 'web',
          url: parsed.href,
          display: parsed.href
        };
      } catch (_err) {
        return { ok: false, error: 'Invalid URL syntax.', raw: trimmed };
      }
    }

    // Bare domain / localhost / IP without whitespace
    if (!/\s/.test(trimmed) && LIKELY_HOST.test(trimmed)) {
      const isLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(trimmed);
      const candidate = (isLocal ? 'http://' : 'https://') + trimmed;
      try {
        const parsed = new URL(candidate);
        return {
          ok: true,
          type: 'web',
          url: parsed.href,
          display: parsed.href
        };
      } catch (_err) {
        // fall through to search
      }
    }

    const engine = safeSearchEngine(searchEngineId);
    const searchUrl = engine.urlTemplate.replace('{q}', encodeURIComponent(trimmed));
    return {
      ok: true,
      type: 'search',
      query: trimmed,
      engine: engine.id,
      url: searchUrl,
      display: searchUrl
    };
  }

  function isExternalHttpUrl(url) {
    return HTTP_SCHEME.test(String(url || '').trim());
  }

  function getSecurityState(url) {
    if (isHomeUrl(url)) {
      return { level: 'home', label: 'Start Page', short: 'HOME' };
    }
    const str = String(url || '').trim();
    if (INTERNAL_PATH.test(str)) {
      return { level: 'local', label: 'carn.si Local Page', short: 'LOCAL' };
    }
    try {
      const parsed = new URL(str);
      if (parsed.protocol === 'https:') {
        return { level: 'https', label: 'HTTPS Secure Connection', short: 'HTTPS' };
      }
      if (parsed.protocol === 'http:') {
        return { level: 'http', label: 'HTTP Unencrypted Connection', short: 'HTTP' };
      }
    } catch (_err) {
      // ignore
    }
    return { level: 'unknown', label: 'Unknown Protocol', short: 'INFO' };
  }

  function extractDisplayHost(url) {
    if (isHomeUrl(url)) return 'New Tab';
    const str = String(url || '').trim();
    if (INTERNAL_PATH.test(str)) return 'carn.si';
    try {
      const parsed = new URL(str);
      return parsed.hostname.replace(/^www\./i, '');
    } catch (_err) {
      return str;
    }
  }

  function deriveTitle(url, fallbackTitle) {
    if (fallbackTitle && String(fallbackTitle).trim()) {
      return String(fallbackTitle).trim().slice(0, 64);
    }
    if (isHomeUrl(url)) return 'New Tab';
    const str = String(url || '').trim();
    if (INTERNAL_PATH.test(str)) {
      const cleaned = str.replace(/^\.\.?\/?/, '').replace(/\/index\.html$/i, '').replace(/\/$/, '');
      return cleaned ? 'carn.si/' + cleaned : 'carn.si';
    }
    return extractDisplayHost(str);
  }

  let tabCounter = 1;
  function createTabState(options) {
    const opts = options || {};
    const url = opts.url ? String(opts.url) : HOME_URL;
    const title = deriveTitle(url, opts.title);
    const id = opts.id || 'tab-' + (tabCounter++);
    return {
      id: id,
      title: title,
      url: url,
      history: [url],
      historyIndex: 0,
      loading: false,
      showBanner: false,
      error: ''
    };
  }

  function navigateTab(tab, nextUrl, title) {
    const url = nextUrl ? String(nextUrl) : HOME_URL;
    const sliced = tab.history.slice(0, tab.historyIndex + 1);
    if (sliced[sliced.length - 1] !== url) {
      sliced.push(url);
    }
    return Object.assign({}, tab, {
      url: url,
      title: deriveTitle(url, title),
      history: sliced,
      historyIndex: sliced.length - 1,
      loading: !isHomeUrl(url),
      showBanner: isExternalHttpUrl(url),
      error: ''
    });
  }

  function canGoBack(tab) {
    return Boolean(tab && tab.historyIndex > 0);
  }

  function canGoForward(tab) {
    return Boolean(tab && tab.historyIndex < tab.history.length - 1);
  }

  function goBack(tab) {
    if (!canGoBack(tab)) return tab;
    const idx = tab.historyIndex - 1;
    const url = tab.history[idx];
    return Object.assign({}, tab, {
      url: url,
      title: deriveTitle(url),
      historyIndex: idx,
      loading: !isHomeUrl(url),
      showBanner: isExternalHttpUrl(url),
      error: ''
    });
  }

  function goForward(tab) {
    if (!canGoForward(tab)) return tab;
    const idx = tab.historyIndex + 1;
    const url = tab.history[idx];
    return Object.assign({}, tab, {
      url: url,
      title: deriveTitle(url),
      historyIndex: idx,
      loading: !isHomeUrl(url),
      showBanner: isExternalHttpUrl(url),
      error: ''
    });
  }

  function isBookmarked(bookmarks, url) {
    if (!Array.isArray(bookmarks) || isHomeUrl(url)) return false;
    const target = String(url || '').trim();
    return bookmarks.some(function (b) {
      return b && String(b.url || '').trim() === target;
    });
  }

  function toggleBookmark(bookmarks, entry) {
    const list = Array.isArray(bookmarks) ? bookmarks.slice() : [];
    if (!entry || isHomeUrl(entry.url)) return { bookmarks: list, added: false };
    const target = String(entry.url || '').trim();
    const existingIdx = list.findIndex(function (b) {
      return b && String(b.url || '').trim() === target;
    });
    if (existingIdx >= 0) {
      list.splice(existingIdx, 1);
      return { bookmarks: list, added: false };
    }
    list.push({
      title: deriveTitle(target, entry.title),
      url: target,
      tag: entry.tag ? String(entry.tag).slice(0, 24) : extractDisplayHost(target)
    });
    return { bookmarks: list, added: true };
  }

  function addHistoryEntry(history, entry, maxItems) {
    const cap = Number(maxItems) > 0 ? Math.floor(Number(maxItems)) : MAX_HISTORY;
    const list = Array.isArray(history) ? history.slice() : [];
    if (!entry || isHomeUrl(entry.url)) return list;
    const url = String(entry.url || '').trim();
    if (list.length > 0 && list[0].url === url) {
      list[0] = {
        title: deriveTitle(url, entry.title || list[0].title),
        url: url,
        ts: entry.ts || Date.now()
      };
      return list;
    }
    list.unshift({
      title: deriveTitle(url, entry.title),
      url: url,
      ts: entry.ts || Date.now()
    });
    if (list.length > cap) {
      list.length = cap;
    }
    return list;
  }

  return {
    HOME_URL: HOME_URL,
    MAX_HISTORY: MAX_HISTORY,
    SEARCH_ENGINES: SEARCH_ENGINES,
    DEFAULT_BOOKMARKS: DEFAULT_BOOKMARKS,
    isHomeUrl: isHomeUrl,
    isExternalHttpUrl: isExternalHttpUrl,
    normalizeInput: normalizeInput,
    getSecurityState: getSecurityState,
    extractDisplayHost: extractDisplayHost,
    deriveTitle: deriveTitle,
    createTabState: createTabState,
    navigateTab: navigateTab,
    canGoBack: canGoBack,
    canGoForward: canGoForward,
    goBack: goBack,
    goForward: goForward,
    isBookmarked: isBookmarked,
    toggleBookmark: toggleBookmark,
    addHistoryEntry: addHistoryEntry
  };
});
