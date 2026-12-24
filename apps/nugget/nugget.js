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
    empty: document.getElementById('nugget-empty')
  };

  var state = {
    statusFilter: 'all', // 'all' | 'seen' | 'unseen'
    categoryFilter: 'all',
    search: '',
    expandedId: null
  };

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
    badge.textContent = item.category;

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

    var details = document.createElement('details');
    details.className = 'nugget-details';
    if (state.expandedId === item.id) {
      details.open = true;
    }

    var toggle = document.createElement('summary');
    toggle.textContent = 'Read more';
    details.appendChild(toggle);

    var detailText = document.createElement('p');
    detailText.className = 'nugget-detail-text';
    detailText.textContent = item.detail;
    details.appendChild(detailText);

    if (item.seen && item.seenAt) {
      var shownAt = document.createElement('p');
      shownAt.className = 'nugget-shown-at';
      shownAt.textContent = 'Shown to you on ' + formatTimestamp(item.seenAt);
      details.appendChild(shownAt);
    }

    card.appendChild(details);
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
