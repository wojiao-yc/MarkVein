import { nextTick } from 'vue';
import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const settle = async (ms = 100) => { await nextTick(); await sleep(ms); };
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const getState = () => document.querySelector('#app').__vue_app__._instance.setupState;
const waitFor = async (check, message) => { for (let i = 0; i < 100; i++) { if (check()) return; await settle(50); } throw new Error(message); };
const paneElement = id => document.querySelector(`[data-pane-id="${id}"]`);
const viewOf = id => EditorView.findFromDOM(paneElement(id).querySelector('.cm-editor'));
export async function run() {
  const state = getState(), tests = [];
  const test = async (name, fn) => { try { await fn(); tests.push({ name, passed: true }); } catch (e) { tests.push({ name, passed: false, error: e.stack }); } };
  await waitFor(() => state.activeMarkdownRelPath === 'alpha.md' && !state.storageLoading, 'initial file did not load');
  state.appLanguage = 'zh-CN'; state.isSidebarHidden = true; state.isFileSidebarHidden = true; await settle(300);
  const workspace = state.editorWorkspace, firstId = state.activeEditorPaneId, originalView = viewOf(firstId);
  const activate = async id => { paneElement(id).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await settle(); };
  const split = async (id, axis) => { state.splitEditorPane(id, axis); await settle(200); return state.activeEditorPaneId; };
  let secondId, thirdId, fourthId;
  await test('code copy writes exact code and displays a brief localized success toast', async () => {
    originalView.dom.querySelector('.cm-code-block-copy-btn').click(); await settle(100);
    const copied = await window.workspaceTest.clipboard(); assert(copied.trimEnd() === 'const answer = 42;', `copied code differs from source: ${JSON.stringify(copied)}`);
    assert(document.querySelector('[role="status"]')?.textContent === '复制成功', 'missing Chinese copy toast');
    await window.workspaceTest.screenshot('copied-code'); await settle(1000);
    assert(!document.querySelector('[role="status"]'), 'copy toast did not dismiss');
    state.appLanguage = 'en-US'; await settle(); originalView.dom.querySelector('.cm-code-block-copy-btn').click(); await settle();
    assert(document.querySelector('[role="status"]')?.textContent === 'Copied', 'missing English copy toast');
    state.appLanguage = 'zh-CN'; await settle();
  });
  await test('context-menu active items and submenu arrows have visible theme-aware contrast in all six themes', async () => {
    for (const theme of ['default-light', 'default-dark', 'paper-amber', 'mist-pine', 'ink-tide', 'violet-mist']) {
      state.activeThemeId = theme; await settle(200);
      originalView.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 260, clientY: 160 })); await settle();
      const menu = document.querySelector('.yc-editor-context-menu'), button = menu?.querySelector('button:not(:disabled)');
      assert(button, 'context menu absent'); button.dispatchEvent(new MouseEvent('mouseenter')); await settle(180);
      const selected = getComputedStyle(button), background = getComputedStyle(menu).backgroundColor;
      assert(selected.backgroundColor !== background && selected.backgroundColor !== 'rgba(0, 0, 0, 0)', `${theme}: hover indistinguishable`);
      assert(selected.color !== selected.backgroundColor, `${theme}: hover text disappeared`);
      if (theme === 'violet-mist') await window.workspaceTest.screenshot('context-menu-hover');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); originalView.focus(); await settle();
    }
  });
  await test('disabled menu hover never selects another command; native pointer transitions and keyboard navigation remain independent', async () => {
    const oldTheme = state.activeThemeId, oldSelection = originalView.state.selection;
    const key = async value => {
      const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
      originalView.contentDOM.dispatchEvent(event); await settle(35);
      assert(event.defaultPrevented, `menu did not consume ${value}`);
    };
    const hover = async (element, delay = 70) => {
      const rect = element.getBoundingClientRect();
      await window.workspaceTest.controls({ input: { type: 'mouseMove', x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) } });
      await settle(delay);
    };
    try {
      state.activeThemeId = 'default-dark'; originalView.dispatch({ selection: { anchor: 2 } }); originalView.focus(); await settle();
      originalView.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 260, clientY: 160 })); await settle();
      const menu = document.querySelector('.yc-editor-context-menu:not(.yc-editor-context-submenu)');
      const enabled = [...menu.querySelectorAll('button:not(:disabled)')], disabled = [...menu.querySelectorAll('button:disabled')];
      assert(disabled.some(b => b.dataset.menuId === 'clipboard-cut') && disabled.some(b => b.dataset.menuId === 'clipboard-copy'), 'expected disabled Cut and Copy for an empty selection');
      const before = originalView.state.doc.toString(), selection = originalView.state.selection.toJSON(), top = originalView.scrollDOM.scrollTop, bounds = menu.getBoundingClientRect();
      for (const button of disabled) {
        await hover(enabled[0]);
        await hover(button.querySelector('.yc-editor-context-label'), 180);
        assert(!menu.querySelector('.is-active'), `${button.dataset.menuId} hover activated another command`);
        for (const item of enabled) {
          const style = getComputedStyle(item);
          assert(style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.boxShadow === 'none', `${button.dataset.menuId} hover left a visual highlight on ${item.dataset.menuId}`);
        }
        assert(menu.getBoundingClientRect().top === bounds.top && originalView.scrollDOM.scrollTop === top, 'disabled hover moved the menu or scrolled the editor');
      }
      await window.workspaceTest.screenshot('context-disabled-hover');
      await key('Enter'); await key(' '); await key('ArrowRight'); await key('ArrowLeft');
      assert(document.body.contains(menu) && !document.querySelector('.yc-editor-context-submenu'), 'idle keyboard activation opened an unrelated command');
      assert(originalView.state.doc.toString() === before && JSON.stringify(originalView.state.selection.toJSON()) === JSON.stringify(selection), 'disabled item hover/activation changed the editor');
      await key('ArrowDown'); assert(enabled[0].classList.contains('is-active'), 'Down from no selection did not select the first enabled item');
      await key('ArrowUp'); assert(enabled.at(-1).classList.contains('is-active'), 'keyboard wrapping to the last item failed');
      await key('ArrowDown'); assert(enabled[0].classList.contains('is-active'), 'keyboard wrapping to the first item failed');
      for (let index = 1; index < enabled.length; index++) {
        await key('ArrowDown'); assert(enabled[index].classList.contains('is-active'), 'keyboard navigation did not skip disabled items');
      }
      await key('Home'); assert(enabled[0].classList.contains('is-active'), 'Home failed');
      await key('End'); assert(enabled.at(-1).classList.contains('is-active'), 'End failed');

      const format = menu.querySelector('[data-menu-id="format"]') || menu.querySelector('.has-submenu');
      // Moving onto a disabled command must cancel a pending submenu as well as
      // dismiss one already open, including when moving over its icon/label.
      await hover(format, 25); await hover(disabled[0].querySelector('.yc-editor-context-icon'), 210);
      assert(!document.querySelector('.yc-editor-context-submenu') && !menu.querySelector('.is-active'), 'pending submenu opened after entering a disabled item');
      await hover(format, 210); assert(document.querySelector('.yc-editor-context-submenu'), 'enabled hover did not open a submenu');
      await hover(disabled[0], 210);
      assert(!document.querySelector('.yc-editor-context-submenu') && !menu.querySelector('.is-active'), 'open submenu remained active over disabled item');
      await hover(format, 210);
      const submenu = document.querySelector('.yc-editor-context-submenu');
      await hover(submenu.querySelector('button:not(:disabled)'));
      await hover(submenu.querySelector('.yc-editor-context-separator'));
      assert(!submenu.querySelector('.is-active'), 'submenu separator selected another item');
      await key('Enter'); assert(originalView.state.doc.toString() === before, 'submenu separator activation ran a command');
      await key('ArrowDown'); await key('ArrowLeft');
      assert(!document.querySelector('.yc-editor-context-submenu') && format.classList.contains('is-active'), 'Left did not return to the submenu parent');
      await key('ArrowRight'); assert(document.querySelector('.yc-editor-context-submenu .is-active'), 'Right did not enter the submenu');
      await key('Escape'); assert(document.body.contains(menu) && !document.querySelector('.yc-editor-context-submenu'), 'Escape did not close only the submenu');
      await key('End'); await key('Enter');
      assert(!document.querySelector('.yc-editor-context-menu') && originalView.state.selection.main.from === 0 && originalView.state.selection.main.to === originalView.state.doc.length, 'Select All is no longer deliberately executable');
      assert(originalView.state.doc.toString() === before, 'menu navigation mutated document content');
    } finally {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      originalView.dispatch({ selection: oldSelection }); state.activeThemeId = oldTheme; await settle();
    }
  });
  await test('nested horizontal and vertical splits preserve existing editor views and local undo', async () => {
    await activate(firstId); originalView.dispatch({ changes: { from: originalView.state.doc.length, insert: '\nOriginal view edit.' } }); await settle();
    secondId = await split(firstId, 'y'); thirdId = await split(secondId, 'x'); fourthId = await split(thirdId, 'y');
    assert(document.querySelectorAll('.editor-workspace-pane').length === 4, 'four nested panes not present');
    assert(document.querySelectorAll('.editor-pane-divider').length === 3, 'missing split dividers');
    assert(viewOf(firstId) === originalView, 'splitting recreated the existing editor');
    assert(undo(originalView), 'undo history was lost during splitting'); await settle();
    for (const p of state.editorPanes) assert(!viewOf(p.id).state.doc.toString().includes('Original view edit.'), 'same-file undo was not shared');
    await window.workspaceTest.screenshot('nested-splits');
  });
  await test('same-file panes share changes while keeping independent selections and undo mapping', async () => {
    const a = viewOf(firstId), b = viewOf(secondId);
    a.dispatch({ selection: { anchor: 3 } }); b.dispatch({ selection: { anchor: 12 } });
    await activate(firstId); a.dispatch({ changes: { from: a.state.doc.length, insert: '\nEdit A' } }); await settle();
    assert(b.state.doc.toString().trimEnd().endsWith('Edit A') && b.state.selection.main.head === 12, `sync: selection=${b.state.selection.main.head}; doc=${JSON.stringify(b.state.doc.toString())}`);
    await activate(secondId); b.dispatch({ changes: { from: b.state.doc.length, insert: '\nEdit B' } }); await settle();
    assert(undo(a), 'first pane undo unavailable'); await settle();
    assert(a.state.doc.toString().includes('Edit B') && !a.state.doc.toString().includes('Edit A'), 'undo destroyed the other pane edit');
    assert(a.state.doc.toString() === b.state.doc.toString(), 'panes diverged after undo');
  });
  await test('opening and editing a different file affects only its pane; active outline follows focus', async () => {
    await activate(secondId); await state.openMarkdownFileByRelPath('beta.md'); await settle(250);
    assert(state.editorPanes.find(p => p.id === firstId).document.relPath === 'alpha.md', 'opening Beta replaced Alpha in another pane');
    const b = viewOf(secondId); b.dispatch({ changes: { from: b.state.doc.length, insert: '\nBeta saved independently.' } }); await settle(750);
    await activate(firstId); const a = viewOf(firstId); a.dispatch({ changes: { from: a.state.doc.length, insert: '\nAlpha saved independently.' } }); await settle(750);
    assert((await window.workspaceTest.read({ relPath: 'beta.md' })).content.includes('Beta saved independently.'), 'inactive Beta not saved');
    assert(!(await window.workspaceTest.read({ relPath: 'alpha.md' })).content.includes('Beta saved independently.'), 'Beta written into Alpha');
    state.isSidebarHidden = false; await settle(); assert(document.querySelector('.nav-outline-item').textContent.includes('Alpha'), 'outline does not follow Alpha');
    await activate(secondId); assert(document.querySelector('.nav-outline-item').textContent.includes('Beta'), 'outline does not follow Beta'); state.isSidebarHidden = true;
  });
  await test('closing a tab in one pane leaves the same file and undo history intact in another', async () => {
    await activate(secondId); const existing = viewOf(secondId), text = existing.state.doc.toString();
    const temporary = await split(secondId, 'x');
    await state.closeEditorTab(state.activeEditorTabId); await settle(200);
    assert(state.editorPanes.find(p => p.id === secondId).document.relPath === 'beta.md', 'closing duplicate tab changed the original');
    assert(viewOf(secondId) === existing && existing.state.doc.toString() === text, 'closing duplicate tab destroyed original editor');
    await state.closeEditorPane(temporary); await settle();
  });
  await test('closing an image tab never writes Markdown into the image path', async () => {
    await activate(secondId);
    const tabId = state.ensureEditorFileTab('fixture-image.png'); state.activeEditorTabId = tabId; await settle();
    await state.closeEditorTab(tabId); await settle(200);
    assert(!(await window.workspaceTest.controls()).writeAttempts.includes('fixture-image.png'), 'image tab triggered a Markdown write');
  });
  await test('native divider drag resizes continuously without recreating editors; keyboard and balance work', async () => {
    await settle(250);
    const divider = document.querySelector('.editor-pane-divider.axis-x'), rect = divider.getBoundingClientRect();
    const before = paneElement(secondId).getBoundingClientRect().width, view = viewOf(secondId);
    let pointerLog = []; const record = e => pointerLog.push([e.type, e.clientX, e.clientY, e.target.className]); window.addEventListener('pointerdown', record, true); window.addEventListener('pointermove', record, true);
    await window.workspaceTest.controls({ input: { type: 'mouseMove', x: Math.round(rect.x + 3), y: Math.round(rect.y + 60) } }); await settle(50);
    await window.workspaceTest.controls({ input: { type: 'mouseDown', x: Math.round(rect.x + 3), y: Math.round(rect.y + 60), button: 'left', clickCount: 1 } });
    assert(document.querySelectorAll('.editor-pane-divider.is-dragging').length === 1 && divider.classList.contains('is-dragging'), 'drag emphasizes unrelated dividers');
    for (let delta = 20; delta <= 120; delta += 20) { await window.workspaceTest.controls({ input: { type: 'mouseMove', x: Math.round(rect.x + 3 + delta), y: Math.round(rect.y + 60), movementX: 20, movementY: 0 } }); await settle(40); }
    await window.workspaceTest.controls({ input: { type: 'mouseUp', x: Math.round(rect.x + 123), y: Math.round(rect.y + 60), button: 'left', clickCount: 1 } }); await settle(200);
    assert(Math.abs(paneElement(secondId).getBoundingClientRect().width - before) > 60, `pointer drag did not resize width: ${before} -> ${paneElement(secondId).getBoundingClientRect().width}; ${JSON.stringify(pointerLog)}`);
    window.removeEventListener('pointerdown', record, true); window.removeEventListener('pointermove', record, true);
    assert(viewOf(secondId) === view && !document.querySelector('.editor-workspace.is-resizing'), 'drag lost view or left interaction locked');
    const ratio = Number(divider.getAttribute('aria-valuenow')); divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await settle();
    assert(Number(divider.getAttribute('aria-valuenow')) < ratio, 'keyboard resize did not move');
    divider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await settle(); assert(Number(divider.getAttribute('aria-valuenow')) === 50, 'double-click did not balance');
  });
  await test('delayed file reads stay in the originating pane when focus changes', async () => {
    await window.workspaceTest.controls({ readDelay: 450 }); await activate(thirdId);
    const pending = state.openMarkdownFileByRelPath('slow.md'); await settle(60); await activate(secondId); await pending; await settle();
    assert(state.editorPanes.find(p => p.id === thirdId).document.relPath === 'slow.md', 'read did not finish in origin pane');
    assert(state.activeMarkdownRelPath === 'beta.md' && state.activeEditorPaneId === secondId, 'delayed read hijacked active pane');
  });
  await test('typing while loading and closing a loading pane cannot overwrite another document', async () => {
    await activate(fourthId); const v = viewOf(fourthId), originalPath = state.activeMarkdownRelPath;
    const pending = state.loadMarkdownFileInEditor('typing.md'); await settle(50); v.dispatch({ changes: { from: v.state.doc.length, insert: '\nTyping wins.' } }); await pending; await settle();
    assert(state.activeMarkdownRelPath === originalPath && viewOf(fourthId).state.doc.toString().trimEnd().endsWith('Typing wins.'), 'read discarded intervening typing');
    const late = state.loadMarkdownFileInEditor('late.md'); await settle(50); await state.closeEditorPane(fourthId); await late; await settle();
    assert(state.editorPanes.length === 3 && state.editorPanes.every(p => p.document.relPath !== 'late.md'), 'closed pane read affected surviving panes');
    await window.workspaceTest.controls({ readDelay: 0 });
  });
  await test('reopening a clean cached file reads external edits without replacing open sessions', async () => {
    const temporary = await split(secondId, 'x');
    await state.openMarkdownFileByRelPath('late.md'); await settle();
    await state.openMarkdownFileByRelPath('beta.md'); await settle();
    await window.workspaceTest.controls({ externalWrite: { relPath: 'late.md', content: '# Changed outside MarkVein\n' } });
    await state.openMarkdownFileByRelPath('late.md'); await settle();
    assert(state.documentMarkdown === '# Changed outside MarkVein\n', 'reopened file kept obsolete cached content');
    await state.closeEditorPane(temporary); await activate(secondId);
  });
  await test('slow saves serialize by file and failed saves retain dirty content for retry', async () => {
    await activate(secondId); await window.workspaceTest.controls({ writeDelay: 350 });
    const v = viewOf(secondId); v.dispatch({ changes: { from: v.state.doc.length, insert: '\nFirst save' } }); await settle(550);
    v.dispatch({ changes: { from: v.state.doc.length, insert: '\nLatest save' } }); await state.flushAllMarkdownSaves(); await settle(800);
    assert((await window.workspaceTest.read({ relPath: 'beta.md' })).content.trimEnd().endsWith('Latest save'), 'old save overwrote new text');
    const saved = v.state.doc.toString();
    v.dispatch({ changes: { from: v.state.doc.length, insert: '\nTemporary edit' } }); await settle(550);
    state.updateMarkdown(saved); await settle(1000); await state.flushAllMarkdownSaves();
    assert((await window.workspaceTest.read({ relPath: 'beta.md' })).content === saved, 'in-flight save persisted an edit that was undone');
    await window.workspaceTest.controls({ writeDelay: 0, failWrites: true }); v.dispatch({ changes: { from: v.state.doc.length, insert: '\nRetry me' } }); await settle(650);
    assert(state.saveStatus === 'error' && state.isMarkdownDirty('beta.md'), 'failed save incorrectly marked clean');
    await window.workspaceTest.controls({ failWrites: false }); await state.flushAllMarkdownSaves();
    assert((await window.workspaceTest.read({ relPath: 'beta.md' })).content.trimEnd().endsWith('Retry me'), 'retry lost unsaved text');
  });
  await test('long mixed Markdown remains stable across split resize, independent scrolling and source round trips', async () => {
    await activate(firstId);
    const source = Array.from({ length: 50 }, (_, i) => `# Chapter ${i}\n\nParagraph ${i}. Long document example.\n\n| Name | Value |\n| --- | --- |\n| Row | ${i} |\n\n$$\nE = mc^2 + ${i}\n$$\n\n![pixel](data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=)\n\n~~~js\nconst value = ${i};\n~~~\n`).join('\n');
    state.updateMarkdown(source); await settle(500); const v = viewOf(firstId);
    const fourth = await split(firstId, 'x'); await activate(firstId); v.scrollDOM.scrollTop = v.scrollDOM.scrollHeight * .6; await settle(400);
    const beforeAnchor = state.markdownEditorRef.captureLayoutAnchor(); const scroll = v.scrollDOM.scrollTop, neighbor = viewOf(fourth); neighbor.scrollDOM.scrollTop = 0; await settle();
    assert(Math.abs(v.scrollDOM.scrollTop - scroll) < 3, 'scrolling another pane moved this one');
    state.mode = 'source'; await settle(350); state.mode = 'preview'; await settle(600);
    const afterAnchor = state.markdownEditorRef.captureLayoutAnchor();
    // Different widths/source modes legitimately update offscreen height
    // estimates. The visible source block and its screen offset must stay put.
    assert(afterAnchor.position === beforeAnchor.position && Math.abs(afterAnchor.top - beforeAnchor.top) < 3, `visible content jumped: ${JSON.stringify(beforeAnchor)} -> ${JSON.stringify(afterAnchor)}`);
    assert(v.state.doc.toString() === source && neighbor.state.doc.toString() === source, 'mixed source corrupted');
    await window.workspaceTest.screenshot('long-document-splits'); await state.closeEditorPane(fourth); await settle();
  });
  await test('closing a split collapses its branch and leaves other views and documents intact', async () => {
    const view = viewOf(secondId); await state.closeEditorPane(thirdId); await settle();
    assert(state.editorPanes.length === 2 && document.querySelectorAll('.editor-pane-divider').length === 1, 'branch did not collapse');
    assert(viewOf(secondId) === view && view.state.doc.toString().includes('Retry me'), 'surviving editor changed');
    await activate(secondId); await state.renameStorageNode('beta.md', 'renamed.md'); await settle(400);
    assert(state.activeMarkdownRelPath === 'renamed.md' && document.querySelector(`[data-tab-header="${secondId}"]`).textContent.includes('renamed'), 'rename did not follow pane');
    await window.workspaceTest.controls({ width: 840, height: 600 }); await settle(350);
    assert(document.querySelectorAll('.editor-new-tab').length === 2, 'compact pane actions missing');
    await window.workspaceTest.screenshot('compact-splits');
    await state.flushAllMarkdownSaves(); state.persistStorageState();
    localStorage.setItem('workspace-test-expected', JSON.stringify({ count: state.editorPanes.length, active: state.activeEditorPaneId, paths: state.editorPanes.map(p => p.document.relPath), tree: state.editorSplitTree }));
  });
  return { tests, failed: tests.filter(t => !t.passed).length };
}
export async function verifyReload() {
  const name = 'app reload restores nested pane layout, active pane and documents from disk';
  try {
    const expected = JSON.parse(localStorage.getItem('workspace-test-expected')), state = getState();
    await waitFor(() => !state.storageLoading && state.editorPanes.length === expected.count, 'layout was not restored'); await settle(800);
    assert(state.activeEditorPaneId === expected.active, 'active pane did not restore');
    assert(JSON.stringify(state.editorPanes.map(p => p.document.relPath)) === JSON.stringify(expected.paths), 'pane documents did not restore');
    assert(JSON.stringify(state.editorSplitTree) === JSON.stringify(expected.tree), 'split proportions did not restore');
    assert(expected.content !== undefined ? state.documentMarkdown === expected.content : state.documentMarkdown.trimEnd().endsWith('Retry me'), 'persisted document differs after reload');
    if (expected.blank) assert(paneElement(state.activeEditorPaneId).querySelector('.editor-new-tab-page'), 'blank active tab was not restored');
    await window.workspaceTest.screenshot('restored-splits'); return { name, passed: true };
  } catch (e) { return { name, passed: false, error: e.stack }; }
}
