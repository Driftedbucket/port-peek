const test = require('node:test');
const assert = require('node:assert');
const { createMonitor } = require('../src/core/monitor');

const findProject = () => ({ name: 'shop', root: '/shop', stack: null });
const scanOf = (...pids) => ({
  listeners: pids.map((pid) => ({ port: 3000, pid, address: '::' })),
  processes: pids.map((pid) => ({ pid, ppid: 1, name: 'node', started: pid, exe: null, command: 'node x', cwd: null })),
});

function setup(first) {
  const state = { scan: first, updates: [], comebacks: [], time: 0 };
  const monitor = createMonitor({
    scanner: { scan: async () => { if (state.scan instanceof Error) throw state.scan; return state.scan; }, stop() {} },
    findProject,
    now: () => state.time,
    end: async () => { state.scan = scanOf(); },
    retryMs: 1,
    onUpdate: (u) => state.updates.push(u),
    onComeback: (l) => state.comebacks.push(l),
  });
  return { monitor, state };
}

test('reports only when something changed', async () => {
  const { monitor, state } = setup(scanOf(101));
  await monitor.refresh();
  await monitor.refresh();
  assert.equal(state.updates.length, 1);
  state.scan = scanOf(102);
  await monitor.refresh();
  assert.equal(state.updates.length, 2);
});

test('a failed scan keeps the last list and adds the error', async () => {
  const { monitor, state } = setup(scanOf(101));
  await monitor.refresh();
  state.scan = new Error('boom');
  await monitor.refresh();
  const last = state.updates.at(-1);
  assert.equal(last.error, 'boom');
  assert.equal(last.listeners.length, 1);
});

test('kills by id and publishes the new list', async () => {
  const { monitor, state } = setup(scanOf(101));
  await monitor.refresh();
  assert.equal((await monitor.kill('3000:101')).ok, true);
  assert.equal(state.updates.at(-1).listeners.length, 0);
});

test('reports a server that comes back, once', async () => {
  const { monitor, state } = setup(scanOf(101));
  await monitor.refresh();
  await monitor.kill('3000:101');
  state.scan = scanOf(102);
  await monitor.refresh();
  await monitor.refresh();
  assert.deepEqual(state.comebacks.map((l) => l.pid), [102]);
});

test('a restart long after the kill is not a comeback', async () => {
  const { monitor, state } = setup(scanOf(101));
  await monitor.refresh();
  await monitor.kill('3000:101');
  state.time = 60_000;
  state.scan = scanOf(102);
  await monitor.refresh();
  assert.equal(state.comebacks.length, 0);
});

test('an unknown id is not an error', async () => {
  const { monitor } = setup(scanOf(101));
  assert.equal((await monitor.kill('1:1')).ok, true);
});
