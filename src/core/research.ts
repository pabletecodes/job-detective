import type { Employer, JobInput, Report, ResearchResult } from "./contract.js";
import type { ResearchContext } from "./context.js";
import type { LLMClient } from "./llm.js";
import { elapsedSince, messageOf, startRun } from "./run.js";
import { collectFindings } from "./tasks/collect-findings.js";
import { decideStatus } from "./tasks/decide-status.js";
import { draftReport, PROMPT_VERSION } from "./tasks/draft-report.js";
import { findEmployer } from "./tasks/find-employer.js";
import { verifyContacts } from "./tasks/verify-contacts.js";

export { type Budget, defaultBudget, type ResearchContext } from "./context.js";

type TaskName = "findEmployer" | "collectFindings" | "draftReport" | "verifyContacts";

class TaskFailure extends Error {
  constructor(
    readonly task: TaskName,
    cause: unknown,
  ) {
    super(messageOf(cause), { cause });
  }
}

// Runs one Task, so that anything it throws says which Task it came from.
async function inTask<T>(task: TaskName, body: () => T | Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    throw new TaskFailure(task, error);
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

  // Tasks see an LLM that describes its own failures, whichever Task calls it.
  const taskCtx: ResearchContext = { ...ctx, llm: describingFailures(ctx.llm) };
  let employer: Employer | null = null;
  let report: Report | null = null;
  // Expected failures come back as Issues; anything thrown stops the run as Failed, naming the Task.
  try {
    const identified = await inTask("findEmployer", () => findEmployer(input));
    employer = identified;
    if (!identified) {
      const why = input.pageText ? "from its page text" : "without page text";
      run.issues.push(`Couldn't tell which company the Job Posting is for ${why}.`);
    } else {
      const deps = { search: ctx.search, fetcher: ctx.fetcher };
      const findings = await inTask("collectFindings", () => collectFindings(identified, ctx.sources, deps, run));
      const drafted = await inTask("draftReport", () => draftReport(input, identified, findings, taskCtx, run));
      report = drafted && (await inTask("verifyContacts", () => verifyContacts(drafted, identified, findings, run)));
    }
  } catch (error) {
    report = null;
    const where = error instanceof TaskFailure ? ` during ${error.task}` : "";
    run.issues.push(`The Research Run stopped${where}. ${messageOf(error)}`);
  }

  const { status, issues: shortfalls } = decideStatus(employer, report, run.budgetRanOut);
  run.issues.push(...shortfalls);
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
