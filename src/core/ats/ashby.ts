import { z } from "zod";
import type { Employer } from "../contract.js";
import { messageOf } from "../run.js";
import type { JsonClient } from "../web.js";

export type AshbyPosting = { board: string; postingId: string };

// The Ashby job board and posting a URL such as https://jobs.ashbyhq.com/<board>/<postingId> points at.
export function ashbyPostingAt(url: string): AshbyPosting | null {
  const { hostname, pathname } = new URL(url);
  if (hostname !== "jobs.ashbyhq.com") return null;
  const [board, postingId] = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  return board && postingId ? { board, postingId } : null;
}

const JobBoard = z.object({
  jobs: z.array(
    z.object({ id: z.string(), title: z.string(), team: z.string().nullish(), department: z.string().nullish() }),
  ),
});

const OrganizationAnswer = z.object({
  data: z.object({
    organization: z.object({ name: z.string().min(1), publicWebsite: z.string().nullish() }).nullable(),
  }),
});

// The job board page asks this to show the company's name and homepage link; the posting API has neither.
const organizationQuery = `query ApiOrganizationFromHostedJobsPageName($organizationHostedJobsPageName: String!, $searchContext: OrganizationSearchContext) {
  organization: organizationFromHostedJobsPageName(organizationHostedJobsPageName: $organizationHostedJobsPageName, searchContext: $searchContext) { name publicWebsite }
}`;

// The Employer as the Ashby job board states it, with the domain from the board's homepage link, if it has one.
// Throws an Error saying why when Ashby can't be reached, or doesn't list the board or the posting.
export async function ashbyEmployer({ board, postingId }: AshbyPosting, http: JsonClient): Promise<Employer> {
  const fail = (why: string) => new Error(`Couldn't read the Job Posting from Ashby: ${why}`);
  const ask = async <T>(what: string, schema: z.ZodType<T>, call: () => Promise<unknown>): Promise<T> => {
    let answer: unknown;
    try {
      answer = await call();
    } catch (error) {
      throw fail(messageOf(error));
    }
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw fail(`its ${what} came back in an unexpected shape`);
    return parsed.data;
  };

  const [{ jobs }, { data }] = await Promise.all([
    ask("job board", JobBoard, () => http.getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}`)),
    ask("organization", OrganizationAnswer, () =>
      http.postJson("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiOrganizationFromHostedJobsPageName", {
        operationName: "ApiOrganizationFromHostedJobsPageName",
        variables: { organizationHostedJobsPageName: board, searchContext: "JobBoard" },
        query: organizationQuery,
      }),
    ),
  ]);
  if (!data.organization) throw fail(`it has no job board called "${board}"`);
  const job = jobs.find((j) => j.id === postingId);
  if (!job) throw fail(`the "${board}" job board doesn't list posting ${postingId}; it may be closed`);

  const domain = domainOf(data.organization.publicWebsite);
  const team = job.team || job.department;
  return { company: data.organization.name, ...(domain && { domain }), role: job.title, ...(team && { team }) };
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
