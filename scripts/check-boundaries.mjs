import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "src");

const violations = [];

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry)) files.push(full);
  }
  return files;
}

function check(file, pattern, message) {
  const text = readFileSync(file, "utf8");
  if (pattern.test(text)) {
    violations.push(`${relative(root, file)}: ${message}`);
  }
}

for (const file of walk(src)) {
  const relativePath = relative(root, file).replaceAll("\\", "/");

  if (relativePath.startsWith("src/gui")) {
    check(file, /from\s+["']node:/, "GUI must not import Node built-ins");
    check(file, /from\s+["']child_process["']/, "GUI must not import child_process");
  }

  if (relativePath.startsWith("src/git")) {
    check(file, /from\s+["']solid-js["']/, "git layer must not import solid-js");
    check(file, /from\s+["']@opencode\/plugin\/gui["']/, "git layer must not import the GUI SDK");
    check(file, /from\s+["']\.\.\/gui/, "git layer must not import src/gui");
  }

  if (relativePath === "src/git/graph.ts") {
    check(file, /from\s+["']node:/, "graph.ts must stay pure (no Node built-ins)");
    check(file, /from\s+["']solid-js["']/, "graph.ts must stay pure (no solid-js)");
    check(file, /\b(document|window)\./, "graph.ts must stay pure (no DOM globals)");
  }

  if (relativePath === "src/rpc.ts") {
    check(file, /from\s+["']node:/, "rpc.ts must not import Node built-ins");
  }
}

if (violations.length > 0) {
  console.error("Boundary violations:");
  for (const violation of violations) console.error(`  - ${violation}`);
  process.exit(1);
}

console.log("Boundaries OK");
