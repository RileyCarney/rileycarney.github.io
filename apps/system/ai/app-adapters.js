/* ==========================================================================
   apps/system/ai/app-adapters.js
   Centralized per-app AI API adapters for all 19 carn.si applications.
   - Zero external dependencies. UMD: window.CarnSiAppAdapters / module.exports
   - Registers each app with window.CarnSiAI (WebMCP, RiApp relay, postMessage
     RPC, and the logged-in "AI / API" drawer).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAppAdapters = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          api.initCurrentApp();
        });
      } else {
        api.initCurrentApp();
      }
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const ADAPTER_SLUGS = (function () {
    if (root && root.CarnSiApiKeys && Array.isArray(root.CarnSiApiKeys.DEFAULT_APP_SLUGS)) {
      return root.CarnSiApiKeys.DEFAULT_APP_SLUGS;
    }
    if (typeof require === 'function') {
      try {
        const apiKeys = require('./api-keys.js');
        if (apiKeys && Array.isArray(apiKeys.DEFAULT_APP_SLUGS)) {
          return apiKeys.DEFAULT_APP_SLUGS;
        }
      } catch (_e) { /* fallback below */ }
    }
    return Object.freeze([
      'agent-context-studio',
      'ai-connect',
      'ai-cost-calculator',
      'amazon-returns',
      'c2pa-verifier',
      'calendar',
      'dashboard-design',
      'education',
      'general-design',
      'har-analyzer',
      'icon-design',
      'local-media-studio',
      'local-sql-bench',
      'music-player',
      'npc-studio',
      'nugget',
      'paint',
      'passkey-lab',
      'password-manager',
      'pinball',
      'programming',
      'rc-travel',
      'rc-typing',
      'site-exporter',
      'solitaire',
      'testing',
      'to-do-list',
      'website-design'
    ]);
  })();

  function makeErr(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
  }

  function safeStorage(env) {
    if (env) {
      const candidates = ['self', 'parent', 'opener'];
      for (let i = 0; i < candidates.length; i++) {
        try {
          const win = candidates[i] === 'self' ? env : env[candidates[i]];
          if (win && (candidates[i] === 'self' || win !== env) &&
              win.RCSecureStore && win.RCSecureStore.localStorage &&
              typeof win.RCSecureStore.localStorage.getItem === 'function') {
            return win.RCSecureStore.localStorage;
          }
        } catch (_e) { /* ignore cross-origin */ }
      }
    }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (_e) { /* ignore */ }
    return null;
  }

  function bytesToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(bytes).toString('base64');
    }
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function parse24(str, fallback) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(str || '');
    if (!m) return fallback;
    const h = Number(m[1]);
    const mm = Number(m[2]);
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return fallback;
    return h * 60 + mm;
  }

  function readJsonKey(env, key, fallback) {
    const ls = safeStorage(env);
    if (!ls) return fallback;
    try {
      const raw = ls.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  function writeJsonKey(env, key, value) {
    const ls = safeStorage(env);
    if (!ls) throw makeErr('INTERNAL_ERROR', 'Storage is unavailable.');
    ls.setItem(key, JSON.stringify(value));
  }

  function buildDesignActions(slug, env) {
    function getPresets() {
      const list = (env && Array.isArray(env.PRESETS)) ? env.PRESETS : [];
      return list;
    }
    return {
      listStyles: {
        description: 'List available design styles/philosophies with IDs, names, and categories.',
        readOnly: true,
        inputSchema: {
          type: 'object',
          properties: {
            category: { type: 'string' },
            query: { type: 'string' }
          }
        },
        handler: function (params) {
          const cat = params.category ? String(params.category).toLowerCase() : '';
          const q = params.query ? String(params.query).toLowerCase() : '';
          const items = getPresets().map(function (p, i) {
            return {
              id: p.id !== undefined ? String(p.id) : String(i + 1),
              name: p.name || p.title || ('Style ' + (i + 1)),
              category: p.category || p.archetype || p.group || ''
            };
          }).filter(function (item) {
            if (cat && item.category.toLowerCase().indexOf(cat) === -1) return false;
            if (q && (item.name + ' ' + item.category + ' ' + item.id).toLowerCase().indexOf(q) === -1) return false;
            return true;
          });
          return { app: slug, total: items.length, styles: items };
        }
      },
      exportSkillMd: {
        description: 'Export the SKILL.md specification for a design style so an AI agent can reproduce it.',
        readOnly: true,
        inputSchema: {
          type: 'object',
          required: ['styleId'],
          properties: {
            styleId: { type: 'string', minLength: 1 }
          }
        },
        handler: function (params) {
          const presets = getPresets();
          const target = String(params.styleId);
          const found = presets.find(function (p, i) {
            return String(p.id !== undefined ? p.id : (i + 1)) === target ||
              String(p.name || p.title || '').toLowerCase() === target.toLowerCase();
          });
          if (!found) {
            throw makeErr('NOT_FOUND', 'Design style not found: ' + target);
          }
          if (env && typeof env.generateSkillMarkdown === 'function') {
            return { styleId: target, markdown: env.generateSkillMarkdown(found) };
          }
          return {
            styleId: target,
            name: found.name || found.title || target,
            markdown: '# ' + (found.name || found.title || target) + '\n\n' + JSON.stringify(found, null, 2)
          };
        }
      },
      selectStyle: {
        description: 'Switch the live preview to a specific design style ID.',
        readOnly: true,
        inputSchema: {
          type: 'object',
          required: ['styleId'],
          properties: {
            styleId: { type: 'string', minLength: 1 }
          }
        },
        handler: function (params) {
          const presets = getPresets();
          const target = String(params.styleId);
          const idx = presets.findIndex(function (p, i) {
            return String(p.id !== undefined ? p.id : (i + 1)) === target;
          });
          if (idx === -1) {
            throw makeErr('NOT_FOUND', 'Design style not found: ' + target);
          }
          if (env && typeof env.renderPreset === 'function') {
            env.renderPreset(presets[idx]);
          }
          return { selected: true, styleId: target, index: idx };
        }
      }
    };
  }

  function getAdapterDefinition(slug, envOverride) {
    const env = envOverride || root;
    const s = String(slug || '').trim().toLowerCase();

    switch (s) {
      case 'agent-context-studio':
        return {
          slug: s,
          title: 'Agent Context Studio',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            lintDocument: {
              description: 'Lint AGENTS.md, SKILL.md, llms.txt, or MCP JSON Schema and scan for prompt injection.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                required: ['kind', 'content'],
                properties: {
                  kind: { type: 'string', enum: ['agents-md', 'skill-md', 'llms-txt', 'mcp-schema'] },
                  content: { type: 'string' },
                  includeTokenEstimate: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const lint = env && env.SchemaLint;
                const tok = env && env.TokenEstimate;
                const kindMap = { 'agents-md': 'agents', 'skill-md': 'skill', 'llms-txt': 'llms', 'mcp-schema': 'mcp-json' };
                const mapped = kindMap[params.kind] || params.kind;
                const findings = (lint && typeof lint.lint === 'function')
                  ? lint.lint(params.content, mapped)
                  : { warnings: [], errors: [], note: 'SchemaLint not loaded' };
                const injection = (lint && typeof lint.scanSecurity === 'function')
                  ? lint.scanSecurity(params.content)
                  : [];
                const tokens = (params.includeTokenEstimate !== false && tok && typeof tok.estimateTokens === 'function')
                  ? tok.estimateTokens(params.content)
                  : null;
                return { kind: params.kind, findings: findings, injection: injection, tokens: tokens };
              }
            },
            simulateWebMcpTool: {
              description: 'Validate and simulate a WebMCP tool call against an input schema.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                required: ['toolName', 'inputSchema', 'args'],
                properties: {
                  toolName: { type: 'string' },
                  preset: { type: 'string' },
                  inputSchema: { type: 'object' },
                  args: { type: 'object' }
                }
              },
              handler: function (params) {
                const sim = env && env.WebMcpSim;
                if (sim && typeof sim.runMockPreset === 'function') {
                  return sim.runMockPreset(params.preset || 'search-docs', params.args, params.toolName);
                }
                return { toolName: params.toolName, simulated: true, args: params.args };
              }
            },
            listTemplates: {
              description: 'List built-in templates for AGENTS.md, SKILL.md, llms.txt, and MCP schemas.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const tpl = env && env.AgentStudioTemplates;
                return {
                  templates: (tpl && typeof tpl.listTemplates === 'function') ? tpl.listTemplates() : []
                };
              }
            }
          }
        };

      case 'amazon-returns':
        return {
          slug: s,
          title: 'Amazon Returns',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            listReturns: {
              description: 'List tracked Amazon return items (excludes raw QR image blobs).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['pending', 'dropped-off', 'refunded', 'all'] }
                }
              },
              handler: async function (params) {
                const db = env && env.AmazonReturnsDB;
                if (!db) return { items: [], note: 'AmazonReturnsDB not loaded' };
                let raw;
                if (typeof db.getAllState === 'function') {
                  const st = await db.getAllState();
                  raw = st && Array.isArray(st.items) ? st.items : [];
                } else {
                  const listFn = db.getAllReturns || db.listReturns || db.getAll;
                  raw = typeof listFn === 'function' ? await listFn.call(db) : [];
                }
                const status = params.status || 'all';
                const items = (Array.isArray(raw) ? raw : []).map(function (it) {
                  const copy = Object.assign({}, it);
                  delete copy.image;
                  delete copy.qrBlob;
                  delete copy.qrDataUrl;
                  delete copy.imageBlob;
                  return copy;
                }).filter(function (it) {
                  if (status === 'all') return true;
                  return String(it.status || 'pending').toLowerCase() === status;
                });
                return { count: items.length, items: items };
              }
            },
            addReturn: {
              description: 'Add a new Amazon return item to local IndexedDB storage.',
              readOnly: false,
              requiresAuth: true,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                required: ['title', 'returnType'],
                properties: {
                  title: { type: 'string', minLength: 1 },
                  orderId: { type: 'string' },
                  returnType: { type: 'string', minLength: 1 },
                  labelRequired: { type: 'boolean' },
                  dueDate: { type: 'string' },
                  notes: { type: 'string' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: async function (params) {
                const db = env && env.AmazonReturnsDB;
                if (!db) throw makeErr('INTERNAL_ERROR', 'AmazonReturnsDB not loaded.');
                if (typeof db.addItem === 'function') {
                  const created = await db.addItem({
                    orderId: params.orderId || '',
                    returnTypeId: params.returnType,
                    needsLabel: Boolean(params.labelRequired)
                  });
                  return { created: true, id: created && created.id, item: created };
                }
                const addFn = db.addReturn || db.putReturn || db.saveReturn;
                if (typeof addFn !== 'function') {
                  throw makeErr('INTERNAL_ERROR', 'AmazonReturnsDB add method unavailable.');
                }
                const record = {
                  title: params.title,
                  orderId: params.orderId || '',
                  returnType: params.returnType,
                  labelRequired: Boolean(params.labelRequired),
                  dueDate: params.dueDate || null,
                  notes: params.notes || '',
                  status: 'pending',
                  createdAt: new Date().toISOString()
                };
                const id = await addFn.call(db, record);
                return { created: true, id: id, item: record };
              }
            }
          }
        };

      case 'c2pa-verifier':
        return {
          slug: s,
          title: 'C2PA Verifier',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            getCapabilities: {
              description: 'Report supported media formats and loaded C2PA/EXIF/sanitizer modules.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                return {
                  formats: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'],
                  modules: {
                    jumbf: Boolean(env && env.C2PA_JUMBF),
                    cbor: Boolean(env && env.C2PA_CBOR),
                    verify: Boolean(env && env.C2PA_VERIFY),
                    meta: Boolean(env && env.C2PA_META),
                    sanitizer: Boolean(env && env.C2PA_SANITIZER)
                  }
                };
              }
            },
            inspectPayload: {
              description: 'Inspect a base64-encoded media file for C2PA JUMBF manifests and EXIF/XMP/GPS metadata.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['filename', 'mimeType', 'base64Data'],
                properties: {
                  filename: { type: 'string' },
                  mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'] },
                  base64Data: { type: 'string' }
                }
              },
              handler: function (params) {
                if (!env || !env.C2PA_JUMBF || !env.C2PA_META) {
                  throw makeErr('INTERNAL_ERROR', 'C2PA inspection modules not loaded.');
                }
                const binary = typeof atob === 'function' ? atob(params.base64Data) : Buffer.from(params.base64Data, 'base64').toString('binary');
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                const jumbf = typeof env.C2PA_JUMBF.extractC2paFromBuffer === 'function' ? env.C2PA_JUMBF.extractC2paFromBuffer(bytes) : null;
                const meta = typeof env.C2PA_META.extractMetadata === 'function' ? env.C2PA_META.extractMetadata(bytes, params.mimeType) : null;
                return {
                  filename: params.filename,
                  mimeType: params.mimeType,
                  byteLength: bytes.byteLength,
                  hasC2pa: Boolean(jumbf && jumbf.jumbfBytes && jumbf.jumbfBytes.length > 0),
                  c2pa: jumbf,
                  metadata: meta
                };
              }
            },
            sanitizeMedia: {
              description: 'Losslessly strip EXIF/XMP/GPS/C2PA metadata segments from a base64-encoded media payload.',
              readOnly: false,
              requiresConfirmation: false,
              inputSchema: {
                type: 'object',
                required: ['filename', 'mimeType', 'base64Data'],
                properties: {
                  filename: { type: 'string' },
                  mimeType: { type: 'string' },
                  base64Data: { type: 'string' },
                  stripC2pa: { type: 'boolean' },
                  stripExif: { type: 'boolean' }
                }
              },
              handler: function (params) {
                if (!env || !env.C2PA_SANITIZER || typeof env.C2PA_SANITIZER.sanitizeBuffer !== 'function') {
                  throw makeErr('INTERNAL_ERROR', 'C2PA sanitizer module not loaded.');
                }
                const binary = typeof atob === 'function' ? atob(params.base64Data) : Buffer.from(params.base64Data, 'base64').toString('binary');
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                const res = env.C2PA_SANITIZER.sanitizeBuffer(bytes, {
                  stripC2pa: params.stripC2pa !== false,
                  stripExif: params.stripExif !== false
                });
                return {
                  ok: Boolean(res && res.ok),
                  format: res && res.format,
                  filename: params.filename,
                  originalSize: res ? res.originalSize : bytes.byteLength,
                  sanitizedSize: res ? res.sanitizedSize : bytes.byteLength,
                  bytesRemoved: res ? res.bytesRemoved : 0,
                  removed: (res && res.removedItems) || [],
                  base64Data: res && res.cleanBytes ? bytesToBase64(res.cleanBytes) : null,
                  error: (res && res.error) || null
                };
              }
            }
          }
        };

      case 'calendar':
        return {
          slug: s,
          title: 'Calendar',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            listEvents: {
              description: 'List calendar events for a specific YYYY-MM-DD date.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: { date: { type: 'string' } }
              },
              handler: function (params) {
                const dateKey = params.date || new Date().toISOString().slice(0, 10);
                const cal = env && env.CarnsiCalendar;
                if (cal && typeof cal.byDate === 'function') {
                  const map = cal.byDate() || {};
                  return { date: dateKey, events: map[dateKey] || [] };
                }
                const raw = readJsonKey(env, 'rc_calendar_events_v1', []);
                const events = (Array.isArray(raw) ? raw : []).filter(function (ev) { return ev && ev.date === dateKey; });
                return { date: dateKey, events: events };
              }
            },
            nextEvent: {
              description: 'Return the next upcoming calendar event on or after today.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const today = new Date().toISOString().slice(0, 10);
                const cal = env && env.CarnsiCalendar;
                let all = [];
                if (cal && typeof cal.byDate === 'function') {
                  const map = cal.byDate() || {};
                  Object.keys(map).forEach(function (d) {
                    (map[d] || []).forEach(function (ev) { all.push(Object.assign({ date: d }, ev)); });
                  });
                } else {
                  const raw = readJsonKey(env, 'rc_calendar_events_v1', []);
                  all = Array.isArray(raw) ? raw : [];
                }
                const upcoming = all.filter(function (ev) { return ev && ev.date >= today; })
                  .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
                return { event: upcoming[0] || null };
              }
            },
            gotoDate: {
              description: 'Navigate the Calendar UI to a specific YYYY-MM-DD date.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                required: ['date'],
                properties: { date: { type: 'string', minLength: 10 } }
              },
              handler: function (params) {
                if (env && typeof env.postMessage === 'function') {
                  const origin = (env.location && env.location.protocol !== 'file:' && env.location.origin && env.location.origin !== 'null')
                    ? env.location.origin
                    : '*';
                  try { env.postMessage({ type: 'carnsi:calendar-set-date', date: params.date }, origin); } catch (_e) { /* ignore */ }
                }
                return { date: params.date };
              }
            },
            createEvent: {
              description: 'Create a calendar event in shared encrypted storage.',
              readOnly: false,
              requiresAuth: true,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                required: ['date', 'title'],
                properties: {
                  date: { type: 'string', minLength: 10 },
                  title: { type: 'string', minLength: 1 },
                  startTime: { type: 'string' },
                  endTime: { type: 'string' },
                  allDay: { type: 'boolean' },
                  location: { type: 'string' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const cal = env && env.CarnsiCalendar;
                const parseTime = (cal && typeof cal.parse24 === 'function') ? cal.parse24 : parse24;
                const allDay = Boolean(params.allDay);
                const parsedStart = parseTime(params.startTime, 0);
                const parsedEnd = parseTime(params.endTime, Math.min(1439, parsedStart + 60));
                const startMin = allDay ? 0 : (parsedStart != null ? parsedStart : 0);
                const endMin = allDay ? 1439 : (parsedEnd != null ? parsedEnd : Math.min(1439, startMin + 60));
                if (cal && typeof cal.addEvent === 'function') {
                  const saved = cal.addEvent({
                    date: params.date,
                    title: params.title,
                    allDay: allDay,
                    startMin: startMin,
                    endMin: endMin,
                    location: params.location || ''
                  });
                  return { created: Boolean(saved), event: saved };
                }
                const ev = {
                  id: 'ev_' + Date.now(),
                  date: params.date,
                  title: params.title,
                  allDay: allDay,
                  startMin: startMin,
                  endMin: endMin,
                  startTime: params.startTime || '',
                  endTime: params.endTime || '',
                  location: params.location || ''
                };
                const raw = readJsonKey(env, 'rc_calendar_events_v1', []);
                const list = Array.isArray(raw) ? raw : [];
                list.push(ev);
                writeJsonKey(env, 'rc_calendar_events_v1', list);
                return { created: true, event: ev };
              }
            }
          }
        };

      case 'dashboard-design':
      case 'general-design':
      case 'icon-design':
      case 'website-design':
        return {
          slug: s,
          title: s.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }),
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: buildDesignActions(s, env)
        };

      case 'ai-cost-calculator':
        return {
          slug: s,
          title: 'AI Cost Calculator',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            estimateTokens: {
              description: 'Approximate token count (low, expected, high) for a text, code, JSON or CJK string.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['text'],
                properties: {
                  text: { type: 'string' },
                  kind: { type: 'string', enum: ['auto', 'prose', 'code', 'json', 'cjk'] }
                }
              },
              handler: function (params) {
                if (!env || !env.AiEstimate) throw makeErr('INTERNAL_ERROR', 'AI estimate module not loaded.');
                return env.AiEstimate.estimateTokens(params.text, { kind: params.kind || 'auto' });
              }
            },
            estimateCost: {
              description: 'Compare estimated USD cost per run, day and month across AI models for a workload (draft, unverified prices).',
              readOnly: true,
              inputSchema: {
                type: 'object',
                properties: {
                  scenario: { type: 'string', enum: ['chat', 'agent', 'rag', 'summarize', 'batch', 'vision', 'audio', 'custom'] },
                  params: { type: 'object' },
                  inputTokens: { type: 'number', minimum: 0 },
                  outputTokens: { type: 'number', minimum: 0 },
                  calls: { type: 'number', minimum: 1 },
                  runsPerDay: { type: 'number', minimum: 0 },
                  daysPerMonth: { type: 'number', minimum: 1, maximum: 31 },
                  cachedPercent: { type: 'number', minimum: 0, maximum: 100 },
                  batch: { type: 'boolean' },
                  modelIds: { type: 'array', items: { type: 'string' } }
                }
              },
              handler: function (params) {
                if (!env || !env.AiPricing || !env.AiScenarios || !env.AI_PRICING || !env.AiEstimate) {
                  throw makeErr('INTERNAL_ERROR', 'AI cost modules not loaded.');
                }
                const sc = env.AiScenarios.get(params.scenario || 'custom');
                let shape;
                let runs = params.runsPerDay;
                if (params.inputTokens != null || params.outputTokens != null) {
                  shape = { input: params.inputTokens || 0, output: params.outputTokens || 0, calls: params.calls || 1 };
                } else {
                  const merged = Object.assign(env.AiScenarios.defaults(sc), params.params || {});
                  shape = sc.shape(merged);
                  if (runs == null) runs = merged.runs;
                }
                const plan = {
                  cachedFraction: Math.min(100, Math.max(0, params.cachedPercent || 0)) / 100,
                  batch: params.batch === true || (params.batch == null && sc.batch === true),
                  runsPerDay: runs == null ? 1 : runs,
                  daysPerMonth: params.daysPerMonth || 22
                };
                const wanted = Array.isArray(params.modelIds) && params.modelIds.length ? new Set(params.modelIds) : null;
                const band = { low: env.AiEstimate.BAND_LOW, expected: 1, high: env.AiEstimate.BAND_HIGH };
                const results = env.AI_PRICING.models
                  .filter(function (m) { return !wanted || wanted.has(m.id); })
                  .map(function (m) {
                    const r = env.AiPricing.rollup(m, band, shape, plan);
                    return { id: m.id, name: m.name, provider: m.provider, perRunUsd: r.expected.run, perDayUsd: r.expected.day,
                      perMonthUsd: r.expected.month, monthRangeUsd: [r.low.month, r.high.month], fitsContext: r.fits, verified: !!m.verified };
                  })
                  .sort(function (a, b) { return a.perMonthUsd - b.perMonthUsd; });
                return { currency: 'USD', priceAsOf: env.AI_PRICING.asOf, pricesVerified: false, usage: shape, results: results };
              }
            }
          }
        };

      case 'har-analyzer':
        return {
          slug: s,
          title: 'HAR Analyzer & Sanitizer',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            analyzeHar: {
              description: 'Parse a HAR 1.2 JSON object and return status distributions, slow requests, top hosts, and issues.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['har'],
                properties: { har: { type: 'object' } }
              },
              handler: function (params) {
                if (!env || !env.HarParse || typeof env.HarParse.parseHarObject !== 'function' ||
                    !env.HarAnalyze || typeof env.HarAnalyze.analyzeHar !== 'function') {
                  throw makeErr('INTERNAL_ERROR', 'HAR analysis modules not loaded.');
                }
                const parsed = env.HarParse.parseHarObject(params.har);
                return env.HarAnalyze.analyzeHar(parsed);
              }
            },
            sanitizeHar: {
              description: 'Redact sensitive tokens, cookies, and Authorization headers from a HAR JSON payload.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['har'],
                properties: {
                  har: { type: 'object' },
                  rules: { type: 'object' }
                }
              },
              handler: function (params) {
                if (!env || !env.HarSanitize || typeof env.HarSanitize.sanitizeHar !== 'function') {
                  throw makeErr('INTERNAL_ERROR', 'HAR sanitizer module not loaded.');
                }
                return env.HarSanitize.sanitizeHar(params.har, params.rules || {});
              }
            }
          }
        };

      case 'local-media-studio':
        return {
          slug: s,
          title: 'Media Studio',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            probeCapabilities: {
              description: 'Report browser support for WebCodecs, WebGPU, Canvas 2D fallback, and OPFS.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: async function () {
                const probe = env && env.MediaCapabilityProbe;
                if (probe && typeof probe.probeAll === 'function') {
                  return probe.probeAll();
                }
                return {
                  webCodecs: typeof (env && env.VideoDecoder) !== 'undefined',
                  webGpu: Boolean(env && env.navigator && env.navigator.gpu),
                  opfs: Boolean(env && env.navigator && env.navigator.storage && env.navigator.storage.getDirectory)
                };
              }
            },
            addRedactionRegion: {
              description: 'Add a timed PII redaction box (solid-black, pixelate, or blur) to the active timeline.',
              readOnly: false,
              requiresConfirmation: false,
              inputSchema: {
                type: 'object',
                required: ['x', 'y', 'width', 'height', 'startSec', 'endSec', 'mode'],
                properties: {
                  x: { type: 'number', minimum: 0, maximum: 1 },
                  y: { type: 'number', minimum: 0, maximum: 1 },
                  width: { type: 'number', minimum: 0, maximum: 1 },
                  height: { type: 'number', minimum: 0, maximum: 1 },
                  startSec: { type: 'number', minimum: 0 },
                  endSec: { type: 'number', minimum: 0 },
                  mode: { type: 'string', enum: ['solid-black', 'pixelate', 'blur'] }
                }
              },
              handler: function (params) {
                const app = env && env.MediaStudioApp;
                if (app && typeof app.addRedaction === 'function') {
                  return app.addRedaction(params);
                }
                return { queued: true, region: params };
              }
            }
          }
        };

      case 'local-sql-bench':
        return {
          slug: s,
          title: 'Local SQL Bench',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            listTables: {
              description: 'List loaded in-memory/OPFS tables with row counts and column schemas.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const adapter = env && env.SqlEngineAdapter;
                if (adapter && typeof adapter.listTables === 'function') {
                  return { tables: adapter.listTables() };
                }
                return { tables: [] };
              }
            },
            runQuery: {
              description: 'Execute a read-only SQL query against loaded local tables.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                required: ['sql'],
                properties: {
                  sql: { type: 'string', minLength: 1 },
                  maxRows: { type: 'integer', minimum: 1, maximum: 5000 }
                }
              },
              handler: function (params) {
                const sql = String(params.sql || '').trim();
                const engineMod = env && env.LocalSqlEngine;
                if (engineMod && typeof engineMod.splitStatements === 'function' &&
                    typeof engineMod.isReadOnlyStatement === 'function') {
                  const stmts = engineMod.splitStatements(sql).filter(function (st) {
                    return Array.isArray(st) && st.some(function (tok) { return tok && tok.type !== 'EOF'; });
                  });
                  if (stmts.length !== 1 || !engineMod.isReadOnlyStatement(sql)) {
                    throw makeErr('INVALID_PARAMS', 'Only a single read-only SELECT/WITH/EXPLAIN query is allowed.');
                  }
                } else {
                  if (sql.includes(';') || !/^\s*(SELECT|WITH|EXPLAIN)\b/i.test(sql)) {
                    throw makeErr('INVALID_PARAMS', 'Only a single read-only SELECT/WITH/EXPLAIN query is allowed.');
                  }
                }
                if (engineMod && typeof engineMod.execute === 'function') {
                  return engineMod.execute(sql, { maxRows: params.maxRows || 200 });
                }
                throw makeErr('INTERNAL_ERROR', 'LocalSqlEngine is not loaded.');
              }
            }
          }
        };

      case 'education':
        return {
          slug: s,
          title: 'Education',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            listSubjects: {
              description: 'List the five focus subjects (IT, Programming, Mathematics, Design, Social Media) with subcategories and completion counts.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                const progress = (app && typeof app.getProgress === 'function') ? app.getProgress() : {};
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                return { subjects: eng.getSubjectsSummary(lessons, progress) };
              }
            },
            listLessons: {
              description: 'List dual-audience task playbooks filtered by subject, subcategory, difficulty, or query.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                properties: {
                  subject: { type: 'string', enum: ['all', 'it', 'programming', 'mathematics', 'design', 'social-media'] },
                  subcategory: { type: 'string' },
                  difficulty: { type: 'string', enum: ['all', 'Beginner', 'Intermediate', 'Advanced'] },
                  query: { type: 'string' }
                }
              },
              handler: function (params) {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                const filtered = eng.filterLessons(lessons, params || {});
                return {
                  total: filtered.length,
                  lessons: filtered.map(function (l) {
                    return {
                      id: l.id,
                      title: l.title,
                      subject: l.subject,
                      subcategory: l.subcategory,
                      difficulty: l.difficulty,
                      estimatedMinutes: l.estimatedMinutes,
                      tags: l.tags || [],
                      summary: l.summary || ''
                    };
                  })
                };
              }
            },
            getLesson: {
              description: 'Retrieve the full Human Guide and AI Playbook for a task by ID, optionally focusing it in the UI.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id'],
                properties: {
                  id: { type: 'string', minLength: 1 },
                  focus: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                const lesson = eng.getLessonById(lessons, params.id);
                if (!lesson) throw makeErr('NOT_FOUND', 'Task playbook not found: ' + params.id);
                if (params.focus && app && typeof app.focusLesson === 'function') {
                  app.focusLesson(lesson.id);
                }
                return { lesson: lesson };
              }
            },
            exportSkillMd: {
              description: 'Export a task playbook as AI-ready SKILL.md, JSON, system prompt, or WebMCP snippet.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id'],
                properties: {
                  id: { type: 'string', minLength: 1 },
                  format: { type: 'string', enum: ['skill_md', 'json', 'system_prompt', 'webmcp'] }
                }
              },
              handler: function (params) {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                const lesson = eng.getLessonById(lessons, params.id);
                if (!lesson) throw makeErr('NOT_FOUND', 'Task playbook not found: ' + params.id);
                const format = params.format || 'skill_md';
                let content = '';
                if (format === 'json') content = eng.toAiPlaybookJson(lesson);
                else if (format === 'system_prompt') content = eng.toSystemPrompt(lesson);
                else if (format === 'webmcp') content = eng.toWebMcpSnippet(lesson);
                else content = eng.toSkillMarkdown(lesson);
                return { id: lesson.id, title: lesson.title, format: format, content: content };
              }
            },
            verifyPractice: {
              description: 'Deterministically verify a practice answer for a specific task playbook.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id', 'answer'],
                properties: {
                  id: { type: 'string', minLength: 1 },
                  answer: { type: 'string' }
                }
              },
              handler: function (params) {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                const lesson = eng.getLessonById(lessons, params.id);
                if (!lesson) throw makeErr('NOT_FOUND', 'Task playbook not found: ' + params.id);
                return eng.verifyPractice(lesson, params.answer);
              }
            },
            getProgress: {
              description: 'Return overall and per-subject completion statistics.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = (env && env.EducationEngine) || (typeof require === 'function' ? require('../../education/education-engine.js') : null);
                const cur = (env && env.EducationCurriculum) || (typeof require === 'function' ? require('../../education/curriculum-data.js') : null);
                const app = env && env.EducationApp;
                const lessons = (app && typeof app.getAllLessons === 'function')
                  ? app.getAllLessons()
                  : (cur && Array.isArray(cur.LESSONS) ? cur.LESSONS : []);
                const progress = (app && typeof app.getProgress === 'function') ? app.getProgress() : {};
                if (!eng) throw makeErr('INTERNAL_ERROR', 'EducationEngine unavailable.');
                return eng.getOverallStats(lessons, progress);
              }
            }
          }
        };

      case 'testing':
        return {
          slug: s,
          title: 'Testing',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            listAreas: {
              description: 'List all five testing areas (Mathematics, AI, IT Concepts, Psychological Screeners, Memory Tests) with completion counts and grades.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = (env && env.TestingEngine) || (typeof require === 'function' ? require('../../testing/testing-engine.js') : null);
                const cat = (env && env.TestingCatalog) || (typeof require === 'function' ? require('../../testing/tests-data.js') : null);
                const app = env && env.TestingApp;
                const tests = (app && typeof app.getAllTests === 'function')
                  ? app.getAllTests()
                  : (cat && Array.isArray(cat.TESTS) ? cat.TESTS : []);
                const results = (app && typeof app.getResults === 'function') ? app.getResults() : {};
                if (!eng) throw makeErr('INTERNAL_ERROR', 'TestingEngine unavailable.');
                return { areas: eng.getGradingSummary(tests, results).areas };
              }
            },
            listTests: {
              description: 'List built-in tests filtered by area, difficulty, status, or search query.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                properties: {
                  area: { type: 'string', enum: ['all', 'mathematics', 'ai', 'it', 'psychology', 'memory'] },
                  difficulty: { type: 'string', enum: ['all', 'Beginner', 'Intermediate', 'Advanced'] },
                  status: { type: 'string', enum: ['all', 'not_started', 'in_progress', 'completed'] },
                  query: { type: 'string' }
                }
              },
              handler: function (params) {
                const eng = (env && env.TestingEngine) || (typeof require === 'function' ? require('../../testing/testing-engine.js') : null);
                const cat = (env && env.TestingCatalog) || (typeof require === 'function' ? require('../../testing/tests-data.js') : null);
                const app = env && env.TestingApp;
                const tests = (app && typeof app.getAllTests === 'function')
                  ? app.getAllTests()
                  : (cat && Array.isArray(cat.TESTS) ? cat.TESTS : []);
                const results = (app && typeof app.getResults === 'function') ? app.getResults() : {};
                if (!eng) throw makeErr('INTERNAL_ERROR', 'TestingEngine unavailable.');
                const filtered = eng.filterTests(tests, params || {}, results);
                return {
                  total: filtered.length,
                  tests: filtered.map(function (t) {
                    return {
                      id: t.id,
                      area: t.area,
                      kind: t.kind,
                      title: t.title,
                      difficulty: t.difficulty,
                      estimatedMinutes: t.estimatedMinutes,
                      status: eng.getTestStatus(t.id, results),
                      summary: t.summary || ''
                    };
                  })
                };
              }
            },
            getTest: {
              description: 'Retrieve full test definition by ID, optionally focusing it in the UI.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id'],
                properties: {
                  id: { type: 'string', minLength: 1 },
                  focus: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const eng = (env && env.TestingEngine) || (typeof require === 'function' ? require('../../testing/testing-engine.js') : null);
                const cat = (env && env.TestingCatalog) || (typeof require === 'function' ? require('../../testing/tests-data.js') : null);
                const app = env && env.TestingApp;
                const tests = (app && typeof app.getAllTests === 'function')
                  ? app.getAllTests()
                  : (cat && Array.isArray(cat.TESTS) ? cat.TESTS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'TestingEngine unavailable.');
                const test = eng.getTestById(tests, params.id);
                if (!test) throw makeErr('NOT_FOUND', 'Test not found: ' + params.id);
                if (params.focus && app && typeof app.focusTest === 'function') {
                  app.focusTest(test.id);
                }
                return { test: test };
              }
            },
            gradeTest: {
              description: 'Deterministically grade answers/responses/metrics for a knowledge, psychology, or memory test without mutating stored progress.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id'],
                properties: {
                  id: { type: 'string', minLength: 1 },
                  answers: { type: 'object' },
                  metrics: { type: 'object' }
                }
              },
              handler: function (params) {
                const eng = (env && env.TestingEngine) || (typeof require === 'function' ? require('../../testing/testing-engine.js') : null);
                const cat = (env && env.TestingCatalog) || (typeof require === 'function' ? require('../../testing/tests-data.js') : null);
                const app = env && env.TestingApp;
                const tests = (app && typeof app.getAllTests === 'function')
                  ? app.getAllTests()
                  : (cat && Array.isArray(cat.TESTS) ? cat.TESTS : []);
                if (!eng) throw makeErr('INTERNAL_ERROR', 'TestingEngine unavailable.');
                const test = eng.getTestById(tests, params.id);
                if (!test) throw makeErr('NOT_FOUND', 'Test not found: ' + params.id);
                if (test.kind === 'knowledge') return eng.gradeKnowledgeTest(test, params.answers || {});
                if (test.kind === 'psychology') return eng.scorePsychologyTest(test, params.answers || {});
                if (test.kind === 'memory') return eng.scoreMemoryResult(test, params.metrics || params.answers || {});
                throw makeErr('INTERNAL_ERROR', 'Unsupported test kind: ' + test.kind);
              }
            },
            getGradeSummary: {
              description: 'Return overall completion percentage across all tests, completion letter grade, average scored grade, and per-area summaries.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = (env && env.TestingEngine) || (typeof require === 'function' ? require('../../testing/testing-engine.js') : null);
                const cat = (env && env.TestingCatalog) || (typeof require === 'function' ? require('../../testing/tests-data.js') : null);
                const app = env && env.TestingApp;
                const tests = (app && typeof app.getAllTests === 'function')
                  ? app.getAllTests()
                  : (cat && Array.isArray(cat.TESTS) ? cat.TESTS : []);
                const results = (app && typeof app.getResults === 'function') ? app.getResults() : {};
                if (!eng) throw makeErr('INTERNAL_ERROR', 'TestingEngine unavailable.');
                return eng.getGradingSummary(tests, results);
              }
            }
          }
        };

      case 'music-player':
        return {
          slug: s,
          title: 'Music Player',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            listLibrary: {
              description: 'List folders and imported audio files in the shared virtual /data/ drive.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: async function () {
                const app = env && env.RCMusicPlayer;
                if (app && typeof app.getLibrarySummary === 'function') {
                  return app.getLibrarySummary();
                }
                const vfs = (env && env.RCVirtualFiles) || (env && env.parent && env.parent.RCVirtualFiles);
                if (vfs && typeof vfs.listAll === 'function') {
                  const all = await vfs.listAll();
                  return {
                    folders: all.filter(function (e) { return e.type === 'dir'; }),
                    tracks: all.filter(function (e) { return e.type === 'file' && vfs.isAudioFile(e.name, e.mimeType); })
                  };
                }
                return { folders: [], tracks: [] };
              }
            },
            createFolder: {
              description: 'Create a folder under /data/ for organizing audio files.',
              readOnly: false,
              requiresConfirmation: false,
              inputSchema: {
                type: 'object',
                required: ['path'],
                properties: {
                  path: { type: 'string', minLength: 1 }
                }
              },
              handler: async function (params) {
                const app = env && env.RCMusicPlayer;
                if (app && typeof app.createFolder === 'function') {
                  return app.createFolder(params.path);
                }
                const vfs = (env && env.RCVirtualFiles) || (env && env.parent && env.parent.RCVirtualFiles);
                if (!vfs || typeof vfs.createFolder !== 'function') {
                  throw makeErr('INTERNAL_ERROR', 'RCVirtualFiles unavailable.');
                }
                return vfs.createFolder(params.path);
              }
            }
          }
        };

      case 'nugget':
        return {
          slug: s,
          title: 'Nugget',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            listNuggets: {
              description: 'List engineering and CS knowledge nuggets with optional category/search filter.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  query: { type: 'string' }
                }
              },
              handler: function (params) {
                const n = env && env.RCRiNuggets;
                const list = (n && Array.isArray(n.NUGGETS)) ? n.NUGGETS : (n && typeof n.getAll === 'function' ? n.getAll() : []);
                const cat = params.category ? String(params.category).toLowerCase() : '';
                const q = params.query ? String(params.query).toLowerCase() : '';
                const filtered = list.filter(function (item) {
                  if (cat && String(item.category || '').toLowerCase() !== cat) return false;
                  if (q && JSON.stringify(item).toLowerCase().indexOf(q) === -1) return false;
                  return true;
                });
                return { total: filtered.length, nuggets: filtered };
              }
            },
            focusNugget: {
              description: 'Scroll to and expand a specific nugget by ID.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['id'],
                properties: { id: { type: 'string', minLength: 1 } }
              },
              handler: function (params) {
                if (typeof document !== 'undefined') {
                  const targetId = String(params.id);
                  const node = Array.from(document.querySelectorAll('[data-nugget-id]')).find(function (el) {
                    return el.getAttribute('data-nugget-id') === targetId;
                  });
                  if (node && typeof node.scrollIntoView === 'function') {
                    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    if (typeof node.click === 'function') node.click();
                    return { focused: true, id: params.id };
                  }
                }
                return { focused: false, id: params.id };
              }
            }
          }
        };

      case 'paint':
        return {
          slug: s,
          title: 'Paint',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            getCanvasInfo: {
              description: 'Get active canvas dimensions and layer count.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = env && env.PaintEngine;
                const canvas = typeof document !== 'undefined' ? document.querySelector('canvas') : null;
                return {
                  width: (eng && eng.width) || (canvas ? canvas.width : 0),
                  height: (eng && eng.height) || (canvas ? canvas.height : 0),
                  layers: (eng && Array.isArray(eng.layers)) ? eng.layers.length : (canvas ? 1 : 0)
                };
              }
            },
            exportImage: {
              description: 'Export the composited canvas as a PNG, JPEG, or WebP data URL.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: {
                  format: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp'] },
                  quality: { type: 'number', minimum: 0.1, maximum: 1.0 }
                }
              },
              handler: function (params) {
                const canvas = typeof document !== 'undefined' ? document.querySelector('canvas') : null;
                if (!canvas || typeof canvas.toDataURL !== 'function') {
                  throw makeErr('NOT_FOUND', 'No active canvas found.');
                }
                const fmt = params.format || 'image/png';
                const q = typeof params.quality === 'number' ? params.quality : 0.92;
                return { format: fmt, dataUrl: canvas.toDataURL(fmt, q) };
              }
            }
          }
        };

      case 'passkey-lab':
        return {
          slug: s,
          title: 'Passkey Lab',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            decodeJwt: {
              description: 'Decode a JWT and run security lints (alg:none, key confusion).',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['token'],
                properties: {
                  token: { type: 'string', minLength: 3 },
                  jwk: { type: 'object' }
                }
              },
              handler: async function (params) {
                const mod = env && env.JwtCrypto;
                if (mod && typeof mod.parseJwt === 'function') {
                  const parsed = mod.parseJwt(params.token);
                  const out = {
                    parsed: parsed,
                    lint: typeof mod.lintJwt === 'function' ? mod.lintJwt(parsed) : []
                  };
                  if (params.jwk && typeof mod.verifyJwt === 'function') {
                    out.verification = await mod.verifyJwt(params.token, params.jwk);
                  }
                  return out;
                }
                const parts = String(params.token).split('.');
                if (parts.length < 2) throw makeErr('INVALID_PARAMS', 'Invalid JWT format.');
                function b64json(seg) {
                  let norm = seg.replace(/-/g, '+').replace(/_/g, '/');
                  while (norm.length % 4) norm += '=';
                  const txt = typeof atob === 'function' ? atob(norm) : Buffer.from(norm, 'base64').toString('utf8');
                  return JSON.parse(txt);
                }
                return { header: b64json(parts[0]), payload: b64json(parts[1]) };
              }
            },
            decodeSaml: {
              description: 'Safely decode a SAML XML assertion or HTTP-Redirect DEFLATE payload.',
              readOnly: true,
              inputSchema: {
                type: 'object',
                required: ['payload'],
                properties: {
                  payload: { type: 'string', minLength: 1 },
                  binding: { type: 'string', enum: ['auto', 'xml', 'http-post', 'http-redirect'] }
                }
              },
              handler: async function (params) {
                const mod = env && env.SamlParse;
                if (mod && typeof mod.parseSaml === 'function') {
                  return mod.parseSaml(params.payload);
                }
                if (mod && typeof mod.decodeSaml === 'function') {
                  return mod.decodeSaml(params.payload, params.binding || 'auto');
                }
                throw makeErr('INTERNAL_ERROR', 'SamlParse module not loaded.');
              }
            }
          }
        };

      case 'pinball':
        return {
          slug: s,
          title: 'Pinball',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            getState: {
              description: 'Return available pinball tables and current local high scores.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                return {
                  tables: ['cosmic', 'saloon', 'manor'],
                  highScores: readJsonKey(env, 'carnsi_pinball_highscores_v1', {})
                };
              }
            },
            selectTable: {
              description: 'Switch between cosmic, saloon, and manor pinball tables.',
              readOnly: false,
              requiresConfirmation: false,
              inputSchema: {
                type: 'object',
                required: ['table'],
                properties: { table: { type: 'string', enum: ['cosmic', 'saloon', 'manor'] } }
              },
              handler: function (params) {
                if (typeof document !== 'undefined') {
                  const btn = document.querySelector('[data-table="' + params.table + '"]');
                  if (btn && typeof btn.click === 'function') btn.click();
                }
                return { table: params.table };
              }
            }
          }
        };

      case 'rc-travel':
        return {
          slug: s,
          title: 'RC Travel',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            listPlaces: {
              description: 'List visited and planned travel places across US, Canada, and Mexico.',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: {
                  status: { type: 'string', enum: ['visited', 'planned', 'all'] },
                  country: { type: 'string', enum: ['US', 'CA', 'MX'] }
                }
              },
              handler: function (params) {
                const state = readJsonKey(env, 'rc_travel_v1', {});
                const places = Array.isArray(state.places) ? state.places : [];
                const status = params.status || 'all';
                const country = params.country || '';
                const filtered = places.filter(function (p) {
                  if (status !== 'all' && p.status !== status) return false;
                  if (country && p.country !== country) return false;
                  return true;
                });
                return { count: filtered.length, places: filtered };
              }
            },
            addPlace: {
              description: 'Add a visited or planned place to RC Travel storage.',
              readOnly: false,
              requiresAuth: true,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                required: ['name', 'country', 'status'],
                properties: {
                  name: { type: 'string', minLength: 1 },
                  country: { type: 'string', enum: ['US', 'CA', 'MX'] },
                  region: { type: 'string' },
                  status: { type: 'string', enum: ['visited', 'planned'] },
                  date: { type: 'string' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const state = readJsonKey(env, 'rc_travel_v1', { places: [] });
                if (!Array.isArray(state.places)) state.places = [];
                const place = {
                  id: 'pl_' + Date.now(),
                  name: params.name,
                  country: params.country,
                  region: params.region || '',
                  status: params.status,
                  date: params.date || null
                };
                state.places.push(place);
                writeJsonKey(env, 'rc_travel_v1', state);
                return { created: true, place: place };
              }
            }
          }
        };

      case 'rc-typing':
        return {
          slug: s,
          title: 'Typist (rc-typing)',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            getStats: {
              description: 'Return typing history summary and certificate count (returns VAULT_LOCKED if vault-only and locked).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const vault = readJsonKey(env, 'rctyping_v1_data_vault', null);
                const data = readJsonKey(env, 'rctyping_v1_data', null);
                if (vault && !data) {
                  throw makeErr('VAULT_LOCKED', 'Unlock your rc-typing vault in the app UI first.');
                }
                const sessions = data && Array.isArray(data.sessions) ? data.sessions : [];
                const certs = readJsonKey(env, 'rctyping_v1_certificates', []);
                return {
                  sessionCount: sessions.length,
                  certificateCount: Array.isArray(certs) ? certs.length : 0
                };
              }
            },
            verifyCertificate: {
              description: 'Cryptographically verify an rc-typing .json certificate.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                required: ['certificate'],
                properties: { certificate: { type: 'object' } }
              },
              handler: async function (params) {
                const cryptoMod = env && env.RCCrypto;
                if (cryptoMod && typeof cryptoMod.verifyCertificate === 'function') {
                  return cryptoMod.verifyCertificate(params.certificate);
                }
                return { verified: false, reason: 'RCCrypto.verifyCertificate unavailable in this context.' };
              }
            }
          }
        };

      case 'programming':
        return {
          slug: s,
          title: 'Programming',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            getState: {
              description: 'Return current Programming IDE state, open tabs, and active file metadata.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const ctrl = env && env.__programmingController;
                if (ctrl && typeof ctrl.getState === 'function') {
                  return ctrl.getState();
                }
                return { projectsRoot: '/data/projects', activePath: null, openTabs: [] };
              }
            },
            analyzeCode: {
              description: 'Analyze web development source code for syntax and typo diagnostics.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  language: { type: 'string' }
                },
                required: ['code']
              },
              handler: function (args) {
                const eng = (env && env.ProgrammingEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../programming/programming-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!eng || typeof eng.analyzeCode !== 'function') {
                  throw makeErr('UNAVAILABLE', 'ProgrammingEngine is not available.');
                }
                return eng.analyzeCode(args.code, args.language || 'js');
              }
            },
            autocorrectCode: {
              description: 'Autocorrect typos, missing semicolons, quotes, and unclosed tags in source code.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  language: { type: 'string' }
                },
                required: ['code']
              },
              handler: function (args) {
                const eng = (env && env.ProgrammingEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../programming/programming-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!eng || typeof eng.autocorrectCode !== 'function') {
                  throw makeErr('UNAVAILABLE', 'ProgrammingEngine is not available.');
                }
                return eng.autocorrectCode(args.code, args.language || 'js');
              }
            },
            formatCode: {
              description: 'Pretty-print format HTML, CSS, JavaScript, or JSON source code.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  code: { type: 'string' },
                  language: { type: 'string' }
                },
                required: ['code']
              },
              handler: function (args) {
                const eng = (env && env.ProgrammingEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../programming/programming-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!eng || typeof eng.formatCode !== 'function') {
                  throw makeErr('UNAVAILABLE', 'ProgrammingEngine is not available.');
                }
                return { formatted: eng.formatCode(args.code, args.language || 'js') };
              }
            },
            listFiles: {
              description: 'List files and folders saved in the virtual /data/ filesystem.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: {} },
              handler: async function () {
                const vfs = (env && env.RCVirtualFiles) || (env && env.parent && env.parent.RCVirtualFiles);
                if (!vfs || typeof vfs.listAll !== 'function') {
                  return [];
                }
                return await vfs.listAll();
              }
            },
            saveFile: {
              description: 'Save a web development file under the virtual /data/ filesystem.',
              readOnly: false,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' }
                },
                required: ['path', 'content']
              },
              handler: async function (args) {
                const ctrl = env && env.__programmingController;
                if (ctrl && typeof ctrl.saveFile === 'function') {
                  const savedPath = await ctrl.saveFile(args.path, args.content);
                  return { saved: Boolean(savedPath), path: savedPath };
                }
                const vfs = (env && env.RCVirtualFiles) || (env && env.parent && env.parent.RCVirtualFiles);
                if (!vfs || typeof vfs.putFile !== 'function') {
                  throw makeErr('UNAVAILABLE', 'Virtual /data/ filesystem is not available.');
                }
                const meta = await vfs.putFile(args.path, args.content);
                return { saved: true, path: meta && meta.path ? meta.path : args.path };
              }
            }
          }
        };

      case 'npc-studio':
        return {
          slug: s,
          title: 'NPC Studio',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            listNpcs: {
              description: 'List saved custom NPCs.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const mod = env && env.RCRiCustomNpcs;
                return mod && typeof mod.loadCustomNpcs === 'function' ? mod.loadCustomNpcs() : [];
              }
            },
            lintScript: {
              description: 'Lint an ES5 custom NPC script for syntax errors.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: { source: { type: 'string' } }, required: ['source'] },
              handler: function (args) {
                const interp = env && env.RCNpcScriptInterpreter;
                if (interp && typeof interp.lint === 'function') {
                  return interp.lint(args && args.source);
                }
                return { ok: true, error: null, line: null, col: null };
              }
            }
          }
        };

      case 'site-exporter':
        return {
          slug: s,
          title: 'Site Exporter',
          version: '1.0.0',
          protected: false,
          ephemeral: true,
          actions: {
            getState: {
              description: 'Return current Site Exporter state, selection counts, options, and section summary.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const app = env && env.RCSiteExporterApp;
                if (app && typeof app.getState === 'function') {
                  return app.getState();
                }
                const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!engine) {
                  throw makeErr('NOT_READY', 'Site Exporter runtime and engine are unavailable.');
                }
                return {
                  headless: true,
                  allStyles: engine.ALL_STYLES.slice(),
                  blankStyles: engine.BLANK_STYLES.slice(),
                  repoSlug: engine.REPO_SLUG
                };
              }
            },
            listCatalog: {
              description: 'List exportable site files and component groups, filtered by query, section, app slug, or selection state.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  query: { type: 'string' },
                  sectionId: { type: 'string' },
                  appSlug: { type: 'string' },
                  selectedOnly: { type: 'boolean' },
                  files: { type: 'array' }
                }
              },
              handler: function (params) {
                const app = env && env.RCSiteExporterApp;
                if (app && typeof app.listCatalog === 'function' && !Array.isArray(params.files)) {
                  return app.listCatalog(params);
                }
                const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!engine) {
                  throw makeErr('NOT_READY', 'Site Exporter engine is unavailable.');
                }
                if (Array.isArray(params.files)) {
                  const catalog = engine.categorizeSiteFiles(params.files);
                  const q = typeof params.query === 'string' ? params.query.trim().toLowerCase() : '';
                  const sectionFilter = typeof params.sectionId === 'string' ? params.sectionId.trim() : '';
                  const appFilter = typeof params.appSlug === 'string' ? params.appSlug.trim().toLowerCase() : '';
                  const outSections = [];
                  let totalFiles = 0;
                  let totalBytes = 0;
                  for (let si = 0; si < catalog.sections.length; si++) {
                    const sec = catalog.sections[si];
                    if (sectionFilter && sec.id !== sectionFilter) continue;
                    const outGroups = [];
                    for (let gi = 0; gi < sec.groups.length; gi++) {
                      const grp = sec.groups[gi];
                      if (appFilter && String(grp.appSlug || '').toLowerCase() !== appFilter) continue;
                      const outFiles = grp.files.filter(function (f) {
                        if (!q) return true;
                        return f.path.toLowerCase().indexOf(q) !== -1 ||
                          grp.title.toLowerCase().indexOf(q) !== -1 ||
                          grp.id.toLowerCase().indexOf(q) !== -1;
                      }).map(function (f) {
                        totalFiles += 1;
                        totalBytes += f.size;
                        return { path: f.path, size: f.size };
                      });
                      if (outFiles.length > 0) {
                        outGroups.push({ id: grp.id, title: grp.title, appSlug: grp.appSlug || null, files: outFiles });
                      }
                    }
                    if (outGroups.length > 0) {
                      outSections.push({ id: sec.id, title: sec.title, groups: outGroups });
                    }
                  }
                  return { totalFiles: totalFiles, totalBytes: totalBytes, sections: outSections };
                }
                throw makeErr('NOT_READY', 'Open Site Exporter or supply a files array to inspect the catalog.');
              }
            },
            getRepoArchiveUrl: {
              description: 'Resolve the GitHub repository .zip archive ref, URL, and filename for the active or specified version.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  version: { type: 'object' },
                  branch: { type: 'string' },
                  commit: { type: 'string' }
                }
              },
              handler: function (params) {
                const app = env && env.RCSiteExporterApp;
                const hasExplicit = Boolean((params && params.version) || (params && params.branch) || (params && params.commit));
                if (!hasExplicit && app && typeof app.getRepoZipInfo === 'function') {
                  return app.getRepoZipInfo();
                }
                const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!engine) {
                  throw makeErr('NOT_READY', 'Site Exporter engine is unavailable.');
                }
                const versionInput = params && params.version && typeof params.version === 'object'
                  ? params.version
                  : { branch: params && params.branch, commit: params && params.commit };
                const ref = engine.resolveRepoZipRef(versionInput, null);
                return {
                  ref: ref,
                  url: engine.buildRepoZipUrl(ref),
                  filename: engine.buildRepoZipFilename(ref)
                };
              }
            },
            exportProfile: {
              description: 'Serialize the current (or provided) Site Exporter selection profile as JSON.',
              readOnly: true,
              requiresAuth: false,
              inputSchema: {
                type: 'object',
                properties: {
                  preset: { type: 'string' },
                  includeDbSnapshot: { type: 'boolean' },
                  includeNpcs: { type: 'boolean' },
                  injectSiteConfig: { type: 'boolean' },
                  allowedStyles: { type: 'array' },
                  filename: { type: 'string' },
                  selectedPaths: { type: 'array' }
                }
              },
              handler: function (params) {
                const app = env && env.RCSiteExporterApp;
                const hasOverrides = params && (
                  Array.isArray(params.selectedPaths) ||
                  params.preset !== undefined ||
                  params.includeDbSnapshot !== undefined ||
                  params.includeNpcs !== undefined ||
                  params.injectSiteConfig !== undefined ||
                  Array.isArray(params.allowedStyles) ||
                  params.filename !== undefined
                );
                if (!hasOverrides && app && typeof app.exportProfile === 'function') {
                  return app.exportProfile();
                }
                const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (!engine) {
                  throw makeErr('NOT_READY', 'Site Exporter engine is unavailable.');
                }
                const json = engine.serializeSelectionProfile(params || {});
                return { profileJson: json, profile: JSON.parse(json) };
              }
            },
            applyPreset: {
              description: 'Apply an export preset (full, blank, minimal-hub, or custom) to Site Exporter.',
              readOnly: false,
              requiresAuth: false,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                required: ['preset'],
                properties: {
                  preset: { type: 'string', enum: ['full', 'blank', 'minimal-hub', 'custom'] },
                  files: { type: 'array' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const app = env && env.RCSiteExporterApp;
                if (app && typeof app.setPreset === 'function' && !Array.isArray(params.files)) {
                  return app.setPreset(params.preset);
                }
                const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                  try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                })() : null);
                if (engine && Array.isArray(params.files)) {
                  const res = engine.applyPreset(params.files, params.preset, env && env.RCBlankSiteExport);
                  return {
                    preset: res.preset,
                    selectedPaths: Array.from(res.selectedPaths),
                    includeDbSnapshot: res.includeDbSnapshot,
                    includeNpcs: res.includeNpcs,
                    allowedStyles: res.allowedStyles,
                    injectSiteConfig: res.injectSiteConfig
                  };
                }
                throw makeErr('NOT_READY', 'Open Site Exporter or supply a files array to apply a preset.');
              }
            },
            configureExport: {
              description: 'Configure Site Exporter options, file/app selections, or load a serialized selection profile JSON.',
              readOnly: false,
              requiresAuth: false,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                properties: {
                  includeDbSnapshot: { type: 'boolean' },
                  includeNpcs: { type: 'boolean' },
                  injectSiteConfig: { type: 'boolean' },
                  allowedStyles: { type: 'array' },
                  filename: { type: 'string' },
                  selectedPaths: { type: 'array' },
                  includeApps: { type: 'array' },
                  excludeApps: { type: 'array' },
                  profileJson: { type: 'string' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const app = env && env.RCSiteExporterApp;
                if (app) {
                  if (typeof params.profileJson === 'string' && typeof app.loadProfile === 'function') {
                    return app.loadProfile(params.profileJson);
                  }
                  if (typeof app.configureOptions === 'function') {
                    return app.configureOptions(params);
                  }
                }
                if (typeof params.profileJson === 'string') {
                  const engine = (env && env.RCSiteExporterEngine) || (typeof require === 'function' ? (() => {
                    try { return require('../../site-exporter/exporter-engine.js'); } catch (_e) { return null; }
                  })() : null);
                  if (!engine) {
                    throw makeErr('NOT_READY', 'Site Exporter engine is unavailable.');
                  }
                  const parsed = engine.parseSelectionProfile(params.profileJson);
                  return {
                    preset: parsed.preset,
                    includeDbSnapshot: parsed.includeDbSnapshot,
                    includeNpcs: parsed.includeNpcs,
                    injectSiteConfig: parsed.injectSiteConfig,
                    allowedStyles: parsed.allowedStyles,
                    filename: parsed.filename,
                    selectedPaths: Array.from(parsed.selectedPaths)
                  };
                }
                throw makeErr('NOT_READY', 'Open Site Exporter to configure live export options.');
              }
            },
            exportSiteZip: {
              description: 'Trigger building and downloading the configured custom Site Exporter .zip archive.',
              readOnly: false,
              requiresAuth: false,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                properties: {
                  confirm: { type: 'boolean' }
                }
              },
              handler: function () {
                const app = env && env.RCSiteExporterApp;
                if (!app || typeof app.triggerExportZip !== 'function') {
                  throw makeErr('NOT_READY', 'Open Site Exporter in the browser to trigger a .zip download.');
                }
                return app.triggerExportZip();
              }
            }
          }
        };

      case 'solitaire':
        return {
          slug: s,
          title: 'Solitaire',
          version: '1.0.0',
          protected: false,
          ephemeral: false,
          actions: {
            getGameState: {
              description: 'Return current Klondike Solitaire state summary.',
              readOnly: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const sol = env && env.Solitaire;
                if (sol && typeof sol.getState === 'function') {
                  return sol.getState();
                }
                return { available: Boolean(sol), stats: readJsonKey(env, 'carnsi_solitaire_stats', null) };
              }
            },
            newGame: {
              description: 'Deal a new Klondike Solitaire game.',
              readOnly: false,
              requiresConfirmation: false,
              inputSchema: {
                type: 'object',
                properties: { drawCount: { type: 'integer', enum: [1, 3] } }
              },
              handler: function (params) {
                const sol = env && env.Solitaire;
                if (sol && typeof sol.newGame === 'function') {
                  sol.newGame(params.drawCount || 1);
                  return { started: true, drawCount: params.drawCount || 1 };
                }
                if (typeof document !== 'undefined') {
                  const btn = document.querySelector('#new-game, [data-action="new-game"]');
                  if (btn && typeof btn.click === 'function') btn.click();
                }
                return { started: true, drawCount: params.drawCount || 1 };
              }
            }
          }
        };

      case 'password-manager':
        return {
          slug: s,
          title: 'Password Manager',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            getVaultStatus: {
              description: 'Return vault lock state and counts (never exposes passwords or notes).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = env && env.__rcPasswordEngine;
                if (eng && typeof eng.getStatus === 'function') {
                  const st = eng.getStatus();
                  return {
                    hasVault: Boolean(st.hasVault),
                    unlocked: Boolean(st.unlocked),
                    groupCount: st.groupCount || 0,
                    entryCount: st.entryCount || 0
                  };
                }
                const hasVault = Boolean(readJsonKey(env, 'rcpw_v1_vault', null));
                return { hasVault: hasVault, unlocked: false, groupCount: 0, entryCount: 0 };
              }
            },
            listGroups: {
              description: 'List group metadata when the vault is unlocked (returns VAULT_LOCKED when locked).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: { type: 'object', properties: {} },
              handler: function () {
                const eng = env && env.__rcPasswordEngine;
                if (!eng || typeof eng.isUnlocked !== 'function' || !eng.isUnlocked()) {
                  throw makeErr('VAULT_LOCKED', 'Unlock your Password Manager vault in the app UI first.');
                }
                return { groups: eng.listGroups() };
              }
            },
            listEntries: {
              description: 'List redacted password entry metadata without secrets or notes (returns VAULT_LOCKED when locked).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: {
                  groupId: { type: 'string' },
                  query: { type: 'string' }
                }
              },
              handler: function (params) {
                const eng = env && env.__rcPasswordEngine;
                if (!eng || typeof eng.isUnlocked !== 'function' || !eng.isUnlocked()) {
                  throw makeErr('VAULT_LOCKED', 'Unlock your Password Manager vault in the app UI first.');
                }
                const entries = eng.listEntries({
                  groupId: params && params.groupId,
                  query: params && params.query
                }).map(function (e) {
                  return {
                    id: e.id,
                    title: e.title,
                    username: e.username,
                    url: e.url,
                    groupId: e.groupId,
                    hasNotes: Boolean(e.notes && e.notes.length > 0),
                    updatedAt: e.updatedAt
                  };
                });
                return { entries: entries };
              }
            }
          }
        };

      case 'to-do-list':
        return {
          slug: s,
          title: 'To do',
          version: '1.0.0',
          protected: true,
          ephemeral: false,
          actions: {
            listTasks: {
              description: 'List tasks and folders (returns VAULT_LOCKED if encrypted vault is locked).',
              readOnly: true,
              requiresAuth: true,
              inputSchema: {
                type: 'object',
                properties: {
                  folderId: { type: 'string' },
                  includeCompleted: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const vault = readJsonKey(env, 'rctodo_v1_vault', null);
                const data = readJsonKey(env, 'rctodo_v1_data', null);
                if (vault && !data) {
                  throw makeErr('VAULT_LOCKED', 'Unlock your To-Do vault in the app UI first.');
                }
                const tasks = data && Array.isArray(data.items || data.tasks) ? (data.items || data.tasks) : [];
                const folders = data && Array.isArray(data.folders) ? data.folders : [];
                const includeCompleted = params.includeCompleted !== false;
                const filtered = tasks.filter(function (t) {
                  if (!includeCompleted && t.done) return false;
                  if (params.folderId && t.folderId !== params.folderId) return false;
                  return true;
                });
                return { folders: folders, tasks: filtered };
              }
            },
            createTask: {
              description: 'Create a new task in a folder.',
              readOnly: false,
              requiresAuth: true,
              requiresConfirmation: true,
              inputSchema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title: { type: 'string', minLength: 1 },
                  folderId: { type: 'string' },
                  confirm: { type: 'boolean' }
                }
              },
              handler: function (params) {
                const vault = readJsonKey(env, 'rctodo_v1_vault', null);
                const data = readJsonKey(env, 'rctodo_v1_data', { items: [], folders: [] });
                if (vault && (!data || (!data.items && !data.tasks))) {
                  throw makeErr('VAULT_LOCKED', 'Unlock your To-Do vault in the app UI first.');
                }
                const keyName = Array.isArray(data.tasks) ? 'tasks' : 'items';
                if (!Array.isArray(data[keyName])) data[keyName] = [];
                const task = {
                  id: 'task_' + Date.now(),
                  title: params.title,
                  folderId: params.folderId || '/',
                  done: false,
                  createdAt: new Date().toISOString()
                };
                data[keyName].push(task);
                writeJsonKey(env, 'rctodo_v1_data', data);
                return { created: true, task: task };
              }
            }
          }
        };

      case 'ai-connect':
        return {
          slug: 'ai-connect',
          title: 'AI Connect',
          requiresAuth: true,
          actions: {
            list_providers: {
              description: 'List third-party AI connector providers allowed by the effective IAM policy.',
              readOnly: true,
              parameters: { type: 'object', properties: {} },
              handler: async function () {
                const p = env && env.CarnSiAiPolicy;
                const eff = p && typeof p.getEffectivePolicy === 'function'
                  ? p.getEffectivePolicy()
                  : { allowed: false, policy: { allowedProviders: [] } };
                return { allowed: Boolean(eff.allowed), providers: (eff.policy && eff.policy.allowedProviders) || [] };
              }
            },
            send_message: {
              description: 'Send a prompt through an allowed third-party AI connector (Gemini, Anthropic, or OpenAI).',
              readOnly: false,
              requiresConfirm: true,
              parameters: {
                type: 'object',
                required: ['message'],
                properties: {
                  provider: { type: 'string', enum: ['gemini', 'anthropic', 'openai', 'openrouter', 'github-copilot'] },
                  model: { type: 'string' },
                  message: { type: 'string' }
                }
              },
              handler: async function (params) {
                const cs = env && env.CarnSiAiChatSession;
                if (!cs || typeof cs.sendMessage !== 'function') {
                  throw new Error('AI Connect runtime is unavailable.');
                }
                const conv = cs.createConversation({ provider: params.provider || 'gemini', model: params.model || '' });
                const res = await cs.sendMessage(conv.id, String(params.message || ''), { provider: params.provider, model: params.model });
                return { conversationId: conv.id, text: res.text, usage: res.usage, error: res.error };
              }
            }
          }
        };

      default:
        return null;
    }
  }

  function detectSlug() {
    if (typeof document !== 'undefined') {
      const meta = document.querySelector('meta[name="carnsi-app-slug"]');
      if (meta && meta.getAttribute('content')) {
        return meta.getAttribute('content').trim().toLowerCase();
      }
    }
    try {
      const pathname = (root && root.location && root.location.pathname) || '';
      const m = pathname.match(/\/apps\/([^/]+)\//);
      if (m && ADAPTER_SLUGS.includes(m[1].toLowerCase())) {
        return m[1].toLowerCase();
      }
    } catch (_e) { /* ignore */ }
    return '';
  }

  function initCurrentApp() {
    const slug = detectSlug();
    if (!slug || !root || !root.CarnSiAI || typeof root.CarnSiAI.registerApp !== 'function') {
      return null;
    }
    const def = getAdapterDefinition(slug, root);
    if (!def) return null;
    return root.CarnSiAI.registerApp(def);
  }

  return Object.freeze({
    ADAPTER_SLUGS,
    getAdapterDefinition,
    detectSlug,
    initCurrentApp
  });
});
