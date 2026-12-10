import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ResearchResult } from "../core/contract.js";
import { runCli } from "./cli.js";
import { resultPage } from "./result-page.js";

const fixtures = resolve(import.meta.dirname, "../../test/fixtures");

afterEach(() => {
  vi.unstubAllGlobals();
});

it("research <url> with the fake LLM writes the Research Result JSON and its page to ./out and prints progress", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const lines: string[] = [];
  const opened: string[] = [];

  const exitCode = await runCli(
    [
      "https://acmepayments.example/careers/senior-backend-engineer",
      "--profile",
      join(fixtures, "profile.txt"),
      "--page-text",
      join(fixtures, "job-posting.txt"),
    ],
    {
      env: { LLM_MODEL: `fake:${join(fixtures, "llm-replies.submit-report.json")}` },
      cwd,
      print: (l) => lines.push(l),
      openPage: (file) => opened.push(file),
    },
  );

  expect(exitCode).toBe(0);
  const written = await readdir(join(cwd, "out"));
  const jobId = "acmepayments-example-careers-senior-backend-engineer";
  expect(written.sort()).toEqual([`${jobId}.html`, `${jobId}.json`]);
  const result = ResearchResult.parse(JSON.parse(await readFile(join(cwd, "out", `${jobId}.json`), "utf8")));
  expect(result.report?.role.title).toBe("Senior Backend Engineer");
  expect(await readFile(join(cwd, "out", `${jobId}.html`), "utf8")).toContain("<h1>Senior Backend Engineer</h1>");
  expect(result.meta.model).toBe("fake");
  expect(lines.join("\n")).toMatch(/started[\s\S]*finished/);
  expect(opened).toEqual([join(cwd, "out", `${jobId}.html`)]);
});

it("the Report page shows the Contacts, the Issues and the draft message, with the Report's text escaped", async () => {
  const partial = ResearchResult.parse(JSON.parse(await readFile(join(fixtures, "research-result.partial.json"), "utf8")));
  const ok = ResearchResult.parse(JSON.parse(await readFile(join(fixtures, "research-result.ok.json"), "utf8")));
  const failed = ResearchResult.parse(JSON.parse(await readFile(join(fixtures, "research-result.failed.json"), "utf8")));
  const hostile = { ...ok, report: { ...ok.report!, outreach: { ...ok.report!.outreach, angle: "<script>alert(1)</script>" } } };

  expect(resultPage(ok)).toContain(ok.report!.people[0]!.name);
  expect(resultPage(partial)).toContain(partial.issues[1]);
  expect(resultPage(partial)).toContain("No Contacts were found.");
  expect(resultPage(failed)).toContain("No Report was produced");
  expect(resultPage(hostile)).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
});

it("prints why the agent's tool call failed under its progress line", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const [valid] = JSON.parse(await readFile(join(fixtures, "llm-replies.submit-report.json"), "utf8"));
  const invalid = { ...valid, toolCalls: [{ id: "call-0", name: "submit_report", input: { role: { title: "Engineer" } } }] };
  await writeFile(join(cwd, "replies.json"), JSON.stringify([invalid, valid]));
  const lines: string[] = [];

  await runCli(
    [
      "https://acmepayments.example/careers/senior-backend-engineer",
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
    "https://acmepayments.example/careers/senior-backend-engineer",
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
        "https://acmepayments.example/careers/senior-backend-engineer",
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

it("research <ashby url> needs no page text: it reads the Employer from Ashby over HTTP", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "job-detective-cli-"));
  const board = JSON.parse(await readFile(join(fixtures, "ashby", "n8n.job-board.json"), "utf8"));
  const organization = JSON.parse(await readFile(join(fixtures, "ashby", "n8n.organization.json"), "utf8"));
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string | URL) => {
    asked.push(String(url));
    return Response.json(String(url).startsWith("https://api.ashbyhq.com/") ? board : organization);
  });
  const lines: string[] = [];

  await runCli(["https://jobs.ashbyhq.com/n8n/896c58a8-0388-4037-b265-82b15633a568", "--profile", join(fixtures, "profile.txt")], {
    env: { LLM_MODEL: `fake:${join(fixtures, "llm-replies.submit-report.json")}` },
    cwd,
    print: (l) => lines.push(l),
  });

  expect(asked).toEqual(
    expect.arrayContaining(["https://api.ashbyhq.com/posting-api/job-board/n8n?includeCompensation=true", expect.stringMatching(/^https:\/\/jobs\.ashbyhq\.com\/api\//)]),
  );
  const written = (await readdir(join(cwd, "out"))).find((f) => f.endsWith(".json"));
  const result = ResearchResult.parse(JSON.parse(await readFile(join(cwd, "out", written!), "utf8")));
  expect(result.status).not.toBe("failed");
  expect(result.issues).not.toContainEqual(expect.stringMatching(/Ashby|which company/));
});
