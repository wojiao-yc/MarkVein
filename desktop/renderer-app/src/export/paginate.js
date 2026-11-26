// Preview, HTML and PDF use the same explicit pages. Context frames preserve
// containers when their children continue on another page.
import { localeTextFor } from '../utils/locale.js';
import { locateIssue } from './diagnostics.js';
export async function paginateDocument(doc, source, title, issues = [], { signal, onProgress = () => {}, locale = 'zh-CN' } = {}) {
  const t = localeTextFor(locale);
  const pages = [], pageContents = [], contexts = [], issueTargets = new Map();
  let content, lastYield = performance.now();
  const heading = node => node?.nodeType === 1 && node.matches('h1,h2,h3,h4,h5,h6,.md-callout-head');
  const container = node => node.matches('blockquote,ul,ol,li,div,section,article');
  const atomic = node => node.matches('figure,.math-block,hr,img,svg,math') || (node.matches('p') && node.querySelector('img'));
  const populated = node => node && (node.children.length || node.textContent.trim());
  const issue = (code, message, severity = 'warning', target = null) => {
    const item = locateIssue({ code, message, severity, page: pages.length, blocking: severity === 'error' }, target);
    issues.push(item); if (target) issueTargets.set(item, target);
  };
  async function checkpoint() {
    signal?.throwIfAborted();
    if (performance.now() - lastYield > 24) {
      onProgress(t(`正在计算分页：已排 ${pages.length} 页…`, `Paginating: ${pages.length} ${pages.length === 1 ? 'page' : 'pages'} laid out…`));
      await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted(); lastYield = performance.now();
    }
  }
  function newPage() {
    for (const context of contexts) {
      if (populated(context.node)) context.continued = true;
      context.node = null;
    }
    const page = doc.createElement('section'); page.className = 'mv-page';
    content = doc.createElement('div'); content.className = 'mv-page-content';
    const footer = doc.createElement('footer'); footer.className = 'mv-page-footer';
    const name = doc.createElement('span'); name.textContent = title;
    footer.append(name, doc.createElement('span')); page.append(content, footer); doc.body.append(page);
    pages.push(page); pageContents.push(content);
  }
  function parent(depth = contexts.length) {
    let node = content;
    for (const context of contexts.slice(0, depth)) {
      if (!context.node) {
        context.node = context.template.cloneNode(false);
        if (context.continued) {
          context.node.removeAttribute('id'); context.node.classList.add('mv-continued');
          if (context.node.tagName === 'LI') context.node.classList.add('mv-list-continuation');
        }
        if (context.ordinal != null && context.node.tagName === 'OL') context.node.setAttribute('start', context.ordinal);
        node.append(context.node);
      }
      node = context.node;
    }
    return node;
  }
  const fits = () => content.scrollHeight <= content.clientHeight + 1;
  function fitOversized(node, body = content) {
    const bounds = body.getBoundingClientRect();
    const withinPage = () => {
      const rect = node.getBoundingClientRect(), scale = rect.width / (node.offsetWidth || rect.width || 1);
      return body.scrollHeight <= body.clientHeight + 1 && rect.bottom <= bounds.bottom - 2
        && Math.max(rect.right, rect.left + node.scrollWidth * scale) <= bounds.right + 1;
    };
    if (withinPage()) return true;
    // Percentage-width tables reflow when zoom changes. Find the largest
    // readable size using actual layout rather than over-shrinking by a ratio.
    let low = 0.001, high = parseFloat(node.style.zoom) || 1, best = low;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2; node.style.zoom = String(mid);
      if (withinPage()) { best = mid; low = mid; } else high = mid;
    }
    node.style.zoom = String(best);
    return withinPage();
  }
  function pruneEmptyContexts() {
    for (let i = contexts.length - 1; i >= 0; i--) {
      if (contexts[i].node && !populated(contexts[i].node)) { contexts[i].node.remove(); contexts[i].node = null; }
    }
  }
  function advance() {
    const carry = [];
    // A heading may sit in a parent callout above an empty body container.
    for (let depth = contexts.length; depth >= 0; depth--) {
      const node = depth ? contexts[depth - 1].node : content;
      if (!node) continue;
      const headings = [];
      while (heading(node.lastElementChild)) { headings.unshift(node.lastElementChild); node.lastElementChild.remove(); }
      if (headings.length) carry.unshift({ depth, nodes: headings });
      pruneEmptyContexts(); if (populated(node)) break;
    }
    const moved = Boolean(populated(content));
    if (moved) newPage();
    for (const item of carry) parent(item.depth).append(...item.nodes);
    return moved;
  }
  function cloneWithoutIds(node) {
    const result = node.cloneNode(true); result.removeAttribute('id');
    result.querySelectorAll('[id]').forEach(el => el.removeAttribute('id')); return result;
  }
  function append(node) { parent().append(node); }

  // Probe a bounded prefix and extract it. Do not rescan/clone a million-
  // character remainder for every page of a single paragraph.
  function splitText(node) {
    const points = []; let truncated = false;
    function visit(el) {
      if (points.length >= 32768) { truncated = true; return; }
      if (el.nodeType === 3) {
        let offset = 0;
        for (const char of el.textContent) {
          offset += char.length; points.push([el, offset]);
          if (points.length >= 32768 && offset < el.textContent.length) { truncated = true; break; }
        }
      } else if (el.nodeType === 1 && el.matches('.katex,img,svg,math')) {
        points.push([el.parentNode, Array.prototype.indexOf.call(el.parentNode.childNodes, el) + 1]);
      } else for (const child of el.childNodes) visit(child);
    }
    visit(node); if (points.length < 2) return null;
    const range = doc.createRange();
    const prefix = point => {
      range.selectNodeContents(node); range.setEnd(...point);
      const part = node.cloneNode(false); part.append(range.cloneContents()); return part;
    };
    let low = 0, high = points.length - 1, best = -1;
    while (low <= high) {
      const mid = (low + high) >> 1, part = prefix(points[mid]);
      append(part); const ok = fits(); part.remove();
      if (ok) { best = mid; low = mid + 1; } else high = mid - 1;
    }
    if (best < 0 || (!truncated && best === points.length - 1)) return null;
    if (node.tagName === 'PRE') {
      for (let i = best; i >= Math.max(0, best - 300); i--) {
        const [text, offset] = points[i];
        if (text.nodeType === 3 && text.textContent[offset - 1] === '\n') { best = i; break; }
      }
    }
    const test = prefix(points[best]); append(test);
    const lineHeight = parseFloat(doc.defaultView.getComputedStyle(test).lineHeight) || 24;
    const tooShort = test.getBoundingClientRect().height < lineHeight * 1.6;
    test.remove(); if (tooShort && populated(content)) return null;
    range.selectNodeContents(node); range.setEnd(...points[best]);
    const first = node.cloneNode(false); first.append(range.extractContents());
    node.removeAttribute('id'); node.classList.add('mv-continued');
    return [first, node];
  }
  async function placeTable(original) {
    const rows = [...original.tBodies].flatMap(body => [...body.rows]);
    if (!rows.length) return placeLeaf(original);
    rows.forEach((row, index) => { if (!row.dataset.mvLocation) { Object.assign(row.dataset, original.dataset); row.dataset.mvLocation = `${original.dataset.mvLocation || 'table'}-row-${index}`; } });
    // Keep rowspan groups together so continuation pages retain the grid.
    const groups = [];
    for (const body of original.tBodies) {
      const bodyRows = [...body.rows];
      for (let index = 0; index < bodyRows.length;) {
        const group = []; let until = index + 1;
        do {
          const row = bodyRows[index]; group.push(row);
          for (const cell of row.cells) until = Math.max(until, cell.rowSpan === 0 ? bodyRows.length : index + cell.rowSpan);
          index++;
        } while (index < Math.min(until, bodyRows.length));
        groups.push({ rows: group, body });
      }
    }
    const columns = [...original.rows[0].cells].reduce((sum, cell) => sum + cell.colSpan, 0);
    if (columns > 6) { original.classList.add('mv-wide-table'); issue('wide-table', t(`宽表含 ${columns} 列，已自动换行；可调整表格字号或切换横向检查可读性。`, `This ${columns}-column table uses wrapped text. Adjust the table font size or try landscape orientation to improve readability.`), 'warning', rows[0]); }
    let fragment, tbody, bodyTemplate, count = 0, continuation = false;
    function startFragment() {
      fragment = original.cloneNode(false); if (continuation) fragment.removeAttribute('id');
      if (original.caption) { const caption = cloneWithoutIds(original.caption); if (continuation) caption.append(t('（续表）', ' (continued)')); fragment.append(caption); }
      for (const colgroup of original.querySelectorAll(':scope > colgroup')) fragment.append(colgroup.cloneNode(true));
      if (original.tHead) fragment.append(cloneWithoutIds(original.tHead));
      tbody = null; bodyTemplate = null; append(fragment); count = 0;
    }
    function appendGroup(group) {
      if (bodyTemplate !== group.body) {
        tbody = group.body.cloneNode(false); tbody.removeAttribute('id');
        fragment.append(tbody); bodyTemplate = group.body;
      }
      tbody.append(...group.rows);
    }
    startFragment();
    for (let index = 0; index < groups.length; index++) {
      await checkpoint();
      const group = groups[index], foot = index === groups.length - 1 ? original.tFoot : null;
      appendGroup(group); if (foot) fragment.append(foot);
      if (!fits()) {
        group.rows.forEach(row => row.remove()); foot?.remove();
        if (!tbody.rows.length) { tbody.remove(); tbody = null; bodyTemplate = null; }
        if (!count) fragment.remove();
        const moved = advance();
        if (count || moved) { continuation ||= count > 0; startFragment(); }
        else if (!fragment.isConnected) append(fragment);
        appendGroup(group); if (foot) fragment.append(foot);
        if (!fits()) {
          const fitted = fitOversized(fragment);
          issue('oversized-row', fitted ? t('超高表格行已整体缩小，内容完整保留；建议拆行以改善可读性。', 'An oversized row was scaled to preserve all content. Splitting it into rows will improve readability.') : t('表格仍超出页高，请拆分此行内容。', 'This row still exceeds the page height. Split its content.'), fitted ? 'warning' : 'error', group.rows[0]);
          if (fitted && index < groups.length - 1) { continuation = true; newPage(); startFragment(); continue; }
        }
      }
      count += group.rows.length;
    }
    if (continuation) issue('repeated-header', t('长表已跨页，并在每页重复表头。', 'This table spans multiple pages with repeated headers.'), 'info', rows[0]);
  }
  function prepareMedia(node) {
    const width = parent().clientWidth || content.clientWidth, limit = content.clientHeight - 80;
    for (const img of node.matches('img') ? [node] : node.querySelectorAll('img')) {
      if (img.dataset.mvImageFitted) continue;
      img.dataset.mvImageFitted = 'true'; img.style.maxHeight = `${limit}px`; img.removeAttribute('height');
      if (img.naturalHeight > limit) issue('image-fit', t('高图片已等比缩小，图片和图注保持在同一页。', 'A tall image was scaled proportionally to keep it and its caption on one page.'), 'info', img);
    }
    for (const math of node.matches('.math-block') ? [node] : node.querySelectorAll('.math-block')) {
      const formula = math.querySelector('.katex');
      if (formula && formula.scrollWidth > width + 1) {
        formula.style.fontSize = `${1.1 * (width - 2) / formula.scrollWidth}em`;
        issue('wide-equation', t('宽公式已缩小到页宽，请检查可读性。', 'A wide equation was scaled to fit the page. Check its readability.'), 'warning', math);
      }
    }
  }
  async function placeLeaf(input) {
    let node = input;
    while (node) {
      await checkpoint();
      const large = !atomic(node) && !heading(node) && node.textContent.length > 32768;
      if (!large) {
        append(node); prepareMedia(node); if (fits()) return; node.remove();
      }
      if (!atomic(node) && !heading(node)) {
        const split = splitText(node);
        if (split) { append(split[0]); newPage(); node = split[1]; continue; }
      }
      if (advance()) {
        if (!large) { append(node); prepareMedia(node); if (fits()) return; node.remove(); }
        if (!atomic(node) && !heading(node)) {
          const split = splitText(node);
          if (split) { append(split[0]); newPage(); node = split[1]; continue; }
        }
      }
      append(node); const fitted = fitOversized(node);
      issue('oversized-block', fitted ? t('内容块已整体缩小以保留完整内容，请检查可读性。', 'A large block was scaled to preserve its content. Check readability.') : t('内容块仍超出页高，请拆分内容或调整排版。', 'A content block still exceeds one page. Split it or adjust the layout.'), fitted ? 'warning' : 'error', node); return;
    }
  }
  // Inline runs in list items/HTML containers remain together as paragraphs.
  function childrenInFlow(node) {
    const children = []; let inline = [];
    const flush = () => {
      if (!inline.length) return;
      if (inline.every(n => n.nodeType !== 1 && !n.textContent.trim())) children.push(...inline);
      else { const p = doc.createElement('p'); p.append(...inline); children.push(p); }
      inline = [];
    };
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1 && child.matches('p,pre,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,li,table,div,section,article,figure,hr')) { flush(); children.push(child); }
      else inline.push(child);
    }
    flush(); return children;
  }
  async function place(node) {
    await checkpoint();
    if (node.nodeType !== 1) { append(node); return; }
    if (node.matches('table')) return placeTable(node);
    if (node.matches('.md-table-wrap') && node.children.length === 1 && node.firstElementChild.matches('table')) return placeTable(node.firstElementChild);
    if (!container(node) || heading(node) || atomic(node)) return placeLeaf(node);
    // A table's preceding/following text belongs to its parent container.
    if (!node.querySelector('table') && node.textContent.length < 32768) {
      append(node); prepareMedia(node); if (fits()) return; node.remove();
    }
    const context = { template: node, node: null, continued: false, ordinal: null };
    contexts.push(context);
    const ordered = node.tagName === 'OL', step = node.hasAttribute('reversed') ? -1 : 1;
    let ordinal = Number(node.getAttribute('start') || (step < 0 ? node.children.length : 1));
    for (const child of childrenInFlow(node)) {
      if (ordered && child.nodeType === 1 && child.tagName === 'LI') {
        if (child.hasAttribute('value')) ordinal = Number(child.getAttribute('value'));
        context.ordinal = ordinal; child.setAttribute('value', ordinal); ordinal += step;
      }
      await place(child);
    }
    pruneEmptyContexts(); contexts.pop();
  }
  newPage();
  for (const node of [...source.childNodes]) await place(node);
  const ids = new Set();
  for (let index = 0; index < pages.length; index++) {
    await checkpoint();
    const page = pages[index], body = pageContents[index];
    page.id = `mv-page-${index + 1}`;
    page.querySelector('.mv-page-footer span:last-child').textContent = `${index + 1} / ${pages.length}`;
    let last = body.lastElementChild;
    while (last && container(last) && last.lastElementChild) last = last.lastElementChild;
    if (heading(last)) issues.push(locateIssue({ code: 'orphan-heading', severity: 'warning', page: index + 1, message: t('此页以标题结束，请补充后文或调整排版。', 'This page ends with a heading. Add following content or adjust the layout.') }, last));
    if (body.scrollHeight > body.clientHeight + 2 && !issues.some(i => i.severity === 'error' && i.page === index + 1)) issue('vertical-overflow', t('内容超出页高，请检查复杂内容的分页。', 'Content exceeds the page height. Check the pagination of complex content.'), 'error', body);
    for (const el of body.querySelectorAll('[id]')) { if (ids.has(el.id)) el.removeAttribute('id'); else ids.add(el.id); }
    for (const el of body.querySelectorAll('table,pre,img,.math-block')) {
      const rect = el.getBoundingClientRect(), bounds = body.getBoundingClientRect();
      if (rect.right > bounds.right + 2 || el.scrollWidth > el.clientWidth + 2) {
        fitOversized(el, body);
        issues.push(locateIssue({ code: 'horizontal-overflow', severity: 'warning', page: index + 1, message: t('宽内容已尝试缩小到页内，请检查可读性；也可改用横向纸张。', 'Wide content was scaled toward the page bounds. Check readability or use landscape orientation.') }, el));
      }
    }
  }
  for (const [item, target] of issueTargets) { const index = pages.indexOf(target.closest('.mv-page')); if (index >= 0) item.page = index + 1; }
  return { pageCount: pages.length, issues };
}
