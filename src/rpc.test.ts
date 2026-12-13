import { describe, expect, it } from "vitest";
import { Git } from "./rpc.js";

describe("rpc contract", () => {
  it("exposes the git namespace and the M1 method set", () => {
    expect(Git.id).toBe("ocview.git");
    expect(Object.keys(Git.methods).sort()).toEqual([
      "addRemote",
      "blame",
      "branches",
      "checkout",
      "cherryPick",
      "clone",
      "commit",
      "commitChanges",
      "conflicts",
      "createBranch",
      "deleteBranch",
      "deleteTag",
      "diff",
      "discard",
      "fetch",
      "info",
      "log",
      "merge",
      "publish",
      "pull",
      "push",
      "rebase",
      "remotes",
      "removeRemote",
      "renameBranch",
      "repos",
      "reset",
      "resolve",
      "revert",
      "stage",
      "stageAll",
      "stash",
      "stashApply",
      "stashDrop",
      "stashPop",
      "stashes",
      "status",
      "tag",
      "undoCommit",
      "unstage",
      "unstageAll",
    ]);
    expect(Object.keys(Git.events).sort()).toEqual(["changed", "progress"]);
  });
});
