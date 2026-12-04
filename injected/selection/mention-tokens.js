function createSelectionMentionTokens({
  comment,
  attachments,
  imageToken,
  imageLabel,
  relativeSelector,
  pageSelector,
  getPickedElement
}) {
  const references = new Map();
  const mentionPattern = /(^|[\s([{])(@{1,2}[a-z][a-z0-9-]*)(?![\w-])/g;

  function* promptPills() {
    const tokens = new RegExp(`${mentionPattern.source}|\\[IMG #(\\d+)\\]`, "g");
    for (const match of comment.value.matchAll(tokens)) {
      const imageNumber = match[3];
      const token = imageNumber ? match[0] : match[2];
      if (imageNumber ? !attachments.has(Number(imageNumber)) : !references.has(token)) continue;
      const start = match.index + (match[1]?.length || 0);
      yield { token, imageNumber, start, end: start + token.length };
    }
  }

  function mentionLabel(element, start, page) {
    for (const [token, reference] of references) {
      if (reference.element === element && reference.page === page) return token;
    }
    const base = `${page ? "@@" : "@"}${element.localName.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;
    const used = new Set(Array.from(comment.value.matchAll(mentionPattern))
      .filter((match) => match.index + match[1].length !== start)
      .map((match) => match[2]));
    let token = base;
    for (let index = 2; references.has(token) || used.has(token); index++) token = `${base}-${index}`;
    references.set(token, { element, page, selector: pageSelector(element) });
    return token;
  }

  function serialize(value = comment.value) {
    const pickedElement = getPickedElement();
    return value.replace(mentionPattern, (match, prefix, token) => {
      const reference = references.get(token);
      if (!reference) return match;
      const selector = !reference.element.isConnected ? reference.selector
        : !reference.page && pickedElement?.contains(reference.element) ? relativeSelector(reference.element)
        : pageSelector(reference.element);
      return `${prefix}@<${selector}>`;
    });
  }

  return { references, mentionPattern, imageToken, imageLabel, promptPills, mentionLabel, serialize };
}

globalThis.__opc_createSelectionMentionTokens = createSelectionMentionTokens;
