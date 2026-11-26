import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { openSearchPanel } from "@codemirror/search";
import { isolateHistory } from '@codemirror/commands';
import { EditorView } from "@codemirror/view";
import { createEditorState } from "./create-state.js";
import { createEditorView } from "./create-view.js";
import { coreExtensions } from "../extensions/core.js";
import { textMetricsExtension } from "../extensions/text-metrics.js";
import { scrollbarExtension } from "../extensions/scrollbar.js";
import { markdownExtensions } from "../extensions/markdown.js";
import { codeBlockHighlightExtensions } from "../extensions/code-block-highlight.js";
import {
  presentationEnabledFacet,
  documentLocaleFacet,
  presentationExtensions,
  setPresentationEnabledEffect
} from "../extensions/presentation.js";
import { contextMenuExtensions } from "../extensions/context-menu.js";
import { createWikiLinkEventExtensions } from "../extensions/wikilink-events.js";
import { createWikiLinkAutocompleteExtension, setWikilinkLocaleText } from "../extensions/wikilink-autocomplete.js";
import { createEditorThemeExtension } from "../extensions/theme.js";
import { normalizeMarkdownDocument } from "../../utils/markdown-normalize.js";
import { normalizeLocale } from '../../utils/locale.js';
import { captureScrollAnchor, scrollEffectsForAnchor, scrollAnchorExtensions } from "../runtime/scroll-anchor.js";

export { setWikilinkLocaleText };

export const createMarkdownEditor = ({
  parent,
  doc = "",
  dark = false,
  readOnly = false,
  presentationEnabled = true,
  locale = 'zh-CN',
  onChange = null,
  onSelectionChange = null,
  onWikiLinkActivate = null,
  onExternalLinkActivate = null,
  onWikiLinkSuggestionSelect = null,
  getWikiLinkCurrentRelPath = () => "",
  getWikiLinkMarkdownFiles = () => [],
  getWikiLinkSuggestions = () => []
}) => {
  const normalizedDoc = normalizeMarkdownDocument(doc);
  const themeCompartment = new Compartment();
  const localeCompartment = new Compartment();
  const editableCompartment = new Compartment();
  const wikiLinkEventConfig = createWikiLinkEventExtensions({
    getCurrentRelPath: getWikiLinkCurrentRelPath,
    getMarkdownFiles: getWikiLinkMarkdownFiles,
    onWikiLinkActivate,
    onExternalLinkActivate
  });
  const wikiLinkAutocompleteExtension = createWikiLinkAutocompleteExtension({
    getSuggestions: getWikiLinkSuggestions,
    onSelectSuggestion: onWikiLinkSuggestionSelect
  });
  const updateListener = EditorView.updateListener.of((update) => {
    if ((update.selectionSet || update.docChanged) && typeof onSelectionChange === "function") {
      const mainSelection = update.state.selection.main;
      onSelectionChange({
        anchor: mainSelection.anchor,
        head: mainSelection.head
      }, update);
    }
    if (!update.docChanged || typeof onChange !== "function") {
      return;
    }
    onChange(update.state.doc.toString(), update);
  });

  const state = createEditorState({
    doc: normalizedDoc,
    extensions: [
      ...coreExtensions,
      textMetricsExtension,
      scrollbarExtension,
      ...scrollAnchorExtensions,
      ...markdownExtensions,
      ...codeBlockHighlightExtensions,
      presentationEnabledFacet.of(Boolean(presentationEnabled)),
      localeCompartment.of(documentLocaleFacet.of(normalizeLocale(locale))),
      ...presentationExtensions,
      ...wikiLinkEventConfig.extensions,
      wikiLinkAutocompleteExtension,
      ...contextMenuExtensions,
      editableCompartment.of([
        EditorState.readOnly.of(Boolean(readOnly)),
        EditorView.editable.of(!readOnly)
      ]),
      themeCompartment.of(createEditorThemeExtension(Boolean(dark))),
      updateListener
    ]
  });

  const view = createEditorView({ state, parent });
  let renderedAnchor = null;
  // A source representation may be shorter than the block at the top of the
  // viewport. Remember the preview anchor for an unchanged round trip. Any
  // intentional navigation in source mode starts a new anchor instead.
  const clearRenderedAnchor = () => { renderedAnchor = null; };
  const navigationEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  for (const event of navigationEvents) {
    view.dom.addEventListener(event, clearRenderedAnchor, { passive: true });
  }
  if (typeof onSelectionChange === "function") {
    const mainSelection = view.state.selection.main;
    onSelectionChange({
      anchor: mainSelection.anchor,
      head: mainSelection.head
    });
  }

  const getDoc = () => view.state.doc.toString();

  const setDoc = (nextDoc, { shared = false } = {}) => {
    const next = normalizeMarkdownDocument(nextDoc);
    if (next === getDoc()) {
      return;
    }
    clearRenderedAnchor();
    const previous = getDoc();
    let from = 0, to = previous.length, end = next.length;
    if (shared) {
      while (from < to && from < end && previous[from] === next[from]) from++;
      while (to > from && end > from && previous[to - 1] === next[end - 1]) { to--; end--; }
    }
    view.dispatch({
      changes: {
        from,
        to,
        insert: next.slice(from, end)
      },
      annotations: shared ? Transaction.addToHistory.of(false) : isolateHistory.of('full'),
      userEvent: 'input.external-update'
    });
  };

  const setDark = (nextDark) => {
    view.dispatch({
      effects: themeCompartment.reconfigure(createEditorThemeExtension(Boolean(nextDark)))
    });
  };

  const setLocale = nextLocale => {
    const normalized = normalizeLocale(nextLocale);
    if (view.state.facet(documentLocaleFacet) === normalized) return;
    const anchor = captureScrollAnchor(view);
    view.dispatch({ effects: [localeCompartment.reconfigure(documentLocaleFacet.of(normalized)), ...scrollEffectsForAnchor(anchor)] });
  };

  const setReadOnly = (nextReadOnly) => {
    view.dispatch({
      effects: editableCompartment.reconfigure([
        EditorState.readOnly.of(Boolean(nextReadOnly)),
        EditorView.editable.of(!nextReadOnly)
      ])
    });
  };

  const setPresentationEnabled = (nextEnabled) => {
    const canRestore = nextEnabled && renderedAnchor
      && renderedAnchor.doc === view.state.doc
      && renderedAnchor.selection.eq(view.state.selection);
    const anchor = canRestore ? renderedAnchor.anchor : captureScrollAnchor(view);
    renderedAnchor = nextEnabled ? null : { anchor, doc: view.state.doc, selection: view.state.selection };
    view.dispatch({
      effects: [setPresentationEnabledEffect.of(Boolean(nextEnabled)), ...scrollEffectsForAnchor(anchor)]
    });
  };

  const setCursor = (posInput = 0, { focus = true, scrollIntoView = true } = {}) => {
    const docLength = Number(view.state.doc.length || 0);
    const pos = Math.max(0, Math.min(docLength, Number(posInput) || 0));
    view.dispatch({
      selection: {
        anchor: pos,
        head: pos
      },
      scrollIntoView: Boolean(scrollIntoView)
    });
    if (focus) {
      view.focus();
    }
  };

  const posFromCoords = (xInput, yInput) => {
    const x = Number(xInput);
    const y = Number(yInput);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    const resolved = view.posAtCoords({ x, y });
    return Number.isFinite(resolved) ? resolved : null;
  };

  const describeTextInsertAtCoords = (xInput, yInput) => {
    const pos = posFromCoords(xInput, yInput);
    if (!Number.isFinite(pos)) {
      return null;
    }
    let coords = view.coordsAtPos(pos);
    if (!coords && pos > 0) {
      coords = view.coordsAtPos(pos - 1, 1);
    }
    if (!coords) {
      const x = Number(xInput);
      const y = Number(yInput);
      const fallbackHeight = Math.max(18, Number(view.defaultLineHeight || 0));
      return {
        pos,
        left: Number.isFinite(x) ? x : 0,
        right: Number.isFinite(x) ? x : 0,
        top: Number.isFinite(y) ? y - fallbackHeight / 2 : 0,
        bottom: Number.isFinite(y) ? y + fallbackHeight / 2 : fallbackHeight,
        height: fallbackHeight
      };
    }
    const top = Number(coords.top || 0);
    const bottom = Number(coords.bottom || coords.top || 0);
    return {
      pos,
      left: Number(coords.left || 0),
      right: Number(coords.right || coords.left || 0),
      top,
      bottom,
      height: Math.max(1, bottom - top)
    };
  };

  const setCursorAtCoords = (xInput, yInput, options = {}) => {
    const placement = describeTextInsertAtCoords(xInput, yInput);
    if (!placement) {
      return false;
    }
    setCursor(placement.pos, options);
    return true;
  };

  const refreshWikiLinks = () => {
    if (!wikiLinkEventConfig?.refreshEffect) {
      return;
    }
    view.dispatch({
      effects: wikiLinkEventConfig.refreshEffect.of({
        ts: Date.now()
      })
    });
  };

  const insertText = (textInput = "") => {
    const text = String(textInput ?? "");
    const range = view.state.selection.main;
    const from = Math.min(range.anchor, range.head);
    const to = Math.max(range.anchor, range.head);
    const cursor = from + text.length;
    view.dispatch({
      changes: {
        from,
        to,
        insert: text
      },
      selection: {
        anchor: cursor,
        head: cursor
      },
      scrollIntoView: true
    });
    view.focus();
    return true;
  };

  const insertTextAtCoords = (textInput = "", xInput, yInput) => {
    const text = String(textInput ?? "");
    const pos = posFromCoords(xInput, yInput);
    if (!Number.isFinite(pos)) {
      return insertText(text);
    }
    const cursor = pos + text.length;
    view.dispatch({
      changes: {
        from: pos,
        to: pos,
        insert: text
      },
      selection: {
        anchor: cursor,
        head: cursor
      },
      scrollIntoView: true
    });
    view.focus();
    return true;
  };

  // A reviewed operation is valid only for the exact source it was built from.
  // Isolate it from typing so undo restores the entire operation in one step.
  const applyChanges = (expectedDoc, changes, cursor) => {
    if (view.state.readOnly || getDoc() !== expectedDoc) return false;
    clearRenderedAnchor();
    view.dispatch({ changes, ...(Number.isFinite(cursor) ? { selection: { anchor: cursor } } : {}),
      annotations: isolateHistory.of('full'), userEvent: 'input.document-tool', scrollIntoView: Number.isFinite(cursor) });
    view.focus();
    return true;
  };

  return {
    view,
    getDoc,
    setDoc,
    setDark,
    setLocale,
    setReadOnly,
    setPresentationEnabled,
    setCursor,
    describeTextInsertAtCoords,
    setCursorAtCoords,
    insertText,
    insertTextAtCoords,
    applyChanges,
    refreshWikiLinks,
    focus: () => view.focus(),
    openSearch: () => openSearchPanel(view),
    destroy: () => {
      clearRenderedAnchor();
      for (const event of navigationEvents) view.dom.removeEventListener(event, clearRenderedAnchor);
      view.destroy();
    }
  };
};
