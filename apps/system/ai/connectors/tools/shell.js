/* ==========================================================================
   apps/system/ai/connectors/tools/shell.js
   Browser tool adapter for the embedded Bash/CMD shell (CarnsiShellCommands).
   Runs strictly inside the browser virtual shell; never touches the host OS.
   Zero external dependencies. UMD: window.CarnSiAiToolsShell / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CarnSiAiToolsShell = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function createTools(deps) {
    const getShellExec = function () {
      if (deps && typeof deps.execCommand === 'function') return deps.execCommand;
      const cmds = (deps && deps.shellCommands) || (root && root.CarnsiShellCommands) || null;
      const fs = (deps && deps.shellFs) || (root && root.CarnsiShellFS) || null;
      if (cmds && typeof cmds.execute === 'function') {
        return function (command, opts) {
          return cmds.execute(command, fs, opts);
        };
      }
      return null;
    };

    return [
      {
        id: 'shell.exec',
        name: 'shell_exec',
        isWrite: true,
        description: 'Execute a command inside the embedded browser-only Bash/CMD shell.',
        parameters: {
          type: 'object',
          required: ['command'],
          properties: {
            command: { type: 'string', description: 'Shell command line to run in the browser virtual shell.' },
            shell: { type: 'string', enum: ['bash', 'cmd'], description: 'Shell dialect (default: bash).' }
          }
        },
        execute: async function (args, execCtx) {
          const command = String((args && args.command) || '').trim();
          if (!command) throw new Error('command is required.');
          const runner = getShellExec();
          if (!runner) {
            throw new Error('Embedded browser shell runtime is unavailable.');
          }
          const result = await runner(command, {
            shell: (args && args.shell) || 'bash',
            signal: execCtx && execCtx.signal
          });
          if (typeof result === 'string') {
            return { command: command, output: result, exitCode: 0 };
          }
          return {
            command: command,
            output: String((result && (result.output || result.stdout)) || ''),
            stderr: result && result.stderr ? String(result.stderr) : '',
            exitCode: (result && typeof result.exitCode === 'number') ? result.exitCode : 0
          };
        }
      }
    ];
  }

  return { createTools };
});
