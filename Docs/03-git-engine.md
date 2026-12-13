# 03 · Git 执行层

执行层是 OCView 的唯一真相来源。UI 与 agent 都通过它读写仓库。

---

## 1. spawn 封装

```ts
// src/git/exec.ts
import { spawn } from "node:child_process";

export interface GitOptions {
  directory: string;
  args: string[];
  signal?: AbortSignal;
  timeoutMs?: number;
  env?: Record<string, string>;
  /** 读操作默认开启：避免与 IDE/agent 抢 index.lock */
  optionalLocks?: boolean;
}

const CONFIG = [
  "-c",
  "core.quotepath=false",
  "-c",
  "color.ui=false",
  "-c",
  "core.pager=cat",
  "-c",
  "advice.detachedHead=false",
];

export async function git(
  opts: GitOptions,
): Promise<{ stdout: string; stderr: string; code: number }> {
  // spawn("git", [...CONFIG, ...opts.args])
  // windowsHide: true
  // 强制 UTF-8 解码
  // 收集 stdout / stderr
}
```

环境变量：

| 变量                  | 值              | 原因                         |
| --------------------- | --------------- | ---------------------------- |
| `GIT_TERMINAL_PROMPT` | `0`             | 禁止在无终端环境等待凭据输入 |
| `GIT_OPTIONAL_LOCKS`  | `0`（仅读操作） | 避免刷新 status 时抢锁       |
| `LC_ALL` / `LANG`     | `C`             | 稳定解析输出                 |
| `GIT_PAGER`           | `cat`           | 禁止分页                     |

规则：

1. **永远传参数数组**，不拼 shell 字符串。分支名、路径都可能含空格、引号、`$()`。
2. 分隔符统一加 `--`：`git checkout -- <path>`、`git add -- <path>`。
3. 用户输入不得进入 `-c` 配置值。
4. 读操作超时 10s；网络操作（fetch/pull/push）60–120s，可配置。
5. `AbortSignal` 同时用于取消等待与杀掉子进程。

---

## 2. 仓库发现与归一化

```bash
git rev-parse --show-toplevel
git rev-parse --is-inside-work-tree
git rev-parse --git-dir
git rev-parse --show-superproject-working-tree   # submodule 判断
```

- 传入的 `directory` 可能是子目录，统一归一化到 toplevel 再执行。
- 裸仓库 / worktree 需要区分：`--is-bare-repository`、`.git` 是文件而非目录。
- 首期不支持 submodule 内部作为独立仓库操作；发现 superproject 时提示。
- 非 git 目录返回明确错误码，UI 显示「未初始化」，并提供 `git init` 入口（走确认）。

git 版本：

```bash
git --version
```

低于 2.30 时禁用部分能力（例如 `--path-format` 相关），并在设置页提示。

---

## 3. 状态：porcelain v2

```bash
git status --porcelain=v2 --branch -z --untracked-files=all
```

### 3.1 记录格式

```text
# branch.oid <oid> | (initial)
# branch.head <name> | (detached)
# branch.upstream <name>
# branch.ab +<ahead> -<behind>

1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <X><score> <path><NUL><origPath>
u <XY> <sub> <m1> <m2> <m3> <mW> <h1> <h2> <h3> <path>
? <path>
! <path>
```

`-z` 下所有记录以 NUL 结尾；**`2` 类型后面跟两个 NUL 分隔的路径**（新路径、原路径），解析时必须连续读取两段。

### 3.2 XY 语义

| 位置 | 含义                |
| ---- | ------------------- |
| X    | index 相对 HEAD     |
| Y    | worktree 相对 index |
| `.`  | 未修改              |

映射到 UI 分组：

| 条件                   | 分组                   |
| ---------------------- | ---------------------- |
| `u` 开头               | Conflicts              |
| `?` 开头               | Untracked              |
| `X != "."`             | Staged                 |
| `Y != "."`             | Changes                |
| `X != "." && Y != "."` | 两组都出现（部分暂存） |

### 3.3 输出结构

```ts
export type FileStatus = {
  path: string;
  origPath?: string; // 重命名/复制
  kind: "modified" | "added" | "deleted" | "renamed" | "copied" | "untracked" | "conflict";
  index: string; // X
  worktree: string; // Y
  staged: boolean;
  unstaged: boolean;
};

export type RepoStatus = {
  branch: string | null;
  detached: boolean;
  oid: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  files: FileStatus[];
};
```

### 3.4 与 `ctx.vcs.status()` 的关系

先读 `ctx.vcs.status()`。如果它能提供 index / worktree 区分，就直接用；否则用本节的解析结果。**不要两边混用**，否则排序和分组会不一致。

---

## 4. 提交日志与引用

### 4.1 分页 log

```bash
git log --topo-order --date-order \
  --max-count=<limit> --skip=<skip> \
  --format=%H%x00%P%x00%an%x00%ae%x00%at%x00%s%x00%D%x01
```

字段：

| #   | 字段  | 说明                                           |
| --- | ----- | ---------------------------------------------- |
| 1   | `%H`  | commit hash                                    |
| 2   | `%P`  | 父提交，空格分隔                               |
| 3   | `%an` | 作者名                                         |
| 4   | `%ae` | 作者邮箱                                       |
| 5   | `%at` | 作者时间（Unix 秒，UTC）                       |
| 6   | `%s`  | subject                                        |
| 7   | `%D`  | refs（`HEAD -> main, origin/main, tag: v1.0`） |

- 用 `%x01` 分隔记录，`%x00` 分隔字段，避免 subject 含分隔符导致误切。
- `--decorate=full` 可选，但 `%D` 已够用。
- 需要 body 时单独按 sha 拉 `git show -s --format=%B`，不要放进列表查询。

### 4.2 引用

```bash
git for-each-ref --format=%(refname)%00%(objectname)%00%(HEAD)%00%(upstream:short)%00%(symref)
```

分类：

- `refs/heads/*` → 本地分支
- `refs/remotes/*` → 远端分支
- `refs/tags/*` → 标签
- `HEAD` 的 `symref` → 当前分支；为空则为 detached

### 4.3 ahead / behind

```bash
git rev-list --left-right --count @{u}...HEAD
```

输出 `behind<TAB>ahead`（左边是 upstream 独有，右边是 HEAD 独有）。没有 upstream 时直接返回 `0/0` 且 `upstream: null`。

### 4.4 其他列表

| 数据       | 命令                                          |
| ---------- | --------------------------------------------- |
| stash      | `git stash list --format=%gd%x00%gs%x00%ct`   |
| reflog     | `git reflog --format=%H%x00%gd%x00%gs%x00%ct` |
| tag 详情   | `git tag -n99 --sort=-creatordate`            |
| remote     | `git remote -v`                               |
| 单文件历史 | `git log --follow --format=... -- <path>`     |

---

## 5. diff

三种模式对应 OpenCode 的 `Vcs.Mode`：

| 模式        | 命令                             | 用途                        |
| ----------- | -------------------------------- | --------------------------- |
| `working`   | `git diff` + `git diff --cached` | 未提交变更（工作区/暂存区） |
| `branch`    | `git diff <base>...HEAD`         | 分支相对基线                |
| `committed` | `git show <sha>`                 | 单个提交                    |

- 统一加 `--no-color`、`--no-ext-diff`，避免用户配置的外部 diff 工具改变输出格式。
- 上下文行数可配置（默认 3）。
- 二进制文件返回 `binary: true`，不返回内容。
- 大文件设字节上限（例如 1 MB），超出时只返回统计。
- **UI 展示优先复用 app 的 review 面板**（`Changes.focus`），自绘 diff 只用于提交详情等 app 契约覆盖不到的场景。

---

## 6. 并发与锁

```ts
// src/git/queue.ts
const locks = new Map<string, Promise<unknown>>();

export function serialize<T>(repoRoot: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(repoRoot) ?? Promise.resolve();
  const next = previous.then(task, task);
  locks.set(
    repoRoot,
    next.catch(() => {}),
  );
  return next;
}
```

规则：

- **写操作必须串行**（同一 repoRoot）。
- 读操作可以并发，但遇到 `index.lock` 错误时退避重试（最多 3 次，指数退避 50/150/400ms）。
- 长操作（fetch/pull/push）占用写锁期间，UI 的写按钮置灰并显示 busy。
- 队列按 `repoRoot` 分桶，不同仓库互不阻塞。

检测 lock 冲突：

```text
fatal: Unable to create '.../.git/index.lock': File exists.
```

---

## 7. 错误模型

执行层抛出结构化错误，RPC 层转成声明式错误码：

```ts
export class GitError extends Error {
  code:
    | "not_a_repo"
    | "lock_conflict"
    | "auth_required"
    | "network"
    | "conflict"
    | "dirty_worktree"
    | "no_upstream"
    | "cancelled"
    | "timeout"
    | "unknown";
  stderr: string;
  exitCode: number;
}
```

识别规则（基于 stderr）：

| 关键词                                              | code             |
| --------------------------------------------------- | ---------------- |
| `not a git repository`                              | `not_a_repo`     |
| `index.lock': File exists`                          | `lock_conflict`  |
| `Authentication failed` / `could not read Username` | `auth_required`  |
| `Could not resolve host` / `Connection timed out`   | `network`        |
| `CONFLICT` / `Automatic merge failed`               | `conflict`       |
| `Your local changes would be overwritten`           | `dirty_worktree` |
| `no upstream branch`                                | `no_upstream`    |
| `AbortError` / signal aborted                       | `cancelled`      |

UI 映射：

- `auth_required` → toast + 「在终端登录」指引（不弹出密码框，交给 credential helper）。
- `lock_conflict` → 自动重试；仍失败则提示可能有其他进程。
- `conflict` → 切到 Conflicts 分组并高亮。
- 其余 → toast 显示 stderr 摘要，详情可复制。

---

## 8. 写操作清单

| 操作                 | 命令                                         | 备注                           |
| -------------------- | -------------------------------------------- | ------------------------------ |
| stage                | `git add -- <paths>`                         | 包含删除                       |
| unstage              | `git restore --staged -- <paths>`            | 无 HEAD 时用 `git rm --cached` |
| discard（未暂存）    | `git restore --worktree -- <paths>`          | 危险，需确认                   |
| discard（已暂存）    | `git restore --staged --worktree -- <paths>` | 危险，需确认                   |
| commit               | `git commit -m <msg>`                        | 空消息禁止                     |
| amend                | `git commit --amend -m <msg>`                | 提示会改写历史                 |
| undo commit          | `git reset --soft HEAD~1`                    | 保留改动                       |
| checkout             | `git checkout <branch>`                      | 脏工作区先检查                 |
| create branch        | `git checkout -b <name> [<start>]`           | 名称校验                       |
| delete branch        | `git branch -d/-D <name>`                    | `-D` 需确认                    |
| merge                | `git merge [--no-ff] <ref>`                  | 冲突返回 `conflict`            |
| rebase               | `git rebase <ref>`                           | 冲突时提示 `--abort`           |
| cherry-pick          | `git cherry-pick <sha>`                      | 冲突同上                       |
| revert               | `git revert --no-edit <sha>`                 |                                |
| reset                | `git reset --hard <ref>`                     | 强确认                         |
| fetch                | `git fetch --all --prune`                    |                                |
| pull                 | `git pull --ff-only` 或可配置                | 默认 ff-only，避免隐式 merge   |
| push                 | `git push [-u] <remote> <branch>`            | 首次推送自动 `-u`              |
| force push           | `git push --force-with-lease`                | 强确认，禁用裸 `--force`       |
| stash                | `git stash push -u -m <msg>`                 |                                |
| stash pop/apply/drop | `git stash pop/apply/drop <ref>`             |                                |
| tag                  | `git tag [-a] <name> [-m <msg>]`             |                                |
| resolve              | 写文件 + `git add -- <path>`                 | 冲突标记由 UI/编辑器处理       |

`git branch --show-current` 在 detached HEAD 时为空，注意区分 `null` 与空串。

---

## 9. 平台差异

### Windows

- 统一用 `spawn`，不要 `shell: true`。
- 路径含空格、中文、OneDrive 占位符时都要测。
- `core.longpaths=true` 由用户配置决定，不擅自修改。
- 换行：不要设置 `core.autocrlf`，尊重仓库配置。
- 解码用 `TextDecoder("utf-8")`；若出现乱码，允许回退到系统 ANSI 代码页（可选）。

### macOS / Linux

- 可执行文件大小写、符号链接（`core.symlinks`）。
- 文件权限变更会出现在 status 中，展示为 `modified`。

---

## 10. 测试策略

用 fixture 仓库（脚本生成）覆盖：

1. 线性历史。
2. 分支 + 合并。
3. 多父提交（octopus）。
4. 多个根提交（orphan）。
5. shallow clone（父提交缺失）。
6. 重命名 + 复制。
7. 冲突（merge / rebase）。
8. 部分暂存（同一文件同时在 Staged 与 Changes）。
9. detached HEAD。
10. 无 upstream。

每个 fixture 都断言：`status` 分组、`log` 分页、图布局行数/列数、ahead/behind。

快照测试只比较**归一化后的结构**，绝不比较时间戳或机器相关的绝对路径。
