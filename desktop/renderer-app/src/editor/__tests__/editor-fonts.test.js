import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEditorFonts, editorFontStyle, normalizeEditorFonts } from '../../utils/editor-fonts.js';
test('font preferences survive reload and reject corrupt or unknown stored values', () => {
  assert.deepEqual(loadEditorFonts({ getItem: () => '{invalid' }), { body: 'theme', code: 'theme' });
  assert.deepEqual(loadEditorFonts({ getItem: () => '{"body":"serif","code":"consolas"}' }), { body: 'serif', code: 'consolas' });
  assert.deepEqual(normalizeEditorFonts({ body: 'unknown', code: 'bad; color:red' }), { body: 'theme', code: 'theme' });
  assert.deepEqual(loadEditorFonts({ getItem: () => { throw new Error('Denied'); } }), { body: 'theme', code: 'theme' });
});
test('body and code font overrides are independent and theme defaults remove them', () => {
  const style = editorFontStyle({ body: 'kai', code: 'theme' });
  assert.ok(style['--yc-font-body'].includes('KaiTi'));
  assert.equal(style['--yc-font-heading'], style['--yc-font-body']);
  assert.equal(style['--yc-font-code'], undefined);
  assert.equal(style['--yc-font-ui'], undefined);
  assert.ok(editorFontStyle({ code: 'consolas' })['--yc-font-code'].startsWith('Consolas'));
  assert.deepEqual(editorFontStyle({ body: 'theme', code: 'theme' }), {});
});
