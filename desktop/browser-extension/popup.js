const t = (zh, en) => chrome.i18n.getUILanguage().startsWith('zh') ? zh : en;
const el = id => document.getElementById(id);
el('subtitle').textContent = t('把回答变成可交付的文档', 'Turn answers into documents');
el('hint').textContent = t('选择单条回答或多轮消息。仅采集当前网页已加载的内容；也支持先在页面中选中文字。', 'Choose answers or conversation turns. Only loaded content is captured; you can also select text on the page first.');
el('latest').textContent = t('最新回答', 'Latest answer'); el('all').textContent = t('全部消息', 'All messages'); el('none').textContent = t('清空', 'Clear');
el('collect').textContent = t('收进 MarkVein', 'Collect into MarkVein');
el('setup-title').textContent = t('首次连接桌面应用', 'Connect desktop app');
el('setup').textContent = t('复制下面的扩展 ID，在 MarkVein → 设置 → 通用 → 回答导入中连接。', 'Copy this extension ID into MarkVein → Settings → General → Answer import, then connect.');
el('extension-id').textContent = chrome.runtime.id;
el('setup-note').textContent = t('仅本机通信，不上传至第三方。连接后支持自动启动桌面应用；扩展需固定在当前安装目录。', 'Local communication only; no third-party upload. Can launch the desktop app after connection. Keep this extension folder in place.');
let snapshot, tabId;
const selected = () => [...document.querySelectorAll('#turns input:checked')].map(input => snapshot.turns[Number(input.value)]);
const update = () => { el('collect').disabled = !selected().length; };
const choose = predicate => { [...document.querySelectorAll('#turns input')].forEach(input => { input.checked = predicate(snapshot.turns[Number(input.value)], Number(input.value)); }); update(); };
el('none').onclick = () => choose(() => false); el('all').onclick = () => choose(turn => !turn.selection);
el('latest').onclick = () => { const last = snapshot.turns.findLastIndex(turn => turn.role === 'assistant' && !turn.selection); choose((_, i) => i === last); };
el('turns').onchange = update;
async function init() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); tabId = tab.id;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['capture.js'] });
    const result = await chrome.scripting.executeScript({ target: { tabId }, func: () => globalThis.markveinCapture.capture() });
    snapshot = result[0].result; el('site').textContent = `${new URL(snapshot.sourceUrl).hostname} · ${snapshot.adapter}`;
    if (!snapshot.turns.length) throw new Error(t('未识别到回答。请先在网页选中要导入的内容，再打开扩展。', 'No answers recognized. Select content on the page, then open this extension again.'));
    snapshot.turns.forEach((turn, index) => {
      const label = document.createElement('label'), input = document.createElement('input'), body = document.createElement('div'), title = document.createElement('strong'), excerpt = document.createElement('small');
      input.type = 'checkbox'; input.value = index; title.textContent = turn.selection ? t('页面选区', 'Page selection') : `${index + 1}. ${turn.role === 'user' ? t('提问', 'User') : t('回答', 'Assistant')}`;
      excerpt.textContent = turn.text.slice(0, 160); body.append(title, excerpt); label.append(input, body); el('turns').append(label);
    });
    if (snapshot.turns[0].selection) choose(turn => turn.selection); else el('latest').click();
  } catch (error) { el('status').textContent = error.message; }
}
el('collect').onclick = async () => {
  const turns = selected(); el('collect').disabled = true; el('status').textContent = t('采集图片并发送到桌面端…', 'Collecting images and sending to desktop…');
  try {
    if (turns.length > 100) throw new Error(t('每次最多 100 条消息，请分批导入。', 'Import up to 100 messages at a time.'));
    const result = await chrome.scripting.executeScript({ target: { tabId }, func: async turns => ({ url: location.href, ...await globalThis.markveinCapture.assets(turns) }), args: [turns] });
    const captured = result[0].result;
    if (captured.url !== snapshot.sourceUrl) throw new Error(t('网页已切换，请重新打开扩展。', 'The page changed. Reopen the extension.'));
    const payload = { version: 1, type: 'capture', title: snapshot.title, sourceUrl: snapshot.sourceUrl, turns, assets: captured.assets, captureWarnings: [...snapshot.warnings, ...captured.warnings] };
    if (new TextEncoder().encode(JSON.stringify(payload)).length > 24 * 1024 * 1024) throw new Error(t('内容超过 24 MB，请减少选中的消息。', 'Capture exceeds 24 MB. Select fewer messages.'));
    const response = await chrome.runtime.sendMessage({ type: 'collect', payload });
    if (!response?.ok) throw new Error(response?.error || 'No response from MarkVein');
    el('status').textContent = t('已送达 MarkVein，请在桌面端预览并完成导入。', 'Delivered to MarkVein. Review and finish importing in the desktop app.');
  } catch (error) { el('status').textContent = `${error.message}\n${t('若未连接，请展开下方的首次连接说明。', 'If not connected, follow the connection instructions below.')}`; }
  finally { update(); }
};
init();
