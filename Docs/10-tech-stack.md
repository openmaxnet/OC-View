# 10 · 技术栈与版本

> 核验时间：**2026-12-13**
> 核验方式：`npm view <pkg> version` / npm registry `dist-tags`
> 原则：**以 peer 兼容为准，而不是盲目取 `latest`**。所有版本精确锁定并提交 lockfile。

---

## 1. 一条重要规则：latest ≠ 可用

本次核验发现两个典型陷阱：

| 包                  | `latest`  | 应当使用                  | 原因                                                                                                                 |
| ------------------- | --------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `solid-js`          | **2.0.5** | **1.9.21**（`v1-latest`） | `vite-plugin-solid@2` 的 peer 是 `solid-js ^1.7.2`；OpenCode 运行时提供的也是 1.x。用 2.x 会在编译或运行时失败       |
| `effect`            | **4.2.1** | **4.1.0**                 | `@opencode/plugin@2.5.1` 依赖 `effect@4.1.0`；GUI 的 `effect` 由 app 提供，版本必须对齐，避免 Schema 实例与 API 差异 |
| `vite-plugin-solid` | 2.11.17   | 2.11.17                   | 其 `next` 通道（3.0.0-next）才对 Solid 2，尚未稳定                                                                   |
| `typescript`        | 7.0.2     | 7.0.2                     | 最新稳定；仅用于类型检查，不参与运行时                                                                               |

因此本项目采用「**精确版本 + 兼容矩阵 + 升级记录**」，而不是 `^`/`latest` 漂移。

---

## 2. 版本清单

### 2.1 运行时与语言

| 类别     | 工具            | 版本                   | 说明                                                 |
| -------- | --------------- | ---------------------- | ---------------------------------------------------- |
| 运行时   | **Node.js LTS** | **26.15.0**（Lithium，推荐） | 本机实测 **22.23.2**（满足 `engines >=22.12`）；Vitest 5 要求 `^22.12 \|\| ^24 \|\| >=26` |
| 包管理器 | **pnpm**        | **12.29.0**            | `packageManager` 字段锁定；CI 用 `corepack enable`   |
| 语言     | **TypeScript**  | **7.0.2**              | 仅类型检查；`noEmit`                                 |
| 模块格式 | ESM             | —                      | `"type": "module"`；GUI 产物为 CJS（由 preset 负责） |

### 2.2 构建与框架

| 类别           | 工具                  | 版本        | 说明                                                                 |
| -------------- | --------------------- | ----------- | -------------------------------------------------------------------- |
| 打包           | **Vite**              | **8.4.2**   | 满足 `@opencode/plugin` 的 `vite >=6` 与 `vite-plugin-solid` 的 `^8` |
| Solid 编译     | **vite-plugin-solid** | **2.11.17** | peer `vite ^3–^9`，`solid-js ^1.7.2`                                 |
| UI 运行时      | **solid-js**          | **1.9.21**  | 使用 `v1-latest` 标签，**不要升到 2.x**                              |
| OpenCode SDK   | **@opencode/plugin**  | **2.5.1**   | peer：`solid-js >=1.9`、`vite >=6`、`vite-plugin-solid >=2.11`       |
| Effect         | **effect**            | **4.1.0**   | 与 SDK 依赖对齐                                                      |
| Schema（可选） | zod                   | 4.6.7       | 仅在不用 Effect Schema 时引入；优先用 `effect` 的 Schema             |

### 2.3 质量与测试

| 类别          | 工具                         | 版本        | 说明                                       |
| ------------- | ---------------------------- | ----------- | ------------------------------------------ |
| 测试          | **vitest**                   | **5.1.2**   | peer `vite ^6.4 \|\| ^7 \|\| ^8`           |
| 覆盖率        | **@vitest/coverage-v8**      | **5.1.2**   | 必须与 vitest 同版本                       |
| DOM 测试      | **happy-dom**                | **21.0.4**  | 组件测试用                                 |
| Solid 测试库  | **@solidjs/testing-library** | **0.8.10**  | peer `solid-js >=1`                        |
| Lint / Format | **@biomejs/biome**           | **2.6.10**  | 替代 ESLint + Prettier。**不要用 2.6.11**：该版本未发布 `@biomejs/cli-win32-x64`，Windows 无法运行 |
| Node 类型     | **@types/node**              | **26.6.12** | 对齐 Node 26                               |

### 2.4 发布

| 类别         | 工具                      | 版本       | 说明                      |
| ------------ | ------------------------- | ---------- | ------------------------- |
| 版本管理     | **@changesets/cli**       | **3.2.0**  | 多人协作与 changelog      |
| 包校验       | **publint**               | **0.3.25** | 检查 `exports` / 文件布局 |
| 包校验       | **publint**               | **0.3.25** | 检查 `exports` / 文件布局。`attw` 不适用：本插件按 OpenCode 约定直接导出 `.ts` |

---

## 3. 兼容矩阵

```
Node 26.15 LTS
 └─ pnpm 12.29
     └─ Vite 8.4.2
         ├─ vite-plugin-solid 2.11.17
         │   └─ solid-js 1.9.21
         └─ vitest 5.1.2
             └─ @vitest/coverage-v8 5.1.2

@opencode/plugin 2.5.1
 ├─ peer solid-js >=1.9   → 1.9.21 ✔
 ├─ peer vite >=6         → 8.4.2  ✔
 ├─ peer vite-plugin-solid >=2.11 → 2.11.17 ✔
 └─ dep  effect 4.1.0     → 4.1.0  ✔
```

不可用组合：

| 组合                                     | 结果                         |
| ---------------------------------------- | ---------------------------- |
| `solid-js@2` + `vite-plugin-solid@2`     | peer 冲突 / 编译失败         |
| `solid-js@2` + OpenCode 运行时           | 运行时 API 不匹配            |
| `effect@4.2` + `@opencode/plugin@2.5.1`  | 可能出现两套 Schema/实例语义 |
| `vitest@5` + `vite@6.3`                  | 不满足 peer                  |
| `@vitest/coverage-v8` 与 vitest 不同版本 | 覆盖率插件拒绝启动           |

---

## 4. package.json

```json
{
  "name": "opencode-ocview",
  "version": "0.1.0",
  "description": "Git source control and commit graph for OpenCode Desktop",
  "type": "module",
  "license": "MIT",
  "packageManager": "pnpm@12.29.0",
  "engines": {
    "node": ">=22.12"
  },
  "exports": {
    ".": "./src/index.ts",
    "./rpc": "./src/rpc.ts",
    "./gui-experimental": "./dist/gui-experimental.cjs"
  },
  "files": ["src", "dist", "README.md", "LICENSE"],
  "scripts": {
    "dev": "vite build --watch",
    "build": "vite build",
    "typecheck": "pnpm typecheck:server && pnpm typecheck:gui",
    "typecheck:server": "tsc -p tsconfig.server.json --noEmit",
    "typecheck:gui": "tsc -p tsconfig.gui.json --noEmit",
    "lint": "biome check .",
    "lint:fix": "biome check --write .",
    "format": "biome format --write .",
    "boundaries": "node scripts/check-boundaries.mjs",
    "test": "vitest run",
    "test:watch": "vitest",
    "coverage": "vitest run --coverage",
    "check": "pnpm boundaries && pnpm typecheck && pnpm lint && pnpm test && pnpm build",
    "verify:package": "publint",
    "changeset": "changeset",
    "release": "changeset publish"
  },
  "dependencies": {
    "@opencode/plugin": "2.5.1",
    "effect": "4.1.0"
  },
  "peerDependencies": {
    "solid-js": ">=1.9.0 <2"
  },
  "devDependencies": {
    "@biomejs/biome": "2.6.10",
    "@changesets/cli": "3.2.0",
    "@types/node": "26.6.12",
    "@vitest/coverage-v8": "5.1.2",
    "publint": "0.3.25",
    "solid-js": "1.9.21",
    "typescript": "7.0.2",
    "vite": "8.4.2",
    "vite-plugin-solid": "2.11.17",
    "vitest": "5.1.2"
  }
}
```

说明：

- `effect` 放 **dependencies**：server 部分在运行时需要它，devDependency 不会在用户安装时提供。
- `solid-js` 放 **devDependencies** 并声明 **peer**：运行时由 app 提供，构建时 external。
- `@opencode/plugin` 精确锁定并随 OpenCode 版本成对升级。换 OpenCode 版本时，先查它的 SDK 版本：
  `npm view @opencode/plugin@<version> dependencies`。
- 不引入 `tsx`：Vite/Vitest 已能处理 TS，减少依赖面。

### 4.1 peer 警告

`@opencode/plugin` 还声明了 `electron`、`@opentui/*`、`@opencode/theme` 等 peer，这些由 OpenCode 宿主提供，
本地不需要安装。pnpm 会给出 missing peer 警告，可在根 `package.json` 中声明：

```json
{
  "pnpm": {
    "peerDependencyRules": {
      "ignoreMissing": ["electron", "@opentui/core", "@opentui/solid", "@opencode/theme"]
    }
  }
}
```

不要为了消除警告去安装 `electron` 或 OpenTUI——GUI 插件不使用它们，装了反而增加体积与版本冲突。

---

## 5. tsconfig

拆成三份，用路径边界强制「server 不碰 DOM、GUI 不碰 Node」。

### 5.1 tsconfig.base.json

```jsonc
{
  "compilerOptions": {
    "target": "ES2023",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
```

`erasableSyntaxOnly` 禁用 `enum`、`namespace`、构造函数参数属性——与 [11-naming](./11-naming.md) 的「不用 enum」一致，也避免运行时转译差异。

### 5.2 tsconfig.server.json

```jsonc
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2023"],
    "types": ["node"]
  },
  "include": ["src/index.ts", "src/rpc.ts", "src/tools.ts", "src/git/**/*.ts", "scripts/**/*.mjs"]
}
```

### 5.3 tsconfig.gui.json

```jsonc
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "jsx": "preserve",
    "jsxImportSource": "solid-js",
    "types": ["vite/client"]
  },
  "include": [
    "src/gui.tsx",
    "src/gui/**/*.ts",
    "src/gui/**/*.tsx",
    "src/git/graph.ts",
    "src/rpc.ts"
  ]
}
```

### 5.4 根 tsconfig.json

```jsonc
{
  "files": [],
  "references": [{ "path": "./tsconfig.server.json" }, { "path": "./tsconfig.gui.json" }]
}
```

> 若 `tsc -b` 与 `noEmit` 冲突，使用上面的独立 `-p` 脚本，不启用 composite。

---

## 6. biome.json

```json
{
  "$schema": "https://biomejs.dev/schemas/2.6.10/schema.json",
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "includes": ["**", "!**/dist/**", "!!**/dist/**", "!**/coverage/**", "!!**/coverage/**"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100,
    "lineEnding": "lf"
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "double",
      "semicolons": "always",
      "trailingCommas": "all",
      "arrowParentheses": "always",
      "bracketSpacing": true
    }
  },
  "json": {
    "formatter": { "enabled": true }
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "suspicious": {
        "noExplicitAny": "error"
      },
      "correctness": {
        "noUnusedImports": "error",
        "noUnusedVariables": "error"
      },
      "style": {
        "useImportType": "error",
        "useConst": "error",
        "noNonNullAssertion": "warn"
      }
    }
  },
  "assist": {
    "enabled": true,
    "actions": {
      "source": {
        "organizeImports": "on"
      }
    }
  },
  "overrides": [
    {
      "includes": ["**/*.test.ts", "**/*.test.tsx"],
      "linter": {
        "rules": {
          "style": { "noNonNullAssertion": "off" }
        }
      }
    }
  ]
}
```

说明：

- Biome 2 使用 `files.includes`，`!` 表示不检查，`!!` 表示不索引。
- `organizeImports` 在 Biome 2 移到 `assist.actions.source`。
- 需要更严格的并发检查时，再评估 `nursery.noFloatingPromises`，不要默认开启未稳定规则。

---

## 7. vitest.config.ts

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/git/**", "src/rpc.ts"],
      exclude: ["**/*.test.ts", "**/*.node.ts"],
      thresholds: {
        lines: 85,
        functions: 85,
        branches: 80,
        statements: 85,
      },
    },
  },
});
```

组件测试在文件顶部声明环境：

```ts
// @vitest-environment happy-dom
```

---

## 8. 版本文件

`.node-version` / `.nvmrc`：

```text
26.15.0
```

`package.json`：

```json
{
  "packageManager": "pnpm@12.29.0",
  "engines": { "node": ">=22.12" }
}
```

CI 使用 `corepack enable && corepack prepare pnpm@12.29.0 --activate`。

---

## 9. 依赖引入规则

| 场景               | 允许引入                                                             |
| ------------------ | -------------------------------------------------------------------- |
| `src/git/**`       | `node:*`、`effect`（可选）、无 UI 库                                 |
| `src/git/graph.ts` | **纯 TypeScript**，无任何运行时依赖                                  |
| `src/rpc.ts`       | 仅 `@opencode/plugin/rpc` 与纯类型                                   |
| `src/index.ts`     | `@opencode/plugin`、`node:*`、`effect`                               |
| `src/gui/**`       | `solid-js`、`@opencode/plugin/gui`、Effect Schema；**禁止 `node:*`** |

新依赖进入审批：

1. 是否已有内置能力可用（优先 `ctx.ui.*`、app 契约、`ctx.vcs`）。
2. 是否能在 GUI 白名单中解析。
3. 体积与 license。
4. 是否有稳定类型。
5. 记录到本节表格。

---

## 10. 升级策略

- **每月一次**例行升级；安全补丁随时。
- 升级前读 changelog，重点看标 `experimental` 的 GUI API。
- 升级后跑 `pnpm check` + [08-roadmap](./08-roadmap.md#opencode-升级冒烟清单)。
- 任何版本变更必须更新本文件的核验日期与表格。
- `solid-js` 升到 2.x 需要同时满足：`vite-plugin-solid@3` 稳定、`@opencode/plugin` peer 放宽、OpenCode 运行时切换到 Solid 2。三者缺一不可。

核验命令：

```bash
npm view solid-js dist-tags
npm view @opencode/plugin version dependencies peerDependencies
npm view vite-plugin-solid version peerDependencies
npm view vitest version peerDependencies
node -p "process.versions.node"
```

---

## 11. 实测记录（2026-12-13）

环境：Windows 11 / Node **22.23.2** / pnpm **12.29.0** / git **2.50.1**

| 命令 | 结果 |
|---|---|
| `pnpm install` | 通过；pnpm 按 `packageManager` 自动使用 12.29.0 |
| `pnpm boundaries` | `Boundaries OK` |
| `pnpm typecheck` | 通过（server + gui 两套 tsconfig） |
| `pnpm test` | **15 passed**（含真实临时仓库的集成测试） |
| `pnpm lint` | 通过（Biome 2.6.10） |
| `pnpm build` | 通过；`dist/gui-experimental.cjs` 约 50.6 KB || `pnpm verify:package` | `publint` 通过；`attw` 不适用于“直接导出 .ts”的插件包 |
| `opencode api get /api/plugin` | 在 OpenCode **v2.5.1** 中加载出 `ocview`，`features: { server, rpc, gui }`，`state: active` |
| `POST /api/rpc/ocview.git/status` | 返回真实仓库的 branch / oid / files |
| `POST /api/rpc/ocview.git/log` | 返回 `rows`（含 lane 与 refs） |
| `POST /api/rpc/ocview.git/branches` | 返回 `local` / `remote` / `tags` |
| `POST /api/rpc/ocview.git/stageAll` | 成功；随后 `status` 显示 `staged: true` |
| `POST /api/rpc/ocview.git/tag` | 创建 `v0.1.0`；`branches.tags` 返回该标签 |
| `POST /api/rpc/ocview.git/stashes` | 返回 `{ "stashes": [] }` |
| `POST /api/rpc/ocview.git/remotes` | 返回 `origin` 及其 fetch / push URL |
| `POST /api/rpc/ocview.git/blame` | 返回逐行 sha / author / text |
| `GET /api/command` | 列出 `git-status`、`git-diff`、`git-commit` |
| `Plugin.define({ stores })` | 声明 `prefs` 后插件仍为 `active`，设置页可读写 |

踩坑记录：

1. **Biome 2.6.11 未发布 `@biomejs/cli-win32-x64@2.6.11`**（registry 只有到 2.6.10），
   Windows 上 `pnpm lint` 会报 `Cannot find module '@biomejs/cli-win32-x64/biome.exe'`。
   因此锁定 **2.6.10**。
2. pnpm 12 默认 `minimumReleaseAge` 为 24 小时。`solid-js@1.9.21` 刚发布时会被策略拦下，
   需要在 `pnpm-workspace.yaml` 中写入 `minimumReleaseAgeExclude`。
3. `@opencode/plugin` 的 `electron` / `@opentui/*` / `@opencode/theme` 是宿主提供的 optional peer，
   本地不安装，pnpm 的缺失告警属于预期。
4. `@opencode/plugin` 的类型定义里，`Rpc.define` 返回 `Definition`，而客户端要求 `PortableDefinition`；
   使用 JSON Schema 定义时结构上兼容，已通过 `tsc` 验证。
