import { GitError } from "./errors.js";
import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";

export type Remote = {
  readonly name: string;
  readonly fetchUrl: string;
  readonly pushUrl: string;
};

export function parseRemotes(text: string): Remote[] {
  const byName = new Map<string, { fetchUrl: string; pushUrl: string }>();

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split(/\s+/);
    const name = parts[0] ?? "";
    const url = parts[1] ?? "";
    const kind = parts[2] ?? "";
    if (!name || !url) continue;

    const entry = byName.get(name) ?? { fetchUrl: "", pushUrl: "" };
    if (kind === "(fetch)") entry.fetchUrl = url;
    if (kind === "(push)") entry.pushUrl = url;
    byName.set(name, entry);
  }

  return [...byName.entries()].map(([name, entry]) => ({
    name,
    fetchUrl: entry.fetchUrl,
    pushUrl: entry.pushUrl,
  }));
}

export async function readRemotes(directory: string): Promise<Remote[]> {
  const root = await resolveRoot(directory);
  const result = await git({ directory: root, args: ["remote", "-v"], read: true });
  return parseRemotes(result.stdout);
}

function assertName(value: string, label: string): string {
  const clean = value.trim();
  if (!clean || clean.startsWith("-")) throw new GitError("unknown", `Invalid ${label}`);
  return clean;
}

export async function addRemote(
  directory: string,
  name: string,
  url: string,
  signal?: AbortSignal,
): Promise<void> {
  const remote = assertName(name, "remote name");
  const target = assertName(url, "remote url");
  const root = await resolveRoot(directory);
  await git({ directory: root, args: ["remote", "add", remote, target], read: false, signal });
}

export async function removeRemote(
  directory: string,
  name: string,
  signal?: AbortSignal,
): Promise<void> {
  const remote = assertName(name, "remote name");
  const root = await resolveRoot(directory);
  await git({ directory: root, args: ["remote", "remove", remote], read: false, signal });
}
