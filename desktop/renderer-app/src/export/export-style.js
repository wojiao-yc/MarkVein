export const PAPER_SIZES = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
const numberIn = (value, fallback, min, max) => value === '' || value == null || !Number.isFinite(Number(value)) ? fallback : Math.round(Math.min(max, Math.max(min, Number(value))) * 100) / 100;
export const normalizeExportOptions = (options = {}) => ({
  paper: Object.hasOwn(PAPER_SIZES, options.paper) ? options.paper : 'A4',
  landscape: Boolean(options.landscape),
  margin: numberIn(options.margin, 16, 5, 40),
  fontSize: numberIn(options.fontSize, 11, 8, 24),
  lineHeight: numberIn(options.lineHeight, 1.75, 1, 3),
  paragraphSpacing: numberIn(options.paragraphSpacing, 3.5, 0, 12),
  tableFontSize: numberIn(options.tableFontSize, 9.5, 6, 18),
  codeFontSize: numberIn(options.codeFontSize, 9, 6, 18),
  footer: options.footer !== false
});
export const pageDimensions = options => {
  const o = normalizeExportOptions(options), [width, height] = PAPER_SIZES[o.paper];
  return o.landscape ? { width: height, height: width } : { width, height };
};
export const EXPORT_PRESETS = {
  standard: normalizeExportOptions(),
  compact: normalizeExportOptions({ margin: 12, fontSize: 10, lineHeight: 1.4, paragraphSpacing: 2, tableFontSize: 8, codeFontSize: 8 }),
  reading: normalizeExportOptions({ margin: 20, fontSize: 13, lineHeight: 1.9, paragraphSpacing: 5, tableFontSize: 11, codeFontSize: 10 })
};

export function exportStyle(options = {}) {
  const o = normalizeExportOptions(options);
  const { width: w, height: h } = pageDimensions(o);
  return `
  * { box-sizing: border-box; }
  html,body { margin:0; padding:0; }
  body { background:#e8e9ec; color:#202733; font-family:MarkVeinCJK,"Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif; font-size:${o.fontSize}pt; line-height:${o.lineHeight}; }
  .mv-page { position:relative; background:white; width:${w}mm; height:${h}mm; margin:20px auto; padding:${o.margin}mm; box-shadow:0 2px 12px #0002; break-after:page; }
  .mv-page:last-child { break-after:auto; }
  .mv-page-content { height:${h - o.margin * 2 - (o.footer ? 8 : 0)}mm; display:flow-root; overflow:visible; }
  .mv-page-footer { position:absolute; bottom:${Math.max(2, o.margin / 2)}mm; left:${o.margin}mm; right:${o.margin}mm; display:${o.footer ? 'flex' : 'none'}; justify-content:space-between; gap:12px; color:#667080; font-size:8pt; border-top:1px solid #ddd; padding-top:1mm; }
  .mv-page-footer span:first-child { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:85%; }
  p,ul,ol,blockquote,pre,table,figure,.math-block,.md-callout { margin:0 0 ${o.paragraphSpacing}mm; }
  p,li { orphans:2; widows:2; overflow-wrap:anywhere; }
  h1,h2,h3,h4,h5,h6 { color:#142132; line-height:1.4; margin:5mm 0 3mm; break-after:avoid; overflow-wrap:anywhere; }
  h1 { font-size:${o.fontSize * 23 / 11}pt; } h2 { font-size:${o.fontSize * 18 / 11}pt; } h3 { font-size:${o.fontSize * 14 / 11}pt; } h4,h5,h6 { font-size:${o.fontSize * 12 / 11}pt; }
  .mv-page-content > :first-child { margin-top:0; }
  a { color:#235b9f; text-decoration:underline; overflow-wrap:anywhere; }
  strong { font-weight:700; } img { display:block; max-width:100%; height:auto; object-fit:contain; margin:0 auto; }
  figure { width:100%; } figcaption,caption,.mv-caption { color:#4c596a; font-size:9.5pt; line-height:1.6; text-align:center; padding:2mm 0; }
  table { border-collapse:collapse; width:100%; table-layout:fixed; font-size:${o.tableFontSize}pt; }
  thead { display:table-header-group; } tfoot { display:table-footer-group; }
  th,td { border:1px solid #bac3ce; padding:2mm 2.5mm; vertical-align:top; overflow-wrap:anywhere; }
  th { background:#edf1f6; font-weight:700; } td > :last-child { margin-bottom:0; }
  tr { break-inside:avoid; }
  pre { padding:3mm; background:#f2f4f7; border:1px solid #d9dfe8; border-radius:4px; white-space:pre-wrap; overflow-wrap:anywhere; tab-size:4; font-size:${o.codeFontSize}pt; line-height:1.6; }
  code { font-family:Consolas,"SFMono-Regular",monospace,MarkVeinCJK; font-size:.9em; }
  pre code { font-size:inherit; white-space:pre-wrap; }
  :not(pre)>code { background:#edf0f4; padding:0 .2em; border-radius:2px; }
  .token.comment,.token.prolog { color:#62736b; } .token.keyword,.token.boolean { color:#7a3891; } .token.string,.token.attr-value { color:#1c6954; } .token.number,.token.function { color:#a24a21; }
  blockquote,.md-callout { border-left:3px solid #a4b5cc; padding:2mm 4mm; background:#f7f9fc; }
  blockquote > :last-child,.md-callout-body > :last-child { margin-bottom:0; }
  .md-callout-head { font-weight:700; } .md-callout-icon { margin-right:2mm; }
  ul,ol { padding-left:7mm; } li { margin:1mm 0; } li p { margin:1mm 0; }
  .mv-list-continuation { list-style-type:none; }
  hr { border:0; border-top:1px solid #cdd4de; margin:5mm 0; }
  .math-block { text-align:center; padding:2mm 0; break-inside:avoid; }
  .katex-display { margin:0 !important; } .katex { font-size:1.1em; }
  .mv-reference-error { color:#b42318; } .mv-continued { margin-top:0; }
  .mv-attachment-note { font-size:9pt; color:#657085; border-top:1px solid #ddd; padding-top:3mm; }
  .mv-missing-image { display:block; width:100%; min-height:18mm; padding:3mm; border:1px dashed #b27935; background:#fff8ec; color:#82541c; font-size:10pt; white-space:normal; overflow-wrap:anywhere; }
  .mv-missing-attachment { color:#82541c; text-decoration:line-through; }
  @media screen { .mv-issue-highlight { outline:3px solid #d48b17 !important; outline-offset:3px; background-color:#fff3cb !important; } }
  mark { background:#fff1a8; } .md-code-actions { display:none; }
  @page { size:${w}mm ${h}mm; margin:0; }
  @media print { html,body { background:white; } .mv-page { margin:0; box-shadow:none; } * { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
  `;
}
