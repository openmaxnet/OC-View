import { Plugin } from "@opencode/plugin";
import { readBlame } from "./git/blame.js";
import { readBranches } from "./git/branches.js";
import { readConflicts, resolveConflict } from "./git/conflicts.js";
import { readDiff } from "./git/diff.js";
import { discoverRepos } from "./git/discover.js";
import { GitError } from "./git/errors.js";
import { readCommit, readLog } from "./git/log.js";
import {
  checkout,
  cherryPick,
  clone,
  commitChanges,
  createBranch,
  createTag,
  deleteBranch,
  deleteTag,
  discard,
  fetchRemote,
  merge,
  pull,
  push,
  rebase,
  renameBranch,
  reset,
  revert,
  stage,
  stageAll,
  stashApply,
  stashDrop,
  stashPush,
  undoCommit,
  unstage,
  unstageAll,
} from "./git/ops.js";
import { addRemote, readRemotes, removeRemote } from "./git/remotes.js";
import { readStashes } from "./git/stash.js";
import { readInfo, readStatus } from "./git/status.js";
import type { DiffRequest } from "./git/types.js";
import { Git } from "./rpc.js";

type ErrorContext = {
  error(type: "git_error", message: string, data: { code: string; message: string }): unknown;
};

function readString(input: unknown, key: string): string {
  if (typeof input === "object" && input !== null && key in input) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  throw new GitError("unknown", `${key} is required`);
}

function readOptionalString(input: unknown, key: string): string | undefined {
  if (typeof input !== "object" || input === null || !(key in input)) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readOptionalBoolean(input: unknown, key: string): boolean | undefined {
  if (typeof input !== "object" || input === null || !(key in input)) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "boolean" ? value : undefined;
}

function readOptionalNumber(input: unknown, key: string): number | undefined {
  if (typeof input !== "object" || input === null || !(key in input)) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readPaths(input: unknown): string[] {
  if (typeof input !== "object" || input === null || !("paths" in input)) {
    throw new GitError("unknown", "paths is required");
  }
  const value = (input as Record<string, unknown>).paths;
  if (!Array.isArray(value)) throw new GitError("unknown", "paths must be an array");
  return value.filter((item): item is string => typeof item === "string");
}

function toRpcError(context: ErrorContext, error: unknown): unknown {
  if (error instanceof GitError) {
    return context.error("git_error", error.message, { code: error.code, message: error.message });
  }
  const message = error instanceof Error ? error.message : String(error);
  return context.error("git_error", message, { code: "unknown", message });
}

function diffRequest(input: unknown): DiffRequest {
  const mode = readString(input, "mode");
  const path = readOptionalString(input, "path");
  const context = readOptionalNumber(input, "context");

  if (mode === "working") {
    return {
      mode,
      ...(path === undefined ? {} : { path }),
      ...(context === undefined ? {} : { context }),
    };
  }
  if (mode === "branch") {
    return {
      mode,
      base: readString(input, "base"),
      ...(path === undefined ? {} : { path }),
      ...(context === undefined ? {} : { context }),
    };
  }
  if (mode === "committed") {
    return {
      mode,
      sha: readString(input, "sha"),
      ...(path === undefined ? {} : { path }),
      ...(context === undefined ? {} : { context }),
    };
  }
  throw new GitError("unknown", `Unknown diff mode: ${mode}`);
}

export default Plugin.define({
  id: "ocview",
  async setup(ctx) {
    let notify: (directory: string, reason: string) => void = () => undefined;
    let progress: (directory: string, operation: string, phase: string) => void = () => undefined;

    const registration = await ctx.rpc.register(Git, {
      info: async (input, context) => {
        try {
          return await readInfo(readString(input, "directory"));
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      status: async (input, context) => {
        try {
          return await readStatus(readString(input, "directory"));
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      log: async (input, context) => {
        try {
          return await readLog(readString(input, "directory"), {
            ...(readOptionalNumber(input, "skip") === undefined
              ? {}
              : { skip: readOptionalNumber(input, "skip") }),
            ...(readOptionalNumber(input, "limit") === undefined
              ? {}
              : { limit: readOptionalNumber(input, "limit") }),
            ...(readOptionalString(input, "ref") === undefined
              ? {}
              : { ref: readOptionalString(input, "ref") }),
            ...(readOptionalString(input, "author") === undefined
              ? {}
              : { author: readOptionalString(input, "author") }),
            ...(readOptionalString(input, "path") === undefined
              ? {}
              : { path: readOptionalString(input, "path") }),
            ...(readOptionalString(input, "since") === undefined
              ? {}
              : { since: readOptionalString(input, "since") }),
            ...(readOptionalBoolean(input, "all") === undefined
              ? {}
              : { all: readOptionalBoolean(input, "all") }),
          });
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      commit: async (input, context) => {
        try {
          return await readCommit(readString(input, "directory"), readString(input, "sha"));
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      diff: async (input, context) => {
        try {
          return await readDiff(readString(input, "directory"), diffRequest(input));
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stage: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stage(directory, readPaths(input), context.signal);
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      unstage: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await unstage(directory, readPaths(input), context.signal);
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      discard: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await discard(
            directory,
            readPaths(input),
            readOptionalBoolean(input, "staged") ?? false,
            context.signal,
          );
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      commitChanges: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await commitChanges(
            directory,
            readString(input, "message"),
            {
              ...(readOptionalBoolean(input, "amend") === undefined
                ? {}
                : { amend: readOptionalBoolean(input, "amend") }),
              ...(readOptionalBoolean(input, "signoff") === undefined
                ? {}
                : { signoff: readOptionalBoolean(input, "signoff") }),
            },
            context.signal,
          );
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      checkout: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await checkout(directory, readString(input, "ref"), context.signal);
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      branches: async (input, context) => {
        try {
          return await readBranches(readString(input, "directory"), {
            ...(readOptionalBoolean(input, "includeRemote") === undefined
              ? {}
              : { includeRemote: readOptionalBoolean(input, "includeRemote") }),
            ...(readOptionalBoolean(input, "includeTags") === undefined
              ? {}
              : { includeTags: readOptionalBoolean(input, "includeTags") }),
          });
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stageAll: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stageAll(directory, context.signal);
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      unstageAll: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await unstageAll(directory, context.signal);
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      undoCommit: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await undoCommit(directory, context.signal);
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      createBranch: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await createBranch(
            directory,
            readString(input, "name"),
            readOptionalString(input, "start"),
            readOptionalBoolean(input, "checkout") ?? true,
            context.signal,
          );
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      deleteBranch: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await deleteBranch(
            directory,
            readString(input, "name"),
            readOptionalBoolean(input, "force") ?? false,
            context.signal,
          );
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      renameBranch: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await renameBranch(
            directory,
            readString(input, "from"),
            readString(input, "to"),
            context.signal,
          );
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      fetch: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          progress(directory, "fetch", "start");
          await fetchRemote(directory, readOptionalString(input, "remote"), context.signal);
          progress(directory, "fetch", "done");
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      pull: async (input, context) => {
        const directory = readString(input, "directory");
        const mode = readOptionalString(input, "mode");
        try {
          progress(directory, "pull", "start");
          await pull(
            directory,
            mode === "rebase" || mode === "merge" ? mode : "ff-only",
            readOptionalString(input, "remote"),
            readOptionalString(input, "branch"),
            context.signal,
          );
          progress(directory, "pull", "done");
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      push: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          progress(directory, "push", "start");
          await push(
            directory,
            {
              ...(readOptionalString(input, "remote") === undefined
                ? {}
                : { remote: readOptionalString(input, "remote") }),
              ...(readOptionalString(input, "branch") === undefined
                ? {}
                : { branch: readOptionalString(input, "branch") }),
              ...(readOptionalBoolean(input, "setUpstream") === undefined
                ? {}
                : { setUpstream: readOptionalBoolean(input, "setUpstream") }),
              ...(readOptionalBoolean(input, "forceWithLease") === undefined
                ? {}
                : { forceWithLease: readOptionalBoolean(input, "forceWithLease") }),
            },
            context.signal,
          );
          progress(directory, "push", "done");
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      publish: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          const info = await readInfo(directory);
          if (!info.branch) throw new GitError("unknown", "Cannot publish a detached HEAD");
          progress(directory, "publish", "start");
          await push(
            directory,
            {
              remote: readOptionalString(input, "remote") ?? "origin",
              branch: info.branch,
              setUpstream: true,
            },
            context.signal,
          );
          progress(directory, "publish", "done");
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      merge: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await merge(
            directory,
            readString(input, "ref"),
            readOptionalBoolean(input, "noFf") ?? true,
            context.signal,
          );
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      rebase: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await rebase(directory, readString(input, "ref"), context.signal);
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      cherryPick: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await cherryPick(directory, readString(input, "sha"), context.signal);
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      revert: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await revert(directory, readString(input, "sha"), context.signal);
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      reset: async (input, context) => {
        const directory = readString(input, "directory");
        const mode = readOptionalString(input, "mode");
        try {
          await reset(
            directory,
            readString(input, "ref"),
            mode === "soft" || mode === "hard" ? mode : "mixed",
            context.signal,
          );
          notify(directory, "log");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      tag: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await createTag(
            directory,
            readString(input, "name"),
            readOptionalString(input, "ref"),
            readOptionalString(input, "message"),
            context.signal,
          );
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      deleteTag: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await deleteTag(directory, readString(input, "name"), context.signal);
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stashes: async (input, context) => {
        try {
          return { stashes: await readStashes(readString(input, "directory")) };
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stash: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stashPush(
            directory,
            readOptionalString(input, "message"),
            readOptionalBoolean(input, "includeUntracked") ?? true,
            context.signal,
          );
          notify(directory, "stash");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stashPop: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stashApply(directory, readString(input, "ref"), true, context.signal);
          notify(directory, "stash");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stashApply: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stashApply(directory, readString(input, "ref"), false, context.signal);
          notify(directory, "stash");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      stashDrop: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await stashDrop(directory, readString(input, "ref"), context.signal);
          notify(directory, "stash");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      conflicts: async (input, context) => {
        try {
          return { files: await readConflicts(readString(input, "directory")) };
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      blame: async (input, context) => {
        try {
          return {
            lines: await readBlame(readString(input, "directory"), readString(input, "path")),
          };
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      resolve: async (input, context) => {
        const directory = readString(input, "directory");
        const strategy = readString(input, "strategy");
        if (strategy !== "ours" && strategy !== "theirs" && strategy !== "both") {
          return toRpcError(context, new GitError("unknown", `Unknown strategy: ${strategy}`));
        }
        try {
          await resolveConflict(directory, readString(input, "path"), strategy, context.signal);
          notify(directory, "status");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      remotes: async (input, context) => {
        try {
          return { remotes: await readRemotes(readString(input, "directory")) };
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      addRemote: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await addRemote(
            directory,
            readString(input, "name"),
            readString(input, "url"),
            context.signal,
          );
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      removeRemote: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await removeRemote(directory, readString(input, "name"), context.signal);
          notify(directory, "refs");
          return {};
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      clone: async (input, context) => {
        const directory = readString(input, "directory");
        try {
          await clone(readString(input, "url"), directory, context.signal);
          notify(directory, "refs");
          return { directory };
        } catch (error) {
          return toRpcError(context, error);
        }
      },

      repos: async (input, context) => {
        try {
          return { repos: await discoverRepos(readString(input, "directory")) };
        } catch (error) {
          return toRpcError(context, error);
        }
      },
    });

    notify = (directory, reason) => {
      void registration.events.emit("changed", { directory, reason });
    };

    progress = (directory, operation, phase) => {
      void registration.events.emit("progress", { directory, operation, phase });
    };

    await ctx.tool.transform((editor) => {
      editor.namespace({ name: "git", description: "Git repository operations" });
      const options = { namespace: "git", codemode: true } as const;

      editor.add({
        name: "status",
        description: "Show the working tree status of a git repository",
        input: {
          type: "object",
          properties: { directory: { type: "string" } },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const result = await readStatus(readString(input, "directory"));
          return { content: JSON.stringify(result, null, 2) };
        },
      });

      editor.add({
        name: "diff",
        description: "Show a diff for the working tree, a branch, or a commit",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            mode: { type: "string", enum: ["working", "branch", "committed"] },
            path: { type: "string" },
            staged: { type: "boolean" },
            sha: { type: "string" },
            base: { type: "string" },
          },
          required: ["directory", "mode"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const result = await readDiff(readString(input, "directory"), diffRequest(input));
          return { content: result.patch || "(no changes)" };
        },
      });

      editor.add({
        name: "log",
        description: "List recent commits with graph lanes and refs",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            limit: { type: "number" },
            path: { type: "string" },
            ref: { type: "string" },
            author: { type: "string" },
          },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const result = await readLog(readString(input, "directory"), {
            ...(readOptionalNumber(input, "limit") === undefined
              ? {}
              : { limit: readOptionalNumber(input, "limit") }),
            ...(readOptionalString(input, "path") === undefined
              ? {}
              : { path: readOptionalString(input, "path") }),
            ...(readOptionalString(input, "ref") === undefined
              ? {}
              : { ref: readOptionalString(input, "ref") }),
            ...(readOptionalString(input, "author") === undefined
              ? {}
              : { author: readOptionalString(input, "author") }),
          });
          return { content: JSON.stringify(result, null, 2) };
        },
      });

      editor.add({
        name: "stage",
        description: "Stage paths, or every change when paths is omitted",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            paths: { type: "array", items: { type: "string" } },
          },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const directory = readString(input, "directory");
          const paths = "paths" in (input as object) ? readPaths(input) : [];
          if (paths.length > 0) await stage(directory, paths);
          else await stageAll(directory);
          notify(directory, "status");
          return { content: `Staged ${paths.length > 0 ? paths.join(", ") : "all changes"}` };
        },
      });

      editor.add({
        name: "unstage",
        description: "Unstage paths, or everything when paths is omitted",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            paths: { type: "array", items: { type: "string" } },
          },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const directory = readString(input, "directory");
          const paths = "paths" in (input as object) ? readPaths(input) : [];
          if (paths.length > 0) await unstage(directory, paths);
          else await unstageAll(directory);
          notify(directory, "status");
          return { content: "Unstaged" };
        },
      });

      editor.add({
        name: "commit",
        description: "Create a commit with the staged changes",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            message: { type: "string" },
            amend: { type: "boolean" },
          },
          required: ["directory", "message"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const directory = readString(input, "directory");
          await commitChanges(directory, readString(input, "message"), {
            amend: readOptionalBoolean(input, "amend") ?? false,
          });
          notify(directory, "log");
          return { content: "Committed" };
        },
      });

      editor.add({
        name: "checkout",
        description: "Check out a branch, tag, or commit",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            ref: { type: "string" },
          },
          required: ["directory", "ref"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const directory = readString(input, "directory");
          await checkout(directory, readString(input, "ref"));
          notify(directory, "refs");
          return { content: "Checked out" };
        },
      });

      editor.add({
        name: "push",
        description: "Push the current branch. Force pushes use --force-with-lease.",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            remote: { type: "string" },
            branch: { type: "string" },
            setUpstream: { type: "boolean" },
            forceWithLease: { type: "boolean" },
          },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input, context) => {
          const directory = readString(input, "directory");
          await ctx.permission.assert({
            sessionID: context.sessionID,
            agent: context.agent,
            action: "git.push",
            resources: [directory],
            save: [directory],
            source: { type: "tool", messageID: context.messageID, id: context.id },
          });
          await push(
            directory,
            {
              ...(readOptionalString(input, "remote") === undefined
                ? {}
                : { remote: readOptionalString(input, "remote") }),
              ...(readOptionalString(input, "branch") === undefined
                ? {}
                : { branch: readOptionalString(input, "branch") }),
              ...(readOptionalBoolean(input, "setUpstream") === undefined
                ? {}
                : { setUpstream: readOptionalBoolean(input, "setUpstream") }),
              ...(readOptionalBoolean(input, "forceWithLease") === undefined
                ? {}
                : { forceWithLease: readOptionalBoolean(input, "forceWithLease") }),
            },
            context.signal,
          );
          notify(directory, "refs");
          return { content: "Pushed" };
        },
      });

      editor.add({
        name: "pull",
        description: "Pull the current branch",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            mode: { type: "string", enum: ["ff-only", "rebase", "merge"] },
          },
          required: ["directory"],
          additionalProperties: false,
        },
        options,
        execute: async (input) => {
          const directory = readString(input, "directory");
          const mode = readOptionalString(input, "mode");
          await pull(directory, mode === "rebase" || mode === "merge" ? mode : "ff-only");
          notify(directory, "log");
          return { content: "Pulled" };
        },
      });

      editor.add({
        name: "reset",
        description: "Reset the current branch to a commit. Hard resets require approval.",
        input: {
          type: "object",
          properties: {
            directory: { type: "string" },
            ref: { type: "string" },
            mode: { type: "string", enum: ["soft", "mixed", "hard"] },
          },
          required: ["directory", "ref"],
          additionalProperties: false,
        },
        options,
        execute: async (input, context) => {
          const directory = readString(input, "directory");
          const mode = readOptionalString(input, "mode");
          const resolved = mode === "soft" || mode === "hard" ? mode : "mixed";
          if (resolved === "hard") {
            await ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              action: "git.reset",
              resources: [directory],
              save: [directory],
              source: { type: "tool", messageID: context.messageID, id: context.id },
            });
          }
          await reset(directory, readString(input, "ref"), resolved, context.signal);
          notify(directory, "log");
          return { content: `Reset (${resolved})` };
        },
      });
    });

    await ctx.command.transform((editor) => {
      editor.add({
        name: "git-status",
        description: "Inspect the repository status",
        execute: async ({ sessionID, delivery }) => {
          await ctx.session.prompt({
            sessionID,
            text: "Use git_status for the current repository and summarize the changes.",
            delivery,
          });
        },
      });

      editor.add({
        name: "git-diff",
        description: "Explain the current diff",
        execute: async ({ sessionID, delivery }) => {
          await ctx.session.prompt({
            sessionID,
            text: "Use git_diff with mode working, then explain the changes and any risks.",
            delivery,
          });
        },
      });

      editor.add({
        name: "git-commit",
        description: "Commit the staged changes with a message",
        execute: async ({ sessionID, prompt, delivery }) => {
          const message = prompt.text.trim();
          await ctx.session.prompt({
            sessionID,
            text: message
              ? `Use git_commit to commit the staged changes with this message: ${message}`
              : "Inspect the staged changes with git_status and git_diff, propose a commit message, then use git_commit.",
            delivery,
          });
        },
      });
    });

    const abort = new AbortController();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();

    const schedule = (directory: string) => {
      const existing = timers.get(directory);
      if (existing) clearTimeout(existing);
      timers.set(
        directory,
        setTimeout(() => {
          timers.delete(directory);
          notify(directory, "external");
        }, 300),
      );
    };

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          types: ["filesystem.changed", "vcs.branch.updated"],
          signal: abort.signal,
        })) {
          const location = (event as { location?: { directory?: string } }).location;
          schedule(location?.directory ?? ctx.location.directory);
        }
      } catch (error) {
        if (!abort.signal.aborted) {
          console.error("[ocview] event bridge failed", error);
        }
      }
    })();

    return () => {
      abort.abort();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  },
});
