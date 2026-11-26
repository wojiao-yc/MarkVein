<template>
  <Teleport to="body">
    <div class="doc-tool-backdrop" @mousedown.self="$emit('close')">
      <section ref="dialog" class="doc-tool-dialog" :class="{ 'is-dark': dark, 'is-wide': wide }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" @keydown="onKey">
        <header><h2>{{ title }}</h2><button type="button" :aria-label="closeLabel" @click="$emit('close')">×</button></header>
        <div class="doc-tool-content"><slot /></div>
        <footer><slot name="actions" /></footer>
      </section>
    </div>
  </Teleport>
</template>
<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';
defineProps({ title: String, closeLabel: { type: String, default: 'Close' }, dark: Boolean, wide: Boolean });
const emit = defineEmits(['close']);
const dialog = ref(null); let previous;
function onKey(event) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); emit('close'); }
  if (event.key !== 'Tab') return;
  const elements = [...dialog.value.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"],summary')].filter(el => el.getClientRects().length);
  const first = elements[0], last = elements.at(-1);
  if (!first) { event.preventDefault(); return; }
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.value)) { event.preventDefault(); first.focus(); }
}
onMounted(() => { previous = document.activeElement; dialog.value.focus(); });
onBeforeUnmount(() => {
  // Applying an edit deliberately focuses CodeMirror. Restore the opener only
  // when closing from inside the dialog, so keyboard undo stays in the editor.
  if (previous?.isConnected && (dialog.value?.contains(document.activeElement) || document.activeElement === document.body)) previous.focus();
});
</script>
<style src="../styles/document-tools-ui.css"></style>
