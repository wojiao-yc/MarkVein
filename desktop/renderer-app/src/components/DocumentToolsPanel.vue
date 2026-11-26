<template>
  <section class="document-tools-panel" :class="{ 'is-dark': dark }" :aria-label="t('文档工具', 'Document tools')">
    <div class="dt-controls">
      <div class="dt-toolbar">
        <label class="dt-search"><AppIcon name="search" /><input v-model="query" type="search" :placeholder="t('搜索名称、路径、章节或行号', 'Search name, path, heading or line')" :aria-label="t('搜索当前工具', 'Search current tool')" /></label>
        <template v-if="mode === 'resources'"><button v-if="busy" class="dt-cancel" @click="cancelAudit">{{ t('取消检查', 'Cancel check') }}</button><button v-else class="primary" :disabled="indexing || !index?.resources.length" @click="runAudit">{{ audit ? t('重新检查', 'Check again') : t('检查资源', 'Check resources') }}</button></template>
        <button v-else-if="mode === 'cleanup'" class="primary" :disabled="indexing || !issues.some(i => i.change)" @click="openRepair()">{{ t('预览修复', 'Review fixes') }}<span v-if="!indexing">{{ issues.filter(i => i.change).length }}</span></button>
      </div>
      <div class="dt-filters" :aria-label="t('筛选结果', 'Filter results')">
        <button v-for="filter in filters" :key="filter.id" class="dt-filter" :aria-pressed="category === filter.id" @click="category = filter.id">{{ filter.label }}<span>{{ filter.count }}</span></button>
      </div>
      <div class="dt-result-summary" role="status"><span>{{ summary }}</span><button v-if="query.trim() || category !== 'all'" class="dt-text-button" @click="resetFilters">{{ t('清除筛选', 'Clear filters') }}</button></div>
      <div v-if="busy" class="dt-progress" role="progressbar" :aria-label="t('资源检查进度', 'Resource check progress')" :aria-valuenow="progress.done" :aria-valuemax="progress.total || 1" :aria-valuemin="0"><span :style="{ width: `${progress.total ? progress.done / progress.total * 100 : 0}%` }"></span></div>
      <p v-if="error" class="dt-notice" role="alert">{{ error }}</p>
    </div>
    <div v-if="indexing" class="dt-empty" role="status"><AppIcon name="search" /><strong>{{ t('正在分析文档…', 'Analyzing the document…') }}</strong></div>
    <div v-else-if="!filtered.length" class="dt-empty"><AppIcon :name="mode === 'cleanup' && !items.length && !error ? 'check' : 'search'" /><strong>{{ emptyTitle }}</strong><p>{{ emptyHint }}</p></div>
    <div v-else class="dt-workbench">
      <div ref="resultsPane" class="dt-results" :aria-label="t('检查结果', 'Results')" @scroll="currentView.scrollTop = $event.target.scrollTop">
        <article v-for="item in visibleItems" :key="itemKey(item)" class="dt-item" :class="[{ 'is-selected': selectedKey === itemKey(item) }, `dt-${item.status || 'neutral'}`]">
          <button class="dt-item-select" :aria-pressed="selectedKey === itemKey(item)" @click="selectItem(item)">
            <span class="dt-item-top"><span class="dt-badge" :class="`is-${item.status || (item.change ? 'fixable' : 'neutral')}`">{{ itemBadge(item) }}</span><span class="dt-item-line">{{ t(`第 ${item.line} 行`, `Line ${item.line}`) }}</span></span>
            <strong>{{ itemTitle(item) }}</strong><span class="dt-item-context">{{ item.heading || t('文档正文', 'Document body') }}<template v-if="item.locations?.length > 1"> · {{ t(`${item.locations.length} 处引用`, `${item.locations.length} references`) }}</template></span>
          </button>
          <button class="dt-location" :aria-label="t(`定位到第 ${item.line} 行`, `Go to line ${item.line}`)" @click="locate(item.from)"><AppIcon name="arrow-right" /><span>{{ t('定位', 'Locate') }}</span></button>
        </article>
        <button v-if="filtered.length > limit" class="dt-more" @click="limit += 100">{{ t(`继续显示（剩余 ${filtered.length - limit} 项）`, `Show more (${filtered.length - limit} remaining)`) }}</button>
      </div>
      <section v-if="activeItem" ref="detail" class="dt-detail" :aria-label="t('项目详情', 'Item details')">
        <div class="dt-detail-heading"><span class="dt-badge" :class="`is-${activeItem.status || 'neutral'}`">{{ itemBadge(activeItem) }}</span><span>{{ activePosition + 1 }} / {{ filtered.length }}</span></div>
        <h3>{{ itemTitle(activeItem) }}</h3>
        <p v-if="mode === 'resources'" class="dt-detail-message">{{ activeItem.message || (busy ? t('正在检查此资源…', 'Checking this resource…') : t('此资源尚未验证。', 'This resource has not been verified.')) }}</p>
        <p v-else-if="mode === 'cleanup'" class="dt-detail-message">{{ activeItem.message }}</p>
        <p v-else-if="activeItem.referenceId" class="dt-help">{{ t('引用标签：', 'Reference label: ') }}<code>{{ activeItem.referenceId }}</code></p>
        <div class="dt-detail-actions"><button class="dt-locate-source" @click="locate(activeItem.from)"><AppIcon name="arrow-right" />{{ t('在编辑器中定位', 'Locate in editor') }}</button><button v-if="mode === 'cleanup' && activeItem.change" class="primary dt-review-one" @click="openRepair(activeItem.id)">{{ t('预览此项修复', 'Review this fix') }}</button></div>
        <template v-if="mode === 'resources'">
          <div class="dt-field-heading"><h4>{{ t('资源路径', 'Resource path') }}</h4><button v-if="activeItem.src && !/^data:/i.test(activeItem.src)" class="dt-text-button" @click="copyPath">{{ copied ? t('已复制', 'Copied') : t('复制', 'Copy') }}</button></div>
          <code class="dt-resource-path">{{ displayPath(activeItem) }}</code>
          <div v-if="activeItem.relPath" class="dt-resolved-path"><span>{{ t('解析到', 'Resolves to') }}</span><code>{{ activeItem.relPath }}</code></div>
          <h4>{{ t(`引用位置 · ${activeItem.locations.length}`, `Referenced at · ${activeItem.locations.length}`) }}</h4>
          <div class="dt-occurrences"><button v-for="location in activeItem.locations.slice(0, locationLimit)" :key="location.from" @click="locate(location.from)"><strong>{{ t(`第 ${location.line} 行`, `Line ${location.line}`) }}</strong><span>{{ location.heading || t('文档正文', 'Document body') }}</span><AppIcon name="arrow-right" /></button></div>
          <button v-if="activeItem.locations.length > locationLimit" class="dt-text-button" @click="locationLimit += 50">{{ t('更多引用位置', 'More locations') }}</button>
        </template>
        <template v-else><h4>{{ t('原文上下文', 'Source context') }}</h4><div class="dt-source-context"><div v-for="line in context" :key="line.number" class="dt-source-line" :class="{ 'is-target': line.target }"><span class="dt-line-number">{{ line.number }}</span><code>{{ line.text || ' ' }}{{ line.truncated ? '…' : '' }}</code></div></div><p v-if="mode === 'cleanup' && !activeItem.change" class="dt-help">{{ t('此处有多种可能的含义，请定位到原文后确认。', 'This can have more than one meaning. Review it in the source before editing.') }}</p></template>
        <div class="dt-detail-navigation"><button :disabled="activePosition <= 0" @click="selectItem(filtered[activePosition - 1])">{{ t('上一项', 'Previous') }}</button><button :disabled="activePosition >= filtered.length - 1" @click="selectItem(filtered[activePosition + 1])">{{ t('下一项', 'Next') }}</button></div>
      </section>
    </div>
    <DocumentRepairDialog v-if="repair" :key="repair.serial" :snapshot="repair" :markdown="markdown" :current-rel-path="currentRelPath" :workspace-root="workspaceRoot" :locale="locale" :dark="dark" :refreshing="indexing" @close="repair = null" @refresh="openRepair()" @apply="applyRepair" />
  </section>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
import AppIcon from './AppIcon.vue';
import DocumentRepairDialog from './DocumentRepairDialog.vue';
import { indexDocumentTools, checkMarkdown } from '../utils/document-tools.js';
import { groupDocumentResources, documentItemKey, documentSourceContext, matchesDocumentQuery } from '../utils/document-tools-view.js';
import { auditDocumentResources } from '../utils/resource-audit.js';
import { localeTextFor } from '../utils/locale.js';
import { copyText } from '../utils/clipboard.js';
const props = defineProps({ markdown: String, mode: String, currentRelPath: String, workspaceRoot: String, files: Array, bridge: Object, dataBridge: Object, locale: String, dark: Boolean, session: Object });
const emit = defineEmits(['locate', 'apply', 'save-session']);
const t = (zh, en) => localeTextFor(props.locale)(zh, en);
const previous = props.session;
const sameDocument = previous?.relPath === props.currentRelPath && previous?.workspaceRoot === props.workspaceRoot;
const saved = sameDocument && previous.index && previous.markdown === props.markdown && previous.locale === props.locale ? previous : null;
const filesSignature = computed(() => JSON.stringify((props.files || []).map(file => [file.relPath, file.fileName, file.mtimeMs, file.updatedAt])));
const savedAudit = saved?.filesSignature === filesSignature.value ? saved.audit : null;
const viewState = reactive(Object.fromEntries(['inventory', 'resources', 'cleanup'].map(mode => [mode, { query: '', category: 'all', selectedKey: '', limit: 100, scrollTop: 0, ...(sameDocument ? previous.views?.[mode] : {}) }])));
const currentView = computed(() => viewState[props.mode] || viewState.inventory);
const query = computed({ get: () => currentView.value.query, set: value => { currentView.value.query = value; } });
const category = computed({ get: () => currentView.value.category, set: value => { currentView.value.category = value; } });
const selectedKey = computed({ get: () => currentView.value.selectedKey, set: value => { currentView.value.selectedKey = value; } });
const limit = computed({ get: () => currentView.value.limit, set: value => { currentView.value.limit = value; } });
const index = shallowRef(saved?.index || null), issues = shallowRef(saved?.issues || []), audit = shallowRef(savedAudit);
const phase = ref(savedAudit && saved?.phase === 'done' ? 'done' : 'idle'), progress = ref({ done: 0, total: 0 });
const indexing = ref(!saved), error = ref(''), repair = shallowRef(null), detail = ref(null), resultsPane = ref(null), copied = ref(false), locationLimit = ref(50);
const busy = computed(() => phase.value === 'running');
let timer, controller, repairSerial = 0, initial = true, disposed = false, indexedMarkdown = saved?.markdown, indexedPath = saved?.relPath, indexedWorkspace = saved?.workspaceRoot;
watch(() => [props.markdown, props.currentRelPath, props.workspaceRoot, props.locale], () => {
  if (initial && saved) { initial = false; return; }
  initial = false; clearTimeout(timer); controller?.abort(); phase.value = 'idle'; audit.value = null; indexing.value = true; error.value = '';
  if (indexedPath != null && (indexedPath !== props.currentRelPath || indexedWorkspace !== props.workspaceRoot)) for (const view of Object.values(viewState)) Object.assign(view, { query: '', category: 'all', selectedKey: '', limit: 100, scrollTop: 0 });
  timer = setTimeout(() => {
    try { index.value = indexDocumentTools(props.markdown, props.locale); issues.value = checkMarkdown(props.markdown, props.locale, index.value); indexedMarkdown = props.markdown; indexedPath = props.currentRelPath; indexedWorkspace = props.workspaceRoot; }
    catch (e) { index.value = null; issues.value = []; error.value = t('分析失败：', 'Analysis failed: ') + e.message; }
    indexing.value = false;
  }, 220);
}, { immediate: true, flush: 'sync' });
watch(filesSignature, () => { controller?.abort(); audit.value = null; phase.value = 'idle'; error.value = ''; }, { flush: 'sync' });
watch(() => [props.mode, indexing.value, filesSignature.value], () => { if (props.mode === 'resources' && !indexing.value && phase.value === 'idle' && index.value) runAudit(); }, { immediate: true });
for (const view of Object.values(viewState)) watch(() => [view.query, view.category], () => { view.limit = 100; view.scrollTop = 0; });
watch(() => [props.mode, indexing.value, query.value, category.value], async () => {
  const scrollTop = currentView.value.scrollTop;
  await nextTick();
  if (resultsPane.value) resultsPane.value.scrollTop = scrollTop;
}, { immediate: true, flush: 'post' });
const resources = computed(() => groupDocumentResources(audit.value || index.value?.resources || []));
const items = computed(() => indexing.value ? [] : props.mode === 'inventory' ? index.value?.inventory || [] : props.mode === 'cleanup' ? issues.value : resources.value);
const itemKey = documentItemKey;
const filtered = computed(() => items.value.filter(item => (category.value === 'all' || (props.mode === 'inventory' ? item.kind === category.value : props.mode === 'cleanup' ? category.value === (item.change ? 'fixable' : 'manual') : (item.status || 'pending') === category.value)) && matchesDocumentQuery(item, query.value)));
watch(filtered, items => { if (!indexing.value && !items.some(item => itemKey(item) === selectedKey.value)) selectedKey.value = items[0] ? itemKey(items[0]) : ''; }, { immediate: true });
watch(selectedKey, () => { copied.value = false; locationLimit.value = 50; if (detail.value) detail.value.scrollTop = 0; });
const activePosition = computed(() => filtered.value.findIndex(item => itemKey(item) === selectedKey.value));
const activeItem = computed(() => filtered.value[activePosition.value] || null);
const visibleItems = computed(() => filtered.value.slice(0, limit.value));
const context = computed(() => activeItem.value ? documentSourceContext(index.value?.lines || [], activeItem.value.line) : []);
const filters = computed(() => {
  const configs = props.mode === 'inventory' ? [['all', t('全部', 'All')], ['image', t('图片', 'Images')], ['table', t('表格', 'Tables')], ['math', t('公式', 'Equations')]]
    : props.mode === 'cleanup' ? [['all', t('全部', 'All')], ['fixable', t('可修复', 'Fix available')], ['manual', t('需确认', 'Manual review')]]
    : [['all', t('全部', 'All')], ['warning', t('需处理', 'Needs attention')], ['unchecked', t('未验证', 'Not verified')], ['ok', t('有效', 'Valid')], ...(!audit.value ? [['pending', t('待检查', 'Pending')]] : [])];
  return configs.map(([id, label]) => ({ id, label, count: items.value.filter(item => id === 'all' || (props.mode === 'inventory' ? item.kind : props.mode === 'cleanup' ? item.change ? 'fixable' : 'manual' : item.status || 'pending') === id).length }));
});
const summary = computed(() => indexing.value ? t('正在分析…', 'Analyzing…') : busy.value && props.mode === 'resources' ? t(`正在检查 ${progress.value.done} / ${progress.value.total} 处引用…`, `Checking ${progress.value.done} / ${progress.value.total} references…`) : phase.value === 'cancelled' && props.mode === 'resources' ? t('检查已取消，可重新检查。', 'Check cancelled. You can run it again.')
  : props.mode === 'resources' ? t(`${resources.value.length} 个资源 · ${index.value?.resources.length || 0} 处引用 · 远程资源不联网验证`, `${resources.value.length} resources · ${index.value?.resources.length || 0} references · Remote URLs are not checked online`)
  : t(`显示 ${filtered.value.length} / ${items.value.length} 项`, `Showing ${filtered.value.length} of ${items.value.length} items`));
const emptyTitle = computed(() => error.value ? t('暂时无法分析文档', 'Could not analyze the document') : items.value.length ? t('没有匹配的项目', 'No matching items') : props.mode === 'cleanup' ? t('未发现结构问题', 'No structural issues found') : props.mode === 'resources' ? t('文档中没有资源引用', 'No resource references in this document') : t('文档中还没有图表或公式', 'No figures or equations yet'));
const emptyHint = computed(() => items.value.length ? t('试试其他关键词，或清除筛选条件。', 'Try another search or clear the filters.') : props.mode === 'cleanup' ? t('已检查标题层级、表格、代码围栏和公式定界符。', 'Checked heading levels, tables, code fences and math delimiters.') : t('这里会根据当前文档内容自动更新。', 'This view updates with the current document.'));
const issueNames = () => ({ 'heading-level': t('标题层级跳跃', 'Heading level jump'), 'table-columns': t('表格结构不一致', 'Inconsistent table structure'), 'table-separator': t('表格分隔行缺失', 'Missing table separator'), 'code-fence': t('代码围栏未闭合', 'Unclosed code fence'), 'math-brackets': t('公式定界符转换', 'Math delimiter conversion'), 'math-fence': t('公式块未闭合', 'Unclosed math block'), 'inline-math': t('行内公式需确认', 'Review inline math'), 'math-boundary': t('公式范围需确认', 'Review math boundary') });
function displayPath(item) { return /^data:/i.test(item.src) ? t('内嵌资源', 'Embedded resource') : item.src || t('（空路径）', '(empty path)'); }
function itemTitle(item) {
  if (props.mode === 'cleanup') return issueNames()[item.code] || t('公式定界符需确认', 'Review math delimiters');
  if (props.mode === 'resources') {
    if (/^data:/i.test(item.src)) return item.title || t('内嵌图片', 'Embedded image');
    let name = item.src?.split(/[\\/]/).at(-1); try { name = decodeURIComponent(name || ''); } catch {}
    return name || item.title || t('空资源路径', 'Empty resource path');
  }
  return item.title?.trim().slice(0, 220) || t('未添加说明', 'No caption');
}
function itemBadge(item) {
  if (props.mode === 'inventory') return item.label;
  if (props.mode === 'cleanup') return item.change ? t('可修复', 'Fix available') : t('需确认', 'Manual review');
  return ({ warning: t('需处理', 'Needs attention'), unchecked: t('未验证', 'Not verified'), ok: t('有效', 'Valid') })[item.status] || t('待检查', 'Pending');
}
function resetFilters() { query.value = ''; category.value = 'all'; }
async function selectItem(item) {
  if (!item) return;
  selectedKey.value = itemKey(item); limit.value = Math.max(limit.value, filtered.value.indexOf(item) + 1);
  await nextTick();
  const pane = resultsPane.value, row = pane?.querySelector('.is-selected');
  if (!pane || !row) return;
  const bounds = pane.getBoundingClientRect(), target = row.getBoundingClientRect();
  if (target.top < bounds.top) pane.scrollTop += target.top - bounds.top;
  else if (target.bottom > bounds.bottom) pane.scrollTop += target.bottom - bounds.bottom;
}
function locate(from) { if (!indexing.value && indexedMarkdown === props.markdown && indexedPath === props.currentRelPath && indexedWorkspace === props.workspaceRoot) emit('locate', from); }
async function copyPath() { const selected = selectedKey.value; const ok = await copyText(activeItem.value?.src || ''); if (selected === selectedKey.value) copied.value = ok; }
function cancelAudit() { controller?.abort(); phase.value = 'cancelled'; }
async function runAudit() {
  if (indexing.value || !index.value) return;
  controller?.abort(); controller = new AbortController(); const signal = controller.signal;
  phase.value = 'running'; error.value = ''; progress.value = { done: 0, total: index.value.resources.length };
  try { const result = await auditDocumentResources({ resources: index.value.resources, markdown: props.markdown, currentRelPath: props.currentRelPath, files: props.files, bridge: props.bridge, dataBridge: props.dataBridge, locale: props.locale, signal, onProgress: (done, total) => { if (!signal.aborted) progress.value = { done, total }; } }); if (!signal.aborted && !disposed) { audit.value = result; phase.value = 'done'; if (viewState.resources.category === 'pending') viewState.resources.category = 'all'; } }
  catch (e) { if (!signal.aborted && !disposed) { error.value = e.message; phase.value = 'error'; } }
}
function openRepair(id) {
  if (indexing.value) return;
  const fixable = issues.value.filter(item => item.change);
  if (!fixable.length) { repair.value = null; return; }
  repair.value = { markdown: props.markdown, relPath: props.currentRelPath, workspaceRoot: props.workspaceRoot, locale: props.locale, issues: fixable, selected: id ? [id] : undefined, serial: ++repairSerial };
}
function applyRepair(payload) { emit('apply', payload); repair.value = null; }
onBeforeUnmount(() => {
  disposed = true; clearTimeout(timer); controller?.abort();
  emit('save-session', { relPath: props.currentRelPath, workspaceRoot: props.workspaceRoot, markdown: indexedMarkdown, locale: props.locale, filesSignature: filesSignature.value, index: indexing.value ? null : index.value, issues: indexing.value ? [] : issues.value, audit: indexing.value ? null : audit.value, phase: phase.value,
    views: Object.fromEntries(Object.entries(viewState).map(([mode, value]) => [mode, { ...value }])) });
});
</script>
