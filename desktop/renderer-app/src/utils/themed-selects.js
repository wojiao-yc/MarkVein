// Keep the native select as the form/Vue model, while drawing a consistent,
// keyboard-accessible listbox. This also supports dynamically loaded dialogs.
export function installThemedSelects(root = document.body) {
  const controls = new Map(); let active = null, frame;
  function close() {
    if (!active) return;
    active.button.setAttribute('aria-expanded', 'false');
    active.button.removeAttribute('aria-activedescendant');
    active.menu?.remove(); active.menu = null; active = null;
  }
  function sync(control) {
    const { select, button } = control;
    const signature = JSON.stringify([...select.options].map(option => [option.textContent, option.selected, option.disabled]));
    if (active === control && (signature !== control.signature || select.disabled)) close();
    control.signature = signature;
    button.className = `${select.className} mv-select-trigger`;
    button.disabled = select.disabled;
    button.textContent = select.selectedOptions[0]?.textContent || '—';
    const label = select.getAttribute('aria-label') || (select.id && document.querySelector(`label[for="${CSS.escape(select.id)}"]`)?.textContent) || select.closest('label')?.firstChild?.textContent;
    if (label) button.setAttribute('aria-label', label.trim());
  }
  function open(control) {
    close(); active = control;
    const { select, button } = control, menu = document.createElement('div'); control.menu = menu;
    menu.className = 'mv-select-menu'; menu.id = button.getAttribute('aria-controls'); menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', button.getAttribute('aria-label') || button.textContent);
    control.index = select.selectedIndex;
    [...select.options].forEach((option, index) => {
      const item = document.createElement('div'); item.id = `${menu.id}-${index}`; item.className = 'mv-select-option'; item.textContent = option.textContent;
      item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(option.selected)); item.setAttribute('aria-disabled', String(option.disabled));
      item.onpointerdown = event => { event.preventDefault(); choose(control, index); }; menu.append(item);
    });
    document.body.append(menu);
    const rect = button.getBoundingClientRect(), gap = 5, inset = 10;
    const width = Math.min(Math.max(rect.width, 180), innerWidth - inset * 2);
    const below = Math.max(0, innerHeight - rect.bottom - gap - inset), above = Math.max(0, rect.top - gap - inset);
    // Lay out at the final width before measuring wrapped option text. Let
    // short menus size naturally: scrollHeight excludes the border and using
    // it as a border-box height caused a spurious 2 px overflow/scrollbar.
    menu.style.cssText = `width:${width}px;left:${Math.max(inset, Math.min(rect.left, innerWidth - width - inset))}px;top:${inset}px;max-height:${Math.min(320, Math.max(above, below))}px`;
    const height = menu.getBoundingClientRect().height;
    const opensBelow = height <= below || below >= above;
    menu.style.maxHeight = `${Math.min(320, opensBelow ? below : above)}px`;
    menu.style.top = `${opensBelow ? rect.bottom + gap : Math.max(inset, rect.top - menu.getBoundingClientRect().height - gap)}px`;
    button.setAttribute('aria-expanded', 'true'); highlight(control);
  }
  function highlight(control) {
    [...control.menu.children].forEach((item, index) => item.classList.toggle('is-highlighted', index === control.index));
    const item = control.menu.children[control.index];
    if (item) { control.button.setAttribute('aria-activedescendant', item.id); item.scrollIntoView({ block: 'nearest' }); }
  }
  function choose(control, index) {
    if (!control.select.options[index] || control.select.options[index].disabled) return;
    control.select.selectedIndex = index;
    control.select.dispatchEvent(new Event('input', { bubbles: true })); control.select.dispatchEvent(new Event('change', { bubbles: true }));
    close(); sync(control); control.button.focus();
  }
  function enhance(select) {
    if (controls.has(select) || select.multiple || select.size > 1) return;
    const button = document.createElement('button'), control = { select, button, index: 0, query: '', time: 0 };
    button.type = 'button'; button.setAttribute('role', 'combobox'); button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `mv-options-${crypto.randomUUID()}`);
    select.dataset.themedSelect = 'true'; select.tabIndex = -1; select.setAttribute('aria-hidden', 'true');
    select.after(button); controls.set(select, control); sync(control);
    select.addEventListener('change', () => sync(control));
    select.addEventListener('focus', () => button.focus());
    button.onclick = () => active === control ? close() : open(control);
    button.onkeydown = event => {
      if (event.key === 'Escape' && active) { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (event.key === 'Tab') { close(); return; }
      const navigation = ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key);
      if (['Enter', ' '].includes(event.key)) { event.preventDefault(); event.stopPropagation(); if (active === control) choose(control, control.index); else open(control); return; }
      if (!navigation && (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey)) return;
      event.preventDefault(); event.stopPropagation(); if (active !== control) open(control);
      const enabled = [...select.options].map((option, i) => option.disabled ? -1 : i).filter(i => i >= 0);
      if (navigation) {
        const position = enabled.indexOf(control.index);
        control.index = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1) : enabled[Math.max(0, Math.min(enabled.length - 1, position + (event.key === 'ArrowUp' ? -1 : 1)))];
      } else {
        control.query = Date.now() - control.time > 700 ? event.key : control.query + event.key; control.time = Date.now();
        const match = enabled.find(i => select.options[i].textContent.trim().toLowerCase().startsWith(control.query.toLowerCase()));
        if (match != null) control.index = match;
      }
      highlight(control);
    };
  }
  const observer = new MutationObserver(records => {
    if (!records.some(record => record.target.closest?.('select') || [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && (node.matches?.('select') || node.querySelector?.('select'))))) return;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(scan);
  });
  function scan() {
    for (const [select, control] of controls) { if (!root.contains(select)) { if (active === control) close(); control.button.remove(); controls.delete(select); } else sync(control); }
    root.querySelectorAll('select').forEach(enhance);
  }
  const outside = event => { if (active && !active.button.contains(event.target) && !active.menu?.contains(event.target)) close(); };
  const onScroll = event => { if (active && !active.menu?.contains(event.target)) close(); };
  root.addEventListener('pointerdown', outside, true); window.addEventListener('resize', close); window.addEventListener('scroll', onScroll, true);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'value', 'label'] }); scan();
  return {
    directive: { mounted: enhance, updated: select => queueMicrotask(() => { const control = controls.get(select); if (control) sync(control); }) },
    dispose: () => { close(); observer.disconnect(); cancelAnimationFrame(frame); root.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', close); window.removeEventListener('scroll', onScroll, true); }
  };
}
