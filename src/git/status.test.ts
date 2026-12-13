import { describe, expect, it } from "vitest";
import { parseStatus } from "./status.js";

function join(records: readonly string[]): string {
  return `${records.join("\0")}\0`;
}

describe("parseStatus", () => {
  it("parses headers and every entry kind", () => {
    const text = join([
      "# branch.oid abc123",
      "# branch.head main",
      "# branch.upstream origin/main",
      "# branch.ab +2 -3",
      "1 .M N... 100644 100644 100644 aaa bbb src/app.ts",
      "1 M. N... 100644 100644 100644 ccc ddd src/staged.ts",
      "2 R. N... 100644 100644 100644 eee fff R100 src/new.ts",
      "src/old.ts",
      "? notes.txt",
      "u UU N... 100644 100644 100644 100644 111 222 333 src/conflict.ts",
    ]);

    const status = parseStatus(text);

    expect(status.branch).toBe("main");
    expect(status.detached).toBe(false);
    expect(status.upstream).toBe("origin/main");
    expect(status.ahead).toBe(2);
    expect(status.behind).toBe(3);
    expect(status.files).toHaveLength(5);

    const modified = status.files.find((file) => file.path === "src/app.ts");
    expect(modified?.kind).toBe("modified");
    expect(modified?.staged).toBe(false);
    expect(modified?.unstaged).toBe(true);

    const staged = status.files.find((file) => file.path === "src/staged.ts");
    expect(staged?.staged).toBe(true);
    expect(staged?.unstaged).toBe(false);

    const renamed = status.files.find((file) => file.path === "src/new.ts");
    expect(renamed?.kind).toBe("renamed");
    expect(renamed?.origPath).toBe("src/old.ts");

    const untracked = status.files.find((file) => file.path === "notes.txt");
    expect(untracked?.kind).toBe("untracked");
    expect(untracked?.unstaged).toBe(true);

    const conflict = status.files.find((file) => file.path === "src/conflict.ts");
    expect(conflict?.kind).toBe("conflict");
  });

  it("handles a detached HEAD and an unborn branch", () => {
    const detached = parseStatus(join(["# branch.oid abc", "# branch.head (detached)"]));
    expect(detached.detached).toBe(true);
    expect(detached.branch).toBeNull();

    const unborn = parseStatus(join(["# branch.oid (initial)", "# branch.head main"]));
    expect(unborn.oid).toBeNull();
    expect(unborn.branch).toBe("main");
    expect(unborn.files).toEqual([]);
  });

  it("keeps paths that contain spaces", () => {
    const text = join(["1 .M N... 100644 100644 100644 aaa bbb docs/with space/file name.md"]);
    const status = parseStatus(text);
    expect(status.files[0]?.path).toBe("docs/with space/file name.md");
  });
});
