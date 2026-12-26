/* ============================================================
   webmcp-sim.js — WebMCP feature detector, live registration bridge,
   mock agent invocation harness, and JS/HTML snippet exporters.
   UMD: window.WebMcpSim / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var sl = require('./schema-lint.js');
    module.exports = factory(sl);
  } else {
    root.WebMcpSim = factory(root.SchemaLint);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (SchemaLint) {
  'use strict';

  function escapeHtmlAttr(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function isInIframe(env) {
    var win = env && env.window !== undefined ? env.window : (typeof window !== 'undefined' ? window : null);
    if (!win) return false;
    try {
      return win.self !== win.top;
    } catch (_e) {
      return true;
    }
  }

  function getModelContext(env) {
    var doc = env && env.document !== undefined ? env.document : (typeof document !== 'undefined' ? document : null);
    var nav = env && env.navigator !== undefined ? env.navigator : (typeof navigator !== 'undefined' ? navigator : null);

    try {
      if (doc && doc.modelContext && typeof doc.modelContext === 'object') {
        return { ctx: doc.modelContext, source: 'document.modelContext' };
      }
    } catch (_e) { /* ignore restricted getter */ }

    try {
      if (nav && nav.modelContext && typeof nav.modelContext === 'object') {
        return { ctx: nav.modelContext, source: 'navigator.modelContext' };
      }
    } catch (_e) { /* ignore restricted getter */ }

    return { ctx: null, source: 'none' };
  }

  function detectCapabilities(env) {
    var inIframe = isInIframe(env);
    var found = getModelContext(env);
    var canRegister = Boolean(found.ctx && typeof found.ctx.registerTool === 'function');
    var canUnregister = Boolean(found.ctx && typeof found.ctx.unregisterTool === 'function');

    var status = 'unsupported';
    var label = 'Live WebMCP: Not supported in browser';
    if (canRegister && inIframe) {
      status = 'iframe-restricted';
      label = 'Live WebMCP: Restricted in iframe (' + found.source + ')';
    } else if (canRegister) {
      status = 'active';
      label = 'Live WebMCP: Active (' + found.source + ')';
    } else if (inIframe) {
      status = 'iframe-restricted';
      label = 'Live WebMCP: Restricted in iframe';
    }

    return {
      supported: canRegister,
      apiSource: found.source,
      canRegister: canRegister,
      canUnregister: canUnregister,
      inIframe: inIframe,
      status: status,
      label: label
    };
  }

  function runMockPreset(preset, args, toolName) {
    var safeArgs = args && typeof args === 'object' ? args : {};
    if (preset === 'search-docs') {
      var q = String(safeArgs.query || '').trim();
      var lim = typeof safeArgs.limit === 'number' ? Math.max(1, Math.min(20, safeArgs.limit)) : 5;
      var corpus = [
        { title: 'WebMCP Specification Notes', url: '/docs/webmcp/', excerpt: 'Register structured browser tools via document.modelContext.registerTool.' },
        { title: 'SKILL.md Frontmatter Guide', url: '/docs/skills/', excerpt: 'Define kebab-case name, trigger description, and allowed-tools metadata.' },
        { title: 'AGENTS.md Best Practices', url: '/docs/agents/', excerpt: 'Document exact build/test commands and safety constraints under 2k tokens.' },
        { title: 'llms.txt Discovery Format', url: '/docs/llms-txt/', excerpt: 'Start with H1 title, blockquote summary, and H2-grouped Markdown links.' },
        { title: 'Prompt-Injection Hygiene', url: '/docs/security/', excerpt: 'Strip invisible zero-width Unicode and audit hidden HTML comments.' }
      ];
      var matches = corpus.filter(function (item) {
        if (!q) return true;
        var hay = (item.title + ' ' + item.excerpt).toLowerCase();
        return hay.indexOf(q.toLowerCase()) !== -1;
      }).slice(0, lim);
      return {
        query: q,
        totalMatches: matches.length,
        results: matches
      };
    }

    if (preset === 'todo-list') {
      return {
        created: true,
        id: 'task-' + String(Math.abs(hashString(JSON.stringify(safeArgs))) % 10000),
        title: safeArgs.title || '(untitled)',
        tags: Array.isArray(safeArgs.tags) ? safeArgs.tags : [],
        status: 'draft'
      };
    }

    if (preset === 'status-check') {
      var tokens = typeof safeArgs.tokens === 'number' ? safeArgs.tokens : 0;
      var limit = typeof safeArgs.limit === 'number' ? safeArgs.limit : 6000;
      var remaining = limit - tokens;
      return {
        tokens: tokens,
        limit: limit,
        remaining: remaining,
        utilizationPct: limit > 0 ? Math.round((tokens / limit) * 100) : 0,
        status: tokens > limit ? 'over-budget' : (tokens >= limit * 0.75 ? 'watch' : 'ok')
      };
    }

    if (preset === 'calculator') {
      var sum = 0;
      var numericFields = 0;
      Object.keys(safeArgs).forEach(function (k) {
        if (typeof safeArgs[k] === 'number' && Number.isFinite(safeArgs[k])) {
          sum += safeArgs[k];
          numericFields++;
        } else if (Array.isArray(safeArgs[k])) {
          safeArgs[k].forEach(function (v) {
            if (typeof v === 'number' && Number.isFinite(v)) {
              sum += v;
              numericFields++;
            }
          });
        }
      });
      return { tool: toolName, numericFields: numericFields, sum: sum };
    }

    return {
      ok: true,
      tool: toolName,
      echo: safeArgs
    };
  }

  function hashString(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return h;
  }

  function normalizeToolSpec(spec) {
    if (!spec || typeof spec !== 'object') {
      throw new Error('Tool specification must be an object.');
    }
    var name = typeof spec.name === 'string' ? spec.name.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
      throw new Error('Tool name must match /^[a-zA-Z0-9_-]{1,64}$/.');
    }
    var description = typeof spec.description === 'string' ? spec.description.trim() : '';
    var inputSchema = (spec.inputSchema && typeof spec.inputSchema === 'object' && !Array.isArray(spec.inputSchema))
      ? JSON.parse(JSON.stringify(spec.inputSchema))
      : { type: 'object', properties: {}, additionalProperties: false };

    return {
      name: name,
      description: description,
      inputSchema: inputSchema,
      preset: spec.preset || 'echo',
      sampleArgs: spec.sampleArgs !== undefined ? JSON.parse(JSON.stringify(spec.sampleArgs)) : {}
    };
  }

  function createToolRegistry(initialTools) {
    var tools = new Map();
    var liveRegistered = new Set();

    if (Array.isArray(initialTools)) {
      initialTools.forEach(function (t) {
        try {
          var norm = normalizeToolSpec(t);
          tools.set(norm.name, norm);
        } catch (_e) { /* skip invalid seed */ }
      });
    }

    function addTool(spec) {
      var norm = normalizeToolSpec(spec);
      tools.set(norm.name, norm);
      return norm;
    }

    function updateTool(oldName, spec) {
      var norm = normalizeToolSpec(spec);
      if (oldName && oldName !== norm.name) {
        tools.delete(oldName);
        liveRegistered.delete(oldName);
      }
      tools.set(norm.name, norm);
      return norm;
    }

    function removeTool(name) {
      liveRegistered.delete(name);
      return tools.delete(name);
    }

    function getTool(name) {
      return tools.get(name) || null;
    }

    function listTools() {
      return Array.from(tools.values());
    }

    function isLiveRegistered(name) {
      return liveRegistered.has(name);
    }

    function invoke(name, rawArgs) {
      var start = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
      var tool = tools.get(name);
      if (!tool) {
        return {
          ok: false,
          toolName: name,
          validationErrors: ['Unknown tool "' + name + '".'],
          payload: null,
          latencyMs: 0,
          timestamp: new Date().toISOString()
        };
      }

      var args = rawArgs;
      if (typeof rawArgs === 'string') {
        try {
          args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
        } catch (err) {
          var endParse = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? performance.now()
            : Date.now();
          return {
            ok: false,
            toolName: name,
            validationErrors: ['Invalid JSON arguments: ' + err.message],
            payload: null,
            latencyMs: Math.round((endParse - start) * 100) / 100,
            timestamp: new Date().toISOString()
          };
        }
      }

      var validationErrors = SchemaLint
        ? SchemaLint.validateAgainstSchema(tool.inputSchema, args, '$')
        : [];

      var payload = null;
      var ok = validationErrors.length === 0;
      if (ok) {
        payload = runMockPreset(tool.preset, args, tool.name);
      }

      var end = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();

      return {
        ok: ok,
        toolName: tool.name,
        validationErrors: validationErrors,
        payload: payload,
        latencyMs: Math.round((end - start) * 100) / 100,
        timestamp: new Date().toISOString()
      };
    }

    function registerLive(name, env) {
      var tool = tools.get(name);
      if (!tool) {
        return { ok: false, error: 'Tool "' + name + '" not found.' };
      }
      var caps = detectCapabilities(env);
      if (!caps.canRegister) {
        return { ok: false, status: caps.status, error: caps.label + ' — using built-in Simulator instead.' };
      }
      var found = getModelContext(env);
      try {
        found.ctx.registerTool({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          execute: function (args) {
            return invoke(tool.name, args);
          }
        });
        liveRegistered.add(tool.name);
        return { ok: true, apiSource: found.source, name: tool.name };
      } catch (err) {
        var msg = (err && err.name === 'SecurityError')
          ? 'Live registration blocked by browser security policy or iframe sandbox.'
          : ('Live registration failed: ' + (err && err.message ? err.message : String(err)));
        return { ok: false, status: 'iframe-restricted', error: msg };
      }
    }

    function unregisterLive(name, env) {
      var found = getModelContext(env);
      if (!found.ctx || typeof found.ctx.unregisterTool !== 'function') {
        liveRegistered.delete(name);
        return { ok: false, error: 'Browser modelContext.unregisterTool is unavailable.' };
      }
      try {
        found.ctx.unregisterTool(name);
        liveRegistered.delete(name);
        return { ok: true, name: name };
      } catch (err) {
        return { ok: false, error: 'Unregister failed: ' + (err && err.message ? err.message : String(err)) };
      }
    }

    function unregisterAllLive(env) {
      var results = [];
      Array.from(liveRegistered).forEach(function (name) {
        results.push(unregisterLive(name, env));
      });
      return results;
    }

    return {
      addTool: addTool,
      updateTool: updateTool,
      removeTool: removeTool,
      getTool: getTool,
      listTools: listTools,
      isLiveRegistered: isLiveRegistered,
      invoke: invoke,
      registerLive: registerLive,
      unregisterLive: unregisterLive,
      unregisterAllLive: unregisterAllLive
    };
  }

  function exportImperativeSnippet(tools) {
    var list = Array.isArray(tools) ? tools : [];
    var lines = [
      '// Imperative WebMCP registration snippet',
      'const mc = document.modelContext || navigator.modelContext;',
      'if (mc && typeof mc.registerTool === "function") {'
    ];
    list.forEach(function (tool) {
      lines.push('  mc.registerTool({');
      lines.push('    name: ' + JSON.stringify(tool.name) + ',');
      lines.push('    description: ' + JSON.stringify(tool.description || '') + ',');
      var schemaLines = JSON.stringify(tool.inputSchema || { type: 'object', properties: {} }, null, 2).split('\n');
      lines.push('    inputSchema: ' + schemaLines[0]);
      for (var i = 1; i < schemaLines.length; i++) {
        lines.push('    ' + schemaLines[i]);
      }
      lines[lines.length - 1] += ',';
      lines.push('    async execute(args) {');
      lines.push('      // Implement tool logic here and return structured JSON');
      lines.push('      return { ok: true, received: args };');
      lines.push('    }');
      lines.push('  });');
    });
    lines.push('}');
    return lines.join('\n');
  }

  function mapSchemaTypeToInputType(propSchema) {
    if (!propSchema || typeof propSchema !== 'object') return 'text';
    if (propSchema.type === 'integer' || propSchema.type === 'number') return 'number';
    if (propSchema.type === 'boolean') return 'checkbox';
    return 'text';
  }

  function exportDeclarativeHtmlSnippet(tools) {
    var list = Array.isArray(tools) ? tools : [];
    var blocks = ['<!-- Declarative WebMCP HTML tool form example(s) -->'];
    list.forEach(function (tool) {
      var schema = tool.inputSchema || {};
      var props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
      var required = new Set(Array.isArray(schema.required) ? schema.required : []);

      blocks.push(
        '<form toolname="' + escapeHtmlAttr(tool.name) + '" ' +
        'tooldescription="' + escapeHtmlAttr(tool.description || '') + '" ' +
        'action="/api/' + escapeHtmlAttr(tool.name) + '" method="POST">'
      );
      Object.keys(props).forEach(function (propName) {
        var ps = props[propName] || {};
        var label = ps.description ? ' title="' + escapeHtmlAttr(ps.description) + '"' : '';
        var reqAttr = required.has(propName) ? ' required' : '';
        if (Array.isArray(ps.enum) && ps.enum.length > 0) {
          blocks.push('  <label>' + escapeHtmlAttr(propName));
          blocks.push('    <select name="' + escapeHtmlAttr(propName) + '"' + label + reqAttr + '>');
          ps.enum.forEach(function (opt) {
            blocks.push('      <option value="' + escapeHtmlAttr(opt) + '">' + escapeHtmlAttr(opt) + '</option>');
          });
          blocks.push('    </select>');
          blocks.push('  </label>');
        } else {
          var inputType = mapSchemaTypeToInputType(ps);
          blocks.push('  <label>' + escapeHtmlAttr(propName));
          blocks.push('    <input type="' + inputType + '" name="' + escapeHtmlAttr(propName) + '"' + label + reqAttr + ' />');
          blocks.push('  </label>');
        }
      });
      blocks.push('  <button type="submit">Run ' + escapeHtmlAttr(tool.name) + '</button>');
      blocks.push('</form>');
    });
    return blocks.join('\n');
  }

  return {
    detectCapabilities: detectCapabilities,
    createToolRegistry: createToolRegistry,
    exportImperativeSnippet: exportImperativeSnippet,
    exportDeclarativeHtmlSnippet: exportDeclarativeHtmlSnippet,
    escapeHtmlAttr: escapeHtmlAttr
  };
}));
