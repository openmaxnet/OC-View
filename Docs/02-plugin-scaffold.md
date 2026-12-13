# 02 · 工程骨架与构建

## 1. package.json

```json
{
  "name": "opencode-ocview",
  "version": "0.1.0",
  "description": "Git source control and commit graph for OpenCode Desktop",
  "type": "module",
  "packageManager": "pnpm@12.29.0",
  "engines": { "node": ">=22.12" },
  "exports": {
    ".": "./src/index.ts",
    "./rpc": "./src/rpc.ts",
    "./gui-experimental": "./dist/gui-experimental.cjs"
  },
  "files": ["src", "dist"],
  "dependencies": {
    "@opencode/plugin": "2.5.1",
    "effect": "4.1.0"
  },
  "peerDependencies": {
    "solid-js": ">=1.9.0 <2"
  },
  "devDependencies": {
    "@biomejs/biome": "2.6.10",
    "@types/node": "26.6.12",
    "@vitest/coverage-v8": "5.1.2",
    "solid-js": "1.9.21",
    "typescript": "7.0.2",
    "vite": "8.4.2",
    "vite-plugin-solid": "2.11.17",
    "vitest": "5.1.2"
  }
}
```

要点：

- `./gui-experimental` **必须指向 `.cjs` 或 `.js`**，其他扩展名会被忽略。
- `solid-js` 用 **1.9.21**（`v1-latest`），**不要用 2.x**：`vite-plugin-solid@2` 与 OpenCode 运行时都是 1.x。
- `effect` 锁 **4.1.0**，与 `@opencode/plugin@2.5.1` 的依赖一致。
- `solid-js` 放 devDependency 并声明 peer；运行时由 app 提供，打包时 external。
- `@opencode/plugin` 放 dependencies，但 GUI bundle 不打包它（白名单 external）。
- 若未来加 TUI，再加 `"./tui": "./src/tui.tsx"`。
- 精确版本的依据与兼容矩阵见 [10-tech-stack](./10-tech-stack.md)。

---

## 2. vite.config.ts

```ts
import { defineConfig } from "vite";
import { gui } from "@opencode/plugin/gui/vite";

export default defineConfig({
  plugins: [
    gui({
      entry: "src/gui.tsx",
      outFile: "dist/gui-experimental.cjs",
    }),
  ],
});
```

preset 的行为：

- 用 `vite-plugin-solid` 编译 JSX。
- 产出**单个 CommonJS** 文件，内联所有动态 `import()`。
- external：`electron`、Node 内置、`effect`、`solid-js`、`@opencode/*`。
- 打包其他所有依赖。
- 遇到未在白名单中的 `effect/*`、`solid-js/*`、`@opencode/*` 直接构建失败。

失败示例：

```text
effect/Schema is not a module the OpenCode app provides to plugin GUIs: effect, @opencode/plugin/gui, …
```

解决：从共享入口导入，例如 `import { Schema } from "effect"`，不要 `import { Schema } from "effect/Schema"`。

---

## 3. tsconfig

拆成三份，用 `include` 强制「server 不碰 DOM、GUI 不碰 Node」。完整内容见
[10-tech-stack §5](./10-tech-stack.md#5-tsconfig)。

- `tsconfig.base.json`：严格模式、`verbatimModuleSyntax`、`erasableSyntaxOnly`
- `tsconfig.server.json`：`lib: ["ES2023"]`、`types: ["node"]`
- `tsconfig.gui.json`：`lib: [..., "DOM"]`、`jsx: "preserve"`、`types: ["vite/client"]`

`types: ["vite/client"]` 是 SVG `?raw` 导入类型检查所需。

---

## 4. 配置加载

### 4.1 开发期（本地目录）

本地插件目录必须满足其一：

- 有 `package.json` 的 `name` + `exports`（推荐，按 exports 解析各部分）；
- 或根目录存在 `server` / `index`、`tui`、`gui-experimental.cjs` 等约定文件名。

全局配置（**GUI 必须在这里**）：

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["C:/Users/wen/dev/ocview"]
}
```

Windows 路径用正斜杠或转义反斜杠。相对路径以配置文件所在目录为基准。

### 4.2 项目级插件

`.opencode/plugins/<dir>/` 会被自动发现，但 **Desktop 的 GUI 是否加载取决于 server 是否加载了该插件**。若 GUI 不出现，先把同一目录显式写进全局 `plugins` 再排查。

### 4.3 发布后

```bash
opencode plugin add opencode-ocview
opencode plugin list
opencode plugin check
opencode plugin update opencode-ocview
opencode plugin remove opencode-ocview
```

发布包必须是构建好的：`dist/gui-experimental.cjs` 已生成并包含在 `files` 中。

---

## 5. 开发循环

```bash
pnpm install
pnpm dev            # vite build --watch
```

- 每次重建会重载所有窗口与 main 进程中的 GUI。
- **server part 不会重启**：改了 `src/index.ts` 需要 `opencode service restart` 或让配置 watcher 触发重载。
- 改 `opencode.jsonc` 中的 `options` 会重载插件。
- 配置变更本身是热加载的，不需要重启 OpenCode。

调试位置：

| 现象           | 查看                                                        |
| -------------- | ----------------------------------------------------------- |
| server 报错    | `~/.local/share/opencode/log/opencode.log`（`role=server`） |
| GUI 未加载     | Desktop → Settings → Extensions → Plugins                   |
| GUI 运行时错误 | 该插件的行内状态 / 重新加载按钮                             |
| RPC 失败       | server 日志 + 面板错误提示                                  |

> 注意：插件 id 若落在 `opencode` 命名空间、与内置插件 id 相同或互为嵌套，GUI 会被静默拒绝加载。

---

## 6. 入口文件

### 6.1 server

```ts
// src/index.ts
import { Plugin } from "@opencode/plugin";
import { Git } from "./rpc";
import { registerRpc } from "./rpc.impl";
import { registerTools } from "./tools";

export default Plugin.define({
  id: "ocview",
  async setup(ctx) {
    const rpc = await registerRpc(ctx, Git);
    const disposers = [await registerTools(ctx, rpc)];

    const abort = new AbortController();
    void eventBridge(ctx, rpc, abort.signal);

    return () => {
      abort.abort();
      for (const dispose of disposers) void dispose();
    };
  },
});
```

### 6.2 GUI

```tsx
// src/gui.tsx
import { Plugin } from "@opencode/plugin/gui";
import { definition } from "./gui/definition";
import { setup } from "./gui/window";

export default Plugin.define({ ...definition, setup });
```

```ts
// src/gui/definition.ts
import { Schema } from "effect";
import { Plugin, Store } from "@opencode/plugin/gui";

export const definition = Plugin.define({
  i18n: {
    en: { "panel.scm": "Source Control", "panel.graph": "Git Graph" },
    zh: { "panel.scm": "源代码管理", "panel.graph": "提交图" },
  },
  stores: {
    prefs: Store.global(
      Schema.Struct({
        graphPageSize: Schema.Number,
        confirmDestructive: Schema.Boolean,
      }),
      { graphPageSize: 200, confirmDestructive: true },
    ),
  },
});
```

---

## 7. 构建产物检查

发布前必须验证：

```bash
pnpm build
test -f dist/gui-experimental.cjs
grep -c "require(\"node:" dist/gui-experimental.cjs   # 期望 0
grep -c "child_process" dist/gui-experimental.cjs     # 期望 0
```

- [ ] 产物是单文件，无额外 chunk。
- [ ] 无 Node 内置模块引用。
- [ ] 无 `@opencode/ui` 引用。
- [ ] 包体合理（首期目标 < 300 KB）。

---

## 8. 版本与兼容

- `@opencode/plugin` **精确锁定**（当前 `2.5.1`），并随目标 OpenCode 版本成对升级；不要用 `latest` 漂移。
- `solid-js` 锁定 `1.9.21`；`effect` 锁定 `4.1.0`。理由与兼容矩阵见 [10-tech-stack](./10-tech-stack.md)。
- GUI API 标记 experimental，升级 OpenCode 时先跑一遍冒烟清单（见 [08-roadmap](./08-roadmap.md)）。
- 在 README 中声明支持的 OpenCode 最低版本。
- 每次升级都更新 [10-tech-stack](./10-tech-stack.md) 的核验日期与版本表。
