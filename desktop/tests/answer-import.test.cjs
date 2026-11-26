const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { prepareAnswerAssets, saveImportedAnswer, publicAddress, downloadImage } = require('../answer-import.cjs');
const { validateCapture, startCaptureServer } = require('../browser-import-bridge.cjs');
const { nativeFrame, frameReader, sendToDesktop } = require('../native-host.cjs');
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const capture = { type: 'capture', version: 1, title: '回答 — 数学', sourceUrl: 'https://chatgpt.com/c/test', turns: [{ role: 'user', text: '请解释公式' }, { role: 'assistant', html: '<h1>公式</h1><p>$$x$$</p>' }] };
test('native framing handles fragmented Unicode, validates length and reports malformed JSON', () => {
  const frame = nativeFrame(capture), seen = [], errors = [];
  const read = frameReader(value => seen.push(value), error => errors.push(error));
  for (let i = 0; i < frame.length; i += 3) read(frame.subarray(i, i + 3));
  assert.deepEqual(seen, [capture]); assert.equal(errors.length, 0);
  const oversized = Buffer.alloc(4); oversized.writeUInt32LE(100 * 1024 * 1024); frameReader(() => assert.fail(), error => errors.push(error))(oversized);
  assert.equal(errors.length, 1);
  frameReader(() => assert.fail(), error => errors.push(error))(Buffer.from([2, 0, 0, 0, 120, 120])); assert.equal(errors.length, 2);
});
test('browser captures are bounded, typed and cannot supply executable URL schemes', () => {
  assert.equal(validateCapture(capture).turns.length, 2);
  for (const value of [{ ...capture, sourceUrl: 'file:///c:/secret' }, { ...capture, sourceUrl: 'https://user:pass@example.com' }, { ...capture, turns: [] }, { ...capture, turns: [{ text: 'x'.repeat(2 * 1024 * 1024 + 1) }] }, { ...capture, version: 2 }]) assert.throws(() => validateCapture(value));
});
test('native host and desktop server deliver multiple turns over the actual local pipe', async () => {
  const address = process.platform === 'win32' ? `\\\\.\\pipe\\markvein-test-${randomUUID()}` : path.join(os.tmpdir(), `markvein-${randomUUID()}.sock`), received = [];
  const server = await startCaptureServer(value => { received.push(value); return { queued: true }; }, address);
  try {
    assert.deepEqual(await sendToDesktop(capture, address), { ok: true, queued: true }); assert.equal(received[0].sourceUrl, capture.sourceUrl); assert.equal(received[0].turns[1].html, capture.turns[1].html);
    assert.equal((await sendToDesktop({ ...capture, sourceUrl: 'javascript:alert(1)' }, address)).ok, false);
    assert.equal(received.length, 1);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
test('images save alongside documents with relative paths, exact marker matching, deduplication and portable bytes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'markvein-answer-test-')); await fs.mkdir(path.join(root, 'notes'));
  const context = { workspaceRoot: root, appRoot: path.resolve(__dirname, '..') };
  try {
    const result = await prepareAnswerAssets({ markdown: '![one](markvein-import://image/1)\n![ten](markvein-import://image/10)', images: [{ id: 'markvein-import://image/1', src: pixel }, { id: 'markvein-import://image/10', src: pixel }], currentRelPath: 'notes/note.md' }, context);
    assert.equal(result.issues.length, 0); assert.ok(!result.markdown.includes('markvein-import:'));
    const paths = [...result.markdown.matchAll(/\]\((.+?)\)/g)].map(match => match[1]); assert.equal(paths[0], paths[1]); assert.ok(paths[0].startsWith('../markvein-assets-'));
    assert.equal((await fs.readFile(path.resolve(root, 'notes', paths[0]))).toString('base64'), pixel.split(',')[1]);
    const saved = await saveImportedAnswer({ title: '../CON:*?', markdown: '# Imported' }, root); assert.equal(path.dirname(saved.relPath), '.');
    const savedAgain = await saveImportedAnswer({ title: '../CON:*?', markdown: '# Other' }, root); assert.notEqual(saved.relPath, savedAgain.relPath); assert.equal(await fs.readFile(path.join(root, saved.relPath), 'utf8'), '# Imported');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
test('missing and active image resources become visible warnings without blocking the remaining content', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'markvein-answer-test-'));
  try {
    const result = await prepareAnswerAssets({ markdown: '# Keep\n\n![lost](markvein-import://image/1)\n\n$$x$$', images: [{ id: 'markvein-import://image/1', src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', alt: 'lost' }], locale: 'en-US' }, { workspaceRoot: root });
    assert.equal(result.issues.length, 1); assert.equal(result.issues[0].line, 3); assert.ok(result.markdown.includes('[Image to restore: lost]')); assert.ok(result.markdown.includes('$$x$$')); assert.equal((await fs.readdir(root)).length, 0);
    await assert.rejects(prepareAnswerAssets({ markdown: 'x', images: [], currentRelPath: '../outside.md' }, { workspaceRoot: root }));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
test('remote images cannot access loopback, private or credentialed endpoints', async () => {
  for (const ip of ['127.0.0.1', '192.168.1.1', '10.2.3.4', '169.254.169.254', '172.16.1.1', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fe80::1']) assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress('8.8.8.8'), true); assert.equal(publicAddress('2606:4700::1111'), true);
  await assert.rejects(downloadImage('http://127.0.0.1:1/private'));
  await assert.rejects(downloadImage('https://user:password@example.com/pixel.png'));
});
