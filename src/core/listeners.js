const { groupOf, friendlyName, baseName, isDocker } = require('./classify');

const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;
// Tools that run a server and may start it again after it dies.
const LAUNCHERS = [
  [/nodemon/, 'nodemon'], [/ts-node-dev/, 'ts-node-dev'], [/\bpm2\b/i, 'pm2'], [/concurrently/, 'concurrently'],
  [/\bturbo\b/, 'turbo'], [/\btsx\b.*\bwatch\b/, 'tsx watch'], [/--watch\b/, 'node --watch'], [/\bpnpm\b/, 'pnpm'], [/\byarn\b/, 'yarn'],
  [/npm-cli\.js|\bnpm\b/, 'npm'], [/npx-cli\.js|\bnpx\b/, 'npx'], [/manage\.py/, 'Django reloader'], [/uvicorn/, 'uvicorn reloader'],
  [/\bflask\b/, 'Flask reloader'], [/gradle/i, 'Gradle'], [/\bmvn|maven/i, 'Maven'],
];

// Shells may sit between a launcher and its server: npm runs cmd, which runs node.
const SHELLS = /^(cmd|sh|bash|dash|zsh)$/;

// The outermost launcher above a process, as long as the chain holds only launchers and shells.
// Stops at the first anything-else (a terminal, an editor), so those are never offered for killing.
function launcherOf(proc, byPid) {
  let found = null;
  const seen = new Set([proc.pid]);
  for (let at = byPid.get(proc.ppid); at && !seen.has(at.pid); at = byPid.get(at.ppid)) {
    seen.add(at.pid);
    if (groupOf(at) === 'dev' && at.command) {
      const match = LAUNCHERS.find(([pattern]) => pattern.test(at.command));
      if (!match) break;
      found = { pid: at.pid, started: at.started, name: match[1] };
    } else if (!SHELLS.test(baseName(at.name))) break;
  }
  return found;
}

function protection(group, proc, selfPids) {
  if (selfPids.has(proc.pid)) return 'This is port-peek itself.';
  if (group === 'system' || proc.pid <= 4) return 'Part of the operating system. Killing it could crash your computer.';
  if (isDocker(proc.name)) return 'Docker holds this port for a container. Stop the container instead.';
  if (baseName(proc.name) === 'wslrelay') return 'A program inside WSL holds this port. Stop it there.';
  return null;
}

// Turns a raw scan into one entry per process and port, sorted by port.
function buildListeners(scan, { findProject, selfPids = new Set() }) {
  const byPid = new Map(scan.processes.map((p) => [p.pid, p]));
  const entries = new Map();

  for (const { port, pid, address } of scan.listeners) {
    const id = `${port}:${pid}`;
    const existing = entries.get(id);
    if (existing) {
      if (!existing.addresses.includes(address)) existing.addresses.push(address);
      continue;
    }
    let proc = byPid.get(pid);
    let heirs = [];
    if (!proc) {
      // The owner exited but a child inherited the socket. Describe the child, which holds the port.
      heirs = scan.processes.filter((p) => p.ppid === pid);
      proc = heirs[0] || { pid, ppid: 0, started: 0, name: null, exe: null, command: null, cwd: null };
    }
    const group = groupOf(proc);
    const project = group === 'dev' ? findProject(proc) : null;
    entries.set(id, {
      id,
      port,
      pid: proc.pid,
      addresses: [address],
      group,
      title: project ? project.name : friendlyName(proc.name),
      project,
      process: { name: proc.name, exe: proc.exe, command: proc.command, cwd: proc.cwd, started: proc.started },
      launcher: group === 'dev' ? launcherOf(proc, byPid) : null,
      targets: (heirs.length ? heirs : [proc]).map(({ pid: target, started, name }) => ({ pid: target, started, name })),
      orphaned: heirs.length > 0,
      protected: protection(group, proc, selfPids),
    });
  }

  return [...entries.values()]
    .map((entry) => ({ ...entry, exposed: entry.addresses.some((a) => !LOOPBACK.test(a)) }))
    .sort((a, b) => a.port - b.port || a.pid - b.pid);
}

module.exports = { buildListeners, launcherOf };
