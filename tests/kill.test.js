const test = require('node:test');
const assert = require('node:assert');
const { createKiller } = require('../src/core/kill');

const entry = (over = {}) => ({
  id: '3000:10', port: 3000, pid: 10, title: 'shop', protected: null, launcher: null,
  targets: [{ pid: 10, started: 5, name: 'node.exe' }], ...over,
});

function world(initial, { deny = false, stubborn = false } = {}) {
  let listeners = [initial].flat();
  const ended = [];
  const killer = createKiller({
    platform: 'win32',
    retries: 2,
    retryMs: 1,
    list: async () => listeners,
    end: async (pid) => {
      if (deny) throw Object.assign(new Error('x'), { code: 'DENIED' });
      ended.push(pid);
      if (!stubborn) listeners = listeners.filter((l) => !l.targets.some((t) => t.pid === pid));
    },
  });
  return { killer, ended };
}

test('ends the process and confirms the port is free', async () => {
  const { killer, ended } = world(entry());
  assert.deepEqual(await killer.kill(entry()), { ok: true });
  assert.deepEqual(ended, [10]);
});

test('never touches a reused pid', async () => {
  const { killer, ended } = world(entry({ targets: [{ pid: 10, started: 999, name: 'node.exe' }] }));
  const result = await killer.kill(entry());
  assert.equal(result.ok, false);
  assert.deepEqual(ended, []);
});

test('refuses protected entries even when the caller says otherwise', async () => {
  const { killer, ended } = world(entry({ protected: 'no' }));
  assert.deepEqual(await killer.kill(entry({ protected: null })), { ok: false, message: 'no' });
  assert.deepEqual(ended, []);
});

test('a port that is already free counts as success', async () => {
  assert.equal((await world([]).killer.kill(entry())).ok, true);
});

test('explains a refusal and a process that will not go', async () => {
  assert.match((await world(entry(), { deny: true }).killer.kill(entry())).message, /administrator/);
  assert.match((await world(entry(), { stubborn: true }).killer.kill(entry())).message, /still holding/);
});

test('killLauncher ends the launcher, then whatever is left on the port', async () => {
  const e = entry({ launcher: { pid: 7, started: 1, name: 'nodemon' } });
  const { killer, ended } = world(e);
  assert.equal((await killer.killLauncher(e)).ok, true);
  assert.deepEqual(ended, [7, 10]);
});
