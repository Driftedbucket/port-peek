const test = require('node:test');
const assert = require('node:assert');
const { look, draw, KINDS } = require('../src/renderer/ships');

const dev = (title, port = 3000) => ({ title, port, group: 'dev' });

test('a project always gets the same ship', () => {
  assert.deepEqual(look(dev('shop', 3000)), look(dev('shop', 4000)));
});

test('projects get a mix of kinds and colours', () => {
  const looks = Array.from({ length: 60 }, (_, i) => look(dev(`project-${i}`)));
  assert.equal(new Set(looks.map((l) => l.kind)).size, KINDS.length);
  assert.ok(new Set(looks.map((l) => l.hull)).size >= 6);
});

test('apps and databases are grey tankers', () => {
  assert.equal(look({ title: 'MySQL', group: 'app' }).kind, 'tanker');
});

test('every kind can be drawn, with its port and nothing undefined', () => {
  for (let i = 0; i < 60; i++) {
    const svg = draw(dev(`project-${i}`, 5173));
    assert.match(svg, />5173</);
    assert.doesNotMatch(svg, /undefined|NaN/);
  }
});

test('only a number can reach the markup', () => {
  assert.doesNotMatch(draw({ title: 'x', group: 'dev', port: '<script>' }), /<script>/);
});
