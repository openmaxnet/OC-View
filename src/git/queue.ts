const locks = new Map<string, Promise<unknown>>();

/**
 * Runs `task` after every earlier task for the same repository root.
 * Git writes share `.git/index.lock`, so they must not overlap.
 */
export function serialize<T>(repoRoot: string, task: () => Promise<T>): Promise<T> {
  const previous = locks.get(repoRoot) ?? Promise.resolve();
  const next = previous.then(task, task);
  locks.set(
    repoRoot,
    next.catch(() => undefined),
  );
  return next;
}
