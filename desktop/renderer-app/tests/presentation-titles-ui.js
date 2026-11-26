const assert = (value, message) => { if (!value) throw new Error(message); };

export async function runPresentationTitles({ state, settle, load }) {
  const results = [];
  const source = '# Markdown ==编辑器==测试*文档*\n\n正文。\n\n# **第二章** · `code` · $E=mc^2$\n\n第二章正文。\n\n# [资料](https://example.com) · <em onclick="alert(1)">强调</em>\n\n第三章正文。\n';
  try {
    state.appLanguage = 'zh-CN'; state.activeThemeId = 'mist-pine';
    state.collapseStepsSidebarInView = false; state.collapseHeaderInView = false;
    state.isSidebarHidden = false;
    await load(source);
    const outline = [...document.querySelectorAll('.inspector-outline-title')];
    assert(outline[0]?.querySelector('mark')?.textContent === '编辑器' && outline[0]?.querySelector('em')?.textContent === '文档', 'preview TOC displays raw highlight or emphasis');
    assert(outline[1]?.querySelector('strong') && outline[1]?.querySelector('code') && outline[1]?.querySelector('.katex'), 'preview TOC omits mixed formatting');
    assert(outline[2]?.textContent === '资料 · 强调' && !outline[2].querySelector('a,[onclick]'), 'preview TOC contains active document markup');
    outline[1].querySelector('code').click(); await settle(250);
    assert(state.editorSelection.head === source.indexOf('# **第二章**'), 'clicking formatted outline content did not locate the chapter');
    assert(state.documentMarkdown === source, 'formatted outline navigation changed source');
    await window.documentToolsTest.screenshot('preview-title-formatting');
    outline[0].click(); await settle(200);
    document.querySelectorAll('.mode-switch-btn')[2].click(); await settle(600);
    const header = () => document.querySelector('.viewer-header-shell .presentation-heading');
    const items = () => [...document.querySelectorAll('.nav-display-item')];
    assert(header()?.querySelector('em')?.textContent === '文档', 'top title displays raw emphasis');
    assert(items()[0]?.querySelector('em')?.textContent === '文档', 'TOC displays raw emphasis');
    assert(header()?.querySelector('mark')?.textContent === '编辑器', 'top title displays raw highlight');
    await window.documentToolsTest.screenshot('presentation-title-emphasis');
    items()[1].click(); await settle(450);
    for (const label of [header(), items()[1].querySelector('.presentation-heading')]) {
      assert(label.querySelector('strong')?.textContent === '第二章' && label.querySelector('code')?.textContent === 'code' && label.querySelector('.katex'), 'mixed heading formatting is missing');
    }
    assert(header().innerHTML === items()[1].querySelector('.presentation-heading').innerHTML, 'header and TOC disagree after paging');
    assert(state.viewModeMarkdown.includes('第二章正文'), 'TOC click did not navigate to the chapter');
    await window.documentToolsTest.screenshot('presentation-title-math');
    state.collapseStepsSidebarInView = true; state.collapseHeaderInView = true; await settle(180);
    state.collapseStepsSidebarInView = false; state.collapseHeaderInView = false; state.appLanguage = 'en-US'; await settle(350);
    assert(header().querySelector('.katex') && items()[1].querySelector('.katex'), 'collapse or language switch lost title formatting');
    items()[2].click(); await settle(350);
    assert(header().textContent === '资料 · 强调' && !header().querySelector('a,[onclick]'), 'title contains active document markup');
    assert(state.documentMarkdown === source, 'presentation navigation changed source');
    await state.setWorkspaceMode('preview'); await settle(450);
    state.updateMarkdown(source.replace('测试*文档*', '更新**文档**')); await settle(350);
    await state.setWorkspaceMode('view'); await settle(450);
    items()[0].click(); await settle(300);
    assert(header().querySelector('strong')?.textContent === '文档' && header().textContent.includes('更新'), 'returning from editing shows a stale title');
    results.push({ name: 'preview outline and presentation titles render inline Markdown, stay inert and update through navigation and edit round trips', passed: true });
  } catch (error) {
    results.push({ name: 'presentation titles', passed: false, error: error.stack });
  } finally {
    await state.setWorkspaceMode('preview'); await settle(400);
  }
  return results;
}
