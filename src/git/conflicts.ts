import { readFile, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { GitError } from "./errors.js";
import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";

export type ResolveStrategy = "ours" | "theirs" | "both";

function safePath(root: string, path: string): string {
  const clean = path.trim();
  if (!clean || clean.startsWith("-")) throw new GitError("unknown", "Invalid path");
  const full = resolve(root, clean);
  if (full !== root && !full.startsWith(`${root}${sep}`)) {
    throw new GitError("unknown", "Path escapes the repository");
  }
  return clean;
}

function mergeMarkers(text: string): string {
  const output: string[] = [];
  let ours: string[] = [];
  let theirs: string[] = [];
  let state: "normal" | "ours" | "base" | "theirs" = "normal";

  for (const line of text.split("\n")) {
    if (line.startsWith("<<<<<<<")) {
      state = "ours";
      ours = [];
      continue;
    }
    if (state === "ours" && line.startsWith("|||||||")) {
      state = "base";
      continue;
    }
    if (state === "ours" && line.startsWith("=======")) {
      state = "theirs";
      continue;
    }
    if (state === "base" && line.startsWith("=======")) {
      state = "theirs";
      continue;
    }
    if (state === "theirs" && line.startsWith(">>>>>>>")) {
      output.push(...ours, ...theirs);
      ours = [];
      theirs = [];
      state = "normal";
      continue;
    }

    if (state === "ours") ours.push(line);
    else if (state === "theirs") theirs.push(line);
    else if (state === "normal") output.push(line);
  }

  if (state !== "normal") throw new GitError("conflict", "Unterminated conflict markers");
  return output.join("\n");
}

export async function readConflicts(directory: string): Promise<string[]> {
  const root = await resolveRoot(directory);
  const result = await git({
    directory: root,
    args: ["diff", "--name-only", "--diff-filter=U"],
    read: true,
    allowFailure: true,
  });
  if (result.code !== 0) return [];
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export async function resolveConflict(
  directory: string,
  path: string,
  strategy: ResolveStrategy,
  signal?: AbortSignal,
): Promise<void> {
  const root = await resolveRoot(directory);
  const clean = safePath(root, path);

  if (strategy === "both") {
    const full = resolve(root, clean);
    const text = await readFile(full, "utf8");
    await writeFile(full, mergeMarkers(text), "utf8");
  } else {
    const result = await git({
      directory: root,
      args: ["checkout", strategy === "ours" ? "--ours" : "--theirs", "--", clean],
      read: false,
      allowFailure: true,
      signal,
    });
    if (result.code !== 0 && !result.stderr.includes("pathspec")) {
      throw new GitError("unknown", result.stderr.trim() || "Could not resolve conflict", {
        stderr: result.stderr,
        exitCode: result.code,
      });
    }
  }

  await git({ directory: root, args: ["add", "--", clean], read: false, signal });
}
