/* ==========================================================================
   apps/system/shell/shell-copilot.js
   GitHub Copilot CLI integration for the carn.si embedded shell.
   Reference: https://docs.github.com/en/copilot/how-tos/copilot-cli

   Security invariants:
   - Strictly routes API calls through CarnSiAiProviderGitHubCopilot (never
     models.github.ai or api.githubcopilot.com).
   - File access requires ALL of:
     1. Unlocked, authenticated non-guest session.
     2. Org/group/user IAM AI policy allows 'github-copilot', useAiConnectors,
        aiTools, and the relevant file tool (fs.virtual.list/read/write).
     3. Target path is inside the current working directory (or an explicitly
        added --add-dir / /add-dir directory) with no path traversal.
     4. Target is NOT locked (neither defaultLocked nor adminLock, and not a
        central AI audit path /data/system/ai-audit).
     5. The IAM user has access to the path (RCVirtualFiles.canAccessPath).
   Zero external dependencies. UMD: window.CarnsiShellCopilot / module.exports
   ========================================================================== */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(root);
  } else {
    root.CarnsiShellCopilot = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DOCS_URL = 'https://docs.github.com/en/copilot/how-tos/copilot-cli';
  const MAX_CONTEXT_FILE_BYTES = 24 * 1024;
  const MAX_CONTEXT_FILES = 8;

  const HELP_TOPICS = {
    commands: [
      'GitHub Copilot CLI commands:',
      '  copilot                     Launch interactive Copilot session',
      '  copilot -p "<prompt>"       Run a single non-interactive prompt (alias: --prompt)',
      '  copilot --model <name>      Set model for this run (or "auto")',
      '  copilot --add-dir <dir>     Allow file access in an additional directory (repeatable)',
      '  copilot --allow-all-tools   Skip per-tool prompts (still gated by IAM/org & locks)',
      '  copilot config [key] [val]  Read or change Copilot CLI settings',
      '  copilot model [name]        Show or set the active model',
      '  copilot login               Show GitHub Copilot token status & setup instructions',
      '  copilot logout              Remove instructions for clearing token in API Keys Vault',
      '  copilot init                Create .github/copilot-instructions.md in current dir',
      '  copilot completion [shell]  Print tab-completion script (bash, zsh, fish)',
      '  copilot help [topic]        Show help for a topic',
      '  copilot mcp                 Show MCP server configuration notes',
      '  copilot skill               Show agent skill notes',
      '  copilot app                 Note on desktop app deep-linking in browser shell',
      '  copilot update              Check update info (managed with carn.si release)'
    ],
    permissions: [
      'Permissions & File Access (carn.si IAM-enforced):',
      '  File access is granted ONLY to non-locked files inside the current working',
      '  directory (or directories added with --add-dir / /add-dir) when:',
      '    1. You are signed in to an unlocked (non-guest) IAM session.',
      '    2. Your organization policy allows useAiConnectors, aiTools, the',
      '       "github-copilot" provider, and the required file tool',
      '       (fs.virtual.list, fs.virtual.read, or fs.virtual.write).',
      '    3. Your IAM user has access to the target path (e.g. own /data/<user>/).',
      '    4. The file is NOT locked (not defaultLocked, no adminLock, and not',
      '       under /data/system/ai-audit).',
      '  Note: --allow-all-tools / /allow-all-tools (/yolo) never bypasses IAM,',
      '  org policies, directory scoping, or file locks.'
    ],
    config: [
      'Configuration (copilot config [key] [value]):',
      '  Keys:',
      '    model             Active model name (default: auto)',
      '    endpointMode      "agent-tasks" or "custom" (via AI Connect provider)',
      '    repository        Target repository "owner/repo" for agent-tasks',
      '    customBaseUrl     HTTPS endpoint URL when endpointMode is "custom"',
      '    organization      Optional GitHub organization slug',
      '    apiVersion        GitHub REST API version (default: 2026-03-10)',
      '    allowAllTools     Auto-approve permitted tools in session (true/false)',
      '  Settings persist encrypted via RCSecureStore when unlocked.'
    ],
    providers: [
      'Providers & Endpoints:',
      '  Routes strictly through CarnSiAiProviderGitHubCopilot:',
      '    - Official GitHub REST API (https://api.github.com)',
      '    - Or a user-supplied custom HTTPS endpoint configured in AI Connect.',
      '  Legacy unverified hosts are blocked by policy.'
    ],
    environment: [
      'Environment:',
      '  GitHub tokens are stored encrypted in the carn.si Key Vault under',
      '  provider id "github-copilot" (Manager -> API Keys).',
      '  Plaintext environment tokens are not persisted.'
    ],
    billing: [
      'Billing:',
      '  Copilot usage is billed directly against your configured GitHub token',
      '  or custom endpoint provider. carn.si does not proxy or bill requests.'
    ],
    logging: [
      'Logging:',
      '  Conversations and tool decisions are logged via CarnSiAiConversationLog',
      '  when an org AI policy is active. /data/system/ai-audit is never readable',
      '  by Copilot file tools.'
    ],
    monitoring: [
      'Monitoring:',
      '  Use /context inside interactive mode to inspect message & token counts.'
    ],
    sandbox: [
      'Sandbox:',
      '  Copilot runs entirely inside the browser carn.si shell sandbox.',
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
    if (cleaned.split('/').indexOf('..') !== -1) {
      // Allow shell fs to resolve relative .. ONLY if we re-check prefix cleanly
      // For explicit traversal defense on user-supplied paths, reject raw ..
      if (/(^|\/)\.\.(\/|$)/.test(cleaned)) return null;
    }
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

  function parseFlags(args) {
    const opts = {
      prompt: null,
      model: null,
      allowAllTools: false,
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
      } else if (a === '--model' || a === '-m') {
        opts.model = i + 1 < list.length ? String(list[++i]).trim() : '';
      } else if (a.startsWith('--model=')) {
        opts.model = a.slice('--model='.length).trim();
      } else if (a === '--add-dir') {
        if (i + 1 < list.length) opts.addDirs.push(String(list[++i]));
      } else if (a.startsWith('--add-dir=')) {
        opts.addDirs.push(a.slice('--add-dir='.length));
      } else if (a === '--allow-all-tools' || a === '--yolo') {
        opts.allowAllTools = true;
      } else {
        opts.positionals.push(a);
      }
    }
    return opts;
  }

  /**
   * Check whether Copilot CLI is allowed to access (list/read/write) a path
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

    // 1. Directory scope check
    const inScope = allowedDirs.some(function (d) { return isWithinDir(norm, d); });
    if (!inScope) {
      return {
        allowed: false,
        path: norm,
        reason: 'Path "' + norm + '" is outside allowed directories (' + allowedDirs.join(', ') + '). Use --add-dir or /add-dir.',
        source: 'dir-scope'
      };
    }

    // 2. Org + IAM AI policy check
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
        reason: (st && st.reason) || 'Sign in and unlock your IAM account to allow Copilot file access.',
        source: 'session-locked'
      };
    }

    if (typeof policy.canUseProvider === 'function') {
      const provCheck = policy.canUseProvider('github-copilot');
      if (!provCheck || !provCheck.allowed) {
        return {
          allowed: false,
          path: norm,
          reason: (provCheck && provCheck.reason) || 'GitHub Copilot is disabled by organization policy.',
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

    // 3. Virtual /data/ IAM ownership + lock check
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
              reason: 'File "' + norm + '" is locked and cannot be accessed by Copilot.',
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
                reason: 'File "' + norm + '" is locked and cannot be accessed by Copilot.',
                source: 'file-locked'
              };
            }
          }
        } catch (_e) { /* parent unreadable or missing; handled on actual read/write */ }
      }
      return { allowed: true, path: norm, reason: '', source: 'allowed-virtual', storage: 'virtual' };
    }

    // 4. Shell FS (repo / overlay) lock check
    if (fs) {
      if (mode === 'write') {
        // Repo files are always immutable (locked)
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
              reason: 'File "' + norm + '" is locked and cannot be accessed by Copilot.',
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
      // Check if non-overlay repo file has locked metadata
      if (typeof fs.getFileMeta === 'function') {
        const fm = fs.getFileMeta(norm);
        if (isEntryLocked(fm)) {
          return {
            allowed: false,
            path: norm,
            reason: 'File "' + norm + '" is locked and cannot be accessed by Copilot.',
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
        '#compdef copilot',
        '_copilot() {',
        '  local -a cmds',
        '  cmds=(app completion config help init login logout mcp model skill update)',
        '  _describe "copilot command" cmds',
        '}',
        'compdef _copilot copilot'
      ].join('\n');
    }
    if (sh === 'fish') {
      return [
        'complete -c copilot -f -a "app completion config help init login logout mcp model skill update"',
        'complete -c copilot -s p -l prompt -d "Run prompt non-interactively"',
        'complete -c copilot -l model -d "Set model"',
        'complete -c copilot -l add-dir -d "Allow file access in directory"',
        'complete -c copilot -l allow-all-tools -d "Skip tool prompts (IAM still enforced)"'
      ].join('\n');
    }
    return [
      '_copilot_completions() {',
      '  local cur="${COMP_WORDS[COMP_CWORD]}"',
      '  local opts="app completion config help init login logout mcp model skill update -p --prompt --model --add-dir --allow-all-tools"',
      '  COMPREPLY=( $(compgen -W "${opts}" -- "${cur}") )',
      '}',
      'complete -F _copilot_completions copilot'
    ].join('\n');
  }

  async function runCopilotPrompt(prompt, session, deps, out, err) {
    const text = String(prompt || '').trim();
    if (!text) {
      err('copilot: prompt cannot be empty.');
      return 1;
    }

    const ctx = await buildPromptContext(text, session, deps);
    for (let i = 0; i < ctx.denied.length; i++) {
      err('copilot: file access denied for @' + ctx.denied[i].ref + ' — ' + ctx.denied[i].reason);
    }

    const provider = getMod(deps, 'githubProvider', 'CarnSiAiProviderGitHubCopilot');
    const keyVault = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
    const policy = getMod(deps, 'policy', 'CarnSiAiPolicy');

    if (!provider || typeof provider.chatStream !== 'function') {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('copilot: GitHub Copilot provider is unavailable in this shell context. Open AI Connect in carn.si to run live prompts.');
      return 1;
    }

    if (policy && typeof policy.canUseProvider === 'function') {
      const check = policy.canUseProvider('github-copilot');
      if (!check || !check.allowed) {
        err('copilot: ' + ((check && check.reason) || 'GitHub Copilot is denied by organization policy.'));
        return 1;
      }
    }

    let key = '';
    if (keyVault && typeof keyVault.getKey === 'function') {
      try {
        key = String(keyVault.getKey('github-copilot') || '').trim();
      } catch (e) {
        err('copilot: ' + ((e && e.message) || 'Cannot read GitHub Copilot token from Key Vault.'));
        return 1;
      }
    }
    if (!key) {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('copilot: not signed in. Add a GitHub token under provider "github-copilot" in Manager -> API Keys (or run "copilot login").');
      return 1;
    }

    const sysParts = [
      'You are GitHub Copilot CLI running inside the carn.si browser shell.',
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

    let fullReply = '';
    let hadError = false;
    try {
      const stream = provider.chatStream({
        key: key,
        model: session.model && session.model !== 'auto' ? session.model : '',
        messages: messages,
        copilotSettings: typeof provider.getSettings === 'function' ? provider.getSettings() : undefined
      });
      for await (const ev of stream) {
        if (!ev || typeof ev !== 'object') continue;
        if (ev.type === 'text' && ev.text) {
          fullReply += ev.text;
        } else if (ev.type === 'error') {
          hadError = true;
          err('copilot: ' + (ev.message || ev.code || 'Request failed.'));
        }
      }
    } catch (e) {
      hadError = true;
      err('copilot: ' + ((e && e.message) || 'Stream failed.'));
    }

    if (fullReply) {
      session.messages.push({ role: 'assistant', content: fullReply });
      fullReply.split(/\r?\n/).forEach(function (line) { out(line); });
    }

    return hadError ? 1 : 0;
  }

  function createSession(initialCwd, opts, fs) {
    const o = opts || {};
    const cwd = normalizeDir(initialCwd || '/', '/', fs) || '/';
    const allowedDirs = [cwd];
    (o.addDirs || []).forEach(function (d) {
      const norm = normalizeDir(d, cwd, fs);
      if (norm && allowedDirs.indexOf(norm) === -1) allowedDirs.push(norm);
    });
    return {
      cwd: cwd,
      allowedDirs: allowedDirs,
      model: o.model || 'auto',
      allowAllTools: Boolean(o.allowAllTools),
      messages: []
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
        out('Interactive Copilot CLI slash commands:');
        out('  /help                Show this help');
        out('  /model [name]        Show or switch active model');
        out('  /cwd [dir]           Show or change Copilot working directory');
        out('  /add-dir <dir>       Allow file access in an extra directory');
        out('  /list-dirs           List directories Copilot may access');
        out('  /allow-all-tools     Toggle tool auto-approval (alias: /yolo)');
        out('  /context             Show session context & message count');
        out('  /compact             Compact conversation history');
        out('  /clear, /new         Clear session history');
        out('  /share               Print markdown transcript summary');
        out('  /login, /logout      Token status & setup info');
        out('  /agent, /theme       Session customization notes');
        out('  /resume, /feedback   Session & documentation references');
        out('  /exit, /quit         Exit interactive Copilot CLI');
        return { exit: false, code: 0 };
      case '/clear':
      case '/new':
        session.messages = [];
        out('Session cleared.');
        return { exit: false, code: 0 };
      case '/compact': {
        if (session.messages.length <= 2) {
          out('Context is already compact (' + session.messages.length + ' messages).');
        } else {
          const kept = session.messages.slice(-2);
          session.messages = kept;
          out('Compacted conversation history to last ' + kept.length + ' messages.');
        }
        return { exit: false, code: 0 };
      }
      case '/context': {
        const chars = session.messages.reduce(function (n, m) { return n + String(m.content || '').length; }, 0);
        out('Model: ' + session.model);
        out('CWD: ' + session.cwd);
        out('Allowed dirs: ' + session.allowedDirs.join(', '));
        out('Messages: ' + session.messages.length + ' (~' + Math.ceil(chars / 4) + ' tokens)');
        out('Auto-approve tools: ' + (session.allowAllTools ? 'on (IAM & lock checks still enforced)' : 'off'));
        return { exit: false, code: 0 };
      }
      case '/model':
        if (rest) {
          session.model = rest;
          out('Model set to: ' + session.model);
        } else {
          out('Current model: ' + session.model);
        }
        return { exit: false, code: 0 };
      case '/cwd': {
        if (!rest) {
          out(session.cwd);
          return { exit: false, code: 0 };
        }
        const norm = normalizeDir(rest, session.cwd, deps.fs);
        if (!norm) {
          err('copilot: invalid directory: ' + rest);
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
          err('copilot: cannot add directory — ' + access.reason);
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
      case '/allow-all-tools':
      case '/yolo':
        session.allowAllTools = !session.allowAllTools;
        out('Auto-approve tools: ' + (session.allowAllTools ? 'ON' : 'OFF') + ' (IAM, org policy, dir scope, and file locks are always enforced).');
        return { exit: false, code: 0 };
      case '/share':
        if (session.messages.length === 0) {
          out('No messages in current session to share.');
        } else {
          out('# Copilot CLI Session (' + session.model + ')');
          session.messages.forEach(function (m) {
            out('**' + m.role + ':** ' + String(m.content || '').slice(0, 200));
          });
        }
        return { exit: false, code: 0 };
      case '/login': {
        const kv = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
        let hasKey = false;
        try { hasKey = Boolean(kv && typeof kv.getKey === 'function' && kv.getKey('github-copilot')); } catch (_e) { hasKey = false; }
        if (hasKey) {
          out('GitHub Copilot token is configured in the encrypted Key Vault.');
        } else {
          out('No GitHub Copilot token found. Open Manager -> API Keys and add your token under "github-copilot".');
        }
        return { exit: false, code: 0 };
      }
      case '/logout':
        out('To sign out of Copilot CLI, remove the "github-copilot" key in Manager -> API Keys.');
        return { exit: false, code: 0 };
      case '/agent':
        out('Custom agents can be configured in AI Connect -> GitHub Copilot settings (customAgent).');
        return { exit: false, code: 0 };
      case '/theme':
        out('Shell theme inherits from carn.si terminal colors. Use "color" in shell to customize.');
        return { exit: false, code: 0 };
      case '/resume':
        out('Persistent sessions are available in AI Connect (encrypted conversation history).');
        return { exit: false, code: 0 };
      case '/feedback':
        out('GitHub Copilot CLI docs: ' + DOCS_URL);
        return { exit: false, code: 0 };
      default:
        err('Unknown slash command: ' + cmd + '. Type /help for available commands.');
        return { exit: false, code: 1 };
    }
  }

  async function executeCopilotCommand(args, runtime, deps, ctx) {
    const out = (ctx && ctx.out) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l); };
    const err = (ctx && ctx.err) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l, 'is-err'); };
    const d = Object.assign({
      fs: runtime && runtime.fs,
      fetchFileText: runtime && runtime.fetchFileText,
      promptInteractive: deps && deps.promptInteractive,
      policy: deps && deps.policy,
      virtualFiles: deps && deps.virtualFiles,
      githubProvider: deps && deps.githubProvider,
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
        err('copilot help: unknown topic "' + topic + '". Available: ' + Object.keys(HELP_TOPICS).join(', '));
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
      const res = await handleSlashCommand('/login', session, d, out, err);
      return res.code;
    }

    if (sub === 'logout') {
      const res = await handleSlashCommand('/logout', session, d, out, err);
      return res.code;
    }

    if (sub === 'model') {
      const modelArg = parsed.positionals.slice(1).join(' ').trim();
      const res = await handleSlashCommand('/model' + (modelArg ? ' ' + modelArg : ''), session, d, out, err);
      return res.code;
    }

    if (sub === 'config') {
      const provider = getMod(d, 'githubProvider', 'CarnSiAiProviderGitHubCopilot');
      const key = parsed.positionals[1];
      const val = parsed.positionals.slice(2).join(' ');
      if (!provider || typeof provider.getSettings !== 'function') {
        out('model=' + session.model);
        out('allowAllTools=' + session.allowAllTools);
        out('docs=' + DOCS_URL);
        return 0;
      }
      const settings = provider.getSettings();
      if (!key) {
        Object.keys(settings).forEach(function (k) {
          out(k + '=' + String(settings[k]));
        });
        return 0;
      }
      if (!val) {
        if (!Object.prototype.hasOwnProperty.call(settings, key)) {
          err('copilot config: unknown key "' + key + '".');
          return 1;
        }
        out(String(settings[key]));
        return 0;
      }
      if (typeof provider.setSettings !== 'function') {
        err('copilot config: settings are read-only in this context.');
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
        err('copilot config: ' + ((e && e.message) || 'Failed to update setting.'));
        return 1;
      }
    }

    if (sub === 'init') {
      const dest = (cwd === '/' ? '' : cwd) + '/.github/copilot-instructions.md';
      const access = await checkFileAccess(dest, {
        mode: 'write',
        cwd: cwd,
        allowedDirs: session.allowedDirs,
        fs: d.fs,
        policy: d.policy,
        virtualFiles: d.virtualFiles
      });
      if (!access.allowed) {
        err('copilot init: ' + access.reason);
        return 1;
      }
      const template = '# GitHub Copilot Custom Instructions\n\n- Follow repository conventions in ' + cwd + '.\n';
      if (access.storage === 'virtual') {
        const vf = getMod(d, 'virtualFiles', 'RCVirtualFiles');
        await vf.putFile(access.path, template, 'text/markdown; charset=utf-8');
        out('Initialized ' + access.path);
        return 0;
      }
      if (d.fs && typeof d.fs.writeFile === 'function') {
        const w = d.fs.writeFile(access.path, template, false);
        if (!w || !w.ok) {
          err('copilot init: ' + ((w && w.error) || 'Write failed.'));
          return 1;
        }
        out('Initialized ' + access.path);
        return 0;
      }
      err('copilot init: filesystem write unavailable.');
      return 1;
    }

    if (sub === 'mcp') {
      out('MCP configuration is managed via carn.si AI Connect tool policy and WebMCP manifests.');
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    if (sub === 'skill') {
      out('Agent skills in carn.si are defined under .agents/skills/ (read-only in browser shell).');
      return 0;
    }

    if (sub === 'app') {
      out('Open the AI Connect app in carn.si for the full GUI Copilot session.');
      return 0;
    }

    if (sub === 'update') {
      out('GitHub Copilot CLI in carn.si is updated alongside carn.si releases.');
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    // Non-interactive prompt mode (-p / --prompt)
    if (parsed.prompt !== null) {
      return await runCopilotPrompt(parsed.prompt, session, d, out, err);
    }

    // Interactive mode
    if (typeof d.promptInteractive !== 'function') {
      out('GitHub Copilot CLI (carn.si shell) — type "copilot help" for usage.');
      return 0;
    }

    out('GitHub Copilot CLI (carn.si shell) — type /help for slash commands, /exit to quit.');
    out('CWD: ' + session.cwd + ' | Model: ' + session.model);
    if (parsed.allowAllTools) {
      out('Note: --allow-all-tools is on (IAM, org policy, dir scope, and file locks remain enforced).');
    }

    while (true) {
      const input = await d.promptInteractive('copilot> ');
      if (input === null || input === undefined) break;
      const line = String(input).trim();
      if (!line) continue;
      if (line.startsWith('/')) {
        const res = await handleSlashCommand(line, session, d, out, err);
        if (res.exit) return res.code;
        continue;
      }
      await runCopilotPrompt(line, session, d, out, err);
    }

    return 0;
  }

  return {
    DOCS_URL: DOCS_URL,
    HELP_TOPICS: HELP_TOPICS,
    parseFlags: parseFlags,
    isEntryLocked: isEntryLocked,
    checkFileAccess: checkFileAccess,
    extractAtReferences: extractAtReferences,
    formatCompletionScript: formatCompletionScript,
    createSession: createSession,
    handleSlashCommand: handleSlashCommand,
    executeCopilotCommand: executeCopilotCommand
  };
});
