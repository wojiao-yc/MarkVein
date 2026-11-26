<template>
  <div ref="host" class="editor-workspace" :class="{ 'has-splits': panes.length > 1, 'is-resizing': dragging }" :style="{ '--pane-header-height': `${PANE_HEADER_HEIGHT}px` }" @scroll.passive="measureChrome">
    <div class="editor-workspace-canvas" :style="{ minWidth: `${minimum.width}px`, minHeight: `${minimum.height}px` }">
      <section v-for="pane in panes" :key="pane.id" class="editor-workspace-pane" :class="{ 'is-active': activePaneId === pane.id }"
        :data-pane-id="pane.id" :style="rectStyle(rects.get(pane.id))" :aria-label="localeText('编辑分屏', 'Editor pane')"
        @pointerdown.capture="$emit('activate', pane.id)" @focusin.capture="$emit('activate', pane.id)">
        <Teleport :to="chromeHost || 'body'" :disabled="!isChromePane(pane.id)">
        <header class="editor-pane-header" :class="{ 'is-chrome': isChromePane(pane.id) }" :data-tab-header="pane.id" :style="chromeHeaderStyle(pane.id)"
          @pointerdown.capture="$emit('activate', pane.id)" @focusin.capture="$emit('activate', pane.id)">
          <EditorTabBar :pane="pane" :chrome="isChromePane(pane.id)" :locale-text="localeText" :tab-label="tabLabel" :dragging-tab="draggingTab" :drop-target="dropTarget"
            @select-tab="(...args) => $emit('select-tab', ...args)" @close-tab="(...args) => $emit('close-tab', ...args)" @new-tab="$emit('new-tab', $event)"
            @tab-menu="$emit('tab-menu', $event)" @tab-drag-start="$emit('tab-drag-start', $event)" @tab-drag-over="$emit('tab-drag-over', $event)" @tab-drop="$emit('tab-drop', $event)" @tab-drag-end="$emit('tab-drag-end')"/>
          <div v-if="isChromePane(pane.id)" class="editor-chrome-drag-fill" @mousedown="$emit('chrome-drag', $event)"></div>
        </header>
        </Teleport>
        <div class="editor-pane-content" @dragover.capture="paneDragOver($event, pane)" @drop.capture="paneDrop($event, pane)" @dragleave="paneDragLeave($event)">
          <slot :pane="pane" />
          <div v-if="draggingTab && dropPreview?.paneId === pane.id" class="editor-drop-preview" :class="`drop-${dropPreview.zone}`" aria-hidden="true"></div>
        </div>
      </section>
      <svg v-if="paneHeaderSeams" class="editor-workspace-seams" aria-hidden="true" :stroke-width="paneHeaderSeams.strokeWidth"><path :d="paneHeaderSeams.path"/></svg>
      <div v-for="divider in layout.dividers" :key="divider.id" class="editor-pane-divider" :class="[`axis-${divider.axis}`, { 'is-dragging': draggingDivider === divider.id }]" :style="dividerStyle(divider)"
        role="separator" tabindex="0" :aria-orientation="divider.axis === 'x' ? 'vertical' : 'horizontal'"
        :aria-label="localeText('拖动调整分屏，双击均分', 'Resize panes; double-click to balance')" :aria-valuenow="Math.round(divider.ratio * 100)" :aria-valuemin="5" :aria-valuemax="95"
        @pointerdown="startDrag($event, divider)" @keydown="resizeKey($event, divider)" @dblclick="$emit('resize', divider.id, .5)"></div>
    </div>
    <Teleport v-if="chromeHost && chromeSeams" :to="chromeHost.parentElement">
      <svg class="editor-chrome-seams" aria-hidden="true" :stroke-width="chromeSeams.strokeWidth"><path :d="chromeSeams.path"/></svg>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import EditorTabBar from './EditorTabBar.vue';
import { minimumLayoutSize, measureLayout, paneDropZone } from '../utils/editor-layout.js';
const props = defineProps({ panes: Array, tree: Object, activePaneId: String, localeText: Function, tabLabel: Function, chromeHost: Object, draggingTab: Object, dropTarget: Object });
const emit = defineEmits(['activate', 'split', 'close', 'resize', 'select-tab', 'close-tab', 'resize-start', 'resize-end', 'new-tab', 'tab-menu', 'tab-drag-start', 'tab-drag-over', 'tab-drop', 'tab-drag-end', 'pane-drop', 'chrome-drag']);
const dropPreview = ref(null);
const PANE_HEADER_HEIGHT = 37;
watch(() => props.draggingTab, value => { if (!value) dropPreview.value = null; });
function paneDragOver(event, pane) {
  if (!props.draggingTab) return;
  event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move';
  const zone = paneDropZone(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
  dropPreview.value = { paneId: pane.id, zone };
}
function paneDrop(event, pane) {
  if (!props.draggingTab) return;
  event.preventDefault(); event.stopPropagation();
  emit('pane-drop', { paneId: pane.id, zone: paneDropZone(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY) });
  dropPreview.value = null;
}
function paneDragLeave(event) { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) dropPreview.value = null; }
const host = ref(null), width = ref(1), height = ref(1), dragging = ref(false);
const draggingDivider = ref(null);
const minimum = computed(() => minimumLayoutSize(props.tree));
const layout = computed(() => measureLayout(props.tree, width.value, height.value));
const rects = computed(() => new Map(layout.value.panes.map(p => [p.id, p])));
const rectStyle = rect => rect ? { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` } : {};
function dividerStyle(divider) {
  const horizontal = divider.axis === 'y', start = horizontal ? divider.x : divider.y;
  const end = start + (horizontal ? divider.width : divider.height);
  const total = horizontal ? Math.max(width.value, minimum.value.width) : Math.max(height.value, minimum.value.height);
  return { ...rectStyle(divider), '--join-start': start > .1 ? '3px' : '0px', '--join-end': end < total - .1 ? '3px' : '0px' };
}
const chromeGeometry = shallowRef(null);
const isChromePane = id => !!props.chromeHost && rects.value.get(id)?.y === 0;
function measureChrome() {
  if (!host.value || !props.chromeHost) return;
  const viewport = host.value.getBoundingClientRect(), chrome = props.chromeHost.getBoundingClientRect();
  const frame = props.chromeHost.parentElement.getBoundingClientRect(), scale = window.devicePixelRatio || 1;
  // Keep the last usable geometry while the maximized terminal hides editors.
  if (!viewport.width || !viewport.height || !chrome.width) return;
  chromeGeometry.value = {
    origin: viewport.left - chrome.left - host.value.scrollLeft,
    left: Math.max(0, viewport.left - chrome.left),
    right: Math.min(chrome.width, viewport.left + host.value.clientWidth - chrome.left),
    dockLeft: chrome.left, frameOffset: chrome.left - frame.left, frameWidth: frame.width, scale,
    canvasTop: viewport.top - host.value.scrollTop,
    baseline: (Math.floor(frame.bottom * scale) - .5) / scale - frame.top
  };
}
const chromeRanges = computed(() => {
  const geometry = chromeGeometry.value, ranges = new Map();
  if (!geometry) return ranges;
  const snap = x => Math.round((geometry.dockLeft + x) * geometry.scale) / geometry.scale - geometry.dockLeft;
  for (const pane of layout.value.panes.filter(p => p.y === 0)) {
    const left = snap(Math.max(geometry.left, geometry.origin + pane.x));
    const right = snap(Math.min(geometry.right, geometry.origin + pane.x + pane.width));
    ranges.set(pane.id, { left, right });
  }
  return ranges;
});
const chromeSeams = computed(() => {
  const geometry = chromeGeometry.value;
  if (!geometry) return null;
  // Connect only uncovered spans. A full-width rule behind the selected-tab
  // contours would bring back the short lines underneath their rounded feet.
  let cursor = 0, path = '';
  for (const { left, right } of [...chromeRanges.value.values()].filter(r => r.right > r.left).sort((a, b) => a.left - b.left)) {
    const start = left + geometry.frameOffset;
    if (start > cursor) path += `M${cursor} ${geometry.baseline}H${start}`;
    cursor = right + geometry.frameOffset;
  }
  if (cursor < geometry.frameWidth) path += `M${cursor} ${geometry.baseline}H${geometry.frameWidth}`;
  return { path, strokeWidth: 1 / geometry.scale };
});
const paneHeaderSeams = computed(() => {
  const geometry = chromeGeometry.value;
  if (!geometry) return null;
  const canvasWidth = Math.max(width.value, minimum.value.width);
  let path = '';
  for (const pane of layout.value.panes.filter(p => !isChromePane(p.id))) {
    const y = (Math.floor((geometry.canvasTop + pane.y + PANE_HEADER_HEIGHT) * geometry.scale) - .5) / geometry.scale - geometry.canvasTop;
    // Local tab baselines meet the center of adjacent six-pixel resize grips.
    // Draw outside the pane, whose overflow clip intentionally contains editors.
    if (pane.x > 0) path += `M${pane.x - 3} ${y}H${pane.x}`;
    if (pane.x + pane.width < canvasWidth) path += `M${pane.x + pane.width} ${y}h3`;
  }
  return { path, strokeWidth: 1 / geometry.scale };
});
function chromeHeaderStyle(id) {
  if (!isChromePane(id)) return undefined;
  const range = chromeRanges.value.get(id);
  if (!range) return { visibility: 'hidden' };
  const { left, right } = range;
  return { left: `${left}px`, width: `${Math.max(0, right - left)}px`, display: right > left ? undefined : 'none' };
}
let observer, cleanupDrag, measureFrame = 0;
function startDrag(event, divider) {
  if (event.button !== 0) return;
  event.preventDefault(); cleanupDrag?.(); dragging.value = true; draggingDivider.value = divider.id; emit('resize-start');
  const element = event.currentTarget, start = divider.axis === 'x' ? event.clientX : event.clientY;
  const move = e => {
    if (e.pointerId !== event.pointerId) return;
    const delta = (divider.axis === 'x' ? e.clientX : e.clientY) - start;
    const first = Math.max(divider.minA, Math.min(divider.size - divider.minB, divider.ratio * divider.size + delta));
    emit('resize', divider.id, first / divider.size);
  };
  cleanupDrag = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end); element.removeEventListener('lostpointercapture', end);
    window.removeEventListener('blur', end); dragging.value = false; draggingDivider.value = null; cleanupDrag = null; emit('resize-end');
  };
  const end = () => cleanupDrag?.();
  try { element.setPointerCapture(event.pointerId); } catch { /* Window listeners also support hosts without pointer capture. */ }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end); element.addEventListener('lostpointercapture', end); window.addEventListener('blur', end);
}
function resizeKey(event, divider) {
  const keys = divider.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  if (event.key === 'Enter' || event.key === 'Home') { event.preventDefault(); emit('resize', divider.id, .5); }
  else if (keys.includes(event.key)) { event.preventDefault(); emit('resize', divider.id, divider.ratio + (event.key === keys[0] ? -1 : 1) * (event.shiftKey ? .1 : .02)); }
}
onMounted(() => {
  // Updating the pane geometry also resizes CodeMirror's observed widgets.
  // Leave the ResizeObserver delivery cycle before writing reactive geometry.
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(() => {
      if (host.value.clientWidth && host.value.clientHeight) {
        width.value = host.value.clientWidth; height.value = host.value.clientHeight;
        measureChrome();
      }
    });
  });
  observer.observe(host.value);
  if (props.chromeHost) observer.observe(props.chromeHost);
  window.addEventListener('resize', measureChrome);
  measureChrome();
});
watch(() => props.chromeHost, async (element, previous) => {
  if (previous) observer?.unobserve(previous);
  if (element) observer?.observe(element);
  await nextTick(); measureChrome();
});
onBeforeUnmount(() => { cleanupDrag?.(); observer?.disconnect(); cancelAnimationFrame(measureFrame); window.removeEventListener('resize', measureChrome); });
</script>

<style>
.editor-workspace{position:relative;flex:1;min-width:0;min-height:0;height:100%;overflow:auto;scrollbar-gutter:auto}
.editor-workspace-canvas{position:relative;width:100%;height:100%;background:var(--yc-bg-app)}
.editor-workspace-pane{position:absolute;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:var(--yc-bg-app)}
.editor-pane-content{position:relative;flex:1;min-height:0;min-width:0;overflow:hidden}
.editor-pane-header{position:relative;display:flex;align-items:flex-end;height:var(--pane-header-height,37px);flex-shrink:0;gap:4px;padding:0 6px;background:var(--yc-bg-panel-muted)}
.editor-pane-header .editor-tabs-bar{flex:1;padding:0}
.editor-pane-header.is-chrome{position:absolute;top:0;height:100%;min-width:0;padding:0;background:transparent;z-index:1;-webkit-app-region:drag}
.editor-pane-header.is-chrome .editor-tabs-bar{flex:0 1 auto}
.editor-pane-header.is-chrome .editor-chrome-drag-fill{min-width:8px}
.editor-chrome-seams{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;fill:none;stroke:var(--yc-border-contrast);stroke-linecap:butt}
.editor-workspace-seams{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none;fill:none;stroke:var(--yc-border-contrast);stroke-linecap:butt}
.editor-drop-preview{position:absolute;inset:5px;z-index:8;pointer-events:none;border:2px solid var(--yc-accent);border-radius:8px;background:color-mix(in srgb,var(--yc-accent) 14%,transparent)}
.editor-drop-preview.drop-left{right:50%}.editor-drop-preview.drop-right{left:50%}.editor-drop-preview.drop-top{bottom:50%}.editor-drop-preview.drop-bottom{top:50%}
.editor-pane-divider{position:absolute;z-index:5;touch-action:none;outline:none;background:transparent}
.editor-pane-divider::after{content:'';position:absolute;pointer-events:none;background:var(--yc-layout-divider);transition:background .12s}
.editor-pane-divider.axis-x{cursor:col-resize}.editor-pane-divider.axis-y{cursor:row-resize}
.editor-pane-divider.axis-x::after{top:calc(-1 * var(--join-start));bottom:calc(-1 * var(--join-end));left:2.5px;width:1px}
.editor-pane-divider.axis-y::after{left:calc(-1 * var(--join-start));right:calc(-1 * var(--join-end));top:2.5px;height:1px}
.editor-pane-divider:hover::after,.editor-pane-divider:focus-visible::after,.editor-pane-divider.is-dragging::after{background:var(--yc-accent)}
.editor-pane-divider.axis-x:is(:hover,:focus-visible,.is-dragging)::after{left:2px;width:2px}
.editor-pane-divider.axis-y:is(:hover,:focus-visible,.is-dragging)::after{top:2px;height:2px}
.editor-workspace.is-resizing{user-select:none}.editor-workspace.is-resizing .editor-pane-content{pointer-events:none}
.editor-pane-writing{height:100%;padding:32px clamp(12px,3vw,40px);box-sizing:border-box;min-height:0}
.has-splits .editor-pane-writing{padding:12px 10px}
.editor-new-tab-page{height:100%;position:relative;display:flex;align-items:center;justify-content:center;color:var(--yc-text-primary);font-family:var(--yc-font-ui)}
.editor-new-tab-page-title{position:absolute;top:15px;left:20px;right:20px;text-align:center;font-size:12px;color:var(--yc-text-muted)}
.editor-new-tab-page-actions{display:flex;flex-direction:column;gap:12px;align-items:center;padding:44px 16px 20px}
.editor-new-tab-page-actions button{border:0;border-radius:6px;background:transparent;color:var(--yc-accent);padding:6px 12px;font:inherit;font-size:14px}
.editor-new-tab-page-actions button:hover{background:var(--yc-accent-soft);text-decoration:underline;text-underline-offset:3px}
.editor-new-tab-page-actions kbd{font:inherit;opacity:.8;margin-left:8px}
</style>
