# 04 · 提交图：数据结构与泳道布局

提交图是本项目技术含量最高的部分。目标：把 commit DAG 变成一组「每行若干条线段」的可渲染数据，并在大仓库下保持流畅。

---

## 1. 输入

```ts
export type Commit = {
  sha: string;
  parents: string[];
  author: string;
  email: string;
  time: number; // Unix 秒
  subject: string;
  refs: Ref[]; // 来自 %D
};

export type Ref = {
  name: string; // main / origin/main / v1.0
  kind: "head" | "remote" | "tag";
  current?: boolean; // HEAD 指向
};
```

数据来自 `git log --topo-order --date-order`（见 [03-git-engine](./03-git-engine.md#41-分页-log)）。**顺序必须是拓扑序**，否则布局会画出交叉错误。

---

## 2. 输出

```ts
export type GraphRow = {
  commit: Commit;
  column: number;
  /** 本行需要绘制的线段，坐标为「列索引」 */
  segments: Segment[];
  /** 该行是否还有未结束的泳道（用于判断是否画到底部） */
  openBelow: boolean;
};

export type Segment =
  | { kind: "pass"; column: number } // 贯穿：上到下同列
  | { kind: "straight"; from: number; to: number } // 第一父：直线向下
  | { kind: "merge"; from: number; to: number } // 其他父：斜线
  | { kind: "branch"; from: number; to: number } // 子提交指向另一列
  | { kind: "open-end"; column: number; direction: "down" }; // 父提交不在本页
```

`from` / `to` 是列索引。绘制层负责把列索引换算成像素。

---

## 3. 算法

### 3.1 维护状态

```ts
const pending = new Map<string, number>(); // sha -> 期望它落在哪一列
const lanes: (string | null)[] = []; // 列 -> 期望的 sha（null 表示空）
```

`pending` 让「父提交的列」在父提交尚未出现时就能确定，这样子行可以直接画出连线。

### 3.2 单遍扫描

```
for commit in commits:                     # 拓扑序，新 → 旧
  col = pending.get(commit.sha)
  if col == undefined:
      col = allocLane()                    # 新分支的起点（或本页第一个提交）
  pending.delete(commit.sha)

  # 该列现在由本提交占用，先清空
  lanes[col] = null

  segments = collectPassingLanes(col)

  if commit.parents is empty:
      # 根提交：该列在本行之后结束
      pass
  else:
      # 第一父：继承当前列
      p0 = commit.parents[0]
      existing = pending.get(p0)
      if existing == undefined:
          lanes[col] = p0
          pending.set(p0, col)
          segments.push({ kind: "straight", from: col, to: col })
      else:
          # 第一父已被别的列等待（少见）：并线
          segments.push({ kind: "merge", from: col, to: existing })

      # 其余父：复用已有列，否则向右新开
      for p in commit.parents[1..]:
          target = pending.get(p)
          if target == undefined:
              target = allocLane()
              lanes[target] = p
              pending.set(p, target)
          segments.push({ kind: "merge", from: col, to: target })

  trimTrailingEmptyLanes()
  emit GraphRow{ commit, column: col, segments, openBelow: lanes.some(x => x != null) }
```

`allocLane()`：

1. 从左到右找 `lanes[i] == null` 的槽位复用（保持图紧凑）；
2. 没有则 `lanes.push(null)`，返回新索引。

> 复用空槽是紧凑的关键。不要简单地「永远往右加」。

### 3.3 贯穿线段

对每一行，所有**不等于当前列**且 `lanes[i] != null` 的列，都要画一条 `pass` 竖线。它们代表其他分支正在向更老的提交推进。

```ts
function collectPassingLanes(current: number): Segment[] {
  const out: Segment[] = [];
  for (let i = 0; i < lanes.length; i++) {
    if (i !== current && lanes[i] !== null) out.push({ kind: "pass", column: i });
  }
  return out;
}
```

### 3.4 页边界

分页时，本页最后几行的父提交可能不在本页。此时：

- 若 `pending` 中仍有该 sha，但 `commit` 不会出现，把该列标记为 `open-end`；
- 绘制成向下箭头或截断线，并在 UI 提示「继续加载」；
- 继续加载后，用**相同的 lane 状态**接着算，不要重算整页，否则列会跳。

因此 server 端应支持「带游标继续」：返回 `nextCursor` 与 `laneState`（可选），或者 GUI 保留上一页的末尾状态，向后端请求连续段。

首期简化：**每页独立计算，允许列在分页边界重新分配**，并在 UI 上说明。若体验不佳，再引入状态延续。

### 3.5 未提交节点

在图顶部插入一个虚拟行：

```ts
{ sha: "__working__", parents: [headSha], subject: "Uncommitted changes" }
```

- 不参与 `pending` 的真实映射，单独绘制；
- 点击打开 SCM 面板；
- 仅当工作区有变更时出现。

### 3.6 stash 节点（可选）

stash 是独立引用，不属于正常 DAG。首期放在列表侧栏，不强行并入泳道。

---

## 4. 特殊情况

| 情况                 | 处理                                           |
| -------------------- | ---------------------------------------------- |
| **合并提交**         | 第一父直线，其余父斜线；不要所有父都画直线     |
| **octopus（>2 父）** | 逐个分配列，允许一次分裂多条                   |
| **多个根**           | 每个根结束时回收列，后续根可复用               |
| **shallow clone**    | 父 sha 存在但 commit 缺失 → `open-end`，不报错 |
| **graft / replace**  | 以 `git log` 实际输出为准，不自行推断          |
| **提交乱序**         | 不兜底；上游必须保证拓扑序（`--topo-order`）   |
| **父提交重复**       | 去重，避免画两条重合线                         |
| **lane 数量爆炸**    | 超过阈值（如 40）时折叠多余列为 `+N` 提示      |

---

## 5. 渲染

### 5.1 方案对比

| 方案                   | 优点                            | 缺点                        | 结论                   |
| ---------------------- | ------------------------------- | --------------------------- | ---------------------- |
| 每行内联 SVG           | hover/点击/无障碍免费；实现简单 | 行数多时 DOM 节点多         | **默认**，配合虚拟滚动 |
| 单 Canvas + DOM 文本层 | 极大量行也快                    | 命中测试与 tooltip 要自己做 | 大仓库降级方案         |
| WebGL                  | 最快                            | 过度设计                    | 不用                   |

### 5.2 几何

固定参数（可配置）：

```ts
const ROW_H = 24;
const COL_W = 16;
const NODE_R = 4;
const CURVE = 10;
```

行内 SVG：

```tsx
<svg width={columns * COL_W} height={ROW_H}>
  <For each={row.segments}>
    {(seg) => <path d={pathOf(seg)} stroke={colorOf(seg)} fill="none" />}
  </For>
  <circle cx={row.column * COL_W + COL_W / 2} cy={ROW_H / 2} r={NODE_R} />
</svg>;
```

路径生成：

- `pass` / `straight` → 竖直线
- 跨列 → 三次贝塞尔，控制点在两列中间：

```
M x1 y0 C x1 y1, x2 y1, x2 y2
```

### 5.3 虚拟滚动

- 容器高度 = `rows.length * ROW_H`
- 视口渲染 `[start - overscan, end + overscan]`
- overscan 取 10 行
- `rows.length` 只包含已加载的提交；滚动到底触发下一页 RPC

### 5.4 颜色

- 使用 app 主题：`ctx.appearance.mode()` 区分 light / dark。
- 列颜色从固定色板按 `column % N` 取，保证同一列稳定。
- 当前 HEAD 用强调色；远端引用用次级色；标签用第三种色。
- 不要用纯红/纯绿表达分支，避免与增删语义混淆。

### 5.5 行内容

```
[图] [refs 胶囊] subject                author · 相对时间
```

- refs 胶囊：`main`、`origin/main`、`v1.0`、`HEAD`。
- 溢出用省略号，hover 显示完整 subject。
- 行点击 → 提交详情。
- 行右键 → 上下文菜单（checkout / branch / tag / reset / revert / cherry-pick / copy sha）。

---

## 6. 性能预算

| 指标                | 目标                        |
| ------------------- | --------------------------- |
| 500 条提交布局计算  | < 20 ms（server 或 worker） |
| 5000 条提交布局计算 | < 150 ms                    |
| 初始渲染 200 条     | < 50 ms                     |
| 滚动帧率            | ≥ 55 fps                    |
| 单页 RPC 响应       | < 200 ms（本地仓库）        |

优化顺序：

1. 只算视口 ± overscan；
2. 避免每帧重建数组（`createMemo` 缓存 `rows`）；
3. 布局计算可放到 server，GUI 只消费；
4. 极端情况用 Canvas。

---

## 7. 测试

纯函数 `layoutGraph(commits): GraphRow[]` 用固定 fixture 做快照：

| 用例         | 断言                                   |
| ------------ | -------------------------------------- |
| 线性 5 提交  | 全部 column 0，无 merge                |
| 两分支合并   | 合并行有 1 条 merge 段，被并分支列回收 |
| 三父 octopus | 2 条 merge 段，列递增                  |
| 两棵树       | 第二个根复用第一棵结束后的列           |
| shallow      | 缺失父提交产生 `open-end`              |
| 分页边界     | 不抛错，持续渲染                       |
| 40+ 分支     | 触发折叠阈值                           |

断言的是**结构**（column / segments 数量与类型），不是像素。
