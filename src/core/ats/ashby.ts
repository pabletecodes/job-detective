import { z } from "zod";
import type { Employer } from "../contract.js";
import { messageOf } from "../run.js";
import type { JsonClient, RequestOptions } from "../web.js";

export type AshbyPosting = { board: string; postingId: string };

// The Ashby job board and posting a URL such as https://jobs.ashbyhq.com/<board>/<postingId> points at.
export function ashbyPostingAt(url: string): AshbyPosting | null {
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
export type AshbyJob = z.infer<typeof Job>;

const JobBoard = z.object({ jobs: z.array(Job) });

const Organization = z.object({ name: z.string().min(1), publicWebsite: z.string().nullish() });
export type AshbyOrganization = z.infer<typeof Organization>;

const OrganizationAnswer = z.object({ data: z.object({ organization: Organization.nullable() }) });

// The job board page asks this to show the company's name and homepage link; the posting API has neither.
const organizationQuery = `query ApiOrganizationFromHostedJobsPageName($organizationHostedJobsPageName: String!, $searchContext: OrganizationSearchContext) {
  organization: organizationFromHostedJobsPageName(organizationHostedJobsPageName: $organizationHostedJobsPageName, searchContext: $searchContext) { name publicWebsite }
}`;

const fail = (why: string) => new Error(`Couldn't read the Job Posting from Ashby: ${why}`);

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

// The posting as Ashby's posting API lists it, salary included when the posting shows one.
// Throws an Error saying why when Ashby can't be reached or its board doesn't list the posting.
export async function ashbyJob({ board, postingId }: AshbyPosting, http: JsonClient, options?: RequestOptions): Promise<AshbyJob> {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`;
  const { jobs } = await ask("job board", JobBoard, () => http.getJson(url, options));
  const job = jobs.find((j) => j.id === postingId);
  if (!job) throw fail(`the "${board}" job board doesn't list posting ${postingId}; it may be closed`);
  return job;
}

// The company behind an Ashby job board, with its homepage link if it gives one.
// Throws an Error saying why when Ashby can't be reached or has no such board.
export async function ashbyOrganization(board: string, http: JsonClient, options?: RequestOptions): Promise<AshbyOrganization> {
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
  return data.organization;
}

// The Employer as the Ashby job board states it, with the domain from the board's homepage link, if it has one.
// Throws an Error saying why when Ashby can't be reached, or doesn't list the board or the posting.
export async function ashbyEmployer(posting: AshbyPosting, http: JsonClient): Promise<Employer> {
  const [organization, job] = await Promise.all([ashbyOrganization(posting.board, http), ashbyJob(posting, http)]);
  const domain = domainOf(organization.publicWebsite);
  const team = job.team || job.department;
  return { company: organization.name, ...(domain && { domain }), role: job.title, ...(team && { team }) };
}

// The host a homepage link points at, without "www.", such as `n8n.io`.
function domainOf(homepage: string | null | undefined): string | null {
  if (!homepage) return null;
  try {
    return new URL(homepage).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
