import { dirname, isAbsolute } from "node:path";
import { classify, GitError } from "./errors.js";
import { git } from "./exec.js";
import { serialize } from "./queue.js";
import { resolveRoot } from "./repo.js";

function assertPaths(paths: readonly string[]): string[] {
  const clean = paths.map((path) => path.trim()).filter(Boolean);
  for (const path of clean) {
    if (path.startsWith("-")) throw new GitError("unknown", `Invalid path: ${path}`);
  }
  return clean;
}

export async function stage(
  directory: string,
  paths: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  const clean = assertPaths(paths);
  if (clean.length === 0) return;
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["add", "--", ...clean], read: false, signal }),
  );
}

export async function unstage(
  directory: string,
  paths: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  const clean = assertPaths(paths);
  if (clean.length === 0) return;
  const root = await resolveRoot(directory);

  await serialize(root, async () => {
    const result = await git({
      directory: root,
      args: ["restore", "--staged", "--", ...clean],
      read: false,
      allowFailure: true,
      signal,
    });
    if (result.code === 0) return;

    const fallback = await git({
      directory: root,
      args: ["rm", "--cached", "-r", "--ignore-unmatch", "--", ...clean],
      read: false,
      allowFailure: true,
      signal,
    });
    if (fallback.code !== 0) throw classify(fallback.stderr, fallback.code);
  });
}

export async function discard(
  directory: string,
  paths: readonly string[],
  staged = false,
  signal?: AbortSignal,
): Promise<void> {
  const clean = assertPaths(paths);
  if (clean.length === 0) return;
  const root = await resolveRoot(directory);

  await serialize(root, async () => {
    const args = staged
      ? ["restore", "--staged", "--worktree", "--", ...clean]
      : ["restore", "--worktree", "--", ...clean];

    const result = await git({ directory: root, args, read: false, allowFailure: true, signal });
    if (result.code === 0) return;

    const cleanResult = await git({
      directory: root,
      args: ["clean", "-f", "--", ...clean],
      read: false,
      allowFailure: true,
      signal,
    });
    if (cleanResult.code !== 0) throw classify(cleanResult.stderr, cleanResult.code);
  });
}

export async function commitChanges(
  directory: string,
  message: string,
  options: { amend?: boolean | undefined; signoff?: boolean | undefined } = {},
  signal?: AbortSignal,
): Promise<void> {
  const text = message.trim();
  if (!text) throw new GitError("unknown", "Commit message is empty");

  const root = await resolveRoot(directory);
  const args = ["commit", "-m", text];
  if (options.amend) args.push("--amend");
  if (options.signoff) args.push("--signoff");

  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

export async function checkout(
  directory: string,
  ref: string,
  signal?: AbortSignal,
): Promise<void> {
  const target = ref.trim();
  if (!target || target.startsWith("-")) throw new GitError("unknown", "Invalid ref");

  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({
      directory: root,
      args: ["checkout", target],
      read: false,
      timeoutMs: 120_000,
      signal,
    }),
  );
}

export async function stageAll(directory: string, signal?: AbortSignal): Promise<void> {
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["add", "--all"], read: false, signal }),
  );
}

export async function unstageAll(directory: string, signal?: AbortSignal): Promise<void> {
  const root = await resolveRoot(directory);

  await serialize(root, async () => {
    const result = await git({
      directory: root,
      args: ["reset", "-q"],
      read: false,
      allowFailure: true,
      signal,
    });
    if (result.code === 0) return;

    const fallback = await git({
      directory: root,
      args: ["rm", "-r", "--cached", "--ignore-unmatch", "--", "."],
      read: false,
      allowFailure: true,
      signal,
    });
    if (fallback.code !== 0) throw classify(fallback.stderr, fallback.code);
  });
}

export async function undoCommit(directory: string, signal?: AbortSignal): Promise<void> {
  const root = await resolveRoot(directory);

  await serialize(root, async () => {
    const result = await git({
      directory: root,
      args: ["reset", "--soft", "HEAD~1"],
      read: false,
      allowFailure: true,
      signal,
    });
    if (result.code === 0) return;

    // The first commit has no parent: delete HEAD and keep the index.
    const fallback = await git({
      directory: root,
      args: ["update-ref", "-d", "HEAD"],
      read: false,
      allowFailure: true,
      signal,
    });
    if (fallback.code !== 0) throw classify(fallback.stderr, fallback.code);
  });
}

function assertName(name: string, label: string): string {
  const clean = name.trim();
  if (!clean || clean.startsWith("-")) throw new GitError("unknown", `Invalid ${label}`);
  return clean;
}

export async function createBranch(
  directory: string,
  name: string,
  start?: string,
  doCheckout = true,
  signal?: AbortSignal,
): Promise<void> {
  const branch = assertName(name, "branch name");
  const root = await resolveRoot(directory);

  const check = await git({
    directory: root,
    args: ["check-ref-format", "--branch", branch],
    read: true,
    allowFailure: true,
  });
  if (check.code !== 0) throw new GitError("unknown", `Invalid branch name: ${branch}`);

  const args = doCheckout ? ["checkout", "-b", branch] : ["branch", branch];
  if (start) args.push(assertName(start, "start point"));

  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

export async function deleteBranch(
  directory: string,
  name: string,
  force = false,
  signal?: AbortSignal,
): Promise<void> {
  const branch = assertName(name, "branch name");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({
      directory: root,
      args: ["branch", force ? "-D" : "-d", branch],
      read: false,
      signal,
    }),
  );
}

export async function renameBranch(
  directory: string,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<void> {
  const source = assertName(from, "branch name");
  const target = assertName(to, "branch name");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["branch", "-m", source, target], read: false, signal }),
  );
}

export async function fetchRemote(
  directory: string,
  remote?: string,
  signal?: AbortSignal,
): Promise<void> {
  const root = await resolveRoot(directory);
  const args = remote ? ["fetch", remote, "--prune"] : ["fetch", "--all", "--prune"];
  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

export async function pull(
  directory: string,
  mode: "ff-only" | "rebase" | "merge" = "ff-only",
  remote?: string,
  branch?: string,
  signal?: AbortSignal,
): Promise<void> {
  const root = await resolveRoot(directory);
  const flag = mode === "rebase" ? "--rebase" : mode === "merge" ? "--no-rebase" : "--ff-only";
  const args = ["pull", flag];
  if (remote && branch) args.push(remote, branch);

  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

export async function push(
  directory: string,
  options: {
    remote?: string | undefined;
    branch?: string | undefined;
    setUpstream?: boolean | undefined;
    forceWithLease?: boolean | undefined;
  } = {},
  signal?: AbortSignal,
): Promise<void> {
  const root = await resolveRoot(directory);
  const args = ["push"];
  if (options.setUpstream) args.push("-u");
  if (options.forceWithLease) args.push("--force-with-lease");
  if (options.remote) args.push(options.remote);
  if (options.branch) args.push(options.branch);

  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

function assertSha(value: string): string {
  const clean = value.trim();
  if (!/^[0-9a-f]{4,64}$/i.test(clean)) throw new GitError("unknown", "Invalid commit sha");
  return clean;
}

export async function clone(url: string, directory: string, signal?: AbortSignal): Promise<void> {
  const source = assertName(url, "repository url");
  const target = directory.trim();
  if (!target || target.startsWith("-") || !isAbsolute(target)) {
    throw new GitError("unknown", "Clone destination must be an absolute path");
  }

  await git({
    directory: dirname(target),
    args: ["clone", source, target],
    read: false,
    timeoutMs: 300_000,
    signal,
  });
}

export async function merge(
  directory: string,
  ref: string,
  noFf = true,
  signal?: AbortSignal,
): Promise<void> {
  const target = assertName(ref, "ref");
  const root = await resolveRoot(directory);
  const args = ["merge", "--no-edit"];
  if (noFf) args.push("--no-ff");
  args.push(target);

  await serialize(root, () =>
    git({ directory: root, args, read: false, timeoutMs: 120_000, signal }),
  );
}

export async function rebase(directory: string, ref: string, signal?: AbortSignal): Promise<void> {
  const target = assertName(ref, "ref");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["rebase", target], read: false, timeoutMs: 120_000, signal }),
  );
}

export async function cherryPick(
  directory: string,
  sha: string,
  signal?: AbortSignal,
): Promise<void> {
  const target = assertSha(sha);
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({
      directory: root,
      args: ["cherry-pick", target],
      read: false,
      timeoutMs: 120_000,
      signal,
    }),
  );
}

export async function revert(directory: string, sha: string, signal?: AbortSignal): Promise<void> {
  const target = assertSha(sha);
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({
      directory: root,
      args: ["revert", "--no-edit", target],
      read: false,
      timeoutMs: 120_000,
      signal,
    }),
  );
}

export async function reset(
  directory: string,
  ref: string,
  mode: "soft" | "mixed" | "hard" = "mixed",
  signal?: AbortSignal,
): Promise<void> {
  const target = assertName(ref, "ref");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({
      directory: root,
      args: ["reset", `--${mode}`, target],
      read: false,
      timeoutMs: 120_000,
      signal,
    }),
  );
}

export async function createTag(
  directory: string,
  name: string,
  ref?: string,
  message?: string,
  signal?: AbortSignal,
): Promise<void> {
  const tag = assertName(name, "tag name");
  const root = await resolveRoot(directory);
  const args = message ? ["tag", "-a", tag, "-m", message] : ["tag", tag];
  if (ref) args.push(assertName(ref, "ref"));

  await serialize(root, () => git({ directory: root, args, read: false, signal }));
}

export async function deleteTag(
  directory: string,
  name: string,
  signal?: AbortSignal,
): Promise<void> {
  const tag = assertName(name, "tag name");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["tag", "-d", tag], read: false, signal }),
  );
}

export async function stashPush(
  directory: string,
  message?: string,
  includeUntracked = true,
  signal?: AbortSignal,
): Promise<void> {
  const root = await resolveRoot(directory);
  const args = ["stash", "push"];
  if (includeUntracked) args.push("--include-untracked");
  if (message) args.push("-m", message);

  await serialize(root, () => git({ directory: root, args, read: false, signal }));
}

export async function stashApply(
  directory: string,
  ref: string,
  drop = false,
  signal?: AbortSignal,
): Promise<void> {
  const target = assertName(ref, "stash ref");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["stash", drop ? "pop" : "apply", target], read: false, signal }),
  );
}

export async function stashDrop(
  directory: string,
  ref: string,
  signal?: AbortSignal,
): Promise<void> {
  const target = assertName(ref, "stash ref");
  const root = await resolveRoot(directory);
  await serialize(root, () =>
    git({ directory: root, args: ["stash", "drop", target], read: false, signal }),
  );
}
