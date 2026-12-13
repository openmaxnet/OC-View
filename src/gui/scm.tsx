import { createKeyed, createLatest, type PanelProps, usePlugin } from "@opencode/plugin/gui";
import { Changes } from "@opencode/plugin/gui/review";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import type { FileStatus } from "../git/types.js";
import { createGitApi } from "./api.js";
import type { definition } from "./definition.js";
import { pickRepository, repoFor, setRepoFor } from "./repo.js";
import { changeVersion, setGraphPath } from "./state.js";

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

export function ScmPanel(props: PanelProps) {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const api = createGitApi(ctx);
  const changes = ctx.use(Changes);

  const [refresh, setRefresh] = createSignal(0);
  const [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [amend, setAmend] = createSignal(false);
  const [manual, setManual] = createSignal("");

  const directory = () => repoFor(props.session.key, props.session.directory);

  createKeyed(
    () => props.session.directory,
    () => {
      if (directory() !== props.session.directory) return;
      const live = changes();
      if (live.status === "active") {
        onCleanup(live.value.watch(props.screen, "details"));
      }
    },
  );

  const status = createLatest(
    () => `${directory()}#${changeVersion()}#${refresh()}`,
    (_key, signal) => api.status(directory(), signal),
  );

  const branchLabel = createMemo(() => {
    if (status.error) return ctx.t("scm.noRepoTitle");
    const value = status.latest;
    if (!value) return ctx.t("scm.detecting");
    if (value.detached) return ctx.t("graph.detached");
    const counts = [
      value.ahead > 0 ? `↑${value.ahead}` : "",
      value.behind > 0 ? `↓${value.behind}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    return counts
      ? `${value.branch ?? ctx.t("graph.detached")} ${counts}`
      : (value.branch ?? ctx.t("graph.detached"));
  });

  const chooseRepo = async () => {
    const path = await pickRepository(ctx, ctx.t("scm.chooseRepo"));
    if (path) {
      setRepoFor(props.session.key, path);
      setRefresh((value) => value + 1);
    }
  };

  const ready = () => !!status.latest && !status.error;

  const nearby = createLatest(
    () => `${directory()}#${refresh()}`,
    (_key, signal) => api.repos(directory(), signal),
  );

  const openPath = (path: string) => {
    const clean = path.trim();
    if (!clean) return;
    setRepoFor(props.session.key, clean);
    setRefresh((value) => value + 1);
  };

  const groups = createMemo(() => {
    const files = status.latest?.files ?? [];
    return [
      {
        key: "conflict",
        title: ctx.t("scm.conflicts"),
        files: files.filter((file) => file.kind === "conflict"),
      },
      {
        key: "staged",
        title: ctx.t("scm.staged"),
        files: files.filter((file) => file.staged && file.kind !== "conflict"),
      },
      {
        key: "changes",
        title: ctx.t("scm.changes"),
        files: files.filter(
          (file) => file.unstaged && file.kind !== "untracked" && file.kind !== "conflict",
        ),
      },
      {
        key: "untracked",
        title: ctx.t("scm.untracked"),
        files: files.filter((file) => file.kind === "untracked"),
      },
    ].filter((group) => group.files.length > 0);
  });

  const stagedCount = createMemo(
    () => (status.latest?.files ?? []).filter((file) => file.staged).length,
  );

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await task();
      setRefresh((value) => value + 1);
    } catch (error) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("error.title"),
        description: describeError(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const stageFile = (file: FileStatus) => run(() => api.stage(directory(), [file.path]));
  const unstageFile = (file: FileStatus) => run(() => api.unstage(directory(), [file.path]));

  const discardFile = async (file: FileStatus) => {
    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("scm.discard"),
      description: ctx.t("scm.discardConfirm"),
      confirm: ctx.t("scm.discard"),
      danger: true,
    });
    if (confirmed) await run(() => api.discard(directory(), [file.path], file.staged));
  };

  const openDiff = async (path: string) => {
    const live = changes();
    if (directory() === props.session.directory && live.status === "active") {
      live.value.focus(props.session, path);
      return;
    }

    try {
      const result = await api.diff({ directory: directory(), mode: "working", path });
      ctx.dialogs.open((dialog) => (
        <ui.Dialog
          title={path}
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
    } catch (error) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("error.title"),
        description: describeError(error),
      });
    }
  };

  const commit = async () => {
    const text = message().trim();
    if (!text) return;
    await run(async () => {
      await api.commitChanges(directory(), text, amend());
      setMessage("");
      setAmend(false);
    });
  };

  const commitAndPush = async () => {
    const text = message().trim();
    if (!text) return;
    await run(async () => {
      await api.commitChanges(directory(), text, amend());
      await api.push(directory());
      setMessage("");
      setAmend(false);
    });
  };

  const pickBranch = async () => {
    const list = await api.branches(directory());
    const options = [
      ...list.local.map((branch) => ({
        title: branch.name,
        group: ctx.t("scm.localBranches"),
        value: branch.name,
        ...(branch.upstream ? { description: branch.upstream } : {}),
      })),
      ...list.remote.map((branch) => ({
        title: branch.name,
        group: ctx.t("scm.remoteBranches"),
        value: branch.name,
      })),
    ];
    const current = status.latest?.branch;
    const selected = await ctx.dialogs.select<string>({
      title: ctx.t("scm.branchPicker"),
      options,
      ...(current ? { current } : {}),
    });
    if (!selected) return;

    const remote = list.remote.find((branch) => branch.name === selected);
    if (remote) {
      const local = selected.split("/").slice(1).join("/") || selected;
      await run(() => api.createBranch(directory(), local, selected));
    } else {
      await run(() => api.checkout(directory(), selected));
    }
  };

  const undoLastCommit = async () => {
    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("scm.undo"),
      description: ctx.t("scm.undoConfirm"),
      confirm: ctx.t("scm.undo"),
      danger: true,
    });
    if (confirmed) await run(() => api.undoCommit(directory()));
  };

  const resolveFile = async (path: string) => {
    const strategy = await ctx.dialogs.select<string>({
      title: ctx.t("scm.resolve"),
      options: [
        { value: "ours", title: ctx.t("scm.resolveOurs") },
        { value: "theirs", title: ctx.t("scm.resolveTheirs") },
        { value: "both", title: ctx.t("scm.resolveBoth") },
      ],
    });
    if (strategy === "ours" || strategy === "theirs" || strategy === "both") {
      await run(() => api.resolve(directory(), path, strategy));
    }
  };

  const openStashes = async () => {
    const result = await api.stashes(directory());
    if (result.stashes.length === 0) {
      ctx.toast.show({ title: ctx.t("scm.noStashes") });
      return;
    }

    const ref = await ctx.dialogs.select<string>({
      title: ctx.t("scm.stashes"),
      options: result.stashes.map((stash) => ({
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

  const openRemotes = async () => {
    const result = await api.remotes(directory());
    const choice = await ctx.dialogs.select<string>({
      title: ctx.t("scm.remotes"),
      options: [
        ...result.remotes.map((remote) => ({
          title: remote.name,
          description: remote.fetchUrl,
          value: remote.name,
        })),
        { title: ctx.t("scm.addRemote"), value: "__add__" },
      ],
    });
    if (!choice) return;

    if (choice === "__add__") {
      const name = await ctx.dialogs.prompt({ title: ctx.t("scm.remoteName") });
      if (!name) return;
      const url = await ctx.dialogs.prompt({ title: ctx.t("scm.remoteUrl") });
      if (url) await run(() => api.addRemote(directory(), name, url));
      return;
    }

    const confirmed = await ctx.dialogs.confirm({
      title: ctx.t("scm.remotes"),
      description: ctx.t("scm.removeRemoteConfirm"),
      danger: true,
    });
    if (confirmed) await run(() => api.removeRemote(directory(), choice));
  };

  const cloneRepository = async () => {
    const url = await ctx.dialogs.prompt({
      title: ctx.t("scm.cloneUrl"),
      placeholder: "https://github.com/org/repo.git",
    });
    if (!url) return;

    let destination: string | undefined;
    if (ctx.desktop) {
      const [parent] = await ctx.desktop.pick({
        directory: true,
        title: ctx.t("scm.cloneParent"),
      });
      if (!parent) return;
      const name =
        url
          .replace(/\/+$/, "")
          .split(/[\\/:]/)
          .pop()
          ?.replace(/\.git$/, "") || "repository";
      destination = `${parent.replace(/[\\/]+$/, "")}/${name}`;
    } else {
      destination = await ctx.dialogs.prompt({ title: ctx.t("scm.cloneParent") });
    }
    if (!destination) return;

    await run(async () => {
      await api.clone(url, destination);
      setRepoFor(props.session.key, destination);
    });
  };

  const scmMenu = async () => {
    const action = await ctx.dialogs.select<string>({
      title: ctx.t("scm.more"),
      options: [
        { value: "stash", title: ctx.t("scm.menu.stash") },
        { value: "stashes", title: ctx.t("scm.menu.stashes") },
        { value: "force-push", title: ctx.t("scm.menu.forcePush") },
        { value: "remotes", title: ctx.t("scm.menu.remotes") },
        { value: "delete-tag", title: ctx.t("scm.menu.deleteTag") },
        { value: "new-branch", title: ctx.t("scm.menu.newBranch") },
        { value: "delete-branch", title: ctx.t("scm.menu.deleteBranch") },
        { value: "rename-branch", title: ctx.t("scm.menu.renameBranch") },
        { value: "sync", title: ctx.t("scm.menu.sync") },
        { value: "publish", title: ctx.t("scm.menu.publish") },
        { value: "graph", title: ctx.t("scm.menu.graph") },
        { value: "checkout", title: ctx.t("scm.menu.checkout") },
        { value: "commit-all", title: ctx.t("scm.menu.commitAll") },
        { value: "discard-all", title: ctx.t("scm.menu.discardAll") },
        { value: "clone", title: ctx.t("scm.menu.clone") },
      ],
    });
    if (!action) return;

    if (action === "stash") {
      const message = await ctx.dialogs.prompt({ title: ctx.t("scm.stashPrompt") });
      await run(() => api.stash(directory(), message));
      return;
    }
    if (action === "stashes") {
      await openStashes();
      return;
    }
    if (action === "force-push") {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("scm.menu.forcePush"),
        description: ctx.t("scm.forcePushConfirm"),
        danger: true,
      });
      if (confirmed) await run(() => api.pushForce(directory()));
      return;
    }
    if (action === "remotes") await openRemotes();
    if (action === "delete-tag") {
      const list = await api.branches(directory());
      if (list.tags.length === 0) {
        ctx.toast.show({ title: ctx.t("scm.noTags") });
        return;
      }
      const tag = await ctx.dialogs.select<string>({
        title: ctx.t("scm.tagPicker"),
        options: list.tags.map((item) => ({ title: item.name, value: item.name })),
      });
      if (!tag) return;
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("scm.menu.deleteTag"),
        description: tag,
        danger: true,
      });
      if (confirmed) await run(() => api.deleteTag(directory(), tag));
      return;
    }
    if (action === "new-branch") {
      const name = await ctx.dialogs.prompt({ title: ctx.t("scm.newBranchPrompt") });
      if (name) await run(() => api.createBranch(directory(), name));
      return;
    }
    if (action === "delete-branch") {
      const list = await api.branches(directory());
      const current = status.latest?.branch;
      const candidates = list.local.filter((branch) => branch.name !== current);
      if (candidates.length === 0) {
        ctx.toast.show({ title: ctx.t("scm.noBranches") });
        return;
      }
      const branch = await ctx.dialogs.select<string>({
        title: ctx.t("scm.menu.deleteBranch"),
        options: candidates.map((item) => ({ title: item.name, value: item.name })),
      });
      if (!branch) return;
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("scm.menu.deleteBranch"),
        description: ctx.t("scm.deleteBranchConfirm"),
        danger: true,
      });
      if (confirmed) await run(() => api.deleteBranch(directory(), branch, true));
      return;
    }
    if (action === "rename-branch") {
      const name = await ctx.dialogs.prompt({
        title: ctx.t("scm.renameBranchPrompt"),
        placeholder: status.latest?.branch ?? "",
      });
      const current = status.latest?.branch;
      if (name && current) await run(() => api.renameBranch(directory(), current, name));
      return;
    }
    if (action === "sync") {
      await run(async () => {
        const stored = ctx.stores.prefs.value.pullMode;
        const mode = stored === "rebase" || stored === "merge" ? stored : "ff-only";
        await api.pull(directory(), mode);
        await api.push(directory());
      });
      return;
    }
    if (action === "publish") {
      await run(() => api.publish(directory()));
    }
    if (action === "graph") {
      ctx.layout.open(`${ctx.id}:graph`, props.session, { background: true });
    }
    if (action === "checkout") {
      const ref = await ctx.dialogs.prompt({
        title: ctx.t("scm.menu.checkout"),
        placeholder: ctx.t("scm.refLabel"),
      });
      if (ref) await run(() => api.checkout(directory(), ref));
      return;
    }
    if (action === "commit-all") {
      const text = await ctx.dialogs.prompt({ title: ctx.t("scm.commitPlaceholder") });
      if (!text) return;
      await run(async () => {
        await api.stageAll(directory());
        await api.commitChanges(directory(), text);
      });
      return;
    }
    if (action === "discard-all") {
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("scm.menu.discardAll"),
        description: ctx.t("scm.discardAllConfirm"),
        danger: true,
      });
      if (!confirmed) return;
      const files = status.latest?.files ?? [];
      if (files.length > 0) {
        await run(() =>
          api.discard(
            directory(),
            files.map((file) => file.path),
            true,
          ),
        );
      }
      return;
    }
    if (action === "clone") {
      await cloneRepository();
    }
  };

  const openHistory = (path: string) => {
    setGraphPath(path);
    ctx.layout.open(`${ctx.id}:graph`, props.session, { background: true });
  };

  const openBlame = async (path: string) => {
    try {
      const result = await api.blame(directory(), path);
      ctx.dialogs.open((dialog) => (
        <ui.Dialog
          title={ctx.t("scm.blame")}
          size="x-large"
          footer={
            <ui.Button variant="contrast" onClick={dialog.close}>
              {ctx.t("scm.close")}
            </ui.Button>
          }
        >
          <div style="max-height:60vh;overflow:auto;font-family:monospace;font-size:11px;white-space:pre">
            {result.lines
              .map(
                (line) =>
                  `${String(line.line).padStart(4)} ${line.sha.slice(0, 7)} ${line.author.padEnd(12).slice(0, 12)} ${line.text}`,
              )
              .join("\n")}
          </div>
        </ui.Dialog>
      ));
    } catch (error) {
      ctx.toast.show({
        variant: "error",
        title: ctx.t("error.title"),
        description: describeError(error),
      });
    }
  };

  return (
    <div style="display:flex;flex-direction:column;height:100%;min-height:0">
      <div style="display:flex;align-items:center;gap:4px;padding:8px;border-bottom:1px solid var(--v2-border-weak, #8883)">
        <ui.Icon name="branch" size="small" />
        <button
          type="button"
          style="flex:1;min-width:0;display:flex;align-items:center;gap:4px;background:none;border:0;padding:0;color:inherit;text-align:left;cursor:pointer;font-weight:600"
          title={ctx.t("scm.checkout")}
          onClick={() => (ready() ? void pickBranch() : void chooseRepo())}
        >
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            {branchLabel()}
          </span>
        </button>
        <ui.IconButton
          icon="folder"
          label={ctx.t("scm.chooseRepo")}
          size="small"
          variant="ghost"
          onClick={() => void chooseRepo()}
        />
        <ui.IconButton
          icon="refresh"
          label={ctx.t("scm.refresh")}
          size="small"
          variant="ghost"
          disabled={busy()}
          onClick={() => setRefresh((value) => value + 1)}
        />
        <ui.IconButton
          icon="cloud-upload"
          label={ctx.t("scm.fetch")}
          size="small"
          variant="ghost"
          disabled={busy() || !ready()}
          onClick={() => void run(() => api.fetch(directory()))}
        />
        <ui.IconButton
          icon="arrow-down-to-line"
          label={ctx.t("scm.pull")}
          size="small"
          variant="ghost"
          disabled={busy() || !ready()}
          onClick={() => {
            const stored = ctx.stores.prefs.value.pullMode;
            const mode = stored === "rebase" || stored === "merge" ? stored : "ff-only";
            void run(() => api.pull(directory(), mode));
          }}
        />
        <ui.IconButton
          icon="arrow-up"
          label={ctx.t("scm.push")}
          size="small"
          variant="ghost"
          disabled={busy() || !ready()}
          onClick={() => void run(() => api.push(directory()))}
        />
        <ui.IconButton
          icon="outline-dots"
          label={ctx.t("scm.more")}
          size="small"
          variant="ghost"
          disabled={busy() || !ready()}
          onClick={() => void scmMenu()}
        />
      </div>

      <div style="flex:1;min-height:0;overflow:auto">
        <Show
          when={ready()}
          fallback={
            <div style="padding:16px;display:flex;justify-content:center">
              <Show
                when={status.error}
                fallback={<ui.Loader size="small" />}
                children={
                  <div style="display:flex;flex-direction:column;gap:10px;text-align:left;max-width:320px;width:100%">
                    <div style="font-size:12px;opacity:.75;text-align:center">
                      {ctx.t("scm.noRepoTitle")}
                    </div>
                    <div style="font-size:11px;opacity:.55;text-align:center">
                      {ctx.t("scm.notRepo")}
                    </div>
                    <Show when={(nearby.latest?.repos.length ?? 0) > 0}>
                      <ui.Select
                        label={ctx.t("scm.nearbyRepos")}
                        value={undefined}
                        placeholder={ctx.t("scm.nearbyRepos")}
                        options={(nearby.latest?.repos ?? []).map((repo) => ({
                          value: repo,
                          label: repo,
                        }))}
                        onChange={(path) => openPath(path)}
                      />
                    </Show>
                    <ui.TextInput
                      label={ctx.t("scm.repoPath")}
                      value={manual()}
                      onInput={setManual}
                      onSubmit={openPath}
                      placeholder="D:/WorkSpace/Code/OCView"
                    />
                    <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap">
                      <ui.Button variant="contrast" size="small" onClick={() => openPath(manual())}>
                        {ctx.t("scm.openPath")}
                      </ui.Button>
                      <ui.Button variant="neutral" size="small" onClick={() => void chooseRepo()}>
                        {ctx.t("scm.chooseRepo")}
                      </ui.Button>
                      <ui.Button
                        variant="ghost"
                        size="small"
                        onClick={() => void cloneRepository()}
                      >
                        {ctx.t("scm.menu.clone")}
                      </ui.Button>
                    </div>
                  </div>
                }
              />
            </div>
          }
        >
          <Show
            when={groups().length > 0}
            fallback={
              <div style="padding:16px;font-size:12px;opacity:.7">{ctx.t("scm.empty")}</div>
            }
          >
            <For each={groups()}>
              {(group) => (
                <div>
                  <div style="display:flex;align-items:center;gap:6px;padding:6px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.04em;opacity:.65">
                    <span style="flex:1">{group.title}</span>
                    <span>{group.files.length}</span>
                    <Show when={group.key === "staged"}>
                      <ui.IconButton
                        icon="minus"
                        label={ctx.t("scm.unstageAll")}
                        size="small"
                        variant="ghost"
                        disabled={busy()}
                        onClick={() => void run(() => api.unstageAll(directory()))}
                      />
                    </Show>
                    <Show when={group.key === "changes" || group.key === "untracked"}>
                      <ui.IconButton
                        icon="plus"
                        label={ctx.t("scm.stageAll")}
                        size="small"
                        variant="ghost"
                        disabled={busy()}
                        onClick={() => void run(() => api.stageAll(directory()))}
                      />
                    </Show>
                  </div>
                  <For each={group.files}>
                    {(file) => (
                      <div style="display:flex;align-items:center;gap:6px;padding:3px 8px">
                        <button
                          type="button"
                          style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;background:none;border:0;padding:0;color:inherit;text-align:left;cursor:pointer"
                          onClick={() => void openDiff(file.path)}
                          title={file.path}
                        >
                          <ui.Icon name="file-document" size="small" />
                          <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px">
                            {file.path}
                          </span>
                          <span style="font-size:10px;opacity:.55;font-family:monospace">
                            {file.index}
                            {file.worktree}
                          </span>
                        </button>

                        <Show when={file.kind !== "untracked"}>
                          <ui.IconButton
                            icon="clock"
                            label={ctx.t("scm.history")}
                            size="small"
                            variant="ghost"
                            onClick={() => openHistory(file.path)}
                          />
                          <ui.IconButton
                            icon="glasses"
                            label={ctx.t("scm.blame")}
                            size="small"
                            variant="ghost"
                            onClick={() => void openBlame(file.path)}
                          />
                        </Show>

                        <Show when={group.key === "staged"}>
                          <ui.IconButton
                            icon="minus"
                            label={ctx.t("scm.unstage")}
                            size="small"
                            variant="ghost"
                            disabled={busy()}
                            onClick={() => void unstageFile(file)}
                          />
                        </Show>

                        <Show when={group.key === "conflict"}>
                          <ui.IconButton
                            icon="check"
                            label={ctx.t("scm.resolve")}
                            size="small"
                            variant="ghost"
                            disabled={busy()}
                            onClick={() => void resolveFile(file.path)}
                          />
                        </Show>

                        <Show when={group.key !== "staged"}>
                          <ui.IconButton
                            icon="plus"
                            label={ctx.t("scm.stage")}
                            size="small"
                            variant="ghost"
                            disabled={busy()}
                            onClick={() => void stageFile(file)}
                          />
                          <ui.IconButton
                            icon="trash"
                            label={ctx.t("scm.discard")}
                            size="small"
                            variant="ghost"
                            disabled={busy()}
                            onClick={() => void discardFile(file)}
                          />
                        </Show>
                      </div>
                    )}
                  </For>
                </div>
              )}
            </For>
          </Show>
        </Show>
      </div>

      <Show when={ready()}>
        <div style="display:flex;flex-direction:column;gap:6px;padding:8px;border-top:1px solid var(--v2-border-weak, #8883)">
          <div style="display:flex;align-items:center;gap:8px">
            <ui.Switch label={ctx.t("scm.amend")} checked={amend()} onChange={setAmend} />
            <span style="flex:1" />
            <ui.Button
              variant="ghost"
              size="small"
              disabled={busy()}
              onClick={() => void undoLastCommit()}
            >
              {ctx.t("scm.undo")}
            </ui.Button>
          </div>
          <ui.TextInput
            label={ctx.t("scm.commitPlaceholder")}
            value={message()}
            onInput={setMessage}
            onSubmit={() => void commit()}
          />
          <div style="display:flex;gap:6px">
            <ui.Button
              variant="contrast"
              disabled={busy() || message().trim().length === 0 || stagedCount() === 0}
              busy={busy()}
              onClick={() => void commit()}
            >
              {ctx.t("scm.commit")}
              <Show when={stagedCount() > 0}> {`(${stagedCount()})`}</Show>
            </ui.Button>
            <ui.Button
              variant="neutral"
              disabled={busy() || message().trim().length === 0 || stagedCount() === 0}
              onClick={() => void commitAndPush()}
            >
              {ctx.t("scm.commitAndPush")}
            </ui.Button>
          </div>
        </div>
      </Show>
    </div>
  );
}
