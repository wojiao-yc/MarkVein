// Injected after an explicit extension click. No persistent content scripts,
// background page monitoring or access to a site's JavaScript state.
(() => {
  function capture() {
    const selection = window.getSelection(), selectionHtml = selection?.rangeCount && !selection.isCollapsed ? (() => { const div = document.createElement('div'); div.append(selection.getRangeAt(0).cloneContents()); return div; })() : null;
    let nodes = [...document.querySelectorAll('[data-message-author-role="assistant"],[data-message-author-role="user"]')], adapter = 'ChatGPT';
    if (!nodes.length) { nodes = [...document.querySelectorAll('[data-role="assistant"],[data-role="user"],[data-message-role="assistant"],[data-message-role="user"]')]; adapter = 'Semantic messages'; }
    if (!nodes.length) { nodes = [...document.querySelectorAll('.ds-markdown')]; adapter = 'DeepSeek'; }
    if (!nodes.length) { nodes = [...document.querySelectorAll('main article .markdown, main .markdown-body')]; adapter = 'Markdown answers'; }
    nodes = nodes.filter(node => node.getClientRects().length && !nodes.some(other => other !== node && other.contains(node)));
    const turn = (node, index, isSelection = false) => {
      const role = isSelection ? 'assistant' : node.getAttribute('data-message-author-role') || node.getAttribute('data-role') || node.getAttribute('data-message-role') || 'assistant';
      const content = node.querySelector('.markdown,.ds-markdown,.markdown-body') || node;
      const clone = content.cloneNode(true);
      clone.querySelectorAll('img').forEach(image => { const live = [...content.querySelectorAll('img')][[...clone.querySelectorAll('img')].indexOf(image)]; image.setAttribute('src', live?.currentSrc || image.getAttribute('src') || image.getAttribute('data-src') || ''); image.removeAttribute('srcset'); });
      clone.querySelectorAll('a[href]').forEach(link => { try { link.setAttribute('href', new URL(link.getAttribute('href'), location.href).href); } catch {} });
      clone.querySelectorAll('button,[role="button"],script:not([type^="math/tex"]),style').forEach(element => element.remove());
      return { index, role: role === 'user' ? 'user' : 'assistant', selection: isSelection, html: clone.innerHTML, text: content.innerText || content.textContent || '' };
    };
    const turns = nodes.map((node, index) => turn(node, index));
    if (selectionHtml) turns.unshift(turn(selectionHtml, -1, true));
    const warnings = [];
    if (turns.length && !turns.some(item => item.role === 'user')) warnings.push('Only answer blocks were recognized; select any missing user text on the page separately. / 仅识别到回答；遗漏的提问可在网页中选中文字后单独采集。');
    if (document.querySelector('[data-is-streaming="true"],button[data-testid="stop-button"],button[aria-label="Stop generating"]')) warnings.push('The answer may still be generating. / 回答可能尚未生成完毕。');
    return { title: document.title, sourceUrl: location.href, adapter, turns, warnings };
  }
  async function assets(turns) {
    const urls = new Set();
    for (const turn of turns) { const doc = new DOMParser().parseFromString(turn.html, 'text/html'); doc.querySelectorAll('img[src]').forEach(image => { try { urls.add(new URL(image.getAttribute('src'), location.href).href); } catch {} }); }
    const captured = [], warnings = []; let total = 0;
    const pending = [...urls].slice(0, 200); const deadline = Date.now() + 20000;
    if (urls.size > 200) warnings.push('More than 200 images; import fewer turns. / 图片超过 200 张，请分批导入。');
    await Promise.all(Array.from({ length: Math.min(4, pending.length) }, async () => {
      while (pending.length) {
        const src = pending.shift();
        if (!/^https?:|^blob:|^data:image\//i.test(src)) continue;
        try {
          if (/^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,/i.test(src)) {
            const size = src.length * .75;
            if (size > 10 * 1024 * 1024 || total + size > 15 * 1024 * 1024) throw new Error('Image size limit');
            total += size; captured.push({ src, dataUrl: src }); continue;
          }
          if (Date.now() >= deadline) throw new Error('Image capture time limit');
          const response = await fetch(src, { credentials: 'same-origin', signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const type = response.headers.get('content-type')?.split(';')[0] || '';
          if (!/^image\/(?:png|jpe?g|gif|webp|avif|bmp)$/.test(type) || Number(response.headers.get('content-length')) > 10 * 1024 * 1024) throw new Error('Image type or size');
          const reader = response.body.getReader(), chunks = []; let size = 0;
          while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; total += value.byteLength; if (size > 10 * 1024 * 1024 || total > 15 * 1024 * 1024) { await reader.cancel(); throw new Error('Image size limit'); } chunks.push(value); }
          const blob = new Blob(chunks, { type });
          const dataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
          captured.push({ src, dataUrl });
        } catch { warnings.push(`Image will be retried by MarkVein / 图片交由桌面端重试: ${src.slice(0, 140)}`); }
      }
    }));
    return { assets: captured, warnings: warnings.slice(0, 30) };
  }
  globalThis.markveinCapture = { capture, assets };
})();
