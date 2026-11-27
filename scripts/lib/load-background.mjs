import fs from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);
const { background } = JSON.parse(fs.readFileSync(new URL("manifest.json", root), "utf8"));

export function loadBackground(sandbox) {
  const run = (path) => vm.runInContext(
    fs.readFileSync(new URL(path, root), "utf8"), sandbox, { filename: path }
  );
  sandbox.importScripts = (...paths) => {
    if (background.type === "module") {
      throw new TypeError("Module scripts don't support importScripts()");
    }
    paths.forEach(run);
  };
  vm.createContext(sandbox);
  run(background.service_worker);
}
