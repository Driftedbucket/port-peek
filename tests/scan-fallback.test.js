const test = require('node:test');
const assert = require('node:assert');
const { parseNetstat, parseTasklist } = require('../src/core/scan/windows-fallback');
const { createScanner } = require('../src/core/scan');

test('parseNetstat keeps listeners only, whatever the language', () => {
  const text = [
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1756',
    '  TCP    127.0.0.1:3000         0.0.0.0:0              ABHÖREN         42',
    '  TCP    10.0.0.5:50123         1.2.3.4:443            ESTABLISHED     99',
    '  TCP    [::1]:5173             [::]:0                 LISTENING       77',
  ].join('\r\n');
  assert.deepEqual(parseNetstat(text), [
    { port: 135, pid: 1756, address: '0.0.0.0' },
    { port: 3000, pid: 42, address: '127.0.0.1' },
    { port: 5173, pid: 77, address: '::1' },
  ]);
});

test('parseTasklist reads names and pids', () => {
  const [p] = parseTasklist('"node.exe","42","Console","1","50,000 K"\r\n');
  assert.equal(p.name, 'node.exe');
  assert.equal(p.pid, 42);
});

test('falls back per failed scan and gives up on the helper after three', async () => {
  let tries = 0;
  const scanner = createScanner({
    platform: 'win32',
    helper: { scan: async () => { tries++; throw new Error('blocked'); }, stop() {} },
    fallback: async () => ({ listeners: [], processes: [], limited: true }),
  });
  const log = console.error;
  console.error = () => {};
  try {
    for (let i = 0; i < 5; i++) assert.equal((await scanner.scan()).limited, true);
  } finally {
    console.error = log;
  }
  assert.equal(tries, 3);
});
