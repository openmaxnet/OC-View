import { readdir, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

async function hasGit(directory: string): Promise<boolean> {
  try {
    const info = await stat(join(directory, ".git"));
    return info.isDirectory() || info.isFile();
  } catch {
    return false;
  }
}

async function childRepos(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const repos: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = join(directory, entry.name);
    if (await hasGit(full)) repos.push(full);
    if (repos.length >= 20) break;
  }
  return repos;
}

/**
 * Finds likely repositories around a directory: the directory itself, its
 * parents, and its immediate subdirectories. This lets the panel recover when
 * the OpenCode session directory is a scratch folder next to the real repo.
 */
export async function discoverRepos(directory: string): Promise<string[]> {
  const found = new Set<string>();
  let current = resolve(directory);

  for (let depth = 0; depth < 3; depth++) {
    if (await hasGit(current)) found.add(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  for (const repo of await childRepos(resolve(directory))) found.add(repo);
  for (const repo of await childRepos(dirname(resolve(directory)))) found.add(repo);

  return [...found].slice(0, 20);
}
