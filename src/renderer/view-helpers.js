// Pure helpers for the window. Loaded as a plain script in the page and with require() in tests.
(function (root) {
  const GROUPS = ['dev', 'app', 'system'];

  function uptime(started, now) {
    if (!started) return '';
    const minutes = Math.floor((now - started) / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} h`;
    const days = Math.floor(hours / 24);
    return days === 1 ? '1 day' : `${days} days`;
  }

  // Digits match the start of a port, so "30" finds 3000 but not 5300. Words match anywhere.
  function matches(entry, query) {
    const q = query.trim().toLowerCase().replace(/^:/, '');
    if (!q) return true;
    if (/^\d+$/.test(q) && (String(entry.port).startsWith(q) || String(entry.pid) === q)) return true;
    const text = [entry.title, entry.process.name, entry.process.command, entry.project && entry.project.root, entry.project && entry.project.stack];
    return text.some((t) => t && t.toLowerCase().includes(q));
  }

  // The question people open the app with: is this port free?
  function portVerdict(listeners, query) {
    const m = query.trim().match(/^:?(\d{2,5})$/);
    const port = m ? Number(m[1]) : 0;
    if (port < 1 || port > 65535) return null;
    return { port, free: !listeners.some((l) => l.port === port) };
  }

  function groupTitle(group, platform) {
    if (group === 'dev') return 'Projects';
    if (group === 'app') return 'Apps and databases';
    return platform === 'win32' ? 'Windows' : platform === 'darwin' ? 'macOS' : 'System';
  }

  function reach(entry) {
    return entry.exposed ? 'This computer and your network' : 'This computer only';
  }

  function summary(listeners) {
    const projects = listeners.filter((l) => l.group === 'dev');
    if (!projects.length) return 'No projects are using a port';
    const names = new Set(projects.map((l) => l.title));
    const ports = `${projects.length} ${projects.length === 1 ? 'port' : 'ports'}`;
    return `${names.size} ${names.size === 1 ? 'project is' : 'projects are'} using ${ports}`;
  }

  // A steady number from a name, so a project keeps its ship and colour between runs.
  function hash(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return (h ^ (h >>> 15)) >>> 0;
  }

  const api = { GROUPS, uptime, matches, portVerdict, groupTitle, reach, summary, hash };
  if (typeof module !== 'undefined') module.exports = api;
  else root.view = api;
})(globalThis);
