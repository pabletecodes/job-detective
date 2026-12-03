import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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
  expect(result.report?.role.title).toBe("Senior Backend Engineer");
  expect(result.meta.model).toBe("fake");
  expect(lines.join("\n")).toMatch(/started[\s\S]*finished/);
});

it("prints why the agent's tool call failed under its progress line", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const [valid] = JSON.parse(await readFile(join(fixtures, "llm-replies.submit-report.json"), "utf8"));
  const invalid = { ...valid, toolCalls: [{ id: "call-0", name: "submit_report", input: { role: { title: "Engineer" } } }] };
  await writeFile(join(cwd, "replies.json"), JSON.stringify([invalid, valid]));
  const lines: string[] = [];

  await runCli(
    [
      "https://jobs.ashbyhq.com/acme-payments/1234",
      "--profile",
      join(fixtures, "profile.txt"),
      "--page-text",
      join(fixtures, "job-posting.txt"),
    ],
    { env: { LLM_MODEL: "fake:replies.json" }, cwd, print: (l) => lines.push(l) },
  );

  const output = lines.join("\n").split("\n");
  const failed = output.findIndex((l) => /step 1: submit_report failed$/.test(l));
  expect(failed).toBeGreaterThan(-1);
  expect(output[failed + 1]).toMatch(/^\s+Invalid Report:/);
  expect(output.slice(failed + 1).join("\n")).toMatch(/company/);
});

it("prints what each web_search looked for and what it found", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const recorded = await readFile(join(fixtures, "web", "searxng.acme-payments.json"), "utf8");
  const searxng = createServer((_req, res) => res.setHeader("content-type", "application/json").end(recorded));
  await new Promise<void>((done) => searxng.listen(0, "127.0.0.1", done));
  const [submitReport] = JSON.parse(await readFile(join(fixtures, "llm-replies.submit-report.json"), "utf8"));
  const search = {
    toolCalls: [{ id: "call-0", name: "web_search", input: { query: "Acme Payments engineering team" } }],
    inputTokens: 1000,
    outputTokens: 200,
  };
  await writeFile(join(cwd, "replies.json"), JSON.stringify([search, submitReport]));
  const lines: string[] = [];

  try {
    await runCli(
      [
        "https://jobs.ashbyhq.com/acme-payments/1234",
        "--profile",
        join(fixtures, "profile.txt"),
        "--page-text",
        join(fixtures, "job-posting.txt"),
      ],
      {
        env: { LLM_MODEL: "fake:replies.json", SEARXNG_URL: `http://127.0.0.1:${(searxng.address() as AddressInfo).port}` },
        cwd,
        print: (l) => lines.push(l),
      },
    );
  } finally {
    searxng.close();
  }

  expect(lines.join("\n")).toMatch(/step 1: web_search "Acme Payments engineering team" → 3 hits$/m);
});
