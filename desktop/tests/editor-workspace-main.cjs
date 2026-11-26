const { app, BrowserWindow, ipcMain, clipboard, screen } = require('electron');
const path = require('node:path'), fs = require('node:fs/promises'), os = require('node:os');
app.setPath('userData', path.join(os.tmpdir(), `markvein-workspace-tests-${process.pid}`));
app.disableHardwareAcceleration(); app.on('window-all-closed', () => {});
const { createEditorWindowManager, canWriteDocument } = require('../editor-windows.cjs');
let server, manager, pickerPath = ''; const testWindows = [];
const timeout = setTimeout(() => { console.error('Workspace suite timed out'); app.exit(1); }, 180000);
app.whenReady().then(async () => {
  const artifacts = path.resolve(__dirname, '../.rendering-test/editor-workspace'), root = path.join(artifacts, 'workspace');
  await fs.mkdir(root, { recursive: true });
  const fixtures = { 'alpha.md': '# Alpha\n\nAlpha document.\n\n```js\nconst answer = 42;\n```\n', 'beta.md': '# Beta\n\nBeta document.\n', 'slow.md': '# Slow\n\nDelayed read.\n', 'late.md': '# Late\n', 'typing.md': '# Typing\n' };
  for (const [name, content] of Object.entries(fixtures)) await fs.writeFile(path.join(root, name), content);
  const resolve = (relPath, folder = root) => {
    const target = path.resolve(folder, relPath);
    if (!target.startsWith(folder + path.sep) || !target.endsWith('.md')) throw new Error('invalid fixture path');
    return target;
  };
  let readDelay = 0, writeDelay = 0, failWrites = false, writes = [], writeAttempts = [];
  ipcMain.handle('workspace-test:root', event => ({ ok: true, rootPath: manager.rootFor(event) }));
  ipcMain.handle('workspace-test:tree', async () => ({ ok: true, rootPath: root, tree: { type: 'folder', name: 'Workspace', relPath: '', children: await Promise.all((await fs.readdir(root)).filter(name => name.endsWith('.md')).map(async name => ({ type: 'file', name, relPath: name, size: (await fs.stat(resolve(name))).size }))) } }));
  ipcMain.handle('workspace-test:read', async (_event, { relPath }) => {
    const content = await fs.readFile(resolve(relPath), 'utf8');
    if (readDelay && ['slow.md', 'late.md', 'typing.md'].includes(relPath)) await new Promise(r => setTimeout(r, readDelay));
    return { ok: true, content, size: Buffer.byteLength(content) };
  });
  ipcMain.handle('workspace-test:write', async (_event, { relPath, content, expectedContent }) => {
    writeAttempts.push(relPath);
    const delay = writeDelay; if (delay) await new Promise(r => setTimeout(r, delay));
    if (failWrites) return { ok: false, error: 'fixture_write_failure' };
    if (!canWriteDocument({ current: await fs.readFile(resolve(relPath), 'utf8'), expected: expectedContent, content })) return { ok: false, error: 'document_changed_in_another_window' };
    await fs.writeFile(resolve(relPath), content); manager.broadcastSaved(_event, root, relPath, content); writes.push({ relPath, content }); return { ok: true };
  });
  ipcMain.handle('workspace-test:rename', async (_event, { relPath, name }) => { await fs.rename(resolve(relPath), resolve(name)); return { ok: true, relPath: name, name }; });
  ipcMain.handle('workspace-test:create', async () => { let name = 'untitled.md', i = 1; while (await fs.stat(resolve(name)).then(() => true, () => false)) name = `untitled-${i++}.md`; await fs.writeFile(resolve(name), ''); return { ok: true, relPath: name, name }; });
  ipcMain.handle('workspace-test:clipboard', () => clipboard.readText());
  ipcMain.handle('workspace-test:copy', (_event, value) => clipboard.writeText(value));
  process.chdir(path.resolve(__dirname, '../renderer-app'));
  const { createServer } = await import('vite');
  server = await createServer({ root: process.cwd(), server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' }); await server.listen();
  const errors = [];
  const createTestWindow = async (options = {}) => {
    const window = new BrowserWindow({ show: false, width: 1500, height: 1000, webPreferences: { preload: path.join(__dirname, 'editor-workspace-preload.cjs'), offscreen: true, backgroundThrottling: false, contextIsolation: true, sandbox: true } });
    window.show = () => {}; window.focus = () => {}; // All test windows stay hidden.
    manager.register(window, options); testWindows.push(window);
    window.webContents.on('console-message', e => { if (e.level === 'error' && /Vue|Uncaught|TypeError|ReferenceError/.test(e.message)) errors.push(e.message); });
    const url = new URL(server.resolvedUrls.local[0]); if (options.key) url.searchParams.set('editorWindow', options.key);
    await window.loadURL(url.href); return window;
  };
  manager = createEditorWindowManager({ BrowserWindow, ipcMain, screen, dialog: { showOpenDialog: async () => pickerPath ? { canceled: false, filePaths: [pickerPath] } : { canceled: true } }, createWindow: createTestWindow, ensureWorkspaceDir: () => root, maxFileBytes: 20 * 1024 * 1024, resolveWorkspacePath: (folder, relPath) => ({ absRoot: folder, absTarget: resolve(relPath, folder), relPath }) });
  const win = await createTestWindow();
  ipcMain.handle('workspace-test:controls', async (_event, options = {}) => {
    if (options.readDelay != null) readDelay = options.readDelay;
    if (options.writeDelay != null) writeDelay = options.writeDelay;
    if (options.failWrites != null) failWrites = options.failWrites;
    if (options.width && options.height) win.setContentSize(options.width, options.height);
    if (options.input) win.webContents.sendInputEvent(options.input);
    if (options.externalWrite) await fs.writeFile(resolve(options.externalWrite.relPath), options.externalWrite.content);
    if (options.pick) pickerPath = resolve(options.pick);
    if (options.childEdit) {
      const child = testWindows.find(w => w.id === options.childEdit.id && !w.isDestroyed());
      await child.webContents.executeJavaScript(`document.querySelector('#app').__vue_app__._instance.setupState.updateMarkdown(${JSON.stringify(options.childEdit.content)})`);
    }
    if (options.closeChild) {
      const child = testWindows.find(w => w.id === options.closeChild && !w.isDestroyed());
      await child.webContents.executeJavaScript("document.querySelector('.term-window-btn-close').click(); true");
    }
    const windows = await Promise.all(testWindows.filter(w => !w.isDestroyed()).map(async w => ({ id: w.id, isMain: w === win, context: manager.windows.get(w.id)?.initialTab, state: await w.webContents.executeJavaScript(`(() => {const s = document.querySelector('#app')?.__vue_app__?._instance?.setupState; return s ? JSON.parse(JSON.stringify({ path:s.activeMarkdownRelPath, content:s.documentMarkdown, paneCount:s.editorPanes.length, tabs:s.editorTabs, key:s.editorWindowKey })) : null;})()`).catch(() => null) })));
    return { writes, writeAttempts, windows };
  });
  ipcMain.handle('workspace-test:screenshot', async (_event, name) => fs.writeFile(path.join(artifacts, `${String(name).replace(/[^a-z-]/g, '')}.png`), (await win.webContents.capturePage()).toPNG()));
  const result = await win.webContents.executeJavaScript("import('/tests/editor-workspace-ui.js').then(m => m.run())");
  const tabTests = await win.webContents.executeJavaScript("import('/tests/browser-tabs-ui.js').then(m => m.run())");
  result.tests.push(...tabTests);
  // Reload the real app so persistence is tested through its boot path.
  await win.reload();
  await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  const restored = await win.webContents.executeJavaScript("import('/tests/editor-workspace-ui.js').then(m => m.verifyReload())");
  result.tests.push(restored); result.failed = result.tests.filter(t => !t.passed).length;
  await fs.writeFile(path.join(artifacts, 'results.json'), JSON.stringify({ result, errors }, null, 2));
  console.log(JSON.stringify({ result, errors }, null, 2));
  for (const window of testWindows) if (!window.isDestroyed()) window.destroy(); await server.close(); clearTimeout(timeout); app.exit(result.failed || errors.length ? 1 : 0);
}).catch(async error => { console.error(error); if (server) await server.close(); app.exit(1); });
