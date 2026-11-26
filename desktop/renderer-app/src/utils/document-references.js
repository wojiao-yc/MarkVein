import { parseSpecialBlocksFromMarkdown } from "../editor/parser/parse-special-blocks.js";
import { localeTextFor } from './locale.js';

const kinds = { fig: "image", tbl: "table", eq: "math_block" };
export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
export const referenceAnchor = id => `mv-ref-${id.replace(/:/g, "-")}`;

// Labels belong to the preceding standalone object. Only labelled objects are
// numbered; IDs never change when objects are moved. Source is never rewritten.
export function indexDocumentReferences(input = "", specialBlocks, locale = 'zh-CN') {
  const t = localeTextFor(locale);
  const names = { fig: t('图', 'Figure'), tbl: t('表', 'Table'), eq: t('公式', 'Equation') };
  const markdown = String(input).replace(/\r\n/g, "\n");
  if (!/\{#(?:fig|tbl|eq):|\[@(?:fig|tbl|eq):/.test(markdown)) return { entries: [], refs: [], issues: [], byId: new Map(), locale };
  const blocks = specialBlocks || parseSpecialBlocksFromMarkdown(markdown);
  const protectedRanges = blocks.filter(b => ["code_block", "math_block", "image"].includes(b.type));
  for (const match of markdown.matchAll(/(`+)([^`]|(?!\1)`)*?\1/g)) protectedRanges.push({ from: match.index, to: match.index + match[0].length });
  // Indented code is not a special widget, but still must remain literal.
  for (const match of markdown.matchAll(/^(?: {4}|\t).*$/gm)) protectedRanges.push({ from: match.index, to: match.index + match[0].length });
  const isProtected = pos => protectedRanges.some(r => pos >= r.from && pos < r.to);
  const counters = { fig: 0, tbl: 0, eq: 0 };
  const entries = [], refs = [], issues = [], byId = new Map();
  for (const match of markdown.matchAll(/^\{#((fig|tbl|eq):[A-Za-z0-9_-]+)\}[ \t]*(.*)$/gm)) {
    const from = match.index;
    if (isProtected(from)) continue;
    const [, id, kind, caption] = match;
    const block = blocks.findLast(b => b.to <= from && !markdown.slice(b.to, from).trim());
    if (!block || block.type !== kinds[kind]) {
      issues.push({ severity: "error", code: "orphan-label", from, message: t(`标签 ${id} 必须紧跟对应的${names[kind]}，与后文之间留一个空行。`, `Label ${id} must directly follow its ${names[kind].toLowerCase()}, with a blank line before the next paragraph.`) });
      continue;
    }
    const number = ++counters[kind];
    const entry = { id, kind, number, label: `${names[kind]} ${number}`, caption, from, to: from + match[0].length, blockFrom: block.from, blockTo: block.to };
    entries.push(entry);
    if (byId.has(id)) {
      byId.set(id, null);
      issues.push({ severity: "error", code: "duplicate-label", from, message: t(`标签 ${id} 重复，无法确定引用目标。`, `Duplicate label ${id}: the reference target is ambiguous.`) });
    } else byId.set(id, entry);
  }
  for (const match of markdown.matchAll(/\[@((?:fig|tbl|eq):[A-Za-z0-9_-]+)\]/g)) {
    if (isProtected(match.index) || markdown[match.index - 1] === "\\") continue;
    const target = byId.get(match[1]);
    refs.push({ id: match[1], from: match.index, to: match.index + match[0].length, target });
    if (!target) issues.push({ severity: "error", code: "missing-reference", from: match.index, message: t(`引用 ${match[1]} 没有唯一的目标。`, `Reference ${match[1]} has no unique target.`) });
  }
  return { entries, refs, issues, byId, locale };
}

export function referencesToMarkdown(markdown, index = indexDocumentReferences(markdown)) {
  const t = localeTextFor(index.locale);
  const changes = [
    ...index.entries.map(e => ({ ...e, html: `\n<div class="mv-caption-marker" data-reference="${e.id}" data-source-from="${e.from}">${escapeHtml(e.label)}${e.caption ? `　${escapeHtml(e.caption)}` : ""}</div>\n` })),
    ...index.refs.map(r => ({ ...r, html: r.target ? `<a class="mv-cross-reference" data-source-from="${r.from}" href="#${referenceAnchor(r.id)}">${escapeHtml(r.target.label)}</a>` : `<span class="mv-reference-error" data-source-from="${r.from}">[${t('未找到', 'Not found')} ${escapeHtml(r.id)}]</span>` }))
  ];
  let result = markdown;
  for (const change of changes.sort((a, b) => b.from - a.from)) result = result.slice(0, change.from) + change.html + result.slice(change.to);
  return result;
}
