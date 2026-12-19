const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createProjectFinder, detectStack, pathsIn } = require('../src/core/project');

// A pretend home folder on disk, so the tests hold on every platform.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-home-'));
test.after(() => fs.rmSync(home, { recursive: true, force: true }));
const at = (...p) => path.join(home, ...p);
function put(file, text = '') {
  fs.mkdirSync(path.dirname(at(file)), { recursive: true });
  fs.writeFileSync(at(file), text);
}
// On Windows the temp folder is inside AppData, which the finder skips; map to a neutral root.
const virtual = path.resolve('/pp-home');
const real = (p) => p.replace(virtual, home);
const finder = createProjectFinder({
  home: virtual,
  exists: (p) => fs.existsSync(real(p)),
  readFile: (p) => fs.readFileSync(real(p), 'utf8'),
});
const v = (...p) => path.join(virtual, ...p);

put('.git/HEAD');
put('package.json', '{}');
put('code/shop/.git/HEAD');
put('code/shop/package.json', '{"dependencies":{"express":"4"}}');
put('code/shop/packages/web/package.json', '{"devDependencies":{"vite":"7"}}');
put('code/booking/frontend/package.json', '{}');
put('Downloads/file.txt');

test('names the project after its folder', () => {
  const p = finder.find({ cwd: v('code', 'shop', 'src') + path.sep, command: 'node server.js' });
  assert.equal(p.name, 'shop');
  assert.equal(p.root, v('code', 'shop'));
  assert.equal(p.stack, 'Express');
});

test('a package inside a repository shows both', () => {
  const p = finder.find({ cwd: v('code', 'shop', 'packages', 'web'), command: 'node' });
  assert.equal(p.name, 'shop/packages/web');
  assert.equal(p.stack, 'Vite');
});

test('a generic folder name gets its parent', () => {
  assert.equal(finder.find({ cwd: v('code', 'booking', 'frontend') }).name, 'booking/frontend');
});

test('a repository or package.json in the home folder is not a project', () => {
  assert.equal(finder.find({ cwd: virtual }), null);
  assert.equal(finder.find({ cwd: v('Downloads') }).root, v('Downloads'));
});

test('falls back to paths in the command line', () => {
  const script = v('code', 'shop', 'node_modules', 'vite', 'bin', 'vite.js');
  const p = finder.find({ cwd: virtual, command: `node "${script}" --port 3000` });
  assert.equal(p.root, v('code', 'shop'));
  assert.equal(p.stack, 'Vite');
});

test('tool folders are never projects', () => {
  assert.equal(finder.find({ cwd: v('AppData', 'Local', 'Programs', 'Tool') }), null);
  assert.equal(finder.find({ cwd: v('.vscode', 'extensions', 'x') }), null);
});

test('nothing known gives null', () => {
  assert.equal(finder.find({ cwd: null, command: null, exe: null }), null);
});

test('detectStack prefers the command over dependencies', () => {
  assert.equal(detectStack('python manage.py runserver', () => ''), 'Django');
  assert.equal(detectStack('node x.js', () => 'not json'), null);
  assert.equal(detectStack('python -m uvicorn main:app', () => ''), 'FastAPI');
});

test('pathsIn handles quotes and flags', () => {
  const a = v('a b', 'c.js');
  const b = v('d.js');
  assert.deepEqual(pathsIn(`node "${a}" --config=${b} rel.js`), [a, b]);
});
