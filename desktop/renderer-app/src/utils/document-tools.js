import { Marked } from 'marked';
import { parseSpecialBlocksFromMarkdown } from '../editor/parser/parse-special-blocks.js';
import { splitMarkdownTableCells, serializeMarkdownTableModel, markdownTableAlignFromDelimiterCell } from '../editor/runtime/table-model.js';
import { indexDocumentReferences } from './document-references.js';
import { localeTextFor } from './locale.js';
import { extractWikiLinksFromMarkdown } from './wiki-link.js';

const lexer = new Marked({ gfm: true });
export function sourceLines(text) {
  let from = 0;
  return String(text).split('\n').map((raw, i) => { const line = { text: raw, from, to: from + raw.length, line: i + 1 }; from += raw.length + 1; return line; });
}

export function sectionRange(markdown, headings, from) {
  const index = headings.findIndex(h => h.from === from);
  if (index < 0) return null;
  const heading = headings[index];
  const next = headings.slice(index + 1).find(h => h.level <= heading.level);
  return { from: heading.from, to: next?.from ?? markdown.length };
}

export function moveDocumentSection(markdown, headings, sourceFrom, targetFrom, side = 'before') {
  const source = sectionRange(markdown, headings, sourceFrom), target = sectionRange(markdown, headings, targetFrom);
  if (!source || !target || targetFrom >= source.from && targetFrom < source.to) return null;
  const position = side === 'after' ? target.to : target.from;
  if (position >= source.from && position <= source.to) return null;
  const chunk = markdown.slice(source.from, source.to);
  const prefix = position > 0 && markdown[position - 1] !== '\n' ? '\n\n' : '';
  const insert = prefix + chunk + (chunk.endsWith('\n') ? '' : '\n');
  return { changes: [{ from: source.from, to: source.to, insert: '' }, { from: position, insert }].sort((a, b) => a.from - b.from),
    cursor: (position > source.from ? position - (source.to - source.from) : position) + prefix.length };
}

export function indexDocumentTools(markdown, locale = 'zh-CN') {
  const t = localeTextFor(locale), blocks = parseSpecialBlocksFromMarkdown(markdown);
  const lines = sourceLines(markdown), records = [], seen = new Set();
  const protectedRanges = blocks.filter(b => ['code_block', 'math_block'].includes(b.type));
  const htmlRanges = [];
  function visit(tokens, start = 0, end = markdown.length) {
    let cursor = start;
    for (const token of tokens || []) {
      if (!token || typeof token !== 'object') continue;
      if (Array.isArray(token)) { cursor = visit(token, cursor, end); continue; }
      const from = token.raw ? markdown.indexOf(token.raw, cursor) : -1;
      if (from < 0 || from >= end) {
        for (const key of ['tokens', 'items', 'header', 'rows']) if (Array.isArray(token[key])) cursor = visit(token[key], cursor, end);
        continue;
      }
      const to = from + token.raw.length; cursor = to;
      if (['code', 'codespan', 'html'].includes(token.type)) {
        protectedRanges.push({ from, to });
        if (token.type === 'html') htmlRanges.push({ from, to });
        if (token.type === 'html' && globalThis.DOMParser) {
          const doc = new DOMParser().parseFromString(token.raw, 'text/html');
          let htmlCursor = 0;
          for (const el of doc.querySelectorAll('img[src],a[href]')) {
            if (el.closest('script,style,pre,code,template')) continue;
            const tag = new RegExp(`<${el.tagName}\\b`, 'ig'); tag.lastIndex = htmlCursor;
            const match = tag.exec(token.raw); if (match) htmlCursor = match.index + match[0].length;
            records.push({ type: el.tagName === 'IMG' ? 'image' : 'link', href: el.getAttribute('src') || el.getAttribute('href'), text: el.getAttribute('alt') || el.textContent, from: from + (match?.index || 0), to });
          }
        }
        continue;
      }
      const key = `${token.type}:${from}`;
      if (!seen.has(key)) { seen.add(key); records.push({ ...token, from, to }); }
      for (const key of ['tokens', 'items', 'header', 'rows']) if (Array.isArray(token[key])) visit(token[key], from, to);
    }
    return cursor;
  }
  visit(lexer.lexer(markdown));
  const literal = pos => protectedRanges.some(r => pos >= r.from && pos < r.to);
  const inlineMath = [...markdown.matchAll(/(?<![\\$])\$(?!\$)([^\n$]+?)(?<!\\)\$(?!\$)/g)].filter(match => !literal(match.index));
  const inMath = pos => blocks.some(b => b.type === 'math_block' && pos >= b.from && pos < b.to) || inlineMath.some(m => pos >= m.index && pos < m.index + m[0].length);
  const headings = records.filter(r => r.type === 'heading' && !literal(r.from)).map(r => ({ from: r.from, to: r.to, level: r.depth, text: r.text }));
  const location = from => {
    let lo = 0, hi = lines.length - 1;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (lines[mid].from <= from) lo = mid; else hi = mid - 1; }
    return { from, line: lo + 1, heading: headings.findLast(h => h.from <= from)?.text || '', excerpt: lines[lo].text.slice(0, 140) };
  };
  const refs = indexDocumentReferences(markdown, blocks, locale);
  const inventory = [];
  for (const r of records.filter(r => ['image', 'table'].includes(r.type) && !inMath(r.from))) {
    inventory.push({ kind: r.type, title: r.text || r.header?.map(c => c.text).join(' · ') || r.href, ...location(r.from) });
  }
  for (const b of blocks.filter(b => b.type === 'math_block')) inventory.push({ kind: 'math', title: b.attrs.formula, ...location(b.from) });
  for (const match of inlineMath) inventory.push({ kind: 'math', inline: true, title: match[1], ...location(match.index) });
  inventory.sort((a, b) => a.from - b.from);
  const counts = {};
  for (const item of inventory) {
    const ref = refs.entries.find(r => r.blockFrom === item.from);
    item.number = counts[item.kind] = (counts[item.kind] || 0) + 1;
    item.label = ref?.label || `${{ image: t('图片', 'Image'), table: t('表格', 'Table'), math: t('公式', 'Equation') }[item.kind]} ${item.number}`;
    item.title = ref?.caption || item.title; item.referenceId = ref?.id;
  }
  const resources = records.filter(r => ['image', 'link'].includes(r.type) && !inMath(r.from)).map(r => ({ kind: r.type, src: String(r.href || ''), title: r.text || r.href, to: r.to, ...location(r.from) }));
  for (const wiki of extractWikiLinksFromMarkdown(markdown)) {
    if (!literal(wiki.rawFrom) && !inMath(wiki.rawFrom)) resources.push({ kind: 'wiki', src: wiki.raw, wiki: wiki.parsed, title: wiki.displayText || wiki.raw, ...location(wiki.rawFrom) });
  }
  return { headings, inventory, resources: resources.sort((a, b) => a.from - b.from), blocks, lines, literal, location, htmlRanges };
}

export function checkMarkdown(markdown, locale = 'zh-CN', index = indexDocumentTools(markdown, locale)) {
  const t = localeTextFor(locale), issues = [];
  const add = (code, from, message, change) => issues.push({ id: `${code}:${from}`, code, message, ...index.location(from), change });
  let previous = 0;
  for (const h of index.headings) {
    const expected = previous ? Math.min(h.level, previous + 1) : h.level;
    if (h.level > expected) {
      const raw = markdown.slice(h.from, h.to), match = raw.match(/^( {0,3})(#{1,6})[ \t]/);
      add('heading-level', h.from, t(`标题从 H${previous} 跳到了 H${h.level}，建议改为 H${expected}。`, `Heading jumps from H${previous} to H${h.level}; suggested level: H${expected}.`), match ? { from: h.from + match[1].length, to: h.from + match[1].length + h.level, insert: '#'.repeat(expected) } : undefined);
    }
    previous = expected;
  }
  let fence = null, math = null, bracket = null;
  for (const line of index.lines) {
    if (index.htmlRanges.some(r => line.from >= r.from && line.from < r.to)) continue;
    const match = line.text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (match && match[1][0] === fence.marker[0] && match[1].length >= fence.marker.length && !match[2].trim()) fence = null;
      continue;
    }
    if (match && !math && !bracket) { fence = { marker: match[1], from: line.from }; continue; }
    if (/^ {0,3}\$\$\s*$/.test(line.text)) { math = math ? null : line; continue; }
    if (math) continue;
    if (index.literal(line.from)) continue;
    if (/^\s*\\\[\s*$/.test(line.text)) { bracket = line; continue; }
    if (/^\s*\\\]\s*$/.test(line.text)) {
      if (bracket) {
        const raw = markdown.slice(bracket.from, line.to);
        add('math-brackets', bracket.from, t('将成对的 \\[ … \\] 转为编辑器支持的 $$ 公式块。', 'Convert paired \\[ … \\] delimiters to supported $$ math blocks.'), { from: bracket.from, to: line.to, insert: raw.replace(/^\s*\\\[/, '$$$$').replace(/\\\]\s*$/, '$$$$') });
        bracket = null;
      } else add('math-close', line.from, t('公式结束符没有对应的开始符，请人工检查。', 'Math closing delimiter has no opening delimiter; review manually.'));
    }
  }
  if (fence) add('code-fence', fence.from, t('代码围栏未闭合，建议在文末补齐。请确认结束位置。', 'Unclosed code fence. Suggest closing at the end; review the intended boundary.'), { from: markdown.length, to: markdown.length, insert: `${markdown.endsWith('\n') ? '' : '\n'}${fence.marker}\n` });
  if (math) add('math-fence', math.from, t('$$ 公式块未闭合，建议在文末补齐。请确认结束位置。', 'Unclosed $$ math block. Suggest closing at the end; review the intended boundary.'), { from: markdown.length, to: markdown.length, insert: `${markdown.endsWith('\n') ? '' : '\n'}$$\n` });
  if (bracket) add('math-bracket-open', bracket.from, t('\\[ 缺少配对的 \\]，请确认公式范围后修改。', 'Unpaired \\[ delimiter; review the formula boundary manually.'));
  for (const line of index.lines) {
    if (index.literal(line.from) || /^ {4}|^\t/.test(line.text)) continue;
    if (line.text.includes('$$')) {
      if ([...line.text.matchAll(/(?<!\\)\$\$/g)].length % 2) add('math-boundary', line.from, t('此行的 $$ 未配对，请确认公式是单行还是跨行。', 'Unpaired $$ on this line; review whether the formula is single-line or multiline.'));
      continue;
    }
    const dollars = [...line.text.matchAll(/(?<!\\)\$/g)].filter(m => !index.literal(line.from + m.index));
    if (dollars.length % 2) add('inline-math', line.from, t('单个 $ 可能是未配对公式或货币符号，请人工确认。', 'An unmatched $ may be a formula delimiter or a currency symbol; review manually.'));
  }
  for (let i = 0; i < index.lines.length - 1; i++) {
    const line = index.lines[i], next = index.lines[i + 1];
    if (index.literal(line.from) || !line.text.includes('|')) continue;
    const delimiters = splitMarkdownTableCells(next.text);
    if (!/^\s*\|?\s*:?-{1,}/.test(next.text) || !delimiters.every(c => /^:?-+:?$/.test(c))) {
      if (/^\s{0,3}\|.*\|\s*$/.test(line.text) && /^\s{0,3}\|.*\|\s*$/.test(next.text) && !index.literal(next.from)) {
        add('table-separator', line.from, t('连续表格行缺少有效分隔行，请确认首行是否为表头。', 'Consecutive table rows have no valid separator; confirm whether the first row is a header.'));
        while (i + 1 < index.lines.length && /^\s{0,3}\|.*\|\s*$/.test(index.lines[i + 1].text)) i++;
      }
      continue;
    }
    const group = [line, next];
    while (i + group.length < index.lines.length && index.lines[i + group.length].text.trim() && index.lines[i + group.length].text.includes('|') && !index.literal(index.lines[i + group.length].from)) group.push(index.lines[i + group.length]);
    const rows = [group[0], ...group.slice(2)].map(l => splitMarkdownTableCells(l.text));
    const columns = Math.max(delimiters.length, ...rows.map(row => row.length));
    const malformed = delimiters.length !== columns || delimiters.some(c => !/^:?-{3,}:?$/.test(c)) || rows.some(row => row.length !== columns);
    if (malformed) {
      const normalized = rows.map(row => Array.from({ length: columns }, (_, col) => row[col] || ''));
      add('table-columns', line.from, t(`表格列数或分隔行不一致，补齐为 ${columns} 列并保留全部单元格。`, `Inconsistent columns or separator row. Pad to ${columns} columns, preserving all cells.`), {
        from: line.from, to: group.at(-1).to, insert: serializeMarkdownTableModel({ headers: normalized[0], rows: normalized.slice(1), alignments: delimiters.map(c => markdownTableAlignFromDelimiterCell(c.replace(/-+/, '---'))) })
      });
    }
    i += group.length - 1;
  }
  return issues.sort((a, b) => a.from - b.from);
}

export function applyDocumentChanges(markdown, changes) {
  let result = markdown, boundary = markdown.length;
  for (const change of [...changes].sort((a, b) => b.from - a.from)) {
    const to = change.to ?? change.from;
    if (change.from < 0 || to < change.from || to > boundary) throw new Error('Overlapping or invalid document changes');
    result = result.slice(0, change.from) + change.insert + result.slice(to); boundary = change.from;
  }
  return result;
}
