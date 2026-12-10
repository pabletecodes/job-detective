import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { SettingsError, uiSettings } from "./settings";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "ui-settings-"));
  await writeFile(join(root, "package.json"), "{}");
  await mkdir(join(root, "ui"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("reads DATA_DIR and the other settings from the .env at the repo root, also when started from ui/", async () => {
  await writeFile(join(root, ".env"), "DATA_DIR=/data/job-search\nLLM_MODEL=ollama:qwen3:8b\n");

  const settings = await uiSettings({}, join(root, "ui"));

  expect(settings.dataDir).toBe("/data/job-search");
  expect(settings.env.LLM_MODEL).toBe("ollama:qwen3:8b");
});

it("lets the environment override .env, and resolves a relative DATA_DIR from the repo root", async () => {
  await writeFile(join(root, ".env"), "DATA_DIR=/data/job-search\n");

  const settings = await uiSettings({ DATA_DIR: "../job-search-data" }, root);

  expect(settings.dataDir).toBe(join(root, "..", "job-search-data"));
});

it("fails with a clear error when DATA_DIR is missing", async () => {
  const missing = uiSettings({ LLM_MODEL: "ollama:qwen3:8b" }, root);

  await expect(missing).rejects.toBeInstanceOf(SettingsError);
  await expect(missing).rejects.toThrow(/DATA_DIR is not set/);
});
