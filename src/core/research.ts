import type { Employer, JobInput, Report, ResearchResult } from "./contract.js";
import type { ResearchContext } from "./context.js";
import type { LLMClient } from "./llm.js";
import { elapsedSince, messageOf, startRun } from "./run.js";
import { collectFindings } from "./steps/collect-findings.js";
import { decideStatus } from "./steps/decide-status.js";
import { draftReport, PROMPT_VERSION } from "./steps/draft-report.js";
import { findEmployer } from "./steps/find-employer.js";
import { verifyContacts } from "./steps/verify-contacts.js";

export { type Budget, defaultBudget, type ResearchContext } from "./context.js";

type StepName = "findEmployer" | "collectFindings" | "draftReport" | "verifyContacts";

class StepFailure extends Error {
  constructor(
    readonly step: StepName,
    cause: unknown,
  ) {
    super(messageOf(cause), { cause });
  }
}

// Runs one step, so that anything it throws says which step it came from.
async function inStep<T>(step: StepName, body: () => T | Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    throw new StepFailure(step, error);
  }
}

function describingFailures(llm: LLMClient): LLMClient {
  return {
    model: llm.model,
    async generate(request) {
      try {
        return await llm.generate(request);
      } catch (error) {
        throw new Error(`The LLM call failed: ${messageOf(error)}`, { cause: error });
      }
    },
  };
}

export async function research(input: JobInput, ctx: ResearchContext): Promise<ResearchResult> {
  const startedAt = Date.now();
  const run = startRun(input, ctx);
  const sourceIds = ctx.sources.map((s) => s.id);

  run.emit({ type: "started", url: input.url, model: ctx.llm.model, sources: sourceIds });

  // Steps see an LLM that describes its own failures, whichever step calls it.
  const stepCtx: ResearchContext = { ...ctx, llm: describingFailures(ctx.llm) };
  let employer: Employer | null = null;
  let report: Report | null = null;
  // Expected failures come back as Issues; anything thrown stops the run as Failed, naming the step.
  try {
    const identified = await inStep("findEmployer", () => findEmployer(input));
    employer = identified;
    if (!identified) {
      const why = input.pageText ? "from its page text" : "without page text";
      run.issues.push(`Couldn't tell which company the Job Posting is for ${why}.`);
    } else {
      const findings = await inStep("collectFindings", () => collectFindings(identified, stepCtx.sources, run));
      const drafted = await inStep("draftReport", () => draftReport(input, identified, findings, stepCtx, run));
      report = drafted && (await inStep("verifyContacts", () => verifyContacts(drafted)));
    }
  } catch (error) {
    report = null;
    const where = error instanceof StepFailure ? ` during ${error.step}` : "";
    run.issues.push(`The Research Run stopped${where}. ${messageOf(error)}`);
  }

  const status = decideStatus(employer, report);
  const durationMs = elapsedSince(startedAt);
  run.emit({ type: "finished", status, durationMs });

  return {
    status,
    report,
    issues: run.issues,
    meta: {
      jobId: input.jobId,
      model: ctx.llm.model,
      promptVersion: PROMPT_VERSION,
      sources: sourceIds,
      ...run.usage,
      durationMs,
    },
  };
}
