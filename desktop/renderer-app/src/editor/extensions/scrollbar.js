import { EditorView, ViewPlugin } from '@codemirror/view';

const clamp = (value, max) => Math.max(0, Math.min(max, value));
let nextScrollId = 0;

// Native thumb dragging and CM both write scrollTop when newly mounted blocks
// change the height map. Chromium can rebase/cancel a drag step on that write.
// Keep scrolling in CM's own scrollDOM, but own the thumb gesture: each pointer
// delta starts at the current, already compensated scroll position. Measuring
// content must never replay the last pointer position as another scroll command.
export const scrollbarExtension = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view;
    this.scroll = view.scrollDOM;
    if (!view.dom.closest('.yc-editor-shell.is-scrollable')) return;
    this.active = true;
    this.drag = null;
    this.track = document.createElement('div');
    this.track.className = 'cm-document-scrollbar';
    this.track.setAttribute('role', 'scrollbar');
    this.track.setAttribute('aria-label', view.state.phrase('Scroll document'));
    this.track.setAttribute('aria-orientation', 'vertical');
    this.track.setAttribute('aria-valuemin', '0');
    this.track.setAttribute('aria-valuemax', '100');
    if (!this.scroll.id) this.scroll.id = this.controlId = `yc-document-scroll-${++nextScrollId}`;
    this.track.setAttribute('aria-controls', this.scroll.id);
    this.track.tabIndex = 0;
    this.thumb = this.track.appendChild(document.createElement('div'));
    this.thumb.className = 'cm-document-scrollbar-thumb';
    view.dom.appendChild(this.track);
    this.scroll.classList.add('cm-stable-scroll');
    this.measure = {
      key: this,
      read: () => {
        const rect = this.scroll.getBoundingClientRect(), editor = view.dom.getBoundingClientRect();
        return { top: rect.top - editor.top, height: this.scroll.clientHeight,
          range: Math.max(0, this.scroll.scrollHeight - this.scroll.clientHeight) };
      },
      write: geometry => {
        if (!this.active) return;
        if (this.drag && (geometry.height !== this.geometry.height || geometry.top !== this.geometry.top)) {
          if (geometry.height <= 1) this.onEnd({});
          else {
            // A horizontal scrollbar or search panel can resize the viewport
            // during the gesture. Keep capture and rebase the grip in place.
            this.drag.height = Math.min(this.drag.height, geometry.height - 1);
            this.drag.travel = geometry.height - this.drag.height;
            this.drag.top = clamp(this.thumbTop + this.geometry.top - geometry.top, this.drag.travel);
            this.drag.startY = this.drag.y;
            this.drag.lastTop = this.drag.top;
          }
        }
        this.geometry = geometry;
        this.draw();
      }
    };
    this.onScroll = () => {
      this.draw();
      view.requestMeasure(this.measure);
    };
    this.onDown = event => {
      if (event.button !== 0 || !this.geometry?.range) return;
      event.preventDefault();
      if (event.target !== this.thumb) {
        const direction = event.clientY < this.thumb.getBoundingClientRect().top ? -1 : 1;
        this.scroll.scrollTop += direction * this.scroll.clientHeight * 0.9;
        return;
      }
      this.drag = {
        pointerId: event.pointerId, y: event.clientY, startY: event.clientY,
        top: this.thumbTop, height: this.thumbHeight,
        lastTop: this.thumbTop, edge: null,
        travel: this.geometry.height - this.thumbHeight
      };
      this.track.classList.add('is-dragging');
      this.track.setPointerCapture(event.pointerId);
    };
    this.onMove = event => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId) return;
      event.preventDefault();
      if (event.clientY === drag.y) return;
      if (this.edgePending) {
        // Finish an earlier endpoint request before applying a quick reversal;
        // otherwise that delayed request overwrites the newer pointer move.
        void view.documentTop;
        this.edgePending = false;
        if (this.drag !== drag) return;
      }
      drag.y = event.clientY;
      const top = clamp(drag.top + drag.y - drag.startY, drag.travel);
      const delta = top - drag.lastTop;
      drag.lastTop = top;
      if (!delta) return;
      // Pointer coordinates may round a fractional CSS track edge by a pixel.
      const edge = top <= 1 ? false : top >= drag.travel - 1 ? true : null;
      if (edge !== null) {
        if (edge !== drag.edge) this.scrollToEdge(edge);
      } else this.scroll.scrollTop += delta * this.geometry.range / drag.travel;
      drag.edge = edge;
      this.draw();
    };
    this.onEnd = event => {
      if (!this.drag || (event.pointerId != null && event.pointerId !== this.drag.pointerId)) return;
      const { pointerId } = this.drag;
      this.drag = null;
      this.track.classList.remove('is-dragging');
      if (this.track.hasPointerCapture(pointerId)) this.track.releasePointerCapture(pointerId);
      this.draw();
    };
    this.onKey = event => {
      const step = view.defaultLineHeight;
      const destinations = {
        ArrowUp: this.scroll.scrollTop - step, ArrowDown: this.scroll.scrollTop + step,
        PageUp: this.scroll.scrollTop - this.scroll.clientHeight * 0.9,
        PageDown: this.scroll.scrollTop + this.scroll.clientHeight * 0.9,
        Home: 0, End: this.scroll.scrollHeight
      };
      if (!(event.key in destinations)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Home' || event.key === 'End') this.scrollToEdge(event.key === 'End');
      else this.scroll.scrollTop = destinations[event.key];
    };
    this.onWheel = event => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? view.defaultLineHeight : event.deltaMode === 2 ? this.scroll.clientHeight : 1;
      this.scroll.scrollTop += event.deltaY * unit;
    };
    this.scroll.addEventListener('scroll', this.onScroll, { passive: true });
    this.track.addEventListener('pointerdown', this.onDown);
    this.track.addEventListener('pointermove', this.onMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.track.addEventListener(type, this.onEnd);
    this.track.addEventListener('keydown', this.onKey);
    this.track.addEventListener('wheel', this.onWheel, { passive: false });
    view.dom.ownerDocument.defaultView.addEventListener('blur', this.onEnd);
    this.observer = new ResizeObserver(() => view.requestMeasure(this.measure));
    this.observer.observe(this.scroll);
    view.requestMeasure(this.measure);
  }

  scrollToEdge(end) {
    // Resolve the endpoint after mounting it. A pixel maximum read before that
    // layout can leave a gap when Chromium clamps a shrinking height map.
    const padding = getComputedStyle(this.view.contentDOM);
    this.edgePending = true;
    this.view.dispatch({ effects: EditorView.scrollIntoView(end ? this.view.state.doc.length : 0, {
      y: end ? 'end' : 'start',
      // Cursor rectangles exclude line leading. Include a line to let the
      // browser clamp to the actual edge rather than stop a few pixels short.
      yMargin: (parseFloat(end ? padding.paddingBottom : padding.paddingTop) || 0) + this.view.defaultLineHeight
    }) });
  }

  draw() {
    if (!this.geometry) return;
    const { top, height, range } = this.geometry;
    this.track.hidden = range <= 1;
    this.track.style.top = `${top}px`;
    this.track.style.height = `${height}px`;
    this.thumbHeight = this.drag?.height ?? Math.min(height, Math.max(28, height * height / (height + range)));
    this.thumbTop = this.drag
      ? clamp(this.drag.top + this.drag.y - this.drag.startY, this.drag.travel)
      : (range ? clamp(this.scroll.scrollTop / range, 1) * (height - this.thumbHeight) : 0);
    this.thumb.style.height = `${this.thumbHeight}px`;
    this.thumb.style.transform = `translateY(${this.thumbTop}px)`;
    this.track.setAttribute('aria-valuenow', String(Math.round(range ? clamp(this.scroll.scrollTop / range, 1) * 100 : 0)));
  }

  update(update) {
    if (this.active && update.docChanged) this.onEnd({});
    if (this.active && update.geometryChanged) this.view.requestMeasure(this.measure);
  }

  destroy() {
    if (!this.active) return;
    this.onEnd({});
    this.active = false;
    this.observer.disconnect();
    this.scroll.removeEventListener('scroll', this.onScroll);
    this.view.dom.ownerDocument.defaultView.removeEventListener('blur', this.onEnd);
    this.scroll.classList.remove('cm-stable-scroll');
    if (this.controlId && this.scroll.id === this.controlId) this.scroll.removeAttribute('id');
    this.track.remove();
  }
});
