/* ==========================================================================
   apps/system/shell/shell-openrouter.js
   OpenRouter / Codex CLI integration for the carn.si embedded shell.
   Reference: https://openrouter.ai/docs/cookbook/coding-agents/codex-cli

   Security invariants:
   - Strictly routes API calls through CarnSiAiProviderOpenRouter (provider id
     'openrouter', https://openrouter.ai/api/v1).
   - File access requires ALL of:
     1. Unlocked, authenticated non-guest session.
     2. Org/group/user IAM AI policy allows 'openrouter', useAiConnectors,
        aiTools, and the relevant file tool (fs.virtual.list/read/write).
     3. Target path is inside the current working directory / --cd dir
        (or an explicitly added --add-dir / /add-dir directory) with no path
        traversal.
     4. Target is NOT locked (neither defaultLocked nor adminLock, and not a
        central AI audit path /data/system/ai-audit).
     5. The IAM user has access to the path (RCVirtualFiles.canAccessPath).
   - --full-auto / --yolo / --dangerously-bypass-approvals-and-sandbox NEVER
     bypass IAM, org policies, directory scoping, or file locks.
   - Generated .codex/config.toml never embeds plaintext API keys.
   Zero external dependencies. UMD: window.CarnsiShellOpenRouter / module.exports
   ========================================================================== */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(root);
  } else {
    root.CarnsiShellOpenRouter = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DOCS_URL = 'https://openrouter.ai/docs/cookbook/coding-agents/codex-cli';
  const PROVIDER_ID = 'openrouter';
  const DEFAULT_MODEL = 'openai/gpt-4.1-mini';
  const VALID_EFFORTS = ['low', 'medium', 'high'];
  const VALID_SORTS = ['', 'price', 'throughput', 'latency'];
  const MAX_CONTEXT_FILE_BYTES = 24 * 1024;
  const MAX_CONTEXT_FILES = 8;

  const HELP_TOPICS = {
    commands: [
      'OpenRouter CLI (openrouter / codex) commands:',
      '  openrouter                  Launch interactive OpenRouter CLI session',
      '  openrouter exec "<prompt>"  Run a single non-interactive prompt',
      '  openrouter -p "<prompt>"    Run a single non-interactive prompt (alias: --prompt)',
      '  openrouter -m <slug>        Set OpenRouter model slug (default: ' + DEFAULT_MODEL + ')',
      '  openrouter --effort <lvl>   Reasoning effort: low, medium, high',
      '  openrouter -C, --cd <dir>   Target working directory',
      '  openrouter --add-dir <dir>  Allow file access in an additional directory (repeatable)',
      '  openrouter --sort <mode>    Provider routing sort: price, throughput, latency',
      '  openrouter --zdr            Prefer Zero Data Retention endpoints',
      '  openrouter --full-auto      Skip per-tool prompts (IAM & locks always enforced)',
      '  openrouter config [k] [v]   Read or change OpenRouter routing settings',
      '  openrouter codex-config     Print ~/.codex/config.toml template for OpenRouter',
      '  openrouter model [slug]     Show or set the active model slug',
      '  openrouter models           List available models from OpenRouter',
      '  openrouter usage            Show session token usage estimate',
      '  openrouter login            Show OpenRouter key status & setup instructions',
      '  openrouter logout           Instructions for clearing key in API Keys Vault',
      '  openrouter init             Create .codex/config.toml in current writable dir',
      '  openrouter completion [sh]  Print tab-completion script (bash, zsh, fish)',
      '  openrouter update           Check update info (managed with carn.si release)',
      '  openrouter help [topic]     Show help for a topic'
    ],
    permissions: [
      'Permissions & File Access (carn.si IAM-enforced):',
      '  File access is granted ONLY to non-locked files inside the current working',
      '  directory / --cd dir (or directories added with --add-dir / /add-dir):',
      '    1. You are signed in to an unlocked (non-guest) IAM session.',
      '    2. Your organization policy allows useAiConnectors, aiTools, the',
      '       "openrouter" provider, and the required file tool',
      '       (fs.virtual.list, fs.virtual.read, or fs.virtual.write).',
      '    3. Your IAM user has access to the target path (e.g. own /data/<user>/).',
      '    4. The file is NOT locked (not defaultLocked, no adminLock, and not',
      '       under /data/system/ai-audit).',
      '  Note: --full-auto and --yolo never bypass IAM, org policies, directory',
      '  scoping, or file locks.'
    ],
    config: [
      'Configuration (openrouter config [key] [value]):',
      '  Keys (persisted via CarnSiAiProviderOpenRouter when available):',
      '    sort             "", "price", "throughput", or "latency"',
      '    dataCollection   "deny" (default) or "allow"',
      '    zdr              Zero Data Retention (true/false)',
      '    allowFallbacks   Allow provider fallbacks (true/false)',
      '    siteUrl          Attribution HTTP-Referer URL (default: https://carn.si)',
      '    appTitle         Attribution X-Title header'
    ],
    codex: [
      'Codex CLI + OpenRouter config (~/.codex/config.toml):',
      '  Run "openrouter codex-config" to print the template, or "openrouter init"',
      '  to write .codex/config.toml into your current writable directory.',
      '  Uses base_url = "https://openrouter.ai/api/v1" and wire_api = "responses".'
    ],
    providers: [
      'Providers & Endpoints:',
      '  Routes strictly through CarnSiAiProviderOpenRouter:',
      '    - Official OpenRouter REST/SSE API (https://openrouter.ai/api/v1)',
      '  Provider id in carn.si Key Vault & IAM policy: "openrouter".'
    ],
    routing: [
      'Provider Routing:',
      '  Use --sort <price|throughput|latency> and --zdr to tune OpenRouter',
      '  upstream routing preferences per session or via "openrouter config".'
    ],
    environment: [
      'Environment:',
      '  OpenRouter API keys are stored encrypted in the carn.si Key Vault under',
      '  provider id "openrouter" (Manager -> API Keys).',
      '  Plaintext OPENROUTER_API_KEY values are never written to disk.'
    ],
    billing: [
      'Billing:',
      '  OpenRouter usage is billed directly against your configured OpenRouter',
      '  API key. carn.si does not proxy or bill requests.'
    ],
    logging: [
      'Logging:',
      '  Conversations and tool decisions are logged via CarnSiAiConversationLog',
      '  when an org AI policy is active. /data/system/ai-audit is never readable',
      '  by openrouter file tools.'
    ],
    monitoring: [
      'Monitoring:',
      '  Use "openrouter usage", /usage, or /context to inspect message counts',
      '  and token usage.'
    ],
    sandbox: [
      'Sandbox:',
      '  OpenRouter CLI runs entirely inside the browser carn.si shell sandbox.',
      '  It never accesses your host operating system filesystem.'
    ]
  };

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

  function normalizeDir(rawPath, cwd, fs) {
    const raw = String(rawPath || '').trim();
    if (!raw || raw.indexOf('\0') !== -1) return null;
    const cleaned = raw.replace(/\\/g, '/');
    if (/(^|\/)\.\.(\/|$)/.test(cleaned)) return null;
    if (fs && typeof fs.resolvePath === 'function') {
      return fs.resolvePath(cleaned, cwd || '/');
    }
    if (cleaned.startsWith('/')) {
      return cleaned.length > 1 ? cleaned.replace(/\/+$/, '') : '/';
    }
    const base = (cwd || '/').replace(/\/+$/, '') || '';
    const joined = base + '/' + cleaned.replace(/^\/+/, '');
    return joined.length > 1 ? joined.replace(/\/+$/, '') : '/';
  }

  function isWithinDir(targetPath, allowedDir) {
    const t = String(targetPath || '');
    const d = String(allowedDir || '/');
    if (d === '/') return t.startsWith('/');
    return t === d || t.startsWith(d + '/');
  }

  function isVirtualDataPath(normPath) {
    return normPath === '/data' || normPath.startsWith('/data/');
  }

  function isAuditPath(normPath) {
    return normPath === '/data/system/ai-audit' || normPath.startsWith('/data/system/ai-audit/');
  }

  function isEntryLocked(meta) {
    if (!meta || typeof meta !== 'object') return false;
    if (meta.defaultLocked === true) return true;
    if (meta.locked === true) return true;
    if (meta.adminLock && typeof meta.adminLock === 'object') return true;
    return false;
  }

  function buildCodexConfigToml(session) {
    const model = (session && session.model) || DEFAULT_MODEL;
    const effort = (session && session.effort) || 'high';
    return [
      'model_provider = "openrouter"',
      'model_reasoning_effort = "' + effort + '"',
      'model = "' + model + '"',
      '',
      '[model_providers.openrouter]',
      'name = "OpenRouter"',
      'base_url = "https://openrouter.ai/api/v1"',
      'wire_api = "responses"',
      '',
      '# Command-based auth (recommended for CLI catalog fetching):',
      '[model_providers.openrouter.auth]',
      'command = "sh"',
      'args = ["-c", "echo $OPENROUTER_API_KEY"]',
      '',
      '# Alternative for desktop app / static env var:',
      '# env_key = "OPENROUTER_API_KEY"'
    ].join('\n');
  }

  function parseFlags(args) {
    const opts = {
      prompt: null,
      model: null,
      effort: 'high',
      cd: null,
      sandbox: 'workspace-write',
      askForApproval: 'on-request',
      sort: '',
      zdr: false,
      fullAuto: false,
      addDirs: [],
      positionals: []
    };
    const list = Array.isArray(args) ? args : [];
    for (let i = 0; i < list.length; i++) {
      const a = String(list[i] == null ? '' : list[i]);
      if (a === '-p' || a === '--prompt') {
        opts.prompt = i + 1 < list.length ? String(list[++i]) : '';
      } else if (a.startsWith('--prompt=')) {
        opts.prompt = a.slice('--prompt='.length);
      } else if (a === '-m' || a === '--model') {
        opts.model = i + 1 < list.length ? String(list[++i]).trim() : '';
      } else if (a.startsWith('--model=')) {
        opts.model = a.slice('--model='.length).trim();
      } else if (a === '-e' || a === '--effort') {
        opts.effort = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : 'high';
      } else if (a.startsWith('--effort=')) {
        opts.effort = a.slice('--effort='.length).trim().toLowerCase();
      } else if (a === '-C' || a === '--cd') {
        opts.cd = i + 1 < list.length ? String(list[++i]).trim() : '';
      } else if (a.startsWith('--cd=')) {
        opts.cd = a.slice('--cd='.length).trim();
      } else if (a === '-s' || a === '--sandbox') {
        opts.sandbox = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : 'workspace-write';
      } else if (a.startsWith('--sandbox=')) {
        opts.sandbox = a.slice('--sandbox='.length).trim().toLowerCase();
      } else if (a === '-a' || a === '--ask-for-approval') {
        opts.askForApproval = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : 'on-request';
      } else if (a.startsWith('--ask-for-approval=')) {
        opts.askForApproval = a.slice('--ask-for-approval='.length).trim().toLowerCase();
      } else if (a === '--sort') {
        opts.sort = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : '';
      } else if (a.startsWith('--sort=')) {
        opts.sort = a.slice('--sort='.length).trim().toLowerCase();
      } else if (a === '--zdr') {
        opts.zdr = true;
      } else if (a === '--add-dir') {
        if (i + 1 < list.length) opts.addDirs.push(String(list[++i]));
      } else if (a.startsWith('--add-dir=')) {
        opts.addDirs.push(a.slice('--add-dir='.length));
      } else if (a === '--full-auto' || a === '--yolo' || a === '--dangerously-bypass-approvals-and-sandbox') {
        opts.fullAuto = true;
      } else {
        opts.positionals.push(a);
      }
    }
    return opts;
  }

  /**
   * Check whether OpenRouter CLI is allowed to access (list/read/write) a path
   * under the current IAM org policy, user permissions, directory scope,
   * and file lock state.
   */
  async function checkFileAccess(targetPath, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const mode = o.mode === 'write' ? 'write' : (o.mode === 'list' ? 'list' : 'read');
    const cwd = o.cwd || '/';
    const allowedDirs = Array.isArray(o.allowedDirs) && o.allowedDirs.length > 0
      ? o.allowedDirs
      : [cwd];
    const fs = o.fs || null;
    const rawStr = String(targetPath || '').trim();

    if (!rawStr) {
      return { allowed: false, path: '', reason: 'Path is required.', source: 'invalid-path' };
    }
    if (rawStr.indexOf('\0') !== -1) {
      return { allowed: false, path: '', reason: 'Path contains null byte.', source: 'invalid-path' };
    }
    if (/(^|[\\/])\.\.([\\/]|$)/.test(rawStr)) {
      return { allowed: false, path: '', reason: 'Path traversal ("..") is not allowed.', source: 'path-traversal' };
    }

    const norm = normalizeDir(rawStr, cwd, fs);
    if (!norm) {
      return { allowed: false, path: '', reason: 'Invalid path: ' + rawStr, source: 'invalid-path' };
    }

    if (isAuditPath(norm)) {
      return { allowed: false, path: norm, reason: 'Access to /data/system/ai-audit is denied.', source: 'audit-protected' };
    }

    const inScope = allowedDirs.some(function (d) { return isWithinDir(norm, d); });
    if (!inScope) {
      return {
        allowed: false,
        path: norm,
        reason: 'Path "' + norm + '" is outside allowed directories (' + allowedDirs.join(', ') + '). Use --add-dir or /add-dir.',
        source: 'dir-scope'
      };
    }

    const policy = getMod(o, 'policy', 'CarnSiAiPolicy');
    if (!policy || typeof policy.getEffectivePolicy !== 'function') {
      return {
        allowed: false,
        path: norm,
        reason: 'AI policy engine is unavailable (default deny).',
        source: 'default-deny'
      };
    }

    const st = typeof policy.getSessionState === 'function' ? policy.getSessionState() : { unlocked: false, isGuest: true };
    if (!st || !st.unlocked || st.isGuest) {
      return {
        allowed: false,
        path: norm,
        reason: (st && st.reason) || 'Sign in and unlock your IAM account to allow OpenRouter file access.',
        source: 'session-locked'
      };
    }

    if (typeof policy.canUseProvider === 'function') {
      const provCheck = policy.canUseProvider(PROVIDER_ID);
      if (!provCheck || !provCheck.allowed) {
        return {
          allowed: false,
          path: norm,
          reason: (provCheck && provCheck.reason) || 'OpenRouter is disabled by organization policy.',
          source: (provCheck && provCheck.source) || 'policy:provider'
        };
      }
    }

    const toolId = mode === 'write'
      ? 'fs.virtual.write'
      : (mode === 'list' ? 'fs.virtual.list' : 'fs.virtual.read');

    if (typeof policy.canUseTool === 'function') {
      const toolCheck = policy.canUseTool(toolId);
      if (!toolCheck || !toolCheck.allowed) {
        return {
          allowed: false,
          path: norm,
          reason: (toolCheck && toolCheck.reason) || ('File access tool "' + toolId + '" is denied by organization policy.'),
          source: (toolCheck && toolCheck.source) || ('policy:' + toolId)
        };
      }
    } else {
      const eff = policy.getEffectivePolicy();
      if (!eff || !eff.allowed || !eff.canUseTools || !eff.policy || !Array.isArray(eff.policy.allowedTools) || eff.policy.allowedTools.indexOf(toolId) === -1) {
        return {
          allowed: false,
          path: norm,
          reason: 'Organization policy does not allow "' + toolId + '" for this user.',
          source: 'policy:' + toolId
        };
      }
    }

    const vf = getMod(o, 'virtualFiles', 'RCVirtualFiles');
    if (isVirtualDataPath(norm)) {
      if (!vf) {
        return { allowed: false, path: norm, reason: 'Virtual filesystem unavailable.', source: 'vf-unavailable' };
      }
      if (typeof vf.canAccessPath === 'function') {
        const ac = vf.canAccessPath(norm);
        if (!ac || !ac.allowed) {
          return {
            allowed: false,
            path: norm,
            reason: (ac && ac.reason) || 'IAM user does not have access to "' + norm + '".',
            source: 'iam-file-access'
          };
        }
      }
      if (typeof vf.getEntryMeta === 'function') {
        try {
          const meta = await vf.getEntryMeta(norm);
          if (isEntryLocked(meta)) {
            return {
              allowed: false,
              path: norm,
              reason: 'File "' + norm + '" is locked and cannot be accessed by OpenRouter CLI.',
              source: 'file-locked'
            };
          }
        } catch (_e) { /* entry may not exist yet for write */ }
      } else if (typeof vf.listDirectory === 'function' && norm !== '/data') {
        try {
          const slash = norm.lastIndexOf('/');
          const parentDir = slash <= 0 ? '/data' : norm.slice(0, slash);
          const entries = await vf.listDirectory(parentDir);
          if (Array.isArray(entries)) {
            const match = entries.find(function (e) { return e && e.path === norm; });
            if (isEntryLocked(match)) {
              return {
                allowed: false,
                path: norm,
                reason: 'File "' + norm + '" is locked and cannot be accessed by OpenRouter CLI.',
                source: 'file-locked'
              };
            }
          }
        } catch (_e) { /* parent unreadable or missing */ }
      }
      return { allowed: true, path: norm, reason: '', source: 'allowed-virtual', storage: 'virtual' };
    }

    if (fs) {
      if (mode === 'write') {
        if (typeof fs.isOverlayFile === 'function' && !fs.isOverlayFile(norm) && typeof fs.isFile === 'function' && fs.isFile(norm)) {
          return {
            allowed: false,
            path: norm,
            reason: 'Repository file "' + norm + '" is locked (read-only).',
            source: 'file-locked'
          };
        }
      }
      if (typeof fs.getOverlayFile === 'function') {
        const ov = fs.getOverlayFile(norm);
        if (ov) {
          if (ov.locked === true || ov.defaultLocked === true || ov.adminLock) {
            return {
              allowed: false,
              path: norm,
              reason: 'File "' + norm + '" is locked and cannot be accessed by OpenRouter CLI.',
              source: 'file-locked'
            };
          }
          if (mode === 'write' && typeof ov.attrs === 'string' && ov.attrs.toUpperCase().indexOf('R') !== -1) {
            return {
              allowed: false,
              path: norm,
              reason: 'File "' + norm + '" is read-only/locked.',
              source: 'file-locked'
            };
          }
        }
      }
      if (typeof fs.getFileMeta === 'function') {
        const fm = fs.getFileMeta(norm);
        if (isEntryLocked(fm)) {
          return {
            allowed: false,
            path: norm,
            reason: 'File "' + norm + '" is locked and cannot be accessed by OpenRouter CLI.',
            source: 'file-locked'
          };
        }
      }
    }

    return { allowed: true, path: norm, reason: '', source: 'allowed-shell-fs', storage: 'shell' };
  }

  async function readAllowedFile(normPath, storageKind, deps) {
    if (storageKind === 'virtual') {
      const vf = getMod(deps, 'virtualFiles', 'RCVirtualFiles');
      if (!vf || typeof vf.readFile !== 'function') {
        throw new Error('Virtual filesystem unavailable.');
      }
      const file = await vf.readFile(normPath);
      if (typeof file === 'string') return file;
      if (file && typeof file.text === 'string') return file.text;
      return '[binary content]';
    }
    if (typeof deps.fetchFileText === 'function') {
      return await deps.fetchFileText(normPath);
    }
    if (deps.fs && typeof deps.fs.getOverlayFile === 'function') {
      const ov = deps.fs.getOverlayFile(normPath);
      if (ov) return String(ov.content || '');
    }
    throw new Error('File not found: ' + normPath);
  }

  function extractAtReferences(prompt) {
    const refs = [];
    const seen = new Set();
    const re = /(?:^|\s)@([^\s"']+)/g;
    let m;
    while ((m = re.exec(String(prompt || ''))) !== null) {
      const ref = m[1].replace(/[.,;:!?)]+$/, '');
      if (ref && !seen.has(ref)) {
        seen.add(ref);
        refs.push(ref);
      }
    }
    return refs;
  }

  async function buildPromptContext(prompt, session, deps) {
    const refs = extractAtReferences(prompt).slice(0, MAX_CONTEXT_FILES);
    const attached = [];
    const denied = [];

    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      const access = await checkFileAccess(ref, {
        mode: 'read',
        cwd: session.cwd,
        allowedDirs: session.allowedDirs,
        fs: deps.fs,
        policy: deps.policy,
        virtualFiles: deps.virtualFiles
      });
      if (!access.allowed) {
        denied.push({ ref: ref, reason: access.reason });
        continue;
      }
      try {
        const text = await readAllowedFile(access.path, access.storage, deps);
        const clipped = text.length > MAX_CONTEXT_FILE_BYTES
          ? text.slice(0, MAX_CONTEXT_FILE_BYTES) + '\n... [truncated]'
          : text;
        attached.push({ path: access.path, content: clipped });
      } catch (err) {
        denied.push({ ref: ref, reason: (err && err.message) || 'Failed to read file.' });
      }
    }

    return { attached: attached, denied: denied };
  }

  function formatCompletionScript(shellName) {
    const sh = String(shellName || 'bash').toLowerCase();
    if (sh === 'zsh') {
      return [
        '#compdef openrouter codex',
        '_openrouter() {',
        '  local -a cmds',
        '  cmds=(codex-config completion config exec help init login logout model models update usage)',
        '  _describe "openrouter command" cmds',
        '}',
        'compdef _openrouter openrouter codex'
      ].join('\n');
    }
    if (sh === 'fish') {
      return [
        'complete -c openrouter -f -a "codex-config completion config exec help init login logout model models update usage"',
        'complete -c openrouter -s p -l prompt -d "Run prompt non-interactively"',
        'complete -c openrouter -s m -l model -d "Set OpenRouter model slug"',
        'complete -c openrouter -s e -l effort -d "Reasoning effort (low, medium, high)"',
        'complete -c openrouter -s C -l cd -d "Target working directory"',
        'complete -c openrouter -l add-dir -d "Allow file access in directory"',
        'complete -c openrouter -l sort -d "Provider sort (price, throughput, latency)"',
        'complete -c openrouter -l zdr -d "Prefer Zero Data Retention endpoints"',
        'complete -c openrouter -l full-auto -d "Skip tool prompts (IAM still enforced)"'
      ].join('\n');
    }
    return [
      '_openrouter_completions() {',
      '  local cur="${COMP_WORDS[COMP_CWORD]}"',
      '  local opts="codex-config completion config exec help init login logout model models update usage -p --prompt -m --model -e --effort -C --cd --add-dir --sort --zdr --full-auto --yolo"',
      '  COMPREPLY=( $(compgen -W "${opts}" -- "${cur}") )',
      '}',
      'complete -F _openrouter_completions openrouter codex'
    ].join('\n');
  }

  function estimateTokens(session) {
    const chars = session.messages.reduce(function (n, m) {
      return n + String((m && m.content) || '').length;
    }, 0);
    return Math.ceil(chars / 4);
  }

  function printUsage(session, out) {
    out('OpenRouter CLI usage:');
    out('  Model: ' + session.model);
    out('  Messages: ' + session.messages.length + ' (~' + estimateTokens(session) + ' context tokens)');
    out('  Reported input tokens: ' + session.usage.inputTokens);
    out('  Reported output tokens: ' + session.usage.outputTokens);
  }

  async function runOpenRouterPrompt(prompt, session, deps, out, err) {
    const text = String(prompt || '').trim();
    if (!text) {
      err('openrouter: prompt cannot be empty.');
      return 1;
    }

    const ctx = await buildPromptContext(text, session, deps);
    for (let i = 0; i < ctx.denied.length; i++) {
      err('openrouter: file access denied for @' + ctx.denied[i].ref + ' — ' + ctx.denied[i].reason);
    }

    const provider = getMod(deps, 'openrouterProvider', 'CarnSiAiProviderOpenRouter');
    const keyVault = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
    const policy = getMod(deps, 'policy', 'CarnSiAiPolicy');

    if (!provider || typeof provider.chatStream !== 'function') {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('openrouter: OpenRouter provider is unavailable in this shell context. Open AI Connect in carn.si to run live prompts.');
      return 1;
    }

    if (policy && typeof policy.canUseProvider === 'function') {
      const check = policy.canUseProvider(PROVIDER_ID);
      if (!check || !check.allowed) {
        err('openrouter: ' + ((check && check.reason) || 'OpenRouter is denied by organization policy.'));
        return 1;
      }
    }

    let key = '';
    if (keyVault && typeof keyVault.getKey === 'function') {
      try {
        key = String(keyVault.getKey(PROVIDER_ID) || '').trim();
      } catch (e) {
        err('openrouter: ' + ((e && e.message) || 'Cannot read OpenRouter API key from Key Vault.'));
        return 1;
      }
    }
    if (!key) {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('openrouter: not signed in. Add an OpenRouter API key under provider "' + PROVIDER_ID + '" in Manager -> API Keys (or run "openrouter login").');
      return 1;
    }

    const sysParts = [
      'You are OpenRouter CLI (Codex-compatible) running inside the carn.si browser shell.',
      'Model: ' + session.model + ' | Effort: ' + session.effort + (session.sort ? ' | Sort: ' + session.sort : '') + (session.zdr ? ' | ZDR: on' : ''),
      'Current working directory: ' + session.cwd,
      'Allowed directories: ' + session.allowedDirs.join(', ')
    ];
    let userContent = text;
    if (ctx.attached.length > 0) {
      userContent += '\n\n[Attached Context Files]\n' + ctx.attached.map(function (f) {
        return '--- ' + f.path + ' ---\n' + f.content;
      }).join('\n\n');
    }

    session.messages.push({ role: 'user', content: userContent });
    const messages = [{ role: 'system', content: sysParts.join('\n') }].concat(session.messages);

    const baseSettings = typeof provider.getSettings === 'function' ? Object.assign({}, provider.getSettings()) : {};
    if (session.sort) baseSettings.sort = session.sort;
    if (session.zdr) baseSettings.zdr = true;

    let fullReply = '';
    let hadError = false;
    try {
      const stream = provider.chatStream({
        key: key,
        model: session.model || DEFAULT_MODEL,
        messages: messages,
        openrouterSettings: Object.keys(baseSettings).length > 0 ? baseSettings : undefined
      });
      for await (const ev of stream) {
        if (!ev || typeof ev !== 'object') continue;
        if (ev.type === 'text' && ev.text) {
          fullReply += ev.text;
        } else if (ev.type === 'usage') {
          if (typeof ev.inputTokens === 'number') session.usage.inputTokens += ev.inputTokens;
          if (typeof ev.outputTokens === 'number') session.usage.outputTokens += ev.outputTokens;
        } else if (ev.type === 'error') {
          hadError = true;
          err('openrouter: ' + (ev.message || ev.code || 'Request failed.'));
        }
      }
    } catch (e) {
      hadError = true;
      err('openrouter: ' + ((e && e.message) || 'Stream failed.'));
    }

    if (fullReply) {
      session.messages.push({ role: 'assistant', content: fullReply });
      fullReply.split(/\r?\n/).forEach(function (line) { out(line); });
    }

    return hadError ? 1 : 0;
  }

  function createSession(initialCwd, opts, fs) {
    const o = opts || {};
    const targetDir = o.cd ? normalizeDir(o.cd, initialCwd || '/', fs) : null;
    const cwd = targetDir || normalizeDir(initialCwd || '/', '/', fs) || '/';
    const allowedDirs = [cwd];
    (o.addDirs || []).forEach(function (d) {
      const norm = normalizeDir(d, cwd, fs);
      if (norm && allowedDirs.indexOf(norm) === -1) allowedDirs.push(norm);
    });
    const effort = VALID_EFFORTS.indexOf(o.effort) !== -1 ? o.effort : 'high';
    const sort = VALID_SORTS.indexOf(o.sort) !== -1 ? o.sort : '';
    return {
      cwd: cwd,
      allowedDirs: allowedDirs,
      model: o.model || DEFAULT_MODEL,
      effort: effort,
      sandbox: o.sandbox || 'workspace-write',
      askForApproval: o.askForApproval || 'on-request',
      sort: sort,
      zdr: Boolean(o.zdr),
      fullAuto: Boolean(o.fullAuto),
      messages: [],
      usage: { inputTokens: 0, outputTokens: 0 }
    };
  }

  async function handleSlashCommand(rawLine, session, deps, out, err) {
    const parts = rawLine.trim().split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const rest = parts.slice(1).join(' ').trim();

    switch (cmd) {
      case '/exit':
      case '/quit':
        return { exit: true, code: 0 };
      case '/help':
        out('Interactive OpenRouter CLI slash commands:');
        out('  /help                Show this help');
        out('  /model [slug]        Show or switch active OpenRouter model');
        out('  /models              List models from OpenRouter API');
        out('  /effort [level]      Show or set reasoning effort (low, medium, high)');
        out('  /sort [mode]         Routing sort (none, price, throughput, latency)');
        out('  /zdr                 Toggle Zero Data Retention preference');
        out('  /cwd [dir]           Show or change working directory');
        out('  /add-dir <dir>       Allow file access in an extra directory');
        out('  /list-dirs           List directories OpenRouter CLI may access');
        out('  /permissions         Show IAM & directory access summary');
        out('  /config              Show active session configuration');
        out('  /codex-config        Print ~/.codex/config.toml template');
        out('  /context             Show session context & token estimate');
        out('  /usage               Show token usage summary');
        out('  /compact             Compact conversation history');
        out('  /clear, /new         Clear session history');
        out('  /login, /logout      OpenRouter API key status & setup info');
        out('  /exit, /quit         Exit interactive OpenRouter CLI');
        return { exit: false, code: 0 };
      case '/model':
        if (rest) {
          session.model = rest;
          out('Model set to: ' + session.model);
        } else {
          out('Current model: ' + session.model);
        }
        return { exit: false, code: 0 };
      case '/models': {
        const provider = getMod(deps, 'openrouterProvider', 'CarnSiAiProviderOpenRouter');
        const kv = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
        let key = '';
        try { key = kv && typeof kv.getKey === 'function' ? String(kv.getKey(PROVIDER_ID) || '').trim() : ''; } catch (_e) { key = ''; }
        if (!provider || typeof provider.listModels !== 'function' || !key) {
          out('OpenRouter models require a configured "' + PROVIDER_ID + '" API key.');
          out('Example slugs: openai/gpt-4.1-mini, anthropic/claude-sonnet-4, google/gemini-2.5-flash');
          return { exit: false, code: 0 };
        }
        try {
          const list = await provider.listModels(key);
          list.slice(0, 20).forEach(function (m) {
            out('  ' + m.id + (m.label && m.label !== m.id ? ' — ' + m.label : ''));
          });
          if (list.length > 20) out('  ... (' + (list.length - 20) + ' more)');
          return { exit: false, code: 0 };
        } catch (e) {
          err('openrouter: ' + ((e && e.message) || 'Failed to list models.'));
          return { exit: false, code: 1 };
        }
      }
      case '/effort': {
        if (!rest) {
          out('Current effort: ' + session.effort);
          return { exit: false, code: 0 };
        }
        const ef = rest.toLowerCase();
        if (VALID_EFFORTS.indexOf(ef) === -1) {
          err('openrouter: invalid effort "' + rest + '". Valid levels: ' + VALID_EFFORTS.join(', '));
          return { exit: false, code: 1 };
        }
        session.effort = ef;
        out('Effort set to: ' + session.effort);
        return { exit: false, code: 0 };
      }
      case '/sort': {
        if (!rest) {
          out('Current sort: ' + (session.sort || 'default'));
          return { exit: false, code: 0 };
        }
        const s = rest.toLowerCase() === 'none' || rest.toLowerCase() === 'default' ? '' : rest.toLowerCase();
        if (VALID_SORTS.indexOf(s) === -1) {
          err('openrouter: invalid sort "' + rest + '". Valid values: none, price, throughput, latency');
          return { exit: false, code: 1 };
        }
        session.sort = s;
        out('Routing sort set to: ' + (session.sort || 'default'));
        return { exit: false, code: 0 };
      }
      case '/zdr':
        session.zdr = !session.zdr;
        out('Zero Data Retention (ZDR): ' + (session.zdr ? 'ON' : 'OFF'));
        return { exit: false, code: 0 };
      case '/cwd': {
        if (!rest) {
          out(session.cwd);
          return { exit: false, code: 0 };
        }
        const norm = normalizeDir(rest, session.cwd, deps.fs);
        if (!norm) {
          err('openrouter: invalid directory: ' + rest);
          return { exit: false, code: 1 };
        }
        session.cwd = norm;
        if (session.allowedDirs.indexOf(norm) === -1) session.allowedDirs.push(norm);
        out('Working directory set to: ' + session.cwd);
        return { exit: false, code: 0 };
      }
      case '/add-dir': {
        if (!rest) {
          err('Usage: /add-dir <directory>');
          return { exit: false, code: 1 };
        }
        const access = await checkFileAccess(rest, {
          mode: 'list',
          cwd: rest.startsWith('/') ? rest : session.cwd,
          allowedDirs: [normalizeDir(rest, session.cwd, deps.fs) || session.cwd],
          fs: deps.fs,
          policy: deps.policy,
          virtualFiles: deps.virtualFiles
        });
        if (!access.allowed) {
          err('openrouter: cannot add directory — ' + access.reason);
          return { exit: false, code: 1 };
        }
        if (session.allowedDirs.indexOf(access.path) === -1) {
          session.allowedDirs.push(access.path);
        }
        out('Added allowed directory: ' + access.path);
        return { exit: false, code: 0 };
      }
      case '/list-dirs':
        out('Allowed directories:');
        session.allowedDirs.forEach(function (d) { out('  ' + d); });
        return { exit: false, code: 0 };
      case '/permissions':
        HELP_TOPICS.permissions.forEach(function (l) { out(l); });
        out('Allowed directories: ' + session.allowedDirs.join(', '));
        return { exit: false, code: 0 };
      case '/config':
        out('model=' + session.model);
        out('effort=' + session.effort);
        out('sort=' + (session.sort || 'default'));
        out('zdr=' + session.zdr);
        out('sandbox=' + session.sandbox);
        out('askForApproval=' + session.askForApproval);
        out('fullAuto=' + session.fullAuto);
        out('cwd=' + session.cwd);
        return { exit: false, code: 0 };
      case '/codex-config':
        buildCodexConfigToml(session).split('\n').forEach(function (l) { out(l); });
        return { exit: false, code: 0 };
      case '/context':
        out('Model: ' + session.model);
        out('Effort: ' + session.effort + ' | Sort: ' + (session.sort || 'default') + ' | ZDR: ' + (session.zdr ? 'on' : 'off'));
        out('CWD: ' + session.cwd);
        out('Allowed dirs: ' + session.allowedDirs.join(', '));
        out('Messages: ' + session.messages.length + ' (~' + estimateTokens(session) + ' tokens)');
        out('Full auto: ' + (session.fullAuto ? 'on (IAM & lock checks still enforced)' : 'off'));
        return { exit: false, code: 0 };
      case '/usage':
        printUsage(session, out);
        return { exit: false, code: 0 };
      case '/compact': {
        if (session.messages.length <= 2) {
          out('Context is already compact (' + session.messages.length + ' messages).');
        } else {
          session.messages = session.messages.slice(-2);
          out('Compacted conversation history to last ' + session.messages.length + ' messages.');
        }
        return { exit: false, code: 0 };
      }
      case '/clear':
      case '/new':
        session.messages = [];
        out('Session cleared.');
        return { exit: false, code: 0 };
      case '/login': {
        const kv = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
        let hasKey = false;
        try { hasKey = Boolean(kv && typeof kv.getKey === 'function' && kv.getKey(PROVIDER_ID)); } catch (_e) { hasKey = false; }
        if (hasKey) {
          out('OpenRouter API key is configured in the encrypted Key Vault.');
        } else {
          out('No OpenRouter API key found. Open Manager -> API Keys and add your key under "' + PROVIDER_ID + '".');
        }
        return { exit: false, code: 0 };
      }
      case '/logout':
        out('To sign out of OpenRouter CLI, remove the "' + PROVIDER_ID + '" key in Manager -> API Keys.');
        return { exit: false, code: 0 };
      default:
        err('Unknown slash command: ' + cmd + '. Type /help for available commands.');
        return { exit: false, code: 1 };
    }
  }

  async function executeOpenRouterCommand(args, runtime, deps, ctx) {
    const out = (ctx && ctx.out) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l); };
    const err = (ctx && ctx.err) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l, 'is-err'); };
    const d = Object.assign({
      fs: runtime && runtime.fs,
      fetchFileText: runtime && runtime.fetchFileText,
      promptInteractive: deps && deps.promptInteractive,
      policy: deps && deps.policy,
      virtualFiles: deps && deps.virtualFiles,
      openrouterProvider: deps && deps.openrouterProvider,
      keyVault: deps && deps.keyVault
    }, deps || {});

    const parsed = parseFlags(args);
    const sub = parsed.positionals.length > 0 ? parsed.positionals[0].toLowerCase() : '';
    const cwd = (runtime && runtime.state && runtime.state.cwd) || '/';
    const session = createSession(cwd, parsed, d.fs);

    if (sub === 'help' || sub === '--help' || sub === '-h') {
      const topic = (parsed.positionals[1] || 'commands').toLowerCase();
      const lines = HELP_TOPICS[topic];
      if (!lines) {
        err('openrouter help: unknown topic "' + topic + '". Available: ' + Object.keys(HELP_TOPICS).join(', '));
        return 1;
      }
      lines.forEach(function (l) { out(l); });
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    if (sub === 'completion') {
      const sh = parsed.positionals[1] || 'bash';
      formatCompletionScript(sh).split('\n').forEach(function (l) { out(l); });
      return 0;
    }

    if (sub === 'login') {
      return (await handleSlashCommand('/login', session, d, out, err)).code;
    }

    if (sub === 'logout') {
      return (await handleSlashCommand('/logout', session, d, out, err)).code;
    }

    if (sub === 'model') {
      const modelArg = parsed.positionals.slice(1).join(' ').trim();
      return (await handleSlashCommand('/model' + (modelArg ? ' ' + modelArg : ''), session, d, out, err)).code;
    }

    if (sub === 'models') {
      return (await handleSlashCommand('/models', session, d, out, err)).code;
    }

    if (sub === 'usage') {
      printUsage(session, out);
      return 0;
    }

    if (sub === 'codex-config') {
      buildCodexConfigToml(session).split('\n').forEach(function (l) { out(l); });
      return 0;
    }

    if (sub === 'config') {
      const provider = getMod(d, 'openrouterProvider', 'CarnSiAiProviderOpenRouter');
      const key = parsed.positionals[1];
      const val = parsed.positionals.slice(2).join(' ').trim();
      if (!provider || typeof provider.getSettings !== 'function') {
        return (await handleSlashCommand('/config', session, d, out, err)).code;
      }
      const settings = provider.getSettings();
      if (!key) {
        Object.keys(settings).forEach(function (k) { out(k + '=' + String(settings[k])); });
        return 0;
      }
      if (!val) {
        if (!Object.prototype.hasOwnProperty.call(settings, key)) {
          err('openrouter config: unknown key "' + key + '".');
          return 1;
        }
        out(String(settings[key]));
        return 0;
      }
      if (typeof provider.setSettings !== 'function') {
        err('openrouter config: settings are read-only in this context.');
        return 1;
      }
      try {
        const patch = {};
        if (val === 'true' || val === 'false') patch[key] = (val === 'true');
        else patch[key] = val;
        const updated = provider.setSettings(patch);
        out(key + '=' + String(updated[key]));
        return 0;
      } catch (e) {
        err('openrouter config: ' + ((e && e.message) || 'Failed to update setting.'));
        return 1;
      }
    }

    if (sub === 'init') {
      const dest = (session.cwd === '/' ? '' : session.cwd) + '/.codex/config.toml';
      const access = await checkFileAccess(dest, {
        mode: 'write',
        cwd: session.cwd,
        allowedDirs: session.allowedDirs,
        fs: d.fs,
        policy: d.policy,
        virtualFiles: d.virtualFiles
      });
      if (!access.allowed) {
        err('openrouter init: ' + access.reason);
        return 1;
      }
      const template = buildCodexConfigToml(session) + '\n';
      if (access.storage === 'virtual') {
        const vf = getMod(d, 'virtualFiles', 'RCVirtualFiles');
        await vf.putFile(access.path, template, 'text/plain; charset=utf-8');
        out('Initialized ' + access.path);
        return 0;
      }
      if (d.fs && typeof d.fs.writeFile === 'function') {
        const w = d.fs.writeFile(access.path, template, false);
        if (!w || !w.ok) {
          err('openrouter init: ' + ((w && w.error) || 'Write failed.'));
          return 1;
        }
        out('Initialized ' + access.path);
        return 0;
      }
      err('openrouter init: filesystem write unavailable.');
      return 1;
    }

    if (sub === 'update') {
      out('OpenRouter CLI in carn.si is updated alongside carn.si releases.');
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    if (sub === 'exec') {
      const promptText = parsed.prompt !== null ? parsed.prompt : parsed.positionals.slice(1).join(' ');
      return await runOpenRouterPrompt(promptText, session, d, out, err);
    }

    // Non-interactive prompt mode (-p / --prompt)
    if (parsed.prompt !== null) {
      return await runOpenRouterPrompt(parsed.prompt, session, d, out, err);
    }

    // Interactive mode
    if (typeof d.promptInteractive !== 'function') {
      out('OpenRouter CLI (carn.si shell) — type "openrouter help" for usage.');
      return 0;
    }

    out('OpenRouter CLI (Codex-compatible) — type /help for slash commands, /exit to quit.');
    out('CWD: ' + session.cwd + ' | Model: ' + session.model + ' | Effort: ' + session.effort);
    if (parsed.fullAuto) {
      out('Note: --full-auto is on (IAM, org policy, dir scope, and file locks remain enforced).');
    }

    while (true) {
      const input = await d.promptInteractive('openrouter> ');
      if (input === null || input === undefined) break;
      const line = String(input).trim();
      if (!line) continue;
      if (line.startsWith('/')) {
        const res = await handleSlashCommand(line, session, d, out, err);
        if (res.exit) return res.code;
        continue;
      }
      await runOpenRouterPrompt(line, session, d, out, err);
    }

    return 0;
  }

  return {
    DOCS_URL: DOCS_URL,
    PROVIDER_ID: PROVIDER_ID,
    DEFAULT_MODEL: DEFAULT_MODEL,
    HELP_TOPICS: HELP_TOPICS,
    buildCodexConfigToml: buildCodexConfigToml,
    parseFlags: parseFlags,
    isEntryLocked: isEntryLocked,
    checkFileAccess: checkFileAccess,
    extractAtReferences: extractAtReferences,
    formatCompletionScript: formatCompletionScript,
    createSession: createSession,
    handleSlashCommand: handleSlashCommand,
    executeOpenRouterCommand: executeOpenRouterCommand
  };
});
