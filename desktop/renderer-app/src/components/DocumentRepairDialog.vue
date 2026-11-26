<template>
  <DocumentToolDialog :title="t('修复差异预览', 'Review Markdown fixes')" :close-label="t('关闭', 'Close')" :dark="dark" wide @close="$emit('close')">
    <div class="dt-repair-intro"><p>{{ t('逐项查看改动，勾选需要应用的修复。', 'Review each change and select the fixes to apply.') }}</p><span>{{ t('应用后可按 Ctrl+Z 整体撤销', 'Ctrl+Z undoes the entire operation') }}</span></div>
    <div v-if="stale" class="dt-notice" role="alert"><span>{{ t('原文已变化，请重新生成差异。', 'The source changed. Regenerate the preview.') }}</span><button :disabled="refreshing" @click="$emit('refresh')">{{ t('重新生成', 'Regenerate') }}</button></div>
    <div class="dt-repair-layout">
      <aside class="dt-repair-list" :aria-label="t('选择修复', 'Select fixes')">
        <label class="dt-select-all"><input type="checkbox" :checked="selected.length === issues.length" :indeterminate="selected.length > 0 && selected.length < issues.length" @change="selected = $event.target.checked ? issues.map(i => i.id) : []" />{{ t('全选', 'Select all') }}<span>{{ selected.length }} / {{ issues.length }}</span></label>
        <div v-for="issue in issues" :key="issue.id" class="dt-repair-choice" :class="{ 'is-active': issue.id === activeId }">
          <label class="dt-fix-label"><input v-model="selected" type="checkbox" :value="issue.id" :aria-label="issue.message" @change="activeId = issue.id" /></label>
          <button type="button" :aria-pressed="issue.id === activeId" @click="activeId = issue.id"><small>{{ t(`第 ${issue.line} 行`, `Line ${issue.line}`) }} · {{ issue.heading || t('文档正文', 'Document body') }}</small><span>{{ issue.message }}</span></button>
        </div>
      </aside>
      <section v-if="activeIssue" class="dt-repair-preview" :aria-label="t('当前修复差异', 'Current fix preview')">
        <div class="dt-repair-preview-title"><strong>{{ activeIssue.message }}</strong><span>{{ activePosition + 1 }} / {{ issues.length }}</span></div>
        <div class="doc-tool-diff">
          <div v-for="side in ['before', 'after']" :key="side" :class="side === 'before' ? 'removed' : 'added'">
            <div class="diff-label">{{ side === 'before' ? t('− 原文', '− Before') : t('+ 修改后', '+ After') }}</div>
            <div class="dt-diff-lines"><div v-for="(line, i) in preview[side]" :key="i" class="dt-source-line" :class="{ 'is-changed': line.changed }"><span class="dt-line-number">{{ line.number }}</span><span class="dt-diff-mark">{{ line.changed ? side === 'before' ? '−' : '+' : ' ' }}</span><code>{{ line.text || ' ' }}</code></div></div>
          </div>
        </div>
        <p v-if="preview.truncated" class="hint">{{ t('长差异仅预览前 80 行，每行最多 1,200 字符；应用时保留完整内容。', 'Long previews show up to 80 lines and 1,200 characters per line. The complete change is applied.') }}</p>
        <div class="dt-review-navigation"><button :disabled="activePosition <= 0" @click="activeId = issues[activePosition - 1].id">{{ t('上一项', 'Previous') }}</button><button :disabled="activePosition >= issues.length - 1" @click="activeId = issues[activePosition + 1].id">{{ t('下一项', 'Next') }}</button></div>
      </section>
    </div>
    <template #actions><span class="dt-action-note">{{ t(`已选择 ${selected.length} 项修复`, `${selected.length} fixes selected`) }}</span><button @click="$emit('close')">{{ t('取消', 'Cancel') }}</button><button class="primary" :disabled="stale || !selected.length" @click="apply">{{ t(`应用 ${selected.length} 项修复`, `Apply ${selected.length} fixes`) }}</button></template>
  </DocumentToolDialog>
</template>
<script setup>
import { computed, ref } from 'vue';
import DocumentToolDialog from './DocumentToolDialog.vue';
import { checkMarkdown } from '../utils/document-tools.js';
import { buildDocumentFixPreview } from '../utils/document-tools-view.js';
import { localeTextFor } from '../utils/locale.js';
const props = defineProps({ snapshot: Object, markdown: String, currentRelPath: String, workspaceRoot: String, locale: String, dark: Boolean, refreshing: Boolean });
const emit = defineEmits(['close', 'apply', 'refresh']);
const t = (zh, en) => localeTextFor(props.locale)(zh, en);
const issues = computed(() => props.snapshot.locale === props.locale ? props.snapshot.issues : checkMarkdown(props.snapshot.markdown, props.locale).filter(i => i.change));
const selected = ref(props.snapshot.selected || issues.value.map(i => i.id));
const activeId = ref(selected.value[0] || issues.value[0]?.id);
const activePosition = computed(() => Math.max(0, issues.value.findIndex(i => i.id === activeId.value)));
const activeIssue = computed(() => issues.value[activePosition.value]);
const preview = computed(() => activeIssue.value && buildDocumentFixPreview(props.snapshot.markdown, activeIssue.value.change));
const stale = computed(() => props.markdown !== props.snapshot.markdown || props.currentRelPath !== props.snapshot.relPath || props.workspaceRoot !== props.snapshot.workspaceRoot);
function apply() {
  if (stale.value || !selected.value.length) return;
  const changes = issues.value.filter(i => selected.value.includes(i.id)).map(i => i.change).sort((a, b) => a.from - b.from);
  emit('apply', { markdown: props.snapshot.markdown, relPath: props.snapshot.relPath, changes, cursor: changes[0].from });
}
</script>
