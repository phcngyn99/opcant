import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyArchitecture } from "./lib/architecture-guard.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sources = new Map();
function addTree(relativeDir) {
  const absoluteDir = path.join(root, relativeDir);
  for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) addTree(relative);
    else if (/\.(?:js|mjs)$/.test(entry.name))
      sources.set(relative, fs.readFileSync(path.join(root, relative), "utf8"));
  }
}

for (const file of ["background.js", "sidepanel.js", "sidepanel-picker.js", "sidepanel-dev.js", "plugin/server.js"])
  sources.set(file, fs.readFileSync(path.join(root, file), "utf8"));
for (const directory of ["background", "panel", "injected", "plugin/v2", "plugin/dist"])
  addTree(directory);

const packageJson = JSON.parse(fs.readFileSync(path.join(root, "plugin/package.json"), "utf8"));
const errors = verifyArchitecture({ sources, pluginFiles: packageJson.files });
assert.deepEqual(errors, [], errors.join("\n"));

const panelHtml = fs.readFileSync(path.join(root, "sidepanel.html"), "utf8");
const scripts = [...panelHtml.matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
const dependencies = ["panel/state.js", "panel/runtime.js", "panel/selection-actions.js", "panel/activity-monitor.js", "panel/formatters.js", "panel/done-presenter.js", "panel/prompt-view.js", "panel/queue-presenter.js", "panel/queue-view.js", "panel/history-view.js", "sidepanel-picker.js", "sidepanel.js"];
assert.deepEqual(scripts.filter((file) => dependencies.includes(file)), dependencies,
  "panel classic scripts load dependencies before their consumers");

process.stdout.write("Project architecture checks passed\n");
