import { Marked } from 'marked';
import katex from 'katex';
import { indexDocumentTools, checkMarkdown } from './document-tools.js';
import { localeTextFor } from './locale.js';

export const MAX_CLIPBOARD_CHARS = 2 * 1024 * 1024;
const escapeText = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/([\\`*_\[\]~|])/g, '\\$1');
function normalizeLatexDelimiters(markdown, escape = false) {
  const index = escape ? null : indexDocumentTools(markdown);
  const expression = /(?<!\\)\\\[([\s\S]*?)\\\]|(?<!\\)\\\(([^\n]*?)\\\)/g;
  let value = '', from = 0;
  for (const match of markdown.matchAll(expression)) {
    if (index?.literal(match.index)) continue;
    value += escape ? escapeText(markdown.slice(from, match.index)) : markdown.slice(from, match.index);
    value += match[1] != null ? `\n\n$$\n${match[1].trim()}\n$$\n\n` : `$${match[2].trim()}$`;
    from = match.index + match[0].length;
  }
  return value + (escape ? escapeText(markdown.slice(from)) : markdown.slice(from));
}
export function safeImportUrl(value, base = '', image = false) {
  try {
    const url = new URL(String(value).trim(), base || undefined);
    return (image ? /^(https?:|data:|blob:|file:|markvein-file:)$/ : /^(https?:|mailto:)$/).test(url.protocol) ? url.href : '';
  } catch { return ''; }
}
export function shouldReviewPaste({ html = '', text = '' } = {}) {
  return /<(?:h[1-6]|pre|blockquote|img|math|article)\b|class=["'][^"']*(?:katex|mathjax)/i.test(html)
    || /<(?:p|div|ul|ol)\b/i.test(html) && /<table\b/i.test(html)
    || /^(?:#{1,6}\s|```|~~~|\$\$|\\\[)|!\[[^\]]*\]\(|^\s*\|.+\|/m.test(text);
}

/** Convert only visible structure. No page scripts, styles or event handlers
 * survive. Formula annotations are read before their visual clones are removed. */
export function convertAnswer({ html = '', text = '', sourceUrl = '', locale = 'zh-CN' } = {}) {
  const t = localeTextFor(locale), issues = [], images = [];
  if (html.length > MAX_CLIPBOARD_CHARS || text.length > MAX_CLIPBOARD_CHARS) throw new Error(t('内容超过 2 MB，请分段导入。', 'Content exceeds 2 MB. Import it in smaller parts.'));
  const warn = (code, message, excerpt = '') => issues.push({ code, message, excerpt: String(excerpt).trim().slice(0, 160) });
  const addImage = (src, alt = '') => {
    const id = `markvein-import://image/${images.length + 1}`;
    images.push({ id, src, alt }); return `![${escapeText(alt)}](${id})`;
  };
  let markdown;
  if (!html.trim()) markdown = normalizeLatexDelimiters(String(text).replace(/\r\n?/g, '\n'));
  else {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let visited = 0;
    const children = node => [...node.childNodes].map(child => walk(child)).join('');
    const block = value => `\n\n${value.trim()}\n\n`;
    const walk = node => {
      if (++visited > 100000) throw new Error(t('内容节点过多，请分段导入。', 'Too many content nodes. Import in smaller parts.'));
      if (node.nodeType === 3) return normalizeLatexDelimiters(node.textContent.replace(/\s+/g, ' '), true);
      if (node.nodeType !== 1) return '';
      const tag = node.tagName.toLowerCase(), raw = node.textContent || '';
      const math = node.matches('.katex-display,.katex,mjx-container,math,[data-latex],[data-math],script[type^="math/tex"]');
      if (math) {
        const annotation = node.querySelector('annotation[encoding="application/x-tex"],annotation[encoding="application/x-latex"]');
        const tex = node.getAttribute('data-latex') || node.getAttribute('data-math') || annotation?.textContent || (tag === 'script' ? raw : '');
        const display = node.matches('.katex-display') || node.getAttribute('display') === 'block' || node.getAttribute('display') === 'true' || /mode=display/.test(node.getAttribute('type') || '');
        if (tex) return display ? block(`$$\n${tex.trim()}\n$$`) : `$${tex.trim()}$`;
        const fallback = node.getAttribute('aria-label') || raw || t('无法还原的公式', 'Unrecoverable equation');
        warn('math-source', t('公式缺少 LaTeX 源码，已保留可读文本；请核对。', 'Equation has no LaTeX source. Readable text was kept; verify it.'), fallback);
        return escapeText(fallback);
      }
      if (['script', 'style', 'template', 'noscript', 'button', 'input', 'select'].includes(tag)) return '';
      if (node.hidden || node.getAttribute('aria-hidden') === 'true') return '';
      if (['iframe', 'object', 'embed', 'canvas', 'video', 'audio', 'svg'].includes(tag)) {
        const label = node.getAttribute('aria-label') || node.getAttribute('title') || tag;
        warn('unsupported', t('交互或绘图内容无法直接还原，已留下占位说明。', 'Interactive or drawn content could not be restored; a placeholder was kept.'), label);
        return block(`[${t('待补充内容', 'Content to restore')}: ${escapeText(label)}]`);
      }
      if (tag === 'pre') {
        const code = node.querySelector('code') || node, value = code.textContent.replace(/\r\n?/g, '\n');
        const language = (code.className?.match?.(/(?:language|lang)-([\w+-]+)/) || node.className?.match?.(/(?:language|lang)-([\w+-]+)/))?.[1] || '';
        const fence = '`'.repeat(Math.max(3, ...[...value.matchAll(/`+/g)].map(match => match[0].length + 1)));
        return block(`${fence}${language}\n${value.replace(/\n$/, '')}\n${fence}`);
      }
      if (tag === 'code') {
        const fence = '`'.repeat(Math.max(1, ...[...raw.matchAll(/`+/g)].map(match => match[0].length + 1)));
        const padding = /(^`|`$|^\s|\s$)/.test(raw) ? ' ' : '';
        return fence + padding + raw.replace(/\n/g, ' ') + padding + fence;
      }
      if (tag === 'img') {
        const original = node.getAttribute('src') || node.getAttribute('data-src') || '', src = safeImportUrl(original, sourceUrl, true);
        if (!src) warn('image-source', t('图片地址缺失或不支持，已保留占位。', 'Image URL is missing or unsupported; a placeholder was kept.'), original);
        return addImage(src, node.getAttribute('alt') || '');
      }
      if (tag === 'a') {
        const value = children(node), href = safeImportUrl(node.getAttribute('href') || '', sourceUrl);
        if (!href) { if (node.hasAttribute('href')) warn('link', t('无法还原此链接，已保留文字。', 'This link could not be restored. Its text was kept.'), raw); return value; }
        return `[${value || escapeText(href)}](<${href.replace(/>/g, '%3E')}>)`;
      }
      if (tag === 'table') {
        const rows = [...node.querySelectorAll('tr')].filter(row => row.closest('table') === node), grid = []; let merged = false, nested = false, count = 0;
        for (let r = 0; r < rows.length; r++) {
          grid[r] ||= []; let c = 0;
          for (const cell of rows[r].children) {
            if (!['TD', 'TH'].includes(cell.tagName)) continue;
            while (grid[r][c] != null) c++;
            const rs = Math.min(100, Math.max(1, Number(cell.getAttribute('rowspan')) || 1)), cs = Math.min(100, Math.max(1, Number(cell.getAttribute('colspan')) || 1));
            if (rs > 1 || cs > 1) merged = true;
            const hasNested = !!cell.querySelector('table,pre'); nested ||= hasNested;
            const value = (hasNested ? escapeText(cell.textContent) : children(cell)).trim().replace(/\n+/g, '<br>').replace(/(?<!\\)\|/g, '\\|');
            for (let y = 0; y < rs; y++) for (let x = 0; x < cs; x++) {
              if (++count > 20000) throw new Error(t('表格超过 20,000 个单元格。', 'Table exceeds 20,000 cells.'));
              grid[r + y] ||= []; grid[r + y][c + x] = y === 0 && x === 0 ? value : '';
            }
            c += cs;
          }
        }
        if (!grid.length) return '';
        const width = Math.max(...grid.map(row => row.length));
        if (merged) warn('merged-table', t('合并单元格已展开；内容保留在左上单元格。', 'Merged cells were expanded, with content in the top-left cell.'), raw);
        if (nested) warn('nested-table', t('表格内的嵌套表格或代码块已转为文字。', 'Nested tables or code blocks inside cells were converted to text.'), raw);
        if (grid.some(row => row.length !== width)) warn('ragged-table', t('表格列数不一致，已补齐空单元格。', 'Uneven table columns were padded with empty cells.'), raw);
        const hasHeader = rows[0]?.querySelector('th');
        if (!hasHeader) { grid.unshift(Array.from({ length: width }, (_, i) => t(`列 ${i + 1}`, `Column ${i + 1}`))); warn('table-header', t('原表无表头，已生成表头并保留全部数据行。', 'Generated headers for a table without headers; all data rows were kept.'), raw); }
        const lines = grid.map(row => `| ${Array.from({ length: width }, (_, i) => row[i] || '').join(' | ')} |`);
        lines.splice(1, 0, `| ${Array(width).fill('---').join(' | ')} |`); return block(lines.join('\n'));
      }
      if (tag === 'ul' || tag === 'ol') {
        let ordinal = Number(node.getAttribute('start')) || 1;
        return block([...node.children].map(li => {
          const prefix = tag === 'ol' ? `${ordinal++}. ` : '- ';
          const value = [...li.childNodes].map(child => walk(child)).join('').trim();
          return prefix + value.replace(/\n/g, '\n' + ' '.repeat(prefix.length));
        }).join('\n'));
      }
      const value = children(node);
      if (/^h[1-6]$/.test(tag)) return block(`${'#'.repeat(Number(tag[1]))} ${value.trim()}`);
      if (tag === 'blockquote') return block(value.trim().split('\n').map(line => `> ${line}`).join('\n'));
      if (tag === 'br') return '\n';
      if (tag === 'hr') return block('---');
      if (tag === 'strong' || tag === 'b') return `**${value.trim()}**`;
      if (tag === 'em' || tag === 'i') return `*${value.trim()}*`;
      if (tag === 'del' || tag === 's') return `~~${value}~~`;
      if (tag === 'sup' || tag === 'sub') { warn('typography', t('上下标已转为普通文字，请核对。', 'Superscript/subscript was converted to text; verify it.'), raw); return value; }
      return ['p', 'div', 'article', 'section', 'figure', 'figcaption', 'details', 'summary'].includes(tag) ? block(value) : value;
    };
    markdown = children(doc.body).trim();
    if (!markdown && text.trim()) { markdown = text; warn('text-fallback', t('富文本未包含可读取内容，已使用纯文本。', 'Rich text contained no readable content; plain text was used.')); }
  }
  const collected = collectAnswerImages(markdown, images, locale, sourceUrl);
  markdown = collected.markdown;
  const structure = checkMarkdown(markdown, locale);
  issues.push(...structure.map(issue => ({ code: issue.code || issue.kind || 'structure', message: issue.message || issue.title, line: issue.line, excerpt: issue.excerpt || '' })));
  return { markdown, images: collected.images, issues, sourceUrl: safeImportUrl(sourceUrl), originalText: text };
}

export function collectAnswerImages(markdown, existingImages = [], locale = 'zh-CN', sourceUrl = '', preservedSources = []) {
  const images = existingImages.map(({ id, src, alt }) => ({ id, src, alt }));
  // Indexing protects fenced/inline code and collects reference-style images,
  // including URLs edited or added during the conversion review.
  const resourceIndex = indexDocumentTools(markdown, locale);
  for (const resource of resourceIndex.resources.filter(item => item.kind === 'image' || item.type === 'image').sort((a, b) => b.from - a.from)) {
    if (preservedSources.includes(resource.src)) continue;
    if (images.some(image => image.id === resource.src)) continue;
    const original = markdown.slice(resource.from, resource.to);
    if (!original.startsWith('![')) continue;
    const src = safeImportUrl(resource.src, sourceUrl, true) || resource.src;
    let number = images.length + 1;
    while (images.some(image => image.id === `markvein-import://image/${number}`)) number++;
    const id = `markvein-import://image/${number}`;
    images.push({ id, src, alt: resource.title || '' });
    const replacement = `![${escapeText(resource.title || '')}](${id})`;
    markdown = markdown.slice(0, resource.from) + replacement + markdown.slice(resource.to);
  }
  return { markdown, images: images.filter(image => markdown.includes(`(${image.id})`)) };
}

// Preview in an isolated iframe. CSP and sandbox prohibit scripts, navigation,
// frames and network images; only explicitly acquired raster previews load.
export function answerPreviewHtml(markdown, { background = '#fff', color = '#222', font = 'system-ui', images = [] } = {}) {
  const engine = new Marked({ gfm: true });
  engine.use({ extensions: [{ name: 'answerMathBlock', level: 'block', start: value => value.indexOf('$$'), tokenizer: value => { const m = /^\$\$\s*\n?([\s\S]+?)\n?\$\$(?:\n|$)/.exec(value); if (m) return { type: 'answerMathBlock', raw: m[0], text: m[1] }; }, renderer: token => katex.renderToString(token.text, { displayMode: true, throwOnError: false, trust: false }) }, { name: 'answerMathInline', level: 'inline', start: value => value.indexOf('$'), tokenizer: value => { const m = /^\$([^$\n]+)\$/.exec(value); if (m) return { type: 'answerMathInline', raw: m[0], text: m[1] }; }, renderer: token => katex.renderToString(token.text, { throwOnError: false, trust: false }) }] });
  const doc = new DOMParser().parseFromString(engine.parse(String(markdown)), 'text/html');
  doc.querySelectorAll('script,style,iframe,object,embed,link,meta,form,svg').forEach(node => node.remove());
  doc.querySelectorAll('*').forEach(node => {
    const source = node.getAttribute('src');
    const acquired = images.find(image => image.id === source)?.src;
    for (const attr of [...node.attributes]) if (/^on/i.test(attr.name) || ['srcset', 'style', 'href', 'src', 'action', 'formaction'].includes(attr.name)) node.removeAttribute(attr.name);
    if (node.tagName === 'IMG') {
      if (/^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,/.test(acquired || '')) { node.setAttribute('src', acquired); node.setAttribute('style', 'max-width:100%;max-height:400px'); }
      else node.replaceWith(Object.assign(doc.createElement('span'), { className: 'image-placeholder', textContent: `[${node.getAttribute('alt') || 'Image / 图片'}]` }));
    }
  });
  // MathML remains readable without a font download and preserves math semantics.
  doc.querySelectorAll('.katex-html').forEach(node => node.remove());
  const attr = value => String(value).replace(/[<>"'&]/g, '');
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{margin:24px;background:${attr(background)};color:${attr(color)};font:15px/1.8 ${attr(font)};overflow-wrap:anywhere}h1,h2,h3{line-height:1.4}table{border-collapse:collapse;display:block;overflow:auto}td,th{border:1px solid #8885;padding:7px 12px}pre{overflow:auto;padding:14px;background:#8881;border-radius:6px}code{font-family:Consolas,monospace}blockquote{margin-left:0;padding-left:16px;border-left:3px solid #8886}math[display=block]{margin:18px auto}.image-placeholder{display:inline-block;border:1px dashed #8888;padding:12px;color:inherit}a{color:inherit;text-decoration:underline}</style></head><body>${doc.body.innerHTML}</body></html>`;
}
