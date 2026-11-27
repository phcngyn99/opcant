import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

export function loadBackground(sandbox) {
  const run = (path) => vm.runInContext(
    fs.readFileSync(new URL(path, root), "utf8"), sandbox, { filename: path }
  );
  sandbox.importScripts = (...paths) => paths.forEach(run);
  vm.createContext(sandbox);
  run("background.js");
}
