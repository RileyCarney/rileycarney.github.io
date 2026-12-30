/* Server Manager — Root-level app plugin (/server/) */
(function () {
  'use strict';

  var STORAGE_KEY = 'carnsi_server_manager_v1';
  var PROBE_TIMEOUT_MS = 6000;
  var MAX_HISTORY = 25;

  var DEFAULT_SERVERS = [
    {
      id: 'srv-local-dev',
      name: 'Local Dev Server',
      environment: 'Local',
      protocol: 'http',
      host: 'localhost',
      port: '8000',
      healthPath: '/',
      tags: ['local', 'static', 'dev'],
      notes: 'Default local static HTTP server (python3 -m http.server 8000).',
      status: 'unknown',
      statusDetail: 'Not checked yet',
      httpCode: null,
      latencyMs: null,
      lastCheckedAt: null,
      history: [],
      services: [
        {
          id: 'svc-http-8000',
          name: 'Static HTTP',
          port: 8000,
          protocol: 'HTTP',
          status: 'running',
          command: 'python3 -m http.server 8000'
        }
      ]
    },
    {
      id: 'srv-carnsi-origin',
      name: 'carn.si Origin',
      environment: 'Production',
      protocol: 'https',
      host: 'carn.si',
      port: '',
      healthPath: '/',
      tags: ['prod', 'pages', 'origin'],
      notes: 'Primary carn.si static origin deployed on GitHub Pages.',
      status: 'unknown',
      statusDetail: 'Not checked yet',
      httpCode: null,
      latencyMs: null,
      lastCheckedAt: null,
      history: [],
      services: [
        {
          id: 'svc-https-443',
          name: 'HTTPS Edge',
          port: 443,
          protocol: 'HTTPS',
          status: 'running',
          command: 'GitHub Pages CDN'
        }
      ]
    }
  ];

  var state = {
    servers: [],
    selectedId: null,
    activeTab: 'overview',
    editingId: null,
    search: '',
    envFilter: 'all',
    statusFilter: 'all',
    pollIntervalMs: 0,
    pollTimerId: null
  };

  var els = {};

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizeHealthPath(p) {
    var s = String(p || '/').trim();
    if (!s) return '/';
    return s.charAt(0) === '/' ? s : '/' + s;
  }

  function buildBaseUrl(srv) {
    var proto = srv.protocol === 'http' ? 'http' : 'https';
    var host = String(srv.host || 'localhost').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    var port = String(srv.port || '').trim();
    var defaultPort = proto === 'https' ? '443' : '80';
    var portPart = port && port !== defaultPort ? ':' + port : '';
    return proto + '://' + host + portPart;
  }

  function buildHealthUrl(srv) {
    return buildBaseUrl(srv) + normalizeHealthPath(srv.healthPath);
  }

  function sanitizeServer(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = String(raw.name || '').trim();
    var host = String(raw.host || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (!name || !host) return null;
    var allowedEnvs = ['Production', 'Staging', 'Development', 'Local'];
    var env = allowedEnvs.indexOf(raw.environment) !== -1 ? raw.environment : 'Local';
    var protocol = raw.protocol === 'http' ? 'http' : 'https';
    var portStr = raw.port !== undefined && raw.port !== null ? String(raw.port).trim() : '';
    if (portStr && !/^\d{1,5}$/.test(portStr)) portStr = '';
    var tags = Array.isArray(raw.tags)
      ? raw.tags.map(function (t) { return String(t || '').trim(); }).filter(Boolean)
      : [];
    var services = Array.isArray(raw.services)
      ? raw.services.map(function (s) {
          if (!s || typeof s !== 'object') return null;
          var sName = String(s.name || '').trim();
          var sPort = Number(s.port);
          if (!sName || !Number.isFinite(sPort) || sPort < 1 || sPort > 65535) return null;
          var sProto = ['TCP', 'HTTP', 'HTTPS', 'UDP', 'WS'].indexOf(s.protocol) !== -1 ? s.protocol : 'TCP';
          var sStatus = s.status === 'stopped' ? 'stopped' : 'running';
          return {
            id: String(s.id || makeId('svc')),
            name: sName,
            port: Math.round(sPort),
            protocol: sProto,
            status: sStatus,
            command: String(s.command || '').trim()
          };
        }).filter(Boolean)
      : [];
    var history = Array.isArray(raw.history)
      ? raw.history.slice(0, MAX_HISTORY).map(function (h) {
          return {
            time: String(h.time || ''),
            status: String(h.status || 'unknown'),
            httpCode: h.httpCode !== undefined ? h.httpCode : null,
            latencyMs: typeof h.latencyMs === 'number' ? h.latencyMs : null,
            detail: String(h.detail || '')
          };
        })
      : [];
    var allowedStatus = ['online', 'degraded', 'offline', 'unknown'];
    return {
      id: String(raw.id || makeId('srv')),
      name: name,
      environment: env,
      protocol: protocol,
      host: host,
      port: portStr,
      healthPath: normalizeHealthPath(raw.healthPath),
      tags: tags,
      notes: String(raw.notes || ''),
      status: allowedStatus.indexOf(raw.status) !== -1 ? raw.status : 'unknown',
      statusDetail: String(raw.statusDetail || 'Not checked yet'),
      httpCode: raw.httpCode !== undefined ? raw.httpCode : null,
      latencyMs: typeof raw.latencyMs === 'number' ? raw.latencyMs : null,
      lastCheckedAt: raw.lastCheckedAt ? String(raw.lastCheckedAt) : null,
      history: history,
      services: services
    };
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        state.servers = deepClone(DEFAULT_SERVERS);
        saveState();
      } else {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.servers)) {
          state.servers = parsed.servers.map(sanitizeServer).filter(Boolean);
        } else {
          state.servers = deepClone(DEFAULT_SERVERS);
        }
      }
    } catch (_err) {
      state.servers = deepClone(DEFAULT_SERVERS);
    }
    state.selectedId = state.servers.length > 0 ? state.servers[0].id : null;
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        updatedAt: new Date().toISOString(),
        servers: state.servers
      }));
    } catch (_err) {
      showNotice('Could not persist state to localStorage.', true);
    }
  }

  function showNotice(msg, isError) {
    if (!els.notice) return;
    if (!msg) {
      els.notice.hidden = true;
      els.notice.textContent = '';
      return;
    }
    els.notice.textContent = String(msg);
    els.notice.className = isError ? 'sm-notice is-error' : 'sm-notice';
    els.notice.hidden = false;
  }

  function getSelectedServer() {
    for (var i = 0; i < state.servers.length; i++) {
      if (state.servers[i].id === state.selectedId) return state.servers[i];
    }
    return null;
  }

  function getFilteredServers() {
    var q = state.search.trim().toLowerCase();
    return state.servers.filter(function (srv) {
      if (state.envFilter !== 'all' && srv.environment !== state.envFilter) return false;
      if (state.statusFilter !== 'all') {
        if (state.statusFilter === 'online' && srv.status !== 'online' && srv.status !== 'degraded') return false;
        if (state.statusFilter === 'offline' && srv.status !== 'offline') return false;
        if (state.statusFilter === 'unknown' && srv.status !== 'unknown') return false;
      }
      if (!q) return true;
      var hay = [
        srv.name,
        srv.host,
        srv.environment,
        srv.healthPath,
        srv.notes,
        srv.tags.join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function formatTime(iso) {
    if (!iso) return 'Never';
    try {
      var d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (_err) {
      return String(iso);
    }
  }

  function formatLatency(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return '—';
    return Math.round(ms) + ' ms';
  }

  function statusLabel(status) {
    if (status === 'online') return 'Online';
    if (status === 'degraded') return 'Online (CORS opaque)';
    if (status === 'offline') return 'Offline';
    return 'Unknown';
  }

  function statusClass(status) {
    if (status === 'online') return 'is-online';
    if (status === 'degraded') return 'is-degraded';
    if (status === 'offline') return 'is-offline';
    return '';
  }

  /* ------------------------------- Rendering ------------------------------- */

  function renderStats() {
    var total = state.servers.length;
    var online = 0;
    var issues = 0;
    var latSum = 0;
    var latCount = 0;

    for (var i = 0; i < state.servers.length; i++) {
      var s = state.servers[i];
      if (s.status === 'online' || s.status === 'degraded') online++;
      else if (s.status === 'offline') issues++;
      if (typeof s.latencyMs === 'number' && Number.isFinite(s.latencyMs)) {
        latSum += s.latencyMs;
        latCount++;
      }
    }

    els.statTotal.textContent = String(total);
    els.statOnline.textContent = String(online);
    els.statIssues.textContent = String(issues);
    els.statLatency.textContent = latCount > 0 ? Math.round(latSum / latCount) + ' ms' : '—';
  }

  function renderList() {
    var items = getFilteredServers();
    els.listCount.textContent = items.length + ' shown';
    els.serverList.textContent = '';

    if (items.length === 0) {
      els.serverList.appendChild(el('div', 'sm-empty-state', 'No matching servers.'));
      return;
    }

    items.forEach(function (srv) {
      var row = el('div', 'sm-server-item' + (srv.id === state.selectedId ? ' is-selected' : ''));
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', srv.id === state.selectedId ? 'true' : 'false');
      row.tabIndex = 0;

      var top = el('div', 'sm-item-top');
      var title = el('div', 'sm-item-title');
      var dot = el('span', 'sm-status-dot ' + statusClass(srv.status));
      dot.setAttribute('aria-hidden', 'true');
      title.appendChild(dot);
      title.appendChild(el('span', 'sm-item-name', srv.name));
      top.appendChild(title);
      top.appendChild(el('span', 'sm-badge', srv.environment));

      var url = el('div', 'sm-item-url', buildHealthUrl(srv));

      var bottom = el('div', 'sm-item-bottom');
      var meta = el('span', 'sm-mono sm-muted', statusLabel(srv.status) + ' · ' + formatLatency(srv.latencyMs));
      var actions = el('div', 'sm-item-actions');

      var probeBtn = el('button', 'sm-btn sm-btn-sm', 'Probe');
      probeBtn.type = 'button';
      probeBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        probeServer(srv);
      });

      var editBtn = el('button', 'sm-btn sm-btn-sm', 'Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openModal(srv);
      });

      var delBtn = el('button', 'sm-btn sm-btn-sm sm-btn-danger', 'Del');
      delBtn.type = 'button';
      delBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        deleteServer(srv.id);
      });

      actions.appendChild(probeBtn);
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      bottom.appendChild(meta);
      bottom.appendChild(actions);

      row.appendChild(top);
      row.appendChild(url);
      row.appendChild(bottom);

      row.addEventListener('click', function () {
        selectServer(srv.id);
      });
      row.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectServer(srv.id);
        }
      });

      els.serverList.appendChild(row);
    });
  }

  function renderSnippets(srv) {
    var safeName = srv.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'app-server';
    var portNum = srv.port || (srv.protocol === 'https' ? '443' : '80');
    var baseUrl = buildBaseUrl(srv);
    var healthUrl = buildHealthUrl(srv);

    els.snipNginx.textContent = [
      'server {',
      '  listen 80;',
      '  server_name ' + srv.host + ';',
      '',
      '  location / {',
      '    proxy_pass ' + baseUrl + ';',
      '    proxy_set_header Host $host;',
      '    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
      '    proxy_set_header X-Forwarded-Proto $scheme;',
      '  }',
      '}'
    ].join('\n');

    els.snipSystemd.textContent = [
      '[Unit]',
      'Description=' + srv.name + ' (' + srv.environment + ')',
      'After=network.target',
      '',
      '[Service]',
      'Type=simple',
      'Restart=always',
      'RestartSec=5',
      'Environment=PORT=' + portNum,
      'ExecStart=/usr/bin/env node server.js',
      '',
      '[Install]',
      'WantedBy=multi-user.target'
    ].join('\n');

    els.snipDocker.textContent = [
      'services:',
      '  ' + safeName + ':',
      '    image: node:20-alpine',
      '    restart: unless-stopped',
      '    ports:',
      '      - "' + portNum + ':' + portNum + '"',
      '    environment:',
      '      - NODE_ENV=' + srv.environment.toLowerCase(),
      '      - PORT=' + portNum,
      '    healthcheck:',
      '      test: ["CMD", "wget", "-qO-", "' + healthUrl + '"]',
      '      interval: 30s',
      '      timeout: 5s',
      '      retries: 3'
    ].join('\n');

    els.snipCurl.textContent =
      'curl -i -sS --max-time 6 -w "\\nHTTP %{http_code} | %{time_total}s\\n" "' + healthUrl + '"';
  }

  function renderInspector() {
    var srv = getSelectedServer();
    if (!srv) {
      els.emptyInspector.hidden = false;
      els.inspector.hidden = true;
      return;
    }

    els.emptyInspector.hidden = true;
    els.inspector.hidden = false;

    els.inspDot.className = 'sm-status-dot ' + statusClass(srv.status);
    els.inspName.textContent = srv.name;
    els.inspEnv.textContent = srv.environment;
    els.inspStatusLabel.textContent = statusLabel(srv.status);
    els.inspStatusLabel.className = 'sm-status-text ' + statusClass(srv.status);
    els.inspUrl.textContent = buildHealthUrl(srv);

    els.ovStatus.textContent = srv.statusDetail || statusLabel(srv.status);
    els.ovStatus.className = statusClass(srv.status);
    els.ovCode.textContent = srv.httpCode !== null && srv.httpCode !== undefined ? String(srv.httpCode) : '—';
    els.ovLatency.textContent = formatLatency(srv.latencyMs);
    els.ovChecked.textContent = formatTime(srv.lastCheckedAt);
    els.ovNotes.textContent = srv.notes || 'No notes configured.';

    els.ovTags.textContent = '';
    srv.tags.forEach(function (t) {
      els.ovTags.appendChild(el('span', 'sm-badge', t));
    });

    // History table
    els.historyBody.textContent = '';
    if (!srv.history.length) {
      var trEmpty = el('tr');
      var tdEmpty = el('td', 'sm-muted', 'No health checks recorded yet.');
      tdEmpty.colSpan = 5;
      trEmpty.appendChild(tdEmpty);
      els.historyBody.appendChild(trEmpty);
    } else {
      srv.history.forEach(function (h) {
        var tr = el('tr');
        tr.appendChild(el('td', 'sm-mono', formatTime(h.time)));
        var tdStatus = el('td', statusClass(h.status), statusLabel(h.status));
        tr.appendChild(tdStatus);
        tr.appendChild(el('td', 'sm-mono', h.httpCode !== null && h.httpCode !== undefined ? String(h.httpCode) : '—'));
        tr.appendChild(el('td', 'sm-mono', formatLatency(h.latencyMs)));
        tr.appendChild(el('td', 'sm-muted', h.detail || ''));
        els.historyBody.appendChild(tr);
      });
    }

    // Services table
    els.servicesBody.textContent = '';
    if (!srv.services.length) {
      var sEmptyTr = el('tr');
      var sEmptyTd = el('td', 'sm-muted', 'No services configured.');
      sEmptyTd.colSpan = 6;
      sEmptyTr.appendChild(sEmptyTd);
      els.servicesBody.appendChild(sEmptyTr);
    } else {
      srv.services.forEach(function (svc) {
        var tr = el('tr');
        tr.appendChild(el('td', null, svc.name));
        tr.appendChild(el('td', 'sm-mono', String(svc.port)));
        tr.appendChild(el('td', 'sm-mono', svc.protocol));
        tr.appendChild(el('td', svc.status === 'running' ? 'is-online' : 'is-offline', svc.status));
        tr.appendChild(el('td', 'sm-mono sm-muted', svc.command || '—'));

        var tdAct = el('td');
        var actWrap = el('div', 'sm-item-actions');
        var toggleBtn = el('button', 'sm-btn sm-btn-sm', svc.status === 'running' ? 'Stop' : 'Start');
        toggleBtn.type = 'button';
        toggleBtn.addEventListener('click', function () {
          svc.status = svc.status === 'running' ? 'stopped' : 'running';
          saveState();
          renderInspector();
        });
        var rmBtn = el('button', 'sm-btn sm-btn-sm sm-btn-danger', 'Remove');
        rmBtn.type = 'button';
        rmBtn.addEventListener('click', function () {
          srv.services = srv.services.filter(function (x) { return x.id !== svc.id; });
          saveState();
          renderInspector();
        });
        actWrap.appendChild(toggleBtn);
        actWrap.appendChild(rmBtn);
        tdAct.appendChild(actWrap);
        tr.appendChild(tdAct);
        els.servicesBody.appendChild(tr);
      });
    }

    if (!els.runTarget.value) {
      els.runTarget.value = normalizeHealthPath(srv.healthPath);
    }

    renderSnippets(srv);
  }

  function renderTabs() {
    var tabs = document.querySelectorAll('.sm-tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var name = t.getAttribute('data-tab');
      var active = name === state.activeTab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    els.tabOverview.hidden = state.activeTab !== 'overview';
    els.tabServices.hidden = state.activeTab !== 'services';
    els.tabRunner.hidden = state.activeTab !== 'runner';
    els.tabConfigs.hidden = state.activeTab !== 'configs';
  }

  function renderAll() {
    renderStats();
    renderList();
    renderInspector();
    renderTabs();
  }

  /* ------------------------------- Actions ------------------------------- */

  function selectServer(id) {
    state.selectedId = id;
    var srv = getSelectedServer();
    if (srv) {
      els.runTarget.value = normalizeHealthPath(srv.healthPath);
    }
    renderAll();
  }

  function recordProbeResult(srv, status, httpCode, latencyMs, detail) {
    var nowIso = new Date().toISOString();
    srv.status = status;
    srv.httpCode = httpCode;
    srv.latencyMs = latencyMs;
    srv.statusDetail = detail;
    srv.lastCheckedAt = nowIso;
    srv.history.unshift({
      time: nowIso,
      status: status,
      httpCode: httpCode,
      latencyMs: latencyMs,
      detail: detail
    });
    if (srv.history.length > MAX_HISTORY) {
      srv.history.length = MAX_HISTORY;
    }
    saveState();
    renderAll();
  }

  function probeServer(srv) {
    if (!srv) return Promise.resolve();
    var targetUrl = buildHealthUrl(srv);
    var t0 = performance.now();
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? window.setTimeout(function () { controller.abort(); }, PROBE_TIMEOUT_MS) : null;

    var opts = { method: 'GET', cache: 'no-store' };
    if (controller) opts.signal = controller.signal;

    return fetch(targetUrl, opts)
      .then(function (res) {
        if (timer !== null) window.clearTimeout(timer);
        var latency = performance.now() - t0;
        var ok = res.ok || (res.status >= 200 && res.status < 400);
        recordProbeResult(
          srv,
          ok ? 'online' : 'offline',
          res.status,
          latency,
          ok ? ('HTTP ' + res.status + ' OK') : ('HTTP ' + res.status + ' ' + (res.statusText || 'Error'))
        );
      })
      .catch(function (err) {
        if (timer !== null) window.clearTimeout(timer);
        var isAbort = err && err.name === 'AbortError';
        if (isAbort) {
          recordProbeResult(srv, 'offline', null, performance.now() - t0, 'Timed out after ' + (PROBE_TIMEOUT_MS / 1000) + 's');
          return;
        }
        // Fallback no-cors probe for cross-origin endpoints lacking CORS headers
        var isCrossOrigin = false;
        try {
          isCrossOrigin = new URL(targetUrl, window.location.href).origin !== window.location.origin;
        } catch (_uErr) {
          isCrossOrigin = true;
        }
        if (!isCrossOrigin) {
          recordProbeResult(srv, 'offline', null, performance.now() - t0, 'Unreachable / network error');
          return;
        }
        var c2 = typeof AbortController === 'function' ? new AbortController() : null;
        var t2Start = performance.now();
        var timer2 = c2 ? window.setTimeout(function () { c2.abort(); }, PROBE_TIMEOUT_MS) : null;
        var opts2 = { method: 'GET', mode: 'no-cors', cache: 'no-store' };
        if (c2) opts2.signal = c2.signal;
        return fetch(targetUrl, opts2)
          .then(function (res2) {
            if (timer2 !== null) window.clearTimeout(timer2);
            var lat2 = performance.now() - t2Start;
            if (res2 && res2.type === 'opaque') {
              recordProbeResult(srv, 'degraded', 'opaque', lat2, 'Online (CORS opaque response)');
            } else {
              recordProbeResult(srv, 'online', res2 ? res2.status : null, lat2, 'Reachable');
            }
          })
          .catch(function () {
            if (timer2 !== null) window.clearTimeout(timer2);
            recordProbeResult(srv, 'offline', null, performance.now() - t2Start, 'Offline / Unreachable');
          });
      });
  }

  function checkAllServers() {
    if (!state.servers.length) return;
    showNotice('Checking ' + state.servers.length + ' server(s)…', false);
    Promise.all(state.servers.map(function (srv) { return probeServer(srv); }))
      .then(function () {
        showNotice('Health check complete for ' + state.servers.length + ' server(s).', false);
      });
  }

  function setAutoPoll(ms) {
    if (state.pollTimerId !== null) {
      window.clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
    state.pollIntervalMs = Number(ms) || 0;
    if (state.pollIntervalMs > 0) {
      state.pollTimerId = window.setInterval(function () {
        var srv = getSelectedServer();
        if (srv) probeServer(srv);
      }, state.pollIntervalMs);
    }
  }

  function openModal(srv) {
    state.editingId = srv ? srv.id : null;
    els.modalTitle.textContent = srv ? 'Edit Server' : 'Add Server';
    els.fName.value = srv ? srv.name : '';
    els.fEnv.value = srv ? srv.environment : 'Local';
    els.fProtocol.value = srv ? srv.protocol : 'http';
    els.fHost.value = srv ? srv.host : '';
    els.fPort.value = srv ? srv.port : '';
    els.fHealth.value = srv ? srv.healthPath : '/';
    els.fTags.value = srv ? srv.tags.join(', ') : '';
    els.fNotes.value = srv ? srv.notes : '';
    els.modalBackdrop.hidden = false;
    els.fName.focus();
  }

  function closeModal() {
    els.modalBackdrop.hidden = true;
    state.editingId = null;
  }

  function handleSaveServer(ev) {
    ev.preventDefault();
    var tags = els.fTags.value
      .split(',')
      .map(function (t) { return t.trim(); })
      .filter(Boolean);
    var payload = {
      name: els.fName.value,
      environment: els.fEnv.value,
      protocol: els.fProtocol.value,
      host: els.fHost.value,
      port: els.fPort.value,
      healthPath: els.fHealth.value,
      tags: tags,
      notes: els.fNotes.value
    };
    if (state.editingId) {
      var existing = null;
      for (var i = 0; i < state.servers.length; i++) {
        if (state.servers[i].id === state.editingId) {
          existing = state.servers[i];
          break;
        }
      }
      if (existing) {
        var updated = sanitizeServer(Object.assign({}, existing, payload, { id: existing.id }));
        if (!updated) {
          showNotice('Please enter a valid server name and host.', true);
          return;
        }
        var idx = state.servers.indexOf(existing);
        state.servers[idx] = updated;
        state.selectedId = updated.id;
      }
    } else {
      var created = sanitizeServer(Object.assign({}, payload, { id: makeId('srv'), services: [], history: [] }));
      if (!created) {
        showNotice('Please enter a valid server name and host.', true);
        return;
      }
      state.servers.push(created);
      state.selectedId = created.id;
    }
    saveState();
    closeModal();
    renderAll();
    showNotice('Server profile saved.', false);
  }

  function deleteServer(id) {
    state.servers = state.servers.filter(function (s) { return s.id !== id; });
    if (state.selectedId === id) {
      state.selectedId = state.servers.length > 0 ? state.servers[0].id : null;
    }
    saveState();
    renderAll();
    showNotice('Server deleted.', false);
  }

  function handleAddService(ev) {
    ev.preventDefault();
    var srv = getSelectedServer();
    if (!srv) return;
    var name = els.svcName.value.trim();
    var port = Number(els.svcPort.value);
    if (!name || !Number.isFinite(port) || port < 1 || port > 65535) {
      showNotice('Enter a valid service name and port (1–65535).', true);
      return;
    }
    srv.services.push({
      id: makeId('svc'),
      name: name,
      port: Math.round(port),
      protocol: els.svcProto.value,
      status: 'running',
      command: els.svcCmd.value.trim()
    });
    els.svcName.value = '';
    els.svcPort.value = '';
    els.svcCmd.value = '';
    saveState();
    renderInspector();
  }

  function handleRunRequest(ev) {
    ev.preventDefault();
    var srv = getSelectedServer();
    if (!srv) return;
    var method = els.runMethod.value;
    var rawTarget = els.runTarget.value.trim();
    var url = /^https?:\/\//i.test(rawTarget) ? rawTarget : (buildBaseUrl(srv) + normalizeHealthPath(rawTarget));

    var headers = {};
    var headersText = els.runHeaders.value.trim();
    if (headersText) {
      try {
        var parsed = JSON.parse(headersText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          headers = parsed;
        }
      } catch (_err) {
        els.runMeta.textContent = 'Invalid JSON headers';
        els.runOutput.textContent = 'Headers must be a valid JSON object.';
        return;
      }
    }

    var opts = { method: method, headers: headers, cache: 'no-store' };
    if (method !== 'GET' && method !== 'HEAD' && els.runBody.value) {
      opts.body = els.runBody.value;
    }

    var isCleartextHttp = /^http:\/\//i.test(url);
    var isLoopback = false;
    try {
      var parsedUrl = new URL(url);
      isLoopback = /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(parsedUrl.hostname);
    } catch (_err) {
      isLoopback = false;
    }
    var hasCustomHeaders = Object.keys(headers).length > 0;
    if (isCleartextHttp && !isLoopback && hasCustomHeaders && typeof window.confirm === 'function') {
      var proceed = window.confirm(
        'Security warning: You are about to send custom HTTP headers over cleartext HTTP to ' + url + '.\n\n' +
        'Headers (including any API keys, tokens, or credentials) can be intercepted on the network.\n\n' +
        'Continue?'
      );
      if (!proceed) {
        els.runMeta.textContent = 'Request cancelled (cleartext HTTP)';
        return;
      }
    }
    els.runMeta.textContent = 'Sending ' + method + ' ' + url + (isCleartextHttp ? ' (cleartext HTTP)' : '') + '…';
    els.runOutput.textContent = '';
    var t0 = performance.now();

    fetch(url, opts)
      .then(function (res) {
        var latency = Math.round(performance.now() - t0);
        return res.text().then(function (bodyText) {
          els.runMeta.textContent = 'HTTP ' + res.status + ' ' + (res.statusText || '') + ' · ' + latency + ' ms';
          els.runOutput.textContent = bodyText ? bodyText.slice(0, 16000) : '(empty body)';
        });
      })
      .catch(function (err) {
        var latency = Math.round(performance.now() - t0);
        els.runMeta.textContent = 'Request failed · ' + latency + ' ms';
        els.runOutput.textContent = (err && err.message) ? err.message : 'Network or CORS error.';
      });
  }

  function handleExport() {
    var payload = JSON.stringify({
      schema: 'carnsi-server-manager-v1',
      exportedAt: new Date().toISOString(),
      servers: state.servers
    }, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'carnsi-servers-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotice('Exported ' + state.servers.length + ' server(s).', false);
  }

  function handleImportFile(ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ''));
        var list = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.servers) ? parsed.servers : null);
        if (!list) {
          showNotice('Invalid JSON format: expected a servers array.', true);
          return;
        }
        var byId = new Map();
        state.servers.forEach(function (s) { byId.set(s.id, s); });
        var mergedCount = 0;
        list.forEach(function (raw) {
          var clean = sanitizeServer(raw);
          if (clean) {
            byId.set(clean.id, clean);
            mergedCount++;
          }
        });
        state.servers = Array.from(byId.values());
        if (!state.selectedId && state.servers.length > 0) {
          state.selectedId = state.servers[0].id;
        }
        saveState();
        renderAll();
        showNotice('Imported and merged ' + mergedCount + ' server(s).', false);
      } catch (_err) {
        showNotice('Could not parse imported JSON file.', true);
      }
    };
    reader.readAsText(file);
  }

  function copySnippet(key) {
    var map = {
      nginx: els.snipNginx,
      systemd: els.snipSystemd,
      docker: els.snipDocker,
      curl: els.snipCurl
    };
    var node = map[key];
    if (!node) return;
    var text = node.textContent || '';
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showNotice('Copied ' + key + ' snippet to clipboard.', false);
      }).catch(function () {
        showNotice('Clipboard permission denied.', true);
      });
    } else {
      showNotice('Clipboard API unavailable in this browser context.', true);
    }
  }

  /* --------------------------------- Init --------------------------------- */

  function cacheDom() {
    els.statTotal = document.getElementById('sm-stat-total');
    els.statOnline = document.getElementById('sm-stat-online');
    els.statIssues = document.getElementById('sm-stat-issues');
    els.statLatency = document.getElementById('sm-stat-latency');
    els.btnAdd = document.getElementById('sm-btn-add');
    els.btnEmptyAdd = document.getElementById('sm-btn-empty-add');
    els.btnCheckAll = document.getElementById('sm-btn-check-all');
    els.btnExport = document.getElementById('sm-btn-export');
    els.btnImport = document.getElementById('sm-btn-import');
    els.importFile = document.getElementById('sm-import-file');
    els.search = document.getElementById('sm-search');
    els.filterEnv = document.getElementById('sm-filter-env');
    els.filterStatus = document.getElementById('sm-filter-status');
    els.notice = document.getElementById('sm-notice');
    els.listCount = document.getElementById('sm-list-count');
    els.serverList = document.getElementById('sm-server-list');
    els.emptyInspector = document.getElementById('sm-empty-inspector');
    els.inspector = document.getElementById('sm-inspector');
    els.inspDot = document.getElementById('sm-insp-dot');
    els.inspName = document.getElementById('sm-insp-name');
    els.inspEnv = document.getElementById('sm-insp-env');
    els.inspStatusLabel = document.getElementById('sm-insp-status-label');
    els.inspUrl = document.getElementById('sm-insp-url');
    els.inspProbe = document.getElementById('sm-insp-probe');
    els.inspEdit = document.getElementById('sm-insp-edit');
    els.inspDelete = document.getElementById('sm-insp-delete');
    els.tabOverview = document.getElementById('sm-tab-overview');
    els.tabServices = document.getElementById('sm-tab-services');
    els.tabRunner = document.getElementById('sm-tab-runner');
    els.tabConfigs = document.getElementById('sm-tab-configs');
    els.ovStatus = document.getElementById('sm-ov-status');
    els.ovCode = document.getElementById('sm-ov-code');
    els.ovLatency = document.getElementById('sm-ov-latency');
    els.ovChecked = document.getElementById('sm-ov-checked');
    els.pollSelect = document.getElementById('sm-poll-select');
    els.ovTags = document.getElementById('sm-ov-tags');
    els.ovNotes = document.getElementById('sm-ov-notes');
    els.btnClearHistory = document.getElementById('sm-btn-clear-history');
    els.historyBody = document.getElementById('sm-history-body');
    els.serviceForm = document.getElementById('sm-service-form');
    els.svcName = document.getElementById('sm-svc-name');
    els.svcPort = document.getElementById('sm-svc-port');
    els.svcProto = document.getElementById('sm-svc-proto');
    els.svcCmd = document.getElementById('sm-svc-cmd');
    els.servicesBody = document.getElementById('sm-services-body');
    els.runnerForm = document.getElementById('sm-runner-form');
    els.runMethod = document.getElementById('sm-run-method');
    els.runTarget = document.getElementById('sm-run-target');
    els.runHeaders = document.getElementById('sm-run-headers');
    els.runBody = document.getElementById('sm-run-body');
    els.runMeta = document.getElementById('sm-run-meta');
    els.runOutput = document.getElementById('sm-run-output');
    els.snipNginx = document.getElementById('sm-snip-nginx');
    els.snipSystemd = document.getElementById('sm-snip-systemd');
    els.snipDocker = document.getElementById('sm-snip-docker');
    els.snipCurl = document.getElementById('sm-snip-curl');
    els.modalBackdrop = document.getElementById('sm-modal-backdrop');
    els.modalTitle = document.getElementById('sm-modal-title');
    els.modalClose = document.getElementById('sm-modal-close');
    els.modalCancel = document.getElementById('sm-modal-cancel');
    els.serverForm = document.getElementById('sm-server-form');
    els.fName = document.getElementById('sm-f-name');
    els.fEnv = document.getElementById('sm-f-env');
    els.fProtocol = document.getElementById('sm-f-protocol');
    els.fHost = document.getElementById('sm-f-host');
    els.fPort = document.getElementById('sm-f-port');
    els.fHealth = document.getElementById('sm-f-health');
    els.fTags = document.getElementById('sm-f-tags');
    els.fNotes = document.getElementById('sm-f-notes');
  }

  function bindEvents() {
    els.btnAdd.addEventListener('click', function () { openModal(null); });
    els.btnEmptyAdd.addEventListener('click', function () { openModal(null); });
    els.btnCheckAll.addEventListener('click', checkAllServers);
    els.btnExport.addEventListener('click', handleExport);
    els.btnImport.addEventListener('click', function () { els.importFile.click(); });
    els.importFile.addEventListener('change', handleImportFile);

    els.search.addEventListener('input', function () {
      state.search = els.search.value;
      renderList();
    });
    els.filterEnv.addEventListener('change', function () {
      state.envFilter = els.filterEnv.value;
      renderList();
    });
    els.filterStatus.addEventListener('change', function () {
      state.statusFilter = els.filterStatus.value;
      renderList();
    });

    els.inspProbe.addEventListener('click', function () {
      var srv = getSelectedServer();
      if (srv) probeServer(srv);
    });
    els.inspEdit.addEventListener('click', function () {
      var srv = getSelectedServer();
      if (srv) openModal(srv);
    });
    els.inspDelete.addEventListener('click', function () {
      var srv = getSelectedServer();
      if (srv) deleteServer(srv.id);
    });

    els.pollSelect.addEventListener('change', function () {
      setAutoPoll(Number(els.pollSelect.value));
    });

    els.btnClearHistory.addEventListener('click', function () {
      var srv = getSelectedServer();
      if (!srv) return;
      srv.history = [];
      saveState();
      renderInspector();
    });

    els.serviceForm.addEventListener('submit', handleAddService);
    els.runnerForm.addEventListener('submit', handleRunRequest);

    var tabs = document.querySelectorAll('.sm-tab[data-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function (ev) {
        state.activeTab = ev.currentTarget.getAttribute('data-tab') || 'overview';
        renderTabs();
      });
    }

    var copyBtns = document.querySelectorAll('[data-copy-snippet]');
    for (var j = 0; j < copyBtns.length; j++) {
      copyBtns[j].addEventListener('click', function (ev) {
        copySnippet(ev.currentTarget.getAttribute('data-copy-snippet'));
      });
    }

    els.modalClose.addEventListener('click', closeModal);
    els.modalCancel.addEventListener('click', closeModal);
    els.modalBackdrop.addEventListener('click', function (ev) {
      if (ev.target === els.modalBackdrop) closeModal();
    });
    els.serverForm.addEventListener('submit', handleSaveServer);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !els.modalBackdrop.hidden) closeModal();
    });
  }

  function init() {
    cacheDom();
    loadState();
    bindEvents();
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
