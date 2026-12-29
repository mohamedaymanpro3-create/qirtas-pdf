const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('QirtasDesktop', {
  isDesktop: true,
  platform: process.platform,
  readIncomingPdf: () => ipcRenderer.invoke('qirtas:read-incoming-pdf'),
  onOpenPdf: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('qirtas:open-pdf', handler);
    return () => ipcRenderer.removeListener('qirtas:open-pdf', handler);
  },
});
