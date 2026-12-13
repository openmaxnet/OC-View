# OCView

Git source control and commit graph for OpenCode Desktop.

- **Docs**: [Docs/README.md](./Docs/README.md)
- **Status**: M0–M5 complete; M6 complete except publishing. Verified in OpenCode **v2.5.1**.
- **Plugin id**: `ocview`
- **Parts**: server (`.`), rpc (`./rpc`), gui (`./gui-experimental`)

## What works

- OCView sidebar: one panel with two tabs — Source Control and Git Graph.
- The panel always reads the **current session workspace**. If that directory is not a Git repository, it says so instead of guessing another folder.
- Source Control tab: grouped changes (conflicts / staged / changes / untracked), per-file and bulk stage / unstage, discard, commit, amend, undo last commit, commit all, discard all.
- Conflict resolution: keep ours / theirs / both, then stage the result.
- Git Graph tab: lane layout, refs, pagination, virtual scrolling, commit detail, search, branch / author / path / date filters, uncommitted-changes shortcut, right-click commit actions.
- Commit actions: checkout, create branch, create tag, cherry-pick, revert, merge, rebase, soft/hard reset, compare with working tree, copy SHA / subject.
- Branch picker: local and remote branches; picking a remote branch creates a local tracking branch.
- Branch create / delete / rename, tag create / delete, fetch, pull, push, force push (with lease), publish, stash push / apply / pop / drop. Sync and commit actions live in the `⋯` menu, not as extra header buttons.
- Checkout to any branch, tag, or commit.
- Remote management: list, add, remove.
- File history and blame from the Source Control file row.
- Settings page: pull strategy, destructive-action confirmation, graph palette (default / colorblind friendly).
- Agent tools: `git_status`, `git_diff`, `git_log`, `git_stage`, `git_unstage`, `git_commit`, `git_checkout`, `git_push`, `git_pull`, `git_reset` (push and hard reset ask for permission).
- Slash commands: `/git-status`, `/git-diff`, `/git-commit`.
- Titlebar branch pill with ahead / behind.
- Deep links into the app's own diff view through the `Changes` contract.
- Live refresh from the RPC `changed` event and `filesystem.changed` / `vcs.branch.updated`.

## Develop

```bash
pnpm install
pnpm check        # boundaries -> typecheck -> lint -> test -> build
pnpm dev          # vite build --watch, reloads the GUI in every window
```

Build output: `dist/gui-experimental.cjs` (single CommonJS file, ~26 KB).

## Load in OpenCode Desktop

Add the plugin directory to the **global** config, because the desktop app reads
GUI parts only from `opencode.json(c)`:

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["C:/Users/wen/dev/OCView"]
}
```

Restart the OpenCode service if the server part changed:

```bash
opencode service restart
```

Then open the command palette and run **Open Source Control** or
**Open Git Graph**, or use the side panel **+** menu.

## Version notes

| Package | Version | Why |
|---|---|---|
| `@opencode/plugin` | 2.5.1 | must match the target OpenCode release |
| `effect` | 4.1.0 | matches the SDK dependency |
| `solid-js` | 1.9.21 | OpenCode and `vite-plugin-solid@2` run Solid 1.x |
| `vite` | 8.4.2 | supported by the GUI preset |
| `typescript` | 7.0.2 | type check only |
| `vitest` | 5.1.2 | test runner |
| `@biomejs/biome` | 2.6.10 | 2.6.11 has no `cli-win32-x64` binary |

See [Docs/10-tech-stack.md](./Docs/10-tech-stack.md) for the compatibility matrix.

## Tests

```bash
pnpm test
pnpm coverage
```

- `src/git/*.test.ts`: porcelain v2, log parsing, lane layout.
- `src/git/integration.test.ts`: real temporary repositories (commit, stage, merge, checkout).
- `src/rpc.test.ts`, `src/index.test.ts`: contract and plugin entry shape.

## License

MIT
