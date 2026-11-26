const { contextBridge, ipcRenderer } = require('electron');
const bridge = {
  readExportAsset: payload => ipcRenderer.invoke('desktop:export:read-asset', payload),
  saveDocumentExport: payload => ipcRenderer.invoke('desktop:export:save', payload)
};
contextBridge.exposeInMainWorld('exportBridge', bridge);
contextBridge.exposeInMainWorld('desktopWindow', bridge);
contextBridge.exposeInMainWorld('documentToolsTest', {
  screenshot: name => ipcRenderer.invoke('document-tools:screenshot', name),
  controls: payload => ipcRenderer.invoke('document-tools:controls', payload)
});
