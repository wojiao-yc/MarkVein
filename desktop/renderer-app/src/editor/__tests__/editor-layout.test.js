import test from 'node:test';
import assert from 'node:assert/strict';
import { splitLeaf, removeLeaf, measureLayout, minimumLayoutSize, updateSplitRatio, firstPaneId, paneDropZone } from '../../utils/editor-layout.js';
import { useEditorWorkspace } from '../../composables/useEditorWorkspace.js';

test('nested splits tile a canvas without overlapping panes or changing existing leaf IDs', () => {
  let tree = { paneId: 'a' };
  tree = splitLeaf(tree, 'a', 'b', 'y', 'top');
  tree = splitLeaf(tree, 'b', 'c', 'x', 'bottom');
  tree = splitLeaf(tree, 'c', 'd', 'y', 'right');
  const { panes, dividers } = measureLayout(tree, 1400, 900);
  assert.deepEqual(panes.map(p => p.id), ['a', 'b', 'c', 'd']);
  assert.equal(dividers.length, 3);
  for (const a of panes) {
    assert.ok(a.width >= 240 && a.height >= 160);
    for (const b of panes.filter(p => p.id !== a.id)) {
      assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
    }
  }
  assert.equal(panes.reduce((sum, p) => sum + p.width * p.height, 0) + dividers.reduce((sum, p) => sum + p.width * p.height, 0), 1400 * 900);
});

test('deep layouts retain minimum usable pane sizes in small windows and collapse empty branches', () => {
  let tree = { paneId: 'p0' };
  for (let i = 1; i <= 16; i++) tree = splitLeaf(tree, `p${i - 1}`, `p${i}`, i % 2 ? 'x' : 'y', `s${i}`);
  tree = updateSplitRatio(tree, 's1', 100);
  const size = minimumLayoutSize(tree), result = measureLayout(tree, 600, 400);
  assert.ok(size.width > 600 && size.height > 400);
  assert.ok(result.panes.every(p => p.width >= 240 && p.height >= 160));
  for (let i = 16; i > 0; i--) tree = removeLeaf(tree, `p${i}`);
  assert.deepEqual(tree, { paneId: 'p0' });
});

test('edge detection distinguishes center drops and left/top splits replace the chrome leaf correctly', () => {
  const rect = { left: 10, top: 30, right: 1010, bottom: 730, width: 1000, height: 700 };
  for (const [x, y, expected] of [[11, 300, 'left'], [1009, 300, 'right'], [500, 31, 'top'], [500, 729, 'bottom'], [500, 350, 'center']]) assert.equal(paneDropZone(rect, x, y), expected);
  let tree = splitLeaf({ paneId: 'a' }, 'a', 'b', 'x', 's1', true);
  assert.equal(firstPaneId(tree), 'b');
  tree = splitLeaf(tree, 'b', 'c', 'y', 's2', true);
  assert.equal(firstPaneId(tree), 'c');
  assert.equal(firstPaneId(removeLeaf(tree, 'c')), 'b');
});

test('moving a file tab preserves its unsaved session, merges duplicate views and collapses the source', () => {
  const w = useEditorWorkspace(), id = w.activePaneId.value;
  const doc = w.createDocument('a.md', 'Unsaved change');
  const tab = { id: 'file:a.md', kind: 'file', relPath: 'a.md' };
  w.activePane.value.tabs = [tab]; w.activePane.value.activeTabId = tab.id; w.activePane.value.document = doc;
  const second = w.split(id, 'x');
  w.moveTab(id, tab.id, second);
  assert.equal(w.panes.value.length, 1); assert.equal(w.activePane.value.tabs.length, 1);
  assert.equal(w.activeDocument.value, doc); assert.equal(doc.content, 'Unsaved change');
  w.moveTab(second, tab.id, second, 'top');
  assert.equal(w.panes.value.length, 2); assert.equal(w.activeDocument.value, doc);
  assert.equal(firstPaneId(w.tree.value), w.activePaneId.value);
});

test('new tabs restore as blank pages and generate unique IDs after reloading a nested workspace', async () => {
  const w = useEditorWorkspace(); w.newTab(); w.split(w.activePaneId.value, 'y'); w.newTab();
  const snapshot = JSON.parse(JSON.stringify(w.snapshot())), restored = useEditorWorkspace();
  assert.equal(await restored.restore(snapshot, async () => null, () => false), true);
  assert.equal(restored.panes.value.length, 2); assert.equal(restored.activeDocument.value.relPath, '');
  const ids = restored.panes.value.flatMap(p => p.tabs.map(t => t.id));
  assert.ok(!ids.includes(restored.newTab().id));
});
