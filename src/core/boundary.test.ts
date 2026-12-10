import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

const coreDir = import.meta.dirname;

/** Whether a source file imports from the CLI, the wiring, the adapters or the UI. */
function importsOutsideTheCore(source: string): boolean {
  return /\b(?:from|import)\s*\(?\s*["'][^"']*\/(?:cli|wiring|adapters|ui)\//.test(source);
}

it("spots an import from the UI directory", () => {
  // Built from parts, so this file's own source doesn't hold a UI import.
  const ui = "ui";
  expect(importsOutsideTheCore(`import { mergeClassNames } from "../../${ui}/lib/utils/merge-class-names";`)).toBe(true);
  expect(importsOutsideTheCore(`const page = await import("../../${ui}/app/page");`)).toBe(true);
  expect(importsOutsideTheCore(`import { mergeClassNames } from "./guide/merge-class-names";`)).toBe(false);
});

it("the core never imports from the CLI, the wiring, the adapters or the UI", async () => {
  const files = (await readdir(coreDir, { recursive: true })).filter((f) => f.endsWith(".ts"));
  expect(files.length).toBeGreaterThan(0);

  const offenders: string[] = [];
  for (const file of files) {
    const source = await readFile(join(coreDir, file), "utf8");
    if (importsOutsideTheCore(source)) {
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
