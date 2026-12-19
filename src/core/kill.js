const { execFile } = require('child_process');

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Windows has no polite way to stop a console program, so the process and its children are ended.
function endOnWindows(pid) {
  return new Promise((resolve, reject) => {
    execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, (err, _stdout, stderr) => {
      // 128: already gone. Otherwise the messages are translated, so only the code is trusted.
      if (!err || err.code === 128) resolve();
      else reject(Object.assign(new Error(stderr.trim() || err.message), { code: 'DENIED' }));
    });
  });
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

// Ask first, insist after two seconds.
async function endOnUnix(pid) {
  try {
    process.kill(pid, 'SIGTERM');
    for (let i = 0; i < 20 && alive(pid); i++) await wait(100);
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  } catch (err) {
    if (err.code === 'ESRCH') return;
    throw Object.assign(new Error(err.message), { code: err.code === 'EPERM' ? 'DENIED' : err.code });
  }
}

const endProcess = process.platform === 'win32' ? endOnWindows : endOnUnix;

const REFUSED = {
  win32: 'Windows refused. This process belongs to a service or another user: run port-peek as administrator, or stop it in Services.',
  default: 'The system refused. This process belongs to another user: stop it with sudo.',
};

// Frees a port. `list` runs a fresh scan. The entry on screen may be seconds old and pids are
// reused, so it is looked up again and must still be the same process with the same start time.
function createKiller({ list, end = endProcess, platform = process.platform, retries = 12, retryMs = 250 }) {
  async function stop(targets) {
    for (const { pid } of targets) {
      try {
        await end(pid);
      } catch (err) {
        return { ok: false, message: err.code === 'DENIED' ? REFUSED[platform] || REFUSED.default : err.message };
      }
    }
    return { ok: true };
  }

  const same = (a, b) => a.pid === b.pid && a.started === b.started && a.name === b.name;

  async function kill(entry) {
    const current = (await list()).find((l) => l.id === entry.id);
    if (!current) return { ok: true, message: `Port ${entry.port} was already free.` };
    if (current.protected) return { ok: false, message: current.protected };
    if (!same(current.targets[0], entry.targets[0])) {
      return { ok: false, message: `Port ${entry.port} changed hands a moment ago. Check the list and try again.` };
    }
    const result = await stop(current.targets);
    if (!result.ok) return result;
    for (let i = 0; i < retries; i++) {
      if (!(await list()).some((l) => l.id === entry.id)) return { ok: true };
      await wait(retryMs);
    }
    return { ok: false, message: `${entry.title} is still holding port ${entry.port}.` };
  }

  // For servers that come back: end the tool that keeps restarting them.
  async function killLauncher(entry) {
    const current = (await list()).find((l) => l.id === entry.id);
    const launcher = current && current.launcher;
    if (!launcher) return { ok: false, message: 'The launcher is no longer running.' };
    const result = await stop([launcher]);
    return result.ok ? kill(current) : result;
  }

  return { kill, killLauncher };
}

module.exports = { createKiller, endProcess };
