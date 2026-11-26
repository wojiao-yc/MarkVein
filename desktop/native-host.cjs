// Launched only by the browser's registered native-messaging host. Stdout must
// contain framed JSON only; never console.log from this process.
const net = require('node:net');
const { spawn } = require('node:child_process');
const { MAX_MESSAGE, pipeName } = require('./browser-import-bridge.cjs');
function nativeFrame(value) { const body = Buffer.from(JSON.stringify(value)); const header = Buffer.alloc(4); header.writeUInt32LE(body.length); return Buffer.concat([header, body]); }
function frameReader(onMessage, onError) {
  let buffer = Buffer.alloc(0), done = false;
  return chunk => {
    if (done) return;
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length < 4) return;
    const length = buffer.readUInt32LE(0);
    if (length < 2 || length > MAX_MESSAGE) { done = true; onError(new Error('Capture exceeds the native message limit')); return; }
    if (buffer.length < length + 4) return;
    done = true;
    try { onMessage(JSON.parse(buffer.subarray(4, length + 4).toString('utf8'))); } catch (error) { onError(error); }
  };
}
function sendToDesktop(value, address = pipeName()) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(address); let response = '';
    socket.setTimeout(15000, () => socket.destroy(new Error('MarkVein did not respond')));
    socket.on('connect', () => socket.write(JSON.stringify(value) + '\n'));
    socket.on('error', reject); socket.on('data', chunk => { response += chunk; if (response.length > 65536) socket.destroy(new Error('Invalid desktop response')); });
    socket.on('end', () => { try { resolve(JSON.parse(response.trim())); } catch { reject(new Error('Invalid desktop response')); } });
  });
}
if (require.main === module) {
  const finish = result => process.stdout.write(nativeFrame(result), () => process.exit(0));
  const timer = setTimeout(() => finish({ ok: false, error: 'Timed out waiting for a capture' }), 45000);
  process.stdin.on('data', frameReader(async value => {
    clearTimeout(timer);
    try {
      let result;
      try { result = await sendToDesktop(value); }
      catch (error) {
        if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error;
        const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
        const child = spawn(process.execPath, process.argv[2] ? [process.argv[2]] : [], { detached: true, stdio: 'ignore', windowsHide: true, env }); child.on('error', () => {}); child.unref();
        for (let i = 0; i < 40; i++) { await new Promise(resolve => setTimeout(resolve, 400)); try { result = await sendToDesktop(value); break; } catch (e) { if (!['ENOENT', 'ECONNREFUSED'].includes(e.code)) throw e; } }
        if (!result) throw new Error('Open MarkVein and try importing again');
      }
      finish(result);
    } catch (error) { finish({ ok: false, error: error.message }); }
  }, error => finish({ ok: false, error: error.message })));
}
module.exports = { nativeFrame, frameReader, sendToDesktop };
