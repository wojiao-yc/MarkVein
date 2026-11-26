const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
app.setPath('userData', path.join(os.tmpdir(), `markvein-rendering-tests-${process.pid}`));
app.disableHardwareAcceleration();
// Keep the test process alive until assertions determine its exit status.
app.on('window-all-closed', () => {});
let server;
const timeout = setTimeout(() => { console.error('Rendering suite timed out'); app.exit(1); }, 300000);
app.whenReady().then(async () => {
  process.chdir(path.resolve(__dirname, '../renderer-app'));
  const { createServer } = await import('vite');
  server = await createServer({
    root: path.resolve(__dirname, '../renderer-app'),
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
    plugins: [{
      name: 'rendering-test-images',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (!req.url.startsWith('/__rendering_test_image__')) return next();
          setTimeout(() => {
            res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
            res.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1500"><rect width="640" height="1500" fill="#ddd"/></svg>');
          }, 4000);
        });
      }
    }],
    logLevel: 'error'
  });
  await server.listen();
  const win = new BrowserWindow({
    width: 1100, height: 800, show: false,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, sandbox: true }
  });
  const errors = [];
  win.webContents.on('console-message', event => {
    if (event.level === 'error') errors.push(event.message);
    if (event.message.startsWith('[rendering-test]')) console.log(event.message);
  });
  let result = { results: [], failed: 0 };
  const interactionOnly = process.argv.includes('--interaction-only');
  if (!process.argv.includes('--app-only')) {
    await win.loadURL(`${server.resolvedUrls.local[0]}tests/rendering.html`);
    if (!process.argv.includes('--scrollbar-only') && !interactionOnly) {
      result = await win.webContents.executeJavaScript("import('/tests/rendering-suite.js').then(m => m.run())");
    }
    for (const mode of interactionOnly ? [] : ['preview', 'source', 'expanded']) {
      const dragResult = await require('./scrollbar-drag.cjs')(win, mode);
      result.results.push(dragResult);
      if (!dragResult.passed) result.failed++;
    }
    const interactions = await require('./interaction-drag.cjs')(win);
    result.results.push(...interactions);
    result.failed += interactions.filter(item => !item.passed).length;
  }
  if (!interactionOnly) {
  await win.loadURL(server.resolvedUrls.local[0]);
  const appResult = await win.webContents.executeJavaScript("import('/tests/app-layout.js').then(m => m.run())");
  result.results.push(appResult);
  if (!appResult.passed) result.failed++;
  const appDrag = await require('./scrollbar-drag.cjs')(win, 'app');
  result.results.push(appDrag);
  if (!appDrag.passed) result.failed++;
  }
  const artifactDir = path.resolve(__dirname, '../.rendering-test');
  await fs.mkdir(artifactDir, { recursive: true });
  await fs.writeFile(path.join(artifactDir, 'app.png'), (await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(artifactDir, 'results.json'), JSON.stringify({ ...result, errors }, null, 2));
  console.log(JSON.stringify({ ...result, errors }, null, 2));
  win.destroy();
  await server.close();
  clearTimeout(timeout);
  app.exit(result.failed || errors.length ? 1 : 0);
}).catch(async error => {
  console.error(error);
  if (server) await server.close();
  app.exit(1);
});
