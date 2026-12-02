import { z } from "zod";
import { type Employer, type Finding, type JobInput, type Profile, Report } from "../contract.js";
import type { Message, ToolResult } from "../llm.js";
import type { ResearchContext } from "../context.js";
import { costOf } from "../pricing.js";
import { elapsedSince, type RunState } from "../run.js";

// Bump whenever the prompt changes, so Research Results can be compared across versions.
export const PROMPT_VERSION = "1";

function systemPrompt(profile: Profile): string {
  return `You research a Job Posting for a job seeker and write a Report: the role, the company, the Contacts worth reaching out to, and the Outreach.

Rules:
- Every claim needs Evidence: a URL you were given or found. Anything you can't back up stays empty.
- Only public professional information. Never contact anyone, apply or save anything.
- Weigh the role's red flags against the job seeker's Profile, order the Contacts so the most relevant to the Profile come first, and write the Outreach with the Profile in mind.
- Write the Report in English. Write the draft message in the Job Posting's language, in under 5 sentences.
- When you are done, call submit_report exactly once with the whole Report.

The job seeker's Profile:
${profile}`;
}

function researchRequest(input: JobInput, employer: Employer, findings: Finding[]): string {
  const sections = [
    `Job Posting URL: ${input.url}`,
    `Employer:\n${JSON.stringify(employer, null, 2)}`,
    `Findings:\n${JSON.stringify(findings, null, 2)}`,
  ];
  if (input.pageText) sections.push(`Job Posting page text:\n${input.pageText}`);
  return sections.join("\n\n");
}

const submitReportTool = {
  name: "submit_report",
  description: "Submit the finished Report. Call it once, when the research is done.",
  inputSchema: z.toJSONSchema(Report, { io: "input" }) as Record<string, unknown>,
};

// The Report from one agent, in a hand-written loop where every tool call comes back here (ADR-0002).
export async function draftReport(
  input: JobInput,
  employer: Employer,
  findings: Finding[],
  ctx: ResearchContext,
  { emit, issues, usage, countStep, recordUsage }: RunState,
): Promise<Report | null> {
  const messages: Message[] = [{ role: "user", text: researchRequest(input, employer, findings) }];
  let report: Report | null = null;

  while (usage.steps < ctx.budget.maxSteps) {
    const step = countStep();
    const callStartedAt = Date.now();
    const reply = await ctx.llm.generate({
      system: systemPrompt(ctx.profile),
      messages: [...messages],
      tools: [submitReportTool],
    });
    const costUsd = costOf(ctx.llm.model, reply);
    recordUsage({ ...reply, costUsd });
    emit({
      type: "llm_call",
      step,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
      costUsd,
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
      let error: string | undefined;
      if (call.name === submitReportTool.name) {
        const parsed = Report.safeParse(call.input);
        if (parsed.success) report = parsed.data;
        else error = `Invalid Report:\n${z.prettifyError(parsed.error)}`;
      } else {
        error = `Unknown tool: ${call.name}`;
      }
      const ok = error === undefined;
      emit({
        type: "tool_call",
        step,
        tool: call.name,
        input: call.input,
        ok,
        ...(error !== undefined && { error }),
        durationMs: elapsedSince(toolStartedAt),
      });
      results.push({ toolCallId: call.id, toolName: call.name, output: error ?? "Report received." });
    }
    if (report) return report;
    messages.push({ role: "tool", results });
  }

  emit({ type: "budget_hit", exceeded: "steps", steps: usage.steps, costUsd: usage.costUsd });
  issues.push(`The agent used all ${ctx.budget.maxSteps} steps of its Budget without submitting a valid Report.`);
  return null;
}
