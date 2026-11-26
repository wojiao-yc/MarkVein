import { StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

const textRun = Decoration.mark({ class: 'cm-text-run' });
const textRuns = state => state.doc.length
  ? Decoration.set([textRun.range(0, state.doc.length)])
  : Decoration.none;

// A Markdown line can have heading/code fonts and paragraph padding. CM's
// plain-text fast path otherwise samples such a line as the default font,
// changing estimates for the entire unseen document on viewport changes.
// An outer text mark makes it use its normal, unstyled .cm-line measuring
// element instead. Actual rendered block heights are still measured normally.
export const textMetricsExtension = StateField.define({
  create: textRuns,
  update: (value, transaction) => transaction.docChanged ? textRuns(transaction.state) : value,
  provide: field => EditorView.outerDecorations.from(field)
});
