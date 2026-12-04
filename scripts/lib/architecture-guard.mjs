import path from "node:path";

const PURE_MODULES = new Set([
  "background/domain.js",
  "plugin/v2/contracts.js",
  "panel/formatters.js"
]);

function runtimeOf(file) {
  if (file === "background.js" || file.startsWith("background/")) return "background";
  if (file === "sidepanel.js" || file === "sidepanel-picker.js" || file === "sidepanel-dev.js" || file.startsWith("panel/")) return "panel";
  if (file.startsWith("injected/")) return "injected";
  if (file.startsWith("plugin/")) return "plugin";
  return null;
}

function importedPaths(source) {
  const result = [];
  const pattern = /\b(?:import|export)\s+(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
  for (const match of source.matchAll(pattern)) result.push(match[1] || match[2]);
  return result;
}

function resolveImport(from, specifier, sources) {
  if (!specifier.startsWith(".")) return null;
  const candidate = path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier));
  if (sources.has(candidate)) return candidate;
  if (!path.posix.extname(candidate) && sources.has(`${candidate}.js`)) return `${candidate}.js`;
  if (!path.posix.extname(candidate) && sources.has(`${candidate}.mjs`)) return `${candidate}.mjs`;
  return candidate;
}

function packagePath(file) {
  return file.startsWith("plugin/") ? file.slice("plugin/".length) : null;
}

function findCycles(graph) {
  const errors = [];
  const states = new Map();
  const stack = [];
  function visit(file) {
    states.set(file, 1);
    stack.push(file);
    for (const target of graph.get(file) || []) {
      if (!graph.has(target)) continue;
      if (states.get(target) === 1) {
        const cycle = stack.slice(stack.indexOf(target)).concat(target);
        errors.push(`circular dependency: ${cycle.join(" -> ")}`);
      } else if (!states.has(target)) {
        visit(target);
      }
    }
    stack.pop();
    states.set(file, 2);
  }
  for (const file of graph.keys()) if (!states.has(file)) visit(file);
  return errors;
}

export function verifyArchitecture({ sources, pluginFiles = [] }) {
  const packageAllowlist = new Set(pluginFiles.map((file) => path.posix.normalize(file.replace(/^\.\//, ""))));
  const graph = new Map();
  const errors = [];
  for (const [file, source] of sources) {
    const dependencies = [];
    for (const specifier of importedPaths(source)) {
      const target = resolveImport(file, specifier, sources);
      if (!target) continue;
      dependencies.push(target);
      if (!sources.has(target))
        errors.push(`${file} imports missing local module ${target}`);
      const fromRuntime = runtimeOf(file);
      const toRuntime = runtimeOf(target);
      if (fromRuntime && toRuntime && fromRuntime !== toRuntime)
        errors.push(`${file} imports ${target} and crosses runtime boundary`);
      if (PURE_MODULES.has(file))
        errors.push(`${file} imports ${target}: pure domain module imports runtime code`);
      if (file.startsWith("plugin/") && packagePath(target) && !packageAllowlist.has(packagePath(target)))
        errors.push(`${target} is imported by ${file} but is missing from plugin package allowlist`);
    }
    graph.set(file, dependencies.filter((target) => sources.has(target)));
  }
  errors.push(...findCycles(graph));
  return [...new Set(errors)].sort();
}
