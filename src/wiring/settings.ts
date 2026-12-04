import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseEnv } from "node:util";

// The settings every entry point builds its context from: the environment, over the .env file in `dir`.
// With no .env file, the environment alone.
export async function readSettings(env: Record<string, string | undefined>, dir: string): Promise<Record<string, string | undefined>> {
  return { ...(await readEnvFile(dir)), ...env };
}

async function readEnvFile(dir: string): Promise<Record<string, string>> {
  try {
    return parseEnv(await readFile(join(dir, ".env"), "utf8")) as Record<string, string>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}
