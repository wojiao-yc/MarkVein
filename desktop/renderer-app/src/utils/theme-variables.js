// Some Chromium versions omit custom properties from getComputedStyle().item().
// Read the declarations too, then resolve their values on the themed element.
export function readThemeVariables(element) {
  const names = new Set(), visited = new Set();
  const collectStyle = style => {
    if (!style) return;
    for (let i = 0; i < style.length; i++) {
      const name = style.item(i);
      if (name.startsWith('--yc-')) names.add(name);
    }
  };
  const collectSheet = sheet => {
    if (!sheet || visited.has(sheet)) return;
    visited.add(sheet);
    // Cross-origin sheets may prohibit CSSOM reads. Local/imported theme sheets
    // remain readable, and computed/inline properties provide another source.
    try { collectRules(sheet.cssRules); } catch {}
  };
  const collectRules = rules => {
    for (const rule of rules || []) {
      collectStyle(rule.style);
      if (rule.cssRules) collectRules(rule.cssRules);
      if (rule.styleSheet) collectSheet(rule.styleSheet);
    }
  };
  const doc = element.ownerDocument;
  const computed = doc.defaultView.getComputedStyle(element);
  collectStyle(computed);
  for (let ancestor = element; ancestor; ancestor = ancestor.parentElement) collectStyle(ancestor.style);
  for (const sheet of [...doc.styleSheets, ...(doc.adoptedStyleSheets || [])]) collectSheet(sheet);
  return new Map([...names].map(name => [name, computed.getPropertyValue(name)]).filter(([, value]) => value.trim()));
}
