// Ties the window together: state from the main process in, kills and clicks out.
(function () {
  const { matches, portVerdict, summary } = window.view;
  const api = window.portPeek;
  const $ = (id) => document.getElementById(id);
  const search = $('search');

  let state = null;
  const killed = new Set(); // ids whose ships should sink rather than sail away

  const list = window.createList($('groups'), {
    platform: () => (state ? state.platform : 'win32'),
    onKill: (entry) => kill(entry),
    onOpen: (entry) => api.openInBrowser(entry.id),
    onFolder: (entry) => api.openFolder(entry.id),
    onHover: hail,
    paint(node, entry) {
      const { hull, ink } = window.ships.look(entry);
      node.style.setProperty('--hull', hull);
      node.style.setProperty('--hull-ink', ink);
    },
  });
  const harbour = window.createHarbour($('fleet'), {
    onHover: hail,
    onPick(id) { search.value = ''; render(); list.show(id); },
  });

  // Pointing at a row or a ship lights up both. Things move under the pointer, so the last one is
  // always cleared rather than trusting every "leave" to arrive.
  let hailed = null;
  function hail(id, on) {
    if (hailed !== null) for (const part of [list, harbour]) part.hail(hailed, false);
    hailed = on ? id : null;
    if (on) for (const part of [list, harbour]) part.hail(id, true);
  }

  async function kill(entry, method = 'kill') {
    list.setBusy(entry.id, true);
    killed.add(entry.id);
    harbour.shake(entry.id);
    const result = await api[method](entry.id);
    list.setBusy(entry.id, false);
    if (result.ok) window.toast({ title: `Port ${entry.port} is free`, text: result.message || `Killed ${entry.title}.` });
    else {
      killed.delete(entry.id);
      window.toast({ title: `Could not free port ${entry.port}`, text: result.message, bad: true });
    }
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

  function update(next) {
    state = next;
    render();
    harbour.sync(state.listeners, killed);
  }

  api.onState(update);
  api.onComeback((entry) => {
    const { launcher } = entry;
    window.toast({
      title: `${entry.title} is back on port ${entry.port}`,
      text: launcher ? `${launcher.name} restarted it.` : 'Something restarted it.',
      bad: true,
      action: launcher && { label: `Stop ${launcher.name} too`, run: () => kill(entry, 'killLauncher') },
    });
  });
  api.getState().then((first) => { if (!state && first.ready) update(first); });
  addEventListener('resize', harbour.layout);

  // Endless waves keep the GPU awake. Let the water settle once you have worked elsewhere a while.
  let rest;
  addEventListener('blur', () => { rest = setTimeout(() => document.body.classList.add('resting'), 20_000); });
  addEventListener('focus', () => { clearTimeout(rest); document.body.classList.remove('resting'); });
  setInterval(() => { if (!document.hidden) list.tick(); }, 30_000);
})();
