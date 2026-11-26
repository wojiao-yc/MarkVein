import { fixture } from './rendering-suite.js';
import { createMarkdownEditor } from '../src/editor/core/create-editor.js';
import { EditorView } from '@codemirror/view';
import { parseMarkdownToPreviewDocument } from '../src/editor/parser/parse-preview-document.js';
import { toggleImageExpandEffect, toggleMathExpandEffect, toggleTableExpandEffect } from '../src/editor/extensions/presentation.js';
import { parseMarkdownTableModel } from '../src/editor/runtime/table-model.js';
import { undo, redo } from '@codemirror/commands';

let api;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function settle() {
  await sleep(40);
  await new Promise(resolve => api.view.requestMeasure({ read: () => null, write: resolve }));
  await sleep(40);
  return sample();
}
export async function prepare(mode = 'preview') {
  api?.destroy();
  const table = ['| Name | Value |', '| --- | --- |', ...Array.from({ length: 400 }, (_, i) => `| row ${i} | value |`), '', ''].join('\n');
  api = createMarkdownEditor({ parent: document.querySelector('#editor'),
    doc: mode === 'expanded' ? fixture(60) + table + fixture(60) : fixture(600),
    presentationEnabled: mode !== 'source' });
  if (mode === 'expanded') {
    const effects = { image: toggleImageExpandEffect, math_block: toggleMathExpandEffect, table: toggleTableExpandEffect };
    const nodes = parseMarkdownToPreviewDocument(api.getDoc()).nodes.filter(node => effects[node.type]);
    api.view.dispatch({ effects: nodes.map(node => effects[node.type].of(`${node.type}:${node.from}`)) });
  }
  await document.fonts.ready;
  return settle();
}
export async function attachApp() {
  api = { view: EditorView.findFromDOM(document.querySelector('.is-scrollable .cm-editor')) };
  return settle();
}
export async function horizontalOverflow(enabled) {
  api.view.contentDOM.style.minWidth = enabled ? '1800px' : '';
  return settle();
}
export async function prepareTable() {
  api?.destroy();
  api = createMarkdownEditor({ parent: document.querySelector('#editor'),
    doc: '# Row sorting\n\n| **Header** | Value |\n| :--- | ---: |\n| Alpha | $a^2$ |\n| Beta | `code` |\n| Gamma | [link](https://example.com) |\n\n' });
  await settle();
  return tableState();
}
export function tableState() {
  const node = parseMarkdownToPreviewDocument(api.getDoc()).nodes.find(node => node.type === 'table');
  const model = parseMarkdownTableModel(api.getDoc().slice(node.from, node.to));
  const table = api.view.dom.querySelector('table');
  return { model, doc: api.getDoc(), rows: [...table.rows].map(row => {
    const rect = row.getBoundingClientRect(), handle = row.querySelector('[data-table-row-handle]');
    const grip = handle?.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, x: rect.left + 40,
      handle: grip ? { x: grip.left + grip.width / 2, y: grip.top + grip.height / 2,
        visible: getComputedStyle(handle).opacity !== '0' } : null };
  }) };
}
export async function tableHistory(action) {
  (action === 'undo' ? undo : redo)(api.view);
  await settle();
  return tableState();
}
export function sample(position) {
  const view = api.view, scroll = view.scrollDOM;
  const rect = scroll.getBoundingClientRect();
  const block = position == null
    ? view.lineBlockAtHeight(Math.max(0, rect.top + 100 - view.documentTop))
    : view.lineBlockAt(position);
  return { scrollTop: scroll.scrollTop, scrollHeight: scroll.scrollHeight,
    clientHeight: scroll.clientHeight, clientWidth: scroll.clientWidth,
    left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
    nativeGutter: scroll.offsetWidth - scroll.clientWidth,
    dragging: Boolean(view.dom.querySelector('.cm-document-scrollbar.is-dragging')),
    windowOverflow: document.documentElement.scrollHeight - innerHeight,
    position: block.from, anchorTop: view.documentTop + block.top,
    lineHeight: view.defaultLineHeight, charWidth: view.defaultCharacterWidth,
    thumb: (() => {
      const rect = view.dom.querySelector('.cm-document-scrollbar-thumb')?.getBoundingClientRect();
      return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, height: rect.height } : null;
    })() };
}
