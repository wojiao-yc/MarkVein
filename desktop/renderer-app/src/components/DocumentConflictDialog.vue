<template>
  <DocumentToolDialog :title="t('比较文档版本', 'Compare document versions')" :close-label="t('关闭', 'Close')" :dark="dark" wide @close="$emit('close')">
    <p class="dt-notice">{{ t('同一文件在其他窗口中发生了改动。请比较后选择保留哪个版本。', 'This file changed in another window. Compare the versions and choose which one to keep.') }}</p>
    <p class="hint">{{ snapshot.relPath }}</p>
    <div class="doc-tool-diff document-conflict-diff">
      <div><div class="diff-label">{{ t('磁盘中的版本', 'Version on disk') }}</div><pre>{{ excerpt(snapshot.disk) }}</pre></div>
      <div><div class="diff-label">{{ t('本窗口的版本', 'Version in this window') }}</div><pre>{{ excerpt(snapshot.local) }}</pre></div>
    </div>
    <p v-if="snapshot.disk.length > 20000 || snapshot.local.length > 20000" class="hint">{{ t('长文仅预览前 20,000 个字符，保存时使用完整内容。', 'The preview shows the first 20,000 characters. Saving uses the complete content.') }}</p>
    <p v-if="stale" role="alert">{{ t('内容已变化，请关闭后重新按 Ctrl+S 比较。', 'The content changed. Close this dialog and press Ctrl+S to compare again.') }}</p>
    <template #actions>
      <button :disabled="busy" @click="$emit('close')">{{ t('稍后处理', 'Decide later') }}</button>
      <button :disabled="busy || stale" @click="$emit('resolve', 'disk')">{{ t('使用磁盘版本', 'Use disk version') }}</button>
      <button class="primary" :disabled="busy || stale" @click="$emit('resolve', 'local')">{{ t('保存本窗口版本', 'Save this window’s version') }}</button>
    </template>
  </DocumentToolDialog>
</template>
<script setup>
import DocumentToolDialog from './DocumentToolDialog.vue';
import { localeTextFor } from '../utils/locale.js';
const props = defineProps({ snapshot: Object, stale: Boolean, busy: Boolean, locale: String, dark: Boolean });
defineEmits(['close', 'resolve']);
const t = (zh, en) => localeTextFor(props.locale)(zh, en);
const excerpt = text => text.slice(0, 20000);
</script>
<style>
.document-conflict-diff pre{font:12px/1.7 var(--yc-font-code);white-space:pre-wrap;overflow-wrap:anywhere;max-height:48vh;overflow:auto;margin:0;padding:14px;text-align:left}
.document-conflict-diff>div{min-width:0}
</style>
