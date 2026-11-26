<template>
  <div ref="shellRef" class="yc-editor-shell" :class="[dark ? 'is-dark' : 'is-light', readOnly ? 'is-readonly' : '', scrollable ? 'is-scrollable' : '']" @paste.capture="onTablePaste">
    <div ref="editorHostRef" class="yc-editor-host"></div>
    <div v-if="dropCaretStyle" class="yc-editor-drop-caret" :style="dropCaretStyle"></div>
    <AnswerImportDialog v-if="answerPaste" :payload="answerPaste.payload" :dark="dark" :locale="localeText('zh-CN', 'en-US')" :current-rel-path="currentRelPath" @close="answerPaste = null" @apply="applyAnswerPaste" />
    <TablePasteDialog v-if="tablePaste" :table="tablePaste.table" :in-table="!!tablePaste.cell" :dark="dark" :t="localeText" @close="tablePaste = null" @apply="applyTablePaste" />
    <p v-if="pasteError" class="doc-paste-error" role="alert" @click="pasteError = ''">{{ pasteError }}</p>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { createMarkdownEditor, setWikilinkLocaleText } from "./core/create-editor";
import { syntaxTree } from '@codemirror/language';
import AnswerImportDialog from '../components/AnswerImportDialog.vue';
import { shouldReviewPaste } from '../utils/answer-import.js';
import TablePasteDialog from '../components/TablePasteDialog.vue';
import { readClipboardTable, clipboardTableMarkdown, pasteTableRectangle } from '../utils/table-clipboard.js';
import { captureScrollAnchor, scrollEffectsForAnchor } from './runtime/scroll-anchor.js';
import { parseSpecialBlocksFromMarkdown } from './parser/parse-special-blocks.js';
import { parseMarkdownTableModel } from './runtime/table-model.js';

const props = defineProps({
  sharedDocument: Boolean,
  scrollable: {
    type: Boolean,
    default: false
  },
  dark: {
    type: Boolean,
    default: false
  },
  readOnly: {
    type: Boolean,
    default: false
  },
  presentationEnabled: {
    type: Boolean,
    default: true
  },
  modelValue: {
    type: String,
    default: ""
  },
  currentRelPath: {
    type: String,
    default: ""
  },
  wikiLinkFiles: {
    type: Array,
    default: () => []
  },
  wikiLinkSuggestions: {
    type: Function,
    default: null
  },
  wikiLinkSuggestionSelect: {
    type: Function,
    default: null
  },
  localeText: {
    type: Function,
    default: (zh, en) => zh
  }
});

const emit = defineEmits(["update:modelValue", "selection-change", "wiki-link-activate", "external-link-activate"]);
const shellRef = ref(null);
const editorHostRef = ref(null);
const dropCaretStyle = ref(null);
let editorApi = null;
const tablePaste = shallowRef(null), answerPaste = shallowRef(null), pasteError = ref('');
function reviewAnswer(payload) {
  if (!editorApi || props.readOnly) return;
  const selection = editorApi.view.state.selection.main;
  answerPaste.value = { payload, markdown: editorApi.getDoc(), selection: { from: selection.from, to: selection.to } };
}
function applyAnswerPaste({ markdown: converted }) {
  const pending = answerPaste.value;
  if (!pending) return;
  const { markdown, selection } = pending;
  const insert = (selection.from && !markdown.slice(0, selection.from).endsWith('\n\n') ? '\n\n' : '') + converted + '\n\n';
  answerPaste.value = null;
  if (!editorApi.applyChanges(markdown, [{ ...selection, insert }], selection.from + insert.length)) pasteError.value = props.localeText('文档已改变，请重新粘贴。', 'Document changed; paste again.');
}
function onTablePaste(event) {
  if (props.readOnly || !editorApi || event.defaultPrevented) return;
  const view = editorApi.view;
  if (view.state.selection.ranges.length !== 1) return;
  const cellEl = event.target.closest?.('[data-table-edit="true"]');
  if (!cellEl) {
    let node = syntaxTree(view.state).resolveInner(view.state.selection.main.head, -1);
    while (node) { if (/Code|HTML/.test(node.name)) return; node = node.parent; }
    if (parseSpecialBlocksFromMarkdown(editorApi.getDoc()).some(block => ['code_block', 'math_block'].includes(block.type) && view.state.selection.main.head >= block.from && view.state.selection.main.head <= block.to)) return;
  }
  const payload = { html: event.clipboardData?.getData('text/html') || '', text: event.clipboardData?.getData('text/plain') || '' };
  if (!cellEl && shouldReviewPaste(payload)) {
    event.preventDefault(); event.stopPropagation(); pasteError.value = ''; reviewAnswer(payload); return;
  }
  const table = readClipboardTable(payload);
  if (!table) return;
  event.preventDefault(); event.stopPropagation(); pasteError.value = '';
  const cell = cellEl ? { from: Number(cellEl.dataset.tableBlockId.split(':')[1]), row: cellEl.dataset.tableSection === 'header' ? 0 : Number(cellEl.dataset.tableRowIndex) + 1, col: Number(cellEl.dataset.tableColIndex) } : null;
  // Commit any pending cell edit before taking the review snapshot.
  cellEl?.blur();
  tablePaste.value = { table, cell, markdown: editorApi.getDoc(), selection: { from: view.state.selection.main.from, to: view.state.selection.main.to } };
}
function applyTablePaste(options) {
  const pending = tablePaste.value;
  if (!pending) return;
  const { table, cell, markdown, selection } = pending;
  let change;
  if (cell) {
    const block = parseSpecialBlocksFromMarkdown(markdown).find(b => b.type === 'table' && b.from === cell.from);
    const model = block && parseMarkdownTableModel(block.rawText);
    if (model) change = { from: block.from, to: block.to, insert: pasteTableRectangle(model, table, cell.row, cell.col) };
  } else {
    const raw = options.plain ? table.originalText : clipboardTableMarkdown(table, options.firstRowHeader, i => props.localeText(`列 ${i}`, `Column ${i}`));
    const before = markdown.slice(0, selection.from), after = markdown.slice(selection.to);
    const prefix = !options.plain && before && !before.endsWith('\n\n') ? before.endsWith('\n') ? '\n' : '\n\n' : '';
    const suffix = !options.plain && !after.startsWith('\n\n') ? after.startsWith('\n') ? '\n' : '\n\n' : '';
    change = { ...selection, insert: prefix + raw + suffix };
  }
  tablePaste.value = null;
  if (!change || !editorApi.applyChanges(markdown, [change], change.from + change.insert.length)) pasteError.value = props.localeText('文档已改变，请重新粘贴。', 'Document changed; paste again.');
}

const focus = () => {
  editorApi?.focus();
};

const focusPosition = (position) => {
  editorApi?.setCursor(position);
};

const openSearch = () => {
  editorApi?.openSearch();
};

const refreshWikiLinks = () => {
  editorApi?.refreshWikiLinks?.();
};

const insertMarkdown = (markdown) => {
  dropCaretStyle.value = null;
  editorApi?.insertText?.(markdown);
};

const clearPointPreview = () => {
  dropCaretStyle.value = null;
};

const moveCursorToPoint = (x, y) => {
  const caret = editorApi?.describeTextInsertAtCoords?.(x, y);
  const shell = shellRef.value;
  if (!caret || !(shell instanceof HTMLElement)) {
    dropCaretStyle.value = null;
    return false;
  }
  const shellRect = shell.getBoundingClientRect();
  const left = Math.max(0, Math.round(Number(caret.left || 0) - shellRect.left));
  const top = Math.max(0, Math.round(Number(caret.top || 0) - shellRect.top));
  const height = Math.max(16, Math.round(Number(caret.height || 0) || 22));
  dropCaretStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    height: `${height}px`
  };
  return true;
};

const insertMarkdownAtPoint = (markdown, x, y) => {
  dropCaretStyle.value = null;
  return editorApi?.insertTextAtCoords?.(markdown, x, y);
};

defineExpose({
  reviewAnswer,
  focus,
  focusPosition,
  openSearch,
  refreshWikiLinks,
  insertMarkdown,
  moveCursorToPoint,
  insertMarkdownAtPoint,
  applyChanges: (...args) => editorApi?.applyChanges(...args) || false,
  captureLayoutAnchor: () => editorApi ? captureScrollAnchor(editorApi.view) : null,
  refreshLayout: anchor => {
    if (!editorApi) return;
    if (anchor) editorApi.view.dispatch({ effects: scrollEffectsForAnchor(anchor) });
    editorApi.view.requestMeasure();
  },
  clearPointPreview
});

onMounted(() => {
  const host = editorHostRef.value;
  if (!host) {
    return;
  }
  setWikilinkLocaleText(props.localeText);
  editorApi = createMarkdownEditor({
    parent: host,
    doc: props.modelValue,
    dark: props.dark,
    readOnly: props.readOnly,
    presentationEnabled: props.presentationEnabled,
    locale: props.localeText('zh-CN', 'en-US'),
    onSelectionChange: (selection) => {
      emit("selection-change", selection);
    },
    onChange: (nextMarkdown) => {
      emit("update:modelValue", nextMarkdown);
    },
    onWikiLinkActivate: (payload) => {
      emit("wiki-link-activate", payload);
    },
    onExternalLinkActivate: (payload) => {
      emit("external-link-activate", payload);
    },
    onWikiLinkSuggestionSelect: (payload) => {
      if (typeof props.wikiLinkSuggestionSelect === "function") {
        return props.wikiLinkSuggestionSelect(payload);
      }
      return null;
    },
    getWikiLinkCurrentRelPath: () => props.currentRelPath,
    getWikiLinkMarkdownFiles: () => props.wikiLinkFiles,
    getWikiLinkSuggestions: (context) => {
      if (typeof props.wikiLinkSuggestions !== "function") {
        return [];
      }
      return props.wikiLinkSuggestions(context);
    }
  });
});

watch(
  () => props.modelValue,
  (nextValue) => {
    const nextDoc = String(nextValue ?? "");
    if (!editorApi || editorApi.getDoc() === nextDoc) {
      return;
    }
    editorApi.setDoc(nextDoc, { shared: props.sharedDocument });
  }
);

watch(
  () => props.dark,
  (nextDark) => {
    editorApi?.setDark(nextDark);
  }
);

watch(() => props.localeText('zh-CN', 'en-US'), locale => editorApi?.setLocale(locale));

watch(
  () => props.readOnly,
  (nextReadOnly) => {
    editorApi?.setReadOnly?.(nextReadOnly);
    if (nextReadOnly) {
      dropCaretStyle.value = null;
    }
  }
);

watch(
  () => props.presentationEnabled,
  (nextEnabled) => {
    editorApi?.setPresentationEnabled?.(nextEnabled);
    if (!nextEnabled) {
      dropCaretStyle.value = null;
    }
  }
);

watch(
  () => [props.currentRelPath, props.wikiLinkFiles],
  () => {
    editorApi?.refreshWikiLinks?.();
  },
  { deep: true }
);

watch(() => props.currentRelPath, () => { tablePaste.value = null; answerPaste.value = null; pasteError.value = ''; });

onBeforeUnmount(() => {
  dropCaretStyle.value = null;
  editorApi?.destroy();
  editorApi = null;
});
</script>
