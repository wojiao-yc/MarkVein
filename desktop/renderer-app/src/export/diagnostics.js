import { marked } from 'marked';
import { resolveWorkspaceAssetSrc } from '../utils/workspace-media.js';
import { parseSpecialBlocksFromMarkdown } from '../editor/parser/parse-special-blocks.js';

// Map back to original Markdown, before embedding URLs or replacing references.
export function annotateExportSource(root, markdown, context) {
  const records = [], seen = new Set();
  function visit(tokens, start = 0, end = markdown.length) {
    let cursor = start;
    for (const token of tokens || []) {
      if (!token || typeof token !== 'object') continue;
      if (Array.isArray(token)) { visit(token, cursor, end); continue; }
      let from = token.raw ? markdown.indexOf(token.raw, cursor) : -1;
      if (from < 0 || from >= end) from = -1;
      const begin = from >= 0 ? from : start, finish = from >= 0 ? from + token.raw.length : end;
      if (from >= 0) {
        cursor = finish;
        const key = `${token.type}:${from}`;
        if (!seen.has(key)) { seen.add(key); records.push({ ...token, from }); }
      }
      for (const key of ['tokens', 'items', 'header', 'rows']) if (Array.isArray(token[key])) visit(token[key], begin, finish);
    }
  }
  visit(marked.lexer(markdown, { gfm: true }));
  const special = parseSpecialBlocksFromMarkdown(markdown), used = new Set();
  const protectedRanges = special.filter(block => ['code_block', 'math_block'].includes(block.type));
  const literal = record => protectedRanges.some(block => record.from >= block.from && record.from < block.to);
  const normalized = value => { try { return decodeURIComponent(String(value)).replace(/\\/g, '/'); } catch { return String(value); } };
  let heading = '', serial = 0;
  for (const node of root.querySelectorAll('img,a,table,pre,.math-block,h1,h2,h3,h4,h5,h6,.mv-caption-marker,.mv-reference-error')) {
    if (/^H[1-6]$/.test(node.tagName)) heading = node.textContent.trim();
    node.dataset.mvLocation = `mv-content-${++serial}`;
    if (heading) node.dataset.mvHeading = heading;
    const type = node.matches('img') ? 'image' : node.matches('a') ? 'link' : node.matches('table') ? 'table' : node.matches('pre') ? 'code' : node.matches('.math-block') ? 'math_block' : node.matches('.mv-caption-marker,.mv-reference-error') ? 'reference' : 'heading';
    let record;
    if (type === 'image' || type === 'link') {
      const url = node.getAttribute(type === 'image' ? 'src' : 'href');
      record = records.find(r => r.type === type && !literal(r) && !used.has(r) && normalized(type === 'image' ? resolveWorkspaceAssetSrc(r.href, context) : r.href) === normalized(url));
      if (!record && url) {
        const html = records.find(r => r.type === 'html' && !literal(r) && !/<(?:script|style|pre|code)\b/i.test(r.raw) && r.raw.includes(url) && r.raw.indexOf(url) === r.raw.lastIndexOf(url));
        if (html) record = { from: html.from + html.raw.indexOf(url) };
      }
    } else if (type === 'math_block') record = special.find(r => r.type === type && !used.has(r));
    else record = records.find(r => r.type === type && !used.has(r));
    if (record) { used.add(record); node.dataset.mvFrom = String(record.from); }
    if (node.dataset.sourceFrom != null) node.dataset.mvFrom = node.dataset.sourceFrom;
    if (node.dataset.mvFrom != null) node.dataset.mvLine = String(markdown.slice(0, Number(node.dataset.mvFrom)).split('\n').length);
    if (node.matches('table') && record?.type === 'table') {
      const lines = record.raw.split('\n');
      [...node.querySelectorAll(':scope > tbody > tr')].forEach((row, index) => {
        Object.assign(row.dataset, node.dataset);
        row.dataset.mvLocation = `${node.dataset.mvLocation}-row-${index}`;
        row.dataset.mvLine = String(Number(node.dataset.mvLine) + index + 2);
        row.dataset.mvFrom = String(record.from + lines.slice(0, index + 2).join('\n').length + 1);
      });
    }
  }
}

let extraLocation = 0;
export function locateIssue(issue, node) {
  if (!node) return issue;
  let element = node.closest('[data-mv-location]') || node.querySelector('[data-mv-location]');
  if (!element) { element = node; element.dataset.mvLocation = `mv-extra-${++extraLocation}`; }
  const page = Number(node.closest('.mv-page')?.id.replace('mv-page-', ''));
  if (page) issue.page = page;
  if (element) {
    issue.target = element.dataset.mvLocation;
    if (element.dataset.mvLine) issue.line = Number(element.dataset.mvLine);
    if (element.dataset.mvFrom != null) issue.from = Number(element.dataset.mvFrom);
    issue.heading = element.dataset.mvHeading || '';
  }
  issue.excerpt ||= (node.getAttribute('alt') || node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  return issue;
}

export function finalizeIssues(issues, doc) {
  const pages = new Map();
  for (const node of doc.querySelectorAll('.mv-page [data-mv-location]')) {
    if (!pages.has(node.dataset.mvLocation)) pages.set(node.dataset.mvLocation, Number(node.closest('.mv-page').id.replace('mv-page-', '')));
  }
  const grouped = new Map();
  for (const issue of issues) {
    issue.page = pages.get(issue.target) || issue.page;
    const key = `${issue.code}|${issue.resource || issue.message}`;
    let group = grouped.get(key);
    if (!group) { group = { ...issue, locations: [] }; grouped.set(key, group); }
    const location = { page: issue.page, target: issue.target, line: issue.line, from: issue.from, heading: issue.heading, excerpt: issue.excerpt };
    if (!group.locations.some(l => JSON.stringify(l) === JSON.stringify(location))) group.locations.push(location);
  }
  return [...grouped.values()];
}
