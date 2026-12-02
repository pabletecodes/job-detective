import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { JobInput, Profile } from "../core/contract.js";
import { defaultBudget, research } from "../core/research.js";
import { formatEvent } from "./console-sink.js";
import { buildLLMClient } from "./llm.js";
import { selectSources } from "./sources.js";

const usage = "Usage: research <url> --profile <file> [--page-text <file>]";

export type CliEnv = {
  env: Record<string, string | undefined>;
  cwd: string;
  print: (line: string) => void;
};

// `research <url>`: runs a Research Run and writes its Research Result to ./out/<jobId>.json.
export async function runCli(argv: string[], { env, cwd, print }: CliEnv): Promise<number> {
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
    llm: await buildLLMClient(env.LLM_MODEL, cwd),
    sources: selectSources(env.SOURCES),
    budget: defaultBudget,
    onEvent: (event) => print(formatEvent(event)),
  });

  const outDir = join(cwd, "out");
  const outFile = join(outDir, `${input.jobId}.json`);
  await mkdir(outDir, { recursive: true });
  await writeFile(outFile, `${JSON.stringify(result, null, 2)}\n`);
  for (const issue of result.issues) print(`Issue: ${issue}`);
  print(`Research Result written to ${outFile}`);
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
