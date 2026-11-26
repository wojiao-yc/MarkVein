import test from 'node:test';
import assert from 'node:assert/strict';
import { indexDocumentTools, checkMarkdown, applyDocumentChanges } from '../../utils/document-tools.js';
import { groupDocumentResources, matchesDocumentQuery, documentSourceContext, buildDocumentFixPreview } from '../../utils/document-tools-view.js';

test('resource groups prioritize warnings and preserve searchable, exact repeated source positions', () => {
  const markdown = '# First\n\n[One](asset.txt)\n\n# Appendix\n\n[Two](asset.txt) ![Image](asset.txt)\n\n[Bad](missing.txt)\n';
  const resources = indexDocumentTools(markdown).resources.map(item => ({ ...item, status: item.src === 'missing.txt' ? 'warning' : 'ok' }));
  const groups = groupDocumentResources([...resources, resources[0]]);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].src, 'missing.txt');
  const repeated = groups.find(group => group.locations.length === 2);
  assert.ok(matchesDocumentQuery(repeated, 'ASSET appendix'));
  assert.equal(matchesDocumentQuery(repeated, 'asset nonexistent'), false);
  assert.ok(markdown.slice(repeated.locations[1].from).startsWith('[Two]'));
  assert.equal(repeated.locations[1].line, 7);
  assert.equal(resources[0].locations, undefined, 'grouping must not mutate the source index');
});

test('source context highlights the target line and bounds/redacts long embedded content', () => {
  const markdown = '# Context\n\none\n\n![x](data:image/png;base64,' + 'A'.repeat(1600) + ')\n\nlast';
  const context = documentSourceContext(indexDocumentTools(markdown).lines, 5);
  assert.deepEqual(context.map(line => line.number), [3, 4, 5, 6, 7]);
  assert.deepEqual(context.filter(line => line.target).map(line => line.number), [5]);
  assert.ok(context[2].text.includes('data:…'));
  assert.ok(context.every(line => line.text.length <= 400));
});

test('repair diffs show complete affected source lines for partial heading edits and EOF insertions', () => {
  const markdown = '# Start\n\n#### Jump\n\n```js\nconst value = 1;\n';
  const issues = checkMarkdown(markdown);
  const heading = buildDocumentFixPreview(markdown, issues[0].change);
  assert.deepEqual(heading.before, [{ number: 3, text: '#### Jump', changed: true }]);
  assert.deepEqual(heading.after, [{ number: 3, text: '## Jump', changed: true }]);
  const eof = buildDocumentFixPreview(markdown, issues[1].change);
  assert.ok(eof.after.some(line => line.text === '```' && line.changed));
  assert.ok(!eof.before.some(line => line.text === 'const value = 1;' && line.changed));
  assert.equal(heading.truncated, false);
});

test('large repair previews stay bounded while the complete edit retains all cells', () => {
  const markdown = '# Table\n\n| A | B |\n| - | - |\n' + Array.from({ length: 120 }, (_, i) => `| row ${i} | ${i === 5 ? 'X'.repeat(1500) : 'keep'} | extra |`).join('\n');
  const change = checkMarkdown(markdown).find(issue => issue.code === 'table-columns').change;
  const preview = buildDocumentFixPreview(markdown, change);
  assert.equal(preview.truncated, true);
  assert.ok(preview.before.length <= 80 && preview.after.length <= 80);
  assert.ok([...preview.before, ...preview.after].every(line => line.text.length <= 1200));
  const fixed = applyDocumentChanges(markdown, [change]);
  assert.ok(fixed.includes('row 119') && fixed.includes('X'.repeat(1500)));
  assert.deepEqual(checkMarkdown(fixed), []);
});
