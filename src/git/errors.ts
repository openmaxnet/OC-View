export type GitErrorCode =
  | "not_a_repo"
  | "lock_conflict"
  | "auth_required"
  | "network"
  | "conflict"
  | "dirty_worktree"
  | "no_upstream"
  | "cancelled"
  | "timeout"
  | "unknown";

export class GitError extends Error {
  readonly code: GitErrorCode;
  readonly stderr: string;
  readonly exitCode: number;

  constructor(
    code: GitErrorCode,
    message: string,
    options: { stderr?: string; exitCode?: number; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "GitError";
    this.code = code;
    this.stderr = options.stderr ?? "";
    this.exitCode = options.exitCode ?? -1;
  }
}

export function classify(stderr: string, exitCode: number): GitError {
  const text = stderr.toLowerCase();

  if (text.includes("not a git repository")) {
    return new GitError("not_a_repo", "Not a git repository", { stderr, exitCode });
  }
  if (text.includes("index.lock") && text.includes("file exists")) {
    return new GitError("lock_conflict", "Git index is locked by another process", {
      stderr,
      exitCode,
    });
  }
  if (
    text.includes("authentication failed") ||
    text.includes("could not read username") ||
    text.includes("terminal prompts disabled")
  ) {
    return new GitError("auth_required", "Git needs credentials", { stderr, exitCode });
  }
  if (
    text.includes("could not resolve host") ||
    text.includes("connection timed out") ||
    text.includes("network is unreachable")
  ) {
    return new GitError("network", "Network error", { stderr, exitCode });
  }
  if (text.includes("conflict") || text.includes("automatic merge failed")) {
    return new GitError("conflict", "Git reported a conflict", { stderr, exitCode });
  }
  if (text.includes("your local changes would be overwritten")) {
    return new GitError("dirty_worktree", "Working tree has conflicting changes", {
      stderr,
      exitCode,
    });
  }
  if (text.includes("no upstream branch")) {
    return new GitError("no_upstream", "Current branch has no upstream", { stderr, exitCode });
  }

  return new GitError("unknown", stderr.trim() || `git exited with code ${exitCode}`, {
    stderr,
    exitCode,
  });
}
