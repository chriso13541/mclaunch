const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mc', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  pickJar: (folder) => ipcRenderer.invoke('pick-jar', folder),
  loadServer: (folder) => ipcRenderer.invoke('load-server', folder),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  startServer: (opts) => ipcRenderer.invoke('start-server', opts),
  stopServer: () => ipcRenderer.invoke('stop-server'),
  sendCommand: (cmd) => ipcRenderer.invoke('send-command', cmd),
  getConsole: () => ipcRenderer.invoke('get-console'),
  getIP: () => ipcRenderer.invoke('get-ip'),
  acceptEula: (folder) => ipcRenderer.invoke('accept-eula', folder),
  checkEula: (folder) => ipcRenderer.invoke('check-eula', folder),
  openFolder: (folder) => ipcRenderer.invoke('open-folder', folder),

  onConsoleLine: (cb) => ipcRenderer.on('console-line', (_, data) => cb(data)),
  onServerStopped: (cb) => ipcRenderer.on('server-stopped', () => cb()),
  removeAllListeners: (ch) => ipcRenderer.removeAllListeners(ch),
});
