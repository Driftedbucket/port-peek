const test = require('node:test');
const assert = require('node:assert');
const view = require('../src/renderer/view-helpers');

const entry = (over = {}) => ({
  port: 3000, pid: 4242, title: 'corner-shop', group: 'dev', exposed: false,
  process: { name: 'node.exe', command: 'node server.js' }, project: { root: 'C:\\code\\corner-shop', stack: 'Next.js' }, ...over,
});

test('uptime reads naturally', () => {
  const min = 60_000;
  assert.equal(view.uptime(0, min), '');
  assert.equal(view.uptime(1, 2), 'just now');
  assert.equal(view.uptime(1, 1 + 59 * min), '59 min');
  assert.equal(view.uptime(1, 1 + 60 * min), '1 h');
  assert.equal(view.uptime(1, 1 + 24 * 60 * min), '1 day');
  assert.equal(view.uptime(1, 1 + 72 * 60 * min), '3 days');
});

test('digits match the start of a port or a whole pid', () => {
  assert.ok(view.matches(entry(), '30'));
  assert.ok(view.matches(entry(), ':3000'));
  assert.ok(view.matches(entry(), '4242'));
  assert.ok(!view.matches(entry(), '42'));
});

test('words match project, program and stack', () => {
  for (const q of ['shop', 'NODE', 'next', '', ' server.js ']) assert.ok(view.matches(entry(), q), q);
  assert.ok(!view.matches(entry({ project: null }), 'next'));
});

test('portVerdict answers whether a port is free', () => {
  assert.deepEqual(view.portVerdict([entry()], '3000'), { port: 3000, free: false });
  assert.deepEqual(view.portVerdict([entry()], ':3001'), { port: 3001, free: true });
  assert.equal(view.portVerdict([], 'shop'), null);
  assert.equal(view.portVerdict([], '70000'), null);
});

test('summary counts projects, not ports', () => {
  assert.equal(view.summary([]), 'No projects are using a port');
  assert.equal(view.summary([entry(), entry({ port: 3001 })]), '1 project is using 2 ports');
  assert.equal(view.summary([entry(), entry({ title: 'b' })]), '2 projects are using 2 ports');
});

test('hash is steady and spreads', () => {
  assert.equal(view.hash('a'), view.hash('a'));
  assert.ok(new Set(['shop', 'api', 'web', 'docs', 'blog', 'map'].map((n) => view.hash(n) % 6)).size > 2);
});
