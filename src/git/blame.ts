import { GitError } from "./errors.js";
import { git } from "./exec.js";
import { resolveRoot } from "./repo.js";

export type BlameLine = {
  readonly line: number;
  readonly sha: string;
  readonly author: string;
  readonly time: number;
  readonly text: string;
};

export function parseBlame(text: string): BlameLine[] {
  const lines: BlameLine[] = [];
  let sha = "";
  let author = "";
  let time = 0;
  let lineNumber = 0;

  for (const raw of text.split("\n")) {
    const header = /^([0-9a-f]{7,64}) \d+ (\d+)(?: \d+)?$/i.exec(raw);
    if (header) {
      sha = header[1] ?? "";
      lineNumber = Number(header[2] ?? 0) || 0;
      author = "";
      time = 0;
      continue;
    }
    if (raw.startsWith("author ")) {
      author = raw.slice("author ".length);
      continue;
    }
    if (raw.startsWith("author-time ")) {
      time = Number(raw.slice("author-time ".length)) || 0;
      continue;
    }
    if (raw.startsWith("\t")) {
      lines.push({ line: lineNumber, sha, author, time, text: raw.slice(1) });
    }
  }

  return lines;
}

export async function readBlame(directory: string, path: string): Promise<BlameLine[]> {
  const clean = path.trim();
  if (!clean || clean.startsWith("-")) throw new GitError("unknown", "Invalid path");
  const root = await resolveRoot(directory);
  const result = await git({
    directory: root,
    args: ["blame", "--line-porcelain", "--", clean],
    read: true,
  });
  return parseBlame(result.stdout);
}
