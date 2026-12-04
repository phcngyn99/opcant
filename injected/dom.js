globalThis.__opc_selectionDom = (() => {
  const roleByTag = { A: "link", BUTTON: "button", INPUT: "textbox", SELECT: "combobox", TEXTAREA: "textbox" };
  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function")
      return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }
  function buildSelector(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE)
      return "";
    if (element.id)
      return `#${cssEscape(element.id)}`;
    const parts = [];
    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList && current.classList.length)
        part += "." + Array.from(current.classList).slice(0, 2).map(cssEscape).join(".");
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
        if (siblings.length > 1)
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
      }
      parts.unshift(part);
      if (current.parentElement?.id) {
        parts.unshift(`#${cssEscape(current.parentElement.id)}`);
        break;
      }
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  function describeElement(element, includeDomPath = true) {
    const rect = element.getBoundingClientRect();
    const result = {
      selector: buildSelector(element),
      ...(includeDomPath ? { domPath: (() => {
        const path = [];
        let node = element;
        for (; node && path.length < 16; node = node.parentElement)
          path.unshift(node.localName);
        if (node)
          path.unshift("…");
        return path.join(" > ");
      })() } : {}),
      tag: element.tagName.toLowerCase(),
      role: element.getAttribute("role") || roleByTag[element.tagName] || "",
      text: (element.innerText || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 500),
      ariaLabel: element.getAttribute("aria-label"),
      id: element.id || null,
      className: typeof element.className === "string" ? element.className : "",
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    };
    return result;
  }
  function growSelection(node, stack) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE)
      return null;
    const parent = node.parentElement;
    if (!parent || parent === node.ownerDocument?.documentElement)
      return null;
    stack.push(node);
    return parent;
  }
  function shrinkSelection(stack) {
    return stack.length ? stack.pop() : null;
  }
  return Object.freeze({ cssEscape, buildSelector, describeElement, growSelection, shrinkSelection });
})();

globalThis.__opc_h = function h(tag, { text, style, attrs, on } = {}, children = []) {
  const node = document.createElement(tag);
  if (text !== undefined)
    node.textContent = text;
  if (style)
    node.style.cssText = style;
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }
  }
  if (on) {
    for (const [eventName, handler] of Object.entries(on)) {
      node.addEventListener(eventName, handler);
    }
  }
  for (const child of children) {
    if (child)
      node.appendChild(child);
  }
  return node;
};
globalThis.__opc_makeDockable = function makeDockable(overlay, options = {}) {
  if (!overlay)
    throw new Error("overlay is required");
  if (overlay.__opcDockApi)
    return overlay.__opcDockApi;
  const blockDragSelector = options.blockDragSelector || "button";
  const snapThreshold = Number.isFinite(options.snapThreshold) ? options.snapThreshold : 10;
  let dragging = false;
  let pointerId = null;
  let offsetX = 0;
  let offsetY = 0;
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function applyDockPosition(dock) {
    const next = dock === "bottom" ? "bottom" : "top";
    overlay.dataset.dock = next;
    overlay.style.left = "50%";
    overlay.style.transform = "translateX(-50%)";
    if (next === "bottom") {
      overlay.style.top = "";
      overlay.style.bottom = `${snapThreshold}px`;
    } else {
      overlay.style.bottom = "";
      overlay.style.top = `${snapThreshold}px`;
    }
  }
  overlay.addEventListener("pointerdown", (event) => {
    if (event.button !== 0)
      return;
    if (event.target instanceof Element && event.target.closest(blockDragSelector))
      return;
    event.preventDefault();
    dragging = true;
    pointerId = event.pointerId;
    const rect = overlay.getBoundingClientRect();
    offsetX = event.clientX - rect.left;
    offsetY = event.clientY - rect.top;
    overlay.style.cursor = "grabbing";
    overlay.setPointerCapture(pointerId);
  });
  overlay.addEventListener("pointermove", (event) => {
    if (!dragging)
      return;
    event.preventDefault();
    const rect = overlay.getBoundingClientRect();
    const nextLeft = clamp(event.clientX - offsetX, 8, window.innerWidth - rect.width - 8);
    const nextTop = clamp(event.clientY - offsetY, 8, window.innerHeight - rect.height - 8);
    overlay.style.left = `${Math.round(nextLeft)}px`;
    overlay.style.transform = "";
    overlay.style.bottom = "";
    overlay.style.top = `${Math.round(nextTop)}px`;
  });
  overlay.addEventListener("pointerup", (event) => {
    if (!dragging)
      return;
    dragging = false;
    applyDockPosition(event.clientY > window.innerHeight / 2 ? "bottom" : "top");
    overlay.style.cursor = "grab";
    if (pointerId !== null) {
      try {
        overlay.releasePointerCapture(pointerId);
      } catch {}
    }
    pointerId = null;
  });
  overlay.addEventListener("pointercancel", () => {
    dragging = false;
    pointerId = null;
    overlay.style.cursor = "grab";
  });
  overlay.__opcDockApi = { applyDockPosition };
  return overlay.__opcDockApi;
};
globalThis.__opc_cropDataUrl = function cropDataUrl(dataUrl, rect, viewport, padding) {
  const pad = Number.isFinite(padding) ? padding : 8;
  if (!dataUrl || !rect || !viewport)
    return Promise.resolve(null);
  const sourceWidth = Number(viewport.width);
  const sourceHeight = Number(viewport.height);
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0)
    return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image;
    image.onload = () => {
      try {
        const scaleX = image.width / sourceWidth;
        const scaleY = image.height / sourceHeight;
        if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) {
          resolve(null);
          return;
        }
        const rectLeft = Number(rect.x ?? rect.left ?? 0);
        const rectTop = Number(rect.y ?? rect.top ?? 0);
        const rectRight = rectLeft + Number(rect.width ?? 0);
        const rectBottom = rectTop + Number(rect.height ?? 0);
        const left = Math.max(0, Math.min(rectLeft, sourceWidth));
        const top = Math.max(0, Math.min(rectTop, sourceHeight));
        const right = Math.min(sourceWidth, rectRight + pad);
        const bottom = Math.min(sourceHeight, rectBottom + pad);
        const cropX = Math.floor(left * scaleX);
        const cropY = Math.floor(top * scaleY);
        const cropWidth = Math.floor((right - left) * scaleX);
        const cropHeight = Math.floor((bottom - top) * scaleY);
        if (cropWidth < 4 || cropHeight < 4) {
          resolve(null);
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = cropWidth;
        canvas.height = cropHeight;
        const context = canvas.getContext("2d");
        if (!context) {
          resolve(null);
          return;
        }
        context.drawImage(image, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    image.onerror = () => resolve(null);
    image.src = dataUrl;
  });
};
