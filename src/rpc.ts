import { Rpc } from "@opencode/plugin/rpc";
import type { JsonSchema } from "effect";

const object: JsonSchema.JsonSchema = { type: "object", additionalProperties: true };

const directory: JsonSchema.JsonSchema = {
  type: "object",
  properties: { directory: { type: "string" } },
  required: ["directory"],
  additionalProperties: false,
};

const gitError: JsonSchema.JsonSchema = {
  type: "object",
  properties: {
    code: { type: "string" },
    message: { type: "string" },
  },
  required: ["code", "message"],
  additionalProperties: false,
};

const errors = {
  git_error: gitError,
};

export const Git = Rpc.define({
  id: "ocview.git",
  methods: {
    info: {
      input: directory,
      output: object,
      errors,
    },
    status: {
      input: directory,
      output: object,
      errors,
    },
    log: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          skip: { type: "number" },
          limit: { type: "number" },
          ref: { type: "string" },
          author: { type: "string" },
          path: { type: "string" },
          since: { type: "string" },
          all: { type: "boolean" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    commit: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          sha: { type: "string" },
        },
        required: ["directory", "sha"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    diff: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          mode: { type: "string", enum: ["working", "branch", "committed"] },
          path: { type: "string" },
          staged: { type: "boolean" },
          context: { type: "number" },
          base: { type: "string" },
          sha: { type: "string" },
        },
        required: ["directory", "mode"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stage: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          paths: { type: "array", items: { type: "string" } },
        },
        required: ["directory", "paths"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    unstage: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          paths: { type: "array", items: { type: "string" } },
        },
        required: ["directory", "paths"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    discard: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          paths: { type: "array", items: { type: "string" } },
          staged: { type: "boolean" },
        },
        required: ["directory", "paths"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    commitChanges: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          message: { type: "string" },
          amend: { type: "boolean" },
          signoff: { type: "boolean" },
        },
        required: ["directory", "message"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    checkout: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    branches: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          includeRemote: { type: "boolean" },
          includeTags: { type: "boolean" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stageAll: {
      input: directory,
      output: object,
      errors,
    },
    unstageAll: {
      input: directory,
      output: object,
      errors,
    },
    undoCommit: {
      input: directory,
      output: object,
      errors,
    },
    createBranch: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
          start: { type: "string" },
          checkout: { type: "boolean" },
        },
        required: ["directory", "name"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    deleteBranch: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
          force: { type: "boolean" },
        },
        required: ["directory", "name"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    renameBranch: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          from: { type: "string" },
          to: { type: "string" },
        },
        required: ["directory", "from", "to"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    fetch: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          remote: { type: "string" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    pull: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          mode: { type: "string", enum: ["ff-only", "rebase", "merge"] },
          remote: { type: "string" },
          branch: { type: "string" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    push: {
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
      output: object,
      errors,
    },
    publish: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          remote: { type: "string" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    merge: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
          noFf: { type: "boolean" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    rebase: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    cherryPick: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          sha: { type: "string" },
        },
        required: ["directory", "sha"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    revert: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          sha: { type: "string" },
        },
        required: ["directory", "sha"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    reset: {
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
      output: object,
      errors,
    },
    tag: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
          ref: { type: "string" },
          message: { type: "string" },
        },
        required: ["directory", "name"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    deleteTag: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
        },
        required: ["directory", "name"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stashes: {
      input: directory,
      output: object,
      errors,
    },
    stash: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          message: { type: "string" },
          includeUntracked: { type: "boolean" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stashPop: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stashApply: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    stashDrop: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          ref: { type: "string" },
        },
        required: ["directory", "ref"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    conflicts: {
      input: directory,
      output: object,
      errors,
    },
    blame: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          path: { type: "string" },
        },
        required: ["directory", "path"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    resolve: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          path: { type: "string" },
          strategy: { type: "string", enum: ["ours", "theirs", "both"] },
        },
        required: ["directory", "path", "strategy"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    remotes: {
      input: directory,
      output: object,
      errors,
    },
    addRemote: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
          url: { type: "string" },
        },
        required: ["directory", "name", "url"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    clone: {
      input: {
        type: "object",
        properties: {
          url: { type: "string" },
          directory: { type: "string" },
        },
        required: ["url", "directory"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
    repos: {
      input: directory,
      output: object,
      errors,
    },
    removeRemote: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          name: { type: "string" },
        },
        required: ["directory", "name"],
        additionalProperties: false,
      },
      output: object,
      errors,
    },
  },
  events: {
    changed: {
      schema: {
        type: "object",
        properties: {
          directory: { type: "string" },
          reason: { type: "string" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
    },
    progress: {
      schema: {
        type: "object",
        properties: {
          directory: { type: "string" },
          operation: { type: "string" },
          phase: { type: "string" },
        },
        required: ["directory", "operation"],
        additionalProperties: false,
      },
    },
  },
});
