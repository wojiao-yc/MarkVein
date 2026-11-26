import { WidgetType } from '@codemirror/view';
import { captureScrollAnchor, scrollEffectsForAnchor } from './scroll-anchor.js';

export const resizeWidget = (view, dom, resize) => {
  // If the viewport starts inside a not-yet-loaded image, CodeMirror anchors
  // that image's top. Preserve the content after it instead, so reading text
  // below the image is not pushed out of view when its intrinsic size arrives.
  const viewportTop = Math.max(0, view.scrollDOM.getBoundingClientRect().top);
  let anchor = null;
  if (dom.isConnected && dom.getBoundingClientRect().top < viewportTop) {
    const position = view.posAtDOM(dom);
    const next = Math.min(view.state.doc.length, view.lineBlockAt(position).to + 1);
    anchor = captureScrollAnchor(view, next);
  }
  resize();
  if (anchor) view.dispatch({ effects: scrollEffectsForAnchor(anchor) });
  view.requestMeasure();
};

const observers = new WeakMap();

// Observe only mounted widgets. Images, fonts, table cell editing and container
// resizing can all change height without a document transaction.
export class MeasuredBlockWidget extends WidgetType {
  observe(dom, view) {
    let previousWidth = -1;
    let previousHeight = -1;
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      if (width === previousWidth && height === previousHeight) return;
      previousWidth = width;
      previousHeight = height;
      view.requestMeasure();
    });
    observer.observe(dom);
    observers.set(dom, observer);
    return dom;
  }

  destroy(dom) {
    observers.get(dom)?.disconnect();
    observers.delete(dom);
    const img = dom.querySelector('img');
    if (img) img.onload = img.onerror = null;
  }
}

// A bounded cache reserves the intrinsic aspect ratio on remount. Never cache
// DOM nodes or pixel heights, which become stale after changing the editor width.
const imageDimensions = new Map();
export const imageDimensionsOf = src => imageDimensions.get(src);
export const rememberImageDimensions = (src, width, height) => {
  if (!(width > 0 && height > 0)) return;
  imageDimensions.delete(src);
  imageDimensions.set(src, { width, height });
  if (imageDimensions.size > 128) imageDimensions.delete(imageDimensions.keys().next().value);
};
