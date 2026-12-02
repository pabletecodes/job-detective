import type { Employer, JobInput } from "../contract.js";

// The Employer from the pasted page text. Anything it can't tell stays empty.
export function findEmployer(input: JobInput): Employer | null {
  const lines = (input.pageText ?? "").split("\n").map((line) => line.trim()).filter(Boolean);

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
