import type { AgentEvent, JobInput } from "./contract.js";
import type { ResearchContext } from "./context.js";
import type { LLMReply } from "./llm.js";
import type { FetchedPage, SearchHit } from "./web.js";

// Distributes over the union so each event keeps its own fields.
export type EventBody<E = AgentEvent> = E extends AgentEvent ? Omit<E, "ts" | "jobId"> : never;

// What the agent read while drafting the Report, for Verify Contacts to check the Contacts against.
export type Seen = { pages: FetchedPage[]; searchHits: SearchHit[] };

// What a Research Run accumulates as it goes: its Trace, its Issues, what it spent, whether its Budget ran out
// and what the agent read.
export type RunState = {
  emit: (event: EventBody) => void;
  issues: string[];
  usage: { steps: number; inputTokens: number; outputTokens: number; costUsd: number | null };
  budgetRanOut: boolean;
  seen: Seen;
  countStep: () => number;
  recordUsage: (call: Pick<LLMReply, "inputTokens" | "outputTokens"> & { costUsd: number | null }) => void;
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
    budgetRanOut: false,
    seen: { pages: [], searchHits: [] },
    countStep: () => ++run.usage.steps,
    recordUsage: (call) => {
      const { usage } = run;
      usage.inputTokens += call.inputTokens;
      usage.outputTokens += call.outputTokens;
      usage.costUsd = usage.costUsd === null || call.costUsd === null ? null : usage.costUsd + call.costUsd;
    },
  };
  return run;
}

export const elapsedSince = (startedAt: number) => Date.now() - startedAt;

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
