<template>
  <Teleport to="body">
    <div ref="menu" class="editor-tab-menu" role="menu" :style="position" @contextmenu.prevent @keydown="onKey">
      <button role="menuitem" @click="$emit('command', 'close')"><AppIcon name="close"/><span>{{ localeText('关闭标签页', 'Close tab') }}</span><kbd>Ctrl+W</kbd></button>
      <div class="editor-tab-menu-separator"></div>
      <button role="menuitem" @click="$emit('command', 'window')"><svg viewBox="0 0 20 20"><path d="M8 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4M11 3h6v6m0-6-8 8"/></svg><span>{{ localeText('在新窗口中打开', 'Open in new window') }}</span></button>
      <button role="menuitem" @click="$emit('command', 'x')"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M10 3v14"/></svg><span>{{ localeText('左右分屏', 'Split right') }}</span></button>
      <button role="menuitem" @click="$emit('command', 'y')"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M3 10h14"/></svg><span>{{ localeText('上下分屏', 'Split down') }}</span></button>
    </div>
  </Teleport>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue';
import AppIcon from './AppIcon.vue';
const props = defineProps({ x: Number, y: Number, localeText: Function });
const emit = defineEmits(['command', 'close']);
const menu = ref(null), position = ref({ left: `${props.x}px`, top: `${props.y}px`, visibility: 'hidden' });
const outside = e => { if (!(e.target instanceof Node) || !menu.value?.contains(e.target)) emit('close'); };
const dismiss = () => emit('close');
function onKey(event) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); return; }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(event.key)) return;
  event.preventDefault(); const buttons = [...menu.value.querySelectorAll('button')], current = buttons.indexOf(document.activeElement);
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
  buttons[index].focus();
}
onMounted(async () => {
  await nextTick(); const rect = menu.value.getBoundingClientRect();
  position.value = { left: `${Math.max(8, Math.min(props.x, window.innerWidth - rect.width - 8))}px`, top: `${Math.max(8, Math.min(props.y, window.innerHeight - rect.height - 8))}px` };
  menu.value.querySelector('button').focus(); window.addEventListener('pointerdown', outside, true); window.addEventListener('blur', dismiss); window.addEventListener('resize', dismiss);
});
onBeforeUnmount(() => { window.removeEventListener('pointerdown', outside, true); window.removeEventListener('blur', dismiss); window.removeEventListener('resize', dismiss); });
</script>
<style>
.editor-tab-menu{position:fixed;z-index:160;padding:5px;min-width:220px;border:1px solid var(--yc-menu-border);border-radius:10px;background:var(--yc-menu-bg);box-shadow:var(--yc-menu-shadow);color:var(--yc-menu-text);font-family:var(--yc-font-ui)}
.editor-tab-menu button{display:flex;align-items:center;gap:10px;width:100%;height:34px;border:0;border-radius:6px;padding:0 10px;background:transparent;color:inherit;text-align:left;font:inherit;font-size:13px}
.editor-tab-menu button:hover,.editor-tab-menu button:focus-visible{background:var(--yc-editor-context-item-hover-bg);color:var(--yc-editor-context-item-hover-text);outline:none}
.editor-tab-menu svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;flex-shrink:0}.editor-tab-menu svg[viewBox="0 0 1024 1024"]{fill:currentColor;stroke:none}
.editor-tab-menu span{flex:1}.editor-tab-menu kbd{font:inherit;font-size:11px;opacity:.65;margin-left:16px}
.editor-tab-menu-separator{height:1px;background:var(--yc-menu-separator);margin:5px 6px}
</style>
