import { type AshbyJob, type AshbyOrganization, ashbyJob, ashbyOrganization, ashbyPostingAt } from "../ats/ashby.js";
import type { Evidence, Finding, Report } from "../contract.js";
import { messageOf } from "../run.js";
import type { Source } from "../source.js";

// About as much of the description as web_fetch gives the agent of a page.
const maxDescriptionChars = 8_000;

// The posting itself, which the Source always reads.
type PostingEvidence = Evidence & { fetched: true };

type WorkMode = NonNullable<Report["role"]["workMode"]>;

// Ashby's workplaceType, such as "OnSite", as the Report's work mode.
const workModes: Record<string, WorkMode> = { remote: "remote", hybrid: "hybrid", onsite: "onsite" };

// The role and company facts a Job Posting's ATS publishes, and the posting's description as a page.
// Asks the ATS itself rather than reusing what identifying the Employer read, so it can run on its own.
export const atsSource: Source = {
  id: "ats",
  provides: ["role", "company"],
  async run(_employer, postingUrl, { http, signal }) {
    const posting = ashbyPostingAt(postingUrl);
    // A posting on no ATS it supports is the companySite Source's to read, not a problem.
    if (!posting) return { findings: [], issues: [] };

    const evidence: PostingEvidence = { source: "ats", url: postingUrl, fetched: true };
    const [job, organization] = await Promise.allSettled([
      ashbyJob(posting, http, { signal }),
      ashbyOrganization(posting.board, http, { signal }),
    ]);
    const findings: Finding[] = [];
    const issues: string[] = [];
    if (job.status === "fulfilled") findings.push(...roleFindings(job.value, evidence));
    else issues.push(`The ats Source found no role facts. ${messageOf(job.reason)}`);
    if (organization.status === "fulfilled") findings.push(...organizationFindings(organization.value, evidence));
    else issues.push(`The ats Source found no company facts. ${messageOf(organization.reason)}`);
    return { findings, issues };
  },
};

// A fact Finding when there is a value to state, none otherwise.
function fact(about: "role" | "company", field: string, value: string | null | undefined, evidence: PostingEvidence): Finding[] {
  return value ? [{ kind: "fact", about, field, value, evidence }] : [];
}

function roleFindings(job: AshbyJob, evidence: PostingEvidence): Finding[] {
  const locations = [job.location, ...(job.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean);
  const workMode = workModes[(job.workplaceType ?? "").toLowerCase().replace(/[^a-z]/g, "")];
  const description: Finding[] = job.descriptionPlain
    ? [{ kind: "page", need: "role", title: job.title, text: job.descriptionPlain.slice(0, maxDescriptionChars), evidence }]
    : [];
  return [
    ...fact("role", "title", job.title, evidence),
    ...fact("role", "team", job.team || job.department, evidence),
    ...fact("role", "location", locations.join(", "), evidence),
    ...fact("role", "workMode", workMode, evidence),
    ...fact("role", "salary", salaryOf(job), evidence),
    ...description,
  ];
}

// Ashby's summary of the pay, followed by each range and who it is for when there is more than one,
// such as "€72.8K – €144.4K • Multiple Ranges (Southern Europe: €81.9K – €113.1K; …)". None when the posting hides it.
function salaryOf({ compensation, shouldDisplayCompensationOnJobPostings }: AshbyJob): string | null {
  if (shouldDisplayCompensationOnJobPostings === false) return null;
  const summary = compensation?.compensationTierSummary;
  if (!summary) return null;
  const tiers = (compensation.compensationTiers ?? []).filter((t) => t.tierSummary);
  if (tiers.length < 2) return summary;
  const ranges = tiers.map((t) => (t.title ? `${t.title}: ${t.tierSummary}` : t.tierSummary));
  return `${summary} (${ranges.join("; ")})`;
}

function organizationFindings(organization: AshbyOrganization, evidence: PostingEvidence): Finding[] {
  return [
    ...fact("company", "name", organization.name, evidence),
    ...fact("company", "website", organization.publicWebsite, evidence),
  ];
}
