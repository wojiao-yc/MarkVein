const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), path = require('node:path');
const { createEditorWindowManager, canWriteDocument } = require('../editor-windows.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.resolve(__dirname, '../.rendering-test/window-unit-'));
  fs.mkdirSync(path.join(root, 'workspace')); fs.mkdirSync(path.join(root, 'outside'));
  fs.writeFileSync(path.join(root, 'workspace', 'note.md'), '# Original\n');
  fs.writeFileSync(path.join(root, 'outside', 'external.md'), '# External\n');
  const handlers = new Map(), windows = []; let picked = '', manager;
  function makeWindow(options = {}) {
    const win = new EventEmitter(); win.id = windows.length + 1; win.destroyed = false;
    win.webContents = { mainFrame: {}, send: (channel, payload) => win.sent.push({ channel, payload }) };
    win.sent = []; win.isDestroyed = () => win.destroyed;
    win.show = win.focus = () => {}; win.minimize = () => { win.minimized = true; };
    win.isFullScreen = () => false; win.isMaximized = () => !!win.maximized;
    win.maximize = () => { win.maximized = true; }; win.unmaximize = () => { win.maximized = false; };
    win.close = () => { win.destroyed = true; win.emit('closed'); };
    windows.push(win); manager.register(win, options); return win;
  }
  manager = createEditorWindowManager({
    BrowserWindow: { fromWebContents: contents => windows.find(w => w.webContents === contents) },
    ipcMain: { handle: (channel, fn) => { assert.ok(!handlers.has(channel), 'duplicate IPC handler'); handlers.set(channel, fn); } },
    dialog: { showOpenDialog: async () => ({ canceled: !picked, filePaths: picked ? [picked] : [] }) },
    createWindow: makeWindow, ensureWorkspaceDir: () => path.join(root, 'workspace'), maxFileBytes: 1024,
    resolveWorkspacePath(folder, relative) {
      const absolute = path.resolve(folder, relative), normalized = path.relative(folder, absolute);
      if (normalized.startsWith('..') || path.isAbsolute(normalized)) throw new Error('workspace_path_escape');
      return { absRoot: folder, absTarget: absolute, relPath: normalized.replace(/\\/g, '/') };
    }
  });
  const main = makeWindow();
  const event = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  const invoke = (win, channel, payload) => handlers.get(channel)(event(win), payload);
  return { root, manager, windows, main, makeWindow, event, invoke, handlers, pick: value => { picked = value; } };
}

test('window controls affect only their sender and reject requests from subframes', async () => {
  const f = fixture(), child = f.makeWindow({ key: 'child' });
  await f.invoke(child, 'desktop:window:minimize'); assert.equal(child.minimized, true); assert.equal(f.main.minimized, undefined);
  await f.invoke(child, 'desktop:window:toggle-maximize'); assert.equal(child.maximized, true); assert.equal(f.main.maximized, undefined);
  const rejected = await f.handlers.get('desktop:window:open-editor')({ sender: child.webContents, senderFrame: {} }, {});
  assert.equal(rejected.ok, false); assert.equal(f.windows.length, 2);
  await f.invoke(child, 'desktop:window:close'); assert.equal(child.destroyed, true); assert.equal(f.main.destroyed, false);
  assert.equal(f.manager.windows.has(child.id), false);
});

test('new editor windows inherit the requested file and root with independent keys', async () => {
  const f = fixture();
  const result = await f.invoke(f.main, 'desktop:window:open-editor', { kind: 'file', relPath: 'note.md' });
  assert.equal(result.ok, true); const child = f.windows[1], context = f.manager.windows.get(child.id);
  assert.deepEqual(context.initialTab, { kind: 'file', relPath: 'note.md' }); assert.ok(context.key);
  assert.equal(context.workspaceRoot, f.manager.rootFor(f.event(f.main)));
  const rejected = await f.invoke(f.main, 'desktop:window:open-editor', { kind: 'file', relPath: '../outside/external.md' });
  assert.equal(rejected.ok, false); assert.equal(f.windows.length, 2);
});

test('native file picker opens workspace files in place and external files in their own rooted window', async () => {
  const f = fixture();
  assert.equal((await f.invoke(f.main, 'desktop:data:pick-markdown-file', {})).canceled, true);
  f.pick(path.join(f.root, 'workspace', 'note.md'));
  assert.equal((await f.invoke(f.main, 'desktop:data:pick-markdown-file', {})).relPath, 'note.md');
  f.pick(path.join(f.root, 'outside', 'external.md'));
  const result = await f.invoke(f.main, 'desktop:data:pick-markdown-file', {});
  assert.equal(result.openedInNewWindow, true);
  assert.equal(f.manager.rootFor(f.event(f.windows[1])), path.join(f.root, 'outside'));
  assert.equal(f.manager.rootFor(f.event(f.main)), path.join(f.root, 'workspace'));
});

test('changing a window workspace and broadcasting saves do not affect unrelated windows', () => {
  const f = fixture(), sameRoot = f.makeWindow({ key: 'same' }), other = f.makeWindow({ key: 'other' });
  f.manager.setRoot(f.event(other), path.join(f.root, 'outside'));
  f.manager.broadcastSaved(f.event(f.main), path.join(f.root, 'workspace'), 'note.md', '# Saved\n');
  assert.equal(f.main.sent.length, 0); assert.equal(sameRoot.sent.length, 1); assert.equal(other.sent.length, 0);
  assert.equal(sameRoot.sent[0].payload.content, '# Saved\n');
});

test('stale saves cannot replace another window revision while line endings and repeat saves are accepted', () => {
  assert.equal(canWriteDocument({ current: 'Remote edit', expected: 'Original', content: 'Local edit' }), false);
  assert.equal(canWriteDocument({ current: 'A\r\nB\r\n', expected: 'A\nB', content: 'Edited' }), true);
  assert.equal(canWriteDocument({ current: 'Same edit\n', expected: 'Original', content: 'Same edit' }), true);
  assert.equal(canWriteDocument({ current: '', expected: '', content: 'New document' }), true);
});
