# 06 · Desktop UI

本文描述 OpenCode Desktop 中的界面结构、注册方式与交互映射。所有 API 以 `@opencode/plugin/gui` 的 experimental 契约为准。

---

## 1. 组件树

```
窗口
├─ 侧栏（side region）
│  ├─ Panel: scm        「源代码管理」
│  │  ├─ BranchHeader   分支 + ahead/behind + fetch/pull/push
│  │  ├─ ChangesList    Staged / Changes / Untracked / Conflicts
│  │  └─ CommitBox      消息输入 + 提交 / 提交并推送 / amend
│  └─ Panel: graph      「提交图」
│     ├─ GraphToolbar   搜索 / 过滤 / 刷新 / 分页
│     ├─ GraphView      虚拟滚动 + 泳道 SVG
│     └─ CommitDetail   Dialog 或同面板下半区
├─ 标题栏
│  └─ TitlebarItem      分支名 + 同步状态
├─ 项目菜单（session.location.menu）
│  └─ MenuSub: Git      切换分支 / fetch / pull / push / stash
├─ 命令面板
│  ├─ ocview.openScm
│  ├─ ocview.openGraph
│  ├─ ocview.commit
│  ├─ ocview.sync
│  └─ ...
└─ 设置页
   └─ SettingsPage: OCView
```

---

## 2. 注册入口

### 2.1 面板

```tsx
// src/gui/window.tsx
import { Panel, type PanelTab } from "@opencode/plugin/gui";

const scmTab: PanelTab = {
  id: "scm",
  get title() {
    return ctx.t("panel.scm");
  },
  closable: "compact",
  fallback: true,
};

ctx.add(Panel, {
  id: "scm",
  region: "side",
  width: 320,
  mobile: {
    get title() {
      return ctx.t("panel.scm");
    },
    order: 40,
    kind: "menu",
    icon: "git-branch",
  },
  list: (input) => (input.open.includes("scm") ? [scmTab] : []),
  render: (props) => <ScmPanel session={props.session} screen={props.screen} tab={props.tab} />,
});
```

要点：

- `list(input)` 的 `input.open` 是**本插件**已存储在 session 中的 tab id。返回空数组表示不显示。
- `render` 只在挂载时执行一次；**不要解构 `session` / `tab`**，它们是响应式 getter，切换 session 时会原地更新。
- `fallback: true` 让被恢复但丢失选择时能自动选中。
- `width` 只作用于侧栏显示该面板 tab 时；用户拖动后会记住。
- `mobile` 是窄屏视图，务必提供，否则手机上无处进入。

### 2.2 Launcher

```ts
ctx.add(MenuItem, (): MenuItem => {
  const session = ctx.sessions.current();
  const opened = !!session && ctx.layout.state(`${ctx.id}:scm`, session) !== "closed";

  return {
    menu: "session.panel",
    id: "open-scm",
    title: ctx.t("menu.openScm"),
    icon: "git-branch",
    keybind: `${ctx.id}.openScm`,
    opened,
    run: () => {
      if (session) ctx.layout.open(`${ctx.id}:scm`, session, { background: true });
    },
  };
});
```

侧栏为空时，host 会展示 launcher 列表，用户可直接点开。

### 2.3 命令与快捷键

```ts
ctx.add(
  Command,
  (): Command => ({
    id: "openGraph",
    title: ctx.t("command.openGraph"),
    keywords: "git graph history log",
    group: ctx.t("group.git"),
    section: "navigation",
    bind: "mod+shift+g",
    enabled: !!ctx.sessions.current(),
    run: () => {
      const session = ctx.sessions.current();
      if (session) ctx.layout.open(`${ctx.id}:graph`, session, { background: true });
    },
  }),
);
```

发布后的命令 id 是 `<plugin id>.<command id>`，例如 `ocview.openGraph`。

建议快捷键：

| 命令       | 默认键                | 说明                      |
| ---------- | --------------------- | ------------------------- |
| 打开 SCM   | `mod+shift+g`         | 与 VSCode 一致            |
| 打开提交图 | `mod+shift+h`         | 避免与 app 冲突，用户可改 |
| 提交       | `mod+enter`（面板内） | 面板自己的键位            |
| 同步       | `mod+shift+s`         | fetch + pull + push 组合  |
| 刷新       | `mod+r`               | 仅当面板聚焦              |

**不要**绑 `mod+k`、`mod+p` 等已被命令面板占用的组合。

### 2.4 标题栏

```ts
ctx.add(TitlebarItem, (): TitlebarItem | undefined => {
  const info = branchInfo();
  if (!info) return undefined;

  return {
    id: "branch",
    label: info.branch ?? ctx.t("detached"),
    icon: "git-branch",
    busy: syncing(),
    title: ctx.t("titlebar.branch", { ahead: info.ahead, behind: info.behind }),
    run: () => openGraph(),
  };
});
```

### 2.5 项目菜单

```tsx
ctx.add(Slot, {
  at: "session.location.menu",
  render: (input) => (
    <ctx.ui.MenuSub label={ctx.t("menu.git")} icon="git-branch">
      <ctx.ui.MenuItem label={ctx.t("menu.checkout")} onSelect={() => pickBranch(input.session)} />
      <ctx.ui.MenuItem label={ctx.t("menu.fetch")} onSelect={() => run("fetch", input.session)} />
      <ctx.ui.MenuItem label={ctx.t("menu.pull")} onSelect={() => run("pull", input.session)} />
      <ctx.ui.MenuItem label={ctx.t("menu.push")} onSelect={() => run("push", input.session)} />
      <ctx.ui.MenuSeparator />
      <ctx.ui.MenuItem label={ctx.t("menu.stash")} onSelect={() => run("stash", input.session)} />
    </ctx.ui.MenuSub>
  ),
});
```

只在该 slot 的 `shown` 为 true 时才订阅数据，避免常驻开销。

---

## 3. SCM 面板

### 3.1 复用 app 契约

```tsx
import { Changes } from "@opencode/plugin/gui/review";
import { FileTree } from "@opencode/plugin/gui/file";
```

- `Changes.details(session)`：该 session 目录的未提交变更（不看 review 模式）。
- `Changes.kinds(session)`：文件 → `add | del | mix`，直接喂给 `FileTree.List`。
- `Changes.focus(session, path)`：在 app 的 diff 视图里打开该文件。**不要自己写 diff 渲染**。
- `Changes.watch(screen, "details")`：保持变更加载；配合 `createKeyed` 清理。

```tsx
const changes = ctx.use(Changes);
const tree = ctx.use(FileTree);

const files = () => {
  const live = changes();
  return live.status === "active" ? (live.value.details(props.session) ?? []) : [];
};

createKeyed(
  () => props.session.directory,
  () =>
    onCleanup(
      changes().status === "active" ? changes().value.watch(props.screen, "details") : () => {},
    ),
);
```

### 3.2 分组

`Changes.details()` 给的是扁平文件列表；Staged / Changes 的分组来自自己解析的 `status`：

```tsx
const groups = () => {
  const s = status();
  return [
    { key: "conflict", files: s.files.filter((f) => f.kind === "conflict") },
    { key: "staged", files: s.files.filter((f) => f.staged) },
    { key: "changes", files: s.files.filter((f) => f.unstaged) },
    { key: "untracked", files: s.files.filter((f) => f.kind === "untracked") },
  ].filter((g) => g.files.length > 0);
};
```

每个分组头提供「全部 stage / unstage / discard」按钮；每个文件行提供同样的单文件操作与「打开 diff」。

### 3.3 行操作

| 操作      | 触发              | 调用                                                            |
| --------- | ----------------- | --------------------------------------------------------------- |
| 打开 diff | 点击文件名        | `changes.focus(session, path)`                                  |
| Stage     | 行尾 `+`          | `rpc.stage({ directory, paths: [path] })`                       |
| Unstage   | 行尾 `−`          | `rpc.unstage(...)`                                              |
| Discard   | 行尾垃圾桶        | `confirm({ danger: true })` 后 `rpc.discard(...)`               |
| 打开文件  | 双击 / 上下文菜单 | `ctx.screen.current()?.file.sync(path)` 或 `ctx.desktop.reveal` |

按钮用 `ctx.ui.IconButton` 并给 `label`，外面包 `ctx.ui.Tooltip`。

### 3.4 提交框

```tsx
const [message, setMessage] = createSignal("")

<ctx.ui.TextInput
  label={ctx.t("commit.message")}
  value={message()}
  onInput={setMessage}
/>
<ctx.ui.Button
  variant="contrast"
  disabled={!message().trim() || committing()}
  busy={committing()}
  onClick={() => commit()}
>
  {ctx.t("commit.submit")}
</ctx.ui.Button>
```

- 提交消息为空时禁用。
- `amend` 打开时预填上一条消息。
- 提交成功后清空输入并保持焦点。
- 提交失败（hook 拒绝）保留消息，toast 显示 stderr 摘要。

### 3.5 空状态

| 状态        | 展示                                    |
| ----------- | --------------------------------------- |
| 非 git 目录 | 「初始化仓库」按钮（确认后 `git init`） |
| 无变更      | 简洁空状态，不显示提交框的禁用态        |
| 加载中      | `ctx.ui.Loader`                         |
| server 离线 | 顶部条 + 重试按钮                       |

---

## 4. 提交图面板

### 4.1 数据获取

```tsx
const refresh = createSignal(0);

const page = createLatest(
  () => `${props.session.directory}#${refresh()}`,
  (_key, signal) =>
    ctx.client.rpc(Git).log({
      directory: props.session.directory,
      skip: 0,
      limit: prefs.graphPageSize,
    }),
);
```

`createLatest` 会中止过期请求，天然处理快速切换 session。

收到 `changed` 事件时 `setRefresh(n => n + 1)`。

### 4.2 工具栏

- 搜索：按 subject / author / sha 客户端过滤已加载行；跨页搜索走 RPC `log({ query })`。
- 过滤：当前分支 / 全部分支 / 指定分支 / 作者 / 路径 / 时间范围。
- 刷新按钮。
- 「加载更多」或滚动到底自动加载。

### 4.3 行渲染

见 [04-commit-graph](./04-commit-graph.md#5-渲染)。关键约束：

- 固定行高，虚拟滚动。
- 每行 SVG 只包含本行线段，不画跨行路径。
- refs 用胶囊，点击可切换/查看。
- 行 hover 显示完整 subject、作者、时间。
- 右键菜单复用 `ctx.ui.Menu` 或 `ctx.dialogs.open` + `ui.Dialog`。

### 4.4 提交详情

两种形态，按宽度选择：

- 宽屏：面板内下半区（列表 + 详情并排）。
- 窄屏：`ctx.dialogs.open` 全屏 Dialog。

内容：

- sha（可复制）、作者、时间、parents。
- refs。
- 变更文件列表 + 每文件 diff（走 `rpc.diff({ mode: "committed", sha, path })`，用 `ctx.ui.Code` 展示）。
- 操作：checkout、创建分支、cherry-pick、revert、复制 sha。

---

## 5. 状态与刷新

```ts
// 统一失效入口
const [version, setVersion] = createSignal(0);

createKeyed(
  () => session().server.data,
  (data) => onCleanup(data.on("...", () => setVersion((v) => v + 1))),
);

const git = ctx.client.rpc(Git);
const off = git.events.on("changed", (e) => {
  if (e.data.directory === directory()) setVersion((v) => v + 1);
});
```

规则：

- **不要**在 `setup` 里拉数据。
- **不要**每个组件各自开事件订阅；在面板根部订阅一次，向下传。
- 缓存 key 必须包含 `directory`，否则多仓库串数据。
- 视图级缓存用 `createLatest`；持久偏好用 `ctx.storage.store`。

```ts
const filters = ctx.storage.store("filters", {
  schema: Schema.Struct({
    branch: Schema.NullOr(Schema.String),
    author: Schema.NullOr(Schema.String),
  }),
  initial: { branch: null, author: null },
  scope: { server: session.server.id, directory: session.directory },
});
```

---

## 6. 设置页

```tsx
ctx.add(SettingsPage, {
  id: "ocview",
  icon: "git-branch",
  get title() {
    return ctx.t("settings.title");
  },
  get entries() {
    return [
      { id: "page-size", title: ctx.t("settings.pageSize") },
      { id: "confirm", title: ctx.t("settings.confirm") },
    ];
  },
  render: () => <OcViewSettings />,
});
```

内容：

| 设置             | 类型                             | 默认    |
| ---------------- | -------------------------------- | ------- |
| 提交图每页条数   | Select：100 / 200 / 500          | 200     |
| 危险操作二次确认 | Switch                           | 开      |
| pull 默认策略    | Select：ff-only / rebase / merge | ff-only |
| 推送默认 remote  | Select                           | origin  |
| diff 上下文行数  | Select：3 / 5 / 10               | 3       |
| 图配色           | Select：默认 / 色盲友好          | 默认    |

用 `ui.SettingsLayout / SettingsSection / SettingsRow`，保证与 app 的设置页一致。

---

## 7. 国际化、图标与主题

### 7.1 i18n

```ts
i18n: {
  en: { "panel.scm": "Source Control" },
  zh: { "panel.scm": "源代码管理" },
}
```

- 每个 locale 内联写出；缺失键回退英文。
- 带数量的文案用 `ctx.plural(key, count)`。
- 标签放在 `ctx.add` 的工厂函数里读 `ctx.t`，否则切换语言不会更新。

### 7.2 图标

- 优先用 app 自带图标名（`git-branch`、`folder`、`refresh`、`cloud-upload` 等）。
- 需要品牌/特殊图形时在 `icons` 声明 SVG：

```ts
import logo from "./icons/logo.svg?raw";
export const definition = Plugin.define({ icons: { logo } });
```

- 16px 网格、`currentColor`、`viewBox` 必须存在。
- 通过 `ctx.icons.logo` 使用，不要手写字符串。

### 7.3 主题

- 文本/背景用 `ctx.ui.*` 组件，自动跟随主题。
- 自绘图的颜色读 `ctx.appearance.mode()`，用 `createMemo` 生成色板。
- 等宽文本用 `ctx.appearance.font("mono")`。

---

## 8. 键盘与无障碍

- 面板根容器可聚焦，支持 `j/k` 或方向键移动、`Enter` 打开、`Space` 暂存、`Delete` 丢弃。
- 图行用 `role="listitem"` / `aria-selected`；节点有可读标签（sha 前 7 位 + subject）。
- 所有图标按钮必须有 `label`。
- 对话框焦点由 app 管理，不要手动抢焦点。
- 不要绑定全局单键（如 `g`），避免与输入框冲突；用 `mod+` 组合或面板内 `scope`。

---

## 9. 冒烟清单

- [ ] 两个仓库的 session 来回切换，数据不串。
- [ ] 关闭侧栏再打开，tab 状态恢复。
- [ ] 窄屏（< 768px）能通过 mobile view 进入。
- [ ] 切换深色/浅色，图配色跟随。
- [ ] 切换中英文，所有标签更新。
- [ ] server 重启后，面板自动重连。
- [ ] 无 git 仓库时显示初始化入口，不报错。
- [ ] 1000+ 提交滚动不卡顿。
- [ ] 提交失败（pre-commit hook）时消息保留。
- [ ] 冲突状态下分组与操作正确。
