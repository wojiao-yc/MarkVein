import { buildExportDocument } from '../src/export/build-export.js';
import { normalizeExportOptions, PAPER_SIZES } from '../src/export/export-style.js';
import { createApp, nextTick } from 'vue';
import ExportDialog from '../src/components/ExportDialog.vue';
const assert = (ok, message) => { if (!ok) throw Error(message); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const warningSource = legacyUrl => `# First section

\`\`\`md
![Example only](missing.png)
\`\`\`

![First missing diagram](missing.png)

${'Long text should be preserved across pages. '.repeat(250)}

## Later section

![Second missing diagram](missing.png)

[Data file](missing.csv)

![Broken inline image](data:image/png;base64,bm90LWFuLWltYWdl)

Reference [@eq:absent].

![Legacy image](${legacyUrl})

| Key | Content |
| --- | --- |
| TALL-ROW | ${'Oversized row content '.repeat(450)} |
| LAST-ROW | preserved |
`;

export async function checkFlexible(root, legacyUrl) {
  const markdown = warningSource(legacyUrl);
  const result = await buildExportDocument({ markdown, title:'Flexible export', locale:'en-US', currentRelPath:'report.md', workspaceRootPath:root, bridge:window.exportBridge,
    options:{paper:'Letter',landscape:true,margin:7.5,fontSize:12.5,lineHeight:1.3,paragraphSpacing:4.25,tableFontSize:10.25,codeFontSize:10.5,footer:false} });
  assert(!result.issues.some(i => i.blocking), JSON.stringify(result.issues));
  const missing = result.issues.filter(i => i.code === 'missing-image');
  assert(missing.length === 1 && missing[0].locations.length === 2, 'duplicate resource diagnostics not grouped');
  const locations = missing[0].locations;
  assert(locations.every(l => l.page && l.line && l.target && l.heading && l.excerpt), JSON.stringify(locations));
  for (const [i, label] of ['First missing diagram','Second missing diagram'].entries()) {
    assert(locations[i].line === markdown.slice(0,markdown.indexOf(`![${label}]`)).split('\n').length, `wrong source line for ${label}`);
  }
  assert(locations[1].page > locations[0].page && locations[1].heading === 'Later section', 'later occurrence points to wrong page/section');
  const parsed = new DOMParser().parseFromString(result.html,'text/html');
  assert(parsed.querySelectorAll('.mv-missing-image').length === 3, 'missing/broken image placeholders absent');
  assert([...parsed.images].every(i => i.src.startsWith('data:image/')), 'legacy image was not embedded');
  assert(parsed.querySelectorAll('img').length === 1, 'legacy image missing');
  assert(parsed.body.textContent.includes('[Missing attachment]') && parsed.body.textContent.includes('LAST-ROW'), 'fallback lost visible content');
  assert(result.issues.some(i => i.code === 'oversized-row' && !i.blocking), 'oversized row did not recover');
  assert(result.options.fontSize === 12.5 && result.options.margin === 7.5 && result.options.lineHeight === 1.3, 'custom numbers snapped to old presets');
  const pdf = await window.exportBridge.saveDocumentExport({...result,format:'pdf'}), html = await window.exportBridge.saveDocumentExport({...result,format:'html'});
  assert(pdf.ok && html.ok, pdf.error || html.error);
  const paperChecks=[];
  for (const paper of Object.keys(PAPER_SIZES)) {
    const r = await buildExportDocument({markdown:'# Paper check\n\nBody text.',paper,title:'Paper check',bridge:window.exportBridge,options:{paper,margin:40,fontSize:24,lineHeight:3,footer:false}});
    assert(!r.issues.some(i=>i.blocking), `${paper}: ${JSON.stringify(r.issues)}`); paperChecks.push(paper);
  }
  assert(normalizeExportOptions({margin:Infinity,fontSize:100,lineHeight:0,paper:'invalid'}).margin === 16, 'invalid input not normalized');
  window.flexibleSource = markdown;
  return { pageCount:result.pageCount,pdfPath:pdf.filePath,htmlPath:html.filePath,locations,groupedMissingImages:true,legacyImageEmbedded:true,warningExport:true,paperChecks,options:result.options };
}

export async function checkFlexibleDialog(root) {
  const mount = document.createElement('div'); document.body.append(mount); let located;
  const app = createApp(ExportDialog,{markdown:window.flexibleSource,title:'Warnings and custom layout',locale:'en-US',currentRelPath:'report.md',workspaceRootPath:root,bridge:window.exportBridge,onLocateSource:location=>{located=location;}});
  app.mount(mount);
  async function ready() {
    for(let i=0;i<600;i++){await sleep(50);if(document.querySelector('.export-preview[aria-busy="false"]'))break;}
    const buttons=[...document.querySelectorAll('.export-actions button')];
    assert(buttons.length===2&&buttons.every(b=>!b.disabled), document.querySelector('.export-preview')?.textContent || 'warning export disabled');
  }
  await ready();
  for(const [key,value] of [['paper','A5'],['margin','8.5'],['fontSize','14'],['lineHeight','1.25'],['paragraphSpacing','2.5']]) {
    const input=document.querySelector(`[data-option="${key}"]`);input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  await nextTick();await ready();
  assert(document.querySelector('.export-warning-summary'), 'no explanation that warnings allow export');
  document.querySelector('[data-panel="checks"]').click();await nextTick();
  const locationButtons=[...document.querySelectorAll('.export-issue-location button')];
  locationButtons.find(b=>b.textContent.includes('Locate')).click();
  const frame=document.querySelector('.export-preview iframe');
  assert(frame.contentDocument.querySelector('.mv-issue-highlight'), 'issue target not highlighted');
  locationButtons.find(b=>b.textContent.includes('Source line')).click();
  assert(located?.from != null && located.line, 'source location event missing');
  document.querySelector('.export-actions .is-primary').click();
  for(let i=0;i<400&&!document.querySelector('.export-actions [role="status"]').textContent.includes('Saved:');i++)await sleep(50);
  assert(document.querySelector('.export-actions [role="status"]').textContent.includes('Saved:'), 'warning PDF did not save from UI');
  document.querySelector('.export-options').scrollTop=0;
  document.querySelector('[data-panel="layout"]').click();await nextTick();
  window.closeFlexibleDialog=()=>{app.unmount();mount.remove();};
  return {customInputs:true,warningButtonsEnabled:true,previewHighlight:true,sourceLocation:true,savedWithWarnings:true};
}
