import { z } from "zod";
import type { Ats, AtsCompany, AtsRole } from "../../core/ats.js";
import { messageOf } from "../../core/run.js";
import type { JsonClient, RequestOptions } from "../../core/web.js";

type AshbyPosting = { board: string; postingId: string };

// The Ashby job board and posting a URL such as https://jobs.ashbyhq.com/<board>/<postingId> points at.
function postingAt(url: string): AshbyPosting | null {
  const { hostname, pathname } = new URL(url);
  if (hostname !== "jobs.ashbyhq.com") return null;
  const [board, postingId] = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  return board && postingId ? { board, postingId } : null;
}

const Job = z.object({
  id: z.string(),
  title: z.string(),
  team: z.string().nullish(),
  department: z.string().nullish(),
  location: z.string().nullish(),
  secondaryLocations: z.array(z.object({ location: z.string() })).nullish(),
  workplaceType: z.string().nullish(),
  shouldDisplayCompensationOnJobPostings: z.boolean().nullish(),
  descriptionPlain: z.string().nullish(),
  compensation: z
    .object({
      compensationTierSummary: z.string().nullish(),
      compensationTiers: z.array(z.object({ title: z.string().nullish(), tierSummary: z.string().nullish() })).nullish(),
    })
    .nullish(),
});
type Job = z.infer<typeof Job>;

const JobBoard = z.object({ jobs: z.array(Job) });

const Organization = z.object({ name: z.string().min(1), publicWebsite: z.string().nullish() });

const OrganizationAnswer = z.object({ data: z.object({ organization: Organization.nullable() }) });

// The job board page asks this to show the company's name and homepage link; the posting API has neither.
const organizationQuery = `query ApiOrganizationFromHostedJobsPageName($organizationHostedJobsPageName: String!, $searchContext: OrganizationSearchContext) {
  organization: organizationFromHostedJobsPageName(organizationHostedJobsPageName: $organizationHostedJobsPageName, searchContext: $searchContext) { name publicWebsite }
}`;

// Ashby's workplaceType, such as "OnSite", as the Report's work mode.
const workModes: Record<string, AtsRole["workMode"]> = { remote: "remote", hybrid: "hybrid", onsite: "onsite" };

const fail = (why: string) => new Error(`Couldn't read the Job Posting from Ashby: ${why}`);

function postingFor(url: string): AshbyPosting {
  const posting = postingAt(url);
  if (!posting) throw fail(`${url} isn't an Ashby posting URL`);
  return posting;
}

async function ask<T>(what: string, schema: z.ZodType<T>, call: () => Promise<unknown>): Promise<T> {
  let answer: unknown;
  try {
    answer = await call();
  } catch (error) {
    throw fail(messageOf(error));
  }
  const parsed = schema.safeParse(answer);
  if (!parsed.success) throw fail(`its ${what} came back in an unexpected shape`);
  return parsed.data;
}

export const ashby: Ats = {
  name: "Ashby",

  handles: (url) => postingAt(url) !== null,

  // The posting as Ashby's posting API lists it, salary included when the posting shows one.
  async readRole(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsRole> {
    const { board, postingId } = postingFor(url);
    const boardUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`;
    const { jobs } = await ask("job board", JobBoard, () => http.getJson(boardUrl, options));
    const job = jobs.find((j) => j.id === postingId);
    if (!job) throw fail(`the "${board}" job board doesn't list posting ${postingId}; it may be closed`);
    return roleOf(job);
  },

  // The company behind the job board, with its homepage link if it gives one.
  async readCompany(url: string, http: JsonClient, options?: RequestOptions): Promise<AtsCompany> {
    const { board } = postingFor(url);
    const { data } = await ask("organization", OrganizationAnswer, () =>
      http.postJson(
        "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiOrganizationFromHostedJobsPageName",
        {
          operationName: "ApiOrganizationFromHostedJobsPageName",
          variables: { organizationHostedJobsPageName: board, searchContext: "JobBoard" },
          query: organizationQuery,
        },
        options,
      ),
    );
    if (!data.organization) throw fail(`it has no job board called "${board}"`);
    const { name, publicWebsite } = data.organization;
    return { name, ...(publicWebsite && { website: publicWebsite }) };
  },
};

function roleOf(job: Job): AtsRole {
  const team = job.team || job.department;
  const workMode = workModes[(job.workplaceType ?? "").toLowerCase().replace(/[^a-z]/g, "")];
  const salary = salaryOf(job);
  return {
    title: job.title,
    ...(team && { team }),
    locations: [job.location, ...(job.secondaryLocations ?? []).map((l) => l.location)].filter((l): l is string => !!l),
    ...(workMode && { workMode }),
    ...(salary && { salary }),
    ...(job.descriptionPlain && { description: job.descriptionPlain }),
  };
}

// Ashby's summary of the pay, followed by each range and who it is for when there is more than one,
// such as "€72.8K – €144.4K • Multiple Ranges (Southern Europe: €81.9K – €113.1K; …)". None when the posting hides it.
function salaryOf({ compensation, shouldDisplayCompensationOnJobPostings }: Job): string | null {
  if (shouldDisplayCompensationOnJobPostings === false) return null;
  const summary = compensation?.compensationTierSummary;
  if (!summary) return null;
  const tiers = (compensation.compensationTiers ?? []).filter((t) => t.tierSummary);
  if (tiers.length < 2) return summary;
  const ranges = tiers.map((t) => (t.title ? `${t.title}: ${t.tierSummary}` : t.tierSummary));
  return `${summary} (${ranges.join("; ")})`;
}
