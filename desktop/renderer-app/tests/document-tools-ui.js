import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { nextTick } from 'vue';
import { parseMarkdownTableModel } from '../src/editor/runtime/table-model.js';
import { readClipboardTable } from '../src/utils/table-clipboard.js';
import { runSettings } from './settings-ui.js';
import { runAnswerImport } from './answer-import-ui.js';
import { runPresentationTitles } from './presentation-titles-ui.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value, message) => { if (!value) throw new Error(message); };
export async function run() {
  const state = document.querySelector('#app').__vue_app__._instance.setupState;
  state.activeMarkdownRelPath = 'note.md'; await nextTick(); await sleep(700);
  const dom = document.querySelector('.is-scrollable .cm-editor'), view = EditorView.findFromDOM(dom);
  const results = [];
  const settle = async (ms = 120) => { await nextTick(); await sleep(ms); };
  const waitFor = async (condition, message) => { for (let i = 0; i < 100; i++) { if (condition()) return; await settle(50); } throw new Error(message); };
  const checked = () => waitFor(() => document.querySelector('.dt-controls .primary') && !document.querySelector('.dt-progress,.dt-item .is-pending'), 'resource checks did not finish');
  const selectCard = async text => { const card = [...document.querySelectorAll('.dt-item')].find(row => row.textContent.includes(text)); assert(card, `Missing card: ${text}`); card.querySelector('.dt-item-select').click(); await settle(); return card; };
  const setSearch = async value => { const input = document.querySelector('.dt-search input'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); await settle(); };
  const test = async (name, run) => { try { await run(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, error: error.stack }); document.querySelector('.doc-tool-dialog header button')?.click(); } };
  const load = async source => { state.closeSettingsWindow(); await nextTick(); state.documentToolsSession = null; state.updateMarkdown(source); await settle(300); };
  const openTools = async mode => {
    state.openSettingsWindow('general'); await settle();
    [...document.querySelectorAll('.settings-window-nav-item')].find(button => /文档工具|Document Tools/.test(button.textContent)).click(); await settle();
    document.querySelector(`[data-document-tool="${mode}"]`).click(); await settle(450);
  };
  const paste = (text, html = '', target = view.contentDOM) => { const data = new DataTransfer(); data.setData('text/plain', text); if (html) data.setData('text/html', html); target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); };
  const applyPaste = () => document.querySelector('.doc-tool-dialog footer .primary').click();
  await test('HTML spreadsheet import expands spans, escapes unsafe text and preserves cell line breaks', async () => {
    const parsed = readClipboardTable({ html: '<table><tr><th>A</th><th>B</th></tr><tr><td rowspan="2">merged</td><td>one<br>two</td></tr><tr><td>&lt;script&gt;x&lt;/script&gt;</td></tr></table>', text: '' });
    assert(parsed.merged && parsed.rows[2][0] === '' && parsed.rows[1][1] === 'one\ntwo', 'HTML grid/linebreak conversion failed');
    await load('# Paste\n\n'); view.dispatch({ selection: { anchor: view.state.doc.length } });
    const before = view.state.doc.toString();
    paste('A\tB\nA|B\t"first\nsecond"', '<table><tr><th>A</th><th>B</th></tr><tr><td>A|B</td><td>first<br>second</td></tr></table>');
    await settle(); assert(document.querySelector('.doc-tool-dialog'), 'paste review did not open');
    await window.documentToolsTest.screenshot('paste-review');
    applyPaste(); await settle();
    assert(document.activeElement === view.contentDOM, `table paste keyboard target is ${document.activeElement?.className}`);
    assert(view.state.doc.toString().includes('A\\|B') && view.state.doc.toString().includes('first<br>second'), 'special content lost during insertion');
    assert(view.dom.querySelectorAll('[data-table-edit="true"]').length === 4, 'paste is not an editable two-column table');
    assert(view.dom.querySelector('[data-table-section="body"]').textContent.includes('A|B'), 'escaped pipe renders incorrectly');
    assert(undo(view) && view.state.doc.toString() === before, 'table paste undo is not atomic');
  });
  await test('cell rectangle paste starts at focused cell, expands table and undoes in one step', async () => {
    await load('| A | B |\n| --- | ---: |\n| keep | old |\n');
    const cell = view.dom.querySelector('[data-table-section="body"][data-table-col-index="1"]');
    cell.focus(); await settle(); const before = view.state.doc.toString();
    paste('x\ty\nz\tw', '', cell); await settle(); applyPaste(); await settle();
    const next = parseMarkdownTableModel(view.state.doc.toString());
    assert(next.rows[0].join(',') === 'keep,x,y' && next.rows[1].join(',') === ',z,w', 'rectangle placement lost unaffected cells');
    assert(undo(view) && view.state.doc.toString() === before, 'rectangle paste undo failed');
  });
  await test('paste review cancels safely and rejects a stale document snapshot', async () => {
    await load('# Before\n'); view.dispatch({ selection: { anchor: view.state.doc.length } });
    paste('A\tB\nx\ty'); await settle();
    document.querySelector('.doc-tool-dialog header button').click(); await settle();
    assert(view.state.doc.toString() === '# Before\n', 'cancel mutated source');
    paste('A\tB\nx\ty'); await settle();
    view.dispatch({ changes: { from: 2, insert: 'New ' } }); const changed = view.state.doc.toString();
    applyPaste(); await settle(); assert(view.state.doc.toString() === changed, 'stale paste overwrote source');
    assert(document.querySelector('.doc-paste-error'), 'stale paste missing explanation');
  });
  await test('outline native drag moves complete chapter and children with one-step undo', async () => {
    await load('# One\n\n## Child\n\n$$x$$\n\n# Two\n\ntext\n');
    const before = view.state.doc.toString(), headings = [...document.querySelectorAll('.nav-outline-item')];
    assert(headings.length === 3, 'outline headings missing');
    assert(!document.querySelector('.document-inspector-tabs,.outline-drag-grip,.outline-drag-hint'), 'sidebar did not return to its original outline appearance');
    await window.documentToolsTest.screenshot('outline-restored');
    const dataTransfer = new DataTransfer(), source = headings[0], target = headings[2], rect = target.getBoundingClientRect();
    source.dispatchEvent(new DragEvent('dragstart', { dataTransfer, bubbles: true }));
    target.dispatchEvent(new DragEvent('dragover', { dataTransfer, clientY: rect.bottom - 2, bubbles: true, cancelable: true }));
    await settle(); assert(target.classList.contains('outline-drop-after'), 'drop insertion indicator missing');
    await window.documentToolsTest.screenshot('outline-drag');
    target.dispatchEvent(new DragEvent('drop', { dataTransfer, clientY: rect.bottom - 2, bubbles: true, cancelable: true })); await settle();
    assert(view.state.doc.toString().startsWith('# Two\n\ntext\n# One\n\n## Child'), 'whole section did not move');
    assert(undo(view) && view.state.doc.toString() === before, 'section move undo failed');
    await settle(); document.querySelectorAll('.nav-outline-item')[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true })); await settle();
    assert(view.state.doc.toString().startsWith('# Two'), 'keyboard section move failed'); undo(view);
  });
  await test('inventory includes image, table, block and inline math and navigates to exact source', async () => {
    await load('# Objects\n\n![pixel](data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=)\n\n| A | B |\n| --- | --- |\n| x | y |\n\n$$x+1$$\n\nInline $y+1$.\n');
    await openTools('inventory');
    assert(document.querySelectorAll('.dt-item').length === 4, 'inventory count incorrect');
    state.appLanguage = 'en-US'; await settle(450); assert(document.querySelector('.dt-controls').textContent.includes('Equations'), 'inventory locale did not update');
    await window.documentToolsTest.screenshot('inventory-en');
    document.querySelectorAll('.dt-location')[3].click(); await settle();
    assert(!document.querySelector('.settings-window-mask'), 'source navigation did not dismiss settings');
    assert(view.state.doc.sliceString(view.state.selection.main.head).startsWith('$y+1$'), 'inventory source navigation incorrect');
  });
  await test('resource UI identifies exact missing link and permits revisiting its source; stat checks use desktop IPC', async () => {
    await load('# Resources\n\n[Valid](asset.txt)\n\n[Missing](missing.txt)\n\n[Remote](https://example.invalid)\n');
    await openTools('resources');
    await checked();
    const cards = [...document.querySelectorAll('.dt-item')];
    assert(cards.length === 3, 'resource card count');
    assert(cards[0].textContent.includes('missing.txt') && cards[0].textContent.includes('Line 5'), 'missing path is not prioritized with its location');
    await selectCard('asset.txt'); assert(document.querySelector('.dt-detail').textContent.includes('Relative path is valid'), 'real local file not recognized');
    await selectCard('example.invalid'); assert(document.querySelector('.dt-detail').textContent.includes('not checked online'), 'remote resources reported as verified');
    view.dispatch({ changes: { from: 2, insert: 'Edited ' } }); await settle(80);
    assert(!document.querySelector('.dt-item'), 'stale resource results remained clickable during analysis');
    await settle(300); await checked();
    await selectCard('missing.txt');
    assert(document.querySelector('.settings-window-mask') && document.querySelector('.dt-detail').textContent.includes('File is missing'), 'selecting a result closed settings or lost its explanation');
    document.querySelector('.dt-locate-source').click(); await settle();
    assert(view.state.doc.sliceString(view.state.selection.main.head).startsWith('[Missing]'), 'resource source jump incorrect');
  });
  await test('local image checks distinguish valid bytes from corrupt image files', async () => {
    await load('# Images\n\n![ok](pixel.gif)\n\n![bad](broken.png)\n'); await openTools('resources');
    await checked();
    const cards = [...document.querySelectorAll('.dt-item')];
    assert(cards.find(card => card.textContent.includes('pixel.gif')).classList.contains('dt-ok'), 'valid local image not verified');
    await selectCard('broken.png');
    assert(document.querySelector('.dt-detail').textContent.includes('image cannot be decoded'), 'corrupt image silently passed checks');
    await window.documentToolsTest.screenshot('resource-errors-en');
  });
  await test('cleanup displays real before/after diff, applies chosen fixes and retains undo across source switch', async () => {
    const original = '# Start\n\n#### Jump\n\n| A | B |\n| - | - |\n| one | two | extra |\n\n```js\nconst value = 1;\n';
    await load(original); await openTools('cleanup');
    assert(document.querySelectorAll('.dt-item').length === 3, 'cleanup findings missing');
    document.querySelector('.dt-controls .primary').click(); await settle();
    const diffs = [...document.querySelectorAll('.doc-tool-diff')];
    assert(document.querySelectorAll('.dt-repair-choice').length === 3 && diffs.length === 1 && diffs[0].querySelector('.removed').textContent.includes('#### Jump') && diffs[0].querySelector('.added').textContent.includes('## Jump'), 'focused before/after preview wrong');
    assert(diffs[0].querySelector('.added .is-changed'), 'changed line is not highlighted');
    document.querySelectorAll('.dt-review-navigation button')[1].click(); await settle();
    assert(document.querySelector('.doc-tool-diff .added').textContent.includes('extra'), 'next repair did not update the diff');
    await window.documentToolsTest.screenshot('repair-en');
    document.querySelector('.doc-tool-dialog footer .primary').click(); await settle(400);
    assert(document.activeElement === view.contentDOM, `repair keyboard target is ${document.activeElement?.className}`);
    assert(view.state.doc.toString().includes('## Jump') && view.state.doc.toString().endsWith('```\n') && view.state.doc.toString().includes('extra'), 'repair lost content or failed');
    const buttons = [...document.querySelectorAll('.mode-switch-btn')];
    buttons.find(b => /Source|源码/.test(b.textContent))?.click(); await settle();
    buttons.find(b => /Preview|预览/.test(b.textContent))?.click(); await settle();
    assert(document.querySelector('.is-scrollable .cm-editor') === dom, 'repair recreated editor');
    assert(undo(view) && view.state.doc.toString() === original, 'repair undo failed');
    await openTools('cleanup'); document.querySelector('.dt-controls .primary').click(); await settle();
    view.dispatch({ changes: { from: 2, insert: 'New ' } }); await settle();
    assert(document.querySelector('.doc-tool-dialog footer .primary').disabled, 'stale diff can be applied');
    await settle(300); document.querySelector('.doc-tool-dialog .dt-notice button').click(); await settle();
    assert(!document.querySelector('.doc-tool-dialog footer .primary').disabled, 'regenerated diff stayed stale');
    document.querySelector('.doc-tool-dialog header button').click();
  });
  await test('repair respects individually selected changes', async () => {
    await load('# Start\n\n#### Jump\n\n| A | B |\n| - | - |\n| one | two | extra |\n');
    await openTools('cleanup');
    const original = view.state.doc.toString(); document.querySelector('.dt-controls .primary').click(); await settle();
    document.querySelectorAll('.dt-fix-label input')[1].click(); await settle();
    document.querySelector('.doc-tool-dialog footer .primary').click(); await settle();
    assert(view.state.doc.toString().includes('## Jump') && view.state.doc.toString().includes('| - | - |'), 'unchecked repair was applied');
    assert(undo(view) && view.state.doc.toString() === original, 'selective repair undo failed'); await settle(450);
  });
  await test('filters are independent; grouped resources keep every location and restore after locating source', async () => {
    await load('# First\n\n$alpha$\n\n[Asset](asset.txt)\n\n# Second\n\n[Again](asset.txt)\n\n[Missing](missing.txt)\n');
    await openTools('inventory'); await setSearch('alpha');
    [...document.querySelectorAll('.dt-filter')].find(button => button.textContent.includes('Equations')).click(); await settle();
    document.querySelector('[data-document-tool="resources"]').click(); await settle(450); await checked();
    assert(document.querySelector('.dt-search input').value === '' && document.querySelectorAll('.dt-item').length === 2, 'filters leaked between tools or duplicate resources were not grouped');
    await setSearch('asset second');
    assert(document.querySelectorAll('.dt-item').length === 1 && document.querySelectorAll('.dt-occurrences button').length === 2, 'search omitted a repeated reference heading or lost occurrences');
    const reads = (await window.documentToolsTest.controls()).assetReads;
    document.querySelectorAll('.dt-occurrences button')[1].click(); await settle();
    assert(!document.querySelector('.settings-window-mask') && view.state.doc.sliceString(view.state.selection.main.head).startsWith('[Again]'), 'repeated reference did not navigate to its own source');
    await openTools('resources');
    assert(document.querySelector('.dt-search input').value === 'asset second' && document.querySelector('.dt-detail h3').textContent === 'asset.txt', 'returning from source lost filters or selection');
    assert((await window.documentToolsTest.controls()).assetReads === reads, 'returning to unchanged tools needlessly repeated the audit');
    document.querySelector('[data-document-tool="inventory"]').click(); await settle();
    assert(document.querySelector('.dt-search input').value === 'alpha' && document.querySelector('.dt-filter[aria-pressed="true"]').textContent.includes('Equations'), 'inventory did not preserve its own filters');
    await setSearch('no-such-formula'); assert(document.querySelector('.dt-empty strong').textContent === 'No matching items', 'filtered empty state incorrectly reports a clean document');
    state.closeSettingsWindow(); await settle(); state.documentToolsSession = { ...state.documentToolsSession, workspaceRoot: 'a-different-workspace' };
    await openTools('resources'); await checked();
    assert(document.querySelector('.dt-search input').value === '' && (await window.documentToolsTest.controls()).assetReads > reads, 'another workspace reused a same-named document cache');
  });
  await test('resource checks cancel, retry, and cannot publish results from a replaced document', async () => {
    await load('# Slow\n\n[File](asset.txt)\n');
    try {
      await window.documentToolsTest.controls({ delay: 1100 });
      await openTools('resources'); assert(document.querySelector('.dt-cancel'), 'automatic audit did not start');
      document.querySelector('.dt-cancel').click(); await settle(1300);
      assert(document.querySelector('.dt-result-summary').textContent.includes('cancelled') && !document.querySelector('.dt-ok'), 'cancelled audit published a result');
      document.querySelector('.dt-controls .primary').click(); await settle(80);
      [...document.querySelectorAll('.dt-filter')].find(button => button.textContent.includes('Pending')).click(); await settle();
      state.updateMarkdown('# Replacement\n\n[Missing](missing.txt)\n'); await settle(80);
      assert(!document.querySelector('.dt-item'), 'old document locations remained clickable');
      await settle(400); await checked();
      assert(document.querySelectorAll('.dt-item').length === 1 && document.querySelector('.dt-item').textContent.includes('missing.txt') && !document.querySelector('.dt-ok'), 'old result overwrote the new document audit');
      assert(document.querySelector('.dt-filter[aria-pressed="true"]').textContent.includes('All'), 'completed checks left the removed Pending filter active');
      document.querySelector('.dt-controls .primary').click(); await settle(80);
      assert(document.querySelector('.dt-progress'), 'retry has no progress indication'); await checked();
    } finally { await window.documentToolsTest.controls({ delay: 0 }); }
  });
  await test('long inventory restores its loaded rows and scroll position; incomplete analyses are not reused', async () => {
    await load('# Long inventory\n\n' + Array.from({ length: 130 }, (_, i) => `$x_{${i}}$`).join('\n\n'));
    await openTools('inventory'); assert(document.querySelectorAll('.dt-item').length === 100, 'long list was not bounded');
    document.querySelector('.dt-more').click(); await settle();
    const pane = document.querySelector('.dt-results'); pane.scrollTop = pane.scrollHeight; await settle();
    document.querySelectorAll('.dt-item-select')[120].click(); await settle();
    const scrollTop = pane.scrollTop;
    document.querySelector('.dt-locate-source').click(); await settle(); await openTools('inventory');
    assert(document.querySelectorAll('.dt-item').length === 130 && Math.abs(document.querySelector('.dt-results').scrollTop - scrollTop) < 3 && document.querySelector('.dt-detail h3').textContent.includes('120'), 'returning lost a late selection or scroll position');
    state.updateMarkdown('# Fresh\n\n$brandNew$\n'); await settle(50); state.closeSettingsWindow(); await settle(50);
    await openTools('inventory');
    assert(document.querySelectorAll('.dt-item').length === 1 && document.querySelector('.dt-detail').textContent.includes('brandNew'), 'an incomplete analysis cache hid the new document');
  });
  await test('tools and repair dialogs follow light, dark, amber, custom accent and UI font tokens', async () => {
    await load('# Themes\n\n#### Jump\n\n| A | B |\n| - | - |\n| long | value | extra |\n'); await openTools('cleanup');
    const root = document.querySelector('.app-root-shell'), probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--yc-bg-panel);color:var(--yc-text-primary);border-color:var(--yc-accent);font-family:var(--yc-font-ui)'; root.append(probe);
    const checkTheme = element => {
      const actual = getComputedStyle(element), expected = getComputedStyle(probe);
      assert(actual.backgroundColor === expected.backgroundColor && actual.color === expected.color && actual.fontFamily === expected.fontFamily, `theme surface/text/font mismatch: ${actual.backgroundColor} / ${expected.backgroundColor}; body: ${document.body.style.getPropertyValue('--yc-bg-panel')}; surface token: ${actual.getPropertyValue('--yc-bg-panel')}; body theme: ${document.body.dataset.theme}`);
      const primary = element.querySelector('.primary');
      assert(getComputedStyle(primary).borderTopColor === expected.borderTopColor, 'primary action ignored theme accent');
    };
    try {
      for (const theme of ['default-light', 'default-dark', 'paper-amber']) {
        state.activeThemeId = theme; await settle(400); checkTheme(document.querySelector('.document-tools-panel'));
        await window.documentToolsTest.screenshot(`tools-${theme}`);
        document.querySelector('.dt-controls .primary').click(); await settle(); checkTheme(document.querySelector('.doc-tool-dialog'));
        await window.documentToolsTest.screenshot(`review-${theme}`);
        document.querySelector('.doc-tool-dialog header button').click(); await settle();
      }
      state.activeThemeId = 'default-light'; state.themeAccentEnabled = true; state.applyThemeAccentRgb({ r: 122, g: 74, b: 164 }); await settle(400);
      root.style.setProperty('--yc-font-ui', 'Georgia, serif'); state.syncFloatingThemeBridge(); await settle();
      checkTheme(document.querySelector('.document-tools-panel'));
      document.querySelector('.dt-review-one').click(); await settle(); checkTheme(document.querySelector('.doc-tool-dialog'));
      assert(document.querySelectorAll('.dt-fix-label input:checked').length === 1, 'per-item preview selected unrelated repairs');
      assert(getComputedStyle(document.querySelector('.doc-tool-dialog h2')).fontFamily.includes('Georgia'), 'dialog title ignores UI font');
      await window.documentToolsTest.screenshot('review-custom-theme');
      document.querySelector('.doc-tool-dialog header button').click(); await settle();
      const customSheet = document.createElement('style');
      customSheet.textContent = '@media (min-width: 1px) { #app.app-root-shell[data-theme="default-light"] { --yc-bg-panel: #edf7f0; --yc-test-imported-token: #123456; } }';
      document.head.append(customSheet);
      try {
        state.syncFloatingThemeBridge(); await settle(); checkTheme(document.querySelector('.document-tools-panel'));
        document.querySelector('.dt-controls .primary').click(); await settle(); checkTheme(document.querySelector('.doc-tool-dialog'));
        assert(document.body.style.getPropertyValue('--yc-test-imported-token').trim() === '#123456', 'stylesheet-only custom theme token did not reach floating dialogs');
        document.querySelector('.doc-tool-dialog header button').click(); await settle();
      } finally { customSheet.remove(); state.syncFloatingThemeBridge(); }
      assert(!document.body.style.getPropertyValue('--yc-test-imported-token'), 'removed theme token survived through body inheritance');
    } finally { root.style.removeProperty('--yc-font-ui'); state.themeAccentEnabled = false; state.activeThemeId = 'default-light'; state.syncFloatingThemeBridge(); probe.remove(); await settle(400); }
  });
  await test('compact windows keep tools and repair actions reachable without horizontal overflow', async () => {
    await load('# Compact\n\n#### Jump\n\n| A | B |\n| - | - |\n| one | two | extra |\n'); await openTools('cleanup');
    try {
      await window.documentToolsTest.controls({ width: 940, height: 760 }); await settle(450);
      for (const selector of ['.settings-document-tools', '.dt-controls', '.dt-workbench', '.dt-detail']) {
        const el = document.querySelector(selector); assert(el.clientHeight > 35 && el.scrollWidth <= el.clientWidth + 2, `compact overflow/collapse: ${selector}`);
      }
      const nav = document.querySelector('.settings-window-nav-item').getBoundingClientRect(), sidebar = document.querySelector('.settings-window-sidebar').getBoundingClientRect();
      assert(nav.top >= sidebar.top && nav.bottom <= sidebar.bottom && sidebar.height < 100, 'compact settings navigation is clipped or consumes the work area');
      const actions = document.querySelector('.dt-controls .primary').getBoundingClientRect(); assert(actions.right <= innerWidth && actions.bottom <= innerHeight, 'tool action outside viewport');
      await window.documentToolsTest.screenshot('tools-compact');
      await window.documentToolsTest.controls({ width: 680, height: 760 }); await settle(400);
      const listBounds = document.querySelector('.dt-results').getBoundingClientRect(), detailBounds = document.querySelector('.dt-detail').getBoundingClientRect();
      assert(detailBounds.top >= listBounds.bottom - 1 && detailBounds.height > 70, 'small workbench did not stack or collapsed details');
      assert(document.querySelector('.settings-document-tools').scrollWidth <= document.querySelector('.settings-document-tools').clientWidth + 2, 'small workbench overflows horizontally');
      await window.documentToolsTest.screenshot('tools-small');
      document.querySelector('.dt-controls .primary').click(); await settle();
      await window.documentToolsTest.controls({ width: 860, height: 680 }); await settle(450);
      const dialog = document.querySelector('.doc-tool-dialog'), footer = dialog.querySelector('footer').getBoundingClientRect();
      assert(dialog.scrollWidth <= dialog.clientWidth + 2 && footer.bottom < innerHeight && footer.top > 0, 'repair action clipped');
      await window.documentToolsTest.screenshot('review-compact'); document.querySelector('.doc-tool-dialog header button').click();
    } finally { await window.documentToolsTest.controls({ width: 1280, height: 900 }); await settle(400); }
  });
  results.push(...await runSettings({ state, view, settle, load }));
  results.push(...await runAnswerImport({ state, view, settle, load }));
  await load('# Start\n\n#### Jump\n\n| A | B |\n| - | - |\n| one | two | extra |\n');
  // Leave a representative review available for visual inspection.
  state.appLanguage = 'zh-CN'; await settle(450);
  await openTools('cleanup');
  document.querySelector('.dt-controls .primary')?.click(); await settle();
  await window.documentToolsTest.screenshot('repair-zh');
  state.appLanguage = 'en-US'; await settle(350);
  assert(document.querySelector('.dt-repair-choice button').textContent.includes('Heading jumps'), 'open repair preview did not translate with locale');
  state.appLanguage = 'zh-CN'; state.activeThemeId = 'default-dark'; await settle(350);
  assert(document.querySelector('.doc-tool-dialog.is-dark'), 'repair dialog did not follow dark theme');
  await window.documentToolsTest.screenshot('repair-dark');
  state.closeSettingsWindow();
  results.push(...await runPresentationTitles({ state, settle, load }));
  return { results, failed: results.filter(r => !r.passed).length };
}
