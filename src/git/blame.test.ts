import { describe, expect, it } from "vitest";
import { parseBlame } from "./blame.js";

describe("parseBlame", () => {
  it("reads line numbers, authors and text from line-porcelain output", () => {
    const text = [
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 1 1 2",
      "author Ada",
      "author-time 1700000000",
      "summary Initial",
      "\tfirst line",
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb 3 2 1",
      "author Bob",
      "author-time 1700000100",
      "summary Second",
      "\tsecond line",
      "",
    ].join("\n");

    expect(parseBlame(text)).toEqual([
      {
        line: 1,
        sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        author: "Ada",
        time: 1_700_000_000,
        text: "first line",
      },
      {
        line: 2,
        sha: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        author: "Bob",
        time: 1_700_000_100,
        text: "second line",
      },
    ]);
  });

  it("ignores an empty output", () => {
    expect(parseBlame("")).toEqual([]);
  });
});
