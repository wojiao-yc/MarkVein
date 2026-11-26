const fs = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const http = require('node:http');
const dns = require('node:dns');
const { createHash, randomUUID } = require('node:crypto');
const { readExportAsset } = require('./document-export.cjs');
const MAX_IMAGE = 10 * 1024 * 1024, MAX_TOTAL = 64 * 1024 * 1024;
const within = (root, target) => { const rel = path.relative(root, target); return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel); };
const tFor = locale => /^en/i.test(locale) ? (zh, en) => en : (zh, en) => zh;
function publicAddress(address) {
  if (address.includes(':')) return /^(?:[23][0-9a-f]{3}):/i.test(address) && !/^2001:(?:db8|0):/i.test(address);
  const parts = address.split('.').map(Number), [a, b] = parts;
  return parts.length === 4 && parts.every(n => n >= 0 && n <= 255) && a !== 0 && a !== 10 && a !== 127 && a < 224 && !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) && !(a === 100 && b >= 64 && b <= 127);
}
function downloadImage(source, redirects = 0, deadline = Date.now() + 15000) {
  return new Promise((resolve, reject) => {
    let url; try { url = new URL(source); } catch { reject(new Error('Invalid image URL')); return; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || redirects > 4 || Date.now() >= deadline) { reject(new Error('Unsupported image URL or redirect limit')); return; }
    const request = (url.protocol === 'https:' ? https : http).get(url, {
      headers: { Accept: 'image/*', 'User-Agent': 'MarkVein-Import/1.0' },
      // Resolve and validate the address used by the socket itself, including
      // every redirect, rather than checking DNS and fetching a second time.
      lookup: (hostname, options, callback) => dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
        if (error) return callback(error);
        if (!addresses.length || addresses.some(entry => !publicAddress(entry.address))) return callback(new Error('Local/private image addresses are not allowed'));
        if (options.all) callback(null, addresses); else callback(null, addresses[0].address, addresses[0].family);
      })
    }, response => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) { response.resume(); resolve(downloadImage(new URL(response.headers.location, url).href, redirects + 1, deadline)); return; }
      if (response.statusCode !== 200) { response.resume(); reject(new Error(`HTTP ${response.statusCode}`)); return; }
      if (Number(response.headers['content-length']) > MAX_IMAGE) { response.destroy(); reject(new Error('Image exceeds 10 MB')); return; }
      const chunks = []; let size = 0;
      response.on('data', chunk => { size += chunk.length; if (size > MAX_IMAGE) response.destroy(new Error('Image exceeds 10 MB')); else chunks.push(chunk); });
      response.on('error', reject); response.on('end', () => resolve(Buffer.concat(chunks)));
    });
    // Literal IPs bypass Node lookup, so reject them before a socket connects.
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (require('node:net').isIP(host) && !publicAddress(host)) request.destroy(new Error('Local/private image addresses are not allowed'));
    const timer = setTimeout(() => request.destroy(new Error('Image download timed out')), Math.max(1, deadline - Date.now()));
    request.on('close', () => clearTimeout(timer)); request.on('error', reject);
  });
}
function imageExtension(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return '.png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return '.jpg';
  if (/^GIF8[79]a/.test(bytes.subarray(0, 6).toString())) return '.gif';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return '.webp';
  if (bytes.subarray(4, 12).toString().match(/^ftypavi[fs]$/)) return '.avif';
  if (bytes.subarray(0, 2).toString() === 'BM') return '.bmp';
  throw new Error('Unsupported image data (PNG, JPEG, GIF, WebP, AVIF or BMP required)');
}
function decodeDataUrl(src) {
  const match = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,([a-zA-Z0-9+/=\s]+)$/.exec(src);
  if (!match || match[1].length > MAX_IMAGE * 1.4) throw new Error('Unsupported or oversized image data');
  return Buffer.from(match[1], 'base64');
}
async function prepareAnswerAssets(payload, context) {
  const t = tFor(payload.locale); let markdown = String(payload.markdown || '');
  if (markdown.length > 2 * 1024 * 1024 || !Array.isArray(payload.images) || payload.images.length > 200) throw new Error(t('导入内容或图片过多，请分批导入。', 'Too much content or too many images. Import in smaller batches.'));
  const root = await fs.realpath(context.workspaceRoot);
  const documentPath = path.resolve(root, payload.currentRelPath || 'Imported.md');
  if (!within(root, documentPath)) throw new Error('Document is outside the workspace');
  // A new, exclusive directory prevents following pre-existing asset symlinks.
  const directory = await fs.mkdtemp(path.join(root, 'markvein-assets-'));
  const issues = [], cache = new Map(), failures = new Map(), deadline = Date.now() + 45000; let total = 0, written = 0;
  for (const image of payload.images) {
    if (!/^markvein-import:\/\/(?:turn-\d+\/)?image\/\d+$/.test(image.id) || !markdown.includes('(' + image.id + ')')) continue;
    let replacement = '';
    try {
      if (failures.has(image.src)) throw new Error(failures.get(image.src));
      if (cache.has(image.src)) replacement = cache.get(image.src);
      else {
        let bytes;
        if (/^data:/i.test(image.src)) bytes = decodeDataUrl(image.src);
        else if (/^https?:/i.test(image.src)) bytes = await downloadImage(image.src, 0, Math.min(deadline, Date.now() + 15000));
        else {
          const resource = await readExportAsset({ src: image.src, currentRelPath: payload.currentRelPath, locale: payload.locale }, context);
          if (!resource.ok) throw new Error(resource.error);
          bytes = decodeDataUrl(resource.dataUrl);
        }
        if (bytes.length > MAX_IMAGE || total + bytes.length > MAX_TOTAL) throw new Error('Image size limit exceeded (10 MB per image, 64 MB total)');
        const extension = imageExtension(bytes), name = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + extension;
        total += bytes.length;
        try { await fs.writeFile(path.join(directory, name), bytes, { flag: 'wx' }); written++; } catch (e) { if (e.code !== 'EEXIST') throw e; }
        replacement = path.relative(path.dirname(documentPath), path.join(directory, name)).split(path.sep).join('/'); cache.set(image.src, replacement);
      }
      markdown = markdown.split('(' + image.id + ')').join('(' + replacement + ')');
    } catch (error) {
      failures.set(image.src, error.message);
      const line = markdown.slice(0, markdown.indexOf(image.id)).split('\n').length;
      issues.push({ message: t('图片未能保存，已保留占位和来源。', 'Image could not be saved; a placeholder and source were kept.'), line, excerpt: `${image.alt || ''} · ${String(image.src).slice(0, 180)} · ${error.message}` });
      // Remove only the generated image marker. Preserve a useful source link
      // without leaving an invisible broken image or an active URL scheme.
      const source = /^https?:\/\//i.test(image.src) ? `[${t('原图链接', 'Original image')}](<${image.src.replace(/[<>\r\n]/g, '')}>)` : '';
      const marker = new RegExp(`!\\[(?:\\\\.|[^\\]])*\\]\\(${image.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'g');
      markdown = markdown.replace(marker, `[${t('图片待补充', 'Image to restore')}: ${String(image.alt || '').replace(/[\[\]<>\r\n]/g, '')}] ${source}`);
      markdown = markdown.split('(' + image.id + ')').join('');
    }
  }
  if (!written) await fs.rmdir(directory);
  return { ok: true, markdown, issues, workspaceRoot: root, savedImages: [...cache.values()] };
}
async function saveImportedAnswer({ title = 'Imported answer', markdown = '', expectedWorkspaceRoot }, workspaceRoot) {
  if (typeof markdown !== 'string' || !markdown.trim() || markdown.length > 2 * 1024 * 1024) throw new Error('Invalid Markdown content');
  const root = await fs.realpath(workspaceRoot);
  if (expectedWorkspaceRoot && root !== expectedWorkspaceRoot) throw new Error('The workspace changed after preparing images. Import the answer again in the intended workspace.');
  const stem = String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().replace(/[. ]+$/g, '').slice(0, 80) || 'Imported answer';
  const safe = /^(con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(stem) ? `_${stem}` : stem;
  for (let i = 0; i < 1000; i++) {
    const relPath = `${safe}${i ? ` (${i + 1})` : ''}.md`;
    try { await fs.writeFile(path.join(root, relPath), markdown, { flag: 'wx' }); return { ok: true, relPath }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('Could not choose a unique document name');
}
module.exports = { prepareAnswerAssets, saveImportedAnswer, publicAddress, imageExtension, downloadImage };
