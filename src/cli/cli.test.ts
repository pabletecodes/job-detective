import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { ResearchResult } from "../core/contract.js";
import { runCli } from "./cli.js";

const fixtures = resolve(import.meta.dirname, "../../test/fixtures");

it("research <url> with the fake LLM writes the Research Result JSON to ./out and prints progress", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const lines: string[] = [];

  const exitCode = await runCli(
    [
      "https://jobs.ashbyhq.com/acme-payments/1234",
      "--profile",
      join(fixtures, "profile.txt"),
      "--page-text",
      join(fixtures, "job-posting.txt"),
    ],
    { env: { LLM_MODEL: `fake:${join(fixtures, "llm-replies.submit-report.json")}` }, cwd, print: (l) => lines.push(l) },
  );

  expect(exitCode).toBe(0);
  const written = await readdir(join(cwd, "out"));
  expect(written).toHaveLength(1);
  const result = ResearchResult.parse(JSON.parse(await readFile(join(cwd, "out", written[0]!), "utf8")));
  expect(result.status).toBe("ok");
  expect(result.meta.model).toBe("fake");
  expect(lines.join("\n")).toMatch(/started[\s\S]*finished/);
});
