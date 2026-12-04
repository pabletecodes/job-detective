import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { AgentEvent, JobInput, Profile, ResearchResult } from "../../src/core/contract.js";
import { jobIdFor } from "../../src/core/job-id.js";

// The plain-file layout of the data directory. There is no database and no index file:
// the history is read from the folder tree.
//
//   DATA_DIR/
//     profile.md
//     opportunities/<opportunityId>/
//       opportunity.json        url, createdAt
//       runs/<runId>/           runId: a sortable timestamp
//         input.json            the JobInput
//         profile.md            the Profile this Research Run used
//         trace.jsonl           one AgentEvent per line
//         result.json           the Research Result, written when the run ends

const OpportunityFile = z.object({ url: z.url(), createdAt: z.iso.datetime() });

export type Opportunity = { id: string; url: string; createdAt: string };

// Where one Research Run lives in the data directory.
export type ResearchRunRef = { opportunityId: string; runId: string };

export type ResearchRun = ResearchRunRef & { input: JobInput; result: ResearchResult | null };

export type OpportunityWithRuns = Opportunity & { runs: ResearchRun[] };

const profileFile = (dataDir: string) => join(dataDir, "profile.md");
const opportunitiesDir = (dataDir: string) => join(dataDir, "opportunities");
const opportunityDir = (dataDir: string, id: string) => join(opportunitiesDir(dataDir), id);
const runsDir = (dataDir: string, id: string) => join(opportunityDir(dataDir, id), "runs");
const runDir = (dataDir: string, { opportunityId, runId }: ResearchRunRef) =>
  join(runsDir(dataDir, opportunityId), runId);

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

async function listDirs(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

// The Profile every Research Run uses, or null when the job seeker hasn't written one yet.
export async function readProfile(dataDir: string): Promise<Profile | null> {
  const text = await readIfPresent(profileFile(dataDir));
  if (text === null) return null;
  const profile = Profile.safeParse(text);
  return profile.success ? profile.data : null;
}

export async function saveProfile(dataDir: string, profile: string): Promise<Profile> {
  const saved = Profile.parse(profile);
  await mkdir(dataDir, { recursive: true });
  await writeFile(profileFile(dataDir), `${saved}\n`);
  return saved;
}

async function readOpportunityFile(dataDir: string, id: string): Promise<Opportunity | null> {
  const text = await readIfPresent(join(opportunityDir(dataDir, id), "opportunity.json"));
  if (text === null) return null;
  return { id, ...OpportunityFile.parse(JSON.parse(text)) };
}

// The Opportunity for a Job Posting URL, or null when it hasn't been researched yet.
export async function findOpportunity(dataDir: string, url: string): Promise<Opportunity | null> {
  return readOpportunityFile(dataDir, jobIdFor(url));
}

export async function createOpportunity(dataDir: string, url: string, now = new Date()): Promise<Opportunity> {
  const id = jobIdFor(url);
  const file = OpportunityFile.parse({ url, createdAt: now.toISOString() });
  await mkdir(opportunityDir(dataDir, id), { recursive: true });
  await writeFile(join(opportunityDir(dataDir, id), "opportunity.json"), json(file));
  return { id, ...file };
}

// A runId sorts in the order Research Runs started, such as `2026-12-04T12-55-04-123Z-000`.
// The last part tells apart runs that start in the same millisecond.
const runIdFor = (now: Date, n: number) => `${now.toISOString().replace(/[:.]/g, "-")}-${String(n).padStart(3, "0")}`;

// Creates the Research Run's folder with its input and a copy of the Profile it uses.
export async function createResearchRun(
  dataDir: string,
  opportunityId: string,
  input: JobInput,
  profile: Profile,
  now = new Date(),
): Promise<ResearchRunRef> {
  const parsedInput = JobInput.parse(input);
  await mkdir(runsDir(dataDir, opportunityId), { recursive: true });
  for (let n = 0; ; n++) {
    const ref = { opportunityId, runId: runIdFor(now, n) };
    try {
      // Without `recursive`, mkdir fails if the folder exists, so two runs never share one.
      await mkdir(runDir(dataDir, ref));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    await writeFile(join(runDir(dataDir, ref), "input.json"), json(parsedInput));
    await writeFile(join(runDir(dataDir, ref), "profile.md"), `${Profile.parse(profile)}\n`);
    return ref;
  }
}

// Appends one AgentEvent to the Research Run's Trace.
export async function appendTraceEvent(dataDir: string, run: ResearchRunRef, event: AgentEvent): Promise<void> {
  await appendFile(join(runDir(dataDir, run), "trace.jsonl"), `${JSON.stringify(AgentEvent.parse(event))}\n`);
}

export async function writeResearchResult(dataDir: string, run: ResearchRunRef, result: ResearchResult): Promise<void> {
  await writeFile(join(runDir(dataDir, run), "result.json"), json(ResearchResult.parse(result)));
}

async function readResearchRun(dataDir: string, ref: ResearchRunRef): Promise<ResearchRun> {
  const dir = runDir(dataDir, ref);
  const input = JobInput.parse(JSON.parse(await readFile(join(dir, "input.json"), "utf8")));
  const result = await readIfPresent(join(dir, "result.json"));
  return { ...ref, input, result: result === null ? null : ResearchResult.parse(JSON.parse(result)) };
}

const newestFirst = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

// An Opportunity with all its Research Runs, newest first, or null when there is none with this id.
export async function readOpportunity(dataDir: string, id: string): Promise<OpportunityWithRuns | null> {
  const opportunity = await readOpportunityFile(dataDir, id);
  if (opportunity === null) return null;
  const runIds = (await listDirs(runsDir(dataDir, id))).sort(newestFirst);
  const runs = await Promise.all(runIds.map((runId) => readResearchRun(dataDir, { opportunityId: id, runId })));
  return { ...opportunity, runs };
}

// Every Opportunity, newest first.
export async function listOpportunities(dataDir: string): Promise<Opportunity[]> {
  const ids = await listDirs(opportunitiesDir(dataDir));
  const opportunities = await Promise.all(ids.map((id) => readOpportunityFile(dataDir, id)));
  return opportunities
    .filter((o): o is Opportunity => o !== null)
    .sort((a, b) => newestFirst(a.createdAt, b.createdAt) || newestFirst(a.id, b.id));
}

// When a Research Run started, read back from its runId, as an ISO date.
export function runStartedAt(runId: string): string {
  return runId.replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3}Z).*$/, "$1:$2:$3.$4");
}
