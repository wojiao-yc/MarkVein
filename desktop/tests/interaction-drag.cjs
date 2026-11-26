const assert = (ok, message) => { if (!ok) throw new Error(message); };
module.exports = async win => {
  const wc = win.webContents, results = [];
  wc.debugger.attach('1.3');
  const evaluate = code => wc.executeJavaScript(`import('/tests/scrollbar-fixture.js').then(m => ${code})`);
  const mouse = (type, x, y, down = true) => wc.debugger.sendCommand('Input.dispatchMouseEvent', {
    type, x: Math.round(x), y: Math.round(y), button: down ? 'left' : 'none',
    buttons: down && type !== 'mouseReleased' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1
  });
  const test = async (name, run) => {
    try { results.push({ name, passed: true, ...await run() }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
    console.log(`[rendering-test] ${results.at(-1).passed ? 'PASS' : 'FAIL'} ${name}`);
  };
  try {
    await test('thumb capture survives horizontal overflow and rapid edge reversal', async () => {
      const initial = await evaluate("m.prepare('preview')");
      let y = initial.thumb.y, x = initial.thumb.x;
      await mouse('mousePressed', x, y);
      try {
        y += 120;
        await mouse('mouseMoved', x, y);
        const before = await evaluate('m.settle()');
        const resized = await evaluate('m.horizontalOverflow(true)');
        assert(resized.clientHeight < before.clientHeight, 'horizontal scrollbar did not change the viewport height');
        assert(resized.dragging, 'layout measurement cancelled the held thumb');
        y += 35;
        await mouse('mouseMoved', x, y);
        const moved = await evaluate('m.settle()');
        assert(moved.scrollTop > resized.scrollTop, 'thumb is stuck after layout change');
        await evaluate('m.horizontalOverflow(false)');
        // No measurement or settling between the endpoint and reversal.
        const bottom = initial.bottom - initial.thumb.height / 2;
        await mouse('mouseMoved', x, bottom + 15);
        y = initial.top + initial.clientHeight * 0.55;
        await mouse('mouseMoved', x, y);
        const reversed = await evaluate('m.settle()');
        const fraction = reversed.scrollTop / (reversed.scrollHeight - reversed.clientHeight);
        assert(reversed.dragging && fraction > 0.3 && fraction < 0.75,
          `pending endpoint swallowed the reverse drag: ${fraction}`);
        return { heightChange: resized.clientHeight - before.clientHeight, reversedFraction: fraction };
      } finally {
        await mouse('mouseReleased', x, y);
        await evaluate('m.horizontalOverflow(false)');
      }
    });
    await test('table header has a row grip and participates in drag ordering', async () => {
      const original = await evaluate('m.prepareTable()');
      assert(original.rows.every(row => row.handle), 'first/header row has no row grip');
      await mouse('mouseMoved', original.rows[0].x, original.rows[0].handle.y, false);
      await evaluate('m.settle()');
      await new Promise(resolve => setTimeout(resolve, 180));
      const hovered = await evaluate('m.tableState()');
      assert(hovered.rows[0].handle.visible, `header grip remains invisible on hover: ${JSON.stringify(hovered.rows[0])}`);
      const drag = async (source, target, after = false) => {
        const state = await evaluate('m.tableState()'), grip = state.rows[source].handle;
        const y = after ? state.rows[target].bottom + 3 : state.rows[target].top - 3;
        await mouse('mousePressed', grip.x, grip.y);
        await mouse('mouseMoved', grip.x, y);
        await mouse('mouseReleased', grip.x, y);
        await evaluate('m.settle()');
        return evaluate('m.tableState()');
      };
      const promoted = await drag(2, 0);
      assert(promoted.model.headers[0] === 'Beta', 'body row cannot become first/header row');
      assert(promoted.model.rows[0][0] === '**Header**', 'old header content was lost');
      assert(JSON.stringify(promoted.model.alignments) === JSON.stringify(original.model.alignments), 'column alignment moved with rows');
      const undone = await evaluate("m.tableHistory('undo')");
      assert(undone.doc === original.doc, 'row reorder cannot be undone exactly');
      const redone = await evaluate("m.tableHistory('redo')");
      assert(redone.doc === promoted.doc, 'row reorder cannot be redone');
      const demoted = await drag(0, 3, true);
      assert(demoted.model.rows.at(-1)[0] === 'Beta', 'header row cannot move to the bottom');
      const bodyFirst = await drag(3, 1);
      assert(bodyFirst.model.rows[0][0] === 'Beta', 'row cannot become first body row');
      return { rowCount: original.rows.length };
    });
  } finally { wc.debugger.detach(); }
  return results;
};
