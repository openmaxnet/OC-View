import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";
import type { FileKind, FileStatus, RepoInfo, RepoStatus } from "./types.js";

type StatusPayload = Omit<RepoStatus, "root">;

function splitFields(record: string, count: number): string[] {
  const out: string[] = [];
  let index = 0;
  for (let i = 0; i < count; i++) {
    const space = record.indexOf(" ", index);
    if (space === -1) {
      out.push(record.slice(index));
      return out;
    }
    out.push(record.slice(index, space));
    index = space + 1;
  }
  out.push(record.slice(index));
  return out;
}

function kindOf(index: string, worktree: string): FileKind {
  if (index === "R") return "renamed";
  if (index === "C") return "copied";
  if (index === "A" || worktree === "A") return "added";
  if (index === "D" || worktree === "D") return "deleted";
  return "modified";
}

function fileStatus(index: string, worktree: string, path: string, origPath?: string): FileStatus {
  const staged = index !== "." && index !== "?";
  const unstaged = worktree !== ".";
  const base = {
    path,
    kind: kindOf(index, worktree),
    index,
    worktree,
    staged,
    unstaged,
  };
  return origPath === undefined ? base : { ...base, origPath };
}

export function parseStatus(text: string): StatusPayload {
  const files: FileStatus[] = [];
  let branch: string | null = null;
  let detached = false;
  let oid: string | null = null;
  let upstream: string | null = null;
  let ahead = 0;
  let behind = 0;

  const chunks = text.split("\0");
  for (let i = 0; i < chunks.length; i++) {
    let record = chunks[i];
    if (record === undefined) continue;
    record = record.replace(/^\n+/, "");
    if (record.length === 0) continue;

    if (record.startsWith("#")) {
      for (const line of record.split("\n")) {
        const header = line.trim();
        if (header.startsWith("# branch.oid ")) {
          const value = header.slice("# branch.oid ".length);
          oid = value === "(initial)" ? null : value;
        } else if (header.startsWith("# branch.head ")) {
          const value = header.slice("# branch.head ".length);
          if (value === "(detached)") {
            detached = true;
            branch = null;
          } else {
            branch = value;
          }
        } else if (header.startsWith("# branch.upstream ")) {
          upstream = header.slice("# branch.upstream ".length);
        } else if (header.startsWith("# branch.ab ")) {
          const match = /\+(\d+)\s+-(\d+)/.exec(header);
          if (match) {
            ahead = Number(match[1] ?? 0);
            behind = Number(match[2] ?? 0);
          }
        }
      }
      continue;
    }

    const tag = record[0];
    if (tag === "1") {
      const fields = splitFields(record, 8);
      const xy = fields[1] ?? "..";
      const path = fields[8];
      if (path) files.push(fileStatus(xy[0] ?? ".", xy[1] ?? ".", path));
    } else if (tag === "2") {
      const fields = splitFields(record, 9);
      const xy = fields[1] ?? "..";
      const path = fields[9];
      const origPath = chunks[++i];
      if (path) files.push(fileStatus(xy[0] ?? ".", xy[1] ?? ".", path, origPath));
    } else if (tag === "u") {
      const fields = splitFields(record, 10);
      const xy = fields[1] ?? "UU";
      const path = fields[10];
      if (path) {
        files.push({
          path,
          kind: "conflict",
          index: xy[0] ?? "U",
          worktree: xy[1] ?? "U",
          staged: false,
          unstaged: true,
        });
      }
    } else if (tag === "?") {
      const path = record.slice(2);
      if (path) {
        files.push({
          path,
          kind: "untracked",
          index: "?",
          worktree: "?",
          staged: false,
          unstaged: true,
        });
      }
    }
  }

  return { branch, detached, oid, upstream, ahead, behind, files };
}

export async function readStatus(directory: string): Promise<RepoStatus> {
  const root = await resolveRoot(directory);
  const result = await git({
    directory: root,
    args: ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"],
    read: true,
  });
  return { root, ...parseStatus(result.stdout) };
}

export async function readInfo(directory: string): Promise<RepoInfo> {
  const root = await resolveRoot(directory);

  const [branchResult, oidResult, upstreamResult] = await Promise.all([
    git({
      directory: root,
      args: ["symbolic-ref", "--short", "-q", "HEAD"],
      read: true,
      allowFailure: true,
    }),
    git({
      directory: root,
      args: ["rev-parse", "--verify", "-q", "HEAD"],
      read: true,
      allowFailure: true,
    }),
    git({
      directory: root,
      args: ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
      read: true,
      allowFailure: true,
    }),
  ]);

  const branch = branchResult.code === 0 ? branchResult.stdout.trim() || null : null;
  const oid = oidResult.code === 0 ? oidResult.stdout.trim() || null : null;
  const upstream = upstreamResult.code === 0 ? upstreamResult.stdout.trim() || null : null;

  let ahead = 0;
  let behind = 0;
  if (upstream) {
    const counts = await git({
      directory: root,
      args: ["rev-list", "--left-right", "--count", "@{u}...HEAD"],
      read: true,
      allowFailure: true,
    });
    if (counts.code === 0) {
      const [behindText, aheadText] = counts.stdout.trim().split(/\s+/);
      behind = Number(behindText ?? 0) || 0;
      ahead = Number(aheadText ?? 0) || 0;
    }
  }

  return { root, branch, detached: branch === null, oid, upstream, ahead, behind };
}
