import { EditorView } from '@codemirror/view';
import { StateEffect, StateField } from '@codemirror/state';

const retainAnchor = StateEffect.define();
const consumed = new WeakSet();
const anchorField = StateField.define({
  create: () => null,
  update: (value, transaction) => {
    const effect = transaction.effects.find(effect => effect.is(retainAnchor));
    if (effect) return effect.value;
    // Vue can refresh links or theme configuration before the next layout pass.
    // Keep the pending request until the scroll handler actually consumes it.
    if (!value || consumed.has(value) || transaction.scrollIntoView) return null;
    return transaction.docChanged
      ? { ...value, position: transaction.changes.mapPos(value.position) }
      : value;
  }
});

export const scrollAnchorExtensions = [
  anchorField,
  EditorView.scrollHandler.of((view, range) => {
    const anchor = view.state.field(anchorField);
    if (!anchor || consumed.has(anchor) || range.head !== anchor.position) return false;
    consumed.add(anchor);
    // Scroll the *block start*, not the caret. An expanded widget and its source
    // share a position, but the caret is below the widget and would move the page.
    const delta = view.documentTop + view.lineBlockAt(anchor.position).top - anchor.top;
    let scroller = view.scrollDOM;
    while (scroller) {
      if (/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    if (scroller) scroller.scrollTop += delta;
    else view.dom.ownerDocument.defaultView.scrollBy(0, delta);
    return true;
  })
];

// Editing owns .cm-scroller; presentation can scroll an ancestor instead.
// Capture the visible document position for both layouts.
export const captureScrollAnchor = (view, position = null) => {
  let top = 0;
  let bottom = view.dom.ownerDocument.defaultView.innerHeight;
  for (let parent = view.scrollDOM; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (!/(auto|scroll|hidden)/.test(style.overflowY)) continue;
    const rect = parent.getBoundingClientRect();
    top = Math.max(top, rect.top + parent.clientTop);
    bottom = Math.min(bottom, rect.top + parent.clientTop + parent.clientHeight);
  }
  if (bottom <= top) return null;
  const block = position == null
    ? view.lineBlockAtHeight(Math.max(0, top + 8 - view.documentTop))
    : view.lineBlockAt(position);
  return { position: block.from, top: view.documentTop + block.top };
};

export const scrollEffectsForAnchor = anchor => anchor
  ? [retainAnchor.of({ ...anchor }), EditorView.scrollIntoView(anchor.position, { y: 'start' })]
  : [];

export const viewportScrollEffect = (view, position = null) => scrollEffectsForAnchor(captureScrollAnchor(view, position));
