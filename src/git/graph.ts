import type { Commit, GraphRow, GraphSegment } from "./types.js";

/**
 * Assigns each commit to a lane and emits drawable segments.
 *
 * Input must be in topological order (newest first). Parents may be missing,
 * for a shallow clone or a paginated page; those lanes end with `openEnd`.
 */
export function layoutGraph(commits: readonly Commit[]): GraphRow[] {
  const rows: GraphRow[] = [];
  if (commits.length === 0) return rows;

  const pending = new Map<string, number>();
  const lanes: (string | null)[] = [];

  const allocate = (): number => {
    const free = lanes.indexOf(null);
    if (free !== -1) return free;
    lanes.push(null);
    return lanes.length - 1;
  };

  for (const commit of commits) {
    let column = pending.get(commit.sha);
    if (column === undefined) column = allocate();
    pending.delete(commit.sha);
    lanes[column] = null;

    const segments: GraphSegment[] = [];
    for (let index = 0; index < lanes.length; index++) {
      if (index !== column && lanes[index] !== null) {
        segments.push({ kind: "pass", column: index });
      }
    }

    const parents = [...new Set(commit.parents)];
    const first = parents[0];
    if (first !== undefined) {
      const existing = pending.get(first);
      if (existing === undefined) {
        lanes[column] = first;
        pending.set(first, column);
        segments.push({ kind: "straight", from: column, to: column });
      } else {
        segments.push({ kind: "merge", from: column, to: existing });
      }

      for (const parent of parents.slice(1)) {
        let target = pending.get(parent);
        if (target === undefined) {
          target = allocate();
          lanes[target] = parent;
          pending.set(parent, target);
        }
        segments.push({ kind: "merge", from: column, to: target });
      }
    }

    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop();

    rows.push({
      commit,
      column,
      segments,
      openBelow: lanes.some((lane) => lane !== null),
    });
  }

  const last = rows[rows.length - 1];
  if (last) {
    const openColumns = new Set<number>();
    for (let index = 0; index < lanes.length; index++) {
      if (lanes[index] !== null) openColumns.add(index);
    }

    if (openColumns.size > 0) {
      const segments = last.segments.filter(
        (segment) => !(segment.kind === "pass" && openColumns.has(segment.column)),
      );
      for (const column of openColumns) segments.push({ kind: "openEnd", column });
      rows[rows.length - 1] = { ...last, segments, openBelow: true };
    }
  }

  return rows;
}
