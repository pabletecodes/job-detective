import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { readSettings } from "../../src/wiring/settings.js";

type Env = Record<string, string | undefined>;

// What every route handler runs with: the data directory and the settings Research Runs are built from.
export type UiSettings = { dataDir: string; env: Env };

// A setting the UI can't run without is missing. Its message tells the job seeker what to set.
export class SettingsError extends Error {}

// The settings come from the environment, over the `.env` file at the repo root: the nearest folder,
// from `cwd` up, holding a package.json, so `next start ui` from the repo root and `next dev` from `ui/` agree.
// A relative DATA_DIR is resolved from the repo root.
export async function uiSettings(env: Env = process.env, cwd = process.cwd()): Promise<UiSettings> {
  const root = await repoRoot(cwd);
  const settings = await readSettings(env, root);
  const dataDir = settings.DATA_DIR?.trim();
  if (!dataDir) {
    throw new SettingsError(
      "DATA_DIR is not set. Set it in .env to a local clone of your private data repo (see .env.example).",
    );
  }
  return { dataDir: resolve(root, dataDir), env: settings };
}

async function repoRoot(cwd: string): Promise<string> {
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    if (await exists(join(dir, "package.json"))) return dir;
    if (dirname(dir) === dir) return resolve(cwd);
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}
