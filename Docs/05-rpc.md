# 05 · RPC 契约

GUI 与 server 之间只有一条通道：插件 RPC。它必须稳定、可演进、可错误处理。

> 参考：<https://opencode.ai/docs/build/plugins/rpc>

---

## 1. 设计原则

1. **显式传 `directory`**：不依赖插件实例的 `ctx.location`，支持一个窗口内多仓库。
2. **输入/输出都用 Schema**：JSON Schema 或 Standard Schema（Zod/Valibot/ArkType）。
3. **声明式错误**：预期失败用 `errors` 映射，不用异常字符串。
4. **写后广播**：每个写方法成功后 emit `changed`。
5. **不返回 `undefined`**：RPC 输出必须是对象；空结果返回 `{}` 或空数组。
6. **幂等优先**：能幂等的操作（如 stage 同一路径）不报错。

---

## 2. 定义

```ts
// src/rpc.ts
import { Rpc } from "@opencode/plugin/rpc";

export const Git = Rpc.define({
  id: "ocview.git",
  methods: {
    info: {
      input: {
        type: "object",
        properties: { directory: { type: "string" } },
        required: ["directory"],
      },
      output: {
        type: "object",
        properties: {
          root: { type: "string" },
          branch: { type: ["string", "null"] },
          detached: { type: "boolean" },
          oid: { type: ["string", "null"] },
          upstream: { type: ["string", "null"] },
          ahead: { type: "number" },
          behind: { type: "number" },
        },
        required: ["root", "detached", "ahead", "behind"],
      },
    },
    // ...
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
      },
    },
  },
});
```

`id` 使用插件命名空间下的二级 id，避免与其他插件冲突。RPC 方法对外的引脚是 `client.rpc(Git).method(input)`。

---

## 3. 方法清单

### 3.1 只读：仓库

| 方法       | 输入                                          | 输出                                        | 说明               |
| ---------- | --------------------------------------------- | ------------------------------------------- | ------------------ |
| `info`     | `{ directory }`                               | 分支、OID、upstream、ahead/behind、detached | 面板头部           |
| `status`   | `{ directory }`                               | `{ files: FileStatus[], branch... }`        | 分组后的工作区状态 |
| `branches` | `{ directory, includeRemote?, includeTags? }` | 分支/标签列表                               | 切换器、图 refs    |
| `remotes`  | `{ directory }`                               | remote 列表                                 | 推送目标           |
| `addRemote` | `{ directory, name, url }`                    | —                                           | 添加远端           |
| `removeRemote` | `{ directory, name }`                      | —                                           | 删除远端           |
| `stashes`  | `{ directory }`                               | stash 列表                                  | 侧栏/图节点        |
| `reflog`   | `{ directory, limit? }`                       | reflog 条目                                 | 高级面板           |

### 3.2 只读：历史

| 方法          | 输入                                                               | 输出                                      | 说明             |
| ------------- | ------------------------------------------------------------------ | ----------------------------------------- | ---------------- |
| `log`         | `{ directory, skip?, limit?, ref?, author?, path?, all?, since? }` | `{ rows: GraphRow[], hasMore, nextSkip }` | 提交图分页       |
| `commit`      | `{ directory, sha }`                                               | `{ commit, files }`                       | 详情             |
| `diff`        | `{ directory, mode, sha?, path?, staged?, context? }`              | `FileDiff` 或 `FileDiff[]`                | 提交/工作区 diff |
| `fileHistory` | `{ directory, path, limit? }`                                      | commit 列表                               | 文件历史         |
| `blame`       | `{ directory, path }`                                              | 行级 blame                                | 可选，后期       |

### 3.3 工作区写

| 方法            | 输入                                       | 说明                      |
| --------------- | ------------------------------------------ | ------------------------- |
| `stage`         | `{ directory, paths[] }`                   | `git add --`              |
| `unstage`       | `{ directory, paths[] }`                   | `git restore --staged --` |
| `discard`       | `{ directory, paths[], staged? }`          | 危险，UI 先确认           |
| `stageAll`      | `{ directory }`                            | 含未跟踪                  |
| `unstageAll`    | `{ directory }`                            |                           |
| `commitChanges` | `{ directory, message, amend?, signoff? }` | 空消息拒绝                |
| `undoCommit`    | `{ directory }`                            | `reset --soft HEAD~1`     |

### 3.4 分支 / 历史改写

| 方法           | 输入                                                    | 说明                |
| -------------- | ------------------------------------------------------- | ------------------- |
| `checkout`     | `{ directory, ref }`                                    | 分支或 sha          |
| `createBranch` | `{ directory, name, start? , checkout? }`               |                     |
| `deleteBranch` | `{ directory, name, force? }`                           |                     |
| `renameBranch` | `{ directory, from, to }`                               |                     |
| `merge`        | `{ directory, ref, noFf?, squash? }`                    | 冲突返回 `conflict` |
| `rebase`       | `{ directory, ref }`                                    |                     |
| `cherryPick`   | `{ directory, sha }`                                    |                     |
| `revert`       | `{ directory, sha }`                                    |                     |
| `reset`        | `{ directory, ref, mode: "soft" \| "mixed" \| "hard" }` | hard 强确认         |
| `tag`          | `{ directory, name, ref?, message? }`                   |                     |
| `deleteTag`    | `{ directory, name }`                                   |                     |

### 3.5 远端

| 方法      | 输入                                                                       | 说明             |
| --------- | -------------------------------------------------------------------------- | ---------------- |
| `fetch`   | `{ directory, remote?, prune? }`                                           | emit progress    |
| `pull`    | `{ directory, remote?, branch?, mode?: "ff-only" \| "rebase" \| "merge" }` | 默认 ff-only     |
| `push`    | `{ directory, remote?, branch?, setUpstream?, forceWithLease? }`           | 禁用裸 `--force` |
| `publish` | `{ directory, remote? }`                                                   | 首次推送 + `-u`  |

### 3.6 stash / 冲突

| 方法         | 输入                                                          | 说明                    |
| ------------ | ------------------------------------------------------------- | ----------------------- |
| `stash`      | `{ directory, message?, includeUntracked? }`                  |                         |
| `stashPop`   | `{ directory, ref }`                                          |                         |
| `stashApply` | `{ directory, ref }`                                          |                         |
| `stashDrop`  | `{ directory, ref }`                                          |                         |
| `conflicts`  | `{ directory }`                                               | 冲突文件 + 可选解决方式 |
| `resolve`    | `{ directory, path, strategy: "ours" \| "theirs" \| "both" }` | 写文件后 `git add`      |

---

## 4. 错误

每个有预期失败的方法声明 `errors`：

```ts
stage: {
  input: { /* ... */ },
  output: { type: "object", additionalProperties: false },
  errors: {
    not_a_repo: { type: "object", properties: { directory: { type: "string" } }, required: ["directory"] },
    lock_conflict: { type: "object", properties: { directory: { type: "string" } }, required: ["directory"] },
    cancelled: { type: "object", additionalProperties: false },
  },
}
```

实现侧：

```ts
if (!insideRepo) return context.error("not_a_repo", "Not a git repository", { directory })
```

约定：

- 错误名不以 `rpc.` 开头（保留）。
- 用户可见文案在 GUI 侧用 i18n 生成，RPC 只传结构化数据。
- 非预期异常（bug）让它抛出，记为内部错误；不要伪装成业务错误。

---

## 5. 事件

### 5.1 `changed`

```ts
{ directory: string, reason?: "status" | "refs" | "log" | "stash" | "external" }
```

触发点：

- 任一写方法成功后（reason 按操作分类）。
- `filesystem.changed` 或 `vcs.branch.updated` 到达（reason `external`）。
- 防抖 300ms，同一 directory 合并。

GUI 收到后失效对应缓存：

| reason     | 失效                  |
| ---------- | --------------------- |
| `status`   | status、diff(working) |
| `refs`     | info、branches、log   |
| `log`      | log、commit           |
| `stash`    | stashes               |
| `external` | 全部                  |

### 5.2 `progress`

长操作（fetch/pull/push/clone）过程中发送：

```ts
{ directory, operation: "fetch", phase: "receiving" }
```

- 只用于 UI 状态，不保证顺序与完整性。
- 结束以方法 resolve/reject 为准。

### 5.3 订阅

GUI：

```ts
const git = ctx.client.rpc(Git);
const off = git.events.on("changed", (event) => invalidate(event.data.directory));
```

TUI / 外部客户端同样可以订阅；注意事件带 `location`，跨 location 时自行过滤。

---

## 6. 客户端调用

```ts
const git = session.server.client.rpc(Git); // 用 session 所属 server 的 client
const status = await git.status({ directory: session.directory });
```

要点：

- **每次调用时读取 client**，server 重启后 client 会变。
- 窗口里有多个 server 时，用 session 所属的 server，不要硬编码 `"sidecar"`。
- server 不可达时所有调用 reject，UI 显示离线状态。

### 6.1 HTTP 直调

`POST /api/rpc/<rpcID>/<method>` 的 body 不是方法入参本身，而是包一层 `input`：

```jsonc
// POST /api/rpc/ocview.git/status
{ "input": { "directory": "C:/path/to/repo" } }
```

可选的 `location: { directory }` 用于指定调用所在的 location。`client.rpc(Git)` 会自动处理这层包装。
缺少 `input` 时服务端返回 `rpc.invalid_input`（`Expected object`）。

---

## 7. 兼容与演进

- 新增方法：向后兼容，直接加。
- 新增必填输入：破坏性，需升主版本或加方法名后缀。
- 删除/重命名：先标记 deprecated，保留至少一个次版本。
- 事件 schema 只增字段，不改语义。
- 在 `rpc.ts` 顶部记录 `since` 版本注释。

---

## 8. 契约测试

- [ ] 每个方法都有 input/output schema，且实现返回符合 schema。
- [ ] 空仓库、非仓库、detached HEAD、无 upstream 均有明确返回或声明错误。
- [ ] 写方法成功后必发 `changed`。
- [ ] 并发写同一仓库不产生未声明错误。
- [ ] 取消信号能让长操作在 1s 内返回 `cancelled`。
