import { resolve } from "node:path";
import { type AgentEvent, JobInput, type Profile, type ResearchResult } from "../../src/core/contract.js";
import { jobIdFor } from "../../src/core/job-id.js";
import { research } from "../../src/core/research.js";
import { buildResearchContext } from "../../src/wiring/research-context.js";
import {
  appendTraceEvent,
  createOpportunity,
  createResearchRun,
  findOpportunity,
  listOpportunities as listOpportunityFiles,
  type Opportunity,
  readOpportunity,
  readProfile,
  type ResearchRun,
  type ResearchRunRef,
  runStartedAt,
  saveProfile as saveProfileFile,
  writeResearchResult,
} from "./data-directory";

// Starting, re-running and reading Research Runs for the UI's route handlers.
// Every function takes the data directory (and, to run, the environment) so it runs without Next.js.

type Env = Record<string, string | undefined>;

/**
 * Where a Research Run stands. Ok, Partial and Failed are its Research Result's Status; Running and
 * Interrupted are for a Research Run with no Research Result yet, depending on whether the server is running it.
 */
export type ResearchRunState = "running" | "ok" | "partial" | "failed" | "interrupted";

// What the "New research" and "Re-run" modal sends. Extra Context is the text of its one text box.
export type ResearchRequest = { pageText?: string; extraContext?: string };

export type StartOutcome =
  | { outcome: "started"; opportunity: Opportunity; run: ResearchRunRef; finished: Promise<void> }
  | { outcome: "profile-needed" }
  | { outcome: "exists"; opportunity: Opportunity }
  | { outcome: "not-found" };

export type ResearchRunView = ResearchRun & {
  state: ResearchRunState;
  startedAt: string;
  // The Extra Context as the text the modal shows, so Re-run can pre-fill it.
  extraContextText: string;
};

export type OpportunitySummary = Opportunity & {
  company: string;
  role: string;
  // The latest Research Run's state and start date; null when it has none.
  state: ResearchRunState | null;
  date: string;
};

export type OpportunityView = Opportunity & { runs: ResearchRunView[] };

// The single entry the modal's Extra Context text box is stored as in `JobInput.extraContext`.
const extraContextSource = "job seeker";

// The Research Runs this server process is running. Kept on globalThis so that `next dev`
// re-importing this module doesn't forget them and make them look Interrupted.
const running: Set<string> = ((globalThis as { __jobDetectiveRunning?: Set<string> }).__jobDetectiveRunning ??=
  new Set<string>());

const runningKey = (dataDir: string, { opportunityId, runId }: ResearchRunRef) =>
  `${resolve(dataDir)}\0${opportunityId}\0${runId}`;

function stateOf(dataDir: string, run: ResearchRunRef & { result: ResearchResult | null }): ResearchRunState {
  if (running.has(runningKey(dataDir, run))) return "running";
  return run.result?.status ?? "interrupted";
}

function extraContextOf(text: string | undefined): JobInput["extraContext"] {
  return text?.trim() ? [{ source: extraContextSource, text }] : [];
}

const extraContextTextOf = (input: JobInput) => (input.extraContext ?? []).map((e) => e.text).join("\n\n");

const blankToUndefined = (text: string | undefined) => (text?.trim() ? text : undefined);

// Starts a Research Run of `url` and returns as soon as it has started; the run carries on in the background.
// Nothing starts without a Profile, or when the URL already belongs to an Opportunity.
export async function startResearch(
  dataDir: string,
  env: Env,
  { url, ...request }: ResearchRequest & { url: string },
): Promise<StartOutcome> {
  const profile = await readProfile(dataDir);
  if (profile === null) return { outcome: "profile-needed" };
  const existing = await findOpportunity(dataDir, url);
  if (existing) return { outcome: "exists", opportunity: existing };
  return launch(dataDir, env, profile, url, request, () => createOpportunity(dataDir, url));
}

// Starts a new Research Run of an Opportunity's URL, with the current Profile.
export async function rerun(dataDir: string, env: Env, opportunityId: string, request: ResearchRequest): Promise<StartOutcome> {
  const profile = await readProfile(dataDir);
  if (profile === null) return { outcome: "profile-needed" };
  const opportunity = await readOpportunity(dataDir, opportunityId);
  if (opportunity === null) return { outcome: "not-found" };
  const { runs: _, ...found } = opportunity;
  return launch(dataDir, env, profile, opportunity.url, request, async () => found);
}

async function launch(
  dataDir: string,
  env: Env,
  profile: Profile,
  url: string,
  request: ResearchRequest,
  opportunityFor: () => Promise<Opportunity>,
): Promise<StartOutcome> {
  const input = JobInput.parse({
    jobId: jobIdFor(url),
    url,
    pageText: blankToUndefined(request.pageText),
    extraContext: extraContextOf(request.extraContext),
  });

  // Trace events are appended one after another, in the order they happen.
  let trace = Promise.resolve();
  let run: ResearchRunRef | undefined;
  const onEvent = (event: AgentEvent) => {
    trace = trace.then(() => appendTraceEvent(dataDir, run!, event));
  };
  // Built first, so a bad setting fails the request before anything is written.
  const ctx = await buildResearchContext(env, process.cwd(), { profile, onEvent });

  const opportunity = await opportunityFor();
  run = await createResearchRun(dataDir, opportunity.id, input, profile);
  const key = runningKey(dataDir, run);
  running.add(key);

  const ref = run;
  const finished = (async () => {
    try {
      const result = await research(input, ctx);
      await trace;
      await writeResearchResult(dataDir, ref, result);
    } catch (error) {
      // research() turns failures into Issues, so this is the data directory failing. The run shows as Interrupted.
      console.error(`Research Run ${ref.opportunityId}/${ref.runId} stopped:`, error);
    } finally {
      running.delete(key);
    }
  })();

  return { outcome: "started", opportunity, run, finished };
}

function viewOf(dataDir: string, run: ResearchRun): ResearchRunView {
  return {
    ...run,
    state: stateOf(dataDir, run),
    startedAt: runStartedAt(run.runId),
    extraContextText: extraContextTextOf(run.input),
  };
}

// An Opportunity with all its Research Runs, newest first, or null when there is none with this id.
export async function getOpportunity(dataDir: string, id: string): Promise<OpportunityView | null> {
  const opportunity = await readOpportunity(dataDir, id);
  if (opportunity === null) return null;
  return { ...opportunity, runs: opportunity.runs.map((run) => viewOf(dataDir, run)) };
}

// Every Opportunity, newest first, with its latest Research Run's state and date. The company and role come
// from the latest Report, else from an earlier Research Run's Report, else from the URL.
export async function listOpportunities(dataDir: string): Promise<OpportunitySummary[]> {
  const opportunities = await listOpportunityFiles(dataDir);
  const views = await Promise.all(opportunities.map((o) => getOpportunity(dataDir, o.id)));
  return views
    .filter((view): view is OpportunityView => view !== null)
    .map(({ runs, ...opportunity }) => {
      const [latest] = runs;
      const report = runs.find((run) => run.result?.report)?.result?.report;
      return {
        ...opportunity,
        company: report?.company.name ?? new URL(opportunity.url).hostname,
        role: report?.role.title ?? opportunity.url,
        state: latest?.state ?? null,
        date: latest?.startedAt ?? opportunity.createdAt,
      };
    });
}

// The Profile every Research Run uses, or null when the job seeker hasn't written one yet.
export function getProfile(dataDir: string): Promise<Profile | null> {
  return readProfile(dataDir);
}

export function saveProfile(dataDir: string, profile: string): Promise<Profile> {
  return saveProfileFile(dataDir, profile);
}
