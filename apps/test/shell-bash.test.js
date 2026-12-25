'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const FS = require('../system/shell/shell-fs.js');
const Commands = require('../system/shell/shell-commands.js');

const OFFICIAL_BASH_BUILTINS = [
  // Navigation & dirs (5)
  'cd', 'pwd', 'pushd', 'popd', 'dirs',
  // Variables & environment (9)
  'declare', 'typeset', 'local', 'export', 'readonly', 'unset', 'let', 'set', 'shopt',
  // I/O (5)
  'echo', 'printf', 'read', 'mapfile', 'readarray',
  // Scripting & flow control (14)
  'source', '.', 'eval', 'exec', 'exit', 'return', 'break', 'continue', 'shift',
  'test', '[', 'getopts', 'trap', 'wait',
  // Jobs & process (8)
  'jobs', 'bg', 'fg', 'disown', 'kill', 'ulimit', 'umask', 'times',
  // Config & help (17)
  'alias', 'unalias', 'bind', 'builtin', 'caller', 'command', 'compgen', 'complete',
  'compopt', 'enable', 'fc', 'hash', 'help', 'history', 'logout', 'type', ':'
];

function createMockStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };
}

function makeHarness(options) {
  const opts = options || {};
  const fs = FS.createShellFS({
    storage: createMockStorage(),
    fallbackPaths: [
      { path: 'README.md', type: 'blob', size: 120 },
      { path: 'apps/paint/app.js', type: 'blob', size: 1024 },
      { path: 'apps/notes/todo.txt', type: 'blob', size: 48 }
    ]
  });
  const contents = {
    '/README.md': '# carn.si\nhello\n',
    '/apps/paint/app.js': 'function draw() {}\n',
    '/apps/notes/todo.txt': 'alpha\nbeta\ngamma\n'
  };
  const parentCalls = [];
  const queue = Array.isArray(opts.interactiveQueue) ? opts.interactiveQueue.slice() : [];

  const runtime = Commands.createShellRuntime({
    fs: fs,
    initialUser: 'riley',
    fetchFileText: async (absPath) => {
      if (Object.prototype.hasOwnProperty.call(contents, absPath)) return contents[absPath];
      throw new Error('No such file: ' + absPath);
    },
    requestParentAction: async (payload) => {
      parentCalls.push(payload);
      if (payload.action === 'task-cmd' && payload.subcmd === 'kill') {
        return { ok: true, lines: ['SUCCESS: Terminated PID ' + payload.args[1]] };
      }
      return { ok: true, lines: ['ok'] };
    },
    sendParentAction: (payload) => { parentCalls.push(payload); return true; },
    promptInteractive: async () => queue.length ? queue.shift() : '',
    printLine: () => {},
    clearOutput: () => {},
    updatePrompt: () => {}
  });

  async function exec(cmd) {
    const out = [];
    const err = [];
    await runtime.executeLine(cmd, {
      out: (line) => out.push(String(line)),
      err: (line) => err.push(String(line))
    });
    return { out, err, status: runtime.getErrorLevel() };
  }

  return { fs, runtime, exec, parentCalls };
}

test('all 58 supported Bash built-in names are registered', () => {
  const h = makeHarness();
  assert.equal(OFFICIAL_BASH_BUILTINS.length, 58);
  for (const name of OFFICIAL_BASH_BUILTINS) {
    assert.ok(h.runtime.registry[name.toLowerCase()], `Missing Bash built-in: ${name}`);
  }
});

test('Phase 1: navigation, pushd/popd/dirs, aliases, :, echo, history, help, type', async () => {
  const h = makeHarness();

  // cd - & OLDPWD & pwd -L/-P
  assert.equal((await h.exec('cd apps/paint')).status, 0);
  assert.deepEqual((await h.exec('pwd -P')).out, ['/apps/paint']);
  const back = await h.exec('cd -');
  assert.deepEqual(back.out, ['/']);
  assert.equal(h.runtime.state.cwd, '/');

  // pushd/popd/dirs
  await h.exec('pushd apps/paint');
  assert.equal(h.runtime.state.cwd, '/apps/paint');
  assert.ok((await h.exec('dirs -v')).out.some((l) => l.includes('/apps/paint')));
  await h.exec('pushd -n apps/notes');
  assert.equal(h.runtime.state.cwd, '/apps/paint');
  await h.exec('popd');
  await h.exec('popd');
  const emptyPop = await h.exec('popd');
  assert.equal(emptyPop.status, 1);
  assert.ok(emptyPop.err.some((l) => /empty/i.test(l)));

  // : null command
  assert.equal((await h.exec(': ignored args')).status, 0);

  // alias / unalias with cycle guard
  await h.exec("alias greet='echo hi'");
  assert.deepEqual((await h.exec('greet there')).out, ['hi there']);
  await h.exec("alias loop='loop'");
  assert.equal((await h.exec('unalias greet loop')).status, 0);
  assert.equal((await h.exec('unalias missing')).status, 1);

  // echo -n / -e / -E vs CMD echo on/off
  assert.deepEqual((await h.exec('echo -e "a\\tb"')).out, ['a\tb']);
  assert.deepEqual((await h.exec('echo -E "a\\tb"')).out, ['a\\tb']);
  assert.equal((await h.exec('echo off')).status, 0);
  assert.equal(h.runtime.state.echoOn, false);
  assert.equal((await h.exec('echo on')).status, 0);
  assert.equal(h.runtime.state.echoOn, true);

  // history flags
  await h.exec('history -c');
  await h.exec('history -s first');
  await h.exec('history -s second');
  assert.equal((await h.exec('history 1')).out.length, 1);
  await h.exec('history -d 1');
  assert.ok((await h.exec('history')).out.some((l) => l.includes('second')));
  await h.exec('history -w hist.txt');
  assert.equal(h.fs.isFile('/hist.txt'), true);

  // help flags
  assert.ok((await h.exec('help -s cd')).out[0].includes('cd:'));
  assert.ok((await h.exec('help -d pwd')).out[0].includes('pwd -'));
  assert.ok((await h.exec('help "push*"')).out.some((l) => l.startsWith('pushd')));
  assert.ok((await h.exec('help')).out.some((l) => l.includes('Bash built-in commands:')));

  // type conflict: file vs builtin
  assert.deepEqual((await h.exec('type -t cd')).out, ['builtin']);
  assert.deepEqual((await h.exec('type -t alias')).out, ['builtin']);
  assert.ok((await h.exec('type README.md')).out.some((l) => l.includes('carn.si')));
});

test('Phase 2: declare/typeset/local/export/readonly/unset/let/set/shopt & POSIX expansion', async () => {
  const h = makeHarness();

  await h.exec('declare -i num=2+3*4');
  assert.deepEqual((await h.exec('echo $num')).out, ['14']);
  await h.exec('declare -u up=hello');
  assert.deepEqual((await h.exec('echo $up')).out, ['HELLO']);
  await h.exec('declare -l low=WORLD');
  assert.deepEqual((await h.exec('echo $low')).out, ['world']);
  await h.exec('declare -a arr=(one two three)');
  assert.deepEqual((await h.exec('echo ${arr[1]} ${#arr[@]}')).out, ['two 3']);
  await h.exec('export MY_EXPORT=abc');
  assert.equal(h.runtime.env.get('MY_EXPORT'), 'abc');

  // readonly protection
  await h.exec('readonly CONST=42');
  assert.equal((await h.exec('readonly CONST=99')).status, 1);
  assert.equal((await h.exec('unset CONST')).status, 1);

  // local outside function errors
  assert.equal((await h.exec('local x=1')).status, 1);

  // let arithmetic and status
  assert.equal((await h.exec('let "x=5" "x++"')).status, 0);
  assert.deepEqual((await h.exec('echo $((x * 2 + 2**3))')).out, ['20']);
  assert.equal((await h.exec('let "0"')).status, 1);

  // Parameter expansion & single quote suppression
  assert.deepEqual((await h.exec('echo ${UNSET:-fallback}')).out, ['fallback']);
  assert.deepEqual((await h.exec("echo '$num'")).out, ['$num']);
  assert.deepEqual((await h.exec('echo ${up,,}')).out, ['hello']);

  // set -o / +o / -x / -u / -C
  assert.equal((await h.exec('set -o pipefail')).status, 0);
  assert.equal(h.runtime.bash.options.pipefail, true);
  assert.equal((await h.exec('set +o pipefail')).status, 0);
  assert.equal(h.runtime.bash.options.pipefail, false);

  // shopt
  assert.equal((await h.exec('shopt -s nullglob')).status, 0);
  assert.equal((await h.exec('shopt -q nullglob')).status, 0);
  assert.equal((await h.exec('shopt -u nullglob')).status, 0);
  assert.equal((await h.exec('shopt -q nullglob')).status, 1);

  // unset
  await h.exec('unset MY_EXPORT');
  assert.deepEqual((await h.exec('echo ${MY_EXPORT:-gone}')).out, ['gone']);
});

test('Phase 3: printf, read, mapfile/readarray, test, [', async () => {
  const h = makeHarness();

  // printf & -v
  assert.deepEqual((await h.exec('printf "%s:%04d:%x" hi 7 255')).out, ['hi:0007:ff']);
  await h.exec('printf -v formatted "%s!" ok');
  assert.deepEqual((await h.exec('echo $formatted')).out, ['ok!']);

  // read with here-string <<<
  await h.exec('read -r first second <<< "hello world rest"');
  assert.deepEqual((await h.exec('echo "$first|$second"')).out, ['hello|world rest']);

  // mapfile / readarray from pipe
  await h.exec('cat apps/notes/todo.txt | mapfile -t items');
  assert.deepEqual((await h.exec('echo ${items[0]} ${items[2]} ${#items[@]}')).out, ['alpha gamma 3']);
  await h.exec('cat apps/notes/todo.txt | readarray -t -s 1 -n 1 slice');
  assert.deepEqual((await h.exec('echo ${slice[0]}')).out, ['beta']);

  // test and [
  assert.equal((await h.exec('test -f README.md')).status, 0);
  assert.equal((await h.exec('test -d apps/paint')).status, 0);
  assert.equal((await h.exec('[ 10 -gt 2 -a "a" = "a" ]')).status, 0);
  assert.equal((await h.exec('[ 10 -lt 2 ]')).status, 1);
  assert.equal((await h.exec('[ 1 = 1')).status, 2); // missing ]
});

test('Phase 4: source/., eval, exec, functions, loops, return/break/continue/shift, getopts, trap, caller, builtin, command', async () => {
  const h = makeHarness();

  // .sh script with function, local, if/elif/else, for, while, break/continue, case, caller
  const script = [
    '#!/usr/bin/env bash',
    'greet() {',
    '  local name=$1',
    '  echo "hi $name"',
    '  caller 0',
    '  return 7',
    '}',
    'greet carn',
    'echo "rc=$?"',
    'for x in 1 2 3 4; do',
    '  if [[ $x == 2 ]]; then continue; fi',
    '  if [[ $x == 4 ]]; then break; fi',
    '  echo "for=$x"',
    'done',
    'case foo in',
    '  bar) echo no;;',
    '  f*) echo case=ok;;',
    'esac',
    'shift',
    'echo "arg1=$1"'
  ].join('\n');
  h.fs.writeFile('/demo.sh', script, false);

  const res = await h.exec('source demo.sh drop keep');
  assert.ok(res.out.includes('hi carn'));
  assert.ok(res.out.some((l) => l.includes('greet')));
  assert.ok(res.out.includes('rc=7'));
  assert.ok(res.out.includes('for=1'));
  assert.ok(!res.out.includes('for=2'));
  assert.ok(res.out.includes('for=3'));
  assert.ok(!res.out.includes('for=4'));
  assert.ok(res.out.includes('case=ok'));
  assert.ok(res.out.includes('arg1=keep'));

  // eval via shell parser (no JS eval)
  await h.exec('eval "echo from-eval"');
  assert.deepEqual((await h.exec('echo $(echo sub-ok)')).out, ['sub-ok']);

  // getopts
  await h.exec('OPTIND=1');
  assert.equal((await h.exec('getopts "ab:" opt -a -b val')).status, 0);
  assert.deepEqual((await h.exec('echo $opt')).out, ['a']);
  assert.equal((await h.exec('getopts "ab:" opt -a -b val')).status, 0);
  assert.deepEqual((await h.exec('echo "$opt:$OPTARG"')).out, ['b:val']);

  // trap
  await h.exec('trap "echo trapped" ERR');
  assert.ok((await h.exec('trap -p ERR')).out[0].includes('trapped'));
  await h.exec('trap - ERR');

  // builtin & command
  assert.deepEqual((await h.exec('builtin echo direct')).out, ['direct']);
  assert.deepEqual((await h.exec('command -v cd')).out, ['cd']);
  assert.ok((await h.exec('command -V cd')).out[0].includes('builtin'));
});

test('Phase 5: background jobs (&), jobs, bg, fg, disown, wait, kill, ulimit, umask, times', async () => {
  const h = makeHarness();

  const bgRes = await h.exec('echo async-job &');
  assert.equal(bgRes.status, 0);
  assert.ok(bgRes.out.some((l) => /^\[\d+\] \d+$/.test(l)));

  assert.equal((await h.exec('wait')).status, 0);
  assert.equal(h.runtime.registry.suspend, undefined);

  // kill -l & desktop bridge fallback
  assert.ok((await h.exec('kill -l')).out[0].includes('SIGTERM'));
  assert.ok((await h.exec('kill 4242')).out[0].includes('4242'));
  assert.equal(h.parentCalls.some((c) => c.action === 'task-cmd' && c.subcmd === 'kill'), true);

  // ulimit -f enforcement
  assert.equal((await h.exec('ulimit -f 0')).status, 0);
  const blocked = h.fs.writeFile('/too-big.txt', 'hello', false);
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /File size limit exceeded/i);
  await h.exec('ulimit -f unlimited');

  // umask
  assert.deepEqual((await h.exec('umask')).out, ['0022']);
  assert.deepEqual((await h.exec('umask -S')).out, ['u=rwx,g=rx,o=rx']);
  await h.exec('umask 0027');
  assert.deepEqual((await h.exec('umask')).out, ['0027']);

  // times
  const tRes = await h.exec('times');
  assert.equal(tRes.out.length, 2);
  assert.match(tRes.out[0], /^\d+m\d+\.\d{3}s/);
});

test('Phase 6: bind, compgen, complete, compopt, enable, hash, fc conflict', async () => {
  const h = makeHarness();

  // bind
  await h.exec('bind -s C-x:"echo hi"');
  assert.ok((await h.exec('bind -p')).out.some((l) => l.includes('C-x')));
  assert.ok((await h.exec('bind -l')).out.includes('clear-screen'));
  await h.exec('bind -r C-x');

  // compgen / complete / compopt
  assert.deepEqual((await h.exec('compgen -W "start stop status" st')).out, ['start', 'status', 'stop']);
  await h.exec('complete -W "alpha beta" mytool');
  assert.deepEqual(h.runtime.bash.getCompletionsFor('mytool', 'a'), ['alpha']);
  assert.equal((await h.exec('compopt -o nospace')).status, 0);

  // enable -n
  await h.exec('enable -n printf');
  assert.equal((await h.exec('printf hi')).status, 1);
  assert.equal((await h.exec('builtin printf hi')).status, 0);
  await h.exec('enable printf');
  assert.deepEqual((await h.exec('printf hi')).out, ['hi']);

  // hash
  h.fs.writeFile('/mycmd.sh', 'echo ok\n', false);
  assert.equal((await h.exec('hash mycmd')).status, 0);
  assert.deepEqual((await h.exec('hash -t mycmd')).out, ['/mycmd.sh']);
  await h.exec('hash -r');
  assert.ok((await h.exec('hash')).out[0].includes('empty'));

  // fc conflict: Bash history vs CMD diff
  await h.exec('history -s "echo old"');
  const fcList = await h.exec('fc -l -1');
  assert.ok(fcList.out.some((l) => l.includes('echo old')));
  h.fs.writeFile('/f1.txt', 'one\n', false);
  h.fs.writeFile('/f2.txt', 'ONE\n', false);
  assert.ok((await h.exec('fc /i f1.txt f2.txt')).out.some((l) => /no differences/i.test(l)));
});

test('Regression: IFS hyphen, arithmetic short-circuit, and escaped backslash before closing quote', async () => {
  const h = makeHarness();

  // IFS containing '-' must not throw invalid regex range
  await h.exec('export IFS="z-a"');
  const readRes = await h.exec('read x y <<< "foo-bar"');
  assert.equal(readRes.status, 0);
  const ifsRes = await h.exec('echo "$x:$y"');
  assert.equal(ifsRes.status, 0);
  assert.deepEqual(ifsRes.out, ['foo:b r']);

  // Short-circuit &&, ||, ?: must not evaluate divide-by-zero or skipped side-effects
  const scRes = await h.exec('echo $((0 && 1/0)) $((1 || 1/0)) $((0 ? 1/0 : 5))');
  assert.equal(scRes.status, 0);
  assert.deepEqual(scRes.out, ['0 1 5']);

  // Escaped backslash before closing quote must close string cleanly before &&
  const escRes = await h.exec('echo "foo\\\\" && echo bar');
  assert.equal(escRes.status, 0);
  assert.equal(escRes.out.length, 2);
  assert.equal(escRes.out[1], 'bar');
});
