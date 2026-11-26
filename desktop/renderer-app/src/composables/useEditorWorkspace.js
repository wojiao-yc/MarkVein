import { computed, reactive, ref } from 'vue';
import { splitLeaf, removeLeaf, updateSplitRatio } from '../utils/editor-layout.js';

export function useEditorWorkspace() {
  let serial = 0;
  const id = prefix => `${prefix}-${++serial}`;
  const documents = reactive([]);
  function createDocument(relPath = '', content = '') {
    const doc = reactive({ id: id('document'), relPath, content, saveStatus: 'idle', lastSavedAt: 0, lastSaveError: '', externalContent: null });
    documents.push(doc); return doc;
  }
  const initial = { id: id('pane'), tabs: [], activeTabId: '', document: createDocument(), selection: { anchor: 0, head: 0 }, loadVersion: 0 };
  const panes = ref([initial]), activePaneId = ref(initial.id), tree = ref({ paneId: initial.id });
  const activePane = computed(() => panes.value.find(p => p.id === activePaneId.value) || panes.value[0]);
  const activeDocument = computed(() => activePane.value.document);
  const field = name => computed({ get: () => activeDocument.value[name], set: value => { activeDocument.value[name] = value; } });
  const activeMarkdownRelPath = computed({
    get: () => activeDocument.value.relPath,
    set: path => {
      if (!path && activeDocument.value.relPath) activePane.value.document = createDocument();
      else activeDocument.value.relPath = path;
    }
  });
  const editorTabs = computed({ get: () => activePane.value.tabs, set: value => { activePane.value.tabs = value; } });
  const activeEditorTabId = computed({ get: () => activePane.value.activeTabId, set: value => { activePane.value.activeTabId = value; } });
  const activate = paneId => { if (panes.value.some(p => p.id === paneId)) activePaneId.value = paneId; };
  function split(paneId, axis, { before = false, tab = null, document = null } = {}) {
    const source = panes.value.find(p => p.id === paneId);
    if (!source) return;
    const selected = tab || source.tabs.find(t => t.id === source.activeTabId);
    const pane = { id: id('pane'), tabs: selected ? [{ ...selected }] : [], activeTabId: selected?.id || '', document: document || source.document, selection: { ...source.selection }, loadVersion: 0 };
    panes.value.push(pane);
    tree.value = splitLeaf(tree.value, paneId, pane.id, axis, id('split'), before);
    activate(pane.id); return pane.id;
  }
  function close(paneId) {
    if (panes.value.length === 1) return;
    const index = panes.value.findIndex(p => p.id === paneId);
    if (index < 0) return;
    tree.value = removeLeaf(tree.value, paneId);
    panes.value.splice(index, 1);
    if (activePaneId.value === paneId) activate(panes.value[Math.min(index, panes.value.length - 1)].id);
  }
  const findDocument = path => documents.find(d => d.relPath === path);
  function newTab(paneId = activePaneId.value) {
    const pane = panes.value.find(p => p.id === paneId);
    if (!pane) return;
    const tab = { id: id('new-tab'), kind: 'new' };
    pane.tabs.push(tab); pane.activeTabId = tab.id; pane.loadVersion++;
    pane.document = createDocument(); activate(paneId); return tab;
  }
  // Move the tab itself. A sole tab dropped onto its own edge creates a second
  // view, since removing the original would immediately collapse the split.
  function moveTab(sourcePaneId, tabId, targetPaneId, zone = 'center', targetTabId = '', side = 'after') {
    const source = panes.value.find(p => p.id === sourcePaneId), target = panes.value.find(p => p.id === targetPaneId);
    const tab = source?.tabs.find(t => t.id === tabId);
    if (!tab || !target) return null;
    const doc = tab.kind === 'file' ? findDocument(tab.relPath) : null;
    const movingDocument = doc || (source.activeTabId === tabId ? source.document : createDocument());
    if (zone === 'center' && source === target) {
      if (!targetTabId || targetTabId === tabId) return { paneId: target.id, tabId };
      const tabs = source.tabs.filter(t => t.id !== tabId), index = tabs.findIndex(t => t.id === targetTabId);
      tabs.splice(index < 0 ? tabs.length : index + (side === 'after' ? 1 : 0), 0, tab);
      source.tabs = tabs; return { paneId: source.id, tabId };
    }
    let destination = target;
    if (zone !== 'center') {
      const newId = split(target.id, ['left', 'right'].includes(zone) ? 'x' : 'y', { before: ['left', 'top'].includes(zone), tab, document: movingDocument });
      destination = panes.value.find(p => p.id === newId);
    } else {
      if (!destination.tabs.some(t => t.id === tabId)) {
        const index = destination.tabs.findIndex(t => t.id === targetTabId);
        destination.tabs.splice(index < 0 ? destination.tabs.length : index + (side === 'after' ? 1 : 0), 0, tab);
      }
      destination.activeTabId = tabId; destination.document = movingDocument;
    }
    destination.loadVersion++;
    if (!(source === target && source.tabs.length === 1 && zone !== 'center')) {
      source.tabs = source.tabs.filter(t => t.id !== tabId); source.loadVersion++;
      if (!source.tabs.length) close(source.id);
      else if (source.activeTabId === tabId) {
        const next = source.tabs[0]; source.activeTabId = next.id;
        source.document = next.kind === 'file' ? findDocument(next.relPath) || createDocument() : createDocument();
      }
    }
    activate(destination.id);
    return { paneId: destination.id, tabId };
  }
  function reset() {
    documents.splice(0);
    const pane = { id: id('pane'), tabs: [], activeTabId: '', document: createDocument(), selection: { anchor: 0, head: 0 }, loadVersion: 0 };
    panes.value = [pane]; tree.value = { paneId: pane.id }; activePaneId.value = pane.id;
  }
  function snapshot() {
    return { tree: tree.value, activePaneId: activePaneId.value, panes: panes.value.map(p => ({ id: p.id, tabs: p.tabs, activeTabId: p.activeTabId, relPath: p.document.relPath })) };
  }
  // Validate persisted structure before making it live; old single-tab saves
  // continue to use the application's existing restore path.
  async function restore(data, readDocument, validTab) {
    if (!data || !Array.isArray(data.panes) || !data.panes.length || data.panes.length > 100) return false;
    const ids = new Set(), splitIds = new Set();
    function validate(n, depth = 0) {
      if (!n || depth > 50) return false;
      if (typeof n.paneId === 'string') {
        if (ids.has(n.paneId)) return false;
        ids.add(n.paneId); return data.panes.some(p => p.id === n.paneId);
      }
      if (!['x', 'y'].includes(n.axis) || !Number.isFinite(n.ratio) || typeof n.id !== 'string' || splitIds.has(n.id)) return false;
      splitIds.add(n.id); return validate(n.first, depth + 1) && validate(n.second, depth + 1);
    }
    if (!validate(data.tree) || ids.size !== data.panes.length) return false;
    const restored = [];
    for (const saved of data.panes) {
      const tabs = (Array.isArray(saved.tabs) ? saved.tabs : []).filter(t => t?.kind === 'new' || validTab(t));
      const selected = tabs.find(t => t.id === saved.activeTabId) || tabs[0];
      const path = tabs.some(t => t.relPath === saved.relPath) ? saved.relPath : '';
      let doc = path && findDocument(path);
      if (!doc && path) doc = await readDocument(path);
      restored.push({ id: saved.id, tabs, activeTabId: selected?.id || '', document: doc || createDocument(), selection: { anchor: 0, head: 0 }, loadVersion: 0 });
    }
    for (const key of [...ids, ...splitIds, ...restored.flatMap(p => p.tabs.map(t => t.id))]) serial = Math.max(serial, Number(key.split('-').at(-1)) || 0);
    panes.value = restored; tree.value = data.tree;
    activePaneId.value = ids.has(data.activePaneId) ? data.activePaneId : restored[0].id;
    return true;
  }
  return { panes, tree, activePaneId, activePane, activeDocument, documents, createDocument, findDocument, activeMarkdownRelPath,
    documentMarkdown: field('content'), saveStatus: field('saveStatus'), lastSavedAt: field('lastSavedAt'), lastSaveError: field('lastSaveError'),
    editorTabs, activeEditorTabId, activate, split, close, snapshot, restore, reset, newTab, moveTab,
    resize: (splitId, ratio) => { tree.value = updateSplitRatio(tree.value, splitId, ratio); }
  };
}
