/* ==========================================================================
   apps/system/ai/docs.js
   CSP-safe static renderer for /openapi.json (zero innerHTML).
   ========================================================================== */
(function () {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderSpec(spec) {
    const summaryEl = document.getElementById('docs-summary');
    const endpointsEl = document.getElementById('docs-endpoints');
    if (summaryEl && spec.info) {
      summaryEl.textContent = (spec.info.summary || spec.info.title) + ' (v' + (spec.info.version || '1.0.0') + ', OpenAPI ' + spec.openapi + ')';
    }
    if (!endpointsEl) return;
    endpointsEl.textContent = '';

    const paths = spec.paths || {};
    const grouped = new Map();

    Object.keys(paths).forEach(function (p) {
      const methods = paths[p] || {};
      Object.keys(methods).forEach(function (m) {
        const op = methods[m];
        const tag = (op && Array.isArray(op.tags) && op.tags[0]) || 'General';
        if (!grouped.has(tag)) grouped.set(tag, []);
        grouped.get(tag).push({ path: p, method: m.toUpperCase(), op: op });
      });
    });

    grouped.forEach(function (items, tag) {
      const card = el('div', 'csai-card');
      card.appendChild(el('div', 'csai-section-label', tag + ' (' + items.length + ')'));

      const list = el('ul', 'csai-action-list');
      items.forEach(function (entry) {
        const li = el('li', 'csai-action-item');
        const row = el('div', 'csai-action-row');
        const badgeCls = entry.method === 'GET' ? 'csai-badge csai-badge-ok'
          : (entry.method === 'DELETE' ? 'csai-badge csai-badge-danger' : 'csai-badge csai-badge-warn');
        row.appendChild(el('span', badgeCls, entry.method));
        row.appendChild(el('code', 'csai-mono', entry.path));
        if (entry.op && entry.op['x-requires-auth']) {
          row.appendChild(el('span', 'csai-badge csai-badge-muted', 'auth'));
        }
        if (entry.op && entry.op['x-webmcp-tool']) {
          row.appendChild(el('span', 'csai-badge csai-badge-muted', 'webmcp: ' + entry.op['x-webmcp-tool']));
        }
        li.appendChild(row);
        if (entry.op && entry.op.summary) {
          li.appendChild(el('div', 'csai-subnote', entry.op.summary));
        }
        list.appendChild(li);
      });

      card.appendChild(list);
      endpointsEl.appendChild(card);
    });
  }

  function init() {
    const keysHost = document.getElementById('docs-api-keys');
    if (keysHost && window.CarnSiApiKeysUI && typeof window.CarnSiApiKeysUI.renderPanel === 'function') {
      window.CarnSiApiKeysUI.renderPanel(keysHost, { defaultScope: '*' });
    }

    fetch('/openapi.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(renderSpec)
      .catch(function (err) {
        const summaryEl = document.getElementById('docs-summary');
        if (summaryEl) {
          summaryEl.textContent = 'Failed to load /openapi.json: ' + (err && err.message ? err.message : String(err));
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
