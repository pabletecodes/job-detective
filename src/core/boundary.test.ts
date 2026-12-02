import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

const coreDir = import.meta.dirname;

it("the core never imports from the CLI, the wiring or the adapters", async () => {
  const files = (await readdir(coreDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
  expect(files.length).toBeGreaterThan(0);

  const offenders: string[] = [];
  for (const file of files) {
    const source = await readFile(join(coreDir, file), "utf8");
    if (/\b(?:from|import)\s*\(?\s*["'][^"']*\/(?:cli|wiring|adapters)\//.test(source)) {
      offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});

it("the core never reads environment variables", async () => {
  const files = (await readdir(coreDir, { recursive: true })).filter((f) => f.endsWith(".ts"));

  const offenders: string[] = [];
  for (const file of files) {
    const source = await readFile(join(coreDir, file), "utf8");
    if (/\bprocess\s*\.\s*env\b|\bimport\.meta\.env\b|\bprocess\.loadEnvFile\b/.test(source)) {
      offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});
