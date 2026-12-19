const test = require('node:test');
const assert = require('node:assert');
const { trayTemplate } = require('../src/main/tray-menu');

test('lists projects only, each with open and kill', () => {
  const calls = [];
  const menu = trayTemplate([
    { id: 'a', port: 3000, title: 'fish & chips', group: 'dev', protected: null },
    { id: 'b', port: 3306, title: 'MySQL', group: 'app', protected: null },
  ], { open: (id) => calls.push(['open', id]), kill: (id) => calls.push(['kill', id]) });
  assert.equal(menu[0].label, '3000  fish && chips');
  menu[0].submenu.forEach((item) => item.click());
  assert.deepEqual(calls, [['open', 'a'], ['kill', 'a']]);
  assert.equal(menu[1].type, 'separator');
});

test('says so when there are none', () => {
  assert.equal(trayTemplate([], {})[0].enabled, false);
});
