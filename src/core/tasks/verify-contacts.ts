import type { Employer, Finding, Report } from "../contract.js";
import type { RunState } from "../run.js";

// Case, accents, punctuation and runs of whitespace don't count when matching names.
const normalise = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Whole words only, so "Ana Gil" isn't found inside "Susana Gil", and a blank name is found nowhere.
const mentions = (text: string, name: string) => {
  const wanted = normalise(name);
  return wanted !== "" && ` ${normalise(text)} `.includes(` ${wanted} `);
};

const titled = (title: string | null | undefined, text: string) => `${title ?? ""}\n${text}`;

// Each Contact checked against what the run actually read, never against the agent's own Evidence.
// A dropped Contact is no longer proposed as the first to write to.
export function verifyContacts(
  report: Report,
  employer: Employer,
  findings: Finding[],
  run: Pick<RunState, "emit" | "issues" | "fetchedPages" | "searchHits">,
): Report {
  const pages = [
    ...findings.flatMap((finding) => (finding.kind === "page" ? [titled(finding.title, finding.text)] : [])),
    ...run.fetchedPages.map((page) => titled(page.title, page.text)),
  ];
  const snippets = run.searchHits.map((hit) => titled(hit.title, hit.snippet));
  const dropped: string[] = [];

  const people = report.people.flatMap((contact) => {
    const named = (texts: string[]) =>
      texts.some((text) => mentions(text, contact.name) && mentions(text, employer.company));
    const verification = named(pages) ? ("verified" as const) : named(snippets) ? ("unverified" as const) : null;
    if (!verification) {
      const reason = `Nothing the run read names ${contact.name} together with ${employer.company}.`;
      dropped.push(contact.name);
      run.issues.push(`Dropped the Contact ${contact.name}: ${reason}`);
      run.emit({ type: "verification", contact: contact.name, outcome: "dropped", reason });
      return [];
    }
    run.emit({ type: "verification", contact: contact.name, outcome: verification });
    return [{ ...contact, verification }];
  });

  const { firstContact, ...outreach } = report.outreach;
  const keepsFirstContact = firstContact !== undefined && !dropped.some((name) => mentions(firstContact, name));
  return { ...report, people, outreach: keepsFirstContact ? { ...outreach, firstContact } : outreach };
}
