import { type Ats, atsFor } from "../ats.js";
import type { Employer, JobInput } from "../contract.js";
import type { ResearchContext } from "../context.js";
import { messageOf, type RunState } from "../run.js";
import type { JsonClient } from "../web.js";

// The Employer from the ATS's API when the Job Posting is on a supported ATS, otherwise, or when that fails,
// from the pasted page text. Anything it can't tell stays empty, with an Issue.
export async function findEmployer(
  input: JobInput,
  { ats: supported, http }: Pick<ResearchContext, "ats" | "http">,
  run: RunState,
): Promise<Employer | null> {
  const ats = atsFor(input.url, supported);
  if (ats) {
    try {
      const employer = await fromAts(ats, input.url, http);
      if (!employer.domain) run.issues.push(`${ats.name} gives no homepage link for ${employer.company}, so its domain is unknown.`);
      return employer;
    } catch (error) {
      run.issues.push(`${messageOf(error)}. Reading its page text instead.`);
    }
  }

  const employer = fromPageText(input.pageText ?? "");
  if (!employer) {
    const why = input.pageText ? "from its page text" : "without page text";
    run.issues.push(`Couldn't tell which company the Job Posting is for ${why}.`);
  }
  return employer;
}

// The Employer as the ATS's job board states it, with the domain from the board's homepage link, if it has one.
async function fromAts(ats: Ats, url: string, http: JsonClient): Promise<Employer> {
  const [company, role] = await Promise.all([ats.readCompany(url, http), ats.readRole(url, http)]);
  const domain = domainOf(company.website);
  return { company: company.name, ...(domain && { domain }), role: role.title, ...(role.team && { team: role.team }) };
}

// The host a homepage link points at, without "www.", such as `n8n.io`.
function domainOf(homepage: string | undefined): string | null {
  if (!homepage) return null;
  try {
    return new URL(homepage).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

function fromPageText(pageText: string): Employer | null {
  const lines = pageText.split("\n").map((line) => line.trim()).filter(Boolean);

  const titled = /^(?<role>.+?)\s+at\s+(?<company>.+)$/.exec(lines[0] ?? "");
  if (titled?.groups) return { company: titled.groups.company!, role: titled.groups.role! };

  for (const line of lines) {
    const labelled = /^(?:company|empresa)\s*:\s*(?<company>.+)$/i.exec(line);
    if (labelled?.groups) return { company: labelled.groups.company! };

    // "About Acme Payments", but not "About the role" or "About us".
    const heading = /^(?:about|sobre)\s+(?!(?:the|us|you|this|our|el|la|nosotros)\b)(?<company>.+)$/i.exec(line);
    if (heading?.groups) return { company: heading.groups.company! };
  }
  return null;
}
