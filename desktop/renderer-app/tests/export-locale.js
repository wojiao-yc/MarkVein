import { buildExportDocument } from '../src/export/build-export.js';
import { fixture } from './export-fixture.js';
import { createMarkdownEditor } from '../src/editor/core/create-editor.js';
import { undo } from '@codemirror/commands';

const assert = (ok, message) => { if (!ok) throw Error(message); };
const hasHan = text => /[\u3400-\u9fff]/.test(text);

export async function checkEnglish(root) {
  const progress = [];
  const result = await buildExportDocument({ markdown: fixture(), title: 'Language check', locale: 'en-US', workspaceRootPath: root, currentRelPath: 'report.md', bridge: window.exportBridge, onProgress: message => progress.push(message) });
  const doc = new DOMParser().parseFromString(result.html, 'text/html');
  assert(doc.documentElement.lang === 'en-US', 'HTML language did not follow app language');
  assert(!result.issues.some(i => i.severity === 'error' || hasHan(i.message)), JSON.stringify(result.issues));
  assert(progress.every(p => !hasHan(p)), 'progress was not translated');
  for (const [id, label] of [['fig:architecture', 'Figure 1'], ['tbl:results', 'Table 1'], ['eq:energy', 'Equation 1']]) {
    assert(doc.querySelector(`a[href="#mv-ref-${id.replace(':', '-')}"]`)?.textContent === label, `wrong English label: ${id}`);
  }
  assert(doc.querySelector('figcaption').textContent.includes('系统架构示意'), 'user caption was translated');
  assert(doc.body.textContent.includes('中文正文'), 'user content changed');
  assert([...doc.querySelectorAll('caption')].some(c => c.textContent.includes('(continued)')), 'continued table label not translated');
  assert(doc.querySelector('.mv-attachment-note').textContent.startsWith('Attachments (2):'), 'attachment instructions not translated');
  const broken = await buildExportDocument({ markdown: '![Missing](missing.png)\n\n[Attachment](missing.csv)\n\n[@fig:missing]\n\n{#eq:orphan}', locale: 'en-US', workspaceRootPath: root, currentRelPath: 'report.md', bridge: window.exportBridge });
  assert(broken.issues.length >= 4 && broken.issues.every(i => !hasHan(i.message)), JSON.stringify(broken.issues));
  const protocol = await window.exportBridge.readExportAsset({ src: 'invalid://asset', locale: 'en-US' });
  const boundary = await window.exportBridge.readExportAsset({ src: '../outside.txt', currentRelPath: 'report.md', locale: 'en-US' });
  const invalid = await window.exportBridge.saveDocumentExport({ format: 'invalid', locale: 'en-US' });
  for (const error of [protocol, boundary, invalid]) assert(!error.ok && !hasHan(error.error), JSON.stringify(error));
  const html = await window.exportBridge.saveDocumentExport({ ...result, format: 'html' });
  const pdf = await window.exportBridge.saveDocumentExport({ ...result, format: 'pdf' });
  assert(html.ok && pdf.ok, html.error || pdf.error);
  return { pageCount: result.pageCount, htmlPath: html.filePath, pdfPath: pdf.filePath, progress: true, diagnostics: true, references: true, originalContentPreserved: true };
}

export async function checkEditorLocale() {
  const host = document.createElement('div'); document.body.append(host);
  const source = 'See [@eq:value].\n\n$$ x=1 $$\n{#eq:value} 用户标题\n\n| Ref | Value |\n| --- | --- |\n| [@eq:value] | 1 |\n\nEnd';
  const api = createMarkdownEditor({ parent: host, doc: source });
  const initial = api.getDoc();
  api.setCursor(source.length);
  const view = api.view;
  view.dispatch({ changes: { from: 0, insert: 'Edited. ' } });
  const edited = api.getDoc();
  for (const [locale, label] of [['en-US', 'Equation 1'], ['zh-CN', '公式 1'], ['en-US', 'Equation 1']]) {
    api.setLocale(locale);
    assert(host.querySelector('.cm-document-reference')?.textContent === label, `editor locale failed: ${locale}`);
    assert(host.querySelector('.cm-table-widget-cell-editor .cm-document-reference')?.textContent === label, `table locale failed: ${locale}`);
    assert(api.getDoc() === edited, 'locale change rewrote markdown');
    const cell = host.querySelector('.cm-table-widget-cell-editor .cm-document-reference').closest('[data-table-edit]');
    cell.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    assert(api.getDoc() === edited, 'localized table cell rewrote source');
  }
  api.setPresentationEnabled(false); api.setPresentationEnabled(true);
  assert(api.getDoc() === edited, 'source roundtrip after language switch changed document');
  const undone = undo(view);
  assert(undone && api.getDoc() === initial, `language switching damaged undo: ${JSON.stringify({undone, initial, actual: api.getDoc()})}`);
  api.destroy(); host.remove();
  return { bilingual: true, tableReferences: true, sourcePreserved: true, undo: true };
}
