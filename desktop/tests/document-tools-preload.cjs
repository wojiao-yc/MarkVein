const { contextBridge, ipcRenderer } = require('electron');
const bridge = { readExportAsset: payload => ipcRenderer.invoke('desktop:export:read-asset', payload), saveDocumentExport: payload => ipcRenderer.invoke('desktop:export:save', payload) };
contextBridge.exposeInMainWorld('exportBridge', bridge); contextBridge.exposeInMainWorld('desktopWindow', bridge);
contextBridge.exposeInMainWorld('documentToolsTest', {
  screenshot: name => ipcRenderer.invoke('document-tools:screenshot', name), controls: payload => ipcRenderer.invoke('document-tools:controls', payload),
  importSaved: () => ipcRenderer.invoke('document-tools:import-saved'), extensionCode: () => ipcRenderer.invoke('document-tools:extension-code')
});
contextBridge.exposeInMainWorld('desktopImport', {
  prepare: payload => ipcRenderer.invoke('desktop:import:prepare', payload), save: payload => ipcRenderer.invoke('desktop:import:save', payload),
  next: async () => null, onAvailable: () => () => {}
});
