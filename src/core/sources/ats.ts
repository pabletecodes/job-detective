import { type AshbyJob, type AshbyOrganization, ashbyJob, ashbyOrganization, ashbyPostingAt } from "../ats/ashby.js";
import type { Evidence, Finding } from "../contract.js";
import { messageOf } from "../run.js";
import type { Source } from "../source.js";

// About as much of the description as web_fetch gives the agent of a page.
const maxDescriptionChars = 8_000;

// The posting itself, which the Source always reads.
type PostingEvidence = Evidence & { fetched: true };

const workModes: Record<string, string> = { remote: "remote", hybrid: "hybrid", onsite: "onsite" };

// The role and company facts a Job Posting's ATS publishes, and the posting's description as a page.
// Asks the ATS itself rather than reusing what identifying the Employer read, so it can run on its own.
export const atsSource: Source = {
  id: "ats",
  provides: ["role", "company"],
  async run(_employer, postingUrl, { http, signal }) {
    const posting = ashbyPostingAt(postingUrl);
    if (!posting) {
      return { findings: [], issues: [`The ats Source found nothing: ${postingUrl} is not on an ATS it supports (Ashby).`] };
    }

    const evidence: PostingEvidence = { source: "ats", url: postingUrl, fetched: true };
    const [job, organization] = await Promise.allSettled([
      ashbyJob(posting, http, { signal }),
      ashbyOrganization(posting.board, http, { signal }),
    ]);
    const findings: Finding[] = [];
    const issues: string[] = [];
    if (job.status === "fulfilled") findings.push(...jobFindings(job.value, evidence));
    else issues.push(`The ats Source found no role facts. ${messageOf(job.reason)}`);
    if (organization.status === "fulfilled") findings.push(...organizationFindings(organization.value, evidence));
    else issues.push(`The ats Source found no company facts. ${messageOf(organization.reason)}`);
    return { findings, issues };
  },
};

function jobFindings(job: AshbyJob, evidence: PostingEvidence): Finding[] {
  const fact = (field: string, value: string | null | undefined): Finding[] =>
    value ? [{ kind: "fact", about: "role", field, value, evidence }] : [];
  const locations = [job.location, ...(job.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean);
  const workMode = workModes[(job.workplaceType ?? "").toLowerCase().replace(/[^a-z]/g, "")];
  const description: Finding[] = job.descriptionPlain
    ? [{ kind: "page", need: "role", title: job.title, text: job.descriptionPlain.slice(0, maxDescriptionChars), evidence }]
    : [];
  return [
    ...fact("title", job.title),
    ...fact("team", job.team || job.department),
    ...fact("location", locations.join(", ")),
    ...fact("workMode", workMode),
    ...fact("salary", salaryOf(job)),
    ...description,
  ];
}

// Ashby's summary of the pay, followed by each range and who it is for when there is more than one,
// such as "€72.8K – €144.4K • Multiple Ranges (Southern Europe: €81.9K – €113.1K; …)".
function salaryOf({ compensation }: AshbyJob): string | null {
  const summary = compensation?.compensationTierSummary;
  if (!summary) return null;
  const tiers = (compensation.compensationTiers ?? []).filter((t) => t.tierSummary);
  if (tiers.length < 2) return summary;
  const ranges = tiers.map((t) => (t.title ? `${t.title}: ${t.tierSummary}` : t.tierSummary));
  return `${summary} (${ranges.join("; ")})`;
}

function organizationFindings(organization: AshbyOrganization, evidence: PostingEvidence): Finding[] {
  const facts: Finding[] = [{ kind: "fact", about: "company", field: "name", value: organization.name, evidence }];
  if (organization.publicWebsite) {
    facts.push({ kind: "fact", about: "company", field: "website", value: organization.publicWebsite, evidence });
  }
  return facts;
}
