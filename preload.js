const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bridge', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  testNotify: () => ipcRenderer.invoke('notify:test'),
  recordSession: () => ipcRenderer.invoke('stats:record'),
  minimize: () => ipcRenderer.send('window:minimize'),
  hide: () => ipcRenderer.send('window:hide'),
  zoom: () => ipcRenderer.send('window:zoom'),
  close: () => ipcRenderer.send('window:close'),
  on: (channel, cb) => {
    const allowed = ['settings:changed', 'stats:changed', 'reminder:fire', 'external:start', 'fullscreen:change'];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (evt, payload) => cb(payload));
  }
});
