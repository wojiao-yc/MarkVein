<template>
  <DocumentToolDialog :title="t(browserImport ? '收进 MarkVein' : '智能粘贴', browserImport ? 'Collect into MarkVein' : 'Smart paste')" :close-label="t('关闭', 'Close')" :dark="dark" wide @close="!busy && $emit('close')">
    <div class="answer-import-review">
      <div v-if="browserImport" class="answer-import-heading"><label>{{ t('文档名称', 'Document name') }}<input v-model="title" maxlength="100" :disabled="busy" /></label><p>{{ payload.sourceUrl }}</p></div>
      <div class="answer-import-toolbar"><div role="group" :aria-label="t('预览模式', 'Preview mode')"><button :aria-pressed="tab === 'preview'" @click="tab = 'preview'">{{ t('渲染预览', 'Rendered preview') }}</button><button :aria-pressed="tab === 'markdown'" @click="tab = 'markdown'">Markdown</button><button v-if="!browserImport" :aria-pressed="plain" @click="togglePlain">{{ t('原始文本', 'Original text') }}</button></div><span>{{ t(`${images.length} 张图片 · ${issues.length} 项提示`, `${images.length} images · ${issues.length} notices`) }}</span></div>
      <div class="answer-import-grid">
        <iframe v-if="tab === 'preview'" :srcdoc="previewHtml" sandbox="" :title="t('转换结果预览', 'Conversion preview')" />
        <textarea v-else v-model="markdown" :disabled="busy" spellcheck="false" :aria-label="t('转换后的 Markdown，可编辑', 'Converted Markdown, editable')" />
        <aside><h3>{{ t('转换与结构检查', 'Conversion & structure checks') }}</h3><p class="answer-import-note">{{ t('预览不加载远程资源。导入时会把图片保存到工作区，供离线编辑和导出。', 'Preview does not load remote resources. Import saves images to the workspace for offline editing and export.') }}</p><p v-if="!issues.length">{{ t('未发现结构问题。请核对公式、表格和代码。', 'No structural issues found. Review equations, tables and code.') }}</p><ol v-else><li v-for="(issue,i) in issues" :key="i"><strong v-if="issue.line">{{ t(`第 ${issue.line} 行`, `Line ${issue.line}`) }}</strong><p>{{ issue.message }}</p><small v-if="issue.excerpt">{{ issue.excerpt }}</small></li></ol><p v-if="images.length" class="answer-import-note">{{ t('保存失败的图片会留下可见说明和来源链接，仍可继续导入。', 'Images that cannot be saved keep a visible note and source link. You can still import.') }}</p></aside>
      </div>
      <p v-if="error" class="answer-import-error" role="alert">{{ error }}</p>
    </div>
    <template #actions><span role="status" class="answer-import-status">{{ busy ? t('正在保存图片…', 'Saving images…') : status }}</span><button :disabled="busy" @click="$emit('close')">{{ t('取消', 'Cancel') }}</button><button class="primary" data-answer-apply :disabled="busy || !markdown.trim()" @click="apply">{{ t(browserImport ? '导入新文档' : '插入文档', browserImport ? 'Import new document' : 'Insert into document') }}</button></template>
  </DocumentToolDialog>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import DocumentToolDialog from './DocumentToolDialog.vue';
import { convertAnswer, collectAnswerImages, answerPreviewHtml, safeImportUrl } from '../utils/answer-import.js';
import { checkMarkdown } from '../utils/document-tools.js';
import { localeTextFor } from '../utils/locale.js';
const props = defineProps({ payload: Object, browserImport: Boolean, dark: Boolean, locale: { type: String, default: 'zh-CN' }, currentRelPath: String });
const emit = defineEmits(['close', 'apply']); const t = (zh, en) => localeTextFor(props.locale)(zh, en);
const tab = ref('preview'), plain = ref(false), markdown = ref(''), images = ref([]), conversionIssues = ref([]), structure = ref([]), error = ref(''), busy = ref(false), status = ref('');
const title = ref(props.payload.title || t('导入的回答', 'Imported answer'));
let timer, alive = true, preparedWorkspaceRoot;
const savedImagePaths = [];
function convert() {
  try {
    const turns = props.payload.turns?.length ? props.payload.turns : [props.payload];
    const converted = turns.map((turn, i) => {
      const result = convertAnswer({ ...turn, html: plain.value ? '' : turn.html, sourceUrl: props.payload.sourceUrl, locale: props.locale });
      // IDs are unique across conversation turns, including repeated images.
      result.images.forEach(image => { const id = `markvein-import://turn-${i + 1}/image/${image.id.split('/').at(-1)}`; result.markdown = result.markdown.split('(' + image.id + ')').join('(' + id + ')'); image.id = id;
        const supplied = props.payload.assets?.find(asset => asset.src === image.src); if (supplied?.dataUrl) image.src = supplied.dataUrl;
      });
      if (turns.length > 1) result.markdown = `## ${i + 1}. ${turn.role === 'user' ? t('提问', 'User') : t('回答', 'Assistant')}\n\n${result.markdown}`;
      return result;
    });
    markdown.value = converted.map(result => result.markdown).join('\n\n---\n\n');
    const source = safeImportUrl(props.payload.sourceUrl);
    if (props.browserImport && source) markdown.value = `# ${title.value.replace(/[\r\n]/g, ' ')}\n\n> ${t('来源', 'Source')}: [${new URL(source).hostname}](<${source}>) · ${new Date().toISOString()}\n\n${markdown.value}`;
    images.value = converted.flatMap(result => result.images);
    conversionIssues.value = converted.flatMap((result, i) => result.issues.filter(issue => !issue.line).map(issue => ({ ...issue, excerpt: `${turns.length > 1 ? `${t('对话', 'Turn')} ${i + 1}: ` : ''}${issue.excerpt || ''}` })));
    if (props.payload.captureWarnings?.length) conversionIssues.value.push(...props.payload.captureWarnings.map(excerpt => ({ message: t('网页采集提示', 'Page capture notice'), excerpt })));
    error.value = '';
  } catch (e) { error.value = e.message; }
}
convert();
function togglePlain() { if (busy.value) return; plain.value = !plain.value; convert(); tab.value = plain.value ? 'markdown' : 'preview'; }
watch(markdown, value => { clearTimeout(timer); timer = setTimeout(() => { try { structure.value = checkMarkdown(value, props.locale); } catch (e) { error.value = e.message; } }, 180); }, { immediate: true });
const issues = computed(() => [...conversionIssues.value, ...structure.value]);
const previewHtml = computed(() => {
  const style = getComputedStyle(document.body);
  return answerPreviewHtml(markdown.value, { background: style.getPropertyValue('--yc-bg-panel').trim(), color: style.getPropertyValue('--yc-text-primary').trim(), font: style.getPropertyValue('--yc-font-body').trim(), images: images.value });
});
async function apply() {
  busy.value = true; error.value = '';
  try {
    const collected = collectAnswerImages(markdown.value, images.value, props.locale, '', savedImagePaths);
    markdown.value = collected.markdown; images.value = collected.images;
    let prepared = { markdown: markdown.value, issues: [] };
    if (images.value.some(image => markdown.value.includes('(' + image.id + ')'))) {
      if (!window.desktopImport?.prepare) throw new Error(t('保存图片需要桌面应用。请在 MarkVein 桌面端导入。', 'Saving images requires the MarkVein desktop app.'));
      prepared = await window.desktopImport.prepare({ markdown: markdown.value, images: images.value.map(({ id, src, alt }) => ({ id, src, alt })), currentRelPath: props.browserImport ? '' : props.currentRelPath, locale: props.locale });
      if (!prepared.ok) throw new Error(prepared.error || t('图片准备失败，请重试。', 'Could not prepare images. Try again.'));
      if (!alive) return;
      preparedWorkspaceRoot = prepared.workspaceRoot;
      savedImagePaths.push(...prepared.savedImages || []);
      markdown.value = prepared.markdown; images.value = [];
      if (prepared.issues.length) {
        conversionIssues.value.push(...prepared.issues); status.value = t('图片保存有提示，检查后可再次点击继续导入。', 'Some images need attention. Review the notices, then click import again.'); return;
      }
    }
    if (props.browserImport) {
      const result = await window.desktopImport?.save({ markdown: prepared.markdown, title: title.value, expectedWorkspaceRoot: preparedWorkspaceRoot });
      if (!result?.ok) throw new Error(result?.error || t('保存失败，请重试。', 'Save failed. Please retry.'));
      if (alive) emit('apply', result);
    } else emit('apply', { markdown: prepared.markdown });
  } catch (e) { if (alive) error.value = e.message; }
  finally { if (alive) busy.value = false; }
}
onBeforeUnmount(() => { alive = false; clearTimeout(timer); });
</script>
<style>
.answer-import-review{font:13px/1.65 var(--yc-font-ui)}.answer-import-heading label{display:flex;align-items:center;gap:16px}.answer-import-heading input{min-width:0;flex:1;padding:7px 10px;border:1px solid var(--yc-border);border-radius:6px;background:var(--yc-bg-panel);color:var(--yc-text-primary)}.answer-import-heading p{color:var(--yc-text-muted);font-size:11px;overflow-wrap:anywhere}
.answer-import-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:14px 0}.answer-import-toolbar>span{font-size:11px;color:var(--yc-text-muted)}.answer-import-toolbar [role=group]{display:flex;gap:5px}.answer-import-toolbar button[aria-pressed=true]{color:var(--yc-accent);border-color:var(--yc-accent);background:var(--yc-accent-soft)}
.answer-import-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(200px,1fr);height:min(55vh,550px);border:1px solid var(--yc-border);border-radius:9px;overflow:hidden}.answer-import-grid>iframe,.answer-import-grid>textarea{width:100%;height:100%;min-width:0;border:0;resize:none;background:var(--yc-bg-panel);color:var(--yc-text-primary)}.answer-import-grid>textarea{padding:18px;font:12px/1.7 var(--yc-font-code);outline-offset:-3px}.answer-import-grid>aside{padding:16px;border-left:1px solid var(--yc-border);overflow:auto;background:var(--yc-bg-panel-muted)}.answer-import-grid h3{font-size:13px;margin:0 0 12px}.answer-import-grid ol{padding-left:20px}.answer-import-grid li{margin:0 0 16px}.answer-import-grid li p{margin:3px 0}.answer-import-grid small{display:block;color:var(--yc-text-muted);overflow-wrap:anywhere;white-space:pre-wrap;font-size:11px}.answer-import-note{font-size:11px;color:var(--yc-text-muted)}.answer-import-error{color:var(--yc-status-warning,#b46537)}.answer-import-status{margin-right:auto;font-size:11px;color:var(--yc-text-muted)}
@media(max-width:760px){.answer-import-grid{grid-template-columns:1fr;grid-template-rows:60% 40%;height:60vh}.answer-import-grid>aside{border-left:0;border-top:1px solid var(--yc-border)}}
</style>
