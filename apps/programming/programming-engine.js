/* ==========================================================================
   apps/programming/programming-engine.js
   Pure, zero-dependency web development IDE engine for carn.si Programming.
   - Language detection & starter templates
   - Multi-line syntax highlighter tokenizer (HTML/CSS/JS/TS/JSX/JSON/SVG/XML/MD/YAML/SQL/SH)
   - Diagnostics & autocorrect (JS/TS, HTML/SVG/XML, CSS/SCSS/LESS, JSON/JSONC)
   - Cursor-boundary live autocorrect helper
   - Formatter, minifier, preview bundler, JS runner document builder, MD parser
   UMD: window.ProgrammingEngine / module.exports
   Zero DOM dependencies, no raw HTML injection, no dynamic code execution.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ProgrammingEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Language Registry & Detection
     ------------------------------------------------------------------------ */
  const LANGUAGES = Object.freeze({
    html: {
      id: 'html',
      label: 'HTML',
      mimeType: 'text/html; charset=utf-8',
      runnable: true,
      previewable: true,
      commentPrefix: '<!-- ',
      commentSuffix: ' -->',
      extensions: ['.html', '.htm']
    },
    css: {
      id: 'css',
      label: 'CSS',
      mimeType: 'text/css; charset=utf-8',
      runnable: true,
      previewable: true,
      commentPrefix: '/* ',
      commentSuffix: ' */',
      extensions: ['.css']
    },
    scss: {
      id: 'scss',
      label: 'SCSS',
      mimeType: 'text/x-scss; charset=utf-8',
      runnable: true,
      previewable: true,
      commentPrefix: '// ',
      commentSuffix: '',
      extensions: ['.scss', '.less']
    },
    js: {
      id: 'js',
      label: 'JavaScript',
      mimeType: 'text/javascript; charset=utf-8',
      runnable: true,
      previewable: false,
      commentPrefix: '// ',
      commentSuffix: '',
      extensions: ['.js', '.mjs', '.cjs']
    },
    jsx: {
      id: 'jsx',
      label: 'JSX',
      mimeType: 'text/jsx; charset=utf-8',
      runnable: true,
      previewable: false,
      commentPrefix: '// ',
      commentSuffix: '',
      extensions: ['.jsx']
    },
    ts: {
      id: 'ts',
      label: 'TypeScript',
      mimeType: 'text/typescript; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '// ',
      commentSuffix: '',
      extensions: ['.ts', '.tsx']
    },
    json: {
      id: 'json',
      label: 'JSON',
      mimeType: 'application/json; charset=utf-8',
      runnable: false,
      previewable: true,
      commentPrefix: '',
      commentSuffix: '',
      extensions: ['.json', '.jsonc', '.webmanifest']
    },
    svg: {
      id: 'svg',
      label: 'SVG',
      mimeType: 'image/svg+xml',
      runnable: true,
      previewable: true,
      commentPrefix: '<!-- ',
      commentSuffix: ' -->',
      extensions: ['.svg']
    },
    xml: {
      id: 'xml',
      label: 'XML',
      mimeType: 'application/xml; charset=utf-8',
      runnable: false,
      previewable: true,
      commentPrefix: '<!-- ',
      commentSuffix: ' -->',
      extensions: ['.xml']
    },
    md: {
      id: 'md',
      label: 'Markdown',
      mimeType: 'text/markdown; charset=utf-8',
      runnable: false,
      previewable: true,
      commentPrefix: '<!-- ',
      commentSuffix: ' -->',
      extensions: ['.md', '.markdown']
    },
    yaml: {
      id: 'yaml',
      label: 'YAML',
      mimeType: 'text/yaml; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '# ',
      commentSuffix: '',
      extensions: ['.yaml', '.yml']
    },
    sql: {
      id: 'sql',
      label: 'SQL',
      mimeType: 'application/sql; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '-- ',
      commentSuffix: '',
      extensions: ['.sql']
    },
    sh: {
      id: 'sh',
      label: 'Shell',
      mimeType: 'text/x-shellscript; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '# ',
      commentSuffix: '',
      extensions: ['.sh']
    },
    env: {
      id: 'env',
      label: 'Config',
      mimeType: 'text/plain; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '# ',
      commentSuffix: '',
      extensions: ['.env', '.gitignore']
    },
    txt: {
      id: 'txt',
      label: 'Plain Text',
      mimeType: 'text/plain; charset=utf-8',
      runnable: false,
      previewable: false,
      commentPrefix: '',
      commentSuffix: '',
      extensions: ['.txt']
    }
  });

  const EXT_TO_LANG = Object.create(null);
  Object.keys(LANGUAGES).forEach(function (id) {
    const lang = LANGUAGES[id];
    lang.extensions.forEach(function (ext) {
      EXT_TO_LANG[ext.toLowerCase()] = id;
    });
  });

  const WEB_DEV_EXT_RE = /\.(js|mjs|cjs|jsx|ts|tsx|html|htm|css|scss|less|json|jsonc|svg|xml|md|markdown|yaml|yml|sql|sh|txt|env|gitignore|webmanifest)$/i;

  function getLanguageById(id) {
    const key = String(id || '').toLowerCase();
    if (LANGUAGES[key]) return Object.assign({}, LANGUAGES[key]);
    return Object.assign({}, LANGUAGES.txt);
  }

  function listLanguages() {
    return Object.keys(LANGUAGES).map(function (id) {
      return Object.assign({}, LANGUAGES[id]);
    });
  }

  function detectLanguage(filename, content) {
    const name = String(filename || '').trim();
    const base = name.split('/').pop().toLowerCase();

    if (base === '.gitignore' || base === '.env' || base.startsWith('.env.')) {
      return getLanguageById('env');
    }

    const dotIdx = base.lastIndexOf('.');
    if (dotIdx >= 0) {
      const ext = base.slice(dotIdx);
      if (EXT_TO_LANG[ext]) {
        return getLanguageById(EXT_TO_LANG[ext]);
      }
    }

    const sample = String(content || '').trim();
    if (sample) {
      if (/^<!doctype\s+html/i.test(sample) || /^<html[\s>]/i.test(sample)) return getLanguageById('html');
      if (/^<svg[\s>]/i.test(sample)) return getLanguageById('svg');
      if (/^<\?xml[\s?]/i.test(sample)) return getLanguageById('xml');
      if (/^(\{|\[)[\s\S]*(\}|\])$/.test(sample)) {
        try {
          JSON.parse(sample);
          return getLanguageById('json');
        } catch (_e) { /* fall through */ }
      }
      if (/^#!\/(?:usr\/)?bin\/(?:env\s+)?(?:ba|z)?sh/m.test(sample)) return getLanguageById('sh');
    }

    return getLanguageById('txt');
  }

  function isWebDevFile(filename) {
    const base = String(filename || '').split('/').pop().toLowerCase();
    if (!base) return false;
    if (base === '.gitignore' || base === '.env' || base.startsWith('.env.')) return true;
    return WEB_DEV_EXT_RE.test(base);
  }

  /* ------------------------------------------------------------------------
     Starter Templates
     ------------------------------------------------------------------------ */
  const STARTER_TEMPLATES = Object.freeze({
    html: {
      filename: 'index.html',
      label: 'HTML5 Page',
      content: [
        '<!DOCTYPE html>',
        '<html lang="en">',
        '<head>',
        '  <meta charset="UTF-8" />',
        '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
        '  <title>My Web App</title>',
        '  <link rel="stylesheet" href="style.css" />',
        '</head>',
        '<body>',
        '  <main class="card">',
        '    <h1>Hello from Programming IDE</h1>',
        '    <p>Edit HTML, CSS, and JavaScript side by side, then click Run.</p>',
        '    <button id="hello-btn" type="button">Click me</button>',
        '    <p id="output" class="output"></p>',
        '  </main>',
        '  <script src="script.js"></script>',
        '</body>',
        '</html>',
        ''
      ].join('\n')
    },
    css: {
      filename: 'style.css',
      label: 'Stylesheet (CSS)',
      content: [
        ':root {',
        '  --bg: #0f172a;',
        '  --surface: #1e293b;',
        '  --text: #e2e8f0;',
        '  --accent: #38bdf8;',
        '}',
        '',
        '* {',
        '  box-sizing: border-box;',
        '}',
        '',
        'body {',
        '  margin: 0;',
        '  min-height: 100vh;',
        '  display: grid;',
        '  place-items: center;',
        '  background: var(--bg);',
        '  color: var(--text);',
        '  font-family: system-ui, -apple-system, sans-serif;',
        '}',
        '',
        '.card {',
        '  max-width: 480px;',
        '  padding: 2rem;',
        '  border-radius: 12px;',
        '  background: var(--surface);',
        '  border: 1px solid #334155;',
        '  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35);',
        '}',
        '',
        'button {',
        '  margin-top: 1rem;',
        '  padding: 0.6rem 1.2rem;',
        '  border: none;',
        '  border-radius: 8px;',
        '  background: var(--accent);',
        '  color: #0f172a;',
        '  font-weight: 600;',
        '  cursor: pointer;',
        '}',
        '',
        '.output {',
        '  margin-top: 1rem;',
        '  color: var(--accent);',
        '  font-family: monospace;',
        '}',
        ''
      ].join('\n')
    },
    js: {
      filename: 'script.js',
      label: 'JavaScript Module',
      content: [
        '// Interactive JavaScript starter',
        'const btn = document.getElementById(\'hello-btn\');',
        'const output = document.getElementById(\'output\');',
        'let count = 0;',
        '',
        'function greet(times) {',
        '  const message = `Clicked ${times} time${times === 1 ? \'\' : \'s\'}!`;',
        '  console.log(message);',
        '  return message;',
        '}',
        '',
        'if (btn && output) {',
        '  btn.addEventListener(\'click\', function () {',
        '    count += 1;',
        '    output.textContent = greet(count);',
        '  });',
        '} else {',
        '  console.log(\'Standalone JS run:\', greet(1));',
        '}',
        ''
      ].join('\n')
    },
    json: {
      filename: 'package.json',
      label: 'JSON Document',
      content: JSON.stringify({
        name: 'my-web-project',
        version: '1.0.0',
        description: 'Built in carn.si Programming IDE',
        scripts: {
          start: 'open index.html'
        },
        keywords: ['html', 'css', 'javascript']
      }, null, 2) + '\n'
    },
    svg: {
      filename: 'icon.svg',
      label: 'Vector Graphic (SVG)',
      content: [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">',
        '  <rect x="8" y="8" width="112" height="112" rx="18" fill="#0f172a" stroke="#38bdf8" stroke-width="4" />',
        '  <polyline points="46,44 26,64 46,84" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />',
        '  <polyline points="82,44 102,64 82,84" fill="none" stroke="#34d399" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />',
        '  <line x1="72" y1="36" x2="56" y2="92" stroke="#facc15" stroke-width="6" stroke-linecap="round" />',
        '</svg>',
        ''
      ].join('\n')
    },
    md: {
      filename: 'README.md',
      label: 'Markdown README',
      content: [
        '# My Web Project',
        '',
        'Created inside the **carn.si Programming IDE**.',
        '',
        '## Features',
        '',
        '- Live HTML, CSS, and JS preview',
        '- Syntax highlighting & autocorrect',
        '- Saved inside the virtual `/data/` Files system',
        '',
        '```js',
        'console.log("Hello, world!");',
        '```',
        ''
      ].join('\n')
    }
  });

  function getWebProjectBundle() {
    return [
      { filename: 'index.html', content: STARTER_TEMPLATES.html.content },
      { filename: 'style.css', content: STARTER_TEMPLATES.css.content },
      { filename: 'script.js', content: STARTER_TEMPLATES.js.content }
    ];
  }

  /* ------------------------------------------------------------------------
     2. Syntax Highlighter Tokenizer
     ------------------------------------------------------------------------ */
  const JS_KEYWORDS = new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
    'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
    'finally', 'for', 'from', 'function', 'if', 'implements', 'import', 'in',
    'instanceof', 'interface', 'let', 'new', 'of', 'package', 'private',
    'protected', 'public', 'return', 'static', 'super', 'switch', 'this',
    'throw', 'try', 'type', 'typeof', 'var', 'void', 'while', 'with', 'yield',
    'as', 'declare', 'namespace', 'readonly', 'abstract', 'keyof', 'satisfies'
  ]);

  const JS_BOOLEANS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

  const JS_BUILTINS = new Set([
    'console', 'document', 'window', 'globalThis', 'Math', 'JSON', 'Object',
    'Array', 'String', 'Number', 'Boolean', 'Symbol', 'Map', 'Set', 'WeakMap',
    'WeakSet', 'Promise', 'Date', 'RegExp', 'Error', 'TypeError', 'SyntaxError',
    'fetch', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval',
    'requestAnimationFrame', 'URL', 'URLSearchParams', 'Blob', 'File',
    'FormData', 'Headers', 'Request', 'Response', 'Event', 'CustomEvent',
    'localStorage', 'sessionStorage', 'navigator', 'location', 'history',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent',
    'decodeURIComponent', 'BigInt', 'Uint8Array', 'ArrayBuffer', 'Proxy',
    'Reflect', 'Intl', 'module', 'exports', 'require'
  ]);

  const SQL_KEYWORDS = new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
    'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'JOIN', 'INNER',
    'LEFT', 'RIGHT', 'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS',
    'IN', 'LIKE', 'ORDER', 'BY', 'ASC', 'DESC', 'GROUP', 'HAVING', 'LIMIT',
    'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE',
    'END', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'UNIQUE', 'DEFAULT',
    'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'CAST', 'TRUE', 'FALSE',
    'BEGIN', 'COMMIT', 'ROLLBACK', 'WITH', 'EXISTS', 'BETWEEN'
  ]);

  const SH_KEYWORDS = new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done',
    'case', 'esac', 'in', 'function', 'return', 'exit', 'export', 'local',
    'readonly', 'unset', 'shift', 'source', 'eval', 'exec', 'echo', 'printf',
    'cd', 'pwd', 'ls', 'cat', 'grep', 'sed', 'awk', 'find', 'mkdir', 'rm',
    'cp', 'mv', 'chmod', 'chown', 'curl', 'git', 'node', 'npm', 'npx', 'python3'
  ]);

  function pushToken(tokens, type, value) {
    if (!value) return;
    if (tokens.length > 0 && tokens[tokens.length - 1].type === type) {
      tokens[tokens.length - 1].value += value;
    } else {
      tokens.push({ type: type, value: value });
    }
  }

  function tokenizeJsSegment(line, state) {
    const tokens = [];
    const len = line.length;
    let i = 0;

    while (i < len) {
      if (state.inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        state.inBlockComment = false;
        continue;
      }

      if (state.inTemplate) {
        let j = i;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) {
            j += 2;
            continue;
          }
          if (line[j] === '`') {
            j += 1;
            state.inTemplate = false;
            break;
          }
          j += 1;
        }
        pushToken(tokens, 'string', line.slice(i, j));
        i = j;
        continue;
      }

      const ch = line[i];
      const next = i + 1 < len ? line[i + 1] : '';

      // Whitespace
      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < len && /\s/.test(line[j])) j++;
        pushToken(tokens, 'plain', line.slice(i, j));
        i = j;
        continue;
      }

      // Single-line comment
      if (ch === '/' && next === '/') {
        pushToken(tokens, 'comment', line.slice(i));
        return tokens;
      }

      // Block comment
      if (ch === '/' && next === '*') {
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          state.inBlockComment = true;
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }

      // Strings
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) {
            j += 2;
            continue;
          }
          if (line[j] === ch) {
            j += 1;
            break;
          }
          j += 1;
        }
        pushToken(tokens, 'string', line.slice(i, j));
        i = j;
        continue;
      }

      // Template literals
      if (ch === '`') {
        let j = i + 1;
        let closed = false;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) {
            j += 2;
            continue;
          }
          if (line[j] === '`') {
            j += 1;
            closed = true;
            break;
          }
          j += 1;
        }
        pushToken(tokens, 'string', line.slice(i, j));
        if (!closed) state.inTemplate = true;
        i = j;
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next))) {
        const numMatch = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?n?)/.exec(line.slice(i));
        if (numMatch) {
          pushToken(tokens, 'number', numMatch[0]);
          i += numMatch[0].length;
          continue;
        }
      }

      // Identifiers / keywords
      if (/[a-zA-Z_$]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_$]/.test(line[j])) j++;
        const word = line.slice(i, j);
        // Peek ahead past whitespace for '(' to highlight calls/declarations
        let k = j;
        while (k < len && (line[k] === ' ' || line[k] === '\t')) k++;
        if (JS_KEYWORDS.has(word)) {
          pushToken(tokens, 'keyword', word);
        } else if (JS_BOOLEANS.has(word)) {
          pushToken(tokens, 'boolean', word);
        } else if (JS_BUILTINS.has(word)) {
          pushToken(tokens, 'builtin', word);
        } else if (k < len && line[k] === '(') {
          pushToken(tokens, 'function', word);
        } else {
          pushToken(tokens, 'plain', word);
        }
        i = j;
        continue;
      }

      // Operators
      if (/[+\-*/%=<>!&|^~?:]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[+\-*/%=<>!&|^~?:]/.test(line[j]) && j - i < 3) j++;
        pushToken(tokens, 'operator', line.slice(i, j));
        i = j;
        continue;
      }

      // Punctuation
      if (/[()[\]{},;.]/.test(ch)) {
        pushToken(tokens, 'punctuation', ch);
        i += 1;
        continue;
      }

      pushToken(tokens, 'plain', ch);
      i += 1;
    }
    return tokens;
  }

  function tokenizeCssLine(line, state) {
    const tokens = [];
    const len = line.length;
    let i = 0;

    while (i < len) {
      if (state.inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        state.inBlockComment = false;
        continue;
      }

      const ch = line[i];
      const next = i + 1 < len ? line[i + 1] : '';

      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < len && /\s/.test(line[j])) j++;
        pushToken(tokens, 'plain', line.slice(i, j));
        i = j;
        continue;
      }

      if (ch === '/' && next === '*') {
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          state.inBlockComment = true;
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }

      if (ch === '/' && next === '/') {
        pushToken(tokens, 'comment', line.slice(i));
        return tokens;
      }

      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) { j += 2; continue; }
          if (line[j] === ch) { j += 1; break; }
          j += 1;
        }
        pushToken(tokens, 'string', line.slice(i, j));
        i = j;
        continue;
      }

      if (ch === '@') {
        const m = /^@[a-zA-Z-]+/.exec(line.slice(i));
        if (m) {
          pushToken(tokens, 'keyword', m[0]);
          i += m[0].length;
          continue;
        }
      }

      if (ch === '{') {
        state.cssInRule = true;
        pushToken(tokens, 'punctuation', ch);
        i += 1;
        continue;
      }
      if (ch === '}') {
        state.cssInRule = false;
        pushToken(tokens, 'punctuation', ch);
        i += 1;
        continue;
      }

      // Hex colors
      if (ch === '#') {
        const hexMatch = /^#[0-9a-fA-F]{3,8}\b/.exec(line.slice(i));
        if (hexMatch && state.cssInRule) {
          pushToken(tokens, 'number', hexMatch[0]);
          i += hexMatch[0].length;
          continue;
        }
        if (!state.cssInRule) {
          const selMatch = /^#[a-zA-Z0-9_-]+/.exec(line.slice(i));
          if (selMatch) {
            pushToken(tokens, 'selector', selMatch[0]);
            i += selMatch[0].length;
            continue;
          }
        }
      }

      // Numbers + CSS units
      if (state.cssInRule && (/[0-9]/.test(ch) || (ch === '-' && /[0-9.]/.test(next)) || (ch === '.' && /[0-9]/.test(next)))) {
        const numMatch = /^-?\d*(?:\.\d+)?(?:px|rem|em|vh|vw|vmin|vmax|ch|ex|s|ms|deg|rad|turn|fr|%)?/.exec(line.slice(i));
        if (numMatch && numMatch[0]) {
          pushToken(tokens, 'number', numMatch[0]);
          i += numMatch[0].length;
          continue;
        }
      }

      // Property or selector or value
      if (/[a-zA-Z_.$:\-*]/.test(ch)) {
        if (!state.cssInRule) {
          let j = i + 1;
          while (j < len && !/[\s{,/*]/.test(line[j])) j++;
          pushToken(tokens, 'selector', line.slice(i, j));
          i = j;
          continue;
        }
        const wordMatch = /^--?[a-zA-Z0-9_-]+|^[a-zA-Z][a-zA-Z0-9_-]*/.exec(line.slice(i));
        if (wordMatch) {
          const word = wordMatch[0];
          const after = line.slice(i + word.length);
          if (/^\s*:/.test(after) && line.indexOf(';', i) === -1 || /^\s*:/.test(after) && !state.cssInValue) {
            pushToken(tokens, 'property', word);
          } else if (after.startsWith('(')) {
            pushToken(tokens, 'function', word);
          } else {
            pushToken(tokens, 'plain', word);
          }
          i += word.length;
          continue;
        }
      }

      if (ch === ':') {
        state.cssInValue = true;
        pushToken(tokens, 'punctuation', ch);
        i += 1;
        continue;
      }
      if (ch === ';') {
        state.cssInValue = false;
        pushToken(tokens, 'punctuation', ch);
        i += 1;
        continue;
      }

      pushToken(tokens, /[(),]/.test(ch) ? 'punctuation' : 'plain', ch);
      i += 1;
    }

    return tokens;
  }

  function tokenizeTagAttributes(str) {
    const tokens = [];
    const len = str.length;
    let i = 0;

    while (i < len) {
      if (/\s/.test(str[i])) {
        let j = i + 1;
        while (j < len && /\s/.test(str[j])) j++;
        pushToken(tokens, 'plain', str.slice(i, j));
        i = j;
        continue;
      }
      if (str[i] === '=') {
        pushToken(tokens, 'punctuation', '=');
        i += 1;
        continue;
      }
      if (str[i] === '"' || str[i] === "'") {
        const q = str[i];
        let j = i + 1;
        while (j < len && str[j] !== q) j++;
        if (j < len) j += 1;
        pushToken(tokens, 'attr-value', str.slice(i, j));
        i = j;
        continue;
      }
      const attrMatch = /^[a-zA-Z_:][a-zA-Z0-9_.:-]*/.exec(str.slice(i));
      if (attrMatch) {
        pushToken(tokens, 'attr-name', attrMatch[0]);
        i += attrMatch[0].length;
        continue;
      }
      pushToken(tokens, 'plain', str[i]);
      i += 1;
    }
    return tokens;
  }

  function tokenizeHtmlLine(line, state) {
    const tokens = [];
    const len = line.length;
    let i = 0;

    while (i < len) {
      if (state.inHtmlComment) {
        const end = line.indexOf('-->', i);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 3));
        i = end + 3;
        state.inHtmlComment = false;
        continue;
      }

      if (state.embeddedLang === 'css') {
        const closeIdx = line.toLowerCase().indexOf('</style', i);
        if (closeIdx === -1) {
          tokens.push.apply(tokens, tokenizeCssLine(line.slice(i), state));
          return tokens;
        }
        if (closeIdx > i) {
          tokens.push.apply(tokens, tokenizeCssLine(line.slice(i, closeIdx), state));
        }
        state.embeddedLang = null;
        state.cssInRule = false;
        state.cssInValue = false;
        i = closeIdx;
        continue;
      }

      if (state.embeddedLang === 'js') {
        const closeIdx = line.toLowerCase().indexOf('</script', i);
        if (closeIdx === -1) {
          tokens.push.apply(tokens, tokenizeJsSegment(line.slice(i), state));
          return tokens;
        }
        if (closeIdx > i) {
          tokens.push.apply(tokens, tokenizeJsSegment(line.slice(i, closeIdx), state));
        }
        state.embeddedLang = null;
        i = closeIdx;
        continue;
      }

      const lt = line.indexOf('<', i);
      if (lt === -1) {
        pushToken(tokens, 'plain', line.slice(i));
        return tokens;
      }
      if (lt > i) {
        pushToken(tokens, 'plain', line.slice(i, lt));
      }

      // HTML comment
      if (line.startsWith('<!--', lt)) {
        const end = line.indexOf('-->', lt + 4);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(lt));
          state.inHtmlComment = true;
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(lt, end + 3));
        i = end + 3;
        continue;
      }

      // Doctype / PI
      if (line.startsWith('<!', lt) || line.startsWith('<?', lt)) {
        const gt = line.indexOf('>', lt + 2);
        const end = gt === -1 ? len : gt + 1;
        pushToken(tokens, 'keyword', line.slice(lt, end));
        i = end;
        continue;
      }

      // Opening / closing tag
      const tagMatch = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(line.slice(lt));
      if (!tagMatch) {
        pushToken(tokens, 'plain', '<');
        i = lt + 1;
        continue;
      }

      const isClose = tagMatch[1] === '/';
      const tagName = tagMatch[2];
      const tagLower = tagName.toLowerCase();
      pushToken(tokens, 'punctuation', '<' + tagMatch[1]);
      pushToken(tokens, 'tag', tagName);

      let cursor = lt + tagMatch[0].length;
      const gt = findTagEnd(line, cursor);
      if (gt === -1) {
        const attrTokens = tokenizeTagAttributes(line.slice(cursor));
        tokens.push.apply(tokens, attrTokens);
        return tokens;
      }

      let rawAttrs = line.slice(cursor, gt);
      let selfClose = false;
      if (rawAttrs.endsWith('/')) {
        selfClose = true;
        rawAttrs = rawAttrs.slice(0, -1);
      }
      if (rawAttrs) {
        tokens.push.apply(tokens, tokenizeTagAttributes(rawAttrs));
      }
      pushToken(tokens, 'punctuation', selfClose ? '/>' : '>');
      i = gt + 1;

      if (!isClose && !selfClose) {
        if (tagLower === 'style') {
          state.embeddedLang = 'css';
          state.cssInRule = false;
          state.cssInValue = false;
        } else if (tagLower === 'script') {
          state.embeddedLang = 'js';
        }
      }
    }

    return tokens;
  }

  function findTagEnd(line, start) {
    let quote = null;
    for (let i = start; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '>') return i;
    }
    return -1;
  }

  function tokenizeJsonLine(line, state) {
    const tokens = [];
    const len = line.length;
    let i = 0;

    while (i < len) {
      if (state.inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        state.inBlockComment = false;
        continue;
      }

      const ch = line[i];
      const next = i + 1 < len ? line[i + 1] : '';

      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < len && /\s/.test(line[j])) j++;
        pushToken(tokens, 'plain', line.slice(i, j));
        i = j;
        continue;
      }

      if (ch === '/' && next === '/') {
        pushToken(tokens, 'comment', line.slice(i));
        return tokens;
      }
      if (ch === '/' && next === '*') {
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          pushToken(tokens, 'comment', line.slice(i));
          state.inBlockComment = true;
          return tokens;
        }
        pushToken(tokens, 'comment', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }

      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\' && j + 1 < len) { j += 2; continue; }
          if (line[j] === ch) { j += 1; break; }
          j += 1;
        }
        const tokenStr = line.slice(i, j);
        const isKey = /^\s*:/.test(line.slice(j));
        pushToken(tokens, isKey ? 'property' : 'string', tokenStr);
        i = j;
        continue;
      }

      if (/[0-9-]/.test(ch)) {
        const m = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
        if (m) {
          pushToken(tokens, 'number', m[0]);
          i += m[0].length;
          continue;
        }
      }

      const kw = /^(?:true|false|null)\b/.exec(line.slice(i));
      if (kw) {
        pushToken(tokens, 'boolean', kw[0]);
        i += kw[0].length;
        continue;
      }

      pushToken(tokens, /[{}[\],:]/.test(ch) ? 'punctuation' : 'plain', ch);
      i += 1;
    }

    return tokens;
  }

  function tokenizeMarkdownLine(line, state) {
    const tokens = [];
    const trimmed = line.trimStart();

    if (/^```/.test(trimmed)) {
      state.inMdFence = !state.inMdFence;
      pushToken(tokens, 'keyword', line);
      return tokens;
    }

    if (state.inMdFence) {
      pushToken(tokens, 'string', line);
      return tokens;
    }

    if (/^#{1,6}\s/.test(trimmed)) {
      pushToken(tokens, 'heading', line);
      return tokens;
    }

    if (/^>\s?/.test(trimmed)) {
      pushToken(tokens, 'comment', line);
      return tokens;
    }

    if (/^[-*+]\s/.test(trimmed) || /^\d+\.\s/.test(trimmed)) {
      const m = /^(\s*(?:[-*+]|\d+\.)\s)(.*)$/.exec(line);
      if (m) {
        pushToken(tokens, 'keyword', m[1]);
        pushToken(tokens, 'plain', m[2]);
        return tokens;
      }
    }

    // Inline code & links
    let rest = line;
    while (rest.length > 0) {
      const match = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/.exec(rest);
      if (!match) {
        pushToken(tokens, 'plain', rest);
        break;
      }
      if (match.index > 0) {
        pushToken(tokens, 'plain', rest.slice(0, match.index));
      }
      const seg = match[0];
      if (seg.startsWith('`')) pushToken(tokens, 'string', seg);
      else if (seg.startsWith('**')) pushToken(tokens, 'keyword', seg);
      else pushToken(tokens, 'function', seg);
      rest = rest.slice(match.index + seg.length);
    }

    return tokens;
  }

  function tokenizeYamlLine(line) {
    const tokens = [];
    if (/^\s*#/.test(line)) {
      pushToken(tokens, 'comment', line);
      return tokens;
    }
    const kv = /^(\s*(?:-\s+)?)([a-zA-Z0-9_.-]+)(\s*:\s*)(.*)$/.exec(line);
    if (kv) {
      pushToken(tokens, 'plain', kv[1]);
      pushToken(tokens, 'property', kv[2]);
      pushToken(tokens, 'punctuation', kv[3]);
      const val = kv[4];
      if (/^(?:true|false|null|~)$/i.test(val.trim())) {
        pushToken(tokens, 'boolean', val);
      } else if (/^-?\d+(?:\.\d+)?$/.test(val.trim())) {
        pushToken(tokens, 'number', val);
      } else if (/^["'].*["']$/.test(val.trim())) {
        pushToken(tokens, 'string', val);
      } else {
        pushToken(tokens, 'plain', val);
      }
      return tokens;
    }
    pushToken(tokens, 'plain', line);
    return tokens;
  }

  function tokenizeSqlLine(line) {
    const tokens = [];
    let i = 0;
    const len = line.length;
    while (i < len) {
      if (line.startsWith('--', i)) {
        pushToken(tokens, 'comment', line.slice(i));
        return tokens;
      }
      const ch = line[i];
      if (ch === "'" || ch === '"') {
        let j = i + 1;
        while (j < len && line[j] !== ch) j++;
        if (j < len) j += 1;
        pushToken(tokens, 'string', line.slice(i, j));
        i = j;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        const m = /^\d+(?:\.\d+)?/.exec(line.slice(i));
        pushToken(tokens, 'number', m[0]);
        i += m[0].length;
        continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_]/.test(line[j])) j++;
        const word = line.slice(i, j);
        pushToken(tokens, SQL_KEYWORDS.has(word.toUpperCase()) ? 'keyword' : 'plain', word);
        i = j;
        continue;
      }
      pushToken(tokens, /[(),;.]/.test(ch) ? 'punctuation' : /[=<>!+\-*/]/.test(ch) ? 'operator' : 'plain', ch);
      i += 1;
    }
    return tokens;
  }

  function tokenizeShellLine(line) {
    const tokens = [];
    if (/^\s*#/.test(line)) {
      pushToken(tokens, 'comment', line);
      return tokens;
    }
    let i = 0;
    const len = line.length;
    while (i < len) {
      const ch = line[i];
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < len) {
          if (line[j] === '\\' && ch === '"' && j + 1 < len) { j += 2; continue; }
          if (line[j] === ch) { j += 1; break; }
          j += 1;
        }
        pushToken(tokens, 'string', line.slice(i, j));
        i = j;
        continue;
      }
      if (ch === '$') {
        const m = /^\$(?:\{[^}]+\}|[a-zA-Z0-9_@#?*]+)/.exec(line.slice(i));
        if (m) {
          pushToken(tokens, 'builtin', m[0]);
          i += m[0].length;
          continue;
        }
      }
      if (/[a-zA-Z_]/.test(ch)) {
        let j = i + 1;
        while (j < len && /[a-zA-Z0-9_-]/.test(line[j])) j++;
        const word = line.slice(i, j);
        pushToken(tokens, SH_KEYWORDS.has(word) ? 'keyword' : 'plain', word);
        i = j;
        continue;
      }
      pushToken(tokens, 'plain', ch);
      i += 1;
    }
    return tokens;
  }

  function createHighlightState() {
    return {
      inBlockComment: false,
      inHtmlComment: false,
      inTemplate: false,
      inMdFence: false,
      embeddedLang: null,
      cssInRule: false,
      cssInValue: false
    };
  }

  function tokenizeLine(line, lang, state) {
    const s = state || createHighlightState();
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();
    const text = String(line || '');

    if (id === 'html' || id === 'svg' || id === 'xml') return tokenizeHtmlLine(text, s);
    if (id === 'css' || id === 'scss') return tokenizeCssLine(text, s);
    if (id === 'js' || id === 'jsx' || id === 'ts') return tokenizeJsSegment(text, s);
    if (id === 'json') return tokenizeJsonLine(text, s);
    if (id === 'md') return tokenizeMarkdownLine(text, s);
    if (id === 'yaml' || id === 'env') return tokenizeYamlLine(text);
    if (id === 'sql') return tokenizeSqlLine(text);
    if (id === 'sh') return tokenizeShellLine(text);

    return text ? [{ type: 'plain', value: text }] : [];
  }

  function tokenize(code, lang) {
    const lines = String(code || '').replace(/\r\n/g, '\n').split('\n');
    const state = createHighlightState();
    return lines.map(function (line) {
      return tokenizeLine(line, lang, state);
    });
  }

  /* ------------------------------------------------------------------------
     3. Diagnostics & Autocorrect Dictionaries
     ------------------------------------------------------------------------ */
  const JS_TYPOS = Object.freeze({
    fucntion: 'function',
    funtion: 'function',
    functoin: 'function',
    fnction: 'function',
    cosnt: 'const',
    conts: 'const',
    retunr: 'return',
    retrun: 'return',
    reutrn: 'return',
    documnet: 'document',
    doucment: 'document',
    widnow: 'window',
    windwo: 'window',
    consol: 'console',
    conosle: 'console',
    cosnole: 'console',
    undefiend: 'undefined',
    undfined: 'undefined',
    ture: 'true',
    flase: 'false',
    lenght: 'length',
    legnth: 'length',
    eylse: 'else',
    esle: 'else',
    improt: 'import',
    exprot: 'export',
    asycn: 'async',
    awiat: 'await',
    addEventListner: 'addEventListener',
    getElementByID: 'getElementById',
    querySelctor: 'querySelector',
    querySelctorAll: 'querySelectorAll',
    forEch: 'forEach',
    toStrng: 'toString',
    promsie: 'Promise',
    catc: 'catch'
  });

  const HTML_TAG_TYPOS = Object.freeze({
    dvi: 'div',
    sapn: 'span',
    scrpit: 'script',
    scirpt: 'script',
    stlye: 'style',
    sytle: 'style',
    buton: 'button',
    botton: 'button',
    inptu: 'input',
    ipnut: 'input',
    heda: 'head',
    bdoy: 'body',
    bdy: 'body',
    sectoin: 'section',
    headder: 'header',
    fotter: 'footer',
    foter: 'footer',
    artcile: 'article',
    tabel: 'table',
    formm: 'form',
    labe: 'label',
    hmtl: 'html',
    tite: 'title',
    tiile: 'title'
  });

  const HTML_ATTR_TYPOS = Object.freeze({
    calss: 'class',
    clss: 'class',
    herf: 'href',
    syle: 'style',
    stlye: 'style',
    widht: 'width',
    heigth: 'height',
    hieght: 'height',
    palceholder: 'placeholder',
    placehoder: 'placeholder',
    tpye: 'type',
    vlue: 'value',
    vlaue: 'value',
    srcc: 'src',
    tiitle: 'title',
    nmae: 'name',
    disbled: 'disabled',
    onlcick: 'onclick',
    tabindx: 'tabindex',
    ariallabel: 'aria-label'
  });

  const HTML_VOID_TAGS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr'
  ]);

  const CSS_TYPOS = Object.freeze({
    bakcground: 'background',
    backgorund: 'background',
    backgroud: 'background',
    'bakcground-color': 'background-color',
    'backgorund-color': 'background-color',
    colro: 'color',
    colour: 'color',
    dispaly: 'display',
    disply: 'display',
    widht: 'width',
    heigth: 'height',
    hieght: 'height',
    margni: 'margin',
    maring: 'margin',
    paddign: 'padding',
    pading: 'padding',
    positon: 'position',
    postion: 'position',
    boder: 'border',
    bordre: 'border',
    'boder-radius': 'border-radius',
    opactiy: 'opacity',
    opacty: 'opacity',
    trasnform: 'transform',
    tranform: 'transform',
    transtion: 'transition',
    'text-algin': 'text-align',
    'font-wieght': 'font-weight',
    'font-famiy': 'font-family',
    'font-siz': 'font-size',
    'z-indx': 'z-index',
    'flex-direciton': 'flex-direction',
    'justify-cotnent': 'justify-content',
    'align-itmes': 'align-items',
    overlfow: 'overflow',
    curosr: 'cursor',
    'box-shado': 'box-shadow',
    'box-sizng': 'box-sizing'
  });

  const STANDARD_CSS_PROPS = [
    'accent-color', 'align-content', 'align-items', 'align-self', 'animation',
    'animation-delay', 'animation-duration', 'animation-fill-mode', 'appearance',
    'aspect-ratio', 'backdrop-filter', 'background', 'background-clip',
    'background-color', 'background-image', 'background-position',
    'background-repeat', 'background-size', 'border', 'border-bottom',
    'border-collapse', 'border-color', 'border-left', 'border-radius',
    'border-right', 'border-spacing', 'border-style', 'border-top',
    'border-width', 'bottom', 'box-shadow', 'box-sizing', 'caret-color',
    'clear', 'clip-path', 'color', 'color-scheme', 'column-gap', 'columns',
    'content', 'cursor', 'direction', 'display', 'fill', 'filter', 'flex',
    'flex-basis', 'flex-direction', 'flex-grow', 'flex-shrink', 'flex-wrap',
    'float', 'font', 'font-family', 'font-size', 'font-style', 'font-variant',
    'font-weight', 'gap', 'grid', 'grid-area', 'grid-auto-flow', 'grid-column',
    'grid-row', 'grid-template', 'grid-template-areas', 'grid-template-columns',
    'grid-template-rows', 'height', 'inset', 'isolation', 'justify-content',
    'justify-items', 'justify-self', 'left', 'letter-spacing', 'line-height',
    'list-style', 'list-style-type', 'margin', 'margin-bottom', 'margin-left',
    'margin-right', 'margin-top', 'max-height', 'max-width', 'min-height',
    'min-width', 'mix-blend-mode', 'object-fit', 'object-position', 'opacity',
    'order', 'outline', 'outline-offset', 'overflow', 'overflow-wrap',
    'overflow-x', 'overflow-y', 'padding', 'padding-bottom', 'padding-left',
    'padding-right', 'padding-top', 'place-items', 'place-self',
    'pointer-events', 'position', 'resize', 'right', 'rotate', 'row-gap',
    'scale', 'scroll-behavior', 'stroke', 'stroke-width', 'tab-size',
    'table-layout', 'text-align', 'text-decoration', 'text-indent',
    'text-overflow', 'text-shadow', 'text-transform', 'top', 'touch-action',
    'transform', 'transform-origin', 'transition', 'transition-duration',
    'transition-property', 'translate', 'user-select', 'vertical-align',
    'visibility', 'white-space', 'width', 'will-change', 'word-break',
    'word-spacing', 'writing-mode', 'z-index'
  ];
  const CSS_PROP_SET = new Set(STANDARD_CSS_PROPS);

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (Math.abs(m - n) > 2) return 99;
    const dp = new Array(n + 1);
    for (let j = 0; j <= n; j++) dp[j] = j;
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const temp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = temp;
      }
    }
    return dp[n];
  }

  function suggestCssProperty(prop) {
    const p = String(prop || '').toLowerCase();
    if (!p || p.startsWith('--') || CSS_PROP_SET.has(p)) return null;
    if (Object.prototype.hasOwnProperty.call(CSS_TYPOS, p)) return CSS_TYPOS[p];
    if (p.length < 4) return null;
    let best = null;
    let bestDist = 3;
    for (let i = 0; i < STANDARD_CSS_PROPS.length; i++) {
      const cand = STANDARD_CSS_PROPS[i];
      if (Math.abs(cand.length - p.length) > 2) continue;
      const d = levenshtein(p, cand);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    }
    return bestDist <= 2 ? best : null;
  }

  function offsetToLineCol(code, offset) {
    const sliced = code.slice(0, Math.max(0, offset));
    const lines = sliced.split('\n');
    return { line: lines.length, col: lines[lines.length - 1].length + 1 };
  }

  function checkBracketBalance(code, diagnostics) {
    const pairs = { '(': ')', '{': '}', '[': ']' };
    const closing = { ')': '(', '}': '{', ']': '[' };
    const stack = [];
    const len = code.length;
    let inString = null;
    let inLineComment = false;
    let inBlockComment = false;
    let line = 1;
    let col = 1;

    for (let i = 0; i < len; i++) {
      const ch = code[i];
      const next = i + 1 < len ? code[i + 1] : '';

      if (ch === '\n') {
        line += 1;
        col = 1;
        inLineComment = false;
        continue;
      }

      if (inLineComment) { col += 1; continue; }
      if (inBlockComment) {
        if (ch === '*' && next === '/') { inBlockComment = false; i += 1; col += 2; continue; }
        col += 1;
        continue;
      }
      if (inString) {
        if (ch === '\\') { i += 1; col += 2; continue; }
        if (ch === inString) { inString = null; }
        col += 1;
        continue;
      }

      if (ch === '/' && next === '/') { inLineComment = true; i += 1; col += 2; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; i += 1; col += 2; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { inString = ch; col += 1; continue; }

      if (pairs[ch]) {
        stack.push({ ch: ch, expected: pairs[ch], line: line, col: col });
      } else if (closing[ch]) {
        if (stack.length === 0 || stack[stack.length - 1].expected !== ch) {
          diagnostics.push({
            line: line,
            col: col,
            severity: 'error',
            code: 'unmatched-bracket',
            message: 'Unexpected closing "' + ch + '"'
          });
        } else {
          stack.pop();
        }
      }
      col += 1;
    }

    if (inBlockComment) {
      diagnostics.push({
        line: line, col: col, severity: 'error',
        code: 'unclosed-comment', message: 'Unclosed block comment /* ... */'
      });
    }
    if (inString) {
      diagnostics.push({
        line: line, col: col, severity: 'error',
        code: 'unclosed-string', message: 'Unclosed string literal (' + inString + ')'
      });
    }
    while (stack.length > 0) {
      const open = stack.pop();
      diagnostics.push({
        line: open.line,
        col: open.col,
        severity: 'error',
        code: 'unclosed-bracket',
        message: 'Unclosed "' + open.ch + '" (expected "' + open.expected + '")'
      });
    }
  }

  function analyzeJs(code, diagnostics) {
    checkBracketBalance(code, diagnostics);

    // Scan identifiers outside strings and comments for known typos
    const len = code.length;
    let i = 0;
    let line = 1;
    let col = 1;
    let inString = null;
    let inLineComment = false;
    let inBlockComment = false;

    while (i < len) {
      const ch = code[i];
      const next = i + 1 < len ? code[i + 1] : '';

      if (ch === '\n') { line += 1; col = 1; inLineComment = false; i += 1; continue; }
      if (inLineComment) { col += 1; i += 1; continue; }
      if (inBlockComment) {
        if (ch === '*' && next === '/') { inBlockComment = false; i += 2; col += 2; continue; }
        col += 1; i += 1; continue;
      }
      if (inString) {
        if (ch === '\\') { i += 2; col += 2; continue; }
        if (ch === inString) { inString = null; }
        col += 1; i += 1; continue;
      }

      if (ch === '/' && next === '/') { inLineComment = true; i += 2; col += 2; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; i += 2; col += 2; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { inString = ch; col += 1; i += 1; continue; }

      if (/[a-zA-Z_$]/.test(ch)) {
        const start = i;
        const startCol = col;
        while (i < len && /[a-zA-Z0-9_$]/.test(code[i])) { i += 1; col += 1; }
        const word = code.slice(start, i);
        if (Object.prototype.hasOwnProperty.call(JS_TYPOS, word)) {
          const replacement = JS_TYPOS[word];
          diagnostics.push({
            line: line,
            col: startCol,
            severity: 'warning',
            code: 'js-typo',
            message: 'Possible typo "' + word + '" — did you mean "' + replacement + '"?',
            fix: { from: start, to: i, replacement: replacement, label: 'Replace with "' + replacement + '"' }
          });
        }
        continue;
      }

      i += 1;
      col += 1;
    }
  }

  function analyzeHtml(code, diagnostics) {
    const isFullDoc = /<html[\s>]/i.test(code);
    if (isFullDoc && !/^\s*<!doctype\s+html/i.test(code)) {
      diagnostics.push({
        line: 1,
        col: 1,
        severity: 'info',
        code: 'missing-doctype',
        message: 'HTML document is missing <!DOCTYPE html> declaration',
        fix: { from: 0, to: 0, replacement: '<!DOCTYPE html>\n', label: 'Add <!DOCTYPE html>' }
      });
    }

    const stack = [];
    const seenIds = new Set();
    const tagRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*')?)*)\s*(\/?)>/g;
    let m;
    while ((m = tagRe.exec(code)) !== null) {
      if (m[0].startsWith('<!--')) continue;
      const isClose = m[1] === '/';
      const rawTag = m[2];
      const tagLower = rawTag.toLowerCase();
      const attrs = m[3] || '';
      const selfClose = m[4] === '/' || HTML_VOID_TAGS.has(tagLower);
      const pos = offsetToLineCol(code, m.index);

      if (Object.prototype.hasOwnProperty.call(HTML_TAG_TYPOS, tagLower)) {
        const fixedTag = HTML_TAG_TYPOS[tagLower];
        const tagOffset = m.index + 1 + (isClose ? 1 : 0);
        diagnostics.push({
          line: pos.line,
          col: pos.col + 1,
          severity: 'warning',
          code: 'html-tag-typo',
          message: 'Unknown tag <' + rawTag + '> — did you mean <' + fixedTag + '>?',
          fix: { from: tagOffset, to: tagOffset + rawTag.length, replacement: fixedTag, label: 'Change to <' + fixedTag + '>' }
        });
      }

      if (!isClose && attrs) {
        const attrRe = /(?:^|\s)([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
        let am;
        while ((am = attrRe.exec(attrs)) !== null) {
          const attrName = am[1];
          const attrLower = attrName.toLowerCase();
          if (Object.prototype.hasOwnProperty.call(HTML_ATTR_TYPOS, attrLower)) {
            const fixedAttr = HTML_ATTR_TYPOS[attrLower];
            diagnostics.push({
              line: pos.line,
              col: pos.col,
              severity: 'warning',
              code: 'html-attr-typo',
              message: 'Attribute "' + attrName + '" looks like a typo for "' + fixedAttr + '"'
            });
          }
          if (attrLower === 'id') {
            const idVal = am[2] !== undefined ? am[2] : (am[3] !== undefined ? am[3] : am[4]);
            if (idVal) {
              if (seenIds.has(idVal)) {
                diagnostics.push({
                  line: pos.line,
                  col: pos.col,
                  severity: 'warning',
                  code: 'duplicate-id',
                  message: 'Duplicate id="' + idVal + '"'
                });
              } else {
                seenIds.add(idVal);
              }
            }
          }
        }
        if (tagLower === 'img' && !/\balt\s*=/i.test(attrs)) {
          diagnostics.push({
            line: pos.line,
            col: pos.col,
            severity: 'info',
            code: 'img-missing-alt',
            message: '<img> element is missing an alt attribute for accessibility'
          });
        }
      } else if (!isClose && tagLower === 'img') {
        diagnostics.push({
          line: pos.line,
          col: pos.col,
          severity: 'info',
          code: 'img-missing-alt',
          message: '<img> element is missing an alt attribute for accessibility'
        });
      }

      if (selfClose) continue;

      if (!isClose) {
        stack.push({ tag: tagLower, raw: rawTag, line: pos.line, col: pos.col });
      } else {
        let matchIdx = -1;
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].tag === tagLower) { matchIdx = k; break; }
        }
        if (matchIdx === -1) {
          diagnostics.push({
            line: pos.line,
            col: pos.col,
            severity: 'error',
            code: 'html-stray-close',
            message: 'Unexpected closing tag </' + rawTag + '>'
          });
        } else {
          for (let k = stack.length - 1; k > matchIdx; k--) {
            const unclosed = stack[k];
            diagnostics.push({
              line: unclosed.line,
              col: unclosed.col,
              severity: 'warning',
              code: 'html-unclosed-tag',
              message: 'Unclosed tag <' + unclosed.raw + '> before </' + rawTag + '>'
            });
          }
          stack.length = matchIdx;
        }
      }
    }

    while (stack.length > 0) {
      const open = stack.pop();
      diagnostics.push({
        line: open.line,
        col: open.col,
        severity: 'warning',
        code: 'html-unclosed-tag',
        message: 'Unclosed tag <' + open.raw + '> at end of file'
      });
    }
  }

  function analyzeCss(code, diagnostics) {
    // Check braces
    let depth = 0;
    let inComment = false;
    let line = 1;
    let col = 1;
    const braceStack = [];

    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      const next = code[i + 1] || '';
      if (ch === '\n') { line += 1; col = 1; continue; }
      if (inComment) {
        if (ch === '*' && next === '/') { inComment = false; i += 1; col += 2; continue; }
        col += 1; continue;
      }
      if (ch === '/' && next === '*') { inComment = true; i += 1; col += 2; continue; }
      if (ch === '{') { depth += 1; braceStack.push({ line: line, col: col }); }
      else if (ch === '}') {
        if (depth === 0) {
          diagnostics.push({ line: line, col: col, severity: 'error', code: 'css-unmatched-brace', message: 'Unexpected closing "}"' });
        } else {
          depth -= 1;
          braceStack.pop();
        }
      }
      col += 1;
    }
    while (braceStack.length > 0) {
      const open = braceStack.pop();
      diagnostics.push({ line: open.line, col: open.col, severity: 'error', code: 'css-unclosed-brace', message: 'Unclosed "{"' });
    }

    // Check declarations per line (including single-line rules like `.a { colro: #12345; }`)
    const lines = code.replace(/\r\n/g, '\n').split('\n');
    let ruleDepth = 0;
    lines.forEach(function (ln, idx) {
      const stripped = ln.replace(/\/\*.*?\*\//g, '');
      const opens = (stripped.match(/\{/g) || []).length;
      const closes = (stripped.match(/\}/g) || []).length;
      const wasInRule = ruleDepth > 0;
      ruleDepth = Math.max(0, ruleDepth + opens - closes);

      let declSource = null;
      if (wasInRule) {
        declSource = stripped;
      } else if (opens > 0 && closes > 0) {
        const start = stripped.indexOf('{');
        const end = stripped.lastIndexOf('}');
        if (end > start) declSource = stripped.slice(start + 1, end);
      }

      if (declSource !== null) {
        const parts = declSource.split(';');
        const hasTrailingSemi = declSource.trim().endsWith(';');
        parts.forEach(function (part, pIdx) {
          const trimmed = part.trim();
          if (!trimmed) return;
          const declMatch = /^([a-zA-Z][a-zA-Z0-9-]*)\s*:\s*([^;{}]+?)\s*$/.exec(trimmed);
          if (!declMatch) return;
          const prop = declMatch[1];
          const val = declMatch[2];
          const isLastPart = pIdx === parts.length - 1;
          const hasSemi = !isLastPart || hasTrailingSemi || (wasInRule && stripped.trim().endsWith(';'));
          const suggestion = suggestCssProperty(prop);
          if (suggestion) {
            diagnostics.push({
              line: idx + 1,
              col: Math.max(1, ln.indexOf(prop) + 1),
              severity: 'warning',
              code: 'css-prop-typo',
              message: 'Unknown CSS property "' + prop + '" — did you mean "' + suggestion + '"?'
            });
          }
          if (!hasSemi && wasInRule) {
            const nextLine = (lines[idx + 1] || '').trim();
            if (nextLine && !nextLine.startsWith('}')) {
              diagnostics.push({
                line: idx + 1,
                col: ln.length + 1,
                severity: 'warning',
                code: 'css-missing-semi',
                message: 'Missing semicolon at end of CSS declaration'
              });
            }
          }
          const hexRe = /#([0-9a-fA-F]+)/g;
          let hm;
          while ((hm = hexRe.exec(val)) !== null) {
            const hl = hm[1].length;
            if (hl !== 3 && hl !== 4 && hl !== 6 && hl !== 8) {
              diagnostics.push({
                line: idx + 1,
                col: Math.max(1, ln.indexOf(hm[0]) + 1),
                severity: 'error',
                code: 'css-bad-hex',
                message: 'Invalid hex color length: ' + hm[0]
              });
            }
          }
        });
      }
    });
  }

  function analyzeJson(code, diagnostics) {
    try {
      JSON.parse(code);
    } catch (err) {
      const msg = err && err.message ? err.message : 'Invalid JSON';
      let line = 1;
      let col = 1;
      const posMatch = /position\s+(\d+)/i.exec(msg);
      if (posMatch) {
        const p = offsetToLineCol(code, Number(posMatch[1]));
        line = p.line;
        col = p.col;
      }
      diagnostics.push({
        line: line,
        col: col,
        severity: 'error',
        code: 'json-syntax',
        message: msg
      });
    }
    if (/,\s*[}\]]/.test(code)) {
      const m = /,\s*[}\]]/.exec(code);
      const p = offsetToLineCol(code, m.index);
      diagnostics.push({
        line: p.line,
        col: p.col,
        severity: 'warning',
        code: 'json-trailing-comma',
        message: 'Trailing comma is not allowed in strict JSON'
      });
    }
  }

  function analyzeCode(code, lang) {
    const src = String(code || '').replace(/\r\n/g, '\n');
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();
    const diagnostics = [];

    if (id === 'js' || id === 'jsx' || id === 'ts') {
      analyzeJs(src, diagnostics);
    } else if (id === 'html' || id === 'svg' || id === 'xml') {
      analyzeHtml(src, diagnostics);
    } else if (id === 'css' || id === 'scss') {
      analyzeCss(src, diagnostics);
    } else if (id === 'json') {
      analyzeJson(src, diagnostics);
    }

    diagnostics.sort(function (a, b) {
      return a.line - b.line || a.col - b.col;
    });

    let errors = 0;
    let warnings = 0;
    let infos = 0;
    diagnostics.forEach(function (d) {
      if (d.severity === 'error') errors++;
      else if (d.severity === 'warning') warnings++;
      else infos++;
    });

    return {
      diagnostics: diagnostics,
      summary: { total: diagnostics.length, errors: errors, warnings: warnings, infos: infos }
    };
  }

  /* ------------------------------------------------------------------------
     4. Autocorrect Engine
     ------------------------------------------------------------------------ */
  function autocorrectJsText(code, fixes) {
    const len = code.length;
    let out = '';
    let i = 0;
    let line = 1;
    let inString = null;
    let inLineComment = false;
    let inBlockComment = false;

    while (i < len) {
      const ch = code[i];
      const next = i + 1 < len ? code[i + 1] : '';

      if (ch === '\n') {
        line += 1;
        inLineComment = false;
        out += ch;
        i += 1;
        continue;
      }
      if (inLineComment) { out += ch; i += 1; continue; }
      if (inBlockComment) {
        if (ch === '*' && next === '/') { inBlockComment = false; out += '*/'; i += 2; continue; }
        out += ch; i += 1; continue;
      }
      if (inString) {
        if (ch === '\\' && i + 1 < len) { out += ch + next; i += 2; continue; }
        if (ch === inString) { inString = null; }
        out += ch; i += 1; continue;
      }

      if (ch === '/' && next === '/') { inLineComment = true; out += '//'; i += 2; continue; }
      if (ch === '/' && next === '*') { inBlockComment = true; out += '/*'; i += 2; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { inString = ch; out += ch; i += 1; continue; }

      if (/[a-zA-Z_$]/.test(ch)) {
        const start = i;
        while (i < len && /[a-zA-Z0-9_$]/.test(code[i])) i += 1;
        const word = code.slice(start, i);
        if (Object.prototype.hasOwnProperty.call(JS_TYPOS, word)) {
          const replacement = JS_TYPOS[word];
          fixes.push({ line: line, before: word, after: replacement, reason: 'JS typo fix' });
          out += replacement;
        } else {
          out += word;
        }
        continue;
      }

      out += ch;
      i += 1;
    }

    return out;
  }

  function autocorrectHtmlText(code, fixes) {
    let out = code;

    // Add missing doctype if full html doc
    if (/<html[\s>]/i.test(out) && !/^\s*<!doctype\s+html/i.test(out)) {
      out = '<!DOCTYPE html>\n' + out;
      fixes.push({ line: 1, before: '<html>', after: '<!DOCTYPE html>', reason: 'Added missing DOCTYPE' });
    }

    // Fix tag and attribute typos outside comments
    out = out.replace(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s+[^>"']*(?:"[^"]*"|'[^']*')?)*)(\s*\/?)>/g, function (full, slash, tag, attrs, closePart, offset) {
      if (full.startsWith('<!--')) return full;
      const lineNum = offsetToLineCol(out, offset).line;
      let newTag = tag;
      const lowerTag = tag.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(HTML_TAG_TYPOS, lowerTag)) {
        newTag = HTML_TAG_TYPOS[lowerTag];
        fixes.push({ line: lineNum, before: '<' + slash + tag + '>', after: '<' + slash + newTag + '>', reason: 'HTML tag typo fix' });
      }

      let newAttrs = attrs || '';
      if (!slash && newAttrs) {
        newAttrs = newAttrs.replace(/(^|\s)([a-zA-Z_:][a-zA-Z0-9_.:-]*)(\s*=)/g, function (af, ws, name, eq) {
          const lowerName = name.toLowerCase();
          if (Object.prototype.hasOwnProperty.call(HTML_ATTR_TYPOS, lowerName)) {
            const fixed = HTML_ATTR_TYPOS[lowerName];
            fixes.push({ line: lineNum, before: name, after: fixed, reason: 'HTML attribute typo fix' });
            return ws + fixed + eq;
          }
          return af;
        });
      }

      return '<' + slash + newTag + newAttrs + closePart + '>';
    });

    // Auto-close unclosed non-void tags at EOF
    const stack = [];
    const scanRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?:\s+[^>"']*(?:"[^"]*"|'[^']*')?)*\s*(\/?)>/g;
    let m;
    while ((m = scanRe.exec(out)) !== null) {
      if (m[0].startsWith('<!--')) continue;
      const isClose = m[1] === '/';
      const tag = m[2].toLowerCase();
      const selfClose = m[3] === '/' || HTML_VOID_TAGS.has(tag);
      if (selfClose) continue;
      if (!isClose) stack.push(tag);
      else {
        const idx = stack.lastIndexOf(tag);
        if (idx !== -1) stack.length = idx;
      }
    }
    if (stack.length > 0) {
      const closingTags = [];
      while (stack.length > 0) {
        const t = stack.pop();
        closingTags.push('</' + t + '>');
        fixes.push({ line: out.split('\n').length, before: '(EOF)', after: '</' + t + '>', reason: 'Closed unclosed <' + t + '> tag' });
      }
      if (!out.endsWith('\n')) out += '\n';
      out += closingTags.join('\n') + '\n';
    }

    return out;
  }

  function autocorrectCssText(code, fixes) {
    const lines = code.replace(/\r\n/g, '\n').split('\n');
    let ruleDepth = 0;

    const fixedLines = lines.map(function (ln, idx) {
      const stripped = ln.replace(/\/\*.*?\*\//g, '');
      const opens = (stripped.match(/\{/g) || []).length;
      const closes = (stripped.match(/\}/g) || []).length;
      const wasInRule = ruleDepth > 0;
      ruleDepth = Math.max(0, ruleDepth + opens - closes);

      if (!wasInRule) return ln;

      const declMatch = /^(\s*)([a-zA-Z][a-zA-Z0-9-]*)(\s*:\s*)([^;{}]+?)(;?)(\s*)$/.exec(ln);
      if (!declMatch) return ln;

      const indent = declMatch[1];
      let prop = declMatch[2];
      const colon = declMatch[3];
      const value = declMatch[4];
      let semi = declMatch[5];
      const trailing = declMatch[6];

      const suggestion = suggestCssProperty(prop);
      if (suggestion && suggestion !== prop) {
        fixes.push({ line: idx + 1, before: prop, after: suggestion, reason: 'CSS property typo fix' });
        prop = suggestion;
      }

      if (!semi) {
        semi = ';';
        fixes.push({ line: idx + 1, before: value, after: value + ';', reason: 'Inserted missing semicolon' });
      }

      return indent + prop + colon + value + semi + trailing;
    });

    return fixedLines.join('\n');
  }

  function autocorrectJsonText(code, fixes) {
    let out = code;

    // Strip JS-style comments for JSONC -> JSON
    const withoutLineComments = out.replace(/(^|\s)\/\/.*$/gm, function (m, ws) {
      fixes.push({ line: 1, before: m.trim(), after: '', reason: 'Removed line comment from JSON' });
      return ws;
    });
    out = withoutLineComments;

    // Convert single-quoted strings to double-quoted strings (outside double quotes)
    const sqFixed = out.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, function (full, inner, offset) {
      const ln = offsetToLineCol(out, offset).line;
      fixes.push({ line: ln, before: full, after: '"' + inner.replace(/"/g, '\\"') + '"', reason: 'Converted single quotes to double quotes' });
      return '"' + inner.replace(/"/g, '\\"') + '"';
    });
    out = sqFixed;

    // Quote unquoted object keys
    const keyFixed = out.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_-]*)(\s*:)/g, function (full, pre, key, colon, offset) {
      const ln = offsetToLineCol(out, offset).line;
      fixes.push({ line: ln, before: key + ':', after: '"' + key + '":', reason: 'Quoted unquoted JSON key' });
      return pre + '"' + key + '"' + colon;
    });
    out = keyFixed;

    // Remove trailing commas before } or ]
    const tcFixed = out.replace(/,(\s*[}\]])/g, function (full, closer, offset) {
      const ln = offsetToLineCol(out, offset).line;
      fixes.push({ line: ln, before: ',', after: '', reason: 'Removed trailing comma' });
      return closer;
    });
    out = tcFixed;

    return out;
  }

  function autocorrectCode(code, lang, options) {
    const opts = options || {};
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();
    const fixes = [];
    let out = String(code || '').replace(/\r\n/g, '\n');

    if (id === 'js' || id === 'jsx' || id === 'ts') {
      out = autocorrectJsText(out, fixes);
    } else if (id === 'html' || id === 'svg' || id === 'xml') {
      out = autocorrectHtmlText(out, fixes);
    } else if (id === 'css' || id === 'scss') {
      out = autocorrectCssText(out, fixes);
    } else if (id === 'json') {
      out = autocorrectJsonText(out, fixes);
    }

    if (opts.trimTrailing !== false) {
      const lines = out.split('\n');
      let trimmedCount = 0;
      const cleaned = lines.map(function (ln) {
        const t = ln.replace(/[ \t]+$/g, '');
        if (t !== ln) trimmedCount++;
        return t;
      });
      if (trimmedCount > 0) {
        out = cleaned.join('\n');
        fixes.push({ line: 0, before: 'trailing spaces', after: '', reason: 'Trimmed trailing whitespace on ' + trimmedCount + ' line(s)' });
      }
    }

    return {
      code: out,
      appliedCount: fixes.length,
      fixes: fixes
    };
  }

  function autocorrectAtCursor(code, cursorOffset, lang) {
    const src = String(code || '');
    const pos = Math.max(0, Math.min(src.length, Number(cursorOffset) || 0));
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();

    if (pos === 0) return { code: src, cursorOffset: pos, changed: false };

    const before = src.slice(0, pos);
    const after = src.slice(pos);

    if (id === 'js' || id === 'jsx' || id === 'ts') {
      const wordMatch = /([a-zA-Z_$][a-zA-Z0-9_$]*)$/.exec(before);
      if (wordMatch) {
        const word = wordMatch[1];
        if (Object.prototype.hasOwnProperty.call(JS_TYPOS, word)) {
          const rep = JS_TYPOS[word];
          const newBefore = before.slice(0, -word.length) + rep;
          return {
            code: newBefore + after,
            cursorOffset: newBefore.length,
            changed: true,
            before: word,
            after: rep
          };
        }
      }
    } else if (id === 'html' || id === 'svg' || id === 'xml') {
      const tagMatch = /(<\/?)([a-zA-Z][a-zA-Z0-9:-]*)$/.exec(before);
      if (tagMatch) {
        const t = tagMatch[2].toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HTML_TAG_TYPOS, t)) {
          const rep = HTML_TAG_TYPOS[t];
          const newBefore = before.slice(0, -tagMatch[2].length) + rep;
          return {
            code: newBefore + after,
            cursorOffset: newBefore.length,
            changed: true,
            before: tagMatch[2],
            after: rep
          };
        }
      }
      const attrMatch = /(<[^>]*\s)([a-zA-Z_:][a-zA-Z0-9_.:-]*)$/.exec(before);
      if (attrMatch) {
        const a = attrMatch[2].toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HTML_ATTR_TYPOS, a)) {
          const rep = HTML_ATTR_TYPOS[a];
          const newBefore = before.slice(0, -attrMatch[2].length) + rep;
          return {
            code: newBefore + after,
            cursorOffset: newBefore.length,
            changed: true,
            before: attrMatch[2],
            after: rep
          };
        }
      }
    } else if (id === 'css' || id === 'scss') {
      const propMatch = /(?:^|[\n{;]\s*)([a-zA-Z][a-zA-Z0-9-]*)$/.exec(before);
      if (propMatch) {
        const prop = propMatch[1];
        const sug = suggestCssProperty(prop);
        if (sug && sug !== prop) {
          const newBefore = before.slice(0, -prop.length) + sug;
          return {
            code: newBefore + after,
            cursorOffset: newBefore.length,
            changed: true,
            before: prop,
            after: sug
          };
        }
      }
    }

    return { code: src, cursorOffset: pos, changed: false };
  }

  /* ------------------------------------------------------------------------
     5. Formatter & Minifier
     ------------------------------------------------------------------------ */
  function formatHtml(code) {
    const raw = String(code || '').replace(/\r\n/g, '\n').trim();
    const tokens = raw.split(/(<[^>]+>)/g).map(function (t) { return t.trim(); }).filter(Boolean);
    const out = [];
    let indent = 0;
    const pad = function () { return '  '.repeat(Math.max(0, indent)); };

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.startsWith('</')) {
        indent = Math.max(0, indent - 1);
        out.push(pad() + tok);
      } else if (tok.startsWith('<!--') || tok.startsWith('<!') || tok.startsWith('<?')) {
        out.push(pad() + tok);
      } else if (tok.startsWith('<')) {
        const m = /^<([a-zA-Z][a-zA-Z0-9:-]*)/.exec(tok);
        const tag = m ? m[1].toLowerCase() : '';
        const isSelf = tok.endsWith('/>') || HTML_VOID_TAGS.has(tag);
        out.push(pad() + tok);
        if (!isSelf) indent += 1;
      } else {
        out.push(pad() + tok);
      }
    }
    return out.join('\n') + '\n';
  }

  function formatCss(code) {
    let s = String(code || '').replace(/\r\n/g, '\n');
    s = s.replace(/\s*{\s*/g, ' {\n');
    s = s.replace(/;\s*/g, ';\n');
    s = s.replace(/\s*}\s*/g, '\n}\n\n');
    const lines = s.split('\n');
    let indent = 0;
    const out = [];

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t) {
        if (out.length > 0 && out[out.length - 1] !== '') out.push('');
        continue;
      }
      if (t.startsWith('}')) indent = Math.max(0, indent - 1);
      const formattedLine = indent > 0 && /^[a-zA-Z-]+\s*:/.test(t)
        ? t.replace(/^([a-zA-Z-]+)\s*:\s*/, '$1: ')
        : t;
      out.push('  '.repeat(indent) + formattedLine);
      if (t.endsWith('{')) indent += 1;
    }
    return out.join('\n').trim() + '\n';
  }

  function formatJs(code) {
    const rawLines = String(code || '').replace(/\r\n/g, '\n').split('\n');
    let indent = 0;
    const out = [];

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trim();
      if (!line) {
        if (out.length > 0 && out[out.length - 1] !== '') out.push('');
        continue;
      }
      if (/^[}\])]/.test(line)) indent = Math.max(0, indent - 1);
      out.push('  '.repeat(indent) + line);
      const opens = (line.match(/[{([]/g) || []).length;
      const closes = (line.match(/[})\]]/g) || []).length;
      const net = opens - closes;
      if (/^[}\])]/.test(line)) {
        indent = Math.max(0, indent + Math.max(0, net + 1));
      } else if (net > 0) {
        indent += net;
      }
    }
    return out.join('\n').trim() + '\n';
  }

  function formatCode(code, lang) {
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();
    const src = String(code || '');

    if (id === 'json') {
      try {
        return JSON.stringify(JSON.parse(src), null, 2) + '\n';
      } catch (_e) {
        const ac = autocorrectCode(src, 'json');
        try {
          return JSON.stringify(JSON.parse(ac.code), null, 2) + '\n';
        } catch (_e2) {
          return src;
        }
      }
    }
    if (id === 'html' || id === 'svg' || id === 'xml') return formatHtml(src);
    if (id === 'css' || id === 'scss') return formatCss(src);
    if (id === 'js' || id === 'jsx' || id === 'ts') return formatJs(src);
    return src.replace(/\r\n/g, '\n').split('\n').map(function (l) { return l.replace(/[ \t]+$/, ''); }).join('\n');
  }

  function minifyCode(code, lang) {
    const id = typeof lang === 'object' && lang ? lang.id : String(lang || 'txt').toLowerCase();
    const src = String(code || '');

    if (id === 'json') {
      return JSON.stringify(JSON.parse(src));
    }
    if (id === 'css' || id === 'scss') {
      return src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\s+/g, ' ')
        .replace(/\s*([{}:;,>~+])\s*/g, '$1')
        .replace(/;}/g, '}')
        .trim();
    }
    if (id === 'html' || id === 'svg' || id === 'xml') {
      return src
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/>\s+</g, '><')
        .replace(/>\s+/g, '>')
        .replace(/\s+</g, '<')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
    if (id === 'js' || id === 'jsx' || id === 'ts') {
      // Preserve strings while removing comments and collapsing whitespace
      const out = [];
      let i = 0;
      const len = src.length;
      while (i < len) {
        const ch = src[i];
        const next = src[i + 1] || '';
        if (ch === '"' || ch === "'" || ch === '`') {
          let j = i + 1;
          while (j < len) {
            if (src[j] === '\\' && j + 1 < len) { j += 2; continue; }
            if (src[j] === ch) { j += 1; break; }
            j += 1;
          }
          out.push(src.slice(i, j));
          i = j;
          continue;
        }
        if (ch === '/' && next === '/') {
          const nl = src.indexOf('\n', i + 2);
          i = nl === -1 ? len : nl;
          out.push(' ');
          continue;
        }
        if (ch === '/' && next === '*') {
          const end = src.indexOf('*/', i + 2);
          i = end === -1 ? len : end + 2;
          continue;
        }
        if (/\s/.test(ch)) {
          while (i < len && /\s/.test(src[i])) i++;
          out.push(' ');
          continue;
        }
        out.push(ch);
        i += 1;
      }
      return out.join('').trim();
    }
    return src.replace(/\s+/g, ' ').trim();
  }

  /* ------------------------------------------------------------------------
     6. Preview Bundler, JS Runner & Markdown AST Parser
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function makeConsoleBridgeScript() {
    return [
      '<script>',
      '(function(){',
      '  function ser(v){',
      '    if(v===null)return "null";',
      '    if(v===undefined)return "undefined";',
      '    if(typeof v==="string")return v;',
      '    if(typeof v==="object"){try{return JSON.stringify(v,null,2);}catch(e){return String(v);}}',
      '    return String(v);',
      '  }',
      '  function send(level,args){',
      '    try{parent.postMessage({type:"carnsi:prog-console",level:level,args:args.map(ser)},"*");}catch(e){}',
      '  }',
      '  ["log","info","warn","error"].forEach(function(lv){',
      '    var orig=console[lv];',
      '    console[lv]=function(){',
      '      var arr=Array.prototype.slice.call(arguments);',
      '      send(lv,arr);',
      '      if(orig)orig.apply(console,arr);',
      '    };',
      '  });',
      '  window.addEventListener("error",function(ev){',
      '    send("error",[ev.message+(ev.lineno?" (line "+ev.lineno+")":"")]);',
      '  });',
      '  window.addEventListener("unhandledrejection",function(ev){',
      '    send("error",["Unhandled rejection: "+ser(ev.reason)]);',
      '  });',
      '})();',
      '<\/script>'
    ].join('');
  }

  function resolveWorkspaceFile(workspaceFiles, refPath) {
    if (!workspaceFiles || typeof workspaceFiles !== 'object') return null;
    const clean = String(refPath || '').trim().replace(/^\.\//, '').replace(/^\/+/, '');
    if (!clean) return null;
    if (Object.prototype.hasOwnProperty.call(workspaceFiles, clean)) {
      return workspaceFiles[clean];
    }
    const base = clean.split('/').pop();
    const keys = Object.keys(workspaceFiles);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === refPath || k.endsWith('/' + clean) || k.split('/').pop() === base) {
        return workspaceFiles[k];
      }
    }
    return null;
  }

  function extractCssStats(cssCode) {
    const src = String(cssCode || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = (src.match(/\{/g) || []).length;
    const colorMatches = src.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)|hsla?\([^)]+\)/g) || [];
    const uniqueColors = Array.from(new Set(colorMatches));
    const selectors = [];
    const selRe = /([^{}]+)\{/g;
    let m;
    while ((m = selRe.exec(src)) !== null) {
      const sel = m[1].trim();
      if (sel) selectors.push(sel);
    }
    return {
      rules: rules,
      selectors: selectors,
      colors: uniqueColors
    };
  }

  function buildPreviewDocument(entryFile, workspaceFiles) {
    const entry = entryFile && typeof entryFile === 'object' ? entryFile : { filename: 'index.html', content: '' };
    const lang = detectLanguage(entry.filename, entry.content);
    const bridge = makeConsoleBridgeScript();

    if (lang.id === 'svg') {
      return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111827;color:#e2e8f0;font-family:system-ui,sans-serif;}</style></head><body>' +
        String(entry.content || '') + bridge + '</body></html>';
    }

    if (lang.id === 'css' || lang.id === 'scss') {
      const css = String(entry.content || '');
      return [
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">',
        '<title>CSS Preview</title>',
        '<style>' + css + '</style>',
        bridge,
        '</head><body>',
        '<main class="card">',
        '<h1>CSS Live Preview</h1>',
        '<p>Editing <code>' + escapeHtml(entry.filename || 'style.css') + '</code>. Add elements below or open an HTML file referencing this stylesheet.</p>',
        '<button type="button">Primary Action</button>',
        '<p class="output">Sample status output</p>',
        '</main>',
        '</body></html>'
      ].join('\n');
    }

    let html = String(entry.content || '');

    // Inline matching <link rel="stylesheet" href="...">
    html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi, function (full, href) {
      if (/^https?:\/\//i.test(href)) return full;
      const cssContent = resolveWorkspaceFile(workspaceFiles, href);
      if (typeof cssContent === 'string') {
        return '<style data-source="' + escapeHtml(href) + '">\n' + cssContent + '\n</style>';
      }
      return full;
    });

    // Inline matching <script src="..."></script>
    html = html.replace(/<script\b[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi, function (full, src) {
      if (/^https?:\/\//i.test(src)) return full;
      const jsContent = resolveWorkspaceFile(workspaceFiles, src);
      if (typeof jsContent === 'string') {
        return '<script data-source="' + escapeHtml(src) + '">\n' + jsContent.replace(/<\/script/gi, '<\\/script') + '\n<\/script>';
      }
      return full;
    });

    // Inject console bridge into <head> or start of document
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, function (m) { return m + bridge; });
    } else {
      html = bridge + html;
    }

    return html;
  }

  function buildJsRunnerDocument(jsCode) {
    const safeCode = String(jsCode || '').replace(/<\/script/gi, '<\\/script');
    return [
      '<!DOCTYPE html><html><head><meta charset="utf-8">',
      makeConsoleBridgeScript(),
      '<style>body{margin:0;padding:12px;font-family:ui-monospace,monospace;font-size:12px;background:#0b1020;color:#94a3b8;}</style>',
      '</head><body>',
      '<div id="status">Running JavaScript…</div>',
      '<script>',
      '(function(){',
      '  var t0 = performance.now();',
      '  try {',
      safeCode,
      '    var dt = (performance.now() - t0).toFixed(2);',
      '    document.getElementById("status").textContent = "Finished in " + dt + " ms.";',
      '    parent.postMessage({type:"carnsi:prog-console",level:"info",args:["✓ Executed in " + dt + " ms"]},"*");',
      '  } catch (err) {',
      '    var msg = err && err.stack ? err.stack : String(err);',
      '    document.getElementById("status").textContent = "Error: " + (err && err.message ? err.message : String(err));',
      '    parent.postMessage({type:"carnsi:prog-console",level:"error",args:[msg]},"*");',
      '  }',
      '})();',
      '<\/script>',
      '</body></html>'
    ].join('\n');
  }

  function parseMarkdownBlocks(md) {
    const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i += 1; continue; }

      const fenceMatch = /^```([^\s`]*)\s*$/.exec(line.trim());
      if (fenceMatch) {
        const lang = fenceMatch[1] || 'txt';
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        blocks.push({ type: 'code', lang: lang, text: codeLines.join('\n') });
        continue;
      }

      const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
      if (headingMatch) {
        blocks.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2].trim() });
        i += 1;
        continue;
      }

      if (/^>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^>\s?/, ''));
          i += 1;
        }
        blocks.push({ type: 'blockquote', text: qLines.join('\n') });
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
          i += 1;
        }
        blocks.push({ type: 'list', ordered: false, items: items });
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
          i += 1;
        }
        blocks.push({ type: 'list', ordered: true, items: items });
        continue;
      }

      const pLines = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>\s?|\s*[-*+]\s+|\s*\d+\.\s+)/.test(lines[i])) {
        pLines.push(lines[i].trim());
        i += 1;
      }
      blocks.push({ type: 'paragraph', text: pLines.join(' ') });
    }

    return blocks;
  }

  return {
    LANGUAGES: LANGUAGES,
    STARTER_TEMPLATES: STARTER_TEMPLATES,
    WEB_DEV_EXT_RE: WEB_DEV_EXT_RE,
    getLanguageById: getLanguageById,
    listLanguages: listLanguages,
    detectLanguage: detectLanguage,
    isWebDevFile: isWebDevFile,
    getWebProjectBundle: getWebProjectBundle,
    createHighlightState: createHighlightState,
    tokenizeLine: tokenizeLine,
    tokenize: tokenize,
    analyzeCode: analyzeCode,
    autocorrectCode: autocorrectCode,
    autocorrectAtCursor: autocorrectAtCursor,
    suggestCssProperty: suggestCssProperty,
    formatCode: formatCode,
    minifyCode: minifyCode,
    extractCssStats: extractCssStats,
    buildPreviewDocument: buildPreviewDocument,
    buildJsRunnerDocument: buildJsRunnerDocument,
    parseMarkdownBlocks: parseMarkdownBlocks
  };
});
