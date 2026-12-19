const { buildListeners } = require('./listeners');
const { createKiller } = require('./kill');

const COMEBACK_MS = 10_000;

// Scans on a timer and reports changes. Also remembers recent kills, to notice a server that
// something restarted.
function createMonitor({ scanner, findProject, onUpdate, onComeback = () => {}, selfPids, intervalMs = 2000, now = Date.now, end, retryMs }) {
  let timer = null;
  let running = false;
  let lastSent = null;
  let latest = { ready: false, listeners: [], limited: false, error: null }; // ready: a scan has ended
  const killed = new Map(); // port -> { at, title }

  async function list() {
    const scan = await scanner.scan();
    latest = { ready: true, listeners: buildListeners(scan, { findProject, selfPids }), limited: Boolean(scan.limited), error: null };
    return latest.listeners;
  }

  function publish() {
    const text = JSON.stringify(latest);
    if (text === lastSent) return;
    lastSent = text;
    onUpdate(latest);
  }

  function checkComebacks() {
    for (const [port, kill] of killed) {
      if (now() - kill.at > COMEBACK_MS) {
        killed.delete(port);
        continue;
      }
      const back = latest.listeners.find((l) => l.port === port && l.title === kill.title && l.id !== kill.id);
      if (back) {
        killed.delete(port);
        onComeback(back);
      }
    }
  }

  async function refresh() {
    try {
      await list();
    } catch (err) {
      latest = { ...latest, ready: true, error: err.message };
    }
    publish();
    checkComebacks();
  }

  async function tick() {
    await refresh();
    if (running) timer = setTimeout(tick, intervalMs);
  }

  const killer = createKiller({ list, end, retryMs });

  async function act(method, id) {
    const entry = latest.listeners.find((l) => l.id === id);
    if (!entry) return { ok: true, message: 'That port is already free.' };
    let result;
    try {
      result = await killer[method](entry);
    } catch (err) {
      result = { ok: false, message: err.message };
    }
    if (result.ok) killed.set(entry.port, { at: now(), title: entry.title, id });
    await refresh();
    return result;
  }

  return {
    start() {
      if (running) return;
      running = true;
      tick();
    },
    stop() {
      running = false;
      clearTimeout(timer);
      scanner.stop();
    },
    // Scan less often while nobody is looking; scan at once when they look again.
    setInterval(ms) {
      const faster = ms < intervalMs;
      intervalMs = ms;
      if (running && faster) {
        clearTimeout(timer);
        timer = setTimeout(tick, 0);
      }
    },
    refresh,
    latest: () => latest,
    kill: (id) => act('kill', id),
    killLauncher: (id) => act('killLauncher', id),
  };
}

module.exports = { createMonitor };
