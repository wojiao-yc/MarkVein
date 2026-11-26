import { nextTick } from 'vue';
import { EditorView } from '@codemirror/view';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (condition, message) => { if (!condition) throw Error(message); };
let exportButton;
export async function checkSettings() {
  let state;
  for (let i = 0; i < 100 && !state; i++) { await sleep(50); state = document.querySelector('#app')?.__vue_app__?._instance?.setupState; }
  assert(state, 'actual App did not mount');
  state.activeMarkdownRelPath = 'export-settings.md'; await nextTick(); await sleep(1200);
  state.updateMarkdown('# 设置入口验收\n\n中文正文与 $x^2$。'); await nextTick();
  assert(![...document.querySelectorAll('button')].some(b => /导出|Export/.test(`${b.textContent} ${b.title} ${b.getAttribute('aria-label') || ''}`)), 'export still visible outside settings');
  state.openSettingsWindow('general'); await nextTick(); await sleep(100);
  const row = [...document.querySelectorAll('.settings-window-card-row')].find(r => /文档导出|Document Export/.test(r.textContent));
  exportButton = row?.querySelector('button');
  assert(exportButton && !exportButton.disabled, 'settings export entry unavailable');
  return { topbarExportRemoved: true, generalSettingsEntry: true };
}
export async function openFromSettings() {
  exportButton.click(); await nextTick();
  for (let i = 0; i < 200 && !document.querySelector('.export-preview[aria-busy="false"]'); i++) await sleep(50);
  assert(document.querySelector('.export-dialog'), 'settings button did not open export');
  assert([...document.querySelectorAll('.export-actions button')].every(b => !b.disabled), 'settings preview cannot save');
  document.querySelector('[aria-label="关闭导出预览"]').click(); await nextTick();
  assert(!document.querySelector('[data-export-measure]'), 'closing dialog leaked measurement frame');
}

export async function checkLanguageSwitch() {
  const state = document.querySelector('#app').__vue_app__._instance.setupState;
  const source = 'See [@eq:value].\n\n$$ x=1 $$\n{#eq:value} 用户标题\n\nEnd\n';
  state.updateMarkdown(source); await nextTick(); await sleep(100);
  const view = EditorView.findFromDOM(document.querySelector('.is-scrollable .cm-editor'));
  view.dispatch({ selection: { anchor: view.state.doc.length } });
  const language = document.querySelector('[aria-label="应用语言"]');
  assert(language, 'app language selector missing');
  const switchTo = async locale => { language.value = locale; language.dispatchEvent(new Event('change', { bubbles: true })); await nextTick(); };
  const ready = async locale => {
    for (let i = 0; i < 300; i++) {
      const frame = document.querySelector('.export-preview iframe');
      if (document.querySelector('.export-preview[aria-busy="false"]') && frame?.contentDocument?.documentElement.lang === locale && frame.contentDocument.URL === frame.src) break;
      await sleep(50);
    }
    assert([...document.querySelectorAll('.export-actions button')].every(b => !b.disabled), 'localized dialog cannot save');
    const frame = document.querySelector('.export-preview iframe');
    assert(frame?.contentDocument?.documentElement.lang === locale, `preview locale failed: ${locale}`);
    assert(view.state.doc.toString() === source, 'actual app locale rewrote document');
  };
  await switchTo('en-US');
  assert(exportButton.textContent.includes('Export'), 'settings entry did not switch to English');
  assert(view.dom.querySelector('.cm-document-reference')?.textContent === 'Equation 1', 'actual editor did not switch locale');
  exportButton.click(); await nextTick(); await ready('en-US');
  assert(!/[\u3400-\u9fff]/.test(document.querySelector('.export-dialog').textContent), 'English dialog contains untranslated Chinese');
  await switchTo('zh-CN'); await ready('zh-CN');
  assert(document.querySelector('#export-title').textContent === '导出与分页预览', 'dialog did not return to Chinese');
  assert(view.dom.querySelector('.cm-document-reference')?.textContent === '公式 1', 'editor did not return to Chinese');
  await switchTo('en-US'); await ready('en-US');
  window.closeLocalizedDialog = () => document.querySelector('.export-header button').click();
  return { actualLanguageSelector: true, englishUi: true, openDialogSwitchesLanguage: true, editorFollowsLanguage: true, sourcePreserved: true };
}

export async function checkSourceJump() {
  const state=document.querySelector('#app').__vue_app__._instance.setupState;
  const source='# Locate this image\n\n![Target image](missing.png)\n';
  state.updateMarkdown(source);await nextTick();await sleep(100);
  state.exportDialogOpen=true;await nextTick();
  for(let i=0;i<400&&!document.querySelector('.export-preview[aria-busy="false"]');i++)await sleep(50);
  const button=[...document.querySelectorAll('.export-issue-location button')].find(b=>b.textContent.includes('Source line'));
  assert(button,'source button unavailable');button.click();await nextTick();await sleep(100);
  const view=EditorView.findFromDOM(document.querySelector('.is-scrollable .cm-editor'));
  assert(!document.querySelector('.export-dialog')&&!document.querySelector('.settings-window-mask'),'source jump did not close overlays');
  assert(view.state.selection.main.head===source.indexOf('!['),'source jump selected the wrong position');
  assert(view.state.doc.toString()===source,'source jump changed document');
  return {selectedCorrectSource:true,closedOverlays:true};
}
