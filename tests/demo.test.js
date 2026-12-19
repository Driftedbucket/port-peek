const test = require('node:test');
const assert = require('node:assert');
const { createDemoWorld } = require('../src/core/demo');
const { createMonitor } = require('../src/core/monitor');

function demo() {
  const world = createDemoWorld();
  return { world, monitor: createMonitor({ ...world, onUpdate() {}, retryMs: 1 }) };
}
const ports = (monitor) => monitor.latest().listeners.map((l) => l.port);

test('the demo has every kind of entry', async () => {
  const { monitor } = demo();
  await monitor.refresh();
  const groups = new Set(monitor.latest().listeners.map((l) => l.group));
  assert.deepEqual([...groups].sort(), ['app', 'dev', 'system']);
});

test('kills in the demo go through the real killer', async () => {
  const { monitor } = demo();
  await monitor.refresh();
  const vite = monitor.latest().listeners.find((l) => l.port === 5173);
  assert.equal((await monitor.kill(vite.id)).ok, true);
  assert.ok(!ports(monitor).includes(5173));
  const system = monitor.latest().listeners.find((l) => l.port === 135);
  assert.equal((await monitor.kill(system.id)).ok, false);
});

test('stopping nodemon is offered for the API and frees its port', async () => {
  const { monitor } = demo();
  await monitor.refresh();
  const api = monitor.latest().listeners.find((l) => l.port === 4000);
  assert.equal(api.launcher.name, 'nodemon');
  assert.equal((await monitor.killLauncher(api.id)).ok, true);
  assert.ok(!ports(monitor).includes(4000));
});

test('visitors arrive and leave', async () => {
  const { world, monitor } = demo();
  await monitor.refresh();
  const before = ports(monitor).length;
  world.step();
  await monitor.refresh();
  assert.equal(ports(monitor).length, before + 1);
  world.step();
  await monitor.refresh();
  assert.equal(ports(monitor).length, before);
});
