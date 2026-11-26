import { EditorView } from '@codemirror/view';
import { undo, redo } from '@codemirror/commands';
import { presentationDecorationsField } from '../src/editor/extensions/presentation.js';
import { createMarkdownEditor } from '../src/editor/core/create-editor.js';
import { parseMarkdownToPreviewDocument } from '../src/editor/parser/parse-preview-document.js';
import '../src/themes/base/index.css';
import '../src/themes/default-light/index.css';
import '../src/styles/main.css';
import '../src/styles/editor.css';
import '../src/styles/document-layout.css';
import '../src/styles/typography.css';
import '../src/styles/headings.css';
import '../src/styles/lists.css';
import '../src/styles/blockquote.css';
import '../src/styles/code-block.css';
import '../src/styles/special-blocks.css';
import '../src/styles/editor-theme.css';
import 'katex/dist/katex.min.css';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let activeView;
const settle = async () => {
  await sleep(40);
  await new Promise(resolve => activeView.requestMeasure({ read: () => null, write: resolve }));
  await sleep(40);
};
const assert = (condition, message) => { if (!condition) throw new Error(message); };
export const fixture = (sections = 120) => Array.from({ length: sections }, (_, i) => [
  `# Section ${i}`, '',
  (`第 ${i} 节，长段落 **粗体**、*斜体*、~~删除线~~、==高亮==、[链接](https://example.com)、[[Wiki]] 和 $a^2+b^2=c^2$。`).repeat(12), '',
  '> [!NOTE] 提示', '> 包含 **强调** 和引用内容。', '',
  '- [x] 已完成任务', '- 普通列表', '  - 嵌套列表', '',
  '```js', 'const value = "$$ and | table | are code";', ...Array.from({ length: 12 }, (_, j) => `console.log(${i}, ${j});`), '```', '',
  '$$', String.raw`\begin{aligned} f(x)&=\frac{x^2}{1+x}\\g(x)&=\sum_{n=0}^{20} n^2 \end{aligned}`, '$$', '',
  '| Name | Value |', '| --- | ---: |', ...Array.from({ length: 8 }, (_, j) => `| **Row ${i}-${j}** | value |`), '',
  `![diagram](${location.origin}/tests/diagram.svg)`, '', '---', ''
].join('\n')).join('\n');

export async function run() {
  const results = [];
  const host = document.querySelector('#editor');
  let scroll = document.querySelector('#scroll');
  let api, view;
  const mount = async (doc = fixture()) => {
    api?.destroy();
    scroll.scrollTop = 0;
    api = createMarkdownEditor({ parent: host, doc });
    view = EditorView.findFromDOM(host.querySelector('.cm-editor'));
    activeView = view;
    scroll = view.scrollDOM;
    await document.fonts.ready;
    await settle();
  };
  const test = async (name, callback) => {
    const start = performance.now();
    try { const details = await callback(); results.push({ name, passed: true, ms: Math.round(performance.now() - start), ...details }); }
    catch (error) { results.push({ name, passed: false, error: error.message, layout: {
      scroller: [scroll.clientHeight, scroll.scrollHeight, scroll.scrollTop, scroll.getBoundingClientRect().top],
      host: host.clientHeight, shell: host.parentElement.clientHeight, documentTop: view.documentTop, windowScroll: window.scrollY
    } }); }
    console.log(`[rendering-test] ${results.at(-1).passed ? 'PASS' : 'FAIL'} ${name}`);
  };
  const show = async node => {
    view.dispatch({ effects: EditorView.scrollIntoView(node.from, { y: 'start', yMargin: 140 }) });
    await settle();
  };
  const widgetOf = node => {
    const type = node.type === 'math_block' ? 'math' : node.type;
    return host.querySelector(`.cm-${type}-widget[data-${type}-block-id="${node.type}:${node.from}"]`);
  };
  const toggle = async node => {
    const widget = widgetOf(node);
    assert(widget, `missing ${node.type} widget`);
    const button = widget.querySelector(node.type === 'table' ? '.cm-table-widget-source-btn' : `[data-${node.type === 'math_block' ? 'math' : 'image'}-block-id]`);
    assert(button, `missing ${node.type} source button`);
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    button.click();
    await settle();
  };
  const visualAnchor = () => {
    const rect = scroll.getBoundingClientRect();
    const line = view.lineBlockAtHeight(rect.top + 150 - view.documentTop);
    return { from: line.from, top: view.documentTop + line.top };
  };
  await mount();
  await test('long mixed document uses virtual rendering', async () => {
    assert(view.state.doc.lines > 5000, 'fixture must contain thousands of lines');
    assert(host.querySelectorAll('.cm-line').length < 500, 'entire document mounted');
    assert(host.querySelector('.cm-block-heading'), 'missing heading');
  });
  await test('source mode toggles without requiring an edit or cursor movement', async () => {
    api.setPresentationEnabled(false);
    await settle();
    assert(!host.querySelector('.cm-math-widget, .cm-table-widget, .cm-image-widget'), 'preview widgets remain in source mode');
    api.setPresentationEnabled(true);
    await settle();
    assert(host.querySelector('.cm-block-heading'), 'preview not restored');
  });
  await test('block previews participate in the height map', async () => {
    api.setPresentationEnabled(true);
    const nodes = parseMarkdownToPreviewDocument(api.getDoc()).nodes;
    for (const type of ['math_block', 'table', 'image']) {
      const node = nodes.find(n => n.type === type);
      await show(node);
      const widget = host.querySelector(type === 'math_block' ? '.cm-math-widget' : type === 'table' ? '.cm-table-widget' : '.cm-image-widget');
      assert(widget && !widget.closest('.cm-line'), `${type} is still laid out as an inline widget`);
      assert(view.lineBlockAt(node.from).height >= widget.getBoundingClientRect().height - 2, `${type} height missing from height map`);
    }
  });
  await test('scrolling down and up settles without stationary viewport drift', async () => {
    await mount();
    for (const fraction of [0.05, 0.2, 0.55, 0.9, 0.65, 0.25, 0.02]) {
      scroll.scrollTop = (scroll.scrollHeight - scroll.clientHeight) * fraction;
      await settle();
      const anchor = visualAnchor();
      await sleep(250);
      const top = view.documentTop + view.lineBlockAt(anchor.from).top;
      assert(Math.abs(top - anchor.top) < 3, `viewport drift ${top - anchor.top}px at ${fraction}`);
      assert(view.viewport.to > view.viewport.from, 'empty viewport');
    }
  });
  await test('scrolling never rebuilds presentation decorations', async () => {
    const decorations = view.state.field(presentationDecorationsField);
    scroll.scrollTop += 1500;
    await settle();
    assert(view.state.field(presentationDecorationsField) === decorations, 'scroll rebuilt decorations');
  });
  await test('deep image, math and table source round trips retain their screen position', async () => {
    const nodes = parseMarkdownToPreviewDocument(api.getDoc()).nodes;
    for (const type of ['math_block', 'table', 'image']) {
      const node = nodes.filter(n => n.type === type)[60];
      await show(node);
      for (let round = 0; round < 3; round++) {
        const before = widgetOf(node).getBoundingClientRect().top;
        await toggle(node);
        assert(host.querySelector('.cm-block-source-visible'), `${type} source did not open`);
        assert(Math.abs(widgetOf(node).getBoundingClientRect().top - before) < 3, `${type} moved on expand: ${before} -> ${widgetOf(node).getBoundingClientRect().top}, block top ${view.documentTop + view.lineBlockAt(node.from).top}`);
        // Put the caret in the source, as a real edit would, before collapsing.
        view.dispatch({ selection: { anchor: node.from + 3 } });
        await toggle(node);
        assert(Math.abs(widgetOf(node).getBoundingClientRect().top - before) < 3, `${type} moved on collapse`);
        assert(!host.querySelector(`.cm-block-${type.replaceAll('_', '-')}.cm-block-source-visible`), `${type} source did not close`);
      }
    }
  });
  await test('global source round trips in the middle retain document position and history', async () => {
    const node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.filter(n => n.type === 'heading')[65];
    await show(node);
    const originalView = view;
    const original = api.getDoc();
    view.dispatch({ changes: { from: node.from + 2, insert: 'edited ' } });
    for (let i = 0; i < 3; i++) {
      const anchor = visualAnchor();
      api.setPresentationEnabled(false);
      view.dispatch({}); // an unrelated link/theme refresh before measurement
      await settle();
      api.setPresentationEnabled(true);
      view.dispatch({});
      await settle();
      assert(Math.abs(view.documentTop + view.lineBlockAt(anchor.from).top - anchor.top) < 4, `global mode round trip lost scroll anchor: ${anchor.top} -> ${view.documentTop + view.lineBlockAt(anchor.from).top}`);
    }
    assert(view === originalView, 'editor replaced');
    assert(undo(view), 'undo history lost');
    assert(api.getDoc() === original, 'undo changed unexpected content');
    assert(redo(view), 'redo history lost');
  });
  await test('expanded blocks survive edits before their start and undo', async () => {
    await mount(fixture(8));
    for (const type of ['image', 'math_block', 'table']) {
      let node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === type);
      await show(node);
      await toggle(node);
      view.dispatch({ changes: { from: node.from, insert: 'Inserted before block\n\n' } });
      await settle();
      node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === type);
      assert(widgetOf(node), `${type} vanished after insert`);
      assert(host.querySelector(`.cm-block-${type.replaceAll('_', '-')}.cm-block-source-visible`), `${type} expansion lost after insert`);
      undo(view);
      await settle();
    }
  });
  await test('large table remains rendered while scrolling through its interior', async () => {
    await mount(['# Large table', '', '| Name | Value |', '| --- | --- |', ...Array.from({ length: 400 }, (_, i) => `| Row ${i} | ${'wrapped text '.repeat(8)} |`), '', 'END', ''].join('\n'));
    const node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === 'table');
    await show(node);
    const height = widgetOf(node).getBoundingClientRect().height;
    assert(height > 10000, 'table fixture not tall enough');
    for (const offset of [0.2, 0.5, 0.8, 0.3]) {
      scroll.scrollTop = height * offset;
      await settle();
      assert(widgetOf(node)?.querySelectorAll('tbody tr').length === 400, 'table disappeared in its interior');
      const anchor = scroll.scrollTop;
      await sleep(180);
      assert(Math.abs(scroll.scrollTop - anchor) < 3, 'table scroll drift');
    }
    await show(node);
    await toggle(node);
    await toggle(node);
    assert(widgetOf(node)?.querySelectorAll('tbody tr').length === 400, 'table lost rows after source round trip');
  });
  await test('table cell editing, source editing and undo preserve content', async () => {
    await mount('| Name | Value |\n| --- | --- |\n| row | 42 |\n\nEnd\n');
    let node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === 'table');
    const cell = widgetOf(node).querySelector('[data-table-section="body"]');
    cell.focus();
    cell.dispatchEvent(new FocusEvent('focus'));
    const focusInfo = `${document.activeElement?.className}, source=${cell.dataset.tableSourceMode}`;
    cell.textContent = 'Updated';
    cell.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    cell.blur();
    cell.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await settle();
    assert(api.getDoc().includes('Updated'), `table edit not saved: ${api.getDoc()}, focus=${focusInfo}`);
    node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === 'table');
    await toggle(node);
    const pos = api.getDoc().indexOf('42');
    view.dispatch({ changes: { from: pos, to: pos + 2, insert: '99' } });
    await settle();
    await toggle(node);
    assert(widgetOf(node).textContent.includes('99'), 'source edit not rendered');
  });
  await test('narrow layout, dark theme and read-only reconfiguration keep widgets measured', async () => {
    await mount(fixture(8));
    const node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.type === 'table');
    await show(node);
    host.style.width = '430px';
    api.setDark(true);
    api.setReadOnly(true);
    await settle();
    assert(widgetOf(node).querySelector('[data-table-edit]').contentEditable === 'false', 'table remained editable');
    assert(view.lineBlockAt(node.from).height >= widgetOf(node).getBoundingClientRect().height - 2, 'resized table measurement stale');
    api.setReadOnly(false);
    host.style.width = '';
    await settle();
  });
  await test('megabyte mixed document keeps a bounded DOM', async () => {
    await mount(fixture(600));
    assert(view.state.doc.length > 1000000, `fixture too small: ${view.state.doc.length}`);
    scroll.scrollTop = scroll.scrollHeight * 0.7;
    await settle();
    assert(host.querySelectorAll('.cm-line').length < 500, 'large document mounted in full');
    return { characters: view.state.doc.length, lines: view.state.doc.lines, mountedLines: host.querySelectorAll('.cm-line').length };
  });
  await test('inline formula source editing and undo return to the rendered formula', async () => {
    await mount(fixture(8));
    const inline = host.querySelector('.cm-inline-math-widget');
    assert(inline, 'inline formula missing');
    const from = Number(inline.dataset.mathInlineFrom);
    inline.click();
    await settle();
    assert(!host.querySelector(`[data-math-inline-from="${from}"]`), 'active formula source stayed hidden');
    view.dispatch({ changes: { from: from + 1, to: from + 2, insert: 'z' } });
    view.dispatch({ selection: { anchor: 0 } });
    await settle();
    assert(host.querySelector(`[data-math-inline-from="${from}"] .katex`), 'edited formula not restored');
    assert(undo(view), 'formula edit not undoable');
    view.dispatch({ selection: { anchor: 0 } });
    await settle();
    assert(host.querySelector(`[data-math-inline-from="${from}"] .katex`), 'formula missing after undo');
  });
  await test('delayed image above the viewport preserves the visible paragraph without focus', async () => {
    await mount(['# Delayed image', '', `![delayed](${location.origin}/__rendering_test_image__?id=${Date.now()})`, '', '# Anchor below image', '', ...Array.from({ length: 80 }, (_, i) => `Paragraph ${i}\n`)].join('\n'));
    const node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(n => n.rawText.includes('# Anchor below'));
    await show(node);
    const img = host.querySelector('img');
    assert(img && !img.complete, 'fixture image did not delay loading');
    const before = view.documentTop + view.lineBlockAt(node.from).top;
    await sleep(4200);
    await settle();
    assert(img.complete && img.naturalHeight === 1500, 'delayed image failed');
    const after = view.documentTop + view.lineBlockAt(node.from).top;
    assert(Math.abs(after - before) < 3, `delayed image shifted anchor by ${after - before}px`);
    assert(!view.hasFocus, 'test must cover loading without focus');
  });
  await test('broken images and malformed special syntax retain editable content', async () => {
    const doc = ['# Broken and incomplete', '', '![broken](data:image/png;base64,invalid)', '', '$$\\unknowncommand{x}$$', '', '| One | Two |', '| --- | --- |', '| value | unfinished', '', '```js', 'const incomplete = "', ''].join('\n');
    await mount(doc);
    assert(host.querySelector('.is-image-error'), 'missing broken image fallback');
    assert(host.querySelector('.cm-math-widget'), 'invalid formula lost its fallback');
    api.setPresentationEnabled(false);
    await settle();
    assert(api.getDoc() === doc, 'source mode changed malformed content');
    api.setPresentationEnabled(true);
    await settle();
    assert(host.querySelector('.is-image-error'), 'broken image fallback lost after source round trip');
  });
  api?.destroy();
  return { results, failed: results.filter(result => !result.passed).length };
}
