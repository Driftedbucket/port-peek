const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// Entries are named by id only. The main process looks them up in its own list, so the window can
// never ask for an arbitrary process to be killed or an arbitrary path to be opened.
contextBridge.exposeInMainWorld('portPeek', {
  onState: (cb) => subscribe('state', cb),
  onComeback: (cb) => subscribe('comeback', cb),
  getState: () => ipcRenderer.invoke('state:get'),
  kill: (id) => ipcRenderer.invoke('port:kill', String(id)),
  killLauncher: (id) => ipcRenderer.invoke('port:killLauncher', String(id)),
  openInBrowser: (id) => ipcRenderer.invoke('port:open', String(id)),
  openFolder: (id) => ipcRenderer.invoke('port:folder', String(id)),
});
