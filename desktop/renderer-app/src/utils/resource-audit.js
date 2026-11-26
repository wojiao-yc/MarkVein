import { resolveWikiLink } from './wiki-link.js';
import { extractHeadingsFromMarkdown, findHeadingMatch } from './heading-slug.js';
import { localeTextFor } from './locale.js';

async function verifyImage(dataUrl, signal) {
  if (typeof Image === 'undefined') return null;
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const image = new Image(); let timer;
    const finish = (ok, error) => { clearTimeout(timer); signal?.removeEventListener('abort', abort); image.onload = null; image.onerror = null; image.src = ''; if (error) reject(error); else resolve(ok); };
    const abort = () => finish(false, signal.reason || new DOMException('Aborted', 'AbortError'));
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0);
    image.onerror = () => finish(false);
    timer = setTimeout(() => finish(null), 5000);
    signal?.addEventListener('abort', abort, { once: true }); image.src = dataUrl;
  });
}

export async function auditDocumentResources({ resources, markdown, currentRelPath, files = [], bridge, dataBridge, locale, signal, onProgress = () => {} }) {
  const t = localeTextFor(locale), cache = new Map(), documents = new Map([[currentRelPath, Promise.resolve(markdown)]]);
  const readDocument = relPath => {
    if (!documents.has(relPath)) documents.set(relPath, Promise.resolve().then(async () => {
      const result = await dataBridge?.readWorkspaceFile?.({ relPath });
      if (!result?.ok) throw new Error(result?.error || t('无法读取目标文档', 'Cannot read target document'));
      return result.content;
    }));
    return documents.get(relPath);
  };
  const checkAnchor = async (relPath, anchor, blockRef) => {
    if (!anchor && !blockRef) return {};
    if (!/\.md$/i.test(relPath)) return { status: 'unchecked', message: t('目标文件存在；此格式的页内锚点需手动检查', 'File exists; anchors in this format require manual review') };
    const content = await readDocument(relPath);
    if (blockRef) {
      const { findWikiLinkTextBlockByReference } = await import('./wiki-link-text-blocks.js');
      if (!findWikiLinkTextBlockByReference(content, { blockRef, anchor, headings: extractHeadingsFromMarkdown(content) })) return { status: 'warning', message: t('目标文档中找不到引用块', 'Referenced block is missing in the target document') };
    }
    if (anchor) {
      let decoded; try { decoded = decodeURIComponent(anchor); } catch { return { status: 'warning', message: t('锚点编码无效', 'Invalid anchor encoding') }; }
      const headings = extractHeadingsFromMarkdown(content);
      if (!headings.some(h => h.id === decoded) && !findHeadingMatch(headings, decoded)) return { status: 'warning', message: t(`目标文档中找不到标题：${decoded}`, `Heading not found in target document: ${decoded}`) };
    }
    return {};
  };
  async function check(resource) {
    const { src = '', kind } = resource;
    if (!src.trim()) return { status: 'warning', message: t('资源路径为空', 'Resource path is empty') };
    if (kind === 'wiki') {
      const resolution = resolveWikiLink(resource.wiki, currentRelPath, files);
      if (!resolution.ok) return { status: 'warning', message: resolution.ambiguous ? t('存在多个同名文档，请使用完整相对路径', 'Multiple notes share this name; use a full relative path') : t('目标文档不存在', 'Target document is missing') };
      return { status: 'ok', relPath: resolution.relPath, message: t('文档链接有效', 'Document link is valid'), ...await checkAnchor(resolution.relPath, resolution.anchor, resolution.blockRef) };
    }
    if (/^data:/i.test(src)) {
      if (kind !== 'image') return { status: 'ok', message: t('内嵌资源', 'Embedded resource') };
      const valid = src.length > 24 * 1024 * 1024 ? null : await verifyImage(src, signal);
      return { status: valid === false ? 'warning' : valid === null ? 'unchecked' : 'ok', message: valid === false ? t('内嵌图片无法解码', 'Embedded image cannot be decoded') : valid === null ? t('内嵌图片未完成解码检查', 'Embedded image decoding was not verified') : t('内嵌图片有效', 'Embedded image is valid') };
    }
    if (/^https?:\/\//i.test(src)) return { status: 'unchecked', message: t('远程资源：未联网验证，分享时需联网或导出内嵌', 'Remote resource: not checked online; embed on export or keep internet access') };
    if (/^blob:/i.test(src)) return { status: 'warning', message: t('临时资源地址，重新打开文档可能失效', 'Temporary resource URL may expire when the document is reopened') };
    if (/^(mailto|tel):/i.test(src)) return { status: 'unchecked', message: t('外部应用链接', 'External application link') };
    const hash = src.indexOf('#'), anchor = hash < 0 ? '' : src.slice(hash + 1);
    if (src.startsWith('#')) return { status: 'ok', message: t('文内链接有效', 'Internal link is valid'), ...await checkAnchor(currentRelPath, anchor) };
    if (!bridge?.readExportAsset) return { status: 'unchecked', message: t('本地资源检查需要桌面版', 'Local resource checks require the desktop app') };
    const result = await bridge.readExportAsset({ src, currentRelPath, locale, statOnly: true });
    if (!result?.ok) return { status: result?.unchecked ? 'unchecked' : 'warning', message: result?.code === 'ENOENT' ? t('文件不存在，请检查路径或重新导入', 'File is missing; check its path or reimport it') : result?.error || t('无法检查资源', 'Cannot check resource') };
    const absolute = /^(file:|[/\\]|[a-z]:)/i.test(src);
    let imageCheck = {};
    if (kind === 'image' && typeof Image !== 'undefined') {
      let valid = null;
      if (result.size <= 16 * 1024 * 1024) {
        const bytes = await bridge.readExportAsset({ src, currentRelPath, locale }); signal?.throwIfAborted();
        valid = bytes?.ok ? await verifyImage(bytes.dataUrl, signal) : false;
      }
      if (valid !== true) imageCheck = { status: valid === false || absolute ? 'warning' : 'unchecked', message: valid === false ? t('文件存在，但图片无法解码，可能已损坏或格式不受支持', 'File exists, but the image cannot be decoded; it may be corrupt or unsupported') : t('文件存在；图片超过 16 MB 或解码超时，需手动确认', 'File exists; image exceeds 16 MB or decoding timed out. Review manually') };
      if (imageCheck.message && absolute) imageCheck.message += t('；绝对路径也无法随文档迁移', '; this absolute path is also not portable');
    }
    return { status: absolute ? 'warning' : 'ok', relPath: result.relPath, size: result.size,
      message: absolute ? t('文件存在，但绝对路径无法随文档迁移；建议导出内嵌或改用工作区相对路径', 'File exists, but this absolute path is not portable. Embed on export or use a workspace-relative path') : t('相对路径有效', 'Relative path is valid'),
      ...imageCheck, ...(anchor && kind !== 'image' ? await checkAnchor(result.relPath || src.split('#')[0], anchor) : {}) };
  }
  let cursor = 0, complete = 0; const output = new Array(resources.length);
  await Promise.all(Array.from({ length: Math.min(4, resources.length) }, async () => {
    while (cursor < resources.length) {
      signal?.throwIfAborted();
      const i = cursor++, resource = resources[i], key = `${resource.kind}:${resource.src}`;
      if (!cache.has(key)) cache.set(key, Promise.resolve().then(() => check(resource)).catch(error => ({ status: 'warning', message: String(error.message || error) })));
      const result = await cache.get(key); signal?.throwIfAborted();
      output[i] = { ...resource, ...result }; onProgress(++complete, resources.length);
    }
  }));
  return output;
}
