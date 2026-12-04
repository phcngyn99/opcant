function createSelectionComposerService({ sendMessage, serializeNote }) {
  async function submit({ pick, comment, attachments, targetMode }) {
    const selected = await pick;
    if (!selected?.ok)
      throw new Error(selected?.error || "Could not select this target.");
    const response = await sendMessage({
      type: "panel_submit_annotation",
      comment: serializeNote(comment),
      attachment: attachments.size
        ? Array.from(attachments, ([number, dataUrl]) => ({ number, dataUrl }))
        : null,
      targetMode
    });
    if (!response?.ok)
      throw new Error(response?.error || "Could not add the annotation.");
    return response;
  }

  return { submit };
}

globalThis.__opc_createSelectionComposerService = createSelectionComposerService;
