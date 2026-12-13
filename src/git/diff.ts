import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";
import type { DiffRequest, DiffResult } from "./types.js";

const MAX_CHARS = 1_000_000;

function clampContext(value: number | undefined): number {
  if (value === undefined || Number.isNaN(value)) return 3;
  return Math.min(Math.max(Math.trunc(value), 0), 50);
}

export async function readDiff(directory: string, request: DiffRequest): Promise<DiffResult> {
  const root = await resolveRoot(directory);
  const context = clampContext(request.context);
  const args: string[] = [];

  if (request.mode === "working") {
    args.push("diff", "--no-color", "--no-ext-diff", "--no-textconv", `-U${context}`);
    if (request.staged) args.push("--cached");
  } else if (request.mode === "branch") {
    args.push(
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      `-U${context}`,
      `${request.base}...HEAD`,
    );
  } else {
    args.push(
      "show",
      "--format=",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      `-U${context}`,
      request.sha,
    );
  }

  if (request.path) args.push("--", request.path);

  const result = await git({ directory: root, args, read: true, allowFailure: true });
  const patch = result.stdout;
  const truncated = patch.length > MAX_CHARS;

  return {
    patch: truncated ? patch.slice(0, MAX_CHARS) : patch,
    truncated,
    binary: /^Binary files |^GIT binary patch/m.test(patch),
  };
}
