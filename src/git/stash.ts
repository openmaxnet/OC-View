import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";
import type { StashInfo } from "./types.js";

export function parseStashes(text: string): StashInfo[] {
  const stashes: StashInfo[] = [];

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const fields = line.split("\x00");
    const ref = fields[0] ?? "";
    if (!ref) continue;
    stashes.push({
      ref,
      message: fields[1] ?? "",
      time: Number(fields[2] ?? 0) || 0,
    });
  }

  return stashes;
}

export async function readStashes(directory: string): Promise<StashInfo[]> {
  const root = await resolveRoot(directory);
  const result = await git({
    directory: root,
    args: ["stash", "list", "--format=%gd%x00%gs%x00%ct"],
    read: true,
  });
  return parseStashes(result.stdout);
}
