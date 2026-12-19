// The tray menu as plain data, so it can be tested without Electron.
function trayTemplate(listeners, { show, open, kill, quit }) {
  const servers = listeners.filter((l) => l.group === 'dev');
  const items = servers.map((l) => ({
    label: `${l.port}  ${l.title.replace(/&/g, '&&')}`,
    submenu: [
      { label: 'Open in browser', click: () => open(l.id) },
      { label: 'Kill', enabled: !l.protected, click: () => kill(l.id) },
    ],
  }));
  if (!items.length) items.push({ label: 'No projects are using a port', enabled: false });
  return [
    ...items,
    { type: 'separator' },
    { label: 'Show port-peek', click: show },
    { label: 'Quit', click: quit },
  ];
}

module.exports = { trayTemplate };
