import { describe, expect, it } from "vitest";
import { layoutGraph } from "./graph.js";
import type { Commit } from "./types.js";

function commit(sha: string, parents: readonly string[]): Commit {
  return { sha, parents, author: "dev", email: "dev@example.com", time: 0, subject: sha, refs: [] };
}

function columns(commits: readonly Commit[]): number[] {
  return layoutGraph(commits).map((row) => row.column);
}

describe("layoutGraph", () => {
  it("keeps a linear history in one lane", () => {
    const rows = layoutGraph([commit("c", ["b"]), commit("b", ["a"]), commit("a", [])]);

    expect(columns([commit("c", ["b"]), commit("b", ["a"]), commit("a", [])])).toEqual([0, 0, 0]);
    expect(rows[0]?.segments).toEqual([{ kind: "straight", from: 0, to: 0 }]);
    expect(rows[2]?.segments).toEqual([]);
    expect(rows[2]?.openBelow).toBe(false);
  });

  it("splits and merges a two-parent commit", () => {
    const commits = [
      commit("a", ["b", "c"]),
      commit("b", ["d"]),
      commit("c", ["d"]),
      commit("d", []),
    ];
    const rows = layoutGraph(commits);

    expect(rows.map((row) => row.column)).toEqual([0, 0, 1, 0]);
    expect(rows[0]?.segments).toEqual([
      { kind: "straight", from: 0, to: 0 },
      { kind: "merge", from: 0, to: 1 },
    ]);
    expect(rows[1]?.segments).toEqual([
      { kind: "pass", column: 1 },
      { kind: "straight", from: 0, to: 0 },
    ]);
    expect(rows[2]?.segments).toEqual([
      { kind: "pass", column: 0 },
      { kind: "merge", from: 1, to: 0 },
    ]);
    expect(rows[3]?.openBelow).toBe(false);
  });

  it("assigns one lane per extra parent on an octopus merge", () => {
    const rows = layoutGraph([
      commit("a", ["b", "c", "d"]),
      commit("b", []),
      commit("c", []),
      commit("d", []),
    ]);

    expect(rows[0]?.segments).toEqual([
      { kind: "straight", from: 0, to: 0 },
      { kind: "merge", from: 0, to: 1 },
      { kind: "merge", from: 0, to: 2 },
    ]);
  });

  it("reuses a freed lane for the next root", () => {
    expect(
      columns([commit("a", ["b"]), commit("b", []), commit("c", ["d"]), commit("d", [])]),
    ).toEqual([0, 0, 0, 0]);
  });

  it("deduplicates repeated parents", () => {
    const rows = layoutGraph([commit("a", ["b", "b"]), commit("b", [])]);
    expect(rows[0]?.segments).toEqual([{ kind: "straight", from: 0, to: 0 }]);
  });

  it("marks lanes whose parent is outside the page", () => {
    const rows = layoutGraph([commit("a", ["b", "c"])]);
    const last = rows[rows.length - 1];

    expect(last?.openBelow).toBe(true);
    expect(last?.segments).toContainEqual({ kind: "openEnd", column: 0 });
    expect(last?.segments).toContainEqual({ kind: "openEnd", column: 1 });
    expect(last?.segments).not.toContainEqual({ kind: "pass", column: 0 });
  });

  it("returns no rows for an empty history", () => {
    expect(layoutGraph([])).toEqual([]);
  });
});
