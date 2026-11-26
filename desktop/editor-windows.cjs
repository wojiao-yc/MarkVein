const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function createEditorWindowManager({ BrowserWindow, ipcMain, dialog, screen, createWindow, ensureWorkspaceDir, resolveWorkspacePath, maxFileBytes }) {
  const windows = new Map();
  function register(win, options = {}) {
    windows.set(win.id, { window: win, key: options.key || '', workspaceRoot: options.workspaceRoot || ensureWorkspaceDir(), initialTab: options.initialTab || null });
    win.on('closed', () => windows.delete(win.id));
  }
  function windowFor(event) {
    const win = BrowserWindow.fromWebContents(event?.sender);
    return win && windows.has(win.id) && event.senderFrame === win.webContents.mainFrame ? win : null;
  }
  const contextFor = event => windows.get(windowFor(event)?.id);
  const rootFor = event => contextFor(event)?.workspaceRoot || ensureWorkspaceDir();
  const setRoot = (event, root) => { const context = contextFor(event); if (context) context.workspaceRoot = root; };
  const handle = (channel, fn) => ipcMain.handle(channel, async (event, payload = {}) => {
    const context = contextFor(event);
    if (!context) return { ok: false, error: 'Untrusted window request' };
    try { return await fn(context, payload, event); } catch (error) { return { ok: false, error: error.message }; }
  });
  function validateFile(root, relPath) {
    const resolved = resolveWorkspacePath(root, relPath);
    if (!/\.(md|markdown|png|jpe?g|gif|webp|svg|bmp)$/i.test(resolved.relPath) || !fs.statSync(resolved.absTarget).isFile()) throw new Error('Unsupported document');
    if (fs.statSync(resolved.absTarget).size > maxFileBytes) throw new Error('Document is too large');
    return resolved.relPath;
  }
  handle('desktop:window:editor-context', context => ({ ok: true, key: context.key, workspaceRoot: context.workspaceRoot, initialTab: context.initialTab }));
  handle('desktop:window:open-editor', async (context, payload) => {
    const kind = ['file', 'graph'].includes(payload.kind) ? payload.kind : 'new';
    const relPath = kind === 'file' ? validateFile(context.workspaceRoot, payload.relPath) : '';
    const win = await createWindow({ workspaceRoot: context.workspaceRoot, key: randomUUID(), initialTab: { kind, relPath } });
    win.show(); win.focus(); return { ok: true, windowId: win.id };
  });
  handle('desktop:data:pick-markdown-file', async (context, payload) => {
    const zh = payload.locale !== 'en-US';
    const result = await dialog.showOpenDialog(context.window, { title: zh ? '打开文件' : 'Open file', defaultPath: context.workspaceRoot, properties: ['openFile'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }] });
    if (result.canceled || !result.filePaths?.length) return { ok: true, canceled: true };
    const absolute = fs.realpathSync(result.filePaths[0]), relative = path.relative(context.workspaceRoot, absolute);
    if (relative && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)) {
      return { ok: true, relPath: validateFile(context.workspaceRoot, relative.replace(/\\/g, '/')) };
    }
    // Keep relative images and links anchored to the opened file's own folder.
    const root = path.dirname(absolute), relPath = validateFile(root, path.basename(absolute));
    const win = await createWindow({ workspaceRoot: root, key: randomUUID(), initialTab: { kind: 'file', relPath } });
    win.show(); win.focus(); return { ok: true, openedInNewWindow: true, windowId: win.id };
  });
  function broadcastSaved(event, root, relPath, content) {
    for (const context of windows.values()) {
      if (context.window.webContents === event.sender || context.window.isDestroyed() || path.resolve(context.workspaceRoot).toLowerCase() !== path.resolve(root).toLowerCase()) continue;
      context.window.webContents.send('desktop:data:document-saved', { workspaceRoot: root, relPath, content });
    }
  }
  ipcMain.handle("desktop:window:set-fullscreen", async (_event, payload = {}) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return { ok: false };
    }
    const enabled = Boolean(payload.enabled);
    targetWindow.setFullScreen(enabled);
    targetWindow.setMenuBarVisibility(false);
    return { ok: true, fullscreen: targetWindow.isFullScreen() };
  });

  ipcMain.handle("desktop:window:is-fullscreen", async (_event) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return false;
    }
    return targetWindow.isFullScreen();
  });

  ipcMain.handle("desktop:window:minimize", async (_event) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return { ok: false };
    }
    targetWindow.minimize();
    return { ok: true };
  });

  ipcMain.handle("desktop:window:toggle-maximize", async (_event) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return { ok: false, maximized: false };
    }
    if (targetWindow.isFullScreen()) {
      targetWindow.setFullScreen(false);
    }
    if (targetWindow.isMaximized()) {
      targetWindow.unmaximize();
    } else {
      targetWindow.maximize();
    }
    return { ok: true, maximized: targetWindow.isMaximized() };
  });

  ipcMain.handle("desktop:window:is-maximized", async (_event) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return false;
    }
    return targetWindow.isMaximized();
  });

  ipcMain.handle("desktop:window:drag-from-maximized", async (_event, payload = {}) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return { ok: false, maximized: false };
    }
    if (targetWindow.isFullScreen()) {
      targetWindow.setFullScreen(false);
    }
    if (!targetWindow.isMaximized()) {
      return { ok: true, maximized: false };
    }
    const screenX = Number(payload?.screenX || 0);
    const screenY = Number(payload?.screenY || 0);
    const clientX = Number(payload?.clientX || 0);
    const viewportWidth = Math.max(1, Number(payload?.viewportWidth || 1));
    const pointerRatio = clamp(clientX / viewportWidth, 0.06, 0.94);

    targetWindow.unmaximize();
    const bounds = targetWindow.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: Math.round(screenX),
      y: Math.round(screenY)
    });
    const workArea = display?.workArea || { x: 0, y: 0, width: bounds.width, height: bounds.height };
    const targetX = Math.round(screenX - bounds.width * pointerRatio);
    const targetY = Math.round(screenY - 14);
    const maxX = workArea.x + Math.max(0, workArea.width - bounds.width);
    const maxY = workArea.y + Math.max(0, workArea.height - bounds.height);

    targetWindow.setPosition(
      clamp(targetX, workArea.x, maxX),
      clamp(targetY, workArea.y, maxY)
    );

    return { ok: true, maximized: false };
  });

  ipcMain.handle("desktop:window:close", async (_event) => {
    const targetWindow = windowFor(_event);
    if (!targetWindow || targetWindow.isDestroyed()) {
      return { ok: false };
    }
    targetWindow.close();
    return { ok: true };
  });

  return { windows, register, windowFor, rootFor, setRoot, broadcastSaved };
}

const normalize = value => { const text = String(value).replace(/\r\n/g, '\n'); return text && !text.endsWith('\n') ? text + '\n' : text; };
function canWriteDocument({ current, expected, content }) {
  return typeof expected !== 'string' || normalize(current) === normalize(expected) || normalize(current) === normalize(content);
}
module.exports = { createEditorWindowManager, canWriteDocument };
