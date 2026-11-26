<template>
  <div ref="root" class="editor-tabs-bar app-chrome-no-drag" :class="{ 'is-chrome': chrome }" @dragover="barDragOver" @drop.stop.prevent="$emit('tab-drop', { event: $event, paneId: pane.id })">
    <div ref="strip" class="editor-browser-tabs" role="tablist" :aria-label="localeText('文档标签页', 'Document tabs')" @wheel="scrollTabs" @scroll="updateOutline">
      <div v-for="tab in pane.tabs" :key="tab.id" class="editor-browser-tab" :class="{
        'is-selected': pane.activeTabId === tab.id,
        'is-drop-before': dropTarget?.paneId === pane.id && dropTarget.tabId === tab.id && dropTarget.side === 'before',
        'is-drop-after': dropTarget?.paneId === pane.id && dropTarget.tabId === tab.id && dropTarget.side === 'after'
      }" draggable="true" :data-tab-id="tab.id" :data-tab-pane="pane.id"
        @dragstart="$emit('tab-drag-start', { event: $event, paneId: pane.id, tabId: tab.id })" @dragend="$emit('tab-drag-end')"
        @dragover.stop="$emit('tab-drag-over', { event: $event, paneId: pane.id, tabId: tab.id })"
        @drop.stop.prevent="$emit('tab-drop', { event: $event, paneId: pane.id, tabId: tab.id })"
        @contextmenu.stop.prevent="$emit('tab-menu', { event: $event, paneId: pane.id, tabId: tab.id })" @auxclick.middle.prevent="$emit('close-tab', pane.id, tab.id)">
        <button class="editor-browser-tab-label" role="tab" :aria-selected="pane.activeTabId === tab.id" :tabindex="pane.activeTabId === tab.id ? 0 : -1" :title="tab.relPath || tabLabel(tab)"
          @click="$emit('select-tab', pane.id, tab.id)" @keydown="tabKey($event, tab)">
          <AppIcon v-if="tab.kind !== 'new'" :name="tab.kind === 'graph' ? 'graph' : 'file'"/>
          <span>{{ tabLabel(tab) }}</span>
        </button>
        <button class="editor-browser-tab-close" :aria-label="localeText('关闭标签页', 'Close tab')" :title="localeText('关闭标签页', 'Close tab')" @pointerdown.stop @click.stop="$emit('close-tab', pane.id, tab.id)"><AppIcon name="close"/></button>
        <span class="editor-tab-insertion-marker" aria-hidden="true"></span>
      </div>
    </div>
    <button class="editor-new-tab" :title="localeText('新标签页 (Ctrl+T)', 'New tab (Ctrl+T)')" :aria-label="localeText('新标签页', 'New tab')" @click="$emit('new-tab', pane.id)"><AppIcon name="add"/></button>
    <Teleport v-if="outlineHost && outline" :to="outlineHost">
      <svg class="editor-tabs-outline" aria-hidden="true" :stroke-width="outline.strokeWidth">
        <defs><clipPath :id="clipId"><rect :x="outline.clipLeft" y="0" :width="outline.clipWidth" height="100%"/></clipPath></defs>
        <path class="editor-tabs-contour" :d="outline.path" :clip-path="outline.clipped ? `url(#${clipId})` : undefined"/>
        <path v-if="outline.outside" class="editor-tabs-outside-rule" :d="outline.outside"/>
      </svg>
    </Teleport>
  </div>
</template>
<script setup>
import { ref, shallowRef, nextTick, watch, onMounted, onBeforeUnmount } from 'vue';
import AppIcon from './AppIcon.vue';
const props = defineProps({ pane: Object, localeText: Function, tabLabel: Function, chrome: Boolean, dropTarget: Object, draggingTab: Object });
const emit = defineEmits(['select-tab', 'close-tab', 'new-tab', 'tab-menu', 'tab-drag-start', 'tab-drag-over', 'tab-drop', 'tab-drag-end']);
const root = ref(null), strip = ref(null);
const outlineHost = shallowRef(null), outline = shallowRef(null);
const clipId = `editor-tabs-clip-${props.chrome ? 'chrome' : 'pane'}-${props.pane.id}`;
let resizeObserver, revealFrame = 0;
function updateOutline() {
  const header = outlineHost.value;
  if (!header || !strip.value) return;
  const bounds = header.getBoundingClientRect(), viewport = strip.value.getBoundingClientRect();
  const selected = strip.value?.querySelector('.is-selected');
  const scale = window.devicePixelRatio || 1, strokeWidth = 1 / scale;
  // Draw the rule and all four corners in one coordinate system, with a
  // one-device-pixel stroke. CSS borders and separate SVG shoulders rasterize
  // differently at fractional Windows scales, leaving visible joins.
  const bottom = (Math.floor(bounds.bottom * scale) - .5) / scale - bounds.top;
  const clipLeft = Math.max(0, Math.ceil(viewport.left * scale) / scale - bounds.left);
  const clipRight = Math.min(bounds.width, Math.floor(viewport.right * scale) / scale - bounds.left);
  const next = { strokeWidth, clipLeft, clipWidth: Math.max(0, clipRight - clipLeft), clipped: false, outside: '', path: `M0 ${bottom}H${bounds.width}` };
  if (selected) {
    const tab = selected.getBoundingClientRect();
    const left = (Math.round(tab.left * scale) + .5) / scale - bounds.left;
    const right = (Math.round(tab.right * scale) - .5) / scale - bounds.left;
    const top = (Math.ceil(tab.top * scale) + .5) / scale - bounds.top;
    const radius = 9, shoulder = 10;
    if (right + shoulder > clipLeft && left - shoulder < clipRight) {
      next.clipped = left - shoulder < clipLeft || right + shoulder > clipRight;
      const start = next.clipped ? Math.min(clipLeft, left - shoulder) : 0;
      const end = next.clipped ? Math.max(clipRight, right + shoulder) : bounds.width;
      // Circular arcs meet both adjoining straight segments tangentially.
      next.path = `M${start} ${bottom}H${left - shoulder}A${shoulder} ${shoulder} 0 0 0 ${left} ${bottom - shoulder}`
        + `V${top + radius}A${radius} ${radius} 0 0 1 ${left + radius} ${top}`
        + `H${right - radius}A${radius} ${radius} 0 0 1 ${right} ${top + radius}`
        + `V${bottom - shoulder}A${shoulder} ${shoulder} 0 0 0 ${right + shoulder} ${bottom}H${end}`;
      // Only a partially scrolled-off tab needs clipping. Keep its contour
      // inside the tab viewport while the rest of the header stays straight.
      if (next.clipped) next.outside = `M0 ${bottom}H${clipLeft}M${clipRight} ${bottom}H${bounds.width}`;
    }
  }
  outline.value = next;
}
function revealSelectedTab() {
  const scroller = strip.value, selected = scroller?.querySelector('.is-selected');
  if (!selected) { updateOutline(); return; }
  const bounds = scroller.getBoundingClientRect(), tab = selected.getBoundingClientRect();
  // Move only this tab strip. scrollIntoView can also scroll the pane and the
  // outer workspace, causing jumps when switching tabs in nested splits.
  const start = tab.left - bounds.left - 10, end = tab.right - bounds.right + 10;
  if (start < 0) scroller.scrollLeft += start;
  else if (end > 0) scroller.scrollLeft += end;
  updateOutline();
}
watch(() => [props.pane.activeTabId, ...props.pane.tabs.map(props.tabLabel)], async () => { await nextTick(); revealSelectedTab(); });
function scrollTabs(event) {
  const scroller = strip.value;
  if (event.ctrlKey || !scroller || scroller.scrollWidth <= scroller.clientWidth) return;
  event.preventDefault(); event.stopPropagation();
  const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scroller.clientWidth : 1;
  scroller.scrollLeft += (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * scale;
  updateOutline();
}
onMounted(() => {
  outlineHost.value = root.value.closest('.app-chrome-bar, .editor-pane-header');
  revealSelectedTab();
  resizeObserver = new ResizeObserver(() => { cancelAnimationFrame(revealFrame); revealFrame = requestAnimationFrame(revealSelectedTab); });
  resizeObserver.observe(strip.value);
  resizeObserver.observe(root.value.parentElement);
  window.addEventListener('resize', updateOutline);
});
onBeforeUnmount(() => { resizeObserver?.disconnect(); cancelAnimationFrame(revealFrame); window.removeEventListener('resize', updateOutline); });
function barDragOver(event) { if (props.draggingTab) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } }
function tabKey(event, tab) {
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect();
    emit('tab-menu', { paneId: props.pane.id, tabId: tab.id, event: { clientX: rect.left, clientY: rect.bottom } }); return;
  }
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault(); const tabs = props.pane.tabs, index = tabs.findIndex(t => t.id === tab.id);
  const next = tabs[(index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length];
  emit('select-tab', props.pane.id, next.id);
  nextTick(() => root.value?.querySelector('.is-selected .editor-browser-tab-label')?.focus({ preventScroll: true }));
}
</script>
<style>
.editor-tabs-bar.app-chrome-no-drag{--editor-tab-height:32px;display:flex;align-items:flex-end;gap:4px;min-width:0;max-width:100%;height:100%;padding:0 6px;flex:0 1 auto;font-family:var(--yc-font-ui);z-index:auto}
.editor-tabs-bar.is-chrome{--editor-tab-height:34px;padding-left:0}
.editor-browser-tabs{display:flex;align-items:flex-end;gap:3px;min-width:0;overflow-x:auto;overflow-y:hidden;height:100%;padding:0 10px;overscroll-behavior-x:contain}
/* Override the global #app * scrollbar skin, including Chromium's native
   scrollbar buttons. Overflow still works with a wheel, trackpad and keys. */
#app .editor-browser-tabs{scrollbar-width:none;scrollbar-gutter:auto}
#app .editor-browser-tabs::-webkit-scrollbar{display:none;width:0;height:0}
.editor-browser-tab{position:relative;display:flex;align-items:center;min-width:70px;max-width:220px;height:var(--editor-tab-height);flex-shrink:0;border:1px solid transparent;border-bottom:0;border-radius:9px 9px 0 0;color:var(--yc-text-muted);background:transparent}
.editor-browser-tab.is-selected{z-index:2;color:var(--yc-text-primary)}
/* The shared contour covers neighboring hover fills; selected tab controls
   stay above it. No transparent layer is used to hide a second border. */
.editor-tabs-outline{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;overflow:hidden;stroke:var(--yc-border-contrast);stroke-linecap:butt;stroke-linejoin:round}
.editor-tabs-contour{fill:var(--yc-bg-app)}
.editor-tabs-outside-rule{fill:none}
.editor-browser-tab:hover:not(.is-selected){background:var(--yc-bg-hover);color:var(--yc-text-primary)}
.editor-browser-tab-label{display:flex;align-items:center;gap:7px;min-width:0;max-width:185px;border:0;background:transparent;color:inherit;padding:6px 8px 6px 11px;font:inherit;font-size:12px;cursor:default}
.editor-browser-tab-label span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.editor-browser-tab-label svg{width:14px;height:14px;flex-shrink:0}
.editor-browser-tab-close,.editor-new-tab{display:grid;place-items:center;border:0;background:transparent;color:inherit;padding:0;flex-shrink:0;cursor:pointer;border-radius:5px}
.editor-browser-tab-close{width:22px;height:22px;margin-right:5px}
.editor-browser-tab-close svg{width:12px;height:12px;fill:currentColor}
.editor-tabs-bar .editor-new-tab{position:relative;z-index:2;width:26px;height:26px;margin-bottom:calc((var(--editor-tab-height) - 27px)/2);color:var(--yc-text-secondary)}
.editor-tabs-bar .editor-new-tab svg{width:14px;height:14px;fill:currentColor}
.editor-browser-tab-close:hover,.editor-new-tab:hover{background:var(--yc-accent-soft-strong);color:var(--yc-text-primary)}
.editor-tabs-bar button:focus-visible{outline:2px solid var(--yc-accent);outline-offset:-2px}
.editor-tab-insertion-marker{display:none}
.editor-browser-tab:is(.is-drop-before,.is-drop-after)>.editor-tab-insertion-marker{display:block;position:absolute;top:4px;bottom:3px;width:2px;z-index:3;pointer-events:none;background:var(--yc-accent)}
.editor-browser-tab.is-drop-before>.editor-tab-insertion-marker{left:-2px}.editor-browser-tab.is-drop-after>.editor-tab-insertion-marker{right:-2px}
</style>
