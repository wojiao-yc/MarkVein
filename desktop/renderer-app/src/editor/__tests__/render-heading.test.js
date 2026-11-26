import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHeadingToHtml as render } from '../../utils/render-heading.js';

test('heading labels preserve nested emphasis, code, marks, deletion and entities', () => {
  assert.equal(render('Markdown 编辑器测试*文档*'), 'Markdown 编辑器测试<em>文档</em>');
  assert.equal(render('**粗体 *强调*** · ~~删除~~ · ==高亮== · `a < b` &amp; C'),
    '<strong>粗体 <em>强调</em></strong> · <del>删除</del> · <mark>高亮</mark> · <code>a &lt; b</code> &amp; C');
});

test('inline formula delimiters render with KaTeX while code and escaped dollars stay literal', () => {
  for (const source of ['$E=mc^2$', '$$x+1$$', '\\(a^2+b^2\\)']) assert.match(render(source), /class="katex"/);
  assert.equal(render('`$x$` · \\$literal · $unclosed'), '<code>$x$</code> · $literal · $unclosed');
  assert.doesNotThrow(() => render('$\\invalidCommand{x}$'));
});

test('navigation link and image labels render without active links or resource loads', () => {
  assert.equal(render('[**资料**](https://example.com) ![图片](file:///missing.png)'), '<strong>资料</strong> 图片');
  assert.equal(render('[link](javascript:alert%281%29)'), 'link');
});

test('heading HTML preserves only inert formatting without document attributes', () => {
  const html = render('<em onclick="alert(1)" style="position:fixed">标题</em><img src=x onerror="alert(1)"><script>alert(1)</script><iframe src="https://example.com"></iframe>');
  assert.match(html, /^<em>标题<\/em>/);
  assert.doesNotMatch(html, /<(?:script|iframe|img)|onclick|onerror|style=/);
  assert.doesNotMatch(render('$\\href{javascript:alert(1)}{x}$'), /href=/);
});
