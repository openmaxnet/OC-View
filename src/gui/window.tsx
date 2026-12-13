import {
  Command,
  type Command as CommandSpec,
  createLatest,
  MenuItem,
  type MenuItem as MenuItemSpec,
  Panel,
  type PanelTab,
  type Plugin,
  SettingsPage,
  Slot,
  TitlebarItem,
  type TitlebarItem as TitlebarItemSpec,
} from "@opencode/plugin/gui";
import { Git } from "../rpc.js";
import { createGitApi } from "./api.js";
import type { definition } from "./definition.js";
import { GraphPanel } from "./graph.js";
import { ScmPanel } from "./scm.js";
import { OcViewSettings } from "./settings.js";
import { bumpChangeVersion } from "./state.js";

export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  const api = createGitApi(ctx);

  const openScm = () => {
    const session = ctx.sessions.current();
    if (session) ctx.layout.open(`${ctx.id}:scm`, session, { background: true });
  };

  const openGraph = () => {
    const session = ctx.sessions.current();
    if (session) ctx.layout.open(`${ctx.id}:graph`, session, { background: true });
  };

  const scmTab: PanelTab = {
    id: "scm",
    get title() {
      return ctx.t("panel.scm");
    },
    closable: "compact",
    fallback: true,
  };

  const graphTab: PanelTab = {
    id: "graph",
    get title() {
      return ctx.t("panel.graph");
    },
    closable: "compact",
    fallback: true,
  };

  ctx.add(Panel, {
    id: "git",
    region: "side",
    width: 480,
    mobile: {
      get title() {
        return ctx.t("panel.ocview");
      },
      order: 40,
      kind: "menu",
      icon: "branch",
    },
    list: (input) =>
      input.open.includes("scm") || input.open.includes("graph") ? [scmTab, graphTab] : [],
    render: (props) =>
      props.tab.id === "graph" ? (
        <GraphPanel tab={props.tab} session={props.session} screen={props.screen} />
      ) : (
        <ScmPanel tab={props.tab} session={props.session} screen={props.screen} />
      ),
  });

  ctx.add(SettingsPage, {
    id: "ocview",
    icon: "branch",
    get title() {
      return ctx.t("settings.title");
    },
    get entries() {
      return [
        { id: "pull-mode", title: ctx.t("settings.pullMode") },
        { id: "confirm", title: ctx.t("settings.confirm") },
      ];
    },
    render: () => <OcViewSettings />,
  });

  ctx.add(Slot, {
    at: "session.header",
    render: (input) => (
      <ctx.ui.IconButton
        icon="branch"
        label={ctx.t("panel.scm")}
        size="small"
        variant="ghost"
        onClick={() => ctx.layout.open(`${ctx.id}:scm`, input.session, { background: true })}
      />
    ),
  });

  ctx.add(
    Command,
    (): CommandSpec => ({
      id: "openScm",
      title: ctx.t("command.openScm"),
      keywords: "git source control changes",
      group: ctx.t("group.git"),
      section: "navigation",
      bind: "mod+shift+g",
      enabled: !!ctx.sessions.current(),
      run: openScm,
    }),
  );

  ctx.add(
    Command,
    (): CommandSpec => ({
      id: "openGraph",
      title: ctx.t("command.openGraph"),
      keywords: "git graph history log commits",
      group: ctx.t("group.git"),
      section: "navigation",
      bind: "mod+shift+h",
      enabled: !!ctx.sessions.current(),
      run: openGraph,
    }),
  );

  ctx.add(MenuItem, (): MenuItemSpec => {
    const session = ctx.sessions.current();
    return {
      menu: "session.panel",
      id: "open-ocview",
      title: ctx.t("menu.open"),
      icon: "branch",
      keybind: `${ctx.id}.openScm`,
      opened: !!session && ctx.layout.state(`${ctx.id}:scm`, session) !== "closed",
      run: openScm,
    };
  });

  const info = createLatest(
    () => ctx.sessions.current()?.directory,
    (directory, signal) => api.info(directory, signal),
  );

  ctx.add(TitlebarItem, (): TitlebarItemSpec => {
    const value = info.latest;
    const counts = value
      ? [value.ahead > 0 ? `↑${value.ahead}` : "", value.behind > 0 ? `↓${value.behind}` : ""]
          .filter(Boolean)
          .join(" ")
      : "";
    const name = value ? (value.branch ?? ctx.t("graph.detached")) : ctx.t("panel.scm");

    return {
      id: "branch",
      label: counts ? `${name} ${counts}` : name,
      icon: "branch",
      title: ctx.t("titlebar.branch"),
      run: openScm,
    };
  });

  const off = ctx.client.rpc(Git).events.on("changed", () => bumpChangeVersion());
  return () => off();
};
