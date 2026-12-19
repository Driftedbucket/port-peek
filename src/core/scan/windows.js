const path = require('path');
const { spawn } = require('child_process');

// PowerShell cannot open files inside app.asar, so the packaged app ships the helper unpacked.
const HELPER = path.join(__dirname, 'windows-helper.ps1').replace('app.asar', 'app.asar.unpacked');

function spawnHelper() {
  return spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', HELPER], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

// Keeps one helper process alive and asks it for one scan at a time. A helper that dies or hangs
// fails the current scan and is replaced on the next one.
function createWindowsScanner({ spawnProcess = spawnHelper, timeoutMs = 20_000 } = {}) {
  let child = null;
  let pending = null; // { resolve, reject, timer }
  let inFlight = null;
  let buffer = '';
  let stderr = '';

  function settle(method, value) {
    if (!pending) return;
    const { [method]: done, timer } = pending;
    pending = null;
    clearTimeout(timer);
    done(value);
  }

  function drop(proc, reason) {
    if (child !== proc) return;
    child = null;
    settle('reject', new Error(reason));
    proc.kill();
  }

  function onLine(line) {
    if (!line.startsWith('{')) return; // the "ready" banner
    let data;
    try {
      data = JSON.parse(line);
    } catch {
      return settle('reject', new Error('scan helper sent unreadable output'));
    }
    if (data.error) settle('reject', new Error(data.error));
    else settle('resolve', data);
  }

  function start() {
    const proc = spawnProcess();
    child = proc;
    buffer = '';
    stderr = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      if (child !== proc) return;
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) onLine(line.trim());
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    proc.stdin.on('error', () => {}); // reported by 'exit'
    proc.on('error', (err) => drop(proc, `could not start PowerShell: ${err.message}`));
    proc.on('exit', (code) => drop(proc, `scan helper stopped (code ${code}) ${stderr.trim()}`.trim()));
  }

  function scan() {
    if (inFlight) return inFlight;
    inFlight = new Promise((resolve, reject) => {
      if (!child) start();
      const proc = child;
      const timer = setTimeout(() => drop(proc, 'scan helper timed out'), timeoutMs);
      pending = { resolve, reject, timer };
      proc.stdin.write('scan\n');
    }).finally(() => { inFlight = null; });
    return inFlight;
  }

  function stop() {
    if (child) drop(child, 'scanner stopped');
  }

  return { scan, stop };
}

module.exports = { createWindowsScanner };
