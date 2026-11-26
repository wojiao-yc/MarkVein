<template>
  <div class="editor-width-control">
    <div class="editor-width-control-row"><label for="editor-width-range">{{ t('编辑区宽度', 'Editor width') }}</label><output for="editor-width-range">{{ modelValue }} px</output><button class="settings-window-button" @click="$emit('update:modelValue', 980)">{{ t('重置', 'Reset') }}</button></div>
    <input id="editor-width-range" type="range" min="520" max="1160" step="10" :value="modelValue" :aria-valuetext="`${modelValue} px`" :style="{ '--range-fill': `${(modelValue - 520) / 640 * 100}%` }" @input="$emit('update:modelValue', Number($event.target.value))" />
    <div class="editor-width-scale"><span>{{ t('紧凑 · 520 px', 'Compact · 520 px') }}</span><span>{{ t('宽阔 · 1160 px', 'Spacious · 1160 px') }}</span></div>
    <div ref="stage" class="editor-width-preview"><article :style="{ width: `${modelValue}px`, zoom: scale }"><small>{{ t('实时排版预览', 'LIVE LAYOUT PREVIEW') }}</small><h3>{{ t('给思考留一点空间', 'Space for thought') }}</h3><p>{{ t('选择合适的字体，拖动滑杆调整宽度。标题、正文与代码会一起更新，文字也随之自然换行。', 'Choose your fonts and move the width slider. Headings, body text and code update together as words reflow across the page.') }}</p><p>{{ t('写作是一个不断整理的过程。让标题、段落与留白保持舒适的距离，长文也能读得从容。', 'Writing is a process of arranging ideas. Comfortable spacing between headings and paragraphs makes long documents easier to read.') }}</p><p class="editor-preview-latin">The quick brown fox · 0123456789</p><pre><code>const document = ideas.join('\n');</code></pre></article></div>
  </div>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue';
defineProps({ modelValue: Number, t: Function }); defineEmits(['update:modelValue']);
const stage = ref(null), scale = ref(.5); let observer;
onMounted(() => { observer = new ResizeObserver(() => { scale.value = Math.max(.15, (stage.value.clientWidth - 32) / 1160); }); observer.observe(stage.value); });
onBeforeUnmount(() => observer?.disconnect());
</script>
