<template>
  <DocumentToolDialog :title="t('粘贴表格', 'Paste table')" :close-label="t('关闭', 'Close')" :dark="dark" @close="$emit('close')">
    <p><strong>{{ t(`${table.rows.length} 行 × ${table.columns} 列`, `${table.rows.length} rows × ${table.columns} columns`) }}</strong></p>
    <label v-if="!inTable">{{ t('表头', 'Header') }} <select v-themed-select v-model="firstRowHeader"><option :value="true">{{ t('首行作为表头', 'Use first row as header') }}</option><option :value="false">{{ t('生成表头，保留所有数据行', 'Generate headers; keep every data row') }}</option></select></label>
    <p v-else class="warning">{{ t('从当前单元格开始填入，覆盖所占区域；行列不足时自动扩展。', 'Fill from the current cell, replacing that rectangle and adding rows or columns as needed.') }}</p>
    <p v-if="!inTable && firstRowHeader && emptyHeaders" class="warning">{{ t(`${emptyHeaders} 列表头为空，可选择生成表头或插入后编辑。`, `${emptyHeaders} headers are empty. Generate headers or edit them after inserting.`) }}</p>
    <p v-if="!inTable && firstRowHeader && repeatedHeaders" class="warning">{{ t('存在重复表头，请确认各列含义。', 'Duplicate headers found; review the meaning of each column.') }}</p>
    <p v-if="table.ragged.length" class="warning">{{ t(`第 ${table.ragged.join('、')} 行列数不足，将补齐空单元格。`, `Rows ${table.ragged.join(', ')} have fewer columns; empty cells will be added.`) }}</p>
    <p v-if="table.merged" class="warning">{{ t('合并单元格将展开，内容保留在左上角，其余位置留空。', 'Merged cells will be expanded, keeping text in the top-left cell and leaving the rest empty.') }}</p>
    <p v-if="table.multiple" class="warning">{{ t('剪贴板含多个或嵌套表格。本次转换第一个表格，请检查预览或选择粘贴纯文本以保留完整原文。', 'Clipboard contains multiple or nested tables. Converting the first table; review the preview or paste plain text to retain the full source.') }}</p>
    <p v-if="table.unclosedQuote" class="warning">{{ t('剪贴板引号未闭合，请检查单元格范围。', 'Clipboard has an unclosed quote; review cell boundaries.') }}</p>
    <p class="hint">{{ t(`${table.escaped} 个单元格含特殊字符；竖线、格式符和 HTML 已转义，换行保留。插入后可直接编辑，Ctrl+Z 撤销。`, `${table.escaped} cells contain special characters; pipes, formatting and HTML are escaped, with line breaks preserved. Edit after inserting; Ctrl+Z undoes the paste.`) }}</p>
    <div class="doc-tool-table-preview"><table><tbody><tr v-for="(row, r) in table.rows.slice(0, 50)" :key="r"><component :is="firstRowHeader && !inTable && r === 0 ? 'th' : 'td'" v-for="c in table.columns" :key="c">{{ row[c - 1] || '' }}</component></tr></tbody></table></div>
    <p v-if="table.rows.length > 50" class="hint">{{ t('预览前 50 行；插入时保留全部行。', 'Showing the first 50 rows; all rows will be inserted.') }}</p>
    <template #actions><button v-if="table.originalText && !inTable" @click="$emit('apply', { plain: true })">{{ t('粘贴纯文本', 'Paste plain text') }}</button><button @click="$emit('close')">{{ t('取消', 'Cancel') }}</button><button class="primary" @click="$emit('apply', { firstRowHeader })">{{ t('插入可编辑表格', 'Insert editable table') }}</button></template>
  </DocumentToolDialog>
</template>
<script setup>
import { computed, ref } from 'vue';
import DocumentToolDialog from './DocumentToolDialog.vue';
const props = defineProps({ table: Object, inTable: Boolean, dark: Boolean, t: Function });
defineEmits(['close', 'apply']);
const firstRowHeader = ref(props.table.hasHeader);
const headers = computed(() => Array.from({ length: props.table.columns }, (_, i) => (props.table.rows[0]?.[i] || '').trim()));
const emptyHeaders = computed(() => headers.value.filter(value => !value).length);
const repeatedHeaders = computed(() => new Set(headers.value.filter(Boolean)).size < headers.value.filter(Boolean).length);
</script>
