import { type Ats, type AtsCompany, type AtsRole, atsFor } from "../ats.js";
import type { Evidence, Finding } from "../contract.js";
import { messageOf } from "../run.js";
import type { Source } from "../source.js";

// About as much of the description as web_fetch gives the agent of a page.
const maxDescriptionChars = 8_000;

// The posting itself, which the Source always reads.
type PostingEvidence = Evidence & { fetched: true };

// The Source of the role and company facts a Job Posting's ATS publishes, among `supported`, and the posting's
// description as a page. Asks the ATS itself rather than reusing what identifying the Employer read, so it can run on its own.
export const atsSourceFor = (supported: readonly Ats[]): Source => ({
  id: "ats",
  provides: ["role", "company"],
  async run(_employer, postingUrl, { http, signal }) {
    const ats = atsFor(postingUrl, supported);
    // A posting on no ATS it supports is the companySite Source's to read, not a problem.
    if (!ats) return { findings: [], issues: [] };

    const evidence: PostingEvidence = { source: "ats", url: postingUrl, fetched: true };
    const [role, company] = await Promise.allSettled([
      ats.readRole(postingUrl, http, { signal }),
      ats.readCompany(postingUrl, http, { signal }),
    ]);
    const findings: Finding[] = [];
    const issues: string[] = [];
    if (role.status === "fulfilled") findings.push(...roleFindings(role.value, evidence));
    else issues.push(`The ats Source found no role facts. ${messageOf(role.reason)}`);
    if (company.status === "fulfilled") findings.push(...companyFindings(company.value, evidence));
    else issues.push(`The ats Source found no company facts. ${messageOf(company.reason)}`);
    return { findings, issues };
  },
});

// A fact Finding when there is a value to state, none otherwise.
function fact(about: "role" | "company", field: string, value: string | undefined, evidence: PostingEvidence): Finding[] {
  return value ? [{ kind: "fact", about, field, value, evidence }] : [];
}

function roleFindings(role: AtsRole, evidence: PostingEvidence): Finding[] {
  const description: Finding[] = role.description
    ? [{ kind: "page", need: "role", title: role.title, text: role.description.slice(0, maxDescriptionChars), evidence }]
    : [];
  return [
    ...fact("role", "title", role.title, evidence),
    ...fact("role", "team", role.team, evidence),
    ...fact("role", "location", role.locations.join(", "), evidence),
    ...fact("role", "workMode", role.workMode, evidence),
    ...fact("role", "salary", role.salary, evidence),
    ...description,
  ];
}

function companyFindings(company: AtsCompany, evidence: PostingEvidence): Finding[] {
  return [...fact("company", "name", company.name, evidence), ...fact("company", "website", company.website, evidence)];
}
