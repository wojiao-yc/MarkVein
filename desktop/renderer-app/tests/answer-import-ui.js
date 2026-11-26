import { convertAnswer, collectAnswerImages, answerPreviewHtml } from '../src/utils/answer-import.js';
import { undo } from '@codemirror/commands';
import { indexDocumentTools } from '../src/utils/document-tools.js';
const assert = (value, message) => { if (!value) throw new Error(message); };
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const rich = `<h1>AI 回答</h1><p>这是 <strong>完整正文</strong>。</p><table><tr><th>名称</th><th>值</th></tr><tr><td>A|B</td><td><em>two</em><br>lines</td></tr></table><h2>代码</h2><pre><code class="language-js">const fence = "\x60\x60\x60";\n  console.log(fence);</code></pre><p>行内 <span class="katex"><span class="katex-mathml"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x2</span></span></p><div class="katex-display"><span class="katex"><math><annotation encoding="application/x-tex">\\frac{a}{b}</annotation></math></span></div><blockquote><p>保留引用</p></blockquote><ul><li>第一条<ul><li>子项目</li></ul></li><li>第二条</li></ul><p>最后一段</p>`;
export async function runAnswerImport({ state, view, settle, load }) {
  const results = [], test = async (name, fn) => { try { await fn(); results.push({ name, passed: true }); } catch (error) { results.push({ name, passed: false, error: error.stack }); document.querySelector('.doc-tool-dialog header button')?.click(); } finally { state.appLanguage = 'zh-CN'; } };
  const paste = (html, text = '') => { const data = new DataTransfer(); data.setData('text/html', html); data.setData('text/plain', text); view.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); };
  const apply = () => document.querySelector('[data-answer-apply]').click();
  await test('rich answers retain all headings, tables, code, annotated formulas, nested lists and trailing prose', async () => {
    const result = convertAnswer({ html: rich });
    assert(result.markdown.startsWith('# AI 回答') && result.markdown.endsWith('最后一段'), 'prose boundaries lost');
    assert(result.markdown.includes('**完整正文**') && result.markdown.includes('A\\|B') && result.markdown.includes('*two*<br>lines'), 'inline/table structure lost');
    assert(result.markdown.includes('````js\nconst fence = "```";\n  console.log(fence);\n````'), 'code whitespace or variable fence lost');
    assert(result.markdown.includes('$x^2$') && result.markdown.includes('$$\n\\frac{a}{b}\n$$') && !result.markdown.includes('x2'), 'formula source lost/duplicated');
    assert(indexDocumentTools(result.markdown).blocks.some(block => block.type === 'table'), 'table is not editable Markdown');
    assert(result.markdown.includes('  - 子项目') && result.markdown.includes('> 保留引用'), 'nested list/quote missing');
    const delimiters = convertAnswer({ text: 'Inline \\(x^2\\)\n\n\\[\\frac{a}{b}\\]\n\n```text\n\\(literal\\)\n```' });
    assert(delimiters.markdown.includes('$x^2$') && delimiters.markdown.includes('$$\n\\frac{a}{b}\n$$') && delimiters.markdown.includes('\\(literal\\)'), 'plain LaTeX delimiter conversion changed code or lost formulas');
  });
  await test('plain Markdown images are collected without rewriting fenced code or confusing image 1 and 10', async () => {
    const source = '# Keep\n\n![图](https://example.com/a.png)\n\n```md\n![literal](https://example.com/code.png)\n```\n';
    const result = convertAnswer({ text: source });
    assert(result.images.length === 1 && result.images[0].src === 'https://example.com/a.png', `wrong image index: ${JSON.stringify(result)}`);
    assert(result.markdown.includes('![literal](https://example.com/code.png)') && result.markdown.includes('markvein-import://image/1'), 'code image changed');
    const ten = convertAnswer({ html: Array.from({ length: 10 }, (_, i) => `<img src="https://example.com/${i}.png">`).join('') });
    assert(ten.images.length === 10 && ten.markdown.includes('markvein-import://image/10)'), 'image markers collide');
    const reviewed = collectAnswerImages('![saved](markvein-assets-test/a.gif)\n![new](https://example.com/new.png)', [], 'en-US', '', ['markvein-assets-test/a.gif']);
    assert(reviewed.images.length === 1 && reviewed.images[0].src === 'https://example.com/new.png' && reviewed.markdown.includes('(markvein-assets-test/a.gif)'), 'edited images or already saved paths mishandled');
  });
  await test('lossy structures have explicit notices and preview cannot execute page content or fetch remote assets', async () => {
    const result = convertAnswer({ html: '<h1>Keep</h1><table><tr><td colspan="2">merged</td></tr><tr><td>x</td></tr></table><math><mi>mystery</mi></math><canvas title="Plot"></canvas><p onclick="alert(1)">text<a href="javascript:alert(1)">bad</a></p><script>window.pwned=1</script>' });
    for (const code of ['merged-table', 'table-header', 'math-source', 'unsupported', 'link']) assert(result.issues.some(issue => issue.code === code), `missing warning ${code}`);
    assert(result.markdown.includes('mystery') && result.markdown.includes('Plot') && !result.markdown.includes('window.pwned'), 'fallback text missing or active content kept');
    const html = answerPreviewHtml('<script>window.pwned=1</script><img src="https://example.com/x" onerror="alert(1)">\n\n$$x^2$$');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    assert(!doc.querySelector('script,iframe,img[src^="https"],[onerror]') && doc.querySelector('meta[http-equiv]') && doc.querySelector('math'), 'preview isolation/math failed');
  });
  await test('smart paste reviews a mixed answer before one-step insertion and undo; stale snapshots cannot overwrite edits', async () => {
    await load('# Existing\n\n'); view.dispatch({ selection: { anchor: view.state.doc.length } }); const before = view.state.doc.toString();
    paste(rich, 'plain answer'); await settle(300);
    assert(document.querySelector('.answer-import-review iframe'), 'smart review not opened'); assert(view.state.doc.toString() === before, 'preview edited source');
    await window.documentToolsTest.screenshot('smart-paste-zh'); apply(); await settle(300);
    assert(view.state.doc.toString().includes('最后一段') && view.state.doc.toString().includes('\\frac{a}{b}'), 'insert lost answer content');
    assert(undo(view) && view.state.doc.toString() === before, 'smart paste not one undo step');
    paste(rich); await settle(200); view.dispatch({ changes: { from: 0, insert: 'Changed\n' } }); const changed = view.state.doc.toString(); apply(); await settle(150);
    assert(view.state.doc.toString() === changed && document.querySelector('.doc-paste-error'), 'stale paste overwrote edits'); document.querySelector('.doc-paste-error').click();
  });
  await test('pasted images use real desktop IPC and remain exportable from relative workspace paths', async () => {
    await load('# Images\n\n'); view.dispatch({ selection: { anchor: view.state.doc.length } });
    paste(`<p>Picture</p><img src="${pixel}" alt="offline">`); await settle(200); apply();
    for (let i = 0; i < 80 && document.querySelector('[data-answer-apply]'); i++) await settle(50);
    const src = indexDocumentTools(view.state.doc.toString()).resources.find(item => item.kind === 'image')?.src;
    assert(src?.startsWith('markvein-assets-') && !src.includes('://'), `image was not saved: ${src}; document=${view.state.doc.toString()}; review=${document.querySelector('.answer-import-review')?.textContent}`);
    const asset = await window.desktopWindow.readExportAsset({ src, currentRelPath: 'note.md' }); assert(asset.ok && asset.dataUrl === pixel, 'saved image unavailable to export');
    assert(undo(view), 'image paste undo failed');
  });
  await test('failed image acquisition can still import with a visible placeholder and localized reason', async () => {
    await load('# Missing\n\n'); state.appLanguage = 'en-US'; view.dispatch({ selection: { anchor: view.state.doc.length } });
    paste('<p>Retain body</p><img src="file:///nonexistent-markvein-fixture.png" alt="missing">'); await settle(200); apply(); await settle(50);
    for (let i = 0; i < 80 && document.querySelector('[data-answer-apply]')?.disabled; i++) await settle(50);
    assert(document.querySelector('.answer-import-review').textContent.includes('Image could not be saved'), `missing localized acquisition warning: ${document.querySelector('.answer-import-review').textContent}`);
    await window.documentToolsTest.screenshot('smart-paste-warning-en'); apply(); await settle(250);
    assert(view.state.doc.toString().includes('Image to restore: missing') && view.state.doc.toString().includes('Retain body'), 'warning blocked/lost import'); state.appLanguage = 'zh-CN';
  });
  await test('browser multi-turn capture preserves source, saves a new document and leaves the current document intact', async () => {
    await load('# Current draft\n'); const before = view.state.doc.toString();
    state.incomingAnswer = { title: 'Captured answer test', sourceUrl: 'https://chatgpt.com/c/fixture', turns: [{ role: 'user', text: 'Explain equations' }, { role: 'assistant', html: rich + `<img src="${pixel}">` }] };
    await settle(250); assert(document.querySelector('.answer-import-review').textContent.includes('文档名称'), 'browser import did not open');
    await window.documentToolsTest.screenshot('browser-import-review'); apply();
    for (let i = 0; i < 80 && document.querySelector('[data-answer-apply]'); i++) await settle(50);
    const saved = await window.documentToolsTest.importSaved();
    assert(saved?.markdown.includes('https://chatgpt.com/c/fixture') && saved.markdown.includes('Explain equations') && saved.markdown.includes('最后一段'), 'conversation or attribution missing');
    assert(saved.markdown.includes('markvein-assets-') && !saved.markdown.includes('markvein-import:'), 'new document images not materialized');
    assert(view.state.doc.toString() === before, 'test browser import overwrote unsaved draft');
  });
  await test('browser adapter reads single/multiple ChatGPT turns, keeps math source, resolves URLs and omits copy buttons', async () => {
    const frame = document.createElement('iframe'); document.body.append(frame); frame.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px';
    try {
      frame.contentDocument.body.innerHTML = `<div data-message-author-role="user">Question</div><div data-message-author-role="assistant"><div class="markdown">${rich}<button>Copy code</button><img src="${pixel}"></div></div>`;
      await new Promise((resolve, reject) => { const script = frame.contentDocument.createElement('script'); script.src = `${location.origin}/__test-extension.js`; script.onload = resolve; script.onerror = reject; frame.contentDocument.head.append(script); });
      const capture = frame.contentWindow.markveinCapture.capture();
      assert(capture.turns.length === 2 && capture.turns[0].role === 'user', 'turn selection/roles failed');
      assert(capture.turns[1].html.includes('application/x-tex') && !capture.turns[1].html.includes('<button'), 'math source missing or button noise retained');
      const assets = await frame.contentWindow.markveinCapture.assets(capture.turns); assert(assets.assets[0]?.dataUrl === pixel, 'browser image capture failed');
      frame.contentDocument.body.innerHTML = '<div class="ds-markdown"><h1>DeepSeek</h1><p>answer</p></div>';
      assert(frame.contentWindow.markveinCapture.capture().adapter === 'DeepSeek', 'DeepSeek fallback missing');
    } finally { frame.remove(); }
  });
  await test('themed option popovers support keyboard selection, dismissal and editor width has an actual live preview', async () => {
    state.openSettingsWindow('editor'); await settle(250);
    const native = document.getElementById('editor-body-font'), button = native.nextElementSibling;
    assert(button.getAttribute('role') === 'combobox', 'native popup not replaced'); button.click(); await settle(30);
    assert(document.querySelector('[role=listbox]') && button.getAttribute('aria-expanded') === 'true', 'styled list did not open');
    await window.documentToolsTest.screenshot('settings-styled-options');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await settle(200);
    assert(native.selectedIndex === native.options.length - 1 && !document.querySelector('[role=listbox]'), 'keyboard select failed');
    state.editorFonts = { body: 'theme', code: 'theme' }; await settle(200);
    assert(button.textContent.includes(state.appLanguage === 'zh-CN' ? '跟随主题' : 'Theme default'), 'programmatic font reset left stale option label');
    button.click(); await settle(30); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await settle(50);
    assert(!document.querySelector('[role=listbox]') && state.settingsWindow.open, 'Escape closed settings instead of the option list');
    const range = document.getElementById('editor-width-range'); range.scrollIntoView({ block: 'center' });
    range.value = '560'; range.dispatchEvent(new Event('input', { bubbles: true })); await settle(300);
    const narrow = document.querySelector('.editor-width-preview article').getBoundingClientRect().width;
    range.value = '1120'; range.dispatchEvent(new Event('input', { bubbles: true })); await settle(300);
    const wide = document.querySelector('.editor-width-preview article').getBoundingClientRect().width;
    assert(wide > narrow * 1.9 && state.displayWidth === 1120 && localStorage.getItem('markvein.editor-width') === '1120', 'width preview/model/persistence did not track bar');
    assert(!document.querySelector('.settings-page-kicker') && !document.querySelector('.settings-window-sidebar-title small') && document.querySelector('.settings-brand-mark img')?.naturalWidth, 'settings text/icon cleanup incomplete');
    await window.documentToolsTest.screenshot('settings-width-preview'); state.editorFonts = { body: 'theme', code: 'theme' }; state.displayWidth = 980; state.closeSettingsWindow();
  });
  await test('export option popovers inherit the app theme and write boolean/numeric models correctly', async () => {
    await load('# Exported answer\n\nText.'); state.exportDialogOpen = true; await settle(350);
    try {
      const native = document.querySelector('select[data-option="landscape"]'), button = native?.nextElementSibling;
      assert(button?.getAttribute('role') === 'combobox', 'export still uses native popup');
      button.click(); await settle(30); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await settle(120);
      assert(native.selectedIndex === 1 && button.textContent.includes('横向'), 'boolean option model was not updated');
    } finally { state.exportDialogOpen = false; await settle(150); }
  });
  return results;
}
