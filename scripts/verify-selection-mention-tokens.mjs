import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const context = {};
vm.createContext(context);
vm.runInContext(fs.readFileSync(new URL("../injected/selection/mention-tokens.js", import.meta.url), "utf8"), context);
const createMentionTokens = context.__opc_createSelectionMentionTokens;
const background = fs.readFileSync(new URL("../background.js", import.meta.url), "utf8");
assert.match(background, /"injected\/selection\/attachments\.js", "injected\/selection\/mention-tokens\.js", "injected\/selection\/hierarchy-view\.js", "injected\/selection\/input-controller\.js", "injected\/selection\/composer-service\.js", "injected\/selection\/pointer-controller\.js", "injected\/selection\/page-scroll-lock\.js", "injected\/selection\.js"/);
const root = { contains: (element) => element.parent === root };
const comment = { value: "" };
const attachments = new Map([[1, "data:image/png;base64,ONE"]]);
const tokens = createMentionTokens({
  comment,
  attachments,
  imageToken: (number) => `[IMG #${number}]`,
  imageLabel: (number) => `IMG #${number}`,
  relativeSelector: (element) => `:scope > ${element.localName}`,
  pageSelector: (element) => `html > ${element.localName}`,
  getPickedElement: () => root
});

const first = { localName: "button", parent: root, isConnected: true };
const second = { localName: "button", parent: root, isConnected: true };
const page = { localName: "body", isConnected: true };
const firstToken = tokens.mentionLabel(first, 0, false);
const secondToken = tokens.mentionLabel(second, 0, false);
assert.equal(firstToken, "@button");
assert.equal(secondToken, "@button-2");
assert.equal(tokens.mentionLabel(first, 0, false), firstToken);
const pageToken = tokens.mentionLabel(page, 0, true);
comment.value = `${firstToken} ${secondToken} ${pageToken} @unknown [IMG #1] [IMG #2]`;

const pills = [...tokens.promptPills()];
assert.deepEqual(pills.map(({ token, imageNumber }) => [token, imageNumber || null]), [
  [firstToken, null], [secondToken, null], [pageToken, null], ["[IMG #1]", "1"]
]);
assert.equal(tokens.serialize(), "@<:scope > button> @<:scope > button> @<html > body> @unknown [IMG #1] [IMG #2]");
assert.equal(tokens.serialize(firstToken), "@<:scope > button>");

first.isConnected = false;
assert.equal(tokens.serialize().startsWith("@<html > button>"), true);

process.stdout.write("Selection mention token contracts passed\n");
