import type { Employer, Finding, Report } from "../contract.js";
import type { RunState } from "../run.js";

// Case, accents and runs of whitespace don't count when matching names.
const normalise = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const namesBoth = (text: string, name: string, company: string) => {
  const normalised = normalise(text);
  return normalised.includes(normalise(name)) && normalised.includes(normalise(company));
};

// Each Contact checked against what the run actually read, never against the agent's own Evidence.
export function verifyContacts(
  report: Report,
  employer: Employer,
  findings: Finding[],
  run: Pick<RunState, "emit" | "issues" | "fetchedPages" | "searchHits">,
): Report {
  const pages = [
    ...findings.flatMap((f) => (f.kind === "page" ? [`${f.title ?? ""}\n${f.text}`] : [])),
    ...run.fetchedPages.map((page) => `${page.title ?? ""}\n${page.text}`),
  ];
  const snippets = run.searchHits.map((hit) => `${hit.title}\n${hit.snippet}`);
  const people = report.people.flatMap((contact) => {
    const named = (texts: string[]) => texts.some((text) => namesBoth(text, contact.name, employer.company));
    const verification = named(pages) ? ("verified" as const) : named(snippets) ? ("unverified" as const) : null;
    if (!verification) {
      const reason = `Nothing the run read names ${contact.name} together with ${employer.company}.`;
      run.issues.push(`Dropped the Contact ${contact.name}: ${reason}`);
      run.emit({ type: "verification", contact: contact.name, outcome: "dropped", reason });
      return [];
    }
    run.emit({ type: "verification", contact: contact.name, outcome: verification });
    return [{ ...contact, verification }];
  });
  return { ...report, people };
}
