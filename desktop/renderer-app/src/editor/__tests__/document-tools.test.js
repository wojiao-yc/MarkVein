import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTsv, readClipboardTable, clipboardTableMarkdown, pasteTableRectangle } from '../../utils/table-clipboard.js';
import { parseMarkdownTableModel, splitMarkdownTableCells } from '../runtime/table-model.js';
import { parseMarkdownToPreviewDocument } from '../parser/parse-preview-document.js';
import { indexDocumentTools, checkMarkdown, applyDocumentChanges, moveDocumentSection } from '../../utils/document-tools.js';
import { auditDocumentResources } from '../../utils/resource-audit.js';
import { indexDocumentReferences } from '../../utils/document-references.js';

test('Excel TSV preserves quoted newlines, tabs, double quotes and empty final cells', () => {
  assert.deepEqual(parseTsv('A\tB\tC\r\n"two\nlines"\t"a\tb"\t"say ""hi"""\r\nx\t\t\r\n').rows,
    [['A', 'B', 'C'], ['two\nlines', 'a\tb', 'say "hi"'], ['x', '', '']]);
  assert.equal(parseTsv('"unfinished\n').unclosedQuote, true);
  assert.equal(readClipboardTable({ text: 'normal paragraph\nnext line' }), null);
});

test('table paste escapes literal content and preserves ragged extra columns, with generated headers', () => {
  const table = readClipboardTable({ text: 'Title\tValue\nA|B\t<script>x</script>\t"line1\nline2"' });
  assert.deepEqual(table.ragged, [1]);
  const markdown = clipboardTableMarkdown(table, false);
  const model = parseMarkdownTableModel(markdown);
  assert.equal(model.headers.length, 3); assert.equal(model.rows.length, 2);
  assert.equal(model.rows[1][0], 'A\\|B');
  assert.equal(model.rows[1][1], '&lt;script&gt;x&lt;/script&gt;');
  assert.equal(model.rows[1][2], 'line1<br>line2');
  const preview = parseMarkdownToPreviewDocument(markdown);
  assert.equal(preview.blocks?.filter(b => b.type === 'table').length ?? preview.nodes.filter(b => b.type === 'table').length, 1);
});

test('table pipe escaping respects odd and even backslash counts, including a literal ending pipe', () => {
  assert.deepEqual(splitMarkdownTableCells('| a\\|b | c |'), ['a\\|b', 'c']);
  assert.deepEqual(splitMarkdownTableCells('| a\\\\| b |'), ['a\\\\', 'b']);
  assert.deepEqual(splitMarkdownTableCells('a | b\\|'), ['a', 'b\\|']);
});

test('pasting a rectangle expands an existing editable table without losing unaffected cells or alignment', () => {
  const model = parseMarkdownTableModel('| A | B |\n| :--- | ---: |\n| old | keep |');
  const table = readClipboardTable({ text: 'x\ty\nz\tw' });
  const next = parseMarkdownTableModel(pasteTableRectangle(model, table, 1, 1));
  assert.deepEqual(next.headers, ['A', 'B', '']);
  assert.deepEqual(next.rows, [['old', 'x', 'y'], ['', 'z', 'w']]);
  assert.deepEqual(next.alignments, ['left', 'right', '']);
});

test('outline moves preserve child sections, figures, math and reference IDs and renumber references', () => {
  const markdown = 'Preamble\n\n# One\n\n![a](a.png)\n{#fig:a} First\n\n## Child\n\n$$x$$\n\n# Two\n\n![b](b.png)\n{#fig:b} Second\n\nSee [@fig:a].\n';
  const index = indexDocumentTools(markdown);
  const operation = moveDocumentSection(markdown, index.headings, index.headings[0].from, index.headings[2].from, 'after');
  const next = applyDocumentChanges(markdown, operation.changes);
  assert.ok(next.startsWith('Preamble\n\n# Two'));
  assert.ok(next.endsWith('# One\n\n![a](a.png)\n{#fig:a} First\n\n## Child\n\n$$x$$\n\n'));
  assert.equal(indexDocumentReferences(next).byId.get('fig:a').number, 2);
  assert.equal(moveDocumentSection(markdown, index.headings, index.headings[0].from, index.headings[1].from), null);
});

test('inventory and resource locations cover inline, repeated, table and reference-style images, excluding literal code/math', () => {
  const markdown = '# Intro\n\nInline ![a](a.png) and $x+1$.\n\n| A | B |\n| --- | --- |\n| ![b](b.png) | [note](note.md#missing) |\n\n![a][img]\n\n[img]: a.png\n\n[[Other#Title]]\n\n```md\n![literal](none)\n# literal\n```\n\n$$\n![math](none)\n$$\n';
  const index = indexDocumentTools(markdown);
  assert.equal(index.inventory.filter(i => i.kind === 'image').length, 3);
  assert.equal(index.inventory.filter(i => i.kind === 'math').length, 2);
  assert.equal(index.resources.length, 5);
  for (const item of index.resources) assert.ok(markdown.slice(item.from).startsWith(item.kind === 'wiki' ? '[[' : item.kind === 'image' ? '![' : '['));
  assert.equal(index.resources.find(r => r.kind === 'wiki').wiki.anchor, 'Title');
});

test('repair previews preserve all table cells and protect fenced code; applying fixes resolves findings', () => {
  const markdown = '# A\n\n#### Jump\n\n| H | V |\n| - | -: |\n| keep | all | EXTRA |\n| short |\n\n\\[\nx+1\n\\]\n\n```md\n###### literal\n| x | y |\n| - | - |\n```\n';
  const issues = checkMarkdown(markdown, 'en-US');
  assert.deepEqual(issues.map(i => i.code), ['heading-level', 'table-columns', 'math-brackets']);
  const result = applyDocumentChanges(markdown, issues.map(i => i.change));
  assert.ok(result.includes('## Jump')); assert.ok(result.includes('EXTRA'));
  assert.ok(result.includes('$$\nx+1\n$$')); assert.ok(result.includes('###### literal'));
  assert.deepEqual(checkMarkdown(result, 'en-US'), []);
});

test('unclosed code and math fences propose explicit EOF fixes; ambiguous dollars require manual review', () => {
  for (const marker of ['```', '~~~~', '$$']) {
    const text = `# A\n\n${marker}\ncontent\n`;
    const issues = checkMarkdown(text);
    assert.equal(issues.length, 1); assert.equal(issues[0].change.from, text.length);
    assert.equal(checkMarkdown(applyDocumentChanges(text, [issues[0].change])).length, 0);
  }
  const issue = checkMarkdown('Price: $5\n')[0]; assert.equal(issue.code, 'inline-math'); assert.equal(issue.change, undefined);
  assert.throws(() => applyDocumentChanges('abc', [{ from: 0, to: 2, insert: 'x' }, { from: 1, to: 3, insert: 'y' }]));
});

test('resource audit caches repeated paths, verifies cross-file headings, and reports remote and absolute paths distinctly', async () => {
  const markdown = '# Home\n\n![a](ok.png) ![again](ok.png) ![bad](missing.png)\n\n[note](other.md#found) [bad](other.md#absent) [local](#Home)\n\n![remote](https://example.invalid/x.png)\n\n![absolute](file:///C:/images/a.png)\n\n[[Other#Found]]\n';
  const calls = [];
  const results = await auditDocumentResources({ resources: indexDocumentTools(markdown).resources, markdown, currentRelPath: 'home.md', locale: 'en-US', files: [{ relPath: 'other.md', fileName: 'Other.md' }],
    bridge: { readExportAsset: async payload => { calls.push(payload); return payload.src === 'missing.png' ? { ok: false, code: 'ENOENT' } : { ok: true, relPath: payload.src.startsWith('other') ? 'other.md' : '', size: 42 }; } },
    dataBridge: { readWorkspaceFile: async () => ({ ok: true, content: '# Found\n' }) } });
  assert.equal(calls.filter(c => c.src === 'ok.png').length, 1);
  assert.ok(calls.every(c => c.statOnly)); assert.ok(!calls.some(c => c.src.startsWith('https')));
  assert.equal(results.filter(r => r.status === 'warning').length, 3);
  assert.equal(results.filter(r => r.status === 'unchecked').length, 1);
  assert.equal(results.find(r => r.kind === 'wiki').status, 'ok');
});

test('resource checks cancel without publishing a stale result', async () => {
  const controller = new AbortController(); controller.abort();
  await assert.rejects(auditDocumentResources({ resources: [{ kind: 'image', src: 'x.png' }], markdown: '', currentRelPath: '', signal: controller.signal }), { name: 'AbortError' });
  const results = await auditDocumentResources({ resources: indexDocumentTools('![empty]()').resources, markdown: '', currentRelPath: '', locale: 'en-US' });
  assert.equal(results[0].message, 'Resource path is empty');
});

test('ambiguous table separators and math boundaries are reported without destructive guesses; HTML remains literal', () => {
  const source = '| A | B |\n| 1 | 2 |\n\n$$x+1\n\n<pre>\n```\n| A | B |\n| no | delimiter |\n</pre>\n';
  const issues = checkMarkdown(source, 'en-US');
  assert.deepEqual(issues.map(i => i.code), ['table-separator', 'math-boundary']);
  assert.ok(issues.every(i => !i.change));
  assert.equal(indexDocumentTools('$![literal](none.png)$\n').resources.length, 0);
});
