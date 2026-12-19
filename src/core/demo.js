// A pretend machine for demo mode. It plugs into the real monitor in place of the scanner, so
// everything above it, kills included, runs the same code. No real process is ever touched.
const MIN = 60_000;

function createDemoWorld({ now = Date.now } = {}) {
  let nextPid = 12_000;
  const parents = [];
  const servers = [];

  const folder = (name) => `C:\\code\\${name}`;
  function add(port, name, { project, stack, command, address = '127.0.0.1', up = 5 * MIN, launcher } = {}) {
    let ppid = 0;
    if (launcher) {
      ppid = nextPid++;
      parents.push({ pid: ppid, ppid: 0, started: now() - up, name: 'node.exe', exe: null, command: launcher, cwd: folder(project) });
    }
    const server = {
      port, address, stack, project,
      proc: {
        pid: nextPid++, ppid, started: now() - up, name, command: command || name,
        exe: name === 'node.exe' ? 'C:\\Program Files\\nodejs\\node.exe' : null,
        cwd: project ? folder(project) : null,
      },
    };
    servers.push(server);
    return server;
  }

  add(3000, 'node.exe', { project: 'corner-shop', stack: 'Next.js', command: 'node node_modules/next/dist/bin/next dev', address: '::', up: 134 * MIN, launcher: 'node npm-cli.js run dev' });
  add(4000, 'node.exe', { project: 'corner-shop/api', stack: 'Express', command: 'node server.js', up: 133 * MIN, launcher: 'node node_modules/nodemon/bin/nodemon.js server.js' });
  add(5173, 'node.exe', { project: 'taxi-map', stack: 'Vite', command: 'node node_modules/vite/bin/vite.js', up: 26 * MIN });
  add(8000, 'python.exe', { project: 'fish-market', stack: 'Django', command: 'python manage.py runserver', up: 3 * 24 * 60 * MIN });
  add(8080, 'java.exe', { project: 'ledger', stack: 'Spring Boot', command: 'java -jar target/ledger.jar', address: '::', up: 51 * MIN });
  add(3306, 'mysqld.exe', { address: '::', up: 9 * 24 * 60 * MIN });
  add(5432, 'postgres.exe', { address: '::1', up: 9 * 24 * 60 * MIN });
  add(135, 'svchost.exe', { address: '0.0.0.0', up: 9 * 24 * 60 * MIN });
  add(445, 'System', { address: '::', up: 9 * 24 * 60 * MIN });

  const visitors = [
    [6006, 'design-kit', 'Storybook', 'node node_modules/storybook/bin/index.js dev'],
    [8888, 'thesis-notes', 'Jupyter', 'python -m jupyter lab'],
    [4321, 'travel-blog', 'Astro', 'node node_modules/astro/astro.js dev'],
  ];
  let turn = 0;

  // Every step something arrives, or the previous arrival leaves by itself.
  function step() {
    const [port, project, stack, command] = visitors[Math.floor(turn / 2) % visitors.length];
    const at = servers.findIndex((s) => s.port === port);
    if (turn % 2 === 0 && at < 0) add(port, stack === 'Jupyter' ? 'python.exe' : 'node.exe', { project, stack, command, up: 0 });
    if (turn % 2 === 1 && at >= 0) servers.splice(at, 1);
    turn++;
  }

  return {
    step,
    scanner: {
      scan: async () => ({
        listeners: servers.map(({ port, address, proc }) => ({ port, address, pid: proc.pid })),
        processes: [...servers.map((s) => s.proc), ...parents],
      }),
      stop() {},
    },
    findProject({ pid }) {
      const server = servers.find((s) => s.proc.pid === pid);
      return server && server.project ? { name: server.project, root: folder(server.project), stack: server.stack } : null;
    },
    async end(pid) {
      const parentAt = parents.findIndex((p) => p.pid === pid);
      if (parentAt >= 0) parents.splice(parentAt, 1);
      const at = servers.findIndex((s) => s.proc.pid === pid);
      if (at < 0) return;
      const [{ port, project, stack, address, proc }] = servers.splice(at, 1);
      // nodemon does its job: the server returns until nodemon itself is stopped.
      const parent = parents.find((p) => p.pid === proc.ppid);
      if (parent && parent.command.includes('nodemon')) {
        setTimeout(() => {
          if (!parents.includes(parent)) return;
          const back = add(port, proc.name, { project, stack, address, command: proc.command, up: 0 });
          back.proc.ppid = parent.pid;
        }, 3500).unref();
      }
    },
  };
}

module.exports = { createDemoWorld };
