// Presentation helpers keep all source locations even when duplicate resources
// share one result row. The original resource string remains the identity.
export function groupDocumentResources(resources = []) {
  const groups = new Map(), positions = new Map();
  for (const resource of resources) {
    const key = `${resource.kind}:${resource.src}`;
    let group = groups.get(key);
    if (!group) { group = { ...resource, key, locations: [] }; groups.set(key, group); positions.set(key, new Set()); }
    if (!positions.get(key).has(resource.from)) { positions.get(key).add(resource.from); group.locations.push({ from: resource.from, line: resource.line, heading: resource.heading, excerpt: resource.excerpt }); }
  }
  const priority = { warning: 0, unchecked: 1, pending: 2, ok: 3 };
  return [...groups.values()].sort((a, b) => (priority[a.status || 'pending'] - priority[b.status || 'pending']) || a.from - b.from);
}

export const documentItemKey = item => item.key || `${item.kind || item.code}:${item.from}`;

export function matchesDocumentQuery(item, query) {
  const terms = String(query).trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const fields = [item.title, item.label, item.src, item.relPath, item.heading, item.message, item.referenceId, item.excerpt, item.line,
    ...(item.locations || []).flatMap(location => [location.heading, location.line])].filter(value => value != null).join(' ').toLocaleLowerCase();
  return terms.every(term => fields.includes(term));
}

export function documentSourceContext(lines, lineNumber, radius = 2) {
  const start = Math.max(0, lineNumber - radius - 1), end = Math.min(lines.length, lineNumber + radius);
  return lines.slice(start, end).map(line => ({ number: line.line, target: line.line === lineNumber,
    text: line.text.replace(/data:[^\s)"']+/gi, 'data:…').slice(0, 400), truncated: line.text.length > 400 }));
}

// A repair is one contiguous change. Keep common context around it, and bound
// the preview independently from the complete edit that will be applied.
export function buildDocumentFixPreview(markdown, change) {
  const start = change.from === 0 ? 0 : markdown.lastIndexOf('\n', change.from - 1) + 1;
  const boundary = markdown.indexOf('\n', change.to);
  const end = boundary < 0 ? markdown.length : boundary;
  let before = markdown.slice(start, end).split('\n');
  let after = (markdown.slice(start, change.from) + change.insert + markdown.slice(change.to, end)).split('\n');
  let commonStart = 0, commonEnd = 0;
  while (commonStart < Math.min(before.length, after.length) && before[commonStart] === after[commonStart]) commonStart++;
  while (commonEnd < Math.min(before.length, after.length) - commonStart && before.at(-commonEnd - 1) === after.at(-commonEnd - 1)) commonEnd++;
  const trimStart = Math.max(0, commonStart - 1), trimEnd = Math.max(0, commonEnd - 1);
  const firstLine = markdown.slice(0, start).split('\n').length;
  const rows = lines => lines.slice(trimStart, trimEnd ? -trimEnd : undefined).map((text, i) => ({ number: firstLine + trimStart + i, text: text.slice(0, 1200), changed: i + trimStart >= commonStart && i + trimStart < lines.length - commonEnd }));
  const oldRows = rows(before), newRows = rows(after);
  return { before: oldRows.slice(0, 80), after: newRows.slice(0, 80),
    truncated: oldRows.length > 80 || newRows.length > 80 || [...before, ...after].some(line => line.length > 1200) };
}
