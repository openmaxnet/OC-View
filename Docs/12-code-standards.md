# 12 · 代码规范

本文约束「怎么写」。命名单独见 [11-naming](./11-naming.md)，版本见 [10-tech-stack](./10-tech-stack.md)。

---

## 1. 总则

1. **小步、可读、可测**：单个函数尽量 < 40 行，单个文件 < 300 行。
2. **边界清晰**：类型与校验在边界做，内部代码假设输入合法。
3. **显式优于隐式**：不依赖副作用、全局变量、隐式类型转换。
4. **失败要可解释**：错误带结构、带上下文、可恢复。
5. **不写「以后再说」的代码**：TODO 必须带 issue 编号与负责人。

---

## 2. 模块边界

```
src/git/**       纯执行层，可依赖 node:*，不得依赖 solid-js / src/gui/**
src/git/graph.ts 纯函数，不得依赖 node:*、DOM、solid-js
src/rpc.ts       只放契约定义，运行时只依赖 @opencode/plugin/rpc
src/index.ts     server 组装：RPC 实现、工具、事件桥
src/gui/**       只依赖 solid-js、@opencode/plugin/gui、app 契约
```

强制手段：

```js
// scripts/check-boundaries.mjs
// 1. src/gui/** 中出现 node: 或 child_process → 失败
// 2. src/git/** 中出现 solid-js 或 src/gui → 失败
// 3. src/git/graph.ts 中出现 node:/solid-js/DOM 全局 → 失败
// 4. src/rpc.ts 中出现 node:* → 失败
```

CI 必须执行 `pnpm boundaries`。

其他规则：

- 不通过相对路径跨层引用：GUI 不 `import "../../git/exec"`。
- 共享类型放 `.types.ts`，不把实现拖进另一层。
- 循环依赖零容忍。

---

## 3. TypeScript

### 3.1 类型

- `strict: true` 是底线，不局部关闭。
- 外部数据（RPC 输入、JSON、git 输出）先校验再断言。
- 优先 `satisfies`，避免 `as`：

```ts
const defaults = {
  pageSize: 200,
  confirm: true,
} satisfies Prefs;
```

- 不用非空断言 `!`（测试除外）。
- 不用 `@ts-ignore`；必须抑制时用 `@ts-expect-error` 并写原因。
- 导出函数显式标注返回类型；内部函数可推断。
- 公共类型用 `readonly` 修饰输入数组：

```ts
export function layoutGraph(commits: readonly Commit[]): GraphRow[];
```

### 3.2 类型设计

- 用可辨识联合代替布尔开关：

```ts
type DiffRequest =
  | { mode: "working"; path?: string }
  | { mode: "branch"; base: string; path?: string }
  | { mode: "committed"; sha: string; path?: string };
```

- 可选字段用 `?`，不要用 `T | undefined` 混用（`exactOptionalPropertyTypes` 已开启）。
- 不用 `interface` 表达联合；联合用 `type`。
- 不导出内部实现类型；需要时显式 `export type`。

---

## 4. 导入与模块

- 全部使用 ESM `import`，不用 `require`。
- 值导入与类型导入分开（`verbatimModuleSyntax`）：

```ts
import { spawn } from "node:child_process";
import type { GraphRow } from "./graph.types";
```

- 导入顺序由 Biome `organizeImports` 统一，不手工维护。
- 不使用 path alias，除非 tsconfig 与 Vite 同时配置并且 CI 校验通过。首期用相对路径。
- 副作用导入只允许出现在入口文件，并加注释说明。

---

## 5. 错误处理

### 5.1 分层

| 层         | 做法                                                          |
| ---------- | ------------------------------------------------------------- |
| git 执行层 | 抛 `GitError`，带 `code`、`stderr`、`exitCode`                |
| RPC 层     | 把预期错误映射成声明式 `context.error(...)`；非预期错误继续抛 |
| GUI        | 只处理结构化错误；展示 i18n 文案 + 可复制的 stderr            |

### 5.2 规则

- 不吞异常：`catch {}` 只能出现在「明确要忽略并记录」的位置，且必须写注释。
- 不把异常转成字符串再抛；保留 `cause`：

```ts
throw new GitError("network", stderr, exitCode, { cause: error });
```

- 用户可见文案由 GUI 生成，RPC 只传 code 和数据。
- 日志中不打印凭据、token、完整 URL 的 userinfo。
- 错误信息包含操作与目标：`fetch origin`、`checkout main`。

### 5.3 兜底

- GUI 根组件包一层错误边界，单个面板崩溃不影响其它面板。
- 事件处理器内的异常必须捕获，避免中断订阅循环。

---

## 6. 异步与取消

- 所有可取消操作接收 `AbortSignal`，并传给 `spawn`、`fetch`、RPC。
- 不写「发出去就不管」的 Promise。确实要后台执行时：

```ts
void run().catch(reportError);
```

并在同一行附近说明为什么不需要等待。

- 独立读取并行：

```ts
const [status, info] = await Promise.all([readStatus(dir), readInfo(dir)]);
```

- 写操作串行，且顺序有业务含义时不要 `Promise.all`。
- 禁止在渲染函数中发起请求；用 `createLatest` 或在事件处理器中调用。
- 超时必须显式：网络操作 60–120s，本地读 10s。

---

## 7. Solid / GUI

### 7.1 组件

- 组件用 `function` 声明，不用箭头函数（便于调试与泛型）。
- **不解构 props**：

```tsx
// 错
function Row({ session }: Props) { ... }

// 对
function Row(props: Props) {
  return <text>{props.session.directory}</text>
}
```

- 用时读取 `props.session` / `props.tab`，不要提前缓存对象。
- 组件内不做副作用；副作用放 `createKeyed` / 事件处理器 / `setup`。
- 列表用 `<For>`（对象数组）或 `<Index>`（原始值数组），不用 `map` 直接渲染。
- 条件渲染用 `<Show>`，避免 `&&` 造成 `0` 被渲染。

### 7.2 响应式

- 派生状态用 `createMemo`，不要用 `createEffect` 写回信号。
- 手势/滚动等高频值用 `createMemo` + 虚拟滚动，不每帧 setState。
- 订阅必须在 `createKeyed` 或 `onCleanup` 中释放：

```tsx
createKeyed(
  () => props.session.directory,
  (directory) => {
    const off = subscribe(directory);
    onCleanup(off);
  },
);
```

- `ctx.use(Changes)` 等 `Live` 访问器必须处理 `status !== "active"`。

### 7.3 交互

- 每个异步按钮都有 `busy` 与 `disabled`。
- 危险操作先 `ctx.dialogs.confirm({ danger: true })`。
- 所有图标按钮有 `label`，并包 `Tooltip`。
- 长任务用 `toast({ variant: "loading", persistent: true })`，结束后 `dismiss()`。
- 不抢焦点；需要聚焦时用 `composer.focus()` 等官方 API。

### 7.4 样式

- 优先 `ctx.ui.*`。
- 自定义类名 `ocview-` 前缀，BEM。
- 不硬编码颜色、字号、间距；用主题与相对单位。
- 不使用会泄漏到窗口的全局选择器。

---

## 8. RPC 实现

- 每个方法处理三件事：**校验 → 执行 → 广播**。
- 输入在边界校验；不要相信前端。
- 空结果返回 `{}`，不返回 `undefined`。
- 写方法成功后必须 `emit("changed")`，失败不广播。
- 并发写通过 `serialize(root, task)`。
- 长操作发送 `progress`，但不保证顺序。
- 实现函数与注册分离，便于单测：

```ts
// rpc.impl.ts
export function makeHandlers(deps: Deps): Handlers;

// index.ts
await ctx.rpc.register(Git, makeHandlers(deps));
```

- 不把 `ctx` 传进执行层；执行层只接收 `directory`、`signal` 等纯参数。

---

## 9. git 执行层

- `spawn` 参数数组，永不拼 shell。
- 路径参数前加 `--`。
- 统一 `-c core.quotepath=false -c color.ui=false`。
- 读操作 `GIT_OPTIONAL_LOCKS=0`。
- 输出统一 UTF-8 解码。
- 解析函数是纯函数：`parsePorcelainV2(text): RepoStatus`，可单测。
- 命令构造与解析分开，便于快照测试。
- 不缓存跨 `HEAD` 的结果；缓存 key 必须含 `HEAD`。

---

## 10. 日志

- 统一前缀 `[ocview]`，写 stderr，避免污染 stdout。
- 级别：`error`、`warn`、`info`、`debug`。
- `debug` 由插件 `options.debug` 控制，默认关闭。
- 不打印完整 diff、文件内容、凭据。
- 命令日志只记录子命令与耗时，不记录完整参数（可能含敏感路径）。
- GUI 不 `console.log`；开发调试用完删除。

---

## 11. 测试

### 11.1 分层

| 层                | 方式                                   | 要求                      |
| ----------------- | -------------------------------------- | ------------------------- |
| `graph.ts`        | 纯函数单测 + 快照                      | 覆盖第 7 节全部用例       |
| `parse-status.ts` | 输入文本 → 结构快照                    | 含 `-z`、rename、conflict |
| `git/ops`         | 临时 fixture 仓库                      | 真实 git，不 mock         |
| RPC               | 直接调用 handler + 临时仓库            | 断言返回与 `changed`      |
| GUI               | `@solidjs/testing-library` + happy-dom | 只测关键交互              |

### 11.2 规则

- 测试不访问网络。
- 时间注入，不依赖当前时间。
- 不断言绝对路径；用相对路径或归一化。
- 快照只比结构，不比格式细节。
- 每个 bug 修复先补一个失败用例。
- 覆盖率门槛见 [10-tech-stack](./10-tech-stack.md#7-vitestconfigts)：引擎 85%。

---

## 12. 格式化与静态检查

```bash
pnpm lint        # biome check .
pnpm lint:fix    # biome check --write .
pnpm typecheck
pnpm test
pnpm build
```

提交前必须全绿。CI 顺序：

```
boundaries → typecheck → lint → test → build → verify:package
```

规则：

- 不手工调整格式，交给 Biome。
- 不提交注释掉的代码。
- 不留 `console.log`、`debugger`。
- 文件末尾保留一个换行，行尾 LF。

---

## 13. 注释

- 注释解释 **why**，不解释 **what**。
- 导出的纯函数写 JSDoc：

```ts
/**
 * Assigns each commit to a lane and emits drawable segments.
 * Input must be in topological order; parents may be missing (shallow clone).
 */
export function layoutGraph(commits: readonly Commit[]): GraphRow[];
```

- 复杂分支前写一句原因，例如为什么这里要串行。
- 不写「TODO: 优化」；写成 `TODO(#123): ...`。
- 不保留大段注释掉的实现。

---

## 14. Git 提交与分支

### 14.1 提交信息

Conventional Commits：

```
<type>(<scope>): <subject>
```

类型：`feat`、`fix`、`refactor`、`perf`、`test`、`docs`、`build`、`chore`、`revert`。

scope：`git`、`graph`、`rpc`、`scm`、`ui`、`build`、`docs`、`deps`。

示例：

```
feat(graph): reuse freed lanes for orphan roots
fix(rpc): emit changed after discard
docs(naming): add git vocabulary table
build(deps): pin solid-js to 1.9.21
```

规则：

- subject 小写开头，不用句号，≤ 72 字符。
- 一次提交只做一件事。
- 破坏性变更在 body 写 `BREAKING CHANGE:`。

### 14.2 分支

```
feat/graph-pagination
fix/lock-retry
docs/code-standards
```

---

## 15. 审查清单

代码：

- [ ] 没有新增 `any`、`!`、`@ts-ignore`。
- [ ] 没有跨层 import，`pnpm boundaries` 通过。
- [ ] 异步操作都有取消或错误处理。
- [ ] 写操作后广播了 `changed`。
- [ ] 用户可见文本走 i18n。
- [ ] 危险操作有确认。
- [ ] 新概念已加入 [11-naming](./11-naming.md) 的词汇表。

行为：

- [ ] 多仓库切换数据不串。
- [ ] 深/浅色、中/英文都检查过。
- [ ] 窄屏可用。
- [ ] 失败路径有可读提示。

交付：

- [ ] `pnpm check` 通过。
- [ ] 新增/修改的纯函数有测试。
- [ ] CHANGELOG/changeset 已加。
- [ ] UI 变更附截图或录屏。
