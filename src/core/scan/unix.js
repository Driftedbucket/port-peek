const fs = require('fs');
const { execFile } = require('child_process');

// macOS and Linux: lsof lists the sockets and working directories, ps the process details.

// lsof exits with 1 when any requested pid is gone or unreadable, yet still prints the rest.
function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { maxBuffer: 16 << 20, env: { ...process.env, LC_ALL: 'C' } }, (err, stdout) => {
      if (err && err.code === 'ENOENT') reject(new Error(`${file} is not installed`));
      else if (err && err.code !== 1) reject(err);
      else resolve(stdout);
    });
  });
}

// `lsof -F pn`: a "p" line starts a process, the "n" lines after it are its sockets.
function parseLsofListeners(text) {
  const listeners = [];
  let pid = null;
  for (const line of text.split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1));
    const m = line.match(/^n(.*):(\d+)$/);
    if (!m || pid === null) continue;
    const address = m[1] === '*' ? '0.0.0.0' : m[1].replace(/^\[|\]$/g, '');
    listeners.push({ port: Number(m[2]), pid, address });
  }
  return listeners;
}

// lsof prints bytes outside ASCII as \xc3\xa9.
function unescapeLsof(text) {
  if (!text.includes('\\x')) return text;
  const bytes = text.replace(/\\x([0-9a-f]{2})/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  return /[^\0-\xff]/.test(bytes) ? text : Buffer.from(bytes, 'latin1').toString('utf8');
}

function parseLsofCwd(text) {
  const cwds = new Map();
  let pid = null;
  for (const line of text.split('\n')) {
    if (line[0] === 'p') pid = Number(line.slice(1));
    else if (line[0] === 'n' && pid !== null) cwds.set(pid, unescapeLsof(line.slice(1)));
  }
  return cwds;
}

// `ps -axww -o pid=,ppid=,lstart=,command=`; lstart is "Sat Dec 19 14:49:02 2026" in the C locale.
function parsePs(text) {
  const processes = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]{8}\s+\d{4})\s+(.*)$/);
    if (m) processes.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), started: Date.parse(m[3]) || 0, command: m[4] });
  }
  return processes;
}

// `ps -axww -o pid=,comm=`: a full path on macOS, a short name on Linux. Unlike the command line it
// is not ambiguous when the path contains spaces.
function parseComm(text) {
  const names = new Map();
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(\d+)\s+(.+?)\s*$/);
    if (m) names.set(Number(m[1]), m[2]);
  }
  return names;
}

// A Linux process can rename itself (Node 24 shows up as "MainThread"), so prefer the program file.
function exeOf(pid, comm) {
  if (comm.startsWith('/')) return comm;
  try {
    return fs.readlinkSync(`/proc/${pid}/exe`).replace(/ \(deleted\)$/, '');
  } catch {
    return null; // not Linux, or another user's process
  }
}

async function scanUnix() {
  const listeners = parseLsofListeners(await run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn']));
  if (!listeners.length) return { listeners, processes: [] };
  const [ps, comm] = await Promise.all([
    run('ps', ['-axww', '-o', 'pid=,ppid=,lstart=,command=']),
    run('ps', ['-axww', '-o', 'pid=,comm=']),
  ]);
  const all = parsePs(ps);
  const names = parseComm(comm);

  const wanted = new Set();
  for (const { pid } of listeners) {
    let at = pid;
    for (let depth = 0; depth < 8 && at > 1 && all.has(at); depth++) {
      wanted.add(at);
      at = all.get(at).ppid;
    }
  }
  const cwds = wanted.size
    ? parseLsofCwd(await run('lsof', ['-a', '-d', 'cwd', '-p', [...wanted].join(','), '-Fpn']))
    : new Map();
  const processes = [...wanted].map((pid) => {
    const comm = names.get(pid) || '';
    const exe = exeOf(pid, comm);
    return {
      ...all.get(pid),
      name: (exe || comm).split('/').pop() || `process ${pid}`,
      exe,
      cwd: cwds.get(pid) || null,
    };
  });
  return { listeners, processes };
}

module.exports = { parseLsofListeners, parseLsofCwd, parsePs, parseComm, scanUnix };
