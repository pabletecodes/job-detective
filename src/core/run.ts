import type { AgentEvent, JobInput, Profile } from "./contract.js";
import type { LLMClient, LLMReply } from "./llm.js";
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
export type EventBody<E = AgentEvent> = E extends AgentEvent ? Omit<E, "ts" | "jobId"> : never;

// What a Research Run accumulates as it goes: its Trace, its Issues and what it spent.
export type RunState = {
  emit: (event: EventBody) => void;
  issues: string[];
  usage: { steps: number; inputTokens: number; outputTokens: number; costUsd: number | null };
  countStep: () => number;
  recordUsage: (reply: Pick<LLMReply, "inputTokens" | "outputTokens" | "costUsd">) => void;
};

export function startRun(input: JobInput, ctx: ResearchContext): RunState {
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
    countStep: () => ++run.usage.steps,
    recordUsage: (reply) => {
      const { usage } = run;
      usage.inputTokens += reply.inputTokens;
      usage.outputTokens += reply.outputTokens;
      usage.costUsd = usage.costUsd === null || reply.costUsd === null ? null : usage.costUsd + reply.costUsd;
    },
  };
  return run;
}

export type StepName = "findEmployer" | "collectFindings" | "draftReport" | "verifyContacts";

export class StepFailure extends Error {
  constructor(
    readonly step: StepName,
    cause: unknown,
  ) {
    super(messageOf(cause), { cause });
  }
}

// Runs one step, so that anything it throws says which step it came from.
export async function inStep<T>(step: StepName, body: () => T | Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    throw new StepFailure(step, error);
  }
}

export const elapsedSince = (startedAt: number) => Date.now() - startedAt;

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
