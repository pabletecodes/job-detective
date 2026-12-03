import { z } from "zod";
import { type BudgetLimit, type Employer, type Finding, type JobInput, type Profile, Report } from "../contract.js";
import type { Budget, ResearchContext } from "../context.js";
import type { Message, ToolResult, ToolSpec } from "../llm.js";
import { costOf } from "../pricing.js";
import { elapsedSince, messageOf, type RunState } from "../run.js";
import { webTools } from "../web-tools.js";

// Bump whenever the prompt changes, so Research Results can be compared across versions.
export const PROMPT_VERSION = "3";

function systemPrompt(profile: Profile): string {
  return `You research a Job Posting for a job seeker and write a Report: the role, the company, the Contacts worth reaching out to, and the Outreach.

How to research:
- Look for the Contacts: the hiring manager, the team lead, members of the team and the recruiter. Search for them with web_search, for example on the company's site, its team or blog pages, LinkedIn or GitHub.
- A search snippet only points at a page. Fetch the page with web_fetch before relying on what it says.
- A Contact is Verified only when a page you fetched, or a page in the Findings, names them together with the company. A Contact only search snippets name that way stays Unverified, and one named nowhere is dropped.
- Your Budget of Steps and money is limited. Don't fetch the same page twice, and stop researching once you have what the Report needs.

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

const lastStepNotice =
  "Your Budget has run out: this is your last Step. Call submit_report now with the Report as it stands, leaving empty what you couldn't find.";

// Which limit of the Budget the Step about to run reaches, if any; that Step is the last one.
function limitReached(budget: Budget, usage: RunState["usage"]): BudgetLimit | null {
  if (usage.steps >= budget.maxSteps) return "steps";
  if (usage.costUsd !== null && usage.costUsd >= budget.maxCostUsd) return "cost";
  return null;
}

function describeLimit(limit: BudgetLimit, budget: Budget): string {
  return limit === "steps" ? `all ${budget.maxSteps} Steps were used` : `the run cost $${budget.maxCostUsd.toFixed(2)} or more`;
}

const toolSpecs = (tools: ToolSpec[]): ToolSpec[] =>
  tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));

// The Report from one agent, in a hand-written loop where every tool call comes back here (ADR-0002).
// The last Step the Budget allows offers only submit_report, so a run that runs out can still hand in a Report.
export async function draftReport(
  input: JobInput,
  employer: Employer,
  findings: Finding[],
  ctx: ResearchContext,
  run: RunState,
): Promise<Report | null> {
  const { emit, issues, usage, countStep, recordUsage } = run;
  const messages: Message[] = [{ role: "user", text: researchRequest(input, employer, findings) }];
  const researchTools = webTools(ctx, run);
  let report: Report | null = null;
  let limit: BudgetLimit | null = null;

  while (!report && !limit) {
    const step = countStep();
    limit = limitReached(ctx.budget, usage);
    const offered = limit ? [] : researchTools;
    const callStartedAt = Date.now();
    const reply = await ctx.llm.generate({
      system: systemPrompt(ctx.profile),
      messages: limit ? [...messages, { role: "user", text: lastStepNotice }] : [...messages],
      tools: [...toolSpecs(offered), submitReportTool],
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
      break;
    }

    messages.push({ role: "assistant", text: reply.text, toolCalls: reply.toolCalls });
    const results: ToolResult[] = [];
    for (const call of reply.toolCalls) {
      const toolStartedAt = Date.now();
      let error: string | undefined;
      let summary: string | undefined;
      let output = "Report received.";
      const webTool = offered.find((t) => t.name === call.name);
      if (call.name === submitReportTool.name) {
        const parsed = Report.safeParse(call.input);
        if (parsed.success) report = parsed.data;
        else error = `Invalid Report:\n${z.prettifyError(parsed.error)}`;
      } else if (webTool) {
        try {
          ({ output, summary } = await webTool.run(call.input));
        } catch (failure) {
          error = messageOf(failure);
        }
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
        ...(summary !== undefined && { summary }),
        durationMs: elapsedSince(toolStartedAt),
      });
      results.push({ toolCallId: call.id, toolName: call.name, output: error ?? output });
    }
    messages.push({ role: "tool", results });
  }

  if (limit) {
    run.budgetRanOut = true;
    emit({ type: "budget_hit", exceeded: limit, steps: usage.steps, costUsd: usage.costUsd });
    const why = describeLimit(limit, ctx.budget);
    issues.push(
      report
        ? `The Budget ran out (${why}), so the agent handed in the Report as it stood.`
        : `The Budget ran out (${why}) before the agent submitted a valid Report.`,
    );
  }
  return report;
}
