import type { Context } from "@opencode/plugin/gui";
import { createSignal } from "solid-js";

const [overrides, setOverrides] = createSignal<Record<string, string>>({});

export function repoFor(sessionKey: string, fallback: string): string {
  return overrides()[sessionKey] ?? fallback;
}

export function setRepoFor(sessionKey: string, directory: string): void {
  setOverrides((current) => ({ ...current, [sessionKey]: directory }));
}

export async function pickRepository(ctx: Context, title: string): Promise<string | undefined> {
  if (ctx.desktop) {
    const [directory] = await ctx.desktop.pick({ directory: true, title });
    return directory;
  }
  return await ctx.dialogs.prompt({ title, placeholder: "C:/path/to/repo" });
}
