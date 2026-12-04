function createSelectionAttachments({
  comment,
  pastedImages,
  documentApi = document,
  createFileReader = () => new FileReader(),
  isSaving = () => false,
  syncAddControls = () => {},
  placeComposer = () => {},
  updateMention = () => {},
  renderMentionPills = () => {},
  showError = () => {}
}) {
  const entries = new Map();
  let nextImageNumber = 1;
  let pendingReader = null;
  const imageLabel = (number) => `IMG #${number}`;
  const imageToken = (number) => `[${imageLabel(number)}]`;

  function reconcile() {
    let changed = false;
    for (const number of entries.keys()) {
      if (!comment.value.includes(imageToken(number))) {
        entries.delete(number);
        changed = true;
      }
    }
    return changed;
  }

  function render() {
    reconcile();
    pastedImages.replaceChildren();
    pastedImages.hidden = !entries.size;
    for (const [number, dataUrl] of entries) {
      const label = imageLabel(number);
      const pill = documentApi.createElement("div");
      pill.className = "pasted-image";
      const image = documentApi.createElement("img");
      image.alt = "";
      image.src = dataUrl;
      const remove = documentApi.createElement("button");
      remove.type = "button";
      remove.title = `Remove ${label}`;
      remove.setAttribute("aria-label", remove.title);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        if (isSaving()) return;
        const token = imageToken(number);
        const start = comment.value.indexOf(token);
        if (start !== -1) comment.setRangeText("", start, start + token.length, "preserve");
        entries.delete(number);
        render();
        updateMention();
        renderMentionPills();
        comment.focus({ preventScroll: true });
      });
      pill.append(image, label, remove);
      pastedImages.append(pill);
    }
    syncAddControls();
    placeComposer();
  }

  function onPaste(event) {
    const file = Array.from(event.clipboardData?.files || []).find((item) => item.type.startsWith("image/"));
    if (!file || isSaving()) return;
    event.preventDefault();
    if (pendingReader) return;
    if (entries.size >= 3) {
      showError("You can paste up to 3 images per note.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      showError("Paste a PNG, JPEG, or WebP image up to 2 MB.");
      return;
    }
    const reader = createFileReader();
    const originalNote = comment.value;
    const pasteStart = comment.selectionStart;
    const pasteEnd = comment.selectionEnd;
    pendingReader = reader;
    syncAddControls();
    const finish = (dataUrl) => {
      if (pendingReader !== reader) return;
      pendingReader = null;
      if (dataUrl) {
        while (comment.value.includes(imageToken(nextImageNumber))) nextImageNumber++;
        const number = nextImageNumber++;
        const unchanged = comment.value === originalNote;
        comment.setRangeText(imageToken(number), unchanged ? pasteStart : comment.selectionStart,
          unchanged ? pasteEnd : comment.selectionEnd, unchanged ? "end" : "preserve");
        entries.set(number, dataUrl);
        render();
        updateMention();
        renderMentionPills();
        showError("");
      } else {
        syncAddControls();
        showError("Could not read the pasted image.");
      }
    };
    reader.addEventListener("load", () => finish(reader.result));
    reader.addEventListener("error", () => finish(null));
    reader.readAsDataURL(file);
  }

  function clear() {
    pendingReader = null;
    entries.clear();
    nextImageNumber = 1;
    render();
  }

  return {
    entries,
    imageLabel,
    imageToken,
    render,
    reconcile,
    onPaste,
    clear,
    get pending() { return pendingReader !== null; }
  };
}

globalThis.__opc_createSelectionAttachments = createSelectionAttachments;
