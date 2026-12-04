import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../panel/prompt-view.js", import.meta.url), "utf8"), sandbox);
const prompts = sandbox.createPromptView({
  h: (tag, props) => ({ tag, ...props }),
  documentApi: { createTextNode: (text) => ({ text }) },
  nodeApi: { TEXT_NODE: 3 }
});

const display = prompts.promptDisplayNodes("Match @<:scope > div > button:nth-of-type(2)> to [IMG #2].");
assert.equal(display[0].text, "Match ");
assert.equal(display[1].text, "button");
assert.equal(display[1].className, "prompt-pill prompt-mention");
assert.equal(display[1].attrs.title, ":scope > div > button:nth-of-type(2)");
assert.equal(display[3].text, "IMG #2");
assert.equal(display[3].className, "prompt-pill prompt-image");
assert.equal(display.at(-1).text, ".");
const editing = prompts.promptDisplayNodes("Use @<:scope > button> and [Image 1]", true);
assert.equal(editing[1].attrs["data-prompt-token"], "@<:scope > button>");
assert.equal(editing[1].attrs.contenteditable, "false");
assert.equal(editing[3].text, "IMG #1");
assert.equal(prompts.entryPromptText({ comment: "  Keep this  " }), "Keep this");
assert.equal(prompts.entryPromptText({ comment: " " }), "No comment");

const prompt = { childNodes: [
  { dataset: { promptToken: "@<:scope > h2:nth-of-type(1)>" } },
  { nodeType: 3, textContent: " to orange" },
  { nodeName: "DIV", childNodes: [
    { nodeType: 3, textContent: "Compare " },
    { dataset: { promptToken: "[IMG #1]" } },
    { nodeName: "BR" }
  ] }
] };
assert.equal(prompts.readDonePrompt(prompt), "@<:scope > h2:nth-of-type(1)> to orange\nCompare [IMG #1]\n");

process.stdout.write("Prompt view contracts passed\n");
