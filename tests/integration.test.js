// Runs the real scanner against real servers on whichever system the tests run on.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createScanner } = require('../src/core/scan');
const { createMonitor } = require('../src/core/monitor');
const { createProjectFinder } = require('../src/core/project');

// Inside the repository rather than the temp folder: on Windows that is in AppData, where nothing
// counts as a project. The name checks that spaces and non-ASCII letters survive the trip.
const dir = path.join(__dirname, '..', 'out', 'café shop');
fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), '{"dependencies":{"express":"*"}}');
fs.writeFileSync(path.join(dir, 'server.js'), `
  const s = require('http').createServer((q, r) => r.end('hi'));
  s.listen(0, '127.0.0.1', () => console.log(s.address().port));
`);

test('finds a real server, names its project and kills it', { timeout: 60_000 }, async (t) => {
  const child = spawn(process.execPath, ['server.js'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
  const scanner = createScanner();
  t.after(() => { child.kill(); scanner.stop(); });
  const port = Number(String((await once(child.stdout, 'data'))[0]));
  const exited = once(child, 'exit');

  const monitor = createMonitor({ scanner, findProject: createProjectFinder().find, onUpdate() {} });
  await monitor.refresh();
  const { listeners, limited, error } = monitor.latest();
  assert.equal(error, null);
  assert.equal(limited, false);
  const entry = listeners.find((l) => l.port === port);
  assert.ok(entry, `port ${port} should be listed`);
  assert.equal(entry.pid, child.pid);
  assert.equal(entry.title, 'café shop');
  assert.equal(entry.project.stack, 'Express');
  assert.equal(entry.exposed, false);
  assert.ok(Math.abs(Date.now() - entry.process.started) < 60_000, 'start time is recent');

  assert.deepEqual(await monitor.kill(entry.id), { ok: true });
  await exited;
  assert.ok(!monitor.latest().listeners.some((l) => l.port === port));
});
