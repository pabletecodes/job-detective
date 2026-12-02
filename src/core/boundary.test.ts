import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

const coreDir = import.meta.dirname;

it("the core never imports from the adapters", async () => {
  const files = (await readdir(coreDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
  expect(files.length).toBeGreaterThan(0);

  const offenders: string[] = [];
  for (const file of files) {
    const source = await readFile(join(coreDir, file), "utf8");
    if (/\b(?:from|import)\s*\(?\s*["'][^"']*\badapters\b/.test(source)) {
      offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});
