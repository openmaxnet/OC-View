import type { Context } from "@opencode/plugin/gui";
import { createSignal } from "solid-js";

const STORAGE_KEY = "ocview.repositories";

function load(): Record<string, string> {
  if (typeof localStorage === "undefined") return {};
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (!value) return {};
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

const [overrides, setOverrides] = createSignal<Record<string, string>>(load());

export function repoFor(sessionKey: string, fallback: string): string {
  return overrides()[sessionKey] ?? fallback;
}

export function setRepoFor(sessionKey: string, directory: string): void {
  setOverrides((current) => {
    const next = { ...current, [sessionKey]: directory };
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Persistence is best-effort; the in-memory selection still applies.
      }
    }
    return next;
  });
}

export async function pickRepository(ctx: Context, title: string): Promise<string | undefined> {
  if (ctx.desktop) {
    const [directory] = await ctx.desktop.pick({ directory: true, title });
    return directory;
  }
  return await ctx.dialogs.prompt({ title, placeholder: "C:/path/to/repo" });
}
