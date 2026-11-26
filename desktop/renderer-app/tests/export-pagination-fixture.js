import { buildExportDocument } from '../src/export/build-export.js';

const assert = (condition, message) => { if (!condition) throw Error(message); };
const parse = result => new DOMParser().parseFromString(result.html, 'text/html');
const build = (root, markdown, extra = {}) => buildExportDocument({ markdown, title: '复杂分页验收', currentRelPath: 'report.md', workspaceRootPath: root, bridge: window.exportBridge, ...extra });

export async function checkNested(root) {
  const longItem = '列表条目续页后保留段落、编号和嵌套关系。'.repeat(350);
  const rows = Array.from({ length: 72 }, (_, i) => `<tr><td>NEST-${String(i).padStart(3, '0')}</td><td>嵌套长表完整保留</td></tr>`).join('');
  const markdown = `# 嵌套内容分页

<blockquote><h2>引用中的长表</h2><p>TABLE-BEFORE</p><table><caption>嵌套表题</caption><colgroup><col style="width:35%"><col></colgroup><thead><tr><th>序号</th><th>描述</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="2">TABLE-FOOT</td></tr></tfoot></table><p>TABLE-AFTER</p></blockquote>

<ol start="7"><li><p>ITEM-START ${longItem} ITEM-END</p><ul><li>NESTED-ONE</li><li>NESTED-TWO</li></ul></li><li><p>ITEM-EIGHT</p><blockquote><p>LIST-QUOTE</p></blockquote></li></ol>

<ol reversed start="12"><li>REVERSE-TWELVE</li><li value="8">REVERSE-EIGHT</li><li>REVERSE-SEVEN</li></ol>

- [x] TASK-DONE
- [ ] TASK-TODO

<table><thead><tr><th>合并</th><th>说明</th></tr></thead><tbody><tr><td rowspan="3">ROWSPAN</td><td>SPAN-A</td></tr><tr><td>SPAN-B</td></tr><tr><td>SPAN-C</td></tr></tbody></table>

<table><tbody><tr><td rowspan="0">FIRST-BODY</td><td>A</td></tr><tr><td>B</td></tr></tbody><tbody><tr><td>SECOND-BODY</td><td>C</td></tr></tbody></table>
`;
  const result = await build(root, markdown), doc = parse(result);
  assert(!result.issues.some(i => i.severity === 'error' || i.code === 'orphan-heading'), JSON.stringify(result.issues));
  for (const marker of ['TABLE-BEFORE', 'TABLE-FOOT', 'TABLE-AFTER', 'ITEM-START', 'ITEM-END', 'ITEM-EIGHT', 'NESTED-ONE', 'NESTED-TWO', 'LIST-QUOTE', 'ROWSPAN', 'SPAN-A', 'SPAN-B', 'SPAN-C']) {
    assert(doc.body.textContent.split(marker).length === 2, `${marker} lost or duplicated`);
  }
  for (let i = 0; i < 72; i++) assert(doc.body.textContent.split(`NEST-${String(i).padStart(3, '0')}`).length === 2, `nested row ${i} lost or duplicated`);
  const tables = [...doc.querySelectorAll('table')].filter(t => t.textContent.includes('NEST-'));
  assert(tables.length >= 3, 'nested table did not continue');
  assert(tables.every(t => t.closest('blockquote') && t.tHead && t.querySelector('colgroup')), 'table context/header/columns lost');
  assert(tables.at(-1).tFoot?.textContent === 'TABLE-FOOT', 'table footer is not on last fragment');
  assert(doc.querySelectorAll('li.mv-list-continuation').length > 1, 'long list item did not continue');
  assert([...doc.querySelectorAll('li.mv-list-continuation')].every(li => li.value === 7 && li.parentElement.tagName === 'OL'), 'continued item numbering changed');
  assert([...doc.querySelectorAll('li')].find(li => li.textContent.includes('ITEM-EIGHT'))?.value === 8, 'next list item not numbered eight');
  assert(doc.querySelectorAll('[role="checkbox"][aria-checked="true"]').length === 1 && doc.querySelectorAll('[role="checkbox"][aria-checked="false"]').length === 1, 'task completion states lost');
  const span = doc.querySelector('[rowspan="3"]');
  assert(span.closest('tbody').textContent.includes('SPAN-C'), 'rowspan group was split');
  const zeroSpan = doc.querySelector('[rowspan="0"]');
  assert(!zeroSpan.closest('tbody').textContent.includes('SECOND-BODY'), 'rowspan zero extended beyond its row group');
  const saved = await window.exportBridge.saveDocumentExport({ ...result, format: 'pdf' }); assert(saved.ok, saved.error);
  return { pageCount: result.pageCount, nestedTablePages: tables.length, listContinuationPages: doc.querySelectorAll('li.mv-list-continuation').length, rows: 72, pdfPath: saved.filePath, issues: result.issues };
}

export async function checkLargeAndCancel(root) {
  // One huge paragraph exercises bounded-prefix splitting rather than only many short blocks.
  const paragraph = '长文😀内联文字保留完整，边界不得切断字符。'.repeat(10000);
  let ticks = 0; const timer = setInterval(() => ticks++, 10), start = performance.now();
  const result = await build(root, paragraph);
  clearInterval(timer);
  const doc = parse(result), actual = [...doc.querySelectorAll('.mv-page-content')].map(p => p.textContent).join('');
  assert(actual.trim() === paragraph, 'huge paragraph text changed');
  assert(result.pageCount > 80 && ticks > 10, `stress insufficient: ${result.pageCount} pages, ${ticks} event loop ticks`);
  assert(!result.issues.some(i => i.severity === 'error'), JSON.stringify(result.issues));
  const elapsedMs = Math.round(performance.now() - start);
  const controller = new AbortController(); let abortAt = 0, canceled = false;
  try {
    await build(root, paragraph, { signal: controller.signal, onProgress: message => {
      if (/已排 [2-9]\d* 页/.test(message) && !abortAt) { abortAt = performance.now(); setTimeout(() => controller.abort(), 0); }
    } });
  } catch (error) { if (error.name !== 'AbortError') throw error; canceled = true; }
  assert(canceled, 'pagination could not be canceled');
  assert(!document.querySelector('[data-export-measure]'), 'canceled measurement iframe leaked');
  const cancelMs = Math.round(performance.now() - abortAt);
  assert(cancelMs < 1500, `cancel took ${cancelMs} ms`);
  return { characters: paragraph.length, pageCount: result.pageCount, elapsedMs, eventLoopTicks: ticks, canceled, cancelMs, measurementFrames: 0 };
}
