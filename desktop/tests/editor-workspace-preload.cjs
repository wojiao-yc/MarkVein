const { contextBridge, ipcRenderer } = require('electron');
const call = name => payload => ipcRenderer.invoke(`workspace-test:${name}`, payload);
const native = name => payload => ipcRenderer.invoke(name, payload);
contextBridge.exposeInMainWorld('desktopWindow', { getEditorContext: native('desktop:window:editor-context'), openEditorWindow: native('desktop:window:open-editor'), close: native('desktop:window:close'), minimize: native('desktop:window:minimize'), toggleMaximize: native('desktop:window:toggle-maximize') });
contextBridge.exposeInMainWorld('desktopPty', { clipboardWriteText: call('copy') });
contextBridge.exposeInMainWorld('desktopData', {
  pickMarkdownFile: native('desktop:data:pick-markdown-file'),
  onDocumentSaved: handler => { const listener = (_e, payload) => handler(payload); ipcRenderer.on('desktop:data:document-saved', listener); return () => ipcRenderer.removeListener('desktop:data:document-saved', listener); },
  getWorkspaceRoot: call('root'), readWorkspaceTree: call('tree'), readWorkspaceFile: call('read'), writeWorkspaceFile: call('write'),
  createWorkspaceFile: call('create'), createWorkspaceFolder: call('create'), renameWorkspaceNode: call('rename')
});
contextBridge.exposeInMainWorld('workspaceTest', {
  controls: call('controls'), screenshot: call('screenshot'), read: call('read'), clipboard: call('clipboard')
});
