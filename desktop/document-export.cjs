const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { fileURLToPath } = require('node:url');
const { PDFDocument } = require('pdf-lib');

const MAX_RESOURCE_BYTES = 64 * 1024 * 1024;
const localeTextFor = locale => /^en(?:-|$)/i.test(String(locale)) ? (zh, en) => en : (zh, en) => zh;
const mimeTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.woff': 'font/woff', '.pdf': 'application/pdf', '.txt': 'text/plain', '.csv': 'text/csv', '.md': 'text/markdown', '.json': 'application/json' };
const within = (root, target) => { const rel = path.relative(root, target); return !rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel); };

async function readExportAsset({ src = '', currentRelPath = '', bundled = false, statOnly = false, locale = 'zh-CN' }, { workspaceRoot, imageRoot, imageRoots = [], appRoot }) {
  const t = localeTextFor(locale);
  try {
    let bytes, name, mime;
    if (/^https?:\/\//i.test(src)) {
      if (statOnly) return { ok: false, unchecked: true, error: t('远程资源未联网检查', 'Remote resource not checked online') };
      const response = await fetch(src, { signal: AbortSignal.timeout(20000), credentials: 'omit' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (Number(response.headers.get('content-length')) > MAX_RESOURCE_BYTES) throw new Error(t('资源超过 64 MB', 'Resource exceeds 64 MB'));
      const chunks = []; let length = 0;
      for await (const chunk of response.body) {
        length += chunk.length; if (length > MAX_RESOURCE_BYTES) throw new Error(t('资源超过 64 MB', 'Resource exceeds 64 MB')); chunks.push(chunk);
      }
      bytes = Buffer.concat(chunks); name = path.basename(new URL(src).pathname);
      mime = response.headers.get('content-type')?.split(';')[0] || mimeTypes[path.extname(name).toLowerCase()];
      if (!/^image\//i.test(mime || '') && /^image\//.test(mimeTypes[path.extname(name).toLowerCase()] || '')) mime = mimeTypes[path.extname(name).toLowerCase()];
    } else {
      if (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^file:/i.test(src) && !/^[a-z]:[/\\]/i.test(src)) throw new Error(t('不支持的资源协议', 'Unsupported resource protocol'));
      const decoded = /^file:/i.test(src) ? fileURLToPath(src) : decodeURIComponent(src.split(/[?#]/)[0]);
      const target = await fs.realpath(path.isAbsolute(decoded) ? decoded : path.resolve(workspaceRoot, path.dirname(currentRelPath), decoded));
      const roots = bundled
        ? [path.join(appRoot, 'renderer-dist'), path.join(appRoot, 'renderer-app/public'), path.join(appRoot, 'node_modules/katex/dist/fonts')]
        : [workspaceRoot, imageRoot, ...imageRoots.filter(() => /^image\//.test(mimeTypes[path.extname(target).toLowerCase()] || ''))];
      let allowed = false;
      for (const root of roots.filter(Boolean)) { try { if (within(await fs.realpath(root), target)) allowed = true; } catch {} }
      if (!allowed || (bundled && !/\.(ttf|woff2?|otf)$/i.test(target))) throw new Error(t('资源位于工作区及图片目录之外，请先导入到工作区', 'The resource is outside the workspace and image directory. Import it into the workspace first.'));
      const stat = await fs.stat(target);
      if (statOnly && stat.isFile()) return { ok: true, name: path.basename(target), size: stat.size, relPath: within(workspaceRoot, target) ? path.relative(workspaceRoot, target).split(path.sep).join('/') : '', absolute: path.isAbsolute(decoded) };
      if (!stat.isFile() || stat.size > MAX_RESOURCE_BYTES) throw new Error(t('资源不可读取或超过 64 MB', 'Resource is unreadable or exceeds 64 MB'));
      bytes = await fs.readFile(target); name = path.basename(target); mime = mimeTypes[path.extname(target).toLowerCase()];
    }
    return { ok: true, name, size: bytes.length, dataUrl: `data:${mime || 'application/octet-stream'};base64,${bytes.toString('base64')}` };
  } catch (error) { return { ok: false, code: error.code || '', error: String(error.message || error) }; }
}

async function createPdfBuffer(BrowserWindow, payload) {
  const t = localeTextFor(payload.locale);
  const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'markvein-export-'));
  const file = path.join(directory, 'document.html');
  try {
    await fs.writeFile(file, payload.html, 'utf8');
    await win.loadFile(file);
    await win.webContents.executeJavaScript(`(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(img => img.decode()));
      for (const link of document.querySelectorAll('a[data-attachment]')) link.setAttribute('href', '#mv-attachments');
      return document.querySelectorAll('.mv-page').length;
    })()`);
    const printed = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 }, generateDocumentOutline: true, generateTaggedPDF: true });
    const pdf = await PDFDocument.load(printed);
    if (pdf.getPageCount() !== payload.pageCount) throw new Error(t(`PDF 页数与预览不一致（${pdf.getPageCount()} / ${payload.pageCount}），请重新预览`, `PDF page count differs from the preview (${pdf.getPageCount()} / ${payload.pageCount}). Regenerate the preview.`));
    for (const attachment of payload.attachments || []) {
      if (!/^data:[^,]*;base64,/i.test(attachment.dataUrl)) throw new Error(t('附件编码无效', 'Invalid attachment encoding'));
      await pdf.attach(attachment.dataUrl, attachment.name, { mimeType: attachment.dataUrl.slice(5).split(';')[0] });
    }
    pdf.setTitle(String(payload.title || 'document')); pdf.setCreator('MarkVein'); pdf.setLanguage(t('zh-CN', 'en-US'));
    return Buffer.from(await pdf.save());
  } finally {
    if (!win.isDestroyed()) win.destroy();
    await fs.unlink(file).catch(() => {}); await fs.rmdir(directory).catch(() => {});
  }
}

function registerDocumentExport({ ipcMain, BrowserWindow, dialog, app, getParent, getWorkspaceRoot, getImageRoot, getLegacyImageRoots = () => [path.join(app.getPath('appData'), 'gemini-doc-desktop', 'images')] }) {
  ipcMain.handle('desktop:export:read-asset', (_event, payload = {}) => readExportAsset(payload, { workspaceRoot: getWorkspaceRoot(_event), imageRoot: getImageRoot(), imageRoots: getLegacyImageRoots(), appRoot: __dirname }));
  ipcMain.handle('desktop:export:save', async (_event, payload = {}) => {
    const t = localeTextFor(payload.locale);
    try {
      if (!['pdf', 'html'].includes(payload.format) || !payload.html || !Number.isInteger(payload.pageCount) || payload.pageCount < 1) throw new Error(t('无效的导出内容', 'Invalid export content'));
      const name = String(payload.title || 'document').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '') || 'document';
      const result = await dialog.showSaveDialog(getParent(_event), { title: payload.format === 'pdf' ? t('导出 PDF', 'Export PDF') : t('导出独立 HTML', 'Export Standalone HTML'), buttonLabel: t('保存', 'Save'), defaultPath: path.join(app.getPath('documents'), `${name}.${payload.format}`), filters: [{ name: payload.format.toUpperCase(), extensions: [payload.format] }] });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const bytes = payload.format === 'pdf' ? await createPdfBuffer(BrowserWindow, payload) : Buffer.from(payload.html, 'utf8');
      // Complete rendering before touching an existing destination file.
      await fs.writeFile(result.filePath, bytes);
      return { ok: true, filePath: result.filePath };
    } catch (error) { return { ok: false, error: String(error.message || error) }; }
  });
}
module.exports = { readExportAsset, createPdfBuffer, registerDocumentExport };
