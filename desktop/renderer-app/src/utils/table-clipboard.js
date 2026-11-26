import { serializeMarkdownTableModel } from '../editor/runtime/table-model.js';

const MAX_CELLS = 20000;
// Excel quotes cells containing tabs, newlines or quotes, just as CSV does.
export function parseTsv(input) {
  const text = String(input).replace(/\r\n?/g, '\n');
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted;
    } else if (!quoted && (ch === '\t' || ch === '\n')) {
      row.push(cell); cell = '';
      if (ch === '\n') { rows.push(row); row = []; }
    } else cell += ch;
  }
  if (cell || row.length || !rows.length) { row.push(cell); rows.push(row); }
  return { rows, unclosedQuote: quoted };
}

export function readClipboardTable({ html = '', text = '' }, Parser = globalThis.DOMParser) {
  if (html.length + text.length > 2 * 1024 * 1024) return null;
  let rows, merged = false, multiple = false, hasHeader = true, unclosedQuote = false;
  if (/<table\b/i.test(html) && Parser) {
    const doc = new Parser().parseFromString(html, 'text/html');
    const table = doc.querySelector('table');
    if (table) {
      multiple = doc.querySelectorAll('table').length > 1;
      rows = []; let count = 0;
      const sourceRows = [...table.rows].filter(row => row.closest('table') === table);
      hasHeader = [...(sourceRows[0]?.cells || [])].some(cell => cell.tagName === 'TH');
      for (let r = 0; r < sourceRows.length; r++) {
        rows[r] ||= []; let col = 0;
        for (const cell of sourceRows[r].cells) {
          while (rows[r][col] !== undefined) col++;
          const rs = cell.getAttribute('rowspan') === '0' ? sourceRows.length - r : Math.max(1, Math.min(sourceRows.length - r, cell.rowSpan));
          const cs = Math.max(1, Math.min(1000, cell.colSpan));
          if ((count += rs * cs) > MAX_CELLS) return null;
          merged ||= rs > 1 || cs > 1;
          const copy = cell.cloneNode(true);
          copy.querySelectorAll('script,style,iframe,object,template').forEach(el => el.remove());
          copy.querySelectorAll('br').forEach(el => el.replaceWith('\n'));
          copy.querySelectorAll('p,div,li').forEach(el => el.append('\n'));
          for (let y = 0; y < rs; y++) {
            rows[r + y] ||= [];
            for (let x = 0; x < cs; x++) rows[r + y][col + x] = !x && !y ? copy.textContent.trim() : '';
          }
          col += cs;
        }
      }
    }
  }
  if (!rows) {
    if (!text.includes('\t')) return null;
    ({ rows, unclosedQuote } = parseTsv(text));
  }
  const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (!columns || !rows.length || columns * rows.length > MAX_CELLS) return null;
  return { rows, columns, hasHeader, merged, multiple, unclosedQuote,
    ragged: rows.map((row, i) => row.length !== columns ? i + 1 : 0).filter(Boolean),
    escaped: rows.flat().filter(cell => /[|\\`*_<>&\[\]\n]/.test(cell || '')).length,
    originalText: text };
}

// Treat pasted text as text, never as executable HTML or Markdown formatting.
export const clipboardCellToMarkdown = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/\\/g, '\\\\').replace(/([|`*_\[\]~])/g, '\\$1').replace(/\r\n?|\n/g, '<br>');

export function clipboardTableMarkdown(table, firstRowHeader = true, columnName = i => `Column ${i}`) {
  const rows = table.rows.map(row => Array.from({ length: table.columns }, (_, i) => clipboardCellToMarkdown(row[i])));
  const headers = firstRowHeader ? rows.shift() : Array.from({ length: table.columns }, (_, i) => columnName(i + 1));
  return serializeMarkdownTableModel({ headers, rows });
}

export function pasteTableRectangle(model, table, rowIndex, colIndex) {
  const width = Math.max(model.headers.length, colIndex + table.columns);
  const rows = [model.headers, ...model.rows].map(row => Array.from({ length: width }, (_, i) => row[i] || ''));
  for (let r = 0; r < table.rows.length; r++) {
    rows[rowIndex + r] ||= Array(width).fill('');
    for (let c = 0; c < table.columns; c++) rows[rowIndex + r][colIndex + c] = clipboardCellToMarkdown(table.rows[r][c]);
  }
  return serializeMarkdownTableModel({ ...model, headers: rows[0], rows: rows.slice(1) });
}
