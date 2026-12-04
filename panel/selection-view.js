function shortenSelectionPath(path, label) {
  return (path || label).split(/\s*>\s*/).map((part, index, parts) =>
    index === parts.length - 1 ? part : part.length > 1 ? `${part.slice(0, 1)}..` : part
  ).join(" > ");
}

function selectionDetailsNode({ h, selection, info, formatRect, detailsOpen }) {
  const viewport = selection.viewport;
  const details = [
    ["Page URL", selection.page?.url],
    ["Selector", info.selector],
    ["DOM path", info.domPath],
    ["Role", info.role],
    ["ARIA label", info.ariaLabel],
    ["Text", info.text],
    ["Bounds", formatRect(info.rect)],
    ["Viewport", viewport?.width && viewport?.height ? `${viewport.width} × ${viewport.height}` : ""]
  ].filter(([, value]) => value);
  if (!details.length)
    return null;
  return h("details", {
    className: "selection-details",
    attrs: { open: detailsOpen }
  }, [
    h("summary", { text: "Selection details" }),
    h("dl", { attrs: { "aria-live": "polite" } }, details.flatMap(([name, value]) => [
      h("dt", { text: name }),
      h("dd", { text: value })
    ]))
  ]);
}

function createPanelSelectionView({ h, formatRect }) {
  function selectionNode({ selection, pending, detailsOpen, onCopyPath, onDiscard, onPreview }) {
    if (!selection || selection.phase !== "locked")
      return null;
    const info = selection.element || {};
    const label = info.tag === "viewport" ? "Full screen" : info.tag === "region" ? "Area" : info.tag || "Element";
    const path = info.selector || label;
    const root = h("div", { className: "card" });
    root.appendChild(h("div", { className: "element-row" }, [
      h("button", {
        className: "element-info grow",
        text: shortenSelectionPath(path, label),
        attrs: { type: "button", title: `${path} — click to copy` },
        disabled: pending,
        on: { click: () => onCopyPath(path) }
      }),
      h("button", {
        className: "icon-btn",
        text: "×",
        attrs: { type: "button", title: "Discard draft", "aria-label": "Discard draft" },
        disabled: pending,
        on: { click: onDiscard }
      })
    ]));
    if (selection.previewUrl)
      root.appendChild(h("button", {
        className: "selection-preview-button",
        attrs: { type: "button", "aria-label": "Enlarge selection preview" },
        on: { click: () => onPreview(selection.previewUrl) }
      }, [h("img", { className: "selection-preview", attrs: { src: selection.previewUrl, alt: "" } })]));
    const details = selectionDetailsNode({ h, selection, info, formatRect, detailsOpen });
    if (details)
      root.appendChild(details);
    return root;
  }
  return { selectionNode };
}
