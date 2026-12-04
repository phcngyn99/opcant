function createSelectionPageLock({
  documentApi,
  windowApi,
  root,
  eventPath,
  getComputedStyleApi
}) {
  let restorePageScroll = null;

  function preventPageScroll(event) {
    if (event.ctrlKey || eventPath(event).includes(root))
      return;
    event.preventDefault();
  }

  function lock() {
    if (restorePageScroll)
      return;
    const html = documentApi.documentElement;
    const style = html.style;
    const previous = new Map();
    const lockProperty = (name, value) => {
      previous.set(name, [style.getPropertyValue(name), style.getPropertyPriority(name)]);
      style.setProperty(name, value, "important");
    };
    if (windowApi.innerWidth > html.clientWidth && getComputedStyleApi(html).scrollbarGutter === "auto")
      lockProperty("scrollbar-gutter", "stable");
    lockProperty("overflow-x", "hidden");
    lockProperty("overflow-y", "hidden");
    windowApi.addEventListener("wheel", preventPageScroll, { capture: true, passive: false });
    windowApi.addEventListener("touchmove", preventPageScroll, { capture: true, passive: false });
    restorePageScroll = () => {
      for (const [name, [value, priority]] of previous) {
        if (value)
          style.setProperty(name, value, priority);
        else
          style.removeProperty(name);
      }
      windowApi.removeEventListener("wheel", preventPageScroll, true);
      windowApi.removeEventListener("touchmove", preventPageScroll, true);
    };
  }

  function restore() {
    if (!restorePageScroll)
      return;
    const restoreNow = restorePageScroll;
    restorePageScroll = null;
    restoreNow();
  }

  return { lock, restore };
}

globalThis.__opc_createSelectionPageLock = createSelectionPageLock;
