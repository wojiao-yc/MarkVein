import test from 'node:test';
import assert from 'node:assert/strict';
import { ChangeSet } from '@codemirror/state';
import { remapSpecialBlockStateKey } from '../parser/parse-special-blocks.js';

test('inserting before a block moves its expansion and image width identity', () => {
  const changes = ChangeSet.of({ from: 5, insert: 'prefix\n\n' }, 30);
  for (const type of ['image', 'math_block', 'table']) {
    assert.equal(remapSpecialBlockStateKey(`${type}:5`, changes), `${type}:13`);
    assert.equal(remapSpecialBlockStateKey(`${type}:2`, changes), `${type}:2`);
  }
});

test('replacing block source retains identity at the beginning, including undo', () => {
  const changes = ChangeSet.of({ from: 5, to: 20, insert: 'new source' }, 30);
  assert.equal(remapSpecialBlockStateKey('table:5', changes), 'table:5');
  assert.equal(remapSpecialBlockStateKey('image:25', changes), 'image:20');
  const removePrefix = ChangeSet.of({ from: 5, to: 13 }, 38);
  assert.equal(remapSpecialBlockStateKey('math_block:13', removePrefix), 'math_block:5');
});
