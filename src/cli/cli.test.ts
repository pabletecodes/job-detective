import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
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

it("reads settings from a .env file in the working directory, letting the environment override them", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const [valid] = JSON.parse(await readFile(join(fixtures, "llm-replies.submit-report.json"), "utf8"));
  await writeFile(join(cwd, "replies.json"), JSON.stringify([valid]));
  await writeFile(join(cwd, ".env"), "# Settings for the research command\nLLM_MODEL=fake:replies.json\nSEARXNG_URL=http://localhost:9999\n");
  const args = [
    "https://jobs.ashbyhq.com/acme-payments/1234",
    "--profile",
    join(fixtures, "profile.txt"),
    "--page-text",
    join(fixtures, "job-posting.txt"),
  ];

  const fromFile = await runCli(args, { env: {}, cwd, print: () => {} });
  const overridden = await runCli(args, { env: { LLM_MODEL: "fake:missing.json" }, cwd, print: () => {} }).catch(
    (error: Error) => error,
  );

  expect(fromFile).toBe(0);
  expect(overridden).toBeInstanceOf(Error);
  expect((overridden as Error).message).toMatch(/missing\.json/);
});
