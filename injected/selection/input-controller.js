function createSelectionInputController({
  comment,
  promptPills,
  getMention,
  getTreeOpen,
  getMentionMatches,
  getActiveMentionIndex,
  insertMention,
  updateMention,
  requestSubmit,
  onPaste,
  onPointerMove,
  onPointerLeave,
  onScroll,
  onInput
}) {
  let mounted = false;

  function handleBeforeInput(event) {
    if (event.inputType !== "deleteContentBackward" || event.isComposing || !event.cancelable)
      return;
    const { selectionStart, selectionEnd } = comment;
    let start = selectionStart;
    let end = selectionEnd;
    let touchesPill = false;
    for (const pill of promptPills()) {
      const overlaps = selectionStart === selectionEnd
        ? pill.start < selectionStart && selectionStart <= pill.end
        : pill.start < selectionEnd && selectionStart < pill.end;
      if (!overlaps)
        continue;
      touchesPill = true;
      start = Math.min(start, pill.start);
      end = Math.max(end, pill.end);
    }
    if (!touchesPill)
      return;
    event.preventDefault();
    comment.setRangeText("", start, end, "start");
    comment.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function handleKeyup(event) {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
      updateMention();
  }

  function handleKeydown(event) {
    if (event.isComposing || event.key !== "Enter" || event.shiftKey)
      return;
    event.preventDefault();
    const mention = getMention();
    if (mention) {
      const matches = getMentionMatches();
      if (!mention.page && getTreeOpen() && matches.length)
        insertMention(matches[Math.max(0, getActiveMentionIndex())]);
      return;
    }
    requestSubmit();
  }

  function mount() {
    if (mounted)
      return;
    mounted = true;
    comment.addEventListener("pointermove", onPointerMove);
    comment.addEventListener("pointerleave", onPointerLeave);
    comment.addEventListener("scroll", onScroll);
    comment.addEventListener("paste", onPaste);
    comment.addEventListener("input", onInput);
    comment.addEventListener("beforeinput", handleBeforeInput);
    comment.addEventListener("click", updateMention);
    comment.addEventListener("keyup", handleKeyup);
    comment.addEventListener("keydown", handleKeydown);
  }

  function unmount() {
    if (!mounted)
      return;
    mounted = false;
    comment.removeEventListener("pointermove", onPointerMove);
    comment.removeEventListener("pointerleave", onPointerLeave);
    comment.removeEventListener("scroll", onScroll);
    comment.removeEventListener("paste", onPaste);
    comment.removeEventListener("input", onInput);
    comment.removeEventListener("beforeinput", handleBeforeInput);
    comment.removeEventListener("click", updateMention);
    comment.removeEventListener("keyup", handleKeyup);
    comment.removeEventListener("keydown", handleKeydown);
  }

  return { mount, unmount };
}

globalThis.__opc_createSelectionInputController = createSelectionInputController;
