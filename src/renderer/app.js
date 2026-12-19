// Ties the window together: state from the main process in, kills and clicks out.
(function () {
  const { matches, portVerdict, summary } = window.view;
  const api = window.portPeek;
  const $ = (id) => document.getElementById(id);
  const search = $('search');

  let state = null;

  const list = window.createList($('groups'), {
    platform: () => (state ? state.platform : 'win32'),
    onKill: (entry) => kill(entry),
    onOpen: (entry) => api.openInBrowser(entry.id),
    onFolder: (entry) => api.openFolder(entry.id),
    onHover() {},
    paint() {},
  });

  async function kill(entry, method = 'kill') {
    list.setBusy(entry.id, true);
    const result = await api[method](entry.id);
    list.setBusy(entry.id, false);
    if (result.ok) window.toast({ title: `Port ${entry.port} is free`, text: result.message || `Killed ${entry.title}.` });
    else window.toast({ title: `Could not free port ${entry.port}`, text: result.message, bad: true });
  }

  function render() {
    if (!state) return;
    const query = search.value;
    const searching = query.trim() !== '';
    const { listeners } = state;
    const visible = new Set(listeners.filter((l) => matches(l, query)).map((l) => l.id));
    $('summary').textContent = state.demo ? `Demo: ${summary(listeners)}` : summary(listeners);
    list.render(listeners, visible, searching);

    const verdict = portVerdict(listeners, query);
    const line = $('verdict');
    line.hidden = !searching || !((verdict && verdict.free) || !visible.size);
    line.textContent = verdict && verdict.free ? `Port ${verdict.port} is free.` : 'Nothing matches. Try a port number, a folder or a program.';

    const notice = $('notice');
    notice.hidden = !state.error && !state.limited;
    notice.textContent = state.error
      ? `The last scan failed, so this list may be out of date. ${state.error}`
      : 'PowerShell is blocked on this computer, so port-peek can show programs but not their projects.';
  }

  search.addEventListener('input', render);
  document.addEventListener('keydown', (event) => {
    if (event.key === '/' && document.activeElement !== search) {
      event.preventDefault();
      search.select();
    } else if (event.key === 'Escape') {
      search.value = '';
      search.blur();
      render();
    }
  });

  api.onState((next) => { state = next; render(); });
  api.onComeback((entry) => {
    const { launcher } = entry;
    window.toast({
      title: `${entry.title} is back on port ${entry.port}`,
      text: launcher ? `${launcher.name} restarted it.` : 'Something restarted it.',
      bad: true,
      action: launcher && { label: `Stop ${launcher.name} too`, run: () => kill(entry, 'killLauncher') },
    });
  });
  api.getState().then((first) => { state ??= first; render(); });
  setInterval(() => { if (!document.hidden) list.tick(); }, 30_000);
})();
