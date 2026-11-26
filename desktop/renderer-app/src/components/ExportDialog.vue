<template>
  <div class="export-backdrop" @keydown.esc.stop.prevent="$emit('close')">
    <section ref="dialog" class="export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title" tabindex="-1">
      <header class="export-header">
        <div><h2 id="export-title">{{ t('导出与分页预览', 'Export & Page Preview') }}</h2><p>{{ title }} · PDF / {{ t('独立 HTML', 'Standalone HTML') }}</p></div>
        <button type="button" :aria-label="t('关闭导出预览', 'Close export preview')" @click="$emit('close')">{{ t('关闭', 'Close') }}</button>
      </header>
      <div class="export-layout">
        <aside class="export-options">
          <nav class="export-panel-tabs" :aria-label="t('导出选项', 'Export options')"><button type="button" data-panel="layout" :aria-pressed="activePanel === 'layout'" @click="activePanel = 'layout'">{{ t('排版', 'Layout') }}</button><button type="button" data-panel="checks" :aria-pressed="activePanel === 'checks'" @click="activePanel = 'checks'">{{ t('检查', 'Checks') }}<span v-if="result?.issues.length"> · {{ result.issues.length }}</span></button></nav>
          <div v-show="activePanel === 'layout'">
          <h3>{{ t('纸张与排版', 'Page Layout') }}</h3>
          <label>{{ t('纸张方向', 'Orientation') }}<select v-themed-select v-model="options.landscape" data-option="landscape"><option :value="false">{{ t('纵向', 'Portrait') }}</option><option :value="true">{{ t('横向', 'Landscape') }}</option></select></label>
          <label>{{ t('纸张大小', 'Paper size') }}<select v-themed-select v-model="options.paper" data-option="paper"><option v-for="paper in Object.keys(PAPER_SIZES)" :key="paper">{{ paper }}</option></select></label>
          <label>{{ t('排版预设', 'Layout preset') }}<select v-themed-select :value="preset" @change="applyPreset($event.target.value)"><option value="custom" disabled>{{ t('自定义', 'Custom') }}</option><option value="standard">{{ t('标准', 'Standard') }}</option><option value="compact">{{ t('紧凑', 'Compact') }}</option><option value="reading">{{ t('舒适阅读', 'Comfortable reading') }}</option></select></label>
          <label v-for="field in numericFields" :key="field.key" class="export-number-label"><span>{{ t(field.zh, field.en) }}<small>{{ field.min }}–{{ field.max }} {{ field.unit }}</small></span><input type="number" :data-option="field.key" :aria-label="t(field.zh, field.en)" :min="field.min" :max="field.max" :step="field.step" :value="options[field.key]" @change="setNumber(field, $event)"></label>
          <label class="export-checkbox"><span>{{ t('显示标题与页码页脚', 'Show title and page numbers') }}</span><input type="checkbox" v-model="options.footer" data-option="footer"></label>
          <p class="export-hint">{{ t('内嵌思源黑体（Noto Sans SC）和公式字体。图片保持完整，长表逐页重复表头。', 'Noto Sans SC and math fonts are embedded. Images stay intact; long tables repeat headers on each page.') }}</p>
          </div>
          <div v-show="activePanel === 'checks'">
          <h3>{{ t('导出检查', 'Export Checks') }} <span v-if="result">· {{ t(`${result.pageCount} 页`, `${result.pageCount} ${result.pageCount === 1 ? 'page' : 'pages'}`) }}</span></h3>
          <p v-if="result" class="export-hint">{{ t(`${result.imageCount} 张图片 · ${result.attachments.length} 个附件 · ${result.referenceCount} 个编号`, `Images: ${result.imageCount} · Attachments: ${result.attachments.length} · Labels: ${result.referenceCount}`) }}</p>
          <p v-if="result && !result.issues.length" class="export-ok">{{ t('未发现截断、跨页图片或孤立标题。', 'No clipping, split images or orphan headings detected.') }}</p>
          <p v-if="hasBlocking" class="export-error">{{ t('分页完整性检查未通过，请处理标红内容后重试。', 'Pagination integrity checks failed. Resolve the marked content and try again.') }}</p>
          <p v-else-if="hasWarnings" class="export-warning-summary">{{ t('可以带警告导出。缺失资源会保留可见标记，请按下方位置检查。', 'You can export with warnings. Unavailable resources keep visible markers; review the locations below.') }}</p>
          <ul v-if="result?.issues.length" class="export-issues">
            <li v-for="(issue,index) in result.issues" :key="index" :class="`is-${issue.severity}`">
              <p class="export-issue-message">{{ issue.message }}</p>
              <div v-for="(location, i) in issue.locations" :key="i" class="export-issue-location">
                <div><button v-if="location.page" type="button" @click="goToIssue(location)">{{ t(`第 ${location.page} 页 · 定位`, `Page ${location.page} · Locate`) }}</button><button v-if="location.line" type="button" @click="$emit('locate-source', location)">{{ t(`源码第 ${location.line} 行`, `Source line ${location.line}`) }}</button></div>
                <span v-if="location.heading" class="export-issue-heading">{{ location.heading }}</span><span v-if="location.excerpt" class="export-issue-excerpt">{{ location.excerpt }}</span>
              </div>
              <details v-if="issue.resource || issue.detail" class="export-issue-details"><summary>{{ t('资源与原因', 'Resource & details') }}</summary><p>{{ issue.resource }}</p><p>{{ issue.detail }}</p></details>
            </li>
          </ul>
          </div>
          <details class="export-help"><summary>{{ t('编号与交叉引用写法', 'Numbering & Cross-references') }}</summary>
            <p>{{ t('在图片、表格或块公式后单独写一行标签；标签后留一个空行。编号只分配给有标签的对象，按文档顺序分别递增。', 'Place a label on its own line directly after an image, table or block equation, followed by a blank line. Only labeled objects are numbered, separately for each type, in document order.') }}</p>
            <pre>{{ t('![架构图](images/arch.png)\n{#fig:arch} 系统架构\n\n如 [@fig:arch] 所示。', '![Architecture](images/arch.png)\n{#fig:arch} System architecture\n\nAs shown in [@fig:arch].') }}</pre>
            <p>{{ t('表格：', 'Table: ') }}<code>{#tbl:results} {{ t('实验结果', 'Results') }}</code><br>{{ t('公式：', 'Equation: ') }}<code>{#eq:energy} {{ t('能量关系', 'Energy relation') }}</code><br>{{ t('引用：', 'Reference: ') }}<code>[@tbl:results]</code>, <code>[@eq:energy]</code></p>
            <p>{{ t('调整顺序后编号自动更新。标签名称保持不变，引用可以点击跳转。', 'Numbers update when objects are reordered. Label IDs stay unchanged; click a reference to jump to its target.') }}</p>
          </details>
          <p class="export-hint">{{ t('HTML 中图片、字体和附件均内嵌，可离线打开。PDF 附件可在支持附件的阅读器中取出；普通网页链接仍需联网。', 'HTML embeds images, fonts and attachments for offline use. Extract PDF attachments with a compatible reader. Web links still require internet access.') }}</p>
        </aside>
        <main class="export-preview" :aria-busy="busy || previewLoading">
          <div v-if="busy || previewLoading" class="export-progress" role="status">{{ progress }}</div>
          <div v-else-if="error" class="export-progress export-error" role="alert">{{ error }}<button @click="refresh">{{ t('重新生成', 'Try again') }}</button></div>
          <iframe v-if="previewUrl" ref="preview" :src="previewUrl" sandbox="allow-same-origin allow-downloads" :title="t('导出分页预览', 'Export page preview')" @load="fitPreview" />
        </main>
      </div>
      <footer class="export-actions">
        <span role="status">{{ saveMessage || (busy ? t('正在准备导出…', 'Preparing export…') : t('预览与导出使用同一份分页结果', 'Preview and export use the same page layout')) }}</span>
        <button type="button" :disabled="!canSave" @click="save('html')">{{ saving === 'html' ? t('保存中…', 'Saving…') : t('导出独立 HTML', 'Export Standalone HTML') }}</button>
        <button type="button" class="is-primary" :disabled="!canSave" @click="save('pdf')">{{ saving === 'pdf' ? t('生成 PDF…', 'Generating PDF…') : t('导出 PDF', 'Export PDF') }}</button>
      </footer>
    </section>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import { localeTextFor } from '../utils/locale.js';
import { normalizeExportOptions, PAPER_SIZES, EXPORT_PRESETS } from '../export/export-style.js';
const props = defineProps({ markdown: String, title: String, currentRelPath: String, workspaceRootPath: String, markdownFiles: Array, bridge: Object, locale: { type: String, default: 'zh-CN' } });
const t = (zh, en) => localeTextFor(props.locale)(zh, en);
defineEmits(["close", "locate-source"]);
const options = reactive(normalizeExportOptions());
const activePanel = ref('layout');
const numericFields = [
  { key:'margin', zh:'页边距', en:'Margins', min:5, max:40, step:0.5, unit:'mm' },
  { key:'fontSize', zh:'正文字号', en:'Font size', min:8, max:24, step:0.5, unit:'pt' },
  { key:'lineHeight', zh:'行距', en:'Line spacing', min:1, max:3, step:0.05, unit:'×' },
  { key:'paragraphSpacing', zh:'段间距', en:'Paragraph spacing', min:0, max:12, step:0.5, unit:'mm' },
  { key:'tableFontSize', zh:'表格字号', en:'Table font size', min:6, max:18, step:0.5, unit:'pt' },
  { key:'codeFontSize', zh:'代码字号', en:'Code font size', min:6, max:18, step:0.5, unit:'pt' }
];
const preset = computed(() => Object.entries(EXPORT_PRESETS).find(([, value]) => numericFields.every(f => value[f.key] === options[f.key]))?.[0] || 'custom');
function applyPreset(name) { if (EXPORT_PRESETS[name]) for (const f of numericFields) options[f.key] = EXPORT_PRESETS[name][f.key]; }
function setNumber(field, event) { options[field.key] = normalizeExportOptions({ ...options, [field.key]: event.target.value })[field.key]; event.target.value = options[field.key]; }
const result = shallowRef(null), busy = ref(false), progress = ref(""), error = ref(""), saving = ref(""), saveMessage = ref("");
const previewUrl = ref(""), preview = ref(null), dialog = ref(null);
const previewLoading = ref(false);
const hasBlocking = computed(() => result.value?.issues.some(issue => issue.blocking));
const hasWarnings = computed(() => result.value?.issues.some(issue => issue.severity !== 'info'));
const canSave = computed(() => result.value && !busy.value && !previewLoading.value && !error.value && !hasBlocking.value && !saving.value);
let generation = 0, timer, previousFocus, resizeObserver, controller;
function fitPreview() {
  const frame = preview.value, doc = frame?.contentDocument;
  const page = doc?.querySelector(".mv-page");
  if (page && doc.URL === previewUrl.value) {
    doc.body.style.zoom = String(Math.min(1, (frame.clientWidth - 20) / (parseFloat(doc.defaultView.getComputedStyle(page).width) + 24)));
    previewLoading.value = false;
  }
}
async function refresh() {
  controller?.abort(); controller = new AbortController();
  const signal = controller.signal;
  const id = ++generation; busy.value = true; error.value = ""; saveMessage.value = ""; progress.value = t('正在准备导出…', 'Preparing export…');
  const snapshot = { ...props, options: { ...options } };
  try {
    const { buildExportDocument } = await import("../export/build-export.js");
    const next = await buildExportDocument({ ...snapshot, signal, onProgress: message => { if (id === generation) progress.value = message; } });
    if (id !== generation) return;
    const nextUrl = URL.createObjectURL(new Blob([next.html], { type: "text/html" }));
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewLoading.value = true; progress.value = t('正在载入分页预览…', 'Loading page preview…');
    result.value = next; previewUrl.value = nextUrl;
  } catch (e) { if (id === generation) { previewLoading.value = false; error.value = t(`生成预览失败：${e.message || e}`, `Preview failed: ${e.message || e}`); } }
  finally { if (id === generation) busy.value = false; }
}
function goToIssue(location) {
  const doc = preview.value?.contentDocument;
  if (!doc) return;
  doc.querySelectorAll('.mv-issue-highlight').forEach(el => el.classList.remove('mv-issue-highlight'));
  const page = doc.getElementById(`mv-page-${location.page}`);
  const target = location.target && page?.querySelector(`[data-mv-location="${location.target}"]`);
  (target || page)?.scrollIntoView({ block: 'center' });
  (target || page)?.classList.add('mv-issue-highlight');
}
async function save(format) {
  if (!canSave.value) return;
  saving.value = format; saveMessage.value = "";
  try {
    const { html, title, pageCount, attachments, locale } = result.value;
    const saved = await props.bridge.saveDocumentExport({ format, html, title, pageCount, locale, attachments: attachments.map(({ name, dataUrl }) => ({ name, dataUrl })) });
    saveMessage.value = saved.ok ? t(`已保存：${saved.filePath}`, `Saved: ${saved.filePath}`) : saved.canceled ? t('已取消保存', 'Save canceled') : t(`导出失败：${saved.error}`, `Export failed: ${saved.error}`);
  } catch (e) { saveMessage.value = t(`导出失败：${e.message || e}`, `Export failed: ${e.message || e}`); }
  finally { saving.value = ""; }
}
function trapFocus(event) {
  if (event.key !== "Tab") return;
  const controls = [...dialog.value.querySelectorAll('button:not(:disabled),select,input,summary,[tabindex="0"]')];
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.value)) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}
watch([options, () => props.locale], () => { generation++; controller?.abort(); busy.value = true; result.value = null; saveMessage.value = ''; progress.value = t('正在准备导出…', 'Preparing export…'); clearTimeout(timer); timer = setTimeout(refresh, 200); });
onMounted(() => { previousFocus = document.activeElement; dialog.value.focus(); dialog.value.addEventListener("keydown", trapFocus); resizeObserver = new ResizeObserver(fitPreview); resizeObserver.observe(dialog.value); refresh(); });
onBeforeUnmount(() => { generation++; controller?.abort(); clearTimeout(timer); resizeObserver?.disconnect(); if (previewUrl.value) URL.revokeObjectURL(previewUrl.value); previousFocus?.focus?.(); });
</script>

<style scoped>
.export-backdrop{position:fixed;inset:0;z-index:50000;background:#10182799;display:grid;place-items:center;padding:24px;color:#253246;font:14px/1.6 "Microsoft YaHei",sans-serif}
.export-dialog{background:#fff;width:min(1360px,100%);height:calc(100vh - 48px);border-radius:12px;display:flex;flex-direction:column;box-shadow:0 16px 60px #0005;overflow:hidden;outline:none}
.export-header,.export-actions{display:flex;align-items:center;gap:12px;padding:14px 20px;flex-shrink:0}.export-header{border-bottom:1px solid #e3e7ed;justify-content:space-between}
.export-header h2{font-size:18px;font-weight:700;margin:0}.export-header p{margin:0;color:#78818e;font-size:12px}.export-layout{display:flex;flex:1;min-height:0}
.export-options{width:300px;flex-shrink:0;padding:16px 20px;overflow:auto;border-right:1px solid #dce1e9}.export-options h3{font-weight:700;margin:6px 0 12px}.export-options label{display:flex;justify-content:space-between;align-items:center;margin:10px 0}
select,button{border:1px solid #cbd3df;border-radius:5px;padding:6px 10px;background:#fff;color:#253246;font:inherit}button{cursor:pointer}button:hover{background:#f0f4fa}button:disabled{opacity:.45;cursor:default}select{width:140px}.export-hint{font-size:12px;color:#76808f;margin:14px 0}
.export-preview{position:relative;flex:1;min-width:0;background:#e8e9ec}.export-preview iframe{width:100%;height:100%;border:0}.export-progress{position:absolute;inset:0;z-index:1;background:#edf0f4ed;display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;padding:32px;text-align:center}
.export-actions{border-top:1px solid #dce1e9}.export-actions>span{flex:1;min-width:0;overflow-wrap:anywhere;font-size:12px;color:#657085}.export-actions .is-primary{background:#255fa5;color:white;border-color:#255fa5}.export-issues{list-style:none;padding:0;margin:0}.export-issues li{font-size:12px;padding:8px 0;border-bottom:1px solid #edf0f4;overflow-wrap:anywhere}.export-issues button{font-size:11px;padding:1px 4px;margin-right:5px}.is-error,.export-error{color:#b42318}.is-warning{color:#97621b}.is-info,.export-ok{color:#277356}.export-help{font-size:12px;margin:18px 0}.export-help summary{cursor:pointer;font-weight:700}.export-help pre{white-space:pre-wrap;background:#f3f5f8;padding:10px}.export-help p{margin:10px 0}.export-help code{overflow-wrap:anywhere}
@media(max-width:800px){.export-backdrop{padding:0}.export-dialog{height:100vh;border-radius:0}.export-options{width:230px;padding:12px}.export-actions{flex-wrap:wrap}}
.export-number-label small{display:block;color:#78818e;font-size:10px}.export-number-label input{width:120px;border:1px solid #cbd3df;border-radius:5px;padding:6px 8px;background:white;color:#253246;font:inherit}.export-options .export-checkbox{font-size:12px;gap:12px}.export-warning-summary{font-size:12px;color:#82541c;background:#fff8ec;border:1px solid #eed6b3;border-radius:6px;padding:10px}.export-issue-message{margin:0 0 8px}.export-issue-location{padding:6px 0}.export-issue-heading,.export-issue-excerpt{display:block;color:#677485;margin-top:4px;overflow-wrap:anywhere}.export-issue-heading{font-weight:600}.export-issue-excerpt{color:#364358}.export-issue-details{color:#77808c;font-size:11px;margin-top:5px}.export-issue-details summary{cursor:pointer}.export-issue-details p{margin:5px 0}
.export-panel-tabs{position:sticky;top:-16px;background:white;display:flex;gap:8px;padding:8px 0 12px;z-index:2}.export-panel-tabs button{flex:1;font-size:13px}.export-panel-tabs button[aria-pressed="true"]{background:#eaf1fb;border-color:#9bb9db;color:#174f92}.export-panel-tabs span{color:#986012}
</style>
