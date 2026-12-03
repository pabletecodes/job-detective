import { ashbyEmployer, ashbyPostingAt } from "../ats/ashby.js";
import type { Employer, JobInput } from "../contract.js";
import { messageOf, type RunState } from "../run.js";
import type { JsonClient } from "../web.js";

// The Employer from Ashby's API when the Job Posting is on an Ashby job board, otherwise, or when that fails,
// from the pasted page text. Anything it can't tell stays empty, with an Issue.
export async function findEmployer(input: JobInput, http: JsonClient, run: RunState): Promise<Employer | null> {
  const posting = ashbyPostingAt(input.url);
  if (posting) {
    try {
      const found = await ashbyEmployer(posting, http);
      const domain = found.homepage ? domainOf(found.homepage) : null;
      if (!domain) run.issues.push(`Ashby gives no homepage link for ${found.company}, so its domain is unknown.`);
      return {
        company: found.company,
        ...(domain && { domain }),
        role: found.role,
        ...(found.team && { team: found.team }),
      };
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

// The host a homepage link points at, without "www.", such as `n8n.io`.
function domainOf(homepage: string): string | null {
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
