# 07 · 功能对齐：VSCode Git + Git Graph

优先级：**P0** 必须（日常不可缺）、**P1** 应该（显著提升）、**P2** 可选（后期）。

---

## 1. 已在 OpenCode 中可直接复用

| 能力                          | 来源                           | 说明                 |
| ----------------------------- | ------------------------------ | -------------------- |
| 未提交变更列表                | `Changes.details(session)`     | app 的 review 数据   |
| 逐文件 diff 视图              | `Changes.focus(session, path)` | 不用自绘 diff        |
| 变更标记（add/del/mix）       | `Changes.kinds(session)`       | 直接喂给文件树       |
| 虚拟化文件树/列表             | `FileTree.Tree / List`         | 变更行、点击、激活态 |
| 当前分支                      | `ctx.vcs.get()` / 分支事件     | 标题栏               |
| 仓库 status / diff / branches | `ctx.vcs.*`                    | 只读兜底             |
| 对话框                        | `ctx.dialogs.*`                | 选择、输入、确认     |
| 设置页组件                    | `ctx.ui.Settings*`             | 与 app 一致          |
| 侧栏/标签/宽度                | `ctx.layout.*`                 | 面板生命周期         |
| 长任务通知                    | `ctx.attention.notify`         | 推送完成提示         |

---

## 2. 必须自建

| 能力                        | 原因                          |
| --------------------------- | ----------------------------- |
| git 写操作                  | VCS 域只读                    |
| 提交图布局与渲染            | app 无等价组件                |
| Staged / Changes 分组       | 需要 index vs worktree 的区分 |
| 分支/远端/stash/tag 管理 UI | app 未暴露                    |
| 冲突解决流程                | 需要写文件 + `git add`        |
| agent 的 git 工具           | app 未提供通用 git tool       |

---

## 3. 功能矩阵

### 3.1 源码管理（SCM）

| #   | 功能                            | VSCode 位置   | OCView 落点                           | 优先级 | 阶段 |
| --- | ------------------------------- | ------------- | ------------------------------------- | ------ | ---- |
| 1   | 变更列表（分组）                | SCM 侧栏      | `Panel: scm` + `FileTree.List`        | P0     | M1   |
| 2   | 打开文件 diff                   | 点击文件      | `Changes.focus`                       | P0     | M1   |
| 3   | 单文件 stage                    | 行内 `+`      | `rpc.stage`                           | P0     | M2   |
| 4   | 单文件 unstage                  | 行内 `−`      | `rpc.unstage`                         | P0     | M2   |
| 5   | 全部 stage / unstage            | 分组头        | `rpc.stageAll` / `unstageAll`         | P0     | M2   |
| 6   | discard（单文件/全部）          | 行内垃圾桶    | `confirm(danger)` + `rpc.discard`     | P0     | M2   |
| 7   | 提交                            | 输入框 + 按钮 | `rpc.commitChanges`                   | P0     | M2   |
| 8   | 提交并推送                      | 下拉项        | `commitChanges` + `push`              | P0     | M3   |
| 9   | amend                           | 下拉项        | `rpc.commitChanges({ amend })`        | P1     | M2   |
| 10  | undo last commit                | 命令          | `rpc.undoCommit`                      | P1     | M2   |
| 11  | 分支指示 + ahead/behind         | 状态栏        | `TitlebarItem`                        | P0     | M1   |
| 12  | 检出分支                        | 状态栏点击    | `dialogs.select` + `rpc.checkout`     | P0     | M3   |
| 13  | 创建分支                        | 命令/菜单     | `dialogs.prompt` + `rpc.createBranch` | P0     | M3   |
| 14  | 删除/重命名分支                 | 菜单          | `rpc.deleteBranch` / `renameBranch`   | P1     | M3   |
| 15  | 发布分支（首次推送）            | 状态栏        | `rpc.publish`                         | P0     | M3   |
| 16  | fetch / pull / push             | 状态栏        | `rpc.fetch/pull/push`                 | P0     | M3   |
| 17  | 同步（pull + push）             | 状态栏        | 组合调用                              | P0     | M3   |
| 18  | 冲突列表                        | SCM 分组      | `rpc.conflicts`                       | P0     | M5   |
| 19  | 接受 current / incoming / both  | diff 编辑器   | `rpc.resolve`                         | P1     | M5   |
| 20  | stash 创建 / pop / apply / drop | 命令/菜单     | `rpc.stash*`                          | P1     | M5   |
| 21  | stash 列表                      | 侧栏          | `rpc.stashes`                         | P1     | M5   |
| 22  | 标签创建/删除                   | 菜单          | `rpc.tag` / `deleteTag`               | P1     | M5   |
| 23  | remote 管理                     | 设置          | `rpc.remotes`                         | P2     | M5   |
| 24  | 文件历史                        | 右键          | `rpc.fileHistory`                     | P2     | M5   |
| 25  | inline blame                    | 编辑器        | `rpc.blame`                           | P2     | 后期 |
| 26  | submodule                       | 侧栏          | 不做                                  | —      | —    |
| 27  | worktree                        | 侧栏          | 用 OpenCode 原生                      | —      | —    |

### 3.2 提交图（Git Graph）

| #   | 功能                     | Git Graph 位置 | OCView 落点                         | 优先级 | 阶段 |
| --- | ------------------------ | -------------- | ----------------------------------- | ------ | ---- |
| 30  | 泳道图                   | 主列表         | 自绘 SVG + 虚拟滚动                 | P0     | M1   |
| 31  | refs 胶囊                | 行内           | `Ref[]` 渲染                        | P0     | M1   |
| 32  | 提交详情                 | 侧栏/面板      | Dialog 或下分区                     | P0     | M1   |
| 33  | 提交文件列表             | 详情           | `rpc.commit`                        | P0     | M1   |
| 34  | 逐文件 diff              | 详情           | `rpc.diff(committed)` + `ui.Code`   | P0     | M1   |
| 35  | 搜索                     | 工具栏         | 客户端 + 跨页 RPC                   | P1     | M4   |
| 36  | 分支过滤                 | 工具栏         | `log({ ref })`                      | P1     | M4   |
| 37  | 作者过滤                 | 工具栏         | `log({ author })`                   | P1     | M4   |
| 38  | 路径过滤                 | 工具栏         | `log({ path })`                     | P1     | M4   |
| 39  | 时间范围                 | 工具栏         | `log({ since })`                    | P2     | M4   |
| 40  | 未提交变更节点           | 顶部           | 虚拟行                              | P1     | M4   |
| 41  | 右键菜单                 | 行             | `ui.Menu`                           | P0     | M4   |
| 42  | checkout                 | 右键           | `rpc.checkout`                      | P0     | M4   |
| 43  | 创建分支（从此提交）     | 右键           | `rpc.createBranch`                  | P0     | M4   |
| 44  | 创建标签                 | 右键           | `rpc.tag`                           | P1     | M4   |
| 45  | cherry-pick              | 右键           | `rpc.cherryPick`                    | P1     | M5   |
| 46  | revert                   | 右键           | `rpc.revert`                        | P1     | M5   |
| 47  | reset（soft/mixed/hard） | 右键           | `rpc.reset`，hard 强确认            | P1     | M5   |
| 48  | 复制 sha / subject       | 右键           | `ctx.system.copy`                   | P0     | M4   |
| 49  | 比较两个提交             | 多选           | `rpc.diff({ mode: "branch" })` 扩展 | P2     | 后期 |
| 50  | stash 节点               | 列表           | 侧栏列表，不并入泳道                | P2     | 后期 |
| 51  | 加载更多/分页            | 底部           | `log({ skip })`                     | P0     | M1   |
| 52  | 图配色（深/浅/色盲）     | 设置           | 设置页                              | P2     | M6   |

### 3.3 Agent 能力

| #   | 能力                                       | 实现                    | 优先级 | 阶段 |
| --- | ------------------------------------------ | ----------------------- | ------ | ---- |
| 60  | `git_status`                               | 复用 `readStatus`       | P0     | M6   |
| 61  | `git_diff`                                 | 复用 `readDiff`         | P0     | M6   |
| 62  | `git_log`                                  | 复用 `readLog`          | P1     | M6   |
| 63  | `git_stage` / `git_unstage`                | 写操作 + 权限           | P1     | M6   |
| 64  | `git_commit`                               | 写操作 + 权限           | P1     | M6   |
| 65  | `git_branch` / `git_checkout`              | 写操作 + 权限           | P1     | M6   |
| 66  | `git_push` / `git_pull`                    | 网络 + 权限             | P1     | M6   |
| 67  | slash command `/git-status`、`/git-commit` | `ctx.command.transform` | P1     | M6   |

---

## 4. 明确不做

| 项                         | 理由                                      |
| -------------------------- | ----------------------------------------- |
| VSCode 扩展 / `vscode.git` | 平台不同                                  |
| Webview 内嵌 Git Graph     | 无 webview，且不应绕过插件契约            |
| submodule 递归操作         | 复杂度高、与 OpenCode worktree 语义冲突   |
| 裸 `push --force`          | 用 `--force-with-lease` 替代              |
| 交互式 rebase 编辑器       | 首期只支持非交互 rebase；冲突后提示命令行 |
| 自定义合并工具             | 交给系统 `merge.tool` 配置                |
| inline blame               | 可作为 P2，需与编辑器行渲染深度集成       |

---

## 5. 与 VSCode 的行为差异（需在文档/UI 中说明）

| 场景         | VSCode                 | OCView                                   |
| ------------ | ---------------------- | ---------------------------------------- |
| diff 展示    | 内置编辑器             | 复用 OpenCode review 面板                |
| 提交消息模板 | `commit.template` 支持 | 首期读取 `.gitmessage`（可选）           |
| 自动 fetch   | `git.autofetch` 定时   | 首次打开面板 + 手动刷新；不做定时        |
| 冲突解决     | 三栏合并编辑器         | 接受 ours/theirs/both + 打开文件         |
| 分支保护     | 无                     | 推送前若检测到受保护分支名可提示（可选） |
| 大仓库       | 支持                   | 分页 + 虚拟滚动，超阈值提示              |
| 多根工作区   | 多仓库并列             | 以 session 目录为单位，按仓库切换        |

---

## 6. 验收口径

一个功能算「对齐」必须同时满足：

1. 主流程可完成，无需打开终端。
2. 失败有明确提示与可恢复路径。
3. 危险操作有确认。
4. 状态在多窗口/多仓库下正确。
5. 支持键盘操作。
6. 中英文文案完整。
