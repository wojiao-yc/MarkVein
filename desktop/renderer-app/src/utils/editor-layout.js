// Keep the split tree separate from the flat view list. Splitting a pane must
// never reparent its CodeMirror DOM (and lose selection, history or scroll).
export const splitLeaf = (node, paneId, newPaneId, axis, id, before = false) => {
  if (node.paneId === paneId) return { id, axis, ratio: .5, first: before ? { paneId: newPaneId } : node, second: before ? node : { paneId: newPaneId } };
  return node.paneId ? node : { ...node, first: splitLeaf(node.first, paneId, newPaneId, axis, id, before), second: splitLeaf(node.second, paneId, newPaneId, axis, id, before) };
};
export const firstPaneId = node => node.paneId || firstPaneId(node.first);
export function paneDropZone(rect, x, y) {
  const horizontal = Math.min(100, rect.width * .25), vertical = Math.min(85, rect.height * .25);
  const edges = [ ['left', (x - rect.left) / horizontal], ['right', (rect.right - x) / horizontal], ['top', (y - rect.top) / vertical], ['bottom', (rect.bottom - y) / vertical] ];
  const nearest = edges.sort((a, b) => a[1] - b[1])[0];
  return nearest[1] <= 1 ? nearest[0] : 'center';
}
export const removeLeaf = (node, paneId) => {
  if (node.paneId) return node.paneId === paneId ? null : node;
  const first = removeLeaf(node.first, paneId), second = removeLeaf(node.second, paneId);
  return first && second ? { ...node, first, second } : first || second;
};
export const updateSplitRatio = (node, id, ratio) => node.paneId ? node : ({
  ...node, ratio: node.id === id ? Math.max(.05, Math.min(.95, ratio)) : node.ratio,
  first: updateSplitRatio(node.first, id, ratio), second: updateSplitRatio(node.second, id, ratio)
});
export function minimumLayoutSize(node) {
  if (node.paneId) return { width: 240, height: 160 };
  const a = minimumLayoutSize(node.first), b = minimumLayoutSize(node.second);
  return node.axis === 'x' ? { width: a.width + b.width + 6, height: Math.max(a.height, b.height) }
    : { width: Math.max(a.width, b.width), height: a.height + b.height + 6 };
}
export function measureLayout(node, width, height) {
  const panes = [], dividers = [];
  function visit(n, x, y, w, h) {
    if (n.paneId) { panes.push({ id: n.paneId, x, y, width: w, height: h }); return; }
    const horizontal = n.axis === 'x', size = (horizontal ? w : h) - 6;
    const minA = minimumLayoutSize(n.first)[horizontal ? 'width' : 'height'];
    const minB = minimumLayoutSize(n.second)[horizontal ? 'width' : 'height'];
    const first = Math.max(minA, Math.min(size - minB, size * n.ratio));
    dividers.push({ id: n.id, axis: n.axis, ratio: first / size, x: x + (horizontal ? first : 0), y: y + (horizontal ? 0 : first), width: horizontal ? 6 : w, height: horizontal ? h : 6, origin: horizontal ? x : y, size, minA, minB });
    visit(n.first, x, y, horizontal ? first : w, horizontal ? h : first);
    visit(n.second, x + (horizontal ? first + 6 : 0), y + (horizontal ? 0 : first + 6), horizontal ? size - first : w, horizontal ? h : size - first);
  }
  const min = minimumLayoutSize(node);
  visit(node, 0, 0, Math.max(width, min.width), Math.max(height, min.height));
  return { panes, dividers };
}
