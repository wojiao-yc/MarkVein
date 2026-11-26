import katex from "katex";
import katexCss from "katex/dist/katex.min.css?inline";
import fontLicense from "../../public/export-fonts/OFL.txt?raw";
import { renderMarkdownToHtml } from "../utils/render-markdown.js";
import { escapeHtml, indexDocumentReferences, referencesToMarkdown, referenceAnchor } from "../utils/document-references.js";
import { exportStyle, normalizeExportOptions, pageDimensions } from "./export-style.js";
import { annotateExportSource, locateIssue, finalizeIssues } from './diagnostics.js';
import { paginateDocument } from "./paginate.js";
import { withAbort } from "./cancellation.js";
import { localeTextFor, normalizeLocale } from '../utils/locale.js';

const CSP = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
const shell = (title, css, body = "", locale = 'zh-CN') => `<!doctype html><html lang="${normalizeLocale(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="generator" content="MarkVein"><title>${escapeHtml(title)}</title><style>${css.replace(/<\/style/gi, "<\\/style")}</style></head><body>${body}</body></html>`;
const toDataUrl = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });

export async function readExportResource(src, { bridge, currentRelPath = "", bundled = false, locale = 'zh-CN' } = {}) {
  if (/^data:/i.test(src)) return { ok: true, dataUrl: src };
  if (bridge?.readExportAsset && !/^blob:/i.test(src) && (!/^https?:/i.test(src) || !bundled)) return bridge.readExportAsset({ src, currentRelPath, bundled, locale });
  const response = await fetch(src, { credentials: "omit", signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { ok: true, dataUrl: await toDataUrl(await response.blob()) };
}

let fontCssPromise;
async function embeddedFontCss(bridge, locale) {
  const t = localeTextFor(locale);
  if (!fontCssPromise) fontCssPromise = (async () => {
    const notoFaces = await Promise.all([[400, "Regular"], [700, "Bold"]].map(async ([weight, style]) => {
      const fontUrl = new URL(`${import.meta.env.BASE_URL}export-fonts/NotoSansSC-${style}.woff2`, location.href).href;
      const font = await readExportResource(fontUrl, { bridge, bundled: true, locale });
      if (!font.ok) throw new Error(t(`中文字体读取失败：${font.error}`, `Could not read the CJK font: ${font.error}`));
      return `@font-face{font-family:MarkVeinCJK;src:url("${font.dataUrl}") format("woff2");font-weight:${weight};font-display:block;}`;
    }));
    // Keep one WOFF2 source per face; no remote font dependencies in the file.
    let css = katexCss.replace(/src:((?:url\([^)]+\)\s*format\([^)]+\)\s*,?\s*)+)/g, (all, sources) => {
      const woff = sources.match(/url\([^)]+\.woff2[^)]*\)\s*format\([^)]+\)/);
      return woff ? `src:${woff[0]}` : all;
    });
    const replacements = await Promise.all([...new Set([...css.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]))].map(async raw => {
      const src = raw.replace(/^["']|["']$/g, "");
      const url = new URL(src, location.href).href;
      const result = await readExportResource(url, { bridge, bundled: true, locale });
      if (!result.ok) throw new Error(t(`公式字体读取失败：${result.error}`, `Could not read a math font: ${result.error}`));
      return [raw, result.dataUrl];
    }));
    for (const [raw, value] of replacements) css = css.split(`url(${raw})`).join(`url("${value}")`);
    return `/* Noto Sans SC font license\n${fontLicense.replace(/\*\//g, "* /")}\n*/\n` + notoFaces.join("\n") + css;
  })().catch(error => { fontCssPromise = null; throw error; });
  return fontCssPromise;
}

// Exported documents are inert. Markdown HTML remains useful for formatting,
// but cannot supply scripts, external CSS, navigation handlers or hidden loads.
export function sanitizeExportDom(root) {
  for (const checkbox of root.querySelectorAll('input[type="checkbox"]')) {
    const marker = root.ownerDocument.createElement('span');
    marker.className = 'mv-task-checkbox'; marker.setAttribute('role', 'checkbox');
    marker.setAttribute('aria-checked', String(checkbox.hasAttribute('checked')));
    marker.textContent = checkbox.hasAttribute('checked') ? '☑' : '☐'; checkbox.replaceWith(marker);
  }
  root.querySelectorAll("script,style,link,meta,base,iframe,object,embed,form,input,button,textarea,select,video,audio,source").forEach(el => el.remove());
  for (const el of root.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || ["srcset", "ping", "formaction", "action", "background", "poster", "srcdoc"].includes(name)
        || (name === "style" && (/url\s*\(|@import|expression/i.test(attr.value) || (/position\s*:/i.test(attr.value) && !el.closest(".katex"))))) el.removeAttribute(attr.name);
    }
    if (el.hasAttribute("href") && /^(?:javascript|vbscript|data):/i.test(el.getAttribute("href").replace(/\s/g, ""))) el.removeAttribute("href");
  }
}

export async function buildExportDocument({ markdown, title = "document", currentRelPath = "", workspaceRootPath = "", markdownFiles = [], options = {}, bridge, onProgress = () => {}, signal, locale = 'zh-CN' }) {
  signal?.throwIfAborted();
  locale = normalizeLocale(locale);
  const t = localeTextFor(locale);
  const sourceText = String(markdown || "").replace(/\r\n/g, "\n");
  const references = indexDocumentReferences(sourceText, undefined, locale);
  const issues = references.issues.map(issue => ({ ...issue, severity: 'warning', line: sourceText.slice(0, issue.from).split('\n').length })), attachments = [];
  onProgress(t('正在渲染文档和编号…', 'Rendering the document and numbering…'));
  const html = renderMarkdownToHtml({
    markdown: referencesToMarkdown(sourceText, references), currentRelPath, workspaceRootPath, markdownFiles,
    renderMathFormula: (formula, displayMode) => katex.renderToString(formula, { displayMode, throwOnError: false, trust: false })
  });
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const root = parsed.body;
  sanitizeExportDom(root);
  root.querySelectorAll(".md-code-actions").forEach(el => el.remove());
  annotateExportSource(root, sourceText, { currentRelPath, workspaceRootPath });
  const imageSources = new Map([...root.querySelectorAll('img')].map(img => [img.dataset.mvLocation, /^data:/i.test(img.getAttribute('src') || '') ? t('内嵌图片', 'Inline image') : img.getAttribute('src')]));
  for (const [index, issue] of issues.entries()) {
    let node = root.querySelector(`[data-source-from="${issue.from}"]`);
    if (!node) {
      const line = sourceText.slice(issue.from).split('\n')[0];
      node = [...root.querySelectorAll('p')].find(p => p.textContent.includes(line));
      if (node) { node.dataset.mvLocation = `mv-reference-issue-${index}`; node.dataset.mvLine = issue.line; node.dataset.mvFrom = issue.from; }
    }
    locateIssue(issue, node);
  }
  function resourceIssue(node, code, message, resource, detail) {
    const issue = locateIssue({ code, message, severity: 'warning', resource, detail }, node);
    issues.push(issue); return issue;
  }
  function missingImage(img, code, detail) {
    const src = imageSources.get(img.dataset.mvLocation) || '', name = img.alt || src.split(/[\\/]/).pop().slice(0, 100) || t('未命名图片', 'Unnamed image');
    resourceIssue(img, code, t('图片无法读取，导出时保留占位。', 'Image unavailable; a placeholder will be exported.'), src, detail);
    const placeholder = parsed.createElement('span'); placeholder.className = 'mv-missing-image';
    Object.assign(placeholder.dataset, img.dataset);
    placeholder.textContent = `[${t('图片缺失', 'Missing image')}] ${name}`;
    img.replaceWith(placeholder); return placeholder;
  }
  for (const paragraph of root.querySelectorAll("p")) {
    const children = [...paragraph.childNodes];
    if (paragraph.querySelectorAll(":scope > img").length > 1 && children.every(node => node.nodeType === 8 || (node.nodeType === 3 && !node.textContent.trim()) || (node.nodeType === 1 && node.matches("img,br")))) {
      paragraph.replaceWith(...[...paragraph.querySelectorAll("img")].map(img => { const block = parsed.createElement("p"); block.append(img); return block; }));
    }
  }
  for (const marker of root.querySelectorAll(".mv-caption-marker")) {
    const entry = references.byId.get(marker.dataset.reference);
    const previous = marker.previousElementSibling;
    if (!entry || !previous) continue;
    if (entry.kind === "tbl") {
      const table = previous.matches("table") ? previous : previous.querySelector("table");
      if (table) { table.id = referenceAnchor(entry.id); const caption = parsed.createElement("caption"); Object.assign(caption.dataset, marker.dataset); caption.textContent = marker.textContent; table.prepend(caption); marker.remove(); }
    } else {
      const figure = parsed.createElement("figure"); figure.id = referenceAnchor(entry.id);
      const caption = parsed.createElement("figcaption"); caption.textContent = marker.textContent;
      Object.assign(caption.dataset, marker.dataset);
      previous.replaceWith(figure); figure.append(previous, caption); marker.remove();
    }
  }
  // Preserve the editor's persisted image widths where present.
  for (const paragraph of root.querySelectorAll("p")) {
    const image = paragraph.querySelector("img");
    const match = paragraph.innerHTML.match(/<!--\s*yc-image-width\s*:\s*(\d+)\s*-->/i);
    if (image && match) image.style.width = `${Math.min(1400, Number(match[1]))}px`;
  }
  onProgress(t('正在打包图片、附件和离线字体…', 'Embedding images, attachments and offline fonts…'));
  const cache = new Map();
  const resource = src => {
    if (!cache.has(src)) cache.set(src, readExportResource(src, { bridge, currentRelPath, locale }).catch(error => ({ ok: false, error: String(error.message || error) })));
    return withAbort(cache.get(src), signal);
  };
  // Bound parallel fetches for long documents and avoid overwhelming IPC.
  const images = [...root.querySelectorAll("img")];
  for (let offset = 0; offset < images.length; offset += 4) await Promise.all(images.slice(offset, offset + 4).map(async img => {
    const src = img.getAttribute("src") || "", result = await resource(src);
    if (result.ok && /^data:image\//i.test(result.dataUrl)) { img.src = result.dataUrl; img.removeAttribute("loading"); }
    else missingImage(img, 'missing-image', result.error || t('无效图片格式', 'Invalid image format'));
  }));
  const attachmentNames = new Set();
  for (const link of root.querySelectorAll("a[href]")) {
    let href = link.getAttribute("href");
    if (link.classList.contains("wiki-link")) {
      const rel = link.dataset.wikiRelPath;
      if (rel === currentRelPath && link.dataset.wikiAnchor) { link.href = `#${link.dataset.wikiAnchor}`; continue; }
      if (!rel) { resourceIssue(link, 'unresolved-wiki', t('文档链接未解析，保留链接文字。', 'Unresolved document link; link text is preserved.'), link.textContent); link.removeAttribute("href"); continue; }
      // Resolved wiki paths are relative to the workspace, not the current file.
      href = `${workspaceRootPath.replace(/\\/g, "/")}/${rel}`;
    }
    if (!href || href.startsWith("#") || /^(https?:|mailto:|tel:)/i.test(href)) continue;
    const result = await resource(href);
    if (!result.ok) {
      resourceIssue(link, 'missing-attachment', t('附件无法打包，正文保留缺失标记。', 'Attachment unavailable; the document will mark it as missing.'), href, result.error);
      link.removeAttribute('href'); link.classList.add('mv-missing-attachment'); link.append(t(' [附件缺失]', ' [Missing attachment]')); continue;
    }
    let item = attachments.find(a => a.source === href);
    if (!item) {
      let name = result.name || decodeURIComponent(href.split(/[\\/]/).pop().split(/[?#]/)[0]) || "attachment";
      name = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-");
      const base = name; let n = 2;
      while (attachmentNames.has(name)) name = `${n++}-${base}`;
      attachmentNames.add(name);
      item = { name, dataUrl: result.dataUrl, source: href }; attachments.push(item);
    }
    link.href = item.dataUrl; link.download = item.name; link.dataset.attachment = item.name;
  }
  if (attachments.length) {
    const note = parsed.createElement("p"); note.className = "mv-attachment-note"; note.id = "mv-attachments";
    note.textContent = t(`随文附件（${attachments.length}）：${attachments.map(a => a.name).join("、")}。HTML 中点击正文附件链接下载；PDF 中请使用支持附件的阅读器打开附件面板。`, `Attachments (${attachments.length}): ${attachments.map(a => a.name).join(', ')}. In HTML, click attachment links to download. In PDF, use the attachments panel of a compatible reader.`);
    root.append(note);
  }
  const settings = normalizeExportOptions(options);
  const css = await withAbort(embeddedFontCss(bridge, locale), signal) + exportStyle(settings);
  signal?.throwIfAborted();
  const frame = document.createElement("iframe"); frame.setAttribute("sandbox", "allow-same-origin");
  frame.dataset.exportMeasure = 'true';
  frame.style.cssText = "position:fixed;left:-20000px;top:0;width:1300px;height:900px;visibility:hidden;pointer-events:none";
  document.body.append(frame);
  try {
    await withAbort(new Promise(resolve => { frame.onload = resolve; frame.srcdoc = shell(title, css, '', locale); }), signal);
    const doc = frame.contentDocument;
    const source = doc.createElement("div"); source.innerHTML = root.innerHTML;
    source.style.width = `${pageDimensions(settings).width - settings.margin * 2}mm`;
    doc.body.append(source);
    await withAbort(doc.fonts.load("11pt MarkVeinCJK", "中文"), signal);
    await withAbort(doc.fonts.ready, signal);
    if (!doc.fonts.check("11pt MarkVeinCJK", "中文")) throw new Error(t('离线中文字体未能加载', 'The offline CJK font could not be loaded'));
    await withAbort(Promise.all([...source.querySelectorAll("img[src]")].map(async img => {
      try { await img.decode(); } catch { missingImage(img, 'invalid-image', t('图片数据无法解码', 'Image data could not be decoded')); }
    })), signal);
    onProgress(t('正在计算分页，检查宽表、图片和标题…', 'Paginating and checking tables, images and headings…'));
    const textChecks = [];
    [...source.children].forEach((node, index) => {
      node.dataset.mvSource = String(index);
      if (node.matches("p,pre,ul,ol,blockquote") && !node.querySelector("table")) textChecks.push({ index, text: node.textContent });
    });
    source.remove();
    const result = await paginateDocument(doc, source, title, issues, { signal, onProgress, locale });
    for (const check of textChecks) {
      const actual = [...doc.querySelectorAll(`.mv-page-content > [data-mv-source="${check.index}"]`)].map(node => node.textContent).join("");
      if (actual !== check.text) issues.push(locateIssue({ severity: "error", blocking: true, code: "text-integrity", message: t('分页前后文字不一致，请调整此段内容后重新预览。', 'Text changed during pagination. Adjust this paragraph and regenerate the preview.') }, doc.querySelector(`.mv-page-content > [data-mv-source="${check.index}"]`)));
    }
    const body = doc.body.innerHTML;
    return { html: shell(title, css, body, locale), title, locale, options: settings, pageCount: result.pageCount, issues: finalizeIssues(issues, doc), attachments, imageCount: images.length, referenceCount: references.entries.length };
  } finally { frame.remove(); }
}
