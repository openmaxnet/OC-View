import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readBranches } from "./branches.js";
import { readConflicts, resolveConflict } from "./conflicts.js";
import { readDiff } from "./diff.js";
import { discoverRepos } from "./discover.js";
import { readLog } from "./log.js";
import {
  checkout,
  clone,
  commitChanges,
  createBranch,
  createTag,
  deleteBranch,
  deleteTag,
  fetchRemote,
  pull,
  push,
  reset,
  stage,
  stageAll,
  stashApply,
  stashPush,
  undoCommit,
  unstageAll,
} from "./ops.js";
import { addRemote, readRemotes, removeRemote } from "./remotes.js";
import { readStashes } from "./stash.js";
import { readInfo, readStatus } from "./status.js";

const repos: string[] = [];

function run(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function runAllowingFailure(cwd: string, args: string[]): void {
  try {
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });
  } catch {
    // A merge conflict exits non-zero and is the expected outcome here.
  }
}

function createRepo(): string {
  const directory = mkdtempSync(join(tmpdir(), "ocview-"));
  repos.push(directory);
  run(directory, ["init", "-q", "-b", "main"]);
  run(directory, ["config", "user.email", "dev@example.com"]);
  run(directory, ["config", "user.name", "Dev"]);
  return directory;
}

afterEach(() => {
  for (const repo of repos.splice(0)) {
    rmSync(repo, { recursive: true, force: true });
  }
});

describe("git engine against a real repository", () => {
  it("reads status, stages, commits and reads the log", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    writeFileSync(join(directory, "a.txt"), "two\n");

    const dirty = await readStatus(directory);
    expect(dirty.branch).toBe("main");
    expect(dirty.files).toHaveLength(1);
    expect(dirty.files[0]?.path).toBe("a.txt");
    expect(dirty.files[0]?.unstaged).toBe(true);
    expect(dirty.files[0]?.staged).toBe(false);

    const diff = await readDiff(directory, { mode: "working" });
    expect(diff.patch).toContain("-one");
    expect(diff.patch).toContain("+two");

    await stage(directory, ["a.txt"]);
    const staged = await readStatus(directory);
    expect(staged.files[0]?.staged).toBe(true);
    expect(staged.files[0]?.unstaged).toBe(false);

    await commitChanges(directory, "second");
    const log = await readLog(directory);
    expect(log.rows).toHaveLength(2);
    expect(log.rows.map((row) => row.column)).toEqual([0, 0]);
    expect(log.rows[0]?.commit.subject).toBe("second");
    expect(log.hasMore).toBe(false);
  });

  it("tracks branches through a merge", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    run(directory, ["checkout", "-q", "-b", "feature"]);
    writeFileSync(join(directory, "b.txt"), "feature\n");
    run(directory, ["add", "b.txt"]);
    run(directory, ["commit", "-q", "-m", "feature work"]);

    run(directory, ["checkout", "-q", "main"]);
    writeFileSync(join(directory, "c.txt"), "main\n");
    run(directory, ["add", "c.txt"]);
    run(directory, ["commit", "-q", "-m", "main work"]);
    run(directory, ["merge", "--no-ff", "-q", "-m", "merge feature", "feature"]);

    const info = await readInfo(directory);
    expect(info.branch).toBe("main");
    expect(info.upstream).toBeNull();
    expect(info.ahead).toBe(0);
    expect(info.behind).toBe(0);

    const log = await readLog(directory);
    expect(log.rows).toHaveLength(4);
    expect(log.rows[0]?.commit.subject).toBe("merge feature");
    expect(log.rows[0]?.commit.parents).toHaveLength(2);
    expect(log.rows[0]?.segments).toContainEqual({ kind: "merge", from: 0, to: 1 });

    const committed = await readDiff(directory, {
      mode: "committed",
      sha: log.rows[1]?.commit.sha ?? "",
    });
    expect(committed.patch.length).toBeGreaterThan(0);

    await checkout(directory, "feature");
    const feature = await readInfo(directory);
    expect(feature.branch).toBe("feature");
  });

  it("returns an empty log for a repository without commits", async () => {
    const directory = createRepo();
    const log = await readLog(directory);
    expect(log.rows).toEqual([]);
    expect(log.hasMore).toBe(false);
  });

  it("stages everything, unstages everything, and undoes a commit", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    writeFileSync(join(directory, "b.txt"), "two\n");

    await stageAll(directory);
    const staged = await readStatus(directory);
    expect(staged.files).toHaveLength(2);
    expect(staged.files.every((file) => file.staged)).toBe(true);

    await unstageAll(directory);
    const unstaged = await readStatus(directory);
    expect(unstaged.files.every((file) => !file.staged)).toBe(true);

    await stageAll(directory);
    await commitChanges(directory, "initial");
    expect((await readLog(directory)).rows).toHaveLength(1);

    await undoCommit(directory);
    expect((await readLog(directory)).rows).toHaveLength(0);
    expect((await readStatus(directory)).files).toHaveLength(2);
  });

  it("creates, lists, and deletes branches", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    await createBranch(directory, "topic");
    expect((await readInfo(directory)).branch).toBe("topic");

    const listed = await readBranches(directory);
    expect(listed.local.map((branch) => branch.name).sort()).toEqual(["main", "topic"]);
    expect(listed.local.find((branch) => branch.name === "topic")?.current).toBe(true);

    await checkout(directory, "main");
    await deleteBranch(directory, "topic", true);
    expect((await readBranches(directory)).local.map((branch) => branch.name)).toEqual(["main"]);
  });

  it("pushes, fetches, and pulls through a local bare remote", async () => {
    const directory = createRepo();
    const remote = mkdtempSync(join(tmpdir(), "ocview-remote-"));
    repos.push(remote);
    run(remote, ["init", "--bare", "-q"]);
    run(directory, ["remote", "add", "origin", remote.replaceAll("\\", "/")]);

    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    await push(directory, { remote: "origin", branch: "main", setUpstream: true });
    const published = await readInfo(directory);
    expect(published.upstream).toBe("origin/main");
    expect(published.ahead).toBe(0);

    writeFileSync(join(directory, "a.txt"), "two\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "second"]);
    expect((await readInfo(directory)).ahead).toBe(1);

    await push(directory);
    expect((await readInfo(directory)).ahead).toBe(0);

    await fetchRemote(directory);
    await pull(directory);
    expect((await readInfo(directory)).branch).toBe("main");

    const branches = await readBranches(directory);
    expect(branches.remote.map((branch) => branch.name)).toContain("origin/main");
  });

  it("creates and deletes tags", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    await createTag(directory, "v1.0.0");
    expect((await readBranches(directory)).tags.map((tag) => tag.name)).toContain("v1.0.0");

    await deleteTag(directory, "v1.0.0");
    expect((await readBranches(directory)).tags).toHaveLength(0);
  });

  it("stashes and restores the working tree", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    writeFileSync(join(directory, "a.txt"), "changed\n");
    writeFileSync(join(directory, "new.txt"), "untracked\n");

    await stashPush(directory, "work in progress");
    expect((await readStatus(directory)).files).toHaveLength(0);

    const stashes = await readStashes(directory);
    expect(stashes).toHaveLength(1);
    expect(stashes[0]?.message).toContain("work in progress");

    await stashApply(directory, stashes[0]?.ref ?? "stash@{0}", true);
    const restored = await readStatus(directory);
    expect(restored.files.map((file) => file.path).sort()).toEqual(["a.txt", "new.txt"]);
    expect(await readStashes(directory)).toHaveLength(0);
  });

  it("soft-resets a branch to an earlier commit", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);
    writeFileSync(join(directory, "a.txt"), "two\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "second"]);

    const before = await readLog(directory);
    const first = before.rows[1]?.commit.sha;
    expect(first).toBeTruthy();

    await reset(directory, first ?? "HEAD~1", "soft");
    expect((await readLog(directory)).rows).toHaveLength(1);
    const status = await readStatus(directory);
    expect(status.files.find((file) => file.path === "a.txt")?.staged).toBe(true);
  });

  it("detects and resolves a merge conflict by keeping both sides", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "base\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    run(directory, ["checkout", "-q", "-b", "feature"]);
    writeFileSync(join(directory, "a.txt"), "feature\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "feature"]);

    run(directory, ["checkout", "-q", "main"]);
    writeFileSync(join(directory, "a.txt"), "main\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "main"]);
    runAllowingFailure(directory, ["merge", "feature"]);

    expect(await readConflicts(directory)).toEqual(["a.txt"]);

    await resolveConflict(directory, "a.txt", "both");
    const content = readFileSync(join(directory, "a.txt"), "utf8");
    expect(content).toContain("main");
    expect(content).toContain("feature");
    expect(await readConflicts(directory)).toEqual([]);
    expect((await readStatus(directory)).files[0]?.staged).toBe(true);
  });

  it("adds and removes remotes", async () => {
    const directory = createRepo();
    writeFileSync(join(directory, "a.txt"), "one\n");
    run(directory, ["add", "a.txt"]);
    run(directory, ["commit", "-q", "-m", "initial"]);

    await addRemote(directory, "origin", "https://example.com/repo.git");
    const remotes = await readRemotes(directory);
    expect(remotes).toHaveLength(1);
    expect(remotes[0]?.name).toBe("origin");
    expect(remotes[0]?.fetchUrl).toBe("https://example.com/repo.git");

    await removeRemote(directory, "origin");
    expect(await readRemotes(directory)).toEqual([]);
  });

  it("clones a repository into a new directory", async () => {
    const source = createRepo();
    writeFileSync(join(source, "a.txt"), "one\n");
    run(source, ["add", "a.txt"]);
    run(source, ["commit", "-q", "-m", "initial"]);

    const parent = mkdtempSync(join(tmpdir(), "ocview-clone-"));
    repos.push(parent);
    const target = join(parent, "cloned");

    await clone(source, target);
    const info = await readInfo(target);
    expect(info.branch).toBe("main");
    expect((await readLog(target)).rows).toHaveLength(1);
  });

  it("discovers repositories next to a scratch directory", async () => {
    const parent = mkdtempSync(join(tmpdir(), "ocview-discover-"));
    repos.push(parent);
    const sibling = join(parent, "real-repo");
    mkdirSync(sibling);
    run(sibling, ["init", "-q", "-b", "main"]);
    run(sibling, ["config", "user.email", "dev@example.com"]);
    run(sibling, ["config", "user.name", "Dev"]);
    writeFileSync(join(sibling, "a.txt"), "one\n");
    run(sibling, ["add", "a.txt"]);
    run(sibling, ["commit", "-q", "-m", "initial"]);

    const scratch = join(parent, "scratch");
    mkdirSync(scratch);
    const found = await discoverRepos(scratch);
    expect(found).toContain(sibling);
  });
});
