/* ==========================================================================
   apps/system/ai/connectors/tools/github.js
   Browser tool adapter for the GitHub REST API (2026-03-10):
   https://docs.github.com/en/rest?apiVersion=2026-03-10
   - Strictly targets https://api.github.com (never arbitrary hosts).
   - Uses token from encrypted KeyVault ('github-copilot') when unlocked.
   - Goes through provider-base fetchWithBackoff() for privacy consent + backoff.
   - Covers Users, Repos, Issues, Pulls, Contents, Search, Actions Workflows,
     Copilot Agent Tasks, and a guarded generic REST API caller.
   Zero external dependencies. UMD: window.CarnSiAiToolsGitHub / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsGitHub = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const ORIGIN = 'https://api.github.com';
  const DOCS_URL = 'https://docs.github.com/en/rest?apiVersion=2026-03-10';
  const DEFAULT_API_VERSION = '2026-03-10';
  const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
  const ALLOWED_SEARCH_KINDS = new Set(['repositories', 'issues', 'code', 'users', 'commits', 'topics']);

  function getMod(deps, key, globalName) {
    if (deps && deps[key] !== undefined) return deps[key];
    if (root && root[globalName]) return root[globalName];
    try {
      if (root && root.parent && root.parent !== root && root.parent[globalName]) {
        return root.parent[globalName];
      }
    } catch (_e) { /* cross-origin */ }
    return null;
  }

  function parseRepoSlug(raw) {
    const cleaned = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
    const parts = cleaned.split('/');
    if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
      throw new Error('repo must be in "owner/repo" format.');
    }
    return { owner: parts[0].trim(), repo: parts[1].trim(), slug: parts[0].trim() + '/' + parts[1].trim() };
  }

  function normalizeApiPath(rawPath) {
    const p = String(rawPath || '').trim();
    if (!p) throw new Error('GitHub API path is required.');
    if (/^https?:\/\//i.test(p) || p.startsWith('//')) {
      throw new Error('Absolute URLs are not allowed; provide a relative api.github.com path like "/repos/owner/repo".');
    }
    if (p.indexOf('\\') !== -1) {
      throw new Error('Backslashes are not allowed in GitHub API paths.');
    }
    const withSlash = p.startsWith('/') ? p : ('/' + p);
    let decoded;
    try {
      decoded = decodeURIComponent(withSlash.split('?')[0]);
    } catch (_e) {
      throw new Error('Malformed percent-encoding in GitHub API path.');
    }
    if (decoded.indexOf('..') !== -1 || decoded.indexOf('\\') !== -1) {
      throw new Error('Path traversal ("..") is not allowed in GitHub API paths.');
    }
    let parsed;
    try {
      parsed = new URL(ORIGIN + withSlash);
    } catch (_e) {
      throw new Error('Invalid GitHub API path.');
    }
    if (parsed.origin !== ORIGIN) {
      throw new Error('GitHub API path must resolve strictly to ' + ORIGIN + '.');
    }
    return withSlash;
  }

  function decodeBase64Utf8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    if (!clean) return '';
    if (typeof Buffer === 'function') {
      return Buffer.from(clean, 'base64').toString('utf8');
    }
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  function encodeRepoPath(relPath) {
    return String(relPath || '')
      .replace(/^\/+/, '')
      .split('/')
      .filter(Boolean)
      .map(encodeURIComponent)
      .join('/');
  }

  function createTools(deps) {
    const d = deps && typeof deps === 'object' ? deps : {};

    function resolveApiVersion() {
      const gh = getMod(d, 'githubProvider', 'CarnSiAiProviderGitHubCopilot');
      try {
        if (gh && typeof gh.getSettings === 'function') {
          const s = gh.getSettings();
          if (s && s.apiVersion) return String(s.apiVersion).trim();
        }
      } catch (_e) { /* ignore */ }
      return DEFAULT_API_VERSION;
    }

    function resolveToken() {
      const kv = getMod(d, 'keyVault', 'CarnSiAiKeyVault');
      if (kv && typeof kv.getKey === 'function') {
        try {
          const k = kv.getKey('github-copilot');
          if (k && String(k).trim()) return String(k).trim();
        } catch (_e) { /* locked or missing */ }
      }
      return '';
    }

    async function ghFetch(pathWithQuery, opts, execCtx) {
      const o = opts && typeof opts === 'object' ? opts : {};
      const base = getMod(d, 'providerBase', 'CarnSiAiProviderBase');
      if (!base || typeof base.fetchWithBackoff !== 'function') {
        throw new Error('CarnSiAiProviderBase is unavailable.');
      }
      const method = String(o.method || 'GET').toUpperCase();
      if (!ALLOWED_METHODS.has(method)) {
        throw new Error('HTTP method "' + method + '" is not permitted.');
      }
      const apiPath = normalizeApiPath(pathWithQuery);
      const url = ORIGIN + apiPath;
      const headers = {
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': resolveApiVersion()
      };
      const token = o.token !== undefined ? String(o.token || '').trim() : resolveToken();
      if (token) {
        headers['Authorization'] = 'Bearer ' + token;
      }
      const init = {
        method: method,
        headers: headers,
        signal: (execCtx && execCtx.signal) || o.signal
      };
      if (o.body !== undefined && o.body !== null && method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(o.body);
      }
      const fetchFn = base.resolveFetch(d.fetchFn);
      const res = await base.fetchWithBackoff(fetchFn, url, init, { maxRetries: 1 });
      if (!res.ok) {
        const errText = await base.readErrorBody(res);
        throw new Error('GitHub API ' + method + ' ' + apiPath + ' failed (' + res.status + '): ' + errText);
      }
      if (res.status === 204) return { ok: true, status: 204 };
      const ct = res.headers && typeof res.headers.get === 'function' ? (res.headers.get('content-type') || '') : '';
      if (ct && !/json/i.test(ct)) {
        return { ok: true, status: res.status, text: await res.text() };
      }
      return await res.json();
    }

    function buildQuery(params) {
      const qs = new URLSearchParams();
      Object.keys(params || {}).forEach(function (k) {
        const v = params[k];
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      });
      const s = qs.toString();
      return s ? ('?' + s) : '';
    }

    return [
      {
        id: 'github.get_user',
        name: 'github_get_user',
        isWrite: false,
        description: 'Get the authenticated GitHub user (/user) or a public user profile (/users/{username}).',
        parameters: {
          type: 'object',
          properties: {
            username: { type: 'string', description: 'Optional GitHub username. Omit to fetch the authenticated user.' }
          }
        },
        execute: async function (args, execCtx) {
          const u = args && args.username ? String(args.username).trim() : '';
          return ghFetch(u ? ('/users/' + encodeURIComponent(u)) : '/user', { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.list_repos',
        name: 'github_list_repos',
        isWrite: false,
        description: 'List GitHub repositories for the authenticated user, an org, or a username.',
        parameters: {
          type: 'object',
          properties: {
            org: { type: 'string', description: 'Optional organization login.' },
            username: { type: 'string', description: 'Optional username.' },
            per_page: { type: 'number', description: 'Results per page (default 20, max 100).' },
            sort: { type: 'string', description: 'created | updated | pushed | full_name' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const q = buildQuery({
            per_page: Math.min(100, Math.max(1, Number(a.per_page) || 20)),
            sort: a.sort || 'updated'
          });
          if (a.org) return ghFetch('/orgs/' + encodeURIComponent(String(a.org).trim()) + '/repos' + q, { method: 'GET' }, execCtx);
          if (a.username) return ghFetch('/users/' + encodeURIComponent(String(a.username).trim()) + '/repos' + q, { method: 'GET' }, execCtx);
          return ghFetch('/user/repos' + q, { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.get_repo',
        name: 'github_get_repo',
        isWrite: false,
        description: 'Get metadata for a GitHub repository (owner/repo).',
        parameters: {
          type: 'object',
          required: ['repo'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' }
          }
        },
        execute: async function (args, execCtx) {
          const r = parseRepoSlug(args && args.repo);
          return ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo), { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.list_issues',
        name: 'github_list_issues',
        isWrite: false,
        description: 'List issues for a GitHub repository (owner/repo).',
        parameters: {
          type: 'object',
          required: ['repo'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            state: { type: 'string', description: 'open | closed | all' },
            labels: { type: 'string', description: 'Comma-separated label names.' },
            per_page: { type: 'number', description: 'Results per page (default 20, max 100).' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const q = buildQuery({
            state: a.state || 'open',
            labels: a.labels,
            per_page: Math.min(100, Math.max(1, Number(a.per_page) || 20))
          });
          return ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/issues' + q, { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.create_issue',
        name: 'github_create_issue',
        isWrite: true,
        description: 'Create a new issue in a GitHub repository (requires write permission).',
        parameters: {
          type: 'object',
          required: ['repo', 'title'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            title: { type: 'string', description: 'Issue title.' },
            body: { type: 'string', description: 'Issue body (Markdown).' },
            labels: { type: 'array', items: { type: 'string' }, description: 'Optional label names.' },
            assignees: { type: 'array', items: { type: 'string' }, description: 'Optional assignee logins.' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const title = String(a.title || '').trim();
          if (!title) throw new Error('title is required.');
          const body = { title: title };
          if (a.body !== undefined) body.body = String(a.body);
          if (Array.isArray(a.labels)) body.labels = a.labels;
          if (Array.isArray(a.assignees)) body.assignees = a.assignees;
          return ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/issues', { method: 'POST', body: body }, execCtx);
        }
      },
      {
        id: 'github.list_pulls',
        name: 'github_list_pulls',
        isWrite: false,
        description: 'List pull requests for a GitHub repository (owner/repo).',
        parameters: {
          type: 'object',
          required: ['repo'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            state: { type: 'string', description: 'open | closed | all' },
            per_page: { type: 'number', description: 'Results per page (default 20, max 100).' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const q = buildQuery({
            state: a.state || 'open',
            per_page: Math.min(100, Math.max(1, Number(a.per_page) || 20))
          });
          return ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/pulls' + q, { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.get_file',
        name: 'github_get_file',
        isWrite: false,
        description: 'Read a file (or directory listing) from a GitHub repository via /contents/.',
        parameters: {
          type: 'object',
          required: ['repo', 'path'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            path: { type: 'string', description: 'File or directory path inside the repo.' },
            ref: { type: 'string', description: 'Optional branch, tag, or commit SHA.' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const encoded = encodeRepoPath(a.path);
          const q = buildQuery({ ref: a.ref });
          const data = await ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/contents/' + encoded + q, { method: 'GET' }, execCtx);
          if (data && !Array.isArray(data) && data.encoding === 'base64' && typeof data.content === 'string') {
            return Object.assign({}, data, { decodedContent: decodeBase64Utf8(data.content) });
          }
          return data;
        }
      },
      {
        id: 'github.search',
        name: 'github_search',
        isWrite: false,
        description: 'Search GitHub repositories, issues, code, users, commits, or topics.',
        parameters: {
          type: 'object',
          required: ['kind', 'q'],
          properties: {
            kind: { type: 'string', description: 'repositories | issues | code | users | commits | topics' },
            q: { type: 'string', description: 'GitHub search query string.' },
            per_page: { type: 'number', description: 'Results per page (default 10, max 100).' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const kind = String(a.kind || '').trim().toLowerCase();
          if (!ALLOWED_SEARCH_KINDS.has(kind)) {
            throw new Error('Unsupported search kind "' + kind + '".');
          }
          const qStr = String(a.q || '').trim();
          if (!qStr) throw new Error('q is required.');
          const q = buildQuery({ q: qStr, per_page: Math.min(100, Math.max(1, Number(a.per_page) || 10)) });
          return ghFetch('/search/' + kind + q, { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.list_workflows',
        name: 'github_list_workflows',
        isWrite: false,
        description: 'List GitHub Actions workflows for a repository.',
        parameters: {
          type: 'object',
          required: ['repo'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' }
          }
        },
        execute: async function (args, execCtx) {
          const r = parseRepoSlug(args && args.repo);
          return ghFetch('/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/actions/workflows', { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.list_agent_tasks',
        name: 'github_list_agent_tasks',
        isWrite: false,
        description: 'List GitHub Copilot cloud agent tasks for a repository.',
        parameters: {
          type: 'object',
          required: ['repo'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            state: { type: 'string', description: 'queued | in_progress | completed | failed' },
            per_page: { type: 'number', description: 'Results per page (default 20, max 100).' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const q = buildQuery({
            state: a.state,
            per_page: Math.min(100, Math.max(1, Number(a.per_page) || 20))
          });
          return ghFetch('/agents/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/tasks' + q, { method: 'GET' }, execCtx);
        }
      },
      {
        id: 'github.start_agent_task',
        name: 'github_start_agent_task',
        isWrite: true,
        description: 'Start a GitHub Copilot cloud agent task in a repository.',
        parameters: {
          type: 'object',
          required: ['repo', 'prompt'],
          properties: {
            repo: { type: 'string', description: 'Repository in owner/repo format.' },
            prompt: { type: 'string', description: 'Task instructions for the Copilot cloud agent.' },
            custom_agent: { type: 'string', description: 'Optional custom agent identifier.' },
            base_ref: { type: 'string', description: 'Optional base branch or ref.' },
            create_pull_request: { type: 'boolean', description: 'Whether to open a PR automatically.' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          const r = parseRepoSlug(a.repo);
          const prompt = String(a.prompt || '').trim();
          if (!prompt) throw new Error('prompt is required.');
          const body = { prompt: prompt };
          if (a.custom_agent) body.custom_agent = String(a.custom_agent);
          if (a.base_ref) body.base_ref = String(a.base_ref);
          if (a.create_pull_request !== undefined) body.create_pull_request = Boolean(a.create_pull_request);
          return ghFetch('/agents/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo) + '/tasks', { method: 'POST', body: body }, execCtx);
        }
      },
      {
        id: 'github.request',
        name: 'github_request',
        isWrite: true,
        description: 'Call any GitHub REST API (2026-03-10) endpoint path strictly on https://api.github.com. Docs: ' + DOCS_URL,
        parameters: {
          type: 'object',
          required: ['path'],
          properties: {
            method: { type: 'string', description: 'GET | POST | PUT | PATCH | DELETE (default GET).' },
            path: { type: 'string', description: 'Relative api.github.com path (e.g. /repos/owner/repo/releases).' },
            body: { type: 'object', description: 'Optional JSON request body for non-GET methods.' }
          }
        },
        execute: async function (args, execCtx) {
          const a = args || {};
          return ghFetch(a.path, { method: a.method || 'GET', body: a.body }, execCtx);
        }
      }
    ];
  }

  return {
    ORIGIN,
    DOCS_URL,
    DEFAULT_API_VERSION,
    parseRepoSlug,
    normalizeApiPath,
    createTools
  };
});
