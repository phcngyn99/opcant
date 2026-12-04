function createPromptView({ h, documentApi, nodeApi }) {
  function promptDisplayNodes(prompt, editing = false) {
    const nodes = [];
    let offset = 0;
    for (const match of String(prompt || "").matchAll(/@<((?: > |[^>\n])+)>|\[(IMG #\d+|Image(?: \d+)?)\]/g)) {
      const [token, selector, image] = match;
      const tag = selector?.split(" > ").at(-1).match(/^[a-z][\w-]*/i)?.[0];
      nodes.push(documentApi.createTextNode(prompt.slice(offset, match.index)));
      const label = image?.replace(/^Image (\d+)$/, "IMG #$1") || tag || "element";
      nodes.push(h("span", {
        className: `prompt-pill ${image ? "prompt-image" : "prompt-mention"}`,
        text: label,
        attrs: { title: selector || image, "data-prompt-token": editing ? token : null, contenteditable: editing ? "false" : null }
      }));
      offset = match.index + token.length;
    }
    nodes.push(documentApi.createTextNode(String(prompt || "").slice(offset)));
    return nodes;
  }
  function entryPromptText(entry) {
    const text = typeof entry?.comment === "string" ? entry.comment.trim() : "";
    return text || "No comment";
  }
  function readDonePrompt(editor) {
    const readNode = (node) => {
      if (node.nodeType === nodeApi.TEXT_NODE)
        return node.textContent;
      if (node.dataset?.promptToken)
        return node.dataset.promptToken;
      if (node.nodeName === "BR")
        return "\n";
      const text = Array.from(node.childNodes, readNode).join("");
      return node !== editor && ["DIV", "P"].includes(node.nodeName) ? "\n" + (text === "\n" ? "" : text) : text;
    };
    return readNode(editor);
  }
  return { promptDisplayNodes, entryPromptText, readDonePrompt };
}

globalThis.createPromptView = createPromptView;
