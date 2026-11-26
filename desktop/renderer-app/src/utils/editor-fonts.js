export const EDITOR_FONT_STORAGE_KEY = 'yc-doc.editor-fonts.v1';
export const BODY_FONT_OPTIONS = Object.freeze([
  { id: 'theme', zh: '跟随主题', en: 'Theme default', family: '' },
  { id: 'sans', zh: '现代黑体', en: 'Modern sans', family: '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif' },
  { id: 'serif', zh: '书籍宋体', en: 'Book serif', family: '"Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", SimSun, Georgia, serif' },
  { id: 'kai', zh: '人文楷体', en: 'Calligraphic', family: 'KaiTi, STKaiti, "Kaiti SC", "Noto Serif CJK SC", serif' },
  { id: 'georgia', zh: 'Georgia · 中英混排', en: 'Georgia · bilingual', family: 'Georgia, "Songti SC", SimSun, serif' },
  { id: 'mono', zh: '等宽正文', en: 'Monospaced', family: 'Consolas, "Cascadia Mono", "Microsoft YaHei", monospace' }
]);
export const CODE_FONT_OPTIONS = Object.freeze([
  { id: 'theme', zh: '跟随主题', en: 'Theme default', family: '' },
  { id: 'consolas', zh: 'Consolas', en: 'Consolas', family: 'Consolas, "Cascadia Mono", monospace' },
  { id: 'cascadia', zh: 'Cascadia Code', en: 'Cascadia Code', family: '"Cascadia Code", Consolas, monospace' },
  { id: 'jetbrains', zh: 'JetBrains Mono', en: 'JetBrains Mono', family: '"JetBrains Mono", Consolas, monospace' },
  { id: 'fira', zh: 'Fira Code', en: 'Fira Code', family: '"Fira Code", Consolas, monospace' }
]);
export function normalizeEditorFonts(value = {}) {
  return {
    body: BODY_FONT_OPTIONS.some(option => option.id === value?.body) ? value.body : 'theme',
    code: CODE_FONT_OPTIONS.some(option => option.id === value?.code) ? value.code : 'theme'
  };
}
export function editorFontStyle(value) {
  const prefs = normalizeEditorFonts(value), result = {};
  const body = BODY_FONT_OPTIONS.find(option => option.id === prefs.body).family;
  const code = CODE_FONT_OPTIONS.find(option => option.id === prefs.code).family;
  if (body) { result['--yc-font-body'] = body; result['--yc-font-heading'] = body; }
  if (code) result['--yc-font-code'] = code;
  return result;
}
export function loadEditorFonts(storage) {
  try { return normalizeEditorFonts(JSON.parse(storage?.getItem(EDITOR_FONT_STORAGE_KEY) || '{}')); }
  catch { return normalizeEditorFonts(); }
}
