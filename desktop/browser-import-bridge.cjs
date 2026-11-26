const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const MAX_MESSAGE = 24 * 1024 * 1024;
const pipeName = () => process.platform === 'win32' ? `\\\\.\\pipe\\markvein-import-${createHash('sha256').update(os.userInfo().username).digest('hex').slice(0, 16)}` : path.join(os.tmpdir(), `markvein-import-${process.getuid()}.sock`);
function validateCapture(value) {
  if (value?.version !== 1 || value?.type !== 'capture') throw new Error('Unsupported capture format');
  const url = new URL(value.sourceUrl);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Unsupported source URL');
  if (!Array.isArray(value.turns) || !value.turns.length || value.turns.length > 100) throw new Error('Choose between 1 and 100 messages');
  let characters = 0;
  const turns = value.turns.map(turn => {
    const html = String(turn.html || ''), text = String(turn.text || ''); characters += html.length + text.length;
    if (!html.trim() && !text.trim()) throw new Error('A selected message has no readable content');
    return { role: turn.role === 'user' ? 'user' : 'assistant', html, text };
  });
  if (characters > 2 * 1024 * 1024) throw new Error('Conversation exceeds 2 MB; import fewer messages');
  const assets = Array.isArray(value.assets) ? value.assets.slice(0, 200).filter(asset => typeof asset.src === 'string' && typeof asset.dataUrl === 'string' && /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,/.test(asset.dataUrl)).map(asset => ({ src: asset.src.slice(0, 16000), dataUrl: asset.dataUrl })) : [];
  return { version: 1, sourceUrl: url.href, title: String(value.title || 'Imported conversation').slice(0, 120), turns, assets, captureWarnings: Array.isArray(value.captureWarnings) ? value.captureWarnings.slice(0, 30).map(item => String(item).slice(0, 250)) : [] };
}
function startCaptureServer(receive, address = pipeName()) {
  const server = net.createServer(socket => {
    let chunks = [], length = 0, handled = false;
    socket.setTimeout(15000, () => socket.destroy()); socket.on('error', () => {});
    socket.on('data', chunk => {
      if (handled) return;
      length += chunk.length;
      if (length > MAX_MESSAGE) { socket.end(JSON.stringify({ ok: false, error: 'Capture exceeds 24 MB' }) + '\n'); handled = true; return; }
      chunks.push(chunk);
      if (!chunk.includes(10)) return;
      handled = true;
      try { const result = receive(validateCapture(JSON.parse(Buffer.concat(chunks).toString('utf8').trim()))); socket.end(JSON.stringify({ ok: true, ...result }) + '\n'); }
      catch (error) { socket.end(JSON.stringify({ ok: false, error: error.message }) + '\n'); }
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(address, () => resolve(server)); });
}
async function registerNativeHost({ extensionId, app, directory }) {
  if (process.platform !== 'win32') throw new Error('Automatic host registration currently supports Windows');
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error('Paste the 32-letter extension ID from chrome://extensions or edge://extensions');
  const hostDirectory = path.join(app.getPath('userData'), 'browser-import'); await fs.mkdir(hostDirectory, { recursive: true });
  const hostScript = path.join(app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : directory, 'native-host.cjs'), launcher = path.join(hostDirectory, 'markvein-host.cmd');
  // Paths are emitted into a .cmd file. Reject cmd expansion/metacharacters
  // rather than trying to nest shell quoting around a user-controlled path.
  const paths = [process.execPath, hostScript, directory];
  if (paths.some(value => /[%!\r\n"&|<>^]/.test(value))) throw new Error('Install MarkVein in a path without shell metacharacters');
  const content = `@echo off\r\nchcp 65001 >nul\r\nsetlocal\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"${process.execPath}" "${hostScript}" "${app.isPackaged ? '' : directory}"\r\n`;
  await fs.writeFile(launcher, content, 'utf8');
  const manifest = path.join(hostDirectory, 'com.markvein.collect.json');
  await fs.writeFile(manifest, JSON.stringify({ name: 'com.markvein.collect', description: 'Collect selected answers into MarkVein', path: launcher, type: 'stdio', allowed_origins: [`chrome-extension://${extensionId}/`] }, null, 2));
  for (const browser of ['Google\\Chrome', 'Microsoft\\Edge', 'Chromium']) await new Promise((resolve, reject) => {
    execFile('reg.exe', ['add', `HKCU\\Software\\${browser}\\NativeMessagingHosts\\com.markvein.collect`, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { windowsHide: true }, error => error ? reject(error) : resolve());
  });
  return { ok: true };
}
module.exports = { MAX_MESSAGE, pipeName, validateCapture, startCaptureServer, registerNativeHost };
