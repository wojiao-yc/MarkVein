import { buildExportDocument } from '../src/export/build-export.js';
import { createMarkdownEditor } from '../src/editor/core/create-editor.js';
import { undo } from '@codemirror/commands';
import { createApp, nextTick } from 'vue';
import ExportDialog from '../src/components/ExportDialog.vue';

const assert = (condition, message) => { if (!condition) throw new Error(message); };
export const fixture = () => `# 技术报告 · 离线交付验收

本报告包含中文正文、长表、图片、公式与附件。参见 [@fig:architecture]、[@tbl:results] 和 [@eq:energy]。

## 图与公式

![架构图](assets/architecture.svg)
{#fig:architecture} 系统架构示意

$$
E = mc^2 + \\int_0^1 x^2 \\, dx
$$
{#eq:energy} 能量关系

行内公式 $\\alpha+\\beta$，**加粗中文**、*斜体*、==高亮==与[网页链接](https://example.com)。

## 长表格

| 编号 | 项目 | 测量值 | 说明 |
| --- | --- | ---: | --- |
${Array.from({length:85},(_,i)=>`| ROW-${String(i).padStart(3,'0')} | 中文测试项 ${i+1} | ${(i*.17).toFixed(2)} | 保留全部行与表头 |`).join('\n')}
{#tbl:results} 完整实验结果

## 代码与长段落

\`\`\`python
# Literal math and reference syntax must survive: $price$ [@fig:literal]
${Array.from({length:75},(_,i)=>`print("第 ${i+1} 行代码：稳定导出", ${i})`).join('\n')}
\`\`\`

${'长段落验证分页后的文字完整性，排版应保持连续，不遗漏中文与标点。'.repeat(140)}

## 宽表与高图

| ${Array.from({length:9},(_,i)=>`列 ${i+1}`).join(' | ')} |
| ${Array(9).fill('---').join(' | ')} |
| ${Array(9).fill('长内容_abcdefghijk_中文换行').join(' | ')} |

![高图](assets/tall.svg)
{#fig:tall} 保持图片完整

## 交付附件

[实验数据](assets/data.csv) 与[同名附件](other/data.csv)。重新提及 [@fig:architecture] 与 [@fig:tall]。

> [!NOTE] 验收说明
> 离线 HTML 必须能打开图片和附件，PDF 必须可以提取附件。

- 完成排版
- 检查内容
- 分享文件

<script>window.__exportUnsafe = true</script>
<img src="assets/architecture.svg" onerror="window.__exportUnsafe=true">
`;

export async function runExport(root) {
  const source = fixture();
  const result = await buildExportDocument({ markdown: source, title: '技术报告 <安全标题>', currentRelPath: 'report.md', workspaceRootPath: root, bridge: window.exportBridge, onProgress: text => console.log('[export-test]', text) });
  window.exportResult = result;
  const parsed = new DOMParser().parseFromString(result.html, 'text/html');
  assert(!result.issues.some(i=>i.severity==='error'), JSON.stringify(result.issues));
  assert(result.pageCount >= 7, `expected long document, got ${result.pageCount}`);
  assert(result.attachments.length===2, 'attachments missing');
  assert(new Set(result.attachments.map(a=>a.name)).size===2, 'attachment names collided');
  assert(parsed.querySelectorAll('thead').length > 3, 'table headers not repeated');
  for (let i=0;i<85;i++) assert(parsed.body.textContent.split(`ROW-${String(i).padStart(3,'0')}`).length===2, `row ${i} lost or duplicated`);
  assert(parsed.querySelectorAll('code')[0].textContent.includes('$price$ [@fig:literal]'), 'code transformed as math/reference');
  assert([...parsed.images].every(img=>img.src.startsWith('data:image/')), 'image has external dependency');
  assert(!parsed.querySelector('[onerror],script,link'), 'active content leaked');
  assert([...parsed.querySelector('style').textContent.matchAll(/url\(([^)]+)\)/g)].every(m=>m[1].replace(/^["']/, '').startsWith('data:')), 'external font dependencies');
  assert((parsed.querySelector('style').textContent.match(/@font-face/g)||[]).length>=20, 'KaTeX font faces were merged while packaging CSS');
  assert(parsed.getElementById('mv-ref-fig-architecture'), 'figure anchor missing');
  assert(parsed.querySelector('a[href="#mv-ref-fig-tall"]').textContent==='图 2', 'wrong reference');
  const saved = await window.exportBridge.saveDocumentExport({ ...result, format:'html' }); assert(saved.ok, saved.error);
  const pdf = await window.exportBridge.saveDocumentExport({ ...result, format:'pdf' }); assert(pdf.ok, pdf.error);
  return { pageCount:result.pageCount, issues:result.issues, htmlBytes:result.html.length, imageCount:result.imageCount, attachments:result.attachments.map(a=>a.name), htmlPath:saved.filePath, pdfPath:pdf.filePath };
}

export async function checkErrors(root) {
  const result = await buildExportDocument({ markdown:'# 错误检查\n\n![丢失](missing.png)\n\n[附件](missing.csv)\n\n[@fig:missing]', workspaceRootPath:root, currentRelPath:'report.md', bridge:window.exportBridge });
  for (const code of ['missing-image','missing-attachment','missing-reference']) assert(result.issues.some(i=>i.code===code), `no ${code} diagnostic`);
  const outside = await window.exportBridge.readExportAsset({src:'../outside.txt',currentRelPath:'report.md'});
  assert(!outside.ok, 'out-of-workspace asset allowed');
  const overflow = await buildExportDocument({ markdown:`# 边界检查\n\n| 列一 | 列二 |\n| --- | --- |\n| ${'很长的单个单元格内容'.repeat(450)} | 保留数据 |\n\n$$ ${Array(75).fill('x_i').join('+')} $$`, workspaceRootPath:root, currentRelPath:'report.md', bridge:window.exportBridge });
  assert(overflow.issues.some(i=>i.code==='oversized-row'), 'oversized table row not diagnosed');
  assert(overflow.issues.some(i=>i.code==='wide-equation'), 'wide equation not diagnosed');
  return { errors:result.issues.map(i=>i.code), outsideRejected:!outside.ok, oversizedRow:true, wideEquation:true };
}

export async function checkEditor() {
  const host = document.getElementById('editor');
  const first = '$$ x=1 $$\n{#eq:a} 第一公式\n\n', second = '$$ y=2 $$\n{#eq:b} 第二公式\n\n';
  const prefix = '引用 [@eq:a] 和 [@eq:b]。\n\n';
  const api = createMarkdownEditor({ parent:host, doc:prefix+first+second });
  api.setCursor(api.getDoc().length);
  await new Promise(r=>setTimeout(r,100));
  const before = host.querySelector('.cm-document-reference')?.textContent;
  assert(before==='公式 1', `initial reference: ${before}`);
  const view = api.view;
  view.dispatch({changes:{from:prefix.length,to:view.state.doc.length,insert:second+first}});
  assert(host.querySelector('.cm-document-reference')?.textContent==='公式 2', 'editor numbering did not update');
  api.setPresentationEnabled(false); api.setPresentationEnabled(true);
  assert(api.getDoc()===prefix+second+first, 'source roundtrip changed markdown');
  undo(view); assert(api.getDoc()===prefix+first+second, 'reference rendering broke undo');
  api.setDoc(prefix+first+second+'| Reference | Value |\n| --- | --- |\n| [@eq:b] | 2 |\n');
  api.setCursor(0);
  assert(host.querySelector('.cm-table-widget-cell-editor .cm-document-reference')?.textContent==='公式 2', 'table cell reference not rendered');
  const tableSource = api.getDoc();
  const cell = host.querySelector('.cm-table-widget-cell-editor .cm-document-reference').closest('[data-table-edit]');
  cell.dispatchEvent(new FocusEvent('focusout', {bubbles:true}));
  assert(api.getDoc()===tableSource, 'table reference was serialized as its displayed number');
  api.destroy(); return {reordered:true,sourceRoundtrip:true,undo:true};
}

export async function checkDialog(root) {
  const mount = document.createElement('div'); document.body.append(mount);
  const app = createApp(ExportDialog, { markdown:fixture(), title:'技术报告', currentRelPath:'report.md', workspaceRootPath:root, bridge:window.exportBridge });
  app.mount(mount);
  async function ready() {
    for(let i=0;i<300;i++) { await new Promise(r=>setTimeout(r,100)); if(document.querySelector('.export-preview[aria-busy="false"]')) break; }
    assert(!document.querySelector('.export-progress.export-error'), document.querySelector('.export-progress')?.textContent);
    assert([...document.querySelectorAll('.export-actions button')].every(b=>!b.disabled), 'dialog export unavailable');
    const iframe=document.querySelector('.export-preview iframe');
    for(let i=0;i<100&&(!iframe?.contentDocument?.querySelector('.mv-page')||iframe.contentDocument.URL!==iframe.src);i++) await new Promise(r=>setTimeout(r,50));
    return iframe;
  }
  const before=await ready(); assert(before.contentDocument.querySelectorAll('.mv-page').length>6, 'preview pages missing');
  const select=document.querySelector('.export-options select'); select.value='true'; select.dispatchEvent(new Event('change',{bubbles:true})); await nextTick();
  // Interrupt a real in-flight preview, then rapidly change settings again.
  for(let i=0;i<100&&!document.querySelector('[data-export-measure]');i++) await new Promise(r=>setTimeout(r,10));
  assert(document.querySelector('[data-export-measure]'), 'preview regeneration did not begin');
  select.value='false'; select.dispatchEvent(new Event('change',{bubbles:true})); await nextTick();
  await new Promise(r=>setTimeout(r,30));
  select.value='true'; select.dispatchEvent(new Event('change',{bubbles:true})); await nextTick();
  const after=await ready();
  const page=after.contentDocument.querySelector('.mv-page').getBoundingClientRect();
  assert(page.width>page.height, 'landscape preview did not update');
  assert(!document.querySelector('[data-export-measure]'), 'superseded preview leaked an iframe');
  window.closeExportDialog = ()=>{app.unmount();mount.remove();};
  window.cancelExportDialog = async ()=>{
    select.value='false'; select.dispatchEvent(new Event('change',{bubbles:true})); await nextTick();
    for(let i=0;i<100&&!document.querySelector('[data-export-measure]');i++) await new Promise(r=>setTimeout(r,10));
    assert(document.querySelector('[data-export-measure]'), 'closing test never began a preview');
    window.closeExportDialog(); await new Promise(r=>setTimeout(r,50));
    assert(!document.querySelector('[data-export-measure],.export-dialog'), 'closing did not stop and clean preview');
  };
  return {portraitPreview:true,landscapePreview:true,rapidChanges:true,buttonsEnabled:true};
}
