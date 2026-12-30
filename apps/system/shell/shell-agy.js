/* ==========================================================================
   apps/system/shell/shell-agy.js
   Google Antigravity CLI (agy) integration for the carn.si embedded shell.
   Reference: https://antigravity.google/docs/features/?tab=cli#antigravity-cli-features

   Security invariants:
   - Strictly routes API calls through CarnSiAiProviderGemini (provider id
     'gemini', https://generativelanguage.googleapis.com/v1beta).
   - File access requires ALL of:
     1. Unlocked, authenticated non-guest session.
     2. Org/group/user IAM AI policy allows 'gemini', useAiConnectors,
        aiTools, and the relevant file tool (fs.virtual.list/read/write).
     3. Target path is inside the current working directory / --project dir
        (or an explicitly added --add-dir / /add-dir directory) with no path
        traversal.
     4. Target is NOT locked (neither defaultLocked nor adminLock, and not a
        central AI audit path /data/system/ai-audit).
     5. The IAM user has access to the path (RCVirtualFiles.canAccessPath).
   - --dangerously-skip-permissions and --mode auto NEVER bypass IAM, org
     policies, directory scoping, or file locks.
   Zero external dependencies. UMD: window.CarnsiShellAgy / module.exports
   ========================================================================== */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(root);
  } else {
    root.CarnsiShellAgy = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DOCS_URL = 'https://antigravity.google/docs/features/?tab=cli#antigravity-cli-features';
  const PROVIDER_ID = 'gemini';
  const DEFAULT_MODEL = 'gemini-2.5-flash';
  const VALID_MODES = ['plan', 'accept-edits', 'auto'];
  const VALID_EFFORTS = ['low', 'medium', 'high', 'xhigh'];
  const MAX_CONTEXT_FILE_BYTES = 24 * 1024;
  const MAX_CONTEXT_FILES = 8;

  const HELP_TOPICS = {
    commands: [
      'Google Antigravity CLI (agy) commands:',
      '  agy                         Launch interactive Antigravity session',
      '  agy -p "<prompt>"           Run a single non-interactive prompt (alias: --prompt)',
      '  agy --mode <mode>           Execution mode: plan, accept-edits, auto',
      '  agy --model <name>          Set model for this run (default: ' + DEFAULT_MODEL + ')',
      '  agy --effort <level>        Reasoning effort: low, medium, high, xhigh',
      '  agy -c, --continue          Resume latest session in shell context',
      '  agy --sandbox               Enable strict sandbox flag for the session',
      '  agy --project <path>        Target a specific project directory',
      '  agy --add-dir <dir>         Allow file access in an additional directory (repeatable)',
      '  agy --remote-control        Show remote-control notes for browser shell',
      '  agy --dangerously-skip-permissions',
      '                              Skip per-tool prompts (IAM & locks always enforced)',
      '  agy agentview               Show active/background agent summary',
      '  agy usage                   Show session token usage estimate',
      '  agy config [key] [val]      Read or change Antigravity CLI settings',
      '  agy model [name]            Show or set the active model',
      '  agy login                   Show Gemini API key status & setup instructions',
      '  agy logout                  Instructions for clearing key in API Keys Vault',
      '  agy init                    Create .antigravity/rules.md in current dir',
      '  agy mcp                     Show MCP server configuration notes',
      '  agy plugin                  Show plugin & skill notes',
      '  agy completion [shell]      Print tab-completion script (bash, zsh, fish)',
      '  agy update                  Check update info (managed with carn.si release)',
      '  agy help [topic]            Show help for a topic'
    ],
    permissions: [
      'Permissions & File Access (carn.si IAM-enforced):',
      '  File access is granted ONLY to non-locked files inside the current working',
      '  directory / --project dir (or directories added with --add-dir / /add-dir):',
      '    1. You are signed in to an unlocked (non-guest) IAM session.',
      '    2. Your organization policy allows useAiConnectors, aiTools, the',
      '       "gemini" provider, and the required file tool',
      '       (fs.virtual.list, fs.virtual.read, or fs.virtual.write).',
      '    3. Your IAM user has access to the target path (e.g. own /data/<user>/).',
      '    4. The file is NOT locked (not defaultLocked, no adminLock, and not',
      '       under /data/system/ai-audit).',
      '  Note: --dangerously-skip-permissions and --mode auto never bypass IAM,',
      '  org policies, directory scoping, or file locks.'
    ],
    config: [
      'Configuration (agy config [key] [value]):',
      '  Keys:',
      '    model                       Active Gemini/Antigravity model (default: ' + DEFAULT_MODEL + ')',
      '    mode                        Execution mode: plan, accept-edits, auto',
      '    effort                      Reasoning effort: low, medium, high, xhigh',
      '    sandbox                     Restrict session to sandbox mode (true/false)',
      '    dangerouslySkipPermissions  Skip per-tool prompts (true/false; IAM enforced)'
    ],
    providers: [
      'Providers & Endpoints:',
      '  Routes strictly through CarnSiAiProviderGemini:',
      '    - Official Gemini REST/SSE API (https://generativelanguage.googleapis.com/v1beta)',
      '  Provider id in carn.si Key Vault & IAM policy: "gemini".'
    ],
    models: [
      'Models:',
      '  Pass any Gemini model supported by your API key via --model <name> or /model <name>.',
      '  Default shell model: ' + DEFAULT_MODEL
    ],
    modes: [
      'Execution Modes (--mode / /mode):',
      '  plan          Draft step-by-step plan before modifying files (default)',
      '  accept-edits  Auto-apply permitted edits (still IAM & lock-gated)',
      '  auto          Automatic execution mode (still IAM & lock-gated)'
    ],
    sandbox: [
      'Sandbox:',
      '  Antigravity CLI runs entirely inside the browser carn.si shell sandbox.',
      '  It never accesses your host operating system filesystem.'
    ],
    environment: [
      'Environment:',
      '  Gemini API keys are stored encrypted in the carn.si Key Vault under',
      '  provider id "gemini" (Manager -> API Keys).',
      '  Plaintext environment tokens are not persisted.'
    ],
    billing: [
      'Billing:',
      '  Antigravity CLI usage is billed directly against your configured Gemini',
      '  API key. carn.si does not proxy or bill requests.'
    ],
    logging: [
      'Logging:',
      '  Conversations and tool decisions are logged via CarnSiAiConversationLog',
      '  when an org AI policy is active. /data/system/ai-audit is never readable',
      '  by agy file tools.'
    ],
    monitoring: [
      'Monitoring:',
      '  Use "agy usage", "agy agentview", /usage, /context, or /agents to inspect',
      '  session message counts, token estimates, and background threads.'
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

  function parseFlags(args) {
    const opts = {
      prompt: null,
      model: null,
      mode: 'plan',
      effort: 'medium',
      continueSession: false,
      sandbox: false,
      project: null,
      remoteControl: false,
      dangerouslySkipPermissions: false,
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
      } else if (a === '--mode') {
        opts.mode = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : 'plan';
      } else if (a.startsWith('--mode=')) {
        opts.mode = a.slice('--mode='.length).trim().toLowerCase();
      } else if (a === '--effort') {
        opts.effort = i + 1 < list.length ? String(list[++i]).trim().toLowerCase() : 'medium';
      } else if (a.startsWith('--effort=')) {
        opts.effort = a.slice('--effort='.length).trim().toLowerCase();
      } else if (a === '-c' || a === '--continue') {
        opts.continueSession = true;
      } else if (a === '--sandbox') {
        opts.sandbox = true;
      } else if (a === '--project') {
        opts.project = i + 1 < list.length ? String(list[++i]).trim() : '';
      } else if (a.startsWith('--project=')) {
        opts.project = a.slice('--project='.length).trim();
      } else if (a === '--add-dir') {
        if (i + 1 < list.length) opts.addDirs.push(String(list[++i]));
      } else if (a.startsWith('--add-dir=')) {
        opts.addDirs.push(a.slice('--add-dir='.length));
      } else if (a === '--remote-control') {
        opts.remoteControl = true;
      } else if (a === '--dangerously-skip-permissions') {
        opts.dangerouslySkipPermissions = true;
      } else {
        opts.positionals.push(a);
      }
    }
    return opts;
  }

  /**
   * Check whether Antigravity CLI (agy) is allowed to access (list/read/write)
   * a path under the current IAM org policy, user permissions, directory scope,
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
        reason: (st && st.reason) || 'Sign in and unlock your IAM account to allow Antigravity file access.',
        source: 'session-locked'
      };
    }

    if (typeof policy.canUseProvider === 'function') {
      const provCheck = policy.canUseProvider(PROVIDER_ID);
      if (!provCheck || !provCheck.allowed) {
        return {
          allowed: false,
          path: norm,
          reason: (provCheck && provCheck.reason) || 'Antigravity (Gemini) is disabled by organization policy.',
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
              reason: 'File "' + norm + '" is locked and cannot be accessed by Antigravity.',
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
                reason: 'File "' + norm + '" is locked and cannot be accessed by Antigravity.',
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
              reason: 'File "' + norm + '" is locked and cannot be accessed by Antigravity.',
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
            reason: 'File "' + norm + '" is locked and cannot be accessed by Antigravity.',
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
        '#compdef agy',
        '_agy() {',
        '  local -a cmds',
        '  cmds=(agentview completion config help init login logout mcp model plugin update usage)',
        '  _describe "agy command" cmds',
        '}',
        'compdef _agy agy'
      ].join('\n');
    }
    if (sh === 'fish') {
      return [
        'complete -c agy -f -a "agentview completion config help init login logout mcp model plugin update usage"',
        'complete -c agy -s p -l prompt -d "Run prompt non-interactively"',
        'complete -c agy -s m -l model -d "Set model"',
        'complete -c agy -l mode -d "Execution mode (plan, accept-edits, auto)"',
        'complete -c agy -l effort -d "Reasoning effort (low, medium, high, xhigh)"',
        'complete -c agy -s c -l continue -d "Resume latest session"',
        'complete -c agy -l sandbox -d "Run in sandbox mode"',
        'complete -c agy -l project -d "Target project directory"',
        'complete -c agy -l add-dir -d "Allow file access in directory"',
        'complete -c agy -l remote-control -d "Remote control notes"',
        'complete -c agy -l dangerously-skip-permissions -d "Skip tool prompts (IAM still enforced)"'
      ].join('\n');
    }
    return [
      '_agy_completions() {',
      '  local cur="${COMP_WORDS[COMP_CWORD]}"',
      '  local opts="agentview completion config help init login logout mcp model plugin update usage -p --prompt -m --model --mode --effort -c --continue --sandbox --project --add-dir --remote-control --dangerously-skip-permissions"',
      '  COMPREPLY=( $(compgen -W "${opts}" -- "${cur}") )',
      '}',
      'complete -F _agy_completions agy'
    ].join('\n');
  }

  function estimateTokens(session) {
    const chars = session.messages.reduce(function (n, m) {
      return n + String((m && m.content) || '').length;
    }, 0);
    return Math.ceil(chars / 4);
  }

  async function runAgyPrompt(prompt, session, deps, out, err, runOpts) {
    const text = String(prompt || '').trim();
    const ro = runOpts && typeof runOpts === 'object' ? runOpts : {};
    if (!text) {
      err('agy: prompt cannot be empty.');
      return 1;
    }

    const ctx = await buildPromptContext(text, session, deps);
    for (let i = 0; i < ctx.denied.length; i++) {
      err('agy: file access denied for @' + ctx.denied[i].ref + ' — ' + ctx.denied[i].reason);
    }

    const provider = getMod(deps, 'geminiProvider', 'CarnSiAiProviderGemini');
    const keyVault = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
    const policy = getMod(deps, 'policy', 'CarnSiAiPolicy');

    if (!provider || typeof provider.chatStream !== 'function') {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('agy: Gemini provider is unavailable in this shell context. Open AI Connect in carn.si to run live prompts.');
      return 1;
    }

    if (policy && typeof policy.canUseProvider === 'function') {
      const check = policy.canUseProvider(PROVIDER_ID);
      if (!check || !check.allowed) {
        err('agy: ' + ((check && check.reason) || 'Antigravity (Gemini) is denied by organization policy.'));
        return 1;
      }
    }

    let key = '';
    if (keyVault && typeof keyVault.getKey === 'function') {
      try {
        key = String(keyVault.getKey(PROVIDER_ID) || '').trim();
      } catch (e) {
        err('agy: ' + ((e && e.message) || 'Cannot read Gemini API key from Key Vault.'));
        return 1;
      }
    }
    if (!key) {
      if (ctx.attached.length > 0) {
        out('Attached ' + ctx.attached.length + ' allowed file(s): ' + ctx.attached.map(function (f) { return f.path; }).join(', '));
      }
      err('agy: not signed in. Add a Gemini API key under provider "' + PROVIDER_ID + '" in Manager -> API Keys (or run "agy login").');
      return 1;
    }

    const sysParts = [
      'You are Google Antigravity CLI (agy) running inside the carn.si browser shell.',
      'Mode: ' + session.mode + ' | Effort: ' + session.effort + (session.sandbox ? ' | Sandbox: on' : ''),
      'Current working directory: ' + session.cwd,
      'Allowed directories: ' + session.allowedDirs.join(', ')
    ];
    let userContent = text;
    if (ctx.attached.length > 0) {
      userContent += '\n\n[Attached Context Files]\n' + ctx.attached.map(function (f) {
        return '--- ' + f.path + ' ---\n' + f.content;
      }).join('\n\n');
    }

    const ephemeral = Boolean(ro.ephemeral);
    const history = ephemeral
      ? session.messages.concat([{ role: 'user', content: userContent }])
      : (session.messages.push({ role: 'user', content: userContent }), session.messages);
    const messages = [{ role: 'system', content: sysParts.join('\n') }].concat(history);

    let fullReply = '';
    let hadError = false;
    try {
      const stream = provider.chatStream({
        key: key,
        model: session.model || DEFAULT_MODEL,
        messages: messages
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
          err('agy: ' + (ev.message || ev.code || 'Request failed.'));
        }
      }
    } catch (e) {
      hadError = true;
      err('agy: ' + ((e && e.message) || 'Stream failed.'));
    }

    if (fullReply) {
      if (!ephemeral) {
        session.messages.push({ role: 'assistant', content: fullReply });
      }
      fullReply.split(/\r?\n/).forEach(function (line) { out(line); });
    }

    return hadError ? 1 : 0;
  }

  function createSession(initialCwd, opts, fs) {
    const o = opts || {};
    const projectDir = o.project ? normalizeDir(o.project, initialCwd || '/', fs) : null;
    const cwd = projectDir || normalizeDir(initialCwd || '/', '/', fs) || '/';
    const allowedDirs = [cwd];
    (o.addDirs || []).forEach(function (d) {
      const norm = normalizeDir(d, cwd, fs);
      if (norm && allowedDirs.indexOf(norm) === -1) allowedDirs.push(norm);
    });
    const mode = VALID_MODES.indexOf(o.mode) !== -1 ? o.mode : 'plan';
    const effort = VALID_EFFORTS.indexOf(o.effort) !== -1 ? o.effort : 'medium';
    return {
      cwd: cwd,
      allowedDirs: allowedDirs,
      model: o.model || DEFAULT_MODEL,
      mode: mode,
      effort: effort,
      sandbox: Boolean(o.sandbox),
      dangerouslySkipPermissions: Boolean(o.dangerouslySkipPermissions),
      messages: [],
      usage: { inputTokens: 0, outputTokens: 0 }
    };
  }

  function printUsage(session, out) {
    const est = estimateTokens(session);
    out('Antigravity CLI usage:');
    out('  Model: ' + session.model);
    out('  Messages: ' + session.messages.length + ' (~' + est + ' context tokens)');
    out('  Reported input tokens: ' + session.usage.inputTokens);
    out('  Reported output tokens: ' + session.usage.outputTokens);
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
        out('Interactive Antigravity CLI (agy) slash commands:');
        out('  /help                Show this help');
        out('  /plan [task]         Switch to plan mode (optionally run task)');
        out('  /goal [objective]    Autonomous goal mode (optionally run objective)');
        out('  /grill-me [topic]    Interactive design interview mode');
        out('  /boost [task]        Deep research & verification mode');
        out('  /mode [name]         Show or set mode (plan, accept-edits, auto)');
        out('  /model [name]        Show or switch active model');
        out('  /effort [level]      Show or set effort (low, medium, high, xhigh)');
        out('  /cwd [dir]           Show or change working directory');
        out('  /add-dir <dir>       Allow file access in an extra directory');
        out('  /list-dirs           List directories agy may access');
        out('  /sandbox             Toggle sandbox flag');
        out('  /permissions         Show IAM & directory access summary');
        out('  /config, /settings   Show active session configuration');
        out('  /context             Show session context & token estimate');
        out('  /usage               Show token usage summary');
        out('  /compact             Compact conversation history');
        out('  /rewind, /undo       Step back one conversation turn');
        out('  /clear, /new         Clear session history');
        out('  /resume              Session persistence note');
        out('  /agents              Show active subagent threads');
        out('  /btw <question>      Ask a quick side question (does not alter history)');
        out('  /remote-control      Remote control note for browser shell');
        out('  /keybindings         Shortcut reference');
        out('  /learn               Capture reusable rules/skills note');
        out('  /login, /logout      Gemini API key status & setup info');
        out('  /antigravity-guide   Show Antigravity documentation link');
        out('  /exit, /quit         Exit interactive Antigravity CLI');
        return { exit: false, code: 0 };
      case '/plan':
        session.mode = 'plan';
        out('Switched to plan mode.');
        if (rest) {
          const code = await runAgyPrompt('[plan] ' + rest, session, deps, out, err);
          return { exit: false, code: code };
        }
        return { exit: false, code: 0 };
      case '/goal':
        session.mode = 'auto';
        out('Goal mode enabled (IAM, org policy, dir scope, and file locks remain enforced).');
        if (rest) {
          const code = await runAgyPrompt('[goal] ' + rest, session, deps, out, err);
          return { exit: false, code: code };
        }
        return { exit: false, code: 0 };
      case '/grill-me':
        out('Interview mode: clarify requirements before executing.');
        if (rest) {
          const code = await runAgyPrompt('[grill-me] ' + rest, session, deps, out, err);
          return { exit: false, code: code };
        }
        return { exit: false, code: 0 };
      case '/boost':
        session.effort = 'high';
        out('Boost mode enabled (effort: high).');
        if (rest) {
          const code = await runAgyPrompt('[boost] ' + rest, session, deps, out, err);
          return { exit: false, code: code };
        }
        return { exit: false, code: 0 };
      case '/mode': {
        if (!rest) {
          out('Current mode: ' + session.mode);
          return { exit: false, code: 0 };
        }
        const m = rest.toLowerCase();
        if (VALID_MODES.indexOf(m) === -1) {
          err('agy: invalid mode "' + rest + '". Valid modes: ' + VALID_MODES.join(', '));
          return { exit: false, code: 1 };
        }
        session.mode = m;
        out('Mode set to: ' + session.mode);
        return { exit: false, code: 0 };
      }
      case '/effort': {
        if (!rest) {
          out('Current effort: ' + session.effort);
          return { exit: false, code: 0 };
        }
        const ef = rest.toLowerCase();
        if (VALID_EFFORTS.indexOf(ef) === -1) {
          err('agy: invalid effort "' + rest + '". Valid levels: ' + VALID_EFFORTS.join(', '));
          return { exit: false, code: 1 };
        }
        session.effort = ef;
        out('Effort set to: ' + session.effort);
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
          err('agy: invalid directory: ' + rest);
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
          err('agy: cannot add directory — ' + access.reason);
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
      case '/sandbox':
        session.sandbox = !session.sandbox;
        out('Sandbox mode: ' + (session.sandbox ? 'ON' : 'OFF') + ' (browser shell sandbox is always active).');
        return { exit: false, code: 0 };
      case '/permissions':
        HELP_TOPICS.permissions.forEach(function (l) { out(l); });
        out('Allowed directories: ' + session.allowedDirs.join(', '));
        return { exit: false, code: 0 };
      case '/config':
      case '/settings':
        out('model=' + session.model);
        out('mode=' + session.mode);
        out('effort=' + session.effort);
        out('sandbox=' + session.sandbox);
        out('dangerouslySkipPermissions=' + session.dangerouslySkipPermissions);
        out('cwd=' + session.cwd);
        return { exit: false, code: 0 };
      case '/context':
        out('Model: ' + session.model);
        out('Mode: ' + session.mode + ' | Effort: ' + session.effort);
        out('CWD: ' + session.cwd);
        out('Allowed dirs: ' + session.allowedDirs.join(', '));
        out('Messages: ' + session.messages.length + ' (~' + estimateTokens(session) + ' tokens)');
        out('Sandbox: ' + (session.sandbox ? 'on' : 'off'));
        out('Skip permissions: ' + (session.dangerouslySkipPermissions ? 'on (IAM & lock checks still enforced)' : 'off'));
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
      case '/rewind':
      case '/undo': {
        if (session.messages.length === 0) {
          out('Nothing to rewind.');
          return { exit: false, code: 0 };
        }
        let removed = 0;
        if (session.messages.length > 0 && session.messages[session.messages.length - 1].role === 'assistant') {
          session.messages.pop();
          removed++;
        }
        if (session.messages.length > 0 && session.messages[session.messages.length - 1].role === 'user') {
          session.messages.pop();
          removed++;
        }
        out('Rewound ' + removed + ' message(s). Remaining: ' + session.messages.length);
        return { exit: false, code: 0 };
      }
      case '/clear':
      case '/new':
        session.messages = [];
        out('Session cleared.');
        return { exit: false, code: 0 };
      case '/resume':
        out('Persistent encrypted sessions are available in AI Connect.');
        return { exit: false, code: 0 };
      case '/agents':
        out('Active sessions: 1 (foreground interactive shell)');
        out('Background subagents: 0');
        return { exit: false, code: 0 };
      case '/btw': {
        if (!rest) {
          err('Usage: /btw <question>');
          return { exit: false, code: 1 };
        }
        const code = await runAgyPrompt(rest, session, deps, out, err, { ephemeral: true });
        return { exit: false, code: code };
      }
      case '/remote-control':
        out('Remote-control tunnels are not opened from the browser shell sandbox.');
        out('Docs: ' + DOCS_URL);
        return { exit: false, code: 0 };
      case '/keybindings':
        out('Shell shortcuts: Up/Down (history), Tab (completion), Ctrl+L (clear screen), /exit (quit agy).');
        return { exit: false, code: 0 };
      case '/learn':
        out('Use "agy init" to scaffold .antigravity/rules.md in your current writable directory.');
        return { exit: false, code: 0 };
      case '/login': {
        const kv = getMod(deps, 'keyVault', 'CarnSiAiKeyVault');
        let hasKey = false;
        try { hasKey = Boolean(kv && typeof kv.getKey === 'function' && kv.getKey(PROVIDER_ID)); } catch (_e) { hasKey = false; }
        if (hasKey) {
          out('Gemini API key is configured in the encrypted Key Vault.');
        } else {
          out('No Gemini API key found. Open Manager -> API Keys and add your key under "' + PROVIDER_ID + '".');
        }
        return { exit: false, code: 0 };
      }
      case '/logout':
        out('To sign out of Antigravity CLI, remove the "' + PROVIDER_ID + '" key in Manager -> API Keys.');
        return { exit: false, code: 0 };
      case '/antigravity-guide':
        out('Google Antigravity CLI docs: ' + DOCS_URL);
        return { exit: false, code: 0 };
      default:
        err('Unknown slash command: ' + cmd + '. Type /help for available commands.');
        return { exit: false, code: 1 };
    }
  }

  async function executeAgyCommand(args, runtime, deps, ctx) {
    const out = (ctx && ctx.out) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l); };
    const err = (ctx && ctx.err) || function (l) { if (runtime && runtime.printLine) runtime.printLine(l, 'is-err'); };
    const d = Object.assign({
      fs: runtime && runtime.fs,
      fetchFileText: runtime && runtime.fetchFileText,
      promptInteractive: deps && deps.promptInteractive,
      policy: deps && deps.policy,
      virtualFiles: deps && deps.virtualFiles,
      geminiProvider: deps && deps.geminiProvider,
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
        err('agy help: unknown topic "' + topic + '". Available: ' + Object.keys(HELP_TOPICS).join(', '));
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

    if (sub === 'usage') {
      printUsage(session, out);
      return 0;
    }

    if (sub === 'agentview') {
      out('Antigravity AgentView (carn.si shell):');
      out('  [foreground] cwd=' + session.cwd + ' mode=' + session.mode + ' model=' + session.model);
      out('  No background subagent threads running.');
      return 0;
    }

    if (sub === 'config') {
      const key = parsed.positionals[1];
      const val = parsed.positionals.slice(2).join(' ').trim();
      if (!key) {
        const res = await handleSlashCommand('/config', session, d, out, err);
        return res.code;
      }
      if (!val) {
        if (key === 'model') out(session.model);
        else if (key === 'mode') out(session.mode);
        else if (key === 'effort') out(session.effort);
        else if (key === 'sandbox') out(String(session.sandbox));
        else if (key === 'dangerouslySkipPermissions') out(String(session.dangerouslySkipPermissions));
        else {
          err('agy config: unknown key "' + key + '".');
          return 1;
        }
        return 0;
      }
      if (key === 'model') session.model = val;
      else if (key === 'mode') {
        if (VALID_MODES.indexOf(val.toLowerCase()) === -1) {
          err('agy config: invalid mode "' + val + '".');
          return 1;
        }
        session.mode = val.toLowerCase();
      } else if (key === 'effort') {
        if (VALID_EFFORTS.indexOf(val.toLowerCase()) === -1) {
          err('agy config: invalid effort "' + val + '".');
          return 1;
        }
        session.effort = val.toLowerCase();
      } else if (key === 'sandbox') session.sandbox = (val === 'true');
      else if (key === 'dangerouslySkipPermissions') session.dangerouslySkipPermissions = (val === 'true');
      else {
        err('agy config: unknown key "' + key + '".');
        return 1;
      }
      out(key + '=' + val);
      return 0;
    }

    if (sub === 'init') {
      const dest = (session.cwd === '/' ? '' : session.cwd) + '/.antigravity/rules.md';
      const access = await checkFileAccess(dest, {
        mode: 'write',
        cwd: session.cwd,
        allowedDirs: session.allowedDirs,
        fs: d.fs,
        policy: d.policy,
        virtualFiles: d.virtualFiles
      });
      if (!access.allowed) {
        err('agy init: ' + access.reason);
        return 1;
      }
      const template = '# Antigravity Workspace Rules\n\n- Follow repository conventions in ' + session.cwd + '.\n';
      if (access.storage === 'virtual') {
        const vf = getMod(d, 'virtualFiles', 'RCVirtualFiles');
        await vf.putFile(access.path, template, 'text/markdown; charset=utf-8');
        out('Initialized ' + access.path);
        return 0;
      }
      if (d.fs && typeof d.fs.writeFile === 'function') {
        const w = d.fs.writeFile(access.path, template, false);
        if (!w || !w.ok) {
          err('agy init: ' + ((w && w.error) || 'Write failed.'));
          return 1;
        }
        out('Initialized ' + access.path);
        return 0;
      }
      err('agy init: filesystem write unavailable.');
      return 1;
    }

    if (sub === 'mcp') {
      out('MCP configuration is managed via carn.si AI Connect tool policy and WebMCP manifests.');
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    if (sub === 'plugin') {
      out('Antigravity plugins and skills in carn.si are defined under .agents/skills/ (read-only in browser shell).');
      return 0;
    }

    if (sub === 'update') {
      out('Antigravity CLI (agy) in carn.si is updated alongside carn.si releases.');
      out('Docs: ' + DOCS_URL);
      return 0;
    }

    if (parsed.remoteControl) {
      out('Note: --remote-control tunnels are not opened from the browser shell sandbox.');
    }

    // Non-interactive prompt mode (-p / --prompt)
    if (parsed.prompt !== null) {
      return await runAgyPrompt(parsed.prompt, session, d, out, err);
    }

    // Interactive mode
    if (typeof d.promptInteractive !== 'function') {
      out('Google Antigravity CLI (carn.si shell) — type "agy help" for usage.');
      return 0;
    }

    out('Google Antigravity CLI (agy) — type /help for slash commands, /exit to quit.');
    out('CWD: ' + session.cwd + ' | Model: ' + session.model + ' | Mode: ' + session.mode + ' | Effort: ' + session.effort);
    if (parsed.dangerouslySkipPermissions) {
      out('Note: --dangerously-skip-permissions is on (IAM, org policy, dir scope, and file locks remain enforced).');
    }

    while (true) {
      const input = await d.promptInteractive('agy> ');
      if (input === null || input === undefined) break;
      const line = String(input).trim();
      if (!line) continue;
      if (line.startsWith('/')) {
        const res = await handleSlashCommand(line, session, d, out, err);
        if (res.exit) return res.code;
        continue;
      }
      await runAgyPrompt(line, session, d, out, err);
    }

    return 0;
  }

  return {
    DOCS_URL: DOCS_URL,
    PROVIDER_ID: PROVIDER_ID,
    DEFAULT_MODEL: DEFAULT_MODEL,
    HELP_TOPICS: HELP_TOPICS,
    parseFlags: parseFlags,
    isEntryLocked: isEntryLocked,
    checkFileAccess: checkFileAccess,
    extractAtReferences: extractAtReferences,
    formatCompletionScript: formatCompletionScript,
    createSession: createSession,
    handleSlashCommand: handleSlashCommand,
    executeAgyCommand: executeAgyCommand
  };
});
