const { execFile } = require('child_process');
const { promisify } = require('util');

const run = promisify(execFile);

// Used when the PowerShell helper cannot run (some company policies forbid it). netstat and tasklist
// give ports and process names, but no folders, so projects stay unknown.
// The state column is translated on non-English Windows; a listener is recognised by its foreign
// address, which always has port 0.
function parseNetstat(text) {
  const listeners = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*TCP\s+(\S+):(\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S.*?\s(\d+)\s*$/);
    if (m) listeners.push({ port: Number(m[2]), pid: Number(m[3]), address: m[1].replace(/^\[|\]$|%\d+/g, '') });
  }
  return listeners;
}

function parseTasklist(text) {
  const processes = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^"([^"]+)","(\d+)"/);
    if (m) processes.push({ pid: Number(m[2]), ppid: 0, started: 0, name: m[1], exe: null, command: null, cwd: null });
  }
  return processes;
}

async function scanFallback() {
  const opts = { windowsHide: true, maxBuffer: 16 << 20 };
  const [netstat, tasklist] = await Promise.all([
    run('netstat.exe', ['-ano', '-p', 'TCP'], opts),
    run('tasklist.exe', ['/fo', 'csv', '/nh'], opts),
  ]);
  const v6 = await run('netstat.exe', ['-ano', '-p', 'TCPv6'], opts).catch(() => ({ stdout: '' }));
  return {
    listeners: [...parseNetstat(netstat.stdout), ...parseNetstat(v6.stdout)],
    processes: parseTasklist(tasklist.stdout),
    limited: true,
  };
}

module.exports = { parseNetstat, parseTasklist, scanFallback };
