/* ==========================================================================
   apps/nugget/nugget.js
   Displays every nugget Ri can chat out, along with whether and when each
   nugget was shown to the user.
   ========================================================================== */
(function () {
  'use strict';

  var store = window.RCRiNuggets;
  var dom = {
    count: document.getElementById('nugget-count'),
    remaining: document.getElementById('nugget-remaining'),
    bar: document.getElementById('nugget-bar'),
    barFill: document.getElementById('nugget-bar-fill'),
    tabs: Array.prototype.slice.call(document.querySelectorAll('.nugget-tab')),
    category: document.getElementById('nugget-category'),
    search: document.getElementById('nugget-search'),
    list: document.getElementById('nugget-list'),
    empty: document.getElementById('nugget-empty'),
    wikiModal: document.getElementById('wiki-modal'),
    wikiBackdrop: document.getElementById('wiki-backdrop'),
    wikiClose: document.getElementById('wiki-close'),
    wikiTitle: document.getElementById('wiki-title'),
    wikiBody: document.getElementById('wiki-body')
  };

  var state = {
    statusFilter: 'all', // 'all' | 'seen' | 'unseen'
    categoryFilter: 'all',
    search: '',
    expandedId: null
  };

  var CATEGORY_ICON_PATHS = {
    'Computer History': 'M2 3h12v8H2V3zm1 1v6h10V4H3zm3 8h4v1h2v1H4v-1h2v-1z',
    'Mathematics': 'M3 2h10v2H6l4 4-4 4h7v2H3v-1.5L7.5 8 3 3.5V2z',
    'Puzzles': 'M6 2a2 2 0 0 1 4 0h3v3a2 2 0 0 0 0 4v4H9a2 2 0 0 1-4 0H2V9a2 2 0 0 0 0-4V2h4z',
    'Algorithms': 'M2 3h4v4H2V3zm8 0h4v4h-4V3zM6 5h4v1H6V5zM7.5 7h1v3h-1V7zM5 10h6v4H5v-4z'
  };

  function createCategoryIcon(category) {
    var pathData = CATEGORY_ICON_PATHS[category];
    if (!pathData) return null;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', category);
    svg.classList.add('nugget-cat-icon');
    var title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = category;
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathData);
    svg.appendChild(title);
    svg.appendChild(path);
    return svg;
  }

  function formatTimestamp(ms) {
    if (!ms || !isFinite(ms)) return '';
    try {
      return new Date(ms).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short'
      });
    } catch (_e) {
      return new Date(ms).toISOString();
    }
  }

  function populateCategories(items) {
    if (!dom.category) return;
    var seen = Object.create(null);
    var cats = [];
    items.forEach(function (item) {
      if (item.category && !seen[item.category]) {
        seen[item.category] = true;
        cats.push(item.category);
      }
    });
    cats.sort();
    cats.forEach(function (cat) {
      var opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      dom.category.appendChild(opt);
    });
  }

  function updateProgress(stats) {
    var total = stats.total || 0;
    var seen = stats.seen || 0;
    var pct = total > 0 ? Math.round((seen / total) * 100) : 0;
    if (dom.count) dom.count.textContent = seen + ' / ' + total + ' shown';
    if (dom.remaining) {
      dom.remaining.textContent = stats.remaining === 0
        ? 'All nuggets seen!'
        : (stats.remaining + ' unseen');
    }
    if (dom.bar) dom.bar.setAttribute('aria-valuenow', String(pct));
    if (dom.barFill) dom.barFill.style.width = pct + '%';
  }

  function matchesFilters(item) {
    if (state.statusFilter === 'seen' && !item.seen) return false;
    if (state.statusFilter === 'unseen' && item.seen) return false;
    if (state.categoryFilter !== 'all' && item.category !== state.categoryFilter) return false;
    if (state.search) {
      var hay = (item.title + ' ' + item.summary + ' ' + item.detail + ' ' + item.category).toLowerCase();
      if (hay.indexOf(state.search) === -1) return false;
    }
    return true;
  }

  function closeWikiModal() {
    if (!dom.wikiModal) return;
    dom.wikiModal.hidden = true;
  }

  function openWikiModal(item) {
    if (!item || !dom.wikiModal || !dom.wikiTitle || !dom.wikiBody) return;
    dom.wikiTitle.textContent = item.title;
    dom.wikiBody.textContent = '';

    var wrap = document.createElement('div');
    wrap.className = 'wiki-clearfix';

    // Right-floated Wikipedia Infobox
    var table = document.createElement('table');
    table.className = 'wiki-infobox';
    var theadRow = document.createElement('tr');
    var theadCell = document.createElement('th');
    theadCell.colSpan = 2;
    theadCell.className = 'wiki-infobox-head';
    theadCell.textContent = item.title;
    theadRow.appendChild(theadCell);
    table.appendChild(theadRow);

    function addInfoRow(label, value) {
      var tr = document.createElement('tr');
      var th = document.createElement('th');
      th.textContent = label;
      var td = document.createElement('td');
      if (label === 'Category') {
        var icon = createCategoryIcon(value);
        if (icon) {
          td.appendChild(icon);
          td.title = value;
        } else {
          td.textContent = value;
        }
      } else {
        td.textContent = value;
      }
      tr.appendChild(th);
      tr.appendChild(td);
      table.appendChild(tr);
    }

    addInfoRow('Category', item.category);
    addInfoRow('Status', item.seen ? 'Shown by Ri' : 'Not shown yet');
    if (item.seen && item.seenAt) {
      addInfoRow('Shown on', formatTimestamp(item.seenAt));
    }
    var article = item.article || null;
    if (article && article.infobox) {
      Object.keys(article.infobox).forEach(function (k) {
        addInfoRow(k, article.infobox[k]);
      });
    }
    wrap.appendChild(table);

    // Lead paragraph
    var lead = document.createElement('p');
    lead.className = 'wiki-lead';
    var strong = document.createElement('strong');
    strong.textContent = item.title;
    lead.appendChild(strong);
    lead.appendChild(document.createTextNode(' — ' + item.summary));
    wrap.appendChild(lead);

    // Build sections list
    var media = window.RCNuggetMedia || null;
    var diagram = media && typeof media.getDiagram === 'function' ? media.getDiagram(item.id) : null;
    var codeExamples = media && typeof media.getCodeExamples === 'function' ? media.getCodeExamples(item.id) : null;

    var sections = (article && Array.isArray(article.sections) && article.sections.length > 0)
      ? article.sections.slice()
      : [{ heading: 'Overview', body: item.detail }];
    if (diagram) {
      sections.unshift({ heading: 'Diagram', isDiagram: true, diagram: diagram });
    }
    if (article && article.pseudocode) {
      sections.push({ heading: 'Pseudocode', isCode: true, code: article.pseudocode });
    }
    if (codeExamples) {
      sections.push({ heading: 'Code examples', isCodeTabs: true, examples: codeExamples });
    }
    var seeAlsoIds = (article && Array.isArray(article.seeAlso)) ? article.seeAlso : [];
    var seeAlsoItems = seeAlsoIds.map(function (sid) {
      return store.getById(sid);
    }).filter(Boolean);
    if (seeAlsoItems.length > 0) {
      sections.push({ heading: 'See also', isSeeAlso: true, items: seeAlsoItems });
    }

    // Numbered Contents box
    if (sections.length > 1) {
      var toc = document.createElement('nav');
      toc.className = 'wiki-toc';
      toc.setAttribute('aria-label', 'Contents');
      var tocTitle = document.createElement('div');
      tocTitle.className = 'wiki-toc-title';
      tocTitle.textContent = 'Contents';
      toc.appendChild(tocTitle);
      var ol = document.createElement('ol');
      sections.forEach(function (sec, idx) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.href = '#wiki-sec-' + idx;
        a.textContent = sec.heading;
        a.addEventListener('click', function (ev) {
          ev.preventDefault();
          var target = document.getElementById('wiki-sec-' + idx);
          if (target && typeof target.scrollIntoView === 'function') {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
        li.appendChild(a);
        ol.appendChild(li);
      });
      toc.appendChild(ol);
      wrap.appendChild(toc);
    }

    // Render sections
    sections.forEach(function (sec, idx) {
      var h2 = document.createElement('h2');
      h2.id = 'wiki-sec-' + idx;
      h2.className = 'wiki-section-heading';
      h2.textContent = sec.heading;
      wrap.appendChild(h2);

      if (sec.isDiagram) {
        var fig = document.createElement('figure');
        fig.className = 'wiki-figure';
        var svgEl = sec.diagram.build();
        if (svgEl) fig.appendChild(svgEl);
        if (sec.diagram.caption) {
          var cap = document.createElement('figcaption');
          cap.className = 'wiki-caption';
          cap.textContent = sec.diagram.caption;
          fig.appendChild(cap);
        }
        wrap.appendChild(fig);
      } else if (sec.isCodeTabs) {
        var tabBar = document.createElement('div');
        tabBar.className = 'wiki-code-tabs';
        tabBar.setAttribute('role', 'tablist');

        var panelPre = document.createElement('pre');
        panelPre.className = 'wiki-code wiki-code-panel';
        var panelCode = document.createElement('code');
        panelPre.appendChild(panelCode);

        var langs = [];
        if (sec.examples.python) langs.push({ key: 'python', label: 'Python' });
        if (sec.examples.powershell) langs.push({ key: 'powershell', label: 'PowerShell' });

        function selectLang(langKey) {
          panelCode.textContent = sec.examples[langKey] || '';
          Array.prototype.forEach.call(tabBar.children, function (btn) {
            var active = btn.getAttribute('data-lang') === langKey;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
          });
        }

        langs.forEach(function (lang) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wiki-code-tab';
          btn.setAttribute('role', 'tab');
          btn.setAttribute('data-lang', lang.key);
          btn.textContent = lang.label;
          btn.addEventListener('click', function () { selectLang(lang.key); });
          tabBar.appendChild(btn);
        });

        wrap.appendChild(tabBar);
        wrap.appendChild(panelPre);
        if (langs.length > 0) selectLang(langs[0].key);
      } else if (sec.isCode) {
        var pre = document.createElement('pre');
        pre.className = 'wiki-code';
        var code = document.createElement('code');
        code.textContent = sec.code;
        pre.appendChild(code);
        wrap.appendChild(pre);
      } else if (sec.isSeeAlso) {
        var ul = document.createElement('ul');
        ul.className = 'wiki-see-also';
        sec.items.forEach(function (other) {
          var li = document.createElement('li');
          var link = document.createElement('a');
          link.href = '#';
          link.textContent = other.title;
          link.addEventListener('click', function (ev) {
            ev.preventDefault();
            var full = store.getAllWithStatus().find(function (x) { return x.id === other.id; }) || other;
            openWikiModal(full);
          });
          li.appendChild(link);
          ul.appendChild(li);
        });
        wrap.appendChild(ul);
      } else {
        var p = document.createElement('p');
        p.textContent = sec.body;
        wrap.appendChild(p);
      }
    });

    dom.wikiBody.appendChild(wrap);
    dom.wikiModal.hidden = false;
    var sheet = dom.wikiModal.querySelector('.wiki-sheet');
    if (sheet) sheet.scrollTop = 0;
    if (dom.wikiClose) dom.wikiClose.focus();
  }

  function renderCard(item) {
    var card = document.createElement('article');
    card.className = 'nugget-card'
      + (item.seen ? ' is-seen' : '')
      + (state.expandedId === item.id ? ' is-highlighted' : '');
    card.dataset.nuggetId = item.id;

    var meta = document.createElement('div');
    meta.className = 'nugget-card-meta';

    var badge = document.createElement('span');
    badge.className = 'nugget-badge';
    badge.title = item.category;
    var badgeIcon = createCategoryIcon(item.category);
    if (badgeIcon) {
      badge.appendChild(badgeIcon);
    } else {
      badge.textContent = item.category;
    }

    var status = document.createElement('span');
    status.className = 'nugget-status' + (item.seen ? ' is-seen' : '');
    status.textContent = item.seen ? 'Shown' : 'Not shown yet';

    meta.appendChild(badge);
    meta.appendChild(status);
    card.appendChild(meta);

    var title = document.createElement('h2');
    title.className = 'nugget-card-title';
    title.textContent = item.title;
    card.appendChild(title);

    var summary = document.createElement('p');
    summary.className = 'nugget-card-summary';
    summary.textContent = item.summary;
    card.appendChild(summary);

    var actions = document.createElement('div');
    actions.className = 'nugget-card-actions';

    var openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'nugget-open-btn';
    openBtn.textContent = 'Read';
    openBtn.addEventListener('click', function () {
      openWikiModal(item);
    });
    actions.appendChild(openBtn);

    card.appendChild(actions);
    return card;
  }

  function render() {
    if (!store || !dom.list) return;
    var items = store.getAllWithStatus();
    var stats = store.getStats();
    updateProgress(stats);

    var filtered = items.filter(matchesFilters);
    dom.list.textContent = '';

    filtered.forEach(function (item) {
      dom.list.appendChild(renderCard(item));
    });

    if (dom.empty) {
      dom.empty.hidden = filtered.length > 0;
    }
  }

  function focusNugget(id) {
    if (!id) return false;
    state.statusFilter = 'all';
    state.categoryFilter = 'all';
    state.search = '';
    state.expandedId = id;
    if (dom.category) dom.category.value = 'all';
    if (dom.search) dom.search.value = '';
    dom.tabs.forEach(function (tab) {
      var active = tab.dataset.filter === 'all';
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    render();
    var el = dom.list && dom.list.querySelector('[data-nugget-id="' + CSS.escape(id) + '"]');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    var targetItem = store.getAllWithStatus().find(function (x) { return x.id === id; });
    if (targetItem) {
      openWikiModal(targetItem);
    }
    return Boolean(el);
  }

  function init() {
    if (!store) return;

    populateCategories(store.NUGGETS);

    dom.tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.statusFilter = tab.dataset.filter || 'all';
        dom.tabs.forEach(function (t) {
          var active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        render();
      });
    });

    if (dom.category) {
      dom.category.addEventListener('change', function () {
        state.categoryFilter = dom.category.value || 'all';
        render();
      });
    }

    if (dom.search) {
      dom.search.addEventListener('input', function () {
        state.search = String(dom.search.value || '').trim().toLowerCase();
        render();
      });
    }

    window.addEventListener('storage', function (ev) {
      if (!ev || !ev.key || ev.key === store.STORAGE_KEY) {
        render();
      }
    });
    window.addEventListener('carnsi:nugget-seen', render);

    if (dom.wikiClose) {
      dom.wikiClose.addEventListener('click', closeWikiModal);
    }
    if (dom.wikiBackdrop) {
      dom.wikiBackdrop.addEventListener('click', closeWikiModal);
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && dom.wikiModal && !dom.wikiModal.hidden) {
        closeWikiModal();
      }
    });

    // Optional URL param ?id=<nuggetId>
    try {
      var params = new URLSearchParams(window.location.search);
      var targetId = params.get('id');
      if (targetId) {
        state.expandedId = targetId;
      }
    } catch (_e) { /* ignore */ }

    render();

    if (state.expandedId) {
      focusNugget(state.expandedId);
    }

    if (window.RiApp && typeof window.RiApp.register === 'function') {
      window.RiApp.register({
        focusNugget: {
          description: 'Scroll to and expand a specific nugget by id.',
          write: false,
          handler: function (args) {
            var id = args && args.id ? String(args.id) : '';
            var ok = focusNugget(id);
            return { focused: ok, id: id };
          }
        },
        getStats: {
          description: 'Return nugget seen/total counts.',
          write: false,
          handler: function () {
            return store.getStats();
          }
        }
      });
    }
  }

  init();
})();
