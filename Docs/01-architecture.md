# 01 · 架构

## 1. OpenCode 插件模型

OpenCode V2 的插件是一个 npm 包，按 `package.json` 的 `exports` 暴露若干「部分」：

| 部分   | 导出                 | 运行位置                     | 本项目的职责                                  |
| ------ | -------------------- | ---------------------------- | --------------------------------------------- |
| Server | `.` / `./server`     | OpenCode 后台服务（Node）    | 执行 git、注册 RPC、注册 agent 工具、广播事件 |
| RPC    | `./rpc`              | 类型契约（无运行时）         | 定义 GUI 与 server 之间的方法/事件/错误       |
| GUI    | `./gui-experimental` | Desktop 每个窗口 + main 进程 | 面板、命令、菜单、设置页                      |
| TUI    | `./tui`              | 终端 UI（暂不实现）          | 预留                                          |

加载规则要点：

- 一个 `plugins` 配置项会加载该包的所有部分。
- GUI 部分只从 `opencode.json(c)` 读取，且必须写在**全局**配置里才能在每个窗口生效。
- TUI-only 包写在 `cli.json`，本项目不用。
- 插件 id 来自 server 部分 `Plugin.define` 的 `id`；GUI 不单独声明 id。
- `opencode` 命名空间与 app 内置插件 id 被保留，不能占用，也不能和它们嵌套。

> 参考：<https://opencode.ai/docs/build/plugins>、<https://opencode.ai/docs/build/plugins/gui>

---

## 2. 职责边界

```
┌──────────────┐   读 app 契约（Changes / FileTree）
│   GUI 窗口    │──────────────────────────────────┐
│              │   调 RPC（client.rpc(Git).*）     │
└──────┬───────┘                                  │
       │ HTTP                                     │
┌──────▼───────┐                                  │
│  RPC 层       │  校验输入、映射错误、emit 事件    │
└──────┬───────┘                                  │
       │ 内部调用                                  │
┌──────▼───────┐                                  │
│  git 执行层   │  spawn / 解析 / 串行队列 / 取消   │
└──────┬───────┘                                  │
       │ child_process                            │
┌──────▼───────┐                                  │
│  系统 git     │                                  │
└──────────────┘                                  │
                                                 │
┌──────────────┐   ctx.vcs.status/diff  ──────────┘
│ OpenCode 自带 │   （只读，供 UI 与 agent 复用）
└──────────────┘
```

| 关注点                         | 归属                                   | 说明                                                               |
| ------------------------------ | -------------------------------------- | ------------------------------------------------------------------ |
| 参数校验                       | RPC 层                                 | JSON Schema / Standard Schema；执行层假设入参已合法                |
| 进程管理、超时、取消           | git 执行层                             | 统一 `AbortSignal`                                                 |
| 业务语义（stage 后该刷新什么） | RPC 层                                 | 由 server 决定 emit 哪些事件                                       |
| 展示分组、排序、折叠           | GUI                                    | 不做跨仓库聚合逻辑                                                 |
| 权限确认                       | server（agent 工具）+ GUI（人工操作）  | 人工操作走 `ctx.dialogs.confirm`；agent 走 `ctx.permission.assert` |
| 缓存                           | GUI（视图级）+ server（可选 log 缓存） | 以 `HEAD + filter + page` 为 key                                   |

---

## 3. 数据流

### 3.1 读取

```
面板挂载
  → createLatest(directory, () => rpc.status(directory))
  → server: spawn git status --porcelain=v2
  → 解析成 FileStatus[]
  → 返回
  → Solid 渲染
```

### 3.2 写入

```
用户点「Stage」
  → rpc.stage({ directory, paths })
  → server: 入队 → spawn git add
  → 成功后 events.emit("changed", { directory })
  → 所有窗口收到 → 失效 status / log / commit 缓存
  → 面板重拉
```

### 3.3 外部变更

```
agent 编辑文件 / 终端里 git checkout
  → OpenCode 事件 filesystem.changed / vcs.branch.updated
  → server 防抖 300ms
  → events.emit("changed")
```

### 3.4 人工危险操作

```
用户点「Discard」
  → ctx.dialogs.confirm({ danger: true })
  → 确认后 rpc.discard(...)
```

---

## 4. 目录结构

```
ocview/                       # 目录名；npm 包名 opencode-ocview
├─ package.json
├─ vite.config.ts
├─ tsconfig.json
├─ src/
│  ├─ index.ts                # server part：setup / RPC / tools / 事件桥
│  ├─ rpc.ts                  # Rpc.define 契约
│  ├─ git/
│  │  ├─ exec.ts              # spawn 封装：env、超时、取消、输出解码
│  │  ├─ queue.ts             # 每仓库串行锁
│  │  ├─ status.ts            # porcelain=v2 解析
│  │  ├─ log.ts               # 分页 log、refs、ahead/behind
│  │  ├─ graph.ts             # DAG → 泳道布局（纯函数）
│  │  ├─ diff.ts              # diff 模式与上下文
│  │  ├─ ops.ts               # 写操作
│  │  └─ repo.ts              # 仓库发现、根目录、git 版本探测
│  ├─ gui.tsx                 # ./gui-experimental 入口
│  └─ gui/
│     ├─ definition.ts        # Plugin.define：stores / i18n / icons
│     ├─ window.tsx           # setup：注册面板/命令/菜单
│     ├─ main.ts              # main：可选（原生菜单）
│     ├─ scm/
│     │  ├─ panel.tsx
│     │  ├─ branch-header.tsx
│     │  ├─ groups.tsx
│     │  └─ commit-box.tsx
│     ├─ graph/
│     │  ├─ panel.tsx
│     │  ├─ row.tsx
│     │  ├─ layout.ts         # 复用 src/git/graph.ts 的类型
│     │  └─ detail.tsx
│     ├─ commands.ts
│     └─ settings.tsx
└─ dist/
   └─ gui-experimental.cjs     # vite 产物
```

**共享代码规则**：`src/git/graph.ts` 是纯函数，可同时被 server 与 GUI 引用。但它不得 import `node:*`，否则 GUI bundle 会构建失败。若需要 Node API，放到 `src/git/*.node.ts`。

---

## 5. 生命周期

### 5.1 server

`setup(ctx)` 在插件加载时执行一次：

1. 注册 RPC 实现。
2. 注册 agent 工具（`ctx.tool.transform`）。
3. 注册 slash command（`ctx.command.transform`）。
4. 订阅 `filesystem.changed` / `vcs.branch.updated`，启动事件桥。
5. 返回 cleanup：中止订阅、清空队列。

**注意**：插件实例是**按 location** 加载的。`ctx.location.directory` 只代表该实例的根目录，不代表窗口里所有 session 的目录。因此 RPC 必须显式接收 `directory`，并在执行层做仓库根归一化（`git rev-parse --show-toplevel`）。

### 5.2 GUI

`setup(ctx)` 在**每个窗口**执行：

1. `ctx.add(Panel, ...)` 注册 SCM / Graph 面板。
2. `ctx.add(MenuItem, ...)` 注册 launcher。
3. `ctx.add(Command, ...)` 注册命令与快捷键。
4. `ctx.add(TitlebarItem, ...)` 注册分支状态。
5. `ctx.add(SettingsPage, ...)` 注册设置页。

`setup` 必须**轻量且同步**：不要在这里发 RPC，不要做昂贵计算。数据在组件内用 `createLatest` / `createKeyed` 取。

### 5.3 main

首期可省略。后续可用于：原生菜单项、窗口间共享状态、需要 Node 的操作（例如打开外部 diff 工具）。

---

## 6. 与 OpenCode 自带 VCS 的关系

OpenCode 已有 VCS 抽象：

- `ctx.vcs.get()` — 仓库信息、当前分支
- `ctx.vcs.branch.list()` — 分支
- `ctx.vcs.status()` — 工作区状态
- `ctx.vcs.diff({ mode })` — diff，`mode` 为 `working | branch | committed`
- `ctx.vcs.transform()` — 注册新的 VCS provider（本项目**不使用**）

OCView 的策略：

1. **只读优先用 `ctx.vcs.*`**，保证与 app 的 review 面板、文件树标记一致。
2. **写操作自己实现**（VCS 域没有暴露 stage/commit 等写接口）。
3. **不注册 VCS provider**：Git 已内置，替换会破坏 OpenCode 的 review 与 worktree 行为。
4. 若 `ctx.vcs.status()` 的 `FileStatus` 无法区分 index / worktree，则 SCM 的分组数据改用自解析的 porcelain v2；diff 仍走 app 契约。

---

## 7. 架构层面的验收

- [ ] 关闭所有窗口后，server 不残留子进程或订阅。
- [ ] GUI bundle 中不出现 `node:*`、`child_process`。
- [ ] 同一仓库并发触发 10 次 stage，全部成功且无 `index.lock` 错误。
- [ ] 在窗口里切换两个不同仓库的 session，面板数据不串。
- [ ] server 重启后，GUI 自动重连并刷新（`ctx.client` 每次调用时读取）。
