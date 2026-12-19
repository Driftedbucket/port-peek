const test = require('node:test');
const assert = require('node:assert');
const { parseLsofListeners, parseLsofCwd, parsePs, parseComm } = require('../src/core/scan/unix');

test('parseLsofListeners assigns sockets to the process above them', () => {
  assert.deepEqual(parseLsofListeners('p10\nf5\nn*:3000\nf6\nn[::1]:3001\np20\nf7\nn127.0.0.1:5432\n'), [
    { port: 3000, pid: 10, address: '0.0.0.0' },
    { port: 3001, pid: 10, address: '::1' },
    { port: 5432, pid: 20, address: '127.0.0.1' },
  ]);
});

test('parseLsofCwd maps pids to folders', () => {
  const cwds = parseLsofCwd('p10\nfcwd\nn/home/me/my shop\np20\nfcwd\nn/\n');
  assert.equal(cwds.get(10), '/home/me/my shop');
  assert.equal(cwds.get(20), '/');
});

test('parsePs reads start time and the whole command', () => {
  const p = parsePs('   10     1 Sat Dec  9 14:49:02 2026 node /srv/app/server.js --port 3000\n').get(10);
  assert.equal(p.ppid, 1);
  assert.equal(p.started, new Date(2026, 11, 9, 14, 49, 2).getTime());
  assert.equal(p.command, 'node /srv/app/server.js --port 3000');
});

test('parseComm keeps paths with spaces whole', () => {
  assert.equal(parseComm(' 7 /Applications/My App.app/Contents/MacOS/My App\n').get(7), '/Applications/My App.app/Contents/MacOS/My App');
});

test('parseLsofCwd decodes escaped non-ASCII letters', () => {
  assert.equal(parseLsofCwd('p10\nfcwd\nn/home/me/caf\\xc3\\xa9 shop\n').get(10), '/home/me/café shop');
});
