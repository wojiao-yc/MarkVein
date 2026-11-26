import { undo } from '@codemirror/commands';
import { loadEditorFonts } from '../src/utils/editor-fonts.js';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
export async function runSettings({ state, view, settle, load }) {
  const results = [];
  const test = async (name, fn) => { try { await fn(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, error: error.stack }); } };
  const select = async (id, value) => { const control = document.getElementById(id); control.value = value; control.dispatchEvent(new Event('change', { bubbles: true })); await settle(350); };
  const source = '# 写作，与思考\n\n清晨的光落在纸上，思考从这里开始。 Typography gives ideas room to breathe.\n\n## 一个小实验\n\n| 项目 | 结果 |\n| --- | --- |\n| 排版 | 清晰 |\n\n```js\nconst ideas = words.map(write);\n```\n\n$$E=mc^2$$\n';
  state.appLanguage = 'zh-CN'; state.editorFonts = { body: 'theme', code: 'theme' }; await load(source);
  document.querySelector('.doc-paste-error')?.click(); await settle();
  await test('six themes have real previews, localized names, matching palettes and terminal colors', async () => {
    state.openSettingsWindow('appearance'); await settle(300);
    assert(document.querySelectorAll('.settings-theme-card').length === 6, 'expected six built-in themes');
    for (const id of ['mist-pine', 'ink-tide', 'violet-mist']) {
      document.querySelector(`[data-theme-choice="${id}"]`).click(); await settle(400);
      const definition = state.availableThemes.find(theme => theme.id === id), rootStyle = getComputedStyle(document.querySelector('.app-root-shell'));
      assert(rootStyle.getPropertyValue('--yc-bg-panel').trim() === definition.preview.bg, `${id}: actual panel does not match its preview`);
      assert(state.resolvedXtermTheme.background === definition.xtermTheme.background && state.resolvedXtermTheme.cursor === definition.preview.accent, `${id}: terminal palette mismatch`);
      assert(document.querySelector(`[data-theme-choice="${id}"]`).getAttribute('aria-pressed') === 'true', `${id}: selection is not exposed`);
      await window.documentToolsTest.screenshot(`settings-${id}`);
      state.closeSettingsWindow(); await settle(350); await window.documentToolsTest.screenshot(`editor-${id}`);
      state.openSettingsWindow('appearance'); await settle(200);
    }
    assert(document.querySelector('[data-theme-choice="mist-pine"]').textContent.includes('雾松'), 'Chinese theme names missing');
    state.appLanguage = 'en-US'; await settle(300);
    assert(document.querySelector('[data-theme-choice="mist-pine"]').textContent.includes('Mist Pine') && document.querySelector('.settings-page-heading').textContent.includes('Appearance'), 'appearance language did not update');
  });
  await test('font controls update rendered text and code, persist independently of theme and preserve undo', async () => {
    await load(source); view.dispatch({ changes: { from: view.state.doc.length, insert: '\nKeep this edit.' } });
    const edited = view.state.doc.toString(), editorDOM = view.dom, selection = view.state.selection.main.head;
    state.openSettingsWindow('editor'); await settle(300);
    await select('editor-body-font', 'serif'); await select('editor-code-font', 'consolas');
    assert(getComputedStyle(view.scrollDOM).fontFamily.includes('SimSun'), 'rendered editor ignored body font');
    assert(getComputedStyle(document.querySelector('.editor-width-preview h3')).fontFamily.includes('SimSun'), 'font preview heading ignored selection');
    const preview = document.querySelector('.editor-width-preview'), range = document.getElementById('editor-width-range');
    assert(document.querySelectorAll('.editor-width-preview').length === 1 && !document.querySelector('.settings-font-preview'), 'typography and width still have separate previews');
    assert(preview.closest('.settings-typography')?.contains(range) && preview.closest('.settings-typography')?.contains(document.getElementById('editor-body-font')), 'font and width controls were not merged');
    assert(getComputedStyle(preview.querySelector('code')).fontFamily.startsWith('Consolas'), 'shared preview ignored code font');
    range.value = '640'; range.dispatchEvent(new Event('input', { bubbles: true })); await settle(180);
    const narrow = preview.querySelector('article').getBoundingClientRect();
    range.value = '1120'; range.dispatchEvent(new Event('input', { bubbles: true })); await settle(180);
    assert(preview.querySelector('article').getBoundingClientRect().width > narrow.width * 1.7 && getComputedStyle(preview.querySelector('h3')).fontFamily.includes('SimSun'), 'shared preview did not keep font and width in sync');
    state.displayWidth = 980; await settle(180);
    const codeLine = view.dom.querySelector('.cm-line.cm-block-code-block');
    assert(codeLine && getComputedStyle(codeLine).fontFamily.startsWith('Consolas'), 'code rendering ignored selected font');
    assert(JSON.stringify(loadEditorFonts(localStorage)) === JSON.stringify({ body: 'serif', code: 'consolas' }), 'font preferences were not persisted');
    state.applyThemeSelection('ink-tide'); await settle(350);
    assert(getComputedStyle(view.scrollDOM).fontFamily.includes('SimSun'), 'theme switch erased user typography');
    assert(view.dom === editorDOM && view.state.doc.toString() === edited && view.state.selection.main.head === selection, 'changing fonts recreated or edited the document');
    await window.documentToolsTest.screenshot('settings-fonts-dark');
    state.appLanguage = 'zh-CN'; state.applyThemeSelection('mist-pine'); await settle(350); await window.documentToolsTest.screenshot('settings-fonts-zh');
    state.closeSettingsWindow(); await settle(); assert(undo(view) && view.state.doc.toString() === source, 'font change damaged undo history');
    state.openSettingsWindow('editor'); await settle(); document.querySelector('.settings-font-footer button').click(); await settle(300);
    assert(getComputedStyle(view.scrollDOM).fontFamily.includes('Segoe UI') && !getComputedStyle(view.scrollDOM).fontFamily.includes('SimSun'), 'Use theme fonts left an old override behind');
  });
  await test('custom accent controls never overlap the palette and the hue bar stays reachable in both languages', async () => {
    const saved = { enabled: state.themeAccentEnabled, hex: state.themeAccentHex, locale: state.appLanguage };
    const intersects = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    try {
      state.themeAccentEnabled = true; state.themeAccentHex = '#8758c2'; state.openSettingsWindow('appearance');
      for (const locale of ['zh-CN', 'en-US']) {
        state.appLanguage = locale;
        for (const width of [1400, 1100, 780, 640]) {
          await window.documentToolsTest.controls({ width, height: 900 }); await settle(160);
          const editor = document.querySelector('.settings-theme-color-editor'), palette = editor.querySelector('.settings-theme-color-sv-area'), hue = editor.querySelector('.settings-theme-color-hue-slider');
          const bounds = editor.getBoundingClientRect(), panel = palette.getBoundingClientRect();
          assert(editor.scrollWidth <= editor.clientWidth + 1, `${locale}/${width}: color editor overflowed`);
          for (const control of editor.querySelectorAll('input')) {
            const rect = control.getBoundingClientRect();
            assert(rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1, `${locale}/${width}: an input escaped the color editor`);
            assert(!intersects(rect, panel), `${locale}/${width}: palette covered an input or the hue bar`);
          }
          hue.scrollIntoView({ block: 'center' }); await settle(50);
          const rect = hue.getBoundingClientRect();
          assert(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === hue, `${locale}/${width}: hue bar was covered`);
          hue.value = '160'; hue.dispatchEvent(new Event('input', { bubbles: true })); await settle(60);
          assert(Math.abs(state.themeAccentHue - 160) <= 1, `${locale}/${width}: hue input stopped updating the color`);
        }
      }
    } finally {
      state.themeAccentHex = saved.hex; state.themeAccentEnabled = saved.enabled; state.appLanguage = saved.locale;
      await window.documentToolsTest.controls({ width: 1280, height: 900 }); await settle(100);
    }
  });
  await test('settings navigation and theme/font controls remain reachable in a compact window', async () => {
    try {
      await window.documentToolsTest.controls({ width: 780, height: 740 });
      for (const section of ['general', 'editor', 'appearance', 'view']) {
        state.openSettingsWindow(section); await settle(300);
        const card = document.querySelector('.settings-studio'), sidebar = document.querySelector('.settings-window-sidebar');
        assert(card.scrollWidth <= card.clientWidth + 2, `${section}: horizontal overflow`);
        assert(sidebar.clientHeight < 90 && sidebar.clientHeight > 25, `${section}: navigation collapsed`);
        assert(document.querySelector('.settings-window-scroll').clientHeight > 250, `${section}: settings content collapsed`);
        if (section === 'appearance') await window.documentToolsTest.screenshot('settings-appearance-compact');
      }
    } finally { await window.documentToolsTest.controls({ width: 1280, height: 900 }); }
  });
  await test('short option menus have no unnecessary scrollbars; long menus remain scrollable and fit above the trigger', async () => {
    state.openSettingsWindow('editor'); await settle(200);
    for (const id of ['editor-body-font', 'editor-code-font']) {
      const button = document.getElementById(id).nextElementSibling; button.click(); await settle(50);
      const menu = document.querySelector('.mv-select-menu');
      assert(menu && menu.scrollHeight <= menu.clientHeight, `${id}: a short menu still overflows`);
      await window.documentToolsTest.screenshot(`settings-${id}-no-scrollbar`); button.click();
    }
    const holder = document.createElement('div'), select = document.createElement('select');
    holder.style.cssText = 'position:fixed;bottom:18px;left:340px;width:220px;z-index:21000';
    select.setAttribute('aria-label', 'Many options');
    for (let i = 0; i < 30; i++) select.append(new Option(`Option ${i + 1}`, String(i)));
    holder.append(select); document.body.append(holder); await settle(100);
    try {
      const button = select.nextElementSibling; button.click(); await settle(80);
      const menu = document.querySelector('.mv-select-menu');
      assert(menu.scrollHeight > menu.clientHeight && menu.getBoundingClientRect().bottom <= button.getBoundingClientRect().top, 'long menu should scroll and open above its trigger');
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); await settle(100);
      const item = menu.lastElementChild.getBoundingClientRect(), bounds = menu.getBoundingClientRect();
      assert(menu.scrollTop > 0 && item.bottom <= bounds.bottom + 1 && bounds.top >= 0, 'keyboard navigation failed to reveal the last option');
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await settle(50);
      assert(select.selectedIndex === 29, 'last option is not selectable');
    } finally { holder.remove(); await settle(50); }
  });
  await test('changing font deep in a long document keeps the visible source position and source round trips stable', async () => {
    await load(Array.from({ length: 160 }, (_, i) => `## Section ${i}\n\n${'中英文混排与字体切换 Reading with a stable layout. '.repeat(8)}\n\n`).join(''));
    view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight * .7; await settle(450);
    const editor = state.markdownEditorRef, anchor = editor.captureLayoutAnchor(), original = view.state.doc.toString();
    state.openSettingsWindow('editor'); await settle(150); await select('editor-body-font', 'kai');
    state.closeSettingsWindow(); await settle(500);
    const after = editor.captureLayoutAnchor();
    assert(Math.abs(view.state.doc.lineAt(after.position).number - view.state.doc.lineAt(anchor.position).number) <= 3, 'font change lost the current reading position');
    const top = view.scrollDOM.scrollTop; await settle(500);
    assert(Math.abs(view.scrollDOM.scrollTop - top) < 3, 'font layout keeps jumping after settling');
    const buttons = [...document.querySelectorAll('.mode-switch-btn')];
    buttons.find(button => /Source|源码/.test(button.textContent)).click(); await settle(250);
    buttons.find(button => /Preview|预览/.test(button.textContent)).click(); await settle(450);
    assert(view.state.doc.toString() === original, 'font/source switches mutated the document');
    assert(Math.abs(view.scrollDOM.scrollTop - top) < 4, 'font/source round trip lost its scroll position');
  });
  state.editorFonts = { body: 'theme', code: 'theme' }; state.applyThemeSelection('default-light'); await settle(200);
  return results;
}
