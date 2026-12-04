import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type AgentEvent, JobInput, Profile } from "../core/contract.js";
import { defaultBudget, research } from "../core/research.js";
import { buildLLMClient } from "../wiring/llm.js";
import { readSettings } from "../wiring/settings.js";
import { selectSources } from "../wiring/sources.js";
import { buildJsonClient, buildPageFetcher, buildSearch } from "../wiring/web.js";
import { resultPage } from "./result-page.js";

const usage = "Usage: research <url> --profile <file> [--page-text <file>]";

export type CliIO = {
  env: Record<string, string | undefined>;
  cwd: string;
  print: (line: string) => void;
  // Shows the Research Result's page to the job seeker, such as in their browser.
  openPage?: (file: string) => void;
};

// `research <url>`: runs a Research Run and writes its Research Result to ./out/<jobId>.json, and as a page to ./out/<jobId>.html.
// Settings come from the environment, then from a .env file in the working directory.
export async function runCli(argv: string[], { env: environment, cwd, print, openPage }: CliIO): Promise<number> {
  const env = await readSettings(environment, cwd);
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { profile: { type: "string" }, "page-text": { type: "string" } },
  });
  const [url] = positionals;
  if (!url || !values.profile || positionals.length > 1) {
    print(usage);
    return 1;
  }

  const read = (file: string) => readFile(resolve(cwd, file), "utf8");
  const input = JobInput.parse({
    jobId: jobIdFor(url),
    url,
    pageText: values["page-text"] ? await read(values["page-text"]) : undefined,
  });

  const result = await research(input, {
    profile: Profile.parse(await read(values.profile)),
    llm: await buildLLMClient(env, cwd),
    sources: selectSources(env.SOURCES),
    search: buildSearch(env),
    fetcher: buildPageFetcher(),
    http: buildJsonClient(),
    budget: defaultBudget,
    onEvent: (event) => print(formatEvent(event)),
  });

  const outDir = join(cwd, "out");
  const outFile = join(outDir, `${input.jobId}.json`);
  const pageFile = join(outDir, `${input.jobId}.html`);
  await mkdir(outDir, { recursive: true });
  await writeFile(outFile, `${JSON.stringify(result, null, 2)}\n`);
  await writeFile(pageFile, resultPage(result));
  for (const issue of result.issues) print(`Issue: ${issue}`);
  print(`Research Result written to ${outFile}`);
  print(`Report page written to ${pageFile}`);
  openPage?.(pageFile);
  return 0;
}

// A readable, file-safe id from the Job Posting URL, such as `jobs-ashbyhq-com-acme-payments-1234`.
function jobIdFor(url: string): string {
  const { hostname, pathname } = new URL(url);
  return `${hostname}${pathname}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const indent = (text: string) => text.replace(/^/gm, "    ");

const cost = (usd: number | null) => (usd === null ? "unknown cost" : `$${usd.toFixed(4)}`);

// What a web tool was asked for: the search query or the page URL. Other tools' input is too long to print.
function lookedFor(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  if ("query" in input && typeof input.query === "string") return `"${input.query}"`;
  if ("url" in input && typeof input.url === "string") return input.url;
  return "";
}

// One line of progress per Trace event.
function formatEvent(event: AgentEvent): string {
  const time = event.ts.slice(11, 19);
  switch (event.type) {
    case "started":
      return `${time} started ${event.url} with ${event.model} (Sources: ${event.sources.join(", ") || "none"})`;
    case "source_run":
      return `${time} source ${event.source}: ${event.findings} Findings in ${event.durationMs}ms${event.issue ? ` (${event.issue})` : ""}`;
    case "llm_call":
      return `${time} step ${event.step}: LLM call, ${event.inputTokens} in / ${event.outputTokens} out tokens, ${cost(event.costUsd)}`;
    case "tool_call": {
      const call = [event.tool, lookedFor(event.input)].filter(Boolean).join(" ");
      const outcome = !event.ok ? "failed" : event.summary ? `→ ${event.summary}` : "ok";
      return `${time} step ${event.step}: ${call} ${outcome}${event.error ? `\n${indent(event.error)}` : ""}`;
    }
    case "verification":
      return `${time} ${event.contact}: ${event.outcome}${event.reason ? ` (${event.reason})` : ""}`;
    case "budget_hit":
      return `${time} Budget ran out (${event.exceeded}) after ${event.steps} steps, ${cost(event.costUsd)}`;
    case "finished":
      return `${time} finished: ${event.status} in ${event.durationMs}ms`;
  }
}
