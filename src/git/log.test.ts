import { describe, expect, it } from "vitest";
import { parseLog } from "./log.js";

describe("parseLog", () => {
  it("parses commits, parents and decorated refs", () => {
    const text =
      "aaa\x00bbb ccc\x00Ada\x00ada@example.com\x001700000000\x00Add graph\x00HEAD -> main, tag: v1.0, origin/main\x01" +
      "bbb\x00\x00Ada\x00ada@example.com\x001699000000\x00Root\x00\x01";

    const commits = parseLog(text);

    expect(commits).toHaveLength(2);
    expect(commits[0]).toMatchObject({
      sha: "aaa",
      parents: ["bbb", "ccc"],
      author: "Ada",
      email: "ada@example.com",
      time: 1_700_000_000,
      subject: "Add graph",
    });
    expect(commits[0]?.refs).toEqual([
      { name: "main", kind: "head", current: true },
      { name: "v1.0", kind: "tag", current: false },
      { name: "origin/main", kind: "remote", current: false },
    ]);
    expect(commits[1]?.parents).toEqual([]);
    expect(commits[1]?.refs).toEqual([]);
  });

  it("ignores an empty log", () => {
    expect(parseLog("")).toEqual([]);
  });
});
