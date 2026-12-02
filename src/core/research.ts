import { z } from "zod";
import {
  type AgentEvent,
  type Employer,
  type Finding,
  type JobInput,
  type Profile,
  Report,
  type ResearchResult,
  type Status,
} from "./contract.js";
import type { LLMClient, LLMReply, Message, ToolResult } from "./llm.js";
import { PROMPT_VERSION, researchRequest, systemPrompt } from "./prompt.js";
import type { Source } from "./source.js";

// Only maxSteps is enforced so far; the cost limit and Partial on running out come with the Budget ticket.
export type Budget = { maxSteps: number; maxCostUsd: number };

export const defaultBudget: Budget = { maxSteps: 30, maxCostUsd: 0.5 };

// Everything a Research Run needs comes in here; the core never reads the environment.
export type ResearchContext = {
  profile: Profile;
  llm: LLMClient;
  sources: Source[];
  budget: Budget;
  onEvent: (event: AgentEvent) => void;
};

// Distributes over the union so each event keeps its own fields.
type EventBody<E = AgentEvent> = E extends AgentEvent ? Omit<E, "ts" | "jobId"> : never;

// What a Research Run accumulates as it goes: its Trace, its Issues and what it spent.
type RunState = {
  emit: (event: EventBody) => void;
  issues: string[];
  usage: { steps: number; inputTokens: number; outputTokens: number; costUsd: number | null };
  recordUsage: (reply: Pick<LLMReply, "inputTokens" | "outputTokens" | "costUsd">) => void;
};

function startRun(input: JobInput, ctx: ResearchContext): RunState {
  const run: RunState = {
    // Recording the Trace must never stop the run; a failure becomes one Issue.
    emit: (event) => {
      try {
        ctx.onEvent({ ...event, ts: new Date().toISOString(), jobId: input.jobId } as AgentEvent);
      } catch (error) {
        const issue = `Couldn't record the Trace: ${messageOf(error)}`;
        if (!run.issues.includes(issue)) run.issues.push(issue);
      }
    },
    issues: [],
    usage: { steps: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
    recordUsage: (reply) => {
      const { usage } = run;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.costUsd = usage.costUsd === null || reply.costUsd === null ? null : usage.costUsd + reply.costUsd;
    },
  };
  return run;
}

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
async function inStep<T>(step: StepName, run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new StepFailure(step, error);
  }
}

const elapsedSince = (startedAt: number) => Date.now() - startedAt;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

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

// The Employer from the pasted page text. Anything it can't tell stays empty.
function findEmployer(input: JobInput): Employer | null {
  const lines = (input.pageText ?? "").split("\n").map((line) => line.trim()).filter(Boolean);

  const titled = /^(?<role>.+?)\s+at\s+(?<company>.+)$/.exec(lines[0] ?? "");
  if (titled?.groups) return { company: titled.groups.company!, role: titled.groups.role! };

  for (const line of lines) {
    const labelled = /^(?:company|empresa)\s*:\s*(?<company>.+)$/i.exec(line);
    if (labelled?.groups) return { company: labelled.groups.company! };

    // "About Acme Payments", but not "About the role" or "About us".
    const heading = /^(?:about|sobre)\s+(?!(?:the|us|you|this|our|el|la|nosotros)\b)(?<company>.+)$/i.exec(line);
    if (heading?.groups) return { company: heading.groups.company! };
  }
  return null;
}

// The Findings from every Source in use. A failing Source becomes an Issue; the others carry on.
// Timeouts come with the first real Source.
async function collectFindings(employer: Employer, sources: Source[], run: RunState): Promise<Finding[]> {
  const findings = await Promise.all(
    sources.map(async (source) => {
      const startedAt = Date.now();
      try {
        const found = await source.run(employer, {});
        run.emit({ type: "source_run", source: source.id, findings: found.length, durationMs: elapsedSince(startedAt) });
        return found;
      } catch (error) {
        const issue = `The ${source.id} Source failed: ${messageOf(error)}`;
        run.issues.push(issue);
        run.emit({ type: "source_run", source: source.id, findings: 0, durationMs: elapsedSince(startedAt), issue });
        return [];
      }
    }),
  );
  return findings.flat();
}

const submitReportTool = {
  name: "submit_report",
  description: "Submit the finished Report. Call it once, when the research is done.",
  inputSchema: z.toJSONSchema(Report, { io: "input" }) as Record<string, unknown>,
};

// The Report from one agent, in a hand-written loop where every tool call comes back here (ADR-0002).
async function draftReport(
  input: JobInput,
  employer: Employer,
  findings: Finding[],
  ctx: ResearchContext,
  { emit, issues, usage, recordUsage }: RunState,
): Promise<Report | null> {
  const messages: Message[] = [{ role: "user", text: researchRequest(input, employer, findings) }];
  let report: Report | null = null;

  while (usage.steps < ctx.budget.maxSteps) {
    const step = ++usage.steps;
    const callStartedAt = Date.now();
    const reply = await ctx.llm.generate({
      system: systemPrompt(ctx.profile),
      messages: [...messages],
      tools: [submitReportTool],
    });
    recordUsage(reply);
    emit({
      type: "llm_call",
      step,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
      costUsd: reply.costUsd,
      durationMs: elapsedSince(callStartedAt),
    });

    if (reply.toolCalls.length === 0) {
      issues.push("The agent stopped without submitting a valid Report.");
      return null;
    }

    messages.push({ role: "assistant", text: reply.text, toolCalls: reply.toolCalls });
    const results: ToolResult[] = [];
    for (const call of reply.toolCalls) {
      const toolStartedAt = Date.now();
      let output: string;
      let ok = false;
      if (call.name === submitReportTool.name) {
        const parsed = Report.safeParse(call.input);
        ok = parsed.success;
        output = parsed.success ? "Report received." : `Invalid Report:\n${z.prettifyError(parsed.error)}`;
        if (parsed.success) report = parsed.data;
      } else {
        output = `Unknown tool: ${call.name}`;
      }
      emit({ type: "tool_call", step, tool: call.name, input: call.input, ok, durationMs: elapsedSince(toolStartedAt) });
      results.push({ toolCallId: call.id, toolName: call.name, output });
    }
    if (report) return report;
    messages.push({ role: "tool", results });
  }

  emit({ type: "budget_hit", exceeded: "steps", steps: usage.steps, costUsd: usage.costUsd });
  issues.push(`The agent used all ${ctx.budget.maxSteps} steps of its Budget without submitting a valid Report.`);
  return null;
}

// Contacts pass through unchanged for now.
function verifyContacts(report: Report): Report {
  return report;
}

function decideStatus(employer: Employer | null, report: Report | null): Status {
  return employer && report ? "ok" : "failed";
}
