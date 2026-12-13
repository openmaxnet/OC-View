export type RefKind = "head" | "remote" | "tag";

export type CommitRef = {
  readonly name: string;
  readonly kind: RefKind;
  readonly current: boolean;
};

export type Commit = {
  readonly sha: string;
  readonly parents: readonly string[];
  readonly author: string;
  readonly email: string;
  readonly time: number;
  readonly subject: string;
  readonly refs: readonly CommitRef[];
};

export type GraphSegment =
  | { readonly kind: "pass"; readonly column: number }
  | { readonly kind: "straight"; readonly from: number; readonly to: number }
  | { readonly kind: "merge"; readonly from: number; readonly to: number }
  | { readonly kind: "openEnd"; readonly column: number };

export type GraphRow = {
  readonly commit: Commit;
  readonly column: number;
  readonly segments: readonly GraphSegment[];
  readonly openBelow: boolean;
};

export type FileKind =
  | "modified"
  | "added"
  | "deleted"
  | "renamed"
  | "copied"
  | "untracked"
  | "conflict";

export type FileStatus = {
  readonly path: string;
  readonly origPath?: string;
  readonly kind: FileKind;
  readonly index: string;
  readonly worktree: string;
  readonly staged: boolean;
  readonly unstaged: boolean;
};

export type RepoInfo = {
  readonly root: string;
  readonly branch: string | null;
  readonly detached: boolean;
  readonly oid: string | null;
  readonly upstream: string | null;
  readonly ahead: number;
  readonly behind: number;
};

export type RepoStatus = RepoInfo & {
  readonly files: readonly FileStatus[];
};

export type FileChange = {
  readonly path: string;
  readonly origPath?: string;
  readonly code: string;
};

export type CommitDetail = {
  readonly commit: Commit;
  readonly files: readonly FileChange[];
};

export type LogResult = {
  readonly rows: readonly GraphRow[];
  readonly hasMore: boolean;
  readonly nextSkip: number;
};

export type BranchInfo = {
  readonly name: string;
  readonly sha: string;
  readonly upstream: string | null;
  readonly current: boolean;
  readonly kind: "head" | "remote" | "tag";
};

export type BranchList = {
  readonly local: readonly BranchInfo[];
  readonly remote: readonly BranchInfo[];
  readonly tags: readonly BranchInfo[];
};

export type PushOptions = {
  readonly remote?: string | undefined;
  readonly branch?: string | undefined;
  readonly setUpstream?: boolean | undefined;
  readonly forceWithLease?: boolean | undefined;
};

export type PullMode = "ff-only" | "rebase" | "merge";

export type ResetMode = "soft" | "mixed" | "hard";

export type StashInfo = {
  readonly ref: string;
  readonly message: string;
  readonly time: number;
};

export type DiffResult = {
  readonly patch: string;
  readonly truncated: boolean;
  readonly binary: boolean;
};

export type LogOptions = {
  readonly skip?: number | undefined;
  readonly limit?: number | undefined;
  readonly ref?: string | undefined;
  readonly author?: string | undefined;
  readonly path?: string | undefined;
  readonly since?: string | undefined;
  readonly all?: boolean | undefined;
};

export type DiffRequest =
  | {
      readonly mode: "working";
      readonly path?: string;
      readonly staged?: boolean;
      readonly context?: number;
    }
  | {
      readonly mode: "branch";
      readonly base: string;
      readonly path?: string;
      readonly context?: number;
    }
  | {
      readonly mode: "committed";
      readonly sha: string;
      readonly path?: string;
      readonly context?: number;
    };
