import test from 'node:test';
import assert from 'node:assert/strict';
import { indexDocumentReferences, referencesToMarkdown } from '../../utils/document-references.js';

test('stable labels update forward references after reorder without rewriting source', () => {
  const a = '![A](a.png)\n{#fig:a} 架构 A\n\n', b = '![B](b.png)\n{#fig:b} 架构 B\n\n';
  const text = '参见 [@fig:b] 和 [@fig:a]。\n\n';
  assert.deepEqual(indexDocumentReferences(text+a+b).refs.map(r=>r.target.label), ['图 2', '图 1']);
  const reordered = indexDocumentReferences(text+b+a);
  assert.deepEqual(reordered.refs.map(r=>r.target.label), ['图 1', '图 2']);
  assert.equal(reordered.byId.get('fig:a').caption,'架构 A');
  assert.match(referencesToMarkdown(text+b+a),/href="#mv-ref-fig-b">图 1<\/a>/);
});
test('code, formulas and escaped references stay literal; figure/table/equation counters are independent', () => {
  const md = '```md\n![fake](a.png)\n{#fig:fake}\n[@fig:missing]\n```\n\n`[@fig:code]` \\[@fig:escaped]\n\n    [@fig:indented]\n\n$$ x=1 $$\n{#eq:x}\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n{#tbl:data}\n\n![A](a.png)\n{#fig:a}\n\n[@eq:x] [@tbl:data] [@fig:a]';
  const index = indexDocumentReferences(md);
  assert.deepEqual(index.entries.map(e=>e.label), ['公式 1','表 1','图 1']);
  assert.equal(index.refs.length,3); assert.deepEqual(index.issues,[]);
});
test('duplicate, missing and unattached labels are diagnosed instead of retargeting', () => {
  const index = indexDocumentReferences('![A](a.png)\n{#fig:a}\n\n![B](b.png)\n{#fig:a}\n\n{#eq:no}\n\n[@fig:a] [@fig:no]');
  assert.equal(index.byId.get('fig:a'),null);
  assert.ok(index.issues.some(i=>i.code==='duplicate-label'));
  assert.ok(index.issues.some(i=>i.code==='orphan-label'));
  assert.equal(index.issues.filter(i=>i.code==='missing-reference').length,2);
});
