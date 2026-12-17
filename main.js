const { app, BrowserWindow, ipcMain, Notification, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const settingsPath = path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_SETTINGS = {
  reminderEnabled: true,
  reminderIntervalMin: 60,
  soundEnabled: true,
  musicEnabled: true,
  volume: 0.6,
  launchAtLogin: false,
  dockIcon: false,
  stats: { total: 0, today: 0, dayStamp: '' }
};

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath)) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(fs.readFileSync(settingsPath, 'utf8')) };
    }
  } catch (e) { /* ignore corrupt file */ }
  return { ...DEFAULT_SETTINGS };
}

function saveSettings(s) {
  try { fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2)); } catch (e) { /* ignore */ }
}

let settings = loadSettings();
let win = null;
let tray = null;
let reminderTimer = null;
let nextReminderAt = 0;
let tickTimer = null;
let isQuitting = false;

function createWindow() {
  win = new BrowserWindow({
    width: 470,
    height: 840,
    minWidth: 400,
    minHeight: 700,
    frame: false,
    transparent: false,
    backgroundColor: '#050b14',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
    resizable: true,
    maximizable: true,
    fullscreenable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });
  win.on('close', (e) => {
    if (!isQuitting) { e.preventDefault(); win.hide(); }
  });
  const onFS = (state) => sendToRenderer('fullscreen:change', state);
  win.on('enter-full-screen', () => onFS(true));
  win.on('leave-full-screen', () => onFS(false));
}

function showWindow() { win?.show(); win?.focus(); }
function startFromTray() { showWindow(); win?.webContents.send('external:start'); }
function quitApp() { isQuitting = true; app.quit(); }

function buildTrayMenu() {
  if (!tray) return;
  const mins = settings.reminderIntervalMin;
  const intervalItems = [30, 45, 60, 90, 120].map(m => ({
    label: `${m} 分钟`,
    type: 'radio',
    checked: Number(mins) === m,
    click: () => applySettings({ reminderIntervalMin: m })
  }));
  const menu = Menu.buildFromTemplate([
    { label: '提肛教练', enabled: false },
    { label: '打开主窗口', click: showWindow },
    { label: '立即开始锻炼', click: startFromTray },
    { type: 'separator' },
    { label: '定时提醒', type: 'checkbox', checked: !!settings.reminderEnabled,
      click: () => applySettings({ reminderEnabled: !settings.reminderEnabled }) },
    { label: '提醒间隔', submenu: intervalItems },
    { type: 'separator' },
    { label: '在 Dock 显示图标', type: 'checkbox', checked: !!settings.dockIcon,
      click: () => applySettings({ dockIcon: !settings.dockIcon }) },
    { label: '开机自动启动', type: 'checkbox', checked: !!settings.launchAtLogin,
      click: () => applySettings({ launchAtLogin: !settings.launchAtLogin }) },
    { type: 'separator' },
    { label: '退出', click: quitApp }
  ]);
  tray.setContextMenu(menu);
}

function updateTrayTitle() {
  if (!tray) return;
  if (settings.reminderEnabled && nextReminderAt) {
    const left = Math.max(0, nextReminderAt - Date.now());
    const m = Math.ceil(left / 60000);
    tray.setTitle(m > 0 ? ` ${m}m` : ''); // 状态栏显示下次提醒倒计时
    tray.setToolTip(`提肛教练 · 约 ${m} 分钟后提醒 · 点击打开`);
  } else {
    tray.setTitle('');
    tray.setToolTip('提肛教练 · 提醒已关闭 · 点击打开');
  }
}

function createTray() {
  const icon1x = path.join(__dirname, 'assets', 'trayTemplate.png');
  if (!fs.existsSync(icon1x)) return;
  // 1x = 18×18 (18pt)，2x = 36×36。显式声明 scale factor，
  // macOS 才会按 18pt 显示，与其他菜单栏 App 图标一致（否则 32px 图会被当成 32pt 偏大）。
  const icon = nativeImage.createFromPath(icon1x);
  const icon2xPath = path.join(__dirname, 'assets', 'trayTemplate@2x.png');
  if (fs.existsSync(icon2xPath)) {
    icon.addRepresentation({ scaleFactor: 1, buffer: fs.readFileSync(icon1x) });
    icon.addRepresentation({ scaleFactor: 2, buffer: fs.readFileSync(icon2xPath) });
  }
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  buildTrayMenu();
  updateTrayTitle();
  // 单击状态栏图标弹出下拉菜单（菜单栏应用惯例）
  tray.on('click', () => { tray?.popUpContextMenu(); });
  tickTimer = setInterval(updateTrayTitle, 1000);
}

function applyDockVisibility() {
  if (!app.dock) return;
  if (settings.dockIcon) app.dock.show();
  else app.dock.hide();
}

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function fireReminder() {
  const n = new Notification({
    title: '该提肛了！',
    body: '久坐党集合 · 花 1 分钟悄悄完成今日核心保养',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    silent: false
  });
  n.on('click', () => { showWindow(); sendToRenderer('external:start'); });
  n.show();
  sendToRenderer('reminder:fire');
  const ms = Math.max(1, Number(settings.reminderIntervalMin) || 60) * 60 * 1000;
  nextReminderAt = Date.now() + ms;
}

function scheduleReminder() {
  if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
  if (!settings.reminderEnabled) { nextReminderAt = 0; updateTrayTitle(); return; }
  const ms = Math.max(1, Number(settings.reminderIntervalMin) || 60) * 60 * 1000;
  nextReminderAt = Date.now() + ms;
  reminderTimer = setInterval(fireReminder, ms);
  updateTrayTitle();
}

function applySettings(next) {
  settings = { ...settings, ...next };
  saveSettings(settings);
  scheduleReminder();
  app.setLoginItemSettings({ openAtLogin: !!settings.launchAtLogin });
  applyDockVisibility();
  buildTrayMenu();
  sendToRenderer('settings:changed', settings);
}

app.whenReady().then(() => {
  createWindow();
  createTray();
  applyDockVisibility();
  scheduleReminder();
  app.setLoginItemSettings({ openAtLogin: !!settings.launchAtLogin });
  app.on('activate', () => { showWindow(); });
});

app.on('window-all-closed', (e) => { e.preventDefault(); });
app.on('before-quit', () => { isQuitting = true; if (tickTimer) clearInterval(tickTimer); });

ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (e, next) => { applySettings(next); return settings; });
ipcMain.handle('notify:test', () => { fireReminder(); return true; });
ipcMain.handle('stats:record', () => {
  const today = new Date().toISOString().slice(0, 10);
  const s = { ...settings.stats };
  if (s.dayStamp !== today) { s.dayStamp = today; s.today = 0; }
  s.today += 1;
  s.total += 1;
  settings.stats = s;
  saveSettings(settings);
  sendToRenderer('stats:changed', s);
  return s;
});
ipcMain.on('window:minimize', () => win?.minimize());
ipcMain.on('window:hide', () => win?.hide());
ipcMain.on('window:zoom', () => {
  if (!win) return;
  if (win.isFullScreen()) win.setFullScreen(false);
  else if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
ipcMain.on('window:close', () => { isQuitting = true; app.quit(); });
