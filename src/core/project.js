const fs = require('fs');
const os = require('os');
const path = require('path');

const MANIFESTS = [
  'package.json', 'deno.json', 'pyproject.toml', 'requirements.txt', 'manage.py', 'Pipfile', 'composer.json',
  'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'Gemfile', 'mix.exs',
];
// Folder names that say nothing on their own, so the parent folder is shown too.
const GENERIC = new Set(['app', 'apps', 'api', 'backend', 'client', 'frontend', 'server', 'site', 'src', 'ui', 'web', 'www']);
// Anything below these is an installed tool, not somebody's project.
const TOOL_DIRS = new Set(['node_modules', 'site-packages', 'appdata', 'program files', 'program files (x86)', 'programdata', 'windows', '.vscode', '.cursor']);

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function createProjectFinder({ home = os.homedir(), exists = fs.existsSync, readFile = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  // The home folder and everything above it can hold a stray .git or package.json. Treating that as
  // a project would claim every process on the machine.
  const tooBroad = (dir) => isInside(home, dir);

  function usable(dir) {
    if (!dir || !path.isAbsolute(dir) || tooBroad(dir)) return false;
    const parts = dir.toLowerCase().split(/[\\/]+/);
    return !parts.some((part) => TOOL_DIRS.has(part));
  }

  function stack(dir, command) {
    const read = (name) => {
      try { return readFile(path.join(dir, name)); } catch { return ''; }
    };
    return detectStack(command, read);
  }

  // Walk up from `dir`: the nearest manifest is the project, the nearest .git its repository.
  function fromDir(dir, command = '') {
    if (!usable(dir)) return null;
    let manifest = null;
    let repo = null;
    for (let at = path.resolve(dir); !tooBroad(at); at = path.dirname(at)) {
      if (!manifest && MANIFESTS.some((name) => exists(path.join(at, name)))) manifest = at;
      if (exists(path.join(at, '.git'))) { repo = at; break; }
      if (path.dirname(at) === at) break;
    }
    const root = manifest || repo;
    if (!root) return null;
    return { name: nameFor(root, repo), root, stack: stack(root, command) };
  }

  function nameFor(root, repo) {
    const base = path.basename(root);
    if (repo && repo !== root) return `${path.basename(repo)}/${path.relative(repo, root).split(path.sep).join('/')}`;
    const parent = path.dirname(root);
    if (GENERIC.has(base.toLowerCase()) && !tooBroad(parent)) return `${path.basename(parent)}/${base}`;
    return base;
  }

  // Where was it started, then which files does its command line mention, then where is the program?
  function find({ cwd, command, exe }) {
    const clean = (dir) => dir && dir.replace(/(?<=[^:\\/])[\\/]+$/, '');
    const found = fromDir(clean(cwd), command)
      || first(pathsIn(command), (file) => fromDir(stripModules(path.dirname(file)), command))
      || (exe ? fromDir(path.dirname(exe), command) : null);
    if (found) return found;
    // No manifest anywhere (say `python -m http.server`): the folder itself is still the best answer.
    const dir = clean(cwd);
    return usable(dir) && path.dirname(dir) !== dir ? { name: path.basename(dir), root: dir, stack: stack(dir, command) } : null;
  }

  return { find };
}

function first(items, fn) {
  for (const item of items) {
    const result = fn(item);
    if (result) return result;
  }
  return null;
}

// Absolute paths in a command line, quoted or not.
function pathsIn(command) {
  const found = [];
  for (const m of (command || '').matchAll(/"([^"]+)"|'([^']+)'|(\S+)/g)) {
    const value = (m[1] || m[2] || m[3]).replace(/^--?[\w-]+=/, '');
    if (path.isAbsolute(value)) found.push(value);
  }
  return found;
}

// C:\shop\node_modules\vite\bin belongs to C:\shop.
function stripModules(dir) {
  return dir.replace(/[\\/](node_modules|\.venv|venv|env)([\\/].*)?$/i, '');
}

const COMMAND_STACKS = [
  [/[\\/ ]next[\\/ ]|start-server\.js/, 'Next.js'],
  [/[\\/ ]nuxt|nuxi/, 'Nuxt'],
  [/react-scripts/, 'Create React App'],
  [/[\\/ ]astro/, 'Astro'],
  [/@angular|\bng(\.js)?["']? serve/, 'Angular'],
  [/\bexpo\b|[\\/]metro[\\/]/, 'Expo'],
  [/storybook/, 'Storybook'],
  [/[\\/ ]vite\b/, 'Vite'],
  [/webpack/, 'webpack'],
  [/manage\.py/, 'Django'],
  [/uvicorn|fastapi/, 'FastAPI'],
  [/\bflask\b/, 'Flask'],
  [/jupyter/, 'Jupyter'],
  [/http\.server/, 'Python file server'],
  [/artisan|laravel/, 'Laravel'],
  [/spring-boot|springframework/, 'Spring Boot'],
  [/\brails\b|puma/, 'Rails'],
];
const DEPENDENCY_STACKS = [
  ['next', 'Next.js'], ['nuxt', 'Nuxt'], ['@nestjs/core', 'NestJS'], ['astro', 'Astro'], ['@sveltejs/kit', 'SvelteKit'],
  ['@angular/core', 'Angular'], ['expo', 'Expo'], ['fastify', 'Fastify'], ['express', 'Express'], ['vite', 'Vite'],
];

// What the server is built with, or null. The command is more exact than the list of dependencies.
function detectStack(command, read) {
  for (const [pattern, name] of COMMAND_STACKS) if (pattern.test(command || '')) return name;
  try {
    const pkg = JSON.parse(read('package.json') || '{}');
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const [dep, name] of DEPENDENCY_STACKS) if (deps[dep]) return name;
  } catch { /* unreadable package.json: no guess */ }
  if (/spring-boot/.test(read('pom.xml') + read('build.gradle') + read('build.gradle.kts'))) return 'Spring Boot';
  return null;
}

module.exports = { createProjectFinder, detectStack, pathsIn };
