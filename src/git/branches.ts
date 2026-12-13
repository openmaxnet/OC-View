import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";
import type { BranchInfo, BranchList } from "./types.js";

const FORMAT =
  "%(refname)%00%(refname:short)%00%(objectname:short)%00%(upstream:short)%00%(HEAD)%00%(symref)";

export function parseBranches(text: string): BranchList {
  const local: BranchInfo[] = [];
  const remote: BranchInfo[] = [];
  const tags: BranchInfo[] = [];

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const fields = line.split("\x00");
    const refname = fields[0] ?? "";
    const name = fields[1] ?? "";
    const sha = fields[2] ?? "";
    const upstream = fields[3] ?? "";
    const head = fields[4] ?? "";
    const symref = fields[5] ?? "";
    if (!refname || !name) continue;

    // `origin/HEAD` and other symbolic refs are not branches the user can check out.
    if (symref) continue;

    const item: BranchInfo = {
      name,
      sha,
      upstream: upstream || null,
      current: head === "*",
      kind: refname.startsWith("refs/heads/")
        ? "head"
        : refname.startsWith("refs/remotes/")
          ? "remote"
          : "tag",
    };

    if (item.kind === "head") local.push(item);
    else if (item.kind === "remote") remote.push(item);
    else tags.push(item);
  }

  return { local, remote, tags };
}

export type BranchOptions = {
  readonly includeRemote?: boolean | undefined;
  readonly includeTags?: boolean | undefined;
};

export async function readBranches(
  directory: string,
  options: BranchOptions = {},
): Promise<BranchList> {
  const root = await resolveRoot(directory);
  const refs = ["refs/heads"];
  if (options.includeRemote ?? true) refs.push("refs/remotes");
  if (options.includeTags ?? true) refs.push("refs/tags");

  const result = await git({
    directory: root,
    args: ["for-each-ref", `--format=${FORMAT}`, ...refs],
    read: true,
  });

  return parseBranches(result.stdout);
}
