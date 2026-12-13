import { createLatest, type PanelProps, usePlugin } from "@opencode/plugin/gui";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import type { GraphRow, GraphSegment } from "../git/types.js";
import { createGitApi } from "./api.js";
import type { definition } from "./definition.js";
import { pickRepository, repoFor, setRepoFor } from "./repo.js";
import { changeVersion, graphPath, setGraphPath } from "./state.js";

const ROW_HEIGHT = 24;
const COLUMN_WIDTH = 14;
const VIEWPORT_HEIGHT = 520;
const PAGE_SIZE = 200;
const MAX_PAGE_SIZE = 1000;

const PALETTE = ["#4c8dff", "#e0a33e", "#37b06b", "#d25f8a", "#8a6cff", "#3fb5c4", "#c46b3d"];
const PALETTE_COLORBLIND = [
  "#0072b2",
  "#e69f00",
  "#009e73",
  "#cc79a7",
  "#56b4e9",
  "#d55e00",
  "#f0e442",
];

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

function formatTime(seconds: number): string {
  if (!seconds) return "";
  return new Date(seconds * 1000).toLocaleString();
}

function x(column: number): number {
  return column * COLUMN_WIDTH + COLUMN_WIDTH / 2;
}

function segmentPath(segment: GraphSegment, row: GraphRow): string {
  if (segment.kind === "pass")
    return `M ${x(segment.column)} 0 L ${x(segment.column)} ${ROW_HEIGHT}`;
  if (segment.kind === "openEnd") {
    return `M ${x(segment.column)} ${ROW_HEIGHT / 2} L ${x(segment.column)} ${ROW_HEIGHT}`;
  }
  if (segment.kind === "straight") {
    return `M ${x(segment.from)} 0 L ${x(segment.from)} ${ROW_HEIGHT}`;
  }
  return `M ${x(row.column)} ${ROW_HEIGHT / 2} C ${x(row.column)} ${ROW_HEIGHT}, ${x(segment.to)} ${ROW_HEIGHT / 2}, ${x(segment.to)} ${ROW_HEIGHT}`;
}

function segmentColor(segment: GraphSegment, palette: readonly string[]): string {
  const column =
    segment.kind === "pass" || segment.kind === "openEnd" ? segment.column : segment.to;
  return palette[column % palette.length] ?? palette[0] ?? "#4c8dff";
}

export function GraphPanel(props: PanelProps) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const api = createGitApi(ctx);
  const palette = () =>
    ctx.stores.prefs.value.graphPalette === "colorblind" ? PALETTE_COLORBLIND : PALETTE;

  const [limit, setLimit] = createSignal(PAGE_SIZE);
  const [refresh, setRefresh] = createSignal(0);
  const [scrollTop, setScrollTop] = createSignal(0);
  const [selected, setSelected] = createSignal<string | null>(null);
  const [query, setQuery] = createSignal("");
  const [filterRef, setFilterRef] = createSignal("");
  const [filterAuthor, setFilterAuthor] = createSignal("");
  const [filterPath, setFilterPath] = createSignal("");
  const [filterSince, setFilterSince] = createSignal("");
  const [showFilters, setShowFilters] = createSignal(false);

  const directory = () => repoFor(props.session.key, props.session.directory);

  createEffect(() => {
    const path = graphPath();
    if (path === null) return;
    setFilterPath(path);
    setShowFilters(true);
    setRefresh((value) => value + 1);
    setGraphPath(null);
  });

  const log = createLatest(
    () =>
      `${directory()}#${changeVersion()}#${limit()}#${refresh()}#${filterRef()}#${filterAuthor()}#${filterPath()}#${filterSince()}`,
    (_key, signal) =>
      api.log(
        {
          directory: directory(),
          limit: limit(),
          ...(filterRef() ? { ref: filterRef() } : {}),
          ...(filterAuthor() ? { author: filterAuthor() } : {}),
          ...(filterPath() ? { path: filterPath() } : {}),
          ...(filterSince() ? { since: filterSince() } : {}),
        },
        signal,
      ),
  );

  const branches = createLatest(
    () => `${directory()}#${changeVersion()}`,
    (_key, signal) => api.branches(directory(), signal),
  );

  const stashes = createLatest(
    () => `${directory()}#${changeVersion()}#${refresh()}`,
    () => api.stashes(directory()),
  );

  const status = createLatest(
    () => `${directory()}#${changeVersion()}#${refresh()}`,
    (_key, signal) => api.status(directory(), signal),
  );

  const rows = createMemo(() => log.latest?.rows ?? []);

  const filtered = createMemo(() => {
    const text = query().trim().toLowerCase();
    if (!text) return rows();
    return rows().filter(
      (row) =>
        row.commit.subject.toLowerCase().includes(text) ||
        row.commit.author.toLowerCase().includes(text) ||
        row.commit.sha.toLowerCase().startsWith(text),
    );
  });

  const maxColumn = createMemo(() => {
    let value = 0;
    for (const row of filtered()) {
      value = Math.max(value, row.column);
      for (const segment of row.segments) {
        if (segment.kind === "pass" || segment.kind === "openEnd") {
          value = Math.max(value, segment.column);
        } else {
          value = Math.max(value, segment.from, segment.to);
        }
      }
    }
    return value;
  });

  const graphWidth = () => (maxColumn() + 1) * COLUMN_WIDTH;

  const start = () => Math.max(0, Math.floor(scrollTop() / ROW_HEIGHT) - 6);
  const end = () =>
    Math.min(filtered().length, start() + Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 12);
  const visible = createMemo(() => filtered().slice(start(), end()));

  const detail = createLatest(
    () => selected(),
    (sha, signal) => (sha ? api.commit(directory(), sha, signal) : Promise.resolve(undefined)),
  );

  const run = async (task: () => Promise<unknown>) => {
    try {
      await task();
      setRefresh((value) => value + 1);
    } catch (error) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("error.title"),
        description: describeError(error),
      });
    }
  };

  const openScm = () => ctx.layout.open(`${ctx.id}:scm`, props.session, { background: true });

  const chooseRepo = async () => {
    const path = await pickRepository(ctx, ctx.t("scm.chooseRepo"));
    if (path) {
      setRepoFor(props.session.key, path);
      setRefresh((value) => value + 1);
    }
  };

  const openStashes = async () => {
    const list = stashes.latest?.stashes ?? [];
    if (list.length === 0) {
      ctx.toast.show({ title: ctx.t("scm.noStashes") });
      return;
    }
    const ref = await ctx.dialogs.select<string>({
      title: ctx.t("scm.stashes"),
      options: list.map((stash) => ({
        title: stash.message || stash.ref,
        description: stash.ref,
        value: stash.ref,
      })),
    });
    if (!ref) return;
    const action = await ctx.dialogs.select<string>({
      title: ctx.t("scm.stashes"),
      options: [
        { value: "pop", title: ctx.t("scm.stashPop") },
        { value: "apply", title: ctx.t("scm.stashApply") },
        { value: "drop", title: ctx.t("scm.stashDrop") },
      ],
    });
    if (action === "pop") await run(() => api.stashPop(directory(), ref));
    else if (action === "apply") await run(() => api.stashApply(directory(), ref));
    else if (action === "drop") await run(() => api.stashDrop(directory(), ref));
  };

  const commitActions = async (sha: string) => {
    const action = await ctx.dialogs.select<string>({
      title: ctx.t("graph.actions"),
      options: [
        { value: "checkout", title: ctx.t("graph.action.checkout") },
        { value: "branch", title: ctx.t("graph.action.branch") },
        { value: "tag", title: ctx.t("graph.action.tag") },
        { value: "cherry-pick", title: ctx.t("graph.action.cherryPick") },
        { value: "revert", title: ctx.t("graph.action.revert") },
        { value: "merge", title: ctx.t("graph.action.merge") },
        { value: "rebase", title: ctx.t("graph.action.rebase") },
        { value: "reset-soft", title: ctx.t("graph.action.resetSoft") },
        { value: "reset-hard", title: ctx.t("graph.action.resetHard") },
        { value: "copy-sha", title: ctx.t("graph.action.copySha") },
        { value: "copy-subject", title: ctx.t("graph.action.copySubject") },
        { value: "compare", title: ctx.t("graph.action.compare") },
      ],
    });
    if (!action) return;

    if (action === "copy-sha") {
      await ctx.system.copy(sha);
      return;
    }
    if (action === "copy-subject") {
      const subject = rows().find((row) => row.commit.sha === sha)?.commit.subject ?? "";
      await ctx.system.copy(subject);
      return;
    }
    if (action === "compare") {
      const result = await api.diff({ directory: directory(), mode: "branch", base: sha });
      ctx.dialogs.open((dialog) => (
        <ui.Dialog
          title={ctx.t("graph.action.compare")}
          size="x-large"
          footer={
            <ui.Button variant="contrast" onClick={dialog.close}>
              {ctx.t("scm.close")}
            </ui.Button>
          }
        >
          <pre style="max-height:60vh;overflow:auto;font-family:monospace;font-size:11px;white-space:pre-wrap">
            {result.patch || "(no changes)"}
          </pre>
        </ui.Dialog>
      ));
      return;
    }
    if (action === "branch") {
      const name = await ctx.dialogs.prompt({
        title: ctx.t("graph.branchPrompt"),
        placeholder: "feature/name",
      });
      if (name) await run(() => api.createBranch(directory(), name, sha));
      return;
    }
    if (action === "tag") {
      const name = await ctx.dialogs.prompt({
        title: ctx.t("graph.tagPrompt"),
        placeholder: "v1.0.0",
      });
      if (name) await run(() => api.tag(directory(), name, sha));
      return;
    }
    if (action === "revert") {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("graph.action.revert"),
        danger: true,
      });
      if (confirmed) await run(() => api.revert(directory(), sha));
      return;
    }
    if (action === "reset-hard") {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("graph.action.resetHard"),
        description: ctx.t("graph.resetHardConfirm"),
        danger: true,
      });
      if (confirmed) await run(() => api.reset(directory(), sha, "hard"));
      return;
    }
    if (action === "reset-soft") {
      await run(() => api.reset(directory(), sha, "soft"));
      return;
    }
    if (action === "cherry-pick") {
      await run(() => api.cherryPick(directory(), sha));
      return;
    }
    if (action === "merge") {
      await run(() => api.merge(directory(), sha));
      return;
    }
    if (action === "rebase") {
      await run(() => api.rebase(directory(), sha));
      return;
    }
    if (action === "checkout") {
      await run(() => api.checkout(directory(), sha));
    }
  };

  return (
    <div style="display:flex;flex-direction:column;height:100%;min-height:0">
      <div style="display:flex;align-items:center;gap:6px;padding:8px;border-bottom:1px solid var(--v2-border-weak, #8883)">
        <span style="flex:1;font-weight:600">{ctx.t("panel.graph")}</span>
        <ui.IconButton
          icon="file-document"
          label={ctx.t("panel.scm")}
          size="small"
          variant="ghost"
          onClick={openScm}
        />
        <ui.IconButton
          icon="funnel"
          label={ctx.t("graph.filters")}
          size="small"
          variant="ghost"
          pressed={showFilters()}
          onClick={() => setShowFilters((value) => !value)}
        />
        <ui.IconButton
          icon="refresh"
          label={ctx.t("scm.refresh")}
          size="small"
          variant="ghost"
          onClick={() => setRefresh((value) => value + 1)}
        />
      </div>

      <div style="padding:6px 8px;border-bottom:1px solid var(--v2-border-weak, #8883)">
        <ui.TextInput
          label={ctx.t("graph.search")}
          value={query()}
          onInput={setQuery}
          type="search"
        />
      </div>

      <Show when={showFilters()}>
        <div style="display:flex;flex-direction:column;gap:6px;padding:6px 8px;border-bottom:1px solid var(--v2-border-weak, #8883)">
          <ui.Select
            label={ctx.t("graph.branch")}
            value={filterRef()}
            options={[
              { value: "", label: ctx.t("graph.allBranches") },
              ...(branches.latest?.local ?? []).map((branch) => ({
                value: branch.name,
                label: branch.name,
              })),
            ]}
            onChange={setFilterRef}
          />
          <ui.TextInput
            label={ctx.t("graph.author")}
            value={filterAuthor()}
            onInput={setFilterAuthor}
          />
          <ui.TextInput label={ctx.t("graph.path")} value={filterPath()} onInput={setFilterPath} />
          <ui.TextInput
            label={ctx.t("graph.since")}
            value={filterSince()}
            onInput={setFilterSince}
            placeholder="2026-01-01"
          />
        </div>
      </Show>

      <Show when={(status.latest?.files.length ?? 0) > 0}>
        <button
          type="button"
          style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:none;border:0;border-bottom:1px solid var(--v2-border-weak, #8883);color:inherit;text-align:left;cursor:pointer;font-size:12px"
          onClick={openScm}
        >
          <ui.Icon name="file-document" size="small" />
          <span>
            {ctx.t("graph.uncommitted")} ({status.latest?.files.length})
          </span>
        </button>
      </Show>

      <Show when={(stashes.latest?.stashes.length ?? 0) > 0}>
        <button
          type="button"
          style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:none;border:0;border-bottom:1px solid var(--v2-border-weak, #8883);color:inherit;text-align:left;cursor:pointer;font-size:12px"
          onClick={() => void openStashes()}
        >
          <ui.Icon name="archive" size="small" />
          <span>
            {ctx.t("scm.stashes")} ({stashes.latest?.stashes.length})
          </span>
        </button>
      </Show>

      <Show
        when={filtered().length > 0}
        fallback={
          <div style="padding:16px;display:flex;justify-content:center">
            <Show when={log.error} fallback={<ui.Loader size="small" />}>
              <div style="display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center">
                <div style="font-size:12px;opacity:.75">{ctx.t("scm.noRepoTitle")}</div>
                <div style="font-size:11px;opacity:.55">{ctx.t("scm.notRepo")}</div>
                <ui.Button variant="neutral" size="small" onClick={() => void chooseRepo()}>
                  {ctx.t("scm.chooseRepo")}
                </ui.Button>
              </div>
            </Show>
          </div>
        }
      >
        <div
          style={`flex:1;min-height:0;overflow:auto;position:relative`}
          onScroll={(event) => setScrollTop((event.currentTarget as HTMLDivElement).scrollTop)}
        >
          <div style={`position:relative;height:${filtered().length * ROW_HEIGHT}px`}>
            <For each={visible()}>
              {(row, index) => (
                <button
                  type="button"
                  style={`position:absolute;left:0;right:0;top:${(start() + index()) * ROW_HEIGHT}px;height:${ROW_HEIGHT}px;display:flex;align-items:center;gap:6px;cursor:pointer;border:0;padding:0;font:inherit;color:inherit;text-align:left;background:${selected() === row.commit.sha ? "var(--v2-surface-weak, #8881)" : "transparent"}`}
                  onClick={() => setSelected(row.commit.sha)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setSelected(row.commit.sha);
                    void commitActions(row.commit.sha);
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width={graphWidth()}
                    height={ROW_HEIGHT}
                    style="flex:none"
                  >
                    <For each={row.segments}>
                      {(segment) => (
                        <path
                          d={segmentPath(segment, row)}
                          fill="none"
                          stroke={segmentColor(segment, palette())}
                          stroke-width="1.5"
                          stroke-linecap="round"
                        />
                      )}
                    </For>
                    <circle
                      cx={x(row.column)}
                      cy={ROW_HEIGHT / 2}
                      r="3.5"
                      fill={palette()[row.column % palette().length] ?? "#4c8dff"}
                    />
                  </svg>

                  <For each={row.commit.refs.slice(0, 3)}>
                    {(ref) => (
                      <span
                        style="font-size:9px;padding:1px 4px;border-radius:3px;border:1px solid currentColor;opacity:.8;white-space:nowrap"
                        title={ref.name}
                      >
                        {ref.name}
                      </span>
                    )}
                  </For>

                  <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">
                    {row.commit.subject}
                  </span>
                  <span style="font-size:10px;opacity:.5;font-family:monospace;padding-right:6px">
                    {row.commit.sha.slice(0, 7)}
                  </span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>

      <Show when={log.latest?.hasMore}>
        <div style="padding:6px 8px;border-top:1px solid var(--v2-border-weak, #8883)">
          <ui.Button
            variant="neutral"
            size="small"
            onClick={() => setLimit((value) => Math.min(value + PAGE_SIZE, MAX_PAGE_SIZE))}
          >
            {ctx.t("graph.loadMore")}
          </ui.Button>
        </div>
      </Show>

      <Show when={detail.latest}>
        {(value) => (
          <div style="max-height:45%;overflow:auto;border-top:1px solid var(--v2-border-weak, #8883);padding:8px;display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;align-items:center;gap:6px">
              <span style="font-family:monospace;font-size:11px">
                {value().commit.sha.slice(0, 10)}
              </span>
              <span style="flex:1" />
              <ui.Button
                variant="ghost"
                size="small"
                onClick={() => void ctx.system.copy(value().commit.sha)}
              >
                {ctx.t("graph.copySha")}
              </ui.Button>
              <ui.Button
                variant="ghost"
                size="small"
                onClick={() => void run(() => api.checkout(directory(), value().commit.sha))}
              >
                {ctx.t("graph.checkout")}
              </ui.Button>
              <ui.Button
                variant="ghost"
                size="small"
                onClick={() => void commitActions(value().commit.sha)}
              >
                {ctx.t("graph.actions")}
              </ui.Button>
            </div>
            <div style="font-weight:600;font-size:13px">{value().commit.subject}</div>
            <div style="font-size:11px;opacity:.65">
              {value().commit.author} · {formatTime(value().commit.time)}
            </div>
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:.04em;opacity:.6;margin-top:4px">
              {ctx.t("graph.files")} ({value().files.length})
            </div>
            <For each={value().files}>
              {(file) => (
                <div style="display:flex;gap:6px;font-size:11px">
                  <span style="font-family:monospace;opacity:.6;width:32px;flex:none">
                    {file.code}
                  </span>
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
                    {file.path}
                  </span>
                </div>
              )}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}
