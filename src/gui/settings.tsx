import { usePlugin } from "@opencode/plugin/gui";
import type { definition } from "./definition.js";

export function OcViewSettings() {
  const ctx = usePlugin<typeof definition>();
  const ui = ctx.ui;
  const prefs = () => ctx.stores.prefs.value;

  return (
    <ui.SettingsLayout title={ctx.t("settings.title")} description={ctx.t("settings.description")}>
      <ui.SettingsSection title={ctx.t("settings.behavior")}>
        <ui.SettingsRow
          id="pull-mode"
          title={ctx.t("settings.pullMode")}
          description={ctx.t("settings.pullMode.description")}
        >
          <ui.Select
            label={ctx.t("settings.pullMode")}
            value={prefs().pullMode}
            options={[
              { value: "ff-only", label: ctx.t("settings.ffOnly") },
              { value: "rebase", label: ctx.t("settings.rebase") },
              { value: "merge", label: ctx.t("settings.merge") },
            ]}
            onChange={(value) =>
              ctx.stores.prefs.update((draft) => {
                draft.pullMode = value;
              })
            }
          />
        </ui.SettingsRow>

        <ui.SettingsRow
          id="confirm"
          title={ctx.t("settings.confirm")}
          description={ctx.t("settings.confirm.description")}
        >
          <ui.Switch
            label={ctx.t("settings.confirm")}
            hideLabel
            checked={prefs().confirmDestructive}
            onChange={(value) =>
              ctx.stores.prefs.update((draft) => {
                draft.confirmDestructive = value;
              })
            }
          />
        </ui.SettingsRow>

        <ui.SettingsRow
          id="graph-palette"
          title={ctx.t("settings.graphPalette")}
          description={ctx.t("settings.graphPalette.description")}
        >
          <ui.Select
            label={ctx.t("settings.graphPalette")}
            value={prefs().graphPalette}
            options={[
              { value: "default", label: ctx.t("settings.paletteDefault") },
              { value: "colorblind", label: ctx.t("settings.paletteColorblind") },
            ]}
            onChange={(value) =>
              ctx.stores.prefs.update((draft) => {
                draft.graphPalette = value;
              })
            }
          />
        </ui.SettingsRow>
      </ui.SettingsSection>
    </ui.SettingsLayout>
  );
}
