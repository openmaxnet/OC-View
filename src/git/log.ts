import { classify } from "./errors.js";
import { git } from "./exec.js";
import { layoutGraph } from "./graph.js";
import { resolveRoot } from "./repo.js";
import type {
  Commit,
  CommitDetail,
  CommitRef,
  FileChange,
  LogOptions,
  LogResult,
} from "./types.js";

const LOG_FORMAT = "%H%x00%P%x00%an%x00%ae%x00%at%x00%s%x00%D%x01";

function parseRefs(raw: string): CommitRef[] {
  if (!raw.trim()) return [];

  const refs: CommitRef[] = [];
  for (const part of raw.split(", ")) {
    const token = part.trim();
    if (!token) continue;

    if (token.startsWith("tag: ")) {
      refs.push({ name: token.slice(5), kind: "tag", current: false });
      continue;
    }

    if (token.includes(" -> ")) {
      const [left, right] = token.split(" -> ");
      if (right) refs.push({ name: right, kind: "head", current: left?.trim() === "HEAD" });
      continue;
    }

    if (token === "HEAD") {
      refs.push({ name: "HEAD", kind: "head", current: true });
      continue;
    }

    const kind = /^(origin|upstream|fork)\//.test(token) ? "remote" : "head";
    refs.push({ name: token, kind, current: false });
  }

  return refs;
}

export function parseLog(text: string): Commit[] {
  const records = text.split("\x01");
  const commits: Commit[] = [];

  for (const raw of records) {
    const record = raw.replace(/^\n+/, "").replace(/\n+$/, "");
    if (!record) continue;

    const fields = record.split("\x00");
    const sha = (fields[0] ?? "").trim();
    if (!/^[0-9a-f]+$/i.test(sha)) continue;

    commits.push({
      sha,
      parents: (fields[1] ?? "").split(" ").filter(Boolean),
      author: fields[2] ?? "",
      email: fields[3] ?? "",
      time: Number(fields[4] ?? 0) || 0,
      subject: fields[5] ?? "",
      refs: parseRefs(fields[6] ?? ""),
    });
  }

  return commits;
}

function isMissingHistory(stderr: string): boolean {
  return /does not have any commits yet|unknown revision|bad revision|ambiguous argument/i.test(
    stderr,
  );
}

export async function readLog(directory: string, options: LogOptions = {}): Promise<LogResult> {
  const root = await resolveRoot(directory);
  const limit = Math.min(Math.max(options.limit ?? 200, 1), 1000);
  const skip = Math.max(0, options.skip ?? 0);

  const args = [
    "log",
    "--topo-order",
    "--date-order",
    `--max-count=${limit}`,
    `--skip=${skip}`,
    `--format=${LOG_FORMAT}`,
  ];
  if (options.all) args.push("--all");
  if (options.ref) args.push(options.ref);
  if (options.author) args.push(`--author=${options.author}`);
  if (options.since) args.push(`--since=${options.since}`);
  if (options.path) args.push("--", options.path);

  const result = await git({ directory: root, args, read: true, allowFailure: true });
  if (result.code !== 0) {
    if (isMissingHistory(result.stderr)) {
      return { rows: [], hasMore: false, nextSkip: skip };
    }
    throw classify(result.stderr, result.code);
  }

  const commits = parseLog(result.stdout);
  return {
    rows: layoutGraph(commits),
    hasMore: commits.length >= limit,
    nextSkip: skip + commits.length,
  };
}

function parseNameStatus(text: string): FileChange[] {
  const files: FileChange[] = [];

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    const code = parts[0] ?? "";
    if (!code) continue;

    if (code.startsWith("R") || code.startsWith("C")) {
      const origPath = parts[1];
      const path = parts[2];
      if (path) files.push(origPath ? { path, origPath, code } : { path, code });
    } else {
      const path = parts[1];
      if (path) files.push({ path, code });
    }
  }

  return files;
}

export async function readCommit(directory: string, sha: string): Promise<CommitDetail> {
  const root = await resolveRoot(directory);

  const [showResult, filesResult] = await Promise.all([
    git({
      directory: root,
      args: ["show", "-s", `--format=${LOG_FORMAT}`, sha],
      read: true,
    }),
    git({
      directory: root,
      args: [
        "show",
        "--name-status",
        "--format=",
        "--no-color",
        "--no-ext-diff",
        "--find-renames",
        sha,
      ],
      read: true,
    }),
  ]);

  const commit = parseLog(showResult.stdout)[0];
  if (!commit) {
    throw new Error(`Commit not found: ${sha}`);
  }

  return { commit, files: parseNameStatus(filesResult.stdout) };
}
