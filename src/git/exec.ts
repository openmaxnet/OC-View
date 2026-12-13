import { spawn } from "node:child_process";
import { classify, GitError } from "./errors.js";

export type GitOptions = {
  readonly directory: string;
  readonly args: readonly string[];
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number | undefined;
  readonly read?: boolean | undefined;
  readonly allowFailure?: boolean | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
};

export type GitResult = {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
};

const CONFIG = [
  "-c",
  "core.quotepath=false",
  "-c",
  "color.ui=false",
  "-c",
  "core.pager=cat",
  "-c",
  "advice.detachedHead=false",
];

export async function git(options: GitOptions): Promise<GitResult> {
  const { directory, args, signal, timeoutMs = 15_000, read = true } = options;

  if (signal?.aborted) throw new GitError("cancelled", "Git operation cancelled");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_PAGER: "cat",
    LC_ALL: "C",
    LANG: "C",
  };
  if (read) env.GIT_OPTIONAL_LOCKS = "0";
  if (options.env) Object.assign(env, options.env);

  const child = spawn("git", [...CONFIG, ...args], {
    cwd: directory,
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  let timedOut = false;

  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });

  const timer = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
  }, timeoutMs);

  const onAbort = () => child.kill("SIGKILL");
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const code = await new Promise<number>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", (value) => resolve(value ?? -1));
    });

    if (timedOut) {
      throw new GitError("timeout", `git ${args[0] ?? ""} timed out after ${timeoutMs}ms`, {
        stderr,
        exitCode: code,
      });
    }
    if (signal?.aborted) {
      throw new GitError("cancelled", "Git operation cancelled", { stderr, exitCode: code });
    }
    if (code !== 0 && !options.allowFailure) {
      throw classify(stderr, code);
    }

    return { stdout, stderr, code };
  } catch (error) {
    if (error instanceof GitError) throw error;
    throw new GitError("unknown", error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
