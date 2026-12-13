import type { Context } from "@opencode/plugin/gui";
import type {
  CommitDetail,
  DiffRequest,
  DiffResult,
  LogResult,
  RepoInfo,
  RepoStatus,
} from "../git/types.js";
import { Git } from "../rpc.js";

export type GitApi = ReturnType<typeof createGitApi>;

function callOptions(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal ? { signal } : {};
}

export function createGitApi(ctx: Context) {
  const rpc = ctx.client.rpc(Git);

  return {
    info: (directory: string, signal?: AbortSignal) =>
      rpc.info({ directory }, callOptions(signal)) as Promise<RepoInfo>,

    status: (directory: string, signal?: AbortSignal) =>
      rpc.status({ directory }, callOptions(signal)) as Promise<RepoStatus>,

    log: (
      input: {
        directory: string;
        limit?: number;
        skip?: number;
        ref?: string;
        author?: string;
        path?: string;
        since?: string;
      },
      signal?: AbortSignal,
    ) => rpc.log(input, callOptions(signal)) as Promise<LogResult>,

    commit: (directory: string, sha: string, signal?: AbortSignal) =>
      rpc.commit({ directory, sha }, callOptions(signal)) as Promise<CommitDetail>,

    diff: (input: { directory: string } & DiffRequest, signal?: AbortSignal) =>
      rpc.diff(input, callOptions(signal)) as Promise<DiffResult>,

    stage: (directory: string, paths: readonly string[]) =>
      rpc.stage({ directory, paths }) as Promise<unknown>,

    unstage: (directory: string, paths: readonly string[]) =>
      rpc.unstage({ directory, paths }) as Promise<unknown>,

    discard: (directory: string, paths: readonly string[], staged: boolean) =>
      rpc.discard({ directory, paths, staged }) as Promise<unknown>,

    commitChanges: (directory: string, message: string, amend = false) =>
      rpc.commitChanges({ directory, message, amend }) as Promise<unknown>,

    checkout: (directory: string, ref: string) =>
      rpc.checkout({ directory, ref }) as Promise<unknown>,

    branches: (directory: string, signal?: AbortSignal) =>
      rpc.branches({ directory }, callOptions(signal)) as Promise<{
        local: { name: string; upstream: string | null; current: boolean }[];
        remote: { name: string }[];
        tags: { name: string }[];
      }>,

    stageAll: (directory: string) => rpc.stageAll({ directory }) as Promise<unknown>,
    unstageAll: (directory: string) => rpc.unstageAll({ directory }) as Promise<unknown>,
    undoCommit: (directory: string) => rpc.undoCommit({ directory }) as Promise<unknown>,

    createBranch: (directory: string, name: string, start?: string) =>
      rpc.createBranch({
        directory,
        name,
        ...(start === undefined ? {} : { start }),
      }) as Promise<unknown>,

    renameBranch: (directory: string, from: string, to: string) =>
      rpc.renameBranch({ directory, from, to }) as Promise<unknown>,

    deleteBranch: (directory: string, name: string, force = false) =>
      rpc.deleteBranch({ directory, name, force }) as Promise<unknown>,

    fetch: (directory: string) => rpc.fetch({ directory }) as Promise<unknown>,

    pull: (directory: string, mode: "ff-only" | "rebase" | "merge" = "ff-only") =>
      rpc.pull({ directory, mode }) as Promise<unknown>,

    push: (directory: string) => rpc.push({ directory }) as Promise<unknown>,

    publish: (directory: string) => rpc.publish({ directory }) as Promise<unknown>,

    merge: (directory: string, ref: string) => rpc.merge({ directory, ref }) as Promise<unknown>,

    rebase: (directory: string, ref: string) => rpc.rebase({ directory, ref }) as Promise<unknown>,

    cherryPick: (directory: string, sha: string) =>
      rpc.cherryPick({ directory, sha }) as Promise<unknown>,

    revert: (directory: string, sha: string) => rpc.revert({ directory, sha }) as Promise<unknown>,

    reset: (directory: string, ref: string, mode: "soft" | "mixed" | "hard") =>
      rpc.reset({ directory, ref, mode }) as Promise<unknown>,

    tag: (directory: string, name: string, ref?: string) =>
      rpc.tag({
        directory,
        name,
        ...(ref === undefined ? {} : { ref }),
      }) as Promise<unknown>,

    deleteTag: (directory: string, name: string) =>
      rpc.deleteTag({ directory, name }) as Promise<unknown>,

    stashes: (directory: string) =>
      rpc.stashes({ directory }) as Promise<{
        stashes: { ref: string; message: string; time: number }[];
      }>,

    stash: (directory: string, message?: string) =>
      rpc.stash({
        directory,
        ...(message === undefined ? {} : { message }),
      }) as Promise<unknown>,

    stashPop: (directory: string, ref: string) =>
      rpc.stashPop({ directory, ref }) as Promise<unknown>,

    stashApply: (directory: string, ref: string) =>
      rpc.stashApply({ directory, ref }) as Promise<unknown>,

    stashDrop: (directory: string, ref: string) =>
      rpc.stashDrop({ directory, ref }) as Promise<unknown>,

    pushForce: (directory: string) =>
      rpc.push({ directory, forceWithLease: true }) as Promise<unknown>,

    clone: (url: string, directory: string) =>
      rpc.clone({ url, directory }) as Promise<{ directory: string }>,

    repos: (directory: string, signal?: AbortSignal) =>
      rpc.repos({ directory }, callOptions(signal)) as Promise<{ repos: string[] }>,

    conflicts: (directory: string) => rpc.conflicts({ directory }) as Promise<{ files: string[] }>,

    blame: (directory: string, path: string) =>
      rpc.blame({ directory, path }) as Promise<{
        lines: { line: number; sha: string; author: string; time: number; text: string }[];
      }>,

    resolve: (directory: string, path: string, strategy: "ours" | "theirs" | "both") =>
      rpc.resolve({ directory, path, strategy }) as Promise<unknown>,

    remotes: (directory: string) =>
      rpc.remotes({ directory }) as Promise<{
        remotes: { name: string; fetchUrl: string; pushUrl: string }[];
      }>,

    addRemote: (directory: string, name: string, url: string) =>
      rpc.addRemote({ directory, name, url }) as Promise<unknown>,

    removeRemote: (directory: string, name: string) =>
      rpc.removeRemote({ directory, name }) as Promise<unknown>,
  };
}
