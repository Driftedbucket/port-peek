const test = require('node:test');
const assert = require('node:assert');
const { groupOf, friendlyName, isDocker } = require('../src/core/classify');

const group = (name, exe) => groupOf({ name, exe });

test('language runtimes are dev servers even when installed in Program Files', () => {
  assert.equal(group('node.exe', 'C:\\Program Files\\nodejs\\node.exe'), 'dev');
  assert.equal(group('python3.12', '/usr/bin/python3.12'), 'dev');
});

test('programs from your own folders are dev servers', () => {
  assert.equal(group('api.exe', 'C:\\Users\\me\\code\\api\\target\\debug\\api.exe'), 'dev');
  assert.equal(group('main.exe', 'C:\\Users\\me\\AppData\\Local\\Temp\\go-build12\\b001\\exe\\main.exe'), 'dev');
});

test('installed programs and databases are apps', () => {
  assert.equal(group('mysqld.exe', null), 'app');
  assert.equal(group('Code.exe', 'C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe'), 'app');
  assert.equal(group('mystery.exe', null), 'app');
});

test('Windows and Unix internals are system', () => {
  assert.equal(group('svchost.exe', null), 'system');
  assert.equal(group('System', null), 'system');
  assert.equal(group('anything.exe', 'C:\\Windows\\System32\\anything.exe'), 'system');
  assert.equal(group('launchd', '/sbin/launchd'), 'system');
});

test('friendly names', () => {
  assert.equal(friendlyName('mysqld.exe'), 'MySQL');
  assert.equal(friendlyName('Thing.exe'), 'Thing');
  assert.equal(friendlyName(null), 'Unknown process');
});

test('docker proxies are recognised', () => {
  assert.ok(isDocker('com.docker.backend.exe'));
  assert.ok(!isDocker('node.exe'));
});
