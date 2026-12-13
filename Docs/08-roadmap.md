# 08 · 路线图

估算基于一名熟悉 TypeScript / Solid / git 的开发者，单位为人日，含自测，不含设计评审。

## 0. 当前进度（2026-12-13）

| 阶段 | 状态 | 说明 |
|---|---|---|
| M0 骨架 | ✅ 完成 | 插件在 OpenCode v2.5.1 中加载为 `active`，`features: { server, rpc, gui }` |
| M1 只读 | ✅ 完成 | status / log / commit / diff、泳道布局、虚拟滚动、真实仓库集成测试 |
| M2 工作区写 | ✅ 完成 | stage / unstage / discard / commit / amend / undo / 全部暂存 |
| M3 分支与远端 | ✅ 完成 | branches / checkout / create / delete / rename / fetch / pull / push / publish；pull 策略可在设置页配置 |
| M4 图交互 | ✅ 完成 | 搜索、分支/作者/路径/时间过滤、未提交节点、右键提交操作、compare、分页与 refs |
| M5 高级 | ✅ 完成 | 冲突解决（ours/theirs/both）、merge/rebase/cherry-pick/revert/reset、stash、tag、文件历史、blame |
| M6 Agent 与打磨 | 🟡 发布待办 | git 工具、权限、slash 命令、设置页已完成；剩余发布与兼容性回归 |

已验证：`pnpm check` 全绿，27 个测试通过（含临时仓库、本地 bare remote、stash / tag / reset / 冲突解决）；`/api/plugin` 列出 `ocview`；`status` / `log` / `branches` / `stageAll` / `tag` / `stashes` / `remotes` / `blame` RPC 在真实 server 上返回正确结果；`/api/command` 列出 `git-status`、`git-diff`、`git-commit`。

---

## M0 · 骨架（1–2 天）

**目标**：在 Desktop 里能看到一个属于 OCView 的面板。

任务：

- [ ] 创建包结构、`package.json`、`vite.config.ts`、`tsconfig.json`
- [ ] server `Plugin.define({ id: "ocview" })`
- [ ] GUI `setup` 注册一个空的 SCM 面板
- [ ] 写入全局 `opencode.jsonc`
- [ ] `vite build --watch` 跑通
- [ ] 加一个 `MenuItem` launcher 和一个 `Command`

验收：

- [ ] Settings → Extensions → Plugins 显示 OCView 且已加载
- [ ] 能用命令打开空面板
- [ ] 修改 GUI 代码后窗口自动重载
- [ ] 产物无 `node:*` / `child_process`

---

## M1 · 只读（3–4 天）

**目标**：看得到状态、历史和图。

任务：

- [ ] `exec.ts`：spawn 封装、UTF-8、超时、取消、环境变量
- [ ] `repo.ts`：toplevel 归一化、git 版本、非仓库检测
- [ ] `status.ts`：porcelain v2 解析（含 `-z` 与 rename 双路径）
- [ ] `log.ts`：分页 log、`%D` refs、ahead/behind
- [ ] `graph.ts`：泳道算法 + 单测（线性/分支/合并/多根/shallow）
- [ ] RPC：`info`、`status`、`log`、`commit`、`diff`
- [ ] SCM 面板：分组列表 + 点击开 diff（接 `Changes` / `FileTree`）
- [ ] Graph 面板：虚拟滚动 + SVG 行
- [ ] `changed` 事件 + 手动刷新
- [ ] 空状态：非仓库、无提交、加载中

验收：

- [ ] 1000 提交滚动 55fps 以上
- [ ] 切换两个仓库 session 数据不串
- [ ] 点击文件在 app review 面板打开正确 diff
- [ ] 提交详情能显示文件与 diff
- [ ] 分页加载不重复、不丢行

---

## M2 · 工作区写（2–3 天）

**目标**：不离开 OpenCode 完成一次提交。

任务：

- [ ] 单仓库串行队列
- [ ] RPC：`stage`、`unstage`、`discard`、`stageAll`、`unstageAll`、`commitChanges`、`undoCommit`
- [ ] 提交框：校验、busy、失败保留消息
- [ ] 危险操作确认（`ctx.dialogs.confirm({ danger: true })`）
- [ ] 写后 emit `changed`
- [ ] lock 冲突重试
- [ ] pre-commit hook 失败提示

验收：

- [ ] 完整的 stage → commit 流程
- [ ] 并发 10 次 stage 全部成功
- [ ] discard 必须二次确认
- [ ] hook 拒绝后消息仍在
- [ ] 提交后 SCM 与 Graph 同时刷新

---

## M3 · 分支与远端（3–4 天）

**目标**：日常同步闭环。

任务：

- [ ] RPC：`branches`、`remotes`、`checkout`、`createBranch`、`deleteBranch`、`renameBranch`
- [ ] RPC：`fetch`、`pull`、`push`、`publish`
- [ ] 分支选择器（`ctx.dialogs.select`，本地/远端分组）
- [ ] 标题栏分支 + ahead/behind + busy
- [ ] 项目菜单中的 Git 子菜单
- [ ] 认证失败、网络错误的提示与重试
- [ ] pull 策略（ff-only / rebase / merge）
- [ ] 推送受保护分支时提示

验收：

- [ ] 切换本地分支
- [ ] 从远端分支创建本地跟踪分支
- [ ] 首次推送自动 `-u`
- [ ] 网络断开时错误可读、可重试
- [ ] force push 只允许 `--force-with-lease`

---

## M4 · 图交互（2–3 天）

**目标**：达到 Git Graph 日常可用度。

任务：

- [ ] 右键菜单：checkout / 创建分支 / 创建标签 / 复制 sha / 复制 subject
- [ ] 搜索（subject / author / sha）
- [ ] 过滤（分支 / 作者 / 路径）
- [ ] 未提交变更虚拟节点
- [ ] 加载更多 / 滚动到底
- [ ] 行选中与键盘导航
- [ ] refs 胶囊交互

验收：

- [ ] 从图里 checkout 任意提交
- [ ] 从图里基于某提交建分支
- [ ] 过滤后图结构仍正确
- [ ] 复制操作可用

---

## M5 · 高级（3–5 天）

**目标**：冲突、stash、历史改写。

任务：

- [ ] 冲突检测与分组
- [ ] `resolve`（ours / theirs / both）
- [ ] `merge`、`rebase`、`cherryPick`、`revert`、`reset`
- [ ] stash 全流程
- [ ] tag 创建/删除
- [ ] 文件历史
- [ ] 危险操作矩阵（hard reset、删除未合并分支、丢弃 stash）

验收：

- [ ] 制造 merge 冲突后能在 UI 内解决并提交
- [ ] rebase 冲突后提示 abort 路径
- [ ] stash 创建/恢复/丢弃完整
- [ ] 所有破坏性操作都有确认

---

## M6 · Agent 与打磨（2–3 天）

**目标**：模型能安全地操作 git。

任务：

- [ ] `ctx.tool.transform` 注册 `git_*` 工具
- [ ] `ctx.permission.assert` 覆盖 push/reset/discard
- [ ] slash command `/git-status`、`/git-commit`
- [ ] 设置页完整
- [ ] 中英文文案补齐
- [ ] 图标与空状态
- [ ] 性能回归测试
- [ ] 打包检查与发布脚本

验收：

- [ ] 模型能读懂 status 并完成一次提交
- [ ] 破坏性工具调用会弹权限
- [ ] 设置项全部生效
- [ ] 发布包可在干净环境安装

---

## 依赖关系

```
M0 ─► M1 ─► M2 ─► M3
        │     
        └────► M4 ─► M5
                     │
                     └─► M6（可与 M5 并行）
```

- M2 依赖 M1 的 status 解析。
- M4 依赖 M1 的 graph 与 log 分页。
- M5 依赖 M3 的分支操作。
- M6 可在 M5 期间并行，因为工具复用同一执行层。

**总计**：约 16–24 人日（不含打磨与兼容性测试的缓冲）。

---

## OpenCode 升级冒烟清单

GUI API 为 experimental，每次升级 OpenCode 后跑：

- [ ] 插件在 Settings → Extensions 显示为已加载
- [ ] 三个入口（命令 / launcher / 标题栏）可用
- [ ] Panel `render` 的 `session` 响应式仍生效（切 session 不重建）
- [ ] `Changes` / `FileTree` 契约仍在且行为一致
- [ ] `ctx.dialogs.*` 返回值语义未变
- [ ] `ctx.storage.store` 的 schema 校验通过
- [ ] RPC `events.on` 仍能收到事件
- [ ] 打包产物仍能通过模块白名单

---

## 发布检查

- [ ] `vite build` 产物为单个 `.cjs`
- [ ] `files` 包含 `src` 与 `dist`
- [ ] `README` 写明支持的 OpenCode 版本
- [ ] 版本号遵循 semver
- [ ] `opencode plugin add` 后能在干净配置下加载
