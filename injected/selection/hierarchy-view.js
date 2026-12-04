function createSelectionHierarchyView({
  documentApi,
  list,
  toggle,
  pageStatus,
  cssPanel,
  getPickedElement,
  getMention,
  getHoveredMention,
  onSelectMention,
  onPreview,
  relativeSelector,
  placeComposer
}) {
  let open = false;
  let matches = [];
  let inspected = null;

  function setOpen(value) {
    list.style.removeProperty("block-size");
    pageStatus.hidden = !getMention()?.page;
    open = Boolean(value && getPickedElement());
    list.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.title = open ? "Collapse element hierarchy" : "Expand element hierarchy";
    if (open)
      render();
    else
      list.replaceChildren();
    placeComposer();
  }

  function render() {
    matches = [];
    const root = getPickedElement();
    if (!root) {
      list.replaceChildren();
      return;
    }
    const mention = getMention();
    const query = mention?.query || "";
    const rows = documentApi.createDocumentFragment();
    const visited = new Set();
    const walker = documentApi.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let child = walker.nextNode(); child && matches.length < 150; child = walker.nextNode()) {
      const names = [child.localName, child.id, ...child.classList];
      if (query && !names.some((name) => name.toLowerCase().includes(query.replace(/^[#.]/, ""))))
        continue;
      appendRow(child);
    }
    const hovered = getHoveredMention?.();
    if (hovered && hovered !== root && root.contains(hovered)) {
      const missing = [];
      for (let node = hovered; node !== root && !visited.has(node); node = node.parentElement)
        missing.unshift(node);
      missing.forEach(appendRow);
    }
    if (!matches.length) {
      const empty = documentApi.createElement("p");
      empty.textContent = query ? "No matching elements" : "No child elements";
      rows.appendChild(empty);
    }
    list.replaceChildren(rows);
    list.scrollTop = 0;

    function appendRow(child) {
      if (visited.has(child))
        return;
      visited.add(child);
      let depth = 0;
      for (let parent = child.parentElement; parent !== root && depth < 5; parent = parent.parentElement)
        depth++;
      const button = documentApi.createElement("button");
      button.type = "button";
      const siblings = Array.from(child.parentElement.children).filter((element) => element.localName === child.localName);
      const label = siblings.length > 1 ? `${child.localName} #${siblings.indexOf(child) + 1}` : child.localName;
      button.textContent = label;
      button.title = mention ? `Mention ${label}` : `Inspect ${label}`;
      button.toggleAttribute("data-branch", child.childElementCount > 0);
      button.style.setProperty("--depth", depth);
      button.addEventListener("click", () => {
        if (getMention()) {
          onSelectMention(child);
          return;
        }
        inspected = child;
        preview(child);
        if (!cssPanel.hidden)
          renderCss();
      });
      button.addEventListener("pointerenter", () => preview(child));
      button.addEventListener("focus", () => preview(child));
      matches.push(child);
      rows.appendChild(button);
    }
  }

  function preview(element, reveal = true) {
    onPreview(element);
    markCurrent(element, reveal);
  }

  function markCurrent(element, reveal = true) {
    matches.forEach((child, index) => {
      const row = list.children[index];
      row?.toggleAttribute("data-current", child === element);
      row?.toggleAttribute("data-ancestor", Boolean(element && child !== element && child.contains(element)));
    });
    const current = reveal && list.querySelector("[data-current]");
    if (!current)
      return;
    const listRect = list.getBoundingClientRect();
    const rowRect = current.getBoundingClientRect();
    if (rowRect.bottom > listRect.bottom)
      list.scrollTop += rowRect.bottom - listRect.bottom;
    else if (rowRect.top < listRect.top)
      list.scrollTop -= listRect.top - rowRect.top;
  }

  function renderCss() {
    const picked = getPickedElement();
    const element = picked?.contains(inspected) ? inspected : picked;
    if (!element)
      return;
    const style = getComputedStyle(element);
    const properties = ["display", "position", "width", "height", "margin", "padding", "gap", "color", "background-color", "font-family", "font-size", "line-height", "border", "border-radius"];
    cssPanel.textContent = `${relativeSelector(element)} {\n${properties.map((name) => `  ${name}: ${style.getPropertyValue(name)};`).join("\n")}\n}`;
    placeComposer();
  }

  return {
    setOpen,
    render,
    preview,
    renderCss,
    inspect: (element) => { inspected = element; },
    getMatches: () => matches,
    isOpen: () => open
  };
}

globalThis.__opc_createSelectionHierarchyView = createSelectionHierarchyView;
