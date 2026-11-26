import { EditorView } from '@codemirror/view';
import { undo } from '@codemirror/commands';
import { nextTick } from 'vue';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value, message) => { if (!value) throw new Error(message); };

export async function run() {
  const name = 'actual App layout has one scroll owner and reuses its editor across source mode';
  try {
    const state = document.querySelector('#app').__vue_app__._instance.setupState;
    state.activeMarkdownRelPath = 'rendering-test.md';
    await nextTick();
    await sleep(1200);
    state.updateMarkdown(Array.from({ length: 100 }, (_, i) => [
      `# App section ${i}`, '', '长文档的应用布局验证。'.repeat(25), '',
      '$$x^2 + y^2 = z^2$$', '', '| Name | Value |', '| --- | --- |', '| Example | 42 |', ''
    ].join('\n')).join('\n'));
    await nextTick();
    let dom;
    for (let i = 0; i < 30 && !dom; i++) {
      await sleep(200);
      dom = document.querySelector('.is-scrollable .cm-editor');
    }
    assert(dom, 'editor not mounted in application');
    const view = EditorView.findFromDOM(dom);
    const settle = async () => {
      await nextTick();
      await new Promise(resolve => view.requestMeasure({ read: () => null, write: resolve }));
      await sleep(60);
    };
    await settle();
    const rect = view.scrollDOM.getBoundingClientRect();
    const content = document.querySelector('.workspace-content-shell').getBoundingClientRect();
    assert(rect.height > 100 && rect.bottom <= content.bottom + 1, `unbounded application scroller: ${JSON.stringify({ rect, content })}`);
    assert(view.scrollDOM.scrollHeight > rect.height * 20, 'application long document not loaded');
    assert(document.documentElement.scrollHeight <= innerHeight + 2, 'whole window scrolls with document');
    view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight * 0.5;
    await settle();
    const original = view.state.doc.toString();
    view.dispatch({ changes: { from: 2, insert: 'edited ' } });
    await settle();
    const line = view.lineBlockAtHeight(rect.top + 8 - view.documentTop);
    const top = view.documentTop + line.top;
    const buttons = [...document.querySelectorAll('.mode-switch-btn')];
    const source = buttons.find(button => /源码|Source/.test(button.textContent));
    const preview = buttons.find(button => /预览|Preview/.test(button.textContent));
    assert(source && !source.disabled && preview, 'mode toolbar unavailable');
    source.click();
    await settle();
    assert(!view.dom.querySelector('.cm-math-widget'), 'App source switch did not take effect');
    preview.click();
    await settle();
    assert(document.querySelector('.is-scrollable .cm-editor') === dom, 'App destroyed editor on source switch');
    assert(Math.abs(view.documentTop + view.lineBlockAt(line.from).top - top) < 4, `App source round trip shifted content: ${top} -> ${view.documentTop + view.lineBlockAt(line.from).top}; document=${view.state.doc.length}, scroll=${view.scrollDOM.scrollTop}`);
    assert(undo(view) && view.state.doc.toString() === original, 'App lost undo history');
    await settle();
    return { name, passed: true, editorHeight: rect.height, documentLines: view.state.doc.lines };
  } catch (error) {
    return { name, passed: false, error: error.stack || error.message };
  }
}
