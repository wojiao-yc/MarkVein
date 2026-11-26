import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkdownTableModel, serializeMarkdownTableModel, moveMarkdownTableRow } from "../runtime/table-model.js";

test("parseMarkdownTableModel reads alignment, rows, and indentation", () => {
  const raw = [
    "  | Name | Score |",
    "  | :--- | ---: |",
    "  | Alice | 10 |",
    "  | Bob | 20 |"
  ].join("\n");

  const model = parseMarkdownTableModel(raw);

  assert.deepEqual(model, {
    headers: ["Name", "Score"],
    alignments: ["left", "right"],
    rows: [
      ["Alice", "10"],
      ["Bob", "20"]
    ],
    indent: "  "
  });
});

test("serializeMarkdownTableModel normalizes cell content and preserves indent", () => {
  const serialized = serializeMarkdownTableModel({
    headers: [" Name ", "Score"],
    alignments: ["left", "right"],
    rows: [["Alice\nSmith", " 10 "]],
    indent: "    "
  });

  assert.equal(
    serialized,
    [
      "    | Name | Score |",
      "    | :--- | ---: |",
      "    | Alice Smith | 10 |"
    ].join("\n")
  );
});

test("parseMarkdownTableModel rejects incomplete tables", () => {
  assert.equal(parseMarkdownTableModel("| only one line |"), null);
  assert.equal(parseMarkdownTableModel("| A | B |\n| nope | nope |"), null);
});

test('row reordering includes the header and preserves every cell and column alignment', () => {
  const original = parseMarkdownTableModel('  | **Name** | Value |\n  | :--- | ---: |\n  | Alpha | $a^2$ |\n  | Beta | `code` |');
  const snapshot = structuredClone(original);
  const promoted = moveMarkdownTableRow(original, 2, 0);
  assert.deepEqual(promoted.headers, ['Beta', '`code`']);
  assert.deepEqual(promoted.rows, [original.headers, original.rows[0]]);
  assert.deepEqual(promoted.alignments, ['left', 'right']);
  assert.deepEqual(parseMarkdownTableModel(serializeMarkdownTableModel(promoted)), promoted);
  assert.deepEqual(moveMarkdownTableRow(promoted, 0, 2), original);
  assert.deepEqual(original, snapshot);
});
