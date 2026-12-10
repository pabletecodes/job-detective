import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { ResearchResult } from "../../../src/core/contract.js";
import { ResearchResultView } from "./research-result-view";
import { RunDetails } from "./run-details";
import type { ResearchRunState } from "@/service/opportunities";
import { StateBadge } from "./state-badge";

const fixtures = resolve(import.meta.dirname, "../../../test/fixtures");

async function fixture(name: "ok" | "partial" | "failed"): Promise<ResearchResult> {
  return ResearchResult.parse(JSON.parse(await readFile(join(fixtures, `research-result.${name}.json`), "utf8")));
}

const render = (result: ResearchResult) => renderToString(<ResearchResultView result={result} />);

// React escapes text, so compare against the text as it appears in the HTML.
const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[c]!);

it("the ok Report shows the role, the company, its first Contact, their Evidence and Verified state, and the draft message", async () => {
  const ok = await fixture("ok");
  const html = render(ok);
  const [first] = ok.report!.people;

  expect(html).toContain(escaped(ok.report!.role.title));
  expect(html).toContain(escaped(ok.report!.company.name));
  expect(html).toContain(escaped(first!.name));
  expect(html).toContain(`href="${first!.evidence[0]!.url}"`);
  expect(html).toContain("✓ Verified");
  expect(html).toContain("Unverified");
  expect(html).toContain(escaped(ok.report!.outreach.angle));
  expect(html).toContain(escaped(ok.report!.outreach.draftMessage));
});

it("the partial Report shows its Issues and that no Contacts were found", async () => {
  const partial = await fixture("partial");
  const html = render(partial);

  for (const issue of partial.issues) expect(html).toContain(escaped(issue));
  expect(html).toContain("2 Issues");
  expect(html).toContain("No Contacts were found.");
});

it("the failed Research Result says no Report was produced and lists its Issues", async () => {
  const failed = await fixture("failed");
  const html = render(failed);

  expect(html).toContain("No Report was produced");
  expect(html).toContain(escaped(failed.issues[0]!));
});

it("the run details show the model, tokens, cost and duration", async () => {
  const ok = await fixture("ok");
  const html = renderToString(
    <RunDetails meta={{ ...ok.meta, inputTokens: 12345, outputTokens: 678, costUsd: 0.25, durationMs: 4200 }} />,
  );

  expect(html).toContain(escaped(ok.meta.model));
  expect(html).toContain("12,345");
  expect(html).toContain("678");
  expect(html).toContain("$0.2500");
  expect(html).toContain("4.2s");
});

it("the run details show an unknown cost", async () => {
  const failed = await fixture("failed");
  expect(renderToString(<RunDetails meta={failed.meta} />)).toContain("unknown cost");
});

it("escapes hostile text in the Report", async () => {
  const ok = await fixture("ok");
  const hostile: ResearchResult = {
    ...ok,
    issues: ["<script>alert(1)</script>"],
    report: { ...ok.report!, outreach: { ...ok.report!.outreach, draftMessage: "<script>alert(2)</script>" } },
  };
  const html = render(hostile);

  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(html).toContain("&lt;script&gt;alert(2)&lt;/script&gt;");
});

it("the state badge reads each state in the glossary's words", () => {
  const states: [ResearchRunState, string][] = [
    ["running", "Running"],
    ["ok", "Ok"],
    ["partial", "Partial"],
    ["failed", "Failed"],
    ["interrupted", "Interrupted"],
  ];
  for (const [state, word] of states) {
    expect(renderToString(<StateBadge state={state} />)).toContain(`>${word}<`);
  }
});
