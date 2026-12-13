# 11 · 命名规范

命名的目标：**同一个概念在全项目只有一个名字**。读代码时不需要猜测 `dir` 和 `directory` 是不是一回事。

---

## 1. 总则

1. 用英文命名，不用拼音。
2. 业务概念沿用 git 的官方拼写（`sha`、`ref`、`upstream`、`worktree`），不另造词。
3. 名字表达「是什么」或「做什么」，不表达「怎么实现」。
4. 不用无意义缩写，公认缩写除外（`sha`、`id`、`url`、`api`、`i18n`）。
5. 同一概念只允许一个词，同义词表见第 8 节。
6. 长度服从可读性：局部变量可以短，导出的 API 必须完整。

---

## 2. 包与标识

| 对象             | 规则                                        | 示例               |
| ---------------- | ------------------------------------------- | ------------------ |
| npm 包名         | `opencode-<name>`，全小写                   | `opencode-ocview`  |
| 插件 id          | 短、小写、无命名空间                        | `ocview`           |
| RPC id           | `<plugin>.<domain>`                         | `ocview.git`       |
| 命令 id          | `<plugin>.<command>`（host 自动加前缀）     | `ocview.openGraph` |
| 面板 key         | `<plugin>:<tab>`（host 自动拼）             | `ocview:scm`       |
| 存储键（声明）   | lowerCamel                                  | `prefs`、`filters` |
| 存储键（运行时） | lowerCamel，host 自动加 `plugin.<id>.` 前缀 | `graphFilters`     |

---

## 3. 文件与目录

| 对象           | 规则                           | 示例                                 |
| -------------- | ------------------------------ | ------------------------------------ |
| 目录           | kebab-case，按领域/功能        | `git/`、`gui/`、`scm/`、`graph/`     |
| 普通 TS 文件   | kebab-case                     | `git-engine.ts`、`repo-root.ts`      |
| Solid 组件文件 | PascalCase，`.tsx`             | `ScmPanel.tsx`、`GraphRow.tsx`       |
| 纯函数模块     | kebab-case，动词或名词         | `layout-graph.ts`、`parse-status.ts` |
| Node 专属模块  | `.node.ts` 后缀                | `exec.node.ts`                       |
| 共享纯类型     | `.types.ts` 后缀               | `graph.types.ts`                     |
| 测试           | 与被测文件同名 + `.test.ts(x)` | `layout-graph.test.ts`               |
| 测试 fixture   | `test/fixtures/<scenario>/`    | `test/fixtures/merge-conflict/`      |
| 脚本           | kebab-case                     | `check-boundaries.mjs`               |

规则：

- 一个文件只放一个主要导出（类型集合文件除外）。
- 文件名不用复数（`graph.ts` 而不是 `graphs.ts`），集合由导出名表达。
- 不要在文件名里重复目录名：`graph/layout.ts` 优于 `graph/graph-layout.ts`。

---

## 4. 类型

| 对象         | 规则                    | 示例                                       |
| ------------ | ----------------------- | ------------------------------------------ |
| 类型 / 接口  | PascalCase，名词        | `FileStatus`、`GraphRow`、`RepoInfo`       |
| 联合类型     | PascalCase，语义名      | `ChangeKind`、`PullMode`                   |
| 类型参数     | `T`；多个时描述性       | `T`、`TInput`、`TOutput`、`TKey`、`TValue` |
| 函数类型     | PascalCase + 角色       | `StageHandler`、`DiffLoader`               |
| 常量联合成员 | lowerCamel 字符串字面量 | `"working" \| "branch" \| "committed"`     |

禁止：

- `IUser`、`TConfig`、`StatusType` 这类前后缀。
- 用 `enum`。统一用字符串联合 + `as const` 映射：

```ts
export type ChangeKind = "add" | "del" | "mix";

export const CHANGE_KIND = {
  add: "add",
  del: "del",
  mix: "mix",
} as const satisfies Record<ChangeKind, ChangeKind>;
```

- 用 `any` 表示「暂时不知道」。用 `unknown` + 类型守卫。
- 用 `Object`、`Function`、`{}` 作为类型。

---

## 5. 变量、函数、常量

| 对象            | 规则                                 | 示例                                          |
| --------------- | ------------------------------------ | --------------------------------------------- |
| 变量 / 参数     | lowerCamel                           | `directory`、`fileStatus`                     |
| 布尔值          | `is` / `has` / `can` / `should` 前缀 | `isStaged`、`hasUpstream`、`canPush`          |
| 函数            | lowerCamel，动词开头                 | `readStatus`、`parsePorcelain`、`layoutGraph` |
| 异步函数        | 不加 `Async` 后缀                    | `fetchAll`，不是 `fetchAllAsync`              |
| 事件处理 prop   | `on` + 事件                          | `onClick`、`onStage`                          |
| 内部处理函数    | `handle` + 事件                      | `handleStage`、`handleCommit`                 |
| 判断函数        | `is` / `has` / `can` 前缀            | `isDetached()`、`canFastForward()`            |
| 模块级标量常量  | `SCREAMING_SNAKE_CASE`               | `MAX_PAGE_SIZE`、`ROW_HEIGHT`                 |
| 模块级对象/映射 | lowerCamel 或 SCREAMING，全项目统一  | `DEFAULT_OPTIONS`、`STATUS_GROUP`             |
| 只读数组/映射   | 名字用复数或 `_MAP` 后缀             | `DEFAULT_REMOTES`、`KIND_LABEL`               |

细则：

- 不要用 `data`、`info`、`item` 作为导出 API 的名字；局部短生命周期可以。
- 数组用复数：`files`、`segments`、`parents`。
- 索引用 `index`，不用 `idx`；循环变量 `i` 仅限一层短循环。
- 回调参数避免单字母，除非是 `map((x) => ...)` 这类显然的变换。

---

## 6. Git 领域词汇

这些词直接对应 git 的概念，**不要翻译、不要改写**：

| 词                    | 含义                      | 不要写成                                          |
| --------------------- | ------------------------- | ------------------------------------------------- |
| `sha`                 | 提交对象哈希              | `hash`、`commitId`、`oid`（除 API 字段 `oid` 外） |
| `ref`                 | 任意引用（分支/标签/sha） | `branchOrSha`、`target`                           |
| `branch`              | 分支                      | `br`                                              |
| `upstream`            | 上游跟踪分支              | `tracking`、`remoteBranch`                        |
| `ahead` / `behind`    | 领先/落后提交数           | `pushCount` / `pullCount`                         |
| `worktree`            | 工作树                    | `workingDir`、`checkoutDir`                       |
| `directory`           | 仓库目录（输入参数）      | `dir`、`repoPath`、`root`（见下）                 |
| `root`                | 解析后的仓库根（输出）    | `toplevel`（命令名除外）                          |
| `staged` / `unstaged` | 已暂存 / 未暂存           | `added` / `modified`（那是 kind）                 |
| `index`               | 暂存区                    | `stage`（stage 是动作）                           |
| `stash`               | 贮藏                      | `shelf`、`save`                                   |
| `detached`            | 分离 HEAD 状态            | `noBranch`                                        |
| `subject`             | 提交标题                  | `title`、`message`（message 是完整消息）          |

`directory` 与 `root` 的区别：

- **`directory`**：调用方给的路径，可能是子目录，也可能是仓库根。
- **`root`**：`git rev-parse --show-toplevel` 归一化后的绝对路径。

RPC 输入一律叫 `directory`，输出里的仓库根叫 `root`。

---

## 7. RPC 与方法命名

### 7.1 方法

- lowerCamel，动词或动宾结构：`status`、`stage`、`unstage`、`commitChanges`、`createBranch`。
- 不改写 git 动作名：`cherryPick`、`rebase`、`revert`、`reset`。
- 组合动作显式表达：`stageAll`、`unstageAll`、`stashPop`、`forceWithLease`。
- 查询与命令分开：读用名词（`log`、`branches`），写用动词（`checkout`、`push`）。

### 7.2 输入字段

统一 lowerCamel，使用固定词汇：

```ts
type StageInput = {
  directory: string;
  paths: string[];
};

type CommitInput = {
  directory: string;
  message: string;
  amend?: boolean;
  signoff?: boolean;
};

type PushInput = {
  directory: string;
  remote?: string;
  branch?: string;
  setUpstream?: boolean;
  forceWithLease?: boolean;
};
```

禁用：`dir`、`msg`、`br`、`opts`、`cfg`。

### 7.3 事件

用**过去式**，表示已经发生：

```ts
changed;
progress;
```

不要用 `change`、`onChanged`、`update`。

### 7.4 错误键

声明式错误键用 **snake_case**（与 RPC 生态一致）：

```ts
errors: {
  not_a_repo: {},
  lock_conflict: {},
  auth_required: {},
  no_upstream: {},
}
```

---

## 8. 同义词黑名单

| 统一使用    | 禁止出现                                                 |
| ----------- | -------------------------------------------------------- |
| `directory` | `dir`、`folder`、`path`（`path` 仅指文件路径）           |
| `root`      | `toplevel`、`repoRoot`                                   |
| `sha`       | `hash`、`commitId`、`revision`                           |
| `ref`       | `target`、`pointer`                                      |
| `message`   | `msg`、`text`（提交语境）                                |
| `status`    | `state`（UI 状态才用 `state`）                           |
| `options`   | `opts`、`config`（`config` 指 OpenCode 配置）            |
| `error`     | `err`、`exception`                                       |
| `index`     | `idx`                                                    |
| `segments`  | `lines`、`edges`（除非确实是图论边）                     |
| `remove`    | `delete`（git 命令名除外：`deleteBranch` 保持 git 语义） |

---

## 9. i18n 键

格式：`<区域>.<组件或语义>.<键>`，全小写，段内 lowerCamel。

```
panel.scm                     panel.graph
menu.openScm                  menu.openGraph
commit.message                commit.submit
commit.amend
graph.filter.branch           graph.filter.author
graph.context.checkout        graph.context.copySha
error.authRequired            error.lockConflict
settings.pageSize             settings.confirmDestructive
```

规则：

- 键一旦发布**不复用、不改名**；删除时保留一个版本。
- 不要在键里写英文句子。
- 所有用户可见文本必须走 `ctx.t` / `ctx.plural`，JSX 里不出现裸字符串。
- 英文必须完整；其他语言缺失时回退英文。

---

## 10. CSS 与样式

优先使用 `ctx.ui.*` 组件与主题变量，不写选择器。

需要自定义时：

- 类名前缀 `ocview-`，避免污染窗口全局样式。
- BEM 风格：`ocview-graph__row`、`ocview-graph__row--active`。
- 不用元素选择器（`div > span`）和全局标签样式。
- 颜色只来自主题（`ctx.appearance`、`ctx.ui`），不硬编码十六进制。
- 动效尊重 reduced motion，由 host 处理时不要覆盖。

---

## 11. 测试命名

```ts
describe("layoutGraph", () => {
  it("keeps a linear history in one lane", () => {});
  it("reuses a freed lane for the next root", () => {});
  it("marks an open end when the parent is outside the page", () => {});
});
```

- `describe` 用被测函数/组件名。
- `it` 用第三人称陈述句，描述行为而非实现。
- fixture 目录用场景名：`linear`、`merge-simple`、`octopus`、`multiple-roots`。

---

## 12. 命名审查清单

- [ ] 新出现的名词能在第 6、8 节找到依据。
- [ ] 没有新增同义词。
- [ ] 布尔值可读成句子（`if (hasUpstream)`）。
- [ ] 导出的类型名不带前后缀。
- [ ] 没有 `enum`、`any`、`dir`、`msg`。
- [ ] i18n 键符合层级且未复用。
- [ ] 文件名与导出主概念一致。
- [ ] RPC 方法/字段与既有词汇表一致。
