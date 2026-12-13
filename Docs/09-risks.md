# 09 · 风险与约束

---

## 1. 风险矩阵

| #   | 风险                                           | 影响 | 概率 | 缓解                                                      |
| --- | ---------------------------------------------- | ---- | ---- | --------------------------------------------------------- |
| R1  | GUI API 是 experimental，升级破坏              | 高   | 高   | UI 与 RPC 严格分层；锁定 OpenCode 版本区间；升级冒烟清单  |
| R2  | GUI bundle 只能单 CJS + 模块白名单             | 中   | 高   | 构建期检查；不引入重型依赖；共享代码纯函数化              |
| R3  | 大仓库下 `git log` 拖垮 UI                     | 高   | 中   | 分页 + 虚拟滚动 + 服务端布局；超阈值提示                  |
| R4  | `index.lock` 冲突                              | 中   | 高   | 每仓库串行队列 + 读操作退避重试                           |
| R5  | 认证需要交互                                   | 中   | 中   | `GIT_TERMINAL_PROMPT=0`；提示用户在终端登录；不内置密码框 |
| R6  | Windows 路径/编码/长路径                       | 中   | 中   | 统一 spawn + UTF-8；专门测试矩阵                          |
| R7  | 多仓库/多 server 数据串                        | 高   | 中   | 所有 RPC 显式 `directory`；缓存 key 含 server+directory   |
| R8  | agent 误执行破坏性操作                         | 高   | 中   | `ctx.permission.assert` + 默认 deny 策略                  |
| R9  | diff 渲染与 app 不一致                         | 低   | 中   | 优先复用 `Changes.focus`；自绘仅用于提交详情              |
| R10 | 图表现在窄屏不可用                             | 中   | 中   | 提供 `mobile` 视图；窄屏退化为列表                        |
| R11 | 插件 id 冲突被静默拒绝                         | 中   | 低   | 使用独立 id；加载失败时提示检查 Settings                  |
| R12 | 冲突解决只支持 ours/theirs/both                | 中   | 中   | 文档说明；提供「打开文件」逃生口                          |
| R13 | 交互式 rebase 缺失                             | 中   | 高   | 首期只做非交互；冲突时提示命令行                          |
| R14 | 服务端插件按 location 加载，跨目录调用语义模糊 | 中   | 中   | 执行层用绝对路径 + toplevel 归一化，不依赖实例 location   |
| R15 | 长时间 fetch/push 无进度                       | 低   | 中   | `progress` 事件 + busy 状态；不追求精确百分比             |

---

## 2. 硬约束

### 2.1 GUI 打包

- 入口必须是 `.cjs` / `.js`，单文件。
- 只能 import：`effect`、`solid-js`、`@opencode/*`（白名单子路径）。
- 不能 import `@opencode/ui`。
- 不能在 GUI 代码里 import Node 内置模块。

违反的典型报错：

```text
effect/Schema is not a module the OpenCode app provides to plugin GUIs
```

### 2.2 进程模型

- GUI 的 `main` 在 Electron 主进程运行一次；窗口 `setup` 每个窗口一次。
- 窗口里 Node 内置与 `electron` 是惰性占位符，调用会失效。
- server 是唯一适合执行 git 的地方。

### 2.3 插件加载

- GUI 只从 `opencode.json(c)` 读取，且推荐全局配置。
- 保留 id：`opencode` 命名空间、app 内置插件 id、以及与它们嵌套的 id。
- server 部分加载失败时，GUI 不会被加载。

### 2.4 会话与位置

- `ctx.location` 是插件实例的位置，不是窗口内所有 session 的目录。
- `ctx.sessions.current()` / `ctx.screen.current()` 必须在动作发生时读取，不能在 `setup` 里缓存。
- Panel 的 `session` / `tab` 是响应式 getter，不能解构。

---

## 3. 性能约束

| 场景                | 预算     | 超出后的降级          |
| ------------------- | -------- | --------------------- |
| 单页 log（200 条）  | < 200 ms | 降到 100 条           |
| 布局计算（5000 条） | < 150 ms | 服务端计算 + 分块返回 |
| 初始渲染            | < 50 ms  | 只渲染 50 行          |
| 滚动                | ≥ 55 fps | 切换 Canvas 渲染      |
| 单文件 diff         | < 1 MB   | 只显示统计            |
| 分支/引用数量       | < 500    | 搜索 + 分页           |

监控点：在 `log` RPC 里记录耗时与返回字节数，开发模式打印。

---

## 4. 安全

1. **禁止 shell 拼接**：所有 git 调用使用参数数组。
2. **路径分隔**：`--` 之后才放路径，避免以 `-` 开头的文件名被当作选项。
3. **危险操作**：
   - discard / reset --hard / clean / 删除未合并分支 / 丢弃 stash → 必须 `confirm({ danger: true })`。
   - push 只允许 `--force-with-lease`，禁止裸 `--force`。
4. **agent 权限**：`push`、`reset`、`discard` 通过 `ctx.permission.assert`，默认 ask。
5. **凭据**：不读取、不存储、不弹窗收集；交给系统 credential helper。
6. **输出**：stderr 可能包含路径与 URL，复制到剪贴板前不做额外脱敏，但不要在日志中打印 token。
7. **仓库边界**：所有路径必须落在 toplevel 内，拒绝 `../` 逃逸。

---

## 5. 兼容性

| 维度          | 策略                                           |
| ------------- | ---------------------------------------------- |
| OpenCode 版本 | 声明最低版本；升级跑冒烟清单                   |
| git 版本      | ≥ 2.30；低版本禁用部分能力并提示               |
| 操作系统      | Windows / macOS / Linux 全量；Windows 优先测试 |
| 仓库类型      | 普通仓库、worktree、bare（只读）、shallow      |
| 编码          | UTF-8 优先；文件名非常规编码时提示             |
| 大小写        | 以 git 输出为准，不自行规范化路径大小写        |
| 符号链接      | 展示为 modified，不跟随解析                    |

---

## 6. 降级策略

| 失败点           | 降级                                    |
| ---------------- | --------------------------------------- |
| 图渲染过慢       | 切换纯列表模式（无泳道）                |
| RPC 不可用       | 只读兜底：`ctx.vcs.*` + `Changes`       |
| 分支太多         | 默认只显示当前分支，用户手动展开        |
| 提交太多         | 首屏 100 条 + 显式加载更多              |
| 冲突无法自动解决 | 「在编辑器中打开」+ 命令行提示          |
| 打包体积超限     | 拆分可选能力（blame、reflog）到独立插件 |

---

## 7. 待验证问题（Open Questions）

1. `ctx.vcs.status()` 的 `FileStatus` 是否包含 index / worktree 双状态？若包含，可减少一处自解析。
2. `filesystem.changed` 是否覆盖 `.git/` 目录？若不覆盖，需要额外 watch。
3. `Changes.details()` 在非路由 session 上是否始终为空？多标签场景需实测。
4. 同一窗口内不同 server 的 session，`client.rpc` 是否会路由到正确 location？
5. GUI 面板在窄屏 `mobile` 视图下的最大可用宽度，是否够放泳道。
6. RPC 长操作（push）是否有服务端超时上限。
7. 插件 `options` 变更是否会中断正在执行的 RPC。

> 上述问题在 M0/M1 期间用最小 demo 验证，并把结论回写到对应文档。
