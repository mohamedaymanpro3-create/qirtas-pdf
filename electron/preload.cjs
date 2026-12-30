const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('QirtasDesktop', {
  isDesktop: true,
  platform: process.platform,
  readIncomingPdf: () => ipcRenderer.invoke('qirtas:read-incoming-pdf'),
  getCaptureSources: () => ipcRenderer.invoke('qirtas:get-capture-sources'),
  setCaptureSource: (sourceId) => ipcRenderer.invoke('qirtas:set-capture-source', sourceId),
  getRecordingsDir: () => ipcRenderer.invoke('qirtas:get-recordings-dir'),
  saveRecording: (name, bytes) => ipcRenderer.invoke('qirtas:save-recording', { name, bytes }),
  openRecordingsFolder: (filePath) => ipcRenderer.invoke('qirtas:open-recordings-folder', filePath),
  onOpenPdf: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('qirtas:open-pdf', handler);
    return () => ipcRenderer.removeListener('qirtas:open-pdf', handler);
  },
});
