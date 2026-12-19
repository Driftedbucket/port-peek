const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, shell, Tray } = require('electron');
const { createMonitor } = require('../core/monitor');
const { trayTemplate } = require('./tray-menu');

const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const APP_ID = 'com.portpeek.app'; // must match build.appId
const DEMO = process.argv.includes('--demo');
const SHOT = process.argv.find((a) => a.startsWith('--screenshot='));
const OPEN_MS = 2000;
const TRAY_MS = 15_000;

let win = null;
let tray = null;
let monitor = null;
let placement = null;
let quitting = false;

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

const state = () => ({ ...monitor.latest(), demo: DEMO, platform: process.platform });

function createSource() {
  const handlers = {
    onUpdate() { send('state', state()); updateTray(); },
    onComeback: (listener) => send('comeback', listener),
  };
  if (DEMO) {
    const world = require('../core/demo').createDemoWorld();
    setInterval(world.step, 9000).unref();
    return createMonitor({ ...world, ...handlers, intervalMs: OPEN_MS });
  }
  return createMonitor({
    scanner: require('../core/scan').createScanner(),
    findProject: require('../core/project').createProjectFinder().find,
    selfPids: new Set([process.pid]),
    intervalMs: OPEN_MS,
    ...handlers,
  });
}

const entryOf = (id) => monitor.latest().listeners.find((l) => l.id === id);

function openInBrowser(id) {
  const entry = entryOf(id);
  if (entry && !DEMO) shell.openExternal(`http://localhost:${entry.port}`);
}

async function openFolder(id) {
  const entry = entryOf(id);
  if (!entry || !entry.project || DEMO) return;
  const problem = await shell.openPath(entry.project.root);
  if (problem) console.error('port-peek: could not open folder:', problem);
}

function registerIpc() {
  ipcMain.handle('state:get', state);
  ipcMain.handle('port:kill', (_e, id) => monitor.kill(id));
  ipcMain.handle('port:killLauncher', (_e, id) => monitor.killLauncher(id));
  ipcMain.handle('port:open', (_e, id) => openInBrowser(id));
  ipcMain.handle('port:folder', (_e, id) => openFolder(id));
}

async function killFromTray(id) {
  const entry = entryOf(id);
  const result = await monitor.kill(id);
  if (!entry || !Notification.isSupported()) return;
  new Notification({
    title: result.ok ? `Port ${entry.port} is free` : `Port ${entry.port} is still taken`,
    body: result.message || `Killed ${entry.title}.`,
    icon: ICON,
    silent: true,
  }).show();
}

function updateTray() {
  if (!tray) return;
  const { listeners } = monitor.latest();
  const count = listeners.filter((l) => l.group === 'dev').length;
  tray.setToolTip(`port-peek: ${count} project ${count === 1 ? 'port' : 'ports'} in use`);
  tray.setContextMenu(Menu.buildFromTemplate(trayTemplate(listeners, {
    show: showWindow,
    open: openInBrowser,
    kill: killFromTray,
    quit: () => app.quit(),
  })));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(ROOT, 'assets', 'tray.png')));
  tray.on('click', showWindow);
  updateTray();
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1040,
    height: 760,
    ...placement,
    minWidth: 640,
    minHeight: 480,
    title: 'port-peek',
    backgroundColor: '#0b3039',
    icon: ICON,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.on('minimize', () => monitor.setInterval(TRAY_MS));
  win.on('restore', () => monitor.setInterval(OPEN_MS));
  // Closing frees the window and its renderer. The tray icon stays, and scans slow down.
  win.on('close', () => { placement = win.getNormalBounds(); });
  win.on('closed', () => {
    win = null;
    if (!quitting) monitor.setInterval(TRAY_MS);
  });
  monitor.setInterval(OPEN_MS);

  if (SHOT) scheduleScreenshot(path.resolve(SHOT.slice('--screenshot='.length)));
}

// Dev aid for README images and smoke tests: captures the window after a while, then quits.
// PORT_PEEK_SCRIPT runs in the page first, to bring the window into the wanted state.
function scheduleScreenshot(file) {
  const delay = Number(process.env.PORT_PEEK_SHOT_DELAY) || 6000;
  win.webContents.on('console-message', (event) => console.log('window:', event.message));
  if (process.env.PORT_PEEK_SCRIPT) {
    setTimeout(() => win.webContents.executeJavaScript(process.env.PORT_PEEK_SCRIPT).catch(console.error), delay / 2);
  }
  setTimeout(async () => {
    fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
    app.quit();
  }, delay);
}

if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

// Windows stops painting covered windows, and a capture would then wait forever.
if (SHOT) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
app.on('second-instance', () => { if (monitor) showWindow(); });

app.whenReady().then(() => {
  if (!primary) return;
  monitor = createSource();
  registerIpc();
  createWindow();
  createTray();
  monitor.start();
});
app.on('activate', () => { if (monitor) showWindow(); });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { if (monitor) monitor.stop(); });
app.on('window-all-closed', () => { if (quitting || !tray) app.quit(); });
