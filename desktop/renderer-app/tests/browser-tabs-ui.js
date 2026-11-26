import { nextTick } from 'vue';
import { EditorView } from '@codemirror/view';
const settle = async (ms = 120) => { await nextTick(); await new Promise(r => setTimeout(r, ms)); };
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const waitFor = async (check, message) => { for (let i = 0; i < 100; i++) { if (await check()) return; await settle(50); } throw new Error(message); };
const getState = () => document.querySelector('#app').__vue_app__._instance.setupState;
const paneElement = id => document.querySelector(`[data-pane-id="${id}"]`);
const tabElement = (paneId, tabId) => [...document.querySelectorAll('.editor-browser-tab')].find(t => t.dataset.tabPane === paneId && t.dataset.tabId === tabId);
const bar = paneId => [...document.querySelectorAll('.editor-tabs-bar')].find(b => b.querySelector(`[data-tab-pane="${paneId}"]`));
const viewOf = id => EditorView.findFromDOM(paneElement(id).querySelector('.cm-editor'));
const dragEvent = (element, type, dataTransfer, x, y) => element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX: x, clientY: y }));
async function menu(paneId, tabId) {
  const element = tabElement(paneId, tabId), rect = element.getBoundingClientRect();
  element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: rect.x + 20, clientY: rect.bottom })); await settle();
  return document.querySelector('.editor-tab-menu');
}
async function command(paneId, tabId, text) {
  const popup = await menu(paneId, tabId), button = [...popup.querySelectorAll('button')].find(b => b.textContent.includes(text));
  assert(button, `Menu item missing: ${text}`); button.click(); await settle(300);
}
export async function run() {
  const state = getState(), tests = [];
  const test = async (name, fn) => { try { await fn(); tests.push({ name, passed: true }); } catch (e) { tests.push({ name, passed: false, error: e.stack }); state.endEditorTabDrag(); state.closeEditorTabMenu(); } };
  await window.workspaceTest.controls({ width: 1500, height: 1000 }); state.appLanguage = 'zh-CN'; await settle();
  // Start with a single view, keeping the real documents and save sessions.
  const firstId = state.editorPanes[0].id;
  for (const pane of [...state.editorPanes]) if (pane.id !== firstId) await state.closeEditorPane(pane.id);
  state.activateEditorPane(firstId); await state.openMarkdownFileByRelPath('renamed.md'); await settle();
  const path = 'renamed.md', fileTab = state.activeEditorTabId;
  await test('browser tab strip has a plus and the window close glyph, with no persistent split buttons', async () => {
    assert(document.querySelectorAll('.editor-tabs-bar').length === 1, 'first pane duplicates the title-bar tabs');
    assert(!document.querySelector('.editor-pane-actions, .editor-split-button, .editor-pane-split'), 'old split controls remain');
    const close = tabElement(firstId, fileTab).querySelector('.editor-browser-tab-close svg');
    const windowClose = document.querySelector('.term-window-btn-close svg');
    assert(close && close.querySelector('path'), 'close is not the app SVG icon');
    if (windowClose) assert(close.innerHTML === windowClose.innerHTML, 'tab close does not match window close');
    bar(firstId).querySelector('.editor-new-tab').click(); await settle();
    const page = paneElement(firstId).querySelector('.editor-new-tab-page');
    assert(page && page.querySelectorAll('.editor-new-tab-page-actions button').length === 3 && page.textContent.includes('打开文件') && page.textContent.includes('关闭标签页'), 'new tab landing actions missing');
    assert(!paneElement(firstId).querySelector('.cm-editor'), 'new tab accidentally creates an editable unsaved document');
    await window.workspaceTest.screenshot('browser-new-tab');
  });
  await test('new tab creates an actual file in its pane and replaces the placeholder', async () => {
    const placeholder = state.activeEditorTabId;
    paneElement(firstId).querySelector('.editor-new-tab-page-actions button').click();
    await waitFor(() => state.activeMarkdownRelPath.startsWith('untitled') && !!paneElement(firstId).querySelector('.cm-editor'), 'create-file action did not load editor');
    assert(!state.editorTabs.some(t => t.id === placeholder), 'placeholder remained after file creation');
    viewOf(firstId).dispatch({ changes: { from: 0, insert: '# Created from a tab\n' } }); await state.flushAllMarkdownSaves(); await settle(700);
    assert((await window.workspaceTest.read({ relPath: state.activeMarkdownRelPath })).content.includes('Created from a tab'), 'new file did not save');
  });
  await test('open-file landing action uses the native picker and replaces its placeholder', async () => {
    bar(firstId).querySelector('.editor-new-tab').click(); await settle(); const placeholder = state.activeEditorTabId;
    await window.workspaceTest.controls({ pick: 'slow.md' });
    paneElement(firstId).querySelectorAll('.editor-new-tab-page-actions button')[1].click();
    await waitFor(() => state.activeMarkdownRelPath === 'slow.md', 'native picker did not open selected file');
    assert(!state.editorTabs.some(t => t.id === placeholder), 'opening a file leaves a blank tab behind');
  });
  await test('right-click offers localized close, window, horizontal and vertical split actions and keyboard dismissal', async () => {
    let popup = await menu(firstId, fileTab);
    for (const text of ['关闭标签页', '在新窗口中打开', '左右分屏', '上下分屏']) assert(popup.textContent.includes(text), `missing ${text}`);
    assert(getComputedStyle(popup).backgroundColor !== 'rgba(0, 0, 0, 0)', 'menu lost themed background');
    await window.workspaceTest.screenshot('browser-tab-menu');
    popup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle(); assert(!document.querySelector('.editor-tab-menu'), 'Escape did not close menu');
    state.appLanguage = 'en-US'; await settle(); popup = await menu(firstId, fileTab);
    for (const text of ['Close tab', 'Open in new window', 'Split right', 'Split down']) assert(popup.textContent.includes(text), `missing English ${text}`);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await settle(); assert(!document.querySelector('.editor-tab-menu'), 'outside click did not dismiss');
    state.appLanguage = 'zh-CN'; await settle();
  });
  let rightId, bottomId;
  await test('a native mouse drag on the tab label starts the internal tab transfer', async () => {
    const element = tabElement(firstId, fileTab), rect = element.querySelector('.editor-browser-tab-label').getBoundingClientRect();
    let started = false;
    // Cancel the OS drag after checking its real dragstart. Drop geometry and
    // DataTransfer routing are exercised by the following DOM drag tests.
    const listener = event => { started = event.dataTransfer.types.includes('application/x-markvein-tab'); event.preventDefault(); };
    element.addEventListener('dragstart', listener);
    try {
      const x = Math.round(rect.left + 25), y = Math.round(rect.top + rect.height / 2);
      await window.workspaceTest.controls({ input: { type: 'mouseMove', x, y } });
      await window.workspaceTest.controls({ input: { type: 'mouseDown', x, y, button: 'left', clickCount: 1 } });
      await window.workspaceTest.controls({ input: { type: 'mouseMove', x: x + 25, y: y + 6, movementX: 25, movementY: 6 } }); await settle();
      await window.workspaceTest.controls({ input: { type: 'mouseUp', x: x + 25, y: y + 6, button: 'left', clickCount: 1 } });
      assert(started, 'dragging the tab label never started an internal tab drag');
    } finally { element.removeEventListener('dragstart', listener); state.endEditorTabDrag(); }
    // Restore the previously active tab to test splitting an inactive one.
    await state.openMarkdownFileByRelPath('slow.md'); await settle();
  });
  await test('splitting an inactive tab targets that file, preserves other views and allows nested splits', async () => {
    const original = viewOf(firstId), sourceText = original.state.doc.toString();
    await command(firstId, fileTab, '左右分屏'); rightId = state.activeEditorPaneId;
    assert(state.editorPanes.length === 2 && state.activeMarkdownRelPath === path, 'split used active Slow file instead of clicked tab');
    assert(state.editorTabs.length === 1 && viewOf(firstId) === original && original.state.doc.toString() === sourceText, 'split cloned all tabs or recreated source editor');
    await command(rightId, fileTab, '上下分屏'); bottomId = state.activeEditorPaneId;
    assert(state.editorPanes.length === 3 && document.querySelectorAll('.editor-pane-divider').length === 2, 'nested split failed');
    const a = paneElement(firstId).getBoundingClientRect(), b = paneElement(rightId).getBoundingClientRect(), c = paneElement(bottomId).getBoundingClientRect();
    assert(b.left > a.left && c.top > b.top, 'split directions incorrect');
  });
  await test('side-by-side top panes share the chrome row through nesting, resize, sidebar changes and collapse', async () => {
    const existing = new Map(state.editorPanes.map(p => [p.id, viewOf(p.id)]));
    const check = () => {
      const chrome = document.querySelector('.app-chrome-bar').getBoundingClientRect();
      const dock = document.querySelector('.editor-chrome-tabs-wrap').getBoundingClientRect();
      const workspace = document.querySelector('.editor-workspace'), viewport = workspace.getBoundingClientRect();
      const canvas = document.querySelector('.editor-workspace-canvas').getBoundingClientRect();
      let topCount = 0;
      for (const pane of state.editorPanes) {
        const element = paneElement(pane.id), box = element.getBoundingClientRect();
        const headers = document.querySelectorAll(`[data-tab-header="${pane.id}"]`);
        assert(headers.length === 1, 'a pane lost or duplicated its tab bar');
        const header = headers[0], rect = header.getBoundingClientRect(), content = element.querySelector('.editor-pane-content').getBoundingClientRect();
        if (Math.abs(box.top - canvas.top) < 1) {
          topCount++;
          assert(header.closest('.app-chrome-bar') && Math.abs(rect.top - chrome.top) < 1 && Math.abs(rect.bottom - chrome.bottom) < 1, 'top-row tab bar dropped below its neighbors');
          assert(Math.abs(content.top - box.top) < 1, 'top pane still reserves a second header row');
          assert(Math.abs(rect.left - Math.max(box.left, dock.left, viewport.left)) < 1, 'tab bar does not track its pane left edge');
          assert(Math.abs(rect.right - Math.min(box.right, dock.right, viewport.left + workspace.clientWidth)) < 1, 'tab bar overlaps another pane or window controls');
        } else {
          assert(header.parentElement === element && Math.abs(rect.top - box.top) < 1, 'lower tab bar escaped its pane');
          assert(Math.abs(content.top - rect.bottom) < 1, 'lower content does not follow its header');
        }
      }
      assert(document.querySelectorAll('.editor-chrome-tabs-wrap .editor-pane-header').length === topCount, 'unexpected chrome headers');
      for (const [id, view] of existing) assert(viewOf(id) === view, 'moving a header recreated an editor');
      return topCount;
    };
    let extra;
    const ratio = state.editorSplitTree.ratio;
    try {
      state.splitEditorPane(rightId, 'x'); await settle(250); extra = state.activeEditorPaneId;
      assert(check() === 3, 'three columns did not share the top row');
      await window.workspaceTest.screenshot('aligned-three-column-tabs');
      state.editorWorkspace.resize(state.editorSplitTree.id, .4); await settle(200); check();
      state.isFileSidebarHidden = false; state.isSidebarHidden = false; await settle(400); check();
      state.isFileSidebarHidden = true; state.isSidebarHidden = true; await settle(400); check();
      await window.workspaceTest.controls({ width: 1800, height: 1050 }); await settle(250); check();
    } finally {
      state.isFileSidebarHidden = true; state.isSidebarHidden = true;
      if (extra) await state.closeEditorPane(extra);
      state.editorWorkspace.resize(state.editorSplitTree.id, ratio);
      await window.workspaceTest.controls({ width: 1500, height: 1000 }); await settle(300);
    }
    assert(check() === 2, 'collapsing a column did not realign the surviving tabs');
  });
  await test('sidebar overlay grips resize without a layout gap and mode selection remains exclusive', async () => {
    const leftWidth = state.fileSidebarWidth, rightWidth = state.sidebarWidth;
    try {
      state.isFileSidebarHidden = false; state.isSidebarHidden = false; await settle(400);
      for (const [selector, panel, delta] of [['.file-sidebar-resize-handle', '.file-sidebar-panel', 28], ['.inspector-resize-handle', '.inspector-sidebar-panel', -28]]) {
        const handle = document.querySelector(selector), grip = handle.querySelector('.sidebar-resize-line').getBoundingClientRect();
        const before = document.querySelector(panel).getBoundingClientRect().width;
        assert(handle.getBoundingClientRect().width === 0 && grip.width >= 8, 'resize grip consumes visible layout space or lost its hit area');
        const x = Math.round(grip.left + grip.width / 2), y = 140;
        await window.workspaceTest.controls({ input: { type: 'mouseMove', x, y } });
        await window.workspaceTest.controls({ input: { type: 'mouseDown', x, y, button: 'left', clickCount: 1 } });
        await window.workspaceTest.controls({ input: { type: 'mouseMove', x: x + delta, y, movementX: delta, movementY: 0 } });
        await window.workspaceTest.controls({ input: { type: 'mouseUp', x: x + delta, y, button: 'left', clickCount: 1 } }); await settle(250);
        assert(document.querySelector(panel).getBoundingClientRect().width > before + 20, 'overlay grip did not resize its sidebar');
      }
      const buttons = [...document.querySelectorAll('.mode-switch-toolbar button')], content = state.documentMarkdown;
      assert(buttons.length === 3 && !document.querySelector('.mode-switch-divider'), 'mode group still has overlapping separators');
      buttons[0].click(); await settle(300);
      assert(state.mode === 'source' && buttons[0].getAttribute('aria-pressed') === 'true', 'Source did not activate');
      buttons[1].click(); await settle(350);
      assert(state.mode === 'preview' && document.querySelectorAll('.mode-switch-btn[aria-pressed="true"]').length === 1, 'mode selection is not exclusive');
      assert(state.documentMarkdown === content, 'mode switch changed the document');
      await window.workspaceTest.screenshot('subtle-dividers-mode-switch');
    } finally {
      state.mode = 'preview'; state.fileSidebarWidth = leftWidth; state.sidebarWidth = rightWidth;
      state.isFileSidebarHidden = true; state.isSidebarHidden = true; await settle(250);
    }
  });
  await test('dragging a tab onto another tab reorders it and dragging into another pane moves it', async () => {
    const source = state.editorPanes.find(p => p.id === firstId), firstTab = source.tabs[0].id, lastTab = source.tabs.at(-1).id;
    const transfer = new DataTransfer(), dragged = tabElement(firstId, lastTab), target = tabElement(firstId, firstTab), rect = target.getBoundingClientRect();
    dragEvent(dragged, 'dragstart', transfer, rect.x, rect.y); await settle();
    dragEvent(target, 'dragover', transfer, rect.x + 2, rect.y + 10); await settle(); assert(target.classList.contains('is-drop-before'), 'insertion marker missing');
    dragEvent(target, 'drop', transfer, rect.x + 2, rect.y + 10); await settle();
    assert(source.tabs[0].id === lastTab, 'tab reorder failed');
    const targetPane = paneElement(bottomId), center = targetPane.getBoundingClientRect(), element = tabElement(firstId, lastTab), data = new DataTransfer();
    dragEvent(element, 'dragstart', data, 20, 20); await settle();
    dragEvent(targetPane.querySelector('.editor-pane-content'), 'dragover', data, center.left + center.width / 2, center.top + center.height / 2); await settle();
    assert(targetPane.querySelector('.editor-drop-preview.drop-center'), 'move preview missing');
    dragEvent(targetPane.querySelector('.editor-pane-content'), 'drop', data, center.left + center.width / 2, center.top + center.height / 2); await settle(300);
    assert(!source.tabs.some(t => t.id === lastTab) && state.editorPanes.find(p => p.id === bottomId).tabs.some(t => t.id === lastTab), 'tab was copied instead of moved');
    assert(!document.querySelector('.editor-drop-preview'), 'preview was not cleaned up');
  });
  await test('all four edge drops show the right preview and split on that side without remounting the target editor', async () => {
    for (const zone of ['left', 'right', 'top', 'bottom']) {
      const pane = state.editorPanes.find(p => p.id === rightId), original = viewOf(rightId), element = paneElement(rightId), content = element.querySelector('.editor-pane-content'), rect = content.getBoundingClientRect();
      const x = zone === 'left' ? rect.left + 3 : zone === 'right' ? rect.right - 3 : rect.left + rect.width / 2;
      const y = zone === 'top' ? rect.top + 3 : zone === 'bottom' ? rect.bottom - 3 : rect.top + rect.height / 2;
      const transfer = new DataTransfer(); dragEvent(tabElement(rightId, pane.activeTabId), 'dragstart', transfer, x, y); await settle();
      dragEvent(element.querySelector('.editor-pane-content'), 'dragover', transfer, x, y); await settle();
      assert(element.querySelector(`.drop-${zone}`), `${zone}: preview missing`);
      const preview = element.querySelector('.editor-drop-preview'), previewRect = preview.getBoundingClientRect();
      assert(preview.parentElement === content && !preview.textContent.trim(), `${zone}: preview must be a silent overlay inside the editor content`);
      assert(previewRect.top >= rect.top && previewRect.left >= rect.left && previewRect.right <= rect.right && previewRect.bottom <= rect.bottom, `${zone}: preview escaped editor content`);
      // Crossing back into the tab strip must clear the editor overlay.
      const header = document.querySelector(`[data-tab-header="${rightId}"]`);
      assert(header, 'target pane tab strip missing');
      content.dispatchEvent(new DragEvent('dragleave', { bubbles: true, relatedTarget: header })); await settle();
      assert(!element.querySelector('.editor-drop-preview'), `${zone}: preview remained over the tab strip`);
      dragEvent(content, 'dragover', transfer, x, y); await settle();
      if (zone === 'left') await window.workspaceTest.screenshot('browser-tab-drop-preview');
      dragEvent(element.querySelector('.editor-pane-content'), 'drop', transfer, x, y); await settle(300);
      const newId = state.activeEditorPaneId; assert(newId !== rightId && state.editorPanes.length === 4, `${zone}: split missing`);
      const a = paneElement(rightId).getBoundingClientRect(), b = paneElement(newId).getBoundingClientRect();
      assert(zone === 'left' ? b.left < a.left : zone === 'right' ? b.left > a.left : zone === 'top' ? b.top < a.top : b.top > a.top, `${zone}: wrong side`);
      assert(viewOf(rightId) === original, `${zone}: target view was recreated`);
      await command(newId, state.activeEditorTabId, '关闭标签页'); assert(state.editorPanes.length === 3, 'closing sole tab did not collapse its pane');
    }
  });
  await test('dropping the last tab on another tab bar collapses its source; Escape cancels drag without changes', async () => {
    const transfer = new DataTransfer(), source = tabElement(rightId, fileTab), target = bar(bottomId), rect = target.getBoundingClientRect();
    dragEvent(source, 'dragstart', transfer, rect.x, rect.y); await settle(); dragEvent(target, 'dragover', transfer, rect.right - 2, rect.top + 10); dragEvent(target, 'drop', transfer, rect.right - 2, rect.top + 10); await settle();
    assert(state.editorPanes.length === 2 && !state.editorPanes.some(p => p.id === rightId), 'last-tab move did not collapse source');
    const before = JSON.stringify(state.editorWorkspace.snapshot()), data = new DataTransfer();
    dragEvent(tabElement(bottomId, fileTab), 'dragstart', data, 20, 20); await settle();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle();
    assert(!state.draggedEditorTab && JSON.stringify(state.editorWorkspace.snapshot()) === before, 'cancelled drag changed layout');
  });
  let childId;
  await test('open in new window opens only the selected document in an independent window session', async () => {
    await state.flushAllMarkdownSaves(); await command(bottomId, fileTab, '在新窗口中打开');
    let snapshot;
    try { await waitFor(async () => { snapshot = await window.workspaceTest.controls(); return snapshot.windows.some(w => !w.isMain && w.state?.path === path); }, 'child window did not open clicked document'); }
    catch (error) { throw new Error(`${error.message}: ${JSON.stringify(snapshot?.windows)}; toast=${document.querySelector('[role="status"]')?.textContent}`); }
    const child = snapshot.windows.find(w => !w.isMain); childId = child.id;
    assert(child.state.tabs.length === 1 && child.state.paneCount === 1 && child.state.key, 'child inherited main layout or lacks isolated persistence');
    assert(state.editorPanes.length === 2, 'opening a window changed current split layout');
  });
  await test('saved edits synchronize between windows while conflicting unsaved edits are retained', async () => {
    assert(childId, 'child window missing'); state.activateEditorPane(bottomId); await state.switchEditorTab(fileTab); await settle();
    const saved = state.documentMarkdown;
    await window.workspaceTest.controls({ childEdit: { id: childId, content: saved + '\nSaved in the other window.\n' } });
    await waitFor(() => state.documentMarkdown.includes('Saved in the other window.'), 'saved child edit did not sync');
    await window.workspaceTest.controls({ childEdit: { id: childId, content: saved + '\nUnsaved remote choice.\n' } });
    await settle(150); state.updateMarkdown(saved + '\nUnsaved local choice.\n');
    await settle(1100);
    const snapshot = await window.workspaceTest.controls(), child = snapshot.windows.find(w => w.id === childId);
    assert(state.documentMarkdown.includes('Unsaved local choice.'), 'remote save silently discarded local edit');
    assert(child.state.content.includes('Unsaved remote choice.'), 'local save silently discarded remote edit');
    const disk = (await window.workspaceTest.read({ relPath: path })).content;
    assert(disk.includes('Unsaved local choice.') || disk.includes('Unsaved remote choice.'), 'neither complete edit was saved');
  });
  await test('Ctrl+S reviews both conflicting versions and saves only the version explicitly chosen', async () => {
    await state.handleManualSaveCurrentMarkdown(); await settle();
    const dialog = document.querySelector('.document-conflict-diff');
    assert(dialog && dialog.textContent.includes('Unsaved local choice.') && dialog.textContent.includes('Unsaved remote choice.'), 'conflict review does not show both versions');
    await window.workspaceTest.screenshot('browser-window-conflict');
    const button = [...dialog.closest('[role="dialog"]').querySelectorAll('button')].find(b => b.textContent.includes('保存本窗口版本'));
    button.click(); await waitFor(() => !state.documentConflict, 'chosen version could not save'); await settle(200);
    const disk = (await window.workspaceTest.read({ relPath: path })).content;
    assert(disk.includes('Unsaved local choice.') && !state.isMarkdownDirty(path), 'reviewed local version was not saved');
    const child = (await window.workspaceTest.controls()).windows.find(w => w.id === childId);
    assert(child.state.content === disk, 'resolved version did not synchronize to clean child');
  });
  await test('a child window close command targets that window and leaves the original window open', async () => {
    assert(childId, 'child window missing'); await window.workspaceTest.controls({ closeChild: childId }); await settle(200);
    const snapshot = await window.workspaceTest.controls(); assert(snapshot.windows.length === 1 && snapshot.windows[0].isMain, 'child close affected the original window');
    await state.flushAllMarkdownSaves();
  });
  await test('closing a tab after a failed save keeps its content accessible until retry succeeds', async () => {
    state.activateEditorPane(bottomId); await state.switchEditorTab(fileTab); const text = state.documentMarkdown;
    await window.workspaceTest.controls({ failWrites: true }); state.updateMarkdown(text + '\nRetain after failure.\n'); await settle();
    await state.closeEditorTab(fileTab); await settle();
    assert(state.editorTabs.some(t => t.id === fileTab) && state.documentMarkdown.includes('Retain after failure.'), 'failed save closed the only accessible document');
    await window.workspaceTest.controls({ failWrites: false }); await state.flushAllMarkdownSaves();
    assert(!state.isMarkdownDirty(path), 'retry did not clear dirty state');
  });
  await test('Ctrl+T, Ctrl+W and middle-click follow active-pane tab behavior; the final close leaves a new tab', async () => {
    state.activateEditorPane(bottomId); const pane = state.editorPanes.find(p => p.id === bottomId), count = pane.tabs.length;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 't', ctrlKey: true, bubbles: true, cancelable: true })); await settle();
    assert(pane.tabs.length === count + 1 && pane.tabs.at(-1).kind === 'new', 'Ctrl+T did not target active pane');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, bubbles: true, cancelable: true })); await settle();
    assert(pane.tabs.length === count, 'Ctrl+W did not close new tab');
    bar(bottomId).querySelector('.editor-new-tab').click(); await settle(); const id = pane.activeTabId;
    tabElement(bottomId, id).dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true })); await settle(); assert(!pane.tabs.some(t => t.id === id), 'middle-click did not close tab');
    for (const p of [...state.editorPanes]) if (p.id !== firstId) await state.closeEditorPane(p.id);
    state.activateEditorPane(firstId);
    for (const tab of [...state.editorTabs]) await state.closeEditorTab(tab.id);
    await settle(); assert(state.editorPanes.length === 1 && state.editorTabs.length === 1 && state.editorTabs[0].kind === 'new' && paneElement(firstId).querySelector('.editor-new-tab-page'), 'closing final tab did not leave landing page');
    await window.workspaceTest.screenshot('browser-last-tab');
  });
  await test('mixed file and new-tab layouts persist for the next launch', async () => {
    state.appLanguage = 'zh-CN'; await settle();
    await state.openMarkdownFileByRelPath(path); await settle();
    await command(firstId, state.activeEditorTabId, '上下分屏');
    bar(state.activeEditorPaneId).querySelector('.editor-new-tab').click(); await settle();
    await window.workspaceTest.screenshot('browser-nested-new-tab');
    await state.flushAllMarkdownSaves(); state.persistStorageState();
    localStorage.setItem('workspace-test-expected', JSON.stringify({ count: state.editorPanes.length, active: state.activeEditorPaneId, paths: state.editorPanes.map(p => p.document.relPath), tree: state.editorSplitTree, content: state.documentMarkdown, blank: true }));
  });
  return tests;
}
