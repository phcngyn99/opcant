import assert from "node:assert/strict";
import fs from "node:fs";

const panel = fs.readFileSync(new URL("../sidepanel.js", import.meta.url), "utf8");
const panelCss = fs.readFileSync(new URL("../sidepanel.html", import.meta.url), "utf8");
const composer = fs.readFileSync(new URL("../injected/selection.js", import.meta.url), "utf8");

assert.ok(panel.includes("done: []"), "panel state tracks completed batches");
assert.ok(panel.includes("function doneNode()"), "panel renders a Done section");
assert.ok(panel.includes('type: "resend_done_annotation"'), "Done editor resends selected batch");
assert.ok(panel.includes('type: "done_shots"'), "Done details load saved screenshots");
assert.ok(panel.includes('"aria-label": `Edit prompt for'), "pencil control has an accessible name");
assert.ok(panel.includes("Original screenshot unavailable. Resend is disabled."), "missing screenshot explains disabled resend");
assert.ok(panel.includes('"aria-label": editing ? "Cancel prompt edit"'), "Done editor has an accessible cancel control");
assert.ok(panel.includes('text: state.doneBusy ? "Resending…" : "Resend"'), "editor exposes a Resend action");
assert.ok(panel.includes("editing && state.doneShots[key] ? sentPreviewNode(state.doneShots[key], \"Enlarge original screenshot\") : null") && panel.includes("editing\n            ? h(\"textarea\"") && panel.includes(": null,\n          editing && state.doneShotErrors[key]"), "Done card hides duplicate prompt details until editing");
assert.match(panel, /const scrollTop = document\.scrollingElement\?\.scrollTop[\s\S]*?app\.replaceChildren\(ui\)[\s\S]*?document\.scrollingElement\.scrollTop = scrollTop/, "panel rerenders preserve scroll position during section toggles");
assert.ok(panelCss.includes(".send-bar .btn") && panel.includes('className: "btn full send"'), "Done resend spans the panel width");
assert.match(panelCss, /html\s*\{[^}]*scrollbar-gutter:\s*stable;/, "section toggles keep viewport width stable when scrollbar state changes");
assert.match(composer, /\.add-mode-pill\s*\{[^}]*left:\s*0;/, "mode indicator starts at second d");
assert.match(composer, /\.add-mode-pill\s*\{[^}]*width:\s*8px;[^}]*max-width:\s*8px;[\s\S]*?font-size:\s*0;/, "mode indicator is compact enough to stay inside Add face");
assert.match(composer, /\.add-mode-pill\[data-mode="sub"\]::before\s*\{\s*content:\s*"S";/, "Sub mode indicator is distinct");
assert.match(composer, /\.actions\s*\{[^}]*align-items:\s*center;[^}]*\}/, "composer actions align controls");
assert.match(composer, /width:\s*min\(320px,\s*calc\(100vw - 2 \* var\(--spacing-3\)\)\)[\s\S]*?max-width:\s*calc\(100vw - 2 \* var\(--spacing-3\)\)/, "composer width stays inside viewport");
assert.match(composer, /\.add-split button\[type="submit"\]\s*\{[^}]*width:\s*3\.5rem;[^}]*max-width:\s*3\.5rem;/, "Add face keeps bounded width");

console.log("Done UI assertions passed");
