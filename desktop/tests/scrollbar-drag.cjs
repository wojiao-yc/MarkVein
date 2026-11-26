const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

// Trusted Chromium input exercises dragging; .click() and scrollTop assignments
// alone miss interactions between thumb capture and virtual height corrections.
module.exports = async function run(win, mode = 'preview') {
  const name = `scrollbar drag: ${mode}`;
  const samples = [], wc = win.webContents;
  const evaluate = code => wc.executeJavaScript(`import('/tests/scrollbar-fixture.js').then(m => ${code})`);
  wc.debugger.attach('1.3');
  const mouse = (type, x, y) => wc.debugger.sendCommand('Input.dispatchMouseEvent', {
    type, x: Math.round(x), y: Math.round(y), button: 'left',
    buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1
  });
  let x = 0, y = 0, pressed = false;
  try {
    const initial = await evaluate(mode === 'app' ? 'm.attachApp()' : `m.prepare(${JSON.stringify(mode)})`);
    assert(initial.thumb, 'document scrollbar missing');
    assert(initial.nativeGutter < 1, `native vertical scrollbar still visible: ${initial.nativeGutter}px`);
    assert(initial.windowOverflow < 2, 'fixture must not scroll the whole window');
    x = initial.thumb.x;
    y = Math.round(initial.thumb.y);
    samples.push({ ...initial, y });
    await mouse('mousePressed', x, y);
    pressed = true;
    const fractions = mode === 'preview' ? [0.1, 0.12, 0.125, 0.5, 0.9, 1, 0.6, 0.59, 0.2, 0, 0.4] : [0.15, 0.5, 1, 0.6, 0, 0.4];
    for (const fraction of fractions) {
      y = Math.round(initial.top + initial.thumb.height / 2 + (initial.clientHeight - initial.thumb.height) * fraction);
      await mouse('mouseMoved', x, y);
      await sleep(80);
      const first = await evaluate('m.sample()');
      // Hold still through layout and send a zero-delta move, too.
      await evaluate('m.settle()');
      await mouse('mouseMoved', x, y);
      const after = await evaluate(`m.sample(${first.position})`);
      const previous = samples.at(-1);
      const direction = Math.sign(y - previous.y);
      const distance = after.scrollTop - previous.scrollTop;
      const drift = after.anchorTop - first.anchorTop;
      samples.push({ ...after, y, drift, distance });
      assert(direction * distance > 0, `drag reversed or lost a step at y=${y}: ${distance}px`);
      assert(Math.abs(drift) < 3, `held thumb shifted content ${drift}px`);
      assert(Math.abs(after.thumb.y - y) < 2, `thumb left pointer: ${after.thumb.y} vs ${y}`);
      assert(Math.abs(after.lineHeight - initial.lineHeight) < 0.05 && Math.abs(after.charWidth - initial.charWidth) < 0.02,
        'default font metrics changed with viewport content');
      assert(Math.abs(after.scrollHeight / initial.scrollHeight - 1) < 0.2, 'unseen document height was globally rescaled');
      if (fraction === 1) assert(after.scrollHeight - after.clientHeight - after.scrollTop < 2,
        `thumb cannot reach end: gap=${after.scrollHeight - after.clientHeight - after.scrollTop}px`);
      if (fraction === 0) assert(after.scrollTop < 2, 'drag cannot reach document start');
    }
    const before = await evaluate('m.sample()');
    await mouse('mouseReleased', x, y);
    pressed = false;
    await evaluate('m.settle()');
    const after = await evaluate(`m.sample(${before.position})`);
    assert(Math.abs(after.anchorTop - before.anchorTop) < 3, 'content jumped after thumb release');
    assert(Math.abs(after.thumb.y - before.thumb.y) < 2, `thumb jumped after release: ${after.thumb.y - before.thumb.y}px`);
    await wc.executeJavaScript("document.querySelector('.cm-document-scrollbar').focus({preventScroll: true})");
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
    const end = await evaluate('m.settle()');
    assert(end.scrollHeight - end.clientHeight - end.scrollTop < 2,
      `End key cannot reach document end: gap=${end.scrollHeight - end.clientHeight - end.scrollTop}px`);
    await mouse('mousePressed', x, end.top + 50);
    await mouse('mouseReleased', x, end.top + 50);
    const page = await evaluate('m.settle()');
    assert(page.scrollTop < end.scrollTop - end.clientHeight / 2, 'track click did not page upward');
    return { name, passed: true, samples, releaseDrift: after.anchorTop - before.anchorTop,
      releasedThumbDrift: after.thumb.y - samples.at(-1).thumb.y };
  } catch (error) {
    return { name, passed: false, error: error.stack || error.message, samples };
  } finally {
    if (pressed) await mouse('mouseReleased', x, y);
    wc.debugger.detach();
    console.log(`[rendering-test] FINISHED ${name}`);
  }
};
