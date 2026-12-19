// The list of ports. Rows are kept and updated in place, so focus, open details and animations
// survive every scan.
(function () {
  const { GROUPS, uptime, groupTitle, reach } = window.view;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  // Writing the same text again would still cost a layout.
  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  window.createList = function createList(container, { platform, onKill, onOpen, onFolder, onHover, paint }) {
    const rows = new Map();
    const groups = {};
    let loaded = false;

    for (const group of GROUPS) {
      const section = el('section', 'group');
      const head = el('button', 'group-head');
      const body = el('div');
      const empty = el('p', 'empty');
      head.type = 'button';
      const open = group !== 'system';
      head.setAttribute('aria-expanded', open);
      body.hidden = !open;
      head.addEventListener('click', () => toggle(group, body.hidden));
      section.append(head, empty, body);
      container.append(section);
      groups[group] = { section, head, body, empty, userOpen: open };
    }

    function toggle(group, open, byUser = true) {
      const { head, body } = groups[group];
      body.hidden = !open;
      head.setAttribute('aria-expanded', open);
      if (byUser) groups[group].userOpen = open;
    }

    function createRow(entry) {
      const row = el('div', 'row');
      const line = el('div', 'row-line');
      const hull = el('span', 'hull', String(entry.port));
      const what = el('button', 'what');
      const title = el('span', 'title');
      const place = el('span', 'place');
      const runs = el('span', 'runs');
      const up = el('span', 'up');
      const actions = el('span', 'actions');
      const open = el('button', 'btn', 'Open');
      const kill = el('button', 'btn kill', 'Kill');
      const details = el('div', 'details');
      const inner = el('div');
      const facts = el('dl');
      const folder = el('button', 'btn', 'Open folder');

      for (const b of [what, open, kill, folder]) b.type = 'button';
      open.title = `Open http://localhost:${entry.port} in your browser`;
      what.setAttribute('aria-expanded', 'false');
      what.append(title, place);
      actions.append(open, kill);
      line.append(hull, what, runs, up, actions);
      inner.append(facts, folder);
      details.append(inner);
      row.append(line, details);
      paint(hull, entry);

      const item = { entry, row, title, place, runs, up, open, kill, facts, folder, factsText: '', armed: 0, busy: false };
      what.addEventListener('click', () => what.setAttribute('aria-expanded', row.classList.toggle('open')));
      open.addEventListener('click', () => onOpen(item.entry));
      folder.addEventListener('click', () => onFolder(item.entry));
      kill.addEventListener('click', () => pressKill(item));
      row.addEventListener('mouseenter', () => onHover(item.entry.id, true));
      row.addEventListener('mouseleave', () => { onHover(item.entry.id, false); disarm(item); });
      return item;
    }

    // Your own dev servers go at the first press. Databases and apps may hold unsaved work, so
    // those ask for a second one.
    function pressKill(item) {
      if (item.entry.group !== 'dev' && !item.armed) {
        item.armed = setTimeout(() => disarm(item), 4000);
        item.kill.classList.add('armed');
        item.kill.textContent = 'Really kill?';
        return;
      }
      disarm(item);
      onKill(item.entry);
    }

    function disarm(item) {
      if (!item.armed) return;
      clearTimeout(item.armed);
      item.armed = 0;
      item.kill.classList.remove('armed');
      updateKill(item);
    }

    function updateKill(item) {
      if (item.armed) return;
      const { kill, entry, busy } = item;
      setText(kill, busy ? 'Killing' : entry.protected ? 'Protected' : 'Kill');
      kill.disabled = busy || Boolean(entry.protected);
      kill.title = entry.protected || '';
      kill.setAttribute('aria-label', `${kill.textContent} ${entry.title} on port ${entry.port}`);
    }

    function updateRow(item, entry, now) {
      item.entry = entry;
      const { process: proc, project } = entry;
      setText(item.title, entry.title);
      setText(item.place, project ? project.root : proc.exe || proc.name || 'Its process has exited');
      // For apps the line below the title already names the program.
      setText(item.runs, entry.group === 'dev' ? (project && project.stack) || (proc.name || '').replace(/\.exe$/i, '') : '');
      setText(item.up, uptime(proc.started, now));
      item.open.hidden = entry.group !== 'dev';
      item.folder.hidden = !project;
      updateKill(item);

      const facts = [
        ['Process', `${proc.name || 'unknown'}, PID ${entry.pid}`],
        ['Command', proc.command],
        ['Started in', proc.cwd],
        ['Started by', entry.launcher && `${entry.launcher.name}, PID ${entry.launcher.pid}`],
        ['Reachable', `${reach(entry)} (${entry.addresses.join(', ')})`],
        ['Note', entry.protected || (entry.orphaned && 'The process that opened this port has exited. A child it left behind still holds it.')],
      ].filter(([, value]) => value);
      const text = JSON.stringify(facts);
      if (text === item.factsText) return;
      item.factsText = text;
      item.facts.replaceChildren(...facts.flatMap(([term, value]) => [el('dt', '', term), el('dd', '', value)]));
    }

    function enter({ row }) {
      if (still() || !row.offsetHeight) return;
      row.animate({ height: ['0px', `${row.offsetHeight}px`], opacity: [0, 1] }, { duration: 420, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }

    function leave(item) {
      disarm(item);
      const { row } = item;
      row.inert = true;
      if (still() || !row.offsetHeight) return row.remove();
      row.animate({ height: [`${row.offsetHeight}px`, '0px'], opacity: [1, 0] }, { duration: 380, easing: 'ease-in-out', fill: 'forwards' })
        .finished.then(() => row.remove());
    }

    function render(listeners, visible, searching) {
      const now = Date.now();
      const alive = new Set(listeners.map((l) => l.id));
      for (const [id, item] of rows) {
        if (alive.has(id)) continue;
        rows.delete(id);
        leave(item);
      }
      const cursor = {};
      for (const entry of listeners) {
        let item = rows.get(entry.id);
        const isNew = !item;
        if (isNew) rows.set(entry.id, item = createRow(entry));
        updateRow(item, entry, now);
        item.row.hidden = !visible.has(entry.id);
        const { body } = groups[entry.group];
        // Insert only when out of place: moving a node would drop its focus and animations.
        let next = cursor[entry.group] ? cursor[entry.group].nextElementSibling : body.firstElementChild;
        while (next && next.inert) next = next.nextElementSibling;
        if (next !== item.row) body.insertBefore(item.row, next);
        cursor[entry.group] = item.row;
        if (isNew && loaded) enter(item);
      }

      for (const group of GROUPS) {
        const all = listeners.filter((l) => l.group === group);
        const shown = all.filter((l) => visible.has(l.id)).length;
        const { section, head, body, empty, userOpen } = groups[group];
        setText(head, `${groupTitle(group, platform())} (${searching ? shown : all.length})`);
        section.hidden = searching ? !shown : !all.length && group !== 'dev';
        toggle(group, searching || userOpen, false);
        empty.hidden = all.length > 0 || body.childElementCount > 0;
      }
      setText(groups.dev.empty, 'Start a dev server in any folder and it shows up here within two seconds.');
      if (!loaded) container.parentElement.scrollTop = 0; // the browser keeps its place while rows stream in
      loaded = true;
    }

    return {
      render,
      tick() {
        const now = Date.now();
        for (const { up, entry } of rows.values()) setText(up, uptime(entry.process.started, now));
      },
      setBusy(id, busy) {
        const item = rows.get(id);
        if (!item) return;
        item.busy = busy;
        updateKill(item);
      },
      hail(id, on) {
        const item = rows.get(id);
        if (item) item.row.classList.toggle('hailed', on);
      },
      show(id) {
        const item = rows.get(id);
        if (!item) return;
        toggle(item.entry.group, true);
        item.row.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
        item.row.querySelector('.what').focus({ preventScroll: true });
      },
    };
  };
})();
