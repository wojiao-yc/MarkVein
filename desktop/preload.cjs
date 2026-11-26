const { contextBridge, ipcRenderer, clipboard } = require("electron");

contextBridge.exposeInMainWorld('desktopImport', {
  readClipboard: () => ({ html: clipboard.readHTML(), text: clipboard.readText() }),
  prepare: payload => ipcRenderer.invoke('desktop:import:prepare', payload),
  save: payload => ipcRenderer.invoke('desktop:import:save', payload),
  next: () => ipcRenderer.invoke('desktop:import:next'),
  register: payload => ipcRenderer.invoke('desktop:import:register', payload),
  extension: () => ipcRenderer.invoke('desktop:import:extension'),
  onAvailable: handler => { const listener = () => handler(); ipcRenderer.on('desktop:import:available', listener); return () => ipcRenderer.removeListener('desktop:import:available', listener); }
});

contextBridge.exposeInMainWorld("desktopPty", {
  isDesktop: true,
  platform: process.platform,
  createSession: (options = {}) => ipcRenderer.invoke("desktop:pty:create", options),
  write: (sessionId, data) => ipcRenderer.invoke("desktop:pty:write", { sessionId, data }),
  resize: (sessionId, cols, rows) => ipcRenderer.invoke("desktop:pty:resize", { sessionId, cols, rows }),
  kill: (sessionId) => ipcRenderer.invoke("desktop:pty:kill", { sessionId }),
  list: () => ipcRenderer.invoke("desktop:pty:list"),
  clipboardReadText: () => clipboard.readText(),
  clipboardWriteText: (text) => clipboard.writeText(String(text ?? "")),
  onData: (handler) => {
    if (typeof handler !== "function") {
      return () => {};
    }
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("desktop:pty:data", listener);
    return () => {
      ipcRenderer.removeListener("desktop:pty:data", listener);
    };
  },
  onExit: (handler) => {
    if (typeof handler !== "function") {
      return () => {};
    }
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("desktop:pty:exit", listener);
    return () => {
      ipcRenderer.removeListener("desktop:pty:exit", listener);
    };
  }
});

contextBridge.exposeInMainWorld("desktopWindow", {
  openEditorWindow: payload => ipcRenderer.invoke('desktop:window:open-editor', payload),
  getEditorContext: () => ipcRenderer.invoke('desktop:window:editor-context'),
  setFullscreen: (enabled) => ipcRenderer.invoke("desktop:window:set-fullscreen", { enabled: Boolean(enabled) }),
  isFullscreen: () => ipcRenderer.invoke("desktop:window:is-fullscreen"),
  minimize: () => ipcRenderer.invoke("desktop:window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("desktop:window:toggle-maximize"),
  isMaximized: () => ipcRenderer.invoke("desktop:window:is-maximized"),
  dragFromMaximized: (payload = {}) => ipcRenderer.invoke("desktop:window:drag-from-maximized", payload),
  close: () => ipcRenderer.invoke("desktop:window:close"),
  openExternal: (url) => ipcRenderer.invoke("desktop:window:open-external", { url }),
  readExportAsset: (payload = {}) => ipcRenderer.invoke("desktop:export:read-asset", payload),
  saveDocumentExport: (payload = {}) => ipcRenderer.invoke("desktop:export:save", payload),
  onMaximizedChanged: (handler) => {
    if (typeof handler !== "function") {
      return () => {};
    }
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on("desktop:window:maximized-changed", listener);
    return () => {
      ipcRenderer.removeListener("desktop:window:maximized-changed", listener);
    };
  },
  getImageDir: () => ipcRenderer.invoke("desktop:assets:get-image-dir"),
  openImageDir: () => ipcRenderer.invoke("desktop:assets:open-image-dir"),
  pickImage: () => ipcRenderer.invoke("desktop:assets:pick-image")
});

contextBridge.exposeInMainWorld("desktopData", {
  pickMarkdownFile: payload => ipcRenderer.invoke('desktop:data:pick-markdown-file', payload),
  onDocumentSaved: handler => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('desktop:data:document-saved', listener);
    return () => ipcRenderer.removeListener('desktop:data:document-saved', listener);
  },
  getWorkspaceRoot: () => ipcRenderer.invoke("desktop:data:get-workspace-root"),
  readWorkspaceTree: () => ipcRenderer.invoke("desktop:data:read-workspace-tree"),
  createWorkspaceFile: (payload = {}) => ipcRenderer.invoke("desktop:data:create-workspace-file", payload),
  createWorkspaceFolder: (payload = {}) => ipcRenderer.invoke("desktop:data:create-workspace-folder", payload),
  moveWorkspaceNode: (payload = {}) => ipcRenderer.invoke("desktop:data:move-workspace-node", payload),
  duplicateWorkspaceNode: (payload = {}) => ipcRenderer.invoke("desktop:data:duplicate-workspace-node", payload),
  renameWorkspaceNode: (payload = {}) => ipcRenderer.invoke("desktop:data:rename-workspace-node", payload),
  confirmWorkspaceDelete: (payload = {}) => ipcRenderer.invoke("desktop:data:confirm-workspace-delete", payload),
  deleteWorkspaceNode: (payload = {}) => ipcRenderer.invoke("desktop:data:delete-workspace-node", payload),
  revealWorkspaceNode: (payload = {}) => ipcRenderer.invoke("desktop:data:reveal-workspace-node", payload),
  readWorkspaceFile: (payload = {}) => ipcRenderer.invoke("desktop:data:read-workspace-file", payload),
  writeWorkspaceFile: (payload = {}) => ipcRenderer.invoke("desktop:data:write-workspace-file", payload),
  importWorkspaceFile: (payload = {}) => ipcRenderer.invoke("desktop:data:import-workspace-file", payload),
  openWorkspaceDir: () => ipcRenderer.invoke("desktop:data:open-workspace-dir"),
  pickWorkspaceRoot: () => ipcRenderer.invoke("desktop:data:pick-workspace-root")
});
