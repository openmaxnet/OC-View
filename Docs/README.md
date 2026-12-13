# OCView

把 VSCode 的 **Git** 与 **Git Graph** 体验搬进 **OpenCode Desktop**。

> 状态：设计阶段（2026-12）
> 目标平台：OpenCode V2 / OpenCode Desktop（Electron）
> 插件形态：单个 npm 包，包含 server、gui、rpc 三个 part

---

## 1. 一句话定位

OCView 是一个 OpenCode 插件：在 Desktop 的侧栏里提供源码管理面板与可交互的提交图，并让 OpenCode 的 agent 通过同一套 git 执行层完成暂存、提交、切分支、同步远端等操作。

它**不是** VSCode 扩展的移植包。VSCode 的扩展模型、Webview、`vscode.git` API 在 OpenCode 中都不存在，能复用的只有：

- git 命令编排逻辑
- 提交图的泳道布局算法
- 交互设计与功能清单

---

## 2. 目标与非目标

### 目标

1. **功能对齐** VSCode 内置 Git + Git Graph 的日常高频能力（详见 [07-feature-parity](./07-feature-parity.md)）。
2. **复用 OpenCode 已有能力**：未提交变更列表、diff 视图、文件树、对话框、设置页，不重复造。
3. **单一执行层**：GUI、agent 工具、未来 TUI 都调用同一个 server 实现。
4. **可演进**：OpenCode GUI API 仍是 experimental，UI 与执行层通过 RPC 严格解耦。
5. **大仓库可用**：提交图分页 + 虚拟滚动，不因 `git log` 全量拉取而卡死。

### 非目标

- 不做 VSCode 插件，不复用其前端组件。
- 不做 Webview 内嵌第三方程式。
- 不替代 OpenCode 自带的 VCS provider（Git / Mercurial 探测）。
- 首期不做 submodule 管理。
- 首期不做 inline blame（列为可选）。
- 不做 TUI 面板（预留，不阻塞 GUI）。

---

## 3. 架构一览

```
┌────────────────── OpenCode Desktop 窗口 ──────────────────┐
│  OCView GUI（Solid，单个 CJS bundle）                     │
│   ├─ SCM 面板       复用 Changes / FileTree 契约          │
│   ├─ Graph 面板     自绘泳道（SVG，虚拟滚动）             │
│   ├─ 命令 / 菜单 / 标题栏 / 设置页                        │
│   └─ ctx.client.rpc(Git).*  ────────────────────┐         │
└─────────────────────────────────────────────────┼─────────┘
                                                  │ HTTP RPC
┌─────────────────────────────────────────────────▼─────────┐
│  OCView Server（Node）                                    │
│   ├─ git 执行层（spawn，唯一碰 git 的地方）               │
│   ├─ RPC 实现 + changed / progress 事件                   │
│   └─ tool / command 注册（让 agent 也会 git）             │
└───────────────────────────────────────────────────────────┘
```

核心不变量：

1. **git 只在 server 段执行**，UI 不直接 spawn 进程。
2. **UI 不持有真相**，所有状态来自 RPC 返回值或 app 契约。
3. **写操作后由 server 广播 `changed`**，UI 统一失效重拉。
4. **同一仓库的写操作串行**，避免 `index.lock` 冲突。

详见 [01-architecture](./01-architecture.md)。

---

## 4. 文档索引

| 文档                                          | 内容                                            |
| --------------------------------------------- | ----------------------------------------------- |
| [01-architecture](./01-architecture.md)       | 四段架构、职责边界、目录结构、生命周期          |
| [02-plugin-scaffold](./02-plugin-scaffold.md) | package.json、vite 构建、配置加载、调试         |
| [03-git-engine](./03-git-engine.md)           | spawn 封装、porcelain 解析、log、队列、平台差异 |
| [04-commit-graph](./04-commit-graph.md)       | 提交图数据结构、泳道算法、渲染与性能            |
| [05-rpc](./05-rpc.md)                         | RPC 契约、方法清单、错误模型、事件              |
| [06-desktop-ui](./06-desktop-ui.md)           | 面板、入口、交互映射、刷新模型                  |
| [07-feature-parity](./07-feature-parity.md)   | 与 VSCode Git / Git Graph 的功能对照            |
| [08-roadmap](./08-roadmap.md)                 | 里程碑、验收标准、估算                          |
| [09-risks](./09-risks.md)                     | 风险、约束、降级策略                            |
| [10-tech-stack](./10-tech-stack.md)           | 技术栈、精确版本、兼容矩阵、升级策略            |
| [11-naming](./11-naming.md)                   | 命名规范、git 词汇表、i18n/RPC 命名             |
| [12-code-standards](./12-code-standards.md)   | 模块边界、TypeScript、错误处理、测试、提交规范  |

---

## 5. 关键决策记录

| #   | 决策                                         | 理由                                                                 | 替代方案（未采用）                   |
| --- | -------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| D1  | git 执行放在 server part                     | GUI/TUI/agent 共用；远程 server 可用；权限与取消统一                 | GUI 直接 spawn（无法被 agent 复用）  |
| D2  | SCM 文件列表复用 `Changes` / `FileTree` 契约 | 变更标记、虚拟滚动、点击开 diff 全部免写，且与 app 一致              | 自绘文件树（重复实现且不一致）       |
| D3  | 提交图自绘                                   | Git Graph 的价值在布局与交互，OpenCode 无等价组件                    | 用文本 `git log --graph`（不可交互） |
| D4  | RPC 方法显式接收 `directory`                 | 窗口内可能有多个仓库/server；不依赖插件实例 location                 | 依赖 `ctx.location`（多根场景错误）  |
| D5  | 刷新事件驱动                                 | `filesystem.changed` / `vcs.branch.updated` + 写后主动 emit          | 定时轮询（浪费、延迟）               |
| D6  | 写操作按仓库串行                             | git 的 `index.lock` 不允许多写并发                                   | 全部并发（随机失败）                 |
| D7  | UI 用 `ctx.ui.*` 与 app 契约                 | 跟随主题、语言、无障碍，且打包体积小                                 | 自带组件库（风格割裂、体积大）       |
| D8  | 首期只做 Desktop GUI                         | GUI API 能承载交互式图；TUI 后置                                     | 先做 TUI（视觉受限，返工大）         |
| D9  | 版本精确锁定，不跟随 `latest`                | Solid 2 / Effect 4.2 与 OpenCode 运行时和 SDK 不兼容；漂移会静默破坏 | `^` 范围 + 定期升级（不可控）        |
| D10 | Biome 统一 lint + format                     | 一个工具、一份配置、快于 ESLint+Prettier                             | ESLint + Prettier（两套配置与插件）  |
| D11 | `erasableSyntaxOnly` + 禁 `enum`             | 避免转译期语义差异，兼容 OpenCode 直接执行 TS                        | 传统 `enum` / `namespace`            |

---

## 6. 术语

| 术语          | 含义                                                                 |
| ------------- | -------------------------------------------------------------------- |
| 泳道 / lane   | 提交图中的一列竖线，代表一条正在推进的分支线                         |
| 部分（part）  | 插件包的一个导出入口：`.`、`./tui`、`./gui-experimental`、`./rpc`    |
| app 契约      | `@opencode/plugin/gui/review`、`/file` 等由 Desktop 提供给插件的接口 |
| 工作区 / 仓库 | 一个 git 仓库根目录，对应 RPC 参数 `directory`                       |
| SCM           | Source Control Management，本项目中指源码管理面板                    |
