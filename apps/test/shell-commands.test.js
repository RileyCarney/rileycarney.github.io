'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const FS = require('../system/shell/shell-fs.js');
const Parser = require('../system/shell/shell-parser.js');
const Commands = require('../system/shell/shell-commands.js');

function createMockStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
    _store: store
  };
}

const SAMPLE_REPO_PATHS = [
  { path: 'README.md', type: 'blob', size: 120 },
  { path: 'index.html', type: 'blob', size: 400 },
  { path: 'apps/apps.js', type: 'blob', size: 2048 },
  { path: 'apps/paint/index.html', type: 'blob', size: 512 },
  { path: 'apps/paint/app.js', type: 'blob', size: 1024 },
  { path: 'apps/notes/todo.txt', type: 'blob', size: 48 },
  { path: '.hidden/secret.txt', type: 'blob', size: 10 }
];

const SAMPLE_CONTENTS = {
  '/README.md': '# carn.si\nWelcome to the site.\nUniqueNeedleInReadme\n',
  '/index.html': '<!doctype html><html><title>Home</title></html>',
  '/apps/apps.js': 'const APP_NAME = "carn.si";\n',
  '/apps/paint/index.html': '<html><body>Paint</body></html>',
  '/apps/paint/app.js': 'function draw() { return 42; }\n',
  '/apps/notes/todo.txt': 'zebra\napple\nmango\nBanana\n',
  '/.hidden/secret.txt': 'shh'
};

function makeHarness(options) {
  const opts = options || {};
  const storage = opts.storage || createMockStorage();
  const fs = FS.createShellFS({
    storage: storage,
    maxOverlayBytes: opts.maxOverlayBytes,
    fallbackPaths: SAMPLE_REPO_PATHS
  });
  const lines = [];
  const errors = [];
  const parentCalls = [];
  let promptUpdates = 0;
  let lastColors = null;
  let lastTitle = null;
  let cleared = 0;
  const interactiveQueue = Array.isArray(opts.interactiveQueue) ? opts.interactiveQueue.slice() : [];

  const runtime = Commands.createShellRuntime({
    fs: fs,
    initialUser: opts.user || 'guest',
    fetchFileText: async (absPath) => {
      if (Object.prototype.hasOwnProperty.call(SAMPLE_CONTENTS, absPath)) {
        return SAMPLE_CONTENTS[absPath];
      }
      throw new Error('No such file: ' + absPath);
    },
    requestParentAction: async (payload) => {
      parentCalls.push(payload);
      if (payload.action === 'task-cmd' && payload.subcmd === 'list') {
        return { ok: true, lines: ['Image Name  PID  Title', 'linux-shell.exe 1001 carn.si Shell'] };
      }
      if (payload.action === 'task-cmd' && payload.subcmd === 'openfiles') {
        return { ok: true, lines: ['INFO: No open Code Viewer or Preview files found.'] };
      }
      if (payload.action === 'task-cmd' && payload.subcmd === 'kill') {
        return { ok: true, lines: ['SUCCESS: Sent termination signal.'] };
      }
      return { ok: true, lines: ['mock-ok:' + payload.action] };
    },
    sendParentAction: (payload) => {
      parentCalls.push(payload);
      return true;
    },
    printLine: (text, cls) => {
      lines.push({ text: String(text), cls: cls || '' });
    },
    clearOutput: () => {
      cleared += 1;
      lines.length = 0;
    },
    promptInteractive: async () => {
      return interactiveQueue.length > 0 ? interactiveQueue.shift() : '';
    },
    setColors: (bg, fg) => { lastColors = { bg, fg }; },
    setTitle: (t) => { lastTitle = t; },
    updatePrompt: () => { promptUpdates += 1; },
    getViewportSize: () => ({ cols: 100, lines: 30 })
  });

  async function exec(cmd) {
    lines.length = 0;
    errors.length = 0;
    const out = [];
    const err = [];
    await runtime.executeLine(cmd, {
      out: (line) => out.push(String(line)),
      err: (line) => err.push(String(line))
    });
    return { out, err, errorLevel: runtime.getErrorLevel() };
  }

  return {
    storage, fs, runtime, exec, parentCalls,
    getPromptUpdates: () => promptUpdates,
    getLastColors: () => lastColors,
    getLastTitle: () => lastTitle,
    getCleared: () => cleared
  };
}

test('default prompt stays Unix-style and PROMPT customizes/resets', () => {
  const h = makeHarness({ user: 'riley' });
  assert.equal(h.runtime.getPromptString(), 'riley@carn.si:/$');
  h.runtime.state.cwd = '/apps/paint';
  assert.equal(h.runtime.getPromptString(), 'riley@carn.si:/apps/paint$');
  assert.equal(Parser.formatPrompt('$P$G', { user: 'riley', cwd: '/apps/paint' }), 'C:\\apps\\paint>');
});

test('path normalization handles backslashes, C:, SUBST, ~, and ..', async () => {
  const h = makeHarness();
  assert.equal(h.fs.resolvePath('C:\\apps\\paint', '/'), '/apps/paint');
  assert.equal(h.fs.resolvePath('apps\\paint\\..\\notes', '/'), '/apps/notes');
  assert.equal(h.fs.resolvePath('~', '/apps/paint'), '/');
  assert.equal(h.fs.resolvePath('~/apps', '/apps/paint'), '/apps');

  const substRes = await h.exec('subst X: /apps/paint');
  assert.equal(substRes.errorLevel, 0);
  assert.equal(h.fs.resolvePath('X:\\app.js', '/'), '/apps/paint/app.js');

  const cdRes = await h.exec('cd /d X:\\');
  assert.equal(cdRes.errorLevel, 0);
  assert.equal(h.runtime.state.cwd, '/apps/paint');

  // cd with no args returns to /
  await h.exec('cd');
  assert.equal(h.runtime.state.cwd, '/');
});

test('overlay changes persist across fresh FS instances and enforce 512 KB cap', async () => {
  const storage = createMockStorage();
  const h1 = makeHarness({ storage });
  assert.equal((await h1.exec('md work')).errorLevel, 0);
  assert.equal((await h1.exec('echo hello world > work\\note.txt')).errorLevel, 0);
  assert.equal((await h1.exec('label MyVol')).errorLevel, 0);
  assert.equal((await h1.exec('subst Z: /apps')).errorLevel, 0);

  // Fresh instance backed by same storage sees all persisted overlay state
  const h2 = makeHarness({ storage });
  assert.equal(h2.fs.isDir('/work'), true);
  assert.equal(h2.fs.isFile('/work/note.txt'), true);
  assert.equal(h2.fs.getVolumeLabel(), 'MyVol');
  assert.equal(h2.fs.resolvePath('Z:\\paint', '/'), '/apps/paint');
  const typeRes = await h2.exec('type work/note.txt');
  assert.deepEqual(typeRes.out, ['hello world']);

  // Quota cap enforced
  const hSmall = makeHarness({ maxOverlayBytes: 16 });
  const big = hSmall.fs.writeFile('/big.txt', '01234567890123456789', false);
  assert.equal(big.ok, false);
  assert.match(big.error, /Insufficient disk space/i);
});

test('repo files are strictly immutable (Access is denied.)', async () => {
  const h = makeHarness();
  for (const cmd of [
    'del /f README.md',
    'ren README.md other.md',
    'move README.md /apps/README.md',
    'rd /s apps',
    'echo hack > README.md',
    'attrib -r README.md'
  ]) {
    const res = await h.exec(cmd);
    assert.equal(res.errorLevel, 1, `Expected error for: ${cmd}`);
    assert.ok(res.err.some((l) => /Access is denied/i.test(l)), `Expected Access is denied for: ${cmd}, got: ${res.err.join(' | ')}`);
  }
});

test('find searches filenames and folder names ONLY, never file contents', async () => {
  const h = makeHarness();
  // Create overlay dir and file
  await h.exec('md myfolder');
  await h.exec('echo SecretBodyToken > myfolder/myfile.txt');

  // Matches folder name and filename
  const byFolder = await h.exec('find myfolder');
  assert.ok(byFolder.out.some((l) => l.includes('/myfolder/')));
  assert.ok(byFolder.out.some((l) => l.includes('/myfolder/myfile.txt')));

  // Must NOT match content inside README.md or myfile.txt
  const byReadmeBody = await h.exec('find UniqueNeedleInReadme');
  assert.ok(byReadmeBody.out.some((l) => /no matching/i.test(l)));
  const byOverlayBody = await h.exec('find SecretBodyToken');
  assert.ok(byOverlayBody.out.some((l) => /no matching/i.test(l)));

  // grep and findstr DO search inside file contents
  const grepRes = await h.exec('grep UniqueNeedleInReadme README.md');
  assert.ok(grepRes.out.some((l) => l.includes('UniqueNeedleInReadme')));
  const findstrRes = await h.exec('findstr /i /n uniqueneedle README.md');
  assert.ok(findstrRes.out.some((l) => l.includes('3:') && l.includes('UniqueNeedleInReadme')));
});

test('dir flags (/b, /s, /w, /a, /o) and tree /f /a work', async () => {
  const h = makeHarness();
  const bare = await h.exec('dir /b');
  assert.ok(bare.out.includes('apps'));
  assert.ok(bare.out.includes('README.md'));
  assert.ok(!bare.out.some((l) => l.includes('Volume in drive')));

  const rec = await h.exec('dir /b /s');
  assert.ok(rec.out.some((l) => l.includes('C:\\apps\\paint\\app.js')));

  const wide = await h.exec('dir /w');
  assert.ok(wide.out.some((l) => l.includes('[apps]')));

  const hidden = await h.exec('dir /a /b');
  assert.ok(hidden.out.includes('.hidden'));

  const sortDesc = await h.exec('dir /b /o-n apps/notes');
  assert.equal(sortDesc.errorLevel, 0);

  const treeAscii = await h.exec('tree /a /f apps/paint');
  assert.ok(treeAscii.out.some((l) => l.includes('+---') || l.includes('\\---')));
  assert.ok(treeAscii.out.some((l) => l.includes('app.js')));
});

test('set, set /a arithmetic, %VAR% expansion, and divide-by-zero', async () => {
  const h = makeHarness();
  await h.exec('set GREETING=Hi');
  const echoRes = await h.exec('echo %GREETING% %USERNAME%');
  assert.deepEqual(echoRes.out, ['Hi guest']);

  const math1 = await h.exec('set /a x=2 + 3 * (4 + 1)');
  assert.deepEqual(math1.out, ['17']);
  assert.equal(h.runtime.env.get('X'), '17');

  const math2 = await h.exec('set /a x+=5');
  assert.deepEqual(math2.out, ['22']);

  const mathBit = await h.exec('set /a b=(1 << 4) | 3');
  assert.deepEqual(mathBit.out, ['19']);

  const div0 = await h.exec('set /a bad=10/0');
  assert.equal(div0.errorLevel, 1);
  assert.ok(div0.err.some((l) => /Divide by zero/i.test(l)));

  // Deleting env var
  await h.exec('set GREETING=');
  assert.equal(h.runtime.env.has('GREETING'), false);
});

test('pipes, chaining (&, &&, ||), and redirection (>, >>, <)', async () => {
  const h = makeHarness();
  const piped = await h.exec('cat apps/notes/todo.txt | sort /r');
  assert.deepEqual(piped.out, ['zebra', 'mango', 'Banana', 'apple']);

  await h.exec('echo line1 > out.txt');
  await h.exec('echo line2 >> out.txt');
  const inRedir = await h.exec('sort /r < out.txt');
  assert.deepEqual(inRedir.out, ['line2', 'line1']);

  const andOk = await h.exec('ver && echo ok');
  assert.ok(andOk.out.includes('ok'));

  const andFail = await h.exec('nonexistentcmd && echo should_not_run');
  assert.ok(!andFail.out.includes('should_not_run'));

  const orRun = await h.exec('nonexistentcmd || echo fallback');
  assert.ok(orRun.out.includes('fallback'));

  const seq = await h.exec('echo one & echo two');
  assert.deepEqual(seq.out, ['one', 'two']);
});

test('batch scripting: .bat execution, @echo off, IF, FOR, GOTO, CALL, SHIFT, SETLOCAL/ENDLOCAL', async () => {
  const h = makeHarness();
  const script = [
    '@echo off',
    'set LOCAL_TEST=outer',
    'setlocal',
    'set LOCAL_TEST=inner',
    'echo local=%LOCAL_TEST%',
    'endlocal',
    'echo after=%LOCAL_TEST%',
    'if exist README.md (echo readme=yes) else (echo readme=no)',
    'if 10 GTR 2 echo cmp=ok',
    'if not defined NOPE echo undef=ok',
    'for /L %%i in (1,1,3) do echo num=%%i',
    'for %%x in (alpha beta) do echo item=%%x',
    'call :sub hello world',
    'goto :done',
    'echo SKIP_ME',
    ':sub',
    'echo arg1=%1 arg2=%2',
    'shift',
    'echo shifted1=%1',
    'goto :eof',
    ':done',
    'echo finished'
  ].join('\n');
  h.fs.writeFile('/test.bat', script, false);

  const res = await h.exec('test.bat');
  assert.equal(res.errorLevel, 0);
  assert.deepEqual(res.out, [
    'local=inner',
    'after=outer',
    'readme=yes',
    'cmp=ok',
    'undef=ok',
    'num=1',
    'num=2',
    'num=3',
    'item=alpha',
    'item=beta',
    'arg1=hello arg2=world',
    'shifted1=world',
    'finished'
  ]);

  // FOR /F parsing string
  const forF = await h.exec('for /f "delims=, tokens=1,2" %a in ("foo,bar,baz") do echo %a-%b');
  assert.deepEqual(forF.out, ['foo-bar']);

  // FOR /D directories only
  const forD = await h.exec('for /d %d in (apps/*) do echo %d');
  assert.ok(forD.out.includes('/apps/paint'));
  assert.ok(forD.out.includes('/apps/notes'));
  assert.ok(!forD.out.includes('/apps/apps.js'));
});

test('batch infinite loop guard stops runaway GOTO', async () => {
  const h = makeHarness();
  h.fs.writeFile('/loop.bat', ':start\ngoto :start\n', false);
  const res = await h.exec('call loop.bat');
  assert.equal(res.errorLevel, 1);
  assert.ok(res.err.some((l) => /execution limit/i.test(l)));
});

test('file and system commands: comp, fc, attrib, assoc, ftype, doskey, pushd/popd, mklink, color, mode, chkdsk, fsutil, compact, where', async () => {
  const h = makeHarness();
  h.fs.writeFile('/a.txt', 'hello\nworld\n', false);
  h.fs.writeFile('/b.txt', 'hello\nWORLD\n', false);

  assert.ok((await h.exec('comp a.txt a.txt')).out.some((l) => /compare OK/i.test(l)));
  assert.equal((await h.exec('comp a.txt b.txt')).errorLevel, 1);
  assert.ok((await h.exec('fc /i a.txt b.txt')).out.some((l) => /no differences/i.test(l)));
  assert.equal((await h.exec('fc /n a.txt b.txt')).errorLevel, 1);

  assert.equal((await h.exec('attrib +h a.txt')).errorLevel, 0);
  const hiddenList = h.fs.getDirEntries('/', false);
  assert.ok(!hiddenList.includes('a.txt'));
  assert.ok(h.fs.getDirEntries('/', true).includes('a.txt'));

  await h.exec('assoc .demo=carnsi.demo');
  assert.deepEqual((await h.exec('assoc .demo')).out, ['.demo=carnsi.demo']);
  await h.exec('ftype carnsi.demo=cat "%1"');
  assert.deepEqual((await h.exec('ftype carnsi.demo')).out, ['carnsi.demo=cat "%1"']);

  await h.exec('doskey greet=echo hello $*');
  assert.deepEqual((await h.exec('greet world')).out, ['hello world']);
  assert.deepEqual((await h.exec('doskey /macros')).out, ['greet=echo hello $*']);

  await h.exec('pushd apps/paint');
  assert.equal(h.runtime.state.cwd, '/apps/paint');
  await h.exec('popd');
  assert.equal(h.runtime.state.cwd, '/');

  await h.exec('mklink /d mylink apps/paint');
  assert.equal(h.fs.resolvePath('/mylink/app.js', '/'), '/apps/paint/app.js');

  await h.exec('color 0A');
  assert.deepEqual(h.getLastColors(), { bg: '#000000', fg: '#00ff00' });
  await h.exec('color');
  assert.deepEqual(h.getLastColors(), { bg: '#000000', fg: '#e6edf3' });

  await h.exec('title My Shell');
  assert.equal(h.getLastTitle(), 'My Shell');

  assert.ok((await h.exec('mode con')).out.some((l) => l.includes('Columns')));
  assert.ok((await h.exec('chkdsk')).out.some((l) => l.includes('VIRTUAL-FS')));
  assert.ok((await h.exec('fsutil volume diskfree c:')).out.some((l) => l.includes('free bytes')));
  assert.ok((await h.exec('compact README.md')).out.some((l) => l.includes('README.md')));
  assert.ok((await h.exec('where README.md')).out.includes('/README.md'));
  assert.ok((await h.exec('ver')).out.some((l) => l.includes('carn.si Shell')));
  assert.ok((await h.exec('vol')).out.some((l) => l.includes('Volume Serial Number')));
  assert.ok((await h.exec('chcp 1252')).out.some((l) => l.includes('1252')));
  assert.equal((await h.exec('date 01/01/2020')).errorLevel, 1);
  assert.equal((await h.exec('time 12:00')).errorLevel, 1);
});

test('tasklist, taskkill, openfiles, and wmic work; unsupported admin stubs removed', async () => {
  const h = makeHarness();
  assert.ok((await h.exec('tasklist')).out.some((l) => l.includes('1001')));
  assert.ok((await h.exec('taskkill /pid 1001')).out.some((l) => l.includes('SUCCESS')));
  assert.ok((await h.exec('openfiles')).out.some((l) => l.includes('No open')));
  assert.ok((await h.exec('wmic os get caption,version')).out.some((l) => l.includes('carn.si Shell')));
  const bareWmic = await h.exec('WMIC');
  assert.equal(bareWmic.errorLevel, 0);
  assert.ok(bareWmic.out.some((l) => l.includes('Available aliases:')));

  for (const removed of [
    'driverquery', 'sc', 'schtasks', 'icacls', 'cacls', 'gpresult', 'chkntfs',
    'bcdedit', 'convert', 'diskpart', 'format', 'recover'
  ]) {
    assert.equal(h.runtime.registry[removed], undefined, removed + ' should be removed');
    const runRes = await h.exec(removed);
    assert.notEqual(runRes.errorLevel, 0, removed);
  }
});

test('existing Unix/carn.si commands regression', async () => {
  const h = makeHarness({ user: 'alice' });
  assert.deepEqual((await h.exec('pwd')).out, ['/']);
  assert.deepEqual((await h.exec('whoami')).out, ['alice']);
  assert.deepEqual((await h.exec('uname')).out, ['Linux']);
  assert.ok((await h.exec('uname -a')).out[0].includes('carn.si'));
  assert.deepEqual((await h.exec('echo hello')).out, ['hello']);
  assert.equal((await h.exec('head -n 1 README.md')).out[0], '# carn.si');
  assert.equal((await h.exec('tail -n 1 apps/notes/todo.txt')).out[0], '');
  await h.exec('ls apps');
  await h.exec('cls');
  assert.equal(h.getCleared(), 1);
  assert.ok((await h.exec('help')).out.some((l) => l.includes('Windows CMD')));
  assert.ok((await h.exec('help find')).out.some((l) => l.includes('does not search inside files')));
  assert.ok((await h.exec('help')).out.some((l) => l.includes('ai') && l.includes('AI CLI commands:')));
  assert.ok((await h.exec('/?')).out.some((l) => l.includes('ai') && l.includes('AI CLI commands:')));
  const helpAi = (await h.exec('help ai')).out.join('\n');
  const slashQAi = (await h.exec('/? ai')).out.join('\n');
  for (const name of ['AGY', 'CODEX', 'COPILOT', 'OPENROUTER']) {
    assert.ok(helpAi.includes(name), `help ai should list ${name}`);
    assert.ok(slashQAi.includes(name), `/? ai should list ${name}`);
  }
  const helpCore = (await h.exec('help core')).out.join('\n');
  for (const name of ['AGY', 'CODEX', 'COPILOT', 'OPENROUTER']) {
    assert.ok(!helpCore.includes(name), `help core should not list ${name}`);
  }
});
