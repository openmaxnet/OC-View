import { resolve } from "node:path";
import { GitError } from "./errors.js";
import { git } from "./exec.js";

export async function resolveRoot(directory: string): Promise<string> {
  const result = await git({
    directory,
    args: ["rev-parse", "--show-toplevel"],
    read: true,
    allowFailure: true,
  });

  if (result.code !== 0) {
    throw new GitError("not_a_repo", "Not a git repository", {
      stderr: result.stderr,
      exitCode: result.code,
    });
  }

  const root = result.stdout.trim();
  return root ? resolve(root) : resolve(directory);
}

export async function isRepository(directory: string): Promise<boolean> {
  const result = await git({
    directory,
    args: ["rev-parse", "--is-inside-work-tree"],
    read: true,
    allowFailure: true,
  });
  return result.code === 0 && result.stdout.trim() === "true";
}
