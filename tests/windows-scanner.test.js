const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createWindowsScanner } = require('../src/core/scan/windows');

function fakeHelper(onRequest) {
  const proc = new EventEmitter();
  proc.stdin = new PassThrough();
  proc.stdout = new PassThrough();
  proc.stderr = new PassThrough();
  proc.killed = false;
  proc.kill = () => { proc.killed = true; };
  proc.stdin.on('data', () => onRequest(proc));
  return proc;
}

test('resolves with the JSON line and ignores the banner', async () => {
  const s = createWindowsScanner({
    spawnProcess: () => fakeHelper((p) => p.stdout.write('ready\r\n{"listeners":[],"processes":[]}\r\n')),
  });
  assert.deepEqual(await s.scan(), { listeners: [], processes: [] });
});

test('joins a line that arrives in pieces', async () => {
  const s = createWindowsScanner({
    spawnProcess: () => fakeHelper((p) => {
      p.stdout.write('{"listeners":[{"po');
      setImmediate(() => p.stdout.write('rt":3000}]}\n'));
    }),
  });
  assert.equal((await s.scan()).listeners[0].port, 3000);
});

test('concurrent scans share one request', async () => {
  let requests = 0;
  const s = createWindowsScanner({
    spawnProcess: () => fakeHelper((p) => { requests++; p.stdout.write('{"listeners":[]}\n'); }),
  });
  await Promise.all([s.scan(), s.scan()]);
  assert.equal(requests, 1);
});

test('reuses the helper, and replaces it after it exits', async () => {
  const spawned = [];
  const s = createWindowsScanner({
    spawnProcess: () => {
      const p = fakeHelper((proc) => proc.stdout.write('{"listeners":[]}\n'));
      spawned.push(p);
      return p;
    },
  });
  await s.scan();
  await s.scan();
  assert.equal(spawned.length, 1);
  spawned[0].emit('exit', 1);
  await s.scan();
  assert.equal(spawned.length, 2);
});

test('a hung helper times out and is killed', async () => {
  let proc;
  const s = createWindowsScanner({ timeoutMs: 20, spawnProcess: () => (proc = fakeHelper(() => {})) });
  await assert.rejects(s.scan(), /timed out/);
  assert.ok(proc.killed);
});

test('an error answer rejects', async () => {
  const s = createWindowsScanner({ spawnProcess: () => fakeHelper((p) => p.stdout.write('{"error":"nope"}\n')) });
  await assert.rejects(s.scan(), /nope/);
});
