import { createSignal } from "solid-js";

export const [changeVersion, setChangeVersion] = createSignal(0);

export function bumpChangeVersion(): void {
  setChangeVersion((value) => value + 1);
}

export const [graphPath, setGraphPath] = createSignal<string | null>(null);
