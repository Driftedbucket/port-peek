const test = require('node:test');
const assert = require('node:assert');
const { buildListeners } = require('../src/core/listeners');

const proc = (pid, ppid, name, command = name, extra = {}) => ({ pid, ppid, name, command, started: pid * 1000, exe: null, cwd: null, ...extra });
const findProject = () => ({ name: 'shop', root: '/shop', stack: 'Vite' });
const build = (listeners, processes, opts) => buildListeners({ listeners, processes }, { findProject, ...opts });

test('merges the IPv4 and IPv6 sockets of one process and sorts by port', () => {
  const out = build(
    [{ port: 5173, pid: 10, address: '0.0.0.0' }, { port: 5173, pid: 10, address: '::' }, { port: 80, pid: 11, address: '127.0.0.1' }],
    [proc(10, 1, 'node.exe'), proc(11, 1, 'nginx.exe')],
  );
  assert.deepEqual(out.map((l) => l.port), [80, 5173]);
  assert.deepEqual(out[1].addresses, ['0.0.0.0', '::']);
  assert.equal(out[1].exposed, true);
  assert.equal(out[0].exposed, false);
});

test('two processes on one port stay separate', () => {
  const out = build([{ port: 3000, pid: 10, address: '0.0.0.0' }, { port: 3000, pid: 11, address: '::1' }], [proc(10, 1, 'node'), proc(11, 1, 'node')]);
  assert.equal(out.length, 2);
});

test('only dev servers get a project', () => {
  const out = build([{ port: 3000, pid: 10, address: '::' }, { port: 3306, pid: 11, address: '::' }], [proc(10, 1, 'node.exe'), proc(11, 1, 'mysqld.exe')]);
  assert.equal(out[0].title, 'shop');
  assert.equal(out[1].project, null);
  assert.equal(out[1].title, 'MySQL');
});

test('finds the outermost launcher through shells, and stops at the editor', () => {
  const [entry] = build([{ port: 3000, pid: 5, address: '::' }], [
    proc(1, 0, 'Code.exe'),
    proc(2, 1, 'powershell.exe'),
    proc(3, 2, 'node.exe', 'node C:\\npm\\npm-cli.js run dev'),
    proc(4, 3, 'cmd.exe', 'cmd /c nodemon server.js'),
    proc(6, 4, 'node.exe', 'node node_modules/nodemon/bin/nodemon.js server.js'),
    proc(5, 6, 'node.exe', 'node server.js'),
  ]);
  assert.deepEqual(entry.launcher, { pid: 3, started: 3000, name: 'npm' });
});

test('an unrelated parent is not a launcher', () => {
  const [entry] = build([{ port: 3000, pid: 5, address: '::' }], [proc(3, 1, 'node.exe', 'node my-agent.js'), proc(5, 3, 'node.exe', 'node server.js')]);
  assert.equal(entry.launcher, null);
});

test('a socket whose owner exited is traced to the children that inherited it', () => {
  const [entry] = build([{ port: 8000, pid: 99, address: '::' }], [proc(100, 99, 'python.exe'), proc(101, 99, 'python.exe')]);
  assert.equal(entry.orphaned, true);
  assert.deepEqual(entry.targets.map((t) => t.pid), [100, 101]);
});

test('WSL ports point you to WSL', () => {
  assert.match(build([{ port: 3000, pid: 10, address: '::1' }], [proc(10, 1, 'wslrelay.exe')])[0].protected, /inside WSL/);
});

test('system processes, Docker and port-peek itself are protected', () => {
  const out = build(
    [1, 2, 3, 4].map((i) => ({ port: i, pid: i * 10, address: '::' })),
    [proc(10, 1, 'svchost.exe'), proc(20, 1, 'com.docker.backend.exe'), proc(30, 1, 'node.exe'), proc(40, 1, 'node.exe')],
    { selfPids: new Set([30]) },
  );
  assert.match(out[0].protected, /operating system/);
  assert.match(out[1].protected, /container/);
  assert.match(out[2].protected, /port-peek itself/);
  assert.equal(out[3].protected, null);
});
